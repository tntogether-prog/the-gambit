// 협력과 배신 규칙 시험. 대진(원형 돌림, 빈자리 쉼), 채점(점수표·안 냄·쉼), 빠짐(짝 취소·다시 짝짓기), 동점, 비밀 화면, 크기를 본다.
// ChatGPT 지시서(docs/ai/gpt/G-1213-204442-협력-배신-지시서.md) 4절 끝의 시험 목록을 모두 넣었다:
//   두 선택의 네 조합, 홀수 휴식, 탈주 재편, 무응답, 판 복구, 전원 배신. 대진은 지시서 1절의 17명 예시와 그대로 비교한다.

import test from 'node:test';
import assert from 'node:assert/strict';
import * as tp from '../games/trust-pairs.logic.js';
import * as view from '../games/trust-pairs.view.js';
import { BOTS } from '../core/bots.js';
import { makeRng } from '../core/rng.js';

const T0 = 1_800_000_000_000;
const HOST = '@host';
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'P' + (i + 1), name: '사람' + (i + 1) }));
const clone = (x) => JSON.parse(JSON.stringify(x));

function game(n, config = {}, seed = 7, longIds = false) {
  const players = longIds ? people(n).map((p) => ({ ...p, id: p.id.padEnd(28, 'x') })) : people(n);
  const st = tp.createState({ players, config, seed, now: T0 });
  const act = (pid, a, now) => tp.applyAction(st, pid, a, { now });
  const fire = (now) => {
    for (let guard = 0; guard < 100; guard++) {
      const t = (tp.timers(st) || []).sort((a, b) => a.at - b.at)[0];
      if (!t || t.at > now) return;
      tp.onTimer(st, t.id, { now: t.at });
    }
  };
  const open = () => { if (st.phase !== 'pick') fire(st.until); assert.equal(st.phase, 'pick'); return st.until; };
  /** 이번 판에 choose(pid) 를 낸다(null이면 안 냄). 다 안 냈으면 마감까지 넘긴다. */
  const round = (choose) => {
    const t = open();
    for (const [a, b] of st.pairs) for (const i of [a, b]) { const c = choose(st.pids[i]); if (c && !(st.pids[i] in st.picks)) assert.equal(act(st.pids[i], { t: 'pick', r: st.round, c }, t - 10000).ok, true); }
    if (st.phase === 'pick') fire(t);
  };
  return { st, act, fire, open, round };
}

test('협력과 배신: 원형 대진이 지시서의 17명 예시와 같고, 8~20명 모두 12판 동안 서로 다른 상대를 최대한 만난다', () => {
  const order = [...Array(17).keys(), -1];                                // 자리 1~17과 빈자리
  const seat = (i) => i + 1;
  const r1 = tp.circlePairs(order, 0), r2 = tp.circlePairs(order, 1);
  assert.deepEqual(r1.rest.map(seat), [1]);
  assert.deepEqual(r1.pairs.map(([a, b]) => `${seat(a)}-${seat(b)}`), ['2-17', '3-16', '4-15', '5-14', '6-13', '7-12', '8-11', '9-10']);
  assert.deepEqual(r2.rest.map(seat), [16]);
  assert.deepEqual(r2.pairs.map(([a, b]) => `${seat(a)}-${seat(b)}`), ['1-17', '2-15', '3-14', '4-13', '5-12', '6-11', '7-10', '8-9']);
  const rests = Array.from({ length: 12 }, (_, r) => seat(tp.circlePairs(order, r).rest[0]));
  assert.deepEqual(rests, [1, 16, 14, 12, 10, 8, 6, 4, 2, 17, 15, 13], '지시서의 쉼 순서');
  for (let n = 8; n <= 20; n++) {
    const o = [...Array(n).keys()];
    if (n % 2) o.push(-1);
    const M = o.length;
    const met = Array.from({ length: n }, () => new Set());
    let dup = 0;
    for (let r = 0; r < 12; r++) for (const [a, b] of tp.circlePairs(o, r).pairs) { if (met[a].has(b)) dup++; met[a].add(b); met[b].add(a); }
    // 빈자리도 상대 하나로 치면 사람마다 min(12, M−1)명. 빈자리를 빼면 홀수일 때 한 명 적다
    assert.equal(Math.min(...met.map((s) => s.size)), Math.min(12, M - 1) - (n % 2 ? 1 : 0), `${n}명`);
    if (M - 1 >= 12) assert.equal(dup, 0, `${n}명은 12판 동안 같은 짝이 없다`);
  }
});

test('협력과 배신: 두 선택의 네 조합(3·3, 5·0, 0·5, 1·1)과 둘 다 협력 횟수 (지시서 시험 1)', () => {
  const { st, round } = game(8, { rounds: 1 });
  const combos = [['C', 'C'], ['D', 'C'], ['C', 'D'], ['D', 'D']];
  // 첫 판의 네 짝에 네 조합을 하나씩
  round((pid) => {
    const i = st.pids.indexOf(pid);
    const k = st.pairs.findIndex((p) => p.includes(i));
    return combos[k][i === st.pairs[k][0] ? 0 : 1];
  });
  assert.equal(st.phase, 'over', '마지막 판은 곧바로 결과');
  const h = st.hist[0];
  for (const [k, [ca, cb]] of combos.entries()) {
    const [a, b] = st.pairs[k];
    assert.deepEqual([h.pts[a], h.pts[b]], [tp.PAY[ca][cb], tp.PAY[cb][ca]], `${ca}${cb}`);
    assert.equal(h.ch[a] + h.ch[b], ca + cb);
  }
  const [a0, b0] = st.pairs[0];
  assert.equal(st.mutual[st.pids[a0]], 1, '둘 다 협력한 짝만 센다');
  assert.equal(st.mutual[st.pids[st.pairs[1][0]]], 0);
  assert.equal(st.score[st.pids[b0]], 3);
});

test('협력과 배신: 짝만 안 내면 낸 사람 2점·안 낸 사람 0점, 둘 다 안 내면 0점씩, 아무도 안 낸 판은 쉰 사람도 0점 (지시서 시험 4)', () => {
  const { st, act, open, fire } = game(9, { rounds: 3 });
  let t = open();
  const [[a, b], [c, d]] = st.pairs;
  act(st.pids[a], { t: 'pick', r: 1, c: 'D' }, t - 1000);                // b는 안 냄
  // c, d 둘 다 안 냄. 나머지 짝도 안 냄
  fire(t);
  const h = st.hist[0];
  assert.equal(h.pts[a], 2, '짝이 안 내면 무엇을 냈든 2점');
  assert.equal(h.pts[b], 0);
  assert.equal(h.pts[c] + h.pts[d], 0);
  const r = st.order[0];                                                  // 9명이라 첫 판에는 첫 자리가 쉰다
  assert.equal(h.ch[r], 'R');
  assert.equal(h.pts[r], 2, '누가 한 명이라도 냈으면 쉼 2점');
  t = open();
  fire(t);                                                                // 아무도 안 냄
  const h2 = st.hist[1];
  assert.ok(h2.pts.every((p) => p === 0), '아무도 안 낸 판은 쉰 사람도 0점');
  assert.equal(st.round, 2, '그래도 판은 지나간다');
});

test('협력과 배신: 처음부터 끝까지 아무도 안 내면 순위 없이 끝난다', () => {
  const { st, round } = game(8, { rounds: 2 });
  round(() => null);
  round(() => null);
  assert.equal(st.phase, 'over');
  const res = tp.getResult(st);
  assert.equal(res.rankings.length, 0);
  assert.equal(res.unranked.length, 8);
  // 끝난 뒤 표에도 순위가 없어야 한다(결과 목록과 맞춤. 평균의 3분의 2 검수 G-1213-215619 D와 같은 문제)
  const v = tp.publicView(st);
  assert.ok(v.final.table.every((r) => r.rank === null && !r.lot));
  assert.ok(!/<th>1\. /.test(view.publicHtml(v, { me: null, now: T0 })));
});

test('협력과 배신: 홀수면 판마다 한 명이 쉬고 2점, 쉰 사람은 낼 수 없다 (지시서 시험 2)', () => {
  const { st, act, open, round } = game(9, { rounds: 8 });
  const rested = new Set();
  for (let r = 0; r < 8; r++) {
    const t = open();
    assert.equal(st.rest.length, 1);
    const ri = st.rest[0];
    assert.ok(!rested.has(ri), '여덟 판(M−1 = 9)까지는 같은 사람이 두 번 쉬지 않는다');
    rested.add(ri);
    assert.equal(act(st.pids[ri], { t: 'pick', r: st.round, c: 'C' }, t - 1000).ok, false, '쉬는 사람은 낼 수 없다');
    assert.equal(tp.playerView(st, st.pids[ri]).resting, true);
    round(() => 'C');
    assert.equal(st.hist[r].pts[ri], 2);
  }
  assert.equal(st.phase, 'over');
});

test('협력과 배신: 내는 중에 빠지면 그 짝만 취소하고 남은 사람은 쉼 2점, 둘의 선택은 공개하지 않는다. 다음 판부터 만난 횟수가 가장 적은 짝 (지시서 시험 3)', () => {
  const { st, act, open, fire } = game(8, { rounds: 4 });
  let t = open();
  const [a, b] = st.pairs[0];
  act(st.pids[a], { t: 'pick', r: 1, c: 'D' }, t - 5000);
  act(st.pids[b], { t: 'pick', r: 1, c: 'C' }, t - 5000);
  assert.equal(act(HOST, { t: 'quit', pid: st.pids[a] }, t - 4000).ok, true);
  assert.equal(st.pairs.length, 3, '그 짝만 취소');
  assert.deepEqual(st.rest, [b]);
  assert.equal(st.picks[st.pids[b]], undefined, '남은 사람의 선택도 지운다(공개하지 않는다)');
  for (const [x, y] of st.pairs) for (const i of [x, y]) act(st.pids[i], { t: 'pick', r: 1, c: 'C' }, t - 3000);
  assert.equal(st.phase, 'show', '남은 짝이 모두 내면 공개');
  const h = st.hist[0];
  assert.equal(h.ch[b], 'R');
  assert.equal(h.pts[b], 2);
  assert.equal(h.ch[a], 'X');
  assert.equal(tp.lastChoice(st, b), null, '취소된 판은 최근 기록을 바꾸지 않는다');
  // 2판: 7명 → 한 명 쉼(지금까지 쉰 적 없는 사람 중), 나머지 셋 짝은 1판에 만난 적 없는 사람끼리
  open();
  assert.equal(st.dyn, true);
  assert.equal(st.rest.length, 1);
  assert.notEqual(st.rest[0], b, '1판에 쉰 사람은 다시 쉬지 않는다');
  for (const [x, y] of st.pairs) assert.notEqual(st.hist[0].mate[x], y, '1판의 짝을 다시 만나지 않는다');
  assert.ok(!st.pairs.flat().includes(a), '빠진 사람은 짝에 없다');
  // 마감 뒤에 빠지면 소급하지 않는다
  for (const [x, y] of st.pairs) for (const i of [x, y]) act(st.pids[i], { t: 'pick', r: 2, c: 'D' }, st.until - 1000);
  const before = st.hist[1].pts.slice();
  act(HOST, { t: 'quit', pid: st.pids[st.pairs[0][0]] }, st.until - 500);
  assert.deepEqual(st.hist[1].pts, before);
  fire(st.until);
  assert.equal(st.phase, 'pick');
});

test('협력과 배신: 남은 사람이 2명이면 계속하고 1명이면 그 사람이 1등으로 끝난다', () => {
  const { st, act, open } = game(8, { rounds: 5 });
  const t = open();
  const keep = st.pids.slice(0, 2);
  for (const id of st.pids.slice(2)) act(HOST, { t: 'quit', pid: id }, t - 5000);
  // 남은 둘은 이번 판 짝이 아니었으므로 짝이 모두 취소되어 낼 사람이 없다 → 마감을 기다리지 않고 바로 닫는다(검수 G-1213-231800 C)
  assert.equal(st.phase, 'show');
  open();
  assert.deepEqual(st.pairs.flat().map((i) => st.pids[i]).sort(), keep.slice().sort(), '남은 둘이 짝');
  act(HOST, { t: 'quit', pid: keep[1] }, st.until - 1000);
  assert.equal(st.end, 'one');
  assert.deepEqual(tp.getResult(st).rankings.map((r) => r.ids[0]), [keep[0]]);
  assert.equal(tp.getResult(st).eliminated.length, 0, '게임 자체로는 아무도 탈락시키지 않는다');
});

test('협력과 배신: 모두 배신하면 모두 1점씩이고 동점은 둘 다 협력 횟수 → 저장한 추첨으로 가르며, 복원해도 같다 (지시서 시험 5·6)', () => {
  const { st, round } = game(10, { rounds: 3 }, 41);
  round(() => 'D'); round(() => 'D'); round(() => 'D');
  assert.ok(st.pids.every((id) => st.score[id] === 3));
  const res = tp.getResult(st);
  assert.deepEqual(res.rankings.map((r) => r.ids[0]), st.lots, '모두 같으면 저장한 추첨 순서');
  assert.ok(res.rankings.every((r) => /추첨/.test(r.label)));
  assert.deepEqual(tp.getResult(clone(st)).rankings.map((r) => r.ids[0]), st.lots, '저장했다 불러와도 같은 순서');
  // 같은 점수에서 둘 다 협력 횟수가 많은 쪽이 앞선다: 직접 만든 상태로 확인
  const g2 = game(8, { rounds: 1 });
  g2.st.score.P1 = 9; g2.st.score.P2 = 9; g2.st.mutual.P2 = 3; g2.st.mutual.P1 = 1;
  const order = tp.standings(g2.st).map((r) => r.id);
  assert.ok(order.indexOf('P2') < order.indexOf('P1'));
});

test('협력과 배신: 판 도중 상태를 저장했다 불러와도 짝·남은 시간·다음 대진이 그대로다 (지시서 시험 5: 판 복구)', () => {
  const { st, act, open } = game(11, { rounds: 6 }, 5);
  open();
  act(st.pids[st.pairs[0][0]], { t: 'pick', r: 1, c: 'C' }, st.until - 1000);
  const saved = clone(st);
  assert.deepEqual(saved.pairs, st.pairs);
  assert.equal(saved.until, st.until);
  // 같은 입력을 이어서 하면 두 상태가 같게 흘러간다
  const run = (s) => { const now = s.until; for (const [x, y] of s.pairs) for (const i of [x, y]) tp.applyAction(s, s.pids[i], { t: 'pick', r: s.round, c: 'D' }, { now: now - 500 }); tp.onTimer(s, 's' + s.round, { now: s.until }); return s; };
  assert.deepEqual(run(saved), run(st));
});

test('협력과 배신: 받지 않는 입력 (마감·다른 판·두 번째·잘못된 선택·폰의 대신 진행과 빼기)', () => {
  const { st, act, open } = game(8);
  const t = open();
  const id = st.pids[st.pairs[0][0]];
  assert.equal(act(id, { t: 'pick', r: 1, c: 'X' }, t - 1000).ok, false);
  assert.equal(act(id, { t: 'pick', r: 2, c: 'C' }, t - 1000).ok, false);
  assert.equal(act(id, { t: 'pick', r: 1, c: 'C' }, t).ok, false, '마감 시각과 같으면 늦음');
  assert.equal(act(id, { t: 'pick', r: 1, c: 'C' }, t - 1000).ok, true);
  assert.equal(act(id, { t: 'pick', r: 1, c: 'D' }, t - 900).ok, false, '두 번째');
  assert.equal(st.picks[id], 'C');
  assert.equal(act(id, { t: 'force' }, t - 900).ok, false);
  assert.equal(act(id, { t: 'quit', pid: id }, t - 900).ok, false);
});

test('협력과 배신: 자리 비움인 사람이 안 냈으면 마감까지 기다린다. 모두 확정해도 minPickMs가 있으면 그때 공개', () => {
  const { st, act, open } = game(8);
  const t = open();
  const [a] = st.pairs[0];
  act(HOST, { t: 'away', pid: st.pids[a], on: true }, t - 9000);
  for (const [x, y] of st.pairs) for (const i of [x, y]) if (i !== a) act(st.pids[i], { t: 'pick', r: 1, c: 'C' }, t - 8000);
  assert.equal(st.phase, 'pick');
  const g = game(8, { minPickMs: 60000 });
  const t2 = g.open();
  const opened = t2 - g.st.cfg.pickMs;
  for (const [x, y] of g.st.pairs) for (const i of [x, y]) g.act(g.st.pids[i], { t: 'pick', r: 1, c: 'C' }, opened + 5000);
  assert.equal(g.st.phase, 'pick');
  assert.equal(g.st.until, opened + 60000);
});

test('협력과 배신: 내는 동안 선택은 어디에도 없고, 공개 뒤에도 전체 수만, 새 짝에게만 그 사람의 바로 전 선택이 보인다', () => {
  const { st, act, open, round } = game(8, { rounds: 4 });
  round((pid) => (pid === 'P1' ? 'D' : 'C'));
  const pub = tp.publicView(st);
  assert.deepEqual([pub.last.C, pub.last.D], [7, 1]);
  assert.equal(pub.last.both, 3);
  assert.ok(!JSON.stringify(pub).includes('"ch"'), '공개 정보에 사람별 선택이 없다');
  assert.ok(!('score' in pub.players[0]), '누적 점수는 공개하지 않는다');
  const t = open();
  const p1 = st.pids.indexOf('P1');
  const k = st.pairs.findIndex((p) => p.includes(p1));
  const mate = st.pairs[k][0] === p1 ? st.pairs[k][1] : st.pairs[k][0];
  assert.deepEqual(tp.playerView(st, st.pids[mate]).pair.prev, { round: 1, c: 'D' }, 'P1의 새 짝은 P1이 바로 전에 배신한 것을 본다');
  act('P1', { t: 'pick', r: 2, c: 'C' }, t - 1000);
  const text = JSON.stringify(tp.publicView(st));
  assert.ok(!/:"[CD]"/.test(text), '내는 중 공개 정보에 선택이 없다');
  assert.ok(!JSON.stringify(tp.playerView(st, st.pids[mate])).includes('"mine":"C"'), '남의 이번 선택은 개인 정보에도 없다');
  assert.equal(tp.playerView(st, 'P1').mine, 'C');
});

test('협력과 배신: 인원별 마지막 판까지(8·17·20명) 겹치지 않는 순위, 총점이 많은 순서. 일시정지는 시계를 민다', () => {
  for (const n of [8, 17, 20]) {
    const { st, act, fire } = game(n, {}, n);
    const rng = makeRng(n);
    let now = T0;
    while (st.phase !== 'over') {
      fire(now);
      if (st.phase === 'pick') for (const id of st.pids) {
        if (rng.next() < 0.08) continue;
        const a = BOTS['trust-pairs'](tp.publicView(st), tp.playerView(st, id), id, rng);
        if (a) assert.equal(act(id, a, now).ok, true);
      }
      now += 5000;
    }
    assert.equal(st.hist.length, n === 8 ? 7 : 12);
    const res = tp.getResult(st);
    assert.equal(res.rankings.length, n);
    assert.deepEqual(res.rankings.map((r) => r.rank), Array.from({ length: n }, (_, i) => i + 1));
    const sc = res.rankings.map((r) => st.score[r.ids[0]]);
    assert.deepEqual(sc, sc.slice().sort((a, b) => b - a));
  }
  const { st, open } = game(8);
  const t = open();
  tp.shiftTime(st, 30000);
  assert.equal(st.until, t + 30000);
});

test('협력과 배신: 화면 정보 크기 (17명·20명, 폰마다 내려받는 양)', () => {
  for (const n of [17, 20]) {
    const { st, act, fire } = game(n, {}, 7, true);
    let now = T0;
    const rng = makeRng(3);
    let maxPub = 0, maxPriv = 0, maxSt = 0;
    while (st.phase !== 'over') {
      fire(now);
      // 판 시작과 제출 하나하나 직후마다 잰다. 한꺼번에 다 낸 뒤에만 재면 마지막 제출로 picks가 비워진 뒤라 최대치가 낮게 나온다(GPT 검수 G-1213-231800 D).
      // 아래 값은 이 한 경기(봇 시드 3)에서 관측한 최대이며, 실제 통신량(서버가 보내는 바이트)과는 다르다.
      const measure = () => {
        if (st.phase !== 'over') maxPub = Math.max(maxPub, JSON.stringify(tp.publicView(st)).length);
        maxPriv = Math.max(maxPriv, ...st.pids.map((id) => JSON.stringify(tp.playerView(st, id)).length));
        maxSt = Math.max(maxSt, JSON.stringify(st).length);
      };
      measure();
      if (st.phase === 'pick') for (const id of st.pids) { const a = BOTS['trust-pairs'](tp.publicView(st), tp.playerView(st, id), id, rng); if (a) { act(id, a, now); measure(); } }
      now += 4000;
    }
    const over = JSON.stringify(tp.publicView(st)).length;
    assert.ok(maxPub < 3000, `${n}명 공개 정보 ${maxPub}자`);
    assert.ok(over < 5000, `${n}명 끝난 뒤 공개 정보 ${over}자`);
    assert.ok(maxPriv < 1200, `${n}명 개인 정보 ${maxPriv}자`);
    console.log(`      ${n}명(id 28자, 이 경기 관측 최대): 진행 중 공개 정보 ${maxPub}자, 끝난 뒤 ${over}자, 개인 정보 ${maxPriv}자, 상태 ${maxSt}자`);
  }
});

test('협력과 배신: 화면이 오류 없이 그려진다 (공용·폰, 판 앞·내는 중·쉼·공개·끝)', () => {
  const { st, act, open, round } = game(9, { rounds: 2 });
  const x = (me, c = 'C') => ({ now: T0, me, local: { c }, busy: false });
  const draw = () => {
    const v = clone(tp.publicView(st));
    assert.ok(view.publicHtml(v, x(null)).length > 100);
    for (const id of st.pids) assert.ok(view.phoneHtml(v, clone(tp.playerView(st, id)), x(id)).length > 50);
    return v;
  };
  draw();
  open();
  const v = draw();
  const restId = st.pids[st.rest[0]];
  assert.match(view.phoneHtml(v, clone(tp.playerView(st, restId)), x(restId)), /이번 판은 쉽니다/);
  const someone = st.pids[st.pairs[0][0]];
  const ph = view.phoneHtml(v, clone(tp.playerView(st, someone)), x(someone));
  assert.match(ph, /협력으로 확정/);
  assert.match(ph, /아직 낸 기록이 없습니다/);
  assert.match(view.publicHtml(v, x(null)), /tp-pairs/);
  act(someone, { t: 'pick', r: 1, c: 'C' }, st.until - 1000);
  assert.match(view.phoneHtml(clone(tp.publicView(st)), clone(tp.playerView(st, someone)), x(someone)), /1판에 낸 선택/);
  round(() => 'D');
  const v2 = draw();
  assert.equal(v2.phase, 'show');
  assert.match(view.announce(v2).text, /1판, 1명이 협력하고 7명이 배신/);
  assert.match(view.phoneHtml(v2, clone(tp.playerView(st, someone)), x(someone)), /\+0/);
  round(() => 'C');
  const end = draw();
  assert.equal(end.phase, 'over');
  assert.match(view.publicHtml(end, x(null)), /전체 공개/);
  assert.equal(view.dropList(end).length, 0);
  assert.equal(view.reduceLocal({ c: 'C' }, { k: 'sel', c: 'D' }).c, 'D', '확정 전에는 바꿀 수 있다');
  assert.ok(view.rulesHtml().includes('움직이는 예시'));
});

test('협력과 배신: 검수 G-1213-231800 A — 아무도 안 낸 판은 공개 화면의 쉼도 +0점, 내는 중에는 "아무도 안 내면 0점"을 함께 적는다', () => {
  const x = (me) => ({ now: T0, me, local: {}, busy: false });
  // 9명 첫 판: 한 명 쉬고 여덟 명 모두 안 냄 → 시간 종료
  {
    const { st, open, fire } = game(9);
    const t = open();
    const r = st.pids[st.rest[0]];
    const pick = clone(tp.publicView(st));
    assert.match(view.publicHtml(pick, x(null)), /\(2점, 아무도 안 내면 0점\)/, '내는 중 공용 화면');
    assert.match(view.phoneHtml(pick, clone(tp.playerView(st, r)), x(r)), /2점, 아무도 안 내면 0점/, '내는 중 쉬는 사람 폰');
    fire(t);
    assert.equal(st.phase, 'show');
    assert.equal(st.score[r], 0);
    const show = clone(tp.publicView(st));
    const pub = view.publicHtml(show, x(null));
    assert.match(pub, /모두 0점/);
    assert.match(pub, /\(\+0점\)/, '쉼도 +0점');
    assert.doesNotMatch(pub, /\+2점/);
    assert.match(view.phoneHtml(show, clone(tp.playerView(st, r)), x(r)), /쉬었습니다 · <b>\+0<\/b>/);
  }
  // 9명 첫 판: 한 명만 냄 → 쉰 사람 2점, 공개 화면 +2점
  {
    const { st, act, open, fire } = game(9);
    const t = open();
    const r = st.pids[st.rest[0]];
    const p = st.pids[st.pairs[0][0]];
    assert.equal(act(p, { t: 'pick', r: 1, c: 'C' }, t - 1000).ok, true);
    fire(t);
    assert.equal(st.score[r], 2);
    assert.equal(st.score[p], 2, '짝이 안 냈으니 낸 사람 2점');
    const show = clone(tp.publicView(st));
    assert.match(view.publicHtml(show, x(null)), /\(\+2점\)/);
    assert.match(view.phoneHtml(show, clone(tp.playerView(st, r)), x(r)), /쉬었습니다 · <b>\+2<\/b>/);
  }
});

test('협력과 배신: 검수 G-1213-231800 B — 판 도중 누가 빠져도 남은 짝의 기호(번호)와 상대는 그대로다', () => {
  const { st, act, open } = game(9);
  const t = open();
  const before = st.pairs.map((p, k) => ({ p: p.slice(), no: k + 1 }));
  const noOf = (i) => { const pv = tp.playerView(st, st.pids[i]); return pv.pair && pv.pair.no; };
  const symOf = (v, i) => { const k = v.pairs.findIndex((p) => p.includes(i)); return v.pnos[k]; };
  // 첫 짝(★)의 한 사람을 뺀 뒤, 가운데 짝(셋째)의 한 사람도 뺀다
  assert.equal(act(HOST, { t: 'quit', pid: st.pids[before[0].p[0]] }, t - 5000).ok, true);
  assert.equal(act(HOST, { t: 'quit', pid: st.pids[before[2].p[1]] }, t - 4000).ok, true);
  const v = tp.publicView(st);
  assert.equal(v.pairs.length, before.length - 2);
  for (const b of [before[1], before[3]]) {
    for (const i of b.p) {
      assert.equal(noOf(i), b.no, `자리 ${i}의 폰 기호 번호`);
      assert.equal(symOf(v, i), b.no, `자리 ${i}의 공용 기호 번호`);
    }
  }
  // 화면에서도 둘째 짝은 ● (번호 2) 그대로
  const html = view.publicHtml(clone(v), { now: T0, me: null, local: {}, busy: false });
  assert.match(html, /tp-s2"[^>]*>●/);
  assert.doesNotMatch(html, /tp-s1"/, '빠진 짝의 ★는 비운다');
  // 다음 판은 새로 1번부터
  for (const id of tp.publicView(st).pairs.flat().map((i) => st.pids[i])) act(id, { t: 'pick', r: 1, c: 'C' }, t - 3000);
  assert.equal(st.phase, 'show');
  tp.onTimer(st, 's1', { now: st.until });
  assert.deepEqual(tp.publicView(st).pnos, st.pairs.map((_, k) => k + 1));
});

test('협력과 배신: 검수 G-1213-231800 C — 판 도중 빠짐으로 낼 사람이 0명이 되면 마감을 기다리지 않고 바로 닫는다(모두 0점)', () => {
  const { st, act, open } = game(8);
  const t = open();
  const firsts = st.pairs.map((p) => st.pids[p[0]]);
  const others = st.pairs.map((p) => st.pids[p[1]]);
  for (const id of firsts.slice(0, -1)) assert.equal(act(HOST, { t: 'quit', pid: id }, t - 50000).ok, true);
  assert.equal(st.phase, 'pick', '아직 한 짝이 남아 있다');
  assert.equal(act(HOST, { t: 'quit', pid: firsts[firsts.length - 1] }, t - 50000).ok, true);
  assert.equal(st.phase, 'show', '낼 사람이 없으니 바로 공개');
  const h = st.hist[0];
  assert.equal(h.round, 1);
  for (const id of others) assert.equal(st.score[id], 0, '아무도 안 낸 판이라 쉰 사람도 0점');
  // 원래 마감 타이머가 다시 채점하지 않는다
  tp.onTimer(st, 'p1', { now: t });
  assert.equal(st.hist.length, 1);
  // 세 명 중 한 짝의 한 명이 빠져 둘이 남아도(둘 다 쉼) 바로 닫는다
  {
    const g = game(3);
    const t3 = g.open();
    assert.equal(g.st.pairs.length, 1);
    assert.equal(g.act(HOST, { t: 'quit', pid: g.st.pids[g.st.pairs[0][0]] }, t3 - 50000).ok, true);
    assert.equal(g.st.phase, 'show');
  }
});

test('협력과 배신: 재검수 G-1214-001441 B2 — 짝 번호가 없는 옛 상태에서 판 도중 빼도 남은 짝의 기호가 그대로다(저장·복원 포함)', () => {
  const { st, act, open } = game(9);
  const t = open();
  delete st.pno;                                                            // 12.13-17 전에 열린 판을 흉내 낸다
  const old = JSON.parse(JSON.stringify(st));
  const before = old.pairs.map((p) => p.slice());
  const st2 = JSON.parse(JSON.stringify(old));
  const act2 = (pid, a, now) => tp.applyAction(st2, pid, a, { now });
  assert.equal(act2(HOST, { t: 'quit', pid: st2.pids[before[0][0]] }, t - 5000).ok, true);
  const st3 = JSON.parse(JSON.stringify(st2));                              // 빼고 나서 다시 복원
  for (const s of [st2, st3]) {
    const v = tp.publicView(s);
    assert.deepEqual(v.pnos, before.slice(1).map((_, k) => k + 2), '앞 짝을 빼도 남은 짝은 2, 3, 4…');
    assert.equal(tp.playerView(s, s.pids[before[1][0]]).pair.no, 2);
  }
  void act; void st;
});

test('협력과 배신: 재검수 G-1214-001441 A2·C2 — 마지막 판 쉼 문구, 짝이 모두 취소되고 최소 대기가 있을 때 공용 화면', () => {
  const x = (me) => ({ now: T0, me, local: {}, busy: false });
  {
    const { st, open, round } = game(9, { rounds: 2 });
    open();
    const r1 = st.pids[st.rest[0]];
    assert.match(view.phoneHtml(clone(tp.publicView(st)), clone(tp.playerView(st, r1)), x(r1)), /다음 판까지 기다려 주세요/);
    round(() => 'C');
    open();
    const r2 = st.pids[st.rest[0]];
    const ph = view.phoneHtml(clone(tp.publicView(st)), clone(tp.playerView(st, r2)), x(r2));
    assert.match(ph, /이번 판이 끝나면 최종 결과가 나옵니다/);
    assert.doesNotMatch(ph, /새 짝을 만납니다/);
  }
  {
    const { st, act, open } = game(8, { minPickMs: 60000 });
    const t = open();
    assert.match(view.publicHtml(clone(tp.publicView(st)), x(null)), /모두 내도 60초가 지나야 공개합니다/);
    for (const p of st.pairs.slice()) assert.equal(act(HOST, { t: 'quit', pid: st.pids[p[0]] }, t - 85000).ok, true);
    assert.equal(st.phase, 'pick', '최소 대기 60초까지는 기다린다');
    const pub = view.publicHtml(clone(tp.publicView(st)), x(null));
    assert.match(pub, /모든 짝이 취소됐습니다/);
    assert.doesNotMatch(pub, /낸 사람 0 \/ 0/);
    assert.doesNotMatch(pub, /바로 공개/);
  }
  {
    const { st, open } = game(8);
    open();
    assert.match(view.publicHtml(clone(tp.publicView(st)), x(null)), /모두 내면 바로 공개합니다/);
  }
});

test('협력과 배신: 3차 검수 G-1214-010435 — 최소 대기가 있으면 낸 사람의 폰에도 같은 조건을 적는다', () => {
  const x = (me) => ({ now: T0, me, local: {}, busy: false });
  const { st, act, open } = game(9, { minPickMs: 60000 });
  const t = open();
  const p = st.pids[st.pairs[0][0]];
  act(p, { t: 'pick', r: 1, c: 'C' }, t - 85000);
  assert.match(view.phoneHtml(clone(tp.publicView(st)), clone(tp.playerView(st, p)), x(p)), /모두 내도 60초가 지나야 공개합니다/);
  const g = game(9);
  const t2 = g.open();
  const q = g.st.pids[g.st.pairs[0][0]];
  g.act(q, { t: 'pick', r: 1, c: 'C' }, t2 - 85000);
  assert.match(view.phoneHtml(clone(tp.publicView(g.st)), clone(tp.playerView(g.st, q)), x(q)), /모두 내거나 시간이 끝나면 공개합니다/);
});

test('협력과 배신: 시작 인원별로 대진이 겹치기 전에 끝나며 안내와 실제 마감이 같다', () => {
  for (let n = 8; n <= 20; n++) {
    const { st, open } = game(n);
    const rounds = [7,9,9,11,11,12,12,12,12,12,12,12,12][n - 8];
    const seconds = n <= 12 ? 120 : n <= 16 ? 150 : 180;
    const at = st.until;
    assert.equal(open() - at, seconds * 1000);
    assert.equal(st.cfg.rounds, rounds);
    const v = tp.publicView(st);
    const text = tp.meta.rulesFor(n)[0];
    assert.ok(text.includes(rounds + '판'));
    assert.ok(text.includes(tp.duration(seconds * 1000)));
    assert.equal(tp.meta.detailFor(n)[0], text);
    const html = view.publicHtml(v, { now: at, local: {}, me: null, name: id => id });
    assert.match(html, /나만 배신하면.*나는 5점, 짝은 0점/);
    assert.match(html, /짝만 배신하면.*나는 0점, 짝은 5점/);
    assert.match(html, /둘 다 협력하면.*둘 다 3점씩/);
    assert.match(html, /둘 다 배신하면.*둘 다 1점씩/);
  }
  const g = game(8, { rounds: 3, pickMs: 73000 });
  assert.equal(g.st.cfg.rounds, 3);
  assert.equal(g.st.cfg.pickMs, 73000);
});
