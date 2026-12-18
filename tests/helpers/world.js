// 테스트용 가상 모임. 메모리 서버 하나에 공용 화면 1대와 폰 여러 대를 붙인다.
// 폰마다 지연과 시계 차이가 다르고, 화면 잠금(끊김)과 새로고침, 공용 화면 재시작을 흉내 낼 수 있다.

import { Sim } from '../../core/sim.js';
import { MemoryHub } from '../../core/hub-memory.js';
import { MemoryConn } from '../../core/transport-memory.js';
import { HostEngine } from '../../core/engine.js';
import { PlayerSession } from '../../core/client.js';
import { createRoom, P, unpack } from '../../core/room.js';
import { makeRng } from '../../core/rng.js';
import { GAMES } from '../../core/registry.js';

export async function drive(sim, promise, { stepMs = 20, maxMs = 120000 } = {}) {
  let done = false, value, error;
  promise.then((v) => { done = true; value = v; }, (e) => { done = true; error = e; });
  for (let t = 0; !done && t < maxMs; t += stepMs) await sim.advance(stepMs);
  if (!done) throw new Error('가상 시간 안에 끝나지 않았습니다');
  if (error) throw error;
  return value;
}

export class World {
  constructor({ seed = 1, latency = [20, 250], hostLatency = [10, 60], skewMs = 4000, cfg = {}, detectMs = 0 } = {}) {
    this.rng = makeRng(seed);
    this.sim = new Sim();
    this.hub = new MemoryHub({ now: () => this.sim.now, autoGrant: true });   // 잠금은 tests/rules.test.js와 tests/lock.test.js가 따로 본다
    this.sched = { after: (ms, fn) => this.sim.after(ms, fn), wall: () => this.sim.now, rnd: this.rng.next };
    this.opts = { latency, hostLatency, skewMs, detectMs };
    this.cfg = { engine: { confirmMs: 300, reconnectGraceMs: 1000, ...(cfg.engine || {}) }, games: cfg.games || {}, gambit: cfg.gambit || {} };
    this.phones = [];
    this.journal = [];
    this.log = [];
    this.hostBoots = 0;
  }

  lat([lo, hi]) { const base = lo + this.rng.next() * (hi - lo) * 0.6; return () => base + this.rng.next() * (hi - lo) * 0.4; }
  skew() { return Math.round((this.rng.next() * 2 - 1) * this.opts.skewMs); }

  async openRoom() {
    this.hostConn = new MemoryConn({ hub: this.hub, sim: this.sim, uid: 'HOSTUID', latency: this.lat(this.opts.hostLatency), skew: this.skew(), rnd: this.rng.next });
    this.code = await drive(this.sim, createRoom(this.hostConn, { rnd: this.rng.next }));
    await this.bootHost();
    return this.code;
  }

  /** 공용 화면을 (다시) 켠다. 이전 엔진이 있으면 버리고 저장된 기록에서 이어 간다. */
  async bootHost({ freshConn = false } = {}) {
    if (this.engine) this.engine.stop();
    if (freshConn) {
      this.hostConn.close();
      this.hostConn = new MemoryConn({ hub: this.hub, sim: this.sim, uid: 'HOSTUID', latency: this.lat(this.opts.hostLatency), skew: this.skew(), rnd: this.rng.next });
    }
    this.hostBoots++;
    this.engine = new HostEngine({ conn: this.hostConn, code: this.code, games: GAMES, cfg: this.cfg, sched: this.sched, log: (...a) => this.log.push(a.map(String).join(' ')) });
    this.engine.journal = this.journal;
    await drive(this.sim, this.engine.start());
    return this.engine;
  }

  async addPhone(name, { join = true } = {}) {
    const uid = 'U' + String(this.phones.length + 1).padStart(2, '0');
    const phone = { uid, name, conn: null, session: null, latency: this.lat(this.opts.latency), skew: this.skew(), received: { pub: [], priv: [] } };
    this.phones.push(phone);
    await this.bootPhone(phone, { name: join ? name : null });
    return phone;
  }

  /** 폰의 브라우저를 (다시) 연다. 새로고침과 같다. */
  async bootPhone(phone, { name = null } = {}) {
    if (phone.session) phone.session.stop();
    if (phone.conn) phone.conn.close();
    phone.conn = new MemoryConn({ hub: this.hub, sim: this.sim, uid: phone.uid, latency: phone.latency, skew: phone.skew, rnd: this.rng.next, detectMs: this.opts.detectMs });
    phone.session = new PlayerSession({ conn: phone.conn, code: this.code, sched: this.sched });
    const info = await drive(this.sim, phone.session.open());
    if (!info.registered && name) await drive(this.sim, phone.session.register(name));
    if (phone.session.registered) phone.session.start();
    return info;
  }

  cmd(type, payload) { return this.engine.command(type, payload); }
  get s() { return this.engine.s; }
  get pub() { return this.engine.pub; }
  phone(uid) { return this.phones.find((p) => p.uid === uid); }

  async idle(ms = 3000) { await this.sim.advance(ms); }

  /** 조용해진 뒤 모든 폰이 받은 화면 정보가 공용 화면의 기록과 같은지 확인한다. 다르면 설명을 돌려준다. */
  mismatches() {
    const out = [];
    const pubText = JSON.stringify(this.engine.buildPublic());
    for (const phone of this.phones) {
      if (!phone.session.registered || !phone.conn.online) continue;
      if (JSON.stringify(phone.session.pub) !== pubText) out.push(`${phone.uid}: 공개 정보가 다릅니다`);
      const want = JSON.stringify(this.engine.buildPrivate(phone.uid));
      if (JSON.stringify(phone.session.priv) !== want && this.s.roster[phone.uid]) out.push(`${phone.uid}: 개인 정보가 다릅니다`);
    }
    return out;
  }

  /** 서버에 실제로 저장된 값을 규칙을 거치지 않고 본다(검사용). */
  raw(path) { return path.split('/').filter(Boolean).reduce((cur, k) => (cur && cur[k] !== undefined ? cur[k] : null), this.hub.root); }
  rawPublic() { return unpack(this.raw(P.pub(this.code))); }
  rawPrivate(uid) { return unpack(this.raw(P.priv(this.code, uid))); }
  inboxSize() { return Object.keys(this.raw(P.inbox(this.code)) || {}).length; }
}
