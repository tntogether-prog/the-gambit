// 양면포커 (매뉴얼 25·28, 기본은 시즌 4 구성: 200장·칩 40개씩) 규칙.
// 앞면과 뒷면에 숫자가 하나씩 적힌 카드를 한 장씩 받는다. 앞면은 모두에게 보이고 뒷면은 자기만 본다.
// 처음 걸 때 앞·뒤 가운데 승부할 면을 정하고, 그 판에는 바꾸지 못한다. 상대의 첫 베팅에 "양면"으로 답하면 두 숫자가 모두 커야 이긴다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'double-sided-poker', name: '양면포커', kind: 'duel', source: '매뉴얼 25·28',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '카드의 앞면은 모두가 보고 뒷면은 나만 봅니다. 앞·뒤·양면 가운데 하나로 승부해 칩을 가져옵니다.',
  rules: [
    '판마다 카드를 한 장 받습니다. 앞면 숫자는 서로 보이고, 뒷면 숫자는 나만 봅니다. 뒷면은 앞면과 홀짝이 반대입니다.',
    '처음 걸 때 앞면과 뒷면 가운데 승부할 면을 정합니다. 어느 면인지는 상대에게 알려집니다.',
    '번갈아 더 걸기, 맞춰서 공개, 포기 가운데 하나를 고릅니다. 공개하면 정한 면의 숫자가 큰 쪽이 판돈을 가져갑니다.',
    '양면은 선의 첫 베팅에 두 배를 내고 선언합니다. 내 두 숫자가 모두 선의 숫자보다 크면 판돈에 10개를 더 받고, 아니면 판돈을 내줍니다.',
    '60초 안에 고르지 않으면 포기입니다(양면 선언을 받았으면 공개). 칩을 모두 잃으면 집니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '판마다 카드를 한 장씩 받습니다. 앞면(1~10)은 모두에게 보이고, 뒷면(앞면과 홀짝이 반대인 수)은 자기 폰에만 보입니다.',
    '칩 40개씩으로 시작합니다. 판마다 기본금 1개를 내고 선부터 번갈아 고릅니다. 선은 판마다 바뀝니다.',
    '처음 걸 때 앞면과 뒷면 가운데 승부할 면을 정합니다. 정한 면은 상대에게 알려지고 그 판에는 바꿀 수 없습니다.',
    '선은 1개 이상 더 걸거나 포기합니다. 그 뒤로는 맞춰서 공개하거나, 맞추고 더 걸거나, 포기합니다. 공개하면 정한 면의 숫자가 큰 쪽이 판돈을 가져가고, 같으면 다음 판으로 넘깁니다. 세 판 이어서 같으면 쌓인 판돈은 추첨으로 한 사람이 가져갑니다.',
    '양면: 선이 처음 건 것에 답할 때만 선언할 수 있고, 선이 건 개수의 두 배를 냅니다. 선은 더 내지 않고 공개하거나 포기합니다.',
    '양면은 내 두 숫자가 모두 선이 정한 숫자보다 커야 이깁니다. 이기거나 선이 포기하면 판돈에 더해 선에게 남은 칩에서 10개(모자라면 남은 만큼)를 받고, 하나라도 같거나 작으면 판돈을 내줍니다.',
    '기본금을 내고 나서 더 걸 칩이 없으면 걸지 않고 앞면끼리 바로 비교합니다. 넘어온 판돈이 있는데 기본금을 낼 칩이 없어도 앞면끼리 한 번 비교합니다.',
    '칩을 모두 잃으면 집니다. 60판이 지나면 넘어온 판돈부터 걸지 않고 앞면끼리 가린 뒤, 칩이 많은 사람이 이깁니다. 칩이 같으면 걸지 않고 앞면끼리 겨루고, 세 번 이어서 같으면 추첨입니다.',
    '고르는 시간은 60초입니다. 넘기면 포기로 하지만, 양면 선언을 받은 사람은 포기가 아니라 자기가 정한 면으로 공개합니다(포기하면 남은 칩에서 최대 10개를 더 내므로, 공개해도 포기보다 불리하지 않습니다).',
  ],
};

// chips: 시작 칩. ante: 기본금. bonus: 양면이 통했을 때 더 받는 칩(상대가 가진 만큼까지). betMs: 한 번 고르는 시간(매뉴얼에 없어 정한 값).
// showMs: 판 결과를 보여 주는 시간. maxHands: 판 수 한도. tieLot: 이만큼 이어서 같으면 판돈을 추첨으로 준다.
// season: 4면 앞 1~10 × 홀짝이 반대인 뒤 다섯 가지 × 네 벌 = 200장. 3이면 앞뒤가 다른 모든 순서쌍 90장이고, chips를 따로 주지 않으면 30개로 시작한다.
const DEFAULTS = { chips: 40, ante: 1, bonus: 10, betMs: 60000, showMs: 8000, maxHands: 60, tieLot: 3, season: 4 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
const SIDES = ['F', 'B'];

/** 섞기 전의 카드 묶음. 카드 한 장은 { f: 앞, b: 뒤 }. */
export function freshDeck(season = 4) {
  const deck = [];
  for (let f = 1; f <= 10; f++) {
    for (let b = 1; b <= 10; b++) {
      if (season === 3) { if (f !== b) deck.push({ f, b }); }
      else if ((f + b) % 2 === 1) for (let c = 0; c < 4; c++) deck.push({ f, b });
    }
  }
  return deck;
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  if (cfg.season === 3 && config.chips === undefined) cfg.chips = 30;  // 시즌 3 구성은 시작 칩이 30개
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { chips: cfg.chips, ante: cfg.ante, bonus: cfg.bonus, betMs: cfg.betMs, showMs: cfg.showMs, maxHands: cfg.maxHands, tieLot: cfg.tieLot, season: cfg.season === 3 ? 3 : 4 },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    first: rngOf(st).pick(pids),                                      // 첫 선은 추첨, 그 뒤로는 판마다 바뀐다
    hand: 0, deck: [], deckNo: 0, card: null,
    phase: 'bet', deadline: null, lead: null, cur: null, k: 0,        // phase: bet(걸기) → answer(양면 선언에 답하기) → show(판 결과) → over
    stack: Object.fromEntries(pids.map((id) => [id, cfg.chips])),
    bet: Object.fromEntries(pids.map((id) => [id, 0])),
    side: Object.fromEntries(pids.map((id) => [id, null])),           // 이번 판에 정한 면: 'F'(앞), 'B'(뒤), 'D'(양면). 정하기 전에는 null
    lastAdd: 0,                                                       // 방금 건 사람이 이번에 더 낸 칩. 양면 선언은 이것의 두 배를 낸다
    carry: 0,                                                         // 비겨서 다음 판으로 넘어온 판돈
    acts: [],                                                         // 이번 판에 고른 것: { by, t, n, total, side, auto }
    show: null,                                                       // 방금 끝난 판: { kind, fronts, backs, sides, nums, win, pot, tie, lot, folder, dbl, bonus, auto }
    tieRun: 0, seq: 0, winner: null, how: null,
  });
  startHand(st, now);
  return st;
}

const other = (st, id) => st.pids.find((x) => x !== id);
/** 이번 판에 한 사람이 걸 수 있는 가장 큰 합계: 두 사람이 모두 낼 수 있는 만큼. */
export const capOf = (st) => Math.min(...st.pids.map((id) => st.stack[id] + st.bet[id]));
/** 정한 면의 숫자. 양면은 숫자 하나가 아니므로 null. */
const numOf = (card, side) => (side === 'F' ? card.f : side === 'B' ? card.b : null);
const potOf = (st) => st.bet[st.pids[0]] + st.bet[st.pids[1]] + st.carry;
const fronts = (st) => Object.fromEntries(st.pids.map((id) => [id, st.card[id].f]));

/** 한 장씩 나눈다. 카드가 떨어지면 모두 모아 새로 섞는다. */
function deal(st) {
  if (st.deck.length < 2) { st.deck = rngOf(st).shuffle(freshDeck(st.cfg.season)); st.deckNo++; }
  const [a, b] = st.pids;
  st.card = { [a]: st.deck.pop(), [b]: st.deck.pop() };
  st.side = { [a]: null, [b]: null };
  st.lastAdd = 0;
}

function toShow(st, show, now) {
  for (const id of st.pids) st.bet[id] = 0;
  Object.assign(st, { show: { ...show, fronts: fronts(st) }, phase: 'show', cur: null, seq: st.seq + 1, deadline: now + st.cfg.showMs });
}

/**
 * 정한 면끼리 비교한다. kind: 'showdown'(맞춰서 공개), 'allin'(더 걸 칩이 없어 바로 공개), 'nobet'(넘어온 판돈을 걸지 않고 가림),
 * 'final'(60판 뒤 칩이 같을 때의 한 장 승부). 걸지 않는 세 가지는 앞면끼리 비교한다.
 */
function compare(st, kind, now) {
  const [a, b] = st.pids;
  if (kind !== 'showdown') st.side = { [a]: 'F', [b]: 'F' };
  const nums = { [a]: numOf(st.card[a], st.side[a]), [b]: numOf(st.card[b], st.side[b]) };
  const pot = potOf(st);
  let win = nums[a] > nums[b] ? a : nums[b] > nums[a] ? b : null;
  const tie = !win;
  let lot = false;
  if (tie) {
    st.tieRun++;
    if (st.tieRun >= st.cfg.tieLot) { win = rngOf(st).pick(st.pids); lot = true; }   // 세 번 이어서 같으면 추첨
  }
  if (win) { st.stack[win] += pot; st.carry = 0; st.tieRun = 0; } else st.carry = pot;   // 같으면 판돈은 다음 판으로
  const backs = Object.fromEntries(st.pids.filter((id) => st.side[id] === 'B').map((id) => [id, st.card[id].b]));   // 뒷면으로 승부한 사람의 뒷면만 드러난다
  toShow(st, { kind, sides: { ...st.side }, nums, backs, win, pot, tie, lot }, now);
}

/** 양면 선언을 받은 사람이 공개했다. 선언한 사람의 두 숫자가 모두 상대가 정한 숫자보다 커야 통한다. */
function openDouble(st, now, auto = false) {
  const by = st.pids.find((id) => st.side[id] === 'D'), opp = other(st, by);
  const pot = potOf(st);
  const x = numOf(st.card[opp], st.side[opp]);
  const good = st.card[by].f > x && st.card[by].b > x;
  const win = good ? by : opp;
  const bonus = good ? Math.min(st.cfg.bonus, st.stack[opp]) : 0;     // 통하면 판돈에 더해 상대 칩 10개(가진 만큼까지). 안 통했을 때 거꾸로 내는 10개는 없다
  st.stack[win] += pot + bonus;
  if (good) st.stack[opp] -= bonus;
  st.carry = 0;
  st.tieRun = 0;
  st.acts.push({ by: opp, t: 'open', n: 0, total: st.bet[opp], side: st.side[opp], auto });
  const backs = { [by]: st.card[by].b };
  if (st.side[opp] === 'B') backs[opp] = st.card[opp].b;
  toShow(st, { kind: 'double', sides: { ...st.side }, nums: { [opp]: x }, backs, win, pot, tie: false, lot: false, dbl: { by, good }, bonus, auto }, now);
}

function fold(st, pid, now, auto = false) {
  const opp = other(st, pid);
  const pot = potOf(st);
  const toDouble = st.phase === 'answer';
  const bonus = toDouble ? Math.min(st.cfg.bonus, st.stack[pid]) : 0;   // 양면 선언에 포기하면 판돈에 더해 10개(가진 만큼까지)를 낸다
  st.stack[opp] += pot + bonus;
  st.stack[pid] -= bonus;
  st.carry = 0;
  st.tieRun = 0;
  st.acts.push({ by: pid, t: 'fold', n: 0, total: st.bet[pid], side: st.side[pid], auto });
  toShow(st, { kind: 'fold', sides: { ...st.side }, nums: {}, backs: {}, win: opp, pot, tie: false, lot: false, folder: pid, dbl: toDouble ? { by: opp, good: null } : null, bonus, auto }, now);
}

function startHand(st, now) {
  st.hand++;
  st.lead = st.hand % 2 === 1 ? st.first : other(st, st.first);
  deal(st);
  for (const id of st.pids) { st.stack[id] -= st.cfg.ante; st.bet[id] = st.cfg.ante; }
  Object.assign(st, { acts: [], k: 0, show: null });
  if (capOf(st) <= st.cfg.ante) return compare(st, 'allin', now);    // 기본금을 내고 나서 더 걸 칩이 없으면 앞면끼리 바로 공개
  Object.assign(st, { phase: 'bet', cur: st.lead, deadline: now + st.cfg.betMs });
}

function finish(st, winner, how) { Object.assign(st, { winner, how, phase: 'over', cur: null, deadline: null }); }

/** 판 결과를 보여 준 뒤: 끝났는지 보고, 아니면 다음 판을 연다. */
function advance(st, now) {
  const last = st.show;
  if (last && last.kind === 'final' && last.win) return finish(st, last.win, last.lot ? 'lot' : 'final');
  const [a, b] = st.pids;
  const broke = st.pids.filter((id) => st.stack[id] < st.cfg.ante);
  const capped = st.hand >= st.cfg.maxHands;
  const bare = () => { Object.assign(st, { acts: [], k: 0 }); deal(st); };   // 걸지 않는 비교: 지난 판에 고른 것은 지우고 새 카드를 받는다
  if (st.carry > 0 && (broke.length || capped)) { bare(); return compare(st, 'nobet', now); }   // 넘어온 판돈: 기본금을 못 내면(또는 60판 뒤) 걸지 않고 앞면끼리 비교
  if (broke.length) return finish(st, other(st, broke[0]), 'bust');
  if (capped) {
    if (st.stack[a] !== st.stack[b]) return finish(st, st.stack[a] > st.stack[b] ? a : b, 'cap');
    bare();
    return compare(st, 'final', now);                                 // 60판 뒤 칩이 같으면 걸지 않고 앞면 한 장 승부
  }
  startHand(st, now);
}

/** 처음 거는 사람은 면을 함께 정한다. 이미 정했으면 다른 면을 보낼 수 없다. 문제가 있으면 안내 문구를 돌려준다. */
function sideError(st, pid, a) {
  if (st.side[pid]) return a.side !== undefined && a.side !== st.side[pid] ? '이번 판에는 정한 면을 바꿀 수 없습니다' : null;
  return SIDES.includes(a.side) ? null : '앞면과 뒷면 가운데 승부할 면을 먼저 정해야 합니다';
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                              // 공용 화면의 "대신 진행"
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');
    if (st.phase === 'bet') { fold(st, st.cur, now, true); return ok('포기로 처리했습니다'); }
    if (st.phase === 'answer') { openDouble(st, now, true); return ok('공개로 처리했습니다'); }
    if (st.phase === 'show') { advance(st, now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase !== 'bet' && st.phase !== 'answer') return fail('지금은 고를 수 없습니다');
  if (a.h !== st.hand || a.k !== st.k) return fail('지난 차례의 입력입니다');
  if (pid !== st.cur) return fail('내 차례가 아닙니다');
  if (now >= st.deadline) return fail('제한시간이 끝났습니다');
  const opp = other(st, pid);
  if (a.t === 'fold') { fold(st, pid, now); return ok(); }
  if (st.phase === 'answer') {                                        // 양면 선언을 받았다: 더 내지 않고 공개하거나 포기한다
    if (a.t !== 'open') return fail('공개하거나 포기해야 합니다');
    openDouble(st, now);
    return ok();
  }
  if (a.t === 'open') return fail('상대가 양면을 선언했을 때만 고를 수 있습니다');
  if (a.t === 'double') {
    if (st.side[pid]) return fail('승부할 면을 이미 정했습니다');
    if (st.bet[opp] <= st.bet[pid] || st.lastAdd < 1) return fail('상대가 먼저 걸어야 양면을 선언할 수 있습니다');
    const cost = 2 * st.lastAdd;
    if (st.stack[pid] < cost) return fail(`양면에는 ${cost}개가 필요합니다. 다른 것을 골라 주세요`);
    st.stack[pid] -= cost;
    st.bet[pid] += cost;
    st.side[pid] = 'D';
    st.acts.push({ by: pid, t: 'double', n: cost, total: st.bet[pid], side: 'D', auto: false });
    Object.assign(st, { phase: 'answer', k: st.k + 1, cur: opp, deadline: now + st.cfg.betMs });
    return ok();
  }
  if (a.t === 'call') {
    if (st.bet[opp] <= st.bet[pid]) return fail('선은 1개 이상 더 걸거나 포기해야 합니다');
    const bad = sideError(st, pid, a);
    if (bad) return fail(bad);
    st.side[pid] = st.side[pid] || a.side;
    st.stack[pid] -= st.bet[opp] - st.bet[pid];
    st.bet[pid] = st.bet[opp];
    st.acts.push({ by: pid, t: 'call', n: 0, total: st.bet[pid], side: st.side[pid], auto: false });
    compare(st, 'showdown', now);
    return ok();
  }
  if (a.t !== 'raise') return fail('알 수 없는 입력입니다');
  if (!Number.isInteger(a.n) || a.n < 1) return fail('1개 이상 더 걸어야 합니다');
  const total = st.bet[opp] + a.n;
  if (total > capOf(st)) return fail('두 사람이 모두 낼 수 있는 만큼까지만 걸 수 있습니다');
  const bad = sideError(st, pid, a);
  if (bad) return fail(bad);
  st.side[pid] = st.side[pid] || a.side;
  st.lastAdd = total - st.bet[pid];
  st.stack[pid] -= st.lastAdd;
  st.bet[pid] = total;
  st.acts.push({ by: pid, t: 'raise', n: a.n, total, side: st.side[pid], auto: false });
  Object.assign(st, { k: st.k + 1, cur: opp, deadline: now + st.cfg.betMs });
  return ok();
}

const timerId = (st) => (st.phase === 'show' ? `s${st.seq}` : `b${st.hand}.${st.k}`);

export function timers(st) { return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }]; }

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  if (st.phase === 'bet') fold(st, st.cur, ctx.now, true);            // 시간 초과: 포기
  else if (st.phase === 'answer') openDouble(st, ctx.now, true);      // 양면 선언에 답하지 않으면 공개(포기는 공개보다 나을 수 없다)
  else advance(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  const [a, b] = st.pids;
  const me = st.cur, opp = me ? other(st, me) : null;
  return {
    phase: st.phase, hand: st.hand, maxHands: st.cfg.maxHands, pids: st.pids, names: st.names,
    lead: st.lead, cur: st.cur, k: st.k, deadline: st.deadline, seq: st.seq,
    stack: st.stack, bet: st.bet, carry: st.carry, pot: st.bet[a] + st.bet[b] + st.carry, cap: capOf(st),
    fronts: st.card ? fronts(st) : null,                               // 앞면은 누구에게나 보인다
    side: st.side,                                                     // 정한 면도 누구에게나 보인다(뒷면 숫자는 아니다)
    // 지금 차례인 사람이 양면을 선언할 수 있을 때의 값(면을 아직 안 정했고 상대가 걸어 둔 때). 칩이 모자라도 값은 보여 준다
    dblCost: st.phase === 'bet' && me && !st.side[me] && st.bet[opp] > st.bet[me] && st.lastAdd > 0 ? 2 * st.lastAdd : 0,
    bonus: st.cfg.bonus, season: st.cfg.season,
    deckLeft: st.deck.length, deckNo: st.deckNo, acts: st.acts,
    show: st.phase === 'show' || st.phase === 'over' ? st.show : null,   // 뒷면 숫자는 그 면으로 승부해 공개한 판의 결과에만 들어 있다
    tieRun: st.tieRun, winner: st.winner, how: st.how,
  };
}

/** 내 폰에는 내 카드의 앞뒤가 모두 보인다. */
export function playerView(st, pid) {
  if (!st.pids.includes(pid) || !st.card) return { f: null, b: null };
  return { f: st.card[pid].f, b: st.card[pid].b };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const w = st.winner, l = other(st, w);
  const label = {
    bust: `승리 · 칩 ${st.stack[w]}개`,
    cap: `승리 · ${st.cfg.maxHands}판 뒤 칩 ${st.stack[w]} 대 ${st.stack[l]}`,
    final: `승리 · ${st.cfg.maxHands}판 뒤 칩이 같아 앞면 한 장 승부`,
    lot: `추첨 승 · ${st.cfg.maxHands}판 뒤 칩도 카드도 같음`,
  }[st.how];
  return {
    rankings: [
      { ids: [w], name: st.names[w], rank: 1, label },
      { ids: [l], name: st.names[l], rank: 2, label: st.how === 'bust' ? '패배 · 칩을 모두 잃음' : '패배' },
    ],
    unranked: [], eliminated: [l], rewards: [], note: `${st.hand}판`,
  };
}
