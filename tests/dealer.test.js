import test from 'node:test';
import { CONFIG } from '../config.js';
import assert from 'node:assert/strict';
import { World } from './helpers/world.js';
import { BOTS } from '../core/bots.js';
import { GAMES } from '../core/registry.js';
import { problemWith } from '../core/engine.js';
import { defaultPlan, savedOf } from '../core/day-plan.js';
import { seats, candidates, progression } from '../core/dealer.js';
import { preview, narration, resultLine, readGuide, exampleLines } from '../ui/dealer-view.js';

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
    await w.idle(17000);
    assert.equal(w.s.phase, 'setup');
  }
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

test('게임 설명 다음에 실제 점수 예시, 상의 안내가 이어진다. 시장 순서와 점수를 읽는 문장을 분리한다', () => {
  for (const id of ['price-market','trust-pairs','two-thirds','lone-number','bluff-relay','doubt-bet']) {
    const { meta } = GAMES.get(id);
    const a = readGuide(meta, 8, meta.rules, 120000);
    assert.ok(a.indexOf('그럼 예를 들어 볼게요.') > meta.rules.length);
    assert.match(a.at(-1), /2분 동안 자유롭게 상의/);
    if (id === 'trust-pairs') assert.match(a.join(' '), /삼 점.*일 점.*오 점.*영 점/);
  }
  assert.match(exampleLines('two-thirds', 8).join(' '), /60.*40.*45.*7점.*12점/);
  assert.match(exampleLines('lone-number', 20).join(' '), /20까지.*19점/);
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
  assert.match(view(17, 8, { after: 5, count: 2 }), /패자부활전부터는.*직접 진행/);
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
