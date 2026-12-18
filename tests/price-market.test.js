import test from 'node:test';
import assert from 'node:assert/strict';
import * as game from '../games/price-market.logic.js';
import * as view from '../games/price-market.view.js';
import { bot } from '../games/price-market.bot.js';
import { makeRng } from '../core/rng.js';
import { World } from './helpers/world.js';
import { PracticeBot } from '../core/practice-bot.js';

const T0 = 1_800_000_000_000;
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: '참가자' + (i + 1) }));
const create = (n = 5, config = {}, seed = 71) => game.createState({ players: people(n), now: T0, config, seed });
const clone = (x) => JSON.parse(JSON.stringify(x));
const mine = (s, i) => game.playerView(s, s.pids[i]);
const action = (s, id, a, now = s.until - 1) => game.applyAction(s, id, a, { now });
const host = (s, t, i, on = true) => action(s, '@host', { t, pid: s.pids[i], on });
const pick = (s, i, price, market = 0, now = s.until - 1) => action(s, s.pids[i], { t: 'pick', r: s.round, market, price }, now);

function tick(s, late = 0) {
  const [t] = game.timers(s);
  game.onTimer(s, t.id, { now: t.at + late });
}

function close(s, prices) {
  if (s.phase === 'show') tick(s);
  prices.forEach((p, i) => { if (p !== null) assert.ok(pick(s, i, p).ok); });
  if (s.phase === 'pick') tick(s);
  assert.equal(s.phase, 'show');
}

function finish(s) {
  for (let k = 0; k < 20 && !game.isOver(s); k++) tick(s);
  assert.ok(game.isOver(s));
  return game.getResult(s);
}

test('최저가 시장 · 5~10명만 시작, 시장 수와 고정 열 판', () => {
  for (const n of [4, 11]) assert.throws(() => create(n), /5~10명/);
  for (let n = 5; n <= 10; n++) {
    const v = game.publicView(create(n));
    assert.equal(v.marketCount, [1, 2, 2, 2, 3, 3][n - 5]);
    assert.equal(v.rounds, 10);
    assert.equal(v.deadline, T0 + 100000);
  }
});

test('최저가 시장 · 출품 1~10명, 가능한 모든 최저가와 공동 판매 인원에서 정수 매출 합 보존', () => {
  for (let n = 1; n <= 10; n++) for (let k = 1; k <= n; k++) for (let low = 1; low <= 12; low++) {
    if (low === 12 && k < n) continue;
    const picks = Array.from({ length: n }, (_, i) => ({ market: 0, price: i < k ? low : low + 1 }));
    const { offers, markets } = game.settle(picks, 2);
    assert.deepEqual(markets, [{ n, low, winners: k }, { n: 0, low: null, winners: 0 }]);
    assert.ok(offers.every((o, i) => Number.isInteger(o.earned) && o.earned === (i < k ? low * n * 2520 / k : 0)));
    assert.equal(offers.reduce((sum, o) => sum + o.earned, 0), low * n * game.UNIT);
  }
  assert.equal(game.amount(44100), '17 1/2');
  assert.equal(game.amount(840), '1/3');
  assert.equal(game.amount(0), '0');
});

test('최저가 시장 · 8 합의, 혼자 7, 둘이 7, 모두 1, 빈 시장과 단독 출품', () => {
  for (const [prices, expected] of [
    [[8, 8, 8, 8, 8], [8, 8, 8, 8, 8]], [[7, 8, 8, 8, 8], [35, 0, 0, 0, 0]],
    [[7, 7, 8, 8, 8], [17.5, 17.5, 0, 0, 0]], [[1, 1, 1, 1, 1], [1, 1, 1, 1, 1]],
  ]) {
    const s = create();
    close(s, prices);
    assert.deepEqual(s.pids.map((_, i) => mine(s, i).total / game.UNIT), expected);
    assert.equal(mine(s, 0).solo, expected[0] === 35 ? 1 : 0);
  }
  const s = create(9);
  pick(s, 0, 12, 2);
  pick(s, 1, 11, 0);
  pick(s, 2, 10, 0);
  tick(s);
  assert.deepEqual(game.publicView(s).last.markets.map((m) => m.n), [2, 0, 1]);
  assert.equal(mine(s, 0).total, 12 * game.UNIT);
  assert.equal(mine(s, 0).solo, 1);
  assert.equal(mine(s, 2).total, 20 * game.UNIT);
});

test('최저가 시장 · 안 팔려도 두 번까지, 시장을 바꿔도 소진 유지, 미출품은 횟수 유지', () => {
  const s = create(6);
  for (let i = 0; i < 2; i++) {
    assert.ok(pick(s, 0, 12, i).ok);
    assert.ok(!pick(s, 0, 11, i).ok);
    assert.equal(mine(s, 0).remaining[11], 1 - i);
    pick(s, 1, 9, i);
    tick(s);
    assert.equal(mine(s, 0).total, 0);
    assert.equal(mine(s, 0).remaining[11], 1 - i);
    assert.equal(mine(s, 0).remaining[10], 2);
    assert.ok(mine(s, 2).remaining.every((x) => x === 2));
    tick(s);
  }
  assert.ok(!pick(s, 0, 12).ok);
  assert.ok(pick(s, 0, 1).ok);
});

test('최저가 시장 · 형식, 참가자, 시간, 판 번호, 단계, 호스트 권한, 늦은 타이머', () => {
  const s = create();
  const before = clone(s);
  for (const p of [0, 13, 3.5, '3', null, NaN]) assert.ok(!pick(s, 0, p).ok);
  for (const m of [-1, 1, 0.5, '0', null]) assert.ok(!pick(s, 0, 1, m).ok);
  for (const t of ['quit', 'away', 'force']) assert.ok(!action(s, 'p0', { t, pid: 'p0', on: true }).ok);
  const a = { t: 'pick', r: 1, market: 0, price: 8 };
  assert.ok(!action(s, '관전', a).ok);
  assert.ok(!action(s, 'p0', { ...a, r: 2 }).ok);
  assert.ok(!action(s, 'p0', a, s.until).ok);
  assert.deepEqual(s, before);
  const [old] = game.timers(s);
  for (let i = 0; i < 5; i++) assert.ok(pick(s, i, 8, 0, T0 + 4).ok);
  assert.equal(s.phase, 'show');
  assert.ok(game.gbBreak(s));
  assert.equal(s.until, T0 + 20004);
  assert.ok(!action(s, 'p0', a).ok);
  tick(s);
  game.onTimer(s, old.id, { now: old.at });
  assert.equal(s.phase, 'pick');
  assert.ok(!game.gbBreak(s));
  assert.equal(s.hist.length, 1);
  assert.ok(!action(s, 'p0', a).ok);
});

test('최저가 시장 · 마지막 확정이 마감보다 앞서면 즉시 공개, 정확히 같은 시각이면 미출품', () => {
  for (const offset of [-1, 0]) {
    const s = create(), at = s.until;
    for (let i = 0; i < 4; i++) pick(s, i, 8);
    assert.equal(pick(s, 4, 7, 0, at + offset).ok, offset < 0);
    if (!offset) tick(s);
    assert.equal(s.hist.length, 1);
    assert.equal(mine(s, 4).total, offset ? 35 * game.UNIT : 0);
    assert.equal(mine(s, 4).remaining[6], offset ? 1 : 2);
    assert.equal(mine(s, 0).total, offset ? 0 : 8 * game.UNIT);
  }
});

test('최저가 시장 · 공개 전에는 시장과 가격, 남은 횟수와 추첨 순서가 다른 폰과 공용 화면에 새지 않는다', () => {
  const a = create(9), b = create(9, {}, 72);
  pick(a, 0, 9, 2);
  pick(b, 0, 1, 0);
  const pub = game.publicView(a);
  assert.deepEqual(pub, game.publicView(b));
  assert.equal(pub.players[0].done, true);
  assert.deepEqual(game.playerView(a, '관전'), { quit: true });
  for (let i = 1; i < 9; i++) assert.deepEqual(mine(a, i), mine(b, i));
  assert.deepEqual(mine(clone(a), 0).mine, { market: 2, price: 9 });
  assert.equal(pub.final, null);
  tick(a);
  const show = game.publicView(a);
  assert.deepEqual(show.last.offers[0], { market: 2, price: 9, earned: 9 * game.UNIT });
  assert.doesNotMatch(JSON.stringify(show), /remaining|total|lots|seed/);
  tick(a);
  assert.equal(game.publicView(a).last.offers, null);
  const previous = show.last.offers.map((o) => o?.price ?? null);
  assert.deepEqual(game.publicView(a).last.prices, previous);
  const other = clone(a);
  pick(other, 0, 2, 1);
  pick(a, 0, 7, 0);
  const v = game.publicView(a);
  assert.deepEqual(v, game.publicView(other));
  assert.deepEqual(mine(a, 1), mine(other, 1));
  assert.deepEqual(v.last.prices, previous);
  assert.equal(v.last.offers, null);
  const checkPrevious = (pub, expected) => {
    const phone = view.phoneHtml(pub, mine(a, 1), { now: T0 });
    assert.match(phone, /직전 판 자리별 시장과 가격/);
    for (const html of [view.publicHtml(pub, { now: T0 }), phone]) {
      const text = html.replace(/<[^>]+>/g, '');
      assert.ok(text.includes(expected));
      assert.match(text, /직전 미출품/);
    }
  };
  checkPrevious(v, '직전 3시장 9');
  tick(a);
  tick(a);
  checkPrevious(game.publicView(a), '직전 1시장 7');
});

test('최저가 시장 · 자리 비움은 입력 유지, 공개 전 탈주 취소, 공개 후 탈주 보존, 시장 수 변경은 다음 판에', () => {
  const s = create(6);
  pick(s, 0, 1, 0);
  pick(s, 1, 8, 1);
  assert.ok(host(s, 'away', 1).ok);
  assert.ok(host(s, 'away', 2).ok);
  assert.equal(mine(s, 1).mine.price, 8);
  assert.ok(host(s, 'quit', 0).ok);
  assert.equal(s.marketCount, 2);
  assert.ok(!pick(s, 0, 2).ok);
  assert.ok(!host(s, 'quit', 0).ok);
  for (let i = 3; i <= 5; i++) pick(s, i, 6);
  assert.equal(s.phase, 'pick');
  assert.ok(pick(s, 2, 9, 1).ok);
  assert.equal(game.publicView(s).players[2].away, false);
  assert.equal(mine(s, 1).total, 16 * game.UNIT);
  assert.equal(game.publicView(s).last.offers[0], null);
  const closed = clone(s.hist);
  host(s, 'quit', 1);
  assert.deepEqual(s.hist, closed);
  assert.equal(game.publicView(s).last.offers[1].price, 8);
  tick(s);
  assert.equal(s.marketCount, 1);
  assert.equal(game.publicView(s).players[2].id, 'p2');
  pick(s, 2, 3);
  pick(s, 3, 4);
  pick(s, 4, 5);
  host(s, 'quit', 5);
  assert.equal(s.phase, 'show');
  assert.equal(s.hist.length, 2);
});

test('최저가 시장 · 두 명만 남으면 미결 판 폐기, 직전까지 유효 거래가 없으면 전원 미순위', () => {
  for (const played of [false, true]) {
    const s = create();
    if (played) { close(s, [7, 8, 8, 8, 8]); tick(s); }
    pick(s, 0, 1);
    for (const i of [4, 3, 2]) host(s, 'quit', i);
    assert.ok(game.isOver(s));
    assert.equal(s.hist.length, Number(played));
    assert.equal(mine(s, 0).remaining[0], 2);
    const result = game.getResult(s);
    assert.equal(result.rankings.length, played ? 2 : 0);
    assert.equal(result.unranked.length, played ? 3 : 5);
    assert.equal(game.publicView(s).final.table[0].rank, played ? 1 : null);
    assert.deepEqual(game.timers(s), []);
  }
});

test('최저가 시장 · 열 판 미응답은 20분, 늦은 호출은 누적하지 않고 일시정지는 두 마감 모두 이동', () => {
  const s = create();
  game.shiftTime(s, 7000);
  const end = T0 + 1200000 + 7000;
  assert.equal(s.limit, end);
  assert.equal(s.until, T0 + 107000);
  for (let i = 0; i < 19; i++) tick(s, 900);
  assert.equal(s.phase, 'show');
  assert.equal(s.until, end);
  assert.ok(!game.gbBreak(s));
  assert.ok(mine(s, 0).remaining.every((n) => n === 2));
  tick(s);
  const res = game.getResult(s);
  assert.deepEqual(res.rankings, []);
  assert.equal(res.unranked.length, 5);
  assert.ok(game.publicView(s).final.table.every((r) => r.rank === null && !r.lot));
});

test('최저가 시장 · 강제 진행은 현재 단계만 마감, 복원 뒤 총액 → 단독 → 출품 → 고정 추첨', () => {
  const s = create();
  pick(s, 0, 2);
  for (let i = 1; i < 5; i++) pick(s, i, 5);
  assert.ok(host(s, 'force').ok);
  assert.equal(s.round, 2);
  for (let i = 1; i < 5; i++) pick(s, i, 4);
  assert.ok(host(s, 'force').ok);
  assert.equal(s.phase, 'show');
  close(s, [null, 6, 6, 6, 6]);
  const restored = clone(s);
  const res = finish(s);
  assert.deepEqual(res, finish(restored));
  assert.deepEqual(s.lots, create().lots);
  assert.deepEqual(res.rankings.map((r) => r.ids[0]), ['p0', ...s.lots.filter((i) => i !== 0).map((i) => 'p' + i)]);
  assert.ok(res.rankings.slice(1).every((r) => r.label.includes('추첨')));
  assert.doesNotMatch(res.rankings[0].label, /추첨/);
  const t = create();
  close(t, [1, 2, 2, 2, null]);
  assert.deepEqual(finish(t).rankings.at(-1).ids, ['p4']);
});

test('최저가 시장 · 공용·폰·움직이는 설명 및 개인 초안, 접수 복원, 가격 소진 표시', () => {
  const s = create(10);
  s.names[0] = '<b>이름</b>';
  const local = view.reduceLocal(view.reduceLocal({}, { k: 'price', price: 12 }), { k: 'market', market: 2 });
  const x = { me: 'p0', local, now: T0 };
  const v = game.publicView(s);
  assert.equal(view.dropList(v).length, 10);
  assert.ok(view.forceInfo(v).confirm);
  assert.doesNotMatch(view.publicHtml(v, x), /<b>이름<\/b>/);
  const html = view.phoneHtml(v, mine(s, 0), x);
  assert.equal((html.match(/class="pm-ticket"/g) || []).length, 12);
  assert.match(html, /3시장 · 가격 12 확정/);
  assert.equal(mine(s, 0).mine, null);
  pick(s, 0, 12, 2);
  const locked = view.phoneHtml(game.publicView(s), mine(clone(s), 0), { ...x, local: {} });
  assert.match(locked, /출품 확정/);
  assert.doesNotMatch(locked, /data-send/);
  tick(s);
  assert.match(view.announce(game.publicView(s)).text, /최저가 12/);
  assert.match(view.publicHtml(game.publicView(s), x), /\+12/);
  close(s, [12]);
  tick(s);
  assert.match(view.phoneHtml(game.publicView(s), mine(s, 0), x), /disabled>\s*<b>12<\/b><small>0회/);
  assert.equal((view.rulesHtml().match(/class="demo-scene"/g) || []).length, 5);
  finish(s);
  assert.match(view.publicHtml(game.publicView(s), x), /10판 집계/);
});

test('최저가 시장 · 5~10명 봇이 매판 합법적 선택으로 완주하고 복원 뒤의 순위도 동일', () => {
  for (let n = 5; n <= 10; n++) for (let seed = 1; seed <= 20; seed++) {
    const s = create(n, { pickMs: 1000, showMs: 100 }, seed);
    const rng = makeRng(seed);
    for (let r = 1; r <= 10; r++) {
      for (const id of rng.shuffle(s.pids)) {
        const a = bot(game.publicView(s), game.playerView(s, id), id, rng);
        assert.ok(a && action(s, id, a).ok);
        assert.equal(bot(game.publicView(s), game.playerView(s, id), id, rng), null);
      }
      assert.equal(s.phase, 'show');
      tick(s);
    }
    const result = game.getResult(s);
    assert.deepEqual(result.rankings.map((r) => r.rank), people(n).map((_, i) => i + 1));
    assert.deepEqual(result, game.getResult(clone(s)));
    assert.deepEqual(result.eliminated, []);
    assert.deepEqual(result.rewards, []);
    assert.ok(game.publicView(s).final.table.every((r) => r.valid === 10));
  }
});

test('최저가 시장 · 공용 화면과 폰 재시작 뒤 확정 복원, 관전 보호, 연습 상대 10명 완주', async () => {
  const id = game.meta.id;
  const w = new World({ seed: 117, cfg: { games: { [id]: { pickMs: 12000, showMs: 2400, countMs: 500 } } } });
  await w.openRoom();
  for (let i = 0; i < 11; i++) await w.addPhone('참가자' + (i + 1));
  await w.idle();
  const cmd = (name, payload) => assert.ok(w.cmd(name, payload).ok, name);
  cmd('setup.open');
  cmd('setup.game', { id });
  cmd('setup.none');
  for (const { uid } of w.phones.slice(0, 10)) cmd('setup.toggle', { uid });
  assert.ok((await w.readyCommand('setup.rules')).ok);
  cmd('rules.start');
  await w.idle(900);
  const first = w.phones[0];
  first.session.sendGame({ t: 'pick', r: 1, market: 2, price: 12 });
  await w.idle(1800);
  assert.deepEqual(w.rawPrivate(first.uid).view.mine, { market: 2, price: 12 });
  assert.equal(w.rawPrivate(w.phones[10].uid).view, null);
  assert.doesNotMatch(JSON.stringify(w.rawPublic().game.view), /"price":12/);
  await w.bootHost({ freshConn: true });
  await w.bootPhone(first);
  await w.idle(2600);
  assert.deepEqual(first.session.priv.view.mine, { market: 2, price: 12 });
  const bots = w.phones.map((p, i) => new PracticeBot({ session: p.session, rng: makeRng(i + 1), speed: 0.08 }));
  for (let k = 0; k < 1500 && w.s.phase === 'play'; k++) {
    await w.sim.advance(150);
    bots.forEach((b, i) => b.tick(w.phones[i].conn.serverNow()));
  }
  await w.idle();
  assert.equal(w.s.phase, 'result');
  assert.deepEqual(w.mismatches(), []);
  assert.equal(w.s.result.res.rankings.length, 10);
  assert.equal(w.s.game.st.hist.length, 10);
  assert.ok(w.s.game.st.hist.every((h) => h.offers.filter(Boolean).length === 10));
});

test('최저가 시장은 자리 번호가 아닌 첫 번째부터 세 번째 시장까지 순서로 말한다', () => {
  const markets = [{ n: 2, low: 4 }, { n: 0 }, { n: 7, low: 10 }];
  const text = view.announce({ phase: 'show', round: 2, last: { markets } }).text;
  assert.match(text, /첫 번째 시장은 최저가 4.*두 번째 시장은 거래가 없습니다.*세 번째 시장은 최저가 10/);
  assert.doesNotMatch(text, /번 시장/);
});
