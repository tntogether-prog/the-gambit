// 메모리 서버. Firebase 실시간 DB 가운데 이 앱이 쓰는 부분만 같은 방식으로 흉내 낸다.
//  - 경로 나무, 여러 경로를 한 번에 쓰는 원자적 쓰기, 서버 시각 채우기
//  - 읽기·쓰기 규칙(core/policy.js), 구독(value, child_added), 끊길 때 실행할 쓰기
// 자동 테스트(가상 시계)와 로컬 시험 서버(실제 시계)가 함께 쓴다.

import { getIn, setIn, splitPath, isServerTs } from './util.js';
import { canRead, canWrite } from './policy.js';

export class DeniedError extends Error {
  constructor(what, path) { super(`PERMISSION_DENIED: ${what} ${path}`); this.code = 'PERMISSION_DENIED'; }
}

export class MemoryHub {
  constructor({ now = () => Date.now() } = {}) {
    this.now = now;
    this.root = null;
    this.clients = new Map();
    this.nextCid = 1;
    this.stats = { writes: 0, denied: 0, events: 0 };
  }

  connect(uid) {
    const cid = 'c' + this.nextCid++;
    this.clients.set(cid, { uid, subs: new Map(), onDisconnect: [] });
    return cid;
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
    if (!canRead(this.client(cid).uid, parts, this.root)) { this.stats.denied++; throw new DeniedError('read', path); }
    return getIn(this.root, parts);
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
    if (!canRead(client.uid, parts, this.root)) { this.stats.denied++; throw new DeniedError('read', path); }
    const sub = { parts, kind, cb, seen: new Set() };
    client.subs.set(subId, sub);
    this.emit(sub);
  }

  unsubscribe(cid, subId) { this.clients.get(cid)?.subs.delete(subId); }

  notify(changed) {
    for (const client of this.clients.values()) {
      for (const sub of client.subs.values()) {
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
