// 헥사곤 (매뉴얼 20, 데블스 플랜 시즌 1 결승 2경기) 규칙.
// 육각형 판의 숫자 19개를 30초 동안 외운다. 숫자가 가려진 뒤 목표 합이 나오면,
// 한 줄로 붙은 세 칸의 합이 목표가 되는 곳을 먼저 버저를 누른 사람이 글자 세 개로 답한다.

import { BOARDS } from './hexagon.boards.js';
import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'hexagon', name: '헥사곤', kind: 'duel', source: '매뉴얼 20',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: true,
  summary: '숫자를 외운 뒤, 한 줄로 붙은 세 칸의 합이 목표가 되는 곳을 먼저 찾으세요.',
  rules: [
    '숫자 19개를 30초 동안 외웁니다. 그 뒤 숫자는 글자로 가려지고 목표 합이 나옵니다.',
    '한 줄로 붙은 세 칸의 합이 목표인 곳을 찾으면 버저를 누르고, 10초 안에 세 칸을 고릅니다.',
    '맞으면 +1점입니다. 틀리거나, 이미 나온 줄이거나, 10초를 넘기면 −1점입니다.',
    '열 판을 해서 점수가 높은 쪽이 이깁니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '육각형 판의 숫자 19개를 30초 동안 외웁니다. 30초가 지나면 숫자가 글자(A~S)로 가려지고, 그때 목표 합이 나옵니다.',
    '가로나 대각선으로 한 줄로 붙은 세 칸의 합이 목표가 되는 곳을 찾으면 버저를 누릅니다. 먼저 누른 사람이 10초 안에 세 칸을 고릅니다.',
    '합이 목표와 같고 아직 아무도 답하지 않은 줄이면 +1점입니다. 합이 다르거나, 이미 나온 줄이거나, 한 줄이 아니거나, 10초를 넘기면 −1점입니다.',
    '정답이 몇 개인지와 이미 나온 줄의 목록은 보여 주지 않습니다. 방금 나온 답 하나만 잠깐 보입니다.',
    '정답이 모두 나오거나, 마지막 버저 뒤 90초 동안 아무도 누르지 않으면 그 판을 닫습니다. 숫자를 가리고 5분이 지나면 버저를 더 누를 수 없습니다. 그 전에 누른 사람은 5분이 지나도 10초 안에 답할 수 있습니다.',
    '새 판으로 열 판을 하고 점수가 높은 쪽이 이깁니다. 동점이면 연장 판을 합니다.',
  ],
};

const DEFAULTS = { memoMs: 30000, nameMs: 10000, silenceMs: 90000, boardMs: 300000, mainBoards: 10, extBoards: 2, gapMs: 6000 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export const LETTERS = 'ABCDEFGHIJKLMNOPQRS';

/** 칸 19개의 자리. r은 줄(-2~2), q는 그 줄 안의 자리다. 위부터 3·4·5·4·3칸, 왼쪽부터 번호(0~18)가 붙는다. */
export const CELLS = (() => {
  const out = [];
  for (let r = -2; r <= 2; r++) for (let q = Math.max(-2, -2 - r); q <= Math.min(2, 2 - r); q++) out.push({ q, r });
  return out;
})();
const cellAt = (q, r) => CELLS.findIndex((c) => c.q === q && c.r === r);

/** 한 줄로 붙은 세 칸 27줄(가로, 오른쪽 아래 대각, 왼쪽 아래 대각 각 9줄). 칸 번호를 오름차순으로 묶었다. */
export const LINES = (() => {
  const out = [];
  for (const [dq, dr] of [[1, 0], [0, 1], [-1, 1]]) {
    CELLS.forEach((c, i) => {
      const j = cellAt(c.q + dq, c.r + dr), k = cellAt(c.q + 2 * dq, c.r + 2 * dr);
      if (j >= 0 && k >= 0) out.push([i, j, k].sort((x, y) => x - y));
    });
  }
  return out;
})();
const keyOf = (cells) => cells.slice().sort((x, y) => x - y).join('-');
const LINE_KEYS = new Set(LINES.map(keyOf));
export const lettersOf = (key) => key.split('-').map((i) => LETTERS[Number(i)]).join('·');

/** 합이 목표가 되는 줄을 전부 찾는다. 칸 번호를 오름차순으로 묶은 목록. */
export function findLines(nums, target) {
  return LINES.filter((line) => line.reduce((sum, i) => sum + nums[i], 0) === target);
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { memoMs: cfg.memoMs, nameMs: cfg.nameMs, silenceMs: cfg.silenceMs, boardMs: cfg.boardMs, mainBoards: cfg.mainBoards, extBoards: cfg.extBoards, gapMs: cfg.gapMs },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    mode: 'main', extLeft: cfg.extBoards, bi: -1,
    score: Object.fromEntries(pids.map((id) => [id, 0])),          // 보너스 피스가 같을 때의 매뉴얼 규칙대로 0대0에서 시작한다
    board: null, lines: [], found: [], phase: 'gap', turn: null,
    deadline: null, memoUntil: null, silenceUntil: null, boardEnd: null, gapUntil: null,
    call: null, log: [], last: null, winner: null, byLot: false,
  });
  openBoard(st, now);
  return st;
}

const other = (st, id) => st.pids.find((x) => x !== id);

function openBoard(st, now) {
  st.bi++;
  const board = BOARDS[st.bi % BOARDS.length];
  Object.assign(st, {
    board: { n: board.n, nums: board.nums, target: board.target }, lines: findLines(board.nums, board.target).map(keyOf), found: [],
    phase: 'memo', turn: null, deadline: null, memoUntil: now + st.cfg.memoMs, silenceUntil: null, boardEnd: null, gapUntil: null, call: null, log: [],
  });
}

function hide(st, now) {                                             // 숫자를 가리고 목표를 공개한다
  Object.assign(st, { phase: 'open', memoUntil: null, silenceUntil: now + st.cfg.silenceMs, boardEnd: now + st.cfg.boardMs });
}

function finish(st, winner, byLot = false) {
  st.last = { n: st.board.n, nums: st.board.nums, target: st.board.target, lines: st.lines, found: st.found, log: st.log, why: 'over' };
  Object.assign(st, { winner, byLot, phase: 'over', turn: null, deadline: null, memoUntil: null, silenceUntil: null, boardEnd: null, gapUntil: null });
}

function gap(st, now) { Object.assign(st, { phase: 'gap', turn: null, deadline: null, silenceUntil: null, boardEnd: null, gapUntil: now + st.cfg.gapMs }); }

function closeBoard(st, now, why) {
  const [a, b] = st.pids;
  const tied = st.score[a] === st.score[b];
  const lead = st.score[a] > st.score[b] ? a : b;
  if (st.mode === 'sudden') return finish(st, rngOf(st).pick(st.pids), true);      // 한 판 승부에서 양쪽 다 침묵: 추첨
  st.last = { n: st.board.n, nums: st.board.nums, target: st.board.target, lines: st.lines, found: st.found, log: st.log, why };
  if (st.mode === 'main') {
    if (st.bi + 1 < st.cfg.mainBoards) return gap(st, now);
    if (!tied) return finish(st, lead);
    st.mode = st.extLeft > 0 ? 'ext' : 'sudden';
    return gap(st, now);
  }
  if (!tied) return finish(st, lead);                                              // 연장 판에서 갈림
  st.extLeft--;
  if (st.extLeft <= 0) st.mode = 'sudden';                                         // 두 연장도 동점: 다음 판에서 오답 즉패, 정답 즉승
  gap(st, now);
}

/** 답 하나를 채점한다. kind: hit(정답), wrong(합이 다름), dup(이미 나온 줄), noline(한 줄이 아님), late(10초 초과). */
function settle(st, pid, kind, key, now) {
  const delta = kind === 'hit' ? 1 : -1;
  st.score[pid] += delta;
  if (kind === 'hit') st.found.push(key);
  const entry = { id: pid, kind, delta, ...(key ? { key } : {}) };
  st.call = entry;
  st.log.push(entry);
  if (st.mode === 'sudden') return finish(st, kind === 'hit' ? pid : other(st, pid));   // 정답 즉승, 오답 즉패
  st.turn = null; st.deadline = null;
  if (st.found.length === st.lines.length) return closeBoard(st, now, 'all');           // 정답이 모두 나왔다
  if (now >= st.boardEnd) return closeBoard(st, now, 'time');                           // 답하는 사이에 5분이 지났다
  st.phase = 'open';
}

export function applyAction(st, pid, a, ctx) {
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    if (st.phase !== 'gap') return fail('지금은 대신 진행할 일이 없습니다');
    openBoard(st, ctx.now);
    return ok();
  }
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (a.b !== st.bi) return fail('지난 판의 입력입니다');
  if (a.t === 'buzz') {
    if (st.phase !== 'open') return fail(st.phase === 'name' ? '상대가 먼저 눌렀습니다' : '지금은 누를 수 없습니다');
    Object.assign(st, { phase: 'name', turn: pid, deadline: ctx.now + st.cfg.nameMs, silenceUntil: ctx.now + st.cfg.silenceMs });
    return ok();
  }
  if (a.t === 'name') {
    if (st.phase !== 'name') return fail('먼저 버저를 눌러 주세요');
    if (st.turn !== pid) return fail('내 차례가 아닙니다');
    if (ctx.now >= st.deadline) return fail('제한시간이 끝났습니다');
    const cells = Array.isArray(a.cells) ? a.cells : [];
    if (cells.length !== 3 || new Set(cells).size !== 3 || !cells.every((i) => Number.isInteger(i) && i >= 0 && i < 19)) return fail('서로 다른 세 칸을 골라 주세요');
    const key = keyOf(cells);
    const kind = !LINE_KEYS.has(key) ? 'noline' : st.found.includes(key) ? 'dup' : st.lines.includes(key) ? 'hit' : 'wrong';
    settle(st, pid, kind, key, ctx.now);
    const text = { hit: '정답! +1점', wrong: '합이 다릅니다. −1점', dup: '이미 나온 줄입니다. −1점', noline: '한 줄로 붙은 세 칸이 아닙니다. −1점' }[kind];
    return kind === 'hit' ? ok(text) : { ok: true, note: text, bad: true };
  }
  return fail('알 수 없는 입력입니다');
}

export function timers(st) {
  if (st.phase === 'gap') return [{ id: 'gap' + st.bi, at: st.gapUntil }];
  if (st.phase === 'memo') return [{ id: 'memo' + st.bi, at: st.memoUntil }];
  if (st.phase === 'name') return [{ id: `name${st.bi}.${st.deadline}`, at: st.deadline }];
  if (st.phase === 'open') return [{ id: `quiet${st.bi}.${st.silenceUntil}`, at: st.silenceUntil }, { id: 'board' + st.bi, at: st.boardEnd }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'gap') { if (id === 'gap' + st.bi) openBoard(st, ctx.now); return; }
  if (st.phase === 'memo') { if (id === 'memo' + st.bi) hide(st, ctx.now); return; }
  if (st.phase === 'name') { if (id === `name${st.bi}.${st.deadline}`) settle(st, st.turn, 'late', null, ctx.now); return; }   // 10초 안에 못 고르면 −1
  if (st.phase !== 'open') return;
  if (id === 'board' + st.bi) return closeBoard(st, ctx.now, 'time');              // 한 판 최장 5분
  if (id === `quiet${st.bi}.${st.silenceUntil}`) closeBoard(st, ctx.now, 'silence');   // 마지막 버저 뒤 90초 침묵
}

export function shiftTime(st, ms) {
  for (const k of ['deadline', 'memoUntil', 'silenceUntil', 'boardEnd', 'gapUntil']) if (st[k]) st[k] += ms;
}

export function publicView(st) {
  const live = st.phase === 'memo' || st.phase === 'open' || st.phase === 'name';
  return {
    phase: st.phase, mode: st.mode, boardNo: st.bi + 1, mainBoards: st.cfg.mainBoards, bi: st.bi, n: st.board.n,
    pids: st.pids, names: st.names, turn: st.turn, deadline: st.deadline, memoUntil: st.memoUntil, silenceUntil: st.silenceUntil, boardEnd: st.boardEnd, gapUntil: st.gapUntil,
    nameMs: st.cfg.nameMs,
    nums: st.phase === 'memo' ? st.board.nums : null,            // 숫자는 외우는 30초 동안에만 나간다
    target: live && st.phase !== 'memo' ? st.board.target : null, // 목표는 숫자를 가린 뒤에만 나간다
    call: live ? st.call : null,                                  // 방금 나온 답 하나. 정답 개수와 이미 나온 줄의 목록은 판이 닫힐 때까지 숨긴다
    score: st.score, last: live ? null : st.last,
    winner: st.winner, byLot: st.byLot,
  };
}

export function playerView(st, pid) { return { me: pid }; }

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const loser = other(st, st.winner);
  return {
    rankings: [
      { ids: [st.winner], name: st.names[st.winner], rank: 1, label: `${st.score[st.winner]}점${st.byLot ? ' (추첨 승)' : ''}` },
      { ids: [loser], name: st.names[loser], rank: 2, label: `${st.score[loser]}점` },
    ],
    unranked: [], eliminated: [loser], rewards: [], note: `${st.bi + 1}판 진행`,
  };
}
