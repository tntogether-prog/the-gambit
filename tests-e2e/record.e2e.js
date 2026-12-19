// 탈락 기록(저녁 한 판의 기억) 화면 시험. 로컬 시험 서버를 띄우고 크롬에서 공용 화면 1개, 연습 상대 화면 1개(연습 상대 9명), 사람 역할 폰 1개를 연다.
// 사람 역할 폰('가온')은 아무것도 누르지 않는다. 12월 11일 모임과 같은 흐름을 짧게 돌린다.
//   켜기 전 게임 고르기(인원별 묶음) → 탈락 기록 시작 → 네모 세기 10명(탈락 없음) → 미통과자끼리 시간 경매(꼴찌 탈락) → 손으로 한 명 더 탈락
//   → 러시안 룰렛 6명(2명 탈락) → 흑과 백(1명 탈락) → 5명이 남았을 때 고를 수 없는 게임 → 되살리기
//   → 오늘 결과 보기(공용 화면에만 스코어카드) → 공용 화면 새로고침 → 손으로 한 명만 남기기(스코어카드가 공용 화면과 폰에 저절로 뜸) → 되살려서 닫힘 → 기록 끝내기
//   node tests-e2e/record.e2e.js        SHOTS=폴더 FULL=1(긴 화면을 통째로) DSF=2(두 배 해상도) CHROME=크롬경로 로 바꿀 수 있다

import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';
import { GAME_LIST } from '../core/registry.js';
import { problemWith } from '../core/engine.js';

const BOTS = 9;
const SHOTS = process.env.SHOTS || null;
const FULL = !!process.env.FULL;
const DSF = Number(process.env.DSF || 1);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const started = Date.now();
const log = (...a) => console.log(`[${((Date.now() - started) / 1000).toFixed(1).padStart(6)}초]`, ...a);

// 기다리는 시간만 줄인다: 네모 세기 문제 사이, 시간 경매 예고와 경매 수(19번 → 5번), 러시안 룰렛 결과 보여 주기, 흑과 백의 차례 시간(누르지 않는 사람 역할 폰이 시간 초과로 넘어가게).
const original = await readFile(new URL('../config.js', import.meta.url), 'utf8');
const config = original.replace('gapMs: 18000, countMs: 3000', 'gapMs: 1500, countMs: 700').replaceAll('gapMs: 6000', 'gapMs: 900')
  .replace("'time-auction': { readyMs: 5000,", "'time-auction': { rounds: 5, readyMs: 1500,")
  .replace("'russian-roulette': { turnMs: 45000, showMs: 6000 }", "'russian-roulette': { turnMs: 45000, showMs: 500 }")
  .replace("'black-white': { turnMs: 30000, chooseMs: 30000 }", "'black-white': { turnMs: 2500, chooseMs: 2500 }");
assert.ok(config.includes('gapMs: 1500, countMs: 700') && config.includes('rounds: 5, readyMs: 1500,') && config.includes('showMs: 500 }') && config.includes("'black-white': { turnMs: 2500, chooseMs: 2500 }"), '설정 파일의 숫자 표기가 바뀌어 시험용 값으로 바꾸지 못했습니다');
// 로컬 시험에서만 설명 시계를 단축한다. 실시간 길이는 presenter.test.js에서 따로 확인한다.
const fastGuide = (await readFile(new URL('../ui/lesson.js', import.meta.url), 'utf8')).replace('const TIME_SCALE = 1;', 'const TIME_SCALE = .025;');
const relay = await startRelay({ port: 0, quiet: true, files: { '/ui/lesson.js': fastGuide, '/config.js': config } });
const base = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
const watch = (page, tag) => {
  page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); });
};
if (SHOTS) await mkdir(SHOTS, { recursive: true });
let shotNo = 0;
/** 화면 저장. FULL이면 창을 내용 높이만큼 늘려서 찍는다(아래 버튼 줄이 맨 아래에 오게). */
const shot = async (page, name) => {
  if (!SHOTS) return;
  const vp = page.viewportSize();
  let tall = 0;
  for (let i = 0; FULL && i < 3; i++) {                                        // 창 높이에 따라 커지는 것(QR 코드)이 있어 두세 번 맞춘다
    const h = await page.evaluate(() => document.documentElement.scrollHeight);
    if (h <= Math.max(tall, vp.height)) break;
    tall = h;
    await page.setViewportSize({ width: vp.width, height: tall });
  }
  await page.screenshot({ path: `${SHOTS}/${String(++shotNo).padStart(2, '0')}-${name}.png` });
  if (tall) await page.setViewportSize(vp);
};

// ───── 공용 화면, 사람 역할 폰, 연습 상대 ─────
const host = await (await browser.newContext({ viewport: { width: 1366, height: 768 }, deviceScaleFactor: DSF })).newPage();
watch(host, '공용');
await host.goto(`${base}/host.html?new=1`);
await host.waitForSelector('.code.xl');
const code = (await host.textContent('.code.xl')).trim();
const hostClick = (text) => host.click(`button:has-text("${text}")`);
const phase = () => host.evaluate(() => window.__engine.s.phase);
const hostText = (sel) => host.textContent(sel);

const phone = await (await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, deviceScaleFactor: Math.max(DSF, 1) })).newPage();
watch(phone, '폰');
await phone.goto(`${base}/play.html?room=${code}`);
await phone.fill('input[name=name]', '가온');
await phone.click('button:has-text("참가하기")');
await phone.waitForSelector('text=대기실');
await phone.click('[data-act="ready"]');

const botsPage = await (await browser.newContext({ viewport: { width: 420, height: 900 } })).newPage();
watch(botsPage, '연습 상대');
await botsPage.goto(`${base}/bots.html?room=${code}&n=${BOTS}&speed=turbo`);
await botsPage.waitForFunction((n) => window.__bots.list.filter((b) => b.bot).length === n, BOTS, { timeout: 30000 });
await host.waitForFunction((n) => document.querySelectorAll('.roster li').length === n, BOTS + 1);
const N = BOTS + 1;
await host.waitForFunction((n) => document.querySelectorAll('.roster .tag.ok').length === n, N);
const roster = await host.evaluate(() => Object.fromEntries(Object.entries(window.__engine.s.roster).map(([id, r]) => [id, r.name])));
const nameOf = (id) => roster[id];
const me = Object.keys(roster).find((id) => roster[id] === '가온');
log(`방 ${code}: 사람 역할 폰 1대 + 연습 상대 ${BOTS}명 입장`);

const outNames = () => host.$$eval('.roster.outs .who', (els) => els.map((e) => e.textContent));
const heads = () => host.$$eval('.cards-head', (els) => els.map((e) => e.textContent.trim()));
// 게임 고르기 화면의 묶음 제목(예: "참가자 10명이 모두 함께 하는 게임 2개")을 지금 등록된 게임 목록으로 계산한다.
// 예전에는 25·1·24 같은 숫자를 직접 적어 두어, 게임이 하나 늘 때마다(12.13-8 평균의 3분의 2) 이 시험이 깨졌다.
// 묶는 기준은 ui/host-app.js의 fitOf와 같다: 인원 조건(problemWith)에 맞으면 '모두 함께', 최소 인원은 되면 '몇 명만', 모자라면 '할 수 없는'.
// 빈 묶음은 화면에 제목이 나오지 않으므로 여기서도 뺀다.
// 부활전 게임(meta.kind 'revive', 12.14-12 나눌까 가질까)은 세 묶음에서 빼고 "부활전" 묶음 하나로 '몇 명만'과 '할 수 없는' 사이에 둔다.
// 그 제목은 탈락 기록 중이면 탈락한 사람 수(전체 N − 생존 n)를, 아니면 안내 문구를 쓴다(ui/host-app.js).
function expectedHeads(who, n) {
  const fitOf = (m) => (!problemWith(m, n) ? 'all' : n >= m.minPlayers ? 'some' : 'none');
  const count = { all: 0, some: 0, none: 0 };
  const revive = GAME_LIST.filter((g) => g.meta.kind === 'revive').length;
  for (const g of GAME_LIST) if (g.meta.kind !== 'revive') count[fitOf(g.meta)]++;
  const eve = who === '생존자';
  return [
    count.all && `${who} ${n}명이 모두 함께 하는 게임 ${count.all}개`,
    count.some && `${n}명 가운데 몇 명만 골라서 하는 게임 ${count.some}개`,
    revive && `부활전 ${eve ? `탈락한 ${N - n}명 가운데 몇 명이 다시 살아날 기회를 두고 합니다` : '탈락 기록 중에는 탈락한 사람끼리 합니다'}`,
    count.none && `지금 인원으로는 할 수 없는 게임 ${count.none}개`,
  ].filter(Boolean);
}
/** 명단의 두 번 누르는 작은 버튼(탈락, 되살리기): 한 번 누르면 되묻는 글자로 바뀌고, 한 번 더 누르면 실행된다. */
async function tapTwice(name, label, askLabel) {
  const li = `.roster li:has(.who:text-is("${name}"))`;
  await host.click(`${li} button.mark:text-is("${label}")`);
  await host.waitForSelector(`${li} button.mark.danger:text-is("${askLabel}")`);
  await host.click(`${li} button.mark.danger`);
}

/** 게임 하나를 고르고(참가자는 pick에 적은 이름들. null이면 앱이 미리 골라 준 대로) 끝날 때까지 기다린다. 결과 화면에 머문다. */
let autoSeen = false;
async function playGame(title, pick, capSec, beforeRules = null) {
  await hostClick('게임 고르기');
  await host.click(`.game-card:has(h3:text-is("${title}"))`);
  if (pick) {
    await hostClick('비우기');
    for (const name of pick) await host.click(`.roster .pick:has(.who:text-is("${name}"))`);
  }
  if (beforeRules) await beforeRules();
  await hostClick('규칙 안내로');
  await host.waitForSelector('.lesson-caption');
  if (!autoSeen) { await host.waitForFunction(() => window.__engine.s.phase === 'play', null, { timeout: 60000 }); autoSeen = true; }   // 연습 상대가 준비해서 과반이 되면 저절로 시작한다
  else await host.click('button:has-text("지금 시작")', { timeout: 5000 }).catch(() => {});
  await host.waitForFunction(() => window.__engine.s.phase === 'play');
  const t0 = Date.now();
  while ((await phase()) === 'play') {
    assert.ok(Date.now() - t0 < capSec * 1000, `${title}: ${capSec}초 안에 끝나지 않았습니다`);
    await sleep(200);
  }
  await host.waitForSelector('.result');
  assert.equal(await host.evaluate(() => window.__engine.s.lastError), null);
  const result = await host.evaluate(() => window.__engine.s.result.res);
  log(`${title} 종료 (${((Date.now() - t0) / 1000).toFixed(1)}초): 탈락 ${result.eliminated.length}명`);
  return result;
}
async function toLobby() { await hostClick('대기실로'); await host.waitForFunction(() => window.__engine.s.phase === 'lobby'); }

// ───── 켜기 전: 지금까지와 같은 대기실. 게임 고르기는 인원에 맞춰 묶어서 보여 준다 ─────
assert.ok((await hostText('.lobby h2')).includes(`참가자 ${N}명`));
assert.equal(await host.$('.pill:has-text("탈락 기록 중")'), null);
assert.equal(await phone.$('.eve-me'), null, '켜기 전에는 폰에 생존·탈락 표시가 없다');
await hostClick('게임 고르기');
assert.deepEqual(await heads(), expectedHeads('참가자', N));
assert.equal(await host.$$eval('.game-card', (els) => els.length), GAME_LIST.length);
assert.equal(await host.$$eval('.game-card[disabled]', (els) => els.length), 0);
await shot(host, 'host-setup-before');
await hostClick('취소');

// ───── 탈락 기록 시작 ─────
await shot(host, 'host-lobby-off');
const waiting = await (await browser.newContext()).newPage();
watch(waiting, '미준비 폰');
await waiting.goto(`${base}/play.html?room=${code}`);
await waiting.fill('input[name=name]', '라온');
await waiting.click('button:has-text("참가하기")');
await host.waitForSelector(`.lobby [role=status]:has-text("준비 ${N} / ${N + 1}명")`);
await hostClick('탈락 기록 시작');
await host.waitForSelector('.pill:has-text("탈락 기록 중")');
assert.ok((await hostText('.pill:has-text("탈락 기록 중")')).includes(`생존 ${N}명`));
assert.ok((await hostText('.lobby h2')).includes(`생존 ${N}명`));
assert.equal(await host.$$eval('.roster li button.mark', (els) => els.filter((e) => e.textContent === '탈락').length), N, '이름마다 "탈락" 버튼이 있다');
await waiting.waitForSelector('text=준비를 누르지 않아');
assert.equal(await waiting.textContent('.topbar .code'), code);
assert.equal(await waiting.locator('button, input, .gamebar, .sc-open').count(), 0);
await waiting.close();
await phone.waitForSelector('.eve-me.ok');
assert.ok((await phone.textContent('.eve-me')).includes('생존 중'));
assert.ok((await phone.textContent('.eve-me')).includes(`생존 ${N}명 · 탈락 0명`));
log('탈락 기록 시작: 공용 화면 알약과 명단, 폰의 "생존 중" 표시');
await shot(host, 'host-lobby-on'); await shot(phone, 'phone-lobby-alive');

// ───── 1번째 게임: 네모 세기 10명. 생존자 전원이 미리 골라지고, 탈락이 없어도 순위가 남는다 ─────
const r1 = await playGame('네모 세기', null, 240, async () => {
  assert.equal(await host.$$eval('.roster .pick.sel', (els) => els.length), N, '생존자 전원이 미리 골라진다');
});
assert.equal(r1.eliminated.length, 0);
assert.ok((await hostText('.eve-note')).includes('1번째 게임으로 기록했습니다'));
assert.ok((await hostText('.eve-note')).includes('이 게임은 탈락이 없습니다'));
await shot(host, 'host-result-1');
await toLobby();
assert.equal(await host.$$eval('.eve-log > li', (els) => els.length), 1);
assert.ok((await hostText('.eve-log > li')).includes('탈락 없음'));
await hostClick('순위 보기');
await host.waitForSelector('.eve-log .ranks li');
assert.equal(await host.$$eval('.eve-log .ranks li', (els) => els.length), N, '지난 게임의 순위표에 10명이 모두 있다(통과 5명, 미통과 5명)');
assert.equal(await host.$$eval('.eve-log .ranks .rank', (els) => els.filter((e) => e.textContent === '–').length), 5);
await sleep(1200);                                                            // 화면이 다시 그려져도 펼친 순위표가 닫히지 않는다
assert.equal(await host.$$eval('.eve-log .ranks li', (els) => els.length), N);
await shot(host, 'host-lobby-log-open');
await hostClick('순위 접기');
await host.waitForFunction(() => !document.querySelector('.eve-log .ranks'));

// ───── 2번째 게임: 미통과한 연습 상대 넷이 시간 경매. 앱은 꼴찌 한 명만 탈락으로 남긴다 ─────
const failed = r1.unranked.flatMap((r) => r.ids).filter((id) => id !== me).map(nameOf);
assert.equal(failed.length, 4, '아무것도 누르지 않은 사람 역할 폰과 연습 상대 넷이 미통과');
const r2 = await playGame('시간 경매', failed, 240);
assert.equal(r2.eliminated.length, 1);
const out2 = nameOf(r2.eliminated[0]);
assert.ok((await hostText('.eve-note')).includes(`탈락 1명: ${out2}`));
await shot(host, 'host-result-2');
await toLobby();
assert.deepEqual(await outNames(), [out2]);
assert.ok((await hostText(`.roster.outs li:has(.who:text-is("${out2}"))`)).includes('2번째 · 시간 경매'));
assert.ok((await hostText('.lobby h2')).includes(`생존 ${N - 1}명`) && (await hostText('.lobby h2')).includes('탈락 1명'));

// 순위표 아래 두 명을 떨어뜨리는 진행: 끝에서 둘째를 공용 화면에서 손으로 탈락시킨다
const second = nameOf(r2.rankings.slice().sort((a, b) => b.rank - a.rank).map((r) => r.ids[0]).find((id) => id !== r2.eliminated[0]));
await tapTwice(second, '탈락', '탈락 처리?');
await host.waitForFunction((n) => document.querySelectorAll('.roster.outs li').length === n, 2);
assert.deepEqual((await outNames()).sort(), [out2, second].sort());
assert.ok((await hostText(`.roster.outs li:has(.who:text-is("${second}"))`)).includes('직접 처리'));
assert.ok((await hostText('.eve-log > li.edit')).includes(`탈락 처리: ${second}`));
assert.ok((await hostText('.pill:has-text("탈락 기록 중")')).includes(`생존 ${N - 2}명`));
log(`시간 경매 뒤: 앱이 ${out2} 탈락, 손으로 ${second} 탈락 → 생존 ${N - 2}명`);
await shot(host, 'host-lobby-after-2');

// ───── 3번째 게임: 러시안 룰렛 6명. 8명이 남아 미리 골라지지 않고, 탈락한 사람은 고를 수 없다 ─────
const aliveBots = async () => (await host.$$eval('.roster:not(.outs) .who', (els) => els.map((e) => e.textContent))).filter((n) => n !== '가온');
const six = (await aliveBots()).slice(0, 6);
const r3 = await playGame('러시안 룰렛', six, 300, async () => {
  assert.deepEqual(await heads(), expectedHeads('생존자', N - 2));
  assert.equal(await host.$$eval('.roster .pick.out[disabled]', (els) => els.length), 2, '탈락한 두 명은 고를 수 없게 흐리게 나온다');
  await hostClick('생존자 전원');
  await host.waitForFunction((n) => document.querySelectorAll('.roster .pick.sel').length === n, N - 2);
  assert.ok((await hostText('.setup .hint.bad')).includes('6명까지'));
  await hostClick('비우기');
  for (const name of six) await host.click(`.roster .pick:has(.who:text-is("${name}"))`);
  await shot(host, 'host-setup-8');
});
assert.equal(r3.eliminated.length, 2);
assert.ok((await hostText('.eve-note')).includes('3번째 게임으로 기록했습니다') && (await hostText('.eve-note')).includes('탈락 2명'));
await toLobby();
assert.equal((await outNames()).length, 4);

// ───── 4번째 게임: 흑과 백. 사람 역할 폰은 누르지 않아 시간 초과로 넘어간다. 진 쪽이 탈락한다 ─────
const rival = (await aliveBots())[0];
const r4 = await playGame('흑과 백', ['가온', rival], 240);
assert.equal(r4.eliminated.length, 1);
await shot(phone, 'phone-result-4');
await toLobby();
assert.equal((await outNames()).length, 5);
if (r4.eliminated[0] === me) {
  await phone.waitForSelector('.eve-me.bad');
  assert.ok((await phone.textContent('.eve-me')).includes('4번째 게임 흑과 백에서 탈락했습니다'));
  assert.equal(await phone.textContent('.topbar .tag.bad'), '탈락');
  log('흑과 백: 사람 역할 폰이 져서 폰에 "4번째 게임 흑과 백에서 탈락했습니다"');
} else {
  await phone.waitForSelector('.eve-me.ok');
  assert.ok((await phone.textContent('.eve-me')).includes(`생존 ${N - 5}명 · 탈락 5명`));
  log('흑과 백: 사람 역할 폰이 이겨서 폰에 "생존 중"');
}
await shot(phone, 'phone-lobby-after-4'); await shot(host, 'host-lobby-after-4');

// ───── 5명이 남았다: 6명이 있어야 하는 러시안 룰렛은 누를 수 없고, 오늘 한 게임에는 표시가 붙는다 ─────
await hostClick('게임 고르기');
assert.deepEqual(await heads(), expectedHeads('생존자', 5));
assert.ok((await heads()).some((h) => h.startsWith('지금 인원으로는 할 수 없는 게임')), '5명일 때는 할 수 없는 게임 묶음이 있어야 한다(러시안 룰렛 등)');
const off = '.game-card.off[disabled]:has(h3:text-is("러시안 룰렛"))';
assert.ok((await hostText(off)).includes('1명 모자람') && (await hostText(off)).includes('오늘 1번 함'));
assert.ok((await hostText('.game-card:has(h3:text-is("네모 세기"))')).includes('오늘 1번 함'));
assert.ok(!(await hostText('.game-card:has(h3:text-is("무거운 13"))')).includes('오늘'));
await host.click(off, { force: true });                                       // 눌러도 고를 수 없다
assert.equal(await host.evaluate(() => window.__engine.s.setup.gameId), null);
await shot(host, 'host-setup-5');
await hostClick('취소');

// ───── 되살리기, 사람 역할 폰을 손으로 탈락(이미 탈락했으면 건너뜀) ─────
await tapTwice(second, '되살리기', '되살릴까요?');
await host.waitForFunction((n) => document.querySelectorAll('.roster.outs li').length === n, 4);
assert.ok((await hostText('.eve-log > li.edit')).includes(`되살림: ${second}`));
if (r4.eliminated[0] !== me) {
  await tapTwice('가온', '탈락', '탈락 처리?');
  await phone.waitForSelector('.eve-me.bad');
  assert.ok((await phone.textContent('.eve-me')).includes('공용 화면에서 탈락 처리했습니다'));
  assert.equal(await phone.textContent('.topbar .tag.bad'), '탈락');
  await shot(phone, 'phone-lobby-out');
  await tapTwice('가온', '되살리기', '되살릴까요?');
  await phone.waitForSelector('.eve-me.ok');
}
log(`되살리기: ${second} 복귀`);

// ───── 오늘 결과 보기: 저녁 도중에는 공용 화면에서만 스코어카드를 연다(QUESTIONS 48) ─────
await hostClick('오늘 결과 보기');
await host.waitForSelector('.sc .sc-grid');
assert.ok((await hostText('.sc-head')).includes('오늘의 스코어카드'));
assert.ok((await hostText('.sc-head')).includes('아직 진행 중'), '우승자가 없으면 "아직 진행 중"');
assert.ok((await hostText('.sc-head')).includes('게임 4개'));
assert.ok((await hostText('.sc-grid')).includes('네모 세기') && (await hostText('.sc-grid')).includes('메인 매치'), '첫 게임(10명 전원) = 1라운드 메인 매치');
assert.equal(await host.$('.topbar'), null, '스코어카드는 위쪽 띠 없이 화면 전체에');
assert.equal(await phone.$('.sc'), null, '저녁 도중에는 폰에 스코어카드가 가지 않는다');
await shot(host, 'host-scorecard-mid-1');
await hostClick('2 특별상');
await host.waitForSelector('.sc-awards .sc-aw');
assert.equal(await host.$('.sc-aw:has(.t:text-is("우승"))'), null, '우승자가 없으면 우승 상도 없다');
await shot(host, 'host-scorecard-mid-2');
await hostClick('3 사람별');
await host.waitForSelector('.sc-ptab');
assert.equal(await host.$$eval('.sc-ptab tr', (els) => els.length), N + 1, '사람마다 한 줄(머리 줄 포함)');
await shot(host, 'host-scorecard-mid-3');
await host.click('.sc-foot button:text-is("대기실로")');
await host.waitForSelector('.lobby .roster');
log('오늘 결과 보기: 공용 화면에만 세 쪽, 폰에는 없음');

// ───── 공용 화면 새로고침: 생존·탈락과 지난 게임이 그대로다 ─────
const before = await host.evaluate(() => JSON.stringify(window.__engine.s.eve));
const outsBefore = (await outNames()).sort();
await host.reload();
await host.waitForSelector('.eve-log > li');
assert.equal(await host.evaluate(() => JSON.stringify(window.__engine.s.eve)), before);
assert.deepEqual((await outNames()).sort(), outsBefore);
assert.equal(await host.$$eval('.eve-log > li:not(.edit)', (els) => els.length), 4);
log('공용 화면 새로고침 뒤에도 기록이 그대로');
await shot(host, 'host-lobby-final');

// ───── 한 명만 남으면 스코어카드가 공용 화면과 모든 폰에 저절로 뜬다. 되살려서 둘이 되면 닫힌다 ─────
const keep = (await aliveBots())[0];
for (const name of await host.$$eval('.roster:not(.outs) .who', (els) => els.map((e) => e.textContent))) {
  if (name !== keep) await tapTwice(name, '탈락', '탈락 처리?');
}
await host.waitForSelector('.sc .sc-pod');
assert.ok((await hostText('.sc-pod')).includes(keep) && (await hostText('.sc-pod')).includes('우승'));
await phone.waitForSelector('.sc .sc-tabs');
assert.ok((await phone.textContent('.sc-head')).includes('오늘의 스코어카드'));
await shot(host, 'host-scorecard-fin-1'); await shot(phone, 'phone-scorecard-fin-1');
await phone.click('.sc-tabs button:has-text("특별상")');
await phone.waitForSelector('.sc-aw:has(.t:text-is("우승"))');
assert.ok((await phone.textContent('.sc-aw:has(.t:text-is("우승"))')).includes(keep));
await shot(phone, 'phone-scorecard-fin-2');
await phone.click('.sc-tabs button:has-text("사람별")');
await phone.waitForSelector('.sc-ptab tr.sc-mine');
assert.ok((await phone.textContent('.sc-ptab tr.sc-mine')).includes('가온'), '폰에서는 자기 줄이 표시된다');
await shot(phone, 'phone-scorecard-fin-3');
await phone.click('button:has-text("대기실 화면으로")');
await phone.waitForSelector('button:has-text("오늘의 스코어카드 보기")');
assert.equal(await phone.$('.sc'), null);
await phone.click('button:has-text("오늘의 스코어카드 보기")');
await phone.waitForSelector('.sc .sc-tabs');
await host.click('.sc-foot button:text-is("대기실로")');
await host.waitForSelector('.lobby .roster');
await sleep(1500);
assert.equal(await host.$('.sc'), null, '닫은 뒤에는 다시 저절로 뜨지 않는다');
await tapTwice(keep === second ? out2 : second, '되살리기', '되살릴까요?');
await phone.waitForFunction(() => !document.querySelector('.sc'));
log(`한 명(${keep})만 남기자 공용 화면과 폰에 스코어카드, 되살리자 폰에서 닫힘`);

// ───── 기록 끝내기: 한 번 묻고, 끝내면 전과 같은 대기실로 돌아간다 ─────
await hostClick('탈락 기록 끝내기');
await host.waitForSelector('.controls.ask');
assert.ok((await hostText('.controls.ask')).includes('탈락 기록을 끝낼까요?'));
await shot(host, 'host-lobby-end-ask');
await hostClick('취소');
await host.waitForFunction(() => !document.querySelector('.controls.ask'));
assert.ok(await host.$('.pill:has-text("탈락 기록 중")'));
await hostClick('탈락 기록 끝내기');
await host.click('.controls.ask button.danger');
await host.waitForFunction(() => !document.querySelector('.pill.ok') || ![...document.querySelectorAll('.pill')].some((e) => e.textContent.includes('탈락 기록 중')));
assert.ok((await hostText('.lobby h2')).includes(`참가자 ${N}명`));
assert.equal(await host.$('.roster.outs'), null);
assert.equal(await host.$('.eve-log'), null);
await phone.waitForFunction(() => !document.querySelector('.eve-me'));
assert.equal(await phone.$('.topbar .tag.bad'), null);
log('기록 끝내기: 표시와 기록이 지워지고 참가자 명단은 그대로');

// 같은 명단으로 새 기록을 켜고 한 명을 내보내도 대기실 탈락 칸과 폰 집계에 남아야 한다.
await hostClick('탈락 기록 시작');
await phone.waitForSelector('.eve-me.ok');
const botRow = host.locator('.roster li:has(.who:text-is("연습1"))');
await botRow.locator('button:text-is("×")').click();
await botRow.locator('button:text-is("탈주 처리?")').click();
await botRow.locator('.tag:text-is("탈주")').waitFor();
assert.equal(await botRow.locator('button').count(), 0);
assert.deepEqual(await outNames(), ['연습1']);
assert.ok((await hostText('.roster-head')).includes(`생존 ${N - 1}명 (탈락 1명`));
await phone.waitForSelector(`.eve-me:has-text("생존 ${N - 1}명 · 탈락 1명")`);
await shot(host, 'host-departure');
log('탈주 표시, 조작 버튼 없음, 공용·폰 집계 일치');

assert.deepEqual(errors, [], '브라우저 오류가 없어야 한다');
log('전부 통과');
await browser.close();
await relay.close();
