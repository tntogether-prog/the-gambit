// 59-다 ②. 접속 표식의 추가·삭제부터 복구 기록·폰 수신까지 가상 서버로 확인한다.
import { CONFIG } from '../config.js';
import test from 'node:test';
import assert from 'node:assert/strict';
import { replay } from './helpers/replay.js';
import { World, drive } from './helpers/world.js';
import { P } from '../core/room.js';
import { BOTS } from '../core/bots.js';
import { HostEngine } from '../core/engine.js';
import { GAME_LIST } from '../core/registry.js';
import { MemoryConn } from '../core/transport-memory.js';
import { PlayerSession } from '../core/client.js';

const must = (r) => assert.equal(r.ok, true, r.error);
const shifts = (w) => w.journal.filter((e) => e.k === 'shift');
const cut = (w, uid, offline = true) => w.phone(uid).conn.setOffline(offline);
const mover = (w) => w.s.game.st.pids[w.s.game.st.turn];
async function room({ rules = false, detectMs = 0, id = 'twelve-janggi', count = 3, participants = 2, cfg = {} } = {}) {
  const w = new World({ seed: 176, latency: [20, 20], hostLatency: [20, 20], skewMs: 0, detectMs, cfg });
  await w.openRoom();
  for (let n = 1; n <= count; n++) await w.addPhone('참가' + n);
  await w.idle(1500);
  must(w.cmd('setup.open'));
  must(w.cmd('setup.game', { id }));
  must(w.cmd('setup.none'));
  for (const { uid } of w.phones.slice(0, participants)) must(w.cmd('setup.toggle', { uid }));
  must(await w.readyCommand('setup.rules'));
  if (!rules) must(w.cmd('rules.start'));
  await w.idle(600);
  return w;
}

test('거짓말 전달 · 뺀 사람이 끊겨도 남은 참가자의 연결 대기 60초를 보존한다', async () => {
  const w = await room({ id: 'bluff-relay', count: 6, participants: 6 });
  must(w.cmd('game.drop', { uid: 'U03' }));
  await w.idle(900);
  assert.equal(w.s.game.st.players.find((p) => p.id === 'U03').quit, true);
  cut(w, 'U03');
  await w.idle(1000);
  assert.equal(w.pub.wait, null);
  assert.equal(w.s.paused, null);
  assert.equal(w.s.game.waited, 0);
  cut(w, 'U04');
  await w.idle(500);
  assert.deepEqual(w.s.paused.missing, ['U04']);
  assert.equal(w.s.paused.until - w.s.paused.at, 60000);
  cut(w, 'U04', false);
  await w.idle(600);
  assert.equal(w.pub.wait, null);
  assert.equal(w.s.paused, null);
});

test('관전자와 같은 uid의 다른 탭은 제외하고 마지막 연결만 감지한다', async () => {
  const w = await room({ count: 17 });
  const conn = new MemoryConn({ hub: w.hub, sim: w.sim, uid: 'U01', latency: () => 20 });
  const tab = new PlayerSession({ conn, code: w.code, sched: w.sched });
  await drive(w.sim, tab.open());
  tab.start();
  await w.idle(500);
  assert.equal(Object.keys(w.raw(P.presence(w.code)).U01).length, 2);
  cut(w, 'U17');
  cut(w, 'U01');
  await w.idle(1000);
  assert.equal(w.s.paused, null);
  conn.setOffline(true);
  await w.idle(500);
  assert.equal(w.pub.pausedBy, 'connection');
  assert.equal(w.pub.wait.count, 1);
  assert.deepEqual(Object.keys(w.pub.wait).sort(), ['count', 'goAt', 'until']);
  assert.deepEqual(w.s.paused.missing, ['U01']);
  cut(w, 'U01', false);
  await w.idle(500);
  assert.equal(w.pub.wait, null);
  assert.equal(shifts(w).length, 1);
});

test('마감 1초 전 둘이 끊겨 겹친 시간과 재개 예고를 한 번만 옮긴다. 공용 화면 재시작과 예고 중 재단절', async () => {
  const w = await room();
  const deadline = w.s.game.st.deadline;
  await w.idle(deadline - w.sim.now - 1000);
  cut(w, 'U01');
  cut(w, 'U02');
  await w.idle(3000);
  const start = w.s.paused.at;
  assert.equal(w.pub.wait.count, 2);
  cut(w, 'U01', false);
  await w.idle(1000);
  assert.equal(w.pub.wait.count, 1);
  assert.equal(w.cmd('game.resume').ok, false);
  await w.bootHost({ freshConn: true });
  await w.idle(1500);
  assert.equal(w.s.paused.at, start);
  assert.equal(w.s.game.st.deadline, deadline);
  cut(w, 'U02', false);
  await w.idle(1000);
  assert.ok(w.pub.wait.goAt > w.sim.now);
  cut(w, 'U01');
  await w.idle(3500);
  assert.equal(w.pub.wait.goAt, null);
  assert.equal(shifts(w).length, 0);
  cut(w, 'U01', false);
  await w.idle(500);
  const end = w.pub.wait.goAt;
  await w.idle(end - w.sim.now + 200);
  assert.equal(w.s.paused, null);
  assert.equal(shifts(w).length, 1);
  assert.equal(w.s.game.st.deadline, deadline + end - start);
  assert.equal(w.s.game.waited, end - start);
  assert.equal(w.s.game.inputNo, 1);
  assert.deepEqual(w.mismatches(), []);
  await w.idle(2000);
  assert.equal(w.s.phase, 'result');
});

test('빠른 복귀와 정지 예약 중 복귀에도 이전 번호·누락·오프라인 입력은 수가 되지 않는다', async () => {
  const w = await room();
  const uid = mover(w);
  const s = w.phone(uid).session;
  const { gid, inputNo, view } = s.pub.game;
  const a = BOTS['twelve-janggi'](view, s.priv.view, uid, w.rng);
  cut(w, uid);
  await w.idle(60);
  assert.equal(w.s.pauseReq.by, 'connection');
  assert.equal(s.sendGame(a), null);
  cut(w, uid, false);
  await w.idle(800);
  assert.equal(shifts(w).length, 1);
  assert.equal(w.s.paused, null);
  for (const [payload, pattern] of [[{ gid, a, inputNo }, /재개 전/], [{ gid, a }, /새로고침/]]) {
    s.send('g', payload);
    await w.idle(500);
    assert.match(s.lastAck.msg, pattern);
    assert.equal(w.s.game.st.moves, 0);
  }
  s.sendGame(a);
  await w.idle(500);
  assert.equal(w.s.game.st.moves, 1);
});

test('59초에 돌아왔다 다시 끊겨도 예고를 포함해 판당 누적 60초까지만 기다린다', async () => {
  const w = await room();
  cut(w, 'U01');
  await w.idle(600);
  cut(w, 'U01', false);
  await w.idle(1000);
  const first = w.s.game.waited;
  assert.ok(first > 0 && first < 2000);
  cut(w, 'U02');
  await w.idle(59000 - first);
  cut(w, 'U02', false);
  await w.idle(400);
  assert.ok(w.pub.wait.goAt);
  cut(w, 'U02');
  await w.idle(1500);
  assert.equal(w.s.paused, null);
  assert.equal(w.s.game.waited, 60000);
  assert.equal(shifts(w).reduce((n, e) => n + e.ms, 0), 60000);
  assert.deepEqual(w.engine.aliveIds(), ['U01', 'U02', 'U03']);
  await w.idle(91000);
  assert.equal(w.s.phase, 'result');
});

test('수동·허락 종료 정지는 전원이 돌아와도 풀지 않는다', async () => {
  for (const grant of [false, true]) {
    const w = await room();
    if (!grant) must(w.cmd('game.pause'));
    cut(w, 'U01');
    await w.idle(1000);
    if (grant) must(w.cmd('game.pause', { by: 'grant' }));
    cut(w, 'U01', false);
    await w.idle(121000);
    assert.equal(w.s.phase, 'play');
    assert.equal(w.s.paused.by, grant ? 'grant' : undefined);
    assert.equal(shifts(w).length, 0);
    must(w.cmd('game.resume'));
    assert.equal(shifts(w).length, 1);
  }
});

test('공용 화면 단절은 선수 단절이 아니다. 감지가 마감보다 늦으면 시간패를 되돌리지 않는다', async () => {
  const w = await room({ detectMs: 5000 });
  w.hostConn.setOffline(true);
  await w.idle(4000);
  assert.equal(w.engine.online, null);
  w.hostConn.setOffline(false);
  await w.idle(2000);
  assert.equal(w.s.paused, null);
  await w.idle(w.s.game.st.deadline - w.sim.now - 3000);
  cut(w, mover(w));
  await w.idle(7000);
  assert.equal(w.s.phase, 'result');
  assert.equal(shifts(w).length, 0);
});

test('규칙 안내 중에는 설명·과반 준비를 보존하고 복귀 뒤 시작한다. 만료하면 명단을 유지하고 시작한다', async () => {
  for (const returns of [true, false]) {
    const w = await room({ rules: true });
    const g = w.s.rules.g;
    w.phone('U01').session.send('rulesOk', { on: true, g });
    await w.idle(500);
    cut(w, 'U01');
    await w.idle(500);
    must(w.cmd('rules.read', { n: w.s.rules.n }));
    w.phone('U02').session.send('rulesOk', { on: true, g });
    await w.idle(3000);
    assert.equal(w.cmd('rules.start').ok, false);
    assert.equal(w.s.rules.read, true);
    assert.equal(w.pub.wait.count, 1);
    if (returns) {
      cut(w, 'U01', false);
      await w.idle(4000);
      assert.equal(w.s.phase, 'play');
      assert.equal(w.s.game.waited, 0);
    } else {
      await w.idle(60000);
      assert.equal(w.s.phase, 'play');
      assert.deepEqual(w.s.game.players, ['U01','U02']);
      assert.equal(w.s.paused, null);
      assert.equal(w.s.game.waited, 0);
      assert.equal(w.s.rules, null);
      assert.deepEqual(w.engine.aliveIds(), ['U01', 'U02', 'U03']);
    }
  }
});

test('32종 첫 단계에서 네모 세기·헥사곤은 계속하고 나머지는 정지 시간만큼 한 번만 연장한다', async () => {
  const w = await room({ count: 10 });
  must(w.cmd('game.abort'));
  for (const logic of GAME_LIST) {
    const { id, minPlayers } = logic.meta;
    must(w.cmd('setup.open'));
    must(w.cmd('setup.game', { id }));
    must(w.cmd('setup.none'));
    for (const { uid } of w.phones.slice(0, minPlayers)) must(w.cmd('setup.toggle', { uid }));
    must(w.cmd('setup.rules'));
    must(w.cmd('rules.start'));
    const before = structuredClone(w.s.game.st);
    const timers = logic.timers(before);
    const n = shifts(w).length;
    cut(w, 'U01');
    await w.idle(5000);
    if (id === 'square-count' || id === 'hexagon') {
      assert.equal(w.s.paused, null, id);
      assert.equal(w.pub.wait, null, id);
      assert.equal(w.pub.game.waitUsed, true, id);
      cut(w, 'U01', false);
      await w.idle(3500);
      assert.equal(shifts(w).length, n, id);
      must(w.cmd('game.abort'));
      continue;
    }
    assert.equal(w.s.paused?.by, 'connection', id);
    assert.deepEqual(w.s.game.st, before, id);
    cut(w, 'U01', false);
    await w.idle(3500);
    assert.equal(w.s.paused, null, id);
    assert.equal(shifts(w).length, n + 1, id);
    const gap = shifts(w).at(-1).ms;
    // 결! 합! 등은 타이머 이름에도 시각이 들어간다. 마감 수와 각 시각을 따로 비교한다.
    assert.deepEqual(logic.timers(w.s.game.st).map((t) => t.at), timers.map((t) => t.at + gap), id);
    logic.shiftTime(before, gap);
    assert.deepEqual(w.s.game.st, before, id);
    must(w.cmd('game.abort'));
  }
});

test('공용 화면의 정지 기록을 다시 읽어도 새 허락으로 직접 풀 때까지 기다린다', async () => {
  const w = await room();
  cut(w, 'U01');
  await w.idle(1500);
  const at = w.s.paused.at;
  w.engine.setGrantUntil(w.sim.now + 2000);
  await w.idle(3000);
  assert.equal(w.engine.halted.reason, 'grant');
  const { engine: old } = w;
  cut(w, 'U01', false);
  const engine = new HostEngine({ conn: w.hostConn, code: w.code, games: old.games, cfg: w.cfg, sched: w.sched });
  await drive(w.sim, engine.start({ resume: { at: old.halted.at, by: 'halt' } }));
  await w.idle(10000);
  assert.equal(engine.s.paused.by, 'grant');
  assert.equal(engine.s.paused.at, at);
  must(engine.command('game.resume'));
  assert.equal(engine.s.game.inputNo, 1);
  engine.stop();
});

test('대기 이름은 공용 화면에만 안전하게 표시하고 폰은 인원만 표시한다', async () => {
  const { connectionBanner } = await import('../ui/dom.js');
  const w = await room();
  cut(w, 'U01');
  await w.idle(1000);
  const phone = connectionBanner(w.pub, w.sim.now);
  const host = connectionBanner(w.pub, w.sim.now, ['나래<폰>']);
  assert.match(host, /나래&lt;폰&gt; 님 폰을 기다리고 있어요/);
  assert.doesNotMatch(phone, /나래|U01|참가1/);
  assert.match(phone, /1명/);
  assert.match(phone, /시간이 끝나면 기다리지 않고 이어서 진행해요/);
});


// 59-다 ③. 테스트에서는 실사용 설정(300초)과 기본 규칙(600초)을 모두 확인한다.
const bidders = ['U01', 'U02'];
const press = (w, uid, t = 'down') => w.phone(uid).session.sendGame({ t, r: w.s.game.st.round });
function confirmHold(w, uid, on = true, goAt = w.pub.wait.goAt) {
  const { gid, inputNo, view } = w.pub.game;
  w.phone(uid).session.send('g', { gid, inputNo, a: { t: 'rehold', r: view.round, goAt, on } });
}
async function auctionRoom(config = {}) {
  const w = await room({ id: 'time-auction', cfg: { games: { 'time-auction': config } } });
  for (const uid of bidders) press(w, uid);
  await w.idle(12000);
  assert.equal(w.s.game.st.phase, 'run');
  return w;
}

test('시간 경매 · 미복귀와 손 뗌 유실은 정지까지만 차감하고 유찰을 한 번 기록', async () => {
  for (const budgetMs of [300000, 600000]) {
    const w = await auctionRoom({ budgetMs });
    const start = w.s.game.st.startAt;
    cut(w, 'U01');
    await w.idle(900);
    const used = Math.floor((w.s.paused.at - start) / 100);
    await w.idle(60000);
    const st = w.s.game.st;
    assert.equal(st.log.length, 1);
    assert.equal(st.log[0].kind, 'tie');
    assert.ok(used > 0 && used < 20);
    for (const uid of bidders) assert.equal(st.bal[uid], budgetMs / 100 - used);
    assert.deepEqual(st, replay(w.journal));
  }
});

test('시간 경매 · 빠른 복귀에도 예고. 기존 참가자만 계속 누르고 묵은 손 뗌은 거절', async () => {
  const w = await auctionRoom();
  const { gid, inputNo } = w.pub.game;
  press(w, 'U02', 'up');
  await w.idle(550);
  cut(w, 'U01');
  await w.idle(700);
  await w.bootPhone(w.phone('U01'));
  await w.idle(500);
  const end = w.pub.wait.goAt;
  assert.ok(end > w.sim.now);
  for (const uid of [...bidders, 'U03']) confirmHold(w, uid);
  await w.idle(600);
  assert.deepEqual(w.s.paused.keep, { U01: true });
  assert.doesNotMatch(JSON.stringify(w.rawPublic()), /"keep"|"held"|"bids"/);
  await w.idle(end - w.sim.now + 200);
  w.phone('U01').session.send('g', { gid, inputNo, a: { t: 'up', r: 1 } });
  await w.idle(700);
  assert.ok(w.s.game.st.held.U01);
  const cost = Math.floor((w.sim.now + 20 - w.s.game.st.startAt) / 100);
  press(w, 'U01', 'up');
  await w.idle(600);
  assert.equal(w.s.game.st.log[0].bids.U01, cost);
  assert.deepEqual(w.s.game.st, replay(w.journal));
});

test('시간 경매 · 재단절 시 앞 예고 무효, 새 확인 직후 마감 직전 취소와 공용 화면 재시작', async () => {
  const w = await auctionRoom();
  cut(w, 'U01');
  await w.idle(800);
  cut(w, 'U01', false);
  await w.idle(450);
  const old = w.pub.wait.goAt;
  confirmHold(w, 'U01');
  await w.idle(600);
  cut(w, 'U02');
  await w.idle(600);
  await w.bootHost({ freshConn: true });
  await w.idle(1400);
  cut(w, 'U02', false);
  await w.idle(500);
  const end = w.pub.wait.goAt;
  assert.ok(end > old);
  confirmHold(w, 'U01', true, old);
  confirmHold(w, 'U02');
  await w.idle(end - w.sim.now - 100);
  assert.deepEqual(w.s.paused.keep, { U02: true });
  confirmHold(w, 'U02', false);
  await w.idle(800);
  assert.equal(w.s.game.st.log[0].kind, 'tie');
  assert.equal(w.s.game.inputNo, 1);
});

test('시간 경매 · 꼴찌 단판에서 연결이 끊겨도 본 경기 잔액과 단판 결과를 중복 처리하지 않는다', async () => {
  const w = await auctionRoom({ rounds: 1 });
  for (const uid of bidders) press(w, uid, 'up');
  await w.idle(700);
  const bal = structuredClone(w.s.game.st.bal);
  assert.ok(w.s.game.st.playoff);
  for (const uid of bidders) press(w, uid);
  await w.idle(12000);
  cut(w, 'U01');
  await w.idle(800);
  cut(w, 'U01', false);
  await w.idle(4000);
  assert.equal(w.s.phase, 'result');
  assert.equal(w.s.game.st.log.length, 2);
  assert.deepEqual(w.s.game.st.bal, bal);
  assert.deepEqual(w.s.game.st, replay(w.journal));
});

test('32종의 최소·최대 인원에서 아무도 입력하지 않아도 마감만으로 끝난다', () => {
  for (const game of GAME_LIST) {
    const { id, minPlayers, maxPlayers, kind } = game.meta;
    for (const count of new Set([minPlayers, maxPlayers])) {
      const players = Array.from({ length: count }, (_, i) => ({ id: 'U' + i, name: '참가' + i }));
      let now = 100000;
      const state = game.createState({ players, seed: 12, now, config: { ...CONFIG.games[id], role: kind } });
      // 무한 반복으로 시험 자체가 멎지 않게 한다. 게임 규칙에는 상한을 추가하지 않는다.
      for (let step = 0; !game.isOver(state) && step < 2000; step++) {
        const next = [...game.timers(state)].sort((a, b) => a.at - b.at)[0];
        assert.ok(Number.isFinite(next?.at) && next.at >= now, id + ' ' + count + '명 ' + state.phase);
        now = next.at;
        game.onTimer(state, next.id, { now, at: now });
      }
      assert.ok(game.isOver(state), id + ' ' + count + '명 ' + state.phase);
    }
  }
});
