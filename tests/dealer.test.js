import { UNIT } from '../games/two-thirds.logic.js';
import test from 'node:test';
import { CONFIG } from '../config.js';
import assert from 'node:assert/strict';
import { World } from './helpers/world.js';
import { BOTS } from '../core/bots.js';
import { GAMES } from '../core/registry.js';
import { problemWith } from '../core/engine.js';
import { defaultPlan, savedOf } from '../core/day-plan.js';
import { seats, candidates, progression, prisonOut } from '../core/dealer.js';
import { preview, narration, resultLine, resultBanner, resumePreview } from '../ui/dealer-view.js';

async function lobby(n = 8, seed = 731) {
  const w = new World({ seed });
  await w.openRoom();
  for (let i = 0; i < n; i++) await w.addPhone('연습' + (i + 1));
  await w.idle(3000);
  assert.ok(w.cmd('plan.save', { plan: savedOf(defaultPlan(n)) }).ok);
  return w;
}

async function play(w) {
  const { gameId: id, picked: uids } = w.s.setup;
  assert.ok(w.cmd('rules.start').ok, id);
  await w.idle(1200);   // 갬빗 거래 마감 전에 도착한 입력을 먼저 반영
  assert.equal(w.s.phase, 'play');
  const capMs = 6 * 3600e3;
  const bot = BOTS[id];
  const began = w.sim.now;
  while (w.s.phase === 'play') {
    assert.ok(w.sim.now - began < capMs, `${id}: 가상 시간 안에 끝나지 않았습니다`);
    await w.sim.advance(150 + w.rng.int(600));
    for (const uid of uids) {
      const phone = w.phone(uid);
      const s = phone.session;
      if (!s.pub || !s.pub.game || s.pub.game.id !== id || s.pub.phase !== 'play' || w.rng.next() < 0.4) continue;
      const action = bot(s.pub.game.view, s.priv && s.priv.view, uid, w.rng, phone.conn.serverNow());
      if (action) s.sendGame(action);
    }
  }
  await w.idle(5000);
  assert.equal(w.s.phase, 'result');
  assert.deepEqual(w.log, [], '엔진 오류 기록');
  return w.s.result.res;
}

test('저장한 8명 계획을 추첨부터 우승까지 이어서 진행한다. 명단 잠금, 복구, 결과 정지, 중복 입력 포함', async () => {
  const w = await lobby();
  assert.equal(w.s.eve, null);
  await w.readyCommand('dealer.start');
  await w.idle(800);
  const order = [...w.s.dealer.order];
  const token = { serial: w.s.dealer.serial };
  assert.equal(order.length, 6);
  assert.equal(w.pub.setup.gameId, null);
  assert.equal(w.cmd('setup.none').ok, false);
  await w.bootHost({ freshConn: true });
  assert.deepEqual(w.s.dealer.order, order);
  assert.equal(w.s.rosterLock.members.length, 8);
  const sizes = [], outs = [];
  let breaks = 0;
  for (let i = 0; i < 12; i++) {
    await w.idle(9000);
    assert.equal(w.s.phase, 'rules', w.s.dealer?.issue);
    const step = w.s.dealer.step;
    if (step.kind === 'main' && i > 0) {
      const first = w.s.eve.log.find(e => e.k === 'game');
      assert.ok(!w.s.dealer.order.includes(first.id), '두 번째 메인 추첨에 첫 게임이 없어야 한다');
    }
    sizes.push(w.s.setup.picked.length);
    const res = await play(w);
    assert.ok(!w.s.dealer.issue, w.s.dealer.issue);
    outs.push(res.eliminated.length);
    if (i === 0) {
      assert.equal(w.s.dealer.next.kind, 'prison');
      assert.deepEqual(w.s.dealer.next.players, res.rankings.slice(4).map(r => r.ids[0]));
      assert.ok(!w.cmd('dealer.advance', token).ok);
      const key = { serial: w.s.dealer.serial };
      assert.ok(w.cmd('dealer.hold', key).ok);
      await w.idle(25000);
      assert.equal(w.s.phase, 'result');
      assert.ok(w.cmd('dealer.hold', key).ok);
    }
    if (step.kind === 'final') {
      assert.ok(w.s.dealer.champion);
      await w.idle(17000);
      assert.equal(w.s.phase, 'lobby');
      assert.ok(w.pub.eve.card);
      break;
    }
    if (w.s.dealer.rest) {
      breaks++;
      const { rest, until, serial } = w.s.dealer;
      assert.equal(until - rest.at, 180000);
      assert.deepEqual(rest.players, w.engine.aliveIds());
      assert.ok(!w.cmd('dealer.hold', { serial }).ok);
      await w.idle(until - w.sim.now - 500);
      assert.ok(w.s.dealer.rest);
      await w.idle(2500);
    } else await w.idle(17000);
    assert.equal(w.s.phase, 'setup');
  }
  assert.equal(breaks, 1);
  assert.deepEqual(sizes, [8, 4, 3, 6, 2, 4, 3, 2]);
  assert.deepEqual(outs, [0, 1, 1, 1, 1, 0, 2, 1]);
  assert.equal(w.engine.aliveIds().length, 1);
});

test('추첨 조건은 역할, 참가자 수, 이번 게임의 탈락 인원을 같이 검사한다', () => {
  const pick = (kind, n, left) => candidates(GAMES, { kind, players: Array(n), left }, problemWith);
  assert.deepEqual(pick('prison', 3, 2), ['gradation']);
  assert.deepEqual(pick('prison', 6, 2), ['russian-roulette']);
  assert.ok(!pick('prison', 3, 1).includes('gradation'));
  assert.ok(!pick('main', 6).includes('heavy13'));
  assert.ok(pick('main', 7).includes('heavy13'));
  assert.deepEqual(pick('prison', 4, 4), []);
  assert.equal(pick('main', 20).length, 3);
  assert.deepEqual(pick('semi', 4), ['hit-stay']);
});

test('동점·빠진 사람·순위 누락이면 하위 명단을 추측하지 않는다. 결승 2선승은 1패 탈락을 막는다', () => {
  const ids = 'ABCDEFGH'.split(''), p = defaultPlan(8);
  const rank = ids.map((id,i) => ({ rank: i + 1, ids: [id] }));
  const first = seats(p, 0, ids);
  assert.ok(progression(p, first, { rankings: rank.slice(0,7) }, ids).issue);
  rank[4].rank = 4;
  assert.ok(progression(p, first, { rankings: rank }, ids).issue);
  assert.ok(progression(p, first, { rankings: rank, unranked: [{ ids: ['A'] }] }, ids).issue);
  const alive = ['A','B'];
  const final = seats({ ...p, final: 'bo3' }, p.rounds.length, alive);
  const firstWin = progression(p, final, { eliminated: ['B'] }, alive, 'black-white');
  assert.deepEqual(firstWin.out, []);
  assert.ok(!candidates(GAMES, firstWin.next, problemWith).includes('black-white'));
  assert.equal(progression(p, firstWin.next, { eliminated: ['B'] }, alive, 'hexagon').champion, 'A');
});

test('공용 화면은 순서와 실제 남은 초를 읽고, 공동 1위를 한 사람에게 주지 않는다', () => {
  assert.equal(narration('lone-number', { phase: 'show', until: 24000 }, '2판, 결과입니다.', 4000), '두 번째 판, 결과입니다. 다음 판까지 20초입니다.');
  assert.match(narration('trust-pairs', { phase: 'pick' }, '12판, 새 짝을 찾으세요.', 0), /^열두 번째 판/);
  const rows = ['a', 'b'].map(id => ({ ids: [id], rank: 1 }));
  assert.doesNotMatch(resultLine({ result: { res: { rankings: rows } } }, id => id).win, /1위/);
});

test('첫 판 전 자유 상의는 다 준비해도 유지되고, 읽기 중복·재접속 뒤에도 한 번만 끝난다', async () => {
  const w = await lobby();
  w.cfg.games = CONFIG.games;
  w.engine.gameCfg = CONFIG.games;
  w.cmd('setup.open');
  w.cmd('setup.game', { id: 'price-market' });
  await w.readyCommand('setup.rules');
  const { g, n } = w.pub.rules;
  assert.equal(w.pub.rules.talkMs, 120000);
  assert.equal(w.pub.rules.talkUntil, undefined);
  assert.ok(w.cmd('rules.read', { n }).ok);
  const until = w.pub.rules.talkUntil;
  for (const p of w.phones) p.session.send('rulesOk', { on: true, g });
  await w.idle(5000);
  assert.equal(w.pub.rules.ok.length, 8);
  assert.equal(w.s.phase, 'rules');
  assert.ok(w.cmd('rules.read', { n }).ok);
  assert.equal(w.pub.rules.talkUntil, until);
  await w.bootHost({ freshConn: true });
  await w.idle(2000);
  assert.equal(w.pub.rules.talkUntil, until);
  await w.idle(until - w.sim.now - 200);
  assert.equal(w.s.phase, 'rules');
  await w.idle(1500);
  assert.equal(w.s.phase, 'play');
  assert.equal(w.s.game.id, 'price-market');
  assert.equal(w.s.game.st.round, 1);
});

test('여러 명 데스매치는 한 쌍씩, 준결승이면 이긴 사람끼리 다시 만나 한 자리만 남긴다', () => {
  for (const n of [20, 6]) {
    const p = defaultPlan(n);
    const i = p.rounds.findIndex(r => r.kind === 'death' && r.m > 2);
    const r = p.rounds[i];
    let alive = Array.from({ length: r.x }, (_, k) => 'P' + k);
    const rankings = alive.map((id,j) => ({ rank: j + 1, ids: [id] }));
    let move = progression(p, seats(p, i, alive), { rankings }, alive, 'lone-number', ids => [...ids].reverse());
    alive = alive.filter(id => !move.out.includes(id));
    const played = [];
    for (let j = 0; j < r.e; j++) {
      const match = move.next;
      assert.equal(match.kind, 'death');
      assert.equal(match.players.length, 2);
      played.push(...match.players);
      const loser = match.players[1];
      move = progression(p, match, { eliminated: [loser] }, alive, 'black-white');
      alive = alive.filter(id => id !== loser);
    }
    assert.equal(alive.length, r.x - r.k);
    assert.equal(new Set(played).size, r.m);
    assert.equal(move.next.kind, r.semi ? 'final' : 'main');
  }
});

test('추첨 전 예고는 감옥동과 탈락 인원을 구분하고 직접 진행해야 하는 구간을 알린다', () => {
  const view = (...args) => preview(savedOf(defaultPlan(...args)), problemWith);
  assert.match(view(8), /하위 4명 감옥동행 · 총 2명 탈락.*\s*.*후보 6개/);
  for (let n = 5; n <= 20; n++) assert.doesNotMatch(view(n), /직접 진행/, String(n));
  assert.doesNotMatch(view(17, 8, { after: 5, count: 2 }), /패자부활전부터는.*직접 진행/);
  assert.match(view(8, 1), /1라운드에 자동 추첨할 수 없는 대진/);
});

test('다른 후보가 남아 있으면 오늘 한 게임은 다시 안 뽑힘. 전부 했으면 최소 횟수끼리만 추첨한다', () => {
  const game = id => ({ k: 'game', id });
  const pick = (kind, n, log, left, used) =>
    candidates(GAMES, { kind, players: Array(n), left, used }, problemWith, log);
  for (const [kind, n, left] of [['main', 6], ['prison', 4, 1], ['death', 2]]) {
    const all = pick(kind, n, [], left);
    assert.ok(all.length > 2);
    const log = [game(all[0]), { k: 'out', id: all[1] }, { k: 'in', id: all[2] }];
    assert.deepEqual(pick(kind, n, log, left), all.slice(1));
    assert.deepEqual(pick(kind, n, log.concat(all.map(game)), left), all.slice(1));
    assert.deepEqual(pick(kind, n, [], left), all);
  }
  const market = [game('price-market')];
  assert.ok(pick('main', 6, []).includes('price-market'));
  assert.ok(!pick('main', 6, market).includes('price-market'));
  const plan = savedOf(defaultPlan(8));
  assert.match(preview(plan, problemWith), /최저가 시장/);
  assert.doesNotMatch(preview(plan, problemWith, market), /최저가 시장/);
  // 한 번에 두 명을 탈락시킬 종목을 이미 썼다면 한 명씩 두 경기 가능한 후보를 쓴다.
  assert.deepEqual(pick('prison', 6, [game('russian-roulette')], 2), ['heavy13', 'time-auction']);
  assert.deepEqual(pick('prison', 3, [game('gradation')], 2), ['gradation']);
  const finals = pick('final', 2, []);
  assert.deepEqual(pick('final', 2, [game(finals[1])], undefined, [finals[0]]), finals.slice(1));
});

test('감옥동·데스매치 결과는 확정된 탈락자를 먼저 알리고 결승에서는 우승자를 알린다', () => {
  const result = { res: { rankings: [{ rank: 1, ids: ['A'] }], eliminated: ['B', 'C'] } };
  const line = dealer => resultLine({ dealer, result }, id => '참가자' + id).win;
  for (const kind of ['death', 'prison']) {
    const dealer = { step: { kind }, issue: '다음 대진 확인' };
    assert.match(line(dealer), /참가자B, 참가자C 님이 탈락/);
    assert.doesNotMatch(line(dealer), /1위/);
  }
  assert.match(line({ step: { kind: 'final' }, champion: 'A' }), /우승자는 참가자A/);
  result.res.eliminated = [];
  assert.doesNotMatch(line({ step: { kind: 'death' }, issue: '판정 확인' }), /탈락/);
});

// 여덟 명이 겨루고 한 명은 관전한다. 대기실의 준비와 상의를 마친 뒤의 준비는 별개다.
async function allianceRoom() {
  const w = await lobby(9);
  w.cfg.games = w.engine.gameCfg = CONFIG.games;
  assert.ok(w.cmd('setup.open').ok);
  assert.ok(w.cmd('setup.game', { id: 'two-thirds' }).ok);
  assert.ok(w.cmd('setup.none').ok);
  for (const { uid } of w.phones.slice(0, 8)) assert.ok(w.cmd('setup.toggle', { uid }).ok);
  assert.ok((await w.readyCommand('setup.rules')).ok);
  const { g, n } = w.pub.rules;
  assert.equal(w.pub.rules.talkMs, 300000);
  assert.equal(w.pub.rules.talkAllReady, true);
  const ready = (i, on = true, key = g) => w.phones[i].session.send('rulesOk', { on, g: key });
  ready(0); // 설명 중에 들어온 준비를 상의 종료로 세지 않는다.
  await w.idle(1200);
  assert.deepEqual(w.pub.rules.ok, []);
  const before = w.engine.conn.serverNow();
  assert.ok(w.cmd('rules.read', { n }).ok);
  const until = w.pub.rules.talkUntil;
  assert.equal(until, before + 300000);
  assert.equal(w.pub.rules.talkMs, undefined);
  return { w, ready, until, g };
}

test('평균의 3분의 2 · 전원 준비로만 5분 전 시작, 관전·취소·지난 안내·새로고침 처리', async () => {
  const { w, ready, until, g } = await allianceRoom();
  for (let i = 0; i < 7; i++) ready(i);
  ready(8);
  ready(7, true, g - 1);
  await w.idle(125000);
  assert.equal(w.pub.rules.ok.length, 7);
  ready(0, false);
  await w.idle(1100);
  ready(7);
  await w.idle(1500);
  assert.equal(w.pub.rules.ok.length, 7);
  assert.ok(!w.pub.rules.ok.includes(w.phones[0].uid));
  await w.bootHost({ freshConn: true });
  await w.idle(2200);
  assert.equal(w.pub.rules.talkUntil, until);
  assert.equal(w.phones[0].session.pub.rules.talkAllReady, true);
  assert.ok(w.cmd('rules.reread').ok);
  ready(0);
  await w.idle(1200);
  assert.equal(w.pub.rules.ok.length, 8);
  assert.ok(w.cmd('rules.read', { n: w.pub.rules.n }).ok);
  await w.idle(1000);
  assert.equal(w.pub.phase, 'play');
  assert.ok(w.sim.now < until);
  assert.equal(w.pub.game.players.length, 8);
  assert.equal(w.s.game.st.cfg.pickMs, 150000);
  assert.equal(w.s.game.st.cfg.rounds, 8);
});

test('평균의 3분의 2 · 5분 뒤에는 과반 기준을 유지하고 절반이면 기다린다', async () => {
  for (const count of [4, 5]) {
    const { w, ready, until } = await allianceRoom();
    for (let i = 0; i < count; i++) ready(i);
    await w.idle(until - w.sim.now - 150);
    assert.equal(w.pub.phase, 'rules');
    await w.idle(1500);
    if (count === 4) {
      assert.equal(w.pub.phase, 'rules');
      assert.equal(w.pub.rules.talkUntil, undefined);
      assert.equal(w.pub.rules.talkAllReady, undefined);
      ready(4);
      await w.idle(1200);
    }
    assert.equal(w.pub.phase, 'play');
  }
});

test('평균의 3분의 2 · 8명 전원 준비도 끊긴 참가자가 돌아와야 조기 시작한다', async () => {
  const { w, ready, until } = await allianceRoom();
  for (let i = 0; i < 7; i++) ready(i);
  await w.idle(1500);
  w.phones[1].conn.setOffline(true);
  await w.idle(1500);
  assert.equal(w.pub.wait, null);
  ready(7);
  await w.idle(1500);
  assert.equal(w.pub.rules.ok.length, 8);
  w.phones[1].conn.setOffline(false);
  await w.idle(6000);
  assert.equal(w.pub.phase, 'play');
  assert.ok(w.sim.now < until);
});

test('상의 중 끊겨도 공용 시계를 보존하고 마감 후 1분만 기다린다', async () => {
  const { w, ready, until } = await allianceRoom();
  const absent = w.phones[7];
  absent.conn.setOffline(true);
  for (let i = 0; i < 4; i++) ready(i);
  await w.idle(131000);
  assert.equal(w.pub.wait, null);
  assert.equal(w.pub.rules.talkUntil, until);
  await w.bootHost({ freshConn: true });
  await w.idle(2000);
  assert.equal(w.pub.rules.talkUntil, until);
  await w.idle(until - w.engine.conn.serverNow() + 1000);
  assert.equal(w.pub.wait.count, 1);
  const end = w.pub.wait.until;
  assert.equal(end - w.s.rules.wait.at, 60000);
  await w.idle(25000);
  await w.bootHost({ freshConn: true });
  await w.idle(2000);
  assert.equal(w.pub.wait.until, end);
  await w.idle(end - w.engine.conn.serverNow() - 500);
  assert.equal(w.pub.phase, 'rules');
  await w.idle(5500);
  assert.equal(w.pub.phase, 'play');
  assert.equal(w.s.game.players.length, 8);
  assert.equal(w.s.paused, null);
  assert.equal(w.s.game.waited, 0);
  assert.equal(w.pub.game.absentAtStart, undefined);
  await w.idle(w.s.game.st.until - w.engine.conn.serverNow() + 1500);
  assert.equal(w.s.game.st.dist[absent.uid], 101 * UNIT);
  absent.conn.setOffline(false);
  await w.idle(3000);
  assert.equal(w.s.game.absentAtStart, undefined);
});

test('끊긴 참가자의 준비는 한도 뒤 과반에 넣지 않고 재선택 없이 남은 사람이 준비한다', async () => {
  const { w, ready } = await allianceRoom();
  for (let i = 0; i < 4; i++) ready(i);
  await w.idle(2000);
  w.phones[0].conn.setOffline(true);
  await w.idle(362000);
  assert.equal(w.pub.phase, 'rules');
  assert.equal(w.pub.wait, null);
  assert.ok(w.pub.rules.waitExpired);
  ready(4);
  await w.idle(4000);
  assert.equal(w.pub.phase, 'play');
  assert.equal(w.s.game.players.length, 8);
  assert.equal(w.s.paused, null);
});

test('2분 상의도 설명 중에는 세지 않고 다시 읽기 중 마감돼도 시계를 늘리지 않는다', async () => {
  const w = await lobby();
  w.cfg.games = w.engine.gameCfg = CONFIG.games;
  assert.ok(w.cmd('setup.open').ok);
  assert.ok(w.cmd('setup.game', { id: 'price-market' }).ok);
  assert.ok((await w.readyCommand('setup.rules')).ok);
  w.phones[7].conn.setOffline(true);
  await w.idle(125000);
  assert.equal(w.pub.wait, null);
  const { g, n } = w.pub.rules;
  assert.ok(w.cmd('rules.read', { n }).ok);
  const until = w.pub.rules.talkUntil;
  for (const p of w.phones.slice(0, 5)) p.session.send('rulesOk', { on: true, g });
  await w.idle(108000);
  assert.equal(w.pub.wait, null);
  assert.ok(w.cmd('rules.reread').ok);
  await w.idle(until - w.engine.conn.serverNow() + 2000);
  assert.equal(w.pub.wait.count, 1);
  await w.idle(61000);
  assert.equal(w.pub.wait, null);
  assert.equal(w.pub.phase, 'rules');
  assert.ok(w.cmd('rules.read', { n: w.pub.rules.n }).ok);
  await w.idle(3000);
  assert.equal(w.pub.phase, 'play');
  assert.equal(w.pub.paused, false);
});

const rankedRows = (people, ranks) => people.map((id, i) => ({ ids: [id], rank: ranks[i] }));

test('시간 경매 공동 순위는 묶음 경계만 검사하고 수동 진행과 같은 갬빗을 정산한다', async () => {
  const { newWallet, walletResult, autoSettle } = await import('../core/gambit.js');
  const p = defaultPlan(8), ids = [...'ABCDEF'], step = seats(p, 1, ids);
  for (const [ranks, paid] of [
    [[1,2,2,4,5,6], { A: 2 }],       // 공동 2위는 보상 경계에 걸리지만 두 사람 모두 통과
    [[1,2,2,4,4,6], { A: 2 }],       // 8명 추첨 3: 공동 4위 둘 모두 데스매치
    [[1,1,3,4,5,6], { A: 1, B: 1 }],
    [[1,2,3,4,4,6], { A: 2, B: 1 }]
  ]) {
    const rankings = rankedRows(ids, ranks);
    const move = progression(p, step, { rankings }, ids);
    assert.deepEqual(move.out, ['F']);
    assert.deepEqual(move.next.players, ['D','E']);
    const run = out => {
      const s = { gb: newWallet(ids), game: { role: 'main', players: ids }, result: { res: { rankings } } };
      walletResult(s, 1, out, []);
      autoSettle(s, ids.slice(0, 5), 2);
      return s.gb.log.at(-1).paid;
    };
    assert.deepEqual(run(move.out), run([]));
    assert.deepEqual(run(move.out), paid);
    assert.deepEqual(rankings, rankedRows(ids, ranks));
  }
});

test('공동 3위 통과 경계, 공동 5위 바로 탈락 경계, 준결승 공동 1위는 판정 보류', () => {
  const p = defaultPlan(8), ids = [...'ABCDEF'];
  for (const [ranks, pending] of [
    [[1,2,3,3,5,6], '라운드 통과'], [[1,2,3,4,5,5], '바로 탈락'], [[1,1,3,4], '결승 직행']
  ]) {
    const players = ids.slice(0, ranks.length);
    const move = progression(p, seats(p, players.length === 4 ? 2 : 1, players),
      { rankings: rankedRows(players, ranks) }, players);
    assert.ok(move.issue && !move.out && !move.next);
    assert.deepEqual(move.ties[0].pending, [pending]);
  }
  const semi = seats(p, 2, ids.slice(0,4));
  assert.deepEqual(progression(p, semi, {rankings: [{ids:['A'],rank:1},{ids:['B','C'],rank:2},{ids:['D'],rank:4}]},
    semi.players).next.players, ['B','C','D']);
  for (const bad of [rankedRows([...'ABCCEF'], [1,2,3,4,5,6]), rankedRows(ids, [1,2,2,3,4,5])])
    assert.ok(progression(p, seats(p, 1, ids), { rankings: bad }, ids).issue);
});

test('첫 결과에서 공용 호명과 폰의 통과·탈락 매치·즉시 탈락·관전 안내를 구분한다', () => {
  const players = [...'ABCDEF'], p = defaultPlan(8), step = seats(p, 1, players);
  const rankings = rankedRows(players, [1,2,2,4,4,6]);
  const move = progression(p, step, { rankings }, players);
  const pub = { result: { res: { rankings, eliminated: move.out } }, dealer: { step, ...move } };
  const view = me => resultBanner(pub, { name:id => '<'+id+'>', me });
  assert.match(view(null), /&lt;F&gt; 님은 여기서 탈락/);
  assert.match(view('A'), /이번 라운드 통과/);
  assert.match(view('D'), /다음 게임에 참가/);
  assert.match(view('F'), /탈락했어요/);
  assert.match(view('X'), /관전/);
});

test('이어 가기: 결과마다 대기실로 나가도 감옥동·데스매치·결승 승수와 사용 종목, 장부가 보존된다', async () => {
  const w = await lobby();
  assert.ok(w.cmd('plan.save', {plan: savedOf(defaultPlan(8,null,null,null,'bo3'))}).ok);
  await w.readyCommand('dealer.start');
  const seen = new Set();
  for (let i=0; i<14; i++) {
    await w.idle(9000);
    assert.equal(w.s.phase, 'rules');
    await play(w);
    const { next, champion, issue } = w.s.dealer;
    assert.ok(!issue, issue);
    if (champion) {
      assert.equal(w.s.eve.resume, undefined);
      assert.ok(seen.has('prison') && seen.has('death') && seen.has('final') && seen.has('승수'));
      return;
    }
    const log = structuredClone(w.s.eve.log), wallet = structuredClone(w.s.gb.bal);
    assert.ok(w.cmd('result.close').ok);
    await w.idle(1000);
    await w.bootHost({freshConn:true});
    await w.idle(1500);
    const resume = w.engine.dealerResume();
    assert.deepEqual(resume.step, next);
    assert.equal(w.pub.eve.resume, undefined);
    assert.match(resumePreview(resume, id=>id), /이번 대진/);
    seen.add(next.kind);
    if (next.wins?.some(Boolean)) {
      seen.add('승수');
      for (const id of next.used) assert.ok(!resume.ids.includes(id));
    }
    const key = {serial:resume.serial};
    assert.ok(!w.cmd('dealer.start').ok);
    assert.ok(w.cmd('dealer.resume', key).ok);
    assert.ok(!w.cmd('dealer.resume', key).ok);
    assert.deepEqual(w.s.dealer.step, next);
    assert.deepEqual(w.s.eve.log, log);
    assert.deepEqual(w.s.gb.bal, wallet);
    const order = [...w.s.dealer.order];
    assert.ok(w.cmd('setup.close').ok);
    assert.ok(!w.cmd('dealer.resume', key).ok);
    assert.ok(w.cmd('dealer.resume',{serial:w.engine.dealerResume().serial}).ok);
    assert.deepEqual(w.s.dealer.order,order);
  }
  assert.fail('결승이 끝나지 않음');
});

test('저장한 틀, 마지막 경기, 같은 인원 다른 명단, 탈락 후 수동 복귀는 이어 가기 거부', async () => {
  const w = await lobby();
  await w.readyCommand('dealer.start');
  await w.idle(9000);
  await play(w);
  assert.ok(w.cmd('result.close').ok);
  const key = {serial:w.engine.dealerResume().serial};
  const denied = pattern => {
    assert.match(w.engine.dealerResume().issue, pattern);
    assert.equal(w.cmd('dealer.resume', key).ok, false);
    assert.equal(w.s.phase, 'lobby');
  };
  w.s.plan.final = 'bo3';
  denied(/틀/);
  w.s.plan.final = 'one';
  const last = w.s.eve.log.at(-1);
  last.at++;
  denied(/마지막/);
  last.at--;
  const old = w.s.eve.resume.alive[0];
  w.s.eve.resume.alive[0] = 'unknown';
  denied(/참가자/);
  w.s.eve.resume.alive[0] = old;
  assert.ok(w.cmd('eve.out',{uid:old}).ok);
  assert.ok(w.cmd('eve.in',{uid:old}).ok);
  denied(/마지막/);
  assert.ok(w.cmd('eve.end').ok);
  assert.equal(w.engine.dealerResume(), null);
});

test('통과 경계 동점은 원 순위를 보존하고 재개 뒤 실제 네모 2승으로 다음 대진 확정', async () => {
  const w = await lobby();
  await w.readyCommand('dealer.start');
  await w.idle(9000);
  assert.ok(w.cmd('rules.start').ok);
  await w.idle(1200);
  const { players, round } = w.s.dealer.step;
  const pass = round.x - round.d - round.m;
  const tied = players.slice(pass - 1, pass + 1);
  const rankings = rankedRows(players, players.map((_, i) => i === pass ? pass : i + 1));
  const logic = w.engine.logic();
  w.engine.logic = () => ({ ...logic, isOver: () => true, getResult: () => ({ rankings }) });
  w.engine.afterStep(w.sim.now);
  delete w.engine.logic;
  assert.equal(w.s.dealer.next.kind, 'tiebreak');
  assert.deepEqual(w.s.dealer.next.players, tied);
  assert.deepEqual(w.s.eve.log.at(-1).out, []);
  const ranks = structuredClone(w.s.eve.log.at(-1).ranks), pending = structuredClone(w.s.gb.pend);
  assert.ok(w.cmd('result.close').ok);
  await w.idle(1200);
  await w.bootHost({freshConn:true});
  const resume = w.engine.dealerResume();
  assert.equal(resume.step.kind, 'tiebreak');
  assert.ok(w.cmd('dealer.resume', { serial: resume.serial }).ok);
  await w.idle(5000);
  assert.equal(w.s.game.role,'tiebreak');
  assert.deepEqual(w.s.game.players,tied);
  const answer = async uid => {
    const st = w.s.game.st;
    assert.equal(st.phase,'q');
    w.phone(uid).session.sendGame({t:'answer',q:st.qi,n:st.q.answer});
    await w.idle(1000);
  };
  assert.equal(w.engine.buildPrivate(tied[1]).gbAvailable,null);
  await answer(tied[1]);
  await w.idle(8500);
  await w.bootHost({freshConn:true}); await w.idle(1000);
  await answer(tied[1]);
  assert.equal(w.s.phase,'result');
  assert.equal(w.s.eve.games,1);
  assert.deepEqual(w.s.eve.log.at(-1).ranks,ranks);
  assert.deepEqual(w.s.eve.log.at(-1).tiebreak[0].winners,[tied[1]]);
  assert.deepEqual(w.s.gb.pend,pending);
  assert.ok(w.s.dealer.next.players.includes(tied[0]));
  assert.ok(!w.s.dealer.next.players.includes(tied[1]));
  assert.deepEqual(w.log,[]);
});

test('손 탈락 뒤 새 생존자 틀을 저장하고 시작하면 기존 경기·갬빗·종목 기록을 유지한다', async () => {
  const w = await lobby();
  await w.readyCommand('dealer.start');
  await w.idle(9000);
  await play(w);
  assert.ok(w.cmd('result.close').ok);
  const {serial} = w.engine.dealerResume();
  const played = w.s.eve.log.at(-1).id;
  const lost = w.engine.aliveIds()[0];
  assert.ok(w.cmd('eve.out',{uid:lost}).ok);
  assert.ok(w.engine.dealerResume().issue.includes(w.s.roster[lost].name));
  assert.ok(!w.cmd('dealer.resume',{serial}).ok);
  assert.ok(!w.cmd('dealer.start').ok);
  assert.ok(w.cmd('plan.save',{plan:savedOf(defaultPlan(8))}).ok);
  assert.equal(w.engine.dealerRestartReady(),false);
  const n = w.engine.aliveIds().length;
  assert.ok(w.cmd('plan.save',{plan:savedOf(defaultPlan(n))}).ok);
  assert.equal(w.engine.dealerRestartReady(),true);
  // 저장 뒤 인원 재변경은 다시 저장해야 한다.
  assert.ok(w.cmd('eve.in',{uid:lost}).ok);
  assert.ok(!w.cmd('dealer.start').ok);
  assert.ok(w.cmd('eve.out',{uid:lost}).ok);
  assert.ok(!w.cmd('dealer.start').ok);
  assert.ok(w.cmd('plan.save',{plan:savedOf(defaultPlan(n))}).ok);
  const oldLog = structuredClone(w.s.eve.log), oldWallet = structuredClone(w.s.gb), out = structuredClone(w.s.eve.out);
  await w.idle(1200);
  await w.bootHost({freshConn:true});
  await w.idle(1500);
  assert.equal(w.engine.dealerRestartReady(),true);
  assert.ok(w.cmd('dealer.start').ok);
  assert.equal(w.s.dealer.step.index,0);
  assert.equal(w.s.dealer.step.players.length,n);
  assert.ok(!w.s.dealer.order.includes(played),'이미 한 메인 종목을 다시 추첨하지 않는다');
  assert.deepEqual(w.s.eve.log,oldLog);
  assert.deepEqual(w.s.eve.out,out);
  assert.deepEqual(w.s.gb.bal,oldWallet.bal);
  assert.deepEqual(w.s.gb.log,oldWallet.log);
  assert.equal(w.s.eve.resume.restart,undefined);
  assert.ok(!w.cmd('dealer.start').ok);
  assert.ok(w.cmd('setup.close').ok);
  assert.ok(w.engine.dealerResume().step);
  assert.ok(!w.cmd('dealer.resume',{serial}).ok);
  assert.ok(!w.cmd('dealer.start').ok);
});

test('틀만 바꿨다 원래대로 저장하면 유효한 이어 가기 우선, 탈락 기록을 종료했다 켜면 새 자동 추첨 가능', async () => {
  const w = await lobby();
  await w.readyCommand('dealer.start');
  assert.ok(w.cmd('setup.close').ok);
  const old = w.engine.dealerResume();
  assert.ok(w.cmd('plan.save',{plan:savedOf(defaultPlan(8,null,null,null,'bo3'))}).ok);
  assert.ok(w.engine.dealerRestartReady());
  assert.ok(w.cmd('plan.save',{plan:savedOf(defaultPlan(8))}).ok);
  assert.deepEqual(w.engine.dealerResume().step,old.step);
  assert.equal(w.engine.dealerRestartReady(),false);
  assert.ok(!w.cmd('dealer.start').ok);
  assert.ok(w.cmd('eve.end').ok);
  assert.equal(w.engine.dealerResume(),null);
  assert.ok((await w.readyCommand('eve.start')).ok);
  assert.equal(w.s.eve.resume,undefined);
  assert.ok(w.cmd('dealer.start').ok);
  assert.equal(w.s.dealer.step.index,0);
});

test('자동 진행은 설명 직후 5분을 한 번만 열고 전원 준비 또는 만료에 출발한다', async () => {
  for (const early of [false, true]) {
    const w = await lobby();
    await w.readyCommand('dealer.start');
    await w.idle(9000);
    const { n, g, talkMs } = w.pub.rules;
    assert.equal(talkMs, 300000);
    assert.equal(w.pub.rules.talkUntil, undefined);
    const send = p => p.session.send('rulesOk', { g, on: true });
    send(w.phones[0]);
    await w.idle(1200);
    assert.deepEqual(w.pub.rules.ok, []);
    assert.ok(w.cmd('rules.read', { n }).ok);
    await w.idle(1200);
    const end = w.pub.rules.talkUntil;
    assert.ok(end - w.sim.now > 298000 && end - w.sim.now <= 300000);
    assert.ok(w.cmd('rules.read', { n }).ok);
    assert.equal(w.pub.rules.talkUntil, end);
    if (early) {
      w.phones.slice(1).forEach(send);
      await w.idle(1200);
      assert.equal(w.pub.rules.ok.length, 7);
      send(w.phones[0]);
    } else {
      await w.idle(end - w.sim.now - 500);
      assert.equal(w.s.phase, 'rules');
    }
    await w.idle(2000);
    assert.equal(w.s.phase, 'play');
    if (early) assert.ok(w.sim.now < end);
  }
});

test('중간 휴식은 생존자만 준비한다. 복구·취소·늦은 입력 후에도 전원 완료 즉시 추첨한다', async () => {
  const w = await lobby();
  await w.readyCommand('dealer.start');
  await w.idle(800);
  await w.bootHost({ freshConn: true });
  for (let i = 0; i < 4; i++) {
    await w.idle(9000);
    await play(w);
    if (w.s.dealer.rest) break;
    await w.idle(17000);
  }
  const { serial, rest, until } = w.s.dealer;
  const [first, ...others] = rest.players;
  const out = w.phones.find(p => !rest.players.includes(p.uid)).uid;
  const send = (id, on = true, key = serial) => w.phone(id).session.send('breakReady', { on, serial: key });
  const banner = me => resultBanner(w.pub, { me, now: w.sim.now, name: id => id });
  assert.doesNotMatch(banner(out), /breakReady/);
  assert.match(banner(first), /breakReady/);
  send(out);
  send(first, true, serial - 1);
  await w.idle(1200);
  assert.deepEqual(w.pub.dealer.rest.ok, []);
  send(first);
  await w.idle(1200);
  await w.bootHost({ freshConn: true });
  await w.idle(1500);
  assert.equal(w.s.dealer.until, until);
  assert.deepEqual(w.s.dealer.rest.ok, [first]);
  send(first, false);
  await w.idle(1200);
  others.forEach(id => send(id));
  await w.idle(1200);
  assert.equal(w.s.dealer.rest.ok.length, others.length);
  send(first);
  await w.idle(1200);
  assert.ok(w.sim.now < until);
  assert.equal(w.s.phase, 'setup');
  assert.ok(w.s.eve.breakTaken);
});

test('17명 6라운드의 3R 뒤 부활 위치와 20명 5라운드 2명 복귀 시 준결승 충돌', async () => {
  const { planHtml } = await import('../ui/plan-view.js');
  const plan = defaultPlan(17, 6, null, null, 'one', true);
  assert.equal(plan.revive, null);
  const html = planHtml(plan);
  assert.match(html, /data-after="3"/);
  assert.doesNotMatch(html, /data-after="[45]"/);
  for (const count of [1, 2]) assert.equal(defaultPlan(17, 6, {after: 3, count}).rounds[3].revive, true);
  const twenty = defaultPlan(20, 5, {after: 3, count: 2});
  assert.equal(twenty.entries.at(-1), 6);
  assert.deepEqual(candidates(GAMES, {kind:'semi', players: Array(6)}, problemWith), []);
  assert.match(planHtml(twenty), /준결승 6명.*힛스테이/);
});

test('17명 6라운드 모의 결과: 세 번째 탈락 매치 뒤 부활 신청을 열고 첫 조와 휴식을 겹친다', async () => {
  const w = await lobby(17);
  const plan = defaultPlan(17, 6, { after: 3, count: 2 }, ['prison', 'death', 'death', 'death', 'death', 'death'], 'one', true);
  assert.ok(w.cmd('plan.save', {plan: savedOf(plan)}).ok);
  await w.readyCommand('dealer.start');
  // 종목별 승패는 시험용 고정 순위로 대체하고, 대진·정산·휴식은 실제 엔진으로 진행한다.
  for (let i = 0; i < 15; i++) {
    await w.idle(9000);
    assert.equal(w.s.phase, 'rules', w.s.dealer.issue);
    const { players, kind, round } = w.s.dealer.step;
    const { g, n } = w.pub.rules;
    assert.ok(w.cmd('rules.read', { n }).ok);
    await w.idle(1300);
    assert.equal(w.pub.rules.strategy, true);
    for (const uid of players) w.phone(uid).session.send('rulesOk', { g, on: true });
    await w.idle(1500);
    assert.equal(w.s.phase, 'play');
    const logic = w.engine.logic();
    const rankings = players.map((id, i) => ({rank: i + 1, ids: [id]}));
    const k = kind === 'main' ? 0 : kind === 'death' ? 1 : prisonOut(w.s.game.id, players.length);
    const eliminated = k ? players.slice(-k) : [];
    w.engine.logic = () => ({ ...logic, isOver: () => true, getResult: () => ({ rankings, eliminated }) });
    w.engine.afterStep(w.sim.now);
    delete w.engine.logic;
    const {issue, serial, next} = w.s.dealer;
    if (next?.kind === 'revive') {
      assert.equal(round.no, 3);
      assert.equal(kind, 'death');
      assert.ok(!w.s.dealer.rest);
      assert.equal(w.engine.aliveIds().length, 8);
      assert.ok(w.cmd('dealer.advance', {serial}).ok);
      await w.idle(1500);
      assert.equal(w.s.dealer.step.stage, 'enroll');
      const ids = w.s.dealer.step.eligible;
      assert.equal(ids.length,9);
      for (const uid of ids) w.phone(uid).session.send('revivalJoin', {serial:w.s.dealer.serial});
      await w.idle(62000);
      assert.equal(w.s.dealer.step.stage, 'brief');
      assert.deepEqual(w.s.dealer.step.groups.map(g=>g.players.length),[5,4]);
      await w.idle(62000);
      for (const uid of ids) w.phone(uid).session.send('revivalReady', {serial:w.s.dealer.serial,on:true});
      await w.idle(2500);
      assert.equal(w.s.phase,'play');
      assert.equal(w.s.game.role,'revival');
      assert.equal(w.s.game.st.cfg.rounds,7);
      assert.equal(w.s.eve.revivalRest.players.length,8);
      assert.equal(w.s.eve.breakTaken,true);
      return;
    }
    assert.ok(!issue, issue);
    assert.ok(w.cmd('dealer.advance', {serial}).ok);
  }
  assert.fail('3라운드 휴식이 열리지 않았습니다');
});

test('자동 진행의 작전 준비가 만료되고 연결 대기도 끝나면 준비 수와 무관하게 원래 명단으로 시작한다', async () => {
  const w = await lobby();
  await w.readyCommand('dealer.start');
  await w.idle(9000);
  const picked = [...w.s.setup.picked];
  const missing = picked[0];
  assert.ok(w.cmd('rules.read', { n: w.s.rules.n }).ok);
  await w.idle(1500);
  const end = w.s.rules.talkUntil;
  assert.ok(Number.isFinite(end));
  w.phone(missing).conn.setOffline(true);
  await w.idle(end - w.engine.conn.serverNow() - 500);
  assert.equal(w.s.phase, 'rules');
  assert.equal(w.s.rules.wait, undefined);
  await w.idle(1500);
  assert.equal(w.s.phase, 'rules');
  const wait = w.s.rules.wait;
  assert.ok(wait);
  assert.equal(wait.until - wait.at, CONFIG.engine.connectionWaitMs);
  assert.deepEqual(wait.missing, [missing]);
  await w.bootHost({ freshConn: true });
  await w.idle(1500);
  assert.equal(w.s.rules.wait.until, wait.until);
  assert.deepEqual(w.pub.rules.ok, []);
  await w.idle(wait.until - w.engine.conn.serverNow() - 500);
  assert.equal(w.s.phase, 'rules');
  await w.idle(1500);
  assert.equal(w.s.phase, 'play');
  assert.deepEqual(w.s.game.players, picked);
  assert.deepEqual(w.s.game.absentAtStart, [missing]);
  assert.equal(w.s.paused, null);
  assert.deepEqual(w.mismatches(), []);
});

for (const recover of [true, false]) test('자동 진행의 1대1에서 준비하지 않은 참가자가 ' + (recover ? '대기 중 복귀' : '대기 만료까지 미복귀') + '해도 시작한다', async () => {
  const w = await lobby();
  // 실제 첫 경기를 끝내고 다음 감옥동/데스매치 중 1대1인 대결까지 진행한다.
  await w.readyCommand('dealer.start');
  for (let i = 0; i < 5; i++) {
    await w.idle(9000);
    if (w.s.setup.picked.length === 2) break;
    await play(w);
    if (w.s.dealer.rest) {
      for (const uid of w.s.dealer.rest.players) w.phone(uid).session.send('breakReady', {serial:w.s.dealer.serial,on:true});
      await w.idle(2000);
    }
    await w.idle(17000);
  }
  assert.equal(w.s.phase, 'rules');
  const picked = [...w.s.setup.picked];
  assert.equal(picked.length, 2);
  assert.ok(w.cmd('rules.read', { n: w.s.rules.n }).ok);
  await w.idle(1500);
  const end = w.s.rules.talkUntil;
  assert.ok(Number.isFinite(end));
  w.phone(picked[0]).conn.setOffline(true);
  await w.idle(end - w.engine.conn.serverNow() + 1000);
  assert.ok(w.s.rules.wait);
  const until = w.s.rules.wait.until;
  if (recover) {
    w.phone(picked[0]).conn.setOffline(false);
    await w.idle(6000);
    assert.ok(w.engine.conn.serverNow() < until);
  } else {
    await w.idle(until - w.engine.conn.serverNow() - 500);
    assert.equal(w.s.phase, 'rules');
    await w.idle(1500);
  }
  assert.equal(w.s.phase, 'play');
  assert.deepEqual(w.s.game.players, picked);
  assert.deepEqual(w.s.game.absentAtStart, recover ? undefined : [picked[0]]);
  assert.equal(w.s.paused, null);
});

async function strategyWorld(duel = false) {
  const w = await lobby();
  await w.readyCommand('dealer.start');
  for (let i = 0; i < 5; i++) {
    await w.idle(9000);
    if (!duel || w.s.setup.picked.length === 2) break;
    await play(w);
    if (w.s.dealer.rest) {
      for (const uid of w.s.dealer.rest.players) w.phone(uid).session.send('breakReady', { serial: w.s.dealer.serial, on: true });
      await w.idle(2000);
    }
    await w.idle(17000);
  }
  assert.equal(w.s.phase, 'rules');
  const picked = [...w.s.setup.picked];
  assert.equal(picked.length, duel ? 2 : 8);
  const g = w.s.rules.g;
  const send = (uid, on = true) => w.phone(uid).session.send('rulesOk', { g, on });
  assert.ok(w.cmd('rules.read', { n: w.s.rules.n }).ok);
  await w.idle(1500);
  return { w, picked, send, end: w.s.rules.talkUntil };
}

test('#262: 8명 중 6명만 준비, 취소 후 재준비 및 추가 단절·공용 복구 뒤에도 처음 1분으로만 기다린다', async () => {
  const { w, picked, send, end } = await strategyWorld();
  const [missing, extra, ...six] = picked;
  w.phone(missing).conn.setOffline(true);
  await w.idle(1800);
  six.forEach(uid => send(uid));
  await w.idle(1600);
  assert.equal(w.s.rules.talkUntil, end);
  assert.equal(w.s.rules.wait, undefined);
  send(six[0], false);
  send(extra);
  await w.idle(1800);
  assert.equal(w.s.rules.talkUntil, end);
  assert.equal(w.s.rules.wait, undefined);
  send(six[0]);
  await w.idle(1500);
  assert.equal(w.s.rules.talkUntil, undefined);
  const wait = { ...w.s.rules.wait };
  assert.equal(wait.earlyStrategy, true);
  assert.equal(wait.until - wait.at, CONFIG.engine.connectionWaitMs);
  assert.ok(wait.until < end);
  assert.deepEqual(wait.missing, [missing]);
  assert.equal(w.pub.wait.earlyStrategy, true);
  assert.deepEqual(Object.keys(w.pub.wait).sort(), ['count','earlyStrategy','goAt','until']);
  send(six[0], false); // 이미 끝난 준비를 늦게 취소해도 재시작하지 않는다.
  await w.idle(1800);
  assert.equal(w.s.rules.ok[six[0]], true);
  assert.equal(w.s.rules.wait.until, wait.until);
  w.phone(extra).conn.setOffline(true);
  await w.idle(1800);
  assert.deepEqual(w.s.rules.wait.missing, [missing, extra]);
  assert.equal(w.s.rules.wait.until, wait.until);
  await w.bootHost({ freshConn: true });
  await w.idle(1500);
  assert.equal(w.s.rules.wait.at, wait.at);
  assert.equal(w.s.rules.wait.until, wait.until);
  assert.equal(w.s.rules.wait.earlyStrategy, true);
  w.phone(extra).conn.setOffline(false);
  await w.idle(4000);
  assert.deepEqual(w.s.rules.wait.missing, [missing]);
  assert.equal(w.s.rules.wait.until, wait.until);
  await w.idle(wait.until - w.engine.conn.serverNow() - 500);
  assert.equal(w.s.phase, 'rules');
  await w.idle(1500);
  assert.equal(w.s.phase, 'play');
  assert.deepEqual(w.s.game.players, picked);
  assert.deepEqual(w.s.game.absentAtStart, [missing]);
  assert.equal(w.s.paused, null);
  assert.equal(w.s.game.waited, 0);
  assert.deepEqual(w.mismatches(), []);
  assert.deepEqual(w.log, []);
});

for (const duel of [false, true]) test('#262: ' + (duel ? '1대1' : '8인') + ' 조기 대기 2초 이후 복귀도 재준비·3초 예고 없이 즉시 시작', async () => {
  const { w, picked, send, end } = await strategyWorld(duel);
  const [missing, ...online] = picked;
  w.phone(missing).conn.setOffline(true);
  await w.idle(1800);
  online.forEach(uid => send(uid));
  await w.idle(1800);
  const wait = { ...w.s.rules.wait };
  assert.equal(wait.earlyStrategy, true);
  assert.equal(wait.until - wait.at, 60000);
  assert.ok(wait.until < end);
  assert.equal(w.s.rules.ok[missing], undefined);
  await w.idle(11000);
  const before = w.sim.now;
  w.phone(missing).conn.setOffline(false);
  // 전송 지연을 포함해도 기존 재개 예고 3초보다 앞서야 한다.
  await w.idle(2000);
  assert.equal(w.s.phase, 'play');
  assert.ok(w.sim.now - before < 3000);
  assert.deepEqual(w.s.game.players, picked);
  assert.equal(w.s.game.absentAtStart, undefined);
  assert.equal(w.s.paused, null);
  assert.deepEqual(w.mismatches(), []);
});

test('#262: 접속자가 0명이면 준비를 줄이지 않고 일반 5분 뒤 대기로 들어간다', async () => {
  const { w, picked, end } = await strategyWorld();
  picked.forEach(uid => w.phone(uid).conn.setOffline(true));
  await w.idle(1800);
  assert.equal(w.s.rules.talkUntil, end);
  assert.equal(w.s.rules.wait, undefined);
  await w.idle(end - w.engine.conn.serverNow() - 500);
  assert.equal(w.s.rules.talkUntil, end);
  await w.idle(1500);
  assert.equal(w.s.rules.wait.earlyStrategy, undefined);
  assert.deepEqual(w.s.rules.wait.missing, picked);
  assert.equal(w.s.rules.wait.until - w.s.rules.wait.at, 60000);
});

test('#262: 1대1 조기 대기 만료 시에는 원래 명단으로 출발해 다시 기다리지 않는다', async () => {
  const { w, picked, send, end } = await strategyWorld(true);
  w.phone(picked[0]).conn.setOffline(true);
  await w.idle(1800);
  send(picked[1]);
  await w.idle(1500);
  const wait = w.s.rules.wait;
  assert.equal(wait.earlyStrategy, true);
  assert.ok(wait.until < end);
  await w.idle(wait.until - w.engine.conn.serverNow() - 500);
  assert.equal(w.s.phase, 'rules');
  await w.idle(1500);
  assert.equal(w.s.phase, 'play');
  assert.deepEqual(w.s.game.players, picked);
  assert.deepEqual(w.s.game.absentAtStart, [picked[0]]);
  assert.equal(w.s.paused, null);
  assert.deepEqual(w.mismatches(), []);
});

test('서로 다른 두 경계 동점은 두 조만 순서대로 열고 원 경기의 바로 탈락·지갑 소실을 한 번 반영',async()=>{
  const w=await lobby(17,731);
  await w.readyCommand('dealer.start');
  await w.idle(9000);assert.ok(w.cmd('rules.start').ok);await w.idle(1200);
  const {players,round}=w.s.dealer.step;
  const end=round.x-round.d, pass=end-round.m;
  const upper=players.slice(pass-1,pass+1), lower=players.slice(end-1,end+1);
  const ranks=rankedRows(players,players.map((_,i)=>i===pass?pass:i===end?end:i+1));
  const logic=w.engine.logic();
  w.engine.logic=()=>({...logic,isOver:()=>true,getResult:()=>({rankings:ranks})});
  w.engine.afterStep(w.sim.now);delete w.engine.logic;
  w.engine.dirty=true;w.engine.pump();
  assert.deepEqual(w.s.dealer.next.groups.map(g=>g.ids),[upper,lower]);
  const n=w.s.eve.games;
  for(const group of [upper,lower]){
    await w.idle(25000);
    assert.equal(w.s.game.role,'tiebreak');
    assert.deepEqual(w.s.game.players,group);
    if(group===lower){
      const originalLog=structuredClone(w.s.eve.log), originalOut=structuredClone(w.s.eve.out);
      const oldGid=w.s.game.gid;
      // 가상 시계에서 실제 무응답 5회. 첫 조의 순서만 남고 원 경기 정산은 미룸.
      await w.idle(5*68000+1000);
      assert.equal(w.s.phase,'result');assert.equal(w.s.game.st.noScoreStreak,5);
      assert.equal(w.s.game.st.qi,5);assert.equal(w.s.dealer.retryTie,true);
      assert.deepEqual(w.s.eve.log,originalLog);assert.deepEqual(w.s.eve.out,originalOut);
      assert.deepEqual(w.s.dealer.step.resolved,[[upper[1]]]);
      assert.ok(w.cmd('result.close').ok);await w.idle(1200);
      await w.bootHost({freshConn:true});
      const saved=w.engine.dealerResume();assert.equal(saved.issue,undefined);
      assert.deepEqual(saved.step.resolved,[[upper[1]]]);
      assert.ok(w.cmd('dealer.resume',{serial:saved.serial}).ok);await w.idle(5000);
      assert.notEqual(w.s.game.gid,oldGid);assert.deepEqual(w.s.game.players,lower);
      assert.ok(Object.values(w.s.game.st.score).every(n=>n===0));
    }
    for(let i=0;i<2;i++){
      const st=w.s.game.st;
      w.phone(group[1]).session.sendGame({t:'answer',q:st.qi,n:st.q.answer});
      await w.idle(1000);
      if(i===0) await w.idle(8500);
    }
    assert.equal(w.s.eve.games,n);
  }
  assert.deepEqual(w.s.result.res.eliminated,[lower[0]]);
  assert.equal(w.s.eve.out[lower[0]].n,n);
  assert.equal(w.s.gb.log.filter(e=>e.k==='lose'&&e.uid===lower[0]).length,1);
  assert.deepEqual(w.s.eve.log.at(-1).tiebreak.map(g=>g.winners),[[upper[1]],[lower[1]]]);
  assert.deepEqual(w.s.eve.log.at(-1).ranks.map(r=>r.r),ranks.map(r=>r.rank));
  assert.deepEqual(w.log,[]);
});

test('동점 판정 연결 대기: 두 폰이 순차 끊겨도 합계 60초만 멈추고 복귀 뒤 새 점수로 계속한다',async()=>{
  const w=await lobby();
  await w.readyCommand('dealer.start');await w.idle(9000);
  assert.ok(w.cmd('rules.start').ok);await w.idle(1200);
  const {players,round}=w.s.dealer.step, pass=round.x-round.d-round.m;
  const tied=players.slice(pass-1,pass+1);
  const rankings=rankedRows(players,players.map((_,i)=>i===pass?pass:i+1));
  const logic=w.engine.logic();
  w.engine.logic=()=>({...logic,isOver:()=>true,getResult:()=>({rankings})});
  w.engine.afterStep(w.sim.now);delete w.engine.logic;
  w.engine.dirty=true;w.engine.pump();await w.idle(25000);
  assert.equal(w.s.game.role,'tiebreak');assert.deepEqual(w.s.game.players,tied);
  assert.equal(w.s.game.st.cfg.gapMs,8000);
  assert.equal(w.pub.game.waitUsed,false);
  const deadline=w.s.game.st.q.deadline, q=w.s.game.st.qi;
  w.phone(tied[0]).conn.setOffline(true);await w.idle(2000);
  assert.equal(w.s.paused.by,'connection');const at=w.s.paused.at;
  assert.equal(w.s.paused.until-at,60000);
  w.phone(tied[1]).conn.setOffline(true);await w.idle(2000);
  assert.equal(w.s.paused.missing.length,2);assert.equal(w.s.paused.until-at,60000);
  w.phone(tied[1]).conn.setOffline(false);await w.idle(1500);
  assert.deepEqual(w.s.paused.missing,[tied[0]]);
  await w.bootHost({freshConn:true});await w.idle(1000);
  assert.equal(w.s.paused.at,at);
  assert.equal(w.s.game.st.q.deadline,deadline);assert.equal(w.s.game.st.qi,q);
  await w.idle(at+60000-w.sim.now+1500);
  assert.equal(w.s.paused,null);assert.equal(w.s.game.waited,60000);
  assert.equal(w.s.game.st.q.deadline,deadline+60000);
  assert.equal(w.pub.game.waitUsed,true);assert.equal(w.s.game.st.away[tied[0]],true);
  w.phone(tied[0]).conn.setOffline(false);await w.idle(1500);
  assert.equal(w.s.game.st.away[tied[0]],undefined);
  // 다시 끊겨도 같은 판의 1분은 이미 소진했다. 남은 사람의 문제는 계속한다.
  w.phone(tied[0]).conn.setOffline(true);await w.idle(1500);
  assert.equal(w.s.paused,null);
  for(let i=0;i<2;i++){
    const st=w.s.game.st;assert.equal(st.phase,'q');
    w.phone(tied[1]).session.sendGame({t:'answer',q:st.qi,n:st.q.answer});
    await w.idle(1000);if(i===0)await w.idle(8500);
  }
  assert.equal(w.s.phase,'result');assert.deepEqual(w.s.eve.log.at(-1).tiebreak[0].winners,[tied[1]]);
  assert.deepEqual(w.log,[]);
});
