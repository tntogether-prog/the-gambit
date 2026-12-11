// 결! 합! 설명 영상 재료. 실제 앱을 띄우되 문제판은 영상용 연습 판 하나로 바꿔 낸다(매뉴얼 문제판 16개의 답을 보여 주지 않으려고).
import { launch, shot, st, until, sleep } from './lib.mjs';
const OUT = process.argv[2] || 'cap/gyeol-hap';
const TILES = ['100', '200', '010', '202', '012', '002', '001', '021', '221'];   // 합은 3·6·8, 1·4·7, 1·5·9 셋
const boards = `export const BOARDS = [{ n: 1, tiles: ${JSON.stringify(TILES)} }];\n`;
const L = await launch({ files: { '/games/gyeol-hap.boards.js': boards } });
const { host, phones, phoneOf } = await L.open('결! 합!');
const HS = { board: '.gh-board', tiles: '.gh-board .gh-tile', duel: '.duel', sides: '.duel .side', found: '.g-cols aside .panel', log: '.gh-log', logs: '.gh-log li', founds: '.gh-found span', status: 'p.status', head: '.g-head', cols: '.g-cols', last: '.g-cols > div > .panel' };
const PS = { board: '.gh-board', tiles: '.gh-board .gh-tile', btns: '.row.three', btn: '.row.three .btn', confirm: '.btn.wide', duel: '.duel', status: 'p.status' };
await shot(host, OUT, 'h-rules', {});
await host.click('button:has-text("지금 시작")');
await until(host, () => window.__engine.s.phase === 'play');
let s = await st(host);
if (JSON.stringify(s.board.tiles) !== JSON.stringify(TILES)) throw new Error('연습 판이 아님');
const A = s.turn, Q = s.pids.find((x) => x !== A);
const pa = phoneOf(A), pq = phoneOf(Q);
const { writeFile, mkdir } = await import('node:fs/promises');
await mkdir(OUT, { recursive: true });
await writeFile(`${OUT}/meta.json`, JSON.stringify({ a: s.pids.indexOf(A), q: s.pids.indexOf(Q), names: s.names, pids: s.pids }));
const turnOf = async (id) => until(host, (id) => { const g = window.__engine.s.game.st; return g.phase === 'turn' && g.turn === id; }, id);
async function hap(page, cards, name) {
  await page.click('button:has-text("합!")');
  await page.waitForSelector('button.gh-tile');
  for (const n of cards) await page.click(`button.gh-tile:nth-child(${n})`);
  await page.waitForSelector('.btn.wide:not(:disabled)');
  if (name) { await shot(page, OUT, `p-${name}`, PS); await shot(host, OUT, `h-${name}`, HS); }
  await page.click('.btn.wide');
}
// 첫 차례
await pa.waitForSelector('button:has-text("합!")');
await shot(host, OUT, 'h-0-start', HS);
await shot(pa, OUT, 'p-0-turn', PS);
await hap(pa, [3, 6, 8], '1-pick');
await turnOf(Q);
await pq.waitForSelector('button:has-text("합!")');
await shot(host, OUT, 'h-2-hap', HS);
await hap(pq, [3, 6, 7], '3-wrongpick');
await turnOf(A);
await shot(host, OUT, 'h-4-wrong', HS);
await pa.waitForSelector('button:has-text("합!")');
await hap(pa, [1, 4, 7]);
await turnOf(Q);
await pq.waitForSelector('button:has-text("합!")');
await hap(pq, [1, 5, 9]);
await turnOf(A);
await pa.waitForSelector('button:has-text("결!")');
await shot(host, OUT, 'h-5-all', HS);
await shot(pa, OUT, 'p-5-gyeol', PS);
await pa.click('button:has-text("결!")');
await until(host, () => window.__engine.s.game.st.phase === 'gap');
await shot(host, OUT, 'h-6-gyeol', HS);
await shot(pa, OUT, 'p-6-gyeol', PS);
s = await st(host);
console.log('점수', s.score, '나온 합', s.last.found, '모든 합', s.last.sets, '오류', L.errors);
if (s.score[A] !== 5 || s.score[Q] !== 0 || s.last.sets.length !== 3) throw new Error('예상한 진행이 아님');
await L.close();
process.exit(0);
