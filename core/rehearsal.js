// 공용 화면의 리허설. 실제 방 연결이나 기기 허락 정보를 받지 않는다.
// 화면, 딜러, 플레이어 세션, 시간 제한과 판정은 평소대로 두고 통신과 시계만 이 탭 안에서 돌린다.
import { CONFIG } from '../config.js';
import { Sim } from './sim.js';
import { MemoryHub } from './hub-memory.js';
import { MemoryConn } from './transport-memory.js';
import { createRoom, L } from './room.js';
import { PlayerSession } from './client.js';
import { HostEngine } from './engine.js';
import { GAMES } from './registry.js';
import { makeRng } from './rng.js';
import { RehearsalBot } from './rehearsal-bot.js';
import { defaultPlan, savedOf, MIN_PLAYERS, MAX_PLAYERS } from './day-plan.js';

async function load(sim, task) {
  let done = false, result, error;
  task.then(v => { result = v; done = true; }, e => { error = e; done = true; });
  for (let t = 0; !done && t < 10000; t += 20) await sim.advance(20);
  if (error) throw error;
  if (!done) throw new Error('가상 참가자의 입장 시간이 지났습니다.');
  return result;
}

export async function createRehearsal({ n, profile = 'regular', seed = Date.now(), startTime, deferReady = false, onChange = () => {} }) {
  if (!Number.isInteger(n) || n < 2 || n > MAX_PLAYERS || !['novice','regular','expert'].includes(profile))
    throw new Error('리허설 인원과 숙련도를 확인해 주세요.');
  const sim = new Sim(startTime), hub = new MemoryHub({ now: () => sim.now });
  // 운영 서버와 분리된 빈 메모리 방에서 공용 화면 한 대에만 쓰기 권한을 준다.
  hub.seed(L.host('localHost'), { code: 'LOCAL', until: sim.now + 7 * 86400000 });
  const rng = makeRng(seed);
  const sched = { after: (ms, fn) => sim.after(ms, fn), wall: () => sim.now, rnd: rng.next };
  const device = uid => new MemoryConn({ uid, sim, hub, rnd: rng.next, latency: () => 8 + rng.int(18) });
  const conn = device('localHost');
  const code = await load(sim, createRoom(conn, { rnd: rng.next }));
  const engine = new HostEngine({ conn, code, games: GAMES, cfg: CONFIG, sched });
  await load(sim, engine.start());
  const seats = [];
  for (let i = 0; i < n; i++) {
    const name = String.fromCharCode(65 + i);
    const phone = device('guest' + name);
    const session = new PlayerSession({ conn: phone, code, sched });
    await load(sim, session.open());
    await load(sim, session.register(name));
    session.start();
    const bot = new RehearsalBot({ session, name, profile, rng: makeRng(seed + ':' + name) });
    seats.push({ phone, session, bot });
  }
  await sim.advance(600);
  if (engine.pub?.roster.length !== n) throw new Error('참가 명단을 만들지 못했습니다.');
  if (n >= MIN_PLAYERS) {
    const plan = engine.command('plan.save', { plan: savedOf(defaultPlan(n)) });
    if (!plan.ok) throw new Error(plan.error);
    await sim.advance(200);
  }
  engine.onChange = onChange;
  let closed = false, active = !deferReady;
  function reply() {
    if (closed || engine.halted) return;
    if (active) for (const { bot } of seats) bot.tick(sim.now);
    sim.after(100, reply);
  }
  sim.after(100, reply);
  return {
    n, profile, conn, code, engine, sim,
    startSeats() { active = true; },
    // 안내 장면도 같은 시계를 쓰므로 전체 배속을 바꾸면 이미 예약된 장면도 함께 움직인다.
    clock: { setTimeout: (fn, ms) => sim.after(ms, fn), clearTimeout: cancel => cancel?.() },
    close() {
      if (closed) return;
      closed = true;
      engine.onChange = () => {};
      engine.stop();
      for (const { session, phone } of seats) { session.stop(); phone.close(); }
      conn.close();
    },
  };
}
