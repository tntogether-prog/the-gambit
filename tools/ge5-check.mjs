// 방송 '5 이상' 판 검산(아직 문제 유형으로 넣지 않았다. docs/QUESTIONS.md 참고).
//   node tools/ge5-check.mjs
import { sumCounts } from '../games/square-count.gen.js';
const _ = null;
// 방송 '5 이상' 판(사용자가 보낸 화면에서 읽음). 숫자 없는 자리를 "칸이 없는 곳"으로 읽은 경우와 "빈칸(0)"으로 읽은 경우.
const rows = [
  '1.1111.1',
  '1111.111',
  '11.1111.',
  '.1111.11',
  '111.1111',
  '1.1111.1',
  '1111.111',
  '11.1111.',
];
for (const [name, hole] of [['칸이 없는 곳으로 읽으면', _], ['빈칸(0)으로 읽으면', 0]]) {
  const grid = rows.map((r) => [...r].map((ch) => (ch === '1' ? 1 : hole)));
  const counts = sumCounts(grid);
  let ge5 = 0, total = 0;
  for (const [sum, n] of counts) { total += n; if (sum >= 5) ge5 += n; }
  console.log(`${name}: 합이 5 이상인 직사각형 ${ge5}개 (직사각형 전체 ${total}개, 합이 정확히 5인 것 ${counts.get(5) || 0}개)`);
}
