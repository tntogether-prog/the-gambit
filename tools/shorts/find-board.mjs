// 결! 합! 영상용 연습 판 찾기: 실제 문제판 16개와 겹치지 않고, 합이 딱 세 개이며 보여 주기 좋은 판.
import { findSets, isSet } from '../../games/gyeol-hap.logic.js';
import { BOARDS } from '../../games/gyeol-hap.boards.js';
const DEMO = ['001', '002', '200', '102', '010', '221', '220', '212', '000'];
const all = []; for (let a = 0; a < 3; a++) for (let b = 0; b < 3; b++) for (let c = 0; c < 3; c++) all.push(`${a}${b}${c}`);
let seed = 12345; const rnd = () => (seed = (seed * 1103515245 + 12345) >>> 0) / 2 ** 32;
const kinds = (trio, d) => new Set(trio.map((c) => c[d])).size;
const out = [];
for (let n = 0; n < 400000 && out.length < 12; n++) {
  const pool = all.slice(); const tiles = [];
  for (let i = 0; i < 9; i++) tiles.push(pool.splice(Math.floor(rnd() * pool.length), 1)[0]);
  const sets = findSets(tiles);
  if (sets.length !== 3) continue;
  const trios = sets.map((s) => s.map((k) => tiles[k - 1]));
  if (BOARDS.some((b) => b.tiles.slice().sort().join() === tiles.slice().sort().join())) continue;
  if (trios.some((t) => BOARDS.some((b) => t.every((c) => b.tiles.includes(c))))) continue;
  // DEMO의 합 세 장이 이 판에 함께 있으면 안 된다(규칙 안내 화면의 확인에 걸림)
  const dsets = findSets(DEMO).map((s) => s.map((k) => DEMO[k - 1]));
  if (dsets.some((t) => t.every((c) => tiles.includes(c)))) continue;
  if (tiles.slice().sort().join() === DEMO.slice().sort().join()) continue;
  // 첫 합: 모양 같고 색·배경 다 다름
  const sig = trios.map((t) => [0, 1, 2].map((d) => kinds(t, d)).join(''));
  if (!sig.includes('133')) continue;
  if (new Set(sig).size < 3) continue;
  // 세 합이 서로 겹치는 장이 적게
  out.push({ tiles, sets, sig });
}
for (const o of out) console.log(JSON.stringify(o));
