// 최저가 시장. G-1214-185649의 시장·정산 규칙과 G-1214-190334의 가격 B안.
// 자리 번호는 내부에서 0부터 고정한다. 정산 전에는 picks, 정산 뒤에는 hist만이 출품 기록이다.
import { makeRng } from '../core/rng.js';

const ROUNDS = 10;
export const UNIT = 2520;  // 1~10의 최소공배수. 정산과 순위 비교에는 이 단위의 정수만 쓴다.
export const marketCount = (n) => n <= 5 ? 1 : n <= 8 ? 2 : 3;

function settings(cfg = {}) {
  const ms = (value, fallback, min) => Number.isSafeInteger(value) && value >= min ? Math.min(value, fallback) : fallback;
  const showMs = ms(cfg.showMs, 20000, 0);
  return { pickMs: ms(cfg.pickMs, 100000, 1), showMs, countMs: Math.min(showMs, ms(cfg.countMs, 3000, 0)) };
}

function detailFor(n, cfg) {
  const { pickMs, showMs } = settings(cfg);
  return [
    '판이 시작할 때 남은 사람이 5명 이하면 시장 한 곳, 6~8명이면 두 곳, 9~10명이면 세 곳이 열립니다.',
    `한 판에 ${pickMs / 1000}초 동안 이야기하고 폰에서 시장과 가격을 함께 확정합니다. 약속은 자유지만 확정한 값은 바꿀 수 없습니다.`,
    '가격은 1부터 12까지입니다. 각 가격은 시장을 통틀어 한 사람당 두 번까지 쓸 수 있습니다. 안 팔려도 한 번을 씁니다.',
    '시장마다 출품한 사람이 한 개씩 물건을 보탭니다. 가장 싼 가격에 모두 팔고, 그 가격을 낸 사람끼리 매출을 똑같이 나눕니다.',
    '예를 들어 다섯 명 중 혼자 7을 가장 싸게 내면 35를 벌고, 두 명이 7을 내면 17과 2분의 1씩 법니다. 시장에 혼자 가면 자기 가격만큼 법니다.',
    `모두 확정하거나 시간이 끝나면 ${showMs / 1000}초 동안 각자의 시장과 가격, 이번 매출을 공개합니다. 다음 판에는 직전 판의 자리별 시장과 가격을 다시 볼 수 있습니다. 누계는 끝날 때까지 본인만 봅니다.`,
    '시간 안에 확정하지 않으면 매출은 0이고 가격 횟수는 그대로입니다. 폰이 끊겨도 확정한 값은 남습니다.',
    '열 판 매출이 같으면 혼자 최저가로 판 횟수, 출품한 횟수가 많은 순입니다. 그래도 같으면 시작할 때 뽑아 둔 순서로 정합니다.',
    '중간에 빠지면 순위에서 빠지고 공개 전의 출품도 취소됩니다. 두 명만 남으면 이미 공개한 판으로 끝냅니다. 한 번도 거래가 없으면 순위를 매기지 않습니다.',
  ];
}

export const meta = {
  id: 'price-market', name: '최저가 시장', kind: 'main', source: '새 게임',
  minPlayers: 5, maxPlayers: 10, parity: 'any', needsOrder: true, away: true, drop: true,
  summary: '열 판 동안 시장에서 물건을 팔아 매출을 가장 많이 올리면 이깁니다.',
  rules: [
    '시장 한 곳과 1부터 12까지의 가격 하나를 몰래 고르세요.',
    '시장마다 가장 싸게 부른 사람이 물건을 다 팝니다. 같은 최저가를 부르면 매출을 나눕니다.',
    '같은 가격은 안 팔려도 두 번까지만 쓸 수 있습니다.',
  ],
  detail: detailFor(), detailFor,
};

/** 표시할 때만 정수와 기약분수로 바꾼다. */
export function amount(units) {
  const whole = Math.floor(units / UNIT), rest = units % UNIT;
  if (!rest) return String(whole);
  let a = UNIT, b = rest;
  while (b) [a, b] = [b, a % b];
  return `${whole ? whole + ' ' : ''}${rest / a}/${UNIT / a}`;
}

export function createState({ players, seed = 1, config, now }) {
  const pids = players.map((p) => p.id);
  if (pids.length < meta.minPlayers || pids.length > meta.maxPlayers) throw new RangeError('최저가 시장은 5~10명이 시작할 수 있습니다');
  if (new Set(pids).size !== pids.length || pids.includes('@host')) throw new Error('참가자 자리가 올바르지 않습니다');
  const cfg = settings(config);
  return {
    cfg, pids, names: players.map((p) => p.name),
    lots: makeRng('price-market:lots:' + seed).shuffle(pids.map((_, i) => i)),
    away: {}, quit: {}, hist: [], picks: pids.map(() => null),
    round: 1, phase: 'pick', marketCount: marketCount(pids.length), end: null,
    until: now + cfg.pickMs, limit: now + ROUNDS * (cfg.pickMs + cfg.showMs),
  };
}

export const isOver = (st) => st.phase === 'over';
export const gbBreak = (st) => st.phase === 'show' && st.round < ROUNDS;
const active = (st) => st.pids.filter((id) => !Object.hasOwn(st.quit, id));

/** 모든 가격 사용 횟수와 매출은 닫힌 판에서 계산한다. 미결 판을 버릴 때 돌려줄 값이 없다. */
function account(st, i) {
  const remaining = Array(12).fill(2);
  let total = 0, solo = 0, valid = 0;
  for (const h of st.hist) {
    const o = h.offers[i];
    if (!o) continue;
    remaining[o.price - 1]--;
    total += o.earned;
    valid++;
    if (o.earned && h.markets[o.market].winners === 1) solo++;
  }
  return { remaining, total, solo, valid };
}

/** 예시와 실제 판이 같은 정산을 쓴다. 빈 시장은 최저가가 없다. */
export function settle(picks, count) {
  const markets = Array.from({ length: count }, (_, i) => {
    const offers = picks.filter((p) => p && p.market === i);
    const low = offers.length ? Math.min(...offers.map((p) => p.price)) : null;
    return { n: offers.length, low, winners: offers.filter((p) => p.price === low).length };
  });
  const offers = picks.map((p) => {
    if (!p) return null;
    const { n, low, winners } = markets[p.market];
    return { market: p.market, price: p.price, earned: p.price === low ? low * n * UNIT / winners : 0 };
  });
  return { markets, offers };
}

function finish(st, reason) {
  st.picks.fill(null);
  st.phase = 'over';
  st.end = reason;
  st.until = null;
}

function advance(st, at) {
  if (st.phase === 'pick') {
    st.hist.push({ round: st.round, ...settle(st.picks, st.marketCount) });
    st.picks.fill(null);
    st.phase = 'show';
    st.until = Math.min(at + st.cfg.showMs, st.limit);
  } else if (st.round === ROUNDS) {
    finish(st, 'done');
  } else {
    st.round++;
    st.marketCount = marketCount(active(st).length);
    st.phase = 'pick';
    st.until = Math.min(at + st.cfg.pickMs, st.limit);
  }
}

function checkReady(st, now) {
  if (st.phase === 'pick' && st.pids.every((id, i) => Object.hasOwn(st.quit, id) || st.picks[i])) advance(st, now);
}

const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
export function applyAction(st, pid, a, { now }) {
  if (isOver(st)) return fail('게임이 끝났습니다');
  if (a?.t === 'force' || a?.t === 'away' || a?.t === 'quit') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');
    if (a.t === 'force') {
      advance(st, Math.min(now, st.until));
      return ok();
    }
    const i = st.pids.indexOf(a.pid);
    if (i < 0 || Object.hasOwn(st.quit, a.pid)) return fail('현재 참가 중인 사람이 아닙니다');
    if (a.t === 'away') {
      if (a.on) st.away[a.pid] = true;
      else delete st.away[a.pid];
      return ok();
    }
    st.quit[a.pid] = true;
    delete st.away[a.pid];
    st.picks[i] = null;
    if (active(st).length <= 2) finish(st, 'few');
    else checkReady(st, now);
    return ok('이 게임에서 뺐습니다');
  }
  if (a?.t !== 'pick') return fail('알 수 없는 입력입니다');
  const i = st.pids.indexOf(pid);
  if (i < 0 || Object.hasOwn(st.quit, pid)) return fail('현재 참가 중인 사람이 아닙니다');
  if (st.phase !== 'pick' || a.r !== st.round) return fail('현재 판의 출품이 아닙니다');
  if (now >= st.until) return fail('시간이 끝났습니다');
  if (st.picks[i]) return fail('이미 확정했습니다');
  if (!Number.isInteger(a.market) || a.market < 0 || a.market >= st.marketCount) return fail('열려 있는 시장을 고르세요');
  if (!Number.isInteger(a.price) || a.price < 1 || a.price > 12) return fail('1부터 12까지의 정수를 고르세요');
  if (!account(st, i).remaining[a.price - 1]) return fail('이미 두 번 쓴 가격입니다');
  st.picks[i] = { market: a.market, price: a.price };
  delete st.away[pid];
  checkReady(st, now);
  return ok('출품을 확정했습니다');
}

export function timers(st) {
  return isOver(st) ? [] : [{ id: st.phase + st.round, at: st.until }];
}

export function onTimer(st, id, { now }) {
  // 호출이 늦어져도 다음 단계의 기준은 원래 마감이다. 지난 판의 타이머는 무시한다.
  if (!isOver(st) && id === st.phase + st.round && now >= st.until) advance(st, st.until);
}

export function shiftTime(st, ms) {
  if (!isOver(st)) { st.until += ms; st.limit += ms; }
}

/** 추첨 순서 자체는 공개하지 않고 실제로 추첨까지 간 자리에만 표시한다. */
export function standings(st) {
  const ranked = st.hist.some((h) => h.offers.some(Boolean));
  const rows = active(st).map((id) => {
    const i = st.pids.indexOf(id);
    const { total, solo, valid } = account(st, i);
    return { i, total, solo, valid };
  });
  const compare = (a, b) => b.total - a.total || b.solo - a.solo || b.valid - a.valid;
  if (ranked) rows.sort((a, b) => compare(a, b) || st.lots.indexOf(a.i) - st.lots.indexOf(b.i));
  return rows.map((row, k) => ({
    ...row, rank: ranked ? k + 1 : null,
    lot: ranked && [rows[k - 1], rows[k + 1]].some((other) => other && !compare(row, other)),
  }));
}

export function publicView(st) {
  const last = st.hist.at(-1);
  return {
    phase: st.phase, round: st.round, rounds: ROUNDS, marketCount: st.marketCount, countMs: st.cfg.countMs,
    deadline: st.phase === 'pick' ? st.until : null, until: st.phase === 'show' ? st.until : null,
    players: st.pids.map((id, i) => ({
      id, name: st.names[i], away: Object.hasOwn(st.away, id), quit: Object.hasOwn(st.quit, id), done: !!st.picks[i],
    })),
    last: last ? {
      round: last.round, markets: last.markets, offers: st.phase === 'show' ? last.offers : null,
      prices: st.phase === 'pick' ? last.offers.map((o) => o?.price ?? null) : null,
      marketBySeat: st.phase === 'pick' ? last.offers.map((o) => o?.market ?? null) : null,
    } : null,
    final: isOver(st) ? { table: standings(st), played: st.hist.length, end: st.end } : null,
  };
}

export function playerView(st, pid) {
  const i = st.pids.indexOf(pid);
  if (i < 0 || Object.hasOwn(st.quit, pid)) return { quit: true };
  const stats = account(st, i), mine = st.picks[i];
  if (mine) stats.remaining[mine.price - 1]--;
  return { round: st.round, phase: st.phase, quit: false, mine, ...stats, last: st.hist.at(-1)?.offers[i] ?? null };
}

export function getResult(st) {
  const table = standings(st);
  const rankings = [], unranked = [];
  for (const { i, rank, total, solo, valid, lot } of table) {
    const person = { ids: [st.pids[i]], name: st.names[i] };
    if (rank == null) unranked.push({ ...person, label: '거래 없음' });
    else rankings.push({ ...person, rank, label: `매출 ${amount(total)} · 단독 ${solo}번 · 출품 ${valid}번${lot ? ' · 추첨' : ''}` });
  }
  st.pids.forEach((id, i) => {
    if (Object.hasOwn(st.quit, id)) unranked.push({ ids: [id], name: st.names[i], label: '중간에 빠짐' });
  });
  const early = st.end === 'few' ? `두 명만 남아 공개한 ${st.hist.length}판으로 끝냈습니다. ` : '';
  const order = rankings.length ? '매출, 단독 판매 횟수, 출품 횟수가 많은 순입니다.' : '거래가 없어 순위를 매기지 않았습니다.';
  const lot = table.some((r) => r.lot) ? ' 여기까지 같은 사람은 미리 뽑아 둔 순서로 정했습니다.' : '';
  return { rankings, unranked, eliminated: [], rewards: [], note: early + order + lot };
}
