// 오늘 게임의 틀(core/day-plan.js) 시험. 2026-12-14 03:22 KST YS 말씀: 라운드를 늘려 한 라운드에 4~5명씩 떨어지는 판이 없게,
// 총 라운드 수·라운드별 입장 인원·부활전 자리와 인원만 YS가 정하고 나머지는 딜러가 정한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlan, drops, check, adjustEntry, canAdjust, setRounds, setRevive, roundRange, split, roundOk, recommendedRounds } from '../core/day-plan.js';

test('오늘 게임 틀: 17명 기본은 8라운드, 라운드마다 많아야 2명(17 → 15 → 13 → 11 → 9 → 7 → 5 → 3 → 결승 2)', () => {
  const p = defaultPlan(17);
  assert.equal(p.ok, true);
  assert.equal(p.R, 8);
  assert.deepEqual(p.entries, [17, 15, 13, 11, 9, 7, 5, 3]);
  assert.deepEqual(drops(p), [2, 2, 2, 2, 2, 2, 2, 1]);
  // 딜러의 기본 나눔: 2명이면 꼴찌 1명 바로 탈락 + 아래 2명 1:1, 1명이면 아래 2명 1:1
  assert.deepEqual(p.rounds[0], { no: 1, x: 17, k: 2, d: 1, m: 2, e: 1 });
  assert.deepEqual(p.rounds[7], { no: 8, x: 3, k: 1, d: 0, m: 2, e: 1 });
  assert.ok(p.time[0] < p.time[1] && p.time[1] < p.time[2]);
});

test('오늘 게임 틀: 5~20명 모두 기본 틀이 말이 되고, 떨어진 사람 합이 참가 − 2, 한 라운드에 많아야 2명', () => {
  for (let n = 5; n <= 20; n++) {
    const p = defaultPlan(n);
    assert.equal(p.ok, true, `${n}명`);
    assert.equal(p.R, recommendedRounds(n));
    const ks = drops(p);
    assert.equal(ks.reduce((a, b) => a + b, 0), n - 2, `${n}명 합`);
    assert.ok(ks.every((k) => k >= 1 && k <= 2), `${n}명 ${ks}`);
    // 처음에 조금 많이, 갈수록 조금씩(늘지 않는다)
    for (let i = 1; i < ks.length; i++) assert.ok(ks[i] <= ks[i - 1], `${n}명 ${ks}`);
  }
});

test('오늘 게임 틀: 패자부활전은 라운드 사이 한 번, 돌아오는 만큼 더 떨어뜨리고 부활전에는 그때까지 떨어진 사람이 모두 나온다', () => {
  const p = setRevive(defaultPlan(17), { after: 5, count: 2 });
  assert.equal(p.ok, true);
  const ks = drops(p);
  assert.equal(ks.reduce((a, b) => a + b, 0), 17 - 2 + 2);
  const rv = p.rounds.find((r) => r.revive);
  assert.equal(rv.after, 5);
  const before = p.rounds.filter((r) => !r.revive && r.no <= 5).reduce((t, r) => t + r.k, 0);
  assert.equal(rv.p, before, '부활전 참가 = 1~5라운드 탈락자 전부');
  // 6라운드 입장 = 5라운드 생존 + 부활
  assert.equal(p.entries[5], p.entries[4] - ks[4] + 2);
  // 자리·인원 범위 밖은 막는다
  assert.equal(check({ ...p, revive: { after: 8, count: 1 } }).ok, false);
  assert.equal(check({ ...p, revive: { after: 3, count: 4 } }).ok, false);
});

test('오늘 게임 틀: 라운드 수를 바꾸면 기본 틀로 다시 나누고, 범위 밖은 말이 안 된다', () => {
  const p = defaultPlan(17);
  const [least, most] = roundRange(17);
  assert.equal(most, 15, '1명씩 떨어지면 15라운드');
  assert.ok(least < 8);
  const ten = setRounds(p, 10);
  assert.equal(ten.ok, true);
  assert.deepEqual(drops(ten), [2, 2, 2, 2, 2, 1, 1, 1, 1, 1]);
  assert.equal(setRounds(p, least - 1).ok, false);
  // 부활전 자리가 새 라운드 수 밖이면 마지막 사이로 옮긴다
  const r = setRounds(setRevive(p, { after: 7, count: 1 }), 6);
  assert.equal(r.revive.after, 5);
});

test('오늘 게임 틀: 라운드별 입장 인원 ±는 앞뒤 라운드의 떨어지는 수를 함께 바꾸고, 말이 안 되면 막는다', () => {
  const p = defaultPlan(17);
  const up = adjustEntry(p, 3, 1);                       // 3라운드 13 → 14: 2라운드는 1명, 3라운드는 3명이 떨어짐
  assert.equal(up.ok, true);
  assert.deepEqual(up.entries, [17, 15, 14, 11, 9, 7, 5, 3]);
  assert.deepEqual(drops(up).slice(1, 3), [1, 3]);
  // 1라운드는 바꿀 수 없다, 앞 라운드에서 아무도 안 떨어지게 하는 것도 막는다
  assert.equal(canAdjust(p, 1, 1), false);
  assert.equal(canAdjust(p, 2, 1), true);                 // 2라운드 15 → 16: 1라운드에서 1명
  assert.equal(canAdjust(p, 2, 2), false);                // 15 → 17: 1라운드에서 아무도 안 떨어짐
  const blocked = adjustEntry(adjustEntry(p, 2, 1), 2, 1); // 15 → 16 → 17: 1라운드에서 0명
  assert.ok(blocked.blocked);
  assert.equal(blocked.entries[1], 16, '막히면 그대로');
  // 마지막 라운드는 3명 아래로 못 내린다(결승 2명 전에 1명은 떨어져야)
  assert.equal(canAdjust(p, 8, -1), false);
});

test('오늘 게임 틀: 한 라운드가 말이 되는 조건(생존 확정 1명 이상, 다음에 2명 이상)', () => {
  assert.equal(roundOk(3, 1), true);                      // 3명 중 아래 2명 1:1
  assert.equal(roundOk(4, 2), true);                      // 꼴찌 1 + 1:1
  assert.equal(roundOk(5, 3), false);                     // 꼴찌 1 + 4명 함께 → 생존 확정 0명
  assert.equal(roundOk(6, 3), true);
  assert.equal(roundOk(3, 2), false);                     // 1명만 남음
  assert.deepEqual(split(9, 3), { d: 1, m: 4, e: 2 });
  assert.equal(defaultPlan(4).ok, false);
  assert.equal(defaultPlan(21).ok, false);
});
