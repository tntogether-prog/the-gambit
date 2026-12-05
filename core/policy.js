// 접근 규칙. rules/database.rules.json과 같은 내용을 자바스크립트로 옮긴 것이다.
// 메모리 서버와 로컬 시험 서버가 이 함수를 쓰고, 두 규칙이 같은 판정을 내는지는 tests/rules.test.js가 확인한다.

import { getIn } from './util.js';

const hostOf = (root, code) => getIn(root, ['rooms', code, 'meta', 'hostUid']);

export function canRead(uid, parts, root) {
  if (!uid || parts[0] !== 'rooms' || parts.length < 2) return false;
  const code = parts[1];
  if (hostOf(root, code) === uid) return true;            // 공용 화면은 자기 방 전체를 읽는다
  const section = parts[2];
  if (section === 'meta' || section === 'public' || section === 'players' || section === 'presence') return true;
  if (section === 'private') return parts.length >= 4 && parts[3] === uid;
  return false;                                             // inbox, host, 방 전체는 공용 화면만
}

export function canWrite(uid, parts, root, newRoot, now) {
  if (!uid || parts[0] !== 'rooms' || parts.length < 2) return false;
  const code = parts[1];
  const oldRoom = getIn(root, ['rooms', code]);
  const newRoom = getIn(newRoot, ['rooms', code]);
  const oldHost = hostOf(root, code);

  // 방이 없을 때 자기를 호스트로 적어 만들거나, 이미 호스트인 사람만 방 전체를 쓸 수 있다.
  let granted = (oldRoom === null && getIn(newRoom, ['meta', 'hostUid']) === uid) || (oldHost !== null && oldHost === uid);

  if (!granted && parts.length >= 4 && oldHost !== null) {
    const [, , section, id] = parts;
    if (section === 'players' || section === 'presence') granted = id === uid;
    if (section === 'inbox') {
      const before = getIn(root, parts.slice(0, 4));
      const after = getIn(newRoot, parts.slice(0, 4));
      granted = before === null && after !== null && typeof after === 'object' && after.uid === uid; // 새로 추가만
    }
  }
  if (!granted) return false;
  return validate(parts, newRoom, now);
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
