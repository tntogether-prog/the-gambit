// PR #227 검수(12.22-3): 실제 방에서 바뀐 안내를 본다.
//   node guide.mjs <저장소> <결과 폴더> [A,B]
// 방 A(평균의 3분의 2, 참가 8 + 구경 1. 설정은 판 수만 2판으로 줄임, 상의 5분·한 판 150초는 그대로):
//   제목 → 0.55초 → 목표, 제목 직후 멈춤/다음(목표가 뒤늦게 나오지 않는지), 구경하는 폰의 말, 상의 중 준비한 사람이 끊김(7/8, 8/8 표시와 까닭),
//   돌아오면 바로 시작, 첫 판 안내, 결과 안내 첫 줄 뒤 "대기실로"(나머지 줄이 뒤늦게 나오지 않는지)
// 방 B(최저가 시장, 상의 2분, 8명, 저장소 설정 그대로): 상의 중 끊김 표시, 상의 뒤 1분 기다리는 띠와 준비 칸, 1분 뒤 "연결된 분 중 준비 3 / 7명 · 1명 더", 한 명 더 끊김·복귀, 시작
import { writeFile } from 'node:fs/promises';
import { setup, mkRoom, sleep, flat, btn, bar, pBanner, overX, boxOf, openRules, readDone } from './lib.mjs';
const [REPO, OUT, WHICH = 'A,B'] = process.argv.slice(2);

async function roomA() {
  const S = await setup(REPO, OUT, { configExtra: `\nObject.assign(CONFIG.games['two-thirds'], { rounds: 2, showMs: 4000 });\n` });
  const T = 'A', { say, expect } = S;
  const R = await mkRoom(S, T, 9), P = R.phones, H = R.host, U = R.uids;
  const cfg = await H.evaluate(async () => (await import('/config.js')).CONFIG.games['two-thirds']);
  say(T, `설정: ${JSON.stringify(cfg)}`);
  await openRules(R, 'two-thirds', U.slice(0, 8));
  // 1) 제목과 목표를 나눠 읽는가
  await H.waitForFunction(() => window.__spoken.length >= 3, null, { timeout: 30000 });
  let sp = await R.spoken();
  expect(T, sp[0].text === '평균의 3분의 2' && /^기준점에 가까운 수/.test(sp[1].text), '공용 화면이 제목을 따로 읽고 그다음에 목표를 읽음', `①「${sp[0].text}」 ②「${sp[1].text}」`);
  expect(T, sp[1].at - sp[0].end >= 540 && sp[1].at - sp[0].end < 900, '제목이 끝난 뒤 약 0.55초 쉬고 목표를 읽기 시작', `쉰 시간 ${Math.round(sp[1].at - sp[0].end)}ms`);
  say(T, `공용 화면 제목 아래 줄(자동 진행이 아닌 방): "${flat(await H.locator('.rules-title').innerText())}" | 준비 칸: ${await R.box()}`);
  say(T, `참가 폰 머리글: "${flat(await P[0].locator('.phone-lesson > .big').innerText())}" | 준비 줄: ${await bar(P[0])} | 버튼 "${flat(await btn(P[0]).innerText())}"`);
  const specHead = flat(await P[8].locator('.phone-lesson > .big').innerText()), specBar = await bar(P[8]);
  expect(T, /관전/.test(specHead) && /관전 중에는 준비를 누르지 않아도 돼요/.test(specBar) && !(await btn(P[8]).count()), '구경하는 폰: 준비 버튼이 없고 "관전 중에는 준비를 누르지 않아도 돼요"', `머리글 "${specHead}" | ${specBar}`);
  // 2) 제목 직후 멈춤: 앞 장면으로 돌아가 제목을 다시 읽게 하고, 제목이 끝난 0.2초 뒤(쉬는 사이) "멈춤"을 누른다
  const hook = (text, sel, delay = 200) => H.evaluate(([text, sel, delay]) => { window.__lastHook = null; window.__afterEnd = { text, sel, delay }; }, [text, sel, delay]);
  const hooked = () => H.waitForFunction(() => window.__lastHook?.clickedAt, null, { timeout: 30000 }).then(() => H.evaluate(() => ({ ...window.__lastHook })));
  const idx = () => H.evaluate(() => document.querySelector('.lesson-index span').textContent.trim());
  await hook('평균의 3분의 2', '[data-guide="toggle"]');
  while ((await idx()).split('/')[0].trim() !== '1') { await H.click('[data-guide="prev"]'); await sleep(150); }
  let h = await hooked();
  await sleep(2000);
  sp = await R.spoken();
  let after = sp.filter((s) => s.at > h.firedAt);
  expect(T, after.length === 0 && await H.evaluate(() => document.querySelector('.lesson').classList.contains('held')), '제목이 끝난 직후(쉬는 0.55초 사이) "멈춤"을 누르면 목표가 뒤늦게 읽히지 않음', `그 뒤 2초 동안 읽기 호출 ${after.length}건 · 장면 ${await idx()} · 버튼 "${flat(await H.locator('[data-guide="toggle"]').innerText())}"`);
  // 멈춘 첫 장면에서 폰 세 크기의 첫 장면(제목, 한 줄 미리 보기) 넘침
  for (const i of [0, 1, 2]) {
    await P[i].waitForFunction(() => document.querySelector('.lesson')?.classList.contains('opening'), null, { timeout: 8000 }).catch(() => {});
    const pv = await boxOf(P[i], '.lesson-preview'), ox = await overX(P[i]);
    const vw = P[i].viewportSize().width;
    expect(T, pv && pv.right <= 0 && ox <= 0, `폰 ${vw}px 첫 장면: 제목 아래 한 줄("${pv?.text}")이 화면 안`, `오른쪽 ${pv?.right}px · 가로 넘침 ${ox}px`);
  }
  await P[0].screenshot({ path: `${OUT}/A-1-첫-장면-폰320.png` }); await R.shotH('1-첫-장면-공용');
  // 3) 다시 재생 → 제목 직후 "다음": 다음 장면 말만 나오고 목표는 안 나옴
  await hook('평균의 3분의 2', '[data-guide="next"]');
  await H.click('[data-guide="toggle"]');
  h = await hooked();
  await sleep(2500);
  sp = await R.spoken();
  after = sp.filter((s) => s.at > h.firedAt);
  expect(T, after.length >= 1 && !after.some((s) => /^기준점에 가까운 수/.test(s.text)) && /2분 30초 동안/.test(after[0].text), '제목 직후 "다음"을 누르면 다음 장면의 말만 읽고, 앞 장면의 목표는 끼어들지 않음', after.map((s) => '「' + s.text.slice(0, 22) + '」').join(' '));
  // 4) 상의 시작
  await readDone(R);
  await H.waitForFunction(() => !!window.__engine.pub.rules?.talkUntil);
  let s = await R.st();
  const until = s.in.talkUntil;
  say(T, `상의 시작(남은 ${((until - s.now) / 1000).toFixed(0)}초) 준비 칸: ${await R.box()}`);
  await Promise.all(P.slice(0, 8).map((p) => p.waitForFunction(() => !!window.__session.pub.rules?.talkUntil)));
  say(T, `상의 중 참가 폰(준비 전): 장면 "${flat(await P[0].locator('.lesson-index strong').innerText())}" · 자막 "${flat(await P[0].locator('.lesson-caption').innerText())}" · 준비 줄: ${await bar(P[0])}`);
  for (const i of [7, 0, 1, 2, 3, 4, 5]) await btn(P[i]).tap();
  await R.okN(7);
  await sleep(600);
  const next0 = await boxOf(P[0], '.lesson-next');
  expect(T, next0 && /자유롭게 대화하세요/.test(next0.text) && next0.right <= 0, '상의 중 준비를 누른 폰(320px): "지금 · 첫 판 전 / 자유롭게 대화하세요 / 숫자는 첫 판이 열리면 내세요"', `${next0?.text} · 버튼 "${flat(await btn(P[0]).innerText())}"`);
  await P[0].screenshot({ path: `${OUT}/A-2-상의중-준비한-폰320.png` });
  const spec = { idx: flat(await P[8].locator('.lesson-index strong').innerText()), cap: flat(await P[8].locator('.lesson-caption').innerText()), bar: await bar(P[8]) };
  expect(T, spec.idx === '관전 안내' && /참가자들이 준비하면 경기가 열려요/.test(spec.cap) && !/눌러/.test(spec.cap), '구경하는 폰의 마지막 장면: "관전 안내 · 참가자들이 준비하면 경기가 열려요. 이 폰으로 함께 볼 수 있어요."', JSON.stringify(spec));
  await P[8].screenshot({ path: `${OUT}/A-3-구경하는-폰.png` });
  // 5) 준비한 한 명이 끊김 (7/8)
  await R.drop(7); await sleep(2500);
  s = await R.st();
  let box = await R.box(), pb = await bar(P[0]);
  expect(T, s.phase === 'rules' && !s.wait && s.in.talkUntil === until && /준비 7 \/ 8명/.test(box) && /연결 끊김 1명 · 상의는 계속해요/.test(box), '상의 중 준비한 한 명이 끊김: 5분 시계 그대로, 공용 화면 준비 칸에 "연결 끊김 1명 · 상의는 계속해요"', box);
  const off = await H.locator('.ready-list li.offline').allInnerTexts();
  expect(T, off.length === 1 && /가을/.test(off[0]) && /끊김/.test(off[0]), '공용 화면 명단에서 끊긴 사람 이름 옆에 "끊김"', off.join(' | '));
  expect(T, /연결 끊김 1명 · 상의는 계속해요/.test(pb) && !/가을/.test(pb) && !/가을/.test(await pBanner(P[0])), '폰 준비 줄에도 같은 말, 끊긴 사람 이름은 폰에 새로 나오지 않음', pb);
  expect(T, await H.getByRole('button', { name: '지금 시작', exact: true }).isDisabled(), '끊긴 사람이 있는 동안 "지금 시작"은 눌리지 않음(회색)');
  // 6) 마지막 한 명이 준비 → 8/8인데 한 명이 끊겨 있음
  await btn(P[6]).tap(); await R.okN(8); await sleep(3500);
  s = await R.st(); box = await R.box(); pb = await bar(P[0]);
  expect(T, s.phase === 'rules' && s.in.talkUntil === until && /준비 8 \/ 8명/.test(box) && /연결 끊김 1명 · 돌아오면 바로 시작해요/.test(box), '8명 모두 준비했는데 한 명이 끊겨 있음: 시작하지 않고, 까닭이 준비 칸에 나옴("연결 끊김 1명 · 돌아오면 바로 시작해요")', box);
  expect(T, /준비 8 \/ 8명/.test(pb) && /돌아오면 바로 시작해요/.test(pb), '폰에도 같은 까닭', pb);
  for (const i of [0, 1, 2]) { const b = await boxOf(P[i], '.ready-bar .hint'); const ox = await overX(P[i]); expect(T, b.right <= 0 && ox <= 0, `폰 ${P[i].viewportSize().width}px 준비 줄이 화면 안(${b.lines}줄)`, `오른쪽 ${b.right}px · 넘침 ${ox}px`); }
  await R.shotH('4-모두-준비-한명-끊김-공용'); await P[0].screenshot({ path: `${OUT}/A-4-모두-준비-한명-끊김-폰320.png` });
  // 7) 돌아오면 바로 시작
  const tBack = Date.now();
  await R.back(7);
  await R.phase('play', 15000);
  s = await R.st();
  expect(T, s.game.players === 8 && !s.game.absent, '끊겼던 사람이 돌아오자 바로 시작(8명)', `돌아온 뒤 ${((Date.now() - tBack) / 1000).toFixed(1)}초 · 상의 남은 시간 ${((until - s.now) / 1000).toFixed(0)}초`);
  // 8) 첫 판 안내
  await H.waitForFunction(() => window.__spoken.some((x) => x.text.includes('첫 판입니다')), null, { timeout: 15000 });
  sp = await R.spoken();
  say(T, `시작 때 읽는 말: 「${sp.find((x) => x.text.includes('첫 판입니다')).text}」`);
  const pick = (p, x, r) => p.waitForFunction((r) => { const v = window.__session.pub.game?.view; return v && v.phase === 'pick' && v.round === r; }, r, { timeout: 30000 }).then(() => p.evaluate(([x, r]) => window.__session.sendGame({ t: 'pick', r, x }), [x, r]));
  await P[0].waitForFunction(() => window.__session.pub.game?.view?.phase === 'pick', null, { timeout: 30000 });
  await sleep(500);
  say(T, `첫 판 폰 안내: "${flat(await P[0].locator('.tt-guide').innerText())}" · 구경하는 폰 표시: "${flat(await P[8].locator('.tag').first().innerText().catch(() => '(없음)'))}"`);
  await P[0].screenshot({ path: `${OUT}/A-5-첫-판-폰320.png` });
  const nums = [45, 35, 60, 20, 70, 50, 33, 80];
  for (let r = 1; r <= 2; r++) {
    if (r === 2) await hook('판을 모두 마쳤습니다', 'footer.controls button[data-cmd*="result.close"]');   // 결과 안내 첫 줄이 끝난 0.2초 뒤 "대기실로"
    await Promise.all(P.slice(0, 8).map((p, i) => pick(p, nums[i] + r, r)));
    if (r === 1) { await H.waitForFunction(() => window.__spoken.some((x) => /판 평균은/.test(x.text)), null, { timeout: 20000 }); sp = await R.spoken(); say(T, `1판 공개 때 읽는 말: 「${sp.find((x) => /판 평균은/.test(x.text)).text}」`); }
  }
  // 9) 결과 안내 첫 줄 직후 대기실로
  h = await hooked();
  await R.phase('lobby', 10000);
  await sleep(2500);
  sp = await R.spoken();
  const first = sp.find((x) => x.text.includes('판을 모두 마쳤습니다'));
  after = sp.filter((x) => x.at > h.firedAt);
  expect(T, first && /^마지막 판 평균은/.test(first.text) && !after.some((x) => /1위|대기실에서 다음 게임|수고하셨/.test(x.text)), '결과 안내 첫 줄("마지막 판 평균은 … 판을 모두 마쳤습니다") 직후 "대기실로"를 누르면 뒤의 두 줄(1위, 다음 할 일)이 뒤늦게 읽히지 않음', `첫 줄 「${first?.text}」 · 그 뒤 읽기 호출: ${after.map((x) => '「' + x.text.slice(0, 20) + '」').join(' ') || '없음'}`);
  await writeFile(`${OUT}/A.txt`, S.lines.join('\n') + '\n');
  say(T, `끝. 실패 ${S.fails} · 브라우저 오류 ${S.errors.length}${S.errors.length ? ' ' + JSON.stringify(S.errors.slice(0, 5)) : ''}`);
  await S.close();
  return S;
}

async function roomB() {
  const S = await setup(REPO, OUT);
  const T = 'B', { say, expect } = S;
  const R = await mkRoom(S, T, 8), P = R.phones, H = R.host, U = R.uids;
  await openRules(R, 'price-market', U);
  await btn(P[0]).waitFor();
  await readDone(R);
  await H.waitForFunction(() => !!window.__engine.pub.rules?.talkUntil);
  let s = await R.st();
  const until = s.in.talkUntil;
  say(T, `상의 시작(남은 ${((until - s.now) / 1000).toFixed(0)}초, 모두 준비해도 일찍 시작하지 않는 게임) 준비 칸: ${await R.box()}`);
  await Promise.all(P.map((p) => p.waitForFunction(() => !!window.__session.pub.rules?.talkUntil)));
  say(T, `폰 준비 줄: ${await bar(P[0])} · 자막 "${flat(await P[0].locator('.lesson-caption').innerText())}"`);
  for (const i of [7, 0, 1, 2]) await btn(P[i]).tap();
  await R.okN(4);
  await R.drop(7); await sleep(2500);
  let box = await R.box();
  expect(T, /준비 4 \/ 8명/.test(box) && /연결 끊김 1명 · 상의는 계속해요/.test(box) && !(await R.st()).wait, '상의 중 준비한 한 명이 끊김: "연결 끊김 1명 · 상의는 계속해요", 기다림 없음', box);
  // 상의 끝 → 1분 기다림
  s = await R.st();
  say(T, `상의가 끝날 때까지 ${((until - s.now) / 1000).toFixed(0)}초 기다림`);
  await H.waitForFunction(() => !!window.__engine.pub.wait, null, { timeout: until - s.now + 15000 });
  await sleep(1200);
  s = await R.st(); box = await R.box();
  const hb = await R.banner();
  expect(T, /가을 님의 연결을 기다려요/.test(hb) && /남음/.test(hb) && !/과반|원래 명단|접속/.test(hb), '상의가 끝난 뒤 1분 기다림: 공용 화면 띠 "가을 님의 연결을 기다려요 · ○초 남음"(전의 "접속·과반·원래 명단" 없음)', hb);
  expect(T, /준비 4 \/ 8명/.test(box) && /기다린 뒤에는 연결된 분만 세어요/.test(box), '기다리는 동안 준비 칸', box);
  expect(T, await H.getByRole('button', { name: '지금 시작', exact: true }).isDisabled(), '기다리는 1분 동안 "지금 시작"은 눌리지 않음');
  for (const i of [0, 1, 2]) {
    const b = await boxOf(P[i], '.banner'), ox = await overX(P[i]);
    expect(T, b && /연결이 끊긴 1명을 기다려요/.test(b.text) && !/가을/.test(b.text) && b.right <= 0 && ox <= 0, `폰 ${P[i].viewportSize().width}px 띠: "${b?.text}" (${b?.lines}줄, 이름 없음, 화면 안)`, `넘침 ${ox}px · 준비 줄: ${await bar(P[i])}`);
  }
  await R.shotH('1-기다리는-1분-공용'); await P[0].screenshot({ path: `${OUT}/B-1-기다리는-1분-폰320.png` });
  // 1분 뒤
  await H.waitForFunction(() => window.__engine.pub.rules?.waitExpired === true, null, { timeout: 75000 });
  await sleep(1200);
  s = await R.st(); box = await R.box();
  expect(T, s.phase === 'rules' && /현재 연결된 분 중 준비 3 \/ 7명/.test(box) && /1명 더 준비되면 시작합니다/.test(box), '1분이 지남: 준비 칸이 실제로 세는 사람만 보여 줌("현재 연결된 분 중 준비 3 / 7명 · 1명 더 준비되면 시작합니다")', box);
  expect(T, !(await H.getByRole('button', { name: '지금 시작', exact: true }).isDisabled()), '1분 뒤에는 "지금 시작"이 다시 눌림');
  for (const i of [0, 1, 2]) {
    const b = await boxOf(P[i], '.ready-bar .hint'), ox = await overX(P[i]);
    expect(T, /현재 연결된 분 중 준비 3 \/ 7명/.test(b.text) && /1명 더 준비되면 시작합니다/.test(b.text) && b.right <= 0 && ox <= 0, `폰 ${P[i].viewportSize().width}px 준비 줄(${b.lines}줄, 화면 안)`, b.text);
  }
  const readyPhone = { idx: flat(await P[0].locator('.lesson-index strong').innerText()), cap: flat(await P[0].locator('.lesson-caption').innerText()), label: flat(await btn(P[0]).innerText()) };
  const waitingPhone = { idx: flat(await P[4].locator('.lesson-index strong').innerText()), cap: flat(await P[4].locator('.lesson-caption').innerText()), label: flat(await btn(P[4]).innerText()) };
  expect(T, readyPhone.idx === '준비 완료' && /경기가 시작되면 이 화면이 자동으로 바뀌어요/.test(readyPhone.cap) && !/눌러/.test(readyPhone.cap), '이미 준비한 폰: "준비 완료 · 경기가 시작되면 이 화면이 자동으로 바뀌어요"(다시 누르라는 말 없음)', JSON.stringify(readyPhone));
  expect(T, /준비됐어요를 눌러 주세요/.test(waitingPhone.cap), '아직 준비 안 한 폰: 준비를 눌러 달라는 말', JSON.stringify(waitingPhone));
  await R.shotH('2-1분-뒤-공용'); await P[0].screenshot({ path: `${OUT}/B-2-1분-뒤-준비한-폰320.png` }); await P[4].screenshot({ path: `${OUT}/B-2-1분-뒤-준비-전-폰390.png` });
  // 한 명 더 끊김 → 복귀
  await R.drop(2); await sleep(2500);
  box = await R.box();
  expect(T, /현재 연결된 분 중 준비 2 \/ 6명/.test(box) && /2명 더 준비되면 시작합니다/.test(box) && (await R.st()).phase === 'rules' && !(await R.st()).wait, '1분 뒤 준비한 사람이 한 명 더 끊김: 다시 기다리지 않고 숫자만 바뀜("준비 2 / 6명 · 2명 더")', box);
  await R.back(2); await sleep(2500);
  box = await R.box();
  expect(T, /현재 연결된 분 중 준비 3 \/ 7명/.test(box), '그 사람이 돌아오면 다시 "준비 3 / 7명"(눌러 둔 준비가 살아 있음)', box);
  await btn(P[3]).tap();
  await R.phase('play', 15000);
  s = await R.st();
  expect(T, s.game.players === 8 && s.game.absent?.length === 1, '연결된 한 명이 더 준비하자 원래 8명 명단으로 시작(끊긴 한 명은 끊긴 채)', JSON.stringify(s.game));
  await writeFile(`${OUT}/B.txt`, S.lines.join('\n') + '\n');
  say(T, `끝. 실패 ${S.fails} · 브라우저 오류 ${S.errors.length}${S.errors.length ? ' ' + JSON.stringify(S.errors.slice(0, 5)) : ''}`);
  await S.close();
  return S;
}
let fails = 0, errs = 0;
for (const k of WHICH.split(',')) { const S = await (k === 'A' ? roomA() : roomB()); fails += S.fails; errs += S.errors.length; }
console.log(`DONE 실패 ${fails} 오류 ${errs}`);
