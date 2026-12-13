// 참가자 폰 쪽 연결. 자기 화면에 필요한 것만 읽고, 누른 것은 입력함(inbox)에만 쓴다.
// 방이 닫히면(공용 화면의 허락이 끝남, 관리자가 끊음, 방이 지워짐) closed에 까닭을 적고 구독을 모두 끊는다(GPT 검수 A2, B3).
// 알아채는 길은 넷이다. 서버가 구독을 취소함, 공개 내용이 사라짐, 공개 내용에 적힌 허락 끝 시각(until)이 지남,
// 그리고 checkMs(30초)마다 방 정보를 한 번 읽어 봄. 실제 Firebase가 허락이 끝난 구독을 언제 취소하는지는
// 설명서에 없어서(시간이 지나 끝나는 경우는 특히) 앞의 하나에만 기대지 않는다.

import { SERVER_TS, pushId } from './util.js';
import { P, unpack, isDenied } from './room.js';

export class PlayerSession {
  constructor({ conn, code, sched, onChange = () => {}, ackTimeoutMs = 8000, giveUpMs = 25000, checkMs = 30000 }) {
    Object.assign(this, { conn, code, sched, onChange, ackTimeoutMs, giveUpMs, checkMs });
    this.closed = null;           // 방이 닫힌 까닭: 'ended'(허락 끝 시각이 지남) | 'gone'(방이 없음) | 'denied'(서버가 거절함)
    this.timers = { check: null, end: null };
    this.endAt = null;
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
      conn.onValue(P.pub(code), (node) => {
        const had = !!this.pub;
        this.pub = unpack(node);
        if (had && !this.pub) this.verify();          // 공개 내용이 사라졌다: 방이 지워졌는지 확인한다
        this.watchEnd();
        this.onChange();
      }, () => this.close('denied')),
      conn.onValue(P.priv(code, uid), (node) => { this.priv = unpack(node); this.readAcks(); this.onChange(); }, () => this.close('denied')),
    ];
    this.scheduleCheck();
  }

  stop() {
    for (const off of this.unsubs) off();
    this.unsubs = [];
    for (const k of Object.keys(this.timers)) { if (this.timers[k]) this.timers[k](); this.timers[k] = null; }
  }

  /** 방이 닫혔다. 구독과 확인을 멈추고, 답을 기다리던 입력도 놓아준다. */
  close(reason) {
    if (this.closed) return;
    this.closed = reason;
    this.stop();
    for (const item of this.pending.values()) if (item.cancel) item.cancel();
    this.pending.clear();
    this.onChange();
  }

  /** 방이 아직 열려 있는지 방 정보를 한 번 읽어 확인한다. 없으면 'gone', 거절되면 'denied'로 닫는다. 통신 오류는 넘어간다. */
  async verify() {
    if (this.closed || !this.online) return;
    try {
      const meta = await this.conn.get(P.meta(this.code));
      if (!meta) this.close('gone');
    } catch (err) {
      if (isDenied(err)) this.close('denied');
    }
  }

  scheduleCheck() {
    if (this.closed || !this.checkMs) return;
    this.timers.check = this.sched.after(this.checkMs, () => { this.timers.check = null; this.verify().finally(() => this.scheduleCheck()); });
  }

  /** 공개 내용에 적힌 허락 끝 시각(until)에 맞춰 닫기를 걸어 둔다. 새 허락으로 시각이 바뀌면 다시 건다. */
  watchEnd() {
    const until = this.pub && typeof this.pub.until === 'number' ? this.pub.until : null;
    if (until === this.endAt) return;
    this.endAt = until;
    if (this.timers.end) { this.timers.end(); this.timers.end = null; }
    if (until === null) return;
    const wait = until - this.conn.serverNow();
    if (wait > 7 * 86400000) return;                  // 아주 먼 시각(잠금 없는 시험 서버)은 걸지 않는다
    this.timers.end = this.sched.after(Math.max(0, wait) + 1000, () => { this.timers.end = null; if (this.endAt === until) this.close('ended'); });
  }

  /** 입력을 보낸다. 보낸 사람과 서버 시각은 전송 계층과 규칙이 강제한다. */
  send(type, payload) {
    if (this.closed) return null;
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
      if (isDenied(err)) this.verify();                // 입력함에 쓰기가 거절됐다: 방이 닫혔을 수 있다
      if (!this.pending.delete(key)) return;
      item.cancel();
      this.lastAck = { key, ok: false, msg: isDenied(err) ? '보낼 수 없는 입력입니다' : '전송에 실패했습니다', type };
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
