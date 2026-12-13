// 로컬 시험 서버(server/relay.js)용 전송 계층. 브라우저에서만 쓴다.
// Firebase 어댑터와 같은 기능 목록을 가진다. 끊기면 스스로 다시 붙고, 확인받지 못한 쓰기는 다시 보낸다.

import { clone, pushId, casTransaction } from './util.js';

/**
 * 이벤트 통로 하나를 접속자 여러 개가 함께 쓰게 해 준다(연습 상대 화면처럼 한 페이지가 접속자를 여러 개 만들 때).
 * 브라우저는 같은 서버로 여는 통로 수를 6개쯤으로 제한하므로, 접속자마다 통로를 따로 열면 일곱 번째부터 멈춘다.
 */
export class RelayMux {
  constructor({ base = '' } = {}) {
    this.base = base;
    this.id = 'm' + pushId(Date.now()).replace(/[^A-Za-z0-9]/g, 'x');
    this.es = null;
    this.ready = false;
    this.opening = null;
    this.conns = new Map();           // 접속 번호 → RelayConn
  }

  open() {
    if (this.ready) return Promise.resolve();
    if (this.opening) return this.opening;
    this.opening = new Promise((resolve, reject) => {
      this.id = 'm' + pushId(Date.now()).replace(/[^A-Za-z0-9]/g, 'x');      // 다시 열 때는 새 번호로
      const es = new EventSource(`${this.base}/api/stream?mux=${encodeURIComponent(this.id)}`);
      this.es = es;
      es.onopen = () => { this.ready = true; resolve(); };
      es.onmessage = (m) => { const ev = JSON.parse(m.data); const conn = this.conns.get(ev.cid); if (conn) conn.deliver(ev); };
      es.onerror = () => {
        reject(new Error('STREAM'));
        if (this.es !== es) return;
        es.close(); this.es = null; this.ready = false;
        const all = [...this.conns.values()];
        this.conns.clear();
        for (const conn of all) conn.drop();                                 // 서버는 이미 모두 끊긴 것으로 처리했다
      };
    }).finally(() => { this.opening = null; });
    return this.opening;
  }
}

export class RelayConn {
  constructor({ base = '', storageKey = 'gambit.uid', mux = null } = {}) {
    Object.assign(this, { base, storageKey, mux });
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

  // ----- 관리자 화면 전용(실제 서버의 구글 로그인 대신) -----
  // 시험 서버를 --lock으로 켜면 관리자 열쇠가 나온다. 그 열쇠를 내면 서버가 이 접속자를 관리자로 적는다.
  async adminUser() {
    let key = null;
    try { key = sessionStorage.getItem('gambit.admin.key'); } catch { /* 저장이 막힌 브라우저 */ }
    return key ? this.adminSignIn(key).catch(() => null) : null;
  }

  async adminSignIn(key) {
    if (!key) throw Object.assign(new Error('시험 서버에서는 서버를 켤 때 나온 관리자 주소(admin.html?key=…)로 엽니다'), { code: 'relay/need-key' });
    await this.signIn();
    await this.post('/api/admin', { cid: this.cid, key });
    try { sessionStorage.setItem('gambit.admin.key', key); } catch { /* 무시 */ }
    return { uid: this.uid, name: '시험 서버 관리자' };
  }

  async adminSignOut() { try { sessionStorage.removeItem('gambit.admin.key'); } catch { /* 무시 */ } }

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
      if (this.mux) await this.mux.open();
      const t0 = Date.now();
      const hello = await this.post('/api/connect', this.mux ? { uid: this.uid, mux: this.mux.id } : { uid: this.uid });
      this.offset = hello.now - (t0 + Date.now()) / 2;
      this.cid = hello.cid;
      if (this.mux) this.mux.conns.set(this.cid, this);
      else await new Promise((resolve, reject) => {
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
    if (this.mux && this.cid) {                                              // 함께 쓰는 통로는 그대로 두고 이 접속자만 뗀다
      const had = this.mux.conns.delete(this.cid);
      if (had && this.mux.ready) this.post('/api/disconnect', { cid: this.cid }).catch(() => {});
    }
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

  /** 트랜잭션: 읽고, fn으로 정하고, 그사이 바뀌지 않았을 때만 쓴다(core/util.js의 casTransaction). 끊겨 있으면 실패한다. */
  transaction(path, fn) {
    return casTransaction({
      get: (p) => this.get(p),
      cas: (p, expect, value) => { if (!this.online) throw new Error('OFFLINE'); return this.op({ op: 'cas', path: p, expect, value }); },
    }, path, fn);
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
    if (ev.kind === 'cancel') {                                // 서버가 구독을 취소했다(읽을 권한을 잃음). Firebase처럼 다시 붙지 않는다
      this.subs.delete(ev.sub);
      if (sub.onError) sub.onError(Object.assign(new Error(`PERMISSION_DENIED: 구독이 취소되었습니다 ${sub.path}`), { code: 'PERMISSION_DENIED' }));
      return;
    }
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
