// PR #220 검수(12.21-4): "끊긴 사람 기다리기"를 실제 방(공용 화면 1 + 폰 여러 대)으로 만들어 본다.
// 저장소의 config.js를 그대로 쓴다(평균의 3분의 2 상의 300초, 기다리는 한도 60초). 검수 도구이며 앱이나 시험 묶음에는 들어가지 않는다.
//   node wait.mjs <저장소> <결과 폴더> [방 이름들: A,B,C,D,E,F]
// 방 A(평균의 3분의 2, 참가 8 + 구경 1): 설명 중·상의 중 끊김과 복귀·새로고침(시계 그대로, 안내 없음), 모두 준비해도 한 명이 끊겨 있으면 시작 안 함,
//        5분이 끝난 뒤 1분 기다림(글자, 폰 세 크기), 1분 뒤 그 사람 없이 시작, 첫 판 101점, 같은 끊김으로 다시 멈추지 않음,
//        돌아왔다 다시 끊기면 멈춤, 다른 사람이 끊기면 남은 한도만, 한도를 다 쓰면 더 멈추지 않음
// 방 B(최저가 시장, 상의 2분, 8명): 준비한 사람이 끊긴 채 1분이 지남 → 접속한 사람의 과반이 안 되면 그대로, 채우면 시작. 다시 고르는 화면으로 가지 않음
// 방 C(십이장기 1:1): 상의가 없는 게임은 설명이 끝나면 1분, 그 뒤 혼자 준비해 시작하면 끊긴 사람은 어떻게 되는지
// 방 D(네모 세기 4명): 문제 푸는 중 한 명이 끊겨도 멈추지 않음, 마감 그대로
// 방 E(헥사곤 1:1): 외우는 중 한 명이 끊겨도 멈추지 않음
// 방 F(시간 경매 3명): 누르는 중 다른 사람이 끊김 → 멈춤 → 돌아오면 3초 예고, 다시 누른 사람만 이어짐
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const [REPO, OUT, WHICH = 'A,B,C,D,E,F'] = process.argv.slice(2);
const { chromium } = await import(REPO + '/node_modules/playwright-core/index.mjs');
const { startRelay } = await import(REPO + '/server/relay.js');
await mkdir(OUT, { recursive: true });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const relay = await startRelay({ host: '127.0.0.1', port: 0, quiet: true, files: { '/config.js': await readFile(REPO + '/config.js', 'utf8') } });
const base = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const t0 = Date.now();
const lines = [], errors = [];
let fails = 0;
const say = (tag, text) => { const s = `[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}초] ${tag} ${text}`; lines.push(s); console.log(s); };
const expect = (tag, cond, text, extra = '') => { if (!cond) fails++; say(tag, `${cond ? '통과' : '★실패'} · ${text}${extra ? ' → ' + extra : ''}`); return cond; };
const flat = (t) => (t || '').replace(/\s+/g, ' ').trim();

const NAMES = ['다온', '라온', '하늘', '서우', '고양이집사', '가람', '우주', '가을', '구경꾼'];
const SIZES = [[320, 568], [360, 640], [390, 844]];

async function mkRoom(tag, n) {
  const hctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  await hctx.addInitScript(() => { window.speechSynthesis.speak = (u) => { setTimeout(() => { u.onstart?.(); u.onend?.(); }, 5); }; });
  const host = await hctx.newPage();
  host.on('pageerror', (e) => errors.push(`${tag} host: ${e.message}`));
  host.setDefaultTimeout(20000);
  await host.goto(base + '/host.html?new=1');
  await host.waitForSelector('.code.xl');
  const code = (await host.textContent('.code.xl')).trim();
  const phones = [], ctxs = [];
  const watch = (p, i) => { p.on('pageerror', (e) => errors.push(`${tag} phone${i}: ${e.message}`)); p.setDefaultTimeout(20000); };
  for (let i = 0; i < n; i++) {
    const [w, h] = SIZES[i] || [390, 844];
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    watch(p, i);
    await p.goto(`${base}/play.html?room=${code}`);
    await p.fill('input[name=name]', NAMES[i]);
    await p.getByRole('button', { name: '참가하기', exact: true }).tap();
    await p.locator('header .who').waitFor();
    await p.locator('[data-act="ready"]').tap();
    phones.push(p); ctxs.push(ctx);
  }
  await host.waitForFunction((np) => window.__engine.pub.roster.filter((r) => r.ready).length === np, n, { timeout: 60000 });
  const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
  const R = {
    tag, host, phones, ctxs, uids, code,
    cmd: (type, payload = {}) => host.evaluate(([t, p]) => window.__engine.command(t, p), [type, payload]),
    click: (text) => host.getByRole('button', { name: text, exact: true }).click(),
    // 공용 화면이 가진 상태(공개값 + 엔진 안의 값)
    st: () => host.evaluate(() => { const e = window.__engine, r = e.s.rules, g = e.s.game; return { phase: e.pub.phase, wait: e.pub.wait || null, now: e.conn.serverNow(), paused: e.pub.paused, by: e.pub.pausedBy, pausedAt: e.pub.pausedAt, err: e.pub.err,
      pubRules: e.pub.rules,
      in: r ? { read: r.read, talkStarted: !!r.talkStarted, talkUntil: r.talkUntil || null, ok: Object.keys(r.ok).length, expired: !!r.waitExpired, wait: r.wait ? { at: r.wait.at, until: r.wait.until, missing: r.wait.missing } : null } : null,
      picked: e.s.setup?.picked?.length ?? null,
      game: g ? { id: g.id, players: g.players.length, waited: g.waited, absent: g.absentAtStart || null, waitUsed: e.pub.game?.waitUsed, vp: e.pub.game?.view?.phase, round: e.pub.game?.view?.round } : null,
      off: Object.keys(e.s.roster).filter((u) => !e.online[u] && u[0] !== '@') }; }),
    okN: (k) => host.waitForFunction((k) => (window.__engine.pub.rules?.ok.length ?? -1) === k, k),
    phase: (ph, timeout = 20000) => host.waitForFunction((ph) => window.__engine.pub.phase === ph, ph, { timeout }),
    box: async () => flat(await host.locator('.ready-box').innerText().catch(() => '(준비 칸 없음)')),
    banner: async () => flat((await host.locator('.banner').allInnerTexts().catch(() => [])).join(' / ')),
    shotH: (name) => host.screenshot({ path: `${OUT}/${tag}-${name}.png` }),
    // 폰 i의 탭을 닫아 끊긴 것으로 만들고, 공용 화면이 알아챌 때까지 기다린다
    drop: async (i) => { await phones[i].close(); await host.waitForFunction((u) => window.__engine.online && !window.__engine.online[u], uids[i], { timeout: 20000 }); },
    // 같은 폰으로 다시 들어온다(같은 브라우저 저장소 = 같은 사람)
    back: async (i) => { const p = await ctxs[i].newPage(); watch(p, i); await p.goto(`${base}/play.html?room=${code}`); phones[i] = p;
      await host.waitForFunction((u) => !!window.__engine.online?.[u], uids[i], { timeout: 20000 }); await p.waitForFunction(() => !!window.__session?.pub, null, { timeout: 20000 }); return p; },
  };
  return R;
}
const btn = (p) => p.locator('[data-act="rulesOk"]');
const bar = async (p) => flat(await p.locator('.ready-bar').innerText().catch(() => '(준비 줄 없음)'));
const pBanner = async (p) => flat((await p.locator('.banner').allInnerTexts().catch(() => [])).join(' / '));
const shot = (R, p, name) => p.screenshot({ path: `${OUT}/${R.tag}-${name}.png` });
const overX = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
const bannerBox = (p) => p.evaluate(() => { const b = document.querySelector('.banner'); if (!b) return null; const r = b.getBoundingClientRect(); return { h: Math.round(r.height), lines: Math.round(r.height / (parseFloat(getComputedStyle(b).lineHeight) || 20)), right: Math.round(r.right - innerWidth) }; });

/** 엔진 명령으로 게임을 고르고 규칙 안내를 연다(카드 화면을 거치지 않는다). */
async function openRules(R, id, pick, eve = false) {
  if (eve) { await R.click('탈락 기록 시작'); await R.host.waitForFunction(() => !!window.__engine.s.gb); }
  await R.cmd('setup.open'); await R.cmd('setup.game', { id }); await R.cmd('setup.none');
  for (const u of pick) await R.cmd('setup.toggle', { uid: u });
  await sleep(300);
  const r = await R.cmd('setup.rules');
  await R.host.waitForFunction(() => window.__engine.pub.phase === 'rules' && !!window.__engine.pub.rules, null, { timeout: 30000 }).catch((e) => { throw new Error('규칙 안내가 열리지 않음: ' + JSON.stringify(r)); });
}
const readDone = async (R) => { await R.click('설명 마치기'); await R.host.waitForFunction(() => window.__engine.pub.rules?.read === true || window.__engine.pub.phase === 'play'); };
const noWait = (s) => !s.wait && !s.in?.wait;

// ---------------------------------------------------------------- 방 A
async function roomA() {
  const T = 'A', R = await mkRoom(T, 9), P = R.phones, H = R.host, U = R.uids;
  await openRules(R, 'two-thirds', U.slice(0, 8), true);
  await btn(P[0]).waitFor();
  // 1) 설명 중 끊김
  await R.drop(7); await sleep(4000);
  let s = await R.st();
  expect(T, s.phase === 'rules' && noWait(s) && !/기다리/.test(await R.banner()) && !/기다리/.test(await pBanner(P[0])), '설명 중에 한 명이 끊겨도 기다린다는 안내가 없고 설명이 그대로 이어짐', `공용 맨 위: "${await R.banner()}" | 준비 칸: ${await R.box()}`);
  await R.back(7); await btn(P[7]).waitFor();
  say(T, `설명 중에 돌아온 폰: ${await bar(P[7])} | 버튼 "${flat(await btn(P[7]).innerText())}"`);
  // 2) 상의 시작
  await readDone(R);
  await H.waitForFunction(() => !!window.__engine.pub.rules?.talkUntil);
  s = await R.st();
  const until = s.in.talkUntil;
  expect(T, until - s.now > 295000, '상의 5분 시작', `남은 ${((until - s.now) / 1000).toFixed(1)}초`);
  await Promise.all(P.slice(0, 8).map((p) => p.waitForFunction(() => !!window.__session.pub.rules?.talkUntil)));
  await btn(P[7]).tap(); await R.okN(1);
  // 3) 상의 중 준비한 사람이 끊김
  await R.drop(7); await sleep(5000);
  s = await R.st();
  expect(T, s.phase === 'rules' && noWait(s) && s.in.talkUntil === until && s.in.ok === 1, '상의 중 한 명이 끊겨도 5분 시계는 그대로, 기다림을 세지 않음(그 사람의 준비 표시도 남음)', `남은 ${((until - s.now) / 1000).toFixed(0)}초 | ${await R.box()}`);
  const b3h = await R.banner(), b3p = await pBanner(P[0]);
  expect(T, !/기다리/.test(b3h) && !/기다리/.test(b3p), '상의 중에는 공용 화면에도 폰에도 "기다린다"는 띠가 뜨지 않음', `공용: "${b3h}" | 폰: "${b3p}"`);
  await R.shotH('3-상의중-한명-끊김-공용'); await shot(R, P[0], '3-상의중-한명-끊김-폰320');
  // 4) 돌아옴: 같은 상의 화면, 같은 시계
  await sleep(12000);
  const back = await R.back(7);
  await back.waitForFunction(() => !!window.__session.pub.rules?.talkUntil);
  await btn(back).waitFor();
  s = await R.st();
  const backUntil = await back.evaluate(() => window.__session.pub.rules.talkUntil);
  const backLabel = flat(await btn(back).innerText());
  expect(T, backUntil === until && s.in.talkUntil === until && s.in.ok === 1 && backLabel === '준비 완료 (누르면 취소)' && s.phase === 'rules' && s.picked === 8,
    '끊겼다 돌아온 폰은 같은 상의 화면·같은 시계를 보고, 눌러 둔 준비도 그대로(설명을 다시 듣거나 참가자를 다시 고르지 않음)', `${await bar(back)} | 버튼 "${backLabel}"`);
  await sleep(700); await shot(R, back, '4-돌아온-폰390');
  // 5) 다른 폰 새로고침
  await P[2].reload(); await btn(P[2]).waitFor(); await P[2].waitForFunction(() => !!window.__session?.pub?.rules?.talkUntil);
  s = await R.st();
  expect(T, s.in.talkUntil === until && noWait(s), '상의 중 폰을 새로고침해도 시계 그대로, 기다림 없음', await bar(P[2]));
  // 6) 다시 끊김 → 나머지 7명이 모두 준비 → 시작하지 않음
  await R.drop(7);
  for (const p of P.slice(0, 7)) await btn(p).tap();
  await R.okN(8); await sleep(2500);
  s = await R.st();
  expect(T, s.phase === 'rules' && s.in.ok === 8 && noWait(s) && s.in.talkUntil === until, '8명 모두 준비 표시지만 한 명이 끊겨 있으면 시작하지 않음(기다림도 아직 세지 않음)', await R.box());
  await R.shotH('6-모두준비-한명-끊김-공용');
  // 7) 공용 화면의 "지금 시작"
  const startBtn = H.getByRole('button', { name: '지금 시작', exact: true });
  const dis = await startBtn.isDisabled();
  if (!dis) await startBtn.click();
  await sleep(1500);
  s = await R.st();
  expect(T, s.phase === 'rules', `상의 중 한 명이 끊긴 채 공용 화면 "지금 시작"을 눌러도 시작하지 않음(버튼 ${dis ? '눌리지 않음' : '눌림'})`, `알림: "${s.err || ''}" | 맨 위: "${await R.banner()}"`);
  await R.shotH('7-지금시작-누른-뒤-공용');
  if (s.err) await R.cmd('error.clear');
  // 8) 공용 화면 새로고침
  await H.reload();
  await H.waitForFunction(() => window.__engine?.pub?.phase === 'rules' && !!window.__engine.pub.rules?.talkUntil, null, { timeout: 20000 });
  await sleep(2500);
  s = await R.st();
  expect(T, s.in.talkUntil === until && s.in.ok === 8 && noWait(s) && s.phase === 'rules', '공용 화면을 새로고침해도 상의 시계·준비가 그대로, 기다림 없음', await R.box());
  // 9) 5분이 끝남 → 그때부터 1분
  await sleep(Math.max(0, until - s.now - 3000));
  await R.shotH('9-끝나기-직전-공용');
  await H.waitForFunction(() => !!window.__engine.pub.wait, null, { timeout: 15000 });
  s = await R.st();
  const w = s.in.wait;
  expect(T, s.phase === 'rules' && s.wait.count === 1 && w.until - w.at === 60000 && w.at - until >= 0 && w.at - until < 2500, '5분이 끝난 순간부터 1분 기다림이 시작', `5분 끝보다 ${w.at - until}ms 뒤에 시작, 한도 ${(w.until - w.at) / 1000}초`);
  await sleep(1200);
  const hb = await R.banner();
  expect(T, /가을 님 폰을 기다리고 있어요/.test(hb) && /남음/.test(hb), '공용 화면에 누구를 기다리는지와 남은 시간이 뜸', hb);
  say(T, `기다리는 중 공용 준비 칸: ${await R.box()}`);
  await R.shotH('9-1분-기다림-공용');
  for (const i of [0, 1, 2]) {
    const txt = await pBanner(P[i]), ox = await overX(P[i]), bb = await bannerBox(P[i]);
    expect(T, /기다리고 있어요/.test(txt) && ox <= 2, `1분 기다리는 중 폰 ${SIZES[i].join('×')}: 띠가 뜨고 가로 넘침 없음(${bb?.lines}줄)`, `${txt} | 준비 줄: ${await bar(P[i])}`);
    await shot(R, P[i], `9-1분-기다림-폰${SIZES[i][0]}`);
  }
  expect(T, await startBtn.isDisabled(), '기다리는 1분 동안 공용 화면 "지금 시작"은 눌리지 않음');
  // 10) 기다리는 중 새로고침
  await sleep(15000);
  await P[0].reload(); await P[0].waitForFunction(() => !!window.__session?.pub?.wait, null, { timeout: 20000 });
  await H.reload(); await H.waitForFunction(() => window.__engine?.pub?.phase === 'rules' && !!window.__engine.pub.wait, null, { timeout: 20000 });
  await sleep(2000);
  s = await R.st();
  expect(T, s.in.wait && s.in.wait.until === w.until, '기다리는 중 폰·공용 화면을 새로고침해도 1분이 늘어나지 않음', `남은 ${((w.until - s.now) / 1000).toFixed(0)}초`);
  // 11) 1분이 끝남 → 끊긴 채로 시작
  await R.phase('play', w.until - s.now + 15000);
  s = await R.st();
  expect(T, s.game.players === 8 && !s.paused && s.game.absent?.length === 1 && s.game.absent[0] === U[7] && s.now - w.until < 8000, '1분이 지나자 다시 고르는 화면 없이 8명 명단 그대로 시작(접속한 7명이 모두 준비해 둠), 멈추지 않음', `1분 끝난 지 ${((s.now - w.until) / 1000).toFixed(1)}초 뒤`);
  await sleep(1500); await R.shotH('11-끊긴-채-시작-공용'); await shot(R, P[1], '11-끊긴-채-시작-폰360');
  // 12) 첫 판: 7명이 내도 끊긴 사람 때문에 멈추지 않고, 마감에 그 사람은 101점
  await H.waitForFunction(() => window.__engine.pub.game?.view?.phase === 'pick', null, { timeout: 20000 });
  for (let i = 0; i < 7; i++) { await P[i].waitForFunction(() => window.__session.pub.game?.view?.phase === 'pick'); await P[i].evaluate((x) => window.__session.sendGame({ t: 'pick', r: 1, x }), 20 + i * 5); }
  await sleep(6000);
  s = await R.st();
  const v1 = await H.evaluate(() => { const v = window.__engine.pub.game.view; return { phase: v.phase, done: v.players.filter((p) => p.done).length, left: v.deadline - window.__engine.conn.serverNow(), away: v.players.filter((p) => p.away).map((p) => p.name) }; });
  expect(T, !s.paused && !s.wait && v1.phase === 'pick' && v1.done === 7, '첫 판: 7명이 냈고 끊긴 한 명을 기다리며 판은 멈추지 않고 마감까지 감', `마감까지 ${(v1.left / 1000).toFixed(0)}초, 자리 비움 표시: ${v1.away.join(',') || '없음'} | 공용 맨 위: "${await R.banner()}"`);
  await R.shotH('12-첫판-7명-제출-공용');
  await sleep(24000);
  const v1b = await H.evaluate(() => window.__engine.pub.game.view.players.filter((p) => p.away).map((p) => p.name));
  say(T, `끊긴 지 한참 뒤 공용 화면의 자리 비움 표시: ${v1b.join(',') || '없음'}`);
  await H.waitForFunction(() => ['show', 'gap'].includes(window.__engine.pub.game?.view?.phase) || window.__engine.pub.game?.view?.round > 1, null, { timeout: 170000 });
  const d1 = await H.evaluate((u) => { const st = window.__engine.s.game.st; return { dist: st.dist?.[u], hist: st.hist?.[0] ? { n: st.hist[0].n, miss: st.hist[0].miss } : null, total: st.total?.[u] ?? st.score?.[u] }; }, U[7]);
  s = await R.st();
  const unit = (await import(REPO + '/games/two-thirds.logic.js')).UNIT;
  expect(T, !s.paused && s.game.waited === 0 && d1.dist === 101 * unit && d1.hist?.miss === 1, '첫 판 마감: 끊긴 사람은 못 낸 벌점 101점, 그동안 게임은 한 번도 멈추지 않음', `벌점 ${d1.dist / unit}점, 낸 사람 ${d1.hist?.n}명·못 낸 사람 ${d1.hist?.miss}명`);
  await sleep(1500); await R.shotH('12-첫판-결과-공용');
  // 13) 둘째 판에 돌아옴 → 낼 수 있음
  await H.waitForFunction(() => { const v = window.__engine.pub.game?.view; return v?.phase === 'pick' && v.round === 2; }, null, { timeout: 40000 });
  const b7 = await R.back(7);
  await b7.waitForFunction(() => window.__session.pub.game?.view?.phase === 'pick');
  await sleep(1500);
  s = await R.st();
  expect(T, !s.paused && !s.game.absent, '끊겼던 사람이 둘째 판에 돌아오면 바로 숫자 내는 화면', flat(await b7.locator('main').innerText().catch(() => '')).slice(0, 80));
  await shot(R, b7, '13-둘째판-돌아온-폰');
  await b7.evaluate(() => window.__session.sendGame({ t: 'pick', r: 2, x: 33 }));
  await sleep(1200);
  // 14) 돌아온 사람이 다시 끊김 → 이번에는 멈춤(한도 60초)
  await R.drop(7);
  await H.waitForFunction(() => window.__engine.pub.paused && window.__engine.pub.pausedBy === 'connection', null, { timeout: 15000 });
  s = await R.st();
  expect(T, s.paused && s.wait.count === 1 && Math.abs(s.wait.until - s.pausedAt - 60000) < 50, '돌아왔던 사람이 게임 중 다시 끊기면 모두 멈추고 최대 1분 기다림', `한도 ${((s.wait.until - s.pausedAt) / 1000).toFixed(1)}초`);
  await sleep(1200);
  say(T, `게임 중 기다림 공용 맨 위: "${await R.banner()}" | 폰: "${await pBanner(P[0])}"`);
  await R.shotH('14-게임중-기다림-공용'); await shot(R, P[0], '14-게임중-기다림-폰320'); await shot(R, P[2], '14-게임중-기다림-폰390');
  await sleep(12000);
  await R.back(7);
  await sleep(800);
  say(T, `돌아온 직후 공용 맨 위: "${await R.banner()}"`);
  await H.waitForFunction(() => !window.__engine.pub.paused, null, { timeout: 15000 });
  s = await R.st();
  const used1 = s.game.waited;
  expect(T, used1 > 10000 && used1 < 25000, '돌아오면 3초 예고 뒤 이어짐', `이번에 쓴 기다림 ${(used1 / 1000).toFixed(1)}초`);
  // 15) 다른 사람이 끊김 → 남은 한도만
  await R.drop(3);
  await H.waitForFunction(() => window.__engine.pub.paused && window.__engine.pub.pausedBy === 'connection', null, { timeout: 15000 });
  s = await R.st();
  expect(T, Math.abs((s.wait.until - s.pausedAt) - (60000 - used1)) < 50, '같은 게임에서 다른 사람이 또 끊기면 남은 한도만 기다림(합쳐서 1분)', `이번 한도 ${((s.wait.until - s.pausedAt) / 1000).toFixed(1)}초 = 60 − ${(used1 / 1000).toFixed(1)}`);
  await H.waitForFunction(() => !window.__engine.pub.paused, null, { timeout: 70000 });
  s = await R.st();
  expect(T, s.game.waited === 60000 && s.game.waitUsed === true && !s.paused, '한도를 다 쓰자 그 사람 없이 이어짐', `합계 ${(s.game.waited / 1000).toFixed(0)}초`);
  // 16) 한도를 다 쓴 뒤 또 끊김 → 멈추지 않음
  await R.drop(5); await sleep(5000);
  s = await R.st();
  expect(T, !s.paused && !s.wait, '한도를 다 쓴 뒤에는 누가 끊겨도 더 멈추지 않음', `끊긴 사람 ${s.off.length}명`);
  await sleep(21000);
  const aw = await H.evaluate(() => window.__engine.pub.game.view.players.filter((p) => p.away).map((p) => p.name));
  say(T, `한도를 다 쓴 뒤 공용 화면의 자리 비움 표시: ${aw.join(',') || '없음'}`);
  await R.shotH('16-한도-다-쓴-뒤-공용');
}

// ---------------------------------------------------------------- 방 B
async function roomB() {
  const T = 'B', R = await mkRoom(T, 8), P = R.phones, H = R.host, U = R.uids;
  await openRules(R, 'price-market', U, false);
  await btn(P[0]).waitFor();
  for (const i of [0, 1, 2]) await btn(P[i]).tap();   // 이 게임은 설명 중에도 준비할 수 있다
  await R.okN(3);
  await R.drop(0); await sleep(3000);
  let s = await R.st();
  expect(T, noWait(s), '최저가 시장: 설명 중에 준비한 사람이 끊겨도 기다림을 세지 않음', await R.box());
  await readDone(R);
  await H.waitForFunction(() => !!window.__engine.pub.rules?.talkUntil);
  s = await R.st();
  const until = s.in.talkUntil;
  expect(T, until - s.now > 115000 && until - s.now <= 120000 && noWait(s), '최저가 시장: 상의 2분 시작(한 명 끊긴 채), 기다림 없음', `남은 ${((until - s.now) / 1000).toFixed(0)}초`);
  await sleep(Math.max(0, until - s.now - 1000));
  await H.waitForFunction(() => !!window.__engine.pub.wait, null, { timeout: 15000 });
  s = await R.st();
  const w = s.in.wait;
  expect(T, w.until - w.at === 60000 && w.at - until < 2500, '2분이 끝난 순간부터 1분 기다림', `2분 끝보다 ${w.at - until}ms 뒤`);
  await R.phase('rules');
  await H.waitForFunction(() => !window.__engine.pub.wait, null, { timeout: 75000 });
  await sleep(1500);
  s = await R.st();
  expect(T, s.phase === 'rules' && s.picked === 8 && s.in.expired && s.pubRules.waitExpired === true && s.in.ok === 3, '1분이 지났고 접속한 7명 가운데 준비는 2명: 시작하지 않고, 참가자를 다시 고르는 화면으로도 가지 않음', `공용 준비 칸: ${await R.box()}`);
  say(T, `1분 뒤 폰(아직 준비 안 함): ${await bar(P[4])} | 폰(준비함): ${await bar(P[1])} | 공용 맨 위: "${await R.banner()}"`);
  await R.shotH('1-1분-뒤-과반-모자람-공용'); await shot(R, P[1], '1-1분-뒤-폰360'); await shot(R, P[2], '1-1분-뒤-폰390');
  await btn(P[3]).tap(); await R.okN(4); await sleep(2500);
  s = await R.st();
  expect(T, s.phase === 'rules', '끊긴 사람의 준비까지 4명 표시(8명 가운데 4명)지만 접속한 7명 가운데는 3명이라 시작하지 않음', `공용 준비 칸: ${await R.box()} | 폰: ${await bar(P[4])}`);
  await R.shotH('2-표시는-4명-공용');
  await btn(P[4]).tap();
  await R.phase('play', 15000);
  s = await R.st();
  expect(T, s.game.players === 8 && !s.paused && s.game.absent?.[0] === U[0], '접속한 7명 가운데 4명째가 준비하자 8명 명단으로 시작, 멈추지 않음', JSON.stringify(s.game));
  await sleep(3000);
  const b0 = await R.back(0);
  await sleep(2500);
  s = await R.st();
  expect(T, !s.game.absent && !s.paused, '시작한 뒤 돌아오면 그대로 이어서 함', flat(await b0.locator('main').innerText().catch(() => '')).slice(0, 80));
  await shot(R, b0, '3-시작-뒤-돌아온-폰320');
}

// ---------------------------------------------------------------- 방 C
async function roomC() {
  const T = 'C', R = await mkRoom(T, 2), P = R.phones, H = R.host, U = R.uids;
  await openRules(R, 'twelve-janggi', U, false);
  await btn(P[0]).waitFor();
  await R.drop(1); await sleep(3000);
  let s = await R.st();
  expect(T, noWait(s), '십이장기(1:1): 설명 중에 상대가 끊겨도 기다림을 세지 않음');
  await readDone(R);
  await H.waitForFunction(() => !!window.__engine.pub.wait, null, { timeout: 10000 });
  s = await R.st();
  const w = s.in.wait;
  expect(T, w.until - w.at === 60000, '상의가 없는 게임은 설명이 끝난 순간부터 1분 기다림', `공용 맨 위: "${await R.banner()}"`);
  await btn(P[0]).tap(); await R.okN(1); await sleep(1500);
  s = await R.st();
  expect(T, s.phase === 'rules', '기다리는 1분 동안은 혼자 준비해도 시작하지 않음', await R.box());
  await R.shotH('1-1대1-기다림-공용'); await shot(R, P[0], '1-1대1-기다림-폰320');
  await R.phase('play', 75000);
  s = await R.st();
  const first = await H.evaluate(() => { const e = window.__engine, st = e.s.game.st; return { turn: st.turn, players: e.s.game.players, deadline: st.deadline ?? st.until ?? null, now: e.conn.serverNow() }; });
  expect(T, s.game.players === 2 && !s.paused && s.game.absent?.[0] === U[1], '1분이 지나자 끊긴 상대를 둔 채 1:1이 시작, 멈추지 않음', JSON.stringify(first));
  await sleep(1500); await R.shotH('2-1대1-시작-공용'); await shot(R, P[0], '2-1대1-시작-폰320');
  // 접속한 사람 차례면 한 수 둔다(보드의 첫 가능한 수)
  const mine = await P[0].evaluate(() => { const s = window.__session; return { priv: Object.keys(s.priv?.view || {}), turnMe: s.pub.game.view.turn }; }).catch(() => null);
  say(T, `시작 직후 폰이 아는 것: ${JSON.stringify(mine)} | 공용 화면 글: ${flat(await H.locator('main').innerText()).slice(0, 160)}`);
  const at = Date.now();
  await H.waitForFunction(() => window.__engine.pub.phase === 'result', null, { timeout: 200000 }).catch(() => {});
  s = await R.st();
  const res = await H.evaluate(() => { const r = window.__engine.pub.result; return r ? { rank: r.res.rankings.map((x) => ({ rank: x.rank, ids: x.ids, label: x.label })), out: r.res.eliminated, note: r.res.note } : null; });
  say(T, `시작 ${((Date.now() - at) / 1000).toFixed(0)}초 뒤 단계 ${s.phase}, 결과: ${JSON.stringify(res)} (끊긴 사람 = ${U[1]})`);
  await R.shotH('3-1대1-끝-공용');
}

// ---------------------------------------------------------------- 방 D
async function roomD() {
  const T = 'D', R = await mkRoom(T, 4), P = R.phones, H = R.host, U = R.uids;
  await openRules(R, 'square-count', U, false);
  await btn(P[0]).waitFor();
  await readDone(R);
  for (const p of P) await btn(p).tap().catch(() => {});
  await R.phase('play', 20000);
  await H.waitForFunction(() => !!window.__engine.pub.game?.view?.q, null, { timeout: 40000 });
  await sleep(4000);
  const q0 = await H.evaluate(() => ({ deadline: window.__engine.pub.game.view.q.deadline, n: window.__engine.pub.game.view.q.n, now: window.__engine.conn.serverNow() }));
  await R.drop(3); await sleep(6000);
  let s = await R.st();
  let q1 = await H.evaluate(() => ({ deadline: window.__engine.pub.game.view.q?.deadline, away: Object.keys(window.__engine.s.game.st.away || {}) }));
  expect(T, !s.paused && !s.wait && q1.deadline === q0.deadline && s.game.waitUsed === true, '네모 세기: 푸는 중 한 명이 끊겨도 멈추지 않고 문제 마감도 그대로', `공용 맨 위: "${await R.banner()}" | 폰: "${await pBanner(P[0])}"`);
  await R.shotH('1-네모세기-한명-끊김-공용'); await shot(R, P[0], '1-네모세기-한명-끊김-폰320');
  await sleep(20000);
  q1 = await H.evaluate(() => ({ deadline: window.__engine.pub.game.view.q?.deadline, away: Object.keys(window.__engine.s.game.st.away || {}) }));
  s = await R.st();
  expect(T, !s.paused && q1.away.includes(U[3]), '네모 세기: 끊긴 지 20초가 넘으면 그 사람을 빼고 진행(자리 비움 표시), 여전히 멈추지 않음', JSON.stringify(q1.away));
  await R.shotH('2-네모세기-자리비움-공용');
  await R.back(3); await sleep(3000);
  q1 = await H.evaluate(() => ({ away: Object.keys(window.__engine.s.game.st.away || {}) }));
  s = await R.st();
  expect(T, !s.paused && !q1.away.includes(U[3]) && s.game.waited === 0, '네모 세기: 돌아오면 바로 이어서 풂');
}

// ---------------------------------------------------------------- 방 E
async function roomE() {
  const T = 'E', R = await mkRoom(T, 2), P = R.phones, H = R.host, U = R.uids;
  await openRules(R, 'hexagon', U, false);
  await btn(P[0]).waitFor();
  await readDone(R);
  for (const p of P) await btn(p).tap().catch(() => {});
  await R.phase('play', 20000);
  await sleep(2500);
  const hx = () => H.evaluate(() => { const st = window.__engine.s.game.st; return { phase: st.phase, until: st.memoUntil ?? st.gapUntil ?? st.silenceUntil ?? null, bi: st.bi }; });
  await H.waitForFunction(() => window.__engine.s.game.st.phase === 'memo', null, { timeout: 30000 });
  const v0 = await hx();
  await R.drop(1); await sleep(6000);
  let s = await R.st();
  const v1 = await hx();
  expect(T, !s.paused && !s.wait && s.game.waitUsed === true && v1.phase === 'memo' && v1.until === v0.until, '헥사곤: 한 명이 끊겨도 멈추지 않고 시계 그대로', `${JSON.stringify(v0)} → ${JSON.stringify(v1)} | 공용 맨 위: "${await R.banner()}"`);
  await R.shotH('1-헥사곤-한명-끊김-공용');
  await sleep(32000);
  s = await R.st();
  const v2 = await hx();
  expect(T, !s.paused && v2.phase !== 'memo', '헥사곤: 외우는 30초가 끝나 버저 단계로 넘어가도 멈추지 않음', JSON.stringify(v2));
  await R.shotH('2-헥사곤-다음-단계-공용');
  const b = await R.back(1); await sleep(2500);
  s = await R.st();
  expect(T, !s.paused && s.game.waited === 0, '헥사곤: 돌아오면 지금 단계 화면으로 이어짐', flat(await b.locator('main').innerText().catch(() => '')).slice(0, 80));
  await shot(R, b, '3-헥사곤-돌아온-폰');
}

// ---------------------------------------------------------------- 방 F
async function roomF() {
  const T = 'F', R = await mkRoom(T, 3), P = R.phones, H = R.host, U = R.uids;
  await openRules(R, 'time-auction', U, false);
  await btn(P[0]).waitFor();
  await readDone(R);
  for (const p of P) await btn(p).tap().catch(() => {});
  await R.phase('play', 20000);
  const stOf = () => H.evaluate(() => { const e = window.__engine, st = e.s.game.st; return { phase: st.phase, round: st.round, held: Object.keys(st.held), inn: st.in || [], rel: st.rel || {}, startAt: st.startAt, now: e.conn.serverNow(), paused: e.pub.paused, pausedAt: e.pub.pausedAt, keep: e.s.paused?.keep || null, goAt: e.pub.wait?.goAt ?? null, log: st.log }; });
  // 다온·라온이 화면의 버튼을 꾹 누르고 시작을 기다린다(손가락 대신 pointerdown을 보낸다)
  const down = (p) => p.locator('.ta-hold[data-k="hold"]').dispatchEvent('pointerdown', { pointerId: 5, bubbles: true });
  const up = (p) => p.evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 5, bubbles: true })));
  await H.waitForFunction(() => ['gap', 'ready'].includes(window.__engine.s.game.st.phase));
  for (const i of [0, 1]) { await P[i].locator('.ta-hold[data-k="hold"]').waitFor(); await down(P[i]); }
  await H.waitForFunction(() => window.__engine.s.game.st.phase === 'run', null, { timeout: 30000 });
  await sleep(2500);
  let a = await stOf();
  expect(T, a.held.length === 2 && a.inn.length === 2, '시간 경매: 두 명이 누른 채 경매가 돌아감', JSON.stringify({ held: a.held.length, in: a.inn.length }));
  // 누르지 않은 하늘이 끊김
  await R.drop(2);
  await H.waitForFunction(() => window.__engine.pub.paused && window.__engine.pub.pausedBy === 'connection', null, { timeout: 15000 });
  a = await stOf();
  const pausedAt = a.pausedAt, startAt = a.startAt;
  await sleep(1200);
  say(T, `멈춘 동안 공용 맨 위: "${await R.banner()}" | 누르던 폰의 안내: ${flat(await P[0].locator('main').innerText()).slice(0, 160)}`);
  await shot(R, P[0], '1-시간경매-멈춤-누르던-폰320'); await R.shotH('1-시간경매-멈춤-공용');
  await up(P[0]); await up(P[1]);                       // 멈춘 동안 둘 다 손을 뗀다
  await sleep(1500);
  a = await stOf();
  expect(T, a.held.length === 2 && a.paused, '시간 경매: 멈춘 동안 손을 떼도 바로 뗀 것으로 치지 않고 기다림', JSON.stringify({ held: a.held.length }));
  await R.back(2);
  await H.waitForFunction(() => !!window.__engine.pub.wait?.goAt, null, { timeout: 15000 });
  a = await stOf();
  expect(T, a.goAt - a.now > 1500 && a.goAt - a.now <= 3000, '시간 경매: 금방 돌아와도 3초 예고를 거침', `예고 ${((a.goAt - a.now) / 1000).toFixed(1)}초`);
  // 다온만 "이어서 누르기"
  const re = P[0].locator('.ta-hold[data-k="rehold"]');
  await re.waitFor({ timeout: 5000 });
  const label = flat(await re.innerText());
  const others = await P[2].locator('.ta-hold[data-k="rehold"]').count();
  await shot(R, P[0], '2-시간경매-이어서-누르기-폰320');
  await re.dispatchEvent('pointerdown', { pointerId: 5, bubbles: true });
  await H.waitForFunction(() => !window.__engine.pub.paused, null, { timeout: 15000 });
  await sleep(700);
  a = await stOf();
  const rel1 = a.rel[U[1]], rel0 = a.rel[U[0]];
  expect(T, others === 0 && a.held.includes(U[0]) && rel0 === undefined && rel1 !== undefined && Math.abs(rel1 - (pausedAt - startAt)) <= 120,
    '시간 경매: 예고 때 다시 누른 사람만 이어지고, 안 누른 사람은 멈춘 순간에 뗀 것으로 계산(누르지 않던 사람 폰에는 버튼 없음)', `버튼 글자 "${label}" | 안 누른 사람 기록 ${(rel1 / 1000).toFixed(2)}초, 멈춘 순간 ${((pausedAt - startAt) / 1000).toFixed(2)}초`);
  await sleep(1500);
  const before = a.log.length;
  await up(P[0]);
  await H.waitForFunction((n) => window.__engine.s.game.st.log.length > n, before, { timeout: 10000 });
  a = await stOf();
  const last = a.log[a.log.length - 1];
  expect(T, last && last.kind === 'win' && last.winner === U[0], '시간 경매: 이어 누른 사람이 손을 떼자 낙찰', JSON.stringify(last && { kind: last.kind, top: last.top }));
}

const rooms = { A: roomA, B: roomB, C: roomC, D: roomD, E: roomE, F: roomF };
const run = (k) => rooms[k]().catch((e) => { fails++; say(k, `★멈춤 · ${String(e.message || e).split('\n')[0]}`); });
const want = WHICH.split(',').filter((k) => rooms[k]);
// 오래 걸리는 방(A·B)은 먼저 열어 두고, 짧은 방은 그 사이에 차례로 한다.
const bg = [];
for (const k of ['A', 'B']) if (want.includes(k)) { bg.push(run(k)); await sleep(20000); }
for (const k of ['C', 'D', 'E', 'F']) if (want.includes(k)) await run(k);
await Promise.all(bg);
say('끝', `실패 ${fails}건, 브라우저 오류 ${errors.length}건${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`);
await writeFile(`${OUT}/wait.txt`, lines.join('\n') + '\n');
await browser.close(); await relay.close?.();
process.exit(fails || errors.length ? 1 : 0);
