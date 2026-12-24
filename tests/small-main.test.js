// 5~7명 메인 매치로 시작한 경우와 기존 탈락 매치의 끝맺음을 분리한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import * as auction from '../games/time-auction.logic.js';
import * as auctionView from '../games/time-auction.view.js';
import * as heavy from '../games/heavy13.logic.js';
import * as heavyView from '../games/heavy13.view.js';
import { World } from './helpers/world.js';

const main = { role: 'main' };
const withHint = { ...main, gbEnabled: true };
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'P' + i, name: '사람' + i }));
const open = (logic, n, config = main) => logic.createState({ players: people(n), seed: 11, now: 1000, config });
const clone = (x) => JSON.parse(JSON.stringify(x));
const x = { now: 1000, me: 'P0', name: (id) => id, local: {}, gb: 2 };

function tick(logic, st) {
  const [t] = logic.timers(st);
  logic.onTimer(st, t.id, { now: t.at });
}

function bid(st, bids = {}) {
  assert.equal(st.phase, 'gap');
  tick(auction, st);
  const r = st.round;
  const go = st.startAt;
  for (const id of Object.keys(bids)) {
    assert.ok(auction.applyAction(st, id, { t: 'down', r }, { now: go - 100 }).ok);
  }
  tick(auction, st);
  for (const [id, ms] of Object.entries(bids).sort((a, b) => a[1] - b[1])) {
    assert.ok(auction.applyAction(st, id, { t: 'up', r }, { now: go + ms }).ok);
  }
}

test('소인원 메인 · 역할을 지정한 경기의 인원만 제한하고 기존 인원은 유지한다', () => {
  for (const n of [2, 3, 4, 7]) assert.throws(() => open(auction, n), /5~6명/);
  for (const n of [4, 5, 6, 8]) assert.throws(() => open(heavy, n), /7명/);
  assert.equal(open(auction, 2, {}).phase, 'gap');
  assert.equal(open(heavy, 4, {}).phase, 'submit');
  assert.equal(auction.meta.kind, 'prison');
  assert.equal(heavy.meta.kind, 'prison');
});

test('시간 경매 · 5명과 6명 메인은 19회 직후 종료, 남은 시간까지 같으면 공동 순위', () => {
  for (const n of [5, 6]) {
    let st = open(auction, n, { ...main, rounds: 1 });
    assert.equal(st.cfg.rounds, 19);
    assert.equal(st.bal.P0, 6000);
    assert.equal(auction.gbBreak(st), false);
    bid(st, { P0: 2000, P1: 1000, P2: 1400 });
    assert.ok(auction.gbBreak(st));
    bid(st, { P1: 3000, P2: 1900 });
    st = clone(st);
    for (let r = 3; r <= 19; r++) bid(st);
    const res = auction.getResult(st);
    assert.deepEqual([st.phase, st.round, st.playoff, st.lot, st.out], ['over', 19, null, false, null]);
    assert.deepEqual(res.rankings.map((p) => p.rank), [1, 2, ...Array(n - 3).fill(3), n]);
    assert.deepEqual(res.rankings.slice(0, 2).map((p) => p.ids[0]), ['P0', 'P1']);
    assert.deepEqual([res.rewards, res.eliminated, auction.timers(st)], [[], [], []]);
    assert.doesNotMatch(res.note + auctionView.publicHtml(auction.publicView(st), x), /탈락|단판|꼴찌|피스/);
    const tied = open(auction, n);
    for (let r = 1; r <= 19; r++) bid(tied);
    assert.ok(auction.getResult(tied).rankings.every((row) => row.rank === 1));
    assert.ok(auction.isOver(tied));
  }
});

test('시간 경매 · 기존 6명 탈락 매치의 단판·추첨·보상 유지', () => {
  const st = open(auction, 6, { role: 'elim', gbEnabled: true });
  bid(st, { P0: 2500 });
  for (let r = 2; r <= 19; r++) bid(st);
  assert.equal(st.playoff.ids.length, 5);
  bid(st);
  assert.ok(st.lot);
  const res = auction.getResult(st);
  assert.deepEqual(res.eliminated, [st.out]);
  assert.deepEqual(res.rewards[0].ids, ['P0']);
});

// 공용판, 먼저 손을 뗀 사람, 계속 누르는 사람 모두 같은 시각을 본다.
function auctionScreens(st, now, view = auction.publicView(st)) {
  const phone = (me) => auctionView.phoneHtml(view, auction.playerView(st, me), { ...x, now, me });
  return [auctionView.publicHtml(view, { ...x, now }), phone('P0'), phone('P1')];
}

test('시간 경매 · 신호부터 공용·폰 공통 시계, 손을 떼도 계속 흐르고 정지 시간은 제외한다', () => {
  for (const [n, cfg] of [[5, main], [3, { role: 'revival' }], [2, {}]]) {
    const st = open(auction, n, cfg);
    const begin = st.until;
    tick(auction, st);
    const go = st.startAt;
    assert.equal(go, begin + 5000);
    assert.equal(auction.publicView(st).startAt, null);
    for (const html of auctionScreens(st, begin)) {
      assert.match(html, /data-until/);
      assert.doesNotMatch(html, /data-since/);
    }
    for (const id of ['P0', 'P1']) assert.ok(auction.applyAction(st, id, { t: 'down', r: 1 }, { now: go - 1 }).ok);
    tick(auction, st);
    const before = clone(auction.publicView(st));
    assert.deepEqual([before.startAt, before.deadline, before.until], [go, null, null]);
    for (const html of auctionScreens(st, go)) assert.ok(html.includes('data-since="' + go + '">0.0<'));
    assert.ok(auction.applyAction(st, 'P0', { t: 'up', r: 1 }, { now: go + 1850 }).ok);
    assert.deepEqual(auction.publicView(st), before);
    auction.shiftTime(st, 20000);
    const since = go + 20000;
    const screens = auctionScreens(st, since + 2399);
    assert.match(screens[2], /누르는 중/);
    for (const html of screens) {
      assert.ok(html.includes('data-since="' + since + '">2.3<'));
      assert.doesNotMatch(html, /data-until|1\.8초/);
    }
    assert.ok(auction.applyAction(st, 'P1', { t: 'up', r: 1 }, { now: since + 3250 }).ok);
    const view = auction.publicView(st);
    assert.equal(view.startAt, null);
    assert.equal(view.final, null);
    assert.deepEqual(view.hist, [{ round: 1, kind: 'win', winner: 'P1', top: 32 }]);
    for (const out of [...auctionScreens(st, since + 3250), auctionView.announce(view).text]) {
      assert.match(out, /사람1/);
      assert.match(out, /3\.2초/);
      assert.doesNotMatch(out, /data-since|1\.8초/);
    }
    tick(auction, st);
    assert.ok(auction.applyAction(st, 'P0', { t: 'down', r: 2 }, { now: st.startAt - 1 }).ok);
    tick(auction, st);
    for (const html of auctionScreens(st, st.startAt)) assert.ok(html.includes('data-since="' + st.startAt + '">0.0<'));
  }
});

test('시간 경매 · 유찰과 불참은 시간 없이 발표한다. 0.0초도 낙찰 시간으로 표시한다', () => {
  const st = open(auction, 2, { rounds: 3 });
  bid(st, { P0: 8430, P1: 8499 });
  const tie = auction.publicView(st);
  assert.deepEqual(tie.hist, [{ round: 1, kind: 'tie', winner: null }]);
  assert.equal(tie.final, null);
  // 예전 형식의 기록으로 다시 열어도 유찰된 입찰 시간은 화면과 대사에 노출되지 않는다.
  for (const v of [tie, { ...tie, hist: [{ ...tie.hist[0], top: 84 }] }]) {
    for (const out of [...auctionScreens(st, st.until - 1, v), auctionView.announce(v).text]) {
      assert.match(out, /유찰/);
      assert.doesNotMatch(out, /8\.4|NaN|undefined|data-since/);
    }
  }
  bid(st);
  const none = auction.publicView(st);
  assert.deepEqual(none.hist[1], { round: 2, kind: 'none', winner: null });
  for (const out of [...auctionScreens(st, st.until - 1), auctionView.announce(none).text]) {
    assert.doesNotMatch(out, /8\.4|0\.0초|NaN|undefined|data-since/);
  }
  bid(st, { P0: 99 });
  const end = auction.publicView(st);
  assert.equal(end.startAt, null);
  assert.deepEqual(end.hist[2], { round: 3, kind: 'win', winner: 'P0', top: 0 });
  assert.deepEqual(end.final.log[0].bids, { P0: 84, P1: 84 });
  assert.equal(auctionView.announce(end), null);
  assert.match(auctionView.announceResult(end).text, /사람0.*0\.0초/);
  for (const html of auctionScreens(st, 50000)) assert.doesNotMatch(html, /data-since/);
  const g = open(auction, 2, {});
  bid(g, { P0: 99 });
  for (const out of [...auctionScreens(g, g.until - 1), auctionView.announce(auction.publicView(g)).text]) assert.match(out, /0\.0초/);
});

test('시간 경매 · 마지막 발표는 바로 종료하면 결산 때, 꼴찌 단판이 있으면 단판 예고 직전에만 한다', () => {
  for (const n of [2, 3]) {
    const st = open(auction, n, { rounds: 1 });
    bid(st, { P0: 4350 });
    const v = auction.publicView(st);
    const messages = [auctionView.announce(v), auctionView.announceResult(v)];
    assert.equal(v.phase, n === 2 ? 'over' : 'gap');
    assert.equal(messages[n === 2 ? 0 : 1], null);
    assert.match(messages[n === 2 ? 1 : 0].text, /사람0.*4\.3초/);
    if (n === 3) {
      assert.ok(v.playoff);
      for (const html of auctionScreens(st, st.until - 1)) assert.match(html, /사람0.*4\.3초/);
      bid(st, { P1: 1300, P2: 2700 });
      const end = auction.publicView(st);
      assert.equal(end.phase, 'over');
      assert.equal(auctionView.announce(end), null);
      assert.equal(auctionView.announceResult(end), null);
    }
  }
});

test('시간 경매 · 10회 직후만 2개로 본인 힌트, 절반 포함, 중복·기한·잔액·권한 검사와 복원', () => {
  const st = open(auction, 5, { ...withHint, budgetMs: 200000 });
  const ask = (s, id = 'P0', gb = 2, r = 10, now = s.until - 1) =>
    auction.applyAction(s, id, { t: 'gb', r, pid: 'P1' }, { now, gb });
  for (let i = 0; i < 9; i++) bid(st);
  assert.equal(ask(st).ok, false);
  bid(st, { P0: 100000, P1: 100100 });
  const v = clone(auction.publicView(st));
  const before = clone(st);
  assert.equal(ask(st, 'P0', 1).ok, false);
  assert.equal(ask(st, 'P0', 2, 11).ok, false);
  assert.equal(ask(st, 'P0', 2, 10, st.until).ok, false);
  for (const id of ['관전', '@host']) assert.equal(ask(st, id).ok, false);
  assert.deepEqual(st, before);
  const phone = (gb) => auctionView.phoneHtml(v, auction.playerView(st, 'P0'), { ...x, gb });
  assert.match(phone(2), /갬빗 2개/);
  assert.doesNotMatch(phone(1), /갬빗 2개/);
  assert.equal(ask(st).gbCost, 2);
  assert.equal(auction.playerView(st, 'P0').gbHint, true);
  assert.equal(auction.playerView(st, 'P1').gbHint, undefined);
  assert.equal(ask(st, 'P1').gbCost, 2);
  assert.equal(auction.playerView(st, 'P1').gbHint, false);
  assert.equal(ask(st, 'P1').ok, false);
  assert.equal(ask(clone(st)).ok, false);
  assert.deepEqual(auction.publicView(st), v);
  assert.match(phone(0), /절반 이상/);
  assert.doesNotMatch(phone(2), /갬빗 2개/);
  bid(st, { P0: 2000 });
  assert.equal(auction.playerView(clone(st), 'P0').gbHint, true);
  assert.equal(ask(st, 'P2').ok, false);
  for (const config of [main, { role: 'elim', gbEnabled: true }]) {
    const off = open(auction, 5, config);
    for (let r = 1; r <= 10; r++) bid(off);
    assert.equal(ask(off).ok, false);
    assert.equal(auction.publicView(off).hintOpen, false);
  }
});

test('무거운 13 · 7명 메인과 기존판의 진행과 순위는 동일하고 메인은 추첨·보상·탈락 없음', () => {
  const st = open(heavy, 7), regular = open(heavy, 7, {});
  for (const s of [st, regular]) {
    for (let i = 0; i < 150 && !heavy.isOver(s); i++) {
      assert.equal(heavy.gbBreak(s), false);
      tick(heavy, s);
    }
    assert.equal(s.round, 14);
    assert.ok(heavy.isOver(s));
  }
  assert.deepEqual(heavy.standings(st), heavy.standings(regular));
  const result = heavy.getResult(clone(st));
  assert.deepEqual([result.eliminated, result.rewards, st.lots], [[], [], null]);
  assert.equal(heavy.getResult(regular).eliminated.length, 2);
  assert.equal(heavy.getResult(regular).rewards.length, 1);
  for (const id of st.seats) { st.pen[id] = 0; st.penAt[id] = 0; }
  st.pen.P1 = st.pen.P2 = 3;
  st.penAt.P1 = 10;
  st.penAt.P2 = 3;
  const table = heavy.getResult(st).rankings;
  assert.deepEqual(table.map((p) => p.rank), [1, 1, 1, 1, 1, 6, 7]);
  assert.deepEqual(table.at(-1).ids, ['P1']);
});

test('소인원 메인 · 규칙과 예시, 폰 및 공용 안내가 역할에 맞고 원래 문구는 유지', () => {
  for (const [logic, view, n] of [[auction, auctionView, 6], [heavy, heavyView, 7]]) {
    const st = open(logic, n, withHint), v = logic.publicView(st);
    const html = view.publicHtml(v, x) + view.phoneHtml(v, logic.playerView(st, x.me), x);
    const rules = [...logic.meta.rulesFor(n, withHint), ...logic.meta.detailFor(n, withHint)].join(' ');
    assert.match(html, /메인/);
    assert.doesNotMatch(rules + view.rulesHtml(n, withHint) + html, /탈락|꼴찌|단판|피스/);
    assert.match(logic.meta.rulesFor(n, {}).join(' '), /탈락|꼴찌/);
    assert.match(rules, /공동 순위/);
  }
  assert.match(auction.meta.rulesFor(5, withHint).join(' '), /갬빗 2개/);
  assert.doesNotMatch(auction.meta.rulesFor(5, main).join(' '), /갬빗/);
  assert.match(auctionView.rulesHtml(5, main), /공동 1위/);
});

test('시간 경매 · 실제 엔진에서 거래로 받은 갬빗으로 힌트를 한 번만 사고 재접속해도 복원', async () => {
  const w = new World({ seed: 309, latency: [20, 20], hostLatency: [10, 10], skewMs: 0 });
  await w.openRoom();
  for (let i = 0; i < 5; i++) await w.addPhone('사람' + i);
  await w.idle();
  const cmd = (t, a) => assert.ok(w.cmd(t, a).ok, t);
  assert.ok((await w.readyCommand('eve.start')).ok);
  cmd('setup.open');
  cmd('setup.game', { id: 'time-auction', role: 'main' });
  cmd('setup.rules');
  await w.idle(600);
  const [a, b] = w.phones;
  const window = a.session.priv.gb.window;
  a.session.send('gb.send', { to: b.uid, n: 1, window, tx: 'send' });
  await w.idle(600);
  b.session.send('gb.take', { from: a.uid, v: b.session.priv.gb.incoming[a.uid].v, window, tx: 'take' });
  await w.idle(600);
  cmd('rules.start');
  await w.idle(600);
  for (let i = 0; i < 22 && w.s.game.st.round < 11; i++) {
    const [t] = auction.timers(w.s.game.st);
    await w.idle(t.at - w.sim.now + 600);
  }
  assert.ok(b.session.pub.game.view.hintOpen);
  assert.equal(b.session.priv.gbAvailable, 2);
  for (let k = 0; k < 2; k++) {
    b.session.sendGame({ t: 'gb', r: 10 });
    await w.idle(600);
    assert.equal(b.session.lastAck.ok, k === 0);
  }
  assert.equal(w.s.gb.log.filter((e) => e.k === 'use').length, 1);
  assert.doesNotMatch(JSON.stringify(w.rawPublic()), /gbHint/);
  assert.equal(w.rawPrivate(a.uid).view.gbHint, undefined);
  await w.bootHost({ freshConn: true });
  await w.bootPhone(b);
  await w.idle(1500);
  assert.equal(b.session.priv.view.gbHint, true);
  assert.equal(b.session.priv.gb.bal, 0);
});


test('갬빗 메인 10회 뒤에만 최소 15초 안내, 구매 결과와 차감은 한 번', () => {
  for (const cfg of [withHint, main, {}, { ...withHint, gapMs: 22000 }]) {
    const st = open(auction, 5, cfg);
    for (let n = 1; n <= 11; n++) {
      const go = st.until + st.cfg.readyMs;
      bid(st);
      const hint = n === 10 && !!cfg.gbEnabled;
      assert.equal(st.until - go, hint ? Math.max(15000, st.cfg.gapMs) : st.cfg.gapMs);
      const html = auctionView.publicHtml(auction.publicView(st), { ...x, now: go });
      assert.equal(html.includes('갬빗 2개로'), hint);
      if (!hint) continue;
      const buy = () => auction.applyAction(st, 'P0', { t: 'gb', r: 10 }, { now: go + 14000, gb: 2 });
      const result = buy();
      assert.equal(result.gbCost, 2);
      assert.match(result.note, /결과는 아래/);
      assert.equal(buy().ok, false);
      assert.equal(auction.playerView(st, 'P1').gbHint, undefined);
    }
  }
});
