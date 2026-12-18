// 질문 55-하. 힛스테이에서 칩을 잃고 빠지는 것과 하루 전체에서의 탈락은 다르다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as hs from '../games/hit-stay.logic.js';
import * as view from '../games/hit-stay.view.js';
import { rulesOf, detailOf } from '../core/registry.js';

const players = (n) => Array.from({ length: n }, (_, i) => ({ id: `u${i}`, name: `참가자${i}` }));
const game = (n, cfg = {}, seed = 1) => hs.createState({ players: players(n), config: { role: 'semi', ...cfg }, now: 0, seed });
const screen = (id) => ({ me: id, now: 0, local: {}, busy: false });
const tick = (st) => {
  const [timer] = hs.timers(st);
  hs.onTimer(st, timer.id, { now: timer.at });
};
function finish(st, total) {
  let last;
  for (let i = 0; !hs.isOver(st); i++) {
    assert.ok(i < 2000);
    assert.equal(hs.potOf(st) + Object.values(st.stack).reduce((a, b) => a + b, 0), total);
    if (st.phase === 'show') last = hs.publicView(st);
    tick(st);
  }
  assert.equal(Object.values(st.stack).reduce((a, b) => a + b, 0), total);
  return { result: hs.getResult(st), last };
}

test('힛스테이 준결승은 3~5명만, 섞은 좌석과 무관하게 본인 갬빗만 칩으로 더하고 기본금은 한 번 차감', () => {
  for (const n of [2, 6]) assert.throws(() => game(n), /3~5명/);
  assert.throws(() => hs.createState({ players: [...players(2), ...players(1)], config: { role: 'semi' }, now: 0 }), /중복/);
  const chipBonus = Object.freeze({ u0: 4, u1: 0, u2: 9, u3: 2, outsider: 100 });
  for (const n of [3, 4, 5]) for (const chips of [30, 12]) {
    const st = game(n, { chips, chipBonus, maxHands: 2 });
    for (const id of st.seats) {
      const start = chips + (chipBonus[id] || 0);
      assert.deepEqual([st.start[id], st.stack[id], st.bet[id]], [start, start - 1, 1]);
    }
    assert.deepEqual(Object.keys(st.stack).sort(), players(n).map((p) => p.id));
    assert.equal(JSON.stringify(st).includes('chipBonus'), false);
    const v = hs.publicView(st);
    assert.equal(v.semi, true);
    assert.equal(v.finalist, null);
    assert.ok(v.seats.every((s) => s.open.length === 0 && s.stack + s.bet === st.start[s.id]));
    assert.doesNotMatch(JSON.stringify(v), /chipBonus|outsider|"cards"/);
    assert.match(view.publicHtml(v, screen(null)), /준결승/);
    assert.match(view.phoneHtml(v, hs.playerView(st, 'u1'), screen('u1')), /준결승/);
    assert.match(view.announce(v).text, /준결승/);
  }
  for (const value of [-1, 0.5, '4', NaN, Number.MAX_SAFE_INTEGER]) {
    assert.throws(() => game(3, { chipBonus: { u1: value } }), /준결승/);
  }
});

test('힛스테이 준결승은 전환한 칩을 새 판마다 다시 더하지 않고, 전체 순위와 직행자를 같은 기준으로 발표', () => {
  for (const n of [3, 4, 5]) {
    const chipBonus = { u0: 1, u1: 20 };
    const st = game(n, { chipBonus, maxHands: 2 });
    const total = 30 * n + 21;
    const first = { ...st.start };
    // 모두 시간 초과하면 선부터 포기하므로 첫 판의 맨 마지막 자리가 승자다.
    while (st.phase !== 'show') tick(st);
    assert.equal(hs.publicView(st).finalist, null);
    assert.doesNotMatch(view.announce(hs.publicView(st)).text, /직행/);
    const winner = st.seats.at(-1);
    for (const id of st.seats) assert.equal(st.stack[id], first[id] - 1 + (id === winner ? n : 0));
    const paid = { ...st.stack };
    tick(st);
    assert.deepEqual(st.start, paid);
    const { result, last } = finish(JSON.parse(JSON.stringify(st)), total);
    assert.deepEqual(result.eliminated, []);
    assert.deepEqual(result.unranked, []);
    assert.deepEqual(result.rewards, []);
    assert.deepEqual(result.rankings.map((r) => r.rank), Array.from({ length: n }, (_, i) => i + 1));
    assert.deepEqual(result.rankings.flatMap((r) => r.ids).sort(), st.seats.slice().sort());
    assert.equal(last.finalist, 'u1');
    assert.deepEqual(result.rankings[0].ids, [last.finalist]);
    assert.match(view.announce(last).text, /참가자1 님이 결승에 직행/);
    assert.match(result.rankings[0].label, /^결승 직행/);
    assert.ok(result.rankings.slice(1).every((r) => r.label.startsWith('탈락 매치')));
    assert.match(result.note, /준결승.*나머지는 모두 탈락 매치/);
    assert.doesNotMatch(JSON.stringify(result), /연습판|감옥|탈락 ·/);
  }
});

test('힛스테이 준결승은 첫 판에 여러 명이 칩을 모두 잃어도 한 명만 직행하고 나머지 모두 탈락 매치', () => {
  for (const n of [3, 4, 5]) {
    const st = game(n, { chips: 1 });
    const { result, last } = finish(st, n);
    assert.deepEqual([st.hand, st.how], [1, 'last']);
    assert.deepEqual(st.final, [last.finalist, ...st.outs.slice().reverse()]);
    assert.equal(st.outs.length, n - 1);
    assert.deepEqual(result.eliminated, []);
    assert.equal(result.rankings.filter((r) => r.label.startsWith('결승 직행')).length, 1);
    assert.equal(result.rankings.filter((r) => r.label.startsWith('탈락 매치')).length, n - 1);
    const loser = st.outs[0];
    assert.match(view.phoneHtml(last, hs.playerView(st, loser), screen(loser)), /탈락 매치에 참여/);
    const final = hs.publicView(st);
    assert.match(view.publicHtml(final, screen(null)), /준결승 1위.*결승 직행/);
    assert.match(view.phoneHtml(final, hs.playerView(st, loser), screen(loser)), /탈락 매치에서 한 명만/);
  }
});

test('힛스테이 준결승도 판 수 한도에서 칩이 같으면 마지막 판 시작 칩과 좌석 순으로 직행자를 한 명 결정', () => {
  // 두 판 동안 마지막 자리가 한 번, 첫 자리가 한 번 이겨 최종 칩은 31개씩. 둘째 판 시작 칩 32개였던 마지막 자리가 직행.
  const st = game(3, { maxHands: 2 });
  const [a, b, c] = st.seats;
  const { last } = finish(st, 90);
  assert.deepEqual([st.how, st.stack[c], st.stack[a], last.finalist], ['cap', 31, 31, c]);
  assert.deepEqual(st.final, [c, a, b]);
  // 마지막 판의 시작 칩까지 같으면 자리 번호가 앞선 사람이 먼저다.
  const tied = game(3, { maxHands: 1, chipBonus: { [a]: 5, [b]: 5 } });
  assert.equal(finish(tied, 100).last.finalist, a);
  assert.deepEqual(tied.final, [a, b, c]);
});

test('힛스테이 준결승 규칙에는 전환·직행·판 수를 함께 표시하고, 기본판과 메인 매치는 칩·순위·탈락 규칙 유지', () => {
  const cfg = { role: 'semi', chips: 12, maxHands: 3 };
  for (const textOf of [rulesOf, detailOf]) {
    const text = textOf(hs.meta, 4, cfg).join(' ');
    assert.match(text, /준결승.*칩 12개.*갬빗 1개는 칩 1개.*3판.*결승에 직행.*탈락 매치/);
    assert.doesNotMatch(text, /80판|30개|연습판|감옥/);
  }
  assert.ok(rulesOf(hs.meta, 5, cfg).every((line) => line.length <= 80));
  for (const role of [undefined, 'main']) for (const n of [2, 3, 4, 5]) {
    const st = game(n, { role, chipBonus: { u0: 99 }, maxHands: 1 });
    assert.ok(Object.values(st.start).every((v) => v === 30));
    const v = hs.publicView(st);
    assert.doesNotMatch(view.publicHtml(v, screen(null)) + view.announce(v).text, /준결승/);
    assert.deepEqual(rulesOf(hs.meta, n, { role }), hs.meta.rules);
    assert.deepEqual(detailOf(hs.meta, n, { role }), hs.meta.detail);
    const { result } = finish(st, 30 * n);
    assert.deepEqual(result.eliminated, n === 5 ? [st.final[4]] : []);
    assert.match(result.note, n === 5 ? /5위 탈락/ : /연습판/);
  }
});
