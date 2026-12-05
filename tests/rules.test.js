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

// [설명, 누가, 동작, 경로, 값, 허용 여부]. 위에서부터 순서대로 실행하며, 허용된 쓰기는 다음 사례에 반영된다.
const CASES = [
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
  ['호스트는 자기 방을 지울 수 있다', 'H', 'write', R, null, true],
];

const resolve = (value) => {
  if (typeof value === 'function') return value();
  if (!value || typeof value !== 'object' || value['.sv']) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, resolve(v)]));
};

function policyRunner() {
  const hub = new MemoryHub();
  const write = (uid, ops) => { try { hub.applyWrite(uid, ops); return true; } catch (e) { if (e.code === 'PERMISSION_DENIED') return false; throw e; } };
  return {
    read: (uid, path) => canRead(uid, splitPath(path), hub.root),
    write: (uid, path, value) => write(uid, [[path, value]]),
    update: (uid, base, patch) => write(uid, Object.entries(patch).map(([k, v]) => [`${base}/${k}`, v])),
  };
}

async function jsonRunner() {
  let targaryen;
  try { targaryen = (await import('targaryen')).default; } catch { return null; }
  const rules = JSON.parse(await readFile(new URL('../rules/database.rules.json', import.meta.url), 'utf8'));
  let db = targaryen.database(rules, {});
  // 로그인하지 않은 접속자는 지금 데이터로 새 평가기를 만들어 흉내 낸다(as(null)은 직전 사용자를 그대로 두기 때문이다).
  const as = (uid) => (uid ? db.as({ uid }) : targaryen.database(rules, db.snapshot('/').val() || {}));
  const keep = (result) => { if (result.allowed) db = result.newDatabase; return result.allowed; };
  return {
    read: (uid, path) => as(uid).read(path).allowed,
    write: (uid, path, value) => keep(as(uid).write(path, value)),
    update: (uid, base, patch) => keep(as(uid).update(base, patch)),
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
