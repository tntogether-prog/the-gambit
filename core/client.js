// 참가자 폰 쪽 연결. 자기 화면에 필요한 것만 읽고, 누른 것은 입력함(inbox)에만 쓴다.
// 방이 닫히면(공용 화면의 허락이 끝남, 관리자가 끊음, 방이 지워짐) closed에 까닭을 적고 구독을 모두 끊는다(GPT 검수 A2, B3).
// 알아채는 길은 넷이다. 서버가 구독을 취소함, 공개 내용이 사라짐, 공개 내용에 적힌 허락 끝 시각(until)이 지남,
// 그리고 checkMs(30초)마다 방 정보를 한 번 읽어 봄. 실제 Firebase가 허락이 끝난 구독을 언제 취소하는지는
// 설명서에 없어서(시간이 지나 끝나는 경우는 특히) 앞의 하나에만 기대지 않는다.
//
// 재검수(G-1213-190330)에서 고친 것:
//  - R4: 폰이 아는 허락 끝 시각(until)은 늦게 바뀔 수 있다(공용 화면이 새 허락을 받았는데 새 공개 내용이 아직 안 옴).
//    그래서 시각이 지나도 바로 닫지 않고 방 정보를 한 번 읽어 확인한다. 서버 규칙상 방 정보(meta)는 공용 화면의 허락이
//    살아 있을 때만 읽히므로, 읽히면 허락이 이어진 것이고 거절되면 정말 끝난 것이다. 오프라인이면 다시 붙을 때 확인한다.
//  - R6: 방을 지우고 같은 코드로 새 방을 만들면 방 정보가 다시 생긴다. 처음 들어올 때 본 방을 만든 시각(meta.createdAt)을
//    기억해 두고, 확인할 때마다 같은지 본다. 다르면 예전 방이 지워진 것이다. 연결이 끊겼다 다시 붙을 때도 바로 확인한다.
//    구독이 거절됐을 때도 방 정보를 한 번 읽어, 방이 없으면 "지워졌습니다"로 안내한다.

import { admissionMessage } from './roster.js';
import { SERVER_TS, pushId } from './util.js';
import { P, unpack, isDenied } from './room.js';

export class PlayerSession {
  constructor({ conn, code, sched, onChange = () => {}, ackTimeoutMs = 8000, giveUpMs = 25000, checkMs = 30000 }) {
    Object.assign(this, { conn, code, sched, onChange, ackTimeoutMs, giveUpMs, checkMs });
    this.closed = null;           // 방이 닫힌 까닭: 'ended'(허락 끝 시각이 지남) | 'gone'(방이 없음) | 'denied'(서버가 거절함)
    this.timers = { check: null, end: null };
    this.endAt = null;
    this.endPending = false;      // 허락 끝 시각이 지났는데 아직 서버에 확인하지 못함(오프라인 등). 다시 붙으면 확인한다
    this.createdAt = null;        // 처음 들어올 때 본 방을 만든 시각. 같은 코드로 새로 만든 방과 구별한다(R6)
    this.wasOnline = false;
    this.losing = false;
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
    this.createdAt = typeof meta.createdAt === 'number' ? meta.createdAt : null;
    const [mine, node] = await Promise.all([
      this.conn.get(`${P.players(this.code)}/${this.uid}`), this.conn.get(P.pub(this.code)),
    ]);
    const pub = unpack(node);
    if (admissionMessage(pub, null, this.uid)) {
      this.pub = pub;
      if (mine) this.priv = unpack(await this.conn.get(P.priv(this.code, this.uid)));
      return { exists: true, registered: false, blocked: this.blocked };
    }
    this.registered = !!mine;
    this.name = mine ? mine.name : '';
    return { exists: true, registered: this.registered, name: this.name };
  }

  get blocked() { return admissionMessage(this.pub, this.priv, this.uid); }

  async register(name) {
    if (this.blocked) throw new Error(this.blocked);
    // 이름을 입력하는 동안 이미 시작했을 수도 있다. 이 조회와 쓰기 사이의 경합은 엔진이 막는다.
    const pub = unpack(await this.conn.get(P.pub(this.code)));
    if (admissionMessage(pub, this.priv, this.uid)) {
      this.pub = pub;
      throw new Error(this.blocked);
    }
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
          this.markConnected(path, this.connKey);
          if (this.wasOnline) this.verify();        // 끊긴 동안 방이 닫히거나 지워지고 새로 생겼을 수 있다(R4, R6)
          this.wasOnline = true;
        }
        this.onChange();
      }),
      conn.onValue(P.pub(code), (node) => {
        const had = !!this.pub;
        this.pub = unpack(node);
        if (had && !this.pub) this.verify();          // 공개 내용이 사라졌다: 방이 지워졌는지 확인한다
        this.watchEnd();
        this.onChange();
      }, () => this.lost()),
      conn.onValue(P.priv(code, uid), (node) => { this.priv = unpack(node); this.readAcks(); this.onChange(); }, () => this.lost()),
    ];
    this.scheduleCheck();
  }

  // 복귀는 통신이 열렸다는 신호만으로 세지 않는다. 현재 경기의 공개·개인
  // 기록을 모두 읽고 종료 시 삭제도 예약한 뒤 이 연결 하나만 표시한다.
  async markConnected(path, key) {
    const current = () => this.online && !this.closed && key === this.connKey;
    try {
      const [pub, priv] = await Promise.all([
        this.conn.get(P.pub(this.code)), this.conn.get(P.priv(this.code, this.uid)),
        this.conn.onDisconnectSet(path, null),
      ]);
      if (!current()) return;
      const view = unpack(pub);
      if (view?.phase === 'play' && view.game.players.includes(this.uid) && unpack(priv)?.gid !== view.game.gid) {
        throw new Error('경기 정보 갱신 중');
      }
      await this.conn.set(path, { at: SERVER_TS });
      // 연결을 잃기 직전 쓰기가 재전송되면 이전 탭 표식을 남기지 않는다.
      if (!current()) await this.conn.set(path, null);
    } catch (err) {
      if (current() && !isDenied(err)) this.sched.after(1000, () => { if (current()) this.markConnected(path, key); });
    }
  }

  stop() {
    this.connKey = null;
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

  /** 처음 들어온 방과 다른 방이면(지워졌거나, 지워진 뒤 같은 코드로 새로 만들어짐) 참. */
  isOtherRoom(meta) {
    return !meta || (this.createdAt !== null && meta.createdAt !== this.createdAt);
  }

  /**
   * 방이 아직 열려 있는지 방 정보를 한 번 읽어 확인한다. 없거나 다른 방이면 'gone', 거절되면 'denied'(허락 끝 시각이 지나
   * 확인하던 중이면 'ended')로 닫는다. 결과: 'open' | 'closed' | 'skip'(오프라인이라 묻지 않음) | 'error'(통신 오류, 넘어감).
   * 실제 Firebase의 get()은 서버에 닿지 못하면 기기에 남은 값을 줄 수 있어서 오프라인일 때는 묻지 않고, 읽는 사이 연결이 바뀐 답도 버린다('skip').
   */
  async verify() {
    if (this.closed) return 'closed';
    if (!this.online) return 'skip';
    const conn = this.connKey;                       // 이 연결에서 물은 것인지 확인하려고(재검수 3차 R4 메모)
    try {
      const meta = await this.conn.get(P.meta(this.code));
      if (this.closed) return 'closed';
      // 읽는 사이 연결이 끊겼거나 다시 붙었으면 그 답은 기기에 남은 값일 수 있어 믿지 않는다. 확인하지 못한 것으로 두면
      // 끝 시각이 지났다는 표시(endPending)도 그대로 남아, 다시 붙을 때 확인한다.
      if (!this.online || this.connKey !== conn) return 'skip';
      if (this.isOtherRoom(meta)) { this.close('gone'); return 'closed'; }
      this.endPending = false;                       // 방 정보는 공용 화면의 허락이 살아 있을 때만 읽힌다: 허락이 이어졌다
      return 'open';
    } catch (err) {
      if (this.closed) return 'closed';
      // 거절도 이 연결에서 물은 것만 믿는다. 끊기기 전 연결의 늦은 거절이 다시 붙은 뒤에 오면, 새 연결에서 이미 방이 열려 있다고
      // 확인했어도 폰을 닫아 버리기 때문이다(ChatGPT 4차 R4a). 정말 끝났으면 다시 붙을 때 하는 확인이 닫는다.
      if (!this.online || this.connKey !== conn) return 'skip';
      if (isDenied(err)) { this.close(this.endPending ? 'ended' : 'denied'); return 'closed'; }
      return 'error';
    }
  }

  /** 서버가 구독을 취소했다(읽을 권한을 잃음). 구독은 이미 죽었으니 닫되, 방이 지워진 것이면 그렇게 안내한다(R6). */
  async lost() {
    if (this.closed || this.losing) return;
    this.losing = true;
    let reason = this.endPending ? 'ended' : 'denied';
    try { if (this.isOtherRoom(await this.conn.get(P.meta(this.code)))) reason = 'gone'; } catch { /* 거절이나 오류면 그대로 */ }
    this.close(reason);
  }

  scheduleCheck() {
    if (this.closed || !this.checkMs) return;
    this.timers.check = this.sched.after(this.checkMs, () => { this.timers.check = null; this.verify().finally(() => this.scheduleCheck()); });
  }

  /**
   * 공개 내용에 적힌 허락 끝 시각(until)에 맞춰 확인을 걸어 둔다. 새 허락으로 시각이 바뀌면 다시 건다.
   * 시각이 지나면 바로 닫지 않고 서버에 한 번 확인한다(R4). 오프라인이면 endPending으로 남겨 두고 다시 붙을 때 확인한다.
   */
  watchEnd() {
    const until = this.pub && typeof this.pub.until === 'number' ? this.pub.until : null;
    if (until === this.endAt) return;
    this.endAt = until;
    this.endPending = false;
    if (this.timers.end) { this.timers.end(); this.timers.end = null; }
    if (until === null) return;
    const wait = until - this.conn.serverNow();
    if (wait > 7 * 86400000) return;                  // 아주 먼 시각(잠금 없는 시험 서버)은 걸지 않는다
    this.timers.end = this.sched.after(Math.max(0, wait) + 1000, () => {
      this.timers.end = null;
      if (this.endAt !== until || this.closed) return;
      this.endPending = true;
      this.verify();                                  // 거절되면 'ended'로 닫힌다. 읽히면 허락이 이어진 것이라 그대로 둔다
    });
  }

  /** 입력을 보낸다. 보낸 사람과 서버 시각은 전송 계층과 규칙이 강제한다. */
  send(type, payload) {
    if (this.closed || this.blocked) return null;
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
    const game = this.pub?.game;
    // 오프라인 쓰기 큐에 넣지 않는다. 이미 전송 중이던 입력도 엔진이 번호로 한 번 더 거른다.
    if (!this.online || this.pub?.paused || this.pub?.pausing) {
      this.lastAck = { key: pushId(), type: 'g', ok: false, msg: this.online ? '일시정지 중입니다' : '연결 뒤 다시 눌러 주세요' };
      this.onChange();
      return null;
    }
    return this.send('g', { gid: game?.gid ?? null, inputNo: game?.inputNo, a: action });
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
