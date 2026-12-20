// 검수 참고용(앱과 시험 코드가 아님). PR #204를 검수하다 본 것:
// 하루 전체 크롬 시험(tests-e2e/evening.e2e.js)이 포인트 오목의 "시간 초과로 처리"에서 30초 기다리다 멈춘다.
// 그 단계만 떼어 같은 순서(고르는 폰 새로고침 → 공용 화면 새로고침 → 열 걸음 뒤 시간 초과로 처리)로 돌리며 엔진 상태를 적는다.
//   node po-force-repro.mjs <저장소 폴더> [폰 수=17] [되풀이=1]
//   TRACE=8     공용 화면 새로고침 뒤 8초 동안 멈춤 예약·멈춤·버튼 줄이 바뀔 때마다 적는다(이때는 시간 초과로 처리를 누르지 않는다)
//   RELOAD_K=12 고르는 폰을 새로고침할 걸음(시험은 8 이상에서 처음 고르는 차례. 12~13이면 공용 화면 새로고침과 겹친다)
//   GAP=600     폰 새로고침 뒤 공용 화면 새로고침까지 더 기다릴 ms(넉넉히 주면 겹치지 않는다)
//   PROD=1      시험이 줄인 설정(자리 비움 2.5초, 연결 대기 8초) 대신 config.js 그대로
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const REPO = path.resolve(process.argv[2] || '.'), N = +(process.argv[3] || 17), TIMES = +(process.argv[4] || 1);
const imp = (p) => import(pathToFileURL(path.join(REPO, p)).href);          // 저장소 폴더를 "."로 줘도 되게
const { chromium } = await imp('node_modules/playwright-core/index.mjs');
const { startRelay } = await imp('server/relay.js');
const src = await readFile(REPO + '/tests-e2e/evening.e2e.js', 'utf8');
const a0 = src.indexOf('async function uiStep() {'), b0 = src.indexOf('\n}\n', a0);
const uiStep = new Function('return (' + src.slice(a0, b0 + 2) + ')')();     // 시험이 폰을 누르는 그 함수 그대로
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const original = await readFile(REPO + '/config.js', 'utf8');
const config = process.env.PROD ? original : original.replace('awayMs: 20000,', 'awayMs: 2500,').replace('connectionWaitMs: 120000,', 'connectionWaitMs: 8000,');
const TRACE = +(process.env.TRACE || 0);   // 공용 화면 새로고침 뒤 이 초 동안 상태가 바뀔 때마다 적는다(시간 초과로 처리는 누르지 않음)
const RELOAD_K = +(process.env.RELOAD_K || 8);   // 고르는 폰을 새로고침하는 걸음(시험은 8 이상에서 처음 고르는 차례)
const GAP = process.env.GAP === undefined ? null : +process.env.GAP;   // 폰 새로고침 뒤 공용 화면 새로고침까지 더 기다리는 ms
const t00 = Date.now();
const log = (...a) => console.log(`[${((Date.now() - t00) / 1000).toFixed(1).padStart(6)}초]`, ...a);

for (let run = 1; run <= TIMES; run++) {
  const relay = await startRelay({ host: '127.0.0.1', port: 0, quiet: true, files: { '/config.js': config } });
  const base = `http://127.0.0.1:${relay.port}`;
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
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
  await cmd('setup.game', { id: 'point-omok' }); await sleep(120);
  await cmd('setup.none');
  for (const p of two) await cmd('setup.toggle', { uid: p.uid });
  await sleep(150);
  await cmd('setup.rules');
  await host.waitForFunction(() => window.__engine.s.phase === 'rules', null, { timeout: 8000 });
  await sleep(200);
  await cmd('rules.start');
  await host.waitForFunction(() => window.__engine.s.phase === 'play', null, { timeout: 8000 });
  log(`#${run} 포인트 오목 시작 (폰 ${N}대, 겨루는 둘은 ${two.map((p) => p.i + 1).join('·')}번)`);

  const diag = () => host.evaluate(() => {
    const e = window.__engine, s = e.s, st = s.game && s.game.st;
    const foot = document.querySelector('footer.controls');
    return {
      phase: st && st.phase, seq: st && st.seq, left: st && st.deadline ? Math.round((st.deadline - s.lastAt) / 100) / 10 : null,
      hostQ: (s.hostQ || []).length, lastHost: e.lastHost, paused: s.paused || null, pauseReq: s.pauseReq || null,
      wait: e.pub.wait || null, pausing: e.pub.pausing || null, connected: e.connected, pend: e.pending ? e.pending.size : null,
      recovered: e.recovered, foot: foot ? foot.className + ' | ' + [...foot.querySelectorAll('button')].map((b) => b.textContent.trim() + (b.disabled ? '(꺼짐)' : '')).join(' / ') : null,
      toast: document.querySelector('.toast')?.textContent || null, banner: document.querySelector('.banner')?.textContent || null,
    };
  }).catch((e) => ({ err: e.message.split('\n')[0] }));
  const reloadHost = async () => {
    await host.reload();
    await host.waitForFunction(() => window.__engine && window.__engine.pub, null, { timeout: 15000 });
  };
  let k = 0, forced = false, turnReload = false, outcome = '끝까지 감(시간 초과 처리 전에 끝남)';
  const t0 = Date.now();
  while ((await host.evaluate(() => window.__engine.s.phase)) === 'play' && Date.now() - t0 < 120000) {
    for (const p of two) await p.page.evaluate(uiStep).catch(() => null);
    k++;
    const st = await host.evaluate(() => { const g = window.__engine.s.game; if (!g || g.id !== 'point-omok') return null; const s = g.st; return { phase: s.phase, seq: s.seq, picker: s.pids[s.picker] }; }).catch(() => null);
    if (st) {
      if (k === 14) {
        if (GAP) await sleep(GAP);
        const before = await diag();
        log('  순서 확인 대기', JSON.stringify(await host.evaluate(() => { const e = window.__engine; return { wait: e.confirmWait(), lags: e.lags.map((l) => Math.round(l.ms)) }; })));
        await reloadHost(); log(`  k=14 공용 화면 새로고침 (직전: 멈춤 ${JSON.stringify(before.paused && before.paused.by)}, 멈춤 예약 ${JSON.stringify(before.pauseReq && before.pauseReq.by)})`, JSON.stringify(await diag()));
        if (TRACE) {
          let last = '';
          const t1 = Date.now();
          while (Date.now() - t1 < TRACE * 1000) {
            const d = await host.evaluate((uids) => { const e = window.__engine, s = e.s, now = e.conn.serverNow(); const foot = document.querySelector('footer.controls');
              return { req: s.pauseReq ? `${s.pauseReq.by}(누른 지 ${Math.round((now - s.pauseReq.at) / 100) / 10}초, 한도까지 ${Math.round((s.pauseReq.until - now) / 100) / 10}초)` : null, paused: s.paused ? `${s.paused.by || '손'} goAt ${s.paused.goAt ? Math.round((s.paused.goAt - now) / 100) / 10 : null}` : null,
                grace: Math.max(0, Math.round((e.resumeAt - now) / 100) / 10), online: e.online ? uids.map((u) => (e.online[u] ? 1 : 0)).join('') : 'null', pend: e.pending ? e.pending.size : null,
                foot: foot ? [...foot.querySelectorAll('button')].map((b) => b.textContent.trim().slice(0, 9) + (b.disabled ? '(꺼짐)' : '')).join('/') : null, banner: document.querySelector('.banner')?.textContent || null }; }, two.map((p) => p.uid)).catch(() => null);
            if (!d) { await sleep(50); continue; }
            const { req, grace, paused, banner, ...rest } = d; const key = JSON.stringify({ ...rest, req: req ? req.split('(')[0] : null, g: grace > 0, paused: paused ? paused.split(' ')[0] + (/goAt null/.test(paused) ? '' : ' 예고') : null, banner: banner ? banner.replace(/\d+/g, 'N') : null });
            if (key !== last) { last = key; log(`    +${((Date.now() - t1) / 1000).toFixed(2)}초`, JSON.stringify(d), '| 폰:', JSON.stringify(await two[0].page.evaluate(() => document.querySelector('.banner')?.textContent || null).catch(() => null))); }
            await sleep(50);
          }
          forced = true; outcome = '추적만 함';
        }
      }
      if (k >= RELOAD_K && !turnReload && st.phase === 'pick') {
        const p = two.find((x) => x.uid === st.picker);
        turnReload = true;
        await p.page.reload();
        await p.page.waitForFunction(() => window.__session && window.__session.pub, null, { timeout: 15000 });
        await p.page.waitForSelector('.po-board .po-p');
        log(`  k=${k} 고르는 폰 새로고침`);
      }
      if (k >= 24 && !forced && (st.phase === 'pick' || st.phase === 'bid') && await host.$('button:has-text("시간 초과로 처리")')) {
        forced = true;
        const d0 = await diag();
        await host.click('button:has-text("시간 초과로 처리")');
        const d1 = await diag();
        const clicked = await host.click('.controls.ask button.danger', { timeout: 3000 }).then(() => '눌림').catch((e) => '못 누름: ' + e.message.split('\n')[0]);
        await sleep(350);
        const d2 = await diag();
        const note = await host.evaluate(() => document.querySelector('.toast, .bar-note')?.textContent || null);
        let landed = false;
        const t1 = Date.now();
        while (Date.now() - t1 < 6000) { if (await host.evaluate((n) => !window.__engine.s.game || window.__engine.s.game.st.seq > n, st.seq)) { landed = true; break; } await sleep(100); }
        const d3 = await diag();
        log(`  k=${k} 시간 초과로 처리(${st.phase}, seq ${st.seq}) 확인 버튼 ${clicked} → ${!landed ? '6초 동안 안 넘어감' : d3.lastHost && d3.lastHost.t === 'force' && d3.lastHost.ok ? '적용됨' : '판은 넘어갔지만 시간 초과 처리는 건너뜀(폰의 수가 먼저 들어옴)'} · 공용 화면 알림: ${JSON.stringify(note)}`);
        const short = (d) => JSON.stringify({ req: d.pauseReq && d.pauseReq.by, paused: d.paused && (d.paused.by || '손'), pausing: d.pausing, hostQ: d.hostQ, lastHost: d.lastHost && { t: d.lastHost.t, ok: d.lastHost.ok, error: d.lastHost.error }, foot: d.foot });
        log('    누르기 전', short(d0)); log('    확인 줄  ', short(d1)); log('    실행 뒤  ', short(d2)); log('    끝       ', short(d3));
        outcome = !landed ? '거절되어 안 넘어감' : d3.lastHost && d3.lastHost.ok ? '적용됨' : '건너뜀(폰의 수가 먼저)';
        if (!landed) break;
      }
    }
    await sleep(40);
  }
  log(`#${run} 결과: ${outcome} · 걸음 ${k} · 오류 ${JSON.stringify(errors.slice(0, 5))}`);
  await browser.close(); await relay.close?.();
}
process.exit(0);
