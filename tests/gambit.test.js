// 가상 서버에 공용 화면과 실제 PlayerSession을 붙여 장부, 공개 자료, 폰별 자료를 따로 확인한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from './helpers/world.js';
import { mainRewards } from '../core/gambit.js';

const [A, B, C, D, E] = ['U01', 'U02', 'U03', 'U04', 'U05'];
const phone = (w, id) => w.phone(id).session;
const gb = (w, id) => phone(w, id).priv.gb;
const cmd = (w, type, data) => {
  const r = w.cmd(type, data);
  assert.ok(r.ok, type + ' ' + (r.error || ''));
};
async function open(seed, count = 5) {
  const w = new World({ seed, latency: [20, 20], hostLatency: [10, 10], skewMs: 0 });
  await w.openRoom();
  for (let i = 0; i < count; i++) await w.addPhone('참가자' + i);
  await w.idle();
  assert.equal(gb(w, A), null);
  assert.ok((await w.readyCommand('eve.start')).ok);
  await w.idle(500);
  return w;
}
async function rules(w, id = 'square-count', picked, role) {
  cmd(w, 'setup.open');
  cmd(w, 'setup.game', { id, role });
  if (picked) {
    cmd(w, 'setup.none');
    for (const uid of picked) cmd(w, 'setup.toggle', { uid });
  }
  cmd(w, 'setup.rules');
  await w.idle(500);
}
function send(w, uid, type, tx, data) {
  return phone(w, uid).send('gb.' + type, { tx, window: gb(w, uid).window, ...data });
}
async function act(w, uid, type, tx, data, ok = true) {
  const key = send(w, uid, type, tx, data);
  await w.idle(600);
  const ack = phone(w, uid).lastAck;
  assert.equal(ack.key, key);
  assert.equal(ack.ok, ok, tx + ' ' + ack.msg);
}
const clean = (w) => {
  assert.deepEqual(w.log, []);
  assert.deepEqual(w.mismatches(), []);
  assert.equal(w.inboxSize(), 0);
};

test('갬빗 · 시작 명단에만 지급하고 폰 재접속·방 복구·거래 재시도에 다시 주지 않는다', async () => {
  const w = await open(810);
  assert.equal(gb(w, A).bal, 1);
  assert.equal(gb(w, A).window, null);
  const late = await w.addPhone('추가');
  await w.idle(500);
  assert.equal(w.s.gb.bal[late.uid], undefined);
  assert.ok(!late.session.priv?.gb);
  assert.ok(!late.session.inRoster);
  await rules(w);
  const window = gb(w, A).window;
  assert.ok(window);
  await act(w, A, 'send', 'a', { to: B, n: 1, from: C });
  assert.deepEqual([gb(w, A).bal, gb(w, B).bal, gb(w, C).bal], [0, 1, 1]);
  assert.deepEqual(gb(w, B).incoming[A], gb(w, A).outgoing[B]);
  assert.deepEqual(w.rawPrivate(C).gb, { status: 'alive', bal: 1, window, incoming: {}, outgoing: {} });
  assert.equal(w.rawPublic().gb, undefined);
  assert.doesNotMatch(JSON.stringify(w.rawPublic()), /"(?:incoming|outgoing|bal|mail|pend|receipts|window)":/);
  await w.bootHost({ freshConn: true });
  await w.bootPhone(w.phone(B));
  await w.idle();
  await act(w, A, 'send', 'a', { to: B, n: 1 });
  assert.equal(gb(w, B).incoming[A].n, 1);
  await act(w, B, 'take', 'a', { from: A, v: gb(w, B).incoming[A].v });
  assert.equal(gb(w, B).bal, 2, '거래 번호는 인증된 보낸 사람별로 구분한다');
  assert.equal(w.s.gb.log.length, 2);
  clean(w);
});

test('갬빗 · 한 잔액으로 두 번 보내거나 잘못된 금액·대상으로 보내지 못한다', async () => {
  const w = await open(811);
  cmd(w, 'eve.out', { uid: E });
  await rules(w);
  assert.equal(gb(w, E).window, null);
  for (const [i, data] of [
    ...[0, -1, 2, 0.5, '1', null, true, 2 ** 53].map((n) => ({ to: B, n })),
    ...[A, E, '없음', '__proto__', 'constructor', [B]].map((to) => ({ to, n: 1 })),
  ].entries()) await act(w, A, 'send', 'bad' + i, data, false);
  await act(w, E, 'send', 'out', { window: gb(w, A).window, to: A, n: 1 }, false);
  assert.deepEqual(w.s.gb.log.map((x) => x.k), ['lose']);
  const k1 = send(w, A, 'send', '1', { to: B, n: 1 });
  const k2 = send(w, A, 'send', '2', { to: C, n: 1 });
  await w.idle(600);
  const yes = k1 < k2 ? B : C, no = yes === B ? C : B;
  assert.deepEqual([gb(w, A).bal, gb(w, yes).incoming[A].n, gb(w, no).incoming[A]], [0, 1, undefined]);
  assert.deepEqual(w.s.gb.log.map((x) => x.k), ['lose', 'send']);
  await act(w, A, 'back', '3', { to: yes, v: gb(w, A).outgoing[yes].v });
  await act(w, A, 'send', k1 < k2 ? '2' : '1', { to: no, n: 1 }, false);
  assert.equal(gb(w, A).bal, 1, '실패한 거래도 재시도로 다시 처리하지 않는다');
  clean(w);
});

test('갬빗 · 금액이 달라졌거나 빈 칸에 다시 보낸 뒤 옛 수령·회수는 거절하고 경합은 키 순서로 한 번만 처리한다', async () => {
  const w = await open(812);
  await rules(w);
  await act(w, C, 'send', '1', { to: A, n: 1 });
  await act(w, A, 'take', '2', { from: C, v: gb(w, A).incoming[C].v });
  await act(w, A, 'send', '3', { to: B, n: 1 });
  const old = gb(w, B).incoming[A].v;
  await act(w, A, 'send', '4', { to: B, n: 1 });
  await act(w, A, 'back', '5', { to: B, v: old }, false);
  await act(w, B, 'take', '6', { from: A, v: old }, false);
  const v = gb(w, B).incoming[A].v;
  await act(w, A, 'back', '7', { to: B, v });
  assert.equal(gb(w, A).bal, 2);
  await act(w, A, 'send', '8', { to: B, n: 2 });
  await act(w, B, 'take', '9', { from: A, v }, false);
  const latest = gb(w, B).incoming[A].v;
  const take = send(w, B, 'take', '10', { from: A, v: latest });
  const back = send(w, A, 'back', '11', { to: B, v: latest });
  await w.idle(600);
  assert.equal(phone(w, B).lastAck.ok, take < back);
  assert.equal(phone(w, A).lastAck.ok, back < take);
  assert.deepEqual([gb(w, A).bal, gb(w, B).bal], take < back ? [0, 3] : [2, 1]);
  assert.deepEqual(gb(w, B).incoming, {});
  clean(w);
});

test('갬빗 · 규칙 안내와 판 사이 창은 다르다. 일시정지 중, 마감 시각, 지난 창 입력은 거절한다', async () => {
  const w = await open(813);
  await rules(w);
  const first = gb(w, A).window;
  await act(w, A, 'send', '1', { to: B, n: 1 });
  cmd(w, 'rules.back');
  await w.idle(500);
  cmd(w, 'setup.rules');
  await w.idle(500);
  await act(w, A, 'back', '2', { to: B, v: gb(w, A).outgoing[B].v, window: first }, false);
  cmd(w, 'rules.start', { config: { countMs: 500, gapMs: 10000, qMs: 10000 } });
  await w.idle(1000);
  assert.equal(gb(w, B).window, null);
  assert.equal(gb(w, B).incoming[A].n, 1);
  cmd(w, 'game.force');
  await w.idle(500);
  const gap = gb(w, B).window;
  assert.ok(gap && gap !== first);
  cmd(w, 'game.pause');
  await w.idle(500);
  assert.equal(gb(w, B).window, null);
  await act(w, B, 'take', '3', { from: A, v: gb(w, B).incoming[A].v, window: gap }, false);
  cmd(w, 'game.resume');
  await w.idle(500);
  await act(w, B, 'take', '4', { from: A, v: gb(w, B).incoming[A].v, window: gap }, false);
  await act(w, B, 'take', '5', { from: A, v: gb(w, B).incoming[A].v });
  const deadline = w.s.game.st.gapUntil;
  await w.idle(deadline - w.sim.now - 20 - 1);
  send(w, B, 'send', '6', { to: C, n: 1 });
  await w.idle(1);
  send(w, B, 'send', '7', { to: D, n: 1 });
  await w.idle(600);
  assert.equal(gb(w, C).incoming[B].n, 1, '마감 1ms 전');
  assert.equal(gb(w, D).incoming[B], undefined, '마감과 같은 시각');
  assert.equal(gb(w, B).bal, 1);
  assert.equal(gb(w, B).window, null);
  clean(w);
});

test('갬빗 · 탈락자의 보유분·미수령 발송분은 소멸하고 수신자 탈락 시 생존자에게 환불한다. 수동 복귀는 0개', async () => {
  const w = await open(814);
  await rules(w);
  await act(w, A, 'send', '1', { to: B, n: 1 });
  await act(w, B, 'send', '2', { to: C, n: 1 });
  cmd(w, 'rules.back');
  await w.idle(500);
  cmd(w, 'setup.close');
  cmd(w, 'eve.out', { uid: B });
  await w.idle(500);
  assert.equal(gb(w, A).bal, 1);
  assert.deepEqual(gb(w, C).incoming, {});
  assert.equal(gb(w, B).status, 'out');
  cmd(w, 'eve.in', { uid: B });
  cmd(w, 'kick', { uid: D });
  phone(w, E).send('leave');
  await w.idle(600);
  assert.equal(gb(w, B).bal, 0);
  assert.equal(gb(w, B).status, 'alive');
  for (const uid of [D, E]) {
    assert.ok(w.rawPrivate(uid).departed);
    await assert.rejects(phone(w, uid).register(w.phone(uid).name), /다시 참가할 수 없어요/);
    await w.idle(500);
    assert.equal(w.s.gb.bal[uid], 0);
    assert.ok(!w.rawPrivate(uid).gb);
  }
  clean(w);
});

test('갬빗 · 단독 1위 2개, 공동 1위 각 1개, 그 외 상위 3분의 1 경계에 걸친 동률은 제외한다', () => {
  const row = (rank, ...ids) => ({ rank, ids });
  const ids = [A, B, C, D, E];
  assert.deepEqual(mainRewards(ids, [row(1, A), row(2, B), row(3, C)]), { [A]: 2, [B]: 1 });
  assert.deepEqual(mainRewards(ids, [row(1, A), row(2, B), row(2, C)]), { [A]: 2 });
  assert.deepEqual(mainRewards(ids, [row(1, A), row(1, B, C)]), { [A]: 1, [B]: 1, [C]: 1 });
  assert.deepEqual(mainRewards(ids, []), {});
});

async function main(w, winner = A) {
  await rules(w);
  cmd(w, 'rules.start', { config: { countMs: 200, need: 1, passCount: 1 } });
  await w.idle(1000);
  const st = w.s.game.st;
  phone(w, winner).sendGame({ t: 'answer', q: st.qi, n: st.q.answer });
  await w.idle(1000);
  assert.equal(w.s.phase, 'result');
  cmd(w, 'result.close');
  await w.idle(500);
}

async function eliminate(w, pair) {
  await rules(w, 'black-white', pair);
  assert.equal(w.s.setup.role, 'elim');
  assert.equal(gb(w, A).window, null);
  cmd(w, 'rules.start', { config: { chooseMs: 100, turnMs: 100, rounds: 1, extSets: 0 } });
  await w.idle(5000);
  assert.equal(w.s.phase, 'result');
  const [lost] = w.s.result.res.eliminated;
  assert.equal(gb(w, lost).bal, 0);
  assert.equal(gb(w, lost).status, 'out');
  cmd(w, 'result.close');
  await w.idle(500);
  return lost;
}

test('갬빗 · 탈락전까지 미지급, 정산은 라운드당 한 번, 발표는 공용 화면만. 복구 후 재발표해도 잔액이 그대로다', async () => {
  const w = await open(815);
  await main(w, B);
  assert.equal(gb(w, B).bal, 1);
  assert.deepEqual(w.s.gb.pend, { [B]: 2 });
  assert.equal(w.s.gb.pending, true);
  assert.equal(w.s.gb.canSettle, false);
  assert.equal(w.cmd('gb.settle', { round: 0 }).ok, false, '지난 라운드 번호는 거절');
  const lost = await eliminate(w, [D, E]);
  assert.equal(gb(w, B).bal, 1);
  assert.equal(w.s.gb.canSettle, true);
  assert.equal(w.s.gb.elims, 1);
  assert.equal(w.cmd('gb.settle', { round: 0 }).ok, false);
  cmd(w, 'gb.settle', { round: 1 });
  assert.equal(w.cmd('gb.settle', { round: 1 }).ok, false);
  await w.idle(500);
  assert.equal(gb(w, B).bal, 3);
  assert.equal(w.s.gb.canShow, true);
  assert.equal(w.s.gb.show, null);
  cmd(w, 'gb.show', { round: 1 });
  await w.idle(500);
  const show = w.s.gb.show;
  assert.deepEqual(show.order, [A, B, C, D, E].filter((id) => id !== lost));
  assert.deepEqual([show.before[B], show.after[B]], [1, 3]);
  assert.doesNotMatch(JSON.stringify(w.rawPublic()), /"(?:gb|pend|bal|sheet|before|after|show)":/);
  assert.doesNotMatch(JSON.stringify(w.rawPrivate(A)), /"(?:pend|sheet|before|after|show)":/);
  await w.bootHost({ freshConn: true });
  await w.idle();
  assert.deepEqual(w.s.gb.show, show);
  cmd(w, 'gb.hide');
  cmd(w, 'gb.show', { round: 1 });
  assert.equal(w.s.gb.show.after[B], 3);
  assert.equal(w.s.gb.log.filter((x) => x.k === 'settle').length, 1);
  cmd(w, 'gb.hide');
  cmd(w, 'eve.in', { uid: lost });
  await main(w);
  await eliminate(w, [C, D]);
  cmd(w, 'gb.settle', { round: 2 });
  cmd(w, 'gb.show', { round: 2 });
  await w.idle(500);
  assert.equal(w.s.gb.show.order[0], B, '첫 줄은 지난 라운드 최다 보유자');
  if (w.s.gb.show.order.includes(lost)) assert.equal(w.s.gb.show.before[lost], 0);
  assert.deepEqual([gb(w, A).bal, gb(w, B).bal], [3, 3]);
  clean(w);
});

test('갬빗 · 탈락시 예치금은 사라지고 부활전에서 받은 새 몫만 남는다. 발표는 생략 가능하다', async () => {
  const w = await open(816);
  await main(w);
  cmd(w, 'eve.out', { uid: A });
  assert.deepEqual(w.s.gb.pend, {});
  const lost = await eliminate(w, [B, C]);
  await rules(w, 'split-steal', [A, lost]);
  assert.equal(w.s.setup.role, 'revive');
  assert.equal(gb(w, A).window, null);
  cmd(w, 'rules.start', { config: { gapMs: 100, talkMs2: 100, pickMs: 100, openMs: 100 } });
  await w.idle(2000);
  assert.equal(w.s.phase, 'result');
  assert.equal(w.s.gb.elims, 1);
  assert.deepEqual([gb(w, A).bal, gb(w, lost).bal], [5, 5]);
  cmd(w, 'result.close');
  cmd(w, 'gb.settle', { round: 1 });
  await rules(w);
  assert.ok(gb(w, A).window);
  assert.equal(gb(w, A).bal, 5);
  assert.equal(w.s.gb.show, null);
  clean(w);
});

test('갬빗 · 구버전 기록을 복구할 때 소급 지급하지 않는다. 역할은 시작 후 바뀌지 않는다', async () => {
  const w = await open(817);
  delete w.s.gb;
  cmd(w, 'error.clear');
  await w.idle(500);
  await w.bootHost({ freshConn: true });
  await w.idle();
  assert.ok(w.s.eve);
  assert.equal(gb(w, A), null);
  cmd(w, 'eve.end');
  assert.ok((await w.readyCommand('eve.start')).ok);
  await rules(w, 'square-count', undefined, 'final');
  assert.equal(gb(w, A).window, null);
  cmd(w, 'rules.start', { config: { role: 'main' } });
  assert.equal(w.s.game.role, 'final');
  assert.equal(w.journal.findLast((entry) => entry.k === 'start').config.role, 'final');
  cmd(w, 'game.abort');
  assert.equal(w.s.gb.pending, false);
  cmd(w, 'eve.end');
  await w.idle(500);
  assert.equal(gb(w, A), null);
  clean(w);
});

test('갬빗 · 안내 종료 버튼보다 먼저 서버에 도착한 거래는 대기 중이거나 늦게 전달돼도 살린다', async () => {
  for (const type of ['rules.start', 'rules.read', 'rules.back']) {
    const w = await open(810);
    await rules(w);
    if (type === 'rules.read') {
      for (const id of [A, B, C]) phone(w, id).send('rulesOk', { on: true, g: w.s.rules.g });
      await w.idle(500);
      assert.equal(w.s.phase, 'rules');
      w.hostConn.latency = () => 150;  // 버튼을 누르는 순간에는 우편이 공용 화면에 닿지도 않았다.
    }
    const window = gb(w, A).window;
    send(w, A, 'send', 'early', { to: B, n: 1 });
    await w.idle(80);
    send(w, C, 'send', 'same', { to: B, n: 1 });
    await w.idle(20 + w.sim.now - w.hostConn.serverNow()); // 같은 서버 시각에 버튼을 누른다.
    cmd(w, type, { n: w.s.rules.n });
    send(w, D, 'send', 'late', { to: B, n: 1, window });
    await w.idle(2000);
    assert.equal(w.s.phase, type === 'rules.back' ? 'setup' : 'play', type);
    assert.equal(gb(w, A).bal, 0);
    assert.equal(gb(w, B).incoming[A].n, 1);
    assert.equal(gb(w, B).incoming[C].n, 1, '같은 시각이면 입력 먼저');
    assert.equal(gb(w, B).incoming[D], undefined, '종료 뒤 도착은 거절');
    assert.equal(w.s.gb.closing, null);
    clean(w);
  }
});

test('갬빗 · 전원 무입력으로 순위 없는 메인은 정산을 열지 않고 재경기할 수 있다', async () => {
  for (const id of ['lone-number', 'trust-pairs', 'two-thirds', 'square-count']) {
    const w = await open(810, 8);
    await rules(w, id);
    cmd(w, 'rules.start');
    await w.idle(4 * 3600e3);
    assert.equal(w.s.phase, 'result', id);
    assert.deepEqual(w.s.result.res.rankings, [], id);
    assert.equal(w.s.gb.pending, false, id);
    assert.equal(w.s.gb.canSettle, false);
    assert.equal(w.s.gb.round, 0);
    cmd(w, 'result.close');
    await rules(w, id);
    assert.ok(gb(w, A).window);
    clean(w);
  }
});

test('갬빗 · 낭독 종료 시 과반을 채울 준비와 그 뒤의 송금이 둘 다 처리 대기 중이면 둘 다 먼저 반영한다', async () => {
  const w = await open(810);
  await rules(w);
  for (const id of [A, B]) phone(w, id).send('rulesOk', { on: true, g: w.s.rules.g });
  await w.idle(500);
  phone(w, C).send('rulesOk', { on: true, g: w.s.rules.g });
  await w.idle(50);
  send(w, D, 'send', '낭독전', { to: B, n: 1 });
  await w.idle(50 + w.sim.now - w.hostConn.serverNow());
  assert.equal(Object.keys(w.s.rules.ok).length, 2);
  assert.equal(w.engine.pending.size, 2);
  cmd(w, 'rules.read', { n: w.s.rules.n });
  await w.idle(600);
  assert.equal(w.s.phase, 'play');
  assert.equal(gb(w, D).bal, 0);
  assert.equal(gb(w, B).incoming[D].n, 1);
  clean(w);
});

test('갬빗 · 준비한 사람이 부족하면 낭독 종료를 처리하는 도중에도 거래 창이 닫히지 않는다', async () => {
  const w = await open(819);
  await rules(w);
  const window = gb(w, A).window;
  assert.ok(window);
  cmd(w, 'rules.read', { n: w.s.rules.n });
  await w.idle(100);
  assert.equal(gb(w, A).window, window);
  await w.idle(500);
  assert.equal(w.s.phase, 'rules');
  assert.equal(w.s.rules.read, true);
  assert.equal(gb(w, A).window, window);
  await act(w, A, 'send', '확인', { to: B, n: 1, window });
  assert.equal(gb(w, B).incoming[A].n, 1);
  clean(w);
});

test('갬빗 · 수식의 탑 2인 연습은 탈락전을 대신하지 않는다', async () => {
  const w = await open(818);
  await main(w);
  await rules(w, 'formula-tower', [B, C]);
  cmd(w, 'rules.start', { config: { bidMs: 100, showMs: 100, maxProblems: 1 } });
  assert.equal(w.engine.buildPrivate(B).gb.status, 'prison');
  assert.equal(w.engine.buildPrivate(A).gb.status, 'alive');
  await w.idle(2000);
  assert.deepEqual(w.s.result.res.eliminated, []);
  cmd(w, 'result.close');
  assert.equal(w.s.gb.elims, 0);
  assert.equal(w.s.gb.canSettle, false);
  assert.equal(w.s.gb.pending, true, '탈락자 없는 연습판 뒤에도 아직 지급 전');
  await eliminate(w, [B, C]);
  cmd(w, 'gb.settle', { round: 1 });
  await w.idle(500);
  assert.equal(gb(w, A).bal, 3);
  clean(w);
});

// Claude 검수 12-18 H1: 다음 메인 매치를 여는 것을 막지 않는다. 탈락 매치를 공용 화면의 "탈락" 버튼으로만 처리한 날에도
// 다음 메인 매치의 규칙 안내를 열 때 지난 보상이 지금 생존자에게 지급된다. 그사이 탈락한 사람의 몫은 사라진다.
test('갬빗 · 손으로만 탈락시킨 라운드도 다음 메인 매치를 열면 지난 보상이 저절로 지급된다', async () => {
  const w = await open(819);
  await main(w, B);
  assert.deepEqual(w.s.gb.pend, { [B]: 2 });
  cmd(w, 'eve.out', { uid: D });                                  // 탈락 매치는 앱 밖에서 하고 결과만 손으로 넣음
  assert.equal(w.s.gb.canSettle, false);
  await rules(w);                                                 // 막히지 않고 열린다
  assert.equal(w.s.phase, 'rules');
  assert.equal(w.s.gb.pending, false);
  assert.equal(gb(w, B).bal, 3);
  assert.equal(gb(w, D).bal, 0);
  assert.equal(w.s.gb.log.filter((x) => x.k === 'settle').length, 1);
  cmd(w, 'rules.back');                                           // 협상 창이 열려 있으면 줄을 서서 처리된다
  await w.idle(500);
  assert.equal(w.s.phase, 'setup');
  cmd(w, 'setup.close');
  await w.idle(500);
  cmd(w, 'gb.show', { round: 1 });                                // 지급 뒤에 눌러도 발표는 된다
  assert.deepEqual([w.s.gb.show.before[B], w.s.gb.show.after[B]], [1, 3]);
  assert.equal(w.s.gb.log.filter((x) => x.k === 'settle').length, 1, '두 번 지급하지 않는다');
  clean(w);
});

test('갬빗 · 지급 전에 "갬빗 변동 발표"를 누르면 지급과 발표를 한 번에 한다', async () => {
  const w = await open(820);
  await main(w, B);
  await eliminate(w, [D, E]);
  cmd(w, 'gb.show', { round: 1 });
  await w.idle(500);
  assert.equal(w.s.gb.pending, false);
  assert.equal(w.s.gb.show.after[B], 3);
  assert.equal(gb(w, B).bal, 3);
  clean(w);
});

test('갬빗 · 6명 중 2위 탈락·복귀 후 다시 발표하면 이전 순서를 유지하고 정산은 한 번이다', async () => {
  const w = await open(821, 6);
  await rules(w);
  cmd(w, 'rules.start', { config: { countMs: 200, gapMs: 700, need: 1, passCount: 2 } });
  await w.idle(1500);
  for (const uid of [A, B]) {
    const st = w.s.game.st;
    phone(w, uid).sendGame({ t: 'answer', q: st.qi, n: st.q.answer });
    await w.idle(1600);
  }
  cmd(w, 'result.close');
  const show = () => { cmd(w, 'gb.show', { round: 1 }); return w.s.gb.show; };
  const first = show();
  assert.equal(first.after[B], 2);
  cmd(w, 'gb.hide');
  cmd(w, 'eve.out', { uid: B });
  await w.idle(700);
  await w.bootHost({ freshConn: true });
  await w.idle(1500);
  const next = show();
  assert.deepEqual(next.order, first.order.filter(uid => uid !== B));
  assert.equal(next.after[B], undefined);
  assert.equal(next.before[B], undefined);
  cmd(w, 'gb.hide');
  cmd(w, 'eve.in', { uid: B });
  const restored = show();
  assert.deepEqual(restored.order, first.order);
  assert.deepEqual(restored.before, first.before);
  assert.equal(restored.after[B], 0);
  assert.equal(restored.after[A], 3);
  assert.equal(w.s.gb.log.filter(row => row.k === 'settle').length, 1);
  assert.ok(!w.rawPublic().gb);
});

test('갬빗 · 미준비자는 받지 못하고 미복귀자를 포함해 시작할 때 이전 송금 창도 닫힌다', async () => {
  const w = new World({ seed: 822 });
  await w.openRoom();
  for (const uid of [A, B, C]) await w.addPhone(uid);
  for (const uid of [A, B]) phone(w, uid).send('ready', { on: true });
  await w.idle(1600);
  cmd(w, 'eve.start');
  await w.idle(1600);
  assert.deepEqual(w.s.gb.bal, { [A]: 1, [B]: 1 });
  await rules(w);
  await act(w, A, 'send', 'outside', { to: C, n: 1 }, false);
  const window = gb(w, A).window;
  w.phone(B).conn.setOffline(true);
  await w.idle(125000);
  assert.equal(w.s.phase, 'rules');
  assert.equal(w.pub.wait, null);
  assert.ok(w.s.gb.window);
  phone(w, A).send('rulesOk', { on: true, g: w.s.rules.g });
  await w.idle(800);
  cmd(w, 'rules.read', { n: w.s.rules.n });
  await w.idle(1500);
  assert.equal(w.pub.wait.count, 1);
  await w.idle(60000);
  assert.equal(w.s.phase, 'play');
  assert.deepEqual(w.s.game.players, [A, B]);
  assert.equal(w.s.gb.window, null);
  await act(w, A, 'send', 'stale', { to: B, n: 1, window }, false);
  assert.equal(w.s.gb.bal[A], 1);
});

test('갬빗 · 준결승을 열었다 뒤로 가도 지급은 한 번, 칩 전환은 시작할 때 한 번이다', async () => {
  const w = await open(823);
  await main(w, B);
  await rules(w, 'hit-stay', null, 'semi');
  assert.equal(w.s.gb.bal[B], 3);
  assert.equal(w.s.gb.window, null);
  cmd(w, 'rules.back');
  cmd(w, 'setup.rules');
  cmd(w, 'rules.start');
  assert.equal(w.s.game.st.start[B], 33);
  assert.equal(w.s.gb.bal[B], 0);
  cmd(w, 'game.abort');
  assert.equal(w.s.gb.bal[B], 3);
  assert.deepEqual(w.s.gb.log.map(row => row.k), ['settle', 'convert', 'cancel-convert']);
});
