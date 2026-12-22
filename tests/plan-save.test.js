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

test('오늘 게임 짜기: 저장한 틀은 입력값과 새 기본 틀 표시만 방에 남고, 공용 화면을 다시 켜도 남으며, 폰에는 가지 않는다', async () => {
  const w = await open(71);
  assert.equal(w.s.plan, null);
  let p = setRounds(defaultPlan(17), 6);
  p = setFinal(setRevive(p, { after: 4, count: 2 }), 'bo3');
  const r = w.cmd('plan.save', { plan: { ...p, notice: '남으면 안 됨', rounds: 'x' } });   // 계산 결과·알림이 붙어 와도 버린다
  assert.equal(r.ok, true, r.error);
  const { at, ...kept } = w.s.plan;
  assert.equal(typeof at, 'number');
  assert.deepEqual(kept, savedOf(p));
  assert.deepEqual(Object.keys(kept).sort(), ['R', 'entries', 'final', 'fixedR', 'n', 'picked', 'preset', 'revive']);
  assert.equal(check(w.s.plan).ok, true);                                            // 다시 열면 같은 틀이 된다
  assert.deepEqual(check(w.s.plan).entries, p.entries);
  assert.equal(JSON.stringify(w.pub).includes('"fixedR"'), false);
  assert.equal(JSON.stringify(w.pub).includes('"preset"'), false);
  assert.deepEqual(check(w.s.plan).kinds, p.kinds);                  // 폰에 가는 공개 정보에는 없다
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
  assert.equal((await w.readyCommand('eve.start')).ok, true);
  assert.equal(w.cmd('plan.save', { plan: setRounds(good, 3) }).ok, true);
  assert.equal(w.s.plan.R, 3);
  assert.equal(w.cmd('eve.end').ok, true);
  assert.equal(w.s.plan.R, 3);
});

// ----- GPT 검수 G-1214-140429 -----
const serverPlan = (w) => { const j = w.raw(`rooms/${w.code}/host/snap`); return j ? JSON.parse(j.j).plan : undefined; };

test('오늘 게임 짜기(GPT A): "저장했습니다"는 서버가 받은 뒤. 연달아 두 번 저장하면 둘째는 더 뒤 기록을 기다린다', async () => {
  const w = await open(73);
  const p17 = defaultPlan(17), p18 = defaultPlan(18);
  const need1 = w.engine.nextCommitNo();
  assert.equal(w.cmd('plan.save', { plan: p17 }).ok, true);
  const need2 = w.engine.nextCommitNo();
  assert.equal(w.cmd('plan.save', { plan: p18 }).ok, true);
  assert.ok(need2 > need1 || need2 === need1, '둘째 번호가 첫째보다 앞설 수 없다');
  assert.ok(w.engine.savedN < need1, '명령 직후에는 아직 서버가 받지 않았다');
  // 서버가 받아 준 번호가 need에 닿는 순간마다, 서버 기록에 그 틀(또는 그 뒤 틀)이 들어 있다
  let seen1 = false, seen2 = false;
  for (let t = 0; t < 400 && !(seen1 && seen2); t++) {
    await w.sim.advance(10);
    if (!seen1 && w.engine.savedN >= need1) { seen1 = true; assert.ok([17, 18].includes(serverPlan(w).n)); }
    if (!seen2 && w.engine.savedN >= need2) { seen2 = true; assert.equal(serverPlan(w).n, 18); }
  }
  assert.ok(seen1 && seen2, '저장이 서버에 닿음');
  // 새로 켜도 18명
  await w.bootHost({ freshConn: true });
  await w.idle(1000);
  assert.equal(w.s.plan.n, 18);
});

test('오늘 게임 짜기(GPT A): 서버에 닿지 않는 동안은 저장 완료가 아니고, 다시 연결되면 저절로 닿는다', async () => {
  const w = await open(74);
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(12) }).ok, true);
  await w.idle(2000);
  w.hostConn.setOffline(true);
  const need = w.engine.nextCommitNo();
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(13) }).ok, true);
  await w.idle(5000);
  assert.ok(w.engine.savedN < need, '끊긴 동안에는 서버가 받지 않음');
  assert.equal(serverPlan(w).n, 12);
  w.hostConn.setOffline(false);
  await w.idle(20000);
  assert.ok(w.engine.savedN >= need);
  assert.equal(serverPlan(w).n, 13);
});

test('오늘 게임 짜기(GPT B): 사용 기간이 이미 끝났으면 틀을 바꾸지 않고 실패, 공용 화면은 멈춘다', async () => {
  const w = await open(75);
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(12) }).ok, true);
  await w.idle(2000);
  // 노트북이 잠들었다 깨어, 끝 시각 처리보다 저장 버튼이 먼저 눌린 경우를 흉내 낸다(시계만 끝 시각을 넘김)
  w.engine.grantUntil = w.hostConn.serverNow() - 1;
  const r = w.cmd('plan.save', { plan: defaultPlan(13) });
  assert.equal(r.ok, false);
  assert.equal(r.error, '공용 화면 사용 기간이 끝나 저장할 수 없습니다');
  assert.equal(w.s.plan.n, 12);
  assert.ok(w.engine.halted);
  // 멈춘 뒤 누른 저장도 거절
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(14) }).ok, false);
  assert.equal(serverPlan(w).n, 12);
});

test('오늘 게임 짜기(GPT C): 라운드 수보다 긴 종류 목록은 저장하지 않는다(짧은 목록은 괜찮다)', async () => {
  const w = await open(76);
  const p = setRounds(defaultPlan(12), 4);
  assert.equal(w.cmd('plan.save', { plan: { ...savedOf(p), picked: [null, null, null, null, 'death'] } }).ok, false);
  assert.equal(w.cmd('plan.save', { plan: { ...savedOf(p), picked: Array(10000).fill('prison') } }).ok, false);
  assert.equal(w.cmd('plan.save', { plan: { ...savedOf(p), picked: [null, 'prison'] } }).ok, true);
  assert.deepEqual(w.s.plan.picked, [null, 'prison']);
});

// ----- GPT 검수 G-1214-144730 2: 서버가 받은 뒤, 답이 오기 전에 공용 화면이 멈추는 경우 -----
// 공용 화면의 판단(ui/plan-save.js planSaveState)을 엔진 그대로 시험한다. 화면 문구는 PLAN_SAVE_TEXT 한곳에 있다.
import { planSaveState } from '../ui/plan-save.js';

/** 서버 기록에는 들어갔는데 답(savedN)은 아직인 순간까지 1ms씩 시계를 민다. 그런 순간이 없으면 false. */
async function untilServerHasButNoAnswer(w, n, need) {
  for (let t = 0; t < 2000; t++) {
    const sp = serverPlan(w);
    if (sp && sp.n === n && w.engine.savedN < need) return true;
    if (w.engine.savedN >= need) return false;
    await w.sim.advance(1);
  }
  return false;
}

test('오늘 게임 짜기(GPT 2차 2): 사용 기간 끝으로 멈춰도, 저장이 든 기록이 이미 갔으면 "확인 못 함" → 늦은 성공 답에 "저장됨"', async () => {
  const w = await open(77);
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(17) }).ok, true);
  await w.idle(2000);
  const need = w.engine.nextCommitNo();
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(18) }).ok, true);
  const save = { need };
  assert.equal(planSaveState(save, w.engine), 'wait');
  assert.ok(await untilServerHasButNoAnswer(w, 18, need), '서버에 18명이 들어갔는데 답이 오기 전인 순간');
  assert.ok(w.engine.sendingCommitNo() >= need);
  w.engine.halt('grant');                                         // 이 순간 사용 기간이 끝남
  assert.equal(planSaveState(save, w.engine), 'unsure', '예전: 여기서 "저장하지 못했습니다"로 단정');
  await w.idle(2000);                                             // 늦게 성공 답이 온다
  assert.ok(w.engine.savedN >= need);
  assert.equal(planSaveState(save, w.engine), 'saved', '늦은 성공 답 뒤에는 저장됨으로 바로잡는다');
  assert.equal(serverPlan(w).n, 18);
});

test('오늘 게임 짜기(GPT 2차 2): 다른 창에 넘어가도 같은 판단(이미 간 기록은 답을 기다림)', async () => {
  const w = await open(78);
  const need = w.engine.nextCommitNo();
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(15) }).ok, true);
  assert.ok(await untilServerHasButNoAnswer(w, 15, need));
  w.engine.giveUp();
  assert.equal(planSaveState({ need }, w.engine), 'unsure');
  await w.idle(2000);
  assert.equal(planSaveState({ need }, w.engine), 'saved');
});

test('오늘 게임 짜기(GPT 2차 2): 멈춘 순간 저장이 든 기록을 아직 보내지 못했으면 "저장하지 못함"이고 서버에도 없다', async () => {
  const w = await open(79);
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(12) }).ok, true);
  await w.idle(2000);
  // 앞 기록(13명)이 가는 중일 때 14명을 저장 → 14명은 다음 기록을 기다리는 사이 멈춤
  const need13 = w.engine.nextCommitNo();
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(13) }).ok, true);
  const need14 = w.engine.nextCommitNo();
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(14) }).ok, true);
  assert.ok(need14 > need13, '둘째는 뒤 기록을 기다린다');
  assert.ok(w.engine.sendingCommitNo() >= need13 && w.engine.sendingCommitNo() < need14);
  w.engine.halt('grant');
  assert.equal(planSaveState({ need: need14 }, w.engine), 'failed');
  assert.equal(planSaveState({ need: need13 }, w.engine), 'unsure');
  await w.idle(3000);
  assert.equal(planSaveState({ need: need13 }, w.engine), 'saved');
  assert.equal(planSaveState({ need: need14 }, w.engine), 'failed', '멈춘 공용 화면은 더 보내지 않는다');
  assert.equal(serverPlan(w).n, 13);
});

// ----- GPT 검수 G-1214-152910 1: 보낸 뒤 연결이 끊겨 첫 답을 잃고, 다시 보낸 것이 거절되는 경우 -----
/** 서버(시험 서버)가 쓰기를 거절하게 한다. 사용 기간이 끝난 뒤의 재전송을 흉내 낸다. 돌려주는 함수로 끈다. */
function serverRejects(w) {
  const real = w.hub.write.bind(w.hub);
  w.hub.write = () => { throw Object.assign(new Error('PERMISSION_DENIED: 시험(사용 기간 끝)'), { code: 'PERMISSION_DENIED' }); };
  return () => { w.hub.write = real; };
}

for (const [label, applied] of [['서버에 들어가기 전에 끊김', false], ['서버에 들어간 뒤 답이 오기 전에 끊김', true]]) {
  test(`오늘 게임 짜기(GPT 마지막 1): ${label} → 멈춤 → 다시 붙어 재전송이 거절돼도 "저장 못 함"으로 단정하지 않는다`, async () => {
    const w = await open(applied ? 81 : 80);
    assert.equal(w.cmd('plan.save', { plan: defaultPlan(17) }).ok, true);
    await w.idle(2000);
    const need = w.engine.nextCommitNo();
    assert.equal(w.cmd('plan.save', { plan: defaultPlan(18) }).ok, true);
    if (applied) assert.ok(await untilServerHasButNoAnswer(w, 18, need));
    w.hostConn.setOffline(true);                                   // 답을 잃음(보낸 쓰기는 다시 붙으면 저절로 다시 감)
    assert.equal(serverPlan(w).n, applied ? 18 : 17);
    w.engine.halt('grant');                                        // 그사이 사용 기간이 끝남
    assert.equal(planSaveState({ need }, w.engine), 'unsure');
    const undo = serverRejects(w);
    w.hostConn.setOffline(false);
    await w.idle(3000);                                            // 다시 보낸 것은 거절됨
    assert.equal(w.engine.sendingCommitNo(), 0, '재전송의 답(거절)이 옴');
    assert.ok(w.engine.unknownCommitNo() >= need);
    assert.equal(planSaveState({ need }, w.engine), 'unsure', '예전: 여기서 failed로 바뀜(들어간 틀도 "저장 못 함")');
    assert.equal(serverPlan(w).n, applied ? 18 : 17, '실제로는 경우에 따라 들어갔을 수도 아닐 수도 있다');
    undo();
  });
}

test('오늘 게임 짜기(GPT 마지막 1): 끊긴 적 없이 서버가 거절하면 분명한 실패("저장 못 함")', async () => {
  const w = await open(82);
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(17) }).ok, true);
  await w.idle(2000);
  const undo = serverRejects(w);
  const need = w.engine.nextCommitNo();
  assert.equal(w.cmd('plan.save', { plan: defaultPlan(18) }).ok, true);
  await w.idle(2000);
  assert.ok(w.engine.halted, '거절되면 공용 화면이 멈춤');
  assert.equal(w.engine.unknownCommitNo(), 0);
  assert.equal(planSaveState({ need }, w.engine), 'failed');
  assert.equal(serverPlan(w).n, 17);
  undo();
});
