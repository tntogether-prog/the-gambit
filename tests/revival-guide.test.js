import test from 'node:test';
import assert from 'node:assert/strict';
import { REVIVAL_READ_MS, revivalGroups, revivalWinner } from '../core/revival.js';
import { getResult } from '../games/heavy13.logic.js';
import { drawHtml, revivalCue } from '../ui/dealer-view.js';

function brief(n, count) {
  const joined = Array.from({ length: n }, (_, i) => 'U' + i);
  const groups = revivalGroups(joined, count, ids => ids);
  const at = 1000;
  const readUntil = at + REVIVAL_READ_MS * new Set(groups.map(g => g.id)).size;
  const step = { kind: 'revive', stage: 'brief', round: { count }, groups, joined, ready: [], readUntil };
  return { phase: 'setup', dealer: { step, serial: 12, order: [], at, until: readUntil + 300000 } };
}
const screen = (p, now, me = null) => drawHtml(p.dealer, { now, me, name: id => '<' + id + '>' });

test('부활전 · 무거운 13 두 조가 함께 60초 동안 같은 장면과 대사를 한 번씩 본다', () => {
  const p = brief(9, 2), { at, step } = p.dealer;
  assert.equal(step.readUntil - at, 60000);
  const cues = new Set();
  for (let now = at; now < step.readUntil; now += 7500) {
    const cue = revivalCue(p, now);
    assert.deepEqual(cue, revivalCue(p, now + 7499));
    assert.ok(!cues.has(cue.key));
    cues.add(cue.key);
    const html = screen(p, now);
    assert.match(html, /1조 · 2조 · 무거운 13/);
    assert.match(html, /&lt;U0&gt;/);
    assert.ok(html.includes('data-until="' + (now + 7500) + '"'));
    assert.ok(html.includes(cue.text) && screen(p, now, 'U0').includes(cue.text));
    assert.match(html, /class="lesson revival-guide"/);
    assert.doesNotMatch(html, /class="rule-list"|data-act="revivalReady"|14라운드|하위 .*탈락/);
    assert.doesNotMatch(screen(p, now, 'U0'), /class="rule-list"/);
  }
  assert.equal(cues.size, 8);
  assert.match(revivalCue(p, at).text, /7라운드/);
  assert.match(revivalCue(p, step.readUntil - 1).text, /조 1위는 부활.*0점 동률.*네모 세기 2승/);
  assert.equal(revivalCue(p, step.readUntil), null);
  assert.match(screen(p, step.readUntil, 'U0'), /작전 준비 완료/);
  assert.match(screen(p, step.readUntil, 'U0'), /class="rule-list"/);
  assert.doesNotMatch(screen(p, step.readUntil), /class="lesson revival-guide"/);
  assert.doesNotMatch(screen(p, step.readUntil, '관전자'), /data-act="revivalReady"/);
  assert.doesNotMatch(screen(p, p.dealer.until, 'U0'), /data-act="revivalReady"/);
});

test('부활전 · 4명과 3명 조는 무거운 13 다음 시간 경매로 전환하고 이어 가기 위치를 지킨다', () => {
  const p = brief(7, 2), { at, step } = p.dealer;
  const second = at + REVIVAL_READ_MS;
  assert.equal(step.readUntil - at, 120000);
  assert.match(revivalCue(p, second - 1).key, /heavy13/);
  assert.match(revivalCue(p, second).text, /시간 경매.*120초.*12번/);
  const html = screen(p, second);
  assert.match(html, /2조 · 시간 경매/);
  assert.doesNotMatch(html, /class="rule-list"|300초|600초|19번/);
  assert.equal((screen(p, step.readUntil).match(/class="rule-list"/g) || []).length, 2);
  const restored = JSON.parse(JSON.stringify(p));
  restored.dealer.at = second + 15000;
  const cue = revivalCue(restored, restored.dealer.at);
  assert.match(cue.text, /공통 시계/);
  assert.deepEqual(cue, revivalCue(p, restored.dealer.at));
  assert.match(revivalCue(p, second + 30000).text, /낙찰자와 낙찰 시간만.*최고 시간이 같으면 유찰/);
  assert.match(revivalCue(p, step.readUntil - 1).text, /조 1위는 부활.*공동 1위.*네모 세기 2승/);
  assert.equal(revivalCue(p, step.readUntil), null);
});

test('부활전 · 신청·일시정지·종료·다른 경기에는 설명을 읽지 않는다', () => {
  const p = brief(3, 1), now = p.dealer.at;
  assert.match(revivalCue(p, now).text, /시간 경매/);
  assert.equal(revivalCue(p, now - 1), null);
  assert.equal(revivalCue({ ...p, paused: true }, now), null);
  assert.equal(revivalCue({ ...p, phase: 'play' }, now), null);
  assert.equal(revivalCue(null, now), null);
  p.dealer.issue = '확인 중';
  assert.equal(revivalCue(p, now), null);
  assert.match(screen(p, now), /class="rule-list"/); // 장면을 표시할 수 없어도 글 설명은 남긴다.
  delete p.dealer.issue;
  for (const stage of ['enroll', 'done']) {
    p.dealer.step.stage = stage;
    assert.equal(revivalCue(p, now), null);
  }
});

// 음성 합성 없이 숫자 발음을 풀어 보수적으로 분량만 검산한다.
// 초당 4음절, 문장/쉼표 사이 0.35초, 여유 0.5초. 실제 장치의 시작 지연·읽기 속도는 보장하지 않는다.
function estimatedMs(text) {
  const digits = '영일이삼사오육칠팔구';
  const expanded = text.replace(/\d+(?:\.\d+)?/g, token => {
    const [whole, decimal] = token.split('.');
    const n = Number(whole);
    assert.ok(n < 1000, '새 숫자 읽기 범위 검토');
    const unit = (v, suffix) => v ? (v === 1 ? '' : digits[v]) + suffix : '';
    return (unit(Math.floor(n/100), '백') + unit(Math.floor(n/10)%10, '십') + (n%10 || !n ? digits[n%10] : '')) +
      (decimal ? '점' + [...decimal].map(d => digits[Number(d)]).join('') : '');
  }).replace(/B/g, '비');
  assert.doesNotMatch(expanded, /[A-Za-z0-9]/);
  const syllables = (expanded.match(/[가-힣]/g) || []).length;
  const breaks = (expanded.trim().replace(/[.!?]$/, '').match(/[,.!?]/g) || []).length;
  return syllables * 250 + breaks * 350 + 500;
}

test('부활전 · 16장면 낭독 분량과 해요체, 제목·시계·그림의 정보 유지', () => {
  const p = brief(7, 2), { at, step } = p.dealer;
  const lines = [];
  for (let now = at; now < step.readUntil; now += 7500) {
    const { text } = revivalCue(p, now);
    assert.ok(estimatedMs(text) <= 7500, text + ' / ' + estimatedMs(text) + 'ms');
    assert.match(text, /요\.$/);
    assert.doesNotMatch(text, /합니다|습니다|입니다/);
    lines.push(text);
  }
  assert.equal(lines.length, 16);
  assert.match(screen(p, at + 45000), /0점끼리는 공동 순위/);
  assert.match(screen(p, at + 52500), /0점 공동 1위/);
  assert.match(screen(p, at + 60000 + 45000), /둘 다 같으면 공동 순위/);
  assert.match(screen(p, at + 60000 + 30000), /낙찰자와 낙찰 시간/);
  assert.match(screen(p, at + 30000), /벌점 2점/);
});

test('부활전 · 무거운 13은 벌점 동률을 마지막 벌점 순으로 가르고 0점 공동 1위만 동점전', () => {
  const seats = ['A','B','C','D'];
  const st = { seats, names: Object.fromEntries(seats.map(id => [id,id])), cfg: { role: 'revival' },
    pen: { A:2, B:2, C:3, D:3 }, penAt: { A:3, B:1, C:2, D:4 } };
  assert.deepEqual(revivalWinner(seats, getResult(st)), { winner: 'B' });
  st.pen.A = st.pen.B = 0; st.penAt.A = st.penAt.B = 0;
  assert.deepEqual(revivalWinner(seats, getResult(st)), { ties: ['A','B'] });
  st.pen.B = 1; st.penAt.B = 1;
  assert.deepEqual(revivalWinner(seats, getResult(st)), { winner: 'A' });
});
