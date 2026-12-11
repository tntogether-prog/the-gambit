// 모노레일 (매뉴얼 23·30) 규칙.
// 가운데에 가로로 붙은 역 두 칸이 있고, 두 사람이 철로 타일 16장을 번갈아 1~3장씩 놓는다(두 장 이상이면 빈틈 없이 한 줄).
// 놓은 뒤 두 역과 놓인 모든 타일이 끊긴 곳 없이 고리 하나가 되면 놓은 사람이 이긴다.
// 완성할 수 없다고 보면 자기 차례에 "불가능"을 선언한다. 그러면 직전에 놓은 사람이 남은 타일로 고리를 완성해 보여야 한다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'monorail', name: '모노레일', kind: 'duel', source: '매뉴얼 23·30',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '철로 타일을 번갈아 놓아, 두 역과 놓인 타일을 모두 지나는 고리 하나를 먼저 완성하면 이깁니다.',
  rules: [
    '차례마다 타일을 한 장에서 세 장까지, 이미 놓인 타일 옆에 붙여 놓습니다. 두 장 이상이면 한 줄로 놓습니다.',
    '타일은 곧은 길이나 꺾인 길로, 아무 방향으로나 놓을 수 있습니다.',
    '놓은 뒤 두 역과 모든 타일이 고리 하나로 이어지면 바로 이깁니다.',
    '완성할 수 없다고 보면 내 차례에 놓기 전에 불가능을 선언합니다. 상대가 남은 타일로 완성해 보이면 상대가 이기고, 못 하면 내가 이깁니다.',
    '한 차례 90초를 넘기면 집니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '가운데에 역 두 칸이 가로로 붙어 있습니다. 철로 타일은 16장이고, 한 장마다 곧은 길이나 꺾인 길로 아무 방향으로나 놓을 수 있습니다.',
    '선은 추첨입니다. 차례마다 1~3장을 이미 놓인 타일에 변이 닿게 놓습니다. 두 장 이상이면 빈틈 없이 한 줄로 놓습니다. 길끼리 바로 이어질 필요는 없습니다.',
    '놓은 뒤 두 역과 놓인 모든 타일이 끊긴 곳 없이 고리 하나로 이어지면 바로 이깁니다. 타일이 남아도 됩니다.',
    '완성할 수 없다고 보면 내 차례에 놓기 전에 "불가능"을 선언합니다. 방금 놓은 상대가 5분 안에 남은 타일로 고리를 완성해 보여야 합니다. 이때는 장수와 한 줄 제한이 없고, 놓인 타일은 그대로 둡니다.',
    '상대가 완성해 보이면 상대가 이기고, 못 하면 선언한 사람이 이깁니다.',
    '16장을 다 놓았는데 고리가 아니면 마지막에 놓은 사람이 집니다(남은 타일로 완성해 보일 수 없으므로).',
    '한 차례는 90초입니다. 넘기면 그 사람이 집니다.',
  ],
};

// rails: 철로 타일 수. turnMs: 한 차례(매뉴얼 모임 규칙 90초, 넘기면 패배). proofMs: 불가능 선언 뒤 완성해 보이는 시간(매뉴얼 모임 규칙 5분).
const DEFAULTS = { rails: 16, turnMs: 90000, proofMs: 300000 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

// 방향: 북 1, 동 2, 남 4, 서 8(비트). y는 아래(남쪽)로 커진다.
export const DIR = { N: 1, E: 2, S: 4, W: 8 };
export const STEP = { 1: [0, -1], 2: [1, 0], 4: [0, 1], 8: [-1, 0] };
export const OPP = { 1: 4, 2: 8, 4: 1, 8: 2 };
export const LEFT = { 1: 8, 8: 4, 4: 2, 2: 1 }, RIGHT = { 1: 2, 2: 4, 4: 8, 8: 1 };
/** 철로 모양: 두 출구의 비트 합. H ─, V │, NE └, ES ┌, SW ┐, WN ┘. */
export const SHAPES = { H: 10, V: 5, NE: 3, ES: 6, SW: 12, WN: 9 };
export const SHAPE_OF = Object.fromEntries(Object.entries(SHAPES).map(([s, m]) => [m, s]));
/** 역 두 칸. 가운데 길로 서로 이어지고, 나머지 출구는 각각 서쪽과 동쪽을 본다. */
export const STATIONS = [[0, 0], [1, 0]];
const LIMIT = 40;                                                     // 좌표 상한(타일 18장이 한 줄로 늘어서도 넉넉하다)

export const key = (x, y) => `${x},${y}`;
export const exitsOf = (s) => (s === 'A' || s === 'B' ? SHAPES.H : SHAPES[s]);
export const dirsOf = (mask) => [1, 2, 4, 8].filter((d) => mask & d);

/** 처음 판: 역 두 칸만. 칸 하나는 { x, y, s, by }. s는 'A'·'B'(역) 또는 SHAPES의 이름, by는 놓은 사람의 자리 번호(역은 null). */
export function startTiles() { return [{ x: 0, y: 0, s: 'A', by: null }, { x: 1, y: 0, s: 'B', by: null }]; }

const mapOf = (tiles) => new Map(tiles.map((t) => [key(t.x, t.y), t]));

/**
 * 고리 판정. 모든 타일의 두 출구가 이웃 타일의 맞은편 출구와 이어지고, 역에서 출발해 모든 타일을 지나 돌아오면 완성이다.
 * 돌려주는 값: { ok, why } why는 'open'(끊긴 끝이 있음), 'split'(떨어진 고리가 있음).
 */
export function loopCheck(tiles) {
  const m = mapOf(tiles);
  for (const t of tiles) {
    for (const d of dirsOf(exitsOf(t.s))) {
      const [dx, dy] = STEP[d];
      const n = m.get(key(t.x + dx, t.y + dy));
      if (!n || !(exitsOf(n.s) & OPP[d])) return { ok: false, why: 'open' };
    }
  }
  // 모두 이어져 있으면 고리들의 묶음이다. 역에서 한 바퀴 돌아 모든 타일을 지나는지 본다
  const start = m.get(key(0, 0));
  let cur = start, from = 0, seen = 0;
  do {
    seen++;
    const d = dirsOf(exitsOf(cur.s)).find((e) => e !== from) ?? dirsOf(exitsOf(cur.s))[0];
    const [dx, dy] = STEP[d];
    cur = m.get(key(cur.x + dx, cur.y + dy));
    from = OPP[d];
  } while (cur !== start && seen <= tiles.length);
  return seen === tiles.length ? { ok: true, why: null } : { ok: false, why: 'split' };
}

/** 새 타일들이 빈틈 없이 가로나 세로 한 줄에 있는가(한 장이면 그렇다). 칸이 겹치지 않는다고 본다. */
export function inLine(adds) {
  if (adds.length < 2) return true;
  const xs = adds.map((a) => a[0]), ys = adds.map((a) => a[1]);
  const span = (list) => Math.max(...list) - Math.min(...list) + 1;
  return (ys.every((y) => y === ys[0]) && span(xs) === adds.length) || (xs.every((x) => x === xs[0]) && span(ys) === adds.length);
}

/**
 * 새로 놓을 타일 목록을 살핀다. line이면 보통 차례의 제한(1~3장, 빈틈 없는 한 줄, 놓인 타일과 변이 닿음)을 함께 본다.
 * 문제가 있으면 안내 문구를, 없으면 null을 돌려준다. 폰 화면도 이 함수로 버튼을 켜고 끈다.
 */
export function checkTiles(tiles, adds, left, line = true) {
  if (!Array.isArray(adds)) return '놓을 타일이 없습니다';
  if (line && (adds.length < 1 || adds.length > 3)) return adds.length ? '한 번에 3장까지 놓을 수 있습니다' : '놓을 칸을 고르세요';
  if (adds.length > left) return `남은 타일은 ${left}장입니다`;
  const m = mapOf(tiles), seen = new Set();
  for (const a of adds) {
    if (!Array.isArray(a) || a.length !== 3) return '알 수 없는 입력입니다';
    const [x, y, s] = a;
    if (!Number.isInteger(x) || !Number.isInteger(y) || Math.abs(x) > LIMIT || Math.abs(y) > LIMIT) return '알 수 없는 칸입니다';
    if (!SHAPES[s]) return '알 수 없는 타일 모양입니다';
    if (m.has(key(x, y)) || seen.has(key(x, y))) return '이미 타일이 있는 칸입니다';
    seen.add(key(x, y));
  }
  if (!line) return null;
  if (!inLine(adds)) return '두 장 이상은 빈틈 없이 가로나 세로 한 줄로 놓아야 합니다';
  const touch = adds.some(([x, y]) => [1, 2, 4, 8].some((d) => m.has(key(x + STEP[d][0], y + STEP[d][1]))));
  return touch ? null : '이미 놓인 타일과 변이 닿아야 합니다';
}

/**
 * 남은 타일 limit장 안에서 고리를 완성하는 놓기를 찾는다. 역에서 출발해 길을 따라가며, 빈칸을 만나면 곧게·왼쪽·오른쪽 세 가지로 타일을 놓아 본다.
 * 찾으면 놓을 타일 목록([x, y, s], 길을 따라간 순서)을, 다 찾아봐도 없으면 null을, budget을 다 쓰면 undefined를 돌려준다.
 * filter가 있으면 그 조건을 만족하는 답만 받는다(보통 차례의 한 줄 제한 등).
 */
export function solve(tiles, limit, { budget = 20000, filter = null } = {}) {
  const m = mapOf(tiles);
  for (const t of tiles) {                                            // 놓인 타일끼리 어긋난 곳이 있으면 어떻게 놓아도 완성되지 않는다
    for (const d of dirsOf(exitsOf(t.s))) {
      const n = m.get(key(t.x + STEP[d][0], t.y + STEP[d][1]));
      if (n && !(exitsOf(n.s) & OPP[d])) return null;
    }
  }
  const start = m.get(key(0, 0));
  const total = tiles.length;
  const added = new Map(), path = [], visited = new Set([key(0, 0)]);
  let nodes = 0, cut = false;
  // 역의 서쪽 출구로 나가 동쪽(역 B 쪽)에서 돌아오는 길을 찾는다
  function walk(x, y, d) {
    if (++nodes > budget) { cut = true; return null; }
    const nx = x + STEP[d][0], ny = y + STEP[d][1], k = key(nx, ny);
    const t = m.get(k);
    if (t) {
      if (!(exitsOf(t.s) & OPP[d])) return null;
      if (t === start) return visited.size === total && (!filter || filter(path)) ? path.slice() : null;   // 놓인 타일을 모두 지나 역으로 돌아왔다
      if (visited.has(k)) return null;
      visited.add(k);
      const out = dirsOf(exitsOf(t.s)).find((e) => e !== OPP[d]);
      const r = walk(nx, ny, out);
      visited.delete(k);
      return r;
    }
    if (added.has(k) || added.size >= limit) return null;
    for (const out of [d, LEFT[d], RIGHT[d]]) {
      const mask = OPP[d] | out;
      // 이 칸을 향한 출구가 있는 이웃 타일은 이 타일과 이어져야 한다
      let bad = false;
      for (const e of [1, 2, 4, 8]) {
        if (mask & e) continue;
        const n = m.get(key(nx + STEP[e][0], ny + STEP[e][1]));
        if (n && exitsOf(n.s) & OPP[e]) { bad = true; break; }
        const a = added.get(key(nx + STEP[e][0], ny + STEP[e][1]));
        if (a && SHAPES[a] & OPP[e]) { bad = true; break; }
      }
      if (bad) continue;
      const s = SHAPE_OF[mask];
      added.set(k, s); path.push([nx, ny, s]);
      const r = walk(nx, ny, out);
      added.delete(k); path.pop();
      if (r) return r;
      if (cut) return null;
    }
    return null;
  }
  const r = walk(0, 0, DIR.W);
  return r || (cut ? undefined : null);
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { rails: cfg.rails, turnMs: cfg.turnMs, proofMs: cfg.proofMs },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    first: rngOf(st).int(2),                                          // 선은 추첨(자리 번호)
    tiles: startTiles(), used: 0, n: 0,                               // n: 지금까지 놓은 차례 수
    phase: 'play', cur: 0, deadline: now + cfg.turnMs,               // phase: play(놓기) → prove(불가능 선언 뒤 증명) → over
    last: null,                                                       // 방금 놓은 것: { by, tiles: [[x, y, s]] }
    history: [],                                                      // 차례마다 { by, count }
    claim: null,                                                      // 불가능 선언: { by(선언한 자리), prover(증명할 자리) }
    proof: null,                                                      // 증명 결과: { tiles, ok, why }
    winner: null, why: null,                                          // why: loop(완성) · out(16장을 다 씀) · time(시간 초과) · proved(증명 성공) · failed(증명 실패) · proofTime(증명 시간 초과)
  });
  st.cur = st.first;
  return st;
}

function finish(st, winner, why) { Object.assign(st, { winner, why, phase: 'over', cur: null, deadline: null }); }

const left = (st) => st.cfg.rails - st.used;

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                              // 공용 화면의 "대신 진행": 시간이 다 된 것과 같다
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');
    if (st.phase === 'play') { finish(st, 1 - st.cur, 'time'); return ok('시간 초과로 처리했습니다'); }
    if (st.phase === 'prove') { st.proof = { tiles: [], ok: false, why: 'time' }; finish(st, st.claim.by, 'proofTime'); return ok('증명 시간 초과로 처리했습니다'); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  const side = st.pids.indexOf(pid);
  if (side < 0) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase === 'over') return fail('게임이 끝났습니다');
  if (a.n !== st.n) return fail('지난 차례의 입력입니다');
  if (now >= st.deadline) return fail('제한시간이 끝났습니다');

  if (st.phase === 'prove') {
    if (a.t !== 'prove') return fail('지금은 증명을 기다리는 중입니다');
    if (side !== st.claim.prover) return fail('증명할 사람이 아닙니다');
    const bad = checkTiles(st.tiles, a.tiles, left(st), false);
    if (bad) return fail(bad);
    const all = [...st.tiles, ...a.tiles.map(([x, y, s]) => ({ x, y, s, by: side }))];
    const res = loopCheck(all);
    st.proof = { tiles: a.tiles.map((t) => t.slice()), ok: res.ok, why: res.why };
    if (res.ok) { st.tiles = all; st.used += a.tiles.length; finish(st, side, 'proved'); }
    else finish(st, st.claim.by, 'failed');
    return ok();
  }
  if (side !== st.cur) return fail('내 차례가 아닙니다');
  if (a.t === 'impossible') {
    if (st.n < 1) return fail('아직 아무도 타일을 놓지 않았습니다');
    st.claim = { by: side, prover: 1 - side };
    Object.assign(st, { phase: 'prove', cur: null, deadline: now + st.cfg.proofMs });
    return ok();
  }
  if (a.t !== 'place') return fail('알 수 없는 입력입니다');
  const bad = checkTiles(st.tiles, a.tiles, left(st), true);
  if (bad) return fail(bad);
  for (const [x, y, s] of a.tiles) st.tiles.push({ x, y, s, by: side });
  st.used += a.tiles.length;
  st.n++;
  st.last = { by: side, tiles: a.tiles.map((t) => t.slice()) };
  st.history.push({ by: side, count: a.tiles.length });
  if (loopCheck(st.tiles).ok) { finish(st, side, 'loop'); return ok(); }
  if (left(st) === 0) { finish(st, 1 - side, 'out'); return ok(); }   // 다 썼는데 미완성: 상대가 자동으로 불가능을 선언하고, 남은 타일이 없어 증명은 실패한다
  Object.assign(st, { cur: 1 - side, deadline: now + st.cfg.turnMs });
  return ok();
}

const timerId = (st) => `${st.phase}${st.n}`;

export function timers(st) { return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }]; }

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  if (st.phase === 'play') finish(st, 1 - st.cur, 'time');
  else { st.proof = { tiles: [], ok: false, why: 'time' }; finish(st, st.claim.by, 'proofTime'); }
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  return {
    phase: st.phase, n: st.n, pids: st.pids, names: st.names, first: st.first, cur: st.cur, deadline: st.deadline,
    tiles: st.tiles, used: st.used, rails: st.cfg.rails, left: left(st),
    last: st.last, history: st.history, claim: st.claim, proof: st.proof, winner: st.winner, why: st.why,
  };
}

/** 숨긴 정보가 없는 게임이라 내 자리 번호만 준다. */
export function playerView(st, pid) { const side = st.pids.indexOf(pid); return { side: side < 0 ? null : side }; }

export const isOver = (st) => st.phase === 'over';

/** 끝난 까닭을 한 줄로. */
export function reasonOf(v) {
  const name = (side) => v.names[v.pids[side]];
  const loser = 1 - v.winner;
  return {
    loop: '고리를 완성함',
    out: `${name(loser)} 님이 16장을 다 놓았는데 고리가 아님`,
    time: `${name(loser)} 님의 시간 초과`,
    proved: `${name(v.claim ? v.claim.by : loser)} 님의 불가능 선언에 고리를 완성해 보임`,
    failed: `불가능 선언 뒤 ${name(loser)} 님이 완성해 보이지 못함`,
    proofTime: `불가능 선언 뒤 ${name(loser)} 님이 5분 안에 완성해 보이지 못함`,
  }[v.why];
}

export function getResult(st) {
  const w = st.winner, l = 1 - w;
  return {
    rankings: [
      { ids: [st.pids[w]], name: st.names[st.pids[w]], rank: 1, label: `승리 (${reasonOf(st)})` },
      { ids: [st.pids[l]], name: st.names[st.pids[l]], rank: 2, label: '패배' },
    ],
    unranked: [], eliminated: [st.pids[l]], rewards: [], note: `철로 ${st.used}장 · ${st.n}차례`,
  };
}
