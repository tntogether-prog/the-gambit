// ChatGPT 검수 G-1218-013400(PR #151, GPT 직접 개발 초안 #150을 본 검수)의 위험 A·B·C가 main에도 있어 고친 것의 시험(12-18).
// 시험용 가상 모임(메모리 서버, 공용 화면 1대·폰 여러 대, tests/helpers/world.js)에서 그대로 재현한다.
//  A: 앞 게임 설명에서 누른 "준비"가 늦게 닿아 다른 게임 설명의 과반에 세어져 게임이 시작되던 것
//  B: 우승자가 정해진 뒤 새 사람이 들어오면 우승이 풀려 스코어카드가 사라지던 것
//  C: 결승 전에 공용 화면이 내보낸 사람(집에 감 = 탈주, 48-거)이 "다시 참가"하면 우승이 풀리던 것
import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from './helpers/world.js';
import { BOTS } from '../core/bots.js';
import { resultOf } from '../core/room-result.js';

const NAMES = ['민수', '지은', '서준', '하윤', '도윤', '서연'];

async function open(seed, count) {
  const w = new World({ seed });
  await w.openRoom();
  for (let i = 0; i < count; i++) await w.addPhone(NAMES[i]);
  await w.idle(3000);
  return w;
}
const must = (r) => assert.equal(r.ok, true, r.error);
function pick(w, id, uids) {
  must(w.cmd('setup.open'));
  must(w.cmd('setup.game', { id }));
  w.cmd('setup.none');
  for (const uid of uids) must(w.cmd('setup.toggle', { uid }));
  must(w.cmd('setup.rules'));
}
/** 게임을 가상 참가자들로 끝까지 돌리고 결과 화면을 닫아 대기실로 돌아온다 */
async function playOut(w, id, uids) {
  must(w.cmd('rules.start'));
  const bot = BOTS[id];
  const began = w.sim.now;
  while (w.s.phase === 'play') {
    assert.ok(w.sim.now - began < 3 * 3600e3, '가상 시간 안에 끝나지 않음');
    await w.sim.advance(150 + w.rng.int(600));
    for (const uid of uids) {
      const ph = w.phone(uid); const s = ph.session;
      if (!s.pub || !s.pub.game || s.pub.game.id !== id || s.pub.phase !== 'play' || w.rng.next() < 0.4) continue;
      const a = bot(s.pub.game.view, s.priv && s.priv.view, uid, w.rng, ph.conn.serverNow());
      if (a) s.sendGame(a);
    }
  }
  await w.idle(4000);
  must(w.cmd('result.close'));
  await w.idle(2000);
}
/** 폰의 "설명 확인, 준비됐어요" 버튼과 같게 보낸다(play-app.js: 지금 설명의 번호 g를 함께) */
const readyFrom = (ph) => ph.session.send('rulesOk', { on: true, g: ph.session.pub.rules.g });

test('늦게 닿은 준비(G-1218-013400 A): 앞 게임 설명에서 누른 준비는 뒤로 갔다 연 다른 게임 설명에 세지 않는다', async () => {
  const w = await open(151, 4);
  pick(w, 'black-white', ['U01', 'U02']);
  await w.idle(1500);
  const first = { n: w.s.rules.n, g: w.s.rules.g };
  const p2 = w.phone('U02');
  const keep = p2.conn.latency;
  p2.conn.latency = () => 10000;                    // U02의 "준비"는 10초 뒤에야 서버에 닿는다(폰 화면이 꺼지거나 신호가 약함)
  readyFrom(p2);
  p2.conn.latency = keep;
  await w.idle(500);
  must(w.cmd('rules.back'));
  w.cmd('setup.close');
  await w.idle(500);
  pick(w, 'indian-poker', ['U01', 'U02']);          // 같은 두 사람으로 다른 게임
  assert.ok(w.s.rules.n > first.n && w.s.rules.g > first.g, '새 설명은 번호가 앞 설명보다 크다(뒤로 가도 1부터 다시 세지 않음)');
  must(w.cmd('rules.read', { n: w.s.rules.n }));
  assert.equal(w.cmd('rules.read', { n: first.n }).ok, false, '앞 설명의 "다 읽음"은 받지 않는다');
  await w.idle(1000);
  readyFrom(w.phone('U01'));
  await w.idle(10000);                              // 그사이 U02의 늦은 "준비"가 닿는다
  assert.equal(w.s.phase, 'rules', '두 명 중 한 명만 이 설명에 준비했으므로 시작하지 않는다');
  assert.deepEqual(w.pub.rules.ok, ['U01']);
  const ack = (w.s.acks.U02 || []).find((a) => !a.ok);
  assert.match(ack.m, /지난 게임 설명/);
  // U02가 지금 설명에서 다시 누르면 과반이 되어 시작한다
  readyFrom(p2);
  await w.idle(3000);
  assert.equal(w.s.phase, 'play');
  assert.equal(w.s.game.id, 'indian-poker');
  assert.deepEqual(w.log, [], '엔진 오류 기록');
});

test('늦게 닿은 준비(G-1218-013400 A): "다시 읽기"는 같은 설명이라 앞서 누른 준비가 그대로 세어진다', async () => {
  const w = await open(152, 4);
  pick(w, 'black-white', ['U01', 'U02']);
  const g = w.s.rules.g;
  await w.idle(1000);                               // 폰에 설명 화면이 닿기를 기다린다
  readyFrom(w.phone('U01'));
  await w.idle(2000);
  must(w.cmd('rules.reread'));
  assert.equal(w.s.rules.g, g);
  readyFrom(w.phone('U02'));                        // 다시 읽는 동안 누른 준비도 받는다
  await w.idle(2000);
  assert.deepEqual(w.pub.rules.ok, ['U01', 'U02']);
  assert.equal(w.s.phase, 'rules', '다 읽기 전에는 시작하지 않는다');
  must(w.cmd('rules.read', { n: w.s.rules.n }));
  await w.idle(1000);
  assert.equal(w.s.phase, 'play');
  // 번호 없이 온 준비(이 판을 올리기 전에 열어 둔 폰)는 예전처럼 받는다
  const w2 = await open(153, 3);
  pick(w2, 'black-white', ['U01', 'U02']);
  must(w2.cmd('rules.read', { n: w2.s.rules.n }));
  for (const uid of ['U01', 'U02']) w2.phone(uid).session.send('rulesOk', { on: true });
  await w2.idle(3000);
  assert.equal(w2.s.phase, 'play');
});

test('우승 뒤 새로 들어온 사람(G-1218-013400 B): 우승과 스코어카드는 그대로, 공용 화면이 일부러 고치면 바뀐다', async () => {
  const w = await open(154, 5);
  must(w.cmd('eve.start'));
  for (const uid of ['U03', 'U04', 'U05']) must(w.cmd('eve.out', { uid }));
  await w.idle(1000);
  pick(w, 'black-white', ['U01', 'U02']);
  await playOut(w, 'black-white', ['U01', 'U02']);
  assert.equal(w.engine.finished(), true);
  const champ = w.engine.aliveIds()[0];
  assert.deepEqual(w.pub.eve.card.alive, [champ]);
  assert.equal(w.s.eve.won.uid, champ);
  await w.addPhone('늦은친구');
  await w.idle(3000);
  assert.equal(w.engine.aliveIds().length, 2, '새 사람은 명단에는 들어온다(탈락 기록이 없음)');
  assert.equal(w.engine.finished(), true, '우승은 그대로');
  assert.deepEqual(w.pub.eve.card.alive, [champ], '스코어카드도 그대로');
  const late = w.phone('U06');
  assert.deepEqual(late.session.pub.eve.card.alive, [champ], '새로 들어온 폰도 같은 스코어카드를 본다');
  // 관리자 "결과 보기"(방의 복구 기록에서 읽음)도 같은 우승자
  assert.deepEqual(resultOf(w.raw(`rooms/${w.code}/host/snap`)).card.alive, [champ]);
  // 공용 화면이 일부러 고치면(새 사람을 손으로 탈락 → 기록 줄이 늘어남) 지금 살아 있는 사람으로 다시 센다: 여전히 한 명이라 우승 그대로
  must(w.cmd('eve.out', { uid: 'U06' }));
  await w.idle(1000);
  assert.equal(w.engine.finished(), true);
  assert.deepEqual(w.pub.eve.card.alive, [champ]);
  // 진 사람을 되살리면(일부러) 우승이 풀린다(48-거의 "다시 할 길은 되살리기로")
  const loser = ['U01', 'U02'].find((id) => id !== champ);
  must(w.cmd('eve.in', { uid: loser }));
  await w.idle(1000);
  assert.equal(w.engine.finished(), false);
  assert.equal(w.pub.eve.card, undefined);
  assert.deepEqual(w.log, [], '엔진 오류 기록');
});

test('내보낸 사람이 다시 참가(G-1218-013400 C): 결승 전에 상대를 내보내 남은 사람이 우승하면, 다시 참가해도 우승은 그대로', async () => {
  const w = await open(155, 5);
  must(w.cmd('eve.start'));
  for (const uid of ['U04', 'U05']) must(w.cmd('eve.out', { uid }));
  await w.idle(1000);
  pick(w, 'black-white', ['U01', 'U02']);
  await playOut(w, 'black-white', ['U01', 'U02']);
  const alive = w.engine.aliveIds();
  assert.equal(alive.length, 2);
  assert.equal(w.engine.finished(), false);
  const [stay, leaver] = alive;
  must(w.cmd('kick', { uid: leaver }));              // 결승 전에 집에 감(48-거: 탈주 = 탈락, 남은 사람이 우승)
  await w.idle(2000);
  assert.equal(w.engine.finished(), true);
  assert.deepEqual(w.pub.eve.card.alive, [stay]);
  const ph = w.phone(leaver);
  await w.sim.advance(1000);
  ph.session.register(ph.name);                     // 폰의 "다시 참가"와 같다(새 입장 시각)
  await w.idle(3000);
  assert.ok(w.pub.roster.some((r) => r.id === leaver), '명단에는 돌아온다');
  assert.equal(w.engine.finished(), true, '우승은 그대로');
  assert.deepEqual(w.pub.eve.card.alive, [stay]);
  // 우승자를 내보내면(일부러) 붙잡아 둔 우승은 무효: 지금 살아 있는 사람으로 다시 센다(다시 참가한 사람 혼자 = 그 사람이 우승, 예전과 같음)
  must(w.cmd('kick', { uid: stay }));
  await w.idle(2000);
  assert.equal(w.engine.finished(), true);
  assert.deepEqual(w.pub.eve.card.alive, [leaver]);
  assert.deepEqual(w.log, [], '엔진 오류 기록');
});

test('붙잡아 둔 우승(G-1218-013400 B·C): 새 게임을 하면 풀리고, 공용 화면을 껐다 켜도 남는다', async () => {
  const w = await open(156, 4);
  must(w.cmd('eve.start'));
  for (const uid of ['U03', 'U04']) must(w.cmd('eve.out', { uid }));
  pick(w, 'black-white', ['U01', 'U02']);
  await playOut(w, 'black-white', ['U01', 'U02']);
  const champ = w.engine.aliveIds()[0];
  await w.addPhone('늦은친구');
  await w.idle(2000);
  await w.bootHost();                                // 공용 화면 새로고침: 방의 기록에서 이어 간다
  await w.idle(3000);
  assert.equal(w.engine.finished(), true);
  assert.deepEqual(w.pub.eve.card.alive, [champ]);
  // 우승자와 새 사람이 한 판 더 하면(일부러) 게임 수가 늘어 붙잡아 둔 우승은 풀리고, 그 판의 결과로 다시 센다
  pick(w, 'black-white', [champ, 'U05']);
  await playOut(w, 'black-white', [champ, 'U05']);
  assert.equal(w.s.eve.games, 2);
  assert.equal(w.engine.finished(), true);
  assert.equal(w.pub.eve.card.alive.length, 1);
  assert.equal(w.s.eve.won.games, 2);
  assert.deepEqual(w.log, [], '엔진 오류 기록');
});
