// 저격 홀덤 (매뉴얼 15) 규칙.
// 숫자 1~10이 네 장씩 든 40장을 쓴다. 판마다 기본금을 내고 손패 2장을 받는다. 공용 카드 2장이 열리면 1차 베팅, 2장이 더 열리면 2차 베팅을 한다.
// 패를 열기 전에 남은 사람이 선부터 한 번씩 "족보 + 숫자"를 저격하거나 지나간다. 저격당한 족보는 모두 꼴찌가 된다.
// 칩이 생존선(5명이 60개씩이면 75개) 이상이 되면 그만큼 내고 생존이 확정되고, 남는 칩은 남은 사람들에게 나눠 준다. 끝까지 남은 한 사람이 탈락한다.
// 생존선은 "시작 칩 × 인원 ÷ (인원 − 1)"이라서 판 위의 칩을 다 모으면 꼭 한 명만 빼고 생존한다(4명 80개, 3명 90개).

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'sniper-holdem', name: '저격 홀덤', kind: 'prison', source: '매뉴얼 15',
  minPlayers: 3, maxPlayers: 5, parity: 'any', needsOrder: false,
  summary: '숫자 카드로 하는 포커입니다. 칩을 생존선까지 모으면 생존하고, 끝까지 못 모은 한 사람이 탈락합니다.',
  rules: [
    '판마다 기본금 1개를 내고 손패 두 장을 받습니다. 공용 카드가 두 장씩 두 번 열리고, 그때마다 베팅합니다.',
    '공용 네 장과 손패 두 장으로 족보를 만듭니다. 높은 순서는 포카드, 풀하우스, 스트레이트, 트리플, 투페어, 원페어입니다.',
    '패를 열기 전에 저격할 수 있습니다. 7 트리플처럼 족보와 숫자를 부르면, 그 패를 가진 사람은 꼴찌가 됩니다.',
    '저격당하지 않은 가장 높은 족보가 판돈을 가져갑니다.',
    '칩이 생존선에 닿으면 생존하고, 남는 칩은 남은 사람들에게 나눠 줍니다. 생존선은 5명 75개, 4명 80개, 3명 90개입니다.',
    '손패를 보여 주면 안 됩니다. 말로 하는 약속은 됩니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '숫자 1~10이 네 장씩 든 40장을 씁니다(1이 가장 작음). 칩 60개씩으로 시작하고, 자리와 첫 선은 추첨, 선은 판마다 옆으로 넘어갑니다.',
    '판마다 기본금 1개를 내고 손패 2장을 받습니다(내 폰에만 보임). 공용 카드 2장이 열리면 1차, 2장이 더 열리면 2차 베팅입니다.',
    '베팅은 선부터 합니다. 처음 거는 사람은 1개 이상 또는 포기, 그 뒤로는 맞추기·더 걸기·포기. 한도는 그 판에서 가장 적은 칩 수입니다.',
    '족보는 공용 4장과 손패 2장으로 만듭니다. 포카드 › 풀하우스 › 스트레이트(10 다음 1은 안 됨) › 트리플 › 투페어 › 원페어 › 하이카드. 카드에 무늬가 없어 플러시는 없습니다.',
    '저격: 패를 열기 전에 남은 사람이 선부터 "7 트리플"처럼 족보와 숫자를 부르거나 지나갑니다. 저격당한 족보는 모두 꼴찌입니다.',
    '저격당하지 않은 가장 높은 족보가 판돈을 가져갑니다. 같으면 족보의 숫자, 손패의 높은 수, 낮은 수 순이고 끝까지 같으면 나눕니다.',
    '칩이 75개(4명 80개, 3명 90개)가 되면 그만큼 내고 생존합니다. 남는 칩은 남은 사람에게 나눠 주고, 마지막 한 사람이 탈락합니다.',
    '베팅 45초(넘기면 포기), 저격 30초(넘기면 지나감). 50판이 지나면 칩 순으로 생존합니다. 손패를 보여 주면 안 되고, 말로 하는 약속은 됩니다.',
  ],
};

// chips: 시작 칩. ante: 기본금. betMs: 베팅 한 번(매뉴얼 45초, 넘기면 포기). snipeMs: 저격 한 번(매뉴얼 30초, 넘기면 지나감).
// giveMs: 남는 칩 나누기(매뉴얼에 없어 정한 값). showMs: 판 결과를 보여 주는 시간. maxHands: 판 수 한도(매뉴얼 50판).
const DEFAULTS = { chips: 60, ante: 1, betMs: 45000, snipeMs: 30000, giveMs: 60000, showMs: 12000, maxHands: 50 };
/** 족보. 낮은 것부터. */
export const RANKS = ['high', 'pair', 'twopair', 'triple', 'straight', 'full', 'four'];
export const RANK_NAME = { high: '하이카드', pair: '원페어', twopair: '투페어', triple: '트리플', straight: '스트레이트', full: '풀하우스', four: '포카드' };
/** 저격할 때 부를 수 있는 가장 작은 숫자. 스트레이트는 1·2·3·4·5의 5부터, 투페어의 큰 페어는 2부터, 하이카드는 서로 다른 여섯 장의 가장 큰 수라 7부터다(1~6이면 스트레이트). */
export const SNIPE_MIN = { high: 7, pair: 1, twopair: 2, triple: 1, straight: 5, full: 1, four: 1 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
export const freshDeck = () => Array.from({ length: 40 }, (_, i) => (i % 10) + 1);
/** 생존선: 시작 칩 × 인원 ÷ (인원 − 1). */
export const lineOf = (chips, n) => Math.ceil((chips * n) / (n - 1));

/**
 * 카드 여러 장(공용 4 + 손패 2)으로 만드는 가장 높은 족보. nums는 족보의 숫자(앞의 것이 저격할 때 부르는 숫자).
 * 포카드·트리플·원페어는 묶음의 수, 풀하우스는 트리플 다음 페어, 투페어는 큰 페어 다음 작은 페어, 스트레이트·하이카드는 가장 큰 수.
 */
export function evaluate(cards) {
  const cnt = Array(11).fill(0);
  for (const c of cards) cnt[c]++;
  const atLeast = (n) => { const out = []; for (let v = 10; v >= 1; v--) if (cnt[v] >= n) out.push(v); return out; };
  const fours = atLeast(4), trips = atLeast(3), pairs = atLeast(2);
  if (fours.length) return { rank: 'four', nums: [fours[0]] };
  if (trips.length && pairs.length >= 2) return { rank: 'full', nums: [trips[0], pairs.find((v) => v !== trips[0])] };
  for (let top = 10; top >= 5; top--) if ([0, 1, 2, 3, 4].every((d) => cnt[top - d] > 0)) return { rank: 'straight', nums: [top] };
  if (trips.length) return { rank: 'triple', nums: [trips[0]] };
  if (pairs.length >= 2) return { rank: 'twopair', nums: [pairs[0], pairs[1]] };
  if (pairs.length) return { rank: 'pair', nums: [pairs[0]] };
  return { rank: 'high', nums: [Math.max(...cards)] };
}

/** 한 사람의 패. key는 겨룰 때 앞에서부터 비교하는 값: 족보의 높이, 족보의 숫자, 손패의 높은 수, 손패의 낮은 수. */
export function handOf(board, hole) {
  const e = evaluate([...board, ...hole]);
  const hi = Math.max(hole[0], hole[1]), lo = Math.min(hole[0], hole[1]);
  return { rank: e.rank, nums: e.nums, num: e.nums[0], key: [RANKS.indexOf(e.rank), ...e.nums, hi, lo] };
}

export function cmpKey(a, b) {
  for (let i = 0; i < Math.max(a.length, b.length); i++) { const d = (a[i] ?? 0) - (b[i] ?? 0); if (d) return d; }
  return 0;
}

/** 고르게 나누기: 칩이 가장 적은 사람에게 한 개씩 준다(같으면 to에 적힌 순서. 0개인 사람이 가장 먼저 받는다). */
export function evenGift(stack, to, left) {
  const have = Object.fromEntries(to.map((id) => [id, stack[id]]));
  const g = Object.fromEntries(to.map((id) => [id, 0]));
  for (let i = 0; i < left; i++) {
    let pick = to[0];
    for (const id of to) if (have[id] < have[pick]) pick = id;
    have[pick]++; g[pick]++;
  }
  return g;
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const seats = rngOf(st).shuffle(players.map((p) => p.id));           // 자리 추첨. seats[0]이 자리 1이고 첫 선이다
  Object.assign(st, {
    cfg: { chips: cfg.chips, ante: cfg.ante, betMs: cfg.betMs, snipeMs: cfg.snipeMs, giveMs: cfg.giveMs, showMs: cfg.showMs, maxHands: cfg.maxHands },
    line: cfg.line || lineOf(cfg.chips, seats.length),
    seats, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    stack: Object.fromEntries(seats.map((id) => [id, cfg.chips])),
    safe: [],                                                          // 생존선을 채워 생존이 확정된 사람(확정된 순서)
    dealer: null,                                                      // 이번 판의 선
    hand: 0, k: 0, seq: 0,
    phase: 'bet', round: 1, cur: null, deadline: null,
    hole: {}, board: [], open: 0,                                      // 손패, 공용 카드 넉 장, 그 가운데 열린 장수
    inHand: [], live: [], bet: {}, cap: 0, high: 0, opened: false, acted: {},
    acts: [],                                                          // 이번 판의 베팅 기록: { by, t, round, n, total, auto }
    snipes: [], sq: 0,                                                 // 이번 판의 저격: { by, rank, num } 또는 { by, pass: true, auto }
    show: null,                                                        // 방금 끝난 판
    give: null,                                                        // 남는 칩을 나누는 중: { by, left, to, must }
    gifts: [],                                                         // 방금 끝난 판 뒤에 나눠 준 것: { by, g, auto }
    out: null, how: null, byChips: null, lot: false,
  });
  startHand(st, now);
  return st;
}

/** from 자리부터 시계 방향으로 한 바퀴. */
const ring = (st, from) => { const i = st.seats.indexOf(from); return st.seats.map((_, j) => st.seats[(i + j) % st.seats.length]); };
/** 아직 생존을 확정하지 못한 사람(자리 순서). */
const waiting = (st) => st.seats.filter((id) => !st.safe.includes(id));
export const potOf = (st) => Object.values(st.bet).reduce((a, b) => a + b, 0);

function turnTo(st, id, now, ms) { st.cur = id; st.k++; st.deadline = now + ms; }

function startHand(st, now) {
  const able = waiting(st).filter((id) => st.stack[id] >= st.cfg.ante);
  if (able.length < 2) return finishByChips(st, 'alone');              // 판을 할 수 있는 사람이 한 명뿐: 칩이 많은 순서로 남은 자리를 채운다(매뉴얼)
  st.hand++;
  // 선은 판마다 한 자리씩 넘어간다(이번 판을 하는 사람 가운데 다음 사람)
  st.dealer = st.dealer === null ? able[0] : [...ring(st, st.dealer).slice(1), st.dealer].find((id) => able.includes(id));
  const order = ring(st, st.dealer).filter((id) => able.includes(id));
  const deck = rngOf(st).shuffle(freshDeck());                         // 판마다 40장을 새로 섞는다
  st.hole = {};
  for (const id of order) st.hole[id] = [deck.pop(), deck.pop()];
  st.board = [deck.pop(), deck.pop(), deck.pop(), deck.pop()];
  st.cap = Math.min(...order.map((id) => st.stack[id]));               // 이번 판에 한 사람이 걸 수 있는 가장 큰 합계(기본금 포함)
  st.bet = {};
  for (const id of order) { st.stack[id] -= st.cfg.ante; st.bet[id] = st.cfg.ante; }
  Object.assign(st, { inHand: order, live: order.slice(), high: st.cfg.ante, open: 2, acts: [], snipes: [], sq: 0, show: null, give: null, k: 0 });
  if (st.cap <= st.cfg.ante) { st.open = 4; return startSnipe(st, now); }   // 기본금만으로 한도가 찼다: 베팅 없이 넉 장을 열고 저격으로
  startRound(st, 1, now);
}

function startRound(st, round, now) {
  Object.assign(st, { phase: 'bet', round, opened: false, acted: {} });
  turnTo(st, st.live[0], now, st.cfg.betMs);
}

/** 베팅 하나를 처리한 뒤: 한 사람만 남았으면 그 사람이 가져가고, 모두 같은 개수를 걸었으면 다음 단계로 간다. */
function afterBet(st, pid, now) {
  if (st.live.length === 1) return winByFold(st, now);
  const next = ring(st, pid).slice(1).find((id) => st.live.includes(id) && (!st.acted[id] || st.bet[id] < st.high));
  if (next) return turnTo(st, next, now, st.cfg.betMs);
  if (st.round === 1) {
    st.open = 4;
    if (st.high < st.cap) return startRound(st, 2, now);               // 1차에 한도까지 걸었으면 2차 베팅은 건너뛴다
  }
  startSnipe(st, now);
}

function doFold(st, pid, now, auto = false) {
  st.live = st.live.filter((id) => id !== pid);
  st.acts.push({ by: pid, t: 'fold', round: st.round, n: 0, total: st.bet[pid], auto });
  afterBet(st, pid, now);
}

function startSnipe(st, now) {
  Object.assign(st, { phase: 'snipe', sq: 0 });
  turnTo(st, st.live[0], now, st.cfg.snipeMs);
}

function afterSnipe(st, now) {
  st.sq++;
  if (st.sq < st.live.length) return turnTo(st, st.live[st.sq], now, st.cfg.snipeMs);
  showdown(st, now);
}

function doPass(st, pid, now, auto = false) {
  st.snipes.push({ by: pid, pass: true, auto });
  afterSnipe(st, now);
}

/** 판돈을 받을 사람들에게 똑같이 나눈다. 나누고 남은 칩은 선부터 한 개씩. */
function pay(st, winners, pot) {
  const share = {};
  const base = Math.floor(pot / winners.length);
  let extra = pot % winners.length;
  for (const id of st.inHand) {
    if (!winners.includes(id)) continue;
    share[id] = base + (extra > 0 ? 1 : 0);
    if (extra > 0) extra--;
    st.stack[id] += share[id];
  }
  return share;
}

function winByFold(st, now) {
  const w = st.live[0];
  const pot = potOf(st);
  toShow(st, { kind: 'fold', pot, win: [w], share: pay(st, [w], pot), hands: null, sniped: [], allSniped: false }, now);
}

function showdown(st, now) {
  const hands = Object.fromEntries(st.live.map((id) => [id, { ...handOf(st.board, st.hole[id]), hole: st.hole[id] }]));
  const hit = (id) => st.snipes.some((s) => !s.pass && s.rank === hands[id].rank && s.num === hands[id].num);
  const sniped = st.live.filter(hit);
  const alive = st.live.filter((id) => !sniped.includes(id));
  let win = st.live;                                                   // 모두 저격당했으면 남은 사람 모두가 똑같이 나눈다
  if (alive.length) {
    const best = alive.reduce((a, b) => (cmpKey(hands[b].key, hands[a].key) > 0 ? b : a));
    win = alive.filter((id) => cmpKey(hands[id].key, hands[best].key) === 0);
  }
  const pot = potOf(st);
  toShow(st, { kind: 'showdown', pot, win, share: pay(st, win, pot), hands, sniped, allSniped: !alive.length }, now);
}

function toShow(st, show, now) {
  // 이 판으로 생존선에 닿은 사람(선부터). 생존 처리와 남는 칩 나누기는 결과를 보여 준 뒤에 한다.
  show.reach = ring(st, st.dealer).filter((id) => !st.safe.includes(id) && st.stack[id] >= st.line);
  for (const id of Object.keys(st.bet)) st.bet[id] = 0;
  Object.assign(st, { show, phase: 'show', cur: null, seq: st.seq + 1, deadline: now + st.cfg.showMs, gifts: [] });
}

/** 결과를 보여 준 뒤: 생존선에 닿은 사람을 선부터 차례로 생존 처리하고, 남는 칩을 나눈다. 더 없으면 다음 판을 연다. */
function settle(st, now) {
  for (;;) {
    const order = ring(st, st.dealer).filter((id) => !st.safe.includes(id));
    const s = order.find((id) => st.stack[id] >= st.line);
    if (!s) break;
    const left = st.stack[s] - st.line;
    st.safe.push(s);
    st.stack[s] = 0;
    const to = order.filter((id) => id !== s);
    if (to.length <= 1) {                                              // 남은 사람이 한 명: 그 사람이 탈락이다
      if (to.length && left) { st.stack[to[0]] += left; st.gifts.push({ by: s, g: { [to[0]]: left }, auto: true }); }
      break;
    }
    if (!left) continue;
    const must = to.filter((id) => st.stack[id] === 0);                // 칩이 0개인 사람에게는 1개 이상 줘야 한다
    if (left <= must.length) {                                         // 모자라거나 딱 맞으면 고를 것이 없다: 0개인 사람에게 선부터 1개씩
      const g = evenGift(st.stack, to, left);
      for (const id of to) st.stack[id] += g[id];
      st.gifts.push({ by: s, g, auto: true });
      continue;
    }
    st.give = { by: s, left, to, must };
    st.phase = 'give';
    turnTo(st, s, now, st.cfg.giveMs);
    return;
  }
  st.give = null;
  if (waiting(st).length <= 1) return finish(st, 'line', waiting(st)[0] ?? null);
  if (st.hand >= st.cfg.maxHands) return finishByChips(st, 'cap');
  startHand(st, now);
}

function applyGive(st, g, auto, now) {
  const { by, to } = st.give;
  for (const id of to) st.stack[id] += g[id] || 0;
  st.gifts.push({ by, g: Object.fromEntries(to.map((id) => [id, g[id] || 0])), auto });
  st.give = null;
  settle(st, now);
}

function finish(st, how, out) { Object.assign(st, { phase: 'over', cur: null, deadline: null, give: null, how, out }); }

/** 판 수 한도가 지났거나 판을 할 수 있는 사람이 한 명뿐일 때: 남은 생존 자리를 칩이 많은 순서로 채운다. 칩이 같으면 추첨. */
function finishByChips(st, how) {
  const rest = rngOf(st).shuffle(waiting(st)).sort((a, b) => st.stack[b] - st.stack[a]);
  const out = rest.pop();
  st.byChips = rest;
  st.lot = rest.length > 0 && st.stack[rest[rest.length - 1]] === st.stack[out];
  finish(st, how, out);
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                               // 공용 화면의 "대신 진행": 시간 초과와 같게 처리한다
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    if (st.phase === 'bet') { doFold(st, st.cur, now, true); return ok('포기로 처리했습니다'); }
    if (st.phase === 'snipe') { doPass(st, st.cur, now, true); return ok(); }
    if (st.phase === 'give') { applyGive(st, evenGift(st.stack, st.give.to, st.give.left), true, now); return ok(); }
    if (st.phase === 'show') { settle(st, now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (!st.seats.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase === 'show' || st.phase === 'over') return fail('지금은 고를 수 없습니다');
  if (a.h !== st.hand || a.k !== st.k) return fail('지난 차례의 입력입니다');
  if (pid !== st.cur) return fail('내 차례가 아닙니다');
  if (now >= st.deadline) return fail('제한시간이 끝났습니다');

  if (st.phase === 'bet') {
    if (a.t === 'fold') { doFold(st, pid, now); return ok(); }
    if (a.t === 'call') {
      if (!st.opened) return fail('처음 거는 사람은 1개 이상 걸거나 포기해야 합니다');
      st.stack[pid] -= st.high - st.bet[pid];
      st.bet[pid] = st.high;
      st.acted[pid] = true;
      st.acts.push({ by: pid, t: 'call', round: st.round, n: 0, total: st.high, auto: false });
      afterBet(st, pid, now);
      return ok();
    }
    if (a.t !== 'raise') return fail('알 수 없는 입력입니다');
    if (!Number.isInteger(a.n) || a.n < 1) return fail('1개 이상 걸어야 합니다');
    const total = st.high + a.n;
    if (total > st.cap) return fail(`이번 판에는 한 사람이 ${st.cap}개까지만 걸 수 있습니다`);
    st.stack[pid] -= total - st.bet[pid];
    st.bet[pid] = total;
    st.high = total;
    st.opened = true;
    st.acted = { [pid]: true };
    st.acts.push({ by: pid, t: 'raise', round: st.round, n: a.n, total, auto: false });
    afterBet(st, pid, now);
    return ok();
  }

  if (st.phase === 'snipe') {
    if (a.t === 'pass') { doPass(st, pid, now); return ok(); }
    if (a.t !== 'snipe') return fail('알 수 없는 입력입니다');
    if (!RANKS.includes(a.rank)) return fail('저격할 족보를 골라 주세요');
    if (!Number.isInteger(a.num) || a.num < SNIPE_MIN[a.rank] || a.num > 10) return fail('그 족보에 맞는 숫자를 골라 주세요');
    st.snipes.push({ by: pid, rank: a.rank, num: a.num });
    afterSnipe(st, now);
    return ok();
  }

  if (st.phase === 'give') {
    if (a.t !== 'give') return fail('알 수 없는 입력입니다');
    const { to, left, must } = st.give;
    const g = a.g;
    if (!g || typeof g !== 'object' || Array.isArray(g)) return fail('나눌 칩을 정해 주세요');
    if (Object.keys(g).some((id) => !to.includes(id))) return fail('남은 사람에게만 줄 수 있습니다');
    if (to.some((id) => g[id] !== undefined && (!Number.isInteger(g[id]) || g[id] < 0))) return fail('칩 수가 올바르지 않습니다');
    if (to.reduce((sum, id) => sum + (g[id] || 0), 0) !== left) return fail(`남는 칩 ${left}개를 모두 나눠야 합니다`);
    if (must.some((id) => !(g[id] >= 1))) return fail('칩이 0개인 사람에게는 1개 이상 줘야 합니다');
    applyGive(st, g, false, now);
    return ok();
  }
  return fail('알 수 없는 입력입니다');
}

const timerId = (st) => (st.phase === 'show' ? `s${st.seq}` : `${{ bet: 'b', snipe: 'n', give: 'g' }[st.phase]}${st.hand}.${st.k}`);

export function timers(st) { return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }]; }

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  if (st.phase === 'bet') doFold(st, st.cur, ctx.now, true);                                          // 45초 초과: 포기
  else if (st.phase === 'snipe') doPass(st, st.cur, ctx.now, true);                                   // 30초 초과: 지나감
  else if (st.phase === 'give') applyGive(st, evenGift(st.stack, st.give.to, st.give.left), true, ctx.now);   // 60초 초과: 칩이 적은 사람부터 고르게
  else settle(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  const over = st.phase === 'over';
  return {
    phase: st.phase, round: st.round, hand: st.hand, maxHands: st.cfg.maxHands, k: st.k, seq: st.seq,
    seats: st.seats.map((id, i) => ({ id, name: st.names[id], seat: i + 1 })),
    dealer: st.dealer, cur: st.cur, deadline: st.deadline,
    line: st.line, ante: st.cfg.ante, cap: st.cap, high: st.high, opened: st.opened,
    stack: st.stack, bet: st.bet, pot: potOf(st),
    safe: st.safe, inHand: st.inHand, live: st.live,
    board: st.board.slice(0, st.open),                                 // 열린 공용 카드만 나간다
    acts: st.acts, snipes: st.snipes,
    show: st.phase === 'bet' || st.phase === 'snipe' ? null : st.show, // 손패는 끝까지 간 판의 결과에만 들어 있다(포기한 사람의 손패는 어디에도 넣지 않는다)
    give: st.give, gifts: st.gifts,
    out: over ? st.out : null, how: st.how, byChips: st.byChips, lot: st.lot,
  };
}

/** 내 폰에는 내 손패가 보인다(포기한 뒤에도 그 판이 끝날 때까지). 공용 카드 넉 장이 다 열리면 지금 내 족보도 알려 준다. */
export function playerView(st, pid) {
  const hole = st.phase !== 'over' && st.inHand.includes(pid) ? st.hole[pid] : null;
  if (!hole) return { hole: null, best: null };
  const best = st.open === 4 ? handOf(st.board, hole) : null;
  return { hole, best: best && { rank: best.rank, num: best.num, nums: best.nums } };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const row = (id, rank, label) => ({ ids: [id], name: st.names[id], rank, label });
  const byChips = st.byChips || [];
  const lived = st.safe.length + byChips.length;
  const why = st.how === 'line' ? `${st.line}개를 못 채움` : `칩 ${st.stack[st.out]}개${st.lot ? '(같은 칩이라 추첨)' : '로 가장 적음'}`;
  return {
    rankings: [
      ...st.safe.map((id, i) => row(id, 1, `생존 · ${i + 1}번째로 ${st.line}개를 채움`)),
      ...byChips.map((id) => row(id, 1, `생존 · 칩 ${st.stack[id]}개`)),
      row(st.out, lived + 1, `탈락 · ${why}`),
    ],
    unranked: [], eliminated: [st.out], rewards: [],
    note: st.how === 'cap' ? `${st.cfg.maxHands}판이 지나 칩이 많은 순서로 남은 자리를 채웠습니다.` : `${st.hand}판 · 생존선 ${st.line}개`,
  };
}
