// 포인트 오목 (매뉴얼 10) 규칙.
// 15×15 판에서 판마다 "고르는 사람"이 한 줄로 붙은 빈 점 세 개를 고르고, 두 사람이 이번 판 포인트를 세 점에 몰래 나눠 건다.
// 점마다 더 많이 건 사람의 돌이 놓이고(같으면 고르지 않은 사람), 정확히 다섯 개가 이어진 줄이 생기면 그 줄이 많은 사람이 이긴다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'point-omok', name: '포인트 오목', kind: 'duel', source: '매뉴얼 10',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '세 점에 포인트를 몰래 걸어, 더 많이 건 사람의 돌이 놓입니다. 정확히 다섯 개를 한 줄로 이으면 이깁니다.',
  rules: [
    '판마다 한 사람이 한 줄로 붙은 빈 점 세 개를 고릅니다. 고르는 사람은 판마다 바뀝니다.',
    '두 사람이 자기 포인트를 세 점에 몰래 나눠 겁니다. 점마다 1 이상 걸어야 합니다.',
    '점마다 더 많이 건 사람의 돌이 놓입니다. 같으면 고르지 않은 사람의 돌이 놓입니다.',
    '판마다 10포인트를 새로 받고, 쓰고 남은 포인트는 절반만 다음 판으로 넘어갑니다.',
    '정확히 다섯 개가 이어진 줄을 만들면 이깁니다. 여섯 개 이상 이어지면 세지 않습니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '15×15 판(가로 A~O, 세로 1~15)의 점에 돌을 놓습니다. 처음 고르는 사람은 추첨이고, 판마다 고르는 사람이 바뀝니다.',
    '고르는 사람은 가로·세로·대각선 가운데 한 줄로 붙은 빈 점 세 개를 고릅니다(60초).',
    '두 사람은 이번 판 포인트(새로 받는 10 + 넘어온 포인트)를 세 점에 몰래 나눠 겁니다. 점마다 1 이상, 합은 가진 포인트 이하입니다(60초).',
    '둘 다 내면 함께 공개합니다. 점마다 더 많이 건 사람의 돌이 놓이고, 같으면 고르지 않은 사람의 돌이 놓입니다.',
    '쓰고 남은 포인트의 절반(소수점 버림)이 다음 판으로 넘어갑니다.',
    '정확히 다섯 개가 이어진 줄만 셉니다(여섯 개 이상은 세지 않음). 어느 쪽이든 한 줄 이상 생기면 줄이 많은 사람이 이기고, 같으면 무승부입니다. 고를 수 있는 세 점이 더 없어도 무승부입니다.',
    '무승부면 처음 고르는 사람을 바꿔 새 판에서 다시 합니다. 세 경기 모두 비기면 세 번째 경기의 돌 수, 같으면 추첨입니다.',
    '시간을 넘기면: 세 점을 안 고르면 앱이 좌표 순서로 첫 세 점을 고르고, 걸지 않은 사람은 1·1·1로 겁니다.',
  ],
};

// grant: 판마다 새로 받는 포인트. pickMs: 세 점 고르기, bidMs: 걸기(매뉴얼 모임 규칙 60초씩).
// showMs: 비긴 경기의 판을 보여 주고 다음 경기를 시작하기까지의 시간(매뉴얼에 없어 정한 값). maxGames: 비겨서 다시 하는 경기를 포함한 최대 경기 수.
const DEFAULTS = { grant: 10, pickMs: 60000, bidMs: 60000, showMs: 12000, maxGames: 3 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export const N = 15;
const COLS = 'ABCDEFGHIJKLMNO';
/** 점 번호: y * 15 + x. x는 A~O(왼쪽에서 오른쪽), y는 1~15(아래에서 위). */
export const pointName = (i) => COLS[i % N] + (Math.floor(i / N) + 1);
export function pointOf(name) {
  const m = /^([A-O])(\d{1,2})$/.exec(String(name));
  if (!m) return -1;
  const x = COLS.indexOf(m[1]), y = Number(m[2]) - 1;
  return y >= 0 && y < N ? y * N + x : -1;
}
// 줄의 방향: 가로, 세로, 오른쪽 위 대각선, 왼쪽 위 대각선(이 순서가 "좌표 순서로 첫 세 점"의 방향 순서다)
export const DIRS = [[1, 0], [0, 1], [1, 1], [-1, 1]];
const inside = (x, y) => x >= 0 && x < N && y >= 0 && y < N;

/** 세 점이 빈 점이고 한 줄로 붙어 있으면 아래에서 위, 왼쪽에서 오른쪽 순서로 정리해 돌려준다. 아니면 null. */
export function lineOf(board, cells) {
  if (!Array.isArray(cells) || cells.length !== 3) return null;
  if (!cells.every((c) => Number.isInteger(c) && c >= 0 && c < N * N && board[c] === null)) return null;
  if (new Set(cells).size !== 3) return null;
  const s = cells.slice().sort((a, b) => a - b);                     // y가 작은 것부터, 같으면 x가 작은 것부터
  const [x0, y0] = [s[0] % N, Math.floor(s[0] / N)];
  for (const [dx, dy] of DIRS) {
    const want = [0, 1, 2].map((k) => [x0 + dx * k, y0 + dy * k]);
    if (!want.every(([x, y]) => inside(x, y))) continue;
    const ids = want.map(([x, y]) => y * N + x).sort((a, b) => a - b);
    if (ids.every((v, k) => v === s[k])) return want.map(([x, y]) => y * N + x);
  }
  return null;
}

/** 좌표 순서로 첫 세 점: 아래 줄부터, 왼쪽부터, 방향은 DIRS 순서. 더 없으면 null. */
export function firstTriple(board) {
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      for (const [dx, dy] of DIRS) {
        const ids = [0, 1, 2].map((k) => [x + dx * k, y + dy * k]);
        if (!ids.every(([a, b]) => inside(a, b))) continue;
        const cells = ids.map(([a, b]) => b * N + a);
        if (cells.every((c) => board[c] === null)) return cells;
      }
    }
  }
  return null;
}

/** 고를 수 있는 세 점 묶음 모두(가상 참가자가 쓴다). */
export function allTriples(board) {
  const out = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      for (const [dx, dy] of DIRS) {
        const ids = [0, 1, 2].map((k) => [x + dx * k, y + dy * k]);
        if (!ids.every(([a, b]) => inside(a, b))) continue;
        const cells = ids.map(([a, b]) => b * N + a);
        if (cells.every((c) => board[c] === null)) out.push(cells);
      }
    }
  }
  return out;
}

/** side의 돌이 정확히 다섯 개 이어진 줄들(점 번호 목록). 여섯 개 이상 이어진 줄은 세지 않는다. */
export function fivesOf(board, side) {
  const out = [];
  for (let y = 0; y < N; y++) {
    for (let x = 0; x < N; x++) {
      if (board[y * N + x] !== side) continue;
      for (const [dx, dy] of DIRS) {
        if (inside(x - dx, y - dy) && board[(y - dy) * N + x - dx] === side) continue;   // 줄의 첫 돌에서만 센다
        const run = [];
        for (let k = 0; inside(x + dx * k, y + dy * k) && board[(y + dy * k) * N + x + dx * k] === side; k++) run.push((y + dy * k) * N + x + dx * k);
        if (run.length === 5) out.push(run);
      }
    }
  }
  return out;
}

const stonesOf = (board, side) => board.filter((c) => c === side).length;
const sum = (a) => a.reduce((s, v) => s + v, 0);

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { grant: cfg.grant, pickMs: cfg.pickMs, bidMs: cfg.bidMs, showMs: cfg.showMs, maxGames: cfg.maxGames },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    lead: rngOf(st).int(2),                                           // 이 경기에서 처음 고르는 자리(첫 경기는 추첨, 비겨서 다시 하면 바뀜). 자리 0이 흑, 1이 백
    gameNo: 0, round: 0, picker: 0, seq: 0,
    phase: 'pick', deadline: null,                                    // phase: pick(세 점 고르기) → bid(걸기) → (다음 판 pick) … / show(비긴 경기의 판을 보여 줌) / over
    board: [], budget: [0, 0], triple: null, bids: [null, null], autoPick: false,
    last: null,                                                       // 지난 판: { round, picker, triple, bids, won, spent, carry, auto, autoPick }
    fives: [[], []],                                                  // 지금 판의 정확히 다섯 줄
    games: [],                                                        // 끝난 경기: { no, lead, rounds, fives, stones, draw, why }
    winner: null, how: null,                                          // how: fives(줄 수) · stones(세 경기 무승부 뒤 돌 수) · lot(추첨)
  });
  startGame(st, now);
  return st;
}

function startGame(st, now) {
  st.gameNo++;
  if (st.gameNo > 1) st.lead = 1 - st.lead;
  Object.assign(st, { board: Array(N * N).fill(null), budget: [st.cfg.grant, st.cfg.grant], round: 0, last: null, fives: [[], []] });
  startPick(st, now, st.lead);
}

function startPick(st, now, picker) {
  st.round++;
  st.seq++;
  Object.assign(st, { phase: 'pick', picker, triple: null, bids: [null, null], autoPick: false, deadline: now + st.cfg.pickMs });
}

function setTriple(st, cells, now, auto) {
  st.seq++;
  Object.assign(st, { phase: 'bid', triple: cells, autoPick: auto, bids: [null, null], deadline: now + st.cfg.bidMs });
}

/** 두 사람의 금액을 공개해 돌을 놓고, 줄을 세고, 다음으로 넘긴다. 안 낸 사람은 1·1·1. */
function resolve(st, now) {
  const P = st.picker;
  const auto = st.bids.map((b) => !b);
  const bids = st.bids.map((b) => (b ? b.slice() : [1, 1, 1]));
  const won = st.triple.map((c, i) => (bids[0][i] > bids[1][i] ? 0 : bids[1][i] > bids[0][i] ? 1 : 1 - P));
  st.triple.forEach((c, i) => { st.board[c] = won[i]; });
  const spent = bids.map(sum);
  const carry = [0, 1].map((s) => Math.floor(Math.max(0, st.budget[s] - spent[s]) / 2));
  st.last = { round: st.round, picker: P, triple: st.triple.slice(), bids, won, spent, budget: st.budget.slice(), carry, auto, autoPick: st.autoPick };
  st.budget = carry.map((c) => st.cfg.grant + c);
  st.fives = [0, 1].map((s) => fivesOf(st.board, s));
  st.triple = null;
  st.bids = [null, null];
  const f = st.fives.map((x) => x.length);
  if (f[0] || f[1]) {
    if (f[0] !== f[1]) return endGame(st, f[0] > f[1] ? 0 : 1, now);
    return drawGame(st, 'same', now);
  }
  if (!firstTriple(st.board)) return drawGame(st, 'full', now);
  startPick(st, now, 1 - P);
}

function record(st, draw, why) {
  st.games.push({ no: st.gameNo, lead: st.lead, rounds: st.round, fives: st.fives.map((x) => x.length), stones: [0, 1].map((s) => stonesOf(st.board, s)), draw, why });
}

function finish(st, winner, how) { Object.assign(st, { winner, how, phase: 'over', deadline: null }); }

function endGame(st, winner, now) { record(st, false, 'fives'); finish(st, winner, 'fives'); }

function drawGame(st, why, now) {
  record(st, true, why);
  if (st.gameNo >= st.cfg.maxGames) {                                // 세 경기 모두 비김: 세 번째 경기의 돌 수, 같으면 추첨
    const stones = [0, 1].map((s) => stonesOf(st.board, s));
    if (stones[0] !== stones[1]) return finish(st, stones[0] > stones[1] ? 0 : 1, 'stones');
    return finish(st, rngOf(st).int(2), 'lot');
  }
  st.seq++;
  Object.assign(st, { phase: 'show', deadline: now + st.cfg.showMs });
}

/** 시간이 다 됐을 때(공용 화면의 "대신 진행"도 같다). */
function timeUp(st, now) {
  if (st.phase === 'pick') setTriple(st, firstTriple(st.board), now, true);
  else if (st.phase === 'bid') resolve(st, now);
  else if (st.phase === 'show') startGame(st, now);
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
  if (a.s !== st.seq) return fail('지난 판의 입력입니다');
  if (st.deadline !== null && now >= st.deadline) return fail('제한시간이 끝났습니다');
  if (a.t === 'pick') {
    if (st.phase !== 'pick') return fail('지금은 세 점을 고를 때가 아닙니다');
    if (side !== st.picker) return fail('이번 판에 고르는 사람이 아닙니다');
    const cells = lineOf(st.board, a.cells);
    if (!cells) return fail('한 줄로 붙은 빈 점 세 개를 골라야 합니다');
    setTriple(st, cells, now, false);
    return ok();
  }
  if (a.t === 'bid') {
    if (st.phase !== 'bid') return fail('지금은 걸 때가 아닙니다');
    if (st.bids[side]) return fail('이미 냈습니다');
    const n = a.amounts;
    if (!Array.isArray(n) || n.length !== 3 || !n.every((v) => Number.isInteger(v))) return fail('세 점에 걸 포인트를 정해야 합니다');
    if (n.some((v) => v < 1)) return fail('세 점 모두에 1 이상 걸어야 합니다');
    if (sum(n) > st.budget[side]) return fail(`가진 포인트(${st.budget[side]})보다 많이 걸 수 없습니다`);
    st.bids[side] = n.slice();
    if (st.bids[0] && st.bids[1]) resolve(st, now);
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
    phase: st.phase, seq: st.seq, gameNo: st.gameNo, round: st.round, lead: st.lead, picker: st.picker, deadline: st.deadline,
    pids: st.pids, names: st.names, grant: st.cfg.grant, maxGames: st.cfg.maxGames,
    board: st.board, budget: st.budget, triple: st.triple, autoPick: st.autoPick, sent: st.bids.map((b) => !!b),
    stones: [0, 1].map((s) => stonesOf(st.board, s)), fives: st.fives, last: st.last, games: st.games, winner: st.winner, how: st.how,
  };
}

/** 내 자리와, 걸기를 이미 냈으면 내가 낸 금액. 상대 금액은 공개 전까지 아무에게도 가지 않는다. */
export function playerView(st, pid) {
  const side = st.pids.indexOf(pid);
  return { side: side < 0 ? null : side, bid: side < 0 || !st.bids[side] ? null : st.bids[side] };
}

export const isOver = (st) => st.phase === 'over';

/** 끝난 까닭을 한 줄로. */
export function reasonOf(v) {
  const w = v.winner, l = 1 - w;
  const g = v.games[v.games.length - 1];
  if (v.how === 'fives') return `오목 ${g.fives[w]}줄 대 ${g.fives[l]}줄`;
  if (v.how === 'stones') return `세 경기 모두 비겨 세 번째 경기의 돌 ${g.stones[w]}개 대 ${g.stones[l]}개`;
  return '세 경기 모두 비기고 돌 수도 같아 추첨';
}

export function getResult(st) {
  const w = st.winner, l = 1 - w;
  return {
    rankings: [
      { ids: [st.pids[w]], name: st.names[st.pids[w]], rank: 1, label: `승리 · ${reasonOf(st)}` },
      { ids: [st.pids[l]], name: st.names[st.pids[l]], rank: 2, label: '패배' },
    ],
    unranked: [], eliminated: [st.pids[l]], rewards: [], note: `${st.gameNo}경기 · 마지막 경기 ${st.round}판`,
  };
}
