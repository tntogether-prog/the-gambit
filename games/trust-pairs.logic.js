// 협력과 배신 (새 게임, 12월 13일. 8명 이상이 함께 하는 메인 매치용, 짝 지어 하는 고전 "죄수의 딜레마"를 여럿이 돌아가며) 규칙.
// 판마다 정해진 짝과 이야기한 뒤 "협력" 또는 "배신"을 몰래 확정한다. 둘 다 협력 3점씩, 둘 다 배신 1점씩, 혼자 배신하면 나 5점·짝 0점.
// 열두 판 동안 짝이 바뀌며(같은 짝을 다시 만나지 않게 돌림), 모은 점수가 많은 순. 같으면 둘 다 협력한 판이 많은 순, 그래도 같으면 추첨.
//
// 근거와 세부안: docs/ai/gpt/G-1213-204442-협력-배신-지시서.md (ChatGPT 지시서, "자료 판정: 충분").
//   점수표 3·1·0·5는 Axelrod의 기본 점수표를 따른다(지시서의 출처). 12판·쉼 2점·정보 범위·동점 처리는 지시서의 앱 제안이다.
//   - 지시서를 그대로 따른 것: 시작할 때 순서를 섞고 홀수면 빈자리를 끝에 더해 원형으로 돌리는 대진(첫 자리 고정, 나머지를 한 칸씩 오른쪽으로),
//     M−1판 뒤에는 같은 순서로 다시, 12판, 미입력 0점·제출한 짝은 선택과 관계없이 2점·둘 다 안 내면 0점씩, 쉼 2점(둘 다 협력 횟수에는 안 셈),
//     아무도 안 낸 판은 쉼도 0점, 처음부터 끝까지 아무도 안 내면 순위 없음, 마감 전에 빠지면 그 짝만 취소하고 남은 사람은 쉼(둘의 선택은 공개하지 않음),
//     마감 뒤에 빠지면 소급하지 않음, 빠진 사람이 생긴 뒤로는 "쉼이 가장 적은 사람 중 추첨으로 쉼 + 지금까지 만난 횟수 합이 가장 작은 짝짓기",
//     2명까지 진행·1명이면 그 사람이 1등·0명이면 중지, 총점 → 둘 다 협력 횟수 → 저장한 추첨(연장전 없음),
//     새 짝에게만 상대의 가장 최근 대결 선택 한 번을 보여 줌(안 냈거나 취소된 판은 기록을 바꾸지 않음), 마감 뒤 공용 화면에는 전체 협력·배신 수와 둘 다 협력한 짝 수만.
//   - 지시서와 다르게 넣은 것(QUESTIONS.md 52-가): 모두 확정하면 60초를 기다리지 않고 바로 공개한다(minPickMs 기본 0). 앞의 두 게임과 같은 까닭(QUESTIONS 50-가).
//
// 갬빗(하루 화폐, core/gambit.js. YS 12-14 18:11 "협력과 배신 짝 최근 협력 보기 가능", ChatGPT G-1214-131232·G-1214-182108 ③):
//   메인 매치로 할 때, 판마다 내기 전에 갬빗 1개로 "이번 짝이 최근 세 번의 대결(낸 판만) 가운데 두 번 이상 협력했는가"를 예/아니오로 본다.
//   한 게임에 한 번(엔진이 막는다). 짝의 낸 기록이 아직 세 번이 안 되면 팔지 않는다(갬빗이 빠지지 않는다). 답은 내 폰에만 나온다.
//   공개(show)와 첫 판 앞(gap)은 "판 사이"라 갬빗을 주고받을 수 있다(gbBreak).

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'trust-pairs', name: '협력과 배신', kind: 'main', source: '새 게임',
  minPlayers: 8, maxPlayers: 20, parity: 'any', needsOrder: true,
  away: true,                 // 자리 비움은 표시만 하고 마감까지 기다린다(앞의 두 게임과 같음)
  drop: true,                 // 공용 화면의 "참가자 빼기"만 받는다
  summary: '열두 판 동안 짝과 약속하고, 협력이나 배신을 몰래 골라 점수를 가장 많이 모으세요.',
  // 메인 매치로 할 때 갬빗을 쓰는 곳(규칙 안내 끝에 붙는 한 줄). {n}은 값(config.js gambit.items)
  gbText: '내기 전에 갬빗 {n}개로, 이번 짝이 최근 세 번의 대결 가운데 두 번 이상 협력했는지 볼 수 있습니다(한 게임에 한 번).',
  rules: [
    '판마다 정해진 짝과 이야기한 뒤 협력이나 배신을 몰래 확정하세요. 안 내면 0점입니다.',
    '둘 다 협력하면 3점씩, 둘 다 배신하면 1점씩, 혼자 배신하면 나는 5점이고 짝은 0점입니다.',
  ],
  detail: [
    '판마다 공용 화면과 폰에 내 짝이 나옵니다. 같은 기호를 찾아 짝과 이야기한 뒤, 폰에서 협력이나 배신을 몰래 고르고 확정하세요. 확정하면 바꿀 수 없습니다.',
    '둘 다 협력하면 3점씩, 둘 다 배신하면 1점씩, 한 사람만 배신하면 배신한 사람이 5점, 협력한 사람은 0점입니다.',
    '안 내면 0점이고, 그때 낸 짝은 무엇을 냈든 2점입니다. 둘 다 안 내면 둘 다 0점입니다.',
    '사람 수가 홀수면 판마다 한 명이 쉬고 2점을 받습니다. 아무도 내지 않은 판은 쉰 사람도 0점입니다.',
    '한 판은 90초입니다. 모두 확정하면 바로 공개합니다. 공개 때 공용 화면에는 전체에서 협력·배신이 몇 번 나왔는지만 나오고, 내 짝과의 결과와 내 점수는 내 폰에만 나옵니다.',
    '새 짝을 만나면 그 사람이 바로 전 대결에서 무엇을 냈는지 내 폰에 나옵니다(안 낸 판은 빼고).',
    '열두 판 동안 같은 짝은 될 수 있는 한 다시 만나지 않습니다. 끝나면 모두의 점수와 선택을 공개합니다.',
    '총점이 많은 순서입니다. 같으면 둘 다 협력한 판이 많은 사람이 앞서고, 그래도 같으면 추첨입니다. 중간에 빠진 사람은 순위에서 빠집니다.',
  ],
};

// rounds: 판 수(지시서: 12판). pickMs: 짝을 찾아 이야기하고 확정하는 시간(90초). showMs: 공개를 보여 주는 시간(20초, 마지막 countMs 동안 3, 2, 1).
// minPickMs: 모두 확정해도 이 시간이 지나야 공개(지시서는 60초, 기본 0 = 바로 공개. QUESTIONS 52-가). rest: 쉴 때와 짝이 안 냈을 때 받는 점수(지시서: 2).
const DEFAULTS = { rounds: 12, pickMs: 90000, showMs: 20000, countMs: 3000, minPickMs: 0, rest: 2 };

/** 점수표: [내 선택][짝 선택] → 내 점수. C = 협력, D = 배신. */
export const PAY = { C: { C: 3, D: 0 }, D: { C: 5, D: 1 } };

/**
 * 판마다 사람별 기록 글자(hist의 ch 문자열, pids 순서 한 글자씩):
 * C 협력, D 배신, . 안 냄, R 쉼(홀수라 쉼, 또는 짝이 마감 전에 빠져 쉼), X 이미 빠진 사람.
 */
export const CH = { coop: 'C', betray: 'D', miss: '.', rest: 'R', out: 'X' };

const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const pids = players.map((p) => p.id);
  const st = {
    cfg: {
      rounds: Math.max(1, Math.floor(cfg.rounds)), pickMs: cfg.pickMs, showMs: cfg.showMs, countMs: Math.min(cfg.countMs, cfg.showMs),
      minPickMs: Math.max(0, Math.min(cfg.minPickMs || 0, cfg.pickMs)), rest: cfg.rest,
    },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    order: [],                      // 섞은 자리 순서: pids의 자리 번호(0부터), 홀수면 끝에 −1(빈자리). 자리 번호 = 이 배열에서의 위치 + 1
    round: 0,
    phase: 'gap',                   // gap → pick → show → pick → … → over (마지막 판은 공개 화면 없이 곧바로 결과)
    until: now + Math.min(cfg.countMs, cfg.showMs),
    openAt: null,
    pairs: [],                      // 이번 판 짝: [[a, b]] (pids 자리 번호)
    pno: [],                        // 짝마다의 번호(공용 화면과 폰에 같은 기호로). pairs와 같은 순서, 판이 열릴 때 1, 2, 3…으로 고정
    rest: [],                       // 이번 판에 쉬는 사람(pids 자리 번호). 짝이 마감 전에 빠진 사람도 여기로 옮긴다
    picks: {},                      // 이번 판에 확정한 선택 {pid: 'C'|'D'}. 공개 전에는 누구의 화면 정보에도 넣지 않는다
    score: Object.fromEntries(pids.map((id) => [id, 0])),
    mutual: Object.fromEntries(pids.map((id) => [id, 0])),  // 둘 다 협력한 횟수(동점 가르기 1)
    hist: [],                       // 닫힌 판: { round, ch: 문자열(CH), mate: [짝의 자리 번호, 없으면 −1], pts: [점수] } 모두 pids 순서
    away: {}, quit: {},
    dyn: false,                     // 누가 빠진 뒤로는 원형 대진 대신 "만난 횟수가 가장 적은 짝짓기"로(지시서)
    end: null,                      // 'done'(다 함), 'one'(한 명만 남음), 'none'(모두 빠짐)
    lots: [],                       // 마지막 동점 가르기용 추첨 순서(시작할 때 한 번 섞어 둔다)
    rng: seed >>> 0,
  };
  const rng = rngOf(st);
  const seats = rng.shuffle(pids.map((_, i) => i));
  st.order = seats.length % 2 ? [...seats, -1] : seats;
  st.lots = rng.shuffle(pids);
  return st;
}

export const activeIds = (st) => st.pids.filter((id) => !st.quit[id]);

/**
 * 원형 대진의 r번째 판(0부터) 짝. 첫 자리는 고정하고 나머지를 r칸 오른쪽으로 돌린 뒤 양 끝부터 둘씩 묶는다.
 * 빈자리(−1)와 묶인 사람은 쉰다. M−1판이 지나면 처음과 같은 순서로 다시 돈다(지시서).
 */
export function circlePairs(order, r) {
  const M = order.length;
  const k = r % (M - 1);
  const rest = order.slice(1);
  const rot = [order[0], ...rest.slice(rest.length - k), ...rest.slice(0, rest.length - k)];
  const pairs = [], bye = [];
  for (let i = 0; i < M / 2; i++) {
    const a = rot[i], b = rot[M - 1 - i];
    if (a === -1) bye.push(b); else if (b === -1) bye.push(a); else pairs.push([a, b]);
  }
  return { pairs, rest: bye };
}

/** 지금까지 a와 b(pids 자리 번호)가 짝이었던 횟수. */
function metCount(st, a, b) {
  let n = 0;
  for (const h of st.hist) if (h.mate[a] === b) n++;
  return n;
}

/**
 * 누가 빠진 뒤의 짝짓기(지시서): 홀수면 지금까지 쉰 횟수가 가장 적은 사람 가운데 추첨으로 한 명 쉬고,
 * 나머지는 "지금까지 만난 횟수의 합"이 가장 작은 완전 짝짓기. 남은 사람 중 첫 사람과 그 짝을 고르고 나머지 집합을 메모하는 방식(최대 20명).
 * 같은 비용이면 저장한 자리 순서에서 먼저 나오는 짝을 고른다. 같은 짝을 다시 만나지 않는다는 보장은 없다.
 */
function dynamicPairs(st) {
  const live = st.order.filter((i) => i >= 0 && !st.quit[st.pids[i]]);
  let rest = [];
  if (live.length % 2) {
    const restCount = (i) => st.hist.filter((h) => h.ch[i] === CH.rest).length;
    const min = Math.min(...live.map(restCount));
    const cand = live.filter((i) => restCount(i) === min);
    rest = [cand[rngOf(st).int(cand.length)]];
  }
  const ps = live.filter((i) => !rest.includes(i));
  const n = ps.length;
  const cost = ps.map((a) => ps.map((b) => metCount(st, a, b)));
  const memo = new Map();
  // best(mask): mask에 남은 사람들을 짝지을 때의 {c: 최소 비용, j: 첫 사람의 짝}
  const best = (mask) => {
    if (mask === 0) return { c: 0, j: -1 };
    if (memo.has(mask)) return memo.get(mask);
    let i = 0;
    while (!(mask & (1 << i))) i++;
    let out = { c: Infinity, j: -1 };
    for (let j = i + 1; j < n; j++) {
      if (!(mask & (1 << j))) continue;
      const c = cost[i][j] + best(mask & ~(1 << i) & ~(1 << j)).c;
      if (c < out.c) out = { c, j };
    }
    memo.set(mask, out);
    return out;
  };
  const pairs = [];
  let mask = (1 << n) - 1;
  while (mask) {
    let i = 0;
    while (!(mask & (1 << i))) i++;
    const { j } = best(mask);
    pairs.push([ps[i], ps[j]]);
    mask &= ~(1 << i) & ~(1 << j);
  }
  return { pairs, rest };
}

function openRound(st, now) {
  st.round++;
  const { pairs, rest } = st.dyn ? dynamicPairs(st) : circlePairs(st.order, st.round - 1);
  st.pairs = pairs;
  // 짝 번호(화면의 색 기호)는 판이 열릴 때 1, 2, 3…으로 고정한다. 판 도중 누가 빠져 그 짝을 지워도 남은 짝의 번호는 그대로다
  // (배열 위치로 번호를 매기면 앞 짝이 지워질 때 뒤 짝의 기호가 한 칸씩 바뀌어 엉뚱한 사람을 찾아간다. GPT 검수 G-1213-231800 B).
  st.pno = pairs.map((_, k) => k + 1);
  st.rest = rest;
  st.phase = 'pick';
  st.picks = {};
  st.openAt = now;
  st.until = now + st.cfg.pickMs;
}

/** 이번 판에 선택을 내야 하는 사람: 짝이 있고 빠지지 않은 사람. */
function needIds(st) {
  return st.pairs.flat().map((i) => st.pids[i]).filter((id) => !st.quit[id]);
}

/** 판을 닫고 채점한다. 아무도 안 낸 판은 쉰 사람도 0점(지시서). */
function closeRound(st, now) {
  const n = st.pids.length;
  const ch = Array.from({ length: n }, (_, i) => (st.quit[st.pids[i]] ? CH.out : CH.miss));
  const mate = Array.from({ length: n }, () => -1);
  const pts = Array.from({ length: n }, () => 0);
  const anyone = Object.keys(st.picks).length > 0;
  for (const [a, b] of st.pairs) {
    const ca = st.picks[st.pids[a]], cb = st.picks[st.pids[b]];
    mate[a] = b; mate[b] = a;
    if (ca) ch[a] = ca;
    if (cb) ch[b] = cb;
    if (ca && cb) { pts[a] = PAY[ca][cb]; pts[b] = PAY[cb][ca]; }
    else if (ca) pts[a] = st.cfg.rest;                     // 짝만 안 냈으면 낸 사람은 선택과 관계없이 2점
    else if (cb) pts[b] = st.cfg.rest;
    if (ca === 'C' && cb === 'C') { st.mutual[st.pids[a]]++; st.mutual[st.pids[b]]++; }
  }
  for (const i of st.rest) {
    if (st.quit[st.pids[i]]) continue;
    ch[i] = CH.rest;
    pts[i] = anyone ? st.cfg.rest : 0;
  }
  pts.forEach((p, i) => { st.score[st.pids[i]] += p; });
  st.hist.push({ round: st.round, ch: ch.join(''), mate, pts });
  st.picks = {};
  if (st.round >= st.cfg.rounds) { finish(st, 'done'); return; }
  st.phase = 'show';
  st.until = now + st.cfg.showMs;
}

function finish(st, why) {
  st.phase = 'over';
  st.end = why;
  st.until = null;
  st.picks = {};
}

/**
 * 낼 사람이 모두 확정했으면 공개한다(minPickMs가 있으면 그때까지). 자리 비움인 사람이 아직 안 냈으면 마감까지 기다린다.
 * 판 도중 사람이 빠져 짝이 모두 취소되면(예: 8명 첫 판에 짝마다 한 명씩 빠짐) 낼 사람이 0명이다. 이때도 "모두 냈다"로 보고 바로 닫는다.
 * 아무도 안 낸 판이므로 남은 사람(쉼)은 모두 0점이다(closeRound의 규칙 그대로). 전에는 아무도 낼 수 없는데 90초 마감까지 기다렸다(GPT 검수 G-1213-231800 C).
 * 한 명만 남는 경우는 이보다 먼저 checkFew가 게임을 끝낸다(quit에서 checkFew → checkEarly 순서).
 */
function checkEarly(st, now) {
  if (st.phase !== 'pick') return;
  const need = needIds(st);
  if (!need.every((id) => id in st.picks)) return;
  const at = Math.max(now, st.openAt + st.cfg.minPickMs);
  if (at <= now) closeRound(st, now);
  else st.until = Math.min(st.until, at);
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
    if (st.phase === 'gap' || st.phase === 'show') { openRound(st, ctx.now); return ok(); }
    if (st.phase === 'pick') { closeRound(st, ctx.now); return ok('이 판을 공개했습니다'); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (a.t === 'away') {
    if (!byHost) return fail('공용 화면에서만 할 수 있습니다');
    if (!st.pids.includes(a.pid)) return fail('이 게임의 참가자가 아닙니다');
    if (a.on) st.away[a.pid] = true; else delete st.away[a.pid];
    return ok();
  }
  if (a.t === 'quit') {
    // 공용 화면의 "참가자 빼기"만. 내는 중이면 그 짝만 취소하고 남은 사람은 쉼(2점)으로 옮긴다. 둘의 선택은 공개하지 않는다(지시서).
    // 닫힌 판은 그대로 둔다(소급하지 않는다). 다음 판부터는 만난 횟수가 가장 적은 짝짓기로 바꾼다.
    if (!byHost) return fail('공용 화면에서만 뺄 수 있습니다');
    const who = a.pid;
    const wi = st.pids.indexOf(who);
    if (wi < 0) return fail('이 게임의 참가자가 아닙니다');
    if (st.phase === 'over') return fail('게임이 끝났습니다');
    if (st.quit[who]) return fail('이미 빠진 사람입니다');
    st.quit[who] = true;
    st.dyn = true;
    delete st.away[who];
    if (st.phase === 'pick') {
      const k = st.pairs.findIndex((p) => p.includes(wi));
      if (k >= 0) {
        const other = st.pairs[k][0] === wi ? st.pairs[k][1] : st.pairs[k][0];
        // 짝 번호가 없는 옛 상태(12.13-17 전에 열린 판을 새 코드가 이어받음)는 지우기 전에 지금 순서대로 1, 2, 3…을 한 번 매겨 둔다.
        // 지운 뒤에 위치로 다시 매기면 뒤 짝들의 기호가 한 칸씩 바뀐다(GPT 재검수 G-1214-001441 B2).
        if (!Array.isArray(st.pno) || st.pno.length !== st.pairs.length) st.pno = st.pairs.map((_, n) => n + 1);
        st.pairs.splice(k, 1);
        st.pno.splice(k, 1);                                 // 그 짝의 번호만 비운다(남은 짝의 기호는 그대로)
        delete st.picks[who];
        delete st.picks[st.pids[other]];
        st.rest.push(other);
      } else st.rest = st.rest.filter((i) => i !== wi);
    }
    checkFew(st);
    checkEarly(st, ctx.now);
    return ok('이 게임에서 뺐습니다');
  }
  if (a.t === 'gb') return usePeek(st, pid, a, ctx);
  if (a.t !== 'pick') return fail('알 수 없는 입력입니다');
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.quit[pid]) return fail('이 게임에서 빠졌습니다');
  if (st.phase !== 'pick') return fail('지금은 낼 수 없습니다');
  if (a.r !== st.round) return fail('지난 판에 낸 선택입니다');
  if (ctx.now >= st.until) return fail('시간이 끝났습니다');
  if (!needIds(st).includes(pid)) return fail('이번 판은 쉽니다');
  if (pid in st.picks) return fail('이번 판에는 이미 냈습니다');
  if (a.c !== 'C' && a.c !== 'D') return fail('협력이나 배신을 골라 주세요');
  st.picks[pid] = a.c;
  delete st.away[pid];
  checkEarly(st, ctx.now);
  return ok('확정했습니다');
}

/** 이 사람(자리 번호 i)이 실제로 낸 가장 최근 세 번의 선택(새것부터). 안 낸 판·쉰 판·취소된 판은 건너뛴다(lastChoice와 같은 기준). */
export function recentChoices(st, i, k = 3) {
  const out = [];
  for (let n = st.hist.length - 1; n >= 0 && out.length < k; n--) {
    const c = st.hist[n].ch[i];
    if (c === CH.coop || c === CH.betray) out.push(c);
  }
  return out;
}

/** 이번 판 내 짝의 자리 번호(없으면 −1). */
function mateOf(st, i) {
  const k = st.pairs.findIndex((p) => p.includes(i));
  return k < 0 ? -1 : st.pairs[k][0] === i ? st.pairs[k][1] : st.pairs[k][0];
}

/**
 * 갬빗으로 이번 짝의 최근 협력 보기. 엔진이 넘긴 ctx.gb.can이 true일 때만(메인 매치, 한 게임에 한 번, 개수 충분).
 * 내기 전(이번 판에 아직 안 냄)에만, 짝의 낸 기록이 세 번 이상일 때만. 답은 st.peek에 두고 내 폰에만 보인다.
 */
function usePeek(st, pid, a, ctx) {
  const gb = ctx && ctx.gb;
  if (!gb) return fail('이 게임에서는 갬빗을 쓸 수 없습니다');
  if (!gb.can) return fail(gb.why);
  if (!st.pids.includes(pid) || st.quit[pid]) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase !== 'pick' || a.r !== st.round) return fail('짝과 이야기하는 동안에만 볼 수 있습니다');
  if (ctx.now >= st.until) return fail('시간이 끝났습니다');
  if (pid in st.picks) return fail('이미 냈습니다. 내기 전에만 볼 수 있습니다');
  const i = st.pids.indexOf(pid);
  const m = mateOf(st, i);
  if (m < 0) return fail('이번 판은 쉽니다');
  const recent = recentChoices(st, m);
  if (recent.length < 3) return fail('짝이 낸 기록이 아직 세 번이 안 되어 볼 수 없습니다');
  const yes = recent.filter((c) => c === CH.coop).length >= 2;
  (st.peek || (st.peek = {}))[pid] = { r: st.round, mate: m, yes };
  return { ok: true, note: yes ? '짝이 최근 세 번 가운데 두 번 이상 협력했습니다' : '짝이 최근 세 번 가운데 협력은 한 번 이하입니다', gb: { spend: gb.price } };
}

/** 갬빗을 주고받을 수 있는 "판 사이": 공개를 보여 주는 동안과 첫 판 앞. 엔진(core/gambit.js gbWindow)이 묻는다. */
export const gbBreak = (st) => st.phase === 'show' || st.phase === 'gap';

export function timers(st) {
  if (st.phase === 'gap') return [{ id: 'go', at: st.until }];
  if (st.phase === 'pick') return [{ id: 'p' + st.round, at: st.until }];
  if (st.phase === 'show') return [{ id: 's' + st.round, at: st.until }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'gap' && id === 'go') openRound(st, ctx.now);
  else if (st.phase === 'pick' && id === 'p' + st.round) closeRound(st, ctx.now);
  else if (st.phase === 'show' && id === 's' + st.round) openRound(st, ctx.now);
}

export function shiftTime(st, ms) {
  if (st.until) st.until += ms;
  if (st.openAt) st.openAt += ms;
}

/** 최종 순서: 총점(많은 쪽) → 둘 다 협력 횟수(많은 쪽) → 저장한 추첨 순서. lot: 추첨으로만 갈렸는지. */
export function standings(st) {
  const rows = activeIds(st).map((id) => ({ id, score: st.score[id], mutual: st.mutual[id], lotAt: st.lots.indexOf(id) }));
  const tied = (a, b) => a.score === b.score && a.mutual === b.mutual;
  rows.sort((a, b) => b.score - a.score || b.mutual - a.mutual || a.lotAt - b.lotAt);
  return rows.map((r, i) => ({ ...r, rank: i + 1, lot: (i > 0 && tied(rows[i - 1], r)) || (i < rows.length - 1 && tied(rows[i + 1], r)) }));
}

/** 이 사람(pids 자리 번호 i)이 가장 최근에 실제로 낸 선택(협력·배신). 안 낸 판·쉰 판·취소된 판은 건너뛴다(지시서). 없으면 null. */
export function lastChoice(st, i) {
  for (let k = st.hist.length - 1; k >= 0; k--) {
    const c = st.hist[k].ch[i];
    if (c === CH.coop || c === CH.betray) return { round: st.hist[k].round, c };
  }
  return null;
}

const anyPick = (st) => st.hist.some((h) => /[CD]/.test(h.ch));

/** 공개한 판을 화면용으로: 전체 협력·배신 수와 둘 다 협력한 짝 수만(누가 무엇을 냈는지 없이. 지시서). */
function revealOf(st, h) {
  let C = 0, D = 0, both = 0, miss = 0;
  for (let i = 0; i < h.ch.length; i++) {
    const c = h.ch[i];
    if (c === CH.coop) C++; else if (c === CH.betray) D++; else if (c === CH.miss) miss++;
    if (c === CH.coop && h.mate[i] > i && h.ch[h.mate[i]] === CH.coop) both++;
  }
  return { round: h.round, C, D, both, miss };
}

export function publicView(st) {
  const over = st.phase === 'over';
  const last = st.hist.length ? st.hist[st.hist.length - 1] : null;
  const seatOf = (i) => st.order.indexOf(i) + 1;
  const ranked = !(st.end === 'none' || (!anyPick(st) && st.end !== 'one'));   // getResult가 순위를 내는 경기인지(같은 조건)
  return {
    phase: st.phase, round: st.round, rounds: st.cfg.rounds, rest: st.cfg.rest,
    minPickMs: st.cfg.minPickMs,   // 모두 내도 이 시간까지는 공개하지 않음(기본 0). 화면의 "모두 내면 바로 공개" 문구를 맞추려고(GPT 재검수 G-1214-001441 C2)
    deadline: st.phase === 'pick' ? st.until : null,
    until: st.phase === 'pick' ? null : st.until,
    countMs: st.cfg.countMs,
    // 사람은 pids 순서. seat: 섞은 자리 번호(공용 화면과 폰에 같은 번호로 나와 서로 찾기 쉽게)
    players: st.pids.map((id, i) => ({
      id, name: st.names[id], seat: seatOf(i), away: !!st.away[id] && !st.quit[id], quit: !!st.quit[id],
      done: st.phase === 'pick' && id in st.picks,
    })),
    // 이번(또는 방금 닫힌) 판의 짝과 쉬는 사람. 화면은 짝 번호(아래 pnos)마다 같은 기호를 붙인다
    pairs: st.phase === 'pick' || st.phase === 'show' ? st.pairs : [],
    // 짝마다의 번호(기호). pairs와 같은 순서. 판 도중 누가 빠져도 남은 짝의 번호는 바뀌지 않는다(검수 B). 옛 상태(pno 없음)는 배열 위치 + 1
    pnos: st.phase === 'pick' || st.phase === 'show' ? st.pairs.map((_, k) => (st.pno && st.pno[k]) || k + 1) : [],
    resting: st.phase === 'pick' || st.phase === 'show' ? st.rest.filter((i) => !st.quit[st.pids[i]]) : [],
    last: last && revealOf(st, last),
    end: st.end,
    final: over ? {
      // 끝난 뒤에는 모두 공개: 사람마다 판별 선택 글자와 점수(크기를 줄이려고 사람은 자리 번호 i로)
      rounds: st.hist.map((h) => ({ round: h.round, ch: h.ch, pts: h.pts })),
      // 순위를 내지 않는 경기(모두 빠짐, 아무도 한 번도 안 냄)는 표에도 순위를 null로(화면은 '–'). 결과 목록과 표가 어긋나지 않게
      // (평균의 3분의 2 검수 G-1213-215619 D와 같은 문제를 이 게임에서도 막는다).
      table: standings(st).map((r) => ({ i: st.pids.indexOf(r.id), rank: ranked ? r.rank : null, score: r.score, mutual: r.mutual, lot: ranked && r.lot })),
    } : null,
  };
}

export function playerView(st, pid) {
  const i = st.pids.indexOf(pid);
  const k = st.pairs.findIndex((p) => p.includes(i));
  const mateI = k >= 0 ? (st.pairs[k][0] === i ? st.pairs[k][1] : st.pairs[k][0]) : -1;
  const live = st.phase === 'pick' || st.phase === 'show';
  return {
    mine: st.phase === 'pick' && pid in st.picks ? st.picks[pid] : null,
    quit: !!st.quit[pid],
    // 이번 판 내 짝(짝 번호 no, 상대 자리 번호 mate)과 그 사람이 바로 전 대결에서 낸 선택. 쉬면 mate −1
    pair: live && k >= 0 ? { no: (st.pno && st.pno[k]) || k + 1, mate: mateI, prev: st.phase === 'pick' ? lastChoice(st, mateI) : null } : null,
    resting: live && st.rest.includes(i),
    // 내 지난 판: 판마다 내 선택, 짝의 선택(닫힌 판이므로 내 짝 것은 보여 준다), 짝 자리 번호, 점수
    hist: st.hist.filter((h) => h.ch[i] !== CH.out).map((h) => ({ round: h.round, c: h.ch[i], m: h.mate[i] >= 0 ? h.ch[h.mate[i]] : null, mate: h.mate[i], pts: h.pts[i] })),
    total: st.score[pid] || 0, mutual: st.mutual[pid] || 0,
    // 갬빗으로 본 이번 짝의 최근 협력(이번 판 것만). peekable: 지금 짝의 낸 기록이 세 번 이상이라 볼 수 있는지(내기 전에만 의미가 있다)
    peek: st.peek && st.peek[pid] && st.peek[pid].r === st.round ? { yes: st.peek[pid].yes } : null,
    peekable: st.phase === 'pick' && mateI >= 0 && recentChoices(st, mateI).length >= 3,
  };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const quitRows = st.pids.filter((id) => st.quit[id]).map((id) => ({ ids: [id], name: st.names[id], label: '중간에 빠짐' }));
  if (st.end === 'none' || (!anyPick(st) && st.end !== 'one')) {
    return {
      rankings: [], unranked: [...activeIds(st).map((id) => ({ ids: [id], name: st.names[id], label: '선택을 내지 않음' })), ...quitRows],
      eliminated: [], rewards: [], note: st.end === 'none' ? '모두 빠져 순위를 정하지 않았습니다.' : '아무도 선택을 내지 않아 순위를 정하지 않았습니다.',
    };
  }
  const table = standings(st);
  const lot = table.some((r) => r.lot);
  const one = st.end === 'one' ? `한 사람만 남아 ${st.hist.length}판에서 끝났습니다. ` : '';
  return {
    rankings: table.map((r) => ({ ids: [r.id], name: st.names[r.id], rank: r.rank, label: `${r.score}점 · 둘 다 협력 ${r.mutual}번${r.lot ? ' · 추첨' : ''}` })),
    unranked: quitRows, eliminated: [], rewards: [],
    note: `${one}총점이 많은 순서입니다. 같으면 둘 다 협력한 판이 많은 순서로 정했습니다.${lot ? ' 그래도 같은 사람은 추첨으로 정했습니다.' : ''}`,
  };
}
