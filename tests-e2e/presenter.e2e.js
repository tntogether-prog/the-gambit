// 실제 CSS와 재생기로 규칙 안내 영역을 장면마다 측정한다. 통신·방 만들기는 별도 통합 시험.
import assert from 'node:assert/strict';
import { chromium } from 'playwright-core';
import { startRelay } from '../server/relay.js';

const html = '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/ui/style.css"><body><div id="app"></div></body></html>';
const relay = await startRelay({ port: 0, host: '127.0.0.1', quiet: true, files: { '/measure.html': html } });
let browser;
try {
  browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', err => errors.push(err.message));
  for (const [width, height] of [[1366, 768], [320, 568], [360, 640]]) {
    await page.setViewportSize({ width, height });
    await page.goto(`http://127.0.0.1:${relay.port}/measure.html`);
    const { failures, total } = await page.evaluate(async host => {
      const { GAME_LIST } = await import('/core/registry.js');
      const { guideView, presenter } = await import('/ui/presenter.js');
      const app = document.querySelector('#app'), failures = [];
      document.body.className = host ? 'host' : 'play';
      const sync = presenter(host ? { done() {} } : null);
      const get = s => app.querySelector(s);
      const next = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      let total = 0;
      for (const { meta } of GAME_LIST) {
        for (const count of new Set([Math.max(meta.minPlayers, Math.min(8, meta.maxPlayers)), meta.maxPlayers])) {
          const r = { n: total + 1, scene: 0, held: true, read: false, talkMs: 120000 };
          const guide = guideView(meta, count, { role: meta.kind, gbEnabled: true }, r);
          const bar = '<header class="topbar"><b>방 1234</b><span>연결됨</span></header>';
          app.innerHTML = bar + (host ?
            `<main class="stage phase-rules"><section class="rules teaching"><div class="rules-top"><div class="rules-title"><div class="g-head"><h2>${meta.name}</h2><span class="pill hot">설명 시간</span></div></div><div class="ready-box">준비 0 / ${count}명</div></div>${guide.html}</section><footer class="controls"><button class="btn">지금 시작</button></footer></main>` :
            `<main class="phone"><div class="panel phone-lesson"><p class="big">${meta.name} <small>참가</small></p>${guide.html}</div><div class="ready-bar"><button class="btn">설명 확인, 준비됐어요</button><p class="hint">준비 0 / ${count}명 · 설명 뒤 자유 상의</p></div></main>`);
          sync(app, r);
          const size = Number(get('.lesson-index span').textContent.split('/')[1]);
          for (let scene = 0; scene < size; scene++) {
            if (scene && host) get('[data-guide="next"]').click();
            if (!host) sync(app, { ...r, scene });
            await next();
            total++;
            const bottom = get(host ? '.controls' : '.ready-bar').getBoundingClientRect().top;
            const sub = get('.lesson-caption');
            const why = [];
            if (!sub.textContent || Number(get('.lesson-index span').textContent.split('/')[0]) !== scene + 1) why.push('장면');
            if (document.documentElement.scrollWidth > innerWidth) why.push('가로 넘침');
            if (host && document.documentElement.scrollHeight > innerHeight) why.push('세로 넘침');
            if (host && get('.lesson-picture').offsetHeight < Math.floor(innerHeight * .55)) why.push('그림 높이');
            if (host && sub.clientHeight > parseFloat(getComputedStyle(sub).lineHeight) * 2 + 1) why.push('자막 세 줄');
            if ((host ? get('.showcase') : sub).getBoundingClientRect().bottom > Math.min(innerHeight, bottom) + 1) why.push('아래 가림');
            if (why.length) failures.push([meta.name, count, scene, why]);
          }
          sync(null, null);
        }
      }
      return { failures, total };
    }, width > 1000);
    console.log(width, height, total, '장면 검사');
    errors.push(...failures.map(f => [width, height, ...f]));
  }
  assert.deepEqual(errors, []);
} finally {
  await browser?.close();
  await relay.close();
}
