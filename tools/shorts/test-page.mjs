// 검수 페이지를 로컬에서 열어 영상이 뜨고 대본 줄이 장면으로 보내는지 본다.
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const TYPES = { html: 'text/html; charset=utf-8', mp4: 'video/mp4', jpg: 'image/jpeg' };
const srv = createServer(async (q, r) => {
  const f = q.url === '/' ? 'index.html' : decodeURIComponent(q.url.slice(1));
  try {
    const buf = await readFile(`page/${f}`);
    const range = /bytes=(\d+)-(\d*)/.exec(q.headers.range || '');
    if (range) { const a = Number(range[1]), b = range[2] ? Number(range[2]) : buf.length - 1; r.writeHead(206, { 'content-type': TYPES[f.split('.').pop()], 'content-range': `bytes ${a}-${b}/${buf.length}`, 'accept-ranges': 'bytes', 'content-length': b - a + 1 }); r.end(buf.subarray(a, b + 1)); }
    else { r.writeHead(200, { 'content-type': TYPES[f.split('.').pop()], 'accept-ranges': 'bytes', 'content-length': buf.length }); r.end(buf); }
  } catch { r.writeHead(404); r.end(); }
}).listen(0);
const base = `http://127.0.0.1:${srv.address().port}/`;
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--autoplay-policy=no-user-gesture-required'] });
const errors = [];
for (const [name, vp] of [['wide', { width: 1280, height: 900 }], ['phone', { width: 390, height: 844 }]]) {
  const page = await (await browser.newContext({ viewport: vp, deviceScaleFactor: 1 })).newPage();
  page.on('pageerror', (e) => errors.push(`${name}: ${e.message}`));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(`${name} console: ${m.text()}`); });
  await page.goto(base); await page.waitForLoadState('networkidle');
  const meta = await page.evaluate(() => [...document.querySelectorAll('video')].map((v) => ({ d: Number(v.duration.toFixed(1)), w: v.videoWidth, h: v.videoHeight })));
  await page.click('#black-white .cue[data-k="3"]');
  await page.waitForTimeout(1500);
  const after = await page.evaluate(() => { const v = document.querySelector('#black-white video'); return { t: Number(v.currentTime.toFixed(1)), paused: v.paused, on: [...document.querySelectorAll('#black-white .cue')].findIndex((c) => c.classList.contains('on')) }; });
  await page.click('#gyeol-hap-mg .cue[data-k="4"]');
  await page.waitForTimeout(1500);
  const mgAfter = await page.evaluate(() => { const v = document.querySelector('#gyeol-hap-mg video'); return { t: Number(v.currentTime.toFixed(1)), paused: v.paused, on: [...document.querySelectorAll('#gyeol-hap-mg .cue')].findIndex((c) => c.classList.contains('on')), otherPaused: document.querySelector('#black-white video').paused }; });
  console.log(name, '방송식', JSON.stringify(mgAfter));
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  console.log(name, JSON.stringify({ meta, after, overflow }));
  await page.evaluate(() => { for (const v of document.querySelectorAll('video')) v.pause(); window.scrollTo(0, 0); });
  await page.screenshot({ path: `out/page-${name}.png`, fullPage: name === 'phone' ? false : false });
  if (name === 'wide') { await page.evaluate(() => document.getElementById('decide').scrollIntoView()); await page.screenshot({ path: 'out/page-wide-2.png' }); }
}
console.log('오류', errors);
await browser.close(); srv.close();
