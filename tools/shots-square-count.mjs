// 네모 세기의 구조 있는 판(1 가득, 곱셈, 음수, 덩어리, 같은 숫자 묶음)을 게임 순서대로 띄워 놓고 화면을 캡처한다.
// 문제 수 15까지가 0, 1, 2단계이고, 21문제째에 3단계(1 가득 판)가 처음 나온다.
// 문제 화면과 정답 공개(풀이) 화면을 공용 화면과 폰 두 대(큰 폰, 작은 폰)에서 찍는다. 눈으로 확인하는 용도.
//   node tools/shots-square-count.mjs <출력폴더> [공용화면 가로x세로=1366x768] [문제 수=15] [인원=2]
// 인원을 17로 주면 캡처하는 폰 두 대 말고도 15명이 더 들어와 공용 화면의 참가자 목록이 실제 모임처럼 찬다.
import { readFile, mkdir } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const ROOT = fileURLToPath(new URL('..', import.meta.url));
const OUT = process.argv[2] || 'shots-square-count';
const [HW, HH] = (process.argv[3] || '1366x768').split('x').map(Number);
const COUNT = Number(process.argv[4] || 15);
const PEOPLE = Math.max(2, Number(process.argv[5] || 2));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
await mkdir(OUT, { recursive: true });
let config = await readFile(`${ROOT}config.js`, 'utf8');
// 몸풀기 없이 1번부터 구조 있는 판. 아무도 답을 내지 않고 공용 화면에서 넘기기만 하므로 게임은 끝나지 않는다.
// 문제 사이 시간(풀이 15초 + 3, 2, 1)은 실제 값 그대로 두고, 풀이 화면을 찍은 뒤 공용 화면의 "바로 다음 문제"로 넘어간다
const before = "need: 2, mainCount: 30, gapMs: 18000, countMs: 3000 }";
if (!config.includes(before)) throw new Error('config.js의 네모 세기 설정 줄이 바뀌었다. 이 도구의 바꿀 문자열을 맞춰 달라.');
config = config.replace(before, "need: 2, mainCount: 30, gapMs: 18000, countMs: 3000, ramp: [0, 0] }");
const relay = await startRelay({ port: 0, quiet: true, files: { '/config.js': config } });
const base = `http://127.0.0.1:${relay.port}`;
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox'] });
const errors = [];
const watch = (page, tag) => { page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); }); };
const shot = (page, name) => page.screenshot({ path: `${OUT}/${name}.png` });

const host = await (await browser.newContext({ viewport: { width: HW, height: HH } })).newPage();
watch(host, '공용');
await host.goto(`${base}/host.html?new=1`);
await host.waitForSelector('.code.xl');
const code = (await host.textContent('.code.xl')).trim();
const phones = [];
const NAMES = ['가온', '상대', '가람', '나래', '다온', '라온', '마루', '바다', '사랑', '아름', '자람', '차오름', '카이', '타래', '파랑', '하늘', '한결', '새벽', '노을', '이슬'];
for (let i = 0; i < PEOPLE; i++) {
  const vp = i === 0 ? { width: 390, height: 844 } : { width: 360, height: 640 };
  const page = await (await browser.newContext({ viewport: vp, isMobile: true, hasTouch: true })).newPage();
  watch(page, `폰${i + 1}`);
  await page.goto(`${base}/play.html?room=${code}`);
  await page.fill('input[name=name]', NAMES[i] || `참가자${i + 1}`);
  await page.click('button:has-text("참가하기")');
  await page.waitForSelector('text=대기실');
  phones.push(page);
}
await host.click('button:has-text("게임 고르기")');
await host.click('.game-card:has(h3:text-is("네모 세기"))');
await host.click('button:has-text("규칙 안내로")');
await host.waitForSelector('.rule-list');
await sleep(300);
await shot(host, '00-host-rules');
await host.click('button:has-text("게임 시작")');
const waitQ = (qi) => host.waitForFunction((n) => window.__engine.s.game && window.__engine.s.game.st.phase === 'q' && window.__engine.s.game.st.qi === n, qi, { timeout: 20000 });
const overflow = (page) => page.evaluate(() => ({ x: document.documentElement.scrollWidth - window.innerWidth, y: document.documentElement.scrollHeight - window.innerHeight }));
for (let q = 1; q <= COUNT; q++) {
  await waitQ(q - 1); await sleep(1200);
  const info = await host.evaluate(() => { const q = window.__engine.s.game.st.q; return { kind: q.kind, text: `${q.kind} ${q.grid.length}x${q.grid[0].length} 목표 ${q.target} 정답 ${q.answer}`, how: (q.how || []).map((p) => `${p.label}${p.expr ? ': ' + p.expr : ''} = ${p.n}`) }; });
  const tag = `${String(q).padStart(2, '0')}-${info.kind}`;
  const over = [await overflow(host), await overflow(phones[0]), await overflow(phones[1])];
  console.log(`문제 ${q}: ${info.text} | 넘침(공용/큰 폰/작은 폰) 가로 ${over.map((o) => o.x).join('/')} 세로 ${over.map((o) => o.y).join('/')}`);
  for (const line of info.how) console.log(`     ${line}`);
  await shot(host, `${tag}-host-q`); await shot(phones[0], `${tag}-phone-q`); await shot(phones[1], `${tag}-small-q`);
  await host.click('button:has-text("이 문제 넘기기")'); await sleep(200);
  await host.click('button:has-text("한 번 더 누르면 실행")'); await sleep(900);
  const over2 = [await overflow(host), await overflow(phones[0]), await overflow(phones[1])];
  console.log(`     공개 화면 넘침 가로 ${over2.map((o) => o.x).join('/')} 세로 ${over2.map((o) => o.y).join('/')}`);
  await shot(host, `${tag}-host-reveal`); await shot(phones[0], `${tag}-phone-reveal`); await shot(phones[1], `${tag}-small-reveal`);
  await host.click('button:has-text("바로 다음 문제")');
}
console.log(errors.length ? `브라우저 오류:\n${errors.join('\n')}` : '브라우저 오류 없음');
await browser.close(); await relay.close();
