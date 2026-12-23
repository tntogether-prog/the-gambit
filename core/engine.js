// 호스트 엔진. 공용 화면에서만 돈다. 방 안의 유일한 판정자다.
//  - 참가자 입력(inbox)과 지나간 마감을 서버 시각 순서로 하나씩 처리한다.
//  - 처리 결과(공개 정보, 개인 정보, 복구용 기록)와 처리한 입력의 삭제를 한 번에 쓴다.
//    그래서 도중에 꺼져도 "처리했는데 기록이 없다"거나 "두 번 처리했다"가 생기지 않는다.
//  - 게임 규칙은 모른다. 규칙은 games/*.logic.js가 맡는다.
//  - 서버가 이 공용 화면의 기록을 거절하면(허락이 끝남, 관리자가 끊음, 방이 지워짐) 그 자리에서 멈춘다(halt). 멈춘 뒤에는
//    입력도 마감도 처리하지 않아서, 화면 속 진행과 서버에 남은 기록이 갈라지지 않는다(GPT 검수 A1).
//  - 기록이 실패하면 그 기록을 확정된 것으로 치지 않는다. 다음 기록 때 공개·개인 내용을 전부 다시 보내고, 지우지 못한
//    입력도 다시 지운다. 거절이 아닌 실패(통신 등)는 잠시 뒤 다시 시도한다(GPT 검수 A4).
//
// ChatGPT 재검수(G-1213-190330)에서 고친 것:
//  - R1: 일시정지도 입력·마감과 같은 시각 순서로 처리한다. 버튼을 누른 시각(서버 시각)을 적어 두고, 그보다 이른 입력과 마감을
//    먼저 확정한 뒤(confirmMs, 0.3초 기다림) 멈춘다. 같은 시각이면 입력과 마감이 먼저다. 멈춘 동안에도 멈춘 시각보다 이른
//    입력·마감은 처리한다(늦게 도착했을 뿐 멈추기 전에 일어난 일이다).
//  - R2: 다시 열 때 넘겨받은 멈춘 때(resume)는 서버 기록의 번호가 달라도 버리지 않는다. 대신 멈춘 때와 서버 기록의 마지막
//    처리 시각 가운데 늦은 쪽에 멈춘다. 그래서 지나간 마감이 "재개" 전에 저절로 처리되는 일이 없다.
//    허락 끝 시각을 아는 동안에는 그 시각이 지나면 처리를 멈추고(halt), 멈춘 때도 그 시각을 넘지 않게 적는다(노트북이 잠들었다 깨는 경우).
//  - R3: 기록은 한 번에 하나만 보낸다. 서버가 받아 준 뒤에야 보낸 공개·개인 내용을 확정하고, 그동안 바뀐 것은 모았다가 이어서 보낸다.
//    실패한 뒤에는 정해 둔 다시 보내기 때(1~15초)까지 새 입력이 와도 모아 두기만 한다.
//  - R5: 멈추면 명단·입력함 구독을 끊어서 멈춘 뒤에는 화면 속 상태도 바뀌지 않는다.

import { REVIVAL_ENROLL_MS, REVIVAL_READ_MS, revivalConfig, revivalGroups, revivalWinner, revivalPlanInput } from './revival.js';
import { readPlan, seats, candidates, progression, roleOf, summarize } from './dealer.js';
import { SERVER_TS, clone, pushId, majorityOf } from './util.js';
import { rngOf, seedFrom } from './rng.js';
import { P, unpack, isDenied } from './room.js';
import { continuesOffline, currentWait, missingPlayers, updateWait, waitView } from './connection-wait.js';
import { activeIds, isActive, leaveRoster } from './roster.js';
import { finalCardOf, wonOf } from './scorecard.js';
import { check as checkPlan, savedOf as planSaved, PREPARATION_SECONDS, BREAK_SECONDS, breakAfter } from './day-plan.js';
import { newWallet, privateWallet, tradeWindow, walletInput, loseWallet, reviveWallet, walletResult, walletCommand, autoSettle } from './gambit.js';
import { roleProblem, canBuy, spendable, charge, revealUses, chipBonus, convert, undoExchange } from './gambit-play.js';

export const HOST = '@host';
const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });

export class HostEngine {
  constructor({ conn, code, games, cfg = {}, sched, onChange = () => {}, log = () => {} }) {
    this.conn = conn;
    this.code = code;
    this.games = games;                       // Map: id -> 규칙 모듈
    this.gameCfg = cfg.games || {};
    // confirmMs: 순서를 확정하기 전에 기다리는 기본 시간. confirmMaxMs·confirmMarginMs·lag*: 공용 화면의 인터넷이 느린 날 그만큼 더 기다리기(QUESTIONS 45-저-2, confirmWait)
    this.cfg = { confirmMs: 300, confirmMaxMs: 1500, confirmMarginMs: 150, lagKeep: 20, lagIgnoreMs: 5000, lagForgetMs: 600000,
      connectionWaitMs: 60000, reconnectGraceMs: 1000, takeoverMs: 0, ackKeep: 4, dedupeKeep: 600, nameMax: 8, ...(cfg.engine || {}) };
    this.sched = sched;                       // { after(ms, fn) -> 취소 함수 }
    this.onChange = onChange;
    this.log = log;
    this.sid = pushId(sched.wall ? sched.wall() : Date.now(), sched.rnd || Math.random);   // 이 창의 표식
    this.s = null;
    this.pending = new Map();
    this.lockRead = null;                     // 확정 직전의 재조회. 끊긴 연결이나 지난 창의 답은 버린다
    this.waitingPlayers = null;              // 명단을 확인하는 도중 도착한 등록. 확정 실패 시 대기실에 반영
    this.done = [];
    this.recent = new Set();
    this.written = { pub: null, priv: {} };
    this.connected = false;
    this.online = null;   // null은 아직 모름. 빈 접속 목록과 다르다.
    this.offPresence = null;
    this.resumeAt = 0;
    this.dirty = false;
    this.stopped = false;
    this.yielded = false;
    this.cancelWake = null;
    this.unsubs = [];
    this.journal = null;                      // 배열을 넣어 두면 처리한 일을 순서대로 기록한다(테스트용)
    this.lastHost = null;                     // 마지막으로 적용한 공용 화면 버튼의 결과 { n, t, pid, ok, skipped, error } (applyHostAction)
    this.notices = [];                        // 공용 화면에 띄울 알림. host-app이 takeNotices로 꺼낸다
    this.lags = [];                           // 최근 입력이 서버에 들어온 뒤 이 공용 화면에 닿기까지 걸린 시간 [{ at, ms }] (noteLag, 45-저-2). 기록에 남기지 않는다
    this.pub = null;
    this.lastCommitError = null;
    this.halted = null;                       // 멈춘 까닭과 때 { reason: 'grant' | 'denied' | 'gone', at, n }. 멈추면 다시 켜지 않는다(새로 열어 이어 간다)
    this.savedN = 0;                          // 서버가 받아들였다고 확인한 마지막 기록 번호
    this.retryMs = 0;
    this.cancelRetry = null;
    this.grantUntil = null;                   // 공용 화면 허락이 끝나는 서버 시각. 폰에 알려 그때 "방이 닫혔습니다"를 띄우게 한다(잠금이 없으면 null)
    // 일시정지를 누른 때는 상태(s.pauseReq = { at, by })에 둔다. 기록에 함께 저장되므로 멈추기 전에 공용 화면을 새로 열어도 잃지 않는다(재검수 3차 ④)
    this.inflight = null;                     // 지금 보내는 중인 기록 { n, pubText, priv, done, dropped }. 한 번에 하나만 보낸다(R3)
    // 보낸 뒤 연결이 끊겨 첫 답을 잃었고, 다시 보낸 것은 거절된 기록 가운데 가장 큰 번호(unknownCommitNo, GPT 검수 G-1214-152910 1).
    // 첫 전송이 서버에 들어갔는지 알 수 없으므로 "들어가지 않았다"고 단정하지 않는다.
    this.unknownN = 0;
    this.offDrop = null;                      // 보내는 중에 연결이 끊겼는지 적는 듣개(멈춘 뒤에도 남는다. unsubs와 따로)
  }

  /**
   * resume: 이 방이 지난번에 멈춘 때 { at, n, by }(공용 화면이 이 브라우저에 적어 둔 것). 게임 중이었다면 그때에 일시정지된
   * 것으로 이어 간다. 그래야 다시 열었을 때 지나간 마감이 한꺼번에 처리되지 않고, "재개"를 누르면 남은 시간부터 흐른다.
   * 서버 기록의 번호가 n과 다르면(멈춘다고 적은 뒤에 보낸 기록이 늦게 서버에 들어감) 멈춘 때가 조금 이를 수 있으므로,
   * 멈춘 때와 서버 기록의 마지막 처리 시각(lastAt) 가운데 늦은 쪽에 멈춘다(R2). by는 화면 안내를 고르는 데 쓴다
   * ('halt': 허락이 끝나거나 끊겨 멈춤, 'lost': 공용 화면이 꺼진 채로 허락이 끝남).
   */
  async start({ resume = null } = {}) {
    await this.conn.signIn();
    await this.conn.set(P.hostLock(this.code), { sid: this.sid, at: SERVER_TS });
    if (this.cfg.takeoverMs > 0) await new Promise((r) => this.sched.after(this.cfg.takeoverMs, r));
    const saved = unpack(await this.conn.get(P.hostSnap(this.code)));
    this.s = saved || freshState(this.code, this.sid);
    if (this.s.eve === undefined) this.s.eve = null;      // 탈락 기록이 생기기 전 판에서 저장한 방
    // 규칙 안내 번호(rulesSeq)가 생기기 전 판(12.18-1 이전)에서 저장한 방: 지금 안내의 번호부터 이어 세고, 진행 중인 안내에는
    // 안내 번호 g를 새로 준다(ChatGPT 검수 G-1218-102409 셋째). 그러지 않으면 뒤로 갔다 다시 열 때 번호가 다시 1이 되어,
    // 늦게 닿은 지난 안내의 "다 읽음"·"준비"가 새 안내에 붙을 수 있었다(12.18-2가 막으려던 것).
    const r0 = this.s.rules;
    this.s.rulesSeq = Math.max(this.s.rulesSeq || 0, (r0 && r0.n) || 0, (r0 && r0.g) || 0);
    if (r0 && r0.g == null) r0.g = ++this.s.rulesSeq;
    this.noteWinner();                                    // 끝난 결과 화면·대기실에서 다시 열었으면 새 참가자를 받기 전에 우승자를 붙잡는다
    if (!this.s.eve || !this.s.gb) this.s.gb = null;     // 옛 방을 복구하는 것만으로 갬빗을 새로 지급하지 않는다
    this.recovered = !!saved;
    this.savedN = saved ? this.s.n : 0;
    if (saved && resume && typeof resume.at === 'number' && this.s.phase === 'play' && this.s.game) {
      // 사용 기간 만료가 연결 대기와 겹치면 새 허락을 받은 뒤에도 손으로 재개한다.
      if (this.s.paused?.by === 'connection') this.holdForGrant(resume.at);
      else if (!this.s.paused) {
        this.s.paused = { at: Math.max(resume.at, this.s.lastAt || 0), by: resume.by === 'lost' ? 'lost' : 'halt' };
        this.resumedFromHalt = true;
      }
    }
    if (this.journal) {                        // 이전 실행이 처리만 하고 기록하지 못한 일은 없던 일이다(테스트용 기록 정리)
      const kept = this.journal.filter((e) => e.n <= this.s.n);
      this.journal.length = 0;
      this.journal.push(...kept);
    }
    this.recent = new Set(this.s.recent);
    const denied = () => this.halt('denied');           // 읽던 것을 서버가 끊었다(이 방을 더 볼 수 없다)
    // 보내는 중에 연결이 끊기면 그 기록에 표시한다. 통신 쪽(Firebase·시험 서버)은 끊긴 사이 답을 잃은 쓰기를 다시 붙을 때 저절로
    // 다시 보내는데, 첫 전송이 이미 서버에 들어갔을 수 있다. 그 재전송이 거절되면(사용 기간이 그사이 끝남) 들어갔는지 알 수 없다.
    // 멈춘 뒤(halt는 unsubs를 모두 끊는다)에도 늦게 오는 답을 바르게 읽어야 하므로 unsubs와 따로 둔다(GPT 검수 G-1214-152910 1).
    if (!this.offDrop) this.offDrop = this.conn.onConnection((on) => { if (!on && this.inflight) this.inflight.dropped = true; });
    this.unsubs = [
      this.conn.onConnection((on) => this.onConnection(on)),
      this.conn.onValue(P.hostLock(this.code), (lock) => {
        if (lock && lock.sid && lock.sid !== this.sid) this.giveUp();
        else if (!lock) this.halt('gone');               // 방을 열 때 적은 표식이 사라졌다: 관리자 화면에서 방을 지웠다
      }, denied),
      this.conn.onValue(P.players(this.code), (players) => this.onPlayers(players || {}), denied),
      this.conn.onChildAdded(P.inbox(this.code), (key, entry) => this.onInbox(key, entry), denied),
    ];
    this.dirty = true;
    this.pump();
    return this;
  }

  stop() {
    this.stopped = true;
    this.offPresence?.();
    if (this.cancelRetry) { this.cancelRetry(); this.cancelRetry = null; }
    if (this.cancelWake) this.cancelWake();
    for (const off of this.unsubs) off();
    this.unsubs = [];
  }

  giveUp() {                                   // 다른 창이 같은 방의 공용 화면을 열었다
    this.yielded = true;
    this.stop();
    this.onChange();
  }

  /**
   * 멈추기. 서버가 이 공용 화면의 기록을 받아 주지 않게 됐을 때 부른다(허락이 끝남, 관리자가 끊음, 방이 지워짐).
   * 그 뒤로는 입력도 마감도 처리하지 않고 기록도 보내지 않는다. 화면은 마지막 모습에 머문다.
   * at은 멈춘 서버 시각, n은 그때까지 서버가 받아들인 마지막 기록 번호다. 공용 화면은 이것을 브라우저에 적어 두었다가
   * 새 허락으로 다시 열 때 start({ resume })로 넘긴다.
   */
  halt(reason) {
    if (this.halted || this.stopped || this.yielded) return;
    const now = this.conn.serverNow();
    const at = this.grantUntil !== null && now > this.grantUntil ? this.grantUntil : now;   // 허락이 끝난 뒤의 일은 어차피 서버에 남지 않았다
    this.halted = { reason, at, n: this.savedN };
    if (this.cancelWake) { this.cancelWake(); this.cancelWake = null; }
    if (this.cancelRetry) { this.cancelRetry(); this.cancelRetry = null; }
    this.offPresence?.();
    for (const off of this.unsubs) off();             // 명단·입력함도 더 듣지 않는다(멈춘 뒤 화면 속 상태가 바뀌지 않게, R5)
    this.unsubs = [];
    this.log('공용 화면을 멈춤', reason);
    this.onChange();
  }

  /** 허락이 끝나는 서버 시각을 알려 준다(폰에 보낸다). 잠금이 없으면 null. */
  setGrantUntil(until) {
    const next = typeof until === 'number' ? until : null;
    if (next === this.grantUntil) return;
    this.grantUntil = next;
    if (this.s && !this.halted) { this.dirty = true; this.pump(); }
  }

  onConnection(on) {
    this.connected = on;
    this.offPresence?.();
    this.online = null;
    if (!on) this.lockRead = null;
    if (on) {
      this.resumeAt = this.conn.serverNow() + this.cfg.reconnectGraceMs;
      // 공용 화면 재접속 때도 같은 값이 다시 오도록 구독을 새로 연다.
      this.offPresence = this.conn.onValue(P.presence(this.code), (map) => {
        if (!this.connected || this.stopped || this.halted) return;
        this.online = Object.fromEntries(Object.entries(map || {}).map(([uid, v]) => [uid, !!v && Object.keys(v).length > 0]));
        this.pump();
        this.onChange();
      }, () => this.halt('denied'));
      this.pump();
    }
    this.onChange();
  }

  // ----- 참가자 명단 -----
  onPlayers(players, defer = false) {
    if (this.halted || this.stopped || this.s.rosterLock) return;  // 확정한 이름·자리·탈주 상태를 재등록으로 덮지 않는다
    const s = this.s;
    if (s.lockRequest && !defer) this.waitingPlayers = players;
    for (const [uid, p] of Object.entries(players)) {
      if (!p || typeof p.name !== 'string' || uid === HOST) continue;   // 공용 화면의 예약 ID는 참가자가 될 수 없다
      if (s.lockRequest && p.joinedAt > s.lockRequest.at) continue;
      const raw = p.name.trim().slice(0, this.cfg.nameMax) || '이름없음';
      const cur = s.roster[uid];
      if (!cur) {
        s.roster[uid] = { name: this.uniqueName(raw, uid), raw, ready: false, seat: s.joinSeq++, j: p.joinedAt || 0 };
        this.dirty = true;
      } else {
        if (cur.gone && p.joinedAt !== cur.j) { cur.gone = false; cur.ready = false; this.dirty = true; }
        cur.j = p.joinedAt || 0;
        if (cur.raw !== raw && s.phase === 'lobby') { cur.raw = raw; cur.name = this.uniqueName(raw, uid); this.dirty = true; }
      }
    }
    if (this.dirty && !defer) this.pump();
  }

  uniqueName(raw, uid) {
    const taken = new Set(Object.entries(this.s.roster).filter(([id]) => id !== uid).map(([, r]) => r.name));
    if (!taken.has(raw)) return raw;
    for (let n = 2; ; n++) if (!taken.has(raw + n)) return raw + n;
  }

  activeIds() { return activeIds(this.s); }

  // 서버에 들어온 준비·취소가 아직 공용 화면에 닿지 않았을 수 있다. 버튼 시각을 복구 기록에도
  // 남기고, 순서 확인 뒤 입력함을 다시 읽는다. 그동안의 새 입력도 같은 줄에 모아 시각·키 순으로
  // 처리한다. 조회가 실패하면 추측으로 확정하지 않는다. 명단과 첫 단계는 같은 기록에 담긴다.
  checkRoster(req) {
    if (this.lockRead) return;
    const token = this.lockRead = {};
    const finish = (data) => {
      if (this.lockRead !== token || this.stopped || this.halted || this.s.lockRequest !== req) return;
      this.lockRead = null;
      cancel();
      if (!this.connected) return;
      if (this.grantUntil !== null && this.conn.serverNow() >= this.grantUntil) return this.halt('grant');
      const s = this.s;
      let result = fail('준비 상태를 확인하지 못했습니다. 다시 시작해 주세요.');
      if (data) {
        const [players, inbox] = data;
        this.onPlayers(players || {}, true);
        for (const [key, entry] of Object.entries(inbox || {})) {
          if (!this.recent.has(key)) this.onInbox(key, entry, true);
        }
        for (let first; (first = this.firstPending()) && first.at <= req.at;) {
          this.pending.delete(first.key);
          this.applyEntry(first);
        }
      }
      s.lockRequest = null;
      if (data) {
        const members = this.activeIds().filter((id) => s.roster[id].ready);
        if (members.length < 2) result = fail('두 명 이상 대기실에서 준비를 눌러 주세요.');
        else {
          try {
            result = this.hostCommand(req.type, {}, { now: req.at, members });
          } catch (err) { result = this.crash(err); }
        }
      }
      if (!result.ok) {
        // 게임 선택 중에는 폰에 준비 버튼이 없다. 실패하면 다시 준비할 수 있게 한다.
        if (s.phase === 'setup') { s.phase = 'lobby'; s.setup = null; }
        this.notices.push(result.error);
        // 확인 도중 들어온 사람도 실패한 시도 뒤에는 대기실에서 준비할 수 있다.
        const latest = this.waitingPlayers || data?.[0];
        if (latest) this.onPlayers(latest, true);
      }
      this.waitingPlayers = null;
      this.dirty = true;
      this.pump();
    };
    const cancel = this.sched.after(8000, () => finish(null));
    Promise.all([this.conn.get(P.players(this.code)), this.conn.get(P.inbox(this.code))])
      .then(finish, () => finish(null));
  }

  /**
   * 저녁이 끝났는지: 탈락 기록 중이고, 게임을 하나 이상 남겼고, 살아 있는 사람이 한 명이고, 대기실에 있다.
   * 따로 "끝남" 상태를 두지 않고 그때그때 센다. 그래서 되살리기(eve.in)로 둘 이상이 되면 저절로 끝나지 않은 것으로 돌아가고,
   * 결과 화면에서 "대기실로"를 누르기 전에는 폰에 스코어카드가 뜨지 않는다(결과 화면을 먼저 본다).
   */
  finished() {
    const s = this.s;
    if (!s.eve || !(s.eve.games > 0) || s.phase !== 'lobby') return false;
    return !!wonOf(s.eve, s.roster) || this.aliveIds().length === 1;
  }

  /**
   * 우승자를 붙잡아 둔다(ChatGPT 검수 G-1218-013400 B·C, 12-18). 한 명이 남아 우승자가 정해진 뒤에
   *  - B: 새 사람이 QR로 들어오거나(새 uid는 탈락 기록이 없어 "생존"으로 셈),
   *  - C: 결승 전에 공용 화면이 내보낸 사람(집에 감 = 탈주, 48-거)이 폰에서 "다시 참가"를 누르면
   * 살아 있는 사람이 둘이 되어 우승이 풀리고, 사진으로 남기려던 스코어카드가 공용 화면과 모든 폰에서 사라졌다.
   * 그래서 한 명이 남는 순간의 우승자를 s.eve.won에 남기고, 그 뒤 명단에 사람이 들어오거나 돌아와도 우승은 그대로 둔다.
   * 공용 화면에서 일부러 고치는 것(손으로 되살리기, 새 게임 = 게임 수가 늘어남, 우승자를 내보내거나 탈락시킴)은
   * 지금처럼 결과를 바꾼다(scorecard.js wonOf가 그때 붙잡은 것을 무효로 봄). 구판 방은 예전처럼 처리한다. 새 방은 확정 뒤 새 참가·재참가도 막는다(59-다).
   * 붙잡는 때: 대기실뿐 아니라 결과 화면에서도(ChatGPT 검수 G-1218-102409 둘째, 12.18-4). 마지막 게임이 끝나 한 명이 남은 결과 화면에서
   * "대기실로"를 누르기 전에 새 사람이 들어오면, 대기실에 왔을 때 이미 생존 2명이라 우승이 안 떴다. 결과 화면에서 붙잡아 두고
   * 보여 주는 것만 대기실로 미룬다(48-다, finished()가 대기실만 봄).
   * 부르는 곳: commit 때마다(기록을 보내기 직전), 그리고 공용 화면을 다시 열어 방의 기록을 읽은 직후(start, 새 참가자를 받기 전).
   */
  noteWinner() {
    const s = this.s, eve = s.eve;
    if (!eve || !(eve.games > 0) || (s.phase !== 'lobby' && s.phase !== 'result')) return;
    if (wonOf(eve, s.roster)) return;                               // 붙잡아 둔 우승자가 그대로 맞음
    const alive = this.aliveIds();
    if (alive.length === 1) eve.won = { uid: alive[0], games: eve.games, log: eve.log.length };
    else if (eve.won) delete eve.won;                               // 일부러 고쳐 무효가 된 것은 지운다
  }

  /** 스코어카드에 넘길 살아 있는 사람: 붙잡아 둔 우승자가 있으면 그 한 사람, 없으면 지금 살아 있는 사람 */
  cardAlive() {
    const w = this.s.eve ? wonOf(this.s.eve, this.s.roster) : null;
    return w ? [w] : this.aliveIds();
  }

  /** 다음 게임에 나갈 수 있는 사람들. 탈락 기록이 켜져 있으면 탈락하지 않은 사람만, 꺼져 있으면 명단 전원이다. */
  aliveIds() {
    const out = this.s.eve ? this.s.eve.out : null;
    return out ? this.activeIds().filter((id) => !out[id]) : this.activeIds();
  }

  /**
   * 이 게임에 나갈 수 있는 사람들. 보통은 aliveIds()와 같다. 부활전 게임(meta.kind === 'revive', 예: 나눌까 가질까)은 반대로
   * 탈락 기록 중이면 탈락한 사람만 나간다(살아 있는 사람은 부활전에 나갈 까닭이 없다. QUESTIONS 56-바). 탈락 기록이 꺼져 있으면
   * 탈락한 사람이 없으므로 명단 전원(연습이나 시험으로 해 볼 때).
   */
  eligibleIds(meta) {
    if (!meta || meta.kind !== 'revive' || !this.s.eve) return this.aliveIds();
    const out = this.s.eve.out;
    return this.activeIds().filter((id) => out[id]);
  }

  // ----- 입력 받기 -----
  onInbox(key, entry, defer = false) {
    if (this.stopped || this.halted || !entry || typeof entry !== 'object') return;
    if (typeof entry.uid !== 'string' || typeof entry.type !== 'string' || typeof entry.at !== 'number') { this.done.push(key); this.dirty = true; if (!defer) this.pump(); return; }
    if (!defer) this.noteLag(entry.at);
    this.pending.set(key, { key, uid: entry.uid, type: entry.type, at: entry.at, j: entry.j });
    if (!defer) this.pump();
  }

  /**
   * 입력이 서버에 들어온 시각(at)과 이 공용 화면에 닿은 시각의 차이를 잰다(QUESTIONS 45-저, YS 2026-12-14 00:06 "느리면 그만큼 더 기다리기").
   * 공용 화면의 인터넷이 느린 날에는 마감 직전에 서버에 들어온 입력이 0.3초보다 늦게 닿는다. 그날 실제로 걸린 시간을 재어 두었다가
   * 확정하기 전에 그만큼 더 기다린다(confirmWait). 다음 것은 속도와 상관없어서 재지 않는다.
   *  - 연결이 끊겨 있거나, 다시 연결된 직후(reconnectGraceMs)에 밀려 들어오는 입력: 끊긴 동안 쌓인 것이다.
   *  - 5초(lagIgnoreMs)보다 늦은 것: 밀린 입력이거나 시계가 튄 것이다. 어차피 최대 1.5초까지만 기다린다.
   */
  noteLag(at) {
    if (!this.connected) return;
    const now = this.conn.serverNow();
    if (now < this.resumeAt) return;
    const ms = Math.max(0, now - at);
    if (ms > this.cfg.lagIgnoreMs) return;
    this.lags.push({ at: now, ms });
    if (this.lags.length > this.cfg.lagKeep) this.lags.shift();
  }

  /**
   * 확정하기 전에 기다릴 시간. 최근 20개 입력(10분 안에 닿은 것) 가운데 가장 늦게 닿은 시간에 0.15초를 더한 값이다.
   * 0.3초(confirmMs)보다 짧아지지 않고 1.5초(confirmMaxMs)보다 길어지지 않는다. 잰 것이 없으면(막 연 때) 0.3초다.
   * 예: 입력이 0.45초 걸려 닿는 날은 0.6초를 기다려서, 마감 0.09초 전에 서버에 들어온 입력도 마감 전 입력으로 받는다(ChatGPT G-1213-235249 표).
   * 1.7초씩 걸리는 날은 1.5초까지만 기다리므로 그보다 늦게 닿는 마감 직전 입력은 여전히 늦은 것으로 처리된다(알려진 한계).
   */
  confirmWait(now = this.conn.serverNow()) {
    const { confirmMs, confirmMaxMs, confirmMarginMs, lagForgetMs } = this.cfg;
    let worst = -1;
    for (const l of this.lags) if (now - l.at <= lagForgetMs && l.ms > worst) worst = l.ms;
    if (worst < 0) return confirmMs;
    return Math.max(confirmMs, Math.min(confirmMaxMs, Math.round(worst + confirmMarginMs)));
  }

  firstPending() {
    let best = null;
    for (const e of this.pending.values()) if (!best || e.at < best.at || (e.at === best.at && e.key < best.key)) best = e;
    return best;
  }

  logic() { return this.s.game ? this.games.get(this.s.game.id) : null; }

  /** 다음에 처리할 마감. 일시정지 중에는 멈춘 시각까지의 마감만(멈추기 전에 이미 지난 마감이다. 멈춘 시각과 같은 마감도 멈추기 전에 처리한다: 같은 시각이면 마감, 입력, 일시정지 순서, QUESTIONS 45-버). */
  nextTimer() {
    const s = this.s;
    if (s.phase === 'rules' && s.rules?.talkUntil) return { talk: true, at: s.rules.talkUntil };
    if (s.dealer?.until && (s.phase === 'result' || s.phase === 'setup')) return { dealer: true, at: s.dealer.until };
    if (s.phase !== 'play' || !s.game) return null;
    const cut = s.paused ? s.paused.at : Infinity;
    let best = null;
    for (const t of this.logic().timers(s.game.st) || []) if (t.at <= cut && (!best || t.at < best.at)) best = t;
    return best;
  }

  /** 아직 적용하지 않은 일시정지. 게임이 그사이 끝났거나 이미 멈춰 있으면 버린다. */
  pendingPause() {
    const s = this.s;
    if (s.pauseReq && (s.phase !== 'play' || !s.game || s.paused)) { s.pauseReq = null; this.dirty = true; }
    return s.pauseReq || null;
  }

  needsOrder() {
    const s = this.s;
    if (s.gb?.window) return true;                        // 동시 발송·수령·회수와 안내 종료도 서버 시각과 입력 키 순으로
    if (s.phase === 'check') return !!(s.check && s.check.order && s.check.order.open);
    if (s.phase === 'play' && s.game) return !!this.logic().meta.needsOrder;
    return false;
  }

  /** 처리할 수 있는 일을 시각 순서대로 전부 처리하고, 바뀐 것이 있으면 한 번에 기록한다. */
  pump() {
    if (this.stopped || this.halted || !this.s) return;
    if (this.cancelWake) { this.cancelWake(); this.cancelWake = null; }
    const now = this.conn.serverNow();
    if (this.grantUntil !== null && now >= this.grantUntil) return this.halt('grant');   // 허락이 끝난 뒤의 처리는 서버에 남지 않는다(노트북이 잠들었다 깨는 경우 등)
    const wait = this.confirmWait(now);                  // 보통 0.3초. 공용 화면의 인터넷이 느린 날은 최대 1.5초(45-저-2)
    if (this.connected && now >= this.resumeAt && this.s.lockRequest) {
      const req = this.s.lockRequest;
      if (now >= req.at + wait) this.checkRoster(req);
    } else if (this.connected && now >= this.resumeAt) {
      for (let guard = 0; guard < 100000; guard++) {
        // 선수의 마지막 연결이 사라진 시각을 기존 순서 처리에 넣는다. 확정 전
        // 들어온 수·그만하기·마감이 대상을 바꿀 수도 있어 매 단계 다시 본다.
        try { this.checkConnections(now); } catch (err) { this.crash(err); }
        const timer = this.nextTimer();
        const first = this.firstPending();
        const pz = this.pendingPause();
        const hq = this.nextHostAction();
        const tAt = timer ? timer.at : Infinity, fAt = first ? first.at : Infinity, pAt = pz ? pz.at : Infinity, hAt = hq ? hq.at : Infinity;
        // 가장 이른 일부터. 같은 시각이면 마감, 입력, 공용 화면 버튼, 일시정지 순서다.
        if (timer && tAt <= fAt && tAt <= pAt && tAt <= hAt) {
          if (tAt + wait > now) break;
          this.fireTimer(timer);
          continue;
        }
        if (first && fAt < tAt && fAt <= pAt && fAt <= hAt) {
          if (this.needsOrder() && fAt + wait > now) break;   // 더 이른 시각의 입력이 올 수 있으니 조금 기다린다
          this.pending.delete(first.key);
          this.applyEntry(first);
          continue;
        }
        if (hq && hAt < tAt && hAt < fAt && hAt <= pAt) {
          if (hAt + wait > now) break;                       // 누른 시각보다 이른 입력이 아직 오는 중일 수 있다
          this.applyHostAction(hq);
          continue;
        }
        if (pz && pAt < tAt && pAt < fAt && pAt < hAt) {
          if (pAt + wait > now) break;                       // 누른 시각보다 이른 입력이 아직 오는 중일 수 있다(R1)
          this.applyPause(pz);
          continue;
        }
        break;
      }
    }
    if (this.dirty) this.commit();
    this.scheduleWake();
  }

  /**
   * 일시정지를 적용한다. 누른 시각에 멈춘 것으로 친다(재개하면 그 뒤로 지난 시간만큼 마감이 밀린다).
   * 게임 시계(s.lastAt)는 여기서 누른 시각으로 당기지 않는다. 누른 시각보다 이른 입력이 이 뒤에 늦게 도착해도
   * 그 입력이 서버에 들어온 시각 그대로 판정하기 위해서다(재검수 3차 ①: 마감 0.09초 전의 정답이 누른 시각으로 밀려 시간 초과가 되던 것).
   */
  applyPause(pz) {
    const s = this.s;
    s.pauseReq = null;
    s.paused = pz.by === 'connection' ? pz : { at: pz.at, ...(pz.by === 'grant' ? { by: 'grant' } : {}), ...(pz.releaseAuction ? { releaseAuction: true } : {}) };
    this.note({ k: 'pause', now: pz.at });
    this.dirty = true;
  }

  holdForGrant(now) {
    const s = this.s;
    const w = s.paused;
    s.game.waited = Math.min(this.cfg.connectionWaitMs, s.game.waited + Math.max(0, now - w.at));
    s.paused = { at: w.at, by: 'grant', ...(s.game.id === 'time-auction' ? { releaseAuction: true } : {}) };
    this.dirty = true;
  }

  checkConnections(now) {
    const s = this.s;
    if (!this.online || !s.rosterLock) return;
    const limit = this.cfg.connectionWaitMs;
    if (s.phase === 'rules') {
      const r = s.rules;
      const missing = s.setup.picked.filter((uid) => !this.online[uid]);
      // 상의와 대기 만료 뒤에는 접속만 바뀌어도 시작 안내를 갱신한다.
      // 참가자 교체로 끊긴 수가 같더라도 준비한 수는 달라질 수 있다.
      const counts = this.readyCounts();
      const previous = this.pub?.rules;
      if (previous?.n === r.n && ((previous.offlineCount || 0) !== missing.length ||
          (r.waitExpired && previous.onlineReady !== counts.ready))) this.dirty = true;
      // 첫 설명과 상의는 공용 화면의 시계만 따른다. 다시 읽어도 기존 마감은 그대로다.
      if (r.talkUntil || (!r.read && !r.talkStarted && !r.wait)) {
        if (r.talkUntil && r.wait) { delete r.wait; this.dirty = true; }
        // YS #262: 자동 작전 준비 중 연결된 참가자가 모두 준비하면 남은 준비 대신
        // 기존 연결 대기 한 번만 쓴다. 아무도 연결되지 않았거나 아직 확인할 준비 입력이
        // 있으면 줄이지 않는다(먼저 도착한 준비 취소를 반영할 기회를 보장).
        if (r.strategy && r.read && r.talkUntil > now && !r.waitExpired &&
            missing.length > 0 && missing.length < s.setup.picked.length &&
            s.setup.picked.every(uid => !this.online[uid] || r.ok[uid]) &&
            ![...this.pending.values()].some(e => e.type === 'rulesOk' && s.setup.picked.includes(e.uid))) {
          delete r.talkUntil;
          r.wait = { at: now, until: now + limit, missing, goAt: null, earlyStrategy: true };
          this.dirty = true;
          return;
        }
        if (this.autoStart({ now })) { s.lastAt = now; this.dirty = true; }
        return;
      }
      // 안내 한 번에 한 번만 기다린다. 복귀자 수가 달라져도 한도를 연장하지 않는다.
      if (!r.wait && !r.waitExpired && missing.length) {
        r.wait = { at: now, until: now + limit, missing, goAt: null };
        this.dirty = true;
      }
      if (r.wait) {
        const early = r.wait.earlyStrategy;
        // 조기 준비 종료 뒤에는 모두 돌아온 관측 시각에 즉시 시작한다.
        // 일반 연결 대기의 재개 예고와는 달리 이 경우에만 3초 예고를 덧붙이지 않는다.
        const state = early && !missing.length ? 'end' : updateWait(r.wait, missing, now);
        if (state !== 'same') this.dirty = true;
        if (state !== 'end') return;
        delete r.wait;
        if (early || missing.length) r.waitExpired = true;
      }
      if (this.autoStart({ now })) { s.lastAt = now; this.dirty = true; }
      return;
    }
    const g = s.game;
    if (s.phase !== 'play' || g?.inputNo == null || s.pauseReq) return;
    if (s.paused && s.paused.by !== 'connection') return;
    // 동점 판정은 이미 대기를 끝낸 폰도 복귀하면 같은 문제에 합류할 수 있다.
    // 공용 화면의 20초 확인보다 먼저, 실제 접속 관측을 순서 있는 입력으로 넘긴다.
    if (!s.paused && g.role === 'tiebreak') {
      for (const uid of g.players) {
        if (this.online[uid] && g.st.away?.[uid]) this.queueHostAction('game.away', { uid, on: false }, Math.max(now, s.lastAt));
      }
    }
    if (!s.paused && (continuesOffline(g.id, g.role) || g.waited >= limit)) return;
    // 시작 직전에 이미 1분 기다린 폰은 실제 복귀 전까지 다시 게임을 멈추지 않는다.
    // 다른 참가자의 끊김과 복귀 후 새 단절에는 게임 플레이의 누적 한도가 남아 있다.
    if (g.absentAtStart) {
      const offline = g.absentAtStart.filter(uid => !this.online[uid]);
      if (offline.length !== g.absentAtStart.length) {
        if (offline.length) g.absentAtStart = offline;
        else delete g.absentAtStart;
        this.dirty = true;
      }
    }
    const missing = missingPlayers(g, this.online).filter(uid => !g.absentAtStart?.includes(uid));
    if (!s.paused) {
      if (missing.length) {
        const at = Math.max(now, s.lastAt);
        s.pauseReq = { at, by: 'connection', until: at + limit - g.waited, missing, goAt: null };
        this.dirty = true;
      }
      return;
    }
    const w = s.paused;
    // 누가 누르고 있는지 드러나지 않게 시간 경매는 빠른 복귀에도 모두 같은 예고를 본다.
    const auction = g.id === 'time-auction';
    const state = updateWait(w, missing, now, auction);
    if (auction && missing.length) delete w.keep;
    if (state !== 'same') this.dirty = true;
    if (state !== 'end') return;
    // 재개 직전 서버에 들어와 순서를 기다리는 확인·취소를 먼저 처리한다.
    if (auction && this.firstPending()?.at < Math.min(w.until, w.goAt ?? Infinity)) return;
    g.waited = Math.min(limit, g.waited + Math.max(0, now - w.at));
    // 재개 시각을 한 번만 적용한다. 쌓인 입력은 원래 서버 시각과 입력 번호로 검사한다.
    s.lastAt = Math.max(now, s.lastAt);
    this.resumeGame(s.lastAt);
    if (g.waited >= limit && this.logic().meta.away) {
      for (const uid of missing) this.queueHostAction('game.away', { uid, on: true }, s.lastAt);
    }
  }

  scheduleWake() {
    if (this.stopped || this.halted || !this.connected) return;
    const now = this.conn.serverNow();
    const wait = this.confirmWait(now);
    let at = Infinity;
    const w = currentWait(this.s);
    if (this.online && w) {
      const end = Math.min(w.until, w.goAt ?? Infinity);
      if (!(end <= now && this.s.game?.id === 'time-auction' && this.firstPending()?.at < end)) at = end;
    }
    if (this.online && this.resumeAt > now && ['play', 'rules'].includes(this.s.phase)) at = Math.min(at, this.resumeAt);
    const timer = this.nextTimer();
    if (timer) at = Math.min(at, timer.at + wait);
    const first = this.firstPending();
    if (this.s.lockRequest) {
      if (!this.lockRead) at = this.s.lockRequest.at + wait;
    } else if (first) at = Math.min(at, first.at + wait);
    const pz = this.pendingPause();
    if (pz) at = Math.min(at, pz.at + wait);
    const hq = this.nextHostAction();
    if (hq) at = Math.min(at, hq.at + wait);
    if (this.grantUntil !== null) at = Math.min(at, this.grantUntil);   // 허락 끝 시각에 깨어 멈춘다
    if (at === Infinity) return;
    if (this.resumeAt > now) at = Math.max(at, this.resumeAt);
    this.cancelWake = this.sched.after(Math.max(1, at - now), () => { this.cancelWake = null; this.pump(); });
  }

  // ----- 입력 하나 처리 -----
  applyEntry(e) {
    const s = this.s;
    this.done.push(e.key);
    this.dirty = true;
    if (this.recent.has(e.key)) return;                             // 재전송된 같은 입력
    this.remember(e.key);
    // 명단 밖의 입력은 게임 시계도 움직이지 않는다. 마감과 경쟁하는 게임에 영향을 주지 않게 한다.
    if (s.rosterLock && !isActive(s, e.uid)) {
      if (s.roster[e.uid]) this.ack(e.uid, e.key, fail('오늘 참가 명단에 없습니다'));
      return;
    }
    // 게임 시계는 뒤로 가지 않는다(s.lastAt). 다만 일시정지 중에는 멈춘 시각에서 더 나아가지 않는다. 멈춘 뒤에 누른 입력(거절됨)이
    // 시계를 밀어 두면, 멈추기 전에 누르고 늦게 도착한 입력이 그 밀린 시각으로 판정되기 때문이다(재검수 3차 ①).
    const cut = s.phase === 'play' && s.paused ? s.paused.at : Infinity;
    const now = Math.max(Math.min(e.at, cut), s.lastAt);
    s.lastAt = now;
    if (!s.roster[e.uid] || e.uid === HOST) return;                // 명단에 없는 사람의 입력은 버린다. 공용 화면의 예약 ID로 온 입력도(참가자 식별, 게임팩 재검수)
    let payload = null;
    try { payload = e.j ? JSON.parse(e.j) : null; } catch { return this.ack(e.uid, e.key, fail('형식이 잘못된 입력입니다')); }
    let result;
    try { result = this.handle(e.uid, e.type, payload, { now, key: e.key, at: e.at }); } catch (err) { result = this.crash(err); }
    this.ack(e.uid, e.key, result || ok());
  }

  remember(key) {
    const s = this.s;
    s.recent.push(key);
    this.recent.add(key);
    while (s.recent.length > this.cfg.dedupeKeep) this.recent.delete(s.recent.shift());
  }

  ack(uid, key, result) {
    const list = this.s.acks[uid] || (this.s.acks[uid] = []);
    list.push({ k: key, ok: !!result.ok, m: result.error || result.note || '', ...(result.bad ? { b: 1 } : {}) });   // b: 받아들였지만 나쁜 소식(오답)
    while (list.length > this.cfg.ackKeep) list.shift();
  }

  handle(uid, type, payload, ctx) {
    const s = this.s;
    const me = s.roster[uid];
    if (!isActive(s, uid)) return fail('명단에 없는 참가자입니다');
    if (type === 'ready') {
      if (s.rosterLock) return fail('오늘 참가 명단이 이미 정해졌습니다');
      // 늦게 도착한 이전 준비가 취소를 덮어쓰거나 재등록 전의 준비가 살아나지 않게 한다.
      const prev = me.readyOrder;
      const older = prev && (ctx.at < prev.at || (ctx.at === prev.at && ctx.key <= prev.key));
      if (s.ver >= 2 && (ctx.at < me.j || older)) return fail('지난 준비 요청입니다');
      me.readyOrder = { at: ctx.at, key: ctx.key };
      me.ready = !!payload?.on;
      return ok();
    }
    if (type === 'gb.send' || type === 'gb.take' || type === 'gb.back') {
      return walletInput(s, uid, type, payload, ctx.at, pausedAt(s, ctx.at));
    }
    if (type === 'revivalJoin' || type === 'revivalReady') {
      const d = s.dealer, step = d?.step;
      if (s.phase !== 'setup' || step?.kind !== 'revive' || d.issue || payload?.serial !== d.serial ||
          ctx.at < d.at || ctx.at >= d.until) return fail('지금은 부활전 신청·준비 시간이 아닙니다.');
      if (type === 'revivalJoin' && step.stage === 'enroll' && step.eligible.includes(uid) && s.eve.out[uid]) {
        if (!step.joined.includes(uid)) step.joined.push(uid);
      } else if (type === 'revivalReady' && step.stage === 'brief' && step.joined.includes(uid) && ctx.at >= step.readUntil) {
        step.ready = step.ready.filter(id => id !== uid);
        if (payload.on) step.ready.push(uid);
      } else return fail('이번 부활전 대상이 아닙니다.');
      this.saveDealerStep(step, null);
      if (step.stage === 'brief' && step.ready.length === step.joined.length) return this.advanceRevival(ctx.now);
      return ok();
    }
    if (type === 'revivalRestReady') {
      const rest = s.eve?.revivalRest;
      if (!rest || payload?.at !== rest.at) return fail('지금 휴식 대상이 아닙니다.');
      return this.readyRevivalRest(uid, payload.on, ctx);
    }
    if (type === 'breakReady') {
      const d = s.dealer, rest = d?.rest;
      if (s.phase !== 'result' || !rest || payload?.serial !== d.serial || ctx.at < rest.at ||
          !rest.players.includes(uid)) return fail('지금 휴식에 참여하는 사람이 아닙니다.');
      // 연습 상대와 이전 화면의 breakReady도 부활전과 겹친 동일 휴식에 대한 입력이다.
      if (d.step.kind === 'revivalGroup' && s.eve?.revivalRest?.at === rest.at)
        return this.readyRevivalRest(uid, payload.on, ctx);
      rest.ok = rest.ok.filter(id => id !== uid);
      if (payload.on) rest.ok.push(uid);
      if (rest.ok.length === rest.players.length) return this.advanceDealer(ctx.now);
      return ok();
    }
    if (type === 'rulesOk') {                                       // 규칙 안내: "설명 확인, 준비됐어요"
      if (s.phase !== 'rules' || !s.rules) return fail('규칙 안내 중이 아닙니다');
      if (!s.setup.picked.includes(uid)) return fail('이번 게임 참가자가 아닙니다');
      // 어느 안내에 대한 "준비"인지(g, ChatGPT 검수 G-1218-013400 A, 12-18). 폰이 흑과 백 설명에서 누른 "준비"가 늦게 닿는 사이
      // 공용 화면이 뒤로 가서 같은 사람들로 다른 게임(인디언 포커) 설명을 열면, 예전에는 그 늦은 "준비"가 새 게임의 과반에 세어져
      // 게임이 시작됐다(안내 번호가 뒤로 가면 다시 1부터였고, 폰은 번호를 보내지 않았다). 이제 안내마다 방 안에서 겹치지 않는 번호를
      // 주고(setup.rules의 rulesSeq) 폰이 그 번호를 함께 보낸다. 번호가 다르면 받지 않는다.
      // 번호가 없는 입력은 받는다: 이 판을 올리기 전에 열어 둔 폰(새로고침 전)이 준비를 못 누르는 일이 없게(그런 폰만 예전과 같다).
      if (payload && payload.g != null && s.rules.g != null && payload.g !== s.rules.g) return fail('지난 게임 설명에 누른 준비라 받지 않았습니다. 지금 설명을 보고 다시 눌러 주세요');
      // 상의를 일찍 마칠 수 있는 게임은 설명 도중의 준비로 상의 전체가 생략되지 않도록 한다.
      const r = s.rules;
      if (r.wait?.earlyStrategy) return fail('작전 준비가 이미 끝났습니다.');
      if (r.talkAllReady && (!r.talkStarted || (r.talkUntil && ctx.at < r.talkUntil - r.talkMs))) {
        return fail('설명이 끝나고 상의가 시작되면 준비를 눌러 주세요');
      }
      if (payload && payload.on) r.ok[uid] = true; else delete r.ok[uid];
      return this.autoStart(ctx) ? { ok: true, note: r.strategy ? '게임을 시작합니다' : r.talkUntil ? '모두 준비되어 게임을 시작합니다' : '준비한 사람이 과반이 되어 게임을 시작합니다' } : ok();
    }
    if (type === 'leave') {                                         // 대기실에서만. 확정 뒤에는 당일 탈주
      if (s.phase !== 'lobby') return fail('대기실에서만 나갈 수 있습니다');
      leaveRoster(s, uid, ctx.now, 'leave');
      loseWallet(s, uid, ctx.now);
      return ok();
    }
    if (type === 'tap') {
      const order = s.phase === 'check' && s.check && s.check.order;
      if (!order || !order.open) return fail('순서 점검 중이 아닙니다');
      if (order.taps.some((t) => t.uid === uid)) return fail('이미 눌렀습니다');
      order.taps.push({ uid, at: ctx.now });
      return ok();
    }
    if (type === 'sense') {                                         // 시작 전 점검: 내 폰에서 경고음이 들리는지, 진동이 오는지, 화면 꺼짐 방지가 되는지
      const sense = s.phase === 'check' && s.check && s.check.sense;
      if (!sense) return fail('소리·진동 점검 중이 아닙니다');
      const p = payload || {};
      sense.got[uid] = { s: !!p.s, v: typeof p.v === 'boolean' ? p.v : null, w: !!p.w };   // v가 null이면 진동 기능이 없는 폰(아이폰 등)
      return ok('점검 결과를 보냈습니다');
    }
    if (type === 'g') return this.gameInput(uid, payload, ctx);
    return fail('알 수 없는 입력입니다');
  }

  /**
   * 참가자 폰에서 온 게임 입력. 공용 화면만 할 수 있는 동작(대신 진행 force, 자리 비움 away, 남을 빼는 quit)은 여기서 거절한다.
   * 게임 파일도 막고 있지만, 새 게임이 막는 것을 빠뜨려도 폰에서 들어올 길이 없게 한 겹 더 둔다(ChatGPT 게임팩 재검수 "참가자 식별").
   * 자기 자신이 그만두는 quit(pid가 없거나 자기)은 그대로 넘긴다.
   */
  gameInput(uid, payload, ctx) {
    if (uid === HOST) return fail('공용 화면의 이름으로는 보낼 수 없습니다');
    const a = (payload && payload.a) || {};
    if (HOST_ONLY.has(a.t) || (a.t === 'quit' && a.pid !== undefined && a.pid !== uid)) return fail('공용 화면에서만 할 수 있습니다');
    // 정지 중에는 일반 게임 입력을 열지 않는다. 이 예고에 한해 원래 누르던 본인만 확인한다.
    if (a.t === 'rehold') {
      const { game: g, paused: w } = this.s;
      if (this.s.phase !== 'play' || g?.id !== 'time-auction' || w?.by !== 'connection' ||
          w.goAt == null || a.goAt !== w.goAt || ctx.at < w.goAt - 3000 || ctx.at >= Math.min(w.until, w.goAt) ||
          payload.gid !== g.gid || payload.inputNo !== g.inputNo || a.r !== g.st.round ||
          !g.players.includes(uid) || !g.st.held[uid] || typeof a.on !== 'boolean') return fail('지금은 이어서 누를 수 없습니다');
      (w.keep ??= {})[uid] = a.on;
      return ok();
    }
    return this.gameAction(uid, payload, ctx);
  }

  /**
   * 게임에 넘기는 공용 화면 버튼(대신 진행·자리 비움·참가자 빼기)을 누른 시각에 줄 세운다(s.hostQ, 기록에 저장). pump가 그보다 먼저
   * 서버에 들어온 입력과 먼저 지난 마감을 처리한 뒤(0.3초 순서 확인) 적용한다. 누르는 순간 적용하면, 마감 직전에 들어와 순서 확인을
   * 기다리던 입력이 빠지거나(평균의 3분의 2 검수 B), 이미 지난 마감보다 먼저 사람이 빠지기 때문이다(C).
   * 누른 자리에서 지금 상태로 한 번 미리 해 보고(실제 상태는 바꾸지 않음) 안 되면 바로 알려 준다. 그사이 상태가 바뀌어 적용할 때 안 되면 기록만 남긴다.
   */
  queueHostAction(type, p, now) {
    const s = this.s;
    if (s.phase !== 'play' || !s.game) return fail('진행 중인 게임이 없습니다');
    const logic = this.logic();
    let a;
    if (type === 'game.force') a = { t: 'force' };
    else {
      if (type === 'game.away' && !logic.meta.away) return fail('자리 비움을 받지 않는 게임입니다');
      if (type === 'game.drop' && !logic.meta.drop) return fail('도중에 참가자를 뺄 수 없는 게임입니다');
      if (!s.game.players.includes(p.uid)) return fail('이 게임의 참가자가 아닙니다');
      a = type === 'game.away' ? { t: 'away', pid: p.uid, on: !!p.on } : { t: 'quit', pid: p.uid };
    }
    if (s.paused || this.pendingPause()) return fail('일시정지 중입니다');
    const queued = (s.hostQ || []).filter((x) => x.gid === s.game.gid);
    // 자리 비움은 공용 화면이 1초마다 스스로 보낸다(host-app의 watchAway). 같은 알림이 아직 줄 서 있으면 또 세우지 않는다
    if (a.t === 'away' && queued.some((q) => q.a.t === 'away' && q.a.pid === a.pid && q.a.on === a.on)) return ok();
    const ctx = { now: Math.max(now, s.lastAt), at: now, key: null };
    const draft = clone(s.game.st);
    for (const q of queued) logic.applyAction(draft, HOST, q.a, ctx);   // 먼저 누르고 아직 줄 서 있는 버튼까지 한 것으로 보고
    const tryNow = logic.applyAction(draft, HOST, a, ctx);
    if (!tryNow || !tryNow.ok) return tryNow || fail('처리하지 못했습니다');
    // 대신 진행은 그사이 게임이 저절로 넘어갔으면(마감이 지나 다음 단계) 하지 않는다. 다음 단계를 또 넘겨 버리지 않게(평균의 3분의 2 검수 B)
    const sig = a.t === 'force' ? timerSig(logic, s.game.st) : null;
    s.hostQ = [...(s.hostQ || []), { at: now, gid: s.game.gid, a, ...(sig !== null ? { sig } : {}) }];
    this.dirty = true;
    return tryNow;
  }

  /** 줄 선 공용 화면 버튼 가운데 가장 먼저 누른 것. 게임이 바뀌었거나 끝났으면 버린다. */
  nextHostAction() {
    const s = this.s;
    if (s.phase === 'rules' && s.gb?.closing) return s.gb.closing;
    if (!s.hostQ || !s.hostQ.length) return null;
    const gid = s.phase === 'play' && s.game ? s.game.gid : null;
    if (s.hostQ.some((q) => q.gid !== gid)) { s.hostQ = s.hostQ.filter((q) => q.gid === gid); this.dirty = true; }
    let best = null;
    for (const q of s.hostQ) if (!best || q.at < best.at) best = q;
    return best;
  }

  applyHostAction(q) {
    const s = this.s;
    if (q === s.gb?.closing) {
      s.gb.closing = q.after || null;
      s.lastAt = Math.max(s.lastAt, q.at);
      this.dirty = true;
      try { this.hostCommand(q.type, q.payload, { now: s.lastAt }); } catch (err) { this.crash(err); }
      return;
    }
    s.hostQ = s.hostQ.filter((x) => x !== q);
    this.dirty = true;
    let result;
    if (q.sig !== undefined && timerSig(this.logic(), s.game.st) !== q.sig) {
      this.log('대신 진행을 건너뜀(그사이 게임이 넘어감)');
      result = { ok: false, skipped: true, error: '그사이 게임이 넘어가 대신 진행은 하지 않았습니다' };
    } else {
      const now = Math.max(q.at, s.lastAt);
      s.lastAt = now;
      result = this.gameAction(HOST, { gid: q.gid, a: q.a }, { now, at: q.at, key: null }) || fail('처리하지 못했습니다');
      if (!result.ok) this.log('공용 화면 버튼을 적용하지 못함', q.a.t, result.error);
    }
    // 적용한 결과를 남긴다(기록에는 넣지 않음). 누른 자리에서는 미리 해 본 결과만 알려 주므로, 0.3초 뒤 실제로 안 된 손 버튼은
    // 공용 화면에 이유를 띄운다(ChatGPT G-1213-235249 H1: 빼기를 누른 사이 그 사람이 먼저 통과한 경우 등). 자리 비움은 공용 화면이
    // 스스로 보내는 알림이라 띄우지 않는다. 크롬 시험은 lastHost로 누른 버튼이 실제로 적용됐는지 본다.
    this.lastHost = { n: ((this.lastHost && this.lastHost.n) || 0) + 1, t: q.a.t, pid: q.a.pid || null, ok: !!result.ok, skipped: !!result.skipped, error: result.ok ? null : result.error || null };
    if (!result.ok && q.a.t !== 'away') {
      const who = q.a.pid && s.roster[q.a.pid] ? `${s.roster[q.a.pid].name} 님을 빼지 못했습니다: ` : '';
      this.notices.push(who + (result.error || '처리하지 못했습니다'));
    }
  }

  /** 공용 화면에 띄울 알림(손으로 누른 버튼이 적용 때 안 된 까닭)을 꺼낸다. 꺼내면 비운다. */
  takeNotices() { const out = this.notices; this.notices = []; return out; }

  gameAction(uid, payload, ctx) {
    const s = this.s;
    const g = s.game;
    if (s.phase !== 'play' || !g) return fail('진행 중인 게임이 없습니다');
    if (!payload || payload.gid !== g.gid) return fail('지난 게임의 입력입니다');
    if (pausedAt(s, ctx.at)) return fail('일시정지 중입니다');
    if (uid !== HOST && g.inputNo != null && payload.inputNo !== g.inputNo) {
      return fail(payload.inputNo == null ? '새로고침한 뒤 다시 눌러 주세요' : '재개 전 입력입니다. 다시 눌러 주세요');
    }
    if (uid !== HOST && !g.players.includes(uid)) return fail('이 게임의 참가자가 아닙니다');
    const draft = clone(g.st);
    const allowance = spendable(s, uid);
    const result = this.logic().applyAction(draft, uid, payload.a || {}, { ...ctx, gb: allowance });
    if (result?.ok && result.gbCost !== undefined && !charge(s, uid, result.gbCost, ctx.now)) {
      return fail('이 게임에서 더는 갬빗을 쓸 수 없습니다');
    }
    this.note({ k: 'a', uid, ...(allowance === undefined ? {} : { gb: allowance }), a: clone(payload.a || {}), now: ctx.now, ok: !!(result && result.ok), key: ctx.key || null, at: ctx.at || null });
    if (!result || !result.ok) return result || fail('처리하지 못했습니다');
    g.st = draft;
    this.afterStep(ctx.now);
    return result;
  }

  // 부활전과 겹친 휴식의 준비 상태는 eve.revivalRest 하나가 기준이다.
  // 결과 화면의 dealer.rest는 기존 화면·봇과의 호환을 위한 투영이며 별도로 수정하지 않는다.
  readyRevivalRest(uid, on, ctx) {
    const s = this.s, d = s.dealer, rest = s.eve?.revivalRest;
    if (!d || !rest || ctx.at < rest.at || ctx.at >= rest.until || !rest.players.includes(uid))
      return fail('지금 휴식 대상이 아닙니다.');
    rest.ok = rest.ok.filter(id => id !== uid);
    if (on) rest.ok.push(uid);
    if (rest.ok.length === rest.players.length) rest.until = ctx.now;
    if (s.phase === 'result' && d.step.kind === 'revivalGroup' && d.rest?.at === rest.at) {
      d.rest = { at: rest.at, players: rest.players.slice(), ok: rest.ok.slice() };
      if (rest.until <= ctx.now) return this.advanceDealer(ctx.now);
    }
    return ok();
  }

  fireTimer(timer) {
    const s = this.s;
    const now = Math.max(timer.at, s.lastAt);
    s.lastAt = now;
    this.dirty = true;
    try {
      if (timer.talk) {
        delete s.rules.talkUntil;
        this.autoStart({ now: Math.max(now, this.conn.serverNow()) });
        return;
      }
      if (timer.dealer) {
        const result = this.advanceDealer(Math.max(now, this.conn.serverNow()));
        if (!result.ok) { s.dealer.issue = result.error; delete s.dealer.until; }
        return;
      }
      const draft = clone(s.game.st);
      this.logic().onTimer(draft, timer.id, { now });
      this.note({ k: 't', id: timer.id, now });
      const again = (this.logic().timers(draft) || []).some((t) => t.id === timer.id && t.at === timer.at);
      if (again) throw new Error(`타이머 ${timer.id}가 처리 뒤에도 그대로 남아 있습니다`);
      s.game.st = draft;
      this.afterStep(now);
    } catch (err) { this.crash(err); }
  }

  /** 처리한 일을 기록한다(테스트용). n은 이 일이 담길 기록 번호다. */
  note(entry) { if (this.journal) this.journal.push({ ...entry, n: this.s.n + 1 }); }

  afterStep(now) {
    const s = this.s;
    const logic = this.logic();
    revealUses(s, now);
    if (logic.isOver(s.game.st)) {
      s.result = { gameId: s.game.id, name: logic.meta.name, gid: s.game.gid, res: logic.getResult(s.game.st), at: now };
      s.phase = 'result';
      s.paused = null;
      if (s.dealer) this.dealerResult(Math.max(now, this.conn.serverNow()));
      if (s.game.role !== 'tiebreak') this.recordResult(now);
      // 탈락 정산이 끝난 라운드 경계만 사용한다. 연속 대결 사이에는 쉬지 않는다.
      const d = s.dealer;
      if (d && d.next?.kind !== 'revive' && ['death', 'prison'].includes(d.step.kind) && !s.eve.breakTaken && d.step.round?.no === breakAfter(s.plan.R) &&
          d.next && (d.next.index === d.step.index + 1 ||
            (d.next.issue && s.plan.revive?.after === d.step.round.no))) {
        const at = Math.max(now, this.conn.serverNow());
        s.eve.breakTaken = true;
        d.rest = { at, players: this.aliveIds(), ok: [] };
        d.until = at + BREAK_SECONDS * 1000;
      }
      if (d?.step.kind === 'revivalGroup' && !['revivalGroup', 'tiebreak'].includes(d.next?.kind)) {
        const rest = s.eve.revivalRest;
        if (!d.issue && rest && rest.until > now) {
          d.rest = { at: rest.at, players: rest.players.slice(), ok: rest.ok.slice() };
          d.until = Math.max(d.until, rest.until);
        }
      }
      // 기록과 정산을 마친 뒤의 상태만 저장한다. 이어 갈 때 결과 처리를 다시 호출하지 않는다.
      if (s.dealer) {
        const { next, champion, issue, retryTie } = s.dealer;
        if (champion) delete s.eve.resume;
        else if (retryTie) this.saveDealerStep(s.dealer.step, ['square-count']);
        else this.saveDealerStep(next, null, issue);
      }
      delete s.game.exchange;
    }
    if (s.gb) tradeWindow(s, s.phase === 'play' && s.game.role === 'main' && logic.gbBreak?.(s.game.st), now);
  }

  /**
   * 탈락 기록(저녁 한 판의 기억). 대기실에서 켜 두면 끝난 게임마다 누가 했고 어떤 순위였고 누가 탈락했는지를 방에 남기고,
   * 탈락한 사람을 명단에 표시한다. 꺼져 있으면(s.eve가 null) 아무것도 남기지 않는다. 중단한 게임과 오류로 끝난 게임은 남기지 않는다.
   *   s.eve = { at, games: 지금까지 남긴 게임 수, out: { uid: { n: 몇 번째 게임(뒤)인지, at, by: 'game' | 'host' } }, log: [...] }
   *   log의 한 줄은 게임({ k: 'game', n, id, name, at, players, ranks, out, alive })이거나 공용 화면에서 손으로 고친 것({ k: 'out' | 'in', uid, n, at })이다.
   *   alive(12.12-8부터): 이 게임의 탈락을 반영하기 전에 살아 있던 사람 수. 스코어카드가 이 게임이 살아 있는 사람 전원이 한
   *   게임(메인 매치)이었는지 알아보는 데 쓴다(core/scorecard.js). 게임 사이에 명단에서 내보낸 사람이 있어도 틀리지 않게 그때 센다.
   */
  recordResult(now) {
    const s = this.s;
    const eve = s.eve;
    if (!eve || !s.result) return;
    const res = s.result.res;
    // 게임 수는 기록 한 줄을 다 만든 뒤에 함께 올린다(ChatGPT 재검수 G-1218-110745 2). 전에는 먼저 올려서, 결과 모양이 잘못돼
    // 줄을 만들다 예외가 나면 게임 수만 늘고 줄은 없어 붙잡아 둔 우승이 풀리고 관리자 기록이 어긋났다(실제 게임에서 본 적은 없음).
    const n = eve.games + 1;
    const row = (r, rank) => ({ r: rank, ids: [...r.ids], ...(r.name ? { name: r.name } : {}), ...(r.label ? { l: r.label } : {}) });
    const out = (res.eliminated || []).filter((id) => s.roster[id]);
    // 부활전 게임(나눌까 가질까 등)이 되살린 사람: 지금 탈락 상태인 사람만. 게임 기록 한 줄에 rv로 남기고 탈락 표시를 지운다(QUESTIONS 56-바).
    // 손으로 되살리기(eve.in)와 달리 따로 'in' 줄을 쓰지 않는다. 스코어카드가 이 줄의 rv로 부활전임을 알고 사람 수를 맞춘다(core/scorecard.js).
    // 지난 탈락 이력은 이전 게임 줄의 out에 그대로 남는다. 다시 떨어지면 새로 out에 들어간다.
    const rv = (res.revived || []).filter((id) => isActive(s, id) && eve.out[id]);
    const line = {
      k: 'game', n, id: s.result.gameId, name: s.result.name, at: now, players: [...s.game.players],
      ...(s.game.role ? { role: s.game.role } : {}),
      ranks: [...(res.rankings || []).map((r) => row(r, r.rank)), ...(res.unranked || []).map((r) => row(r, null))],
      out,
      ...(Array.isArray(res.revived) ? { rv } : {}),             // 부활전 게임만(아무도 못 돌아왔으면 빈 배열)
      alive: this.aliveIds().length,                             // 아래에서 이 게임의 탈락을 반영하기 전에 센다
    };
    eve.log.push(line);
    eve.games = n;
    for (const id of out) if (!eve.out[id]) eve.out[id] = { n, at: now, by: 'game' };
    for (const id of rv) delete eve.out[id];
    walletResult(s, now, out, rv);
  }

  crash(err) {
    const s = this.s;
    this.log('게임 처리 중 오류', err);
    s.lastError = `게임 처리 중 오류가 나서 중단했습니다: ${err && err.message ? err.message : err}`;
    delete s.dealer;
    undoExchange(s, this.conn.serverNow());
    if (s.game) { s.game = null; s.result = null; s.paused = null; s.phase = 'lobby'; }
    tradeWindow(s, false);
    return fail('게임 오류');
  }

  // ----- 공용 화면의 버튼 -----
  command(type, payload = {}) {
    if (this.stopped || !this.s) return fail('공용 화면이 멈춰 있습니다');
    if (this.halted) return fail('공용 화면 사용 기간이 끝나 진행을 멈췄습니다');
    const s = this.s;
    const now = Math.max(this.conn.serverNow(), s.lastAt);
    if (type === 'dealer.start' && (s.phase !== 'lobby' || !s.plan)) return fail('대기실에서 오늘 게임을 먼저 저장해 주세요.');
    if (s.lockRequest) return fail('참가 명단을 확인하고 있습니다');
    if (type === 'game.resume' && currentWait(s)) return fail('연결을 기다리고 있습니다');
    // 이미 진행 중인 구판 방(ver 1)의 명단을 현재 준비 표시로 추측하지 않는다.
    if (s.ver >= 2 && !s.rosterLock && (type === 'eve.start' || type === 'dealer.start' || type === 'setup.rules')) {
      if (!this.connected) return fail('연결된 뒤 다시 눌러 주세요');
      if (this.grantUntil !== null && now >= this.grantUntil) return fail('공용 화면 사용 기간이 끝났습니다');
      if (type === 'eve.start' && (s.phase !== 'lobby' || s.eve)) return fail('대기실에서만 시작할 수 있습니다');
      if (type === 'setup.rules' && (s.phase !== 'setup' || !s.setup.gameId)) return fail('먼저 게임을 고르세요');
      if (type === 'setup.rules') {
        // 선택 자체가 불가능한 경우에는 기존처럼 선택 화면에서 바로 고친다.
        const problem = problemWith(this.games.get(s.setup.gameId).meta, s.setup.picked.length);
        if (problem) return fail(problem);
      }
      s.lockRequest = { type, at: now };
      this.dirty = true;
      this.pump();
      return { ok: true, pending: true };
    }
    // 메인 규칙 안내가 끝날 때, 먼저 보낸 우편이 아직 순서를 기다리고 있을 수 있다.
    // 창을 실제로 닫을 버튼만 pump에 맡긴다. 같은 시각이면 참가자의 입력을 먼저 처리한다.
    // 안내를 열자마자 같은 순간에 시작한 경우에는 폰에 창을 보낸 적이 없어 바로 진행한다.
    if (s.phase === 'rules' && s.gb?.window && type.startsWith('rules.')) {
      // 자동 낭독 종료 직후에도 진행자가 누른 시작·뒤로를 잃지 않는다. 앞선 읽기에서
      // 과반으로 이미 시작했으면 tradeWindow(false)가 뒤따르는 버튼까지 비운다.
      const pending = s.gb.closing;
      if (pending?.type === 'rules.read' && !pending.after && (type === 'rules.start' || type === 'rules.back')) {
        pending.after = { at: now, type, payload: clone(payload) };
        this.dirty = true;
        this.pump();
        return ok();
      }
      if (pending) return fail('먼저 주고받은 갬빗을 확인하고 있습니다');
      // 과반을 채울 준비 입력도 아직 도착 중일 수 있다. 지금 보이는 과반 여부로 낭독 종료를 앞당기지 않는다.
      const read = type === 'rules.read' && payload?.n === s.rules.n;
      if ((type === 'rules.start' || type === 'rules.back' || read) && (now > s.gb.window.at || this.pending.size)) {
        s.gb.closing = { at: now, type, payload: clone(payload) };
        this.dirty = true;
        this.pump();
        return ok();
      }
    }
    // 일시정지를 누를 때, 게임에 넘기는 공용 화면 버튼(대신 진행·참가자 빼기·자리 비움)을 누를 때, 멈춰 있는 동안에는 게임 시계(s.lastAt)를
    // 지금으로 당기지 않는다. 누르기 전에 서버에 들어온 입력이 늦게 도착해도 들어온 시각 그대로 판정하기 위해서다(재검수 3차 ①,
    // 평균의 3분의 2 검수 A). 이 버튼들은 누른 시각에 줄을 세웠다가 pump가 시각 순서대로 처리한다. 재개는 시계를 지금으로 옮긴다.
    const frozen = s.phase === 'play' && (type === 'game.pause' || HOST_QUEUED.has(type) || (s.paused && type !== 'game.resume'));
    if (!frozen && type !== 'rules.scene') s.lastAt = now;
    let result;
    try { result = this.hostCommand(type, payload, { now }) || ok(); } catch (err) { result = this.crash(err); }
    this.dirty = true;
    this.pump();
    return result;
  }

  // 추첨은 방의 저장된 난수기로 딱 한 번 한다. 다시 열면 같은 순서와 마감으로 연출만 이어진다.
  startDraw(step, now, previousOrder = null) {
    const s = this.s;
    if (step.issue) return fail(step.issue);
    if (step.kind === 'revive') return this.openRevival(step, now);
    if (step.kind === 'revivalGroup') return this.openRevivalGroup(step, now);
    if (step.kind === 'tiebreak') return this.openTiebreak(step, now);
    if (s.eve?.revivalRest?.until > now) return fail('부활전과 함께 시작한 휴식이 아직 끝나지 않았습니다.');
    const alive = this.aliveIds();
    if (![...step.players, ...(step.queue || [])].every(id => alive.includes(id))) return fail('명단이 바뀌어 추첨을 멈췄습니다.');
    const ids = candidates(this.games, step, problemWith, s.eve?.log);
    if (!ids.length) return fail(`${summarize(step)} 조건에 맞는 자동 대진이 없습니다. 대기실에서 직접 진행해 주세요.`);
    // 이미 추첨한 경기를 취소했다가 돌아와도 종목과 대진은 그대로다.
    const order = previousOrder || rngOf(s, 'rng').shuffle(ids);
    const gameId = order[order.length - 1], role = roleOf(step.kind);
    const picked = alive.filter(id => step.players.includes(id));
    if (s.gb) s.gb.show = null;
    if (s.eve) delete s.eve.revivalRest;
    s.game = s.result = s.rules = null;
    s.phase = 'setup';
    s.setup = { gameId, role, picked, ...(role === 'main' && canBuy(gameId) ? { gbEnabled: true, notice: true } : {}) };
    const until = now + (order.length === 1 ? 3500 : 7200);
    s.dealerSeq = (s.dealerSeq || 0) + 1;
    s.dealer = { step, order, at: now, until, serial: s.dealerSeq };
    this.saveDealerStep(step, order);
    return ok();
  }

  revivalEligible() { return this.activeIds().filter(id => this.s.eve?.out[id]); }

  openRevival(step, now) {
    const s = this.s;
    if (!step.stage) {
      autoSettle(s, this.aliveIds(), now);
      step = { ...step, stage: 'enroll', eligible: this.revivalEligible(), joined: [], deadline: now + REVIVAL_ENROLL_MS };
    } else if (step.eligible.some(id => !this.revivalEligible().includes(id))) return fail('부활전 참가 명단을 확인해 주세요.');
    s.game = s.result = s.rules = null;
    s.phase = 'setup';
    s.setup = { gameId: null, picked: [] };
    s.dealer = { step, order: [], at: now, until: step.deadline, serial: ++s.dealerSeq };
    this.saveDealerStep(step, null);
    return ok();
  }

  revivalNext(step, count, alive) {
    const s = this.s, plan = readPlan(s.plan);
    const input = revivalPlanInput(plan, count, alive.length);
    if (!input) return { issue: '부활 인원이 달라졌습니다. 남은 라운드의 입장 인원을 대기실에서 확인해 주세요.' };
    const nextPlan = checkPlan(input);
    if (!nextPlan.ok || nextPlan.rounds.slice(0, step.index).some((r,i) => JSON.stringify(r) !== JSON.stringify(plan.rounds[i])))
      return { issue: '남은 라운드의 인원을 자동으로 맞출 수 없습니다. 대기실에서 확인해 주세요.' };
    const next = seats(nextPlan, nextPlan.revive ? step.index + 1 : step.index, alive);
    if (next.issue) return next;
    if (!candidates(this.games, next, problemWith).length) return { issue: '부활 뒤 자동 대진을 만들 수 없습니다. 대기실에서 확인해 주세요.' };
    s.plan = { ...planSaved(nextPlan), at: s.plan.at };
    return next;
  }

  advanceRevival(now) {
    const s = this.s, d = s.dealer, step = d.step;
    if (step.stage === 'done') return this.startDraw(d.next, now);
    if (step.stage === 'enroll') {
      if (now < step.deadline) return fail('부활전 신청 시간이 남아 있습니다.');
      const joined = step.joined.filter(id => this.revivalEligible().includes(id));
      const groups = revivalGroups(joined, step.round.count, rngOf(s, 'rng').shuffle);
      if (groups === null) {
        d.issue = '조마다 2~7명이 되지 않아 자동 부활전을 열 수 없습니다. 대기실에서 참가 명단을 확인해 주세요.';
        delete d.until; this.saveDealerStep(step, null, d.issue); return ok();
      }
      if (!groups.length) {
        for (const uid of joined) {
          delete s.eve.out[uid];
          s.eve.log.push({ k: 'in', uid, n: s.eve.games, at: now });
          reviveWallet(s, uid, [{ ids: [uid], amount: 5, unit: '갬빗' }], now);
        }
        s.eve.revivalDone = { after: step.round.after, winners: joined, at: now };
        const next = this.revivalNext(step, joined.length, this.aliveIds());
        if (step.round.after === breakAfter(s.plan.R) && !s.eve.breakTaken) {
          s.eve.breakTaken = true;
          s.eve.revivalRest = { at: now, until: now + BREAK_SECONDS * 1000, players: this.aliveIds().filter(id => !joined.includes(id)), ok: [] };
        }
        d.step = { ...step, stage: 'done', winners: joined }; d.next = next;
        if (next.issue) { d.issue = next.issue; delete d.until; }
        else d.until = Math.max(now + 20000, s.eve.revivalRest?.until || 0);
        this.saveDealerStep(next, null, next.issue);
        return ok();
      }
      const readUntil = now + REVIVAL_READ_MS * new Set(groups.map(g => g.id)).size;
      return this.openRevival({ ...step, stage: 'brief', joined, groups, ready: [], readUntil,
        deadline: readUntil + PREPARATION_SECONDS * 1000 }, now);
    }
    if (step.stage !== 'brief' || now < step.readUntil || (now < step.deadline && step.ready.length !== step.joined.length))
      return fail('설명과 작전 준비가 끝나지 않았습니다.');
    return this.openRevivalGroup({ index: step.index, kind: 'revivalGroup', round: step.round, group: 0,
      groups: step.groups, players: step.groups[0].players, winners: [] }, now);
  }

  openRevivalGroup(step, now) {
    const s = this.s, group = step.groups?.[step.group];
    if (!group || group.players.some(id => !this.revivalEligible().includes(id)) ||
        JSON.stringify(group.players) !== JSON.stringify(step.players) ||
        !candidates(this.games, step, problemWith).includes(group.id)) return fail('부활전 조의 참가 명단을 다시 확인해 주세요.');
    if (!s.eve.breakTaken && step.round.after === breakAfter(s.plan.R)) {
      s.eve.breakTaken = true;
      s.eve.revivalRest = { at: now, until: now + BREAK_SECONDS * 1000, players: this.aliveIds(), ok: [] };
    }
    s.game = s.result = null;
    s.setup = { gameId: group.id, role: 'revival', picked: group.players.slice() };
    s.dealer = { step, order: [group.id], at: now, serial: ++s.dealerSeq };
    s.phase = 'rules';
    s.rulesSeq = (s.rulesSeq || 0) + 1;
    s.rules = { n: s.rulesSeq, g: s.rulesSeq, read: true, strategy: true, talkStarted: true, ok: {} };
    this.saveDealerStep(step, [group.id]);
    return ok();
  }

  revivalResult(now) {
    const s = this.s, step = s.dealer.step, res = s.result.res;
    const result = revivalWinner(step.players, res);
    let issue, next;
    res.revived = []; res.eliminated = []; res.rewards = [];
    if (!result || step.players.some(id => !this.revivalEligible().includes(id))) issue = '부활전 순위나 참가 명단을 확인해 주세요.';
    else if (result.ties) next = this.tieStep(step, [{ rank: 1, ids: result.ties, slots: 1, pending: ['부활'] }]);
    else {
      ({ next, issue } = this.revivalMove(step, result.winner, now));
    }
    s.dealer = { serial: ++s.dealerSeq, step, next, ...(issue ? { issue } : { until: now + 20000 }) };
  }

  revivalMove(step, winner, now) {
    const s = this.s, res = s.result.res, winners = [...step.winners, winner];
    res.revived = [winner];
    res.rewards = [{ ids: [winner], amount: 5, unit: '갬빗', note: '부활한 사람에게 지급' }];
    if (step.group + 1 < step.groups.length) {
      const group = step.group + 1;
      return { next: { ...step, group, players: step.groups[group].players, winners } };
    }
    s.eve.revivalDone = { after: step.round.after, winners, at: now };
    const next = this.revivalNext(step, winners.length, [...this.aliveIds(), winner]);
    return { next, issue: next.issue };
  }

  tieStep(origin, groups) {
    return { kind: 'tiebreak', index: origin.index, round: origin.round, origin,
      originN: this.s.eve.games + 1, originGame: this.s.game.id, alive: this.aliveIds(),
      groups, group: 0, players: groups[0].ids.slice(), resolved: [] };
  }

  tieValid(step) {
    const s = this.s, group = step.groups?.[step.group], line = s.eve?.log.at(-1);
    const eligible = step.origin.kind === 'revivalGroup' ? this.revivalEligible() : this.aliveIds();
    return group && line?.k === 'game' && line.n === step.originN && line.id === step.originGame &&
      s.eve.games === step.originN &&
      JSON.stringify(step.alive) === JSON.stringify(this.aliveIds()) &&
      JSON.stringify(group.ids) === JSON.stringify(step.players) &&
      step.origin.players.every(id => eligible.includes(id)) &&
      candidates(this.games, step, problemWith).length === 1;
  }

  openTiebreak(step, now) {
    const s = this.s;
    if (!this.tieValid(step)) return fail('동점전 원래 경기와 참가 명단을 다시 확인해 주세요.');
    s.game = s.result = null;
    s.setup = { gameId: 'square-count', role: 'tiebreak', picked: step.players.slice() };
    s.dealer = { step, order: ['square-count'], at: now, serial: ++s.dealerSeq };
    s.phase = 'rules';
    s.rulesSeq = (s.rulesSeq || 0) + 1;
    s.rules = { n: s.rulesSeq, g: s.rulesSeq, read: true, strategy: true, talkStarted: true, ok: {} };
    this.saveDealerStep(step, ['square-count']);
    return ok();
  }

  tieResult(now) {
    const s = this.s, step = s.dealer.step, res = s.result.res;
    const group = step.groups[step.group], winners = (res.rankings || []).flatMap(r => r.ids);
    const stop = issue => { s.dealer = { serial: ++s.dealerSeq, step, issue }; };
    if (!this.tieValid(step) || winners.length > group.slots ||
        new Set(winners).size !== winners.length || winners.some(id => !step.players.includes(id)) ||
        s.game.st.passed.length !== winners.length || s.game.st.fills.length)
      return stop('동점 판정과 원래 경기의 참가 명단·기록을 다시 확인해 주세요.');
    if (winners.length < group.slots) {
      // 아직 원 경기의 탈락·부활 또는 지갑을 정산하지 않았다. 이전 조 결과만
      // 보존하고 지금 조 전체가 새 문제·0점으로 다시 시작할 수 있게 저장한다.
      s.dealer = { serial: ++s.dealerSeq, step, retryTie: true,
        issue: '동점이 아직 가려지지 않았어요. 대기실로 나간 뒤 ‘동점 판정 이어서 하기’를 누르면 같은 사람들이 새 문제로 다시 겨룹니다.' };
      return;
    }
    const resolved = [...step.resolved, winners];
    if (step.group + 1 < step.groups.length) {
      const group = step.group + 1;
      const next = { ...step, group, resolved, players: step.groups[group].ids.slice() };
      s.dealer = { serial: ++s.dealerSeq, step, next, until: now + 20000 };
      return;
    }
    const origin = step.origin, line = s.eve.log.at(-1);
    let move;
    if (origin.kind === 'revivalGroup') {
      move = this.revivalMove(origin, winners[0], now);
      line.rv = [winners[0]];
      delete s.eve.out[winners[0]];
      reviveWallet(s, winners[0], res.rewards, now);
    } else {
      // 다음 대진 판정에만 사용한다. 원 순위와 메인 갬빗은 변경하지 않는다.
      const ranks = line.ranks.filter(r => !step.groups.some(g => g.rank === r.r))
        .map(r => ({ rank: r.r, ids: r.ids.slice() }));
      for (const [i, g] of step.groups.entries()) {
        const won = resolved[i];
        won.forEach((id, j) => ranks.push({ rank: g.rank + j, ids: [id] }));
        const remain = g.ids.filter(id => !won.includes(id));
        if (remain.length) ranks.push({ rank: g.rank + won.length, ids: remain });
      }
      move = progression(readPlan(s.plan), origin, { rankings: ranks }, this.aliveIds(), step.originGame, rngOf(s, 'rng').shuffle);
      if (!move.out || move.ties || move.issue) return stop(move.issue || '동점 판정과 원래 순위를 확인해 주세요.');
      res.eliminated = move.out;
      line.out = move.out.slice();
      for (const id of move.out) if (!s.eve.out[id]) s.eve.out[id] = { n: line.n, at: now, by: 'game' };
      for (const id of move.out) loseWallet(s, id, now);
    }
    // 원 경기와 경계 판정의 연결 기록. 별도 경기를 추가하거나 원 순위를 덮지 않는다.
    line.tiebreak = step.groups.map((g, i) => ({ rank: g.rank, ids: g.ids.slice(), winners: resolved[i] }));
    const next = move.next;
    const issue = move.issue || next?.issue || (next && !candidates(this.games, next, problemWith).length ? '다음 대진 조건을 확인해 주세요.' : null);
    s.dealer = { serial: ++s.dealerSeq, step: origin, ...move, ...(issue ? { issue } : { until: now + 20000 }) };
  }

  // 공용 화면의 복구 기록에만 쓰는 대진 확인용 정보.
  dealerCheckpoint() {
    const s = this.s, e = s.eve;
    return { plan: planSaved(s.plan), games: e.games, logSize: e.log.length,
      last: e.log.at(-1) || null, alive: this.aliveIds(), out: e.out };
  }

  saveDealerStep(step, order, issue) {
    const s = this.s;
    s.eve.resume = clone({ serial: s.dealerSeq, ...this.dealerCheckpoint(), step, order, issue });
  }

  // 새 틀로 시작하려면 진행자가 현재 생존 명단으로 직접 저장해야 한다.
  // 저장 뒤 다시 명단이나 경기 기록이 바뀌면 그 틀로는 시작하지 않는다.
  dealerRestartReady() {
    const s = this.s, restart = s.eve?.resume?.restart;
    if (!restart || !s.plan || !this.dealerResume()?.issue) return false;
    if (JSON.stringify(restart) !== JSON.stringify(this.dealerCheckpoint())) return false;
    const plan = readPlan(s.plan);
    if (!plan.ok) return false;
    const step = seats(plan, 0, this.aliveIds());
    return !step.issue && candidates(this.games, step, problemWith, s.eve.log).length > 0;
  }

  // 미리보기와 확정이 같은 검사를 거친다. 인원수가 같아도 순서나 참가자를 짐작하지 않는다.
  dealerResume() {
    const s = this.s, e = s.eve, saved = e?.resume;
    if (!saved) return null;
    const { step, order, serial } = saved;
    const equal = (a, b) => JSON.stringify(a) === JSON.stringify(b);
    if (!s.plan || !equal(saved.plan, planSaved(s.plan)))
      return { issue: '저장한 게임 틀이 달라졌어요. 이전 틀과 기록이 맞으면 이어 갈 수 있어요.' };
    if (!equal(saved.alive, this.aliveIds()) || !equal(saved.out, e.out)) {
      const alive = this.aliveIds();
      const changed = [...new Set([...saved.alive.filter(id => !alive.includes(id)),
        ...alive.filter(id => !saved.alive.includes(id)),
        ...Object.keys({ ...saved.out, ...e.out }).filter(id => !equal(saved.out[id], e.out[id]))])];
      const names = changed.map(id => s.roster[id]?.name || '명단에 없는 참가자').join(', ');
      return { issue: (names ? names + ' 님의 생존·탈락 또는 참가 상태가 바뀌었어요. ' : '') +
        '남은 참가자나 탈락 기록이 달라져 이어 갈 수 없어요.' };
    }
    if (e.games !== saved.games || e.log.length !== saved.logSize || !equal(saved.last, e.log.at(-1) || null))
      return { issue: '마지막 경기나 참가 기록이 달라져 이어 갈 수 없어요.' };
    if (saved.issue) return { issue: saved.issue };
    const plan = readPlan(s.plan);
    if (!plan.ok || !step || serial !== s.dealerSeq ||
        !equal(step.round, plan.rounds[step.index]) || !Array.isArray(step.players) ||
        ![...step.players, ...(step.queue || [])].every(id => (step.kind === 'revivalGroup' || step.kind === 'tiebreak' && step.origin.kind === 'revivalGroup') ? this.revivalEligible().includes(id) : saved.alive.includes(id)) ||
        (step.kind === 'revive' && step.eligible?.some(id => !this.revivalEligible().includes(id))))
      return { issue: '다음 대진과 저장된 라운드가 맞지 않아요.' };
    if (step.kind === 'tiebreak' && !this.tieValid(step)) return { issue: '동점 판정과 원래 경기의 참가 명단·기록을 다시 확인해 주세요.' };
    const ids = candidates(this.games, step, problemWith, e.log);
    if (!ids.length || (order && (order.length !== ids.length || !ids.every(id => order.includes(id)))))
      return { issue: '이어 갈 대진에 맞는 추첨 후보가 달라졌어요.' };
    return { step, serial, order, ids };
  }

  dealerResult(now) {
    const s = this.s, d = s.dealer;
    if (d.step.kind === 'revivalGroup') return this.revivalResult(now);
    if (d.step.kind === 'tiebreak') return this.tieResult(now);
    const res = s.result.res;
    const move = progression(readPlan(s.plan), d.step, res, this.aliveIds(), s.game.id, rngOf(s, 'rng').shuffle);
    if (move.out) res.eliminated = move.out;
    if (move.issue) res.eliminated = [];
    // 이전 안내의 건너뛰기 요청이 새 추첨에 적용되지 않도록 식별 번호를 바꾼다.
    if (move.ties) {
      const next = this.tieStep(d.step, move.ties);
      s.dealer = { serial: ++s.dealerSeq, step: d.step, next, until: now + 20000 };
      return;
    }
    const next = move.next;
    let issue = move.issue || next?.issue;
    if (!issue && next && !candidates(this.games, next, problemWith).length) {
      issue = summarize(next) + ' 대진은 직접 정해 주세요. 자동 진행을 멈췄습니다.';
    }
    s.dealer = { serial: ++s.dealerSeq, step: d.step, ...move, ...(issue ? { issue } : { until: now + 20000 }) };
  }

  advanceDealer(now) {
    const s = this.s, d = s.dealer;
    if (s.phase === 'result') {
      // 수동 안내가 이미 확정된 경우만 휴식을 닫는다.
      // 다음 추첨이 거부되면 기존 화면·마감을 그대로 보존한다.
      if (d.rest && d.issue) {
        delete d.rest;
        delete d.until;
        return ok();
      }
      if (d.champion) return this.hostCommand('result.close', {}, { now });
      return this.startDraw(d.next, now);
    }
    if (d.step.kind === 'revive') return this.advanceRevival(now);
    const okList = this.aliveIds().filter(id => d.step.players.includes(id));
    if (okList.length !== d.step.players.length) return fail('참가자 명단이 바뀌었습니다. 다시 확인해 주세요.');
    return this.hostCommand('setup.rules', {}, { now, drawn: true });
  }

  hostCommand(type, p, ctx) {
    const s = this.s;
    if (s.dealer && s.phase === 'setup' && type.startsWith('setup.') && type !== 'setup.close' && !ctx.drawn) return fail('자동 추첨 중입니다.');
    if (s.ver >= 2 && !s.rosterLock && !ctx.members && (type === 'eve.start' || type === 'dealer.start' || type === 'setup.rules')) {
      return fail('먼저 참가 명단을 확인해 주세요');
    }
    const rng = rngOf(s, 'rng');
    switch (type) {
      case 'check.open': if (s.phase !== 'lobby') return fail('대기실에서만 열 수 있습니다'); s.phase = 'check'; s.check = { secret: null, order: null, sense: null, rounds: 0 }; return ok();
      case 'check.sense': {                                       // 소리·진동 점검을 시작하거나 처음부터 다시 한다
        if (s.phase !== 'check') return fail('점검 화면이 아닙니다');
        s.check.sense = { n: ((s.check.sense && s.check.sense.n) || 0) + 1, got: {} };
        s.sensed = true;                                           // 이 방에서 소리·진동 점검을 한 번이라도 했다(대기실 안내를 끄는 데 쓴다)
        return ok();
      }
      case 'check.secret': {
        if (s.phase !== 'check') return fail('점검 화면이 아닙니다');
        const codes = {};
        const used = new Set();
        for (const uid of this.activeIds()) { let c; do { c = String(100 + rng.int(900)); } while (used.has(c)); used.add(c); codes[uid] = c; }
        s.check.secret = { codes, shown: false };
        return ok();
      }
      case 'check.reveal': if (s.phase !== 'check' || !s.check.secret) return fail('먼저 번호를 보내야 합니다'); s.check.secret.shown = true; return ok();
      case 'check.order': if (s.phase !== 'check') return fail('점검 화면이 아닙니다'); s.check.rounds++; s.check.order = { open: true, n: s.check.rounds, taps: [] }; return ok();
      case 'check.orderStop': if (s.phase !== 'check' || !s.check.order) return fail('순서 점검 중이 아닙니다'); s.check.order.open = false; return ok();
      case 'check.close': if (s.phase !== 'check') return fail('점검 화면이 아닙니다'); s.phase = 'lobby'; s.check = null; return ok();
      case 'kick': {
        if (s.phase !== 'lobby') return fail('대기실에서만 내보낼 수 있습니다');
        if (!isActive(s, p.uid)) return fail('명단에 없습니다');
        leaveRoster(s, p.uid, ctx.now, 'kick');
        loseWallet(s, p.uid, ctx.now);
        return ok();
      }
      case 'dealer.resume': {
        if (s.phase !== 'lobby') return fail('대기실에서만 이어 갈 수 있습니다.');
        const saved = this.dealerResume();
        if (saved?.issue) return fail(saved.issue);
        if (!saved || saved.serial !== p.serial) return fail('지금 대진을 다시 확인해 주세요.');
        return this.startDraw(saved.step, ctx.now, saved.order);
      }
      case 'dealer.start': {
        if (s.phase !== 'lobby' || !s.plan) return fail('대기실에서 오늘 게임을 먼저 저장해 주세요.');
        const resume = this.dealerResume();
        if (resume && !this.dealerRestartReady())
          return fail(resume.issue ? resume.issue + ' 지금 남은 인원으로 틀을 다시 저장해 주세요.' :
            '대기실에서 다음 대진을 확인하고 이어 가세요.');
        const plan = readPlan(s.plan);
        if (!plan.ok) return fail(plan.reason);
        const step = seats(plan, 0, ctx.members || this.aliveIds());
        if (step.issue) return fail(step.issue);
        if (!candidates(this.games, step, problemWith, s.eve?.log).length) return fail('첫 게임 조건에 맞는 추첨 후보가 없습니다.');
        if (!s.eve) {
          const start = this.hostCommand('eve.start', {}, ctx);
          if (!start.ok) return start;
        }
        return this.startDraw(step, ctx.now);
      }
      case 'dealer.advance': case 'dealer.hold': {
        const d = s.dealer;
        if (!d || d.step.kind === 'revive' || d.rest || d.issue || d.serial !== p.serial || !['result', 'setup'].includes(s.phase)) return fail('이미 지나간 안내입니다.');
        if (type === 'dealer.advance') return this.advanceDealer(ctx.now);
        if (s.phase !== 'result') return fail('결과 화면에서만 멈출 수 있습니다.');
        if (Number.isFinite(d.until)) { d.left = Math.max(1000, d.until - ctx.now); delete d.until; }
        else if (Number.isFinite(d.left) && d.left > 0) { d.until = ctx.now + d.left; delete d.left; }
        else return fail('자동 진행 마감이 없습니다.');
        return ok();
      }
      case 'eve.start': {                                         // 탈락 기록을 켠다. 지금 명단의 모두가 생존자로 시작한다
        if (s.phase !== 'lobby') return fail('대기실에서만 시작할 수 있습니다');
        if (s.eve) return fail('이미 탈락을 기록하는 중입니다');
        if (ctx.members) s.rosterLock = { at: ctx.now, members: ctx.members };
        s.eve = { at: ctx.now, games: 0, out: {}, log: [] };
        s.gb = newWallet(this.activeIds());
        return ok();
      }
      case 'eve.end': {                                           // 탈락 기록을 끈다. 생존·탈락 표시와 지난 게임 기록이 지워진다
        if (s.phase !== 'lobby') return fail('대기실에서만 끝낼 수 있습니다');
        if (!s.eve) return fail('탈락을 기록하는 중이 아닙니다');
        s.eve = null;
        s.gb = null;
        return ok();
      }
      case 'eve.out': case 'eve.in': {                            // 공용 화면에서 손으로 고치기: 탈락 처리 / 되살리기
        if (s.phase !== 'lobby') return fail('대기실에서만 고칠 수 있습니다');
        if (!s.eve) return fail('탈락을 기록하는 중이 아닙니다');
        if (!isActive(s, p.uid)) return fail('명단에 없습니다');
        const isOut = !!s.eve.out[p.uid];
        if (type === 'eve.out') {
          if (isOut) return fail('이미 탈락한 참가자입니다');
          s.eve.out[p.uid] = { n: s.eve.games, at: ctx.now, by: 'host' };
          loseWallet(s, p.uid, ctx.now);
        } else {
          if (!isOut) return fail('탈락한 참가자가 아닙니다');
          delete s.eve.out[p.uid];
          reviveWallet(s, p.uid, [], ctx.now);
        }
        s.eve.log.push({ k: type === 'eve.out' ? 'out' : 'in', uid: p.uid, n: s.eve.games, at: ctx.now });
        return ok();
      }
      case 'gb.settle': case 'gb.show': case 'gb.hide':
        if (this.grantUntil !== null && this.conn.serverNow() >= this.grantUntil) return fail('공용 화면 사용 기간이 끝났습니다');
        return walletCommand(s, type, p, ctx.now, this.aliveIds());
      case 'plan.save': {
        // 오늘 게임 짜기(QUESTIONS 55, YS 12-14 "고친 뒤 대기실에 붙이기"): 공용 화면에서 정한 틀(총 인원, 라운드 수, 라운드별 입장 인원,
        // 감옥동/데스매치, 패자부활전, 결승 방식)을 이 방에 남긴다. 공용 화면을 껐다 켜거나 다른 기기에서 다시 열어도 남는다.
        // 자동 추첨을 시작할 때만 이 틀을 쓴다. 계획 원본은 폰에 보내지 않는다.
        // 화면이 보낸 값을 그대로 믿지 않고 day-plan.js의 check로 다시 본 뒤 저장할 일곱 값만 남긴다(망가진 값이 방에 들어가지 않게).
        if (s.phase !== 'lobby') return fail('대기실에서만 저장할 수 있습니다');
        // 사용 기간이 이미 끝났으면 바꾸지 않는다(GPT 검수 G-1214-140429 B: 노트북이 잠들었다 깨어 끝 시각 처리보다 저장을 먼저 누르면,
        // 메모리의 틀만 바뀌고 바로 뒤 pump가 멈춰 서버에는 남지 않았다). 멈추는 것은 command 뒤의 pump가 한다.
        if (this.grantUntil !== null && this.conn.serverNow() >= this.grantUntil) return fail('공용 화면 사용 기간이 끝나 저장할 수 없습니다');
        const plan = checkPlan(p.plan);
        if (!plan.ok) return fail(plan.reason || '오늘 게임 틀이 맞지 않습니다');
        s.plan = { ...planSaved(plan), at: ctx.now };
        if (s.eve?.resume) {
          delete s.eve.resume.restart;
          // 같은 틀로 되돌려 이어 가기가 유효해졌으면 원래 다음 대진을 우선한다.
          const first = seats(plan, 0, this.aliveIds());
          if (this.dealerResume()?.issue && !first.issue && candidates(this.games, first, problemWith, s.eve.log).length)
            s.eve.resume.restart = clone(this.dealerCheckpoint());
        }
        return ok();
      }
      case 'setup.open':
        if (s.phase !== 'lobby') return fail('대기실에서만 열 수 있습니다');
        if (s.gb) s.gb.show = null;
        s.phase = 'setup'; s.setup = { gameId: null, picked: [] }; return ok();
      case 'setup.close': if (s.phase !== 'setup') return fail('게임 선택 화면이 아닙니다'); delete s.dealer; s.phase = 'lobby'; s.setup = null; return ok();
      case 'setup.game': {
        if (s.phase !== 'setup') return fail('게임 선택 화면이 아닙니다');
        const logic = this.games.get(p.id);
        if (!logic) return fail('없는 게임입니다');
        const ids = this.eligibleIds(logic.meta);                  // 탈락 기록 중에는 생존자만(부활전 게임은 탈락한 사람만) 미리 고른다
        const role = p.role ?? defaultRole(logic.meta);
        if (!supportsRole(logic.meta, role, !!s.gb)) return fail('게임의 역할이 맞지 않습니다');
        const same = s.setup.gameId === p.id;
        s.setup = { gameId: p.id, role, picked: same ? s.setup.picked : !problemWith(logic.meta, ids.length) ? ids : [],
          ...(s.gb && role === 'main' && canBuy(p.id) ? { gbEnabled: true, notice: p.notice !== false } : {}) };
        return ok();
      }
      case 'setup.toggle': {
        if (s.phase !== 'setup' || !s.setup.gameId) return fail('먼저 게임을 고르세요');
        if (!this.activeIds().includes(p.uid)) return fail('명단에 없습니다');
        const revive = this.games.get(s.setup.gameId).meta.kind === 'revive';
        if (s.eve && revive && !s.eve.out[p.uid]) return fail('부활전에는 탈락한 사람만 나올 수 있습니다');
        if (s.eve && !revive && s.eve.out[p.uid]) return fail('탈락한 참가자입니다. 대기실에서 되살린 뒤에 고를 수 있습니다');
        const i = s.setup.picked.indexOf(p.uid);
        if (i >= 0) s.setup.picked.splice(i, 1); else s.setup.picked.push(p.uid);
        return ok();
      }
      case 'setup.all': if (s.phase !== 'setup' || !s.setup.gameId) return fail('먼저 게임을 고르세요'); s.setup.picked = this.eligibleIds(this.games.get(s.setup.gameId).meta); return ok();
      case 'setup.none': if (s.phase !== 'setup' || !s.setup.gameId) return fail('먼저 게임을 고르세요'); s.setup.picked = []; return ok();
      case 'setup.rules': {
        if (s.phase !== 'setup' || !s.setup.gameId) return fail('먼저 게임을 고르세요');
        const active = this.eligibleIds(this.games.get(s.setup.gameId).meta);   // 그사이 탈락·되살리기가 바뀌었으면 나갈 수 없는 사람을 뺀다
        const picked = active.filter((id) => s.setup.picked.includes(id) && (!ctx.members || ctx.members.includes(id)));
        const problem = problemWith(this.games.get(s.setup.gameId).meta, picked.length) ||
          roleProblem(s.setup.gameId, s.setup.role, picked.length, active.length);
        if (problem) return fail(ctx.members ? '준비한 사람만 세면 ' + problem + '. 대기실에서 다시 준비해 주세요.' : problem);
        s.setup.picked = picked;
        if (ctx.members) s.rosterLock = { at: ctx.now, members: ctx.members };
        // 지난 메인 매치 보상이 아직이면 다음 메인 매치·준결승·결승·기본판을 열기 전에 지금 생존자에게 준다(막지 않음, gambit.js autoSettle).
        if (['main', 'semi', 'final', 'classic'].includes(s.setup.role)) autoSettle(s, this.aliveIds(), ctx.now);
        if (s.dealer) delete s.dealer.until;
        s.phase = 'rules';
        // n: 몇 번째 읽기인지(공용 화면이 같은 안내를 두 번 읽지 않게, "다 읽음"이 다른 안내에 붙지 않게), g: 이 안내(게임 설명 한 번)의 번호,
        // ok: 준비한 참가자. 둘 다 방 안에서 줄지 않는 rulesSeq에서 받는다(예전에는 뒤로 갔다 다시 열면 n이 1부터라, 앞 안내의
        // "다 읽음"·"준비"가 새 안내에 붙을 수 있었다. ChatGPT 검수 G-1218-013400 A). g는 "다시 읽기"에도 그대로다(같은 설명).
        s.rulesSeq = Math.max(s.rulesSeq || 0, (s.rules && s.rules.n) || 0) + 1;
        s.rules = { n: s.rulesSeq, g: s.rulesSeq, read: false, ok: {} };
        const { talkMs, talkAllReady } = this.gameCfg[s.setup.gameId] || {};
        if (s.dealer) {
          // 자동 추첨에서는 기존 상의 시계 하나만 사용한다. 수동 연습과 저장된 방은 유지한다.
          Object.assign(s.rules, { strategy: true, talkMs: PREPARATION_SECONDS * 1000, talkAllReady: true });
        } else if (s.setup.role === 'main' && Number.isFinite(talkMs) && talkMs > 0) {
          s.rules.talkMs = talkMs;
          // 방을 다시 열어도 처음 안내한 조건을 유지한다. 구판에서 시작한 상의에는 적용하지 않는다.
          if (talkAllReady) s.rules.talkAllReady = true;
        }
        tradeWindow(s, true, ctx.now);
        return ok();
      }
      case 'rules.back':
        if (['revivalGroup','tiebreak'].includes(s.dealer?.step.kind) && s.phase === 'rules') {
          delete s.dealer; s.phase = 'lobby'; s.setup = s.rules = null; return ok();
        }
        if (s.phase !== 'rules') return fail('규칙 안내 화면이 아닙니다');
        tradeWindow(s, false);
        delete s.dealer;
        s.phase = 'setup'; s.rules = null; return ok();
      case 'rules.scene': { // 설명의 공개 위치만 저장한다. 실제 선택·점수·음성은 받지 않는다.
        const r = s.rules;
        if (s.phase !== 'rules' || !r || r.read || p.n !== r.n) return fail('지난 안내입니다');
        if (!Number.isInteger(p.scene) || p.scene < 0 || p.scene > 63 || typeof p.held !== 'boolean') return fail('설명 위치를 확인하세요');
        r.scene = p.scene; r.held = p.held;
        return ok();
      }
      case 'rules.read': { // 음성·무음 모두 마지막 장면까지 보여 준 뒤
        if (s.phase !== 'rules' || !s.rules) return fail('규칙 안내 화면이 아닙니다');
        if (p.n !== s.rules.n) return fail('지난 안내입니다');
        // 낭독을 마친 뒤 한 번만 연다. 재접속·재낭독과 준비 중복으로 상의 시간이 늘어나지 않는다.
        if (s.rules.talkMs && !s.rules.talkStarted) {
          s.rules.talkStarted = true;
          s.rules.talkUntil = Math.max(ctx.now, this.conn.serverNow()) + s.rules.talkMs;
        }
        s.rules.read = true;
        this.autoStart(ctx);
        return ok();
      }
      case 'rules.reread': {                                       // 다시 읽기: 다 읽을 때까지 자동 시작을 미룬다
        if (s.phase !== 'rules' || !s.rules) return fail('규칙 안내 화면이 아닙니다');
        s.rulesSeq = Math.max(s.rulesSeq || 0, s.rules.n || 0) + 1;   // 읽기 번호도 방 안에서 줄지 않게(위 setup.rules)
        s.rules.n = s.rulesSeq; s.rules.read = false;
        delete s.rules.scene; delete s.rules.held;
        return ok();
      }
      case 'rules.start': {
        if (s.phase !== 'rules') return fail('규칙 안내 화면이 아닙니다');
        return this.startGame(ctx, p.config);
      }
      case 'game.pause':                                  // 바로 멈추지 않고 누른 시각을 적어 둔다. pump가 그보다 이른 입력·마감을 먼저 처리한 뒤 멈춘다(R1)
        if (s.phase === 'play' && p.by === 'grant') {
          if (s.paused?.by === 'connection') { this.holdForGrant(ctx.now); return ok(); }
          if (s.pauseReq?.by === 'connection') { s.pauseReq = { at: s.pauseReq.at, by: 'grant', releaseAuction: s.game.id === 'time-auction' }; return ok(); }
        }
        if (s.phase !== 'play' || s.paused || this.pendingPause()) return fail('진행 중일 때만 멈출 수 있습니다');
        s.pauseReq = { at: ctx.now, by: p.by === 'grant' ? 'grant' : null };
        return ok();
      case 'game.resume': {
        if (s.phase !== 'play' || !s.paused) return fail(this.pendingPause() ? '아직 멈추는 중입니다' : '멈춰 있지 않습니다');
        this.resumeGame(ctx.now);
        return ok();
      }
      case 'game.force':                                           // 공용 화면의 "대신 진행"
      case 'game.away':                                            // 공용 화면이 본 것: 이 참가자의 폰 연결이 끊긴 지 오래됐다(on) / 다시 붙었다. 받을 줄 아는 게임(meta.away)에만 넘긴다
      case 'game.drop':                                            // 공용 화면에서 이 참가자를 이 게임에서 뺀다. 받을 줄 아는 게임(meta.drop)에만 넘긴다. 방의 명단에서는 빠지지 않는다
        return this.queueHostAction(type, p, ctx.now);
      case 'game.abort':
        if (s.phase !== 'play') return fail('진행 중인 게임이 없습니다');
        undoExchange(s, ctx.now);
        tradeWindow(s, false);
        delete s.dealer;
        s.game = null; s.result = null; s.paused = null; s.phase = 'lobby'; return ok();
      case 'result.close': if (s.phase !== 'result') return fail('결과 화면이 아닙니다'); delete s.dealer; s.game = null; s.result = null; s.setup = null; s.phase = 'lobby'; return ok();
      case 'error.clear': s.lastError = null; return ok();
      default: return fail('알 수 없는 명령입니다');
    }
  }

  resumeGame(now) {
    const s = this.s;
    const gap = Math.max(0, now - s.paused.at);
    const auctionWait = s.game.id === 'time-auction' && (s.paused.by === 'connection' || s.paused.releaseAuction);
    const release = auctionWait ? s.game.players.filter(id => s.game.st.held[id] && !s.paused.keep?.[id]) : [];
    const draft = clone(s.game.st);
    this.logic().shiftTime(draft, gap);
    this.note({ k: 'shift', ms: gap, now });
    // 멈춰 있던 구간을 게임에 남긴다(기록에 저장됨). 그 구간에 서버에 들어온 입력은 재개 뒤에 늦게 도착해도 거절한다(재검수 3차 ②).
    const spans = [...(s.game.pauses || []), { a: s.paused.at, b: now }];
    // 오래된 구간은 버리되, 버린 구간 가운데 마지막 재개 시각(pauseFloor)보다 이른 입력은 받지 않는다. 버린 구간 안에 들어온
    // 입력이 아주 늦게 도착해도 정답이 되지 않게(ChatGPT 4차 ②a: 9번째 재개 뒤에 첫 일시정지 중의 정답이 도착한 경우)
    if (spans.length > PAUSE_KEEP) s.game.pauseFloor = spans[spans.length - PAUSE_KEEP - 1].b;
    s.game.pauses = spans.slice(-PAUSE_KEEP);
    s.game.st = draft; s.paused = null;
    if (s.game.inputNo != null) s.game.inputNo++;
    tradeWindow(s, false);
    if (s.gb) tradeWindow(s, s.game.role === 'main' && this.logic().gbBreak?.(draft), now);
    // 시작 시각을 밀고 같은 시각에 손을 떼면 정지 직전까지만 센다.
    // 기존 입력 경로로 정산·단판·결과 기록과 재생을 일치시킨다.
    const { gid, inputNo, st: { round } } = s.game;
    for (const uid of release) {
      if (s.phase !== 'play' || s.game.st.round !== round) break;
      this.gameAction(uid, { gid, inputNo, a: { t: 'up', r: round } }, { now, at: now, key: null });
    }
  }

  /** 고른 게임을 시작한다(규칙 안내의 "지금 시작"이나 자동 시작). */
  startGame(ctx, extra) {
    const s = this.s;
    if (s.rosterLock && (!this.online || s.rules.wait || (!s.rules.waitExpired && s.setup.picked.some(uid => !this.online[uid])))) return fail('참가자의 연결을 기다리고 있습니다');
    if (s.setup.role === 'semi') {
      const alive = this.aliveIds();
      if (alive.length !== s.setup.picked.length || alive.some(id => !s.setup.picked.includes(id))) {
        s.phase = 'setup';
        s.rules = null;
        delete s.dealer;
        s.setup.picked = [];
        s.lastError = '준결승 안내 중 생존자 명단이 바뀌었습니다. 참가자를 다시 확인해 주세요';
        return fail(s.lastError);
      }
    }
    const rng = rngOf(s, 'rng');
    const logic = this.games.get(s.setup.gameId);
    const tie = s.setup.role === 'tiebreak' && s.dealer?.step.kind === 'tiebreak' ? s.dealer.step : null;
    if (s.setup.role === 'tiebreak' && (!tie || !this.tieValid(tie) || JSON.stringify(s.setup.picked) !== JSON.stringify(tie.players))) return fail('동점전 원래 경기와 명단을 확인해 주세요.');
    const eligible = (s.setup.role === 'revival' && s.dealer?.step.kind === 'revivalGroup' || tie?.origin.kind === 'revivalGroup') ? this.revivalEligible() : this.eligibleIds(logic.meta);
    if (s.setup.picked.some((id) => !eligible.includes(id)) || new Set(s.setup.picked).size !== s.setup.picked.length ||
        problemWith(logic.meta, s.setup.picked.length)) {
      return fail('참가 명단을 다시 확인해 주세요');
    }
    const players = s.setup.picked.map((id) => ({ id, name: s.roster[id].name }));
    const role = s.setup.role || defaultRole(logic.meta);
    const config = { ...(this.gameCfg[logic.meta.id] || {}), ...(extra || {}), ...(role === 'revival' ? revivalConfig(logic.meta.id) : {}), role };
    if (!tie) delete config.tieBreak;
    if (tie) Object.assign(config, { tieBreak: true, passCount: tie.groups[tie.group].slots, need: 2, attempts: 1, qMs: 60000, gapMs: 8000, countMs: 3000, mainCount: 30 * tie.groups[tie.group].slots, source: 'gen', order: 'easy', easy: ['num3','num4','ones','sparse'], hard: false, units: null });
    config.gbEnabled = !!s.gb && role === 'main' && canBuy(logic.meta.id);
    if (s.gb && role === 'semi' && logic.meta.id === 'hit-stay') config.chipBonus = chipBonus(s, players);
    const seed = rng.int(4294967296);
    const gid = String(100000 + rng.int(900000));
    const st = logic.createState({ players, config, seed, now: ctx.now });
    this.note({ k: 'start', id: logic.meta.id, players: clone(players), config: clone(config), seed, now: ctx.now });
    tradeWindow(s, false);
    if (s.gb) { s.gb.canShow = false; s.gb.sheet = null; s.gb.show = null; }
    s.game = { id: logic.meta.id, role, gid, players: players.map((x) => x.id), st };
    if (s.gb && role === 'semi' && config.chipBonus) convert(s, config.chipBonus, ctx.now);
    // 이미 진행 중이던 구판 경기에는 새 입력 형식을 소급하지 않는다.
    if (s.rosterLock) Object.assign(s.game, { inputNo: 0, waited: 0 });
    if (s.rosterLock && s.rules.waitExpired) {
      const absent = s.setup.picked.filter(uid => !this.online[uid]);
      if (absent.length) s.game.absentAtStart = absent;
    }
    s.result = null; s.paused = null; s.lastError = null; s.rules = null;
    s.phase = 'play';
    // 시작 전 1분을 이미 기다린 동점 참가자는 자리를 비운 것으로 표시한다.
    // 직접 상태를 덮지 않고 일반 입력 경로에 넣어 재실행 기록도 일치시킨다.
    if (tie) for (const uid of s.game.absentAtStart || []) this.queueHostAction('game.away', { uid, on: true }, ctx.now);
    this.afterStep(ctx.now);
    return ok();
  }

  // 자동 시작과 화면의 준비 수는 같은 사람을 센다. 한도 뒤에도 경기 명단·준비 표시는 보존한다.
  readyCounts() {
    const s = this.s;
    const voters = s.rules.waitExpired ? s.setup.picked.filter(uid => this.online?.[uid]) : s.setup.picked;
    return { total: voters.length, ready: voters.filter(uid => s.rules.ok[uid]).length };
  }

  /** 설명이 끝나야 자동 시작한다. 상의 중 조기 시작은 허용한 게임에서만, 이번 경기 참가자 전원이 준비했을 때만 가능하다. */
  autoStart(ctx) {
    const s = this.s;
    if (s.phase !== 'rules' || !s.rules?.read) return false;
    const { total, ready } = this.readyCounts();
    if (s.rules.talkUntil) {
      if (!s.rules.talkAllReady || !total || ready !== total) return false;
    } else if (s.rules.strategy && s.rules.talkStarted) {
      // 작전 준비가 끝나면 과반 조건을 다시 요구하지 않는다. startGame이 연결
      // 확인·대기 중에는 거절하고, 복귀하거나 1분 한도를 쓰면 원래 명단으로 출발한다.
      return this.startGame(ctx).ok;
    } else if (ready * 2 <= total) return false;
    return this.startGame(ctx).ok;
  }

  // ----- 기록 -----
  buildPublic() {
    const s = this.s;
    const g = s.game;
    // 연결이 끊긴 사람의 이름과 아이디 목록은 보내지 않는다.
    const offlineCount = s.phase === 'rules' && s.rosterLock && this.online
      ? s.setup.picked.filter(id => !this.online[id]).length : 0;
    const logic = this.logic();
    const order = s.check && s.check.order;
    return {
      phase: s.phase, code: s.code, paused: !!s.paused, pausedAt: s.paused ? s.paused.at : null, pausedBy: s.paused && s.paused.by ? s.paused.by : null, sensed: !!s.sensed,
      pausing: !!(s.pauseReq && s.phase === 'play' && !s.paused),   // 일시정지를 눌렀고 먼저 온 입력을 처리하는 중(공용 화면이 "멈추는 중…"으로 보여 준다)
      until: this.grantUntil,                       // 공용 화면 허락이 끝나는 서버 시각. 폰은 이때 "방이 닫혔습니다"를 띄운다(잠금이 없으면 null)
      ...(s.ver >= 2 ? { rosterLocked: !!s.rosterLock, checkingRoster: !!s.lockRequest } : {}),
      roster: this.activeIds().map((id) => ({ id, name: s.roster[id].name, ready: !!s.roster[id].ready, ...(s.eve && s.eve.out[id] ? { out: 1 } : {}) })),
      // 탈락 기록: 폰에는 몇 번째 게임까지 했는지와 누가 어느 게임에서 탈락했는지만 보낸다(순위가 담긴 전체 기록은 공용 화면만 가진다).
      // 단, 우승자가 정해져 대기실로 돌아오면 스코어카드 재료(card)를 함께 보내 모든 폰에 오늘의 스코어카드가 뜨게 한다(QUESTIONS 48).
      eve: s.eve ? { n: s.eve.games, out: eveOut(s.eve), ...(this.finished() ? { card: finalCardOf(s.eve, s.roster, this.aliveIds()) } : {}) } : null,
      check: s.check && {
        secret: s.check.secret && { shown: s.check.secret.shown, codes: s.check.secret.shown ? s.check.secret.codes : null },
        order: order && { open: order.open, n: order.n, taps: order.taps.map((t) => ({ id: t.uid, ms: t.at - order.taps[0].at })) },
        sense: s.check.sense ? { n: s.check.sense.n, got: s.check.sense.got } : null,
      },
      setup: s.dealer && s.phase === 'setup' ? { gameId: null, picked: s.setup.picked } : s.setup,
      ...(s.dealer ? { dealer: s.dealer.step.kind === 'revivalGroup' && s.dealer.rest &&
        s.eve?.revivalRest?.at === s.dealer.rest.at
        ? { ...s.dealer, rest: { at: s.eve.revivalRest.at, players: s.eve.revivalRest.players, ok: s.eve.revivalRest.ok } }
        : s.dealer } : {}),
      ...(s.dealer && s.eve?.revivalRest && s.eve.revivalRest.until > this.conn.serverNow() ? { revivalRest: s.eve.revivalRest } : {}),
      rules: s.phase === 'rules' && s.rules ? { n: s.rules.n,
        ...(s.rules.strategy ? { strategy: true } : {}),
        ...(offlineCount ? { offlineCount } : {}),
        ...(s.rules.waitExpired && this.online ? { onlineReady: this.readyCounts().ready } : {}),
        ...(s.rules.scene != null ? { scene: s.rules.scene, held: !!s.rules.held } : {}),
        ...(s.rules.waitExpired ? { waitExpired: true } : {}),
        ...(s.rules.talkUntil ? { talkUntil: s.rules.talkUntil } : {}),
        ...(s.rules.talkMs && !s.rules.talkStarted ? { talkMs: s.rules.talkMs } : {}),
        ...(s.rules.talkAllReady && (!s.rules.talkStarted || s.rules.talkUntil) ? { talkAllReady: true } : {}),
        ...(s.rules.g != null ? { g: s.rules.g } : {}), read: s.rules.read, ok: s.setup.picked.filter((id) => s.rules.ok[id]) } : null,
      wait: waitView(s),
      game: g && { id: g.id, gid: g.gid, players: g.players, view: logic.publicView(g.st),
        ...(g.inputNo != null ? { inputNo: g.inputNo, waitUsed: continuesOffline(g.id, g.role) || g.waited >= this.cfg.connectionWaitMs } : {}) },
      result: s.result,
      err: s.lastError || null,
    };
  }

  buildPrivate(uid) {
    const s = this.s;
    const g = s.game;
    if (s.rosterLock && !isActive(s, uid)) {
      // 확정 전에 등록을 취소한 사람과 처음 온 사람에게는 미준비 안내를 보내지 않는다.
      const r = s.roster[uid];
      return { gid: null, view: null, secret: null, acks: s.acks[uid] || [], departed: !!r?.departure, unready: !!r && !r.gone && !r.ready };
    }
    const secret = s.check && s.check.secret ? s.check.secret.codes[uid] || null : null;
    return {
      gid: g ? g.gid : null,
      view: g && g.players.includes(uid) ? this.logic().playerView(g.st, uid) : null,
      acks: s.acks[uid] || [],
      gb: privateWallet(s, uid, s.phase === 'play' && g?.role === 'elim' && g.players.includes(uid) && this.logic().meta.kind === 'prison'),
      gbAvailable: spendable(s, uid) ?? null,
      secret,
    };
  }

  /**
   * 처리 결과를 서버에 쓴다. 한 번에 하나만 보낸다(R3): 보내는 중이거나, 실패한 뒤 다시 보낼 때를 기다리는 중이면
   * 화면에 쓸 공개 내용만 새로 만들고 보낼 것은 모아 둔다. 서버가 받아 준 뒤에야 보낸 공개·개인 내용을 "보냈다"로 확정하므로,
   * 실패하면 다음 기록이 확정된 것과 비교해 바뀐 것을 저절로 다시 보낸다. 지우려던 입력은 다시 지울 목록에 넣는다.
   */
  commit() {
    const s = this.s;
    this.noteWinner();                                  // 우승자가 정해졌으면 붙잡아 둔다(위 noteWinner)
    if (this.inflight || this.cancelRetry) {          // 앞의 기록이 끝나거나(성공하면 이어서 보낸다) 다시 보낼 때가 되면 보낸다
      this.dirty = true;
      this.pub = this.buildPublic();
      this.onChange();
      return;
    }
    this.dirty = false;
    s.n++;
    const n = s.n;
    const ops = {};
    this.pub = this.buildPublic();
    const pubText = JSON.stringify(this.pub);
    const sent = { n, pub: null, priv: {}, done: this.done.splice(0) };
    if (pubText !== this.written.pub) { ops[P.pub(this.code)] = { v: s.n, j: pubText }; sent.pub = pubText; }
    for (const uid of new Set([...Object.keys(s.roster), ...Object.keys(s.acks)])) {
      const text = JSON.stringify(this.buildPrivate(uid));
      if (text !== this.written.priv[uid]) { ops[P.priv(this.code, uid)] = { v: s.n, j: text }; sent.priv[uid] = text; }
    }
    ops[P.hostSnap(this.code)] = { v: s.n, j: JSON.stringify(s) };
    for (const key of sent.done) ops[`${P.inbox(this.code)}/${key}`] = null;
    this.inflight = sent;
    this.conn.update(ops).then(
      () => {
        this.inflight = null;
        if (sent.pub !== null) this.written.pub = sent.pub;         // 이제야 서버에 있다고 확정한다
        Object.assign(this.written.priv, sent.priv);
        if (n > this.savedN) this.savedN = n;
        if (this.lastCommitError) { this.lastCommitError = null; this.retryMs = 0; }
        if (this.dirty && !this.halted && !this.stopped) this.pump();   // 보내는 동안 모인 것을 이어서 보낸다
        this.onChange();                                 // 멈춘 뒤에 늦게 성공한 기록이면 공용 화면이 적어 두는 번호도 새로 적는다
      },
      (err) => {
        this.inflight = null;
        // 보내는 중에 연결이 끊겼던 기록이면 첫 전송이 서버에 들어갔을 수 있다(답만 잃고, 다시 보낸 것이 거절됨). 알 수 없음으로 적어 둔다.
        if (sent.dropped && n > this.unknownN) this.unknownN = n;
        this.lastCommitError = String(err && err.message ? err.message : err);
        this.log('기록 실패', err);
        // 이 기록은 (끊긴 적이 없으면) 서버에 들어가지 않았다. 확정한 것(written)은 그대로라 다음 기록이 바뀐 것을 다시 보낸다.
        // 끊겼다가 거절된 기록이 실제로는 들어갔더라도, 다음 기록이 같은 것을 다시 보낼 뿐이라 서버 내용은 틀리지 않는다.
        // 지우려던 입력은 다시 지운다(같은 입력을 두 번 처리하지는 않는다: recent에 남아 있다).
        for (const key of sent.done) if (!this.done.includes(key)) this.done.push(key);
        this.dirty = true;
        if (isDenied(err)) this.halt('denied');         // 서버가 거절했다: 다시 보내도 소용없으니 멈춘다(A1)
        else this.retryLater();
        this.onChange();
      },
    );
    this.onChange();
  }

  /**
   * 지금부터 바꾸는 것이 들어갈 첫 기록 번호. 명령을 부르기 **전에** 읽는다. savedN(서버가 받아 준 마지막 번호)이 이 값 이상이 되면
   * 그 명령으로 바뀐 것이 서버에 있다(GPT 검수 G-1214-140429 A: 오늘 게임 틀 "저장했습니다"를 서버가 받기 전에 띄우던 것).
   * 왜 s.n + 1인가: commit은 보낼 때 s.n을 하나 올리고 그때의 s 전체를 보낸다. 보내는 중인 기록(번호 s.n)은 명령 전의 s라 바뀐 것이
   * 없고, 명령 뒤 처음 보내는 기록이 s.n + 1이며 바뀐 것이 들어 있다. 실패하면 번호를 올려 다시 보내므로(늘 지금 s 전체) 그 뒤 번호도 들어 있다.
   * 연달아 두 번 저장하면 둘째는 더 큰 번호를 기다린다(첫째 기록이 보내지는 중이었으면 둘째는 그다음 기록에 들어감).
   */
  nextCommitNo() { return this.s ? this.s.n + 1 : Infinity; }

  /**
   * 지금 서버로 보내 놓고 답을 기다리는 기록의 번호. 없으면 0.
   * 멈춘 뒤(사용 기간 끝·다른 창에 넘어감)에도 이미 보낸 기록의 답은 늦게 올 수 있다. 서버가 그 기록을 받았으면 성공 답에서
   * savedN이 올라간다(commit의 성공 처리는 멈췄어도 savedN을 적는다). 그래서 공용 화면은 멈춘 순간 "저장하지 못했다"고 단정하지 않고,
   * 저장이 든 기록이 이미 가는 중이면(이 번호 ≥ 기다리는 번호) "확인하지 못했다"고 하고 답을 기다린다(GPT 검수 G-1214-144730 2).
   */
  sendingCommitNo() { return this.inflight ? this.inflight.n : 0; }

  /**
   * 서버에 들어갔는지 알 수 없는 기록의 가장 큰 번호(없으면 0). 보낸 뒤 연결이 끊겨 첫 답을 잃었고, 다시 붙어 다시 보낸 것은
   * 거절된 기록이다(사용 기간이 그사이 끝난 경우 등). 공용 화면은 멈춘 뒤 이 번호가 저장 번호 이상이면 "저장하지 못했다"고
   * 단정하지 않고 "확인하지 못했다"고 안내한다(GPT 검수 G-1214-152910 1). 끊긴 적 없이 거절된 기록은 여기에 들지 않는다(분명한 실패).
   */
  unknownCommitNo() { return this.unknownN; }

  /** 거절이 아닌 까닭으로 기록이 실패했으면 1초, 2초, 4초… (15초까지) 뒤에 다시 보낸다. */
  retryLater() {
    if (this.cancelRetry || this.stopped || this.halted) return;
    this.retryMs = Math.min(15000, this.retryMs ? this.retryMs * 2 : 1000);
    this.cancelRetry = this.sched.after(this.retryMs, () => { this.cancelRetry = null; this.pump(); });
  }
}

/** 탈락한 사람마다 몇 번째 게임에서(g: 그 게임 이름. 공용 화면에서 손으로 처리했으면 없음) 탈락했는지. */
function eveOut(eve) {
  const games = {};
  for (const e of eve.log) if (e.k === 'game') games[e.n] = e.name;
  return Object.fromEntries(Object.entries(eve.out).map(([uid, o]) => [uid, o.by === 'game' ? { n: o.n, g: games[o.n] || '' } : { n: o.n }]));
}

// 힛스테이 매뉴얼 5명판에는 자체 탈락이 있다. 이를 순위만 내는 메인으로 기록하거나 갬빗을 지급하지 않는다.
const defaultRole = (meta) => meta.id === 'hit-stay' ? 'classic' : meta.kind === 'revive' ? 'revive' : meta.kind === 'main' ? 'main' : 'elim';
function supportsRole(meta, role, wallet) {
  if (role === defaultRole(meta)) return true;
  if (role === 'semi') return meta.id === 'hit-stay' && wallet;
  if (role === 'main') return meta.id === 'time-auction' || meta.id === 'heavy13';
  if (role === 'final') return meta.kind === 'duel' || meta.kind === 'main';
  return false;
}
export { majorityOf };

export function problemWith(meta, count) {
  if (count < meta.minPlayers) return `${meta.name}은(는) ${meta.minPlayers}명 이상이어야 합니다 (지금 ${count}명)`;
  if (count > meta.maxPlayers) return `${meta.name}은(는) ${meta.maxPlayers}명까지입니다 (지금 ${count}명)`;
  if (meta.parity === 'even' && count % 2) return `${meta.name}은(는) 짝수 인원이어야 합니다`;
  if (meta.parity === 'odd' && count % 2 === 0) return `${meta.name}은(는) 홀수 인원이어야 합니다`;
  return null;
}

/** 참가자 폰에서는 받지 않는 게임 동작(공용 화면만 함). 남을 빼는 quit은 gameInput에서 따로 본다. */
const HOST_ONLY = new Set(['force', 'away']);
/** 누른 시각에 줄을 세웠다가 시각 순서대로 처리하는 공용 화면 버튼. */
const HOST_QUEUED = new Set(['game.force', 'game.away', 'game.drop']);
/**
 * 게임이 기다리는 마감들의 이름(id). 게임마다 이름에 판·차례·수 번호를 넣으므로(예: 'p3', 't2.14') 이것이 바뀌었으면 다음 단계로 넘어간 것이다.
 * 시각은 넣지 않는다: 모두 내서 마감이 당겨지거나 누가 손을 떼서 끝 시각이 바뀌어도 같은 단계이고, 그때 누른 대신 진행은 그대로 해야 하기 때문이다.
 */
const timerSig = (logic, st) => {
  const ids = (logic.timers(st) || []).map((t) => t.id);
  // 마감이 없는 단계(예: 무거운 13을 놓는 시간 무제한으로 둔 경우)는 이름으로 단계를 가를 수 없어 상태 전체로 본다. 그사이 무엇이든
  // 바뀌었으면 대신 진행을 건너뛴다(다음 사람 차례까지 넘겨 버리지 않게. ChatGPT G-1213-235249 H3). 건너뛰면 다시 누르면 된다.
  return ids.length ? JSON.stringify(ids) : 'st:' + hashText(JSON.stringify(st));
};
/** 짧은 해시(FNV-1a 32비트). 기록에 상태를 통째로 넣지 않으려고 쓴다. */
function hashText(text) {
  let h = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 0x01000193) >>> 0; }
  return h.toString(36);
}

/**
 * 게임마다 남겨 두는 지난 일시정지 구간의 수. 이보다 오래된 구간은 버리고, 버린 구간의 마지막 재개 시각(s.game.pauseFloor)보다
 * 이른 입력은 모두 받지 않는다(그만큼 늦게 도착하는 입력은 사실상 없고, 있으면 받지 않는 쪽이 안전하다).
 */
const PAUSE_KEEP = 8;

/**
 * 서버 시각 at에 들어온 게임 입력이 일시정지 중에 들어온 것인가. 지금 멈춰 있으면 멈춘 시각보다 늦은 입력, 이미 재개했으면
 * 지난 일시정지 구간(멈춘 시각 a보다 늦고 재개한 시각 b보다 이른) 안의 입력이다. 멈춘 시각과 같은 입력은 받는다(같은 시각이면
 * 입력이 일시정지보다 먼저, QUESTIONS 45-버). 재개한 시각과 같은 입력도 받는다(재개는 누른 시각부터 흐름). 시각을 모르는 입력
 * (공용 화면의 "대신 진행" 등)은 지금 멈춰 있을 때만 일시정지 중으로 본다. 도착 순서와 상관없이 같은 답을 낸다(재검수 3차 ②·③).
 */
function pausedAt(s, at) {
  if (typeof at !== 'number') return !!s.paused;
  if (s.paused && at > s.paused.at) return true;
  if (s.game && s.game.pauseFloor && at < s.game.pauseFloor) return true;   // 버린 오래된 구간 쪽 입력(위 PAUSE_KEEP 설명)
  return ((s.game && s.game.pauses) || []).some((z) => at > z.a && at < z.b);
}

function freshState(code, salt) {
  return {
    ver: 2, code, n: 0, phase: 'lobby', rosterLock: null, lockRequest: null,
    roster: {}, joinSeq: 0,
    check: null, setup: null, rules: null, rulesSeq: 0, game: null, result: null, paused: null,   // rulesSeq: 규칙 안내 번호(방 안에서 줄지 않음)
    eve: null,                                           // 탈락 기록(켜기 전에는 null)
    gb: null,                                            // 갬빗 장부. 지갑이 생기기 전부터 기록 중인 방은 다음 저녁에 시작한다
    plan: null,                                          // 오늘 게임 짜기에서 저장한 틀(core/day-plan.js의 일곱 값 + 저장 시각 at). 저장 전에는 null
    acks: {}, recent: [], lastAt: 0, lastError: null, pauseReq: null, hostQ: [],
    rng: seedFrom(code + ':' + salt),
  };
}
