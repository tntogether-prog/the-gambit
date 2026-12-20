// 검수 참고용(앱과 시험 코드가 아님). PR #206(12.20-2)을 검수하며 쓴 것.
// 하루 전체 크롬 시험(tests-e2e/evening.e2e.js)의 "시간 초과로 처리" 재시도 함수(confirmTimeout·forceLanded·armHost)와 폰을 누르는
// 함수(uiStep)를 시험 파일에서 글자 그대로 떼어 와, 포인트 오목·카드 장기·컬러 링크에서 두 상황을 일부러 만든다.
//   R: 차례인 폰과 공용 화면을 잇달아 새로고침 → "멈추는 중…"에 누른 것이 거절되는지, 그것을 성공으로 세지 않는지, 풀린 뒤 다시 눌러 적용되는지
//   P: 공용 화면에 닿는 입력을 늦추고(실제 인터넷처럼) 폰이 먼저 수를 보낸 직후에 누름 → 누른 것이 건너뛰어지는지, 폰의 수로 판이 넘어간 것을 성공으로 세지 않는지
//   node retry3.mjs <저장소 폴더> [폰 수=17]
//   GAMES=point-omok,card-janggi,color-link   ONLY=R 또는 P   DELAY=500(P에서 늦추는 ms)   MODES=e2e,storm0,storm300(R에서 새로고침을 겹치는 방식)
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
const REPO = path.resolve(process.argv[2] || '.'), N = +(process.argv[3] || 17);
const imp = (p) => import(pathToFileURL(path.join(REPO, p)).href);
const { chromium } = await imp('node_modules/playwright-core/index.mjs');
const { startRelay } = await imp('server/relay.js');
const src = await readFile(REPO + '/tests-e2e/evening.e2e.js', 'utf8');
const cut = (head) => { const a = src.indexOf(head); if (a < 0) throw new Error('시험 파일에서 못 찾음: ' + head); const b = src.indexOf('\n}\n', a); return src.slice(a, b + 2); };
const line = (head) => { const a = src.indexOf(head); if (a < 0) throw new Error('시험 파일에서 못 찾음: ' + head); return src.slice(a, src.indexOf('\n', a)); };
const uiStep = new Function('return (' + cut('async function uiStep() {') + ')')();                 // 시험이 폰을 누르는 그 함수 그대로
const helperSrc = [cut('async function forceLanded(effect, arg) {'), line('async function armHost() {'), cut('async function confirmTimeout(seq) {')].join('\n');
const makeHelpers = new Function('host', 'log', helperSrc + '\nreturn { forceLanded, armHost, confirmTimeout };');   // 시험의 재시도 함수 그대로
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const original = await readFile(REPO + '/config.js', 'utf8');
const config = original.replace('awayMs: 20000,', 'awayMs: 2500,').replace('connectionWaitMs: 120000,', 'connectionWaitMs: 8000,');   // 시험이 줄이는 두 값만 같게
assert.ok(config.includes('awayMs: 2500,') && config.includes('connectionWaitMs: 8000,'));
const t00 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t00) / 1000).toFixed(1).padStart(6)}초]`, ...a);
const DELAY = +(process.env.DELAY || 500);
const ONLY = process.env.ONLY || '';
const WANT = (process.env.GAMES || 'point-omok,card-janggi,color-link').split(',');
const MODES = (process.env.MODES || 'e2e,storm0,storm300').split(',');

// 시험의 세 블록에서 옮긴 숫자: 폰 새로고침을 시작하는 걸음, 공용 화면 새로고침 걸음, 시간 초과로 처리를 누르기 시작하는 걸음, 누를 수 있는 단계, 한 번 눌렀을 때 보는 것
const G = {
  'point-omok': { title: '포인트 오목', phases: ['pick', 'bid'], moverPhase: 'pick', sel: '.po-board .po-p', check: 'seq', reloadFrom: 8, hostAt: 14, forceFrom: 24 },
  'card-janggi': { title: '카드 장기', phases: ['play'], moverPhase: 'play', sel: '.cj-board .cj-c', check: 'phase', reloadFrom: 6, hostAt: 16, forceFrom: 12 },
  'color-link': { title: '컬러 링크', phases: ['play'], moverPhase: 'play', sel: '.cl-board .cl-c', check: 'phase', reloadFrom: 6, hostAt: 14, forceFrom: 20 },
};
const results = [];
const note = (ok, what) => { results.push({ ok, what }); log(`${ok ? '  ✔' : '  ✘'} ${what}`); };

async function room(id) {
  const relay = await startRelay({ host: '127.0.0.1', port: 0, quiet: true, files: { '/config.js': config } });
  const base = `http://127.0.0.1:${relay.port}`;
  const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const errors = [];
  const host = await (await browser.newContext({ viewport: { width: 1024, height: 768 } })).newPage();
  host.on('pageerror', (e) => errors.push('공용: ' + e.message));
  await host.goto(base + '/host.html?new=1');
  await host.waitForSelector('.code.xl');
  const code = (await host.textContent('.code.xl')).trim();
  const phones = [];
  for (let i = 0; i < N; i++) {
    const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
    page.on('pageerror', (e) => errors.push(`폰${i + 1}: ${e.message}`));
    await page.goto(`${base}/play.html?room=${code}`);
    await page.fill('input[name=name]', '참가' + (i + 1));
    await page.click('button:has-text("참가하기")');
    await page.waitForSelector('text=대기실');
    phones.push({ i, page, uid: await page.evaluate(() => window.__session.uid) });
  }
  await Promise.all(phones.map((p) => p.page.click('[data-act="ready"]')));
  await host.waitForFunction((n) => window.__engine.pub.roster.filter((r) => r.ready).length === n, N, { timeout: 60000 });
  const cmd = (type, payload = {}) => host.evaluate(([t, p]) => window.__engine.command(t, p), [type, payload]);
  const two = [phones[Math.min(9, N - 2)], phones[Math.min(16, N - 1)]];
  await cmd('setup.open'); await sleep(120);
  await cmd('setup.game', { id }); await sleep(120);
  await cmd('setup.none');
  for (const p of two) await cmd('setup.toggle', { uid: p.uid });
  await sleep(150);
  await cmd('setup.rules');
  await host.waitForFunction(() => window.__engine.s.phase === 'rules', null, { timeout: 8000 });
  await sleep(200);
  await cmd('rules.start');
  await host.waitForFunction(() => window.__engine.s.phase === 'play', null, { timeout: 8000 });
  const H = makeHelpers(host, log);
  const state = () => host.evaluate((gid) => { const e = window.__engine; const g = e && e.s && e.s.game; if (!g || g.id !== gid || e.s.phase !== 'play') return null; const s = g.st;
    return { phase: s.phase, seq: s.seq, mover: gid === 'point-omok' ? s.pids[s.picker] : s.pids[s.turn] }; }, id).catch(() => null);
  const diag = () => host.evaluate(() => { const e = window.__engine, s = e.s, st = s.game && s.game.st; const foot = document.querySelector('footer.controls');
    return { phase: st ? st.phase : null, seq: st ? st.seq : null, hostQ: (s.hostQ || []).length, lastHost: e.lastHost ? { t: e.lastHost.t, ok: e.lastHost.ok, skipped: e.lastHost.skipped, error: e.lastHost.error } : null,
      req: s.pauseReq ? s.pauseReq.by || '손' : null, paused: s.paused ? s.paused.by || '손' : null, pausing: !!e.pub.pausing, wait: !!e.pub.wait,
      note: document.querySelector('.bar-note')?.textContent || null, foot: foot ? [...foot.querySelectorAll('button')].map((b) => b.textContent.trim().slice(0, 9) + (b.disabled ? '(꺼짐)' : '')).join('/') : null }; }).catch((e) => ({ err: e.message.split('\n')[0] }));
  const short = (d) => JSON.stringify(d);
  const reloadHost = async () => { await host.reload(); await host.waitForFunction(() => window.__engine && window.__engine.pub, null, { timeout: 15000 }); };
  const playing = () => host.evaluate(() => !!window.__engine && !!window.__engine.s && window.__engine.s.phase === 'play').catch(() => true);
  /** 시험의 세 블록이 하는 그대로: 버튼 → (한 번 눌러서는 안 됨) → confirmTimeout. 앞뒤 상태를 같이 돌려준다. */
  const attempt = async (cfg, st) => {
    const pre = await diag();
    await host.click('button:has-text("시간 초과로 처리")');
    if (cfg.check === 'seq') assert.equal(await host.evaluate(() => window.__engine.s.game.st.seq), st.seq, '한 번 눌러서는 처리되지 않는다');
    else assert.equal(await host.evaluate(() => window.__engine.s.game.st.phase), 'play', '한 번 눌러서는 처리되지 않는다');
    const t = Date.now();
    const landed = await H.confirmTimeout(st.seq);
    const post = await diag();
    return { landed, pre, post, ms: Date.now() - t, n: st.seq };
  };
  const close = async () => { await browser.close(); await relay.close?.(); };
  return { host, phones, two, H, state, diag, short, reloadHost, playing, attempt, close, errors };
}

/** R: 새로고침을 겹쳐 "멈추는 중…"에 누르게 한다. mode 'e2e'는 시험과 같은 걸음, 'stormN'은 폰 새로고침을 기다리지 않고 N ms 뒤 공용 화면을 새로고침한 다음 바로 누른다. */
async function scenarioR(id, mode) {
  const cfg = { ...G[id] };
  const R = await room(id);
  const { host, two } = R;
  log(`■ R ${cfg.title} (${mode}, 폰 ${N}대)`);
  const storm = mode.startsWith('storm') ? +mode.slice(5) : null;
  let k = 0, forced = false, phoneReloaded = false, back = null, refused = 0, skippedN = 0, other = 0, firstFail = 0, lastTry = null;
  const t0 = Date.now();
  try {
    while (await R.playing() && Date.now() - t0 < 90000) {
      for (const p of two) await p.page.evaluate(uiStep).catch(() => null);
      k++;
      const st = await R.state();
      if (!st) { await sleep(40); continue; }
      if (storm === null && k === cfg.hostAt) { await R.reloadHost(); log(`  k=${k} 공용 화면 새로고침`); }
      if (k >= cfg.reloadFrom && !phoneReloaded && st.phase === cfg.moverPhase) {
        const p = two.find((x) => x.uid === st.mover);
        phoneReloaded = true;
        if (storm === null) {
          await p.page.reload();
          await p.page.waitForFunction(() => window.__session && window.__session.pub, null, { timeout: 15000 });
          await p.page.waitForSelector(cfg.sel);
          log(`  k=${k} 차례인 폰 새로고침(돌아올 때까지 기다림)`);
        } else {
          back = p.page.reload().then(() => p.page.waitForFunction(() => window.__session && window.__session.pub, null, { timeout: 15000 })).catch((e) => log('  폰 복귀 실패', e.message.split('\n')[0]));
          await sleep(storm);
          await R.reloadHost();
          cfg.forceFrom = k + 1;
          log(`  k=${k} 차례인 폰 새로고침을 시작하고 ${storm}ms 뒤 공용 화면 새로고침 → 다음 걸음부터 누름`, R.short(await R.diag()));
        }
      }
      if (k >= cfg.forceFrom && !forced && cfg.phases.includes(st.phase) && await host.$('button:has-text("시간 초과로 처리")')) {
        const r = await R.attempt(cfg, st);
        lastTry = r;
        forced = r.landed;
        const why = r.landed ? '적용' : r.post.lastHost && r.post.lastHost.skipped ? '건너뜀(폰의 수가 먼저)' : (r.post.note || '').includes('일시정지') || r.pre.pausing || r.pre.req ? '거절(멈추는 중)' : '그 밖';
        if (!r.landed) { if (!firstFail) firstFail = Date.now(); if (why.startsWith('거절')) refused++; else if (why.startsWith('건너뜀')) skippedN++; else other++; }
        log(`  k=${k} 누름(${st.phase}, seq ${st.seq}) → ${why} · confirmTimeout=${r.landed} (${r.ms}ms)`);
        log(`      누르기 전 ${R.short(r.pre)}`);
        log(`      끝난 뒤   ${R.short(r.post)}`);
        if (!r.landed) {
          const counted = r.post.seq !== null && r.post.seq > r.n;
          if (why.startsWith('거절')) note(r.post.lastHost === null && !counted, `${cfg.title} ${mode}: 거절된 누름은 적용 기록이 없고(lastHost null) 판도 그대로 → 성공으로 세지 않음`);
        }
        if (forced) {
          note(!!(r.post.lastHost && r.post.lastHost.t === 'force' && r.post.lastHost.ok) && (r.post.seq === null || r.post.seq > r.n), `${cfg.title} ${mode}: ${refused + skippedN + other ? `안 된 누름 ${refused + skippedN + other}번(거절 ${refused}, 건너뜀 ${skippedN}, 그 밖 ${other}) 뒤 ${((Date.now() - firstFail) / 1000).toFixed(1)}초 만에 다시 눌러 적용` : '첫 누름에 적용'}(lastHost force ok, seq ${r.n}→${r.post.seq})`);
          break;
        }
      }
      await sleep(40);
    }
    if (back) await back;
    if (!forced) note(false, `${cfg.title} ${mode}: 끝날 때까지 적용하지 못함(걸음 ${k}, 마지막 ${lastTry ? R.short(lastTry.post) : '누른 적 없음'})`);
    if (R.errors.length) note(false, `${cfg.title} ${mode}: 페이지 오류 ${JSON.stringify(R.errors.slice(0, 3))}`);
  } catch (e) { note(false, `${cfg.title} ${mode}: 예외 ${e.message.split('\n')[0]}`); }
  await R.close();
  return { refused, skippedN, other, forced };
}

/** P: 공용 화면에 닿는 입력을 DELAY ms 늦춘 뒤, 폰이 수를 보낸 직후(공용 화면은 아직 모름)에 실행을 누른다. */
async function scenarioP(id) {
  const cfg = { ...G[id] };
  const R = await room(id);
  const { host, two } = R;
  log(`■ P ${cfg.title} (공용 화면에 닿는 입력을 ${DELAY}ms 늦춤, 폰 ${N}대)`);
  const slow = (ms) => host.evaluate((ms) => { const c = window.__engine.conn; if (!c.__orig) c.__orig = c.deliver.bind(c); c.deliver = ms ? (ev) => setTimeout(() => c.__orig(ev), ms) : c.__orig; }, ms);
  try {
    await slow(DELAY);
    let k = 0, st = null;
    const t0 = Date.now();
    // 시험처럼 두 폰을 돌리며 엔진이 "입력이 늦게 닿는 날"임을 재도록 둔다(순서 확인 대기가 DELAY보다 길어져야 한다)
    for (;;) {
      assert.ok(Date.now() - t0 < 60000, '준비 단계에서 60초를 넘김');
      assert.ok(await R.playing(), '준비 단계에서 게임이 끝남');
      for (const p of two) await p.page.evaluate(uiStep).catch(() => null);
      k++;
      await sleep(40);
      if (k < 12) continue;
      const wait = await host.evaluate(() => window.__engine.confirmWait());
      if (wait < DELAY + 100) continue;
      await sleep(DELAY + 250);                                              // 오는 중인 입력이 모두 닿게
      st = await R.state();
      if (!st || st.phase !== cfg.moverPhase || !(await host.$('button:has-text("시간 초과로 처리")'))) { st = null; continue; }
      const busy = await Promise.all(two.map((p) => p.page.evaluate(() => window.__session.busy).catch(() => true)));
      if (busy.some(Boolean)) { st = null; continue; }
      break;
    }
    const wait = await host.evaluate(() => ({ wait: window.__engine.confirmWait(), lags: window.__engine.lags.slice(-5).map((l) => Math.round(l.ms)) }));
    log(`  걸음 ${k}: ${st.phase}, seq ${st.seq}, 순서 확인 대기 ${wait.wait}ms (최근 지연 ${wait.lags.join('·')}ms)`);
    // 시험 블록과 같은 순서로 버튼을 눌러 확인 줄을 연 다음, 차례인 폰이 수를 보낼 때까지만 그 폰을 누른다
    await host.click('button:has-text("시간 초과로 처리")');
    if (cfg.check === 'seq') assert.equal(await host.evaluate(() => window.__engine.s.game.st.seq), st.seq, '한 번 눌러서는 처리되지 않는다');
    else assert.equal(await host.evaluate(() => window.__engine.s.game.st.phase), 'play', '한 번 눌러서는 처리되지 않는다');
    const mover = two.find((x) => x.uid === st.mover);
    let sent = null;
    const t1 = Date.now();
    for (let i = 0; i < 40 && Date.now() - t1 < 6000; i++) {
      const did = await mover.page.evaluate(uiStep).catch(() => null);
      if (did && await mover.page.evaluate(() => window.__session.busy)) { sent = did; break; }
    }
    assert.ok(sent, '차례인 폰이 6초 안에 수를 보내지 못함');
    const tSend = Date.now();
    const before = await R.diag();
    const landed = await R.H.confirmTimeout(st.seq);
    const post = await R.diag();
    log(`  폰이 "${sent}"을 보낸 뒤 ${before.seq === st.seq ? '공용 화면이 아직 모르는 사이' : '(이미 닿음)'} 실행을 누름 → confirmTimeout=${landed} (${Date.now() - tSend}ms)`);
    log(`      누르기 전 ${R.short(before)}`);
    log(`      끝난 뒤   ${R.short(post)}`);
    const moved = post.seq === null || post.seq > st.seq;
    note(before.seq === st.seq && before.foot && before.foot.includes('실행'), `${cfg.title} P: 폰의 수가 공용 화면에 닿기 전에 확인 줄이 열려 있었음`);
    note(!!(post.lastHost && post.lastHost.t === 'force' && !post.lastHost.ok && post.lastHost.skipped), `${cfg.title} P: 엔진이 누른 것을 건너뜀(lastHost skipped) · 알림 "${post.note || ''}"`);
    note(moved, `${cfg.title} P: 그사이 폰의 수로 판은 넘어감(seq ${st.seq}→${post.seq}) = 옛 검사(seq만 봄)라면 "처리했다"고 적었을 상황`);
    note(landed === false, `${cfg.title} P: confirmTimeout은 false(성공으로 세지 않음)`);
    // 다음 가능한 차례에 다시: 늦춤을 풀고 시험 블록처럼 걸음마다 다시 눌러 본다
    await slow(0);
    await sleep(DELAY + 250);
    let forced = false, tries = 0;
    const t2 = Date.now();
    while (await R.playing() && Date.now() - t2 < 60000 && !forced) {
      for (const p of two) await p.page.evaluate(uiStep).catch(() => null);
      const s2 = await R.state();
      if (s2 && cfg.phases.includes(s2.phase) && await host.$('button:has-text("시간 초과로 처리")')) {
        const r = await R.attempt(cfg, s2);
        tries++;
        forced = r.landed;
        log(`  다시 누름 ${tries}(${s2.phase}, seq ${s2.seq}) → confirmTimeout=${r.landed} · ${R.short(r.post)}`);
        if (forced) note(!!(r.post.lastHost && r.post.lastHost.ok) && (r.post.seq === null || r.post.seq > r.n), `${cfg.title} P: 다음 차례에 다시 눌러 적용(${tries}번째, lastHost force ok)`);
      }
      await sleep(40);
    }
    if (!forced) note(false, `${cfg.title} P: 다시 눌러도 적용하지 못함`);
    if (R.errors.length) note(false, `${cfg.title} P: 페이지 오류 ${JSON.stringify(R.errors.slice(0, 3))}`);
  } catch (e) { note(false, `${cfg.title} P: 예외 ${e.message.split('\n')[0]}`); }
  await R.close();
}

for (const id of WANT) {
  if (ONLY !== 'P') {
    let sawRefusal = false;
    for (const mode of MODES) {
      const r = await scenarioR(id, mode);
      if (r.refused) sawRefusal = true;
      if (sawRefusal && !process.env.ALL) break;                             // 거절을 한 번 봤으면 다음 게임으로
    }
    note(sawRefusal, `${G[id].title}: "멈추는 중…"에 눌러 거절되는 경우를 실제로 만들어 봄`);
  }
  if (ONLY !== 'R') await scenarioP(id);
}
const bad = results.filter((r) => !r.ok);
log(`끝: 확인 ${results.length}개 가운데 ${results.length - bad.length}개 맞음${bad.length ? ' / 어긋난 것: ' + bad.map((b) => b.what).join(' | ') : ''}`);
process.exit(bad.length ? 1 : 0);
