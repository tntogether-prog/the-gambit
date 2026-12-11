// 흑과 백 설명 영상 재료. 실제 앱에서 두 사람이 아홉 번을 끝까지 겨룬다.
import { writeFile, mkdir } from 'node:fs/promises';
import { launch, shot, st, until, sleep } from './lib.mjs';
const OUT = process.argv[2] || 'cap/black-white';
await mkdir(OUT, { recursive: true });
const L = await launch();
const { host, phones, phoneOf } = await L.open('흑과 백');
const HS = { duel: '.bw-duel', sides: '.bw-duel .side', bigs: '.bw-tile.big', status: 'p.status', log: '.bw-log', logs: '.bw-log li', lefts: '.bw-left', scores: '.bw-duel .score', head: '.g-head' };
const PS = { duel: '.bw-duel', sides: '.bw-duel .side', bigs: '.bw-tile.big', status: 'p.status', hand: '.bw-hand', picks: ['.bw-pick', 'data-n'], send: '.btn.primary.wide', played: 'p.hint.center', wait: '.panel.center' };
await host.click('button:has-text("지금 시작")');
await until(host, () => window.__engine.s.phase === 'play');
let s = await st(host);
const X = s.chooser, Y = s.pids.find((id) => id !== X);
const px = phoneOf(X), py = phoneOf(Y);
// 고르는 타일에 번호 속성을 붙여 둔다(자리 찾기용. 화면은 그대로다)
const tag = (page) => page.evaluate(() => { for (const b of document.querySelectorAll('.bw-pick')) b.setAttribute('data-n', b.textContent.trim()); });
await shot(host, OUT, 'h-choose', HS);
await px.click('button:has-text("내가 먼저")');
await until(host, () => window.__engine.s.game.st.phase === 'lead');
await writeFile(`${OUT}/meta.json`, JSON.stringify({ x: s.pids.indexOf(X), y: s.pids.indexOf(Y), names: s.names }));
const pick = async (page, n) => { await page.waitForSelector('.bw-pick:not(:disabled)'); await page.click(`.bw-pick:text-is("${n}")`); await page.waitForSelector('.btn.primary.wide:not(:disabled)'); };
const send = async (page) => { const b = await st(host); await page.click('.btn.primary.wide'); await until(host, ([ph, r, se]) => { const g = window.__engine.s.game.st; return g.phase !== ph || g.round !== r || g.set !== se; }, [b.phase, b.round, b.set]); };
const wait = (ms = 350) => sleep(ms);

// 1회: 선(X)이 흰색 5, 상대(Y)가 검정 6 → Y 승
await px.waitForSelector('.bw-pick:not(:disabled)');
await tag(px); await tag(py);
await shot(host, OUT, 'h-0-start', HS);
await shot(px, OUT, 'px-0-hand', PS);
await pick(px, 5); await tag(px);
await shot(px, OUT, 'px-1-sel', PS);
await send(px); await wait(); await tag(px); await tag(py);
await shot(host, OUT, 'h-1-lead', HS);
await shot(py, OUT, 'py-1-follow', PS);
await shot(px, OUT, 'px-1-sent', PS);
await pick(py, 6); await tag(py);
await shot(py, OUT, 'py-2-sel', PS);
await send(py); await wait(); await tag(px); await tag(py);
await shot(host, OUT, 'h-2-result', HS);
await shot(px, OUT, 'px-2-result', PS);
await shot(py, OUT, 'py-2-result', PS);
// 2회: 선은 이긴 Y. 둘 다 4 → 무승부, 선 그대로
await pick(py, 4); await send(py); await wait();
await pick(px, 4); await send(px); await wait(); await tag(px); await tag(py);
await shot(host, OUT, 'h-3-tie', HS);
await shot(px, OUT, 'px-3-hand', PS);
// 남은 일곱 번
const xs = [1, 0, 3, 2, 6, 7, 8], ys = [0, 1, 2, 3, 7, 8, 5];
for (let k = 0; k < 7; k++) {
  s = await st(host);
  const leadIsX = s.lead === X;
  const [p1, n1, p2, n2] = leadIsX ? [px, xs[k], py, ys[k]] : [py, ys[k], px, xs[k]];
  await pick(p1, n1); await send(p1); await wait(200);
  await pick(p2, n2);
  if (k === 6) { await send(p2); break; }
  await send(p2); await wait(200);
  if (k === 2) { await tag(px); await shot(host, OUT, 'h-5-mid', HS); await shot(px, OUT, 'px-5-mid', PS); }
}
await until(host, () => window.__engine.s.game && window.__engine.s.game.st.phase === 'over' || window.__engine.s.phase !== 'play');
await sleep(600);
await shot(host, OUT, 'h-9-over', { ...HS, result: '.result', ranks: '.ranks li' });
await shot(px, OUT, 'px-9-over', PS);
s = await host.evaluate(() => { const e = window.__engine.s; return { phase: e.phase, score: e.game && e.game.st.score }; });
console.log('끝', JSON.stringify(s), '오류', L.errors);
await L.close();
process.exit(0);
