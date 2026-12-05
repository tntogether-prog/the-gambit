// 로컬 시험 서버(server/relay.js)용 전송 계층. 브라우저에서만 쓴다.
// Firebase 어댑터와 같은 기능 목록을 가진다. 끊기면 스스로 다시 붙고, 확인받지 못한 쓰기는 다시 보낸다.

import { clone, pushId } from './util.js';

export class RelayConn {
  constructor({ base = '', storageKey = 'gambit.uid' } = {}) {
    Object.assign(this, { base, storageKey });
    this.uid = null;
    this.cid = null;
    this.es = null;
    this.online = false;
    this.wanted = true;
    this.offset = 0;
    this.subs = new Map();
    this.nextSub = 1;
    this.outbox = [];
    this.onDisc = [];
    this.connListeners = new Set();
    this.pumping = false;
    this.retry = 0;
  }

  serverNow() { return Date.now() + this.offset; }

  async signIn() {
    if (!this.uid) {
      let uid = null;
      try { uid = localStorage.getItem(this.storageKey); } catch { /* 저장이 막힌 브라우저 */ }
      if (!uid) { uid = 'r' + pushId(Date.now()).replace(/[^A-Za-z0-9]/g, 'x'); try { localStorage.setItem(this.storageKey, uid); } catch { /* 무시 */ } }
      this.uid = uid;
    }
    if (!this.online) await this.connect();
    return this.uid;
  }

  async post(path, body) {
    const res = await fetch(this.base + path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => ({}));
    if (res.status === 403) throw Object.assign(new Error('PERMISSION_DENIED'), { code: 'PERMISSION_DENIED' });
    if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
    return data;
  }

  op(body) { return this.post('/api/op', { cid: this.cid, ...body }); }

  connect() {
    this.wanted = true;
    if (this.online) return Promise.resolve();
    if (this.connecting) return this.connecting;
    this.connecting = (async () => {
      const t0 = Date.now();
      const hello = await this.post('/api/connect', { uid: this.uid });
      this.offset = hello.now - (t0 + Date.now()) / 2;
      this.cid = hello.cid;
      await new Promise((resolve, reject) => {
        const es = new EventSource(`${this.base}/api/stream?cid=${encodeURIComponent(this.cid)}`);
        this.es = es;
        es.onopen = () => resolve();
        es.onmessage = (m) => this.deliver(JSON.parse(m.data));
        es.onerror = () => { reject(new Error('STREAM')); if (this.es === es) this.drop(); };
      });
      this.online = true;
      this.retry = 0;
      for (const op of this.onDisc) this.op({ op: 'ondisc', path: op.path, value: op.value }).catch(() => {});
      for (const [id, sub] of this.subs) this.sendSub(id, sub);
      for (const cb of this.connListeners) cb(true);
      this.pump();
    })().finally(() => { this.connecting = null; });
    this.connecting.catch(() => this.drop());
    return this.connecting;
  }

  /** 연결이 끊겼다. 원하는 상태가 "연결"이면 조금 뒤에 다시 붙는다. */
  drop() {
    if (this.es) { this.es.close(); this.es = null; }
    this.cid = null;
    if (this.online) { this.online = false; for (const cb of this.connListeners) cb(false); }
    if (!this.wanted || this.retryTimer) return;
    const wait = Math.min(5000, 500 * 2 ** this.retry++);
    this.retryTimer = setTimeout(() => { this.retryTimer = null; if (this.wanted && !this.online) this.connect().catch(() => {}); }, wait);
  }

  setOffline(flag) {
    if (flag) { this.wanted = false; clearTimeout(this.retryTimer); this.retryTimer = null; this.drop(); }
    else if (!this.online) { this.wanted = true; this.connect().catch(() => {}); }
  }

  onConnection(cb) { this.connListeners.add(cb); cb(this.online); return () => this.connListeners.delete(cb); }

  async get(path) {
    if (!this.online) throw new Error('OFFLINE');
    return (await this.op({ op: 'get', path })).value ?? null;
  }

  set(path, value) { return this.update({ [path]: value }); }

  update(map) {
    const write = { ops: Object.entries(map).map(([p, v]) => [p, clone(v)]) };
    write.done = new Promise((resolve, reject) => { write.resolve = resolve; write.reject = reject; });
    write.done.catch(() => {});
    this.outbox.push(write);
    this.pump();
    return write.done;
  }

  push(path, value) {
    const key = pushId(Date.now());
    return { key, done: this.set(`${path}/${key}`, value) };
  }

  /** 쌓인 쓰기를 순서대로 하나씩 보낸다. 통신 오류면 멈추고, 다시 붙은 뒤 같은 것부터 다시 보낸다. */
  pump() {
    if (this.pumping || !this.online) return;
    this.pumping = true;
    (async () => {
      while (this.online && this.outbox.length) {
        const write = this.outbox[0];
        try {
          await this.op({ op: 'write', ops: write.ops });
          this.outbox.shift();
          write.resolve();
        } catch (err) {
          if (err.code === 'PERMISSION_DENIED') { this.outbox.shift(); write.reject(err); } else { this.drop(); break; }
        }
      }
      this.pumping = false;
    })();
  }

  onDisconnectSet(path, value) {
    const op = { path, value: clone(value) };
    this.onDisc = this.onDisc.filter((o) => o.path !== path).slice(-8);
    this.onDisc.push(op);
    return this.online ? this.op({ op: 'ondisc', path, value: op.value }).catch(() => {}) : Promise.resolve();
  }

  onValue(path, cb, onError) { return this.addSub({ path, kind: 'value', cb, onError, last: undefined }); }
  onChildAdded(path, cb, onError) { return this.addSub({ path, kind: 'child_added', cb, onError, seen: new Set() }); }

  addSub(sub) {
    const id = 's' + this.nextSub++;
    this.subs.set(id, sub);
    if (this.online) this.sendSub(id, sub);
    return () => { this.subs.delete(id); if (this.online) this.op({ op: 'unsub', id }).catch(() => {}); };
  }

  sendSub(id, sub) {
    this.op({ op: 'sub', id, path: sub.path, kind: sub.kind }).catch((err) => {
      if (err.code === 'PERMISSION_DENIED') { if (sub.onError) sub.onError(err); } else this.drop();
    });
  }

  deliver(ev) {
    const sub = this.subs.get(ev.sub);
    if (!sub) return;
    if (sub.kind === 'value') {
      const text = JSON.stringify(ev.value ?? null);
      if (text === sub.last) return;
      sub.last = text;
      sub.cb(ev.value ?? null);
    } else if (ev.kind === 'child_removed') sub.seen.delete(ev.key);
    else if (!sub.seen.has(ev.key)) { sub.seen.add(ev.key); sub.cb(ev.key, ev.value); }
  }

  close() { this.setOffline(true); this.subs.clear(); this.connListeners.clear(); }
}
