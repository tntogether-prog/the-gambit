// 카드 장기 (매뉴얼 11) 규칙.
// 5×6 판에 큰 말 하나와 작은 말 셋씩. 말의 움직임은 말의 종류가 아니라 각자 미리 몰래 순서를 정해 둔 동물 카드 다섯 장이 정한다.
// 상대 큰 말을 잡거나 내 큰 말이 상대 큰 말의 출발 칸에 들어가면 그 판을 이기고, 두 판을 먼저 이기면 승리한다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'card-janggi', name: '카드 장기', kind: 'duel', source: '매뉴얼 11',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '카드에 그려진 대로만 말을 옮깁니다. 상대 큰 말을 잡거나 내 큰 말이 그 출발 칸에 들어가면 한 판을 이깁니다.',
  rules: [
    '먼저 동물 카드 다섯 장을 쓸 순서대로 몰래 늘어놓습니다.',
    '두 사람의 다음 카드가 함께 열리면, 선부터 자기 카드의 움직임대로 말 하나를 옮깁니다.',
    '도착한 칸에 상대 말이 있으면 잡습니다.',
    '카드를 다 쓰면 다섯 장의 순서를 다시 정합니다.',
    '두 판을 먼저 이기면 승리입니다. 한 수 90초를 넘기면 상대가 내 수를 대신 고릅니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '5×6 판(가로 A~E, 세로 1~6). 아래편은 큰 말 C1과 작은 말 B1·C2·D1, 위편은 큰 말 C6과 작은 말 B6·C5·D6에서 시작합니다.',
    '각자 쥐·말·원숭이·코끼리·기린 카드 다섯 장의 순서를 몰래 정합니다(3분). 그 판의 첫 순서만 후공은 한 장을 빼고 네 장입니다.',
    '두 사람이 다음 카드를 함께 열고 선부터 한 수씩 둡니다. 카드대로 내 말 하나를 옮기고, 도착 칸의 상대 말을 잡습니다. 내 말이 있는 칸에는 못 갑니다.',
    '카드를 다 쓴 사람은 다음 카드를 열기 전에 3분 안에 다섯 장의 순서를 다시 짭니다.',
    '한 수는 90초입니다. 넘기면 상대가 내 지금 카드로 내 수를 골라 줍니다(상대도 넘기면 앱이 좌표 순서로 첫 수).',
    '상대 큰 말을 잡거나 내 큰 말이 상대 큰 말의 출발 칸에 들어가면 한 판 승리. 선을 바꿔 가며 두 판을 먼저 이기면 승리입니다.',
    '한 판이 100수가 되면 말이 많은 쪽, 같으면 큰 말이 목표에 가까운 쪽, 또 같으면 추첨.',
  ],
};

// moveMs: 한 수(매뉴얼 90초), assistMs: 시간을 넘긴 사람 대신 상대가 고르는 시간(90초, 카-다), arrangeMs: 순서 짜기(매뉴얼 3분).
// showMs: 판 결과를 보여 주고 다음 판을 시작하기까지의 시간(매뉴얼에 없어 정한 값). maxPly: 한 판의 수 한도. need: 이겨야 하는 판 수.
const DEFAULTS = { moveMs: 90000, assistMs: 90000, arrangeMs: 180000, showMs: 10000, maxPly: 100, need: 2 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export const W = 5, H = 6;
const COLS = 'ABCDE';
export const cellName = (i) => COLS[i % W] + (Math.floor(i / W) + 1);
export function cellOf(name) {
  const m = /^([A-E])([1-6])$/.exec(String(name));
  return m ? (Number(m[2]) - 1) * W + COLS.indexOf(m[1]) : -1;
}
const inside = (x, y) => x >= 0 && x < W && y >= 0 && y < H;

/** 카드: 이름과 움직임. 카드 순서를 정하지 못했을 때 쓰는 기본 순서도 이 순서다(카-라). */
export const CARDS = ['rat', 'horse', 'monkey', 'elephant', 'giraffe'];
export const CARD_NAME = { rat: '쥐', horse: '말', monkey: '원숭이', elephant: '코끼리', giraffe: '기린' };
const ORTHO = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const DIAG = [[1, 1], [-1, 1], [1, -1], [-1, -1]];
/** 카드마다 갈 수 있는 자리: [dx, dy, 막히는 칸(dx, dy) 또는 null]. 막히는 칸에 말이 있으면 못 간다(코끼리의 대각선 2칸). */
export const STEPS = {
  rat: ORTHO.map(([dx, dy]) => [dx, dy, null]),
  monkey: [...ORTHO, ...DIAG].map(([dx, dy]) => [dx, dy, null]),
  horse: [[1, 2], [-1, 2], [2, 1], [-2, 1], [1, -2], [-1, -2], [2, -1], [-2, -1]].map(([dx, dy]) => [dx, dy, null]),
  elephant: [...DIAG.map(([dx, dy]) => [dx, dy, null]), ...DIAG.map(([dx, dy]) => [2 * dx, 2 * dy, [dx, dy]])],
  giraffe: ORTHO.map(([dx, dy]) => [2 * dx, 2 * dy, null]),
};

/** 시작 판: 자리 0(아래편)과 1(위편). 큰 말의 출발 칸이 상대의 목표 칸이다. */
export const BIG_START = [cellOf('C1'), cellOf('C6')];
export function startBoard() {
  const b = Array(W * H).fill(null);
  b[cellOf('C1')] = { o: 0, big: true };
  for (const n of ['B1', 'C2', 'D1']) b[cellOf(n)] = { o: 0, big: false };
  b[cellOf('C6')] = { o: 1, big: true };
  for (const n of ['B6', 'C5', 'D6']) b[cellOf(n)] = { o: 1, big: false };
  return b;
}
/** side의 목표 칸: 상대 큰 말의 출발 칸. */
export const targetOf = (side) => BIG_START[1 - side];

/** from에 있는 말이 card로 갈 수 있는 칸들(칸 번호 오름차순). */
export function destsOf(board, from, card) {
  const p = board[from];
  if (!p || !STEPS[card]) return [];
  const x = from % W, y = Math.floor(from / W);
  const out = [];
  for (const [dx, dy, via] of STEPS[card]) {
    const nx = x + dx, ny = y + dy;
    if (!inside(nx, ny)) continue;
    if (via && board[(y + via[1]) * W + x + via[0]]) continue;          // 코끼리: 첫 대각선 칸에 말이 있으면 넘지 못한다
    const q = board[ny * W + nx];
    if (q && q.o === p.o) continue;                                    // 내 말 위로는 못 간다
    out.push(ny * W + nx);
  }
  return out.sort((a, b) => a - b);
}

/** side가 card로 둘 수 있는 수 모두: [from, to]. 좌표 순서(1행 A~E, 2행 …)로 말을 보고, 말마다 도착 칸도 같은 순서다. 첫 항목이 "좌표 순서로 첫 수"다. */
export function movesOf(board, side, card) {
  const out = [];
  for (let i = 0; i < W * H; i++) if (board[i] && board[i].o === side) for (const to of destsOf(board, i, card).sort((a, b) => a - b)) out.push([i, to]);   // 좌표 순서: 옮길 말도 갈 칸도 A1부터 가로로
  return out;
}

/** 순서 짜기를 하지 못했을 때 쓸 순서: 지난 순서에서 중복과 없는 카드를 빼고, 모자라면 기본 순서로 채워 size장. */
export function fillOrder(prev, size) {
  const seen = [];
  for (const c of prev || []) if (CARDS.includes(c) && !seen.includes(c)) seen.push(c);
  for (const c of CARDS) if (!seen.includes(c)) seen.push(c);
  return seen.slice(0, size);
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  Object.assign(st, {
    cfg: { moveMs: cfg.moveMs, assistMs: cfg.assistMs, arrangeMs: cfg.arrangeMs, showMs: cfg.showMs, maxPly: cfg.maxPly, need: cfg.need },
    pids: players.map((p) => p.id), names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    first: rngOf(st).int(2),                                          // 이 판의 선(첫 판은 추첨, 판마다 바뀜)
    gameNo: 0, score: [0, 0], seq: 0,
    phase: 'arrange', deadline: null,                                  // arrange(순서 짜기) → play(둘 차례) ⇄ assist(시간을 넘긴 사람 대신 상대가 고름) … / show(판 결과) / over
    board: [], round: 0, ply: 0, turn: 0,
    need: [], size: [5, 5], orders: [null, null],                     // 순서를 짤 사람, 짤 장수, 이번에 받은 순서
    deck: [[], []], cur: [null, null], used: [[], []], lastOrder: [null, null],
    last: null,                                                        // 방금 둔 수: { side, card, from, to, took, pass, by, ply }
    games: [],                                                         // 끝난 판: { no, first, winner, why, ply, pieces, dist }
    winner: null,
  });
  startGame(st, now);
  return st;
}

function startGame(st, now) {
  st.gameNo++;
  if (st.gameNo > 1) st.first = 1 - st.first;
  Object.assign(st, { board: startBoard(), round: 0, ply: 0, turn: st.first, deck: [[], []], cur: [null, null], used: [[], []], last: null });
  const size = [5, 5];
  size[1 - st.first] = 4;                                              // 그 판의 첫 순서만 후공은 네 장
  startArrange(st, now, [0, 1], size);
}

function startArrange(st, now, need, size) {
  st.seq++;
  Object.assign(st, { phase: 'arrange', need, size, orders: [null, null], deadline: now + st.cfg.arrangeMs });
}

/** 다음 카드를 함께 연다. 카드를 다 쓴 사람이 있으면 먼저 순서를 다시 짠다(카-나). */
function startRound(st, now) {
  const empty = [0, 1].filter((s) => !st.deck[s].length);
  if (empty.length) return startArrange(st, now, empty, [5, 5]);
  st.round++;
  for (const s of [0, 1]) st.cur[s] = st.deck[s].shift();
  st.turn = st.first;
  beginTurn(st, now);
}

/** 차례 시작. 지금 카드로 둘 수 있는 수가 없으면 움직이지 않고 카드만 쓴다. */
function beginTurn(st, now) {
  st.seq++;
  if (!movesOf(st.board, st.turn, st.cur[st.turn]).length) {
    st.last = { side: st.turn, card: st.cur[st.turn], from: null, to: null, took: null, pass: true, by: null, ply: st.ply + 1 };
    return afterTurn(st, now);
  }
  Object.assign(st, { phase: 'play', deadline: now + st.cfg.moveMs });
}

/** 수를 둔다. by: null(본인), 'assist'(상대가 골라 줌), 'app'(앱이 좌표 순서로 첫 수). */
function play(st, from, to, by, now) {
  const side = st.turn, card = st.cur[side];
  const p = st.board[from], q = st.board[to];
  st.board[to] = p;
  st.board[from] = null;
  st.last = { side, card, from, to, took: q ? { big: q.big } : null, pass: false, by, ply: st.ply + 1 };
  if (q && q.big) return endTurnWin(st, side, 'capture', now);
  if (p.big && to === targetOf(side)) return endTurnWin(st, side, 'enter', now);
  afterTurn(st, now);
}

function useCard(st, side) {
  st.used[side].push(st.cur[side]);
  st.cur[side] = null;
}

function endTurnWin(st, side, why, now) {
  useCard(st, side);
  st.ply++;
  endGame(st, side, why, now);
}

function afterTurn(st, now) {
  useCard(st, st.turn);
  st.ply++;
  if (st.ply >= st.cfg.maxPly) return endByCount(st, now);
  if (st.turn === st.first) { st.turn = 1 - st.first; return beginTurn(st, now); }
  startRound(st, now);
}

const piecesOf = (board, side) => board.filter((p) => p && p.o === side).length;
/** 큰 말에서 목표 칸까지의 가로+세로 거리. */
export function distOf(board, side) {
  const at = board.findIndex((p) => p && p.o === side && p.big);
  if (at < 0) return null;
  const t = targetOf(side);
  return Math.abs((at % W) - (t % W)) + Math.abs(Math.floor(at / W) - Math.floor(t / W));
}

/** 100수: 남은 말이 많은 쪽, 같으면 큰 말이 목표 칸에 가까운 쪽, 또 같으면 추첨. */
function endByCount(st, now) {
  const pc = [0, 1].map((s) => piecesOf(st.board, s));
  if (pc[0] !== pc[1]) return endGame(st, pc[0] > pc[1] ? 0 : 1, 'count', now);
  const d = [0, 1].map((s) => distOf(st.board, s));
  if (d[0] !== d[1]) return endGame(st, d[0] < d[1] ? 0 : 1, 'dist', now);
  endGame(st, rngOf(st).int(2), 'lot', now);
}

function endGame(st, winner, why, now) {
  st.games.push({ no: st.gameNo, first: st.first, winner, why, ply: st.ply, pieces: [0, 1].map((s) => piecesOf(st.board, s)), dist: [0, 1].map((s) => distOf(st.board, s)) });
  st.score[winner]++;
  st.seq++;
  if (st.score[winner] >= st.cfg.need) return Object.assign(st, { phase: 'over', winner, deadline: null });
  Object.assign(st, { phase: 'show', deadline: now + st.cfg.showMs });
}

/** 순서 짜기를 마친다(안 낸 사람은 지난 순서 그대로, 처음이면 기본 순서). */
function finishArrange(st, now) {
  for (const s of st.need) {
    const order = st.orders[s] || fillOrder(st.lastOrder[s], st.size[s]);
    st.deck[s] = order.slice();
    st.used[s] = [];
    st.lastOrder[s] = order.slice();
  }
  st.orders = [null, null];
  st.need = [];
  startRound(st, now);
}

/** 시간이 다 됐을 때(공용 화면의 "대신 진행"도 같다). */
function timeUp(st, now) {
  if (st.phase === 'arrange') return finishArrange(st, now);
  if (st.phase === 'play') { st.seq++; return Object.assign(st, { phase: 'assist', deadline: now + st.cfg.assistMs }); }
  if (st.phase === 'assist') { const [from, to] = movesOf(st.board, st.turn, st.cur[st.turn])[0]; return play(st, from, to, 'app', now); }
  if (st.phase === 'show') return startGame(st, now);
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');
    if (st.phase === 'over') return fail('게임이 끝났습니다');
    timeUp(st, now);
    return ok('시간 초과로 처리했습니다');
  }
  const side = st.pids.indexOf(pid);
  if (side < 0) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase === 'over') return fail('게임이 끝났습니다');
  if (a.s !== st.seq) return fail('지난 차례의 입력입니다');
  if (st.deadline !== null && now >= st.deadline) return fail('제한시간이 끝났습니다');
  if (a.t === 'order') {
    if (st.phase !== 'arrange' || !st.need.includes(side)) return fail('지금은 순서를 짤 때가 아닙니다');
    if (st.orders[side]) return fail('이미 순서를 잠갔습니다');
    const c = a.cards;
    if (!Array.isArray(c) || c.length !== st.size[side] || new Set(c).size !== c.length || !c.every((x) => CARDS.includes(x))) return fail(`서로 다른 카드 ${st.size[side]}장의 순서를 정해야 합니다`);
    st.orders[side] = c.slice();
    if (st.need.every((s) => st.orders[s])) finishArrange(st, now);
    return ok();
  }
  if (a.t === 'move') {
    const mover = st.turn;
    if (st.phase === 'play' && side !== mover) return fail('내 차례가 아닙니다');
    if (st.phase === 'assist' && side !== 1 - mover) return fail('시간을 넘긴 사람의 수는 상대가 골라 줍니다');
    if (st.phase !== 'play' && st.phase !== 'assist') return fail('지금은 둘 때가 아닙니다');
    const from = cellOf(a.from), to = cellOf(a.to);
    if (from < 0 || to < 0 || !st.board[from] || st.board[from].o !== mover) return fail(st.phase === 'assist' ? '상대의 말을 골라야 합니다' : '내 말을 골라야 합니다');
    if (!destsOf(st.board, from, st.cur[mover]).includes(to)) return fail(`${CARD_NAME[st.cur[mover]]} 카드로 갈 수 없는 칸입니다`);
    play(st, from, to, st.phase === 'assist' ? 'assist' : null, now);
    return ok();
  }
  return fail('알 수 없는 입력입니다');
}

const timerId = (st) => `${st.phase}${st.seq}`;

export function timers(st) { return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }]; }

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  timeUp(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  return {
    phase: st.phase, seq: st.seq, gameNo: st.gameNo, round: st.round, ply: st.ply, maxPly: st.cfg.maxPly, need: st.cfg.need,
    turn: st.turn, first: st.first, score: st.score, deadline: st.deadline, pids: st.pids, names: st.names,
    board: st.board, cur: st.cur, used: st.used, left: st.deck.map((d) => d.length),
    arranging: st.need, size: st.size, sent: st.orders.map((o) => !!o),
    last: st.last, games: st.games, winner: st.winner,
  };
}

/** 내 자리, 아직 열지 않은 내 카드의 순서, 이번에 잠근 순서, 지난 순서. 상대의 순서는 아무에게도 가지 않는다. */
export function playerView(st, pid) {
  const side = st.pids.indexOf(pid);
  if (side < 0) return { side: null, deck: null, order: null, lastOrder: null };
  return { side, deck: st.deck[side], order: st.orders[side], lastOrder: st.lastOrder[side] };
}

export const isOver = (st) => st.phase === 'over';

const WHY = { capture: '상대 큰 말을 잡음', enter: '큰 말이 상대 출발 칸에 들어감', count: '100수, 남은 말이 많음', dist: '100수, 말 수가 같아 큰 말이 목표에 더 가까움', lot: '100수, 말 수와 거리가 같아 추첨' };
export const whyText = (why) => WHY[why] || '';

export function getResult(st) {
  const w = st.winner, l = 1 - w;
  const g = st.games[st.games.length - 1];
  return {
    rankings: [
      { ids: [st.pids[w]], name: st.names[st.pids[w]], rank: 1, label: `승리 · ${st.score[w]}:${st.score[l]} (마지막 판: ${whyText(g.why)})` },
      { ids: [st.pids[l]], name: st.names[st.pids[l]], rank: 2, label: '패배' },
    ],
    unranked: [], eliminated: [st.pids[l]], rewards: [], note: `${st.gameNo}판 · ${st.games.map((x) => `${x.no}판 ${x.ply}수`).join(', ')}`,
  };
}
