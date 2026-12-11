// 컬러 링크 (매뉴얼 12) 규칙.
// 두 사람이 7×7 판에 글자 표식(A~N, 글자마다 두 개)을 번갈아 놓는다. 같은 글자끼리 길로 이을 수 없게 됐다고 보면 "불가능"을 선언하고,
// 방금 놓은 사람이 5분 안에 판의 모든 길을 그려 보인다. 증명이 되면 증명한 사람이, 안 되면 선언한 사람이 1점. 먼저 3점이면 승리.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'color-link', name: '컬러 링크', kind: 'duel', source: '매뉴얼 12',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '글자 표식을 번갈아 놓습니다. 다 이을 수 없어 보이면 불가능을 선언하고, 상대가 길을 그려 증명합니다.',
  rules: [
    '번갈아 서로 다른 글자 표식을 두 개씩 빈칸에 놓습니다. 첫 수만 한 개입니다.',
    '같은 글자 두 개는 여섯 칸 이상의 길로 이어져야 하고, 길끼리 겹칠 수 없습니다.',
    '이을 수 없는 판이 됐다고 보면, 내 차례에 놓기 전에 불가능을 선언합니다.',
    '방금 놓은 사람이 5분 안에 모든 길을 그려 보이면 그 사람이 1점, 못 그리면 선언한 사람이 1점입니다.',
    '먼저 3점이면 승리입니다. 한 차례 3분을 넘기면 상대가 1점을 얻습니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '7×7 빈 판과 표식 A~N 14종 × 2개. 판과 남은 표식은 모두 공개, 판마다 빈 판으로 시작합니다.',
    '판의 첫 수는 한 개, 그 뒤로는 서로 다른 글자 두 개를 놓습니다. 한 차례 3분, 넘기면 그 판을 집니다.',
    '놓기 전에 "불가능"을 선언하면 방금 놓은 사람이 5분 안에 모든 길을 폰에 그려 판정을 받습니다.',
    '길: 같은 글자 두 끝 포함 6칸 이상, 상하좌우로. 다른 길·표식과 칸을 같이 쓰지 않습니다.',
    '한쪽 끝만 나온 글자는 증명하는 사람이 빈칸 하나를 짝으로 정해 잇습니다. 판에 없는 글자는 뺍니다.',
    '증명하면 증명한 사람이, 못 하면 선언한 사람이 1점. 두 글자를 더 놓을 수 없으면 자동으로 증명합니다.',
    '먼저 3점이면 승리. 첫 판의 선은 추첨, 그다음은 진 사람이 먼저/나중을 고릅니다(30초).',
  ],
};

// turnMs: 한 차례(매뉴얼 3분), proveMs: 증명(매뉴얼 5분), chooseMs: 진 사람이 먼저/나중을 고르는 시간(30초, 컬-라).
// showMs: 판 결과(그린 길)를 보여 주는 시간(매뉴얼에 없어 정한 값). need: 이겨야 하는 점수.
const DEFAULTS = { turnMs: 180000, proveMs: 300000, chooseMs: 30000, showMs: 12000, need: 3 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export const N = 7;
export const MIN_LEN = 6;
export const LETTERS = 'ABCDEFGHIJKLMN'.split('');
const COLS = 'ABCDEFG';
export const cellName = (i) => COLS[i % N] + (Math.floor(i / N) + 1);
export function cellOf(name) {
  const m = /^([A-G])([1-7])$/.exec(String(name));
  return m ? (Number(m[2]) - 1) * N + COLS.indexOf(m[1]) : -1;
}
export const adjacent = (a, b) => (Math.abs(a - b) === N) || (Math.abs(a - b) === 1 && Math.floor(a / N) === Math.floor(b / N));
const neighbors = (i) => {
  const x = i % N, y = Math.floor(i / N), out = [];
  if (x > 0) out.push(i - 1);
  if (x < N - 1) out.push(i + 1);
  if (y > 0) out.push(i - N);
  if (y < N - 1) out.push(i + N);
  return out;
};

/** 판에 놓인 글자마다 그 칸들(칸 번호 오름차순). */
export function tokensOf(board) {
  const out = {};
  board.forEach((l, i) => { if (l) (out[l] = out[l] || []).push(i); });
  return out;
}

/** 증명 판정. paths: { 글자: [칸 번호, …] } (한쪽 끝에서 다른 끝까지). 맞으면 { ok: true }, 아니면 { ok: false, letter, why }. */
export function checkProof(board, paths) {
  const tok = tokensOf(board);
  const need = Object.keys(tok).sort();
  if (!paths || typeof paths !== 'object' || Array.isArray(paths)) return { ok: false, letter: null, why: '그린 길이 없습니다' };
  for (const l of Object.keys(paths)) if (!tok[l]) return { ok: false, letter: l, why: `${l}는 판에 없는 글자입니다` };
  const used = new Map();
  for (const l of need) {
    const p = paths[l];
    if (!Array.isArray(p) || !p.length) return { ok: false, letter: l, why: `${l}의 길을 그리지 않았습니다` };
    if (!p.every((c) => Number.isInteger(c) && c >= 0 && c < N * N)) return { ok: false, letter: l, why: `${l}의 길에 판 밖 칸이 있습니다` };
    if (new Set(p).size !== p.length) return { ok: false, letter: l, why: `${l}의 길이 같은 칸을 두 번 지납니다` };
    for (let k = 1; k < p.length; k++) if (!adjacent(p[k - 1], p[k])) return { ok: false, letter: l, why: `${l}의 길이 ${cellName(p[k - 1])}에서 ${cellName(p[k])}로 끊깁니다` };
    const [a, b] = tok[l];
    const ends = [p[0], p[p.length - 1]];
    if (b !== undefined) {
      if (!((ends[0] === a && ends[1] === b) || (ends[0] === b && ends[1] === a))) return { ok: false, letter: l, why: `${l}의 길이 두 ${l}를 잇지 않습니다` };
    } else {
      const start = ends.indexOf(a);
      if (start < 0) return { ok: false, letter: l, why: `${l}의 길이 ${l}에서 시작하지 않습니다` };
      if (board[ends[1 - start]] !== null) return { ok: false, letter: l, why: `${l}의 짝 칸(${cellName(ends[1 - start])})이 빈칸이 아닙니다` };
    }
    for (const c of p.slice(1, -1)) if (board[c] !== null) return { ok: false, letter: l, why: `${l}의 길이 ${cellName(c)}의 표식을 지납니다` };
    if (p.length < MIN_LEN) return { ok: false, letter: l, why: `${l}의 길이 ${p.length}칸으로 ${MIN_LEN}칸보다 짧습니다` };
    for (const c of p) {
      if (used.has(c)) return { ok: false, letter: l, why: `${used.get(c)}와 ${l}의 길이 ${cellName(c)}에서 겹칩니다` };
      used.set(c, l);
    }
  }
  return { ok: true, letter: null, why: null };
}

/**
 * 길 찾기(가상 참가자와 시험이 쓴다. 앱의 판정에는 쓰지 않는다: 컬-가).
 * 찾으면 { paths }, 모두 따져 보고 없으면 { impossible: true }, 계산 한도를 넘기면 { unknown: true }.
 */
export function solve(board, { budget = 200000 } = {}) {
  const tok = tokensOf(board);
  const letters = Object.keys(tok);
  if (letters.length * MIN_LEN > N * N) return { impossible: true };
  let steps = 0;
  const used = board.map((l) => l !== null);                         // 표식 칸과 이미 그린 길의 칸
  // 두 끝이 다 있는 글자를 먼저, 그중에서도 두 끝이 가까운 것부터(그릴 수 있는 길이 적은 것부터) 잇는다
  const order = letters.slice().sort((x, y) => (tok[y].length - tok[x].length) || (dist(tok[x]) - dist(tok[y])));
  const paths = {};
  let out = false;
  function dist(t) { return t.length < 2 ? 99 : Math.abs(t[0] % N - t[1] % N) + Math.abs(Math.floor(t[0] / N) - Math.floor(t[1] / N)); }
  /** 빈칸만 지나 to에 닿을 수 있는지(지금 쓴 칸은 막힘). */
  function reachable(from, to) {
    steps++;                                                          // 계산 한도에는 이 확인도 한 번으로 센다
    const seen = new Set([from]), q = [from];
    while (q.length) {
      const c = q.shift();
      for (const d of neighbors(c)) {
        if (d === to) return true;
        if (!used[d] && !seen.has(d)) { seen.add(d); q.push(d); }
      }
    }
    return false;
  }
  function place(k) {
    if (out) return true;
    if (k === order.length) return true;
    if (++steps > budget) { out = true; return false; }
    const l = order[k], [a, b] = tok[l];
    for (const j of order.slice(k + 1)) if (tok[j].length === 2 && !reachable(tok[j][0], tok[j][1])) return false;
    const path = [a];
    const maxLen = MIN_LEN + 10;
    for (let L = MIN_LEN; L <= maxLen; L++) {                          // 짧은 길부터 해 본다(칸을 아껴야 다른 길이 들어간다)
      if (walk(a, L)) return true;
      if (out) return false;
    }
    return false;
    /** 방금 d까지 그렸을 때, 이 글자의 남은 끝과 뒤에 이을 글자들의 두 끝이 아직 빈칸으로 닿는지. */
    function stillOpen(d) {
      if (b !== undefined && !reachable(d, b)) return false;
      for (const j of order.slice(k + 1)) if (tok[j].length === 2 && !reachable(tok[j][0], tok[j][1])) return false;
      return true;
    }
    function walk(c, L) {
      if (++steps > budget) { out = true; return false; }
      if (path.length === L) {
        if (b !== undefined) return false;
        paths[l] = path.slice();
        if (place(k + 1)) return true;
        delete paths[l];
        return false;
      }
      for (const d of neighbors(c)) {
        if (b !== undefined && d === b) {
          if (path.length + 1 !== L) continue;
          path.push(d);
          paths[l] = path.slice();
          if (place(k + 1)) return true;
          delete paths[l];
          path.pop();
          continue;
        }
        if (used[d]) continue;
        if (b !== undefined) {                                         // 남은 길이로 끝에 닿을 수 없으면 그만
          const md = Math.abs(d % N - b % N) + Math.abs(Math.floor(d / N) - Math.floor(b / N));
          if (md > L - path.length - 1) continue;
        }
        used[d] = true;
        path.push(d);
        if (!stillOpen(d)) { path.pop(); used[d] = false; continue; }
        const r = walk(d, L);
        path.pop();
        used[d] = false;
        if (r) return true;
        if (out) return false;
      }
      return false;
    }
  }
  const found = place(0);
  if (found && !out) return { paths };
  return out ? { unknown: true } : { impossible: true };
}

/** 서로 다른 글자 두 개를 더 놓을 수 있는지. */
export function canPlaceTwo(board, left) {
  const empty = board.filter((l) => l === null).length;
  const kinds = LETTERS.filter((l) => left[l] > 0).length;
  return empty >= 2 && kinds >= 2;
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  Object.assign(st, {
    cfg: { turnMs: cfg.turnMs, proveMs: cfg.proveMs, chooseMs: cfg.chooseMs, showMs: cfg.showMs, need: cfg.need },
    pids: players.map((p) => p.id), names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    roundNo: 0, score: [0, 0], first: 0, turn: 0, chooser: null, seq: 0,
    phase: 'play', deadline: null,                                     // choose(진 사람이 먼저/나중을 고름) → play(놓기·불가능 선언) → prove(증명) → show(판 결과) → choose … / over
    board: [], left: {}, turnNo: 0, last: null,
    claim: null,                                                       // 불가능 선언: { by, prover, auto }
    proof: null,                                                       // 판정 결과: { paths, ok, letter, why }
    rounds: [],                                                        // 끝난 판: { no, first, winner, why, claimBy, prover, auto, letters, turns }
    winner: null,
  });
  startRound(st, rngOf(st).int(2), now);
  return st;
}

function startRound(st, first, now) {
  st.roundNo++;
  Object.assign(st, {
    first, turn: first, chooser: null, board: Array(N * N).fill(null), left: Object.fromEntries(LETTERS.map((l) => [l, 2])),
    turnNo: 0, last: null, claim: null, proof: null,
  });
  beginTurn(st, now);
}

function beginTurn(st, now) {
  st.seq++;
  if (st.turnNo > 0 && !canPlaceTwo(st.board, st.left)) return startProve(st, st.turn, true, now);   // 더 놓을 수 없으면 직전에 놓은 사람이 자동으로 증명
  Object.assign(st, { phase: 'play', deadline: now + st.cfg.turnMs });
}

function startProve(st, by, auto, now) {
  st.seq++;
  Object.assign(st, { phase: 'prove', claim: { by, prover: 1 - by, auto }, deadline: now + st.cfg.proveMs });
}

/** 판을 끝낸다. why: proved(증명 성공) · failed(증명 실패) · late(증명 시간 초과) · timeout(차례 시간 초과). */
function endRound(st, winner, why, now) {
  const c = st.claim;
  st.rounds.push({ no: st.roundNo, first: st.first, winner, why, claimBy: c ? c.by : null, prover: c ? c.prover : null, auto: c ? c.auto : false, letters: Object.keys(tokensOf(st.board)).length, turns: st.turnNo });
  st.score[winner]++;
  st.seq++;
  if (st.score[winner] >= st.cfg.need) return Object.assign(st, { phase: 'over', winner, deadline: null });
  Object.assign(st, { phase: 'show', deadline: now + st.cfg.showMs });
}

function judge(st, paths, now) {
  const r = checkProof(st.board, paths);
  st.proof = { paths, ok: r.ok, letter: r.letter, why: r.why };
  endRound(st, r.ok ? st.claim.prover : st.claim.by, r.ok ? 'proved' : 'failed', now);
}

/** 시간이 다 됐을 때(공용 화면의 "대신 진행"도 같다). */
function timeUp(st, now) {
  if (st.phase === 'play') return endRound(st, 1 - st.turn, 'timeout', now);
  if (st.phase === 'prove') { st.proof = { paths: null, ok: false, letter: null, why: '5분 안에 판정을 받지 않았습니다' }; return endRound(st, st.claim.by, 'late', now); }
  if (st.phase === 'show') {                                          // 진 사람이 먼저/나중을 고른다
    st.seq++;
    const lastRound = st.rounds[st.rounds.length - 1];
    return Object.assign(st, { phase: 'choose', chooser: 1 - lastRound.winner, deadline: now + st.cfg.chooseMs });
  }
  if (st.phase === 'choose') return startRound(st, st.chooser, now);  // 고르지 않으면 진 사람이 먼저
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
  if (a.t === 'choose') {
    if (st.phase !== 'choose' || side !== st.chooser) return fail('지금은 먼저/나중을 고를 때가 아닙니다');
    if (typeof a.first !== 'boolean') return fail('먼저 할지 나중에 할지 골라야 합니다');
    startRound(st, a.first ? side : 1 - side, now);
    return ok();
  }
  if (st.phase === 'play' && side !== st.turn) return fail('내 차례가 아닙니다');
  if (a.t === 'place') {
    if (st.phase !== 'play') return fail('지금은 놓을 때가 아닙니다');
    const want = st.turnNo === 0 ? 1 : 2;
    const t = a.tokens;
    if (!Array.isArray(t) || t.length !== want || !t.every((x) => Array.isArray(x) && x.length === 2)) return fail(want === 1 ? '판의 첫 수에는 표식 한 개를 놓습니다' : '서로 다른 글자 두 개를 놓아야 합니다');
    const cells = t.map(([c]) => cellOf(c)), letters = t.map(([, l]) => l);
    if (cells.some((c) => c < 0 || st.board[c] !== null) || new Set(cells).size !== cells.length) return fail('빈칸에 놓아야 합니다');
    if (!letters.every((l) => LETTERS.includes(l) && st.left[l] > 0)) return fail('남은 표식이 없는 글자입니다');
    if (new Set(letters).size !== letters.length) return fail('서로 다른 글자 두 개를 놓아야 합니다');
    cells.forEach((c, k) => { st.board[c] = letters[k]; st.left[letters[k]]--; });
    st.last = { side, cells: cells.map((c, k) => [c, letters[k]]), turnNo: st.turnNo + 1 };
    st.turnNo++;
    st.turn = 1 - side;
    beginTurn(st, now);
    return ok();
  }
  if (a.t === 'impossible') {
    if (st.phase !== 'play') return fail('지금은 불가능을 선언할 때가 아닙니다');
    if (st.turnNo === 0) return fail('상대가 놓은 뒤에 선언할 수 있습니다');
    startProve(st, side, false, now);
    return ok();
  }
  if (a.t === 'prove') {
    if (st.phase !== 'prove' || side !== st.claim.prover) return fail('지금은 증명할 때가 아닙니다');
    const paths = {};
    if (a.paths && typeof a.paths === 'object' && !Array.isArray(a.paths)) {
      for (const [l, p] of Object.entries(a.paths)) paths[l] = Array.isArray(p) ? p.map((c) => (typeof c === 'string' ? cellOf(c) : c)) : p;
    }
    judge(st, a.paths ? paths : null, now);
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
    phase: st.phase, seq: st.seq, deadline: st.deadline, roundNo: st.roundNo, score: st.score, need: st.cfg.need,
    first: st.first, turn: st.turn, chooser: st.chooser, pids: st.pids, names: st.names,
    board: st.board, left: st.left, turnNo: st.turnNo, last: st.last, claim: st.claim, proof: st.proof, rounds: st.rounds, winner: st.winner,
  };
}

export function playerView(st, pid) {
  const side = st.pids.indexOf(pid);
  return { side: side < 0 ? null : side };
}

export const isOver = (st) => st.phase === 'over';

const WHY = { proved: '증명 성공', failed: '증명 실패', late: '증명 시간 초과', timeout: '차례 시간 초과' };
export const whyText = (why) => WHY[why] || '';

export function getResult(st) {
  const w = st.winner, l = 1 - w;
  return {
    rankings: [
      { ids: [st.pids[w]], name: st.names[st.pids[w]], rank: 1, label: `승리 · ${st.score[w]}:${st.score[l]}` },
      { ids: [st.pids[l]], name: st.names[st.pids[l]], rank: 2, label: '패배' },
    ],
    unranked: [], eliminated: [st.pids[l]], rewards: [], note: `${st.roundNo}판 · ${st.rounds.map((r) => `${r.no}판 ${whyText(r.why)}`).join(', ')}`,
  };
}
