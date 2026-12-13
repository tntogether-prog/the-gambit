// 인디언 포커 (매뉴얼 22·34, 단독 기본 모드: 칩 20개씩) 규칙.
// 1~10이 두 장씩 든 20장에서 한 장씩 받는다. 상대 카드는 보이고 내 카드는 보이지 않는다.
// 기본금을 내고 선부터 더 걸기, 맞춰서 공개, 포기 가운데 고른다. 10을 들고 포기하면 10개를 더 낸다. 칩을 모두 잃으면 진다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'indian-poker', name: '인디언 포커', kind: 'duel', source: '매뉴얼 22·34',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '상대 카드는 보이지만 내 카드는 보이지 않습니다. 칩을 걸어 숫자가 큰 쪽이 판돈을 가져갑니다.',
  rules: [
    '판마다 1~10 카드를 한 장씩 받고 기본금 1개를 냅니다.',
    '선부터 번갈아 더 걸기, 맞춰서 공개, 포기 가운데 하나를 고릅니다.',
    '공개하면 숫자가 큰 쪽이 판돈을 가져갑니다. 같으면 판돈은 다음 판으로 넘어갑니다.',
    '포기하면 판돈은 상대가 가져갑니다. 내 카드가 10인데 포기하면 10개를 더 냅니다.',
    '60초 안에 고르지 않으면 포기입니다. 칩을 모두 잃으면 집니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '1~10이 두 장씩 든 20장을 씁니다. 판마다 한 장씩 받고, 내 폰에는 상대 카드만 보입니다. 열 판마다 새로 섞습니다.',
    '칩 20개씩으로 시작합니다. 판마다 둘 다 기본금 1개를 내고 선부터 번갈아 고릅니다. 첫 선은 추첨이고 판마다 바뀝니다.',
    '선은 1개 이상 더 걸거나 포기합니다. 그 뒤로는 상대가 건 만큼 맞춰서 공개하거나, 맞추고 더 걸거나, 포기합니다.',
    '더 걸 수 있는 것은 두 사람이 모두 낼 수 있는 만큼까지입니다. 기본금을 내고 나서 더 걸 칩이 없으면 바로 공개합니다.',
    '공개하면 숫자가 큰 쪽이 판돈을 모두 가져갑니다. 같으면 판돈은 다음 판으로 넘어갑니다. 세 판 이어서 같으면 쌓인 판돈은 추첨으로 한 사람이 가져갑니다.',
    '포기하면 상대가 판돈을 가져갑니다. 포기한 카드가 10이었으면 상대에게 10개를 더 냅니다(가진 만큼까지).',
    '칩을 모두 잃은 사람이 집니다. 60판이 지나면 칩이 많은 사람이 이깁니다. 칩이 같으면 걸지 않고 한 장씩 겨루고, 세 번 이어서 같으면 추첨입니다.',
    '60초 안에 고르지 않으면 포기한 것으로 합니다. 이때도 내 카드가 10이면 10개를 더 냅니다.',
  ],
};

// chips: 시작 칩. ante: 기본금. tenPenalty: 10을 들고 포기했을 때 더 내는 칩. betMs: 한 번 고르는 시간(매뉴얼에 없어 정한 값).
// showMs: 판 결과를 보여 주는 시간. maxHands: 판 수 한도. tieLot: 이만큼 이어서 같으면 판돈을 추첨으로 준다.
const DEFAULTS = { chips: 20, ante: 1, tenPenalty: 10, betMs: 60000, showMs: 8000, maxHands: 60, tieLot: 3 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
export const freshDeck = () => [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { chips: cfg.chips, ante: cfg.ante, tenPenalty: cfg.tenPenalty, betMs: cfg.betMs, showMs: cfg.showMs, maxHands: cfg.maxHands, tieLot: cfg.tieLot },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    first: rngOf(st).pick(pids),                                      // 첫 선은 추첨, 그 뒤로는 판마다 바뀐다
    hand: 0, deck: [], deckNo: 0, card: null,
    phase: 'bet', deadline: null, lead: null, cur: null, k: 0,
    stack: Object.fromEntries(pids.map((id) => [id, cfg.chips])),
    bet: Object.fromEntries(pids.map((id) => [id, 0])),
    carry: 0,                                                         // 비겨서 다음 판으로 넘어온 판돈
    acts: [],                                                         // 이번 판에 고른 것: { by, t, n, total, auto }
    show: null,                                                       // 방금 끝난 판: { kind, cards, win, pot, tie, lot, folder, ten, penalty, auto }
    tieRun: 0, seq: 0, winner: null, how: null,
  });
  startHand(st, now);
  return st;
}

const other = (st, id) => st.pids.find((x) => x !== id);
/** 이번 판에 한 사람이 걸 수 있는 가장 큰 합계: 두 사람이 모두 낼 수 있는 만큼. */
export const capOf = (st) => Math.min(...st.pids.map((id) => st.stack[id] + st.bet[id]));

/** 한 장씩 나눈다. 20장을 다 쓰면(열 판) 모두 모아 새로 섞는다. */
function deal(st) {
  if (st.deck.length < 2) { st.deck = rngOf(st).shuffle(freshDeck()); st.deckNo++; }
  const [a, b] = st.pids;
  st.card = { [a]: st.deck.pop(), [b]: st.deck.pop() };
}

function toShow(st, show, now) {
  for (const id of st.pids) st.bet[id] = 0;
  Object.assign(st, { show, phase: 'show', cur: null, seq: st.seq + 1, deadline: now + st.cfg.showMs });
}

/** 두 카드를 공개해서 비교한다. kind: 'showdown'(맞춰서 공개), 'allin'(더 걸 칩이 없어 바로 공개), 'nobet'(넘어온 판돈을 걸지 않고 가림), 'final'(60판 뒤 칩이 같을 때의 한 장 승부). */
function compare(st, kind, now) {
  const [a, b] = st.pids;
  const pot = st.bet[a] + st.bet[b] + st.carry;
  let win = st.card[a] > st.card[b] ? a : st.card[b] > st.card[a] ? b : null;
  const tie = !win;
  let lot = false;
  if (tie) {
    st.tieRun++;
    if (st.tieRun >= st.cfg.tieLot) { win = rngOf(st).pick(st.pids); lot = true; }   // 세 번 이어서 같으면 추첨
  }
  if (win) { st.stack[win] += pot; st.carry = 0; st.tieRun = 0; } else st.carry = pot;   // 같으면 판돈은 다음 판으로
  toShow(st, { kind, cards: { ...st.card }, win, pot, tie, lot }, now);
}

function fold(st, pid, now, auto = false) {
  const opp = other(st, pid);
  const pot = st.bet[pid] + st.bet[opp] + st.carry;
  const ten = st.card[pid] === 10;
  const penalty = ten ? Math.min(st.cfg.tenPenalty, st.stack[pid]) : 0;   // 10을 들고 포기: 가진 만큼까지 더 낸다
  st.stack[opp] += pot + penalty;
  st.stack[pid] -= penalty;
  st.carry = 0;
  st.tieRun = 0;
  st.acts.push({ by: pid, t: 'fold', n: 0, total: st.bet[pid], auto });
  toShow(st, { kind: 'fold', cards: null, win: opp, pot, tie: false, lot: false, folder: pid, ten, penalty, auto }, now);
}

function startHand(st, now) {
  st.hand++;
  st.lead = st.hand % 2 === 1 ? st.first : other(st, st.first);
  deal(st);
  for (const id of st.pids) { st.stack[id] -= st.cfg.ante; st.bet[id] = st.cfg.ante; }
  Object.assign(st, { acts: [], k: 0, show: null });
  if (capOf(st) <= st.cfg.ante) return compare(st, 'allin', now);    // 기본금을 내고 나서 더 걸 칩이 없으면 바로 공개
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
  if (st.carry > 0 && (broke.length || capped)) { bare(); return compare(st, 'nobet', now); }   // 넘어온 판돈: 기본금을 못 내면(또는 60판 뒤) 걸지 않고 한 장씩 비교
  if (broke.length) return finish(st, other(st, broke[0]), 'bust');
  if (capped) {
    if (st.stack[a] !== st.stack[b]) return finish(st, st.stack[a] > st.stack[b] ? a : b, 'cap');
    bare();
    return compare(st, 'final', now);                                 // 60판 뒤 칩이 같으면 걸지 않고 한 장 승부
  }
  startHand(st, now);
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                              // 공용 화면의 "대신 진행"
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    if (st.phase === 'bet') { fold(st, st.cur, now, true); return ok('포기로 처리했습니다'); }
    if (st.phase === 'show') { advance(st, now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase !== 'bet') return fail('지금은 고를 수 없습니다');
  if (a.h !== st.hand || a.k !== st.k) return fail('지난 차례의 입력입니다');
  if (pid !== st.cur) return fail('내 차례가 아닙니다');
  if (now >= st.deadline) return fail('제한시간이 끝났습니다');
  const opp = other(st, pid);
  if (a.t === 'fold') { fold(st, pid, now); return ok(); }
  if (a.t === 'call') {
    if (st.bet[opp] <= st.bet[pid]) return fail('선은 1개 이상 더 걸거나 포기해야 합니다');
    st.stack[pid] -= st.bet[opp] - st.bet[pid];
    st.bet[pid] = st.bet[opp];
    st.acts.push({ by: pid, t: 'call', n: 0, total: st.bet[pid], auto: false });
    compare(st, 'showdown', now);
    return ok();
  }
  if (a.t !== 'raise') return fail('알 수 없는 입력입니다');
  if (!Number.isInteger(a.n) || a.n < 1) return fail('1개 이상 더 걸어야 합니다');
  const total = st.bet[opp] + a.n;
  if (total > capOf(st)) return fail('두 사람이 모두 낼 수 있는 만큼까지만 걸 수 있습니다');
  st.stack[pid] -= total - st.bet[pid];
  st.bet[pid] = total;
  st.acts.push({ by: pid, t: 'raise', n: a.n, total, auto: false });
  Object.assign(st, { k: st.k + 1, cur: opp, deadline: now + st.cfg.betMs });
  return ok();
}

const timerId = (st) => (st.phase === 'bet' ? `b${st.hand}.${st.k}` : `s${st.seq}`);

export function timers(st) { return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }]; }

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  if (st.phase === 'bet') fold(st, st.cur, ctx.now, true);            // 시간 초과: 포기
  else advance(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  const [a, b] = st.pids;
  return {
    phase: st.phase, hand: st.hand, maxHands: st.cfg.maxHands, pids: st.pids, names: st.names,
    lead: st.lead, cur: st.cur, k: st.k, deadline: st.deadline, seq: st.seq,
    stack: st.stack, bet: st.bet, carry: st.carry, pot: st.bet[a] + st.bet[b] + st.carry, cap: capOf(st),
    deckLeft: st.deck.length, deckNo: st.deckNo, acts: st.acts,
    show: st.phase === 'bet' ? null : st.show,                         // 카드 숫자는 공개한 판의 결과에만 들어 있다(포기한 판은 숫자 없음)
    tieRun: st.tieRun, winner: st.winner, how: st.how,
  };
}

/** 내 폰에는 상대 카드만 보인다. */
export function playerView(st, pid) {
  if (!st.pids.includes(pid) || !st.card) return { see: null };
  return { see: st.card[other(st, pid)] };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const w = st.winner, l = other(st, w);
  const label = {
    bust: `승리 · 칩 ${st.stack[w]}개`,
    cap: `승리 · ${st.cfg.maxHands}판 뒤 칩 ${st.stack[w]} 대 ${st.stack[l]}`,
    final: `승리 · ${st.cfg.maxHands}판 뒤 칩이 같아 한 장 승부`,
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
