// 벽바둑 II (매뉴얼 05, 시즌 3 방식: 사각 말과 원형 말) 규칙.
// 판, 벽, 땅 세기, 끝나는 때, 순위는 벽바둑(매뉴얼 16)과 같아서 wall-baduk.logic.js의 것을 그대로 쓴다. 다른 것은 말의 종류와 가는 길이다.
// 사각 말은 한 방향으로 곧게 한 칸이나 두 칸, 원형 말은 한 칸 또는 한 칸 간 뒤 왼쪽이나 오른쪽으로 꺾어 한 칸 더 간다.
// 3인전은 사각·원형 하나씩, 재대결은 원형 둘(고정 칸)에 사각 둘씩이다.

import { rngOf } from '../core/rng.js';
import {
  N, DIRS, DIR_NAMES, cellName, cellOf, neighbor, edgeOf, regions, separated, enclosed, scoreOf, ranking, canMove,
  tryMove as tryPath, legalMoves as allPaths,
} from './wall-baduk.logic.js';

export { N, DIRS, DIR_NAMES, cellName, cellOf, neighbor, edgeOf, regions, separated, enclosed, scoreOf, canMove };

export const meta = {
  id: 'wall-baduk-2', name: '벽바둑 II', kind: 'prison', source: '매뉴얼 05',
  minPlayers: 2, maxPlayers: 3, parity: 'any', needsOrder: false,
  summary: '사각 말과 원형 말을 옮길 때마다 벽을 하나씩 세워 판을 나눕니다. 끝났을 때 내 말이 있는 땅이 가장 넓은 사람이 이깁니다.',
  rules: [
    '먼저 번갈아 빈칸에 말을 놓습니다.',
    '사각 말은 곧게 한 칸이나 두 칸 갑니다. 원형 말은 한 칸, 또는 한 칸 간 뒤 꺾어서 한 칸 더 갑니다.',
    '내 차례에 말 하나를 옮기고, 그 말이 선 칸의 한 변에 벽을 세웁니다. 제자리에서 벽만 세워도 됩니다.',
    '말과 벽은 지나갈 수 없습니다. 3인전에서는 한 번만, 벽 하나를 지우고 지나갈 수 있습니다.',
    '서로 다른 사람의 말이 더는 만날 수 없게 되면 끝납니다. 내 말이 있는 땅의 칸 수가 점수입니다.',
    '3명이면 1위는 살아남고, 남은 두 사람이 한 번 더 겨뤄 진 사람이 탈락합니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '7×7 판에 추첨한 순서 1·2·3·3·2·1로 사각 말과 원형 말을 하나씩 놓습니다(무엇을 먼저 놓을지 고릅니다).',
    '사각 말은 한 방향으로 곧게 한 칸이나 두 칸 갑니다. 원형 말은 한 칸, 또는 한 칸 간 뒤 왼쪽이나 오른쪽으로 꺾어 한 칸 더 갑니다.',
    '내 차례(90초)에 말 하나를 옮기고(제자리도 됨) 그 칸의 비어 있는 안쪽 변에 벽을 세웁니다. 말과 벽은 못 지나갑니다.',
    '벽 철거권은 3인전에서 한 사람에 한 번입니다. 가는 길을 막은 벽 하나를 지우고 지나갑니다.',
    '벽이 없는 길로 서로 다른 사람의 말이 더는 닿을 수 없으면 바로 끝납니다. 먼저 혼자 갇힌 사람은 그때부터 차례를 쉽니다.',
    '내 말이 있는 땅의 칸 수를 더한 것이 점수입니다. 같으면 큰 땅부터 비교하고, 끝까지 같으면 미리 뽑은 추첨으로 가립니다.',
    '3인전 1위는 살아남고 피스 1개를 받습니다. 남은 둘은 원형 둘(고정 칸)과 사각 둘씩으로 다시 겨뤄 이긴 쪽이 피스 1개, 진 쪽이 탈락입니다.',
    '90초를 넘기면 정해진 순서의 첫 수가 대신 놓입니다. 2명이면 재대결만 합니다.',
  ],
};

// turnMs: 한 수 90초. placeMs: 말을 놓는 시간(매뉴얼에 없어 한 수와 같게 둔 값). showMs: 3인전 결과를 보여 주고 재대결로 넘어가는 시간.
// pieces: 3인전 1위와 재대결 승자가 받는 피스(매뉴얼 1개씩).
const DEFAULTS = { turnMs: 90000, placeMs: 90000, showMs: 15000, pieces: 1 };
export const KINDS = ['sq', 'ci'];
export const KIND_NAME = { sq: '사각', ci: '원형' };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
const cellOrder = (i) => (i % N) * N + Math.floor(i / N);            // 칸 이름 순서: A1, A2, …, A7, B1, …

/** 말의 종류에 맞는 길인지. 사각: 곧게 한두 칸. 원형: 한 칸, 또는 한 칸 뒤 90도 꺾어 한 칸. 둘 다 제자리(빈 길)는 된다(26-마를 따름). */
export function shapeError(kind, path) {
  if (!Array.isArray(path) || path.length < 2) return null;
  if (kind === 'sq' && path[1] !== path[0]) return '사각 말은 한 방향으로 곧게만 갑니다';
  if (kind === 'ci' && (path[0] + path[1]) % 2 === 0) return '원형 말은 한 칸 간 뒤 왼쪽이나 오른쪽으로만 꺾어 갑니다';
  return null;
}

/** 말 p를 path대로 옮기고 wall 방향에 벽을 세울 수 있는지. 말의 종류를 먼저 보고 나머지(벽, 말, 철거권)는 벽바둑과 같다. */
export function tryMove(b, p, path, wall, opt = {}) {
  const piece = b.pieces[p];
  if (!piece) return fail('없는 말입니다');
  const error = shapeError(piece.k, path);
  if (error) return fail(error);
  return tryPath(b, p, path, wall, opt);
}

/** pid가 둘 수 있는 모든 수. 순서는 벽바둑과 같다(도착칸, 출발칸, 벽 방향, 철거권을 쓰는 수는 맨 뒤). */
export const legalMoves = (b, pid, opt = {}) => allPaths(b, pid, opt).filter((m) => !shapeError(b.pieces[m.p].k, m.path));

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
    last: null, skipped: [],
    r1: null, final: null,
  });
  openStage(st, st.three ? 1 : 2, order.slice(), now);
  return st;
}

/** 판을 비우고 한 판을 연다. 1: 세 명이 사각·원형 하나씩(철거권 하나씩). 2: 두 명이 원형 둘(B2·F6과 F2·B6 고정)과 사각 둘씩(철거권 없음). */
function openStage(st, stage, players, now) {
  const [a, b, c] = players;
  Object.assign(st, {
    stage, players, per: stage === 1 ? 2 : 4,
    walls: Array(84).fill(null),
    pieces: stage === 1 ? [] : [{ o: a, c: cellOf('B2'), k: 'ci' }, { o: a, c: cellOf('F6'), k: 'ci' }, { o: b, c: cellOf('F2'), k: 'ci' }, { o: b, c: cellOf('B6'), k: 'ci' }],
    seq: stage === 1 ? [a, b, c, c, b, a] : [a, b, b, a],            // 놓는 순서: 1·2·3·3·2·1, 재대결은 선·후·후·선
    tickets: Object.fromEntries(st.order.map((id) => [id, stage === 1])),
    placeNo: 0, turnNo: 0, phase: 'place', last: null, skipped: [],
  });
  st.cur = st.seq[0];
  st.deadline = now + st.cfg.placeMs;
}

/** pid가 아직 놓을 수 있는 말의 종류. 3인전은 사각·원형 하나씩, 재대결은 사각만. */
export function kindsLeft(st, pid) {
  if (st.stage === 2) return ['sq'];
  const have = st.pieces.filter((p) => p.o === pid).map((p) => p.k);
  return KINDS.filter((k) => !have.includes(k));
}

const hasTicket = (st, pid) => st.stage === 1 && !!st.tickets[pid];

/** 다음 차례를 연다. 혼자 갇힌 사람은 쉰다(벽바둑과 같다). */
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
  finishStage(st, 'stuck', now);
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

function doPlace(st, pid, c, k, now, auto = false) {
  st.pieces.push({ o: pid, c, k });
  st.last = { by: pid, place: c, k, auto };
  st.placeNo++;
  if (st.placeNo < st.seq.length) { st.cur = st.seq[st.placeNo]; st.deadline = now + st.cfg.placeMs; return; }
  st.cur = null;
  nextTurn(st, st.players[st.players.length - 1], now);              // 첫 수는 순서 1번(재대결은 선)
}

function doMove(st, pid, p, wall, r, now, auto = false) {
  if (r.broke !== null) { st.walls[r.broke] = null; st.tickets[pid] = false; }
  st.pieces[p].c = r.to;
  st.walls[r.edge] = pid;
  st.last = { by: pid, p, k: st.pieces[p].k, cells: r.cells, wall, edge: r.edge, broke: r.broke, auto };
  if (separated(st)) finishStage(st, 'split', now); else nextTurn(st, pid, now);
}

/** 시간 초과로 대신 놓는 칸과 말: 칸 이름 순서(A1, A2, …)의 첫 빈칸에, 남은 종류 가운데 사각부터. */
function autoPlace(st, now) {
  const free = Array.from({ length: N * N }, (_, i) => i).filter((i) => !st.pieces.some((p) => p.c === i)).sort((x, y) => cellOrder(x) - cellOrder(y));
  doPlace(st, st.cur, free[0], kindsLeft(st, st.cur)[0], now, true);
}

/** 시간 초과로 대신 두는 수: 도착칸, 출발칸, 벽 방향(위·오른쪽·아래·왼쪽) 순의 첫 수(같으면 걸음이 적은 수). 철거권은 다른 수가 없을 때만 쓴다. */
function autoMove(st, now) {
  const pid = st.cur;
  const m = legalMoves(st, pid, { ticket: hasTicket(st, pid) })[0];
  doMove(st, pid, m.p, m.wall, tryMove(st, m.p, m.path, m.wall, { ticket: hasTicket(st, pid), brk: m.brk }), now, true);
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
    if (!kindsLeft(st, pid).includes(a.kind)) return fail(st.stage === 2 ? '재대결에서는 사각 말만 놓습니다' : `${KIND_NAME[a.kind] || '그'} 말은 이미 놓았습니다`);
    doPlace(st, pid, a.c, a.kind, now);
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
    doMove(st, pid, a.p, a.wall, r, now);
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
      kinds: st.phase === 'place' ? kindsLeft(st, id) : [],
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
  const piece = (id, note) => ({ ids: [id], amount: st.cfg.pieces, unit: '피스', note });
  const duelReward = st.cfg.pieces > 0 ? [piece(win.id, `매뉴얼 기준(${st.three ? '재대결' : '대결'} 승리)`)] : [];
  if (!st.three) {
    return { rankings: duel.map((r, i) => ({ ...r, rank: i + 1 })), unranked: [], eliminated: [lose.id], rewards: duelReward, note: notes.join(' ') };
  }
  const top = st.r1.rows[0];
  const r1tie = st.r1.rows.find((r) => r.tie);
  if (r1tie) notes.unshift(`3인전: ${TIE[r1tie.tie]}.`);
  return {
    rankings: [{ ids: [top.id], name: st.names[top.id], rank: 1, label: `3인전 1위 · ${top.total}칸` }, ...duel.map((r, i) => ({ ...r, rank: i + 2 }))],
    unranked: [], eliminated: [lose.id],
    rewards: st.cfg.pieces > 0 ? [piece(top.id, '매뉴얼 기준(3인전 1위)'), ...duelReward] : [],
    note: notes.join(' '),
  };
}
