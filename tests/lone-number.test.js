// 혼자 숫자 규칙 시험. 채점(혼자면 N+1−x), 동점 가르기(혼자 횟수 → 다시 고르기 → 추첨), 일찍 공개, 자리 비움과 빼기, 마감, 비밀 화면, 크기를 본다.
// ChatGPT 지시서(docs/ai/gpt/G-1213-204441-혼자-숫자-지시서.md) 끝의 "Claude 시험 요청" 일곱 가지를 모두 넣었다:
//   0·소수·N+1 거절, 한 사람의 재전송, 2명 중 한 명 탈주 시 단독 전환, 전원 같은 수, 두 동점 묶음의 같은 수, 다시 고르기 전원 미입력 후 종료, 복원 시 추첨 고정.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as ln from '../games/lone-number.logic.js';
import * as view from '../games/lone-number.view.js';
import { BOTS } from '../core/bots.js';
import { makeRng } from '../core/rng.js';

const T0 = 1_800_000_000_000;
const HOST = '@host';
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'P' + (i + 1), name: '사람' + (i + 1) }));
const ids = (n) => people(n).map((p) => p.id);
const clone = (x) => JSON.parse(JSON.stringify(x));

/** 상태 하나와 그것을 움직이는 도구. 시각은 직접 넘긴다. */
function game(n, config = {}, seed = 7, longIds = false) {
  const players = longIds ? people(n).map((p) => ({ ...p, id: p.id.padEnd(28, 'x') })) : people(n);
  const st = ln.createState({ players, config, seed, now: T0 });
  const act = (pid, a, now) => ln.applyAction(st, pid, a, { now });
  const fire = (now) => {                                                  // 엔진처럼: 가장 이른 타이머가 now 이전이면 그 시각으로 부른다
    for (let guard = 0; guard < 100; guard++) {
      const t = (ln.timers(st) || []).sort((a, b) => a.at - b.at)[0];
      if (!t || t.at > now) return;
      ln.onTimer(st, t.id, { now: t.at });
    }
  };
  /** 다음 내는 단계(정규 판 또는 다시 고르기)까지 넘기고 그 마감 시각을 돌려준다. */
  const open = () => { for (let k = 0; k < 5 && st.phase !== 'pick' && st.phase !== 'playoff'; k++) fire(st.until); assert.ok(st.phase === 'pick' || st.phase === 'playoff', st.phase); return st.until; };
  /** 이번 판에 xs[i]를 P(i+1)이 낸다(null이면 안 냄). 모두 내지 않았으면 마감까지 넘긴다. */
  const round = (xs) => {
    const t = open();
    xs.forEach((x, i) => { if (x !== null) assert.equal(act('P' + (i + 1), { t: 'pick', r: st.round, x }, t - 10000).ok, true, `P${i + 1} ${x}`); });
    if (st.phase === 'pick') fire(t);
  };
  return { st, act, fire, open, round };
}

test('혼자 숫자: 혼자 낸 숫자만 N+1−x점, 겹치거나 안 내면 0점이고 혼자 횟수를 센다', () => {
  const { st, round } = game(8, { rounds: 2 });
  round([1, 1, 2, 4, 4, 5, 8, null]);                                     // 지시서 예: 2·5·8이 혼자
  assert.equal(st.phase, 'show');
  assert.deepEqual(ids(8).map((id) => st.score[id]), [0, 0, 7, 0, 0, 4, 1, 0]);
  assert.deepEqual(ids(8).map((id) => st.solo[id]), [0, 0, 1, 0, 0, 1, 1, 0]);
  assert.equal(st.hist[0].n, 7);
  const pub = ln.publicView(st);
  assert.deepEqual(pub.last.counts, [2, 1, 0, 2, 1, 0, 0, 1], '숫자마다 몇 명이 냈는지만');
  assert.equal(pub.last.miss, 1);
  assert.equal(pub.scores, null, '열 판이 끝나기 전에는 누구의 총점도 공개하지 않는다');
  assert.deepEqual(ln.playerView(st, 'P6').hist, [{ round: 1, x: 5, pts: 4 }]);
});

test('혼자 숫자: 0·소수·N+1·글자는 받지 않고, 한 사람이 두 번 보내면 두 번째는 받지 않는다 (지시서 시험 요청 1·2)', () => {
  const { st, act, open } = game(9);
  const t = open();
  for (const x of [0, 1.5, 10, -1, '3', null]) assert.equal(act('P1', { t: 'pick', r: 1, x }, t - 1000).ok, false, `x=${x}`);
  assert.equal(act('P1', { t: 'pick', r: 1, x: 9 }, t - 1000).ok, true, 'N(9)까지는 받는다');
  const again = act('P1', { t: 'pick', r: 1, x: 3 }, t - 900);
  assert.equal(again.ok, false);
  assert.equal(st.picks.P1, 9, '처음 확정한 숫자가 남는다');
  assert.equal(act('P2', { t: 'pick', r: 2, x: 3 }, t - 900).ok, false, '다른 판 번호');
  assert.equal(act('P2', { t: 'pick', r: 1, x: 3, po: 1 }, t - 900).ok, false, '다시 고르기 표시가 붙은 입력');
  assert.equal(act('P2', { t: 'pick', r: 1, x: 3 }, t).ok, false, '마감 시각과 같으면 늦음');
  assert.equal(act('P3', { t: 'force' }, t - 900).ok, false, '대신 진행은 공용 화면만');
  assert.equal(act('P3', { t: 'quit', pid: 'P3' }, t - 900).ok, false, '폰에서는 빠질 수 없다');
});

test('혼자 숫자: 같은 숫자를 낸 두 사람 중 한 명이 마감 전에 빠지면 남은 사람은 혼자가 된다 (지시서 시험 요청 3)', () => {
  const { st, act, open, fire } = game(8, { rounds: 2 });
  const t = open();
  act('P1', { t: 'pick', r: 1, x: 3 }, t - 5000);
  act('P2', { t: 'pick', r: 1, x: 3 }, t - 5000);
  assert.equal(act(HOST, { t: 'quit', pid: 'P2' }, t - 4000).ok, true);
  fire(t);
  assert.equal(st.score.P1, 6, 'N은 처음 인원 8 그대로: 8+1−3');
  assert.equal(st.hist[0].xs[1], ln.OUT, '빠진 사람은 그 판에서 세지 않는다');
  // 닫힌 판은 소급하지 않는다: 2판에서 P3·P4가 같은 수를 낸 뒤 판이 닫히고, P4가 빠져도 P3은 0점 그대로
  const t2 = open();
  act('P3', { t: 'pick', r: 2, x: 1 }, t2 - 5000);
  act('P4', { t: 'pick', r: 2, x: 1 }, t2 - 5000);
  fire(t2);
  act(HOST, { t: 'quit', pid: 'P4' }, st.until - 1000);
  assert.equal(st.score.P3, 0);
});

test('혼자 숫자: 남은 사람이 2명이면 계속하고, 1명이면 그 사람이 1등으로 끝나고, 0명이면 순위 없이 끝난다', () => {
  const { st, act, open } = game(8, { rounds: 3 });
  const t = open();
  act('P1', { t: 'pick', r: 1, x: 2 }, t - 5000);
  for (let i = 3; i <= 8; i++) act(HOST, { t: 'quit', pid: 'P' + i }, t - 4000);
  assert.equal(st.phase, 'pick', '두 명이 남으면 계속');
  act('P2', { t: 'pick', r: 1, x: 2 }, t - 3000);
  assert.equal(st.phase, 'show', '남은 두 명이 모두 내면 공개');
  assert.equal(st.score.P1, 0, '두 명이 같은 숫자를 내면 둘 다 0점');
  act(HOST, { t: 'quit', pid: 'P2' }, st.until - 100);
  assert.equal(st.phase, 'over');
  assert.equal(st.end, 'one');
  const res = ln.getResult(st);
  assert.deepEqual(res.rankings.map((r) => [r.ids[0], r.rank]), [['P1', 1]]);
  assert.equal(res.unranked.length, 7);
  assert.equal(res.eliminated.length, 0, '게임 자체로는 아무도 탈락시키지 않는다');
  assert.match(res.note, /한 사람만 남아/);

  // 한 번도 안 냈어도 혼자 남은 사람은 1등이다(빼기는 한 명씩이므로 0명이 되기 전에 늘 이 경우에서 끝난다)
  const g2 = game(8);
  const t2 = g2.open();
  for (let i = 1; i <= 8; i++) g2.act(HOST, { t: 'quit', pid: 'P' + i }, t2 - 1000);
  assert.equal(g2.st.end, 'one');
  assert.equal(g2.act(HOST, { t: 'quit', pid: 'P8' }, t2 - 900).ok, false, '끝난 뒤에는 뺄 수 없다');
  assert.deepEqual(ln.getResult(g2.st).rankings.map((r) => r.ids[0]), ['P8']);
});

test('혼자 숫자: 모두 같은 숫자를 내도 유효한 판이고 모두 0점, 끝까지 모두 같으면 한 묶음으로 다시 고른다 (지시서 시험 요청 4)', () => {
  const { st, round } = game(8, { rounds: 2 });
  round([3, 3, 3, 3, 3, 3, 3, 3]);
  assert.equal(st.hist[0].n, 8);
  assert.ok(ids(8).every((id) => st.score[id] === 0));
  round([5, 5, 5, 5, 5, 5, 5, 5]);
  assert.equal(st.phase, 'show', '마지막 판을 보여 준 뒤 다시 고르기');
  assert.equal(st.po.groups.length, 1);
  assert.equal(st.po.groups[0].length, 8);
  assert.equal(st.po.his[0], 40, '여덟 명 묶음이면 1~40');
  const pub = ln.publicView(st);
  assert.equal(pub.scores.length, 8, '열 판(여기서는 두 판)이 끝나면 총점을 공개한다');
});

test('혼자 숫자: 아무도 한 번도 내지 않으면 다시 고르기 없이 순위를 내지 않는다', () => {
  const { st, round } = game(8, { rounds: 2 });
  round(Array(8).fill(null));
  round(Array(8).fill(null));
  assert.equal(st.phase, 'over');
  assert.equal(st.po, null);
  const res = ln.getResult(st);
  assert.equal(res.rankings.length, 0);
  assert.equal(res.unranked.length, 8);
  assert.match(res.note, /아무도/);
  // 끝난 뒤 표에도 순위가 없어야 한다(결과 목록과 맞춤. 평균의 3분의 2 검수 G-1213-215619 D와 같은 문제)
  const v = ln.publicView(st);
  assert.ok(v.final.table.every((r) => r.rank === null && !r.lot));
  assert.ok(!/<th>1\. /.test(view.publicHtml(v, { me: null, now: T0 })));
});

test('혼자 숫자: 두 동점 묶음이 같은 숫자를 내도 서로 겹치지 않고, 묶음 안에서만 센다 (지시서 시험 요청 5)', () => {
  // 8명, 한 판. P1·P2는 혼자 8(1점)·혼자 7(2점)… 이 아니라 두 묶음을 만들기 위해: P1·P2 = 0점(겹침 1), P3·P4 = 0점(겹침 2)은 같은 묶음이 되므로
  // 점수를 다르게 만든다: P5 혼자 3(6점), P6 혼자 4(5점), P7·P8 겹침 → 0점. 그러면 0점 묶음(P1·P2·P3·P4·P7·P8)과… 하나뿐이다.
  // 두 판으로 두 묶음을 만든다: 1판 P1 혼자 1(8점), P2 혼자 2(7점) … 2판에 P1·P2 겹침, P2 혼자 1 등으로 맞춘다.
  const { st, act, open, fire, round } = game(8, { rounds: 2 });
  round([1, 2, 5, 5, 6, 6, 7, 7]);       // P1 8점, P2 7점, 나머지 0
  round([2, 1, 5, 5, 6, 6, 7, 7]);       // P1 +7, P2 +8 → 둘 다 15점·혼자 2번. 나머지 6명은 0점·혼자 0번
  assert.equal(st.po.groups.length, 2);
  assert.deepEqual(st.po.groups[0], ['P1', 'P2'], '점수가 높은 묶음이 먼저');
  assert.equal(st.po.his[0], 10, '두 명이면 1~10');
  assert.equal(st.po.his[1], 30, '여섯 명이면 1~30');
  const t = open();
  assert.equal(st.phase, 'playoff');
  assert.equal(act('P1', { t: 'pick', r: 2, x: 11, po: 1 }, t - 1000).ok, false, '두 명 묶음은 10까지');
  assert.equal(act('P1', { t: 'pick', r: 2, x: 3 }, t - 1000).ok, false, '다시 고르기 표시가 없는 입력');
  act('P1', { t: 'pick', r: 2, x: 3, po: 1 }, t - 1000);
  act('P2', { t: 'pick', r: 2, x: 4, po: 1 }, t - 1000);
  act('P3', { t: 'pick', r: 2, x: 3, po: 1 }, t - 1000);           // P1과 같은 3이지만 다른 묶음이라 겹치지 않는다
  act('P4', { t: 'pick', r: 2, x: 25, po: 1 }, t - 1000);
  act('P5', { t: 'pick', r: 2, x: 25, po: 1 }, t - 1000);
  act('P6', { t: 'pick', r: 2, x: 9, po: 1 }, t - 1000);
  // P7·P8은 안 낸다 → −1
  fire(t);
  assert.equal(st.phase, 'pshow');
  assert.equal(st.po.pts.P1, 8, '두 명 묶음: 10+1−3');
  assert.equal(st.po.pts.P2, 7);
  assert.equal(st.po.pts.P3, 28, '여섯 명 묶음: 30+1−3, P1의 3과 겹치지 않는다');
  assert.equal(st.po.pts.P4, 0, '같은 묶음에서 겹침');
  assert.equal(st.po.pts.P6, 22);
  assert.equal(st.po.pts.P7, -1, '안 내면 −1(순서에만 쓰인다)');
  fire(st.until);
  assert.equal(st.phase, 'over');
  const res = ln.getResult(st);
  assert.deepEqual(res.rankings.map((r) => r.ids[0]).slice(0, 4), ['P1', 'P2', 'P3', 'P6']);
  assert.equal(st.score.P1, 15, '다시 고른 점수는 총점에 더하지 않는다');
  assert.deepEqual(res.rankings.map((r) => r.rank), [1, 2, 3, 4, 5, 6, 7, 8], '겹치지 않는 순위');
  // P4·P5(둘 다 0, 겹침), P7·P8(둘 다 −1)은 추첨으로 갈린다
  const lotRows = res.rankings.filter((r) => /추첨/.test(r.label)).map((r) => r.ids[0]).sort();
  assert.deepEqual(lotRows, ['P4', 'P5', 'P7', 'P8']);
});

test('혼자 숫자: 다시 고르기에서 아무도 안 내도 마감에 끝나고, 순서는 시작할 때 섞어 둔 추첨이며 복원해도 같다 (지시서 시험 요청 6·7)', () => {
  const { st, open, fire, round } = game(8, { rounds: 1 }, 99);
  round([4, 4, 4, 4, 4, 4, 4, 4]);
  const t = open();
  assert.equal(st.phase, 'playoff');
  fire(t);                                                                 // 아무도 안 냄
  assert.ok(ids(8).every((id) => st.po.pts[id] === -1));
  fire(st.until);
  assert.equal(st.phase, 'over');
  const order = ln.getResult(st).rankings.map((r) => r.ids[0]);
  assert.deepEqual(order, st.lots, '모두 같으면 저장한 추첨 순서 그대로');
  // 저장했다가 다시 불러온 상태(서버에서 내려받은 것처럼)에서도 같은 순서
  const restored = clone(st);
  assert.deepEqual(ln.getResult(restored).rankings.map((r) => r.ids[0]), order);
  // 같은 씨앗이면 처음부터 같은 추첨 순서, 다른 씨앗이면 (거의 언제나) 다르다
  assert.deepEqual(game(8, {}, 99).st.lots, st.lots);
  assert.notDeepEqual(game(8, {}, 100).st.lots, st.lots);
});

test('혼자 숫자: 다시 고르기 묶음에서 한 명만 남으면 그 묶음은 고르지 않고 그대로 정해진다', () => {
  const { st, act, fire, round } = game(8, { rounds: 1 });
  round([1, 1, 2, 2, 3, 3, 8, 7]);                                        // P7 1점, P8 2점, 나머지 6명 0점 묶음
  assert.deepEqual(st.po.groups, [['P1', 'P2', 'P3', 'P4', 'P5', 'P6']]);
  // 다시 고르기 전에 다섯 명을 빼면 한 명만 남는다 → 다시 고르기를 열자마자 저절로 닫힌다
  for (let i = 2; i <= 6; i++) act(HOST, { t: 'quit', pid: 'P' + i }, st.until - 1000);
  fire(st.until);
  assert.equal(st.phase, 'pshow', '고를 사람이 없으면 다시 고르기를 열자마자 결과');
  assert.equal(st.po.pts.P1, 0);
});

test('혼자 숫자: 자리 비움인 사람이 안 냈으면 마감까지 기다리고, 빼면 기다리지 않는다', () => {
  const { st, act, open } = game(8);
  const t = open();
  act(HOST, { t: 'away', pid: 'P8', on: true }, t - 9000);
  for (let i = 1; i <= 7; i++) act('P' + i, { t: 'pick', r: 1, x: i }, t - 8000);
  assert.equal(st.phase, 'pick', '자리 비움은 표시만 한다');
  assert.equal(ln.publicView(st).players[7].away, true);
  act(HOST, { t: 'quit', pid: 'P8' }, t - 7000);
  assert.equal(st.phase, 'show', '빼면 남은 사람이 모두 냈으므로 바로 공개');
});

test('혼자 숫자: 모두 확정해도 minPickMs가 있으면 그때 공개한다 (지시서의 65초 안)', () => {
  const { st, act, open, fire } = game(8, { minPickMs: 65000 });
  const t = open();
  const opened = t - 85000;
  for (let i = 1; i <= 8; i++) act('P' + i, { t: 'pick', r: 1, x: i }, opened + 10000);
  assert.equal(st.phase, 'pick');
  assert.equal(st.until, opened + 65000);
  fire(opened + 65000);
  assert.equal(st.phase, 'show');
});

test('혼자 숫자: 10판(동점이면 다시 고르기)까지 끝나고 결과는 겹치지 않는 순위다. 일시정지는 시계를 민다', () => {
  for (const n of [8, 17, 20]) {
    const { st, act, fire } = game(n, {}, n);
    const rng = makeRng(n);
    let now = T0;
    while (st.phase !== 'over') {
      fire(now);
      if (st.phase === 'pick' || st.phase === 'playoff') {
        for (const id of ids(n)) {
          if (rng.next() < 0.08) continue;                                // 가끔 안 낸다
          const a = BOTS['lone-number'](ln.publicView(st), ln.playerView(st, id), id, rng);
          if (a) assert.equal(act(id, a, now).ok, true, JSON.stringify(a));
        }
      }
      now += 5000;
    }
    assert.equal(st.hist.length, 10);
    const res = ln.getResult(st);
    assert.equal(res.rankings.length, n);
    assert.deepEqual(res.rankings.map((r) => r.rank), Array.from({ length: n }, (_, i) => i + 1));
    assert.equal(new Set(res.rankings.map((r) => r.ids[0])).size, n);
    // 총점이 많은 순서가 지켜진다
    const sc = res.rankings.map((r) => st.score[r.ids[0]]);
    assert.deepEqual(sc, sc.slice().sort((a, b) => b - a));
  }
  const { st, open } = game(8);
  const t = open();
  ln.shiftTime(st, 30000);
  assert.equal(st.until, t + 30000);
});

test('혼자 숫자: 내는 동안 숫자는 어디에도 없고, 공개 뒤에는 숫자별 인원만, 총점은 끝난 뒤에만 보인다', () => {
  const { st, act, open } = game(8);
  const t = open();
  [7, 3, 5, 2, 8, 6, 1].forEach((x, i) => act('P' + (i + 1), { t: 'pick', r: 1, x }, t - 50000));
  const pub = ln.publicView(st);
  assert.equal(pub.players.filter((p) => p.done).length, 7, '누가 냈는지는 보인다');
  assert.equal(pub.last, null);
  assert.ok(!JSON.stringify(pub).includes('"picks"'));
  assert.equal(ln.playerView(st, 'P1').mine, 7, '본인에게는 접수된 숫자를 돌려준다');
  assert.ok(!/:3\b/.test(JSON.stringify(ln.playerView(st, 'P1'))), '남의 숫자는 개인 정보에 없다');
  act('P8', { t: 'pick', r: 1, x: 4 }, t - 40000);
  const shown = ln.publicView(st);
  assert.ok(!('xs' in shown.last), '공개한 판에도 누가 무엇을 냈는지는 없다');
  assert.equal(shown.scores, null);
  assert.equal(shown.final, null);
});

test('혼자 숫자: 화면 정보 크기 (17명·20명, 폰마다 내려받는 양)', () => {
  for (const n of [17, 20]) {
    const { st, act, fire } = game(n, {}, 7, true);
    let now = T0;
    const rng = makeRng(3);
    let maxPub = 0, maxPriv = 0, maxSt = 0;
    while (st.phase !== 'over') {
      fire(now);
      if (st.phase === 'pick' || st.phase === 'playoff') for (const id of st.pids) { const a = BOTS['lone-number'](ln.publicView(st), ln.playerView(st, id), id, rng); if (a) act(id, a, now); }
      if (st.phase !== 'over') maxPub = Math.max(maxPub, JSON.stringify(ln.publicView(st)).length);
      maxPriv = Math.max(maxPriv, ...st.pids.map((id) => JSON.stringify(ln.playerView(st, id)).length));
      maxSt = Math.max(maxSt, JSON.stringify(st).length);
      now += 4000;
    }
    const over = JSON.stringify(ln.publicView(st)).length;
    // 네모 세기 17명 공개 정보가 약 1.8KB다. 사람은 id 대신 자리 번호로 가리켜 크기를 줄였다.
    assert.ok(maxPub < 3000, `${n}명 공개 정보 ${maxPub}자`);
    assert.ok(over < 5000, `${n}명 끝난 뒤 공개 정보 ${over}자`);
    assert.ok(maxPriv < 800, `${n}명 개인 정보 ${maxPriv}자`);
    console.log(`      ${n}명(id 28자): 진행 중 공개 정보 최대 ${maxPub}자, 끝난 뒤 ${over}자, 개인 정보 최대 ${maxPriv}자, 상태 최대 ${maxSt}자`);
  }
});

test('혼자 숫자: 화면이 오류 없이 그려진다 (공용·폰, 판 앞·내는 중·공개·다시 고르기·끝)', () => {
  const { st, act, open, fire, round } = game(8, { rounds: 2 });
  const x = (me, n = '5') => ({ now: T0, me, local: { n }, busy: false });
  const draw = () => {
    const v = clone(ln.publicView(st));
    assert.ok(view.publicHtml(v, x(null)).length > 100);
    for (const id of ['P1', 'P8']) assert.ok(view.phoneHtml(v, clone(ln.playerView(st, id)), x(id)).length > 50);
    return v;
  };
  draw();
  open();
  const ph = view.phoneHtml(clone(ln.publicView(st)), clone(ln.playerView(st, 'P1')), x('P1'));
  assert.match(ph, /5 확정 · 혼자면 \+4/);
  assert.match(ph, /안 내면 0점/, '보통 판에서 안 내면 0점');
  assert.equal((ph.match(/ln-cell/g) || []).length, 8, '여덟 명이면 숫자판 1~8');
  act('P1', { t: 'pick', r: 1, x: 5 }, st.until - 1000);
  assert.match(view.phoneHtml(clone(ln.publicView(st)), clone(ln.playerView(st, 'P1')), x('P1')), /1판에 낸 숫자/);
  for (let i = 2; i <= 8; i++) act('P' + i, { t: 'pick', r: 1, x: 1 }, st.until - 900);
  const v = draw();
  assert.equal(v.phase, 'show');
  assert.match(view.announce(v).text, /1판, 혼자 낸 가장 작은 숫자는 5/);
  round([1, 1, 1, 1, 1, 1, 1, 1]);                                          // 2판: 모두 겹침 → P1 4점, 나머지 0점 일곱 명 묶음
  const v2 = draw();
  assert.match(view.publicHtml(v2, x(null)), /총점 공개/);
  assert.match(view.announce(v2).text, /한 번 더 고릅니다/);
  assert.equal(view.forceInfo(v2).label, '바로 다시 고르기');
  open();
  const v3 = draw();
  assert.equal(v3.phase, 'playoff');
  assert.match(view.phoneHtml(v3, clone(ln.playerView(st, 'P8')), x('P8', '')), /1~35 중 하나/);
  assert.equal((view.phoneHtml(v3, clone(ln.playerView(st, 'P8')), x('P8', '')).match(/ln-cell/g) || []).length, 0, '범위가 20을 넘으면 숫자 키');
  // GPT 검수 G-1213-224736 L1: 다시 고르기에서 안 내면 −1(겹친 사람보다 뒤)이므로 "0점"이라 쓰지 않는다
  assert.match(view.phoneHtml(v3, clone(ln.playerView(st, 'P8')), x('P8', '')), /안 내면 겹친 사람보다 뒤/);
  assert.doesNotMatch(view.phoneHtml(v3, clone(ln.playerView(st, 'P8')), x('P8', '')), /안 내면 0점/);
  assert.match(view.phoneHtml(v3, clone(ln.playerView(st, 'P1')), x('P1')), /다시 고르는 중/);
  fire(st.until);
  draw();
  fire(st.until);
  const end = draw();
  assert.match(view.publicHtml(end, x(null)), /전체 공개/);
  assert.equal(view.dropList(end).length, 0);
  assert.equal(view.reduceLocal({ n: '3' }, { k: 'sel', x: 7 }).n, '7', '확정 전에는 몇 번이고 바꿀 수 있다');
  assert.equal(view.reduceLocal({ n: '10' }, { k: 'd', d: '0' }).n, '100');
  assert.ok(view.rulesHtml().includes('움직이는 예시'));
});

test('혼자 숫자: 다시 고르기 화면 문구와 큰 묶음 배치 (GPT 검수 G-1213-224736 L1·L2)', () => {
  // L1: 다시 고르기에서 안 내면 −1(겹친 사람의 0보다 뒤)이다. 숫자판(범위 20 이하)에서도 "0점"이라 쓰지 않는다.
  {
    const { st, open, round } = game(3, { rounds: 1 });
    round([1, 1, 1]);                                                        // 셋 다 겹침 → 0점 셋이 한 묶음, 범위 1~15
    open();
    assert.equal(st.phase, 'playoff');
    const v = clone(ln.publicView(st));
    const ph = view.phoneHtml(v, clone(ln.playerView(st, 'P2')), { now: T0, me: 'P2', local: { n: '' }, busy: false });
    assert.ok((ph.match(/ln-cell/g) || []).length > 0, '범위가 20 이하면 숫자판');
    assert.match(ph, /안 내면 겹친 사람보다 뒤 · 총점은 그대로/);
    assert.doesNotMatch(ph, /안 내면 0점/);
    // 세 명 묶음은 한 열 그대로(카드 크기 표시 없음)
    const pub = view.publicHtml(v, { now: T0, me: null, local: {}, busy: false });
    assert.doesNotMatch(pub, /ln-group (mid|wide)/);
    assert.doesNotMatch(pub, /class="cols"/);
  }
  // L2: 스무 명이 모두 겹쳐 한 묶음이 되면, 공용 화면 카드는 다섯 명씩 네 열로 펼친다(한 줄씩 스무 줄이면 TV 아래로 넘친다).
  {
    const { st, open, round } = game(20, { rounds: 1 });
    round(Array(20).fill(3));
    open();
    assert.equal(st.phase, 'playoff');
    assert.equal(st.po.groups.length, 1);
    const pub = view.publicHtml(clone(ln.publicView(st)), { now: T0, me: null, local: {}, busy: false });
    assert.match(pub, /ln-group wide/);
    assert.match(pub, /class="cols" style="--cols:4"/);
  }
  // 여섯~열 명 묶음은 두 열(mid)
  {
    const { st, open, round } = game(8, { rounds: 1 });
    round(Array(8).fill(2));
    open();
    const pub = view.publicHtml(clone(ln.publicView(st)), { now: T0, me: null, local: {}, busy: false });
    assert.match(pub, /ln-group mid/);
    assert.match(pub, /--cols:2/);
  }
});

test('혼자 숫자: 폰의 다시 고르기 결과는 한 열과 내 결과 한 줄, 작은 묶음이 넷 이상이면 공용 카드를 작게 (GPT 재검수 G-1213-234454 L2a·L2b)', () => {
  const x = (me) => ({ now: T0, me, local: { n: '' }, busy: false });
  // L2a: 스무 명 한 묶음 → 다시 고르기 결과. 폰은 네 열이 아니라 한 열, 맨 위에 내 결과
  {
    const { st, act, open, fire, round } = game(20, { rounds: 1 });
    round(Array(20).fill(3));
    const t = open();
    assert.equal(st.phase, 'playoff');
    act('P1', { t: 'pick', r: st.round, po: 1, x: 7 }, t - 1000);          // P1만 혼자 7, P2~P19는 1로 겹침, P20은 안 냄
    for (let i = 2; i <= 19; i++) act('P' + i, { t: 'pick', r: st.round, po: 1, x: 1 }, t - 900);
    fire(t);
    assert.equal(st.phase, 'pshow');
    const v = clone(ln.publicView(st));
    const p1 = view.phoneHtml(v, clone(ln.playerView(st, 'P1')), x('P1'));
    assert.doesNotMatch(p1, /class="cols"/, '폰은 한 열');
    assert.match(p1, /ln-mine[^>]*>내 숫자 <b>7<\/b> · 혼자</);
    assert.match(view.phoneHtml(v, clone(ln.playerView(st, 'P5')), x('P5')), /ln-mine[^>]*>내 숫자 <b>1<\/b> · 겹침/);
    assert.match(view.phoneHtml(v, clone(ln.playerView(st, 'P20')), x('P20')), /ln-mine[^>]*>안 냈습니다 · 겹친 사람 다음/);
    assert.match(view.publicHtml(v, x(null)), /--cols:4/, '공용 화면은 그대로 네 열');
  }
  // L2b: 두 명씩 열 묶음(1판에 P1~P10이 1~10을 혼자, 2판에 P11~P20이 1~10을 혼자 → Pk와 P(k+10)이 같은 점수·혼자 1번)
  {
    const { st, open, round } = game(20, { rounds: 2 });
    round([...Array.from({ length: 10 }, (_, i) => i + 1), ...Array(10).fill(20)]);
    round([...Array(10).fill(20), ...Array.from({ length: 10 }, (_, i) => i + 1)]);
    open();
    assert.equal(st.phase, 'playoff');
    assert.equal(st.po.groups.length, 10);
    const pub = view.publicHtml(clone(ln.publicView(st)), x(null));
    assert.match(pub, /class="ln-groups many"/);
    // 묶음이 셋 이하면 전과 같은 큰 카드
    const g3 = game(8, { rounds: 1 });
    g3.round([1, 1, 2, 2, 3, 3, 8, 8]);
    g3.open();
    assert.ok(g3.st.po.groups.length <= 3);
    assert.doesNotMatch(view.publicHtml(clone(ln.publicView(g3.st)), x(null)), /ln-groups many/);
  }
});

test('혼자 숫자: 20명 숫자 기록은 끝난 판만 세며 지금 고른 수를 누설하지 않는다', () => {
  const { st, act, open, round } = game(20);
  const xs = Array.from({ length: 20 }, (_, i) => i === 1 ? 1 : i + 1);
  round(xs);
  const t = open();
  const before = ln.publicView(st);
  assert.equal(before.N, 20);
  assert.equal(before.rounds, 10);
  assert.equal(before.pastCounts.length, 1);
  assert.deepEqual(before.pastCounts[0].slice(0, 3), [2, 0, 1]);
  assert.ok(act('P20', { t: 'pick', r: 2, x: 20 }, t - 1000).ok);
  assert.deepEqual(ln.publicView(st).pastCounts, before.pastCounts);
  assert.equal(ln.publicView(st).scores, null);
  const html = view.phoneHtml(before, ln.playerView(st, 'P20'), { now: t - 900, me: 'P20', local: {} });
  assert.match(html, /지난 1판 숫자 기록/);
  assert.match(html, /<th>20<\/th><td>1명<\/td><td>1번/);
});
