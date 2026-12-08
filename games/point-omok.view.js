// 포인트 오목 화면. 판과 지난 판의 금액은 모두에게 보이고, 이번 판 금액은 둘 다 낼 때까지 자기 폰에만 있다.
// 폰에서 고르는 사람은 점 세 개를 눌러 고르고, 걸 때는 세 점마다 −·+로 금액을 정해 한 번에 낸다(낸 뒤에는 바꿀 수 없다).

import { esc, attr, timer, urgent } from '../ui/dom.js';
import { N, pointName, lineOf, reasonOf } from './point-omok.logic.js';

const nameOf = (v, side) => esc(v.names[v.pids[side]]);
const COLOR = ['흑', '백'];
const NUM = ['①', '②', '③'];
const sum = (a) => a.reduce((s, x) => s + x, 0);
const STARS = [[3, 3], [11, 3], [7, 7], [3, 11], [11, 11]];

/** 판의 선(점과 점을 잇는 줄)과 화점. 점 버튼들 아래에 깐다. */
function gridSvg() {
  const lines = [];
  for (let k = 0; k < N; k++) {
    lines.push(`<line x1="0.5" y1="${k + 0.5}" x2="${N - 0.5}" y2="${k + 0.5}"/>`, `<line x1="${k + 0.5}" y1="0.5" x2="${k + 0.5}" y2="${N - 0.5}"/>`);
  }
  const stars = STARS.map(([x, y]) => `<circle cx="${x + 0.5}" cy="${N - y - 0.5}" r="0.12"/>`).join('');
  return `<svg class="po-grid" viewBox="0 0 ${N} ${N}" aria-hidden="true">${lines.join('')}${stars}</svg>`;
}

/**
 * 판. sel: 폰에서 고르는 중인 점들. edit: 빈 점을 눌러 고를 수 있게 할 때 true.
 * 이번 판의 세 점에는 ①②③, 지난 판에 놓인 돌에는 테두리, 정확히 다섯 줄의 돌에는 굵은 테두리를 단다.
 */
function boardHtml(v, { sel = [], edit = false } = {}) {
  const tri = new Map((v.triple || []).map((c, i) => [c, i]));
  const selSet = new Map(sel.map((c, i) => [c, i]));
  const last = new Set(v.last && v.phase !== 'show' ? v.last.triple : []);
  const five = new Set(v.fives.flat(2));
  const cells = [];
  for (let y = N - 1; y >= 0; y--) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x, s = v.board[i];
      const cls = ['po-p'];
      let inner = '';
      if (s === 0 || s === 1) { inner = `<i class="po-s o${s}"></i>`; cls.push('on'); }
      if (last.has(i)) cls.push('last');
      if (five.has(i)) cls.push('five');
      if (tri.has(i)) { cls.push('tri'); inner += `<b class="po-k">${tri.get(i) + 1}</b>`; }
      if (selSet.has(i)) { cls.push('sel'); inner += `<b class="po-k">${selSet.get(i) + 1}</b>`; }
      const label = `${pointName(i)}${s === 0 || s === 1 ? ` ${COLOR[s]}` : ''}`;
      if (edit && s === null) cells.push(`<button class="${cls.join(' ')}" data-pt="${pointName(i)}" data-ui='${attr({ k: 'pt', i })}' aria-label="${label}">${inner}</button>`);
      else cells.push(`<span class="${cls.join(' ')}" data-pt="${pointName(i)}" aria-label="${label}">${inner}</span>`);
    }
  }
  const rows = Array.from({ length: N }, (_, k) => `<small>${N - k}</small>`).join('');
  const cols = Array.from({ length: N }, (_, k) => `<small>${'ABCDEFGHIJKLMNO'[k]}</small>`).join('');
  return `<div class="po-wrap"><div class="po-rows">${rows}</div><div class="po-board">${gridSvg()}<div class="po-pts">${cells.join('')}</div></div><span></span><div class="po-cols">${cols}</div></div>`;
}

const triText = (cells) => cells.map(pointName).join('·');

/** 두 사람: 색, 이번 판 포인트, 돌 수, 다섯 줄 수. */
function playersHtml(v, x) {
  return `<ul class="po-players">${[0, 1].map((side) => {
    const tags = [];
    if (v.phase === 'pick' && v.picker === side) tags.push('<span class="tag hot">고르는 차례</span>');
    if (v.phase === 'bid') tags.push(v.sent[side] ? '<span class="tag">냈음</span>' : '<span class="tag hot">거는 중</span>');
    const cur = (v.phase === 'pick' && v.picker === side) || (v.phase === 'bid' && !v.sent[side]);
    const fives = v.fives[side].length;
    return `<li class="${cur ? 'cur' : ''} ${v.pids[side] === x.me ? 'me' : ''}">
      <span class="who"><i class="po-dot o${side}"></i>${nameOf(v, side)} <span class="hint">(${COLOR[side]}${v.pids[side] === x.me ? ', 나' : ''})</span>${tags.join('')}</span>
      <span class="po-count">${v.phase === 'over' ? '' : `이번 판 포인트 <b>${v.budget[side]}</b> · `}돌 <b>${v.stones[side]}</b>개${fives ? ` · 오목 <b>${fives}</b>줄` : ''}</span></li>`;
  }).join('')}</ul>`;
}

/** 지난 판: 세 점에 건 금액과 돌, 넘어간 포인트. */
function lastHtml(v) {
  const L = v.last;
  if (!L) return v.phase === 'show' || v.phase === 'over' ? '' : '<p class="hint po-last">아직 놓인 돌이 없습니다.</p>';
  const head = `<tr><th>${L.round}판</th>${[0, 1].map((s) => `<th><i class="po-dot o${s}"></i>${nameOf(v, s)}${L.auto[s] ? ' <span class="hint">(시간 초과)</span>' : ''}</th>`).join('')}<th>돌</th></tr>`;
  const rows = L.triple.map((c, i) => `<tr><td>${NUM[i]} ${pointName(c)}</td>${[0, 1].map((s) => `<td class="${L.won[i] === s ? 'win' : ''}">${L.bids[s][i]}</td>`).join('')}
    <td><i class="po-dot o${L.won[i]}"></i>${L.bids[0][i] === L.bids[1][i] ? ' <span class="hint">같음</span>' : ''}</td></tr>`).join('');
  const carry = [0, 1].map((s) => `${nameOf(v, s)} ${L.budget[s] - L.spent[s]} → ${L.carry[s]}`).join(', ');
  return `<div class="po-last"><table class="po-tbl">${head}${rows}</table>
    <p class="hint">${L.autoPick ? `${nameOf(v, L.picker)} 님이 시간을 넘겨 앱이 세 점을 골랐습니다. ` : `${nameOf(v, L.picker)} 님이 고른 세 점. `}같으면 고르지 않은 사람의 돌. 남은 포인트의 절반이 넘어감: ${carry}</p></div>`;
}

function gamesText(v) {
  if (!v.games.length) return '';
  return `<p class="hint po-games">${v.games.map((g) => `${g.no}경기 ${g.draw ? `무승부(${g.why === 'same' ? `오목 ${g.fives[0]}줄씩` : '고를 세 점이 없음'})` : '승부'} · ${g.rounds}판`).join(' / ')}</p>`;
}

function statusText(v, x, short = false) {
  if (v.phase === 'over') return `<span><b>${nameOf(v, v.winner)}</b> 님 승리 · ${esc(reasonOf(v))}</span>`;
  if (v.phase === 'show') {
    const g = v.games[v.games.length - 1];
    return `<span>${g.no}경기 무승부(${g.why === 'same' ? `오목 ${g.fives[0]}줄씩` : '고를 수 있는 세 점이 없음'}) · 처음 고르는 사람을 바꿔 새 판에서 다시 합니다</span>${timer(v.deadline, x.now, 'xl')}`;
  }
  if (v.phase === 'pick') {
    const who = v.pids[v.picker] === x.me ? '<b>내가</b> 세 점을 고를 차례' : `<b>${nameOf(v, v.picker)}</b> 님이 세 점을 고르는 중`;
    return `<span>${who}${short ? '' : ' · 한 줄로 붙은 빈 점 세 개'}</span>${timer(v.deadline, x.now, 'xl')}`;
  }
  const sent = v.sent.filter(Boolean).length;
  return `<span>${short ? '' : `${triText(v.triple)}에 `}포인트를 거는 중${sent ? ` · ${sent}명 냄` : ''}</span>${timer(v.deadline, x.now, 'xl')}`;
}

/** 규칙 안내 화면에 붙는 예시: 매뉴얼 손계산. */
export function rulesHtml() {
  const row = (who, a) => `<tr><td>${who}</td>${a.map((n) => `<td>${n}</td>`).join('')}<td>${sum(a)}</td></tr>`;
  return `<div class="panel po-example"><h4>예시 <span class="hint">· A가 고른 판, 둘 다 포인트 10</span></h4>
    <table class="po-tbl"><tr><th></th><th>①</th><th>②</th><th>③</th><th>합</th></tr>${row('A', [4, 2, 1])}${row('B', [4, 1, 3])}
      <tr><td>돌</td><td>B</td><td>A</td><td>B</td><td></td></tr></table>
    <p class="hint">①은 같아서 고르지 않은 B의 돌입니다. A는 3, B는 2가 남아 절반(버림)인 1씩 넘어가고, 다음 판은 둘 다 11입니다.</p>
    <p class="hint">다섯 개가 이어진 줄만 셉니다. 여섯 개가 이어지면 세지 않습니다.</p></div>`;
}

export function publicHtml(v, x) {
  const pills = `<span class="pill">${v.gameNo}경기 · ${v.round}판</span>`;
  return `<header class="g-head"><h2>포인트 오목</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status po-status">${statusText(v, x)}</p>
    <div class="g-cols po-layout"><div class="po-main">${boardHtml(v)}</div>
      <aside>${playersHtml(v, x)}${lastHtml(v)}${gamesText(v)}
        ${v.phase === 'pick' || v.phase === 'bid' ? '<p class="hint">점마다 더 많이 건 사람의 돌이 놓입니다. 정확히 다섯 개가 이어진 줄을 더 많이 만든 사람이 이깁니다.</p>' : ''}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 비겨서 다시 하는 경기. */
export function announce(v) {
  if (v.phase !== 'show') return null;
  return { key: `po-d${v.gameNo}`, text: `${v.gameNo}경기는 무승부입니다. 처음 고르는 사람을 바꿔 새 판에서 다시 합니다.` };
}

export function forceInfo(v) {
  if (v.phase === 'pick') return { label: '시간 초과로 처리 (앱이 첫 세 점을 고름)', confirm: true };
  if (v.phase === 'bid') return { label: '시간 초과로 처리 (안 낸 사람은 1·1·1)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 경기' };
  return null;
}

export const localKey = (v) => `po:${v.seq}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'pt' && Number.isInteger(msg.i) && msg.i >= 0 && msg.i < N * N) {
    const sel = (local.sel || []).slice();
    const at = sel.indexOf(msg.i);
    if (at >= 0) sel.splice(at, 1);                                   // 고른 점을 다시 누르면 뺀다
    else if (sel.length < 3) sel.push(msg.i);
    return { ...local, sel };
  }
  if (msg.k === 'clr') return { ...local, sel: [] };
  if (msg.k === 'amt' && [0, 1, 2].includes(msg.i) && Number.isInteger(msg.d)) {
    const amt = (local.amt || [1, 1, 1]).slice();
    amt[msg.i] = Math.max(1, Math.min(99, amt[msg.i] + msg.d));
    return { ...local, amt };
  }
  return local;
}

export function phoneHtml(v, pv, x) {
  const me = pv.side;
  const head = `<p class="status po-status">${statusText(v, x, true)}</p>`;
  const foot = `${playersHtml(v, x)}${lastHtml(v)}${gamesText(v)}`;
  const dis = x.busy ? 'disabled' : '';
  if (v.phase === 'pick' && me !== null && v.picker === me) {
    const sel = x.local.sel || [];
    const line = sel.length === 3 ? lineOf(v.board, sel) : null;
    const hint = sel.length < 3 ? `한 줄(가로·세로·대각선)로 붙은 빈 점 세 개를 누르세요 (${sel.length}/3). 고른 점을 다시 누르면 뺍니다` : line ? '아래 버튼을 누르면 정해집니다' : '세 점이 한 줄로 붙어 있지 않습니다. 고른 점을 눌러 빼고 다시 고르세요';
    return `${urgent(v.deadline)}${head}${boardHtml(v, { sel, edit: true })}<p class="hint center po-hint">${hint}</p>
      <div class="po-row"><button class="btn primary wide po-go" ${line && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'pick', s: v.seq, cells: line || [] })}' data-clear="1">${line ? `${triText(line)} 고르기` : '세 점을 고르세요'}</button>
      <button class="btn" ${sel.length ? '' : 'disabled'} data-ui='${attr({ k: 'clr' })}'>다시 고르기</button></div>${foot}`;
  }
  if (v.phase === 'bid' && me !== null && !pv.bid) {
    const amt = x.local.amt || [1, 1, 1];
    const total = sum(amt), budget = v.budget[me], over = total > budget;
    const rows = v.triple.map((c, i) => `<div class="po-bid"><span class="po-n">${NUM[i]} <b>${pointName(c)}</b></span>
      <button class="btn po-minus" ${amt[i] > 1 ? '' : 'disabled'} data-ui='${attr({ k: 'amt', i, d: -1 })}' aria-label="${NUM[i]} 1 줄이기">−</button>
      <b class="po-amt">${amt[i]}</b>
      <button class="btn po-plus" ${total < budget ? '' : 'disabled'} data-ui='${attr({ k: 'amt', i, d: 1 })}' aria-label="${NUM[i]} 1 늘리기">+</button></div>`).join('');
    const rest = budget - total;
    const note = over ? `가진 포인트(${budget})보다 많습니다` : `합 ${total} / 가진 포인트 ${budget} · 남는 ${rest}의 절반 ${Math.floor(rest / 2)}이 다음 판으로`;
    // 작은 폰에서도 걸기 버튼이 스크롤 없이 닿도록 금액 칸을 판보다 위에 둔다(세 점은 판에 ①②③으로 표시된다)
    return `${urgent(v.deadline)}${head}<div class="panel po-bids">${rows}<p class="hint center">${note}</p>
      <button class="btn primary wide po-send" ${over || x.busy ? 'disabled' : ''} data-send='${attr({ t: 'bid', s: v.seq, amounts: amt })}' data-clear="1">이대로 걸기 (${amt.join('·')})</button>
      <p class="hint center">낸 뒤에는 바꿀 수 없습니다. 상대 금액은 둘 다 낸 뒤에 공개됩니다.</p></div>${boardHtml(v)}${foot}`;
  }
  let wait = '';
  if (v.phase === 'bid' && me !== null && pv.bid) wait = `<div class="panel center"><p>냈습니다: ${pv.bid.map((n, i) => `${NUM[i]} ${n}`).join(' · ')}</p><p class="hint">상대를 기다리는 중입니다</p></div>`;
  if (v.phase === 'pick' && me !== null) wait = `<div class="panel center"><p class="hint">상대가 세 점을 고르면 걸 수 있습니다</p></div>`;
  return `${head}${boardHtml(v)}${wait}${foot}`;
}
