// 59-다 ②. 접속 표식의 추가·삭제부터 복구 기록·폰 수신까지 가상 서버로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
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
async function room({ rules = false, detectMs = 0, id = 'twelve-janggi', count = 3 } = {}) {
  const w = new World({ seed: 176, latency: [20, 20], hostLatency: [20, 20], skewMs: 0, detectMs });
  await w.openRoom();
  for (let n = 1; n <= count; n++) await w.addPhone('참가' + n);
  await w.idle(1500);
  must(w.cmd('setup.open'));
  must(w.cmd('setup.game', { id }));
  must(w.cmd('setup.none'));
  for (const uid of ['U01', 'U02']) must(w.cmd('setup.toggle', { uid }));
  must(await w.readyCommand('setup.rules'));
  if (!rules) must(w.cmd('rules.start'));
  await w.idle(600);
  return w;
}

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

test('119초에 돌아왔다 다시 끊겨도 예고를 포함해 판당 누적 120초까지만 기다린다', async () => {
  const w = await room();
  cut(w, 'U01');
  await w.idle(600);
  cut(w, 'U01', false);
  await w.idle(1000);
  const first = w.s.game.waited;
  assert.ok(first > 0 && first < 2000);
  cut(w, 'U02');
  await w.idle(119000 - first);
  cut(w, 'U02', false);
  await w.idle(400);
  assert.ok(w.pub.wait.goAt);
  cut(w, 'U02');
  await w.idle(1500);
  assert.equal(w.s.paused, null);
  assert.equal(w.s.game.waited, 120000);
  assert.equal(shifts(w).reduce((n, e) => n + e.ms, 0), 120000);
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

test('규칙 안내 중에는 설명·과반 준비를 보존하고 복귀 뒤 시작한다. 만료하면 다시 고른다', async () => {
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
      await w.idle(120000);
      assert.equal(w.s.phase, 'setup');
      assert.deepEqual(w.s.setup.picked, []);
      assert.equal(w.s.rules, null);
      assert.deepEqual(w.engine.aliveIds(), ['U01', 'U02', 'U03']);
    }
  }
});

test('등록된 모든 게임의 첫 단계에서 정지 중 상태를 보존하고 마감마다 한 번만 연장한다', async () => {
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
