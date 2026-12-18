// 탈락 기록(저녁 한 판의 기억) 시험. 가상 모임에서 공용 화면 1대와 폰 여러 대로 게임을 끝까지 돌려 본다.
// - 꺼져 있으면 지금까지와 똑같다(아무것도 남지 않는다).
// - 켜면 끝난 게임마다 참가자·순위·탈락이 방에 남고, 탈락한 사람은 명단에 표시되어 다음 게임의 참가자에서 빠진다.
// - 공용 화면에서 손으로 탈락시키거나 되살릴 수 있고, 공용 화면을 껐다 켜도 기록이 이어진다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { World, drive } from './helpers/world.js';
import { BOTS } from '../core/bots.js';

const NAMES = ['민수', '지은', '서준', '하윤', '도윤', '서연'];

async function open(seed, count = 6) {
  const w = new World({ seed });
  await w.openRoom();
  for (let i = 0; i < count; i++) await w.addPhone(NAMES[i]);
  await w.idle(3000);
  return w;
}

async function start(w, id, uids) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id }).ok, true);
  w.cmd('setup.none');
  for (const uid of uids) { const r = w.cmd('setup.toggle', { uid }); assert.equal(r.ok, true, r.error); }
  const r = await w.readyCommand('setup.rules');
  assert.equal(r.ok, true, r.error);
  assert.equal(w.cmd('rules.start').ok, true);
  assert.equal(w.s.phase, 'play');
}

/** 게임 하나를 가상 참가자들로 끝까지 돌리고 결과를 돌려준다(결과 화면에 머문다). */
async function play(w, id, uids, capMs = 6 * 3600e3) {
  await start(w, id, uids);
  const bot = BOTS[id];
  const began = w.sim.now;
  while (w.s.phase === 'play') {
    assert.ok(w.sim.now - began < capMs, `${id}: 가상 시간 안에 끝나지 않았습니다`);
    await w.sim.advance(150 + w.rng.int(600));
    for (const uid of uids) {
      const phone = w.phone(uid);
      const s = phone.session;
      if (!s.pub || !s.pub.game || s.pub.game.id !== id || s.pub.phase !== 'play' || w.rng.next() < 0.4) continue;
      const action = bot(s.pub.game.view, s.priv && s.priv.view, uid, w.rng, phone.conn.serverNow());
      if (action) s.sendGame(action);
    }
  }
  await w.idle(5000);
  assert.equal(w.s.phase, 'result');
  assert.deepEqual(w.log, [], '엔진 오류 기록');
  return w.s.result.res;
}

const close = async (w) => { assert.equal(w.cmd('result.close').ok, true); await w.idle(2000); };
const outIds = (w) => w.pub.roster.filter((r) => r.out).map((r) => r.id);

test('탈락 기록: 꺼져 있으면 아무것도 남지 않고, 탈락한 사람도 전처럼 다음 게임에 고를 수 있다', async () => {
  const w = await open(11);
  assert.equal(w.s.eve, null);
  assert.equal(w.pub.eve, null);
  const res = await play(w, 'black-white', ['U01', 'U02']);
  assert.equal(res.eliminated.length, 1);
  assert.equal(w.s.eve, null, '켜지 않았으면 기록하지 않는다');
  await close(w);
  assert.ok(w.pub.roster.every((r) => !('out' in r)), '명단에 탈락 표시가 없어야 한다');
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'square-count' }).ok, true);
  assert.equal(w.s.setup.picked.length, 6, '전원이 미리 골라진다');
  assert.equal(w.cmd('setup.toggle', { uid: res.eliminated[0] }).ok, true);
  assert.equal(w.cmd('setup.close').ok, true);
  for (const type of ['eve.end', 'eve.out', 'eve.in']) assert.equal(w.cmd(type, { uid: 'U01' }).ok, false, `${type}: 기록 중이 아니면 거절한다`);
  await w.idle(2000);
  assert.deepEqual(w.mismatches(), []);
});

test('탈락 기록: 켜면 끝난 게임의 참가자·순위·탈락이 남고, 탈락한 사람은 명단에 표시되어 다음 게임에서 빠진다', async () => {
  const w = await open(12);
  assert.equal((await w.readyCommand('eve.start')).ok, true);
  assert.equal(w.cmd('eve.start').ok, false, '두 번 켤 수 없다');
  await w.idle(1000);
  assert.deepEqual(w.pub.eve, { n: 0, out: {} });

  // 1번째 게임: 흑과 백(2명). 진 사람이 탈락으로 남는다
  const r1 = await play(w, 'black-white', ['U01', 'U02']);
  assert.equal(r1.eliminated.length, 1);
  const loser = r1.eliminated[0];
  assert.equal(w.s.eve.games, 1);
  const e1 = w.s.eve.log[0];
  assert.equal(e1.k, 'game'); assert.equal(e1.n, 1); assert.equal(e1.id, 'black-white'); assert.equal(e1.name, '흑과 백');
  assert.deepEqual(e1.players, ['U01', 'U02']);
  assert.deepEqual(e1.out, [loser]);
  assert.deepEqual(e1.ranks.map((r) => r.ids).flat().sort(), ['U01', 'U02'], '순위표에 참가자 전원이 있다');
  assert.deepEqual(w.pub.eve, { n: 1, out: { [loser]: { n: 1, g: '흑과 백' } } }, '폰에는 몇 번째 어느 게임에서 탈락했는지만 간다');
  assert.deepEqual(outIds(w), [loser]);
  assert.equal(w.cmd('eve.out', { uid: 'U03' }).ok, false, '결과 화면에서는 손으로 고칠 수 없다(대기실에서만)');
  await close(w);
  assert.deepEqual(w.mismatches(), [], '폰이 받은 화면 정보가 공용 화면과 같다');
  assert.deepEqual(w.phone(loser).session.pub.eve.out[loser], { n: 1, g: '흑과 백' });

  // 다음 게임: 생존자만 미리 골라지고, 탈락한 사람은 고를 수 없다
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'square-count' }).ok, true);
  assert.equal(w.s.setup.picked.length, 5);
  assert.ok(!w.s.setup.picked.includes(loser));
  const refused = w.cmd('setup.toggle', { uid: loser });
  assert.equal(refused.ok, false);
  assert.match(refused.error, /탈락한 참가자/);
  w.cmd('setup.none');
  assert.equal(w.cmd('setup.all').ok, true);
  assert.equal(w.s.setup.picked.length, 5, '"생존자 전원"은 탈락한 사람을 빼고 고른다');
  assert.equal(w.cmd('eve.end').ok, false, '게임을 고르는 중에는 기록을 끝낼 수 없다');
  assert.equal(w.cmd('setup.close').ok, true);

  // 2번째 게임: 네모 세기(생존자 5명). 탈락이 없어도 순위는 남는다(미통과는 순위 없음)
  const alive = w.engine.aliveIds();
  assert.equal(alive.length, 5);
  const r2 = await play(w, 'square-count', alive);
  assert.equal(r2.eliminated.length, 0);
  const e2 = w.s.eve.log[1];
  assert.equal(e2.n, 2); assert.deepEqual(e2.out, []);
  assert.equal(e2.ranks.filter((r) => r.r !== null).length, 3, '5명 중 3명 통과');
  assert.equal(e2.ranks.filter((r) => r.r === null).length, 2, '미통과 2명은 순위 없이 남는다');
  await close(w);

  // 중단한 게임은 남지 않는다
  await start(w, 'black-white', alive.slice(0, 2));
  assert.equal(w.cmd('game.abort').ok, true);
  assert.equal(w.s.eve.games, 2);
  assert.equal(w.s.eve.log.length, 2);
  await w.idle(2000);
  assert.deepEqual(w.mismatches(), []);
});

test('탈락 기록: 공용 화면에서 손으로 탈락시키고 되살릴 수 있고, 공용 화면을 껐다 켜도 이어지며, 끝내면 지워진다', async () => {
  const w = await open(13);
  assert.equal((await w.readyCommand('eve.start')).ok, true);
  const r1 = await play(w, 'black-white', ['U03', 'U04']);
  const loser = r1.eliminated[0];
  await close(w);

  // 손으로 한 명 더 탈락(순위표 아래 두 명을 떨어뜨리는 진행에서 쓰는 방식)
  assert.equal(w.cmd('eve.out', { uid: 'U05' }).ok, true);
  assert.equal(w.cmd('eve.out', { uid: 'U05' }).ok, false, '이미 탈락한 사람');
  assert.equal(w.cmd('eve.out', { uid: 'NOPE' }).ok, false, '명단에 없는 사람');
  assert.equal(w.cmd('eve.in', { uid: 'U01' }).ok, false, '탈락하지 않은 사람은 되살릴 수 없다');
  await w.idle(1000);
  assert.deepEqual(outIds(w).sort(), [loser, 'U05'].sort());
  assert.deepEqual(w.pub.eve.out.U05, { n: 1 }, '손으로 처리한 탈락에는 게임 이름이 없다');
  assert.deepEqual(w.s.eve.log.map((e) => e.k), ['game', 'out']);
  assert.deepEqual(w.engine.aliveIds().length, 4);

  // 공용 화면 새로고침: 기록이 그대로 이어진다
  const before = JSON.stringify(w.s.eve);
  await w.bootHost({ freshConn: true });
  await w.idle(3000);
  assert.equal(JSON.stringify(w.s.eve), before);
  assert.deepEqual(outIds(w).sort(), [loser, 'U05'].sort());

  // 되살리기
  assert.equal(w.cmd('eve.in', { uid: loser }).ok, true);
  await w.idle(1000);
  assert.deepEqual(outIds(w), ['U05']);
  assert.deepEqual(w.s.eve.log.map((e) => e.k), ['game', 'out', 'in']);
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'black-white' }).ok, true);
  assert.equal(w.cmd('setup.toggle', { uid: loser }).ok, true, '되살린 사람은 다시 고를 수 있다');
  assert.equal(w.cmd('setup.close').ok, true);

  // 이미 탈락한 뒤 나가면 재등록은 막되 원래 탈락 기록은 그대로다
  assert.equal(w.cmd('kick', { uid: 'U05' }).ok, true);
  await w.idle(1000);
  assert.ok(!w.pub.roster.some((r) => r.id === 'U05'));
  await assert.rejects(drive(w.sim, w.phone('U05').session.register('도윤')), /다시 참가할 수 없/);
  await w.idle(2000);
  assert.deepEqual(outIds(w), []);
  assert.equal(w.s.eve.out.U05.by, 'host');
  assert.equal(w.s.eve.log.filter((e) => e.uid === 'U05').length, 1);

  // 끝내기: 표시와 기록이 지워지고 전처럼 돌아간다
  assert.equal(w.cmd('eve.end').ok, true);
  await w.idle(1000);
  assert.equal(w.s.eve, null);
  assert.equal(w.pub.eve, null);
  assert.ok(w.pub.roster.every((r) => !('out' in r)));
  assert.deepEqual(w.mismatches(), []);
});

test('탈락 기록: 이 기능이 없던 판에서 저장한 방을 이어서 열어도 된다', async () => {
  const w = await open(14, 3);
  delete w.s.eve;                                        // 옛 판의 저장 기록에는 이 칸이 없다
  w.cmd('error.clear');
  await w.idle(1000);
  await w.bootHost({ freshConn: true });
  await w.idle(2000);
  assert.equal(w.s.eve, null);
  assert.equal(w.pub.eve, null);
  assert.equal((await w.readyCommand('eve.start')).ok, true);
  await w.idle(1000);
  assert.deepEqual(w.pub.eve, { n: 0, out: {} });
});
