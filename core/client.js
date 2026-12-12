// 참가자 폰 쪽 연결. 자기 화면에 필요한 것만 읽고, 누른 것은 입력함(inbox)에만 쓴다.

import { SERVER_TS, pushId } from './util.js';
import { P, unpack, isDenied } from './room.js';

export class PlayerSession {
  constructor({ conn, code, sched, onChange = () => {}, ackTimeoutMs = 8000, giveUpMs = 25000 }) {
    Object.assign(this, { conn, code, sched, onChange, ackTimeoutMs, giveUpMs });
    this.uid = null;
    this.online = false;
    this.pub = null;
    this.priv = null;
    this.registered = false;
    this.name = '';
    this.pending = new Map();     // 보낸 입력 가운데 아직 처리 결과를 못 받은 것
    this.lastAck = null;          // 가장 최근 처리 결과 { key, ok, msg, type }
    this.unsubs = [];
    this.connKey = null;
  }

  /** 로그인하고 방이 있는지, 이미 입장한 적이 있는지 확인한다. */
  async open() {
    this.uid = await this.conn.signIn();
    let meta = null;
    try { meta = await this.conn.get(P.meta(this.code)); } catch (err) { if (!isDenied(err)) throw err; }   // 공용 화면의 허락이 끝난 방은 서버가 읽기를 거절한다. 없는 방과 똑같이 다룬다
    if (!meta) return { exists: false, registered: false };
    const mine = await this.conn.get(`${P.players(this.code)}/${this.uid}`);
    this.registered = !!mine;
    this.name = mine ? mine.name : '';
    return { exists: true, registered: this.registered, name: this.name };
  }

  async register(name) {
    const clean = String(name || '').trim().slice(0, 12);
    if (!clean) throw new Error('닉네임을 입력해 주세요');
    await this.conn.set(`${P.players(this.code)}/${this.uid}`, { name: clean, joinedAt: SERVER_TS });
    this.registered = true;
    this.name = clean;
  }

  start() {
    const { conn, code, uid } = this;
    this.unsubs = [
      conn.onConnection((on) => {
        this.online = on;
        if (on) {                                   // 연결될 때마다 새 표식을 달고, 끊기면 서버가 그 표식만 지운다
          this.connKey = pushId(this.sched.wall ? this.sched.wall() : Date.now(), this.sched.rnd || Math.random);
          const path = `${P.presence(code)}/${uid}/${this.connKey}`;
          conn.onDisconnectSet(path, null);
          conn.set(path, { at: SERVER_TS }).catch(() => {});
        }
        this.onChange();
      }),
      conn.onValue(P.pub(code), (node) => { this.pub = unpack(node); this.onChange(); }),
      conn.onValue(P.priv(code, uid), (node) => { this.priv = unpack(node); this.readAcks(); this.onChange(); }),
    ];
  }

  stop() { for (const off of this.unsubs) off(); this.unsubs = []; }

  /** 입력을 보낸다. 보낸 사람과 서버 시각은 전송 계층과 규칙이 강제한다. */
  send(type, payload) {
    const { key, done } = this.conn.push(P.inbox(this.code), { uid: this.uid, type, at: SERVER_TS, j: JSON.stringify(payload ?? null) });
    const item = { key, type, slow: false };
    this.pending.set(key, item);
    const slowTimer = this.sched.after(this.ackTimeoutMs, () => { if (this.pending.has(key)) { item.slow = true; this.onChange(); } });
    const giveUp = () => {                               // 연결돼 있는데도 한참 답이 없으면 화면이 묶이지 않게 놓아준다
      if (!this.pending.has(key)) return;
      if (!this.online) { item.cancel2 = this.sched.after(this.giveUpMs, giveUp); return; }
      this.pending.delete(key);
      this.lastAck = { key, ok: false, msg: '응답이 없어 취소했습니다. 다시 눌러 주세요', type };
      this.onChange();
    };
    item.cancel2 = this.sched.after(this.giveUpMs, giveUp);
    item.cancel = () => { slowTimer(); if (item.cancel2) item.cancel2(); };
    done.catch((err) => {
      if (!this.pending.delete(key)) return;
      item.cancel();
      this.lastAck = { key, ok: false, msg: err && err.code === 'PERMISSION_DENIED' ? '보낼 수 없는 입력입니다' : '전송에 실패했습니다', type };
      this.onChange();
    });
    this.onChange();
    return key;
  }

  sendGame(action) {
    const gid = this.pub && this.pub.game ? this.pub.game.gid : null;
    return this.send('g', { gid, a: action });
  }

  readAcks() {
    for (const ack of (this.priv && this.priv.acks) || []) {
      const item = this.pending.get(ack.k);
      if (!item) continue;
      this.pending.delete(ack.k);
      if (item.cancel) item.cancel();
      this.lastAck = { key: ack.k, ok: ack.ok, msg: ack.m, type: item.type, bad: !!ack.b };
    }
  }

  get busy() { return this.pending.size > 0; }
  get slow() { return [...this.pending.values()].some((p) => p.slow); }
  get inRoster() { return !!(this.pub && this.pub.roster.some((r) => r.id === this.uid)); }
}
