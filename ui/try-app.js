// 네모 세기 문제를 혼자 풀어 보는 화면(try.html). 방이나 서버와는 연결되지 않는다.
// 게임에 나오는 것과 같은 생성기로 문제를 만들고, 푸는 데 걸린 시간을 재서 기록으로 남긴다. 난이도를 가늠하는 용도다.

import { esc, BUILD } from './dom.js';
import { makeRng } from '../core/rng.js';
import { makeQuestion, kindBoard, KINDS, LEVELS } from '../games/square-count.gen.js';
import { solve } from '../games/square-count.logic.js';
import { gridHtml, solutionHtml } from '../games/square-count.view.js';

const NAMES = { warm3: '몸풀기 3×3', warm4: '몸풀기 4×4', ones: '1 가득 판', sparse: '곱셈 판', neg: '음수 판', blobs: '덩어리 판', same: '같은 숫자 묶음 판' };
const TYPES = ['warm3', 'warm4', ...KINDS];
const levelsOf = (type) => (LEVELS[type] ? LEVELS[type].length : 1);
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** 숫자 뒤에 붙는 조사. 2, 4, 5, 9로 끝나는 수는 받침 없이 읽히므로 '가', 나머지는 '이'. */
const iGa = (n) => ([2, 4, 5, 9].includes(Math.abs(n) % 10) ? '가' : '이');

const app = document.getElementById('app');
const state = { type: 'ones', level: 0, q: null, answer: 0, rects: [], startedAt: 0, tries: [], done: null, log: [], copyText: '' };
window.__try = state;                                                    // 자동 시험이 들여다보는 용도

/** 지금 고른 유형과 단계로 새 문제를 만든다. 게임에서 그 유형이 나올 때와 같은 함수를 쓴다. */
function newQuestion() {
  const rng = makeRng((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
  if (state.type === 'warm3') state.q = makeQuestion(rng, 1, { ramp: [1, 2] });
  else if (state.type === 'warm4') state.q = makeQuestion(rng, 2, { ramp: [1, 2] });
  else state.q = kindBoard(rng, KINDS.indexOf(state.type) + state.level * KINDS.length);
  state.rects = solve(state.q.grid, state.q.target);
  state.answer = state.rects.length;
  state.startedAt = Date.now();
  state.tries = [];
  state.done = null;
  state.copyText = '';
  render();
  const input = app.querySelector('input[name=n]');
  if (input) input.value = '';
}

const title = () => `${NAMES[state.type]}${levelsOf(state.type) > 1 ? ` ${state.level + 1}단계` : ''}`;

/** 문제 하나를 끝낸다(맞혔거나 풀이를 열었거나). 기록에 한 줄 남긴다. */
function finish(ok) {
  const ms = Date.now() - state.startedAt;
  state.done = { ok, ms };
  const tries = state.tries.length;
  const how = ok ? (tries === 1 ? '한 번에 맞힘' : `${tries}번째에 맞힘`) : (tries ? `못 맞힘(낸 답 ${state.tries.join(', ')})` : '풀이를 열어 봄');
  state.log.push(`${title()} · ${state.q.grid.length}×${state.q.grid[0].length} · 목표 ${state.q.target} · 정답 ${state.answer}개 · ${clock(ms)} · ${how}`);
}

function render() {
  const q = state.q;
  const levels = levelsOf(state.type);
  const typeOptions = TYPES.map((t) => `<option value="${t}" ${t === state.type ? 'selected' : ''}>${NAMES[t]}</option>`).join('');
  const levelOptions = Array.from({ length: levels }, (_, i) => `<option value="${i}" ${i === state.level ? 'selected' : ''}>${i + 1}단계</option>`).join('');
  const lastTry = state.tries[state.tries.length - 1];
  const result = state.done
    ? (state.done.ok ? `<p class="try-result ok">정답! ${state.answer}개 · ${clock(state.done.ms)}</p>` : `<p class="try-result bad">정답은 ${state.answer}개 · ${clock(state.done.ms)}</p>`)
    : `<p class="try-result ${lastTry === undefined ? '' : 'bad'}">${lastTry === undefined ? '' : `${lastTry}개는 오답입니다 (실제 게임에서는 기회가 한 번입니다)`}</p>`;
  const solution = state.done
    ? `<div class="panel sq-last"><h4>목표 숫자 ${q.target} · ${q.how && q.how.length ? '풀이' : `합이 ${q.target}${iGa(q.target)} 되는 직사각형`}</h4>${solutionHtml({ how: q.how || null, kind: q.kind, answer: state.answer, rects: state.rects, target: q.target }, 40)}</div>`
    : '';
  const log = state.log.length
    ? `<section class="panel"><h4>기록 ${state.log.length}개</h4><ol class="try-log">${state.log.map((line) => `<li>${esc(line)}</li>`).join('')}</ol>
        <button class="btn" data-act="copy">기록 복사</button>${state.copyText ? `<textarea class="try-copy" readonly>${esc(state.copyText)}</textarea><p class="hint">복사가 막혀 있으면 위 글을 길게 눌러 복사하세요.</p>` : ''}</section>`
    : '';
  app.innerHTML = `<main class="phone try">
    <h2>네모 세기 풀어 보기</h2>
    <div class="try-pick">
      <select data-pick="type" aria-label="유형">${typeOptions}</select>
      <select data-pick="level" aria-label="단계" ${levels > 1 ? '' : 'disabled'}>${levelOptions}</select>
      <button class="btn" data-act="new">새 문제</button>
    </div>
    <div class="sq-phone">
      <div class="sq-target">목표 <b>${q.target}</b><span class="timer" data-up>${clock((state.done ? state.done.ms : Date.now() - state.startedAt))}</span></div>
      ${gridHtml(q.grid)}
      <p class="hint">합이 ${q.target}${iGa(q.target)} 되는 직사각형은 모두 몇 개?</p>
      <form class="try-entry" data-form="answer">
        <input name="n" inputmode="numeric" pattern="[0-9]*" maxlength="3" autocomplete="off" placeholder="개수" ${state.done ? 'disabled' : ''}>
        <button class="btn primary" ${state.done ? 'disabled' : ''}>확인</button>
        <button class="btn" type="button" data-act="show" ${state.done ? 'disabled' : ''}>풀이 보기</button>
      </form>
      ${result}
      ${solution}
    </div>
    ${log}
    <p class="hint">혼자 풀어 보는 화면입니다. 게임의 방이나 점수와는 연결되지 않습니다. 문제는 게임에 나오는 것과 같은 방식으로 매번 새로 만들어집니다. · 버전 ${BUILD}</p>
  </main>`;
}

app.addEventListener('change', (e) => {
  const pick = e.target.getAttribute && e.target.getAttribute('data-pick');
  if (pick === 'type') { state.type = e.target.value; state.level = 0; newQuestion(); }
  if (pick === 'level') { state.level = Number(e.target.value); newQuestion(); }
});

app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (state.done) return;
  const input = app.querySelector('input[name=n]');
  const text = input.value.trim();
  if (!/^\d{1,3}$/.test(text)) return;
  const n = Number(text);
  state.tries.push(n);
  if (n === state.answer) finish(true);
  render();
  const again = app.querySelector('input[name=n]');
  if (again && !state.done) { again.value = ''; again.focus(); }
});

app.addEventListener('click', async (e) => {
  const button = e.target.closest && e.target.closest('[data-act]');
  if (!button) return;
  const act = button.getAttribute('data-act');
  if (act === 'new') newQuestion();
  if (act === 'show' && !state.done) { finish(false); render(); }
  if (act === 'copy') {
    state.copyText = state.log.join('\n');
    try { await navigator.clipboard.writeText(state.copyText); button.textContent = '복사했습니다'; }
    catch { render(); const area = app.querySelector('.try-copy'); if (area) { area.focus(); area.select(); } }
  }
});

// 시계는 화면 전체를 다시 그리지 않고 숫자만 바꾼다(입력 중인 칸이 지워지지 않게).
setInterval(() => {
  if (!state.q || state.done) return;
  const el = app.querySelector('[data-up]');
  if (el) el.textContent = clock(Date.now() - state.startedAt);
}, 500);

newQuestion();
