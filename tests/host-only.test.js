// 공용 화면만 할 수 있는 입력을 참가자 폰이 보내면 게임 규칙이 거절하는지 본다.
//
// 왜 필요한가(2026-12-13 ChatGPT 게임팩 검수 G-1213-204102 H2, G-1213-204203):
// 엔진(core/engine.js의 gameAction)은 폰이 보낸 입력 { t: 'g', payload: { gid, a } }을 그대로 게임의 applyAction(st, 보낸 사람 uid, a)에 넘긴다.
// 공용 화면의 "대신 진행"은 엔진이 applyAction(st, '@host', { t: 'force' })로 부르는데, 게임 규칙이 보낸 사람을 보지 않으면
// 참가자가 폰에서 { t: 'force' }를 직접 보내(정상 화면에는 버튼이 없지만 브라우저 개발 도구로는 보낼 수 있다)
// 남의 차례를 시간 초과로 넘기거나(힛스테이·인디언 포커는 포기, 나인 멘스 모리스는 그 판 패배) 단계를 일찍 닫을 수 있었다.
// 이 시험은 게임 25개 모두에서, 공용 화면이 "대신 진행"을 할 수 있는 순간을 찾아 그때 참가자가 같은 입력을 보내면
// 거절되고 상태가 하나도 바뀌지 않는지 확인한다. 공용 화면만 보내는 다른 입력('away', 남을 빼는 'quit')도 함께 본다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { GAME_LIST } from '../core/registry.js';

const HOST = '@host';
const T0 = 1_800_000_000_000;
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'P' + (i + 1), name: '참가자' + (i + 1) }));
const clone = (x) => JSON.parse(JSON.stringify(x));

/** 게임의 기본 인원(최소 인원, 단 무거운 13처럼 최소가 큰 게임은 그 수). */
const sizeOf = (meta) => Math.max(2, meta.minPlayers || 2);

/** 공용 화면의 "대신 진행"이 받아들여지는 상태를 찾는다. 처음 상태에서 안 되면 가장 이른 타이머를 차례로 불러 본다(최대 40번). */
function findForceable(logic, n, seed) {
  let now = T0;
  let st = logic.createState({ players: people(n), config: {}, seed, now });
  for (let i = 0; i < 40; i++) {
    const draft = clone(st);
    const r = logic.applyAction(draft, HOST, { t: 'force' }, { now });
    if (r && r.ok) return { st, now };
    if (logic.isOver(st)) return null;
    const timers = (logic.timers(st) || []).slice().sort((a, b) => a.at - b.at);
    if (!timers.length) return null;
    now = Math.max(now, timers[0].at);
    logic.onTimer(st, timers[0].id, { now });
  }
  return null;
}

test('공용 화면 전용 입력: 참가자 폰이 보낸 "대신 진행"은 모든 게임에서 거절되고 상태가 그대로다', () => {
  let checked = 0;
  for (const logic of GAME_LIST) {
    const n = sizeOf(logic.meta);
    const found = findForceable(logic, n, 7);
    if (!found) continue;                                             // 대신 진행할 일이 없는 게임(십이장기 등)은 건너뜀
    checked++;
    for (const p of people(n)) {
      const before = JSON.stringify(found.st);
      const draft = clone(found.st);
      const r = logic.applyAction(draft, p.id, { t: 'force' }, { now: found.now });
      assert.ok(!r || !r.ok, `${logic.meta.name}: 참가자 ${p.id}의 대신 진행이 받아들여짐`);
      assert.equal(JSON.stringify(draft), before, `${logic.meta.name}: 거절했는데 상태가 바뀜`);
    }
  }
  assert.ok(checked >= 20, `대신 진행을 시험한 게임 수 ${checked}`);
});

test('공용 화면 전용 입력: 참가자가 남의 자리 비움을 켜거나 남을 게임에서 뺄 수 없다(meta.away·meta.drop이 있는 게임)', () => {
  const some = GAME_LIST.filter((g) => g.meta.away || g.meta.drop);
  assert.ok(some.length >= 1, '자리 비움·빼기를 받는 게임이 하나는 있어야 한다');
  for (const logic of some) {
    const n = Math.max(3, sizeOf(logic.meta));
    const st = logic.createState({ players: people(n), config: {}, seed: 7, now: T0 });
    // 자리 비움(away)은 공용 화면만 알린다
    const before = JSON.stringify(st);
    const d1 = clone(st);
    const r1 = logic.applyAction(d1, 'P1', { t: 'away', pid: 'P2', on: true }, { now: T0 });
    assert.ok(!r1 || !r1.ok, `${logic.meta.name}: 참가자가 남의 자리 비움을 켬`);
    assert.equal(JSON.stringify(d1), before, `${logic.meta.name}: away 거절했는데 상태가 바뀜`);
    // 그만하기(quit)는 참가자가 보내면 자기 자신만 빠진다. pid에 남을 적어도 남은 그대로다
    const d2 = clone(st);
    logic.applyAction(d2, 'P1', { t: 'quit', pid: 'P2' }, { now: T0 });
    assert.ok(!(d2.quit || {}).P2, `${logic.meta.name}: 참가자가 남(P2)을 게임에서 뺌`);
  }
});

// 규칙 안내의 움직이는 예시(games/<파일>.view.js의 rulesHtml)는 게임 규칙 함수를 직접 불러 예시 판을 만든다.
// 그중 다섯 게임(시간 경매, 러시안 룰렛, 돼지 저금통, 그라데이션, 인디언 포커)은 예시 안에서 "대신 진행"을 보내므로,
// 위 고침 뒤에는 '@host'로 보내야 한다. 처음 고칠 때 보낸 사람을 null로 둔 예시가 오류를 내 공용 화면의 규칙 안내가
// 뜨지 않았다(크롬 시험 e2e가 시간 경매 규칙 안내에서 멈춤). 예시가 모두 오류 없이 그려지는지 여기서 먼저 잡는다.
test('규칙 안내의 움직이는 예시: 모든 게임에서 오류 없이 그려진다(예시가 보내는 "대신 진행"이 거절되지 않음)', async () => {
  let drawn = 0;
  for (const logic of GAME_LIST) {
    const view = await import(`../games/${logic.meta.id}.view.js`);
    if (typeof view.rulesHtml !== 'function') continue;               // 예시가 아직 없는 게임(힛스테이, 저격 홀덤)은 건너뛴다
    const html = view.rulesHtml({});
    assert.ok(typeof html === 'string' && html.length > 0, `${logic.meta.name}: 예시가 비었습니다`);
    drawn++;
  }
  assert.ok(drawn >= 20, `예시를 그려 본 게임 수 ${drawn}`);
});
