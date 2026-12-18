// 시뮬레이션: 아무도(또는 일부가) 누르지 않을 때 게임이 시간만으로 끝나는지 본다.
import { GAMES, GAME_LIST } from '../core/registry.js';
import { BOTS } from '../core/bots.js';
import { makeRng } from '../core/rng.js';
import { clone } from '../core/util.js';

const T0 = 1_800_000_000_000;
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'P' + (i + 1), name: '참가자' + (i + 1) }));
const sizes = { 'square-count': [2, 9, 17], heavy13: [4, 7], 'black-white': [2], 'gyeol-hap': [2], 'twelve-janggi': [2], hexagon: [2], 'black-white-2': [2], 'formula-signal': [2], 'time-auction': [2, 6], 'russian-roulette': [6], 'piggy-bank': [4], 'wall-baduk': [2, 3], gradation: [2, 3], 'indian-poker': [2], 'nine-mens-morris': [2], 'hit-stay': [2, 5], 'sniper-holdem': [3, 5], 'formula-tower': [2, 3], 'wall-baduk-2': [2, 3], 'laser-janggi': [2], 'double-sided-poker': [2], monorail: [2], 'point-omok': [2], 'card-janggi': [2], 'color-link': [2], 'two-thirds': [8, 17], 'lone-number': [8, 17], 'trust-pairs': [8, 17], 'price-market': [5, 10], 'doubt-bet': [5, 10], 'bluff-relay': [5, 10], 'split-steal': [2, 3] };
const fmt = (ms) => ms >= 3600e3 ? `${(ms / 3600e3).toFixed(1)}시간` : ms >= 60e3 ? `${(ms / 60e3).toFixed(1)}분` : `${(ms / 1000).toFixed(0)}초`;

/** active: 입력하는 사람 id 집합. 나머지는 가만히 있다. force: 막히면 공용 화면의 "대신 진행"을 누른다. */
function run(logic, n, seed, active, { force = false, maxSteps = 200000 } = {}) {
  const rng = makeRng(seed);
  const players = people(n);
  let now = T0;
  let st = logic.createState({ players, config: {}, seed: rng.int(4294967296), now });
  const bot = BOTS[logic.meta.id];
  let steps = 0, stuck = null, forces = 0, timeouts = 0, acts = 0;
  while (!logic.isOver(st)) {
    if (++steps > maxSteps) return { end: 'loop', steps, time: now - T0, phase: st.phase };
    const timers = (logic.timers(st) || []).slice().sort((a, b) => a.at - b.at);
    const pub = clone(logic.publicView(st));
    // 입력하는 사람들에게 기회를 준다(가상 시간 1초마다)
    let acted = false;
    for (const p of players) {
      if (!active.has(p.id)) continue;
      const a = bot(pub, clone(logic.playerView(st, p.id)), p.id, rng, now);
      if (!a) continue;
      const draft = clone(st);
      const r = logic.applyAction(draft, p.id, a, { now });
      if (r && r.ok) { st = draft; acted = true; acts++; break; }
    }
    if (acted) { now += 1000; continue; }
    if (timers.length) {
      const t = timers[0];
      if (now + 1000 < t.at && active.size) { now += 1000; continue; }          // 아직 마감 전: 기다린다
      now = Math.max(now, t.at);
      const draft = clone(st); logic.onTimer(draft, t.id, { now }); st = draft; timeouts++;
      continue;
    }
    if (active.size && steps % 50 !== 0) { now += 1000; continue; }              // 입력하는 사람이 곧 누를 수도 있다
    // 타이머도 없고 누를 사람도 없다: 막힌 상태
    if (!stuck) stuck = { phase: st.phase, at: now - T0 };
    if (!force) return { end: 'stuck', steps, time: now - T0, phase: st.phase, stuck };
    const draft = clone(st);
    const r = logic.applyAction(draft, '@host', { t: 'force' }, { now });
    if (!r || !r.ok) return { end: 'stuck-even-with-force', steps, time: now - T0, phase: st.phase, err: r && r.error };
    st = draft; forces++; now += 1000;
  }
  const res = logic.getResult(st);
  return { end: 'over', steps, time: now - T0, forces, timeouts, acts, stuck, winner: res.rankings[0] && res.rankings[0].name, label: res.rankings[0] && res.rankings[0].label };
}

for (const g of GAME_LIST) {
  const id = g.meta.id;
  for (const n of sizes[id]) {
    const ids = people(n).map((p) => p.id);
    const cases = [
      ['아무도 안 누름', new Set()],
      ['한 명만 누름', new Set([ids[0]])],
      ['한 명만 안 누름', new Set(ids.slice(1))],
    ];
    for (const [name, active] of cases) {
      const outcomes = {};
      let worst = 0, sample = null;
      for (let seed = 1; seed <= 60; seed++) {
        let r = run(g, n, seed, active);
        let tag = r.end;
        if (r.end === 'stuck') { const r2 = run(g, n, seed, active, { force: true }); tag = `stuck(${r.phase}) → 대신 진행 시 ${r2.end}${r2.forces ? ` (${r2.forces}회)` : ''}`; r = r2; }
        outcomes[tag] = (outcomes[tag] || 0) + 1;
        if (r.time > worst) { worst = r.time; sample = r; }
      }
      console.log(`${g.meta.name} ${n}명 · ${name}: ${Object.entries(outcomes).map(([k, v]) => `${k} ×${v}`).join(', ')} · 가장 긴 판 ${fmt(worst)}${sample && sample.label ? ` (1위: ${sample.label})` : ''}`);
    }
  }
}
