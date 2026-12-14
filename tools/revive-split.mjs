// 부활전 미니게임 "나눠 갖기 / 나만 갖기"의 보상표 후보를 비교하는 개발용 계산 (2026-12-14, 제작 전 기획 검토용).
// 앱에는 쓰이지 않는다. ChatGPT 요청 C-1214-124930과 함께 읽는다.
//
// 선택: 'S' = 나눠 갖기, 'T' = 나만 갖기. 표 하나(f)는 모두의 선택을 받아 사람마다 { live: 부활하면 1, g: 받는 갬빗 }을 돌려준다.
// 보는 것 세 가지:
//   1) 남들의 선택마다 내가 S/T를 고르면 사는지·갬빗이 몇 개인지 (어느 쪽이 늘 같거나 나으면 "약하게 지배")
//   2) 부활의 값 V(갬빗 몇 개만큼의 값인지)를 둔 대칭 혼합 균형: 모두 같은 비율 p로 T를 고를 때 S와 T의 기대값이 같아지는 p
//   3) 사람 모형: 각자 그냥 q의 확률로 T를 고른다고 볼 때 부활 인원 분포와 풀리는 갬빗
// 실행: node tools/revive-split.mjs
const deal = (t, c, table) => table[t](c);
const none = (c) => c.map(() => ({ live: 0, g: 0 }));
const takerOnly = (g) => (c) => c.map((x) => (x === 'T' ? { live: 1, g } : { live: 0, g: 0 }));
const sharerOnly = (g) => (c) => c.map((x) => (x === 'S' ? { live: 1, g } : { live: 0, g: 0 }));
const all = (g) => (c) => c.map(() => ({ live: 1, g }));

// 키는 나만 갖기를 고른 사람 수
const OPTIONS = {
  '2명판 (YS가 정한 것)': { n: 2, t: { 0: all(5), 1: takerOnly(10), 2: none } },
  'A 3명 YS 출발점: 둘 이상 나만 갖기면 모두 탈락, 나누면 3개쯤': { n: 3, t: { 0: all(10 / 3), 1: takerOnly(10), 2: none, 3: none } },
  'B 혼자 다르게 고른 사람이 산다 (나만 2명이면 나눔 1명만 10개)': { n: 3, t: { 0: all(4), 1: takerOnly(10), 2: sharerOnly(10), 3: none } },
  'B2 같은데 나눔 1명 생존은 4개': { n: 3, t: { 0: all(4), 1: takerOnly(10), 2: sharerOnly(4), 3: none } },
  'C 욕심은 갬빗만 (나만 1명이면 셋 다 살고 나만 쪽 10)': { n: 3, t: { 0: all(4), 1: (c) => c.map((x) => (x === 'T' ? { live: 1, g: 10 } : { live: 1, g: 0 })), 2: sharerOnly(10), 3: none } },
  'D 나누면 판이 커짐 (나누면 10개씩)': { n: 3, t: { 0: all(10), 1: takerOnly(10), 2: none, 3: none } },
};

const profiles = (n) => [...Array(1 << n)].map((_, m) => [...Array(n)].map((__, i) => ((m >> i) & 1 ? 'T' : 'S')));
const outcome = (opt, c) => deal(c.filter((x) => x === 'T').length, c, opt.t);
const prob = (c, q) => c.reduce((a, x) => a * (x === 'T' ? q : 1 - q), 1);

function spread(opt, q) {
  const cnt = Array(opt.n + 1).fill(0); let gams = 0;
  for (const c of profiles(opt.n)) {
    const P = prob(c, q), o = outcome(opt, c);
    cnt[o.reduce((a, x) => a + x.live, 0)] += P;
    gams += P * o.reduce((a, x) => a + x.live * x.g, 0);
  }
  return { cnt, mean: cnt.reduce((a, x, i) => a + x * i, 0), gams };
}

function equilibrium(opt, V) {
  const pay = (me, p) => profiles(opt.n - 1).reduce((e, others) => {
    const o = outcome(opt, [me, ...others])[0];
    return e + prob(others, p) * o.live * (V + o.g);
  }, 0);
  const d = (p) => pay('T', p) - pay('S', p);
  if (d(0) <= 0) return 0;          // 아무도 T를 안 고를 때도 T가 이득이 아니면 p = 0
  if (d(1) >= 0) return 1;          // 모두 T여도 T가 손해가 아니면 p = 1 (T가 지배)
  let lo = 0, hi = 1;
  for (let i = 0; i < 60; i++) { const m = (lo + hi) / 2; if (d(m) > 0) lo = m; else hi = m; }
  return (lo + hi) / 2;
}

const pct = (x) => `${Math.round(x * 100)}%`;
const line = (r) => `부활 ${r.cnt.map((x, i) => `${i}명 ${pct(x)}`).join(' · ')} | 평균 ${r.mean.toFixed(2)}명 | 풀리는 갬빗 ${r.gams.toFixed(1)}개`;
for (const [name, opt] of Object.entries(OPTIONS)) {
  console.log(`\n== ${name}`);
  for (const others of profiles(opt.n - 1)) {
    const s = outcome(opt, ['S', ...others])[0], t = outcome(opt, ['T', ...others])[0];
    const say = (o) => (o.live ? `부활 ${+o.g.toFixed(1)}개` : '탈락');
    console.log(`  남들 ${others.map((x) => (x === 'T' ? '나만' : '나눔')).join('·')}: 내가 나눔 → ${say(s)} / 내가 나만 → ${say(t)}`);
  }
  for (const V of [15, 30, 60]) { const p = equilibrium(opt, V); console.log(`  균형(V=${V}) 나만 ${pct(p)} → ${line(spread(opt, p))}`); }
  for (const q of [0.3, 0.5, 0.7]) console.log(`  사람 모형 나만 ${pct(q)} → ${line(spread(opt, q))}`);
}
