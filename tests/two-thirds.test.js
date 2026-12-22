// 평균의 3분의 2 규칙 시험. 채점(공통 단위 정수), 동점 가르기, 일찍 공개, 자리 비움과 빼기, 마감, 비밀 화면, 화면 정보 크기를 본다.
// ChatGPT 지시서(docs/ai/gpt/G-1213-204014-평균의-3분의-2-지시서.md) 2절·5절의 인수 시험 목록을 따른다.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as tt from '../games/two-thirds.logic.js';
import * as view from '../games/two-thirds.view.js';
import { CONFIG } from '../config.js';
import { roundReminder } from '../ui/dom.js';
import { BOTS } from '../core/bots.js';
import { makeRng } from '../core/rng.js';

const T0 = 1_800_000_000_000;
const HOST = '@host';
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'P' + (i + 1), name: '사람' + (i + 1) }));
const ids = (n) => people(n).map((p) => p.id);
const clone = (x) => JSON.parse(JSON.stringify(x));

/** 상태 하나와 그것을 움직이는 도구. 시각은 직접 넘긴다. */
function game(n, config = {}, seed = 7, longIds = false) {
  // longIds: 실제 참가자 id(로그인 id, 28자)와 같은 길이로 바꿔 화면 정보 크기를 잰다
  const players = longIds ? people(n).map((p) => ({ ...p, id: p.id.padEnd(28, 'x') })) : people(n);
  const st = tt.createState({ players, config, seed, now: T0 });
  const act = (pid, a, now) => tt.applyAction(st, pid, a, { now });
  const fire = (now) => {                                                  // 엔진처럼: 가장 이른 타이머가 now 이전이면 그 시각으로 부른다
    for (let guard = 0; guard < 100; guard++) {
      const t = (tt.timers(st) || []).sort((a, b) => a.at - b.at)[0];
      if (!t || t.at > now) return;
      tt.onTimer(st, t.id, { now: t.at });
    }
  };
  const open = () => { fire(st.until); assert.equal(st.phase, 'pick'); return st.until; };
  return { st, act, fire, open };
}

test('평균의 3분의 2: 차이를 공통 단위 정수로 바꾼 값이 분수로 계산한 차이와 같다 (n = 1~20)', () => {
  for (let n = 1; n <= 20; n++) {
    assert.equal(tt.L % n, 0, `L은 ${n}으로 나누어떨어져야 한다`);
    for (const sum of [0, 1, 33, 99, 100 * n, Math.floor(37.5 * n)]) {
      if (sum > 100 * n) continue;
      for (const x of [0, 1, 33, 67, 100]) {
        const scaled = tt.scaledDist(x, n, sum);
        assert.ok(Number.isSafeInteger(scaled), '정수여야 한다');
        // 정확한 분수: |3nx − 2S| / (3n). 공통 단위로는 그 × 3L.
        const num = Math.abs(3 * n * x - 2 * sum), den = 3 * n;
        assert.equal(scaled * den, num * tt.UNIT, `n=${n}, 합=${sum}, x=${x}`);
      }
    }
  }
  // 8판 모두 101(가장 큰 값)이어도 안전한 정수 안이다
  assert.ok(Number.isSafeInteger(tt.MISS * tt.UNIT * 12));
});

test('평균의 3분의 2: 제출 인원이 판마다 달라도 실제 차이 합대로 순위가 난다 (지시서 2절의 반례)', () => {
  // 1판: 8명이 [20, 23, 32, 33, 33, 33, 33, 33] → 합 240, 목표 20. A(20)는 0, B(23)는 3.
  // 2판: 4명만 [25, 20, 35, 40] → 합 120, 목표 20. A(25)는 5, B(20)는 0. 실제 합 A 5, B 3 → B가 앞.
  // 분자 |3nx − 2S|를 그대로 더하면 A 60, B 72로 뒤집힌다. 공통 단위로 더하면 뒤집히지 않아야 한다.
  const { st, act, open } = game(8, { rounds: 2, minPickMs: 0 });
  let t = open();
  [20, 23, 32, 33, 33, 33, 33, 33].forEach((x, i) => assert.equal(act('P' + (i + 1), { t: 'pick', r: 1, x }, t - 50000).ok, true));
  assert.equal(st.phase, 'show', '모두 내면 바로 공개');
  assert.equal(st.hist[0].sum, 240);
  assert.equal(st.dist.P1, 0);
  assert.equal(st.dist.P2, 3 * tt.UNIT);
  t = st.until;
  tt.onTimer(st, 's1', { now: t });
  [[1, 25], [2, 20], [3, 35], [4, 40]].forEach(([i, x]) => act('P' + i, { t: 'pick', r: 2, x }, t + 1000));
  tt.onTimer(st, 'p2', { now: st.until });                                 // 나머지 4명은 안 냄 → 101
  assert.equal(st.phase, 'over');
  assert.equal(st.dist.P1, 5 * tt.UNIT);
  assert.equal(st.dist.P2, 3 * tt.UNIT);
  const order = tt.standings(st).map((r) => r.id);
  assert.ok(order.indexOf('P2') < order.indexOf('P1'), 'B(P2)가 A(P1)보다 앞이어야 한다');
  assert.equal(st.dist.P5, tt.scaledDist(33, 8, 240) + tt.MISS * tt.UNIT, '안 낸 판은 101');
});

test('평균의 3분의 2: 한 명만 내면 목표는 그 숫자의 3분의 1, 아무도 안 내면 모두 101이고 판은 지나간다', () => {
  const { st, act, open } = game(8, { rounds: 3 });
  let t = open();
  assert.equal(act('P1', { t: 'pick', r: 1, x: 60 }, t - 1000).ok, true);
  tt.onTimer(st, 'p1', { now: t });
  assert.equal(tt.distOf(st, st.hist[0], 'P1'), 20 * tt.UNIT, '혼자 60을 내면 목표 40, 차이는 60의 3분의 1인 20');
  assert.equal(tt.distOf(st, st.hist[0], 'P2'), tt.MISS * tt.UNIT);
  tt.onTimer(st, 's1', { now: st.until });
  tt.onTimer(st, 'p2', { now: st.until });                                 // 아무도 안 냄
  assert.equal(st.hist[1].n, 0);
  assert.ok(ids(8).every((id) => tt.distOf(st, st.hist[1], id) === tt.MISS * tt.UNIT));
  assert.equal(st.phase, 'show', '다시 하지 않고 다음 판으로');
  assert.equal(view.announce(tt.publicView(st)).text, '아무도 숫자를 내지 않았습니다.');
});

test('평균의 3분의 2: 아무도 한 번도 내지 않으면 순위를 내지 않고 모두 순위 없음으로 돌려준다', () => {
  const { st, fire } = game(8, { rounds: 2 });
  fire(T0 + 10 * 3600e3);
  assert.equal(st.phase, 'over');
  const res = tt.getResult(st);
  assert.deepEqual(res.rankings, []);
  assert.equal(res.unranked.length, 8);
  assert.match(res.note, /순위를 정하지 않았습니다/);
});

test('평균의 3분의 2: 아무도 안 낸 경기는 끝난 뒤 표에도 순위가 없다 (GPT 검수 G-1213-215619 D)', () => {
  // 결과 목록(getResult)에는 순위가 없는데 표(final.table)에는 추첨 순으로 1, 2, 3…이 나오던 것. 첫 판 전에 둘 이하로 끝난 경우도 같다.
  const { st, fire } = game(8, { rounds: 2 });
  fire(T0 + 10 * 3600e3);
  const v = tt.publicView(st);
  assert.ok(v.final.table.every((r) => r.rank === null && !r.lot));
  const html = view.publicHtml(v, { me: null, now: T0 });
  assert.ok(!/<th>1\. /.test(html), '표에 "1." 같은 순위가 없어야 한다');
  const few = game(3, { rounds: 3 });
  few.open();
  few.act(HOST, { t: 'quit', pid: 'P1' }, few.st.until - 50000);
  assert.equal(few.st.phase, 'over');
  assert.ok(tt.publicView(few.st).final.table.every((r) => r.rank === null));
});

test('평균의 3분의 2: 가장 가까운 숫자 표시는 판을 닫을 때의 모두로 정해, 그 사람이 뒤에 빠져도 다른 칸이 칠해지지 않는다 (GPT 검수 G-1213-215619 E)', () => {
  // 지시서 재현: 1판 20·30·30·30·30·30·30·40(평균 30, 목표 20). 공개 뒤 20을 낸 사람을 빼면, 예전에는 30 여섯 칸이 "가장 가까움"으로 칠해졌다.
  const { st, act, open, fire } = game(8, { rounds: 2 });
  let t = open();
  [20, 30, 30, 30, 30, 30, 30, 40].forEach((x, i) => act('P' + (i + 1), { t: 'pick', r: 1, x }, t - 50000));
  assert.equal(st.phase, 'show');
  act(HOST, { t: 'quit', pid: 'P1' }, st.until - 1000);
  fire(T0 + 10 * 3600e3);
  assert.equal(st.phase, 'over');
  const v = tt.publicView(st);
  assert.deepEqual(v.final.rounds[0].near, [20], '1판에서 가장 가까운 숫자는 빠진 사람이 낸 20 그대로');
  const html = view.publicHtml(v, { me: null, now: T0 });
  assert.equal((html.match(/class="win"/g) || []).length, 0, '20을 낸 사람이 빠졌으니 칠할 칸이 없다');
  // 같은 거리 둘(목표 20.5 근처)은 둘 다
  const two = game(8, { rounds: 1 });
  t = two.open();
  // 합 = 20+21+29·6? → 평균·목표를 직접 맞추기보다 nearOf가 같은 정수 거리를 모두 고르는지만 본다: 목표 20(합 240, 8명)에 19와 21
  [19, 21, 33, 33, 33, 33, 34, 34].forEach((x, i) => two.act('P' + (i + 1), { t: 'pick', r: 1, x }, t - 50000));
  two.fire(T0 + 10 * 3600e3);
  assert.deepEqual(tt.publicView(two.st).final.rounds[0].near, [19, 21]);
});

test('평균의 3분의 2: 가까운 숫자에 여럿이 몰리면 개수를 막대 위가 아니라 수직선 아래 한 줄로 적는다 (GPT 검수 G-1213-215619 F, 재검수 G-1213-224736-2)', () => {
  const html = view.lineHtml({ round: 1, n: 20, sum: 10, miss: 0, dots: [...Array(10).fill(0), ...Array(10).fill(1)] });
  assert.equal((html.match(/class="tt-many"/g) || []).length, 0, '붙어 있는 두 숫자는 막대 위 표시 없음');
  assert.match(html, /<p class="tt-crowd">0에 10명 · 1에 10명<\/p>/);
  // 셋이 붙으면(0·1·2에 6·6·8명) 셋 다 아래 줄로
  const three = view.lineHtml({ round: 1, n: 20, sum: 22, miss: 0, dots: [...Array(6).fill(0), ...Array(6).fill(1), ...Array(8).fill(2)] });
  assert.equal((three.match(/class="tt-many"/g) || []).length, 0);
  assert.match(three, /0에 6명 · 1에 6명 · 2에 8명/);
  // 멀리 떨어진 숫자는 그대로 막대 위에, 아래 줄 없음
  const far = view.lineHtml({ round: 1, n: 12, sum: 300, miss: 0, dots: [...Array(6).fill(0), ...Array(6).fill(50)] });
  assert.equal((far.match(/class="tt-many"/g) || []).length, 2);
  assert.ok(!far.includes('tt-crowd'));
});

test('평균의 3분의 2: 동점은 가장 크게 빗나간 판 → 낸 판 수 → 시작할 때 숨긴 추첨 순서로 가른다', () => {
  const { st } = game(8, { rounds: 2 });
  const U = tt.UNIT;
  Object.assign(st, { phase: 'over', end: 'done', hist: [{ round: 1, n: 1, sum: 1, miss: 7, xs: [1, null, null, null, null, null, null, null] }] });
  // P1·P2: 합 10, 가장 큰 차이 P1 6 / P2 8 → P1 앞. P3·P4: 합·가장 큰 차이 같고 낸 판 수 P4가 많음 → P4 앞.
  // P5·P6: 모두 같음 → 추첨 순서(lots)로.
  st.dist = { P1: 10 * U, P2: 10 * U, P3: 20 * U, P4: 20 * U, P5: 30 * U, P6: 30 * U, P7: 40 * U, P8: 50 * U };
  st.worst = { P1: 6 * U, P2: 8 * U, P3: 12 * U, P4: 12 * U, P5: 15 * U, P6: 15 * U, P7: 40 * U, P8: 50 * U };
  st.subs = { P1: 2, P2: 2, P3: 1, P4: 2, P5: 2, P6: 2, P7: 2, P8: 2 };
  const rows = tt.standings(st);
  const pos = (id) => rows.findIndex((r) => r.id === id);
  assert.ok(pos('P1') < pos('P2'));
  assert.ok(pos('P4') < pos('P3'));
  const first = st.lots.indexOf('P5') < st.lots.indexOf('P6') ? 'P5' : 'P6';
  assert.equal(rows[4].id, first, '모두 같으면 추첨 순서가 앞인 사람이 앞');
  assert.deepEqual(rows.map((r) => r.rank), [1, 2, 3, 4, 5, 6, 7, 8], '순위는 겹치지 않는다');
  assert.deepEqual(rows.filter((r) => r.lot).map((r) => r.id).sort(), ['P5', 'P6'], '추첨으로만 갈린 사람만 표시');
  const res = tt.getResult(st);
  assert.match(res.note, /추첨/);
  assert.ok(res.rankings.find((r) => r.ids[0] === 'P5').label.includes('추첨'));
  // 추첨 순서는 씨앗으로 정해지고 상태에 들어 있어 복구해도 같다
  assert.deepEqual(tt.createState({ players: people(8), seed: 7, now: T0 }).lots, st.lots);
});

test('평균의 3분의 2: 자리 비움인 사람이 안 냈으면 마감까지 기다리고, 빼면 기다리지 않는다', () => {
  const { st, act, open } = game(8);
  const t = open();
  assert.equal(act(HOST, { t: 'away', pid: 'P8', on: true }, t - 90000).ok, true);
  for (let i = 1; i <= 7; i++) act('P' + i, { t: 'pick', r: 1, x: 10 * i }, t - 80000);
  assert.equal(st.phase, 'pick', '자리 비움인 사람을 마감까지 기다린다(지시서 5절)');
  assert.equal(tt.publicView(st).players.find((p) => p.id === 'P8').away, true);
  // 돌아와서 내면 자리 비움이 풀리고 모두 냈으므로 바로 공개
  const back = game(8); const t2 = back.open();
  back.act(HOST, { t: 'away', pid: 'P8', on: true }, t2 - 90000);
  for (let i = 1; i <= 7; i++) back.act('P' + i, { t: 'pick', r: 1, x: 10 * i }, t2 - 80000);
  assert.equal(back.act('P8', { t: 'pick', r: 1, x: 5 }, t2 - 70000).ok, true);
  assert.equal(back.st.phase, 'show');
  assert.equal(back.st.away.P8, undefined);
  // 빼면: 이번 판에 낸 숫자가 있어도 빼고, 남은 사람이 모두 냈으므로 바로 공개. 빠진 사람은 순위에서 빠진다
  assert.equal(act('P1', { t: 'quit' }, t - 70000).ok, false, '폰에서는 스스로 빠질 수 없다');
  assert.equal(act(HOST, { t: 'quit', pid: 'P8' }, t - 70000).ok, true);
  assert.equal(st.phase, 'show');
  assert.equal(st.hist[0].n, 7);
  assert.equal(tt.distOf(st, st.hist[0], 'P8'), null, '빠진 사람은 이 판에서 채점하지 않는다');
  assert.equal(st.hist[0].xs[7], tt.OUT);
  assert.equal(act('P8', { t: 'pick', r: 2, x: 1 }, st.until + 10).ok, false);
});

test('평균의 3분의 2: 내는 중에 빠지면 그 사람의 이번 판 숫자는 평균에서 빠지고, 지난 판 기록은 남는다', () => {
  const { st, act, open } = game(8);
  let t = open();
  for (let i = 1; i <= 8; i++) act('P' + i, { t: 'pick', r: 1, x: 30 }, t - 50000);
  tt.onTimer(st, 's1', { now: st.until });
  t = st.until;
  act('P1', { t: 'pick', r: 2, x: 100 }, t - 90000);
  act(HOST, { t: 'quit', pid: 'P1' }, t - 80000);
  for (let i = 2; i <= 8; i++) act('P' + i, { t: 'pick', r: 2, x: 9 }, t - 70000);
  assert.equal(st.hist[1].n, 7);
  assert.equal(st.hist[1].sum, 63, 'P1의 100은 빠진다');
  assert.equal(tt.pickOf(st, st.hist[0], 'P1'), 30, '지난 판 기록은 그대로');
  assert.equal(tt.pickOf(st, st.hist[1], 'P1'), undefined, '빠진 판은 기록이 없다');
  const res = tt.getResult(st);
  assert.equal(res.unranked.length, 1);
  assert.equal(res.unranked[0].ids[0], 'P1');
});

test('평균의 3분의 2: 남은 사람이 둘 이하면 닫히지 않은 판은 버리고 닫힌 판까지로 끝낸다', () => {
  const { st, act, open } = game(8);
  let t = open();
  for (let i = 1; i <= 8; i++) act('P' + i, { t: 'pick', r: 1, x: i * 5 }, t - 50000);
  tt.onTimer(st, 's1', { now: st.until });
  t = st.until;
  act('P1', { t: 'pick', r: 2, x: 0 }, t - 90000);
  for (let i = 3; i <= 8; i++) act(HOST, { t: 'quit', pid: 'P' + i }, t - 80000);
  assert.equal(st.phase, 'over');
  assert.equal(st.end, 'few');
  assert.equal(st.hist.length, 1, '2판은 버린다');
  const res = tt.getResult(st);
  assert.equal(res.rankings.length, 2);
  assert.equal(res.unranked.length, 6);
  assert.match(res.note, /둘 이하/);
});

test('평균의 3분의 2: 마감 시각과 같거나 늦은 입력, 다른 판의 입력, 두 번째 입력, 범위 밖 숫자는 받지 않는다', () => {
  const { st, act, open } = game(8);
  const t = open();
  assert.equal(act('P1', { t: 'pick', r: 1, x: 50 }, t).ok, false, '마감과 같은 시각은 마감이 먼저');
  assert.equal(act('P1', { t: 'pick', r: 2, x: 50 }, t - 1000).ok, false);
  for (const x of [-1, 101, 2.5, '7', null]) assert.equal(act('P1', { t: 'pick', r: 1, x }, t - 1000).ok, false, `x=${x}`);
  assert.equal(act('P1', { t: 'pick', r: 1, x: 0 }, t - 1000).ok, true, '0도 낼 수 있다');
  assert.equal(act('P1', { t: 'pick', r: 1, x: 9 }, t - 900).ok, false, '확정하면 바꿀 수 없다');
  assert.equal(act('ZZ', { t: 'pick', r: 1, x: 9 }, t - 900).ok, false);
  assert.equal(act('P2', { t: 'force' }, t - 900).ok, false, '대신 진행은 공용 화면만');
  assert.equal(act('P2', { t: 'away', pid: 'P3', on: true }, t - 900).ok, false);
  assert.equal(act(HOST, { t: 'force' }, t - 800).ok, true, '공용 화면: 지금 공개');
  assert.equal(st.phase, 'show');
  assert.equal(st.hist[0].n, 1);
});

test('평균의 3분의 2: 모두 확정해도 minPickMs가 있으면 그때 공개한다 (지시서의 80초 안)', () => {
  const { st, act, open } = game(8, { minPickMs: 80000 });
  const t = open();
  const opened = st.openAt;
  for (let i = 1; i <= 8; i++) act('P' + i, { t: 'pick', r: 1, x: 40 }, opened + 10000);
  assert.equal(st.phase, 'pick');
  assert.equal(st.until, opened + 80000);
  tt.onTimer(st, 'p1', { now: st.until });
  assert.equal(st.phase, 'show');
  assert.ok(t > opened + 80000);
});

test('평균의 3분의 2: 8판 뒤 끝나고, 결과에 모두가 한 번씩 겹치지 않는 순위로 있다. 일시정지는 시계를 민다', () => {
  for (const n of [8, 17, 20]) {
    const { st, act, fire } = game(n, {}, n);
    const rng = makeRng(n);
    let now = T0;
    while (st.phase !== 'over') {
      fire(now);
      if (st.phase === 'pick') {
        for (const id of ids(n)) {
          if (rng.next() < 0.1) continue;                                 // 열 명에 한 명은 안 낸다
          const a = BOTS['two-thirds'](tt.publicView(st), tt.playerView(st, id), id, rng);
          if (a) act(id, a, now);
        }
      }
      now += 5000;
    }
    assert.equal(st.hist.length, 8);
    const res = tt.getResult(st);
    assert.equal(res.rankings.length, n);
    assert.deepEqual(res.rankings.map((r) => r.rank), Array.from({ length: n }, (_, i) => i + 1));
    assert.equal(new Set(res.rankings.map((r) => r.ids[0])).size, n);
  }
  const { st, open } = game(8);
  const t = open();
  tt.shiftTime(st, 30000);
  assert.equal(st.until, t + 30000);
});

test('평균의 3분의 2: 내는 동안 숫자는 어디에도 없고, 공개 뒤에는 이름 없이 작은 순으로만, 끝난 뒤에만 전체가 보인다', () => {
  const { st, act, open } = game(8);
  const t = open();
  const xs = [77, 3, 50, 12, 90, 44, 61, 25];
  xs.slice(0, 7).forEach((x, i) => act('P' + (i + 1), { t: 'pick', r: 1, x }, t - 50000));
  const pub = tt.publicView(st);
  const text = JSON.stringify(pub);
  assert.equal(pub.players.filter((p) => p.done).length, 7, '누가 냈는지는 보인다');
  assert.ok(!/"(77|90|61)"|:77|:90|:61/.test(text), '공개 정보에 낸 숫자가 없어야 한다');
  assert.equal(tt.playerView(st, 'P1').mine, 77, '본인에게는 접수된 숫자를 돌려준다');
  assert.equal(tt.playerView(st, 'P2').mine, 3);
  assert.ok(!JSON.stringify(tt.playerView(st, 'P2')).includes('77'), '남의 숫자는 개인 정보에도 없다');
  assert.equal(pub.final, null);
  assert.ok(!('dist' in pub.players[0]), '누적 차이는 공개하지 않는다');
  act('P8', { t: 'pick', r: 1, x: 25 }, t - 40000);
  const shownPub = tt.publicView(st);
  assert.deepEqual(shownPub.last.dots, xs.slice().sort((a, b) => a - b), '이름 없이 작은 순으로');
  assert.ok(!('xs' in shownPub.last), '공개한 판에도 순서(누가 냈는지)는 없다');
  assert.ok(view.publicHtml(shownPub, { now: t, me: null }).includes('기준점'));
});

test('평균의 3분의 2: 화면 정보 크기 (17명·20명, 폰마다 내려받는 양)', () => {
  for (const n of [17, 20]) {
    const { st, act, fire } = game(n, {}, 7, true);
    let now = T0;
    const rng = makeRng(3);
    let maxPub = 0, maxPriv = 0, maxSt = 0;
    while (st.phase !== 'over') {
      fire(now);
      if (st.phase === 'pick') for (const id of st.pids) { const a = BOTS['two-thirds'](tt.publicView(st), tt.playerView(st, id), id, rng); if (a) act(id, a, now); }
      if (st.phase !== 'over') maxPub = Math.max(maxPub, JSON.stringify(tt.publicView(st)).length);
      maxPriv = Math.max(maxPriv, ...st.pids.map((id) => JSON.stringify(tt.playerView(st, id)).length));
      maxSt = Math.max(maxSt, JSON.stringify(st).length);
      now += 4000;
    }
    const over = JSON.stringify(tt.publicView(st)).length;
    // 네모 세기 17명 공개 정보가 약 1.8KB다. 내는 중 공개 정보는 그 안팎, 끝난 뒤 전체 공개 표는 한 번만 내려받는다.
    assert.ok(maxPub < 3000, `${n}명 공개 정보 ${maxPub}자`);
    assert.ok(over < 5000, `${n}명 끝난 뒤 공개 정보 ${over}자`);
    assert.ok(maxPriv < 800, `${n}명 개인 정보 ${maxPriv}자`);
    console.log(`      ${n}명(id 28자): 진행 중 공개 정보 최대 ${maxPub}자, 끝난 뒤 ${over}자, 개인 정보 최대 ${maxPriv}자, 상태 최대 ${maxSt}자`);
  }
});

test('평균의 3분의 2: 화면이 오류 없이 그려진다 (공용·폰, 판 앞·내는 중·공개·끝)', () => {
  const { st, act, fire } = game(8);
  const x = (me) => ({ now: T0, me, local: { n: '42' }, busy: false });
  const draw = () => {
    const v = clone(tt.publicView(st));
    assert.ok(view.publicHtml(v, x(null)).length > 100);
    for (const id of ['P1', 'P8']) assert.ok(view.phoneHtml(v, clone(tt.playerView(st, id)), x(id)).length > 50);
    return v;
  };
  draw();
  fire(st.until);
  assert.match(view.phoneHtml(clone(tt.publicView(st)), clone(tt.playerView(st, 'P1')), x('P1')), /이 숫자로 확정/);
  act('P1', { t: 'pick', r: 1, x: 42 }, st.until - 1000);
  assert.match(view.phoneHtml(clone(tt.publicView(st)), clone(tt.playerView(st, 'P1')), x('P1')), /1판에 낸 숫자/);
  for (let i = 2; i <= 8; i++) act('P' + i, { t: 'pick', r: 1, x: i * 3 }, st.until - 900);
  const v = draw();
  assert.equal(v.phase, 'show');
  assert.match(view.announce(v).text, /1판 평균은 18\.38입니다.*기준점은 12\.25입니다/);
  fire(T0 + 10 * 3600e3);
  const end = draw();
  assert.match(view.publicHtml(end, x(null)), /전체 공개/);
  assert.equal(view.dropList(end).length, 0);
  assert.equal(view.reduceLocal({ n: '10' }, { k: 'd', d: '0' }).n, '100');
  assert.equal(view.reduceLocal({ n: '100' }, { k: 'd', d: '1' }).n, '100', '세 자리까지');
  assert.equal(view.reduceLocal({ n: '0' }, { k: 'd', d: '7' }).n, '7');
  assert.ok(view.rulesHtml().includes('움직이는 예시'));
});

test('평균의 3분의 2: 설명의 여덟 명 예시를 실제로 채점하면 35·40·45의 벌점이 5·0·5이다', () => {
  const { st, act, open } = game(8);
  const t = open();
  [35, 40, 45, 60, 65, 70, 75, 90].forEach((x, i) => {
    assert.ok(act('P' + (i + 1), { t: 'pick', r: 1, x }, t - 90000).ok);
  });
  assert.equal(st.phase, 'show');
  assert.deepEqual(['P1', 'P2', 'P3'].map((id) => tt.playerView(st, id).total / tt.UNIT), [5, 0, 5]);
  assert.match(tt.meta.rules.join(' '), /평균의 3분의 2가 이번 판의 기준점/);
  assert.match(view.rulesHtml(), /기준점 40<\/strong>/);
  assert.match(view.publicHtml(tt.publicView(st), { now: t - 90000 }), /평균 60\.00/);
});

test('평균의 3분의 2: 5분 상의 뒤 매 판 150초 안에 언제든 확정하고 전원이 내면 바로 공개한다', () => {
  const cfg = CONFIG.games['two-thirds'];
  assert.deepEqual([cfg.talkMs, cfg.talkAllReady, cfg.rounds, cfg.pickMs, cfg.minPickMs], [300000, true, 8, 150000, 0]);
  const { st, act, fire, open } = game(8, cfg);
  const deadline = open();
  for (let r = 1; r <= 8; r++) {
    assert.equal(st.round, r);
    assert.equal(st.until - st.openAt, 150000);
    const end = st.until;
    for (let i = 1; i <= 8; i++) {
      const at = i === 1 ? st.openAt : i === 8 ? end - 1 : end - 30000;
      assert.ok(act('P' + i, { t: 'pick', r, x: i }, at).ok);
    }
    assert.equal(st.phase, r === 8 ? 'over' : 'show');
    if (r < 8) {
      assert.equal(st.until, end - 1 + 20000);
      fire(st.until);
    }
  }
  assert.equal(deadline, T0 + 3000 + 150000);
  assert.equal(tt.publicView(st).final.rounds.length, 8);
});

test('평균의 3분의 2: 30초부터 공용과 미제출 폰만 표시하고 0을 확정해도 경고를 끝낸다', () => {
  const { st, open, act, fire } = game(8);
  const end = open();
  const phone = (ms, me = 'P1') => view.phoneHtml(tt.publicView(st), tt.playerView(st, me), { me, local: {}, now: end - ms });
  const host = (ms, me = null) => view.publicHtml(tt.publicView(st), { me, now: end - ms });
  for (const html of [phone, host]) {
    assert.match(html(30001), /data-lead="30000" hidden/);
    assert.match(html(30000), /data-lead="30000">/);
    assert.match(html(1), /data-lead="30000">/);
    assert.match(html(0), /data-lead="30000" hidden/);
  }
  assert.doesNotMatch(host(29999, 'spectator'), /data-remind/);
  assert.match(phone(29999), /data-urgent-ms="5000"/);
  assert.ok(act('P1', { t: 'pick', r: 1, x: 0 }, end - 20000).ok);
  assert.doesNotMatch(phone(19000), /data-remind|data-urgent/);
  assert.match(phone(19000, 'P2'), /data-remind/);
  assert.ok(act(HOST, { t: 'quit', pid: 'P2' }, end - 18000).ok);
  assert.doesNotMatch(phone(17000, 'P2'), /data-remind|data-urgent/);
  fire(end);
  assert.doesNotMatch(host(0) + phone(0), /data-remind|data-urgent/);
  assert.equal(st.hist[0].miss, 6);
  assert.equal(st.dist.P3, 101 * tt.UNIT);
});

test('평균의 3분의 2: 30초 전에 모두 내면 즉시 공개하고 다음 판은 새 마감으로 시작한다', () => {
  const { st, act, open, fire } = game(8);
  const d = open();
  for (const id of st.pids) assert.ok(act(id, { t: 'pick', r: 1, x: 44 }, d - 31000).ok);
  assert.equal(st.phase, 'show');
  assert.doesNotMatch(view.publicHtml(tt.publicView(st), { now: d - 30000 }), /data-remind/);
  fire(st.until);
  assert.equal(st.until, d - 31000 + 20000 + 150000);
  const html = view.phoneHtml(tt.publicView(st), tt.playerView(st, 'P1'), { me: 'P1', local: {}, now: d });
  assert.ok(html.includes(`data-remind="${st.until}" data-lead="30000" hidden`));
});

test('평균의 3분의 2: 일시정지와 재개로 마감이 밀려도 판마다 한 번만 알린다', () => {
  const calls = [];
  const notify = roundReminder('check', sec => calls.push(sec));
  const pub = { phase: 'play', game: { gid: '123456', view: { round: 1 } } };
  notify('ROOM', { ...pub, paused: true }, 30000);
  notify('ROOM', { ...pub, pausing: true }, 30000);
  notify('ROOM', pub, 0);
  assert.deepEqual(calls, []);
  notify('ROOM', pub, 29970);
  notify('ROOM', pub, 29200);
  notify('ROOM', { ...pub, paused: true }, 18000);
  notify('ROOM', pub, 18000);
  pub.game.view.round++;
  notify('ROOM', pub, 30000);
  assert.deepEqual(calls, [30, 30]);
});

test('평균의 3분의 2: 공용과 폰의 큰 시계는 확정 전후 같은 마감 한 개만 쓰고 공개하면 사라진다', () => {
  const { st, act, open, fire } = game(8);
  const phone = (now) => view.phoneHtml(tt.publicView(st), tt.playerView(st, 'P1'), { now, local: {}, me: 'P1' });
  const host = (now) => view.publicHtml(tt.publicView(st), { now });
  const clocks = (now, label) => {
    for (const html of [host(now), phone(now)]) {
      assert.equal(html.split('data-until=').length - 1, 1);
      assert.ok(html.includes(`data-until="${st.until}">${label}</span>`));
      assert.match(html, /class="tt-clock"[^>]*>.*남은 시간/);
    }
  };
  assert.doesNotMatch(host(T0) + phone(T0), /tt-clock/);
  const t = open();
  const start = t - 150000;
  clocks(start, '2:30');
  assert.match(phone(start), /class="keypad"[\s\S]*class="tt-clock"/);
  assert.match(phone(start), /data-urgent=/);
  assert.ok(act('P1', { t: 'pick', r: 1, x: 0 }, start + 1000).ok);
  clocks(start + 1500, '2:29');
  assert.match(phone(start + 1500), /tt-done[\s\S]*class="tt-clock"/);
  assert.doesNotMatch(phone(start + 1500), /data-urgent=|keypad/);
  tt.shiftTime(st, 5000);
  clocks(t - 4000, '9초');
  assert.match(phone(t - 4000), /class="timer +hot"/);
  clocks(t + 5000, '0초');
  fire(st.until);
  assert.equal(st.phase, 'show');
  assert.doesNotMatch(host(t + 5000) + phone(t + 5000), /tt-clock/);
  fire(st.until);
  assert.equal(st.round, 2);
  assert.match(phone(st.until - 150000), /tt-clock[\s\S]*tt-mine/);
});

test('평균의 3분의 2: 공개 20초 동안만 다음 판 시계를 보이고, 마지막 판도 평균과 기준점을 한 번 안내할 수 있다', () => {
  const { st, open, act, fire } = game(8, { rounds: 2 });
  const draw = (v, now) => [view.publicHtml(v, { now }), view.phoneHtml(v, tt.playerView(st, 'P1'), { now, me: 'P1', local: {} })];
  open();
  for (let r = 1; r <= 2; r++) {
    const now = st.until - 80000;
    for (const id of st.pids) assert.ok(act(id, { t: 'pick', r, x: 60 }, now).ok);
    const v = tt.publicView(st);
    const a = r === 1 ? view.announce(v) : view.announceResult(v);
    assert.equal(a.key, 'r' + r);
    assert.match(a.text, /평균은 60입니다.*기준점은 40입니다/);
    if (r === 1) assert.match(a.text, /평균의 3분의 2/);
    else assert.equal(a.text, '마지막 판 평균은 60입니다. 기준점은 40입니다.');
    assert.doesNotMatch(a.text, /사람|P1|순위/);
    if (r === 1) {
      assert.equal(view.announceResult(v), null);
      for (const html of draw(v, now)) {
        assert.ok(html.includes(`data-until="${now + 20000}">20초</span>`));
        assert.match(html, /다음 판까지/);
        assert.doesNotMatch(html, /data-urgent=/);
      }
      for (const html of draw(v, now + 16000)) assert.match(html, /data-until="\d+">4초/);
      fire(st.until);
    } else {
      assert.equal(view.announce(v), null);
      assert.doesNotMatch(view.publicHtml(v, { now }), /다음 판까지|data-until/);
      assert.equal(view.announceResult({ ...v, end: 'few' }), null);
    }
  }
});

test('평균의 3분의 2: 예시를 직접 넘길 수 있고 기준점 계산과 벌점 두 쪽의 읽을 시간을 준다', () => {
  const html = view.rulesHtml();
  assert.deepEqual([...html.matchAll(/--page-sec:(\d+)s/g)].map((m) => Number(m[1])), [4, 4, 7, 4, 4, 5, 6, 5, 5, 4, 6, 7]);
  for (const label of ['이전', '멈춤', '다음', '합계 12점', '7 + 101', '108점']) assert.ok(html.includes(label));
});

test('평균의 3분의 2: 미제출 벌점 장면은 미제출만, 뒤의 합계 장면은 두 결과를 함께 보여준다', () => {
  const scene = view.rulesHtml().split('class="demo-scene"').slice(1);
  assert.match(scene[2], /미제출.*7 \+ 101.*108점/s);
  assert.doesNotMatch(scene[2], /45로 확정|합계 12점|7 \+ 5/);
  assert.match(scene[8], /45로 확정.*합계 12점.*미제출.*7 \+ 101.*108점/s);
});
