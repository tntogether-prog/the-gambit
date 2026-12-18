// 시간 경매 (매뉴얼 14) 규칙.
// 각자 300.0초를 갖고 열아홉 번의 경매를 한다(매뉴얼은 600초. YS 12-14 18:11 "600초는 너무 길다, 6명이면 최대 1시간" → 300초, QUESTIONS 57). 버튼을 가장 오래 누르고 있던 한 사람이 표식을 가져가고,
// 누른 시간은 낙찰에 실패해도 돌아오지 않는다. 자기 남은 시간은 본인에게도 보여 주지 않는다.
// 누른 시간은 "신호 시각부터 손을 뗀 입력이 서버에 닿은 시각까지"로 잰다(QUESTIONS.md 23-가).
// 시간은 0.1초 단위의 정수(칸)로 다룬다. 0.1초 미만은 버린다.
//
// 메인 매치로 쓸 때(config.role === 'main', 사람이 적은 라운드. YS 12-14 18:11):
//  - 꼴찌를 가리지 않는다. 19번 뒤 표식이 많은 순 → 같으면 남은 시간이 많은 순으로 순위만 내고, 둘 다 같으면 같은 등수(단판·추첨 없음).
//    탈락자(eliminated)와 피스 보상도 내지 않는다(ChatGPT G-1214-182108 3번: 그대로 부르면 꼴찌 탈락·피스·단판이 생김).
//  - 갬빗(core/gambit.js): 10번째 경매가 끝난 뒤 11번째 경매 신호 전까지, 갬빗 2개로 "내 남은 시간이 처음의 절반 이상인지"를 본다(한 게임에 한 번).
//    답은 내 폰에만 나온다. 판 사이(경매 결과를 보여 주는 동안)에는 갬빗을 주고받을 수 있다(gbBreak).

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'time-auction', name: '시간 경매', kind: 'prison', source: '매뉴얼 14',
  minPlayers: 2, maxPlayers: 6, parity: 'any', needsOrder: true,
  // 메인 매치로 쓸 때 갬빗을 쓰는 곳(규칙 안내 끝에 붙는 한 줄). {n}은 값(config.js gambit.items)
  gbText: '10번째 경매가 끝난 뒤 11번째 경매 전까지, 갬빗 {n}개로 내 남은 시간이 처음의 절반 이상인지 볼 수 있습니다(한 번).',
  summary: '버튼을 가장 오래 누르고 있던 사람이 표식을 가져갑니다. 누른 시간은 져도 돌아오지 않습니다.',
  rules: [
    '각자 300초를 갖고 경매를 열아홉 번 합니다. 내 남은 시간도, 누르는 동안 흐른 시간도 보이지 않습니다.',
    '예고 5초가 끝나는 순간 버튼을 누르고 있어야 참여입니다. 그 전에 손을 떼면 불참입니다.',
    '손을 뗄 때까지 내 시간이 줄어듭니다. 가장 오래 누른 한 사람만 표식 1개를 받습니다.',
    '열아홉 번 뒤 표식이 가장 적은 사람이 꼴찌입니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '각자 300.0초를 갖고 경매를 19번 합니다. 내 남은 시간은 나에게도 보이지 않고, 경매 도중에 흐르는 시계도 없습니다. 쓴 시간은 감으로 기억하세요.',
    '경매마다 5초 예고가 있습니다. 예고가 끝나는 순간 폰의 버튼을 누르고 있는 사람만 참여이고, 그 전에 손을 떼면 불참입니다.',
    '예고가 끝난 때부터 손을 뗄 때까지의 시간만큼 내 시간이 줄어듭니다(남은 시간까지만). 낙찰받지 못해도 돌아오지 않습니다.',
    '가장 오래 누른 한 사람이 표식 1개를 받습니다. 0.1초 미만은 버리고, 가장 긴 시간이 같으면 유찰입니다.',
    '경매 뒤에는 낙찰자와 가장 긴 시간만 알려 줍니다. 누가 참여했는지와 각자 쓴 시간은 끝날 때까지 숨깁니다.',
    '아무도 참여하지 않으면 표식은 버립니다. 남은 시간이 0인 사람은 눌러도 낙찰받지 못합니다.',
    '19번 뒤 표식이 가장 적은 사람이 꼴찌입니다. 같으면 시간이 적게 남은 쪽, 그것도 같으면 그들끼리 새 10초로 한 번 더 겨뤄 가장 짧게 누른 사람이 꼴찌입니다(또 같으면 추첨).',
    '남의 폰이나 손을 엿보거나 손을 떼자는 신호를 주고받으면 안 됩니다.',
  ],
  // 메인 매치로 쓸 때(config.role === 'main')의 읽는 문구와 자세한 규칙: 꼴찌 대신 순위(core/registry.js rulesOf·detailOf)
  rulesFor: (n, cfg) => (cfg && cfg.role === 'main' ? [...meta.rules.slice(0, 3), '열아홉 번 뒤 표식이 많은 순서로 순위를 정합니다. 같으면 시간이 많이 남은 쪽이 앞입니다.'] : meta.rules),
  detailFor: (n, cfg) => (cfg && cfg.role === 'main'
    ? [...meta.detail.slice(0, 6), '19번 뒤 표식이 많은 순서로 순위를 정합니다. 같으면 시간이 많이 남은 쪽이 앞이고, 그것도 같으면 같은 등수입니다. 이 게임에서는 아무도 탈락하지 않습니다.', meta.detail[7]]
    : meta.detail),
};

// budgetMs: 한 사람이 갖는 시간(300초, 매뉴얼은 600초). rounds: 경매 수(19). readyMs: 예고 시간(5초).
// gapMs: 경매 사이에 결과를 보여 주는 시간. playoffMs: 꼴찌가 표식과 남은 시간까지 같을 때 그들끼리 하는 단판에 주는 시간(10초).
// hintAfter: 갬빗으로 "남은 시간 절반 이상?"을 볼 수 있게 되는 경매 번호(이 경매가 끝난 뒤 다음 경매 신호 전까지).
const DEFAULTS = { budgetMs: 300000, rounds: 19, readyMs: 5000, gapMs: 6000, playoffMs: 10000, hintAfter: 10 };
export const TICK = 100;                                   // 한 칸 = 0.1초
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const pids = players.map((p) => p.id);
  const budget = Math.max(0, Math.floor(cfg.budgetMs / TICK));
  return {
    cfg: { rounds: cfg.rounds, readyMs: cfg.readyMs, gapMs: cfg.gapMs, playoff: Math.max(1, Math.floor(cfg.playoffMs / TICK)),
      budget, main: cfg.role === 'main', hintAfter: cfg.hintAfter },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    round: 1, phase: 'gap', until: now + cfg.gapMs, startAt: null,
    bal: Object.fromEntries(pids.map((id) => [id, budget])),          // 남은 시간(칸). 끝날 때까지 누구에게도 보이지 않는다
    tokens: Object.fromEntries(pids.map((id) => [id, 0])),
    held: {},                                                           // 지금 버튼을 누르고 있는 사람(서버가 아는 대로)
    in: [], rel: {},                                                    // 이번 경매의 참여자, 손을 뗀 시각(신호부터 ms)
    log: [],
    playoff: null,                                                      // 꼴찌 결정 단판: { ids, bal }
    out: null, lot: false,
    hint: {},                                                           // 갬빗으로 본 "남은 시간 절반 이상?" { pid: { yes, r } } (본인 폰에만)
    rng: seed >>> 0,
  };
}

/** 지금 겨루는 사람들과 그들의 시간 장부. 단판에서는 동률인 사람들만, 새 10초로 겨룬다. */
const field = (st) => (st.playoff ? { ids: st.playoff.ids, bal: st.playoff.bal } : { ids: st.pids, bal: st.bal });

function openGap(st, now) {
  st.phase = 'gap';
  st.until = now + st.cfg.gapMs;
  st.startAt = null;
}

function openReady(st, now) {
  st.phase = 'ready';
  st.until = null;
  st.startAt = now + st.cfg.readyMs;
}

/** 신호. 누르고 있는 사람 가운데 시간이 남은 사람만 참여자가 된다. 아무도 없으면 표식을 버리고 바로 닫는다. */
function startRun(st, now) {
  const f = field(st);
  st.in = f.ids.filter((id) => st.held[id] && f.bal[id] > 0);
  st.rel = {};
  st.startAt = now;
  if (!st.in.length) return closeAuction(st, now);
  st.phase = 'run';
}

/** 아직 누르고 있는 참여자. */
const holding = (st) => st.in.filter((id) => !(id in st.rel));
/** 이 사람의 시간이 바닥나는 시각(신호부터 ms). */
const capMs = (st, id) => field(st).bal[id] * TICK;
/** 아직 누르고 있는 사람이 모두 자기 시간을 다 썼으면 더 기다릴 것이 없다. */
const allDone = (st, now) => holding(st).every((id) => now - st.startAt >= capMs(st, id));

/** 표식과 남은 시간이 꼴찌와 똑같은 사람들. 한 명이면 그 사람이 꼴찌다. */
export function lastTied(st) {
  const worst = st.pids.slice().sort((a, b) => st.tokens[a] - st.tokens[b] || st.bal[a] - st.bal[b])[0];
  return st.pids.filter((id) => st.tokens[id] === st.tokens[worst] && st.bal[id] === st.bal[worst]);
}

function closeAuction(st, now) {
  const f = field(st);
  const elapsed = Math.max(0, now - st.startAt);
  const bids = {};
  for (const id of st.in) {
    const ms = id in st.rel ? st.rel[id] : elapsed;
    bids[id] = Math.min(Math.floor(ms / TICK), f.bal[id]);            // 누른 시간과 남은 시간 중 작은 값. 0.1초 미만은 버린다
    f.bal[id] -= bids[id];
  }
  const round = st.round;
  st.held = {};                                                        // 다음 경매에 참여하려면 손을 뗐다가 다시 눌러야 한다
  st.in = [];
  st.rel = {};

  if (st.playoff) {
    // 단판: 가장 짧게 누른 사람이 꼴찌. 누르지 않은 사람은 누른 사람보다 아래. 가장 짧은 사람이 여럿이면 추첨.
    const value = (id) => (id in bids ? bids[id] : -1);
    const low = Math.min(...f.ids.map(value));
    const lows = f.ids.filter((id) => value(id) === low);
    st.lot = lows.length > 1;
    st.out = st.lot ? rngOf(st).pick(lows) : lows[0];
    st.log.push({ round, kind: 'playoff', bids, out: st.out, lot: st.lot });
    st.phase = 'over';
    st.until = null;
    return;
  }

  const ids = Object.keys(bids);
  const top = ids.length ? Math.max(...ids.map((id) => bids[id])) : null;
  const best = ids.filter((id) => bids[id] === top);
  const kind = !ids.length ? 'none' : best.length === 1 ? 'win' : 'tie';   // 가장 긴 시간이 같을 때만 유찰
  const winner = kind === 'win' ? best[0] : null;
  if (winner) st.tokens[winner]++;
  st.log.push({ round, kind, winner, top, bids });

  if (round < st.cfg.rounds) { st.round++; return openGap(st, now); }
  if (st.cfg.main) { st.phase = 'over'; st.until = null; return; }      // 메인 매치: 꼴찌를 가리지 않고 순위만(같으면 같은 등수)
  const tied = lastTied(st);
  if (tied.length === 1) { st.out = tied[0]; st.phase = 'over'; st.until = null; return; }
  st.playoff = { ids: tied, bal: Object.fromEntries(tied.map((id) => [id, st.cfg.playoff])) };
  st.round++;
  openGap(st, now);
}

export function applyAction(st, pid, a, ctx) {
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    // 공용 화면의 "대신 진행". 경매 사이에는 바로 예고로 넘어가고, 경매 도중에는 지금 누르고 있는 사람이 모두 지금 뗀 것으로 하고 닫는다.
    if (st.phase === 'gap') { openReady(st, ctx.now); return ok(); }
    if (st.phase === 'run') { closeAuction(st, ctx.now); return ok('경매를 마감했습니다'); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (a.t === 'gb') return useHint(st, pid, ctx);
  if (a.t !== 'down' && a.t !== 'up') return fail('알 수 없는 입력입니다');
  if (st.phase === 'over') return fail('게임이 끝났습니다');
  if (a.r !== st.round) return fail('지난 경매의 입력입니다');

  if (a.t === 'down') {
    if (st.phase === 'run') return fail('이미 시작했습니다. 다음 경매에 참여하세요');
    if (st.playoff && !st.playoff.ids.includes(pid)) return fail('이번 단판의 대상이 아닙니다');
    if (st.held[pid]) return fail('이미 누르고 있습니다');
    st.held[pid] = true;
    return ok();
  }
  if (!st.held[pid]) return ok();                                      // 이미 뗀 것으로 되어 있다(시간이 바닥나 닫힌 뒤에 손을 뗀 경우 등)
  delete st.held[pid];
  if (st.phase === 'run' && st.in.includes(pid) && !(pid in st.rel)) {
    st.rel[pid] = Math.max(0, ctx.now - st.startAt);
    if (allDone(st, ctx.now)) closeAuction(st, ctx.now);
  }
  return ok();
}

/** 갬빗을 쓸 수 있는 때: hintAfter번째 경매가 끝난 뒤(다음 경매가 예고 중이거나 그 전) 신호 전까지. 단판 중에는 없다. */
export const hintOpen = (st) => !!st.cfg.hintAfter && st.round === st.cfg.hintAfter + 1 && st.round <= st.cfg.rounds && (st.phase === 'gap' || st.phase === 'ready') && !st.playoff;

/**
 * 갬빗으로 "내 남은 시간이 처음의 절반 이상인지" 보기. 엔진이 넘긴 ctx.gb.can이 true일 때만(메인 매치, 한 게임에 한 번, 개수 충분).
 * 답(yes)은 지금 장부로 정해 두고 내 폰에만 보인다. 절반과 같으면(150.0초) 이상이다.
 */
function useHint(st, pid, ctx) {
  const gb = ctx && ctx.gb;
  if (!gb) return fail('이 게임에서는 갬빗을 쓸 수 없습니다');
  if (!gb.can) return fail(gb.why);
  if (!hintOpen(st)) return fail(`${st.cfg.hintAfter}번째 경매가 끝난 뒤, 다음 경매가 시작되기 전에만 볼 수 있습니다`);
  if (st.hint && st.hint[pid]) return fail('이미 봤습니다');
  const budget = st.cfg.budget || Math.floor(DEFAULTS.budgetMs / TICK);
  (st.hint || (st.hint = {}))[pid] = { yes: st.bal[pid] * 2 >= budget, r: st.cfg.hintAfter };
  return { ok: true, note: st.hint[pid].yes ? '남은 시간이 절반 이상입니다' : '남은 시간이 절반보다 적습니다', gb: { spend: gb.price } };
}

/** 갬빗을 주고받을 수 있는 "판 사이": 경매 결과를 보여 주는 동안(단판 앞은 빼고). 엔진(core/gambit.js gbWindow)이 묻는다. */
export const gbBreak = (st) => st.phase === 'gap' && !st.playoff;

export function timers(st) {
  if (st.phase === 'gap') return [{ id: 'gap' + st.round, at: st.until }];
  if (st.phase === 'ready') return [{ id: 'go' + st.round, at: st.startAt }];
  if (st.phase === 'run') {
    const left = holding(st);
    return left.length ? [{ id: 'end' + st.round, at: st.startAt + Math.max(...left.map((id) => capMs(st, id))) }] : [];
  }
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'gap' && id === 'gap' + st.round) openReady(st, ctx.now);
  else if (st.phase === 'ready' && id === 'go' + st.round) startRun(st, ctx.now);
  else if (st.phase === 'run' && id === 'end' + st.round) closeAuction(st, ctx.now);
}

export function shiftTime(st, ms) {
  if (st.until) st.until += ms;
  if (st.startAt) st.startAt += ms;
}

/** 순위: 표식이 많은 순, 같으면 시간이 많이 남은 순. 둘 다 같으면 같은 순위이고, 단판이나 추첨으로 정해진 꼴찌만 맨 아래로 간다. */
export function standings(st) {
  const better = (a, b) => st.tokens[a] > st.tokens[b] || (st.tokens[a] === st.tokens[b] && st.bal[a] > st.bal[b]);
  const rows = st.pids.map((id) => ({ id, tokens: st.tokens[id], bal: st.bal[id], rank: 1 + st.pids.filter((o) => better(o, id)).length }));
  if (st.out) rows.find((r) => r.id === st.out).rank = st.pids.length;
  return rows.sort((a, b) => a.rank - b.rank || st.pids.indexOf(a.id) - st.pids.indexOf(b.id));
}

export function publicView(st) {
  const over = st.phase === 'over';
  // 경매마다 알리는 것은 낙찰자와 가장 긴 시간뿐이다. 누가 참여했는지와 각자 쓴 시간(bids)은 끝난 뒤에만 넣는다.
  const hist = st.log.filter((e) => e.kind !== 'playoff').map((e) => ({ round: e.round, kind: e.kind, winner: e.winner, top: e.top }));
  return {
    phase: st.phase, round: st.round, rounds: st.cfg.rounds,
    until: st.phase === 'gap' ? st.until : null,
    deadline: st.phase === 'ready' ? st.startAt : null,
    startAt: st.phase === 'run' ? st.startAt : null,
    players: st.pids.map((id) => ({ id, name: st.names[id], tokens: st.tokens[id] })),
    hist,
    playoff: st.playoff ? { ids: st.playoff.ids, sec: st.cfg.playoff / 10 } : null,
    out: over ? st.out : null,
    lot: over && st.lot,
    final: over ? { bal: st.bal, log: st.log } : null,
  };
}

export function playerView(st, pid) {
  // 남은 시간은 본인에게도 주지 않는다. 내 버튼이 눌린 것으로 되어 있는지만 알려 준다.
  // hint: 갬빗으로 본 답(절반 이상인지), hintOpen: 지금 그것을 볼 수 있는 때인지(갬빗을 쓸 수 있는지는 엔진이 priv.gb.item으로 따로 알려 준다)
  return { holding: !!st.held[pid], inPlayoff: !st.playoff || st.playoff.ids.includes(pid), hint: (st.hint && st.hint[pid]) || null, hintOpen: hintOpen(st) };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const table = standings(st);
  const sec = (n) => (n / 10).toFixed(1);
  // 피스는 6명 경기에서만(2~5명은 꼴찌 한 명만 기록한다). 표식이 가장 많은 사람, 같으면 시간이 더 남은 사람. 둘 다 같으면 주지 않는다.
  const firsts = table.filter((r) => r.rank === 1).map((r) => r.id);
  const rewards = !st.cfg.main && st.pids.length === 6 && firsts.length === 1 ? [{ ids: firsts, amount: 1, unit: '피스', note: '매뉴얼 기준(표식 최다 1명. 표식과 남은 시간이 모두 같으면 지급 없음)' }] : [];
  const how = st.playoff ? (st.lot ? '표식과 남은 시간이 같아 단판을 했고, 거기서도 같아 추첨으로 꼴찌를 정했습니다.' : '표식과 남은 시간이 같아 단판으로 꼴찌를 정했습니다.') : '';
  return {
    rankings: table.map((r) => ({ ids: [r.id], name: st.names[r.id], rank: r.rank, label: `표식 ${r.tokens}개 · 남은 시간 ${sec(r.bal)}초` })),
    unranked: [], eliminated: st.out ? [st.out] : [], rewards,
    note: st.cfg.main ? '메인 매치: 표식이 많은 순, 같으면 시간이 많이 남은 순입니다. 둘 다 같으면 같은 등수입니다.'
      : `표식이 가장 적은 사람이 꼴찌입니다(같으면 시간이 적게 남은 쪽). ${how}`.trim(),
  };
}
