// 보안 규칙 테스트. 같은 사례 표를 두 가지 규칙에 돌려 판정이 같은지 본다.
//  1) core/policy.js  - 메모리 서버와 로컬 시험 서버가 쓰는 규칙
//  2) rules/database.rules.json - Firebase에 올릴 규칙. 오프라인 평가기(targaryen)로 판정한다.
//     targaryen이 설치돼 있지 않으면 2)는 건너뛴다(npm install 뒤 다시 실행).
// 주의: 2)는 실제 Firebase 서버가 아니라 규칙 문법을 흉내 낸 평가기의 판정이다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { MemoryHub } from '../core/hub-memory.js';
import { canRead } from '../core/policy.js';
import { splitPath } from '../core/util.js';

const SV = { '.sv': 'timestamp' };
const R = 'rooms/AAAAA';
const doc = { v: 1, j: '{}' };
const hour = 3600e3;
const min = 60e3;
const at = (ms) => () => Date.now() + ms;          // 사례를 실행하는 순간을 기준으로 한 시각

// 사례를 돌리기 전에 서버에 들어 있는 것. 실제 서버에서는 관리자 등록을 Firebase 콘솔에서 하고, 나머지는 앱이 쓴다.
//   H: 허락받은 공용 화면, X: 허락이 끝난 기기(옛 방 XXXXX가 남아 있다), ADMIN: 관리자, U1~U3: 그 밖의 사람
const seed = () => ({
  admins: { ADMIN: true },
  hostCodes: {
    HCODE0: { exp: Date.now() - hour, used: { by: 'H', at: Date.now() - hour - min } },
    XCODE0: { exp: Date.now() - 30 * hour, used: { by: 'X', at: Date.now() - 30 * hour - min } },
    OLDCD0: { exp: Date.now() - min },
  },
  hosts: {
    H: { code: 'HCODE0', until: Date.now() + 20 * hour },
    X: { code: 'XCODE0', until: Date.now() - hour },
  },
  rooms: { XXXXX: { meta: { hostUid: 'X', createdAt: 1 }, public: { v: 1, j: '{}' } } },
});

// [설명, 누가, 동작, 경로, 값, 허용 여부]. 위에서부터 순서대로 실행하며, 허용된 쓰기는 다음 사례에 반영된다.
const CASES = [
  // ----- 잠금: 일회용 코드와 허락 기록 -----
  ['허락받지 않은 기기는 방을 만들 수 없다', 'U1', 'write', 'rooms/BBBBB/meta', { hostUid: 'U1', createdAt: SV }, false],
  ['허락이 끝난 기기도 방을 만들 수 없다', 'X', 'write', 'rooms/BBBBB/meta', { hostUid: 'X', createdAt: SV }, false],
  ['허락이 끝난 기기는 옛 방을 다시 진행할 수 없다', 'X', 'write', 'rooms/XXXXX/public', doc, false],
  ['허락이 끝난 기기의 옛 방은 참가자에게 닫혀 있다', 'U1', 'read', 'rooms/XXXXX/public', null, false],
  ['그 방의 정보도 읽을 수 없다', 'U1', 'read', 'rooms/XXXXX/meta', null, false],
  ['그 방에는 등록할 수 없다', 'U1', 'write', 'rooms/XXXXX/players/U1', { name: '가', joinedAt: SV }, false],
  ['없는 방의 정보는 "없음"으로 읽힌다', 'U1', 'read', 'rooms/QQQQQ/meta', null, true],
  ['관리자 목록은 아무도 못 쓴다', 'U1', 'write', 'admins/U1', true, false],
  ['관리자도 관리자 목록은 못 쓴다(콘솔에서만)', 'ADMIN', 'write', 'admins/U1', true, false],
  ['자기가 관리자인지는 읽는다', 'ADMIN', 'read', 'admins/ADMIN', null, true],
  ['남이 관리자인지는 못 읽는다', 'U1', 'read', 'admins/ADMIN', null, false],
  ['관리자가 아니면 일회용 코드를 만들 수 없다', 'U1', 'write', 'hostCodes/MYCODE', { exp: at(min) }, false],
  ['관리자도 오래가는 코드는 만들 수 없다', 'ADMIN', 'write', 'hostCodes/LONGCD', { exp: at(2 * hour) }, false],
  ['관리자가 일회용 코드를 만든다', 'ADMIN', 'write', 'hostCodes/NEWCD0', { exp: at(10 * min), by: 'ADMIN', at: SV }, true],
  ['코드 목록은 관리자만 읽는다', 'U1', 'read', 'hostCodes', null, false],
  ['관리자는 코드 목록을 읽는다', 'ADMIN', 'read', 'hostCodes', null, true],
  ['코드를 안다고 해서 그 기록을 읽을 수는 없다', 'U1', 'read', 'hostCodes/NEWCD0', null, false],
  ['로그인하지 않으면 코드를 차지할 수 없다', null, 'write', 'hostCodes/NEWCD0/used', { by: 'U3', at: SV }, false],
  ['없는 코드는 차지할 수 없다', 'U1', 'write', 'hostCodes/ZZZZZZ/used', { by: 'U1', at: SV }, false],
  ['시간이 지난 코드는 차지할 수 없다', 'U1', 'write', 'hostCodes/OLDCD0/used', { by: 'U1', at: SV }, false],
  ['남의 이름으로 코드를 차지할 수 없다', 'U1', 'write', 'hostCodes/NEWCD0/used', { by: 'U2', at: SV }, false],
  ['코드의 유효 시간을 고칠 수 없다', 'U1', 'write', 'hostCodes/NEWCD0/exp', at(10 * hour), false],
  ['차지하지 않은 코드로는 허락 기록을 쓸 수 없다', 'U3', 'write', 'hosts/U3', { code: 'NEWCD0', until: at(hour) }, false],
  ['코드를 차지한다', 'U3', 'write', 'hostCodes/NEWCD0/used', { by: 'U3', at: SV }, true],
  ['이미 쓴 코드는 다른 기기가 차지할 수 없다', 'U1', 'write', 'hostCodes/NEWCD0/used', { by: 'U1', at: SV }, false],
  ['차지한 기기는 그 코드의 기록을 읽는다', 'U3', 'read', 'hostCodes/NEWCD0', null, true],
  ['남이 차지한 코드로는 허락 기록을 쓸 수 없다', 'U1', 'write', 'hosts/U1', { code: 'NEWCD0', until: at(hour) }, false],
  ['허락 기간을 정해진 것보다 길게 적을 수 없다', 'U3', 'write', 'hosts/U3', { code: 'NEWCD0', until: at(48 * hour) }, false],
  ['코드 없이 허락 기간만 적을 수 없다', 'U3', 'write', 'hosts/U3', { until: at(hour) }, false],
  ['차지한 코드로 허락 기록을 쓴다', 'U3', 'write', 'hosts/U3', { code: 'NEWCD0', until: at(23 * hour), at: SV, label: '크롬 · 윈도우' }, true],
  ['허락 기간만 나중에 늘려 적을 수도 없다', 'U3', 'write', 'hosts/U3/until', at(72 * hour), false],
  ['허락 기록에 정해지지 않은 칸은 못 쓴다', 'U3', 'write', 'hosts/U3/admin', true, false],
  ['자기 허락 기록을 지울 수는 없다', 'U3', 'write', 'hosts/U3', null, false],
  ['자기 허락 기록은 읽는다', 'U3', 'read', 'hosts/U3', null, true],
  ['남의 허락 기록은 못 읽는다', 'U1', 'read', 'hosts/U3', null, false],
  ['허락 목록은 관리자만 읽는다', 'U1', 'read', 'hosts', null, false],
  ['관리자는 허락 목록을 읽는다', 'ADMIN', 'read', 'hosts', null, true],
  ['남의 허락 기록은 못 쓴다', 'U1', 'write', 'hosts/U3/room', 'AAAAA', false],
  ['허락받은 기기가 켜져 있다는 표시를 쓴다', 'U3', 'write', 'hosts/U3/on', true, true],
  ['허락받은 기기가 그 표시를 지운다(끊길 때)', 'U3', 'write', 'hosts/U3/on', null, true],
  ['허락받은 기기가 연 방 이름을 적는다', 'U3', 'write', 'hosts/U3/room', 'CCCCC', true],
  ['허락받은 기기가 방을 만든다', 'U3', 'write', 'rooms/CCCCC/meta', { hostUid: 'U3', createdAt: SV }, true],
  ['그 방에 참가자가 등록한다', 'U1', 'write', 'rooms/CCCCC/players/U1', { name: '가', joinedAt: SV }, true],
  ['관리자가 아니면 남의 허락을 끊을 수 없다', 'U1', 'write', 'hosts/U3', null, false],
  ['관리자가 허락을 끊는다', 'ADMIN', 'write', 'hosts/U3', null, true],
  ['관리자가 그 코드도 지운다', 'ADMIN', 'write', 'hostCodes/NEWCD0', null, true],
  ['끊긴 기기는 같은 코드로 다시 허락받을 수 없다', 'U3', 'write', 'hosts/U3', { code: 'NEWCD0', until: at(hour) }, false],
  ['끊긴 기기는 자기 방을 더 진행할 수 없다', 'U3', 'write', 'rooms/CCCCC/public', doc, false],
  ['끊긴 기기는 새 방도 만들 수 없다', 'U3', 'write', 'rooms/DDDDD/meta', { hostUid: 'U3', createdAt: SV }, false],
  ['끊긴 방은 참가자에게 닫힌다', 'U1', 'read', 'rooms/CCCCC/public', null, false],
  ['끊긴 방의 명단도 읽을 수 없다', 'U1', 'read', 'rooms/CCCCC/players', null, false],
  ['끊긴 방에는 새로 등록할 수 없다', 'U2', 'write', 'rooms/CCCCC/players/U2', { name: '나', joinedAt: SV }, false],
  ['끊긴 방에는 입력을 보낼 수 없다', 'U1', 'write', 'rooms/CCCCC/inbox/k1', { uid: 'U1', type: 'tap', at: SV }, false],
  // ----- 방: 허락받은 공용 화면 H가 여는 방 -----
  ['로그인하지 않으면 방을 만들 수 없다', null, 'write', `${R}/meta`, { hostUid: 'H', createdAt: SV }, false],
  ['남을 호스트로 적어 방을 만들 수 없다', 'U1', 'write', `${R}/meta`, { hostUid: 'U2', createdAt: SV }, false],
  ['호스트가 방을 만든다', 'H', 'write', `${R}/meta`, { hostUid: 'H', createdAt: SV }, true],
  ['이미 있는 방을 다른 사람이 가로챌 수 없다', 'U1', 'write', `${R}/meta`, { hostUid: 'U1', createdAt: SV }, false],
  ['방 정보의 호스트만 바꿔 쓸 수도 없다', 'U1', 'write', `${R}/meta/hostUid`, 'U1', false],
  ['로그인하지 않으면 방 정보를 읽을 수 없다', null, 'read', `${R}/meta`, null, false],
  ['참가자는 방 정보를 읽는다', 'U1', 'read', `${R}/meta`, null, true],
  ['참가자는 공개 상태를 읽는다', 'U1', 'read', `${R}/public`, null, true],
  ['참가자는 명단을 읽는다', 'U1', 'read', `${R}/players`, null, true],
  ['참가자는 접속 표시를 읽는다', 'U1', 'read', `${R}/presence`, null, true],
  ['참가자가 자기 이름을 등록한다', 'U1', 'write', `${R}/players/U1`, { name: '가', joinedAt: SV }, true],
  ['남의 이름으로 등록할 수 없다', 'U1', 'write', `${R}/players/U2`, { name: '사칭', joinedAt: SV }, false],
  ['닉네임이 너무 길면 거절', 'U2', 'write', `${R}/players/U2`, { name: '열세글자가넘는아주긴닉네임', joinedAt: SV }, false],
  ['닉네임이 비면 거절', 'U2', 'write', `${R}/players/U2`, { name: '', joinedAt: SV }, false],
  ['닉네임이 없으면 거절', 'U2', 'write', `${R}/players/U2`, { joinedAt: SV }, false],
  ['없는 방에는 등록할 수 없다', 'U1', 'write', 'rooms/ZZZZZ/players/U1', { name: '유령' }, false],
  ['자기 접속 표시를 쓴다', 'U1', 'write', `${R}/presence/U1/c1`, { at: SV }, true],
  ['남의 접속 표시는 못 쓴다', 'U1', 'write', `${R}/presence/U2/c1`, { at: SV }, false],
  ['자기 접속 표시를 지운다', 'U1', 'write', `${R}/presence/U1/c1`, null, true],
  ['호스트가 공개·개인·복구 기록을 한 번에 쓴다', 'H', 'update', R, { public: doc, 'private/U1': doc, 'private/U2': doc, 'host/snap': doc }, true],
  ['참가자는 공개 상태를 못 쓴다', 'U1', 'write', `${R}/public`, doc, false],
  ['참가자는 자기 개인 정보도 못 쓴다', 'U1', 'write', `${R}/private/U1`, doc, false],
  ['참가자는 복구 기록을 못 쓴다', 'U1', 'write', `${R}/host/snap`, doc, false],
  ['참가자는 자기 개인 정보를 읽는다', 'U1', 'read', `${R}/private/U1`, null, true],
  ['남의 개인 정보는 못 읽는다', 'U1', 'read', `${R}/private/U2`, null, false],
  ['개인 정보 전체도 못 읽는다', 'U1', 'read', `${R}/private`, null, false],
  ['복구 기록은 못 읽는다', 'U1', 'read', `${R}/host/snap`, null, false],
  ['입력함은 못 읽는다', 'U1', 'read', `${R}/inbox`, null, false],
  ['방 전체를 한꺼번에 읽을 수도 없다', 'U1', 'read', R, null, false],
  ['호스트는 방 전체를 읽는다', 'H', 'read', R, null, true],
  ['호스트는 남의 개인 정보를 읽는다', 'H', 'read', `${R}/private/U2`, null, true],
  ['참가자가 입력을 보낸다', 'U1', 'write', `${R}/inbox/k1`, { uid: 'U1', type: 'tap', at: SV, j: '{}' }, true],
  ['남의 이름으로 입력할 수 없다', 'U1', 'write', `${R}/inbox/k2`, { uid: 'U2', type: 'tap', at: SV }, false],
  ['서버 시각 자리에 과거 값을 넣을 수 없다', 'U1', 'write', `${R}/inbox/k3`, { uid: 'U1', type: 'tap', at: () => Date.now() - hour }, false],
  ['서버 시각 자리에 미래 값을 넣을 수 없다', 'U1', 'write', `${R}/inbox/k4`, { uid: 'U1', type: 'tap', at: () => Date.now() + hour }, false],
  ['서버 시각이 빠진 입력은 거절', 'U1', 'write', `${R}/inbox/k5`, { uid: 'U1', type: 'tap' }, false],
  ['종류가 너무 긴 입력은 거절', 'U1', 'write', `${R}/inbox/k6`, { uid: 'U1', type: 'x'.repeat(25), at: SV }, false],
  ['내용이 너무 긴 입력은 거절', 'U1', 'write', `${R}/inbox/k7`, { uid: 'U1', type: 'g', at: SV, j: 'x'.repeat(4001) }, false],
  ['이미 보낸 입력을 고칠 수 없다', 'U1', 'write', `${R}/inbox/k1`, { uid: 'U1', type: 'ready', at: SV }, false],
  ['이미 보낸 입력의 일부만 고칠 수도 없다', 'U1', 'write', `${R}/inbox/k1/type`, 'ready', false],
  ['이미 보낸 입력을 지울 수 없다', 'U1', 'write', `${R}/inbox/k1`, null, false],
  ['없는 방의 입력함에는 못 쓴다', 'U1', 'write', 'rooms/ZZZZZ/inbox/k1', { uid: 'U1', type: 'tap', at: SV }, false],
  ['호스트가 처리한 입력을 지우며 기록한다', 'H', 'update', R, { public: { v: 2, j: '{}' }, 'inbox/k1': null }, true],
  ['참가자는 방을 지울 수 없다', 'U1', 'write', R, null, false],
  ['방 밖의 경로에는 아무도 못 쓴다', 'U1', 'write', 'other/x', 1, false],
  ['방 밖의 경로는 아무도 못 읽는다', 'U1', 'read', 'other', null, false],
  // ----- 방 목록과 오래된 방 정리(질문 47): 관리자는 방 목록을 읽고 방을 통째로 지울 수만 있다 -----
  ['참가자는 방 목록을 못 읽는다', 'U1', 'read', 'rooms', null, false],
  ['공용 화면도 방 목록은 못 읽는다', 'H', 'read', 'rooms', null, false],
  ['관리자는 방 목록을 읽는다', 'ADMIN', 'read', 'rooms', null, true],
  ['관리자는 남의 방의 복구 기록도 읽는다', 'ADMIN', 'read', `${R}/host/snap`, null, true],
  ['공용 화면이 "아직 쓰는 중" 표시를 적는다', 'H', 'write', `${R}/host/beat`, { at: SV, phase: 'lobby', game: '' }, true],
  ['참가자는 그 표시를 못 쓴다', 'U1', 'write', `${R}/host/beat`, { at: SV }, false],
  ['관리자도 그 표시를 고칠 수는 없다', 'ADMIN', 'write', `${R}/host/beat`, { at: SV }, false],
  ['관리자도 방 안의 내용을 고칠 수는 없다', 'ADMIN', 'write', `${R}/public`, doc, false],
  ['관리자도 방의 일부만 지울 수는 없다', 'ADMIN', 'write', `${R}/players`, null, false],
  ['관리자도 방을 새로 만들 수는 없다', 'ADMIN', 'write', 'rooms/EEEEE/meta', { hostUid: 'ADMIN', createdAt: SV }, false],
  ['공용 화면은 남의 방을 지울 수 없다', 'H', 'write', 'rooms/XXXXX', null, false],
  ['관리자가 오래된 방 여러 개를 한 번에 지운다', 'ADMIN', 'update', 'rooms', { XXXXX: null, CCCCC: null }, true],
  ['호스트는 자기 방을 지울 수 있다', 'H', 'write', R, null, true],
  ['호스트가 방을 다시 만든다', 'H', 'write', 'rooms/FFFFF/meta', { hostUid: 'H', createdAt: SV }, true],
  ['관리자는 공용 화면이 쓰는 방도 지울 수 있다(관리자 화면이 확인 줄에서 경고한다)', 'ADMIN', 'write', 'rooms/FFFFF', null, true],
  ['지워진 방의 공용 화면은 그 방에 더 쓸 수 없다(방이 저절로 되살아나지 않는다)', 'H', 'write', 'rooms/FFFFF/public', doc, false],
  // ----- 방 이어받기(질문 47-아): 관리자가 방을 적어 만든 코드로 사용 기간을 받은 기기는 남의 방을 이어받는다 -----
  // 12.14부터(ChatGPT 검수 G-1213-205027-2의 R1): 호스트 칸 하나만, 코드를 차지한 기기만, 그 방의 세대(만든 시각 roomAt)가 맞을 때만,
  // 같은 쓰기에서 코드에 took(이어받은 때)을 처음 적을 때만 된다. 여러 곳을 한 번에 쓰는 사례는 'update'에 경로 ''(맨 위)를 준다.
  ['호스트가 방을 하나 연다(나중에 다른 기기가 이어받을 방. 만든 시각 12345)', 'H', 'write', 'rooms/GGGGG/meta', { hostUid: 'H', createdAt: 12345 }, true],
  ['이어받을 방 코드가 너무 긴 코드는 만들 수 없다', 'ADMIN', 'write', 'hostCodes/TAKE09', { exp: at(10 * min), by: 'ADMIN', at: SV, room: 'TOOLONGCODE', roomAt: 12345 }, false],
  ['방 세대가 숫자가 아닌 코드는 만들 수 없다', 'ADMIN', 'write', 'hostCodes/TAKE08', { exp: at(10 * min), by: 'ADMIN', at: SV, room: 'GGGGG', roomAt: '12345' }, false],
  ['관리자가 GGGGG를 이어받을 코드를 만든다', 'ADMIN', 'write', 'hostCodes/TAKE01', { exp: at(10 * min), by: 'ADMIN', at: SV, room: 'GGGGG', roomAt: 12345 }, true],
  ['다른 방을 이어받을 코드도 만든다', 'ADMIN', 'write', 'hostCodes/TAKE02', { exp: at(10 * min), by: 'ADMIN', at: SV, room: 'ZZZZZ', roomAt: 1 }, true],
  ['같은 방 코드지만 세대가 다른 코드(지워지기 전의 GGGGG를 가리킴)', 'ADMIN', 'write', 'hostCodes/TAKE03', { exp: at(10 * min), by: 'ADMIN', at: SV, room: 'GGGGG', roomAt: 999 }, true],
  ['코드를 받기 전에는 이어받을 수 없다', 'U2', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'U2', 'hostCodes/TAKE01/took': SV }, false],
  ['차지하지 않은 코드에는 이어받기 표시를 할 수 없다', 'U2', 'write', 'hostCodes/TAKE01/took', SV, false],
  ['U2가 그 코드를 차지한다', 'U2', 'write', 'hostCodes/TAKE01/used', { by: 'U2', at: SV }, true],
  ['U2가 사용 기간을 받는다', 'U2', 'write', 'hosts/U2', { code: 'TAKE01', until: at(10 * min + 23 * hour), at: SV }, true],
  ['U3는 다른 방의 코드로 사용 기간을 받는다', 'U3', 'write', 'hostCodes/TAKE02/used', { by: 'U3', at: SV }, true],
  ['U3의 사용 기간', 'U3', 'write', 'hosts/U3', { code: 'TAKE02', until: at(10 * min + 23 * hour), at: SV }, true],
  ['U4는 세대가 다른 코드를 차지한다', 'U4', 'write', 'hostCodes/TAKE03/used', { by: 'U4', at: SV }, true],
  ['U4의 사용 기간', 'U4', 'write', 'hosts/U4', { code: 'TAKE03', until: at(10 * min + 23 * hour), at: SV }, true],
  ['다른 방의 코드로는 이 방을 이어받을 수 없다', 'U3', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'U3', 'hostCodes/TAKE02/took': SV }, false],
  ['세대가 다른 코드로는 이어받을 수 없다(방이 지워진 뒤 같은 코드로 새로 생긴 방)', 'U4', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'U4', 'hostCodes/TAKE03/took': SV }, false],
  ['남이 차지한 코드에 이어받기 표시를 할 수 없다', 'U3', 'write', 'hostCodes/TAKE01/took', SV, false],
  ['이어받기 표시에 서버 시각이 아닌 값은 못 쓴다', 'U2', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'U2', 'hostCodes/TAKE01/took': 1 }, false],
  ['이어받으면서 호스트를 남으로 적을 수는 없다', 'U2', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'U3', 'hostCodes/TAKE01/took': SV }, false],
  ['이어받기 표시 없이 호스트만 바꿀 수는 없다(한 번만 쓰게 하는 표시)', 'U2', 'write', 'rooms/GGGGG/meta/hostUid', 'U2', false],
  ['방 정보를 통째로 바꿔 이어받을 수는 없다(호스트 칸만)', 'U2', 'update', '', { 'rooms/GGGGG/meta': { hostUid: 'U2', createdAt: 12345 }, 'hostCodes/TAKE01/took': SV }, false],
  ['이어받으며 방 안의 게임 상태를 함께 고칠 수는 없다', 'U2', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'U2', 'hostCodes/TAKE01/took': SV, 'rooms/GGGGG/public': doc }, false],
  ['이어받기 전에는 방 안을 쓸 수 없다(먼저 호스트를 자기로 바꿔야 한다)', 'U2', 'write', 'rooms/GGGGG/public', doc, false],
  ['U2가 GGGGG를 이어받는다(호스트 칸과 이어받기 표시를 한 번에)', 'U2', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'U2', 'hostCodes/TAKE01/took': SV }, true],
  ['이어받은 기기는 그 방을 그대로 진행한다', 'U2', 'write', 'rooms/GGGGG/public', doc, true],
  ['원래 공용 화면은 그 방에 더 쓸 수 없다', 'H', 'write', 'rooms/GGGGG/public', doc, false],
  ['보통 코드로 받은 기기는 남의 방을 되가져갈 수 없다(관리자 화면에서 다시 이어받아야 한다)', 'H', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'H', 'hostCodes/HCODE0/took': SV }, false],
  ['참가자는 이어받은 방을 읽는다(새 호스트의 사용 기간으로)', 'U1', 'read', 'rooms/GGGGG/public', null, true],
  ['관리자가 같은 방을 다른 기기(U5)로 다시 이어받게 할 코드를 만든다', 'ADMIN', 'write', 'hostCodes/TAKE04', { exp: at(10 * min), by: 'ADMIN', at: SV, room: 'GGGGG', roomAt: 12345 }, true],
  ['U5가 그 코드를 차지한다', 'U5', 'write', 'hostCodes/TAKE04/used', { by: 'U5', at: SV }, true],
  ['U5의 사용 기간', 'U5', 'write', 'hosts/U5', { code: 'TAKE04', until: at(10 * min + 23 * hour), at: SV }, true],
  ['U5가 GGGGG를 이어받는다', 'U5', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'U5', 'hostCodes/TAKE04/took': SV }, true],
  ['먼저 이어받았던 U2는 같은 코드로 다시 빼앗을 수 없다(이어받기는 한 번만)', 'U2', 'update', '', { 'rooms/GGGGG/meta/hostUid': 'U2', 'hostCodes/TAKE01/took': SV }, false],
  ['이어받기 표시만 다시 써도 안 된다', 'U2', 'write', 'hostCodes/TAKE01/took', SV, false],
  ['이어받기 표시를 지울 수도 없다', 'U2', 'write', 'hostCodes/TAKE01/took', null, false],
  ['U2는 이제 그 방에 쓸 수 없다', 'U2', 'write', 'rooms/GGGGG/public', doc, false],
  ['U5는 그 방을 진행한다', 'U5', 'write', 'rooms/GGGGG/public', doc, true],
];

const resolve = (value) => {
  if (typeof value === 'function') return value();
  if (!value || typeof value !== 'object' || value['.sv']) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v)]));
};

function policyRunner() {
  const hub = new MemoryHub();
  for (const [key, value] of Object.entries(seed())) hub.seed(key, value);
  const write = (uid, ops) => { try { hub.applyWrite(uid, ops); return true; } catch (e) { if (e.code === 'PERMISSION_DENIED') return false; throw e; } };
  return {
    read: (uid, path) => canRead(uid, splitPath(path), hub.root, hub.now()),
    write: (uid, path, value) => write(uid, [[path, value]]),
    update: (uid, base, patch) => write(uid, Object.entries(patch).map(([k, v]) => [base ? `${base}/${k}` : k, v])),   // base ''는 맨 위(여러 갈래를 한 번에)
  };
}

async function jsonRunner() {
  let targaryen;
  try { targaryen = (await import('targaryen')).default; } catch { return null; }
  const rules = JSON.parse(await readFile(new URL('../rules/database.rules.json', import.meta.url), 'utf8'));
  let db = targaryen.database(rules, seed());
  // 로그인하지 않은 접속자는 지금 데이터로 새 평가기를 만들어 흉내 낸다(as(null)은 직전 사용자를 그대로 두기 때문이다).
  const as = (uid) => (uid ? db.as({ uid }) : targaryen.database(rules, db.snapshot('/').val() || {}));
  const keep = (result) => { if (result.allowed) db = result.newDatabase; return result.allowed; };
  return {
    read: (uid, path) => as(uid).read(path, Date.now()).allowed,          // 평가기는 읽기에서 현재 시각을 직접 넘겨 줘야 now를 안다
    write: (uid, path, value) => keep(as(uid).write(path, value)),
    update: (uid, base, patch) => keep(as(uid).update(base || '/', patch)),
  };
}

function runCases(runner) {
  for (const [title, who, action, path, value, expected] of CASES) {
    const v = resolve(value);
    const got = action === 'read' ? runner.read(who, path) : action === 'update' ? runner.update(who, path, v) : runner.write(who, path, v);
    assert.equal(got, expected, title);
  }
}

test(`규칙(앱 내부 판정): 사례 ${CASES.length}건`, () => runCases(policyRunner()));

test(`규칙(Firebase에 올릴 database.rules.json): 사례 ${CASES.length}건`, async (t) => {
  const runner = await jsonRunner();
  if (!runner) return t.skip('targaryen이 설치돼 있지 않습니다 (npm install 뒤 다시 실행)');
  runCases(runner);
});
