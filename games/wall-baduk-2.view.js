// 벽바둑 II 화면. 벽바둑 화면(wall-baduk.view.js)을 바탕으로, 말의 모양(사각은 네모, 원형은 동그라미)과 놓을 말의 종류 고르기,
// 말의 종류에 맞는 걸음만 밝게 보여 주는 것을 더했다. 판과 벽의 그림(wb- 클래스)은 벽바둑과 같다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { N, DIR_NAMES, KIND_NAME, cellName, cellOf, neighbor, edgeOf, regions, shapeError, tryMove } from './wall-baduk-2.logic.js';

const colorOf = (v, id) => v.order.indexOf(id);
const nameOf = (v, id) => v.names[id];
const initial = (name) => Array.from(String(name))[0] || '?';
const stageText = (v) => (!v.three ? '원형 둘과 사각 둘씩' : v.stage === 1 ? '3인전 · 사각·원형 하나씩' : '재대결 · 원형 둘과 사각 둘씩');
const KIND_HINT = '사각: 곧게 한두 칸 · 원형: 한 칸, 또는 한 칸 뒤 꺾어 한 칸';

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
    const ghost = moving && v.pieces[moving.p].c === i && moving.at !== i ? `<span class="wb-p ghost ${v.pieces[moving.p].k} c${colorOf(v, v.pieces[moving.p].o)}"></span>` : '';
    const piece = p ? `<span class="wb-p ${p.k} c${colorOf(v, p.o)} ${p.o === x.me ? 'mine' : ''} ${moving && moving.p === k ? 'sel' : ''}">${esc(initial(nameOf(v, p.o)))}</span>` : '';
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
    if (v.phase === 'place' && p.left) tags.push(`<span class="tag">놓을 말 ${v.stage === 1 ? p.kinds.map((k) => KIND_NAME[k]).join('·') : `사각 ${p.left}`}</span>`);
    if (p.rest) tags.push('<span class="tag">갇혀서 쉼</span>');
    if (v.stage === 1) tags.push(p.ticket ? '<span class="tag ok">철거권 1</span>' : '<span class="tag quiet">철거권 씀</span>');
    return `<li class="${v.cur === p.id ? 'cur' : ''} ${p.id === x.me ? 'me' : ''}"><i class="wb-dot c${p.color}"></i><span class="who">${esc(p.name)}</span>${tags.join('')}<span class="pen">${p.total ? `혼자만의 땅 ${p.total}칸` : ''}</span></li>`;
  }).join('')}</ul>`;
}

/** 방금 일어난 일 한두 줄. */
function lastHtml(v) {
  const l = v.last;
  const lines = [];
  if (l && l.place !== undefined) lines.push(`<b>${esc(nameOf(v, l.by))}</b>: ${cellName(l.place)}에 ${KIND_NAME[l.k]} 말을 놓음${l.auto ? ' <span class="tag">시간 초과</span>' : ''}`);
  if (l && l.cells) lines.push(`<b>${esc(nameOf(v, l.by))}</b>: ${KIND_NAME[l.k]} ${l.cells.length > 1 ? l.cells.map(cellName).join(' → ') : `${cellName(l.cells[0])} 제자리`}, ${DIR_NAMES[l.wall]}에 벽${l.broke !== null ? ' <span class="tag ok">철거권 사용</span>' : ''}${l.auto ? ' <span class="tag">시간 초과</span>' : ''}`);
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
  return `<header class="g-head"><h2>벽바둑 II</h2><span class="pill">${stageText(v)}</span>${v.turnNo ? `<span class="pill">${v.turnNo}번째 수</span>` : ''}<span class="pill">벽 ${walls}개</span></header>
    <p class="status">${statusText(v, x)}</p>
    <div class="g-cols wb-cols"><div>${boardHtml(v, x)}</div><aside>${v.phase === 'over' || v.phase === 'between' ? resultsHtml(v) : `${playersHtml(v, x)}${lastHtml(v)}<p class="hint">${KIND_HINT}</p><p class="hint">색이 칠해진 칸은 한 사람의 말만 있는 땅입니다. 서로 다른 사람의 말이 닿을 길이 모두 막히면 끝납니다.</p>`}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 3인전이 끝났을 때만. */
export function announce(v) {
  if (v.phase === 'between') {
    const [a, b, c] = v.r1.rows.map((r) => nameOf(v, r.id));
    return { key: 'w2-r1', text: `3인전이 끝났습니다. 1위는 ${a} 님입니다. ${b} 님과 ${c} 님이 원형 말 둘과 사각 말 둘씩으로 다시 겨룹니다.` };
  }
  return null;
}

export function forceInfo(v) {
  if (v.phase === 'place') return { label: '차례 넘기기 (첫 빈칸에 사각부터 놓음)', confirm: true };
  if (v.phase === 'move') return { label: '차례 넘기기 (정해진 첫 수)', confirm: true };
  if (v.phase === 'between') return { label: '바로 재대결' };
  return null;
}

export const localKey = (v) => `w2:${v.stage}:${v.phase}:${v.placeNo}:${v.turnNo}`;

export function reduceLocal(local, msg) {
  const path = local.path || [];
  if (msg.k === 'c') return local.c === msg.i ? { kind: local.kind } : { c: msg.i, kind: local.kind };
  if (msg.k === 'kind') return { ...local, kind: msg.kind };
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
  const kinds = (v.players.find((p) => p.id === x.me) || { kinds: [] }).kinds;
  const kind = kinds.length === 1 ? kinds[0] : kinds.includes(x.local.kind) ? x.local.kind : null;
  const cellAttr = (i) => (taken.has(i) || x.busy ? '' : `data-ui='${attr({ k: 'c', i })}'`);
  const pick = kinds.length > 1 ? `<div class="w2-kinds"><span class="hint">놓을 말</span>${kinds.map((k) => `<button class="btn ${kind === k ? 'sel' : ''}" ${x.busy ? 'disabled' : ''} data-ui='${attr({ k: 'kind', kind: k })}'><i class="w2-shape ${k}"></i>${KIND_NAME[k]} 말</button>`).join('')}</div>` : '';
  const ready = sel >= 0 && kind;
  const label = ready ? `${cellName(sel)}에 ${KIND_NAME[kind]} 말 놓기` : sel < 0 ? `${kind ? `${KIND_NAME[kind]} 말을 ` : '말을 '}놓을 빈칸을 누르세요` : '놓을 말의 종류를 고르세요';
  return `${urgent(v.deadline)}${boardHtml(v, x, { cellAttr, pick: sel })}${pick}
    <button class="btn primary wide" ${ready && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'place', s: v.stage, k: v.placeNo, c: sel, kind })}' data-clear="1">${label}</button>
    <p class="hint center">${KIND_HINT}</p>`;
}

function moveHtml(v, pv, x) {
  const me = x.me, L = x.local;
  const sel = Number.isInteger(L.p) && v.pieces[L.p] && v.pieces[L.p].o === me ? L.p : -1;
  const armed = !!L.brk && pv.ticket;
  // 고른 경로를 지금 판에서 다시 따라가 본다. 중간에 막히면 거기까지만 인정한다.
  let pos = sel >= 0 ? v.pieces[sel].c : -1, broke = null;
  const path = [];
  for (const d of sel >= 0 && Array.isArray(L.path) ? L.path.slice(0, 2) : []) {
    const s = !shapeError(v.pieces[sel].k, path.concat(d)) && step(v, sel, pos, d, armed, broke);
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
      for (let d = 0; d < 4; d++) if (neighbor(pos, d) === i && !shapeError(v.pieces[sel].k, path.concat(d)) && step(v, sel, pos, d, armed, broke)) return `data-go="1" data-ui='${attr({ k: 'step', d })}'`;
    }
    return '';
  };
  const tip = sel < 0 ? `옮길 내 말을 누르세요 (${KIND_HINT})` : wall >= 0 ? '맞으면 아래 버튼을 누르세요' : !path.length ? '갈 칸(밝게 표시)을 누르세요. 제자리에 두려면 벽 쪽만 고르세요' : `벽을 세울 쪽을 고르세요${path.length < 2 ? '. 한 걸음 더 가려면 칸을 누르세요' : ''}`;
  const dirs = [3, 0, 2, 1].map((d) => `<button class="btn ${wall === d ? 'warn' : ''}" ${wallOk(d) && !x.busy ? '' : 'disabled'} data-ui='${attr({ k: 'wall', d })}'>${DIR_NAMES[d]}</button>`).join('');
  const cells = [];
  if (sel >= 0) { let c = v.pieces[sel].c; cells.push(c); for (const d of path) { c = neighbor(c, d); cells.push(c); } }
  const label = wall >= 0 ? `${KIND_NAME[v.pieces[sel].k]} ${path.length ? cells.map(cellName).join(' → ') : `${cellName(cells[0])} 제자리`}, ${DIR_NAMES[wall]}에 벽 세우기` : '말, 갈 칸, 벽을 차례로 고르세요';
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

// ── 규칙 안내의 움직이는 예시 ──
// 3인전 끝무렵의 판에서 네 수를 둔다. 수마다 규칙 파일(tryMove)로 둘 수 있는지 확인하고 그 결과대로 그린다.
const DEMO = { order: ['r', 'b', 'y'], names: { r: '빨강', b: '파랑', y: '노랑' } };
const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3;
const spot = (i) => [((i % N) + 0.5) / N * 100, (Math.floor(i / N) + 0.5) / N * 100];
function tints(v) {
  const t = Array(N * N).fill(-1);
  for (const g of regions(v)) if (g.owners.length === 1) for (const c of g.cells) t[c] = v.order.indexOf(g.owners[0]);
  return t;
}
/** pieces: [[칸 이름, 주인, 종류]…], walls: [[칸 이름, 방향, 주인]…] */
function demoBoard(pieces, walls) {
  const v = { ...DEMO, pieces: pieces.map(([c, o, k]) => ({ c: cellOf(c), o, k })), walls: Array(84).fill(null), last: null };
  for (const [c, d, o] of walls) v.walls[edgeOf(cellOf(c), d)] = o;
  return v;
}
/** v0에서 move = { at: 칸 이름, path: [방향…], wall: 방향, brk: 철거권 }을 둔다. 장면 그림과 둔 뒤의 판을 돌려준다. */
function demoMove(v0, move) {
  const p = v0.pieces.findIndex((q) => q.c === cellOf(move.at));
  const r = tryMove(v0, p, move.path, move.wall, { ticket: !!move.brk, brk: !!move.brk });
  if (!r.ok) throw new Error(`벽바둑 II 예시: ${move.at} ${r.error}`);
  const by = v0.pieces[p].o, k = v0.pieces[p].k;
  const v = { ...v0, pieces: v0.pieces.map((q, j) => (j === p ? { ...q, c: r.to } : q)), walls: [...v0.walls] };
  if (r.broke !== null) v.walls[r.broke] = null;
  v.walls[r.edge] = by;
  v.last = { by, p, k, cells: r.cells, wall: move.wall, edge: r.edge, broke: r.broke };
  const shown = r.broke !== null ? { ...v, walls: v.walls.map((w, e) => (e === r.broke ? v0.walls[e] : w)) } : v;   // 지운 벽은 처음에 보였다가 사라진다
  let html = boardHtml(shown, { me: null }, { moving: { p, at: -1 }, gone: r.broke === null ? -1 : r.broke })
    .replace(/<span class="wb-p ghost[^"]*"><\/span>/, '')
    .replace('new"></i>', 'new demo-late"></i>')
    .replace(/ gone /, ' demo-off ');
  const before = tints(v0), now = tints(v);
  const parts = html.split('<div class="wb-cell');
  for (let i = 0; i < N * N; i++) if (now[i] >= 0 && now[i] !== before[i]) parts[i + 1] = ` demo-veil${parts[i + 1]}`;
  html = parts.join('<div class="wb-cell');
  const [x0, y0] = spot(r.cells[0]), [x1, y1] = spot(r.to);
  const [xm, ym] = r.cells.length === 3 ? spot(r.cells[1]) : [(x0 + x1) / 2, (y0 + y1) / 2];
  const fly = `<span class="wb-p ${k} c${DEMO.order.indexOf(by)} wb-fly demo-go" style="left:${x1}%;top:${y1}%;--x0:${x0}%;--y0:${y0}%;--xm:${xm}%;--ym:${ym}%;--x1:${x1}%;--y1:${y1}%">${esc(initial(DEMO.names[by]))}</span>`;
  html = html.replace(/<\/div>$/, `${fly}</div>`);
  return { html, v };
}

export function rulesHtml() {
  // 왼쪽 두 줄(A·B)은 빨강, 오른쪽 위(C~G의 1~3)는 파랑, 오른쪽 아래(C~G의 4~7)는 노랑 쪽으로 거의 나뉜 판
  const v0 = demoBoard(
    [['B7', 'r', 'sq'], ['A3', 'r', 'ci'], ['F1', 'b', 'sq'], ['D2', 'b', 'ci'], ['F6', 'y', 'sq'], ['D6', 'y', 'ci']],
    [['B1', RIGHT, 'b'], ['B3', RIGHT, 'r'], ['B4', RIGHT, 'y'], ['B6', RIGHT, 'r'], ['B7', RIGHT, 'y'],
      ['C3', DOWN, 'b'], ['D3', DOWN, 'y'], ['G3', DOWN, 'b'], ['F5', DOWN, 'r'], ['D6', RIGHT, 'b']],
  );
  const s1 = demoMove(v0, { at: 'B7', path: [UP, UP], wall: RIGHT });
  const s2 = demoMove(s1.v, { at: 'D2', path: [DOWN, RIGHT], wall: DOWN });
  const s3 = demoMove(s2.v, { at: 'F6', path: [UP, UP], wall: UP, brk: true });
  const s4 = demoMove(s3.v, { at: 'A3', path: [UP, RIGHT], wall: RIGHT });
  const score = (id) => regions(s4.v).filter((g) => g.owners.includes(id)).reduce((a, g) => a + g.cells.length, 0);
  return demoHtml([
    { caption: '세 명이라면 이렇게 해요. 사각 말은 곧게 한두 칸 가서 벽을 세워요.', html: s1.html },
    { caption: '원형 말은 한 칸, 또는 한 칸 간 뒤 꺾어 한 칸 더 갑니다.', html: s2.html },
    { caption: '벽 철거권(3인전에 한 번)으로 막은 벽 하나를 지우고 지나갑니다.', html: s3.html },
    { caption: '혼자 갇힌 노랑은 차례를 쉽니다. 빨강과 파랑이 갈라지면 끝납니다.', html: s4.html },
    { caption: `내 말이 있는 땅의 칸 수가 점수입니다(빨강 ${score('r')}, 파랑 ${score('b')}, 노랑 ${score('y')}칸).`, html: boardHtml(s4.v, { me: null }) },
  ], { sec: 3.4 });
}
