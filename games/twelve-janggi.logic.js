// 십이장기 (매뉴얼 29, 7회 데스매치 방식: 한 수 90초, 단판) 규칙.
// 3×4 판. 상대 왕을 잡거나, 내 왕을 상대 끝줄에 들여보낸 뒤 상대의 다음 한 수를 버티면 이긴다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'twelve-janggi', name: '십이장기', kind: 'duel', source: '매뉴얼 29',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '상대 왕을 잡으면 이깁니다. 내 왕이 상대 끝줄에 들어가 다음 내 차례까지 살아남아도 이깁니다.',
  rules: [
    '번갈아 말 하나를 한 칸 옮깁니다. 말에 찍힌 점이 갈 수 있는 방향입니다.',
    '상대 말을 잡으면 내 포로가 됩니다. 다음 차례부터, 옮기는 대신 포로를 빈칸에 내려놓을 수 있습니다(상대 끝줄 제외).',
    '자가 상대 끝줄에 들어가면 후가 되어 여섯 방향으로 갑니다.',
    '한 수는 90초입니다. 넘기면 집니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '가로 3칸, 세로 4줄 판에서 각자 왕·장·상·자 네 개로 시작합니다. 한 차례에 말 하나를 옮기거나 포로 하나를 내려놓습니다.',
    '왕은 여덟 방향, 장은 앞뒤좌우, 상은 대각선, 자는 앞으로만 한 칸씩 갑니다. 자가 상대 끝줄에 들어가면 후가 되어 뒤쪽 대각선을 뺀 여섯 방향으로 갑니다.',
    '상대 말이 있는 칸에 들어가면 그 말은 내 포로가 됩니다. 포로는 다음 내 차례부터 빈칸에 내려놓을 수 있지만 상대 끝줄에는 놓지 못합니다. 후를 잡으면 자로 돌아갑니다.',
    '왕을 잡으면 바로 승리입니다. 내 왕이 상대 끝줄에 들어가면 상대에게 한 수가 주어지고, 그 수에 왕이 잡히지 않으면 승리입니다.',
    '한 수는 90초 안에 둡니다. 넘기면 집니다. 둘 수 있는 수가 없어도 집니다.',
    '같은 판 모양(둘 차례와 양쪽 포로까지 같을 때)이 세 번 나오면 무승부로 새 판을 엽니다(선 교대). 무승부가 두 번이거나 한 판이 200수가 되면 남은 말 수, 왕의 전진 거리, 추첨 순으로 가립니다.',
  ],
};

const DEFAULTS = { turnMs: 90000, maxMoves: 200, drawLimit: 2 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
export const COLS = 3, ROWS = 4;
const idx = (r, c) => r * COLS + c;
const rowOf = (i) => Math.floor(i / COLS);
const colOf = (i) => i % COLS;
export const farRow = (side) => (side === 0 ? ROWS - 1 : 0);

// 아래쪽(side 0) 기준 이동 방향 [앞뒤, 좌우]. 위쪽은 앞뒤를 뒤집는다.
const STEPS = {
  K: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]],
  J: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  S: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  P: [[1, 0]],
  H: [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1]],
};

function startCells() {
  const cells = Array(COLS * ROWS).fill(null);
  cells[idx(0, 0)] = { t: 'S', o: 0 }; cells[idx(0, 1)] = { t: 'K', o: 0 }; cells[idx(0, 2)] = { t: 'J', o: 0 }; cells[idx(1, 1)] = { t: 'P', o: 0 };   // A1 상, B1 왕, C1 장, B2 자
  cells[idx(3, 2)] = { t: 'S', o: 1 }; cells[idx(3, 1)] = { t: 'K', o: 1 }; cells[idx(3, 0)] = { t: 'J', o: 1 }; cells[idx(2, 1)] = { t: 'P', o: 1 };   // C4 상, B4 왕, A4 장, B3 자
  return cells;
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const rng = rngOf(st);
  const pids = rng.shuffle(players.map((p) => p.id));        // pids[0]이 아래쪽
  Object.assign(st, {
    cfg: { turnMs: cfg.turnMs, maxMoves: cfg.maxMoves, drawLimit: cfg.drawLimit },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    game: 0, first: rng.int(2), draws: 0, phase: 'play', winner: null, why: null,
  });
  newGame(st, now, false);
  return st;
}

function newGame(st, now, swap) {
  st.game++;
  if (swap) st.first = 1 - st.first;                         // 선은 판마다 교대
  Object.assign(st, { cells: startCells(), hands: [[], []], turn: st.first, moves: 0, entered: null, reps: {}, last: null, deadline: now + st.cfg.turnMs });
  st.reps[posKey(st)] = 1;
}

export function posKey(st) {
  return st.cells.map((p) => (p ? p.t + p.o : '--')).join('') + '|' + st.turn + '|' + st.hands.map((h) => h.slice().sort().join('')).join('/');
}

/** side가 지금 둘 수 있는 모든 수. */
export function legalMoves(st, side) {
  const out = [];
  st.cells.forEach((p, from) => {
    if (!p || p.o !== side) return;
    for (const [dr, dc] of STEPS[p.t]) {
      const r = rowOf(from) + (side === 0 ? dr : -dr), c = colOf(from) + dc;
      if (r < 0 || r >= ROWS || c < 0 || c >= COLS) continue;
      const target = st.cells[idx(r, c)];
      if (target && target.o === side) continue;
      out.push({ t: 'move', from, to: idx(r, c) });
    }
  });
  for (const piece of new Set(st.hands[side])) {
    st.cells.forEach((p, to) => { if (!p && rowOf(to) !== farRow(side)) out.push({ t: 'drop', piece, to }); });   // 상대 끝줄에는 못 놓는다
  }
  return out;
}

function finish(st, side, why) { Object.assign(st, { winner: side, why, phase: 'over', deadline: null }); }

/**
 * 무승부 두 번 또는 200수: 판과 포로를 합친 왕 아닌 말 수, 왕의 전진 거리, 추첨 순으로 가린다.
 * 무엇으로 가렸는지를 why 꼬리로 남긴다: why(말 수), why+'-adv'(왕의 전진 거리), why+'-lot'(추첨).
 * 알림과 결과 화면이 같은 까닭을 말하게 하려는 것이다(2026-12-13 ChatGPT 재검수 G-1213-214326 ③: 추첨으로 정해졌는데 "말 수로 가렸다"고 알렸음).
 * 돌려주는 값은 플레이어에게 알릴 말 한 토막이다.
 */
function decideByCount(st, why) {
  const count = (side) => st.cells.filter((p) => p && p.o === side && p.t !== 'K').length + st.hands[side].length;
  const advance = (side) => { const k = st.cells.findIndex((p) => p && p.o === side && p.t === 'K'); return side === 0 ? rowOf(k) : ROWS - 1 - rowOf(k); };
  const byCount = count(0) - count(1);
  if (byCount) { finish(st, byCount > 0 ? 0 : 1, why); return '남은 말 수로'; }
  const byAdvance = advance(0) - advance(1);
  if (byAdvance) { finish(st, byAdvance > 0 ? 0 : 1, why + '-adv'); return '말 수가 같아 왕이 앞으로 나간 거리로'; }
  finish(st, rngOf(st).int(2), why + '-lot');
  return '말 수와 왕의 거리가 모두 같아 추첨으로';
}

export function applyAction(st, pid, a, ctx) {
  const side = st.pids.indexOf(pid);
  if (side < 0) return fail(a.t === 'force' ? '이 게임에는 대신 진행할 일이 없습니다' : '이 게임의 참가자가 아닙니다');
  if (st.phase !== 'play') return fail('대국이 끝났습니다');
  if (a.g !== st.game || a.m !== st.moves) return fail('지난 차례의 입력입니다');
  if (st.turn !== side) return fail('내 차례가 아닙니다');
  if (ctx.now >= st.deadline) return fail('제한시간이 끝났습니다');
  const move = legalMoves(st, side).find((m) => m.t === a.t && m.to === a.to && (a.t === 'move' ? m.from === a.from : m.piece === a.piece));
  if (!move) return fail('둘 수 없는 수입니다');

  let captured = null;
  if (move.t === 'drop') {
    st.hands[side].splice(st.hands[side].indexOf(move.piece), 1);
    st.cells[move.to] = { t: move.piece, o: side };
  } else {
    const piece = st.cells[move.from];
    captured = st.cells[move.to];
    st.cells[move.from] = null;
    if (piece.t === 'P' && rowOf(move.to) === farRow(side)) piece.t = 'H';       // 자가 상대 끝줄에 들어가면 후
    st.cells[move.to] = piece;
    if (captured && captured.t !== 'K') st.hands[side].push(captured.t === 'H' ? 'P' : captured.t);   // 후를 잡으면 자로
  }
  st.last = { ...move, side, cap: captured ? captured.t : null };
  st.moves++;

  if (captured && captured.t === 'K') { finish(st, side, 'capture'); return ok('왕을 잡았습니다'); }
  if (st.entered === 1 - side) { finish(st, 1 - side, 'entry'); return ok(); }     // 상대 왕이 끝줄에서 한 수를 버텼다
  if (move.t === 'move' && st.cells[move.to].t === 'K' && rowOf(move.to) === farRow(side)) st.entered = side;

  st.turn = 1 - side;
  st.deadline = ctx.now + st.cfg.turnMs;
  const key = posKey(st);
  st.reps[key] = (st.reps[key] || 0) + 1;
  if (st.reps[key] >= 3) {                                                          // 같은 판·같은 차례·같은 포로가 세 번
    st.draws++;
    // 두 번째 무승부면 여기서 승패가 정해진다. 그때는 "무승부"라고만 알리면 틀린 말이 되므로 알림을 나눈다(2026-12-13 ChatGPT 검수 G-1213-203904).
    if (st.draws >= st.cfg.drawLimit) { const how = decideByCount(st, 'draws'); return ok(`같은 모양이 세 번 나와 무승부입니다. 무승부가 두 번이라 ${how} 승패를 가렸습니다`); }
    newGame(st, ctx.now, true);
    return ok('같은 모양이 세 번 나와 무승부입니다');
  }
  if (st.moves >= st.cfg.maxMoves) { decideByCount(st, 'moves'); return ok(); }
  if (!legalMoves(st, st.turn).length) finish(st, side, 'stuck');                   // 둘 수 없는 쪽이 진다
  return ok();
}

export function timers(st) {
  return st.phase === 'play' ? [{ id: `m${st.game}.${st.moves}`, at: st.deadline }] : [];
}

export function onTimer(st, id) {
  if (st.phase === 'play' && id === `m${st.game}.${st.moves}`) finish(st, 1 - st.turn, 'time');   // 90초를 넘기면 패배
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  return {
    phase: st.phase, pids: st.pids, names: st.names, game: st.game, turn: st.turn, moves: st.moves, deadline: st.deadline,
    cells: st.cells, hands: st.hands, entered: st.entered, last: st.last, draws: st.draws, winner: st.winner, why: st.why,
  };
}

export function playerView(st, pid) { return { side: st.pids.indexOf(pid) }; }

export const isOver = (st) => st.phase === 'over';

const WHY = { capture: '왕을 잡음', entry: '왕이 끝줄에서 한 수를 버팀', time: '상대 시간 초과', stuck: '상대가 둘 수 없음', draws: '무승부 2회 뒤 말 수 비교', moves: '200수 뒤 말 수 비교', 'draws-adv': '무승부 2회 뒤 왕의 전진 거리 비교', 'moves-adv': '200수 뒤 왕의 전진 거리 비교', 'draws-lot': '무승부 2회 뒤 추첨', 'moves-lot': '200수 뒤 추첨' };

export function getResult(st) {
  const win = st.pids[st.winner], lose = st.pids[1 - st.winner];
  return {
    rankings: [
      { ids: [win], name: st.names[win], rank: 1, label: `승리 (${WHY[st.why] || st.why})` },
      { ids: [lose], name: st.names[lose], rank: 2, label: '패배' },
    ],
    unranked: [], eliminated: [lose], rewards: [], note: `${st.game}판 ${st.moves}수`,
  };
}
