// 관리자 화면의 방 목록과 오래된 방 정리(질문 47) 시험.
// - 방마다 "공용 화면이 마지막으로 켜져 있던 때"를 바르게 고르는지(새 방은 host/beat, 예전 방은 host/lock이나 만든 때)
// - 저절로 지울 방을 고를 때, 시간이 지난 방만 고르고 지금 공용 화면이 켜져 있는 방은 시간과 상관없이 남기는지
// - 메모리 서버(규칙은 core/policy.js)에서 관리자만 방 목록을 읽고 방을 통째로 지울 수 있는지
// 규칙 파일(rules/database.rules.json)과의 일치는 tests/rules.test.js가 본다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { roomInfo, hostState, staleRooms, pack } from '../core/room.js';
import { MemoryHub } from '../core/hub-memory.js';

const H = 3600e3;
const NOW = 1_800_000_000_000;

test('방 정보: 새 방은 공용 화면이 적은 "아직 쓰는 중" 표시에서 시각·단계·게임 이름을 읽는다', () => {
  const room = {
    meta: { hostUid: 'H1', createdAt: NOW - 5 * H },
    host: { lock: { sid: 's', at: NOW - 5 * H }, beat: { at: NOW - 10 * 60e3, phase: 'play', game: '네모 세기' }, snap: { v: 3, j: '{}' } },
    players: { a: { name: '가' }, b: { name: '나' }, c: { name: '다' } },
    public: pack({ phase: 'play', eve: { n: 2, out: {} } }, 3),
  };
  const hosts = { H1: { code: 'X', until: NOW + H, on: true, room: 'ABCDE', label: '크롬 · 윈도우' } };
  const i = roomInfo('ABCDE', room, hosts);
  assert.equal(i.last, NOW - 10 * 60e3);
  assert.equal(i.phase, 'play');
  assert.equal(i.game, '네모 세기');
  assert.equal(i.players, 3);
  assert.equal(i.games, 2, '탈락 기록에 남은 게임 수');
  assert.equal(i.on, true);
  assert.equal(i.label, '크롬 · 윈도우');
});

test('방 정보: 표시가 없는 예전 방은 공용 화면이 마지막으로 연 때, 그것도 없으면 만든 때를 쓴다', () => {
  const a = roomInfo('OLD01', { meta: { hostUid: 'H9', createdAt: NOW - 50 * H }, host: { lock: { at: NOW - 30 * H } }, public: pack({ phase: 'lobby' }, 1) });
  assert.equal(a.last, NOW - 30 * H);
  assert.equal(a.phase, 'lobby', '예전 방은 공개 상태에서 단계를 읽는다');
  assert.equal(a.on, false, '허락 기록이 없으면 꺼진 것으로 본다');
  const b = roomInfo('OLD02', { meta: { hostUid: 'H9', createdAt: NOW - 50 * H } });
  assert.equal(b.last, NOW - 50 * H);
  assert.equal(b.phase, null);
  const c = roomInfo('BROKE', { presence: { u: { k: { at: 1 } } } });
  assert.equal(c.last, null, '언제 켜져 있었는지 알 수 없는 방');
});

test('켜짐 표시: 같은 기기가 새 방을 열면 옛 방은 꺼진 것으로 본다', () => {
  const hosts = { H1: { on: true, room: 'NEW01' } };
  assert.equal(hostState('NEW01', 'H1', hosts).on, true);
  assert.equal(hostState('OLD01', 'H1', hosts).on, false);
  assert.equal(hostState('NEW01', 'H1', { H1: { room: 'NEW01' } }).on, false, '공용 화면이 꺼지면(on이 지워지면) 꺼진 것');
});

test('오래된 방 고르기: 시간이 지난 꺼진 방만 고르고, 켜져 있는 방은 며칠이 지나도 남긴다', () => {
  const keep = 24 * H;
  const infos = [
    { code: 'LIVE1', on: true, last: NOW - 72 * H },        // 공용 화면이 켜져 있다(표시를 적지 못한 채 오래 켜져 있어도 남긴다)
    { code: 'OLD01', on: false, last: NOW - 25 * H },
    { code: 'EDGE1', on: false, last: NOW - 24 * H },        // 딱 24시간: 지운다
    { code: 'FRESH', on: false, last: NOW - 23 * H },
    { code: 'BROKE', on: false, last: null },
  ];
  assert.deepEqual(staleRooms(infos, NOW, keep), ['OLD01', 'EDGE1', 'BROKE']);
  assert.deepEqual(staleRooms(infos, NOW, 0), [], '0이면 저절로 지우지 않는다');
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
  hub.write(admin, [['rooms/BBBBB', null], ['rooms/AAAAA', null]]);
  assert.equal(hub.root.rooms, undefined);
});
