// 레이저 장기 (매뉴얼 32) 규칙.
// 8×8 판에서 내 말 하나를 한 칸 옮기거나 90도 돌리면 내 발사대에서 빛이 나간다.
// 빛은 거울에 꺾이고, 거울이 없는 면에 맞은 기사는 사라진다. 왕이 빛에 맞으면 그 왕의 주인이 진다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'laser-janggi', name: '레이저 장기', kind: 'duel', source: '매뉴얼 32',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '말을 옮기거나 돌릴 때마다 내 발사대에서 빛이 나갑니다. 왕이 빛에 맞은 사람이 집니다.',
  rules: [
    '내 차례에 말 하나를 옆 칸으로 옮기거나 제자리에서 돌립니다. 그러면 바로 빛이 나갑니다.',
    '빛은 거울을 만나면 꺾이거나 되돌아갑니다. 거울이 없는 면에 맞은 기사는 누구 것이든 사라집니다.',
    '분기 말은 빛을 둘로 나눕니다.',
    '내가 쏜 빛에 내 왕이 맞아도 집니다. 한 수 60초를 넘겨도 집니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '8×8 판에서 각자 발사대 1개, 왕 1개, 분기 말 1개, 삼각 기사 5개, 사각 기사 2개로 합니다. 모든 말이 공개이고 첫 차례는 추첨입니다.',
    '내 차례에는 내 말 하나를 옆 빈칸(대각선 포함)으로 한 칸 옮기거나, 제자리에서 90도 돌립니다. 발사대는 옮길 수 없고 판 안쪽 두 방향으로만 돌립니다. 왕은 돌릴 수 없습니다.',
    '옮기거나 돌리면 바로 내 발사대에서 빛이 나갑니다. 빛은 곧게 가다가 거울을 만나면 꺾이고, 판 밖으로 나가거나 말에 막히면 끝납니다.',
    '삼각 기사는 거울 두 면 중 한쪽으로 들어온 빛을 다른 쪽으로 내보내고, 사각 기사는 거울 한 면으로 들어온 빛을 되돌려 보냅니다. 거울이 없는 면에 빛을 맞은 기사는 누구 것이든 사라집니다.',
    '분기 말은 빛을 둘로 나눕니다(곧게 가는 빛과 꺾이는 빛). 분기 말과 발사대는 맞아도 사라지지 않습니다.',
    '왕이 빛에 맞으면 그 왕의 주인이 집니다(내가 쏜 빛에 맞아도). 한 수는 60초이고, 넘기면 집니다.',
    '두 왕이 한꺼번에 맞으면 선을 바꿔 한 번 다시 합니다. 다시 한 판에서도 그러거나 한 판이 120수가 되면, 남은 기사(삼각·사각)가 많은 사람이 이기고 같으면 추첨합니다.',
  ],
};

// turnMs: 한 수 60초(매뉴얼). showMs: 두 왕이 함께 맞은 판을 보여 주고 다시 시작하기까지의 시간(매뉴얼에 없어 정한 값).
// maxPlies: 한 판의 수 한도(두 사람의 수를 합쳐서). rematches: 두 왕이 함께 맞았을 때 다시 하는 횟수.
const DEFAULTS = { turnMs: 60000, showMs: 12000, maxPlies: 120, rematches: 1 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export const N = 8;
const COLS = 'ABCDEFGH';
// 방향 번호: 0 북(위), 1 동(오른쪽), 2 남(아래), 3 서(왼쪽). 값은 [열 변화, 행 변화]. 열은 A~H(왼쪽에서 오른쪽), 행은 1~8(아래에서 위).
export const DIRS = [[0, 1], [1, 0], [0, -1], [-1, 0]];
export const cellName = (i) => COLS[i % N] + (Math.floor(i / N) + 1);
/** 칸 이름('A1')을 번호로. 없는 이름이면 -1. */
export function cellOf(name) {
  if (typeof name !== 'string' || name.length !== 2) return -1;
  const c = COLS.indexOf(name[0]), r = '12345678'.indexOf(name[1]);
  return c < 0 || r < 0 ? -1 : r * N + c;
}

// 말: { o: 주인(0 검은 편·아래, 1 흰 편·위), t: 종류, d: 방향 }
//  L 발사대: d는 쏘는 방향. 검은 편은 북·동, 흰 편은 남·서 사이에서만 돌린다(판 안쪽).
//  K 왕: 방향이 없다(d는 0).
//  S 분기 말: d 0은 '/', 1은 '╲' 기울기.
//  T 삼각 기사: d와 그다음 방향(시계 방향)의 두 면에 거울이 있다. 0 북동, 1 남동, 2 남서, 3 북서.
//  Q 사각 기사: d 쪽 한 면에 거울이 있다.
const LASER_DIRS = [[0, 1], [2, 3]];
// 분기 말에서 꺾이는 방향(나아가던 방향 → 꺾인 뒤의 방향). '/'는 북↔동·남↔서로, '╲'는 북↔서·남↔동으로 나아가는 방향이 바뀐다.
// 매뉴얼의 말로는 들어온 면과 나가는 면이 '/'는 북↔서·남↔동, '╲'는 북↔동·남↔서인 것과 같다.
const BEND = [[1, 0, 3, 2], [3, 2, 1, 0]];

// 매뉴얼 32의 시작 배치(검은 편). 흰 편은 판 가운데를 기준으로 180도 돌린 자리와 방향이다.
// A1 발사대 동, A4 왕, H1 분기 ╲, 삼각 H7 북서·A6 북동·D5 북동·D4 남동·E1 북서, 사각 A3·A5 동.
const START = [['A1', 'L', 1], ['A4', 'K', 0], ['H1', 'S', 1], ['H7', 'T', 3], ['A6', 'T', 0], ['D5', 'T', 0], ['D4', 'T', 1], ['E1', 'T', 3], ['A3', 'Q', 1], ['A5', 'Q', 1]];
const half = (p) => (p.t === 'K' || p.t === 'S' ? p.d : (p.d + 2) % 4);   // 180도 돌린 방향(왕은 방향이 없고 분기 말의 기울기는 그대로다)
export function startCells() {
  const cells = Array(N * N).fill(null);
  for (const [name, t, d] of START) {
    const i = cellOf(name);
    cells[i] = { o: 0, t, d };
    cells[N * N - 1 - i] = { o: 1, t, d: half({ t, d }) };
  }
  return cells;
}

/** 판 위에 남은 기사(삼각·사각) 수: [검은 편, 흰 편]. */
export const knights = (cells) => [0, 1].map((side) => cells.filter((p) => p && p.o === side && (p.t === 'T' || p.t === 'Q')).length);

/** 그 말을 90도 돌린 뒤의 방향. cw: 시계 방향인가. 발사대는 두 방향을 오가고 분기 말은 기울기가 바뀐다(어느 쪽으로 돌려도 같다). */
export function turned(p, cw) {
  if (p.t === 'L') { const [a, b] = LASER_DIRS[p.o]; return p.d === a ? b : a; }
  if (p.t === 'S') return 1 - p.d;
  return (p.d + (cw ? 1 : 3)) % 4;
}

/**
 * side의 발사대에서 빛을 쏜다. 판(cells)은 건드리지 않는다.
 * 모든 가지를 쏘는 순간의 같은 판에서 따라가고(맞은 말도 그 발사가 끝날 때까지는 자리에 있다), 같은 칸을 같은 방향으로 다시 지나게 되면 그 가지를 닫는다.
 * segs: 빛이 지나간 곧은 구간들 [열, 행, 열, 행](0부터. 판 밖으로 나간 구간은 판 밖 한 칸까지). hits: 맞아서 사라지는 기사의 칸. kings: 맞은 왕의 주인.
 */
export function trace(cells, side) {
  const start = cells.findIndex((p) => p && p.t === 'L' && p.o === side);
  const seen = new Set(), hits = new Set(), kings = new Set();
  const segs = [];
  const stack = [{ c: start % N, r: Math.floor(start / N), d: cells[start].d }];
  while (stack.length) {
    let { c, r, d } = stack.pop();
    let fc = c, fr = r;                                                 // 지금 곧게 가는 구간이 시작한 칸
    for (;;) {
      c += DIRS[d][0]; r += DIRS[d][1];
      if (c < 0 || c >= N || r < 0 || r >= N) { segs.push([fc, fr, c, r]); break; }    // 판 밖으로 나감
      const i = r * N + c, key = i * 4 + d;
      if (seen.has(key)) { segs.push([fc, fr, c, r]); break; }          // 같은 칸·같은 방향을 다시 만남
      seen.add(key);
      const p = cells[i];
      if (!p) continue;
      segs.push([fc, fr, c, r]); fc = c; fr = r;
      const face = (d + 2) % 4;                                         // 빛이 들어온 면
      if (p.t === 'L') break;                                           // 발사대에 닿은 가지는 끝
      if (p.t === 'K') { kings.add(p.o); break; }
      if (p.t === 'S') { stack.push({ c, r, d: BEND[p.d][d] }); continue; }   // 꺾인 가지는 따로 따라가고, 이 가지는 그대로 지나간다
      if (p.t === 'T') {
        const other = (p.d + 1) % 4;
        if (face === p.d) { d = other; continue; }
        if (face === other) { d = p.d; continue; }
      } else if (face === p.d) { d = face; continue; }                  // 사각: 거울 면이면 온 길로 되돌아간다
      hits.add(i); break;                                               // 거울이 없는 면: 그 기사는 사라지고 가지는 끝
    }
  }
  return { segs, hits: [...hits].sort((a, b) => a - b), kings: [...kings].sort() };
}

/**
 * side가 a(옮기기 또는 돌리기)를 두고 빛을 쏜 결과. cells는 건드리지 않는다. 둘 수 없으면 { error }.
 * 돌려주는 것: cells(맞은 기사를 치운 뒤의 판), beam(빛), removed(사라진 기사들 { i, o, t, d }).
 */
export function tryAction(cells, side, a) {
  let next;
  if (a.t === 'move') {
    const from = cellOf(a.from), to = cellOf(a.to);
    const p = from < 0 ? null : cells[from];
    if (!p || p.o !== side) return { error: '내 말을 골라 주세요' };
    if (p.t === 'L') return { error: '발사대는 옮길 수 없습니다' };
    if (to < 0) return { error: '옮길 칸을 골라 주세요' };
    const far = Math.max(Math.abs((to % N) - (from % N)), Math.abs(Math.floor(to / N) - Math.floor(from / N)));
    if (far !== 1) return { error: '바로 옆 칸(대각선 포함)으로 한 칸만 옮길 수 있습니다' };
    if (cells[to]) return { error: '빈칸으로만 옮길 수 있습니다' };
    next = cells.slice(); next[to] = p; next[from] = null;
  } else if (a.t === 'turn') {
    const at = cellOf(a.at);
    const p = at < 0 ? null : cells[at];
    if (!p || p.o !== side) return { error: '내 말을 골라 주세요' };
    if (p.t === 'K') return { error: '왕은 돌릴 수 없습니다' };
    if ((p.t === 'T' || p.t === 'Q') && typeof a.cw !== 'boolean') return { error: '돌릴 방향을 골라 주세요' };
    next = cells.slice(); next[at] = { ...p, d: turned(p, a.cw === true) };
  } else return { error: '알 수 없는 입력입니다' };
  const beam = trace(next, side);
  const removed = beam.hits.map((i) => ({ i, ...next[i] }));
  for (const i of beam.hits) next[i] = null;
  return { cells: next, beam, removed };
}

/** side가 둘 수 있는 모든 수. */
export function legalActions(cells, side) {
  const out = [];
  cells.forEach((p, i) => {
    if (!p || p.o !== side) return;
    const c = i % N, r = Math.floor(i / N);
    if (p.t !== 'L') {
      for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
        const nc = c + dc, nr = r + dr;
        if ((!dr && !dc) || nc < 0 || nc >= N || nr < 0 || nr >= N || cells[nr * N + nc]) continue;
        out.push({ t: 'move', from: cellName(i), to: cellName(nr * N + nc) });
      }
    }
    if (p.t === 'T' || p.t === 'Q') out.push({ t: 'turn', at: cellName(i), cw: true }, { t: 'turn', at: cellName(i), cw: false });
    else if (p.t !== 'K') out.push({ t: 'turn', at: cellName(i), cw: true });
  });
  return out;
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  Object.assign(st, {
    cfg: { turnMs: cfg.turnMs, showMs: cfg.showMs, maxPlies: cfg.maxPlies, rematches: cfg.rematches },
    pids: players.map((p) => p.id), names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    lead0: rngOf(st).pick([0, 1]),                                     // 첫 판의 선(추첨). 첫 번째 사람이 검은 편(아래), 두 번째 사람이 흰 편(위)
    gameNo: 0, cells: [], lead: 0, cur: null, ply: 0, last: null, res: null, history: [],
    phase: 'play', deadline: null, winner: null,
  });
  startGame(st, now);
  return st;
}

/** 새 판을 연다. 두 왕이 함께 맞아 다시 하는 판은 선이 바뀐다. */
function startGame(st, now) {
  st.gameNo++;
  st.lead = (st.lead0 + st.gameNo - 1) % 2;
  Object.assign(st, { cells: startCells(), cur: st.lead, ply: 0, last: null, res: null, phase: 'play', deadline: now + st.cfg.turnMs });
}

/**
 * 한 판을 끝낸다. win: 이긴 쪽(0·1). 두 왕이 함께 맞아 다시 해야 하면 null.
 * why: 'king'(왕이 빛에 맞음), 'time'(시간 초과), 'both'(두 왕이 함께 맞음), 'plies'(수 한도). decided: 기사 수로 가렸으면 'count', 추첨이면 'lot'.
 */
function finish(st, win, why, now, more = {}) {
  st.res = { no: st.gameNo, win, why, decided: null, by: null, auto: false, count: knights(st.cells), plies: st.ply, ...more };
  st.history.push(st.res);
  if (win === null) Object.assign(st, { phase: 'show', cur: null, deadline: now + st.cfg.showMs });
  else Object.assign(st, { phase: 'over', winner: win, cur: null, deadline: null });
}

/** 남은 기사 수로 가리고, 같으면 추첨한다. */
function decide(st, why, now, more) {
  const [a, b] = knights(st.cells);
  if (a !== b) finish(st, a > b ? 0 : 1, why, now, { ...more, decided: 'count' });
  else finish(st, rngOf(st).pick([0, 1]), why, now, { ...more, decided: 'lot' });
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                              // 공용 화면의 "대신 진행"
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');
    if (st.phase === 'play') { finish(st, 1 - st.cur, 'time', now, { auto: true }); return ok('시간 초과로 처리했습니다'); }
    if (st.phase === 'show') { startGame(st, now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  const side = st.pids.indexOf(pid);
  if (side < 0) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase !== 'play') return fail('지금은 둘 수 없습니다');
  if (a.g !== st.gameNo || a.n !== st.ply) return fail('지난 차례의 입력입니다');
  if (side !== st.cur) return fail('내 차례가 아닙니다');
  if (now >= st.deadline) return fail('제한시간이 끝났습니다');
  const r = tryAction(st.cells, side, a);
  if (r.error) return fail(r.error);

  // 방금 둔 수: p는 움직인 말의 종류. 돌린 수의 cw는 시계 방향인지(발사대와 분기 말은 어느 쪽이든 같아서 null)
  st.last = a.t === 'move'
    ? { side, t: 'move', p: st.cells[cellOf(a.from)].t, from: cellOf(a.from), to: cellOf(a.to), beam: r.beam, removed: r.removed }
    : { side, t: 'turn', p: st.cells[cellOf(a.at)].t, at: cellOf(a.at), cw: typeof a.cw === 'boolean' && 'TQ'.includes(st.cells[cellOf(a.at)].t) ? a.cw : null, beam: r.beam, removed: r.removed };
  st.cells = r.cells;
  st.ply++;
  const kings = r.beam.kings;
  if (kings.length === 2) {                                           // 두 왕이 한꺼번에 맞음: 한 번은 선을 바꿔 다시 하고, 그다음에는 기사 수와 추첨으로 가린다
    const again = st.history.filter((h) => h.why === 'both').length < st.cfg.rematches;
    if (again) finish(st, null, 'both', now, { by: side }); else decide(st, 'both', now, { by: side });
    return ok();
  }
  if (kings.length === 1) { finish(st, 1 - kings[0], 'king', now, { by: side }); return ok(); }
  if (st.ply >= st.cfg.maxPlies) { decide(st, 'plies', now, { by: side }); return ok(); }
  Object.assign(st, { cur: 1 - side, deadline: now + st.cfg.turnMs });
  return ok();
}

const timerId = (st) => (st.phase === 'play' ? `t${st.gameNo}.${st.ply}` : `s${st.gameNo}`);

export function timers(st) { return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }]; }

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  if (st.phase === 'play') finish(st, 1 - st.cur, 'time', ctx.now);     // 60초를 넘기면 패배
  else startGame(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

/** 판과 말의 방향은 모두 공개한다. */
export function publicView(st) {
  return {
    phase: st.phase, gameNo: st.gameNo, ply: st.ply, maxPlies: st.cfg.maxPlies,
    pids: st.pids, names: st.names, lead: st.lead, cur: st.cur, deadline: st.deadline,
    cells: st.cells, last: st.last, res: st.res, history: st.history, winner: st.winner,
  };
}

export function playerView(st, pid) {
  const side = st.pids.indexOf(pid);
  return { side: side < 0 ? null : side };
}

export const isOver = (st) => st.phase === 'over';

/** 끝난 판을 이긴 사람 쪽에서 한마디로. */
export function reasonOf(res) {
  if (res.why === 'time') return '상대 시간 초과';
  if (res.why === 'king') return res.by === res.win ? '상대 왕을 맞힘' : '상대가 자기 왕을 맞힘';
  const head = res.why === 'both' ? '두 왕이 다시 함께 맞아' : `${res.plies}수가 되어`;
  return res.decided === 'lot' ? `${head} 추첨` : `${head} 남은 기사 수 ${res.count[res.win]} 대 ${res.count[1 - res.win]}`;
}

export function getResult(st) {
  const w = st.winner, l = 1 - w;
  const win = st.pids[w], lose = st.pids[l];
  const again = st.history.length > 1;
  return {
    rankings: [
      { ids: [win], name: st.names[win], rank: 1, label: `승리 (${reasonOf(st.res)})` },
      { ids: [lose], name: st.names[lose], rank: 2, label: '패배' },
    ],
    unranked: [], eliminated: [lose], rewards: [], note: `${again ? '두 왕이 함께 맞아 다시 한 판 · ' : ''}${st.res.plies}수`,
  };
}
