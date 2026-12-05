// 십이장기 화면. 폰에서는 항상 내 진영이 아래에 오도록 판을 돌려 그린다.

import { esc, attr, timer, urgent } from '../ui/dom.js';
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
