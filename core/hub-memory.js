// 메모리 서버. Firebase 실시간 DB 가운데 이 앱이 쓰는 부분만 같은 방식으로 흉내 낸다.
//  - 경로 나무, 여러 경로를 한 번에 쓰는 원자적 쓰기, 서버 시각 채우기
//  - 읽기·쓰기 규칙(core/policy.js), 구독(value, child_added), 끊길 때 실행할 쓰기
//  - 읽을 권한을 잃은 구독은 취소하고 알린다(revoke). Firebase 공식 설명서는 "읽을 권한이 없거나, 있다가 잃으면" 구독이
//    취소된다고만 적고 있고, 규칙이 보는 다른 자리의 값이 바뀌거나 시간이 지나 권한을 잃을 때 언제 알리는지는 적혀 있지 않다.
//    여기서는 서버에 무엇이든 쓰일 때마다 다시 따져 본다. 실제 서버가 늦게 알리거나 알리지 않아도 앱이 버티는지는
//    revoke: false로 따로 시험한다(tests/lock.test.js).
// 자동 테스트(가상 시계)와 로컬 시험 서버(실제 시계)가 함께 쓴다.

import { getIn, setIn, splitPath, isServerTs } from './util.js';
import { canRead, canWrite } from './policy.js';

export class DeniedError extends Error {
  constructor(what, path) { super(`PERMISSION_DENIED: ${what} ${path}`); this.code = 'PERMISSION_DENIED'; }
}

export class MemoryHub {
  /** autoGrant: 접속하는 누구에게나 공용 화면 허락을 미리 준다(잠금 없이 도는 시험용. 실제 서버에는 없는 동작이다). */
  constructor({ now = () => Date.now(), autoGrant = false, revoke = true } = {}) {
    this.now = now;
    this.autoGrant = autoGrant;
    this.revoke = revoke;
    this.root = null;
    this.clients = new Map();
    this.nextCid = 1;
    this.stats = { writes: 0, denied: 0, events: 0 };
  }

  connect(uid) {
    const cid = 'c' + this.nextCid++;
    this.clients.set(cid, { uid, subs: new Map(), onDisconnect: [] });
    if (this.autoGrant && getIn(this.root, ['hosts', uid]) === null) this.seed(`hosts/${uid}`, { code: 'OPEN', until: OPEN_UNTIL });
    return cid;
  }

  /** 규칙을 거치지 않고 값을 넣는다(관리자 등록처럼 실제 서버에서는 콘솔에서 하는 일, 그리고 테스트 준비). */
  seed(path, value) {
    const parts = splitPath(path);
    this.root = setIn(this.root, parts, value);
    this.notify([parts]);
  }

  disconnect(cid) {
    const client = this.clients.get(cid);
    if (!client) return;
    this.clients.delete(cid);
    for (const op of client.onDisconnect) {
      try { this.applyWrite(client.uid, [[op.path, op.value]]); } catch { /* 규칙에 막히면 무시 */ }
    }
  }

  client(cid) {
    const client = this.clients.get(cid);
    if (!client) throw new Error('NOT_CONNECTED');
    return client;
  }

  get(cid, path) {
    const parts = splitPath(path);
    if (!canRead(this.client(cid).uid, parts, this.root, this.now())) { this.stats.denied++; throw new DeniedError('read', path); }
    return getIn(this.root, parts);
  }

  /**
   * 비교 후 쓰기. 지금 값을 JSON 글자로 바꾼 것이 expect와 같을 때만 value를 쓴다(읽기와 쓰기 규칙은 그대로 적용).
   * 같은 순간에 다른 쓰기가 끼어들 수 없으므로(한 줄로 처리) Firebase 트랜잭션과 같은 효과를 낸다. core/util.js의 casTransaction이 쓴다.
   */
  cas(cid, path, expect, value) {
    const cur = this.get(cid, path);
    if (JSON.stringify(cur ?? null) !== expect) return { ok: false };
    this.write(cid, [[path, value]]);
    return { ok: true };
  }

  /** ops: [[경로, 값]] 목록을 전부 쓰거나 전부 거절한다. */
  write(cid, ops) { return this.applyWrite(this.client(cid).uid, ops); }

  applyWrite(uid, ops) {
    const now = this.now();
    let next = this.root;
    const list = ops.map(([path, value]) => [splitPath(path), fillServerTime(value, now), path]);
    for (const [parts, value] of list) next = setIn(next, parts, value);
    for (const [parts, , path] of list) {
      if (!canWrite(uid, parts, this.root, next, now)) { this.stats.denied++; throw new DeniedError('write', path); }
    }
    this.root = next;
    this.stats.writes++;
    this.notify(list.map(([parts]) => parts));
    return { now };
  }

  onDisconnect(cid, path, value) {
    const client = this.client(cid);
    client.onDisconnect = client.onDisconnect.filter((op) => op.path !== path);
    if (value !== undefined) client.onDisconnect.push({ path, value });
  }

  subscribe(cid, subId, path, kind, cb) {
    const client = this.client(cid);
    const parts = splitPath(path);
    if (!canRead(client.uid, parts, this.root, this.now())) { this.stats.denied++; throw new DeniedError('read', path); }
    const sub = { parts, kind, cb, seen: new Set() };
    client.subs.set(subId, sub);
    this.emit(sub);
  }

  unsubscribe(cid, subId) { this.clients.get(cid)?.subs.delete(subId); }

  notify(changed) {
    const now = this.now();
    for (const client of this.clients.values()) {
      for (const [id, sub] of client.subs) {
        if (this.revoke && !canRead(client.uid, sub.parts, this.root, now)) {   // 읽을 권한을 잃었다(허락이 끝남, 방이 지워짐): 구독을 취소하고 알린다
          client.subs.delete(id);
          this.stats.denied++;
          sub.cb({ kind: 'cancel' });
          continue;
        }
        if (changed.some((parts) => related(parts, sub.parts))) this.emit(sub);
      }
    }
  }

  emit(sub) {
    const value = getIn(this.root, sub.parts);
    if (sub.kind === 'value') { this.stats.events++; sub.cb({ kind: 'value', value }); return; }
    const keys = value && typeof value === 'object' ? Object.keys(value).sort() : [];
    for (const key of [...sub.seen]) if (!keys.includes(key)) { sub.seen.delete(key); sub.cb({ kind: 'child_removed', key }); }
    for (const key of keys) {
      if (sub.seen.has(key)) continue;
      sub.seen.add(key);
      this.stats.events++;
      sub.cb({ kind: 'child_added', key, value: value[key] });
    }
  }
}

const OPEN_UNTIL = 8640000000000000;        // 자바스크립트 날짜의 끝. autoGrant로 주는 허락은 끝나지 않는다

function related(a, b) {
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) if (a[i] !== b[i]) return false;
  return true;
}

function fillServerTime(value, now) {
  if (isServerTs(value)) return now;
  if (value === null || typeof value !== 'object') return value;
  const out = Array.isArray(value) ? [] : {};
  for (const [k, v] of Object.entries(value)) out[k] = fillServerTime(v, now);
  return out;
}
