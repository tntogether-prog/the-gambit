// 오늘 게임의 틀(core/day-plan.js) 시험. 2026-12-14 03:22 KST YS 말씀: 라운드를 늘려 한 라운드에 4~5명씩 떨어지는 판이 없게,
// 총 라운드 수·라운드별 입장 인원·부활전 자리와 인원만 YS가 정하고 나머지는 딜러가 정한다.
// 03:41 KST YS: 데스매치 라운드는 메인 매치 꼴찌 1명 + 1:1에서 1명, 감옥동 라운드는 메인 매치에서 아무도 안 떨어지고 감옥동에서 2명.
// 감옥동과 데스매치를 섞어 쓴다(기본 번갈아, 라운드마다 바꿀 수 있음).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlan, drops, check, adjustEntry, canAdjust, setRounds, setRevive, setKind, canToggleKind, roundRange, split, roundOk, recommendedRounds, PRISON_MIN, PRISON_MAX } from '../core/day-plan.js';

test('오늘 게임 틀: 17명 기본은 8라운드, 라운드마다 많아야 2명(17 → 15 → 13 → 11 → 9 → 7 → 5 → 3 → 결승 2)', () => {
  const p = defaultPlan(17);
  assert.equal(p.ok, true);
  assert.equal(p.R, 8);
  assert.deepEqual(p.entries, [17, 15, 13, 11, 9, 7, 5, 3]);
  assert.deepEqual(drops(p), [2, 2, 2, 2, 2, 2, 2, 1]);
  // 기본은 1라운드 감옥동부터 번갈아. 감옥동: 메인 매치 탈락 없이 6명(17의 3분의 1)이 가서 2명 탈락
  assert.deepEqual(p.kinds, ['prison', 'death', 'prison', 'death', 'prison', 'death', 'prison', 'death']);
  assert.deepEqual(p.rounds[0], { no: 1, x: 17, k: 2, kind: 'prison', d: 0, m: 6, e: 2 });
  // 데스매치: 꼴찌 1명 바로 탈락 + 그 위 2명 1:1에서 1명
  assert.deepEqual(p.rounds[1], { no: 2, x: 15, k: 2, kind: 'death', d: 1, m: 2, e: 1 });
  // 마지막 3명 → 결승 2명: 1명만 떨어지므로 아래 2명 1:1(바로 탈락 없음)
  assert.deepEqual(p.rounds[7], { no: 8, x: 3, k: 1, kind: 'death', d: 0, m: 2, e: 1 });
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
    // 감옥동과 데스매치가 둘 다 나온다(YS: 거의 다 데스매치면 감옥동을 버린 것 같다)
    assert.ok(p.kinds.includes('prison') && p.kinds.includes('death'), `${n}명 ${p.kinds}`);
    // 감옥동은 3~7명, 1명 이상 살아 돌아오고, 메인 매치에서 아무도 안 떨어진다
    for (const r of p.rounds.filter((q) => q.kind === 'prison')) {
      assert.ok(r.m >= PRISON_MIN && r.m <= PRISON_MAX && r.m - r.e >= 1 && r.d === 0 && r.x - r.m >= 1, `${n}명 ${JSON.stringify(r)}`);
    }
  }
});

test('오늘 게임 틀: 라운드마다 감옥동/데스매치를 바꿀 수 있고, 안 되는 인원이면 막는다', () => {
  const p = defaultPlan(17);
  const q = setKind(p, 2, 'prison');                    // 2라운드 15명: 데스매치 → 감옥동(5명 중 2명)
  assert.equal(q.ok, true);
  assert.equal(q.kinds[1], 'prison');
  assert.deepEqual(q.rounds[1], { no: 2, x: 15, k: 2, kind: 'prison', d: 0, m: 5, e: 2 });
  assert.ok(q.time[1] > p.time[1], '감옥동(여럿이 한 판)이 1:1보다 길게 어림된다');
  // 8라운드 3명 → 결승 2명은 감옥동이 안 된다(3명이 다 가면 메인 매치에 남는 사람이 없음)
  assert.equal(canToggleKind(p, 8), false);
  const no = setKind(p, 8, 'prison');
  assert.ok(no.blocked);
  assert.equal(no.kinds[7], 'death', '막히면 그대로');
  // 고른 종류는 라운드 수·부활전을 바꿔도 되는 데까지 남는다
  assert.equal(setRevive(q, { after: 5, count: 1 }).kinds[1], 'prison');
  assert.equal(setRounds(q, 9).kinds[1], 'prison');
  // 고르지 않은 라운드는 새 인원에서 다시 번갈아 나눈다(대신 넣은 종류가 굳지 않게): 15라운드여도 뒤쪽까지 섞인다
  let r = p;
  for (let i = 0; i < 7; i++) r = setRounds(r, r.R + 1);
  assert.equal(r.R, 15);
  assert.deepEqual(r.kinds.slice(8, 14), ['prison', 'death', 'prison', 'death', 'prison', 'death']);
  assert.equal(r.kinds[14], 'death', '마지막 3명은 감옥동이 안 되어 데스매치');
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
  assert.equal(roundOk(3, 1, 'prison'), false);           // 감옥동에 3명이 가면 메인 매치에 남는 사람이 없음
  assert.equal(roundOk(4, 2, 'prison'), true);            // 4명 중 3명이 감옥동, 2명 탈락
  assert.equal(roundOk(4, 1, 'sideways'), false);         // 없는 종류
  assert.equal(roundOk(4, 2), true);                      // 꼴찌 1 + 1:1
  assert.equal(roundOk(5, 3), false);                     // 꼴찌 1 + 1:1 두 판(4명) → 생존 확정 0명
  assert.equal(roundOk(6, 3), true);
  assert.equal(roundOk(3, 2), false);                     // 1명만 남음
  assert.deepEqual(split(9, 3), { kind: 'death', d: 1, m: 4, e: 2 });          // 데스매치 3명: 꼴찌 1명 + 1:1 두 판
  assert.deepEqual(split(9, 2, 'prison'), { kind: 'prison', d: 0, m: 4, e: 2 }); // 감옥동: 9의 3분의 1=3이지만 2명은 살아 돌아오게 4명
  assert.deepEqual(split(20, 2, 'prison'), { kind: 'prison', d: 0, m: 6, e: 2 }); // 20명이어도 기본은 6명까지
  assert.equal(defaultPlan(4).ok, false);
  assert.equal(defaultPlan(21).ok, false);
});
