import test from 'node:test';
import assert from 'node:assert/strict';
import { CONFIG } from '../config.js';
import { GAME_LIST, GAMES } from '../core/registry.js';
import { lesson, guideFrames, playGuide, voiceLines, dwell } from '../ui/lesson.js';
import { spoken } from '../ui/speech.js';
import { VIEWS } from '../ui/views.js';
import { World } from './helpers/world.js';

function script(id, n, role = 'main', gbEnabled = false) {
  const m = GAMES.get(id).meta, cfg = { ...CONFIG.games[id], role, gbEnabled };
  const html = VIEWS[id].rulesHtml(n, cfg);
  const captions = [...html.matchAll(/class="demo-scene" style="([^"]*)"[\s\S]*?class="demo-cap"><b>[^<]*<\/b> (.*?)<\/p>/g)]
    .map(match => [match[2].replaceAll('&quot;', '"'), Number(match[1].match(/--page-sec:([.\d]+)s/)?.[1]) || 0]);
  const frames = guideFrames(m, n, cfg, captions, role === 'main' ? { talkMs: cfg.talkMs, talkAllReady: cfg.talkAllReady } : {});
  return { html, captions, frames, ...lesson(m, n, cfg) };
}

test('32종 시연은 인원·역할·갬빗별로 빈 장면 없이 목표 → 한 판 → 준비 순서이며 규칙은 3~5개', () => {
  for (const { meta: m } of GAME_LIST) {
    const complex = ['heavy13','russian-roulette','piggy-bank','sniper-holdem','formula-tower','hit-stay'].includes(m.id);
    // #252: 결! 합!·컬러 링크만 완결된 문장을 위해 시험 상한을 2초 더 허용한다.
    const limit = m.id === 'two-thirds' ? 100 : complex ? 75 : ['gyeol-hap', 'color-link'].includes(m.id) ? 47 : m.kind === 'duel' ? 45 : 60;
    for (let n = m.minPlayers; n <= m.maxPlayers; n++) {
      for (const role of ['main','semi','death','final']) for (const gb of [true,false]) {
        const { captions, frames, html, goal, rules } = script(m.id, n, role, gb);
        assert.ok(goal && rules.length >= 3 && rules.length <= 5 && rules.every(Boolean), m.id);
        assert.ok(captions.length >= 3 && frames.length <= 64);
        assert.equal(frames[0].title, '게임 목표');
        const talk = role === 'main' && CONFIG.games[m.id]?.talkMs;
        assert.equal(frames.at(-1).title, talk ? '자유 상의' : '시작 준비');
        if (talk) assert.match(frames.slice(-2).map(f => f.text).join(' '), m.id === 'two-thirds' ? /5분 동안 자유롭게 대화.*모두 준비되면 바로 시작/ : /2분 동안 상의/);
        for (const f of frames) {
          assert.ok(f.text && (f.graphic || captions[f.demo]), m.id);
          if (f.demo != null && f !== frames.at(-1)) assert.equal(f.line, captions[f.demo][0]);
          assert.equal(voiceLines(f).length, f.intro ? 2 : 1);
          if (f.intro) assert.deepEqual(voiceLines(f), [m.name.replace(/ II$/, ' 투'), ...voiceLines({ line: goal })]);
        }
        assert.doesNotMatch([html,goal,rules,frames.map(f => f.text)].join(' '), /undefined|NaN/);
        const seconds = frames.reduce((a, f) => a + dwell(f), 0) / 1000;
        assert.ok(seconds <= limit, `${m.id} ${n}명 ${role} ${seconds}초 > ${limit}초`);
      }
    }
  }
});

test('32종 설명에 실제 시간 초과 판정이 빠지지 않는다', () => {
  const expected = {
    'square-count': [/정답이 없으면 점수 없이 다음 문제로 넘어가/],
    heavy13: [/못하면 앱이 대신 내고 놓/],
    'black-white': [/첫 선.*추첨/, /남은 가장 작은 숫자/],
    'black-white-2': [/첫 선.*추첨/, /앱이 0을 내/],
    'gyeol-hap': [/안 외치면 넘어가고/, /번호를 못 대면 1점을 잃어요/],
    hexagon: [/90초 동안 버저가 없으면 판을 닫/, /버저를 누르고 못 고르면 1점을 잃어요/, /동점 뒤 마지막 판에서는 바로 져요/],
    'formula-signal': [/비밀식은 앱이 정/, /못 낸 추측은 색 힌트가 없/],
    'time-auction': [/예고.*끝나기 전에 뗀.*빠져/, /내 시간을 다 쓰면 내 입찰이 끝/],
    'russian-roulette': [/못 고르면 앱이 1크레딧으로 1번과 2번을 공개 조사/],
    'piggy-bank': [/못 넣으면 다음 사람에게 검정 1개/, /답 못 하면 −1점/, /의심·도전은 건너뛰/],
    'wall-baduk': [/못하면 앱이 대신 둬/],
    'wall-baduk-2': [/못하면 앱이 대신 둬/],
    gradation: [/배치를 못 하면 앱이 정/, /남은 맨 왼쪽 통/],
    'indian-poker': [/시간 안에 베팅하지 않으면 포기/],
    'double-sided-poker': [/베팅 시간이 끝나면 포기/, /양면에 답하지 못하면 공개/],
    monorail: [/90초를 넘기면 그 판을 져/, /증명 시간 안에 못 이으면 선언한 쪽이 이겨/],
    'twelve-janggi': [/90초를 넘기면 그 판을 져/],
    'nine-mens-morris': [/90초를 넘기면 그 판을 져/],
    'laser-janggi': [/60초를 넘기면 그 판을 져/],
    'point-omok': [/세 점을 못 고르면 앱이 고르/, /안 걸면 각 점에 1씩/],
    'card-janggi': [/순서를 못 짜면 앱이 정/, /수를 못 두면 상대가, 상대도 안 두면 앱/],
    'color-link': [/3분 안에 못 두면 상대가 1점을 얻어요/, /증명 시간을 넘기면 선언한 사람이 1점을 얻어요/],
    'hit-stay': [/못 고르면 첫 카드 공개/, /베팅은 포기/, /카드 받기는 멈춤/],
    'sniper-holdem': [/45초를 넘기면 포기/, /30초를 넘기면 다음 사람/, /못 나누면 칩이 적은 사람부터 고르게/],
    'formula-tower': [/아무도 안 부르면 0점/, /시간 안에 못 마치면 실패예요/],
    'two-thirds': [/내지 않으면 평균에서 빠져/, /벌점 101점/],
    'lone-number': [/안 낸 사람도 0점/, /동점끼리 다시 고를 때 안 내면 겹친 사람보다 뒤/],
    'trust-pairs': [/짝이 안 내면 나는 뭘 냈든 2점, 안 낸 짝은 0점/],
    'price-market': [/확정하지 않으면 매출은 0, 가격 횟수는 그대로/],
    'doubt-bet': [/선언을 못 하면 앱이 대신 정하고 2점을 잃어요/, /베팅을 확정하지 않아도 2점을 잃어요/],
    'bluff-relay': [/처음 보낼 때 시간을 넘기면 벌점 3점/, /받은 뒤 시간을 넘기면 표식을 떠안고 벌점 1점/],
    'split-steal': [/확정하지 않으면 나눠 갖기/],
  };
  assert.deepEqual(Object.keys(expected).sort(), GAME_LIST.map(g => g.meta.id).sort());
  for (const { meta } of GAME_LIST) for (const n of [meta.minPlayers, meta.maxPlayers]) {
    for (const role of ['main', 'semi', 'death', 'final']) {
      const { frames } = script(meta.id, n, role);
      const lines = frames.map(f => f.line).join(' ');
      for (const pattern of expected[meta.id]) assert.match(lines, pattern, meta.id + ' ' + n + ' ' + role);
      const lastDemo = frames.findLastIndex((f, i) => i < frames.length - 1 && f.demo != null);
      if (meta.id !== 'two-thirds') assert.ok(frames.every((f, i) => !f.exception || i > lastDemo), meta.id);
    }
  }
});

test('의심 베팅의 선언·베팅 두 미응답 벌점이 각각 자막·큰 칸·읽는 말에 있다', () => {
  for (const n of [5, 8, 9]) {
    const f = script('doubt-bet', n).frames.find(f => f.exception && f.title === '시간이 끝나면');
    assert.ok(f);
    assert.match(f.text, /선언을 못 하면 앱이 대신 정하고 2점을 잃어요\. 베팅을 확정하지 않아도 2점을 잃어요\./);
    assert.deepEqual(f.graphic.split('|'), ['선언 못 하면 −2점', '베팅 안 하면 −2점']);
    assert.equal(spoken(voiceLines(f)[0]), '선언을 못 하면 앱이 대신 정하고 이 점을 잃어요. 베팅을 확정하지 않아도 이 점을 잃어요.');
  }
});

test('평균의 양쪽 거리·누적, 혼자 숫자 8~20명, 협력과 배신 양쪽 순서와 시간·홀수 쉼', () => {
  const avg = script('two-thirds', 20);
  assert.match(avg.frames.map(f => f.text).join(' '), /45.*평균에서 빠져.*101점.*108점.*여덟 명.*이름 없이.*60.*40.*45.*5.*35.*5점.*7점.*12점.*여덟 판.*2분 30초.*30초.*한 번.*휴대폰.*5분.*혼자.*함께.*헷갈리게.*모두 준비/);
  assert.match(avg.goal, /여덟 판/);
  assert.match(avg.rules.join(' '), /2분 30초.*대화.*모두 확정.*30초 전.*아직 안 낸/);
  assert.match(avg.html, /마감 30초 전 알림/);
  assert.match(avg.html, /8판 · 벌점/);
  assert.match(avg.frames.flatMap(voiceLines).join(' '), /평균에서 빠져.*백일 점.*백팔 점.*십이 점.*여덟 판.*30초가 남으면.*함께 의논/);
  assert.match(avg.html, /낸 숫자 없음.*평균에서 제외.*7 \+ 101.*108점/);
  assert.match(avg.frames.at(-1).graphic, /모두 준비하면 시작/);
  assert.match(avg.html, /480 ÷ 8/);
  const other = avg.frames.find(f => f.title === '다른 사람');
  assert.match(other.text, /같은 판에 35를 낸 사람.*5점/);
  assert.match(spoken(voiceLines(other)[0]), /같은 판에 35를 낸 사람.*오 점/);
  assert.ok(dwell(avg.frames.find(f => f.title === '미제출 벌점')) >= 7000);
  for (let n = 8; n <= 20; n++) {
    const lone = script('lone-number', n);
    assert.ok(lone.html.includes('1부터 ' + n + '까지'));
    assert.ok(lone.html.includes('5를 혼자 냈으니 ' + (n - 4) + '점'));
    assert.ok(lone.html.includes('합계 ' + (n + 5) + '점'));
    const pair = script('trust-pairs', n);
    assert.match(pair.html, /나 · 지아.*짝 · 민수/);
    assert.match(pair.html, /나 3 · 짝 3.*나 0 · 짝 5.*나 5 · 짝 0.*나 1 · 짝 1/);
    assert.equal(pair.html.includes('한 명은 쉬고'), !!(n % 2));
    assert.ok(pair.html.includes((n <= 12 ? '2분' : n <= 16 ? '2분 30초' : '3분') + ' 안에'));
    assert.ok(pair.html.includes(Math.min(12, n + n % 2 - 1) + '판 뒤'));
    assert.equal(pair.frames.at(-1).demo, pair.captions.length - 1);
  }
  assert.deepEqual(voiceLines({ line: '1번 시장 1점, 3점, 0점, 101점.' }), ['첫 번째 시장 일 점, 삼 점, 영 점, 백일 점.']);
  assert.match(script('doubt-bet', 8).frames.map(s => s.text).join(' '), /다섯 명.*6개.*2점권.*전체 개수.*확정하지 않아도 2점/);
  assert.match(script('split-steal', 3).frames.at(-2).line, /확정하지 않으면 나눠 갖기/);
});

test('시연의 흐름을 유지하고, 메인 매치에서 감옥동 탈락 조건을 읽지 않는다', () => {
  for (const { meta } of GAME_LIST) {
    const { frames } = script(meta.id, meta.maxPlayers, meta.kind);
    const demos = frames.flatMap((frame, i) => frame.demo != null && i < frames.length - 1 ? [i] : []);
    assert.ok(demos.length >= 3, meta.name);
    assert.equal(demos.at(-1) - demos[0], demos.length - 1, meta.name);
  }
  assert.doesNotMatch(script('heavy13', 7).frames.map(f => f.line).join(' '), /탈락/);
  assert.match(script('heavy13', 7, 'elim').frames.at(-2).line, /두 명이 탈락/);
  assert.match(script('time-auction', 6).frames.at(-2).text, /신호/);
});

test('진행자 음성은 숫자를 한글로 읽을 때도 가점과 벌점을 구분한다', () => {
  const say = line => spoken(voiceLines({ line })[0]);
  assert.equal(say('성공 +1점, 실패 −1점이에요.'), '성공 플러스 일 점, 실패 마이너스 일 점이에요.');
  assert.equal(say('− 2점, -1점, 1.5점'), '마이너스 이 점, 마이너스 일 점, 1.5점');
  for (const id of ['gyeol-hap', 'hexagon', 'formula-tower']) {
    const scores = script(id, 2).frames.filter(f => /−[12]점/.test(f.line));
    assert.ok(scores.length, id);
    for (const f of scores) assert.match(say(f.line), /마이너스 [일이] 점/);
  }
});

function setup(opts = {}, frames = ['하나', '둘', '셋'].map(line => ({ line, text: line, sec: 5 }))) {
  let now = 0, serial = 0, done = 0;
  const timers = new Map(), seen = [];
  const clock = {
    setTimeout(fn, ms) { timers.set(++serial, { at: now + ms, fn }); return serial; },
    clearTimeout(i) { timers.delete(i); },
  };
  const advance = dt => {
    const until = now + dt;
    for (;;) {
      const first = [...timers].sort((a, b) => a[1].at - b[1].at)[0];
      if (!first || first[1].at > until) break;
      now = first[1].at;
      timers.delete(first[0]);
      first[1].fn();
    }
    now = until;
  };
  const player = playGuide(frames, { clock, show: (i, detail) => seen.push({ i, ...detail }), onFinish: () => done++, ...opts });
  return { ...player, advance, done: () => done, state: () => seen.at(-1) };
}

test('꺼짐·미지원·차단·오류도 마지막 장면까지 기다리고 완료는 한 번만 알린다', () => {
  for (const voice of [null, () => false, (_, end) => { end('blocked'); return true; }, (_, end) => { end('error'); return true; }]) {
    const p = setup({ voice });
    p.advance(14999); assert.equal(p.done(), 0); assert.equal(p.state().i, 2);
    p.advance(1); assert.equal(p.done(), 1);
    p.move('toggle'); p.advance(16000); p.move('finish');
    assert.equal(p.done(), 1);
  }
  const blocked = setup({ voice: () => true });
  blocked.advance(18999); assert.equal(blocked.done(), 0);
  blocked.advance(1); assert.equal(blocked.done(), 1);
});

test('음성 시작과 장면이 맞고 끝을 놓치면 장면별로 복구한다. 멈춤·이전·다음·이탈 뒤 옛 음성은 무시한다', () => {
  const calls = [];
  const p = setup({ voice(line, end, start) { calls.push({ line, end, start }); return true; }, stop() { calls.at(-1)?.end('stop'); } });
  calls[0].start(); calls[0].end('end'); p.advance(5000);
  assert.equal(p.state().i, 0); calls[1].start(); assert.equal(p.state().i, 1);
  p.move('toggle'); p.advance(60000); assert.ok(p.state().paused); assert.equal(p.done(), 0);
  p.move('prev'); assert.equal(p.state().i, 0); p.move('next'); assert.equal(p.state().i, 1);
  p.move('toggle'); assert.deepEqual(calls[2].line, ['둘']); calls[2].start();
  p.advance(11999); assert.equal(calls.length, 3); p.advance(1); assert.equal(calls.length, 4);
  calls[3].start(); assert.equal(p.state().i, 2); p.advance(6000); assert.equal(p.done(), 0);
  p.close(); calls[3].end('end'); calls[1].start(); p.advance(30000); assert.equal(p.done(), 0);
});

test('폰은 장면을 따라가다가 혼자 조작하고 다시 합류한다. 공용 화면에 완료를 보내지 않는다', () => {
  const p = setup({ follow: true, initial: 1 });
  p.advance(60000); assert.equal(p.state().i, 1);
  p.move('prev'); p.sync({ scene: 2 }); assert.equal(p.state().i, 0);
  p.move('follow'); assert.equal(p.state().i, 2);
  p.sync({ scene: 1, held: true }); assert.ok(p.state().paused);
  p.move('again'); p.advance(30000); p.move('finish'); assert.equal(p.done(), 0);
  const q = setup({ initial: 2, held: true });
  q.advance(60000); assert.equal(q.done(), 0);
  q.move('toggle'); q.advance(5000); assert.equal(q.done(), 1);
});

test('방 재접속 시 공용 위치·멈춤을 복구하고 옛 장면은 거절한다. 상의 시계는 한 번만 연다', async () => {
  const w = new World({ seed: 731 });
  await w.openRoom();
  for (let i = 0; i < 8; i++) await w.addPhone('연습' + i);
  await w.idle(3000);
  w.cfg.games = CONFIG.games;
  w.engine.gameCfg = CONFIG.games;
  w.cmd('setup.open'); w.cmd('setup.game', { id: 'lone-number' });
  await w.readyCommand('setup.rules');
  const { n, g } = w.pub.rules;
  const send = (scene, held = false) => w.cmd('rules.scene', { n, scene, held });
  const at = w.s.lastAt;
  for (const x of [null, -1, 0.25, 64]) assert.equal(send(x).ok, false);
  assert.ok(send(4, true).ok); assert.equal(at, w.s.lastAt);
  await w.idle(1200);
  assert.equal(w.phones[0].session.pub.rules.scene, 4);
  assert.equal(w.pub.rules.talkUntil, undefined);
  await w.bootHost({ freshConn: true }); await w.idle(1200);
  assert.equal(w.pub.rules.scene, 4); assert.equal(w.pub.rules.held, true);
  assert.ok(w.cmd('rules.read', { n }).ok);
  const until = w.pub.rules.talkUntil;
  assert.ok(until); assert.equal(send(1).ok, false);
  await w.idle(1200);
  assert.equal(w.phones[0].session.pub.rules.talkUntil, until);
  await w.bootHost({ freshConn: true });
  assert.equal(w.pub.rules.talkUntil, until);
  assert.equal(w.pub.rules.talkMs, undefined);
  const last = () => guideFrames(GAMES.get('lone-number').meta, 8, CONFIG.games['lone-number'],
    script('lone-number', 8).captions, w.pub.rules).at(-1);
  assert.equal(last().title, '자유 상의');
  assert.match(last().line, /남은 시간/);
  assert.doesNotMatch(last().line, /2분/);
  assert.ok(w.cmd('rules.reread').ok);
  assert.equal(last().title, '자유 상의');
  assert.equal(w.pub.rules.g, g); assert.equal(w.pub.rules.scene, undefined); assert.equal(send(2).ok, false);
  w.cmd('rules.read', { n: w.pub.rules.n });
  assert.equal(w.pub.rules.talkUntil, until);
});

test('평균의 3분의 2: 여덟 판 기본과 다른 판의 기존 방도 동일한 설정을 설명한다', () => {
  const m = GAMES.get('two-thirds').meta;
  for (const rounds of [8, 10, 3]) {
    const cfg = { ...CONFIG.games['two-thirds'], rounds };
    const word = rounds === 8 ? '여덟' : rounds === 10 ? '열' : '3';
    const d = lesson(m, 8, cfg);
    assert.ok(d.goal.includes(word + ' 판'));
    assert.ok(d.rules.join(' ').includes(word + ' 판'));
    assert.ok(VIEWS[m.id].rulesHtml(8, cfg).includes(rounds + '판 · 벌점'));
  }
});

test('평균의 3분의 2 무음 설명은 전체 장면의 읽을 시간을 지키고 한 번만 완료한다', () => {
  const { frames } = script('two-thirds', 8);
  const total = frames.reduce((ms, f) => ms + dwell(f), 0);
  assert.ok(total >= 90000 && total <= 100000, total);
  const p = setup({}, frames);
  for (let i = 0; i < frames.length; i++) {
    assert.equal(p.state().i, i);
    p.advance(dwell(frames[i]) - 1);
    assert.equal(p.state().i, i);
    assert.equal(p.done(), 0);
    p.advance(1);
  }
  assert.equal(p.done(), 1);
  p.advance(300000);
  assert.equal(p.done(), 1);
});
