// 러시안 룰렛 (매뉴얼 03) 규칙.
// 둥글게 놓인 여섯 칸에 검정 카드 2장과 흰 카드 4장이 가려져 있다. 여섯 사람이 크레딧 16개씩으로
// 이웃한 두 칸을 조사하거나(모두에게 1, 혼자 2), 화살표를 돌리거나(한 자리 3, 두 자리 4), 몰래 적립한다(1~3).
// 적립 합계가 6에 닿게 한 사람은 이웃한 두 칸의 카드를 서로 바꾸고 결과를 혼자 본다.
// 세 번째 사람의 크레딧이 0이 되면 끝나고, 화살표 자리부터 시계 방향으로 카드 1~6을 대응시켜 검정 두 사람이 탈락한다.
// 칸과 자리는 0부터 센다(화면에는 1부터). 이웃한 두 칸은 "쌍 p" = 칸 p와 칸 (p+1)%6 이다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'russian-roulette', name: '러시안 룰렛', kind: 'prison', source: '매뉴얼 03',
  minPlayers: 6, maxPlayers: 6, parity: 'any', needsOrder: false,
  summary: '카드 여섯 장 가운데 두 장이 검정입니다. 끝났을 때 내 자리의 카드가 검정이면 탈락합니다.',
  rules: [
    '카드는 화살표가 가리키는 사람부터 시계 방향으로 한 장씩 대응합니다.',
    '각자 크레딧 16개로, 내 차례에 조사·화살표·적립 가운데 하나를 합니다.',
    '조사: 이웃한 두 칸의 색을 봅니다. 모두에게 보이면 1, 혼자 보면 2크레딧입니다.',
    '화살표: 한 자리 돌리면 3, 두 자리 돌리면 4크레딧입니다. 카드가 그만큼 옆 사람에게 넘어갑니다.',
    '적립: 1~3크레딧을 몰래 냅니다. 모두의 적립이 6에 닿게 한 사람은 미리 고른 두 칸을 서로 바꿉니다.',
    '크레딧이 0이 된 사람이 세 명이 되면 끝납니다.',
    '이야기는 양옆 사람하고만 작게 합니다. 메모는 안 됩니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '가려진 카드 1~6 가운데 2장이 검정, 4장이 흰색입니다. 화살표가 가리키는 자리가 카드 1이고, 시계 방향으로 한 장씩 대응합니다.',
    '각자 크레딧 16개로 시작합니다. 자리 순서대로 한 가지씩 행동하고, 다음 바퀴는 한 자리 뒤의 사람부터 시작합니다.',
    '조사: 이웃한 두 칸(6과 1도 이웃)의 색을 모두에게 보이면 1, 혼자 보면 2크레딧입니다.',
    '화살표: 시계 방향으로 한 자리 옮기면 3, 두 자리 옮기면 4크레딧입니다. 카드 여섯 장이 통째로 그만큼 옆 사람에게 넘어갑니다.',
    '적립: 1~3크레딧을 몰래 냅니다. 모두의 적립 합계가 6 이상이 되게 한 사람은 미리 골라 둔 이웃 두 칸의 카드를 서로 바꾸고 결과를 혼자 봅니다. 합계는 0으로 돌아갑니다(넘친 것도 사라집니다).',
    '혼자 보기와 적립은 남에게 똑같이 "봉투"로만 보입니다. 내 크레딧과 적립 합계는 남에게 보이지 않습니다.',
    '차례는 45초입니다. 넘기면 칸 1·2를 모두에게 보이는 조사(1크레딧)를 한 것으로 합니다. 크레딧이 0인 사람은 건너뜁니다.',
    '세 번째 사람의 크레딧이 0이 되면 그 행동까지 하고 끝납니다. 검정 카드에 대응한 두 사람이 탈락합니다.',
    '이야기는 양옆 자리 사람하고만 작게 할 수 있습니다. 메모와 크레딧을 주고받는 것은 안 됩니다.',
  ],
};

// turnMs: 한 차례 45초(넘기면 칸 1·2 공개 조사). showMs: 행동 하나가 끝난 뒤 결과를 보여 주는 시간.
const DEFAULTS = { turnMs: 45000, showMs: 6000, credits: 16, potGoal: 6, endAt: 3 };
export const COST = { pub: 1, priv: 2, rot1: 3, rot2: 4 };
export const SEATS = 6;
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
const isPair = (p) => Number.isInteger(p) && p >= 0 && p < SEATS;
const pairCells = (p) => [p, (p + 1) % SEATS];

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const rng = rngOf(st);
  const seats = rng.shuffle(players.map((p) => p.id));                 // 좌석 추첨. seats[0]이 자리 1
  const cards = rng.shuffle(['B', 'B', 'W', 'W', 'W', 'W']);            // cards[0]이 카드 1
  Object.assign(st, {
    cfg: { turnMs: cfg.turnMs, showMs: cfg.showMs, potGoal: cfg.potGoal, endAt: cfg.endAt },
    seats, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    cards, arrow: 0,                                                    // 화살표가 가리키는 자리. 카드 i는 자리 (arrow + i) % 6 의 것
    bal: Object.fromEntries(seats.map((id) => [id, cfg.credits])),
    pot: 0,                                                             // 적립 합계. 아무에게도 보이지 않는다
    lap: 0, idx: 0, no: 1,                                              // 바퀴, 바퀴 안의 순번, 지금까지의 차례 번호
    phase: 'turn', cur: seats[0], deadline: now + cfg.turnMs,
    shown: null,                                                        // 방금 한 행동(보여 주는 동안)
    recent: [],                                                         // 최근 행동의 종류(색 결과는 넣지 않는다)
    mine: {},                                                           // 사람별 마지막 비공개 결과. 그 사람의 다음 차례가 오면 지운다
    skipped: {},                                                        // 크레딧이 0이라 차례를 건너뛴 적이 있는 사람
    swaps: 0, ending: false,
  });
  return st;
}

const zeros = (st) => st.seats.filter((id) => st.bal[id] === 0).length;
/** 카드 i가 대응하는 자리. */
export const seatOfCard = (st, i) => (st.arrow + i) % SEATS;

/** 다음 차례를 연다. 한 바퀴가 끝나면 다음 바퀴는 한 자리 뒤에서 시작하고, 크레딧이 0인 사람은 건너뛴다. */
function nextTurn(st, now) {
  for (let guard = 0; guard < SEATS * 3; guard++) {
    st.idx++;
    if (st.idx >= SEATS) { st.idx = 0; st.lap++; }
    const id = st.seats[(st.lap + st.idx) % SEATS];
    if (st.bal[id] > 0) {
      st.cur = id; st.no++; st.phase = 'turn'; st.deadline = now + st.cfg.turnMs; st.shown = null;
      delete st.mine[id];                                               // 지난번에 혼자 본 결과는 내 차례가 다시 오면 사라진다
      return;
    }
    st.skipped[id] = true;
  }
  throw new Error('차례를 줄 사람이 없습니다');
}

/** 행동 하나를 마친 뒤: 결과를 잠깐 보여 준다. 세 번째 사람이 0이 됐으면 보여 준 뒤 끝낸다. */
function afterAction(st, now, entry) {
  st.shown = entry;
  st.recent.push({ no: st.no, by: entry.by, kind: entry.kind, pair: entry.kind === 'pub' ? entry.pair : null, n: entry.kind === 'rot' ? entry.n : null, auto: !!entry.auto });
  while (st.recent.length > SEATS) st.recent.shift();
  st.ending = zeros(st) >= st.cfg.endAt;
  st.phase = 'show';
  st.deadline = now + st.cfg.showMs;
}

function doPublic(st, id, pair, now, auto = false) {
  st.bal[id] -= COST.pub;
  afterAction(st, now, { kind: 'pub', by: id, pair, colors: pairCells(pair).map((c) => st.cards[c]), auto });
}

export function applyAction(st, pid, a, ctx) {
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    // 공용 화면의 "대신 진행". 차례 중에는 시간 초과와 같게(칸 1·2 공개 조사), 결과를 보여 주는 동안에는 바로 다음으로 넘어간다.
    if (st.phase === 'turn') { doPublic(st, st.cur, 0, ctx.now, true); return ok(); }
    if (st.phase === 'show') { closeShow(st, ctx.now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (!st.seats.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase !== 'turn') return fail('지금은 행동할 수 없습니다');
  if (st.cur !== pid) return fail('내 차례가 아닙니다');
  if (a.k !== st.no) return fail('지난 차례의 입력입니다');
  if (ctx.now >= st.deadline) return fail('제한시간이 끝났습니다');
  const bal = st.bal[pid];

  if (a.t === 'peek') {
    if (!isPair(a.pair)) return fail('이웃한 두 칸을 골라 주세요');
    if (a.open === true) {
      doPublic(st, pid, a.pair, ctx.now);
      return ok();
    }
    if (a.open !== false) return fail('모두에게 보일지 혼자 볼지 골라 주세요');
    if (bal < COST.priv) return fail(`크레딧이 모자랍니다 (혼자 보기 ${COST.priv})`);
    st.bal[pid] -= COST.priv;
    st.mine[pid] = { no: st.no, kind: 'peek', pair: a.pair, colors: pairCells(a.pair).map((c) => st.cards[c]) };
    afterAction(st, ctx.now, { kind: 'env', by: pid });
    return ok();
  }
  if (a.t === 'save') {
    if (!Number.isInteger(a.n) || a.n < 1 || a.n > 3) return fail('적립은 한 번에 1~3크레딧입니다');
    if (!isPair(a.pair)) return fail('합계가 차면 바꿀 두 칸을 골라 주세요');
    if (bal < a.n) return fail('크레딧이 모자랍니다');
    st.bal[pid] -= a.n;
    st.pot += a.n;
    const hit = st.pot >= st.cfg.potGoal;
    const mine = { no: st.no, kind: 'save', n: a.n, hit, pair: a.pair, colors: null };
    if (hit) {
      const [x, y] = pairCells(a.pair);
      [st.cards[x], st.cards[y]] = [st.cards[y], st.cards[x]];          // 두 카드를 서로 바꾼다. 검정은 늘 2장이다
      st.pot = 0;                                                       // 넘친 것까지 지우고 0에서 다시 모은다
      st.swaps++;
      mine.colors = [st.cards[x], st.cards[y]];
    }
    st.mine[pid] = mine;
    afterAction(st, ctx.now, { kind: 'env', by: pid });
    return ok();
  }
  if (a.t === 'turn') {
    if (a.by !== 1 && a.by !== 2) return fail('화살표는 한 자리 또는 두 자리만 옮길 수 있습니다');
    const cost = a.by === 1 ? COST.rot1 : COST.rot2;
    if (bal < cost) return fail(`크레딧이 모자랍니다 (${a.by}자리 ${cost})`);
    st.bal[pid] -= cost;
    st.arrow = (st.arrow + a.by) % SEATS;
    afterAction(st, ctx.now, { kind: 'rot', by: pid, n: a.by });
    return ok();
  }
  return fail('알 수 없는 입력입니다');
}

function closeShow(st, now) {
  if (st.ending) { st.phase = 'over'; st.deadline = null; st.shown = null; return; }
  nextTurn(st, now);
}

export function timers(st) {
  if (st.phase === 'turn') return [{ id: 't' + st.no, at: st.deadline }];
  if (st.phase === 'show') return [{ id: 's' + st.no, at: st.deadline }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'turn' && id === 't' + st.no) doPublic(st, st.cur, 0, ctx.now, true);   // 45초 초과: 칸 1·2 공개 조사
  else if (st.phase === 'show' && id === 's' + st.no) closeShow(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

/** 검정 카드에 대응한 두 자리의 사람. */
export function losers(st) {
  return st.cards.map((c, i) => (c === 'B' ? st.seats[seatOfCard(st, i)] : null)).filter(Boolean);
}

export function publicView(st) {
  const over = st.phase === 'over';
  const s = st.shown;
  return {
    phase: st.phase, no: st.no, lap: st.lap + 1, cur: st.phase === 'turn' ? st.cur : null, deadline: st.deadline,
    seats: st.seats.map((id, i) => ({ id, name: st.names[id], seat: i + 1, skipped: !!st.skipped[id] })),
    arrow: st.arrow,
    // 방금 한 행동. 색은 모두에게 보이는 조사일 때만 넣는다. 혼자 보기와 적립은 똑같이 '봉투'다.
    shown: s && { kind: s.kind, by: s.by, auto: !!s.auto, pair: s.kind === 'pub' ? s.pair : null, colors: s.kind === 'pub' ? s.colors : null, n: s.kind === 'rot' ? s.n : null },
    recent: st.recent,
    ending: st.phase === 'show' && st.ending,
    cards: over ? st.cards : null,
    out: over ? losers(st) : null,
  };
}

export function playerView(st, pid) {
  return { bal: st.bal[pid], mine: st.mine[pid] || null };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const out = losers(st);
  const alive = st.seats.filter((id) => !out.includes(id));
  const cardOf = (id) => (st.seats.indexOf(id) - st.arrow + SEATS) % SEATS + 1;
  const row = (id, rank, label) => ({ ids: [id], name: st.names[id], rank, label: `${label} · 카드 ${cardOf(id)}` });
  return {
    rankings: [...alive.map((id) => row(id, 1, '흰색')), ...out.map((id) => row(id, alive.length + 1, '검정'))],
    unranked: [], eliminated: out,
    rewards: [{ ids: alive, amount: 1, unit: '피스', note: '매뉴얼 기준(살아남은 네 사람)' }],
    note: '검정 카드에 대응한 두 사람이 탈락합니다. 카드 1은 화살표가 가리키는 자리의 것입니다.',
  };
}
