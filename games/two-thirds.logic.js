// 평균의 3분의 2 (새 게임, 12월 13일. 8명 이상이 함께 하는 메인 매치용) 규칙.
// 판마다 모두 0~100의 정수 하나를 몰래 낸다. 목표 = 낸 숫자들 평균의 3분의 2. 목표와 내 숫자의 차이를 여덟 판 동안 더해, 합이 작은 사람이 앞선다.
//
// 근거와 세부안: docs/ai/gpt/G-1213-204014-평균의-3분의-2-지시서.md (ChatGPT 지시서, "자료 판정: 충분").
//   - 지시서를 그대로 따른 것: 차이 합, 안 내면 차이 101, 공개는 익명 점 분포, 개인 누적은 본인 폰에만, 순위표는 끝에만,
//     동점은 가장 크게 빗나간 판 → 더 자주 낸 사람 → 시작할 때 숨겨 둔 추첨 순서(다시 겨루는 판은 없다), 2명 이하가 남으면 끝,
//     차이를 공통 단위(아래 UNIT)의 정수로 더하기(제출 인원이 판마다 달라도 승패가 뒤집히지 않게. 지시서 2절의 높음 위험).
//   - 지시서와 다르게 넣은 것(QUESTIONS.md 50에 적고 여쭘): 모두 확정하면 80초를 기다리지 않고 바로 공개한다(minPickMs 기본 0).
//     저녁 전체를 1시간~1시간 30분에 맞추려는 것이다(12/13 YS). 지시서대로 하려면 config.js에서 minPickMs: 80000.
//
// 자리 비움(폰 연결이 20초 넘게 끊김)은 화면에 표시만 한다. 그 사람이 아직 안 냈으면 마감까지 기다린다(지시서 5절).
//   안 내면 차이 101이라 벌이 크므로, 화면이 잠깐 꺼진 사람이 돌아와 낼 기회를 지키려는 것이다. 판마다 마감(150초)이 있어 오래 멈추지는 않는다.
//   정말 떠난 사람은 공용 화면의 "참가자 빼기"로 뺀다(빠진 사람은 순위에서 빠지고, 남은 사람은 그 사람을 기다리지 않는다).

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'two-thirds', name: '평균의 3분의 2', kind: 'main', source: '새 게임',
  minPlayers: 8, maxPlayers: 20, parity: 'any', needsOrder: true,
  away: true,                 // 폰 연결이 오래 끊긴 참가자를 공용 화면이 알려 준다(입력 'away'). 이 게임은 표시만 하고 마감까지 기다린다
  drop: true,                 // 공용 화면의 "참가자 빼기"(입력 'quit'에 pid). 빠진 사람은 더 기다리지 않고 순위에서 뺀다
  // 공용 화면에서 읽어 주고 폰의 게임 설명에도 보이는 안내.
  summary: '내 숫자가 이번 판의 기준점에 가까울수록 벌점이 적어요. 여덟 판의 벌점을 모두 더해 가장 적은 사람이 이겨요.',
  rules: [
    '매 판 2분 30초 동안 대화하며 0부터 100까지 정수 하나를 몰래 내세요. 확정하면 바꿀 수 없어요.',
    '마감 30초 전에 공용 화면과 아직 안 낸 사람의 폰에 알려요. 안 내면 평균에서 빠지고 벌점 101점을 받아요.',
    '내 숫자까지 모두 더해 낸 사람 수로 나누면 평균이 나와요. 그 평균의 3분의 2가 이번 판의 기준점이에요.',
    '기준점과 내 숫자가 얼마나 떨어져 있는지가 이번 판의 벌점이에요. 내 벌점은 내 폰에서 보고, 순위는 마지막에 함께 봐요.',
  ],
  // 자세한 규칙은 폰에서 펼쳐 볼 때만 보인다.
  detail: [
    '첫 판 전에는 혼자 전략을 짜거나 다른 사람과 이야기해도 됩니다. 함께 작전을 짜거나 서로 떠보는 것도 자유입니다.',
    '매 판 2분 30초 동안 대화하면서 언제든 숫자를 낼 수 있습니다. 마감 30초 전에 공용 화면에서 한 번 안내하고 아직 내지 않은 사람의 폰에 알림이 뜹니다.',
    '폰에 0부터 100까지 정수 하나를 입력하고 “이 숫자로 확정”을 누르세요. 모두 확정하면 시간이 남아도 바로 결과가 나옵니다.',
    '이번 판에 낸 숫자를 모두 더하고 낸 사람 수로 나누면 평균입니다. 평균을 3으로 나눈 뒤 2를 곱하면 기준점이 됩니다.',
    '연합을 꾸려도 벌점은 각자 받습니다. 8명 모두 낼 때 3명만 계획보다 20씩 높여 내면 평균은 7.5, 기준점은 5 올라갑니다.',
    '기준점이 40일 때 40을 내면 벌점은 0점, 35나 45를 내면 똑같이 5점입니다. 숫자를 안 내면 평균 계산에서 빠지지만 벌점은 101점입니다.',
    '판마다 숫자를 점으로 보여 줍니다. 누가 어떤 숫자를 냈는지는 숨기고 내 벌점은 내 폰에만 표시합니다. 게임이 끝나면 각자 낸 숫자와 순위를 공개합니다.',
    '벌점은 소수 둘째 자리까지 보이지만 순위는 반올림하기 전의 합계로 정합니다.',
    '합계가 같으면 한 판에 받은 가장 큰 벌점이 더 적은 사람이 앞섭니다. 그마저 같으면 더 많은 판에 숫자를 낸 사람이 앞서고, 그래도 같으면 추첨합니다.',
    '폰 연결이 끊겨도 확정한 숫자는 남습니다. 게임에서 빠진 사람은 순위에서 제외됩니다.',
  ],
};

// rounds: 판 수(12월 22일 YS 결정: 8판). pickMs: 대화하며 숫자를 내는 시간(150초). showMs: 공개를 보여 주는 시간(20초, 마지막 countMs 동안 3, 2, 1).
// countMs: 판을 열기 전 카운트다운(첫 판 앞에도 한다). minPickMs: 모두 확정해도 이 시간이 지나야 공개(지시서는 80초, 기본 0 = 바로 공개).
export const DEFAULT_ROUNDS = 8;
export const roundCountText = (rounds = DEFAULT_ROUNDS) => rounds === 8 ? "여덟" : rounds === 10 ? "열" : String(rounds);
const DEFAULTS = { rounds: DEFAULT_ROUNDS, pickMs: 150000, showMs: 20000, countMs: 3000, minPickMs: 0 };

/** 1~20의 최소공배수. 차이를 이 값의 3배(UNIT)를 1로 보는 정수로 바꿔 더한다. 20명까지는 L/n이 언제나 정수다. */
export const L = 232792560;
/** 차이 1 = UNIT. 차이 d = |x − 2S/(3n)|를 d × UNIT = |3nx − 2S| × (L/n)로 바꾸면 n이 판마다 달라도 모두 같은 단위의 정수다. */
export const UNIT = 3 * L;
/** 안 냈을 때의 차이(지시서 2절). 0~100 안에서 가장 크게 빗나가도 차이는 100을 넘지 않으므로, 안 내는 것보다 아무 숫자라도 내는 편이 낫다. */
export const MISS = 101;
export const MAX_PICK = 100;
/** hist의 xs에서 "이 판에는 이미 빠져 있어 채점하지 않음". */
export const OUT = -1;

const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

/**
 * 낸 숫자 x의 차이를 UNIT 단위 정수로. n: 그 판에 낸 사람 수, sum: 낸 숫자의 합.
 * |x − 2·sum/(3n)| × 3L = |3n·x − 2·sum| × (L/n). n ≤ 20이면 L/n이 정수라 나눗셈 오차가 없다.
 * 10판의 합은 최대 1010 × UNIT(약 7.1×10^11)이라 자바스크립트가 정확히 다루는 정수(약 9×10^15) 안이다. 비트 연산은 쓰지 않는다(32비트로 잘린다).
 */
export function scaledDist(x, n, sum) {
  return Math.abs(3 * n * x - 2 * sum) * (L / n);
}

/** UNIT 단위 정수를 화면용 소수로. 비교에는 쓰지 않는다(순위는 정수 그대로 비교한다). */
export const shown = (scaled, digits = 2) => (scaled / UNIT).toFixed(digits);

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const pids = players.map((p) => p.id);
  const st = {
    cfg: {
      rounds: Math.max(1, Math.floor(cfg.rounds)), pickMs: cfg.pickMs, showMs: cfg.showMs,
      countMs: Math.min(cfg.countMs, cfg.showMs), minPickMs: Math.max(0, Math.min(cfg.minPickMs || 0, cfg.pickMs)),
    },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    round: 0,                     // 지금(또는 방금) 판 번호. 첫 판 앞의 카운트다운 동안은 0
    phase: 'gap',                 // gap(첫 판 앞 카운트다운) → pick(내는 중) → show(공개) → pick → … → over
    until: now + Math.min(cfg.countMs, cfg.showMs),
    openAt: null,                 // 이번 판을 연 시각(모두 확정했을 때 minPickMs를 재는 기준)
    picks: {},                    // 이번 판에 확정한 숫자. 판정하는 공용 화면의 상태에만 있고, 공개 전에는 누구의 화면 정보에도 넣지 않는다
    dist: Object.fromEntries(pids.map((id) => [id, 0])),    // 차이 합(UNIT 단위 정수)
    worst: Object.fromEntries(pids.map((id) => [id, 0])),   // 가장 크게 빗나간 한 판의 차이(UNIT 단위). 동점 가르기 1
    subs: Object.fromEntries(pids.map((id) => [id, 0])),    // 낸 판 수. 동점 가르기 2(많은 쪽이 앞)
    hist: [],                     // 닫힌 판: { round, n, sum, miss, xs }. xs는 pids 순서의 목록: 낸 숫자, null(안 냄), OUT(이미 빠져서 채점하지 않음).
                                  // 사람 id(28자)를 판마다 되풀이하지 않으려고 목록으로 둔다(상태는 공용 화면이 서버에 계속 저장한다).
    away: {},                     // 자리 비움(공용 화면이 알려 준다). 표시만 한다
    quit: {},                     // 공용 화면에서 뺀 사람. 이 게임이 끝날 때까지 되돌릴 수 없다
    end: null,                    // 끝난 까닭: 'done'(판을 다 함), 'few'(남은 사람이 2명 이하)
    lots: [],                     // 마지막 동점 가르기용 추첨 순서. 시작할 때 한 번 정해 상태에 숨겨 둔다(복구해도 같다)
    rng: seed >>> 0,
  };
  st.lots = rngOf(st).shuffle(pids);
  return st;
}

/** 아직 이 게임에 있는 사람(빠지지 않은 사람). 자리 비움인 사람도 들어간다. */
export const activeIds = (st) => st.pids.filter((id) => !st.quit[id]);

/** 다음 판을 연다. */
function openRound(st, now) {
  st.round++;
  st.phase = 'pick';
  st.picks = {};
  st.openAt = now;
  st.until = now + st.cfg.pickMs;
}

/**
 * 이번 판을 닫고 채점한다. 빠지지 않은 사람 모두가 대상이다(자리 비움인 사람도 안 냈으면 101).
 * 낸 사람이 아무도 없으면 목표가 없고 모두 101이다(지시서 2절: 판을 소비한다. 다시 하지 않는다).
 */
function closeRound(st, now) {
  const active = activeIds(st);
  const ids = active.filter((id) => id in st.picks);
  const n = ids.length;
  const sum = ids.reduce((acc, id) => acc + st.picks[id], 0);
  for (const id of active) {
    const has = id in st.picks;
    const v = has ? scaledDist(st.picks[id], n, sum) : MISS * UNIT;
    st.dist[id] += v;
    if (v > st.worst[id]) st.worst[id] = v;
    if (has) st.subs[id]++;
  }
  const xs = st.pids.map((id) => (st.quit[id] ? OUT : id in st.picks ? st.picks[id] : null));
  st.hist.push({ round: st.round, n, sum, miss: active.length - n, xs });
  st.picks = {};
  if (st.round >= st.cfg.rounds) { finish(st, 'done'); return; }
  st.phase = 'show';
  st.until = now + st.cfg.showMs;
}

function finish(st, why) {
  st.phase = 'over';
  st.end = why;
  st.until = null;
  st.picks = {};                  // 닫히지 않은 판의 숫자는 버린다(지시서 5절: 미결 판 폐기)
}

/**
 * 이번 판을 일찍 닫을 수 있는지 본다: 빠지지 않은 사람이 모두 확정했으면 공개한다(minPickMs가 있으면 그때까지 기다린다).
 * 자리 비움인 사람이 아직 안 냈으면 마감까지 기다린다(맨 위 설명).
 */
function checkEarly(st, now) {
  if (st.phase !== 'pick') return;
  const active = activeIds(st);
  if (!active.length || !active.every((id) => id in st.picks)) return;
  const at = Math.max(now, st.openAt + st.cfg.minPickMs);
  if (at <= now) closeRound(st, now);
  else st.until = Math.min(st.until, at);                // 모두 냈다: 대화 시간의 하한까지만 기다렸다가 타이머로 공개한다
}

/** 남은 사람이 2명 이하가 되면 끝낸다(지시서 2절). 닫히지 않은 판은 버리고, 닫힌 판까지의 기록으로 순위를 낸다. */
function checkFew(st) {
  if (st.phase !== 'over' && activeIds(st).length <= 2) finish(st, 'few');
}

export function applyAction(st, pid, a, ctx) {
  const byHost = pid === '@host';
  if (a.t === 'force') {
    // 공용 화면의 "대신 진행": 첫 판 앞이면 바로 열고, 내는 중이면 지금까지 낸 것으로 공개하고(안 낸 사람은 101), 공개 중이면 바로 다음 판.
    if (!byHost) return fail('공용 화면에서만 할 수 있습니다');
    if (st.phase === 'gap' || st.phase === 'show') { openRound(st, ctx.now); return ok(); }
    if (st.phase === 'pick') { closeRound(st, ctx.now); return ok('이 판을 공개했습니다'); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (a.t === 'away') {
    // 공용 화면이 알려 준다: 이 사람의 폰 연결이 끊긴 지 오래됐다(on) / 다시 붙었다. 이 게임은 표시만 하고 기다리는 것은 바꾸지 않는다.
    if (!byHost) return fail('공용 화면에서만 할 수 있습니다');
    if (!st.pids.includes(a.pid)) return fail('이 게임의 참가자가 아닙니다');
    if (a.on) st.away[a.pid] = true; else delete st.away[a.pid];
    return ok();
  }
  if (a.t === 'quit') {
    // 공용 화면의 "참가자 빼기"만 받는다(지시서 5절: 진행자가 확인한 탈주에만). 폰에는 그만두는 버튼이 없다.
    // 이번 판에 낸 숫자는 빼고(아직 닫히지 않았으므로), 닫힌 판의 기록은 그대로 둔다. 순위에서는 빠진다.
    if (!byHost) return fail('공용 화면에서만 뺄 수 있습니다');
    const who = a.pid;
    if (!st.pids.includes(who)) return fail('이 게임의 참가자가 아닙니다');
    if (st.phase === 'over') return fail('게임이 끝났습니다');
    if (st.quit[who]) return fail('이미 빠진 사람입니다');
    st.quit[who] = true;
    delete st.picks[who];
    delete st.away[who];
    checkFew(st);
    checkEarly(st, ctx.now);                              // 남은 사람이 모두 냈으면 바로 공개
    return ok('이 게임에서 뺐습니다');
  }
  if (a.t !== 'pick') return fail('알 수 없는 입력입니다');
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.quit[pid]) return fail('이 게임에서 빠졌습니다');
  if (st.phase !== 'pick') return fail('지금은 숫자를 낼 수 없습니다');
  if (a.r !== st.round) return fail('지난 판에 낸 숫자입니다');
  if (ctx.now >= st.until) return fail('시간이 끝났습니다');             // 마감과 같은 시각이면 마감이 먼저다(엔진이 타이머를 먼저 처리한다)
  if (pid in st.picks) return fail('이번 판에는 이미 냈습니다');
  if (!Number.isInteger(a.x) || a.x < 0 || a.x > MAX_PICK) return fail('0부터 100까지의 정수를 내 주세요');
  st.picks[pid] = a.x;
  delete st.away[pid];                                    // 냈다는 것은 돌아왔다는 뜻이다
  checkEarly(st, ctx.now);
  return ok("확정했습니다");
}

export const gbBreak = (st) => st.phase === 'show';

export function timers(st) {
  if (st.phase === 'gap') return [{ id: 'go', at: st.until }];
  if (st.phase === 'pick') return [{ id: 'p' + st.round, at: st.until }];
  if (st.phase === 'show') return [{ id: 's' + st.round, at: st.until }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'gap' && id === 'go') openRound(st, ctx.now);
  else if (st.phase === 'pick' && id === 'p' + st.round) closeRound(st, ctx.now);   // 마감: 지금까지 낸 것으로 공개한다
  else if (st.phase === 'show' && id === 's' + st.round) openRound(st, ctx.now);
}

export function shiftTime(st, ms) {
  if (st.until) st.until += ms;
  if (st.openAt) st.openAt += ms;
}

/**
 * 최종 순서. 차이 합(작은 쪽) → 가장 크게 빗나간 한 판(작은 쪽) → 낸 판 수(많은 쪽) → 시작할 때 숨겨 둔 추첨 순서.
 * 모두 UNIT 단위 정수로 비교한다(반올림 전 값). lot: 바로 앞 사람과 추첨 순서로만 갈렸는지.
 */
export function standings(st) {
  const rows = activeIds(st).map((id) => ({ id, dist: st.dist[id], worst: st.worst[id], subs: st.subs[id], lotAt: st.lots.indexOf(id) }));
  const tied = (a, b) => a.dist === b.dist && a.worst === b.worst && a.subs === b.subs;
  rows.sort((a, b) => a.dist - b.dist || a.worst - b.worst || b.subs - a.subs || a.lotAt - b.lotAt);
  return rows.map((r, i) => ({ ...r, rank: i + 1, lot: (i > 0 && tied(rows[i - 1], r)) || (i < rows.length - 1 && tied(rows[i + 1], r)) }));
}

/** 닫힌 판 h에서 이 사람이 낸 숫자. 안 냈으면 null, 이미 빠져 있었으면 undefined. */
export function pickOf(st, h, pid) {
  const x = h.xs[st.pids.indexOf(pid)];
  return x === OUT || x === undefined ? undefined : x;
}
/** 닫힌 판 h에서 이 사람의 차이(UNIT 단위 정수). 채점 대상이 아니었으면 null. 누적(dist)과 같은 식으로 다시 계산한다. */
export function distOf(st, h, pid) {
  const x = pickOf(st, h, pid);
  if (x === undefined) return null;
  return x === null ? MISS * UNIT : scaledDist(x, h.n, h.sum);
}

/** 공개된 판 하나를 화면용으로: 누가 냈는지 없이 숫자만 작은 순으로(이름 순서로 두면 누가 무엇을 냈는지 짐작할 수 있다). */
function revealOf(h) {
  return { round: h.round, n: h.n, sum: h.sum, miss: h.miss, dots: h.xs.filter((x) => x !== null && x !== OUT).sort((a, b) => a - b) };
}

/** 닫힌 판 h에서 목표에 가장 가까운 숫자들(작은 순). 거리는 채점과 같은 정수(scaledDist)로 비교해 소수 오차가 없다. 아무도 안 냈으면 빈 목록. */
function nearOf(h) {
  const xs = [...new Set(h.xs.filter((x) => x !== null && x !== OUT))];
  if (!xs.length) return [];
  const d = xs.map((x) => scaledDist(x, h.n, h.sum));
  const min = Math.min(...d);
  return xs.filter((x, i) => d[i] === min).sort((a, b) => a - b);
}

export function publicView(st) {
  const over = st.phase === 'over';
  const valid = st.hist.some((h) => h.n > 0);             // 한 번이라도 누가 냈는지(getResult의 anyPick과 같은 기준)
  const last = st.hist.length ? st.hist[st.hist.length - 1] : null;
  return {
    phase: st.phase, round: st.round, rounds: st.cfg.rounds,
    deadline: st.phase === 'pick' ? st.until : null,       // 연습 상대가 마감 전에 내도록 이 이름을 쓴다(core/practice-bot.js)
    until: st.phase === 'pick' ? null : st.until,
    countMs: st.cfg.countMs, pickMs: st.cfg.pickMs,
    // 사람마다 지금 상태만. 누적 차이는 넣지 않는다(지시서 3절: 판마다 바뀌는 누적으로 그 판의 숫자를 거꾸로 짐작할 수 있다).
    players: st.pids.map((id) => ({ id, name: st.names[id], done: st.phase === 'pick' && id in st.picks, away: !!st.away[id] && !st.quit[id], quit: !!st.quit[id] })),
    last: last && revealOf(last),                          // 방금(또는 지난) 공개한 판
    end: st.end,
    // 끝난 뒤에만: 판마다 낸 사람 수와 합(목표는 화면이 계산), 순위 순서로 사람마다 판별 숫자(xs, 안 냈으면 null)와 차이 합. 이때는 숨길 것이 없다.
    // 사람 id(실제로는 28자)를 판마다 되풀이하지 않도록 숫자는 순서만 맞춘 목록으로 보낸다(폰마다 한 번씩 내려받는다).
    // near: 그 판에서 목표에 가장 가까운 숫자(들). 판을 닫을 때 채점한 모두(뒤에 빠진 사람 포함)로 구한다(GPT 검수 G-1213-215619 E:
    //   예전에는 화면이 남은 사람 숫자만 보고 다시 구해서, 가장 가까웠던 사람이 뒤에 빠지면 다른 칸이 칠해졌다). 그 사람들이 모두 빠졌으면 칠할 칸이 없다.
    // rank: 아무도 한 번도 내지 않은 경기(첫 판 전 둘 이하로 끝난 경우 포함)는 getResult처럼 순위를 내지 않으므로 null(같은 검수 D. 화면은 '–').
    final: over ? {
      rounds: st.hist.map((h) => ({ round: h.round, n: h.n, sum: h.sum, near: nearOf(h) })),
      table: standings(st).map((r) => ({ id: r.id, rank: valid ? r.rank : null, dist: r.dist, lot: valid && r.lot, xs: st.hist.map((h) => pickOf(st, h, r.id) ?? null) })),
    } : null,
  };
}

export function playerView(st, pid) {
  // 내 것만: 이번 판에 확정한 숫자(폰을 새로고침해도 다시 보이게), 판마다 내 숫자와 차이, 내 차이 합.
  return {
    mine: st.phase === 'pick' && pid in st.picks ? st.picks[pid] : null,
    quit: !!st.quit[pid],
    hist: st.hist.filter((h) => pickOf(st, h, pid) !== undefined).map((h) => ({ round: h.round, x: pickOf(st, h, pid), d: distOf(st, h, pid) })),
    total: st.dist[pid] || 0,
  };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const anyPick = st.hist.some((h) => h.n > 0);
  const quitRows = st.pids.filter((id) => st.quit[id]).map((id) => ({ ids: [id], name: st.names[id], label: '중간에 빠짐' }));
  if (!anyPick) {
    // 아무도 한 번도 내지 않았다: 순위를 내지 않고 진행자에게 돌려준다(지시서 5절).
    return {
      rankings: [], unranked: [...activeIds(st).map((id) => ({ ids: [id], name: st.names[id], label: '숫자를 내지 않음' })), ...quitRows],
      eliminated: [], rewards: [], note: '아무도 숫자를 내지 않아 순위를 정하지 않았습니다.',
    };
  }
  const table = standings(st);
  const lot = table.some((r) => r.lot);
  const few = st.end === 'few' ? `남은 사람이 둘 이하가 되어 ${st.hist.length}판까지의 기록으로 정했습니다. ` : '';
  return {
    rankings: table.map((r) => ({ ids: [r.id], name: st.names[r.id], rank: r.rank, label: `누적 벌점 ${shown(r.dist)}점${r.lot ? ' · 추첨' : ''}` })),
    unranked: quitRows,
    eliminated: [], rewards: [],
    note: `${few}누적 벌점이 적을수록 앞섭니다. 동점이면 한 판의 최대 벌점이 적은 사람, 숫자를 낸 판이 많은 사람 순입니다.${lot ? ' 그래도 같은 사람은 추첨으로 정했습니다.' : ''}`,
  };
}
