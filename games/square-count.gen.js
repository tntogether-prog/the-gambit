// 네모 세기 문제 생성기. 게임마다 새 문제를 만든다(씨앗이 같으면 같은 문제가 나오므로 공용 화면을 새로고침해도 이어진다).
//
// 출제 원칙(사용자 결정 2026-12-05): 이 게임은 하나씩 세는 노동이 아니라 "구조를 찾으면 곱셈 몇 번으로 끝나는" 풀이법이 있어야 한다.
// 그래서 숫자가 빽빽한 판(더해 보는 수밖에 없는 판)은 앞쪽 몸풀기로만 쓰고, 그 뒤로는 아래의 "구조가 있는 판"을 돌아가며 낸다.
//
// 몸풀기: 3×3, 4×4 숫자판. 매뉴얼 부록 28판을 잰 값을 따른다(숫자 0~5, 빈칸 약 28%, 정답이 0개인 함정은 약 9문제에 1개).
// 구조가 있는 판(KINDS 순서로 돈다. 판 크기는 LEVELS의 단계를 따르고, 어느 문제에 몇 단계를 낼지는 levelIndex가 정한다):
//   'ones'   1 가득 판. 1로 찬 판에 구멍(칸이 없는 곳)이 몇 개 있다. 목표 T = 넓이가 T인 직사각형.
//            풀이: 넓이가 T가 되는 모양(세로×가로)마다 놓을 자리 수를 곱셈으로 구하고, 구멍을 덮는 자리를 뺀다.
//   'sparse' 곱셈 판. 넓은 빈칸에 숫자가 몇 개 있다. 풀이: 합이 목표가 되는 숫자 묶음마다,
//            다른 숫자를 건드리지 않고 왼쪽·오른쪽·위·아래로 늘릴 수 있는 가짓수를 곱한다. 이 곱셈이 딱 맞아떨어지는 판만 낸다.
//   'neg'    음수 판. 3×3, 3×4, 4×4에 −8~8, 목표 0. 방송에 나온 유형이고 작아서 남겨 두었다(곱셈 풀이는 없다).
//   'blobs'  덩어리 판. 숫자 없는 칸 덩어리 세 개가 길목으로 이어지고 목표는 0이다. 풀이: 덩어리마다 따로 세어 더한다
//            (꽉 찬 a×b 안의 직사각형은 a(a+1)/2 × b(b+1)/2개). 0단계와 1단계는 방송처럼 길목이 1이 적힌 칸 하나로 막혀 있고,
//            다음부터는 길목이 두 칸이 되어 한 칸만 1로 막힌다. 뚫린 칸으로는 한 줄짜리 직사각형만 지나가므로
//            (왼쪽으로 늘릴 수 있는 가짓수) × (오른쪽으로 늘릴 수 있는 가짓수)를 더한다.
//   'same'   같은 숫자 묶음 판. 3×3 묶음 세 개가 ㄱ자로 놓이고 묶음마다 한 가지 숫자로 차 있다. 묶음 사이는 1이 세 칸 깔린 길목이다.
//            풀이: 묶음 안에서는 넓이가 (목표 ÷ 그 숫자)인 모양을 세고, 길목을 지나는 것은 줄 수별로 따진다. 방송에는 없던 유형이다.
// 방송 판(사용자가 보내 준 화면)으로 정답 계산을 검산해 두었다: 숫자 묶음 판 6개, 음수 판 8개, 덩어리 판 114개(tests/logic.test.js).
// 방송에 나온 "서로 다른 숫자 1~9 묶음 + 목표보다 1 큰 길목" 판은 묶음 셋을 따로 더해 보는 문제라서 뺐다(사용자 결정).
// 2×2 판은 너무 쉬워서 본게임에 쓰지 않고 규칙 안내의 예시로만 보여 준다.
//
// 칸 값: 숫자(0은 빈칸, 음수도 있다) 또는 null(판 밖, 칸이 없는 곳). 직사각형은 null을 하나도 포함하지 않아야 한다.
// 구조가 있는 판은 풀이(how)를 함께 만든다: [{ tag, label, expr, n }]. n을 모두 더하면 정답이다(테스트가 확인한다).
// tag는 그 줄이 무엇을 센 것인지(shape, nums, blob, gate, in, cross)이고, 화면에는 label과 expr만 나온다.

/** 몸풀기 판. min~max는 정답 개수 범위(매뉴얼 판의 범위). */
export const STAGES = [
  { rows: 3, cols: 3, min: 1, max: 4 },
  { rows: 4, cols: 4, min: 2, max: 12 },
];

/** 구조가 있는 판이 나오는 순서. */
export const KINDS = ['ones', 'sparse', 'neg', 'blobs', 'same'];

/**
 * 유형별 크기와 정답 개수 범위. 배열의 첫째가 0단계(가장 쉬움), 둘째가 1단계, 그다음이 2단계, 3단계다.
 * 어느 문제에 몇 단계를 낼지는 아래의 levelIndex가 정한다.
 * 0단계는 사용자가 직접 풀어 본 뒤(12/06) "1단계도 빡세다"고 해서 새로 넣은 것이다. 같은 숫자 묶음 판은 판 모양이 하나뿐이라 0단계도 7×7이고 정답만 적다.
 */
export const LEVELS = {
  ones: [
    { rows: 3, cols: 4, holes: 1, targets: [2, 3, 4], min: 4, max: 17 },
    { rows: 4, cols: 5, holes: 1, targets: [4, 6], min: 7, max: 23 },
    { rows: 5, cols: 6, holes: 2, targets: [6, 8], min: 15, max: 40 },
    { rows: 6, cols: 7, holes: 2, targets: [8, 12], min: 20, max: 60 },
  ],
  sparse: [
    { rows: 3, cols: 5, nums: 2, targets: [1, 2, 3], min: 15, max: 27 },
    { rows: 4, cols: 6, nums: 3, targets: [2, 3], min: 25, max: 70 },
    { rows: 5, cols: 7, nums: 4, targets: [2, 3, 4], min: 50, max: 130 },
    { rows: 6, cols: 8, nums: 5, targets: [3, 4, 5], min: 90, max: 240 },
  ],
  neg: [{ rows: 3, cols: 3, min: 3, max: 5 }, { rows: 3, cols: 4, min: 5, max: 8 }, { rows: 4, cols: 4, min: 7, max: 11 }],
  blobs: [
    { rows: 4, width: 6, open: false, min: 20, max: 50 },       // width: 세 덩어리의 너비 합(길목 2칸은 따로)
    { rows: 5, width: 8, open: false, min: 60, max: 100 },
    { rows: 5, width: 8, open: true, min: 80, max: 130 },
    { rows: 6, width: 9, open: true, min: 120, max: 180 },
  ],
  same: [{ min: 10, max: 13 }, { min: 10, max: 20 }, { min: 18, max: 32 }],
};

/**
 * 단계 순서(사용자 결정 12/06). 처음 LEVEL_RISE바퀴는 0단계 → 1단계 → 2단계로 한 바퀴에 한 단계씩 올라간다.
 * 그 뒤로는 LEVEL_LOOP를 되풀이한다. 끝까지 3단계만 나오면 뒤에 남은 사람들이 풀 수 없어서,
 * 1단계를 가장 많이, 0단계와 2단계를 그다음으로, 3단계를 가장 적게 섞었다(열 문제에 1단계 5, 0단계 2, 2단계 2, 3단계 1).
 * 다섯 유형이 순서대로 돌기 때문에 3단계 자리는 1 가득 판에 온다.
 */
export const LEVEL_RISE = 3;
export const LEVEL_LOOP = [1, 0, 1, 2, 1, 3, 1, 0, 1, 2];

/** idx번째(0부터) 구조가 있는 판의 단계(0부터). kinds는 한 바퀴에 도는 유형 수. 그 유형에 없는 단계면 그 유형의 가장 높은 단계를 낸다. */
export function levelIndex(kind, idx, kinds = KINDS.length) {
  const rise = LEVEL_RISE * kinds;
  const want = idx < rise ? Math.floor(idx / kinds) : LEVEL_LOOP[(idx - rise) % LEVEL_LOOP.length];
  return Math.min(LEVELS[kind].length - 1, want);
}

const BLANK_RATE = 0.28;        // 매뉴얼 28판의 빈칸 비율
const TRAP_RATE = 3 / 28;       // 매뉴얼 28판 가운데 정답 0개인 판의 비율

/**
 * 인원에 맞춘 출제 계획. minQuestions = 통과 인원 × 통과에 필요한 정답 수.
 * ramp: 몸풀기 단계가 끝나는 문제 번호 [3×3의 끝, 4×4의 끝]. 그 뒤로는 구조가 있는 판만 나온다.
 * 예) 17명(최소 18문제): 3×3 1~3번, 4×4 4~6번, 7번부터 1 가득 → 곱셈 → 음수 → 덩어리 → 같은 숫자 묶음 순으로 되풀이
 *     (7~11번 0단계, 12~16번 1단계, 17~21번 2단계, 22번부터는 LEVEL_LOOP대로 섞는다).
 *     6명(최소 6문제): 3×3 1번, 4×4 2번, 3번부터. 2명: 3×3 1번, 2번부터.
 */
export function planFor(minQuestions) {
  const m = Math.max(1, Math.floor(minQuestions) || 1);
  const warm = Math.max(1, Math.round(m * 0.15));
  return { ramp: [warm, warm + (m >= 4 ? warm : 0)] };
}
const DEFAULT_PLAN = planFor(18);

/** 구조가 있는 판 가운데 몇 번째인지(0부터). 몸풀기 문제면 -1. */
export function kindIndex(no, ramp = DEFAULT_PLAN.ramp) {
  return no > ramp[1] ? no - ramp[1] - 1 : -1;
}

/** 합과 "판 밖 칸 수"의 누적 표. 직사각형 하나의 합을 바로 구하는 데 쓴다. */
function tables(grid) {
  const R = grid.length, C = grid[0].length;
  const pre = Array.from({ length: R + 1 }, () => new Array(C + 1).fill(0));
  const out = Array.from({ length: R + 1 }, () => new Array(C + 1).fill(0));
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    pre[r + 1][c + 1] = (grid[r][c] || 0) + pre[r][c + 1] + pre[r + 1][c] - pre[r][c];
    out[r + 1][c + 1] = (grid[r][c] === null ? 1 : 0) + out[r][c + 1] + out[r + 1][c] - out[r][c];
  }
  return { R, C, pre, out };
}

/** 판 안의 직사각형을 모두 훑는다. fn(r1, c1, r2, c2, 합). 판 밖(null)을 포함하는 것은 건너뛴다. */
function eachRect(grid, fn) {
  const { R, C, pre, out } = tables(grid);
  for (let r1 = 0; r1 < R; r1++) for (let r2 = r1 + 1; r2 <= R; r2++) {
    for (let c1 = 0; c1 < C; c1++) for (let c2 = c1 + 1; c2 <= C; c2++) {
      if (out[r2][c2] - out[r1][c2] - out[r2][c1] + out[r1][c1]) continue;
      fn(r1, c1, r2 - 1, c2 - 1, pre[r2][c2] - pre[r1][c2] - pre[r2][c1] + pre[r1][c1]);
    }
  }
}

/** 직사각형마다 합을 구해 "합 → 개수"로 모은다. */
export function sumCounts(grid) {
  const counts = new Map();
  eachRect(grid, (r1, c1, r2, c2, s) => counts.set(s, (counts.get(s) || 0) + 1));
  return counts;
}

/** 합이 target인 직사각형 목록. { r1, c1, r2, c2 } (0부터 세는 줄·칸 번호). */
function rectsWithSum(grid, target) {
  const list = [];
  eachRect(grid, (r1, c1, r2, c2, s) => { if (s === target) list.push({ r1, c1, r2, c2 }); });
  return list;
}

const cellName = (r, c) => String.fromCharCode(65 + c) + (r + 1);
/** 숫자 뒤에 붙는 조사. 2, 4, 5, 9로 끝나면 받침 없이 읽히므로 '를', 나머지는 '을'. */
const eulReul = (n) => ([2, 4, 5, 9].includes(Math.abs(n) % 10) ? '를' : '을');
const gwaWa = (n) => ([2, 4, 5, 9].includes(Math.abs(n) % 10) ? '와' : '과');
const total = (how) => how.reduce((a, p) => a + p.n, 0);
const fill = (rng, rows, cols, blankRate, values) =>
  Array.from({ length: rows }, () => Array.from({ length: cols }, () => (rng.next() < blankRate ? 0 : rng.pick(values))));

// ───────────────────────── 몸풀기 판 ─────────────────────────
function normalBoard(rng, no, stage) {
  const trap = no > 1 && rng.next() < TRAP_RATE;
  let best = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const grid = fill(rng, stage.rows, stage.cols, BLANK_RATE, [1, 2, 3, 4, 5]);
    const counts = sumCounts(grid);
    const sum = grid.flat().reduce((a, b) => a + b, 0);
    if (trap) {                                       // 만들 수 없는 합을 목표로 준다
      const missing = [sum + 1];                      // 판 전체 합보다 1 큰 수(매뉴얼 9번, 23번 판의 방식)
      for (let t = 1; t <= sum; t++) if (!counts.has(t)) missing.push(t);
      return { grid, target: rng.pick(missing), kind: 'trap' };
    }
    const fit = [...counts].filter(([s, n]) => s >= 1 && n >= stage.min && n <= stage.max).map(([s]) => s);
    if (fit.length) return { grid, target: rng.pick(fit), kind: 'num' };
    if (!best) {                                      // 범위에 드는 목표가 없으면 가장 가까운 것을 기억해 둔다
      const near = [...counts].filter(([s]) => s >= 1).sort((a, b) => Math.abs(a[1] - stage.min) - Math.abs(b[1] - stage.min))[0];
      if (near) best = { grid, target: near[0], kind: 'num' };
    }
  }
  return best || { grid: fill(rng, stage.rows, stage.cols, 0, [1, 2, 3, 4, 5]), target: 1, kind: 'num' };
}

/**
 * 조건에 맞는 판이 나올 때까지 다시 만든다. make()는 판({ grid, target, kind, how? })이나 null(조건에 안 맞음)을 돌려준다.
 * answerOf(판)이 범위에 들면 그 판을 쓴다. 끝까지 안 나오면 범위에 가장 가까웠던 판을 쓴다.
 */
function retry(spec, tries, make, answerOf) {
  let best = null, bestGap = Infinity;
  for (let attempt = 0; attempt < tries; attempt++) {
    const board = make();
    if (!board) continue;
    const answer = answerOf(board);
    if (answer >= spec.min && answer <= spec.max) return board;
    const gap = answer < spec.min ? spec.min - answer : answer - spec.max;
    if (gap < bestGap) { bestGap = gap; best = board; }
  }
  return best;
}

// ───────────────────────── 1 가득 판 ─────────────────────────
/**
 * 1 가득 판의 풀이. 구멍은 빈칸(0)이다(2026-12-11 실전 뒤: 비어 보이는 칸은 모두 0으로 센다).
 * 넓이가 target인 모양(세로×가로)마다 "놓을 자리 수 − 빈칸을 덮는 자리 수"를 적고,
 * 빈칸을 k개 끼면 합이 넓이보다 k만큼 작으므로 넓이가 target + k인 모양 가운데 빈칸을 딱 k개 낀 자리를 따로 적는다.
 * 칸 값이 null(칸이 없는 곳)인 구멍도 받는다. 그런 구멍을 덮는 자리는 어느 줄에도 세지 않는다(예전 판과 손으로 짠 판의 검산용).
 * clean: 한 자리가 구멍 둘을 한꺼번에 덮는 일이 없는지(없어야 구멍마다 따로 빼면 된다).
 */
export function howOnes(grid, target) {
  const R = grid.length, C = grid[0].length;
  const holes = [];
  grid.forEach((row, r) => row.forEach((v, c) => { if (v === null || v === 0) holes.push([r, c, v === null]); }));
  const blanks = holes.filter(([, , off]) => !off).length;
  const how = [];
  let clean = true;
  for (let k = 0; k <= blanks; k++) {                                         // k: 낀 빈칸의 수
    for (let h = 1; h <= R; h++) {
      if ((target + k) % h) continue;
      const w = (target + k) / h;
      if (w > C) continue;
      const covers = holes.map(() => 0);                                      // 구멍마다 그 구멍을 덮는 자리 수
      let fit = 0;
      for (let r = 0; r + h <= R; r++) for (let c = 0; c + w <= C; c++) {
        const hit = holes.map(([y, x]) => y >= r && y < r + h && x >= c && x < c + w);
        hit.forEach((yes, i) => { if (yes) covers[i]++; });
        if (hit.filter(Boolean).length > 1) clean = false;
        if (hit.some((yes, i) => yes && holes[i][2])) continue;               // 칸이 없는 곳을 덮는 자리
        if (hit.filter(Boolean).length === k) fit++;
      }
      if (!fit) continue;
      if (!k) how.push({ tag: 'shape', label: `${h}×${w} 모양`, expr: `${R - h + 1}×${C - w + 1}${covers.filter((n) => n > 0).map((n) => ` − ${n}`).join('')}`, n: fit });
      else how.push({ tag: 'blank', label: `${k > 1 ? `0 ${k}개를` : '0을'} 낀 ${h}×${w} 모양`, expr: '', n: fit });
    }
  }
  return Object.assign(how, { clean });
}

function onesBoard(rng, spec) {
  return retry(spec, 300, () => {
    const grid = Array.from({ length: spec.rows }, () => new Array(spec.cols).fill(1));
    const cells = rng.shuffle(grid.flatMap((row, r) => row.map((_, c) => [r, c])));
    for (const [r, c] of cells.slice(0, spec.holes)) grid[r][c] = 0;
    const target = rng.pick(spec.targets);
    const how = howOnes(grid, target);
    if (!how.clean || how.length < 2 || !how.some((p) => p.expr.includes('−'))) return null;   // 모양이 둘 이상이고, 빈칸 때문에 빼는 것이 있어야 한다
    return { grid, target, kind: 'ones', how: how.slice() };
  }, (b) => total(b.how));
}

// ───────────────────────── 곱셈 판 ─────────────────────────
/**
 * 곱셈 판의 풀이. 합이 target인 직사각형을 "품고 있는 숫자 묶음"별로 나누고, 묶음마다 왼쪽×오른쪽×위×아래로 늘릴 수 있는 가짓수를 곱한다.
 * clean: 모든 묶음에서 그 곱이 실제 개수와 같은지. (대각선 쪽에 걸리는 숫자가 있으면 곱이 실제보다 커진다. 그런 판은 내지 않는다.)
 */
export function howSparse(grid, target) {
  const R = grid.length, C = grid[0].length;
  const groups = new Map();
  for (const x of rectsWithSum(grid, target)) {
    const inside = [];
    for (let r = x.r1; r <= x.r2; r++) for (let c = x.c1; c <= x.c2; c++) if (grid[r][c]) inside.push([r, c]);
    const key = inside.map(([r, c]) => cellName(r, c)).join('+');
    if (!groups.has(key)) groups.set(key, { cells: inside, n: 0 });
    groups.get(key).n++;
  }
  const only = (cells, r1, c1, r2, c2) => {             // 그 범위에 든 숫자가 정확히 이 묶음뿐인지
    if (r1 < 0 || c1 < 0 || r2 >= R || c2 >= C) return false;
    let count = 0;
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (grid[r][c]) count++;
    return count === cells.length;
  };
  const how = [];
  let clean = true;
  for (const g of groups.values()) {
    const rs = g.cells.map(([r]) => r), cs = g.cells.map(([, c]) => c);
    const r1 = Math.min(...rs), r2 = Math.max(...rs), c1 = Math.min(...cs), c2 = Math.max(...cs);
    const ways = (step) => { let k = 0; while (step(k + 1)) k++; return k + 1; };
    const left = ways((k) => only(g.cells, r1, c1 - k, r2, c2));
    const right = ways((k) => only(g.cells, r1, c1, r2, c2 + k));
    const up = ways((k) => only(g.cells, r1 - k, c1, r2, c2));
    const down = ways((k) => only(g.cells, r1, c1, r2 + k, c2));
    if (left * right * up * down !== g.n) clean = false;
    const label = g.cells.length === 1 ? `${cellName(...g.cells[0])}의 ${grid[g.cells[0][0]][g.cells[0][1]]}만`
      : `${g.cells.map(([r, c]) => `${cellName(r, c)}의 ${grid[r][c]}`).join(', ')}${eulReul(grid[g.cells[g.cells.length - 1][0]][g.cells[g.cells.length - 1][1]])} 함께`;
    how.push({ tag: 'nums', label, expr: `${left}×${right}×${up}×${down}`, n: g.n });
  }
  return Object.assign(how, { clean });
}

function sparseBoard(rng, spec) {
  return retry(spec, 1500, () => {
    const grid = Array.from({ length: spec.rows }, () => new Array(spec.cols).fill(0));
    const cells = rng.shuffle(grid.flatMap((row, r) => row.map((_, c) => [r, c])));
    for (const [r, c] of cells.slice(0, spec.nums)) grid[r][c] = rng.pick([1, 1, 2, 2, 3]);
    for (const target of rng.shuffle(spec.targets)) {
      const how = howSparse(grid, target);
      if (how.clean && how.length >= 2 && how.length <= 4) return { grid, target, kind: 'sparse', how: how.slice() };
    }
    return null;
  }, (b) => total(b.how));
}

// ───────────────────────── 음수 판 ─────────────────────────
/** 음수 판: 칸마다 −8~8(0 제외), 목표 0. 합이 0이 되는 직사각형을 센다. */
function negBoard(rng, spec) {
  return retry(spec, 3000, () => {
    const grid = Array.from({ length: spec.rows }, () => Array.from({ length: spec.cols }, () => (1 + rng.int(8)) * (rng.next() < 0.45 ? -1 : 1)));
    return { grid, target: 0, kind: 'neg' };
  }, (b) => sumCounts(b.grid).get(0) || 0);
}

// ───────────────────────── 덩어리 판 ─────────────────────────
const tri = (n) => n * (n + 1) / 2;                                          // 길이 n인 줄에서 이어진 구간을 고르는 가짓수. 꽉 찬 a×b 안의 직사각형은 tri(a) × tri(b)개

/**
 * 덩어리 하나(세로줄 lo~hi의 숫자 없는 칸들) 안의 직사각형 수를 곱셈으로 내는 식.
 * 덩어리 안에서 더 늘릴 수 없는 꽉 찬 네모가 하나면 "tri(세로) × tri(가로)", 둘이면 "하나 + 다른 하나 − 겹친 곳".
 * 셋 이상이면 식이 길어져서 만들지 않는다(expr는 빈 문자열). rects는 그 꽉 찬 네모의 수.
 */
function blobFormula(grid, lo, hi) {
  const R = grid.length;
  const full = (r1, c1, r2, c2) => {
    if (r1 < 0 || r2 >= R || c1 < lo || c2 > hi) return false;
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) if (grid[r][c] !== 0) return false;
    return true;
  };
  const max = [];
  for (let r1 = 0; r1 < R; r1++) for (let r2 = r1; r2 < R; r2++) for (let c1 = lo; c1 <= hi; c1++) for (let c2 = c1; c2 <= hi; c2++) {
    if (!full(r1, c1, r2, c2)) continue;
    if (full(r1 - 1, c1, r2, c2) || full(r1, c1, r2 + 1, c2) || full(r1, c1 - 1, r2, c2) || full(r1, c1, r2, c2 + 1)) continue;
    max.push({ h: r2 - r1 + 1, w: c2 - c1 + 1, r1, c1, r2, c2 });
  }
  const inside = (m) => tri(m.h) * tri(m.w);
  if (max.length === 1) return { rects: 1, expr: `꽉 찬 ${max[0].h}×${max[0].w}: ${tri(max[0].h)}×${tri(max[0].w)}`, n: inside(max[0]) };
  if (max.length !== 2) return { rects: max.length, expr: '', n: null };
  const [p, q] = max.slice().sort((x, y) => inside(y) - inside(x));
  const o = { h: Math.min(p.r2, q.r2) - Math.max(p.r1, q.r1) + 1, w: Math.min(p.c2, q.c2) - Math.max(p.c1, q.c1) + 1 };
  if (o.h < 1 || o.w < 1) return { rects: 2, expr: '', n: null };
  return { rects: 2, expr: `${p.h}×${p.w} 안 ${inside(p)} + ${q.h}×${q.w} 안 ${inside(q)} − 겹친 ${o.h}×${o.w} 안 ${inside(o)}`, n: inside(p) + inside(q) - inside(o) };
}

/**
 * 덩어리 판(목표 0)의 풀이. 1이 적힌 칸이 있는 세로줄이 길목이고, 길목 사이의 세로줄 묶음이 덩어리다.
 * 덩어리마다 그 안의 직사각형 수를, 길목마다 그 길목을 지나는 직사각형 수를 낸다(길목이 1로 완전히 막혀 있으면 0이라 적지 않는다).
 * clean: 두 길목을 한꺼번에 지나는 직사각형이 없는지(있으면 겹쳐 세게 된다).
 * simple: 모든 덩어리가 꽉 찬 네모 하나이거나 둘을 겹친 모양이라서, 덩어리마다 곱셈 식이 있는지.
 */
export function howBlobs(grid) {
  const C = grid[0].length;
  const gates = [];
  for (let c = 0; c < C; c++) if (grid.some((row) => row[c] === 1)) gates.push(c);
  const all = rectsWithSum(grid, 0);
  const bounds = [-1, ...gates, C];
  const names = bounds.length === 4 ? ['왼쪽', '가운데', '오른쪽'] : bounds.slice(1).map((_, i) => `${i + 1}번째`);
  const how = [];
  let simple = true;
  for (let i = 0; i + 1 < bounds.length; i++) {
    const n = all.filter((x) => x.c1 > bounds[i] && x.c2 < bounds[i + 1]).length;
    const f = blobFormula(grid, bounds[i] + 1, bounds[i + 1] - 1);
    const expr = f.n === n ? f.expr : '';                                   // 식의 값이 실제 개수와 같을 때만 식을 보여 준다
    if (!expr) simple = false;
    how.push({ tag: 'blob', label: `${names[i]} 덩어리`, expr, n });
  }
  gates.forEach((g, i) => {
    const through = all.filter((x) => x.c1 <= g && x.c2 >= g);
    if (!through.length) return;
    const row = grid.findIndex((line) => line[g] === 0);                    // 길목의 뚫린 칸이 있는 줄
    let left = 0, right = 0;
    while (g - left - 1 >= 0 && grid[row][g - left - 1] === 0) left++;
    while (g + right + 1 < C && grid[row][g + right + 1] === 0) right++;
    const product = (left + 1) * (right + 1);
    how.push({ tag: 'gate', label: `${gates.length === 2 ? ['왼쪽', '오른쪽'][i] : `${i + 1}번째`} 길목을 지남`, expr: product === through.length ? `${left + 1}×${right + 1}` : '', n: through.length });
  });
  const clean = !all.some((x) => gates.filter((g) => x.c1 <= g && x.c2 >= g).length > 1);
  return Object.assign(how, { clean, simple });
}

/**
 * 덩어리 판을 만든다. 덩어리는 세로줄 2~4개로 되어 있고, 세로줄마다 "등뼈" 줄을 지나는 이어진 칸들이다.
 * 덩어리 하나는 꽉 찬 네모 하나이거나, 넓적한 네모와 길쭉한 네모 둘을 겹친 모양(ㄱ, ㅗ, ㅏ, 십자 꼴)이다.
 * 그래야 덩어리 안의 직사각형 수가 "하나 + 다른 하나 − 겹친 곳"으로 끝난다(계단이 여러 단이면 식이 길어져서 내지 않는다).
 * open이 false면 등뼈가 한 줄이고 길목은 1이 적힌 칸 하나다(방송 판과 같다). 덩어리끼리 완전히 나뉜다.
 * open이 true면 등뼈가 두 줄이고 길목도 두 칸이다. 한 칸은 1, 한 칸은 빈칸이며, 두 길목의 뚫린 칸은 서로 다른 줄에 둔다
 * (그래야 한 직사각형이 두 길목을 한꺼번에 지나지 못한다).
 */
function blobsBoard(rng, spec) {
  const thick = spec.open ? 2 : 1;                                          // 등뼈의 줄 수
  return retry(spec, 800, () => {
    let widths;
    do { const a = 2 + rng.int(3), b = 2 + rng.int(3); widths = [a, b, spec.width - a - b]; } while (widths[2] < 2 || widths[2] > 4);
    const spine = 1 + rng.int(spec.rows - thick - 1);                       // 등뼈의 첫 줄. 맨 윗줄과 맨 아랫줄은 피한다
    const last = spine + thick - 1;
    const openTop = rng.next() < 0.5;                                       // 첫째 길목에서 뚫린 칸이 윗줄인지
    const upMax = spine, downMax = spec.rows - 1 - last;
    const cols = [];
    widths.forEach((w, i) => {
      if (i) cols.push({ gate: i });
      const up = rng.int(upMax + 1), down = rng.int(downMax + 1);           // 넓적한 네모가 등뼈에서 위아래로 뻗는 칸 수
      const more = [rng.int(upMax - up + 1), rng.int(downMax - down + 1)];  // 길쭉한 네모가 거기서 더 뻗는 칸 수
      const tall = 1 + rng.int(w), from = rng.int(w - tall + 1);            // 길쭉한 네모의 세로줄 수와 자리(전부면 꽉 찬 네모 하나가 된다)
      for (let k = 0; k < w; k++) {
        const isTall = k >= from && k < from + tall;
        cols.push({ top: spine - up - (isTall ? more[0] : 0), bottom: last + down + (isTall ? more[1] : 0) });
      }
    });
    const cell = (col, r) => {
      if (!col.gate) return r >= col.top && r <= col.bottom ? 0 : null;
      if (r < spine || r > last) return null;
      if (!spec.open) return 1;
      const openRow = (col.gate === 1) === openTop ? spine : last;         // 둘째 길목은 첫째와 반대쪽 줄을 뚫는다
      return r === openRow ? 0 : 1;
    };
    const grid = Array.from({ length: spec.rows }, (_, r) => cols.map((col) => cell(col, r))).filter((row) => row.some((v) => v !== null));
    const how = howBlobs(grid);
    if (!how.clean || !how.simple) return null;
    if (how.filter((p) => p.tag === 'blob' && p.expr.includes('겹친')).length < 2) return null;         // 덩어리 셋 가운데 둘 이상은 네모 둘을 겹친 모양
    if (spec.open && how.filter((p) => p.tag === 'gate' && p.expr).length !== 2) return null;           // 두 길목 모두 곱셈 한 번으로 끝나야 한다
    return { grid, target: 0, kind: 'blobs', how: how.slice() };
  }, (b) => total(b.how));
}

// ───────────────────────── 같은 숫자 묶음 판 ─────────────────────────
/** 같은 숫자가 붙어 있는 칸끼리 묶는다. 칸마다 묶음 번호를 적은 표와, 묶음별 숫자·칸 수 목록. */
function regionsOf(grid) {
  const R = grid.length, C = grid[0].length;
  const id = grid.map((row) => row.map(() => -1));
  const list = [];
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    if (grid[r][c] === null || id[r][c] >= 0) continue;
    const value = grid[r][c], stack = [[r, c]];
    let size = 0;
    id[r][c] = list.length;
    while (stack.length) {
      const [y, x] = stack.pop(); size++;
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ny = y + dy, nx = x + dx;
        if (ny < 0 || nx < 0 || ny >= R || nx >= C || grid[ny][nx] !== value || id[ny][nx] >= 0) continue;
        id[ny][nx] = list.length; stack.push([ny, nx]);
      }
    }
    list.push({ value, size });
  }
  return { id, list };
}

/**
 * 같은 숫자 묶음 판의 풀이. 합이 target인 직사각형을 "어느 묶음과 길목에 걸쳐 있는지"로 나누고, 갈래마다 모양(세로×가로)별 개수를 적는다.
 * 칸이 아홉 개인 묶음이 숫자 묶음이고, 그보다 작은 묶음(1이 세 칸)이 길목이다.
 */
export function howSame(grid, target) {
  const { id, list } = regionsOf(grid);
  const isBlock = (k) => list[k].size >= 9;
  const groups = new Map();
  for (const x of rectsWithSum(grid, target)) {
    const touched = new Set();
    for (let r = x.r1; r <= x.r2; r++) for (let c = x.c1; c <= x.c2; c++) touched.add(id[r][c]);
    const blocks = [...touched].filter(isBlock).sort((a, b) => a - b);
    const gate = [...touched].some((k) => !isBlock(k));
    const key = `${gate ? 'g' : ''}${blocks.join('-')}`;
    const label = !gate ? `${list[blocks[0]].value} 묶음 안`
      : blocks.length === 2 ? `${list[blocks[0]].value}${gwaWa(list[blocks[0]].value)} ${list[blocks[1]].value} 묶음에 걸침`
        : blocks.length === 1 ? `${list[blocks[0]].value} 묶음과 길목에 걸침` : '길목 안';
    const tag = !gate ? 'in' : blocks.length ? 'cross' : 'gate';
    if (!groups.has(key)) groups.set(key, { tag, label, order: (gate ? 100 : 0) + (blocks[0] ?? 99), shapes: new Map(), n: 0 });
    const g = groups.get(key), shape = `${x.r2 - x.r1 + 1}×${x.c2 - x.c1 + 1}`;
    g.shapes.set(shape, (g.shapes.get(shape) || 0) + 1);
    g.n++;
  }
  return [...groups.values()].sort((a, b) => a.order - b.order)
    .map((g) => ({ tag: g.tag, label: g.label, expr: [...g.shapes].map(([shape, k]) => `${shape} ${k}개`).join(', '), n: g.n }));
}

/**
 * 같은 숫자 묶음 판을 만든다. 7×7 자리에 3×3 묶음 세 개(왼쪽 위, 오른쪽 위, 오른쪽 아래)가 ㄱ자로 놓이고,
 * 묶음마다 2~5 가운데 서로 다른 숫자 하나로 찬다. 묶음 사이의 세 칸은 1이다. 좌우·상하로 뒤집은 배치도 나온다.
 * 목표는 묶음 안에서도, 길목을 지나서도 정답이 나오는 수 가운데에서 고른다.
 */
function sameBoard(rng, spec) {
  return retry(spec, 200, () => {
    const values = rng.shuffle([2, 3, 4, 5]).slice(0, 3);
    let grid = Array.from({ length: 7 }, () => new Array(7).fill(null));
    [[0, 0], [0, 4], [4, 4]].forEach(([r0, c0], i) => { for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) grid[r0 + r][c0 + c] = values[i]; });
    for (let k = 0; k < 3; k++) { grid[k][3] = 1; grid[3][4 + k] = 1; }
    if (rng.next() < 0.5) grid = grid.map((row) => row.slice().reverse());
    if (rng.next() < 0.5) grid = grid.slice().reverse();
    const fit = [];
    for (let target = 6; target <= 30; target++) {
      const how = howSame(grid, target);
      const inside = how.filter((p) => p.tag === 'in').length;
      const across = how.filter((p) => p.tag === 'cross').length;
      if (inside >= 2 && across >= 1 && total(how) >= spec.min && total(how) <= spec.max) fit.push({ target, how });
    }
    if (!fit.length) return null;
    const pick = rng.pick(fit);
    return { grid, target: pick.target, kind: 'same', how: pick.how };
  }, (b) => total(b.how));
}

const MAKERS = { ones: onesBoard, sparse: sparseBoard, neg: negBoard, blobs: blobsBoard, same: sameBoard };

/** kind 유형의 level단계(0부터) 판을 만든다. 그 유형에 없는 단계면 가장 가까운 단계로 만든다. */
export function levelBoard(rng, kind, level) {
  return MAKERS[kind](rng, LEVELS[kind][Math.max(0, Math.min(LEVELS[kind].length - 1, level))]);
}

/** idx번째(0부터) 구조가 있는 판을 만든다. order는 유형이 나오는 순서다. */
export function kindBoard(rng, idx, order = KINDS) {
  const kinds = order.filter((k) => MAKERS[k]);
  const kind = kinds[idx % kinds.length];
  return levelBoard(rng, kind, levelIndex(kind, idx, kinds.length));
}

/**
 * 쉬운 순서(사용자 결정 2026-12-11, 8명이 실제로 해 본 뒤): "첫 다섯 문제 수준을 주로, 쉽게 세는 순발력 게임으로".
 * 8명일 때 1~5번으로 나오던 다섯 가지 작은 판을 문제 번호 순으로 되풀이한다. 인원과 상관없이 같은 순서다. 어려운 문제는 아래 HARD가 정한 자리에만 낀다.
 *   num3 3×3 숫자판, num4 4×4 숫자판(둘 다 STAGES의 몸풀기 판), ones·sparse·neg는 그 유형의 0단계.
 * 어느 판에도 "칸이 없는 곳"(null)이 없다. 비어 보이는 칸은 모두 빈칸(0)이다.
 */
export const EASY = ['num3', 'num4', 'ones', 'sparse', 'neg'];

/** 쉬운 순서의 판 하나. no는 문제 번호(1부터. 첫 문제는 함정을 내지 않는다). */
export function easyBoard(rng, kind, no) {
  if (kind === 'num3' || kind === 'num4') return normalBoard(rng, no, STAGES[kind === 'num3' ? 0 : 1]);
  return levelBoard(rng, MAKERS[kind] ? kind : 'ones', 0);
}

/**
 * 어려운 문제(사용자 결정 2026-12-11): "0에서 9번까지의 난이도로 25개쯤 만들고, 어려운 문제는 정말 조금만 섞자".
 * from번부터 every문제에 한 번(10, 15, 20, 25, 30번. 30문제 가운데 5문제)만 한 단계 큰 판을 낸다. kinds의 순서로 돌고, 그 유형의 1단계다
 * (1 가득 4×5 → 음수 3×4 → 곱셈 4×6. 그날의 8번·9번이 이 수준이었다). 덩어리 판과 같은 숫자 묶음 판은 "칸이 없는 곳"이 있어야 해서 내지 않는다.
 */
export const HARD = { from: 10, every: 5, kinds: ['ones', 'neg', 'sparse'] };

/**
 * 쉬운 순서에서 no번째(1부터) 문제에 낼 판. { kind, hard }.
 * 어려운 문제 자리가 아니면 easy의 판이 "쉬운 문제끼리의 순서"로 이어서 돈다(어려운 문제가 끼어도 차례를 건너뛰지 않는다).
 * hard가 없으면(null) 어려운 문제 없이 easy만 돈다.
 */
export function easySlot(no, easy = EASY, hard = HARD) {
  const on = hard && hard.every > 0 && Array.isArray(hard.kinds) && hard.kinds.length > 0;
  if (on && no >= hard.from && (no - hard.from) % hard.every === 0) return { kind: hard.kinds[((no - hard.from) / hard.every) % hard.kinds.length], hard: true };
  const before = on && no > hard.from ? Math.floor((no - hard.from - 1) / hard.every) + 1 : 0;      // 이 문제 앞에 나온 어려운 문제 수
  return { kind: easy[(no - 1 - before) % easy.length], hard: false };
}

/** 어려운 문제의 판 하나: 그 유형의 1단계. */
export function hardBoard(rng, kind) {
  return levelBoard(rng, MAKERS[kind] ? kind : 'ones', 1);
}

/**
 * no번째(1부터) 문제를 만든다. rng는 게임 상태에 저장되는 난수기다.
 * easy에 순서(EASY 같은 목록)를 주면 그 다섯 가지를 번호 순으로 되풀이하고, hard가 정한 자리에만 한 단계 큰 판을 낸다(게임의 기본값).
 * easy가 없으면 예전 순서다: ramp는 planFor가 인원에 맞춰 정한 몸풀기 구간이고, kinds는 구조가 있는 판이 나오는 순서다(빈 목록이면 몸풀기 판만 낸다).
 * 돌려주는 값: { n, grid, target, kind, how?, hard? }. how는 풀이다(구조가 있는 판에만 있다). hard는 어려운 문제 자리에만 true로 붙는다.
 */
export function makeQuestion(rng, no, { ramp = DEFAULT_PLAN.ramp, kinds = KINDS, easy = null, hard = null } = {}) {
  if (Array.isArray(easy) && easy.length) {
    const slot = easySlot(no, easy, hard);
    return slot.hard ? { n: no, ...hardBoard(rng, slot.kind), hard: true } : { n: no, ...easyBoard(rng, slot.kind, no) };
  }
  const idx = kinds.some((k) => MAKERS[k]) ? kindIndex(no, ramp) : -1;
  const board = idx >= 0 ? kindBoard(rng, idx, kinds) : normalBoard(rng, no, STAGES[no <= ramp[0] ? 0 : 1]);
  return { n: no, ...board };
}
