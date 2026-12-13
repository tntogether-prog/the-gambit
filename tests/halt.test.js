// 공용 화면이 기록을 못 하게 됐을 때의 시험(GPT 독립 검수 G-1213-164010의 A1, A2, A4, B3).
//  - A4: 기록이 한 번 실패해도 다음 기록 때 공개·개인 내용을 다시 보내고, 지우지 못한 입력을 다시 지워서 서버와 화면이 같아진다.
//        실패한 기록에 담겼던 탈락 처리도 서버에 남아, 공용 화면을 새로고침해도 사라지지 않는다.
//  - A1: 허락이 끝나거나 끊기면 엔진이 그 자리에서 멈추고(마감도 입력도 처리하지 않음), 새 허락으로 다시 열면
//        멈춘 때에 일시정지된 것으로 이어져 "재개"를 누르면 남은 시간부터 흐른다.
//  - A2, B3: 방이 닫히거나 지워지면 폰이 알아채고 닫힌다. 서버가 구독을 취소해 주지 않아도 30초 확인이나 허락 끝 시각으로 닫힌다.
// 메모리 서버(가상 시계)로 돈다. 실제 Firebase가 구독을 언제 취소하는지는 여기서 확인할 수 없다.
// 재검수(G-1213-190330)의 R1(일시정지 직전에 온 정답·마감), R2(멈춘 때의 번호가 다를 때, 사용 기간이 지나면 스스로 멈춤),
// R3(기록은 하나씩, 실패 뒤에는 정해 둔 때까지 모음), R4(허락이 이어졌는데 새 끝 시각이 늦게 와서 폰이 닫힘),
// R5(멈춘 뒤 명단 구독), R6(지운 방과 같은 코드로 새로 만든 방)도 여기서 본다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { World, drive } from './helpers/world.js';
import { PlayerSession } from '../core/client.js';
import { HostEngine } from '../core/engine.js';
import { GAMES } from '../core/registry.js';

const SEC = 1000, MIN = 60000;

async function open(seed, count = 2, opts = {}) {
  const w = new World({ seed, ...opts });
  await w.openRoom();
  for (let i = 0; i < count; i++) await w.addPhone(['민수', '지은', '서준'][i]);
  await w.idle(3000);
  return w;
}

/** 다음 update 몇 번을 실패시킨다. code가 있으면 그 오류 코드(거절)로. */
function failNext(conn, times, code = null) {
  const real = conn.update.bind(conn);
  let left = times;
  conn.update = (map) => {
    if (left > 0) {
      left--;
      const err = Object.assign(new Error(code ? `${code}: 시험으로 거절` : '시험으로 낸 통신 오류'), code ? { code } : {});
      const p = Promise.reject(err);
      p.catch(() => {});
      return p;
    }
    return real(map);
  };
}

function startGame(w, id, uids = ['U01', 'U02']) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id }).ok, true);
  w.cmd('setup.none');
  for (const uid of uids) assert.equal(w.cmd('setup.toggle', { uid }).ok, true);
  assert.equal(w.cmd('setup.rules').ok, true);
  assert.equal(w.cmd('rules.start').ok, true);
  assert.equal(w.s.phase, 'play');
}

function startBlackWhite(w) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'black-white' }).ok, true);
  w.cmd('setup.none');
  for (const uid of ['U01', 'U02']) assert.equal(w.cmd('setup.toggle', { uid }).ok, true);
  assert.equal(w.cmd('setup.rules').ok, true);
  assert.equal(w.cmd('rules.start').ok, true);
  assert.equal(w.s.phase, 'play');
}

test('A4: 기록이 한 번 실패해도 다시 보내서 서버의 공개·개인 내용과 입력함이 공용 화면과 같아진다', async () => {
  const w = await open(41);
  failNext(w.hostConn, 1);
  w.phone('U01').session.send('ready', { on: true });        // 이 입력을 처리한 기록이 실패한다
  await w.idle(500);
  assert.ok(w.engine.lastCommitError, '실패가 화면에 표시된다');
  assert.equal(w.s.roster.U01.ready, true);
  assert.equal(w.rawPublic().roster.find((r) => r.id === 'U01').ready, false, '실패한 기록은 서버에 없다');
  await w.idle(3000);                                         // 1초 뒤 다시 보낸다(바뀐 것이 없어도)
  assert.equal(w.engine.lastCommitError, null, '다시 보낸 기록이 성공하면 표시가 사라진다');
  assert.deepEqual(w.rawPublic(), w.engine.buildPublic(), '서버의 공개 내용이 공용 화면과 같다');
  assert.equal(w.inboxSize(), 0, '처리한 입력은 지워졌다');
  assert.deepEqual(w.mismatches(), [], '폰이 받은 것도 같다');
  assert.equal(w.engine.halted, null, '거절이 아니면 멈추지 않는다');
});

test('A4: 탈락 처리를 담은 기록이 실패해도 다시 보내져서, 공용 화면을 새로고침해도 탈락이 남아 있다', async () => {
  const w = await open(42, 3);
  assert.equal(w.cmd('eve.start').ok, true);
  await w.idle(2000);
  failNext(w.hostConn, 2);                                    // 처음 보낸 것과 1초 뒤 다시 보낸 것까지 실패
  assert.equal(w.cmd('eve.out', { uid: 'U02' }).ok, true);
  await w.idle(600);
  assert.ok(w.engine.lastCommitError);
  assert.equal(w.rawPublic().roster.find((r) => r.id === 'U02').out, undefined, '아직 서버에는 없다');
  await w.idle(5000);                                         // 2초 뒤 세 번째로 보낸 것이 성공한다
  assert.equal(w.engine.lastCommitError, null);
  assert.equal(w.rawPublic().roster.find((r) => r.id === 'U02').out, 1);
  await w.bootHost();                                         // 공용 화면 새로고침
  await w.idle(3000);
  assert.ok(w.s.eve.out.U02, '새로고침한 뒤에도 탈락 기록이 있다');
  assert.equal(w.pub.roster.find((r) => r.id === 'U02').out, 1);
  assert.deepEqual(w.mismatches(), []);
});

test('A4·A1: 서버가 기록을 거절하면 다시 보내지 않고 그 자리에서 멈춘다', async () => {
  const w = await open(43);
  startBlackWhite(w);
  await w.idle(1000);
  const n = w.s.n;
  failNext(w.hostConn, 1, 'PERMISSION_DENIED');
  w.cmd('game.pause');
  await w.idle(500);
  assert.equal(w.engine.halted && w.engine.halted.reason, 'denied');
  const st = JSON.stringify(w.s);
  await w.idle(2 * MIN);                                      // 30초 마감이 지나도
  assert.equal(JSON.stringify(w.s), st, '멈춘 뒤에는 상태가 바뀌지 않는다(마감도 입력도 처리하지 않음)');
  assert.equal(w.cmd('game.resume').ok, false, '버튼도 받지 않는다');
  assert.equal(w.engine.savedN, n, '서버가 받아들인 마지막 기록 번호');
});

test('A1: 허락이 끊기면 엔진이 멈추고, 새 허락으로 다시 열면 멈춘 때에 일시정지되어 남은 시간이 그대로다', async () => {
  const w = await open(44);
  startBlackWhite(w);
  await w.idle(10 * SEC);
  const left = () => w.engine.nextTimer().at - w.hostConn.serverNow();
  const before = left();
  assert.ok(before > 15 * SEC && before < 21 * SEC, `30초 마감의 남은 시간 ${before}`);
  const snapGame = JSON.stringify(w.s.game);

  w.hub.seed('hosts/HOSTUID', null);                          // 관리자가 끊었다(공용 화면은 자기 허락 기록이 사라진 것을 보고 멈춘다)
  w.engine.halt('grant');
  const h = w.engine.halted;
  assert.equal(h.reason, 'grant');
  await w.idle(3 * MIN);                                      // 3분 뒤
  assert.equal(JSON.stringify(w.s.game), snapGame, '멈춘 동안 마감이 처리되지 않았다');

  w.hub.seed('hosts/HOSTUID', { code: 'NEW234', until: w.sim.now + 3600e3 });   // 새 코드로 다시 허락받았다
  const resume = { at: h.at, n: Math.max(h.n, w.engine.savedN) };
  w.engine.stop();
  w.engine = null;
  const engine = new HostEngine({ conn: w.hostConn, code: w.code, games: GAMES, cfg: w.cfg, sched: w.sched });
  w.engine = engine;
  await drive(w.sim, engine.start({ resume }));
  await w.idle(5 * SEC);
  assert.equal(w.s.paused && w.s.paused.by, 'halt', '멈춘 때에 일시정지된 것으로 이어진다');
  assert.equal(w.pub.pausedBy, 'halt');
  assert.equal(JSON.stringify(w.s.game), snapGame, '게임 상태는 멈춘 그대로');
  assert.equal(w.cmd('game.resume').ok, true);
  await w.idle(100);
  const after = left();
  assert.ok(Math.abs(after - before) < 2 * SEC, `재개하면 멈출 때 남았던 시간(${before})부터 흐른다: ${after}`);
});

test('R2: 다시 열 때 서버 기록의 번호가 달라도 멈춘 때를 버리지 않고, 서버 기록의 마지막 처리 시각에 멈춘다', async () => {
  const w = await open(45);
  startBlackWhite(w);
  await w.idle(2 * SEC);
  const stale = { at: w.hostConn.serverNow() - 5 * MIN, n: w.s.n - 3 };   // 멈춘다고 적은 뒤에 기록이 더 들어간 경우
  await w.idle(2 * SEC);
  const lastAt = w.s.lastAt;
  const snapGame = JSON.stringify(w.s.game);
  w.engine.stop();
  await w.idle(3 * MIN);                                       // 30초 마감이 지나도록 꺼져 있었다
  const engine = new HostEngine({ conn: w.hostConn, code: w.code, games: GAMES, cfg: w.cfg, sched: w.sched });
  w.engine = engine;
  await drive(w.sim, engine.start({ resume: stale }));
  await w.idle(5 * SEC);
  assert.equal(w.s.paused && w.s.paused.by, 'halt');
  assert.equal(w.s.paused.at, lastAt, '멈춘 때(5분 전)보다 서버 기록의 마지막 처리 시각이 늦으므로 그때에 멈춘다');
  assert.equal(JSON.stringify(w.s.game), snapGame, '"재개"를 누르기 전에는 지나간 마감을 처리하지 않는다');
});

test('R2: 공용 화면이 꺼진 채로 사용 기간이 끝난 방은 "lost"로 표시해 일시정지로 연다', async () => {
  const w = await open(57);
  startBlackWhite(w);
  await w.idle(3 * SEC);
  const aliveAt = w.hostConn.serverNow();
  const snapGame = JSON.stringify(w.s.game);
  w.engine.stop();                                             // 15초 전 일시정지도, 멈춘 기록도 없이 꺼짐
  await w.idle(10 * MIN);
  const engine = new HostEngine({ conn: w.hostConn, code: w.code, games: GAMES, cfg: w.cfg, sched: w.sched });
  w.engine = engine;
  await drive(w.sim, engine.start({ resume: { at: aliveAt, n: null, by: 'lost' } }));   // ui/host-app.js의 resumeFrom이 넘기는 것
  await w.idle(5 * SEC);
  assert.equal(w.s.paused && w.s.paused.by, 'lost');
  assert.equal(w.pub.pausedBy, 'lost');
  assert.equal(JSON.stringify(w.s.game), snapGame);
});

test('R2: 사용 기간 끝 시각이 지나면 엔진이 스스로 멈추고, 멈춘 때는 그 시각을 넘지 않는다', async () => {
  const w = await open(58);
  startBlackWhite(w);
  await w.idle(2 * SEC);
  const until = w.hostConn.serverNow() + 5 * SEC;
  w.engine.setGrantUntil(until);
  await w.idle(20 * SEC);
  assert.equal(w.engine.halted && w.engine.halted.reason, 'grant');
  assert.ok(w.engine.halted.at <= until, `멈춘 때 ${w.engine.halted.at} ≤ 끝 시각 ${until}`);
  assert.ok(w.s.lastAt <= until, '끝 시각 뒤의 일은 처리하지 않았다');
});

test('R1: 일시정지를 누르기 직전에 공용 화면에 온 정답은 거절되지 않고 점수가 된다', async () => {
  const w = await open(59, 2, { latency: [60, 60], hostLatency: [10, 10], skewMs: 0 });
  startGame(w, 'square-count');
  for (let i = 0; i < 200 && w.s.game.st.phase !== 'q'; i++) await w.idle(500);
  const st = w.s.game.st;
  assert.equal(st.phase, 'q');
  const phone = w.phone('U01');
  phone.session.sendGame({ t: 'answer', q: st.qi, n: st.q.answer });
  await w.idle(150);                                           // 공용 화면에 도착했고, 순서 확정(0.3초)을 기다리는 중
  assert.equal(w.engine.pending.size, 1, '정답이 확정을 기다리고 있다');
  assert.equal(w.cmd('game.pause', { by: 'grant' }).ok, true);   // 허락 15초 전 자동 일시정지
  assert.equal(w.s.paused, null, '누른 시각보다 이른 입력을 먼저 처리하므로 아직 멈추지 않았다');
  await w.idle(2 * SEC);
  assert.ok(w.s.paused, '그다음 멈춘다');
  assert.equal(w.s.game.st.tries.U01 && w.s.game.st.tries.U01.ok, true, '정답으로 처리되었다');
  assert.equal(phone.session.lastAck && phone.session.lastAck.ok, true, '폰에도 정답 처리로 알린다');
});

test('R1: 일시정지를 누르기 직전에 지난 마감은 멈추기 전에 처리된다', async () => {
  const w = await open(60, 2, { hostLatency: [10, 10], skewMs: 0 });
  startBlackWhite(w);
  const t = w.engine.nextTimer();
  await w.idle(t.at - w.hostConn.serverNow() + 100);          // 마감 0.1초 뒤: 아직 확정 대기 중이라 처리되지 않았다
  const st = w.s.game.st;
  assert.ok(GAMES.get('black-white').timers(st).some((x) => x.id === t.id && x.at === t.at), '아직 남아 있는 마감');
  assert.equal(w.cmd('game.pause').ok, true);
  await w.idle(2 * SEC);
  assert.ok(w.s.paused);
  assert.ok(!GAMES.get('black-white').timers(w.s.game.st).some((x) => x.id === t.id && x.at === t.at), '멈추기 전에 그 마감이 처리되었다');
  assert.ok(w.s.paused.at > t.at);
});

test('R1: 멈춘 뒤에 누른 입력은 그대로 거절된다', async () => {
  const w = await open(61, 2, { latency: [60, 60], hostLatency: [10, 10], skewMs: 0 });
  startGame(w, 'square-count');
  for (let i = 0; i < 200 && w.s.game.st.phase !== 'q'; i++) await w.idle(500);
  assert.equal(w.cmd('game.pause').ok, true);
  await w.idle(1 * SEC);
  assert.ok(w.s.paused);
  const st = w.s.game.st;
  w.phone('U02').session.sendGame({ t: 'answer', q: st.qi, n: st.q.answer });
  await w.idle(1 * SEC);
  assert.equal(w.phone('U02').session.lastAck.msg, '일시정지 중입니다');
});

test('A1: 허락이 끝나기 직전에 스스로 일시정지해 저장해 두면, 다시 열었을 때 그 일시정지에서 이어진다', async () => {
  const w = await open(46);
  startBlackWhite(w);
  await w.idle(5 * SEC);
  const before = w.engine.nextTimer().at - w.hostConn.serverNow();
  assert.equal(w.cmd('game.pause', { by: 'grant' }).ok, true);   // 공용 화면(ui/host-app.js의 watchEnd)이 끝나기 15초 전에 하는 일
  await w.idle(2 * SEC);
  assert.equal(w.rawPublic().pausedBy, 'grant', '일시정지가 서버에 저장됐다');
  w.engine.halt('grant');
  await w.idle(10 * MIN);
  await w.bootHost();                                          // 새 허락으로 다시 엶(브라우저에 적어 둔 것이 없어도)
  await w.idle(3 * SEC);
  assert.equal(w.s.paused && w.s.paused.by, 'grant');
  assert.equal(w.cmd('game.resume').ok, true);
  await w.idle(100);
  const after = w.engine.nextTimer().at - w.hostConn.serverNow();
  assert.ok(Math.abs(after - before) < 3 * SEC, `남은 시간 ${before} → ${after}`);
});

test('A2: 허락이 끊기면 폰이 닫힌다(서버가 구독을 취소할 때)', async () => {
  const w = await open(47);
  const s = w.phone('U01').session;
  assert.equal(s.closed, null);
  w.hub.seed('hosts/HOSTUID', null);
  await w.idle(2 * SEC);
  assert.equal(s.closed, 'denied');
  assert.equal(s.unsubs.length, 0, '구독을 모두 끊었다');
  assert.equal(s.send('ready', { on: true }), null, '닫힌 뒤에는 입력을 보내지 않는다');
});

test('A2: 서버가 구독을 취소해 주지 않아도 30초마다 확인해서 닫힌다', async () => {
  const w = await open(48, 2);
  w.hub.revoke = false;                                       // 실제 서버가 알려 주지 않는 경우
  const s = w.phone('U01').session;
  w.hub.seed('hosts/HOSTUID', null);
  await w.idle(5 * SEC);
  assert.equal(s.closed, null, '아직 모른다');
  await w.idle(31 * SEC);
  assert.equal(s.closed, 'denied', '30초 확인에서 방 정보 읽기가 거절되어 닫힌다');
});

test('A2: 입력이 거절되면 바로 확인해서 닫힌다', async () => {
  const w = await open(49, 2);
  w.hub.revoke = false;
  const s = w.phone('U02').session;
  w.hub.seed('hosts/HOSTUID', null);
  await w.idle(1 * SEC);
  s.send('ready', { on: true });
  await w.idle(2 * SEC);
  assert.equal(s.closed, 'denied');
});

test('A2: 허락 끝 시각이 지나면 공개 내용에 적힌 시각으로 닫힌다(확인을 꺼 두어도)', async () => {
  const w = await open(50, 1);
  w.hub.revoke = false;
  const phone = w.phone('U01');
  phone.session.stop();
  const s = new PlayerSession({ conn: phone.conn, code: w.code, sched: w.sched, checkMs: 0 });
  phone.session = s;
  await drive(w.sim, s.open());
  s.start();
  const until = w.sim.now + 2 * MIN;
  w.hub.seed('hosts/HOSTUID/until', until);                   // 서버의 허락 기록도 그 시각에 끝난다
  w.engine.setGrantUntil(until);
  await w.idle(3 * SEC);
  assert.equal(s.pub.until, until, '폰이 허락 끝 시각을 안다');
  await w.idle(2 * MIN - 5 * SEC);
  assert.equal(s.closed, null);
  await w.idle(5 * SEC);
  assert.equal(s.closed, 'ended', '시각이 지나 방 정보를 확인했더니 거절되어 닫힌다');
});

/** 확인을 꺼 둔(checkMs 0) 새 폰 세션으로 바꾸고, 허락 끝 시각을 지금부터 ms 뒤로 맞춘다. */
async function phoneWithUntil(w, uid, ms) {
  w.hub.revoke = false;
  const phone = w.phone(uid);
  phone.session.stop();
  const s = new PlayerSession({ conn: phone.conn, code: w.code, sched: w.sched, checkMs: 0 });
  phone.session = s;
  await drive(w.sim, s.open());
  s.start();
  const until = w.sim.now + ms;
  w.hub.seed('hosts/HOSTUID/until', until);
  w.engine.setGrantUntil(until);
  await w.idle(3 * SEC);
  assert.equal(s.pub.until, until);
  return { s, phone, until };
}

test('R4: 끝나기 직전에 허락이 이어졌는데 새 끝 시각이 늦게 와도 폰이 닫히지 않는다', async () => {
  const w = await open(53, 1);
  const { s, until } = await phoneWithUntil(w, 'U01', 2 * MIN);
  await w.idle(2 * MIN - 8 * SEC);                            // 끝나기 5초 전
  w.hub.seed('hosts/HOSTUID/until', until + 60 * MIN);       // 새 코드로 허락이 이어짐(서버)
  failNext(w.hostConn, 4);                                    // 새 끝 시각을 담은 기록이 1·2·4·8초 동안 실패해서 폰에 늦게 간다
  w.engine.setGrantUntil(until + 60 * MIN);
  await w.idle(8 * SEC);                                      // 폰이 아는 끝 시각 + 1초가 지남. 새 공개 내용은 아직 안 옴
  assert.equal(s.pub.until, until, '폰은 아직 옛 끝 시각만 안다');
  assert.equal(s.closed, null, '방 정보가 읽히므로 허락이 이어진 것으로 보고 닫지 않는다');
  assert.equal(s.endPending, false);
  await w.idle(15 * SEC);                                     // 다시 보낸 기록이 성공한다
  assert.equal(s.pub.until, until + 60 * MIN);
  assert.equal(s.closed, null);
});

test('R4: 끝 시각에 오프라인이었으면 다시 붙을 때 확인한다(이어졌으면 그대로, 끝났으면 닫힘)', async () => {
  const w = await open(54, 2);
  const a = await phoneWithUntil(w, 'U01', 2 * MIN);
  const bPhone = w.phone('U02');
  bPhone.session.stop();
  const b = new PlayerSession({ conn: bPhone.conn, code: w.code, sched: w.sched, checkMs: 0 });
  bPhone.session = b;
  await drive(w.sim, b.open());
  b.start();
  await w.idle(3 * SEC);
  a.phone.conn.setOffline(true);
  bPhone.conn.setOffline(true);
  await w.idle(2 * MIN);                                      // 둘 다 오프라인인 채 끝 시각이 지남
  assert.equal(a.s.closed, null, '오프라인이라 아직 정하지 않는다');
  assert.equal(a.s.endPending, true);
  w.hub.seed('hosts/HOSTUID/until', a.until + 60 * MIN);     // 그사이 허락이 이어짐
  a.phone.conn.setOffline(false);
  await w.idle(3 * SEC);
  assert.equal(a.s.closed, null, '다시 붙어 확인했더니 허락이 이어져 있다');
  assert.equal(a.s.endPending, false);
  w.hub.seed('hosts/HOSTUID/until', w.sim.now - 1);          // 이번에는 정말 끝남
  bPhone.conn.setOffline(false);
  await w.idle(3 * SEC);
  assert.equal(b.closed, 'ended', '다시 붙자마자 확인해서 "허락이 끝남"으로 닫힌다(취소 알림 없이도)');
});

test('R6: 끊긴 동안 방이 지워지고 같은 코드로 새 방이 생기면, 다시 붙을 때 지워진 방으로 닫힌다', async () => {
  const w = await open(55, 1);
  w.hub.revoke = false;
  const s = w.phone('U01').session;
  w.phone('U01').conn.setOffline(true);
  await w.idle(2 * SEC);
  w.hub.seed(`rooms/${w.code}`, null);                        // 관리자가 지움
  await w.idle(2 * SEC);
  w.hub.seed(`rooms/${w.code}/meta`, { hostUid: 'HOSTUID', createdAt: w.sim.now });   // 같은 코드로 새 방
  w.hub.seed(`rooms/${w.code}/public`, w.raw(`rooms/${w.code}/public`) || { j: '{}' });
  w.phone('U01').conn.setOffline(false);
  await w.idle(3 * SEC);
  assert.equal(s.closed, 'gone', '방을 만든 시각이 달라 예전 방이 지워진 것으로 본다');
});

test('R6: 서버가 구독을 먼저 취소해도 방이 지워졌으면 "지워졌습니다"로 닫힌다', async () => {
  const w = await open(56, 2);                                // revoke 켜짐: 지우는 순간 구독 취소가 먼저 온다
  w.hub.seed(`rooms/${w.code}`, null);
  await w.idle(2 * SEC);
  for (const uid of ['U01', 'U02']) assert.equal(w.phone(uid).session.closed, 'gone', uid);
});

test('R3: 기록은 한 번에 하나만 보낸다(앞의 기록이 끝나야 다음 기록을 보낸다)', async () => {
  const w = await open(62, 3, { hostLatency: [200, 200] });
  const real = w.hostConn.update.bind(w.hostConn);
  let flying = 0, most = 0, calls = 0;
  w.hostConn.update = (map) => { calls++; flying++; most = Math.max(most, flying); const p = real(map); p.then(() => flying--, () => flying--); return p; };
  startBlackWhite(w);
  for (const uid of ['U01', 'U02', 'U03']) w.phone(uid).session.send('ready', { on: true });
  await w.idle(10 * SEC);
  assert.ok(calls >= 2);
  assert.equal(most, 1, `동시에 보낸 기록 수 ${most}`);
  assert.deepEqual(w.rawPublic(), w.engine.buildPublic(), '마지막에는 서버와 공용 화면이 같다');
});

test('R3: 기록이 실패하면 새 입력이 와도 정해 둔 다시 보내기 때까지 모았다가 한 번에 보낸다', async () => {
  const w = await open(63, 2, { hostLatency: [10, 10] });
  const real = w.hostConn.update.bind(w.hostConn);
  const times = [];
  failNext(w.hostConn, 1);
  const failing = w.hostConn.update;
  w.hostConn.update = (map) => { times.push(w.sim.now); return failing(map); };
  w.phone('U01').session.send('ready', { on: true });
  await w.idle(300);
  assert.ok(w.engine.lastCommitError, '첫 기록이 실패했다');
  const failedAt = times[0];
  w.phone('U02').session.send('ready', { on: true });         // 실패 뒤에 온 입력
  await w.idle(400);
  assert.equal(times.length, 1, '다시 보내기 때(1초) 전에는 보내지 않는다');
  await w.idle(2 * SEC);
  assert.ok(times.length >= 2 && times[1] - failedAt >= 1000, `두 번째 기록은 1초 뒤: ${times[1] - failedAt}ms`);
  assert.equal(w.engine.lastCommitError, null);
  assert.equal(w.inboxSize(), 0, '실패한 기록의 입력 지우기와 새 입력 지우기가 모두 반영됐다');
  assert.equal(w.rawPublic().roster.filter((r) => r.ready).length, 2);
  assert.ok(real);
});

test('R5: 멈춘 뒤에는 명단 구독을 끊어 새로 들어온 사람이 화면 속 명단을 바꾸지 않는다', async () => {
  const w = await open(64, 2);
  w.engine.halt('grant');
  assert.equal(w.engine.unsubs.length, 0);
  const before = JSON.stringify(w.s.roster);
  w.hub.seed(`rooms/${w.code}/players/U09`, { name: '늦은사람', joinedAt: w.sim.now });
  await w.idle(2 * SEC);
  assert.equal(JSON.stringify(w.s.roster), before);
});

test('B3: 관리자가 방을 지우면 공용 화면은 멈추고 폰은 닫힌다', async () => {
  const w = await open(51, 2, {});
  w.hub.revoke = false;                                       // 취소 알림 없이도
  startBlackWhite(w);
  await w.idle(2 * SEC);
  w.hub.seed(`rooms/${w.code}`, null);                        // 관리자 화면의 "지우기"
  await w.idle(2 * SEC);
  assert.equal(w.engine.halted && w.engine.halted.reason, 'gone', '방을 열 때 적은 표식이 사라진 것을 보고 멈춘다');
  for (const uid of ['U01', 'U02']) {
    const s = w.phone(uid).session;
    assert.equal(s.closed, 'gone', `${uid}: 공개 내용이 사라져 방 정보를 확인하고 닫힌다`);
  }
  const st = JSON.stringify(w.s);
  await w.idle(MIN);
  assert.equal(JSON.stringify(w.s), st, '멈춘 뒤에는 처리하지 않는다');
  assert.equal(w.raw(`rooms/${w.code}`), null, '멈춘 공용 화면이 방을 다시 만들지 않는다');
});

test('잠금 없는 시험 서버에서는 허락 끝 시각을 보내지 않고 폰도 닫히지 않는다', async () => {
  const w = await open(52, 2);
  assert.equal(w.pub.until, null);
  await w.idle(5 * MIN);
  for (const p of w.phones) assert.equal(p.session.closed, null);
  assert.deepEqual(w.mismatches(), []);
});

