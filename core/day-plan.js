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
//  - 딜러가 정하는 나눔(split): 1명이 떨어지는 라운드는 메인 매치 아래 2명이 1:1로 붙어 1명 탈락,
//    2명 이상이면 메인 매치 꼴찌 1명은 바로 탈락하고 그 위 2·(k−1)명이 탈락 매치에서 절반(k−1명)이 떨어진다.
//    탈락 매치가 2명이면 1:1(데스매치), 3명 이상이면 여럿이 하는 게임(감옥동 매치). 이 나눔은 Claude가 정한 기본이고
//    (QUESTIONS 55-가), 실제 게임을 고를 때 그 게임의 탈락 방식에 맞춰 딜러가 바꿀 수 있다.

import { gameSeconds, OVERHEAD } from './round-plan.js';

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 20;
/** 한 라운드에 떨어지는 기본 최대 수(YS: 4~5명씩 떨어지는 판이 없게). 라운드 수를 줄이면 이보다 많아질 수 있다. */
export const SOFT_MAX_DROP = 2;
/** 부활 인원 범위(YS: 1명일 수도, 2~3명일 수도) */
export const REVIVE_MIN = 1, REVIVE_MAX = 3;

/** 이 라운드에서 x명 중 k명을 떨어뜨릴 때 딜러의 기본 나눔. d: 메인 매치에서 바로 탈락, m: 탈락 매치 인원, e: 그중 탈락 */
export function split(x, k) {
  if (k <= 1) return { d: 0, m: 2, e: 1 };
  return { d: 1, m: 2 * (k - 1), e: k - 1 };
}

/** 한 라운드가 말이 되는가: 1명 이상 떨어지고, 메인 매치에서 탈락 매치에 안 가는 사람(생존 확정)이 1명 이상, 다음에 2명 이상 남음 */
export function roundOk(x, k) {
  if (!Number.isInteger(x) || !Number.isInteger(k) || k < 1 || x - k < 2) return false;
  const s = split(x, k);
  return x - s.d - s.m >= 1;
}

/**
 * 기본 틀. 떨어질 사람(참가 − 2 + 부활 인원)을 라운드마다 고르게 나누고, 남는 것은 앞 라운드부터 1명씩 더 얹는다.
 * revive: null 또는 { after: r(1부터, r라운드 뒤), count }.
 * 반환: { n, R, entries: [x1..xR], revive, ok, reason? }
 */
export function defaultPlan(n, R = null, revive = null) {
  if (!Number.isInteger(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) return { ok: false, reason: `참가 인원은 ${MIN_PLAYERS}~${MAX_PLAYERS}명입니다.` };
  if (R == null) R = recommendedRounds(n, revive);
  const rv = revive && Number.isInteger(revive.after) ? revive : null;
  const drops = (n - 2) + (rv ? rv.count : 0);
  if (!Number.isInteger(R) || R < 1 || R > drops) return { ok: false, reason: `라운드 수는 1~${drops}입니다.` };
  const base = Math.floor(drops / R), extra = drops % R;
  const ks = Array.from({ length: R }, (_, i) => base + (i < extra ? 1 : 0));
  const entries = [n];
  for (let i = 0; i < R - 1; i++) entries.push(entries[i] - ks[i] + (rv && rv.after === i + 1 ? rv.count : 0));
  return check({ n, R, entries, revive: rv });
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

/** 틀이 말이 되는지 보고, 라운드마다 딜러의 나눔과 예상 시간을 붙인다 */
export function check(plan) {
  const { n, R, entries, revive } = plan;
  if (entries.length !== R || entries[0] !== n) return { ...plan, ok: false, reason: '1라운드에는 모두 들어갑니다.' };
  if (revive) {
    if (!Number.isInteger(revive.after) || revive.after < 1 || revive.after >= R) return { ...plan, ok: false, reason: '패자부활전은 라운드 사이에만 넣을 수 있습니다.' };
    if (!Number.isInteger(revive.count) || revive.count < REVIVE_MIN || revive.count > REVIVE_MAX) return { ...plan, ok: false, reason: `부활 인원은 ${REVIVE_MIN}~${REVIVE_MAX}명입니다.` };
  }
  const ks = drops(plan);
  const rounds = [];
  let out = 0;
  for (let i = 0; i < R; i++) {
    const x = entries[i], k = ks[i];
    if (!roundOk(x, k)) return { ...plan, ok: false, reason: `${i + 1}라운드: ${x}명에서 ${k}명을 떨어뜨릴 수 없습니다.` };
    rounds.push({ no: i + 1, x, k, ...split(x, k) });
    out += k;
    if (revive && revive.after === i + 1) {
      if (out - revive.count < 1) return { ...plan, ok: false, reason: '부활전에서 돌아올 사람보다 탈락자가 많아야 합니다.' };
      rounds.push({ revive: true, after: i + 1, p: out, count: revive.count });
      out -= revive.count;
    }
  }
  return { ...plan, ok: true, rounds, time: timeOf(rounds) };
}

/** 예상 시간(초, [빠름, 기준, 느림]): 메인 매치 + 탈락 매치 + 부활전 + 결승. round-plan.js의 가정 시간을 쓴다. */
export function timeOf(rounds) {
  const one = (p) => gameSeconds(p).map((s) => s + OVERHEAD);
  const t = [0, 0, 0];
  const add = (a) => { for (let i = 0; i < 3; i++) t[i] += a[i]; };
  for (const r of rounds) {
    if (r.revive) { add(one(r.p)); continue; }
    add(one(r.x));
    if (r.m) add(one(r.m));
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
  return defaultPlan(plan.n, R, rv);
}

/** 부활전 자리·인원을 바꾸면 인원도 기본 틀로 다시 나눈다(돌아오는 만큼 떨어뜨릴 사람이 늘어나므로) */
export function setRevive(plan, revive) {
  return defaultPlan(plan.n, plan.R, revive);
}

/** 라운드 수의 범위: 모든 라운드가 말이 되는 기본 틀이 있는 가장 적은 수 ~ 1명씩 떨어지는 수 */
export function roundRange(n, revive = null) {
  const most = (n - 2) + (revive ? revive.count : 0);
  let least = most;
  for (let R = 1; R <= most; R++) if (defaultPlan(n, R, revive && revive.after < R ? revive : null).ok) { least = R; break; }
  return [least, most];
}
