import test from 'node:test';
import assert from 'node:assert/strict';
import { REVIVAL_READ_MS, revivalGroups } from '../core/revival.js';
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
  assert.match(revivalCue(p, step.readUntil - 1).text, /1위가 부활합니다.*네모 세기/);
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
  assert.match(revivalCue(p, second + 30000).text, /낙찰자와 낙찰 시간만.*유찰/);
  assert.match(revivalCue(p, step.readUntil - 1).text, /1위가 부활/);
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
