// 의심 베팅 · 공용 정보와 개인 정보만으로 돌리는 봇, 경계 시각·복구·이탈, 두 화면의 계약.
import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRng } from '../core/rng.js';
import { clone } from '../core/util.js';
import * as game from '../games/doubt-bet.logic.js';
import * as view from '../games/doubt-bet.view.js';
import { bot } from '../games/doubt-bet.bot.js';

const { UNIT, points, publicView, playerView, applyAction, isOver, getResult, timers, onTimer } = game;
const start = (n = 5, seed = 82, config = {}) => game.createState({
  players: Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '자리' + i })), seed, config, now: 0,
});
const act = (st, i, a, now = st.until - 1) => {
  const r = applyAction(st, i === '@host' ? i : st.pids[i], a, { now });
  assert.ok(r.ok, r.error);
};
const reject = (st, id, a, now = st.until - 1) => {
  const before = clone(st);
  assert.equal(applyAction(st, id, a, { now }).ok, false);
  assert.deepEqual(st, before);
};
const declare = (st, min = st.low, color = 0) => act(st, st.caller, { t: 'declare', r: st.round, seq: st.seq, color, min });
const bet = (st, i, yes, stake = 1) => act(st, i, { t: 'bet', r: st.round, seq: st.seq, yes, stake });
const drop = (st, i) => act(st, '@host', { t: 'quit', pid: st.pids[i] });
const tick = (st) => onTimer(st, timers(st)[0].id, { now: st.until });
const ctx = (me = null, local = {}) => ({ me, local, now: 0, busy: false });

test('의심 베팅 · 시작 인원과 메인 매치 계약, 잘못된 값·다른 자리·단계·중복·지난 판 거절', () => {
  for (const n of [4, 11]) assert.throws(() => start(n), RangeError);
  assert.equal(game.meta.kind, 'main');
  assert.equal(game.meta.away && game.meta.drop && game.meta.needsOrder, true);
  const st = start();
  const [a, b] = st.pids;
  const claim = { t: 'declare', r: 1, seq: 1, color: 0, min: 5 };
  reject(st, b, claim);
  reject(st, '외부', claim);
  for (const t of ['force', 'quit', 'away']) reject(st, a, { t, pid: b, on: true });
  for (const patch of [{ color: -1 }, { color: 3 }, { color: 0.5 }, { min: 4 }, { min: 7 }, { min: '5' }, { seq: 0 }, { r: 2 }])
    reject(st, a, { ...claim, ...patch });
  declare(st);
  reject(st, a, claim);
  const vote = { t: 'bet', r: 1, seq: 2, yes: true, stake: 2 };
  reject(st, a, vote);
  for (const patch of [{ yes: 1 }, { yes: 'false' }, { stake: 0 }, { stake: 1.5 }, { stake: 3 }, { stake: '2' }, { seq: 1 }])
    reject(st, b, { ...vote, ...patch });
  act(st, 1, vote);
  reject(st, b, vote);
  assert.equal(st.tickets[1], 3);
  tick(st);
  tick(st);
  declare(st);
  reject(st, a, vote);
});

test('의심 베팅 · 5~10명 전원 미입력도 20분 이내 종료, 판정 0회면 화면도 결과도 무순위', () => {
  for (let n = 5; n <= 10; n++) {
    const st = start(n);
    let elapsed = 0, steps = 0;
    while (!isOver(st)) {
      const [timer] = timers(st);
      elapsed = timer.at;
      assert.ok(++steps <= n * 6);
      onTimer(st, timer.id, { now: timer.at + 900 }); // 늦게 불려도 제한 시간이 누적되지 않는다.
    }
    assert.equal(elapsed, [1200, 1200, 1190, 1200, 1188, 1200][n - 5] * 1000);
    assert.equal(st.hist.length, n * 2);
    assert.ok(st.score.every((s) => s === -2 * UNIT * n * 2));
    assert.ok(st.tickets.every((x) => x === n - 1));
    assert.deepEqual(timers(st), []);
    const res = getResult(st);
    assert.deepEqual([res.rankings, res.eliminated, res.rewards, res.unranked.length], [[], [], [], n]);
    assert.ok(publicView(st).final.table.every((r) => r.rank === null && !r.lot));
    assert.match(view.publicHtml(publicView(st), ctx()), /순위가 없습니다/);
  }
});

test('의심 베팅 · 5~10명 전원 두 번씩 선언, 매판 3n개, 전원 확정 즉시 공개, 봇 재생과 복원', () => {
  function run(n, seed, restore) {
    let st = start(n, seed);
    const rng = makeRng(seed + 77);
    let now = 0, steps = 0;
    while (!isOver(st)) {
      if (restore) st = clone(st);
      assert.ok(++steps <= 2 * n * (n + 1));
      const v = publicView(st);
      if (v.phase === 'show') {
        assert.equal(v.last.counts.reduce((a, b) => a + b), 3 * n);
        assert.equal(v.last.right + v.last.wrong, n - 1);
        assert.equal(game.gbBreak(st), v.round < v.rounds);
        now = st.until;
        tick(st);
        continue;
      }
      assert.equal(game.gbBreak(st), false);
      let moved = false;
      for (const id of st.pids) {
        const p = playerView(st, id);
        assert.equal(p.hand.length, 3);
        const a = bot(clone(v), clone(p), id, rng);
        if (!a) continue;
        act(st, p.i, a, now += 50);
        moved = true;
        break;
      }
      assert.ok(moved, '한 명 이상 입력해야 하는 단계에서 봇이 모두 멈춤');
    }
    assert.ok(st.score.every(Number.isInteger));
    assert.deepEqual(st.hist.map((h) => h.caller), Array.from({ length: 2 * n }, (_, k) => k % n));
    for (let i = 0; i < n; i++) {
      assert.equal(st.valid[i], 2 * n);
      assert.equal(st.tickets[i], n - 1 - st.hist.filter((h) => Math.abs(h.bets[i]) === 2).length);
      assert.ok(st.tickets[i] >= 0);
    }
    const res = getResult(st);
    assert.deepEqual(res.rankings.map((r) => r.rank), Array.from({ length: n }, (_, i) => i + 1));
    assert.deepEqual(res.rankings.flatMap((r) => r.ids).sort(), st.pids.slice().sort());
    assert.deepEqual([res.unranked, res.eliminated, res.rewards], [[], [], []]);
    return st;
  }
  for (let n = 5; n <= 10; n++) assert.deepEqual(run(n, n * 3, true), run(n, n * 3, false));
});

test('의심 베팅 · 가분수는 화면에서만 소수 한 자리로 반올림한다', () => {
  assert.equal(points(110 * UNIT / 7), '15.7');
  assert.equal(points(-110 * UNIT / 7), '-15.7');
  assert.equal(points(2 * UNIT), '2');
});

test('의심 베팅 · 실제 수와 같은 선언은 참, 방향별 손익과 선언자 배수 독립, 분수 정수 계산', () => {
  const st = start();
  declare(st, 6);
  bet(st, 1, true, 2);
  bet(st, 2, false, 2);
  bet(st, 3, false);
  bet(st, 4, false);
  assert.equal(st.phase, 'show');
  const h = publicView(st).last;
  assert.equal(h.counts[0], 6);
  assert.equal(h.truth, true);
  assert.deepEqual(h.delta.map(points), ['1', '2', '-2', '-1', '-1']);
  assert.deepEqual(st.hits, [0, 1, 0, 0, 0]);
  assert.deepEqual(st.tickets, [4, 3, 3, 4, 4]);
  for (const n of [6, 7, 8, 9, 10]) {
    const next = start(n);
    next.hands = next.hands.map(() => [0, 1, 2]);
    declare(next);
    bet(next, 1, true);
    tick(next);
    assert.equal(next.score[0], -2 * UNIT / (n - 1));
    assert.equal(points(next.score[0]), ['-0.4', '-0.3', '-0.3', '-0.3', '-0.2'][n - 6]);
    assert.match(view.publicHtml(publicView(next), ctx()), /틀린 0명, 맞힌 1명 → 선언자 /);
    assert.equal(next.score[2], -2 * UNIT);
    assert.equal(next.valid[2], 0);
  }
});

test('의심 베팅 · 공용 화면과 폰에 선언자의 점수 근거를 말로 보여 준다', () => {
  const st = start(8);
  st.hands = st.hands.map(() => [0, 1, 2]);
  declare(st);
  for (let i = 1; i < 8; i++) bet(st, i, i !== 7);
  const v = publicView(st);
  for (const html of [view.publicHtml(v, ctx()), view.phoneHtml(v, playerView(st, 'p1'), ctx('p1'))]) {
    assert.match(html.replace(/<[^>]+>/g, ''), /틀린 1명, 맞힌 6명 → 선언자 -1\.4점/);
    assert.doesNotMatch(html, /× 2 ÷/);
  }
});

test('의심 베팅 · 2점권은 1회씩 차감, 음수 총점에서 1점 가능, 오답도 소진', () => {
  const st = start();
  for (let r = 1; r <= 5; r++) {
    st.hands = st.hands.map(() => [2, 2, 2]);
    declare(st);
    if (st.caller !== 4) bet(st, 4, true, 2);
    tick(st);
    tick(st);
  }
  assert.equal(st.tickets[4], 0);
  assert.equal(st.score[4], -8 * UNIT);
  declare(st);
  reject(st, st.pids[4], { t: 'bet', r: st.round, seq: st.seq, yes: false, stake: 2 });
  bet(st, 4, false);
  assert.equal(st.bets[4], -1);
});

test('의심 베팅 · 패와 자동 선언의 독립, 비밀값만 다른 두 상태의 공개·타인 정보 동일성', () => {
  const st = start();
  const other = clone(st);
  other.hands[2] = [0, 0, 0];
  other.rng++;
  assert.deepEqual(publicView(st), publicView(other));
  tick(st);
  tick(other);
  assert.deepEqual(st.claim, other.claim);
  assert.equal(st.claim.auto, true);
  bet(st, 2, true, 2);
  bet(other, 2, false);
  assert.deepEqual(publicView(st), publicView(other));
  for (const i of [0, 1, 3, 4]) assert.deepEqual(playerView(st, st.pids[i]), playerView(other, st.pids[i]));
  assert.notDeepEqual(playerView(st, st.pids[2]), playerView(other, st.pids[2]));
  assert.equal(playerView(st, '관전자').hand, undefined);
  assert.doesNotMatch(JSON.stringify(publicView(st)), /hands|tickets|bets|counts|rng|lots|fallback|autoRng/);
  tick(st);
  assert.equal(st.score[0], -2 * UNIT);
  assert.equal(st.valid[0], 0);
  assert.doesNotMatch(JSON.stringify(publicView(st)), /hands|tickets|rng|lots|fallback|autoRng/);
  assert.equal(publicView(st).last.bets[2], 2);
  const manual = start();
  declare(manual);
  tick(manual);
  tick(manual);
  tick(st);
  assert.deepEqual(st.hands, manual.hands, '자동 선언을 했는지가 다음 패에 영향을 주지 않는다');
});

test('의심 베팅 · 마감 동시각·지난 타이머 거절, 일시정지 이동, 강제 진행은 만료와 같은 판정', () => {
  const st = start(5, 7, { declareMs: 3000, betMs: 4000, showMs: 1200, countMs: 0 });
  assert.deepEqual([st.until, st.roundEnd], [3000, 8200]);
  game.shiftTime(st, 5555);
  assert.deepEqual([st.until, st.roundEnd], [8555, 13755]);
  reject(st, st.pids[0], { t: 'declare', r: 1, seq: 1, color: 0, min: 6 }, st.until);
  const old = timers(st)[0];
  const forced = clone(st);
  act(forced, '@host', { t: 'force' });
  tick(st);
  assert.deepEqual(st.claim, forced.claim);
  const before = clone(st);
  onTimer(st, old.id, { now: st.until });
  assert.deepEqual(st, before);
  for (let i = 1; i < 4; i++) bet(st, i, true);
  const last = { t: 'bet', r: 1, seq: st.seq, yes: true, stake: 2 };
  reject(st, st.pids[4], last, st.until);
  const early = clone(st);
  const timer = timers(st)[0];
  act(early, 4, last);
  assert.equal(early.phase, 'show');
  onTimer(early, timer.id, { now: timer.at });
  assert.equal(early.hist.length, 1);
  assert.equal(early.hist[0].bets[4], 2);
  const closed = clone(st);
  act(closed, '@host', { t: 'force' });
  tick(st);
  assert.deepEqual(st.hist, closed.hist);
  assert.equal(st.hist[0].bets[4], null);
  assert.equal(st.tickets[4], 4);
});

test('의심 베팅 · 자리 비움은 접수 유지, 탈주만 표 제외, 전체 패·자리·판 시작 분모 고정', () => {
  const st = start();
  const seats = st.pids.slice();
  st.hands = st.hands.map(() => [0, 1, 2]);
  declare(st);
  bet(st, 1, false, 2);
  act(st, '@host', { t: 'away', pid: seats[1], on: true });
  assert.equal(publicView(st).players[1].away, true);
  assert.equal(playerView(st, seats[1]).mine, -2);
  act(st, '@host', { t: 'away', pid: seats[4], on: true });
  bet(st, 2, true);
  bet(st, 3, true);
  drop(st, 1);
  assert.equal(st.phase, 'bet');
  assert.equal(playerView(st, seats[1]).hand, undefined);
  reject(st, seats[1], { t: 'bet', r: 1, seq: 2, yes: true, stake: 1 });
  bet(st, 4, true);
  assert.equal(publicView(st).players[4].away, false);
  const h = clone(st.hist[0]);
  assert.deepEqual([h.bets[1], h.truth, h.counts[0], h.n, h.right, h.wrong], [null, true, 5, 5, 3, 0]);
  assert.equal(points(h.delta[0]), '-1.5');
  drop(st, 3);
  assert.deepEqual(st.hist[0], h);
  tick(st);
  assert.equal(st.n, 3);
  assert.equal(st.low, 4);
  assert.equal(st.caller, 2);
  assert.deepEqual(st.pids, seats);
  assert.equal(st.cfg.declareMs, 30000);
  assert.equal(st.queue.some((i) => i === 1 || i === 3), false);
  declare(st, 5);
  bet(st, 4, true, 2);
  drop(st, 2);
  assert.equal(st.end, 'few');
  assert.equal(st.hist.length, 1);
  assert.equal(st.tickets[4], 4);
  assert.deepEqual(getResult(st).rankings.map((r) => r.rank), [1, 2]);
  assert.equal(getResult(st).unranked.length, 3);
  assert.match(getResult(st).note, /베팅 기회/);
});

test('의심 베팅 · 선언자 탈주는 즉시 자동 발표, 선언 뒤 탈주하면 발표 유지, 미결 판만 있으면 전원 미순위', () => {
  for (const called of [true, false]) {
    const st = start();
    if (called) declare(st);
    const expected = st.claim || st.fallback;
    drop(st, 0);
    assert.equal(st.phase, 'bet');
    assert.deepEqual(st.claim, { ...expected, auto: !called });
    drop(st, 1);
    bet(st, 2, false);
    drop(st, 3);
    assert.equal(st.hist.length, 0);
    assert.equal(getResult(st).rankings.length, 0);
    assert.equal(getResult(st).unranked.length, 5);
    assert.equal(publicView(st).claim, null);
  }
});

test('의심 베팅 · 동점은 적중, 유효 확정, 고정 추첨 순이며 무응답은 선언자 정오에 포함하지 않음', () => {
  const st = start();
  declare(st);
  tick(st);
  assert.equal(st.score[0], 0);
  while (!isOver(st)) {
    if (st.phase === 'declare') declare(st);
    else if (st.phase === 'bet') {
      bet(st, (st.caller + 1) % 5, true);
      tick(st);
    } else tick(st);
  }
  st.score = [0, 0, UNIT, 0, 0];
  st.hits = [3, 3, 0, 1, 1];
  st.valid = [4, 6, 9, 4, 4];
  const expected = [2, 1, 0, ...st.lots.filter((i) => i === 3 || i === 4)];
  const table = publicView(st).final.table;
  assert.deepEqual(table.map((r) => r.i), expected);
  assert.deepEqual(table.map((r) => r.lot), [false, false, false, true, true]);
  assert.deepEqual(getResult(st), getResult(clone(st)));
  assert.match(getResult(st).note, /추첨/);
});

test('의심 베팅 · 두 화면, 개인 초안, 시각 경고, 접수 후 숨김, 5장면 규칙 예시', () => {
  const st = start(10);
  const [a, b] = st.pids;
  st.names[0] = '<b>위험</b>';
  const phone = (id, local) => view.phoneHtml(publicView(st), playerView(st, id), ctx(id, local));
  const host = () => view.publicHtml(publicView(st), ctx());
  const first = publicView(st);
  assert.doesNotMatch(host(), /<b>위험/);
  assert.equal(host().match(/class="db-seat"/g).length, 10);
  assert.equal(phone(a).match(/data-ui=/g).length, 6);
  assert.match(phone(a), /data-urgent/);
  assert.doesNotMatch(phone(b), /data-urgent|data-send/);
  const choice = view.reduceLocal({}, { k: 'claim', color: 2, min: 11 });
  assert.match(phone(a, choice), /해 11개 이상 선언/);
  const stale = playerView(st, b);
  declare(st, 11, 2);
  assert.notEqual(view.localKey(first), view.localKey(publicView(st)));
  assert.equal(bot(publicView(st), stale, b, makeRng(0)), null);
  assert.doesNotMatch(view.phoneHtml(publicView(st), stale, ctx(b)), /data-send/);
  const betDraft = view.reduceLocal(view.reduceLocal({}, { k: 'yes', yes: false }), { k: 'stake', stake: 2 });
  assert.match(phone(b, betDraft), /거짓 · 2점 확정/);
  assert.equal(phone(b).match(/data-ui=/g).length, 4);
  assert.equal(view.forceInfo(publicView(st)).confirm, true);
  assert.match(view.announce(publicView(st)).text, /해 11개 이상/);
  bet(st, 1, false, 2);
  assert.match(phone(b), /거짓 2점 확정/);
  assert.doesNotMatch(phone(b), /data-send|data-urgent/);
  assert.doesNotMatch(host(), /거짓 2점/);
  tick(st);
  assert.match(host(), /거짓 2점/);
  assert.match(phone(b), /내 총점/);
  assert.equal(view.dropList(publicView(st)).length, 10);
  while (!isOver(st)) tick(st);
  assert.equal(view.forceInfo(publicView(st)), null);
  assert.match(host(), /적중/);
  assert.equal(view.rulesHtml().match(/class="demo-scene"/g).length, 5);
});
