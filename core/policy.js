// 접근 규칙. rules/database.rules.json과 같은 내용을 자바스크립트로 옮긴 것이다.
// 메모리 서버와 로컬 시험 서버가 이 함수를 쓰고, 두 규칙이 같은 판정을 내는지는 tests/rules.test.js가 확인한다.

import { getIn } from './util.js';

const hostOf = (root, code) => getIn(root, ['rooms', code, 'meta', 'hostUid']);

// 잠금(2026-12-12): 방을 만들고 진행할 수 있는 것은 관리자가 만든 일회용 코드로 허락받은 기기뿐이다.
//   admins/{uid}: true            관리자. Firebase 콘솔에서만 적는다
//   hostCodes/{코드}: { exp, used: { by, at } }   관리자가 만들고, 허락받을 기기가 한 번 차지한다
//   hosts/{uid}: { code, until, at, label, room, on }   허락 기록. until이 지나면 끝난다
// 방 목록(2026-12-12, 질문 47): 관리자는 rooms 전체를 읽고(관리자 화면의 방 목록), 방을 통째로 지울 수만 있다(방 안을 고치거나 새로 만들 수는 없다).
// 방 이어받기(2026-12-13, 질문 47-아): 관리자가 방 코드를 적어 만든 일회용 코드(hostCodes/{코드}.room)로 사용 기간을 받은 기기는,
//   이미 있는 그 방의 호스트를 자기로 바꾸는 쓰기를 할 수 있다(관리자 화면의 "이 기기에서 다시 열기"). 그 뒤로는 자기 방이라 보통 규칙대로 쓴다.
//   12.14부터(ChatGPT 검수 G-1213-205027-2의 R1) 이어받기는 다음을 모두 지킬 때 한 번만 된다:
//     · 쓰는 곳이 rooms/{방}/meta/hostUid 한 칸뿐이다(규칙 파일에서 그 칸의 .write). 이어받는 순간에 방 안의 게임 상태는 바꿀 수 없다
//     · 코드를 차지한 기기 자신이다(hostCodes/{코드}.used.by)
//     · 코드에 적힌 방 세대(hostCodes/{코드}.roomAt)가 지금 그 방을 만든 시각(meta.createdAt)과 같다. 방이 지워진 뒤 같은 코드로 새 방이 생겼으면 안 된다
//     · 같은 쓰기(여러 곳을 한 번에 쓰기)에서 hostCodes/{코드}.took을 처음 적는다. took이 이미 있으면 다시 이어받을 수 없다
//   그래서 관리자가 다른 기기로 다시 이어받게 한 뒤에, 먼저 이어받았던 기기가 같은 코드로 방을 되가져갈 수 없다.
export const GRANT_MS = 86400000;                   // 허락 기간. 규칙 파일(database.rules.json)의 86400000과 같아야 한다
export const CODE_MAX_MS = 900000;                  // 일회용 코드의 유효 시간 상한. 규칙 파일의 900000과 같아야 한다
const isAdmin = (root, uid) => !!uid && getIn(root, ['admins', uid]) === true;
const grantLive = (root, hostUid, now) => {
  if (typeof hostUid !== 'string') return false;
  const until = getIn(root, ['hosts', hostUid, 'until']);
  return typeof until === 'number' && until > now;
};
const roomLive = (root, code, now) => grantLive(root, hostOf(root, code), now);

export function canRead(uid, parts, root, now = Date.now()) {
  if (!uid) return false;
  if (parts[0] === 'admins') return parts.length >= 2 && parts[1] === uid;
  if (parts[0] === 'hostCodes') return isAdmin(root, uid) || (parts.length >= 2 && getIn(root, ['hostCodes', parts[1], 'used', 'by']) === uid);
  if (parts[0] === 'hosts') return isAdmin(root, uid) || (parts.length >= 2 && parts[1] === uid);
  if (parts[0] === 'rooms' && isAdmin(root, uid)) return true;   // 관리자는 방 목록과 방 안을 모두 읽는다(규칙 파일의 rooms/.read. 위에서 열어 준 읽기는 아래에서 닫을 수 없다)
  if (parts[0] !== 'rooms' || parts.length < 2) return false;
  const code = parts[1];
  if (hostOf(root, code) === uid) return true;            // 공용 화면은 자기 방 전체를 읽는다
  const section = parts[2];
  if (section === 'meta') return getIn(root, ['rooms', code, 'meta']) === null || roomLive(root, code, now);   // 없는 방은 "없음"으로 읽힌다
  if (section === 'public' || section === 'players' || section === 'presence') return roomLive(root, code, now);   // 허락이 끝난 공용 화면의 방은 닫힌다
  if (section === 'private') return parts.length >= 4 && parts[3] === uid;
  return false;                                             // inbox, host, 방 전체는 공용 화면만
}

export function canWrite(uid, parts, root, newRoot, now) {
  if (!uid || parts.length < 2) return false;
  if (parts[0] === 'hostCodes') return writeHostCode(uid, parts, root, newRoot, now);
  if (parts[0] === 'hosts') return writeHost(uid, parts, root, newRoot);
  if (parts[0] !== 'rooms') return false;                   // admins를 포함해 그 밖의 경로에는 아무도 못 쓴다
  const code = parts[1];
  const oldRoom = getIn(root, ['rooms', code]);
  const newRoom = getIn(newRoot, ['rooms', code]);
  const oldHost = hostOf(root, code);

  // 허락받은 기기가, 방이 없을 때 자기를 호스트로 적어 만들거나 이미 호스트인 방 전체를 쓸 수 있다.
  let granted = grantLive(root, uid, now) && ((oldRoom === null && getIn(newRoom, ['meta', 'hostUid']) === uid) || (oldHost !== null && oldHost === uid));

  // 방 이어받기(규칙 파일의 rooms/$code/meta/hostUid/.write). 호스트 칸 하나에 쓸 때만 본다.
  // 받은 사용 기간의 코드가 이 방(그리고 이 방의 지금 세대)을 이어받으라고 만든 것이고, 그 코드를 차지한 것이 자기이고,
  // 아직 이어받기에 쓰지 않았고(took 없음), 이번 쓰기에서 took을 함께 적고, 쓰고 난 뒤 호스트가 자기일 때만 된다(R1).
  if (!granted && parts.length === 4 && parts[2] === 'meta' && parts[3] === 'hostUid' && getIn(root, ['rooms', code, 'meta', 'hostUid']) !== null && grantLive(root, uid, now)) {
    const gcode = getIn(root, ['hosts', uid, 'code']);
    const rec = typeof gcode === 'string' ? getIn(root, ['hostCodes', gcode]) : null;
    granted = !!rec && typeof rec === 'object' &&
      rec.room === code &&
      !!rec.used && rec.used.by === uid &&
      typeof rec.roomAt === 'number' && rec.roomAt === getIn(root, ['rooms', code, 'meta', 'createdAt']) &&
      (rec.took === undefined || rec.took === null) &&
      getIn(newRoot, ['hostCodes', gcode, 'took']) !== null &&
      getIn(newRoot, ['rooms', code, 'meta', 'hostUid']) === uid;
  }

  if (!granted && parts.length >= 4 && oldHost !== null && roomLive(root, code, now)) {
    const [, , section, id] = parts;
    if (section === 'players' || section === 'presence') granted = id === uid;
    if (section === 'inbox') {
      const before = getIn(root, parts.slice(0, 4));
      const after = getIn(newRoot, parts.slice(0, 4));
      granted = before === null && after !== null && typeof after === 'object' && after.uid === uid; // 새로 추가만
    }
  }
  if (!granted && newRoom === null && isAdmin(root, uid)) return true;   // 관리자는 방을 통째로 지울 수만 있다(관리자 화면의 "지우기"와 오래된 방 정리). 규칙 파일처럼, 쓰고 난 뒤 방이 남지 않을 때만
  if (!granted) return false;
  return validate(parts, newRoom, now);
}

/** 일회용 코드: 관리자가 만들고 지운다. 그 밖의 사람은 살아 있고 아직 쓰이지 않은 코드에 자기를 적어 차지할 수만 있다. */
function writeHostCode(uid, parts, root, newRoot, now) {
  const code = parts[1];
  const oldNode = getIn(root, ['hostCodes', code]);
  const newNode = getIn(newRoot, ['hostCodes', code]);
  let granted = isAdmin(root, uid);
  if (!granted && parts[2] === 'used') {
    const newUsed = getIn(newRoot, ['hostCodes', code, 'used']);
    granted = oldNode !== null && typeof oldNode === 'object' && typeof oldNode.exp === 'number' && oldNode.exp > now &&
      getIn(root, ['hostCodes', code, 'used']) === null && newUsed !== null && typeof newUsed === 'object' && newUsed.by === uid;
  }
  // 이어받기 표시(took): 코드를 차지한 기기만, 아직 없을 때 한 번 적는다(지우거나 고칠 수 없다). 방 이어받기와 같은 쓰기에서 적는다(R1)
  if (!granted && parts[2] === 'took') {
    granted = getIn(root, ['hostCodes', code, 'took']) === null && getIn(root, ['hostCodes', code, 'used', 'by']) === uid;
  }
  if (!granted) return false;
  if (newNode === null) return true;
  if (typeof newNode !== 'object' || typeof newNode.exp !== 'number' || newNode.exp > now + CODE_MAX_MS) return false;
  if (newNode.room !== undefined && newNode.room !== null && !(typeof newNode.room === 'string' && newNode.room.length <= 8)) return false;   // 이어받을 방 코드(질문 47-아)
  if (newNode.roomAt !== undefined && newNode.roomAt !== null && typeof newNode.roomAt !== 'number') return false;   // 이어받을 방의 세대(그 방을 만든 시각, R1)
  if ((parts.length === 2 || parts[2] === 'took') && newNode.took !== undefined && newNode.took !== null && newNode.took !== now) return false;   // 이어받은 때는 서버 시각만
  const used = newNode.used;
  if ((parts.length === 2 || parts[2] === 'used') && used !== undefined && used !== null) {
    if (typeof used !== 'object' || typeof used.by !== 'string' || used.at !== now) return false;
  }
  return true;
}

/** 허락 기록: 관리자는 지울 수 있고, 기기는 자기가 차지한 코드로만, 그 코드가 정한 때까지만 자기 기록을 쓸 수 있다. */
function writeHost(uid, parts, root, newRoot) {
  const target = parts[1];
  const newNode = getIn(newRoot, ['hosts', target]);
  if (!(isAdmin(root, uid) || (uid === target && newNode !== null))) return false;
  if (newNode === null) return true;
  if (typeof newNode !== 'object' || newNode.code === undefined || newNode.code === null || newNode.until === undefined || newNode.until === null) return false;
  const fields = parts.length === 2 ? Object.keys(newNode) : [parts[2]];
  return fields.every((name) => {
    const v = newNode[name];
    if (v === undefined || v === null) return true;
    if (parts.length > 3) return false;                     // 필드 아래에 더 깊이 쓰는 것은 어느 모양에도 맞지 않는다
    if (name === 'code') return typeof v === 'string' && getIn(root, ['hostCodes', v, 'used', 'by']) === target;
    if (name === 'until') {
      const exp = typeof newNode.code === 'string' ? getIn(root, ['hostCodes', newNode.code, 'exp']) : null;
      return typeof v === 'number' && typeof exp === 'number' && v <= exp + GRANT_MS;
    }
    if (name === 'at') return typeof v === 'number';
    if (name === 'label') return typeof v === 'string' && v.length <= 40;
    if (name === 'room') return typeof v === 'string' && v.length <= 8;
    if (name === 'on') return typeof v === 'boolean';
    return false;
  });
}

function validate(parts, newRoom, now) {
  if (newRoom === null) return true;
  const [, , section, id] = parts;
  const check = (name, fn) => {
    if (section !== undefined && section !== name) return true;
    const node = newRoom[name];
    if (node === undefined || node === null) return true;
    if (name === 'meta') return fn(node);
    const ids = id !== undefined ? [id] : Object.keys(node);
    return ids.every((k) => node[k] === undefined || node[k] === null || fn(node[k]));
  };
  const str = (v, min, max) => typeof v === 'string' && v.length >= min && v.length <= max;
  return (
    check('meta', (m) => typeof m === 'object' && typeof m.hostUid === 'string' && typeof m.createdAt === 'number') &&
    check('players', (p) => typeof p === 'object' && str(p.name, 1, 12)) &&
    check('inbox', (e) => typeof e === 'object' && typeof e.uid === 'string' && str(e.type, 1, 24) && e.at === now &&
      (e.j === undefined || str(e.j, 0, 4000)))
  );
}
