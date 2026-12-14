// 오늘 게임 짜기의 저장(QUESTIONS 55, 공용 화면 대기실에 붙임). 공용 화면이 정한 틀을 엔진이 방에 남기는지 본다.
// - 대기실에서만 저장되고, 말이 안 되는 틀이나 망가진 값은 받지 않는다(화면이 보낸 값을 그대로 믿지 않고 day-plan.js의 check로 다시 봄).
// - 저장되는 것은 일곱 값(n, R, entries, revive, picked, final, fixedR)과 저장 시각뿐이다(계산 결과·알림은 안 남김).
// - 공용 화면을 껐다 켜도 남고, 폰에는 보내지 않는다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from './helpers/world.js';
import { defaultPlan, setRounds, setRevive, setFinal, savedOf, check } from '../core/day-plan.js';

async function open(seed, count = 5) {
  const w = new World({ seed });
  await w.openRoom();
  for (let i = 0; i < count; i++) await w.addPhone(`사람${i + 1}`);
  await w.idle(3000);
  return w;
}

test('오늘 게임 짜기: 저장한 틀은 일곱 값만 방에 남고, 공용 화면을 다시 켜도 남으며, 폰에는 가지 않는다', async () => {
  const w = await open(71);
  assert.equal(w.s.plan, null);
  let p = setRounds(defaultPlan(17), 6);
  p = setFinal(setRevive(p, { after: 4, count: 2 }), 'bo3');
  const r = w.cmd('plan.save', { plan: { ...p, notice: '남으면 안 됨', rounds: 'x' } });   // 계산 결과·알림이 붙어 와도 버린다
  assert.equal(r.ok, true, r.error);
  const { at, ...kept } = w.s.plan;
  assert.equal(typeof at, 'number');
  assert.deepEqual(kept, savedOf(p));
  assert.deepEqual(Object.keys(kept).sort(), ['R', 'entries', 'final', 'fixedR', 'n', 'picked', 'revive']);
  assert.equal(check(w.s.plan).ok, true);                                            // 다시 열면 같은 틀이 된다
  assert.deepEqual(check(w.s.plan).entries, p.entries);
  assert.equal(JSON.stringify(w.pub).includes('"fixedR"'), false);                  // 폰에 가는 공개 정보에는 없다
  await w.idle(2000);
  await w.bootHost({ freshConn: true });                                             // 공용 화면 새로고침
  await w.idle(2000);
  assert.deepEqual(w.s.plan && { ...w.s.plan, at: 0 }, { ...savedOf(p), at: 0 });
});

test('오늘 게임 짜기: 대기실에서만, 말이 되는 틀만 저장한다', async () => {
  const w = await open(72);
  const good = defaultPlan(10);
  assert.equal(w.cmd('plan.save', { plan: { ...good, entries: [10, 9, 2] } }).ok, false);   // 입장 인원이 말이 안 됨
  assert.equal(w.cmd('plan.save', { plan: { ...good, fixedR: 'yes' } }).ok, false);        // 값 모양이 틀림
  assert.equal(w.cmd('plan.save', { plan: null }).ok, false);
  assert.equal(w.cmd('plan.save', {}).ok, false);
  assert.equal(w.s.plan, null);
  assert.equal(w.cmd('check.open').ok, true);
  const away = w.cmd('plan.save', { plan: good });
  assert.equal(away.ok, false);
  assert.equal(away.error, '대기실에서만 저장할 수 있습니다');
  assert.equal(w.cmd('check.close').ok, true);
  assert.equal(w.cmd('plan.save', { plan: good }).ok, true);
  assert.equal(w.s.plan.n, 10);
  // 다시 저장하면 덮어쓴다(탈락 기록을 켜고 끄는 것과 상관없이 남는다)
  assert.equal(w.cmd('eve.start').ok, true);
  assert.equal(w.cmd('plan.save', { plan: setRounds(good, 3) }).ok, true);
  assert.equal(w.s.plan.R, 3);
  assert.equal(w.cmd('eve.end').ok, true);
  assert.equal(w.s.plan.R, 3);
});
