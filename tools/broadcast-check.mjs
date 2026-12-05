// 방송에 나온 네모 세기 판을 앱의 정답 계산에 넣어 방송 정답과 같은지 본다.
//   node tools/broadcast-check.mjs
import { solve } from '../games/square-count.logic.js';
const X = null;
const boards = {
  '목표 20 (방송 정답 6)': { target: 20, expect: 6, grid: [
    [1, 8, 6, X, 7, 3, 1],
    [3, 5, 2, X, 4, 5, 8],
    [7, 4, 9, 21, 9, 2, 6],
    [X, X, X, X, X, X, 21],
    [X, X, X, X, 9, 4, 7],
    [X, X, X, X, 2, 5, 3],
    [X, X, X, X, 6, 8, 1],
  ] },
  '음수 판 목표 0 (방송은 7, 실제 8)': { target: 0, expect: 8, grid: [
    [1, -6, 6, -1],
    [3, 5, -2, 2],
    [3, -7, 4, -8],
  ] },
  '빈 판 목표 0 (방송 정답 114)': { target: 0, expect: 114, grid: [
    [X, X, X, X, X, 0, X, 0, X, X, X],
    [0, 0, X, X, 0, 0, X, 0, 0, X, X],
    [0, 0, 0, X, 0, 0, X, 0, 0, 0, X],
    [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0],
    [0, 0, X, X, 0, 0, X, X, X, X, X],
    [X, X, X, X, 0, X, X, X, X, X, X],
  ] },
  '규칙 설명 예시 목표 10': { target: 10, expect: 4, grid: [[10, 0], [0, 4], [6, 0]] },
};
for (const [name, b] of Object.entries(boards)) {
  const found = solve(b.grid, b.target);
  console.log(name, '→', found.length, found.length === b.expect ? '일치' : `불일치(기대 ${b.expect})`);
  if (found.length <= 10) console.log('   ', found.map(([a, z]) => (a === z ? a : a + '~' + z)).join(', '));
}
