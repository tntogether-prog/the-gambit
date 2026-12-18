// 연습 상대 시험. 연습 상대(core/practice-bot.js)만 들어온 방에서 대기실 → 시작 전 점검 → 만든 게임 모두(지금 32개)가 끝까지 진행되는지 가상 시간으로 돌려 본다.
// 사람 없이 돌리는 것이므로, 어느 게임이 끝나지 않거나 멈추면 여기서 드러난다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { World, drive } from './helpers/world.js';
import { PracticeBot, SPEEDS, countSeconds } from '../core/practice-bot.js';
import { makeRng } from '../core/rng.js';
import { GAMES } from '../core/registry.js';

const SCALE = Number(process.env.GAMBIT_SCALE || 0.05);
const minutes = (ms) => `${(ms / 60000).toFixed(1)}분`;

async function openWithBots(seed, count, speed) {
  const w = new World({ seed });
  await w.openRoom();
  const bots = [];
  for (let i = 0; i < count; i++) {
    const phone = await w.addPhone(`연습${i + 1}`);
    bots.push({ phone, bot: new PracticeBot({ session: phone.session, rng: makeRng(seed * 1000 + i), speed, name: `연습${i + 1}` }) });
  }
  await w.idle(2000);
  return { w, bots };
}

/** 가상 시간을 0.25초씩 흘리며 연습 상대들을 움직인다. until()이 참이 되면 멈추고 걸린 가상 시간을 돌려준다. */
async function runBots(w, bots, until, capMs, what) {
  const began = w.sim.now;
  while (!until()) {
    assert.ok(w.sim.now - began < capMs, `${what}: 가상 시간 ${Math.round(capMs / 60000)}분 안에 끝나지 않았습니다`);
    await w.sim.advance(250);
    for (const b of bots) b.bot.tick(b.phone.conn.serverNow());
  }
  return w.sim.now - began;
}

async function startGame(w, id, uids, { wait = false } = {}) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id }).ok, true);
  w.cmd('setup.none');
  for (const uid of uids) w.cmd('setup.toggle', { uid });
  const r = await w.readyCommand('setup.rules');
  assert.equal(r.ok, true, r.error);
  if (wait) return assert.equal(w.cmd('rules.read', { n: w.pub.rules.n }).ok, true);   // 공용 화면이 설명을 다 읽은 것으로 하고, 연습 상대가 준비하기를 기다린다
  assert.equal(w.cmd('rules.start').ok, true);
}

const PLAN = [['square-count', 9, 180], ['heavy13', 7, 90], ['black-white', 2, 45], ['gyeol-hap', 2, 45], ['twelve-janggi', 2, 180], ['hexagon', 2, 120], ['black-white-2', 2, 45], ['formula-signal', 2, 180], ['time-auction', 4, 60], ['russian-roulette', 6, 150], ['piggy-bank', 4, 150], ['wall-baduk', 3, 120], ['gradation', 3, 150], ['indian-poker', 2, 120], ['nine-mens-morris', 2, 150], ['hit-stay', 5, 240], ['sniper-holdem', 5, 200], ['formula-tower', 3, 150], ['wall-baduk-2', 3, 120], ['laser-janggi', 2, 150], ['double-sided-poker', 2, 120], ['monorail', 2, 60], ['point-omok', 2, 150], ['card-janggi', 2, 200], ['color-link', 2, 200], ['two-thirds', 9, 30], ['lone-number', 9, 40], ['trust-pairs', 9, 40], ['price-market', 9, 22], ['doubt-bet', 8, 22], ['bluff-relay', 7, 22], ['split-steal', 3, 10]];

/** 대기실 준비 → 시작 전 점검 → 게임 32개. 게임마다 걸린 가상 시간을 돌려준다. */
async function evening(seed, speedId) {
  const { w, bots } = await openWithBots(seed, 9, SPEEDS[speedId].k);
  const took = {};
  // 대기실: 모두 준비 표시를 한다
  await runBots(w, bots, () => w.pub.roster.length === 9 && w.pub.roster.every((r) => r.ready), 60000, '준비 표시');
  // 시작 전 점검: 소리·진동 점검과 순서 점검에 모두 응답한다
  assert.equal(w.cmd('check.open').ok, true);
  assert.equal(w.cmd('check.sense').ok, true);
  await runBots(w, bots, () => Object.keys(w.pub.check.sense.got).length === 9, 60000, '소리·진동 점검');
  assert.equal(w.cmd('check.order').ok, true);
  await runBots(w, bots, () => w.pub.check.order.taps.length === 9, 60000, '순서 점검');
  assert.equal(w.cmd('check.close').ok, true);
  for (const [id, n, capMin] of PLAN) {
    const uids = w.rng.shuffle(bots.map((b) => b.phone.uid)).slice(0, n);
    const wait = id === PLAN[0][0];                                    // 첫 게임은 규칙 안내에서 연습 상대가 "준비됐어요"를 눌러 과반이 되면 시작한다
    await startGame(w, id, uids, { wait });
    if (wait) await runBots(w, bots, () => w.s.phase === 'play', 60000, '규칙 안내에서 과반 준비');
    took[id] = await runBots(w, bots, () => w.s.phase !== 'play', capMin * 60000, `${GAMES.get(id).meta.name} (씨앗 ${seed}, ${SPEEDS[speedId].name})`);
    await w.idle(3000);
    assert.equal(w.s.phase, 'result');
    assert.deepEqual(w.mismatches(), [], '폰이 받은 화면 정보가 공용 화면과 다릅니다');
    assert.deepEqual(w.log, [], '엔진 오류 기록');
    assert.equal(w.s.lastError, null);
    const res = w.s.result.res;
    const ranked = res.rankings.flatMap((r) => r.ids).concat(res.unranked.flatMap((r) => r.ids));
    assert.deepEqual(ranked.slice().sort(), uids.slice().sort(), `${id}: 결과에 참가자 전원이 한 번씩 있어야 합니다`);
    assert.equal(w.cmd('result.close').ok, true);
    await w.idle(1000);
  }
  return { w, bots, took };
}

test('연습 상대: 보통 빠르기로 대기실, 시작 전 점검, 게임 32개를 끝까지 진행한다', async () => {
  const runs = Math.max(2, Math.round(20 * SCALE));
  const sum = {};
  for (let seed = 1; seed <= runs; seed++) {
    const { took } = await evening(seed, 'normal');
    for (const [id, ms] of Object.entries(took)) (sum[id] || (sum[id] = [])).push(ms);
  }
  const line = PLAN.map(([id, n]) => `${GAMES.get(id).meta.name} ${n}명 ${minutes(Math.min(...sum[id]))}~${minutes(Math.max(...sum[id]))}`).join(', ');
  console.log(`      연습 상대끼리 ${runs}번 (보통 빠르기, 가상 시간): ${line}`);
});

test('연습 상대: 느리게와 아주 빠르게에서도 끝까지 진행한다', async () => {
  const runs = Math.max(2, Math.round(40 * SCALE));
  for (let seed = 101; seed < 101 + runs; seed++) await evening(seed, 'turbo');
  await evening(201, 'slow');
});

test('연습 상대: 일시정지 중에는 누르지 않고, 화면에 쓸 멈춘 시각이 공개 정보에 들어간다', async () => {
  const { w, bots } = await openWithBots(7, 2, SPEEDS.fast.k);
  await startGame(w, 'black-white', bots.map((b) => b.phone.uid));
  await w.idle(1000);
  assert.equal(w.cmd('game.pause').ok, true);
  await w.idle(1000);
  assert.equal(w.pub.paused, true);
  assert.equal(typeof w.pub.pausedAt, 'number');
  const before = JSON.stringify(w.s.game.st);
  const sentBefore = bots.reduce((n, b) => n + b.bot.sent, 0);
  for (let i = 0; i < 240; i++) { await w.sim.advance(250); for (const b of bots) b.bot.tick(b.phone.conn.serverNow()); }   // 가상 1분
  assert.equal(JSON.stringify(w.s.game.st), before, '멈춘 동안에는 게임이 그대로여야 한다');
  assert.equal(bots.reduce((n, b) => n + b.bot.sent, 0), sentBefore, '멈춘 동안에는 연습 상대가 누르지 않는다');
  assert.equal(w.cmd('game.resume').ok, true);
  await w.idle(500);
  assert.equal(w.pub.pausedAt, null);
  await runBots(w, bots, () => w.s.phase !== 'play', 45 * 60000, '흑과 백');
});

test('나가기: 대기실에서는 스스로 명단에서 빠지고 다시 참가하면 돌아온다. 게임 중에는 거절된다', async () => {
  const { w, bots } = await openWithBots(9, 3, 1);
  const [a, b, c] = bots.map((x) => x.phone);
  a.session.send('leave', {});
  await w.idle(2000);
  assert.deepEqual(w.pub.roster.map((r) => r.id), [b.uid, c.uid]);
  assert.equal(a.session.inRoster, false);
  await drive(w.sim, a.session.register('연습1'));                          // 다시 참가
  await w.idle(2000);
  assert.equal(w.pub.roster.length, 3);
  await startGame(w, 'black-white', [b.uid, c.uid]);
  await w.idle(1000);
  b.session.send('leave', {});
  await w.idle(2000);
  assert.deepEqual([b.session.lastAck.ok, b.session.lastAck.msg], [false, '대기실에서만 나갈 수 있습니다']);
  assert.equal(w.pub.roster.length, 3);
});

test('연습 상대: 네모 세기에서 판이 클수록 오래 센다', () => {
  const small = countSeconds([[1, 2, 3], [0, 1, 0], [2, 0, 1]], 3);
  const mid = countSeconds(Array.from({ length: 4 }, () => [1, 2, 3, 4, 5]), 12);
  const huge = countSeconds(Array.from({ length: 8 }, () => new Array(8).fill(1)), 140);
  assert.ok(small < mid && mid < huge);
  assert.ok(small >= 20 && small <= 45, `3×3 판 ${small}초`);
  assert.equal(huge, 210);
});
