// 시간 경매 (매뉴얼 14) 규칙.
// 각자 600.0초를 갖고 열아홉 번의 경매를 한다. 버튼을 가장 오래 누르고 있던 한 사람이 표식을 가져가고,
// 누른 시간은 낙찰에 실패해도 돌아오지 않는다. 자기 남은 시간은 본인에게도 보여 주지 않는다.
// 누른 시간은 "신호 시각부터 손을 뗀 입력이 서버에 닿은 시각까지"로 잰다(QUESTIONS.md 23-가).
// 시간은 0.1초 단위의 정수(칸)로 다룬다. 0.1초 미만은 버린다.

import { rngOf } from '../core/rng.js';

// budgetMs: 한 사람이 갖는 시간(600초). rounds: 경매 수(19). readyMs: 예고 시간(5초).
// gapMs: 경매 사이에 결과를 보여 주는 시간. playoffMs: 꼴찌가 표식과 남은 시간까지 같을 때 그들끼리 하는 단판에 주는 시간(10초).
const DEFAULTS = { budgetMs: 600000, rounds: 19, readyMs: 5000, gapMs: 6000, playoffMs: 10000 };
export const TICK = 100;                                   // 한 칸 = 0.1초
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

function settings(config) {
  const cfg = { ...DEFAULTS, ...config };
  const main = cfg.role === 'main';
  if (cfg.role === 'revival') { cfg.budgetMs = 120000; cfg.rounds = 12; }
  return {
    role: cfg.role ?? null, gbEnabled: main && cfg.gbEnabled === true,
    budget: Math.max(0, Math.floor(cfg.budgetMs / TICK)),
    rounds: main ? DEFAULTS.rounds : cfg.rounds, readyMs: cfg.readyMs, gapMs: cfg.gapMs,
    playoff: Math.max(1, Math.floor(cfg.playoffMs / TICK)),
  };
}

function instructions(config, detail) {
  const cfg = settings(config);
  const intro = `각자 ${cfg.budget / 10}초를 갖고 경매를 ${cfg.rounds}번 합니다. 내 남은 시간은 나에게도 보이지 않습니다.`;
  const ready = `예고 ${cfg.readyMs / 1000}초가 끝나는 순간 폰의 버튼을 누르고 있어야 참여입니다. 그 전에 손을 떼면 불참입니다.`;
  const lines = [intro, ready];
  if (detail) {
    lines.push(
      '예고가 끝나면 공용 화면과 폰에서 같은 시계가 0.0초부터 올라갑니다. 손을 떼면 내 시간 차감은 멈추고 공통 시계는 경매가 끝날 때까지 갑니다. 낙찰에 실패해도 쓴 시간은 돌아오지 않습니다.',
      '연결이 끊겨 자동으로 멈추면, 누르던 사람은 재개 예고 때 다시 꾹 누르세요. 확인이 없으면 멈춘 순간까지 계산합니다.',
      '가장 오래 누른 한 사람이 표식 1개를 받습니다. 0.1초 미만은 버리고, 가장 긴 시간이 같으면 유찰입니다.',
      '각 경매가 끝나면 낙찰자와 낙찰 시간만 알립니다. 유찰되면 시간은 알리지 않습니다. 참가자별 입찰 기록과 잔여 시간은 모든 경매가 끝난 뒤 공개합니다.',
      '아무도 참여하지 않으면 표식은 버립니다. 남은 시간이 0인 사람은 눌러도 낙찰받지 못합니다.',
    );
  } else {
    lines.push('공통 시계를 보며 손을 떼세요. 가장 오래 누른 한 명이 표식 1개를 받습니다. 낙찰자와 낙찰 시간만 알리고, 동률이면 유찰입니다.');
  }
  if (['main', 'revival'].includes(cfg.role)) {
    lines.push(`${cfg.rounds}번 뒤 표식이 많은 순입니다. 같으면 시간이 더 남은 사람이 앞서고, 남은 시간까지 같으면 공동 순위입니다.`);
    if (cfg.role === 'revival') lines.push('단독 1위가 부활합니다.');
    if (cfg.gbEnabled) lines.push('10번째 경매가 끝나고 다음 예고 전까지 갬빗 2개로 내 시간이 절반 이상 남았는지 한 번 확인할 수 있습니다.');
  } else {
    const tie = detail ? ` 같으면 시간이 적게 남은 쪽, 그것도 같으면 그들끼리 새 ${cfg.playoff / 10}초로 한 번 더 겨뤄 가장 짧게 누른 사람이 꼴찌입니다(또 같으면 추첨).` : '';
    lines.push(`${cfg.rounds}번 뒤 표식이 가장 적은 사람이 꼴찌입니다.${tie}`);
  }
  if (detail) lines.push('남의 폰이나 손을 엿보거나 손을 떼자는 신호를 주고받으면 안 됩니다.');
  return lines;
}

export const meta = {
  id: 'time-auction', name: '시간 경매', kind: 'prison', source: '매뉴얼 14',
  minPlayers: 2, maxPlayers: 6, parity: 'any', needsOrder: true,
  summary: '버튼을 가장 오래 누르고 있던 사람이 표식을 가져갑니다. 누른 시간은 져도 돌아오지 않습니다.',
  rules: instructions({}, false), rulesFor: (n, cfg) => instructions(cfg, false),
  detail: instructions({}, true), detailFor: (n, cfg) => instructions(cfg, true),
};

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = settings(config);
  if (cfg.role === 'revival' && ![2, 3].includes(players.length)) throw new RangeError('부활전 시간 경매는 2~3명이 필요합니다');
  if (cfg.role === 'main' && ![5, 6].includes(players.length)) throw new RangeError('시간 경매 메인 매치는 5~6명이 필요합니다');
  const pids = players.map((p) => p.id);
  return {
    cfg, gbHints: {},
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    round: 1, phase: 'gap', until: now + cfg.gapMs, startAt: null,
    bal: Object.fromEntries(pids.map((id) => [id, cfg.budget])),       // 남은 시간(칸). 끝날 때까지 누구에게도 보이지 않는다
    tokens: Object.fromEntries(pids.map((id) => [id, 0])),
    held: {},                                                           // 지금 버튼을 누르고 있는 사람(서버가 아는 대로)
    in: [], rel: {},                                                    // 이번 경매의 참여자, 손을 뗀 시각(신호부터 ms)
    log: [],
    playoff: null,                                                      // 꼴찌 결정 단판: { ids, bal }
    out: null, lot: false,
    rng: seed >>> 0,
  };
}

/** 지금 겨루는 사람들과 그들의 시간 장부. 단판에서는 동률인 사람들만, 새 10초로 겨룬다. */
const field = (st) => (st.playoff ? { ids: st.playoff.ids, bal: st.playoff.bal } : { ids: st.pids, bal: st.bal });

function openGap(st, now) {
  st.phase = 'gap';
  // 갬빗 메인 10회 직후에만 힌트와 주고받기 시간을 보장한다.
  st.until = now + (hintOpen(st) ? Math.max(15000, st.cfg.gapMs) : st.cfg.gapMs);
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
  if (['main', 'revival'].includes(st.cfg.role)) { st.phase = 'over'; st.until = null; return; }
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
  if (a.t === 'gb') {
    // 10번째 경매 직후의 답만 저장한다. 이후 경매에서 잔액이 달라져도 답은 바뀌지 않는다.
    if (!hintOpen(st) || a.r !== 10 || ctx.now >= st.until) return fail('지금은 시간 힌트를 살 수 없습니다');
    if (Object.hasOwn(st.gbHints, pid)) return fail('이미 시간 힌트를 확인했습니다');
    if (!Number.isInteger(ctx.gb) || ctx.gb < 2) return fail('갬빗 2개가 필요합니다');
    st.gbHints[pid] = st.bal[pid] * 2 >= st.cfg.budget;
    return { ...ok('확인했습니다. 결과는 아래에 있습니다.'), gbCost: 2 };
  }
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

export const gbBreak = (st) => st.cfg.role === 'main' && st.phase === 'gap' && st.round > 1 && st.round <= st.cfg.rounds;
const hintOpen = (st) => st.cfg.gbEnabled && gbBreak(st) && st.round === 11;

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
  if (st.until != null) st.until += ms;
  if (st.startAt != null) st.startAt += ms;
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
  // 공통 시계에는 시작 시각만 필요하다. 손을 뗀 시각과 유찰된 입찰가는 중간 기록으로 전송하지 않는다.
  const hist = st.log.filter(e => e.kind !== 'playoff').map(({round, kind, winner, top}) =>
    kind === 'win' ? {round, kind, winner, top} : {round, kind, winner: null});
  return {
    role: st.cfg.role ?? null, phase: st.phase, round: st.round, rounds: st.cfg.rounds,
    hintOpen: !!hintOpen(st),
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
  // 남은 시간은 본인에게도 주지 않는다. 구매자는 10회 직후의 절반 여부만 본다.
  const view = { holding: !!st.held[pid], inPlayoff: !st.playoff || st.playoff.ids.includes(pid) };
  if (st.gbHints && Object.hasOwn(st.gbHints, pid)) view.gbHint = st.gbHints[pid];
  return view;
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const table = standings(st);
  const sec = (n) => (n / 10).toFixed(1);
  const rankings = table.map((r) => ({ ids: [r.id], name: st.names[r.id], rank: r.rank, label: `표식 ${r.tokens}개 · 남은 시간 ${sec(r.bal)}초` }));
  if (['main', 'revival'].includes(st.cfg.role)) {
    return {
      rankings, unranked: [], eliminated: [], rewards: [],
      note: '표식이 많을수록 앞섭니다. 표식이 같으면 남은 시간이 많은 순이고, 둘 다 같으면 공동 순위입니다.',
    };
  }
  // 피스는 6명 경기에서만(2~5명은 꼴찌 한 명만 기록한다). 표식이 가장 많은 사람, 같으면 시간이 더 남은 사람. 둘 다 같으면 주지 않는다.
  const firsts = table.filter((r) => r.rank === 1).map((r) => r.id);
  const rewards = st.pids.length === 6 && firsts.length === 1 ? [{ ids: firsts, amount: 1, unit: '피스', note: '매뉴얼 기준(표식 최다 1명. 표식과 남은 시간이 모두 같으면 지급 없음)' }] : [];
  const how = st.playoff ? (st.lot ? '표식과 남은 시간이 같아 단판을 했고, 거기서도 같아 추첨으로 꼴찌를 정했습니다.' : '표식과 남은 시간이 같아 단판으로 꼴찌를 정했습니다.') : '';
  return {
    rankings,
    unranked: [], eliminated: st.out ? [st.out] : [], rewards,
    note: `표식이 가장 적은 사람이 꼴찌입니다(같으면 시간이 적게 남은 쪽). ${how}`.trim(),
  };
}
