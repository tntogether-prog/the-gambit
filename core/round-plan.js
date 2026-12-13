// 라운드 계획 계산: 저녁 시작 인원과 방식으로 "몇 라운드, 라운드마다 몇 명을 떨어뜨리고, 몇 분쯤 걸리나"를 낸다.
//
// 왜 따로 두나
//  - 딜러가 진행하는 저녁(진행 기능 2단계, docs/DEALER_PLAN.md)의 만드는 순서 1번이다. 화면과 엔진을 건드리지 않는 순수 계산이라
//    먼저 만들어 시험하고, 딜러 설정 화면(라운드 수 ±, 예상 분)과 ㄴ단계 다시 계산이 이 함수를 부른다.
//  - 계산 방법은 ChatGPT(아스트라) 지시서 G-1213-222929(docs/ai/gpt/G-1213-222929-dealer.md) 1절의 의사코드를 따른다.
//    시간 값은 같은 답 2절의 가정이고, 실제 저녁의 게임별 시간이 쌓이면 GAME_TIME만 바꾼다.
//
// 용어 (YS가 정한 말)
//  - 메인 매치: 살아 있는 사람 모두가 하는 게임. 순위표의 맨 아래 d명은 바로 탈락, 그 바로 위 m명은 탈락 매치로 간다.
//  - 탈락 매치: 그 저녁의 방식에 따라 감옥동 매치(m명이 한 게임) 또는 데스매치(두 명씩 1:1). 그중 e명이 떨어진다.
//    탈락 매치 1등은 생존 확정일 뿐 따로 상은 없다(12-13 20:19 YS).
//  - 결승: 2명이 남으면 한 판. R(라운드 수)에는 결승과 패자부활전을 세지 않는다.
//
// 방식 (12-13 19:36 YS 결정: 감옥동/데스매치 둘 중 하나, 섞지 않음. 지니어스식은 데스매치 저녁에서만 = 추천, 답 대기)
//  - P  바로 탈락 + 감옥동:    d=1, m=3~min(7, x−2), e=1~m−1
//  - D  바로 탈락 + 데스매치:  d=1, m=2e(짝 e개), e=1~⌊(x−2)/2⌋
//  - G  지니어스식 + 데스매치: d=0, m=2, e=1 (메인 꼴찌가 한 명을 지명해 1:1)
//  - GP 지니어스식 + 감옥동은 규칙이 맞지 않아(꼴찌가 한 명을 지명하는데 감옥동은 여럿이 함) 고를 수 없다.
//  모든 라운드에서 x − d − m ≥ 1 (메인 매치에서 생존 확정이 한 명은 있어야 한다. 12-13 20:29 YS의 ㄱ단계와 같은 조건).
//
// 패자부활전 (19:36 YS: 설정에서 켜고 끔, 기본 끔)
//  - 켜면 마지막 일반 라운드 바로 앞에 한 번: 그때 탈락자(p명, 탈주한 사람은 빼고) 전원이 한 판을 하고 1명이 돌아온다.
//    돌아온 뒤의 그 라운드는 반드시 2명으로 끝나 결승으로 간다. p가 2명 미만이면 부활전이 성립하지 않는다(아스트라 D7).
//
// 같은 라운드 수에서 고르는 순서 (아스트라 의사코드): 기준 시간이 짧은 쪽 → 탈락 매치 인원 제곱의 합이 작은 쪽
//  (한 판에 몰리지 않게) → 이번 라운드에서 더 떨어뜨리고(e 큼) 탈락 매치가 작은(m 작음) 쪽.
//  라운드 수를 정하지 않으면: 목표 시간(기본 60~90분) 구간과의 거리 → 구간 가운데와의 거리 → 느린 시간 → 라운드 수가 적은 쪽.
//
// 알려진 한계 (계획서 "라운드 계획 계산" 절의 Claude 검토)
//  - 결승 2명을 맞추려고 마지막 일반 라운드에 큰 감옥동이 몰린다(17명 P: 8명 중 6명이 감옥동, 5명 탈락).
//  - 시간은 가정값이다. 같은 게임을 되풀이해도 시간이 같다고 본다(실제로는 고르는 게임마다 다름).

/**
 * 게임 한 판의 시간(초): [빠름, 기준, 느림]. 아스트라 G-1213-222929 2절 "시간 자료와 가정".
 * 인원별로 그 인원에서 쓸 대표 게임 하나로 어림한다. 실제 저녁 기록이 쌓이면 이 표만 바꾼다.
 *  - 2명(결승·데스매치·지명 1:1): 흑과 백. 첫 선 1 + 9회 × 2 = 19번 고르기, 한 번에 5/10/18초.
 *  - 3~6명: 시간 경매. 19라운드 × (예고 5 + 간격 6 + 고르기 8/15/30) + 단판 여유 10.
 *  - 7명: 무거운 13. 14판 × (동시 제출 20/30/60 + 7명 × 놓기 3/5/10).
 *  - 8~20명: 평균의 3분의 2. 시작 3 + 8판 × 제출 20/40/75 + 7번 사이 20.
 *  - 모든 게임에 투표 20초 + 설명·넘김 70초를 더한다(OVERHEAD).
 */
export const OVERHEAD = 90;
/** 앱이 받는 최대 인원(프로젝트 기준 5~20명). 처음 계획도 ㄴ단계도 살아 있는 사람 + 떨어진 사람이 이 수를 넘지 않는다. */
export const MAX_PLAYERS = 20;
/** 목표 시간 기본값(분). 12-13 20:29 YS: 인원과 상관없이 1시간~1시간 30분. */
export const DEFAULT_TARGET = [60, 90];
export function gameSeconds(players) {
  if (players <= 2) { const t = [5, 10, 18]; return t.map((s) => 19 * s); }
  if (players <= 6) { const t = [8, 15, 30]; return t.map((s) => 19 * (5 + 6 + s) + 10); }
  if (players === 7) { const t = [[20, 3], [30, 5], [60, 10]]; return t.map(([a, b]) => 14 * (a + 7 * b)); }
  const t = [20, 40, 75];
  return t.map((s) => 3 + 8 * s + 7 * 20);
}
/** 게임 한 판 + 투표·설명·넘김(초) */
const oneGame = (players) => gameSeconds(players).map((s) => s + OVERHEAD);
const add = (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const ZERO = [0, 0, 0];

export const MODES = {
  P: { name: '바로 탈락 + 감옥동', side: 'prison' },
  D: { name: '바로 탈락 + 데스매치', side: 'death' },
  G: { name: '지니어스식 + 데스매치', side: 'death' },
};

/** 이 방식에서 x명이 시작한 라운드에 쓸 수 있는 (d, m, e) 모두. 조건은 맨 위 주석. */
export function choices(mode, x) {
  const out = [];
  if (mode === 'P') {
    for (let m = 3; m <= Math.min(7, x - 2); m++) for (let e = 1; e <= m - 1; e++) out.push({ d: 1, m, e });
  } else if (mode === 'D') {
    for (let e = 1; e <= Math.floor((x - 2) / 2); e++) out.push({ d: 1, m: 2 * e, e });
  } else if (mode === 'G') {
    if (x >= 3) out.push({ d: 0, m: 2, e: 1 });
  }
  return out;
}

/** 한 라운드(메인 매치 + 탈락 매치)의 시간. 감옥동은 m명 한 판, 데스매치는 짝(m/2개)마다 1:1 한 판씩 차례로. */
function roundTime(mode, x, m) {
  const main = oneGame(x);
  const side = MODES[mode].side === 'prison' ? oneGame(m) : Array.from({ length: m / 2 }).reduce((t) => add(t, oneGame(2)), ZERO);
  return add(main, side);
}

/**
 * 같은 라운드 수의 두 길 가운데 고를 쪽이 a면 음수. 기준 시간 → 탈락 매치 인원 제곱의 합 → 첫 라운드의 e 큼 → 첫 라운드의 m 작음.
 * spread(초, 기본 0): 0보다 크면 첫 비교를 "기준 초 + spread × Σm²"로 한다. 탈락 매치 인원을 고르게 나누는 쪽에 무게를 주는 것으로,
 *   같은 라운드 수 안의 고르기에만 쓰고 실제 예상 시간(sec)과 라운드 수 고르기에는 더하지 않는다(아스트라 G-1214-023059 "54-다 분산 실험").
 *   예: 17명 바로 탈락 + 감옥동에서 spread 7이면 감옥동 3·3·3·6명 대신 4·4·4·3명(기준 41초 더). YS 결정 전이라 기본은 0(QUESTIONS 54-다).
 *   첫 e·m 비교만으로 충분한 까닭: 같은 첫 (d, m, e)면 다음 상태가 같아 뒤 길은 메모에서 이미 하나로 정해져 있다(같은 답에서 확인).
 */
function better(a, b, spread = 0) {
  const ca = a.sec[1] + spread * a.sq, cb = b.sec[1] + spread * b.sq;
  if (ca !== cb) return ca - cb;
  if (a.sec[1] !== b.sec[1]) return a.sec[1] - b.sec[1];
  if (a.sq !== b.sq) return a.sq - b.sq;
  const fa = a.steps[0], fb = b.steps[0];
  if (fa && fb && fa.kind === 'round' && fb.kind === 'round') {
    if (fa.e !== fb.e) return fb.e - fa.e;
    if (fa.m !== fb.m) return fa.m - fb.m;
  }
  return 0;
}

/**
 * 지금 상태에서 결승까지 가는 가장 나은 길을 라운드 수(R)마다 하나씩.
 * n: 살아 있는 사람, p: 승부로 떨어져 아직 자리에 있는 사람(부활전 대상), rv: 부활전을 아직 해야 하는가.
 * 반환: Map R → { sec: [빠름, 기준, 느림], sq, steps: [{ kind: 'round', x, d, m, e, y } | { kind: 'revive', p, x } | { kind: 'final' }] }
 */
function solve(mode, n, p, rv, memo, spread = 0) {
  const key = `${n}|${p}|${rv}`;
  if (memo.has(key)) return memo.get(key);
  const best = new Map();
  const offer = (R, cand) => { const cur = best.get(R); if (!cur || better(cand, cur, spread) < 0) best.set(R, cand); };
  if (n === 2 && !rv) offer(0, { sec: oneGame(2), sq: 0, steps: [{ kind: 'final' }] });
  if (n >= 2) {
    // 일반 라운드: 부활전이 남아 있어도 할 수 있다(부활전은 마지막 일반 라운드 바로 앞에만 오므로 아직 뒤에 올 수 있음)
    for (const c of choices(mode, n)) {
      const y = n - c.d - c.e;
      if (y < 2) continue;
      const here = { kind: 'round', x: n, ...c, y };
      for (const [R, rest] of solve(mode, y, p + c.d + c.e, rv, memo, spread)) {
        offer(R + 1, { sec: add(roundTime(mode, n, c.m), rest.sec), sq: c.m * c.m + rest.sq, steps: [here, ...rest.steps] });
      }
    }
    // 패자부활전: 탈락자 p명(2명 이상)이 한 판 → 1명 복귀 → 그 라운드는 반드시 2명으로 끝남 → 결승
    if (rv && p >= 2) {
      const x = n + 1;
      for (const c of choices(mode, x)) {
        const y = x - c.d - c.e;
        if (y !== 2) continue;
        const sec = add(add(oneGame(p), roundTime(mode, x, c.m)), oneGame(2));
        offer(1, { sec, sq: c.m * c.m, steps: [{ kind: 'revive', p, x }, { kind: 'round', x, ...c, y }, { kind: 'final' }] });
      }
    }
  }
  memo.set(key, best);
  return best;
}

const minutes = (sec) => sec.map((s) => Math.round(s / 60));

/**
 * 저녁 계획. 딜러 설정 화면과 ㄴ단계(다시 계산)가 부른다.
 * @param {object} o
 * @param {number} o.n          지금 살아 있는 사람 수(처음이면 참가 인원 5~20)
 * @param {'P'|'D'|'G'|'GP'} o.mode
 * @param {boolean} [o.revive]  패자부활전을 켰나(기본 끔)
 * @param {boolean} [o.reviveUsed] 부활전을 이미 했나(ㄴ단계)
 * @param {number} [o.p]        승부로 떨어져 아직 자리에 있는 사람(ㄴ단계. 탈주한 사람은 빼고 센다)
 * @param {number} [o.elapsedMin] 이미 지난 분(ㄴ단계). 목표 시간에서 뺀다
 * @param {[number, number]} [o.target] 목표 분(주지 않거나 null이면 [60, 90], 12-13 20:29 YS). 주면 0 ≤ 하한 ≤ 상한인 유한한 두 수
 * @param {number} [o.R]        라운드 수를 정했으면(±로 고른 값) 그 수
 * @param {number} [o.spread]   탈락 매치 인원을 고르게 나누는 무게(초, 기본 0 = 아스트라 원안). 위 better() 주석
 * @returns {{ ok: boolean, reason?: string, options: Array, pick: object|null }}
 *   options: 가능한 라운드 수마다 { R, min: [빠름, 기준, 느림], steps }, R 오름차순. pick: 고른 것(R을 줬으면 그 R).
 */
export function planEvening({ n, mode, revive = false, reviveUsed = false, p = 0, elapsedMin = 0, target = null, R = null, spread = 0 }) {
  if (mode === 'GP') return { ok: false, reason: '지니어스식(꼴찌가 상대 지명)은 감옥동 매치와 함께 쓸 수 없습니다. 데스매치 저녁에서 고르세요.', options: [], pick: null };
  // R4(G-1214-025258): 방식은 문자열 'P'·'D'·'G'만. MODES[mode]만 보면 'constructor'·'toString'·'__proto__'나 ['P'] 같은
  // 상속 속성·배열도 통과해 2·3명에서 결승·준결승 예외로 들어갔다. 자기 속성인 문자열만 받는다.
  if (typeof mode !== 'string' || !Object.hasOwn(MODES, mode)) return { ok: false, reason: `모르는 방식: ${String(mode)}`, options: [], pick: null };
  // 입력 범위(아스트라 G-1214-023059 R1): 사람 수는 정수만, 앱이 받는 최대 20명. 범위 밖이면 2.5명 부활전이나 21명 계획 같은
  // 말이 안 되는 계획을 내지 않고 까닭과 함께 거절한다. 탈주한 사람을 p에서 빼는 일은 부르는 쪽(딜러 진행)의 몫이다.
  const bad = (reason) => ({ ok: false, reason, options: [], pick: null });
  // R3(G-1214-024409): 정수가 아님과 2명 미만을 나눠 알린다(3.5명을 "2명보다 적다"고 하지 않게)
  if (!Number.isInteger(n)) return bad('살아 있는 사람 수는 정수여야 합니다.');
  if (n < 2) return bad('살아 있는 사람이 2명보다 적습니다.');
  if (n > MAX_PLAYERS) return bad(`살아 있는 사람이 ${MAX_PLAYERS}명보다 많습니다.`);
  if (!Number.isInteger(p) || p < 0) return bad('떨어진 사람 수(p)는 0 이상의 정수여야 합니다.');
  if (n + p > MAX_PLAYERS) return bad(`살아 있는 사람과 떨어진 사람을 합해 ${MAX_PLAYERS}명보다 많습니다.`);
  if (!Number.isFinite(elapsedMin) || elapsedMin < 0) return bad('지난 시간(분)은 0 이상이어야 합니다.');
  if (R != null && (!Number.isInteger(R) || R < 0)) return bad('라운드 수는 0 이상의 정수여야 합니다.');
  if (!Number.isFinite(spread) || spread < 0) return bad('고르게 나누는 무게(spread)는 0 이상이어야 합니다.');
  // 연동 참고(G-1214-025258): 부활 두 칸은 참/거짓만. 문자열 'false'가 참으로 읽혀 부활전이 끼던 것을 막는다.
  if (typeof revive !== 'boolean' || typeof reviveUsed !== 'boolean') return bad('패자부활전 켬(revive)과 이미 함(reviveUsed)은 참/거짓이어야 합니다.');
  // R2(G-1214-024409): 목표 시간을 밖에서 받을 때. 주지 않으면 기본 60~90분, 주면 [하한, 상한]이 유한하고 0 ≤ 하한 ≤ 상한이어야 한다.
  // (null이면 예외가 나고, 빈 배열·거꾸로 된 구간은 엉뚱한 추천이 나오던 것을 막는다. 지난 분을 뺀 남은 구간이 음수인 것은 정상이다.)
  if (target == null) target = DEFAULT_TARGET;
  // R2a(G-1214-025258): every()는 비어 있는 칸([, 90], new Array(2))을 건너뛰므로 두 칸을 따로 본다.
  // 수치 한계: 1e308분처럼 유한해도 초로 바꾸면 무한대가 되는 값은 비교가 틀어지므로 초로 바꾼 값도 유한해야 한다(상한을 정하지는 않음).
  if (!Array.isArray(target) || target.length !== 2 || !Number.isFinite(target[0]) || !Number.isFinite(target[1])
    || target[0] < 0 || target[0] > target[1] || !Number.isFinite(target[1] * 60)) {
    return bad('목표 시간은 [하한, 상한] 분이고 0 ≤ 하한 ≤ 상한이어야 합니다.');
  }
  const best = solve(mode, n, p, revive && !reviveUsed, new Map(), spread);
  const options = [...best.entries()].sort((a, b) => a[0] - b[0]).map(([r, v]) => ({ R: r, min: minutes(v.sec), sec: v.sec, steps: v.steps }));
  // 준결승: 지금 3명이 남았는데 이 방식으로는 라운드를 만들 수 없을 때(P는 감옥동 3명이 안 되고, D는 짝을 지으면 생존 확정이 없음).
  // 12-13 20:29 YS의 탈주 ㄱ-2 "생존자가 나올 수 없으면 게임을 멈추고 남은 인원에 맞는 라운드로(3명이면 준결승·결승)".
  // 메인 매치 3명에서 꼴찌 1명만 바로 탈락하고 탈락 매치 없이 2명이 결승으로 간다(m=0, e=0, semi 표시).
  // 탈주로 3명이 됐을 때(ㄴ단계)만 쓰고, 처음 계획 안에서 3명이 남는 길은 만들지 않는다(그러면 5명부터 계획이 달라지므로
  // 아스트라 표와 맞추려고 solve 안에는 넣지 않았다).
  // 부활전이 아직 남아 있으면 쓰지 않는다: 그때 길이 없으면 부활전을 건너뛸지 YS가 정할 일이라(아스트라 D7, 12-14 여쭘)
  // "갈 길 없음"으로 돌려 딜러가 멈추고 묻게 둔다.
  if (!options.length && n === 3 && !(revive && !reviveUsed)) {
    const sec = add(oneGame(3), oneGame(2));
    options.push({ R: 1, min: minutes(sec), sec, steps: [{ kind: 'round', x: 3, d: 1, m: 0, e: 0, y: 2, semi: true }, { kind: 'final' }] });
  }
  if (!options.length) {
    return { ok: false, reason: `${n}명으로는 이 방식(${MODES[mode].name}${revive && !reviveUsed ? ', 패자부활전 켬' : ''})으로 결승 2명까지 갈 길이 없습니다.`, options, pick: null };
  }
  if (R != null) {
    const pick = options.find((o) => o.R === R) || null;
    return pick ? { ok: true, options, pick } : { ok: false, reason: `${R}라운드로는 갈 수 없습니다. 가능한 라운드 수: ${options.map((o) => o.R).join(', ')}`, options, pick: null };
  }
  // 목표 시간(남은 분)에 가장 맞는 라운드 수. 분은 초로 비교한다(반올림 전 값).
  const lo = (target[0] - elapsedMin) * 60, hi = (target[1] - elapsedMin) * 60, mid = (lo + hi) / 2;
  const gap = (s) => (s < lo ? lo - s : s > hi ? s - hi : 0);
  const pick = options.slice().sort((a, b) => gap(a.sec[1]) - gap(b.sec[1]) || Math.abs(a.sec[1] - mid) - Math.abs(b.sec[1] - mid) || a.sec[2] - b.sec[2] || a.R - b.R)[0];
  return { ok: true, options, pick };
}
