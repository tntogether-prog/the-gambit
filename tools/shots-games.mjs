// 새로 넣은 게임의 화면을 장면별로 캡처한다. 눈으로 확인하는 용도.
// 로컬 시험 서버를 띄우고 크롬에서 공용 화면 1개와 폰 여러 대를 열어, 화면의 버튼을 실제로 눌러 가며 장면을 만든다.
//   node tools/shots-games.mjs <출력폴더> [게임 id, 쉼표로 여러 개. 생략하면 전부] [공용화면 가로x세로=1366x768]
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';
import { BOTS } from '../core/bots.js';
import { makeRng } from '../core/rng.js';
import * as WB from '../games/wall-baduk.logic.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = process.argv[2] || 'shots-games';
const ONLY = (process.argv[3] || '').split(',').filter(Boolean);
const [HW, HH] = (process.argv[4] || '1366x768').split('x').map(Number);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await mkdir(OUT, { recursive: true });
const config = await readFile(`${ROOT}config.js`, 'utf8');
const relay = await startRelay({ port: 0, quiet: true, files: { '/config.js': config } });
const base = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
const watch = (page, tag) => { page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); }); };
const NAMES = ['가온', '나래', '다온', '라온', '마루', '바다'];

/** 방 하나를 열고 폰 n대를 넣은 뒤 게임을 시작한다. */
async function open(title, n) {
  const host = await (await browser.newContext({ viewport: { width: HW, height: HH }, deviceScaleFactor: 2 })).newPage();
  watch(host, '공용');
  await host.goto(`${base}/host.html?new=1`);
  await host.waitForSelector('.code.xl');
  const code = (await host.textContent('.code.xl')).trim();
  const phones = [];
  for (let i = 0; i < n; i++) {
    const vp = i === 0 ? { width: 390, height: 844 } : { width: 360, height: 640 };
    const page = await (await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage();
    watch(page, `폰${i + 1}`);
    await page.goto(`${base}/play.html?room=${code}`);
    await page.fill('input[name=name]', NAMES[i]);
    await page.click('button:has-text("참가하기")');
    await page.waitForSelector('text=대기실');
    phones.push(page);
  }
  await host.click('button:has-text("게임 고르기")');
  await host.click(`.game-card:has(h3:text-is("${title}"))`);
  await host.click('button:has-text("규칙 안내로")');
  await host.waitForSelector('.rule-list');
  await sleep(300);
  return { host, phones };
}
const st = (host) => host.evaluate(() => window.__engine.s.game.st);
const until = (host, fn, arg) => host.waitForFunction(fn, arg, { timeout: 60000 });
/** 엔진의 다음 타이머가 곧 울리도록 게임 안의 마감 시각을 앞당긴다(규칙 숫자는 건드리지 않고 기다리는 시간만 줄인다). */
const hurry = (host, ms) => host.evaluate((d) => { const e = window.__engine; if (e.s.game && e.s.game.st) { e.logic().shiftTime(e.s.game.st, -d); e.pump(); } }, ms);
const overflow = (page) => page.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, y: document.documentElement.scrollHeight - window.innerHeight }));

/** 폰에서 누르는 것(버저, 숫자판, 글자판, 판의 칸, 큰 버튼) 가운데 가장 아래에 있는 것의 아래 끝이 화면 높이를 얼마나 넘는지(px). 0 이하면 스크롤 없이 다 눌린다. */
const reach = (page) => page.evaluate(() => {
  const els = [...document.querySelectorAll('main.phone button:not(:disabled)')].filter((e) => e.offsetParent);
  return els.length ? Math.round(Math.max(...els.map((e) => e.getBoundingClientRect().bottom)) + window.scrollY - window.innerHeight) : null;   // 스크롤된 만큼 더해 문서 기준으로 잰다
});

async function snap(tag, name, { host, phones }, which = [0, 1]) {
  await sleep(350);
  const over = [await overflow(host)];
  const press = [];
  await host.screenshot({ path: `${OUT}/${tag}-${name}-host.png` });
  for (const i of which) { over.push(await overflow(phones[i])); press.push(await reach(phones[i])); await phones[i].screenshot({ path: `${OUT}/${tag}-${name}-phone${i + 1}.png`, fullPage: true }); }
  // 장면마다 찍은 폰의 순서(장면을 만든 쪽이 정한 순서. 보통 차례인 사람이 먼저)를 남긴다. 한 장으로 붙일 때 쓴다.
  await writeFile(`${OUT}/${tag}-${name}.order`, which.map((i) => i + 1).join(','));
  console.log(`${tag} ${name}: 가로 넘침 ${over.map((o) => o.x).join('/')} · 세로 넘침 ${over.map((o) => o.y).join('/')} (공용/폰 순서) · 폰에서 누르는 것이 화면 아래로 넘는 정도 ${press.map((v) => (v === null ? '-' : v)).join('/')}`);
}

const SCENES = {
  async hexagon() {
    const room = await open('헥사곤', 2);
    const { host, phones } = room;
    await snap('hexagon', '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    await snap('hexagon', '1-memo', room);
    await until(host, () => window.__engine.s.game.st.phase === 'open');
    await snap('hexagon', '2-open', room);
    // 폰1이 버저를 누르고 정답 줄을 고른다
    const s = await st(host);
    const first = s.lines[0].split('-').map(Number);
    await phones[0].click('.hx-buzz');
    await phones[0].waitForSelector('button.hx-cell');
    for (const i of first.slice(0, 2)) await phones[0].click(`button.hx-cell[data-cell="${i}"]`);
    await snap('hexagon', '3-name', room);
    await phones[0].click(`button.hx-cell[data-cell="${first[2]}"]`);
    await phones[0].click('button:has-text("확정")');
    await until(host, () => window.__engine.s.game.st.phase === 'open');
    await snap('hexagon', '4-hit', room);
    // 폰2가 버저를 누르고 틀린 줄을 고른다
    await phones[1].click('.hx-buzz');
    await phones[1].waitForSelector('button.hx-cell');
    const wrong = [[3, 4, 5], [0, 1, 2], [7, 8, 9]].find((l) => !s.lines.includes(l.join('-')));
    for (const i of wrong) await phones[1].click(`button.hx-cell[data-cell="${i}"]`);
    await phones[1].click('button:has-text("확정")');
    await until(host, () => window.__engine.s.game.st.phase === 'open');
    await snap('hexagon', '5-wrong', room);
    // 남은 정답을 모두 맞혀 판을 닫는다
    for (const key of s.lines.slice(1)) {
      await phones[0].click('.hx-buzz');
      await phones[0].waitForSelector('button.hx-cell');
      for (const i of key.split('-')) await phones[0].click(`button.hx-cell[data-cell="${i}"]`);
      await phones[0].click('button:has-text("확정")');
      await until(host, () => ['open', 'gap'].includes(window.__engine.s.game.st.phase));
    }
    await until(host, () => window.__engine.s.game.st.phase === 'gap');
    await snap('hexagon', '6-closed', room);
  },

  async 'black-white-2'() {
    const room = await open('흑과 백 II', 2);
    const { host, phones } = room;
    const tag = 'black-white-2';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    await snap(tag, '1-choose', room);
    const uid = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const phoneOf = (id) => phones[uid.indexOf(id)];
    const type = async (page, n) => { for (const d of String(n)) await page.click(`.key:text-is("${d}")`); };
    const bid = async (n, shotName = null) => {
      const s = await st(host);
      const actor = s.phase === 'lead' ? s.lead : s.pids.find((id) => id !== s.lead);
      const page = phoneOf(actor);
      await page.waitForSelector('.keypad');
      await type(page, n);
      if (shotName) await snap(tag, shotName, room);
      await page.click('.sq-entry button:has-text("내기")');
      await until(host, ([ph, r]) => { const g = window.__engine.s.game.st; return g.phase !== ph || g.round !== r; }, [s.phase, s.round]);
    };
    const s0 = await st(host);
    await phoneOf(s0.chooser).click('button:has-text("내가 먼저")');
    await until(host, () => window.__engine.s.game.st.phase === 'lead');
    await bid(15, '2-lead-typing');
    await snap(tag, '3-follow', room);
    await bid(7);
    await snap(tag, '4-after-round', room);
    for (const n of [3, 12, 30, 0, 9, 21]) await bid(n);
    await snap(tag, '5-midgame', room);
    // 끝까지: 선은 1, 후는 0을 내서 누군가 5점에 닿게 한다
    for (let i = 0; i < 12 && (await st(host)).phase !== 'over'; i++) await bid((await st(host)).phase === 'lead' ? 1 : 0).catch(() => {});
    await host.waitForSelector('.result');
    await snap(tag, '6-result', room);
  },

  async 'formula-signal'() {
    const room = await open('수식 신호등', 2);
    const { host, phones } = room;
    const tag = 'formula-signal';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const KEY = { '-': '−', '*': '×', '/': '÷' };
    const type = async (page, text) => { for (const ch of text) await page.click(`.fs-keys .key:text-is("${KEY[ch] || ch}")`); };
    await type(phones[0], '12+3=10+5');
    await type(phones[1], '02+3=10-5');                                    // 0으로 시작하는 수: 잠글 수 없다는 안내가 보인다
    await snap(tag, '1-secret', room);
    await phones[0].click('button:has-text("이 식으로 잠그기")');
    await phones[1].click('.key:has-text("지움")');
    await type(phones[1], '18/3=24/4');
    await phones[0].waitForSelector('text=비밀식을 잠갔습니다');
    await snap(tag, '2-secret-locked', room);
    await phones[1].click('button:has-text("이 식으로 잠그기")');
    await until(host, () => window.__engine.s.game.st.phase === 'guess');
    const guess = async (i, text, wait = true) => {
      const round = (await st(host)).round;
      await phones[i].waitForSelector('.fs-keys');
      await type(phones[i], text);
      await phones[i].click('button:has-text("이 추측 내기")');
      if (wait && i === 1) await until(host, (r) => { const g = window.__engine.s.game.st; return g.phase !== 'guess' || g.round !== r; }, round);
    };
    await guess(0, '12+3=45-6'); await snap(tag, '3-guess-waiting', room);
    await guess(1, '111111111');
    await guess(0, '18/2=27/3'); await guess(1, '10+2=15-3');
    await type(phones[0], '18/3=');
    await snap(tag, '4-guess-round3', room);
    await type(phones[0], '25/5');
    await phones[0].click('button:has-text("이 추측 내기")');
    await guess(1, '12+3=10+6');
    // 기록이 가장 길 때(12차례째, 기록 열한 줄)에도 글자판이 화면 안에 있는지 본다
    for (let r = 4; r <= 11; r++) { await guess(0, '18/3=30/5'); await guess(1, '12+3=10+7'); }
    await type(phones[0], '18/3=24/4'); await type(phones[1], '12+3=');
    await snap(tag, '4b-guess-round12', room);
    await phones[0].click('button:has-text("이 추측 내기")');
    await guess(1, '12+3=10+8');
    await host.waitForSelector('.result');
    await snap(tag, '5-result', room);
  },

  async 'time-auction'() {
    const room = await open('시간 경매', 4);
    const { host, phones } = room;
    const tag = 'time-auction';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    await snap(tag, '1-before-first', room);
    const phase = (ph) => until(host, (x) => window.__engine.s.game && window.__engine.s.game.st.phase === x, ph);
    const down = (i) => phones[i].dispatchEvent('.ta-hold', 'pointerdown', { pointerId: 1, bubbles: true });
    const up = (i) => phones[i].evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 })));
    const heldBy = (n) => until(host, (k) => Object.keys(window.__engine.s.game.st.held).length === k, n);
    // 첫 경매: 가온·다온·라온이 누르고 나래는 누르지 않는다
    await phase('ready');
    for (const i of [0, 2, 3]) await down(i);
    await heldBy(3);
    await snap(tag, '2-ready', room);
    await phase('run');
    await sleep(1200);
    await snap(tag, '3-run', room);
    await up(2); await sleep(700); await up(3); await sleep(900); await up(0);
    await phase('gap');
    await snap(tag, '4-result', room);
    // 남은 경매는 기다리는 시간만 줄여서 빨리 돌린다(규칙 숫자는 그대로). 누르는 사람과 시간을 바꿔 가며 낙찰, 불참을 섞는다
    await host.evaluate(() => { const c = window.__engine.s.game.st.cfg; c.readyMs = 900; c.gapMs = 500; });
    const plan = [[1, 3], [], [0, 1], [2], [1], [0, 3], [3], [1, 2], [], [0], [2, 3], [1], [0, 2], [3], [1], [0], [2], [1, 3]];
    for (let k = 0; k < plan.length; k++) {
      await until(host, (r) => { const g = window.__engine.s.game; return g && g.st.round === r && (g.st.phase === 'gap' || g.st.phase === 'ready'); }, k + 2);
      for (const i of plan[k]) await down(i);
      await heldBy(plan[k].length);
      if (k === 8) await snap(tag, '5-midgame', room);
      await until(host, (r) => { const g = window.__engine.s.game; return !g || g.st.round !== r || g.st.phase === 'run' || window.__engine.s.phase !== 'play'; }, k + 2);
      for (const i of plan[k]) { await sleep(250 + 200 * plan[k].indexOf(i)); await up(i); }
    }
    await host.waitForSelector('.result');
    await snap(tag, '6-result', room);
    // 여섯 명이 아무도 누르지 않으면 모두 동률이라 꼴찌 결정 단판으로 간다(화면이 가장 빽빽한 경우)
    const six = await open('시간 경매', 6);
    await six.host.click('button:has-text("게임 시작")');
    await until(six.host, () => window.__engine.s.phase === 'play');
    await six.host.evaluate(() => { const c = window.__engine.s.game.st.cfg; c.readyMs = 300; c.gapMs = 200; });
    await until(six.host, () => !!window.__engine.s.game.st.playoff);
    await six.host.evaluate(() => { const c = window.__engine.s.game.st.cfg; c.readyMs = 5000; c.gapMs = 6000; window.__engine.s.game.st.until += 5000; });
    await sleep(900);
    await snap(tag, '7-playoff-notice', six);
    await until(six.host, () => window.__engine.s.game.st.phase === 'ready');
    const d6 = (i) => six.phones[i].dispatchEvent('.ta-hold', 'pointerdown', { pointerId: 1, bubbles: true });
    const u6 = (i) => six.phones[i].evaluate(() => window.dispatchEvent(new PointerEvent('pointerup', { pointerId: 1 })));
    for (const i of [0, 1, 2, 3, 4]) await d6(i);
    await until(six.host, () => Object.keys(window.__engine.s.game.st.held).length === 5);
    await snap(tag, '8-playoff-ready', six);
    await until(six.host, () => window.__engine.s.game.st.phase === 'run');
    for (const i of [4, 3, 2, 1, 0]) { await sleep(400); await u6(i); }
    await six.host.waitForSelector('.result');
    await snap(tag, '9-playoff-result', six);
  },
  async 'russian-roulette'() {
    const room = await open('러시안 룰렛', 6);
    const { host, phones } = room;
    const tag = 'russian-roulette';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    /** 지금 차례인 사람의 폰 번호(0부터). 게임이 끝났으면 -1. */
    const cur = async () => {
      await until(host, () => window.__engine.s.phase !== 'play' || window.__engine.s.game.st.phase === 'turn');
      if (await host.evaluate(() => window.__engine.s.phase !== 'play')) return -1;
      const i = uids.indexOf((await st(host)).cur);
      await phones[i].waitForSelector('.rr-acts');
      return i;
    };
    const other = (i) => (i === 0 ? 1 : 0);
    const pick = async (i, act, pair, n) => {
      await phones[i].click(`.rr-act:has-text("${act}")`);
      if (pair) await phones[i].click(`.rr-pairs:not(.three) .btn:text-is("${pair}")`);
      if (n) await phones[i].click(`.rr-pairs.three .btn:text-is("${n}")`);
    };
    const go = async (i) => {
      const no = (await st(host)).no;
      await phones[i].click('.btn.primary.wide');
      await until(host, (k) => window.__engine.s.phase !== 'play' || window.__engine.s.game.st.no !== k || window.__engine.s.game.st.phase !== 'turn', no);
    };
    // 1번째 차례: 혼자 보기
    const a = await cur();
    await snap(tag, '1-turn', room, [a, other(a)]);
    await pick(a, '혼자 보기', '2·3');
    await snap(tag, '2-choose', room, [a]);
    await go(a);
    await snap(tag, '3-envelope', room, [a, other(a)]);
    // 2번째 차례: 공개 조사
    const b = await cur();
    await pick(b, '공개 조사', '4·5');
    await go(b);
    await snap(tag, '4-public-peek', room, [b, a]);
    // 3·4번째 차례: 적립 3 + 3 = 6이 되어 두 번째 사람이 카드 두 장을 바꾼다
    const c = await cur();
    await pick(c, '적립', '1·2', 3);
    if (c !== 0) await snap(tag, '5-save-choose', room, [c]);              // 고를 것이 가장 많은 장면이라 작은 폰(360×640)에서 찍는다
    await go(c);
    const d = await cur();
    await pick(d, '적립', '6·1', 3);
    if (c === 0) await snap(tag, '5-save-choose', room, [d]);
    await go(d);
    await snap(tag, '6-swap', room, [d, c]);
    // 5번째 차례: 화살표 두 자리
    const e = await cur();
    await pick(e, '화살표 두 자리');
    await go(e);
    await snap(tag, '7-arrow', room, [e, other(e)]);
    // 남은 차례는 결과를 보여 주는 시간만 줄여서 빨리 돌린다(규칙 숫자는 그대로). 두 명이 0이 되면 다시 6초로 돌려 놓고 마지막 장면을 찍는다
    await host.evaluate(() => { window.__engine.s.game.st.cfg.showMs = 300; });
    let slow = false;
    for (;;) {
      const i = await cur();
      if (i < 0) break;
      const s = await st(host);
      const zeros = uids.map((u, k) => (s.bal[u] === 0 ? k : -1)).filter((k) => k >= 0);
      if (!slow && zeros.length >= 2) {
        slow = true;
        await host.evaluate(() => { window.__engine.s.game.st.cfg.showMs = 6000; });
        await snap(tag, '8-two-out-of-credit', room, [zeros[0], i]);
      }
      const bal = s.bal[uids[i]];
      if (bal >= 4) await pick(i, '화살표 두 자리'); else if (bal >= 3) await pick(i, '화살표 한 자리'); else if (bal >= 2) await pick(i, '혼자 보기', '3·4'); else await pick(i, '공개 조사', '5·6');
      await go(i);
      if (await host.evaluate(() => window.__engine.s.phase === 'play' && window.__engine.s.game.st.ending)) await snap(tag, '9-ending', room, [i, other(i)]);
    }
    await host.waitForSelector('.result');
    await snap(tag, '10-result', room);
  },
  async 'piggy-bank'() {
    const room = await open('돼지 저금통', 4);
    const { host, phones } = room;
    const tag = 'piggy-bank';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const playing = () => host.evaluate(() => window.__engine.s.phase === 'play');
    const phaseIs = (ph) => until(host, (x) => window.__engine.s.phase !== 'play' || window.__engine.s.game.st.phase === x, ph);
    const put = async (i, b, w, to) => {
      await phones[i].waitForSelector('.pb-pick.to');
      await phones[i].locator('.pb-pick').nth(0).locator(`.btn:text-is("${b}")`).click();
      await phones[i].locator('.pb-pick').nth(1).locator(`.btn:text-is("${w}")`).click();
      await phones[i].click(`.pb-pick.to .btn:text-is("${NAMES[to]}")`);
    };
    const send = async (i) => { await phones[i].click('.btn.primary.wide'); await phaseIs('answer'); };
    const answer = async (i, n) => {
      await phones[i].waitForSelector('.keypad');
      for (const d of String(n)) await phones[i].click(`.keypad .key:text-is("${d}")`);
      await phones[i].click('.sq-entry .btn.primary');
      await phaseIs('doubt');
    };
    const doubt = async (i) => { await phones[i].click('.pb-doubt'); await phaseIs('open'); };
    const others = (i) => [0, 1, 2, 3].filter((x) => x !== i);
    // 1번째 차례: 검정 2, 흰색 1을 넣어 보내고, 받은 사람이 틀리게 답하고, 다른 사람이 의심한다
    let s = await st(host);
    const a = uids.indexOf(s.cur);
    const r = others(a).find((x) => x !== 0) ?? others(a)[0];              // 받는 사람은 작은 폰으로
    const d = others(a).find((x) => x !== r);
    await snap(tag, '1-put', room, [a, r]);
    await put(a, 2, 1, r);
    await snap(tag, '2-put-choose', room, [a]);
    await send(a);
    await snap(tag, '3-answer', room, [r, d]);
    await answer(r, 2);
    await snap(tag, '4-doubt', room, [d, r]);
    await doubt(d);
    await snap(tag, '5-open', room, [d, r]);
    await hurry(host, 8000);
    await phaseIs('put');
    // 2번째 차례: 의심 없이 넘어간다(받은 사람이 맞게 답한다)
    s = await st(host);
    const t2 = uids.indexOf(s.cur);
    await put(t2, 0, 2, a);
    await send(t2);
    s = await st(host);
    await answer(a, s.cups[s.ann.cup].w);
    await hurry(host, 10000);
    await phaseIs('put');
    // 리셋표 세 장: 작은 폰 한 대만 내지 않고 리셋 도전을 한다
    const turnNow = uids.indexOf((await st(host)).cur);
    const cand = [1, 2, 3].find((x) => x !== turnNow) ?? 1;
    const givers = others(cand);
    await phones[givers[0]].click('.pb-ticket .btn');
    await snap(tag, '6-ticket-ask', room, [givers[0]]);
    await phones[givers[0]].click('.pb-ticket.armed .btn.danger');
    for (const i of givers.slice(1)) { await phones[i].click('.pb-ticket .btn'); await phones[i].click('.pb-ticket.armed .btn.danger'); }
    await phaseIs('guess');
    await phones[cand].waitForSelector('.pb-guess');
    s = await st(host);
    const inPlay = Object.keys(s.cups).map(Number).sort((x, y) => x - y);
    for (let k = 0; k < inPlay.length; k++) {                                // 실제 내용대로 맞힌다(장면을 만들려고 엔진의 값을 읽는다)
      const cup = s.cups[inPlay[k]];
      const row = phones[cand].locator('.pb-guess').nth(k);
      for (let n = 1; n < cup.b; n++) await row.locator('span').nth(0).locator('.btn:text-is("+")').click();
      for (let n = 1; n < cup.w; n++) await row.locator('span').nth(1).locator('.btn:text-is("+")').click();
    }
    await snap(tag, '7-reset-guess', room, [cand, givers[0]]);
    await phones[cand].click('.btn.primary:has-text("이대로 맞히기")');
    await phaseIs('reset');
    await snap(tag, '8-reset-result', room, [cand, givers[0]]);
    await hurry(host, 8000);
    await phaseIs('put');
    // 끝까지: 점수가 가장 높은 사람이 의심하고 가장 낮은 사람이 틀리게 답한다
    let seen = false;
    for (let k = 0; k < 40 && await playing(); k++) {
      await phaseIs('put');
      if (!await playing()) break;
      s = await st(host);
      const t = uids.indexOf(s.cur);
      const byScore = others(t).sort((x, y) => s.score[uids[y]] - s.score[uids[x]]);
      const D = byScore[0], R = byScore[byScore.length - 1];
      if (s.reached && !seen) { seen = true; await snap(tag, '9-reached-five', room, [t, R]); }
      await put(t, 1, 0, R);
      await send(t);
      await answer(R, 99);
      await doubt(D);
      await hurry(host, 8000);
      await until(host, () => window.__engine.s.phase !== 'play' || window.__engine.s.game.st.phase !== 'open');
    }
    await host.waitForSelector('.result');
    await snap(tag, '10-result', room);
  },
  async 'wall-baduk'() {
    const room = await open('벽바둑', 3);
    const { host, phones } = room;
    const tag = 'wall-baduk';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const rng = makeRng(7);
    const keyOf = (g) => `${g.stage}:${g.phase}:${g.placeNo}:${g.turnNo}`;
    const playing = () => host.evaluate(() => window.__engine.s.phase === 'play');
    const moved = (prev) => until(host, (p) => { const e = window.__engine.s; if (e.phase !== 'play') return true; const g = e.game.st; return `${g.stage}:${g.phase}:${g.placeNo}:${g.turnNo}` !== p; }, prev);
    const cellSel = (i) => `.wb-cell[data-cell="${i}"]`;
    const submit = async (i, g) => { await phones[i].click('.btn.primary.wide'); await moved(keyOf(g)); };
    /** 가상 참가자의 판단으로 한 수를 보낸다(화면을 거치지 않는다). */
    const auto = async (g) => {
      const pid = g.cur, i = uids.indexOf(pid);
      let a = null;
      while (!a) a = BOTS['wall-baduk'](WB.publicView(g), WB.playerView(g, pid), pid, rng, 0);
      await phones[i].evaluate((x) => window.__session.sendGame(x), a);
      await moved(keyOf(g));
    };
    const other = (i) => [0, 1, 2].find((x) => x !== i);

    // 말 놓기: 첫 사람이 빈칸을 고른 모습
    let g = await st(host);
    let i = uids.indexOf(g.cur);
    await phones[i].click(cellSel(WB.cellOf('C3')));
    await snap(tag, '1-place', room, [i, other(i)]);
    await submit(i, g);
    for (g = await st(host); g.phase === 'place'; g = await st(host)) await auto(g);

    // 첫 수: 말을 고르고, 두 걸음 간 뒤, 벽을 세울 쪽을 고른다
    i = uids.indexOf(g.cur);
    const mine = g.pieces.findIndex((q) => q.o === g.cur && [0, 1, 2, 3].some((d) => { const nx = WB.neighbor(q.c, d); return nx >= 0 && !g.pieces.some((x) => x.c === nx); }));
    await phones[i].click(cellSel(g.pieces[mine].c));
    await snap(tag, '2-move-pick', room, [i]);
    await phones[i].click('.wb-cell[data-go]');
    if (await phones[i].$('.wb-cell[data-go]')) await phones[i].click('.wb-cell[data-go]');
    await phones[i].click('.wb-dirs .btn:not([disabled])');
    await snap(tag, '3-move-wall', room, [i]);
    await submit(i, g);
    g = await st(host);
    await snap(tag, '4-after-move', room, [uids.indexOf(g.cur), i]);

    // 둘째 수: 말을 옮기지 않고 제자리에서 벽만 세운다(말을 누른 뒤 벽 쪽만 고른다)
    i = uids.indexOf(g.cur);
    await phones[i].click(cellSel(g.pieces.find((q) => q.o === g.cur).c));
    await snap(tag, '4b-stay-pick', room, [i]);
    await phones[i].click('.wb-dirs .btn:not([disabled])');
    await snap(tag, '4c-stay-wall', room, [i]);
    await submit(i, g);
    g = await st(host);
    await snap(tag, '4d-after-stay', room, [uids.indexOf(g.cur), i]);

    // 이어서 가상 참가자의 판단으로 끝까지 둔다. 도중에 철거권을 쓰는 모습, 갇혀서 쉬는 모습, 3인전 결과, 재대결을 찍는다
    const done = { ticket: false, rest: false, mid: false, between: false, duelPlace: false, duelMid: false };
    while (await playing()) {
      g = await st(host);
      i = uids.indexOf(g.cur);
      if (g.phase === 'between') {
        if (!done.between) { done.between = true; await snap(tag, '7-between', room, [0, 1]); }
        await hurry(host, 15000);
        await until(host, () => window.__engine.s.phase !== 'play' || window.__engine.s.game.st.stage === 2);
        continue;
      }
      if (g.phase === 'place') {
        if (!done.duelPlace) {
          done.duelPlace = true;
          const free = [...Array(49).keys()].find((c) => !g.pieces.some((q) => q.c === c) && c > 20);
          await phones[i].click(cellSel(free));
          await snap(tag, '8-duel-place', room, [i, [0, 1, 2].find((x) => !g.players.includes(uids[x]))]);
          await submit(i, g);
        } else await auto(g);
        continue;
      }
      if (g.stage === 1 && !done.rest && g.skipped.some((x) => x.why === 'rest')) { done.rest = true; await snap(tag, '6-rest', room, [uids.indexOf(g.skipped.find((x) => x.why === 'rest').id), i]); }
      if (g.stage === 1 && !done.mid && g.turnNo === 10) { done.mid = true; await snap(tag, '5-midgame', room, [i, other(i)]); }
      if (g.stage === 2 && !done.duelMid && g.turnNo === 12) { done.duelMid = true; await snap(tag, '9-duel-mid', room, [i, [0, 1, 2].find((x) => !g.players.includes(uids[x]))]); }
      if (g.stage === 1 && !done.ticket && g.tickets[g.cur]) {
        // 철거권: 벽 너머로 한 걸음 갈 수 있는 내 말이 있으면 화면에서 눌러서 쓴다
        const hit = WB.legalMoves(g, g.cur, { ticket: true }).find((m) => m.brk && m.path.length === 1);
        if (hit) {
          done.ticket = true;
          await phones[i].click('.wb-acts .btn:has-text("철거권 쓰기")');
          await phones[i].click(cellSel(g.pieces[hit.p].c));
          await phones[i].click(cellSel(hit.to));
          await phones[i].click(`.wb-dirs .btn:has-text("${WB.DIR_NAMES[hit.wall]}")`);
          await snap(tag, '5-ticket', room, [i]);
          await submit(i, g);
          continue;
        }
      }
      await auto(g);
    }
    await host.waitForSelector('.result');
    await snap(tag, '10-result', room);
  },
  async gradation() {
    const room = await open('그라데이션', 3);
    const { host, phones } = room;
    const tag = 'gradation';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const idx = (id) => uids.indexOf(id);
    const keyOf = (g) => `${g.matchNo}:${g.phase}:${g.round}:${g.pend ? 1 : 0}:${Object.values(g.nums).filter(Boolean).length}`;
    const moved = (prev) => until(host, (p) => { const e = window.__engine.s; if (e.phase !== 'play') return true; const g = e.game.st; return `${g.matchNo}:${g.phase}:${g.round}:${g.pend ? 1 : 0}:${Object.values(g.nums).filter(Boolean).length}` !== p; }, prev);
    const send = async (i, a) => { const g = await st(host); await phones[i].evaluate((x) => window.__session.sendGame(x), a); await moved(keyOf(g)); };
    const submit = async (i) => { const g = await st(host); await phones[i].click('.btn.primary.wide'); await moved(keyOf(g)); };
    const type = async (i, nums) => { for (const n of nums) await phones[i].click(`.keypad .key:text-is("${n}")`); };
    /** 한 번 겨룬다(화면을 거치지 않는다): 선이 먼저, 상대가 다음. cups는 { 폰 번호: 낼 통 } */
    const round = async (cups) => {
      let g = await st(host);
      const lead = idx(g.lead), follow = idx(g.pair.find((id) => id !== g.lead));
      await send(lead, { t: 'pick', m: g.matchNo, r: g.round, i: cups[lead] });
      await send(follow, { t: 'pick', m: g.matchNo, r: g.round, i: cups[follow] });
      g = await st(host);
      await hurry(host, 6000);
      await moved(keyOf(g));
    };

    // 배치: 숫자를 고르는 모습, 다 고른 모습, 합이 30을 넘은 모습
    let g = await st(host);
    const [a, b] = g.pair.map(idx), w = idx(g.waiting);
    await type(a, [0, 0, 1, 3]);
    await snap(tag, '1-place', room, [a, w]);
    await type(a, [6, 9, 9]);
    await snap(tag, '2-place-ready', room, [a]);
    await submit(a);
    await type(b, [1, 2, 3, 7, 8, 9, 9]);
    await snap(tag, '3-place-over', room, [b, a]);
    await phones[b].click('.keypad .key.word');
    await type(b, [1, 2, 2, 3, 4, 5, 6]);
    await submit(b);

    // 선이 통을 고르고, 상대에게 색만 보이고, 둘 다 낸 뒤 공개되는 모습
    await phones[a].locator('.gr-mine .gr-cup').nth(6).click();
    await snap(tag, '4-lead-pick', room, [a, b]);
    await submit(a);
    await phones[b].locator('.gr-mine .gr-cup').nth(6).click();
    await snap(tag, '5-follow', room, [b, a, w]);
    await submit(b);
    await snap(tag, '6-show', room, [a, b]);
    g = await st(host);
    await hurry(host, 6000);
    await moved(keyOf(g));

    // 첫 대국의 나머지: 9:5, 6:4, 3:1, 0:2, 0:2, 1:3 → 선이던 사람이 4 대 3으로 이긴다
    const orderA = [5, 4, 3, 0, 1, 2], orderB = [5, 4, 0, 1, 2, 3];
    for (let k = 0; k < 6; k++) {
      if (k === 3) { g = await st(host); await phones[idx(g.lead)].locator('.gr-mine button.gr-cup').first().click(); await snap(tag, '7-mid', room, [idx(g.lead), w]); }
      await round({ [a]: orderA[k], [b]: orderB[k] });
    }
    await until(host, () => window.__engine.s.game.st.phase === 'between');
    await snap(tag, '8-between', room, [a, b]);
    g = await st(host);
    await hurry(host, 12000);
    await moved(keyOf(g));

    // 둘째 대국: 이긴 사람이 쉬던 사람과 겨룬다. 이긴 사람이 다시 이겨서 끝난다
    g = await st(host);
    const [c, d] = g.pair.map(idx), rest = idx(g.waiting);
    await send(c, { t: 'place', m: g.matchNo, nums: [0, 1, 2, 3, 4, 5, 6] });
    await snap(tag, '9-match2-place', room, [d, rest]);
    await send(d, { t: 'place', m: g.matchNo, nums: [0, 1, 2, 3, 4, 5, 6] });
    const C = [6, 5, 4, 3, 2, 1, 0], D = [5, 4, 3, 2, 6, 1, 0];                 // 6:5, 5:4, 4:3, 3:2, 2:6, 같음, 같음
    for (let k = 0; k < 7; k++) await round({ [c]: C[k], [d]: D[k] });
    await host.waitForSelector('.result');
    await snap(tag, '10-result', room, [c, d]);
  },
  async 'indian-poker'() {
    const room = await open('인디언 포커', 2);
    const { host, phones } = room;
    const tag = 'indian-poker';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const idx = (id) => uids.indexOf(id);
    const keyOf = (g) => `${g.hand}:${g.k}:${g.phase}:${g.seq}`;
    const moved = (prev) => until(host, (p) => { const e = window.__engine.s; if (e.phase !== 'play') return true; const g = e.game.st; return `${g.hand}:${g.k}:${g.phase}:${g.seq}` !== p; }, prev);
    const press = async (i, sel) => { const g = await st(host); await phones[i].click(sel); await moved(keyOf(g)); };
    const RAISE = '.ip-ctl .btn.primary.wide', CALL = '.ip-ctl .btn.ok.wide', FOLD = '.ip-ctl .btn.warn.wide';
    const plus = async (i, times) => { for (let k = 0; k < times; k++) { await phones[i].click('.ip-raise .btn:text-is("+")'); await sleep(80); } };
    /** 이번 판의 카드를 정한다(장면을 만들려는 것이고 규칙 숫자는 건드리지 않는다): 선의 카드, 상대의 카드. 선과 상대의 폰 번호를 돌려준다. */
    const cards = async (lead, other) => {
      await host.evaluate(([l, o]) => { const e = window.__engine, g = e.s.game.st; for (const id of g.pids) g.card[id] = id === g.lead ? l : o; e.dirty = true; e.pump(); }, [lead, other]);
      await sleep(400);
      const g = await st(host);
      return [idx(g.lead), idx(g.pids.find((id) => id !== g.lead))];
    };
    const nextHand = async () => { const g = await st(host); await hurry(host, 8000); await moved(keyOf(g)); };

    // 첫 판: 선이 4, 상대가 9. 선이 2개 더 걸고, 상대가 맞추고 3개 더 걸고, 선이 맞춰서 공개
    let [L, O] = await cards(4, 9);
    await snap(tag, '1-lead', room, [L, O]);
    await plus(L, 1);
    await press(L, RAISE);
    await plus(O, 2);
    await snap(tag, '2-follow', room, [O, L]);
    await press(O, RAISE);
    await press(L, CALL);
    await snap(tag, '3-showdown', room, [L, O]);
    await nextHand();

    // 둘째 판: 선이 10을 들고 포기한다 → 판돈에 더해 10개를 낸다
    [L, O] = await cards(10, 6);
    await press(L, RAISE);
    await plus(O, 1);
    await press(O, RAISE);
    await press(L, FOLD);
    await snap(tag, '4-fold-ten', room, [L, O]);
    await nextHand();

    // 셋째 판: 7 대 7 → 판돈이 다음 판으로 넘어간다
    [L, O] = await cards(7, 7);
    await plus(L, 1);
    await press(L, RAISE);
    await press(O, CALL);
    await snap(tag, '5-tie', room, [L, O]);
    await nextHand();

    // 넷째 판: 넘어온 판돈이 있다. 선이 3을 들고 최대로 걸고, 상대(8)가 맞춰서 끝난다
    [L, O] = await cards(3, 8);
    await snap(tag, '6-carry', room, [L, O]);
    await phones[L].click('.ip-raise .btn:has-text("최대")');
    await press(L, RAISE);
    await snap(tag, '7-allin', room, [O, L]);
    await press(O, CALL);
    await snap(tag, '8-last', room, [O, L]);
    await nextHand();
    await host.waitForSelector('.result');
    await snap(tag, '9-result', room, [O, L]);
  },
  async 'double-sided-poker'() {
    const room = await open('양면포커', 2);
    const { host, phones } = room;
    const tag = 'double-sided-poker';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const idx = (id) => uids.indexOf(id);
    const keyOf = (g) => `${g.hand}:${g.k}:${g.phase}:${g.seq}`;
    const moved = (prev) => until(host, (p) => { const e = window.__engine.s; if (e.phase !== 'play') return true; const g = e.game.st; return `${g.hand}:${g.k}:${g.phase}:${g.seq}` !== p; }, prev);
    const press = async (i, sel) => { const g = await st(host); await phones[i].click(sel); await moved(keyOf(g)); };
    const RAISE = '.ip-ctl .btn.primary.wide', CALL = '.ip-ctl .btn.ok.wide', OPEN = CALL, FOLD = '.ip-ctl .btn.warn.wide', DBL = '.ip-ctl .dp-dbl';
    const plus = async (i, times) => { for (let k = 0; k < times; k++) { await phones[i].click('.ip-raise .btn:text-is("+")'); await sleep(80); } };
    const face = async (i, side) => { await phones[i].click(`.dp-choose .btn:nth-of-type(${side === 'F' ? 1 : 2})`); await sleep(120); };
    /** 이번 판의 카드를 정한다(장면을 만들려는 것이고 규칙 숫자는 건드리지 않는다): 선의 [앞, 뒤], 상대의 [앞, 뒤]. 선과 상대의 폰 번호를 돌려준다. */
    const cards = async (lead, other) => {
      await host.evaluate(([l, o]) => { const e = window.__engine, g = e.s.game.st; for (const id of g.pids) { const c = id === g.lead ? l : o; g.card[id] = { f: c[0], b: c[1] }; } e.dirty = true; e.pump(); }, [lead, other]);
      await sleep(400);
      const g = await st(host);
      return [idx(g.lead), idx(g.pids.find((id) => id !== g.lead))];
    };
    const nextHand = async () => { const g = await st(host); await hurry(host, 8000); await moved(keyOf(g)); };

    // 첫 판(매뉴얼 손계산): 선은 앞 4·뒤 7, 상대는 앞 8·뒤 5. 선이 앞면으로 3개를 더 걸고, 상대가 양면을 선언(6개)하고, 선이 공개한다
    let [L, O] = await cards([4, 7], [8, 5]);
    await snap(tag, '1-lead', room, [L, O]);
    await face(L, 'F');
    await plus(L, 2);
    await snap(tag, '2-lead-picked', room, [L, O]);
    await press(L, RAISE);
    await snap(tag, '3-follow', room, [O, L]);
    await press(O, DBL);
    await snap(tag, '4-answer', room, [L, O]);
    await press(L, OPEN);
    await snap(tag, '5-double-win', room, [O, L]);
    await nextHand();

    // 둘째 판: 선은 뒷면 5로 1개, 상대는 앞면 8로 맞추고 2개 더, 선이 맞춰서 공개 → 뒷면 5 대 앞면 8
    [L, O] = await cards([2, 5], [8, 3]);
    await face(L, 'B');
    await press(L, RAISE);
    await face(O, 'F');
    await plus(O, 1);
    await press(O, RAISE);
    await snap(tag, '6-locked', room, [L, O]);
    await press(L, CALL);
    await snap(tag, '7-showdown', room, [L, O]);
    await nextHand();

    // 셋째 판: 양면 실패. 선은 앞면 6, 상대는 8·5로 양면을 선언하지만 5가 6보다 작다
    [L, O] = await cards([6, 3], [8, 5]);
    await face(L, 'F');
    await plus(L, 1);
    await press(L, RAISE);
    await press(O, DBL);
    await press(L, OPEN);
    await snap(tag, '8-double-fail', room, [O, L]);
    await nextHand();

    // 넷째 판: 양면 선언에 포기 → 판돈에 더해 10개
    [L, O] = await cards([9, 2], [3, 2]);
    await face(L, 'F');
    await press(L, RAISE);
    await press(O, DBL);
    await press(L, FOLD);
    await snap(tag, '9-fold-to-double', room, [L, O]);
    await nextHand();

    // 다섯째 판: 앞면 6 대 뒷면 6 → 판돈이 다음 판으로 넘어간다
    [L, O] = await cards([6, 3], [1, 6]);
    await face(L, 'F');
    await press(L, RAISE);
    await face(O, 'B');
    await press(O, CALL);
    await snap(tag, '10-tie', room, [L, O]);
    await nextHand();

    // 여섯째 판: 넘어온 판돈이 있다. 선이 앞면 3으로 최대로 걸고 상대(앞면 9)가 맞춰서 끝난다
    [L, O] = await cards([3, 8], [9, 2]);
    await face(L, 'F');
    await phones[L].click('.ip-raise .btn:has-text("최대")');
    await snap(tag, '11-carry-max', room, [L, O]);
    await press(L, RAISE);
    await face(O, 'F');
    await press(O, CALL);
    await snap(tag, '12-last', room, [O, L]);
    await nextHand();
    await host.waitForSelector('.result');
    await snap(tag, '13-result', room, [O, L]);
  },
  async monorail() {
    const tag = 'monorail';
    let room = await open('모노레일', 2);
    let { host, phones } = room;
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const turnPhone = async (h) => { const g = await st(h); return uids.indexOf(g.phase === 'prove' ? g.pids[g.claim.prover] : g.pids[g.cur]); };
    const shape = (p, s) => p.click(`.mr-shapes .btn[data-shape="${s}"]`);
    const cell = (p, x, y) => p.click(`.mr-c[data-x="${x}"][data-y="${y}"]`);
    const lay = async (p, list) => { for (const [x, y, s] of list) { await shape(p, s); await cell(p, x, y); await sleep(60); } };
    /** 판을 정해 놓는다(장면을 만들려는 것이고 규칙 숫자는 건드리지 않는다): [x, y, 모양, 놓은 자리]. */
    const setBoard = (h, list, more = {}) => h.evaluate(([l, m]) => {
      const e = window.__engine, g = e.s.game.st;
      g.tiles = [{ x: 0, y: 0, s: 'A', by: null }, { x: 1, y: 0, s: 'B', by: null }, ...l.map(([x, y, s, by]) => ({ x, y, s, by }))];
      g.used = l.length; Object.assign(g, m); e.dirty = true; e.pump();
    }, [list, more]);
    const moved = async (h, n) => until(h, (k) => { const e = window.__engine.s; return e.phase !== 'play' || e.game.st.n !== k || e.game.st.phase !== 'play'; }, n);

    // 첫 차례: 모양을 골라 빈칸 두 곳에 깔아 본다(세로 한 줄)
    let T = await turnPhone(host);
    await lay(phones[T], [[-1, 0, 'ES'], [-1, 1, 'NE']]);
    await snap(tag, '1-first', room, [T, 1 - T]);
    // ㄴ자로 세 장: 놓을 수 없다는 안내
    await lay(phones[T], [[0, 1, 'H']]);
    await snap(tag, '2-bent', room, [T]);
    await cell(phones[T], 0, 1);                                         // 다시 눌러 뺀다
    let g = await st(host);
    await phones[T].click('.mr-go');
    await moved(host, g.n);
    // 몇 차례 뒤: 판을 정해 두고 다음 사람이 한 줄 세 장을 깔아 본다
    await setBoard(host, [[-1, 0, 'ES', 0], [-1, 1, 'NE', 0], [3, 0, 'H', 1], [-2, 1, 'V', 0], [-2, 2, 'V', 0], [2, -1, 'H', 1], [3, -1, 'H', 1]], { n: 4, last: { by: 1, tiles: [[2, -1, 'H'], [3, -1, 'H']] } });
    T = await turnPhone(host);
    await lay(phones[T], [[0, 1, 'H'], [1, 1, 'H'], [2, 1, 'WN']]);
    await snap(tag, '3-line', room, [T, 1 - T]);
    // 고리 완성 직전: 한 장만 남은 둘레에 마지막 장을 깔고 놓는다
    await setBoard(host, [[-1, 0, 'ES', 0], [-1, 1, 'NE', 0], [0, 1, 'H', 1], [1, 1, 'H', 1], [2, 1, 'WN', 0]], { n: 6, last: { by: 0, tiles: [[2, 1, 'WN']] } });
    T = await turnPhone(host);
    await lay(phones[T], [[2, 0, 'SW']]);
    await snap(tag, '4-closing', room, [T, 1 - T]);
    await phones[T].click('.mr-go');
    await host.waitForSelector('.result');
    await snap(tag, '5-loop-win', room, [T, 1 - T]);

    // 둘째 방: 불가능 선언과 증명
    room = await open('모노레일', 2);
    ({ host, phones } = room);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids2 = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const turn2 = async () => { const k = await st(host); return uids2.indexOf(k.phase === 'prove' ? k.pids[k.claim.prover] : k.pids[k.cur]); };
    // 8×4 둘레(철로 18장)에서 아래 줄 가운데 세 칸을 뺀 15장: 남은 1장으로는 메울 수 없다(매뉴얼 손계산)
    const path = [[-3, 0, 'ES'], [-2, 0, 'H'], [-1, 0, 'H'], [2, 0, 'H'], [3, 0, 'H'], [4, 0, 'SW'], [4, 1, 'V'], [4, 2, 'V'], [4, 3, 'WN'], [3, 3, 'H'], [-1, 3, 'H'], [-2, 3, 'H'], [-3, 3, 'NE'], [-3, 2, 'V'], [-3, 1, 'V']];
    await setBoard(host, path.map((t, i) => [...t, i % 2]), { n: 9, last: { by: 0, tiles: [[-1, 3, 'H'], [-2, 3, 'H']] } });
    T = await turn2();
    await phones[T].click('.mr-ask-btn');
    await snap(tag, '6-claim-ask', room, [T, 1 - T]);
    await phones[T].click('.mr-claim');
    await until(host, () => window.__engine.s.game.st.phase === 'prove');
    const P = await turn2();
    await lay(phones[P], [[1, 3, 'H']]);
    await snap(tag, '7-prove', room, [P, 1 - P]);
    await phones[P].click('.mr-go');
    await snap(tag, '8-prove-ask', room, [P]);
    await phones[P].click('.mr-prove');
    await host.waitForSelector('.result');
    await snap(tag, '9-proof-failed', room, [P, 1 - P]);
  },
  async 'nine-mens-morris'() {
    const room = await open('나인 멘스 모리스', 2);
    const { host, phones } = room;
    const tag = 'nine-mens-morris';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const keyOf = (g) => `${g.seq}:${g.ply}:${g.phase}`;
    const moved = (prev) => until(host, (p) => { const e = window.__engine.s; if (e.phase !== 'play') return true; const g = e.game.st; return `${g.seq}:${g.ply}:${g.phase}` !== p; }, prev);
    /** 폰 번호: side(0 검은 말, 1 흰 말)의 사람이 든 폰 */
    let g = await st(host);
    const phoneOf = (side) => uids.indexOf(g.pids[side]);
    const send = async (side, a) => { const now = await st(host); await phones[phoneOf(side)].evaluate((x) => window.__session.sendGame(x), { ...a, g: now.seq, n: now.ply }); await moved(keyOf(now)); };
    const tap = async (side, name) => { await phones[phoneOf(side)].click(`.nm-pt[aria-label="${name}"]`); await sleep(120); };
    const confirm = async (side) => { const now = await st(host); await phones[phoneOf(side)].click('.nm-acts .btn.primary.wide'); await moved(keyOf(now)); };
    /** 장면을 만들려고 판을 정해 놓는다(규칙 숫자는 건드리지 않는다). black·white는 점 이름 목록. */
    const setPos = async (black, white, extra = {}) => {
      await host.evaluate(async ([b, w, x]) => {
        const nm = await import('/games/nine-mens-morris.logic.js');
        const e = window.__engine, s = e.s.game.st;
        const board = Array(nm.POINTS.length).fill(null);
        for (const p of b) board[nm.pointOf(p)] = 0;
        for (const p of w) board[nm.pointOf(p)] = 1;
        Object.assign(s, { board, hand: [0, 0], last: null, log: [], stale: null, quiet: 0 }, x);
        e.dirty = true; e.pump();
      }, [black, white, extra]);
      await sleep(400);
    };
    const L = g.lead, O = 1 - L;

    // 놓는 단계: 선이 A1·D1에 놓고 G1에 놓아 밀을 만든다 → 뗄 말을 고른다
    await snap(tag, '1-place', room, [phoneOf(L), phoneOf(O)]);
    await send(L, { t: 'place', to: 'A1' });
    await send(O, { t: 'place', to: 'B2' });
    await send(L, { t: 'place', to: 'D1' });
    await send(O, { t: 'place', to: 'B4' });
    await tap(L, 'G1');
    await snap(tag, '2-mill-pick', room, [phoneOf(L), phoneOf(O)]);
    await tap(L, 'B4');
    await snap(tag, '3-mill-ready', room, [phoneOf(L)]);
    await confirm(L);
    await snap(tag, '4-after-take', room, [phoneOf(O), phoneOf(L)]);

    // 옮기는 단계: 내 말을 누르면 갈 수 있는 옆 점이 밝게 표시된다
    await setPos(['A1', 'D1', 'G1', 'G4', 'B6', 'D6', 'E3'], ['A7', 'D7', 'B2', 'F2', 'C4', 'E5', 'F4'], { cur: 0, ply: 18 });
    await tap(0, 'E3');
    await snap(tag, '5-move', room, [phoneOf(0), phoneOf(1)]);
    await tap(0, 'D3');
    await confirm(0);
    await send(1, { t: 'move', from: 'C4', to: 'C3' });

    // 말이 세 개: 어느 빈 점으로나 간다. 교착을 세는 표시가 나온다
    await setPos(['A1', 'D1', 'G4'], ['A7', 'D7', 'B2', 'F2', 'C4'], { cur: 0, ply: 60, stale: 6, quiet: 6 });
    await tap(0, 'G4');
    await snap(tag, '6-fly', room, [phoneOf(0), phoneOf(1)]);
    await tap(0, 'G1');
    await tap(0, 'C4');
    await confirm(0);
    await snap(tag, '7-after-fly', room, [phoneOf(1), phoneOf(0)]);

    // 흰 말이 두 개가 되어 첫 판이 끝난다
    await setPos(['A1', 'D1', 'G4', 'E3'], ['A7', 'D7', 'B2'], { cur: 0, ply: 70 });
    await send(0, { t: 'move', from: 'G4', to: 'G1', take: 'B2' });
    await snap(tag, '8-game-end', room, [phoneOf(0), phoneOf(1)]);
    g = await st(host);
    await hurry(host, 12000);
    await moved(keyOf(g));
    await snap(tag, '9-game2', room, [phoneOf(O), phoneOf(L)]);

    // 둘째 판도 검은 말이 이겨서 2 대 0으로 끝난다
    await setPos(['A1', 'D1', 'G4', 'E3'], ['A7', 'D7', 'B2'], { cur: 0, ply: 40 });
    await send(0, { t: 'move', from: 'G4', to: 'G1', take: 'B2' });
    g = await st(host);
    await hurry(host, 12000);
    await host.waitForSelector('.result');
    await snap(tag, '10-result', room, [phoneOf(0), phoneOf(1)]);
  },
  async 'laser-janggi'() {
    const room = await open('레이저 장기', 2);
    const { host, phones } = room;
    const tag = 'laser-janggi';
    await snap(tag, '0-rules', room, [0]);
    await host.click('button:has-text("게임 시작")');
    await until(host, () => window.__engine.s.phase === 'play');
    const uids = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    const keyOf = (g) => `${g.gameNo}:${g.ply}:${g.phase}`;
    const moved = (prev) => until(host, (p) => { const e = window.__engine.s; if (e.phase !== 'play') return true; const g = e.game.st; return `${g.gameNo}:${g.ply}:${g.phase}` !== p; }, prev);
    /** 폰 번호: side(0 검은 편, 1 흰 편)의 사람이 든 폰 */
    let g = await st(host);
    const phoneOf = (side) => uids.indexOf(g.pids[side]);
    const tap = async (side, name) => { await phones[phoneOf(side)].click(`.lj-c[data-cell="${name}"]`); await sleep(120); };
    const confirm = async (side) => { const now = await st(host); await phones[phoneOf(side)].click('.lj-go'); await moved(keyOf(now)); };
    /** 장면을 만들려고 판을 정해 놓는다(규칙 숫자는 건드리지 않는다). list: ['A1', 주인, 종류, 방향] 묶음들. */
    const setPos = async (list, extra = {}) => {
      await host.evaluate(async ([l, x]) => {
        const lj = await import('/games/laser-janggi.logic.js');
        const e = window.__engine, s = e.s.game.st;
        const cells = Array(64).fill(null);
        for (const [name, o, t, d = 0] of l) cells[lj.cellOf(name)] = { o, t, d };
        Object.assign(s, { cells, last: null }, x);
        e.dirty = true; e.pump();
      }, [list, extra]);
      await sleep(400);
    };
    const L = g.lead, O = 1 - L;
    const mine = (side, black, white) => (side === 0 ? black : white);     // 흰 편은 180도 돌린 자리

    // 첫 수: 선이 사각 기사를 골라 시계 방향으로 돌린다
    await snap(tag, '1-start', room, [phoneOf(L), phoneOf(O)]);
    await tap(L, mine(L, 'A3', 'H6'));
    await snap(tag, '2-pick', room, [phoneOf(L)]);
    await phones[phoneOf(L)].click('.lj-rot [data-rot="cw"]');
    await snap(tag, '3-turn-ready', room, [phoneOf(L)]);
    await confirm(L);
    await snap(tag, '4-after-turn', room, [phoneOf(O), phoneOf(L)]);
    // 둘째 수: 상대가 삼각 기사를 대각선으로 한 칸 옮긴다
    await tap(O, mine(O, 'A6', 'H3'));
    await tap(O, mine(O, 'B7', 'G2'));
    await snap(tag, '5-move-ready', room, [phoneOf(O)]);
    await confirm(O);
    await snap(tag, '6-after-move', room, [phoneOf(L), phoneOf(O)]);

    // 분기 말을 옮겨 빛을 둘로 나눈다: 지나간 가지는 흰 삼각의 거울 없는 면에 맞고, 꺾인 가지는 거울 두 개를 거쳐 되돌아온다
    const mid = [['A1', 0, 'L', 1], ['H8', 1, 'L', 3], ['B4', 0, 'K'], ['G5', 1, 'K'], ['C2', 0, 'S', 0], ['A8', 1, 'S', 1],
      ['D6', 0, 'T', 1], ['B6', 0, 'T', 0], ['A3', 0, 'Q', 1], ['C5', 0, 'T', 0], ['F1', 1, 'T', 0], ['G6', 1, 'Q', 3], ['E4', 1, 'T', 2], ['H3', 1, 'T', 2], ['F7', 1, 'Q', 2]];
    await setPos(mid, { cur: 0, ply: 24 });
    await tap(0, 'C2');
    await tap(0, 'D1');
    await snap(tag, '7-split-ready', room, [phoneOf(0)]);
    await confirm(0);
    await snap(tag, '8-split-hit', room, [phoneOf(1), phoneOf(0)]);

    // 두 왕이 한꺼번에 맞으면 선을 바꿔 한 번 다시 한다
    const both = [['A1', 0, 'L', 1], ['H8', 1, 'L', 3], ['D5', 0, 'K'], ['G1', 1, 'K'], ['D2', 0, 'S', 0], ['A8', 1, 'S', 1],
      ['B6', 0, 'T', 0], ['A3', 0, 'Q', 1], ['F6', 1, 'T', 2], ['H3', 1, 'T', 2], ['F7', 1, 'Q', 2]];
    await setPos(both, { cur: 0, ply: 40 });
    await tap(0, 'D2');
    await tap(0, 'D1');
    await confirm(0);
    await snap(tag, '9-both-kings', room, [phoneOf(0), phoneOf(1)]);
    g = await st(host);
    await hurry(host, 12000);
    await moved(keyOf(g));
    g = await st(host);
    await snap(tag, '10-again', room, [phoneOf(g.lead), phoneOf(1 - g.lead)]);

    // 흰 편이 삼각 기사를 올려 검은 왕을 맞힌다
    const fin = [['A1', 0, 'L', 1], ['H8', 1, 'L', 3], ['E3', 0, 'K'], ['G5', 1, 'K'], ['H1', 0, 'S', 1], ['A8', 1, 'S', 1],
      ['B6', 0, 'T', 0], ['A3', 0, 'Q', 1], ['C4', 0, 'T', 1], ['E7', 1, 'T', 1], ['H3', 1, 'T', 2], ['F6', 1, 'Q', 2]];
    await setPos(fin, { cur: 1, ply: 31 });
    await tap(1, 'E7');
    await tap(1, 'E8');
    await confirm(1);
    await host.waitForSelector('.result');
    await snap(tag, '11-result', room, [phoneOf(1), phoneOf(0)]);
  },
};

for (const [id, scene] of Object.entries(SCENES)) {
  if (ONLY.length && !ONLY.includes(id)) continue;
  await scene();
}
console.log(errors.length ? `브라우저 오류:\n${errors.join('\n')}` : '브라우저 오류 없음');
await browser.close(); await relay.close();
