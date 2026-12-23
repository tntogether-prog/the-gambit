// 무거운 13 (매뉴얼 02) 규칙.
// 숫자 카드(0~6)와 색 칩을 몰래 동시에 내고, 받침대의 합이 13 이상이 되게 만든 사람이 벌점을 받는다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'heavy13', name: '무거운 13', kind: 'prison', source: '매뉴얼 02',
  minPlayers: 4, maxPlayers: 7, parity: 'any', needsOrder: false,
  summary: '받침대에 바위를 올리다가 합이 13 이상이 되게 만든 사람이 벌점을 받습니다. 벌점이 가장 적어야 이깁니다.',
  rules: [
    '라운드마다 숫자(0~6) 한 장과 색 칩 하나를 몰래 냅니다. 숫자와 칩은 7라운드 동안 한 번씩만 쓸 수 있습니다.',
    '낸 숫자는 바위가 되어 그 색 받침대에 올라갑니다. 무지개 칩이 먼저, 그다음 큰 숫자부터 놓습니다.',
    '내가 놓아서 합이 13 이상이 되면, 거기 먼저 있던 바위 개수만큼 벌점입니다.',
    '무지개 칩은 받침대를 골라 놓습니다. 내 차례가 왔을 때 라운드에 한 번 보류하면 맨 뒤에 놓습니다.',
    '14라운드 뒤 벌점이 가장 많은 사람이 탈락합니다(7명이면 두 명).',
  ],
  rulesFor: (n, cfg = {}) => cfg.role === 'revival'
    ? [...meta.rules.slice(0, -1), '7라운드 뒤 벌점이 적은 순입니다. 조 1위가 부활합니다.']
    : cfg.role === 'main'
    ? [...meta.rules.slice(0, -1), '14라운드 뒤 벌점이 적은 사람이 앞섭니다. 이 경기에서는 순위만 정합니다.']
    : meta.rules,
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '각자 숫자 카드 0~6 한 장씩과 색 칩(빨강·초록·파랑 2개씩, 무지개 1개)을 갖습니다. 7라운드 뒤 다시 채워 모두 14라운드를 합니다.',
    '라운드마다 3분 안에 숫자 한 장과 색 칩 하나를 몰래 냅니다. 모두 내면 한꺼번에 공개합니다.',
    '3분 안에 내지 않으면 자동으로 나갑니다. 남은 숫자 중 가장 큰 수가, 합이 가장 큰 받침대의 색으로 나갑니다(합이 같으면 바위가 많은 쪽, 그다음 내 색 칩이 많이 남은 쪽, 그다음 왼쪽).',
    '무지개를 낸 사람부터, 나머지는 큰 숫자부터 차례로 그 색 받침대에 바위를 놓습니다. 같은 순위는 선부터 시계 방향입니다. 무지개는 놓을 받침대를 고릅니다.',
    '자기 차례에 라운드당 한 번 보류할 수 있습니다. 보류한 사람들은 나머지가 다 놓은 뒤 보류한 역순으로 놓습니다.',
    '놓는 차례는 30초입니다. 넘기면 보류 없이 바로 놓입니다. 무지개는 합이 가장 큰 받침대에 놓입니다(같으면 바위가 많은 쪽, 그다음 왼쪽).',
    '놓은 뒤 합이 13 이상이면 놓은 사람이 먼저 있던 바위 개수만큼 벌점을 받고, 받침대에는 새 바위만 남습니다. 마지막으로 벌점을 받은 사람이 다음 선입니다.',
    '14라운드 뒤 벌점이 적은 순서로 순위를 정합니다. 벌점이 같으면 더 최근에 받은 사람이 아래입니다. 7명이면 6·7위, 4~6명이면 꼴찌 1명이 탈락합니다.',
  ],
  detailFor: (n, cfg = {}) => cfg.role === 'revival'
    ? ['각자 숫자 0~6, 빨강·초록·파랑 2개씩, 무지개 1개로 7라운드를 합니다. 손패는 보충하지 않습니다.',
      ...meta.detail.slice(1, -1), '7라운드 뒤 벌점이 적은 순입니다. 같으면 마지막 벌점을 먼저 받은 사람이 앞서고 무벌점끼리는 공동 순위입니다. 단독 1위가 부활합니다.']
    : cfg.role === 'main'
    ? [...meta.detail.slice(0, -1), '14라운드 뒤 벌점이 적은 순입니다. 벌점이 같으면 마지막 벌점을 더 일찍 받은 사람이 앞서고, 무벌점끼리는 공동 순위입니다.']
    : meta.detail,
};

// subMs: 숫자와 색 칩을 내는 시간(3분). placeMs: 바위를 놓는 차례 하나의 시간(30초, 사용자 결정 12/05). 넘기면 보류 없이 바로 놓인다.
const DEFAULTS = { subMs: 180000, placeMs: 30000, rounds: 14, bust: 13, refillEvery: 7 };
export const COLORS = ['R', 'G', 'B'];
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
const fullHand = () => ({ nums: [0, 1, 2, 3, 4, 5, 6], chips: { R: 2, G: 2, B: 2, W: 1 } });

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  if (cfg.role === 'revival') {
    if (players.length < 4 || players.length > 7) throw new RangeError('부활전 무거운 13은 4~7명이 필요합니다');
    cfg.rounds = 7;
  }
  if (cfg.role === 'main' && players.length !== 7) throw new RangeError('무거운 13 메인 매치는 7명이 필요합니다');
  const st = { rng: seed >>> 0 };
  const rng = rngOf(st);
  const seats = rng.shuffle(players.map((p) => p.id));                 // 좌석 공개 추첨
  Object.assign(st, {
    cfg: { role: cfg.role ?? null, subMs: cfg.subMs, placeMs: cfg.placeMs, rounds: cfg.rounds, bust: cfg.bust, refillEvery: cfg.refillEvery },
    seats, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    lead: rng.pick(seats),                                              // 단독 개최의 첫 선은 추첨
    round: 1, phase: 'submit', deadline: now + cfg.subMs,
    hand: Object.fromEntries(seats.map((id) => [id, fullHand()])),
    sub: {}, ped: { R: [], G: [], B: [] },
    pen: Object.fromEntries(seats.map((id) => [id, 0])), penAt: Object.fromEntries(seats.map((id) => [id, 0])), penSeq: 0,
    queue: [], held: [], heldUsed: {}, cur: null, curKind: null, turnNo: 0, log: [], roundPen: null, prev: null, lots: null,
  });
  return st;
}

/** 선부터 시계 방향 순서. */
function fromLead(st) {
  const i = st.seats.indexOf(st.lead);
  return st.seats.slice(i).concat(st.seats.slice(0, i));
}

function lockRound(st, now) {
  const order = fromLead(st);
  for (const id of order) {
    const { n, c } = st.sub[id];
    st.hand[id].nums = st.hand[id].nums.filter((x) => x !== n);
    st.hand[id].chips[c]--;
  }
  const rainbow = order.filter((id) => st.sub[id].c === 'W');
  const rest = order.filter((id) => st.sub[id].c !== 'W');
  rest.sort((a, b) => st.sub[b].n - st.sub[a].n || order.indexOf(a) - order.indexOf(b));   // 큰 숫자부터, 같으면 선부터
  Object.assign(st, { queue: rainbow.concat(rest), held: [], heldUsed: {}, log: [], roundPen: null, phase: 'place', deadline: null });
  advance(st, now);
}

function advance(st, now) {
  const turn = (id, kind) => { st.cur = id; st.curKind = kind; st.turnNo = (st.turnNo || 0) + 1; st.deadline = st.cfg.placeMs ? now + st.cfg.placeMs : null; };
  for (;;) {
    if (st.queue.length) return turn(st.queue[0], 'normal');                           // 놓을지 보류할지 본인이 정한다
    if (!st.held.length) return endRound(st, now);
    const id = st.held[st.held.length - 1];                                            // 보류한 역순
    if (st.sub[id].c === 'W') return turn(id, 'held');                                 // 무지개는 실제로 놓을 때 받침대를 고른다
    st.held.pop();
    place(st, id, st.sub[id].c);
  }
}

function place(st, id, to, late = false) {
  const n = st.sub[id].n;
  const before = st.ped[to].length;
  const sum = st.ped[to].reduce((a, x) => a + x, 0) + n;
  let pen = 0;
  if (sum >= st.cfg.bust) {
    pen = before;                                                                      // 먼저 있던 바위 개수만큼 벌점
    st.ped[to] = [n];                                                                  // 새 바위만 남긴다
    st.pen[id] += pen;
    st.penAt[id] = ++st.penSeq;
    st.roundPen = id;
  } else st.ped[to].push(n);
  st.log.push({ id, n, c: st.sub[id].c, to, sum, pen, ...(st.sub[id].auto ? { auto: true } : {}), ...(late ? { late: true } : {}) });
}

function endRound(st, now) {
  if (st.roundPen) st.lead = st.roundPen;                                              // 벌점이 없던 판은 선 유지
  st.prev = { round: st.round, log: st.log, sub: st.sub };
  st.cur = null; st.curKind = null; st.sub = {};
  if (st.round >= st.cfg.rounds) {
    if (!['main', 'revival'].includes(st.cfg.role)) {
      const rng = rngOf(st);
      st.lots = Object.fromEntries(st.seats.map((id) => [id, rng.next()]));            // 탈락 경계 동률에만 쓰는 추첨값
    }
    st.phase = 'over';
    st.deadline = null;
    return;
  }
  if (st.round % st.cfg.refillEvery === 0) for (const id of st.seats) st.hand[id] = fullHand();   // 손패와 색 칩만 복구
  st.round++;
  st.phase = 'submit';
  st.deadline = now + st.cfg.subMs;
}

const pedSum = (st, c) => st.ped[c].reduce((a, x) => a + x, 0);

/**
 * 자리를 비운 사람 몫을 놓을 받침대 고르기(사용자 결정 12/05).
 * 합이 가장 큰 받침대 → 바위가 가장 많은 받침대 → (색 칩을 고를 때) 그 색 칩이 더 많이 남은 쪽 → 왼쪽(빨강·초록·파랑 순).
 */
export function pickPed(st, colors, chips = null) {
  return colors.slice().sort((a, b) => pedSum(st, b) - pedSum(st, a) || st.ped[b].length - st.ped[a].length
    || (chips ? chips[b] - chips[a] : 0) || COLORS.indexOf(a) - COLORS.indexOf(b))[0];
}

/**
 * 미제출 처리(사용자 결정 12/05): 남은 숫자 중 가장 큰 수를, 남은 색 칩 가운데 위 우선순위로 고른 색으로 낸다.
 * 남은 색 칩이 무지개뿐이면 무지개를 내고, 놓을 받침대는 놓는 차례에 같은 우선순위로 고른다.
 */
function autoPair(st, pid) {
  const hand = st.hand[pid];
  const have = COLORS.filter((c) => hand.chips[c] > 0);
  return { n: Math.max(...hand.nums), c: have.length ? pickPed(st, have, hand.chips) : 'W', auto: true };
}

export function applyAction(st, pid, a, ctx) {
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    if (st.phase !== 'place' || !st.cur) return fail('지금은 대신 진행할 일이 없습니다');
    return autoPlace(st, ctx.now);
  }
  if (!st.seats.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (a.r !== st.round) return fail('지난 라운드의 입력입니다');
  if (a.t === 'submit') {
    if (st.phase !== 'submit') return fail('지금은 낼 수 없습니다');
    if (ctx.now >= st.deadline) return fail('제한시간이 끝났습니다');
    const hand = st.hand[pid];
    if (!hand.nums.includes(a.n)) return fail('남아 있지 않은 숫자입니다');
    if (!(hand.chips[a.c] > 0)) return fail('남아 있지 않은 색 칩입니다');
    st.sub[pid] = { n: a.n, c: a.c };
    if (st.seats.every((id) => st.sub[id])) lockRound(st, ctx.now);
    return ok('제출했습니다');
  }
  if (st.phase !== 'place' || st.cur !== pid) return fail('내 차례가 아닙니다');
  if (st.deadline && ctx.now >= st.deadline) return fail('제한시간이 끝났습니다');
  if (a.t === 'hold') {
    if (st.curKind !== 'normal') return fail('이미 보류한 뒤입니다');
    if (st.heldUsed[pid]) return fail('보류는 라운드에 한 번입니다');
    st.queue.shift();
    st.held.push(pid);
    st.heldUsed[pid] = true;
    st.log.push({ id: pid, hold: true });
    advance(st, ctx.now);
    return ok('보류했습니다');
  }
  if (a.t === 'place') {
    const chip = st.sub[pid].c;
    if (chip === 'W' && !COLORS.includes(a.to)) return fail('놓을 받침대를 골라 주세요');
    return doPlace(st, pid, chip === 'W' ? a.to : chip, ctx.now);
  }
  return fail('알 수 없는 입력입니다');
}

function doPlace(st, id, to, now, late = false) {
  if (st.curKind === 'normal') st.queue.shift(); else st.held.pop();
  place(st, id, to, late);
  advance(st, now);
  return ok();
}

/** 차례인 사람 몫을 보류 없이 바로 놓는다(30초를 넘겼거나 공용 화면에서 대신 진행을 눌렀을 때). 무지개는 합이 가장 큰 받침대로. */
function autoPlace(st, now) {
  const chip = st.sub[st.cur].c;
  return doPlace(st, st.cur, chip === 'W' ? pickPed(st, COLORS) : chip, now, true);
}

const placeTimer = (st) => `pl${st.round}.${st.turnNo || 0}`;

export function timers(st) {
  if (st.phase === 'submit') return [{ id: 'sub' + st.round, at: st.deadline }];
  if (st.phase === 'place' && st.cur && st.deadline) return [{ id: placeTimer(st), at: st.deadline }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'place') { if (st.cur && id === placeTimer(st)) autoPlace(st, ctx.now); return; }   // 놓는 차례 시간 초과
  if (st.phase !== 'submit' || id !== 'sub' + st.round) return;
  for (const pid of st.seats) if (!st.sub[pid]) st.sub[pid] = autoPair(st, pid);
  lockRound(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

// 마지막 바위를 놓자마자 다음 제출이 열린다. 제출 중에는 거래를 열지 않는다.
export const gbBreak = () => false;

export function publicView(st) {
  const open = st.phase !== 'submit';                         // 전원이 낸 뒤에만 공개
  return {
    role: st.cfg.role ?? null, phase: st.phase, round: st.round, rounds: st.cfg.rounds, bust: st.cfg.bust, lead: st.lead, deadline: st.deadline,
    seats: st.seats.map((id) => ({ id, name: st.names[id], pen: st.pen[id], done: !!st.sub[id] })),
    ped: st.ped,
    shown: open ? st.sub : null,
    queue: st.queue, held: st.held, cur: st.cur, curKind: st.curKind,
    log: st.log, prev: st.prev,
  };
}

export function playerView(st, pid) {
  const mine = st.sub[pid] || null;
  const myTurn = st.phase === 'place' && st.cur === pid;
  return {
    hand: st.hand[pid], mine,
    canHold: myTurn && st.curKind === 'normal' && !st.heldUsed[pid],
    mustPick: myTurn && !!mine && mine.c === 'W',
  };
}

export const isOver = (st) => st.phase === 'over';

/** 벌점이 적은 순, 같으면 더 일찍 마지막 벌점을 받은 사람이 위. 둘 다 같으면(무벌점끼리) 공동 순위. */
export function standings(st) {
  const order = st.seats.slice().sort((a, b) => st.pen[a] - st.pen[b] || st.penAt[a] - st.penAt[b]);
  let rank = 0;
  return order.map((id, i) => {
    const p = order[i - 1];
    if (i === 0 || st.pen[p] !== st.pen[id] || st.penAt[p] !== st.penAt[id]) rank = i + 1;
    return { id, rank, pen: st.pen[id] };
  });
}

export function getResult(st) {
  const table = standings(st);
  const rankings = table.map((x) => ({ ids: [x.id], name: st.names[x.id], rank: x.rank, label: `벌점 ${x.pen}` }));
  if (['main', 'revival'].includes(st.cfg.role)) {
    return {
      rankings, unranked: [], eliminated: [], rewards: [],
      note: '벌점이 적은 순입니다. 같으면 마지막 벌점을 먼저 받은 사람이 앞서고 무벌점끼리는 공동 순위입니다.',
    };
  }
  const cut = st.seats.length >= 7 ? 2 : 1;
  const lots = st.lots || {};
  const byWorst = table.slice().sort((a, b) => b.rank - a.rank || (lots[a.id] || 0) - (lots[b.id] || 0));   // 경계 동률만 추첨
  const eliminated = byWorst.slice(0, cut).map((x) => x.id);
  const first = table.filter((x) => x.rank === 1).map((x) => x.id);
  return {
    rankings,
    unranked: [], eliminated,
    rewards: [{ ids: first, amount: Math.floor(4 / first.length), unit: '피스', note: '매뉴얼 기준(1위 4개, 공동이면 나누고 나머지는 버림)' }],
    note: `${st.seats.length}명 기준 하위 ${cut}명 탈락`,
  };
}
