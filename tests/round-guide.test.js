import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from './helpers/world.js';
import { CONFIG } from '../config.js';
import { defaultPlan } from '../core/day-plan.js';
import { seats } from '../core/dealer.js';
import { roundLine, seatLine, readyInfo } from '../ui/round-guide.js';
import { connectionBanner } from '../ui/dom.js';
import { closingLines, resultBanner } from '../ui/dealer-view.js';

test('마지막 판은 결과와 다음 행동을 나누고 이름이 긴 대기열은 화면에서만 안내한다', () => {
  const game = { id: 'two-thirds', view: { round: 8, end: 'done' } };
  const result = { res: { rankings: [{ rank: 1, ids: ['윤슬'] }] } };
  const step = { kind: 'main', players: ['윤슬', '서우', '수현', '가람'] };
  const next = { kind: 'prison', players: ['서우', '수현', '가람'], left: 1 };
  const pub = { game, result, dealer: { step, next } }, name = id => id;
  const lines = () => closingLines(pub, name, '마지막 판 평균은 60입니다. 기준점은 40입니다.');
  const [score, winner, action] = lines();
  assert.match(score, /기준점은 40입니다. 여덟 판을 모두 마쳤습니다/);
  assert.match(winner, /윤슬.*1위/);
  assert.match(action, /감옥동.*폰/);
  assert.doesNotMatch(action, /서우/);
  assert.match(resultBanner(pub, { name }), /서우, 수현, 가람/);
  pub.dealer.next = { kind: 'death', players: ['서우','가람'], queue: ['수현','이든'] };
  assert.match(lines().at(-1), /서우.*가람.*데스매치.*대기/);
  assert.doesNotMatch(lines().at(-1), /수현/);
  pub.dealer.issue = '공동 순위 판정 보류';
  assert.equal(lines().at(-1), pub.dealer.issue);
});

test('실제 대진의 통과선, 감옥동 2차전과 결승은 설명 속 예시 인원과 구별한다', () => {
  const p = defaultPlan(17);
  const main = seats(p, 0, Array.from({ length: 17 }, (_, i) => i));
  assert.equal(roundLine(main), '1라운드 · 1~10위 통과 · 11~16위 감옥동 · 17위 바로 탈락');
  const prison = { kind: 'prison', round: p.rounds[0], left: 2, players: [...'abcd'] };
  assert.match(roundLine(prison), /총 2명 탈락/);
  assert.match(roundLine(prison, 'piggy-bank'), /이번 경기 1명 탈락.*다시 대결/);
  assert.match(roundLine(seats(p, p.R - 1, [...'abcd'])), /준결승 · 1위 결승 직행/);
  assert.match(roundLine({ kind: 'final', goal: 2, wins: [1, 0] }), /2선승.*1 대 0/);
  for (let n = 5; n <= 20; n++) {
    const plan = defaultPlan(n);
    for (const [i, r] of plan.rounds.entries()) {
      const line = roundLine(seats(plan, i, Array.from({ length: r.x }, (_, j) => j)));
      assert.doesNotMatch(line, /undefined|NaN|~0위|^0위/);
      assert.equal(line.includes('바로 탈락'), !!r.d);
    }
  }
});

test('결과와 다음 추첨·설명·플레이에서 대기와 관전, 탈락, 복귀를 구분하고 보류 시 확정하지 않는다', () => {
  const players = [...'abcdef'];
  const step = { kind: 'main', players };
  const next = { kind: 'death', players: ['b', 'c'], queue: ['d','e'], round: { no: 2 } };
  const roster = [...players, 'z'].map(id => ({ id, out: ['f','z'].includes(id) }));
  const result = { res: { eliminated: ['f'] } };
  const pub = { roster, result, dealer: { step, next } };
  const banner = me => resultBanner(pub, { name: id => id, me, now: 0 });
  assert.match(banner('a'), /이번 라운드 통과.*다음 라운드에 복귀/);
  assert.match(banner('b'), /다음 게임에 참가.*데스매치/);
  assert.match(banner('d'), /데스매치 대기/);
  assert.match(banner('f'), /탈락했어요/);
  assert.match(banner('z'), /남은 경기는 관전/);
  result.res.rankings = [{ rank: 2, ids: ['a','b'] }, { rank: 6, ids: ['f'] }];
  assert.match(banner('a'), /공동 2위 · 이번 라운드 통과/);
  assert.match(banner('f'), /6위 · 이번 경기에서 탈락했어요/);
  assert.doesNotMatch(banner('z'), /위 ·/);
  for (const phase of ['setup','rules','play']) {
    const current = { roster, dealer: { step: next }, phase };
    assert.match(seatLine(current, 'a'), /통과/);
    assert.match(seatLine(current, 'd'), /대기/);
    assert.match(seatLine(current, 'f'), /관전/);
    assert.match(seatLine(current, 'c'), /참가/);
    assert.match(seatLine({ ...current, dealer: { step: { ...next, round: { semi: true } } } }, 'a'), /결승 진출/);
  }
  pub.dealer.issue = '판정 보류';
  assert.equal(seatLine(pub, 'a'), '');
  assert.doesNotMatch(banner('a'), /통과|다음 게임에 참가/);
  const firstLoss = { ...pub, dealer: { step, next: { kind: 'final', players: ['a','b'] } }, result: { res: {} } };
  assert.match(seatLine(firstLoss, 'b'), /다음 게임에 참가.*결승/);
  assert.equal(seatLine({ ...pub, dealer: null }, 'a'), '');
});

test('통과한 폰은 종목 공개 뒤에만 남은 감옥동 경기 수를 보고, 데스매치 대기는 내 순서를 본다', () => {
  const step = { kind: 'prison', players: [...'bcde'], left: 2, round: { no: 3 } };
  const pub = { roster: [{id: 'a'}], dealer: { step }, setup: { gameId: 'piggy-bank' } };
  const see = phase => seatLine({ ...pub, phase }, 'a');
  assert.doesNotMatch(see('setup'), /\d경기/);
  assert.match(see('rules'), /감옥동 2경기 뒤/);
  pub.game = { id: 'piggy-bank' };
  assert.match(see('play'), /감옥동 2경기 뒤/);
  step.players.pop();
  step.left = 1;
  pub.game.id = 'sniper-holdem';
  assert.match(see('play'), /감옥동 1경기 뒤/);
  pub.dealer.step = { kind: 'death', players: ['b','c'], queue: [...'defg'], left: 3, round: { no: 4 } };
  assert.match(see('play'), /데스매치 3경기 뒤/);
  assert.match(seatLine(pub, 'd'), /이번 경기 뒤에/);
  assert.match(seatLine(pub, 'g'), /2경기 뒤에/);
});

test('상의 시계가 도는 동안은 끊긴 인원만, 대기 만료 뒤에는 연결된 7명 중 준비한 3명만 센다', async () => {
  const w = new World({ seed: 23, cfg: CONFIG, detectMs: 0 });
  await w.openRoom();
  for (let i = 1; i <= 9; i++) await w.addPhone('이름' + i);
  await w.idle(3000);
  const cmd = (type, payload) => assert.ok(w.cmd(type, payload).ok);
  cmd('setup.open');
  cmd('setup.game', { id: 'two-thirds' });
  cmd('setup.none');
  for (const { uid } of w.phones.slice(0, 8)) cmd('setup.toggle', { uid });
  assert.ok((await w.readyCommand('setup.rules')).ok);
  const { g, n } = w.pub.rules;
  cmd('rules.read', { n });
  const end = w.pub.rules.talkUntil;
  const send = (i, on = true) => w.phones[i].session.send('rulesOk', { on, g });
  const read = () => w.phones[2].session.pub;
  const info = () => readyInfo(read(), w.sim.now);
  for (let i = 0; i < 7; i++) send(i);
  await w.idle(1800);
  w.phones[8].conn.setOffline(true);
  await w.idle(1500);
  assert.equal(read().rules.offlineCount, undefined);
  w.phones[0].conn.setOffline(true);
  await w.idle(1700);
  assert.equal(read().rules.offlineCount, 1);
  send(7);
  await w.idle(1700);
  assert.equal(read().rules.talkUntil, end);
  assert.equal(read().wait, null);
  assert.match(info().count, /8 \/ 8/);
  assert.match(info().note, /끊김 1명.*돌아오면/);
  assert.doesNotMatch(info().note, /이름|U01/);
  for (let i = 4; i < 8; i++) send(i, false);
  await w.idle(end - w.sim.now + 2500);
  assert.equal(read().wait.count, 1);
  assert.doesNotMatch(connectionBanner(read(), w.sim.now), /이름|U01|과반/);
  assert.match(connectionBanner(read(), w.sim.now, ['이름1']), /이름1/);
  await w.idle(61000);
  assert.equal(read().rules.ok.length, 4);
  assert.match(info().count, /3 \/ 7/);
  assert.match(info().note, /1명 더/);
  w.phones[1].conn.setOffline(true);
  await w.idle(1800);
  assert.match(info().count, /2 \/ 6/);
  assert.match(info().note, /2명 더/);
  w.phones[1].conn.setOffline(false);
  await w.idle(4000);
  assert.match(info().count, /3 \/ 7/);
  send(4);
  await w.idle(2000);
  assert.equal(read().phase, 'play');
  assert.equal(read().game.players.length, 8);
});

test('자동 진행 준비 안내는 실제 설정 시간과 만료 효과를 표시하고 과반을 요구하지 않는다', () => {
  const now = 1000, setup = { picked: ['A','B','C','D'] };
  const base = { strategy: true, talkMs: 120000, ok: [] };
  const note = (r, wait) => readyInfo({ setup, rules: { ...base, ...r }, wait }, now, true).note;
  assert.match(note({ read: false }), /최대 2분/);
  assert.match(note({ read: false, talkMs: 45000 }), /최대 45초/);
  assert.match(note({ read: true, talkUntil: 121000 }), /모두 준비하거나 시간이 끝나면 바로 시작/);
  assert.match(note({ read: true, talkUntil: 121000, offlineCount: 1 }), /끊김 1명.*계속/);
  assert.match(note({ read: false, talkUntil: 121000 }), /남은 시간은 그대로/);
  assert.match(note({ read: true }, { count: 1 }), /연결을 기다린 뒤 바로 시작/);
  assert.equal(note({ read: true, waitExpired: true, onlineReady: 0, offlineCount: 1 }), '곧 시작합니다');
});

test('#262: 조기 준비 종료의 공용·폰 공통 안내는 대기 인원·한도를 알리고 과반이나 추가 준비를 요구하지 않는다', () => {
  const pub = { phase: 'rules', setup: { picked: ['A','B','C','D'] },
    rules: { strategy: true, read: true, ok: ['A','B','C'], offlineCount: 1 },
    wait: { count: 1, until: 61000, goAt: null, earlyStrategy: true } };
  for (const host of [true, false]) {
    const info = readyInfo(pub, 1000, host);
    assert.equal(info.count, '작전 준비 종료');
    assert.equal(info.clock, '');
    assert.match(info.note, /연결이 끊긴 1명을 최대 1분만 기다린 뒤 시작/);
    assert.doesNotMatch(info.note, /과반|계속/);
  }
  assert.match(connectionBanner(pub, 2000), /59초<\/b> 남음/);
  pub.wait.count = 2;
  assert.match(readyInfo(pub, 2000).note, /끊긴 2명/);
});
