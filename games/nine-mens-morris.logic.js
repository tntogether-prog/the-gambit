// 나인 멘스 모리스 (매뉴얼 19) 규칙.
// 점 24개짜리 판에 말 아홉 개씩을 번갈아 놓고, 다 놓으면 선으로 이어진 옆 점으로 옮긴다.
// 말 세 개를 한 줄로 세우면(밀) 상대 말 하나를 뗀다. 상대 말이 두 개가 되거나 상대가 움직일 수 없으면 그 판을 이긴다. 두 판을 먼저 이기면 승리.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'nine-mens-morris', name: '나인 멘스 모리스', kind: 'duel', source: '매뉴얼 19',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '내 말 세 개를 한 줄로 세우면 상대 말 하나를 뗍니다. 상대 말을 두 개로 줄이거나 못 움직이게 하면 그 판을 이깁니다.',
  rules: [
    '먼저 번갈아 빈 점에 말을 하나씩, 아홉 개를 놓습니다.',
    '다 놓으면 내 말 하나를 선을 따라 옆 빈 점으로 옮깁니다.',
    '놓거나 옮겨서 세 개가 한 줄(밀)이 되면 상대 말 하나를 뗍니다. 밀을 이룬 상대 말은 뗄 수 없습니다.',
    '내 말이 세 개만 남으면 어느 빈 점으로나 옮길 수 있습니다.',
    '두 판을 먼저 이기면 승리입니다. 한 수 90초를 넘기면 그 판을 집니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '점 24개짜리 판에서 각자 말 아홉 개로 합니다. 먼저 번갈아 빈 점에 하나씩 놓습니다. 첫 판의 선은 추첨이고 판마다 바뀝니다.',
    '둘 다 아홉 개를 놓고 나면, 내 말 하나를 선으로 이어진 옆 빈 점으로 옮깁니다. 내 말이 세 개만 남으면 어느 빈 점으로나 옮길 수 있습니다.',
    '놓거나 옮겨서 내 말 세 개가 한 줄(밀)이 되면 상대 말 하나를 뗍니다. 밀을 이루고 있는 상대 말은 뗄 수 없습니다. 상대 말이 모두 밀 안이면 떼지 않습니다.',
    '한 수로 밀 두 개가 생겨도 하나만 뗍니다. 밀에서 말을 뺐다가 다시 넣으면 새 밀입니다.',
    '상대 말이 두 개가 되거나, 옮기는 단계에서 상대가 한 수도 둘 수 없으면 그 판을 이깁니다. 한 수는 90초 안에 둡니다. 넘기면 그 판을 집니다.',
    '누군가 말이 세 개인 채로 포획 없이 각자 10수가 지나면 말이 적은 쪽이 그 판을 집니다. 말 수가 같거나, 포획 없이 120수가 지나면 무승부로 그 판을 다시 합니다.',
    '같은 판에서 세 번째 무승부가 나오면 말 수, 둘 수 있는 수의 개수, 추첨 순으로 가립니다.',
    '두 판을 먼저 이긴 사람이 승리합니다.',
  ],
};

// turnMs: 한 수 90초(매뉴얼). showMs: 판 결과를 보여 주는 시간(매뉴얼에 없어 정한 값). pieces: 말 개수. winGames: 먼저 이겨야 하는 판 수.
// staleMoves: 세 말 교착에서 각자 두는 수. quietMax: 포획 없는 수의 한도(두 사람의 수를 합쳐서). maxDraws: 한 판에서 이 번째 무승부는 다시 하지 않고 가린다.
const DEFAULTS = { turnMs: 90000, showMs: 12000, pieces: 9, winGames: 2, staleMoves: 10, quietMax: 120, maxDraws: 3 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

// 부록의 24점 연결도. 열은 A~G(왼쪽에서 오른쪽), 행은 1~7(아래에서 위). 점 번호는 이 순서(위 줄부터).
export const POINTS = ['A7', 'D7', 'G7', 'B6', 'D6', 'F6', 'C5', 'D5', 'E5', 'A4', 'B4', 'C4', 'E4', 'F4', 'G4', 'C3', 'D3', 'E3', 'B2', 'D2', 'F2', 'A1', 'D1', 'G1'];
const INDEX = new Map(POINTS.map((p, i) => [p, i]));
/** 점 이름('A1')을 번호로. 없는 이름이면 -1. */
export const pointOf = (name) => (INDEX.has(name) ? INDEX.get(name) : -1);
// 밀을 이루는 선 16개(부록의 표 그대로). 한 선에서 이어진 두 점끼리만 이웃이다.
export const LINES = [
  ['A1', 'D1', 'G1'], ['G1', 'G4', 'G7'], ['G7', 'D7', 'A7'], ['A7', 'A4', 'A1'],
  ['B2', 'D2', 'F2'], ['F2', 'F4', 'F6'], ['F6', 'D6', 'B6'], ['B6', 'B4', 'B2'],
  ['C3', 'D3', 'E3'], ['E3', 'E4', 'E5'], ['E5', 'D5', 'C5'], ['C5', 'C4', 'C3'],
  ['D1', 'D2', 'D3'], ['G4', 'F4', 'E4'], ['D7', 'D6', 'D5'], ['A4', 'B4', 'C4'],
].map((line) => line.map((p) => INDEX.get(p)));
export const ADJ = POINTS.map(() => []);
for (const [a, b, c] of LINES) { ADJ[a].push(b); ADJ[b].push(a, c); ADJ[c].push(b); }

const points = (board, test) => board.reduce((list, x, i) => (test(x) ? [...list, i] : list), []);
/** 판 위에 있는 side의 말 개수. */
export const countOn = (board, side) => board.reduce((n, x) => n + (x === side ? 1 : 0), 0);
/** 판 위의 말과 아직 놓지 않은 말을 합친 개수. */
export const totalOf = (pos, side) => countOn(pos.board, side) + pos.hand[side];
/** 아직 놓는 단계인가(누구든 놓을 말이 남아 있으면). */
export const placing = (pos) => pos.hand[0] + pos.hand[1] > 0;
/** 옮기는 단계에서 말이 세 개만 남아 어느 빈 점으로나 갈 수 있는가. */
export const flying = (pos, side) => !placing(pos) && countOn(pos.board, side) === 3;
/** i에 있는 말이 밀 안에 있는가. */
export const inMill = (board, i) => board[i] !== null && LINES.some((l) => l.includes(i) && l.every((p) => board[p] === board[i]));
/** side가 from(놓는 것이면 null)에서 to로 둔 뒤의 판. */
export function boardAfter(board, side, from, to) {
  const b = board.slice();
  if (from !== null) b[from] = null;
  b[to] = side;
  return b;
}
/** 그 수로 새로 생기는 밀(점 번호 세 개씩). to는 비어 있던 점이므로 to를 지나는 밀은 모두 새 밀이다. */
export function millsAfter(board, side, from, to) {
  const b = boardAfter(board, side, from, to);
  return LINES.filter((l) => l.includes(to) && l.every((p) => b[p] === side));
}
/** side가 뗄 수 있는 상대 말: 밀 안에 있지 않은 것. 상대 말이 모두 밀 안이면 빈 목록(그 차례의 포획은 생략). */
export const removable = (board, side) => points(board, (x) => x === 1 - side).filter((i) => !inMill(board, i));
/** side가 둘 수 있는 수: { from(놓는 것이면 null), to }. */
export function legalMoves(pos, side) {
  const empty = points(pos.board, (x) => x === null);
  if (pos.hand[side] > 0) return empty.map((to) => ({ from: null, to }));
  const mine = points(pos.board, (x) => x === side);
  if (flying(pos, side)) return mine.flatMap((from) => empty.map((to) => ({ from, to })));
  return mine.flatMap((from) => ADJ[from].filter((to) => pos.board[to] === null).map((to) => ({ from, to })));
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  Object.assign(st, {
    cfg: { turnMs: cfg.turnMs, showMs: cfg.showMs, pieces: cfg.pieces, winGames: cfg.winGames, staleMoves: cfg.staleMoves, quietMax: cfg.quietMax, maxDraws: cfg.maxDraws },
    pids: players.map((p) => p.id), names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    lead0: rngOf(st).pick([0, 1]),                                     // 첫 판의 선(추첨). 판마다 바뀐다. 말 색은 첫 번째 사람이 검은 말, 두 번째 사람이 흰 말로 끝까지 같다
    gameNo: 0, tries: 0, seq: 0, wins: [0, 0], history: [],
    board: [], hand: [0, 0], lead: 0, cur: null, ply: 0, quiet: 0, stale: null, last: null, log: [], res: null,
    phase: 'play', deadline: null, winner: null,
  });
  startGame(st, now, false);
  return st;
}

/** 새 판을 연다. again이면 무승부로 같은 판을 다시 하는 것(선은 그대로). */
function startGame(st, now, again) {
  if (!again) { st.gameNo++; st.tries = 0; }
  st.seq++;
  st.lead = (st.lead0 + st.gameNo - 1) % 2;
  Object.assign(st, {
    board: Array(POINTS.length).fill(null), hand: [st.cfg.pieces, st.cfg.pieces],
    cur: st.lead, ply: 0, quiet: 0, stale: null, last: null, log: [], res: null,
    phase: 'play', deadline: now + st.cfg.turnMs,
  });
}

/**
 * 한 판을 끝낸다. win: 이긴 쪽(0·1), 무승부면 null.
 * why: 'two'(상대 말이 두 개), 'block'(상대가 둘 수 없음), 'time'(시간 초과), 'stale'(세 말 교착), 'quiet'(포획 없이 한도).
 */
function endGame(st, win, why, now, auto = false) {
  const count = [totalOf(st, 0), totalOf(st, 1)];
  const draw = win === null;
  let decided = null;                                                 // 세 번째 무승부를 가린 기준
  if (draw) {
    st.tries++;
    if (st.tries >= st.cfg.maxDraws) {                                // 말 수, 둘 수 있는 수의 개수, 추첨 순
      const moves = [legalMoves(st, 0).length, legalMoves(st, 1).length];
      if (count[0] !== count[1]) { win = count[0] > count[1] ? 0 : 1; decided = 'count'; }
      else if (moves[0] !== moves[1]) { win = moves[0] > moves[1] ? 0 : 1; decided = 'moves'; }
      else { win = rngOf(st).pick([0, 1]); decided = 'lot'; }
    }
  }
  if (win !== null) st.wins[win]++;
  st.res = { no: st.gameNo, win, draw, why, decided, auto, count, plies: st.ply, draws: st.tries };
  st.history.push(st.res);
  Object.assign(st, { phase: 'show', cur: null, deadline: now + st.cfg.showMs });
}

/** 판 결과를 보여 준 뒤: 두 판을 이긴 사람이 있으면 끝, 아니면 다음 판(무승부였으면 같은 판을 다시). */
function advance(st, now) {
  const done = st.wins.findIndex((w) => w >= st.cfg.winGames);
  if (done >= 0) { Object.assign(st, { winner: done, phase: 'over', cur: null, deadline: null }); return; }
  startGame(st, now, st.res.win === null);
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                              // 공용 화면의 "대신 진행"
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    if (st.phase === 'play') { endGame(st, 1 - st.cur, 'time', now, true); return ok('시간 초과로 처리했습니다'); }
    if (st.phase === 'show') { advance(st, now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  const side = st.pids.indexOf(pid);
  if (side < 0) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase !== 'play') return fail('지금은 둘 수 없습니다');
  if (a.g !== st.seq || a.n !== st.ply) return fail('지난 차례의 입력입니다');
  if (side !== st.cur) return fail('내 차례가 아닙니다');
  if (now >= st.deadline) return fail('제한시간이 끝났습니다');
  if (a.t !== 'place' && a.t !== 'move') return fail('알 수 없는 입력입니다');
  const place = st.hand[side] > 0;
  if (place !== (a.t === 'place')) return fail(place ? '놓을 말이 남아 있습니다. 빈 점에 놓으세요' : '놓을 말이 없습니다. 판 위의 말을 옮기세요');
  const to = pointOf(a.to);
  if (to < 0) return fail('점을 골라 주세요');
  let from = null;
  if (!place) {
    from = pointOf(a.from);
    if (from < 0 || st.board[from] !== side) return fail('내 말을 골라 주세요');
  }
  if (st.board[to] !== null) return fail('빈 점에만 둘 수 있습니다');
  if (!place && !flying(st, side) && !ADJ[from].includes(to)) return fail('선으로 이어진 옆 점으로만 옮길 수 있습니다');
  const mills = millsAfter(st.board, side, from, to);
  const board = boardAfter(st.board, side, from, to);
  const can = mills.length ? removable(board, side) : [];
  const take = a.take === undefined || a.take === null ? null : pointOf(a.take);
  if (can.length) {
    if (take === null) return fail('밀을 만들었습니다. 뗄 상대 말을 골라 주세요');
    if (!can.includes(take)) return fail('밀 안에 있지 않은 상대 말만 뗄 수 있습니다');
  } else if (take !== null) return fail(mills.length ? '상대 말이 모두 밀 안에 있어 뗄 수 없습니다' : '밀을 만들지 않아 뗄 수 없습니다');

  if (take !== null) board[take] = null;
  st.board = board;
  if (place) st.hand[side]--;
  st.ply++;
  st.quiet = take === null ? st.quiet + 1 : 0;
  st.last = { side, from, to, mills, take, skip: mills.length > 0 && !can.length };
  st.log.push({ n: st.ply, side, from, to, take, mill: mills.length > 0 });
  if (st.log.length > 12) st.log.shift();
  afterMove(st, side, take !== null, now);
  return ok();
}

/** 한 수 뒤: 판이 끝났는지 보고, 아니면 상대에게 차례를 넘긴다. */
function afterMove(st, side, took, now) {
  const opp = 1 - side;
  if (totalOf(st, opp) < 3) return endGame(st, side, 'two', now);            // 놓지 않은 말이 남아 있으면 판 위 두 개만으로는 지지 않는다
  if (!legalMoves(st, opp).length) return endGame(st, side, 'block', now);   // 옮기는 단계에서 둘 수 없으면 진다(세 개만 남은 사람은 어디로든 갈 수 있다)
  // 세 말 교착: 옮기는 단계에서 누군가 세 개인 동안 포획 없이 둔 수를 센다. 포획이 있으면 처음부터 다시 센다
  const three = !placing(st) && (countOn(st.board, 0) === 3 || countOn(st.board, 1) === 3);
  if (!three) st.stale = null;
  else if (st.stale === null || took) st.stale = 0;
  else st.stale++;
  if (st.stale !== null && st.stale >= 2 * st.cfg.staleMoves) {
    const c = [countOn(st.board, 0), countOn(st.board, 1)];
    return endGame(st, c[0] === c[1] ? null : c[0] > c[1] ? 0 : 1, 'stale', now);   // 말이 적은 쪽이 진다. 같으면 무승부
  }
  if (st.quiet >= st.cfg.quietMax) return endGame(st, null, 'quiet', now);
  Object.assign(st, { cur: opp, deadline: now + st.cfg.turnMs });
}

const timerId = (st) => (st.phase === 'play' ? `t${st.seq}.${st.ply}` : `s${st.seq}`);

export function timers(st) { return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }]; }

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  if (st.phase === 'play') endGame(st, 1 - st.cur, 'time', ctx.now, true);   // 90초 초과는 그 판 패배
  else advance(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

/** 판과 남은 말은 모두 공개한다. */
export function publicView(st) {
  return {
    phase: st.phase, gameNo: st.gameNo, tries: st.tries, seq: st.seq, ply: st.ply,
    pids: st.pids, names: st.names, lead: st.lead, cur: st.cur, deadline: st.deadline,
    board: st.board, hand: st.hand, pieces: st.cfg.pieces, wins: st.wins, winGames: st.cfg.winGames,
    quiet: st.quiet, quietMax: st.cfg.quietMax, stale: st.stale, staleMax: 2 * st.cfg.staleMoves, maxDraws: st.cfg.maxDraws,
    last: st.last, log: st.log, res: st.phase === 'play' ? null : st.res, history: st.history, winner: st.winner,
  };
}

export function playerView(st, pid) {
  const side = st.pids.indexOf(pid);
  return { side: side < 0 ? null : side };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const w = st.winner, l = 1 - w;
  const win = st.pids[w], lose = st.pids[l];
  const draws = st.history.filter((h) => h.draw).length;
  return {
    rankings: [
      { ids: [win], name: st.names[win], rank: 1, label: `승리 · ${st.wins[w]} 대 ${st.wins[l]}` },
      { ids: [lose], name: st.names[lose], rank: 2, label: '패배' },
    ],
    unranked: [], eliminated: [lose], rewards: [], note: `${st.history.length}판${draws ? ` (무승부 ${draws}번 포함)` : ''}`,
  };
}
