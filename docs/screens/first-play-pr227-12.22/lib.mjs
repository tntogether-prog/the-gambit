// PR #227 검수(12.22-3)용 도구 모음. 저장소에는 올리지 않는다(프로젝트 파일 reviews/ 에만 둔다).
// 실제 방: 로컬 중계 서버 + 헤드리스 크롬. 공용 화면의 읽어 주기는 "언제 무슨 말을 걸었는지"만 적는 가짜로 바꾼다(이 기계는 소리를 못 낸다).
import { readFile, mkdir } from 'node:fs/promises';
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
export const flat = (t) => (t || '').replace(/\s+/g, ' ').trim();
export const NAMES = ['다온', '라온', '하늘', '서우', '고양이집사', '가람', '우주', '가을', '구경꾼'];
export const SIZES = [[320, 568], [360, 640], [390, 844]];

// 말 한 건이 걸리는 시간은 글자 수에 비례(최대 1.5초)로 흉내 낸다. 끝나면 onend를 부른다. cancel은 진행 중인 말을 끊고 기록한다.
export const SPEECH_STUB = () => {
  window.__spoken = []; window.__cancels = []; window.__afterEnd = null;
  const synth = window.speechSynthesis;
  let live = [];
  synth.speak = (u) => {
    const rec = { text: u.text, at: performance.now(), end: null, cut: null };
    window.__spoken.push(rec);
    const dur = Math.min(1500, 200 + 45 * u.text.length);
    const t1 = setTimeout(() => u.onstart?.(), 5);
    const t2 = setTimeout(() => {
      rec.end = performance.now(); live = live.filter((x) => x.rec !== rec); u.onend?.();
      const h = window.__afterEnd;
      if (h && rec.text.includes(h.text)) { window.__afterEnd = null; h.firedAt = performance.now(); window.__lastHook = h; setTimeout(() => { h.clickedAt = performance.now(); document.querySelector(h.sel)?.click(); }, h.delay); }
    }, dur);
    live.push({ rec, t1, t2 });
  };
  synth.cancel = () => { window.__cancels.push(performance.now()); for (const x of live) { clearTimeout(x.t1); clearTimeout(x.t2); x.rec.cut = performance.now(); } live = []; };
  try { Object.defineProperty(synth, 'speaking', { get: () => live.length > 0 }); Object.defineProperty(synth, 'pending', { get: () => false }); } catch { /* 못 바꾸면 그대로 */ }
};

export async function setup(REPO, OUT, { configExtra = '', fastGuide = false, mainShort = null } = {}) {
  const { chromium } = await import(REPO + '/node_modules/playwright-core/index.mjs');
  const { startRelay } = await import(REPO + '/server/relay.js');
  await mkdir(OUT, { recursive: true });
  let config = await readFile(REPO + '/config.js', 'utf8');
  if (mainShort) { const { shortMainConfig } = await import(REPO + '/tests-e2e/main-config.js'); config = shortMainConfig(config, mainShort); }
  const files = { '/config.js': config + configExtra };
  if (fastGuide) files['/ui/lesson.js'] = (await readFile(REPO + '/ui/lesson.js', 'utf8')).replace('const TIME_SCALE = 1;', 'const TIME_SCALE = .025;');
  const relay = await startRelay({ host: '127.0.0.1', port: 0, quiet: true, files });
  const base = `http://127.0.0.1:${relay.port}`;
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
  const t0 = Date.now();
  const lines = [], errors = [];
  const S = { relay, base, browser, lines, errors, fails: 0, OUT };
  S.say = (tag, text) => { const s = `[${((Date.now() - t0) / 1000).toFixed(1).padStart(6)}초] ${tag} ${text}`; lines.push(s); console.log(s); };
  S.expect = (tag, cond, text, extra = '') => { if (!cond) S.fails++; S.say(tag, `${cond ? '통과' : '★실패'} · ${text}${extra ? ' → ' + extra : ''}`); return !!cond; };
  S.close = async () => { await browser.close(); await relay.close(); };
  return S;
}

export async function mkHost(S, tag, { w = 1366, h = 768 } = {}) {
  const hctx = await S.browser.newContext({ viewport: { width: w, height: h } });
  await hctx.addInitScript(SPEECH_STUB);
  const host = await hctx.newPage();
  host.on('pageerror', (e) => S.errors.push(`${tag} host: ${e.message}`));
  host.on('console', (m) => { if (m.type() === 'error') S.errors.push(`${tag} host console: ${m.text()}`); });
  host.setDefaultTimeout(20000);
  await host.goto(S.base + '/host.html?new=1');
  await host.waitForSelector('.code.xl');
  const code = (await host.textContent('.code.xl')).trim();
  return { host, code };
}

export async function mkRoom(S, tag, n) {
  const { host, code } = await mkHost(S, tag);
  const { base, browser, errors, OUT } = S;
  const phones = [], ctxs = [];
  const watch = (p, i) => { p.on('pageerror', (e) => errors.push(`${tag} phone${i}: ${e.message}`)); p.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} phone${i} console: ${m.text()}`); }); p.setDefaultTimeout(20000); };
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
    st: () => host.evaluate(() => { const e = window.__engine, r = e.s.rules, g = e.s.game; return { phase: e.pub.phase, wait: e.pub.wait || null, now: e.conn.serverNow(), pubRules: e.pub.rules,
      in: r ? { read: r.read, talkUntil: r.talkUntil || null, ok: Object.keys(r.ok).filter((k) => r.ok[k]).length, expired: !!r.waitExpired, wait: r.wait ? { until: r.wait.until } : null } : null,
      picked: e.s.setup?.picked?.length ?? null,
      game: g ? { id: g.id, players: g.players.length, absent: g.absentAtStart || null, vp: e.pub.game?.view?.phase, round: e.pub.game?.view?.round } : null }; }),
    okN: (k) => host.waitForFunction((k) => (window.__engine.pub.rules?.ok.length ?? -1) === k, k),
    phase: (ph, timeout = 20000) => host.waitForFunction((ph) => window.__engine.pub.phase === ph, ph, { timeout }),
    box: async () => flat(await host.locator('.ready-box').innerText().catch(() => '(준비 칸 없음)')),
    banner: async () => flat((await host.locator('.banner').allInnerTexts().catch(() => [])).join(' / ')),
    shotH: (name) => host.screenshot({ path: `${OUT}/${tag}-${name}.png` }),
    spoken: () => host.evaluate(() => window.__spoken.map((s) => ({ ...s }))),
    drop: async (i) => { await phones[i].close(); await host.waitForFunction((u) => window.__engine.online && !window.__engine.online[u], uids[i], { timeout: 20000 }); },
    back: async (i) => { const p = await ctxs[i].newPage(); watch(p, i); await p.goto(`${base}/play.html?room=${code}`); phones[i] = p;
      await host.waitForFunction((u) => !!window.__engine.online?.[u], uids[i], { timeout: 20000 }); await p.waitForFunction(() => !!window.__session?.pub, null, { timeout: 20000 }); return p; },
  };
  return R;
}
export const btn = (p) => p.locator('[data-act="rulesOk"]');
export const bar = async (p) => flat(await p.locator('.ready-bar').innerText().catch(() => '(준비 줄 없음)'));
export const pBanner = async (p) => flat((await p.locator('.banner').allInnerTexts().catch(() => [])).join(' / '));
export const overX = (p) => p.evaluate(() => document.documentElement.scrollWidth - innerWidth);
// 요소가 화면 오른쪽으로 삐져나갔는지와 줄 수
export const boxOf = (p, sel) => p.evaluate((sel) => { const b = document.querySelector(sel); if (!b) return null; const r = b.getBoundingClientRect(); const lh = parseFloat(getComputedStyle(b).lineHeight) || parseFloat(getComputedStyle(b).fontSize) * 1.4; return { text: b.innerText.replace(/\s+/g, ' ').trim(), h: Math.round(r.height), lines: Math.round(r.height / lh), right: Math.round(r.right - innerWidth), inner: b.scrollWidth - b.clientWidth }; }, sel);
export async function openRules(R, id, pick) {
  await R.cmd('setup.open'); await R.cmd('setup.game', { id }); await R.cmd('setup.none');
  for (const u of pick) await R.cmd('setup.toggle', { uid: u });
  await sleep(300);
  const r = await R.cmd('setup.rules');
  await R.host.waitForFunction(() => window.__engine.pub.phase === 'rules' && !!window.__engine.pub.rules, null, { timeout: 30000 }).catch(() => { throw new Error('규칙 안내가 열리지 않음: ' + JSON.stringify(r)); });
}
export const readDone = async (R) => { await R.click('설명 마치기'); await R.host.waitForFunction(() => window.__engine.pub.rules?.read === true || window.__engine.pub.phase === 'play'); };
