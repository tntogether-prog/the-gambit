// C-1214-181500 · 엔진이 허용한 잔액(ctx.gb)만 입력하고 게임이 실제로 돌려준 gbCost·비공개 결과를 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { clone } from '../core/util.js';
import { World } from './helpers/world.js';
import { replay } from './helpers/replay.js';
import * as square from '../games/square-count.logic.js';
import * as squareView from '../games/square-count.view.js';
import * as trust from '../games/trust-pairs.logic.js';
import * as trustView from '../games/trust-pairs.view.js';

const players = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '참가자' + i }));
const phone = (me, gb, local = {}) => ({ me, gb, local, now: 2, busy: false });

function board(config = {}) {
  const st = square.createState({ players: players(4), config: { gbEnabled: true, ...config }, seed: 34, now: 0 });
  square.applyAction(st, '@host', { t: 'force' }, { now: 1 });
  return st;
}
const answer = (st, n, backup, gb, pid = 'p0', now = 2) => square.applyAction(st, pid, { t: 'answer', q: st.qi, n, backup }, { now, gb });

test('갬빗 · 네모 첫 답 정답 또는 앞사람 정답이면 예비 답을 쓰지 않는다', () => {
  const st = board();
  const n = st.q.answer;
  assert.deepEqual(answer(st, n, n + 1, 2), { ok: true, note: '정답입니다' });
  assert.equal(st.score.u1, 1);
  assert.equal(st.backupUsed, undefined);
  assert.deepEqual(square.playerView(st, 'p0').lastTry, { qi: 0, n, ok: true });
  const closed = clone(st);
  assert.equal(answer(st, n + 1, n, 2, 'p1').ok, false);
  assert.deepEqual(st, closed);
  square.applyAction(st, '@host', { t: 'force' }, { now: 3 });
  const r = answer(st, st.q.answer + 1, st.q.answer, 2, 'p0', 4);
  assert.equal(r.gbCost, 2);
  assert.equal(st.score.u1, 2);
  assert.deepEqual(st.passed, ['u1']);
});

test('갬빗 · 네모 첫 오답 뒤 예비 정답은 한 입력에서 득점, 시간·공개·타인 화면은 일반 정답과 동일', () => {
  const st = board();
  const twin = clone(st);
  const n = st.q.answer;
  const r = answer(st, n + 1, n, 2);
  assert.deepEqual([r.ok, r.gbCost, st.tsum.u1, st.score.u1], [true, 2, 1, 1]);
  assert.deepEqual(square.playerView(clone(st), 'p0').lastTry, { qi: 0, n: n + 1, backup: n, ok: true });
  assert.match(squareView.phoneHtml(square.publicView(st), square.playerView(st, 'p0'), phone('p0')), /예비 답 .*정답.*갬빗 2개/);
  answer(twin, n);
  assert.deepEqual(square.publicView(st), square.publicView(twin));
  assert.deepEqual(square.playerView(st, 'p1'), square.playerView(twin, 'p1'));
  square.applyAction(st, '@host', { t: 'force' }, { now: 3 });
  assert.equal(answer(st, st.q.answer + 1, st.q.answer, 9, 'p0', 4).ok, false, '다음 문제에서도 다시 살 수 없다');
  assert.equal(answer(st, st.q.answer, undefined, undefined, 'p0', 4).ok, true, '일반 제출은 가능');
});

test('갬빗 · 네모 예비 답도 틀리면 두 개 사용, 재입력 차단, 모두 오답·옛 잠금 설정도 정상 처리', () => {
  const st = board();
  const n = st.q.answer;
  const r = answer(st, n + 1, n + 2, 5);
  assert.deepEqual([r.ok, r.bad, r.gbCost], [true, true, 2]);
  assert.equal(st.used.u1, 1);
  assert.equal(square.playerView(st, 'p0').out, true);
  assert.equal(answer(st, n, n + 2, 5).ok, false);
  assert.equal(answer(st, n, undefined).ok, false);
  assert.doesNotMatch(JSON.stringify(square.publicView(st)), /backup|gbCost|tries/);
  for (const pid of ['p1', 'p2']) assert.equal(answer(st, n + 1, undefined, undefined, pid).bad, true);
  assert.equal(answer(st, n + 1, 9999, 2, 'p3').gbCost, 2);
  assert.equal(st.last.why, 'allwrong');
  assert.equal(st.phase, 'gap');
  const old = board({ attempts: 0 });
  const bad = old.q.answer + 1;
  assert.equal(answer(old, bad, bad + 1, 2).gbCost, 2);
  assert.equal(old.lock.u1, 2 + old.cfg.lockMs);
});

test('갬빗 · 네모 잔액·입력·기한·팀전 검사에서 거절해도 첫 답의 정오는 새지 않는다', () => {
  const st = board();
  const n = st.q.answer;
  const before = clone(st);
  for (const gb of [undefined, null, true, -1, 1, 1.5, '2']) {
    const a = answer(st, n, n + 2, gb);
    const b = answer(st, n + 1, n + 2, gb);
    assert.equal(a.ok, false);
    assert.deepEqual(a, b);
  }
  for (const backup of [n, -1, 2.5, 10000, '3', null, false]) assert.equal(answer(st, n, backup, 2).ok, false);
  assert.equal(answer(st, n, n + 1, 2, 'p0', st.q.deadline).ok, false);
  assert.deepEqual(st, before);
  const teams = board({ units: [['p0'], ['p1', 'p2'], ['p3']] });
  for (const id of ['p0', 'p1']) {
    assert.equal(answer(teams, teams.q.answer, 9999, 2, id).ok, false);
    assert.doesNotMatch(squareView.phoneHtml(square.publicView(teams), square.playerView(teams, id), phone(id, 2)), /예비 답/);
  }
});

test('갬빗 · 네모 폰 숫자 두 칸과 선택 취소, 제출 전 중복 방지', () => {
  const st = board();
  let local = {};
  const push = (k, props) => { local = squareView.reduceLocal(local, { k, ...props }); };
  const form = (gb) => squareView.phoneHtml(square.publicView(st), square.playerView(st, 'p0'), phone('p0', gb, local));
  assert.doesNotMatch(form(undefined), /예비 답/);
  assert.doesNotMatch(form(1), /예비 답/);
  push('d', { d: '1' });
  push('edit', { second: true });
  push('d', { d: '1' });
  assert.match(form(2), /서로 다른 숫자/);
  assert.match(form(2), /primary" disabled/);
  push('bs');
  push('d', { d: '0' });
  push('quit?');
  push('quit-no');
  assert.equal(local.n, '1');
  assert.equal(local.backup, '0');
  assert.match(form(2), /backup&quot;:0/);
  push('clr');
  assert.doesNotMatch(form(2), /backup&quot;/);
  assert.equal(local.n, '1');
});

// 판마다 모두 똑같은 선택을 내서 4판의 짝이 누구든 지난 세 기록이 같다.
function pairs(sequence = 'CCD', n = 8) {
  const st = trust.createState({ players: players(n), config: { gbEnabled: true }, seed: 35, now: 0 });
  const force = () => trust.applyAction(st, '@host', { t: 'force' }, { now: 1 });
  force();
  for (const c of sequence) {
    for (const i of st.pairs.flat()) {
      if (c !== '.') assert.ok(trust.applyAction(st, st.pids[i], { t: 'pick', r: st.round, c }, { now: 1 }).ok);
    }
    if (st.phase === 'pick') force();
    force();
  }
  return st;
}
const buy = (st, id, gb, r = st.round, now = 2) => trust.applyAction(st, id, { t: 'gb', r }, { now, gb });
const trustPhone = (st, id, gb, local = {}) => trustView.phoneHtml(trust.publicView(st), trust.playerView(st, id), phone(id, gb, local));

test('갬빗 · 협력 기록은 직전 선택 한 번 유지, 산 사람만 두 번 이상 여부 확인, 힌트·초안·재접속 복구', () => {
  for (const [history, expected] of [['CCD', true], ['DCDD', false], ['CDC.D', false], ['C.DC', true]]) {
    const st = pairs(history);
    const [i, j] = st.pairs[0], id = st.pids[i], other = st.pids[j];
    const before = clone(trust.publicView(st));
    const their = clone(trust.playerView(st, other));
    const mine = trust.playerView(st, id);
    assert.equal(mine.pair.prev.c, history.at(-1));
    assert.equal(mine.gbHint, undefined);
    assert.doesNotMatch(trustPhone(st, id, undefined), /갬빗 1개/);
    assert.match(trustPhone(st, id, 1), /갬빗 1개/);
    assert.equal(buy(st, id, 1).gbCost, 1);
    assert.deepEqual(trust.publicView(st), before);
    assert.deepEqual(trust.playerView(st, other), their);
    assert.deepEqual(trust.playerView(clone(st), id).gbHint, { round: st.round, coop: expected });
    const html = trustPhone(clone(st), id, undefined, { c: 'C' });
    assert.match(html, expected ? /두 번 이상/ : /두 번 미만/);
    assert.match(html, /협력으로 확정/);
    assert.equal(buy(st, id, 2).ok, false);
    assert.ok(trust.applyAction(st, id, { t: 'pick', r: st.round, c: 'D' }, { now: 3 }).ok);
    assert.deepEqual(trust.playerView(st, id).gbHint, { round: st.round, coop: expected });
    assert.doesNotMatch(JSON.stringify(trust.publicView(st)), /gbHint|gbCost|gbOffer/);
  }
});

test('갬빗 · 협력 기록 세 번 미만, 쉼·취소·미제출·미참가·확정 후·마감·잔액 부족이면 불가', () => {
  const sparse = pairs('C.D');
  const buyer = sparse.pids[sparse.pairs[0][0]];
  assert.equal(buy(sparse, buyer, 1).ok, false);
  assert.doesNotMatch(trustPhone(sparse, buyer, 1), /갬빗 1개/);
  const odd = pairs('CCD', 9);
  assert.equal(buy(odd, odd.pids[odd.rest[0]], 1).ok, false);
  const st = pairs();
  const [i, j] = st.pairs[0], id = st.pids[i];
  const before = clone(st);
  for (const gb of [undefined, null, 0, '1', -1, 0.5]) assert.equal(buy(st, id, gb).ok, false);
  assert.equal(buy(st, '관전자', 2).ok, false);
  assert.equal(buy(st, id, 1, st.round - 1).ok, false);
  assert.equal(buy(st, id, 1, st.round, st.until).ok, false);
  assert.deepEqual(st, before);
  const canceled = clone(st);
  trust.applyAction(canceled, '@host', { t: 'quit', pid: st.pids[j] }, { now: 2 });
  assert.equal(buy(canceled, id, 1).ok, false);
  assert.equal(buy(canceled, st.pids[j], 1).ok, false);
  trust.applyAction(st, id, { t: 'pick', r: st.round, c: 'C' }, { now: 2 });
  assert.equal(buy(st, id, 1).ok, false);
  assert.equal(buy(st, st.pids[j], 1).gbCost, 1, '짝의 현재 선택을 참조하지 않는다');
  trust.applyAction(st, '@host', { t: 'force' }, { now: 3 });
  trust.applyAction(st, '@host', { t: 'force' }, { now: 4 });
  assert.equal(buy(st, st.pids[j], 1, st.round, 5).ok, false);
  assert.doesNotMatch(trustPhone(st, st.pids[j], 3), /두 번 이상|두 번 미만/);
});

test('갬빗 · 규칙 설명과 자세한 설명 모두 활성인 경우에만 기재', () => {
  for (const { meta } of [square, trust]) {
    // 협력과 배신은 맨 앞에 실제 인원에 맞는 판 수·시간 한 줄이 붙는다. 기본 안내에는 갬빗이 없다.
    const intro = meta === trust.meta ? ['총 7판입니다. 한 판에 최대 2분 동안 짝을 찾고 대화한 뒤 선택하세요. 모두 확정하면 바로 공개합니다.'] : [];
    assert.deepEqual(meta.rulesFor(8, {}), [...intro, ...meta.rules]);
    assert.deepEqual(meta.detailFor(8, {}), intro.length ? [...intro, ...meta.detail] : meta.detail);
    assert.doesNotMatch(meta.rulesFor(8, {}).concat(meta.detailFor(8, {})).join(' '), /갬빗/);
    assert.match(meta.rulesFor(8, { gbEnabled: true }).join(' '), /갬빗/);
    assert.match(meta.detailFor(8, { gbEnabled: true }).join(' '), /갬빗/);
    assert.ok(meta.rulesFor(8, { gbEnabled: true }).every((line) => line.length <= 80));
  }
  const cfg = { gbEnabled: true, units: [['p0', 'p1'], ['p2', 'p3']] };
  assert.deepEqual(square.meta.rulesFor(4, cfg), square.meta.rules);
  assert.deepEqual(square.meta.detailFor(4, cfg), square.meta.detail);
});

test('갬빗 · 협력 힌트 구매를 엔진에 중복 전송해도 한 번만 결제하고 폰·공용 화면 재접속 뒤 복구한다', async () => {
  const w = new World({ seed: 419, latency: [20, 20], hostLatency: [10, 10], skewMs: 0 });
  await w.openRoom();
  for (let i = 0; i < 8; i++) await w.addPhone('손님' + i);
  await w.idle();
  assert.ok((await w.readyCommand('eve.start')).ok);
  assert.ok(w.cmd('setup.open').ok);
  assert.ok(w.cmd('setup.game', { id: 'trust-pairs' }).ok);
  assert.ok(w.cmd('setup.rules').ok);
  await w.idle(700);
  assert.ok(w.cmd('rules.start', { config: { countMs: 200, showMs: 1000 } }).ok);
  await w.idle(1200);
  for (let r = 1; r <= 3; r++) {
    for (const p of w.phones) p.session.sendGame({ t: 'pick', r, c: r === 1 ? 'C' : 'D' });
    await w.idle(2200);
  }
  assert.equal(w.s.game.st.round, 4);
  const buyer = w.phones[0], id = buyer.uid;
  assert.equal(w.rawPrivate(id).view.gbOffer, 4);
  buyer.session.sendGame({ t: 'gb', r: 4 });
  buyer.session.sendGame({ t: 'gb', r: 4 });
  await w.idle(1000);
  assert.deepEqual(replay(w.journal), w.s.game.st);
  await w.bootHost({ freshConn: true });
  await w.bootPhone(buyer);
  await w.idle(2200);
  assert.deepEqual(buyer.session.priv.view.gbHint, { round: 4, coop: false });
  assert.equal(buyer.session.priv.gbAvailable, null);
  assert.equal(w.s.gb.bal[id], 0);
  assert.equal(w.s.gb.log.filter((row) => row.k === 'use').length, 1);
  for (const p of w.phones.slice(1)) assert.equal(w.rawPrivate(p.uid).view.gbHint, undefined);
  assert.doesNotMatch(JSON.stringify(w.rawPublic()), /gbHint|gbOffer/);
  assert.deepEqual(w.mismatches(), []);
});
