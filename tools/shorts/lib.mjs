// 설명 영상 재료 캡처 공용 도구: 로컬 시험 서버와 실제 크롬으로 앱을 띄워, 화면의 버튼을 눌러 장면을 만들고 찍는다.
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
import { fileURLToPath } from 'node:url';
const REPO = process.env.REPO || fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, '');
const { startRelay } = await import(`${REPO}/server/relay.js`);

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [HW, HH] = (process.env.HOST_VP || '1024x768').split('x').map(Number);
export const HOST_VP = { width: HW, height: HH };
export const PHONE_VP = { width: 390, height: 844 };
const NAMES = ['가온', '나래'];

export async function launch({ files = {} } = {}) {
  const config = await readFile(`${REPO}/config.js`, 'utf8');
  const relay = await startRelay({ port: 0, quiet: true, files: { '/config.js': config, ...files } });
  const base = `http://127.0.0.1:${relay.port}`;
  const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--font-render-hinting=none'] });
  const errors = [];
  const watch = (page, tag) => { page.on('pageerror', (e) => errors.push(`${tag}: ${e.message}`)); page.on('console', (m) => { if (m.type() === 'error') errors.push(`${tag} console: ${m.text()}`); }); };
  /** 방 하나를 열고 폰 두 대를 넣은 뒤 규칙 안내까지 간다. */
  async function open(title, n = 2) {
    const host = await (await browser.newContext({ viewport: HOST_VP, deviceScaleFactor: 2 })).newPage();
    watch(host, '공용');
    await host.goto(`${base}/host.html?new=1`);
    await host.waitForSelector('.code.xl');
    const code = (await host.textContent('.code.xl')).trim();
    const phones = [];
    for (let i = 0; i < n; i++) {
      const page = await (await browser.newContext({ viewport: PHONE_VP, isMobile: true, hasTouch: true, deviceScaleFactor: 2 })).newPage();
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
    const uid = await Promise.all(phones.map((p) => p.evaluate(() => window.__session.uid)));
    return { host, phones, uid, phoneOf: (id) => phones[uid.indexOf(id)] };
  }
  async function close() { await browser.close(); relay.server ? relay.server.close() : relay.close && relay.close(); }
  return { open, close, errors, base, relay, browser };
}

export const st = (host) => host.evaluate(() => window.__engine.s.game.st);
export const until = (host, fn, arg) => host.waitForFunction(fn, arg, { timeout: 30000 });

/** 화면 한 장과, 이름 붙인 요소들의 자리(CSS px, 화면 기준)를 함께 남긴다. sels: { 이름: 선택자 } (여럿이면 배열로). */
export async function shot(page, out, name, sels = {}) {
  await sleep(250);
  const rects = await page.evaluate((sels) => {
    const o = {};
    const box = (e) => { const b = e.getBoundingClientRect(); return [Math.round(b.x), Math.round(b.y), Math.round(b.width), Math.round(b.height)]; };
    for (const [k, sel] of Object.entries(sels)) {
      if (Array.isArray(sel)) {                       // [선택자, 속성]: 속성 값(숫자)을 번호로 삼는다
        o[k] = [];
        for (const e of document.querySelectorAll(sel[0])) o[k][Number(e.getAttribute(sel[1]))] = box(e);
        continue;
      }
      const r = [...document.querySelectorAll(sel)].map(box);
      o[k] = r.length === 1 ? r[0] : r;
    }
    const bar = document.querySelector('.topbar');
    if (bar) o.topbar = box(bar);
    return o;
  }, sels);
  await mkdir(out, { recursive: true });
  await page.screenshot({ path: `${out}/${name}.png` });
  await writeFile(`${out}/${name}.json`, JSON.stringify({ vp: page.viewportSize(), rects }));
  console.log('찍음', name);
  return rects;
}
