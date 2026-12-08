// 헥사곤 화면. 칸 19개를 위부터 3·4·5·4·3칸으로 놓는다. 외우는 동안에는 숫자, 가린 뒤에는 글자(A~S)가 보인다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { CELLS, LETTERS, LINES, lettersOf, findLines } from './hexagon.logic.js';
import { BOARDS } from './hexagon.boards.js';

/**
 * 판. nums가 있으면 숫자를, 없으면 글자를 크게 보여 준다.
 * pick: 누를 수 있는 판(세 칸 고르기). sel: 고른 칸 번호. mark: 강조할 칸 번호(방금 나온 답).
 */
function boardHtml({ nums = null, pick = false, sel = [], mark = [], markCls = '', both = false } = {}) {
  return `<div class="hx-board ${nums && !both ? 'memo' : ''}">${CELLS.map((c, i) => {
    const left = (c.q + c.r / 2 + 2) * 20;
    const top = (c.r + 2) * 18.75;
    const cls = `hx-cell ${sel.includes(i) ? 'sel' : ''} ${mark.includes(i) ? `mark ${markCls}` : ''}`;
    const inner = nums ? `<b>${nums[i]}</b>${both ? `<small>${LETTERS[i]}</small>` : ''}` : `<b>${LETTERS[i]}</b>`;
    const style = `style="left:${left}%;top:${top}%"`;
    return pick ? `<button class="${cls}" ${style} data-cell="${i}" data-ui='${attr({ i })}'>${inner}</button>` : `<div class="${cls}" ${style} data-cell="${i}">${inner}</div>`;
  }).join('')}</div>`;
}

const CALL = { hit: '정답 +1', wrong: '합이 다름 −1', dup: '이미 나온 줄 −1', noline: '한 줄이 아님 −1', late: '시간 초과 −1' };
const cellsOf = (key) => (key ? key.split('-').map(Number) : []);
const modeText = (v) => (v.mode === 'sudden' ? '한 판 승부' : v.mode === 'ext' ? `연장 ${v.boardNo - v.mainBoards}판` : `${v.boardNo} / ${v.mainBoards}판`);

function scoresHtml(v, x) {
  return `<div class="duel">${v.pids.map((id) => `<div class="side ${v.turn === id ? 'cur' : ''} ${id === x.me ? 'me' : ''}"><span class="who">${esc(v.names[id])}</span><b class="score">${v.score[id]}</b></div>`).join('<span class="vs">:</span>')}</div>`;
}

function callHtml(v) {
  if (!v.call) return '';
  const c = v.call;
  return `<p class="hx-call ${c.delta > 0 ? 'ok' : 'bad'}">방금: <b>${esc(v.names[c.id])}</b> ${c.key ? `${lettersOf(c.key)} · ` : ''}${CALL[c.kind]}</p>`;
}

/** 상태 한 줄. 글은 한 덩어리(span)로, 시계는 그 옆에 둔다. */
function statusText(v, x) {
  if (v.phase === 'over') return `<span><b>${esc(v.names[v.winner])}</b> 승리${v.byLot ? ' (추첨)' : ''}</span>`;
  if (v.phase === 'gap') {
    const why = { all: '정답이 모두 나왔습니다', silence: '90초 동안 버저가 없어 판을 닫습니다', time: '5분이 지나 판을 닫습니다' }[v.last.why];
    return `<span>${why} · 다음 판까지</span>${timer(v.gapUntil, x.now)}`;
  }
  if (v.phase === 'memo') return `<span>숫자를 외우세요</span>${timer(v.memoUntil, x.now, 'xl')}`;
  if (v.phase === 'name') return `<span>${v.turn === x.me ? '<b>내가 눌렀습니다.</b> 세 칸을 고르세요' : `<b>${esc(v.names[v.turn])}</b> 님이 버저! 세 칸을 고르는 중`}</span>${timer(v.deadline, x.now, 'xl')}`;
  return `<span>합이 <b class="hx-target">${v.target}</b>인 세 칸을 찾으면 버저를 누르세요</span>`;
}

/** 닫힌 판: 숫자와 글자를 함께 보여 주고 정답 줄을 모두 공개한다. */
function lastHtml(v) {
  const last = v.last;
  if (!last) return '';
  const missed = last.lines.filter((k) => !last.found.includes(k));
  const lines = last.lines.map((k) => `<span class="${last.found.includes(k) ? '' : 'miss'}">${lettersOf(k)}</span>`).join('');
  const log = last.log.length ? `<ol class="gh-log">${last.log.map((e) => `<li class="${e.delta > 0 ? 'ok' : 'bad'}">${esc(v.names[e.id])} · ${e.key ? `${lettersOf(e.key)} · ` : ''}${CALL[e.kind]}</li>`).join('')}</ol>` : '';
  return `<div class="panel"><h4>${last.n}번 판 · 목표 ${last.target} · 정답은 모두 ${last.lines.length}줄</h4><p class="gh-found">${lines}</p>
    ${missed.length ? `<p class="hint">못 찾은 줄 ${missed.length}개는 흐리게 표시했습니다</p>` : ''}${log}</div>`;
}

function sideHtml(v, x) {
  if (v.phase === 'gap' || v.phase === 'over') return `${scoresHtml(v, x)}${lastHtml(v)}`;
  const target = v.phase === 'memo' ? `<div class="panel center"><p class="hint">목표 합은 숫자를 가린 뒤에 나옵니다</p></div>`
    : `<div class="panel center"><p class="hint">목표 합</p><p class="hx-target xl">${v.target}</p><p class="hint">이 판 남은 시간 ${timer(v.boardEnd, x.now)}${v.phase === 'open' ? ` · 버저가 없으면 ${timer(v.silenceUntil, x.now)} 뒤 닫힘` : ''}</p></div>`;
  return `${scoresHtml(v, x)}${target}${callHtml(v)}`;
}

function liveBoard(v, opts = {}) {
  if (v.phase === 'gap' || v.phase === 'over') return v.last ? boardHtml({ nums: v.last.nums, both: true, mark: v.last.lines.flatMap(cellsOf), markCls: 'ans' }) : '';
  if (v.phase === 'memo') return boardHtml({ nums: v.nums });
  const call = v.call && v.call.key && v.phase === 'open' ? { mark: cellsOf(v.call.key), markCls: v.call.delta > 0 ? 'ok' : 'bad' } : {};
  return boardHtml({ ...call, ...opts });
}

export function publicHtml(v, x) {
  return `<header class="g-head"><h2>헥사곤</h2><span class="pill">${modeText(v)}</span></header>
    <p class="status">${statusText(v, x)}</p>
    <div class="g-cols"><div>${liveBoard(v)}</div><aside>${sideHtml(v, x)}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내. 숫자를 가린 뒤 목표 합을 한 번 읽는다(방송에서 딜러가 목표를 불러 주는 자리). */
export function announce(v) {
  if ((v.phase === 'open' || v.phase === 'name') && v.target !== null) return { key: `target${v.bi}`, text: `목표 합은 ${v.target}입니다.` };
  return null;
}

/** 공용 화면의 "대신 진행" 버튼: 판 사이에서만 다음 판을 바로 연다. */
export function forceInfo(v) { return v.phase === 'gap' ? { label: '바로 다음 판' } : null; }

export const localKey = (v) => `hx:${v.bi}:${v.phase}:${v.turn}:${v.deadline}`;

export function reduceLocal(local, msg) {
  const sel = local.sel || [];
  if (sel.includes(msg.i)) return { sel: sel.filter((i) => i !== msg.i) };
  return { sel: sel.length >= 3 ? sel : sel.concat(msg.i) };
}

export function phoneHtml(v, pv, x) {
  const head = `<p class="status"><span class="pill">${modeText(v)}</span>${statusText(v, x)}</p>`;
  if (v.phase === 'gap' || v.phase === 'over') return `${head}${liveBoard(v)}${sideHtml(v, x)}`;
  if (v.phase === 'memo') return `${head}${liveBoard(v)}${scoresHtml(v, x)}<div class="panel center"><p class="hint">숫자가 가려지면 목표 합이 나옵니다. 받아 적지 말고 외워 주세요.</p></div>`;
  const mine = v.turn === x.me;
  const info = `<p class="hint center">목표 합 <b class="hx-target">${v.target}</b> · 이 판 남은 시간 ${timer(v.boardEnd, x.now)}</p>`;
  if (v.phase === 'name' && mine) {
    const sel = x.local.sel || [];
    const label = sel.length === 3 ? `${sel.slice().sort((a, b) => a - b).map((i) => LETTERS[i]).join('·')} 확정` : `세 칸을 고르세요 (${sel.length}/3)`;
    return `${head}${urgent(v.deadline, Math.min(5000, (v.nameMs || 10000) / 2))}${liveBoard(v, { pick: true, sel })}
      <button class="btn primary wide" ${sel.length === 3 && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'name', b: v.bi, cells: sel })}'>${label}</button>${info}${scoresHtml(v, x)}`;
  }
  const controls = v.phase === 'name' ? `<div class="panel center">상대가 먼저 눌렀습니다</div>`
    : `<button class="btn warn hx-buzz" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'buzz', b: v.bi })}'>버저</button>`;
  return `${head}${liveBoard(v)}${controls}${info}${callHtml(v)}${scoresHtml(v, x)}`;
}

// ── 규칙 안내의 움직이는 예시 ──
// 예시 판은 매뉴얼의 문제판 16개를 미리 보여 주지 않으려고 따로 만든 숫자다(문제판과 같지 않은지 확인한다).
// 정답 줄은 규칙 파일(findLines)로 구하고, 고르는 줄도 규칙 파일의 줄 목록(LINES)에 있는지 확인한다.
const DEMO = { nums: [7, 5, 2, 8, 3, 2, 5, 7, 4, 1, 4, 1, 9, 3, 6, 6, 9, 7, 9], target: 12 };
const cellIndex = (letters) => Array.from(letters).map((ch) => LETTERS.indexOf(ch)).sort((a, b) => a - b);
/** 고른 칸만 남긴 판(겹쳐 그리는 데 쓴다). cls: 칸마다 붙일 움직임. */
function onlyCells(html, cells, cls) {
  return html.replace(/<div class="hx-cell([^"]*)" (style="[^"]*") data-cell="(\d+)">[\s\S]*?<\/div>/g,
    (all, c, style, i) => (cells.includes(Number(i)) ? `<div class="hx-cell${c} ${cls}" ${style} data-cell="${i}">${all.slice(all.indexOf('>') + 1)}` : ''));
}
const stack = (...boards) => `<div class="hx-stack">${boards.join('')}</div>`;
const top2 = (a, b, cls = '') => `<p class="hx-demo-top"><span class="demo-out">${a}</span><span class="demo-late ${cls}">${b}</span></p>`;
function demoCall(letters, ok) {
  const cells = cellIndex(letters);
  if (!LINES.some((l) => l.join() === cells.join())) throw new Error(`헥사곤 예시: ${letters}는 한 줄이 아님`);
  const nums = cells.map((i) => DEMO.nums[i]);
  const sum = nums.reduce((a, b) => a + b, 0);
  if ((sum === DEMO.target) !== ok) throw new Error(`헥사곤 예시: ${letters}의 합 ${sum}`);
  const line = `${lettersOf(cells.join('-'))} = ${nums.join('+')} = ${sum}`;
  return `${top2('버저! 세 칸을 고르는 중', `${line} · ${ok ? '정답 +1' : '합이 다름 −1'}`, ok ? 'ok' : 'bad')}${stack(
    boardHtml(),
    onlyCells(boardHtml({ sel: cells }), cells, 'demo-in'),
    onlyCells(boardHtml({ mark: cells, markCls: ok ? 'ok' : 'bad' }), cells, 'demo-late'),
  )}`;
}

export function rulesHtml() {
  if (BOARDS.some((b) => b.nums.join() === DEMO.nums.join())) throw new Error('헥사곤 예시: 문제판과 같은 숫자');
  const answers = findLines(DEMO.nums, DEMO.target);
  const memo = `${top2('숫자를 외우세요 (30초)', `목표 합 <b class="hx-target">${DEMO.target}</b>`)}${stack(
    boardHtml({ nums: DEMO.nums }).replace('class="hx-board memo"', 'class="hx-board memo demo-out"'),
    boardHtml().replace('class="hx-board ', 'class="hx-board demo-late '),
  )}`;
  const closed = `<p class="hx-demo-top"><span>목표 합 ${DEMO.target} · 정답 ${answers.length}줄</span></p>${stack(boardHtml({ nums: DEMO.nums, both: true, mark: answers.flat(), markCls: 'ans' }))}`;
  return demoHtml([
    { caption: '숫자 19개를 30초 동안 외우면, 숫자가 글자로 가려지고 목표 합이 나옵니다.', html: memo },
    { caption: '한 줄로 붙은 세 칸의 합이 목표면 버저를 누르고 골라 +1점입니다.', html: demoCall('BEI', true) },
    { caption: '합이 다르거나, 이미 나온 줄이거나, 한 줄이 아니면 −1점입니다.', html: demoCall('MNO', false) },
    { caption: '정답이 다 나오거나 90초 동안 버저가 없으면 판을 닫고 정답을 보여 줍니다.', html: closed },
  ], { sec: 3.4, title: '움직이는 예시 · 실제 문제판 아님' });
}

