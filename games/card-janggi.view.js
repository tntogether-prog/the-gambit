// 카드 장기 화면. 판과 두 사람의 지금 카드, 이번 묶음에서 쓴 카드는 모두에게 보이고, 아직 열지 않은 카드의 순서는 자기 폰에만 있다.
// 폰에서 순서를 짤 때는 카드를 차례로 눌러 1번부터 채우고, 둘 때는 내 말을 누른 뒤 갈 칸을 누르고 맨 아래 버튼으로 둔다.
// 위편의 폰에서는 판을 180도 돌려 내 말이 아래에 오게 그린다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { W, H, CARDS, CARD_NAME, STEPS, cellName, cellOf, destsOf, targetOf, whyText, createState, applyAction, publicView } from './card-janggi.logic.js';

const nameOf = (v, side) => esc(v.names[v.pids[side]]);
const SIDE = ['아래편', '위편'];
const NUM = ['①', '②', '③', '④', '⑤'];
const MOVE_TEXT = {
  rat: '상하좌우 1칸', monkey: '둘레 8칸 가운데 1칸', horse: '2칸 가서 옆으로 1칸(뜀)',
  elephant: '대각선 1~2칸(첫 칸이 막히면 못 감)', giraffe: '상하좌우 정확히 2칸(뜀)',
};

/** 카드 그림: 가운데 말에서 갈 수 있는 자리를 5×5 칸에 점으로 찍는다. */
export function cardSvg(card) {
  const cells = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) cells.push(`<rect x="${x + 0.06}" y="${y + 0.06}" width=".88" height=".88" rx=".12" class="${x === 2 && y === 2 ? 'me' : ''}"/>`);
  const dots = (STEPS[card] || []).map(([dx, dy]) => `<circle cx="${2.5 + dx}" cy="${2.5 - dy}" r=".28"/>`).join('');
  return `<svg class="cj-cs" viewBox="0 0 5 5" aria-hidden="true">${cells.join('')}${dots}</svg>`;
}

/** 카드 한 장. size: 'lg'(지금 카드), ''(보통), 'chip'(쓴 카드 줄). */
function cardHtml(card, { size = '', tag = '' } = {}) {
  if (!card) return `<span class="cj-card ${size} none"><b>썼음</b></span>`;
  if (size === 'chip') return `<span class="cj-chip" data-card="${card}">${CARD_NAME[card]}</span>`;
  return `<span class="cj-card ${size}" data-card="${card}">${cardSvg(card)}<b>${CARD_NAME[card]}</b>${size === 'lg' ? `<small>${MOVE_TEXT[card]}</small>` : ''}${tag}</span>`;
}

/** 말 그림. 큰 말은 크고 테두리가 두 겹이다. */
function pieceSvg(p) {
  return p.big
    ? `<svg class="cj-p o${p.o} k" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="42"/><circle cx="50" cy="50" r="30" class="in"/><text x="50" y="53">큰</text></svg>`
    : `<svg class="cj-p o${p.o}" viewBox="0 0 100 100" aria-hidden="true"><circle cx="50" cy="50" r="30"/></svg>`;
}

/**
 * 판. flip이면 180도 돌려 위편이 아래에 오게 그린다.
 * pick: 폰에서 고르는 중인 것 { mine(누를 수 있는 말), sel(고른 말의 칸), go(갈 수 있는 칸), to(고른 갈 칸), side(옮길 말의 편) }.
 */
function boardHtml(v, { flip = false, pick = null } = {}) {
  const last = v.last && !v.last.pass ? v.last : null;
  const order = [];
  for (let y = H - 1; y >= 0; y--) for (let x = 0; x < W; x++) order.push(y * W + x);
  if (flip) order.reverse();
  const tgt = [targetOf(0), targetOf(1)];
  const cells = order.map((i) => {
    let p = v.board[i];
    const cls = ['cj-c', (i % W + Math.floor(i / W)) % 2 ? '' : 'dark'];
    if (tgt[0] === i) cls.push('t0');                                  // 아래편의 목표 칸(위편 큰 말의 출발 칸)
    if (tgt[1] === i) cls.push('t1');
    let ui = null;
    if (!pick || pick.sel === null) {
      if (last && last.from === i) cls.push('from');
      if (last && last.to === i) cls.push('to');
    }
    if (pick) {
      if (pick.sel === i) cls.push(pick.to !== null ? 'leaving' : 'sel');
      if (pick.to === i) { cls.push('ghost'); p = v.board[pick.sel]; }
      if (pick.go.includes(i) && pick.to !== i) { cls.push('go'); if (v.board[i]) cls.push('take'); ui = { k: 'to', i }; }
      else if (pick.mine.includes(i)) { cls.push('mine'); ui = { k: 'pick', i }; }
    }
    const inner = p ? pieceSvg(p) : '';
    const name = cellName(i);
    const label = `${name}${p ? ` ${SIDE[p.o]} ${p.big ? '큰 말' : '작은 말'}` : ''}`;
    return ui ? `<button class="${cls.join(' ')}" data-cell="${name}" data-ui='${attr(ui)}' aria-label="${label}">${inner}</button>`
      : `<span class="${cls.join(' ')}" data-cell="${name}" aria-label="${label}">${inner}</span>`;
  });
  const rows = [1, 2, 3, 4, 5, 6], cols = 'ABCDE'.split('');
  if (flip) cols.reverse(); else rows.reverse();
  return `<div class="cj-wrap"><div class="cj-rows">${rows.map((r) => `<small>${r}</small>`).join('')}</div>
    <div class="cj-board">${cells.join('')}</div>
    <div class="cj-colnames">${cols.map((c) => `<small>${c}</small>`).join('')}</div></div>`;
}

/** 방금 둔 수를 한 줄로. */
function lastText(v) {
  const L = v.last;
  if (!L) return '';
  const who = `${nameOf(v, L.side)}(${SIDE[L.side]}) ${CARD_NAME[L.card]}`;
  if (L.pass) return `${who}: 둘 수 있는 수가 없어 카드만 씀`;
  const took = L.took ? (L.took.big ? ' · 큰 말을 잡음' : ' · 작은 말을 잡음') : '';
  const by = L.by === 'assist' ? ` · 시간을 넘겨 ${nameOf(v, 1 - L.side)} 님이 골라 줌` : L.by === 'app' ? ' · 둘 다 시간을 넘겨 앱이 좌표 순서로 첫 수를 둠' : '';
  return `${who}: ${cellName(L.from)} → ${cellName(L.to)}${took}${by}`;
}

/** 두 사람: 판 점수, 지금 카드, 이번 묶음에서 쓴 카드, 남은 카드 장수. */
function playersHtml(v, x) {
  return `<ul class="cj-players">${[0, 1].map((side) => {
    const tags = [];
    if (v.phase === 'arrange' && v.arranging.includes(side)) tags.push(v.sent[side] ? '<span class="tag">순서 잠금</span>' : '<span class="tag hot">순서 짜는 중</span>');
    if (v.phase === 'play' && v.turn === side) tags.push('<span class="tag hot">둘 차례</span>');
    if (v.phase === 'assist' && v.turn === 1 - side) tags.push('<span class="tag hot">대신 고르는 중</span>');
    if (v.first === side && v.phase !== 'over') tags.push('<span class="tag">선</span>');
    const cur = (v.phase === 'play' && v.turn === side) || (v.phase === 'assist' && v.turn === 1 - side) || (v.phase === 'arrange' && v.arranging.includes(side) && !v.sent[side]);
    const me = v.pids[side] === x.me;
    const showCard = v.phase === 'play' || v.phase === 'assist' || v.phase === 'show' || (v.phase === 'arrange' && v.round > 0);
    const used = v.used[side].length ? `<span class="cj-used"><small>이번 묶음에 쓴 카드</small>${v.used[side].map((c) => cardHtml(c, { size: 'chip' })).join('')}</span>` : '';
    return `<li class="${cur ? 'cur' : ''} ${me ? 'me' : ''}">
      <span class="who"><i class="cj-dot o${side}"></i>${nameOf(v, side)} <span class="hint">(${SIDE[side]}${me ? ', 나' : ''})</span>${tags.join('')}<b class="cj-score">${v.score[side]}승</b></span>
      <span class="cj-hand">${showCard ? cardHtml(v.cur[side]) : ''}<span class="cj-meta">${used}${v.round > 0 ? `<small class="cj-left">열지 않은 카드 <b>${v.left[side]}</b>장</small>` : ''}</span></span></li>`;
  }).join('')}</ul>`;
}

function gamesText(v) {
  if (!v.games.length) return '';
  return `<p class="hint cj-games">${v.games.map((g) => `${g.no}판 ${nameOf(v, g.winner)} 승(${whyText(g.why)}, ${g.ply}수)`).join(' / ')}</p>`;
}

function statusText(v, x, short = false) {
  const t = timer(v.deadline, x.now, 'xl');
  if (v.phase === 'over') return `<span><b>${nameOf(v, v.winner)}</b> 님 승리 · ${v.score[v.winner]}:${v.score[1 - v.winner]}</span>`;
  if (v.phase === 'show') {
    const g = v.games[v.games.length - 1];
    return `<span>${g.no}판 <b>${nameOf(v, g.winner)}</b> 님 승리(${whyText(g.why)}) · 선을 바꿔 다음 판</span>${t}`;
  }
  if (v.phase === 'arrange') {
    if (v.arranging.length === 2) return `<span>${v.gameNo}판 카드 순서를 짜는 중 · ${v.sent.filter(Boolean).length}명 잠금</span>${t}`;
    const s = v.arranging[0];
    return `<span><b>${nameOf(v, s)}</b> 님이 카드를 다 써서 다섯 장의 순서를 다시 짜는 중</span>${t}`;
  }
  const s = v.turn;
  if (v.phase === 'assist') return short   // 폰: 작은 폰에서 확인 버튼까지 첫 화면에 들어가게 한 줄로
    ? `<span><b>${nameOf(v, s)}</b> 님 대신 고르는 중</span>${t}`
    : `<span><b>${nameOf(v, s)}</b> 님이 시간을 넘겨 <b>${nameOf(v, 1 - s)}</b> 님이 대신 고르는 중</span>${t}`;
  return `<span><b>${nameOf(v, s)}</b> 님 차례 · ${CARD_NAME[v.cur[s]]} 카드</span>${t}`;
}

// 규칙 안내의 움직이는 예시. 첫 판의 다섯 수를 규칙 파일로 그대로 진행한다(카드 순서만 정해 준다).
// A(아래편, 선)는 기린·쥐·원숭이로 위편 큰 말까지 가고, B(위편)는 코끼리가 막혀 다른 칸으로 간다.
const DEMO_ORDER = [['giraffe', 'rat', 'monkey', 'horse', 'elephant'], ['elephant', 'horse', 'giraffe', 'rat']];
const DEMO_MOVES = [['a', 'C2', 'C4'], ['b', 'D6', 'E5'], ['a', 'C4', 'C5'], ['b', 'E5', 'D3'], ['a', 'C5', 'C6']];

function demoPlay() {
  const st = createState({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], seed: 1, now: 0 });
  Object.assign(st, { first: 0, turn: 0, size: [5, 4] });                // A가 선. 첫 순서만 후공 B는 네 장
  const act = (pid, a) => { const r = applyAction(st, pid, { ...a, s: st.seq }, { now: 0 }); if (!r.ok) throw new Error(`카드 장기 예시: ${r.error}`); };
  const snap = () => JSON.parse(JSON.stringify(publicView(st)));
  const start = snap();
  act('a', { t: 'order', cards: DEMO_ORDER[0] }); act('b', { t: 'order', cards: DEMO_ORDER[1] });
  const steps = [];
  for (const [pid, from, to] of DEMO_MOVES) { const before = snap(); act(pid, { t: 'move', from, to }); steps.push({ before, after: snap() }); }
  return { start, steps };
}

export function rulesHtml() {
  const { start, steps } = demoPlay();
  const end = steps[steps.length - 1].after;
  const elephantBlocked = !destsOf(steps[1].before.board, cellOf('D6'), 'elephant').includes(cellOf('B4'));
  if (end.phase !== 'show' || end.games[0].winner !== 0 || end.games[0].why !== 'capture' || !elephantBlocked || !steps[2].after.last.took
    || steps[0].before.cur.join() !== 'giraffe,elephant') throw new Error('카드 장기 예시: 결과가 어긋남');
  const P = ['A', 'B'];
  const pct = (i) => [((i % W) + 0.5) * 100 / W, (H - 1 - Math.floor(i / W) + 0.5) * 100 / H];
  /** 판 한 장면: k번째 수의 말이 미끄러져 가고, 도착 칸의 상대 말은 그때 사라진다. mark: 칸에 덧붙일 것 { 칸: html }. */
  const moveBoard = (k, mark = {}) => {
    const { before, after } = steps[k];
    const { from, to } = after.last;
    const board = before.board.slice();
    const mover = board[from];
    board[from] = null;
    let html = boardHtml({ board, last: null });
    const at = (name) => html.indexOf(`data-cell="${name}"`);
    if (board[to]) { const i = html.indexOf('<svg class="cj-p', at(cellName(to))); html = `${html.slice(0, i)}<svg class="demo-out cj-p${html.slice(i + 16)}`; }
    for (const [name, add] of Object.entries(mark)) { const i = html.indexOf('>', at(name)) + 1; html = html.slice(0, i) + add + html.slice(i); }
    const [x0, y0] = pct(from), [x1, y1] = pct(to);
    const fly = `<span class="cj-fly demo-go" style="--x0:${x0}%;--y0:${y0}%;--xm:${(x0 + x1) / 2}%;--ym:${(y0 + y1) / 2}%;--x1:${x1}%;--y1:${y1}%">${pieceSvg(mover)}</span>`;
    return html.replace('<div class="cj-board">', `<div class="cj-board">${fly}`);
  };
  /** 이번에 연 두 사람의 카드. 둘 차례인 쪽을 표시한다. */
  const cards = (k) => {
    const v = steps[k].before;
    return `<div class="cj-demo-cards">${[0, 1].map((s) => `<span class="cj-demo-who ${v.turn === s ? 'on' : ''}"><i class="cj-dot o${s}"></i>${P[s]}${v.cur[s] ? cardHtml(v.cur[s]) : cardHtml(null)}</span>`).join('')}</div>`;
  };
  const line = (html, cls = '') => `<p class="cj-demo-line ${cls}">${html}</p>`;
  const say = (k) => { const L = steps[k].after.last; return `${P[L.side]} ${CARD_NAME[L.card]} ${cellName(L.from)} → ${cellName(L.to)}${L.took ? ` · ${L.took.big ? '큰 말' : '작은 말'}을 잡음` : ''}`; };
  const order = (s) => `<p class="cj-demo-order"><i class="cj-dot o${s}"></i><b>${P[s]}</b> ${s === 0 ? DEMO_ORDER[0].map((c, k) => `<span class="cj-chip demo-in">${NUM[k]} ${CARD_NAME[c]}</span>`).join('') : DEMO_ORDER[1].map((c, k) => `<span class="cj-chip demo-late">${NUM[k]} ?</span>`).join('')}</p>`;
  return demoHtml([
    { caption: '말의 움직임은 카드가 정합니다. 초록 점이 가운데 말이 갈 수 있는 칸입니다.',
      html: `<ul class="cj-legend">${CARDS.map((c) => `<li data-card="${c}">${cardSvg(c)}<b>${CARD_NAME[c]}</b><small>${MOVE_TEXT[c]}</small></li>`).join('')}</ul>` },
    { caption: '각자 카드 순서를 몰래 정합니다. 그 판의 첫 순서만 후공은 네 장입니다.',
      html: `${boardHtml({ board: start.board, last: null })}${order(0)}${order(1)}` },
    { caption: '다음 카드를 함께 열고 선부터 카드대로 내 말 하나를 옮깁니다.',
      html: `${cards(0)}${moveBoard(0)}${line(say(0), 'demo-late')}${line('점선 칸: 상대 큰 말의 출발 칸(목표)', 'demo-after hint')}` },
    { caption: '코끼리의 대각선 2칸은 첫 칸에 말이 있으면 못 갑니다.',
      html: `${cards(1)}${moveBoard(1, { B4: '<b class="cj-demo-x demo-in">✕</b>' })}${line('D6 → B4는 C5가 막아 못 감', 'demo-in bad')}${line(say(1), 'demo-late')}` },
    { caption: '도착 칸에 상대 말이 있으면 잡습니다. 내 말이 있는 칸으로는 못 갑니다.',
      html: `${cards(2)}${moveBoard(2)}${line(say(2), 'demo-late')}${line(`이어서 ${say(3)}`, 'demo-after hint')}` },
    { caption: '상대 큰 말을 잡거나 큰 말이 상대 출발 칸에 들어가면 한 판 승리입니다.',
      html: `${cards(4)}${moveBoard(4)}${line(say(4), 'demo-late')}${line(`<b>${P[end.games[0].winner]}</b> 한 판 승리`, 'demo-after strong')}` },
  ], { sec: 4.5, title: '움직이는 예시 · 카드 순서는 예시에서만 보임' });
}

export function publicHtml(v, x) {
  const pills = `<span class="pill">${v.gameNo}판 · ${v.ply}/${v.maxPly}수</span>`;
  const last = lastText(v);
  return `<header class="g-head"><h2>카드 장기</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status cj-status">${statusText(v, x)}</p>
    <div class="g-cols cj-layout"><div class="cj-main">${boardHtml(v)}</div>
      <aside>${playersHtml(v, x)}${last ? `<p class="cj-last">방금: ${last}</p>` : ''}${gamesText(v)}
        ${v.phase === 'over' || v.phase === 'show' ? '' : '<p class="hint">상대 큰 말을 잡거나 내 큰 말이 상대 큰 말의 출발 칸(점선 칸)에 들어가면 한 판 승리. 두 판을 먼저 이기면 승리입니다.</p>'}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 판이 끝났을 때. */
export function announce(v) {
  if (v.phase !== 'show') return null;
  const g = v.games[v.games.length - 1];
  return { key: `cj-g${v.gameNo}`, text: `${g.no}판은 ${v.names[v.pids[g.winner]]} 님이 이겼습니다. 선을 바꿔 다음 판을 합니다.` };
}

export function forceInfo(v) {
  if (v.phase === 'arrange') return { label: '시간 초과로 처리 (안 짠 사람은 지난 순서 그대로)', confirm: true };
  if (v.phase === 'play') return { label: '시간 초과로 처리 (상대가 대신 고름)', confirm: true };
  if (v.phase === 'assist') return { label: '시간 초과로 처리 (앱이 좌표 순서로 첫 수)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 판' };
  return null;
}

export const localKey = (v) => `cj:${v.seq}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'card' && CARDS.includes(msg.c)) {
    const ord = (local.ord || []).slice();
    if (!ord.includes(msg.c) && ord.length < 5) ord.push(msg.c);
    return { ...local, ord };
  }
  if (msg.k === 'unord') return { ...local, ord: [] };
  if (msg.k === 'pick' && Number.isInteger(msg.i)) return local.sel === msg.i && local.to === undefined ? {} : { sel: msg.i };
  if (msg.k === 'to' && Number.isInteger(msg.i)) return { sel: local.sel, to: msg.i };
  if (msg.k === 'clr') return {};
  return local;
}

/** 폰: 순서 짜기. 카드를 차례로 눌러 1번부터 채운다. */
function arrangeHtml(v, pv, x) {
  const me = pv.side, size = v.size[me];
  const ord = (x.local.ord || []).filter((c) => CARDS.includes(c)).slice(0, size);
  const slots = Array.from({ length: size }, (_, k) => `<span class="cj-slot ${ord[k] ? 'on' : ''}"><small>${NUM[k]}</small>${ord[k] ? `<b>${CARD_NAME[ord[k]]}</b>` : ''}</span>`).join('');
  const full = ord.length === size;
  const picks = CARDS.map((c) => `<button class="cj-pickcard ${ord.includes(c) ? 'used' : ''}" ${ord.includes(c) || full ? 'disabled' : ''} data-card="${c}" data-ui='${attr({ k: 'card', c })}'>${cardHtml(c)}</button>`).join('');
  const why = size === 4 ? '이번 판은 내가 후공이라 첫 순서만 네 장입니다. 한 장은 이번 묶음에서 뺍니다.' : v.round > 0 ? '카드를 다 썼습니다. 다섯 장의 순서를 다시 짜세요.' : '다섯 장의 순서를 정하세요.';
  const label = full ? `이 순서로 잠그기 (${ord.map((c) => CARD_NAME[c]).join('·')})` : `${size - ord.length}장 더 고르세요`;
  return `<div class="panel cj-arrange"><p class="center">${why}</p>
    <div class="cj-slots n${size}">${slots}</div>
    <p class="hint center">쓸 차례대로 카드를 누르세요. 잠근 뒤에는 바꿀 수 없고, 상대에게는 지금 쓰는 카드만 보입니다.</p>
    <div class="cj-picks">${picks}</div>
    <div class="cj-row"><button class="btn primary wide cj-lock" ${full && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'order', s: v.seq, cards: ord })}' data-clear="1">${label}</button>
    <button class="btn" ${ord.length ? '' : 'disabled'} data-ui='${attr({ k: 'unord' })}'>다시 짜기</button></div></div>`;
}

/** 내 카드 순서(나만 보임). */
function myDeckHtml(v, pv) {
  if (!pv.deck || !pv.deck.length) return '';
  return `<p class="hint center cj-mine">내 다음 카드(나만 보임): ${pv.deck.map((c, k) => `${NUM[k]} ${CARD_NAME[c]}`).join(' · ')}</p>`;
}

export function phoneHtml(v, pv, x) {
  const me = pv.side;
  const flip = me === 1;
  const head = `<p class="status cj-status">${statusText(v, x, true)}</p>`;
  const last = lastText(v);
  const foot = `${last ? `<p class="cj-last">방금: ${last}</p>` : ''}${myDeckHtml(v, pv)}${playersHtml(v, x)}${gamesText(v)}`;
  if (me === null) return `${head}${boardHtml(v, { flip })}${foot}`;
  if (v.phase === 'arrange' && v.arranging.includes(me) && !pv.order) return `${urgent(v.deadline)}${head}${arrangeHtml(v, pv, x)}${boardHtml(v, { flip })}${foot}`;
  if (v.phase === 'arrange') {
    const wait = pv.order ? `잠갔습니다: ${pv.order.map((c, k) => `${NUM[k]} ${CARD_NAME[c]}`).join(' · ')}` : '상대가 카드를 다 써서 순서를 다시 짜는 중입니다';
    return `${head}<div class="panel center cj-wait"><p>${wait}</p><p class="hint">${v.arranging.length === 2 && !v.sent.every(Boolean) ? '상대가 잠그면 첫 카드를 함께 엽니다' : '다 짜면 다음 카드를 함께 엽니다'}</p></div>${boardHtml(v, { flip })}${foot}`;
  }
  const moving = (v.phase === 'play' && v.turn === me) || (v.phase === 'assist' && v.turn === 1 - me);
  if (!moving) {
    let wait = '';
    if (v.phase === 'play') wait = `<div class="cj-turn">${cardHtml(v.cur[v.turn], { size: 'lg' })}<p class="hint">상대 차례<br>내 카드 <b>${v.cur[me] ? CARD_NAME[v.cur[me]] : '씀'}</b></p></div>`;
    if (v.phase === 'assist') wait = `<div class="panel center"><p>시간을 넘겨 상대가 내 ${CARD_NAME[v.cur[me]]} 카드로 내 말의 수를 대신 고르는 중입니다</p></div>`;
    return `${head}${wait}${boardHtml(v, { flip })}${foot}`;
  }

  // 둘 차례(또는 시간을 넘긴 상대 대신 고를 차례): 말을 고르고 갈 칸을 누른 뒤 맨 아래 버튼으로 둔다
  const side = v.turn, card = v.cur[side];
  const mineAll = v.board.map((p, i) => (p && p.o === side && destsOf(v.board, i, card).length ? i : -1)).filter((i) => i >= 0);
  const sel = mineAll.includes(x.local.sel) ? x.local.sel : null;
  const go = sel === null ? [] : destsOf(v.board, sel, card);
  const to = go.includes(x.local.to) ? x.local.to : null;
  const pick = { mine: mineAll, sel, go, to };
  const action = to !== null ? { t: 'move', s: v.seq, from: cellName(sel), to: cellName(to) } : null;
  const assist = v.phase === 'assist';
  const whose = assist ? '상대' : '내';
  let hint;
  if (sel === null) hint = `옮길 ${whose} 말(초록 테두리)을 누르세요`;
  else if (to === null) hint = '갈 칸(초록 점)을 누르세요';
  else hint = v.board[to] ? `${cellName(to)}의 ${v.board[to].big ? '큰 말' : '작은 말'}을 잡습니다` : `아래 버튼을 누르면 ${assist ? '옮깁니다' : '둡니다'}`;
  const label = action ? `${cellName(sel)} → ${cellName(to)} ${assist ? '옮기기' : '두기'}` : '말과 칸을 고르세요';
  const top = assist
    ? `<div class="cj-turn">${cardHtml(card, { size: 'lg' })}<p class="hint"><b>대신 두기</b><br>상대 말을<br>옮겨 주세요</p></div>`
    : `<div class="cj-turn">${cardHtml(card, { size: 'lg' })}<p class="hint">상대 카드<br>${v.cur[1 - me] ? `<b>${CARD_NAME[v.cur[1 - me]]}</b>` : '이미 씀'}</p></div>`;
  return `${urgent(v.deadline)}${head}${top}${boardHtml(v, { flip, pick })}
    <p class="hint center cj-hint">${hint}</p>
    <div class="cj-row"><button class="btn primary wide cj-go" ${action && !x.busy ? '' : 'disabled'} data-send='${attr(action || {})}' data-clear="1">${label}</button>
    <button class="btn" ${sel !== null ? '' : 'disabled'} data-ui='${attr({ k: 'clr' })}'>다시 고르기</button></div>${foot}`;
}
