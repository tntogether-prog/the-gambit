// 실제 부활전 HTML과 앱 CSS를 공용/폰 크기로 렌더링한다.
// 운영 서버나 실물 기기, 음성에는 접속하지 않는다.
// CHROME=/path/to/chromium node tests-e2e/revival-guide.e2e.js
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { chromium } from 'playwright-core';
import { REVIVAL_READ_MS, revivalGroups } from '../core/revival.js';
import { drawHtml, revivalRestHtml } from '../ui/dealer-view.js';

const root = new URL('../', import.meta.url);
const out = process.env.SCREEN_DIR;
if (out) await mkdir(out, { recursive: true });
const browser = await chromium.launch({
  ...(process.env.CHROME ? { executablePath: process.env.CHROME } : {}),
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});
const at = 1000;
const joined = Array.from({ length: 7 }, (_, i) => 'U' + i);
const groups = revivalGroups(joined, 2, ids => ids);
const readUntil = at + 2 * REVIVAL_READ_MS;
const dealer = { step: { kind: 'revive', stage: 'brief', round: { count: 2 }, groups,
  joined, ready: [], readUntil }, serial: 12, order: [], at, until: readUntil + 300000 };
const name = id => '참가자 ' + id;
const sizes = [
  { width: 1366, height: 768, host: true, rehearsal: true },
  { width: 1366, height: 768, host: true, rehearsal: false },
  { width: 1920, height: 1080, host: true, rehearsal: true },
  { width: 1920, height: 1080, host: true, rehearsal: false },
  { width: 320, height: 640, host: false },
  { width: 390, height: 844, host: false },
];
let count = 0;
try {
  for (const size of sizes) {
    const { width, height, host, rehearsal } = size;
    const page = await browser.newPage({ viewport: { width, height }, reducedMotion: 'reduce' });
    await page.route('http://gambit.test/**', async route => {
      const path = new URL(route.request().url()).pathname;
      if (path === '/') return route.fulfill({ contentType: 'text/html',
        body: '<!doctype html><html lang="ko"><head><meta charset="UTF-8"><link rel="stylesheet" href="/ui/style.css"></head><body></body></html>' });
      if (!/^\/(?:ui|games)\/[\w-]+\.css$/.test(path)) return route.abort();
      return route.fulfill({ contentType: 'text/css', body: await readFile(new URL(path.slice(1), root), 'utf8') });
    });
    await page.route(/^(?!http:\/\/gambit\.test\/).*/, route => route.abort());
    await page.goto('http://gambit.test/');
    const shell = rehearsal ? '<header class="topbar rehearsal-bar"><strong>공용 화면 <span class="pill ok">리허설</span></strong><b>01:13:10</b><select><option>경기만 60배</option></select><span class="grow"></span><button class="pill as-btn ok">음성 안내 켜짐</button><a>처음부터</a><a>나가기</a></header>'
      : host ? '<header class="topbar"><span class="brand">바보 중에 젤 똑똑이</span><span>방 코드 <b class="code">ABCD</b></span><span class="url">참가 주소</span><span class="grow"></span><span class="pill ok">음성 안내</span><span class="pill">12.25-2</span></header>'
        : '<header class="topbar"><span class="brand">바보 중에 젤 똑똑이</span><span class="grow"></span><span class="who">참가자 U0</span></header>';
    const frame = (now) => {
      const x = { now, me: host ? null : 'U0', name };
      const rest = revivalRestHtml({ revivalRest: { until: readUntil + 180000, players: ['S1','S2'], ok: [] } }, x);
      return shell + '<main class="' + (host ? 'stage' : 'phone') + ' phase-setup">' + rest +
        drawHtml(dealer, x) + (host ? '<footer class="controls"><button class="btn">멈추고 대기실로</button></footer>' : '') + '</main>';
    };
    for (let now = at; now < readUntil; now += 7500) {
      await page.evaluate(({ html, cls }) => { document.body.className = cls; document.body.innerHTML = '<div id="app">' + html + '</div>'; },
        { html: frame(now), cls: host ? 'host' : 'phone' });
      const r = await page.evaluate(() => {
        const box = s => { const e = document.querySelector(s); if (!e) return null; const a = e.getBoundingClientRect();
          return { left: a.left, right: a.right, top: a.top, bottom: a.bottom, width: a.width, height: a.height }; };
        return { index: box('.lesson-index'), picture: box('.lesson-picture'), caption: box('.lesson-caption'),
          showcase: box('.showcase'), controls: box('.controls'), list: !!document.querySelector('.rule-list'),
          scrollWidth: document.documentElement.scrollWidth, clientWidth: document.documentElement.clientWidth,
          track: [...document.querySelectorAll('.lesson-track b')].map(e => {
            const a = e.getBoundingClientRect(); return { left: a.left, right: a.right, top: a.top, bottom: a.bottom };
          }) };
      });
      const label = width + 'x' + height + '/' + (host ? (rehearsal ? '리허설' : '운영') : '폰') + '/' + ((now-at)/7500+1);
      assert.ok(r.index && r.picture && r.caption && r.showcase, label);
      assert.ok(r.index.bottom <= r.picture.top + 1 && r.picture.bottom <= r.caption.top + 1, label + ' 장면 순서/겹침 ' + JSON.stringify(r));
      assert.ok(r.picture.width >= r.showcase.width * .90, label + ' 그림 너비');
      for (const b of r.track) assert.ok(b.left >= r.picture.left - 1 && b.right <= r.picture.right + 1 &&
        b.top >= r.picture.top - 1 && b.bottom <= r.picture.bottom + 1, label + ' 그림 잘림');
      assert.ok(!r.list, label + ' 설명 중 옛 규칙 중복');
      if (host) assert.ok(r.caption.bottom <= r.controls.top, label + ' 조작 줄에 가려짐');
      assert.ok(r.scrollWidth <= r.clientWidth + 1, label + ' 가로 넘침');
      if (out && (now === at || now === at + 6 * 7500 || now === at + 8 * 7500)) {
        await page.screenshot({ path: out + '/' + label.replaceAll('/', '-') + '.png', fullPage: true });
      }
      count++;
    }
    await page.evaluate(({html, cls}) => { document.body.className=cls; document.body.innerHTML='<div id="app">'+html+'</div>'; },
      { html: frame(readUntil), cls: host ? 'host' : 'phone' });
    assert.equal(await page.locator('.showcase').count(), 0);
    assert.equal(await page.locator('.rule-list').count(), 2);
    if (!host) assert.equal(await page.locator('[data-act="revivalReady"]').count(), 1);
    await page.close();
  }
  console.log('부활전 공용·폰 장면 ' + count + '개, 준비 화면 ' + sizes.length + '개 통과');
} finally { await browser.close(); }
