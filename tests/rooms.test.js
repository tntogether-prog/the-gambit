// 관리자 화면의 방 목록과 오래된 방 정리(질문 47) 시험.
// - 방마다 "공용 화면이 마지막으로 켜져 있던 때"를 바르게 고르는지(새 방은 host/beat, 예전 방은 host/lock이나 만든 때)
// - 켜져 있는지: 방마다 적는 "아직 쓰는 중"으로 본다. 같은 접속자가 연 다른 방이나 닫힌 다른 창이 서로 지우지 않는다(ChatGPT 검수 B2)
// - 저절로 지울 방을 고를 때, 시간이 지난 방만 고르고 지금 공용 화면이 켜져 있는 방은 시간과 상관없이 남기는지
// - 고른 뒤 지우기 전에 다시 쓰인 방은 지우지 않는지(트랜잭션으로 다시 판단. 검수 B1)
// - 끝난 허락 기록을 지우기 전에 같은 기기가 새로 허락받으면 그 기록은 남는지, 끝나기 직전에 차지한 코드는 바로 지우지 않는지(검수 B4)
// - 코드를 차지하고 허락을 쓰기 전에 끊긴 기기가 몇 분 뒤 다시 와도, 그사이 관리자 화면의 정리가 돌았어도 같은 코드로 마저 받는지(재검수 B4-2)
// - 방은 공용 화면이 꺼진 뒤 7일 남는지(12월 13일 YS)
// - 손으로 지우기: 확인 줄을 띄운 뒤 다른 기기가 방을 열면 "지우기"를 눌러도 지우지 않는지(재검수 B2-3)
// - 방 이어받기: 코드를 차지한 기기만, 그 방의 세대가 맞을 때만, 한 번만 되는지(검수 R1). 규칙 사례는 tests/rules.test.js
// - 메모리 서버(규칙은 core/policy.js)에서 관리자만 방 목록을 읽고 방을 통째로 지울 수 있는지
// 규칙 파일(rules/database.rules.json)과의 일치는 tests/rules.test.js가 본다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { roomInfo, hostState, roomLive, roomStale, staleRooms, sweepRooms, dropEndedGrant, dropOldCode, claimHost, pack, P, L, roomMark, sameMark, dropRoomIfSame, takeRoom } from '../core/room.js';
import { CONFIG } from '../config.js';
import { MemoryHub } from '../core/hub-memory.js';
import { MemoryConn } from '../core/transport-memory.js';
import { Sim } from '../core/sim.js';
import { drive } from './helpers/world.js';

const H = 3600e3;
const MIN = 60e3;
const NOW = 1_800_000_000_000;
const KEEP = 24 * H;
const LIVE = 12 * MIN;

test('방 정보: 새 방은 공용 화면이 적은 "아직 쓰는 중" 표시에서 시각·단계·게임 이름을 읽는다', () => {
  const room = {
    meta: { hostUid: 'H1', createdAt: NOW - 5 * H },
    host: { lock: { sid: 's', at: NOW - 5 * H }, beat: { at: NOW - 3 * MIN, phase: 'play', game: '네모 세기' }, snap: { v: 3, j: '{}' } },
    players: { a: { name: '가' }, b: { name: '나' }, c: { name: '다' } },
    public: pack({ phase: 'play', eve: { n: 2, out: {} } }, 3),
  };
  const i = roomInfo('ABCDE', room);
  assert.equal(i.beatAt, NOW - 3 * MIN);
  assert.equal(i.last, NOW - 3 * MIN);
  assert.equal(i.phase, 'play');
  assert.equal(i.game, '네모 세기');
  assert.equal(i.players, 3);
  assert.equal(i.games, 2, '탈락 기록에 남은 게임 수');
  assert.equal(hostState('ABCDE', 'H1', { H1: { on: true, room: 'ABCDE', label: '크롬 · 윈도우' } }).label, '크롬 · 윈도우');
});

test('방 정보: 표시가 없는 예전 방은 공용 화면이 마지막으로 연 때, 그것도 없으면 만든 때를 쓴다', () => {
  const a = roomInfo('OLD01', { meta: { hostUid: 'H9', createdAt: NOW - 50 * H }, host: { lock: { at: NOW - 30 * H } }, public: pack({ phase: 'lobby' }, 1) });
  assert.equal(a.last, NOW - 30 * H);
  assert.equal(a.beatAt, null);
  assert.equal(a.phase, 'lobby', '예전 방은 공개 상태에서 단계를 읽는다');
  const b = roomInfo('OLD02', { meta: { hostUid: 'H9', createdAt: NOW - 50 * H } });
  assert.equal(b.last, NOW - 50 * H);
  assert.equal(b.phase, null);
  assert.equal(roomInfo('BROKE', { presence: { u: { k: { at: 1 } } } }).last, null, '언제 켜져 있었는지 알 수 없는 방');
});

test('켜짐(검수 B2): 방마다 적는 표시로 본다. 같은 접속자의 다른 창이 다른 방을 열거나 닫혀도 이 방은 켜져 있다', () => {
  // 한 브라우저(접속자 H1)가 창 A에서 방 AAAAA를, 창 B에서 방 BBBBB를 열었다. 허락 기록에는 마지막에 연 BBBBB만 적혀 있고,
  // 창 B를 닫아 "켜짐"도 지워졌다. 창 A는 여전히 AAAAA에 5분마다 표시를 적고 있다.
  const hosts = { H1: { until: NOW + H, room: 'BBBBB' } };
  const a = roomInfo('AAAAA', { meta: { hostUid: 'H1', createdAt: NOW - H }, host: { beat: { at: NOW - 4 * MIN, phase: 'play', game: '흑과 백' } } });
  const b = roomInfo('BBBBB', { meta: { hostUid: 'H1', createdAt: NOW - H }, host: { beat: { at: NOW - 20 * MIN, phase: 'lobby', game: '' } } });
  assert.equal(hostState('AAAAA', 'H1', hosts).on, false, '허락 기록만 보면 꺼진 것으로 보인다(고치기 전의 판단)');
  assert.equal(roomLive(a, hosts, NOW, LIVE), true, '표시가 새것이면 켜져 있다');
  assert.equal(roomLive(b, hosts, NOW, LIVE), false, '닫힌 창의 방은 표시가 끊긴 지 12분이 지나면 꺼진 것');
  // 허락 기록에 켜짐과 이 방이 적혀 있으면(표시가 없는 예전 방이나 방금 연 방) 켜진 것으로 본다
  assert.equal(roomLive(roomInfo('CCCCC', { meta: { hostUid: 'H2', createdAt: NOW - 30 * H } }), { H2: { on: true, room: 'CCCCC' } }, NOW, LIVE), true);
});

test('오래된 방 고르기: 시간이 지난 꺼진 방만 고르고, 켜져 있는 방은 며칠이 지나도 남긴다', () => {
  const hosts = { HL: { on: true, room: 'LIVE1' } };
  const infos = [
    { code: 'LIVE1', hostUid: 'HL', beatAt: null, last: NOW - 72 * H },   // 허락 기록에 켜져 있다고 적혀 있다
    { code: 'OLD01', hostUid: 'X', beatAt: NOW - 25 * H, last: NOW - 25 * H },
    { code: 'EDGE1', hostUid: 'X', beatAt: null, last: NOW - 24 * H },    // 딱 24시간: 지운다
    { code: 'FRESH', hostUid: 'X', beatAt: NOW - 23 * H, last: NOW - 23 * H },
    { code: 'BROKE', hostUid: null, beatAt: null, last: null },
  ];
  assert.deepEqual(staleRooms(infos, hosts, NOW, KEEP, LIVE), ['OLD01', 'EDGE1', 'BROKE']);
  assert.deepEqual(staleRooms(infos, hosts, NOW, 0, LIVE), [], '0이면 저절로 지우지 않는다');
});

/** 메모리 서버 하나에 관리자와 공용 화면 접속자를 붙인다(잠금 규칙 그대로). */
async function world() {
  const sim = new Sim();
  sim.now = NOW;
  const hub = new MemoryHub({ now: () => sim.now });
  hub.seed('admins', { ADMIN: true });
  hub.seed('hostCodes', { CODE01: { exp: NOW - 2 * H, used: { by: 'H1', at: NOW - 2 * H - MIN } } });
  hub.seed('hosts', { H1: { code: 'CODE01', until: NOW + 20 * H } });
  const admin = new MemoryConn({ hub, sim, uid: 'ADMIN', latency: () => 30 });
  const host = new MemoryConn({ hub, sim, uid: 'H1', latency: () => 30 });
  await drive(sim, admin.signIn());
  await drive(sim, host.signIn());
  return { sim, hub, admin, host, run: (p) => drive(sim, p) };
}
const oldRoom = (hostUid) => ({ meta: { hostUid, createdAt: NOW - 40 * H }, host: { lock: { sid: 's', at: NOW - 30 * H }, beat: { at: NOW - 30 * H, phase: 'result', game: '네모 세기' } } });

test('오래된 방 지우기(검수 B1): 목록을 읽은 뒤 공용 화면이 그 방을 다시 열면 지우지 않는다', async () => {
  const w = await world();
  w.hub.seed('rooms', { REVIV: oldRoom('H1'), GONE1: oldRoom('X9') });
  const now = () => w.admin.serverNow();
  const infos = Object.entries(await w.run(w.admin.get(P.rooms))).map(([c, r]) => roomInfo(c, r));
  const picked = staleRooms(infos, {}, now(), KEEP, LIVE);
  assert.deepEqual(picked.sort(), ['GONE1', 'REVIV'], '읽은 순간에는 둘 다 오래된 방이다');
  // 고른 뒤 지우기 전에, 공용 화면이 REVIV를 다시 열어 표시를 새로 적는다
  await w.run(w.host.set(P.hostBeat('REVIV'), { at: { '.sv': 'timestamp' }, phase: 'lobby', game: '' }));
  const gone = await w.run(sweepRooms(w.admin, picked, (info) => roomStale(info, {}, now(), KEEP, LIVE)));
  assert.deepEqual(gone, ['GONE1'], '다시 쓰인 방은 남고 나머지만 지운다');
  assert.ok(w.hub.root.rooms.REVIV, '되살아난 방이 그대로 있다');
  assert.equal(w.hub.root.rooms.GONE1, undefined);
});

test('오래된 방 지우기(검수 B1): 트랜잭션 안에서 읽은 뒤 쓰기 전에 끼어든 쓰기도 놓치지 않는다', async () => {
  const w = await world();
  w.hub.seed('rooms', { RACE1: oldRoom('H1') });
  const now = () => w.admin.serverNow();
  let calls = 0;
  const gone = await w.run(sweepRooms(w.admin, ['RACE1'], (info) => {
    calls++;
    // 처음 판단하는 바로 그 순간, 서버에는 공용 화면의 새 표시가 먼저 들어간다(읽기와 쓰기 사이의 경쟁을 일부러 만든다)
    if (calls === 1) w.hub.applyWrite('H1', [[P.hostBeat('RACE1'), { at: { '.sv': 'timestamp' }, phase: 'lobby', game: '' }]]);
    return roomStale(info, {}, now(), KEEP, LIVE);
  }));
  assert.equal(calls, 2, '서버가 "값이 바뀌었다"로 거절해 새 값으로 한 번 더 판단했다');
  assert.deepEqual(gone, []);
  assert.ok(w.hub.root.rooms.RACE1, '지워지지 않았다');
});

test('오래된 방 지우기: 이미 없는 방은 지웠다고 세지 않고, 하나가 거절돼도 나머지는 지운다', async () => {
  const w = await world();
  w.hub.seed('rooms', { OLD01: oldRoom('X1'), OLD02: oldRoom('X2') });
  const gone = await w.run(sweepRooms(w.admin, ['OLD01', 'NONE0', 'OLD02'], () => true));
  assert.deepEqual(gone.sort(), ['OLD01', 'OLD02']);
  w.hub.seed('rooms', { OLD03: oldRoom('X3') });
  const fromHost = await w.run(sweepRooms(w.host, ['OLD03'], () => true));   // 관리자가 아니면 읽기부터 거절된다
  assert.deepEqual(fromHost, []);
  assert.ok(w.hub.root.rooms.OLD03);
});

test('허락 기록 정리(검수 B4): 끝난 기록을 지우기 전에 같은 기기가 새로 허락받으면 새 기록은 남는다', async () => {
  const w = await world();
  w.hub.seed('hosts/H2', { code: 'OLDCD2', until: NOW - MIN });                       // 1분 전에 끝난 허락
  w.hub.seed('hostCodes/NEWCD2', { exp: NOW + 10 * MIN, used: { by: 'H2', at: NOW - 1000 } });
  // 관리자 화면은 받아 둔 목록에서 H2를 "끝남"으로 골랐다. 지우기 전에 H2가 새 코드로 다시 허락받는다
  w.hub.applyWrite('H2', [['hosts/H2', { code: 'NEWCD2', until: NOW + 23 * H, at: { '.sv': 'timestamp' } }]]);
  const r = await w.run(dropEndedGrant(w.admin, 'H2', () => w.admin.serverNow()));
  assert.equal(r.committed, false);
  assert.equal(w.hub.root.hosts.H2.code, 'NEWCD2', '새 허락이 남았다');
  // 정말 끝난 기록은 지운다
  w.hub.seed('hosts/H3', { code: 'X', until: NOW - MIN });
  assert.equal((await w.run(dropEndedGrant(w.admin, 'H3', () => w.admin.serverNow()))).committed, true);
  assert.equal(w.hub.root.hosts.H3, undefined);
});

test('코드 정리(검수 B4): 끝난 지 2분이 지나지 않은 코드와 살아 있는 허락이 쓰는 코드는 지우지 않는다', async () => {
  const w = await world();
  const grace = 2 * MIN;
  w.hub.seed('hostCodes/JUST00', { exp: NOW - 30e3, used: { by: 'H4', at: NOW - 31e3 } });   // 끝나기 직전에 차지됐고 허락 기록은 아직 안 왔다
  w.hub.seed('hostCodes/STALE0', { exp: NOW - 10 * MIN });
  const now = () => w.admin.serverNow();
  const noUse = () => false;
  assert.equal((await w.run(dropOldCode(w.admin, 'JUST00', now, noUse, grace))).committed, false, '2분을 기다려 준다');
  assert.equal((await w.run(dropOldCode(w.admin, 'CODE01', now, (c) => c === 'CODE01', grace))).committed, false, '살아 있는 허락이 쓰는 코드');
  assert.equal((await w.run(dropOldCode(w.admin, 'STALE0', now, noUse, grace))).committed, true);
  assert.ok(w.hub.root.hostCodes.JUST00);
  assert.ok(w.hub.root.hostCodes.CODE01);
  assert.equal(w.hub.root.hostCodes.STALE0, undefined);
});

test('코드 정리(재검수 B4-2): 차지만 하고 끊긴 기기가 끝난 지 2분이 넘어 다시 와도, 정리가 먼저 돌았어도 같은 코드로 마저 받는다', async () => {
  const w = await world();
  const grace = CONFIG.lock.codeGraceMs;
  assert.ok(grace >= 30 * MIN, '끊겼다 다시 올 시간을 넉넉히(30분) 둔다');
  // H5가 끝나기 10초 전에 코드를 차지했고(used), 허락 기록을 쓰기 전에 끊겼다
  w.hub.seed('hostCodes/LATE01', { exp: NOW + 10e3, by: 'ADMIN', at: NOW - 10 * MIN });
  const h5 = new MemoryConn({ hub: w.hub, sim: w.sim, uid: 'H5', latency: () => 30 });
  await w.run(h5.signIn());
  await w.run(h5.set(`${L.code('LATE01')}/used`, { by: 'H5', at: { '.sv': 'timestamp' } }));
  // 끝나고 121초 뒤 관리자 화면의 정리가 먼저 돈다(재검수에서 실패한 바로 그 순서)
  w.sim.now = NOW + 10e3 + 121e3;
  const r = await w.run(dropOldCode(w.admin, 'LATE01', () => w.admin.serverNow(), () => false, grace));
  assert.equal(r.committed, false, '30분이 지나기 전에는 지우지 않는다');
  // 다시 온 H5가 같은 코드로 허락을 마저 받는다(차지는 이미 했으므로 허락 기록만 쓴다)
  const got = await w.run(claimHost(h5, 'LATE01', { grantMs: CONFIG.lock.grantMs, label: '시험' }));
  assert.ok(got && got.until === NOW + 10e3 + CONFIG.lock.grantMs, '허락을 받았다');
  // 30분이 지나면 지운다. 허락을 받았으면 살아 있는 허락이 쓰는 코드라 남는다
  w.sim.now = NOW + 10e3 + grace + 1000;
  assert.equal((await w.run(dropOldCode(w.admin, 'LATE01', () => w.admin.serverNow(), (c) => c === 'LATE01', grace))).committed, false);
  assert.equal((await w.run(dropOldCode(w.admin, 'LATE01', () => w.admin.serverNow(), () => false, grace))).committed, true);
});

test('남길 시간: 공용 화면이 꺼진 뒤 7일(12월 13일 YS). 6일 된 방은 남고 8일 된 방은 지운다', () => {
  assert.equal(CONFIG.room.keepMs, 7 * 24 * H);
  const day = 24 * H;
  const infos = [
    { code: 'SIXDY', hostUid: 'X', beatAt: NOW - 6 * day, last: NOW - 6 * day },
    { code: 'EIGHT', hostUid: 'X', beatAt: NOW - 8 * day, last: NOW - 8 * day },
  ];
  assert.deepEqual(staleRooms(infos, {}, NOW, CONFIG.room.keepMs, CONFIG.room.liveMs), ['EIGHT']);
});

test('손으로 지우기(재검수 B2-3): 꺼진 방의 확인 줄을 띄운 뒤 다른 창이 그 방을 열면, "지우기"를 눌러도 지우지 않고 지금 모습을 돌려준다', async () => {
  const w = await world();
  w.hub.seed('rooms', { COLD1: oldRoom('H1') });
  const now = () => w.admin.serverNow();
  const markOf = (room) => roomMark('COLD1', room, {}, now(), LIVE);
  // 확인 줄을 띄울 때 본 모습: 30시간 전에 꺼진 방(경고 없이 확인 줄이 뜬다)
  const seen = markOf(await w.run(w.admin.get(P.room('COLD1'))));
  assert.equal(seen.live, false);
  // 그사이 공용 화면 창이 그 방을 새로 연다(새 표식과 "아직 쓰는 중")
  await w.run(w.host.update({ [P.hostLock('COLD1')]: { sid: 'new-window', at: { '.sv': 'timestamp' } }, [P.hostBeat('COLD1')]: { at: { '.sv': 'timestamp' }, phase: 'lobby', game: '' } }));
  const r = await w.run(dropRoomIfSame(w.admin, 'COLD1', seen, markOf));
  assert.equal(r.done, false, '지우지 않는다');
  assert.ok(w.hub.root.rooms.COLD1, '방이 그대로 있다');
  assert.equal(r.mark.live, true, '지금은 켜져 있다');
  assert.equal(r.mark.sid, 'new-window');
  assert.ok(r.info.beatAt >= NOW, '목록의 그 줄을 지금 모습으로 고칠 재료(방금 적힌 표시 시각)');
  // 새 경고를 보고 한 번 더 누르면(그사이 또 바뀌지 않았으면) 지운다
  const again = await w.run(dropRoomIfSame(w.admin, 'COLD1', r.mark, markOf));
  assert.deepEqual(again, { done: true, gone: false });
  assert.equal(w.hub.root.rooms, undefined);
});

test('손으로 지우기(B2-3): 켜진 방이라는 경고를 보고 누르면 "아직 쓰는 중" 시각이 새로 적혀도 지운다. 이미 없는 방은 이미 없다고 알린다', async () => {
  const w = await world();
  const live = { meta: { hostUid: 'H1', createdAt: NOW - H }, host: { lock: { sid: 's1', at: NOW - H }, beat: { at: NOW - 2 * MIN, phase: 'play', game: '흑과 백' } } };
  w.hub.seed('rooms', { HOT01: live });
  const now = () => w.admin.serverNow();
  const markOf = (room) => roomMark('HOT01', room, {}, now(), LIVE);
  const seen = markOf(await w.run(w.admin.get(P.room('HOT01'))));
  assert.equal(seen.live, true, '경고를 보았다');
  w.sim.now = NOW + 5 * MIN;
  await w.run(w.host.set(P.hostBeat('HOT01'), { at: { '.sv': 'timestamp' }, phase: 'play', game: '흑과 백' }));   // 5분마다 적는 표시
  assert.ok(sameMark(seen, markOf(w.hub.root.rooms.HOT01)), '표시 시각만 바뀐 것은 같은 방으로 본다');
  assert.deepEqual(await w.run(dropRoomIfSame(w.admin, 'HOT01', seen, markOf)), { done: true, gone: false });
  assert.deepEqual(await w.run(dropRoomIfSame(w.admin, 'HOT01', seen, markOf)), { done: true, gone: true }, '이미 없다');
});

test('손으로 지우기(재검수 B2-5): 비교할 기준이 없으면(확인 줄을 띄울 때 서버를 못 읽었거나 방이 없었음) 그사이 생긴 방을 지우지 않고 지금 모습을 돌려준다', async () => {
  const w = await world();
  const now = () => w.admin.serverNow();
  const markOf = (room) => roomMark('REUSE', room, {}, now(), LIVE);
  // 확인 줄을 띄울 때는 서버에 그 방이 없었다(기준 없음). 누르기 전에 다른 기기가 같은 코드로 새 방을 만든다
  w.hub.seed('rooms', { REUSE: { meta: { hostUid: 'H2', createdAt: NOW }, host: { lock: { sid: 'fresh', at: NOW } } } });
  const r = await w.run(dropRoomIfSame(w.admin, 'REUSE', null, markOf));
  assert.equal(r.done, false, '본 적 없는 방은 지우지 않는다');
  assert.ok(w.hub.root.rooms.REUSE, '새 방이 그대로 있다');
  assert.equal(r.mark.hostUid, 'H2', '지금 모습을 돌려준다(관리자 화면이 이걸로 확인 줄을 다시 띄운다)');
  assert.equal(r.info.createdAt, NOW);
  // 돌려받은 모습을 보고 한 번 더 누르면 그 모습과 비교해 지운다
  assert.deepEqual(await w.run(dropRoomIfSame(w.admin, 'REUSE', r.mark, markOf)), { done: true, gone: false });
  // 기준이 없어도 방이 이미 없으면 그대로 끝낸다
  assert.deepEqual(await w.run(dropRoomIfSame(w.admin, 'REUSE', null, markOf)), { done: true, gone: true });
});

test('손으로 지우기(재검수 B2-6): 확인 줄을 띄운 뒤 같은 방에 사람이 들어오거나 게임이 끝나면 지우지 않고 지금 수로 다시 묻는다', async () => {
  const w = await world();
  const doc = (pub) => ({ v: 1, j: JSON.stringify(pub) });
  w.hub.seed('rooms', { GROW1: { ...oldRoom('H1'), players: { a: { name: '가' } }, public: doc({ phase: 'lobby', eve: { n: 1, out: {} } }) } });
  const now = () => w.admin.serverNow();
  const markOf = (room) => roomMark('GROW1', room, {}, now(), LIVE);
  const seen = markOf(await w.run(w.admin.get(P.room('GROW1'))));
  assert.equal(seen.players, 1);
  assert.equal(seen.games, 1);
  // 같은 주인·같은 세대·같은 창 표식인 채로 사람이 늘고 게임이 하나 더 끝났다
  w.hub.seed('rooms/GROW1/players/b', { name: '나' });
  w.hub.seed('rooms/GROW1/public', doc({ phase: 'lobby', eve: { n: 2, out: {} } }));
  const r = await w.run(dropRoomIfSame(w.admin, 'GROW1', seen, markOf));
  assert.equal(r.done, false, '확인 줄이 알린 것보다 많이 사라지므로 지우지 않는다');
  assert.equal(r.info.players, 2);
  assert.equal(r.info.games, 2);
  assert.deepEqual(await w.run(dropRoomIfSame(w.admin, 'GROW1', r.mark, markOf)), { done: true, gone: false }, '지금 수를 보고 다시 누르면 지운다');
});

test('손으로 지우기(B2-3): 비교하는 바로 그 순간 끼어든 쓰기도 놓치지 않는다(트랜잭션)', async () => {
  const w = await world();
  w.hub.seed('rooms', { RACE2: oldRoom('H1') });
  const now = () => w.admin.serverNow();
  const seen = roomMark('RACE2', w.hub.root.rooms.RACE2, {}, now(), LIVE);
  let calls = 0;
  const r = await w.run(dropRoomIfSame(w.admin, 'RACE2', seen, (room) => {
    calls++;
    if (calls === 1) w.hub.applyWrite('H1', [[P.hostLock('RACE2'), { sid: 'other', at: { '.sv': 'timestamp' } }]]);
    return roomMark('RACE2', room, {}, now(), LIVE);
  }));
  assert.equal(calls, 2, '서버가 "값이 바뀌었다"로 거절해 새 값으로 다시 비교했다');
  assert.equal(r.done, false);
  assert.ok(w.hub.root.rooms.RACE2);
});

/** 방 이어받기 시험용: 관리자가 room·roomAt을 적어 만든 코드를 기기 uid가 차지하고 사용 기간을 받는다 */
async function grantFor(w, uid, code, room, roomAt) {
  w.hub.seed(`hostCodes/${code}`, { exp: w.sim.now + 10 * MIN, by: 'ADMIN', at: w.sim.now, room, roomAt });
  const c = new MemoryConn({ hub: w.hub, sim: w.sim, uid, latency: () => 30 });
  await w.run(c.signIn());
  assert.ok(await w.run(claimHost(c, code, { grantMs: CONFIG.lock.grantMs, label: '시험' })), `${uid}가 사용 기간을 받았다`);
  return c;
}
const denied = (e) => e && e.code === 'PERMISSION_DENIED';

test('방 이어받기(검수 R1): 코드를 차지한 기기가 한 번 이어받고, 다른 기기가 다시 이어받은 뒤에는 같은 코드로 되가져갈 수 없다', async () => {
  const w = await world();
  w.hub.seed('rooms', { ROOMG: { ...oldRoom('H1'), public: pack({ phase: 'lobby' }, 7) } });
  const createdAt = w.hub.root.rooms.ROOMG.meta.createdAt;
  const u2 = await grantFor(w, 'U2', 'TAKEA0', 'ROOMG', createdAt);
  assert.equal(await w.run(takeRoom(u2, 'ROOMG')), 'took');
  assert.equal(w.hub.root.rooms.ROOMG.meta.hostUid, 'U2');
  const took = w.hub.root.hostCodes.TAKEA0.took;
  assert.ok(typeof took === 'number' && took > NOW && took <= w.sim.now, '이어받은 때(서버 시각)를 코드에 적었다(한 번 쓴 표시)');
  assert.deepEqual(w.hub.root.rooms.ROOMG.public, pack({ phase: 'lobby' }, 7), '이어받는 쓰기는 게임 상태를 바꾸지 않는다');
  assert.equal(await w.run(takeRoom(u2, 'ROOMG')), 'mine', '이미 내 방이면 아무것도 쓰지 않는다(새로고침)');
  await assert.rejects(w.run(w.host.set(P.pub('ROOMG'), pack({ phase: 'play' }, 8))), denied, '원래 공용 화면은 더 쓸 수 없다');
  // 관리자가 같은 방을 U5로 다시 이어받게 한다
  w.sim.now += MIN;
  const u5 = await grantFor(w, 'U5', 'TAKEB0', 'ROOMG', createdAt);
  assert.equal(await w.run(takeRoom(u5, 'ROOMG')), 'took');
  // U2는 아직 사용 기간이 남았지만, 이미 쓴 코드라 되가져갈 수 없다
  await assert.rejects(w.run(takeRoom(u2, 'ROOMG')), denied);
  assert.equal(w.hub.root.rooms.ROOMG.meta.hostUid, 'U5');
  await assert.rejects(w.run(u2.set(`${L.code('TAKEA0')}/took`, null)), denied, '표시를 지워 다시 쓸 수도 없다');
});

test('방 이어받기(R1): 코드에 적힌 세대와 방의 만든 시각이 다르면 이어받지 않는다(지워진 뒤 같은 코드로 새로 생긴 방)', async () => {
  const w = await world();
  w.hub.seed('rooms', { ROOMH: oldRoom('H1') });
  const u3 = await grantFor(w, 'U3', 'TAKEC0', 'ROOMH', 123);
  await assert.rejects(w.run(takeRoom(u3, 'ROOMH')), denied);
  assert.equal(w.hub.root.rooms.ROOMH.meta.hostUid, 'H1');
  assert.equal(w.hub.root.hostCodes.TAKEC0.took, undefined, '두 곳을 한 번에 쓰므로 표시도 남지 않는다');
});

test('메모리 서버: 관리자만 방 목록을 읽고 방을 통째로 지운다', () => {
  const hub = new MemoryHub({ now: () => NOW });
  hub.seed('admins', { ADMIN: true });
  hub.seed('hosts', { H1: { code: 'C1', until: NOW + H } });
  hub.seed('rooms', { AAAAA: { meta: { hostUid: 'H1', createdAt: NOW - H } }, BBBBB: { meta: { hostUid: 'H2', createdAt: NOW - 30 * H } } });
  const admin = hub.connect('ADMIN');
  const host = hub.connect('H1');
  assert.deepEqual(Object.keys(hub.get(admin, 'rooms')).sort(), ['AAAAA', 'BBBBB']);
  assert.throws(() => hub.get(host, 'rooms'), /PERMISSION_DENIED|denied/i, '공용 화면은 방 목록을 못 읽는다');
  assert.throws(() => hub.write(host, [['rooms/BBBBB', null]]), /PERMISSION_DENIED|denied/i, '공용 화면은 남의 방을 지울 수 없다');
  assert.throws(() => hub.write(admin, [['rooms/AAAAA/meta/createdAt', 1]]), /PERMISSION_DENIED|denied/i, '관리자도 방 안을 고칠 수는 없다');
  assert.deepEqual(hub.cas(admin, 'rooms/BBBBB', 'null', null), { ok: false }, '비교 후 쓰기: 값이 다르면 쓰지 않는다');
  hub.write(admin, [['rooms/BBBBB', null], ['rooms/AAAAA', null]]);
  assert.equal(hub.root.rooms, undefined);
});
