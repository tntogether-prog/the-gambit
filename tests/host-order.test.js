// 공용 화면 버튼(대신 진행·자리 비움·참가자 빼기)을 처리하는 순서와, 공용 화면만 할 수 있는 동작을 참가자 입력에서 막는 것을 본다.
//
// 왜 필요한가(2026-12-13 ChatGPT 검수):
//  - G-1213-215619(평균의 3분의 2) A~C: 공용 화면 버튼은 누르는 순간 바로 게임에 적용되고 게임 시계(s.lastAt)를 지금으로 당겼다.
//    A 자리 비움을 마감 시각에 보내면, 그보다 먼저(마감 0.09초 전) 서버에 들어왔지만 공용 화면에 늦게 도착한 숫자가 "시간이 끝났습니다"로 거절됐다.
//    B 마감 0.05초 전에 "이 판 지금 공개"를 누르면, 0.09초 전에 들어와 순서 확인을 기다리던 숫자가 빠진 채 공개됐다.
//    C 마감이 지났는데 공용 화면이 아직 마감을 처리하지 않은 0.1초 사이에 사람을 빼면, 이미 닫혔어야 할 판에서 그 사람의 숫자가 빠졌다.
//    → 이제 버튼은 누른 시각에 줄을 세우고(s.hostQ), 그보다 먼저 서버에 들어온 입력과 먼저 지난 마감을 처리한 뒤 적용한다.
//  - G-1213-214326(게임팩 재검수) "참가자 식별": 공용 화면이 게임에 넘기는 동작은 보낸 사람 '@host'로 들어간다. 참가자 폰이
//    '@host'라는 이름으로 들어오거나, 폰에서 공용 화면 전용 동작(force·away·남을 빼는 quit)을 보내도 엔진이 바깥에서 먼저 거절한다.
// 메모리 서버(가상 시계)로 돈다. 폰→서버 편도는 0.06초로 고정하고, 공용 화면 쪽 통신을 느리게 해 "먼저 들어왔지만 늦게 도착"을 만든다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { World, drive } from './helpers/world.js';
import { MemoryConn } from '../core/transport-memory.js';
import { PlayerSession } from '../core/client.js';

const SEC = 1000;
const PHONE_MS = 60;
const NAMES = ['민수', '지은', '서준', '하린', '도윤', '수아', '예준', '지호'];
const EIGHT = NAMES.map((_, i) => 'U' + String(i + 1).padStart(2, '0'));

async function open(seed, count, cfg = {}) {
  const w = new World({ seed, latency: [PHONE_MS, PHONE_MS], hostLatency: [10, 10], skewMs: 0, cfg });
  await w.openRoom();
  for (let i = 0; i < count; i++) await w.addPhone(NAMES[i]);
  await w.idle(3000);
  return w;
}

async function startGame(w, id, uids) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id }).ok, true);
  w.cmd('setup.none');
  for (const uid of uids) assert.equal(w.cmd('setup.toggle', { uid }).ok, true);
  assert.equal((await w.readyCommand('setup.rules')).ok, true);
  assert.equal(w.cmd('rules.start').ok, true);
  assert.equal(w.s.phase, 'play');
}

/** 폰의 입력이 서버에 at에 들어가도록 보낼 때까지 돌린다. */
async function untilSent(w, at) { const d = at - PHONE_MS - w.sim.now; if (d > 0) await w.idle(d); }
/** 공용 화면이 아는 서버 시각이 at이 될 때까지 돌린다. */
async function untilHost(w, at) { const d = at - w.hostConn.serverNow(); if (d > 0) await w.idle(d); }
/** 이제부터 공용 화면과 서버 사이 통신을 ms만큼 느리게 한다(시계는 연결할 때 잰 대로 둔다). */
function slowHost(w, ms) { w.hostConn.latency = () => ms; }
const lastAction = (w, uid) => [...w.journal].reverse().find((e) => e.k === 'a' && e.uid === uid);

/**
 * 8명이 평균의 3분의 2 첫 판을 연다. U02~U07은 일찍 30을 내고, U08은 안 낸다(마감까지 열려 있게).
 * 돌려주는 D는 첫 판의 마감 시각(서버 시각).
 */
async function twoThirdsOpen(seed) {
  const w = await open(seed, 8);
  await startGame(w, 'two-thirds', EIGHT);
  await w.idle(4 * SEC);                                               // 첫 판 앞 카운트다운(3초)이 끝나 판이 열린다
  const st = w.s.game.st;
  assert.equal(st.phase, 'pick');
  for (const uid of EIGHT.slice(1, 7)) w.phone(uid).session.sendGame({ t: 'pick', r: st.round, x: 30 });
  await w.idle(2 * SEC);
  assert.equal(Object.keys(w.s.game.st.picks).length, 6);
  return { w, D: w.s.game.st.until };
}

/** 공용 화면 쪽 통신을 0.15초로 느리게 하고, U01의 20이 서버에 at에 들어가게 보낸다(공용 화면에는 at + 0.15초에 도착). */
async function lateTwenty(w, at) {
  slowHost(w, 150);
  await untilSent(w, at);
  w.phone('U01').session.sendGame({ t: 'pick', r: w.s.game.st.round, x: 20 });
}

/** 첫 판을 열고 U01의 20이 마감 0.09초 전에 서버에 들어가게 보낸다(공용 화면에는 마감 0.06초 뒤에 도착). */
async function twoThirdsLateTwenty(seed) {
  const { w, D } = await twoThirdsOpen(seed);
  await lateTwenty(w, D - 90);
  return { w, D };
}

const roundOne = (w) => w.s.game.st.hist.find((h) => h.round === 1);

test('검수 A: 마감 시각에 자리 비움을 보내도, 마감 0.09초 전에 서버에 들어온 숫자는 늦게 도착해도 받아들인다', async () => {
  const { w, D } = await twoThirdsLateTwenty(71);
  await untilHost(w, D);
  assert.equal(lastAction(w, 'U01'), undefined, '자리 비움을 보낼 때 U01의 숫자는 아직 공용 화면에 오지 않았다');
  assert.equal(w.cmd('game.away', { uid: 'U08', on: true }).ok, true);
  await w.idle(2 * SEC);
  const a = lastAction(w, 'U01');
  assert.ok(a && a.at < D, `서버에 마감 전에 들어간 숫자(${a && D - a.at}ms 전)`);
  assert.equal(a.ok, true, '마감 시각의 자리 비움 때문에 "시간이 끝났습니다"가 되면 안 된다');
  assert.equal(a.now, a.at, '판정 시각은 서버에 들어온 시각 그대로');
  const h = roundOne(w);
  assert.ok(h, '첫 판이 닫혔다');
  assert.equal(h.sum, 200, '20 + 30×6 = 200');
  assert.equal(w.s.game.st.away.U08, true, '자리 비움은 마감을 처리한 뒤에 들어갔다(표시는 그대로 남는다)');
});

test('검수 A: 마감 전에 보낸 자리 비움은 0.3초 순서 확인 뒤 바로 적용되고, 기다리는 것은 바꾸지 않는다', async () => {
  const { w, D } = await twoThirdsOpen(72);
  await untilHost(w, D - 2000);
  assert.equal(w.cmd('game.away', { uid: 'U08', on: true }).ok, true);
  await w.idle(1 * SEC);
  assert.equal(w.s.game.st.away.U08, true, '마감 2초 전에 보낸 자리 비움이 적용됐다');
  assert.equal(w.s.game.st.phase, 'pick', '이 게임은 자리 비움인 사람도 마감까지 기다린다');
  await lateTwenty(w, D - 90);
  await untilHost(w, D);
  await w.idle(2 * SEC);
  assert.equal(lastAction(w, 'U01').ok, true);
  assert.equal(roundOne(w).sum, 200);
});

test('검수 B: 마감 0.05초 전에 "이 판 지금 공개"를 눌러도, 0.09초 전에 서버에 들어온 숫자를 넣고 공개한다', async () => {
  const { w, D } = await twoThirdsLateTwenty(73);
  await untilHost(w, D - 50);
  assert.equal(lastAction(w, 'U01'), undefined, '누를 때 U01의 숫자는 아직 공용 화면에 오지 않았다');
  const r = w.cmd('game.force');
  assert.equal(r.ok, true);
  assert.equal(r.note, '이 판을 공개했습니다', '누른 자리에서 미리 해 본 결과를 바로 알려 준다');
  await w.idle(2 * SEC);
  const a = lastAction(w, 'U01');
  assert.ok(a && a.at < D - 50, '누르기 전에 서버에 들어간 숫자');
  assert.equal(a.ok, true, '먼저 들어온 숫자가 빠지지 않는다');
  const h = roundOne(w);
  assert.equal(h.sum, 200, '공개한 판에 U01의 20이 들어 있다');
  assert.equal(h.xs[w.s.game.st.pids.indexOf('U01')], 20);
  const force = [...w.journal].reverse().find((e) => e.k === 'a' && e.uid === '@host' && e.a.t === 'force');
  assert.ok(force && force.ok, '대신 진행이 적용됐다');
  assert.ok(force.now < D, `공개 시각은 누른 시각(마감 전)이다: ${force.now - D}`);
  assert.ok(!w.journal.some((e) => e.k === 't' && e.id === 'p1'), '마감 타이머는 따로 불리지 않았다(대신 진행이 먼저 닫음)');
});

test('검수 B: 대신 진행을 누른 뒤 적용 전에 게임이 저절로 넘어갔으면 다음 단계를 또 넘기지 않는다', async () => {
  const w = await open(74, 8);
  await startGame(w, 'two-thirds', EIGHT);
  await w.idle(4 * SEC);
  const st = w.s.game.st;
  assert.equal(st.phase, 'pick');
  for (const uid of EIGHT.slice(0, 7)) w.phone(uid).session.sendGame({ t: 'pick', r: st.round, x: 30 });
  await w.idle(2 * SEC);
  slowHost(w, 150);
  const D = w.s.game.st.until;
  await untilSent(w, D - 1000);
  w.phone('U08').session.sendGame({ t: 'pick', r: st.round, x: 40 });   // 마지막 사람: 모두 확정하면 바로 공개된다(minPickMs 0)
  await untilHost(w, D - 1000 + 50);                                    // 그 숫자가 공용 화면에 오기 전에 "이 판 지금 공개"
  assert.equal(w.s.game.st.phase, 'pick');
  assert.equal(w.cmd('game.force').ok, true);
  await w.idle(1 * SEC);
  const now = w.s.game.st;
  assert.equal(now.phase, 'show', '첫 판 공개 화면에 머문다(대신 진행이 공개 화면까지 넘겨 버리지 않음)');
  assert.equal(now.round, 1);
  assert.equal(roundOne(w).sum, 30 * 7 + 40);
  assert.ok(w.log.some((l) => l.includes('대신 진행을 건너뜀')), '건너뛴 것이 기록에 남는다');
});

test('검수 B: 그사이 마감 시각만 바뀌었으면(모두 내서 공개가 당겨짐) 같은 판이므로 대신 진행을 그대로 한다', async () => {
  const w = await open(83, 8, { games: { 'two-thirds': { minPickMs: 60000 } } });   // 모두 내도 판을 연 지 60초까지는 기다리는 설정
  await startGame(w, 'two-thirds', EIGHT);
  await w.idle(4 * SEC);
  const st = w.s.game.st;
  for (const uid of EIGHT.slice(0, 7)) w.phone(uid).session.sendGame({ t: 'pick', r: st.round, x: 30 });
  await w.idle(2 * SEC);
  slowHost(w, 150);
  const T = w.sim.now + 1000;
  await untilSent(w, T);
  w.phone('U08').session.sendGame({ t: 'pick', r: st.round, x: 40 });   // 마지막 사람: 마감이 판을 연 지 60초로 당겨진다
  await untilHost(w, T + 50);                                           // 그 숫자가 공용 화면에 오기 전에 "이 판 지금 공개"
  assert.equal(w.cmd('game.force').ok, true);
  await w.idle(1 * SEC);
  assert.ok(lastAction(w, 'U08').ok, '먼저 들어온 숫자를 받았다');
  assert.equal(w.s.game.st.phase, 'show', '마감 시각만 바뀐 같은 판이라 대신 진행으로 바로 공개했다');
  assert.equal(roundOne(w).sum, 30 * 7 + 40);
  assert.ok(!w.log.some((l) => l.includes('대신 진행을 건너뜀')));
});

test('검수 C: 마감이 지났는데 아직 처리하기 전(0.1초 뒤)에 사람을 빼도, 닫힌 판에는 그 사람의 숫자가 남는다', async () => {
  const { w, D } = await twoThirdsLateTwenty(75);
  await untilHost(w, D + 100);
  assert.equal(roundOne(w), undefined, '빼기를 누를 때 마감은 아직 처리되지 않았다');
  assert.equal(w.cmd('game.drop', { uid: 'U02' }).ok, true);
  await w.idle(2 * SEC);
  const h = roundOne(w);
  assert.ok(h, '첫 판이 닫혔다');
  assert.equal(h.xs[w.s.game.st.pids.indexOf('U02')], 30, '마감 전에 낸 U02의 30이 닫힌 판에 남는다');
  assert.equal(h.sum, 200, '20 + 30×6 = 200 (빼기를 먼저 했다면 170)');
  assert.equal(w.s.game.st.quit.U02, true, '마감 뒤에 빠졌다');
});

test('먼저 들어온 입력 → 먼저 누른 버튼 → 일시정지 순서로 처리하고, 일시정지를 누른 뒤의 버튼은 받지 않는다', async () => {
  const { w, D } = await twoThirdsOpen(76);
  await lateTwenty(w, D - 3050);                                       // U01의 20: 서버 D-3.05초, 공용 화면 도착 D-2.9초
  await untilHost(w, D - 3000);
  assert.equal(w.cmd('game.drop', { uid: 'U03' }).ok, true);
  await untilHost(w, D - 2950);
  assert.equal(w.cmd('game.pause').ok, true);
  assert.equal(w.cmd('game.drop', { uid: 'U04' }).error, '일시정지 중입니다', '일시정지를 누른 뒤의 버튼은 받지 않는다');
  await w.idle(2 * SEC);
  assert.ok(w.s.paused, '멈췄다');
  assert.equal(w.s.game.st.quit.U03, true, '일시정지 전에 누른 빼기는 멈추기 전에 적용됐다');
  assert.equal(w.s.game.st.quit.U04, undefined);
  assert.equal(lastAction(w, 'U01').ok, true, '두 버튼보다 먼저 들어온 숫자도 받아들였다');
  assert.equal(w.s.game.st.picks.U01, 20);
  const order = w.journal.filter((e) => (e.k === 'a' && (e.uid === 'U01' || e.uid === '@host'))).map((e) => e.uid);
  assert.deepEqual(order.slice(-2), ['U01', '@host'], '숫자가 먼저, 빼기가 나중');
});

test('같은 시각이면 마감이 먼저, 그다음 입력, 그다음 공용 화면 버튼', async () => {
  const { w, D } = await twoThirdsOpen(82);
  await untilHost(w, D);                                               // 마감 시각에 정확히 "이 판 지금 공개"
  assert.equal(w.cmd('game.force').ok, true);
  await w.idle(2 * SEC);
  assert.ok(w.journal.some((e) => e.k === 't' && e.id === 'p1'), '마감이 먼저 판을 닫았다');
  assert.equal(w.s.game.st.phase, 'show', '대신 진행은 이미 넘어간 판을 또 넘기지 않는다(공개 화면에 머묾)');
  assert.ok(w.log.some((l) => l.includes('대신 진행을 건너뜀')));
});

test('줄 선 공용 화면 버튼은 기록에 남아, 적용하기 전에 공용 화면을 새로 열어도 적용된다', async () => {
  const { w, D } = await twoThirdsLateTwenty(77);
  await untilHost(w, D - 400);
  assert.equal(w.cmd('game.drop', { uid: 'U05' }).ok, true);
  await w.idle(100);                                                  // 0.3초 순서 확인이 끝나기 전
  assert.equal(w.s.game.st.quit.U05, undefined, '아직 적용되지 않았다');
  w.engine.stop();
  await w.idle(1000);
  await w.bootHost();
  await w.idle(2 * SEC);
  assert.equal(w.s.game.st.quit.U05, true, '새로 연 공용 화면이 이어서 적용했다');
  assert.deepEqual(w.s.hostQ, [], '줄이 비었다');
});

test('같은 참가자를 두 번 빼거나, 줄 선 동안 같은 자리 비움을 또 보내도 한 번만 적용한다', async () => {
  const { w, D } = await twoThirdsLateTwenty(78);
  await untilHost(w, D - 3000);
  assert.equal(w.cmd('game.drop', { uid: 'U06' }).ok, true);
  assert.equal(w.cmd('game.drop', { uid: 'U06' }).error, '이미 빠진 사람입니다', '줄 서 있는 빼기까지 한 것으로 보고 판단한다');
  assert.equal(w.cmd('game.away', { uid: 'U08', on: true }).ok, true);
  assert.equal(w.cmd('game.away', { uid: 'U08', on: true }).ok, true);
  assert.equal(w.s.hostQ.length, 2, '빼기 하나, 자리 비움 하나');
  await w.idle(1 * SEC);
  assert.equal(w.s.hostQ.length, 0);
  assert.equal(w.s.game.st.quit.U06, true);
  assert.equal(w.s.game.st.away.U08, true);
  assert.ok(!w.log.some((l) => l.includes('공용 화면 버튼을 적용하지 못함')), '실패한 적용이 없다');
});

test('참가자 식별: 폰에서 보낸 대신 진행·남의 자리 비움·남을 빼기는 엔진이 먼저 거절하고, 게임에 넘기지 않는다', async () => {
  const w = await open(79, 8);
  await startGame(w, 'two-thirds', EIGHT);
  await w.idle(4 * SEC);
  const before = JSON.stringify(w.s.game.st);
  const tries = [
    ['U01', { t: 'force' }],
    ['U01', { t: 'away', pid: 'U02', on: true }],
    ['U01', { t: 'away', pid: 'U01', on: true }],
    ['U01', { t: 'quit', pid: 'U02' }],
  ];
  for (const [uid, a] of tries) {
    w.phone(uid).session.sendGame(a);
    await w.idle(1 * SEC);
    const ack = w.phone(uid).session.lastAck;
    assert.equal(ack && ack.ok, false, `${JSON.stringify(a)}는 거절`);
    assert.equal(ack.msg, '공용 화면에서만 할 수 있습니다');
  }
  assert.ok(!w.journal.some((e) => e.k === 'a' && e.uid === 'U01'), '게임에는 넘어가지 않았다');
  assert.equal(JSON.stringify(w.s.game.st), before, '게임 상태가 그대로다');
});

test('참가자 식별: 폰의 "이 게임 그만하기"(자기 자신의 quit)는 그대로 받는다', async () => {
  const w = await open(80, 3);
  await startGame(w, 'square-count', ['U01', 'U02', 'U03']);
  await w.idle(5 * SEC);
  w.phone('U02').session.sendGame({ t: 'quit' });
  await w.idle(1 * SEC);
  const a = lastAction(w, 'U02');
  assert.ok(a, '게임에 넘어갔다');
  assert.equal(a.ok, true, `자기 그만두기는 받는다: ${JSON.stringify(w.phone('U02').session.lastAck)}`);
});

test('참가자 식별: 공용 화면의 예약 ID(@host)로 들어온 사람은 명단에 오르지 않고, 그 이름으로 보낸 입력도 버린다', async () => {
  const w = await open(81, 2);
  const conn = new MemoryConn({ hub: w.hub, sim: w.sim, uid: '@host', latency: () => PHONE_MS, skew: 0, rnd: w.rng.next });
  const session = new PlayerSession({ conn, code: w.code, sched: w.sched });
  await drive(w.sim, session.open());
  await drive(w.sim, session.register('공용화면')).catch(() => {});
  await w.idle(2 * SEC);
  assert.equal(w.s.roster['@host'], undefined, '명단에 없다');
  assert.equal(w.engine.buildPublic().roster.some((r) => r.id === '@host'), false);
  session.send('ready', { on: true });
  await w.idle(2 * SEC);
  assert.equal(w.s.roster['@host'], undefined, '입력으로도 생기지 않는다');
  session.stop();
});

// ───── ChatGPT 검수 G-1213-235249 ─────

/** 네모 세기에서 지금 문제가 열릴 때까지 돌린다. */
async function untilQuestion(w) {
  for (let i = 0; i < 200 && w.s.game.st.phase !== 'q'; i++) await w.idle(500);
  assert.equal(w.s.game.st.phase, 'q');
  return w.s.game.st;
}

test('H1: 빼기를 누른 사이 그 사람이 먼저 통과해 적용 때 안 됐으면, 공용 화면에 까닭을 알리고 결과를 남긴다', async () => {
  const w = await open(96, 4);
  await startGame(w, 'square-count', EIGHT.slice(0, 4));
  let st = await untilQuestion(w);
  w.phone('U01').session.sendGame({ t: 'answer', q: st.qi, n: st.q.answer });   // 첫 정답(1점)
  await w.idle(2 * SEC);
  const qi = st.qi;
  for (let i = 0; i < 200 && !(w.s.game.st.phase === 'q' && w.s.game.st.qi !== qi); i++) await w.idle(500);
  st = w.s.game.st;
  slowHost(w, 150);
  const T = w.sim.now + 500;
  await untilSent(w, T);
  w.phone('U01').session.sendGame({ t: 'answer', q: st.qi, n: st.q.answer });   // 두 번째 정답 → 통과
  await untilHost(w, T + 50);
  const r = w.cmd('game.drop', { uid: 'U01' });
  assert.equal(r.ok, true, '누를 때는 아직 통과 전이라 받는다');
  w.engine.takeNotices();
  await w.idle(2 * SEC);
  const unit = w.s.game.st.units.find((u) => u.members.includes('U01')).id;
  assert.ok(w.s.game.st.passed.includes(unit), '먼저 낸 정답으로 통과했다');
  assert.ok(!(w.s.game.st.quit || {}).U01, '빠지지 않았다');
  assert.deepEqual({ t: w.engine.lastHost.t, ok: w.engine.lastHost.ok, error: w.engine.lastHost.error }, { t: 'quit', ok: false, error: '이미 통과했습니다' });
  assert.deepEqual(w.engine.takeNotices(), ['민수 님을 빼지 못했습니다: 이미 통과했습니다'], '공용 화면에 띄울 까닭');
});

test('H1: 대신 진행을 건너뛰었을 때도 까닭을 알리고, 자리 비움은 알리지 않는다', async () => {
  const w = await open(84, 8);
  await startGame(w, 'two-thirds', EIGHT);
  await w.idle(4 * SEC);
  const st = w.s.game.st;
  for (const uid of EIGHT.slice(0, 7)) w.phone(uid).session.sendGame({ t: 'pick', r: st.round, x: 30 });
  await w.idle(2 * SEC);
  slowHost(w, 150);
  const T = w.sim.now + 500;
  await untilSent(w, T);
  w.phone('U08').session.sendGame({ t: 'pick', r: st.round, x: 40 });   // 마지막 사람 → 바로 공개
  await untilHost(w, T + 50);
  assert.equal(w.cmd('game.force').ok, true);
  w.engine.takeNotices();
  await w.idle(1 * SEC);
  assert.equal(w.engine.lastHost.skipped, true);
  assert.deepEqual(w.engine.takeNotices(), ['그사이 게임이 넘어가 대신 진행은 하지 않았습니다']);
  assert.equal(w.cmd('game.away', { uid: 'U02', on: true }).ok, true);
  await w.idle(1 * SEC);
  assert.equal(w.engine.lastHost.t, 'away');
  assert.deepEqual(w.engine.takeNotices(), [], '자리 비움은 공용 화면이 스스로 보내는 알림이라 띄우지 않는다');
});

test('H3: 마감이 없는 단계(무거운 13을 놓는 시간 무제한)에서도, 그사이 차례가 넘어갔으면 다음 사람 몫을 대신 놓지 않는다', async () => {
  const w = await open(88, 4, { games: { heavy13: { placeMs: 0 } } });
  await startGame(w, 'heavy13', EIGHT.slice(0, 4));
  await w.idle(2 * SEC);
  let st = w.s.game.st;
  assert.equal(st.phase, 'submit');
  for (const uid of EIGHT.slice(0, 4)) w.phone(uid).session.sendGame({ t: 'submit', r: st.round, n: Math.max(...st.hand[uid].nums), c: 'R' });
  await w.idle(2 * SEC);
  st = w.s.game.st;
  assert.equal(st.phase, 'place');
  assert.equal(st.deadline, null, '놓는 시간 무제한: 마감이 없다');
  const first = st.cur;
  slowHost(w, 150);
  const T = w.sim.now + 500;
  await untilSent(w, T);
  w.phone(first).session.sendGame({ t: 'hold', r: st.round });            // 첫 사람이 보류(서버 T)
  await untilHost(w, T + 50);                                            // 그 보류가 공용 화면에 오기 전에 "대신 진행"
  assert.equal(w.cmd('game.force').ok, true);
  await w.idle(2 * SEC);
  st = w.s.game.st;
  assert.deepEqual(st.log, [{ id: first, hold: true }], '보류만 있고, 다음 사람 몫을 대신 놓지 않았다');
  assert.notEqual(st.cur, first, '차례는 다음 사람');
  assert.equal(w.engine.lastHost.skipped, true);
});

// ───── QUESTIONS 45-저-2: 공용 화면의 인터넷이 느린 날 그만큼 더 기다리기 (YS 2026-12-14 00:06) ─────
// ChatGPT G-1213-235249 표: 0.3초만 기다리면 공용 화면까지 편도 0.45초 걸리는 날 마감 0.09초 전 숫자가 빠진다(합 180).
// 0.6초를 기다리면 들어간다(합 200). 1.7초 걸리는 날은 1.5초 한도라 여전히 빠진다.

/**
 * 8명이 평균의 3분의 2 첫 판을 연 뒤, 공용 화면 쪽 통신을 hostMs로 느리게 하고 U02~U07의 30을 받는다
 * (이 여섯 입력이 공용 화면에 닿는 데 걸린 시간을 엔진이 잰다). 그다음 U01의 20이 마감 0.09초 전에 서버에 들어가게 보낸다.
 */
async function slowDayTwenty(seed, hostMs, cfg) {
  const w = await open(seed, 8, cfg);
  await startGame(w, 'two-thirds', EIGHT);
  await w.idle(4 * SEC);
  const st = w.s.game.st;
  assert.equal(st.phase, 'pick');
  slowHost(w, hostMs);
  for (const uid of EIGHT.slice(1, 7)) w.phone(uid).session.sendGame({ t: 'pick', r: st.round, x: 30 });
  await w.idle(4 * SEC);
  assert.equal(Object.keys(w.s.game.st.picks).length, 6);
  const D = w.s.game.st.until;
  await untilSent(w, D - 90);
  w.phone('U01').session.sendGame({ t: 'pick', r: st.round, x: 20 });
  await w.idle(4 * SEC);
  return { w, D };
}

test('45-저-2: 공용 화면까지 0.45초 걸리는 날은 0.6초를 기다려, 마감 0.09초 전 숫자를 받아들인다', async () => {
  const { w, D } = await slowDayTwenty(97, 450);
  const a = lastAction(w, 'U01');
  assert.ok(a && a.at < D, '마감 전에 서버에 들어간 숫자');
  assert.equal(a.ok, true, '늦게 닿았어도 마감 전 입력으로 받는다');
  assert.equal(roundOne(w).sum, 200, '20 + 30×6 = 200');
  const tick = w.journal.find((e) => e.k === 't');
  assert.ok(tick, '마감이 처리됐다');
});

test('45-저-2: 기다리는 시간은 잰 시간 + 0.15초이고, 보통 날은 0.3초, 아주 느린 날도 1.5초를 넘지 않는다', async () => {
  const w = await open(98, 2);
  const e = w.engine;
  assert.equal(e.confirmWait(), 300, '잰 것이 없으면 0.3초');
  const now = w.hostConn.serverNow();
  e.lags = [{ at: now, ms: 40 }, { at: now, ms: 120 }];
  assert.equal(e.confirmWait(), 300, '보통 날(0.12초 이하)은 0.3초 그대로');
  e.lags.push({ at: now, ms: 450 });
  assert.equal(e.confirmWait(), 600, '0.45초 걸린 입력이 있으면 0.6초');
  e.lags.push({ at: now, ms: 1700 });
  assert.equal(e.confirmWait(), 1500, '한도 1.5초');
  e.lags = [{ at: now - 600001, ms: 1700 }, { at: now, ms: 100 }];
  assert.equal(e.confirmWait(), 300, '10분이 지난 잰 값은 잊는다');
  for (let i = 0; i < 25; i++) e.noteLag(now - 500);
  assert.equal(e.lags.length, 20, '최근 20개만 둔다');
  e.noteLag(now - 6000);
  assert.equal(e.lags.length, 20, '5초보다 늦은 것(밀린 입력)은 재지 않는다');
  assert.ok(e.lags.every((l) => l.ms <= 5000));
});

test('45-저-2: 1.7초 걸리는 날은 1.5초까지만 기다려서 마감 0.09초 전 숫자는 여전히 늦은 것으로 처리된다(알려진 한계)', async () => {
  const { w, D } = await slowDayTwenty(99, 1700);
  const a = lastAction(w, 'U01');
  assert.ok(a && a.at < D);
  assert.equal(a.ok, false, '한도를 넘게 늦게 닿았다');
  assert.equal(roundOne(w).sum, 180, 'U01의 20이 빠진 30×6 = 180');
});

test('45-저-2: 다시 연결된 직후 밀려 들어오는 입력은 속도로 재지 않는다', async () => {
  const w = await open(100, 2);
  const e = w.engine;
  e.lags = [];
  e.onConnection(false);
  e.noteLag(w.hostConn.serverNow() - 900);
  assert.equal(e.lags.length, 0, '끊긴 동안은 재지 않는다');
  e.onConnection(true);
  e.noteLag(w.hostConn.serverNow() - 900);
  assert.equal(e.lags.length, 0, '다시 연결된 뒤 1초 동안 닿는 것은 밀린 입력이다');
  await w.idle(1200);
  e.noteLag(w.hostConn.serverNow() - 900);
  assert.equal(e.lags.length, 1);
});

// ───── ChatGPT G-1214-010233 (45-저-2 첫 검수) ─────

test('45-저-2 한계(G-1214-010233 1번): 처음 느려진 마감에는 아직 잰 값이 없어 0.3초만 기다리므로, 마감 0.09초 전 숫자가 빠진다', async () => {
  // 앞 여섯 명의 숫자는 빠른 통신(0.01초)으로 받고, 마지막 숫자만 0.45초 걸려 닿는다. 엔진은 지난 입력만 보고 기다리는 시간을 정하므로
  // 마감(D+0.3초)을 확정한 뒤에야 0.45초 표본을 얻는다. 확정한 점수는 되돌리지 않는다. 이어지는 입력부터는 0.6초를 기다린다.
  const { w, D } = await twoThirdsOpen(97);
  slowHost(w, 450);
  await untilSent(w, D - 90);
  w.phone('U01').session.sendGame({ t: 'pick', r: w.s.game.st.round, x: 20 });
  await w.idle(4 * SEC);
  const a = lastAction(w, 'U01');
  assert.ok(a && a.at < D);
  assert.equal(a.ok, false, '처음 느려진 마감: 마감을 먼저 확정했다(알려진 한계, QUESTIONS 45-저)');
  assert.equal(roundOne(w).sum, 180);
  assert.ok(w.engine.confirmWait() >= 590, `그 입력을 받은 뒤로는 더 기다린다: ${w.engine.confirmWait()}ms`);
});

test('시간 경매(G-1214-010233 2번): 예고가 끝난 뒤 공용 화면이 확정을 기다리는 동안 폰에 "지금 떼면 불참"이라고 하지 않는다', async () => {
  const view = await import('../games/time-auction.view.js');
  const w = await open(87, 2);
  await startGame(w, 'time-auction', EIGHT.slice(0, 2));
  for (let i = 0; i < 40 && w.s.game.st.phase !== 'ready'; i++) await w.idle(250);
  const st = w.s.game.st;
  assert.equal(st.phase, 'ready');
  w.phone('U01').session.sendGame({ t: 'down', r: st.round });
  await w.idle(1 * SEC);
  assert.equal(w.s.game.st.held.U01, true);
  w.engine.lags = [{ at: w.hostConn.serverNow(), ms: 1350 }];                  // 공용 화면 인터넷이 느린 날: 1.5초를 기다린다
  assert.equal(w.engine.confirmWait(), 1500);
  const D = st.startAt;
  const phone = w.phone('U01');
  const html = (now) => view.phoneHtml(phone.session.pub.game.view, phone.session.priv.view, { me: 'U01', now, local: {} });
  await untilSent(w, D - 1000);
  assert.match(html(D - 1000), /지금 떼면 불참입니다/, '예고 중에는 그대로');
  await untilSent(w, D + 600);
  assert.equal(phone.session.pub.game.view.phase, 'ready', '폰은 아직 예고 화면을 받고 있다');
  const shown = html(D + 540);
  assert.doesNotMatch(shown, /불참/, '예고가 끝났으면 불참이라고 하지 않는다');
  assert.match(shown, /참여 확인 중/);
  assert.match(shown, /예고 끝/, '누르고 있는지와 상관없이(공용 화면이 마지막으로 알려 준 값이라 지금 손 상태와 다를 수 있다) "예고 끝"');
  assert.doesNotMatch(shown, /누르는 중/);
  phone.session.sendGame({ t: 'up', r: st.round });                         // 서버에 D+0.6초에 들어간다
  for (let i = 0; i < 80 && !w.s.game.st.log.length; i++) await w.idle(250);
  const e = w.s.game.st.log[0];
  assert.ok(e, '첫 경매가 끝났다');
  assert.equal(e.winner, 'U01', '시작 뒤 뗐으므로 참여였고 혼자 눌러 낙찰');
  assert.equal(e.bids.U01, 6, '0.6초 차감(0.1초 단위)');
});

test('시간 경매(G-1214-014811 2a): 예고가 끝난 뒤에는 누르고 있다고 알려진 사람도, 아닌 사람도 같은 "예고 끝 · 참여 확인 중"', async () => {
  const view = await import('../games/time-auction.view.js');
  const v = { phase: 'ready', round: 1, rounds: 19, deadline: 10000, players: [{ id: 'A', name: '가', tokens: 0 }, { id: 'B', name: '나', tokens: 0 }], hist: [], playoff: null };
  for (const holding of [true, false]) {
    const before = view.phoneHtml(v, { holding, inPlayoff: true }, { me: 'A', now: 9999, local: {} });
    const after = view.phoneHtml(v, { holding, inPlayoff: true }, { me: 'A', now: 10000, local: {} });
    assert.doesNotMatch(before, /예고 끝/);
    assert.match(after, /<b>예고 끝<\/b>/);
    assert.match(after, /참여 확인 중 · 예고가 끝날 때 누르고 있었다면 손을 뗀 시각까지 계산합니다/);
    assert.doesNotMatch(after, /불참|누르는 중/);
  }
  const out = view.phoneHtml({ ...v, playoff: { ids: ['B'], sec: 10 } }, { holding: false, inPlayoff: false }, { me: 'A', now: 10500, local: {} });
  assert.match(out, /대상이 아닙니다/, '단판 대상이 아니면 그대로');
});
