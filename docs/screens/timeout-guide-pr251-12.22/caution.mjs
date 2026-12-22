// 새 "시간이 끝나면" 장면을 공용 화면(1366×768)과 폰(320×568, 360×640)에 그려, 큰 글자 칸이 그림 영역 안에 있는지와 글자 크기를 잰다.
//   node caution.mjs <저장소> <결과 폴더> [찍을 게임 id,…]
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { mkdirSync, writeFileSync } from 'node:fs';
const [REPO, OUT, shots = ''] = process.argv.slice(2);
const { chromium } = createRequire(REPO + '/x.js')('playwright-core');
const { startRelay } = await import(pathToFileURL(REPO + '/server/relay.js').href);
mkdirSync(OUT, { recursive: true });
const html = '<!doctype html><html lang="ko"><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="/ui/style.css"><body><div id="app"></div></body></html>';
const relay = await startRelay({ port: 0, host: '127.0.0.1', quiet: true, files: { '/measure.html': html } });
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const lines = []; const want = new Set(shots.split(',').filter(Boolean));
let bad = 0, seen = 0;
try {
  for (const [width, height] of [[1366, 768], [320, 568], [360, 640]]) {
    const page = await browser.newPage({ viewport: { width, height }, deviceScaleFactor: 2 });
    const errors = []; page.on('pageerror', e => errors.push(e.message));
    await page.goto(`http://127.0.0.1:${relay.port}/measure.html`);
    const host = width > 600;
    const list = await page.evaluate(async () => (await import('/core/registry.js')).GAME_LIST.map(g => g.meta.id));
    for (const id of list) {
      const n = await page.evaluate(async ({ id, host }) => {
        const { CONFIG } = await import('/config.js');
        const { GAMES } = await import('/core/registry.js');
        const { guideView, presenter } = await import('/ui/presenter.js');
        const meta = GAMES.get(id).meta, app = document.querySelector('#app');
        document.body.className = host ? 'host' : 'phone';
        const talkMs = meta.kind === 'main' ? CONFIG.games[id]?.talkMs : undefined;
        const r = { n: 1, scene: 0, held: true, read: false, talkMs, talkAllReady: talkMs && CONFIG.games[id].talkAllReady };
        const count = Math.max(meta.minPlayers, Math.min(8, meta.maxPlayers));
        const guide = guideView(meta, count, { role: meta.kind, gbEnabled: true }, r);
        const bar = '<header class="topbar"><b>방 1234</b><span>연결됨</span></header>';
        app.innerHTML = bar + (host
          ? `<main class="stage phase-rules"><section class="rules teaching"><div class="rules-top"><div class="rules-title"><div class="g-head"><h2>${meta.name}</h2><span class="pill hot">설명 시간</span></div></div></div>${guide.html}</section></main><footer class="controls"><button class="btn">뒤로</button></footer>`
          : `<main class="phone phase-rules"><div class="panel phone-lesson"><p class="big">${meta.name} <small>참가</small></p>${guide.html}</div><div class="ready-bar"><button class="btn">설명 확인, 준비됐어요</button></div></main>`);
        const sync = presenter(host ? { done() {} } : null);
        window.__g = { sync, r, app, host, name: meta.name };
        sync(app, r);
        return Number(app.querySelector('.lesson-index span').textContent.split('/')[1]);
      }, { id, host });
      for (let scene = 0; scene < n; scene++) {
        const m = await page.evaluate(async ({ scene }) => {
          const { sync, r, app, host, name } = window.__g;
          if (scene && host) app.querySelector('[data-guide="next"]').click();
          if (!host) sync(app, { ...r, scene });
          await new Promise(res => requestAnimationFrame(() => requestAnimationFrame(res)));
          const root = app.querySelector('.lesson');
          if (!root.classList.contains('caution')) return null;
          const pic = app.querySelector('.lesson-picture').getBoundingClientRect();
          const parts = [...app.querySelectorAll('.lesson-track b')].map(b => { const q = b.getBoundingClientRect();
            return { t: b.textContent, font: Math.round(parseFloat(getComputedStyle(b).fontSize) * (q.width / (b.offsetWidth || 1)) * 10) / 10,
              out: q.left < pic.left - 1 || q.right > pic.right + 1 || q.top < pic.top - 1 || q.bottom > pic.bottom + 1,
              lines: Math.round(q.height / (parseFloat(getComputedStyle(b).lineHeight) * (q.width / (b.offsetWidth || 1)) || 1)), wide: b.scrollWidth > b.clientWidth + 1 }; });
          const cap = app.querySelector('.lesson-caption');
          return { name, title: app.querySelector('.lesson-index strong').textContent, cap: cap.textContent,
            capLines: Math.round(cap.clientHeight / parseFloat(getComputedStyle(cap).lineHeight)), parts,
            over: document.documentElement.scrollWidth > innerWidth };
        }, { scene });
        if (!m) continue;
        seen++;
        const fail = m.over || m.parts.some(p => p.out || p.wide);
        if (fail) bad++;
        lines.push(`${fail ? '실패' : '통과'} · ${width}px · ${m.name} · ${m.title} · 칸 ${m.parts.map(p => `"${p.t}" ${p.font}px${p.lines > 1 ? ' ' + p.lines + '줄' : ''}${p.out ? ' 밖으로 나감' : ''}${p.wide ? ' 잘림' : ''}`).join(' | ')} · 자막 ${m.capLines}줄`);
        if (want.has(id)) await page.screenshot({ path: `${OUT}/${id}-${width}-${scene + 1}.png` });
      }
    }
    if (errors.length) { bad++; lines.push(`브라우저 오류 ${width}px: ${errors.slice(0, 3).join(' / ')}`); }
    await page.close();
  }
} finally { await browser.close(); await relay.close?.(); }
lines.push(`본 예외 장면 ${seen}개(세 크기 합) · 실패 ${bad}`);
writeFileSync(OUT + '/caution.txt', lines.join('\n') + '\n');
console.log(lines.slice(-1)[0]);
process.exit(0);
