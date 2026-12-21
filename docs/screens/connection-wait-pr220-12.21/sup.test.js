// PR #220 검수 보충: 방으로 만들기 번거로운 갈래를 가상 서버로 본다. 검수 도구이며 npm test에는 들어가지 않는다.
// 돌리는 법: 저장소 루트에 tests-tmp/ 폴더를 만들어 이 파일을 넣고 `node --test tests-tmp/sup.test.js` (돌린 뒤 폴더는 지운다).
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../tests/helpers/world.js';

const must = (r) => assert.equal(r.ok, true, r.error);
const cut = (w, uid, offline = true) => w.phone(uid).conn.setOffline(offline);
async function rulesRoom(id, count, participants) {
  const w = new World({ seed: 220, latency: [20, 20], hostLatency: [20, 20], skewMs: 0 });
  await w.openRoom();
  for (let n = 1; n <= count; n++) await w.addPhone('참가' + n);
  await w.idle(1500);
  must(w.cmd('setup.open')); must(w.cmd('setup.game', { id })); must(w.cmd('setup.none'));
  const U = w.phones.slice(0, participants).map((p) => p.uid);
  for (const uid of U) must(w.cmd('setup.toggle', { uid }));
  must(await w.readyCommand('setup.rules'));
  const ready = (uid, on = true) => w.phone(uid).session.send('rulesOk', { on, g: w.pub.rules.g });
  return { w, U, ready };
}

test('S1 끊긴 채 시작한 사람이 계속 없을 때 다른 사람이 끊기면 그 사람만 세어 멈추고, 한도는 합쳐서 60초', async () => {
  const { w, U, ready } = await rulesRoom('price-market', 6, 5);
  console.log('talkMs', w.pub.rules.talkMs, 'talkAllReady', w.pub.rules.talkAllReady);
  cut(w, U[4]);
  await w.idle(800);
  must(w.cmd('rules.read', { n: w.pub.rules.n }));
  if (w.pub.rules.talkUntil) await w.idle(w.pub.rules.talkUntil - w.engine.conn.serverNow() + 1000); else await w.idle(1000);
  assert.equal(w.pub.wait.count, 1);
  for (const u of U.slice(0, 4)) ready(u);
  await w.idle(61000);
  assert.equal(w.s.phase, 'play');
  assert.deepEqual(w.s.game.absentAtStart, [U[4]]);
  assert.equal(w.s.paused, null);
  await w.idle(5000);
  assert.equal(w.s.paused, null, '같은 끊김으로 멈추지 않는다');
  cut(w, U[1]);
  await w.idle(1500);
  assert.equal(w.s.paused?.by, 'connection');
  assert.deepEqual(w.s.paused.missing, [U[1]], '끊긴 채 시작한 사람은 세지 않는다');
  assert.equal(w.s.paused.until - w.s.paused.at, 60000);
  await w.idle(10000);
  cut(w, U[1], false);
  await w.idle(5000);
  assert.equal(w.s.paused, null);
  const used = w.s.game.waited;
  assert.ok(used > 9000 && used < 16000, String(used));
  cut(w, U[4], false);            // 처음부터 없던 사람이 돌아옴
  await w.idle(2000);
  assert.equal(w.s.game.absentAtStart, undefined);
  assert.equal(w.s.paused, null, '돌아왔다고 멈추지 않는다');
  cut(w, U[4]);                    // 다시 끊김 → 이번에는 멈춤, 남은 한도만
  await w.idle(1500);
  assert.deepEqual(w.s.paused?.missing, [U[4]]);
  assert.equal(w.s.paused.until - w.s.paused.at, 60000 - used);
  await w.idle(60000);
  assert.equal(w.s.paused, null);
  assert.equal(w.s.game.waited, 60000);
  assert.equal(w.pub.game.waitUsed, true);
});

test('S2 1분이 지난 뒤(시작 전)에 다른 사람이 또 끊기면 새로 기다리지 않고, 그 사람도 끊긴 채 시작한다', async () => {
  const { w, U, ready } = await rulesRoom('price-market', 6, 5);
  cut(w, U[4]);
  await w.idle(800);
  must(w.cmd('rules.read', { n: w.pub.rules.n }));
  if (w.pub.rules.talkUntil) await w.idle(w.pub.rules.talkUntil - w.engine.conn.serverNow() + 1000); else await w.idle(1000);
  await w.idle(61000);
  assert.equal(w.s.phase, 'rules');
  assert.ok(w.s.rules.waitExpired);
  cut(w, U[3]);
  await w.idle(5000);
  assert.equal(w.pub.wait, null, '두 번째 끊김에는 기다림이 없다');
  ready(U[0]); ready(U[1]);       // 접속 3명 가운데 2명
  await w.idle(3000);
  assert.equal(w.s.phase, 'play');
  assert.deepEqual(w.s.game.absentAtStart, [U[3], U[4]]);
  assert.equal(w.s.paused, null);
});

test('S3 기다리는 중 돌아와 풀린 뒤 다시 끊기면 새 1분이 시작된다(한도가 끝나 풀린 것이 아니므로)', async () => {
  const { w, U } = await rulesRoom('twelve-janggi', 3, 2);
  cut(w, U[1]);
  await w.idle(800);
  must(w.cmd('rules.read', { n: w.pub.rules.n }));
  await w.idle(1000);
  const first = w.s.rules.wait.until;
  await w.idle(30000);
  cut(w, U[1], false);
  await w.idle(5000);
  assert.equal(w.pub.wait, null);
  assert.equal(w.s.rules.waitExpired, undefined);
  cut(w, U[1]);
  await w.idle(1500);
  assert.ok(w.s.rules.wait, '새 기다림');
  console.log('두 번째 기다림 한도(ms):', w.s.rules.wait.until - w.s.rules.wait.at, '첫 기다림 끝보다', w.s.rules.wait.until - first, 'ms 뒤');
});

test('S4 1:1에서 둘 다 끊긴 채 1분이 지나면 시작하지 않고, 한 명이 돌아와 준비하면 시작한다', async () => {
  const { w, U, ready } = await rulesRoom('twelve-janggi', 3, 2);
  ready(U[0]); ready(U[1]);
  await w.idle(800);
  cut(w, U[0]); cut(w, U[1]);
  await w.idle(800);
  must(w.cmd('rules.read', { n: w.pub.rules.n }));
  await w.idle(62000);
  assert.equal(w.s.phase, 'rules');
  assert.ok(w.s.rules.waitExpired);
  cut(w, U[0], false);
  await w.idle(3000);
  console.log('한 명 복귀 뒤 단계:', w.s.phase, '끊긴 채 시작:', w.s.game?.absentAtStart);
  assert.equal(w.s.phase, 'play');
});

test('S5 1분이 지난 뒤에는 준비가 모자라도 공용 화면 "지금 시작"으로 끊긴 사람을 둔 채 시작할 수 있다', async () => {
  const { w, U } = await rulesRoom('price-market', 6, 5);
  cut(w, U[4]);
  await w.idle(800);
  must(w.cmd('rules.read', { n: w.pub.rules.n }));
  if (w.pub.rules.talkUntil) await w.idle(w.pub.rules.talkUntil - w.engine.conn.serverNow() + 1000); else await w.idle(1000);
  assert.equal(w.cmd('rules.start').ok, false, '기다리는 중에는 거절');
  await w.idle(61000);
  assert.equal(w.s.phase, 'rules');
  must(w.cmd('rules.start'));
  assert.equal(w.s.phase, 'play');
  assert.deepEqual(w.s.game.absentAtStart, [U[4]]);
});
