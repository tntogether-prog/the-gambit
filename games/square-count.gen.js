// 네모 세기 문제 생성기. 게임마다 새 문제를 만든다(씨앗이 같으면 같은 문제가 나오므로 공용 화면을 새로고침해도 이어진다).
//
// 보통 판: 매뉴얼 부록 28판을 잰 값을 따른다. 숫자 0~5, 빈칸 약 28%, 정답 개수는 판 크기별로 매뉴얼 판의 범위 안.
//          정답이 0개인 함정 문제는 매뉴얼 비율(28판 중 3판)에 맞춰 약 9문제에 1개.
// 큰 판:   방송에 나온 큰 문제를 본뜬 것. 계단 모양 덩어리 세 개가 옆으로 이어진 판이고(덩어리 사이에는 칸이 없어 직사각형이 걸치지 못한다),
//          대부분 빈칸에 1이나 2가 몇 개 있으며 목표 숫자는 0~2, 정답은 수십~백수십 개다.
//          근거: 방송 판이 "삼각형처럼 블록을 쌓은 덩어리 세 개"였다는 사용자 기억, 연습 사이트의 "울퉁불퉁한 모양, 판 밖은 네모에 못 들어감,
//          빈 판은 1이 몇 개 있고 목표 0~2, 방송 2번 판 정답 114개" 설명. 방송 판의 실제 배치는 확인하지 못했다.
// 2×2 판은 너무 쉬워서 본게임에 쓰지 않고 규칙 안내의 예시로만 보여 준다.
//
// 칸 값: 숫자(0은 빈칸) 또는 null(판 밖, 칸이 없는 곳). 직사각형은 null을 하나도 포함하지 않아야 한다.

/**
 * 보통 판의 단계. share는 "게임이 끝나는 데 필요한 최소 문제 수"(통과 인원 × 통과에 필요한 정답 수) 가운데 그 단계가 차지하는 몫이다.
 * 인원이 적어 게임이 짧으면 단계도 짧아져서, 적은 인원으로도 큰 판까지 나온다. 마지막 단계는 끝까지 이어진다.
 */
export const STAGES = [
  { rows: 3, cols: 3, min: 1, max: 4, share: 0.15 },
  { rows: 4, cols: 4, min: 2, max: 12, share: 0.3 },
  { rows: 4, cols: 5, min: 3, max: 16, share: 0.3 },
  { rows: 5, cols: 6, min: 5, max: 30, share: null },
];

/** 큰 판. 뒤로 갈수록 커진다. k는 계단 덩어리의 한 변(칸 수), min~max는 정답 개수 범위. rows·cols는 네모난 큰 판(bigStyle 'rect')일 때의 크기. */
export const BIG = [
  { k: 4, rows: 6, cols: 6, min: 30, max: 70 },
  { k: 5, rows: 7, cols: 7, min: 60, max: 120 },
  { k: 5, rows: 8, cols: 8, min: 100, max: 160 },
];

const BLANK_RATE = 0.28;        // 매뉴얼 28판의 빈칸 비율
const TRAP_RATE = 3 / 28;       // 매뉴얼 28판 가운데 정답 0개인 판의 비율

/**
 * 인원에 맞춘 출제 계획. minQuestions = 통과 인원 × 통과에 필요한 정답 수.
 * ramp: 단계가 끝나는 문제 번호 목록(마지막 단계는 끝까지). bigEvery: 몇 문제마다 큰 판을 낼지.
 * 예) 17명 개인전(최소 18문제): 3×3 1~3번, 4×4 4~8번, 4×5 9~13번, 5×6 14번부터, 큰 판 6문제마다.
 *     2명(최소 2문제): 3×3 1번, 4×4 2번, 큰 판 3번.
 */
export function planFor(minQuestions) {
  const m = Math.max(1, Math.floor(minQuestions) || 1);
  let end = 0;
  const ramp = STAGES.filter((s) => s.share !== null).map((s) => (end += Math.max(1, Math.round(m * s.share))));
  return { ramp, bigEvery: Math.max(3, Math.ceil(m / 3)) };
}
const DEFAULT_PLAN = planFor(18);

/** 직사각형마다 합을 구해 "합 → 개수"로 모은다. 판 밖(null)을 포함하는 직사각형은 세지 않는다. */
export function sumCounts(grid) {
  const R = grid.length, C = grid[0].length;
  const pre = Array.from({ length: R + 1 }, () => new Array(C + 1).fill(0));
  const out = Array.from({ length: R + 1 }, () => new Array(C + 1).fill(0));
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    pre[r + 1][c + 1] = (grid[r][c] || 0) + pre[r][c + 1] + pre[r + 1][c] - pre[r][c];
    out[r + 1][c + 1] = (grid[r][c] === null ? 1 : 0) + out[r][c + 1] + out[r + 1][c] - out[r][c];
  }
  const counts = new Map();
  for (let r1 = 0; r1 < R; r1++) for (let r2 = r1 + 1; r2 <= R; r2++) {
    for (let c1 = 0; c1 < C; c1++) for (let c2 = c1 + 1; c2 <= C; c2++) {
      if (out[r2][c2] - out[r1][c2] - out[r2][c1] + out[r1][c1]) continue;
      const s = pre[r2][c2] - pre[r1][c2] - pre[r2][c1] + pre[r1][c1];
      counts.set(s, (counts.get(s) || 0) + 1);
    }
  }
  return counts;
}

const fill = (rng, rows, cols, blankRate, values) =>
  Array.from({ length: rows }, () => Array.from({ length: cols }, () => (rng.next() < blankRate ? 0 : rng.pick(values))));

/** 문제 번호가 큰 판 차례인지, 맞다면 몇 번째 큰 판인지(0부터). 아니면 -1. */
export function bigIndex(no, bigEvery) {
  return bigEvery > 0 && no % bigEvery === 0 ? Math.min(BIG.length - 1, no / bigEvery - 1) : -1;
}

function normalBoard(rng, no, ramp) {
  const at = ramp.findIndex((end) => no <= end);
  const stage = STAGES[at === -1 ? STAGES.length - 1 : at];
  const trap = no > 1 && rng.next() < TRAP_RATE;
  let best = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const grid = fill(rng, stage.rows, stage.cols, BLANK_RATE, [1, 2, 3, 4, 5]);
    const counts = sumCounts(grid);
    const total = grid.flat().reduce((a, b) => a + b, 0);
    if (trap) {                                       // 만들 수 없는 합을 목표로 준다
      const missing = [total + 1];                    // 판 전체 합보다 1 큰 수(매뉴얼 9번, 23번 판의 방식)
      for (let t = 1; t <= total; t++) if (!counts.has(t)) missing.push(t);
      return { grid, target: rng.pick(missing), kind: 'trap' };
    }
    const fit = [...counts].filter(([sum, n]) => sum >= 1 && n >= stage.min && n <= stage.max).map(([sum]) => sum);
    if (fit.length) return { grid, target: rng.pick(fit), kind: 'num' };
    if (!best) {                                      // 범위에 드는 목표가 없으면 가장 가까운 것을 기억해 둔다
      const near = [...counts].filter(([sum]) => sum >= 1).sort((a, b) => Math.abs(a[1] - stage.min) - Math.abs(b[1] - stage.min))[0];
      if (near) best = { grid, target: near[0], kind: 'num' };
    }
  }
  return best || { grid: fill(rng, stage.rows, stage.cols, 0, [1, 2, 3, 4, 5]), target: 1, kind: 'num' };
}

/**
 * 계단 모양 덩어리(블록을 직각삼각형처럼 쌓은 모양). k줄이고 줄마다 한 칸씩 늘거나 준다.
 * corner: 직각이 놓이는 모서리. 0 왼쪽 아래, 1 오른쪽 아래, 2 왼쪽 위, 3 오른쪽 위.
 */
export function staircase(k, corner) {
  return Array.from({ length: k }, (_, r) => Array.from({ length: k }, (_, c) => {
    const len = corner < 2 ? r + 1 : k - r;
    return corner % 2 === 0 ? c < len : c >= k - len;
  }));
}

/**
 * 계단 덩어리 세 개가 옆으로 이어진 판 모양(◣ ◥ ◣). k줄, 2k+3칸 너비. true가 칸이 있는 곳.
 * 첫째와 둘째는 맞물리되 사이에 비스듬히 한 칸씩 비우고, 둘째와 셋째 사이는 한 줄을 비워서 덩어리끼리 닿지 않게 한다.
 * 그래서 어떤 직사각형도 두 덩어리에 걸치지 못하고, 정답은 덩어리별 개수의 합이 된다(여럿이 나눠 셀 수 있다).
 * 좌우나 위아래로 뒤집은 모양도 나온다.
 */
export function chunkShape(rng, k) {
  const cols = 2 * k + 3;
  let shape = Array.from({ length: k }, (_, r) => Array.from({ length: cols }, (_, c) =>
    c <= r                                   // 첫째 덩어리 ◣: 0 ~ r번 칸
    || (c >= r + 2 && c <= k + 1)            // 둘째 덩어리 ◥: r+2 ~ k+1번 칸 (r+1번 칸이 비스듬한 틈)
    || (c >= k + 3 && c <= k + 3 + r)));     // 셋째 덩어리 ◣: k+3번 칸부터 (k+2번 줄이 틈)
  if (rng.next() < 0.5) shape = shape.map((row) => row.slice().reverse());   // 좌우 뒤집기
  if (rng.next() < 0.5) shape = shape.slice().reverse();                     // 위아래 뒤집기
  return shape;
}

/** 큰 판을 만든다. 목표 0~2에서 정답 개수가 범위에 드는 판이 나올 때까지 다시 채운다. */
function bigBoard(rng, spec, style) {
  let best = null, bestGap = Infinity;
  for (let attempt = 0; attempt < 400; attempt++) {
    let grid;
    if (style === 'rect') grid = fill(rng, spec.rows, spec.cols, 0.6 + rng.next() * 0.3, [1, 1, 1, 2, 2, 3]);
    else {
      const blank = 0.7 + rng.next() * 0.26;                                   // 대부분 빈칸
      grid = chunkShape(rng, spec.k).map((row) => row.map((on) => (on ? (rng.next() < blank ? 0 : rng.pick([1, 1, 1, 2])) : null)));
    }
    const counts = sumCounts(grid);
    const fit = [0, 1, 2].filter((t) => (counts.get(t) || 0) >= spec.min && (counts.get(t) || 0) <= spec.max);
    if (fit.length) return { grid, target: rng.pick(fit), kind: 'big' };
    for (const t of [0, 1, 2]) {
      const n = counts.get(t) || 0;
      const gap = n < spec.min ? spec.min - n : n - spec.max;
      if (gap < bestGap) { bestGap = gap; best = { grid, target: t, kind: 'big' }; }
    }
  }
  return best;
}

/**
 * no번째(1부터) 문제를 만든다. rng는 게임 상태에 저장되는 난수기다.
 * ramp·bigEvery는 planFor가 인원에 맞춰 정한 값이고, bigStyle은 큰 판의 모양('chunks' 계단 덩어리 셋, 'rect' 네모난 판)이다.
 */
export function makeQuestion(rng, no, { ramp = DEFAULT_PLAN.ramp, bigEvery = DEFAULT_PLAN.bigEvery, bigStyle = 'chunks' } = {}) {
  const bi = bigIndex(no, bigEvery);
  const board = bi >= 0 ? bigBoard(rng, BIG[bi], bigStyle) : normalBoard(rng, no, ramp);
  return { n: no, ...board };
}
