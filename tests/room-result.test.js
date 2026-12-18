// 지난 방의 결과 읽기(core/room-result.js, 질문 47-아) 시험.
// 관리자 화면의 "결과 보기"는 엔진을 띄우지 않고 방의 복구 기록(host/snap)만 읽어 스코어카드를 만든다.
// - 그렇게 만든 재료가 공용 화면 엔진이 만든 것(cardOf(s.eve, s.roster, aliveIds()))과 같은지
// - 탈락 기록이 없는 방은 스코어카드 없이 참가자 이름만, 기록이 없거나 명단이 깨진 방은 null
// - 탈락 기록의 줄이 깨진 방은 예외 없이 broken: true와 명단(검수 R2)

import test from 'node:test';
import assert from 'node:assert/strict';
import { resultOf } from '../core/room-result.js';
import { cardOf, computeScorecard } from '../core/scorecard.js';
import { World } from './helpers/world.js';
import { BOTS } from '../core/bots.js';

/** 게임 하나를 연습 상대처럼 끝까지 둔다(tests/scorecard.test.js의 같은 이름 함수를 줄인 것). */
async function playGame(w, id, uids) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id }).ok, true);
  w.cmd('setup.none');
  for (const uid of uids) assert.equal(w.cmd('setup.toggle', { uid }).ok, true);
  assert.equal((await w.readyCommand('setup.rules')).ok, true);
  assert.equal(w.cmd('rules.start').ok, true);
  const began = w.sim.now;
  while (w.s.phase === 'play') {
    assert.ok(w.sim.now - began < 3 * 3600e3, `${id}: 가상 시간 안에 끝나지 않았습니다`);
    await w.sim.advance(150 + w.rng.int(600));
    for (const uid of uids) {
      const s = w.phone(uid).session;
      if (!s.pub || !s.pub.game || s.pub.game.id !== id || s.pub.phase !== 'play' || w.rng.next() < 0.4) continue;
      const action = BOTS[id](s.pub.game.view, s.priv && s.priv.view, uid, w.rng, w.phone(uid).conn.serverNow());
      if (action) s.sendGame(action);
    }
  }
  await w.idle(5000);
  return w.s.result.res;
}

test('결과 보기: 복구 기록만으로 만든 스코어카드 재료가 공용 화면 엔진이 만든 것과 같다', async () => {
  const w = new World({ seed: 47 });
  await w.openRoom();
  for (const nm of ['민수', '지은', '서준']) await w.addPhone(nm);
  await w.idle(3000);
  assert.equal((await w.readyCommand('eve.start')).ok, true);
  assert.equal(w.cmd('eve.out', { uid: 'U03' }).ok, true);
  await w.idle(1000);
  const res = await playGame(w, 'black-white', ['U01', 'U02']);
  assert.equal(w.cmd('result.close').ok, true);
  await w.idle(2000);
  const got = resultOf(w.raw(`rooms/${w.code}/host/snap`));
  assert.ok(got && got.card, '탈락 기록이 있는 방은 재료가 나온다');
  assert.deepEqual(got.card, cardOf(w.s.eve, w.s.roster, w.engine.aliveIds()), '엔진이 만든 재료와 같다');
  assert.deepEqual(got.names, ['민수', '지은', '서준'], '참가자 이름(자리 순서)');
  assert.equal(got.phase, 'lobby');
  const sc = computeScorecard(got.card);
  assert.equal(sc.champ, res.rankings.find((r) => r.rank === 1).ids[0], '우승자도 같다');
  assert.deepEqual(w.log, [], '엔진 오류 기록');
});

test('결과 보기: 탈락 기록이 없는 방은 이름만, 기록이 없거나 깨진 방은 null', async () => {
  const w = new World({ seed: 7 });
  await w.openRoom();
  for (const nm of ['가', '나']) await w.addPhone(nm);
  await w.idle(3000);
  const got = resultOf(w.raw(`rooms/${w.code}/host/snap`));
  assert.equal(got.card, null);
  assert.deepEqual(got.names, ['가', '나']);
  assert.equal(resultOf(null), null);
  assert.equal(resultOf({ v: 1, j: '{깨짐' }), null);
  assert.equal(resultOf({ v: 1, j: '{"phase":"lobby"}' }), null, '명단이 없는 기록');
});

test('결과 보기(검수 R2): 탈락 기록이 깨진 방은 예외 없이 "기록 불완전"과 명단을 돌려준다', () => {
  const roster = { a: { name: '가', seat: 0 }, b: { name: '나', seat: 1 } };
  const snap = (eve) => ({ v: 1, j: JSON.stringify({ phase: 'lobby', n: 3, roster, eve }) });
  const good = { k: 'game', n: 1, id: 'black-white', name: '흑과 백', at: 10, players: ['a', 'b'], ranks: [{ r: 1, ids: ['a'] }, { r: 2, ids: ['b'] }], out: ['b'], alive: 2 };
  const ok = resultOf(snap({ at: 1, games: 1, out: { b: { at: 10, n: 1, by: 'game' } }, log: [good] }));
  assert.equal(ok.broken, false);
  assert.ok(ok.card, '멀쩡한 기록은 재료가 나온다');
  assert.doesNotThrow(() => computeScorecard(ok.card));
  // ChatGPT가 만든 두 모양: log에 빈 줄이 있다 / 게임 줄에 순위표가 없다. 고치기 전에는 cardOf가 예외를 던졌다
  const cases = [
    ['log에 빈 줄', { at: 1, games: 1, out: {}, log: [null] }],
    ['순위표가 빠진 게임', { at: 1, games: 1, out: {}, log: [{ ...good, ranks: undefined }] }],
    ['참가자가 배열이 아님', { at: 1, games: 1, out: {}, log: [{ ...good, players: 'a,b' }] }],
    ['탈락이 배열이 아님', { at: 1, games: 1, out: {}, log: [{ ...good, out: null }] }],
    ['손으로 고친 줄에 사람이 없음', { at: 1, games: 1, out: {}, log: [good, { k: 'out', at: 20 }] }],
    ['모르는 줄', { at: 1, games: 1, out: {}, log: [good, { k: '???' }] }],
    ['탈락한 사람 기록이 값이 아님', { at: 1, games: 1, out: { b: 3 }, log: [good] }],
  ];
  for (const [title, eve] of cases) {
    let got;
    assert.doesNotThrow(() => { got = resultOf(snap(eve)); }, title);
    assert.equal(got.card, null, title);
    assert.equal(got.broken, true, title);
    assert.deepEqual(got.names, ['가', '나'], `${title}: 명단은 보인다`);
  }
  // 탈락 기록을 켜지 않았거나 끝난 게임이 없으면 깨진 것이 아니다
  const none = resultOf(snap({ at: 1, games: 0, out: {}, log: [] }));
  assert.equal(none.card, null);
  assert.equal(none.broken, false);
  assert.equal(resultOf(snap(undefined)).broken, false, '탈락 기록을 켜지 않은 방');

  // 재검수 G-1214-024738: 끝난 게임이 있다고 적혀 있는데 기록이 통째로 없거나 게임 줄 수가 모자라면 깨진 기록이다
  const missing = [
    ['게임 줄 목록(log)이 통째로 없음', { at: 1, games: 1, out: {} }],
    ['탈락한 사람 목록(out)이 통째로 없음', { at: 1, games: 1, log: [good] }],
    ['게임 수는 1인데 줄이 비었음', { at: 1, games: 1, out: {}, log: [] }],
    ['게임 수는 2인데 게임 줄이 하나', { at: 1, games: 2, out: {}, log: [good] }],
  ];
  for (const [title, eve] of missing) {
    const got = resultOf(snap(eve));
    assert.equal(got.card, null, title);
    assert.equal(got.broken, true, title);
    assert.deepEqual(got.names, ['가', '나'], `${title}: 명단은 보인다`);
  }
});

test('결과 보기: 순위가 없는 사람(네모 세기 미통과, 내지 않음·그만둠)이 있는 게임도 스코어카드가 나온다', () => {
  // 엔진은 결과의 unranked를 r: null로 남긴다(core/engine.js의 recordResult). 12.14-8은 이것을 깨진 기록으로 잘못 보았다
  const roster = { a: { name: '가', seat: 0 }, b: { name: '나', seat: 1 }, c: { name: '다', seat: 2 } };
  const square = { k: 'game', n: 1, id: 'square-count', name: '네모 세기', at: 10, players: ['a', 'b', 'c'],
    ranks: [{ r: 1, ids: ['a'] }, { r: 2, ids: ['b'] }, { r: null, ids: ['c'], l: '미통과 (정답 0회)' }], out: [], alive: 3 };
  const got = resultOf({ v: 1, j: JSON.stringify({ phase: 'lobby', n: 5, roster, eve: { at: 1, games: 1, out: {}, log: [square] } }) });
  assert.equal(got.broken, false);
  assert.ok(got.card);
  assert.doesNotThrow(() => computeScorecard(got.card));
});
