// 잠금 흐름. 관리자가 만든 일회용 코드로 기기 하나가 공용 화면 허락을 받고, 그 허락이 있는 동안만 방이 열려 있는지 확인한다.
// 규칙 한 줄 한 줄의 판정은 tests/rules.test.js가 보고, 여기서는 앱이 실제로 쓰는 함수(claimHost, readGrant, createRoom, PlayerSession)를 이어서 돌린다.
// 메모리 서버를 잠금 상태(autoGrant 없이)로 쓴다. 실제 Firebase에서의 동작은 올린 주소의 연결 점검 화면으로 확인한다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { Sim } from '../core/sim.js';
import { MemoryHub } from '../core/hub-memory.js';
import { MemoryConn } from '../core/transport-memory.js';
import { PlayerSession } from '../core/client.js';
import { createRoom, readGrant, claimHost, L, P, isDenied } from '../core/room.js';
import { GRANT_MS, CODE_MAX_MS } from '../core/policy.js';
import { CONFIG } from '../config.js';
import { SERVER_TS } from '../core/util.js';
import { drive } from './helpers/world.js';

const MIN = 60000;

function setup() {
  const sim = new Sim();
  sim.now = Date.UTC(2026, 11, 12, 3, 0, 0);
  const hub = new MemoryHub({ now: () => sim.now });
  hub.seed('admins/ADMIN', true);                       // 실제 서버에서는 Firebase 콘솔에서 적는다
  const conn = (uid) => new MemoryConn({ hub, sim, uid });
  const run = (p) => drive(sim, p);
  const denied = async (p) => { try { await run(p); } catch (err) { if (isDenied(err)) return true; throw err; } return false; };
  return { sim, hub, conn, run, denied };
}

async function makeCode(w, admin, code = 'ABC234', ms = CONFIG.lock.codeMs) {
  await w.run(admin.set(L.code(code), { exp: admin.serverNow() + ms, by: admin.uid, at: SERVER_TS }));
  return code;
}

test('설정값이 규칙의 상한과 맞는다', () => {
  assert.equal(CONFIG.lock.grantMs, GRANT_MS, '허락 기간이 규칙(86400000)과 같아야 한다');
  assert.ok(CONFIG.lock.codeMs <= CODE_MAX_MS - 2 * MIN, '코드 유효 시간은 규칙의 상한보다 넉넉히 짧아야 한다(관리자 기기의 시계가 조금 달라도 거절되지 않게)');
  assert.notEqual(CONFIG.lock.codeLen, CONFIG.room.codeLen, '일회용 코드와 방 코드는 글자 수로 구별한다');
});

test('허락받지 않은 기기는 방을 만들지 못하고, 코드를 넣으면 만든다', async () => {
  const w = setup();
  const admin = w.conn('ADMIN'); await w.run(admin.signIn());
  const laptop = w.conn('LAPTOP'); await w.run(laptop.signIn());

  assert.deepEqual(await w.run(readGrant(laptop)), { state: 'none' });
  await assert.rejects(w.run(createRoom(laptop, { tries: 3 })), /방 코드를 만들지 못했습니다/);
  assert.equal(w.hub.root.rooms, undefined, '방이 하나도 생기지 않아야 한다');

  assert.equal(await w.run(claimHost(laptop, 'ZZZZZZ', { grantMs: CONFIG.lock.grantMs })), null, '없는 코드');
  const code = await makeCode(w, admin);
  const exp = w.hub.root.hostCodes[code].exp;
  const got = await w.run(claimHost(laptop, code, { grantMs: CONFIG.lock.grantMs, label: '크롬 · 윈도우' }));
  assert.deepEqual(got, { until: exp + GRANT_MS });
  assert.deepEqual(await w.run(readGrant(laptop)), { state: 'ok', until: exp + GRANT_MS });
  assert.equal(w.hub.root.hosts.LAPTOP.label, '크롬 · 윈도우');

  const room = await w.run(createRoom(laptop));
  assert.equal(w.hub.root.rooms[room].meta.hostUid, 'LAPTOP');
  await w.run(laptop.set(`${L.host('LAPTOP')}/room`, room));            // 공용 화면이 관리자 목록에 보이려고 적는 표시
  await w.run(laptop.set(`${L.host('LAPTOP')}/on`, true));
  assert.equal(await w.denied(laptop.set(`${L.host('LAPTOP')}/until`, exp + 30 * GRANT_MS)), true, '스스로 기간을 늘릴 수 없다');
});

test('코드는 한 번만, 정해진 시간 안에만 쓸 수 있다', async () => {
  const w = setup();
  const admin = w.conn('ADMIN'); await w.run(admin.signIn());
  const first = w.conn('FIRST'); await w.run(first.signIn());
  const second = w.conn('SECOND'); await w.run(second.signIn());
  const late = w.conn('LATE'); await w.run(late.signIn());

  const code = await makeCode(w, admin);
  assert.ok(await w.run(claimHost(first, code, { grantMs: CONFIG.lock.grantMs })));
  assert.equal(await w.run(claimHost(second, code, { grantMs: CONFIG.lock.grantMs })), null, '이미 쓰인 코드');
  assert.deepEqual(await w.run(readGrant(second)), { state: 'none' });
  assert.ok(await w.run(claimHost(first, code, { grantMs: CONFIG.lock.grantMs })), '같은 기기가 다시 넣으면(새로고침) 그대로 이어진다');

  const old = await makeCode(w, admin, 'QRS567');
  await w.sim.advance(CONFIG.lock.codeMs + 1000);
  assert.equal(await w.run(claimHost(late, old, { grantMs: CONFIG.lock.grantMs })), null, '시간이 지난 코드');
  assert.equal(await w.denied(admin.set(L.code('LONG22'), { exp: admin.serverNow() + CODE_MAX_MS + 5 * MIN })), true, '관리자도 상한보다 긴 코드는 만들 수 없다');
});

test('허락이 끝나거나 관리자가 끊으면 방이 닫히고, 새 코드를 받으면 같은 방을 이어 연다', async () => {
  const w = setup();
  const admin = w.conn('ADMIN'); await w.run(admin.signIn());
  const laptop = w.conn('LAPTOP'); await w.run(laptop.signIn());
  const phone = w.conn('PHONE'); await w.run(phone.signIn());
  const sched = { after: (ms, fn) => w.sim.after(ms, fn), wall: () => w.sim.now, rnd: Math.random };

  const code = await makeCode(w, admin);
  await w.run(claimHost(laptop, code, { grantMs: CONFIG.lock.grantMs }));
  const room = await w.run(createRoom(laptop));
  const join = () => w.run(new PlayerSession({ conn: phone, code: room, sched }).open());
  assert.equal((await join()).exists, true);

  // 관리자가 끊는다: 허락 기록과 코드를 함께 지운다(코드가 남아 있으면 그 기기가 같은 코드로 다시 허락받을 수 있다).
  await w.run(admin.update({ [L.host('LAPTOP')]: null, [L.code(code)]: null }));
  assert.deepEqual(await w.run(readGrant(laptop)), { state: 'none' });
  assert.equal(await w.denied(laptop.set(P.pub(room), { v: 2, j: '{}' })), true, '끊긴 공용 화면은 방에 쓰지 못한다');
  assert.equal((await join()).exists, false, '참가자에게는 없는 방과 똑같이 보인다');
  assert.equal(await w.denied(phone.set(`${P.players(room)}/PHONE`, { name: '새참가', joinedAt: SERVER_TS })), true);
  assert.equal(await w.run(claimHost(laptop, code, { grantMs: CONFIG.lock.grantMs })), null, '끊긴 기기는 예전 코드로 돌아오지 못한다');

  // 새 코드를 받으면 같은 방을 이어서 쓴다.
  const next = await makeCode(w, admin, 'NEW234');
  assert.ok(await w.run(claimHost(laptop, next, { grantMs: CONFIG.lock.grantMs })));
  await w.run(laptop.set(P.pub(room), { v: 2, j: '{}' }));
  assert.equal((await join()).exists, true);

  // 하루가 지나면 저절로 끝난다.
  await w.sim.advance(GRANT_MS + CONFIG.lock.codeMs + 1000);
  assert.deepEqual(await w.run(readGrant(laptop)), { state: 'none' });
  assert.equal(await w.denied(laptop.set(P.pub(room), { v: 3, j: '{}' })), true);
  assert.equal((await join()).exists, false);
});

test('관리자가 아니면 코드를 만들거나 목록을 볼 수 없다', async () => {
  const w = setup();
  const admin = w.conn('ADMIN'); await w.run(admin.signIn());
  const guest = w.conn('GUEST'); await w.run(guest.signIn());
  const code = await makeCode(w, admin);
  assert.equal(await w.denied(guest.set(L.code('MINE22'), { exp: guest.serverNow() + MIN })), true);
  assert.equal(await w.denied(guest.get(L.codes)), true);
  assert.equal(await w.denied(guest.get(L.code(code))), true, '코드를 차지하기 전에는 그 코드의 기록도 못 읽는다');
  assert.equal(await w.denied(guest.get(L.hosts)), true);
  assert.equal(await w.denied(guest.set(L.admin('GUEST'), true)), true);
  assert.equal(await w.denied(guest.set(L.host('GUEST'), { code, until: guest.serverNow() + MIN })), true, '코드를 차지하지 않고 허락 기록만 쓸 수는 없다');
  assert.deepEqual(Object.keys(await w.run(admin.get(L.codes))), [code]);
});

test('서버에 옛 규칙이 게시되어 있으면(자기 허락 기록을 읽는 것이 거절되면) 잠금 없는 서버로 본다', async () => {
  const denied = Object.assign(new Error('PERMISSION_DENIED: Permission denied'), { code: 'PERMISSION_DENIED' });
  const oldServer = { uid: 'X', serverNow: () => Date.now(), get: async () => { throw denied; }, set: async () => { throw denied; } };
  assert.deepEqual(await readGrant(oldServer), { state: 'legacy' });
  assert.equal(await claimHost(oldServer, 'ABC234', { grantMs: CONFIG.lock.grantMs }), null, '옛 규칙에서는 코드를 넣어도 허락되지 않는다');
  await assert.rejects(readGrant({ uid: 'X', serverNow: () => Date.now(), get: async () => { throw new Error('network'); } }), /network/, '다른 오류는 그대로 올린다');
});
