// 십이장기 화면. 폰에서는 항상 내 진영이 아래에 오도록 판을 돌려 그린다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { legalMoves, COLS, ROWS } from './twelve-janggi.logic.js';

const LABEL = { K: '왕', J: '장', S: '상', P: '자', H: '후' };
const STEPS = {
  K: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]],
  J: [[1, 0], [-1, 0], [0, 1], [0, -1]], S: [[1, 1], [1, -1], [-1, 1], [-1, -1]], P: [[1, 0]],
  H: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1]],
};
const cellName = (i) => 'ABC'[i % COLS] + (Math.floor(i / COLS) + 1);

/** 말 하나. 갈 수 있는 방향을 점으로 찍어 준다. viewer는 화면 아래쪽에 앉은 편. */
function pieceHtml(t, owner, viewer) {
  const dots = STEPS[t].map(([dr, dc]) => {
    const up = (owner === 0 ? dr : -dr) * (viewer === 0 ? 1 : -1);
    const right = dc * (viewer === 0 ? 1 : -1);
    return `<i style="left:${50 + right * 38}%;top:${50 - up * 38}%"></i>`;
  }).join('');
  return `<span class="tj-piece p${owner} ${owner === viewer ? 'mine' : 'theirs'} t-${t}">${dots}<b>${LABEL[t]}</b></span>`;
}

function boardHtml(v, viewer, cellAttr = () => '') {
  const order = [];
  for (let r = ROWS - 1; r >= 0; r--) for (let c = 0; c < COLS; c++) order.push(r * COLS + c);
  if (viewer === 1) order.reverse();
  return `<div class="tj-board">${order.map((i) => {
    const p = v.cells[i];
    const last = v.last && (v.last.to === i || v.last.from === i) ? 'last' : '';
    const zone = Math.floor(i / COLS) === 0 ? 'z0' : Math.floor(i / COLS) === ROWS - 1 ? 'z1' : '';
    return `<div class="tj-cell ${last} ${zone}" data-cell="${i}" ${cellAttr(i)}><small>${cellName(i)}</small>${p ? pieceHtml(p.t, p.o, viewer) : ''}</div>`;
  }).join('')}</div>`;
}

function handHtml(v, side, viewer, pickAttr = () => '') {
  const list = v.hands[side];
  return `<div class="tj-hand"><span class="quiet">${esc(v.names[v.pids[side]])}의 포로</span>${list.map((t, k) => `<span class="tj-slot" ${pickAttr(t, k)}>${pieceHtml(t, side, viewer)}</span>`).join('') || '<span class="quiet">없음</span>'}</div>`;
}

function statusText(v, x) {
  if (v.phase === 'over') return `<b>${esc(v.names[v.pids[v.winner]])}</b> 승리`;
  const entered = v.entered !== null ? ` · <b>${esc(v.names[v.pids[v.entered]])}</b>의 왕이 끝줄에 들어왔습니다. 이번 수에 못 잡으면 집니다` : '';
  return `<b>${esc(v.names[v.pids[v.turn]])}</b> 님 차례 ${timer(v.deadline, x.now, 'xl')}${entered}`;
}

export function publicHtml(v, x) {
  return `<header class="g-head"><h2>십이장기</h2><span class="pill">${v.game}번째 판</span><span class="pill">${v.moves}수</span>${v.draws ? `<span class="pill">무승부 ${v.draws}</span>` : ''}</header>
    <p class="status">${statusText(v, x)}</p>
    <div class="tj-wrap"><div class="tj-side">${handHtml(v, 1, 0)}<p class="who">▲ ${esc(v.names[v.pids[1]])}</p></div>${boardHtml(v, 0)}<div class="tj-side"><p class="who">▼ ${esc(v.names[v.pids[0]])}</p>${handHtml(v, 0, 0)}</div></div>`;
}

export const localKey = (v) => `tj:${v.game}:${v.moves}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'from') return local.from === msg.i ? {} : { from: msg.i };
  if (msg.k === 'drop') return local.drop === msg.piece ? {} : { drop: msg.piece };
  return {};
}

export function phoneHtml(v, pv, x) {
  const me = pv.side;
  const myTurn = v.phase === 'play' && v.turn === me;
  const moves = myTurn ? legalMoves(v, me) : [];
  const { from = null, drop = null } = x.local;
  const stamp = { g: v.game, m: v.moves };
  const cellAttr = (i) => {
    if (!myTurn || x.busy) return '';
    const target = moves.find((m) => m.to === i && (from !== null ? m.t === 'move' && m.from === from : drop !== null ? m.t === 'drop' && m.piece === drop : false));
    if (target) return `data-go="1" data-send='${attr({ ...target, ...stamp })}'`;
    const p = v.cells[i];
    if (p && p.o === me) return `data-ui='${attr({ k: 'from', i })}' ${from === i ? 'data-sel="1"' : ''}`;
    return `data-ui='${attr({ k: 'none' })}'`;
  };
  const pickAttr = (t) => (myTurn && !x.busy ? `data-ui='${attr({ k: 'drop', piece: t })}' ${drop === t ? 'data-sel="1"' : ''}` : '');
  const tip = !myTurn ? '상대가 두는 중입니다' : from !== null || drop !== null ? '옮길 칸(밝게 표시)을 누르세요' : '옮길 말이나 내려놓을 포로를 누르세요';
  return `<p class="status">${statusText(v, x)}</p>${myTurn ? urgent(v.deadline) : ''}
    ${handHtml(v, 1 - me, me)}
    ${boardHtml(v, me, cellAttr)}
    ${handHtml(v, me, me, pickAttr)}
    <p class="hint center">${tip}</p>`;
}

// ----- 규칙 안내의 움직이는 예시 -----
// 게임 중과 같은 판 그림(boardHtml, handHtml)으로 한 수씩 보여 준다. 아래 편이 0, 위 편이 1이다.
// 모든 수는 규칙 파일의 legalMoves로 둘 수 있는 수인지 확인한다(둘 수 없는 수면 예시를 만들 때 바로 오류).
const DEMO = { pids: ['a', 'b'], names: { a: '아래 편', b: '위 편' } };
const KINDS = { 왕: 'K', 장: 'J', 상: 'S', 자: 'P', 후: 'H' };
const at = (name) => (Number(name[1]) - 1) * COLS + 'ABC'.indexOf(name[0]);
/** 판: [['B1', '왕', 0], …], 포로: [[…아래 편], […위 편]] */
function demoState(list, hands = [[], []]) {
  const cells = Array(COLS * ROWS).fill(null);
  for (const [name, k, o] of list) cells[at(name)] = { t: KINDS[k], o };
  return { ...DEMO, cells, hands: hands.map((h) => h.map((k) => KINDS[k])), last: null };
}
const spot = (i) => [((i % COLS) + 0.5) / COLS * 100, (ROWS - 1 - Math.floor(i / COLS) + 0.5) / ROWS * 100];
/** 장면 하나: 판 v에서 side가 수를 둔다(move: { from, to } 또는 drop: { piece, to }). 둔 뒤의 판도 돌려준다. */
function demoMove(v, side, m) {
  const st = { cells: v.cells, hands: v.hands };
  const want = m.from ? { t: 'move', from: at(m.from), to: at(m.to) } : { t: 'drop', piece: KINDS[m.piece], to: at(m.to) };
  if (!legalMoves(st, side).some((x) => x.t === want.t && x.to === want.to && (x.t === 'move' ? x.from === want.from : x.piece === want.piece))) throw new Error(`십이장기 예시: 둘 수 없는 수 ${JSON.stringify(m)}`);
  const cells = v.cells.slice(), hands = v.hands.map((h) => h.slice());
  const captured = cells[want.to];
  let piece;
  if (want.t === 'drop') { hands[side].splice(hands[side].indexOf(want.piece), 1); piece = { t: want.piece, o: side }; }
  else { piece = { ...cells[want.from] }; cells[want.from] = null; if (piece.t === 'P' && Math.floor(want.to / COLS) === (side === 0 ? ROWS - 1 : 0)) piece.t = 'H'; }
  cells[want.to] = piece;
  if (captured && captured.t !== 'K') hands[side].push(captured.t === 'H' ? 'P' : captured.t);
  const next = { ...DEMO, cells, hands, last: { ...want, side } };
  // 그림: 둔 뒤의 판에서, 도착한 칸에는 잡힌 말(사라짐)과 새 말(나중에 나타남)을 겹쳐 두고, 옮긴 말은 출발한 칸에서 미끄러져 온다
  const cellsHtml = boardHtml(next, 0).split('<div class="tj-cell');
  const k = cellsHtml.findIndex((x) => x.includes(`data-cell="${want.to}"`));
  const arrived = pieceHtml(piece.t, side, 0).replace('class="tj-piece ', 'class="tj-piece demo-late ');
  const gone = captured ? pieceHtml(captured.t, captured.o, 0).replace('class="tj-piece ', 'class="tj-piece demo-out tj-under ') : '';
  cellsHtml[k] = cellsHtml[k].replace(/<span class="tj-piece[\s\S]*<\/span>(<\/div>)$/, `${gone}${arrived}$1`);
  let board = cellsHtml.join('<div class="tj-cell');
  if (want.t === 'move') {
    const [x0, y0] = spot(want.from), [x1, y1] = spot(want.to);
    const was = v.cells[want.from];
    board = board.replace(/<\/div>$/, `<span class="tj-fly demo-go" style="left:${x1}%;top:${y1}%;--x0:${x0}%;--y0:${y0}%;--xm:${(x0 + x1) / 2}%;--ym:${(y0 + y1) / 2}%;--x1:${x1}%;--y1:${y1}%">${pieceHtml(was.t, side, 0).replace('class="tj-piece ', 'class="tj-piece demo-out ')}</span></div>`);
  }
  // 포로 칸: 내려놓은 포로는 사라지고, 새로 잡은 포로는 나중에 나타난다
  const hand = (s) => {
    const before = v.hands[s].slice(), after = hands[s];
    const shown = s === side && want.t === 'drop' ? before : after;
    const vv = { ...next, hands: next.hands.map((h, j) => (j === s ? shown : h)) };
    let h = handHtml(vv, s, 0);
    if (s === side && want.t === 'drop') { const i = before.indexOf(want.piece); let n = -1; h = h.replace(/<span class="tj-slot"/g, (x) => (++n === i ? '<span class="tj-slot demo-out"' : x)); }
    if (s === side && captured && captured.t !== 'K') { const parts = h.split('<span class="tj-slot"'); parts[parts.length - 1] = parts[parts.length - 1]; h = parts.slice(0, -1).join('<span class="tj-slot"') + '<span class="tj-slot demo-late"' + parts[parts.length - 1]; }
    return h;
  };
  const html = `<div class="tj-wrap"><div class="tj-side">${hand(1)}<p class="who">▲ 위 편</p></div>${board}<div class="tj-side"><p class="who">▼ 아래 편</p>${hand(0)}</div></div>`;
  return { html, v: next };
}

export function rulesHtml() {
  const start = demoState([['A1', '상', 0], ['B1', '왕', 0], ['C1', '장', 0], ['B2', '자', 0], ['A4', '장', 1], ['B4', '왕', 1], ['C4', '상', 1], ['B3', '자', 1]]);
  const s1 = demoMove(start, 0, { from: 'C1', to: 'C2' });
  const s2 = demoMove(s1.v, 1, { from: 'B3', to: 'B2' });
  const s2b = demoMove(s2.v, 0, { from: 'A1', to: 'B2' });
  const s3 = demoMove(s2b.v, 1, { piece: '자', to: 'C3' });
  const s4 = demoMove(demoState([['B1', '왕', 0], ['C2', '장', 0], ['A3', '자', 0], ['B4', '왕', 1], ['C4', '상', 1], ['B2', '장', 1]]), 0, { from: 'A3', to: 'A4' });
  const s5 = demoMove(demoState([['B1', '왕', 0], ['B3', '장', 0], ['A2', '상', 0], ['B4', '왕', 1], ['C3', '상', 1], ['A3', '자', 1]]), 0, { from: 'B3', to: 'B4' });
  return demoHtml([
    { caption: '말에 찍힌 점이 갈 수 있는 방향입니다. 차례마다 말 하나를 한 칸 옮깁니다.', html: s1.html },
    { caption: '상대 말이 있는 칸에 들어가면 그 말을 잡아 내 포로로 가져옵니다.', html: s2.html },
    { caption: '포로는 다음 내 차례부터 빈칸에 내려놓을 수 있습니다(상대 끝줄 제외).', html: s3.html },
    { caption: '자가 상대 끝줄에 들어가면 후가 되어 여섯 방향으로 갑니다.', html: s4.html },
    { caption: '상대 왕을 잡으면 바로 이깁니다.', html: s5.html },
  ], { sec: 3 });
}
