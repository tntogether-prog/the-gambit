// 공용 화면이 방마다 브라우저에 적어 두는 기록(core/host-run.js)의 시험. GPT 재검수 3차 ⑤:
// 같은 브라우저의 옛 탭이 멈춘 뒤 새 탭이 같은 방을 이어 열고 재개했는데, 옛 탭의 1초 처리가 새 탭의 기록을 멈춘 기록으로
// 되돌려 다음 새로고침이 괜히 멈춘 채로 열리던 것. 화면 없이 nextRun·resumeFrom을 차례로 불러 두 탭을 흉내 낸다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { parseRun, resumeFrom, nextRun, mayForget } from '../core/host-run.js';
import { pushId } from '../core/util.js';

/** 브라우저 저장소 한 칸을 흉내 낸다. 탭이 noteRun에서 하는 일(읽고, 정하고, 적기)을 그대로 한다. */
function slot() {
  let text = null;
  return {
    read: () => parseRun(text),
    note(me) { const rec = nextRun(parseRun(text), me); if (rec) text = JSON.stringify(rec); return rec; },
  };
}

test('옛 탭이 멈춘 뒤 새 탭이 이어 열고 재개하면, 옛 탭의 1초 처리는 새 탭의 기록을 덮지 않는다', () => {
  const store = slot();
  const A = pushId(1000), B = pushId(5000);                    // A가 먼저 연 탭, B가 나중에 연 탭
  store.note({ sid: A, halted: null, connected: true, now: 10_000, savedN: 7, until: 99_000 });
  store.note({ sid: A, halted: { reason: 'grant', at: 12_000, n: 8 }, connected: true, now: 12_000, savedN: 8, until: 99_000 });
  assert.equal(store.read().halt, 'grant', '옛 탭이 멈춘 기록을 남겼다');
  const resume = resumeFrom(store.read(), 20_000);
  assert.deepEqual(resume, { at: 12_000, n: 8, by: 'halt' }, '새 탭은 그 멈춘 때에서 일시정지로 연다');
  store.note({ sid: B, halted: null, connected: true, now: 21_000, savedN: 9, until: 199_000 });   // 새 탭이 재개하고 돌아간다
  assert.equal(store.note({ sid: A, halted: { reason: 'grant', at: 12_000, n: 8 }, connected: true, now: 22_000, savedN: 8, until: 99_000 }), null, '옛 탭은 적지 않는다');
  assert.equal(store.note({ sid: A, halted: { reason: 'grant', at: 12_000, n: 8 }, connected: true, now: 23_000, savedN: 9, until: 99_000 }), null, '늦은 저장 성공으로 번호가 늘어도 적지 않는다');
  assert.equal(store.read().sid, B);
  assert.equal(store.read().halt, null);
  assert.equal(resumeFrom(store.read(), 24_000), null, '새 탭을 새로고침하면 멈추지 않고 바로 이어 간다');
});

test('멈춘 탭은 멈춘 기록을 한 번 적고, 서버가 받아 준 번호가 늘었을 때만 다시 적는다', () => {
  const store = slot();
  const A = pushId(1000);
  const halted = { reason: 'denied', at: 5_000, n: 3 };
  assert.ok(store.note({ sid: A, halted, connected: true, now: 5_000, savedN: 3, until: 9_000 }));
  assert.equal(store.note({ sid: A, halted, connected: true, now: 6_000, savedN: 3, until: 9_000 }), null, '같은 것을 다시 적지 않는다');
  const again = store.note({ sid: A, halted, connected: true, now: 7_000, savedN: 4, until: 9_000 });
  assert.equal(again && again.n, 4, '멈추기 전에 보낸 기록이 늦게 성공하면 번호만 고쳐 적는다');
  assert.equal(store.read().at, 5_000, '멈춘 때는 그대로');
});

test('돌고 있어도 서버에 붙어 있지 않으면 살아 있던 때를 늘리지 않는다', () => {
  const store = slot();
  const A = pushId(1000);
  store.note({ sid: A, halted: null, connected: true, now: 10_000, savedN: 1, until: 50_000 });
  assert.equal(store.note({ sid: A, halted: null, connected: false, now: 30_000, savedN: 1, until: 50_000 }), null);
  assert.equal(store.read().at, 10_000);
  assert.deepEqual(resumeFrom(store.read(), 60_000), { at: 10_000, n: 1, by: 'lost' }, '그사이 사용 기간이 끝났으면 끊긴 때에서 일시정지로 연다');
});

test('표식이 없는 옛 기록(12.13-6까지)은 덮어쓴다. 방이 지워져 멈춘 탭은 나중에 연 탭의 기록을 지우지 않는다', () => {
  const A = pushId(1000), B = pushId(5000);
  assert.ok(nextRun({ at: 1, n: 0, until: null, halt: null }, { sid: A, halted: null, connected: true, now: 2, savedN: 0, until: null }));
  assert.equal(mayForget(null, A), true);
  assert.equal(mayForget({ sid: A, at: 1 }, A), true);
  assert.equal(mayForget({ at: 1 }, A), true);
  assert.equal(mayForget({ sid: B, at: 1 }, A), false, '나중에 연 탭의 기록은 두고 간다');
});

test('깨진 기록은 없는 것으로 읽는다', () => {
  assert.equal(parseRun(null), null);
  assert.equal(parseRun('{깨짐'), null);
  assert.equal(parseRun('{"n":1}'), null);
  assert.deepEqual(parseRun('{"at":5,"halt":null}'), { at: 5, halt: null });
});
