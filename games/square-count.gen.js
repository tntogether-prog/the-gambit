// 네모 세기 문제 생성기. 게임마다 새 문제를 만든다(씨앗이 같으면 같은 문제가 나오므로 공용 화면을 새로고침해도 이어진다).
//
// 보통 판: 매뉴얼 부록 28판을 잰 값을 따른다. 숫자 0~5, 빈칸 약 28%, 정답 개수는 판 크기별로 매뉴얼 판의 범위 안.
//          정답이 0개인 함정 문제는 매뉴얼 비율(28판 중 3판)에 맞춰 약 9문제에 1개.
// 큰 판:   방송에 나온 큰 문제를 본뜬 것. 빈칸이 많은 큰 판에 목표 숫자 0~2를 주어 정답이 수십~백수십 개가 된다.
//          (방송 2번 판의 정답이 114개였다는 연습 사이트 설명과 사용자 기억을 근거로 범위를 잡았다. 판 크기와 범위는 아래 표에서 바꿀 수 있다.)
// 2×2 판은 너무 쉬워서 본게임에 쓰지 않고 규칙 안내의 예시로만 보여 준다.

/** 보통 판의 문제 번호(1부터) 구간별 크기와 정답 개수 범위. */
export const RAMP = [
  { upTo: 3, rows: 3, cols: 3, min: 1, max: 4 },
  { upTo: 8, rows: 4, cols: 4, min: 2, max: 12 },
  { upTo: 13, rows: 4, cols: 5, min: 3, max: 16 },
  { upTo: Infinity, rows: 5, cols: 6, min: 5, max: 30 },
];

/** 큰 판. bigEvery번째 문제마다 하나씩 나오고 뒤로 갈수록 커진다. */
export const BIG = [
  { rows: 6, cols: 6, min: 30, max: 70 },
  { rows: 7, cols: 7, min: 60, max: 120 },
  { rows: 8, cols: 8, min: 100, max: 160 },
];

const BLANK_RATE = 0.28;        // 매뉴얼 28판의 빈칸 비율
const TRAP_RATE = 3 / 28;       // 매뉴얼 28판 가운데 정답 0개인 판의 비율

/** 직사각형마다 합을 구해 "합 → 개수"로 모은다. */
export function sumCounts(grid) {
  const R = grid.length, C = grid[0].length;
  const pre = Array.from({ length: R + 1 }, () => new Array(C + 1).fill(0));
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) pre[r + 1][c + 1] = grid[r][c] + pre[r][c + 1] + pre[r + 1][c] - pre[r][c];
  const counts = new Map();
  for (let r1 = 0; r1 < R; r1++) for (let r2 = r1 + 1; r2 <= R; r2++) {
    for (let c1 = 0; c1 < C; c1++) for (let c2 = c1 + 1; c2 <= C; c2++) {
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

function normalBoard(rng, no) {
  const stage = RAMP.find((s) => no <= s.upTo);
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

function bigBoard(rng, spec) {
  let best = null, bestGap = Infinity;
  for (let attempt = 0; attempt < 300; attempt++) {
    const grid = fill(rng, spec.rows, spec.cols, 0.6 + rng.next() * 0.3, [1, 1, 1, 2, 2, 3]);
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

/** no번째(1부터) 문제를 만든다. rng는 게임 상태에 저장되는 난수기다. */
export function makeQuestion(rng, no, { bigEvery = 6 } = {}) {
  const bi = bigIndex(no, bigEvery);
  const board = bi >= 0 ? bigBoard(rng, BIG[bi]) : normalBoard(rng, no);
  return { n: no, ...board };
}
