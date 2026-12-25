import test from 'node:test';
import assert from 'node:assert/strict';
import { createRehearsal } from '../core/rehearsal.js';

test('리허설 · 인원과 숙련도 검사', async () => {
  for (const n of [1, 21, 5.5, NaN]) await assert.rejects(createRehearsal({ n }), /인원/);
  await assert.rejects(createRehearsal({ n: 6, profile: 'bad' }), /숙련도/);
});

test('리허설 · 같은 추첨 번호의 두 탭은 준비·명단·시계를 공유하지 않음', async t => {
  const rooms = await Promise.all([20, 20].map(n => createRehearsal({ n, seed: 2, deferReady: true })));
  t.after(() => rooms.forEach(r => r.close()));
  const [a, b] = rooms;
  assert.equal(a.engine.s.plan.n, 20);
  assert.equal(a.engine.pub.roster.length, 20);
  assert.equal(a.code, b.code);
  const bStart = b.sim.now;
  await a.sim.advance(95000);
  assert.ok(a.engine.pub.roster.every(r => !r.ready));
  a.startSeats();
  await a.sim.advance(90000);
  assert.ok(a.engine.pub.roster.every(r => r.ready));
  assert.equal(b.sim.now, bStart);
  assert.ok(b.engine.pub.roster.every(r => !r.ready));
  assert.ok(a.engine.command('dealer.start').ok);
  await a.sim.advance(9000);
  assert.equal(a.engine.pub.phase, 'rules');
  assert.equal(b.engine.pub.phase, 'lobby');
  a.close();
  assert.ok(b.engine.connected);
});

test('리허설 · 두 명 수동 대진과 안내 시계 취소', async t => {
  const room = await createRehearsal({ n: 2, seed: 841, startTime: 1_800_000_000_000, deferReady: true });
  t.after(() => room.close());
  const { sim, engine, clock } = room;
  assert.ok(sim.now >= 1_800_000_000_000);
  assert.ok(!engine.s.plan);
  let count = 0;
  clock.clearTimeout(clock.setTimeout(() => count++, 200));
  clock.setTimeout(() => count++, 300);
  assert.ok(engine.command('setup.open').ok);
  assert.ok(engine.command('setup.game', { id:'black-white' }).ok);
  room.startSeats();
  await sim.advance(5000);
  assert.equal(count, 1);
  assert.ok(engine.pub.roster.every(r => r.ready));
  assert.ok(engine.command('setup.rules').ok);
  await sim.advance(2000);
  assert.equal(engine.pub.phase, 'rules');
  assert.equal(engine.pub.setup.gameId, 'black-white');
  assert.equal(engine.pub.setup.picked.length, 2);
});
