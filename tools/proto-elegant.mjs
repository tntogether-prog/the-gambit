// "풀이법이 있는 문제" 후보를 손으로 짠 판에서 시험해 본 기록(12월 5일 밤).
//   node tools/proto-elegant.mjs
// 판마다 앱의 정답 계산(solve)으로 정답을 구하고, 사람이 쓸 풀이(곱셈 몇 번)의 합이 그 정답과 같은지 확인한다.
import { solve } from '../games/square-count.logic.js';
import { sumCounts } from '../games/square-count.gen.js';
import { makeRng } from '../core/rng.js';

const _ = null;
const pos = (name) => [Number(name.slice(1)) - 1, name.charCodeAt(0) - 65];
const rects = (grid, target) => solve(grid, target).map(([a, b]) => { const [r1, c1] = pos(a), [r2, c2] = pos(b); return { r1, c1, r2, c2 }; });
const tri = (n) => n * (n + 1) / 2;
const inside = (m, n) => tri(m) * tri(n);          // m×n 꽉 찬 네모 안의 직사각형 수
const out = {};

// ── 0. 방송 덩어리 판(정답 114): 덩어리별로 나눠 세면 39 + 40 + 35
{
  const g = [
    [_, _, _, _, _, 0, _, 0, _, _, _],
    [0, 0, _, _, 0, 0, _, 0, 0, _, _],
    [0, 0, 0, _, 0, 0, _, 0, 0, 0, _],
    [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0],
    [0, 0, _, _, 0, 0, _, _, _, _, _],
    [_, _, _, _, 0, _, _, _, _, _, _],
  ];
  const all = rects(g, 0);
  const part = (lo, hi) => all.filter((x) => x.c1 >= lo && x.c2 <= hi).length;
  const [L, M, R] = [part(0, 2), part(4, 5), part(7, 10)];
  console.log('방송 114판: 왼쪽', L, '가운데', M, '오른쪽', R, '합', L + M + R, '전체', all.length);
  console.log('  왼쪽 = 4×2 안 30 + 2×3 안 18 − 겹친 2×2 안 9 =', inside(4, 2) + inside(2, 3) - inside(2, 2));
  console.log('  같은 판에서 목표 1:', solve(g, 1).length, '= 4×3 + 3×5 =', 4 * 3 + 3 * 5, '/ 목표 2:', solve(g, 2).length, '= 4×5 =', 4 * 5);
}

// ── 1. 덩어리 판 · 열린 길목(길목이 두 칸, 한 칸은 1로 막히고 한 칸은 뚫림), 목표 0
{
  const g = [
    [_, _, _, _, _, 0, 0, _, _, _],
    [0, 0, 0, _, 0, 0, 0, _, 0, 0],
    [0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, _, 1, 0, 0],
    [0, 0, _, _, 0, _, _, _, 0, _],
  ];
  const all = rects(g, 0);
  const within = (lo, hi) => all.filter((x) => x.c1 >= lo && x.c2 <= hi).length;
  const L = within(0, 2), M = within(4, 6), R = within(8, 9);
  const through1 = all.filter((x) => x.c1 <= 3 && x.c2 >= 3).length;      // 첫째 길목(D열)을 지나는 것
  const through2 = all.filter((x) => x.c1 <= 7 && x.c2 >= 7).length;      // 둘째 길목(H열)을 지나는 것
  const both = all.filter((x) => x.c1 <= 3 && x.c2 >= 7).length;
  console.log('\n열린 길목 판 목표 0: 전체', all.length, '| 왼쪽', L, '가운데', M, '오른쪽', R, '| 길목1', through1, '길목2', through2, '둘 다', both, '| 합', L + M + R + through1 + through2 - both);
  console.log('  왼쪽 = 3×3 안 36 + 4×2 안 30 − 3×2 안 18 =', inside(3, 3) + inside(4, 2) - inside(3, 2), '/ 오른쪽 = 3×2 안 18 + 4×1 안 10 − 3×1 안 6 =', inside(3, 2) + inside(4, 1) - inside(3, 1));
  console.log('  길목1 = (왼쪽 0~3칸) × (오른쪽 0~2칸) =', 4 * 3, '/ 길목2 = (왼쪽 0~3칸) × (오른쪽 0~2칸) =', 4 * 3);
  console.log('  같은 판 목표 1:', solve(g, 1).length, '목표 2:', solve(g, 2).length);
  out.open = { g, target: 0, answer: all.length, L, M, R, through1, through2 };
}

// ── 2. 곱셈 판: 넓은 빈칸에 숫자 몇 개, 목표 3
{
  const g = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 1, 0, 2, 0, 0, 1, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 3, 0, 0, 0, 0],
  ];
  const all = rects(g, 3);
  const key = (x) => { const s = []; for (let r = x.r1; r <= x.r2; r++) for (let c = x.c1; c <= x.c2; c++) if (g[r][c]) s.push(`${g[r][c]}@${String.fromCharCode(65 + c)}${r + 1}`); return s.join('+'); };
  const groups = {};
  for (const x of all) groups[key(x)] = (groups[key(x)] || 0) + 1;
  console.log('\n곱셈 판 목표 3: 전체', all.length, groups);
  console.log('  1+2: 왼 2 × 오른 3 × 위 2 × 아래 3 =', 2 * 3 * 2 * 3, '/ 2+1: 2 × 2 × 2 × 3 =', 2 * 2 * 2 * 3, '/ 3: 왼 4 × 오른 5 × 위 3 × 아래 1 =', 4 * 5 * 3 * 1);
  out.sparse = { g, target: 3, answer: all.length, groups };
}

// ── 3. 1 가득 판: 구멍 하나, 목표 6
{
  const g = Array.from({ length: 5 }, () => new Array(6).fill(1));
  g[2][2] = _;
  const all = rects(g, 6);
  const shapes = {};
  for (const x of all) { const k = `${x.r2 - x.r1 + 1}×${x.c2 - x.c1 + 1}`; shapes[k] = (shapes[k] || 0) + 1; }
  console.log('\n1 가득 판 목표 6: 전체', all.length, shapes);
  console.log('  1×6: 5줄 − 구멍 줄 1 =', 4, '/ 2×3: 4×4 − 구멍 덮는 2×3 =', 16 - 6, '/ 3×2: 3×5 − 3×2 =', 15 - 6);
  out.ones = { g, target: 6, answer: all.length, shapes };
}

// ── 4. 같은 숫자 묶음 판: 묶음마다 같은 숫자, 길목은 1로 세 칸, 목표 12
{
  const g = Array.from({ length: 7 }, () => new Array(7).fill(_));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { g[r][c] = 2; g[r][c + 4] = 3; g[r + 4][c + 4] = 4; }
  for (let k = 0; k < 3; k++) { g[k][3] = 1; g[3][4 + k] = 1; }
  const all = rects(g, 12);
  const where = (x) => {
    const A = x.c1 <= 2, B = x.c2 >= 4 && x.r1 <= 2, C = x.r2 >= 4, linkAB = x.c1 <= 3 && x.c2 >= 3, linkBC = x.r1 <= 3 && x.r2 >= 3;
    return [A && 'A', linkAB && 'ㄱ', B && 'B', linkBC && 'ㄴ', C && 'C'].filter(Boolean).join('') + ` ${x.r2 - x.r1 + 1}×${x.c2 - x.c1 + 1}`;
  };
  const groups = {};
  for (const x of all) groups[where(x)] = (groups[where(x)] || 0) + 1;
  console.log('\n같은 숫자 묶음 판 목표 12: 전체', all.length, groups);
  out.same = { g, target: 12, answer: all.length, groups };
}

// ── 사용자 제안 그대로: 숫자가 제각각인 묶음(1~9) + 넓은 길목(작은 숫자 1~3, 세 칸). 걸치는 정답이 얼마나 생기나
{
  const rng = makeRng(77);
  let n = 0, total = 0, cross = 0, hist = {};
  for (let i = 0; i < 300; i++) {
    const g = Array.from({ length: 7 }, () => new Array(7).fill(_));
    for (const [r0, c0] of [[0, 0], [0, 4], [4, 4]]) rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).forEach((v, k) => { g[r0 + Math.floor(k / 3)][c0 + (k % 3)] = v; });
    for (let k = 0; k < 3; k++) { g[k][3] = 1 + rng.int(3); g[3][4 + k] = 1 + rng.int(3); }
    const target = 15 + rng.int(10);
    const all = rects(g, target);
    const crossing = all.filter((x) => (x.c1 <= 3 && x.c2 >= 3) || (x.r1 <= 3 && x.r2 >= 3)).length;
    n++; total += all.length; cross += crossing; hist[all.length] = (hist[all.length] || 0) + 1;
  }
  console.log(`\n제각각 숫자 + 넓은 길목(1~3) ${n}판: 정답 평균 ${(total / n).toFixed(1)}개, 그중 길목을 지나는 것 평균 ${(cross / n).toFixed(1)}개`);
}
export default out;
