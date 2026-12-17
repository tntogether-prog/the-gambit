// 힛스테이 (매뉴얼 08, 데블스 플랜 3 준결승 메인매치) 규칙.
// 판마다 한계 숫자(5~12)를 뽑고 세 장씩 받는다. 한 장만 공개하고, 선부터 한 바퀴씩 한 장 더 받거나 멈춘다.
// 합이 한계 숫자를 넘지 않으면서 가장 큰 사람이 판돈을 가져간다. 카드 받기 앞뒤로 칩을 두 번 건다.
// 칩을 모두 잃으면 빠지고, 마지막까지 칩을 가진 사람이 1위다.

import { rngOf } from '../core/rng.js';

// chips: 시작 칩. ante: 첫 기본금. anteEvery: 이만큼의 판마다 기본금이 anteStep씩 오른다. maxHands: 판 수 한도.
// openMs: 공개할 한 장을 고르는 시간(매뉴얼에 없어 정한 값). turnMs: 한 차례(매뉴얼 45초). showMs: 판 결과를 보여 주는 시간.
const DEFAULTS = { chips: 30, ante: 1, anteEvery: 10, anteStep: 1, maxHands: 80, openMs: 45000, turnMs: 45000, showMs: 10000 };

// 같은 5명이라도 매뉴얼 기본판과 하루 진행의 준결승은 다르다. 인원으로 역할을 짐작하지 않는다(QUESTIONS 55-하).
const semiChips = (cfg) => `준결승에서는 기본 칩 ${cfg.chips ?? DEFAULTS.chips}개에 가진 갬빗을 모두 칩으로 바꿔 더합니다. 갬빗 1개는 칩 1개입니다.`;
const semiResult = '1위만 결승에 직행합니다. 나머지는 모두 탈락 매치에 나가 한 명만 결승에 진출합니다.';
function rulesFor(n, cfg = {}) {
  const semi = cfg.role === 'semi';
  return [
    ...(semi ? [semiChips(cfg)] : []),
    '판마다 기본금을 내고 한계 숫자가 정해집니다. 카드 세 장을 받아 한 장만 공개합니다. 카드는 −1과 1~7입니다.',
    '첫 번째 베팅을 한 뒤, 차례대로 한 장 더 받거나 멈춥니다. 더 받은 카드는 모두에게 보입니다.',
    '두 번째 베팅을 하고, 포기하지 않은 사람끼리 카드를 모두 엽니다.',
    '합이 한계 숫자를 넘으면 집니다. 넘지 않은 사람 가운데 합이 가장 큰 사람이 판돈을 가져갑니다.',
    semi ? `칩을 모두 잃으면 힛스테이에서 빠집니다. 마지막까지 남거나 ${cfg.maxHands ?? DEFAULTS.maxHands}판 뒤 칩이 가장 많은 사람이 1위입니다.`
      : '칩을 모두 잃으면 빠집니다. 마지막까지 남은 사람이 1위입니다.',
    ...(semi ? [semiResult] : []),
  ];
}

function detailFor(n, cfg = {}) {
  const semi = cfg.role === 'semi';
  const max = cfg.maxHands ?? DEFAULTS.maxHands;
  return [
    '카드 35장: −1과 1이 일곱 장씩, 2가 여섯 장, 3이 다섯 장, 4가 네 장, 5가 세 장, 6이 두 장, 7이 한 장. 판마다 새로 섞습니다.',
    `${semi ? semiChips(cfg) : `칩 ${cfg.chips ?? DEFAULTS.chips}개씩으로 시작합니다.`} 판마다 모두 기본금을 냅니다(1개에서 시작해 10판마다 1개씩 오름).`,
    '판마다 한계 숫자(5~12)를 뽑고 세 장씩 받습니다. 한 장만 골라 공개하고 나머지 두 장은 나만 봅니다.',
    '베팅은 두 번입니다. 선부터 넘기기, 더 걸기, 맞추기, 포기 가운데 고릅니다. 칩이 가장 적은 사람도 따라올 수 있는 만큼까지만 걸 수 있습니다.',
    '두 베팅 사이에 선부터 한 바퀴씩, 한 장 더 받거나 멈춥니다. 더 받은 카드는 모두에게 보이고, 멈추면 그 판에는 더 받지 못합니다.',
    '남은 사람끼리 카드를 모두 엽니다. 합이 한계 숫자를 넘지 않으면서 가장 큰 사람이 판돈을 가져갑니다. 같으면 카드가 많은 사람, 그것도 같으면 나눕니다.',
    '모두 한계를 넘었으면 남은 사람끼리 나눕니다. 한 사람만 남고 모두 포기하면 그 사람이 가져가고 카드는 열지 않습니다.',
    '차례는 45초입니다. 넘기면 베팅은 포기, 카드 받기는 멈춤입니다. 공개할 카드를 고르지 않으면 처음 받은 카드가 공개됩니다.',
    '칩을 모두 잃으면 빠지고, 마지막 한 사람이 1위입니다. 한 판에 여럿이 함께 잃으면 그 판을 시작할 때 칩이 적었던 사람이 더 아래입니다(같으면 자리 순).',
    `${max}판이 지나면 남은 사람은 칩이 많은 순서입니다(같으면 마지막 판을 시작할 때 칩이 많았던 사람, 그것도 같으면 자리 순).`,
    semi ? `칩을 다 잃어도 바로 탈락하지 않습니다. ${semiResult}`
      : `다섯 명일 때만 맨 아래 한 사람이 탈락합니다. ${max}판까지 아무도 칩을 다 잃지 않았으면 칩이 가장 적은 사람이 탈락입니다. 2~4명은 연습판이라 탈락이 없습니다.`,
  ];
}

export const meta = {
  id: 'hit-stay', name: '힛스테이', kind: 'main', source: '매뉴얼 08',
  minPlayers: 2, maxPlayers: 5, parity: 'any', needsOrder: false,
  summary: '카드 합이 한계 숫자를 넘지 않으면서 가장 큰 사람이 판돈을 가져갑니다.',
  rules: rulesFor(), rulesFor,
  detail: detailFor(), detailFor,
};

export const LIMITS = [5, 6, 7, 8, 9, 10, 11, 12];
const DECK_SPEC = [[-1, 7], [1, 7], [2, 6], [3, 5], [4, 4], [5, 3], [6, 2], [7, 1]];
export const freshDeck = () => DECK_SPEC.flatMap(([v, n]) => Array(n).fill(v));
export const sumOf = (cards) => cards.reduce((a, c) => a + c, 0);
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const semi = cfg.role === 'semi';
  if (semi && (players.length < 3 || players.length > 5)) throw new RangeError('힛스테이 준결승은 3~5명이 시작합니다.');
  const st = { rng: seed >>> 0 };
  const seats = rngOf(st).shuffle(players.map((p) => p.id));           // 좌석 추첨. seats[0]이 자리 1이고 첫 판의 선이다
  if (semi && new Set(seats).size !== seats.length) throw new Error('준결승 참가자가 중복됩니다.');
  // 잔액은 엔진에서 한 번만 전환한다. 자리 순서가 바뀌어도 본인 몫만 더하고 원본 잔액표는 상태·화면에 남기지 않는다.
  const stack = Object.fromEntries(seats.map((id) => {
    if (!semi) return [id, cfg.chips];
    const bonus = Object.prototype.hasOwnProperty.call(cfg.chipBonus || {}, id) ? cfg.chipBonus[id] : 0;
    if (!Number.isSafeInteger(bonus) || bonus < 0) throw new RangeError('준결승 추가 칩은 0 이상의 정수여야 합니다.');
    return [id, cfg.chips + bonus];
  }));
  if (semi && (!Number.isSafeInteger(cfg.chips) || cfg.chips < 1 || !Number.isSafeInteger(Object.values(stack).reduce((t, c) => t + c, 0)))) {
    throw new RangeError('준결승 시작 칩 수가 올바르지 않습니다.');
  }
  Object.assign(st, {
    ...(semi ? { semi: true } : {}),
    cfg: { chips: cfg.chips, ante: cfg.ante, anteEvery: cfg.anteEvery, anteStep: cfg.anteStep, maxHands: cfg.maxHands, openMs: cfg.openMs, turnMs: cfg.turnMs, showMs: cfg.showMs },
    seats, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    stack,
    outs: [], outAt: {},                                               // 칩을 모두 잃은 사람(잃은 순서)과 그 판 번호
    hand: 0, dealer: 0, limit: null, ante: 0, anteFull: 0, deck: [],
    start: {},                                                         // 이번 판을 시작할 때의 칩(같이 파산했을 때와 80판 뒤의 순위에 쓴다)
    cards: {}, pick: {}, autoPick: [],                                 // 받은 카드(앞의 세 장이 처음 받은 것), 공개하기로 고른 자리(0~2), 시간이 지나 대신 골라진 사람
    bet: {}, folded: {}, stayed: {},
    phase: 'open', betNo: 0, lap: 0, cur: null, need: [], k: 0, deadline: null,
    acts: [],                                                          // 이번 판에 한 일
    show: null,                                                        // 방금 끝난 판의 결과
    seq: 0, how: null, final: null,
  });
  startHand(st, now);
  return st;
}

export const alive = (st) => st.seats.filter((id) => !st.outs.includes(id));
/** 이번 판에서 아직 포기하지 않은 사람. */
export const live = (st) => alive(st).filter((id) => !st.folded[id]);
/** list에 든 사람을 선부터 자리 순서로 늘어놓는다. */
function fromDealer(st, list) {
  const n = st.seats.length;
  return Array.from({ length: n }, (_, i) => st.seats[(st.dealer + i) % n]).filter((id) => list.includes(id));
}
/** list에 든 사람을 pid 다음 자리부터 자리 순서로 늘어놓는다(pid는 뺀다). */
function afterSeat(st, pid, list) {
  const n = st.seats.length, s = st.seats.indexOf(pid);
  return Array.from({ length: n - 1 }, (_, i) => st.seats[(s + 1 + i) % n]).filter((id) => list.includes(id));
}
/** 지금 맞춰야 하는 합계(남은 사람 가운데 가장 많이 건 사람의 합계). */
export const topOf = (st) => Math.max(0, ...live(st).map((id) => st.bet[id]));
/** 한 사람이 이번 판에 걸 수 있는 가장 큰 합계: 남은 사람 가운데 가장 적게 가진 사람도 낼 수 있는 만큼. */
export const capOf = (st) => Math.min(...live(st).map((id) => st.stack[id] + st.bet[id]));
export const potOf = (st) => st.seats.reduce((a, id) => a + (st.bet[id] || 0), 0);
/** 그 판의 기본금(가진 칩이 모자라는 것은 따지지 않은 값). */
export const anteOf = (cfg, hand) => cfg.ante + Math.floor((hand - 1) / cfg.anteEvery) * cfg.anteStep;

function startHand(st, now) {
  const rng = rngOf(st);
  st.hand++;
  if (st.hand > 1) {                                                   // 선은 판마다 한 자리씩 돈다(빠진 사람은 건너뛴다)
    const n = st.seats.length;
    let d = st.dealer;
    do { d = (d + 1) % n; } while (st.outs.includes(st.seats[d]));
    st.dealer = d;
  }
  const al = alive(st);
  st.start = Object.fromEntries(al.map((id) => [id, st.stack[id]]));
  st.anteFull = anteOf(st.cfg, st.hand);
  st.ante = Math.min(st.anteFull, ...al.map((id) => st.stack[id]));    // 누군가 기본금을 다 낼 수 없으면 모두가 가장 적은 사람의 칩만큼만 낸다
  Object.assign(st, { bet: {}, folded: {}, stayed: {}, pick: {}, autoPick: [], cards: {} });
  for (const id of al) { st.stack[id] -= st.ante; st.bet[id] = st.ante; st.cards[id] = []; }
  st.limit = rng.pick(LIMITS);                                         // 한계 숫자는 판마다 5~12에서 새로 뽑는다
  st.deck = rng.shuffle(freshDeck());
  for (let r = 0; r < 3; r++) for (const id of fromDealer(st, al)) st.cards[id].push(st.deck.pop());
  Object.assign(st, { phase: 'open', betNo: 0, lap: 0, cur: null, need: [], k: 0, acts: [], show: null, deadline: now + st.cfg.openMs });
}

/** 공개할 카드 고르기를 닫는다. 고르지 않은 사람은 처음 받은 카드를 공개한다. */
function closeOpen(st, now) {
  for (const id of alive(st)) if (!Number.isInteger(st.pick[id])) { st.pick[id] = 0; st.autoPick.push(id); }
  startBet(st, 1, now);
}

function turnTo(st, pid, now) { Object.assign(st, { cur: pid, k: st.k + 1, deadline: now + st.cfg.turnMs }); }

function startBet(st, no, now) {
  st.betNo = no;
  if (capOf(st) <= topOf(st)) {                                        // 누군가 칩을 다 걸어서 더 걸 수 없다: 베팅을 건너뛴다
    st.acts.push({ t: 'nobet', no });
    return no === 1 ? startHit(st, now) : showdown(st, now);
  }
  st.phase = 'bet';
  st.need = fromDealer(st, live(st));
  turnTo(st, st.need[0], now);
}

/** 베팅에서 고른 것을 적용한다. 규칙에 어긋나면 고치지 않고 이유를 돌려준다. */
function betAct(st, pid, a, now, auto = false) {
  const top = topOf(st);
  if (a.t === 'check') {
    if (st.bet[pid] !== top) return fail('맞춰야 할 칩이 있습니다. 맞추거나 더 걸거나 포기하세요');
    st.acts.push({ by: pid, t: 'check' });
  } else if (a.t === 'call') {
    if (st.bet[pid] >= top) return fail('맞출 칩이 없습니다');
    const pay = top - st.bet[pid];
    st.stack[pid] -= pay;
    st.bet[pid] = top;
    st.acts.push({ by: pid, t: 'call', n: pay, total: top });
  } else if (a.t === 'raise') {
    if (!Number.isInteger(a.n) || a.n < 1) return fail('1개 이상 더 걸어야 합니다');
    const total = top + a.n;
    if (total > capOf(st)) return fail('칩이 가장 적은 사람도 따라올 수 있는 만큼까지만 걸 수 있습니다');
    st.stack[pid] -= total - st.bet[pid];
    st.bet[pid] = total;
    st.acts.push({ by: pid, t: 'raise', n: a.n, total });
    st.need = [pid, ...afterSeat(st, pid, live(st))];                  // 누가 올렸으면 나머지는 다시 골라야 한다
  } else if (a.t === 'fold') {
    st.folded[pid] = true;
    st.acts.push({ by: pid, t: 'fold', auto });
    const left = live(st);
    if (left.length === 1) return endHand(st, { kind: 'fold', win: left, why: 'fold', hands: null, last: pid, auto }, now);
  } else return fail('걸지 않고 넘기기, 맞추기, 더 걸기, 포기 가운데 하나를 골라야 합니다');
  st.need = st.need.filter((id) => id !== pid);
  if (!st.need.length) return st.betNo === 1 ? startHit(st, now) : showdown(st, now);
  turnTo(st, st.need[0], now);
  return null;
}

function startHit(st, now) { st.phase = 'hit'; st.lap = 0; nextLap(st, now); }

/** 카드 받기의 새 바퀴: 아직 멈추지 않은 사람이 선부터 한 번씩. 모두 멈췄거나 카드가 없으면 두 번째 베팅으로 간다. */
function nextLap(st, now) {
  const queue = fromDealer(st, live(st).filter((id) => !st.stayed[id]));
  if (!queue.length || !st.deck.length) return startBet(st, 2, now);
  st.lap++;
  st.need = queue;
  turnTo(st, queue[0], now);
}

function hitAct(st, pid, a, now, auto = false) {
  if (a.t === 'hit') {
    const c = st.deck.pop();
    st.cards[pid].push(c);
    st.acts.push({ by: pid, t: 'hit', c });
  } else {
    st.stayed[pid] = true;
    st.acts.push({ by: pid, t: 'stay', auto });
  }
  st.need = st.need.filter((id) => id !== pid);
  if (!st.deck.length) { st.acts.push({ t: 'empty' }); return startBet(st, 2, now); }   // 카드가 떨어지면 바로 두 번째 베팅
  if (!st.need.length) return nextLap(st, now);
  turnTo(st, st.need[0], now);
}

/** 포기하지 않은 사람끼리 카드를 모두 열어 가린다. */
function showdown(st, now) {
  const left = fromDealer(st, live(st));
  const hands = Object.fromEntries(left.map((id) => [id, { cards: st.cards[id].slice(), open: st.pick[id], sum: sumOf(st.cards[id]), n: st.cards[id].length }]));
  const within = left.filter((id) => hands[id].sum <= st.limit);
  let win = left, why = 'allover';                                     // 모두 한계를 넘었으면 남은 사람끼리 나눈다
  if (within.length) {
    const best = Math.max(...within.map((id) => hands[id].sum));
    win = within.filter((id) => hands[id].sum === best);
    why = 'sum';
    if (win.length > 1) {                                              // 합이 같으면 카드가 더 많은 사람, 그것도 같으면 나눈다
      const most = Math.max(...win.map((id) => hands[id].n));
      win = win.filter((id) => hands[id].n === most);
      why = win.length > 1 ? 'split' : 'count';
    }
  }
  endHand(st, { kind: 'showdown', win, why, hands, last: null, auto: false }, now);
}

/** 판돈을 나누고, 칩을 모두 잃은 사람을 뺀다. 나누고 남는 칩은 선에 가까운 사람부터 한 개씩. */
function endHand(st, res, now) {
  const pot = potOf(st);
  const win = fromDealer(st, res.win);
  const share = Math.floor(pot / win.length);
  let rest = pot - share * win.length;
  const gain = {};
  for (const id of win) { gain[id] = share + (rest > 0 ? 1 : 0); if (rest > 0) rest--; st.stack[id] += gain[id]; }
  const paid = { ...st.bet };
  for (const id of Object.keys(st.bet)) st.bet[id] = 0;
  // 파산은 판돈을 나눈 뒤에 정한다. 같이 파산하면 이 판을 시작할 때 칩이 적었던 사람이 먼저, 그것도 같으면 자리 번호가 앞선 사람이 먼저다
  const busts = alive(st).filter((id) => st.stack[id] === 0).sort((a, b) => st.start[a] - st.start[b] || st.seats.indexOf(a) - st.seats.indexOf(b));
  for (const id of busts) { st.outs.push(id); st.outAt[id] = st.hand; }
  Object.assign(st, {
    show: { ...res, win, gain, pot, paid, limit: st.limit, busts },
    phase: 'show', cur: null, need: [], seq: st.seq + 1, deadline: now + st.cfg.showMs,
  });
}

/** 마지막 판이 정산되면 순위가 확정된다. 마지막 판의 음성 안내와 결과가 같은 동점 처리를 쓴다. */
function finalOrder(st) {
  const left = alive(st);
  if (left.length > 1 && st.hand < st.cfg.maxHands) return null;
  // 80판 뒤에 여럿이 남았으면 칩이 많은 순, 마지막 판을 시작할 때 칩이 많았던 순, 자리 번호 순
  const order = left.slice().sort((a, b) => st.stack[b] - st.stack[a] || st.start[b] - st.start[a] || st.seats.indexOf(a) - st.seats.indexOf(b));
  return [...order, ...st.outs.slice().reverse()];
}

/** 판 결과를 보여 준 뒤: 끝났는지 보고, 아니면 다음 판을 연다. */
function advance(st, now) {
  const final = finalOrder(st);
  if (!final) return startHand(st, now);
  Object.assign(st, { final, how: alive(st).length > 1 ? 'cap' : 'last', phase: 'over', cur: null, need: [], deadline: null });
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                              // 공용 화면의 "대신 진행"
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    if (st.phase === 'open') { closeOpen(st, now); return ok('고르지 않은 사람은 처음 받은 카드를 공개했습니다'); }
    if (st.phase === 'bet') { betAct(st, st.cur, { t: 'fold' }, now, true); return ok('포기로 처리했습니다'); }
    if (st.phase === 'hit') { hitAct(st, st.cur, { t: 'stay' }, now, true); return ok('멈춤으로 처리했습니다'); }
    if (st.phase === 'show') { advance(st, now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (!st.seats.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.outs.includes(pid)) return fail('칩을 모두 잃어 더 참여할 수 없습니다');
  if (a.h !== st.hand) return fail('지난 판의 입력입니다');
  if (st.phase === 'open') {
    if (a.t !== 'open') return fail('지금은 공개할 카드를 고르는 때입니다');
    if (a.i !== 0 && a.i !== 1 && a.i !== 2) return fail('세 장 가운데 하나를 골라야 합니다');
    if (Number.isInteger(st.pick[pid])) return fail('이미 골랐습니다');
    if (now >= st.deadline) return fail('제한시간이 끝났습니다');
    st.pick[pid] = a.i;
    if (alive(st).every((id) => Number.isInteger(st.pick[id]))) closeOpen(st, now);
    return ok();
  }
  if (st.phase !== 'bet' && st.phase !== 'hit') return fail('지금은 고를 수 없습니다');
  if (a.k !== st.k) return fail('지난 차례의 입력입니다');
  if (pid !== st.cur) return fail('내 차례가 아닙니다');
  if (now >= st.deadline) return fail('제한시간이 끝났습니다');
  if (st.phase === 'bet') return betAct(st, pid, a, now) || ok();
  if (a.t !== 'hit' && a.t !== 'stay') return fail('한 장 더 받거나 멈춰야 합니다');
  hitAct(st, pid, a, now);
  return ok();
}

const timerId = (st) => (st.phase === 'show' ? `s${st.seq}` : `${st.phase[0]}${st.hand}.${st.k}`);

export const gbBreak = (st) => st.phase === 'show' && st.hand < st.cfg.maxHands && alive(st).length > 1;

export function timers(st) { return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }]; }

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  if (st.phase === 'open') closeOpen(st, ctx.now);                    // 시간 초과: 처음 받은 카드를 공개
  else if (st.phase === 'bet') betAct(st, st.cur, { t: 'fold' }, ctx.now, true);   // 시간 초과: 포기
  else if (st.phase === 'hit') hitAct(st, st.cur, { t: 'stay' }, ctx.now, true);   // 시간 초과: 멈춤
  else advance(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

/**
 * 모두에게 보이는 것. 가린 두 장은 어디에도 넣지 않는다.
 * 카드를 모두 연 판의 결과(show.hands)에만 포기하지 않은 사람의 카드가 전부 들어 있다. 포기한 사람의 가린 카드는 끝까지 나가지 않는다.
 */
export function publicView(st) {
  const opened = st.phase !== 'open';
  const inHand = live(st).length > 0;
  return {
    // 공용 화면은 게임 중에만 읽는다. 마지막 판 결과를 보여 줄 때 이미 정해진 직행자만 함께 알린다.
    ...(st.semi ? { semi: true, finalist: (st.phase === 'show' ? finalOrder(st) : st.final)?.[0] ?? null } : {}),
    phase: st.phase, hand: st.hand, maxHands: st.cfg.maxHands, limit: st.limit, ante: st.ante, anteFull: st.anteFull,
    dealer: st.seats[st.dealer], cur: st.cur, k: st.k, betNo: st.betNo, lap: st.lap, deadline: st.deadline, seq: st.seq,
    pot: potOf(st), top: inHand ? topOf(st) : 0, cap: inHand ? capOf(st) : 0, deckLeft: st.deck.length,
    seats: st.seats.map((id, i) => {
      const c = st.cards[id] || null;
      return {
        id, name: st.names[id], seat: i + 1, stack: st.stack[id], bet: st.bet[id] || 0,
        out: st.outs.includes(id), outNo: st.outs.indexOf(id) + 1,
        dealt: !!c, folded: !!st.folded[id], stayed: !!st.stayed[id],
        picked: Number.isInteger(st.pick[id]), auto: st.autoPick.includes(id),
        open: c && opened ? [c[st.pick[id]], ...c.slice(3)] : [],         // 공개한 한 장과 더 받은 카드
        n: c ? c.length : 0,
      };
    }),
    acts: st.acts,
    show: st.phase === 'show' || st.phase === 'over' ? st.show : null,
    how: st.how, final: st.final,
  };
}

/** 내 폰에만 보이는 것: 내 카드 전부와 합. */
export function playerView(st, pid) {
  const c = st.cards[pid];
  if (!c) return { cards: null, pick: null, sum: null };
  return { cards: c, pick: Number.isInteger(st.pick[pid]) ? st.pick[pid] : null, sum: sumOf(c) };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const n = st.seats.length;
  const five = !st.semi && n === 5;                                    // 매뉴얼 기본판에서만 한 사람이 바로 탈락한다.
  const rankings = st.final.map((id, i) => {
    const out = st.outs.includes(id);
    const what = out ? `${st.outAt[id]}번째 판에서 칩을 모두 잃음` : st.how === 'cap' ? `${st.cfg.maxHands}판 뒤 칩 ${st.stack[id]}개` : `마지막까지 칩을 가짐 · ${st.stack[id]}개`;
    const seat = st.semi ? (i === 0 ? '결승 직행 · ' : '탈락 매치 · ')
      : !five ? '' : i === 0 ? '결승 직행 · ' : i === n - 1 ? '탈락 · ' : '감옥 · ';
    return { ids: [id], name: st.names[id], rank: i + 1, label: `${seat}${what}` };
  });
  return {
    rankings, unranked: [], eliminated: five ? [st.final[n - 1]] : [], rewards: [],
    note: st.semi ? `준결승 ${st.hand}판 · ${semiResult}`
      : five ? `${st.hand}판 · 매뉴얼 기준: 1위 결승 직행, 2~4위 감옥, 5위 탈락` : `${st.hand}판 · ${n}명 연습판이라 탈락과 감옥 자리는 정하지 않습니다`,
  };
}
