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

// ----- ChatGPT G-1214-144730 1: 오늘 게임 짜기를 다시 저장할 때 앞 저장의 "저장했습니다"를 거둔다 -----
test('꼬리표를 단 안내만 drop으로 일찍 거두고, 가려 두었던 까닭은 다시 나온다', () => {
  const { q, seen, look, until } = rig();
  q.toast('저장했습니다', 'plan'); look();           // 0ms: 17명 틀 저장 완료
  until(1250);
  assert.equal(q.drop('other'), false, '꼬리표가 다르면 거두지 않는다');
  assert.equal(q.drop('plan'), true); look();        // 1250ms: 18명 틀 저장 시작 → 앞 알림을 거둠
  assert.equal(q.text, null, '둘째가 서버에 닿기 전에는 "저장했습니다"가 보이지 않는다');
  until(1650); q.toast('저장했습니다', 'plan'); look();   // 1650ms: 둘째가 서버에 닿음
  until(20000);
  assert.deepEqual(seen.map((s) => [s.at, s.text]), [[0, '저장했습니다'], [1250, null], [1650, '저장했습니다'], [5150, null]],
    '첫 타이머(3500ms)가 둘째 알림을 일찍 지우지도 않는다');
});

test('drop은 다른 버튼의 안내나 공용 버튼의 까닭을 건드리지 않는다', () => {
  const { q, seen, look, until } = rig();
  q.notes(['A']); look();                            // 0ms: 까닭 A
  until(100); q.toast('저장했습니다', 'plan'); look();  // 100ms: 알림이 A를 가림
  until(200); assert.equal(q.drop('plan'), true); look();   // 200ms: 거두면 A가 처음부터 다시
  assert.equal(q.text, 'A');
  assert.equal(q.drop('plan'), false, '까닭(꼬리표 없음)은 거두지 않는다');
  until(1000); q.toast('실행하지 못했습니다'); look();   // 꼬리표 없는 안내
  assert.equal(q.drop('plan'), false);
  assert.equal(q.drop(null), false, '꼬리표 없는 것끼리 묶어 거두지 않는다');
  until(20000);
  assert.deepEqual(seen.map((s) => [s.at, s.text]), [[0, 'A'], [100, '저장했습니다'], [200, 'A'], [1000, '실행하지 못했습니다'], [4500, 'A'], [9500, null]]);
});
