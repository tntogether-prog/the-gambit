// 라운드 계획 계산(core/round-plan.js) 시험.
// 기대값은 ChatGPT(아스트라) 답 G-1213-222929(docs/ai/gpt/G-1213-222929-dealer.md)의 표다. 같은 시간 가정과 같은 고르는 순서를
// 쓰면 같은 계획이 나와야 한다(분은 반올림 차이로 0.5분이 걸린 칸만 1 다를 수 있어 기준 분만 비교한다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { planEvening, choices } from '../core/round-plan.js';

const steps = (plan) => plan.steps.filter((s) => s.kind === 'round').map((s) => [s.x, s.d, s.m, s.e]);

test('라운드 계획: 17명 바로 탈락 + 감옥동, 부활전 끔이면 4라운드와 결승, 기준 약 81분(17→14→11→8→2)', () => {
  const r = planEvening({ n: 17, mode: 'P' });
  assert.equal(r.ok, true);
  assert.equal(r.pick.R, 4);
  assert.deepEqual(r.pick.min, [60, 81, 121]);
  assert.deepEqual(steps(r.pick), [[17, 1, 3, 2], [14, 1, 3, 2], [11, 1, 3, 2], [8, 1, 6, 5]]);
  assert.equal(r.pick.steps.at(-1).kind, 'final');
  // 늦어질 때를 위한 3라운드 안(아스트라 표의 대안과 같음)
  const r3 = r.options.find((o) => o.R === 3);
  assert.deepEqual(steps(r3), [[17, 1, 5, 4], [12, 1, 4, 3], [8, 1, 6, 5]]);
  assert.equal(r3.min[1], 62);
});

test('라운드 계획: 17명 데스매치는 4라운드 기준 94분, 지니어스식은 15라운드 기준 223분', () => {
  const d = planEvening({ n: 17, mode: 'D' });
  assert.deepEqual(steps(d.pick), [[17, 1, 8, 4], [12, 1, 6, 3], [8, 1, 6, 3], [4, 1, 2, 1]]);
  assert.equal(d.pick.min[1], 94);
  const g = planEvening({ n: 17, mode: 'G' });
  assert.equal(g.pick.R, 15);
  assert.equal(g.pick.min[1], 223);
});

test('라운드 계획: 아스트라 표의 N 5~20 × 방식 셋 × 부활 켬·끔 96칸과 라운드 수·기준 분이 같다', () => {
  // [P 끔, P 켬, D 끔, D 켬, G 끔, G 켬], 칸마다 [R, 기준 분] 또는 null(갈 길 없음)
  const T = {
    5: [[1, 24], null, null, [2, 38], [3, 48], [4, 73]],
    6: [[1, 24], [2, 49], [2, 34], [2, 48], [4, 63], [5, 87]],
    7: [[2, 51], [2, 56], [2, 45], [3, 65], [5, 84], [6, 109]],
    8: [[2, 44], [3, 73], [3, 48], [3, 62], [6, 98], [7, 123]],
    9: [[3, 70], [3, 73], [3, 52], [4, 79], [7, 112], [8, 143]],
    10: [[3, 63], [3, 73], [4, 62], [3, 78], [8, 126], [9, 150]],
    11: [[3, 63], [3, 72], [4, 66], [3, 76], [9, 140], [10, 164]],
    12: [[4, 82], [3, 72], [5, 75], [3, 80], [10, 154], [11, 177]],
    13: [[4, 82], [3, 72], [4, 75], [4, 89], [11, 168], [12, 191]],
    14: [[4, 81], [3, 72], [3, 75], [4, 94], [12, 181], [13, 205]],
    15: [[4, 81], [2, 73], [3, 80], [4, 99], [13, 195], [14, 219]],
    16: [[4, 81], [3, 71], [3, 84], [4, 103], [14, 209], [15, 233]],
    17: [[4, 81], [3, 71], [4, 94], [4, 108], [15, 223], [16, 247]],
    18: [[4, 81], [3, 71], [4, 98], [4, 113], [16, 237], [17, 261]],
    19: [[4, 81], [3, 71], [4, 103], [4, 117], [17, 251], [18, 275]],
    20: [[4, 81], [3, 78], [4, 108], [4, 122], [18, 265], [19, 289]],
  };
  const cols = [['P', false], ['P', true], ['D', false], ['D', true], ['G', false], ['G', true]];
  for (const [n, row] of Object.entries(T)) {
    cols.forEach(([mode, revive], i) => {
      const r = planEvening({ n: Number(n), mode, revive });
      const got = r.ok ? [r.pick.R, r.pick.min[1]] : null;
      assert.deepEqual(got, row[i], `${n}명 ${mode} 부활 ${revive ? '켬' : '끔'}`);
    });
  }
});

test('라운드 계획: 모든 계획이 규칙을 지킨다(생존 확정 1명 이상, 감옥동 최대 7명, 데스매치는 짝, 부활전 뒤 바로 결승 2명)', () => {
  for (let n = 5; n <= 20; n++) {
    for (const mode of ['P', 'D', 'G']) {
      for (const revive of [false, true]) {
        const r = planEvening({ n, mode, revive });
        for (const o of r.options) {
          let alive = n, p = 0, revived = false;
          o.steps.forEach((s, i) => {
            if (s.kind === 'revive') {
              assert.ok(revive && !revived && s.p >= 2 && s.p === p, `부활전 조건 ${n}${mode}`);
              revived = true; alive += 1; p -= 1;
              assert.equal(o.steps[i + 1].y, 2, '부활전 뒤 라운드는 2명으로 끝난다');
              return;
            }
            if (s.kind === 'final') { assert.equal(alive, 2); assert.equal(i, o.steps.length - 1); return; }
            assert.equal(s.x, alive);
            assert.ok(s.x - s.d - s.m >= 1, '메인 매치 생존 확정 1명 이상');
            assert.ok(s.e >= 1 && s.e < s.m || (mode !== 'P' && s.e * 2 === s.m), '탈락 매치에서 떨어지는 수');
            if (mode === 'P') assert.ok(s.m >= 3 && s.m <= 7);
            if (mode === 'D') assert.equal(s.m, 2 * s.e);
            if (mode === 'G') assert.deepEqual([s.d, s.m, s.e], [0, 2, 1]);
            assert.equal(s.y, s.x - s.d - s.e);
            alive = s.y; p += s.d + s.e;
          });
          assert.equal(revived, revive, '켰으면 부활전을 한 번 한다');
          assert.equal(o.steps.filter((s) => s.kind === 'round').length, o.R, 'R은 일반 라운드 수');
        }
      }
    }
  }
});

test('라운드 계획: 지니어스식 + 감옥동은 막고, 갈 길이 없거나 없는 라운드 수를 고르면 까닭을 말한다', () => {
  const gp = planEvening({ n: 17, mode: 'GP' });
  assert.equal(gp.ok, false);
  assert.match(gp.reason, /감옥동/);
  const none = planEvening({ n: 5, mode: 'D' });
  assert.equal(none.ok, false);
  assert.match(none.reason, /결승 2명까지 갈 길이 없습니다/);
  const bad = planEvening({ n: 17, mode: 'P', R: 1 });
  assert.equal(bad.ok, false);
  assert.match(bad.reason, /가능한 라운드 수: 3, 4/);
  const three = planEvening({ n: 17, mode: 'P', R: 3 });
  assert.equal(three.pick.R, 3);
  assert.deepEqual(choices('G', 2), [], '2명이면 지명할 수 없다');
});

test('라운드 계획(ㄴ단계): 도중에 다시 계산하면 남은 목표 시간(60 − 지난 분 ~ 90 − 지난 분)에 맞춘다', () => {
  // 17명 4라운드 계획에서 2라운드를 마치고(약 38분) 11명이어야 하는데 탈주로 9명, 승부 탈락자 6명이 남은 경우
  const r = planEvening({ n: 9, mode: 'P', p: 6, elapsedMin: 38 });
  assert.equal(r.ok, true);
  const left = [60 - 38, 90 - 38];
  const inRange = r.options.filter((o) => o.min[1] >= left[0] && o.min[1] <= left[1]);
  if (inRange.length) assert.ok(inRange.some((o) => o.R === r.pick.R), '남은 목표 안의 계획을 고른다');
  // 부활전을 이미 했으면 다시 하지 않는다
  const used = planEvening({ n: 6, mode: 'P', revive: true, reviveUsed: true, p: 8 });
  assert.ok(used.options.every((o) => o.steps.every((s) => s.kind !== 'revive')));
  // 부활전이 남았는데 탈락자가 1명뿐이면(나머지 탈주) 부활전이 성립하지 않아 길이 없다(아스트라 D7) → 딜러가 멈추고 묻는다
  const d7 = planEvening({ n: 3, mode: 'D', revive: true, p: 1 });
  assert.equal(d7.ok, false);
});

test('라운드 계획(ㄴ단계): 탈주로 3명이 남으면 준결승(꼴찌 1명만 탈락) 뒤 결승, 처음 계획에는 준결승이 없다', () => {
  // 12-13 20:29 YS 탈주 ㄱ-2: "생존자가 나올 수 없으면 게임을 멈추고 남은 인원에 맞는 라운드로(3명이면 준결승·결승)"
  for (const mode of ['P', 'D']) {
    const r = planEvening({ n: 3, mode, p: 5 });
    assert.equal(r.ok, true, mode);
    assert.deepEqual(r.pick.steps, [{ kind: 'round', x: 3, d: 1, m: 0, e: 0, y: 2, semi: true }, { kind: 'final' }], mode);
    assert.equal(r.pick.R, 1);
  }
  // 지니어스식은 3명에서도 원래 규칙(꼴찌가 한 명을 지명해 1:1)이 되므로 준결승을 쓰지 않는다
  const g = planEvening({ n: 3, mode: 'G' });
  assert.deepEqual(g.pick.steps[0], { kind: 'round', x: 3, d: 0, m: 2, e: 1, y: 2 });
  // 부활전을 이미 했으면 준결승을 쓴다
  assert.equal(planEvening({ n: 3, mode: 'P', revive: true, reviveUsed: true, p: 6 }).pick.steps[0].semi, true);
  // 처음 계획(5~20명)에는 준결승이 끼지 않는다(아스트라 표와 같게)
  for (const mode of ['P', 'D', 'G']) for (let n = 5; n <= 20; n++) for (const revive of [false, true]) {
    for (const o of planEvening({ n, mode, revive }).options) assert.ok(o.steps.every((s) => !s.semi), `${mode} ${n} ${revive}`);
  }
  // 감옥동 저녁에서 4명이 남으면(탈주) 아직 길이 없다: QUESTIONS 54-마로 여쭘
  assert.equal(planEvening({ n: 4, mode: 'P', p: 5 }).ok, false);
});

test('라운드 계획: 범위 밖 입력은 까닭과 함께 거절한다(아스트라 G-1214-023059 R1)', () => {
  // 2.5명 부활전, 21명 계획, 살아 있는 사람 + 떨어진 사람이 20명을 넘는 경우 같은 말이 안 되는 계획을 내지 않는다
  for (const bad of [
    { n: 2, mode: 'G', revive: true, p: 2.5 },
    { n: 21, mode: 'P' },
    { n: 15, mode: 'P', p: 6 },
    { n: 10, mode: 'D', p: -1 },
    { n: 10, mode: 'D', elapsedMin: -5 },
    { n: 10, mode: 'D', R: 1.5 },
    { n: 10, mode: 'D', spread: -1 },
    // G-1214-024409 R2·R3: 잘못된 목표 시간, 정수가 아닌 인원
    { n: 17, mode: 'P', target: [] },
    { n: 17, mode: 'P', target: [90, 60] },
    { n: 17, mode: 'P', target: [-10, 60] },
    { n: 17, mode: 'P', target: [60, Infinity] },
    { n: 17, mode: 'P', target: 75 },
    { n: 3.5, mode: 'P' },
    // G-1214-025258 R2a·R4·연동·수치 한계: 빈 칸 있는 목표, 상속 속성·배열 방식, 문자열 부활, 초로 바꾸면 무한대인 목표
    { n: 17, mode: 'P', target: new Array(2) },
    { n: 17, mode: 'P', target: [, 90] }, // eslint-disable-line no-sparse-arrays
    { n: 17, mode: 'P', target: [60, , ] }, // eslint-disable-line no-sparse-arrays
    { n: 2, mode: 'constructor' },
    { n: 3, mode: 'toString' },
    { n: 2, mode: '__proto__' },
    { n: 3, mode: ['P'] },
    { n: 17, mode: 'P', revive: 'false' },
    { n: 17, mode: 'P', reviveUsed: 1 },
    { n: 17, mode: 'P', target: [1e308, 1e308] },
  ]) {
    const r = planEvening(bad);
    assert.equal(r.ok, false, JSON.stringify(bad));
    assert.ok(r.reason && r.reason.length > 5, JSON.stringify(bad));
    assert.equal(r.pick, null);
  }
  assert.equal(planEvening({ n: 3.5, mode: 'P' }).reason, '살아 있는 사람 수는 정수여야 합니다.');
  // 목표 시간을 null로 주면 주지 않은 것과 같다(기본 60~90분 → 17명 P는 4라운드)
  assert.equal(planEvening({ n: 17, mode: 'P', target: null }).pick.R, 4);
  assert.equal(planEvening({ n: 17, mode: 'P', target: [60, 60] }).ok, true, '하한 = 상한은 된다');
  assert.equal(planEvening({ n: 17, mode: 'P', target: [0, 0] }).ok, true, '[0, 0]도 된다');
  assert.equal(planEvening({ n: 17, mode: 'P', target: [240, 240] }).pick.R, 7, '큰 목표는 그대로 계산');
  assert.equal(planEvening({ n: 17, mode: 'P', revive: false }).pick.R, 4, '불리언 false는 그대로');
  // 경계 안은 그대로 된다: 20명, 살아 있는 사람 + 떨어진 사람 = 20명
  assert.equal(planEvening({ n: 20, mode: 'P' }).ok, true);
  assert.equal(planEvening({ n: 14, mode: 'P', p: 6 }).ok, true);
});

test('라운드 계획: spread를 주면 같은 라운드 수 안에서 탈락 매치 인원을 고르게 나눈다(QUESTIONS 54-다, 기본은 꺼짐)', () => {
  // 아스트라 G-1214-023059 "54-다 분산 실험": 17명 P, spread 7초 → 4라운드 그대로, 감옥동 4·4·4·3명, 기준 81분 49초(41초 더)
  const base = planEvening({ n: 17, mode: 'P' });
  const even = planEvening({ n: 17, mode: 'P', spread: 7 });
  const prisons = (o) => o.pick.steps.filter((s) => s.kind === 'round').map((s) => s.m);
  assert.deepEqual(prisons(base), [3, 3, 3, 6]);
  assert.deepEqual(prisons(even), [4, 4, 4, 3]);
  assert.equal(even.pick.R, 4);
  assert.equal(Math.round(base.pick.sec[1]), 81 * 60 + 8);
  assert.equal(Math.round(even.pick.sec[1]), 81 * 60 + 49);
  // 실제 예상 시간에는 무게를 더하지 않는다(보여 주는 분은 원래 시간)
  assert.deepEqual(even.pick.min, [61, 82, 122]);
  // 5~20명 P(부활 켬·끔): 목표 시간 안에 드는 계획 수는 같고(25), 마지막 감옥동이 5명 이상인 계획은 14 → 8
  const count = (sp) => {
    let inTarget = 0, bigLast = 0;
    for (let n = 5; n <= 20; n++) for (const revive of [false, true]) {
      const r = planEvening({ n, mode: 'P', revive, spread: sp });
      if (!r.ok) continue;
      const m = r.pick.sec[1] / 60;
      if (m >= 60 && m <= 90) inTarget++;
      const rounds = r.pick.steps.filter((s) => s.kind === 'round');
      if (rounds[rounds.length - 1].m >= 5) bigLast++;
    }
    return [inTarget, bigLast];
  };
  assert.deepEqual(count(0), [25, 14]);
  assert.deepEqual(count(7), [25, 8]);
});
