// 오늘 게임의 틀(진행 설정): 총 라운드 수, 라운드마다 들어가는 인원, 패자부활전 자리와 부활 인원.
//
// 왜 따로 두나 (2026-12-14 03:22 KST YS 말씀)
//  - "우리는 대략적인 틀만 정해 주면 네가 자동으로 좀 해. 그래야 나도 플레이어로서 참여하는 기분이 나지."
//    YS가 정하는 것은 총 라운드 수, 라운드마다 들어가는 인원(±), 패자부활전 자리(라운드 사이)와 부활 인원(1~3명)뿐이다.
//    라운드마다 바로 떨어질 사람, 탈락 매치에 갈 사람, 게임 고르기는 딜러(앱)가 정한다.
//  - "17명 4라운드는 적다. 한 라운드에 4~5명씩 떨어지는 판이 없게, 처음에 조금 많이 떨어뜨리더라도 갈수록 조금씩."
//    그래서 기본 틀은 라운드마다 떨어질 수를 고르게 나누고 남는 것은 앞 라운드에 얹는다. 기본 라운드 수는 한 라운드에
//    많아야 2명이 떨어지는 가장 적은 수다(17명이면 8라운드: 17 → 15 → 13 → 11 → 9 → 7 → 5 → 3 → 결승 2명).
//  - "저녁"이라는 말은 쓰지 않는다(하루에 모여 끝까지 하는 한 판일 뿐).
//
// 앞서 만든 core/round-plan.js(목표 시간에 맞춰 라운드 수를 고르는 계산)는 이 틀로 바뀌기 전의 것이다. 게임 한 판의 시간
// 가정(gameSeconds, OVERHEAD)만 여기서 빌려 쓴다. 이 시간은 실제 기록이 아닌 가정값이라 화면에도 "어림"으로만 보인다.
//
// 용어
//  - 라운드: 메인 매치 한 판 + (있으면) 탈락 매치 한 판. 결승과 패자부활전은 라운드 수에 세지 않는다.
//  - 들어가는 인원 x[r]: r라운드 메인 매치를 하는 사람 수. 1라운드는 참가 인원 전부(바꿀 수 없음).
//  - 떨어지는 수 k[r] = x[r] − (다음 라운드에 들어가는 인원, 부활전으로 돌아온 사람은 뺌). 마지막 라운드 뒤에는 2명이 결승.
//  - 탈락 매치의 종류(kind): 라운드마다 감옥동 또는 데스매치. 2026-12-14 03:41 KST YS가 시안을 보고 정한 나눔:
//      데스매치 라운드: 메인 매치 꼴찌 1명 바로 탈락 + 그 위 2명이 1:1 데스매치에서 1명 탈락(2명이 떨어지는 라운드).
//      감옥동 라운드:   메인 매치에서는 아무도 안 떨어지고, 아래 여러 명이 감옥동에 가서 그 안에서 2명 탈락.
//    "거의 다 데스매치로 가서 감옥동 방식을 버린 것 같다"는 말씀에 따라 기본은 두 종류를 번갈아 쓴다(1라운드 감옥동부터).
//    YS는 라운드마다 종류를 바꿀 수 있다. 한자리에 앉아서가 아니라 서서 돌아다니며(감옥동은 다른 자리로 옮겨 가서) 하는 모임이다.
//  - 딜러가 정하는 인원(split): 감옥동에 몇 명이 갈지, 데스매치를 몇 판 할지는 YS가 정하지 않는다("메인 매치에 어떤 게임이
//    만들어지냐에 따라 다를 거 아니야, 네가 알아서"). 여기 값은 틀을 그리고 시간을 어림하려는 딜러의 기본값이고, 실제 게임을
//    고를 때 그 게임의 인원에 맞춰 딜러가 바꿀 수 있다(QUESTIONS 55-나).

import { gameSeconds, OVERHEAD } from './round-plan.js';

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 20;
/** 한 라운드에 떨어지는 기본 최대 수(YS: 4~5명씩 떨어지는 판이 없게). 라운드 수를 줄이면 이보다 많아질 수 있다. */
export const SOFT_MAX_DROP = 2;
/** 부활 인원 범위(YS: 1명일 수도, 2~3명일 수도) */
export const REVIVE_MIN = 1, REVIVE_MAX = 3;

/** 탈락 매치의 종류. 화면 글자도 여기서 가져간다. */
export const KINDS = { prison: '감옥동', death: '데스매치' };
/**
 * 감옥동 인원 범위. 감옥동 매치 게임(games/*.logic.js에서 kind 'prison')은 2~7명이 하는데, 2명이면 1:1이라 데스매치와 같으므로
 * 감옥동은 3명부터. 기본 인원은 6명까지만 쓴다(7명은 무거운 13 하나뿐이라 게임 고를 폭이 너무 좁음).
 */
export const PRISON_MIN = 3, PRISON_MAX = 7, PRISON_SOFT_MAX = 6;

/**
 * 이 라운드에서 x명 중 k명을 떨어뜨릴 때 딜러의 기본 나눔. d: 메인 매치에서 바로 탈락, m: 탈락 매치 인원, e: 그중 탈락.
 *  - 데스매치: 1명이 떨어지는 라운드는 메인 매치 아래 2명이 1:1(바로 탈락 없음). 2명 이상이면 꼴찌 1명 바로 탈락 +
 *    나머지(k−1명)는 1:1 데스매치를 k−1판(그 위 2·(k−1)명). YS 말씀의 "메인에서 1명, 데스매치에서 1명"을 k가 클 때도
 *    "메인 매치에서는 1명만"으로 지키려고 판 수를 늘린다(k가 3 이상인 것은 YS가 인원을 바꿨을 때만 생김).
 *  - 감옥동: 메인 매치에서는 아무도 안 떨어지고 아래 m명이 감옥동에 가서 k명이 떨어진다. m은 "여러 명 중 몇 명"이 되게
 *    k+2명 이상(살아 돌아올 사람이 2명 이상)과 x의 3분의 1 가운데 큰 쪽을 6명까지로 잡고, 메인 매치에서 감옥동에 안 가는 사람이
 *    1명은 남게 x−1명을 넘지 않게 한다. 그래도 k+1명(살아 돌아올 사람 1명)이 안 되면 그 라운드는 감옥동이 안 된다(roundOk).
 */
export function split(x, k, kind = 'death') {
  if (kind === 'prison') {
    const lo = Math.max(k + 1, PRISON_MIN);                                      // 감옥동에서 1명 이상은 살아 돌아와야
    const want = Math.min(Math.max(k + 2, Math.ceil(x / 3)), PRISON_SOFT_MAX);
    const m = Math.max(lo, Math.min(want, x - 1));
    return { kind, d: 0, m, e: k };
  }
  if (k <= 1) return { kind: 'death', d: 0, m: 2, e: 1 };
  return { kind: 'death', d: 1, m: 2 * (k - 1), e: k - 1 };
}

/**
 * 한 라운드가 말이 되는가: 1명 이상 떨어지고, 다음에 2명 이상 남고, 메인 매치에서 탈락 매치에 안 가는 사람(생존 확정)이 1명 이상.
 * 감옥동은 인원이 3~7명이고 그 안에서 1명 이상 살아 돌아와야 한다.
 */
export function roundOk(x, k, kind = 'death') {
  if (!Number.isInteger(x) || !Number.isInteger(k) || k < 1 || x - k < 2) return false;
  if (!Object.hasOwn(KINDS, kind)) return false;
  const s = split(x, k, kind);
  if (kind === 'prison' && (s.m > PRISON_MAX || s.m - s.e < 1)) return false;
  return x - s.d - s.m >= 1;
}

/**
 * 라운드마다의 종류: 1라운드 감옥동부터 번갈아. picked[i]에 YS가 고른 종류가 있으면 그것을 쓴다.
 * 그 인원으로 원하는 종류가 안 되면(사람이 적어 감옥동에 3명이 못 가는 등) 다른 종류로 둔다.
 * picked에는 YS가 직접 누른 것만 들어간다(기본값이나 대신 넣은 종류는 넣지 않음). 그래야 라운드 수를 바꿔도
 * 대신 넣은 종류가 굳지 않고, 새 인원에서 다시 번갈아 나눈다.
 */
export function defaultKinds(entries, ks, picked = null) {
  return entries.map((x, i) => {
    const mine = picked && Object.hasOwn(KINDS, picked[i]) ? picked[i] : null;
    const want = mine || (i % 2 === 0 ? 'prison' : 'death');
    if (roundOk(x, ks[i], want)) return want;
    const other = want === 'prison' ? 'death' : 'prison';
    return roundOk(x, ks[i], other) ? other : want;
  });
}

/**
 * 기본 틀. 떨어질 사람(참가 − 2 + 부활 인원)을 라운드마다 고르게 나누고, 남는 것은 앞 라운드부터 1명씩 더 얹는다.
 * revive: null 또는 { after: r(1부터, r라운드 뒤), count }. picked: YS가 고른 라운드별 종류(되는 데까지 그대로 씀).
 * 반환: { n, R, entries: [x1..xR], revive, kinds: ['prison' | 'death', …], ok, reason? }
 */
export function defaultPlan(n, R = null, revive = null, picked = null) {
  if (!Number.isInteger(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) return { ok: false, reason: `참가 인원은 ${MIN_PLAYERS}~${MAX_PLAYERS}명입니다.` };
  if (R == null) R = recommendedRounds(n, revive);
  const rv = revive && Number.isInteger(revive.after) ? revive : null;
  const drops = (n - 2) + (rv ? rv.count : 0);
  if (!Number.isInteger(R) || R < 1 || R > drops) return { ok: false, reason: `라운드 수는 1~${drops}입니다.` };
  const base = Math.floor(drops / R), extra = drops % R;
  const ks = Array.from({ length: R }, (_, i) => base + (i < extra ? 1 : 0));
  const entries = [n];
  for (let i = 0; i < R - 1; i++) entries.push(entries[i] - ks[i] + (rv && rv.after === i + 1 ? rv.count : 0));
  return check({ n, R, entries, revive: rv, picked: picked ? picked.slice(0, R) : null });
}

/** 기본 라운드 수: 한 라운드에 많아야 2명(SOFT_MAX_DROP)이 떨어지는 가장 적은 라운드 수 */
export function recommendedRounds(n, revive = null) {
  const drops = (n - 2) + (revive ? revive.count : 0);
  return Math.ceil(drops / SOFT_MAX_DROP);
}

/** 라운드마다 떨어지는 수 k[r]. 마지막 라운드는 결승 2명까지. 부활전이 r라운드 뒤에 있으면 그만큼 다음 라운드 인원에서 뺀다. */
export function drops(plan) {
  const { entries, R, revive } = plan;
  return entries.map((x, i) => {
    const next = i + 1 < R ? entries[i + 1] - (revive && revive.after === i + 1 ? revive.count : 0) : 2;
    return x - next;
  });
}

/**
 * 틀이 말이 되는지 보고, 라운드마다 딜러의 나눔과 예상 시간을 붙인다.
 * 라운드마다의 종류(kinds)는 늘 여기서 picked와 인원으로 다시 정한다(defaultKinds). 반환하는 plan에는 kinds가 들어 있다.
 */
export function check(plan) {
  const { n, R, entries, revive } = plan;
  if (!Array.isArray(entries) || entries.length !== R || entries[0] !== n) return { ...plan, ok: false, reason: '1라운드에는 모두 들어갑니다.' };
  if (revive) {
    if (!Number.isInteger(revive.after) || revive.after < 1 || revive.after >= R) return { ...plan, ok: false, reason: '패자부활전은 라운드 사이에만 넣을 수 있습니다.' };
    if (!Number.isInteger(revive.count) || revive.count < REVIVE_MIN || revive.count > REVIVE_MAX) return { ...plan, ok: false, reason: `부활 인원은 ${REVIVE_MIN}~${REVIVE_MAX}명입니다.` };
  }
  const ks = drops(plan);
  const kinds = defaultKinds(entries, ks, plan.picked);
  plan = { ...plan, kinds };
  const rounds = [];
  let out = 0;
  for (let i = 0; i < R; i++) {
    const x = entries[i], k = ks[i], kind = kinds[i];
    if (!roundOk(x, k, kind)) {
      // 감옥동이 안 되는 까닭을 말로: 사람이 적어서 감옥동에 3명이 못 가거나, 떨어질 사람이 많아 살아 돌아올 사람이 없을 때
      const why = kind === 'prison' && k >= 1 && x - k >= 2 ? `${i + 1}라운드: ${x}명에서 ${k}명이 떨어지는 감옥동은 만들 수 없습니다.` : `${i + 1}라운드: ${x}명에서 ${k}명을 떨어뜨릴 수 없습니다.`;
      return { ...plan, ok: false, reason: why };
    }
    rounds.push({ no: i + 1, x, k, ...split(x, k, kind) });
    out += k;
    if (revive && revive.after === i + 1) {
      if (out - revive.count < 1) return { ...plan, ok: false, reason: '부활전에서 돌아올 사람보다 탈락자가 많아야 합니다.' };
      rounds.push({ revive: true, after: i + 1, p: out, count: revive.count });
      out -= revive.count;
    }
  }
  return { ...plan, ok: true, rounds, time: timeOf(rounds) };
}

/**
 * 예상 시간(초, [빠름, 기준, 느림]): 메인 매치 + 탈락 매치 + 부활전 + 결승. round-plan.js의 가정 시간을 쓴다.
 * 감옥동은 m명 한 판, 데스매치는 1:1을 m/2판 차례로 한다고 본다(동시에 하면 더 짧다. 어림이므로 길게 잡음).
 */
export function timeOf(rounds) {
  const one = (p) => gameSeconds(p).map((s) => s + OVERHEAD);
  const t = [0, 0, 0];
  const add = (a) => { for (let i = 0; i < 3; i++) t[i] += a[i]; };
  for (const r of rounds) {
    if (r.revive) { add(one(r.p)); continue; }
    add(one(r.x));
    if (r.kind === 'prison') add(one(r.m));
    else for (let j = 0; j < r.m / 2; j++) add(one(2));
  }
  add(one(2)); // 결승
  return t;
}

/**
 * r라운드(2부터)에 들어가는 인원을 delta(±1)만큼 바꾼다. 앞 라운드에서 떨어지는 수와 이 라운드에서 떨어지는 수가 함께 바뀐다.
 * 말이 안 되면(앞 라운드에서 아무도 안 떨어짐, 이 라운드가 다음보다 적음 등) 바꾸지 않고 까닭을 돌려준다.
 */
export function adjustEntry(plan, r, delta) {
  if (!Number.isInteger(r) || r < 2 || r > plan.R) return { ...plan, ok: false, reason: '1라운드 인원은 참가 인원 그대로입니다.' };
  const entries = plan.entries.slice();
  entries[r - 1] += delta;
  const next = check({ ...plan, entries });
  return next.ok ? next : { ...check(plan), blocked: next.reason };
}

/** 이 칸의 ± 버튼을 누를 수 있는가(화면이 버튼을 미리 흐리게 하려고) */
export function canAdjust(plan, r, delta) {
  if (r < 2 || r > plan.R) return false;
  const entries = plan.entries.slice();
  entries[r - 1] += delta;
  return check({ ...plan, entries }).ok;
}

/** 총 라운드 수를 바꾸면 인원은 기본 틀로 다시 나눈다(부활전 자리는 새 라운드 수 안에 있으면 그대로, 밖이면 마지막 사이로) */
export function setRounds(plan, R) {
  let rv = plan.revive;
  if (rv && rv.after >= R) rv = R >= 2 ? { ...rv, after: R - 1 } : null;
  return defaultPlan(plan.n, R, rv, plan.picked);
}

/** 부활전 자리·인원을 바꾸면 인원도 기본 틀로 다시 나눈다(돌아오는 만큼 떨어뜨릴 사람이 늘어나므로) */
export function setRevive(plan, revive) {
  return defaultPlan(plan.n, plan.R, revive, plan.picked);
}

/**
 * r라운드의 탈락 매치 종류를 바꾼다(감옥동 ↔ 데스매치). 인원은 그대로. 그 인원으로 안 되면 바꾸지 않고 까닭을 돌려준다.
 * 예: 3명이 들어가 1명이 떨어지는 라운드는 감옥동(3명 이상이 가고 1명 이상 살아 돌아옴)을 만들 수 없다.
 */
export function setKind(plan, r, kind) {
  const cur = check(plan);
  if (!Number.isInteger(r) || r < 1 || r > plan.R) return { ...cur, blocked: '없는 라운드입니다.' };
  if (!Object.hasOwn(KINDS, kind)) return { ...cur, blocked: '감옥동 또는 데스매치만 고를 수 있습니다.' };
  const k = drops(cur)[r - 1], x = cur.entries[r - 1];
  if (!roundOk(x, k, kind)) return { ...cur, blocked: `${r}라운드: ${x}명에서 ${k}명이 떨어지는 ${KINDS[kind]}${kind === 'prison' ? '은' : '는'} 만들 수 없습니다.` };
  const picked = Array.from({ length: plan.R }, (_, i) => (plan.picked && plan.picked[i]) || null);
  picked[r - 1] = kind;
  return check({ ...plan, picked });
}

/** r라운드를 다른 종류로 바꿀 수 있는가(화면이 버튼을 미리 흐리게 하려고) */
export function canToggleKind(plan, r) {
  const p = check(plan);
  if (!p.ok || !Number.isInteger(r) || r < 1 || r > p.R) return false;
  const other = p.kinds[r - 1] === 'prison' ? 'death' : 'prison';
  return roundOk(p.entries[r - 1], drops(p)[r - 1], other);
}

/** 라운드 수의 범위: 모든 라운드가 말이 되는 기본 틀이 있는 가장 적은 수 ~ 1명씩 떨어지는 수 */
export function roundRange(n, revive = null) {
  const most = (n - 2) + (revive ? revive.count : 0);
  let least = most;
  for (let R = 1; R <= most; R++) if (defaultPlan(n, R, revive && revive.after < R ? revive : null).ok) { least = R; break; }
  return [least, most];
}
