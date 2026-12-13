// 지난 방의 결과 읽기(core/room-result.js, 질문 47-아) 시험.
// 관리자 화면의 "결과 보기"는 엔진을 띄우지 않고 방의 복구 기록(host/snap)만 읽어 스코어카드를 만든다.
// - 그렇게 만든 재료가 공용 화면 엔진이 만든 것(cardOf(s.eve, s.roster, aliveIds()))과 같은지
// - 탈락 기록이 없는 방은 스코어카드 없이 참가자 이름만, 기록이 없거나 깨진 방은 null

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
  assert.equal(w.cmd('setup.rules').ok, true);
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
  assert.equal(w.cmd('eve.start').ok, true);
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
