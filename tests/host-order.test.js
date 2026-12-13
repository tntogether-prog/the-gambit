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

function startGame(w, id, uids) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id }).ok, true);
  w.cmd('setup.none');
  for (const uid of uids) assert.equal(w.cmd('setup.toggle', { uid }).ok, true);
  assert.equal(w.cmd('setup.rules').ok, true);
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
  startGame(w, 'two-thirds', EIGHT);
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
  startGame(w, 'two-thirds', EIGHT);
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
  startGame(w, 'two-thirds', EIGHT);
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
  startGame(w, 'two-thirds', EIGHT);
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
  startGame(w, 'square-count', ['U01', 'U02', 'U03']);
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
