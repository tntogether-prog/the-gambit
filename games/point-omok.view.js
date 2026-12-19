// 포인트 오목 화면. 판과 지난 판의 금액은 모두에게 보이고, 이번 판 금액은 둘 다 낼 때까지 자기 폰에만 있다.
// 폰에서 고르는 사람은 점 세 개를 눌러 고르고, 걸 때는 세 점마다 −·+로 금액을 정해 한 번에 낸다(낸 뒤에는 바꿀 수 없다).

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { N, pointName, pointOf, lineOf, fivesOf, reasonOf, createState, applyAction, publicView } from './point-omok.logic.js';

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

// 규칙 안내의 움직이는 예시. 게임 중간의 판(돌과 포인트를 정해 놓음)에서 한 판을 규칙 파일로 그대로 진행하고, 판의 아래 왼쪽 일부만 보여 준다.
// A(흑)가 C6·C7·C8을 고르고, 흑은 C6으로 정확히 다섯, 백은 C8로 여섯 줄을 만든다(여섯은 세지 않는다).
const DEMO_STONES = { 0: ['D6', 'E6', 'F6', 'G6', 'B9', 'F9'], 1: ['A8', 'B8', 'D8', 'E8', 'F8', 'G7', 'E5'] };
const DEMO_TRI = ['C6', 'C7', 'C8'];
const DEMO_BUDGET = [13, 11];                                          // 지난 판들에서 넘어온 포인트를 더한 이번 판 포인트
const DEMO_BIDS = [[6, 2, 3], [3, 2, 5]];
const MINI = { x0: 0, w: 8, y0: 4, h: 5 };                             // A~H, 5~9

function demoPlay() {
  const st = createState({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], seed: 1, now: 0 });
  const board = Array(N * N).fill(null);
  for (const side of [0, 1]) for (const p of DEMO_STONES[side]) board[pointOf(p)] = side;
  Object.assign(st, { lead: 0, picker: 0, board, budget: DEMO_BUDGET.slice() });
  if (fivesOf(board, 0).length || fivesOf(board, 1).length) throw new Error('포인트 오목 예시: 시작 판에 이미 다섯 줄이 있음');
  const act = (pid, a) => { const r = applyAction(st, pid, { ...a, s: st.seq }, { now: 0 }); if (!r.ok) throw new Error(`포인트 오목 예시: ${r.error}`); };
  const before = JSON.parse(JSON.stringify(publicView(st)));
  act('a', { t: 'pick', cells: DEMO_TRI.map(pointOf) });
  act('a', { t: 'bid', amounts: DEMO_BIDS[0] }); act('b', { t: 'bid', amounts: DEMO_BIDS[1] });
  return { before, end: JSON.parse(JSON.stringify(publicView(st))) };
}

/** 판의 일부(MINI)만 그린다. 점과 돌은 실제 판과 같은 모양. tri: ①②③ 표시, late: 늦게 나타나는 돌, five·six: 다섯 줄과 세지 않는 여섯 줄. */
function miniBoard(board, { tri = [], late = [], five = [], six = [], triCls = '' } = {}) {
  const { x0, w, y0, h } = MINI;
  const lines = [];
  for (let k = 0; k < h; k++) lines.push(`<line x1="0.5" y1="${k + 0.5}" x2="${w}" y2="${k + 0.5}"/>`);
  for (let k = 0; k < w; k++) lines.push(`<line x1="${k + 0.5}" y1="0" x2="${k + 0.5}" y2="${h}"/>`);
  const stars = STARS.filter(([x, y]) => x >= x0 && x < x0 + w && y >= y0 && y < y0 + h).map(([x, y]) => `<circle cx="${x - x0 + 0.5}" cy="${y0 + h - 1 - y + 0.5}" r="0.12"/>`).join('');
  const cells = [];
  for (let y = y0 + h - 1; y >= y0; y--) {
    for (let x = x0; x < x0 + w; x++) {
      const i = y * N + x, s = board[i], k = tri.indexOf(i);
      const cls = ['po-p', five.includes(i) ? 'five' : '', six.includes(i) ? 'six' : '', k >= 0 ? `tri ${triCls}` : ''];
      const stone = s === 0 || s === 1 ? `<i class="po-s o${s} ${late.includes(i) ? 'demo-late' : ''}"></i>` : '';
      cells.push(`<span class="${cls.join(' ')}">${stone}${k >= 0 && !stone ? `<b class="po-k">${k + 1}</b>` : ''}</span>`);
    }
  }
  const rows = Array.from({ length: h }, (_, k) => `<small>${y0 + h - k}</small>`).join('');
  const cols = Array.from({ length: w }, (_, k) => `<small>${'ABCDEFGHIJKLMNO'[x0 + k]}</small>`).join('');
  return `<div class="po-wrap po-mini"><div class="po-rows">${rows}</div><div class="po-board"><svg class="po-grid" viewBox="0 0 ${w} ${h}" aria-hidden="true">${lines.join('')}${stars}</svg><div class="po-pts">${cells.join('')}</div></div><span></span><div class="po-cols">${cols}</div></div>`;
}

export function rulesHtml() {
  const { before, end } = demoPlay();
  const L = end.last, tri = L.triple;
  const [blackFive] = end.fives[0];
  const whiteRun = ['A8', 'B8', 'C8', 'D8', 'E8', 'F8'].map(pointOf);
  if (end.phase !== 'over' || end.winner !== 0 || end.fives[0].length !== 1 || end.fives[1].length !== 0 || L.won.join() !== '0,1,1'
    || !whiteRun.every((c) => end.board[c] === 1) || blackFive.map(pointName).join() !== 'C6,D6,E6,F6,G6') throw new Error('포인트 오목 예시: 결과가 어긋남');
  const P = ['A', 'B'];
  const who = (side) => `${P[side]}(${COLOR[side]})`;
  const pts = tri.map(pointName);
  /** 건 포인트 표. show: 0 = 아직 없음, 1 = A만, 2 = 둘 다. stones: 돌 칸과 이긴 쪽 표시. */
  const table = ({ cls = ['', ''], stones = '' } = {}) => {
    const head = `<tr><th class="hint">가진 포인트</th>${[0, 1].map((s) => `<th><i class="po-dot o${s}"></i>${P[s]} <span class="hint">${before.budget[s]}</span></th>`).join('')}${stones ? '<th>돌</th>' : ''}</tr>`;
    const rows = tri.map((c, i) => `<tr><td>${NUM[i]} ${pts[i]}</td>${[0, 1].map((s) => `<td class="${stones && L.won[i] === s ? 'win' : ''} ${cls[s]}">${L.bids[s][i]}</td>`).join('')}${stones ? `<td class="${stones}"><i class="po-dot o${L.won[i]}"></i>${L.bids[0][i] === L.bids[1][i] ? ' <span class="hint">같음</span>' : ''}</td>` : ''}</tr>`).join('');
    return `<table class="po-tbl po-demo-tbl">${head}${rows}</table>`;
  };
  const line = (html, cls = '') => `<p class="po-demo-line ${cls}">${html}</p>`;
  return demoHtml([
    { caption: '고르는 사람이 한 줄로 붙은 빈 점 세 개를 고릅니다. 대각선도 됩니다.',
      html: `${miniBoard(before.board, { tri, triCls: 'demo-in' })}${line(`${who(0)}가 고르는 차례 · ${pts.join('·')}`, 'demo-late')}` },
    { caption: '두 사람이 이번 판 포인트를 세 점에 몰래 나눠 겁니다. 점마다 1 이상입니다.',
      html: `${miniBoard(before.board, { tri })}${table({ cls: ['demo-in', 'demo-late'] })}` },
    { caption: '점마다 더 많이 건 쪽의 돌이 놓입니다. 같으면 고르지 않은 사람의 돌입니다.',
      html: `${miniBoard(end.board, { tri, late: tri })}${table({ stones: 'demo-late' })}` },
    { caption: '정확히 다섯 개 이어진 줄만 셉니다. 여섯 개 이상은 세지 않습니다.',
      html: `${miniBoard(end.board, { five: blackFive, six: whiteRun })}${line(`흑 ${pointName(blackFive[0])}~${pointName(blackFive[4])} 다섯 → 1줄`, 'demo-in')}${line('백 A8~F8 여섯 → 세지 않음', 'demo-late bad')}${line(`오목 1줄 대 0줄 · <b>${P[end.winner]}</b> 승리`, 'demo-after strong')}` },
  ], { sec: 4.5, title: '움직이는 예시 · 판의 아래 왼쪽 일부' });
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
