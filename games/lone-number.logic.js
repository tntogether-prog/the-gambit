// 혼자 숫자 (새 게임, 12월 13일. 8명 이상이 함께 하는 메인 매치용) 규칙.
// 판마다 모두 1부터 시작 인원수(N)까지 정수 하나를 몰래 낸다. 그 숫자를 낸 사람이 나 혼자면 N+1−x점(작을수록 큼), 겹치거나 안 내면 0점.
// 열 판 동안 모은 점수가 많은 순. 같으면 혼자였던 횟수가 많은 순, 그래도 같으면 그 사람들끼리 한 번만 다시 고르고, 그것도 같으면 추첨.
//
// 근거와 세부안: docs/ai/gpt/G-1213-204441-혼자-숫자-지시서.md (ChatGPT 지시서, "자료 판정: 충분").
//   원형은 "혼자 낸 가장 작은 수 하나가 이기는" 게임(LUPI, Östling 외 2011)이고, 여럿이 한 판에 점수를 가져가도록 바꾼 것은 지시서의 제안이다.
//   - 지시서를 그대로 따른 것: 10판, 범위 1~N(처음 인원으로 끝까지 고정), 점수 N+1−x, 겹침·안 냄 0점, 총점 → 혼자 횟수 → 동점 묶음별 한 번만 다시 고르기
//     (k명이면 1~5k, 혼자면 5k+1−x, 겹치면 0, 안 내면 −1) → 저장한 추첨 순서, 다시 고른 점수는 총점에 더하지 않음, 공개는 숫자별 인원만(누가 냈는지 없이),
//     누적은 끝(다시 고르기 직전)에만, 자리 비움은 마감까지 기다림, 남은 2명까지 진행·1명이면 그 사람이 1등·0명이면 중지.
//   - 지시서와 다르게 넣은 것(QUESTIONS.md 51-가): 모두 확정하면 65초를 기다리지 않고 바로 공개한다(minPickMs 기본 0). 평균의 3분의 2와 같은 까닭(QUESTIONS 50-가).

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'lone-number', name: '혼자 숫자', kind: 'main', source: '새 게임',
  minPlayers: 8, maxPlayers: 20, parity: 'any', needsOrder: true,
  away: true,                 // 자리 비움은 표시만 하고 마감까지 기다린다(평균의 3분의 2와 같음)
  drop: true,                 // 공용 화면의 "참가자 빼기"만 받는다
  summary: '열 판 동안 남과 겹치지 않는 숫자를 내서 점수를 가장 많이 모으세요.',
  rules: [
    '1부터 처음 참가한 사람 수까지 하나를 몰래 고르세요. 매번 같은 숫자도 돼요. 나 혼자 낸 숫자는 작을수록 점수가 커요.',
    '남과 겹치거나 안 내면 0점입니다. 한 번 확정하면 바꿀 수 없습니다.',
  ],
  detail: [
    '판마다 1부터 시작 인원수까지 정수 하나를 폰으로 몰래 냅니다. 한 번 확정하면 바꿀 수 없습니다.',
    '그 숫자를 낸 사람이 나 혼자면 (시작 인원수 + 1 − 내 숫자)점입니다. 17명이면 혼자 낸 1은 17점, 2는 16점, 17은 1점입니다.',
    '남과 같은 숫자를 냈거나 안 냈으면 0점입니다. 중간에 누가 빠져도 고르는 범위와 점수는 처음 인원 그대로입니다.',
    '한 판은 85초입니다. 모두 확정하면 바로 공개합니다. 공개할 때는 숫자마다 몇 명이 냈는지만 보여 주고, 누가 냈는지는 보여 주지 않습니다.',
    '열 판 뒤 총점이 많은 순서입니다. 내 점수는 내 폰에만 나오고, 모두의 점수는 열 판이 끝나고 공개합니다.',
    '총점이 같으면 혼자였던 횟수가 많은 사람이 앞섭니다. 그래도 같은 사람끼리는 한 번만 다시 고릅니다(동점자 수의 다섯 배까지, 45초).',
    '다시 고를 때는 혼자 낸 작은 숫자가 앞서고, 그다음 겹친 사람, 마지막이 안 낸 사람입니다. 그래도 같으면 추첨입니다. 다시 고른 점수는 총점에 더하지 않습니다.',
    '폰이 끊겨도 확정한 숫자는 그대로 남습니다. 중간에 빠진 사람은 순위에서 빠집니다.',
  ],
};

// rounds: 판 수(지시서: 10판). pickMs: 숫자를 내는 시간(85초). showMs: 공개를 보여 주는 시간(20초, 마지막 countMs 동안 3, 2, 1).
// minPickMs: 모두 확정해도 이 시간이 지나야 공개(지시서는 65초, 기본 0 = 바로 공개. QUESTIONS 51-가).
// playMs: 다시 고르기 시간(45초). playShowMs: 다시 고르기 결과를 보여 주는 시간(15초). spread: 다시 고르기 범위 = 동점자 수 × spread(지시서: 5).
const DEFAULTS = { rounds: 10, pickMs: 85000, showMs: 20000, countMs: 3000, minPickMs: 0, playMs: 45000, playShowMs: 15000, spread: 5 };

/** hist의 xs와 다시 고르기 기록에서 "이미 빠져 있어 채점하지 않음". */
export const OUT = -1;

const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const pids = players.map((p) => p.id);
  const st = {
    cfg: {
      rounds: Math.max(1, Math.floor(cfg.rounds)), pickMs: cfg.pickMs, showMs: cfg.showMs, countMs: Math.min(cfg.countMs, cfg.showMs),
      minPickMs: Math.max(0, Math.min(cfg.minPickMs || 0, cfg.pickMs)), playMs: cfg.playMs, playShowMs: cfg.playShowMs, spread: Math.max(1, Math.floor(cfg.spread)),
    },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    N: pids.length,                 // 고르는 범위 1~N과 점수 N+1−x의 N. 처음 인원으로 끝까지 고정(지시서)
    round: 0,
    phase: 'gap',                   // gap → pick → show → pick → … → (마지막 판 뒤 동점이 남으면) show → playoff → pshow → over
    until: now + Math.min(cfg.countMs, cfg.showMs),
    openAt: null,
    picks: {},                      // 이번 판(또는 다시 고르기)에 확정한 숫자. 공개 전에는 누구의 화면 정보에도 넣지 않는다
    score: Object.fromEntries(pids.map((id) => [id, 0])),
    solo: Object.fromEntries(pids.map((id) => [id, 0])),   // 혼자였던 횟수(동점 가르기 1)
    hist: [],                       // 닫힌 판: { round, n, xs }. xs는 pids 순서: 낸 숫자, null(안 냄), OUT(이미 빠짐)
    po: null,                       // 다시 고르기: { groups: [[pid…]], his: [범위 끝], xs: {pid: 숫자|null}, pts: {pid: 점수} }
    away: {}, quit: {},
    end: null,                      // 'done'(다 함), 'one'(한 명만 남음), 'none'(모두 빠짐)
    lots: [],                       // 마지막 동점 가르기용 추첨 순서(시작할 때 한 번 섞어 둔다)
    rng: seed >>> 0,
  };
  st.lots = rngOf(st).shuffle(pids);
  return st;
}

export const activeIds = (st) => st.pids.filter((id) => !st.quit[id]);

/** 이번 판에 숫자 x를 낸 사람 수를 세어 혼자 낸 사람에게 점수를 준다. 안 낸 사람은 세지 않는다(지시서). */
export function countsOf(xs, hi) {
  const c = Array.from({ length: hi }, () => 0);
  for (const x of xs) if (Number.isInteger(x) && x >= 1 && x <= hi) c[x - 1]++;
  return c;
}

/** 정규 판의 점수: 혼자 낸 x면 N+1−x, 아니면 0. */
export const pointsFor = (N, x, counts) => (x !== null && x !== undefined && x !== OUT && counts[x - 1] === 1 ? N + 1 - x : 0);

function openRound(st, now) {
  st.round++;
  st.phase = 'pick';
  st.picks = {};
  st.openAt = now;
  st.until = now + st.cfg.pickMs;
}

function closeRound(st, now) {
  const active = activeIds(st);
  const xs = st.pids.map((id) => (st.quit[id] ? OUT : id in st.picks ? st.picks[id] : null));
  const counts = countsOf(xs, st.N);
  for (const id of active) {
    const p = pointsFor(st.N, st.picks[id], counts);
    st.score[id] += p;
    if (p > 0) st.solo[id]++;
  }
  st.hist.push({ round: st.round, n: active.filter((id) => id in st.picks).length, xs });
  st.picks = {};
  if (st.round < st.cfg.rounds) { st.phase = 'show'; st.until = now + st.cfg.showMs; return; }
  // 마지막 판: 총점과 혼자 횟수가 같은 묶음이 있으면 마지막 판 결과를 보여 준 뒤 다시 고르기, 없으면 끝
  const groups = tieGroups(st);
  if (!groups.length || !anyPick(st)) { finish(st, 'done'); return; }
  st.po = { groups, his: groups.map((g) => g.length * st.cfg.spread), xs: {}, pts: {} };
  st.phase = 'show';
  st.until = now + st.cfg.showMs;
}

/** 지금 남은 사람 가운데 총점과 혼자 횟수가 모두 같은 두 명 이상 묶음들(점수가 높은 묶음부터). */
function tieGroups(st) {
  const by = new Map();
  for (const id of activeIds(st)) {
    const k = `${st.score[id]}:${st.solo[id]}`;
    if (!by.has(k)) by.set(k, []);
    by.get(k).push(id);
  }
  return [...by.values()].filter((g) => g.length >= 2).sort((a, b) => st.score[b[0]] - st.score[a[0]] || st.solo[b[0]] - st.solo[a[0]]);
}

const anyPick = (st) => st.hist.some((h) => h.n > 0);

function openPlayoff(st, now) {
  st.phase = 'playoff';
  st.picks = {};
  st.openAt = now;
  st.until = now + st.cfg.playMs;
  autoSettle(st);
}

/** 다시 고르기에서 아직 숫자를 내야 하는 사람: 남은 사람이 둘 이상인 묶음의 남은 사람(한 명만 남은 묶음은 저절로 정해진다. 지시서). */
function playoffWaiting(st) {
  if (!st.po) return [];
  return st.po.groups.flatMap((g) => { const live = g.filter((id) => !st.quit[id]); return live.length >= 2 ? live : []; });
}

/**
 * 다시 고르기를 닫고 채점한다. 묶음마다 따로 센다(다른 묶음과 같은 숫자를 내도 겹치지 않는다).
 * 혼자 낸 x는 5k+1−x, 겹치면 0, 안 내면 −1. k는 다시 고르기를 시작할 때의 묶음 인원이고, 도중에 빠져도 범위는 그대로다(지시서).
 */
function closePlayoff(st, now) {
  st.po.groups.forEach((g, gi) => {
    const hi = st.po.his[gi];
    const live = g.filter((id) => !st.quit[id]);
    const counts = countsOf(live.map((id) => st.picks[id]), hi);
    for (const id of g) {
      if (st.quit[id]) { st.po.xs[id] = OUT; continue; }
      const x = id in st.picks ? st.picks[id] : null;
      st.po.xs[id] = x;
      st.po.pts[id] = live.length < 2 ? 0 : x === null ? -1 : counts[x - 1] === 1 ? hi + 1 - x : 0;
    }
  });
  st.picks = {};
  st.phase = 'pshow';
  st.until = now + st.cfg.playShowMs;
}

function finish(st, why) {
  st.phase = 'over';
  st.end = why;
  st.until = null;
  st.picks = {};
}

/** 모두 확정했으면 공개한다(minPickMs가 있으면 그때까지 기다린다). 자리 비움인 사람이 아직 안 냈으면 마감까지 기다린다. */
function checkEarly(st, now) {
  const need = st.phase === 'pick' ? activeIds(st) : st.phase === 'playoff' ? playoffWaiting(st) : null;
  if (!need) return;
  if (need.length && !need.every((id) => id in st.picks)) return;
  if (st.phase === 'playoff') { closePlayoff(st, now); return; }  // 다시 고르기에는 대화 시간 하한을 두지 않는다
  if (!need.length) return;
  const at = Math.max(now, st.openAt + st.cfg.minPickMs);
  if (at <= now) closeRound(st, now);
  else st.until = Math.min(st.until, at);
}

/** 다시 고르기에서 낼 사람이 아무도 없으면(모든 묶음이 한 명씩만 남음) 바로 닫는다. */
function autoSettle(st) {
  if (st.phase === 'playoff' && !playoffWaiting(st).length) closePlayoff(st, st.openAt);
}

/** 남은 사람이 한 명이면 그 사람이 1등으로 끝, 0명이면 순위 없이 끝(지시서). 2명이면 계속한다. */
function checkFew(st) {
  if (st.phase === 'over') return;
  const n = activeIds(st).length;
  if (n === 1) finish(st, 'one');
  else if (n === 0) finish(st, 'none');
}

export function applyAction(st, pid, a, ctx) {
  const byHost = pid === '@host';
  if (a.t === 'force') {
    if (!byHost) return fail('공용 화면에서만 할 수 있습니다');
    if (st.phase === 'gap') { openRound(st, ctx.now); return ok(); }
    if (st.phase === 'show') { if (st.round >= st.cfg.rounds && st.po) openPlayoff(st, ctx.now); else openRound(st, ctx.now); return ok(); }
    if (st.phase === 'pick') { closeRound(st, ctx.now); return ok('이 판을 공개했습니다'); }
    if (st.phase === 'playoff') { closePlayoff(st, ctx.now); return ok('다시 고르기를 공개했습니다'); }
    if (st.phase === 'pshow') { finish(st, 'done'); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (a.t === 'away') {
    if (!byHost) return fail('공용 화면에서만 할 수 있습니다');
    if (!st.pids.includes(a.pid)) return fail('이 게임의 참가자가 아닙니다');
    if (a.on) st.away[a.pid] = true; else delete st.away[a.pid];
    return ok();
  }
  if (a.t === 'quit') {
    // 공용 화면의 "참가자 빼기"만. 닫히지 않은 판에 낸 숫자는 빼고 다시 센다. 닫힌 판은 그대로 둔다(소급하지 않는다. 지시서).
    if (!byHost) return fail('공용 화면에서만 뺄 수 있습니다');
    const who = a.pid;
    if (!st.pids.includes(who)) return fail('이 게임의 참가자가 아닙니다');
    if (st.phase === 'over') return fail('게임이 끝났습니다');
    if (st.quit[who]) return fail('이미 빠진 사람입니다');
    st.quit[who] = true;
    delete st.picks[who];
    delete st.away[who];
    checkFew(st);
    checkEarly(st, ctx.now);
    autoSettle(st);
    return ok('이 게임에서 뺐습니다');
  }
  if (a.t !== 'pick') return fail('알 수 없는 입력입니다');
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.quit[pid]) return fail('이 게임에서 빠졌습니다');
  if (st.phase !== 'pick' && st.phase !== 'playoff') return fail('지금은 숫자를 낼 수 없습니다');
  if (a.r !== st.round || !!a.po !== (st.phase === 'playoff')) return fail('지난 판에 낸 숫자입니다');
  if (ctx.now >= st.until) return fail('시간이 끝났습니다');
  if (pid in st.picks) return fail('이번에는 이미 냈습니다');
  let hi = st.N;
  if (st.phase === 'playoff') {
    if (!playoffWaiting(st).includes(pid)) return fail('다시 고르는 사람이 아닙니다');
    hi = st.po.his[st.po.groups.findIndex((g) => g.includes(pid))];
  }
  if (!Number.isInteger(a.x) || a.x < 1 || a.x > hi) return fail(`1부터 ${hi}까지의 정수를 내 주세요`);
  st.picks[pid] = a.x;
  delete st.away[pid];
  checkEarly(st, ctx.now);
  return ok('확정했습니다');
}

export const gbBreak = (st) => st.phase === 'show' && st.round < st.cfg.rounds;

export function timers(st) {
  if (st.phase === 'gap') return [{ id: 'go', at: st.until }];
  if (st.phase === 'pick') return [{ id: 'p' + st.round, at: st.until }];
  if (st.phase === 'show') return [{ id: 's' + st.round, at: st.until }];
  if (st.phase === 'playoff') return [{ id: 'po', at: st.until }];
  if (st.phase === 'pshow') return [{ id: 'ps', at: st.until }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'gap' && id === 'go') openRound(st, ctx.now);
  else if (st.phase === 'pick' && id === 'p' + st.round) closeRound(st, ctx.now);
  else if (st.phase === 'show' && id === 's' + st.round) { if (st.round >= st.cfg.rounds && st.po) openPlayoff(st, ctx.now); else openRound(st, ctx.now); }
  else if (st.phase === 'playoff' && id === 'po') closePlayoff(st, ctx.now);
  else if (st.phase === 'pshow' && id === 'ps') finish(st, 'done');
}

export function shiftTime(st, ms) {
  if (st.until) st.until += ms;
  if (st.openAt) st.openAt += ms;
}

/** 최종 순서: 총점(많은 쪽) → 혼자 횟수(많은 쪽) → 다시 고르기 점수(많은 쪽, 안 한 사람은 0) → 저장한 추첨 순서. lot: 추첨으로만 갈렸는지. */
export function standings(st) {
  const po = (id) => (st.po && id in st.po.pts ? st.po.pts[id] : 0);
  const rows = activeIds(st).map((id) => ({ id, score: st.score[id], solo: st.solo[id], po: st.po && id in st.po.pts ? st.po.pts[id] : null, lotAt: st.lots.indexOf(id) }));
  const tied = (a, b) => a.score === b.score && a.solo === b.solo && po(a.id) === po(b.id);
  rows.sort((a, b) => b.score - a.score || b.solo - a.solo || po(b.id) - po(a.id) || a.lotAt - b.lotAt);
  return rows.map((r, i) => ({ ...r, rank: i + 1, lot: (i > 0 && tied(rows[i - 1], r)) || (i < rows.length - 1 && tied(rows[i + 1], r)) }));
}

/** 닫힌 판 h에서 이 사람이 낸 숫자(안 냈으면 null, 이미 빠졌으면 undefined). */
export function pickOf(st, h, pid) {
  const x = h.xs[st.pids.indexOf(pid)];
  return x === OUT || x === undefined ? undefined : x;
}

/** 공개한 판을 화면용으로: 숫자마다 몇 명이 냈는지만(누가 냈는지 없이). */
function revealOf(st, h) {
  return { round: h.round, n: h.n, counts: countsOf(h.xs, st.N), miss: h.xs.filter((x) => x === null).length };
}

export function publicView(st) {
  const over = st.phase === 'over';
  const last = st.hist.length ? st.hist[st.hist.length - 1] : null;
  const at = (id) => st.pids.indexOf(id);
  const ranked = !(st.end === 'none' || (!anyPick(st) && st.end !== 'one'));   // getResult가 순위를 내는 경기인지(같은 조건)
  // 열 판이 끝나면(다시 고르기를 알리는 공개 화면부터) 모두의 총점을 공개한다. 그 전에는 넣지 않는다(점수가 오른 만큼으로 낸 숫자가 드러난다. 지시서).
  const revealScores = over || (st.po && st.round >= st.cfg.rounds && st.phase !== 'pick');
  // 크기를 줄이려고 사람을 id(실제로는 28자) 대신 players 배열의 자리 번호로 가리킨다: scores는 players 순서, po.groups·final.table은 자리 번호.
  // 다시 고르기를 닫은 뒤에만 각자 낸 숫자(xs)와 점수(pts)를 묶음·사람 순서대로 넣는다(이때는 숨길 것이 없다).
  const po = st.po && (st.phase === 'show' || st.phase === 'playoff' || st.phase === 'pshow' || over) ? {
    groups: st.po.groups.map((g) => g.map(at)), his: st.po.his,
    xs: st.phase === 'playoff' || st.phase === 'show' ? null : st.po.groups.map((g) => g.map((id) => (id in st.po.xs ? st.po.xs[id] : null))),
    pts: st.phase === 'playoff' || st.phase === 'show' ? null : st.po.groups.map((g) => g.map((id) => (id in st.po.pts ? st.po.pts[id] : null))),
  } : null;
  return {
    phase: st.phase, round: st.round, rounds: st.cfg.rounds, N: st.N,
    deadline: st.phase === 'pick' || st.phase === 'playoff' ? st.until : null,
    until: st.phase === 'pick' || st.phase === 'playoff' ? null : st.until,
    countMs: st.cfg.countMs,
    players: st.pids.map((id) => ({
      id, name: st.names[id], away: !!st.away[id] && !st.quit[id], quit: !!st.quit[id],
      done: (st.phase === 'pick' || st.phase === 'playoff') && id in st.picks,
    })),
    last: last && revealOf(st, last),
    // 이미 모두에게 공개한 판의 익명 숫자별 인원만. 진행 중인 판과 사람별 기록은 넣지 않는다.
    ...(!over && st.hist.length ? { pastCounts: st.hist.map(h => countsOf(h.xs, st.N)) } : {}),
    scores: revealScores ? st.pids.map((id) => [st.score[id], st.solo[id]]) : null,   // [총점, 혼자 횟수], players 순서
    po,
    end: st.end,
    final: over ? {
      counts: st.hist.map((h) => countsOf(h.xs, st.N)),              // 판마다 숫자별 인원(혼자였던 칸을 칠하는 데 쓴다. 빠진 사람이 낸 숫자도 그 판에서는 셌다)
      // 순위를 내지 않는 경기(getResult와 같은 조건: 모두 빠짐, 또는 아무도 한 번도 안 냄)는 표에도 순위를 null로(화면은 '–').
      // 평균의 3분의 2 검수(G-1213-215619 D)에서 나온 "결과 목록엔 순위가 없는데 표에만 순위"를 이 게임에서도 막는다.
      table: standings(st).map((r) => ({ i: at(r.id), rank: ranked ? r.rank : null, score: r.score, solo: r.solo, po: r.po, lot: ranked && r.lot, xs: st.hist.map((h) => pickOf(st, h, r.id) ?? null) })),
    } : null,
  };
}

export function playerView(st, pid) {
  const gi = st.po ? st.po.groups.findIndex((g) => g.includes(pid)) : -1;
  return {
    mine: (st.phase === 'pick' || st.phase === 'playoff') && pid in st.picks ? st.picks[pid] : null,
    quit: !!st.quit[pid],
    hist: st.hist.filter((h) => pickOf(st, h, pid) !== undefined).map((h) => {
      const x = pickOf(st, h, pid);
      return { round: h.round, x, pts: pointsFor(st.N, x, countsOf(h.xs, st.N)) };
    }),
    total: st.score[pid] || 0, solo: st.solo[pid] || 0,
    po: gi >= 0 ? { gi, hi: st.po.his[gi], need: st.phase === 'playoff' && playoffWaiting(st).includes(pid) } : null,
  };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const quitRows = st.pids.filter((id) => st.quit[id]).map((id) => ({ ids: [id], name: st.names[id], label: '중간에 빠짐' }));
  if (st.end === 'none' || (!anyPick(st) && st.end !== 'one')) {
    return {
      rankings: [], unranked: [...activeIds(st).map((id) => ({ ids: [id], name: st.names[id], label: '숫자를 내지 않음' })), ...quitRows],
      eliminated: [], rewards: [], note: st.end === 'none' ? '모두 빠져 순위를 정하지 않았습니다.' : '아무도 숫자를 내지 않아 순위를 정하지 않았습니다.',
    };
  }
  const table = standings(st);
  const lot = table.some((r) => r.lot);
  const one = st.end === 'one' ? `한 사람만 남아 ${st.hist.length}판에서 끝났습니다. ` : '';
  return {
    rankings: table.map((r) => ({ ids: [r.id], name: st.names[r.id], rank: r.rank, label: `${r.score}점 · 혼자 ${r.solo}번${r.po !== null ? ` · 다시 고르기 ${r.po}점` : ''}${r.lot ? ' · 추첨' : ''}` })),
    unranked: quitRows, eliminated: [], rewards: [],
    note: `${one}총점이 많은 순서입니다. 같으면 혼자였던 횟수, 그래도 같으면 그 사람들끼리 다시 고른 결과로 정했습니다.${lot ? ' 그래도 같은 사람은 추첨으로 정했습니다.' : ''}`,
  };
}
