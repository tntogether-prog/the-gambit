// 새로 넣은 게임의 화면을 장면별로 캡처한다. 눈으로 확인하는 용도.
// 로컬 시험 서버를 띄우고 크롬에서 공용 화면 1개와 폰 여러 대를 열어, 화면의 버튼을 실제로 눌러 가며 장면을 만든다.
//   node tools/shots-games.mjs <출력폴더> [게임 id, 쉼표로 여러 개. 생략하면 전부] [공용화면 가로x세로=1366x768]
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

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
const hurry = (host, ms) => host.evaluate((d) => { const e = window.__engine; e.s.game.st && e.game.logic.shiftTime(e.s.game.st, -d); e.touch && e.touch(); }, ms);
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
};

for (const [id, scene] of Object.entries(SCENES)) {
  if (ONLY.length && !ONLY.includes(id)) continue;
  await scene();
}
console.log(errors.length ? `브라우저 오류:\n${errors.join('\n')}` : '브라우저 오류 없음');
await browser.close(); await relay.close();
