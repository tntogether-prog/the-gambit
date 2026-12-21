// PR #227 검수(12.22-3): 자동 진행하는 하루를 크롬에서 연습 상대 8명으로 돌려, 공용 화면의 추첨·설명 머리글·결과 안내와 읽는 말을 본다.
//   node dealer.mjs <저장소> <결과 폴더>
// 설정: 메인 매치 여섯 종은 시험용 짧은 설정(tests-e2e/main-config.js), 설명 시계는 1/40. 나머지는 저장소 설정 그대로. 읽어 주기는 가짜(기록만).
import { writeFile } from 'node:fs/promises';
import { setup, mkHost, sleep, flat } from './lib.mjs';
const [REPO, OUT] = process.argv.slice(2);
const S = await setup(REPO, OUT, { fastGuide: true, mainShort: 1500 });
const T = 'C', { say, expect } = S;
const { host: H, code } = await mkHost(S, T);
const botsPage = await (await S.browser.newContext({ viewport: { width: 420, height: 900 } })).newPage();
botsPage.on('pageerror', (e) => S.errors.push(`C bots: ${e.message}`));
await botsPage.goto(`${S.base}/bots.html`);
await botsPage.fill('input[name=code]', code);
await botsPage.fill('input[name=n]', '8');
await botsPage.selectOption('select[name=speed]', 'turbo');
await botsPage.click('button:has-text("들여보내기")');
await botsPage.waitForFunction(() => window.__bots.list.filter((b) => b.bot).length === 8, null, { timeout: 30000 });
await H.waitForFunction(() => window.__engine.pub.roster.filter((r) => r.ready).length === 8, null, { timeout: 30000 });
const saved = await H.evaluate(async () => { const { defaultPlan, savedOf } = await import('/core/day-plan.js'); const p = defaultPlan(8); return { r: window.__engine.command('plan.save', { plan: savedOf(p) }), rounds: p.rounds.map((r) => ({ x: r.x, kind: r.kind, d: r.d, m: r.m, e: r.e, semi: !!r.semi })) }; });
say(T, `틀(8명 기본): ${JSON.stringify(saved.rounds)}`);
await sleep(500);
await H.getByRole('button', { name: '계획대로 자동 추첨', exact: true }).click();
const phase = (ph, timeout) => H.waitForFunction((ph) => window.__engine.pub.phase === ph, ph, { timeout });
const name = () => H.evaluate(() => { const e = window.__engine; return { id: e.s.setup?.gameId, kind: e.s.dealer?.step?.kind, n: e.s.setup?.picked?.length }; });
const txt = async (sel) => flat(await H.locator(sel).first().innerText().catch(() => '(없음)'));
const spoken = () => H.evaluate(() => window.__spoken.map((s) => ({ ...s })));
const hook = (text, sel, delay = 200) => H.evaluate(([text, sel, delay]) => { window.__lastHook = null; window.__afterEnd = { text, sel, delay }; }, [text, sel, delay]);

for (let g = 1; g <= 2; g++) {
  await H.waitForFunction(() => window.__engine.pub.phase === 'setup' && !!window.__engine.pub.dealer, null, { timeout: 30000 });
  await sleep(700);
  const info = await name();
  say(T, `경기 ${g} 추첨(${info.kind}, ${info.n}명): 윗줄 "${await txt('.deal-line')}" · 제목 "${await txt('.deal-draw h2')}" · 안내 "${await txt('.deal-draw .hint')}"`);
  expect(T, !/undefined|NaN/.test(await txt('.deal-draw')), `경기 ${g} 추첨 화면에 깨진 글자 없음`);
  await H.screenshot({ path: `${OUT}/C-${g}a-추첨-공용.png` });
  await phase('rules', 20000);
  await sleep(400);
  const route = await txt('.lesson-route');
  say(T, `경기 ${g} 설명(${(await name()).id}): 제목 아래 줄 "${route}" · 준비 칸: ${await txt('.ready-box')}`);
  expect(T, route !== '(없음)' && !/undefined|NaN/.test(route), `경기 ${g} 설명 화면 제목 아래에 실제 대진 줄이 나옴`, route);
  await H.screenshot({ path: `${OUT}/C-${g}b-설명-공용.png` });
  await phase('play', 120000);
  const t0 = Date.now();
  await phase('result', 480000);
  const at = await H.evaluate(() => performance.now());
  say(T, `경기 ${g} 끝(진행 ${((Date.now() - t0) / 1000).toFixed(0)}초). 공용 화면 띠: "${await txt('.deal-result')}"`);
  await H.screenshot({ path: `${OUT}/C-${g}c-결과-공용.png` });
  if (g === 1) {
    // 그대로 둔다: 20초 뒤 저절로 다음 추첨. 그동안 읽는 말의 순서와 사이를 본다.
    await H.waitForFunction(() => window.__engine.pub.phase !== 'result', null, { timeout: 30000 });
    const gone = await H.evaluate(() => performance.now());
    await sleep(1500);
    const sp = (await spoken()).filter((s) => s.at >= at - 300);
    const closing = sp.filter((s) => s.at < gone);
    say(T, `경기 1 결과 20초 동안 읽은 말 ${closing.length}줄: ${closing.map((s) => `「${s.text}」(${Math.round(s.at - at)}ms~${s.end ? Math.round(s.end - at) : s.cut ? '끊김 ' + Math.round(s.cut - at) : '?'}ms)`).join(' ')}`);
    const gaps = closing.slice(1).map((s, i) => Math.round(s.at - closing[i].end));
    expect(T, closing.length >= 2 && gaps.every((x) => x >= 540 && x < 1000), '결과 안내를 줄마다 나눠 읽고, 줄 사이를 약 0.55초 쉼', `사이 ${gaps.join(', ')}ms · 글자 수 ${closing.map((s) => s.text.length).join('+')}=${closing.reduce((n, s) => n + s.text.length, 0)}자`);
    expect(T, (gone - at) > 19000 && (gone - at) < 22000, '결과 화면은 20초 뒤 저절로 다음 추첨으로', `${((gone - at) / 1000).toFixed(1)}초`);
  } else {
    // 결과 안내 첫 줄이 끝난 0.2초 뒤(쉬는 사이) "지금 추첨"을 누른다
    const first = (await spoken()).filter((s) => s.at >= at - 300)[0];
    await hook(first ? first.text.slice(0, 12) : '탈락', 'footer.controls button[data-cmd*="dealer.advance"]');
    const h = await H.waitForFunction(() => window.__lastHook?.clickedAt, null, { timeout: 15000 }).then(() => H.evaluate(() => ({ ...window.__lastHook })));
    await H.waitForFunction(() => window.__engine.pub.phase !== 'result', null, { timeout: 8000 });
    await sleep(2500);
    const sp = (await spoken()).filter((s) => s.at >= at - 300);
    const late = sp.filter((s) => s.at > h.firedAt);
    expect(T, sp.length >= 1 && late.length === 0, '결과 안내 첫 줄 직후 "지금 추첨"을 누르면 다음 줄(다음 할 일)이 추첨 화면에서 뒤늦게 읽히지 않음', `읽은 줄: ${sp.map((s) => '「' + s.text + '」').join(' ')} · 누른 뒤 읽기 호출 ${late.length}건${late.length ? ': ' + late.map((s) => s.text).join(' | ') : ''}`);
    say(T, `그 뒤 화면: ${await H.evaluate(() => window.__engine.pub.phase)} · 윗줄 "${await txt('.deal-line')}"`);
  }
}
await writeFile(`${OUT}/C.txt`, S.lines.join('\n') + '\n');
say(T, `끝. 실패 ${S.fails} · 브라우저 오류 ${S.errors.length}${S.errors.length ? ' ' + JSON.stringify(S.errors.slice(0, 5)) : ''}`);
await S.close();
console.log(`DONE 실패 ${S.fails} 오류 ${S.errors.length}`);
