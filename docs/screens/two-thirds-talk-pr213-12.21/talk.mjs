// PR #213 검수(12.21-1): 평균의 3분의 2 "상의 5분, 모두 준비하면 바로 시작"을 실제 방(공용 화면 1 + 폰 8~9)으로 만들어 본다.
// 저장소의 config.js를 그대로 쓴다(상의 300초, 연결 대기 120초). 저장소에는 올리지 않는다.
//   node talk.mjs <저장소> <결과 폴더> [방 이름들: A,B,C,D,E]
// 방 A: 설명 중에 누른 준비(화면 버튼·직접 보냄·늦게 닿음), 이번 판에 뽑히지 않은 사람, 7명 준비 유지, 폰·공용 화면 새로고침, 취소, 다시 읽기 뒤 시작
// 방 B: 설명이 저절로 끝나 상의가 시작되는지, 4명 준비로 5분이 다 지난 뒤(화면 문구), 5번째가 누르면 시작
// 방 C: 준비한 사람이 끊긴 채 8명이 다 준비 → 시작 안 함, 돌아오면 시작
// 방 D: 혼자 숫자(다른 메인 게임)는 그대로인지: 설명 중 준비 가능, 모두 준비해도 2분을 다 채움
// 방 E: 상의 중 한 명이 2분 넘게 끊기면 어떻게 되는지(원래 있던 동작)
import { readFile, writeFile, mkdir } from 'node:fs/promises';
const [REPO, OUT, WHICH = 'A,B,C,D,E'] = process.argv.slice(2);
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

const NAMES = ['다온', '라온', '하늘', '서우', '고양이집사', '가람', '우주', '가을', '구경꾼'];
const SIZES = [[320, 568], [360, 640], [390, 844]];

async function mkRoom(tag, n) {
  const hctx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const host = await hctx.newPage();
  host.on('pageerror', (e) => errors.push(`${tag} host: ${e.message}`));
  host.setDefaultTimeout(15000);
  await host.goto(base + '/host.html?new=1');
  await host.waitForSelector('.code.xl');
  const code = (await host.textContent('.code.xl')).trim();
  const phones = [], ctxs = [];
  for (let i = 0; i < n; i++) {
    const [w, h] = SIZES[i] || [390, 844];
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    const p = await ctx.newPage();
    p.on('pageerror', (e) => errors.push(`${tag} phone${i}: ${e.message}`));
    p.setDefaultTimeout(15000);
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
    // 공용 화면이 가진 규칙 안내 상태(공개값 + 엔진 안의 값)
    st: () => host.evaluate(() => { const e = window.__engine, r = e.s.rules; return { phase: e.pub.phase, pub: e.pub.rules, wait: e.pub.wait || null, now: e.conn.serverNow(),
      in: r ? { read: r.read, talkStarted: !!r.talkStarted, talkUntil: r.talkUntil || null, talkMs: r.talkMs || null, all: !!r.talkAllReady, ok: Object.keys(r.ok).length, wait: r.wait ? { until: r.wait.until, missing: r.wait.missing } : null } : null,
      picked: e.s.setup?.picked?.length, players: e.s.game?.st?.pids?.length ?? null }; }),
    okN: (k) => host.waitForFunction((k) => (window.__engine.pub.rules?.ok.length ?? -1) === k, k),
    phase: (ph, timeout = 15000) => host.waitForFunction((ph) => window.__engine.pub.phase === ph, ph, { timeout }),
    box: async () => (await host.locator('.ready-box').innerText()).replace(/\s+/g, ' ').trim(),
    shotH: (name) => host.screenshot({ path: `${OUT}/${tag}-${name}.png` }),
    slow: (ms) => host.evaluate((ms) => { const c = window.__engine.conn; if (!c.__orig) c.__orig = c.deliver.bind(c); c.deliver = ms ? (ev) => setTimeout(() => c.__orig(ev), ms) : c.__orig; }, ms),
  };
  return R;
}
const btn = (p) => p.locator('[data-act="rulesOk"]');
const bar = async (p) => (await p.locator('.ready-bar').innerText()).replace(/\s+/g, ' ').trim();
const shot = (R, p, name) => p.screenshot({ path: `${OUT}/${R.tag}-${name}.png` });
// 폰에 뜨는 알림 한 줄(3.5초 동안 보인다). 없으면 null.
const toast = async (p, ms = 4000) => { try { const t = p.locator('.toast'); await t.first().waitFor({ timeout: ms }); return { bad: await t.first().evaluate((el) => el.classList.contains('bad')), msg: (await t.first().innerText()).trim() }; } catch { return null; } };
const toastGone = (p) => p.locator('.toast').first().waitFor({ state: 'detached', timeout: 6000 }).catch(() => {});
const send = (p, payload) => p.evaluate((pl) => { const s = window.__session; s.send('rulesOk', pl === 'g' ? { on: true, g: s.pub.rules.g } : pl); }, payload);
// 가로 넘침, 준비 줄이 설명 버튼을 가리는지
const fit = (p) => p.evaluate(() => { const l = document.querySelector('.lesson-links')?.getBoundingClientRect(), b = document.querySelector('.ready-bar')?.getBoundingClientRect();
  return { overX: document.documentElement.scrollWidth - innerWidth, cover: l && b ? Math.round(l.bottom - b.top) : null, barBottomOut: b ? Math.round(b.bottom - innerHeight) : null }; });

async function openRules(R, game, pickUids, eve = true) {
  // eve=false: 대기실에서 "탈락 기록 시작"을 누르지 않고 바로 게임을 고른 방(주고받는 갬빗이 없어 엔진이 "설명 마치기"를 줄 세우지 않고 바로 처리한다)
  if (eve) { await R.click('탈락 기록 시작'); await R.host.waitForFunction(() => !!window.__engine.s.gb); }
  await R.click('게임 고르기');
  await R.host.locator(`.game-card:has(h3:text-is("${game}"))`).click();
  if (pickUids) { await R.cmd('setup.none'); for (const u of pickUids) await R.cmd('setup.toggle', { uid: u }); await sleep(200); }
  else await R.click(eve ? '생존자 전원' : '전원');
  await R.host.getByRole('button', { name: '규칙 안내로', exact: true }).click({ timeout: 20000 });
  await R.host.waitForFunction(() => window.__engine.pub.phase === 'rules' && !!window.__engine.pub.rules);
  await btn(R.phones[0]).waitFor();
}
const startTalk = async (R) => { await R.click('설명 마치기'); await R.host.waitForFunction(() => !!window.__engine.pub.rules?.talkUntil); const s = await R.st();
  await Promise.all(R.phones.map((p) => p.waitForFunction(() => !!window.__session.pub.rules?.talkUntil).catch(() => {}))); return s; };

// ---------------------------------------------------------------- 방 A
async function roomA() {
  const T = 'A', R = await mkRoom(T, 9), P = R.phones, spec = P[8];
  await openRules(R, '평균의 3분의 2', R.uids.slice(0, 8));
  let s = await R.st();
  expect(T, s.picked === 8 && s.in.all && s.in.talkMs === 300000 && s.pub.talkAllReady === true && s.pub.talkMs === 300000, '9명 가운데 8명만 뽑아 규칙 안내를 엶. 상의 5분, 모두 준비하면 시작', JSON.stringify({ picked: s.picked, pub: s.pub }));
  // 1) 설명 중: 폰의 준비 버튼
  for (const i of [0, 1, 2]) {
    const off = await btn(P[i]).isDisabled(), label = (await btn(P[i]).innerText()).trim(), f = await fit(P[i]);
    expect(T, off && label === '상의가 시작되면 준비할 수 있어요' && f.overX <= 2 && (f.cover ?? 0) <= 1, `설명 중 폰 ${SIZES[i].join('×')}: 준비 버튼이 눌리지 않고 글자가 "${label}"`, `${await bar(P[i])} | ${JSON.stringify(f)}`);
    await shot(R, P[i], `1-설명중-폰${SIZES[i][0]}`);
  }
  await R.shotH('1-설명중-공용');
  say(T, `공용 화면 준비 칸: ${await R.box()}`);
  // 2) 설명 중에 화면을 거치지 않고 준비를 보냄(새로고침하지 않은 옛 화면, 번호 없는 입력 포함)
  await send(P[1], 'g');
  let t = await toast(P[1]);
  s = await R.st();
  expect(T, t?.bad && /상의가 시작되면 준비/.test(t.msg) && s.in.ok === 0, '설명 중에 보낸 준비는 받지 않음(지금 설명 번호를 붙여 보냄)', JSON.stringify(t));
  await toastGone(P[1]);
  await send(P[3], { on: true });
  t = await toast(P[3]);
  s = await R.st();
  expect(T, t?.bad && /상의가 시작되면 준비/.test(t.msg) && s.in.ok === 0, '설명 중에 보낸 준비는 받지 않음(번호 없이 보냄 = 판을 올리기 전에 열어 둔 폰)', JSON.stringify(t));
  await toastGone(P[3]);
  // 3) 이번 판에 뽑히지 않은 사람
  const specBtn = await btn(spec).count();
  await send(spec, 'g');
  t = await toast(spec);
  expect(T, specBtn === 0 && t?.bad && /참가자가 아닙니다/.test(t.msg), '뽑히지 않은 사람 폰에는 준비 버튼이 없고, 직접 보내도 받지 않음', `${JSON.stringify(t)} | ${await bar(spec).catch(() => '(준비 줄 없음)')}`);
  await shot(R, spec, '3-뽑히지-않은-사람-폰');
  // 4) 설명이 끝나기 직전에 누른 준비가 상의가 시작된 뒤에 닿음(공용 화면이 받는 것을 1.5초 늦춤)
  await R.slow(1500);
  await send(P[2], 'g');
  await sleep(250);
  await R.click('설명 마치기');
  await R.host.waitForFunction(() => !!window.__engine.pub.rules?.talkUntil, null, { timeout: 15000 });
  t = await toast(P[2], 8000);
  await sleep(1800);
  s = await R.st();
  expect(T, s.in.ok === 0 && s.phase === 'rules' && t?.bad && /상의가 시작되면 준비/.test(t.msg), '설명 끝나기 직전에 누른 준비가 상의 시작 뒤에 닿아도 세지 않음', JSON.stringify(t));
  await R.slow(0);
  const until = s.in.talkUntil;
  expect(T, until - s.now > 290000 && until - s.now <= 300000 && s.pub.talkMs === undefined && s.pub.talkAllReady === true, '상의 5분 시작', `남은 ${((until - s.now) / 1000).toFixed(1)}초`);
  await Promise.all(P.map((p) => p.waitForFunction(() => !!window.__session.pub.rules?.talkUntil)));
  await toastGone(P[2]);
  expect(T, !(await btn(P[7]).isDisabled()) && (await btn(P[7]).innerText()).trim() === '상의 끝, 준비됐어요', '상의가 시작되면 폰 준비 버튼이 열리고 글자가 "상의 끝, 준비됐어요"', await bar(P[7]));
  // 5) 7명 준비 → 그대로
  for (const p of P.slice(0, 7)) await btn(p).tap();
  await R.okN(7);
  await sleep(1500);
  s = await R.st();
  expect(T, s.phase === 'rules' && s.in.ok === 7 && s.in.talkUntil === until, '8명 가운데 7명 준비: 시작하지 않고 남은 시간도 그대로', await R.box());
  await R.shotH('5-상의중-7명-공용');
  for (const i of [0, 1, 2]) { const f = await fit(P[i]); expect(T, f.overX <= 2 && (f.cover ?? 0) <= 1, `상의 중 폰 ${SIZES[i].join('×')}(준비함): 넘침·가림 없음`, `${await bar(P[i])} | ${JSON.stringify(f)}`); await shot(R, P[i], `5-상의중-준비함-폰${SIZES[i][0]}`); }
  await shot(R, P[7], '5-상의중-아직-폰390');
  say(T, `아직 준비 안 한 폰: ${await bar(P[7])}`);
  say(T, `뽑히지 않은 사람 폰: ${await bar(spec).catch(() => '(준비 줄 없음)')}`);
  // 6) 준비한 폰 새로고침
  await P[0].reload(); await btn(P[0]).waitFor();
  await P[0].waitForFunction(() => !!window.__session?.pub?.rules?.talkUntil);
  s = await R.st();
  expect(T, s.in.ok === 7 && (await btn(P[0]).innerText()).trim() === '준비 완료 (누르면 취소)' && s.in.talkUntil === until, '준비한 폰을 새로고침해도 준비가 남고 남은 시간도 같음', await bar(P[0]));
  // 7) 공용 화면 새로고침
  await R.host.reload();
  await R.host.waitForFunction(() => window.__engine?.pub?.phase === 'rules' && !!window.__engine.pub.rules?.talkUntil, null, { timeout: 20000 });
  await sleep(2500);
  s = await R.st();
  expect(T, s.phase === 'rules' && s.in.ok === 7 && s.in.talkUntil === until && s.in.read && s.in.all && s.pub.talkAllReady === true, '공용 화면을 새로고침해도 준비 7명·남은 시간·"모두 준비하면 시작"이 그대로, 설명을 다시 읽지 않음', await R.box());
  await R.shotH('7-공용-새로고침-뒤');
  // 8) 준비 취소와 다시 준비
  await btn(P[0]).tap(); await R.okN(6);
  expect(T, (await R.st()).phase === 'rules', '한 명이 준비를 취소: 6명', await R.box());
  await btn(P[0]).tap(); await R.okN(7);
  // 9) 상의 중 "설명 다시 읽기" → 읽는 동안 8명이 다 준비 → 다 읽은 뒤에 시작
  await R.click('설명 다시 읽기');
  await R.host.waitForFunction(() => window.__engine.pub.rules?.read === false);
  await sleep(600);
  expect(T, !(await btn(P[7]).isDisabled()), '설명을 다시 읽는 동안에도(상의 시간은 계속 흐름) 폰 준비 버튼은 눌림', await bar(P[7]));
  await btn(P[7]).tap(); await R.okN(8);
  await sleep(2500);
  s = await R.st();
  expect(T, s.phase === 'rules' && s.in.ok === 8 && s.in.talkUntil === until, '다시 읽는 동안 8명이 모두 준비해도 읽기가 끝나기 전에는 시작하지 않음', await R.box());
  await R.shotH('9-다시-읽는-중-8명');
  await R.click('설명 마치기');
  await R.phase('play');
  s = await R.st();
  expect(T, s.now < until && s.players === 8, '다시 읽기가 끝나자 바로 시작(8명, 뽑히지 않은 사람은 빠짐)', `5분이 끝나기 ${((until - s.now) / 1000).toFixed(0)}초 전`);
  await sleep(800);
  await shot(R, P[1], '9-시작-직후-폰360');
  await R.shotH('9-시작-직후-공용');
}

// ---------------------------------------------------------------- 방 B
async function roomB() {
  const T = 'B', R = await mkRoom(T, 8), P = R.phones;
  await openRules(R, '평균의 3분의 2');
  const at = Date.now();
  // 설명을 건드리지 않고 끝까지 둔다(헤드리스 크롬은 소리를 못 내 장면 시간표대로 넘어간다)
  let last = '', lastShot = false;
  while (Date.now() - at < 170000) {
    const v = await R.host.evaluate(() => ({ idx: document.querySelector('.lesson-index span')?.textContent || '', cap: document.querySelector('.lesson-caption')?.textContent || '', until: window.__engine.pub.rules?.talkUntil || 0 }));
    if (v.idx !== last) { last = v.idx; say(T, `설명 장면 ${v.idx}: ${v.cap}`); }
    const [a, b] = v.idx.split('/').map((x) => +x);
    if (a === 3 && !R.s3) { R.s3 = true; await sleep(+process.env.S3_WAIT || 1500);   // 장면 3(안 냈을 때): 자막 줄 수, 그림 속 글자, 넘침
      for (const [i, p] of [[-1, R.host], [0, P[0]], [1, P[1]], [2, P[2]]]) {
        const m = await p.evaluate(() => { const cap = document.querySelector('.lesson-caption'), pic = document.querySelector('.lesson-picture'), cur = document.querySelector('.lesson-clip .demo-scene.is-current') || pic;
          const lh = parseFloat(getComputedStyle(cap).lineHeight) || 20, fig = document.querySelector('.lesson-clip .demo'), pr = pic.getBoundingClientRect(), fr = fig?.getBoundingClientRect();
          return { cap: cap.textContent, lines: Math.round(cap.getBoundingClientRect().height / lh), clipped: cap.scrollHeight - cap.clientHeight, pic: cur.innerText.replace(/\s+/g, ' ').trim(), figOut: fr ? Math.round(Math.max(pr.left - fr.left, fr.right - pr.right, pr.top - fr.top, fr.bottom - pr.bottom, 0)) : null, overX: document.documentElement.scrollWidth - innerWidth }; });
        const nm = i < 0 ? '공용' : '폰' + SIZES[i][0];
        expect(T, /평균에서 빠지고/.test(m.cap) && m.clipped <= 1 && m.overX <= 2 && (m.figOut ?? 0) <= 1, `장면 3 ${nm}: 자막 ${m.lines}줄, 잘림·넘침 없음`, JSON.stringify(m));
        await p.screenshot({ path: `${OUT}/${T}-0-장면3-${nm}.png` });
      } }
    if (!lastShot && a && a === b) { lastShot = true; await sleep(700); await R.shotH('1-설명-마지막-장면-공용'); await shot(R, P[0], '1-설명-마지막-장면-폰320'); await shot(R, P[2], '1-설명-마지막-장면-폰390'); }
    if (v.until) break;
    await sleep(400);
  }
  let s = await R.st();
  const until = s.in.talkUntil;
  expect(T, !!until && until - s.now > 290000, '설명이 저절로 끝나고 상의 5분이 시작됨', `규칙 안내를 연 지 ${((Date.now() - at) / 1000).toFixed(0)}초 뒤, 남은 ${((until - s.now) / 1000).toFixed(1)}초`);
  await Promise.all(P.map((p) => p.waitForFunction(() => !!window.__session.pub.rules?.talkUntil)));
  await sleep(1200);
  say(T, `상의 중 공용 화면 장면: ${await R.host.evaluate(() => (document.querySelector('.lesson-index')?.innerText || '') + ' | ' + (document.querySelector('.lesson-caption')?.textContent || ''))}`);
  await R.shotH('2-상의-시작-공용'); await shot(R, P[0], '2-상의-시작-폰320'); await shot(R, P[1], '2-상의-시작-폰360'); await shot(R, P[2], '2-상의-시작-폰390');
  for (const p of P.slice(0, 4)) await btn(p).tap();
  await R.okN(4);
  say(T, `4명 준비: ${await R.box()}`);
  if (process.env.B_SHORT) return;
  // 5분이 다 지날 때까지
  s = await R.st();
  await sleep(Math.max(0, until - s.now - 4000));
  await R.shotH('3-끝나기-직전-공용');
  await R.host.waitForFunction(() => !window.__engine.pub.rules?.talkUntil, null, { timeout: 20000 });
  s = await R.st();
  await sleep(1200);
  const s2 = await R.st();
  expect(T, s2.phase === 'rules' && s2.in.ok === 4 && !s2.pub.talkUntil && s2.pub.talkAllReady === undefined, '5분이 다 지났고 8명 가운데 4명만 준비: 시작하지 않음', `끝 시각보다 ${s.now - until}ms 뒤에 풀림 | ${await R.box()}`);
  await Promise.all(P.map((p) => p.waitForFunction(() => !window.__session.pub.rules?.talkUntil)));
  say(T, `5분 뒤 아직 준비 안 한 폰: ${await bar(P[4])} | 버튼 "${(await btn(P[4]).innerText()).trim()}"`);
  await R.shotH('4-5분-뒤-공용'); await shot(R, P[4], '4-5분-뒤-아직-폰390'); await shot(R, P[0], '4-5분-뒤-준비함-폰320');
  await btn(P[4]).tap();
  const t = await toast(P[4]);
  await R.phase('play');
  s = await R.st();
  expect(T, s.players === 8 && /과반/.test(t?.msg || ''), '5번째 사람이 준비하자 시작(8명 가운데 5명)', JSON.stringify(t));
}

// ---------------------------------------------------------------- 방 C
async function roomC() {
  const T = 'C', R = await mkRoom(T, 8), P = R.phones;
  await openRules(R, '평균의 3분의 2', null, false);
  let s = await R.st();
  expect(T, s.in.all && s.in.talkMs === 300000, '"탈락 기록 시작" 없이 바로 고른 방에서도 상의 5분, 모두 준비하면 시작', JSON.stringify(s.pub));
  // 설명이 끝나기 직전에 누른 준비가 상의가 시작된 뒤에 닿음(이 방은 "설명 마치기"가 바로 처리된다)
  await R.slow(1500);
  await send(P[2], 'g');
  await sleep(250);
  await R.click('설명 마치기');
  await R.host.waitForFunction(() => !!window.__engine.s.rules?.talkUntil);
  const early = await R.st();
  const t = await toast(P[2], 8000);
  await sleep(1800);
  s = await R.st();
  expect(T, early.in.ok === 0 && s.in.ok === 0 && s.phase === 'rules' && t?.bad && /상의가 시작되면 준비/.test(t.msg), '설명 끝나기 직전에 누른 준비가 상의 시작 뒤에 닿아도 세지 않음(상의가 먼저 시작된 경우)', JSON.stringify(t));
  await R.slow(0);
  const until = s.in.talkUntil;
  await Promise.all(P.map((p) => p.waitForFunction(() => !!window.__session.pub.rules?.talkUntil)));
  await toastGone(P[2]);
  for (const p of P.slice(0, 7)) await btn(p).tap();
  await R.okN(7);
  // 준비한 7번째 사람의 폰이 끊김(탭을 닫음)
  const gone = R.uids[6];
  await P[6].close();
  await R.host.waitForFunction((u) => window.__engine.online && !window.__engine.online[u] && !!window.__engine.s.rules?.wait, gone, { timeout: 20000 });
  s = await R.st();
  say(T, `준비한 사람 한 명이 끊김: 기다리는 한도 ${((s.in.wait.until - s.now) / 1000).toFixed(0)}초 | ${await R.box()}`);
  await sleep(600);
  await R.shotH('1-한-명-끊김-공용'); await shot(R, P[0], '1-한-명-끊김-폰320');
  await btn(P[7]).tap(); await R.okN(8);
  await sleep(2500);
  s = await R.st();
  expect(T, s.phase === 'rules' && s.in.ok === 8, '끊긴 사람까지 8명이 모두 준비 표시지만 한 명이 끊겨 있어 시작하지 않음', `${await R.box()} | 화면 맨 위: ${(await R.host.locator('.banner').first().innerText().catch(() => '')).replace(/\s+/g, ' ')}`);
  await R.shotH('2-8명-준비-한-명-끊김-공용');
  // 돌아옴
  const back = await R.ctxs[6].newPage();
  const at = Date.now();
  await back.goto(`${base}/play.html?room=${R.code}`);
  await R.phase('play', 30000);
  s = await R.st();
  expect(T, s.now < until && s.players === 8, '끊긴 사람이 돌아오자 다시 누르지 않아도 시작', `돌아온 지 ${((Date.now() - at) / 1000).toFixed(1)}초 뒤, 5분이 끝나기 ${((until - s.now) / 1000).toFixed(0)}초 전`);
}

// ---------------------------------------------------------------- 방 D
async function roomD() {
  const T = 'D', R = await mkRoom(T, 8), P = R.phones;
  await openRules(R, '혼자 숫자');
  let s = await R.st();
  expect(T, s.in.talkMs === 120000 && !s.in.all && s.pub.talkAllReady === undefined, '혼자 숫자: 상의 2분, "모두 준비하면 시작" 없음', JSON.stringify(s.pub));
  expect(T, !(await btn(P[0]).isDisabled()) && (await btn(P[0]).innerText()).trim() === '설명 확인, 준비됐어요', '혼자 숫자: 설명 중에도 준비 버튼이 눌림(전과 같음)', await bar(P[0]));
  for (const p of P) await btn(p).tap();
  await R.okN(8);
  s = await startTalk(R);
  const until = s.in.talkUntil;
  await sleep(3000);
  s = await R.st();
  expect(T, s.phase === 'rules' && s.in.ok === 8 && until - s.now > 110000, '혼자 숫자: 8명이 모두 준비해도 2분 상의는 끝까지 감(전과 같음)', await R.box());
  say(T, `혼자 숫자 상의 중 폰: ${await bar(P[0])}`);
  await R.shotH('1-혼자-숫자-상의중-공용'); await shot(R, P[0], '1-혼자-숫자-상의중-폰320');
  await R.phase('play', 140000);
  s = await R.st();
  expect(T, Math.abs(s.now - until) < 3000, '혼자 숫자: 2분이 끝나자 시작', `끝 시각과 ${s.now - until}ms 차이`);
}

// ---------------------------------------------------------------- 방 E
async function roomE() {
  const T = 'E', R = await mkRoom(T, 8), P = R.phones;
  await openRules(R, '평균의 3분의 2');
  let s = await startTalk(R);
  for (const p of P.slice(0, 4)) await btn(p).tap();
  await R.okN(4);
  await P[7].close();
  await R.host.waitForFunction(() => !!window.__engine.s.rules?.wait, null, { timeout: 20000 });
  s = await R.st();
  const left = s.in.wait.until - s.now;
  say(T, `상의 ${((s.in.talkUntil - s.now) / 1000).toFixed(0)}초 남았을 때 한 명이 끊김. 기다리는 한도 ${(left / 1000).toFixed(0)}초`);
  await R.host.waitForFunction(() => window.__engine.pub.phase !== 'rules', null, { timeout: left + 20000 });
  await sleep(500);
  s = await R.st();
  const top = (await R.host.locator('body').innerText()).split('\n').filter((l) => /연결 대기|다시 골라/.test(l)).join(' / ');
  say(T, `한도가 끝난 뒤: 단계 ${s.phase}, 뽑힌 사람 ${s.picked}명 | 화면 알림: ${top || '(못 찾음)'}`);
  await R.shotH('1-2분-넘게-끊긴-뒤-공용'); await shot(R, P[0], '1-2분-넘게-끊긴-뒤-폰320');
}

const rooms = { A: roomA, B: roomB, C: roomC, D: roomD, E: roomE };
const run = (k) => rooms[k]().catch((e) => { fails++; say(k, `★멈춤 · ${String(e.message || e).split('\n')[0]}`); });
const want = WHICH.split(',');
// 오래 기다리는 방(B·D·E)은 먼저 열어 두고, 그 사이에 A와 C를 차례로 한다.
const bg = [];
for (const k of ['B', 'D', 'E']) if (want.includes(k)) { bg.push(run(k)); await sleep(25000); }
for (const k of ['A', 'C']) if (want.includes(k)) await run(k);
await Promise.all(bg);
say('끝', `실패 ${fails}건, 브라우저 오류 ${errors.length}건${errors.length ? ': ' + errors.slice(0, 5).join(' | ') : ''}`);
await writeFile(`${OUT}/talk.txt`, lines.join('\n') + '\n');
await browser.close();
await relay.close();
process.exit(fails || errors.length ? 1 : 0);
