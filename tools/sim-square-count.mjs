// 시뮬레이션: 네모 세기를 연습 상대 N명으로 여러 번 돌려 걸리는 시간, 쓰인 문제 수, 문제 소진 여부, 유형별 결과를 본다.
//   node tools/sim-square-count.mjs [인원=17] [횟수=12] [빠르기=normal]
// 주의: 연습 상대가 문제를 푸는 시간은 가정한 값이다(core/practice-bot.js의 countSeconds). 사람이 실제로 걸리는 시간이 아니다.
import { World } from '../tests/helpers/world.js';
import { PracticeBot, SPEEDS } from '../core/practice-bot.js';
import { makeRng } from '../core/rng.js';

const N = Number(process.argv[2] || 17), RUNS = Number(process.argv[3] || 12), SPEED = process.argv[4] || 'normal';
const rows = [];
for (let seed = 1; seed <= RUNS; seed++) {
  const w = new World({ seed });
  await w.openRoom();
  const bots = [];
  for (let i = 0; i < N; i++) { const phone = await w.addPhone(`연습${i + 1}`); bots.push({ phone, bot: new PracticeBot({ session: phone.session, rng: makeRng(seed * 1000 + i), speed: SPEEDS[SPEED].k }) }); }
  await w.idle(2000);
  w.cmd('setup.open'); w.cmd('setup.game', { id: 'square-count' }); w.cmd('setup.all'); w.cmd('setup.rules'); w.cmd('rules.start');
  const began = w.sim.now;
  const perQ = [];
  let lastQi = -1;
  while (w.s.phase === 'play') {
    if (w.sim.now - began > 6 * 3600e3) throw new Error('6시간 안에 끝나지 않음');
    await w.sim.advance(250);
    for (const b of bots) b.bot.tick(b.phone.conn.serverNow());
    const st = w.s.game && w.s.game.st;
    if (st && st.last && st.last.qi !== lastQi) { lastQi = st.last.qi; perQ.push({ n: st.last.n, kind: st.last.kind, size: `${st.last.grid.length}x${st.last.grid[0].length}`, answer: st.last.answer, ms: st.last.ms, solved: !!st.last.winner, why: st.last.why }); }
  }
  const st = w.s.game.st;
  rows.push({ seed, minutes: (w.sim.now - began) / 60000, questions: perQ.length, timeouts: perQ.filter((q) => q.why === 'time').length, allwrong: perQ.filter((q) => q.why === 'allwrong').length, passed: st.passed.length, fills: st.fills.length, goal: st.goal, perQ });
}
const avg = (a) => a.reduce((x, y) => x + y, 0) / a.length;
console.log(`네모 세기 ${N}명 (${SPEEDS[SPEED].name}) ${RUNS}번:`);
console.log(`  걸린 시간(가상) ${Math.min(...rows.map((r) => r.minutes)).toFixed(1)}~${Math.max(...rows.map((r) => r.minutes)).toFixed(1)}분, 평균 ${avg(rows.map((r) => r.minutes)).toFixed(1)}분`);
console.log(`  쓰인 문제 수 ${Math.min(...rows.map((r) => r.questions))}~${Math.max(...rows.map((r) => r.questions))}개 (상한 30), 문제 소진으로 끝난 판 ${rows.filter((r) => r.fills > 0 || r.passed < r.goal).length}번`);
console.log(`  시간 초과로 닫힌 문제: 판당 평균 ${avg(rows.map((r) => r.timeouts)).toFixed(1)}개, 모두 오답으로 닫힌 문제: 판당 평균 ${avg(rows.map((r) => r.allwrong)).toFixed(1)}개 (최대 ${Math.max(...rows.map((r) => r.allwrong))}개)`);
const NAMES = { num: '몸풀기', trap: '몸풀기(정답 0개 함정)', ones: '1 가득 판', sparse: '곱셈 판', neg: '음수 판', blobs: '덩어리 판', same: '같은 숫자 묶음 판' };
const byKind = {};
for (const r of rows) for (const q of r.perQ) { const k = q.kind === 'num' || q.kind === 'trap' ? `${NAMES[q.kind]} ${q.size}` : NAMES[q.kind] || q.kind; (byKind[k] || (byKind[k] = [])).push(q); }
for (const [k, qs] of Object.entries(byKind)) {
  const solved = qs.filter((q) => q.solved);
  console.log(`  ${k} ${qs.length}문제: 정답 ${Math.min(...qs.map((q) => q.answer))}~${Math.max(...qs.map((q) => q.answer))}개, 맞힌 비율 ${(100 * solved.length / qs.length).toFixed(0)}%, 맞히기까지 평균 ${solved.length ? (avg(solved.map((q) => q.ms)) / 1000).toFixed(0) : '-'}초, 시간 초과 ${qs.filter((q) => q.why === 'time').length}, 모두 오답 ${qs.filter((q) => q.why === 'allwrong').length}`);
}
