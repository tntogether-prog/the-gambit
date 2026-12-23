// 오늘 게임의 틀(진행 설정): 총 라운드 수, 라운드마다 들어가는 인원, 패자부활전 자리와 부활 인원.
//
// 왜 따로 두나 (2026-12-14 03:22 KST YS 말씀)
//  - "우리는 대략적인 틀만 정해 주면 네가 자동으로 좀 해. 그래야 나도 플레이어로서 참여하는 기분이 나지."
//    YS가 정하는 것은 총 라운드 수, 라운드마다 들어가는 인원(±), 패자부활전 자리(라운드 사이)와 부활 인원(1~3명)뿐이다.
//    라운드마다 바로 떨어질 사람, 탈락 매치에 갈 사람, 게임 고르기는 딜러(앱)가 정한다.
//  - "17명 4라운드는 적다. 한 라운드에 4~5명씩 떨어지는 판이 없게, 처음에 조금 많이 떨어뜨리더라도 갈수록 조금씩."
//    그래서 기본 틀은 라운드마다 떨어질 수를 고르게 나누고 남는 것은 앞 라운드에 얹는다. 기본 라운드 수는 recommendedRounds:
//    10명까지는 한 라운드에 2명씩, 그보다 많으면 10명이 될 때까지 3명씩(12-14 18:11 고침. 17명이면 7라운드:
//    17 → 14 → 12 → 10 → 8 → 6 → 4 → 결승 2명. 전에는 2명씩이라 8라운드였다).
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
//    2026-12-14 12:42 KST YS: "내가 한 거는 예시였어. 하드코딩이 아니고 추천이지." 라운드마다 1~3명이 떨어질 수 있고(초반엔 3명도),
//    후반에는 많이 떨어뜨리지 않는다. 감옥동에서 2명을 떨어뜨릴 때는 한 게임으로 2명이든, 두 게임 연달아 꼴찌 1명씩이든 딜러가 고른다.
//  - 준결승과 결승(같은 말씀): 마지막 라운드가 준결승이고, 그 메인 매치에서 갬빗을 칩으로 바꿔 모두 쓴다. 1등은 결승 직행,
//    나머지는 모두 탈락 매치에 가서 1명만 살아 결승("1등은 결승 직행, 나머지 3명은 탈락 매치에서 생존 1명이 결승"). 그래서
//    준결승에는 메인 매치 바로 탈락이 없다(GPT 검수 G-1214-130447-3 1번: 예전 나눔은 5명 준결승에서 꼴찌를 바로 떨어뜨렸다).
//    결승은 갬빗 없이 1:1, 단판 또는 3판 2선승(판마다 다른 게임). 결승 방식은 YS가 고른다(final: 'one' | 'bo3').
//  - 라운드마다 떨어지는 수는 1~3명을 권한다(12:42). 라운드 수를 많이 줄여 4명 이상 떨어지는 라운드가 생기면 막지는 않고
//    화면이 알린다(DROP_WARN, QUESTIONS 55-거). 준결승은 x명 중 x−2명이 떨어지므로 준결승 인원 5명까지가 이 범위다.

import { gameSeconds, OVERHEAD } from './round-plan.js';

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = 20;
/** 한 라운드에 떨어지는 기본 최대 수(YS: 4~5명씩 떨어지는 판이 없게). 라운드 수를 줄이면 이보다 많아질 수 있다. */
export const SOFT_MAX_DROP = 2;
/**
 * 한 라운드에 떨어지는 수의 권장 상한(YS 12-14 12:42: "1명씩 떨어질 수도 있고 초반에는 3명씩, 근데 후반에 많이 떨어뜨리지는 마").
 * 이보다 많이 떨어지는 라운드가 있으면 화면이 알리기만 하고 막지는 않는다("하드코딩이 아니고 추천이지", QUESTIONS 55-거).
 */
export const DROP_WARN = 3;
/** 부활 인원 범위(YS: 1명일 수도, 2~3명일 수도) */
export const REVIVE_MIN = 1, REVIVE_MAX = 3;

/** 결승 방식. 화면 글자도 여기서 가져간다. 결승은 갬빗 없이 1:1(YS 12-14 12:42). */
export const FINALS = { one: '단판', bo3: '3판 2선승' };
/** 결승 판 수의 어림 [빠름, 기준, 느림]: 단판은 1판, 3판 2선승은 2~3판(기준 2.5판) */
const FINAL_GAMES = { one: [1, 1, 1], bo3: [2, 2.5, 3] };

/** 탈락 매치의 종류. 화면 글자도 여기서 가져간다. */
export const KINDS = { prison: '감옥동', death: '데스매치' };
/**
 * 라운드 종류 값인가: 글자 'prison' 또는 'death'만. 배열·객체는 글자로 바꾸지 않고 바로 거짓.
 * Object.hasOwn을 쓰지 않는 까닭(GPT 3차 검수 G-1214-051229): 옛 크롬(Chromium 83 등)에는 이 함수가 없어 첫 계산에서 멈췄다.
 */
export function isKind(k) {
  return k === 'prison' || k === 'death';
}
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
 *  - 감옥동: 2명까지는 메인 매치에서 아무도 안 떨어지고 아래 m명이 감옥동에 가서 k명이 떨어진다(03:41 말씀).
 *    3명 이상이면 메인 매치 꼴찌 1명이 바로 떨어지고 감옥동에서 k−1명(12:42 말씀 "3명을 탈락시킬 거면 메인 매치에서 1명,
 *    탈락 매치에서 또 2명"). 감옥동 안 탈락 수 e가 2명을 넘는 것은 4명 이상 떨어지는 라운드뿐이다.
 *    m은 "여러 명 중 몇 명"이 되게 e+2명 이상(살아 돌아올 사람이 2명 이상)과 x의 3분의 1 가운데 큰 쪽을 6명까지로 잡고,
 *    메인 매치에서 바로 탈락도 감옥동도 아닌 사람이 1명은 남게 x−d−1명을 넘지 않게 한다. 그래도 e+1명(살아 돌아올 사람 1명)이
 *    안 되면 그 라운드는 감옥동이 안 된다(roundOk).
 *  - 감옥동에서 2명을 떨어뜨리는 방법(한 게임으로 2명, 또는 두 게임 연달아 꼴찌 1명씩)은 딜러가 게임에 맞춰 고른다(12:42).
 *  - 마지막 라운드(준결승, semi가 참)는 위 나눔을 쓰지 않는다. 늘 x명 → 결승 2명이라 k = x−2이고, 12:42 말씀대로 메인 매치
 *    1등만 결승 직행, 나머지 x−1명이 모두 탈락 매치에 가서 1명만 산다: d = 0, m = x−1, e = x−2.
 *    감옥동이면 x−1명이 한 게임(또는 여러 게임을 이어서)에서 1명만 남고, 데스매치면 1:1을 이긴 사람끼리 이어서 x−2판 한다
 *    (3명 준결승은 2·3등 1:1 한 판, 4명이면 1:1 두 판을 연달아). 바로 탈락이 없으므로 "직행 1명"만 보는 시험으로는
 *    이 조건을 놓친다(GPT 검수 G-1214-130447-3 1번). 시험은 d = 0과 m = x−1을 함께 본다.
 *  - 이 나눔은 딜러의 추천일 뿐이다(12:42 "하드코딩이 아니고 추천이지"). 실제 게임을 고를 때 그 게임에 맞춰 바뀔 수 있다.
 */
export function split(x, k, kind = 'death', semi = false) {
  if (semi) return { kind: kind === 'prison' ? 'prison' : 'death', d: 0, m: x - 1, e: x - 2, semi: true };
  if (kind === 'prison') {
    const d = k >= 3 ? 1 : 0;                                                    // 3명 이상: 메인 꼴찌 1명 + 감옥동 k−1명
    const e = k - d;
    const lo = Math.max(e + 1, PRISON_MIN);                                      // 감옥동에서 1명 이상은 살아 돌아와야
    const want = Math.min(Math.max(e + 2, Math.ceil(x / 3)), PRISON_SOFT_MAX);
    const m = Math.max(lo, Math.min(want, x - d - 1));
    return { kind, d, m, e };
  }
  if (k <= 1) return { kind: 'death', d: 0, m: 2, e: 1 };
  return { kind: 'death', d: 1, m: 2 * (k - 1), e: k - 1 };
}

/**
 * 한 라운드가 말이 되는가: 1명 이상 떨어지고, 다음에 2명 이상 남고, 메인 매치에서 탈락 매치에 안 가는 사람(생존 확정)이 1명 이상.
 * 감옥동은 인원이 3~7명이고 그 안에서 1명 이상 살아 돌아와야 한다.
 * semi: 마지막 라운드(준결승). 결승 2명이 남아야 하므로 k = x−2만 되고, 감옥동은 x−1명이 3~7명이어야 한다(4~8명 준결승).
 * 데스매치(1:1을 이어서)는 3명 이상이면 늘 된다.
 */
export function roundOk(x, k, kind = 'death', semi = false) {
  if (!Number.isInteger(x) || !Number.isInteger(k) || k < 1 || x - k < 2) return false;
  if (!isKind(kind)) return false;
  if (semi) {
    if (k !== x - 2) return false;
    return kind === 'prison' ? x - 1 >= PRISON_MIN && x - 1 <= PRISON_MAX : true;
  }
  const s = split(x, k, kind);
  if (kind === 'prison' && (s.m > PRISON_MAX || s.m - s.e < 1)) return false;
  return x - s.d - s.m >= 1;
}

/**
 * 라운드마다의 종류: short17은 첫 감옥동 뒤 데스매치, 기존 틀은 감옥동부터 번갈아. picked[i]에 YS가 고른 종류가 있으면 그것을 쓴다.
 * 그 인원으로 원하는 종류가 안 되면(사람이 적어 감옥동에 3명이 못 가는 등) 다른 종류로 둔다.
 * picked에는 YS가 직접 누른 것만 들어간다(기본값이나 대신 넣은 종류는 넣지 않음). 그래야 라운드 수를 바꿔도
 * 대신 넣은 종류가 굳지 않고, 새 인원에서 다시 번갈아 나눈다.
 */
export function defaultKinds(entries, ks, picked = null, preset = null) {
  const last = entries.length - 1;                                             // 마지막 라운드 = 준결승
  return entries.map((x, i) => {
    const mine = picked && isKind(picked[i]) ? picked[i] : null;
    const want = mine || ((preset === 'short17' ? i === 0 : i % 2 === 0) ? 'prison' : 'death');
    if (roundOk(x, ks[i], want, i === last)) return want;
    const other = want === 'prison' ? 'death' : 'prison';
    return roundOk(x, ks[i], other, i === last) ? other : want;
  });
}

/** 이 라운드를 감옥동이든 데스매치든 한 가지로라도 만들 수 있는가(라운드마다 떨어질 수를 나눌 때 씀). semi: 준결승 */
function roundAny(x, k, semi = false) {
  return roundOk(x, k, 'death', semi) || roundOk(x, k, 'prison', semi);
}

/**
 * 패자부활전을 넣을 수 있는 자리 [첫 자리, 끝 자리]. a는 "a라운드 뒤(a·a+1 사이)".
 * YS(12-14 03:22): "전체 게임에 걸쳐 중간쯤 혹은 중간 이후에 한 번, 안 할 수도 있고" → 가운데 라운드 뒤부터 마지막 라운드 앞까지.
 * 화면, check, setRounds가 모두 이 범위를 함께 쓴다(GPT 검수 G-1214-044102 2번: 화면에는 없는 자리가 계산에서는 통과하던 것).
 * 라운드가 1개면 사이가 없어 null.
 */
export function reviveSpots(R) {
  if (!Number.isInteger(R) || R < 2) return null;
  return [Math.max(1, Math.floor(R / 2)), R - 1];
}

/**
 * 틀의 모양 검사. 화면에서 만든 값뿐 아니라 주소·저장에서 되살린 값도 이걸 거친다(GPT 검수 4번: n=4·n=21이 통과하던 것).
 * full: 참이면 "다 만든 틀"로 보고 entries(라운드마다 입장 인원)가 꼭 있어야 한다(check가 씀).
 *       거짓이면 인원을 나누기 전 단계(defaultPlan이 n·R·부활전·고른 종류만 볼 때)라 entries가 없어도 된다.
 *       GPT 2차 검수 G-1214-045810 2번: check({n:5,R:2})처럼 entries가 빠진 값이 통과했다가 drops()에서 멈추던 것.
 * 맞으면 null, 아니면 까닭 한 줄. 어떤 값이 들어와도 예외를 내지 않는다(저장·복원에서 망가진 값이 와도 화면이 멈추지 않게).
 */
export function shapeError(plan, { full = false } = {}) {
  if (!plan || typeof plan !== 'object') return '틀이 없습니다.';
  const { n, R, entries, revive, picked, final, fixedR, preset } = plan;
  if (!Number.isInteger(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) return `참가 인원은 ${MIN_PLAYERS}~${MAX_PLAYERS}명입니다.`;
  if (preset != null && (preset !== 'short17' || n !== 17)) return '기본 틀 종류가 잘못되었습니다.';
  if (final != null && final !== 'one' && final !== 'bo3') return '결승은 단판 또는 3판 2선승입니다.';
  if (fixedR != null && typeof fixedR !== 'boolean') return '라운드 수를 직접 정했는지 값이 잘못되었습니다.';
  if (!Number.isInteger(R) || R < 1) return '라운드 수는 1 이상의 정수입니다.';
  const rvErr = reviveError(revive, R);
  if (rvErr) return rvErr;
  const most = (n - 2) + (revive ? revive.count : 0);
  if (R > most) return `라운드 수는 1~${most}입니다.`;
  if (full || entries !== undefined) {
    if (!Array.isArray(entries) || entries.length !== R) return '라운드마다 입장 인원이 있어야 합니다.';
    if (entries[0] !== n) return '1라운드에는 모두 들어갑니다.';
    // 한 라운드는 1명 이상 떨어지고 2명 이상 남으므로 들어가는 인원은 3명 이상. 부활로 늘어도 처음 인원을 넘을 수는 없다.
    if (!entries.every((x) => Number.isInteger(x) && x >= 3 && x <= n)) return `입장 인원은 3~${n}명의 정수입니다.`;
  }
  // 고른 종류: 칸마다 비었거나(null·undefined) 'prison'·'death' 글자 하나(isKind). 예전에는 Object.hasOwn으로 봐서 키를 글자로
  // 바꾸는 바람에 ['prison']이 'prison'으로 통과하거나 toString을 바꾼 객체에서 예외가 났다(GPT 2차 검수 2번).
  if (picked != null) {
    if (!Array.isArray(picked)) return '라운드 종류는 감옥동 또는 데스매치입니다.';
    // 라운드 수보다 긴 목록은 받지 않는다(GPT 검수 G-1214-140429 C: 저장한 틀에 쓸모없는 긴 목록이 통째로 남고, 나중에 라운드를
    // 늘리면 지워졌던 칸의 종류가 되살아났다). 짧은 목록은 괜찮다(5라운드에서 고른 뒤 6라운드로 늘리면 길이 5). 순회 전에 본다.
    if (Number.isInteger(R) && picked.length > R) return '라운드 종류가 라운드 수보다 많습니다.';
    for (let i = 0; i < picked.length; i++) {
      const k = picked[i];
      if (k != null && !isKind(k)) return '라운드 종류는 감옥동 또는 데스매치입니다.';
    }
  }
  return null;
}

/** 부활전 설정 모양 검사(null은 부활전 없음). R을 주면 자리가 reviveSpots(R) 안인지도 본다. */
function reviveError(revive, R) {
  if (revive == null) return null;
  if (typeof revive !== 'object' || Array.isArray(revive) || !Number.isInteger(revive.after) || !Number.isInteger(revive.count)) return '패자부활전 설정이 잘못되었습니다.';
  if (revive.count < REVIVE_MIN || revive.count > REVIVE_MAX) return `부활 인원은 ${REVIVE_MIN}~${REVIVE_MAX}명입니다.`;
  if (R !== undefined) {
    const sp = reviveSpots(R);
    if (!sp) return '라운드가 1개면 패자부활전을 넣을 자리가 없습니다.';
    if (revive.after < sp[0] || revive.after > sp[1]) return `패자부활전은 ${sp[0]}·${sp[0] + 1} 사이부터 ${sp[1]}·${sp[1] + 1} 사이까지 넣을 수 있습니다.`;
  }
  return null;
}

/**
 * 라운드마다 떨어질 수 k[0..R−1]를 고른다. 떨어질 사람은 모두 n − 2 + 부활 인원.
 * 고르는 순서(GPT 검수 3번 제안): ① 한 라운드에 떨어지는 가장 큰 수가 가장 작게 ② 고르게 나눈 안(남는 것은 앞 라운드에)과
 * 가장 가깝게(차이의 합) ③ 그래도 같으면 앞 라운드에 더 많이("처음에 조금 많이, 갈수록 조금씩").
 * 고르게 나눈 안이 그대로 되면 그것이 나온다. 안 될 때(예: 17명 9라운드에 8·9 사이 2명 부활이면 끝이 5·3·3이 되어
 * 8라운드에서 3명 중 2명을 떨어뜨려야 함)만 다른 안을 찾는다. 모든 라운드는 감옥동이나 데스매치 가운데 하나로는 되어야 하고,
 * 부활전 바로 앞까지 떨어진 사람이 부활 인원보다 많아야 한다. 길이 없으면 null.
 * 상태 (라운드, 지금까지 떨어진 수)마다 남은 최소 차이를 기억하는 동적 계획법(라운드 ≤ 21, 떨어질 수 ≤ 21이라 가볍다).
 */
export function bestDrops(n, R, revive = null) {
  const add = revive ? revive.count : 0;
  const total = (n - 2) + add;
  if (!Number.isInteger(R) || R < 1 || R > total) return null;
  const even = Array.from({ length: R }, (_, i) => Math.floor(total / R) + (i < total % R ? 1 : 0));
  for (let M = Math.ceil(total / R); M <= total; M++) {
    const memo = new Map();
    // i: 0부터 센 라운드, S: 그 앞까지 떨어진 수. 이 라운드에 들어가는 인원 x = n − S (+ 이미 지난 부활전 인원)
    const xOf = (i, S) => n - S + (revive && revive.after <= i ? add : 0);
    const ok = (i, S, k) => {
      if (S + k > total || !roundAny(xOf(i, S), k, i === R - 1)) return false;   // 마지막 라운드는 준결승 나눔으로 본다
      if (revive && revive.after === i + 1 && (S + k) - add < 1) return false;   // 부활전에서 돌아올 사람보다 탈락자가 많아야
      return true;
    };
    const cost = (i, S) => {
      if (i === R) return S === total ? 0 : Infinity;
      const key = i * 64 + S;
      if (memo.has(key)) return memo.get(key);
      let best = Infinity;
      for (let k = 1; k <= M; k++) if (ok(i, S, k)) best = Math.min(best, Math.abs(k - even[i]) + cost(i + 1, S + k));
      memo.set(key, best);
      return best;
    };
    if (cost(0, 0) === Infinity) continue;
    // 되짚기: 같은 차이면 큰 k를 앞에(앞 라운드에 더 많이)
    const ks = [];
    let S = 0;
    for (let i = 0; i < R; i++) {
      const target = cost(i, S);
      for (let k = M; k >= 1; k--) {
        if (ok(i, S, k) && Math.abs(k - even[i]) + cost(i + 1, S + k) === target) { ks.push(k); S += k; break; }
      }
    }
    return ks;
  }
  return null;
}

/**
 * 기본 틀. 떨어질 사람(참가 − 2 + 부활 인원)을 라운드마다 나눈다(bestDrops).
 * revive: null 또는 { after: r(1부터, r라운드 뒤), count }. picked: YS가 고른 라운드별 종류(되는 데까지 그대로 씀).
 * final: 결승 방식 'one'(단판, 기본) | 'bo3'(3판 2선승).
 * fixedR: YS가 라운드 수를 직접 정했는가(총 인원을 바꿀 때 라운드 수를 지킬지 정함, setPlayers). 기본은 거짓(추천 라운드 수를 따름).
 * 반환: { n, R, entries: [x1..xR], revive, picked, final, fixedR, kinds: ['prison' | 'death', …], ok, reason? }
 * 실패하면 { n, R, revive, ok: false, reason }만 돌려준다(entries 없음). 화면은 실패한 틀을 들고 있지 말고 앞의 틀을 쓴다.
 */
export function defaultPlan(n, R = null, revive = null, picked = null, final = 'one', fixedR = false, preset = n === 17 ? 'short17' : null) {
  if (R == null && Number.isInteger(n)) R = recommendedRounds(n, revive && Number.isInteger(revive.count) ? revive : null, preset);
  // 라운드를 줄일 때 앞의 틀이 고른 종류 목록은 새 라운드 수만큼만 쓴다. 모양 검사(라운드 수보다 긴 목록은 거절)보다 먼저 자른다.
  if (Array.isArray(picked) && Number.isInteger(R)) picked = picked.slice(0, R);
  const bad = shapeError({ n, R, revive, picked, final, preset });
  if (bad) return { n, R, revive, ok: false, reason: bad };
  const ks = bestDrops(n, R, revive);
  if (!ks) return { n, R, revive, ok: false, reason: `${n}명 ${R}라운드${revive ? `, ${revive.after}·${revive.after + 1} 사이 ${revive.count}명 부활` : ''}로는 틀을 만들 수 없습니다.` };
  const entries = [n];
  for (let i = 0; i < R - 1; i++) entries.push(entries[i] - ks[i] + (revive && revive.after === i + 1 ? revive.count : 0));
  return check({ n, R, entries, revive, picked: picked || null, final, fixedR, preset });
}

/**
 * 기본 라운드 수. 2026-12-22 YS 결정: 새 17명 틀(short17)은 6라운드.
 * 이미 저장한 틀은 preset이 없으므로 옛 종류와 수를 유지한다.
 *  - 10명(CORE_PLAYERS) 이하로 시작하면: 한 라운드에 많아야 2명(SOFT_MAX_DROP)이 떨어지는 가장 적은 라운드 수
 *    (10명 → 10·8·6·4 → 결승 2명, 4라운드). 5~10명으로 시작하는 하루가 기본 모양이다.
 *  - 그보다 많으면: 10명까지는 라운드마다 3명(FAST_DROP)씩 빨리 줄이고, 그 뒤는 10명으로 시작한 것과 같은 수의 라운드를 더한다.
 *    YS 12-14 18:11 KST: "5명에서 10명이 시작할 때의 시나리오를 정말 잘 만들어 놓자. 20명이 게임을 시작해도 한 3라운드 정도만 해서
 *    10명 정도로 줄이면." 한 라운드에 3명까지는 12:42 말씀("초반에는 3명씩")의 범위라 노란 알림(DROP_WARN)도 뜨지 않는다.
 *    예: 17명 → 7라운드(17·14·12·10·8·6·4), 20명 → 8라운드(20·17·14·12·10·8·6·4). 라운드마다 몇 명씩은 bestDrops가
 *    고르게 나누고 남는 것을 앞에 얹으므로, 앞 라운드에 3명씩이 몰리고 10명 아래로는 2명씩이 된다.
 *    (전에는 인원과 상관없이 2명씩이라 17명 8라운드 약 2시간 25분, 20명 9라운드였다. YS "꽤 긴데?")
 *  - 부활 인원은 10명 아래 쪽(2명씩 떨어지는 쪽)에 더한다. 부활전은 하루의 중간쯤 이후라서다.
 */
export const CORE_PLAYERS = 10;
export const FAST_DROP = 3;
export function recommendedRounds(n, revive = null, preset = n === 17 ? 'short17' : null) {
  const add = revive ? revive.count : 0;
  // YS 12-22: 17명 6라운드, 한 라운드 3명까지. 부활은 기존 수동 선택을 유지.
  if (n === 17 && preset === 'short17') return 6;
  if (n <= CORE_PLAYERS) return Math.ceil(((n - 2) + add) / SOFT_MAX_DROP);
  return Math.ceil((n - CORE_PLAYERS) / FAST_DROP) + Math.ceil(((CORE_PLAYERS - 2) + add) / SOFT_MAX_DROP);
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
 * 저장할 값만 꺼낸다(n, R, entries, revive, picked, final, fixedR 및 선택적 preset). 공용 화면의 "저장하고 대기실로"가 엔진에 넘기고
 * (core/engine.js의 plan.save), 엔진은 check로 다시 본 뒤 이 값만 방에 남긴다. 계산 결과(rounds·time·kinds)와 한 번만 보일 알림은
 * 저장하지 않는다(다시 열 때 check가 새로 만든다). 배열·객체는 복사해 화면 쪽 틀과 엮이지 않게 한다.
 */
export function savedOf(plan) {
  const p = plan || {};
  return {
    n: p.n, R: p.R,
    entries: Array.isArray(p.entries) ? p.entries.slice() : p.entries,
    revive: p.revive ? { after: p.revive.after, count: p.revive.count } : null,
    picked: Array.isArray(p.picked) ? p.picked.map((k) => (isKind(k) ? k : null)) : null,
    final: p.final === 'bo3' ? 'bo3' : 'one',
    fixedR: p.fixedR === true,
    ...(p.preset === 'short17' ? { preset: p.preset } : {}),
  };
}

/**
 * 틀이 말이 되는지 보고, 라운드마다 딜러의 나눔과 예상 시간을 붙인다.
 * 라운드마다의 종류(kinds)는 늘 여기서 picked와 인원으로 다시 정한다(defaultKinds). 반환하는 plan에는 kinds가 들어 있다.
 * swapped: YS가 고른 종류가 지금 인원으로는 안 되어 다른 종류로 둔 라운드 번호(1부터). 화면이 알려 준다.
 *
 * 들어온 값에서 쓰는 것은 n, R, entries, revive, picked, final(없으면 단판), fixedR(없으면 거짓)뿐이다(저장도 이 일곱이면 된다.
 * fixedR은 GPT 검수 G-1214-130447-3 2번으로 더함). 앞 결과에 붙어 있던 것(notice·blocked 같은 한 번만 보일 알림,
 * kinds·swapped·rounds·time·ok·reason 같은 계산 결과)은 버리고 새로 만든다.
 * GPT 2차 검수 G-1214-045810 1번: 앞 조작의 notice("패자부활전을 1·2 사이로 옮겼습니다")가 다음 조작에도 따라와서 새로 바뀐 것
 * (고른 종류를 인원 때문에 바꿔 둔 라운드)을 가렸고, 앞의 blocked가 남아 canAdjust가 되돌리기 버튼까지 막았다.
 */
export function check(plan) {
  const base = plan && typeof plan === 'object'
    ? { n: plan.n, R: plan.R, entries: plan.entries, revive: plan.revive ?? null, picked: plan.picked ?? null, final: plan.final ?? 'one', fixedR: plan.fixedR ?? false, preset: plan.preset ?? null }
    : plan;
  const bad = shapeError(base, { full: true });
  if (bad) return { ...(base || {}), ok: false, reason: bad };
  plan = base;
  const { R, entries, revive } = plan;
  const ks = drops(plan);
  const kinds = defaultKinds(entries, ks, plan.picked, plan.preset);
  const swapped = kinds.map((k, i) => (plan.picked && plan.picked[i] && plan.picked[i] !== k ? i + 1 : 0)).filter(Boolean);
  plan = { ...plan, kinds, swapped };
  const rounds = [];
  let out = 0;
  for (let i = 0; i < R; i++) {
    const x = entries[i], k = ks[i], kind = kinds[i], semi = i === R - 1;   // 마지막 라운드 = 준결승
    if (!roundOk(x, k, kind, semi)) {
      // 감옥동이 안 되는 까닭을 말로: 사람이 적어서 감옥동에 3명이 못 가거나, 떨어질 사람이 많아 살아 돌아올 사람이 없을 때
      const why = kind === 'prison' && k >= 1 && x - k >= 2 ? `${i + 1}라운드: ${x}명에서 ${k}명이 떨어지는 감옥동은 만들 수 없습니다.` : `${i + 1}라운드: ${x}명에서 ${k}명을 떨어뜨릴 수 없습니다.`;
      return { ...plan, ok: false, reason: why };
    }
    rounds.push({ no: i + 1, x, k, ...split(x, k, kind, semi) });
    out += k;
    if (revive && revive.after === i + 1) {
      if (out - revive.count < 1) return { ...plan, ok: false, reason: '부활전에서 돌아올 사람보다 그때까지 떨어진 사람이 많아야 합니다.' };
      rounds.push({ revive: true, after: i + 1, p: out, count: revive.count });
      out -= revive.count;
    }
  }
  return { ...plan, ok: true, rounds, time: timeOf(rounds, plan.final) };
}

/**
 * 예상 시간(초, [빠름, 기준, 느림]): 메인 매치 + 탈락 매치 + 부활전 + 결승. round-plan.js의 가정 시간을 쓴다.
 * 힛스테이는 공개 카드 선택(동시), 베팅 두 번과 카드 선택, 결과 10초로 어림한다.
 * 빠름·기준·느림은 실제 모임 통계나 보장된 상한이 아니다. 판수와 선택 속도를 가정한 시나리오다.
 */
export function semiSeconds(n) {
  return [[10, 3], [25, 6], [80, 10]].map(([hands, seconds]) =>
    hands * ((1 + 3 * n) * seconds + 10));
}

export const PREPARATION_SECONDS = 5 * 60;
export const BREAK_SECONDS = 3 * 60;
export const breakAfter = R => R >= 2 ? Math.floor(R / 2) : 0;
export function timeOf(rounds, final = 'one') {
  // 준비와 휴식은 즉시 완료 / 절반 / 전부 사용을 가정한다. 상의는 준비에 포함.
  const match = seconds => seconds.map((s, i) => s + OVERHEAD + i * PREPARATION_SECONDS / 2);
  const one = p => match(gameSeconds(p));
  const t = breakAfter(rounds.filter(r => !r.revive).length) ? [0, BREAK_SECONDS / 2, BREAK_SECONDS] : [0, 0, 0];
  const add = (a) => { for (let i = 0; i < 3; i++) t[i] += a[i]; };
  for (const r of rounds) {
    if (r.revive) {
      // 참가 신청 1분, 설명·작전 준비 한 번. 4~7명 무거운 13은 7판,
      // 2~3명 시간 경매는 12회(기존 시간표의 선택 속도 가정). 휴식은 이 구간과 겹침.
      const sizes = Array.from({ length: r.count }, (_, j) => Math.floor(r.p / r.count) + (j < r.p % r.count ? 1 : 0));
      const sec = sizes.map(n => n >= 4 ? [[20,3],[30,5],[60,10]].map(([a,b]) => 7*(a+n*b)) : [8,15,30].map(a => 12*(11+a)));
      const parallel = r.after === breakAfter(rounds.filter(x => !x.revive).length);
      const read = 60 * new Set(sizes.map(n => n >= 4 ? 'heavy13' : 'time-auction')).size;
      add([0,1,2].map(i => {
        const groups = sec.reduce((a,b) => a+b[i]+20,0);
        return 60 + read + i*PREPARATION_SECONDS/2 + groups - (parallel ? Math.min(groups, i*BREAK_SECONDS/2) : 0);
      }));
      continue;
    }
    add(r.semi ? match(semiSeconds(r.x)) : one(r.x));
    if (r.kind === 'prison') {
      // 2명 탈락: 3명은 그라데이션, 7명은 무거운 13 한 번. 4·5명은 한 명씩 두 번.
      // 6명은 러시안 룰렛 한 번을 우선하지만 이미 한 종목이면 두 번에 나눌 수도 있다.
      add(one(r.m));
      if (r.e === 2 && (r.m === 4 || r.m === 5)) add(one(r.m - 1));
      if (r.e === 2 && r.m === 6) t[2] += one(5)[2];
    } else for (let j = 0; j < r.e; j++) add(one(2));
  }
  // 결승: 단판 1판, 3판 2선승은 빠르면 2판·기준 2.5판·느리면 3판
  const g = FINAL_GAMES[final] || FINAL_GAMES.one, f = one(2);
  add(f.map((sec, i) => sec * g[i]));
  return t;
}

// ---------------------------------------------------------------------------------------------
// 바꾸는 함수들. 모두 "말이 되는 틀"만 돌려준다(GPT 검수 1번: 실패한 틀을 그대로 들고 있다가 화면이 멈추던 것).
//  - 바꿀 수 있으면 새 틀. 함께 바꾼 것이 있으면 notice에 한 줄(예: 부활전을 빼서 라운드를 줄임).
//  - 바꿀 수 없으면 앞의 틀 그대로 + blocked에 까닭 한 줄.
// can…() 함수는 화면이 버튼을 미리 흐리게 하려고 같은 계산을 해 본다.
// ---------------------------------------------------------------------------------------------

/**
 * 바꾸기 전의 틀(check를 다시 거친 것)에 까닭을 붙여 돌려준다.
 * check가 앞의 notice·blocked를 버리므로, 돌려주는 틀에는 이번 까닭(blocked) 하나만 붙는다.
 */
function keep(plan, why) {
  return { ...check(plan), blocked: why };
}

/**
 * r라운드(2부터)에 들어가는 인원을 delta(±1)만큼 바꾼다. 앞 라운드에서 떨어지는 수와 이 라운드에서 떨어지는 수가 함께 바뀐다.
 * 말이 안 되면(앞 라운드에서 아무도 안 떨어짐, 이 라운드가 다음보다 적음 등) 바꾸지 않고 까닭을 돌려준다.
 */
export function adjustEntry(plan, r, delta) {
  const cur = check(plan);
  if (!cur.ok) return cur;                                                     // 망가진 틀이 오면 예외 없이 실패와 까닭(GPT 2차 검수 2번)
  if (!Number.isInteger(r) || r < 2 || r > cur.R) return keep(plan, '1라운드 인원은 참가 인원 그대로입니다.');
  if (delta !== 1 && delta !== -1) return keep(plan, '인원은 한 명씩 바꿉니다.');
  const entries = cur.entries.slice();
  entries[r - 1] += delta;
  const next = check({ ...cur, entries });
  return next.ok ? next : keep(plan, next.reason);
}

/** 이 칸의 ± 버튼을 누를 수 있는가 */
export function canAdjust(plan, r, delta) {
  const next = adjustEntry(plan, r, delta);
  return next.ok && !next.blocked;
}

/**
 * 총 라운드 수를 바꾼다. 인원은 기본 틀로 다시 나눈다.
 * 부활전 자리가 새 라운드 수의 범위(reviveSpots) 밖이면 가장 가까운 자리로 옮기고 알린다. 라운드가 1개가 되면 부활전을 뺀다.
 * 바꾼 라운드 수가 지금 인원·부활전의 추천 라운드 수와 다르면 "직접 정함"(fixedR)으로 남긴다. 그러면 총 인원을 바꿔도 되는
 * 데까지 이 라운드 수를 지킨다(55-파). 추천 라운드 수로 되돌리면 다시 추천을 따른다(따로 "추천으로" 버튼을 두지 않음, 55-파).
 */
export function setRounds(plan, R) {
  const cur = check(plan);
  if (!cur.ok) return cur;
  let rv = cur.revive, notice = '';
  if (rv) {
    const sp = reviveSpots(R);
    if (!sp) { rv = null; notice = '라운드가 1개라 패자부활전을 뺐습니다.'; }
    else if (rv.after < sp[0] || rv.after > sp[1]) {
      const a = Math.min(sp[1], Math.max(sp[0], rv.after));
      rv = { ...rv, after: a };
      notice = `패자부활전을 ${a}·${a + 1} 사이로 옮겼습니다.`;
    }
  }
  const next = defaultPlan(cur.n, R, rv, cur.picked, cur.final, R !== recommendedRounds(cur.n, rv, cur.preset), cur.preset);
  if (!next.ok) return keep(plan, next.reason);
  return notice ? { ...next, notice } : next;
}

/** 총 라운드 수를 R로 바꿀 수 있는가 */
export function canSetRounds(plan, R) {
  const next = setRounds(plan, R);
  return next.ok && !next.blocked;
}

/**
 * 패자부활전 자리·인원을 바꾸거나 뺀다(revive = null). 인원은 기본 틀로 다시 나눈다(돌아오는 만큼 떨어뜨릴 사람이 늘어나므로).
 *
 * 라운드 수는 "직접 정했는가"(fixedR, 55-파)에 따라 다르게 다룬다(GPT 검수 G-1214-191727 2번).
 *  - 직접 정하지 않았으면(추천을 따르는 중): 새 부활 인원의 추천 라운드 수(recommendedRounds)로 다시 맞춘다.
 *    전에는 라운드 수를 그대로 두어, 17명 7라운드에 3명 부활을 넣으면 같은 7라운드에 떨어질 사람만 3명 늘어
 *    10명 이하 라운드에서도 3명씩 떨어졌다(GPT: 기본 라운드에서 부활을 1→2→3명으로 바꾼 131건 중 84건).
 *    추천 수가 바뀌어 고른 부활전 자리가 새 범위(reviveSpots) 밖이면 가장 가까운 자리로 옮기고 알린다.
 *    추천 수로 틀이 안 만들어지면(드문 경우) 지금 라운드 수로 한 번 더 해 본다(전과 같은 동작).
 *    부활전을 다시 빼면 추천 수도 부활 없는 수로 돌아온다(넣었다 빼면 처음 틀로).
 *  - 직접 정했으면: 그 라운드 수를 지킨다(전과 같음). 다만 부활전을 빼거나 부활 인원을 줄여 떨어질 사람이 라운드 수보다
 *    적어지면(예: 5명 4라운드에서 부활전을 빼면 많아야 3라운드) 되는 데까지 줄이고 알린다.
 * 어느 쪽이든 "직접 정했는가"는 바꾸지 않는다(부활전을 바꾼 것은 라운드 수를 고른 것이 아니므로).
 * 그래도 안 되면 바꾸지 않고 까닭을 돌려준다.
 *
 * ChatGPT 2차 검수(G-1218-095810)로 더한 것:
 *  - 지금과 같은 설정(같은 자리·같은 인원, 또는 "없음"에서 "없음")을 다시 누르면 아무것도 바꾸지 않는다(지적 1).
 *    전에는 다시 나누어, 직접 맞춘 입장 인원(2라운드 14→13명)이 알림 없이 14명으로 돌아갔다.
 *  - 라운드 수를 다시 맞추는 것은 부활 인원이 바뀔 때만이다(넣기·빼기·인원 ±). 자리만 옮기면 라운드 수는 그대로다.
 *  - 고른 자리는 "실제로 쓰일 라운드 수"의 범위로 검사한다(지적 2). 부활전이 없을 때 화면의 자리 버튼은 reviveSpotsFor가
 *    넣은 뒤의 라운드 수(추천을 따르는 중이면 새 추천 수)로 보여 주므로, 누른 자리가 그대로 들어간다.
 *    전에는 지금 라운드 수(17명 7)의 자리를 보여 주고 8라운드로 바꾸며 옮겨, "3·4"와 "4·5"가 모두 "4·5"가 되었다.
 *    그래도 다른 길에서 온 자리가 라운드 수가 바뀐 뒤 범위 밖이면 전처럼 가장 가까운 자리로 옮기고 알린다.
 */
export function setRevive(plan, revive) {
  const cur = check(plan);
  if (!cur.ok) return cur;
  const bad = reviveError(revive);                                              // 모양과 인원만(자리 범위는 아래에서 쓰일 라운드 수로)
  if (bad) return keep(plan, bad);
  if (sameRevive(cur.revive, revive)) return cur;                               // 같은 것을 다시 누름: 그대로(지적 1)
  // 라운드 머리 칸의 ±로 입장 인원을 손으로 바꿔 둔 틀인가(지금 틀이 같은 조건의 기본 나눔과 다름). 부활전을 바꾸면 인원을 기본으로
  // 다시 나누므로 손으로 바꾼 인원이 사라진다. 전에는 말없이 사라져(17명 8라운드 4·5 사이에서 2라운드 15→14명으로 바꾼 뒤 5·6 사이로
  // 옮기면 다시 15명) 알아채기 어려웠다. 다시 나눌 때 알린다(ChatGPT 3차 검수 G-1218-104759 1).
  const base = defaultPlan(cur.n, cur.R, cur.revive, cur.picked, cur.final, cur.fixedR, cur.preset);
  const manual = base.ok && base.entries.some((x, i) => x !== cur.entries[i]);
  let fail = '';
  for (const { R, why } of reviveTries(cur, revive)) {
    const notes = why ? [why] : [];
    let rv = revive;
    if (rv) {
      const sp = reviveSpots(R);
      if (!sp) { fail = '라운드가 1개가 되어 패자부활전을 넣을 자리가 없습니다.'; continue; }
      if (rv.after < sp[0] || rv.after > sp[1]) {
        // 지금 라운드 수 그대로인데 범위 밖이면 잘못 고른 것. 라운드 수가 바뀌어 밖이 되었으면 가장 가까운 자리로(setRounds·setPlayers와 같게)
        if (R === cur.R) { fail = reviveError(rv, R); continue; }
        const a = Math.min(sp[1], Math.max(sp[0], rv.after));
        rv = { ...rv, after: a };
        notes.push(`패자부활전은 ${a}·${a + 1} 사이로 옮겼습니다.`);
      }
    }
    const next = defaultPlan(cur.n, R, rv, cur.picked, cur.final, cur.fixedR, cur.preset);  // 라운드 수를 직접 정했는지는 그대로
    if (!next.ok) { fail = next.reason; continue; }                             // 마지막(지금 라운드 수로 해 본) 까닭을 보여 준다
    if (manual) notes.push('손으로 바꾼 라운드 입장 인원은 새 틀에 맞춰 다시 나눴습니다.');
    return notes.length ? { ...next, notice: notes.join(' ') } : next;
  }
  return keep(plan, fail);
}

/** 두 부활전 설정이 같은가(둘 다 없음, 또는 같은 자리·같은 인원) */
function sameRevive(a, b) {
  if (!a || !b) return !a && !b;
  return a.after === b.after && a.count === b.count;
}

/**
 * setRevive가 해 볼 라운드 수와 그때 알릴 말(차례대로). 추천을 따르는 중(fixedR 거짓)이고 부활 인원이 바뀌면(넣기·빼기·±)
 * 새 부활 인원의 추천 수 → 지금 수, 그 밖에는 지금 수만. 모두 "많아야 most"(떨어질 수 있는 사람 수)로 자른다.
 * reviveSpotsFor(화면의 자리 버튼)도 같은 차례를 써서 버튼과 실제 결과가 어긋나지 않게 한다.
 */
function reviveTries(cur, revive) {
  const countOf = (r) => (r ? r.count : 0);
  const most = (cur.n - 2) + countOf(revive);
  const who = revive ? `부활 ${revive.count}명이면` : '패자부활전이 없으면';
  const tries = [];
  if (!cur.fixedR && countOf(cur.revive) !== countOf(revive)) {
    const rec = Math.min(recommendedRounds(cur.n, revive, cur.preset), most);
    if (rec !== cur.R) tries.push({ R: rec, why: `${who} 추천 라운드가 ${rec}개라 ${rec}라운드로 맞췄습니다.` });
  }
  tries.push(cur.R > most ? { R: most, why: `${who} 라운드는 많아야 ${most}개라 ${most}라운드로 줄였습니다.` } : { R: cur.R, why: '' });
  return tries;
}

/**
 * 화면의 부활전 자리 버튼에 보여 줄 범위 [첫 자리, 끝 자리](없으면 null). 부활전이 이미 있으면 지금 라운드 수의 자리
 * (자리만 옮기면 라운드 수가 그대로이므로). 없으면 count명 부활을 넣은 뒤 실제로 쓰일 라운드 수의 자리: 추천을 따르는 중이면
 * 보통 새 추천 수(17명 7라운드 → 8라운드라 "4·5 사이"부터 "7·8 사이"까지). 그 수의 어느 자리로도 틀이 안 되면 다음 차례(지금 수).
 * (ChatGPT 2차 검수 G-1218-095810 2: 누른 자리가 그대로 들어가게)
 */
export function reviveSpotsFor(plan, count) {
  const cur = check(plan);
  if (!cur.ok) return null;
  if (cur.revive) return reviveSpots(cur.R);
  for (const { R } of reviveTries(cur, { after: 1, count })) {                 // after는 차례를 정하는 데 쓰지 않는다(인원만 봄)
    const sp = reviveSpots(R);
    if (!sp) continue;
    for (let a = sp[0]; a <= sp[1]; a++) if (defaultPlan(cur.n, R, { after: a, count }, cur.picked, cur.final, cur.fixedR, cur.preset).ok) return sp;
  }
  return reviveSpots(cur.R);
}

/** 이 부활전 설정으로 바꿀 수 있는가 */
export function canSetRevive(plan, revive) {
  const next = setRevive(plan, revive);
  return next.ok && !next.blocked;
}

/**
 * r라운드의 탈락 매치 종류를 바꾼다(감옥동 ↔ 데스매치). 인원은 그대로. 그 인원으로 안 되면 바꾸지 않고 까닭을 돌려준다.
 * 예: 3명이 들어가 1명이 떨어지는 라운드는 감옥동(3명 이상이 가고 1명 이상 살아 돌아옴)을 만들 수 없다.
 */
export function setKind(plan, r, kind) {
  const cur = check(plan);
  if (!cur.ok) return cur;
  if (!Number.isInteger(r) || r < 1 || r > cur.R) return keep(plan, '없는 라운드입니다.');
  if (!isKind(kind)) return keep(plan, '감옥동 또는 데스매치만 고를 수 있습니다.');
  const k = drops(cur)[r - 1], x = cur.entries[r - 1];
  if (!roundOk(x, k, kind, r === cur.R)) return keep(plan, `${r}라운드: ${x}명에서 ${k}명이 떨어지는 ${KINDS[kind]}${kind === 'prison' ? '은' : '는'} 만들 수 없습니다.`);
  const picked = Array.from({ length: cur.R }, (_, i) => (cur.picked && cur.picked[i]) || null);
  picked[r - 1] = kind;
  return check({ ...cur, picked });
}

/** r라운드를 다른 종류로 바꿀 수 있는가 */
export function canToggleKind(plan, r) {
  const p = check(plan);
  if (!p.ok || !Number.isInteger(r) || r < 1 || r > p.R) return false;
  const other = p.kinds[r - 1] === 'prison' ? 'death' : 'prison';
  return roundOk(p.entries[r - 1], drops(p)[r - 1], other, r === p.R);
}

/**
 * 라운드 수의 범위 [가장 적은 수, 가장 많은 수]: 기본 틀이 만들어지는 라운드 수. 부활전 자리는 setRounds처럼 범위 안으로 옮겨 본다.
 * 화면의 ± 버튼은 canSetRounds로 바로 옆 수만 보므로, 이것은 시험과 안내에 쓴다.
 */
export function roundRange(n, revive = null) {
  const most = (n - 2) + (revive ? revive.count : 0);
  const okR = [];
  for (let R = 1; R <= most; R++) {
    let rv = revive;
    if (rv) { const sp = reviveSpots(R); rv = sp ? { ...rv, after: Math.min(sp[1], Math.max(sp[0], rv.after)) } : null; }
    if (defaultPlan(n, R, rv).ok) okR.push(R);
  }
  return okR.length ? [okR[0], okR[okR.length - 1]] : null;
}

/**
 * 총 인원을 바꾼다(YS 12-14 12:42: 주소 끝에 ?n=을 칠 수 없으니 화면에서 "총 라운드 앞에 총 인원").
 * 라운드 수: YS가 직접 정한 수(fixedR)면 되는 데까지 그대로 두고, 아니면 새 인원의 추천 라운드 수로.
 *   예전에는 "지금 라운드 수가 이전 인원의 추천 수와 같은가"로 짐작했는데, 인원을 바꾸는 도중에 직접 정한 수가 그 인원의 추천 수와
 *   우연히 같아지면 다음 번에 추천 수로 덮였다(GPT 검수 G-1214-130447-3 2번: 17명 7라운드 → 16명(추천 7) → 15명에서 8라운드로).
 *   그래서 직접 정했는지를 따로 남긴다(setRounds가 정함). 직접 정한 수가 새 인원에서 안 되면 추천 수로 맞추고 알리며,
 *   그때부터는 다시 추천을 따른다. 인원이 줄어 라운드가 많아야 몇 개로 줄면(참가 − 2 + 부활 인원) 그 수까지 줄여 지킨다.
 * 부활전은 그대로 두되 자리가 범위 밖이면 가장 가까운 자리로 옮기고, 그래도 안 되면 빼고 알린다.
 * 인원이 바뀌면 라운드마다 들어가는 인원이 모두 바뀌므로 직접 고른 종류(picked)는 지운다. 결승 방식은 그대로.
 */
export function setPlayers(plan, n) {
  const cur = check(plan);
  if (!cur.ok) return cur;
  if (!Number.isInteger(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) return keep(plan, `참가 인원은 ${MIN_PLAYERS}~${MAX_PLAYERS}명입니다.`);
  const clampRv = (rv, R) => {
    if (!rv) return null;
    const sp = reviveSpots(R);
    return sp ? { ...rv, after: Math.min(sp[1], Math.max(sp[0], rv.after)) } : null;
  };
  // 해 볼 차례: [라운드 수, 부활전, 직접 정함으로 남길지]. 직접 정한 수 → 새 인원의 추천 수(부활전 그대로) → 부활전 없이 추천 수
  const fixed = cur.fixedR === true;
  const preset = n === cur.n ? cur.preset : n === 17 ? 'short17' : null;
  const tries = [];
  if (fixed) tries.push([cur.R, cur.revive, true]);
  tries.push([recommendedRounds(n, cur.revive, preset), cur.revive, false]);
  tries.push([recommendedRounds(n, null, preset), null, false]);
  for (const [R0, rv0, keepFixed] of tries) {
    const most = (n - 2) + (rv0 ? rv0.count : 0);
    const R = Math.min(R0, most);
    const rv = clampRv(rv0, R);
    const next = defaultPlan(n, R, rv, null, cur.final, keepFixed, preset);
    if (!next.ok) continue;
    const notes = [];
    if (fixed && R !== cur.R) notes.push(`${n}명이면 ${R}라운드로 맞췄습니다.`);
    if (cur.revive && !rv) notes.push('패자부활전을 넣을 수 없어 뺐습니다.');
    else if (cur.revive && rv.after !== cur.revive.after) notes.push(`패자부활전을 ${rv.after}·${rv.after + 1} 사이로 옮겼습니다.`);
    return notes.length ? { ...next, notice: notes.join(' ') } : next;
  }
  return keep(plan, `${n}명으로는 틀을 만들 수 없습니다.`);
}

/** 총 인원을 n으로 바꿀 수 있는가 */
export function canSetPlayers(plan, n) {
  const next = setPlayers(plan, n);
  return next.ok && !next.blocked;
}

/** 결승 방식을 바꾼다('one' 단판 | 'bo3' 3판 2선승). 인원과 라운드는 그대로, 예상 시간만 바뀐다. */
export function setFinal(plan, final) {
  const cur = check(plan);
  if (!cur.ok) return cur;
  if (final !== 'one' && final !== 'bo3') return keep(plan, '결승은 단판 또는 3판 2선승입니다.');
  return check({ ...cur, final });
}
