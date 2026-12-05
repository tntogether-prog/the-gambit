// 네모 세기의 구조 있는 판을 유형·단계별로 여러 개 만들어 정답 분포, 풀이의 합 = 정답인지, 만드는 시간을 본다.
//   node tools/gen-lab.mjs [유형별 판 수=300]
import { makeRng } from '../core/rng.js';
import { kindBoard, KINDS, LEVELS, howOnes, howSparse, howBlobs, howSame } from '../games/square-count.gen.js';
import { solve } from '../games/square-count.logic.js';

const pct = (xs, p) => xs.slice().sort((a, b) => a - b)[Math.min(xs.length - 1, Math.floor(xs.length * p))];
const N = Number(process.argv[2] || 300);
for (const kind of KINDS) {
  for (let level = 0; level < LEVELS[kind].length; level++) {
    const spec = LEVELS[kind][level];
    const answers = [], times = [], parts = [];
    let out = 0, bad = 0;
    const rng = makeRng(1000 + level * 7 + kind.length);
    for (let i = 0; i < N; i++) {
      const t0 = performance.now();
      const b = kindBoard(rng, KINDS.indexOf(kind) + level * KINDS.length);
      times.push(performance.now() - t0);
      const answer = solve(b.grid, b.target).length;
      answers.push(answer);
      if (answer < spec.min || answer > spec.max) out++;
      if (b.how) { parts.push(b.how.length); if (b.how.reduce((a, p) => a + p.n, 0) !== answer) bad++; }
    }
    console.log(`${kind} L${level}: 정답 ${Math.min(...answers)}~${Math.max(...answers)} (중앙 ${pct(answers, 0.5)}), 범위 밖 ${out}, 풀이 합 불일치 ${bad}, 풀이 줄 수 ${parts.length ? Math.min(...parts) + '~' + Math.max(...parts) : '-'}, 만드는 시간 최대 ${Math.max(...times).toFixed(0)}ms 평균 ${(times.reduce((a, b) => a + b, 0) / N).toFixed(1)}ms`);
  }
}
// 예시 출력
const show = (b) => {
  console.log(`\n[${b.kind}] 목표 ${b.target} 정답 ${solve(b.grid, b.target).length}`);
  for (const row of b.grid) console.log('  ' + row.map((v) => (v === null ? ' .' : String(v).padStart(2))).join(' '));
  for (const p of b.how || []) console.log(`   - ${p.label}${p.expr ? ': ' + p.expr : ''} = ${p.n}`);
};
const rng = makeRng(42);
for (let idx = 0; idx < 15; idx++) show(kindBoard(rng, idx));
