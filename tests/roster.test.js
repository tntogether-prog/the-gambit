// 59-다 ①. 준비 입력과 서버 시계·복구 기록을 실제로 거친다. 자동 정지는 다음 단계다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World, drive } from './helpers/world.js';
import { P } from '../core/room.js';
import { SERVER_TS } from '../core/util.js';
import { lobbyOutIds } from '../core/roster.js';
import { resultOf } from '../core/room-result.js';

const ids = (n) => Array.from({ length: n }, (_, i) => 'U' + String(i + 1).padStart(2, '0'));
const must = (r) => assert.equal(r.ok, true, r.error);
const ready = (w, id, on = true) => w.phone(id).session.send('ready', { on });
const saved = (w) => resultOf(w.raw(P.hostSnap(w.code)));
async function room(count, prepared = count) {
  const w = new World({ seed: 1218, latency: [50, 50], hostLatency: [50, 50], skewMs: 0 });
  await w.openRoom();
  for (const id of ids(count)) await w.addPhone(id);
  await w.idle(1500);
  for (const id of ids(prepared)) ready(w, id);
  await w.idle(500);
  return w;
}
function pick(w, chosen = ids(2), id = 'black-white') {
  must(w.cmd('setup.open'));
  must(w.cmd('setup.game', { id }));
  must(w.cmd('setup.none'));
  for (const uid of chosen) must(w.cmd('setup.toggle', { uid }));
}
async function confirm(w, type = 'eve.start') {
  const r = w.cmd(type);
  must(r);
  assert.equal(r.pending, true);
  assert.equal(w.cmd(type).ok, false, '확인 중 중복 명령');
  await w.idle(1200);
  assert.equal(w.s.lockRequest, null);
}

for (const type of ['eve.start', 'setup.rules']) {
  test(type + ' · 직전 준비·취소는 포함하고, 누른 뒤 접수된 준비·취소는 제외한다', async () => {
    const w = await room(5, 3);
    if (type === 'setup.rules') pick(w);
    ready(w, 'U03', false);
    ready(w, 'U04');
    await w.idle(75);                      // 50ms 뒤 서버 도착, 100ms 뒤에야 공용 화면 수신
    assert.equal(w.inboxSize(), 2);
    assert.equal(w.s.roster.U03.ready, true);
    assert.equal(w.s.roster.U04.ready, false);
    const at = w.sim.now;
    const done = confirm(w, type);
    ready(w, 'U05');
    ready(w, 'U02', false);
    await done;
    assert.deepEqual(w.s.rosterLock, { at, members: ['U01', 'U02', 'U04'] });
    assert.deepEqual(w.engine.aliveIds(), ['U01', 'U02', 'U04']);
    assert.equal(w.s.roster.U02.ready, true);
    assert.equal(w.phone('U02').session.lastAck.ok, false);
    assert.equal(w.phone('U05').session.lastAck.ok, false);
    assert.equal(w.inboxSize(), 0);
    assert.deepEqual(w.mismatches(), []);
  });
}

test('구독에서 놓친 준비도 서버 재조회로 반영한다. 확정 중 공용 화면 재시작 뒤 같은 기준을 쓴다', async () => {
  const w = await room(3, 1);
  const receive = w.engine.onInbox.bind(w.engine);
  w.engine.onInbox = (key, e, fromRead) => { if (fromRead) receive(key, e, true); };
  ready(w, 'U02');
  await w.idle(200);
  assert.equal(w.s.roster.U02.ready, false);
  await confirm(w);
  assert.deepEqual(w.s.rosterLock.members, ids(2));
  const x = await room(3, 2);
  const at = x.sim.now;
  must(x.cmd('eve.start'));
  ready(x, 'U03');
  await x.idle(150);
  assert.equal(x.s.rosterLock, null);
  await x.bootHost({ freshConn: true });
  await x.idle(2500);
  assert.deepEqual(x.s.rosterLock, { at, members: ids(2) });
  assert.deepEqual(saved(x).names, ids(2));
  assert.equal(x.s.eve.at, at);
  assert.equal(x.inboxSize(), 0);
});

test('첫 두 명 경기에는 나머지 준비자도 남는다. 미준비·새 폰은 등록·관전·입력·개인 번호를 받지 않는다', async () => {
  const w = await room(17, 16);
  const waiting = await w.addPhone('입력중', { join: false });
  w.phone('U16').conn.setOffline(true);
  pick(w);
  await confirm(w, 'setup.rules');
  assert.deepEqual(w.s.setup.picked, ids(2));
  assert.equal(w.s.eve, null);
  assert.deepEqual(w.engine.activeIds(), ids(16));
  assert.match(w.phone('U17').session.blocked, /준비를 누르지 않아.*공용 화면/);
  assert.equal(w.phone('U17').session.send('rulesOk', { on: true }), null);
  await assert.rejects(drive(w.sim, waiting.session.register('늦은 등록')), /이미 시작/);
  const late = await w.addPhone('U01');
  assert.match(late.session.blocked, /이미 시작.*공용 화면/);
  assert.match((await w.bootPhone(w.phone('U17'))).blocked, /준비를 누르지 않아/);
  assert.equal(late.session.registered, false);
  assert.equal(w.raw(P.players(w.code))[late.uid], undefined);
  // 구판 폰 또는 화면을 거치지 않은 입력도 엔진에서 막는다.
  for (const uid of ['U17', late.uid]) {
    for (const type of ['ready', 'rulesOk', 'leave', 'tap', 'sense', 'g']) {
      assert.equal(w.engine.handle(uid, type, { on: true }, { now: w.sim.now }).ok, false);
    }
  }
  must(w.cmd('rules.back'));
  assert.equal(w.cmd('setup.toggle', { uid: 'U17' }).ok, false);
  must(w.cmd('setup.close'));
  must(w.cmd('check.open'));
  must(w.cmd('check.secret'));
  await w.idle(500);
  assert.ok(w.rawPrivate('U01').secret);
  assert.equal(w.rawPrivate('U17').secret, null);
  assert.equal(w.rawPrivate(late.uid), null);
  must(w.cmd('check.close'));
  await w.idle(500);
  await w.bootHost({ freshConn: true });
  await w.bootPhone(w.phone('U16'));
  await w.idle(2500);
  assert.equal(w.phone('U16').session.inRoster, true, '같은 폰의 단절은 탈주가 아니다');
  assert.deepEqual(saved(w).names, ids(16));
  pick(w, ['U01', 'U16']);
  must(w.cmd('setup.rules'));
  must(w.cmd('rules.start'));
  await w.idle(500);
  assert.equal(w.rawPrivate('U17').view, null);
  must(w.cmd('game.abort'));
  must(w.cmd('eve.start'));
  must(w.cmd('eve.end'));
  assert.deepEqual(w.engine.aliveIds(), ids(16));
});

test('2명 미만·선발 인원 미달·조회 실패는 확정하지 않고 대기실에서 다시 준비할 수 있다', async () => {
  const w = await room(4, 1);
  await confirm(w);
  assert.equal(w.s.rosterLock, null);
  assert.equal(w.s.eve, null);
  ready(w, 'U02');
  await w.idle(300);
  pick(w, ['U01', 'U03']);
  await confirm(w, 'setup.rules');
  assert.equal(w.s.phase, 'lobby');
  assert.equal(w.s.setup, null);
  assert.equal(w.s.rosterLock, null);
  assert.equal(w.s.rulesSeq, 0);
  const get = w.hostConn.get.bind(w.hostConn);
  w.hostConn.get = (p) => p === P.inbox(w.code) ? Promise.reject(new Error('offline')) : get(p);
  await confirm(w);
  assert.equal(w.s.rosterLock, null);
  w.hostConn.get = get;
  ready(w, 'U03');
  await w.idle(300);
  pick(w, ids(4), 'square-count');
  await confirm(w, 'setup.rules');
  assert.deepEqual(w.s.setup.picked, ids(3));
  assert.equal(w.s.rules.g, 1);
});

test('나가기·내보내기는 확정 전에는 취소, 그 뒤에는 한 번만 탈주로 남는다. 재등록·수동 부활·부활전 불가', async () => {
  const w = await room(6);
  must(w.cmd('kick', { uid: 'U01' }));
  await w.idle(300);
  await drive(w.sim, w.phone('U01').session.register('돌아옴'));
  await w.idle(300);
  assert.equal(w.s.roster.U01.ready, false);
  ready(w, 'U01');
  await w.idle(300);
  await confirm(w);
  must(w.cmd('eve.out', { uid: 'U03' }));
  w.phone('U01').session.send('leave', {});
  must(w.cmd('kick', { uid: 'U02' }));
  assert.equal(w.cmd('kick', { uid: 'U02' }).ok, false);
  await w.idle(600);
  assert.equal(w.s.eve.log.length, 3);
  for (const uid of ids(2)) {
    assert.equal(w.s.eve.out[uid].by, 'leave');
    assert.equal(w.cmd('eve.in', { uid }).ok, false);
    const ph = w.phone(uid);
    assert.match(ph.session.blocked, /다시 참가할 수 없/);
    await assert.rejects(drive(w.sim, ph.session.register('새이름')), /다시 참가할 수 없/);
    await drive(w.sim, ph.conn.set(P.players(w.code) + '/' + uid, { name: '새이름', joinedAt: SERVER_TS }));
    await w.idle(300);
    assert.notEqual(w.s.roster[uid].name, '새이름');
    assert.match((await w.bootPhone(ph)).blocked, /다시 참가할 수 없/);
  }
  assert.deepEqual(w.engine.eligibleIds({ kind: 'revive' }), ['U03']);
  must(w.cmd('eve.in', { uid: 'U03' }));                          // 일반 탈락은 되살릴 수 있다
  must(w.cmd('eve.end'));
  w.phone('U04').session.send('leave', {});                     // 기록이 꺼졌어도 탈주
  await w.idle(500);
  await w.bootHost({ freshConn: true });
  await w.idle(1800);
  must(w.cmd('eve.start'));
  assert.deepEqual(w.engine.activeIds(), ['U03', 'U05', 'U06']);
  assert.equal(w.s.roster.U04.departure.reason, 'leave');
  assert.equal(w.s.roster.U02.departure.reason, 'kick');
  assert.equal(w.cmd('eve.in', { uid: 'U04' }).ok, false);
});

test('마지막 상대가 나가면 우승. 우승 뒤 퇴장·재시작에도 폰과 관리자 결과는 바뀌지 않는다', async () => {
  const w = await room(4, 3);
  await confirm(w);
  pick(w);
  must(w.cmd('setup.rules'));
  must(w.cmd('rules.start', { config: { turnMs: 500, chooseMs: 500 } }));
  await w.idle(120000);
  assert.equal(w.s.phase, 'result');
  must(w.cmd('result.close'));
  assert.equal(w.engine.aliveIds().length, 2);
  must(w.cmd('kick', { uid: 'U03' }));
  await w.idle(500);
  const card = w.pub.eve.card;
  const [champ] = w.engine.aliveIds();
  assert.deepEqual(card.alive, [champ]);
  assert.deepEqual(lobbyOutIds(w.pub).sort(), Object.keys(card.out).sort());
  assert.deepEqual(saved(w).names, ids(3));
  assert.equal(card.names.U04, undefined);
  assert.deepEqual(saved(w).card, card);
  assert.deepEqual(w.phone(champ).session.pub.eve.card, card);
  must(w.cmd('kick', { uid: champ }));
  await w.idle(500);
  await w.bootHost({ freshConn: true });
  await w.idle(2500);
  assert.deepEqual(w.pub.eve.card, card);
  assert.deepEqual(saved(w).card, card);
});

test('게임 시작 직전에도 확정 밖의 선수를 거절한다', async () => {
  const w = await room(3, 2);
  pick(w);
  await confirm(w, 'setup.rules');
  w.s.setup.picked[1] = 'U03';
  assert.equal(w.cmd('rules.start').ok, false);
  assert.equal(w.s.game, null);
  assert.equal(w.s.phase, 'rules');
});

test('확정 조회가 멈추면 잠그지 않는다. 그 사이 들어온 사람과 다시 시도할 수 있다', async () => {
  const w = await room(2);
  const get = w.hostConn.get.bind(w.hostConn);
  w.hostConn.get = (p) => p === P.inbox(w.code) ? new Promise(() => {}) : get(p);
  must(w.cmd('eve.start'));
  const newcomer = await w.addPhone('셋째');
  await w.idle(9000);
  assert.equal(w.s.rosterLock, null);
  assert.equal(w.s.lockRequest, null);
  assert.equal(newcomer.session.inRoster, true);
  w.hostConn.get = get;
  ready(w, newcomer.uid);
  await w.idle(300);
  await confirm(w);
  assert.deepEqual(w.engine.aliveIds(), ids(3));
});

test('확정 직전 공용 연결이 끊기면 예전 조회를 버리고 복구 뒤 같은 기준으로 다시 확인한다', async () => {
  const w = await room(3, 2);
  const at = w.sim.now;
  must(w.cmd('eve.start'));
  await w.idle(350);
  w.hostConn.setOffline(true);
  ready(w, 'U03');
  await w.idle(1000);
  assert.equal(w.s.rosterLock, null);
  w.hostConn.setOffline(false);
  await w.idle(3000);
  assert.deepEqual(w.s.rosterLock, { at, members: ids(2) });
  assert.equal(w.inboxSize(), 0);
});

test('첫 판 전 탈주는 대기실·폰·관리자에 한 번만 남고 부활 후보에는 들지 않는다', async () => {
  const w = await room(4, 3);
  await confirm(w);
  w.phone('U03').session.send('leave', {});
  await w.idle(600);
  assert.deepEqual(w.pub.roster.map((r) => r.id), ids(2));
  assert.deepEqual(lobbyOutIds(w.pub), ['U03']);
  assert.deepEqual(lobbyOutIds(w.phone('U01').session.pub), ['U03']);
  assert.deepEqual(saved(w).names, ids(3));
  assert.equal(saved(w).card, null);
  assert.deepEqual(w.engine.eligibleIds({ kind: 'revive' }), []);
  must(w.cmd('eve.out', { uid: 'U02' }));
  must(w.cmd('kick', { uid: 'U02' }));
  await w.idle(500);
  assert.equal(w.s.eve.out.U02.by, 'host');
  assert.deepEqual(lobbyOutIds(w.pub).sort(), ['U02', 'U03']);
  must(w.cmd('kick', { uid: 'U01' }));
  await w.idle(500);
  assert.equal(w.pub.roster.length, 0);
  assert.deepEqual(lobbyOutIds(w.pub).sort(), ids(3));
  assert.deepEqual(saved(w).names, ids(3));
  must(w.cmd('eve.end'));
  await w.idle(500);
  assert.deepEqual(lobbyOutIds(w.pub), []);
  assert.deepEqual(saved(w).names, []);
});

test('첫 명단 확인 뒤 과반 준비로 자동 시작하면 안내 화면이 사라져도 안내 번호가 남는다', async () => {
  const w = await room(10);
  pick(w, ids(10), 'square-count');
  const before = w.s.rulesSeq;
  await confirm(w, 'setup.rules');
  assert.equal(w.s.phase, 'rules');
  must(w.cmd('rules.read', { n: w.s.rules.n }));
  for (const uid of ids(10).slice(1)) w.phone(uid).session.send('rulesOk', { on: true, g: w.s.rules.g });
  await w.idle(600);
  assert.ok(w.s.rulesSeq > before);
  assert.equal(w.s.phase, 'play');
});
