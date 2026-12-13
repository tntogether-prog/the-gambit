// 공용 화면 위쪽 띠 알림의 차례(ui/notice-queue.js). ChatGPT G-1214-022516 3a의 재현을 그대로 옮겼다.
import test from 'node:test';
import assert from 'node:assert/strict';
import { noticeQueue } from '../ui/notice-queue.js';

/** 가짜 시계: after로 맡긴 일을 시각 순서대로 돌린다. 화면에 보인 문구를 시각과 함께 남긴다. */
function rig() {
  let now = 0;
  const jobs = [];
  const seen = [];
  const q = noticeQueue({ after: (ms, fn) => jobs.push({ at: now + ms, fn }), onChange: () => look() });
  const look = () => { const t = q.text; if (!seen.length || seen[seen.length - 1].text !== t) seen.push({ at: now, text: t }); };
  const until = (t) => {
    for (;;) {
      jobs.sort((a, b) => a.at - b.at);
      if (!jobs.length || jobs[0].at > t) break;
      const j = jobs.shift(); now = j.at; j.fn();
    }
    now = t;
  };
  return { q, seen, look, until };
}

test('공용 버튼 까닭(5초) 둘 사이에 다른 안내(3.5초)가 와도, 가려진 까닭은 안내가 끝난 뒤 처음부터 다시 나온다', () => {
  const { q, seen, look, until } = rig();
  q.notes(['A', 'B']); look();                       // 0ms: A, B
  until(100); q.toast('X'); look();                  // 100ms: X가 A를 가림
  until(20000);
  assert.deepEqual(seen.map((s) => [s.at, s.text]), [[0, 'A'], [100, 'X'], [3600, 'A'], [8600, 'B'], [13600, null]],
    '예전: A → X → 3600ms B → 8600ms 닫힘(A는 0.1초만 보이고 끝)');
});

test('같은 문구의 안내를 3.49초 뒤에 또 띄워도 앞 타이머가 뒤의 것을 지우지 않는다', () => {
  const { q, seen, look, until } = rig();
  q.toast('X'); look();
  until(3490); q.toast('X'); look();
  until(3600);
  assert.equal(q.text, 'X', '예전: 3500ms에 첫 타이머가 둘째 X를 0.01초 만에 지웠다');
  until(10000);
  assert.deepEqual(seen.map((s) => [s.at, s.text]), [[0, 'X'], [6990, null]]);
});

test('안내끼리는 나중 것이 앞 것을 바꾸고(방금 누른 버튼이 우선), 까닭은 한 건씩 5초', () => {
  const { q, seen, look, until } = rig();
  q.toast('X'); look();
  until(1000); q.toast('Y'); look();
  until(2000); q.notes(['A']); look();               // Y가 떠 있는 동안 온 까닭은 기다린다
  assert.equal(q.text, 'Y');
  assert.equal(q.waiting, 1);
  until(20000);
  assert.deepEqual(seen.map((s) => [s.at, s.text]), [[0, 'X'], [1000, 'Y'], [4500, 'A'], [9500, null]]);
});
