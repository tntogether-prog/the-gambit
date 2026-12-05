// 네모 세기 문제 생성기. 게임마다 새 문제를 만든다(씨앗이 같으면 같은 문제가 나오므로 공용 화면을 새로고침해도 이어진다).
//
// 보통 판: 매뉴얼 부록 28판을 잰 값을 따른다. 숫자 0~5, 빈칸 약 28%, 정답 개수는 판 크기별로 매뉴얼 판의 범위 안.
//          정답이 0개인 함정 문제는 매뉴얼 비율(28판 중 3판)에 맞춰 약 9문제에 1개.
// 방송 유형 판: 보통 판 사이사이에 나온다. 사용자가 보내 준 방송 화면(2026-12-05)에 나온 판 세 가지를 본떴다.
//   'neg'    음수 판. 3×4(뒤에는 4×4) 칸에 −8~8의 수가 차 있고 목표는 0이다.
//            방송 판: 1 −6 6 −1 / 3 5 −2 2 / 3 −7 4 −8, 정답 8개(방송은 7개로 처리했다가 제작사가 오류를 인정).
//   'blocks' 숫자 묶음 판. 1~9가 한 번씩 든 3×3 묶음 세 개가 ㄱ자로 놓이고, 묶음 사이를 '목표 숫자 + 1'이 적힌 칸이 잇는다.
//            잇는 칸 하나만으로 목표를 넘으므로 어떤 정답에도 들어가지 못한다. 방송 판: 목표 20, 잇는 칸 21, 정답 6개.
//   'blobs'  덩어리 판. 숫자 없는 칸 덩어리 세 개가 한 줄에서 1이 적힌 칸으로 이어지고 목표는 0이다.
//            1이 적힌 칸은 정답에 들어가지 못하므로 정답은 덩어리별 개수의 합이다. 방송 판: 6줄 11칸, 정답 114개.
//   세 방송 판을 이 앱의 정답 계산에 넣으면 6, 8, 114가 나온다(tests/logic.test.js의 "방송 문제 검산").
//   방송에는 이 밖에 '5 이상' 같은 목표, 1로 가득 찬 판, 숫자가 듬성듬성한 큰 판도 나왔다. 정답을 확인하지 못해 아직 넣지 않았다(docs/QUESTIONS.md 8번).
// 2×2 판은 너무 쉬워서 본게임에 쓰지 않고 규칙 안내의 예시로만 보여 준다.
//
// 칸 값: 숫자(0은 빈칸, 음수도 있다) 또는 null(판 밖, 칸이 없는 곳). 직사각형은 null을 하나도 포함하지 않아야 한다.

/**
 * 보통 판의 단계. share는 "게임이 끝나는 데 필요한 최소 문제 수"(통과 인원 × 통과에 필요한 정답 수) 가운데 그 단계가 차지하는 몫이다.
 * 인원이 적어 게임이 짧으면 단계도 짧아져서, 적은 인원으로도 뒤쪽 판까지 나온다. 마지막 단계는 끝까지 이어진다.
 */
export const STAGES = [
  { rows: 3, cols: 3, min: 1, max: 4, share: 0.15 },
  { rows: 4, cols: 4, min: 2, max: 12, share: 0.3 },
  { rows: 4, cols: 5, min: 3, max: 16, share: 0.3 },
  { rows: 5, cols: 6, min: 5, max: 30, share: null },
];

/** 방송 유형 판이 나오는 순서. 세 가지가 한 바퀴 돌면 한 단계 어려운 것으로 다시 돈다. */
export const SPECIALS = ['neg', 'blocks', 'blobs'];

/**
 * 방송 유형 판의 크기와 정답 개수 범위. 배열의 첫째가 처음 나올 때, 둘째가 한 바퀴 돈 뒤다.
 * 정답 개수 범위는 방송 판의 값(음수 판 8개, 숫자 묶음 판 6개, 덩어리 판 114개)이 들어가도록 잡았다.
 */
export const SPECIAL = {
  neg: [{ rows: 3, cols: 4, min: 5, max: 8 }, { rows: 4, cols: 4, min: 7, max: 11 }],
  blocks: [{ min: 4, max: 6 }, { min: 6, max: 9 }],
  blobs: [{ rows: 5, width: 8, min: 60, max: 100 }, { rows: 6, width: 9, min: 100, max: 150 }],   // width: 세 덩어리의 너비 합(잇는 칸 2개는 따로)
};

const BLANK_RATE = 0.28;        // 매뉴얼 28판의 빈칸 비율
const TRAP_RATE = 3 / 28;       // 매뉴얼 28판 가운데 정답 0개인 판의 비율

/**
 * 인원에 맞춘 출제 계획. minQuestions = 통과 인원 × 통과에 필요한 정답 수.
 * ramp: 단계가 끝나는 문제 번호 목록(마지막 단계는 끝까지).
 * specialEvery: 몇 문제마다 방송 유형 판을 낼지. 최소 문제 수의 3분의 1(내림)이라서, 게임이 가장 빨리 끝나도 세 유형이 한 번씩은 나온다.
 *               다만 두 문제에 한 번보다 촘촘하지는 않게 한다.
 * 예) 17명(최소 18문제): 3×3 1~3번, 4×4 4~8번, 4×5 9~13번, 5×6 14번부터, 방송 유형 판은 6·12·18번(음수, 숫자 묶음, 덩어리).
 *     6명(최소 6문제): 3×3 1번, 방송 유형 판 2·4·6번, 그 사이 3번 4×4, 5번 4×5.
 */
export function planFor(minQuestions) {
  const m = Math.max(1, Math.floor(minQuestions) || 1);
  let end = 0;
  const ramp = STAGES.filter((s) => s.share !== null).map((s) => (end += Math.max(1, Math.round(m * s.share))));
  return { ramp, specialEvery: Math.max(2, Math.floor(m / 3)) };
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

/** 문제 번호가 방송 유형 판 차례인지, 맞다면 몇 번째 방송 유형 판인지(0부터). 아니면 -1. */
export function specialIndex(no, specialEvery) {
  return specialEvery > 0 && no % specialEvery === 0 ? no / specialEvery - 1 : -1;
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

/** 범위에 드는 판이 나올 때까지 다시 만든다. make()는 { grid, target, kind, answer }를 돌려준다. 끝까지 안 나오면 가장 가까웠던 판을 쓴다. */
function retry(spec, tries, make) {
  let best = null, bestGap = Infinity;
  for (let attempt = 0; attempt < tries; attempt++) {
    const { answer, ...board } = make();
    if (answer >= spec.min && answer <= spec.max) return board;
    const gap = answer < spec.min ? spec.min - answer : answer - spec.max;
    if (gap < bestGap) { bestGap = gap; best = board; }
  }
  return best;
}

/** 음수 판: 칸마다 −8~8(0 제외), 목표 0. 합이 0이 되는 직사각형을 센다. */
function negBoard(rng, spec) {
  return retry(spec, 3000, () => {
    const grid = Array.from({ length: spec.rows }, () => Array.from({ length: spec.cols }, () => (1 + rng.int(8)) * (rng.next() < 0.45 ? -1 : 1)));
    return { grid, target: 0, kind: 'neg', answer: sumCounts(grid).get(0) || 0 };
  });
}

/**
 * 숫자 묶음 판: 7×7 자리에 3×3 묶음 세 개(왼쪽 위, 오른쪽 위, 오른쪽 아래). 묶음마다 1~9가 한 번씩 들어간다.
 * 위의 두 묶음은 한 줄에서, 오른쪽 두 묶음은 한 칸(세로줄)에서 '목표 + 1'이 적힌 칸으로 이어진다. 좌우·상하로 뒤집은 배치도 나온다.
 * 목표는 15~24 가운데 정답 개수가 범위에 드는 수다(한 칸만으로는 목표가 되지 않는다).
 */
function blocksBoard(rng, spec) {
  return retry(spec, 400, () => {
    let grid = Array.from({ length: 7 }, () => new Array(7).fill(null));
    for (const [r0, c0] of [[0, 0], [0, 4], [4, 4]]) rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).forEach((v, i) => { grid[r0 + Math.floor(i / 3)][c0 + (i % 3)] = v; });
    const counts = sumCounts(grid);
    const targets = [];
    for (let t = 15; t <= 24; t++) targets.push(t);
    const fit = targets.filter((t) => (counts.get(t) || 0) >= spec.min && (counts.get(t) || 0) <= spec.max);
    const target = rng.pick(fit.length ? fit : targets);
    grid[rng.int(3)][3] = target + 1;                 // 위의 두 묶음을 잇는 칸
    grid[3][4 + rng.int(3)] = target + 1;             // 오른쪽 두 묶음을 잇는 칸
    if (rng.next() < 0.5) grid = grid.map((row) => row.slice().reverse());
    if (rng.next() < 0.5) grid = grid.slice().reverse();
    return { grid, target, kind: 'blocks', answer: counts.get(target) || 0 };
  });
}

/**
 * 덩어리 판: 덩어리 세 개가 "등뼈" 줄 하나에서 1이 적힌 칸으로 이어진다. 나머지 칸은 모두 숫자가 없다(0). 목표는 0.
 * 덩어리는 세로줄 2~4개로 되어 있고, 세로줄마다 등뼈 줄을 지나는 이어진 칸들이다. 위쪽 끝과 아래쪽 끝이 각각 한 방향으로만 변해서 계단 같은 모양이 된다.
 */
function blobsBoard(rng, spec) {
  const steps = (w, max) => { const v = Array.from({ length: w }, () => rng.int(max + 1)).sort((a, b) => a - b); return rng.next() < 0.5 ? v : v.reverse(); };
  return retry(spec, 600, () => {
    let widths;
    do { const a = 2 + rng.int(3), b = 2 + rng.int(3); widths = [a, b, spec.width - a - b]; } while (widths[2] < 2 || widths[2] > 4);
    const spine = 1 + rng.int(spec.rows - 2);          // 등뼈 줄. 맨 윗줄과 맨 아랫줄은 피한다
    const cols = [];
    widths.forEach((w, i) => {
      if (i) cols.push(null);                          // 덩어리 사이: 등뼈 줄에만 1이 적힌 칸이 있다
      const up = steps(w, spine), down = steps(w, spec.rows - 1 - spine);
      for (let k = 0; k < w; k++) cols.push([spine - up[k], spine + down[k]]);
    });
    const grid = Array.from({ length: spec.rows }, (_, r) => cols.map((col) => (col === null ? (r === spine ? 1 : null) : (r >= col[0] && r <= col[1] ? 0 : null))))
      .filter((row) => row.some((v) => v !== null));   // 칸이 하나도 없는 줄은 뺀다
    return { grid, target: 0, kind: 'blobs', answer: sumCounts(grid).get(0) || 0 };
  });
}

const MAKERS = { neg: negBoard, blocks: blocksBoard, blobs: blobsBoard };

/** slot번째(0부터) 방송 유형 판을 만든다. order는 유형이 나오는 순서다. */
export function specialBoard(rng, slot, order = SPECIALS) {
  const types = order.filter((t) => MAKERS[t]);
  const type = types[slot % types.length];
  const levels = SPECIAL[type];
  return MAKERS[type](rng, levels[Math.min(levels.length - 1, Math.floor(slot / types.length))]);
}

/**
 * no번째(1부터) 문제를 만든다. rng는 게임 상태에 저장되는 난수기다.
 * ramp·specialEvery는 planFor가 인원에 맞춰 정한 값이고, specials는 방송 유형 판이 나오는 순서다(빈 목록이면 보통 판만 낸다).
 */
export function makeQuestion(rng, no, { ramp = DEFAULT_PLAN.ramp, specialEvery = DEFAULT_PLAN.specialEvery, specials = SPECIALS } = {}) {
  const slot = specials.some((t) => MAKERS[t]) ? specialIndex(no, specialEvery) : -1;
  const board = slot >= 0 ? specialBoard(rng, slot, specials) : normalBoard(rng, no, ramp);
  return { n: no, ...board };
}
