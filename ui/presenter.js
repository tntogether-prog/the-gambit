// 방에는 공개된 장면 번호와 멈춤 여부만 남긴다. 공용 화면만 읽기 완료를 알리며, 폰의 조작은 그 폰에서만 유효하다.
import { CONFIG } from '../config.js';
import { GAMES } from '../core/registry.js';
import { attr, esc } from './dom.js';
import { lesson, guideFrames, guideEnd, playGuide } from './lesson.js';
import { VIEWS } from './views.js';

export function guideView(meta, n, setup, r, gameId = '', spectator = false) {
  const options = { role: setup?.role, gbEnabled: setup?.gbEnabled };
  const { goal, rules } = lesson(meta, n, { ...CONFIG.games[meta.id], ...options });
  const key = [meta.id, n, options, r?.n ?? null, gameId, spectator];
  return {
    goal: esc(goal),
    html: '<div class="lesson" data-presentation data-k="' + attr(key) + '">' +
      '<details class="lesson-rules"><summary>핵심 규칙 ' + rules.length + '개</summary><div class="rules-card"><p>' + esc(goal) + '</p><ol class="rule-list">' + rules.map(t => '<li>' + esc(t) + '</li>').join('') + '</ol></div></details></div>',
  };
}

function stageHtml(example, host) {
  // 기존 예시는 각자 돌던 재생기를 떼고 자막·그림·장면별 최소 시간만 사용한다.
  const clip = example.replace('demo demo-pages', 'demo lesson-pages');
  return `<section class="showcase" aria-label="그림으로 보는 게임 설명">
    <div class="lesson-picture"><div class="lesson-track"></div><div class="lesson-clip">${clip}</div></div>
    <div class="lesson-script">
      <div class="lesson-index"><strong></strong><span></span></div>
      <p class="lesson-caption" aria-live="polite"></p>
      <div class="lesson-progress" aria-hidden="true"></div>
      <div class="lesson-controls">
        <button type="button" class="btn small" data-guide="prev">이전</button>
        <button type="button" class="btn small" data-guide="toggle">멈춤</button>
        <button type="button" class="btn small" data-guide="next">다음</button>
      </div>
      <div class="lesson-links">
        <button type="button" data-guide="again">이 장면 다시</button>
        <button type="button" data-guide="demo">시연부터</button>
        ${host ? '<button type="button" data-guide="finish">설명 마치기</button>' : '<button type="button" data-guide="follow" hidden>공용 화면 따라가기</button>'}
      </div>
      <small class="lesson-note"></small>
    </div>
  </section>`;
}

function mount(root, r, controls) {
  const [id, n, options, sequence, , spectator] = JSON.parse(root.dataset.k);
  const meta = GAMES.get(id).meta, cfg = { ...CONFIG.games[id], ...options };
  const example = VIEWS[id].rulesHtml?.(n, cfg) || '';
  const host = !!controls;
  root.querySelector('.showcase')?.remove();
  root.insertAdjacentHTML('afterbegin', stageHtml(example, host));
  const details = root.querySelector('.lesson-rules');
  details.open = !host;
  const get = s => root.querySelector(s);
  const picture = get('.lesson-picture'), track = get('.lesson-track'), clip = get('.lesson-clip');
  clip.querySelectorAll('.demo-nav,.demo-progress').forEach(node => node.remove());
  root.dataset.game = id;
  const figure = clip.querySelector('.demo');
  // 상의 중에는 이미 공개된 규칙만 다시 보여 준다. 협력과 배신은 점수표가 마지막 장면이다.
  const card = details.querySelector('.rules-card'), rules = card.querySelector('.rule-list');
  const pages = [...clip.querySelectorAll('.demo-scene')];
  const captions = pages.map(page => {
    const caption = page.querySelector('.demo-cap');
    const text = caption.textContent.replace(/^\s*\d+\/\d+\s*/, '');
    caption.remove();
    if (id === 'time-auction') page.insertAdjacentHTML('afterbegin', '<small class="clock-caution">실제로는 시계 없음</small>');
    // 이 표시는 설명 그림에만 붙고 실제 게임의 공개 정보에는 닿지 않는다.
    page.querySelectorAll('.hid,.bw-tile.big,.gr-mine .gr-cup,.rr-card,.pb-demo-in,.db-hidden,.ip-card.back,.cj-hand,.bfr-scene > .demo-pulse .bfr-mark').forEach(el => {
      el.classList.add('lesson-secret');
      el.setAttribute('title', '예시에서만 표시 · 실전에서는 가려져요');
    });
    return [text, parseFloat(page.style.getPropertyValue('--page-sec')) || 0];
  });
  const frames = guideFrames(meta, n, cfg, captions, r, sequence === null);
  // 관전하는 폰에는 참가자용 준비 버튼이 없다. 공용 장면 번호와 재생 시간은 그대로 둔다.
  const waiting = { title: '관전 안내', graphic: '이번 경기 관전', text: '참가자들이 준비하면 경기가 열려요. 이 폰으로 함께 볼 수 있어요.' };
  const ready = { title: '준비 완료', graphic: '준비 완료', text: '경기가 시작되면 이 화면이 자동으로 바뀌어요.' };
  const discussion = state => !!(state?.talkMs || state?.talkUntil);
  let state = r;
  // 장면마다 크기가 다르다. 가로·세로 중 먼저 닿는 쪽까지만 확대한다.
  function fit() {
    if (rules.parentNode === picture && rules.offsetHeight) {
      // 원래 크기를 기준으로 줄여야 창이 커질 때 다시 커지고, 관찰 중 배율이 누적되지 않는다.
      const scale = Math.min(1, (picture.clientHeight - 16) / rules.offsetHeight,
        (picture.clientWidth - 16) / rules.scrollWidth);
      rules.style.setProperty('--recap-scale', Math.max(.1, scale));
      return;
    }
    // clip은 그림 칸 전체 폭이다. 숨긴 장면은 배치에서 빠지므로 figure에는 제목과 현재 장면만 남는다.
    if (clip.hidden || !picture.clientWidth || !figure?.offsetHeight) return;
    const width = Math.max(figure.offsetWidth, figure.scrollWidth);
    const height = Math.max(figure.offsetHeight, figure.scrollHeight);
    const scale = Math.min((picture.clientWidth - 12) / width, (picture.clientHeight - 12) / height, 1.3);
    figure.style.transform = 'scale(' + Math.max(.1, scale) + ')';
  }
  const resize = typeof ResizeObserver === 'function' ? new ResizeObserver(fit) : null;
  resize?.observe(picture);
  if (host) resize?.observe(rules);
  if (figure) resize?.observe(figure);
  const button = key => get('[data-guide="' + key + '"]');
  const bar = get('.lesson-progress');
  let released = !!r?.read;
  const follower = !host && sequence !== null;
  const player = playGuide(frames, {
    initial: r?.scene, held: !!r?.held, follow: follower, read: released,
    voice: host && !released ? controls.voice : null,
    stop: host && !released ? controls.stop : null,
    onFinish() {
      if (host && !released) {
        released = true;
        button('finish').hidden = true;
        controls.done(sequence);
      }
    },
    show(i, { paused, ms, freeze, ended, detached, follow }) {
      const confirmed = !host && ended && state?.readyHere && !state.talkUntil;
      const step = spectator && i === frames.length - 1 ? waiting : confirmed ? ready : frames[i];
      root.classList.toggle('opening', !!step.intro);
      root.classList.toggle('discussion-open', ended && discussion(state));
      root.classList.toggle('held', paused);
      if (!freeze) {
        root.classList.toggle('manual', paused);
        root.style.setProperty('--reveal', Math.round(ms * .58) + 'ms');
        clip.hidden = step.demo === undefined || !example;
        pages.forEach((page, j) => {
          // 1회 재생 뒤 같은 장면을 다시 누를 때도 그림을 처음부터 돌린다.
          if (step.demo === j && !page.hidden) {
            page.hidden = true;
            void page.offsetWidth;
          }
          page.hidden = step.demo !== j;
          if (!page.hidden && page.style.getPropertyValue('--demo-cycle')) {
            page.style.setProperty('--demo-cycle', ms * pages.length + 'ms');
          }
          page.classList.toggle('is-current', !page.hidden);
        });
        const review = host && discussion(state) && ended && clip.hidden;
        if (review !== details.hidden) {
          details.hidden = review;
          details.open = false;
          rules.classList.toggle('lesson-recap', review);
          (review ? picture : card).append(rules);
        }
        track.hidden = review || !step.graphic;
        track.innerHTML = step.graphic ? step.graphic.split('|').map((s, k) =>
          '<b style="--part:' + k + '">' + esc(s) + '</b>').join('') : '';
        if (step.intro && id === 'two-thirds') {
          track.insertAdjacentHTML('beforeend', '<span class="lesson-preview">숫자 하나 선택 <i>→</i> 평균의 ⅔ <i>→</i> 차이만큼 벌점</span>');
        }
        if (ended && !host && !spectator && id === 'two-thirds' && state?.talkUntil) {
          track.innerHTML = '<div class="lesson-next"><small>지금 · 첫 판 전</small><strong>자유롭게 대화하세요</strong><span>숫자는 첫 판이 열리면 내세요.</span></div>';
        }
        fit();
        root.classList.toggle('caution', !!step.exception);
        get('.lesson-index strong').textContent = step.title;
        get('.lesson-index span').textContent = (i + 1) + ' / ' + frames.length;
        get('.lesson-caption').textContent = step.text;
        bar.replaceChildren();
        if (!paused) {
          const line = document.createElement('i');
          line.style.animationDuration = ms + 'ms';
          bar.append(line);
        }
      }
      if (host && !released && !ended) controls.scene?.(sequence, i, paused);
      if (!host) button('follow').hidden = !follower || !detached;
      button('prev').disabled = i === 0;
      button('next').disabled = i === frames.length - 1;
      button('toggle').textContent = ended ? '처음부터' : paused ? '여기서 재생' : '멈춤';
      if (host) button('finish').hidden = released || ended;
      const phoneNote = !follow ? '내 폰만 조작 중 · 공용 진행은 계속돼요.'
        : ended ? '' : '공용 화면과 함께 보고 있어요.';
      get('.lesson-note').textContent = !host ? phoneNote
        : released || ended ? '다시 볼 때에도 준비와 상의 시간은 그대로예요.'
        : paused ? '멈췄어요. 재생하면 이 장면을 처음부터 읽어요.' : '멈춘 뒤 이전·다음으로 한 장씩 볼 수 있어요.';
    },
  });
  get('.showcase').onclick = event => {
    const action = event.target.closest('[data-guide]')?.dataset.guide;
    if (action) player.move(action);
  };
  return {
    sync(next) {
      const changed = !!state?.talkUntil !== !!next?.talkUntil || state?.talkMs !== next?.talkMs ||
        (!next?.talkUntil && state?.readyHere !== next?.readyHere);
      state = next;
      player.sync(next, changed ? guideEnd(id, captions.length, next, sequence === null) : null);
    },
    close() { resize?.disconnect(); player.close(); },
  };
}

// 명단·접속 배너가 바뀌어도 같은 설명의 현재 장면과 음성은 이어 간다.
export function presenter(controls = null) {
  let root, player;
  return (app, r) => {
    const node = app?.querySelector('[data-presentation]') || null;
    if (node === root) return player?.sync(r);
    if (node && root && node.dataset.k === root.dataset.k) {
      node.replaceWith(root);
      return player?.sync(r);
    }
    player?.close();
    root = node;
    player = node ? mount(node, r, controls) : null;
  };
}
