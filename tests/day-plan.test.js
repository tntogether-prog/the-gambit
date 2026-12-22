// 오늘 게임의 틀(core/day-plan.js) 시험. 2026-12-14 03:22 KST YS 말씀: 라운드를 늘려 한 라운드에 4~5명씩 떨어지는 판이 없게,
// 총 라운드 수·라운드별 입장 인원·부활전 자리와 인원만 YS가 정하고 나머지는 딜러가 정한다.
// 03:41 KST YS: 데스매치 라운드는 메인 매치 꼴찌 1명 + 1:1에서 1명, 감옥동 라운드는 메인 매치에서 아무도 안 떨어지고 감옥동에서 2명.
// 감옥동과 데스매치를 섞어 쓴다(기본 번갈아, 라운드마다 바꿀 수 있음).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { defaultPlan as createPlan, savedOf, drops, check, adjustEntry, canAdjust, setRounds, canSetRounds, setRevive, canSetRevive, reviveSpotsFor, setKind, canToggleKind, roundRange, reviveSpots, bestDrops, shapeError, split, roundOk, recommendedRounds as recommendation, setPlayers, canSetPlayers, setFinal, timeOf, PRISON_MIN, PRISON_MAX, REVIVE_MAX } from '../core/day-plan.js';

// 아래 시험 여럿은 "17명 8라운드(17 → 15 → 13 → 11 → 9 → 7 → 5 → 3)" 틀을 바탕으로 짠 것이다. 12-14 18:11 YS 말씀으로 17명의
// 추천 라운드 수가 7로 바뀌었으므로(recommendedRounds), 그 시험들은 8라운드 틀을 직접 만들어 쓴다(fixedR은 거짓 그대로).
// 아래 기존 회귀시험은 저장 포맷에 preset이 없던 옛 추천 틀을 그대로 재현한다.
const defaultPlan = (n, R = null, revive = null, picked = null, final = 'one', fixedR = false) =>
  createPlan(n, R, revive, picked, final, fixedR, null);
const recommendedRounds = (n, revive = null) => recommendation(n, revive, null);
const P17 = () => defaultPlan(17, 8);

test('YS 12-22: 새 17명 틀은 첫 감옥동·나머지 데스매치 6라운드, 탈락 최대 3명', () => {
  const p = createPlan(17);
  assert.equal(p.R, 6);
  assert.deepEqual(p.entries, [17,14,11,8,6,4]);
  assert.deepEqual(p.kinds, ['prison','death','death','death','death','death']);
  assert.deepEqual(drops(p), [3,3,3,2,2,2]);
  assert.deepEqual(p.rounds[1], { no: 2, x: 14, k: 3, kind: 'death', d: 1, m: 4, e: 2 });
  assert.deepEqual(p.rounds[5], { no: 6, x: 4, k: 2, kind: 'death', d: 0, m: 3, e: 2, semi: true });
  assert.equal(p.fixedR, false);
  assert.equal(p.revive, null);
  assert.deepEqual(check(savedOf(p)).kinds, p.kinds);
  assert.equal(setPlayers(createPlan(16),17).R, 6);
  assert.equal(setPlayers(createPlan(18),17).preset, 'short17');
  assert.equal(setPlayers(p,20).R, recommendation(20));
  assert.equal(setPlayers(p,20).preset, null);
  const seven = setRounds(p,7);
  assert.equal(seven.fixedR,true);
  assert.equal(setRounds(seven,6).fixedR,false);
  const alternate = setKind(p,3,'prison');
  assert.equal(alternate.kinds[2],'prison');
  assert.equal(check(savedOf(alternate)).kinds[2],'prison');
  assert.equal(setRounds(alternate,7).kinds[2],'prison');
  assert.equal(check({...savedOf(p),preset:'invalid'}).ok,false);
  assert.equal(check({...savedOf(p),n:18}).ok,false);
});
test('YS 12-22: 17명 새 기본에 수동 부활 1~3명·모든 자리 조합, 저장/복원 및 이전 틀 보존', () => {
  const base = createPlan(17);
  for(let count=1;count<=3;count++){
    for(let after=3;after<=5;after++){
      const q = setRevive(base,{after,count});
      assert.ok(q.ok && !q.blocked, JSON.stringify({after,count,q}));
      assert.equal(q.R,6);
      assert.equal(q.revive.after,after);
      assert.ok(drops(q).every(k=>k>=1 && k<=3));
      assert.deepEqual(check(savedOf(q)).rounds,q.rounds);
      assert.deepEqual(setRevive(q,null).entries,base.entries);
    }
  }
  const q = setRevive(base,{after:3,count:2});
  assert.deepEqual(q.entries,[17,14,11,10,7,4]);
  const old = defaultPlan(17);
  assert.equal(old.R,7);
  assert.equal(savedOf(old).preset,undefined);
  assert.deepEqual(check(savedOf(old)).kinds,old.kinds);
  assert.deepEqual(setRevive(old,{after:4,count:1}).kinds.slice(0,4),['prison','death','prison','death']);
});

test('오늘 게임 틀: 17명 기본은 7라운드, 10명까지 3명씩 빨리 줄이고 그 뒤는 2명씩(17 → 14 → 12 → 10 → 8 → 6 → 4 → 결승 2)', () => {
  // 12-14 18:11 KST YS: "5명에서 10명이 시작할 때의 시나리오를 잘 만들어 놓자. 20명이 시작해도 3라운드쯤 해서 10명 정도로 줄이면."
  // (전에는 인원과 상관없이 2명씩이라 17명 8라운드였다)
  const p = defaultPlan(17);
  assert.equal(p.ok, true);
  assert.equal(p.R, 7);
  assert.deepEqual(p.entries, [17, 14, 12, 10, 8, 6, 4]);
  assert.deepEqual(drops(p), [3, 2, 2, 2, 2, 2, 2]);
  // 기본은 1라운드 감옥동부터 번갈아. 3명 떨어지는 감옥동 라운드: 메인 매치 꼴찌 1명 + 감옥동 6명 중 2명(12:42 "3명이면 메인 1+탈락 매치 2")
  assert.deepEqual(p.kinds, ['prison', 'death', 'prison', 'death', 'prison', 'death', 'prison']);
  assert.deepEqual(p.rounds[0], { no: 1, x: 17, k: 3, kind: 'prison', d: 1, m: 6, e: 2 });
  // 데스매치: 꼴찌 1명 바로 탈락 + 그 위 2명 1:1에서 1명
  assert.deepEqual(p.rounds[1], { no: 2, x: 14, k: 2, kind: 'death', d: 1, m: 2, e: 1 });
  // 마지막 4명 → 결승 2명(준결승): 1등 결승 직행, 나머지 3명은 감옥동에서 1명만 살아 결승(바로 탈락 없음)
  assert.deepEqual(p.rounds[6], { no: 7, x: 4, k: 2, kind: 'prison', d: 0, m: 3, e: 2, semi: true });
  assert.ok(p.time[0] < p.time[1] && p.time[1] < p.time[2]);
  // 10명 뒤로는 10명으로 시작한 하루와 같은 모양이다
  assert.deepEqual(p.entries.slice(3), defaultPlan(10).entries);
});

test('오늘 게임 틀: 5~20명 모두 기본 틀이 말이 되고, 떨어진 사람 합이 참가 − 2, 10명 넘는 동안만 3명까지', () => {
  for (let n = 5; n <= 20; n++) {
    const p = defaultPlan(n);
    assert.equal(p.ok, true, `${n}명`);
    assert.equal(p.R, recommendedRounds(n));
    const ks = drops(p);
    assert.equal(ks.reduce((a, b) => a + b, 0), n - 2, `${n}명 합`);
    // 한 라운드에 1~3명(12:42 권장 범위, 노란 알림 없음). 3명은 그 라운드에 들어가는 인원이 10명보다 많을 때만
    assert.ok(ks.every((k) => k >= 1 && k <= 3), `${n}명 ${ks}`);
    ks.forEach((k, i) => { if (k === 3) assert.ok(p.entries[i] > 10, `${n}명 ${i + 1}라운드 ${p.entries[i]}명인데 3명`); });
    if (n <= 10) assert.ok(ks.every((k) => k <= 2), `${n}명 ${ks}`);
    // 10명이 넘게 시작하면 전보다(2명씩) 라운드가 적거나 같다
    assert.ok(p.R <= Math.ceil((n - 2) / 2), `${n}명 ${p.R}라운드`);
    // 처음에 조금 많이, 갈수록 조금씩(늘지 않는다)
    for (let i = 1; i < ks.length; i++) assert.ok(ks[i] <= ks[i - 1], `${n}명 ${ks}`);
    // 감옥동과 데스매치가 둘 다 나온다(YS: 거의 다 데스매치면 감옥동을 버린 것 같다)
    assert.ok(p.kinds.includes('prison') && p.kinds.includes('death'), `${n}명 ${p.kinds}`);
    // 감옥동은 3~7명, 1명 이상 살아 돌아온다. 감옥동에서 떨어지는 2명 말고 더 떨어지면 메인 매치 꼴찌(바로 탈락)로
    for (const r of p.rounds.filter((q) => q.kind === 'prison')) {
      assert.ok(r.m >= PRISON_MIN && r.m <= PRISON_MAX && r.m - r.e >= 1 && r.d === r.k - r.e && r.x - r.m >= 1, `${n}명 ${JSON.stringify(r)}`);
    }
  }
  // 20명은 8라운드(전에는 9): 20 → 17 → 14 → 12 → 10 → 8 → 6 → 4 → 결승 2
  assert.deepEqual(defaultPlan(20).entries, [20, 17, 14, 12, 10, 8, 6, 4]);
});

test('오늘 게임 틀: 라운드마다 감옥동/데스매치를 바꿀 수 있고, 안 되는 인원이면 막는다', () => {
  const p = P17();
  const q = setKind(p, 2, 'prison');                    // 2라운드 15명: 데스매치 → 감옥동(5명 중 2명)
  assert.equal(q.ok, true);
  assert.equal(q.kinds[1], 'prison');
  assert.deepEqual(q.rounds[1], { no: 2, x: 15, k: 2, kind: 'prison', d: 0, m: 5, e: 2 });
  assert.ok(q.time[1] > p.time[1], '감옥동(여럿이 한 판)이 1:1보다 길게 어림된다');
  // 8라운드 3명 → 결승 2명은 감옥동이 안 된다(3명이 다 가면 메인 매치에 남는 사람이 없음)
  assert.equal(canToggleKind(p, 8), false);
  const no = setKind(p, 8, 'prison');
  assert.ok(no.blocked);
  assert.equal(no.kinds[7], 'death', '막히면 그대로');
  // 고른 종류는 라운드 수·부활전을 바꿔도 되는 데까지 남는다
  assert.equal(setRevive(q, { after: 5, count: 1 }).kinds[1], 'prison');
  assert.equal(setRounds(q, 9).kinds[1], 'prison');
  // 고르지 않은 라운드는 새 인원에서 다시 번갈아 나눈다(대신 넣은 종류가 굳지 않게): 15라운드여도 뒤쪽까지 섞인다
  let r = p;
  for (let i = 0; i < 7; i++) r = setRounds(r, r.R + 1);
  assert.equal(r.R, 15);
  assert.deepEqual(r.kinds.slice(8, 14), ['prison', 'death', 'prison', 'death', 'prison', 'death']);
  assert.equal(r.kinds[14], 'death', '마지막 3명은 감옥동이 안 되어 데스매치');
});

test('오늘 게임 틀: 패자부활전은 라운드 사이 한 번, 돌아오는 만큼 더 떨어뜨리고 부활전에는 그때까지 떨어진 사람이 모두 나온다', () => {
  const p = setRevive(P17(), { after: 5, count: 2 });
  assert.equal(p.ok, true);
  const ks = drops(p);
  assert.equal(ks.reduce((a, b) => a + b, 0), 17 - 2 + 2);
  const rv = p.rounds.find((r) => r.revive);
  assert.equal(rv.after, 5);
  const before = p.rounds.filter((r) => !r.revive && r.no <= 5).reduce((t, r) => t + r.k, 0);
  assert.equal(rv.p, before, '부활전 참가 = 1~5라운드 탈락자 전부');
  // 6라운드 입장 = 5라운드 생존 + 부활
  assert.equal(p.entries[5], p.entries[4] - ks[4] + 2);
  // 자리·인원 범위 밖은 막는다
  assert.equal(check({ ...p, revive: { after: 8, count: 1 } }).ok, false);
  assert.equal(check({ ...p, revive: { after: 3, count: 4 } }).ok, false);
});

test('오늘 게임 틀: 라운드 수를 바꾸면 기본 틀로 다시 나누고, 범위 밖은 말이 안 된다', () => {
  const p = P17();
  const [least, most] = roundRange(17);
  assert.equal(most, 15, '1명씩 떨어지면 15라운드');
  assert.ok(least < 8);
  const ten = setRounds(p, 10);
  assert.equal(ten.ok, true);
  assert.deepEqual(drops(ten), [2, 2, 2, 2, 2, 1, 1, 1, 1, 1]);
  // 범위 밖은 바꾸지 않고 앞의 틀 그대로 + 까닭(실패한 틀을 돌려주지 않는다)
  const no = setRounds(p, least - 1);
  assert.ok(no.blocked);
  assert.equal(no.ok, true);
  assert.equal(no.R, 8);
  // 부활전 자리가 새 라운드 수 밖이면 마지막 사이로 옮긴다
  const r = setRounds(setRevive(p, { after: 7, count: 1 }), 6);
  assert.equal(r.revive.after, 5);
});

test('오늘 게임 틀: 라운드별 입장 인원 ±는 앞뒤 라운드의 떨어지는 수를 함께 바꾸고, 말이 안 되면 막는다', () => {
  const p = P17();
  const up = adjustEntry(p, 3, 1);                       // 3라운드 13 → 14: 2라운드는 1명, 3라운드는 3명이 떨어짐
  assert.equal(up.ok, true);
  assert.deepEqual(up.entries, [17, 15, 14, 11, 9, 7, 5, 3]);
  assert.deepEqual(drops(up).slice(1, 3), [1, 3]);
  // 1라운드는 바꿀 수 없다, 앞 라운드에서 아무도 안 떨어지게 하는 것도 막는다
  assert.equal(canAdjust(p, 1, 1), false);
  assert.equal(canAdjust(p, 2, 1), true);                 // 2라운드 15 → 16: 1라운드에서 1명
  assert.equal(canAdjust(p, 2, 2), false);                // 15 → 17: 1라운드에서 아무도 안 떨어짐
  const blocked = adjustEntry(adjustEntry(p, 2, 1), 2, 1); // 15 → 16 → 17: 1라운드에서 0명
  assert.ok(blocked.blocked);
  assert.equal(blocked.entries[1], 16, '막히면 그대로');
  // 마지막 라운드는 3명 아래로 못 내린다(결승 2명 전에 1명은 떨어져야)
  assert.equal(canAdjust(p, 8, -1), false);
});

test('오늘 게임 틀: 한 라운드가 말이 되는 조건(생존 확정 1명 이상, 다음에 2명 이상)', () => {
  assert.equal(roundOk(3, 1), true);                      // 3명 중 아래 2명 1:1
  assert.equal(roundOk(3, 1, 'prison'), false);           // 감옥동에 3명이 가면 메인 매치에 남는 사람이 없음
  assert.equal(roundOk(4, 2, 'prison'), true);            // 4명 중 3명이 감옥동, 2명 탈락
  assert.equal(roundOk(4, 1, 'sideways'), false);         // 없는 종류
  assert.equal(roundOk(4, 2), true);                      // 꼴찌 1 + 1:1
  assert.equal(roundOk(5, 3), false);                     // 꼴찌 1 + 1:1 두 판(4명) → 생존 확정 0명
  assert.equal(roundOk(6, 3), true);
  assert.equal(roundOk(3, 2), false);                     // 1명만 남음
  assert.deepEqual(split(9, 3), { kind: 'death', d: 1, m: 4, e: 2 });          // 데스매치 3명: 꼴찌 1명 + 1:1 두 판
  assert.deepEqual(split(9, 2, 'prison'), { kind: 'prison', d: 0, m: 4, e: 2 }); // 감옥동: 9의 3분의 1=3이지만 2명은 살아 돌아오게 4명
  assert.deepEqual(split(20, 2, 'prison'), { kind: 'prison', d: 0, m: 6, e: 2 }); // 20명이어도 기본은 6명까지
  // 12-14 12:42 YS "3명을 떨어뜨릴 거면 메인 매치에서 1명, 탈락 매치에서 2명": 감옥동도 3명 이상이면 꼴찌 1명 바로 탈락
  assert.deepEqual(split(17, 3, 'prison'), { kind: 'prison', d: 1, m: 6, e: 2 });
  assert.deepEqual(split(5, 3, 'prison'), { kind: 'prison', d: 1, m: 3, e: 2 });   // 준결승이 아닌 5명 라운드: 꼴찌 1 + 감옥동 3명 중 2명
  // 준결승(GPT 검수 G-1214-130447-3 1번): 1등만 직행, 나머지 모두 탈락 매치에서 1명만 산다. 바로 탈락 없음
  assert.deepEqual(split(5, 3, 'prison', true), { kind: 'prison', d: 0, m: 4, e: 3, semi: true });
  assert.deepEqual(split(4, 2, 'death', true), { kind: 'death', d: 0, m: 3, e: 2, semi: true });   // 1:1 두 판을 이어서
  assert.equal(roundOk(5, 3, 'death', true), true);
  assert.equal(roundOk(3, 1, 'prison', true), false);    // 감옥동은 3명 이상 → 3명 준결승은 1:1
  assert.equal(roundOk(9, 7, 'prison', true), false);    // 감옥동은 7명까지 → 9명 준결승(8명이 감)은 데스매치만
  assert.equal(roundOk(8, 6, 'prison', true), true);
  assert.equal(roundOk(6, 3, 'death', true), false);     // 준결승 뒤에는 결승 2명뿐
  assert.equal(defaultPlan(4).ok, false);
  assert.equal(defaultPlan(21).ok, false);
});

// ----- GPT 검수 G-1214-044102의 연속 조작(1~4번) -----

test('오늘 게임 틀(GPT 1번): 부활전을 빼서 라운드가 너무 많아지면 라운드를 줄이고 알린다. 실패한 틀은 돌려주지 않는다', () => {
  // 5명: 3라운드 → 2·3 사이 1명 부활 → 4라운드 → 부활전 없음. 부활전이 없으면 많아야 3라운드
  let p = setRounds(defaultPlan(5), 3);
  p = setRevive(p, { after: 2, count: 1 });
  p = setRounds(p, 4);
  assert.equal(p.ok, true);
  assert.equal(p.R, 4);
  const q = setRevive(p, null);
  assert.equal(q.ok, true);
  assert.equal(q.R, 3);
  assert.deepEqual(q.entries, [5, 4, 3]);
  assert.match(q.notice, /3라운드로 줄였습니다/);
  // 부활 인원을 줄일 때도 같다: 17명 3명 부활로 18라운드 → 1명이면 많아야 16라운드
  let r = setRevive(P17(), { after: 4, count: 3 });
  for (let i = 0; i < 10; i++) r = setRounds(r, r.R + 1);
  assert.equal(r.R, 18);
  const s = setRevive(r, { ...r.revive, count: 1 });
  assert.equal(s.ok, true);
  assert.equal(s.R, 16);
  // 어떤 바꾸기도 entries 없는 틀을 돌려주지 않는다(5~20명, 라운드 수 전부, 부활전 넣고 빼기)
  for (let n = 5; n <= 20; n++) {
    let t = defaultPlan(n);
    for (let R = 1; R <= n + 1; R++) {
      for (const next of [setRounds(t, R), setRevive(setRounds(t, R), null), setRevive(setRounds(t, R), { after: Math.max(1, Math.floor(R / 2)), count: 3 })]) {
        assert.equal(next.ok, true, `${n}명 ${R}라운드`);
        assert.ok(Array.isArray(next.entries) && next.entries.length === next.R, `${n}명 ${R}라운드`);
      }
    }
  }
});

test('오늘 게임 틀(GPT 2번): 부활전 자리는 화면과 계산이 같은 범위(가운데 라운드 뒤 ~ 마지막 앞)를 쓰고, 벗어나면 옮기고 알린다', () => {
  assert.deepEqual(reviveSpots(8), [4, 7]);
  assert.deepEqual(reviveSpots(10), [5, 9]);
  assert.equal(reviveSpots(1), null);
  // 17명 8라운드 4·5 사이 1명 → 10라운드: 4·5 사이는 범위 밖이라 5·6 사이로
  const p = setRounds(setRevive(P17(), { after: 4, count: 1 }), 10);
  assert.equal(p.ok, true);
  assert.equal(p.revive.after, 5);
  assert.match(p.notice, /5·6 사이로 옮겼습니다/);
  // 범위 밖 자리는 계산에서도 막는다
  assert.equal(check({ ...p, revive: { after: 4, count: 1 } }).ok, false);
  const no = setRevive(P17(), { after: 2, count: 1 });
  assert.ok(no.blocked);
  assert.equal(no.revive, null);
});

test('오늘 게임 틀(GPT 3번): 고르게 나눈 안이 안 되면 다른 안을 찾고, 정말 길이 없을 때만 막는다', () => {
  // 17명 9라운드, 8·9 사이 2명 부활: 고르게 나누면 끝이 5·3·3이 되어 8라운드에서 3명 중 2명 → 2·2·2·2·2·2·2·1·2로
  const p = setRevive(setRounds(P17(), 9), { after: 8, count: 2 });
  assert.equal(p.ok, true);
  assert.ok(!p.blocked);
  assert.deepEqual(drops(p), [2, 2, 2, 2, 2, 2, 2, 1, 2]);
  assert.deepEqual(p.entries, [17, 15, 13, 11, 9, 7, 5, 3, 4]);
  // 고르게 나눈 안이 되면 그대로(17명 8라운드)
  assert.deepEqual(bestDrops(17, 8), [2, 2, 2, 2, 2, 2, 2, 1]);
  // 5명 2라운드에서 1라운드 뒤 3명 부활은 길이 없다(1라운드에 4명이 떨어져야 하는데 5명 중 4명이면 1명만 남음) → 막고 까닭
  const q = setRevive(defaultPlan(5), { after: 1, count: 3 });
  assert.ok(q.blocked);
  assert.equal(q.revive, null);
  assert.equal(canSetRevive(defaultPlan(5), { after: 1, count: 3 }), false);
  assert.equal(canSetRevive(defaultPlan(5), { after: 1, count: 1 }), true);
  // 라운드 ±는 실제 다음 틀이 되는지로 판단
  assert.equal(canSetRounds(P17(), 16), false);
  assert.equal(canSetRounds(P17(), 15), true);
});

test('오늘 게임 틀(GPT 4번): 모양이 틀린 값은 check와 defaultPlan에서 막는다', () => {
  assert.equal(check({ n: 4, R: 1, entries: [4] }).ok, false);
  assert.equal(check({ n: 21, R: 4, entries: [21, 15, 10, 6] }).ok, false);
  assert.equal(check({ n: 17, R: 2, entries: [17, 2] }).ok, false, '입장 3명 아래');
  assert.equal(check({ n: 17, R: 2, entries: [17, 9.5] }).ok, false);
  assert.equal(check({ n: 17, R: 2, entries: [17] }).ok, false, '길이');
  assert.equal(defaultPlan(17, 8, { after: 1.5, count: 1 }).ok, false);
  assert.equal(defaultPlan(17, 8, { after: 5, count: 4 }).ok, false);
  assert.equal(defaultPlan(17, 8, { after: 5, count: REVIVE_MAX }).ok, true);
  assert.equal(defaultPlan(17, 0).ok, false);
  assert.equal(defaultPlan(17, 2.5).ok, false);
  assert.ok(shapeError({ n: 17, R: 8, picked: ['side'] }));
  assert.equal(shapeError({ n: 17, R: 8, picked: [null, 'prison'] }), null);
});

test('오늘 게임 틀: 아무렇게나 눌러도(라운드 ±, 인원 ±, 종류, 부활전 자리·인원) 늘 말이 되는 틀만 남는다', () => {
  // 시드가 정해진 난수로 사람마다 420번씩 누른다. 화면의 버튼이 내는 값만 쓴다.
  // GPT 2차 검수 G-1214-045810 4번: 예전 난수(31비트 선형 합동, 아래 비트로 % 6)는 아래 비트 주기가 짧아 조작 종류가
  // 2,100·8·2,152·13·2,118·9회로 치우쳤다(입장 인원 ±는 8번뿐). 그래서
  //  ① 조작 종류는 차례로 돌려(step % 6) 종류마다 같은 횟수를 보장하고,
  //  ② 나머지 고르기는 mulberry32(32비트 곱셈, 위쪽 비트를 씀)로 한다.
  //  ③ 바뀌면 앞의 까닭(blocked)이 사라졌는지, 막히면 입장 인원·종류·부활전이 그대로인지도 본다.
  let seed = 12345;
  const rnd = () => {                                                            // mulberry32: 0 이상 1 미만
    seed = (seed + 0x6D2B79F5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const rand = (m) => Math.floor(rnd() * m);
  // 12-14 12:42 뒤 조작 둘을 더함: 6 총 인원 ±, 7 결승 단판 ↔ 3판 2선승
  const OPS = 8;
  const count = Array(OPS).fill(0), changed = Array(OPS).fill(0);
  for (let n = 5; n <= 20; n++) {
    let p = defaultPlan(n);
    for (let step = 0; step < 480; step++) {
      const op = step % OPS;
      count[op]++;
      let next;
      if (op === 0) next = setRounds(p, p.R + (rand(2) ? 1 : -1));
      else if (op === 1) next = adjustEntry(p, 2 + rand(Math.max(1, p.R - 1)), rand(2) ? 1 : -1);
      else if (op === 2) next = setKind(p, 1 + rand(p.R), rand(2) ? 'prison' : 'death');
      else if (op === 3) next = setRevive(p, null);
      else if (op === 4) {
        const sp = reviveSpots(p.R);
        next = sp ? setRevive(p, { after: sp[0] + rand(sp[1] - sp[0] + 1), count: 1 + rand(3) }) : setRevive(p, null);
      } else if (op === 6) next = setPlayers(p, p.n + (rand(2) ? 1 : -1));
      else if (op === 7) next = setFinal(p, p.final === 'bo3' ? 'one' : 'bo3');
      else {
        // 부활 인원 ±만(화면의 "부활 −/+"): 부활전이 없으면 입장 인원 ±를 한 번 더
        next = p.revive ? setRevive(p, { ...p.revive, count: p.revive.count + (rand(2) ? 1 : -1) }) : adjustEntry(p, 2 + rand(Math.max(1, p.R - 1)), rand(2) ? 1 : -1);
      }
      const where = `${n}명 ${step}번째(조작 ${op})`;
      assert.equal(next.ok, true, where);
      assert.ok(Array.isArray(next.entries) && next.entries.length === next.R, where);
      assert.equal(check(next).ok, true, where);
      if (next.revive) {
        const sp = reviveSpots(next.R);
        assert.ok(sp && next.revive.after >= sp[0] && next.revive.after <= sp[1], where);
      }
      if (next.blocked) {
        // 막히면 앞의 틀 그대로(인원·종류·부활전·라운드 수)
        assert.deepEqual([next.n, next.R, next.entries, next.kinds, next.revive, next.final], [p.n, p.R, p.entries, check(p).kinds, p.revive, p.final], where);
        assert.equal(next.notice, undefined, where);
      } else if (JSON.stringify([next.n, next.R, next.entries, next.kinds, next.revive, next.final]) !== JSON.stringify([p.n, p.R, p.entries, p.kinds, p.revive, p.final])) {
        changed[op]++;
      }
      // 마지막 라운드(준결승)는 바로 탈락 없이 1등만 결승 직행, 나머지 모두 탈락 매치에서 1명만 산다
      const last = next.rounds.filter((r) => !r.revive).at(-1);
      assert.deepEqual([last.d, last.m, last.e, last.semi], [0, last.x - 1, last.x - 2, true], where);
      p = next;
    }
  }
  // 조작 종류마다 고르게 눌렸고, 종류마다 실제로 틀이 바뀐 적이 넉넉히 있다(한쪽만 시험되는 일이 없게)
  assert.ok(count.every((c) => c === count[0]), `조작 횟수 ${count}`);
  assert.ok(changed.every((c) => c >= 100), `실제로 바뀐 횟수 ${changed}`);
});

test('오늘 게임 틀(GPT 2차 1번): 앞 조작의 알림·막힌 까닭이 다음 조작에 따라오지 않는다', () => {
  // GPT가 시안에서 본 순서: 5명 → 3라운드 → 2·3 사이 1명 부활 → 2라운드로 줄임(부활전이 1·2 사이로 옮겨졌다는 알림)
  // → 1라운드를 데스매치로 → 2라운드 입장 4 → 3명. 1라운드는 인원 때문에 감옥동으로 바뀌는데, 예전에는 옛 알림만 남았다.
  let p = defaultPlan(5);
  p = setRounds(p, 3);
  p = setRevive(p, { after: 2, count: 1 });
  p = setRounds(p, 2);
  assert.equal(p.notice, '패자부활전을 1·2 사이로 옮겼습니다.');
  p = setKind(p, 1, 'death');
  assert.equal(p.notice, undefined, '종류만 바꿨는데 앞 알림이 남음');
  p = adjustEntry(p, 2, -1);
  assert.deepEqual(p.entries, [5, 3]);
  assert.deepEqual(p.swapped, [1]);
  assert.equal(p.notice, undefined);
  assert.equal(p.blocked, undefined);
  // 막힌 결과를 다시 넣어도 되돌리기 버튼은 살아 있다(예전에는 blocked가 남아 canAdjust가 모두 거짓)
  let q = adjustEntry(P17(), 2, 1);
  const stuck = adjustEntry(q, 2, 1);
  assert.ok(stuck.blocked);
  assert.equal(canAdjust(stuck, 2, -1), true);
  const back = adjustEntry(stuck, 2, -1);
  assert.equal(back.blocked, undefined);
  assert.equal(back.entries[1], 15);
  // 막히면 이번 까닭 하나만(앞의 알림은 없음)
  const moved = setRounds(setRevive(P17(), { after: 4, count: 1 }), 10);
  assert.ok(moved.notice);
  const blockedAfterMove = setKind(moved, 1, 'nope');
  assert.ok(blockedAfterMove.blocked);
  assert.equal(blockedAfterMove.notice, undefined);
});

test('오늘 게임 틀(GPT 2차 2번): 빠지거나 망가진 값은 예외 없이 실패와 까닭', () => {
  const bad = [
    { n: 5, R: 2 },                                                              // entries 없음
    { n: 5, R: 2, entries: [5, 3], picked: [['prison']] },                       // 종류가 배열
    { n: 5, R: 2, entries: [5, 3], picked: [{ toString: 'bad' }] },              // 글자로 바꿀 수 없는 값
    { n: 5, R: 2, entries: [5, 3], picked: 'prison' },
    { n: 5, R: 2, entries: [5, 3], revive: [1] },
    { n: 5, R: '2', entries: [5, 3] },
    { n: 5, R: 2, entries: '5,3' },
    null, undefined, 7, 'x', {},
  ];
  for (const b of bad) {
    const r = check(b);
    assert.equal(r.ok, false, JSON.stringify(b));
    assert.equal(typeof r.reason, 'string');
    // 바꾸는 함수와 버튼 계산도 멈추지 않는다
    for (const f of [() => adjustEntry(b, 2, 1), () => setKind(b, 1, 'prison'), () => setRounds(b, 3), () => setRevive(b, null),
      () => canAdjust(b, 2, 1), () => canToggleKind(b, 1), () => canSetRounds(b, 3), () => canSetRevive(b, null)]) {
      const out = f();
      assert.ok(out === false || (out && out.ok === false), JSON.stringify(b));
    }
  }
  // 나누기 전 단계(defaultPlan)는 entries 없이도 되고, 종류 값이 이상하면 막는다
  assert.equal(defaultPlan(5, 2).ok, true);
  assert.equal(defaultPlan(5, 2, null, [['prison']]).ok, false);
  assert.equal(setKind(defaultPlan(5, 2), 1, ['prison']).blocked, '감옥동 또는 데스매치만 고를 수 있습니다.');
  assert.equal(roundOk(5, 1, ['prison']), false);
});

test('오늘 게임 틀(12-14 12:42 YS): 총 인원은 화면에서 바꾼다(라운드 수·부활전·결승 방식 처리)', () => {
  // 손대지 않은 라운드 수는 새 인원의 기본값으로
  const p = setPlayers(P17(), 12);
  assert.equal(p.ok, true);
  assert.deepEqual([p.n, p.R], [12, recommendedRounds(12)]);
  assert.equal(p.notice, undefined);
  // 직접 바꾼 라운드 수는 되는 데까지 그대로
  const five = setPlayers(setRounds(P17(), 5), 16);
  assert.deepEqual([five.n, five.R], [16, 5]);
  // 직접 바꾼 라운드 수가 새 인원에서 안 되면 맞추고 알림
  const tooMany = setPlayers(setRounds(P17(), 15), 6);
  assert.equal(tooMany.ok, true);
  assert.ok(tooMany.R <= 4);
  assert.match(tooMany.notice, /라운드로 맞췄습니다/);
  // 부활전은 남기되 자리를 범위 안으로, 결승 방식은 그대로, 직접 고른 종류는 지움
  const withRv = setFinal(setKind(setRevive(P17(), { after: 6, count: 2 }), 2, 'prison'), 'bo3');
  const six = setPlayers(withRv, 6);
  assert.equal(six.ok, true);
  assert.ok(six.revive && six.revive.count === 2);
  const sp = reviveSpots(six.R);
  assert.ok(six.revive.after >= sp[0] && six.revive.after <= sp[1]);
  assert.equal(six.final, 'bo3');
  assert.equal(six.picked, null);
  // 5~20명 밖은 막고 앞의 틀 그대로
  const out = setPlayers(defaultPlan(20), 21);
  assert.equal(out.blocked, '참가 인원은 5~20명입니다.');
  assert.equal(out.n, 20);
  assert.equal(canSetPlayers(defaultPlan(5), 4), false);
  assert.equal(canSetPlayers(defaultPlan(5), 6), true);
  // 5명부터 20명까지 한 명씩 올리고 내려도 늘 말이 되는 틀
  let q = defaultPlan(5);
  for (let n = 6; n <= 20; n++) { q = setPlayers(q, n); assert.equal(q.ok, true); assert.equal(q.n, n); }
  for (let n = 19; n >= 5; n--) { q = setPlayers(q, n); assert.equal(q.ok, true); assert.equal(q.n, n); }
});

test('오늘 게임 틀(12-14 12:42 YS): 결승은 갬빗 없이 단판 또는 3판 2선승, 준결승은 마지막 라운드', () => {
  const one = P17();
  assert.equal(one.final, 'one');
  const bo3 = setFinal(one, 'bo3');
  assert.equal(bo3.final, 'bo3');
  assert.deepEqual(bo3.entries, one.entries);                                  // 인원은 그대로
  for (let i = 0; i < 3; i++) assert.ok(bo3.time[i] > one.time[i]);            // 시간만 길어짐
  assert.ok(timeOf(one.rounds, 'bo3')[1] > timeOf(one.rounds, 'one')[1]);
  assert.equal(setFinal(one, 'best5').blocked, '결승은 단판 또는 3판 2선승입니다.');
  assert.equal(check({ ...one, final: 'x' }).ok, false);
  // 라운드 수·부활전을 바꿔도 결승 방식은 남는다
  assert.equal(setRounds(bo3, 6).final, 'bo3');
  assert.equal(setRevive(bo3, { after: 5, count: 1 }).final, 'bo3');
  // 모든 기본 틀(부활전 포함)에서 마지막 라운드는 바로 탈락 0, 탈락 매치 x−1명 중 x−2명 탈락(1등만 직행).
  // GPT 검수 G-1214-130447-3 1번: 예전에는 "직행 1명"만 봐서 5명 준결승의 꼴찌 바로 탈락(2,460개 중 587개)을 놓쳤다.
  // 그 밖의 라운드는 준결승 표시가 없다.
  let all = 0;
  for (let n = 5; n <= 20; n++) {
    for (const rc of [0, 1, 2, 3]) {
      for (let R = 1; R <= n - 2 + rc; R++) {
        const sp = rc ? reviveSpots(R) : [0, 0];
        if (!sp) continue;
        for (let a = sp[0]; a <= sp[1]; a++) {
          const p = defaultPlan(n, R, rc ? { after: a, count: rc } : null);
          if (!p.ok) continue;
          all++;
          const rs = p.rounds.filter((r) => !r.revive);
          const last = rs.at(-1);
          assert.deepEqual([last.d, last.m, last.e, last.semi], [0, last.x - 1, last.x - 2, true], `${n}명 ${R}라운드 부활 ${rc}`);
          assert.ok(rs.slice(0, -1).every((r) => !r.semi));
        }
      }
    }
  }
  assert.ok(all >= 2460, `만들어지는 틀 ${all}개`);                             // 준결승 나눔을 바꿔도 전에 되던 틀은 그대로 된다
  // 시간: 준결승 데스매치는 1:1을 x−2판 이어서 하므로 4명 준결승(3명이 이어서)은 3명 준결승보다 1:1이 한 판 많다
  const semi3 = { no: 1, x: 3, k: 1, ...split(3, 1, 'death', true) }, semi4 = { no: 1, x: 4, k: 2, ...split(4, 2, 'death', true) };
  const t3 = timeOf([semi3]), t4 = timeOf([semi4]);
  assert.ok(t4[1] > t3[1]);
});

test('오늘 게임 틀(GPT 검수 G-1214-130447-3 1번): 17명 5·6라운드 준결승은 1등 직행, 나머지 모두 탈락 매치', () => {
  // GPT 재현: 17명 5라운드면 마지막 5명 중 5등이 바로 떨어지고 2~4등만 감옥동이었다. 이제 2~5등 4명이 감옥동에서 1명만 산다.
  const five = setRounds(P17(), 5);
  const last5 = five.rounds.at(-1);
  assert.deepEqual([last5.x, last5.kind, last5.d, last5.m, last5.e], [5, 'prison', 0, 4, 3]);
  // 6라운드면 마지막 4명 중 꼴찌가 바로 떨어지고 둘만 1:1이었다. 이제 2~4등 3명이 1:1을 이어서 1명만 산다
  const six = setRounds(P17(), 6);
  const last6 = six.rounds.at(-1);
  assert.deepEqual([last6.x, last6.kind, last6.d, last6.m, last6.e], [4, 'death', 0, 3, 2]);
  // 4명 준결승은 감옥동(3명 중 1명 생존)으로도 바꿀 수 있다
  assert.equal(canToggleKind(six, 6), true);
  const p6 = setKind(six, 6, 'prison');
  assert.deepEqual([p6.rounds.at(-1).kind, p6.rounds.at(-1).m, p6.rounds.at(-1).e], ['prison', 3, 2]);
  // 3명 준결승(17명 기본 8라운드)은 1:1만 된다
  assert.equal(canToggleKind(P17(), 8), false);
});

test('오늘 게임 틀(GPT 검수 G-1214-130447-3 2번): 직접 정한 라운드 수는 총 인원을 바꾸는 도중에도 남는다', () => {
  // GPT 재현 1(17명 추천이 7라운드가 된 12-14 18:11 뒤로 숫자만 옮김): 17명 → 라운드를 추천 7에서 6으로 → 4·5 사이 2명 부활
  // → 16명 → 15명. 예전에는 인원을 바꾸면 추천 라운드 수로 돌아갔다(알림 없음).
  let p = setRounds(defaultPlan(17), 6);
  assert.equal(p.fixedR, true);
  p = setRevive(p, { after: 4, count: 2 });
  assert.deepEqual([p.R, p.fixedR], [6, true]);
  p = setPlayers(p, 16);
  assert.deepEqual([p.n, p.R, p.fixedR], [16, 6, true]);
  p = setPlayers(p, 15);
  assert.deepEqual([p.n, p.R, p.fixedR], [15, 6, true]);
  assert.equal(p.notice, undefined);
  // GPT 재현 2: 부활 없이 17명 6라운드 → 16 → 15 → 14 → 13. 추천 수가 바뀌어도(16명 6, 13명 5) 직접 정한 6을 지킨다.
  let q = setRounds(defaultPlan(17), 6);
  for (const n of [16, 15, 14, 13]) { q = setPlayers(q, n); assert.deepEqual([q.n, q.R], [n, 6]); }
  // 거꾸로 올려도 그대로
  for (const n of [15, 16, 17, 18]) { q = setPlayers(q, n); assert.deepEqual([q.n, q.R], [n, 6]); }
  // 추천 라운드 수로 되돌리면 다시 추천을 따른다(17명 추천 7 → 12명이면 추천 5)
  let r = setRounds(setRounds(defaultPlan(17), 6), 7);
  assert.equal(r.fixedR, false);
  r = setPlayers(r, 12);
  assert.deepEqual([r.R, r.fixedR], [recommendedRounds(12), false]);
  // 직접 정한 수가 새 인원에서 안 되면: 많아야 n−2(+부활)까지 줄여 지키고, 그래도 안 되면 추천 수로 맞추며 알림
  const cut = setPlayers(setRounds(defaultPlan(10), 8), 9);                   // 10명 8라운드 → 9명이면 많아야 7라운드
  assert.deepEqual([cut.R, cut.fixedR], [7, true]);
  assert.match(cut.notice, /9명이면 7라운드로 맞췄습니다/);
  // 손대지 않았으면 인원을 바꿀 때 추천 수를 따른다(알림 없음)
  const auto = setPlayers(setPlayers(P17(), 16), 15);
  assert.deepEqual([auto.R, auto.fixedR, auto.notice], [recommendedRounds(15), false, undefined]);
  // 종류·입장 인원·결승 방식을 바꿔도 "직접 정함"은 그대로
  let s = setRounds(P17(), 6);
  s = setFinal(setKind(adjustEntry(s, 2, 1), 1, 'death'), 'bo3');
  assert.equal(s.fixedR, true);
  // 저장 값 모양: 참·거짓·없음만
  assert.equal(check({ ...P17(), fixedR: 'yes' }).ok, false);
  assert.equal(check({ ...P17(), fixedR: undefined }).fixedR, false);
});


test('오늘 게임 틀(GPT 검수 G-1214-140429 C): 라운드 수보다 긴 종류 목록은 받지 않고, 라운드를 줄일 때는 먼저 자른다', () => {
  const p = setRounds(defaultPlan(12), 4);
  assert.equal(check({ ...p, picked: [null, null, null, null, 'death'] }).ok, false);
  assert.equal(shapeError({ ...p, picked: [null, null, null, null, 'death'] }), '라운드 종류가 라운드 수보다 많습니다.');
  assert.equal(check({ ...p, picked: [null, 'death'] }).ok, true);                  // 짧은 목록은 괜찮다
  // 5라운드에서 5라운드 종류를 고른 뒤 4라운드로 줄이면 목록도 4칸으로(예전에는 5칸이 남아 다시 늘리면 되살아남)
  let q = setKind(setRounds(defaultPlan(12), 5), 5, 'prison');
  if (!q.blocked) {
    q = setRounds(q, 4);
    assert.equal(q.ok, true);
    assert.ok(!q.picked || q.picked.length <= 4);
    const back = setRounds(q, 5);
    assert.ok(!back.picked || back.picked[4] == null, '줄였다 늘리면 지워진 칸의 종류가 되살아나지 않는다');
  }
  // 무작위 조작 뒤에도 늘 라운드 수 이하
  let r = P17();
  for (let i = 0; i < 300; i++) {
    const op = i % 3;
    r = op === 0 ? setRounds(r, r.R + (i % 7 < 3 ? 1 : -1)) : op === 1 ? setKind(r, 1 + (i % r.R), i % 2 ? 'prison' : 'death') : setPlayers(r, 5 + (i * 7) % 16);
    assert.ok(!r.picked || r.picked.length <= r.R, `${i}번째`);
  }
});

// ----- GPT 검수 G-1214-191727(12.14-20 오늘 게임 짜기 1차 검수) -----

test('오늘 게임 틀(GPT 검수 G-1214-191727 2번): 라운드 수를 직접 정하지 않았으면 부활전을 바꿀 때 추천 라운드 수로 다시 맞춘다', () => {
  // 17명 기본 7라운드에 3·4 사이 1명 부활 → 추천 8라운드. 3·4 사이는 8라운드의 범위(4·5 ~ 7·8) 밖이라 4·5로 옮기고 알린다
  const base = defaultPlan(17);
  let p = setRevive(base, { after: 3, count: 1 });
  assert.equal(p.ok, true);
  assert.deepEqual([p.R, p.fixedR, p.revive.after], [recommendedRounds(17, { count: 1 }), false, 4]);
  assert.equal(p.R, 8);
  assert.match(p.notice, /추천 라운드가 8개라 8라운드로 맞췄습니다/);
  assert.match(p.notice, /4·5 사이로 옮겼습니다/);
  // 3명으로 늘리면 9라운드. 예전에는 7라운드 그대로라 10명 이하에서도 3명씩 떨어졌다
  p = setRevive(p, { ...p.revive, count: 3 });
  assert.equal(p.R, 9);
  const d = drops(p);
  assert.ok(p.entries.every((x, i) => x > 10 || d[i] <= 2), `${p.entries} / ${d}`);
  // 부활전을 빼면 처음 틀로 돌아온다
  const back = setRevive(p, null);
  assert.deepEqual([back.R, back.entries], [base.R, base.entries]);
  assert.match(back.notice, /패자부활전이 없으면 추천 라운드가 7개라/);
  // 추천 수가 그대로면 알림 없음(17명 2명 부활도 추천 8 → 8)
  const same = setRevive(setRevive(base, { after: 4, count: 1 }), { after: 4, count: 2 });
  assert.equal(same.R, 8);
  assert.equal(same.notice, undefined);
  // 직접 정한 라운드 수는 지킨다(전과 같음): 6라운드로 정하고 부활을 넣어도 6라운드, 직접 정함도 그대로
  const fixed = setRevive(setRounds(base, 6), { after: 3, count: 2 });
  assert.deepEqual([fixed.R, fixed.fixedR], [6, true]);
  assert.equal(fixed.notice, undefined);
});

test('오늘 게임 틀(GPT 검수 G-1214-191727 2번): 기본 틀의 모든 부활 자리에서 1→2→3명으로 바꿔도 10명 이하 라운드는 2명까지(첫 판 예외 둘만)', () => {
  // GPT 재현: 예전에는 성공 131건 가운데 84건에서 10명 이하 라운드가 3명 이상 떨어졌다
  let ok = 0;
  const over = [];
  for (let n = 5; n <= 20; n++) {
    const base = defaultPlan(n);
    const sp = reviveSpots(base.R);
    if (!sp) continue;
    for (let a = sp[0]; a <= sp[1]; a++) {
      let p = base;
      for (let c = 1; c <= 3; c++) {
        const q = setRevive(p, { after: p.revive ? p.revive.after : a, count: c });
        if (!q.ok || q.blocked) continue;
        ok++;
        const ks = drops(q);
        if (q.entries.some((x, i) => x <= 10 && ks[i] >= 3)) over.push(`${n}명 ${q.revive.after}뒤 ${c}명`);
        p = q;
      }
    }
  }
  assert.equal(ok, 131);
  // 남는 둘은 5·6명이 1라운드 뒤 2명 부활: 부활전 전에 돌아올 사람(2명)보다 많이(3명) 떨어져야 해서 다른 길이 없다(55-머)
  assert.deepEqual(over, ['5명 1뒤 2명', '6명 1뒤 2명']);
});

test('오늘 게임 틀(GPT 검수 G-1214-191727 1번): 추천 라운드 수에서 10명 이하 라운드가 3명 떨어지는 부활 설정은 알려진 17가지뿐', () => {
  // 5·6명 1라운드 뒤 2명 부활(위와 같은 까닭), 6~20명 준결승 바로 앞 3명 부활(준결승이 5명이 되어 1등 + 탈락 매치 1명만 결승 → 3명 탈락).
  // 같은 자리·같은 라운드 수로는 다른 길이 없다(GPT 별도 열거). 한 자리 앞에 넣거나 2명으로 줄이면 2명씩이 된다(55-머에 적음).
  const over = [];
  for (let n = 5; n <= 20; n++) for (let c = 1; c <= 3; c++) {
    const R = recommendedRounds(n, { count: c });
    const sp = reviveSpots(R);
    for (let a = sp[0]; a <= sp[1]; a++) {
      const p = defaultPlan(n, R, { after: a, count: c });
      if (!p.ok) continue;
      const ks = drops(p);
      const i = p.entries.findIndex((x, j) => x <= 10 && ks[j] >= 3);
      if (i < 0) continue;
      over.push(n);
      const firstRound = a === 1 && c === 2 && i === 0 && n <= 6;
      const semiAfter3 = c === 3 && a === R - 1 && i === R - 1 && p.entries[i] === 5;
      assert.ok(firstRound || semiAfter3, `${n}명 ${R}라운드 ${a}뒤 ${c}명: ${p.entries} / ${ks}`);
      // 한 자리 앞(되면)이나 2명 부활이면 2명까지
      const alt = [a > sp[0] ? defaultPlan(n, R, { after: a - 1, count: c }) : null, defaultPlan(n, recommendedRounds(n, { count: 2 }), { after: Math.min(a, R - 1), count: 2 })].filter((q) => q && q.ok);
      if (!firstRound) assert.ok(alt.some((q) => { const k2 = drops(q); return q.entries.every((x, j) => x > 10 || k2[j] <= 2); }), `${n}명 대안`);
      // 5·6명 첫 판 뒤 2명 부활은 한 자리 앞이 없다. 한 자리 뒤로 옮기면 2명씩이다(ChatGPT 2차 검수 G-1218-095810 3: 5명 2·1·2, 6명 2·2·2)
      if (firstRound) {
        const later = defaultPlan(n, R, { after: a + 1, count: c });
        assert.equal(later.ok, true);
        assert.deepEqual(drops(later).filter((k) => k > 0), n === 5 ? [2, 1, 2] : [2, 2, 2], `${n}명 한 자리 뒤`);
      }
    }
  }
  assert.equal(over.length, 17);
});

test('오늘 게임 틀(ChatGPT 2차 검수 G-1218-095810 1): 지금과 같은 부활전 설정을 다시 누르면 손으로 맞춘 인원이 그대로', () => {
  const base = defaultPlan(17);                                                   // 17명 7라운드, 추천을 따름
  const mine = adjustEntry(base, 2, -1);                                          // 2라운드 14 → 13명
  assert.equal(mine.entries[1], 13);
  // 부활전 "없음"을 다시 누름: 예전에는 14명으로 돌아갔다(알림 없이)
  const again = setRevive(mine, null);
  assert.deepEqual([again.entries, again.notice, again.blocked], [mine.entries, undefined, undefined]);
  // 부활전이 있을 때 같은 자리를 다시 누름(8라운드 "4·5 사이"): 예전에는 손댄 15명이 14명으로
  const rv = setRevive(base, { after: 4, count: 1 });
  const mine2 = adjustEntry(rv, 3, 1);
  const again2 = setRevive(mine2, { after: 4, count: 1 });
  assert.deepEqual([again2.entries, again2.R, again2.notice], [mine2.entries, 8, undefined]);
  assert.equal(canSetRevive(mine2, { after: 4, count: 1 }), true, '누를 수는 있다(아무것도 안 바뀜)');
  // 예전 기본 라운드(17명 8라운드)로 저장된 "추천을 따름·부활 없음" 틀에서 "없음"을 다시 눌러도 8라운드 그대로(예전에는 7로 바뀜)
  const old = defaultPlan(17, 8, null, null, null, false);
  assert.deepEqual([old.R, old.fixedR], [8, false]);
  assert.equal(setRevive(old, null).R, 8);
});

test('오늘 게임 틀(ChatGPT 2차 검수 G-1218-095810 2): 부활전 자리 버튼은 넣은 뒤의 라운드 수로 보여 주고, 누른 자리가 그대로 들어간다', () => {
  // 17명 7라운드(추천을 따름)에서 부활 1명을 넣으면 8라운드라, 자리 버튼은 8라운드의 "4·5"~"7·8 사이"
  const base = defaultPlan(17);
  assert.deepEqual(reviveSpotsFor(base, 1), [4, 7]);
  const got = [];
  for (let a = 4; a <= 7; a++) { const q = setRevive(base, { after: a, count: 1 }); got.push([q.R, q.revive.after]); assert.doesNotMatch(q.notice || '', /옮겼습니다/); }
  assert.deepEqual(got, [[8, 4], [8, 5], [8, 6], [8, 7]], '예전에는 7라운드의 "3·4"와 "4·5"가 모두 8라운드 "4·5"가 되었다');
  // 라운드 수를 직접 정했으면 지금 라운드 수의 자리(6라운드면 "3·4"~"5·6"), 라운드 수도 그대로
  const fixed = setRounds(base, 6);
  assert.equal(fixed.fixedR, true);
  assert.deepEqual(reviveSpotsFor(fixed, 1), [3, 5]);
  assert.deepEqual([setRevive(fixed, { after: 3, count: 1 }).R, setRevive(fixed, { after: 3, count: 1 }).revive.after], [6, 3]);
  // 부활전이 이미 있으면 지금 라운드 수의 자리이고, 자리만 옮기면 라운드 수는 그대로(추천과 다른 수여도)
  const nine = setRevive(defaultPlan(17, 9, null, null, null, false), { after: 5, count: 1 });
  assert.equal(nine.R, 8, '부활을 넣을 때는 추천 8로');
  const odd = defaultPlan(17, 9, { after: 5, count: 1 }, null, null, false);   // 예전에 저장된, 추천(8)과 다른 9라운드·추천을 따름
  assert.deepEqual(reviveSpotsFor(odd, 1), reviveSpots(9));
  assert.deepEqual([setRevive(odd, { after: 6, count: 1 }).R, setRevive(odd, { after: 6, count: 1 }).revive.after], [9, 6]);
  // 5~20명 기본 틀 × 부활 1~3명: 버튼에 보이는 자리 가운데 누를 수 있는 것은 모두 그 자리 그대로 들어가고(옮김 없음),
  // 누를 수 없는 것은 바꾸지 않는다. 부활전이 있는 틀에서 자리만 옮기면 라운드 수가 그대로
  let shown = 0;
  for (let n = 5; n <= 20; n++) for (let c = 1; c <= 3; c++) {
    const p = defaultPlan(n);
    const sp = reviveSpotsFor(p, c);
    if (!sp) continue;
    for (let a = sp[0]; a <= sp[1]; a++) {
      shown++;
      const q = setRevive(p, { after: a, count: c });
      if (!canSetRevive(p, { after: a, count: c })) { assert.ok(q.blocked, `${n}명 ${c}명 ${a}`); continue; }
      assert.equal(q.revive.after, a, `${n}명 ${c}명 ${a}뒤`);
      assert.doesNotMatch(q.notice || '', /옮겼습니다/);
      const s2 = reviveSpots(q.R);
      for (let b = s2[0]; b <= s2[1]; b++) { const m = setRevive(q, { after: b, count: c }); if (m.ok && !m.blocked) assert.equal(m.R, q.R); }
    }
  }
  assert.ok(shown > 150, `자리 버튼 ${shown}개`);
});

test('오늘 게임 틀(ChatGPT 3차 검수 G-1218-104759 1): 손으로 바꾼 입장 인원이 부활전을 바꿔 다시 나뉘면 알린다', () => {
  const rv = setRevive(defaultPlan(17), { after: 4, count: 1 });               // 17명 8라운드, 4·5 사이 1명
  assert.doesNotMatch(rv.notice || '', /손으로/, '기본 나눔에서 바꾸면 알릴 것 없음');
  const mine = adjustEntry(rv, 2, -1);                                           // 2라운드 15 → 14명
  assert.equal(mine.entries[1], 14);
  const moved = setRevive(mine, { after: 5, count: 1 });                         // 자리만 옮김: 8라운드 그대로, 인원은 다시 나눔
  assert.equal(moved.R, 8);
  assert.equal(moved.entries[1], 15);
  assert.match(moved.notice, /손으로 바꾼 라운드 입장 인원은 새 틀에 맞춰 다시 나눴습니다/);
  // 빼거나 인원을 바꿔도 같은 알림(라운드 수 알림과 함께)
  assert.match(setRevive(mine, null).notice, /추천 라운드가 7개라.*손으로 바꾼/);
  assert.match(setRevive(mine, { after: 4, count: 2 }).notice, /손으로 바꾼/);
  // 같은 설정 다시 누르기는 여전히 그대로(알림 없음)
  assert.equal(setRevive(mine, { after: 4, count: 1 }).notice, undefined);
  // 감옥동/데스매치만 바꾼 틀은 손으로 바꾼 인원이 아니다
  const k = setKind(rv, 1, rv.kinds[0] === 'prison' ? 'death' : 'prison');
  if (k.ok && !k.blocked) assert.doesNotMatch(setRevive(k, { after: 5, count: 1 }).notice || '', /손으로/);
});

test('준결승 힛스테이와 감옥동 2명 탈락의 한 경기·두 경기 어림을 구분한다', () => {
  const round = { x: 4, kind: 'prison', m: 3, e: 2 };
  const delta = (m,i) => timeOf([{...round,m}])[i] - timeOf([{...round,m,e:1}])[i];
  assert.equal(delta(3,1),0);
  assert.equal(delta(4,1),594 + 150);
  assert.equal(delta(5,1),594 + 150);
  assert.equal(delta(6,1),0);
  assert.ok(delta(6,2)>0);
  assert.equal(delta(7,2),0);
  const other = timeOf([])[1] + 594 + 150;
  assert.equal(timeOf([{...round,semi:true}])[1]-other,25*(13*6+10)+90+150);
});

test('한 게임 예상: 경기마다 준비 0·150·300초, 중간 휴식 한 번', () => {
  // 2명 대표 경기(19회 × 5/10/18초)와 경기당 진행 여유 90초.
  assert.deepEqual(timeOf([]), [185, 280+150, 432+300]);
  assert.deepEqual(timeOf([], 'bo3'), [2*185, 2.5*430, 3*732]);
  const round = {x: 4, kind: 'death', e: 1};
  const noBreak = timeOf([round]).map((t,i) => t - timeOf([])[i]);
  for (const n of [2, 6]) {
    assert.deepEqual(timeOf(Array(n).fill(round)).map((t,i) => t - timeOf([])[i] - n * noBreak[i]), [0,90,180]);
  }
});
