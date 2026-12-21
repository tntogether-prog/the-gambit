// 실제 브라우저 시험. 로컬 시험 서버를 띄우고 크롬에서 공용 화면 1개(iPad 크기)와 폰 화면 여러 개를 열어
// 화면의 버튼을 실제로 눌러 가며 입장 → 점검 → 만든 게임 모두(지금 32개)를 끝까지 진행한다. 도중에 폰 끊김, 새로고침, 공용 화면 새로고침을 넣는다.
//   npm install            (playwright-core 설치)
//   node tests-e2e/evening.e2e.js          PHONES=17 SHOTS=폴더 CHROME=크롬경로 HOST_VP=1366x768 로 바꿀 수 있다

import { shortMainConfig } from './main-config.js';
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const N = Number(process.env.PHONES || 17);
const SHOTS = process.env.SHOTS || null;
const NAMES = ['민수', '지은', '서준', '하윤', '도윤', '서연', '민수', '예준', '지우', '시우', '수아', '주원', '지호', '하은', '준서', '유나', '건우', '채원', '현우', '다은'];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(6)}초]`, ...a);

// 시험이 오래 걸리지 않도록 문제 사이 쉬는 시간만 줄인 설정을 내준다. 나머지 규칙 숫자는 그대로다.
// 네모 세기의 문제 사이는 6초로 둔다. 폰들이 "준비 완료"를 눌러서 그보다 일찍 넘어가는 것을 확인하려는 것이다.
// 끊긴 폰을 "자리 비움"으로 보는 시간은 20초를 2.5초로 줄인다(네모 세기에서 폰을 끊어 자리 비움이 됐다가 돌아오는 것을 본다).
const original = await readFile(new URL('../config.js', import.meta.url), 'utf8');
// 헥사곤은 외우는 시간 30초를 1.2초로, 판 수 10판을 3판으로 줄인다(열 판의 흐름은 tests/의 규칙 시험과 가상 저녁 시험이 본다).
// 시간 경매는 예고 5초를 1.5초로, 경매 19번을 5번으로 줄인다. 러시안 룰렛은 행동 뒤에 결과를 보여 주는 6초를 0.5초로 줄인다.
// 돼지 저금통은 의심하는 10초를 1.5초로, 연 컵을 보여 주는 8초를 0.5초로, 40차례를 8차례로 줄인다. 벽바둑은 3인전 결과를 보여 주는 15초를 0.8초로 줄인다.
// 그라데이션은 공개한 숫자를 보여 주는 6초를 0.5초로, 대국 결과를 보여 주는 12초를 0.8초로 줄인다. 인디언 포커는 판 결과를 보여 주는 8초를 0.7초로, 60판을 12판으로 줄인다. 나인 멘스 모리스는 판 결과를 보여 주는 12초를 0.9초로 줄인다.
// 힛스테이는 판 결과를 보여 주는 10초를 0.8초로, 80판을 5판으로 줄인다(칩을 모두 잃어 끝나는 흐름은 tests/의 규칙 시험이 본다).
// 저격 홀덤은 판 결과를 보여 주는 12초를 0.7초로, 50판을 8판으로 줄인다. 벽바둑 II는 3인전 결과를 보여 주는 15초를 0.8초로 줄인다. 수식의 탑은 문제 결과를 보여 주는 12초를 0.7초로, 끝나는 점수 7점을 3점으로, 20문제를 6문제로 줄인다.
const config = original.replace('gapMs: 18000, countMs: 3000', 'gapMs: 6000, countMs: 700').replaceAll("gapMs: 6000 }", "gapMs: 900 }")
  .replace('awayMs: 20000,', 'awayMs: 2500,')
  .replace('connectionWaitMs: 60000,', 'connectionWaitMs: 8000,')
  .replace('hexagon: { memoMs: 30000,', 'hexagon: { mainBoards: 3, memoMs: 1200,')
  .replace("'time-auction': { readyMs: 5000,", "'time-auction': { rounds: 5, readyMs: 1500,")
  .replace("'russian-roulette': { turnMs: 45000, showMs: 6000 }", "'russian-roulette': { turnMs: 45000, showMs: 500 }")
  .replace("'piggy-bank': { putMs: 45000, showMs: 8000, guessMs: 90000 }", "'piggy-bank': { putMs: 45000, showMs: 500, guessMs: 90000, doubtMs: 1500, maxTurns: 8 }")
  .replace("'wall-baduk': { turnMs: 90000, placeMs: 90000, showMs: 15000 }", "'wall-baduk': { turnMs: 90000, placeMs: 90000, showMs: 800 }")
  .replace('gradation: { placeMs: 300000, pickMs: 30000, showMs: 6000, betweenMs: 12000 }', 'gradation: { placeMs: 300000, pickMs: 30000, showMs: 500, betweenMs: 800 }')
  .replace("'indian-poker': { betMs: 60000, showMs: 8000 }", "'indian-poker': { betMs: 60000, showMs: 700, maxHands: 12 }")
  .replace("'nine-mens-morris': { turnMs: 90000, showMs: 12000 }", "'nine-mens-morris': { turnMs: 90000, showMs: 900 }")
  .replace("'hit-stay': { openMs: 45000, turnMs: 45000, showMs: 10000 }", "'hit-stay': { openMs: 45000, turnMs: 45000, showMs: 800, maxHands: 5 }")
  .replace("'sniper-holdem': { betMs: 45000, snipeMs: 30000, giveMs: 60000, showMs: 12000 }", "'sniper-holdem': { betMs: 45000, snipeMs: 30000, giveMs: 60000, showMs: 700, maxHands: 8 }")
  .replace("'wall-baduk-2': { turnMs: 90000, placeMs: 90000, showMs: 15000 }", "'wall-baduk-2': { turnMs: 90000, placeMs: 90000, showMs: 800 }")
  .replace("'formula-tower': { bidMs: 300000, underMs: 120000, demoMs: 120000, showMs: 12000 }", "'formula-tower': { bidMs: 300000, underMs: 120000, demoMs: 120000, showMs: 700, goal: 3, maxProblems: 6 }")
  .replace("'double-sided-poker': { betMs: 60000, showMs: 8000 }", "'double-sided-poker': { betMs: 60000, showMs: 700, maxHands: 12 }")   // 양면포커도 판 결과 8초를 0.7초로, 60판을 12판으로
  .replace("'split-steal': { talkMs2: 60000, talkMs3: 90000, pickMs: 20000, gapMs: 3000, openMs: 3000,", "'split-steal': { talkMs2: 20000, talkMs3: 20000, pickMs: 20000, gapMs: 700, openMs: 700,")
  .replace("firstShare: 3, trio: 'first' }", "firstShare: 3, trio: 'mine' }");   // 3명판을 기본이 아닌 안('mine')으로: 규칙 안내·자세한 규칙이 설정을 따르는지 본다(ChatGPT G-1214-142945 A)   // 협력과 배신도 12판을 3판으로, 공개를 2.5초로   // 혼자 숫자도 10판을 3판으로, 공개·다시 고르기 결과를 2.5초로   // 평균의 3분의 2는 10판을 3판으로, 공개를 보여 주는 20초를 2.5초로
assert.ok(config.includes('showMs: 800, maxHands: 5 }'), '힛스테이 설정을 줄이지 못했습니다');
assert.ok(config.includes("'split-steal': { talkMs2: 20000,") && config.includes("trio: 'mine' }"), '나눌까 가질까 설정을 줄이지 못했습니다');   // 부활전: 이야기 1분·1분 30초를 20초로, 시작 전·공개 전 3초를 0.7초로
assert.ok(config.includes('connectionWaitMs: 8000,') && config.includes('gapMs: 6000, countMs: 700') && config.includes('awayMs: 2500,') && config.includes('gapMs: 900 }') && config.includes('mainBoards: 3, memoMs: 1200,') && config.includes('rounds: 5, readyMs: 1500,') && config.includes('showMs: 500 }') && config.includes('doubtMs: 1500, maxTurns: 8 }') && config.includes("'wall-baduk-2': { turnMs: 90000, placeMs: 90000, showMs: 800 }") && config.includes('placeMs: 90000, showMs: 800 }') && config.includes('showMs: 500, betweenMs: 800 }') && config.includes('showMs: 700, maxHands: 12 }') && config.includes('turnMs: 90000, showMs: 900 }') && config.includes('showMs: 700, maxHands: 8 }') && config.includes('showMs: 700, goal: 3, maxProblems: 6 }') && config.includes("'double-sided-poker': { betMs: 60000, showMs: 700, maxHands: 12 }"), '설정 파일의 숫자 표기가 바뀌어 시험용 값으로 바꾸지 못했습니다');
// 로컬 시험에서만 설명 시계를 단축한다. 실시간 길이는 presenter.test.js에서 따로 확인한다.
const fastGuide = (await readFile(new URL('../ui/lesson.js', import.meta.url), 'utf8')).replace('const TIME_SCALE = 1;', 'const TIME_SCALE = .025;');
const relay = await startRelay({ port: 0, quiet: true, files: { '/ui/lesson.js': fastGuide, '/config.js': shortMainConfig(config, 2500) } });
const base = `http://127.0.0.1:${relay.port}`;
const launch = () => chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const browser = await launch();
// 시험용 Chromium 158에서 빈 페이지도 한 브라우저의 17번째 AudioContext부터 멈췄다.
// 공용 화면을 포함해 16대를 넘기면 두 브라우저에 나눈다. 소리 기능과 콘솔 오류 검사는 그대로 둔다.
const devices = N + 1 > 16 ? [browser, await launch()] : [browser];
const errors = [];
const watch = (page, tag) => {
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error' && !/ERR_INTERNET_DISCONNECTED|ERR_NETWORK|ERR_FAILED|Failed to fetch|EventSource/.test(m.text())) errors.push(`${tag} console: ${m.text()}`); });
};
if (SHOTS) await mkdir(SHOTS, { recursive: true });
let shotNo = 0;
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++shotNo).padStart(2, '0')}-${name}.png` }); };

// ───── 공용 화면 ─────
const [hostW, hostH] = (process.env.HOST_VP || '1024x768').split('x').map(Number);      // HOST_VP=1366x768 처럼 공용 화면 크기를 바꿔 볼 수 있다
const hostCtx = await browser.newContext({ viewport: { width: hostW, height: hostH } });
const host = await hostCtx.newPage();
watch(host, '공용');
await host.goto(`${base}/host.html?new=1`);
await host.waitForSelector('.code.xl');
const code = (await host.textContent('.code.xl')).trim();
log(`방 ${code} 생성`);
// 대기실의 QR 코드: 이 방의 참가 주소로 만든 그림이 보여야 한다(그림을 찍어 읽는 것은 tests/qr.test.js의 설명 참고)
const joinAddr = await host.getAttribute('.join-qr', 'data-url');
assert.equal(joinAddr, `${base}/play.html?room=${code}`, '대기실 QR 코드는 이 방의 참가 주소여야 한다');
assert.ok(await host.$('.join-qr svg.qr path'), '대기실에 QR 코드 그림이 있어야 한다');
const hostState = () => host.evaluate(() => ({ phase: window.__engine.s.phase, pub: JSON.stringify(window.__engine.pub), game: window.__engine.s.game && window.__engine.s.game.id, players: window.__engine.s.game ? window.__engine.s.game.players : [] }));
const hostClick = async (text) => { await host.click(`button:has-text("${text}")`); };

// ───── 폰 ─────
const phones = [];
for (let i = 0; i < N; i++) {
  const ctx = await devices[i % devices.length].newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  const page = await ctx.newPage();
  watch(page, `폰${i + 1}`);
  await page.goto(joinAddr);                                          // QR 코드를 찍은 것처럼 그 주소로 들어온다
  await page.fill('input[name=name]', NAMES[i]);
  await page.click('button:has-text("참가하기")');
  await page.waitForSelector('text=대기실');
  phones.push({ i, ctx, page, uid: await page.evaluate(() => window.__session.uid) });
}
await host.waitForFunction((n) => document.querySelectorAll('.roster li').length === n, N);
const names = await host.$$eval('.roster .who', (els) => els.map((e) => e.textContent));
assert.equal(new Set(names).size, N, '같은 닉네임은 번호가 붙어 구분되어야 한다');
log(`폰 ${N}대 입장: ${names.join(', ')}`);
await Promise.all(phones.map((p) => p.page.click('[data-act="ready"]')));
await host.waitForFunction((n) => document.querySelectorAll('.roster .tag.ok').length === n, N);
await shot(host, 'host-lobby'); await shot(phones[0].page, 'phone-lobby');

/** 모든 폰이 받은 공개 정보가 공용 화면과 같아질 때까지 기다린다. */
async function settle(what, timeout = 15000) {
  const until = Date.now() + timeout;
  for (;;) {
    const want = (await hostState()).pub;
    const got = await Promise.all(phones.map((p) => p.page.evaluate(() => (window.__session && window.__session.pub ? JSON.stringify(window.__session.pub) : null)).catch(() => null)));
    const bad = got.map((g, i) => (g === want ? null : i + 1)).filter(Boolean);
    if (!bad.length) return;
    assert.ok(Date.now() < until, `${what}: 폰 ${bad.join(', ')}의 화면 정보가 공용 화면과 다릅니다`);
    await sleep(100);
  }
}

// ───── 시작 전 점검 ─────
await host.waitForSelector('.lobby-tip');                                    // 대기실: 게임 전에 소리와 진동을 맞추라는 안내
await hostClick('시작 전 점검');
await hostClick('소리·진동 점검 시작');
await phones[N - 1].page.waitForSelector('button:has-text("경고 울려 보기")');
await phones[0].page.click('button:has-text("경고 울려 보기")');
await phones[0].page.waitForFunction(() => document.body.classList.contains('urgent'), null, { timeout: 1500 });
assert.equal(await phones[1 % N].page.evaluate(() => document.body.classList.contains('urgent')), false, '경고는 누른 폰에서만 울린다');
await shot(phones[0].page, 'phone-check-sense');
for (const p of phones) await p.page.click(p.i % 5 === 4 ? '.sense-answers button:text-is("소리만 됨")' : '.sense-answers button:text-is("소리·진동 다 됨")');
await host.waitForFunction((n) => document.querySelector('.check').textContent.includes(`확인 ${n} / ${n}명`), N);
assert.equal(await host.$$eval('.sense-list li', (els) => els.length), N);
assert.ok((await host.textContent('.check')).includes(`진동 안 옴(✕) ${Math.floor(N / 5)}명`));
log(`소리·진동 점검 통과: ${N}명의 결과가 공용 화면에 모임`);
await shot(host, 'host-check-sense');
await hostClick('번호 보내기');
await phones[N - 1].page.waitForFunction(() => /^\d{3}$/.test((document.querySelector('.code.xl') || {}).textContent || ''));
const seen = await Promise.all(phones.map((p) => p.page.textContent('.code.xl')));
assert.equal(new Set(seen).size, N, '폰마다 다른 번호가 보여야 한다');
assert.ok(!/\d{3}/.test(await host.textContent('.check .panel')), '공개 전에는 공용 화면의 점검 칸에 번호가 없어야 한다');
await hostClick('번호 공개해서 대조');
await host.waitForSelector('.codes li');
const shown = await host.$$eval('.codes li', (els) => els.map((e) => [e.querySelector('.who').textContent, e.querySelector('.code').textContent]));
for (const p of phones) assert.equal(shown.find(([name]) => name === names[p.i])[1], seen[p.i], '공용 화면의 번호가 폰의 번호와 같아야 한다');
log('비밀 채널 점검 통과: 폰마다 다른 번호, 공개 후 대조 일치');
await shot(host, 'host-check-secret'); await shot(phones[0].page, 'phone-check-secret');
await hostClick('순서 점검 시작');
await phones[N - 1].page.waitForSelector('button:has-text("지금 누르기")');
await Promise.all(phones.map((p) => p.page.click('button:has-text("지금 누르기")')));
await host.waitForFunction((n) => document.querySelectorAll('.taps li').length === n, N);
const gaps = await host.$$eval('.taps .note', (els) => els.map((e) => e.textContent));
log(`순서 점검 통과: ${N}명 모두 표시, 마지막 사람 ${gaps[gaps.length - 1]}`);
await shot(host, 'host-check-order'); await shot(phones[0].page, 'phone-check-order');
await hostClick('대기실로');

// ───── 폰에서 한 걸음: 화면의 버튼을 실제로 누른다 ─────
async function uiStep() {
  const s = window.__session;
  if (!s || !s.pub || s.pub.phase !== 'play' || !s.pub.game || s.pub.paused || s.pub.pausing || s.busy || !s.online) return null;
  const g = s.pub.game;
  if (!g.players.includes(s.uid) || !s.priv || s.priv.gid !== g.gid || !s.priv.view) return null;
  const v = g.view, pv = s.priv.view;
  const all = (sel) => [...document.querySelectorAll(sel)];
  const click = (el) => { if (el && !el.disabled) { el.click(); return true; } return false; };
  const byText = (sel, text) => all(sel).find((e) => e.textContent.includes(text) && !e.disabled);
  const any = (list) => list[Math.floor(Math.random() * list.length)];
  if (g.id === 'square-count') {
    if (!v.q) return !pv.passed && click(byText('.btn', '준비 완료')) ? '준비 완료' : null;   // 풀이가 떠 있는 동안: 준비 완료를 누른다
    if (pv.passed || document.querySelector('.panel.bad') || Math.random() < 0.5) return null;
    const { solve } = await import('/games/square-count.logic.js');
    const answer = solve(v.q.grid, v.q.target).length;
    const n = Math.random() < 0.7 ? answer : answer + 1;
    click(byText('.key', '지움'));
    for (const d of String(n)) click(all('.key').find((k) => k.textContent.trim() === d));
    return click(byText('.btn', '제출')) ? `답 ${n}` : null;
  }
  if (g.id === 'heavy13') {
    if (v.phase === 'submit') {
      if (pv.mine) return null;
      click(any(all('.card'))); click(any(all('.chipbtn').filter((c) => !c.disabled)));
      return click(byText('.btn', '내기')) ? '제출' : null;
    }
    if (v.phase !== 'place' || v.cur !== s.uid) return null;
    const hold = byText('.btn', '보류');
    if (hold && Math.random() < 0.25) return click(hold) ? '보류' : null;
    return click(any(all('.panel.hot .btn').filter((e) => e.textContent.includes('놓기') && !e.disabled))) ? '배치' : null;
  }
  if (g.id === 'black-white') {
    if (v.phase === 'choose') return v.chooser === s.uid && click(byText('.btn', Math.random() < 0.5 ? '내가 먼저' : '상대가 먼저')) ? '첫 선 지정' : null;
    const actor = v.phase === 'lead' ? v.lead : v.pids.find((id) => id !== v.lead);
    if (actor !== s.uid || (v.phase !== 'lead' && v.phase !== 'follow')) return null;
    if (!document.querySelector('.bw-pick.sel')) return click(any(all('.bw-pick').filter((e) => !e.disabled))) ? '타일 선택' : null;
    return click(byText('.btn', '내기')) ? '타일 제출' : null;
  }
  if (g.id === 'gyeol-hap') {
    if (v.turn !== s.uid) return null;
    const { findSets } = await import('/games/gyeol-hap.logic.js');
    const left = findSets(v.tiles).map((x) => x.join('-')).filter((k) => !v.found.includes(k));
    if (v.phase === 'turn') return click(byText('.btn', left.length ? '합!' : '결!')) ? (left.length ? '합 선언' : '결 선언') : null;
    if (v.phase !== 'name') return null;
    const target = (left[0] || '1-2-3').split('-').map(Number);
    const tiles = all('button.gh-tile');
    for (const n of target) if (tiles[n - 1] && !tiles[n - 1].classList.contains('sel')) return click(tiles[n - 1]) ? `그림 ${n}` : null;
    return click(byText('.btn', '확정')) ? '세 장 확정' : null;
  }
  if (g.id === 'twelve-janggi') {
    if (v.phase !== 'play' || v.turn !== pv.side) return null;
    const { legalMoves } = await import('/games/twelve-janggi.logic.js');
    const moves = legalMoves(v, pv.side);
    const take = moves.find((m) => m.t === 'move' && v.cells[m.to] && v.cells[m.to].t === 'K');
    const cell = (i) => document.querySelector(`.tj-cell[data-cell="${i}"]`);
    const go = all('.tj-cell[data-go]');
    if (take) {
      if (cell(take.from).hasAttribute('data-sel')) return click(cell(take.to)) ? '왕 잡기' : null;
      return click(cell(take.from)) ? '말 선택' : null;
    }
    if (go.length) return click(any(go)) ? '수 두기' : null;
    const pool = all('.tj-cell[data-ui]').filter((c) => c.querySelector('.tj-piece.mine')).concat(all('.tj-slot[data-ui]'));
    return click(any(pool)) ? '말 선택' : null;
  }
  if (g.id === 'hexagon') {
    // 이미 나온 줄은 화면에 목록으로 남지 않으므로, 방금 나온 답을 볼 때마다 이 폰에 적어 둔다
    const mem = window.__hx && window.__hx.bi === v.bi ? window.__hx : (window.__hx = { bi: v.bi, said: [] });
    if (v.call && v.call.key && !mem.said.includes(v.call.key)) mem.said.push(v.call.key);
    if (v.phase === 'open') return click(document.querySelector('.hx-buzz')) ? '버저' : null;
    if (v.phase !== 'name' || v.turn !== s.uid) return null;
    const { findLines } = await import('/games/hexagon.logic.js');
    const { BOARDS } = await import('/games/hexagon.boards.js');
    const board = BOARDS.find((b) => b.n === v.n);
    const left = findLines(board.nums, board.target).filter((l) => !mem.said.includes(l.join('-')));
    const cell = (i) => document.querySelector(`button.hx-cell[data-cell="${i}"]`);
    for (const i of left[0] || [0, 1, 2]) if (cell(i) && !cell(i).classList.contains('sel')) return click(cell(i)) ? '칸 선택' : null;
    return click(byText('.btn', '확정')) ? '세 칸 확정' : null;
  }
  if (g.id === 'black-white-2') {
    if (v.phase === 'choose') return v.chooser === s.uid && click(byText('.btn', Math.random() < 0.5 ? '내가 먼저' : '상대가 먼저')) ? '첫 선 지정' : null;
    const actor = v.phase === 'lead' ? v.lead : v.pids.find((id) => id !== v.lead);
    if (actor !== s.uid || (v.phase !== 'lead' && v.phase !== 'follow')) return null;
    const share = Math.ceil((pv.left / Math.max(1, v.rounds - v.round + 1)) * 2);        // 남은 회 수로 나눈 몫의 두 배까지
    const n = Math.min(pv.left, Math.floor(Math.random() * (share + 1)));
    click(byText('.key', '지움'));
    for (const d of String(n)) click(all('.key').find((k) => k.textContent.trim() === d));
    return click(byText('.sq-entry .btn', '내기')) ? '수 제출' : null;
  }
  if (g.id === 'formula-signal') {
    const KEY = { '-': '−', '*': '×', '/': '÷' };
    const type = (text) => { click(byText('.fs-keys .key', '지움')); for (const ch of text) click(all('.fs-keys .key').find((k) => k.textContent.trim() === (KEY[ch] || ch))); };
    const first = v.pids[0] === s.uid;
    if (v.phase === 'secret') {
      if (pv.secret) return null;
      type(first ? '12+3=10+5' : '18/3=24/4');
      return click(byText('.btn', '이 식으로 잠그기')) ? '비밀식 잠금' : null;
    }
    if (v.phase !== 'guess' || pv.guess) return null;
    // 첫째 사람은 2차례에 맞히고 둘째 사람은 계속 틀린다(같은 차례에 둘 다 맞히면 새 식으로 다시 하게 된다)
    type(first ? (v.round === 1 ? '111111111' : '18/3=24/4') : '12+3=10+6');
    return click(byText('.btn', '이 추측 내기')) ? '추측 제출' : null;
  }
  if (g.id === 'two-thirds') {
    // 숫자판으로 0~100을 적고 "이 숫자로 확정"을 누른다(지난 판 목표 근처). 이미 냈으면 할 일이 없다. 절반쯤은 이번 걸음에 망설인다
    if (v.phase !== 'pick' || pv.quit || pv.mine !== null || Math.random() < 0.5) return null;
    const t = v.last && v.last.n ? (2 * v.last.sum) / (3 * v.last.n) : 33;
    const n = Math.max(0, Math.min(100, Math.round(t * (0.6 + Math.random() * 0.5))));
    click(byText('.key', '지움'));
    for (const d of String(n)) click(all('.key').find((k) => k.textContent.trim() === d));
    return click(byText('.btn', '이 숫자로 확정')) ? `숫자 ${n}` : null;
  }
  if (g.id === 'trust-pairs') {
    // 협력이나 배신 버튼을 누른 뒤 "협력으로 확정"(또는 "배신으로 확정")을 누른다. 쉬는 판이면 할 것이 없다. 절반쯤은 이번 걸음에 망설인다.
    if (v.phase !== 'pick' || pv.quit || pv.resting || !pv.pair || pv.mine || Math.random() < 0.5) return null;
    const c = Math.random() < 0.6 ? 'C' : 'D';
    const word = c === 'C' ? '협력' : '배신';
    if (!click(all('.tp-choice').find((b) => b.textContent.trim() === word))) return null;
    return click(all('.tp-confirm').find((b) => b.textContent.includes(`${word}으로 확정`))) ? word : null;
  }
  if (['price-market', 'doubt-bet', 'bluff-relay'].includes(g.id)) {
    // 폰에서 가능한 선택만 눌러 각 단계의 전송 버튼이 활성화되는지 본다.
    const root = { 'price-market': '.pm-phone', 'doubt-bet': '.db-phone', 'bluff-relay': '.bfr-phone' }[g.id];
    const keys = { pick: ['market', 'price'], declare: ['claim'], bet: ['yes', 'stake'],
      send: ['slot', 'to', 'claim'], relay: ['to', 'claim'], judge: [], final: [] }[v.phase];
    if (!keys || pv.quit) return null;
    for (const k of keys) {
      const choices = all(root + ' [data-ui]:enabled').filter((el) => JSON.parse(el.dataset.ui).k === k);
      if (!choices.length) return null;
      if (!choices.some((el) => el.getAttribute('aria-pressed') === 'true')) click(choices[0]);
    }
    const submit = all(root + ' [data-send]:enabled').find((el) => JSON.parse(el.dataset.send).t !== 'peek');
    return click(submit) ? v.phase : null;
  }
  if (g.id === 'split-steal') {
    // 부활전: 이야기 중에는 "다 얘기했어요", 고르기에서는 나눠 갖기·나만 갖기 버튼을 누른 뒤 "…로 확정". 절반쯤은 이번 걸음에 망설인다.
    if (Math.random() < 0.5) return null;
    if (v.phase === 'talk' && !pv.talked) return !window.__ssTalkHold && click(byText('.btn', '다 얘기했어요')) ? '다 얘기했어요' : null;   // __ssTalkHold: 게임 설명을 열어 보는 동안 이야기를 끝내지 않게
    if (v.phase !== 'pick' || pv.mine || window.__ssHold) return null;        // __ssHold: 시험이 "한 명만 확정한 상태"를 보려고 잠시 붙잡아 둔 폰
    const word = Math.random() < 0.6 ? '나눠 갖기' : '나만 갖기';
    if (!click(all('.ss-choice').find((b) => b.textContent.trim() === word))) return null;
    return click(all('.ss-confirm').find((b) => b.textContent.includes(`${word}로 확정`))) ? word : null;
  }
  if (g.id === 'lone-number') {
    // 숫자판 칸을 누르고 "N 확정 · 혼자면 +점"을 누른다. 다시 고르기에서 범위가 20을 넘으면 숫자 키로 적는다. 절반쯤은 이번 걸음에 망설인다.
    // 정규 판에서는 일부러 1~8만 골라 겹침과 동점이 잘 나게 한다(다시 고르기까지 화면으로 지나가 보려고).
    const picking = v.phase === 'pick' || (v.phase === 'playoff' && pv.po && pv.po.need);
    if (!picking || pv.quit || pv.mine !== null || Math.random() < 0.5) return null;
    const hi = v.phase === 'pick' ? v.N : pv.po.hi;
    const n = 1 + Math.floor(Math.random() * (v.phase === 'pick' ? Math.min(8, hi) : hi));
    if (hi <= 20) { if (!click(all('.ln-cell').find((c) => c.querySelector('b').textContent.trim() === String(n)))) return null; }
    else { click(byText('.key', '지움')); for (const d of String(n)) click(all('.key').find((k) => k.textContent.trim() === d)); }
    return click(all('.ln-entry .btn').find((b) => b.textContent.includes(`${n} 확정`))) ? (v.phase === 'pick' ? `숫자 ${n}` : `다시 고르기 ${n}`) : null;
  }
  if (g.id === 'time-auction') {
    // 누르고 있는 버튼: 손가락을 대는 것(pointerdown)과 떼는 것(pointerup)을 화면에 그대로 보낸다
    const btn = document.querySelector('.ta-hold');
    if (!btn || btn.disabled) return null;
    const mem = window.__ta && window.__ta.round === v.round ? window.__ta : (window.__ta = { round: v.round, join: Math.random() < 0.75, down: false });
    if (v.phase === 'ready' && !pv.holding && !mem.down && mem.join) {
      mem.down = true;
      btn.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 7 }));
      return '버튼 누름';
    }
    if (v.phase === 'run' && pv.holding && Math.random() < 0.2) {
      window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 7 }));
      return '손 뗌';
    }
    return null;
  }
  if (g.id === 'russian-roulette') {
    // 내 차례: 행동을 고르고, 두 칸(과 적립할 크레딧)을 고른 뒤, 맨 아래 실행 버튼을 누른다
    if (v.phase !== 'turn' || v.cur !== s.uid) return null;
    const go = document.querySelector('.btn.primary.wide[data-send]');
    if (go && !go.disabled) return click(go) ? '행동 실행' : null;
    if (!document.querySelector('.rr-act.sel')) return click(any(all('.rr-act').filter((e) => !e.disabled))) ? '행동 선택' : null;
    for (const group of all('.rr-pairs')) {
      if (!group.querySelector('.sel')) return click(any([...group.querySelectorAll('.btn')].filter((e) => !e.disabled))) ? '칸·크레딧 선택' : null;
    }
    return null;
  }
  if (g.id === 'piggy-bank') {
    // 컵 안은 볼 수 없으므로, 차례마다 "넣었다"고 알려진 것을 이 폰에 더해 둔다(사람이 외우는 것을 흉내 낸다). 리셋되면 지운다. 새로고침하면 잊는다
    const mem = window.__pb && window.__pb.gid === g.gid && window.__pb.resets === v.resets ? window.__pb : (window.__pb = { gid: g.gid, resets: v.resets, cups: {}, seen: 0, plan: null });
    if (v.ann && mem.seen !== v.no) { mem.seen = v.no; const c = mem.cups[v.ann.cup] || (mem.cups[v.ann.cup] = { b: 1, w: 1 }); c.b += v.ann.b; c.w += v.ann.w; }
    const held = (cup) => mem.cups[cup] || { b: 1, w: 1 };
    const k = v.color === 'B' ? 'b' : 'w';
    const plan = (key, make) => (mem.plan && mem.plan.key === key ? mem.plan : (mem.plan = { key, ...make() }));
    if (v.phase === 'put' && v.cur === s.uid) {
      const go = document.querySelector('.btn.primary.wide[data-send]');
      if (go && !go.disabled) return click(go) ? '컵 보내기' : null;
      const p = plan(`p${v.no}:${v.resets}`, () => { const total = 1 + Math.floor(Math.random() * 5); const b = Math.floor(Math.random() * (total + 1)); return { b, w: total - b, to: any(v.players.filter((q) => q.id !== s.uid)).name }; });
      const rows = all('.pb-pick');
      const pick = (row, text) => { const btn = [...row.querySelectorAll('.btn')].find((e) => e.textContent.trim() === text); return btn && !btn.classList.contains('sel') ? click(btn) : false; };
      if (pick(rows[0], String(p.b)) || pick(rows[1], String(p.w)) || pick(rows[2], p.to)) return '동전·받을 사람 선택';
      return null;
    }
    if (v.phase === 'answer' && v.ann.to === s.uid) {
      // 여덟 차례 모두 정답이면 의심 화면을 한 번도 시험하지 못한다. 첫 답은 꼭 하나 많게 낸다.
      const p = plan(`a${v.no}`, () => ({ n: held(v.ann.cup)[k] + (v.no === 1 || Math.random() < 0.4 ? 1 : 0) }));
      click(byText('.key', '지움'));
      for (const d of String(p.n)) click(all('.key').find((e) => e.textContent.trim() === d));
      return click(byText('.sq-entry .btn', '답하기')) ? '답하기' : null;
    }
    if (v.phase === 'doubt' && v.ann.to !== s.uid) return held(v.ann.cup)[k] !== v.ans.n && click(document.querySelector('.pb-doubt')) ? '의심' : null;
    if (v.phase === 'guess' && v.rs.cand === s.uid) {
      const rows = all('.pb-guess');
      for (let i = 0; i < v.rs.cups.length; i++) {
        const want = held(v.rs.cups[i]);
        const spans = [...rows[i].querySelectorAll('span')];
        for (const [j, n] of [[0, want.b], [1, want.w]]) {
          if (Number(spans[j].querySelector('output').textContent) < n) return click([...spans[j].querySelectorAll('.btn')].find((e) => e.textContent.trim() === '+')) ? '리셋 도전 개수' : null;
        }
      }
      return click(byText('.btn', '이대로 맞히기')) ? '리셋 도전' : null;
    }
    // 차례가 아닐 때: 리셋을 두 번 볼 때까지 가끔 리셋표를 낸다(두 번 눌러야 나간다)
    const armed = document.querySelector('.pb-ticket.armed .btn.danger');
    if (armed) return click(armed) ? '리셋표 내기' : null;
    if (v.phase === 'put' && v.resets < 2 && !pv.ticket && (v.no === 2 || Math.random() < 0.2)) return click(document.querySelector('.pb-ticket .btn')) ? '리셋표 꺼내기' : null;
    return null;
  }
  if (g.id === 'wall-baduk' || g.id === 'wall-baduk-2') {
    // 내 차례: 빈칸을 골라 말을 놓는다(벽바둑 II는 놓을 말의 종류도 고른다). 옮길 때는 말을 고르고, 밝게 표시된 칸으로 한두 걸음 간 뒤(가끔은 제자리에서), 벽을 세울 쪽을 고르고 맨 아래 버튼을 누른다
    if (v.cur !== s.uid) return null;
    const go = document.querySelector('.btn.primary.wide[data-send]');
    if (go && !go.disabled) return click(go) ? (v.phase === 'place' ? '말 놓기' : '수 두기') : null;
    if (v.phase === 'place' && document.querySelector('.w2-kinds') && !document.querySelector('.w2-kinds .btn.sel')) return click(any(all('.w2-kinds .btn'))) ? '말 종류 선택' : null;
    if (v.phase === 'place') return click(any(all('.wb-cell[data-ui]'))) ? '빈칸 선택' : null;
    if (v.phase !== 'move') return null;
    const steps = all('.wb-cell[data-go]');
    const walked = !!byText('.wb-acts .btn', '한 걸음 취소');
    const mine = all('.wb-cell[data-ui]').filter((c) => c.querySelector('.wb-p.mine:not(.sel)'));
    if (!document.querySelector('.wb-p.sel')) {
      const ticket = byText('.wb-acts .btn', '철거권 쓰기');
      if (ticket && Math.random() < 0.12) return click(ticket) ? '철거권 켜기' : null;
      return click(any(mine)) ? '말 선택' : null;
    }
    if (!walked) {
      const open = all('.wb-dirs .btn').filter((e) => !e.disabled);
      if (open.length && (!steps.length || Math.random() < 0.2)) return click(any(open)) ? '제자리 벽' : null;   // 옮기지 않고 벽만 세운다
      return steps.length ? (click(any(steps)) ? '걸음' : null) : (click(any(mine)) ? '말 선택' : null);         // 갈 곳도 세울 변도 없는 말이면 다른 말을 고른다
    }
    if (steps.length && Math.random() < 0.35) return click(any(steps)) ? '걸음' : null;
    if (!document.querySelector('.wb-dirs .btn.warn')) return click(any(all('.wb-dirs .btn').filter((e) => !e.disabled))) ? '벽 방향' : null;
    return null;
  }
  if (g.id === 'gradation') {
    // 배치: 규칙에 맞는 숫자 일곱 개를 작은 것부터 숫자판으로 누르고 정한다. 내 차례에는 남은 통 하나를 누르고 맨 아래 버튼으로 낸다
    if (!pv || !pv.playing) return null;
    const go = document.querySelector('.btn.primary.wide[data-send]');
    if (v.phase === 'place') {
      if (pv.nums) return null;
      if (go && !go.disabled) return click(go) ? '배치 정하기' : null;
      const make = () => {
        for (let k = 0; k < 40; k++) {
          const nums = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9].sort(() => Math.random() - 0.5).slice(0, 7).sort((a, b) => a - b);
          if (nums.reduce((a, b) => a + b, 0) <= 30) return nums;
        }
        return [0, 0, 1, 3, 6, 9, 9];
      };
      const key = `${g.gid}:${v.matchNo}`;
      const mem = window.__gr && window.__gr.key === key ? window.__gr : (window.__gr = { key, nums: make() });   // 새로고침하면 고르던 숫자가 지워지므로 새로 정해서 처음부터 누른다
      const have = all('.gr-mine .gr-cup:not(.blank)').map((e) => e.textContent.trim());
      if (have.some((t, i) => t !== String(mem.nums[i]))) return click(byText('.keypad .key', '지움')) ? '숫자 지움' : null;
      return click(all('.keypad .key').find((e) => e.textContent.trim() === String(mem.nums[have.length]))) ? '숫자' : null;
    }
    if (v.cur !== s.uid) return null;
    if (go && !go.disabled) return click(go) ? '통 내기' : null;
    return click(any(all('.gr-mine button.gr-cup'))) ? '통 선택' : null;
  }
  if (g.id === 'indian-poker') {
    // 내 차례: 맞춰서 공개, 더 걸기(가끔 +나 최대를 눌러 개수를 바꾼다), 포기 가운데 하나를 누른다. 처음 세 판은 최대를 누르지 않아 판이 이어지게 한다
    if (v.phase !== 'bet' || v.cur !== s.uid) return null;
    const call = byText('.ip-ctl .btn', '맞춰서 공개');
    const raise = document.querySelector('.ip-ctl .btn.primary.wide[data-send]');
    const r = Math.random();
    if (call && r < 0.5) return click(call) ? '맞춰서 공개' : null;
    if (raise && r < (call ? 0.6 : 0.25)) return click(byText('.ip-raise .btn', v.hand >= 4 && Math.random() < 0.4 ? '최대' : '+')) ? '개수 바꾸기' : null;
    if (raise && r < 0.9) return click(raise) ? '더 걸기' : null;
    return click(byText('.ip-ctl .btn', '포기')) ? '포기' : null;
  }
  if (g.id === 'double-sided-poker') {
    // 내 차례: 면을 아직 안 정했으면 앞·뒤 가운데 하나를 누르고(선언할 수 있으면 가끔 양면), 맞춰서 공개·더 걸기·포기 가운데 하나를 누른다. 양면 선언을 받으면 대개 공개한다
    if ((v.phase !== 'bet' && v.phase !== 'answer') || v.cur !== s.uid) return null;
    if (v.phase === 'answer') return click(byText('.ip-ctl .btn', Math.random() < 0.85 ? '공개' : '포기')) ? '양면 선언에 답하기' : null;
    const dbl = document.querySelector('.ip-ctl .dp-dbl:not(:disabled)');
    if (dbl && Math.random() < 0.45) return click(dbl) ? '양면 선언' : null;
    const sides = all('.dp-choose .btn');
    if (sides.length && !document.querySelector('.dp-choose .btn.on')) return click(any(sides)) ? '면 고르기' : null;
    const call = document.querySelector('.ip-ctl .dp-call:not(:disabled)');
    const raise = document.querySelector('.ip-ctl .dp-raise:not(:disabled)');
    const r = Math.random();
    if (call && r < 0.5) return click(call) ? '맞춰서 공개' : null;
    if (raise && r < (call ? 0.6 : 0.25)) return click(byText('.ip-raise .btn', v.hand >= 4 && Math.random() < 0.4 ? '최대' : '+')) ? '개수 바꾸기' : null;
    if (raise && r < 0.9) return click(raise) ? '더 걸기' : null;
    return click(byText('.ip-ctl .btn', '포기')) ? '포기' : null;
  }
  if (g.id === 'monorail') {
    // 내 차례: 가상 참가자의 판단(core/bots.js)으로 놓을 타일을 정한 뒤, 화면에서 모양을 고르고 칸을 한 장씩 눌러 깔고 "놓기"를 누른다.
    // 가상 참가자가 불가능을 선언하겠다고 하면 "불가능 선언…"과 확인 버튼을 누른다. 증명할 차례면 고리 찾기로 찾은 답을 깔고 판정을 받는다(못 찾으면 그냥 받는다)
    const me = v.pids.indexOf(s.uid);
    if (me < 0) return null;
    const lay = async (tiles, tag) => {
      const laid = new Set(all('.mr-c.new').map((e) => `${e.dataset.x},${e.dataset.y}`));
      const next = tiles.find(([x, y]) => !laid.has(`${x},${y}`));
      if (!next) return null;
      const [x, y, sh] = next;
      click(document.querySelector(`.mr-shapes .btn[data-shape="${sh}"]`));
      return click(document.querySelector(`.mr-c[data-x="${x}"][data-y="${y}"]`)) ? tag : null;
    };
    if (v.phase === 'prove') {
      if (v.claim.prover !== me) return null;
      const yes = document.querySelector('.mr-prove');
      if (yes) return click(yes) ? '판정 받기' : null;
      const mr = await import('/games/monorail.logic.js');
      const k = `${g.gid}:${v.n}:p`;
      if (!window.__mr || window.__mr.key !== k) window.__mr = { key: k, tiles: mr.solve(v.tiles, v.left, { budget: 30000 }) || [] };
      return (await lay(window.__mr.tiles, '증명 타일 깔기')) || (click(document.querySelector('.mr-go')) ? '다 깔았음' : null);
    }
    if (v.phase !== 'play' || v.cur !== me) return null;
    const claim = document.querySelector('.mr-claim');
    if (claim) return click(claim) ? '불가능 선언' : null;
    const k = `${g.gid}:${v.n}`;
    if (!window.__mr || window.__mr.key !== k) {                         // 새로고침하면 깔던 것이 지워지므로 새로 정한다
      const [{ BOTS }, { makeRng }] = await Promise.all([import('/core/bots.js'), import('/core/rng.js')]);
      let a = null;
      for (let i = 0; !a && i < 20; i++) a = BOTS.monorail(v, pv, s.uid, makeRng(Math.floor(Math.random() * 1e9)), Date.now());
      window.__mr = { key: k, a };
    }
    const a = window.__mr.a;
    if (!a) return null;
    if (a.t === 'impossible') return click(document.querySelector('.mr-ask-btn')) ? '불가능 선언 열기' : null;
    const laid = await lay(a.tiles, '타일 깔기');
    if (laid) return laid;
    return click(document.querySelector('.mr-go')) ? '놓기' : null;
  }
  if (g.id === 'point-omok') {
    // 고르는 차례: 가상 참가자의 판단(core/bots.js)으로 세 점을 정해 판의 점을 하나씩 누르고 "고르기"를 누른다.
    // 걸 차례: 가상 참가자가 정한 금액이 될 때까지 점마다 +를 누른 뒤 "이대로 걸기"를 누른다
    const me = v.pids.indexOf(s.uid);
    if (me < 0) return null;
    if (v.phase === 'pick' && v.picker !== me) return null;
    if (v.phase === 'bid' && pv.bid) return null;
    if (v.phase !== 'pick' && v.phase !== 'bid') return null;
    const key = `${g.gid}:${v.seq}`;
    if (!window.__po || window.__po.key !== key) {                       // 새로고침하면 누르던 것이 지워지므로 새로 정한다
      const [{ BOTS }, { makeRng }] = await Promise.all([import('/core/bots.js'), import('/core/rng.js')]);
      let a = null;
      for (let i = 0; !a && i < 30; i++) a = BOTS['point-omok'](v, pv, s.uid, makeRng(Math.floor(Math.random() * 1e9)), Date.now());
      window.__po = { key, a };
    }
    const a = window.__po.a;
    if (!a) return null;
    if (v.phase === 'pick') {
      const go = document.querySelector('.po-go');
      if (go && !go.disabled) return click(go) ? '세 점 고르기' : null;
      const { pointName } = await import('/games/point-omok.logic.js');
      const want = a.cells.map(pointName);
      const sel = all('.po-p.sel').map((e) => e.dataset.pt);
      const extra = sel.find((n) => !want.includes(n));
      if (extra) return click(document.querySelector(`.po-p.sel[data-pt="${extra}"]`)) ? '점 빼기' : null;
      const next = want.find((n) => !sel.includes(n));
      return next && click(document.querySelector(`button.po-p[data-pt="${next}"]`)) ? '점 누르기' : null;
    }
    const rows = all('.po-bid');
    if (rows.length !== 3) return null;
    const cur = rows.map((r) => Number(r.querySelector('.po-amt').textContent));
    const i = [0, 1, 2].find((k) => cur[k] !== a.amounts[k]);
    if (i === undefined) return click(document.querySelector('.po-send')) ? '이대로 걸기' : null;
    return click(rows[i].querySelector(cur[i] < a.amounts[i] ? '.po-plus' : '.po-minus')) ? '금액 바꾸기' : null;
  }
  if (g.id === 'card-janggi') {
    // 순서 짜기: 남은 카드를 아무거나 하나씩 눌러 채우고 잠근다.
    // 둘 차례(또는 시간을 넘긴 상대 대신 고를 차례): 가상 참가자의 판단(core/bots.js)으로 수를 정해 말과 갈 칸을 누르고 맨 아래 버튼을 누른다
    const me = v.pids.indexOf(s.uid);
    if (me < 0) return null;
    if (v.phase === 'arrange') {
      if (!v.arranging.includes(me) || pv.order) return null;
      const lock = document.querySelector('.cj-lock');
      if (lock && !lock.disabled) return click(lock) ? '순서 잠그기' : null;
      return click(any(all('.cj-pickcard:not(:disabled)'))) ? '카드 고르기' : null;
    }
    const mover = v.turn;
    if (!((v.phase === 'play' && mover === me) || (v.phase === 'assist' && mover === 1 - me))) return null;
    const go = document.querySelector('.cj-go');
    if (go && !go.disabled) return click(go) ? (v.phase === 'assist' ? '대신 옮기기' : '두기') : null;
    const key = `${g.gid}:${v.seq}`;
    if (!window.__cj || window.__cj.key !== key) {                       // 새로고침하면 고르던 것이 지워지므로 새로 정한다
      const [{ BOTS }, { makeRng }] = await Promise.all([import('/core/bots.js'), import('/core/rng.js')]);
      let a = null;
      for (let i = 0; !a && i < 30; i++) a = BOTS['card-janggi'](v, pv, s.uid, makeRng(Math.floor(Math.random() * 1e9)), Date.now());
      window.__cj = { key, a };
    }
    const a = window.__cj.a;
    if (!a) return null;
    const sel = document.querySelector('.cj-c.sel');
    if (!sel || sel.dataset.cell !== a.from) return click(document.querySelector(`.cj-c[data-cell="${a.from}"]`)) ? '말 고르기' : null;
    return click(document.querySelector(`.cj-c[data-cell="${a.to}"]`)) ? '갈 칸 고르기' : null;
  }
  if (g.id === 'color-link') {
    // 내 차례: 가상 참가자의 판단(core/bots.js)으로 놓을 표식을 정해 글자를 고르고 빈칸을 누른 뒤 "놓기"를 누른다. 불가능을 선언하겠다고 하면 "불가능 선언…"과 확인을 누른다.
    // 증명할 차례: 길 찾기로 찾은 길을 글자마다 표식에서부터 한 칸씩 눌러 그리고 "다 그렸습니다"와 "판정 받기"를 누른다(못 찾으면 그냥 받는다).
    // 진 사람: 먼저/나중을 아무거나 누른다
    const me = v.pids.indexOf(s.uid);
    if (me < 0) return null;
    if (v.phase === 'choose') {
      if (v.chooser !== me) return null;
      return click(any(all('.cl-first, .cl-second'))) ? '먼저/나중 고르기' : null;
    }
    if (v.phase === 'prove') {
      if (v.claim.prover !== me) return null;
      const yes = document.querySelector('.cl-prove');
      if (yes) return click(yes) ? '판정 받기' : null;
      const key = `${g.gid}:${v.seq}`;
      if (!window.__cl || window.__cl.key !== key) {                     // 새로고침하면 그리던 것이 지워지므로 처음부터 다시 그린다
        const cl = await import('/games/color-link.logic.js');
        const r = cl.solve(v.board, { budget: 120000 });
        window.__cl = { key, steps: r.paths ? Object.entries(r.paths).flatMap(([l, p]) => p.slice(1).map((c) => [l, cl.cellName(c)])) : [], at: 0 };
      }
      const w = window.__cl;
      if (w.at >= w.steps.length) return click(document.querySelector('.cl-done')) ? '다 그렸음' : null;
      const [l, cell] = w.steps[w.at];
      const chip = document.querySelector(`.cl-pick .btn[data-l="${l}"]`);
      if (chip && !chip.classList.contains('on')) return click(chip) ? '그릴 글자 고르기' : null;
      const b = document.querySelector(`.cl-c.go[data-cell="${cell}"]`);
      if (!b) { w.at = w.steps.length; return null; }                     // 그릴 수 없는 칸이면(화면이 바뀜) 그린 데까지로 판정을 받는다
      w.at++;
      return click(b) ? '길 한 칸 그리기' : null;
    }
    if (v.phase !== 'play' || v.turn !== me) return null;
    const claim = document.querySelector('.cl-claim');
    if (claim) return click(claim) ? '불가능 선언' : null;
    const key = `${g.gid}:${v.seq}`;
    if (!window.__cl || window.__cl.key !== key) {
      const [{ BOTS }, { makeRng }] = await Promise.all([import('/core/bots.js'), import('/core/rng.js')]);
      let a = null;
      for (let i = 0; !a && i < 30; i++) a = BOTS['color-link'](v, pv, s.uid, makeRng(Math.floor(Math.random() * 1e9)), Date.now());
      window.__cl = { key, a };
    }
    const a = window.__cl.a;
    if (!a) return null;
    if (a.t === 'impossible') return click(document.querySelector('.cl-ask-btn')) ? '불가능 선언 열기' : null;
    const pend = new Set(all('.cl-c.pend').map((e) => e.dataset.cell));
    const next = a.tokens.find(([cell]) => !pend.has(cell));
    if (!next) return click(document.querySelector('.cl-go')) ? '놓기' : null;
    const chip = document.querySelector(`.cl-pick .btn[data-l="${next[1]}"]`);
    if (chip && !chip.classList.contains('on')) return click(chip) ? '글자 고르기' : null;
    return click(document.querySelector(`button.cl-c[data-cell="${next[0]}"]`)) ? '빈칸에 깔기' : null;
  }
  if (g.id === 'nine-mens-morris') {
    // 내 차례: 놓을 점(옮길 말과 갈 점)을 누르고, 밀이 되면 뗄 상대 말을 누른 뒤 맨 아래 버튼으로 둔다. 밀이 되는 수가 있으면 대개 그 수를 고른다
    if (v.phase !== 'play' || v.pids[v.cur] !== s.uid) return null;
    const go = document.querySelector('.nm-acts .btn.primary.wide');
    if (go && !go.disabled) return click(go) ? '두기' : null;
    const can = all('.nm-pt.can:not(.out)');
    if (can.length) return click(any(can)) ? '뗄 말 선택' : null;
    const nm = await import('/games/nine-mens-morris.logic.js');
    const key = `${g.gid}:${v.seq}:${v.ply}`;
    if (!window.__nm || window.__nm.key !== key) {                       // 새로고침하면 고르던 것이 지워지므로 새로 정한다
      const moves = nm.legalMoves(v, v.cur);
      const mills = moves.filter((m) => nm.millsAfter(v.board, v.cur, m.from, m.to).length);
      window.__nm = { key, move: mills.length && Math.random() < 0.85 ? any(mills) : any(moves) };
    }
    const m = window.__nm.move;
    const pt = (i) => document.querySelector(`.nm-pt[aria-label="${nm.POINTS[i]}"]`);
    if (m.from !== null && !document.querySelector('.nm-pt.sel, .nm-pt.leaving')) return click(pt(m.from)) ? '말 선택' : null;
    return click(pt(m.to)) ? '점 선택' : null;
  }
  if (g.id === 'hit-stay') {
    // 공개할 카드: 세 장 가운데 하나를 누르고 "공개하기"를 누른다. 베팅 차례에는 넘기기·맞추기를 주로 누르고 가끔 개수를 바꿔 더 걸거나 포기한다. 카드 받기에서는 합이 한계보다 작으면 받고 아니면 멈춘다
    if (!pv.cards) return null;
    if (v.phase === 'open') {
      if (pv.pick !== null) return null;
      const go = document.querySelector('.hs-open .btn.primary.wide[data-send]');
      if (go && !go.disabled) return click(go) ? '카드 공개' : null;
      return click(any(all('.hs-pick'))) ? '공개할 카드 선택' : null;
    }
    if (v.cur !== s.uid) return null;
    if (v.phase === 'bet') {
      const pass = byText('.ip-ctl .btn', '걸지 않고 넘기기') || byText('.ip-ctl .btn', '맞추기');
      const raise = document.querySelector('.ip-ctl .btn.primary.wide[data-send]');
      const r = Math.random();
      if (pass && r < 0.6) return click(pass) ? '넘기기·맞추기' : null;
      if (raise && r < 0.7) return click(byText('.ip-raise .btn', '+')) ? '개수 바꾸기' : null;
      if (raise && r < 0.92) return click(raise) ? '더 걸기' : null;
      return click(byText('.ip-ctl .btn', '포기')) ? '포기' : null;
    }
    if (v.phase === 'hit') return click(byText('.ip-ctl .btn', pv.sum < v.limit ? '한 장 더 받기' : '멈추기')) ? (pv.sum < v.limit ? '한 장 더' : '멈추기') : null;
    return null;
  }
  if (g.id === 'sniper-holdem') {
    // 내 차례: 베팅은 맞추기, 걸기(가끔 +5나 최대를 눌러 개수를 바꾼다), 포기 가운데 하나. 저격은 족보와 숫자를 골라 저격하거나 지나간다. 남는 칩은 +, +5, 모두를 눌러 다 나눈 뒤 보낸다
    if (v.cur !== s.uid) return null;
    if (v.phase === 'bet') {
      const call = byText('.sh-ctl .btn', '맞추기 (');
      const raise = document.querySelector('.sh-ctl .btn.primary.wide[data-send]');
      const r = Math.random();
      if (call && r < 0.55) return click(call) ? '맞추기' : null;
      if (raise && r < (call ? 0.65 : 0.3)) return click(byText('.sh-raise .btn', v.hand >= 3 && Math.random() < 0.5 ? '최대' : '+5')) ? '개수 바꾸기' : null;
      if (raise && r < 0.92) return click(raise) ? '걸기' : null;
      return click(byText('.sh-ctl .btn', '포기')) ? '포기' : null;
    }
    if (v.phase === 'snipe') {
      const go = document.querySelector('.sh-go .btn.primary');
      if (go && !go.disabled) return click(go) ? '저격' : null;
      if (Math.random() < 0.5) return click(byText('.sh-go .btn', '지나가기')) ? '지나가기' : null;
      if (!document.querySelector('.sh-ranks .btn.sel')) return click(any(all('.sh-ranks .btn'))) ? '족보 선택' : null;
      return click(any(all('.sh-nums .btn:not(:disabled)'))) ? '숫자 선택' : null;
    }
    if (v.phase === 'give') {
      const go = document.querySelector('.sh-give .btn.primary.wide');
      if (go && !go.disabled) return click(go) ? '나눠 주기' : null;
      return click(any(all('.sh-give-row .btn:not(:disabled)').filter((e) => e.textContent.trim() !== '−'))) ? '줄 칩 고르기' : null;
    }
    return null;
  }
  if (g.id === 'formula-tower') {
    // 부르기: 두 번 안쪽의 수순을 찾아 그 횟수를 누르고 부른다(못 찾으면 1~3 가운데 아무거나). 낮춰 부르기: 더 짧은 수순이 있으면 부르고 없으면 안 부름.
    // 보여 주기: 찾아 둔 수순대로 블록 → (뒤집기) → 받침 → 두기를 누른다. 수순이 없으면 아무 수나 두고, 가끔 그만둔다
    const ft = await import('/games/formula-tower.logic.js');
    const find = (towers, n) => { const go = (t, left) => { if (!left) return ft.hitOf(t, v.target) >= 0 ? [] : null; for (const m of ft.allMoves(t)) { const r = go(ft.moved(t, m), left - 1); if (r) return [m, ...r]; } return null; }; return go(towers, n); };
    if (v.phase === 'bid' || v.phase === 'under') {
      if (!v.askers.includes(s.uid) || v.bids.some((b) => b.by === s.uid) || v.passed.includes(s.uid) || Math.random() < 0.4) return null;
      const send = document.querySelector('.ft-go .btn.primary[data-send]');
      if (send) return click(send) ? '부르기' : null;
      const low = v.bids.length ? v.bids[v.bids.length - 1].n : 99;
      const n = [1, 2].find((k) => find(v.towers, k)) || 0;
      if (v.phase === 'under' && !(n && n < low)) return click(byText('.ft-go .btn', '안 부름')) ? '안 부름' : null;
      const pick = n || 1 + Math.floor(Math.random() * 3);
      return click(all('.ft-nums .btn').find((e) => e.textContent.trim() === String(pick))) ? '횟수 선택' : null;
    }
    if (v.phase !== 'demo' || v.demo.by !== s.uid) return null;
    const go = document.querySelector('.ft-ctl .btn.primary.wide[data-send]');
    if (go) return click(go) ? '두기' : null;
    const key = `${g.gid}:${v.no}:${v.demo.moves.length}`;
    if (!window.__ft || window.__ft.key !== key) {                       // 새로고침하면 고르던 것이 지워지므로 새로 정한다
      const left = v.demo.n - v.demo.moves.length;
      const path = left <= 2 ? find(v.towers, left) : null;
      if (!path && Math.random() < 0.15) return click(byText('.ft-ctl .btn', '그만두기')) ? '그만두기' : null;
      window.__ft = { key, m: path ? path[0] : any(ft.allMoves(v.towers)) };
    }
    const m = window.__ft.m;
    const tower = all('.ft-towers .ft-tower')[m.from];
    if (document.querySelector('.ft-tower.from') !== tower || tower.querySelectorAll('.ft-b.sel').length !== m.k) return click(tower.querySelectorAll('button.ft-b')[m.k - 1]) ? '블록 선택' : null;
    if (m.flip !== !!byText('.ft-tos .btn', '뒤집어서')) return click(byText('.ft-tos .btn', '뒤집')) ? '뒤집기' : null;
    return click(all('.ft-tos .btn')[m.to]) ? '받침 선택' : null;
  }
  if (g.id === 'laser-janggi') {
    // 내 차례: 말을 누르고, 갈 칸을 누르거나 돌릴 방향을 고른 뒤, 맨 아래 버튼으로 둔다.
    // 둘 수는 규칙 파일로 미리 쏘아 보고 정한다(상대 왕만 맞는 수가 있으면 대개 그 수를, 내 왕이 맞는 수는 대개 피한다)
    if (v.phase !== 'play' || v.pids[v.cur] !== s.uid) return null;
    const go = document.querySelector('.lj-go');
    if (go && !go.disabled) return click(go) ? '두기' : null;
    const lj = await import('/games/laser-janggi.logic.js');
    const key = `${g.gid}:${v.gameNo}:${v.ply}`;
    if (!window.__lj || window.__lj.key !== key) {                       // 새로고침하면 고르던 것이 지워지므로 새로 정한다
      const tried = lj.legalActions(v.cells, v.cur).map((a) => ({ a, r: lj.tryAction(v.cells, v.cur, a) }));
      const kill = tried.filter((x) => x.r.beam.kings.length === 1 && x.r.beam.kings[0] !== v.cur);
      const safe = tried.filter((x) => !x.r.beam.kings.includes(v.cur));
      window.__lj = { key, a: (kill.length && Math.random() < 0.9 ? any(kill) : safe.length && Math.random() < 0.97 ? any(safe) : any(tried)).a };
    }
    const a = window.__lj.a;
    const cell = (name) => document.querySelector(`.lj-c[data-cell="${name}"]`);
    if (!document.querySelector('.lj-c.sel, .lj-c.leaving')) return click(cell(a.t === 'move' ? a.from : a.at)) ? '말 선택' : null;
    if (a.t === 'move') return click(cell(a.to)) ? '칸 선택' : null;
    return click(document.querySelector(`.lj-rot [data-rot="${a.cw ? 'cw' : 'ccw'}"]`)) ? '돌릴 방향' : null;
  }
  return null;
}

async function startGame(title, players) {
  await hostClick('게임 고르기');
  await host.click(`.game-card:has(h3:text-is("${title}"))`);
  await hostClick('비우기');
  for (const p of players) await host.click(`.roster .pick:has(.who:text-is("${names[p.i]}"))`);
  await shot(host, `host-setup-${title}`);
  await hostClick('규칙 안내로');
  await host.waitForSelector('.lesson-caption');
  if (title === '네모 세기') {                                                 // 규칙 안내에 2×2 예시 문제가 공용 화면과 폰에 함께 나온다
    await host.waitForSelector('.demo .sq-mini.ok', { state: 'attached' });
    await players[0].page.waitForSelector('.demo .sq-mini.ok', { state: 'attached' });
    assert.equal(await host.$$eval('.demo .sq-mini.ok', (els) => els.length), 4, '예시 문제의 정답 직사각형 4개가 보여야 한다');
    // 설명은 목표 한 줄과 규칙 세 줄이다(12/11 실전 뒤: 플레이어가 할 일만). 0인 칸에는 흐린 글씨로 0이 적혀 있다
    assert.equal(await host.$$eval('.rule-list li', (els) => els.length), 3, '네모 세기 규칙은 세 줄이다');
    assert.ok((await host.$$eval('.demo .sq-demo-grid .sq-c.zero', (els) => els.map((e) => e.textContent))).every((t) => t === '0'), '0인 칸에는 0이 적혀 있다');
  }
  if (title === '나눌까 가질까') {
    // 이 시험은 3명판을 'mine'(나만 2명이면 나눈 한 명이 5개)으로 바꿔 둔다. 공용 화면의 읽는 문구, 폰의 읽는 문구, 폰에서 펼친 자세한 규칙이
    // 모두 같은 보상을 말해야 한다(ChatGPT G-1214-142945 A: 전에는 자세한 규칙만 처음 안의 "10개"를 말했다).
    const p0 = players[0].page;
    const hostRules = await host.$$eval('.rule-list li', (els) => els.map((e) => e.textContent).join('\n'));
    assert.ok(hostRules.includes('나눠 갖기를 고른 한 명만 5개'), `공용 화면 규칙이 설정('mine')을 따라야 한다\n${hostRules}`);
    await p0.waitForSelector('.rule-more button');
    await p0.click('.rule-more button:has-text("자세한 규칙 보기")');
    await p0.waitForSelector('.rule-detail li');
    const ph = await p0.evaluate(() => ({
      rules: [...document.querySelectorAll('.rule-list:not(.rule-detail) li')].map((e) => e.textContent).join('\n'),
      detail: [...document.querySelectorAll('.rule-detail li')].map((e) => e.textContent).join('\n'),
    }));
    assert.ok(ph.rules.includes('나눠 갖기를 고른 한 명만 5개'), `폰 규칙이 설정을 따라야 한다\n${ph.rules}`);
    assert.ok(ph.detail.includes('나눠 갖기를 고른 한 명이 5개') && !ph.detail.includes('한 명이 10개'), `폰의 자세한 규칙이 설정을 따라야 한다\n${ph.detail}`);
    assert.ok(!ph.detail.includes('2명:'), '세 명 게임의 자세한 규칙에는 2명판 줄이 없다');
    await shot(p0, 'phone-rules-나눌까 가질까-자세히');
    log('  나눌까 가질까 규칙 안내: 3명판 설정(mine)대로 공용 화면·폰 규칙·폰의 자세한 규칙이 같은 보상(나눈 한 명 5개)');
  }
  await shot(host, `host-rules-${title}`);
  if (title === '무거운 13') {                                                // 폰에서 "준비됐어요": 설명이 끝난 뒤 과반(7명 중 4명)이 되면 공용 화면을 누르지 않아도 시작한다
    await host.waitForFunction(() => window.__engine.s.rules && window.__engine.s.rules.read);   // 무음이라도 장면이 끝나야 준비로 넘어간다
    for (const p of players.slice(0, 3)) await p.page.click('button:has-text("설명 확인, 준비됐어요")');
    await host.waitForFunction(() => document.querySelector('.ready-count').textContent.includes('준비 3 / 7명'));
    assert.equal(await host.$$eval('.ready-list li.ok', (els) => els.length), 3, '준비한 사람 3명이 명단에 표시된다');
    await players[6].page.waitForFunction(() => document.querySelector('.ready-bar').textContent.includes('준비 3 / 7명'));
    assert.equal((await hostState()).phase, 'rules', '절반 이하에서는 시작하지 않는다');
    await shot(host, 'host-rules-ready'); await shot(players[0].page, 'phone-rules-ready'); await shot(players[6].page, 'phone-rules-not-ready');
    await players[3].page.click('button:has-text("설명 확인, 준비됐어요")');
    await host.waitForFunction(() => window.__engine.s.phase === 'play');
    log('  규칙 안내: 폰 3/7명 준비 → 그대로, 4/7명 → 자동 시작');
    // 폰 위쪽의 게임 이름과 "게임 설명"
    const p0 = players[0].page;
    await p0.waitForSelector('.gamebar .gname');
    assert.equal(await p0.textContent('.gamebar .gname'), title);
    await p0.click('.gamebar button:has-text("게임 설명")');
    await p0.waitForSelector('.sheet .rule-list li');
    assert.ok((await p0.$$eval('.sheet .rule-list li', (els) => els.length)) >= 3);
    await shot(p0, 'phone-rules-sheet');
    // 맨 아래 "자세한 규칙 보기": 읽어 주지 않는 전체 규칙(동점, 시간 초과 등)은 눌렀을 때만 펼쳐진다
    const shortCount = await p0.$$eval('.sheet .rule-list li', (els) => els.length);
    assert.equal(await p0.$$eval('.sheet .rule-detail li', (els) => els.length), 0, '자세한 규칙은 접힌 채로 열린다');
    await p0.click('.sheet button:has-text("자세한 규칙 보기")');
    await p0.waitForSelector('.sheet .rule-detail li');
    assert.ok((await p0.$$eval('.sheet .rule-detail li', (els) => els.length)) > shortCount, '자세한 규칙이 읽는 문구보다 길다');
    await shot(p0, 'phone-rules-sheet-detail');
    await p0.click('.sheet button:has-text("자세한 규칙 접기")');
    await p0.waitForSelector('.sheet .rule-detail', { state: 'detached' });
    await p0.click('.sheet button:has-text("닫고 게임으로")');
    await p0.waitForSelector('.sheet', { state: 'detached' });
    log('  폰 게임 중: 위쪽에 게임 이름, "게임 설명"으로 규칙 열고 닫기, "자세한 규칙 보기"로 전체 규칙 펼치고 접기');
  } else if (title === '평균의 3분의 2') {
    // 상의 마감과 과반 준비를 모두 거쳐 자동으로 시작해야 한다.
    await host.waitForFunction(() => window.__engine.s.rules?.read);
    const talk = await host.evaluate(() => window.__engine.s.rules);
    assert.equal(talk.talkMs, 2000);
    assert.ok(talk.talkStarted);
    await Promise.all(players.slice(0, Math.floor(players.length / 2) + 1)
      .map(p => p.page.click('[data-act="rulesOk"]')));
    await host.waitForFunction(() => window.__engine.s.phase === 'play');
    assert.ok(!talk.talkUntil || await host.evaluate(() => window.__engine.conn.serverNow()) >= talk.talkUntil);
    log('  평균의 3분의 2: 상의 2초와 과반 준비 뒤 자동 시작');
  } else {
    await hostClick('지금 시작');
    await host.waitForFunction(() => window.__engine.s.phase === 'play');
  }
  if (title === '네모 세기') {                                                 // 첫 문제 앞: 3, 2, 1 카운트다운이 공용 화면과 폰에 뜬 뒤 3×3 판이 나온다
    await host.waitForSelector('.countdown:not([hidden])');
    await players[0].page.waitForSelector('.countdown:not([hidden])');
    assert.equal(await host.evaluate(() => window.__engine.s.game.st.q), null, '카운트다운 동안에는 문제가 없어야 한다');
    await host.waitForFunction(() => window.__engine.s.game.st.q);
    assert.deepEqual(await host.evaluate(() => { const g = window.__engine.s.game.st.q.grid; return [g.length, g[0].length]; }), [3, 3], '첫 문제는 3×3 판이어야 한다');
    await host.waitForSelector('.countdown', { state: 'detached' });
    log('  네모 세기: 예시 문제 → 3, 2, 1 → 3×3 판 순서 확인');
  }
}

/**
 * 새로고침한 폰에 낸 선택(.tt-done .tt-big)이 다시 보이면 그 글자를, 그 전에 그 판의 고르기가 끝나면(다음 단계·다음 판) null을 돌려준다.
 * 전에는 "아직 고르는 중인가"를 공용 화면에서 확인한 뒤 따로 글자를 읽어, 그 사이에 마지막 사람이 내서 판이 넘어가면
 * 글자가 사라져 30초 시간 초과로 실패했다(12-14 부활전 작업의 실행에서 평균의 3분의 2·혼자 숫자 한 번씩).
 * 폰이 받은 공용 정보로 단계를 먼저 보고, 아직 그 판의 고르기일 때만 글자를 읽는다(한 번의 확인 안에서).
 */
async function doneTextOrMoved(p, round) {
  const h = await p.page.waitForFunction((r) => {
    const v = window.__session && window.__session.pub && window.__session.pub.game && window.__session.pub.game.view;
    if (!v) return false;                                                    // 새로고침 직후 아직 공용 정보를 못 받았으면 남은 화면을 읽지 않고 기다린다(G-1214-151626)
    if (v.phase !== 'pick' || v.round !== r) return { text: null };
    const el = document.querySelector('.tt-done .tt-big');
    return el ? { text: el.textContent } : false;
  }, round, { timeout: 30000 });
  return (await h.jsonValue()).text;
}

/** 게임 하나를 화면 조작으로 끝까지 진행한다. chaos(k)는 k번째 걸음마다 불려 끊김이나 새로고침을 넣는다. */
async function playThrough(title, players, { chaos = async () => {}, capSec = 240, shotAt = 12, requiredActions = [] } = {}) {
  await startGame(title, players);
  const t0 = Date.now();
  const counts = {};
  let k = 0;
  while ((await hostState()).phase === 'play') {
    assert.ok(Date.now() - t0 < capSec * 1000, `${title}: ${capSec}초 안에 끝나지 않았습니다`);
    for (const p of players) {
      const did = await p.page.evaluate(uiStep).catch(() => null);          // 새로고침 중인 폰은 건너뛴다
      if (did) counts[did.replace(/ \d+$/, '')] = (counts[did.replace(/ \d+$/, '')] || 0) + 1;
    }
    k++;
    if (k === shotAt) { await shot(host, `host-${title}`); await shot(players[0].page, `phone-${title}`); await shot(players[players.length - 1].page, `phone2-${title}`); }
    await chaos(k);
    await sleep(40);
  }
  for (const action of requiredActions) assert.ok(counts[action], `${title}에서 ${action} 버튼을 한 번도 누르지 못했습니다`);
  await settle(`${title} 종료`);
  await host.waitForSelector('.result');
  await players[0].page.waitForSelector('.result');
  await shot(host, `host-result-${title}`); await shot(players[0].page, `phone-result-${title}`);
  const result = await host.evaluate(() => window.__engine.s.result.res);
  log(`${title} 종료 (${((Date.now() - t0) / 1000).toFixed(1)}초): ${result.rankings.slice(0, 3).map((r) => `${r.rank}위 ${r.name}`).join(', ')}${result.eliminated.length ? ` / 탈락 ${result.eliminated.length}명` : ''} · 조작 ${JSON.stringify(counts)}`);
  await hostClick('대기실로');
  await host.waitForFunction(() => window.__engine.s.phase === 'lobby');
  return result;
}

/** 네모 세기에서 아직 겨루는 중인(통과하지 않았고 빠지지 않은) 폰들. skip에 적은 번호는 뺀다. */
async function stillPlaying(skip = []) {
  const gone = await host.evaluate(() => { const st = window.__engine.s.game.st; return st.units.filter((u) => st.passed.includes(u.id) || u.members.some((id) => (st.quit || {})[id] || (st.away || {})[id])).flatMap((u) => u.members); });
  return phones.filter((p) => !gone.includes(p.uid) && !skip.includes(p.i));
}
const goneTag = (name, tag) => host.waitForFunction(([n, t]) => [...document.querySelectorAll('.sq-units li.gone')].some((li) => li.querySelector('.who').textContent === n && li.textContent.includes(t)), [name, tag], { timeout: 8000 });
const busy = [0, N - 1, 3, 5, 8 % N];                                       // 캡처를 찍거나 다른 끊김·새로고침을 맡은 폰은 고르지 않는다
const dropped = { quit: null, drop: null, away: null };                    // 네모 세기에서 그만둔 폰, 공용 화면에서 뺀 폰, 자리 비움이 됐다가 돌아온 폰
/** 폰에서 "이 게임 그만하기" → 한 번 더 묻는 칸에서 "그만하기". 화면이 그사이 다시 그려져 묻는 칸이 닫히면 다시 누른다. */
async function quitFromPhone(p) {
  for (let i = 0; i < 4; i++) {
    await p.page.click('.sq-quit', { timeout: 3000 }).catch(() => {});
    if (i === 0) { await p.page.waitForSelector('.sq-quit-ask', { timeout: 2000 }).catch(() => {}); await shot(p.page, 'phone-네모 세기-그만하기 묻기'); }
    const ok = await p.page.click('.sq-quit-ask .btn.danger', { timeout: 2000 }).then(() => true).catch(() => false);
    if (ok) break;
  }
  await p.page.waitForFunction(() => window.__session.priv && window.__session.priv.view && window.__session.priv.view.quit, null, { timeout: 8000 });
  await p.page.waitForSelector('text=이 게임에서 빠졌습니다');
  assert.equal(await p.page.$('.keypad, .sq-quit'), null, '그만둔 폰에는 숫자판도 그만하기 버튼도 없다');
  await goneTag(names[p.i], '그만둠');
  await shot(p.page, 'phone-네모 세기-그만둔 뒤');
}
/** 공용 화면의 "참가자 빼기" → 이름 → "빼기". 한 번 눌러서는 빠지지 않는다. */
/**
 * 공용 화면의 대신 진행(차례 넘기기·시간 초과로 처리 등)은 누른 시각에 줄을 세웠다가 0.3초 순서 확인 뒤 적용한다(12.13-16).
 * 그사이 누르기 전에 서버에 들어온 폰 입력으로 차례가 먼저 넘어갔으면 엔진이 대신 진행을 건너뛴다(그 입력이 사라지지 않게).
 * 줄이 빌 때까지 기다린 뒤 effect(공용 화면 쪽에서 평가)가 참인지 돌려준다. 거짓이면 부른 쪽이 다음 차례에 다시 해 본다.
 * 공용 화면이 다시 그려지는 바로 그 순간에 누르면 누른 것이 빠질 수 있다(화면을 통째로 다시 그리기 때문. 사람이 누를 때도 같다). 그때도 거짓이다.
 */
async function forceLanded(effect, arg) {
  await host.waitForFunction(() => !(window.__engine.s.hostQ || []).length);
  // 엔진이 남긴 적용 결과(lastHost)로 이번에 누른 대신 진행이 실제로 적용됐는지 직접 본다(ChatGPT G-1213-235249 H2: 화면 상태만으로는
  // 봇의 입력으로 먼저 넘어간 것과 구별이 안 되는 게임이 있다). armHost가 누르기 전에 비워 둔다.
  const applied = await host.evaluate(() => { const h = window.__engine.lastHost; return !!(h && h.t === 'force' && h.ok); });
  return applied && host.evaluate(effect, arg);
}
/** 대신 진행을 누르기 직전에 엔진의 마지막 적용 결과를 비운다(forceLanded가 이번 것만 보게). */
async function armHost() { await host.evaluate(() => { window.__engine.lastHost = null; }); }
const SKIPPED = '  차례 넘기기를 누르기 전에 들어온 수로 차례가 먼저 넘어갔거나 누른 것이 화면이 바뀌는 순간이라 빠짐 → 다음 차례에서 다시';

// 폰 입력으로도 seq가 늘어난다. 공용 화면의 이번 요청이 실제로 적용된 경우에만 성공으로 센다.
// 재접속 중 자동 정지로 거절되면 seq를 기다리지 않고 폰 조작과 다음 시도로 돌아간다.
async function confirmTimeout(seq) {
  await armHost();
  await host.click('.controls.ask button.danger', { timeout: 3000 }).catch(err => {
    if (err.name !== 'TimeoutError') throw err;  // 먼저 들어온 수로 확인 줄이 사라질 수 있다
  });
  const landed = await forceLanded(n => !window.__engine.s.game || window.__engine.s.game.st.seq > n, seq);
  if (!landed) log('  시간 초과 처리가 적용되지 않음 → 다음 가능한 차례에 다시 시도');
  return landed;
}

async function dropFromHost(p) {
  await host.click('button:has-text("참가자 빼기")');
  await host.waitForSelector('.drop-sheet');
  await shot(host, 'host-네모 세기-참가자 빼기 목록');
  await host.click(`.drop-list button[data-ask*='"${p.uid}"']`);                  // 이름이 비슷한 사람이 있어도 그 사람의 버튼을 누른다
  await host.waitForSelector('.controls.ask button.danger:has-text("빼기")');
  assert.ok((await host.textContent('.controls.ask')).includes(`${names[p.i]} 님을 이 게임에서 뺄까요?`));
  assert.equal(await host.evaluate((uid) => !!(window.__engine.s.game.st.quit || {})[uid], p.uid), false, '이름만 눌러서는 빠지지 않는다');
  await shot(host, 'host-네모 세기-참가자 빼기 확인');
  await host.click('.controls.ask button.danger:has-text("빼기")');
  await host.waitForFunction((uid) => !!(window.__engine.s.game.st.quit || {})[uid], p.uid);
  await goneTag(names[p.i], '그만둠');
  await p.page.waitForSelector('text=이 게임에서 빠졌습니다');
  assert.ok(await host.evaluate((uid) => !!window.__engine.s.roster[uid], p.uid), '방의 명단에는 그대로 남는다');
}
/**
 * 폰이 꺼졌다가 다시 켜진다 → 공용 화면이 "자리 비움"으로 바꾼다 → 다시 들어오면 풀린다.
 * 폰 화면을 빈 쪽으로 보내 접속을 실제로 끊는다(setOffline은 이미 열려 있는 통로를 끊지 않아서 서버가 끊긴 줄 모른다).
 */
async function awayAndBack(p) {
  const url = p.page.url();
  const game = () => { const e = window.__engine; return e && e.s && e.s.phase === 'play' && e.s.game ? e.s.game.st : null; };   // 공용 화면이 새로고침되는 동안에는 엔진이 없다
  await p.page.goto('about:blank');
  try {
    // 공용 화면이 폰의 이탈을 감지한 뒤에도 네모 세기는 계속 보여야 한다.
    await host.waitForFunction(uid => window.__engine.online && !window.__engine.online[uid], p.uid);
    const checkPlaying = async () => {
      assert.equal(await host.evaluate(() => window.__engine.pub.pausedBy), null, '폰이 끊겨도 네모 세기는 멈추지 않는다');
      assert.ok(await host.locator('.game.g-square-count').isVisible(), '공용 화면에 네모 세기가 계속 보인다');
    };
    await checkPlaying();
    await shot(host, 'host-네모 세기-끊겨도 계속 진행');
    await host.waitForFunction(`(${game})() && !!((${game})().away || {})[${JSON.stringify(p.uid)}]`, null, { timeout: 20000 });
    await goneTag(names[p.i], '자리 비움');
    await checkPlaying();
    await shot(host, 'host-네모 세기-자리 비움');
    await sleep(1000);
  } finally {                                                               // 어떤 경우에도 폰은 다시 들어온다
    await p.page.goto(url);
    await p.page.waitForFunction(() => window.__session && window.__session.pub, null, { timeout: 15000 });
  }
  assert.equal(await p.page.evaluate(() => window.__session.uid), p.uid, '다시 들어와도 같은 사람이어야 한다');
  await host.waitForFunction(`!!window.__engine && !!window.__engine.s && (!(${game})() || !((${game})().away || {})[${JSON.stringify(p.uid)}])`, null, { timeout: 20000 });
  dropped.away = p;
}

const reconnects = [];
async function sleepPhone(p, ms) {                                           // 화면 잠금이나 와이파이 끊김 흉내
  await p.ctx.setOffline(true);
  await sleep(ms);
  const t = Date.now();
  await p.ctx.setOffline(false);
  await p.page.waitForFunction(() => window.__session.online, null, { timeout: 20000 });
  reconnects.push(Date.now() - t);
}
async function reloadPhone(p) {
  await p.page.reload();
  await p.page.waitForFunction(() => window.__session && window.__session.pub, null, { timeout: 15000 });
  assert.equal(await p.page.evaluate(() => window.__session.uid), p.uid, '새로고침 뒤에도 같은 사람이어야 한다');
}
async function reloadHost() {
  const before = await host.evaluate(() => JSON.stringify(window.__engine.s.game && { id: window.__engine.s.game.id, gid: window.__engine.s.game.gid }));
  await host.reload();
  await host.waitForFunction(() => window.__engine && window.__engine.pub, null, { timeout: 15000 });
  assert.equal(await host.evaluate(() => JSON.stringify(window.__engine.s.game && { id: window.__engine.s.game.id, gid: window.__engine.s.game.gid })), before, '공용 화면 새로고침 뒤 같은 게임이 이어져야 한다');
  assert.equal(await host.evaluate(() => window.__engine.recovered), true);
}

// ───── 게임 32개 ─────
let pending = [];
const bg = (promise) => pending.push(promise.catch((e) => errors.push(`끼워 넣은 상황 실패: ${e.message}`)));
let skipped = false;
let gapSeen = { qi: null, until: 0 }, early = 0, pillSeen = false;           // "준비 완료"로 일찍 넘어간 문제 수, 공용 화면의 "준비 ○ / ○" 표시를 봤는지
const r1 = await playThrough('네모 세기', phones, { capSec: 300, chaos: async (k) => {
  // 풀이가 떠 있는 동안 다음 문제 시각이 앞당겨지는지 본다(통과하지 않은 폰이 모두 "준비 완료"를 누르면 앞당겨진다)
  const gap = await host.evaluate(() => { const st = window.__engine && window.__engine.s.game && window.__engine.s.game.st; return st && st.phase === 'gap' && st.last ? { qi: st.qi, until: st.gapUntil } : null; }).catch(() => null);
  if (gap) {
    if (gapSeen.qi !== gap.qi) gapSeen = { ...gap, counted: false };
    else if (gap.until < gapSeen.until && !gapSeen.counted) { gapSeen.counted = true; early++; }
    if (!pillSeen) pillSeen = /준비 \d+ \/ \d+/.test(await host.textContent('.g-head').catch(() => ''));
  }
  if (k >= 20 && !skipped && await host.$('button:has-text("이 문제 넘기기")')) {   // 공용 화면에서 문제를 넘긴다(두 번 눌러야 실행)
    skipped = true;
    const qi = await host.evaluate(() => window.__engine.s.game.st.qi);
    await host.click('button:has-text("이 문제 넘기기")');
    assert.equal(await host.evaluate(() => window.__engine.s.game.st.qi), qi, '한 번 눌러서는 넘어가지 않는다');
    try {
      await host.click('.controls.ask button.danger', { timeout: 1600 });
    } catch (e) {
      // 첫 클릭 직전 도착한 정답으로 확인 줄 자체가 사라진 경우에만 아래의 재시도 경로로 간다.
      if (e.name !== 'TimeoutError' || !await host.evaluate(qi => {
        const last = window.__engine.s.game?.st?.last;
        return last?.qi === qi && last.why !== 'skip';
      }, qi)) throw e;
    }
    // 공용 화면 버튼은 누른 시각에 줄을 세웠다가 0.3초 순서 확인 뒤 적용한다(12.13-16). 그 사이에 누르기 전에 서버에 들어온 정답이 있으면
    // 그 정답으로 문제가 먼저 닫히고 넘기기는 건너뛴다(맞힌 사람의 점수가 사라지지 않게). 그때는 다음 문제에서 다시 해 본다.
    await host.waitForFunction((qi) => { const g = window.__engine.s.game; const st = g && g.st; return !st || st.qi !== qi || (st.last && st.last.qi === qi); }, qi);
    const why = await host.evaluate((qi) => { const g = window.__engine.s.game; const st = g && g.st; return st && st.last && st.last.qi === qi ? st.last.why : null; }, qi);
    if (why === 'skip') {
      await host.waitForSelector('text=넘긴 문제');
      log('  공용 화면에서 문제 넘기기 → 정답 공개 후 다음 문제');
    } else {
      skipped = false;
      log(`  문제 넘기기를 누르기 전에 들어온 입력으로 문제가 먼저 닫힘(${why}) → 넘기기는 건너뛰고 다음 문제에서 다시`);
    }
  }
  if (k === 6) bg(sleepPhone(phones[3], 3000));
  if (k === 10) bg(reloadPhone(phones[5]));
  if (k === 15) { await reloadHost(); log('  공용 화면 새로고침 → 같은 문제에서 이어짐'); }
  if (k === 25) bg(sleepPhone(phones[8 % N], 5000));
  // 12/11 실전 뒤에 넣은 것: 도중에 그만두는 사람, 공용 화면에서 빼는 사람, 폰이 꺼진 사람(다섯 명 이하의 시험에서는 통과 인원이 모자라게 되므로 하지 않는다)
  if (N >= 8 && k === 4) {
    dropped.quit = (await stillPlaying(busy))[0];
    await quitFromPhone(dropped.quit);
    log(`  폰에서 "이 게임 그만하기": ${names[dropped.quit.i]} → 폰과 공용 화면에 표시`);
  }
  if (N >= 8 && k === 8) {
    dropped.drop = (await stillPlaying(busy))[0];
    await dropFromHost(dropped.drop);
    log(`  공용 화면 "참가자 빼기": ${names[dropped.drop.i]} → 이름을 누르고 한 번 더 눌러야 빠짐`);
  }
  if (N >= 8 && k === 12) {
    const p = (await stillPlaying(busy))[0];
    await awayAndBack(p);
    log(`  폰 연결 끊김: ${names[p.i]} → 네모 세기 계속 진행 → 자리 비움 → 복귀`);
  }
} });
await Promise.all(pending); pending = [];
assert.equal(r1.rankings.length, Math.ceil(N / 2), '절반(올림)이 통과하면 끝나야 한다');
if (N >= 8) {
  assert.ok(dropped.quit && dropped.drop && dropped.away, '그만하기, 참가자 빼기, 자리 비움을 모두 해 봤어야 한다');
  const gone = [dropped.quit, dropped.drop].map((p) => names[p.i]);
  assert.ok(gone.every((name) => !r1.rankings.some((r) => r.name === name)), '그만둔 사람과 뺀 사람은 통과하지 못한다');
  assert.ok(gone.every((name) => r1.unranked.some((r) => r.name === name && /^그만둠/.test(r.label))), '결과에 그만둠으로 나온다');
}
assert.ok(skipped, '문제 넘기기를 한 번은 해 봤어야 한다');
assert.ok(early >= 3, `폰들이 모두 "준비 완료"를 눌러 일찍 넘어간 문제가 있어야 한다(본 것 ${early}문제)`);
assert.ok(pillSeen, '풀이가 떠 있는 동안 공용 화면에 "준비 ○ / ○" 표시가 보여야 한다');
log(`  풀이가 떠 있는 동안 폰들이 "준비 완료"를 눌러 일찍 넘어간 문제: ${early}개`);

const seven = phones.slice(0, Math.min(7, N));
const r2 = await playThrough('무거운 13', seven, { capSec: 300, chaos: async (k) => {
  if (k === 20) bg(sleepPhone(seven[1], 2500));
  if (k === 40) { await reloadHost(); log('  공용 화면 새로고침 → 같은 라운드에서 이어짐'); }
  if (k === 60) bg(reloadPhone(seven[2]));
} });
await Promise.all(pending); pending = [];
assert.equal(r2.rankings.length, seven.length);
assert.equal(r2.eliminated.length, seven.length >= 7 ? 2 : 1);

const pair = (a, b) => [phones[a % N], phones[b % N]];
const r3 = await playThrough('흑과 백', pair(7, 8), { chaos: async (k) => { if (k === 8) bg(reloadPhone(phones[7 % N])); } });
await Promise.all(pending); pending = [];
assert.equal(r3.eliminated.length, 1);
const r4 = await playThrough('결! 합!', pair(9, 10), { chaos: async (k) => { if (k === 30) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); } } });
assert.equal(r4.eliminated.length, 1);
const r5 = await playThrough('십이장기', pair(11, 12), { chaos: async (k) => { if (k === 6) bg(sleepPhone(phones[11 % N], 1500)); } });
await Promise.all(pending); pending = [];
assert.equal(r5.eliminated.length, 1);
const r6 = await playThrough('헥사곤', pair(13, 14), { capSec: 150, chaos: async (k) => { if (k === 25) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); } } });
assert.equal(r6.eliminated.length, 1);
const r7 = await playThrough('흑과 백 II', pair(15, 16), { chaos: async (k) => { if (k === 8) bg(reloadPhone(phones[15 % N])); } });
await Promise.all(pending); pending = [];
assert.equal(r7.eliminated.length, 1);
const r8 = await playThrough('수식 신호등', pair(1, 2), { shotAt: 6, chaos: async (k) => { if (k === 4) bg(sleepPhone(phones[2 % N], 1200)); } });
await Promise.all(pending); pending = [];
assert.equal(r8.rankings[0].label, '2차례에 맞힘', '첫째 사람이 2차례에 상대의 식을 맞혀야 한다');
// 시간 경매: 여섯 명이 버튼을 누르고 있다가 뗀다. 누르던 폰을 새로고침하면 손을 뗀 것으로 처리되는지도 본다
const six = phones.slice(3, 3 + Math.min(6, N));
let lostSeen = false;
const r9 = await playThrough('시간 경매', six, { capSec: 120, shotAt: 8, chaos: async () => {
  if (lostSeen) return;
  const holder = await host.evaluate(() => { const st = window.__engine.s.game && window.__engine.s.game.st; return st && st.phase === 'run' && Date.now() - st.startAt > 300 ? Object.keys(st.held)[0] || null : null; }).catch(() => null);
  const p = holder && six.find((x) => x.uid === holder);
  if (!p) return;
  lostSeen = true;
  await reloadPhone(p);
  await host.waitForFunction((id) => { const st = window.__engine.s.game && window.__engine.s.game.st; return !st || !st.held[id]; }, holder, { timeout: 10000 });
  log('  누르고 있던 폰 새로고침 → 손을 뗀 것으로 처리');
} });
assert.equal(r9.rankings.length, six.length);
assert.equal(r9.eliminated.length, 1);
assert.ok(lostSeen, '누르던 폰을 새로고침하는 상황을 한 번은 넣었어야 한다');
assert.ok(r9.rankings.some((r) => !r.label.startsWith('표식 0개')), '한 명은 표식을 얻었어야 한다');
// 러시안 룰렛: 여섯 명이 차례로 행동한다. 공용 화면의 "차례 넘기기"가 칸 1·2 공개 조사로 처리되는지, 고르던 폰과 공용 화면을 새로고침해도 이어지는지 본다
if (N >= 6) {
  const ring = phones.slice(N - 6);
  let forced = false, turnReload = false;
  const r10 = await playThrough('러시안 룰렛', ring, { capSec: 180, shotAt: 9, chaos: async (k) => {
    if (k === 30) { await reloadHost(); log('  공용 화면 새로고침 → 같은 차례에서 이어짐'); }
    if (k >= 14 && !forced && await host.$('button:has-text("차례 넘기기")')) {
      forced = true;
      await host.click('button:has-text("차례 넘기기")');
      await armHost();
      await host.click('.controls.ask button.danger');
      if (!(await forceLanded(() => { const g = window.__engine.s.game; return !!g && g.st.recent.some((e) => e.auto); }))) { forced = false; log(SKIPPED); }
      else {
        const auto = await host.evaluate(() => window.__engine.s.game.st.recent.find((e) => e.auto));
        assert.deepEqual([auto.kind, auto.pair], ['pub', 0], '넘긴 차례는 칸 1·2 공개 조사가 되어야 한다');
        log('  공용 화면에서 차례 넘기기 → 칸 1·2 공개 조사로 처리');
      }
    }
    if (k >= 40 && !turnReload) {
      const cur = await host.evaluate(() => { const st = window.__engine.s.game && window.__engine.s.game.st; return st && st.phase === 'turn' ? st.cur : null; }).catch(() => null);
      const p = cur && ring.find((x) => x.uid === cur);
      if (p) { turnReload = true; await reloadPhone(p); log('  차례인 폰 새로고침 → 같은 차례에서 다시 고름'); }
    }
  } });
  assert.equal(r10.rankings.length, 6);
  assert.equal(r10.eliminated.length, 2, '검정 카드 두 장에 대응한 두 명이 탈락해야 한다');
  assert.equal(r10.rewards.length, 1);
  assert.ok(forced, '차례 넘기기를 한 번은 해 봤어야 한다');
}
// 돼지 저금통: 네 명이 컵에 넣어 보내고, 답하고, 틀린 답을 의심하고, 리셋표를 내고, 리셋 도전을 한다
{
  const four = phones.slice(0, Math.min(4, N));
  const seenPb = { opens: 0, resets: 0, guessed: 0, fresh: 6 };
  let putReload = false;
  const r11 = await playThrough('돼지 저금통', four, { capSec: 180, shotAt: 10, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; return g && g.id === 'piggy-bank' ? { phase: g.st.phase, cur: g.st.cur, resets: g.st.resets, nextCup: g.st.nextCup, guess: !!(g.st.rs && g.st.rs.guess) } : null; }).catch(() => null);
    if (st) {
      seenPb.resets = Math.max(seenPb.resets, st.resets);
      if (st.nextCup > seenPb.fresh) { seenPb.opens += st.nextCup - seenPb.fresh; }
      seenPb.fresh = st.nextCup;
      if (st.phase === 'reset' && st.guess) seenPb.guessed++;
    }
    if (k === 25) { await reloadHost(); log('  공용 화면 새로고침 → 같은 차례에서 이어짐'); }
    if (k >= 12 && !putReload && st && st.phase === 'put') {
      const p = four.find((x) => x.uid === st.cur);
      if (p) { putReload = true; await reloadPhone(p); log('  차례인 폰 새로고침 → 같은 차례에서 다시 고름'); }
    }
  } });
  assert.equal(r11.rankings.length, four.length);
  assert.equal(r11.eliminated.length, 1);
  assert.ok(seenPb.opens >= 1, '의심이나 시간 초과로 컵을 연 차례가 있어야 한다');
  assert.ok(seenPb.resets >= 1 && seenPb.guessed >= 1, `리셋과 리셋 도전이 한 번은 있어야 한다(리셋 ${seenPb.resets}번)`);
  log(`  돼지 저금통: 연 컵 ${seenPb.opens}개, 리셋 ${seenPb.resets}번`);
}

// 벽바둑: 세 명이 두 말씩 놓고 겨룬 뒤(3인전), 1위를 뺀 두 명이 네 말씩으로 다시 겨룬다. 차례 넘기기, 새로고침, 철거권을 본다
{
  const three = phones.slice(0, Math.min(3, N));
  const seenWb = { stages: new Set(), broke: false, rest: false, stay: false };
  let forcedWb = false, moveReload = false;
  const r12 = await playThrough('벽바둑', three, { capSec: 300, shotAt: 30, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; return g && g.id === 'wall-baduk' ? { phase: g.st.phase, stage: g.st.stage, cur: g.st.cur, used: Object.values(g.st.tickets).some((t) => !t) && g.st.stage === 1, rest: g.st.skipped.some((x) => x.why === 'rest'), stay: !!(g.st.last && g.st.last.cells && g.st.last.cells.length === 1 && !g.st.last.auto) } : null; }).catch(() => null);
    if (st) { seenWb.stages.add(st.stage); if (st.used) seenWb.broke = true; if (st.rest) seenWb.rest = true; if (st.stay) seenWb.stay = true; }
    if (k === 20) { await reloadHost(); log('  공용 화면 새로고침 → 같은 차례에서 이어짐'); }
    if (k >= 40 && !forcedWb && st && st.phase === 'move' && await host.$('button:has-text("차례 넘기기")')) {
      forcedWb = true;
      await host.click('button:has-text("차례 넘기기")');
      await armHost();
      await host.click('.controls.ask button.danger');
      if (!(await forceLanded(() => { const g = window.__engine.s.game; const l = g && g.st.last; return !!(l && l.auto); }))) { forcedWb = false; log(SKIPPED); }
      else log('  공용 화면에서 차례 넘기기 → 정해진 순서의 첫 수를 대신 둠');
    }
    if (k >= 60 && !moveReload && st && st.phase === 'move') {
      const p = three.find((x) => x.uid === st.cur);
      if (p) { moveReload = true; await reloadPhone(p); log('  차례인 폰 새로고침 → 같은 차례에서 다시 고름'); }
    }
  } });
  assert.equal(r12.rankings.length, three.length);
  assert.equal(r12.eliminated.length, 1);
  if (three.length === 3) {
    assert.deepEqual([...seenWb.stages].sort(), [1, 2], '3인전과 재대결을 모두 거쳐야 한다');
    assert.equal(r12.rewards.length, 1, '3인전 1위에게 피스 1개');
    assert.ok(/3인전 1위/.test(r12.rankings[0].label));
  }
  assert.ok(forcedWb, '차례 넘기기를 한 번은 해 봤어야 한다');
  assert.ok(seenWb.stay, '폰에서 제자리 벽 세우기를 한 번은 해 봤어야 한다');
  log(`  벽바둑: 제자리에서 벽만 세운 수 있음, 철거권 사용 ${seenWb.broke ? '있음' : '없음'}, 갇혀서 쉰 차례 ${seenWb.rest ? '있음' : '없음'}`);
}

// 벽바둑 II: 사각·원형 말을 하나씩 놓고 3인전, 1위를 뺀 두 명이 원형 둘(고정)과 사각 둘씩으로 재대결. 둔 수가 말의 종류에 맞는지, 차례 넘기기와 새로고침을 본다
{
  const three = N >= 9 ? phones.slice(6, 9) : phones.slice(0, Math.min(3, N));
  const seenW2 = { stages: new Set(), bent: false, straight: false };
  let forcedW2 = false, reloadW2 = false, lastKey = '';
  const w2 = await import('../games/wall-baduk-2.logic.js');
  const r12b = await playThrough('벽바둑 II', three, { capSec: 300, shotAt: 30, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; return g && g.id === 'wall-baduk-2' ? { phase: g.st.phase, stage: g.st.stage, cur: g.st.cur, turnNo: g.st.turnNo, last: g.st.last, kinds: g.st.pieces.map((p) => `${p.o}:${p.k}`) } : null; }).catch(() => null);
    if (!st) return;
    seenW2.stages.add(st.stage);
    const key = `${st.stage}:${st.turnNo}`;
    if (st.last && st.last.cells && key !== lastKey) {
      lastKey = key;
      const dirs = st.last.cells.slice(1).map((c, i) => [0, 1, 2, 3].find((d) => w2.neighbor(st.last.cells[i], d) === c));
      assert.equal(w2.shapeError(st.last.k, dirs), null, '둔 수는 말의 종류에 맞아야 한다');
      if (dirs.length === 2) { if (dirs[0] === dirs[1]) seenW2.straight = true; else seenW2.bent = true; }
    }
    if (st.phase === 'move' && st.stage === 2) {
      const per = {};
      for (const x of st.kinds) { const [o, kind] = x.split(':'); per[o] = (per[o] || '') + kind; }
      assert.ok(Object.values(per).every((x) => x.split('ci').length - 1 === 2 && x.split('sq').length - 1 === 2), '재대결은 원형 둘과 사각 둘씩');
    }
    if (k === 20) { await reloadHost(); log('  공용 화면 새로고침 → 같은 차례에서 이어짐'); }
    if (k >= 30 && !forcedW2 && st.phase === 'move' && await host.$('button:has-text("차례 넘기기")')) {
      forcedW2 = true;
      await host.click('button:has-text("차례 넘기기")');
      await armHost();
      await host.click('.controls.ask button.danger');
      if (!(await forceLanded(() => { const g = window.__engine.s.game; const l = g && g.st.last; return !!(l && l.auto); }))) { forcedW2 = false; log(SKIPPED); }
      else log('  공용 화면에서 차례 넘기기 → 정해진 순서의 첫 수를 대신 둠');
    }
    if (k >= 45 && !reloadW2 && st.phase === 'move') {
      const p = three.find((x) => x.uid === st.cur);
      if (p) { reloadW2 = true; await reloadPhone(p); log('  차례인 폰 새로고침 → 같은 차례에서 다시 고름'); }
    }
  } });
  assert.equal(r12b.rankings.length, three.length);
  assert.equal(r12b.eliminated.length, 1);
  if (three.length === 3) {
    assert.deepEqual([...seenW2.stages].sort(), [1, 2], '3인전과 재대결을 모두 거쳐야 한다');
    assert.equal(r12b.rewards.length, 2, '3인전 1위와 재대결 승자에게 피스 1개씩');
  }
  assert.ok(forcedW2, '차례 넘기기를 한 번은 해 봤어야 한다');
  log(`  벽바둑 II: 꺾어 간 수 ${seenW2.bent ? '있음' : '없음'}, 곧게 두 칸 간 수 ${seenW2.straight ? '있음' : '없음'}`);
}

// 그라데이션: 세 명 가운데 두 명씩 숫자를 배치하고 통을 하나씩 내서 겨룬다. 이어서 두 대국을 이긴 사람이 나올 때까지 간다. 차례 넘기기와 새로고침을 본다
{
  const three = N >= 6 ? phones.slice(3, 6) : phones.slice(0, Math.min(3, N));
  const seenGr = { matches: 0, draws: 0 };
  let forcedGr = false, pickReload = false, placeReload = false;
  const r13 = await playThrough('그라데이션', three, { capSec: 300, shotAt: 30, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; return g && g.id === 'gradation' ? { phase: g.st.phase, matchNo: g.st.matchNo, cur: g.st.phase === 'lead' ? g.st.lead : g.st.phase === 'follow' ? g.st.pair.find((id) => id !== g.st.lead) : null, draws: g.st.history.filter((h) => !h.win).length, placed: g.st.pair.filter((id) => g.st.nums[id]) } : null; }).catch(() => null);
    if (st) { seenGr.matches = Math.max(seenGr.matches, st.matchNo); seenGr.draws = Math.max(seenGr.draws, st.draws); }
    if (k === 25) { await reloadHost(); log('  공용 화면 새로고침 → 같은 대국에서 이어짐'); }
    // 배치를 마친 폰을 새로고침해도 배치가 남아 있다. 두 사람이 같은 순간에 배치를 마치면 한 명만 마친 때를 볼 수 없으므로, 그때는 대국이 시작된 직후에 본다
    const placedOne = !!st && st.phase === 'place' && st.placed.length === 1;
    if (!placeReload && st && (placedOne || st.cur)) {
      const p = three.find((x) => x.uid === (placedOne ? st.placed[0] : st.cur));
      if (p) {
        placeReload = true;
        await reloadPhone(p);
        assert.equal(await p.page.evaluate(() => window.__session.priv.view.nums.length), 7, '새로고침 뒤에도 내 배치가 보여야 한다');
        log(`  배치를 마친 폰 새로고침(${placedOne ? '상대가 아직 배치하는 중' : '대국이 시작된 직후'}) → 배치가 그대로 보임`);
      }
    }
    if (k >= 35 && !forcedGr && st && (st.phase === 'lead' || st.phase === 'follow') && await host.$('button:has-text("차례 넘기기")')) {
      forcedGr = true;
      const before = await host.evaluate(() => { const s = window.__engine.s.game.st; return s.plays.length * 2 + (s.pend ? 1 : 0); });
      await host.click('button:has-text("차례 넘기기")');
      assert.equal(await host.evaluate(() => { const s = window.__engine.s.game.st; return s.plays.length * 2 + (s.pend ? 1 : 0); }), before, '한 번 눌러서는 넘어가지 않는다');
      await armHost();
      await host.click('.controls.ask button.danger');
      if (!(await forceLanded(() => { const g = window.__engine.s.game; const s = g && g.st; return !!s && !!((s.pend && s.pend.auto) || s.plays.some((p) => p.la || p.fa) || s.history.length > 0); }))) { forcedGr = false; log(SKIPPED); }
      else log('  공용 화면에서 차례 넘기기 → 가장 왼쪽 통이 나감');
    }
    if (k >= 50 && !pickReload && st && st.cur) {
      const p = three.find((x) => x.uid === st.cur);
      if (p) { pickReload = true; await reloadPhone(p); log('  차례인 폰 새로고침 → 같은 차례에서 다시 고름'); }
    }
  } });
  assert.equal(r13.rankings.length, three.length);
  assert.equal(r13.eliminated.length, three.length - 1);
  if (three.length === 3) assert.ok(/결승 진출/.test(r13.rankings[0].label) && seenGr.matches >= 2, '3명이면 두 대국 이상을 한다');
  assert.ok(forcedGr && placeReload, '차례 넘기기와 배치 뒤 새로고침을 한 번은 해 봤어야 한다');
  log(`  그라데이션: 대국 ${seenGr.matches}번, 동점 대국 ${seenGr.draws}번`);
}

// 인디언 포커: 공용 화면에는 공개 전까지 카드가 없고, 각자의 폰에는 상대 카드만 보인다. 차례 넘기기(포기로 처리)와 새로고침을 본다
{
  const two = pair(4, 12);
  let seenIp = false, forcedIp = false, turnReload = false, hands = 0;
  const kinds = new Set();
  const r14 = await playThrough('인디언 포커', two, { capSec: 240, shotAt: 6, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; return g && g.id === 'indian-poker' ? { phase: g.st.phase, hand: g.st.hand, k: g.st.k, cur: g.st.cur, card: g.st.card, kind: g.st.show && g.st.show.kind } : null; }).catch(() => null);
    if (!st) return;
    hands = Math.max(hands, st.hand);
    if (st.kind) kinds.add(st.kind);
    if (!seenIp && st.phase === 'bet') {                                     // 고르는 동안: 공용 화면의 카드는 모두 뒷면, 폰에는 상대 카드만
      const faces = await host.$$eval('.ip-card', (els) => els.map((e) => e.textContent.trim()));
      const again = await host.evaluate(() => { const s = window.__engine.s.game.st; return { phase: s.phase, hand: s.hand, k: s.k }; });
      if (again.phase === 'bet' && again.hand === st.hand && again.k === st.k) {   // 보는 사이에 판이 넘어갔으면 다음에 다시 본다
        assert.deepEqual(faces, ['?', '?'], '공개 전에는 공용 화면에 카드 숫자가 없어야 한다');
        assert.ok(!/"cards?":/.test(await host.evaluate(() => JSON.stringify(window.__engine.pub.game.view))), '공개 전에는 공용 정보에 카드가 없어야 한다');
        for (const p of two) {
          const opp = two.find((x) => x !== p);
          const mine = await p.page.evaluate(() => ({ see: window.__session.priv.view.see, hand: window.__session.pub.game.view.hand, faces: [...document.querySelectorAll('.ip-card')].map((e) => [e.textContent.trim(), e.className]) }));
          if (mine.hand !== st.hand) return;
          assert.equal(mine.see, st.card[opp.uid], '내 폰에는 상대 카드가 보여야 한다');
          assert.equal(mine.faces.filter(([, c]) => /seen/.test(c)).map(([t]) => t).join(), String(st.card[opp.uid]));
          assert.equal(mine.faces.filter(([, c]) => /back/.test(c)).length, 1, '내 카드는 뒷면이어야 한다');
        }
        seenIp = true;
        log('  고르는 동안 공용 화면의 카드는 모두 뒷면, 폰에는 상대 카드만 보임');
      }
    }
    if (k >= 8 && !turnReload && st.phase === 'bet') {                        // 차례인 폰을 새로고침해도 상대 카드가 다시 보인다
      const p = two.find((x) => x.uid === st.cur);
      turnReload = true;
      await reloadPhone(p);
      assert.ok(Number.isInteger(await p.page.evaluate(() => window.__session.priv.view.see)), '새로고침 뒤에도 상대 카드가 보여야 한다');
      log('  차례인 폰 새로고침 → 상대 카드가 다시 보임');
    }
    if (k === 16) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 22 && !forcedIp && st.phase === 'bet' && await host.$('button:has-text("차례 넘기기")')) {
      forcedIp = true;
      const seq = await host.evaluate(() => window.__engine.s.game.st.seq);
      await host.click('button:has-text("차례 넘기기")');
      await armHost();
      await host.click('.controls.ask button.danger', { timeout: 3000 }).catch(() => {});   // 그 사이 폰이 눌러서 판이 넘어갔으면 버튼이 바뀌어 있다
      if (!(await forceLanded((n) => window.__engine.s.phase !== 'play' || window.__engine.s.game.st.seq > n, seq))) { forcedIp = false; log(SKIPPED); }
      else log('  공용 화면에서 차례 넘기기 → 포기로 처리');
    }
  } });
  assert.equal(r14.rankings.length, 2);
  assert.equal(r14.eliminated.length, 1);
  assert.ok(seenIp && turnReload && forcedIp, '카드가 보이는 곳, 차례인 폰 새로고침, 차례 넘기기를 한 번씩은 봤어야 한다');
  log(`  인디언 포커: ${hands}판, 끝난 모양 ${[...kinds].join('·')}`);
}

// 나인 멘스 모리스: 말을 놓고 옮기고, 밀을 만들면 상대 말을 뗀다. 공용 화면의 시간 초과 처리(그 판 패배)와 새로고침을 본다
{
  const two = pair(6, 14);
  const seenNm = { takes: false, moved: false, flew: false };
  let forcedNm = false, turnReloadNm = false;
  const r15 = await playThrough('나인 멘스 모리스', two, { capSec: 300, shotAt: 40, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; if (!g || g.id !== 'nine-mens-morris') return null; const s = g.st; return { phase: s.phase, gameNo: s.gameNo, ply: s.ply, cur: s.cur === null ? null : s.pids[s.cur], inHand: s.hand[0] + s.hand[1], on: [0, 1].map((x) => s.board.filter((y) => y === x).length), took: s.log.some((m) => m.take !== null), hist: s.history.length }; }).catch(() => null);
    if (!st) return;
    if (st.took) seenNm.takes = true;
    if (st.phase === 'play' && st.inHand === 0 && st.ply > 18) seenNm.moved = true;
    if (st.phase === 'play' && st.inHand === 0 && st.on.includes(3)) seenNm.flew = true;
    if (k === 15) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 25 && !turnReloadNm && st.phase === 'play' && st.cur) {
      const p = two.find((x) => x.uid === st.cur);
      turnReloadNm = true;
      await reloadPhone(p);
      await p.page.waitForSelector('.nm-board .nm-pt');
      log('  차례인 폰 새로고침 → 같은 차례에서 다시 고름');
    }
    if (!forcedNm && st.phase === 'play' && st.gameNo === 1 && st.ply >= 22 && await host.$('button:has-text("시간 초과로 처리")')) {
      forcedNm = true;
      await host.click('button:has-text("시간 초과로 처리")');
      assert.equal(await host.evaluate(() => window.__engine.s.game.st.history.length), st.hist, '한 번 눌러서는 처리되지 않는다');
      await armHost();
      await host.click('.controls.ask button.danger');
      if (!(await forceLanded((n) => { const g = window.__engine.s.game; return !!g && g.st.history.length > n; }, st.hist))) { forcedNm = false; log(SKIPPED); }
      else {
        const res = await host.evaluate(() => { const s = window.__engine.s.game.st; return { why: s.res.why, win: s.pids[s.res.win] }; });
        assert.equal(res.why, 'time');
        assert.notEqual(res.win, st.cur, '차례였던 사람이 그 판을 진다');
        log('  공용 화면에서 시간 초과로 처리 → 차례였던 사람이 첫 판을 짐');
      }
    }
  } });
  assert.equal(r15.rankings.length, 2);
  assert.equal(r15.eliminated.length, 1);
  assert.ok(/승리 · 2 대 [01]/.test(r15.rankings[0].label), r15.rankings[0].label);
  assert.ok(forcedNm && turnReloadNm, '시간 초과 처리와 차례인 폰 새로고침을 한 번씩은 해 봤어야 한다');
  assert.ok(seenNm.moved, '옮기는 단계까지 갔어야 한다');
  log(`  나인 멘스 모리스: ${r15.note}, 밀로 말을 뗀 적 ${seenNm.takes ? '있음' : '없음'}, 세 개로 날아다닌 적 ${seenNm.flew ? '있음' : '없음'}`);
}

// 힛스테이: 공용 화면에는 공개한 한 장과 더 받은 카드만 보이고, 가린 두 장은 그 사람의 폰에만 보인다. 차례 넘기기(포기·멈춤으로 처리)와 새로고침을 본다
{
  const five = N >= 6 ? phones.slice(1, 6) : phones.slice(0, Math.min(5, N));
  const num = (c) => (c < 0 ? `−${-c}` : String(c));
  let seenHs = false, forcedHs = false, turnReloadHs = false, handsHs = 0;
  const whys = new Set();
  const r16 = await playThrough('힛스테이', five, { capSec: 300, shotAt: 30, chaos: async (k) => {
    const read = () => host.evaluate(() => { const g = window.__engine.s.game; if (!g || g.id !== 'hit-stay') return null; const s = g.st; return { phase: s.phase, hand: s.hand, k: s.k, cur: s.cur, seats: s.seats, cards: s.cards, pick: s.pick, why: s.show && s.show.why, seq: s.seq }; }).catch(() => null);
    const st = await read();
    if (!st) return;
    handsHs = Math.max(handsHs, st.hand);
    if (st.why) whys.add(st.why);
    const turn = st.phase === 'bet' || st.phase === 'hit';
    if (!seenHs && turn) {
      await sleep(80);                                                       // 화면이 방금 바뀐 상태를 다 그릴 때까지
      const rows = await host.$$eval('.hs-seats li', (els) => els.map((li) => [...li.querySelectorAll('.hs-card')].map((c) => (c.classList.contains('back') ? '?' : c.textContent.trim()))));
      const again = await read();
      if (again && again.phase === st.phase && again.hand === st.hand && again.k === st.k) {   // 보는 사이에 차례가 넘어갔으면 다음에 다시 본다
        again.seats.forEach((id, i) => {
          const c = again.cards[id];
          assert.deepEqual(rows[i], c ? [num(c[again.pick[id]]), '?', '?', ...c.slice(3).map(num)] : [], '공용 화면에는 공개한 한 장과 더 받은 카드만 보여야 한다');
        });
        assert.ok(!/"cards":/.test(await host.evaluate(() => JSON.stringify(window.__engine.pub.game.view))), '공용 정보에 가린 카드가 없어야 한다');
        let ok = true;
        for (const p of five) {
          if (!again.cards[p.uid]) continue;
          const want = JSON.stringify(again.cards[p.uid].map(num));
          const got = await p.page.waitForFunction((w) => JSON.stringify([...document.querySelectorAll('.hs-mine .hs-card')].map((e) => e.textContent.trim())) === w, want, { timeout: 4000 }).then(() => true, () => false);
          const now = await read();
          if (!now || now.hand !== again.hand || now.k !== again.k) { ok = false; break; }   // 기다리는 사이에 차례가 넘어갔다
          assert.ok(got, '내 폰에는 내 카드가 모두 보여야 한다');
          assert.deepEqual(await p.page.evaluate(() => window.__session.priv.view.cards), again.cards[p.uid]);
        }
        if (ok) { seenHs = true; log('  공용 화면에는 공개한 한 장과 더 받은 카드만, 각자의 폰에는 자기 카드가 모두 보임'); }
      }
    }
    if (k >= 12 && !turnReloadHs && turn && st.cur) {                         // 차례인 폰을 새로고침해도 내 카드가 다시 보인다
      const p = five.find((x) => x.uid === st.cur);
      turnReloadHs = true;
      await reloadPhone(p);
      await p.page.waitForFunction(() => window.__session.priv && window.__session.priv.view && window.__session.priv.view.cards && document.querySelector('.hs-seats'));
      log('  차례인 폰 새로고침 → 내 카드가 다시 보임');
    }
    if (k === 20) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 26 && !forcedHs && turn && await host.$('button:has-text("차례 넘기기")')) {
      forcedHs = true;
      await host.click('button:has-text("차례 넘기기")');
      await armHost();
      await host.click('.controls.ask button.danger', { timeout: 3000 }).catch(() => {});   // 그 사이 폰이 눌러서 차례가 넘어갔으면 버튼이 바뀌어 있다
      if (!(await forceLanded((b) => { const g = window.__engine.s.game; return window.__engine.s.phase !== 'play' || !g || g.st.k !== b.k || g.st.hand !== b.hand || g.st.seq !== b.seq; }, { hand: st.hand, k: st.k, seq: st.seq }))) { forcedHs = false; log(SKIPPED); }
      else log('  공용 화면에서 차례 넘기기 → 포기 또는 멈춤으로 처리');
    }
  } });
  assert.equal(r16.rankings.length, five.length);
  assert.equal(r16.eliminated.length, five.length === 5 ? 1 : 0);
  assert.ok(seenHs && turnReloadHs && forcedHs, '카드가 보이는 곳, 차례인 폰 새로고침, 차례 넘기기를 한 번씩은 봤어야 한다');
  log(`  힛스테이: ${handsHs}판, 판이 끝난 모양 ${[...whys].join('·')}`);
}

// 저격 홀덤: 손패는 각자의 폰에만 보이고 공용 화면에는 뒷면만 나온다. 차례인 폰 새로고침, 공용 화면 새로고침, 차례 넘기기를 본다
if (N >= 3) {
  const five = phones.slice(0, Math.min(5, N));
  let seenSh = false, forcedSh = false, turnReloadSh = false, handsSh = 0, gaveSh = false;
  const kindsSh = new Set();
  const r16 = await playThrough('저격 홀덤', five, { capSec: 300, shotAt: 10, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; return g && g.id === 'sniper-holdem' ? { phase: g.st.phase, hand: g.st.hand, k: g.st.k, cur: g.st.cur, hole: g.st.hole, inHand: g.st.inHand, kind: g.st.show && g.st.show.kind } : null; }).catch(() => null);
    if (!st) return;
    handsSh = Math.max(handsSh, st.hand);
    if (st.kind) kindsSh.add(st.kind);
    if (st.phase === 'give') gaveSh = true;
    if (!seenSh && st.phase === 'bet') {                                     // 고르는 동안: 공용 화면의 손패는 모두 뒷면, 폰에는 내 손패만
      const faces = await host.$$eval('.sh-seat .sh-hole .sh-card', (els) => els.map((e) => e.className));
      const again = await host.evaluate(() => { const s = window.__engine.s.game.st; return { phase: s.phase, hand: s.hand, k: s.k }; });
      if (again.phase === 'bet' && again.hand === st.hand && again.k === st.k) {   // 보는 사이에 차례가 넘어갔으면 다음에 다시 본다
        assert.ok(faces.length === st.inHand.length * 2 && faces.every((c) => /back/.test(c)), '패를 열기 전에는 공용 화면의 손패가 모두 뒷면이어야 한다');
        assert.ok(!/hole/.test(await host.evaluate(() => JSON.stringify(window.__engine.pub.game.view))), '패를 열기 전에는 공용 정보에 손패가 없어야 한다');
        for (const p of five) {
          const mine = await p.page.evaluate(() => ({ hole: window.__session.priv.view.hole, hand: window.__session.pub.game.view.hand, faces: [...document.querySelectorAll('.sh-mine .sh-card')].map((e) => e.textContent.trim()) }));
          if (mine.hand !== st.hand) return;
          assert.deepEqual(mine.hole, st.hole[p.uid], '내 폰에는 내 손패가 보여야 한다');
          assert.deepEqual(mine.faces, st.hole[p.uid].map(String));
        }
        seenSh = true;
        log('  고르는 동안 공용 화면의 손패는 모두 뒷면, 폰에는 자기 손패만 보임');
      }
    }
    if (k >= 8 && !turnReloadSh && st.phase === 'bet') {                      // 차례인 폰을 새로고침해도 내 손패가 다시 보인다
      const p = five.find((x) => x.uid === st.cur);
      turnReloadSh = true;
      await reloadPhone(p);
      assert.equal((await p.page.evaluate(() => window.__session.priv.view.hole || [])).length, 2, '새로고침 뒤에도 내 손패가 보여야 한다');
      log('  차례인 폰 새로고침 → 내 손패가 다시 보임');
    }
    if (k === 16) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 22 && !forcedSh && (st.phase === 'bet' || st.phase === 'snipe') && await host.$('button:has-text("차례 넘기기")')) {
      forcedSh = true;
      const key = await host.evaluate(() => { const s = window.__engine.s.game.st; return `${s.hand}:${s.k}:${s.seq}`; });
      await host.click('button:has-text("차례 넘기기")');
      await armHost();
      await host.click('.controls.ask button.danger', { timeout: 3000 }).catch(() => {});   // 그 사이 폰이 눌러서 차례가 넘어갔으면 버튼이 바뀌어 있다
      if (!(await forceLanded((was) => { const e = window.__engine.s; if (e.phase !== 'play') return true; const s = e.game.st; return `${s.hand}:${s.k}:${s.seq}` !== was; }, key))) { forcedSh = false; log(SKIPPED); }
      else log('  공용 화면에서 차례 넘기기 → 포기(저격이면 지나감)로 처리');
    }
  } });
  assert.equal(r16.rankings.length, five.length);
  assert.equal(r16.eliminated.length, 1);
  assert.equal(r16.rankings.filter((r) => r.rank === 1).length, five.length - 1, '한 명만 빼고 모두 생존한다');
  assert.ok(seenSh && turnReloadSh && forcedSh, '손패가 보이는 곳, 차례인 폰 새로고침, 차례 넘기기를 한 번씩은 봤어야 한다');
  log(`  저격 홀덤: ${handsSh}판, 끝난 모양 ${[...kindsSh].join('·')}, 남는 칩 나누기 ${gaveSh ? '있음' : '없음'}`);
}

// 수식의 탑: 부르기, 낮춰 부르기, 보여 주기. 문제를 낸 수순은 문제가 끝나기 전에는 공용 정보에 없고 끝나면 공개된다. 보여 주는 폰 새로고침, 공용 화면 새로고침, 시간 초과 처리를 본다
if (N >= 3) {
  const three = phones.slice(N - 3);
  let hiddenFt = false, solFt = false, forcedFt = false, demoReloadFt = false, problemsFt = 0;
  const whysFt = new Set();
  const r17 = await playThrough('수식의 탑', three, { capSec: 300, shotAt: 10, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; if (!g || g.id !== 'formula-tower') return null; const s = g.st; return { phase: s.phase, no: s.no, by: s.demo && s.demo.by, done: s.demo ? s.demo.moves.length : 0, why: s.last && s.last.why }; }).catch(() => null);
    if (!st) return;
    problemsFt = Math.max(problemsFt, st.no);
    if (st.why) whysFt.add(st.why);
    if (['bid', 'under', 'demo'].includes(st.phase) && !hiddenFt) {
      const pub = await host.evaluate(() => JSON.stringify(window.__engine.pub.game.view));
      assert.ok(!/"sol"/.test(pub), '문제가 끝나기 전에는 문제를 낸 수순이 공용 정보에 없어야 한다');
      hiddenFt = true;
    }
    if (st.phase === 'show' && !solFt && /이 문제를 낼 때 둔 수|매뉴얼 부록의 풀이/.test(await host.textContent('.ft-cols aside').catch(() => ''))) { solFt = true; log('  문제가 끝나면 공용 화면에 문제를 낸 수순이 나옴'); }
    if (k === 12) { await reloadHost(); log('  공용 화면 새로고침 → 같은 문제에서 이어짐'); }
    if (!demoReloadFt && st.phase === 'demo') {                             // 보여 주는 폰을 새로고침해도 같은 차례에서 다시 옮긴다
      const p = three.find((x) => x.uid === st.by);
      demoReloadFt = true;
      await reloadPhone(p);
      await p.page.waitForSelector('.ft-towers button.ft-b, .ft-target');
      log('  보여 주는 폰 새로고침 → 같은 차례에서 다시 고름');
    }
    if (k >= 20 && !forcedFt && st.phase === 'demo' && await host.$('button:has-text("시간 초과로 처리")')) {
      const no = st.no;
      forcedFt = true;
      await host.click('button:has-text("시간 초과로 처리")');
      await armHost();
      await host.click('.controls.ask button.danger', { timeout: 3000 }).catch(() => {});   // 그 사이 다 옮겼으면 버튼이 바뀌어 있다
      if (!(await forceLanded((n) => { const e = window.__engine.s; return e.phase !== 'play' || e.game.st.phase !== 'demo' || e.game.st.no !== n; }, no))) { forcedFt = false; log(SKIPPED); }
      else log('  공용 화면에서 시간 초과로 처리 → 보여 주던 사람의 실패');
    }
  } });
  assert.equal(r17.rankings.length, 3);
  assert.equal(r17.eliminated.length, 1);
  assert.equal(r17.rewards.length, 1, '1위에게 피스 3개');
  assert.ok(hiddenFt && solFt && demoReloadFt && forcedFt, '수순이 숨는 것과 공개되는 것, 보여 주는 폰 새로고침, 시간 초과 처리를 한 번씩은 봤어야 한다');
  log(`  수식의 탑: ${problemsFt}문제, 문제가 끝난 모양 ${[...whysFt].join('·')}`);
}

// 레이저 장기: 말을 옮기거나 돌리면 빛이 나간다. 폰마다 내 편이 아래에 오는지, 빛이 그려지는지, 새로고침과 공용 화면의 시간 초과 처리(차례인 사람이 짐)를 본다
{
  const two = pair(5, 13);
  const seenLj = { beam: false, removed: false, flip: false };
  let forcedLj = false, turnReloadLj = false;
  const r16 = await playThrough('레이저 장기', two, { capSec: 300, shotAt: 30, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; if (!g || g.id !== 'laser-janggi') return null; const s = g.st; return { phase: s.phase, ply: s.ply, cur: s.cur === null ? null : s.pids[s.cur], removed: !!s.last && s.last.removed.length > 0 }; }).catch(() => null);
    if (!st) return;
    if (st.removed) seenLj.removed = true;
    if (!seenLj.flip && st.phase === 'play') {                           // 검은 편 폰은 A8이, 흰 편 폰은 H1이 왼쪽 위에 온다(내 발사대가 왼쪽 아래)
      const corners = await Promise.all(two.map((p) => p.page.evaluate(() => { const s = window.__session; const c = document.querySelector('.lj-c'); return s.priv && s.priv.view && c ? [s.priv.view.side, c.getAttribute('data-cell')] : null; }).catch(() => null)));
      if (corners.every(Boolean)) { for (const [side, first] of corners) assert.equal(first, side ? 'H1' : 'A8', '폰의 판은 내 편이 아래에 와야 한다'); seenLj.flip = true; }
    }
    if (!seenLj.beam && st.phase === 'play' && st.ply > 0) seenLj.beam = (await host.$('.lj-beam .core')) !== null && (await two[0].page.$('.lj-beam .core, .lj-c.sel, .lj-c.leaving')) !== null;
    if (k === 15) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 25 && !turnReloadLj && st.phase === 'play' && st.cur) {
      const p = two.find((x) => x.uid === st.cur);
      turnReloadLj = true;
      await reloadPhone(p);
      await p.page.waitForSelector('.lj-board .lj-c');
      log('  차례인 폰 새로고침 → 같은 차례에서 다시 고름');
    }
    if (!forcedLj && st.phase === 'play' && st.ply >= 40 && await host.$('button:has-text("시간 초과로 처리")')) {
      forcedLj = true;
      await host.click('button:has-text("시간 초과로 처리")');
      assert.equal(await host.evaluate(() => window.__engine.s.phase), 'play', '한 번 눌러서는 처리되지 않는다');
      await armHost();
      await host.click('.controls.ask button.danger', { timeout: 3000 }).catch(() => {});   // 그 사이 폰이 두었으면 확인 줄이 사라져 버튼이 없다
      if (!(await forceLanded(() => { const e = window.__engine.s; return e.phase !== 'play' || !e.game || e.game.st.phase === 'over'; }))) { forcedLj = false; log('  시간 초과로 처리하려던 사이 폰이 먼저 뒀거나 누른 것이 화면이 바뀌는 순간이라 빠짐 → 다음에 다시'); return; }
      log('  공용 화면에서 시간 초과로 처리 → 차례였던 사람이 짐');
    }
  } });
  assert.equal(r16.rankings.length, 2);
  assert.equal(r16.eliminated.length, 1);
  assert.ok(/^승리 \(/.test(r16.rankings[0].label), r16.rankings[0].label);
  assert.ok(seenLj.flip && seenLj.beam, '폰의 판 방향과 빛 그림을 한 번씩은 봤어야 한다');
  log(`  레이저 장기: ${r16.rankings[0].label}, ${r16.note}, 빛에 맞아 사라진 말 ${seenLj.removed ? '있음' : '없음'}, 시간 초과 처리 ${forcedLj ? '함' : '하기 전에 끝남'}, 차례인 폰 새로고침 ${turnReloadLj ? '함' : '하기 전에 끝남'}`);
}

// 양면포커: 공용 화면과 상대 폰에는 앞면만 보이고 뒷면은 자기 폰에만 보인다. 차례 넘기기(포기나 공개로 처리)와 새로고침을 본다
{
  const two = pair(6, 14);
  let seenDp = false, forcedDp = false, turnReloadDp = false, handsDp = 0;
  const kindsDp = new Set();
  const r17 = await playThrough('양면포커', two, { capSec: 300, shotAt: 6, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; return g && g.id === 'double-sided-poker' ? { phase: g.st.phase, hand: g.st.hand, k: g.st.k, cur: g.st.cur, pids: g.st.pids, card: g.st.card, kind: g.st.show && (g.st.show.kind + (g.st.show.dbl ? '(양면)' : '')) } : null; }).catch(() => null);
    if (!st) return;
    handsDp = Math.max(handsDp, st.hand);
    if (st.kind) kindsDp.add(st.kind);
    if (!seenDp && st.phase === 'bet') {                                     // 고르는 동안: 공용 화면에는 두 앞면만, 폰에는 내 뒷면까지
      const faces = await host.$$eval('.dp-card', (els) => els.map((e) => e.textContent.trim()));
      const again = await host.evaluate(() => { const s = window.__engine.s.game.st; return { phase: s.phase, hand: s.hand, k: s.k }; });
      if (again.phase === 'bet' && again.hand === st.hand && again.k === st.k) {   // 보는 사이에 판이 넘어갔으면 다음에 다시 본다
        const [a, b] = st.pids;
        assert.deepEqual(faces, [String(st.card[a].f), '?', String(st.card[b].f), '?'], '공용 화면에는 두 앞면만 보이고 뒷면은 가려져 있어야 한다');
        assert.ok(!/"b":/.test(await host.evaluate(() => JSON.stringify(window.__engine.pub.game.view))), '공개 전에는 공용 정보에 뒷면 숫자가 없어야 한다');
        for (const p of two) {
          const mine = await p.page.evaluate(() => ({ f: window.__session.priv.view.f, b: window.__session.priv.view.b, hand: window.__session.pub.game.view.hand, faces: [...document.querySelectorAll('.dp-card')].map((e) => [e.textContent.trim(), e.className]) }));
          if (mine.hand !== st.hand) return;
          assert.deepEqual([mine.f, mine.b], [st.card[p.uid].f, st.card[p.uid].b], '내 폰에는 내 카드의 앞뒤가 보여야 한다');
          assert.equal(mine.faces.filter(([, c]) => /\bseen\b/.test(c)).map(([t]) => t).join(), String(st.card[p.uid].b), '내 뒷면은 내 폰에만 보인다');
          assert.equal(mine.faces.filter(([, c]) => /\bback\b/.test(c)).length, 1, '상대 뒷면은 가려져 있어야 한다');
        }
        seenDp = true;
        log('  고르는 동안 공용 화면에는 두 앞면만, 폰에는 내 뒷면까지 보임');
      }
    }
    if (k >= 8 && !turnReloadDp && st.phase === 'bet') {                      // 차례인 폰을 새로고침해도 내 뒷면이 다시 보인다
      const p = two.find((x) => x.uid === st.cur);
      turnReloadDp = true;
      await reloadPhone(p);
      assert.ok(Number.isInteger(await p.page.evaluate(() => window.__session.priv.view.b)), '새로고침 뒤에도 내 뒷면이 보여야 한다');
      log('  차례인 폰 새로고침 → 내 뒷면이 다시 보임');
    }
    if (k === 16) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 22 && !forcedDp && (st.phase === 'bet' || st.phase === 'answer') && await host.$('button:has-text("차례 넘기기")')) {
      forcedDp = true;
      const seq = await host.evaluate(() => window.__engine.s.game.st.seq);
      await host.click('button:has-text("차례 넘기기")');
      await armHost();
      await host.click('.controls.ask button.danger', { timeout: 3000 }).catch(() => {});   // 그 사이 폰이 눌러서 판이 넘어갔으면 버튼이 바뀌어 있다
      if (!(await forceLanded((n) => window.__engine.s.phase !== 'play' || window.__engine.s.game.st.seq > n, seq))) { forcedDp = false; log(SKIPPED); }
      else log('  공용 화면에서 차례 넘기기 → 포기(양면 선언에 답할 차례였으면 공개)로 처리');
    }
  } });
  assert.equal(r17.rankings.length, 2);
  assert.equal(r17.eliminated.length, 1);
  assert.ok(seenDp, '카드가 보이는 곳을 한 번은 봤어야 한다');
  log(`  양면포커: ${handsDp}판, 끝난 모양 ${[...kindsDp].join('·')}, 차례인 폰 새로고침 ${turnReloadDp ? '함' : '하기 전에 끝남'}, 차례 넘기기 ${forcedDp ? '함' : '하기 전에 끝남'}`);
}

// 모노레일: 모양을 고르고 칸을 눌러 철로를 깔고 놓는다. 불가능 선언과 증명, 새로고침과 공용 화면의 시간 초과 처리를 본다
{
  const two = pair(7, 15);
  const seenMr = { board: false, claim: false, kinds: new Set() };
  let forcedMr = false, turnReloadMr = false;
  const r18 = await playThrough('모노레일', two, { capSec: 240, shotAt: 10, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; if (!g || g.id !== 'monorail') return null; const s = g.st; return { phase: s.phase, n: s.n, cur: s.cur === null ? null : s.pids[s.cur], tiles: s.tiles.length, claim: !!s.claim }; }).catch(() => null);
    if (!st) return;
    if (st.claim) seenMr.claim = true;
    if (!seenMr.board && st.phase === 'play') {                           // 공용 화면과 폰에 같은 타일 수가 그려진다(역 두 칸 포함)
      const counts = [await host.$$eval('.mr-c.on:not(.new)', (els) => els.length), ...await Promise.all(two.map((p) => p.page.$$eval('.mr-c.on:not(.new)', (els) => els.length).catch(() => -1)))];
      const again = await host.evaluate(() => window.__engine.s.game.st.tiles.length).catch(() => -1);
      if (again === st.tiles && counts.every((c) => c === st.tiles)) { seenMr.board = true; log(`  공용 화면과 두 폰에 타일 ${st.tiles}칸이 같게 그려짐(역 2칸 포함)`); }
    }
    if (k === 12) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 6 && !turnReloadMr && st.phase === 'play' && st.cur) {
      const p = two.find((x) => x.uid === st.cur);
      turnReloadMr = true;
      await reloadPhone(p);
      await p.page.waitForSelector('.mr-board .mr-c');
      log('  차례인 폰 새로고침 → 깔던 것은 지워지고 같은 차례에서 다시 고름');
    }
    if (k >= 30 && !forcedMr && (st.phase === 'play' || st.phase === 'prove') && await host.$('button:has-text("시간 초과로 처리")')) {
      forcedMr = true;
      await host.click('button:has-text("시간 초과로 처리")');
      assert.equal(await host.evaluate(() => window.__engine.s.phase), 'play', '한 번 눌러서는 처리되지 않는다');
      await armHost();
      await host.click('.controls.ask button.danger', { timeout: 3000 }).catch(() => {});   // 그 사이 폰이 놓았으면 확인 줄이 사라져 버튼이 없다
      if (!(await forceLanded(() => { const e = window.__engine.s; return e.phase !== 'play' || !e.game || e.game.st.phase === 'over'; }))) { forcedMr = false; log('  시간 초과로 처리하려던 사이 폰이 먼저 움직였거나 누른 것이 화면이 바뀌는 순간이라 빠짐 → 다음에 다시'); return; }
      log('  공용 화면에서 시간 초과로 처리 → 차례인 사람이 짐(증명 중이면 선언한 사람이 이김)');
    }
  } });
  assert.equal(r18.rankings.length, 2);
  assert.equal(r18.eliminated.length, 1);
  assert.ok(seenMr.board, '공용 화면과 폰의 판을 한 번은 맞춰 봤어야 한다');
  log(`  모노레일: ${r18.rankings[0].label}, ${r18.note}, 불가능 선언 ${seenMr.claim ? '있음' : '없음'}, 차례인 폰 새로고침 ${turnReloadMr ? '함' : '하기 전에 끝남'}, 시간 초과 처리 ${forcedMr ? '함' : '하기 전에 끝남'}`);
}

// 포인트 오목: 점을 눌러 세 점을 고르고, −·+로 금액을 맞춰 건다. 한 사람만 낸 동안 상대 폰에 금액이 가지 않는지, 판이 같게 그려지는지, 새로고침과 공용 화면의 시간 초과 처리를 본다
{
  const two = pair(9, 16);
  const seenPo = { board: false, hidden: false };
  let forcedPo = false, turnReloadPo = false;
  const r19 = await playThrough('포인트 오목', two, { capSec: 300, shotAt: 30, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; if (!g || g.id !== 'point-omok') return null; const s = g.st; return { phase: s.phase, seq: s.seq, picker: s.pids[s.picker], sent: s.bids.map((b, i) => (b ? s.pids[i] : null)).filter(Boolean), stones: s.board.filter((c) => c !== null).length }; }).catch(() => null);
    if (!st) return;
    if (!seenPo.board && st.phase === 'pick' && st.stones > 0) {           // 공용 화면과 두 폰에 같은 수의 돌이 그려진다
      const counts = [await host.$$eval('.po-s', (els) => els.length), ...await Promise.all(two.map((p) => p.page.$$eval('.po-s', (els) => els.length).catch(() => -1)))];
      const again = await host.evaluate(() => window.__engine.s.game.st.board.filter((c) => c !== null).length).catch(() => -1);
      if (again === st.stones && counts.every((c) => c === st.stones)) { seenPo.board = true; log(`  공용 화면과 두 폰에 돌 ${st.stones}개가 같게 그려짐`); }
    }
    if (!seenPo.hidden && st.phase === 'bid' && st.sent.length === 1) {   // 한 사람만 냈을 때: 낸 사람 폰에는 내 금액, 상대 폰과 공개 정보에는 없다
      const sender = two.find((p) => p.uid === st.sent[0]), other = two.find((p) => p.uid !== st.sent[0]);
      const [mine, theirs, pub] = await Promise.all([
        sender.page.evaluate(() => window.__session.priv && window.__session.priv.view.bid),
        other.page.evaluate(() => window.__session.priv && window.__session.priv.view.bid),
        other.page.evaluate(() => JSON.stringify(Object.keys(window.__session.pub.game.view))),
      ]).catch(() => [null, 'x', '']);
      const still = await host.evaluate((n) => window.__engine.s.game.st.seq === n && window.__engine.s.game.st.bids.filter(Boolean).length === 1, st.seq).catch(() => false);
      if (still && Array.isArray(mine) && theirs === null && !JSON.parse(pub || '[]').includes('bids')) { seenPo.hidden = true; log(`  한 사람만 낸 동안: 낸 사람 폰에만 ${mine.join('·')}, 상대 폰과 공개 정보에는 없음`); }
    }
    if (k === 14) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 8 && !turnReloadPo && st.phase === 'pick') {
      const p = two.find((x) => x.uid === st.picker);
      turnReloadPo = true;
      await reloadPhone(p);
      await p.page.waitForSelector('.po-board .po-p');
      log('  고르는 폰 새로고침 → 누르던 점은 지워지고 같은 판에서 다시 고름');
    }
    if (k >= 24 && !forcedPo && (st.phase === 'pick' || st.phase === 'bid') && await host.$('button:has-text("시간 초과로 처리")')) {
      await host.click('button:has-text("시간 초과로 처리")');
      assert.equal(await host.evaluate((n) => window.__engine.s.game.st.seq, st.seq), st.seq, '한 번 눌러서는 처리되지 않는다');
      forcedPo = await confirmTimeout(st.seq);
      if (!forcedPo) return;
      log(`  공용 화면에서 시간 초과로 처리 → ${st.phase === 'pick' ? '앱이 첫 세 점을 고름' : '안 낸 사람은 1·1·1'}`);
    }
  } });
  assert.equal(r19.rankings.length, 2);
  assert.equal(r19.eliminated.length, 1);
  assert.ok(seenPo.board, '공용 화면과 폰의 판을 한 번은 맞춰 봤어야 한다');
  log(`  포인트 오목: ${r19.rankings[0].label}, ${r19.note}, 한 사람만 낸 동안 금액 숨김 ${seenPo.hidden ? '확인' : '확인 못 함'}, 고르는 폰 새로고침 ${turnReloadPo ? '함' : '하기 전에 끝남'}, 시간 초과 처리 ${forcedPo ? '함' : '하기 전에 끝남'}`);
}

// 카드 장기: 카드를 눌러 순서를 짜고 잠근 뒤, 말과 갈 칸을 눌러 둔다. 위편 폰은 판이 뒤집히는지, 열지 않은 카드 순서가 상대 폰에 가지 않는지,
// 공용 화면의 시간 초과 처리(상대가 대신 고름)와 새로고침을 본다
{
  const two = pair(10, 2);
  const seenCj = { flip: false, hidden: false, assist: false, rearrange: false };
  let forcedCj = false, turnReloadCj = false;
  const r20 = await playThrough('카드 장기', two, { capSec: 300, shotAt: 20, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; if (!g || g.id !== 'card-janggi') return null; const s = g.st; return { phase: s.phase, seq: s.seq, turn: s.pids[s.turn], round: s.round, need: s.need.map((i) => s.pids[i]), deck: s.deck.map((d) => d.slice()), pids: s.pids, last: s.last && s.last.by }; }).catch(() => null);
    if (!st) return;
    if (st.phase === 'assist') seenCj.assist = true;
    if (st.phase === 'arrange' && st.need.length === 1) seenCj.rearrange = true;
    if (!seenCj.flip && (st.phase === 'play' || st.phase === 'arrange')) {     // 위편 폰은 판 맨 위가 1행, 아래편 폰과 공용 화면은 맨 위가 6행
      const top = await Promise.all([host, ...two.map((p) => p.page)].map((pg) => pg.$eval('.cj-board .cj-c', (e) => e.dataset.cell).catch(() => null)));
      const up = two.map((p) => st.pids.indexOf(p.uid));
      if (top.every(Boolean)) { assert.deepEqual(top, ['A6', ...up.map((side) => (side === 1 ? 'E1' : 'A6'))]); seenCj.flip = true; log('  위편 폰에서는 판이 180도 돌아 내 말이 아래에 옴'); }
    }
    if (!seenCj.hidden && st.phase === 'play' && st.deck.some((d) => d.length >= 2)) {   // 열지 않은 카드 순서: 내 폰에만 있고 상대 폰의 공개 정보에는 없다
      const side = st.deck.findIndex((d) => d.length >= 2);
      const owner = two.find((p) => p.uid === st.pids[side]), other = two.find((p) => p.uid !== st.pids[side]);
      const [mine, pub] = await Promise.all([owner.page.evaluate(() => window.__session.priv && window.__session.priv.view.deck), other.page.evaluate(() => JSON.stringify(window.__session.pub.game.view))]).catch(() => [null, '']);
      const now = await host.evaluate((n) => window.__engine.s.game.st.seq === n, st.seq).catch(() => false);
      if (now && JSON.stringify(mine) === JSON.stringify(st.deck[side]) && pub && !JSON.parse(pub).deck && !pub.includes(JSON.stringify(st.deck[side]))) { seenCj.hidden = true; log(`  열지 않은 카드 ${mine.length}장의 순서는 그 사람 폰에만 있고 상대 폰의 공개 정보에는 없음`); }
    }
    if (k === 16) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 6 && !turnReloadCj && st.phase === 'play') {
      const p = two.find((x) => x.uid === st.turn);
      turnReloadCj = true;
      await reloadPhone(p);
      await p.page.waitForSelector('.cj-board .cj-c');
      log('  둘 차례인 폰 새로고침 → 고르던 것은 지워지고 같은 차례에서 다시 고름');
    }
    if (k >= 12 && !forcedCj && st.phase === 'play' && await host.$('button:has-text("시간 초과로 처리")')) {
      await host.click('button:has-text("시간 초과로 처리")');
      assert.equal(await host.evaluate(() => window.__engine.s.game.st.phase), 'play', '한 번 눌러서는 처리되지 않는다');
      forcedCj = await confirmTimeout(st.seq);
      if (!forcedCj) return;
      log('  공용 화면에서 시간 초과로 처리 → 상대 폰에서 대신 고름');
    }
  } });
  assert.equal(r20.rankings.length, 2);
  assert.equal(r20.eliminated.length, 1);
  assert.ok(seenCj.flip, '위편 폰의 판이 뒤집히는지 한 번은 봤어야 한다');
  log(`  카드 장기: ${r20.rankings[0].label}, ${r20.note}, 열지 않은 순서 숨김 ${seenCj.hidden ? '확인' : '확인 못 함'}, 혼자 다시 짜기 ${seenCj.rearrange ? '있음' : '없음'}, 대신 고르기 ${seenCj.assist ? '있음' : '없음'}, 둘 차례 폰 새로고침 ${turnReloadCj ? '함' : '하기 전에 끝남'}, 시간 초과 처리 ${forcedCj ? '함' : '하기 전에 끝남'}`);
}

// 컬러 링크: 글자를 고르고 빈칸을 눌러 표식을 놓는다. 불가능 선언과 길 그리기 증명, 진 사람의 먼저/나중 고르기,
// 공용 화면과 폰에 같은 표식이 그려지는지, 새로고침과 공용 화면의 시간 초과 처리를 본다
{
  const two = pair(11, 4);
  const seenCl = { board: false, claim: false, choose: false, whys: new Set() };
  let forcedCl = false, turnReloadCl = false;
  const r21 = await playThrough('컬러 링크', two, { capSec: 420, shotAt: 20, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine.s.game; if (!g || g.id !== 'color-link') return null; const s = g.st; return { phase: s.phase, seq: s.seq, turn: s.pids[s.turn], tokens: s.board.filter(Boolean).length, claim: !!s.claim, whys: s.rounds.map((r) => r.why) }; }).catch(() => null);
    if (!st) return;
    if (st.claim) seenCl.claim = true;
    if (st.phase === 'choose') seenCl.choose = true;
    for (const w of st.whys) seenCl.whys.add(w);
    if (!seenCl.board && st.phase === 'play' && st.tokens >= 3) {          // 공용 화면과 두 폰에 같은 수의 표식이 그려진다(폰에서 미리 깐 것은 빼고)
      const counts = [await host.$$eval('.cl-board .cl-t:not(.new)', (els) => els.length), ...await Promise.all(two.map((p) => p.page.$$eval('.cl-board .cl-t:not(.new)', (els) => els.length).catch(() => -1)))];
      const again = await host.evaluate(() => window.__engine.s.game.st.board.filter(Boolean).length).catch(() => -1);
      if (again === st.tokens && counts.every((c) => c === st.tokens)) { seenCl.board = true; log(`  공용 화면과 두 폰에 표식 ${st.tokens}개가 같게 그려짐`); }
    }
    if (k === 14) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (k >= 6 && !turnReloadCl && st.phase === 'play') {
      const p = two.find((x) => x.uid === st.turn);
      turnReloadCl = true;
      await reloadPhone(p);
      await p.page.waitForSelector('.cl-board .cl-c');
      log('  차례인 폰 새로고침 → 깔던 것은 지워지고 같은 차례에서 다시 고름');
    }
    if (k >= 20 && !forcedCl && st.phase === 'play' && await host.$('button:has-text("시간 초과로 처리")')) {
      await host.click('button:has-text("시간 초과로 처리")');
      assert.equal(await host.evaluate(() => window.__engine.s.game.st.phase), 'play', '한 번 눌러서는 처리되지 않는다');
      forcedCl = await confirmTimeout(st.seq);
      if (!forcedCl) return;
      log('  공용 화면에서 시간 초과로 처리 → 차례인 사람이 그 판을 짐');
    }
  } });
  assert.equal(r21.rankings.length, 2);
  assert.equal(r21.eliminated.length, 1);
  assert.ok(seenCl.board, '공용 화면과 폰의 판을 한 번은 맞춰 봤어야 한다');
  log(`  컬러 링크: ${r21.rankings[0].label}, ${r21.note}, 불가능 선언 ${seenCl.claim ? '있음' : '없음'}, 먼저/나중 고르기 ${seenCl.choose ? '있음' : '없음'}, 판 끝난 까닭 ${[...seenCl.whys].join('·')}, 차례인 폰 새로고침 ${turnReloadCl ? '함' : '하기 전에 끝남'}, 시간 초과 처리 ${forcedCl ? '함' : '하기 전에 끝남'}`);
}

// 평균의 3분의 2: 폰 모두(기본 17명)가 숫자판으로 숫자를 적고 "이 숫자로 확정"을 누른다(10판을 3판으로 줄임).
// 내는 동안 공용 화면 정보에 낸 숫자가 없는지, 공개 때 점이 낸 사람 수만큼 찍히는지, 낸 폰을 새로고침해도 낸 숫자가 다시 보이는지,
// 공용 화면의 "참가자 빼기"로 한 사람을 빼면 그 사람이 순위에서 빠지는지, 공용 화면 새로고침 뒤에도 이어지는지 본다.
if (N >= 8) {
  const seenTt = { hidden: 0, dots: 0, reload: false, drop: null };
  const out = phones[6 % N];                                                 // 둘째 판에 공용 화면에서 뺄 사람
  const r22 = await playThrough('평균의 3분의 2', phones, { capSec: 360, shotAt: 4, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine && window.__engine.s.game; if (!g || g.id !== 'two-thirds') return null; const s = g.st; const h = s.hist[s.hist.length - 1]; return { phase: s.phase, round: s.round, picked: Object.keys(s.picks), n: h ? h.n : null, quit: s.quit }; }).catch(() => null);
    if (!st) return;
    if (st.phase === 'pick' && st.picked.length) {                          // 공용 화면 정보(폰 모두가 받는 것)에 낸 숫자가 없다: 사람마다 냄/안 냄만 있다
      const keys = await host.evaluate(() => [...new Set(window.__engine.pub.game.view.players.flatMap((p) => Object.keys(p)))].sort().join(',')).catch(() => '');
      if (keys) { assert.equal(keys, 'away,done,id,name,quit', '내는 중 공용 화면 정보의 사람 칸'); seenTt.hidden++; }
    }
    if (st.phase === 'show') {                                              // 공개: 수직선의 점(겹친 것은 개수) = 낸 사람 수
      // 공용 화면 새로고침(reloadHost) 바로 뒤에는 엔진 상태는 '공개'인데 화면이 아직 안 그려져 점이 0개로 셀 수 있다
      // (12-14 다른 스레드의 실행에서 "0 대 17"로 한 번 실패, 다시 돌려 통과). 그래서 수직선이 그려질 때까지 잠깐 기다리고,
      // 센 뒤에도 같은 판의 공개 중일 때만 비교한다(세는 사이 다음 판으로 넘어간 경우도 거름). 못 그려졌으면 이번 차례는 건너뛴다.
      const drawn = await host.waitForSelector('.tt-stage .tt-col', { timeout: 3000 }).then(() => true).catch(() => false);
      const dots = drawn ? await host.$$eval('.tt-stage .tt-col', (cols) => cols.reduce((acc, c) => acc + (c.querySelector('.tt-many') ? Number(c.querySelector('.tt-many').textContent) : c.querySelectorAll('.tt-dot').length), 0)).catch(() => -1) : -1;
      const same = await host.evaluate((r) => { const g = window.__engine && window.__engine.s.game; return !!g && g.id === 'two-thirds' && g.st.phase === 'show' && g.st.round === r; }, st.round).catch(() => false);
      if (dots >= 0 && same) { assert.equal(dots, st.n, '점 개수가 낸 사람 수와 같아야 한다'); seenTt.dots++; }
    }
    if (!seenTt.reload && st.phase === 'pick' && st.picked.length) {         // 낸 폰을 새로고침: 낸 숫자가 다시 보이고 숫자판은 없다
      // 공용 화면에서 뺀 사람(out)은 고르지 않는다: 빼기 전에 숫자를 냈으면 picked에 남아 있지만 폰에는 "이 게임에서 빠졌습니다"가 떠서
      // 낸 숫자를 기다리다 30초 시간 초과가 났다(12-14 부활전 작업의 실행에서 한 번). 협력과 배신 쪽은 이미 같은 이유로 뺀다.
      const p = phones.find((x) => st.picked.includes(x.uid) && x.i !== 0 && x.i !== N - 1 && x !== out);
      if (p) {
        const mine = await host.evaluate((uid) => window.__engine.s.game.st.picks[uid], p.uid);
        await reloadPhone(p);
        const still = await host.evaluate((r) => window.__engine.s.game.st.phase === 'pick' && window.__engine.s.game.st.round === r, st.round);
        const shown = still ? await doneTextOrMoved(p, st.round) : null;
        if (shown != null) {
          assert.equal(Number(shown), mine, '새로고침한 폰에 낸 숫자가 다시 보여야 한다');
          assert.equal(await p.page.$('.keypad'), null, '낸 폰에는 숫자판이 없다');
          seenTt.reload = true;
          log(`  낸 폰 새로고침 → 낸 숫자 ${mine}이(가) 다시 보임`);
        }
      }
    }
    if (!seenTt.drop && st.round === 2 && st.phase === 'pick') {            // 공용 화면의 "참가자 빼기" → 이름 → "빼기"(한 번 눌러서는 빠지지 않는다)
      await host.click('button:has-text("참가자 빼기")');
      await host.waitForSelector('.drop-sheet');
      await host.click(`.drop-list button[data-ask*='"${out.uid}"']`);
      await host.waitForSelector('.controls.ask button.danger:has-text("빼기")');
      assert.equal(await host.evaluate((uid) => !!window.__engine.s.game.st.quit[uid], out.uid), false, '이름만 눌러서는 빠지지 않는다');
      await shot(host, 'host-평균의 3분의 2-참가자 빼기 확인');
      await host.click('.controls.ask button.danger:has-text("빼기")');
      await host.waitForFunction((uid) => !!window.__engine.s.game.st.quit[uid], out.uid);
      await out.page.waitForSelector('text=이 게임에서 빠졌습니다');
      seenTt.drop = out;
      log(`  둘째 판에 ${names[out.i]} 님을 공용 화면에서 뺌 → 폰에 "이 게임에서 빠졌습니다"`);
    }
    if (k === 12) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (st.phase === 'show' && st.round === 1 && seenTt.dots === 1) { await shot(host, 'host-평균의 3분의 2-공개'); await shot(phones[0].page, 'phone-평균의 3분의 2-공개'); }
  } });
  assert.ok(seenTt.hidden > 0 && seenTt.dots > 0, '내는 중 정보와 공개 점을 한 번 이상 확인했어야 한다');
  assert.ok(seenTt.drop, '공용 화면에서 한 사람을 뺐어야 한다');
  assert.equal(r22.rankings.length, N - 1);
  assert.deepEqual(r22.unranked.map((r) => r.ids[0]), [out.uid], '뺀 사람은 순위 없음');
  assert.equal(r22.eliminated.length, 0);
  log(`  평균의 3분의 2: 1위 ${r22.rankings[0].name} (${r22.rankings[0].label}), 공개 점 확인 ${seenTt.dots}번, 낸 폰 새로고침 ${seenTt.reload ? '함' : '하기 전에 판이 닫힘'}`);
}

// 혼자 숫자: 폰 모두(기본 17명)가 숫자판 칸을 눌러 고르고 확정한다(10판을 3판으로 줄임).
// 내는 동안 공용 화면 정보에 낸 숫자가 없는지, 공개 막대의 인원 합이 낸 사람 수와 같은지, 낸 폰을 새로고침해도 낸 숫자가 다시 보이는지,
// 공용 화면에서 한 사람을 빼면 순위에서 빠지는지, 공용 화면 새로고침 뒤에도 이어지는지 본다. 동점이 나면 다시 고르기도 화면으로 지나간다.
if (N >= 8) {
  const seenLn = { hidden: 0, bars: 0, reload: false, drop: null, playoff: false };
  const out = phones[5 % N];                                                 // 둘째 판에 공용 화면에서 뺄 사람
  const r23 = await playThrough('혼자 숫자', phones, { capSec: 420, shotAt: 4, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine && window.__engine.s.game; if (!g || g.id !== 'lone-number') return null; const s = g.st; const h = s.hist[s.hist.length - 1]; return { phase: s.phase, round: s.round, picked: Object.keys(s.picks), n: h ? h.n : null }; }).catch(() => null);
    if (!st) return;
    if ((st.phase === 'pick' || st.phase === 'playoff') && st.picked.length) {   // 공용 화면 정보(폰 모두가 받는 것)의 사람 칸에는 냄/안 냄만 있다
      const keys = await host.evaluate(() => [...new Set(window.__engine.pub.game.view.players.flatMap((p) => Object.keys(p)))].sort().join(',')).catch(() => '');
      if (keys) { assert.equal(keys, 'away,done,id,name,quit', '내는 중 공용 화면 정보의 사람 칸'); seenLn.hidden++; }
    }
    if (st.phase === 'show') {                                              // 공개: 막대 위 인원 합 = 낸 사람 수
      const sum = await host.$$eval('.tt-reveal .ln-bars:not(.small) .ln-bar b', (bs) => bs.reduce((a, b) => a + Number(b.textContent), 0)).catch(() => -1);
      if (sum > 0) { assert.equal(sum, st.n, '막대 인원 합이 낸 사람 수와 같아야 한다'); seenLn.bars++; }
    }
    if (st.phase === 'playoff' && !seenLn.playoff) { seenLn.playoff = true; await shot(host, 'host-혼자 숫자-다시 고르기'); log('  동점 → 다시 고르기 화면'); }
    if (!seenLn.reload && st.phase === 'pick' && st.picked.length) {         // 낸 폰을 새로고침: 낸 숫자가 다시 보이고 숫자판은 없다
      const p = phones.find((x) => st.picked.includes(x.uid) && x.i !== 0 && x.i !== N - 1 && x !== out);
      if (p) {
        const mine = await host.evaluate((uid) => window.__engine.s.game.st.picks[uid], p.uid);
        await reloadPhone(p);
        const still = await host.evaluate((r) => window.__engine.s.game.st.phase === 'pick' && window.__engine.s.game.st.round === r, st.round);
        const shown = still ? await doneTextOrMoved(p, st.round) : null;
        if (shown != null) {
          assert.equal(Number(shown), mine, '새로고침한 폰에 낸 숫자가 다시 보여야 한다');
          assert.equal(await p.page.$('.ln-grid'), null, '낸 폰에는 숫자판이 없다');
          seenLn.reload = true;
          log(`  낸 폰 새로고침 → 낸 숫자 ${mine}이(가) 다시 보임`);
        }
      }
    }
    if (!seenLn.drop && st.round === 2 && st.phase === 'pick') {            // 공용 화면의 "참가자 빼기" → 이름 → "빼기"
      await host.click('button:has-text("참가자 빼기")');
      await host.waitForSelector('.drop-sheet');
      await host.click(`.drop-list button[data-ask*='"${out.uid}"']`);
      await host.waitForSelector('.controls.ask button.danger:has-text("빼기")');
      await host.click('.controls.ask button.danger:has-text("빼기")');
      await host.waitForFunction((uid) => !!window.__engine.s.game.st.quit[uid], out.uid);
      await out.page.waitForSelector('text=이 게임에서 빠졌습니다');
      seenLn.drop = out;
      log(`  둘째 판에 ${names[out.i]} 님을 공용 화면에서 뺌 → 폰에 "이 게임에서 빠졌습니다"`);
    }
    if (k === 12) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (st.phase === 'show' && st.round === 1 && seenLn.bars === 1) { await shot(host, 'host-혼자 숫자-공개'); await shot(phones[0].page, 'phone-혼자 숫자-공개'); }
  } });
  assert.ok(seenLn.hidden > 0 && seenLn.bars > 0, '내는 중 정보와 공개 막대를 한 번 이상 확인했어야 한다');
  assert.ok(seenLn.drop, '공용 화면에서 한 사람을 뺐어야 한다');
  assert.equal(r23.rankings.length, N - 1);
  assert.deepEqual(r23.unranked.map((r) => r.ids[0]), [out.uid], '뺀 사람은 순위 없음');
  assert.equal(r23.eliminated.length, 0);
  assert.deepEqual(r23.rankings.map((r) => r.rank), Array.from({ length: N - 1 }, (_, i) => i + 1), '겹치지 않는 순위');
  log(`  혼자 숫자: 1위 ${r23.rankings[0].name} (${r23.rankings[0].label}), 공개 막대 확인 ${seenLn.bars}번, 다시 고르기 ${seenLn.playoff ? '지나감' : '없었음(동점 없음)'}, 낸 폰 새로고침 ${seenLn.reload ? '함' : '하기 전에 판이 닫힘'}`);
}

// 협력과 배신: 폰 모두(기본 17명)가 협력·배신 버튼을 누르고 확정한다(12판을 3판으로 줄임). 홀수면 판마다 한 명이 쉰다.
// 내는 동안 공용 화면 정보에 낸 선택이 없는지, 공개 때 협력·배신 수의 합이 낸 사람 수와 같은지, 낸 폰을 새로고침해도 낸 선택이 다시 보이는지,
// 공용 화면에서 한 사람을 빼면(그 짝은 그 판을 쉼) 순위에서 빠지는지, 공용 화면 새로고침 뒤에도 이어지는지 본다.
if (N >= 8) {
  const seenTp = { hidden: 0, sums: 0, reload: false, drop: null };
  const out = phones[6 % N];                                                 // 둘째 판에 공용 화면에서 뺄 사람
  const r24 = await playThrough('협력과 배신', phones, { capSec: 420, shotAt: 4, chaos: async (k) => {
    const st = await host.evaluate(() => { const g = window.__engine && window.__engine.s.game; if (!g || g.id !== 'trust-pairs') return null; const s = g.st; const h = s.hist[s.hist.length - 1]; return { phase: s.phase, round: s.round, picked: Object.keys(s.picks), cd: h ? [...h.ch].filter((c) => c === 'C' || c === 'D').length : null }; }).catch(() => null);
    if (!st) return;
    if (st.phase === 'pick' && st.picked.length) {                          // 공용 화면 정보(폰 모두가 받는 것)의 사람 칸에는 냄/안 냄과 자리만 있다
      const keys = await host.evaluate(() => [...new Set(window.__engine.pub.game.view.players.flatMap((p) => Object.keys(p)))].sort().join(',')).catch(() => '');
      if (keys) { assert.equal(keys, 'away,done,id,name,quit,seat', '내는 중 공용 화면 정보의 사람 칸'); seenTp.hidden++; }
    }
    if (st.phase === 'show') {                                              // 공개: 협력 수 + 배신 수 = 낸 사람 수
      const counts = await host.$$eval('.tp-reveal .tp-big b.tp-c, .tp-reveal .tp-big b.tp-d',
        bs => bs.map(b => b.textContent.trim().replace(/명$/, '')));
      if (counts.length === 0) return;   // 조회 사이에 공개가 끝났다
      assert.equal(counts.length, 2);
      assert.ok(counts.every(s => /^\d+$/.test(s)), '협력·배신 인원 표기를 확인하세요');
      const sum = Number(counts[0]) + Number(counts[1]);
      if (sum > 0) { assert.equal(sum, st.cd, '협력·배신 수의 합이 낸 사람 수와 같아야 한다'); seenTp.sums++; }
    }
    if (!seenTp.reload && st.phase === 'pick' && st.picked.length) {         // 낸 폰을 새로고침: 낸 선택이 다시 보이고 고르는 버튼은 없다
      const p = phones.find((x) => st.picked.includes(x.uid) && x.i !== 0 && x.i !== N - 1 && x !== out);
      if (p) {
        const mine = await host.evaluate((uid) => window.__engine.s.game.st.picks[uid], p.uid);
        await reloadPhone(p);
        const still = await host.evaluate((r) => window.__engine.s.game.st.phase === 'pick' && window.__engine.s.game.st.round === r, st.round);
        const shown = still ? await doneTextOrMoved(p, st.round) : null;
        if (shown != null) {
          assert.equal(shown.trim(), mine === 'C' ? '협력' : '배신', '새로고침한 폰에 낸 선택이 다시 보여야 한다');
          assert.equal(await p.page.$('.tp-choice'), null, '낸 폰에는 고르는 버튼이 없다');
          seenTp.reload = true;
          log(`  낸 폰 새로고침 → 낸 선택 "${mine === 'C' ? '협력' : '배신'}"이 다시 보임`);
        }
      }
    }
    if (!seenTp.drop && st.round === 2 && st.phase === 'pick') {            // 공용 화면의 "참가자 빼기" → 이름 → "빼기"
      await host.click('button:has-text("참가자 빼기")');
      await host.waitForSelector('.drop-sheet');
      await host.click(`.drop-list button[data-ask*='"${out.uid}"']`);
      await host.waitForSelector('.controls.ask button.danger:has-text("빼기")');
      await host.click('.controls.ask button.danger:has-text("빼기")');
      await host.waitForFunction((uid) => !!window.__engine.s.game.st.quit[uid], out.uid);
      await out.page.waitForSelector('text=이 게임에서 빠졌습니다');
      seenTp.drop = out;
      log(`  둘째 판에 ${names[out.i]} 님을 공용 화면에서 뺌 → 폰에 "이 게임에서 빠졌습니다"`);
    }
    if (k === 12) { await reloadHost(); log('  공용 화면 새로고침 → 같은 판에서 이어짐'); }
    if (st.phase === 'show' && st.round === 1 && seenTp.sums === 1) { await shot(host, 'host-협력과 배신-공개'); await shot(phones[0].page, 'phone-협력과 배신-공개'); }
  } });
  assert.ok(seenTp.hidden > 0 && seenTp.sums > 0, '내는 중 정보와 공개 수를 한 번 이상 확인했어야 한다');
  assert.ok(seenTp.drop, '공용 화면에서 한 사람을 뺐어야 한다');
  assert.equal(r24.rankings.length, N - 1);
  assert.deepEqual(r24.unranked.map((r) => r.ids[0]), [out.uid], '뺀 사람은 순위 없음');
  assert.equal(r24.eliminated.length, 0);
  assert.deepEqual(r24.rankings.map((r) => r.rank), Array.from({ length: N - 1 }, (_, i) => i + 1), '겹치지 않는 순위');
  log(`  협력과 배신: 1위 ${r24.rankings[0].name} (${r24.rankings[0].label}), 공개 수 확인 ${seenTp.sums}번, 낸 폰 새로고침 ${seenTp.reload ? '함' : '하기 전에 판이 닫힘'}`);
}

// 5~10명 메인 세 종. 시간 초과만으로도 끝날 수 있어 폰 조작과 결과를 함께 확인한다.
if (N >= 5) {
  for (const [title, count, requiredActions] of [
    ['최저가 시장', 5, ['pick']], ['의심 베팅', 8, ['declare', 'bet']], ['거짓말 전달', 10, ['send', 'judge']],
  ]) {
    const players = phones.slice(0, count);
    const result = await playThrough(title, players, { requiredActions, shotAt: 4 });
    assert.deepEqual(result.eliminated, []);
    assert.deepEqual(result.rankings.flatMap((r) => r.ids).sort(), players.map((p) => p.uid).sort(), title + ' 참가자 전원 순위 확인');
  }
}

// 나눌까 가질까(부활전): 폰 셋이 화면 버튼으로 "다 얘기했어요" → 나눠 갖기·나만 갖기 → 확정한다(이야기 시간은 20초로 줄임).
// 고르는 동안 공용 화면 정보(폰 모두가 받는 것)에 고른 것·확정 여부가 없는지, 부활한 사람마다 갬빗 보상 줄(rewards)이 있는지 본다.
// 이 시험은 탈락 기록을 켜지 않으므로 누구나 나갈 수 있다(탈락한 사람만 고르는 것은 tests/split-steal.test.js에서 본다).
// ChatGPT G-1214-142945 C: 전에는 고르는 순간을 놓치면 비밀 확인을 한 번도 안 하고도 통과할 수 있었다. 이제 둘째·셋째 폰을 잠시 붙잡아
// (window.__ssHold) "첫째만 확정한" 상태를 반드시 만들고, 그때 공용 화면 정보·다른 폰이 받은 정보·다른 폰 화면을 본 뒤 놓아준다.
if (N >= 3) {
  const trio = N >= 4 ? phones.slice(1, 4) : phones.slice(0, 3);
  const seenSs = { hidden: 0, oneIn: false, pickShot: false, sheet: false };
  for (const p of trio.slice(1)) await p.page.evaluate(() => { window.__ssHold = true; });
  await trio[2].page.evaluate(() => { window.__ssTalkHold = true; });       // 셋째는 게임 설명을 열어 볼 때까지 "다 얘기했어요"를 누르지 않는다
  const r25 = await playThrough('나눌까 가질까', trio, { capSec: 180, shotAt: 4, chaos: async () => {
    const st = await host.evaluate(() => { const g = window.__engine && window.__engine.s.game; return g && g.id === 'split-steal' ? { phase: g.st.phase, picked: Object.keys(g.st.picks) } : null; }).catch(() => null);
    if (!st) return;
    if (!seenSs.sheet && (st.phase === 'gap' || st.phase === 'talk')) {
      // 게임 중 폰의 "게임 설명" → "자세한 규칙 보기"도 설정('mine')을 따른다(규칙 안내를 떠나면 자세한 규칙은 다시 접힌다)
      const p = trio[2].page;
      await p.click('.gamebar button:has-text("게임 설명")');
      await p.click('.sheet button:has-text("자세한 규칙 보기")');
      await p.waitForSelector('.sheet .rule-detail li');
      const t = await p.$$eval('.sheet .rule-detail li', (els) => els.map((e) => e.textContent).join('\n'));
      assert.ok(t.includes('나눠 갖기를 고른 한 명이 5개') && !t.includes('2명:'), `게임 중 자세한 규칙도 설정을 따라야 한다\n${t}`);
      await p.click('.sheet button:has-text("닫고 게임으로")');
      await p.waitForSelector('.sheet', { state: 'detached' });
      seenSs.sheet = true;
      await p.evaluate(() => { window.__ssTalkHold = false; });
      log('  나눌까 가질까 게임 중: 폰의 게임 설명 → 자세한 규칙도 같은 보상');
    }
    if (st.phase === 'pick' && !seenSs.pickShot) { seenSs.pickShot = true; await shot(host, 'host-나눌까 가질까-고르기'); await shot(trio[0].page, 'phone-나눌까 가질까-고르기'); }
    if (st.phase === 'pick' && st.picked.length === 1 && !seenSs.oneIn) {
      // 첫째만 확정하고 둘째·셋째는 붙잡혀 있는 상태: 누가 확정했는지가 공용 화면 정보에도, 다른 폰이 받은 정보·화면에도 없어야 한다
      assert.deepEqual(st.picked, [trio[0].uid], '붙잡지 않은 첫째만 확정했어야 한다');
      const hostKeys = await host.evaluate(() => [...new Set(window.__engine.pub.game.view.players.flatMap((p) => Object.keys(p)))].sort().join(','));
      assert.equal(hostKeys, 'away,id,name,talked', '한 명이 확정해도 공용 화면 정보의 사람 칸에는 고른 것·확정 여부가 없다');
      const other = trio[1].page;
      await other.waitForFunction(() => window.__session.pub.game.view.phase === 'pick');
      const seen = await other.evaluate(() => ({
        keys: [...new Set(window.__session.pub.game.view.players.flatMap((p) => Object.keys(p)))].sort().join(','),
        priv: Object.keys((window.__session.priv && window.__session.priv.view) || {}).sort().join(','),
        mine: window.__session.priv && window.__session.priv.view ? window.__session.priv.view.mine : 'none',
        auto: window.__session.priv && window.__session.priv.view ? window.__session.priv.view.auto : 'none',
        text: document.querySelector('main').innerText,
      }));
      assert.equal(seen.keys, 'away,id,name,talked', '다른 폰이 받은 공용 정보에도 없다');
      // 다른 폰이 받은 "내 정보"는 자기 것뿐이고 아직 비어 있다(첫째의 확정이 새지 않음. G-1214-151626 제안으로 단언)
      assert.equal(seen.priv, 'auto,mine,talked', '다른 폰이 받은 내 정보 칸');
      assert.deepEqual([seen.mine, seen.auto], [null, false], '다른 폰은 아직 확정 전');
      assert.ok(!seen.text.includes(names[trio[0].i]), `다른 폰 화면에 확정한 사람의 이름이 나오면 안 된다\n${seen.text}`);
      assert.ok(seen.text.includes('하나를 고르세요'), '다른 폰은 아직 고르는 화면');
      await shot(other, 'phone-나눌까 가질까-한명만확정-다른폰');
      seenSs.oneIn = true; seenSs.hidden++;
      for (const p of trio.slice(1)) await p.page.evaluate(() => { window.__ssHold = false; });
      log(`  나눌까 가질까: 첫째만 확정한 상태에서 공용 화면 정보·다른 폰 정보·다른 폰 화면 모두 확정 표시 없음 (다른 폰이 받은 내 정보 칸: ${seen.priv})`);
    }
    if ((st.phase === 'pick' || st.phase === 'open') && st.picked.length && seenSs.oneIn) {
      const keys = await host.evaluate(() => [...new Set(window.__engine.pub.game.view.players.flatMap((p) => Object.keys(p)))].sort().join(',')).catch(() => '');
      if (keys) { assert.equal(keys, 'away,id,name,talked', '고르는 동안·공개 직전 공용 화면 정보의 사람 칸에는 고른 것이 없다'); seenSs.hidden++; }
    }
  } });
  for (const p of trio.slice(1)) await p.page.evaluate(() => { window.__ssHold = false; window.__ssTalkHold = false; }).catch(() => {});
  assert.ok(seenSs.oneIn, '"한 명만 확정한" 상태에서 비밀 확인을 한 번은 했어야 한다');
  assert.ok(seenSs.sheet, '게임 중 자세한 규칙을 한 번은 열었어야 한다');
  assert.equal(r25.eliminated.length, 0, '부활전은 아무도 탈락시키지 않는다');
  assert.equal(r25.rankings.length + r25.unranked.length, 3);
  assert.deepEqual(r25.rewards.flatMap((x) => x.ids).sort(), r25.revived.slice().sort(), '부활한 사람마다 갬빗 보상 줄이 있다');
  log(`  나눌까 가질까: ${r25.note} · 고르는 동안 정보 확인 ${seenSs.hidden}번`);
}
await settle('마지막 확인');
assert.deepEqual(errors, [], '브라우저 오류가 없어야 한다');

// Firebase 연결부가 브라우저에서 불러와지고 만들어지는지만 확인한다(이 환경에서는 Firebase 서버에 접속할 수 없다).
const fbPage = await hostCtx.newPage();
await fbPage.goto(`${base}/index.html`);
const fb = await fbPage.evaluate(async () => {
  const m = await import('/core/transport-firebase.js');
  const conn = new m.FirebaseConn({ apiKey: 'test', authDomain: 'test.firebaseapp.com', databaseURL: 'https://test-default-rtdb.asia-southeast1.firebasedatabase.app', projectId: 'test', appId: '1:1:web:1' });
  let online = null;
  const off = conn.onConnection((v) => { online = v; });
  await new Promise((r) => setTimeout(r, 300));
  off();
  const fine = Math.abs(conn.serverNow() - Date.now()) < 5000;
  conn.close();
  return { methods: ['signIn', 'get', 'set', 'update', 'push', 'onValue', 'onChildAdded', 'onDisconnectSet'].every((k) => typeof conn[k] === 'function'), online, fine };
});
assert.deepEqual(fb, { methods: true, online: false, fine: true });
log('Firebase 연결부: 브라우저에서 불러오기와 생성까지 확인 (실제 서버 연결은 확인 못 함)');
log(`전부 통과. 끊겼다 돌아온 폰이 다시 연결되기까지: ${reconnects.map((ms) => (ms / 1000).toFixed(1) + '초').join(', ')} (같은 컴퓨터 안에서 잰 값이라 실제 폰과는 다릅니다)`);
await Promise.all(devices.map(device => device.close()));
await relay.close();
