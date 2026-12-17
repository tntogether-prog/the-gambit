import test from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlan, split } from '../core/day-plan.js';
import { inspectPlan, partitionRanks, roundOptions } from '../core/dealer-options.js';
import { GAMES } from '../core/registry.js';
import { problemWith } from '../core/engine.js';

const round = (x, k, kind = 'prison', semi = false) => ({ x, k, ...split(x, k, kind, semi) });

test('딜러 · 5~20명 기본 틀에서 현행 자체 탈락과 순위 분리가 필요한 자리를 구분한다', () => {
  let count = 0, missing = 0;
  for (let n = 5; n <= 20; n++) {
    const { rounds } = inspectPlan(defaultPlan(n));
    assert.ok(rounds.length);
    for (const r of rounds) {
      count++;
      assert.ok(r.main.length);
      for (const id of r.main) assert.equal(problemWith(GAMES.get(id).meta, r.x), null);
      for (const id of [...r.native, ...r.rank]) assert.equal(problemWith(GAMES.get(id).meta, r.kind === 'death' ? 2 : r.m), null);
      if (!r.native.length) {
        missing++;
        assert.ok(r.rank.length);
        assert.equal(r.e, 2);
        assert.ok([4, 5].includes(r.m));
      }
    }
  }
  assert.deepEqual([count, missing], [80, 31]);
  assert.equal(inspectPlan({ n: 88 }).ok, false);
});

test('딜러 · 네모 세기 미통과끼리 꼴찌를 자르지 않고 준결승에 일반 게임을 넣지 않는다', () => {
  assert.ok(!roundOptions(round(10, 2, 'death')).main.includes('square-count'));
  assert.ok(roundOptions(round(5, 2)).main.includes('time-auction'));
  assert.ok(!roundOptions(round(7, 2)).main.includes('time-auction'));
  assert.ok(roundOptions(round(7, 2)).main.includes('heavy13'));
  assert.ok(!roundOptions(round(5, 2)).main.includes('hit-stay'));
  for (const n of [3, 4, 5]) assert.deepEqual(roundOptions(round(n, n - 2, 'death', true)).main, ['hit-stay']);
  assert.deepEqual(roundOptions(round(6, 4, 'prison', true)).main, []);
});

test('딜러 · 먼저 안 한 게임만, 다 했으면 가장 오래전에 한 게임부터. 네모 세기는 되풀이하지 않는다', () => {
  const r = round(5, 2);
  const played = ['price-market', 'square-count', 'bluff-relay', 'doubt-bet', 'price-market'];
  assert.deepEqual(roundOptions(r, played).main, ['time-auction']);
  assert.deepEqual(roundOptions(r, [...played, 'time-auction']).main, ['bluff-relay', 'doubt-bet', 'price-market', 'time-auction']);
});

test('딜러 · 고정 탈락 수의 게임은 순위 분리로 바꿀 수 없다', () => {
  const r = round(17, 3);
  assert.deepEqual(roundOptions(r).native, ['russian-roulette']);
  assert.ok(!roundOptions({ ...r, e: 1 }).native.includes('russian-roulette'));
  assert.ok(!roundOptions(round(5, 2)).rank.includes('sniper-holdem'));
  assert.deepEqual(roundOptions(round(4, 2, 'prison', true)).native, ['gradation']);
  assert.equal(roundOptions(round(5, 3, 'death', true)).native.length, 14);
});

const ids = ['a', 'b', 'c', 'd', 'e'];
const row = (rank, ...ids) => ({ rank, ids });
const ranked = { rankings: [row(4, 'd'), row(2, 'b', 'c'), row(1, 'a'), row(5, 'e')] };
test('딜러 · 순위표를 건드리지 않고 생존·후보·즉시 탈락과 준결승·감옥동을 각각 나눈다', () => {
  const before = JSON.stringify(ranked);
  assert.deepEqual(partitionRanks(ids, ranked, [1, 3, 1]).groups, [['a'], ['b', 'c', 'd'], ['e']]);
  assert.deepEqual(partitionRanks(ids, ranked, [1, 4, 0]).groups, [['a'], ['b', 'c', 'd', 'e'], []]);
  assert.deepEqual(partitionRanks(ids, ranked, [3, 2]).groups, [['a', 'b', 'c'], ['d', 'e']]);
  assert.equal(JSON.stringify(ranked), before);
});

test('딜러 · 공동 순위에 경계가 걸리거나 명단·결과가 불완전하면 탈락을 정하지 않는다', () => {
  const same = { rankings: [row(1, 'a'), row(2, 'b'), row(2, 'c'), row(4, 'd'), row(5, 'e')] };
  assert.match(partitionRanks(ids, same, [2, 3]).reason, /동점/);
  assert.equal(partitionRanks(ids, same, [3, 2]).ok, true);
  assert.equal(partitionRanks(ids, ranked, [1, 3]).ok, false);
  for (const result of [null, { rankings: [] }, { rankings: [null] }, { ...ranked, unranked: [row(null, 'd')] },
    { rankings: [row(1, 'a'), row(3, 'b', 'c', 'd', 'e')] },
    { rankings: [row(1, 'a', 'b', 'c', 'd', 'A')] }, { rankings: [row(1, 'a', 'b', 'c', 'd', 'a')] }]) {
    const p = partitionRanks(ids, result, [3, 2]);
    assert.equal(p.ok, false);
    assert.equal(p.groups, undefined);
  }
});
