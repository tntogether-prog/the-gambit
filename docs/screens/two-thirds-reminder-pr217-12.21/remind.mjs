// PR #217 검수(12.21-3): 평균의 3분의 2 "열 판, 한 판 2분 30초, 마감 30초 전 알림"을 실제 방으로 만들어 본다.
// 저장소의 config.js를 그대로 쓴다(한 판 150초). 공용 화면의 읽어 주기와 폰의 진동은 실제로 내지 않고 "요청한 기록"만 남긴다.
//   node remind.mjs <저장소> <결과 폴더> [방 이름들: A,B,C]
// 방 A(탈락 기록을 켠 방, 폰 9대 = 참가 8 + 구경 1): 30초 전에는 조용한지, 30초에 공용 화면 한 번·안 낸 폰만 한 번,
//        0을 낸 사람·빠진 사람·구경하는 사람은 조용한지, 폰·공용 화면 새로고침과 일시정지·끊김 뒤에 다시 울리지 않는지,
//        320·360·390 폰과 공용 화면 세 크기에서 글자가 넘치지 않는지, 마지막 5초 경고, 열 판 끝 표
// 방 B(탈락 기록을 켜지 않은 방, 폰 8대): 30초 안에 낸 사람, 30초 전에 새로고침한 폰, 5초 안에 돌아온 폰, 둘째 판에 다시 한 번 알리는지
// 방 C(폰 20대): 열 판을 다 채운 마지막 표가 공용 화면에 들어가는지
import { readFile, mkdir, writeFile } from 'node:fs/promises';
const [REPO, OUT, WHICH = 'A,B,C'] = process.argv.slice(2);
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

const NAMES = ['다온', '라온', '하늘', '서우', '고양이집사', '가람', '우주', '가을', '구경꾼', '나래', '도윤', '미르', '보라', '새벽', '아라', '여름', '은별', '재이', '초롱', '한결'];
const SIZES = [[320, 568], [360, 640], [390, 844]];
const REMIND = '[180,90,180]';

async function mkRoom(tag, n, hostSize = { width: 1366, height: 768 }) {
  const rec = { say: [], buzz: Array.from({ length: n }, () => []) };   // 공용 화면이 읽으려 한 말, 폰마다 진동 요청
  const hctx = await browser.newContext({ viewport: hostSize });
  await hctx.exposeBinding('__rec', (_src, text) => { rec.say.push({ at: Date.now(), text }); });
  await hctx.addInitScript(() => {
    window.speechSynthesis.speak = (u) => { window.__rec(u.text); setTimeout(() => { u.onstart?.(); u.onend?.(); }, 5); };
  });
  const host = await hctx.newPage();
  host.on('pageerror', (e) => errors.push(`${tag} host: ${e.message}`));
  host.setDefaultTimeout(20000);
  await host.goto(base + '/host.html?new=1');
  await host.waitForSelector('.code.xl');
  const code = (await host.textContent('.code.xl')).trim();
  const phones = [], ctxs = [];
  const join = async (i) => {
    const [w, h] = SIZES[i] || [390, 844];
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    await ctx.exposeBinding('__rec', (_src, pattern) => { rec.buzz[i].push({ at: Date.now(), pattern }); });
    await ctx.addInitScript(() => { navigator.vibrate = (p) => { window.__rec(JSON.stringify(p)); return true; }; });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${tag} phone${i}: ${e.message}`));
    p.setDefaultTimeout(20000);
    await p.goto(`${base}/play.html?room=${code}`);
    await p.fill('input[name=name]', NAMES[i]);
    await p.getByRole('button', { name: '참가하기', exact: true }).tap();
    await p.locator('header .who').waitFor();
    await p.locator('[data-act="ready"]').tap();
    phones[i] = p; ctxs[i] = ctx;
  };
  for (let i = 0; i < n; i += 5) await Promise.all(Array.from({ length: Math.min(5, n - i) }, (_, k) => join(i + k)));
  await host.waitForFunction((np) => window.__engine.pub.roster.filter((r) => r.ready).length === np, n, { timeout: 90000 });
  const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
  const R = {
    tag, host, phones, ctxs, uids, code, rec,
    cmd: (type, payload = {}) => host.evaluate(([t, p]) => window.__engine.command(t, p), [type, payload]),
    click: (text) => host.getByRole('button', { name: text, exact: true }).click(),
    // 판 번호, 단계, 마감까지 남은 밀리초, 멈춤
    g: () => host.evaluate(() => { const e = window.__engine, v = e.pub.game?.view; return { phase: e.pub.phase, paused: e.pub.paused, by: e.pub.pausedBy, vp: v?.phase, round: v?.round, left: v?.deadline ? v.deadline - e.conn.serverNow() : null, done: v?.players.filter((p) => p.done).length }; }),
    said: () => rec.say.filter((s) => s.text.includes('제출 마감까지')).map((s) => s.text),
    buzzed: (i) => rec.buzz[i].filter((b) => b.pattern === REMIND).length,     // 30초 알림의 진동
    rang: (i) => rec.buzz[i].filter((b) => b.pattern !== REMIND).length,       // 마지막 5초 경고의 진동
    shotH: (name) => host.screenshot({ path: `${OUT}/${tag}-${name}.png` }),
  };
  return R;
}
const shot = (R, p, name) => p.screenshot({ path: `${OUT}/${R.tag}-${name}.png` });
async function openGame(R, pickUids, eve) {
  if (eve) { await R.click('탈락 기록 시작'); await R.host.waitForFunction(() => !!window.__engine.s.gb); }
  await R.click('게임 고르기');
  await R.host.locator('.game-card:has(h3:text-is("평균의 3분의 2"))').click();
  if (pickUids) { await R.cmd('setup.none'); for (const u of pickUids) await R.cmd('setup.toggle', { uid: u }); await sleep(200); }
  else await R.click(eve ? '생존자 전원' : '전원');
  await R.host.getByRole('button', { name: '규칙 안내로', exact: true }).click({ timeout: 20000 });
  await R.host.waitForFunction(() => window.__engine.pub.phase === 'rules' && !!window.__engine.pub.rules);
  await R.click('설명 마치기');
  await R.host.waitForFunction(() => !!window.__engine.pub.rules?.talkUntil);
  const n = pickUids ? pickUids.length : R.phones.length;
  await Promise.all(R.phones.slice(0, n).map(async (p) => { const b = p.locator('[data-act="rulesOk"]'); await b.waitFor(); await p.waitForFunction(() => !!window.__session.pub.rules?.talkUntil); await b.tap(); }));
  await R.host.waitForFunction(() => window.__engine.pub.phase === 'play', null, { timeout: 30000 });
}
const waitPick = (R, round, timeout = 40000) => R.host.waitForFunction((r) => { const v = window.__engine.pub.game?.view; return v && v.phase === 'pick' && v.round === r && !window.__engine.pub.paused; }, round, { timeout });
const waitShow = (R, round, timeout = 40000) => R.host.waitForFunction((r) => { const e = window.__engine, v = e.pub.game?.view; return e.pub.phase === 'result' || (v && (v.phase === 'show' || v.phase === 'over') && v.round === r); }, round, { timeout });
/** 마감까지 ms 이하로 남을 때까지 기다린다(멈춰 있으면 풀릴 때까지). */
async function untilLeft(R, ms) {
  for (;;) { const g = await R.g(); if (g.vp !== 'pick') return g; if (!g.paused && g.left <= ms) return g; await sleep(Math.min(1000, Math.max(120, g.left - ms))); }
}
const tapPick = async (p, digits) => { for (const d of String(digits)) await p.getByRole('button', { name: d, exact: true }).tap(); await p.getByRole('button', { name: '이 숫자로 확정', exact: true }).tap(); };
// 폰이 새 판 소식을 받은 뒤에 보낸다(공용 화면이 먼저 넘어가므로)
const sendPick = async (p, x, r) => { await p.waitForFunction((r) => { const v = window.__session.pub.game?.view; return v && v.phase === 'pick' && v.round === r; }, r); await p.evaluate(([x, r]) => window.__session.sendGame({ t: 'pick', r, x }), [x, r]); };
// 폰의 알림 표시와 자리
const look = (p) => p.evaluate(() => { const q = (s) => document.querySelector(s), box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left), r: Math.round(r.right), y: Math.round(r.top), b: Math.round(r.bottom), h: Math.round(r.height) }; };
  const rm = q('.tt-reminder');
  return { has: !!rm, shown: !!rm && !rm.hidden, text: rm ? rm.textContent : null, rm: box(rm), status: box(q('.status')), pill: box(q('.status .pill')), keypad: box(q('.keypad')), ok: box(q('.tt-entry .btn')), clock: box(q('.tt-clock')),
    vw: innerWidth, vh: innerHeight, overX: document.documentElement.scrollWidth - innerWidth, urgent: document.body.classList.contains('urgent'), mark: !!q('[data-urgent]'),
    clockColor: q('.tt-clock .timer') ? getComputedStyle(q('.tt-clock .timer')).color : null }; });
const lookHost = (h) => h.evaluate(() => { const q = (s) => document.querySelector(s), box = (el) => { if (!el) return null; const r = el.getBoundingClientRect(); return { x: Math.round(r.left), r: Math.round(r.right), y: Math.round(r.top), b: Math.round(r.bottom), h: Math.round(r.height) }; };
  const rm = q('.tt-reminder'), head = q('.g-head');
  return { has: !!rm, shown: !!rm && !rm.hidden, text: rm ? rm.textContent : null, rm: box(rm), head: box(head), kids: head ? [...head.children].filter((c) => !c.hidden).map((c) => box(c)) : [], vw: innerWidth, overX: document.documentElement.scrollWidth - innerWidth }; });
const oneRow = (kids) => kids.length > 0 && Math.max(...kids.map((k) => k.y)) < Math.min(...kids.map((k) => k.b));   // 머리줄 조각들이 한 줄에 있는가

// ---------------------------------------------------------------- 방 A
async function roomA() {
  const T = 'A', R = await mkRoom(T, 9), P = R.phones, H = R.host;
  await openGame(R, R.uids.slice(0, 8), true);
  const cfg = await H.evaluate(() => window.__engine.s.game.st.cfg);
  expect(T, cfg.rounds === 10 && cfg.pickMs === 150000 && cfg.showMs === 20000 && cfg.minPickMs === 0, '실제 설정: 열 판, 한 판 150초, 공개 20초', JSON.stringify(cfg));
  // 첫 판 앞 3초: "곧 첫 판을 시작합니다" 아래 글자
  const gapH = (await H.locator('.tt-stage').innerText().catch(() => '')).replace(/\s+/g, ' ');
  const gapP = (await P[0].locator('.panel.center').first().innerText().catch(() => '')).replace(/\s+/g, ' ');
  say(T, `첫 판 앞 화면 | 공용: ${gapH} | 폰: ${gapP}`);
  await waitPick(R, 1);
  let g = await R.g();
  expect(T, g.left > 140000 && g.left <= 150000, '첫 판이 열리면 남은 시간이 2분 30초에서 시작', `${(g.left / 1000).toFixed(1)}초`);
  // 한 명은 0을 내고, 한 명은 공용 화면에서 뺀다
  await tapPick(P[3], 0);
  await P[3].locator('.tt-done').waitFor();
  await R.cmd('game.drop', { uid: R.uids[7] });
  await P[7].waitForFunction(() => document.body.innerText.includes('이 게임에서 빠졌습니다'));
  await sleep(600);
  const before = await Promise.all(P.map(look)), hb = await lookHost(H);
  expect(T, hb.has && !hb.shown && [0, 1, 2, 4, 5, 6].every((i) => before[i].has && !before[i].shown), `마감 ${((await R.g()).left / 1000).toFixed(0)}초 전: 공용 화면과 안 낸 폰 여섯 대에 알림 자리는 있지만 숨겨져 있음`);
  expect(T, !before[3].has && !before[7].has && !before[8].has, '0을 낸 사람·빠진 사람·구경하는 사람의 폰에는 알림 자리 자체가 없음', JSON.stringify([3, 7, 8].map((i) => before[i].has)));
  expect(T, R.said().length === 0 && P.every((_, i) => R.buzzed(i) === 0), '아직 읽지도 울리지도 않음');
  await shot(R, P[0], '1-30초-전-폰320'); await R.shotH('1-30초-전-공용');
  // 30초 전에 일시정지했다 풀기
  await untilLeft(R, 70000);
  await R.click('일시정지'); await H.waitForFunction(() => window.__engine.pub.paused);
  await sleep(4000);
  await R.click('재개'); await H.waitForFunction(() => !window.__engine.pub.paused, null, { timeout: 15000 });
  g = await R.g();
  expect(T, g.left > 30000 && R.said().length === 0 && P.every((_, i) => R.buzzed(i) === 0), '30초 전에 멈췄다 풀어도 조용함', `남은 ${(g.left / 1000).toFixed(0)}초`);
  // 30초 경계
  g = await untilLeft(R, 29600);
  await sleep(700);
  const at30 = await Promise.all(P.map(look)), h30 = await lookHost(H);
  say(T, `30초 경계를 지난 직후(남은 ${((await R.g()).left / 1000).toFixed(1)}초) 공용 화면이 읽은 말: ${JSON.stringify(R.said())}`);
  expect(T, R.said().length === 1 && /^숫자 제출 마감까지 (30|29)초 남았습니다\.$/.test(R.said()[0]), '공용 화면이 한 번만 읽음');
  expect(T, h30.shown && h30.text === '제출 마감 임박' && h30.overX <= 2 && oneRow(h30.kids) && h30.kids.every((k) => k.r <= h30.vw), '공용 화면 1366 너비: 머리줄에 "제출 마감 임박"이 한 줄로 들어감', JSON.stringify({ rm: h30.rm, head: h30.head, hb: hb.head }));
  for (const i of [0, 1, 2, 4, 5, 6]) expect(T, at30[i].shown && at30[i].text === '마감 임박 · 확정하세요' && R.buzzed(i) === 1, `안 낸 폰 ${NAMES[i]}: 화면에 "마감 임박 · 확정하세요", 진동 한 번`, `진동 ${R.buzzed(i)}번`);
  for (const i of [3, 7, 8]) expect(T, !at30[i].has && R.buzzed(i) === 0, `${['', '', '', '0을 낸', '', '', '', '빠진', '구경하는'][i]} 폰 ${NAMES[i]}: 표시 없음, 진동 없음`);
  // 폰 세 너비에서 자리
  for (const i of [0, 1, 2]) {
    const a = at30[i], b = before[i];
    const fits = a.overX <= 2 && a.rm.r <= a.vw && a.rm.x >= a.pill.r && a.rm.y < a.pill.b && a.rm.b > a.pill.y;   // 판 표시와 같은 줄, 화면 안
    expect(T, fits && Math.abs(a.status.h - b.status.h) <= 1 && Math.abs(a.keypad.y - b.keypad.y) <= 1 && Math.abs(a.ok.y - b.ok.y) <= 1, `폰 ${a.vw} 너비: 알림이 "1 / 10판"과 같은 줄에 들어가고 숫자판·확정 버튼 자리가 그대로(밀림 ${a.keypad.y - b.keypad.y}px)`, JSON.stringify({ rm: a.rm, pill: a.pill, statusH: [b.status.h, a.status.h], keypadY: [b.keypad.y, a.keypad.y], keypadB: a.keypad.b, vh: a.vh, clock: a.clockColor }));
  }
  await shot(R, P[0], '2-30초-폰320'); await shot(R, P[1], '2-30초-폰360'); await shot(R, P[2], '2-30초-폰390'); await shot(R, P[3], '2-30초-0을-낸-폰'); await shot(R, P[8], '2-30초-구경하는-폰'); await R.shotH('2-30초-공용1366');
  // 멈춘 채로 두 가지 공용 화면 크기와 360 폰을 본다(시간을 쓰지 않으려고 멈춤)
  await R.click('일시정지'); await H.waitForFunction(() => window.__engine.pub.paused);
  await sleep(600);
  const hp = await lookHost(H), pp = await look(P[0]);
  expect(T, !hp.shown && !pp.shown, '일시정지 중에는 공용 화면과 폰의 알림이 숨음');
  await R.click('재개'); await H.waitForFunction(() => !window.__engine.pub.paused, null, { timeout: 15000 });
  await sleep(800);
  const hr = await lookHost(H), pr = await look(P[0]);
  expect(T, hr.shown && pr.shown && R.said().length === 1 && [0, 1, 2, 4, 5, 6].every((i) => R.buzzed(i) === 1), '재개하면 표시는 돌아오고, 다시 읽거나 울리지 않음', `읽음 ${R.said().length}, 진동 ${[0, 1, 2, 4, 5, 6].map((i) => R.buzzed(i)).join('')}`);
  for (const size of [{ width: 1280, height: 720 }, { width: 1024, height: 768 }, { width: 1920, height: 1080 }]) {
    await H.setViewportSize(size); await sleep(350);
    const h = await lookHost(H);
    expect(T, h.shown && h.overX <= 2 && h.kids.every((k) => k.r <= h.vw + 1), `공용 화면 ${size.width}×${size.height}: 머리줄이 화면 안`, `한 줄 ${oneRow(h.kids)} · 머리줄 높이 ${h.head.h} · 알림 ${JSON.stringify(h.rm)}`);
    await R.shotH(`3-30초-공용${size.width}`);
  }
  await H.setViewportSize({ width: 1366, height: 768 });
  // 안 낸 폰 새로고침
  await P[2].reload(); await P[2].locator('.keypad').waitFor(); await sleep(900);
  const re = await look(P[2]);
  expect(T, re.shown && R.buzzed(2) === 1, '안 낸 폰을 새로고침: 표시는 그대로, 진동은 다시 울리지 않음', `진동 ${R.buzzed(2)}번`);
  // 공용 화면 새로고침
  await H.reload();
  await H.waitForFunction(() => window.__engine?.pub?.phase === 'play' && !!window.__engine.pub.game, null, { timeout: 20000 });
  await H.waitForFunction(() => !window.__engine.pub.paused, null, { timeout: 30000 });
  await H.locator('.tt-reminder').waitFor(); await sleep(1200);
  g = await R.g();
  const hre = await lookHost(H);
  expect(T, hre.shown && R.said().length === 1 && g.left > 5000, '공용 화면을 새로고침: 표시는 그대로, 다시 읽지 않음', `남은 ${(g.left / 1000).toFixed(1)}초, 읽은 말 ${JSON.stringify(rec(R))}`);
  // 한 명이 끊겼다 돌아옴(탭을 닫았다 새 탭으로)
  await P[4].close();
  const pausedByConn = await H.waitForFunction(() => window.__engine.pub.paused && window.__engine.pub.pausedBy === 'connection', null, { timeout: 30000 }).then(() => true).catch(() => false);
  say(T, `한 명이 끊김: 자동으로 멈춤 ${pausedByConn}`);
  const p3 = await R.ctxs[4].newPage(); P[4] = p3; p3.setDefaultTimeout(20000);
  p3.on('pageerror', (e) => errors.push(`${T} phone4b: ${e.message}`));
  await p3.goto(`${base}/play.html?room=${R.code}`);
  await H.waitForFunction(() => !window.__engine.pub.paused, null, { timeout: 30000 });
  await p3.locator('.keypad').waitFor(); await sleep(900);
  g = await R.g();
  expect(T, R.said().length === 1 && [0, 1, 2, 5, 6].every((i) => R.buzzed(i) === 1), '끊긴 사람을 기다렸다 이어 가도 공용 화면과 다른 폰은 다시 알리지 않음', `남은 ${(g.left / 1000).toFixed(1)}초 · 새 탭으로 돌아온 폰의 진동 ${R.buzzed(4)}번(먼저 한 번 울린 폰이고, 새 탭이라 한 번 더 울릴 수 있음)`);
  // 마지막 5초
  g = await untilLeft(R, 4300);
  await sleep(500);
  const l5 = await Promise.all([0, 3, 8].map((i) => look(P[i])));
  expect(T, l5[0].urgent && R.rang(0) >= 1 && !l5[1].urgent && R.rang(3) === 0 && !l5[2].urgent, '마지막 5초 경고는 그대로: 안 낸 폰만 깜빡이고 울림, 0을 낸 폰과 구경하는 폰은 조용함', `안 낸 폰 5초 진동 ${R.rang(0)}번`);
  await shot(R, P[0], '4-마지막-5초-폰320');
  await waitShow(R, 1);
  await sleep(500);
  const miss = (await P[0].locator('.tt-reveal').innerText()).replace(/\s+/g, ' ');
  const hist = await H.evaluate(() => { const h = window.__engine.s.game.st.hist[0]; return { n: h.n, miss: h.miss }; });
  expect(T, /안 냈습니다 · 벌점 101점/.test(miss) && hist.n === 1 && hist.miss === 6, '시간이 끝나면 안 낸 여섯 명은 벌점 101점, 낸 한 명만 평균에 들어감', JSON.stringify(hist));
  expect(T, R.said().length === 1, '첫 판 내내 마감 안내는 한 번');
  await R.shotH('5-첫-판-공개-공용');
  // 둘째 판: 모두 바로 냄 → 알림 없이 바로 공개
  await R.click('바로 다음 판'); await waitPick(R, 2);
  const live = [0, 1, 2, 3, 4, 5, 6], was = live.map((i) => R.buzzed(i));
  await Promise.all(live.map((i) => sendPick(P[i], 10 + i * 7, 2)));
  await waitShow(R, 2, 10000);
  expect(T, R.said().length === 1 && live.every((i, k) => R.buzzed(i) === was[k]), '둘째 판: 모두 일찍 내면 바로 공개하고 마감 안내가 없음');
  // 열 판까지
  for (let r = 3; r <= 10; r++) {
    await R.click('바로 다음 판'); await waitPick(R, r);
    if (r === 3) { await shot(R, P[0], '6-셋째-판-폰320-내-기록'); }
    await Promise.all(live.map((i) => sendPick(P[i], (i * 13 + r * 9) % 101, r)));
    await waitShow(R, r, 10000);
  }
  await H.waitForFunction(() => window.__engine.pub.phase === 'result', null, { timeout: 15000 });
  await sleep(1200);
  const fin = await H.evaluate(() => { const t = document.querySelector('.tt-final'), s = document.querySelector('.tt-scroll'); const r = t.getBoundingClientRect();
    return { ths: t.querySelectorAll('thead tr:first-child th').length, rows: t.querySelectorAll('tbody tr').length, scrollW: s.scrollWidth, clientW: s.clientWidth, scrollH: s.scrollHeight, clientH: s.clientHeight, right: Math.round(r.right), bottom: Math.round(r.bottom), vw: innerWidth, vh: innerHeight, overX: document.documentElement.scrollWidth - innerWidth, overY: document.documentElement.scrollHeight - innerHeight }; });
  expect(T, fin.ths === 12 && fin.rows === 7 && fin.scrollW <= fin.clientW + 1 && fin.overX <= 2, '열 판 뒤 마지막 표: 판 열 칸과 누적 벌점, 남은 일곱 명(빠진 사람 없음), 가로로 넘치지 않음', JSON.stringify(fin));
  const endSaid = R.rec.say.map((s) => s.text).filter((t) => t.includes('모두 마쳤습니다'));
  expect(T, endSaid.length === 1 && endSaid[0].includes('열 판을 모두 마쳤습니다.'), '끝나면 "열 판을 모두 마쳤습니다."라고 읽음', endSaid[0]?.slice(0, 120));
  await R.shotH('7-열-판-끝-공용'); await shot(R, P[0], '7-열-판-끝-폰320');
  await Promise.all([H.context().close(), ...R.ctxs.map((c) => c.close())]);
}
const rec = (R) => R.rec.say.slice(-3).map((s) => s.text.slice(0, 40));

// ---------------------------------------------------------------- 방 B
async function roomB() {
  const T = 'B', R = await mkRoom(T, 8), P = R.phones, H = R.host;
  await openGame(R, null, false);
  await waitPick(R, 1);
  // 30초 전에 새로고침한 폰, 탭을 닫아 둔 폰
  await untilLeft(R, 120000);
  await P[5].close();
  await untilLeft(R, 60000);
  await P[4].reload(); await P[4].locator('.keypad').waitFor();
  let g = await untilLeft(R, 29600); await sleep(700);
  expect(T, R.said().length === 1 && [0, 1, 2, 3, 4, 6, 7].every((i) => R.buzzed(i) === 1), '탈락 기록을 켜지 않은 방에서도 공용 화면 한 번, 안 낸 폰마다 한 번(30초 전에 새로고침한 폰 포함)', `읽음 ${JSON.stringify(R.said())} · 진동 ${[0, 1, 2, 3, 4, 6, 7].map((i) => R.buzzed(i)).join('')} · 멈춤 ${g.paused}`);
  // 30초 안에 냄
  await untilLeft(R, 20000);
  await tapPick(P[6], 33); await P[6].locator('.tt-done').waitFor(); await sleep(400);
  const done = await look(P[6]);
  expect(T, !done.has && !done.mark, '30초 안에 확정하면 그 폰의 알림과 5초 경고 표시가 바로 사라짐');
  await shot(R, P[6], '1-30초-안에-낸-폰');
  // 5초 안에 돌아온 폰(닫아 둔 탭을 새로 엶): 30초 알림 진동은 없고 5초 경고만
  await untilLeft(R, 4700);
  const p5 = await R.ctxs[5].newPage(); P[5] = p5; p5.setDefaultTimeout(20000);
  p5.on('pageerror', (e) => errors.push(`${T} phone5b: ${e.message}`));
  await p5.goto(`${base}/play.html?room=${R.code}`);
  const back = await p5.locator('.keypad').waitFor({ timeout: 5000 }).then(() => true).catch(() => false);
  g = await R.g();
  await sleep(700);
  const late = back ? await look(p5).catch(() => null) : null;
  say(T, `닫아 둔 폰이 돌아옴: 숫자판 ${back}, 그때 남은 시간 ${g.left == null ? '판이 끝남' : (g.left / 1000).toFixed(1) + '초'}, 30초 알림 진동 ${R.buzzed(5)}번, 5초 경고 진동 ${R.rang(5)}번, 화면 ${JSON.stringify(late && { shown: late.shown, urgent: late.urgent })}`);
  if (back && g.left != null) expect(T, R.buzzed(5) === 0 && R.rang(5) >= 1, '5초 안에 돌아온 폰은 30초 알림 진동 없이 5초 경고만 울림');
  await waitShow(R, 1, 20000);
  await sleep(300);
  expect(T, R.rang(6) === 0, '30초 안에 낸 폰은 마지막 5초에도 울리지 않음', `5초 진동 ${R.rang(6)}번`);
  // 공개 20초를 그대로 보내고 둘째 판
  const s0 = Date.now();
  await waitPick(R, 2, 40000);
  say(T, `첫 판 공개에서 둘째 판이 열리기까지 ${((Date.now() - s0) / 1000).toFixed(1)}초(공개 20초)`);
  g = await R.g();
  expect(T, g.left > 140000, '둘째 판도 2분 30초에서 시작', `${(g.left / 1000).toFixed(1)}초`);
  await tapPick(P[0], 0); await P[0].locator('.tt-done').waitFor();
  g = await untilLeft(R, 29600); await sleep(700);
  expect(T, R.said().length === 2 && [1, 2, 3, 4, 6, 7].every((i) => R.buzzed(i) === 2) && R.buzzed(0) === 1 && R.buzzed(5) === 1, '둘째 판: 공용 화면이 다시 한 번, 안 낸 폰마다 다시 한 번, 이번에 0을 낸 폰은 조용함', `읽음 ${R.said().length} · 진동 ${P.map((_, i) => R.buzzed(i)).join('')}`);
  // 공용 화면 새로고침(둘째 판)
  await H.reload();
  await H.waitForFunction(() => window.__engine?.pub?.phase === 'play' && !window.__engine.pub.paused, null, { timeout: 30000 });
  await H.locator('.tt-reminder').waitFor().catch(() => {}); await sleep(1200);
  expect(T, R.said().length === 2, '둘째 판에 공용 화면을 새로고침해도 다시 읽지 않음', `읽음 ${R.said().length}`);
  await Promise.all([H.context().close(), ...R.ctxs.map((c) => c.close())]);
}

// ---------------------------------------------------------------- 방 C
async function roomC() {
  const T = 'C', R = await mkRoom(T, 20), P = R.phones, H = R.host;
  await openGame(R, null, false);
  for (let r = 1; r <= 10; r++) {
    if (r > 1) await R.click('바로 다음 판');
    await waitPick(R, r);
    await Promise.all(P.map((p, i) => r === 4 && i === 19 ? null : sendPick(p, (i * 7 + r * 11) % 101, r)));
    if (r === 4) { await sleep(600); await R.click('이 판 지금 공개'); await R.click('실행'); }
    await waitShow(R, r, 15000).catch(async (e) => { say(T, `${r}판에서 공개를 기다리다 멈춤: ${JSON.stringify(await R.g())} · 폰0 ${JSON.stringify(await P[0].evaluate(() => ({ ack: window.__session.lastAck, busy: window.__session.busy, vr: window.__session.pub.game?.view.round, vp: window.__session.pub.game?.view.phase })))}`); throw e; });
    if (r === 9) { await sleep(500); await R.shotH('1-아홉째-판-공개-공용'); await shot(R, P[0], '1-아홉째-판-공개-폰320'); }
  }
  await H.waitForFunction(() => window.__engine.pub.phase === 'result', null, { timeout: 15000 });
  await sleep(1500);
  for (const size of [{ width: 1366, height: 768 }, { width: 1280, height: 720 }, { width: 1920, height: 1080 }]) {
    await H.setViewportSize(size); await sleep(500);
    const fin = await H.evaluate(() => { const t = document.querySelector('.tt-final'), s = document.querySelector('.tt-scroll'); const r = t.getBoundingClientRect(), last = t.querySelector('tbody tr:last-child').getBoundingClientRect();
      return { ths: t.querySelectorAll('thead tr:first-child th').length, rows: t.querySelectorAll('tbody tr').length, scrollW: s.scrollWidth, clientW: s.clientWidth, scrollH: s.scrollHeight, clientH: s.clientHeight, tableRight: Math.round(r.right), lastRowBottom: Math.round(last.bottom), vw: innerWidth, vh: innerHeight, overX: document.documentElement.scrollWidth - innerWidth, pageH: document.documentElement.scrollHeight }; });
    expect(T, fin.ths === 12 && fin.rows === 20 && fin.scrollW <= fin.clientW + 1 && fin.overX <= 2, `20명 열 판 마지막 표, 공용 화면 ${size.width}×${size.height}: 가로로 넘치지 않음`, JSON.stringify(fin));
    await H.screenshot({ path: `${OUT}/${T}-2-열-판-끝-20명-공용${size.width}.png`, fullPage: false });
  }
  await shot(R, P[0], '2-열-판-끝-폰320');
  const ph = await P[0].evaluate(() => ({ overX: document.documentElement.scrollWidth - innerWidth, hist: document.querySelectorAll('.tt-hist li').length }));
  say(T, `폰 320 마지막 화면: 가로 넘침 ${ph.overX}px, 내 기록 줄 ${ph.hist}`);
  await Promise.all([H.context().close(), ...R.ctxs.map((c) => c.close())]);
}

const rooms = { A: roomA, B: roomB, C: roomC };
for (const k of WHICH.split(',')) {
  try { await rooms[k](); } catch (e) { fails++; say(k, `★멈춤 · ${String(e.stack || e).split('\n').slice(0, 4).join(' | ')}`); }
}
say('끝', `실패 ${fails}건, 브라우저 오류 ${errors.length}건${errors.length ? ': ' + errors.slice(0, 5).join(' / ') : ''}`);
await writeFile(`${OUT}/remind-${WHICH.replace(/,/g, '')}.txt`, lines.join('\n') + '\n');
await browser.close();
await relay.close();
process.exit(fails || errors.length ? 1 : 0);
