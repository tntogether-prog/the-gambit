// 네모 세기 문제를 혼자 풀어 보는 화면(try.html). 방이나 서버와는 연결되지 않는다.
// 게임에서 몸풀기 뒤에 나오는 순서 그대로(1 가득 → 곱셈 → 음수 → 덩어리 → 같은 숫자 묶음) 문제를 연속으로 낸다.
// 다섯 문제가 한 묶음이다(사용자 요청 12/06: 유형을 하나씩 고르지 않고 연속으로). 판 크기는 게임과 같은 단계 순서를 따른다
// (square-count.gen.js의 levelIndex: 처음 세 묶음은 0단계, 1단계, 2단계이고 그 뒤로는 0~3단계가 섞여 나온다).
// 푸는 데 걸린 시간을 재서 기록으로 남긴다. 난이도를 가늠하는 용도다. 기록은 이 기기에 저장해서 새로고침해도 남는다.

import { esc, BUILD } from './dom.js';
import { makeRng } from '../core/rng.js';
import { kindBoard, levelIndex, KINDS } from '../games/square-count.gen.js';
import { solve } from '../games/square-count.logic.js';
import { gridHtml, solutionHtml } from '../games/square-count.view.js';

const NAMES = { ones: '1 가득 판', sparse: '곱셈 판', neg: '음수 판', blobs: '덩어리 판', same: '같은 숫자 묶음 판' };
const SET = KINDS.length;                                                  // 한 묶음의 문제 수(유형마다 한 문제)
const STORE = 'gambit.try.v3';                                             // v3: 0단계가 생기고 단계 순서가 바뀌어서, 전 순서로 푼 기록과 섞이지 않게 새로 시작한다
const clock = (ms) => { const s = Math.max(0, Math.floor(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };
/** 숫자 뒤에 붙는 조사. 2, 4, 5, 9로 끝나는 수는 받침 없이 읽히므로 '가', 나머지는 '이'. */
const iGa = (n) => ([2, 4, 5, 9].includes(Math.abs(n) % 10) ? '가' : '이');

/** no번째(0부터) 문제의 유형과 단계(0단계부터). 게임에서 구조가 있는 판이 나오는 순서와 같다. */
const kindOf = (no) => KINDS[no % SET];
const levelOf = (no) => levelIndex(kindOf(no), no);
const title = (no) => `${NAMES[kindOf(no)]} ${levelOf(no)}단계`;
/** set번째(0부터) 묶음에 나오는 단계를 한마디로: 다섯 문제가 모두 같은 단계면 "1단계", 아니면 "여러 단계 섞임". */
const setLevels = (set) => {
  const levels = [...new Set(KINDS.map((_, k) => levelOf(set * SET + k)))];
  return levels.length === 1 ? `${levels[0]}단계` : '여러 단계 섞임';
};

const app = document.getElementById('app');
// stage: 'start' 첫 화면, 'q' 문제를 푸는 중이거나 방금 끝낸 문제의 풀이를 보는 중. no: 지금 문제의 번호(0부터).
const state = { stage: 'start', no: 0, q: null, answer: 0, rects: [], startedAt: 0, tries: [], done: null, log: [], copyText: '' };
window.__try = state;                                                    // 자동 시험이 들여다보는 용도

/** 이 기기에 저장해 둔 기록을 읽는다. 저장을 못 쓰는 브라우저(비공개 창 등)에서는 저장 없이 그대로 쓴다. */
function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) || 'null');
    if (saved && Array.isArray(saved.log) && Number.isInteger(saved.no) && saved.no >= 0) { state.log = saved.log.map(String); state.no = saved.no; }
  } catch { /* 저장된 것이 없거나 읽을 수 없다 */ }
}
/** next: 다음에 풀 문제의 번호. 새로고침하면 그 문제부터 이어진다. */
function save(next) {
  try { localStorage.setItem(STORE, JSON.stringify({ no: next, log: state.log })); } catch { /* 저장을 못 쓰는 브라우저 */ }
}

/** no번째 문제를 만들어 띄우고 시계를 시작한다. 게임에서 그 유형이 나올 때와 같은 함수를 쓴다. */
function open(no) {
  const rng = makeRng((Date.now() ^ Math.floor(Math.random() * 0x7fffffff)) >>> 0);
  state.stage = 'q';
  state.no = no;
  state.q = kindBoard(rng, no);
  state.rects = solve(state.q.grid, state.q.target);
  state.answer = state.rects.length;
  state.startedAt = Date.now();
  state.tries = [];
  state.done = null;
  state.copyText = '';
  render();
  window.scrollTo(0, 0);
}

/** 문제 하나를 끝낸다(맞혔거나 풀이를 열었거나). 시계를 멈추고 기록에 한 줄 남긴다. */
function finish(ok) {
  const ms = Date.now() - state.startedAt;
  state.done = { ok, ms };
  const tries = state.tries.length;
  const how = ok ? (tries === 1 ? '한 번에 맞힘' : `${tries}번째에 맞힘`) : (tries ? `못 맞힘(낸 답 ${state.tries.join(', ')})` : '풀이를 열어 봄');
  state.log.push(`${state.no + 1}번 · ${title(state.no)} · ${state.q.grid.length}×${state.q.grid[0].length} · 목표 ${state.q.target} · 정답 ${state.answer}개 · ${clock(ms)} · ${how}`);
  save(state.no + 1);
}

function logHtml() {
  if (!state.log.length) return '';
  return `<section class="panel"><h4>기록 ${state.log.length}개</h4><ol class="try-log">${state.log.map((line) => `<li>${esc(line)}</li>`).join('')}</ol>
    <button class="btn" data-act="copy">기록 복사 (전체)</button>${state.copyText ? `<textarea class="try-copy" readonly>${esc(state.copyText)}</textarea><p class="hint">복사가 막혀 있으면 위 글을 길게 눌러 복사하세요.</p>` : ''}</section>`;
}

const foot = () => `<p class="hint">혼자 풀어 보는 화면입니다. 게임의 방이나 점수와는 연결되지 않습니다. 문제는 게임에 나오는 것과 같은 방식으로 매번 새로 만들어집니다. · 버전 ${BUILD}</p>`;

function startHtml() {
  const resume = state.log.length > 0;
  return `<main class="phone try">
    <h2>네모 세기 풀어 보기</h2>
    <section class="panel try-start">
      <p>실제 게임에서 몸풀기 뒤에 나오는 문제를 순서대로 냅니다. 다섯 문제(1 가득, 곱셈, 음수, 덩어리, 같은 숫자 묶음)가 한 묶음이고, 묶음을 마치면 다음 다섯 문제를 이어서 풀 수 있습니다. 단계도 게임과 같은 순서입니다. 처음 세 묶음은 0단계, 1단계, 2단계이고, 그 뒤로는 0~3단계가 섞여 나옵니다.</p>
      <p class="hint">시간은 문제가 뜨는 순간부터 맞히거나 "풀이 보기"를 누를 때까지 자동으로 잽니다. 풀이를 읽는 시간은 재지 않습니다.</p>
      ${resume
    ? `<button class="btn primary" data-act="resume">이어서 풀기 (${state.no + 1}번 문제부터)</button><button class="btn" data-act="reset">기록 지우고 처음부터</button>`
    : '<button class="btn primary" data-act="resume">시작</button>'}
    </section>
    ${logHtml()}
    ${foot()}
  </main>`;
}

function questionHtml() {
  const q = state.q;
  const inSet = (state.no % SET) + 1;
  const lastTry = state.tries[state.tries.length - 1];
  const result = state.done
    ? (state.done.ok ? `<p class="try-result ok">정답! ${state.answer}개 · ${clock(state.done.ms)}</p>` : `<p class="try-result bad">정답은 ${state.answer}개 · ${clock(state.done.ms)}</p>`)
    : `<p class="try-result ${lastTry === undefined ? '' : 'bad'}">${lastTry === undefined ? '' : `${lastTry}개는 오답입니다 (실제 게임에서는 기회가 한 번입니다)`}</p>`;
  const solution = state.done
    ? `<div class="panel sq-last"><h4>목표 숫자 ${q.target} · ${q.how && q.how.length ? '풀이' : `합이 ${q.target}${iGa(q.target)} 되는 직사각형`}</h4>${solutionHtml({ how: q.how || null, kind: q.kind, answer: state.answer, rects: state.rects, target: q.target }, 40)}</div>`
    : '';
  // 묶음의 마지막 문제를 끝내면 다음 묶음으로 넘어가는 버튼이 나온다. 버튼에 다음 묶음의 단계를 적는다.
  const next = !state.done ? ''
    : inSet < SET ? '<button class="btn primary try-next" data-act="next">다음 문제</button>'
      : `<div class="panel try-setend"><p><b>다섯 문제를 마쳤습니다.</b> 아래의 "기록 복사"를 누르면 지금까지 푼 문제 전체가 한 번에 복사됩니다.</p>
          <button class="btn primary try-next" data-act="next">다음 5문제 (${setLevels(Math.floor((state.no + 1) / SET))})</button></div>`;
  return `<main class="phone try">
    <div class="try-bar"><b>문제 ${inSet} / ${SET}</b><span>${title(state.no)}</span><span class="hint">전체 ${state.no + 1}번째</span></div>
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
      ${next}
    </div>
    ${logHtml()}
    ${foot()}
  </main>`;
}

function render() {
  app.innerHTML = state.stage === 'start' ? startHtml() : questionHtml();
}

app.addEventListener('submit', (e) => {
  e.preventDefault();
  if (state.stage !== 'q' || state.done) return;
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
  if (act === 'resume') open(state.no);
  if (act === 'reset') { state.log = []; state.no = 0; state.copyText = ''; save(0); render(); }
  if (act === 'next' && state.done) open(state.no + 1);
  if (act === 'show' && state.stage === 'q' && !state.done) { finish(false); render(); }
  if (act === 'copy') {
    state.copyText = state.log.join('\n');
    try { await navigator.clipboard.writeText(state.copyText); button.textContent = '복사했습니다'; }
    catch { render(); const area = app.querySelector('.try-copy'); if (area) { area.focus(); area.select(); } }
  }
});

// 시계는 화면 전체를 다시 그리지 않고 숫자만 바꾼다(입력 중인 칸이 지워지지 않게).
setInterval(() => {
  if (state.stage !== 'q' || state.done) return;
  const el = app.querySelector('[data-up]');
  if (el) el.textContent = clock(Date.now() - state.startedAt);
}, 500);

load();
render();
