import test from 'node:test';
import assert from 'node:assert/strict';
import { RehearsalBot } from '../core/rehearsal-bot.js';
import { makeRng } from '../core/rng.js';

function phone(seed = 10, profile, config) {
  const sent = [];
  const pub = { phase: 'lobby', roster: [{ id: 'A', ready: false }] };
  const session = {
    uid:'A', registered:true, inRoster:true, online:true, pub,
    send(type, payload) { sent.push({ type, ...payload }); },
    sendGame(a) { sent.push(a); },
  };
  const bot = new RehearsalBot({ session, rng: makeRng(seed), profile, config });
  return { bot, session, pub, sent };
}

test('리허설 폰은 개인별 시각에 준비한다. 자동 대진은 상의 전에 누르지 않는다', () => {
  const { bot, pub, sent } = phone(1);
  const novice = phone(1,'novice').bot, expert = phone(1,'expert').bot;
  for (const b of [bot, novice, expert]) assert.equal(b.tick(0), false);
  assert.ok(expert.at < bot.at && bot.at < novice.at && novice.at < 90000);
  assert.notEqual(bot.speed, phone(2).bot.speed);
  assert.equal(bot.tick(bot.at), true);
  assert.deepEqual(sent.pop(), {type:'ready', on:true});
  pub.phase = 'rules';
  pub.setup = { picked:['A'] };
  pub.rules = { n:6, g:5, ok:[], talkAllReady:true, talkMs:300000 };
  assert.equal(bot.tick(100000), false);
  assert.equal(bot.tick(150000), false);
  delete pub.rules.talkMs;
  pub.rules.talkUntil = 450000;
  assert.equal(bot.tick(150000), false);
  assert.ok(bot.at < pub.rules.talkUntil && bot.tick(bot.at));
  assert.deepEqual(sent.pop(), {type:'rulesOk', on:true, g:5});
});

test('리허설 부활 신청자만 읽기 종료 후 준비하고, 생존자는 휴식 중 별도 응답한다', () => {
  const { bot, pub, sent } = phone();
  pub.phase = 'setup';
  const step = { kind:'revive', stage:'enroll', eligible:['A'], joined:[] };
  pub.dealer = { serial:4, at:0, until:60000, step };
  bot.tick(0);
  assert.ok(bot.at < 60000 && bot.tick(bot.at));
  assert.equal(sent.pop().type,'revivalJoin');
  step.joined.push('A');
  assert.equal(bot.tick(59000), false);
  Object.assign(step,{ stage:'brief', ready:[], readUntil:120000 });
  Object.assign(pub.dealer,{ serial:5, at:60000, until:420000 });
  assert.equal(bot.tick(119999), false);
  assert.equal(bot.tick(120000), false);
  assert.ok(bot.tick(bot.at));
  assert.deepEqual(sent.pop(),{type:'revivalReady', serial:5, on:true});
  pub.phase = 'play';
  pub.revivalRest = { at:200000, until:380000, players:['A'], ok:[] };
  pub.game = { id:'heavy13', players:['B','C','D','E'] };
  assert.equal(bot.tick(200000), false);
  assert.ok(bot.tick(bot.at));
  assert.deepEqual(sent.pop(),{type:'revivalRestReady', at:200000, on:true});
  pub.revivalRest.ok.push('A');
  assert.equal(bot.tick(300000),false);
  assert.equal(sent.length,0);
});

test('시간 경매는 공개 예산과 공통 시계를 사용하고 멈춘 시간과 남의 정보는 쓰지 않는다', () => {
  const { bot, session, pub, sent } = phone(9, 'regular', { games:{'time-auction':{budgetMs:30000}} });
  const view = { phase:'run', round:1, rounds:1, startAt:1000 };
  pub.phase = 'play';
  pub.game = { id:'time-auction', gid:1, players:['A','B'], view };
  session.priv = { gid:1, view:{ holding:true, inPlayoff:true, get bal(){ throw Error('잔액 조회'); } } };
  assert.equal(bot.tick(1100),false);
  const release = bot.at;
  assert.ok(release >= 1000 + 30000*.76 && release <= 1000 + 30000*1.24);
  pub.paused = true;
  assert.equal(bot.tick(release),false);
  pub.paused = false;
  view.startAt += 20000;
  assert.equal(bot.tick(release),false);
  assert.equal(bot.tick(release + 20000),true);
  assert.deepEqual(sent.pop(),{t:'up', r:1});
  pub.game.gid = 2;
  view.role = 'revival';
  view.startAt = 90000;
  assert.equal(bot.tick(90000),false); // 이전 경기의 폰 데이터
  session.priv.gid = 2;
  assert.equal(bot.tick(90000),false);
  assert.ok(bot.at >= 90000 + 120000*.76 && bot.at <= 90000 + 120000*1.24);
});

test('자동 동점전은 연결 확인을 기다렸다가 네모 세기 공개 문제에만 답한다', () => {
  const { bot, session, pub, sent } = phone();
  pub.dealer = { step:{kind:'tiebreak'} };
  pub.phase = 'rules';
  pub.rules = { n:1, g:1, ok:[], read:true };
  pub.setup = { picked:['A','B'] };
  assert.equal(bot.tick(0),false);
  assert.equal(bot.tick(20000),false);
  const q = { grid:[[1,2],[3,4]], target:3, kind:'num', deadline:85000 };
  pub.phase='play';
  pub.game={ gid:28, id:'square-count', players:['A','B'], view:{phase:'q', tieBreak:true, qNo:1, q} };
  session.priv={ gid:28, view:{ lockUntil:0 } };
  assert.equal(bot.tick(25000),false);
  assert.ok(bot.at < q.deadline && bot.tick(bot.at));
  assert.equal(sent.length,1);
  assert.equal(sent[0].t,'answer');
  assert.equal(sent[0].q,0);
});
