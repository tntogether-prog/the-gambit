// 벽바둑 (매뉴얼 16, 시즌 2 방식: 모든 말이 같은 종류) 규칙.
// 7×7 판에서 말을 두 걸음까지 옮긴 뒤(제자리에 둬도 된다) 그 말 옆에 벽을 하나 세운다. 서로 다른 사람의 말이 더는 닿을 수 없게 되면 끝나고,
// 내 말이 있는 땅의 넓이로 겨룬다. 3명이면 먼저 두 말씩으로 겨뤄 1위가 빠지고, 남은 둘이 네 말씩으로 한 번 더 겨룬다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'wall-baduk', name: '벽바둑', kind: 'prison', source: '매뉴얼 16',
  minPlayers: 2, maxPlayers: 3, parity: 'any', needsOrder: false,
  summary: '말을 옮길 때마다 벽을 하나씩 세워 판을 나눕니다. 끝났을 때 내 말이 있는 땅이 가장 넓은 사람이 이깁니다.',
  rules: [
    '먼저 번갈아 빈칸에 말을 놓습니다.',
    '내 차례에 말 하나를 상하좌우로 두 걸음까지 옮기고, 그 말이 선 칸의 한 변에 벽을 세웁니다. 제자리에서 벽만 세워도 됩니다.',
    '말과 벽은 지나갈 수 없습니다. 3인전에서는 한 번만, 벽 하나를 지우고 지나갈 수 있습니다.',
    '서로 다른 사람의 말이 더는 만날 수 없게 되면 끝납니다. 내 말이 있는 땅의 칸 수가 점수입니다.',
    '3명이면 1위는 살아남고, 남은 두 사람이 한 번 더 겨뤄 진 사람이 탈락합니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '7×7 판에 추첨한 순서 1·2·3·3·2·1로 말을 두 개씩 놓고 시작합니다. 판과 순서는 모두에게 보입니다.',
    '내 차례(90초)에 말 하나를 상하좌우로 한 걸음이나 두 걸음 옮깁니다. 꺾어도 되고, 옮기지 않고 제자리에 둬도 됩니다.',
    '다른 말(내 말도)과 벽은 지나갈 수 없습니다. 옮긴 뒤에는(제자리여도) 그 말이 선 칸의 비어 있는 안쪽 변 하나에 벽을 세웁니다.',
    '벽 철거권은 3인전에서 한 사람에 한 번입니다. 가는 길을 막은 벽 하나를 지우고 지나갑니다.',
    '벽이 없는 길로 서로 다른 사람의 말이 더는 닿을 수 없으면 바로 끝납니다. 먼저 혼자 갇힌 사람은 그때부터 차례를 쉽니다.',
    '내 말이 있는 땅의 칸 수를 모두 더한 것이 점수입니다. 한 땅에 내 말이 둘이어도 한 번만 세고, 말이 없는 땅은 버립니다.',
    '점수가 같으면 가장 큰 땅이 넓은 쪽이 앞섭니다. 그것도 같으면 다음으로 큰 땅을 차례로 비교하고, 끝까지 같으면 미리 뽑아 둔 추첨으로 가립니다.',
    '3인전 1위는 살아남고 피스 1개를 받습니다. 남은 두 사람은 판을 비우고 네 말씩(철거권 없음)으로 한 번 더 겨뤄, 진 사람이 탈락합니다.',
    '90초를 넘기면 정해진 순서의 첫 수가 대신 놓입니다. 2명이면 네 말씩의 대결만 합니다.',
  ],
};

// turnMs: 한 수 90초. placeMs: 말을 놓는 시간(매뉴얼에 없어 한 수와 같게 둔 값). showMs: 3인전 결과를 보여 주고 재대결로 넘어가는 시간.
const DEFAULTS = { turnMs: 90000, placeMs: 90000, showMs: 15000, pieces: 1 };
export const N = 7;
export const DIRS = [[-1, 0], [0, 1], [1, 0], [0, -1]];              // 위(북), 오른쪽(동), 아래(남), 왼쪽(서). 1행이 화면 위쪽이다
export const DIR_NAMES = ['위', '오른쪽', '아래', '왼쪽'];
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export const cellName = (i) => 'ABCDEFG'[i % N] + (Math.floor(i / N) + 1);
export const cellOf = (name) => (Number(name[1]) - 1) * N + 'ABCDEFG'.indexOf(name[0]);
/** 칸 i에서 d 방향 이웃 칸. 판 밖이면 -1. */
export function neighbor(i, d) {
  const r = Math.floor(i / N) + DIRS[d][0], c = (i % N) + DIRS[d][1];
  return r < 0 || r >= N || c < 0 || c >= N ? -1 : r * N + c;
}
/** 칸 i의 d 방향 변 번호(0~83). 바깥 변이면 -1. 세로 변 42개(0~41) 다음에 가로 변 42개(42~83). */
export function edgeOf(i, d) {
  const r = Math.floor(i / N), c = i % N;
  if (d === 1) return c < N - 1 ? r * (N - 1) + c : -1;
  if (d === 3) return c > 0 ? r * (N - 1) + c - 1 : -1;
  if (d === 2) return r < N - 1 ? 42 + r * N + c : -1;
  return r > 0 ? 42 + (r - 1) * N + c : -1;
}
const cellOrder = (i) => (i % N) * N + Math.floor(i / N);            // 칸 이름 순서: A1, A2, …, A7, B1, …

/** 벽으로 나뉜 땅들. 말은 길을 막지 않는다. [{ cells: [칸…], owners: [말 주인…] }] */
export function regions(b) {
  const seen = Array(N * N).fill(-1);
  const out = [];
  for (let s = 0; s < N * N; s++) {
    if (seen[s] >= 0) continue;
    const cells = [s];
    seen[s] = out.length;
    for (let k = 0; k < cells.length; k++) {
      for (let d = 0; d < 4; d++) {
        const e = edgeOf(cells[k], d);
        if (e < 0 || b.walls[e] !== null) continue;
        const nx = neighbor(cells[k], d);
        if (seen[nx] < 0) { seen[nx] = out.length; cells.push(nx); }
      }
    }
    out.push({ cells, owners: [] });
  }
  for (const p of b.pieces) { const g = out[seen[p.c]]; if (!g.owners.includes(p.o)) g.owners.push(p.o); }
  return out;
}

/** 서로 다른 사람의 말이 더는 닿을 수 없는가. */
export const separated = (b) => regions(b).every((g) => g.owners.length <= 1);
/** pid의 말이 모두 자기 말만 있는 땅에 있는가(혼자 갇힘). */
export function enclosed(b, pid) {
  const mine = regions(b).filter((g) => g.owners.includes(pid));
  return mine.length > 0 && mine.every((g) => g.owners.length === 1);
}
/** 점수: 내 말만 있는 땅들의 넓이. areas는 큰 것부터. 남의 말과 함께 있는 땅은 세지 않는다. */
export function scoreOf(b, pid) {
  const areas = regions(b).filter((g) => g.owners.length === 1 && g.owners[0] === pid).map((g) => g.cells.length).sort((x, y) => y - x);
  return { total: areas.reduce((s, n) => s + n, 0), areas };
}

/**
 * 말 p를 path(방향 0~2개. 비어 있으면 제자리)대로 옮기고 도착한 칸의 wall 방향 변에 벽을 세울 수 있는지 본다.
 * 제자리에서 벽만 세우는 수는 12월 6일에 사용자가 허용했다(QUESTIONS 26-마. 매뉴얼은 최소 한 걸음).
 * ticket: 철거권이 남아 있다. brk: 이번에 철거권을 쓴다(길을 막은 벽 하나를 지우고 지나간다).
 */
export function tryMove(b, p, path, wall, { ticket = false, brk = false } = {}) {
  const piece = b.pieces[p];
  if (!piece) return fail('없는 말입니다');
  if (!Array.isArray(path) || path.length > 2 || path.some((d) => !DIRS[d])) return fail('두 걸음까지만 갈 수 있습니다');
  if (brk && !ticket) return fail('벽 철거권이 없습니다');
  let pos = piece.c, broke = null;
  const cells = [pos];
  for (const d of path) {
    const e = edgeOf(pos, d);
    if (e < 0) return fail('판 밖으로는 갈 수 없습니다');
    if (b.walls[e] !== null && e !== broke) {
      if (!brk) return fail(ticket ? '벽을 지나가려면 벽 철거권을 써야 합니다' : '벽은 지나갈 수 없습니다');
      if (broke !== null) return fail('철거권으로는 벽 하나만 지울 수 있습니다');
      broke = e;
    }
    pos = neighbor(pos, d);
    if (b.pieces.some((q, k) => k !== p && q.c === pos)) return fail('다른 말이 있는 칸으로는 갈 수 없습니다');
    cells.push(pos);
  }
  if (brk && broke === null) return fail('철거권은 가는 길을 막은 벽에만 쓸 수 있습니다');
  if (!DIRS[wall]) return fail('벽을 세울 변을 골라 주세요');
  const edge = edgeOf(pos, wall);
  if (edge < 0) return fail('바깥 변에는 벽을 세울 수 없습니다');
  if (b.walls[edge] !== null && edge !== broke) return fail('이미 벽이 있는 변입니다');
  return { ok: true, to: pos, cells, edge, broke };
}

/** pid가 둘 수 있는 모든 (말, 경로, 벽) 조합. 도착칸, 출발칸, 벽 방향(위·오른쪽·아래·왼쪽) 순으로 늘어놓고, 철거권을 쓰는 수는 맨 뒤에 둔다. */
export function legalMoves(b, pid, { ticket = false } = {}) {
  const out = [];
  const paths = [[]];                                                 // 제자리에서 벽만 세우는 수
  for (let a = 0; a < 4; a++) { paths.push([a]); for (let c = 0; c < 4; c++) paths.push([a, c]); }
  b.pieces.forEach((piece, p) => {
    if (piece.o !== pid) return;
    for (const brk of ticket ? [false, true] : [false]) {
      for (const path of paths) {
        for (let wall = 0; wall < 4; wall++) {
          const r = tryMove(b, p, path, wall, { ticket, brk });
          if (r.ok) out.push({ p, path, wall, brk, from: piece.c, to: r.to, edge: r.edge, broke: r.broke });
        }
      }
    }
  });
  out.sort((x, y) => (x.brk - y.brk) || cellOrder(x.to) - cellOrder(y.to) || cellOrder(x.from) - cellOrder(y.from) || x.wall - y.wall || x.path.length - y.path.length);
  return out;
}

/**
 * 둘 수 있는 수가 하나라도 있는가. 말이 선 칸에 벽이 없는 안쪽 변이 하나라도 있으면 제자리에서 거기에 벽을 세울 수 있다.
 * 사방이 막힌 말은 철거권이 있고 벽 너머 칸이 비어 있을 때만 둘 수 있다(지나온 변에 다시 벽을 세운다).
 */
export function canMove(b, pid, { ticket = false } = {}) {
  return b.pieces.some((piece, p) => piece.o === pid && [0, 1, 2, 3].some((d) => {
    const e = edgeOf(piece.c, d);
    if (e < 0) return false;
    if (b.walls[e] === null) return true;
    const nx = neighbor(piece.c, d);
    return ticket && !b.pieces.some((q, k) => k !== p && q.c === nx);
  }));
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const rng = rngOf(st);
  const order = rng.shuffle(players.map((p) => p.id));               // 추첨한 순서. 말과 벽의 색도 이 순서로 정한다
  const lot = rng.shuffle(order.slice());                             // 넓이를 끝까지 비교해도 같을 때 쓰는 사전 추첨(앞이 위)
  Object.assign(st, {
    cfg: { turnMs: cfg.turnMs, placeMs: cfg.placeMs, showMs: cfg.showMs, pieces: cfg.pieces },
    names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    order, lot, three: order.length === 3,
    stage: 0, players: [], per: 0, seq: [], placeNo: 0, turnNo: 0,
    phase: 'place', cur: null, deadline: null,
    pieces: [], walls: [], tickets: {},
    last: null,                                                       // 방금 둔 수: { by, p, cells, wall, edge, broke, auto }
    skipped: [],                                                      // 방금 차례가 넘어가며 건너뛴 사람: [{ id, why: 'rest' | 'pass' }]
    r1: null, final: null,                                            // 3인전 결과, 마지막 대결 결과: { rows, why }
  });
  if (st.three) openStage(st, 1, order.slice(), now);
  else openStage(st, 2, order.slice(), now);
  return st;
}

/** 판을 비우고 한 판을 연다. 1: 세 명이 두 말씩(철거권 하나씩). 2: 두 명이 네 말씩(B2·F6과 F2·B6은 고정, 철거권 없음). */
function openStage(st, stage, players, now) {
  const [a, b, c] = players;
  Object.assign(st, {
    stage, players, per: stage === 1 ? 2 : 4,
    walls: Array(84).fill(null),
    pieces: stage === 1 ? [] : [{ o: a, c: cellOf('B2') }, { o: a, c: cellOf('F6') }, { o: b, c: cellOf('F2') }, { o: b, c: cellOf('B6') }],
    seq: stage === 1 ? [a, b, c, c, b, a] : [a, b, b, a],            // 놓는 순서: 1·2·3·3·2·1, 재대결은 선·후·후·선
    tickets: Object.fromEntries(st.order.map((id) => [id, stage === 1])),
    placeNo: 0, turnNo: 0, phase: 'place', last: null, skipped: [],
  });
  st.cur = st.seq[0];
  st.deadline = now + st.cfg.placeMs;
}

const hasTicket = (st, pid) => st.stage === 1 && !!st.tickets[pid];

/**
 * 다음 차례를 연다. 혼자 갇힌 사람은 쉰다.
 * 제자리에서 벽을 세울 수 있게 된 뒤로는 남과 같은 땅에 있는 말에 열린 변이 늘 하나는 있어서, 둘 수 없어 넘어가는 일(pass)과
 * 전원 연속 패스(stuck)는 생기지 않는다. 그래도 그 처리는 그대로 남겨 둔다.
 */
function nextTurn(st, after, now) {
  const n = st.players.length;
  const at = st.players.indexOf(after);
  st.skipped = [];
  for (let k = 1; k <= n; k++) {
    const pid = st.players[(at + k) % n];
    if (enclosed(st, pid)) { st.skipped.push({ id: pid, why: 'rest' }); continue; }
    if (!canMove(st, pid, { ticket: hasTicket(st, pid) })) { st.skipped.push({ id: pid, why: 'pass' }); continue; }
    Object.assign(st, { phase: 'move', cur: pid, turnNo: st.turnNo + 1, deadline: now + st.cfg.turnMs });
    return;
  }
  finishStage(st, 'stuck', now);                                      // 전원 연속 패스: 갈라진 혼자만의 땅만 센다
}

/** 순위: 넓이 합, 가장 큰 땅부터 차례로 비교, 사전 추첨 순. tie는 무엇으로 갈렸는지(null, 'area', 'lot'). */
export function ranking(st, ids) {
  const rows = ids.map((id) => ({ id, ...scoreOf(st, id) }));
  const cmpAreas = (x, y) => { for (let k = 0; k < Math.max(x.areas.length, y.areas.length); k++) { const d = (y.areas[k] || 0) - (x.areas[k] || 0); if (d) return d; } return 0; };
  rows.sort((x, y) => y.total - x.total || cmpAreas(x, y) || st.lot.indexOf(x.id) - st.lot.indexOf(y.id));
  rows.forEach((r, i) => {
    r.rank = i + 1;
    const up = rows[i - 1];
    r.tie = !up || up.total !== r.total ? null : cmpAreas(up, r) ? 'area' : 'lot';
  });
  return rows;
}

function finishStage(st, why, now) {
  const rows = ranking(st, st.players);
  st.cur = null;
  if (st.stage === 1) {
    st.r1 = { rows, why };
    Object.assign(st, { phase: 'between', deadline: now + st.cfg.showMs });
  } else {
    st.final = { rows, why };
    Object.assign(st, { phase: 'over', deadline: null });
  }
}

function doPlace(st, pid, c, now, auto = false) {
  st.pieces.push({ o: pid, c });
  st.last = { by: pid, place: c, auto };
  st.placeNo++;
  if (st.placeNo < st.seq.length) { st.cur = st.seq[st.placeNo]; st.deadline = now + st.cfg.placeMs; return; }
  st.cur = null;
  nextTurn(st, st.players[st.players.length - 1], now);              // 첫 수는 순서 1번(재대결은 선)
}

function doMove(st, pid, m, r, now, auto = false) {
  if (r.broke !== null) { st.walls[r.broke] = null; st.tickets[pid] = false; }
  st.pieces[m.p].c = r.to;
  st.walls[r.edge] = pid;
  st.last = { by: pid, p: m.p, cells: r.cells, wall: m.wall, edge: r.edge, broke: r.broke, auto };
  if (separated(st)) finishStage(st, 'split', now); else nextTurn(st, pid, now);
}

/** 시간 초과로 대신 놓는 칸: 칸 이름 순서(A1, A2, …)의 첫 빈칸. */
function autoPlace(st, now) {
  const free = Array.from({ length: N * N }, (_, i) => i).filter((i) => !st.pieces.some((p) => p.c === i)).sort((x, y) => cellOrder(x) - cellOrder(y));
  doPlace(st, st.cur, free[0], now, true);
}

/** 시간 초과로 대신 두는 수: 도착칸, 출발칸, 벽 방향(위·오른쪽·아래·왼쪽) 순의 첫 수(같으면 걸음이 적은 수). 철거권은 다른 수가 없을 때만 쓴다. */
function autoMove(st, now) {
  const pid = st.cur;
  const m = legalMoves(st, pid, { ticket: hasTicket(st, pid) })[0];
  doMove(st, pid, m, tryMove(st, m.p, m.path, m.wall, { ticket: hasTicket(st, pid), brk: m.brk }), now, true);
}

function openDuel(st, now) {
  const [, second, third] = st.r1.rows.map((r) => r.id);             // 1위는 빠지고, 남은 둘 중 위가 선
  openStage(st, 2, [second, third], now);
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                              // 공용 화면의 "대신 진행": 시간 초과와 같은 처리를 지금 한다
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    if (st.phase === 'place') autoPlace(st, now);
    else if (st.phase === 'move') autoMove(st, now);
    else if (st.phase === 'between') openDuel(st, now);
    else return fail('대신 진행할 일이 없습니다');
    return ok();
  }
  if (!st.order.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (a.t === 'place') {
    if (st.phase !== 'place') return fail('지금은 말을 놓는 때가 아닙니다');
    if (a.s !== st.stage || a.k !== st.placeNo) return fail('지난 차례의 입력입니다');
    if (st.cur !== pid) return fail('내 차례가 아닙니다');
    if (now >= st.deadline) return fail('제한시간이 끝났습니다');
    if (!Number.isInteger(a.c) || a.c < 0 || a.c >= N * N) return fail('판 안의 칸을 골라 주세요');
    if (st.pieces.some((p) => p.c === a.c)) return fail('이미 말이 있는 칸입니다');
    doPlace(st, pid, a.c, now);
    return ok();
  }
  if (a.t === 'move') {
    if (st.phase !== 'move') return fail('지금은 말을 옮기는 때가 아닙니다');
    if (a.s !== st.stage || a.k !== st.turnNo) return fail('지난 차례의 입력입니다');
    if (st.cur !== pid) return fail('내 차례가 아닙니다');
    if (now >= st.deadline) return fail('제한시간이 끝났습니다');
    if (!Number.isInteger(a.p) || !st.pieces[a.p] || st.pieces[a.p].o !== pid) return fail('내 말을 골라 주세요');
    const r = tryMove(st, a.p, a.path, a.wall, { ticket: hasTicket(st, pid), brk: a.brk === true });
    if (!r.ok) return r;
    doMove(st, pid, { p: a.p, wall: a.wall }, r, now);
    return ok();
  }
  return fail('알 수 없는 입력입니다');
}

export function timers(st) {
  if (st.phase === 'place') return [{ id: `p${st.stage}:${st.placeNo}`, at: st.deadline }];
  if (st.phase === 'move') return [{ id: `m${st.stage}:${st.turnNo}`, at: st.deadline }];
  if (st.phase === 'between') return [{ id: 'b', at: st.deadline }];
  return [];
}

export function onTimer(st, id, ctx) {
  const now = ctx.now;
  if (st.phase === 'place' && id === `p${st.stage}:${st.placeNo}`) autoPlace(st, now);
  else if (st.phase === 'move' && id === `m${st.stage}:${st.turnNo}`) autoMove(st, now);
  else if (st.phase === 'between' && id === 'b') openDuel(st, now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  return {
    phase: st.phase, stage: st.stage, three: st.three, per: st.per,
    order: st.order, names: st.names,
    players: st.players.map((id) => ({
      id, name: st.names[id], color: st.order.indexOf(id), ticket: hasTicket(st, id),
      left: st.seq.slice(st.placeNo).filter((x) => x === id).length,     // 아직 놓지 않은 말 수
      rest: st.phase === 'move' && enclosed(st, id), ...scoreOf(st, id),
    })),
    seq: st.seq, placeNo: st.placeNo, turnNo: st.turnNo, cur: st.cur, deadline: st.deadline,
    pieces: st.pieces, walls: st.walls, last: st.last, skipped: st.skipped,
    r1: st.r1, final: st.final,
  };
}

export function playerView(st, pid) {
  return { playing: st.players.includes(pid), ticket: hasTicket(st, pid) };
}

export const isOver = (st) => st.phase === 'over';

const TIE = { area: '넓이 합이 같아 큰 땅부터 비교함', lot: '땅 크기가 모두 같아 미리 뽑아 둔 추첨으로 가림' };

export function getResult(st) {
  const [win, lose] = st.final.rows;
  const duel = [
    { ids: [win.id], name: st.names[win.id], label: `${st.three ? '재대결 ' : ''}승리 · ${win.total}칸 대 ${lose.total}칸` },
    { ids: [lose.id], name: st.names[lose.id], label: `${st.three ? '재대결 ' : ''}패배 · ${lose.total}칸` },
  ];
  const notes = [];
  if (st.final.why === 'stuck') notes.push('아무도 둘 수 없게 되어, 혼자만의 땅으로 갈라진 곳만 세었습니다.');
  if (lose.tie) notes.push(`${st.three ? '재대결: ' : ''}${TIE[lose.tie]}.`);
  if (!st.three) {
    return { rankings: duel.map((r, i) => ({ ...r, rank: i + 1 })), unranked: [], eliminated: [lose.id], rewards: [], note: notes.join(' ') };
  }
  const top = st.r1.rows[0];
  const r1tie = st.r1.rows.find((r) => r.tie);
  if (r1tie) notes.unshift(`3인전: ${TIE[r1tie.tie]}.`);
  return {
    rankings: [{ ids: [top.id], name: st.names[top.id], rank: 1, label: `3인전 1위 · ${top.total}칸` }, ...duel.map((r, i) => ({ ...r, rank: i + 2 }))],
    unranked: [], eliminated: [lose.id],
    rewards: st.cfg.pieces > 0 ? [{ ids: [top.id], amount: st.cfg.pieces, unit: '피스', note: '매뉴얼 기준(3인전 1위)' }] : [],
    note: notes.join(' '),
  };
}
