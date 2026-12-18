// 거짓말 전달 지시서 G-1214-190134. 공개 자료와 폰의 비밀, 마감과 이탈 순서까지 검사한다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../core/rng.js';
import * as g from '../games/bluff-relay.logic.js';
import { bot } from '../games/bluff-relay.bot.js';
import * as view from '../games/bluff-relay.view.js';

const clone = (x) => JSON.parse(JSON.stringify(x));
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '사람' + i }));
const game = (n = 5, seed = 1, config = {}) => g.createState({ players: people(n), seed, now: 0, config });
const uid = (i) => 'p' + i;
const mine = (s, i) => g.playerView(s, uid(i));
const actor = (s) => s.path.at(-1);
const input = (s, action) => ({ r: s.round, phase: s.phase, seq: s.seq, ...action });

function accept(s, a, id = uid(actor(s)), now = s.opened + 1) {
  const res = g.applyAction(s, id, input(s, a), { now });
  assert.ok(res.ok, res.error);
}
function reject(s, a, id = uid(actor(s)), now = s.opened + 1) {
  const before = clone(s);
  assert.equal(g.applyAction(s, id, input(s, a), { now }).ok, false);
  assert.deepEqual(s, before);
}
function tick(s, late = 0) {
  const [t] = g.timers(s);
  assert.ok(t);
  g.onTimer(s, t.id, { now: t.at + late });
  return t.at;
}
const drop = (s, i) => accept(s, { t: 'quit', pid: uid(i) }, '@host');
const send = (s, to, claim = 0) => accept(s, { t: 'send', slot: 0, to, claim });
const peek = (s) => accept(s, { t: 'peek' });
const relay = (s, to, claim = 1) => accept(s, { t: 'relay', to, claim });
const judge = (s, truth) => accept(s, { t: 'judge', truth });

test('거짓말 전달 · 시작 인원과 시간표, 전원 무입력, 늦은 타이머, 무순위', () => {
  assert.equal(g.meta.kind, 'main');
  for (const n of [4, 11]) assert.throws(() => game(n), /5~10/);
  for (const [n, rounds, max, idle] of [
    [5, 20, 1200, 500], [6, 18, 1188, 504], [7, 21, 1197, 504],
    [8, 24, 1200, 504], [9, 27, 1188, 486], [10, 30, 1200, 510],
  ]) {
    const s = game(n), initial = clone(s.players);
    assert.equal(s.gameEnd, max * 1000);
    let now;
    for (let i = 1; i <= rounds; i++) {
      assert.equal(s.round, i);
      assert.equal(s.phase, 'send');
      assert.equal(g.gbBreak(s), false);
      tick(s, 90);
      assert.equal(s.last.reason, 'miss');
      assert.equal(g.gbBreak(s), i < rounds);
      now = tick(s, 90);
    }
    assert.equal(now, idle * 1000);
    assert.deepEqual(g.timers(s), []);
    assert.ok(g.isOver(s));
    assert.deepEqual(s.players.map((p) => p.hand), initial.map((p) => p.hand));
    assert.ok(s.players.every((p) => p.score === 3 * s.cfg.laps && p.plays === 0 && p.leads === s.cfg.laps));
    const result = g.getResult(s);
    const html = view.publicHtml(g.publicView(s), { now });
    assert.match(html, /순위 없음/);
    assert.doesNotMatch(html, /벌점이 적은 순서/);
    assert.equal(result.unranked.length, n);
    assert.deepEqual(result.rankings, []);
    assert.ok(g.publicView(s).final.every((r) => r.rank === null && !r.lot));
  }
});

test('거짓말 전달 · 열 명의 연습 설정과 상세 안내가 일치하며 기본 상한은 늘어나지 않는다', () => {
  const config = { laps: 1, sendMs: 6000, judgeMs: 5000, relayMs: 10000, finalMs: 3000, showMs: 1500 };
  const s = game(10, 3, config);
  assert.equal(s.gameEnd, 225000);
  assert.equal(s.cfg.relayMs, 7000);
  assert.equal(s.cfg.gambit, null);
  assert.match(g.meta.detailFor(10, config)[0], /10차례/);
  assert.match(g.meta.detailFor(10, config)[1], /6초.*5초.*7초.*3초.*1.5초/);
  assert.deepEqual(g.meta.detailFor(0), g.meta.detail);
});

test('거짓말 전달 · 참·거짓 네 경우, 맞히면 발신자 패배, 틀리면 수신자 패배, 같은 표식 누적', () => {
  for (const honest of [true, false]) for (const truth of [true, false]) for (let j = 1; j <= 4; j++) {
    const s = game(), [a, , b] = s.order, right = honest === truth;
    const loser = right ? a : b, winner = right ? b : a;
    s.players[a].hand = [0, 0, 0];
    s.players[loser].marks[0] = j - 1;
    s.players[loser].score = (j - 1) * j / 2;
    send(s, b, honest ? 0 : 3);
    assert.equal(s.players[b].received, 1);
    assert.equal(s.players[a].hand.length, 3);
    judge(s, truth);
    assert.equal(s.phase, 'show');
    assert.equal(s.last.gain, j);
    assert.equal(s.players[loser].score, j * (j + 1) / 2);
    assert.equal(s.players[winner].wins, 1);
    assert.equal(s.players[winner].plays, 1);
    assert.equal(s.players[loser].plays, 1);
    assert.equal(g.publicView(s).next, right ? s.order[1] : b, '최소 횟수인 패자만 다음 선');
    tick(s);
    assert.equal(actor(s), right ? s.order[1] : b);
  }
});

test('거짓말 전달 · 연속 지목 방지 뒤에 최솟값+1 적용, 세 명이면 유일한 후보에게 넘길 수 있다', () => {
  const s = game(), [a, b, c, d, e] = s.order;
  s.lastTo = b;
  [c, d, e].forEach((i, k) => { s.players[i].received = k + 2; });
  assert.deepEqual(g.targets(s), [c, d].sort());
  for (const i of [a, b, e]) reject(s, { t: 'send', slot: 0, to: i, claim: 2 });
  drop(s, d);
  drop(s, e);
  assert.deepEqual(g.targets(s), [c]);
  send(s, c);
  peek(s);
  assert.deepEqual(mine(s, c).targets, [b]);
  relay(s, b);
  reject(s, { t: 'peek' });
  judge(s, true);
  assert.equal(s.players[b].received, 1);
});

test('거짓말 전달 · 몰래 본 뒤 취소·두 번째 넘기기 금지, 마지막 두 사람만 대결, 최초 발신자도 참여', () => {
  const s = game(), [a, b, c] = s.order;
  s.players[a].hand[0] = 0;
  send(s, b, 2);
  const old = clone(s.players[b].hand), rng = s.rng;
  peek(s);
  assert.equal(s.players[b].passes, 1);
  reject(s, { t: 'judge', truth: false });
  reject(s, { t: 'peek' });
  reject(s, { t: 'relay', to: a, claim: 1 });
  relay(s, c, 0);
  assert.equal(s.rng, rng);
  assert.deepEqual(s.players[b].hand, old);
  assert.equal(s.players[c].received, 1);
  assert.equal(mine(s, c).mayPeek, false);
  reject(s, { t: 'peek' });
  judge(s, true);
  assert.deepEqual([s.last.winner, s.last.loser, s.last.card], [c, b, 0]);
  assert.deepEqual([a, b, c].map((i) => s.players[i].plays), [1, 1, 1]);
  assert.equal(s.players[a].score + s.players[a].wins, 0);
});

test('거짓말 전달 · 직접 두 번 소진 후 세 번째로 받으면 반드시 판단한다', () => {
  const s = game(), [a, b, c, d, e] = s.order;
  for (const [from, mid, to] of [[a, e, b], [b, e, c], [c, d, a]]) {
    assert.equal(actor(s), from);
    send(s, mid);
    peek(s);
    relay(s, to, s.card);
    judge(s, false);
    tick(s);
  }
  assert.equal(actor(s), d);
  send(s, e);
  assert.equal(s.players[e].passes, 0);
  assert.equal(mine(s, e).mayPeek, false);
  reject(s, { t: 'peek' });
  judge(s, true);
});

test('거짓말 전달 · 본인 외에는 비밀이 다른 두 상태의 공개·관전·개인 자료가 같다. 복원해도 같다', () => {
  const s = game(), [a, b, c, d] = s.order;
  send(s, b, 3);
  for (const phase of ['judge', 'relay', 'final']) {
    assert.equal(s.phase, phase);
    const t = clone(s);
    t.card = (s.card + 1) % 4;
    t.players[a].hand[0] = (s.players[a].hand[0] + 1) % 4;
    t.rng++;
    t.lots.reverse();
    const pub = g.publicView(s);
    assert.deepEqual(g.publicView(t), pub);
    assert.equal(view.publicHtml(pub, { now: 0 }), view.publicHtml(g.publicView(t), { now: 0 }));
    assert.deepEqual(g.playerView(t, 'out'), g.playerView(s, 'out'));
    assert.deepEqual(mine(s, c), mine(t, c));
    assert.deepEqual(mine(s, d), mine(t, d));
    assert.equal(mine(s, a).card, null);
    assert.equal(mine(s, c).card, null);
    assert.equal(mine(clone(s), b).card, phase === 'judge' ? null : s.card);
    if (phase === 'judge') { assert.deepEqual(mine(s, b), mine(t, b)); peek(s); }
    else if (phase === 'relay') relay(s, c, 2);
  }
  const card = s.card;
  judge(s, false);
  assert.equal(g.publicView(s).last.card, card);
  assert.equal(mine(s, b).card, null);
});

test('거짓말 전달 · 잘못된 자리·입력값·단계·순번, 중복, 마감 동시 입력과 지난 타이머는 상태를 바꾸지 않는다', () => {
  const s = game(), [a, b] = s.order;
  const valid = input(s, { t: 'send', slot: 0, to: b, claim: 3 });
  const [oldTimer] = g.timers(s);
  for (const bad of [{ slot: 3 }, { slot: 1.1 }, { to: '1' }, { claim: -1 }, { claim: 4 }, { claim: true },
    { phase: 'relay' }, { r: 0 }, { seq: 0 }, { t: 'relay' }]) reject(s, { ...valid, ...bad });
  for (const bad of [{ t: 'force' }, { t: 'away', pid: uid(a) }, { t: 'quit', pid: uid(a) }]) reject(s, bad);
  reject(s, valid, 'out');
  reject(s, valid, uid(b));
  reject(s, valid, uid(a), s.until);
  accept(s, valid, uid(a), s.until - 1);
  reject(s, valid, uid(a));
  const old = clone(s);
  g.onTimer(s, oldTimer.id, { now: oldTimer.at });
  assert.deepEqual(s, old);
  reject(s, { t: 'judge', truth: 0 });
  reject(s, { t: 'judge', truth: true }, uid(b), s.until);
  tick(s);
  assert.equal(s.last.reason, 'timeout');
  assert.equal(s.players[b].score, 2);
  tick(s);
  reject(s, valid);
});

test('거짓말 전달 · 시간 초과와 대신 진행은 같은 판정. 넘긴 뒤에는 마지막 수신자가 추가 1점', () => {
  for (const phase of ['judge', 'relay', 'final']) {
    const s = game(), [a, b, c] = s.order;
    send(s, b);
    if (phase !== 'judge') peek(s);
    if (phase === 'final') relay(s, c);
    const t = clone(s), loser = actor(s);
    accept(t, { t: 'force' }, '@host');
    tick(s);
    assert.deepEqual(s.last, t.last);
    assert.equal(s.last.loser, loser);
    assert.equal(s.players[loser].score, 2);
    assert.equal(s.players[loser].plays, 0);
    assert.equal(s.players[a].plays, 1);
    assert.ok(s.players.every((p) => !p.wins));
    assert.equal(s.resolved, 1);
  }
});

test('거짓말 전달 · 단계별 탈주 무효, 소비 이력 유지, 지난 판 보존, 둘 남으면 미결 대결 제외', () => {
  for (const phase of ['send', 'judge', 'relay', 'final']) {
    const s = game(), [, b, c] = s.order;
    if (phase !== 'send') send(s, b);
    if (phase === 'relay' || phase === 'final') peek(s);
    if (phase === 'final') relay(s, c);
    const stats = (p) => [p.hand, p.leads, p.received, p.passes];
    for (const i of s.path.slice(-2)) {
      const t = clone(s);
      drop(t, i);
      assert.equal(t.phase, 'show');
      assert.equal(t.last.reason, 'void');
      assert.equal(t.last.card, null);
      assert.deepEqual(t.players.map(stats), s.players.map(stats));
      assert.ok(t.players.every((p) => p.score + p.wins + p.plays === 0));
      assert.deepEqual(mine(t, i), { quit: true, turn: null });
      tick(t);
      assert.notEqual(actor(t), i);
    }
  }
  const s = game(), [a, b, c, d, e] = s.order;
  send(s, b); peek(s); relay(s, c);
  drop(s, a);
  assert.equal(s.phase, 'final');
  judge(s, true);
  const closed = clone(s.last);
  drop(s, d);
  tick(s);
  send(s, g.targets(s)[0]);
  drop(s, e);
  assert.equal(s.end, 'few');
  assert.deepEqual(s.last, closed);
  assert.equal(s.resolved, 1);
  const result = g.getResult(s);
  assert.equal(result.rankings.length, 2);
  assert.equal(result.unranked.length, 3);
  assert.equal(g.publicView(s).path.length, 0);
  assert.equal(g.publicView(s).actor, null);
});

test('거짓말 전달 · 연결 끊김, 빈 손 복구, 일시정지와 재개, 저장 왕복 시 난수·처리 결과 보존', () => {
  const s = game(), [a, b] = s.order;
  const t = clone(s);
  t.players[a].hand = [];
  assert.deepEqual(mine(s, a), mine(t, a));
  send(s, b); send(t, b);
  assert.deepEqual(s, t);
  peek(s);
  accept(s, { t: 'away', pid: uid(b), on: true }, '@host');
  assert.equal(mine(s, b).card, s.card);
  const restored = clone(s);
  g.shiftTime(restored, 123456);
  for (const key of ['until', 'gameEnd', 'turnEnd', 'opened']) assert.equal(restored[key], s[key] + 123456);
  relay(restored, g.targets(restored)[0]);
  assert.equal(restored.players[b].away, false);
  assert.equal(restored.players[b].passes, 1);
  judge(restored, true);
  assert.equal(restored.resolved, 1);
});

test('거짓말 전달 · 동점은 성공·참여·고정 추첨 순, 순위마다 한 명, 보상과 탈락은 없음', () => {
  const s = game();
  s.resolved = 1;
  s.lots = [4, 3, 2, 1, 0];
  s.players[0].score = 1;
  s.players[1].wins = 1;
  s.players[2].plays = 2;
  const result = g.getResult(s);
  assert.deepEqual(result.rankings.map((r) => r.ids), [['p1'], ['p2'], ['p4'], ['p3'], ['p0']]);
  assert.deepEqual(result.rankings.map((r) => r.label.includes('추첨')), [false, false, true, true, false]);
  assert.deepEqual(result.rankings.map((r) => r.rank), [1, 2, 3, 4, 5]);
  assert.deepEqual(result.eliminated, []);
  assert.deepEqual(result.rewards, []);
  assert.deepEqual(g.getResult(clone(s)), result);
});

test('거짓말 전달 · 화면 예시 다섯 장면, 이름 이스케이프, 개인 초안과 확정, 다른 사람 폰에는 버튼 없음', () => {
  assert.equal(view.rulesHtml().match(/class="demo-scene"/g).length, 5);
  const s = game(10), [a, b] = s.order;
  s.players[b].name = '<img>';
  const v = g.publicView(s);
  assert.doesNotMatch(view.publicHtml(v, { now: 0 }), /<img>/);
  assert.doesNotMatch(view.phoneHtml(v, mine(s, b), { now: 0, me: uid(b) }), /data-send/);
  let local = {};
  for (const [k, value] of [['slot', 0], ['to', b], ['claim', 0]]) local = view.reduceLocal(local, { k, value });
  const html = view.phoneHtml(v, mine(s, a), { now: 0, me: uid(a), local });
  assert.equal(html.match(/data-ui=/g).length, 16);
  assert.match(html, /전달 확정/);
  assert.match(html, /data-urgent-ms="5000"/);
  assert.doesNotMatch(html, /<img>/);
  assert.match(html, /&lt;img&gt;/);
  drop(s, b);
  const after = view.phoneHtml(g.publicView(s), mine(s, a), { now: 0, me: uid(a), local });
  assert.match(after, /data-send='[^']+' disabled/);
});

test('거짓말 전달 · 5~10명 봇 경기, 반복 실행과 매 단계 복원, 선 균형·두 번 한도·합계 검증', () => {
  for (let n = 5; n <= 10; n++) for (let seed = 1; seed <= 12; seed++) {
    let s = game(n, seed);
    const t = game(n, seed), rng = makeRng(seed);
    for (let step = 0; !g.isOver(s); step++) {
      assert.ok(step < 160);
      const v = g.publicView(s);
      if (s.phase === 'show') {
        tick(s); tick(t);
      } else {
        const id = uid(v.actor), pv = mine(s, v.actor);
        assert.equal(bot(v, null, id, rng), null);
        assert.equal(bot(v, pv, 'out', rng), null);
        const a = bot(v, pv, id, rng);
        assert.ok(a);
        accept(s, a); accept(t, a);
      }
      s = clone(s);
    }
    assert.deepEqual(s, t);
    assert.equal(s.round, n * s.cfg.laps);
    assert.equal(s.resolved, s.round);
    assert.equal(s.players.reduce((sum, p) => sum + p.wins, 0), s.round);
    assert.equal(s.players.reduce((sum, p) => sum + p.marks.reduce((a, b) => a + b), 0), s.round);
    for (const p of s.players) {
      assert.equal(p.hand.length, 3);
      assert.equal(p.leads, s.cfg.laps);
      assert.ok(p.passes >= 0 && p.passes <= 2);
      assert.equal(p.score, p.marks.reduce((total, k) => total + k * (k + 1) / 2, 0));
    }
    assert.equal(g.getResult(s).rankings.length, n);
  }
});
