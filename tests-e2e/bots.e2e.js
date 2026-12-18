// 연습 상대 화면 시험. 로컬 시험 서버를 띄우고 크롬에서 공용 화면 1개, 연습 상대 화면 1개(연습 상대 9명), 사람 역할 폰 1개를 연다.
// 사람 역할 폰은 첫 대기실 준비만 누른다. 연습 상대만으로 준비 표시 → 시작 전 점검 → 만든 게임 모두(지금 32개)가 끝까지 진행되는지 본다.
//   node tests-e2e/bots.e2e.js        --new-main은 새 메인 세 게임만. SHOTS=폴더 CHROME=크롬경로 로 바꿀 수 있다

import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const BOTS = 9;
const SHOTS = process.env.SHOTS || null;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(6)}초]`, ...a);

// 문제 사이 쉬는 시간을 줄인다. 헥사곤은 외우는 시간 30초를 1.2초로, 판 수 10판을 3판으로 줄인다. 시간 경매는 예고 5초를 1.5초로, 경매 19번을 5번으로 줄인다. 러시안 룰렛은 행동 뒤에 결과를 보여 주는 6초를 0.5초로 줄인다. 돼지 저금통은 의심하는 10초를 1.5초로, 연 컵을 보여 주는 8초를 0.5초로, 40차례를 8차례로 줄인다. 나머지 규칙 숫자는 그대로다.
const original = await readFile(new URL('../config.js', import.meta.url), 'utf8');
const config = original.replace('gapMs: 18000, countMs: 3000', 'gapMs: 1500, countMs: 700').replaceAll('gapMs: 6000', 'gapMs: 900')
  .replace('hexagon: { memoMs: 30000,', 'hexagon: { mainBoards: 3, memoMs: 1200,')
  .replace("'time-auction': { readyMs: 5000,", "'time-auction': { rounds: 5, readyMs: 1500,")
  .replace("'russian-roulette': { turnMs: 45000, showMs: 6000 }", "'russian-roulette': { turnMs: 45000, showMs: 500 }")
  .replace("'piggy-bank': { putMs: 45000, showMs: 8000, guessMs: 90000 }", "'piggy-bank': { putMs: 45000, showMs: 500, guessMs: 90000, doubtMs: 1500, maxTurns: 8 }")
  .replace("'wall-baduk': { turnMs: 90000, placeMs: 90000, showMs: 15000 }", "'wall-baduk': { turnMs: 90000, placeMs: 90000, showMs: 800 }")
  .replace('gradation: { placeMs: 300000, pickMs: 30000, showMs: 6000, betweenMs: 12000 }', 'gradation: { placeMs: 300000, pickMs: 30000, showMs: 500, betweenMs: 800 }')
  .replace("'indian-poker': { betMs: 60000, showMs: 8000 }", "'indian-poker': { betMs: 60000, showMs: 700 }")
  .replace("'nine-mens-morris': { turnMs: 90000, showMs: 12000 }", "'nine-mens-morris': { turnMs: 90000, showMs: 900 }")
  .replace("'hit-stay': { openMs: 45000, turnMs: 45000, showMs: 10000 }", "'hit-stay': { openMs: 45000, turnMs: 45000, showMs: 800, maxHands: 8 }")   // 힛스테이는 판 결과를 보여 주는 10초를 0.8초로, 80판을 8판으로 줄인다
  .replace("'sniper-holdem': { betMs: 45000, snipeMs: 30000, giveMs: 60000, showMs: 12000 }", "'sniper-holdem': { betMs: 45000, snipeMs: 30000, giveMs: 60000, showMs: 600, maxHands: 12 }")
  .replace("'wall-baduk-2': { turnMs: 90000, placeMs: 90000, showMs: 15000 }", "'wall-baduk-2': { turnMs: 90000, placeMs: 90000, showMs: 800 }")
  .replace("'formula-tower': { bidMs: 300000, underMs: 120000, demoMs: 120000, showMs: 12000 }", "'formula-tower': { bidMs: 300000, underMs: 120000, demoMs: 120000, showMs: 600, goal: 3, maxProblems: 8 }")
  .replace("'double-sided-poker': { betMs: 60000, showMs: 8000 }", "'double-sided-poker': { betMs: 60000, showMs: 700, maxHands: 30 }")   // 양면포커는 판 결과 8초를 0.7초로, 60판을 30판으로
  .replace("'two-thirds': { rounds: 8, pickMs: 100000, showMs: 20000, countMs: 3000, minPickMs: 0 }", "'two-thirds': { rounds: 3, pickMs: 100000, showMs: 1500, countMs: 700, minPickMs: 0 }")
  .replace("'lone-number': { rounds: 10, pickMs: 85000, showMs: 20000, countMs: 3000, minPickMs: 0, playMs: 45000, playShowMs: 15000, spread: 5 }", "'lone-number': { rounds: 3, pickMs: 85000, showMs: 1500, countMs: 700, minPickMs: 0, playMs: 45000, playShowMs: 1500, spread: 5 }")
  .replace("'trust-pairs': { rounds: 12, pickMs: 90000, showMs: 20000, countMs: 3000, minPickMs: 0, rest: 2 }", "'trust-pairs': { rounds: 3, pickMs: 90000, showMs: 1500, countMs: 700, minPickMs: 0, rest: 2 }")
  .replace("'price-market': { pickMs: 100000, showMs: 20000, countMs: 3000 }", "'price-market': { pickMs: 15000, showMs: 1000, countMs: 400 }")
  .replace("'doubt-bet': {}", "'doubt-bet': { declareMs: 7000, betMs: 8000, showMs: 1200, countMs: 400 }")
  .replace("'bluff-relay': {}", "'bluff-relay': { laps: 1, sendMs: 7000, judgeMs: 6000, relayMs: 5000, finalMs: 5000, showMs: 1000 }")
  .replace("'split-steal': { talkMs2: 60000, talkMs3: 90000, pickMs: 20000, gapMs: 3000, openMs: 3000,", "'split-steal': { talkMs2: 20000, talkMs3: 20000, pickMs: 20000, gapMs: 700, openMs: 700,");   // 협력과 배신도 12판을 3판으로   // 혼자 숫자도 10판을 3판으로   // 평균의 3분의 2는 8판을 3판으로, 공개를 보여 주는 20초를 1.5초로
assert.ok(config.includes('showMs: 800, maxHands: 8 }'), '힛스테이 설정을 줄이지 못했습니다');
assert.ok(config.includes("'two-thirds': { rounds: 3,"), '평균의 3분의 2 설정을 줄이지 못했습니다');
assert.ok(config.includes("'lone-number': { rounds: 3,"), '혼자 숫자 설정을 줄이지 못했습니다');
assert.ok(config.includes("'trust-pairs': { rounds: 3,"), '협력과 배신 설정을 줄이지 못했습니다');
assert.ok(config.includes("'split-steal': { talkMs2: 20000,"), '나눌까 가질까 설정을 줄이지 못했습니다');   // 부활전: 이야기 1분·1분 30초를 20초로, 시작 전·공개 전 3초를 0.7초로
assert.ok(config.includes('gapMs: 1500, countMs: 700') && config.includes('gapMs: 900') && config.includes('mainBoards: 3, memoMs: 1200,') && config.includes('rounds: 5, readyMs: 1500,') && config.includes('showMs: 500 }') && config.includes('doubtMs: 1500, maxTurns: 8 }') && config.includes('placeMs: 90000, showMs: 800 }') && config.includes('showMs: 500, betweenMs: 800 }') && config.includes('showMs: 700 }') && config.includes('turnMs: 90000, showMs: 900 }') && config.includes('showMs: 600, maxHands: 12 }') && config.includes('showMs: 600, goal: 3, maxProblems: 8 }') && config.includes("'wall-baduk-2': { turnMs: 90000, placeMs: 90000, showMs: 800 }") && config.includes("'double-sided-poker': { betMs: 60000, showMs: 700, maxHands: 30 }"), '설정 파일의 숫자 표기가 바뀌어 시험용 값으로 바꾸지 못했습니다');
for (const part of ["'price-market': { pickMs: 15000,", "'doubt-bet': { declareMs: 7000,", "'bluff-relay': { laps: 1,"]) {
  assert.ok(config.includes(part), '새 메인 시험 설정을 확인하세요 ' + part);
}
const relay = await startRelay({ port: 0, quiet: true, files: { '/config.js': config } });
const base = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
const watch = (page, tag) => {
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
};
if (SHOTS) await mkdir(SHOTS, { recursive: true });
let shotNo = 0;
const shot = async (page, name) => { if (SHOTS) await page.screenshot({ path: `${SHOTS}/${String(++shotNo).padStart(2, '0')}-${name}.png` }); };

// ───── 공용 화면 ─────
const [hostW, hostH] = (process.env.HOST_VP || '1366x768').split('x').map(Number);        // HOST_VP=390x844 로 공용 화면을 폰 크기로 열어 볼 수 있다
const host = await (await browser.newContext({ viewport: { width: hostW, height: hostH } })).newPage();
watch(host, '공용');
await host.goto(`${base}/host.html?new=1`);
await host.waitForSelector('.code.xl');
const code = (await host.textContent('.code.xl')).trim();
const hostClick = (text) => host.click(`button:has-text("${text}")`);
const phase = () => host.evaluate(() => window.__engine.s.phase);

// ───── 사람 역할 폰(아무것도 누르지 않는다) ─────
const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true })).newPage();
watch(phone, '폰');
await phone.goto(`${base}/play.html?room=${code}`);
await phone.fill('input[name=name]', '가온');
await phone.click('button:has-text("참가하기")');
await phone.waitForSelector('text=대기실');

// ───── 연습 상대 화면: 입력 양식으로 들여보낸다 ─────
const botsPage = await (await browser.newContext({ viewport: { width: 420, height: 900 } })).newPage();
watch(botsPage, '연습 상대');
await botsPage.goto(`${base}/bots.html`);
await botsPage.fill('input[name=code]', code.toLowerCase());                     // 소문자로 넣어도 된다
await botsPage.fill('input[name=n]', String(BOTS));
await botsPage.selectOption('select[name=speed]', 'turbo');
await botsPage.click('button:has-text("들여보내기")');
await botsPage.waitForFunction((n) => window.__bots.list.filter((b) => b.bot).length === n, BOTS, { timeout: 30000 });
const botUids = await botsPage.evaluate(() => window.__bots.list.map((b) => b.session.uid));
assert.equal(new Set(botUids).size, BOTS, '연습 상대마다 다른 접속자여야 한다');
await host.waitForFunction((n) => document.querySelectorAll('.roster li').length === n, BOTS + 1);
await host.waitForFunction((n) => document.querySelectorAll('.roster .tag.ok').length === n, BOTS);     // 연습 상대는 스스로 준비 표시를 한다
log(`방 ${code}: 사람 역할 폰 1대 + 연습 상대 ${BOTS}명 입장, 연습 상대 전원 준비 표시`);
await phone.click('[data-act="ready"]');
await host.waitForFunction((n) => document.querySelectorAll('.roster .tag.ok').length === n, BOTS + 1);
await shot(host, 'host-lobby'); await shot(botsPage, 'bots-lobby');

// ───── 시작 전 점검: 소리·진동 점검과 순서 점검에 연습 상대가 응답한다 ─────
await hostClick('시작 전 점검');
await hostClick('소리·진동 점검 시작');
await host.waitForFunction((n) => document.querySelector('.check').textContent.includes(`확인 ${n} / ${n + 1}명`), BOTS);   // 사람 역할 폰은 누르지 않는다
await phone.waitForSelector('button:has-text("경고 울려 보기")');
log(`소리·진동 점검: 연습 상대 ${BOTS}명 응답`);
await shot(host, 'host-check-sense');
await hostClick('순서 점검 시작');
await host.waitForFunction((n) => document.querySelectorAll('.taps li').length === n, BOTS);
log(`순서 점검: 연습 상대 ${BOTS}명 응답`);
await hostClick('대기실로');

// ───── 게임 32개 ─────
let autoSeen = false;
async function playGame(title, pick, capSec) {
  await hostClick('게임 고르기');
  await host.click(`.game-card:has(h3:text-is("${title}"))`);
  await hostClick('비우기');
  for (const name of pick) await host.click(`.roster .pick:has(.who:text-is("${name}"))`);
  // 첫 명단 확인 뒤 연습 상대가 곧바로 과반 준비하면 두 화면 조회 사이에 안내가 끝날 수 있다.
  // 안내를 열 때 올라가는 번호와 자동 시작을 함께 확인한다. 첫 게임에는 시작 버튼을 누르지 않는다.
  const before = autoSeen ? null : await host.evaluate(() => window.__engine.s.rulesSeq);
  await hostClick('규칙 안내로');
  if (!autoSeen) {
    await host.waitForFunction((seq) => {
      const s = window.__engine.s;
      return s.rulesSeq > seq && s.phase === 'play';
    }, before, { timeout: 60000 });
    autoSeen = true;
    log(`${title}: 규칙 안내에서 연습 상대가 준비 → 자동 시작`);
  } else {
    await host.waitForSelector('.rule-list');
    await host.click('button:has-text("지금 시작")', { timeout: 5000 }).catch(() => {});   // 그사이 연습 상대가 준비해서 시작됐으면 버튼이 없다
  }
  await host.waitForFunction(() => window.__engine.s.phase === 'play');
  const t0 = Date.now();
  let shotDone = false;
  while ((await phase()) === 'play') {
    assert.ok(Date.now() - t0 < capSec * 1000, `${title}: ${capSec}초 안에 끝나지 않았습니다`);
    if (!shotDone && Date.now() - t0 > 2500) { shotDone = true; await shot(host, `host-${title}`); await shot(botsPage, `bots-${title}`); await shot(phone, `phone-${title}`); }
    await sleep(200);
  }
  await host.waitForSelector('.result');
  await shot(host, `host-result-${title}`);
  const result = await host.evaluate(() => window.__engine.s.result.res);
  assert.equal(await host.evaluate(() => window.__engine.s.lastError), null);
  log(`${title} 종료 (${((Date.now() - t0) / 1000).toFixed(1)}초): ${result.rankings.slice(0, 2).map((r) => `${r.rank}위 ${r.name}`).join(', ')}`);
  await hostClick('대기실로');
  await host.waitForFunction(() => window.__engine.s.phase === 'lobby');
  return result;
}
const bot = (n) => `연습${n}`;
if (!process.argv.includes('--new-main')) {
const r1 = await playGame('네모 세기', ['가온', ...[1, 2, 3, 4, 5, 6, 7, 8, 9].map(bot)], 240);      // 사람 역할 폰은 누르지 않는다
assert.equal(r1.rankings.length, 5, '10명 중 5명이 통과하면 끝나야 한다');
assert.ok(r1.unranked.some((r) => r.name === '가온'), '아무것도 누르지 않은 사람은 통과하지 못한다');
const r2 = await playGame('무거운 13', [1, 2, 3, 4, 5, 6, 7].map(bot), 240);
assert.equal(r2.rankings.length, 7);
const r3 = await playGame('흑과 백', [8, 9].map(bot), 120);
assert.equal(r3.eliminated.length, 1);
const r4 = await playGame('결! 합!', [1, 2].map(bot), 240);
assert.equal(r4.eliminated.length, 1);
const r5 = await playGame('십이장기', [3, 4].map(bot), 240);
assert.equal(r5.eliminated.length, 1);
const r6 = await playGame('헥사곤', [5, 6].map(bot), 240);
assert.equal(r6.eliminated.length, 1);
const r7 = await playGame('흑과 백 II', [7, 8].map(bot), 120);
assert.equal(r7.eliminated.length, 1);
const r8 = await playGame('수식 신호등', [9, 1].map(bot), 240);
assert.equal(r8.eliminated.length, 1);
const r9 = await playGame('시간 경매', [2, 3, 4, 5, 6, 7].map(bot), 240);
assert.equal(r9.rankings.length, 6);
const r10 = await playGame('러시안 룰렛', [8, 9, 1, 2, 3, 4].map(bot), 240);
assert.equal(r10.eliminated.length, 2);
const r11 = await playGame('돼지 저금통', [5, 6, 7, 8].map(bot), 240);
assert.equal(r11.eliminated.length, 1);
const r12 = await playGame('벽바둑', [9, 1, 2].map(bot), 300);
assert.equal(r12.rankings.length, 3);
assert.equal(r12.eliminated.length, 1);
const r13 = await playGame('그라데이션', [3, 4, 5].map(bot), 300);
assert.equal(r13.rankings.length, 3);
assert.equal(r13.eliminated.length, 2);
const r14 = await playGame('인디언 포커', [6, 7].map(bot), 300);
assert.equal(r14.rankings.length, 2);
assert.equal(r14.eliminated.length, 1);
const r15 = await playGame('나인 멘스 모리스', [8, 9].map(bot), 420);
assert.equal(r15.rankings.length, 2);
assert.equal(r15.eliminated.length, 1);
const r16 = await playGame('힛스테이', [1, 2, 3, 4, 5].map(bot), 300);
assert.equal(r16.rankings.length, 5);
assert.equal(r16.eliminated.length, 1);
const r20 = await playGame('레이저 장기', [1, 2].map(bot), 300);
assert.equal(r20.rankings.length, 2);
assert.equal(r20.eliminated.length, 1);
const r21 = await playGame('양면포커', [3, 4].map(bot), 420);
assert.equal(r21.rankings.length, 2);
assert.equal(r21.eliminated.length, 1);
const r22 = await playGame('모노레일', [5, 6].map(bot), 300);
assert.equal(r22.rankings.length, 2);
assert.equal(r22.eliminated.length, 1);
const r23 = await playGame('포인트 오목', [7, 8].map(bot), 300);
assert.equal(r23.rankings.length, 2);
assert.equal(r23.eliminated.length, 1);
const r24 = await playGame('카드 장기', [1, 2].map(bot), 420);
assert.equal(r24.rankings.length, 2);
assert.equal(r24.eliminated.length, 1);
const r25 = await playGame('컬러 링크', [3, 4].map(bot), 420);
assert.equal(r25.rankings.length, 2);
assert.equal(r25.eliminated.length, 1);
const r26 = await playGame('평균의 3분의 2', [1, 2, 3, 4, 5, 6, 7, 8, 9].map(bot), 300);   // 연습 상대 9명. 판마다 4~30초에 숫자를 확정한다(빠르기를 곱함)
assert.equal(r26.rankings.length, 9, '모두 숫자를 냈으므로 9명 모두 순위가 있다');
assert.equal(r26.eliminated.length, 0, '이 게임은 스스로 탈락시키지 않는다');
const r27 = await playGame('혼자 숫자', [1, 2, 3, 4, 5, 6, 7, 8, 9].map(bot), 420);   // 연습 상대 9명. 판마다 4~30초에 숫자를 확정한다(동점이면 다시 고르기 3~15초)
assert.equal(r27.rankings.length, 9, '모두 숫자를 냈으므로 9명 모두 순위가 있다');
assert.deepEqual(r27.rankings.map((r) => r.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9], '겹치지 않는 순위');
assert.equal(r27.eliminated.length, 0, '이 게임은 스스로 탈락시키지 않는다');
const r28 = await playGame('협력과 배신', [1, 2, 3, 4, 5, 6, 7, 8, 9].map(bot), 420);   // 연습 상대 9명(홀수라 판마다 한 명이 쉼). 판마다 5~35초에 협력이나 배신을 확정한다
assert.equal(r28.rankings.length, 9, '모두 냈으므로 9명 모두 순위가 있다');
assert.deepEqual(r28.rankings.map((r) => r.rank), [1, 2, 3, 4, 5, 6, 7, 8, 9], '겹치지 않는 순위');
assert.equal(r28.eliminated.length, 0, '이 게임은 스스로 탈락시키지 않는다');
const r29 = await playGame('나눌까 가질까', [1, 2, 3].map(bot), 180);   // 부활전(탈락 기록이 꺼져 있으니 누구나). 이야기 8~45초 뒤 "다 얘기했어요", 3~12초에 나눠 갖기·나만 갖기를 확정한다
assert.equal(r29.eliminated.length, 0, '부활전은 아무도 탈락시키지 않는다');
assert.ok(Array.isArray(r29.revived) && r29.rankings.length + r29.unranked.length === 3, '세 사람 모두 결과에 있다');
assert.equal(r9.eliminated.length, 1);
const r17 = await playGame('저격 홀덤', [1, 2, 3, 4, 5].map(bot), 300);       // 판 결과를 보여 주는 12초를 0.6초로, 50판을 12판으로 줄였다
assert.equal(r17.rankings.length, 5);
assert.equal(r17.eliminated.length, 1);
const r18 = await playGame('벽바둑 II', [9, 1, 2].map(bot), 300);            // 3인전 결과를 보여 주는 15초를 0.8초로 줄였다
assert.equal(r18.rankings.length, 3);
assert.equal(r18.eliminated.length, 1);
const r19 = await playGame('수식의 탑', [6, 7, 8].map(bot), 300);              // 문제 결과를 보여 주는 12초를 0.6초로, 7점을 3점으로, 20문제를 8문제로 줄였다
assert.equal(r19.rankings.length, 3);
assert.equal(r19.eliminated.length, 1);
}
for (const [name, n] of [['최저가 시장', 5], ['의심 베팅', 8], ['거짓말 전달', 9]]) {
  const res = await playGame(name, Array.from({ length: n }, (_, i) => bot(i + 1)), 210);
  assert.equal(res.eliminated.length, 0, name + ' 메인에서는 바로 탈락하지 않는다');
  assert.equal(new Set(res.rankings.flatMap((row) => row.ids)).size, n, name + ' 전원 순위를 정한다');
}

// ───── 빠르기 바꾸기, 한 명 더, 모두 내보내기 ─────
await botsPage.selectOption('select[data-act=speed]', 'normal');
assert.equal(await botsPage.evaluate(() => window.__bots.list[0].bot.speed), 1);
assert.equal(await botsPage.isDisabled('[data-act="add"]'), true, '확정 뒤 추가 불가');
const late = await (await browser.newContext()).newPage();
await late.goto(`${base}/play.html?room=${code}`);
await late.waitForSelector('text=이미 시작한 모임이에요');
assert.equal(await late.textContent('.topbar .code'), code);
assert.equal(await late.locator('button, input, .gamebar, .sc-open').count(), 0);
await late.close();
await botsPage.click('button:has-text("모두 내보내기")');
await host.waitForFunction(() => document.querySelectorAll('.roster li').length === 1, null, { timeout: 15000 });
assert.deepEqual(await host.$$eval('.roster .who', (els) => els.map((e) => e.textContent)), ['가온']);
await botsPage.waitForSelector('text=모두 내보내고 연결을 끊었습니다');
log('빠르기 변경, 확정 후 새 참가 차단, 모두 내보내기 확인');
// 당일 탈주 후에는 같은 브라우저로도 돌아오지 못한다.
await botsPage.goto(`${base}/bots.html?room=${code}&n=2&speed=turbo`);
await botsPage.waitForSelector('text=오늘 모임에서 나갔어요');
assert.equal(await botsPage.evaluate(() => window.__bots.list.filter((b) => b.bot).length), 0);
assert.deepEqual(await host.$$eval('.roster .who', (els) => els.map((e) => e.textContent)), ['가온']);
log('탈주한 연습 상대 재참가 거절');

assert.deepEqual(errors, [], '브라우저 오류가 없어야 한다');
log('전부 통과');
await browser.close();
await relay.close();
