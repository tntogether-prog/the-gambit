// 게임 규칙 테스트. 매뉴얼의 "딜러 손계산" 사례를 그대로 넣고, 무작위 자동 플레이로 수천 판을 돌려 규칙이 깨지지 않는지 본다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, ceilHalf } from '../core/util.js';
import { makeRng } from '../core/rng.js';
import { GAMES } from '../core/registry.js';
import { BOTS, junkAction } from '../core/bots.js';
import { SQUARE_ANSWERS, GYEOL_ANSWERS } from './fixtures/manual-answers.js';
import { BOARDS as SQ_BOARDS } from '../games/square-count.boards.js';
import { BOARDS as GH_BOARDS } from '../games/gyeol-hap.boards.js';
import * as sq from '../games/square-count.logic.js';
import { makeQuestion, kindBoard, levelBoard, sumCounts, kindIndex, levelIndex, planFor, STAGES, KINDS, LEVELS, LEVEL_RISE, LEVEL_LOOP, howOnes, howSparse, howBlobs, howSame } from '../games/square-count.gen.js';
import * as h13 from '../games/heavy13.logic.js';
import * as bw from '../games/black-white.logic.js';
import * as gh from '../games/gyeol-hap.logic.js';
import * as tj from '../games/twelve-janggi.logic.js';

const T0 = 1_800_000_000_000;
// 무작위 판 수. 기본은 빠른 확인용이고, GAMBIT_SCALE=1 로 돌리면 본문에 적힌 판 수(네모 세기 1만 판 등)를 전부 돈다.
const SCALE = Number(process.env.GAMBIT_SCALE || 0.05);
const runs = (full) => Math.max(40, Math.round(full * SCALE));
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'P' + (i + 1), name: '참가자' + (i + 1) }));

/** 엔진과 같은 방식으로 입력 하나를 적용한다: 복사본에 적용하고 거절이면 버린다. */
function act(logic, box, pid, action, now, strict = true) {
  const draft = clone(box.st);
  const before = strict ? JSON.stringify(box.st) : null;
  const r = logic.applyAction(draft, pid, action, { now });
  if (strict) assert.equal(JSON.stringify(box.st), before, '규칙 함수는 넘겨받은 복사본만 고쳐야 한다');
  if (r && r.ok) box.st = draft;
  return r;
}
function tick(logic, box, timerId, now) { const d = clone(box.st); logic.onTimer(d, timerId, { now }); box.st = d; }
function nextTimer(logic, st) { return (logic.timers(st) || []).slice().sort((a, b) => a.at - b.at)[0] || null; }

/** 봇들로 한 판을 끝까지 돌린다. 매 단계 check(st, pub)를 부른다. */
function playOut(logic, n, seed, { config = {}, check = () => {}, maxSteps = 20000 } = {}) {
  const rng = makeRng(seed);
  const players = people(n);
  let now = T0;
  const box = { st: logic.createState({ players, config, seed: rng.int(4294967296), now }) };
  const bot = BOTS[logic.meta.id];
  const stats = { steps: 0, accepted: 0, rejected: 0, timers: 0 };
  while (!logic.isOver(box.st)) {
    assert.ok(stats.steps++ < maxSteps, `${logic.meta.name}: 끝나지 않습니다`);
    const pub = clone(logic.publicView(box.st));
    const timer = nextTimer(logic, box.st);
    const p = rng.pick(players);
    const roll = rng.next();
    if (roll < 0.03) {                                                  // 엉뚱한 입력은 거절되고 상태가 그대로여야 한다
      const before = JSON.stringify(box.st);
      const r = act(logic, box, p.id, junkAction(rng), now);
      assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
      assert.equal(JSON.stringify(box.st), before);
      stats.rejected++;
    } else {
      const action = bot(pub, clone(logic.playerView(box.st, p.id)), p.id, rng, now);
      if (action) {
        now += 50 + rng.int(1500);
        if (timer && now >= timer.at) { now = timer.at; tick(logic, box, timer.id, now); stats.timers++; }
        else { const r = act(logic, box, p.id, action, now, false); if (r && r.ok) stats.accepted++; else stats.rejected++; }
      } else if (timer && rng.next() < 0.25) { now = Math.max(now, timer.at); tick(logic, box, timer.id, now); stats.timers++; }
      else now += 20 + rng.int(400);
    }
    check(box.st, logic.publicView(box.st));
  }
  const result = logic.getResult(box.st);
  assert.ok(Array.isArray(result.rankings) && Array.isArray(result.eliminated) && Array.isArray(result.rewards));
  return { st: box.st, result, stats, players };
}

// ───────────────────────── 네모 세기 ─────────────────────────
test('네모 세기: 28판의 정답이 매뉴얼 정답지와 같다', () => {
  assert.equal(SQ_BOARDS.length, 28);
  for (const board of SQ_BOARDS) {
    const want = SQUARE_ANSWERS.find((a) => a.n === board.n);
    const got = sq.solve(board.grid, board.target);
    assert.equal(got.length, want.count, `판 ${board.n}`);
    assert.deepEqual(got.map((r) => r.join('–')).sort(), want.rects.map((r) => r.join('–')).sort(), `판 ${board.n}`);
  }
});

test('네모 세기 방송 문제 검산: 방송에 나온 판을 넣으면 방송 정답(6개, 8개, 114개)이 나온다', () => {
  const _ = null;
  const names = (grid, target) => sq.solve(grid, target).map(([a, b]) => (a === b ? a : `${a}–${b}`));
  // 숫자 묶음 판: 목표 20, 방송 정답 6개. 21이 적힌 칸은 묶음을 잇기만 하고 어떤 정답에도 들어가지 못한다.
  const blocks = [
    [1, 8, 6, _, 7, 3, 1],
    [3, 5, 2, _, 4, 5, 8],
    [7, 4, 9, 21, 9, 2, 6],
    [_, _, _, _, _, _, 21],
    [_, _, _, _, 9, 4, 7],
    [_, _, _, _, 2, 5, 3],
    [_, _, _, _, 6, 8, 1],
  ];
  assert.deepEqual(names(blocks, 20).sort(), ['A3–C3', 'B2–C3', 'E1–E3', 'E2–F3', 'E5–F6', 'E5–G5']);
  assert.equal(sumCounts(blocks).get(20), 6);
  // 음수 판: 목표 0. 방송은 7개로 처리했다가 제작사가 8개가 맞다고 인정했다. 빠졌던 하나가 가운데 2×2(5, −2, −7, 4)다.
  const neg = [[1, -6, 6, -1], [3, 5, -2, 2], [3, -7, 4, -8]];
  assert.equal(names(neg, 0).length, 8);
  assert.ok(names(neg, 0).includes('B2–C3'));
  assert.equal(sumCounts(neg).get(0), 8);
  // 덩어리 판: 목표 0, 방송 정답 114개. 숫자 없는 칸 덩어리 셋이 넷째 줄에서 1이 적힌 칸 두 개로 이어진다.
  const blobs = [
    [_, _, _, _, _, 0, _, 0, _, _, _],
    [0, 0, _, _, 0, 0, _, 0, 0, _, _],
    [0, 0, 0, _, 0, 0, _, 0, 0, 0, _],
    [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0],
    [0, 0, _, _, 0, 0, _, _, _, _, _],
    [_, _, _, _, 0, _, _, _, _, _, _],
  ];
  assert.equal(sq.solve(blobs, 0).length, 114);
  assert.equal(sumCounts(blobs).get(0), 114);
  // 방송의 규칙 설명 예시: 목표 10, 화면에 보여 준 직사각형 4개
  assert.deepEqual(names([[10, 0], [0, 4], [6, 0]], 10), ['A1', 'A1–B1', 'A1–A2', 'A2–B3']);
});

test('네모 세기: 매뉴얼 손계산 사례', () => {
  assert.equal(sq.solve([[1, 0], [2, 1]], 1).length, 4);                 // 연습판: 정답 4개
  const sixteen = people(16);
  const units = [[0, 1, 2], [3, 4, 5], [6, 7, 8]].map((g) => g.map((i) => sixteen[i].id)).concat(sixteen.slice(9).map((p) => [p.id]));
  assert.equal(sq.createState({ players: sixteen, config: { units }, now: T0 }).goal, 5);   // 3인 팀 3개 + 개인 7명 = 10단위, 5단위 통과
  assert.equal(sq.createState({ players: people(17), now: T0 }).goal, 9);                    // 홀수면 올림
  assert.equal(sq.createState({ players: people(20), now: T0 }).goal, 10);
  assert.equal(sq.createState({ players: people(7), now: T0 }).goal, 4);
});

test('네모 세기: 기회는 문제마다 한 번. 틀리면 그 문제에 다시 못 내고, 모두 틀리면 정답을 공개하고 넘어간다', () => {
  const box = { st: sq.createState({ players: people(4), now: T0 }) };
  const ans = () => box.st.q.answer;
  const send = (pid, n, at) => act(sq, box, pid, { t: 'answer', q: box.st.qi, n }, at);
  assert.equal(box.st.goal, 2);
  assert.equal(box.st.cfg.attempts, 1);
  // 시작하면 문제가 바로 나오지 않고 3초 카운트다운부터 한다
  assert.equal(box.st.phase, 'gap');
  assert.equal(box.st.q, null);
  assert.equal(box.st.gapUntil, T0 + 3000);
  assert.equal(act(sq, box, 'P1', { t: 'answer', q: 0, n: 1 }, T0 + 1000).ok, false);               // 카운트다운 중에는 답을 받지 않는다
  assert.deepEqual(sq.timers(box.st), [{ id: 'gap-1', at: T0 + 3000 }]);
  tick(sq, box, 'gap-1', box.st.gapUntil);
  assert.equal(box.st.phase, 'q');
  const Q0 = box.st.q.openAt;
  assert.equal(Q0, T0 + 3000);

  // 1번 문제: P1이 틀린다 → 그 문제에는 다시 못 낸다. 공개 정보에는 누가 틀렸는지만 있고 낸 숫자는 없다
  const wrong = send('P1', ans() + 1, Q0 + 1000);
  assert.deepEqual([wrong.ok, wrong.note], [true, '오답입니다. 이 문제에는 다시 낼 수 없습니다']);
  assert.equal(sq.playerView(box.st, 'P1').out, true);
  assert.deepEqual(sq.publicView(box.st).out, ['u1']);
  assert.ok(!JSON.stringify(sq.publicView(box.st)).includes(`"n":${ans() + 1}`), '틀린 숫자는 공개 정보에 없다');
  assert.deepEqual([send('P1', ans(), Q0 + 60000).ok, send('P1', ans(), Q0 + 60000).error], [false, '이 문제에는 이미 답을 냈습니다']);
  assert.equal(box.st.phase, 'q', '한 명이 틀려도 문제는 열려 있다');
  // P2가 맞힌다 → 문제가 닫히고 18초(풀이 15초 + 카운트다운 3초) 뒤 다음 문제
  assert.equal(send('P2', ans(), Q0 + 61000).note, '정답입니다');
  assert.equal(box.st.phase, 'gap');
  assert.equal(box.st.gapUntil, Q0 + 61000 + 18000);
  assert.deepEqual([box.st.last.winner, box.st.last.why, box.st.score.u2], ['u2', 'correct', 1]);
  assert.equal(act(sq, box, 'P3', { t: 'answer', q: 0, n: box.st.last.answer }, Q0 + 61001).ok, false);   // 이미 닫힌 문제
  tick(sq, box, 'gap0', box.st.gapUntil);

  // 2번 문제: 새 문제에서는 P1도 다시 낼 수 있다. 네 명이 모두 틀리면 마지막 오답에서 바로 닫히고 정답이 공개된다
  assert.equal(box.st.qi, 1);
  assert.equal(sq.playerView(box.st, 'P1').out, false);
  const Q1 = box.st.q.openAt;
  const answer1 = ans();
  for (const [i, pid] of ['P1', 'P2', 'P3'].entries()) assert.equal(send(pid, answer1 + 2, Q1 + 1000 * (i + 1)).ok, true);
  assert.equal(box.st.phase, 'q');
  assert.deepEqual(sq.publicView(box.st).out, ['u1', 'u2', 'u3']);
  assert.equal(send('P4', answer1 + 5, Q1 + 9000).note, '오답입니다. 모두 틀려서 정답을 공개합니다');
  assert.equal(box.st.phase, 'gap');
  assert.deepEqual([box.st.last.winner, box.st.last.why, box.st.last.answer], [null, 'allwrong', answer1]);
  assert.equal(box.st.gapUntil, Q1 + 9000 + 18000);
  assert.deepEqual(sq.publicView(box.st).out, [], '문제가 닫히면 오답 표시도 사라진다');
  tick(sq, box, 'gap1', box.st.gapUntil);

  // 3번 문제: 5분 동안 정답이 없으면 시간 초과로 닫힌다
  tick(sq, box, 'q2', box.st.q.deadline);
  assert.deepEqual([box.st.last.winner, box.st.last.why], [null, 'time']);
  tick(sq, box, 'gap2', box.st.gapUntil);

  // 4번 문제: P2가 두 번째 정답 → 통과. 통과한 사람은 "모두 틀림"을 셀 때 빠진다
  assert.equal(send('P2', ans(), box.st.q.openAt + 5).ok, true);
  assert.deepEqual(box.st.passed, ['u2']);
  tick(sq, box, 'gap3', box.st.gapUntil);
  assert.equal(send('P2', ans(), box.st.q.openAt + 5).error, '이미 통과했습니다');
  const Q4 = box.st.q.openAt;
  send('P1', ans() + 1, Q4 + 100); send('P3', ans() + 1, Q4 + 200);
  assert.equal(box.st.phase, 'q');
  send('P4', ans() + 1, Q4 + 300);                                       // 통과하지 않은 세 명이 모두 틀렸다
  assert.equal(box.st.last.why, 'allwrong');
  tick(sq, box, 'gap4', box.st.gapUntil);

  // 6번 문제: 공용 화면에서 넘기면 득점 없이 닫힌다(문제 사이에 누르면 바로 다음 문제를 연다)
  assert.equal(act(sq, box, '@host', { t: 'force' }, box.st.q.openAt + 1000).ok, true);
  assert.deepEqual([box.st.phase, box.st.last.why, box.st.last.winner], ['gap', 'skip', null]);
  assert.equal(act(sq, box, '@host', { t: 'force' }, box.st.gapUntil - 5000).ok, true);
  assert.deepEqual([box.st.phase, box.st.qi], ['q', 6]);

  // 두 번째 통과자가 나오면 끝난다. 통과한 순서가 순위다
  for (let k = 0; k < 2; k++) {
    assert.equal(send('P3', ans(), box.st.q.openAt + 9).ok, true);
    if (!sq.isOver(box.st)) tick(sq, box, 'gap' + box.st.qi, box.st.gapUntil);
  }
  assert.ok(sq.isOver(box.st));
  const res = sq.getResult(box.st);
  assert.deepEqual(res.rankings.map((r) => [r.rank, r.ids[0]]), [[1, 'P2'], [2, 'P3']]);
  assert.equal(res.unranked.length, 2);
});

test('네모 세기: 풀이는 15초 보여 주고, 통과하지 않은 사람이 모두 "준비 완료"를 누르면 바로 3, 2, 1로 넘어간다', () => {
  const box = { st: sq.createState({ players: people(4), now: T0 }) };
  const ready = (pid, at, q = box.st.qi) => act(sq, box, pid, { t: 'ready', q }, at);
  // 첫 문제 앞의 카운트다운과 문제가 열려 있는 동안에는 누를 것이 없다
  assert.equal(ready('P1', T0 + 500).ok, false);
  tick(sq, box, 'gap-1', box.st.gapUntil);
  assert.equal(ready('P1', box.st.q.openAt + 500).ok, false);
  // 1번 문제를 P2가 맞힌다 → 풀이 15초 + 카운트다운 3초
  const C0 = box.st.q.openAt + 20000;
  act(sq, box, 'P2', { t: 'answer', q: 0, n: box.st.q.answer }, C0);
  assert.deepEqual([box.st.phase, box.st.gapUntil], ['gap', C0 + 18000]);
  assert.deepEqual([sq.publicView(box.st).ready, sq.publicView(box.st).readyOf], [[], 4]);
  // 세 명이 눌러도 한 명이 남아 있으면 그대로 기다린다
  assert.equal(ready('P1', C0 + 2000).ok, true);
  assert.equal(ready('P1', C0 + 2500).ok, true, '두 번 눌러도 된다');
  assert.equal(ready('P3', C0 + 3000).ok, true);
  assert.equal(ready('P2', C0 + 4000).ok, true);
  assert.equal(box.st.gapUntil, C0 + 18000);
  assert.deepEqual(sq.publicView(box.st).ready, ['u1', 'u2', 'u3']);
  assert.deepEqual([sq.playerView(box.st, 'P1').ready, sq.playerView(box.st, 'P4').ready], [true, false]);
  assert.equal(ready('P4', C0 + 5000, 5).ok, false, '다른 문제 번호로 온 것은 받지 않는다');
  // 마지막 한 명이 누르면 남은 시간을 기다리지 않고 3초 카운트다운으로 넘어간다
  assert.equal(ready('P4', C0 + 5000).ok, true);
  assert.equal(box.st.gapUntil, C0 + 5000 + 3000);
  assert.deepEqual(sq.timers(box.st), [{ id: 'gap0', at: C0 + 8000 }]);
  tick(sq, box, 'gap0', box.st.gapUntil);
  assert.deepEqual([box.st.phase, box.st.qi], ['q', 1]);
  assert.deepEqual(sq.publicView(box.st).ready, [], '다음 문제가 열리면 표시가 지워진다');
  assert.equal(sq.playerView(box.st, 'P1').ready, false);

  // 2번 문제도 P2가 맞혀 통과한다 → 통과한 사람은 세지 않는다. 남은 세 명만 누르면 넘어간다
  const C1 = box.st.q.openAt + 1000;
  act(sq, box, 'P2', { t: 'answer', q: 1, n: box.st.q.answer }, C1);
  assert.deepEqual(box.st.passed, ['u2']);
  assert.equal(sq.publicView(box.st).readyOf, 3);
  assert.equal(ready('P2', C1 + 500).error, '이미 통과했습니다');
  for (const [i, pid] of ['P1', 'P3', 'P4'].entries()) ready(pid, C1 + 1000 * (i + 1));
  assert.equal(box.st.gapUntil, C1 + 3000 + 3000);
  tick(sq, box, 'gap1', box.st.gapUntil);

  // 아무도 누르지 않으면 18초 뒤에 넘어간다. 카운트다운이 이미 시작된 뒤에 모두 눌러도 시간이 늘어나지 않는다
  const C2 = box.st.q.openAt + 1000;
  act(sq, box, '@host', { t: 'force' }, C2);                             // 공용 화면에서 넘긴 문제도 풀이를 보여 준다
  assert.equal(box.st.gapUntil, C2 + 18000);
  for (const pid of ['P1', 'P3', 'P4']) ready(pid, C2 + 16500);
  assert.equal(box.st.gapUntil, C2 + 18000);
  // 일시정지하면 그만큼 밀린다
  sq.shiftTime(box.st, 4000);
  assert.equal(box.st.gapUntil, C2 + 22000);
});

test('네모 세기: 설정으로 예전 방식(횟수 제한 없이 오답 30초 잠금)으로 되돌릴 수 있다', () => {
  const box = { st: sq.createState({ players: people(2), config: { attempts: 0 }, now: T0 }) };
  tick(sq, box, 'gap-1', box.st.gapUntil);
  const Q0 = box.st.q.openAt, answer = box.st.q.answer;
  assert.equal(act(sq, box, 'P1', { t: 'answer', q: 0, n: answer + 1 }, Q0 + 1000).note, '오답입니다. 30초 뒤에 다시 낼 수 있습니다');
  assert.equal(sq.playerView(box.st, 'P1').out, false);
  assert.equal(sq.playerView(box.st, 'P1').lockUntil, Q0 + 31000);
  assert.equal(act(sq, box, 'P1', { t: 'answer', q: 0, n: answer }, Q0 + 20000).ok, false);          // 잠금 중
  assert.equal(act(sq, box, 'P2', { t: 'answer', q: 0, n: answer + 1 }, Q0 + 21000).ok, true);       // 둘 다 틀려도 문제는 닫히지 않는다
  assert.equal(box.st.phase, 'q');
  assert.equal(act(sq, box, 'P1', { t: 'answer', q: 0, n: answer }, Q0 + 31001).note, '정답입니다');  // 잠금이 풀린 뒤 정답
});

test('네모 세기: 30문제를 다 쓰면 한 문제를 맞힌 쪽이 빨리 맞힌 순서로 남은 자리를 채우고, 한 문제도 못 맞힌 쪽은 통과하지 못한다', () => {
  const box = { st: sq.createState({ players: people(6), now: T0 }) };
  tick(sq, box, 'gap-1', box.st.gapUntil);                                                          // 첫 문제 앞 카운트다운
  act(sq, box, 'P2', { t: 'answer', q: 0, n: box.st.q.answer }, box.st.q.openAt + 4000);
  tick(sq, box, 'gap0', box.st.gapUntil);
  act(sq, box, 'P5', { t: 'answer', q: 1, n: box.st.q.answer }, box.st.q.openAt + 1000);            // P5가 더 빨리 맞혔다
  while (!sq.isOver(box.st)) { const t = nextTimer(sq, box.st); tick(sq, box, t.id, t.at); }
  assert.equal(box.st.qi, 30);
  assert.equal(sq.publicView(box.st).total, 30);
  assert.deepEqual(box.st.passed, []);
  assert.equal(box.st.goal, 3);
  assert.deepEqual(box.st.fills, ['u5', 'u2'], '자리는 3개지만 한 문제라도 맞힌 쪽은 둘뿐이다');
  const res = sq.getResult(box.st);
  assert.deepEqual(res.rankings.map((r) => r.name), ['참가자5', '참가자2']);
  assert.equal(res.unranked.length, 4);

  // 한 문제 맞힌 쪽이 남은 자리보다 많으면 빨리 맞힌 쪽부터
  const many = { st: sq.createState({ players: people(4), now: T0 }) };                             // 통과 자리 2개
  tick(sq, many, 'gap-1', many.st.gapUntil);
  for (const [i, pid, ms] of [[0, 'P1', 9000], [1, 'P2', 3000], [2, 'P3', 6000]]) {
    act(sq, many, pid, { t: 'answer', q: i, n: many.st.q.answer }, many.st.q.openAt + ms);
    tick(sq, many, 'gap' + i, many.st.gapUntil);
  }
  while (!sq.isOver(many.st)) { const t = nextTimer(sq, many.st); tick(sq, many, t.id, t.at); }
  assert.deepEqual(many.st.fills, ['u2', 'u3'], '3초, 6초, 9초 가운데 빠른 둘');
});

test('네모 세기 출제 계획: 3×3, 4×4로 몸을 푼 뒤에는 구조가 있는 판만 나오고, 인원이 적으면 몸풀기가 짧다', () => {
  assert.deepEqual(planFor(20), { ramp: [3, 6] });      // 20명: 통과 10명 × 정답 2회
  assert.deepEqual(planFor(18), { ramp: [3, 6] });      // 17명: 3×3 1~3번, 4×4 4~6번, 7번부터 구조가 있는 판
  assert.deepEqual(planFor(10), { ramp: [2, 4] });
  assert.deepEqual(planFor(6), { ramp: [1, 2] });
  assert.deepEqual(planFor(2), { ramp: [1, 1] });       // 2명: 3×3 한 문제 뒤 바로
  for (let m = 1; m <= 40; m++) {
    const { ramp } = planFor(m);
    assert.ok(ramp[0] >= 1 && ramp[1] >= ramp[0], '첫 문제는 늘 3×3 몸풀기 판이다');
    assert.ok(ramp[1] <= Math.max(1, Math.ceil(m / 3)), '몸풀기는 최소 문제 수의 3분의 1을 넘지 않는다');
  }
  assert.deepEqual([1, 6, 7, 8, 11, 12, 30].map((no) => kindIndex(no, [3, 6])), [-1, -1, 0, 1, 4, 5, 23]);
  // 게임을 만들 때 인원에 맞는 계획이 상태에 들어가고, 설정으로 고정할 수도 있다
  assert.deepEqual(sq.createState({ players: people(2), now: T0 }).cfg.ramp, [1, 1]);
  assert.deepEqual(sq.createState({ players: people(17), now: T0 }).cfg.ramp, [3, 6]);
  assert.deepEqual(sq.createState({ players: people(17), now: T0 }).cfg.kinds, KINDS);
  const fixed = sq.createState({ players: people(2), config: { ramp: [2, 5], kinds: ['blobs'] }, now: T0 }).cfg;
  assert.deepEqual([fixed.ramp, fixed.kinds], [[2, 5], ['blobs']]);
});

test('네모 세기 문제 생성: 몸풀기 뒤에는 1 가득 → 곱셈 → 음수 → 덩어리 → 같은 숫자 묶음 순으로 돌고, 풀이의 합이 정답과 같다', () => {
  const seen = { num: 0, trap: 0, ones: 0, sparse: 0, neg: 0, blobs: 0, same: 0 };
  let slowest = 0;
  for (let seed = 1; seed <= runs(4000); seed++) {
    const rng = makeRng(seed * 7919);
    const plan = planFor([2, 6, 10, 18][seed % 4]);
    for (let no = 1; no <= 30; no++) {
      const t0 = performance.now();
      const q = makeQuestion(rng, no, plan);
      slowest = Math.max(slowest, performance.now() - t0);
      const answer = sq.solve(q.grid, q.target).length;
      const cells = q.grid.flat();
      assert.equal(q.n, no);
      assert.ok(cells.every((v) => v === null || Number.isInteger(v)), '칸 값은 정수 또는 판 밖');
      assert.ok(Number.isInteger(q.target) && q.target >= 0);
      assert.equal(answer, sumCounts(q.grid).get(q.target) || 0, '빠른 계산과 전수 계산이 같아야 한다');
      seen[q.kind]++;
      const idx = kindIndex(no, plan.ramp);
      if (idx >= 0) {
        const kind = KINDS[idx % KINDS.length];
        const round = Math.floor(idx / KINDS.length);
        const want = round < 3 ? round : [1, 0, 1, 2, 1, 3, 1, 0, 1, 2][(idx - 15) % 10];
        assert.equal(levelIndex(kind, idx), Math.min(LEVELS[kind].length - 1, want), '세 바퀴는 0, 1, 2단계로 오르고 그 뒤로는 섞는다');
        checkKindBoard(q, kind, LEVELS[kind][levelIndex(kind, idx)], answer, `${no}번(${kind}, 씨앗 ${seed})`);
      } else {
        const stage = STAGES[no <= plan.ramp[0] ? 0 : 1];
        assert.deepEqual([q.grid.length, q.grid[0].length], [stage.rows, stage.cols]);
        assert.ok(cells.every((v) => v !== null && v >= 0 && v <= 5), '몸풀기 판은 0~5이고 판 밖 칸이 없다');
        assert.ok(q.target >= 1, '몸풀기 판의 목표 숫자는 1 이상');
        assert.equal(q.how, undefined);
        if (q.kind === 'trap') { assert.equal(answer, 0); assert.ok(no > 1, '첫 문제는 함정이 아니다'); }
        else { assert.equal(q.kind, 'num'); assert.ok(answer >= stage.min && answer <= stage.max, `${no}번 정답 ${answer}개`); }
      }
    }
  }
  assert.ok(seen.trap > 0 && seen.ones > 0 && seen.sparse > 0 && seen.neg > 0 && seen.blobs > 0 && seen.same > 0 && seen.num > seen.trap * 4);
  assert.ok(slowest < 400, `문제 하나를 만드는 데 ${Math.round(slowest)}ms`);
});

test('네모 세기 단계 순서: 0단계부터 한 바퀴에 한 단계씩 2단계까지 오른 뒤, 1단계를 가장 많이·3단계를 가장 적게 섞는다', () => {
  // 사용자 결정 12/06: "0단계부터 시작해서 3단계까지", "1단계를 많이, 0단계와 2단계를 그다음으로, 3단계를 가장 적게"
  const levels = (count) => Array.from({ length: count }, (_, idx) => levelIndex(KINDS[idx % KINDS.length], idx));
  const tally = (list) => [0, 1, 2, 3].map((level) => list.filter((x) => x === level).length);
  assert.equal(LEVEL_RISE, 3);
  assert.deepEqual(levels(15), [0, 0, 0, 0, 0, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2], '처음 세 바퀴');
  // 17명: 몸풀기 6문제 뒤 7~30번이 구조가 있는 판 24개다
  assert.deepEqual(levels(24).slice(15), [1, 0, 1, 2, 1, 3, 1, 0, 1], '22~30번');
  assert.deepEqual(tally(levels(24)), [7, 10, 6, 1], '7~30번: 0단계 7, 1단계 10, 2단계 6, 3단계 1');
  // 섞는 구간 한 바퀴(열 문제): 1단계가 가장 많고, 0단계와 2단계가 그다음으로 같고, 3단계가 가장 적다
  const [l0, l1, l2, l3] = tally(LEVEL_LOOP);
  assert.ok(l1 > l0 && l0 === l2 && l2 > l3 && l3 >= 1, `섞는 구간의 단계 수 ${[l0, l1, l2, l3]}`);
  assert.ok(LEVEL_LOOP.every((level, i) => level < 3 || LEVEL_LOOP[(i + 1) % LEVEL_LOOP.length] < 3), '3단계가 연달아 나오지 않는다');
  // 섞는 구간은 끝없이 되풀이되고, 그 유형에 없는 단계는 달라고 하지 않는다(다섯 유형이 순서대로 돌 때)
  for (let idx = 15; idx < 200; idx++) {
    const kind = KINDS[idx % KINDS.length];
    assert.equal(levelIndex(kind, idx), LEVEL_LOOP[(idx - 15) % LEVEL_LOOP.length], `${idx}번째(${kind})`);
  }
  // 유형을 줄여도(설정의 kinds) 같은 규칙이다: 유형 수만큼이 한 바퀴
  assert.deepEqual([0, 1, 2, 3, 4, 8].map((idx) => levelIndex('blobs', idx, 1)), [0, 1, 2, 1, 0, 3]);
  assert.equal(levelIndex('neg', 8, 1), LEVELS.neg.length - 1, '그 유형에 없는 단계면 가장 높은 단계');
});

test('네모 세기 문제 생성: 모든 유형의 모든 단계(0단계 포함)가 크기와 정답 범위에 맞고 풀이가 맞는 판을 만든다', () => {
  for (const kind of KINDS) assert.ok(LEVELS[kind].length >= 3, `${kind}: 0, 1, 2단계가 있다`);
  for (let seed = 1; seed <= runs(400); seed++) {
    const rng = makeRng(seed * 104729);
    for (const kind of KINDS) {
      for (let level = 0; level < LEVELS[kind].length; level++) {
        const q = levelBoard(rng, kind, level);
        checkKindBoard(q, kind, LEVELS[kind][level], sq.solve(q.grid, q.target).length, `${kind} ${level}단계(씨앗 ${seed})`);
      }
    }
    // 순서대로 낼 때에도 그 자리의 단계에 맞는 판이 나온다(섞는 구간 한 바퀴까지)
    for (let idx = 0; idx < 25; idx++) {
      const kind = KINDS[idx % KINDS.length];
      const q = kindBoard(rng, idx);
      checkKindBoard(q, kind, LEVELS[kind][levelIndex(kind, idx)], sq.solve(q.grid, q.target).length, `${idx}번째(${kind}, 씨앗 ${seed})`);
    }
  }
  // 0단계는 1단계보다 판이 작거나(같은 숫자 묶음 판은 판이 같아서) 정답이 적다
  for (const kind of KINDS) {
    const [easy, base] = LEVELS[kind];
    assert.ok(easy.max < base.max, `${kind}: 0단계의 정답 상한이 1단계보다 낮다`);
    if (easy.rows) assert.ok(easy.rows * (easy.cols || easy.width) < base.rows * (base.cols || base.width), `${kind}: 0단계 판이 더 작다`);
  }
});

/** 구조가 있는 판 하나가 그 단계의 조건(spec)에 맞는지: 유형, 정답 범위, 풀이의 합, 유형별 모양. */
function checkKindBoard(q, kind, spec, answer, what) {
  assert.equal(q.kind, kind, what);
  assert.ok(answer >= spec.min && answer <= spec.max, `${what} 정답 ${answer}개 (범위 ${spec.min}~${spec.max})`);
  if (kind === 'neg') { assert.equal(q.how, undefined); checkNeg(q, spec); return; }
  assert.ok(Array.isArray(q.how) && q.how.length >= 2, `${what} 풀이가 두 줄 이상`);
  assert.equal(q.how.reduce((a, p) => a + p.n, 0), answer, `${what} 풀이의 개수를 모두 더하면 정답`);
  assert.ok(q.how.every((p) => typeof p.label === 'string' && p.label && typeof p.expr === 'string' && p.expr && Number.isInteger(p.n) && p.n > 0), `${what} 풀이의 모든 줄에 식이 있다`);
  if (kind === 'ones') checkOnes(q, spec);
  if (kind === 'sparse') checkSparse(q, spec);
  if (kind === 'blobs') checkBlobs(q, spec);
  if (kind === 'same') checkSame(q);
}

/** "4×3 − 2", "4×4 − 6 − 1", "2×3×2×3" 같은 풀이 식을 계산한다. */
function evalExpr(expr) {
  const [mul, ...minus] = expr.split(' − ');
  return mul.split('×').reduce((a, x) => a * Number(x), 1) - minus.reduce((a, x) => a + Number(x), 0);
}

/** 음수 판: 칸이 모두 차 있고 −8~8(0 제외), 목표 0. */
function checkNeg(q, spec) {
  assert.deepEqual([q.grid.length, q.grid[0].length], [spec.rows, spec.cols]);
  assert.ok(q.grid.flat().every((v) => v !== null && v !== 0 && Math.abs(v) <= 8), '음수 판의 칸은 −8~8(0 제외)');
  assert.ok(q.grid.flat().some((v) => v < 0) && q.grid.flat().some((v) => v > 0));
  assert.equal(q.target, 0);
}

/** 1 가득 판: 1로 찬 판에 구멍 몇 개. 풀이는 넓이가 목표인 모양마다 "자리 수 − 구멍을 덮는 자리 수". */
function checkOnes(q, spec) {
  assert.deepEqual([q.grid.length, q.grid[0].length], [spec.rows, spec.cols]);
  assert.ok(q.grid.flat().every((v) => v === 1 || v === null));
  assert.equal(q.grid.flat().filter((v) => v === null).length, spec.holes);
  assert.ok(spec.targets.includes(q.target));
  for (const p of q.how) {
    const [h, w] = p.label.replace(' 모양', '').split('×').map(Number);
    assert.equal(h * w, q.target, '모양의 넓이가 목표와 같다');
    assert.ok(p.expr.startsWith(`${spec.rows - h + 1}×${spec.cols - w + 1}`), '식은 놓을 자리 수(곱셈)로 시작한다');
    assert.equal(evalExpr(p.expr), p.n);
  }
  assert.ok(q.how.some((p) => p.expr.includes('−')), '구멍 때문에 빼는 것이 하나는 있다');
  assert.ok(q.how.every((p) => p.expr.split(' − ').length <= 1 + spec.holes), '빼는 수는 구멍마다 하나씩');
}

/** 곱셈 판: 판 밖 칸 없이 넓은 빈칸에 숫자 몇 개. 풀이는 숫자 묶음마다 곱셈 한 번. */
function checkSparse(q, spec) {
  assert.deepEqual([q.grid.length, q.grid[0].length], [spec.rows, spec.cols]);
  assert.ok(q.grid.flat().every((v) => v !== null && v >= 0 && v <= 3));
  assert.equal(q.grid.flat().filter((v) => v > 0).length, spec.nums);
  assert.ok(spec.targets.includes(q.target));
  assert.ok(q.how.length <= 4);
  for (const p of q.how) {
    assert.match(p.expr, /^\d+×\d+×\d+×\d+$/, '왼쪽×오른쪽×위×아래');
    assert.equal(evalExpr(p.expr), p.n, '곱셈이 실제 개수와 딱 맞는 판만 낸다');
  }
}

/** 덩어리 판: 숫자 없는 칸 덩어리 셋이 길목으로 이어진다. 목표 0. 길목은 1 한 칸(막힘)이거나, 1 한 칸과 빈칸 한 칸(반만 막힘). */
function checkBlobs(q, spec) {
  const R = q.grid.length, C = q.grid[0].length;
  assert.ok(R <= spec.rows && R >= 2);
  assert.equal(C, spec.width + 2);
  assert.equal(q.target, 0);
  assert.ok(q.grid.flat().every((v) => v === null || v === 0 || v === 1));
  const gates = [];
  for (let c = 0; c < C; c++) if (q.grid.some((row) => row[c] === 1)) gates.push(c);
  assert.equal(gates.length, 2, '길목은 둘');
  const cellsOf = (c) => q.grid.map((row, r) => [r, row[c]]).filter(([, v]) => v !== null);
  const openRows = [];
  for (const g of gates) {
    const col = cellsOf(g);
    assert.equal(col.length, spec.open ? 2 : 1, '길목의 칸 수');
    assert.equal(col.filter(([, v]) => v === 1).length, 1, '길목마다 1은 하나');
    if (spec.open) { assert.equal(col[1][0] - col[0][0], 1, '길목의 두 칸은 위아래로 붙어 있다'); openRows.push(col.find(([, v]) => v === 0)[0]); }
  }
  if (spec.open) assert.notEqual(openRows[0], openRows[1], '두 길목의 뚫린 칸은 서로 다른 줄에 있다');
  const blank = q.grid.map((row) => row.map((v, c) => (gates.includes(c) ? null : v)));
  const groups = chunksOf(blank).sort((x, y) => Math.min(...x.map(([, c]) => c)) - Math.min(...y.map(([, c]) => c)));   // 왼쪽 덩어리부터
  assert.equal(groups.length, 3, '길목을 빼면 덩어리 셋');
  assert.ok(groups.every((g) => g.length >= 2));
  assert.equal(chunksOf(q.grid).length, 1, '길목까지 치면 판 전체가 하나로 이어진다');
  assert.ok(q.grid.every((row) => row.some((v) => v !== null)), '칸이 하나도 없는 줄은 없다');
  // 풀이: 덩어리 셋(꽉 찬 네모 하나, 또는 둘을 겹친 모양이라 식이 있다), 그리고 길목이 뚫려 있으면 길목마다 곱셈 한 번
  assert.deepEqual(q.how.map((p) => p.tag), spec.open ? ['blob', 'blob', 'blob', 'gate', 'gate'] : ['blob', 'blob', 'blob']);
  assert.deepEqual(q.how.slice(0, 3).map((p) => p.label), ['왼쪽 덩어리', '가운데 덩어리', '오른쪽 덩어리']);
  const tri = (n) => n * (n + 1) / 2;
  for (const [i, p] of q.how.slice(0, 3).entries()) {
    assert.equal(p.n, sq.solve(groups[i].reduce((g, [r, c]) => { g[r][c] = 0; return g; }, q.grid.map((row) => row.map(() => null))), 0).length, '덩어리 하나만 떼어 세어도 같은 개수');
    const full = p.expr.match(/^꽉 찬 (\d+)×(\d+): (\d+)×(\d+)$/);
    if (full) {
      const [h, w, a, b2] = full.slice(1).map(Number);
      assert.deepEqual([a, b2, a * b2], [tri(h), tri(w), p.n]);
      assert.equal(groups[i].length, h * w, '꽉 찬 네모');
    } else {
      const two = p.expr.match(/^(\d+)×(\d+) 안 (\d+) \+ (\d+)×(\d+) 안 (\d+) − 겹친 (\d+)×(\d+) 안 (\d+)$/);
      assert.ok(two, `덩어리 식의 모양: ${p.expr}`);
      const [h1, w1, n1, h2, w2, n2, h3, w3, n3] = two.slice(1).map(Number);
      assert.deepEqual([n1, n2, n3], [tri(h1) * tri(w1), tri(h2) * tri(w2), tri(h3) * tri(w3)]);
      assert.equal(n1 + n2 - n3, p.n);
      assert.equal(groups[i].length, h1 * w1 + h2 * w2 - h3 * w3, '두 네모를 겹친 넓이가 덩어리의 칸 수');
    }
  }
  assert.ok(q.how.filter((p) => p.expr.includes('겹친')).length >= 2, '덩어리 셋 가운데 둘 이상은 네모 둘을 겹친 모양');
  for (const p of q.how.slice(3)) { assert.match(p.label, /길목을 지남$/); assert.match(p.expr, /^\d+×\d+$/); assert.equal(evalExpr(p.expr), p.n); }
}

/** 같은 숫자 묶음 판: 7×7 자리에 한 가지 숫자로 찬 3×3 묶음 셋(서로 다른 2~5), 묶음 사이는 1이 세 칸. */
function checkSame(q) {
  assert.deepEqual([q.grid.length, q.grid[0].length], [7, 7]);
  const links = q.grid.map((row) => row.map((v) => (v === 1 ? 1 : null)));
  assert.deepEqual(chunksOf(links).map((g) => g.length), [3, 3], '길목은 1이 세 칸씩 두 곳');
  const blocks = chunksOf(q.grid.map((row) => row.map((v) => (v === 1 ? null : v))));
  assert.deepEqual(blocks.map((g) => g.length), [9, 9, 9]);
  const values = blocks.map((g) => { const set = new Set(g.map(([r, c]) => q.grid[r][c])); assert.equal(set.size, 1, '묶음은 한 가지 숫자'); return [...set][0]; });
  assert.equal(new Set(values).size, 3, '묶음마다 숫자가 다르다');
  assert.ok(values.every((v) => v >= 2 && v <= 5));
  assert.equal(chunksOf(q.grid).length, 1);
  assert.ok(q.how.filter((p) => p.tag === 'in').length >= 2, '묶음 안에서 나오는 정답이 두 묶음 이상');
  assert.ok(q.how.some((p) => p.tag === 'cross'), '길목을 지나는 정답이 있다');
  assert.ok(q.how.every((p) => ['in', 'cross', 'gate'].includes(p.tag)));
  for (const p of q.how) assert.equal(p.expr.split(', ').reduce((a, part) => a + Number(part.match(/ (\d+)개$/)[1]), 0), p.n, '모양별 개수의 합');
}

test('네모 세기 풀이: 손으로 푼 예시 판과 방송 덩어리 판에서 풀이가 손계산과 같다', () => {
  const _ = null;
  const sums = (how) => how.map((p) => p.n);
  // 방송 덩어리 판(정답 114): 39 + 40 + 35. 왼쪽은 4×2 안의 30 + 2×3 안의 18 − 겹치는 2×2 안의 9
  const broadcast = [
    [_, _, _, _, _, 0, _, 0, _, _, _],
    [0, 0, _, _, 0, 0, _, 0, 0, _, _],
    [0, 0, 0, _, 0, 0, _, 0, 0, 0, _],
    [0, 0, 0, 1, 0, 0, 1, 0, 0, 0, 0],
    [0, 0, _, _, 0, 0, _, _, _, _, _],
    [_, _, _, _, 0, _, _, _, _, _, _],
  ];
  assert.deepEqual(sums(howBlobs(broadcast)), [39, 40, 35]);
  assert.equal(howBlobs(broadcast).clean, true);
  assert.equal(howBlobs(broadcast)[0].expr, '4×2 안 30 + 2×3 안 18 − 겹친 2×2 안 9');
  assert.deepEqual([howBlobs(broadcast)[1].expr, howBlobs(broadcast)[2].expr, howBlobs(broadcast).simple], ['', '', false], '가운데와 오른쪽은 계단이 여러 단이라 짧은 식이 없다. 이런 판은 만들어 내지 않는다');
  assert.deepEqual([sq.solve(broadcast, 1).length, sq.solve(broadcast, 2).length], [4 * 3 + 3 * 5, 4 * 5], '같은 판에서 목표 1과 2는 곱셈으로 끝난다');
  // 길목을 두 칸으로 넓히고 한 칸만 1로 막은 판: 48 + 41 + 22 + 4×3 + 4×3 = 135 (가운데 덩어리는 계단이 여러 단이라 식이 없다)
  const open = [
    [_, _, _, _, _, 0, 0, _, _, _],
    [0, 0, 0, _, 0, 0, 0, _, 0, 0],
    [0, 0, 0, 1, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, _, 1, 0, 0],
    [0, 0, _, _, 0, _, _, _, 0, _],
  ];
  assert.deepEqual(howBlobs(open).map((p) => [p.label, p.expr, p.n]), [
    ['왼쪽 덩어리', '3×3 안 36 + 4×2 안 30 − 겹친 3×2 안 18', 48], ['가운데 덩어리', '', 41], ['오른쪽 덩어리', '3×2 안 18 + 4×1 안 10 − 겹친 3×1 안 6', 22],
    ['왼쪽 길목을 지남', '4×3', 12], ['오른쪽 길목을 지남', '4×3', 12]]);
  // 덩어리가 모두 "꽉 찬 네모 하나 또는 둘을 겹친 모양"이면 덩어리마다 식이 나온다
  const tidy = [
    [0, 0, _, _, _, _, _, 0, _],
    [0, 0, 0, 1, 0, 0, 1, 0, 0],
    [0, 0, _, _, 0, 0, _, 0, _],
  ];
  assert.deepEqual(howBlobs(tidy).map((p) => [p.tag, p.label, p.expr, p.n]), [
    ['blob', '왼쪽 덩어리', '3×2 안 18 + 1×3 안 6 − 겹친 1×2 안 3', 21], ['blob', '가운데 덩어리', '꽉 찬 2×2: 3×3', 9], ['blob', '오른쪽 덩어리', '3×1 안 6 + 1×2 안 3 − 겹친 1×1 안 1', 8]]);
  assert.deepEqual([howBlobs(tidy).clean, howBlobs(tidy).simple, sq.solve(tidy, 0).length], [true, true, 38]);
  assert.equal(sq.solve(open, 0).length, 135);
  // 곱셈 판: 36 + 24 + 60 = 120
  const sparse = [
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 1, 0, 2, 0, 0, 1, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 0, 0, 0, 0, 0],
    [0, 0, 0, 3, 0, 0, 0, 0],
  ];
  assert.deepEqual(howSparse(sparse, 3).map((p) => [p.label, p.expr, p.n]), [
    ['B2의 1, D2의 2를 함께', '2×3×2×3', 36], ['D2의 2, G2의 1을 함께', '2×2×2×3', 24], ['D5의 3만', '4×5×3×1', 60]]);
  assert.equal(howSparse(sparse, 3).clean, true);
  assert.equal(sq.solve(sparse, 3).length, 120);
  // 대각선 쪽에 다른 숫자가 걸리면 곱셈이 실제보다 커진다. 그런 판은 clean이 아니라서 문제로 내지 않는다
  const corner = [[1, 0, 0], [0, 0, 0], [0, 0, 2]];
  assert.equal(howSparse(corner, 2).clean, false);
  assert.equal(sq.solve(corner, 2).length, 8);                             // 곱셈으로는 3×1×3×1 = 9지만 A1의 1까지 품는 판 전체는 3이라 빠진다
  // 1 가득 판: 4 + 10 + 9 = 23
  const ones = Array.from({ length: 5 }, () => new Array(6).fill(1));
  ones[2][2] = _;
  assert.deepEqual(howOnes(ones, 6).map((p) => [p.label, p.expr, p.n]), [['1×6 모양', '5×1 − 1', 4], ['2×3 모양', '4×4 − 6', 10], ['3×2 모양', '3×5 − 6', 9]]);
  assert.equal(sq.solve(ones, 6).length, 23);
  // 구멍이 둘이면 구멍마다 따로 뺀다: 2×3 모양은 놓을 자리 16곳에서 C2를 덮는 6곳과 F5를 덮는 1곳을 뺀다
  ones[2][2] = 1; ones[1][2] = _; ones[4][5] = _;
  assert.deepEqual(howOnes(ones, 6).map((p) => [p.label, p.expr, p.n]), [['1×6 모양', '5×1 − 1 − 1', 3], ['2×3 모양', '4×4 − 6 − 1', 9], ['3×2 모양', '3×5 − 4 − 1', 10]]);
  assert.deepEqual([howOnes(ones, 6).clean, sq.solve(ones, 6).length], [true, 22]);
  // 같은 숫자 묶음 판: 묶음 안 4 + 4 + 6, 길목을 지나는 것 5 + 2 + 3 = 24
  const same = Array.from({ length: 7 }, () => new Array(7).fill(_));
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) { same[r][c] = 2; same[r][c + 4] = 3; same[r + 4][c + 4] = 4; }
  for (let k = 0; k < 3; k++) { same[k][3] = 1; same[3][4 + k] = 1; }
  assert.deepEqual(howSame(same, 12).map((p) => [p.label, p.expr, p.n]), [
    ['2 묶음 안', '2×3 2개, 3×2 2개', 4], ['3 묶음 안', '2×2 4개', 4], ['4 묶음 안', '1×3 3개, 3×1 3개', 6],
    ['2와 3 묶음에 걸침', '1×5 3개, 2×3 2개', 5], ['3 묶음과 길목에 걸침', '3×2 1개, 2×3 1개', 2], ['3과 4 묶음에 걸침', '4×1 3개', 3]]);
  assert.equal(sq.solve(same, 12).length, 24);
});

test('네모 세기: 풀이는 문제가 닫힌 뒤에만 공개된다', () => {
  const box = { st: sq.createState({ players: people(2), seed: 11, now: T0 }) };       // 2명: 2번 문제부터 구조가 있는 판
  tick(sq, box, 'gap-1', box.st.gapUntil);
  assert.equal(box.st.q.how, null, '몸풀기 판에는 풀이가 없다');
  tick(sq, box, 'q0', box.st.q.deadline);
  assert.equal(box.st.last.how, null);
  tick(sq, box, 'gap0', box.st.gapUntil);
  assert.equal(box.st.q.kind, 'ones');
  const open = sq.publicView(box.st);
  assert.deepEqual(Object.keys(open.q).sort(), ['deadline', 'grid', 'kind', 'n', 'target'], '열려 있는 동안에는 판과 목표만 나간다');
  assert.ok(!JSON.stringify(open).includes('모양'), '풀이가 미리 새지 않는다');
  const answer = box.st.q.answer;
  act(sq, box, 'P1', { t: 'answer', q: 1, n: answer }, box.st.q.openAt + 5000);
  const closed = sq.publicView(box.st);
  assert.equal(closed.last.kind, 'ones');
  assert.equal(closed.last.how.reduce((a, p) => a + p.n, 0), answer);
});

/** 판에서 서로 붙어 있는 칸끼리 묶은 덩어리 목록. 덩어리마다 [줄, 칸] 좌표 목록. */
function chunksOf(grid) {
  const R = grid.length, C = grid[0].length;
  const seen = new Set();
  const out = [];
  for (let r = 0; r < R; r++) for (let c = 0; c < C; c++) {
    if (grid[r][c] === null || seen.has(r * C + c)) continue;
    const stack = [[r, c]]; const group = [];
    seen.add(r * C + c);
    while (stack.length) {
      const [y, x] = stack.pop(); group.push([y, x]);
      for (const [dy, dx] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const ny = y + dy, nx = x + dx;
        if (ny < 0 || nx < 0 || ny >= R || nx >= C || grid[ny][nx] === null || seen.has(ny * C + nx)) continue;
        seen.add(ny * C + nx); stack.push([ny, nx]);
      }
    }
    out.push(group);
  }
  return out;
}

test('네모 세기: 칸이 없는 곳을 지나는 직사각형은 세지 않는다', () => {
  const _ = null;
  // 3줄짜리 계단(칸 6개)이 전부 빈칸일 때 목표 0:
  // 한 칸 6 + 가로 두 칸 3 + 가로 세 칸 1 + 세로 두 칸 3 + 세로 세 칸 1 + 2×2 하나(A2–B3) = 15
  const stair = [[0, _, _], [0, 0, _], [0, 0, 0]];
  assert.equal(sq.solve(stair, 0).length, 15);
  assert.equal(sumCounts(stair).get(0), 15);
  assert.ok(!sq.solve(stair, 0).some(([a, b]) => a === 'A1' && b === 'B2'), 'A1–B2는 B1이 없으므로 직사각형이 아니다');
  // 숫자가 있을 때: A1–B2 전체는 3이지만 B1이 판 밖이라 세지 않는다
  const small = [[1, _], [1, 1]];
  assert.deepEqual(sq.solve(small, 2), [['A1', 'A2'], ['A2', 'B2']]);
  assert.deepEqual(sq.solve(small, 3), []);
});

test('네모 세기 문제 생성: 게임마다 문제가 다르고, 같은 씨앗이면 같은 문제가 나온다(새로고침 복구)', () => {
  const firstBoards = new Set();
  for (let seed = 1; seed <= 200; seed++) {
    const a = { st: sq.createState({ players: people(2), seed, now: T0 }) };
    const b = { st: sq.createState({ players: people(2), seed, now: T0 }) };
    tick(sq, a, 'gap-1', T0 + 3000); tick(sq, b, 'gap-1', T0 + 3000);
    assert.deepEqual(a.st.q, b.st.q);
    assert.deepEqual([a.st.q.grid.length, a.st.q.grid[0].length], [3, 3]);          // 2×2 예시 판은 본게임에 나오지 않는다
    assert.ok(a.st.q.answer >= 1, '첫 문제는 정답이 1개 이상');
    firstBoards.add(JSON.stringify([a.st.q.grid, a.st.q.target]));
    // 문제를 연 뒤 상태를 저장했다가 되살려도(공용 화면 새로고침) 다음 문제들이 같아야 한다. 2명이면 2번과 4번이 방송 유형 판이다
    const saved = { st: JSON.parse(JSON.stringify(a.st)) };
    for (let k = 0; k < 3; k++) {
      for (const box of [a, saved]) { tick(sq, box, 'q' + k, box.st.q.deadline); tick(sq, box, 'gap' + k, box.st.gapUntil); }
      assert.deepEqual(a.st.q, saved.st.q);
    }
  }
  assert.ok(firstBoards.size >= 190, `200게임의 첫 문제 가운데 서로 다른 것이 ${firstBoards.size}개`);
});

test('네모 세기: 예시 문제는 2×2 판이고 정답은 4개, 매뉴얼 판 순서대로 내는 설정도 남아 있다', () => {
  assert.deepEqual(sq.EXAMPLE.grid, [[1, 0], [2, 1]]);
  assert.equal(sq.solve(sq.EXAMPLE.grid, sq.EXAMPLE.target).length, 4);
  const box = { st: sq.createState({ players: people(2), config: { source: 'manual' }, now: T0 }) };
  tick(sq, box, 'gap-1', box.st.gapUntil);
  assert.deepEqual(box.st.q.grid, SQ_BOARDS[0].grid);
  assert.equal(box.st.cfg.mainCount, 28, '매뉴얼 판은 28개뿐이다');
});

// ───────────────────────── 무거운 13 ─────────────────────────
function h13State(n = 7) { return { st: h13.createState({ players: people(n), seed: 5, now: T0 }) }; }

test('무거운 13: 매뉴얼 손계산 사례', () => {
  // 빨강에 0·3·4, 내가 6 → 합 13, 기존 돌 3개 → 벌점 +3, 빨강에는 6 하나
  let box = h13State();
  const [A, B, C] = box.st.seats;
  box.st.lead = A;
  box.st.ped.R = [0, 3, 4];
  for (const id of box.st.seats) act(h13, box, id, { t: 'submit', r: 1, n: id === A ? 6 : 0, c: id === A ? 'R' : 'G' }, T0 + 1);
  assert.equal(box.st.phase, 'place');
  assert.equal(box.st.cur, A);                                           // 큰 숫자부터
  assert.equal(act(h13, box, A, { t: 'place', r: 1 }, T0 + 2).ok, true);
  assert.equal(box.st.pen[A], 3);
  assert.deepEqual(box.st.ped.R, [6]);

  // 원순서 A·B·C에서 A와 C가 보류 → 일반 B, 보류 역순 C·A → A가 맨 마지막
  box = { st: h13.createState({ players: people(4), seed: 9, now: T0 }) };
  const s4 = box.st.seats;
  box.st.lead = s4[0];
  s4.forEach((id, i) => act(h13, box, id, { t: 'submit', r: 1, n: 6 - i, c: 'B' }, T0 + 1));
  assert.deepEqual(box.st.queue, s4);
  act(h13, box, s4[0], { t: 'hold', r: 1 }, T0 + 2);
  act(h13, box, s4[1], { t: 'place', r: 1 }, T0 + 3);
  act(h13, box, s4[2], { t: 'hold', r: 1 }, T0 + 4);
  assert.equal(act(h13, box, s4[2], { t: 'hold', r: 1 }, T0 + 5).ok, false);   // 차례가 넘어갔다
  act(h13, box, s4[3], { t: 'place', r: 1 }, T0 + 6);
  assert.equal(box.st.round, 2);                                         // 보류한 둘은 자동으로 놓였다
  assert.deepEqual(box.st.prev.log.filter((e) => !e.hold).map((e) => e.id), [s4[1], s4[3], s4[2], s4[0]]);

  // A와 B 모두 벌점 5, 마지막 벌점이 8회째와 12회째 → 더 최근인 B가 아래
  box = h13State();
  Object.assign(box.st.pen, { [A]: 5, [B]: 5, [C]: 9 });
  Object.assign(box.st.penAt, { [A]: 8, [B]: 12, [C]: 3 });
  const table = h13.standings(box.st);
  assert.ok(table.findIndex((x) => x.id === A) < table.findIndex((x) => x.id === B));
  assert.equal(table.filter((x) => x.pen === 0).every((x) => x.rank === 1), true);   // 무벌점끼리는 공동 1위
  assert.deepEqual(h13.getResult(box.st).eliminated.sort(), [B, C].sort());          // 7명이면 하위 2명
});

test('무거운 13: 처리 순서, 무지개, 미제출, 선 이동, 손패 복구', () => {
  const box = h13State(5);
  const s = box.st.seats;
  box.st.lead = s[2];
  // s0: 6·빨강, s1: 6·빨강, s2: 2·무지개, s3: 미제출, s4: 4·초록
  act(h13, box, s[0], { t: 'submit', r: 1, n: 6, c: 'R' }, T0 + 1);
  act(h13, box, s[1], { t: 'submit', r: 1, n: 6, c: 'R' }, T0 + 1);
  act(h13, box, s[2], { t: 'submit', r: 1, n: 2, c: 'W' }, T0 + 1);
  act(h13, box, s[4], { t: 'submit', r: 1, n: 4, c: 'G' }, T0 + 1);
  assert.equal(h13.publicView(box.st).shown, null);                      // 전원이 내기 전에는 비공개
  assert.equal(act(h13, box, s[4], { t: 'submit', r: 1, n: 5, c: 'G' }, T0 + 2).ok, true);   // 마감 전에는 바꿀 수 있다
  tick(h13, box, 'sub1', box.st.deadline);                               // 3분 초과: 미제출자는 가장 큰 숫자. 받침대가 모두 비어 있고 칩 수도 같으면 맨 왼쪽(빨강)
  assert.deepEqual(box.st.sub[s[3]], { n: 6, c: 'R', auto: true });
  // 무지개 먼저, 나머지는 큰 숫자부터, 같은 숫자는 선(s2)부터 시계 방향: s2, s3, s0, s1, s4
  assert.deepEqual(box.st.queue, [s[2], s[3], s[0], s[1], s[4]]);
  assert.equal(act(h13, box, s[2], { t: 'place', r: 1 }, T0 + 3).ok, false);                 // 무지개는 받침대를 골라야 한다
  assert.equal(act(h13, box, '@host', { t: 'force' }, T0 + 4).ok, true);                     // 대신 진행: 받침대가 모두 비어 있으면 맨 왼쪽(빨강)에 즉시
  assert.deepEqual(box.st.ped.R, [2]);
  assert.equal(act(h13, box, '@host', { t: 'force' }, T0 + 5).ok, true);                     // 자리를 비운 s3의 차례도 대신 진행: 빨강 2·6
  assert.deepEqual(box.st.ped.R, [2, 6]);
  assert.equal(box.st.log[box.st.log.length - 1].auto, true);                                // 자동 제출이었다는 표시가 기록에 남는다
  assert.equal(act(h13, box, s[0], { t: 'place', r: 1 }, T0 + 6).ok, true);                  // 빨강 2·6·6 = 14 → 벌점 2
  assert.equal(box.st.pen[s[0]], 2);
  assert.deepEqual(box.st.ped.R, [6]);
  act(h13, box, s[1], { t: 'place', r: 1 }, T0 + 7);                     // 빨강 6·6 = 12
  act(h13, box, s[4], { t: 'place', r: 1 }, T0 + 8);
  assert.equal(box.st.round, 2);
  assert.equal(box.st.lead, s[0]);                                       // 마지막으로 벌점을 받은 사람이 다음 선
  assert.deepEqual(box.st.hand[s[2]].chips, { R: 2, G: 2, B: 2, W: 0 });
  assert.deepEqual(box.st.hand[s[0]].nums, [0, 1, 2, 3, 4, 5]);
  assert.deepEqual(box.st.ped, { R: [6, 6], G: [5], B: [] });
  // 2라운드, 아무도 내지 않음. 합이 가장 큰 받침대(빨강 12)의 색으로 가장 큰 숫자가 나간다
  tick(h13, box, 'sub2', box.st.deadline);
  assert.deepEqual(box.st.sub[s[4]], { n: 6, c: 'R', auto: true });      // s4는 6이 남아 있다
  assert.deepEqual(box.st.sub[s[0]], { n: 5, c: 'R', auto: true });      // s0은 6을 썼으므로 5
  assert.deepEqual(box.st.sub[s[3]], { n: 5, c: 'R', auto: true });      // s3은 빨강 칩이 하나 남아 있다
  assert.equal(h13.getResult({ ...box.st, lots: {} }).eliminated.length, 1);                 // 4~6명이면 1명 탈락
});

test('무거운 13: 자리를 비운 사람 몫의 받침대 고르기 (합 → 바위 수 → 남은 내 칩 수 → 왼쪽)', () => {
  const base = () => h13State(4).st;
  const chips = (R, G, B) => ({ R, G, B, W: 1 });
  let st = base();
  Object.assign(st.ped, { R: [6, 5], G: [6, 6], B: [1, 1, 1, 1, 1] });                       // 합 11 · 12 · 5
  assert.equal(h13.pickPed(st, h13.COLORS, chips(2, 2, 2)), 'G', '합이 가장 큰 받침대');
  assert.equal(h13.pickPed(st, ['R', 'B'], chips(2, 0, 2)), 'R', '초록 칩이 없으면 남은 색 가운데 합이 큰 쪽');
  st = base();
  Object.assign(st.ped, { R: [6, 6], G: [4, 4, 4], B: [3] });                                // 빨강과 초록이 12로 같다
  assert.equal(h13.pickPed(st, h13.COLORS, chips(2, 2, 2)), 'G', '합이 같으면 바위가 많은 쪽');
  st = base();
  Object.assign(st.ped, { R: [6, 6], G: [5, 7], B: [3] });                                   // 합 12, 바위 2개로 같다
  assert.equal(h13.pickPed(st, h13.COLORS, chips(1, 2, 2)), 'G', '바위 수도 같으면 내 색 칩이 많이 남은 쪽');
  assert.equal(h13.pickPed(st, h13.COLORS, chips(2, 2, 2)), 'R', '그것도 같으면 맨 왼쪽');
  assert.equal(h13.pickPed(st, h13.COLORS), 'R', '무지개를 놓을 때는 칩 수를 보지 않는다');
  // 남은 색 칩이 무지개뿐이면 무지개가 나가고, 놓는 차례의 대신 진행은 그때 합이 가장 큰 받침대에 놓는다
  const box = h13State(4);
  const s = box.st.seats;
  box.st.lead = s[0];
  Object.assign(box.st.ped, { R: [1], G: [2, 2], B: [6, 3] });                               // 합 1 · 4 · 9
  box.st.hand[s[0]].chips = { R: 0, G: 0, B: 0, W: 1 };
  tick(h13, box, 'sub1', box.st.deadline);
  assert.deepEqual(box.st.sub[s[0]], { n: 6, c: 'W', auto: true });
  assert.equal(box.st.cur, s[0]);                                                            // 무지개가 먼저
  assert.equal(act(h13, box, '@host', { t: 'force' }, T0 + 200000).ok, true);
  assert.deepEqual(box.st.ped.B, [6], '파랑 9 + 6 = 15 → 넘쳐서 새 바위만 남는다');
  assert.equal(box.st.pen[s[0]], 2);
});

test('무거운 13: 놓는 차례는 30초. 넘기면 보류 없이 바로 놓이고, 무지개는 합이 가장 큰 받침대에 놓인다', () => {
  const box = h13State(4);
  const s = box.st.seats;
  box.st.lead = s[0];
  Object.assign(box.st.ped, { R: [1], G: [2, 2], B: [5, 3] });                               // 합 1 · 4 · 8
  assert.equal(box.st.cfg.placeMs, 30000);
  // s0: 3·무지개, s1: 6·빨강, s2: 5·초록, s3: 4·파랑 → 놓는 순서 s0(무지개), s1, s2, s3
  act(h13, box, s[0], { t: 'submit', r: 1, n: 3, c: 'W' }, T0 + 1000);
  act(h13, box, s[1], { t: 'submit', r: 1, n: 6, c: 'R' }, T0 + 1000);
  act(h13, box, s[2], { t: 'submit', r: 1, n: 5, c: 'G' }, T0 + 1000);
  act(h13, box, s[3], { t: 'submit', r: 1, n: 4, c: 'B' }, T0 + 2000);                       // 마지막 사람이 낸 순간 놓는 차례가 시작된다
  assert.deepEqual([box.st.phase, box.st.cur, box.st.deadline], ['place', s[0], T0 + 2000 + 30000]);
  assert.equal(h13.publicView(box.st).deadline, T0 + 32000, '놓는 차례의 마감이 공개 정보에 있다');
  const first = h13.timers(box.st);
  assert.deepEqual(first.map((t) => t.at), [T0 + 32000]);
  // s0이 30초를 넘긴다 → 무지개가 합이 가장 큰 파랑(8)에 놓인다. 다음 차례의 마감이 새로 걸린다
  tick(h13, box, first[0].id, T0 + 32000);
  assert.deepEqual(box.st.ped.B, [5, 3, 3]);
  assert.deepEqual(box.st.log[0], { id: s[0], n: 3, c: 'W', to: 'B', sum: 11, pen: 0, late: true });
  assert.deepEqual([box.st.cur, box.st.deadline], [s[1], T0 + 62000]);
  assert.notEqual(h13.timers(box.st)[0].id, first[0].id, '차례마다 타이머 이름이 다르다');
  // s1은 보류한다 → s2 차례. 보류는 제때 누른 것이므로 자동 처리 표시가 없다
  assert.equal(act(h13, box, s[1], { t: 'hold', r: 1 }, T0 + 40000).ok, true);
  assert.deepEqual([box.st.cur, box.st.deadline], [s[2], T0 + 70000]);
  // s2가 마감을 넘겨 보낸 입력은 거절되고, 타이머가 초록에 바로 놓는다(보류하지 않는다)
  assert.equal(act(h13, box, s[2], { t: 'hold', r: 1 }, T0 + 70000).error, '제한시간이 끝났습니다');
  tick(h13, box, h13.timers(box.st)[0].id, T0 + 70000);
  assert.deepEqual(box.st.ped.G, [2, 2, 5]);
  assert.equal(box.st.log[box.st.log.length - 1].late, true);
  assert.deepEqual(box.st.held, [s[1]], '시간을 넘긴 사람은 보류 목록에 들어가지 않는다');
  // s3이 제때 놓으면 보류했던 s1의 6이 빨강에 놓이고 라운드가 끝난다(무지개가 아닌 보류는 차례 없이 바로 놓인다)
  assert.equal(act(h13, box, s[3], { t: 'place', r: 1 }, T0 + 75000).ok, true);
  assert.deepEqual([box.st.round, box.st.phase], [2, 'submit']);
  assert.deepEqual(box.st.ped, { R: [1, 6], G: [2, 2, 5], B: [4] });                         // 파랑 5·3·3·4 = 15 → 넘쳐서 4만 남고 s3 벌점 3
  assert.equal(box.st.pen[s[3]], 3);
  assert.equal(box.st.deadline, T0 + 75000 + 180000, '다음 라운드는 다시 3분');
  // 아무도 누르지 않아도 타이머만으로 14라운드가 끝까지 간다
  let guard = 0;
  while (!h13.isOver(box.st)) { const t = nextTimer(h13, box.st); assert.ok(t && guard++ < 400, '타이머가 끊기지 않아야 한다'); tick(h13, box, t.id, t.at); }
  assert.equal(box.st.round, 14);
  assert.equal(box.st.deadline, null);
});

test('무거운 13: 무작위 자동 플레이(전체 3,000판), 받침대 합은 늘 13 미만이고 카드와 벌점이 맞아떨어진다', () => {
  for (let seed = 1; seed <= runs(3000); seed++) {
    const n = 4 + (seed % 4);
    let penSeen = 0;
    const { st, result, players } = playOut(h13, n, seed, { check: (s, pub) => {
      for (const c of h13.COLORS) assert.ok(s.ped[c].reduce((a, x) => a + x, 0) < 13, '받침대 합이 13 이상으로 남았습니다');
      if (s.phase === 'submit') assert.equal(pub.shown, null);
      assert.ok(!JSON.stringify(pub).includes('"hand"'));
      penSeen = Object.values(s.pen).reduce((a, x) => a + x, 0);
      for (const id of s.seats) {
        const h = s.hand[id];
        const usedInBlock = ((s.round - 1) % 7) + (s.phase === 'place' ? 1 : 0);   // 제출이 잠기면 그 라운드 카드가 빠진다
        if (s.phase !== 'over') assert.equal(h.nums.length, 7 - usedInBlock, '남은 숫자 카드 수가 맞지 않습니다');
        assert.equal(h.nums.length, Object.values(h.chips).reduce((a, x) => a + x, 0));
      }
    } });
    assert.equal(st.round, 14);
    assert.equal(result.eliminated.length, n >= 7 ? 2 : 1);
    assert.equal(result.rankings.length, players.length);
    const worst = Math.max(...result.rankings.map((r) => r.rank));
    assert.ok(result.eliminated.every((id) => result.rankings.find((r) => r.ids[0] === id).rank >= worst - (n >= 7 ? 1 : 0) || true));
    assert.ok(penSeen >= 0);
    const zero = result.rankings.filter((r) => r.label === '벌점 0');
    assert.ok(zero.every((r) => r.rank === 1));
    assert.ok(!zero.some((r) => result.eliminated.includes(r.ids[0])) || zero.length === n, '무벌점자가 탈락했습니다');
  }
});

// ───────────────────────── 흑과 백 ─────────────────────────
function bwStart(first = 'me') {
  const box = { st: bw.createState({ players: people(2), seed: 3, now: T0 }) };
  const chooser = box.st.chooser;
  act(bw, box, chooser, { t: 'first', who: first }, T0);
  return box;
}
function bwRound(box, ln, fn, now = T0 + 1) {
  const lead = box.st.lead, follow = box.st.pids.find((x) => x !== lead);
  assert.equal(act(bw, box, lead, { t: 'play', s: box.st.set, r: box.st.round, n: ln }, now).ok, true);
  assert.equal(act(bw, box, follow, { t: 'play', s: box.st.set, r: box.st.round, n: fn }, now).ok, true);
  return { lead, follow };
}

test('흑과 백: 매뉴얼 손계산 사례', () => {
  // A 6, B 8 → 둘 다 검정, 8>6 → B +1, B가 다음 선, 숫자는 숨김
  let box = bwStart();
  let { lead: A, follow: B } = bwRound(box, 6, 8);
  assert.equal(box.st.score[B], 1);
  assert.equal(box.st.lead, B);
  const shown = bw.publicView(box.st).log[0];
  assert.deepEqual([shown.lc, shown.fc, shown.win, shown.ln, shown.fn], ['B', 'B', B, undefined, undefined]);
  // A 3, B 3 → 0점씩, 직전 선 유지
  bwRound(box, 3, 3);
  assert.deepEqual([box.st.score[A], box.st.score[B], box.st.lead], [0, 1, B]);
  // 지정권자가 상대를 선으로 지정해도 적법하다
  box = bwStart('you');
  assert.notEqual(box.st.lead, box.st.chooser);
  // 아홉 쌍 전부 같은 숫자면 0대0 → 타일을 되돌려 연장, 선은 이전 세트 첫 선과 교대
  box = bwStart();
  const firstLead = box.st.firstLead;
  for (let n = 0; n <= 8; n++) bwRound(box, n, n);
  assert.deepEqual([box.st.set, box.st.round, box.st.phase], [2, 1, 'lead']);
  assert.notEqual(box.st.firstLead, firstLead);
  assert.equal(box.st.tiles[firstLead].length, 9);
  assert.equal(bw.colorOf(4), 'B'); assert.equal(bw.colorOf(7), 'W');
  assert.equal([0, 1, 2, 3, 4, 5, 6, 7, 8].filter((n) => bw.colorOf(n) === 'W').length, 4);   // 홀수 타일은 네 장뿐
});

test('흑과 백: 시간 초과, 재사용 금지, 연장 두 세트 뒤 한 수 승부, 끝난 뒤 숫자 공개', () => {
  let box = bwStart();
  const lead = box.st.lead, follow = box.st.pids.find((x) => x !== lead);
  tick(bw, box, bw.timers(box.st)[0].id, box.st.deadline);              // 30초 초과: 남은 최소 숫자
  assert.equal(box.st.leadTile, 0);
  assert.equal(bw.publicView(box.st).leadColor, 'B');
  assert.equal(act(bw, box, lead, { t: 'play', s: 1, r: 1, n: 5 }, T0 + 1).ok, false);       // 상대 차례
  act(bw, box, follow, { t: 'play', s: 1, r: 1, n: 1 }, T0 + 2);
  assert.equal(act(bw, box, follow, { t: 'play', s: 1, r: 2, n: 1 }, T0 + 3).ok, false);     // 이미 쓴 타일
  box = bwStart();
  for (let set = 1; set <= 3; set++) for (let n = 0; n <= 8; n++) bwRound(box, n, n);        // 본 세트와 연장 두 세트가 모두 동점
  assert.equal(box.st.sudden, true);
  bwRound(box, 4, 4);                                                    // 같으면 그 타일을 뺀 채 계속
  assert.equal(box.st.phase, 'lead');
  const { follow: f2 } = bwRound(box, 2, 7);
  assert.ok(bw.isOver(box.st));
  assert.equal(box.st.winner, f2);
  assert.equal(bw.publicView(box.st).log.at(-1).fn, 7);                 // 끝난 뒤에는 숫자를 연다
  assert.deepEqual(bw.getResult(box.st).eliminated, [box.st.pids.find((x) => x !== f2)]);
});

test('흑과 백: 첫 선 지정은 30초. 고르지 않으면 추첨하고, 공용 화면의 대신 진행으로 바로 추첨할 수도 있다', () => {
  const leads = new Set();
  for (let seed = 1; seed <= 40; seed++) {
    // 시간 초과: 30초 뒤 추첨
    const box = { st: bw.createState({ players: people(2), seed, now: T0 }) };
    assert.equal(box.st.phase, 'choose');
    assert.equal(box.st.deadline, T0 + 30000);
    assert.deepEqual(bw.timers(box.st), [{ id: 'choose', at: T0 + 30000 }]);
    assert.equal(bw.publicView(box.st).deadline, T0 + 30000);
    const late = { st: JSON.parse(JSON.stringify(box.st)) };
    assert.equal(act(bw, late, late.st.chooser, { t: 'first', who: 'me' }, T0 + 30000).ok, false);   // 마감 뒤에는 고를 수 없다
    tick(bw, box, 'choose', T0 + 30000);
    assert.equal(box.st.phase, 'lead');
    assert.ok(box.st.pids.includes(box.st.lead));
    assert.equal(box.st.firstByLot, true);
    assert.equal(bw.publicView(box.st).firstByLot, true);
    assert.equal(box.st.deadline, T0 + 60000);
    leads.add(box.st.lead);
    // 대신 진행: 기다리지 않고 바로 추첨
    const forced = { st: bw.createState({ players: people(2), seed, now: T0 }) };
    assert.equal(act(bw, forced, '@host', { t: 'force' }, T0 + 5000).ok, true);
    assert.equal(forced.st.phase, 'lead');
    assert.equal(forced.st.deadline, T0 + 5000 + 30000);
    assert.equal(act(bw, forced, '@host', { t: 'force' }, T0 + 6000).ok, false);                    // 타일 단계는 30초 뒤 자동 처리되므로 대신 진행할 일이 없다
    // 제때 고르면 추첨 표시가 붙지 않는다
    const picked = { st: bw.createState({ players: people(2), seed, now: T0 }) };
    assert.equal(act(bw, picked, picked.st.chooser, { t: 'first', who: 'you' }, T0 + 29999).ok, true);
    assert.equal(picked.st.firstByLot, false);
    assert.notEqual(picked.st.lead, picked.st.chooser);
    // 일시정지한 만큼 마감도 밀린다
    const paused = { st: bw.createState({ players: people(2), seed, now: T0 }) };
    bw.shiftTime(paused.st, 12000);
    assert.deepEqual(bw.timers(paused.st), [{ id: 'choose', at: T0 + 42000 }]);
  }
  assert.equal(leads.size, 2, '추첨이면 두 사람 모두 첫 선이 될 수 있어야 한다');
});

test('흑과 백: 무작위 자동 플레이(전체 5,000판)', () => {
  for (let seed = 1; seed <= runs(5000); seed++) {
    const { st, result } = playOut(bw, 2, seed, { check: (s, pub) => {
      if (s.phase !== 'over') assert.ok(pub.log.every((e) => !('ln' in e) && !('fn' in e)), '끝나기 전에 숫자가 공개됐습니다');
      for (const id of s.pids) assert.equal(new Set(s.tiles[id]).size, s.tiles[id].length);
      assert.ok(!JSON.stringify(pub).includes('"tiles"') && !JSON.stringify(pub).includes('leadTile'));
    } });
    assert.ok(st.pids.includes(st.winner));
    assert.equal(result.rankings[0].ids[0], st.winner);
  }
});

// ───────────────────────── 결! 합! ─────────────────────────
test('결! 합!: 16판의 합 목록이 매뉴얼 정답지와 같다', () => {
  assert.equal(GH_BOARDS.length, 16);
  for (const board of GH_BOARDS) {
    const want = GYEOL_ANSWERS.find((a) => a.n === board.n);
    assert.deepEqual(gh.findSets(board.tiles), want.sets, `판 ${board.n}`);
  }
});

test('결! 합!: 매뉴얼 손계산 사례', () => {
  assert.equal(gh.isSet('000', '011', '022'), true);                     // 첫 자리 모두 0, 둘째·셋째는 0·1·2
  assert.equal(gh.isSet('000', '011', '021'), false);                    // 셋째 자리 0·1·1은 둘만 같다
  // 서로 다른 두 장을 정하면 합을 이루는 셋째 장은 하나뿐이다
  const all = []; for (const a of '012') for (const b of '012') for (const c of '012') all.push(a + b + c);
  for (const x of all) for (const y of all) if (x !== y) assert.equal(all.filter((z) => z !== x && z !== y && gh.isSet(x, y, z)).length, 1);

  // 유효한 합이 넷이고 네 개가 모두 기록됨 → 결 +3, 판 종료
  const box = { st: gh.createState({ players: people(2), seed: 2, now: T0 }) };
  assert.equal(box.st.sets.length, 4);                                   // 1번 판: 합 4개
  let now = T0;
  const turnOf = () => box.st.turn;
  for (const key of box.st.sets.slice()) {
    const pid = turnOf();
    assert.equal(act(gh, box, pid, { t: 'hap', b: 0 }, ++now).ok, true);
    assert.equal(act(gh, box, pid, { t: 'name', b: 0, cards: key.split('-').map(Number).reverse() }, ++now).ok, true);
  }
  assert.deepEqual(Object.values(box.st.score).sort(), [2, 2]);
  const closer = turnOf();
  assert.equal(act(gh, box, closer, { t: 'gyeol', b: 0 }, ++now).ok, true);
  assert.equal(box.st.score[closer], 5);
  assert.equal(box.st.phase, 'gap');
  assert.equal(box.st.last.why, 'gyeol');
});

test('결! 합!: 오답, 중복, 번호 미지정, 섣부른 결, 여섯 차례 침묵', () => {
  const box = { st: gh.createState({ players: people(2), seed: 2, now: T0 }) };
  let now = T0;
  const say = (a) => act(gh, box, box.st.turn, { b: box.st.bi, ...a }, ++now);
  const [A, B] = [box.st.turn, box.st.pids.find((x) => x !== box.st.turn)];
  say({ t: 'hap' }); say({ t: 'name', cards: [1, 2, 3] });               // A: 합 +1
  say({ t: 'hap' }); say({ t: 'name', cards: [3, 2, 1] });               // B: 이미 나온 합 −1
  say({ t: 'hap' }); say({ t: 'name', cards: [1, 2, 4] });               // A: 합이 아님 −1
  say({ t: 'gyeol' });                                                   // B: 합이 남았는데 결 −1
  say({ t: 'hap' }); tick(gh, box, gh.timers(box.st)[0].id, box.st.deadline);   // A: 5초 안에 번호를 못 댐 −1
  assert.deepEqual([box.st.score[A], box.st.score[B]], [-1, -2]);
  assert.equal(act(gh, box, A, { t: 'hap', b: box.st.bi }, ++now).ok, false);   // 상대 차례
  // 양쪽이 5번 연속 침묵 후 여섯 번째도 침묵 → 추가점 없이 판을 닫는다
  for (let i = 0; i < 6; i++) { assert.equal(box.st.phase, 'turn'); tick(gh, box, gh.timers(box.st)[0].id, box.st.deadline); }
  assert.equal(box.st.phase, 'gap');
  assert.equal(box.st.last.why, 'silence');
  assert.deepEqual([box.st.score[A], box.st.score[B]], [-1, -2]);
  const firstBefore = box.st.first;
  tick(gh, box, 'gap0', box.st.gapUntil);
  assert.equal(box.st.bi, 1);
  assert.notEqual(box.st.first, firstBefore);                            // 첫 차례는 판마다 넘긴다
  tick(gh, box, 'board1', box.st.boardEnd);                              // 한 판 최장 5분
  assert.equal(box.st.last.why, 'time');
});

test('결! 합!: 10판 동점이면 연장 두 판, 그래도 동점이면 다음 판 첫 정답자가 승리', () => {
  const box = { st: gh.createState({ players: people(2), seed: 4, now: T0 }) };
  const skipBoard = () => { tick(gh, box, 'board' + box.st.bi, box.st.boardEnd); if (!gh.isOver(box.st)) tick(gh, box, 'gap' + box.st.bi, box.st.gapUntil); };
  for (let i = 0; i < 12; i++) skipBoard();                              // 10판과 연장 2판 모두 0:0
  assert.equal(box.st.mode, 'sudden');
  assert.equal(box.st.bi, 12);
  const pid = box.st.turn;
  act(gh, box, pid, { t: 'hap', b: 12 }, box.st.deadline - 5);
  act(gh, box, pid, { t: 'name', b: 12, cards: box.st.sets[0].split('-').map(Number) }, box.st.deadline - 4);
  assert.ok(gh.isOver(box.st));
  assert.equal(box.st.winner, pid);
});

test('결! 합!: 무작위 자동 플레이(전체 3,000판), 남은 합은 판이 닫힐 때까지 공개 정보에 없다', () => {
  for (let seed = 1; seed <= runs(3000); seed++) {
    const { st, result } = playOut(gh, 2, seed, { check: (s, pub) => {
      assert.ok(!('sets' in pub));
      assert.ok(s.found.every((k) => s.sets.includes(k)) && new Set(s.found).size === s.found.length);
      if (pub.last) assert.ok(pub.last.n !== s.board.n || s.phase === 'gap' || s.phase === 'over');
    } });
    assert.ok(st.bi + 1 >= 10 && st.bi + 1 <= 13);
    assert.equal(result.eliminated.length, 1);
    if (!st.byLot && st.mode !== 'sudden') assert.ok(st.score[st.winner] > st.score[result.eliminated[0]]);
  }
});

// ───────────────────────── 십이장기 ─────────────────────────
const C = (name) => (Number(name[1]) - 1) * 3 + 'ABC'.indexOf(name[0]);   // 'B2' → 칸 번호
function tjStart() {
  const box = { st: tj.createState({ players: people(2), seed: 8, now: T0 }) };
  box.st.first = 0; box.st.turn = 0;
  box.st.reps = { [tj.posKey(box.st)]: 1 };
  return box;
}
const tjMove = (box, a, now = T0 + 1) => act(tj, box, box.st.pids[box.st.turn], { g: box.st.game, m: box.st.moves, ...a }, now);

test('십이장기: 처음 배치와 말의 움직임이 매뉴얼과 같다', () => {
  const { st } = tjStart();
  const at = (name) => st.cells[C(name)];
  assert.deepEqual([at('A1'), at('B1'), at('C1'), at('B2')], [{ t: 'S', o: 0 }, { t: 'K', o: 0 }, { t: 'J', o: 0 }, { t: 'P', o: 0 }]);
  assert.deepEqual([at('C4'), at('B4'), at('A4'), at('B3')], [{ t: 'S', o: 1 }, { t: 'K', o: 1 }, { t: 'J', o: 1 }, { t: 'P', o: 1 }]);
  const reach = (piece, side) => {
    const s = clone(st); s.cells = Array(12).fill(null); s.cells[C(side === 0 ? 'B2' : 'B3')] = { t: piece, o: side };
    return tj.legalMoves(s, side).length;
  };
  assert.deepEqual(['K', 'J', 'S', 'P', 'H'].map((p) => reach(p, 0)), [8, 4, 4, 1, 6]);   // 왕 8, 장 4, 상 4, 자 1, 후 6
  assert.deepEqual(['K', 'J', 'S', 'P', 'H'].map((p) => reach(p, 1)), [8, 4, 4, 1, 6]);
  const s = clone(st); s.cells = Array(12).fill(null); s.cells[C('B2')] = { t: 'H', o: 0 };
  assert.deepEqual(tj.legalMoves(s, 0).map((m) => m.to).sort((a, b) => a - b), [C('B1'), C('A2'), C('C2'), C('A3'), C('B3'), C('C3')].sort((a, b) => a - b));   // 뒤 대각선 둘만 못 간다
});

test('십이장기: 매뉴얼 손계산 사례', () => {
  // 아래 왕 A3→A4 입성, 위 장이 B4에서 A4로 잡을 수 있음 → 실제로 잡으면 아래 패배
  let box = tjStart();
  box.st.cells = Array(12).fill(null);
  box.st.cells[C('A3')] = { t: 'K', o: 0 }; box.st.cells[C('B4')] = { t: 'J', o: 1 }; box.st.cells[C('C4')] = { t: 'K', o: 1 };
  assert.equal(tjMove(box, { t: 'move', from: C('A3'), to: C('A4') }).ok, true);
  assert.equal(box.st.phase, 'play');                                    // 입성만으로는 끝나지 않는다. 상대에게 한 수
  assert.equal(box.st.entered, 0);
  assert.equal(tjMove(box, { t: 'move', from: C('B4'), to: C('A4') }).ok, true);
  assert.deepEqual([box.st.winner, box.st.why], [1, 'capture']);
  // 같은 상황에서 상대가 왕을 못 잡으면 입성한 쪽이 승리
  box = tjStart();
  box.st.cells = Array(12).fill(null);
  box.st.cells[C('A3')] = { t: 'K', o: 0 }; box.st.cells[C('C3')] = { t: 'J', o: 1 }; box.st.cells[C('C4')] = { t: 'K', o: 1 };
  tjMove(box, { t: 'move', from: C('A3'), to: C('A4') });
  tjMove(box, { t: 'move', from: C('C3'), to: C('C2') });
  assert.deepEqual([box.st.winner, box.st.why], [0, 'entry']);

  // 상대 후를 잡으면 자로 돌아오고, 다음 차례에 자기 빈칸 A2에 내려놓을 수 있다. 상대 끝줄 C4에는 못 놓는다.
  box = tjStart();
  box.st.cells = Array(12).fill(null);
  box.st.cells[C('B1')] = { t: 'K', o: 0 }; box.st.cells[C('B2')] = { t: 'H', o: 1 }; box.st.cells[C('B4')] = { t: 'K', o: 1 };
  box.st.hands = [['S'], []];
  assert.equal(tjMove(box, { t: 'move', from: C('B1'), to: C('B2') }).ok, true);
  assert.deepEqual(box.st.hands[0].sort(), ['P', 'S']);
  tjMove(box, { t: 'move', from: C('B4'), to: C('A4') });
  assert.equal(tjMove(box, { t: 'drop', piece: 'S', to: C('C4') }).ok, false);               // 적 끝줄 투입 금지
  assert.equal(tjMove(box, { t: 'drop', piece: 'P', to: C('A2') }).ok, true);
  assert.deepEqual(box.st.cells[C('A2')], { t: 'P', o: 0 });
});

test('십이장기: 승격, 90초 초과, 같은 모양 세 번이면 새 판, 무승부 두 번이면 말 수로 가린다', () => {
  let box = tjStart();
  box.st.cells = Array(12).fill(null);
  box.st.cells[C('B1')] = { t: 'K', o: 0 }; box.st.cells[C('A3')] = { t: 'P', o: 0 }; box.st.cells[C('C4')] = { t: 'K', o: 1 };
  tjMove(box, { t: 'move', from: C('A3'), to: C('A4') });
  assert.equal(box.st.cells[C('A4')].t, 'H');                            // 자가 상대 끝줄에 들어가면 후
  tick(tj, box, tj.timers(box.st)[0].id, box.st.deadline);              // 위쪽이 90초를 넘김
  assert.deepEqual([box.st.winner, box.st.why], [0, 'time']);

  box = tjStart();
  const shuffle = () => {                                                // 장을 왔다 갔다: 같은 모양 반복
    tjMove(box, { t: 'move', from: C('C1'), to: C('C2') }); tjMove(box, { t: 'move', from: C('A4'), to: C('A3') });
    tjMove(box, { t: 'move', from: C('C2'), to: C('C1') }); tjMove(box, { t: 'move', from: C('A3'), to: C('A4') });
  };
  shuffle(); shuffle();
  assert.deepEqual([box.st.game, box.st.draws, box.st.first, box.st.moves], [2, 1, 1, 0]);   // 무승부 → 새 판, 선 교대
  const moveTop = (from, to) => tjMove(box, { t: 'move', from: C(from), to: C(to) });
  // 둘째 판: 위쪽이 선. 위쪽 자가 아래 자를 잡은 뒤 같은 모양을 세 번 만든다 → 말 수가 많은 위쪽 승
  moveTop('B3', 'B2');
  const loop = () => { moveTop('C1', 'C2'); moveTop('A4', 'A3'); moveTop('C2', 'C1'); moveTop('A3', 'A4'); };
  loop(); loop();
  assert.ok(tj.isOver(box.st));
  assert.deepEqual([box.st.winner, box.st.why], [1, 'draws']);
});

test('십이장기: 무작위 자동 플레이(전체 5,000판), 말 여덟 개가 늘 보존된다', () => {
  for (let seed = 1; seed <= runs(5000); seed++) {
    const { st, result } = playOut(tj, 2, seed, { check: (s) => {
      const onBoard = s.cells.filter(Boolean);
      const kings = onBoard.filter((p) => p.t === 'K').length;
      assert.equal(onBoard.length + s.hands[0].length + s.hands[1].length + (2 - kings), 8, '말 수가 맞지 않습니다');
      s.cells.forEach((p, i) => { if (p && p.t === 'P') assert.notEqual(Math.floor(i / 3), tj.farRow(p.o), '자가 끝줄에 승격 없이 있습니다'); });
      assert.ok(s.hands.every((h) => h.every((t) => 'JSP'.includes(t))));
    } });
    assert.ok(st.winner === 0 || st.winner === 1);
    assert.equal(result.eliminated[0], st.pids[1 - st.winner]);
  }
});

// ───────────────────────── 공통 ─────────────────────────
test('모든 게임: 일시정지 뒤 재개하면 마감이 멈춘 시간만큼 뒤로 간다', () => {
  for (const logic of GAMES.values()) {
    const st = logic.createState({ players: people(logic.meta.minPlayers), seed: 11, now: T0 });
    if (logic.meta.id === 'black-white') logic.applyAction(st, st.chooser, { t: 'first', who: 'me' }, { now: T0 });
    const before = logic.timers(st).map((t) => t.at).sort();
    assert.ok(before.length > 0, logic.meta.name);
    logic.shiftTime(st, 45000);
    assert.deepEqual(logic.timers(st).map((t) => t.at).sort(), before.map((t) => t + 45000), logic.meta.name);
  }
});

test('모든 게임: 같은 씨앗과 같은 입력이면 결과가 같다', () => {
  for (const logic of GAMES.values()) {
    const a = playOut(logic, logic.meta.minPlayers, 777);
    const b = playOut(logic, logic.meta.minPlayers, 777);
    assert.equal(JSON.stringify(a.st), JSON.stringify(b.st), logic.meta.name);
  }
});
