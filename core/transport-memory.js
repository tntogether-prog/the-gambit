// 메모리 전송 계층. 한 프로그램 안에서 가상 접속자를 만든다.
// 지연, 끊김, 시계 차이, "보냈는데 확인을 못 받아 다시 보내는" 상황까지 일부러 넣을 수 있다.
// Firebase 어댑터(transport-firebase.js)와 같은 기능 목록을 가진다.

import { clone, pushId, casTransaction } from './util.js';

export class MemoryConn {
  constructor({ hub, sim, uid, latency = () => 0, skew = 0, rnd = Math.random, detectMs = 0 }) {
    Object.assign(this, { hub, sim, uid, latency, skew, rnd, detectMs });
    this.cid = null;
    this.online = false;
    this.wanted = true;          // 쓰는 쪽이 원하는 연결 상태
    this.offset = 0;
    this.subs = new Map();
    this.nextSub = 1;
    this.outbox = [];            // 아직 확인받지 못한 쓰기
    this.onDisc = [];
    this.connListeners = new Set();
    this.lastUp = 0;
    this.lastDown = 0;
    this.epoch = 0;              // 연결이 바뀔 때마다 올라간다. 예전 연결의 응답을 버리는 데 쓴다.
    this.stats = { sent: 0, resent: 0, received: 0 };
  }

  local() { return this.sim.now + this.skew; }
  serverNow() { return this.local() + this.offset; }

  async signIn() {
    if (!this.online) await this.connect();
    return this.uid;
  }

  connect() {
    this.wanted = true;
    if (this.online || this.connecting) return this.connecting || Promise.resolve();
    const epoch = ++this.epoch;
    const sentAt = this.local();
    this.connecting = new Promise((resolve) => {
      this.up(() => {
        if (epoch !== this.epoch || !this.wanted) return resolve();
        const cid = this.hub.connect(this.uid);
        const serverTime = this.hub.now();
        this.down(epoch, () => {
          this.cid = cid;
          this.online = true;
          this.connecting = null;
          // 로컬 중계 서버와 같은 왕복 중간값. 수신 시각만 빼면 대칭 50ms 지연에서도
          // 공용 시계가 50ms 느려져, 이미 서버에 닿은 준비를 마감 뒤로 잘못 판정한다.
          this.offset = serverTime - (sentAt + this.local()) / 2;
          for (const op of this.onDisc) this.sendOnDisconnect(op);
          for (const [id, sub] of this.subs) this.sendSubscribe(id, sub);
          const resend = this.outbox.splice(0);
          this.stats.resent += resend.filter((w) => w.tried).length;
          for (const w of resend) this.sendWrite(w);
          for (const cb of this.connListeners) cb(true);
          resolve();
        }, () => { this.hub.disconnect(cid); resolve(); });
      });
    });
    return this.connecting;
  }

  /** 화면 잠금이나 와이파이 끊김을 흉내 낸다. */
  setOffline(flag) {
    if (flag) {
      this.wanted = false;
      const cid = this.cid;
      this.epoch++;
      this.cid = null;
      this.connecting = null;
      if (this.online) { this.online = false; for (const cb of this.connListeners) cb(false); }
      if (cid) this.sim.after(this.detectMs, () => this.hub.disconnect(cid));
    } else if (!this.online) {
      this.connect();
    }
  }

  onConnection(cb) {
    this.connListeners.add(cb);
    cb(this.online);
    return () => this.connListeners.delete(cb);
  }

  // ----- 가상 통신선: 보낸 순서가 뒤바뀌지 않는다 -----
  up(fn) {
    const at = Math.max(this.lastUp, this.sim.now + this.latency());
    this.lastUp = at;
    this.sim.at(at, fn);
  }

  down(epoch, fn, lost) {
    const at = Math.max(this.lastDown, this.sim.now + this.latency());
    this.lastDown = at;
    this.sim.at(at, () => { if (epoch === this.epoch) fn(); else if (lost) lost(); });
  }

  // ----- 읽기 -----
  get(path) {
    return new Promise((resolve, reject) => {
      const epoch = this.epoch;
      if (!this.online) return reject(new Error('OFFLINE'));
      this.up(() => {
        if (epoch !== this.epoch) return reject(new Error('OFFLINE'));
        let value, error;
        try { value = clone(this.hub.get(this.cid, path)); } catch (e) { error = e; }
        this.down(epoch, () => (error ? reject(error) : resolve(value)), () => reject(new Error('OFFLINE')));
      });
    });
  }

  // ----- 쓰기: 끊겨 있으면 쌓아 두었다가 다시 붙으면 보낸다 -----
  set(path, value) { return this.update({ [path]: value }); }

  update(map) {
    const write = { ops: Object.entries(map).map(([p, v]) => [p, clone(v)]), tried: false };
    write.done = new Promise((resolve, reject) => { write.resolve = resolve; write.reject = reject; });
    write.done.catch(() => {});
    if (this.online) this.sendWrite(write); else this.outbox.push(write);
    return write.done;
  }

  /** 트랜잭션: 읽고, fn으로 정하고, 그사이 바뀌지 않았을 때만 쓴다(core/util.js의 casTransaction). 끊겨 있으면 실패한다. */
  transaction(path, fn) {
    return casTransaction({ get: (p) => this.get(p), cas: (p, expect, value) => this.casOnce(p, expect, value) }, path, fn);
  }

  casOnce(path, expect, value) {
    return new Promise((resolve, reject) => {
      const epoch = this.epoch;
      if (!this.online) return reject(new Error('OFFLINE'));
      this.up(() => {
        if (epoch !== this.epoch) return reject(new Error('OFFLINE'));
        let r, error;
        try { r = this.hub.cas(this.cid, path, expect, clone(value)); } catch (e) { error = e; }
        this.down(epoch, () => (error ? reject(error) : resolve(r)), () => reject(new Error('OFFLINE')));
      });
    });
  }

  push(path, value) {
    const key = pushId(this.local(), this.rnd);
    return { key, done: this.set(`${path}/${key}`, value) };
  }

  sendWrite(write) {
    const epoch = this.epoch;
    write.tried = true;
    this.stats.sent++;
    this.outbox.push(write);
    this.up(() => {
      if (epoch !== this.epoch) return;                       // 가는 도중 끊김: 다시 붙으면 재전송
      let error = null;
      try { this.hub.write(this.cid, write.ops); } catch (e) { error = e; }
      this.down(epoch, () => {
        const i = this.outbox.indexOf(write);
        if (i >= 0) this.outbox.splice(i, 1);
        if (error) write.reject(error); else write.resolve();
      });                                                     // 확인이 오는 도중 끊기면 outbox에 남아 재전송된다
    });
  }

  onDisconnectSet(path, value) {
    const op = { path, value: clone(value) };
    this.onDisc = this.onDisc.filter((o) => o.path !== path);
    this.onDisc.push(op);
    if (this.online) this.sendOnDisconnect(op);
    return Promise.resolve();
  }

  sendOnDisconnect(op) {
    const epoch = this.epoch;
    this.up(() => { if (epoch === this.epoch) { try { this.hub.onDisconnect(this.cid, op.path, op.value); } catch { /* 무시 */ } } });
  }

  // ----- 구독 -----
  onValue(path, cb, onError) { return this.addSub({ path, kind: 'value', cb, onError, last: undefined }); }
  onChildAdded(path, cb, onError) { return this.addSub({ path, kind: 'child_added', cb, onError, seen: new Set() }); }

  addSub(sub) {
    const id = 's' + this.nextSub++;
    this.subs.set(id, sub);
    if (this.online) this.sendSubscribe(id, sub);
    return () => {
      this.subs.delete(id);
      const cid = this.cid;
      if (cid) this.up(() => this.hub.unsubscribe(cid, id));
    };
  }

  sendSubscribe(id, sub) {
    const epoch = this.epoch;
    this.up(() => {
      if (epoch !== this.epoch) return;
      try {
        this.hub.subscribe(this.cid, id, sub.path, sub.kind, (ev) => {
          const event = clone(ev);
          this.down(epoch, () => this.deliver(id, event));
        });
      } catch (e) {
        this.down(epoch, () => { if (this.subs.get(id) === sub && sub.onError) sub.onError(e); });
      }
    });
  }

  deliver(id, ev) {
    const sub = this.subs.get(id);
    if (!sub) return;
    if (ev.kind === 'cancel') {                                // 서버가 구독을 취소했다(읽을 권한을 잃음). Firebase처럼 다시 붙지 않는다
      this.subs.delete(id);
      if (sub.onError) sub.onError(cancelled(sub.path));
      return;
    }
    this.stats.received++;
    if (sub.kind === 'value') {
      const text = JSON.stringify(ev.value);
      if (text === sub.last) return;                           // 값이 같으면 다시 알리지 않는다
      sub.last = text;
      sub.cb(ev.value);
    } else if (ev.kind === 'child_removed') {
      sub.seen.delete(ev.key);                                 // 지워진 뒤 같은 키가 다시 생기면 다시 알린다
    } else {
      if (sub.seen.has(ev.key)) return;
      sub.seen.add(ev.key);
      sub.cb(ev.key, ev.value);
    }
  }

  close() { this.setOffline(true); this.subs.clear(); this.connListeners.clear(); }
}

/** 구독이 취소됐을 때 넘기는 오류. Firebase의 취소 오류처럼 code가 PERMISSION_DENIED다. */
export function cancelled(path) {
  return Object.assign(new Error(`PERMISSION_DENIED: 구독이 취소되었습니다 ${path}`), { code: 'PERMISSION_DENIED' });
}
