// 결! 합! (매뉴얼 31, 지니어스 시즌 2 방식) 규칙.
// 아홉 장에서 세 속성이 각각 "모두 같거나 모두 다른" 세 장(합)을 찾는다. 남은 합이 없을 때 "결"을 외치면 3점.

import { BOARDS } from './gyeol-hap.boards.js';
import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'gyeol-hap', name: '결! 합!', kind: 'duel', source: '매뉴얼 31',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '그림 세 장의 모양, 도형 색, 배경 색이 각각 셋 다 같거나 셋 다 다르면 합입니다.',
  rules: [
    '그림 아홉 장에서 합이 되는 세 장을 찾습니다. 모양, 도형 색, 배경 색을 하나씩 따로 봅니다.',
    '세 가지 모두에서 세 장이 다 같거나 다 달라야 합입니다. 두 장만 같은 것이 하나라도 있으면 합이 아닙니다.',
    '내 차례 10초 안에 합을 외치고 세 장을 고릅니다. 새 합이면 +1점, 틀리거나 이미 나온 합이면 −1점입니다.',
    '남은 합이 없다고 보면 결을 외칩니다. 맞으면 +3점으로 판이 끝나고, 합이 남아 있으면 −1점입니다.',
    '자신 없으면 패스합니다. 열 판을 해서 점수가 높은 쪽이 이깁니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '그림 아홉 장(1~9번)을 함께 봅니다. 그림마다 모양(원·삼각형·사각형), 도형 색(파랑·빨강·노랑), 배경 색(흰·회색·검정)이 있습니다.',
    '합은 그림 세 장입니다. 모양, 도형 색, 배경 색을 하나씩 따로 보고, 세 가지 각각에서 세 장이 다 같거나 다 달라야 합니다. 두 장만 같은 것이 하나라도 있으면 합이 아닙니다.',
    '예: 모양 사각형·사각형·사각형(다 같음), 도형 색 파랑·노랑·빨강(다 다름), 배경 흰·회색·검정(다 다름)이면 합입니다. 배경이 흰·흰·검정이면 두 장만 같아서 합이 아닙니다.',
    '번갈아 차례를 갖습니다. 자기 차례 10초 안에 합이나 결을 외치고, 합을 외쳤으면 5초 안에 세 번호를 고릅니다.',
    '10초 안에 외치지 않거나 패스를 누르면 점수 없이 상대 차례로 넘어갑니다.',
    '새 합이면 +1점, 틀리거나 이미 나온 합이거나 번호를 못 고르면 −1점입니다. 맞힌 그림은 치우지 않습니다.',
    '결은 "남은 합이 없다"는 선언입니다. 맞으면 +3점으로 판이 끝나고, 남아 있으면 −1점입니다.',
    '여섯 차례 연속으로 아무도 외치지 않으면 그 판을 끝냅니다. 한 판은 길어도 5분입니다.',
    '열 판을 하고 점수가 높은 쪽이 이깁니다. 동점이면 연장 판을 합니다.',
  ],
};

const DEFAULTS = { turnMs: 10000, nameMs: 5000, boardMs: 300000, passLimit: 6, mainBoards: 10, extBoards: 2, gapMs: 6000 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

/** 아홉 장에서 가능한 합을 전부 찾는다. 번호(1~9)를 오름차순으로 묶은 목록. */
export function findSets(tiles) {
  const out = [];
  for (let i = 0; i < 9; i++) for (let j = i + 1; j < 9; j++) for (let k = j + 1; k < 9; k++) {
    if (isSet(tiles[i], tiles[j], tiles[k])) out.push([i + 1, j + 1, k + 1]);
  }
  return out;
}
export function isSet(a, b, c) {
  for (let d = 0; d < 3; d++) {
    const same = a[d] === b[d] && b[d] === c[d];
    const diff = a[d] !== b[d] && b[d] !== c[d] && a[d] !== c[d];
    if (!same && !diff) return false;
  }
  return true;
}
const keyOf = (cards) => cards.slice().sort((x, y) => x - y).join('-');

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { turnMs: cfg.turnMs, nameMs: cfg.nameMs, boardMs: cfg.boardMs, passLimit: cfg.passLimit, mainBoards: cfg.mainBoards, extBoards: cfg.extBoards, gapMs: cfg.gapMs },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    first: rngOf(st).pick(pids),                          // 첫 차례 공개 추첨. 다음 판부터 한 자리씩 넘긴다
    mode: 'main', extLeft: cfg.extBoards, bi: -1,
    score: Object.fromEntries(pids.map((id) => [id, 0])),
    board: null, sets: [], found: [], turn: null, phase: 'gap', deadline: null, boardEnd: null, gapUntil: null, passes: 0,
    log: [], last: null, winner: null, byLot: false,
  });
  openBoard(st, now);
  return st;
}

const other = (st, id) => st.pids.find((x) => x !== id);

function openBoard(st, now) {
  st.bi++;
  if (st.bi > 0) st.first = other(st, st.first);
  const board = BOARDS[st.bi % BOARDS.length];
  Object.assign(st, {
    board: { n: board.n, tiles: board.tiles }, sets: findSets(board.tiles).map(keyOf), found: [], passes: 0, log: [],
    turn: st.first, phase: 'turn', deadline: now + st.cfg.turnMs, boardEnd: now + st.cfg.boardMs, gapUntil: null,
  });
}

function nextTurn(st, now) {
  if (st.passes >= st.cfg.passLimit) return closeBoard(st, now, 'silence');       // 여섯 차례 연속 무선언
  st.turn = other(st, st.turn);
  st.phase = 'turn';
  st.deadline = now + st.cfg.turnMs;
}

function finish(st, winner, byLot = false) { Object.assign(st, { winner, byLot, phase: 'over', deadline: null, boardEnd: null, gapUntil: null }); }

function closeBoard(st, now, why) {
  st.last = { n: st.board.n, tiles: st.board.tiles, sets: st.sets, found: st.found, why };
  const [a, b] = st.pids;
  const tied = st.score[a] === st.score[b];
  const lead = st.score[a] > st.score[b] ? a : b;
  if (st.mode === 'sudden') return finish(st, rngOf(st).pick(st.pids), true);      // 시간 안에 정답이 없으면 추첨
  if (st.mode === 'main') {
    if (st.bi + 1 < st.cfg.mainBoards) return gap(st, now);
    if (!tied) return finish(st, lead);
    st.mode = st.extLeft > 0 ? 'ext' : 'sudden';
    return gap(st, now);
  }
  if (!tied) return finish(st, lead);                                              // 연장 판에서 갈림
  st.extLeft--;
  if (st.extLeft <= 0) st.mode = 'sudden';                                         // 두 연장도 동점: 다음 판 첫 정답자가 승리
  gap(st, now);
}

function gap(st, now) { st.phase = 'gap'; st.deadline = null; st.boardEnd = null; st.gapUntil = now + st.cfg.gapMs; }

function score(st, pid, kind, delta, cards) {
  st.score[pid] += delta;
  st.log.push({ id: pid, kind, delta, ...(cards ? { cards } : {}) });
  if (st.log.length > 12) st.log.shift();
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
  if (st.phase !== 'turn' && st.phase !== 'name') return fail('지금은 외칠 수 없습니다');
  if (st.turn !== pid) return fail('내 차례가 아닙니다');
  if (ctx.now >= st.deadline) return fail('제한시간이 끝났습니다');

  if (st.phase === 'name') {
    if (a.t !== 'name') return fail('세 번호를 골라 주세요');
    const cards = Array.isArray(a.cards) ? a.cards : [];
    const valid = cards.length === 3 && new Set(cards).size === 3 && cards.every((n) => Number.isInteger(n) && n >= 1 && n <= 9);
    const key = valid ? keyOf(cards) : null;
    const good = valid && st.sets.includes(key) && !st.found.includes(key);
    st.passes = 0;
    if (good) st.found.push(key);
    score(st, pid, good ? 'hap' : 'bad', good ? 1 : -1, valid ? cards.slice().sort((x, y) => x - y) : null);
    if (good && st.mode === 'sudden') { finish(st, pid); return ok('합! 승리입니다'); }
    nextTurn(st, ctx.now);
    return ok(good ? '합! +1점' : valid && st.found.includes(key) ? '이미 나온 합입니다. −1점' : '합이 아닙니다. −1점');
  }
  if (a.t === 'hap') { st.phase = 'name'; st.deadline = ctx.now + st.cfg.nameMs; return ok(); }
  if (a.t === 'gyeol') {
    st.passes = 0;
    if (st.found.length === st.sets.length) {
      score(st, pid, 'gyeol', 3);
      if (st.mode === 'sudden') { finish(st, pid); return ok('결! 승리입니다'); }
      closeBoard(st, ctx.now, 'gyeol');
      return ok('결! +3점');
    }
    score(st, pid, 'badgyeol', -1);
    nextTurn(st, ctx.now);
    return ok('아직 합이 남아 있습니다. −1점');
  }
  if (a.t === 'pass') { st.passes++; st.log.push({ id: pid, kind: 'pass', delta: 0 }); nextTurn(st, ctx.now); return ok(); }
  return fail('알 수 없는 입력입니다');
}

export function timers(st) {
  if (st.phase === 'gap') return [{ id: 'gap' + st.bi, at: st.gapUntil }];
  if (st.phase === 'turn' || st.phase === 'name') return [{ id: `turn${st.bi}.${st.phase}.${st.deadline}`, at: st.deadline }, { id: 'board' + st.bi, at: st.boardEnd }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'gap') { if (id === 'gap' + st.bi) openBoard(st, ctx.now); return; }
  if (st.phase !== 'turn' && st.phase !== 'name') return;
  if (id === 'board' + st.bi) return closeBoard(st, ctx.now, 'time');              // 한 판 최장 5분
  if (id !== `turn${st.bi}.${st.phase}.${st.deadline}`) return;
  if (st.phase === 'name') { st.passes = 0; score(st, st.turn, 'noname', -1); }    // 번호를 못 대면 −1
  else { st.passes++; st.log.push({ id: st.turn, kind: 'pass', delta: 0 }); }      // 말하지 않으면 무득점 패스
  nextTurn(st, ctx.now);
}

export function shiftTime(st, ms) {
  if (st.deadline) st.deadline += ms;
  if (st.boardEnd) st.boardEnd += ms;
  if (st.gapUntil) st.gapUntil += ms;
}

export function publicView(st) {
  return {
    phase: st.phase, mode: st.mode, boardNo: st.bi + 1, mainBoards: st.cfg.mainBoards, bi: st.bi,
    pids: st.pids, names: st.names, turn: st.turn, deadline: st.deadline, boardEnd: st.boardEnd, gapUntil: st.gapUntil,
    turnMs: st.cfg.turnMs, nameMs: st.cfg.nameMs,
    tiles: st.board.tiles, found: st.found,                 // 남은 합의 개수와 정답은 판이 닫힐 때까지 숨긴다
    passes: st.passes, passLimit: st.cfg.passLimit, score: st.score, log: st.log, last: st.last,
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
