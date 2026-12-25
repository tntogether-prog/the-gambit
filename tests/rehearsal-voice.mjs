// node tests/rehearsal-voice.mjs
// 공용 화면의 낭독 문구만 계산한다. 음성 합성, 외부 요청, 비용 발생은 없다.
// 폰 전용 규칙과 단순 상태 표시를 제외하고 공백·문장부호를 포함한다.
// 같은 발화는 통째로 재사용한다고 가정한다. 실제 낭독 시간이나 과금량은 아니다.
import assert from 'node:assert/strict';
import { CONFIG } from '../config.js';
import { createRehearsal } from '../core/rehearsal.js';
import { PREPARATION_SECONDS, defaultPlan, savedOf } from '../core/day-plan.js';
import { GAMES } from '../core/registry.js';
import { roleProblem } from '../core/gambit-play.js';
import { REVIVAL_READ_MS, revivalGame, revivalConfig } from '../core/revival.js';
import { VIEWS } from '../ui/views.js';
import { guideFrames, voiceLines, dwell } from '../ui/lesson.js';
import { closingLines, revivalCue, narration } from '../ui/dealer-view.js';
import { spoken } from '../ui/speech.js';

const normalize = text => spoken(text).replace(/\s+/g, ' ').trim();
const plain = html => html.replace(/<[^>]+>/g, '').replace(/^\s*\d+\/\d+\s*/, '')
  .replaceAll('&lt;', '<').replaceAll('&gt;', '>').replaceAll('&quot;', '"')
  .replaceAll('&#39;', "'").replaceAll('&amp;', '&');

// presenter.js가 그림에서 분리해 읽는 예시 자막을 같은 순서로 모은다.
function scenes(id, n, cfg, rules) {
  const html = VIEWS[id].rulesHtml(n, cfg);
  const captions = [...html.matchAll(/<div class="demo-scene"([^>]*)>[\s\S]*?<p class="demo-cap">([\s\S]*?)<\/p>/g)]
    .map(m => [plain(m[2]), parseFloat(m[1].match(/--page-sec:([.\d]+)/)?.[1]) || 0]);
  assert.ok(captions.length && captions.every(([text]) => text), id + ' 시연 자막 확인');
  return guideFrames(GAMES.get(id).meta, n, cfg, captions, rules);
}

function roles(m) {
  if (m.kind === 'duel') return ['elim', 'final'];
  if (m.kind === 'revive') return ['revive'];
  if (m.id === 'heavy13' || m.id === 'time-auction') return ['elim', 'main', 'revival'];
  if (m.id === 'hit-stay') return ['classic', 'semi', 'final'];
  if (m.id === 'square-count') return ['main', 'tiebreak', 'final'];
  return m.kind === 'prison' ? ['elim'] : ['main', 'final'];
}

// 고정 대본의 제작량을 잡기 위해 자동 추첨 외에 수동 진행과 역할별 변형도 포함한다.
function catalog() {
  const fixed = new Set(), covered = new Set();
  for (const { meta: m } of GAMES.values()) {
    for (const role of roles(m)) for (let n = m.minPlayers; n <= m.maxPlayers; n++) {
      if (m.parity === 'even' && n % 2 || m.parity === 'odd' && !(n % 2)) continue;
      if (roleProblem(m.id, role, n, n) || role === 'revival' && revivalGame(n) !== m.id) continue;
      const extra = role === 'revival' ? revivalConfig(m.id) :
        role === 'tiebreak' ? { tieBreak: true, passCount: 1, need: 2 } : {};
      for (const gbEnabled of [false, true]) {
        const cfg = { ...CONFIG.games[m.id], role, gbEnabled, ...extra };
        const auto = { strategy: true, talkMs: PREPARATION_SECONDS * 1000, talkAllReady: true };
        const manual = role === 'main' ? { talkMs: cfg.talkMs, talkAllReady: cfg.talkAllReady } : {};
        for (const rules of [auto, manual]) {
          for (const line of scenes(m.id, n, cfg, rules).flatMap(voiceLines)) {
            const text = normalize(line);
            assert.ok(text && !/undefined|NaN|&\w+;/.test(text), m.id + ' 낭독 문구 확인');
            fixed.add(text);
          }
        }
      }
      covered.add(m.id);
    }
  }
  assert.equal(covered.size, GAMES.size);
  assert.equal(covered.size, 32, '등록 종목 수가 달라졌으면 고정 대본 범위를 검토하세요.');
  // 실제 부활전은 여러 조가 각 종목의 전용 설명을 한 번만 듣는다.
  for (const id of ['heavy13', 'time-auction']) {
    const step = { kind: 'revive', stage: 'brief', readUntil: REVIVAL_READ_MS, groups: [{ id }] };
    const pub = { phase: 'setup', dealer: { serial: 1, step } };
    for (let ms = 0; ms < REVIVAL_READ_MS; ms += 1000) fixed.add(normalize(revivalCue(pub, ms).text));
  }
  console.log('종목 수', covered.size);
  return fixed;
}

async function session() {
  const room = await createRehearsal({ n: 17, profile: 'regular', seed: 731 });
  const { engine, sim } = room;
  const start = sim.now, lines = [];
  const emit = text => { if (text) lines.push(normalize(text)); };
  const command = (name, args) => {
    const result = engine.command(name, args);
    assert.ok(result.ok, result.error || name);
  };
  let lessonNo, lessonEnd, lastKey, lastWarning;
  // 일반 게임의 발표는 공용 화면과 같은 키로 중복 제거한다.
  engine.onChange = () => {
    const p = engine.pub;
    if (p.phase === 'rules' && !p.rules.read && lessonNo !== p.rules.n) {
      const { gameId: id, picked, role, gbEnabled } = p.setup;
      const frames = scenes(id, picked.length, { ...CONFIG.games[id], role, gbEnabled }, p.rules);
      lessonNo = p.rules.n;
      lessonEnd = sim.now + frames.reduce((ms, f) => ms + dwell(f), 0);
      frames.flatMap(voiceLines).forEach(emit);
    }
    if (!p.game || !['play', 'result'].includes(p.phase)) return;
    const { id, gid, view } = p.game;
    const end = p.phase === 'result';
    const a = (end ? VIEWS[id].announceResult : VIEWS[id].announce)?.(view);
    if (!end && !a) return;
    const key = gid + ':' + (end ? 'end' : a.key);
    if (lastKey === key) return;
    lastKey = key;
    const text = a ? narration(id, view, a.text, sim.now) : '';
    if (end) closingLines(p, uid => engine.s.roster[uid].name, text).forEach(emit);
    else emit(text);
  };
  try {
    // 시작 버튼을 바로 누르는 경우의 host-rehearsal.js 대기실 멘트.
    emit('아직 준비 중인 분이 있습니다. 준비가 되면 준비 버튼을 눌러 주세요.');
    while (engine.pub.roster.some(r => !r.ready)) {
      assert.ok(sim.now - start < 90000, '전원 준비 시간 초과');
      await sim.advance(1000);
    }
    const plan = defaultPlan(17, 6, { after: 3, count: 2 }, null, 'one', true);
    command('plan.save', { plan: savedOf(plan) });
    command('dealer.start');
    emit('모두 준비됐습니다. 첫 번째 메인 매치를 추첨합니다.');
    await sim.advance(1000);
    // 실제 브라우저 대신 1초마다 설명 종료·부활전 장면·30초 경고를 확인한다.
    while (engine.pub.phase !== 'lobby') {
      const p = engine.pub;
      assert.ok(sim.now - start < 9 * 3600000, '가상 모임이 9시간 안에 끝나지 않았습니다.');
      assert.ok(!engine.halted && !p.dealer?.issue, p.dealer?.issue || '엔진 중단');
      const cue = revivalCue(p, sim.now);
      if (cue && lastKey !== cue.key) { lastKey = cue.key; emit(cue.text); }
      if (p.phase === 'rules' && !p.rules.read && lessonEnd <= sim.now) command('rules.read', { n: p.rules.n });
      const v = p.game?.view;
      if (p.phase === 'play' && p.game.id === 'two-thirds' && v.phase === 'pick' && v.deadline !== lastWarning) {
        const sec = Math.ceil((v.deadline - sim.now) / 1000);
        if (sec > 5 && sec <= 30) {
          emit('숫자 제출 마감까지 ' + sec + '초 남았습니다.');
          lastWarning = v.deadline;
        }
      }
      await sim.advance(1000);
    }
    assert.ok(engine.finished() && !engine.s.lastError, engine.s.lastError || '우승자 미확정');
    assert.equal(engine.aliveIds().length, 1);
    assert.equal(engine.s.eve.revivalDone?.winners.length, 2);
    console.log('17명 완주 · 부활 2명 · 가상 경과 초', (sim.now - start) / 1000);
    return lines;
  } finally {
    room.close();
  }
}

function stats(lines) {
  const list = [...lines];
  return { 발화: list.length, 글자: [...list.join('')].length };
}
const fixed = catalog();
const run = await session();
const unique = new Set(run);
console.log('32종 고정 설명과 부활전 전용 안내', stats(fixed));
console.log('모임 한 번 전체', stats(run));
console.log('모임 내 같은 멘트 재사용', stats(unique));
console.log('고정 대본에 없는 추가 발화', stats([...unique].filter(line => !fixed.has(line))));
console.log('고정 대본과 모임 대사 합집합', stats(new Set([...fixed, ...unique])));
