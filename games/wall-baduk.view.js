// 벽바둑 화면. 판은 누구에게나 같은 방향(A~G가 왼쪽에서 오른쪽, 1~7이 위에서 아래)으로 그린다.
// 말과 벽의 색은 처음 추첨한 순서대로 빨강·파랑·노랑이고, 말에는 이름의 첫 글자를 적는다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { N, DIR_NAMES, cellName, cellOf, neighbor, edgeOf, regions } from './wall-baduk.logic.js';

const colorOf = (v, id) => v.order.indexOf(id);
const nameOf = (v, id) => v.names[id];
const initial = (name) => Array.from(String(name))[0] || '?';
const stageText = (v) => (!v.three ? '말 네 개씩' : v.stage === 1 ? '3인전 · 말 두 개씩' : '재대결 · 말 네 개씩');

/**
 * 판.
 * cellAttr(i): 칸에 붙일 속성(누르는 판일 때). moving: { p, at } 옮기는 중인 말을 임시로 그릴 칸.
 * pre: 미리 보여 줄 새 벽의 변 번호. gone: 철거권으로 지울 벽의 변 번호. pick: 놓으려고 고른 빈칸.
 */
function boardHtml(v, x, { cellAttr = () => '', moving = null, pre = -1, gone = -1, pick = -1 } = {}) {
  const tint = Array(N * N).fill(-1);
  for (const g of regions(v)) if (g.owners.length === 1) for (const c of g.cells) tint[c] = colorOf(v, g.owners[0]);   // 한 사람의 말만 있는 땅은 그 색으로 물들인다
  const at = new Map();
  v.pieces.forEach((p, k) => at.set(moving && moving.p === k ? moving.at : p.c, k));
  const last = v.last && v.last.cells ? v.last : null;
  const wall = (i, d, cls) => {
    const e = edgeOf(i, d);
    if (e < 0) return '';
    if (e === pre) return `<i class="wb-w ${cls} pre"></i>`;
    if (v.walls[e] === null) return '';
    return `<i class="wb-w ${cls} c${colorOf(v, v.walls[e])} ${e === gone ? 'gone' : ''} ${last && last.edge === e ? 'new' : ''}"></i>`;
  };
  const cells = [];
  for (let i = 0; i < N * N; i++) {
    const k = at.get(i);
    const p = k === undefined ? null : v.pieces[k];
    const ghost = moving && v.pieces[moving.p].c === i && moving.at !== i ? `<span class="wb-p ghost c${colorOf(v, v.pieces[moving.p].o)}"></span>` : '';
    const piece = p ? `<span class="wb-p c${colorOf(v, p.o)} ${p.o === x.me ? 'mine' : ''} ${moving && moving.p === k ? 'sel' : ''}">${esc(initial(nameOf(v, p.o)))}</span>` : '';
    const mark = last && last.cells[last.cells.length - 1] === i ? 'to' : last && last.cells[0] === i ? 'from' : v.last && v.last.place === i ? 'to' : '';
    const axis = `${i < N ? `<small class="col">${'ABCDEFG'[i]}</small>` : ''}${i % N === 0 ? `<small class="row">${i / N + 1}</small>` : ''}`;
    cells.push(`<div class="wb-cell ${tint[i] >= 0 ? `t${tint[i]}` : ''} ${mark} ${pick === i ? 'pick' : ''}" data-cell="${i}" ${cellAttr(i)}>${axis}${piece}${ghost}${wall(i, 1, 'e')}${wall(i, 2, 's')}</div>`);
  }
  return `<div class="wb-board">${cells.join('')}</div>`;
}

function playersHtml(v, x) {
  return `<ul class="wb-players">${v.players.map((p) => {
    const tags = [];
    if (v.cur === p.id) tags.push('<span class="tag hot">차례</span>');
    if (v.phase === 'place' && p.left) tags.push(`<span class="tag">놓을 말 ${p.left}</span>`);
    if (p.rest) tags.push('<span class="tag">갇혀서 쉼</span>');
    if (v.stage === 1) tags.push(p.ticket ? '<span class="tag ok">철거권 1</span>' : '<span class="tag quiet">철거권 씀</span>');
    return `<li class="${v.cur === p.id ? 'cur' : ''} ${p.id === x.me ? 'me' : ''}"><i class="wb-dot c${p.color}"></i><span class="who">${esc(p.name)}</span>${tags.join('')}<span class="pen">${p.total ? `혼자만의 땅 ${p.total}칸` : ''}</span></li>`;
  }).join('')}</ul>`;
}

/** 방금 일어난 일 한두 줄. */
function lastHtml(v) {
  const l = v.last;
  const lines = [];
  if (l && l.place !== undefined) lines.push(`<b>${esc(nameOf(v, l.by))}</b>: ${cellName(l.place)}에 말을 놓음${l.auto ? ' <span class="tag">시간 초과</span>' : ''}`);
  if (l && l.cells) lines.push(`<b>${esc(nameOf(v, l.by))}</b>: ${l.cells.length > 1 ? l.cells.map(cellName).join(' → ') : `${cellName(l.cells[0])} 제자리`}, ${DIR_NAMES[l.wall]}에 벽${l.broke !== null ? ' <span class="tag ok">철거권 사용</span>' : ''}${l.auto ? ' <span class="tag">시간 초과</span>' : ''}`);
  for (const s of v.skipped || []) lines.push(`<b>${esc(nameOf(v, s.id))}</b>: ${s.why === 'rest' ? '혼자 갇혀서 쉽니다' : '둘 수 있는 수가 없어 넘어갑니다'}`);
  return lines.length ? `<div class="panel wb-last">${lines.map((t) => `<p>${t}</p>`).join('')}</div>` : '';
}

const TIE = { area: '넓이 합이 같아 큰 땅부터 비교해서 가렸습니다.', lot: '땅 크기가 모두 같아 미리 뽑아 둔 추첨으로 가렸습니다.' };

function rowsHtml(v, title, res) {
  if (!res) return '';
  const tie = res.rows.find((r) => r.tie);
  return `<div class="panel wb-result"><h4>${title}</h4><ol>${res.rows.map((r) => `<li><span class="rank">${r.rank}</span><i class="wb-dot c${colorOf(v, r.id)}"></i><span class="who">${esc(nameOf(v, r.id))}</span><b>${r.total}칸</b>${r.areas.length > 1 ? `<small class="quiet">${r.areas.join(' + ')}</small>` : ''}</li>`).join('')}</ol>
    ${res.why === 'stuck' ? '<p class="hint">아무도 둘 수 없게 되어, 혼자만의 땅으로 갈라진 곳만 세었습니다.</p>' : ''}${tie ? `<p class="hint">${TIE[tie.tie]}</p>` : ''}</div>`;
}

function resultsHtml(v) {
  if (v.phase === 'between') return rowsHtml(v, '3인전 결과', v.r1);
  if (v.phase === 'over') return `${rowsHtml(v, v.three ? '재대결 결과' : '결과', v.final)}${v.three ? rowsHtml(v, '3인전 결과', v.r1) : ''}`;
  return '';
}

function statusText(v, x, short = false) {
  const who = (id) => (id === x.me ? '<b>내</b>' : `<b>${esc(nameOf(v, id))}</b> 님`);
  if (v.phase === 'over') return `<span><b>${esc(nameOf(v, v.final.rows[0].id))}</b> 님이 ${v.three ? '재대결에서 ' : ''}이겼습니다</span>`;
  if (v.phase === 'between') {
    const [a, b, c] = v.r1.rows.map((r) => esc(nameOf(v, r.id)));
    return `<span>3인전 1위 <b>${a}</b>. <b>${b}</b>(선)와 <b>${c}</b>의 재대결까지</span>${timer(v.deadline, x.now)}`;
  }
  if (v.phase === 'place') return `<span>${who(v.cur)} 차례 · 말 놓기 ${v.placeNo + 1} / ${v.seq.length}</span>${timer(v.deadline, x.now, 'xl')}`;
  return `<span>${who(v.cur)} 차례 · ${short ? '옮기고 벽 세우기' : '말 하나를 옮기고(제자리도 됨) 벽 세우기'}</span>${timer(v.deadline, x.now, 'xl')}`;
}

export function publicHtml(v, x) {
  const walls = v.walls.filter((w) => w !== null).length;
  return `<header class="g-head"><h2>벽바둑</h2><span class="pill">${stageText(v)}</span>${v.turnNo ? `<span class="pill">${v.turnNo}번째 수</span>` : ''}<span class="pill">벽 ${walls}개</span></header>
    <p class="status">${statusText(v, x)}</p>
    <div class="g-cols wb-cols"><div>${boardHtml(v, x)}</div><aside>${v.phase === 'over' || v.phase === 'between' ? resultsHtml(v) : `${playersHtml(v, x)}${lastHtml(v)}<p class="hint">색이 칠해진 칸은 한 사람의 말만 있는 땅입니다. 서로 다른 사람의 말이 닿을 길이 모두 막히면 끝납니다.</p>`}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 3인전이 끝났을 때만. */
export function announce(v) {
  if (v.phase === 'between') {
    const [a, b, c] = v.r1.rows.map((r) => nameOf(v, r.id));
    return { key: 'wb-r1', text: `3인전이 끝났습니다. 1위는 ${a} 님입니다. ${b} 님과 ${c} 님이 말 네 개씩으로 다시 겨룹니다.` };
  }
  return null;
}

export function forceInfo(v) {
  if (v.phase === 'place') return { label: '차례 넘기기 (첫 빈칸에 놓음)', confirm: true };
  if (v.phase === 'move') return { label: '차례 넘기기 (정해진 첫 수)', confirm: true };
  if (v.phase === 'between') return { label: '바로 재대결' };
  return null;
}

export const localKey = (v) => `wb:${v.stage}:${v.phase}:${v.placeNo}:${v.turnNo}`;

export function reduceLocal(local, msg) {
  const path = local.path || [];
  if (msg.k === 'c') return local.c === msg.i ? {} : { c: msg.i };
  if (msg.k === 'p') return local.p === msg.i && !path.length ? { brk: local.brk } : { p: msg.i, path: [], brk: local.brk };
  if (msg.k === 'step') return { p: local.p, path: path.concat(msg.d).slice(0, 2), brk: local.brk };
  if (msg.k === 'undo') return { p: local.p, path: path.slice(0, -1), brk: local.brk };
  if (msg.k === 'wall') return { ...local, wall: msg.d };
  if (msg.k === 'brk') return { p: local.p, path: [], brk: !local.brk };
  return {};
}

/** 한 걸음: 말 p가 pos에서 d 방향으로 갈 수 있으면 { to, broke }. canBreak면 벽 하나를 지우고 지나갈 수 있다. */
function step(v, p, pos, d, canBreak, broke) {
  const e = edgeOf(pos, d);
  if (e < 0) return null;
  let b = broke;
  if (v.walls[e] !== null && e !== broke) { if (!canBreak || broke !== null) return null; b = e; }
  const to = neighbor(pos, d);
  if (v.pieces.some((q, k) => k !== p && q.c === to)) return null;
  return { to, broke: b };
}

function placeHtml(v, x) {
  const taken = new Set(v.pieces.map((p) => p.c));
  const sel = Number.isInteger(x.local.c) && !taken.has(x.local.c) ? x.local.c : -1;
  const cellAttr = (i) => (taken.has(i) || x.busy ? '' : `data-ui='${attr({ k: 'c', i })}'`);
  return `${urgent(v.deadline)}${boardHtml(v, x, { cellAttr, pick: sel })}
    <button class="btn primary wide" ${sel >= 0 && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'place', s: v.stage, k: v.placeNo, c: sel })}' data-clear="1">${sel >= 0 ? `${cellName(sel)}에 말 놓기` : '말을 놓을 빈칸을 누르세요'}</button>`;
}

function moveHtml(v, pv, x) {
  const me = x.me, L = x.local;
  const sel = Number.isInteger(L.p) && v.pieces[L.p] && v.pieces[L.p].o === me ? L.p : -1;
  const armed = !!L.brk && pv.ticket;
  // 고른 경로를 지금 판에서 다시 따라가 본다. 중간에 막히면 거기까지만 인정한다.
  let pos = sel >= 0 ? v.pieces[sel].c : -1, broke = null;
  const path = [];
  for (const d of sel >= 0 && Array.isArray(L.path) ? L.path.slice(0, 2) : []) {
    const s = step(v, sel, pos, d, armed, broke);
    if (!s) break;
    pos = s.to; broke = s.broke; path.push(d);
  }
  const wallOk = (d) => { const e = edgeOf(pos, d); return sel >= 0 && e >= 0 && (v.walls[e] === null || e === broke); };   // 걸음이 없어도 된다(제자리에서 벽만)
  const wall = Number.isInteger(L.wall) && wallOk(L.wall) ? L.wall : -1;
  const cellAttr = (i) => {
    if (x.busy) return '';
    const k = v.pieces.findIndex((p) => p.c === i);
    if (k >= 0 && v.pieces[k].o === me && !(k === sel && path.length)) return `data-ui='${attr({ k: 'p', i: k })}'`;
    if (sel >= 0 && path.length < 2) {
      for (let d = 0; d < 4; d++) if (neighbor(pos, d) === i && step(v, sel, pos, d, armed, broke)) return `data-go="1" data-ui='${attr({ k: 'step', d })}'`;
    }
    return '';
  };
  const tip = sel < 0 ? '옮길 내 말을 누르세요' : wall >= 0 ? '맞으면 아래 버튼을 누르세요' : !path.length ? '갈 칸(밝게 표시)을 누르세요. 제자리에 두려면 벽 쪽만 고르세요' : `벽을 세울 쪽을 고르세요${path.length < 2 ? '. 한 걸음 더 가려면 칸을 누르세요' : ''}`;
  const dirs = [3, 0, 2, 1].map((d) => `<button class="btn ${wall === d ? 'warn' : ''}" ${wallOk(d) && !x.busy ? '' : 'disabled'} data-ui='${attr({ k: 'wall', d })}'>${DIR_NAMES[d]}</button>`).join('');
  const cells = [];
  if (sel >= 0) { let c = v.pieces[sel].c; cells.push(c); for (const d of path) { c = neighbor(c, d); cells.push(c); } }
  const label = wall >= 0 ? `${path.length ? cells.map(cellName).join(' → ') : `${cellName(cells[0])} 제자리`}, ${DIR_NAMES[wall]}에 벽 세우기` : '말, 갈 칸, 벽을 차례로 고르세요';
  const send = { t: 'move', s: v.stage, k: v.turnNo, p: sel, path, wall, brk: broke !== null };
  return `${urgent(v.deadline)}${boardHtml(v, x, { cellAttr, moving: sel >= 0 ? { p: sel, at: pos } : null, pre: wall >= 0 ? edgeOf(pos, wall) : -1, gone: broke === null ? -1 : broke })}
    <p class="hint center wb-tip">${armed ? (broke === null ? '철거권: 벽 너머 칸도 갈 수 있습니다. 지나간 벽 하나가 지워집니다' : '철거권: 흐리게 보이는 벽이 지워집니다') : tip}</p>
    <div class="wb-dirs"><span class="hint">벽</span>${dirs}</div>
    <div class="wb-acts"><button class="btn" ${path.length && !x.busy ? '' : 'disabled'} data-ui='${attr({ k: 'undo' })}'>한 걸음 취소</button>${pv.ticket ? `<button class="btn ${armed ? 'ok' : ''}" ${x.busy ? 'disabled' : ''} data-ui='${attr({ k: 'brk' })}'>${armed ? '철거권 쓰는 중' : '철거권 쓰기'}</button>` : ''}</div>
    <button class="btn primary wide" ${wall >= 0 && !x.busy ? '' : 'disabled'} data-send='${attr(send)}' data-clear="1">${label}</button>`;
}

export function phoneHtml(v, pv, x) {
  const head = `<p class="status wb-status">${statusText(v, x, true)}</p>`;
  const foot = `${playersHtml(v, x)}<p class="hint center">${stageText(v)}${v.turnNo ? ` · ${v.turnNo}번째 수` : ''}</p>`;
  const mine = v.cur === x.me;
  if (v.phase === 'place' && mine) return `${head}${placeHtml(v, x)}${foot}`;
  if (v.phase === 'move' && mine) return `${head}${moveHtml(v, pv, x)}${foot}`;
  if (v.phase === 'over' || v.phase === 'between') return `${head}${boardHtml(v, x)}${resultsHtml(v)}`;
  return `${head}${boardHtml(v, x)}${lastHtml(v)}${pv.playing ? '' : '<p class="hint center">3인전 1위로 살아남았습니다. 재대결을 지켜보세요.</p>'}${foot}`;
}

// ----- 규칙 안내의 움직이는 예시 -----
// 실제 게임과 같은 판 그림(boardHtml)으로 두 사람(빨강·파랑, 네 말씩)의 마지막 세 수와 점수를 보여 준다.
// 옮기는 말은 지나간 칸을 따라 미끄러지고, 새 벽은 말이 도착한 뒤 나타나고, 새로 생긴 땅의 색은 그다음에 칠해진다.
const DEMO = { order: ['r', 'b'], names: { r: '빨강', b: '파랑' } };
const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3;
const spot = (i) => [((i % N) + 0.5) / N * 100, (Math.floor(i / N) + 0.5) / N * 100];
/** 한 사람의 말만 있는 땅의 칸마다 그 사람 번호(없으면 -1). 판 그림의 색칠과 같다. */
function tints(v) {
  const t = Array(N * N).fill(-1);
  for (const g of regions(v)) if (g.owners.length === 1) for (const c of g.cells) t[c] = v.order.indexOf(g.owners[0]);
  return t;
}
/** 판 상태. pieces: { r: [칸 이름…], b: […] }, walls: [[칸 이름, 방향, 주인]…] */
function demoBoard(pieces, walls) {
  const v = { ...DEMO, pieces: [], walls: Array(84).fill(null), last: null };
  for (const o of DEMO.order) for (const c of pieces[o]) v.pieces.push({ c: cellOf(c), o });
  for (const [c, d, o] of walls) v.walls[edgeOf(cellOf(c), d)] = o;
  return v;
}
/** 장면 하나: 판에서 move = { by, path: [칸 이름…](한 칸이면 제자리), wall: 방향 }을 둔다. 둔 뒤의 판도 돌려준다. */
function demoMove(pieces, walls, move) {
  const v0 = demoBoard(pieces, walls);
  const path = move.path.map(cellOf);
  const to = path[path.length - 1];
  const after = { ...pieces, [move.by]: pieces[move.by].map((c) => (c === move.path[0] ? move.path[move.path.length - 1] : c)) };
  const nextWalls = [...walls, [move.path[move.path.length - 1], move.wall, move.by]];
  const v = demoBoard(after, nextWalls);
  const k = v.pieces.findIndex((p) => p.c === to);
  v.last = { by: move.by, p: k, cells: path, wall: move.wall, edge: edgeOf(to, move.wall), broke: null };
  const stay = path.length === 1;
  let html = boardHtml(v, { me: null }, stay ? {} : { moving: { p: k, at: -1 } })
    .replace(/<span class="wb-p ghost[^"]*"><\/span>/, '')                   // 옮기는 말은 아래에서 따로 그린다
    .replace('new"></i>', 'new demo-late"></i>');                           // 새 벽은 말이 도착한 뒤에
  const before = tints(v0), now = tints(v);
  const parts = html.split('<div class="wb-cell');
  for (let i = 0; i < N * N; i++) if (now[i] >= 0 && now[i] !== before[i]) parts[i + 1] = ` demo-veil${parts[i + 1]}`;   // 새로 생긴 땅은 색을 나중에
  if (stay) parts[to + 1] = parts[to + 1].replace('<span class="wb-p ', '<span class="wb-p demo-pulse ');
  html = parts.join('<div class="wb-cell');
  if (!stay) {
    const [x0, y0] = spot(path[0]), [x1, y1] = spot(to);
    const [xm, ym] = path.length === 3 ? spot(path[1]) : [(x0 + x1) / 2, (y0 + y1) / 2];
    const fly = `<span class="wb-p c${DEMO.order.indexOf(move.by)} wb-fly demo-go" style="left:${x1}%;top:${y1}%;--x0:${x0}%;--y0:${y0}%;--xm:${xm}%;--ym:${ym}%;--x1:${x1}%;--y1:${y1}%">${esc(initial(DEMO.names[move.by]))}</span>`;
    html = html.replace(/<\/div>$/, `${fly}</div>`);
  }
  return { html, pieces: after, walls: nextWalls, v };
}

export function rulesHtml() {
  // 왼쪽 세 줄(A~C)과 오른쪽(D~G) 사이에 벽이 한 칸만 남았고, 오른쪽 위 모퉁이도 거의 막힌 판에서 시작한다
  const p0 = { r: ['A2', 'B4', 'B6', 'E3'], b: ['D2', 'E5', 'F3', 'G6'] };
  const w0 = [['C1', RIGHT, 'r'], ['C2', RIGHT, 'b'], ['C3', RIGHT, 'r'], ['C5', RIGHT, 'b'], ['C6', RIGHT, 'r'], ['C7', RIGHT, 'b'], ['E1', RIGHT, 'b'], ['G2', DOWN, 'r']];
  const s1 = demoMove(p0, w0, { by: 'r', path: ['E3', 'E2', 'F2'], wall: LEFT });
  const s2 = demoMove(s1.pieces, s1.walls, { by: 'b', path: ['F3'], wall: UP });
  const s3 = demoMove(s2.pieces, s2.walls, { by: 'r', path: ['B4', 'C4'], wall: RIGHT });
  const score = (id) => regions(s3.v).filter((g) => g.owners.includes(id)).map((g) => g.cells.length);
  const [r, b] = [score('r'), score('b')];
  const sum = (a) => a.reduce((x, y) => x + y, 0);
  const win = sum(r) > sum(b) ? '빨강' : '파랑';
  const final = boardHtml(s3.v, { me: null });
  return demoHtml([
    { caption: '말 하나를 두 걸음까지 옮기고(꺾어도 됨), 선 칸의 한 변에 벽을 세웁니다.', html: s1.html },
    { caption: '제자리에서 벽만 세워도 됩니다. 한 사람 말만 남은 땅은 그 색이 됩니다.', html: s2.html },
    { caption: '서로 다른 사람의 말이 더는 만날 수 없게 되면 바로 끝납니다.', html: s3.html },
    { caption: `내 말이 있는 땅의 칸 수가 점수입니다. 빨강 ${sum(r)}칸(${r.join('+')}), 파랑 ${sum(b)}칸, ${win}이 이깁니다.`, html: final },
  ], { sec: 3.4 });
}
