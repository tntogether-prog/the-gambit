// 십이장기 설명 영상 재료. 실제 앱에서 두 사람이 일곱 수를 둔다(수는 check-tj.mjs에서 규칙 파일로 미리 확인).
import { writeFile, mkdir } from 'node:fs/promises';
import { launch, shot, st, until, sleep } from './lib.mjs';
import { at } from './check-tj.mjs';
const OUT = process.argv[2] || 'cap/twelve-janggi';
await mkdir(OUT, { recursive: true });
const L = await launch();
let room, s;
for (let n = 0; n < 12; n++) {                       // 아래 편이 선인 판이 나올 때까지 방을 새로 연다
  room = await L.open('십이장기');
  if (n === 0) await shot(room.host, OUT, 'h-rules', {});
  await room.host.click('button:has-text("지금 시작")');
  await until(room.host, () => window.__engine.s.phase === 'play');
  s = await st(room.host);
  if (s.first === 0) break;
  await room.host.close(); for (const p of room.phones) await p.close();
}
if (s.first !== 0) throw new Error('아래 편이 선인 판이 나오지 않음');
const { host, phoneOf } = room;
const X = s.pids[0], Y = s.pids[1];
const px = phoneOf(X), py = phoneOf(Y);
await writeFile(`${OUT}/meta.json`, JSON.stringify({ x: 0, y: 1, names: s.names, pids: s.pids }));
const HS = { board: '.tj-board', cells: ['.tj-cell', 'data-cell'], hands: '.tj-hand', slots: '.tj-slot', status: 'p.status', head: '.g-head', wrap: '.tj-wrap', who: '.tj-side .who' };
const PS = { board: '.tj-board', cells: ['.tj-cell', 'data-cell'], hands: '.tj-hand', slots: '.tj-slot', status: 'p.status', hint: 'p.hint.center' };
const both = async (name) => { await shot(host, OUT, `h-${name}`, HS); await shot(px, OUT, `px-${name}`, PS); };
const moved = (m) => until(host, (m) => window.__engine.s.game.st.moves === m || window.__engine.s.game.st.phase === 'over', m);
const myTurn = (page) => page.waitForSelector('.tj-cell[data-ui*="from"]');
/** 말을 눌러 고른 뒤(찍고) 갈 칸을 누른다 */
async function move(page, from, to, selName) {
  await myTurn(page);
  const b = await st(host);
  await page.click(`.tj-cell[data-cell="${at(from)}"]`);
  await page.waitForSelector(`.tj-cell[data-cell="${at(to)}"][data-go]`);
  if (selName) await shot(page, OUT, selName, PS);
  await page.click(`.tj-cell[data-cell="${at(to)}"]`);
  await moved(b.moves + 1); await sleep(250);
}
async function drop(page, to, selName) {
  await myTurn(page);
  const b = await st(host);
  await page.click('.tj-hand .tj-slot[data-ui]');
  await page.waitForSelector(`.tj-cell[data-cell="${at(to)}"][data-go]`);
  if (selName) await shot(page, OUT, selName, PS);
  await page.click(`.tj-cell[data-cell="${at(to)}"]`);
  await moved(b.moves + 1); await sleep(250);
}
await myTurn(px);
await both('0-start');
await move(px, 'B2', 'B3', 'px-1-sel');      // 1. 자로 상대 자를 잡는다 → 포로
await both('1-cap');
await move(py, 'C4', 'B3');                  // 2. 상대 상이 되잡는다
await myTurn(px);
await both('2-turn');
await drop(px, 'C3', 'px-3-dropsel');        // 3. 포로 자를 C3에 내려놓는다
await both('3-drop');
await move(py, 'A4', 'A3');                  // 4. 상대 장이 내려온다
await myTurn(px);
await both('4-turn');
await move(px, 'C3', 'C4', 'px-5-sel');      // 5. 자가 상대 끝줄에 들어가 후가 된다
await both('5-promo');
await move(py, 'B3', 'A2');                  // 6. 상대 상이 내 왕을 노린다
await myTurn(px);
await both('6-turn');
await move(px, 'C4', 'B4', 'px-7-sel');      // 7. 후로 왕을 잡는다 → 승리
await sleep(500);
await shot(host, OUT, 'h-7-win', { ...HS, result: '.result', ranks: '.ranks li' });
await shot(px, OUT, 'px-7-win', PS);
const end = await host.evaluate(() => { const e = window.__engine.s; return { phase: e.phase, st: e.game && { phase: e.game.st.phase, winner: e.game.st.winner, why: e.game.st.why, moves: e.game.st.moves } }; });
console.log('끝', JSON.stringify(end), '오류', L.errors);
await L.close();
process.exit(0);
