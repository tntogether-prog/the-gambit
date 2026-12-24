// 실제 공용판의 규칙 예시와 공개 경기 화면만 사용한다. 개인 화면과 미공개 입력은 받지 않는다.
import { GAMES } from '../../../../core/registry.js';
import { guideFrames, dwell } from '../../../../ui/lesson.js';
import { VIEWS } from '../../../../ui/views.js';
import { esc, morph, left, tenths } from '../../../../ui/dom.js';

import { auctionPanel, auctionDemo } from './auction.js';

function sample(id, n, config) {
  return id === 'time-auction' ? auctionDemo(config) : labels(id, config, VIEWS[id].rulesHtml?.(n, config) || '');
}

const examples = new WeakMap();
const clock = ms => Math.floor(ms / 60000) + ':' + String(Math.ceil(ms / 1000) % 60).padStart(2, '0');
const plain = html => html.replace(/<[^>]+>/g, '').replace(/^\s*\d+\/\d+\s*/, '')
  .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"').replaceAll('&#39;', "'").replaceAll('&amp;', '&');

// 일부 게임의 기본 시연은 기존 판수와 제한 시간을 글자로 표시한다. 실제로 추첨된 설정에 맞춘다.
function labels(id, cfg, html) {
  if (id === 'two-thirds' && cfg.pickMs && cfg.pickMs !== 150000) {
    html = html.replaceAll('2분 30초', left(cfg.pickMs)).replaceAll('>2:30<', '>' + clock(cfg.pickMs) + '<');
  }
  if (id === 'lone-number' && cfg.rounds && cfg.rounds !== 10) {
    html = html.replaceAll('열 판', cfg.rounds + '판').replaceAll('10판', cfg.rounds + '판')
      .replace('<i></i>'.repeat(10), '<i></i>'.repeat(cfg.rounds));
  }
  if (id === 'gyeol-hap' && cfg.mainBoards) html = html.replaceAll('열 판', cfg.mainBoards + '판');
  if (id === 'gradation' && cfg.stageKind === 'prison')
    html = html.replaceAll('결승에 갑니다', '통과합니다').replaceAll('결승에 가요', '통과해요').replaceAll('이기면 결승', '이기면 통과');
  if (id === 'time-auction' && cfg.stageKind === 'prison')
    html = html.replaceAll('메인 매치', '감옥동 순위전');
  if (id === 'time-auction' && cfg.role !== 'main' && cfg.role !== 'revival' && cfg.rounds)
    html = html.replaceAll('19번 뒤', cfg.rounds + '번 뒤');
  if (cfg.stageKind && cfg.stageKind !== 'revival' && cfg.role === 'revival')
    html = html.replaceAll('부활전', '순위전').replaceAll('1위 부활', '순위 확정');
  return html;
}

export function guide(id, players, config = {}) {
  const n = players.length;
  const html = sample(id, n, config);
  const captions = [...html.matchAll(/<div class="demo-scene"([^>]*)>[\s\S]*?<p class="demo-cap">([\s\S]*?)<\/p>/g)]
    .map(m => [plain(m[2]), parseFloat(m[1].match(/--page-sec:([.\d]+)/)?.[1]) || 0]);
  const frames = guideFrames(GAMES.get(id).meta, n, config, captions, {});
  const last = frames.pop();
  const add = (title, graphic, text) => frames.push({ title, graphic, text, line: text });
  if (id === 'time-auction') {
    const budget = config.role === 'revival' ? 120 : (config.budgetMs ?? 600000) / 1000;
    const count = config.role === 'revival' ? 12 : config.role === 'main' ? 19 : config.rounds ?? 19;
    add('시간 배분', '한 사람당 ' + budget + '초|' + count + '회 경매',
      '각자 ' + budget + '초를 ' + count + '번의 경매에 나눠 쓰세요. 남은 시간은 본인에게도 보이지 않습니다.');
  }
  if (id === 'bluff-relay') {
    const laps = config.laps ?? (n === 5 ? 4 : 3);
    add('전달 순서', n + '명|' + laps + '바퀴|' + (n * laps) + '차례',
      '한 바퀴에 한 번씩 먼저 건넵니다. 이번 경기는 모두 ' + n * laps + '차례입니다.');
  }
  if (id === 'hit-stay' && config.maxHands)
    add('순위 결정', '칩 ' + (config.chips ?? 30) + '개씩|최대 ' + config.maxHands + '판|칩 순위', '모두 칩 ' + (config.chips ?? 30) + '개로 시작합니다. 최대 ' + config.maxHands + '판을 진행하고, 남은 칩으로 순위를 가립니다.');
  if (id === 'price-market' && config.pickMs)
    add('가격 확정', left(config.pickMs) + ' 안에 확정|10판', '매 판 ' + config.pickMs / 1000 + '초 안에 가격을 확정하세요. 모두 확정하면 바로 공개합니다.');
  const cap =
    id === 'formula-tower' && config.maxProblems ? '최대 ' + config.maxProblems + '문제' :
    id === 'piggy-bank' && config.maxTurns ? '최대 ' + config.maxTurns + '차례' :
    id === 'formula-signal' && config.maxRounds ? '판마다 최대 ' + config.maxRounds + '회 추측' :
    ['sniper-holdem','indian-poker','double-sided-poker'].includes(id) && config.maxHands ? '최대 ' + config.maxHands + '판' :
    ['gyeol-hap','hexagon'].includes(id) && config.mainBoards ? '본판 ' + config.mainBoards + '회' :
    ['laser-janggi','twelve-janggi'].includes(id) && (config.maxPlies || config.maxMoves) ?
      '한 판에 두 사람 합쳐 최대 ' + (config.maxPlies || config.maxMoves) + '수' : '';
  if (config.stageRule || cap) {
    const heading = cap ? cap + '입니다. ' : '';
    add('진행과 판정', (cap || '경기 종료') + '|진출 판정', (heading + (config.stageRule || '')).trim());
  }
  const end = '함께할 분들 가까이에 앉아 주세요. 준비를 마치셨다면 휴대폰에서 준비를 눌러 주십시오.';
  frames.push({ ...last, graphic: '자리에 앉기|준비 완료', text: end, line: end, demo: undefined });
  for (const f of frames) {
    for (const key of ['text', 'line', 'graphic']) if (f[key]) f[key] = labels(id, config, f[key]);
    f.ms = dwell(f);
  }
  examples.set(frames, html);
  return frames;
}

const observers = new WeakMap();
const animations = new WeakMap();
function clear(root) {
  observers.get(root)?.disconnect();
  observers.delete(root);
  animations.delete(root);
}

function fitLesson(root, picture, figure) {
  if (!figure) return;
  const fit = () => {
    if (!picture.isConnected || !figure.offsetHeight) return;
    const scale = Math.min((picture.clientWidth - 14) / Math.max(1, figure.offsetWidth, figure.scrollWidth),
      (picture.clientHeight - 14) / Math.max(1, figure.offsetHeight, figure.scrollHeight), 1.3);
    figure.style.transform = 'scale(' + Math.max(.1, scale) + ')';
  };
  fit();
  if (typeof ResizeObserver !== 'undefined') {
    const observer = new ResizeObserver(fit);
    observer.observe(picture);
    observer.observe(figure);
    observers.set(root, observer);
  }
}

export function drawLesson(root, id, players, config, frames, index, elapsedMs) {
  clear(root);
  const f = frames[index], demo = f.demo !== undefined;
  const example = demo ? (examples.get(frames) ?? sample(id, players.length, config)) : '';
  const graphic = f.graphic || (GAMES.get(id).meta.name + '|' + players.join(' · '));
  const cards = graphic.split('|').map((s, i) => '<b style="--part:' + i + '">' + esc(s) + '</b>').join('');
  const intro = id === 'two-thirds' && f.intro ? '<span class="lesson-preview">숫자 하나 선택 <i>→</i> 평균의 ⅔ <i>→</i> 차이만큼 벌점</span>' : '';
  root.innerHTML = `<section class="rules teaching"><div class="lesson ${f.intro ? 'opening' : ''} ${f.exception ? 'caution' : ''}" data-game="${esc(id)}" style="--reveal:${Math.round(f.ms * .58)}ms">
    <section class="showcase" aria-label="그림으로 보는 게임 설명">
      <div class="lesson-picture">
        <div class="lesson-track" ${demo ? 'hidden' : ''}>${cards}${intro}</div>
        <div class="lesson-clip" ${demo ? '' : 'hidden'}>${example.replace('demo demo-pages', 'demo lesson-pages')}</div>
      </div>
      <div class="lesson-script">
        <div class="lesson-progress" aria-hidden="true"><i style="animation-duration:${f.ms}ms"></i></div>
        <div class="lesson-index"><strong>${esc(f.title)}</strong><span>${index + 1} / ${frames.length}</span></div>
        <p class="lesson-caption">${esc(f.text)}</p>
      </div>
    </section></div></section>`;
  const clip = root.querySelector('.lesson-clip');
  if (demo) {
    clip.querySelectorAll('.demo-nav,.demo-progress,.demo-cap').forEach(el => el.remove());
    const pages = [...clip.querySelectorAll('.demo-scene')];
    for (const [i, page] of pages.entries()) {
      if (i !== f.demo) { page.remove(); continue; }
      page.classList.add('is-current');
      if (page.style.getPropertyValue('--demo-cycle')) page.style.setProperty('--demo-cycle', f.ms * pages.length + 'ms');
      if (id === 'time-auction') page.insertAdjacentHTML('afterbegin', '<small class="clock-caution">설명용 예시 · 실제 입찰 중에는 시간 비공개</small>');
      page.querySelectorAll('.hid,.bw-tile.big,.gr-mine .gr-cup,.rr-card,.pb-demo-in,.db-hidden,.ip-card.back,.cj-hand,.bfr-scene > .demo-pulse .bfr-mark').forEach(el => {
        el.classList.add('lesson-secret');
        el.title = '예시에서만 표시 · 실전에서는 가려져요';
      });
    }
    fitLesson(root, root.querySelector('.lesson-picture'), clip.querySelector('.demo'));
  }
  if (Number.isFinite(elapsedMs) && root.getAnimations) {
    const lesson = root.querySelector('.lesson');
    const set = lesson.getAnimations({subtree:true});
    for (const a of set) a.pause();
    animations.set(root, {lesson, set, ms:f.ms});
    tick(root, elapsedMs);
  }
}

export function drawGame(root, id, players, config, view, now) {
  clear(root);
  const game = VIEWS[id];
  // 결승 직행과 탈락 경계는 이번 대진이 정한다.
  const pub = id === 'hit-stay' && view.phase === 'over' ? { ...view, semi:false } : view;
  const context = { me:null, now, name:pid => pid, local:{}, busy:false };
  const auction = id === 'time-auction' && pub.phase !== 'over' ? auctionPanel(pub, now) : null;
  const html = auction?.html ?? labels(id, config, game.publicHtml(pub, context));
  morph(root, '<section class="game g-' + esc(id) + '">' + html + '</section>');
  tick(root, now);
  if (auction) return auction.line;
  const announce = pub.phase === 'over' ? game.announceResult : game.announce;
  return labels(id, config, announce?.(pub)?.text || '');
}

// 결과 장면에만 붙인다. 입찰과 무관한 경기에는 표시하지 않는다.
export function auctionAudit(m) {
  if (m.id !== 'time-auction') return '';
  const view = m.game.frames.at(-1)?.view;
  if (view?.phase !== 'over' || !view.final) return '';
  const board = VIEWS[m.id].publicHtml(view, { me:null, name:pid=>pid });
  return '<details class="auction-audit"><summary>경기 종료 · 개인별 입찰 시간과 잔여 시간 보기</summary><div class="lab-table final g-time-auction">' +
    labels(m.id, m.config, board) + '</div></details>';
}

// 공용 화면과 같은 시계 필드를 재생 시점으로 갱신한다. 네트워크와 별도 타이머는 사용하지 않는다.
export function tick(root, now) {
  const scene = animations.get(root);
  if (scene && root.contains(scene.lesson)) {
    const t = Math.max(0, Math.min(now, scene.ms - 1));
    for (const a of scene.set) a.currentTime = t;
    return;
  }
  const set = (el, s) => { if (el && el.textContent !== s) el.textContent = s; };
  for (const el of root.querySelectorAll('[data-until]')) {
    const ms = +el.dataset.until - now;
    set(el, left(ms));
    el.classList.toggle('hot', ms < 10000);
  }
  for (const el of root.querySelectorAll('[data-since]')) set(el, tenths(now - +el.dataset.since));
  for (const el of root.querySelectorAll('[data-remind]')) {
    const ms = +el.dataset.remind - now;
    el.hidden = ms <= 0 || ms > +el.dataset.lead;
  }
  for (const el of root.querySelectorAll('[data-count]')) {
    const ms = +el.dataset.count - now;
    el.hidden = ms <= 0 || ms > +el.dataset.countMs;
    if (!el.hidden) set(el.querySelector('b'), String(Math.ceil(ms / 1000)));
  }
}
