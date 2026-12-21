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
      const { CONFIG } = await import('/config.js');
      const { GAME_LIST } = await import('/core/registry.js');
      const { guideView, presenter } = await import('/ui/presenter.js');
      const app = document.querySelector('#app'), failures = [];
      document.body.className = host ? 'host' : 'phone';
      const sync = presenter(host ? { done() {} } : null);
      const get = s => app.querySelector(s);
      const next = () => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      let total = 0;
      for (const { meta } of GAME_LIST) {
        for (const count of new Set([Math.max(meta.minPlayers, Math.min(8, meta.maxPlayers)), meta.maxPlayers])) {
          const talkMs = meta.kind === 'main' ? CONFIG.games[meta.id]?.talkMs : undefined;
          const talkAllReady = talkMs && CONFIG.games[meta.id].talkAllReady;
          const r = { n: total + 1, scene: 0, held: true, read: false, talkMs, talkAllReady };
          const guide = guideView(meta, count, { role: meta.kind, gbEnabled: true }, r);
          const bar = '<header class="topbar"><b>방 1234</b><span>연결됨</span></header>';
          app.innerHTML = bar + (host ?
            `<main class="stage phase-rules"><section class="rules teaching"><div class="rules-top"><div class="rules-title"><div class="g-head"><h2>${meta.name}</h2><span class="pill hot">설명 시간</span></div></div><div class="ready-box">준비 0 / ${count}명</div></div>${guide.html}</section><footer class="controls"><button class="btn">지금 시작</button></footer></main>` :
            `<main class="phone phase-rules"><div class="panel phone-lesson"><p class="big">${meta.name} <small>참가</small></p>${guide.html}</div><div class="ready-bar"><button class="btn">설명 확인, 준비됐어요</button><p class="hint">준비 0 / ${count}명 · 설명 뒤 자유 상의</p></div></main>`);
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
            if (/\d/.test(get('.lesson-index strong').textContent)) why.push('중복 번호');
            const active = get('.demo-scene.is-current');
            if (active) {
              const box = get('.lesson-picture').getBoundingClientRect();
              const fig = get('.lesson-clip .demo').getBoundingClientRect();
              const sceneBox = active.getBoundingClientRect();
              if (host && Math.max(sceneBox.width / box.width, sceneBox.height / box.height) < .7) why.push('그림 70% 미만');
              if (fig.left < box.left || fig.right > box.right || fig.top < box.top || fig.bottom > box.bottom) why.push('그림 잘림');
              const cell = active.querySelector('.story-table td');
              if (!host && cell && parseFloat(getComputedStyle(cell).fontSize) * fig.width / get('.lesson-clip .demo').offsetWidth < 12) why.push('점수표 12px 미만');
              const mark = active.querySelector('.bfr-scene > .demo-pulse .bfr-mark');
              if (mark && !mark.classList.contains('lesson-secret')) why.push('예시 표식 잠금 누락');
            }
            if (why.length) failures.push([meta.name, count, scene, why]);
          }
          if (host) {
            get('.rules').className = 'rules discussing';
            get('[data-guide="finish"]').click();
          }
          if (talkMs) {
            const talking = { n: r.n, read: true, talkUntil: Date.now() + talkMs, talkAllReady };
            const check = async label => {
              await next();
              if (get('.lesson-index strong').textContent !== '자유 상의' || !get('.lesson-caption').textContent.includes('남은 시간')) {
                failures.push([meta.id, count, label, '남은 상의 안내']);
              }
              if (!host) return;
              const box = get('.lesson-picture').getBoundingClientRect();
              const summary = get(meta.id === 'trust-pairs' ? '.is-current .story-table' : '.lesson-recap');
              const rect = summary?.getBoundingClientRect();
              if (!rect?.height || rect.top < box.top || rect.bottom > box.bottom || rect.left < box.left ||
                  rect.right > box.right || summary.scrollHeight > summary.clientHeight + 1) {
                failures.push([meta.id, count, label, '상의 요약 가림']);
              }
            };
            sync(app, talking);
            await check('상의 시작');
            if (host) {
              get('[data-guide="prev"]').click();
              if (get('.lesson-recap') || !get('.lesson-rules .rule-list') || get('.lesson-rules').hidden) failures.push([meta.id, count, '다시 보기']);
            }
            // 공용 화면과 폰 모두 처음부터 마감만 받은 상태로 다시 연다.
            sync(null, null);
            get('.lesson').outerHTML = guideView(meta, count, { role: meta.kind, gbEnabled: true }, talking).html;
            sync(app, talking);
            await check('재접속');
            if (host && get('.lesson-recap')) {
              get('.lesson-recap').style.fontSize = '1.6em';
              await check('큰 글꼴');
              get('.lesson-recap').style.removeProperty('font-size');
            }
            sync(app, { n: r.n, read: true });
            if (get('.lesson-recap') || get('.lesson-index strong').textContent !== '시작 준비') failures.push([meta.id, count, '상의 종료']);
          } else if (get('.lesson-recap') || get('.lesson-index strong').textContent !== '시작 준비') {
            failures.push([meta.id, count, '상의 없는 게임']);
          }
          sync(null, null);
          if (!host) {
            const watching = { n: r.n, read: true, scene: size - 1, talkUntil: talkMs ? Date.now() + talkMs : undefined };
            get('.lesson').outerHTML = guideView(meta, count, { role: meta.kind }, watching, '', true).html;
            sync(app, watching);
            if (get('.lesson-index strong').textContent !== '관전 안내' ||
                get('.lesson-caption').textContent.includes('눌러') || get('.lesson-next')) {
              failures.push([meta.id, count, '관전 폰의 마지막 장면']);
            }
            sync(null, null);
          }
        }
      }
      if (!host) {
        const { drawHtml } = await import('/ui/dealer-view.js');
        const step = { kind: 'prison', round: { no: 1 }, players: [...'ABCDEF'], left: 2 };
        app.innerHTML = '<main class="phone phase-setup">' + drawHtml({
          step, order: ['russian-roulette'], until: 4000, at: 0
        }, { now: 1000, name: x => x }, '이번 라운드 통과 · 다음 라운드에 다시 참가해요') + '</main>';
        const card = get('.deal-cards b');
        if (card.offsetHeight > parseFloat(getComputedStyle(card).fontSize) * 1.8 ||
            document.documentElement.scrollWidth > innerWidth) failures.push(['한 종목 카드 줄바꿈']);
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
