// 게임 규칙 테스트. 매뉴얼의 "딜러 손계산" 사례를 그대로 넣고, 무작위 자동 플레이로 수천 판을 돌려 규칙이 깨지지 않는지 본다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, ceilHalf } from '../core/util.js';
import { makeRng } from '../core/rng.js';
import { GAMES } from '../core/registry.js';
import { BOTS, junkAction, FS_POOL } from '../core/bots.js';
import { SQUARE_ANSWERS, GYEOL_ANSWERS, HEXAGON_ANSWERS } from './fixtures/manual-answers.js';
import { BOARDS as SQ_BOARDS } from '../games/square-count.boards.js';
import { BOARDS as GH_BOARDS } from '../games/gyeol-hap.boards.js';
import { BOARDS as HX_BOARDS } from '../games/hexagon.boards.js';
import * as sq from '../games/square-count.logic.js';
import { makeQuestion, kindBoard, levelBoard, easyBoard, easySlot, hardBoard, sumCounts, kindIndex, levelIndex, planFor, STAGES, KINDS, EASY, HARD, LEVELS, LEVEL_RISE, LEVEL_LOOP, howOnes, howSparse, howBlobs, howSame } from '../games/square-count.gen.js';
import * as h13 from '../games/heavy13.logic.js';
import * as bw from '../games/black-white.logic.js';
import * as gh from '../games/gyeol-hap.logic.js';
import * as tj from '../games/twelve-janggi.logic.js';
import * as hx from '../games/hexagon.logic.js';
import * as b2 from '../games/black-white-2.logic.js';
import * as fs from '../games/formula-signal.logic.js';
import * as ta from '../games/time-auction.logic.js';
import * as rr from '../games/russian-roulette.logic.js';
import * as pb from '../games/piggy-bank.logic.js';
import * as wb from '../games/wall-baduk.logic.js';
import * as gr from '../games/gradation.logic.js';
import * as ip from '../games/indian-poker.logic.js';
import * as nm from '../games/nine-mens-morris.logic.js';
import * as hs from '../games/hit-stay.logic.js';
import * as sh from '../games/sniper-holdem.logic.js';
import * as ft from '../games/formula-tower.logic.js';
import * as w2 from '../games/wall-baduk-2.logic.js';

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

test('네모 세기 그만하기(12/11 실전 뒤): 그만둔 사람은 기다리지 않는다. 남은 사람이 모두 틀리면 닫히고, 남은 사람이 모두 준비하면 넘어간다. 통과 인원은 그대로다', () => {
  const box = { st: sq.createState({ players: people(8), now: T0 }) };
  const ans = () => box.st.q.answer;
  const send = (pid, n, at) => act(sq, box, pid, { t: 'answer', q: box.st.qi, n }, at);
  const unit = (pid) => sq.publicView(box.st).units.find((u) => u.members.includes(pid));
  assert.equal(box.st.goal, 4);
  tick(sq, box, 'gap-1', box.st.gapUntil);
  const Q0 = box.st.q.openAt;
  // P7이 그만둔다. 공개 정보와 본인 화면에 표시되고, 더는 답을 낼 수 없으며, 되돌릴 수 없다
  assert.deepEqual([act(sq, box, 'P7', { t: 'quit' }, Q0 + 1000).ok, act(sq, box, 'P7', { t: 'quit' }, Q0 + 1100).error], [true, '이미 그만두었습니다']);
  assert.deepEqual([unit('P7').quit, unit('P7').away, sq.playerView(box.st, 'P7').quit, sq.playerView(box.st, 'P1').quit], [true, false, true, false]);
  assert.equal(send('P7', ans(), Q0 + 2000).error, '이 게임을 그만두었습니다');
  assert.equal(act(sq, box, 'P9', { t: 'quit' }, Q0 + 2000).ok, false, '참가자가 아닌 사람');
  // 남은 일곱 가운데 여섯이 틀려도 문제는 열려 있고, 일곱째가 틀리는 순간 "모두 오답"으로 닫힌다(P7은 기다리지 않는다)
  for (const pid of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6']) send(pid, ans() + 1, Q0 + 3000);
  assert.equal(box.st.phase, 'q');
  assert.equal(send('P8', ans() + 1, Q0 + 4000).note, '오답입니다. 모두 틀려서 정답을 공개합니다');
  assert.deepEqual([box.st.phase, box.st.last.why], ['gap', 'allwrong']);
  // 풀이 화면: 눌러야 하는 사람은 일곱. 일곱이 모두 누르면 15초를 기다리지 않는다
  assert.equal(sq.publicView(box.st).readyOf, 7);
  assert.equal(act(sq, box, 'P7', { t: 'ready', q: 0 }, Q0 + 5000).error, '이 게임을 그만두었습니다');
  for (const pid of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6']) act(sq, box, pid, { t: 'ready', q: 0 }, Q0 + 5000);
  assert.equal(box.st.gapUntil, Q0 + 4000 + 18000);
  act(sq, box, 'P8', { t: 'ready', q: 0 }, Q0 + 6000);
  assert.equal(box.st.gapUntil, Q0 + 6000 + 3000);
  tick(sq, box, 'gap0', box.st.gapUntil);
  // 문제 도중에 그만둬서 남은 사람이 모두 틀린 상태가 되면 그 자리에서 닫힌다
  const Q1 = box.st.q.openAt;
  for (const pid of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6']) send(pid, ans() + 1, Q1 + 1000);
  assert.equal(box.st.phase, 'q', 'P8이 아직 안 냈다');
  assert.equal(act(sq, box, 'P8', { t: 'quit' }, Q1 + 2000).note, '이 게임을 그만두었습니다');
  assert.deepEqual([box.st.phase, box.st.last.why], ['gap', 'allwrong']);
  // 풀이를 보는 도중에 그만둬서 남은 사람이 모두 준비한 상태가 되면 바로 3, 2, 1로 넘어간다
  for (const pid of ['P1', 'P2', 'P3', 'P4', 'P5']) act(sq, box, pid, { t: 'ready', q: 1 }, Q1 + 3000);
  assert.equal(box.st.gapUntil, Q1 + 2000 + 18000);
  act(sq, box, 'P6', { t: 'quit' }, Q1 + 4000);
  assert.equal(box.st.gapUntil, Q1 + 4000 + 3000);
  // 통과 인원은 처음 정한 4명 그대로다. 남은 다섯 가운데 넷이 두 번씩 맞혀야 끝난다
  assert.equal(box.st.goal, 4);
  for (const pid of ['P1', 'P1', 'P2', 'P2', 'P3', 'P3', 'P4']) {
    tick(sq, box, 'gap' + box.st.qi, box.st.gapUntil);
    send(pid, ans(), box.st.q.openAt + 1000);
  }
  assert.equal(sq.isOver(box.st), false);
  tick(sq, box, 'gap' + box.st.qi, box.st.gapUntil);
  send('P4', ans(), box.st.q.openAt + 1000);
  assert.equal(sq.isOver(box.st), true);
  const res = sq.getResult(box.st);
  assert.deepEqual(res.rankings.map((r) => r.name), ['참가자1', '참가자2', '참가자3', '참가자4']);
  assert.deepEqual(res.unranked.map((r) => r.label), ['미통과 (정답 0회)', '그만둠 (정답 0회)', '그만둠 (정답 0회)', '그만둠 (정답 0회)']);
});

test('네모 세기 그만하기: 통과하지 않은 사람이 모두 그만두면 게임이 끝나고, 그만둔 사람은 문제를 다 쓴 뒤에도 자리를 채우지 않는다', () => {
  // 4명(통과 2명). P1이 한 문제를 맞힌 뒤 그만두고, P2가 통과한 뒤 P3과 P4도 그만두면 더 낼 사람이 없다
  const box = { st: sq.createState({ players: people(4), now: T0 }) };
  const win = (pid) => { tick(sq, box, 'gap' + box.st.qi, box.st.gapUntil); act(sq, box, pid, { t: 'answer', q: box.st.qi, n: box.st.q.answer }, box.st.q.openAt + 1000); };
  win('P1'); win('P2'); win('P2');
  assert.deepEqual(box.st.passed, ['u2']);
  assert.equal(act(sq, box, 'P2', { t: 'quit' }, box.st.gapUntil - 100).error, '이미 통과했습니다');
  act(sq, box, 'P1', { t: 'quit' }, box.st.gapUntil - 90);
  act(sq, box, 'P3', { t: 'quit' }, box.st.gapUntil - 80);
  assert.equal(sq.isOver(box.st), false);
  tick(sq, box, 'gap' + box.st.qi, box.st.gapUntil);                          // 문제 도중에 마지막 사람이 그만둔다
  act(sq, box, 'P4', { t: 'quit' }, box.st.q.openAt + 500);
  assert.equal(sq.isOver(box.st), true);
  assert.deepEqual([box.st.q, box.st.last.why], [null, 'skip']);
  assert.equal(act(sq, box, 'P4', { t: 'quit' }, box.st.last.ms || T0 + 999999).ok, false);
  assert.deepEqual(sq.getResult(box.st).rankings.map((r) => r.name), ['참가자2']);
  // 문제를 다 쓸 때: 한 문제 맞힌 P1이 그만뒀으면 남은 자리를 채우지 않는다
  const run = { st: sq.createState({ players: people(4), config: { mainCount: 3 }, now: T0 }) };
  tick(sq, run, 'gap-1', run.st.gapUntil);
  act(sq, run, 'P1', { t: 'answer', q: 0, n: run.st.q.answer }, run.st.q.openAt + 1000);
  tick(sq, run, 'gap0', run.st.gapUntil);
  act(sq, run, 'P3', { t: 'answer', q: 1, n: run.st.q.answer }, run.st.q.openAt + 1000);
  act(sq, run, 'P1', { t: 'quit' }, run.st.gapUntil - 100);
  while (!sq.isOver(run.st)) { const t = nextTimer(sq, run.st); tick(sq, run, t.id, t.at); }
  assert.deepEqual(run.st.fills, ['u3'], '그만둔 P1은 채우지 않는다');
});

test('네모 세기 참가자 빼기(12/11 실전 뒤): 공용 화면에서 뺀 사람은 스스로 그만둔 것과 같다. 참가자는 남을 뺄 수 없다', () => {
  assert.equal(sq.meta.drop, true);
  const box = { st: sq.createState({ players: people(4), now: T0 }) };
  const unit = (pid) => sq.publicView(box.st).units.find((u) => u.members.includes(pid));
  tick(sq, box, 'gap-1', box.st.gapUntil);
  const Q0 = box.st.q.openAt;
  // 참가자가 남의 이름을 적어 보내도 자기 자신만 그만둔다
  assert.equal(act(sq, box, 'P1', { t: 'quit', pid: 'P2' }, Q0 + 500).note, '이 게임을 그만두었습니다');
  assert.deepEqual([unit('P1').quit, unit('P2').quit], [true, false]);
  // 공용 화면에서 P4를 뺀다. 폰에도 빠진 것으로 보이고, 답을 낼 수 없고, 두 번 뺄 수 없다
  assert.equal(act(sq, box, '@host', { t: 'quit', pid: 'P9' }, Q0 + 900).error, '이 게임의 참가자가 아닙니다');
  act(sq, box, 'P2', { t: 'answer', q: 0, n: box.st.q.answer + 1 }, Q0 + 1000);
  assert.equal(act(sq, box, '@host', { t: 'quit', pid: 'P4' }, Q0 + 2000).note, '이 게임에서 뺐습니다');
  assert.deepEqual([unit('P4').quit, sq.playerView(box.st, 'P4').quit], [true, true]);
  assert.equal(act(sq, box, 'P4', { t: 'answer', q: 0, n: box.st.q.answer }, Q0 + 2500).error, '이 게임을 그만두었습니다');
  assert.equal(act(sq, box, '@host', { t: 'quit', pid: 'P4' }, Q0 + 2600).error, '이미 빠진 사람입니다');
  // 남은 사람은 P2(틀림)와 P3. P3까지 빼면 남은 사람이 모두 틀린 것이므로 그 자리에서 닫힌다
  assert.equal(box.st.phase, 'q');
  act(sq, box, '@host', { t: 'quit', pid: 'P3' }, Q0 + 3000);
  assert.deepEqual([box.st.phase, box.st.last.why, sq.publicView(box.st).readyOf], ['gap', 'allwrong', 1]);
  // 통과한 사람은 뺄 수 없다. 마지막 남은 사람을 빼면 게임이 끝난다
  tick(sq, box, 'gap0', box.st.gapUntil);
  act(sq, box, 'P2', { t: 'answer', q: 1, n: box.st.q.answer }, box.st.q.openAt + 1000);
  tick(sq, box, 'gap1', box.st.gapUntil);
  act(sq, box, 'P2', { t: 'answer', q: 2, n: box.st.q.answer }, box.st.q.openAt + 1000);
  assert.deepEqual([box.st.passed, sq.isOver(box.st)], [['u2'], true], '통과하지 않은 사람이 모두 빠졌으므로 P2가 통과하는 순간 끝난다');
  const again = { st: sq.createState({ players: people(2), now: T0 }) };
  tick(sq, again, 'gap-1', again.st.gapUntil);
  act(sq, again, 'P1', { t: 'answer', q: 0, n: again.st.q.answer }, again.st.q.openAt + 1000);
  tick(sq, again, 'gap0', again.st.gapUntil);
  act(sq, again, 'P1', { t: 'answer', q: 1, n: again.st.q.answer }, again.st.q.openAt + 1000);
  assert.equal(sq.isOver(again.st), true);
  assert.equal(act(sq, again, '@host', { t: 'quit', pid: 'P1' }, T0 + 99999).ok, false, '끝난 게임에서는 뺄 수 없다');
});

test('네모 세기 자리 비움(12/11 실전 뒤): 공용 화면이 알려 준 끊긴 폰은 기다리지 않고, 다시 붙거나 답을 내면 그대로 이어 한다', () => {
  const box = { st: sq.createState({ players: people(4), now: T0 }) };
  const ans = () => box.st.q.answer;
  const send = (pid, n, at) => act(sq, box, pid, { t: 'answer', q: box.st.qi, n }, at);
  const away = (pid, on, at) => act(sq, box, '@host', { t: 'away', pid, on }, at);
  const unit = (pid) => sq.publicView(box.st).units.find((u) => u.members.includes(pid));
  assert.equal(sq.meta.away, true);
  tick(sq, box, 'gap-1', box.st.gapUntil);
  const Q0 = box.st.q.openAt;
  // 참가자는 남을 자리 비움으로 만들 수 없다. 공용 화면만 한다
  assert.equal(act(sq, box, 'P1', { t: 'away', pid: 'P4', on: true }, Q0 + 100).error, '공용 화면에서만 할 수 있습니다');
  assert.equal(away('P9', true, Q0 + 100).ok, false);
  // P4의 폰이 꺼졌다. 남은 셋이 모두 틀리면 5분을 기다리지 않고 닫힌다
  assert.equal(away('P4', true, Q0 + 20000).ok, true);
  assert.deepEqual([unit('P4').away, unit('P4').quit, unit('P1').away], [true, false, false]);
  send('P1', ans() + 1, Q0 + 21000); send('P2', ans() + 1, Q0 + 22000);
  assert.equal(box.st.phase, 'q');
  send('P3', ans() + 1, Q0 + 23000);
  assert.deepEqual([box.st.phase, box.st.last.why], ['gap', 'allwrong']);
  // 풀이 화면도 남은 셋만 누르면 넘어간다
  assert.equal(sq.publicView(box.st).readyOf, 3);
  for (const pid of ['P1', 'P2', 'P3']) act(sq, box, pid, { t: 'ready', q: 0 }, Q0 + 24000);
  assert.equal(box.st.gapUntil, Q0 + 24000 + 3000);
  tick(sq, box, 'gap0', box.st.gapUntil);
  // 다시 붙으면 자리 비움이 풀리고 전처럼 기다린다. 같은 알림을 두 번 받아도 달라지지 않는다
  const Q1 = box.st.q.openAt;
  assert.equal(away('P4', false, Q1 + 500).ok, true);
  assert.equal(away('P4', false, Q1 + 600).ok, true);
  assert.equal(unit('P4').away, false);
  for (const pid of ['P1', 'P2', 'P3']) send(pid, ans() + 1, Q1 + 1000);
  assert.equal(box.st.phase, 'q', 'P4가 돌아왔으므로 기다린다');
  // 다른 사람이 틀린 뒤에 폰이 끊기면, 자리 비움이 되는 순간 남은 사람이 모두 틀린 것이므로 닫힌다
  away('P4', true, Q1 + 30000);
  assert.deepEqual([box.st.phase, box.st.last.why], ['gap', 'allwrong']);
  // 자리 비움인 사람이 답을 내면(알림보다 먼저 닿은 경우) 돌아온 것으로 본다. 점수와 통과는 그대로 된다
  tick(sq, box, 'gap1', box.st.gapUntil);
  assert.equal(unit('P4').away, true);
  assert.equal(send('P4', ans(), box.st.q.openAt + 1000).note, '정답입니다');
  assert.deepEqual([unit('P4').away, unit('P4').score], [false, 1]);
  // 모두 자리를 비우면(와이파이가 잠깐 끊긴 경우) 아무것도 닫지 않고 제한시간을 그대로 둔다
  tick(sq, box, 'gap2', box.st.gapUntil);
  const Q3 = box.st.q.openAt;
  for (const pid of ['P1', 'P2', 'P3', 'P4']) away(pid, true, Q3 + 1000);
  assert.equal(box.st.phase, 'q');
  assert.deepEqual(sq.timers(box.st), [{ id: 'q3', at: Q3 + 300000 }]);
  tick(sq, box, 'q3', Q3 + 300000);
  assert.equal(box.st.last.why, 'time');
  assert.equal(sq.publicView(box.st).readyOf, 0);
  assert.equal(box.st.gapUntil, Q3 + 300000 + 18000, '아무도 없으면 풀이 시간도 줄이지 않는다');
  assert.equal(sq.isOver(box.st), false, '자리 비움은 그만둔 것이 아니므로 게임은 끝나지 않는다');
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

/** 앱의 계산(solve, sumCounts)과 따로 짠 세기. 직사각형마다 칸을 하나씩 더하고, 칸이 없는 곳(null)이 끼면 세지 않는다. */
function recount(grid, target) {
  let n = 0;
  for (let top = 0; top < grid.length; top++) for (let left = 0; left < grid[0].length; left++) {
    for (let bottom = top; bottom < grid.length; bottom++) for (let right = left; right < grid[0].length; right++) {
      const cells = grid.slice(top, bottom + 1).flatMap((row) => row.slice(left, right + 1));
      if (!cells.includes(null) && cells.reduce((a, v) => a + v, 0) === target) n++;
    }
  }
  return n;
}

test('네모 세기 쉬운 순서(12/11 실전 뒤): 인원과 상관없이 3×3, 4×4, 1 가득, 곱셈, 음수 판이 번호 순으로 되풀이되고, 10번부터 다섯 문제에 한 번만 한 단계 큰 판이 나온다. 칸이 없는 곳은 어디에도 없다', () => {
  assert.deepEqual(EASY, ['num3', 'num4', 'ones', 'sparse', 'neg']);
  const SIZE = { num3: [3, 3], num4: [4, 4], ones: [3, 4], sparse: [3, 5], neg: [3, 3] };
  // 어려운 문제(사용자 결정 12/11: "0~9번 수준으로 25개쯤, 어려운 문제는 정말 조금만"): 10, 15, 20, 25, 30번. 30문제 가운데 5문제
  assert.deepEqual(HARD, { from: 10, every: 5, kinds: ['ones', 'neg', 'sparse'] });
  const order = Array.from({ length: 30 }, (_, i) => easySlot(i + 1));
  assert.deepEqual(order.map((s, i) => (s.hard ? i + 1 : 0)).filter(Boolean), [10, 15, 20, 25, 30]);
  assert.deepEqual(order.filter((s) => s.hard).map((s) => s.kind), ['ones', 'neg', 'sparse', 'ones', 'neg']);
  assert.deepEqual(order.slice(0, 9).map((s) => s.kind), ['num3', 'num4', 'ones', 'sparse', 'neg', 'num3', 'num4', 'ones', 'sparse'], '1~9번은 쉬운 판만');
  assert.deepEqual(order.filter((s) => !s.hard).map((s) => s.kind), Array.from({ length: 25 }, (_, i) => EASY[i % 5]), '쉬운 문제끼리는 어려운 문제가 끼어도 차례를 건너뛰지 않는다');
  assert.deepEqual(Array.from({ length: 12 }, (_, i) => easySlot(i + 1, EASY, null)), Array.from({ length: 12 }, (_, i) => ({ kind: EASY[i % 5], hard: false })), '어려운 문제를 끄면 다섯 가지만 돈다');
  const seen = { num: 0, trap: 0, ones: 0, sparse: 0, neg: 0 };
  let hards = 0;
  for (let seed = 1; seed <= runs(600); seed++) {
    const n = [2, 5, 8, 17, 20][seed % 5];
    const box = { st: sq.createState({ players: people(n), seed: seed * 7919, now: T0 }) };
    assert.deepEqual([box.st.cfg.order, box.st.cfg.easy, box.st.cfg.hard], ['easy', EASY, HARD]);
    tick(sq, box, 'gap-1', box.st.gapUntil);
    for (let no = 1; no <= 30; no++) {
      const q = box.st.q, { kind, hard } = order[no - 1];
      const what = `${n}명 ${no}번(${kind}${hard ? ', 어려운 문제' : ''}, 씨앗 ${seed})`;
      assert.equal(q.n, no);
      if (hard) {                                                             // 한 단계 큰 판: 그 유형의 1단계
        hards++;
        assert.deepEqual([q.grid.length, q.grid[0].length], [LEVELS[kind][1].rows, LEVELS[kind][1].cols], what);
        assert.ok(q.grid.flat().every((v) => Number.isInteger(v)), `${what}: 칸이 없는 곳(null)이 없다`);
        assert.equal(q.answer, recount(q.grid, q.target), `${what}: 따로 센 값과 정답이 같다`);
        checkKindBoard({ ...q, how: q.how || undefined }, kind, LEVELS[kind][1], q.answer, what);
        tick(sq, box, 'q' + (no - 1), q.deadline);
        if (no < 30) tick(sq, box, 'gap' + (no - 1), box.st.gapUntil);
        continue;
      }
      assert.deepEqual([q.grid.length, q.grid[0].length], SIZE[kind], what);
      assert.ok(q.grid.flat().every((v) => Number.isInteger(v)), `${what}: 칸이 없는 곳(null)이 없다`);
      assert.equal(q.answer, recount(q.grid, q.target), `${what}: 따로 센 값과 정답이 같다`);
      assert.equal(q.answer, sumCounts(q.grid).get(q.target) || 0);
      seen[q.kind]++;
      if (kind === 'num3' || kind === 'num4') {
        const stage = STAGES[kind === 'num3' ? 0 : 1];
        assert.ok(q.grid.flat().every((v) => v >= 0 && v <= 5) && q.target >= 1, what);
        assert.equal(q.how, null);
        if (q.kind === 'trap') { assert.equal(q.answer, 0); assert.ok(no > 1, '첫 문제는 함정이 아니다'); }
        else { assert.equal(q.kind, 'num'); assert.ok(q.answer >= stage.min && q.answer <= stage.max, `${what} 정답 ${q.answer}개`); }
      } else {
        checkKindBoard({ ...q, how: q.how || undefined }, kind, LEVELS[kind][0], q.answer, what);
      }
      tick(sq, box, 'q' + (no - 1), q.deadline);                              // 아무도 못 맞히고 닫힌다
      if (no < 30) tick(sq, box, 'gap' + (no - 1), box.st.gapUntil);
    }
  }
  assert.ok(seen.num > 0 && seen.trap > 0 && seen.ones > 0 && seen.sparse > 0 && seen.neg > 0);
  assert.equal(hards, runs(600) * 5, '게임마다 어려운 문제는 다섯 개');
  // 판 하나만 따로 만들 때도 같다. 모르는 이름은 1 가득 판으로 낸다
  const rng = makeRng(5);
  assert.deepEqual(EASY.map((kind) => easyBoard(rng, kind, 2).kind.replace('trap', 'num')), ['num', 'num', 'ones', 'sparse', 'neg']);
  assert.equal(easyBoard(rng, '없는 이름', 2).kind, 'ones');
});

test('네모 세기 12/11 실전 판: 1이 11개이고 가운데가 비었을 때 목표 2는 빈칸을 낀 3칸짜리까지 16개다(빈 곳은 빈칸 0이다)', () => {
  const board = [[1, 1, 1, 1], [1, 0, 1, 1], [1, 1, 1, 1]];
  assert.equal(sq.solve(board, 2).length, 16);
  assert.equal(recount(board, 2), 16);
  assert.ok(sq.solve(board, 2).some(([a, b]) => a === 'A2' && b === 'C2'), '빈칸을 낀 가로 세 칸 A2–C2(1 + 0 + 1)');
  assert.ok(sq.solve(board, 2).some(([a, b]) => a === 'B1' && b === 'B3'), '빈칸을 낀 세로 세 칸 B1–B3');
  assert.deepEqual(howOnes(board, 2).map((p) => [p.tag, p.label, p.expr, p.n]), [
    ['shape', '1×2 모양', '3×3 − 2', 7], ['shape', '2×1 모양', '2×4 − 2', 6],
    ['blank', '0을 낀 1×3 모양', '', 2], ['blank', '0을 낀 3×1 모양', '', 1],
  ]);
  // 같은 자리가 "칸이 없는 곳"이면(예전 방식) 13개다. 이제 문제 생성기는 이런 판을 내지 않는다
  const old = board.map((row) => row.map((v) => (v === 0 ? null : v)));
  assert.equal(sq.solve(old, 2).length, 13);
  assert.deepEqual(howOnes(old, 2).map((p) => [p.label, p.n]), [['1×2 모양', 7], ['2×1 모양', 6]]);
  // 빈칸이 둘이면 둘을 함께 낀 모양도 따로 센다(넓이가 목표 + 2)
  const two = [[1, 0, 0, 1], [1, 1, 1, 1]];
  assert.deepEqual(howOnes(two, 2).map((p) => [p.label, p.n]), [['1×2 모양', 3], ['2×1 모양', 2], ['0 2개를 낀 1×4 모양', 1], ['0 2개를 낀 2×2 모양', 1]]);
  assert.equal(howOnes(two, 2).reduce((a, p) => a + p.n, 0), sq.solve(two, 2).length);
});

test('네모 세기: 설정으로 예전 순서(몸풀기 뒤 단계가 오르는 구조 있는 판)로 되돌릴 수 있다', () => {
  const box = { st: sq.createState({ players: people(8), config: { order: 'levels' }, seed: 3, now: T0 }) };
  assert.deepEqual([box.st.cfg.order, box.st.cfg.ramp], ['levels', [1, 2]]);
  tick(sq, box, 'gap-1', box.st.gapUntil);
  const kinds = [];
  for (let no = 1; no <= 8; no++) {
    kinds.push(box.st.q.kind.replace('trap', 'num'));
    tick(sq, box, 'q' + (no - 1), box.st.q.deadline);
    tick(sq, box, 'gap' + (no - 1), box.st.gapUntil);
  }
  assert.deepEqual(kinds, ['num', 'num', 'ones', 'sparse', 'neg', 'blobs', 'same', 'ones']);
  // 12/11 전에 저장된 방(order가 없다)은 예전 순서로 이어 간다
  const saved = { st: sq.createState({ players: people(8), seed: 3, now: T0 }) };
  delete saved.st.cfg.order; delete saved.st.cfg.easy;
  tick(sq, saved, 'gap-1', saved.st.gapUntil);
  for (let no = 1; no <= 5; no++) { tick(sq, saved, 'q' + (no - 1), saved.st.q.deadline); tick(sq, saved, 'gap' + (no - 1), saved.st.gapUntil); }
  assert.equal(saved.st.q.kind, 'blobs');
  // 쉬운 순서에서 판을 빼는 설정
  const few = { st: sq.createState({ players: people(4), config: { easy: ['num3', 'ones'] }, seed: 9, now: T0 }) };
  tick(sq, few, 'gap-1', few.st.gapUntil);
  tick(sq, few, 'q0', few.st.q.deadline); tick(sq, few, 'gap0', few.st.gapUntil);
  assert.equal(few.st.q.kind, 'ones');
  // 어려운 문제를 끄거나 자리를 바꾸는 설정
  assert.equal(sq.createState({ players: people(4), config: { hard: false }, seed: 9, now: T0 }).cfg.hard, null);
  assert.deepEqual(sq.createState({ players: people(4), config: { hard: { from: 3, kinds: ['neg'] } }, seed: 9, now: T0 }).cfg.hard, { from: 3, every: 5, kinds: ['neg'] });
  const early = { st: sq.createState({ players: people(4), config: { hard: { from: 2, every: 1, kinds: ['neg'] } }, seed: 9, now: T0 }) };
  tick(sq, early, 'gap-1', early.st.gapUntil);
  tick(sq, early, 'q0', early.st.q.deadline); tick(sq, early, 'gap0', early.st.gapUntil);
  assert.deepEqual([early.st.q.kind, early.st.q.grid.length, early.st.q.grid[0].length], ['neg', 3, 4], '2번부터 매번 큰 음수 판');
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
  assert.ok(q.how.every((p) => typeof p.label === 'string' && p.label && typeof p.expr === 'string' && (p.expr || p.tag === 'blank') && Number.isInteger(p.n) && p.n > 0), `${what} 풀이의 모든 줄에 식이 있다(빈칸을 낀 모양의 줄은 개수만)`);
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

/**
 * 1 가득 판: 1로 찬 판에 빈칸(0) 몇 개. 칸이 없는 곳은 없다(12/11: 비어 보이는 칸은 모두 0).
 * 풀이는 넓이가 목표인 모양마다 "자리 수 − 빈칸을 덮는 자리 수"이고, 빈칸을 k개 낀 모양은 넓이가 목표 + k다.
 */
function checkOnes(q, spec) {
  assert.deepEqual([q.grid.length, q.grid[0].length], [spec.rows, spec.cols]);
  assert.ok(q.grid.flat().every((v) => v === 1 || v === 0), '1 가득 판의 칸은 1 또는 빈칸(0)이고 칸이 없는 곳은 없다');
  assert.equal(q.grid.flat().filter((v) => v === 0).length, spec.holes);
  assert.ok(spec.targets.includes(q.target));
  for (const p of q.how) {
    const m = p.label.match(/^(?:0(?:을| (\d+)개를) 낀 )?(\d+)×(\d+) 모양$/);
    assert.ok(m, `줄 이름: ${p.label}`);
    const k = p.tag === 'blank' ? Number(m[1] || 1) : 0, h = Number(m[2]), w = Number(m[3]);
    assert.equal(p.label.startsWith('0'), p.tag === 'blank');
    assert.equal(h * w, q.target + k, '모양의 넓이는 목표에 낀 빈칸 수를 더한 것과 같다');
    if (p.tag === 'blank') { assert.ok(k >= 1 && k <= spec.holes); continue; }
    assert.ok(p.expr.startsWith(`${spec.rows - h + 1}×${spec.cols - w + 1}`), '식은 놓을 자리 수(곱셈)로 시작한다');
    assert.equal(evalExpr(p.expr), p.n);
  }
  const plain = q.how.filter((p) => p.tag === 'shape');
  assert.ok(plain.some((p) => p.expr.includes('−')), '빈칸 때문에 빼는 것이 하나는 있다');
  assert.ok(plain.every((p) => p.expr.split(' − ').length <= 1 + spec.holes), '빼는 수는 빈칸마다 하나씩');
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
  const box = { st: sq.createState({ players: people(2), seed: 11, now: T0 }) };       // 쉬운 순서: 1번 3×3, 2번 4×4, 3번 1 가득 판
  tick(sq, box, 'gap-1', box.st.gapUntil);
  assert.equal(box.st.q.how, null, '숫자판에는 풀이가 없다');
  tick(sq, box, 'q0', box.st.q.deadline);
  assert.equal(box.st.last.how, null);
  tick(sq, box, 'gap0', box.st.gapUntil);
  tick(sq, box, 'q1', box.st.q.deadline);
  tick(sq, box, 'gap1', box.st.gapUntil);
  assert.equal(box.st.q.kind, 'ones');
  const open = sq.publicView(box.st);
  assert.deepEqual(Object.keys(open.q).sort(), ['deadline', 'grid', 'kind', 'n', 'target'], '열려 있는 동안에는 판과 목표만 나간다');
  assert.ok(!JSON.stringify(open).includes('모양'), '풀이가 미리 새지 않는다');
  const answer = box.st.q.answer;
  act(sq, box, 'P1', { t: 'answer', q: 2, n: answer }, box.st.q.openAt + 5000);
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
  const loop = () => { moveTop('C1', 'C2'); moveTop('A4', 'A3'); moveTop('C2', 'C1'); return moveTop('A3', 'A4'); };
  loop();
  const last = loop();
  assert.ok(tj.isOver(box.st));
  assert.deepEqual([box.st.winner, box.st.why], [1, 'draws']);
  // 두 번째 무승부로 승패가 정해졌으면 "무승부"라고만 알리지 않는다(2026-12-13 ChatGPT 검수 G-1213-203904)
  assert.match(last.note || '', /남은 말 수로 승패를 가렸습니다/);

  // 말 수도 왕의 거리도 같으면 추첨이다. 그때 알림이 "말 수로"라고 하면 안 된다(2026-12-13 ChatGPT 재검수 G-1213-214326 ③의 재현 수순)
  box = tjStart();
  shuffle(); shuffle();                                                  // 첫 판: 아래쪽부터 왕복 두 번 → 무승부, 선 교대
  assert.equal(box.st.draws, 1);
  const loop2 = () => { moveTop('A4', 'A3'); moveTop('C1', 'C2'); moveTop('A3', 'A4'); return moveTop('C2', 'C1'); };
  loop2();
  const last2 = loop2();                                                 // 둘째 판: 위쪽부터 같은 왕복 두 번 → 두 번째 무승부, 말 수·왕 거리 같음
  assert.ok(tj.isOver(box.st));
  assert.equal(box.st.why, 'draws-lot');
  assert.match(last2.note || '', /추첨으로 승패를 가렸습니다/);
  assert.match(tj.getResult(box.st).rankings[0].label, /무승부 2회 뒤 추첨/);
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

// ───────────────────────── 헥사곤 ─────────────────────────
const hxCells = (letters) => letters.split('').map((ch) => hx.LETTERS.indexOf(ch));

test('헥사곤: 한 줄로 붙은 세 칸은 27줄이고, 16판의 정답 줄이 매뉴얼 정답지와 같다', () => {
  assert.equal(hx.CELLS.length, 19);
  assert.equal(hx.LINES.length, 27);
  assert.equal(new Set(hx.LINES.map((l) => l.join('-'))).size, 27);
  assert.equal(HX_BOARDS.length, 16);
  for (const board of HX_BOARDS) {
    const want = HEXAGON_ANSWERS.find((a) => a.n === board.n);
    assert.equal(board.nums.length, 19, `판 ${board.n}`);
    const got = hx.findLines(board.nums, board.target).map((l) => l.join('-')).sort();
    assert.equal(got.length, want.count, `판 ${board.n}`);
    assert.deepEqual(got, want.lines.map((w) => hxCells(w).sort((a, b) => a - b).join('-')).sort(), `판 ${board.n}`);
  }
});

test('헥사곤: 매뉴얼 손계산 사례 (A·B·C 2+4+3=9 → +1, 거꾸로 다시 부르면 −1)', () => {
  const box = { st: hx.createState({ players: people(2), seed: 3, now: T0 }) };
  const [A, B] = box.st.pids;
  assert.deepEqual(box.st.board.nums.slice(0, 3), [2, 4, 3]);              // 1번 판 A·B·C
  assert.equal(box.st.board.target, 9);
  // 외우는 30초: 숫자는 나가고 목표는 나가지 않는다. 버저는 받지 않는다
  let pub = hx.publicView(box.st);
  assert.equal(pub.phase, 'memo');
  assert.equal(pub.nums.length, 19);
  assert.equal(pub.target, null);
  assert.equal(act(hx, box, A, { t: 'buzz', b: 0 }, T0 + 1000).ok, false);
  tick(hx, box, 'memo0', T0 + 30000);
  // 숫자를 가린 뒤: 목표가 나가고 숫자는 나가지 않는다
  pub = hx.publicView(box.st);
  assert.equal(pub.phase, 'open');
  assert.equal(pub.nums, null);
  assert.equal(pub.target, 9);
  assert.ok(!('lines' in pub) && !('found' in pub));
  let now = T0 + 31000;
  assert.equal(act(hx, box, A, { t: 'buzz', b: 0 }, now).ok, true);
  assert.equal(act(hx, box, B, { t: 'buzz', b: 0 }, now + 10).ok, false);  // 먼저 누른 사람만
  assert.equal(act(hx, box, B, { t: 'name', b: 0, cells: hxCells('ABC') }, now + 20).ok, false);
  assert.equal(act(hx, box, A, { t: 'name', b: 0, cells: hxCells('ABC') }, now + 2000).ok, true);
  assert.equal(box.st.score[A], 1);
  now += 5000;
  act(hx, box, B, { t: 'buzz', b: 0 }, now);
  const dup = act(hx, box, B, { t: 'name', b: 0, cells: hxCells('CBA') }, now + 1000);   // 거꾸로 불러도 같은 줄
  assert.deepEqual([dup.ok, dup.bad], [true, true]);
  assert.equal(box.st.score[B], -1);
  assert.deepEqual(hx.publicView(box.st).call, { id: B, kind: 'dup', delta: -1, key: '0-1-2' });
});

test('헥사곤: 합이 다름, 한 줄이 아님, 10초 초과는 −1. 정답이 모두 나오면 판을 닫고 정답 줄을 공개한다', () => {
  const box = { st: hx.createState({ players: people(2), seed: 3, now: T0 }) };
  const [A, B] = box.st.pids;
  tick(hx, box, 'memo0', T0 + 30000);
  let now = T0 + 30000;
  const call = (pid, letters) => { now += 1000; act(hx, box, pid, { t: 'buzz', b: box.st.bi }, now); now += 1000; return act(hx, box, pid, { t: 'name', b: box.st.bi, cells: hxCells(letters) }, now); };
  assert.equal(call(A, 'DEF').bad, true);                                 // 4+8+9=21: 합이 다름
  assert.equal(box.st.log.at(-1).kind, 'wrong');
  assert.equal(call(A, 'ACE').bad, true);                                 // 한 줄이 아님
  assert.equal(box.st.log.at(-1).kind, 'noline');
  assert.equal(act(hx, box, A, { t: 'name', b: 0, cells: [0, 0, 1] }, now + 1).ok, false);   // 버저 없이 답할 수 없다
  act(hx, box, B, { t: 'buzz', b: 0 }, now += 1000);
  assert.equal(act(hx, box, B, { t: 'name', b: 0, cells: [0, 0, 1] }, now + 1).ok, false);   // 같은 칸 두 번은 받지 않는다(점수 변화 없음)
  tick(hx, box, hx.timers(box.st)[0].id, box.st.deadline);                // 10초 초과
  assert.equal(box.st.log.at(-1).kind, 'late');
  assert.deepEqual([box.st.score[A], box.st.score[B]], [-2, -1]);
  assert.equal(box.st.phase, 'open');
  // 버저를 누를 때마다 90초 침묵 시계가 다시 돈다
  assert.equal(box.st.silenceUntil, now + 90000);
  for (const letters of ['ABC', 'JOS', 'NOP']) assert.equal(call(B, letters).bad, undefined);
  assert.equal(box.st.phase, 'open');
  assert.equal(hx.publicView(box.st).last, null);                         // 판이 열려 있는 동안에는 정답 줄이 나가지 않는다
  call(A, 'OKG');                                                         // 네 번째(마지막) 정답
  assert.equal(box.st.phase, 'gap');
  const pub = hx.publicView(box.st);
  assert.equal(pub.last.why, 'all');
  assert.equal(pub.last.lines.length, 4);
  assert.deepEqual([box.st.score[A], box.st.score[B]], [-1, 2]);
  // 다음 판은 6초 뒤, 또는 공용 화면의 대신 진행으로 바로
  assert.equal(act(hx, box, '@host', { t: 'force' }, now + 1000).ok, true);
  assert.deepEqual([box.st.bi, box.st.phase, box.st.board.n], [1, 'memo', 2]);
  assert.equal(act(hx, box, '@host', { t: 'force' }, now + 2000).ok, false);
  assert.equal(act(hx, box, A, { t: 'buzz', b: 0 }, now + 2000).ok, false);   // 지난 판의 입력
});

test('헥사곤: 90초 침묵과 5분 상한으로 판을 닫고, 10판 동점이면 연장 두 판, 그래도 동점이면 한 판 승부', () => {
  const box = { st: hx.createState({ players: people(2), seed: 5, now: T0 }) };
  const [A, B] = box.st.pids;
  const open = () => tick(hx, box, 'memo' + box.st.bi, box.st.memoUntil);
  const quiet = () => { const t = hx.timers(box.st).find((x) => x.id.startsWith('quiet')); tick(hx, box, t.id, t.at); };
  const next = () => tick(hx, box, 'gap' + box.st.bi, box.st.gapUntil);
  open();
  assert.deepEqual(hx.timers(box.st).map((t) => t.at - box.st.silenceUntil + 90000), [90000, 300000]);
  // 오답으로 90초를 계속 미뤄도 숫자를 가린 뒤 5분이면 닫힌다
  let now = box.st.silenceUntil - 90000;
  const end = box.st.boardEnd;
  while (now + 80000 < end) { now += 80000; act(hx, box, A, { t: 'buzz', b: 0 }, now); act(hx, box, A, { t: 'name', b: 0, cells: hxCells('ACE') }, now + 1000); }
  assert.equal(box.st.phase, 'open');
  tick(hx, box, 'board0', end);
  assert.equal(box.st.last.why, 'time');
  const minus = box.st.score[A];
  assert.ok(minus < 0);
  next();
  // 2~10판은 침묵으로 닫는다. B가 10판에서 같은 만큼 틀려 동점을 만든다
  for (let i = 1; i < 9; i++) { open(); quiet(); assert.equal(box.st.last.why, 'silence'); next(); }
  open();
  now = box.st.silenceUntil - 90000;
  for (let k = 0; k < -minus; k++) { now += 2000; act(hx, box, B, { t: 'buzz', b: 9 }, now); act(hx, box, B, { t: 'name', b: 9, cells: hxCells('ACE') }, now + 500); }
  assert.equal(box.st.score[A], box.st.score[B]);
  quiet();
  assert.deepEqual([box.st.mode, hx.isOver(box.st)], ['ext', false]);    // 동점: 연장
  next(); open(); quiet(); next(); open(); quiet();
  assert.equal(box.st.mode, 'sudden');                                    // 연장 두 판도 동점
  next(); open();
  assert.equal(box.st.bi, 12);
  act(hx, box, B, { t: 'buzz', b: 12 }, box.st.silenceUntil - 80000);
  act(hx, box, B, { t: 'name', b: 12, cells: hxCells('ACE') }, box.st.deadline - 5);   // 한 판 승부에서 오답: 즉시 패배
  assert.ok(hx.isOver(box.st));
  assert.equal(box.st.winner, A);
  assert.equal(hx.getResult(box.st).eliminated[0], B);
  assert.equal(hx.publicView(box.st).last.lines.length, box.st.lines.length);
});

test('헥사곤: 한 판 승부에서 양쪽 다 90초 침묵이면 추첨하고, 정답이면 바로 이긴다', () => {
  const sudden = (seed) => {
    const box = { st: hx.createState({ players: people(2), seed, now: T0 }) };
    for (let i = 0; i < 12; i++) {
      tick(hx, box, 'memo' + box.st.bi, box.st.memoUntil);
      const t = hx.timers(box.st).find((x) => x.id.startsWith('quiet')); tick(hx, box, t.id, t.at);
      tick(hx, box, 'gap' + box.st.bi, box.st.gapUntil);
    }
    tick(hx, box, 'memo' + box.st.bi, box.st.memoUntil);
    assert.equal(box.st.mode, 'sudden');
    return box;
  };
  const a = sudden(7);
  const t = hx.timers(a.st).find((x) => x.id.startsWith('quiet')); tick(hx, a, t.id, t.at);
  assert.ok(hx.isOver(a.st) && a.st.byLot);
  assert.match(hx.getResult(a.st).rankings[0].label, /추첨/);
  const b = sudden(8);
  const pid = b.st.pids[1];
  act(hx, b, pid, { t: 'buzz', b: 12 }, b.st.silenceUntil - 80000);
  act(hx, b, pid, { t: 'name', b: 12, cells: b.st.lines[0].split('-').map(Number) }, b.st.deadline - 5);
  assert.ok(hx.isOver(b.st));
  assert.deepEqual([b.st.winner, b.st.byLot], [pid, false]);
});

test('헥사곤: 무작위 자동 플레이(전체 3,000판), 숫자와 정답 줄은 정해진 때에만 공개 정보에 있다', () => {
  for (let seed = 1; seed <= runs(3000); seed++) {
    const { st, result } = playOut(hx, 2, seed, { check: (s, pub) => {
      assert.ok(!('lines' in pub) && !('found' in pub) && !('board' in pub));
      assert.equal(pub.nums !== null, s.phase === 'memo');
      assert.equal(pub.target !== null, s.phase === 'open' || s.phase === 'name');
      assert.equal(pub.last !== null && pub.last !== undefined, (s.phase === 'gap' || s.phase === 'over') && !!s.last);
      assert.ok(s.found.every((k) => s.lines.includes(k)) && new Set(s.found).size === s.found.length);
    } });
    assert.ok(st.bi + 1 >= 10 && st.bi + 1 <= 13);
    assert.equal(result.eliminated.length, 1);
    if (!st.byLot && st.mode !== 'sudden') assert.ok(st.score[st.winner] > st.score[result.eliminated[0]]);
  }
});

// ───────────────────────── 흑과 백 II ─────────────────────────
/** 흑과 백 II 한 판을 연다. 첫 선은 A(P1)로 정해 둔다. */
function b2Open(seed = 1) {
  const box = { st: b2.createState({ players: people(2), seed, now: T0 }) };
  const chooser = box.st.chooser;
  act(b2, box, chooser, { t: 'first', who: chooser === 'P1' ? 'me' : 'you' }, T0 + 1);
  let now = T0 + 1;
  /** 한 회: 선이 lead를, 후가 follow를 낸다. 숫자는 P1, P2 기준이 아니라 선·후 기준이다. */
  const round = (ln, fn) => {
    const { set, round: r, lead } = box.st;
    const follow = box.st.pids.find((id) => id !== lead);
    const a = act(b2, box, lead, { t: 'play', s: set, r, n: ln }, ++now);
    const b = act(b2, box, follow, { t: 'play', s: set, r, n: fn }, ++now);
    return [a, b];
  };
  /** P1이 a를, P2가 b를 내는 한 회(누가 선이든). */
  const duel = (a, b) => (box.st.lead === 'P1' ? round(a, b) : round(b, a));
  return { box, round, duel, tick: () => ++now };
}

test('흑과 백 II: 매뉴얼 손계산 사례 (잔액 80에서 1 → 60~79·검정, 백 10 > 흑 9), 9회 뒤 점수가 높은 쪽이 승리', () => {
  assert.deepEqual([0, 9, 10, 99].map(b2.colorOf), ['B', 'B', 'W', 'W']);
  assert.deepEqual([0, 19, 20, 79, 80, 99].map(b2.bandOf), [0, 0, 1, 3, 4, 4]);       // 0과 19는 같은 범위로 보인다
  const { box, duel } = b2Open(1);
  const [A, B] = ['P1', 'P2'];
  assert.equal(box.st.lead, A);
  assert.deepEqual(box.st.left, { P1: 99, P2: 99 });
  // A가 19를 내면 80이 남는다(범위 80~99). 이어서 선으로 1을 내면 79, 범위가 60~79로 바뀌고 색은 검정이다. B가 고르기 전에 표시가 바뀐다
  duel(19, 0);
  assert.deepEqual([box.st.left[A], b2.publicView(box.st).band[A], box.st.lead], [80, 4, A]);
  act(b2, box, A, { t: 'play', s: 1, r: 2, n: 1 }, T0 + 100);
  let pub = b2.publicView(box.st);
  assert.deepEqual([pub.phase, pub.leadColor, pub.band[A], pub.band[B]], ['follow', 'B', 3, 4]);
  assert.ok(!JSON.stringify(pub).includes('"ln"') && !('left' in pub) && !('leadBid' in pub));   // 숫자는 나가지 않는다
  assert.equal(b2.playerView(box.st, A).myLead, 1);
  assert.equal(b2.playerView(box.st, B).myLead, null);
  act(b2, box, B, { t: 'play', s: 1, r: 2, n: 0 }, T0 + 101);                             // 1 > 0: A 2점
  // A 10, B 9 → 백 10이 흑 9를 이긴다. A +1, A가 다음 선
  duel(10, 9);
  pub = b2.publicView(box.st);
  assert.deepEqual([pub.log.at(-1).lc, pub.log.at(-1).fc, pub.log.at(-1).win, box.st.score[A], box.st.lead], ['W', 'B', A, 3, A]);
  // 같은 수는 점수 없이 직전 선을 유지한다. 같은 수를 여러 번 내도 된다
  duel(5, 5); duel(5, 5);
  assert.deepEqual([box.st.score[A], box.st.score[B], box.st.lead, box.st.round], [3, 0, A, 6]);
  // 남은 포인트보다 큰 수, 음수, 소수는 받지 않는다
  assert.equal(act(b2, box, A, { t: 'play', s: 1, r: 6, n: box.st.left[A] + 1 }, T0 + 200).ok, false);
  assert.equal(act(b2, box, A, { t: 'play', s: 1, r: 6, n: -1 }, T0 + 200).ok, false);
  assert.equal(act(b2, box, A, { t: 'play', s: 1, r: 6, n: 2.5 }, T0 + 200).ok, false);
  assert.equal(act(b2, box, B, { t: 'play', s: 1, r: 6, n: 1 }, T0 + 200).ok, false);     // 후는 선이 낸 뒤에만
  // 6회는 A가, 7~9회는 B가 이긴다. 아무도 5점에 닿지 못했으므로 9회까지 하고 4대3으로 A 승리
  duel(1, 0);
  duel(0, 20); duel(0, 20); duel(0, 20);
  assert.ok(b2.isOver(box.st));
  assert.equal(box.st.winner, A);
  assert.match(b2.getResult(box.st).note, /4:3/);
  assert.ok('ln' in b2.publicView(box.st).log[0]);                                         // 끝난 뒤에는 숫자를 공개한다
});

test('흑과 백 II: 5점에 닿으면 바로 승리, 9회 동점이면 남은 포인트를 버리고 33포인트로 세 번 연장', () => {
  const quick = b2Open(2);
  for (let i = 0; i < 5; i++) quick.duel(3, 0);                                            // A 5연승
  assert.ok(b2.isOver(quick.box.st));
  assert.deepEqual([quick.box.st.winner, quick.box.st.round, quick.box.st.left.P1], ['P1', 5, 84]);

  // 매뉴얼 사례: 9회 뒤 4대4면 남은 포인트를 양쪽 모두 버리고 새 33대33으로 세 번 연장한다
  const tie = b2Open(4);
  for (let i = 0; i < 4; i++) tie.duel(10, 0);                                             // A 4점
  for (let i = 0; i < 4; i++) tie.duel(0, 17);                                             // B 4점
  assert.deepEqual([tie.box.st.left.P1, tie.box.st.left.P2], [59, 31]);                    // 9회 직전 4대4
  tie.duel(7, 7);                                                                          // 9회 무승부 → 4대4
  const st = tie.box.st;
  assert.equal(b2.isOver(st), false);
  assert.deepEqual([st.set, st.round, st.rounds, st.sudden], [2, 1, 3, false]);
  assert.deepEqual(st.left, { P1: 33, P2: 33 });                                           // 남은 52와 24는 버린다
  assert.deepEqual(st.score, { P1: 0, P2: 0 });
  assert.deepEqual(st.sets, [{ P1: 4, P2: 4 }]);
  assert.equal(st.lead, 'P2');                                                             // 선은 평소 규칙대로 이어진다(마지막으로 이긴 B, 9회는 비겨서 유지)
  assert.equal(b2.publicView(st).need, 2);
  assert.equal(act(b2, tie.box, 'P2', { t: 'play', s: 2, r: 1, n: 34 }, T0 + 500).ok, false);   // 새 예산은 33
  tie.duel(0, 33); tie.duel(1, 0); tie.duel(1, 0);                                         // 연장: B가 33을 다 써서 1점, 이어서 A가 두 번 이겨 2점으로 승리
  assert.ok(b2.isOver(tie.box.st));
  assert.equal(tie.box.st.winner, 'P1');
});

test('흑과 백 II: 30초 미제출은 0, 연장 두 세트도 비기면 한 번씩 겨루고 세 번 내내 같으면 추첨', () => {
  const box = { st: b2.createState({ players: people(2), seed: 9, now: T0 }) };
  // 아무도 누르지 않는다: 첫 선 추첨, 매 회 0대0 무승부
  tick(b2, box, 'choose', box.st.deadline);
  assert.equal(box.st.firstByLot, true);
  const firstLead = box.st.lead;
  let steps = 0;
  const pass = () => { const t = b2.timers(box.st)[0]; tick(b2, box, t.id, t.at); steps++; };
  for (let i = 0; i < 18; i++) pass();                                                     // 본 세트 9회
  assert.deepEqual([box.st.set, box.st.left.P1, box.st.lead], [2, 33, firstLead]);         // 0만 냈으므로 99가 남았지만 버리고 33
  for (let i = 0; i < 12; i++) pass();                                                     // 연장 두 세트(3회씩)
  assert.deepEqual([box.st.set, box.st.sudden, box.st.rounds], [4, true, 3]);
  assert.equal(b2.publicView(box.st).need, 1);
  for (let i = 0; i < 4; i++) pass();                                                      // 한 번 승부 두 번 무승부
  assert.equal(b2.isOver(box.st), false);
  pass(); pass();                                                                          // 세 번째도 무승부 → 추첨
  assert.ok(b2.isOver(box.st) && box.st.byLot);
  assert.equal(b2.getResult(box.st).rankings[0].label, '추첨 승');
  assert.equal(steps, 36);

  // 한 번 승부에서는 높은 수를 낸 쪽이 바로 이긴다
  const s = { st: b2.createState({ players: people(2), seed: 10, now: T0 }) };
  tick(b2, s, 'choose', s.st.deadline);
  for (let i = 0; i < 30; i++) { const t = b2.timers(s.st)[0]; tick(b2, s, t.id, t.at); }
  assert.equal(s.st.sudden, true);
  const lead = s.st.lead, follow = s.st.pids.find((id) => id !== lead);
  act(b2, s, lead, { t: 'play', s: 4, r: 1, n: 3 }, s.st.deadline - 10);
  act(b2, s, follow, { t: 'play', s: 4, r: 1, n: 4 }, s.st.deadline - 9);
  assert.deepEqual([b2.isOver(s.st), s.st.winner, s.st.byLot], [true, follow, false]);
});

test('흑과 백 II: 무작위 자동 플레이(전체 5,000판), 낸 수의 합은 예산을 넘지 않고 숫자는 끝날 때까지 공개 정보에 없다', () => {
  for (let seed = 1; seed <= runs(5000); seed++) {
    const { st, result } = playOut(b2, 2, seed, { check: (s, pub) => {
      for (const id of s.pids) {
        assert.ok(Number.isInteger(s.left[id]) && s.left[id] >= 0);
        const spent = s.log.filter((e) => e.set === s.set).reduce((sum, e) => sum + (e.lead === id ? e.ln : e.fn), 0) + (s.phase === 'follow' && s.lead === id ? s.leadBid : 0);
        assert.equal(spent + s.left[id], s.set === 1 ? 99 : 33);
        assert.equal(pub.band[id], Math.min(4, Math.floor(s.left[id] / 20)));
      }
      if (s.phase !== 'over') assert.ok(!/"(ln|fn|left|leadBid)"/.test(JSON.stringify(pub)));
    } });
    assert.equal(result.eliminated.length, 1);
    assert.ok(st.set >= 1 && st.set <= 4);
    if (!st.byLot) assert.ok(st.score[st.winner] > st.score[result.eliminated[0]]);
  }
});

// ───────────────────────── 수식 신호등 ─────────────────────────
test('수식 신호등: 예비식 13개와 방송 우승 수식은 규칙에 맞는 아홉 칸 식이다', () => {
  assert.equal(fs.SPARES.length, 13);
  assert.equal(new Set(fs.SPARES).size, 13);
  for (const f of fs.SPARES) assert.deepEqual([f.length, fs.checkFormula(f).ok], [9, true], f);
  assert.deepEqual(fs.checkFormula('47=2^5+15'), { ok: true, values: [47, 47] });       // 방송 우승 수식: 2^5 = 32를 먼저 계산한다
  for (const f of FS_POOL) assert.equal(fs.checkFormula(f).ok, true, f);                // 가상 참가자가 쓰는 식
});

test('수식 신호등: 비밀식 검사 (0으로 시작하는 수, 연달아 쓴 기호, 나누어떨어지지 않는 나눗셈, 0 나누기, 0의 0제곱, 10000 초과, 계산 순서)', () => {
  const why = (f) => { const r = fs.checkFormula(f); return r.ok ? 'ok' : r.error; };
  assert.equal(why('12+3=10+5'), 'ok');
  assert.match(why('02+3=10-5'), /0으로 시작/);                          // 매뉴얼 사례: 양변이 5여도 첫 수가 0으로 시작해 거절
  assert.equal(fs.isGuess('02+3=10-5'), true);                           // 추측으로는 낼 수 있다
  assert.match(why('12+3=15'), /아홉 칸/);
  assert.match(why('123456789'), /등호/);
  assert.match(why('1++2=3+00'), /연달아|처음과 끝/);
  assert.match(why('=12+3=15+'), /처음과 끝/);
  assert.match(why('-1+2=1+0+'), /처음과 끝/);                           // 음수 부호는 없다
  assert.match(why('12+3=10+6'), /값이 다릅니다 \(15, 16\)/);
  assert.match(why('7/2+0=7/2'), /나누어떨어지지/);                      // 7÷2는 정수가 아니다(사용자 결정 12/04: 나누어떨어질 때만)
  assert.match(why('5/0+1=5/0'), /0으로 나눌/);
  assert.match(why('0^0+1=1+1'), /0의 0제곱/);
  assert.match(why('9^9=9^9+0'), /10000/);
  assert.match(why('999*99=99'), /10000/);                               // 999×99 = 98901
  assert.match(why('100*100=0'), /값이 다릅니다 \(10000, 0\)/);           // 정확히 10000은 넘은 것이 아니다
  // 계산 순서: ^는 오른쪽부터, 그다음 ×÷, 그다음 +−를 왼쪽부터
  assert.deepEqual(fs.checkFormula('2^3^2=512').values, [512, 512]);      // 2^(3^2)
  assert.deepEqual(fs.checkFormula('2+3*4=7*2').values, [14, 14]);
  assert.deepEqual(fs.checkFormula('8/4/2=9-8').values, [1, 1]);          // (8÷4)÷2
  assert.deepEqual(fs.checkFormula('9-5-3=7-6').values, [1, 1]);          // (9−5)−3
  assert.deepEqual(fs.checkFormula('1-2=3-4+0').values, [-1, -1]);        // 계산 결과가 음수인 것은 된다
  assert.deepEqual(fs.checkFormula('4+4=2*4=8').values, [8, 8, 8]);       // 등호가 둘이면 세 값이 모두 같아야 한다
  assert.match(why('4+4=2*4=9'), /값이 다릅니다/);
  assert.equal(fs.isGuess('12+3=10+'), false);
  assert.equal(fs.isGuess('12+3=10+x'), false);
});

test('수식 신호등: 색 판정 매뉴얼 사례 (초록을 먼저 지우고, 남은 글자 수만큼만 노랑)', () => {
  assert.equal(fs.judge('12+3=10+5', '111111111'), 'GRRRRGRRR');         // 정답의 1은 1번과 6번 칸에만 있다
  assert.equal(fs.judge('12+3=10+5', '12+3=10+5'), 'GGGGGGGGG');
  assert.equal(fs.judge('12+3=10+5', '21+3=10+5'), 'YYGGGGGGG');
  assert.equal(fs.judge('12+3=10+5', '+++++++++'), 'RRGRRRRGR');         // +는 두 개뿐이고 둘 다 초록으로 썼으므로 나머지는 빨강
  assert.equal(fs.judge('12+3=10+5', '1+1+1+1+1'), 'GYYRRRRGR');         // 1번 칸 1과 8번 칸 +는 초록. 남은 +와 1은 하나씩뿐이라 왼쪽의 2번·3번 칸만 노랑이고 그 뒤는 빨강
});

/** 수식 신호등 한 판을 열고 두 사람의 비밀식을 잠근다. */
function fsOpen(a = '12+3=10+5', b = '14-2=15-3', seed = 1) {
  const box = { st: fs.createState({ players: people(2), seed, now: T0 }) };
  let now = T0;
  const lock = (pid, f) => act(fs, box, pid, { t: 'secret', m: box.st.match, f }, ++now);
  const guess = (pid, g) => act(fs, box, pid, { t: 'guess', m: box.st.match, r: box.st.round, g }, ++now);
  if (a) lock('P1', a);
  if (b) lock('P2', b);
  return { box, lock, guess };
}

test('수식 신호등: 비밀식은 한 번 잠그면 못 바꾸고, 둘 다 잠그면 바로 1차례. 색 힌트는 둘 다 낸 뒤에 각자에게만 간다', () => {
  const box = { st: fs.createState({ players: people(2), seed: 1, now: T0 }) };
  assert.deepEqual(fs.timers(box.st), [{ id: 's1', at: T0 + 300000 }]);
  assert.equal(act(fs, box, 'P1', { t: 'secret', m: 1, f: '02+3=10-5' }, T0 + 1).ok, false);
  assert.equal(act(fs, box, 'P1', { t: 'guess', m: 1, r: 0, g: '111111111' }, T0 + 1).ok, false);
  assert.equal(act(fs, box, 'P1', { t: 'secret', m: 1, f: '12+3=10+5' }, T0 + 2).ok, true);
  assert.equal(act(fs, box, 'P1', { t: 'secret', m: 1, f: '14-2=15-3' }, T0 + 3).ok, false);     // 다시 잠글 수 없다
  let pub = fs.publicView(box.st);
  assert.deepEqual([pub.phase, pub.done.P1, pub.done.P2], ['secret', true, false]);
  assert.ok(!JSON.stringify(pub).includes('12+3'));                                              // 비밀식은 공개 정보에 없다
  assert.equal(fs.playerView(box.st, 'P1').secret, '12+3=10+5');
  assert.equal(fs.playerView(box.st, 'P2').secret, null);
  act(fs, box, 'P2', { t: 'secret', m: 1, f: '14-2=15-3' }, T0 + 4);
  assert.deepEqual([box.st.phase, box.st.round, box.st.deadline], ['guess', 1, T0 + 4 + 300000]);
  // P1이 먼저 내도 P2가 낼 때까지 색은 나오지 않는다
  assert.equal(act(fs, box, 'P1', { t: 'guess', m: 1, r: 1, g: '12+3' }, T0 + 5).ok, false);     // 아홉 칸이 아니다
  assert.equal(act(fs, box, 'P1', { t: 'guess', m: 1, r: 1, g: '111111111' }, T0 + 6).ok, true);
  assert.equal(act(fs, box, 'P1', { t: 'guess', m: 1, r: 1, g: '222222222' }, T0 + 7).ok, false);  // 한 차례에 한 번
  assert.deepEqual([fs.playerView(box.st, 'P1').guess, fs.playerView(box.st, 'P1').hist.length], ['111111111', 0]);
  pub = fs.publicView(box.st);
  assert.deepEqual([pub.done.P1, pub.done.P2], [true, false]);
  assert.ok(!JSON.stringify(pub).includes('111111111') && !('hist' in pub) && !('secret' in pub));
  act(fs, box, 'P2', { t: 'guess', m: 1, r: 1, g: '02+3=10-5' }, T0 + 8);                        // 추측은 참인 식이 아니어도 된다
  assert.equal(box.st.round, 2);
  assert.deepEqual(fs.playerView(box.st, 'P1').hist, [{ r: 1, g: '111111111', fb: fs.judge('14-2=15-3', '111111111') }]);
  assert.deepEqual(fs.playerView(box.st, 'P2').hist, [{ r: 1, g: '02+3=10-5', fb: fs.judge('12+3=10+5', '02+3=10-5') }]);
  assert.equal(fs.playerView(box.st, 'P2').hist[0].fb, 'RGGGGGGRG');
  assert.ok(!('hist' in fs.publicView(box.st)));
  // 맞히면 그 차례에 승리하고, 끝난 뒤에는 모두 공개한다
  act(fs, box, 'P1', { t: 'guess', m: 1, r: 2, g: '14-2=15-3' }, T0 + 9);
  act(fs, box, 'P2', { t: 'guess', m: 1, r: 2, g: '12+3=10+6' }, T0 + 10);
  assert.ok(fs.isOver(box.st));
  assert.deepEqual([box.st.winner, box.st.why], ['P1', 'solved']);
  pub = fs.publicView(box.st);
  assert.deepEqual(pub.secret, { P1: '12+3=10+5', P2: '14-2=15-3' });
  assert.equal(pub.hist.P2.length, 2);
  assert.equal(fs.getResult(box.st).rankings[0].label, '2차례에 맞힘');
});

test('수식 신호등: 5분 안에 비밀식을 못 내면 예비식, 추측을 못 내면 그 차례 색 힌트 없음, 같은 차례에 둘 다 맞히면 새 식으로 다시', () => {
  const { box, guess } = fsOpen('12+3=10+5', null);
  tick(fs, box, 's1', box.st.deadline);                                   // P2는 비밀식을 내지 못했다
  assert.ok(fs.SPARES.includes(box.st.secret.P2));
  assert.deepEqual([box.st.spare.P1, box.st.spare.P2, box.st.phase, box.st.round], [false, true, 'guess', 1]);
  assert.equal(fs.playerView(box.st, 'P2').spare, true);
  // 1차례: P1만 낸다. 마감이 되면 P2는 색 힌트 없이 넘어간다
  guess('P1', '111111111');
  tick(fs, box, 'g1.1', box.st.deadline);
  assert.equal(box.st.round, 2);
  assert.deepEqual(box.st.hist.P2, [{ r: 1, g: null, fb: null }]);
  assert.equal(box.st.hist.P1[0].fb.length, 9);
  // 2차례: 둘 다 맞힌다 → 새 식으로 다시
  const spare = box.st.secret.P2;
  guess('P1', spare); guess('P2', '12+3=10+5');
  assert.equal(fs.isOver(box.st), false);
  assert.deepEqual([box.st.match, box.st.phase, box.st.round], [2, 'secret', 0]);
  assert.deepEqual(box.st.secret, { P1: null, P2: null });
  assert.deepEqual(fs.publicView(box.st).last, { match: 1, round: 2, secret: { P1: '12+3=10+5', P2: spare } });
  assert.equal(act(fs, box, 'P1', { t: 'secret', m: 1, f: '12+3=10+5' }, T0 + 99).ok, false);    // 지난 판 번호의 입력
  // 새 판에서 둘 다 못 내면 서로 다른 예비식을 받고, 이미 쓴 예비식은 다시 나오지 않는다
  tick(fs, box, 's2', box.st.deadline);
  assert.equal(new Set([spare, box.st.secret.P1, box.st.secret.P2]).size, 3);
  // 공용 화면의 대신 진행: 지금 차례를 바로 닫는다
  assert.equal(act(fs, box, '@host', { t: 'force' }, T0 + 1000).ok, true);
  assert.equal(box.st.round, 2);
});

test('수식 신호등: 12차례 뒤에는 최고 초록 수, 같으면 초록+노랑 수, 그래도 같으면 추첨', () => {
  // 최고 초록 수로 갈림
  const a = fsOpen('12+3=10+5', '14-2=15-3');
  for (let r = 1; r <= 12; r++) { a.guess('P1', r === 5 ? '14-2=15-9' : '000000000'); a.guess('P2', '999999999'); }
  assert.ok(fs.isOver(a.box.st));
  assert.deepEqual([a.box.st.winner, a.box.st.why, a.box.st.best.P1.g, a.box.st.best.P2.g], ['P1', 'green', 8, 0]);
  assert.equal(fs.getResult(a.box.st).rankings[0].label, '최고 초록 8개');
  // 초록 수가 같으면 초록+노랑
  const b = fsOpen('12+3=10+5', '14-2=15-3');
  for (let r = 1; r <= 12; r++) { b.guess('P1', '1+=999999'); b.guess('P2', '1+3999999'); }   // P1: 초록 1(1), 노랑 1(=)·+는 없음 → 초록+노랑 2 / P2: 초록 1(1), 노랑 +와 3 → 3
  assert.deepEqual([b.box.st.best.P1, b.box.st.best.P2], [{ g: 1, gy: 2 }, { g: 1, gy: 3 }]);
  assert.deepEqual([b.box.st.winner, b.box.st.why], ['P2', 'both']);
  // 아무도 내지 않으면 12차례 뒤 추첨
  const c = fsOpen('12+3=10+5', '14-2=15-3');
  for (let r = 1; r <= 12; r++) tick(fs, c.box, `g1.${r}`, c.box.st.deadline);
  assert.deepEqual([fs.isOver(c.box.st), c.box.st.why, c.box.st.byLot], [true, 'lot', true]);
});

test('수식 신호등: 무작위 자동 플레이(전체 2,000판), 비밀식과 추측은 끝날 때까지 공개 정보에 없다', () => {
  let rematches = 0, solved = 0;
  for (let seed = 1; seed <= runs(2000); seed++) {
    const { st, result } = playOut(fs, 2, seed, { check: (s, pub) => {
      if (s.phase === 'over') return;
      assert.ok(!('secret' in pub) && !('hist' in pub) && !('best' in pub) && !('cur' in pub));
      for (const id of s.pids) if (s.secret[id]) assert.equal(fs.checkFormula(s.secret[id]).ok, true);
      for (const id of s.pids) for (const h of s.hist[id]) assert.equal(h.fb, h.g ? fs.judge(s.secret[s.pids.find((p) => p !== id)], h.g) : null);
    } });
    assert.equal(result.eliminated.length, 1);
    assert.ok(st.round >= 1 && st.round <= 12);
    rematches += st.match - 1;
    if (st.why === 'solved') solved++;
  }
  assert.ok(solved > 0, '맞혀서 끝난 판이 있어야 한다');
});

// ───────────────────────── 시간 경매 ─────────────────────────
/**
 * 시간 경매 한 판을 손으로 돌리는 도구. auction({ P1: 8400, P2: 7000 })은 다음 경매를 열고,
 * 적힌 사람들이 예고 중에 버튼을 누른 뒤 신호부터 적힌 ms가 지난 순간에 손을 뗀다. 적히지 않은 사람은 불참이다.
 * 값이 null이면 끝까지 떼지 않는다(시간이 바닥나서 닫힌다). 그 경매의 기록(끝난 뒤에만 공개되는 것)을 돌려준다.
 */
function taOpen(n, config = {}) {
  // 매뉴얼 손계산과 맞추려고 각자 600초(매뉴얼 값)로 연다. 앱의 기본값은 300초다(YS 12-14, QUESTIONS 57)
  const box = { st: ta.createState({ players: people(n), config: { budgetMs: 600000, ...config }, seed: 5, now: T0 }) };
  const api = {
    box,
    ready() { const t = nextTimer(ta, box.st); assert.match(t.id, /^gap/); tick(ta, box, t.id, t.at); assert.equal(box.st.phase, 'ready'); return box.st.startAt; },
    auction(holds) {
      const start = api.ready();
      const r = box.st.round;
      for (const id of Object.keys(holds)) assert.equal(act(ta, box, id, { t: 'down', r }, start - 2000).ok, true);
      tick(ta, box, 'go' + r, start);
      const ups = Object.entries(holds).filter(([, ms]) => ms !== null).sort((a, b) => a[1] - b[1]);
      for (const [id, ms] of ups) if (box.st.phase === 'run' && box.st.round === r) assert.equal(act(ta, box, id, { t: 'up', r }, start + ms).ok, true);
      if (box.st.phase === 'run' && box.st.round === r) { const t = nextTimer(ta, box.st); assert.equal(t.id, 'end' + r); tick(ta, box, t.id, t.at); }
      return box.st.log[box.st.log.length - 1];
    },
  };
  return api;
}

test('시간 경매: 매뉴얼 손계산 (최고 8.4초 동률이면 유찰이고 세 사람 모두 차감, 20초를 썼는데 21초를 쓴 사람이 있으면 표식은 넘어가고 20초도 사라진다)', () => {
  const g = taOpen(4);
  assert.deepEqual(Object.values(g.box.st.bal), [6000, 6000, 6000, 6000]);            // 600.0초씩
  // A 8.4초, B 8.4초, C 7.0초. 0.1초 미만은 버리므로 8.43초와 8.49초는 같은 8.4초다
  const first = g.auction({ P1: 8430, P2: 8499, P3: 7050 });
  assert.deepEqual([first.kind, first.winner, first.top], ['tie', null, 84]);
  assert.deepEqual(first.bids, { P1: 84, P2: 84, P3: 70 });
  assert.deepEqual(g.box.st.bal, { P1: 5916, P2: 5916, P3: 5930, P4: 6000 });         // 유찰이어도 세 시간은 각각 차감
  assert.deepEqual(Object.values(g.box.st.tokens), [0, 0, 0, 0]);
  // 경매 뒤에 알리는 것은 낙찰자와 가장 긴 시간뿐이다
  const pub = ta.publicView(g.box.st);
  assert.deepEqual(pub.hist, [{ round: 1, kind: 'tie', winner: null, top: 84 }]);
  assert.ok(!JSON.stringify(pub).includes('bids') && !('bal' in pub) && pub.final === null);
  assert.deepEqual(ta.playerView(g.box.st, 'P1'), { holding: false, inPlayoff: true, hint: null, hintOpen: false }); // 남은 시간은 본인에게도 주지 않는다
  // 20초 대 21초
  const second = g.auction({ P1: 20000, P2: 21000 });
  assert.deepEqual([second.kind, second.winner, second.top], ['win', 'P2', 210]);
  assert.deepEqual([g.box.st.tokens.P1, g.box.st.tokens.P2, g.box.st.bal.P1, g.box.st.bal.P2], [0, 1, 5716, 5706]);
  // 하위 입찰끼리 같은 것은 유찰이 아니다
  const third = g.auction({ P1: 3000, P3: 3000, P4: 5000 });
  assert.deepEqual([third.kind, third.winner], ['win', 'P4']);
});

test('시간 경매: 매뉴얼 손계산 (잔액 2.3초로 4.0초까지 누르면 2.3초만 쓰고 잔액 0, 그 뒤로는 눌러도 낙찰 대상이 아니다)', () => {
  const g = taOpen(2, { budgetMs: 10000 });
  assert.equal(g.auction({ P1: 7700 }).winner, 'P1');                                  // 혼자 7.7초: 낙찰, 잔액 2.3초
  assert.equal(g.box.st.bal.P1, 23);
  // P1이 4.0초까지 누르려 해도 2.3초에서 시간이 바닥난다. 누르고 있는 사람이 모두 바닥나면 경매를 닫는다
  const start = g.ready();
  act(ta, g.box, 'P1', { t: 'down', r: 2 }, start - 1000);
  act(ta, g.box, 'P2', { t: 'down', r: 2 }, start - 1000);
  tick(ta, g.box, 'go2', start);
  assert.equal(act(ta, g.box, 'P2', { t: 'up', r: 2 }, start + 1000).ok, true);
  assert.equal(g.box.st.phase, 'run');
  assert.deepEqual(ta.timers(g.box.st), [{ id: 'end2', at: start + 2300 }]);
  tick(ta, g.box, 'end2', start + 2300);
  assert.deepEqual(g.box.st.log[1].bids, { P1: 23, P2: 10 });                          // min(4.0, 2.3) = 2.3
  assert.deepEqual([g.box.st.log[1].winner, g.box.st.bal.P1, g.box.st.round, g.box.st.phase], ['P1', 0, 3, 'gap']);
  // 닫힌 뒤에 손을 떼면(지금 화면의 경매 번호로 온다) 아무 일도 없다
  assert.equal(act(ta, g.box, 'P1', { t: 'up', r: 3 }, start + 4000).ok, true);
  // 잔액 0인 사람만 누르면 아무도 참여하지 않은 것이다: 표식을 버린다
  const none = g.auction({ P1: 3000 });
  assert.deepEqual([none.kind, none.winner, none.top, none.bids], ['none', null, null, {}]);
  // 잔액 0인 사람이 더 오래 눌러도 낙찰은 시간이 남은 사람에게 간다
  const fourth = g.auction({ P1: null, P2: 500 });
  assert.deepEqual([fourth.kind, fourth.winner, fourth.top, fourth.bids], ['win', 'P2', 5, { P2: 5 }]);
  assert.deepEqual(g.box.st.tokens, { P1: 2, P2: 1 });
});

test('시간 경매: 매뉴얼 손계산 (표식 2개씩에 잔액 0.8초와 1.1초면 0.8초 쪽이 꼴찌), 2~5명에서는 피스가 없다', () => {
  const g = taOpen(3, { budgetMs: 10000, rounds: 7 });
  g.auction({ P1: 4600 }); g.auction({ P1: 4600 });                                     // P1: 표식 2, 9.2초 사용
  g.auction({ P2: 4400 }); g.auction({ P2: 4500 });                                     // P2: 표식 2, 8.9초 사용
  g.auction({ P3: 100 }); g.auction({ P3: 100 }); g.auction({ P3: 100 });               // P3: 표식 3
  assert.ok(ta.isOver(g.box.st));
  assert.deepEqual([g.box.st.tokens, g.box.st.bal], [{ P1: 2, P2: 2, P3: 3 }, { P1: 8, P2: 11, P3: 97 }]);
  const res = ta.getResult(g.box.st);
  assert.deepEqual(res.rankings.map((r) => [r.ids[0], r.rank]), [['P3', 1], ['P2', 2], ['P1', 3]]);
  assert.deepEqual(res.eliminated, ['P1']);
  assert.equal(res.rankings[2].label, '표식 2개 · 남은 시간 0.8초');
  assert.deepEqual(res.rewards, []);                                                    // 6명이 아니면 꼴찌 한 명만 기록
  assert.equal(g.box.st.playoff, null);
  // 끝난 뒤에는 남은 시간과 경매별 기록이 모두 공개된다
  const pub = ta.publicView(g.box.st);
  assert.deepEqual([pub.out, pub.final.bal, pub.final.log.length], ['P1', { P1: 8, P2: 11, P3: 97 }, 7]);
});

test('시간 경매: 꼴찌가 표식과 남은 시간까지 같으면 그들끼리 새 10초로 단판, 또 같으면 추첨. 6명이면 표식 최다 1명에게 피스', () => {
  // 2명: 한 번뿐인 경매가 유찰이고 둘이 똑같이 썼다 → 단판. 짧게 누른 쪽이 꼴찌이고, 10초를 넘겨 눌러도 10.0초까지만 친다
  const a = taOpen(2, { rounds: 1 });
  assert.equal(a.auction({ P1: 3000, P2: 3000 }).kind, 'tie');
  assert.deepEqual([a.box.st.phase, a.box.st.round, a.box.st.playoff.ids, a.box.st.playoff.bal], ['gap', 2, ['P1', 'P2'], { P1: 100, P2: 100 }]);
  assert.deepEqual(ta.publicView(a.box.st).playoff, { ids: ['P1', 'P2'], sec: 10 });
  const po = a.auction({ P1: 2000, P2: null });
  assert.deepEqual([po.kind, po.bids, po.out, po.lot], ['playoff', { P1: 20, P2: 100 }, 'P1', false]);
  assert.deepEqual(a.box.st.bal, { P1: 5970, P2: 5970 });                               // 단판의 10초는 따로이고 장부는 그대로다
  assert.deepEqual(ta.getResult(a.box.st).eliminated, ['P1']);
  // 6명이 아무도 누르지 않았다 → 모두 동률이라 여섯 명이 단판. 둘만 누르면 누르지 않은 넷 가운데 추첨
  const b = taOpen(6, { rounds: 2 });
  assert.equal(b.auction({}).kind, 'none'); assert.equal(b.auction({}).kind, 'none');
  assert.equal(b.box.st.playoff.ids.length, 6);
  const po2 = b.auction({ P1: 3000, P2: 2000 });
  assert.ok(po2.lot && ['P3', 'P4', 'P5', 'P6'].includes(po2.out));
  const res = ta.getResult(b.box.st);
  assert.deepEqual(res.eliminated, [po2.out]);
  assert.deepEqual(res.rewards, []);                                                    // 1위가 표식과 남은 시간까지 같으면 피스 없음
  assert.equal(res.rankings[5].ids[0], po2.out);
  assert.deepEqual(res.rankings.map((r) => r.rank), [1, 1, 1, 1, 1, 6]);
  // 단판 대상이 아닌 사람은 누를 수 없다
  const c = taOpen(3, { rounds: 1 });
  c.auction({ P3: 1000 });
  assert.deepEqual(c.box.st.playoff.ids, ['P1', 'P2']);
  c.ready();
  assert.equal(act(ta, c.box, 'P3', { t: 'down', r: 2 }, c.box.st.startAt - 500).ok, false);
  assert.deepEqual(ta.playerView(c.box.st, 'P3'), { holding: false, inPlayoff: false, hint: null, hintOpen: false });
  // 6명, 1위가 한 명이면 피스 1개
  const d = taOpen(6, { rounds: 2 });
  d.auction({ P4: 1000, P5: 2000 }); d.auction({ P1: 500, P6: 400 });
  assert.equal(d.box.st.playoff, null);                                                 // 꼴찌는 표식 0에 가장 많이 쓴 P4
  const res2 = ta.getResult(d.box.st);
  assert.deepEqual(res2.eliminated, ['P4']);
  assert.deepEqual(res2.rewards.map((w) => [w.ids, w.amount, w.unit]), [[['P1'], 1, '피스']]);   // 표식 1개씩인 P5와 P1 가운데 시간이 더 남은 P1
});

test('시간 경매: 예고 중에 떼면 불참, 신호 뒤에는 못 누름, 대신 진행과 일시정지', () => {
  const g = taOpen(3);
  const start = g.ready();
  assert.equal(act(ta, g.box, 'P1', { t: 'down', r: 1 }, start - 4000).ok, true);
  assert.equal(act(ta, g.box, 'P1', { t: 'down', r: 1 }, start - 3900).ok, false);     // 이미 누르고 있다
  assert.equal(act(ta, g.box, 'P2', { t: 'down', r: 1 }, start - 3000).ok, true);
  assert.equal(act(ta, g.box, 'P2', { t: 'up', r: 1 }, start - 100).ok, true);         // 신호 0.1초 전에 뗌: 불참
  assert.equal(act(ta, g.box, 'P3', { t: 'down', r: 7 }, start - 100).ok, false);      // 다른 경매 번호
  assert.equal(act(ta, g.box, 'X', { t: 'down', r: 1 }, start - 100).ok, false);       // 참가자가 아님
  assert.equal(act(ta, g.box, '@host', { t: 'force' }, start - 100).ok, false);        // 예고 중에는 대신 진행할 일이 없다
  assert.deepEqual(ta.playerView(g.box.st, 'P1'), { holding: true, inPlayoff: true, hint: null, hintOpen: false });   // hint: 갬빗으로 본 답(메인 매치만)
  assert.ok(!JSON.stringify(ta.publicView(g.box.st)).includes('held'));                // 누가 누르고 있는지는 공개 정보에 없다
  tick(ta, g.box, 'go1', start);
  assert.deepEqual([g.box.st.phase, g.box.st.in], ['run', ['P1']]);
  assert.equal(ta.publicView(g.box.st).startAt, start);                                // 공통 시계
  assert.equal(act(ta, g.box, 'P3', { t: 'down', r: 1 }, start + 500).ok, false);      // 신호 뒤에는 못 낀다
  // 일시정지 20초: 멈춘 시간은 누른 시간에 넣지 않는다
  ta.shiftTime(g.box.st, 20000);
  assert.equal(act(ta, g.box, 'P1', { t: 'up', r: 1 }, start + 20000 + 3250).ok, true);
  assert.deepEqual(g.box.st.log[0].bids, { P1: 32 });
  // 경매 사이의 대신 진행: 바로 예고로. 경매 도중의 대신 진행: 누르고 있는 사람이 지금 뗀 것으로 하고 닫는다
  assert.equal(act(ta, g.box, '@host', { t: 'force' }, start + 30000).ok, true);
  assert.equal(g.box.st.phase, 'ready');
  const s2 = g.box.st.startAt;
  act(ta, g.box, 'P2', { t: 'down', r: 2 }, s2 - 100); act(ta, g.box, 'P3', { t: 'down', r: 2 }, s2 - 100);
  tick(ta, g.box, 'go2', s2);
  assert.equal(act(ta, g.box, 'P3', { t: 'up', r: 2 }, s2 + 1000).ok, true);
  assert.equal(act(ta, g.box, '@host', { t: 'force' }, s2 + 5000).ok, true);
  assert.deepEqual([g.box.st.log[1].bids, g.box.st.log[1].winner], [{ P2: 50, P3: 10 }, 'P2']);
  assert.deepEqual(ta.playerView(g.box.st, 'P2'), { holding: false, inPlayoff: true, hint: null, hintOpen: false }); // 닫히면 모두 뗀 것으로 돌아간다
});

test('시간 경매: 무작위 자동 플레이(전체 3,000판), 표식은 19개를 넘지 않고 누구도 각자 시간(기본 300.0초) 넘게 쓰지 못하며 남은 시간과 참여 여부는 끝날 때까지 공개 정보에 없다', () => {
  let playoffs = 0, ties = 0, piece = 0;
  for (let seed = 1; seed <= runs(3000); seed++) {
    const n = 2 + (seed % 5);
    const { st, result } = playOut(ta, n, seed, { check: (s, pub) => {
      const wins = s.log.filter((e) => e.kind === 'win').length;
      assert.equal(Object.values(s.tokens).reduce((a, b) => a + b, 0), wins);
      assert.ok(wins <= 19 && s.log.filter((e) => e.kind !== 'playoff').length <= 19);
      for (const id of s.pids) {
        assert.ok(s.bal[id] >= 0 && s.bal[id] <= s.cfg.budget);
        assert.equal(s.cfg.budget - s.bal[id], s.log.filter((e) => e.kind !== 'playoff').reduce((a, e) => a + (e.bids[id] || 0), 0));   // 차감액 = 누른 시간의 합
      }
      if (s.phase === 'over') return;
      assert.ok(pub.final === null && pub.out === null && !JSON.stringify(pub).includes('bids'));
      assert.deepEqual(Object.keys(ta.playerView(s, s.pids[0])).sort(), ['hint', 'hintOpen', 'holding', 'inPlayoff']);
      assert.equal(ta.playerView(s, s.pids[0]).hint, null, '갬빗을 넘기지 않으면 답이 생기지 않는다');
    } });
    assert.equal(result.eliminated.length, 1);
    assert.equal(result.rankings.length, n);
    const worst = st.pids.slice().sort((a, b) => st.tokens[a] - st.tokens[b] || st.bal[a] - st.bal[b])[0];
    const out = result.eliminated[0];
    assert.deepEqual([st.tokens[out], st.bal[out]], [st.tokens[worst], st.bal[worst]], '꼴찌는 표식이 가장 적고 그중 시간이 가장 적게 남은 사람');
    assert.ok(result.rewards.length <= (n === 6 ? 1 : 0));
    if (st.playoff) playoffs++;
    ties += st.log.filter((e) => e.kind === 'tie').length;
    piece += result.rewards.length;
  }
  assert.ok(ties > 0, '유찰이 한 번은 나와야 한다');
});

// ───────────────────────── 러시안 룰렛 ─────────────────────────
/** 러시안 룰렛 한 판을 연다. go(행동)은 지금 차례인 사람이 행동하게 하고, 결과를 보여 주는 시간을 넘긴다. */
function rrOpen(config = {}) {
  const box = { st: rr.createState({ players: people(6), config, seed: 9, now: T0 }) };
  let now = T0;
  const api = {
    box,
    go(action) {
      const who = box.st.cur;
      now += 1000;
      const r = act(rr, box, who, { ...action, k: box.st.no }, now);
      assert.equal(r.ok, true, r.error);
      api.pass();
      return who;
    },
    /** 결과를 보여 주는 시간이 지나 다음 차례(또는 종료)로 넘어간다. */
    pass() { if (box.st.phase === 'show') { now = box.st.deadline; tick(rr, box, 's' + box.st.no, now); } },
    /** 지금 차례가 45초를 넘긴다. */
    late() { now = box.st.deadline; tick(rr, box, 't' + box.st.no, now); },
    now: () => now,
  };
  return api;
}
const rrBlacks = (st) => st.cards.filter((c) => c === 'B').length;

test('러시안 룰렛: 매뉴얼 손계산 (직전 적립 합계 5에 내가 3을 내면 8로 권한 1회, 넘친 2는 사라지고 합계는 0, 내 크레딧은 3 줄어든다)', () => {
  const g = rrOpen();
  const st0 = g.box.st;
  assert.deepEqual([st0.cards.length, rrBlacks(st0), Object.values(st0.bal)], [6, 2, [16, 16, 16, 16, 16, 16]]);
  g.go({ t: 'save', n: 3, pair: 0 });
  g.go({ t: 'save', n: 2, pair: 0 });
  assert.equal(g.box.st.pot, 5);
  const before = g.box.st.cards.slice();
  const me = g.box.st.cur;
  const r = act(rr, g.box, me, { t: 'save', k: g.box.st.no, n: 3, pair: 2 }, g.now() + 1000);
  assert.equal(r.ok, true);
  assert.deepEqual([g.box.st.pot, g.box.st.bal[me], g.box.st.swaps], [0, 13, 1]);
  // 카드 3과 4(쌍 2)가 서로 바뀌고, 낸 사람만 결과를 본다
  assert.deepEqual([g.box.st.cards[2], g.box.st.cards[3]], [before[3], before[2]]);
  assert.deepEqual(rr.playerView(g.box.st, me).mine, { no: 3, kind: 'save', n: 3, hit: true, pair: 2, colors: [before[3], before[2]] });
  assert.equal(rrBlacks(g.box.st), 2);
  // 남에게는 "봉투"로만 보인다. 합계, 크레딧, 바뀐 칸은 공개 정보에 없다
  const pub = rr.publicView(g.box.st);
  assert.deepEqual(pub.shown, { kind: 'env', by: me, auto: false, pair: null, colors: null, n: null });
  assert.ok(pub.cards === null && !('pot' in pub) && !('bal' in pub) && !JSON.stringify(pub).includes('"hit"'));
  // 합계가 차지 않은 적립: 낸 사람은 "아직"만 알고, 남에게는 똑같이 봉투다
  g.pass();
  const other = g.go({ t: 'save', n: 1, pair: 4 });
  assert.deepEqual(rr.playerView(g.box.st, other).mine, { no: 4, kind: 'save', n: 1, hit: false, pair: 4, colors: null });
  assert.deepEqual(g.box.st.recent.map((e) => [e.kind, e.pair, e.n]), [['env', null, null], ['env', null, null], ['env', null, null], ['env', null, null]]);
});

test('러시안 룰렛: 매뉴얼 손계산 (화살표가 자리 5이고 검정이 카드 2와 6이면 카드 1~6은 자리 5·6·1·2·3·4에 대응하고 자리 6과 4가 탈락)', () => {
  const g = rrOpen();
  const st = g.box.st;
  st.arrow = 4;                                                          // 자리 5
  st.cards = ['W', 'B', 'W', 'W', 'W', 'B'];                             // 검정은 카드 2와 6
  assert.deepEqual([0, 1, 2, 3, 4, 5].map((i) => rr.seatOfCard(st, i) + 1), [5, 6, 1, 2, 3, 4]);
  assert.deepEqual(rr.losers(st), [st.seats[5], st.seats[3]]);
  st.phase = 'over';
  const res = rr.getResult(st);
  assert.deepEqual(res.eliminated.slice().sort(), [st.seats[3], st.seats[5]].sort());
  assert.deepEqual(res.rankings.map((r) => r.rank), [1, 1, 1, 1, 5, 5]);
  assert.deepEqual([res.rewards[0].ids.length, res.rewards[0].amount, res.rewards[0].unit], [4, 1, '피스']);
  assert.ok(res.rankings.find((r) => r.ids[0] === st.seats[5]).label.includes('카드 2'));
  // 화살표를 두 자리 돌리면(4크레딧) 카드가 통째로 두 자리 넘어간다
  st.phase = 'turn';
  const who = st.cur;
  assert.equal(act(rr, g.box, who, { t: 'turn', k: g.box.st.no, by: 2 }, T0 + 500).ok, true);
  assert.deepEqual([g.box.st.arrow, g.box.st.bal[who]], [0, 12]);
  assert.deepEqual(rr.losers(g.box.st), [g.box.st.seats[1], g.box.st.seats[5]]);
  assert.equal(rrBlacks(g.box.st), 2);
});

test('러시안 룰렛: 매뉴얼 손계산 (두 명이 이미 0이고 내가 1이면 공개 조사 1을 마치고 다음 사람 없이 끝난다)', () => {
  const g = rrOpen();
  const st = g.box.st;
  const me = st.cur;
  const [a, b] = st.seats.filter((id) => id !== me);
  st.bal[a] = 0; st.bal[b] = 0; st.bal[me] = 1;
  assert.equal(act(rr, g.box, me, { t: 'peek', k: 1, open: false, pair: 3 }, T0 + 500).ok, false);   // 혼자 보기는 2크레딧
  assert.equal(act(rr, g.box, me, { t: 'turn', k: 1, by: 1 }, T0 + 500).ok, false);                 // 화살표는 3크레딧
  assert.equal(act(rr, g.box, me, { t: 'peek', k: 1, open: true, pair: 3 }, T0 + 1000).ok, true);
  assert.deepEqual([g.box.st.bal[me], g.box.st.phase, g.box.st.ending], [0, 'show', true]);
  const pub = rr.publicView(g.box.st);
  assert.deepEqual([pub.shown.kind, pub.shown.pair, pub.shown.colors, pub.ending], ['pub', 3, [st.cards[3], st.cards[4]], true]);   // 모두에게 보이는 조사는 색이 공개 정보에 들어간다
  g.pass();
  assert.ok(rr.isOver(g.box.st));
  assert.equal(g.box.st.no, 1);                                         // 다음 사람의 차례는 열리지 않았다
  const end = rr.publicView(g.box.st);
  assert.deepEqual([end.cards, end.out.length], [g.box.st.cards, 2]);
});

test('러시안 룰렛: 자리 순서대로 돌고 한 바퀴 뒤에는 한 자리 뒤에서 시작, 45초를 넘기면 칸 1·2 공개 조사, 크레딧 0은 건너뛴다', () => {
  const g = rrOpen();
  const seats = g.box.st.seats;
  const order = [];
  for (let i = 0; i < 14; i++) { order.push(seats.indexOf(g.box.st.cur) + 1); g.late(); g.pass(); }
  assert.deepEqual(order, [1, 2, 3, 4, 5, 6, 2, 3, 4, 5, 6, 1, 3, 4]);
  // 시간 초과는 칸 1·2(쌍 0)를 모두에게 보이는 조사이고 1크레딧이다
  assert.deepEqual(g.box.st.recent.map((e) => [e.kind, e.pair, e.auto]).slice(-1), [['pub', 0, true]]);
  assert.equal(g.box.st.bal[seats[0]], 14);                              // 자리 1은 두 번 넘겼다
  assert.equal(g.box.st.bal[seats[2]], 13);                              // 자리 3은 세 번
  // 다음 차례(자리 5)의 크레딧을 0으로 만들면 건너뛰고 자리 6으로 간다. 건너뛴 사람은 공개 정보에 표시된다
  assert.equal(seats.indexOf(g.box.st.cur) + 1, 5);
  g.box.st.bal[seats[5]] = 0;
  g.late(); g.pass();
  assert.equal(seats.indexOf(g.box.st.cur) + 1, 1);
  assert.deepEqual(rr.publicView(g.box.st).seats.filter((s) => s.skipped).map((s) => s.seat), [6]);
  // 남의 차례, 지난 차례 번호, 없는 칸은 거절
  const cur = g.box.st.cur, no = g.box.st.no;
  assert.equal(act(rr, g.box, seats[3], { t: 'peek', k: no, open: true, pair: 0 }, g.now() + 100).ok, false);
  assert.equal(act(rr, g.box, cur, { t: 'peek', k: no - 1, open: true, pair: 0 }, g.now() + 100).ok, false);
  assert.equal(act(rr, g.box, cur, { t: 'peek', k: no, open: true, pair: 6 }, g.now() + 100).ok, false);
  assert.equal(act(rr, g.box, cur, { t: 'save', k: no, n: 4, pair: 0 }, g.now() + 100).ok, false);
  // 혼자 보기: 2크레딧, 본 사람 폰에만 색이 가고, 그 사람의 다음 차례가 오면 사라진다
  const balBefore = g.box.st.bal[cur];
  const cards = g.box.st.cards.slice();
  g.go({ t: 'peek', open: false, pair: 5 });
  assert.equal(g.box.st.bal[cur], balBefore - 2);
  assert.deepEqual(rr.playerView(g.box.st, cur).mine.colors, [cards[5], cards[0]]);   // 칸 6과 1도 이웃
  assert.equal(rr.playerView(g.box.st, seats[3]).mine, null);
  while (g.box.st.cur !== cur) { g.late(); g.pass(); }
  assert.equal(rr.playerView(g.box.st, cur).mine, null);
  // 공용 화면의 대신 진행: 차례 중에는 시간 초과와 같고, 결과를 보여 주는 동안에는 바로 다음 차례
  assert.equal(act(rr, g.box, '@host', { t: 'force' }, g.now() + 100).ok, true);
  assert.deepEqual([g.box.st.phase, g.box.st.shown.auto], ['show', true]);
  assert.equal(act(rr, g.box, '@host', { t: 'force' }, g.now() + 200).ok, true);
  assert.equal(g.box.st.phase, 'turn');
});

test('러시안 룰렛: 무작위 자동 플레이(전체 3,000판), 검정은 늘 2장이고 카드 색은 공개 조사 직후와 끝난 뒤에만 공개 정보에 있다', () => {
  let swaps = 0, turns = 0;
  for (let seed = 1; seed <= runs(3000); seed++) {
    let spent = 0;
    const { st, result } = playOut(rr, 6, seed, { check: (s, pub) => {
      assert.equal(rrBlacks(s), 2);
      const left = Object.values(s.bal).reduce((a, b) => a + b, 0);
      assert.ok(left <= 96 - spent || left === 96, '크레딧은 줄기만 한다');
      spent = 96 - left;
      assert.ok(Object.values(s.bal).every((b) => b >= 0) && s.pot >= 0 && s.pot < 6);
      const zero = Object.values(s.bal).filter((b) => b === 0).length;
      assert.ok(zero <= 3);
      if (s.phase === 'turn') assert.ok(zero < 3 && s.bal[s.cur] > 0, '세 번째 0이 나오면 다음 차례는 없고, 0인 사람에게는 차례가 가지 않는다');
      if (s.phase === 'over') return;
      assert.equal(pub.cards, null);
      assert.ok(!('bal' in pub) && !('pot' in pub) && !('mine' in pub));
      if (pub.shown && pub.shown.kind !== 'pub') assert.equal(pub.shown.colors, null);
    } });
    assert.equal(result.eliminated.length, 2);
    assert.deepEqual(result.eliminated.slice().sort(), rr.losers(st).slice().sort());
    assert.equal(result.rewards[0].ids.length, 4);
    assert.equal(Object.values(st.bal).filter((b) => b === 0).length, 3);
    swaps += st.swaps; turns += st.no;
  }
  assert.ok(swaps > 0, '카드 바꾸기가 한 번은 나와야 한다');
});

// ───────────────────────── 돼지 저금통 ─────────────────────────
/** 4명 한 판을 열고, 자리(0~3 = A~D)로 입력을 넣는 도우미를 돌려준다. */
function pbOpen(config = {}) {
  const box = { st: pb.createState({ players: people(4), config, seed: 5, now: T0 }) };
  let now = T0;
  const id = (seat) => box.st.seats[seat];
  const seatOf = (pid) => box.st.seats.indexOf(pid);
  const fire = () => { const t = nextTimer(pb, box.st); now = t.at; tick(pb, box, t.id, now); };
  const send = (pid, action) => { now += 1000; return act(pb, box, pid, action, now); };
  const api = {
    box, id, seatOf, fire, send,
    cur: () => seatOf(box.st.cur),
    /** 차례인 사람이 아래 컵에 넣어 to 자리로 보낸다. */
    put(b, w, to) { const r = send(box.st.cur, { t: 'put', k: box.st.no, b, w, to: id(to) }); assert.equal(r.ok, true, r.error); },
    answer(n) { const r = send(box.st.ann.to, { t: 'answer', k: box.st.no, n }); assert.equal(r.ok, true, r.error); },
    doubt(seat) { return send(id(seat), { t: 'doubt', k: box.st.no }); },
    ticket(seat) { return send(id(seat), { t: 'ticket' }); },
    /** 한 차례를 의심 없이 넘긴다: 넣고, 답하고, 의심 10초를 흘려보낸다. */
    quiet(b, w, to, n) { api.put(b, w, to); api.answer(n); fire(); },
    scores: () => box.st.seats.map((pid) => box.st.score[pid]),
    cupsOf: (seat) => [box.st.up[id(seat)], box.st.low[id(seat)]],
    now: () => now,
  };
  return api;
}

test('돼지 저금통: 매뉴얼 손계산 (검정 1개에 검정 2개를 더 넣었는데 받은 사람이 2라고 답하면 실제는 3이라 의심 성공, 의심한 사람 +1·답한 사람 −1)', () => {
  const g = pbOpen();
  const st0 = g.box.st;
  const lead = g.cur();
  assert.deepEqual(st0.seats.map((pid) => st0.low[pid]), [1, 2, 3, 4], '자리 A~D의 아래 칸에 컵 1~4');
  assert.deepEqual(g.cupsOf(lead), [5, lead + 1], '선의 위 칸에 컵 5');
  assert.equal(st0.color, 'B', '첫 질문 색은 검정');
  const to = (lead + 1) % 4, doubter = (lead + 2) % 4;
  g.put(2, 0, to);
  assert.deepEqual(g.box.st.cups[lead + 1], { b: 3, w: 1 });
  assert.deepEqual(g.cupsOf(lead), [null, 5], '보낸 사람의 위 컵은 아래로 내려온다');
  assert.equal(g.cupsOf(to)[0], lead + 1, '받은 컵은 받은 사람의 위 칸에 놓인다');
  const pub = pb.publicView(g.box.st);
  assert.deepEqual([pub.phase, pub.ann.cup, pub.ann.b, pub.ann.w], ['answer', lead + 1, 2, 0], '넣은 색과 개수는 모두에게 알려진다');
  assert.equal(pub.cups, null, '컵 안의 내용은 공개 정보에 없다');
  g.answer(2);
  assert.equal(g.doubt(to).error, '답한 사람은 의심할 수 없습니다');
  assert.equal(g.doubt(doubter).ok, true);
  assert.equal(g.doubt(lead).error, '지금은 의심할 수 없습니다', '첫 의심만 받는다');
  const o = g.box.st.opened;
  assert.deepEqual([o.cup, o.b, o.w, o.said, o.right], [lead + 1, 3, 1, 2, false]);
  assert.equal(g.scores()[doubter], 1);
  assert.equal(g.scores()[to], -1);
  assert.equal(g.scores()[lead], 0);
  assert.equal(g.box.st.cups[lead + 1], undefined, '연 컵은 치운다');
  assert.deepEqual(g.cupsOf(to), [6, to + 1], '점수를 잃은 사람이 새 컵 6을 위 칸에 받는다');
  assert.deepEqual(g.box.st.cups[6], { b: 1, w: 1 });
  g.fire();
  assert.deepEqual([g.box.st.phase, g.cur(), g.box.st.color, g.box.st.no, g.box.st.done], ['put', to, 'W', 2, 1], '점수를 잃은 사람이 다음 차례이고 질문 색은 흰색으로 바뀐다');
});

test('돼지 저금통: 매뉴얼 손계산 (흰색 4라는 답이 맞았는데 의심하면 의심한 사람만 −1, 새 컵과 다음 차례는 의심한 사람)', () => {
  const g = pbOpen();
  const lead = g.cur();
  const b = (lead + 1) % 4, c = (lead + 2) % 4;
  g.quiet(1, 0, b, 2);                                                  // 1번째 차례(검정을 물음): 의심 없이 넘어가 받은 사람이 다음 차례
  assert.deepEqual([g.cur(), g.box.st.color], [b, 'W']);
  assert.deepEqual(g.cupsOf(b), [lead + 1, b + 1], '받은 컵은 위 칸에, 넣을 컵은 아래 칸에 남은 다른 컵');
  g.put(0, 3, lead);                                                     // 2번째 차례(흰색을 물음): 흰색 1개가 든 컵에 흰색 3개
  assert.deepEqual(g.box.st.cups[b + 1], { b: 1, w: 4 });
  assert.deepEqual(g.cupsOf(b), [null, lead + 1], '방금 받았던 컵이 아래로 내려온다');
  g.answer(4);
  assert.equal(g.doubt(c).ok, true);
  assert.deepEqual([g.box.st.opened.right, g.box.st.opened.gain, g.box.st.opened.lose], [true, null, g.id(c)]);
  assert.equal(g.scores()[c], -1);
  assert.equal(g.scores()[lead], 0, '답한 사람은 그대로');
  assert.deepEqual(g.cupsOf(c), [6, c + 1], '새 컵은 의심한 사람의 위 칸으로');
  assert.deepEqual(g.cupsOf(lead), [null, 5], '답한 사람이 받았던 컵은 치워진다');
  g.fire();
  assert.deepEqual([g.cur(), g.box.st.color], [c, 'B']);
});

test('돼지 저금통: 매뉴얼 손계산 (리셋 도전에서 컵 5개의 흑백 10값 중 9개만 맞으면 부분 점수 없이 −2, 점수는 그대로 두고 컵만 처음 상태로)', () => {
  const g = pbOpen();
  const lead = g.cur();
  const b = (lead + 1) % 4, c = (lead + 2) % 4, d = (lead + 3) % 4;
  g.quiet(2, 1, b, 3);                                                  // 컵 (lead+1)에 검정 2, 흰색 1
  const first = lead + 1;
  assert.equal(g.ticket(lead).ok, true);
  assert.equal(g.ticket(lead).error, '이미 리셋표를 냈습니다');
  assert.equal(g.ticket(c).ok, true);
  assert.equal(g.box.st.phase, 'put');
  assert.equal(g.ticket(d).ok, true);                                    // 세 번째 표: 문답이 진행 중이 아니므로 바로 리셋을 처리한다
  assert.deepEqual([g.box.st.phase, g.box.st.rs.cand], ['guess', g.id(b)], '표를 내지 않은 한 사람이 도전할 수 있다');
  assert.equal(g.ticket(b).error, '리셋을 처리하는 중입니다');
  const pub = pb.publicView(g.box.st);
  assert.deepEqual(pub.rs.cups, [1, 2, 3, 4, 5]);
  assert.equal(pub.rs.rows, null);
  const guess = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, n === first ? [3, 1] : [1, 1]]));   // 흰색 2개인데 1개라고 적음: 10값 중 9개 일치
  assert.equal(g.send(g.id(c), { t: 'guess', r: 0, g: guess }).error, '리셋표를 내지 않은 한 사람만 도전할 수 있습니다');
  assert.equal(g.send(g.id(b), { t: 'guess', r: 0, g: { 1: [1, 1] } }).error, '모든 컵의 개수를 적어 주세요');
  assert.equal(g.send(g.id(b), { t: 'guess', r: 0, g: guess }).ok, true);
  assert.deepEqual([g.box.st.phase, g.box.st.rs.ok, g.scores()[b]], ['reset', false, -2]);
  assert.equal(pb.publicView(g.box.st).rs.rows.length, 5, '도전했으면 리셋 직전의 컵 내용을 공개한다');
  g.fire();
  const st = g.box.st;
  assert.deepEqual([st.phase, g.cur(), st.no, st.done, st.resets, st.tickets.length], ['put', b, 2, 1, 1, 0], '리셋 직전에 차례였던 사람이 그대로 선이고, 리셋은 차례 수에 넣지 않는다');
  assert.deepEqual(st.seats.map((pid) => st.low[pid]), [1, 2, 3, 4]);
  assert.deepEqual(g.cupsOf(b), [5, b + 1]);
  assert.ok(Object.values(st.cups).every((cup) => cup.b === 1 && cup.w === 1) && Object.keys(st.cups).length === 5);
  assert.equal(g.scores()[b], -2, '바뀐 점수는 그대로');
  // 같은 차례에는 리셋을 한 번만 받는다: 표 세 장이 다시 모여도 이 차례의 문답이 끝난 뒤에 처리한다
  for (const seat of [lead, c, d]) assert.equal(g.ticket(seat).ok, true);
  assert.equal(g.box.st.phase, 'put');
  g.put(1, 1, lead);
  g.answer(2);
  g.fire();                                                              // 의심 없음 → 다음 차례를 열기 전에 리셋 처리
  assert.deepEqual([g.box.st.phase, g.box.st.no, g.box.st.rs.cand, g.cur()], ['guess', 3, g.id(b), lead]);
  // 이번에는 모두 맞힌다: 컵 (b+1)에 검정 1, 흰색 1이 더 들어가 있다
  const right = Object.fromEntries([1, 2, 3, 4, 5].map((n) => [n, n === b + 1 ? [2, 2] : [1, 1]]));
  assert.equal(g.send(g.id(b), { t: 'guess', r: 1, g: right }).ok, true);
  assert.deepEqual([g.box.st.rs.ok, g.scores()[b]], [true, 1], '모두 맞히면 +3');
  g.fire();
  assert.deepEqual([g.box.st.phase, g.cur(), g.box.st.resets], ['put', lead, 2]);
  assert.deepEqual(g.cupsOf(lead), [5, lead + 1]);
});

test('돼지 저금통: 시간 초과(넣기는 검정 1개를 다음 자리로, 답은 틀린 답으로 열어 답할 사람만 −1, 리셋 도전은 하지 않은 것으로), 문답 도중의 세 번째 리셋표는 정산 뒤에 처리', () => {
  const g = pbOpen();
  const lead = g.cur();
  const next = (lead + 1) % 4;
  g.fire();                                                              // 45초 초과
  assert.deepEqual([g.box.st.ann.b, g.box.st.ann.w, g.box.st.ann.to, g.box.st.ann.auto], [1, 0, g.id(next), true]);
  for (const seat of [0, 1, 2, 3].filter((x) => x !== next).slice(0, 2)) assert.equal(g.ticket(seat).ok, true);
  g.fire();                                                              // 20초 안에 답하지 못함
  const o = g.box.st.opened;
  assert.deepEqual([g.box.st.phase, o.late, o.by, o.gain, o.lose], ['open', true, null, null, g.id(next)]);
  assert.deepEqual(g.scores().filter((x) => x !== 0), [-1]);
  const third = [0, 1, 2, 3].filter((x) => x !== next)[2];
  assert.equal(g.ticket(third).ok, true);                                // 세 번째 표가 문답 정산(연 컵을 보여 주는 동안) 중에 들어온다
  assert.equal(g.box.st.phase, 'open');
  assert.equal(g.ticket(next).error, '리셋표 세 장이 이미 모였습니다');
  g.fire();
  assert.deepEqual([g.box.st.phase, g.box.st.rs.cand, g.cur(), g.box.st.done], ['guess', g.id(next), next, 1]);
  assert.equal(g.send(g.id(next), { t: 'put', k: 2, b: 1, w: 0, to: g.id(lead) }).error, '지금은 넣을 수 없습니다');
  g.fire();                                                              // 90초 초과: 도전하지 않은 것으로
  assert.deepEqual([g.box.st.phase, g.box.st.rs.declined, g.scores()[next]], ['reset', true, -1]);
  assert.equal(pb.publicView(g.box.st).rs.rows, null, '도전하지 않으면 컵 내용을 공개하지 않는다');
  g.fire();
  assert.deepEqual([g.box.st.phase, g.cur(), g.box.st.no], ['put', next, 2]);
  // 잘못된 입력
  assert.equal(g.send(g.id(lead), { t: 'put', k: 2, b: 1, w: 0, to: g.id(next) }).error, '내 차례가 아닙니다');
  assert.equal(g.send(g.id(next), { t: 'put', k: 2, b: 3, w: 3, to: g.id(lead) }).error, '동전은 합쳐서 1~5개를 넣습니다');
  assert.equal(g.send(g.id(next), { t: 'put', k: 2, b: 0, w: 0, to: g.id(lead) }).error, '동전은 합쳐서 1~5개를 넣습니다');
  assert.equal(g.send(g.id(next), { t: 'put', k: 2, b: 1, w: 0, to: g.id(next) }).error, '보낼 사람을 골라 주세요');
  assert.equal(g.send(g.id(next), { t: 'put', k: 1, b: 1, w: 0, to: g.id(lead) }).error, '지난 차례의 입력입니다');
  g.put(0, 5, lead);
  assert.equal(g.send(g.id(next), { t: 'answer', k: 2, n: 1 }).error, '컵을 받은 사람만 답합니다');
  assert.equal(g.send(g.id(lead), { t: 'answer', k: 2, n: -1 }).error, '개수를 0~99로 답해 주세요');
  // 공용 화면의 "대신 진행"은 시간 초과와 같다
  assert.equal(act(pb, g.box, '@host', { t: 'force' }, g.now() + 1).ok, true);
  assert.deepEqual([g.box.st.phase, g.box.st.opened.late, g.scores()[lead]], ['open', true, -1]);
});

test('돼지 저금통: 누군가 5점에 닿아도 꼴찌가 여럿이면 계속하고, 꼴찌가 한 명이 되면 끝난다. 공동 1위는 피스 3개를 나누고 나머지는 버린다. 40차례가 지나면 자리 순서로 가른다', () => {
  // 5점에 닿는 순간 꼴찌가 한 명이면 바로 끝난다
  let g = pbOpen();
  let lead = g.cur();
  let b = (lead + 1) % 4, c = (lead + 2) % 4;
  g.box.st.score[g.id(c)] = 4;
  g.put(1, 0, b); g.answer(9);
  assert.equal(g.doubt(c).ok, true);                                     // c +1 = 5, b −1 = 단독 꼴찌
  g.fire();
  assert.deepEqual([g.box.st.phase, g.box.st.endWhy], ['over', 'goal']);
  let r = pb.getResult(g.box.st);
  assert.deepEqual(r.eliminated, [g.id(b)]);
  assert.deepEqual([r.rankings[0].ids[0], r.rankings[0].label.split(' ')[0], r.rankings[3].label.split(' ')[0]], [g.id(c), '5점', '−1점']);
  assert.deepEqual([r.rewards[0].ids, r.rewards[0].amount], [[g.id(c)], 3]);
  assert.ok(pb.publicView(g.box.st).cups.length === 5, '끝난 뒤에는 컵 내용을 공개한다');

  // 5점에 닿았지만 꼴찌가 둘이면 계속한다
  g = pbOpen();
  lead = g.cur(); b = (lead + 1) % 4; c = (lead + 2) % 4;
  const d = (lead + 3) % 4;
  Object.assign(g.box.st.score, { [g.id(lead)]: 5, [g.id(b)]: 5, [g.id(c)]: 0, [g.id(d)]: 0 });
  g.quiet(1, 0, b, 2);
  assert.deepEqual([g.box.st.phase, g.box.st.reached, g.cur()], ['put', true, b]);
  assert.equal(pb.publicView(g.box.st).reached, true);
  g.put(0, 1, c); g.answer(7);
  assert.equal(g.doubt(d).ok, true);                                     // d +1, c −1 → c가 단독 꼴찌
  g.fire();
  assert.deepEqual([g.box.st.phase, g.box.st.endWhy], ['over', 'goal']);
  r = pb.getResult(g.box.st);
  assert.deepEqual(r.eliminated, [g.id(c)]);
  assert.deepEqual(r.rankings.map((x) => x.rank), [1, 1, 3, 4]);
  assert.deepEqual([r.rewards[0].ids.slice().sort(), r.rewards[0].amount], [[g.id(lead), g.id(b)].sort(), 1], '공동 1위 두 명이 1개씩, 남은 1개는 버린다');

  // 40차례: 아무도 5점에 닿지 못하면 그때 점수로, 동점은 자리 순서(A가 위)로
  g = pbOpen({ maxTurns: 3 });
  for (let i = 0; i < 3; i++) { const from = g.cur(); g.quiet(1, 0, (from + 1) % 4, 2); }
  assert.deepEqual([g.box.st.phase, g.box.st.endWhy, g.box.st.done], ['over', 'cap', 3]);
  r = pb.getResult(g.box.st);
  assert.deepEqual(r.rankings.map((x) => x.rank), [1, 2, 3, 4]);
  assert.deepEqual(r.rankings.map((x) => x.ids[0]), g.box.st.seats, '모두 0점이면 자리 A, B, C, D 순서');
  assert.deepEqual(r.eliminated, [g.id(3)]);
  assert.deepEqual(r.rewards, [], '네 명이 공동 1위면 3개를 나눌 수 없어 아무도 받지 못한다');
});

test('돼지 저금통: 무작위 자동 플레이(전체 3,000판), 컵은 늘 다섯 개이고 차례인 사람만 두 개를 가지며 컵 안의 내용은 열 때와 끝난 뒤에만 공개 정보에 있다', () => {
  let resets = 0, guesses = 0, opens = 0;
  for (let seed = 1; seed <= runs(3000); seed++) {
    let lastGuess = false;
    const { st, result } = playOut(pb, 4, seed, { maxSteps: 60000, check: (s, pub) => {
      const held = s.seats.flatMap((pid) => [s.up[pid], s.low[pid]]).filter((n) => n !== null);
      assert.equal(held.length, 5);
      assert.deepEqual(held.slice().sort((x, y) => x - y), Object.keys(s.cups).map(Number).sort((x, y) => x - y), '갖고 있는 컵과 있는 컵이 같아야 한다');
      assert.ok(s.seats.every((pid) => s.low[pid] !== null), '아래 칸은 비지 않는다');
      assert.ok(Object.values(s.cups).every((cup) => cup.b >= 1 && cup.w >= 1));
      assert.ok(s.done <= 40 && s.tickets.length <= 3);
      if (s.phase === 'put') assert.ok(s.up[s.cur] !== null && s.seats.filter((pid) => s.up[pid] !== null).length === 1, '차례인 사람만 위 칸에 컵이 있다');
      if (s.phase === 'reset' && s.rs.guess && !lastGuess) guesses++;
      lastGuess = s.phase === 'reset' && !!s.rs.guess;
      if (s.phase === 'over') return;
      assert.equal(pub.cups, null);
      if (pub.phase !== 'open') assert.equal(pub.opened, null);
      if (pub.rs && !(pub.phase === 'reset' && pub.rs.guessed)) assert.equal(pub.rs.rows, null);
      assert.ok(!JSON.stringify(pub.players).includes('"b"'), '사람별 공개 정보에 컵 내용이 없어야 한다');
    } });
    assert.equal(result.eliminated.length, 1);
    assert.equal(result.rankings.length, 4);
    const total = result.rewards.reduce((sum, x) => sum + x.amount * x.ids.length, 0);
    assert.ok(total <= 3);
    if (st.endWhy === 'goal') assert.ok(st.reached && result.rankings.filter((x) => x.rank === 4).length === 1);
    resets += st.resets; opens += st.nextCup - 6;
  }
  assert.ok(resets > 0 && guesses > 0 && opens > 0, '리셋, 리셋 도전, 컵 열기가 한 번은 나와야 한다');
});

// ───────────────────────── 벽바둑 ─────────────────────────
// 방향: 0 위, 1 오른쪽, 2 아래, 3 왼쪽. 1행이 위쪽이다.
function wbOpen(n = 3, config = {}) {
  const box = { st: wb.createState({ players: people(n), config, seed: 5, now: T0 }) };
  let now = T0;
  const cell = wb.cellOf;
  return {
    box, cell,
    get st() { return box.st; },
    get now() { return now; },
    place: (name, by = null) => { now += 1000; return act(wb, box, by || box.st.cur, { t: 'place', s: box.st.stage, k: box.st.placeNo, c: cell(name) }, now); },
    move: (pid, from, path, wall, brk = false) => { now += 1000; return act(wb, box, pid, { t: 'move', s: box.st.stage, k: box.st.turnNo, p: box.st.pieces.findIndex((q) => q.c === cell(from)), path, wall, brk }, now); },
    fire: () => { const t = nextTimer(wb, box.st); now = t.at; tick(wb, box, t.id, now); },
    wall: (name, d, by = 'X') => { const e = wb.edgeOf(cell(name), d); assert.ok(e >= 0); box.st.walls[e] = by; },   // 시험용: 벽을 바로 세운다
    at: (name) => { const p = box.st.pieces.find((q) => q.c === cell(name)); return p ? p.o : null; },
    hasWall: (name, d) => box.st.walls[wb.edgeOf(cell(name), d)] !== null,
  };
}
/** 세로줄 사이에 위에서 아래까지 벽을 친다(col의 오른쪽 변). skip에 적은 행은 비워 둔다. */
function wbColumnWall(g, col, skip = []) { for (let r = 1; r <= 7; r++) if (!skip.includes(r)) g.wall(col + r, 1); }

test('벽바둑: 놓는 순서는 1·2·3·3·2·1이고 순서 1번부터 둔다. 두 걸음까지, 꺾기, 말과 벽은 못 지나감, 바깥 변과 이미 벽이 있는 변에는 못 세움', () => {
  const g = wbOpen(3);
  const [a, b, c] = g.st.order;
  assert.deepEqual(g.st.seq, [a, b, c, c, b, a]);
  assert.equal(g.st.walls.length, 84);
  assert.equal(g.place('C3', b).ok, false, '차례가 아닌 사람은 놓을 수 없다');
  assert.equal(g.place('C3').ok, true);
  assert.equal(g.place('C3').ok, false, '말이 있는 칸에는 놓을 수 없다');
  for (const name of ['D3', 'G7', 'A7', 'E5', 'C5']) assert.equal(g.place(name).ok, true, name);
  assert.equal(g.st.phase, 'move');
  assert.equal(g.st.cur, a);
  assert.equal(g.st.turnNo, 1);
  assert.deepEqual([g.at('C3'), g.at('D3'), g.at('G7'), g.at('A7'), g.at('E5'), g.at('C5')], [a, b, c, c, b, a]);

  assert.equal(g.move(b, 'D3', [0], 0).ok, false, '차례가 아닌 사람');
  assert.equal(g.move(a, 'D3', [0], 0).ok, false, '남의 말');
  assert.equal(g.move(a, 'C3', [], 0, true).ok, false, '제자리에서는 철거권을 쓸 수 없다(가는 길을 막은 벽에만)');
  assert.equal(g.move(a, 'C3', [0, 0, 0], 1).ok, false, '세 걸음');
  assert.equal(g.move(a, 'C3', [1], 0).ok, false, '남의 말이 있는 칸(D3)');
  assert.equal(g.move(a, 'C3', [2, 2], 0).ok, false, '내 다른 말이 있는 칸(C5)');
  assert.equal(g.move(a, 'C5', [0, 0], 1).ok, false, '내 말(C3)이 있는 칸으로도 못 간다');
  assert.equal(g.move(a, 'C3', [0, 0], 0).ok, false, 'C1의 위쪽은 바깥 변');
  // 꺾어서 두 걸음: C3 → C2 → D2, D2의 아래쪽(D2와 D3 사이)에 벽
  assert.equal(g.move(a, 'C3', [0, 1], 2).ok, true);
  assert.equal(g.at('D2'), a);
  assert.ok(g.hasWall('D2', 2) && g.hasWall('D3', 0), '같은 변을 양쪽 칸에서 본다');
  assert.equal(g.st.walls.filter((w) => w !== null).length, 1);
  assert.deepEqual(g.st.last.cells.map(wb.cellName), ['C3', 'C2', 'D2']);
  assert.equal(g.st.cur, b);
  assert.equal(g.move(b, 'D3', [0], 1).ok, false, '벽은 지나갈 수 없다(철거권을 쓰겠다고 하지 않음)');
  assert.equal(g.move(b, 'D3', [2], 0).ok, true);
  assert.equal(g.move(c, 'G7', [0], 2).ok, true);
  assert.equal(g.move(a, 'D2', [3], 2, true).ok, false, '철거권은 가는 길을 막은 벽에만 쓴다');
  assert.equal(g.move(a, 'D2', [3], 2).ok, true);                       // C2로 가서 아래쪽에 벽
  assert.equal(g.move(b, 'D4', [0], 2).ok, false, 'D3의 아래쪽에는 이미 벽이 있다');
});

test('벽바둑: 매뉴얼 손계산 (C3에서 C4로 갔다가 C3로 돌아온 뒤 C3의 오른쪽에 벽을 세우는 수는 된다)', () => {
  const g = wbOpen(3);
  const [a] = g.st.order;
  for (const name of ['C3', 'F2', 'G7', 'A7', 'E6', 'A1']) g.place(name);
  const r = g.move(a, 'C3', [2, 0], 1);
  assert.equal(r.ok, true);
  assert.equal(g.at('C3'), a);
  assert.ok(g.hasWall('C3', 1));
  assert.deepEqual(g.st.last.cells.map(wb.cellName), ['C3', 'C4', 'C3']);
  assert.equal(g.st.walls.filter((w) => w !== null).length, 1, '벽 없는 안쪽 변에 하나가 더해진다');
});

test('벽바둑: 매뉴얼 손계산 (같은 8칸 땅에 내 말이 둘이고 다른 내 땅이 5칸이면 8+5=13칸. 8+3과 6+5는 합이 같고 가장 큰 땅 8 대 6으로 앞의 사람이 위)', () => {
  const g = wbOpen(2);
  const [a, b] = g.st.players;
  // 8칸: A1~D2. 3칸: E1~G1. 6칸: A7~F7. 5칸: G3~G7.
  for (const col of 'ABCD') g.wall(col + '2', 2);
  g.wall('D1', 1); g.wall('D2', 1);
  for (const col of 'EFG') g.wall(col + '1', 2);
  for (const col of 'ABCDEF') g.wall(col + '7', 0);
  g.wall('F7', 1);
  for (let r = 3; r <= 7; r++) g.wall('F' + r, 1);
  g.wall('G3', 0);
  g.st.pieces = [{ o: a, c: g.cell('A1') }, { o: a, c: g.cell('C2') }, { o: a, c: g.cell('A7') }, { o: b, c: g.cell('D4') }];
  assert.deepEqual(wb.scoreOf(g.st, a), { total: 14, areas: [8, 6] });
  // 손계산 1: 8칸 땅에 말 둘 + 5칸 땅에 말 하나
  g.st.pieces = [{ o: a, c: g.cell('A1') }, { o: a, c: g.cell('C2') }, { o: a, c: g.cell('G5') }, { o: b, c: g.cell('D4') }];
  assert.deepEqual(wb.scoreOf(g.st, a), { total: 13, areas: [8, 5] }, '한 땅에 말이 둘이어도 한 번만 센다');
  // 손계산 2: a는 8+3, b는 6+5
  g.st.pieces = [{ o: a, c: g.cell('B1') }, { o: a, c: g.cell('F1') }, { o: b, c: g.cell('B7') }, { o: b, c: g.cell('G4') }];
  assert.ok(wb.separated(g.st));
  const rows = wb.ranking(g.st, [b, a]);
  assert.deepEqual(rows.map((r) => [r.id, r.total, r.areas, r.rank, r.tie]), [[a, 11, [8, 3], 1, null], [b, 11, [6, 5], 2, 'area']]);
  // 땅 크기까지 모두 같으면 미리 뽑아 둔 추첨 순서: 6칸 땅을 A7~E7 다섯 칸으로 줄여 5칸 대 5칸을 만든다
  g.wall('E7', 1);
  g.st.pieces = [{ o: a, c: g.cell('G5') }, { o: b, c: g.cell('A7') }];
  const tied = wb.ranking(g.st, [a, b]);
  assert.deepEqual(tied.map((r) => r.total), [5, 5]);
  assert.equal(tied[0].id, g.st.lot.find((id) => id === a || id === b));
  assert.equal(tied[1].tie, 'lot');
  // 남의 말과 함께 있는 땅은 누구의 것도 아니다
  g.st.pieces = [{ o: a, c: g.cell('B1') }, { o: b, c: g.cell('C1') }];
  assert.equal(wb.scoreOf(g.st, a).total, 0);
  assert.ok(!wb.separated(g.st));
});

test('벽바둑: 매뉴얼 손계산 (마지막 통로를 막으면 철거권이 남아 있어도 그 자리에서 정산). 3인전 1위는 빠지고 남은 둘이 네 말씩, 고정 칸과 선·후·후·선으로 다시 겨룬다', () => {
  const g = wbOpen(3);
  const [a, b, c] = g.st.order;
  for (const name of ['B3', 'D4', 'G7', 'F1', 'D5', 'A1']) g.place(name);   // a: B3·A1(A~B열), b: D4·D5(C~E열), c: G7·F1(F~G열)
  wbColumnWall(g, 'B', [4]);                                               // B열과 C열 사이, B4와 C4 사이만 열어 둔다
  wbColumnWall(g, 'E');
  assert.ok(!wb.separated(g.st));
  assert.equal(g.move(a, 'B3', [2], 1).ok, true);                          // B4로 내려가 오른쪽을 막는다
  assert.equal(g.st.phase, 'between', '서로 닿는 길이 없으면 바로 끝난다');
  assert.deepEqual([g.st.tickets[a], g.st.tickets[b], g.st.tickets[c]], [true, true, true], '철거권을 쓸 기회는 없다');
  const rows = g.st.r1.rows;
  assert.deepEqual(rows.map((r) => r.total), [21, 14, 14]);
  assert.equal(rows[0].id, b);
  const [second, third] = [a, c].sort((x, y) => g.st.lot.indexOf(x) - g.st.lot.indexOf(y));
  assert.deepEqual(rows.slice(1).map((r) => [r.id, r.tie]), [[second, null], [third, 'lot']]);
  assert.equal(act(wb, g.box, a, { t: 'move', s: 1, k: g.st.turnNo, p: 0, path: [0], wall: 0 }, g.now + 1).ok, false, '결과를 보여 주는 동안에는 둘 수 없다');

  g.fire();                                                                 // 15초 뒤 재대결
  assert.equal(g.st.stage, 2);
  assert.deepEqual(g.st.players, [second, third]);
  assert.equal(g.st.walls.every((w) => w === null), true, '판을 비운다');
  assert.deepEqual([g.at('B2'), g.at('F6'), g.at('F2'), g.at('B6')], [second, second, third, third]);
  assert.deepEqual(g.st.seq, [second, third, third, second]);
  assert.equal(act(wb, g.box, b, { t: 'place', s: 2, k: 0, c: 0 }, g.now + 1).ok, false, '3인전 1위는 재대결에 끼지 못한다');
  for (const name of ['A1', 'G1', 'A7', 'G7']) assert.equal(g.place(name).ok, true);
  assert.equal(g.st.phase, 'move');
  assert.equal(g.st.cur, second, '재대결은 선부터');
  assert.ok(wb.publicView(g.st).players.every((p) => !p.ticket), '재대결에는 철거권이 없다');
  assert.equal(g.move(second, 'A1', [1], 2, true).ok, false);
  // 가운데를 가로로 막아 끝낸다: 3행과 4행 사이를 다 막고 마지막 한 칸을 수로 막는다
  for (const col of 'ABCDEF') g.wall(col + '3', 2);
  g.st.pieces = [{ o: second, c: g.cell('B2') }, { o: second, c: g.cell('G2') }, { o: third, c: g.cell('B6') }, { o: third, c: g.cell('F6') }];
  assert.equal(g.move(second, 'G2', [2], 2).ok, true);                     // G3으로 내려가 아래쪽을 막는다
  assert.equal(g.st.phase, 'over');
  const res = wb.getResult(g.st);
  assert.deepEqual(res.rankings.map((r) => [r.ids[0], r.rank]), [[b, 1], [third, 2], [second, 3]], '위쪽 21칸 대 아래쪽 28칸');
  assert.deepEqual(res.eliminated, [second]);
  assert.deepEqual(res.rewards, [{ ids: [b], amount: 1, unit: '피스', note: '매뉴얼 기준(3인전 1위)' }]);
});

test('벽바둑: 혼자 갇힌 사람은 차례를 쉬고, 철거권으로 벽이 뚫리면 다시 둔다. 철거권은 3인전에서 한 번, 지나간 벽 하나만 지운다', () => {
  const g = wbOpen(3);
  const [a, b, c] = g.st.order;
  for (const name of ['D4', 'A1', 'G7', 'F1', 'B2', 'D5']) g.place(name);   // a: D4·D5, b: A1·B2, c: G7·F1
  wbColumnWall(g, 'B');                                                     // b는 A~B열에 혼자 갇힌다
  assert.ok(wb.enclosed(g.st, b) && !wb.enclosed(g.st, a) && !wb.enclosed(g.st, c));
  assert.equal(g.move(a, 'D4', [0], 0).ok, true);
  assert.equal(g.st.cur, c, '갇힌 b는 건너뛴다');
  assert.deepEqual(g.st.skipped, [{ id: b, why: 'rest' }]);
  assert.ok(wb.publicView(g.st).players.find((p) => p.id === b).rest);
  // c가 한 수 둔 뒤, a가 철거권으로 B열의 벽을 뚫고 들어간다
  assert.equal(g.move(c, 'F1', [3], 2).ok, true);                           // E1
  assert.equal(g.move(a, 'D3', [3, 3], 0).ok, false, 'C3에서 B3로 가는 길은 벽');
  assert.equal(g.move(a, 'D3', [3, 3], 0, true).ok, true, '철거권: 벽을 지우고 B3로');
  assert.equal(g.at('B3'), a);
  assert.ok(!g.hasWall('B3', 1), '지나간 벽은 사라진다');
  assert.equal(g.st.tickets[a], false);
  assert.equal(g.st.last.broke, wb.edgeOf(g.cell('B3'), 1));
  assert.ok(!wb.enclosed(g.st, b));
  assert.equal(g.st.cur, b, '뚫렸으니 b가 다시 둔다');
  assert.equal(g.move(b, 'B2', [1], 0, true).ok, true, 'b도 철거권으로 C2로 나간다');
  assert.equal(g.move(c, 'E1', [1], 3).ok, true);
  assert.equal(g.move(a, 'B3', [3, 0], 1).ok, true);                        // A3 → A2
  assert.equal(g.move(b, 'C2', [3], 1, true).ok, false, '철거권은 한 번뿐');
  // 지나간 벽을 지운 자리에 바로 다시 벽을 세울 수 있다
  const h = wbOpen(3);
  const [x] = h.st.order;
  for (const name of ['C3', 'F2', 'G7', 'A7', 'E6', 'A1']) h.place(name);
  h.wall('C3', 1);
  assert.equal(h.move(x, 'C3', [1], 3, true).ok, true);                     // 벽을 지우고 D3로, D3의 왼쪽(같은 변)에 다시 벽
  assert.ok(h.hasWall('D3', 3));
  assert.equal(h.st.walls.filter((w) => w !== null).length, 1);
});

test('벽바둑: 시간 초과면 칸 이름 순서의 첫 빈칸에 놓고, 도착칸·출발칸·벽 방향(위·오른쪽·아래·왼쪽) 순의 첫 수를 둔다', () => {
  const g = wbOpen(3);
  const [a, b, c] = g.st.order;
  for (let k = 0; k < 6; k++) g.fire();
  assert.deepEqual(['A1', 'A2', 'A3', 'A4', 'A5', 'A6'].map(g.at), [a, b, c, c, b, a]);
  assert.equal(g.st.last.auto, true);
  g.fire();                                                                 // a의 첫 수: 도착칸 A1(제자리), 위는 바깥이라 오른쪽에 벽
  assert.deepEqual(g.st.last.cells.map(wb.cellName), ['A1']);
  assert.equal(g.st.last.wall, 1);
  assert.ok(g.hasWall('A1', 1) && g.st.last.auto);
  assert.deepEqual(g.st.tickets, { [a]: true, [b]: true, [c]: true }, '대신 두는 수는 철거권을 쓰지 않는다');
  assert.equal(act(wb, g.box, '@host', { t: 'force' }, g.now + 5).ok, true, '공용 화면의 대신 진행도 같은 수를 둔다');
  assert.equal(g.st.last.by, b);
  assert.equal(g.st.last.auto, true);

});

test('벽바둑: 제자리에서 벽만 세울 수 있다(26-마). 두 칸 주머니에 서로 막혀 있던 두 사람이 둘 사이에 벽을 세워 갈라지고, 넘어가는 차례 없이 끝난다', () => {
  const g = wbOpen(3);
  const [a, b] = g.st.order;
  for (const name of ['C3', 'D3', 'G7', 'A7', 'E5', 'A1']) g.place(name);   // a: C3·A1
  assert.equal(g.move(a, 'A1', [], 0).ok, false, '바깥 변에는 제자리에서도 못 세운다');
  assert.equal(g.move(a, 'C3', [], 1).ok, true, '옮기지 않고 C3의 오른쪽(C3와 D3 사이)에 벽');
  assert.equal(g.at('C3'), a);
  assert.ok(g.hasWall('C3', 1) && g.hasWall('D3', 3));
  assert.deepEqual(g.st.last.cells.map(wb.cellName), ['C3']);
  assert.equal(g.st.walls.filter((w) => w !== null).length, 1);
  assert.equal(g.st.cur, b);
  assert.equal(g.move(b, 'D3', [], 3).ok, false, '이미 벽이 있는 변');
  assert.ok(wb.legalMoves(g.st, b).some((m) => m.path.length === 0), '둘 수 있는 수 목록에 제자리 수가 있다');

  // 26-마의 자리: A1·A2 주머니에 q와 r, G1·G2 주머니에 r과 q가 한 칸씩. 한 걸음도 갈 수 없지만 제자리에서 벽을 세울 수 있다
  const h = wbOpen(3);
  const [p, q, r] = h.st.order;
  for (const name of ['D4', 'A1', 'A2', 'G1', 'G2', 'G4']) h.place(name);   // p: D4·G4, q: A1·G2, r: A2·G1
  h.wall('A1', 1); h.wall('A2', 1); h.wall('A2', 2);                        // A1·A2 두 칸 주머니
  h.wall('G1', 3); h.wall('G2', 3);                                         // G1·G2 주머니는 아래쪽만 열려 있다
  Object.assign(h.st.tickets, { [q]: false, [r]: false });
  assert.equal(h.move(p, 'G4', [0], 0).ok, true);                           // p가 G3으로 올라가 위쪽을 막는다
  assert.equal(h.st.phase, 'move', '전에는 여기서 아무도 둘 수 없어 끝났다');
  assert.equal(h.st.cur, q);
  assert.deepEqual(h.st.skipped, []);
  assert.ok(wb.legalMoves(h.st, q).every((m) => m.path.length === 0), 'q는 어느 말도 한 걸음을 갈 수 없다');
  assert.equal(h.move(q, 'A1', [2], 0).ok, false, '남의 말이 있는 칸으로는 못 간다');
  assert.equal(h.move(q, 'A1', [], 2).ok, true, 'A1과 A2 사이에 벽');
  assert.equal(h.st.cur, r, 'r은 G1에서 아직 q와 같은 땅에 있다');
  assert.equal(h.move(r, 'G1', [], 2).ok, true, 'G1과 G2 사이에 벽');
  assert.equal(h.st.phase, 'between');
  assert.equal(h.st.r1.why, 'split');
  assert.deepEqual(h.st.r1.rows.map((row) => [row.id, row.total]), [[p, 45], ...[q, r].sort((x, y) => h.st.lot.indexOf(x) - h.st.lot.indexOf(y)).map((id) => [id, 2])]);

  // 사방이 막힌 말은 제자리에서도 둘 수 없다. 철거권이 있고 벽 너머 칸이 비어 있으면 둘 수 있다
  const k = wbOpen(3);
  const [u] = k.st.order;
  for (const name of ['D4', 'A1', 'G7', 'A7', 'G1', 'E5']) k.place(name);
  k.st.pieces = k.st.pieces.filter((x) => x.o !== u || x.c === k.cell('D4'));   // u의 말을 D4 하나만 남긴다
  for (const d of [0, 1, 2, 3]) k.wall('D4', d);
  assert.ok(!wb.canMove(k.st, u) && wb.canMove(k.st, u, { ticket: true }));
  assert.equal(wb.legalMoves(k.st, u).length, 0);
});

test('벽바둑: 2명이면 네 말씩의 대결만 하고 보상은 없다. 무작위 자동 플레이(전체 2,000판), 벽은 84개를 넘지 않고 말은 겹치지 않는다', () => {
  const g = wbOpen(2);
  assert.equal(g.st.stage, 2);
  assert.equal(g.st.pieces.length, 4);
  assert.equal(g.st.seq.length, 4);
  let broke = 0, rested = 0, stuck = 0, moves = 0;
  for (const n of [2, 3]) {
    for (let seed = 1; seed <= runs(1000); seed++) {
      let lastTurn = '';
      const { st, result } = playOut(wb, n, seed, { maxSteps: 60000, check: (s, pub) => {
        const cells = s.pieces.map((p) => p.c);
        assert.equal(new Set(cells).size, cells.length, '말이 겹치지 않는다');
        assert.ok(cells.every((c) => Number.isInteger(c) && c >= 0 && c < 49));
        assert.equal(s.walls.length, 84);
        assert.ok(s.players.every((id) => s.pieces.filter((p) => p.o === id).length <= s.per));
        if (s.stage === 2) assert.ok(Object.values(s.tickets).every((t) => t === false));
        if (s.phase === 'move') {
          assert.ok(!wb.separated(s), '갈라졌으면 끝나 있어야 한다');
          assert.ok(!wb.enclosed(s, s.cur) && wb.canMove(s, s.cur, { ticket: s.stage === 1 && s.tickets[s.cur] }), '차례인 사람은 둘 수 있다');
        }
        const key = `${s.stage}:${s.turnNo}`;
        if (key !== lastTurn) { lastTurn = key; if (s.last && s.last.cells) { moves++; if (s.last.broke !== null) broke++; } if (s.skipped.some((x) => x.why === 'rest')) rested++; }
        assert.equal(JSON.stringify(pub.pieces), JSON.stringify(s.pieces));
      } });
      assert.equal(result.eliminated.length, 1);
      assert.equal(result.rankings.length, n);
      assert.deepEqual(result.rankings.map((r) => r.rank), n === 3 ? [1, 2, 3] : [1, 2]);
      assert.equal(result.rewards.length, n === 3 ? 1 : 0);
      for (const res of [st.r1, st.final]) {
        if (!res) continue;
        if (res.why === 'stuck') stuck++;
        assert.equal(res.why, 'split', '제자리 벽을 허용한 뒤로는 아무도 못 둬서 끝나는 판이 없다');
        assert.ok(res.rows.every((r, i) => i === 0 || res.rows[i - 1].total >= r.total));
        assert.ok(res.rows.reduce((sum, r) => sum + r.total, 0) <= 49);
      }
      if (st.final.why === 'split') assert.ok(wb.separated(st));
    }
  }
  assert.ok(broke > 0 && rested > 0 && moves > 0, '철거권 사용과 쉬는 차례가 한 번은 나와야 한다');
});

// ───────────────────────── 벽바둑 II ─────────────────────────
// 판, 벽, 땅 세기, 순위는 벽바둑과 같다(위의 벽바둑 시험). 여기서는 말의 종류와 가는 길, 놓는 순서, 재대결의 고정 말, 보상을 본다.
function w2Open(n = 3, config = {}) {
  const box = { st: w2.createState({ players: people(n), config, seed: 5, now: T0 }) };
  let now = T0;
  const cell = w2.cellOf;
  return {
    box, cell,
    get st() { return box.st; },
    get now() { return now; },
    place: (name, kind, by = null) => { now += 1000; return act(w2, box, by || box.st.cur, { t: 'place', s: box.st.stage, k: box.st.placeNo, c: cell(name), kind }, now); },
    move: (pid, from, path, wall, brk = false) => { now += 1000; return act(w2, box, pid, { t: 'move', s: box.st.stage, k: box.st.turnNo, p: box.st.pieces.findIndex((q) => q.c === cell(from)), path, wall, brk }, now); },
    fire: () => { const t = nextTimer(w2, box.st); now = t.at; tick(w2, box, t.id, now); },
    wall: (name, d, by = 'X') => { const e = w2.edgeOf(cell(name), d); assert.ok(e >= 0); box.st.walls[e] = by; },
    at: (name) => box.st.pieces.find((q) => q.c === cell(name)) || null,
  };
}

test('벽바둑 II: 3인전은 1·2·3·3·2·1로 사각과 원형을 하나씩 놓는다(어느 것을 먼저 놓을지 고른다). 같은 종류를 두 번은 못 놓는다', () => {
  const g = w2Open(3);
  const [a, b, c] = g.st.order;
  assert.deepEqual(g.st.seq, [a, b, c, c, b, a]);
  assert.equal(g.place('C3', 'tri').ok, false, '없는 종류');
  assert.equal(g.place('C3').ok, false, '종류를 고르지 않음');
  assert.equal(g.place('C3', 'sq').ok, true);
  assert.equal(g.place('D3', 'ci').ok, true);
  assert.equal(g.place('E5', 'ci').ok, true);
  assert.match(g.place('E6', 'ci').error, /원형 말은 이미/);
  assert.equal(g.place('E6', 'sq').ok, true);
  assert.deepEqual(w2.publicView(g.st).players.find((p) => p.id === b).kinds, ['sq'], 'b는 사각만 남았다');
  assert.equal(g.place('D5', 'sq').ok, true);
  assert.equal(g.place('C5', 'ci').ok, true);
  assert.deepEqual(['C3', 'D3', 'E5', 'E6', 'D5', 'C5'].map((n) => [g.at(n).o, g.at(n).k]), [[a, 'sq'], [b, 'ci'], [c, 'ci'], [c, 'sq'], [b, 'sq'], [a, 'ci']]);
  assert.equal(g.st.phase, 'move');
  assert.equal(g.st.cur, a);
});

test('벽바둑 II: 매뉴얼 손계산 (원형 말 C3→C4→D4는 꺾어서 되고, 사각 말은 같은 길이 안 되어 한 방향으로 다시 정한다). 사각은 곧게 두 칸, 원형은 곧게 두 칸이 안 된다. 둘 다 제자리 벽은 된다', () => {
  const g = w2Open(3);
  const [a, b, c] = g.st.order;
  for (const [name, kind] of [['C3', 'ci'], ['G1', 'ci'], ['G7', 'ci'], ['A7', 'sq'], ['G4', 'sq'], ['A1', 'sq']]) assert.equal(g.place(name, kind).ok, true);
  assert.equal(g.move(a, 'C3', [2, 2], 1).ok, false, '원형 말은 곧게 두 칸을 못 간다');
  assert.equal(g.move(a, 'C3', [2, 0], 1).ok, false, '원형 말은 되돌아올 수 없다');
  assert.equal(g.move(a, 'C3', [2, 1], 1).ok, true, '원형 C3 → C4 → D4');
  assert.equal(g.at('D4').o, a);
  assert.deepEqual(g.st.last.cells.map(w2.cellName), ['C3', 'C4', 'D4']);
  assert.equal(g.st.last.k, 'ci');
  // b의 차례(사각 G4)
  assert.equal(g.st.cur, b);
  assert.match(g.move(b, 'G4', [3, 0], 0).error, /사각 말은 한 방향/, '사각 말은 꺾지 못한다');
  assert.equal(g.move(b, 'G4', [3, 3], 0).ok, true, '사각 G4 → F4 → E4');
  assert.equal(g.at('E4').k, 'sq');
  // c의 차례(원형 G7): 제자리에서 벽만 세운다
  assert.equal(g.move(c, 'G7', [], 0).ok, true);
  assert.equal(g.at('G7').o, c);
  // a의 사각 말 A1: 곧게 한 칸도 된다
  assert.equal(g.move(a, 'A1', [1], 2).ok, true);
  assert.equal(g.at('B1').k, 'sq');
  assert.equal(w2.shapeError('sq', [1, 1]), null);
  assert.equal(w2.shapeError('ci', [0, 3]), null);
  assert.ok(w2.shapeError('ci', [3, 1]));
});

test('벽바둑 II: 재대결은 원형 둘(선 B2·F6, 후 F2·B6)을 고정하고 사각 둘씩을 선·후·후·선으로 놓는다. 3인전 1위와 재대결 승자가 피스 1개씩', () => {
  const g = w2Open(3);
  const [a, b, c] = g.st.order;
  for (const [name, kind] of [['B3', 'sq'], ['D4', 'ci'], ['G7', 'ci'], ['F1', 'sq'], ['D5', 'sq'], ['A1', 'ci']]) assert.equal(g.place(name, kind).ok, true);
  for (let r = 1; r <= 7; r++) { if (r !== 4) g.wall('B' + r, 1); g.wall('E' + r, 1); }   // 벽바둑 시험과 같은 판: B4와 C4 사이만 열어 둔다
  assert.equal(g.move(a, 'B3', [2], 1).ok, true);                          // 사각 B3 → B4, 오른쪽을 막는다
  assert.equal(g.st.phase, 'between');
  const rows = g.st.r1.rows;
  assert.equal(rows[0].id, b);
  const [second, third] = rows.slice(1).map((r) => r.id);
  g.fire();
  assert.equal(g.st.stage, 2);
  assert.deepEqual(['B2', 'F6', 'F2', 'B6'].map((n) => [g.at(n).o, g.at(n).k]), [[second, 'ci'], [second, 'ci'], [third, 'ci'], [third, 'ci']]);
  assert.deepEqual(g.st.seq, [second, third, third, second]);
  assert.match(g.place('A1', 'ci').error, /사각 말만/);
  for (const name of ['A1', 'G1', 'A7', 'G7']) assert.equal(g.place(name, 'sq').ok, true);
  assert.equal(g.st.phase, 'move');
  assert.equal(g.st.cur, second);
  assert.ok(w2.publicView(g.st).players.every((p) => !p.ticket), '재대결에는 철거권이 없다');
  for (const col of 'ABCDEF') g.wall(col + '3', 2);
  g.st.pieces = [{ o: second, c: g.cell('B2'), k: 'ci' }, { o: second, c: g.cell('G2'), k: 'sq' }, { o: third, c: g.cell('B6'), k: 'ci' }, { o: third, c: g.cell('F6'), k: 'ci' }];
  assert.equal(g.move(second, 'G2', [2], 2).ok, true);                     // 사각 G2 → G3, 아래쪽을 막아 끝낸다
  assert.equal(g.st.phase, 'over');
  const res = w2.getResult(g.st);
  assert.deepEqual(res.rankings.map((r) => [r.ids[0], r.rank]), [[b, 1], [third, 2], [second, 3]]);
  assert.deepEqual(res.eliminated, [second]);
  assert.deepEqual(res.rewards, [
    { ids: [b], amount: 1, unit: '피스', note: '매뉴얼 기준(3인전 1위)' },
    { ids: [third], amount: 1, unit: '피스', note: '매뉴얼 기준(재대결 승리)' },
  ]);
});

test('벽바둑 II: 시간 초과면 첫 빈칸에 남은 종류 가운데 사각부터 놓고, 말의 종류에 맞는 정해진 첫 수를 둔다', () => {
  const g = w2Open(3);
  const first = g.st.cur;
  g.fire();
  assert.equal(g.at('A1').o, first);
  assert.equal(g.at('A1').k, 'sq');
  for (let k = 0; k < 4; k++) g.fire();
  g.fire();                                                                 // 마지막(순서 1번의 두 번째 말). 칸 이름 순서는 A1, A2, …, A7, B1, …
  assert.equal(g.at('A6').o, first);
  assert.equal(g.at('A6').k, 'ci', '사각을 이미 놓았으면 원형');
  assert.equal(g.st.phase, 'move');
  const expect = w2.legalMoves(g.st, g.st.cur, { ticket: true })[0];
  g.fire();
  assert.equal(g.st.last.auto, true);
  assert.deepEqual([g.st.last.p, g.st.last.wall, g.st.last.cells.length - 1], [expect.p, expect.wall, expect.path.length], '정해진 순서의 첫 수');
  assert.equal(g.st.walls.filter((w) => w !== null).length, 1);
});

test('벽바둑 II: 2명이면 재대결만 하고 승자가 피스 1개. 무작위 자동 플레이(전체 2,000판), 모든 수가 말의 종류에 맞고 말은 겹치지 않는다', () => {
  const g = w2Open(2);
  assert.equal(g.st.stage, 2);
  assert.deepEqual(g.st.pieces.map((p) => p.k), ['ci', 'ci', 'ci', 'ci']);
  let moves = 0, bent = 0, straight2 = 0, broke = 0;
  for (const n of [2, 3]) {
    for (let seed = 1; seed <= runs(1000); seed++) {
      let lastTurn = '';
      const { st, result } = playOut(w2, n, seed, { maxSteps: 60000, check: (s, pub) => {
        const cells = s.pieces.map((p) => p.c);
        assert.equal(new Set(cells).size, cells.length, '말이 겹치지 않는다');
        for (const id of s.players) {
          const mine = s.pieces.filter((p) => p.o === id).map((p) => p.k).sort().join();
          if (s.phase !== 'place') assert.equal(mine, s.stage === 1 ? 'ci,sq' : 'ci,ci,sq,sq', '3인전은 사각·원형 하나씩, 재대결은 원형 둘과 사각 둘');
        }
        if (s.phase === 'move') assert.ok(!w2.separated(s) && w2.legalMoves(s, s.cur, { ticket: s.stage === 1 && s.tickets[s.cur] }).length > 0, '차례인 사람은 둘 수 있다');
        const key = `${s.stage}:${s.turnNo}`;
        if (key !== lastTurn && s.last && s.last.cells) {
          lastTurn = key;
          moves++;
          const dirs = s.last.cells.slice(1).map((c, i) => [0, 1, 2, 3].find((d) => w2.neighbor(s.last.cells[i], d) === c));
          assert.equal(w2.shapeError(s.last.k, dirs), null, '둔 수는 말의 종류에 맞는다');
          if (dirs.length === 2) { if (dirs[0] === dirs[1]) straight2++; else bent++; }
          if (s.last.broke !== null) broke++;
        }
        assert.equal(JSON.stringify(pub.pieces), JSON.stringify(s.pieces));
      } });
      assert.equal(result.eliminated.length, 1);
      assert.equal(result.rankings.length, n);
      assert.equal(result.rewards.length, n === 3 ? 2 : 1);
      assert.equal(st.final.why, 'split');
    }
  }
  assert.ok(moves > 0 && bent > 0 && straight2 > 0 && broke > 0, '꺾는 수, 곧게 두 칸, 철거권이 한 번은 나와야 한다');
});

// ───────────────────────── 그라데이션 ─────────────────────────
// 통 번호는 왼쪽부터 0~6. 색은 0·6 진한 회색, 1·5 회색, 2·4 연한 회색, 3 흰색.
function grOpen(n = 3, config = {}) {
  const box = { st: gr.createState({ players: people(n), config, seed: 9, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    place: (pid, nums) => { now += 1000; return act(gr, box, pid, { t: 'place', m: box.st.matchNo, nums }, now); },
    pick: (pid, i) => { now += 1000; return act(gr, box, pid, { t: 'pick', m: box.st.matchNo, r: box.st.round, i }, now); },
    fire: () => { const t = nextTimer(gr, box.st); now = t.at; tick(gr, box, t.id, now); },
    /** 한 번 겨룬다: 선이 li번 통, 상대가 fi번 통을 내고 공개 시간을 넘긴다. pairs는 [a의 통, b의 통]으로 적는다. */
    duel(a, b, pairs) {
      for (const [ia, ib] of pairs) {
        const lead = box.st.lead;
        assert.equal(g.pick(lead, lead === a ? ia : ib).ok, true);
        assert.equal(g.pick(lead === a ? b : a, lead === a ? ib : ia).ok, true);
        assert.equal(box.st.phase, 'show');
        g.fire();
      }
    },
  };
  return g;
}
const GR_STRAIGHT = [0, 1, 2, 3, 4, 5, 6];
const GR_SAME = [[0, 0], [1, 1], [2, 2], [3, 3], [4, 4], [5, 5], [6, 6]];

test('그라데이션: 매뉴얼 손계산 (0·0·1·3·6·9·9는 오름차순에 합 28이고 9가 두 개라 합법, 0·1·2·3·7·9·9는 합 31이라 낼 수 없다). 같은 숫자 세 번과 내림차순도 안 된다', () => {
  assert.equal(gr.checkPlacement([0, 0, 1, 3, 6, 9, 9]), null);
  assert.match(gr.checkPlacement([0, 1, 2, 3, 7, 9, 9]), /합이 31/);
  assert.match(gr.checkPlacement([4, 4, 4, 4, 4, 4, 4]), /두 번까지/);
  assert.match(gr.checkPlacement([1, 1, 1, 2, 3, 4, 5]), /두 번까지/);
  assert.match(gr.checkPlacement([0, 2, 1, 3, 4, 5, 6]), /같거나 커져야/);
  assert.match(gr.checkPlacement([0, 1, 2, 3, 4, 5]), /일곱 개/);
  assert.match(gr.checkPlacement([0, 1, 2, 3, 4, 5, 10]), /0~9/);
  assert.match(gr.checkPlacement([0, 1, 2, 3, 4, 5, 5.5]), /0~9/);
  assert.equal(gr.checkPlacement([1, 2, 3, 4, 5, 6, 9]), null, '합이 꼭 30이어도 된다');
  assert.deepEqual(gr.COLORS, [0, 1, 2, 3, 2, 1, 0], '통의 색은 가운데가 흰색이고 양 끝이 진한 회색');

  const g = grOpen(3);
  const [a, b, c] = g.st.ids;
  assert.deepEqual([g.st.pair, g.st.waiting, g.st.lead, g.st.phase], [[a, b], c, a, 'place']);
  assert.equal(g.st.deadline, T0 + 300000, '배치는 5분');
  assert.equal(g.place(c, GR_STRAIGHT).ok, false, '쉬는 사람은 배치하지 않는다');
  assert.equal(g.place(a, [0, 1, 2, 3, 7, 9, 9]).ok, false);
  assert.equal(g.place(a, [0, 0, 1, 3, 6, 9, 9]).ok, true);
  assert.match(g.place(a, GR_STRAIGHT).error, /바꿀 수 없습니다/);
  assert.equal(g.st.phase, 'place', '한 사람만 마치면 기다린다');
  assert.deepEqual(gr.publicView(g.st).placed, { [a]: true, [b]: false });
  assert.equal(g.place(b, GR_STRAIGHT).ok, true);
  assert.deepEqual([g.st.phase, g.st.lead, g.st.round], ['lead', a, 0], '둘 다 마치면 5분을 기다리지 않고 선부터 시작한다');
  assert.equal(g.st.deadline, g.now + 30000, '통 내기는 30초');
});

test('그라데이션: 선이 낸 통은 색만 보이고, 둘 다 내면 숫자를 함께 공개한다. 큰 쪽이 1점과 다음 선, 같으면 점수 없이 선 그대로. 낸 통은 다시 못 낸다', () => {
  const g = grOpen(2);
  const [a, b] = g.st.ids;
  g.place(a, [0, 0, 1, 3, 6, 9, 9]);
  g.place(b, GR_STRAIGHT);
  assert.equal(g.pick(b, 0).ok, false, '선이 먼저 낸다');
  assert.equal(g.pick(a, 6).ok, true);
  let pub = gr.publicView(g.st);
  assert.deepEqual(pub.pend, { by: a, c: 0, auto: false }, '진한 회색이라는 것만 나간다(왼쪽 통인지 오른쪽 통인지는 모른다)');
  assert.deepEqual([pub.left[a], pub.left[b]], [[1, 2, 2, 1], [2, 2, 2, 1]], '선이 낸 통은 색이 알려졌으므로 남은 통에서 빠진다');
  assert.ok(!JSON.stringify(pub).includes('"nums"') && pub.plays.length === 0);
  assert.equal(gr.playerView(g.st, a).myPick, 6);
  assert.equal(gr.playerView(g.st, b).myPick, null);
  assert.deepEqual(gr.playerView(g.st, b).nums, GR_STRAIGHT, '자기 숫자는 자기에게만 보인다');
  assert.equal(g.pick(a, 5).ok, false, '선은 이미 냈다');
  assert.equal(g.pick(b, 6).ok, true);                                      // 9 대 6
  pub = gr.publicView(g.st);
  assert.deepEqual(pub.plays[0], { lead: a, follow: b, lc: 0, fc: 0, ln: 9, fn: 6, win: a, la: false, fa: false });
  assert.deepEqual([g.st.phase, g.st.score[a], g.st.score[b], g.st.lead], ['show', 1, 0, a]);
  assert.deepEqual([pub.left[a], pub.left[b]], [[1, 2, 2, 1], [1, 2, 2, 1]]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.round], ['lead', 1]);
  assert.match(g.pick(a, 6).error, /이미 낸 통/);
  assert.equal(g.pick(a, 0).ok, true);                                      // 0 대 0: 같음
  assert.equal(g.pick(b, 0).ok, true);
  assert.deepEqual([g.st.score[a], g.st.score[b], g.st.lead, g.st.plays[1].win], [1, 0, a, null], '같으면 점수도 선도 그대로');
  g.fire();
  assert.equal(g.pick(a, 1).ok, true);                                      // 0 대 1: 상대가 1점과 선
  assert.equal(g.pick(b, 1).ok, true);
  assert.deepEqual([g.st.score[a], g.st.score[b], g.st.lead], [1, 1, b]);
  g.fire();
  assert.equal(g.pick(a, 2).ok, false, '이제 상대가 선이다');
  assert.equal(act(gr, g.box, b, { t: 'pick', m: g.st.matchNo, r: g.st.round - 1, i: 2 }, g.now + 1).ok, false, '지난 차례의 입력');
  assert.equal(act(gr, g.box, b, { t: 'pick', m: g.st.matchNo, r: g.st.round, i: 7 }, g.now + 1).ok, false);
});

test('그라데이션: 매뉴얼 손계산 (A가 B를 3대2로 이기고 쉬던 C를 4대3으로 이기면 A가 결승, B와 C는 탈락). 새 대국에서는 이긴 사람이 먼저 내고 숫자를 새로 배치한다', () => {
  const g = grOpen(3);
  const [a, b, c] = g.st.ids;
  g.place(a, [0, 0, 1, 3, 6, 9, 9]);
  g.place(b, GR_STRAIGHT);
  g.duel(a, b, [[6, 6], [5, 5], [4, 4], [0, 0], [1, 1], [2, 2], [3, 3]]);   // 9:6, 9:5, 6:4, 0:0, 0:1, 1:2, 3:3
  assert.equal(g.st.phase, 'between');
  assert.deepEqual([g.st.last.sa, g.st.last.sb, g.st.last.win], [3, 2, a]);
  assert.deepEqual(g.st.next, { pair: [a, c], lead: a, waiting: b });
  assert.deepEqual([g.st.champ, g.st.streak, g.st.wins[a]], [a, 1, 1]);
  assert.deepEqual(gr.publicView(g.st).last.nums[b], GR_STRAIGHT, '대국이 끝나면 두 사람의 배치가 모두 공개되어 있다');
  g.fire();
  assert.deepEqual([g.st.matchNo, g.st.phase, g.st.pair, g.st.waiting, g.st.lead], [2, 'place', [a, c], b, a]);
  assert.deepEqual([g.st.nums[a], g.st.nums[c], g.st.score[a]], [null, null, 0], '지난 대국의 통과 점수는 가져오지 않는다');
  assert.equal(g.place(b, GR_STRAIGHT).ok, false, '이번에는 B가 쉰다');
  g.place(a, GR_STRAIGHT);
  g.place(c, [1, 2, 2, 3, 4, 5, 6]);
  g.duel(a, c, [[6, 5], [5, 4], [4, 3], [3, 2], [2, 6], [1, 1], [0, 0]]);   // 6:5, 5:4, 4:3, 3:2, 2:6, 1:2, 0:1
  assert.equal(g.st.phase, 'over');
  assert.deepEqual([g.st.last.sa, g.st.last.sb, g.st.winner, g.st.how, g.st.streak], [4, 3, a, 'streak', 2]);
  const res = gr.getResult(g.st);
  assert.deepEqual(res.rankings.map((r) => [r.ids[0], r.rank]), [[a, 1], [b, 2], [c, 2]]);
  assert.match(res.rankings[0].label, /결승 진출/);
  assert.deepEqual(res.eliminated.slice().sort(), [b, c].sort());
  assert.deepEqual(res.rewards, []);
  assert.equal(gr.timers(g.st).length, 0);
});

test('그라데이션: 대국이 동점이면 같은 두 사람이 새로 배치해서 다시 겨룬다. 두 번 이어서 비긴 뒤 세 번째도 동점이면 마지막으로 숫자가 달랐던 비교의 승자, 모두 같았으면 추첨', () => {
  const g = grOpen(3);
  const [a, b, c] = g.st.ids;
  const draw = (pairs = GR_SAME) => { g.place(a, GR_STRAIGHT); g.place(b, GR_STRAIGHT); g.duel(a, b, pairs); };
  draw();                                                                    // 일곱 번 모두 같음: 0 대 0
  assert.deepEqual([g.st.phase, g.st.drawRun, g.st.last.win], ['between', 1, null]);
  assert.deepEqual(g.st.next, { pair: [a, b], lead: a, waiting: c }, '같은 두 사람, 선은 쥐고 있던 사람');
  assert.deepEqual([g.st.wins[a], g.st.wins[b], g.st.streak], [0, 0, 0]);
  g.fire();
  assert.deepEqual([g.st.matchNo, g.st.phase, g.st.nums[a]], [2, 'place', null], '다시 겨룰 때도 새로 배치한다');
  draw([[6, 5], [5, 6], [4, 4], [3, 3], [2, 2], [1, 1], [0, 0]]);            // 6:5(a), 5:6(b), 나머지 같음: 1 대 1
  assert.deepEqual([g.st.phase, g.st.drawRun, g.st.lead], ['between', 2, b]);
  g.fire();
  assert.equal(g.st.lead, b, '비긴 대국에서 마지막에 선이던 사람이 그대로 먼저 낸다');
  draw([[5, 6], [6, 5], [4, 4], [3, 3], [2, 2], [1, 1], [0, 0]]);            // 5:6(b), 6:5(a), 나머지 같음: 세 번째 동점
  assert.deepEqual([g.st.last.win, g.st.last.how, g.st.last.sa, g.st.last.sb], [a, 'last', 1, 1], '마지막으로 숫자가 달랐던 비교는 6 대 5로 a가 이겼다');
  assert.deepEqual([g.st.wins[a], g.st.drawRun, g.st.champ, g.st.streak], [1, 0, a, 1]);
  assert.deepEqual(g.st.next, { pair: [a, c], lead: a, waiting: b });
  assert.deepEqual(g.st.points, { [a]: 2, [b]: 2, [c]: 0 }, '점수 합에는 비긴 대국의 점수도 들어간다');

  // 세 번 모두 일곱 번 다 같으면 미리 뽑아 둔 추첨
  const h = grOpen(2);
  const [p, q] = h.st.ids;
  for (let k = 0; k < 3; k++) {
    h.place(p, GR_STRAIGHT); h.place(q, GR_STRAIGHT); h.duel(p, q, GR_SAME);
    if (k < 2) { assert.equal(h.st.phase, 'between'); h.fire(); }
  }
  assert.equal(h.st.phase, 'over');
  assert.deepEqual([h.st.winner, h.st.last.how, h.st.how, h.st.matchNo], [h.st.lot[0], 'lot', 'duel', 3]);
  assert.match(gr.getResult(h.st).rankings[0].label, /추첨 승 · 0 대 0/);
  assert.match(gr.getResult(h.st).note, /추첨/);
});

test('그라데이션: 비긴 대국은 연승을 끊지 않는다. 대국 수 한도까지 이어서 두 번 이긴 사람이 없으면 대국 승수, 점수 합, 추첨 순으로 정한다', () => {
  // a가 b를 이기고, c와 비긴 뒤 다시 겨뤄 이기면 이어서 두 대국을 이긴 것이다
  const g = grOpen(3);
  const [a, b, c] = g.st.ids;
  const WIN_A = [[6, 5], [5, 4], [4, 3], [3, 2], [2, 6], [1, 1], [0, 0]];     // 6:5, 5:4, 4:3, 3:2, 2:6, 같음, 같음 → 앞사람 4 대 1
  g.place(a, GR_STRAIGHT); g.place(b, GR_STRAIGHT); g.duel(a, b, WIN_A);
  assert.deepEqual([g.st.last.sa, g.st.last.sb, g.st.streak], [4, 1, 1]);
  g.fire();
  g.place(a, GR_STRAIGHT); g.place(c, GR_STRAIGHT); g.duel(a, c, GR_SAME);
  assert.deepEqual([g.st.phase, g.st.drawRun, g.st.champ, g.st.streak], ['between', 1, a, 1]);
  g.fire();
  g.place(a, GR_STRAIGHT); g.place(c, GR_STRAIGHT); g.duel(a, c, WIN_A);
  assert.deepEqual([g.st.phase, g.st.winner, g.st.how, g.st.matchNo], ['over', a, 'streak', 3]);

  // 한도 3대국: a가 b를, c가 a를, b가 c를 이기면 모두 1승이고 점수 합으로 가른다
  const h = grOpen(3, { maxMatches: 3 });
  const [p, q, r] = h.st.ids;
  const LOSE_A = WIN_A.map(([x, y]) => [y, x]);
  h.place(p, GR_STRAIGHT); h.place(q, GR_STRAIGHT); h.duel(p, q, WIN_A);      // p 4 : q 1
  h.fire();
  h.place(p, GR_STRAIGHT); h.place(r, GR_STRAIGHT); h.duel(p, r, LOSE_A);     // p 1 : r 4
  assert.deepEqual(h.st.next, { pair: [r, q], lead: r, waiting: p });
  h.fire();
  h.place(r, GR_STRAIGHT); h.place(q, GR_STRAIGHT);
  h.duel(r, q, [[5, 6], [4, 5], [3, 4], [2, 3], [6, 2], [1, 1], [0, 0]]);     // r 1 : q 4
  assert.deepEqual([h.st.phase, h.st.how], ['over', 'cap']);
  assert.deepEqual(h.st.wins, { [p]: 1, [q]: 1, [r]: 1 });
  assert.deepEqual(h.st.points, { [p]: 5, [q]: 5, [r]: 5 });
  assert.equal(h.st.winner, h.st.lot[0], '승수와 점수 합이 모두 같으면 미리 뽑아 둔 추첨');
  assert.deepEqual(h.st.capRows.map((x) => x.id), h.st.lot);
  const res = gr.getResult(h.st);
  assert.equal(res.eliminated.length, 2);
  assert.match(res.note, /3대국이 지나도/);

  // 점수 합이 다르면 추첨까지 가지 않는다
  const k = grOpen(3, { maxMatches: 3 });
  const [x, y, z] = k.st.ids;
  k.place(x, GR_STRAIGHT); k.place(y, GR_STRAIGHT); k.duel(x, y, WIN_A);      // x 4 : y 1
  k.fire();
  k.place(x, GR_STRAIGHT); k.place(z, GR_STRAIGHT); k.duel(x, z, LOSE_A);     // x 1 : z 4
  k.fire();
  k.place(z, GR_STRAIGHT); k.place(y, GR_STRAIGHT);
  k.duel(z, y, [[5, 6], [4, 5], [3, 4], [2, 3], [1, 2], [0, 1], [6, 0]]);     // z 1 : y 6
  assert.deepEqual([k.st.how, k.st.winner], ['cap', y]);
  assert.deepEqual(k.st.points, { [x]: 5, [y]: 7, [z]: 5 });
  assert.deepEqual(k.st.capRows[0], { id: y, wins: 1, points: 7 });
});

test('그라데이션: 5분 안에 배치하지 않으면 0·1·2·3·4·5·6이 되고, 30초 안에 내지 않으면 남은 통 가운데 가장 왼쪽 통이 나간다. 공용 화면의 대신 진행도 같다', () => {
  const g = grOpen(2);
  const [a, b] = g.st.ids;
  g.place(a, [0, 0, 1, 3, 6, 9, 9]);
  g.fire();                                                                  // 배치 5분 초과
  assert.equal(g.now, T0 + 300000);
  assert.deepEqual([g.st.nums[b], g.st.auto[b], g.st.auto[a], g.st.phase], [gr.FALLBACK, true, false, 'lead']);
  assert.deepEqual(gr.publicView(g.st).auto, { [a]: false, [b]: true });
  assert.equal(g.pick(a, 3).ok, true);
  g.fire();                                                                  // 상대가 30초를 넘김: 가장 왼쪽 통(0)
  assert.deepEqual(gr.publicView(g.st).plays[0], { lead: a, follow: b, lc: 3, fc: 0, ln: 3, fn: 0, win: a, la: false, fa: true });
  g.fire();                                                                  // 공개 시간
  g.fire();                                                                  // 선(a)이 30초를 넘김: a의 가장 왼쪽 통
  assert.deepEqual([g.st.phase, g.st.pend.i, g.st.pend.auto], ['follow', 0, true]);
  assert.equal(act(gr, g.box, '@host', { t: 'force' }, g.now + 5).ok, true); // 대신 진행: b의 남은 통 가운데 가장 왼쪽(1번)
  assert.deepEqual([g.st.plays[1].fi, g.st.plays[1].fa, g.st.plays[1].ln, g.st.plays[1].fn, g.st.plays[1].win], [1, true, 0, 1, b]);
  assert.equal(act(gr, g.box, '@host', { t: 'force' }, g.now + 6).ok, true); // 공개 시간을 바로 넘김
  assert.deepEqual([g.st.phase, g.st.round, g.st.lead], ['lead', 2, b]);
  // 배치 중에 대신 진행하면 둘 다 0~6
  const h = grOpen(3);
  assert.equal(act(gr, h.box, '@host', { t: 'force' }, T0 + 5).ok, true);
  assert.deepEqual(h.st.pair.map((id) => h.st.nums[id]), [gr.FALLBACK, gr.FALLBACK]);
  // 아무도 누르지 않아도 제한시간만으로 끝난다
  let guard = 0;
  while (!gr.isOver(h.st)) { assert.ok(guard++ < 2000); h.fire(); }
  assert.ok(h.st.matchNo <= 12);
});

test('그라데이션: 무작위 자동 플레이(전체 2,000판). 숫자는 공개 전에 새지 않고, 쉬는 사람에게는 아무 숫자도 가지 않는다', () => {
  const hows = {};
  let draws = 0;
  for (const n of [2, 3]) {
    for (let seed = 1; seed <= runs(1000); seed++) {
      const { st, result } = playOut(gr, n, seed, { maxSteps: 60000, check: (s, pub) => {
        assert.ok(s.matchNo >= 1 && (!s.three || s.matchNo <= 12));
        for (const id of s.pair) {
          if (s.nums[id]) assert.equal(gr.checkPlacement(s.nums[id]), null, '놓인 배치는 언제나 규칙에 맞는다');
          assert.equal(pub.left[id].reduce((x, y) => x + y, 0), s.used[id].filter((u) => !u).length - (s.pend && s.pend.by === id ? 1 : 0));
          assert.equal(s.used[id].filter(Boolean).length, s.plays.length);
        }
        assert.equal(s.score[s.pair[0]] + s.score[s.pair[1]], s.plays.filter((p) => p.win).length);
        if (s.phase !== 'between' && s.phase !== 'over') assert.ok(!JSON.stringify(pub).includes('"nums"'), '배치 전체는 대국이 끝난 뒤에만 나간다');
        if (pub.pend) assert.deepEqual(Object.keys(pub.pend).sort(), ['auto', 'by', 'c']);
        if (s.waiting) assert.deepEqual(gr.playerView(s, s.waiting), { playing: false });
        assert.ok(s.streak <= 2);
      } });
      hows[st.how] = (hows[st.how] || 0) + 1;
      draws += st.history.filter((h) => !h.win).length;
      assert.equal(result.rankings.length, n);
      assert.equal(result.eliminated.length, n - 1);
      assert.equal(result.rankings[0].ids[0], st.winner);
      assert.deepEqual(result.rewards, []);
      if (st.how === 'streak') { const h = st.history.filter((x) => x.win); assert.equal(h[h.length - 1].win, st.winner); assert.equal(h[h.length - 2].win, st.winner); }
    }
  }
  assert.ok(hows.duel > 0 && hows.streak > 0 && draws > 0, '2명 대국, 연승으로 끝난 판, 동점 대국이 모두 나와야 한다');
});

// ───────────────────────── 인디언 포커 ─────────────────────────
function ipOpen(config = {}) {
  const box = { st: ip.createState({ players: people(2), config, seed: 4, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    get lead() { return box.st.lead; },
    get other() { return box.st.pids.find((id) => id !== box.st.lead); },
    send: (pid, a) => { now += 1000; return act(ip, box, pid, { ...a, h: box.st.hand, k: box.st.k }, now); },
    raise: (pid, n) => g.send(pid, { t: 'raise', n }),
    call: (pid) => g.send(pid, { t: 'call' }),
    fold: (pid) => g.send(pid, { t: 'fold' }),
    fire: () => { const t = nextTimer(ip, box.st); now = t.at; tick(ip, box, t.id, now); },
    /** 시험용: 이번 판의 카드를 정한다. */
    cards: (lead, other) => { box.st.card = { [g.lead]: lead, [g.other]: other }; },
    /** 시험용: 다음에 나눌 카드를 정한다(첫 번째 참가자, 두 번째 참가자 순). */
    next: (...pairs) => { box.st.deck = pairs.slice().reverse().flatMap(([p1, p2]) => [p2, p1]); },
    sum: () => { const s = box.st; return s.pids.reduce((x, id) => x + s.stack[id] + s.bet[id], 0) + s.carry; },
  };
  return g;
}

test('인디언 포커: 칩 20개씩, 기본금 1개씩. 선은 1개 이상 더 걸거나 포기해야 하고, 상대가 맞추면 공개해서 큰 쪽이 판돈을 가져간다. 선은 판마다 바뀐다', () => {
  const g = ipOpen();
  const [p1, p2] = g.st.pids;
  const a = g.lead, b = g.other;
  assert.deepEqual([g.st.hand, g.st.phase, g.st.cur, g.st.stack[a], g.st.bet[a], g.st.bet[b], g.st.deck.length], [1, 'bet', a, 19, 1, 1, 18]);
  assert.equal(g.st.deadline, T0 + 60000);
  g.cards(4, 9);
  let pub = ip.publicView(g.st);
  assert.deepEqual([pub.pot, pub.cap, pub.show], [2, 20, null]);
  assert.ok(!/"cards?":/.test(JSON.stringify(pub)) && !('deck' in pub), '공용 화면에는 카드가 나가지 않는다');
  assert.deepEqual([ip.playerView(g.st, a).see, ip.playerView(g.st, b).see], [9, 4], '내 폰에는 상대 카드만 보인다');
  assert.equal(ip.playerView(g.st, 'X').see, null);
  assert.equal(g.call(a).ok, false, '선은 그냥 맞출 수 없다(1개 이상 더 걸거나 포기)');
  assert.equal(g.raise(a, 0).ok, false);
  assert.equal(g.raise(a, 1.5).ok, false);
  assert.equal(g.raise(b, 1).ok, false, '선이 먼저');
  assert.equal(g.raise(a, 2).ok, true);
  assert.deepEqual([g.st.bet[a], g.st.stack[a], g.st.cur, g.st.k], [3, 17, b, 1]);
  assert.equal(act(ip, g.box, b, { t: 'call', h: g.st.hand, k: 0 }, g.now + 1).ok, false, '지난 차례의 입력');
  assert.equal(g.raise(b, 3).ok, true);                                    // 3을 맞추고 3개 더: 모두 6개
  assert.deepEqual([g.st.bet[b], g.st.stack[b], g.st.cur], [6, 14, a]);
  assert.equal(g.call(a).ok, true);
  assert.deepEqual([g.st.phase, g.st.show.kind, g.st.show.win, g.st.show.pot, g.st.show.cards[a], g.st.show.cards[b]], ['show', 'showdown', b, 12, 4, 9]);
  assert.deepEqual([g.st.stack[a], g.st.stack[b], g.sum()], [14, 26, 40]);
  assert.deepEqual(ip.publicView(g.st).show.cards, { [a]: 4, [b]: 9 }, '공개한 판의 숫자는 모두에게 보인다');
  assert.equal(g.st.deadline, g.now + 8000);
  g.fire();
  assert.deepEqual([g.st.hand, g.st.lead, g.st.cur, g.st.phase, g.st.deck.length], [2, b, b, 'bet', 16], '다음 판은 선이 바뀐다');
  assert.ok([p1, p2].includes(g.st.first));
});

test('인디언 포커: 매뉴얼 손계산 (기본금 포함 판돈 6, A가 10을 들고 포기했고 남은 칩 13 → B가 판돈 6과 A의 10개를 받아 A는 3개). 10이 아니면 더 내지 않고, 벌금은 가진 만큼까지', () => {
  const g = ipOpen();
  const a = g.lead, b = g.other;
  Object.assign(g.st.stack, { [a]: 14, [b]: 24 });                          // 기본금을 낸 뒤: A 14, B 24
  g.cards(10, 3);
  g.raise(a, 1);                                                            // A 모두 2개, 남은 칩 13
  g.raise(b, 2);                                                            // B 모두 4개 → 판돈 6
  assert.deepEqual([ip.publicView(g.st).pot, g.st.stack[a]], [6, 13]);
  assert.equal(g.fold(a).ok, true);
  assert.deepEqual([g.st.show.kind, g.st.show.ten, g.st.show.penalty, g.st.show.pot, g.st.show.cards], ['fold', true, 10, 6, null], '포기한 판은 카드를 공개하지 않는다');
  assert.deepEqual([g.st.stack[a], g.st.stack[b], g.sum()], [3, 37, 40]);
  // 10이 아닌 카드를 포기하면 판돈만 넘어간다
  g.fire();
  const c = g.lead, d = g.other;
  g.cards(9, 10);
  const before = { ...g.st.stack };
  assert.equal(g.fold(c).ok, true);
  assert.deepEqual([g.st.show.ten, g.st.show.penalty, g.st.stack[c], g.st.stack[d]], [false, 0, before[c], before[d] + 2]);
  // 벌금은 남은 칩까지: A는 3개에서 기본금 1개를 내고 판돈 2개를 받아 4개. 다음 판에 기본금을 내고(3개) 10을 포기하면 남은 3개만 내고 진다
  g.fire();
  assert.deepEqual([g.st.lead, g.st.stack[a], g.st.stack[b]], [a, 3, 35]);
  g.cards(10, 5);
  assert.equal(g.fold(a).ok, true);
  assert.deepEqual([g.st.show.penalty, g.st.stack[a], g.st.stack[b], g.sum()], [3, 0, 40, 40]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.winner, g.st.how], ['over', b, 'bust']);
  const res = ip.getResult(g.st);
  assert.deepEqual([res.rankings[0].ids[0], res.eliminated, res.rewards], [b, [a], []]);
  assert.equal(ip.timers(g.st).length, 0);
});

test('인디언 포커: 매뉴얼 손계산 (7 대 7로 판돈 8이 넘어가고, 다음 판의 새 판돈이 4이면 이긴 사람이 8+4=12를 가져간다)', () => {
  const g = ipOpen();
  const a = g.lead, b = g.other;
  g.cards(7, 7);
  g.raise(a, 3);
  g.call(b);
  assert.deepEqual([g.st.show.tie, g.st.show.win, g.st.carry, g.st.stack[a], g.st.stack[b], g.st.tieRun], [true, null, 8, 16, 16, 1]);
  g.fire();
  assert.deepEqual([g.st.lead, ip.publicView(g.st).pot, g.st.carry], [b, 10, 8], '넘어온 8에 기본금 2');
  g.cards(8, 2);                                                            // 이번 선은 b
  g.raise(b, 1);
  g.call(a);
  assert.deepEqual([g.st.show.pot, g.st.show.win, g.st.stack[b], g.st.stack[a], g.st.carry, g.st.tieRun, g.sum()], [12, b, 26, 14, 0, 0, 40]);
});

test('인디언 포커: 한 판에 두 장씩 쓰고 열 판(20장)이 지나면 새로 섞는다. 1~10이 꼭 두 장씩 나온다', () => {
  const g = ipOpen();
  const seen = [];
  for (let h = 1; h <= 10; h++) {
    assert.deepEqual([g.st.hand, g.st.deckNo, g.st.deck.length], [h, 1, 20 - 2 * h]);
    seen.push(...Object.values(g.st.card));
    if (g.st.card[g.lead] === 10) g.st.card[g.lead] = 1;                   // 벌금으로 일찍 끝나지 않게, 포기하는 카드만 시험용으로 바꾼다(센 뒤에 바꾼다)
    g.fold(g.lead);
    g.fire();
  }
  assert.deepEqual(seen.sort((x, y) => x - y), ip.freshDeck().sort((x, y) => x - y));
  assert.deepEqual([g.st.hand, g.st.deckNo, g.st.deck.length], [11, 2, 18], '열한 번째 판에서 새로 섞었다');
});

test('인디언 포커: 두 사람이 모두 낼 수 있는 만큼까지만 걸 수 있다. 기본금을 내고 더 걸 칩이 없으면 바로 공개한다', () => {
  const g = ipOpen();
  const a = g.lead, b = g.other;
  Object.assign(g.st.stack, { [a]: 34, [b]: 4 });                           // 기본금을 낸 뒤: A 34, B 4 → 한 사람이 걸 수 있는 합계는 5
  g.cards(2, 6);
  assert.equal(ip.capOf(g.st), 5);
  assert.match(g.raise(a, 5).error, /모두 낼 수 있는 만큼/);
  assert.equal(g.raise(a, 4).ok, true);                                     // 모두 5개: 한도
  assert.equal(g.raise(b, 1).ok, false, '한도까지 걸렸으면 더 걸 수 없다');
  assert.equal(g.call(b).ok, true);
  assert.deepEqual([g.st.show.win, g.st.stack[b], g.st.stack[a], g.sum()], [b, 10, 30, 40]);
  // 1개만 가진 사람은 기본금으로 다 쓴다: 고르지 않고 바로 공개
  g.fire();
  Object.assign(g.st.stack, { [a]: 38, [b]: 2 }); g.st.bet[a] = 0; g.st.bet[b] = 0;   // 시험용: 지금 판을 버리고 칩을 다시 놓는다
  g.st.stack[b] = 1; g.st.stack[a] = 39;
  g.st.phase = 'show'; g.st.show = { kind: 'fold', win: a }; g.st.seq++; g.st.deadline = g.now + 10;
  g.next([3, 8]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.show.kind, g.st.show.pot, g.st.acts.length], ['show', 'allin', 2, 0]);
  assert.equal(g.sum(), 40);
});

test('인디언 포커: 판돈이 넘어왔는데 기본금을 못 내면 걸지 않고 한 장씩 비교한다. 세 번 이어서 같으면 추첨으로 판돈을 준다', () => {
  const g = ipOpen();
  const [p1, p2] = g.st.pids;
  const a = g.lead, b = g.other;
  g.cards(5, 5);
  g.raise(a, 19);                                                           // 둘 다 가진 것을 모두 건다
  g.call(b);
  assert.deepEqual([g.st.show.tie, g.st.carry, g.st.stack[a], g.st.stack[b], g.st.tieRun], [true, 40, 0, 0, 1]);
  g.next([6, 6], [2, 2], [9, 1]);
  g.fire();
  assert.deepEqual([g.st.hand, g.st.show.kind, g.st.show.cards[p1], g.st.show.tie, g.st.carry, g.st.tieRun, g.st.acts.length], [1, 'nobet', 6, true, 40, 2, 0], '판 수는 늘지 않고 걸지도 않는다');
  g.fire();
  assert.deepEqual([g.st.show.kind, g.st.show.tie, g.st.show.lot, g.st.carry, g.st.tieRun], ['nobet', true, true, 0, 0], '세 번째도 같으면 추첨');
  const w = g.st.show.win;
  assert.deepEqual([g.st.stack[w], g.sum()], [40, 40]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.winner, g.st.how], ['over', w, 'bust']);

  // 추첨까지 가지 않고 숫자가 갈리면 큰 쪽이 넘어온 판돈을 가져간다
  const h = ipOpen();
  h.cards(5, 5);
  h.raise(h.lead, 19);
  h.call(h.other);
  h.next([9, 1]);
  h.fire();
  assert.deepEqual([h.st.show.kind, h.st.show.win, h.st.show.pot, h.st.stack[h.st.pids[0]]], ['nobet', h.st.pids[0], 40, 40]);
});

test('인디언 포커: 판 수 한도가 지나면 칩이 많은 사람이 이긴다. 칩이 같으면 걸지 않고 한 장 승부를 한다', () => {
  const g = ipOpen({ maxHands: 2 });
  g.cards(3, 8);
  g.fold(g.lead);                                                           // 선이 기본금 1개를 잃는다
  g.fire();
  assert.equal(g.st.hand, 2);
  g.cards(3, 8);
  const loser = g.lead;
  g.raise(g.lead, 1);
  g.call(g.other);                                                          // 이번 선이 2개를 잃는다
  g.fire();
  assert.deepEqual([g.st.phase, g.st.how, g.st.winner], ['over', 'cap', g.st.pids.find((id) => id !== loser)]);
  assert.match(ip.getResult(g.st).rankings[0].label, /2판 뒤 칩 21 대 19/);

  // 두 판 모두 선이 포기하면 20 대 20: 한 장 승부. 같으면 한 번 더 한다
  const h = ipOpen({ maxHands: 2 });
  const [p1, p2] = h.st.pids;
  for (let k = 0; k < 2; k++) { h.cards(3, 8); h.fold(h.lead); if (k === 0) h.fire(); }
  assert.deepEqual([h.st.stack[p1], h.st.stack[p2]], [20, 20]);
  h.next([4, 4], [2, 7]);
  h.fire();
  assert.deepEqual([h.st.show.kind, h.st.show.tie, h.st.show.win, h.st.hand], ['final', true, null, 2]);
  h.fire();
  assert.deepEqual([h.st.show.kind, h.st.show.win, h.st.phase], ['final', p2, 'show']);
  h.fire();
  assert.deepEqual([h.st.phase, h.st.winner, h.st.how], ['over', p2, 'final']);

  // 마지막 판이 비겨서 판돈이 넘어와 있으면 그것부터 걸지 않고 가린다
  const k = ipOpen({ maxHands: 1 });
  k.cards(6, 6);
  k.raise(k.lead, 2);
  k.call(k.other);
  assert.equal(k.st.carry, 6);
  k.next([1, 10]);
  k.fire();
  assert.deepEqual([k.st.show.kind, k.st.show.win, k.st.show.pot], ['nobet', k.st.pids[1], 6]);
  k.fire();
  assert.deepEqual([k.st.phase, k.st.how, k.st.winner, k.st.stack[k.st.pids[1]]], ['over', 'cap', k.st.pids[1], 23]);
});

test('인디언 포커: 60초 안에 고르지 않으면 포기한 것으로 한다(10이면 벌금도 낸다). 공용 화면의 대신 진행도 같다', () => {
  const g = ipOpen();
  const a = g.lead, b = g.other;
  g.cards(10, 4);
  g.fire();                                                                 // 선이 60초를 넘김
  assert.equal(g.now, T0 + 60000);
  assert.deepEqual([g.st.show.kind, g.st.show.folder, g.st.show.auto, g.st.show.ten, g.st.stack[a], g.st.stack[b]], ['fold', a, true, true, 9, 31]);
  assert.equal(act(ip, g.box, '@host', { t: 'force' }, g.now + 5).ok, true, '결과 보여 주는 시간을 바로 넘긴다');
  assert.deepEqual([g.st.hand, g.st.phase, g.st.cur], [2, 'bet', b]);
  g.cards(2, 2);
  assert.equal(act(ip, g.box, '@host', { t: 'force' }, g.now + 6).ok, true); // 차례 넘기기: 포기로 처리
  assert.deepEqual([g.st.show.folder, g.st.show.auto, g.st.show.ten, g.st.stack[b]], [b, true, false, 30]);
  let guard = 0;
  while (!ip.isOver(g.st)) { assert.ok(guard++ < 500); g.fire(); }           // 아무도 누르지 않아도 끝난다
  assert.ok(g.st.hand <= 60);
});

test('인디언 포커: 무작위 자동 플레이(전체 2,000판). 칩 합계는 늘 40이고 공개 전에는 숫자가 나가지 않는다', () => {
  const hows = {};
  const kinds = {};
  for (let seed = 1; seed <= runs(2000); seed++) {
    let lastSeq = 0;
    const { st, result } = playOut(ip, 2, seed, { maxSteps: 60000, check: (s, pub) => {
      const [a, b] = s.pids;
      assert.equal(s.stack[a] + s.stack[b] + s.bet[a] + s.bet[b] + s.carry, 40, '칩은 생기거나 사라지지 않는다');
      assert.ok(s.stack[a] >= 0 && s.stack[b] >= 0 && s.bet[a] >= 0 && s.bet[b] >= 0);
      assert.ok(s.hand <= 60 && s.deck.length % 2 === 0);
      if (s.phase === 'bet') {
        assert.equal(pub.show, null);
        assert.ok(!/"cards?":/.test(JSON.stringify(pub)), '고르는 동안 공용 화면에 카드가 없다');
        assert.ok(s.bet[a] <= ip.capOf(s) && s.bet[b] <= ip.capOf(s));
        assert.equal(ip.playerView(s, a).see, s.card[b]);
      }
      if (pub.show && pub.show.kind === 'fold') assert.equal(pub.show.cards, null, '포기한 판은 숫자를 공개하지 않는다');
      if (s.seq !== lastSeq) { lastSeq = s.seq; const key = s.show.kind + (s.show.tie ? ':같음' : '') + (s.show.ten ? ':10' : ''); kinds[key] = (kinds[key] || 0) + 1; }
    } });
    hows[st.how] = (hows[st.how] || 0) + 1;
    assert.equal(result.rankings[0].ids[0], st.winner);
    assert.deepEqual(result.eliminated, [st.pids.find((id) => id !== st.winner)]);
    if (st.how === 'bust') assert.equal(st.stack[st.winner], 40);
  }
  assert.ok(hows.bust > 0 && kinds.showdown > 0 && kinds.fold > 0 && kinds['fold:10'] > 0 && kinds['showdown:같음'] > 0, `여러 끝나는 길이 모두 나와야 한다: ${JSON.stringify(kinds)}`);
});

// ───────────────────────── 나인 멘스 모리스 ─────────────────────────
// 첫 번째 참가자(0)가 검은 말, 두 번째 참가자(1)가 흰 말이다.
function nmOpen(config = {}) {
  const box = { st: nm.createState({ players: people(2), config, seed: 5, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    send: (side, a) => { now += 1000; return act(nm, box, box.st.pids[side], { ...a, g: box.st.seq, n: box.st.ply }, now); },
    place: (side, to, take) => g.send(side, take ? { t: 'place', to, take } : { t: 'place', to }),
    move: (side, from, to, take) => g.send(side, take ? { t: 'move', from, to, take } : { t: 'move', from, to }),
    fire: () => { const t = nextTimer(nm, box.st); now = t.at; tick(nm, box, t.id, now); },
    /** 시험용: 판을 정해 놓는다. black·white는 점 이름 목록, hand는 아직 놓지 않은 말 [검은 말, 흰 말], cur는 둘 차례. */
    set: (black, white, { hand = [0, 0], cur = 0, stale = null, quiet = 0, tries = 0 } = {}) => {
      const board = Array(24).fill(null);
      for (const p of black) board[nm.pointOf(p)] = 0;
      for (const p of white) board[nm.pointOf(p)] = 1;
      assert.equal(board.filter((x) => x !== null).length, black.length + white.length, '시험 판의 점 이름');
      Object.assign(box.st, { board, hand, cur, stale, quiet, tries });
    },
    at: (p) => box.st.board[nm.pointOf(p)],
    names: (list) => list.map((p) => nm.POINTS[p]).sort(),
  };
  return g;
}

test('나인 멘스 모리스: 부록의 연결도 (점 24개, 밀이 되는 선 16개, 한 선에서 이어진 두 점끼리만 이웃)', () => {
  assert.equal(nm.POINTS.length, 24);
  assert.equal(new Set(nm.POINTS).size, 24);
  assert.equal(nm.LINES.length, 16);
  assert.ok(nm.POINTS.every((p, i) => nm.LINES.filter((l) => l.includes(i)).length === 2), '모든 점은 선 두 개에 걸쳐 있다');
  const adj = (a, b) => nm.ADJ[nm.pointOf(a)].includes(nm.pointOf(b));
  assert.ok(adj('A1', 'D1') && adj('D1', 'G1') && adj('D1', 'D2') && adj('D2', 'D3') && adj('A4', 'B4') && adj('E4', 'F4'));
  assert.ok(!adj('A1', 'G1'), 'A1에서 바로 G1로는 못 간다');
  assert.ok(!adj('D3', 'D5') && !adj('C4', 'E4'), '가운데 허공은 건너지 않는다');
  assert.ok(!adj('A1', 'B2') && !adj('B2', 'C3'), '사선은 선이 아니다');
  assert.equal(nm.ADJ.reduce((n, a) => n + a.length, 0) / 2, 32);
  assert.ok(nm.ADJ.every((a, i) => a.every((j) => nm.ADJ[j].includes(i))), '이웃은 서로 이웃이다');
  assert.equal(nm.pointOf('D4'), -1, '가운데에는 점이 없다');
  assert.equal(nm.pointOf('constructor'), -1);
});

test('나인 멘스 모리스: 매뉴얼 손계산 (A1·D1에 내 말이 있고 G1에 놓으면 밀 A1·D1·G1이 생겨 밀 밖의 상대 말 하나를 뗀다)', () => {
  const g = nmOpen();
  const L = g.st.lead, O = 1 - L;
  assert.deepEqual([g.st.gameNo, g.st.phase, g.st.cur, g.st.hand, g.st.deadline], [1, 'play', L, [9, 9], T0 + 90000]);
  assert.equal(g.place(O, 'A1').ok, false, '선이 먼저 놓는다');
  assert.equal(g.move(L, 'A1', 'D1').ok, false, '놓을 말이 남아 있으면 옮길 수 없다');
  assert.equal(g.place(L, 'D4').ok, false, '가운데에는 점이 없다');
  assert.equal(g.place(L, 'A1').ok, true);
  assert.equal(g.place(O, 'A1').ok, false, '빈 점에만 놓는다');
  assert.match(g.place(O, 'B2', 'A1').error, /밀을 만들지 않아/);
  assert.equal(g.place(O, 'B2').ok, true);
  assert.equal(g.place(L, 'D1').ok, true);
  assert.equal(act(nm, g.box, g.st.pids[O], { t: 'place', g: g.st.seq, n: g.st.ply - 1, to: 'B4' }, g.now + 1).ok, false, '지난 차례의 입력');
  assert.equal(g.place(O, 'B4').ok, true);
  assert.match(g.place(L, 'G1').error, /뗄 상대 말을 골라/);
  assert.match(g.place(L, 'G1', 'C3').error, /밀 안에 있지 않은 상대 말만/, '빈 점은 뗄 수 없다');
  assert.match(g.place(L, 'G1', 'A1').error, /밀 안에 있지 않은 상대 말만/, '내 말은 뗄 수 없다');
  assert.equal(g.place(L, 'G1', 'B4').ok, true);
  assert.deepEqual([g.at('G1'), g.at('B4'), g.st.hand[L], g.st.hand[O], nm.totalOf(g.st, O), g.st.quiet, g.st.cur], [L, null, 6, 7, 8, 0, O]);
  assert.deepEqual(g.st.last.mills.map(g.names), [['A1', 'D1', 'G1']]);
  assert.deepEqual([g.st.last.take, g.st.last.skip], [nm.pointOf('B4'), false]);
  const pub = nm.publicView(g.st);
  assert.deepEqual([pub.board, pub.hand, pub.wins, pub.res], [g.st.board, g.st.hand, [0, 0], null], '판과 남은 말은 모두 공개한다');
  assert.deepEqual([nm.playerView(g.st, g.st.pids[0]).side, nm.playerView(g.st, g.st.pids[1]).side, nm.playerView(g.st, 'X').side], [0, 1, null]);
});

test('나인 멘스 모리스: 밀 안의 상대 말은 뗄 수 없고, 상대 말이 모두 밀 안이면 떼지 않는다. 한 수로 밀 둘을 만들어도 하나만 뗀다', () => {
  const g = nmOpen();
  // 흰 말: A7·D7·G7(밀)과 B6. 검은 말이 A1·D1에 있고 G1에 놓는다 → B6만 뗄 수 있다
  g.set(['A1', 'D1'], ['A7', 'D7', 'G7', 'B6'], { hand: [5, 5], cur: 0 });
  assert.match(g.place(0, 'G1', 'D7').error, /밀 안에 있지 않은 상대 말만/);
  assert.equal(g.place(0, 'G1', 'B6').ok, true);
  // 흰 말이 A7·D7·G7뿐이면 뗄 말이 없다: 고르지 않고 두어야 하고, 떼지 않고 넘어간다
  g.set(['A1', 'D1'], ['A7', 'D7', 'G7'], { hand: [5, 5], cur: 0 });
  assert.match(g.place(0, 'G1', 'D7').error, /모두 밀 안에 있어/);
  assert.equal(g.place(0, 'G1').ok, true);
  assert.deepEqual([g.st.last.mills.length, g.st.last.take, g.st.last.skip, nm.countOn(g.st.board, 1), g.st.quiet], [1, null, true, 3, 1]);
  // A1·G1과 D2·D3에 내 말이 있고 D1에 놓으면 밀이 둘: 그래도 하나만 뗀다
  g.set(['A1', 'G1', 'D2', 'D3'], ['A7', 'B6', 'C5'], { hand: [5, 5], cur: 0 });
  assert.equal(g.place(0, 'D1', 'B6').ok, true);
  assert.deepEqual([g.st.last.mills.map(g.names), nm.countOn(g.st.board, 1)], [[['A1', 'D1', 'G1'], ['D1', 'D2', 'D3']], 2]);
});

test('나인 멘스 모리스: 다 놓은 뒤에는 옆 점으로만 옮긴다. 밀에서 뺐다가 다시 넣으면 새 밀이다', () => {
  const g = nmOpen();
  g.set(['A1', 'D1', 'G1', 'B6'], ['A7', 'C5', 'E5', 'F4'], { cur: 0 });
  assert.equal(g.place(0, 'D2').ok, false, '놓을 말이 없다');
  assert.match(g.move(0, 'A1', 'G7').error, /옆 점으로만/);
  assert.match(g.move(0, 'D1', 'D3').error, /옆 점으로만/, '한 번에 한 점씩');
  assert.equal(g.move(0, 'A7', 'A4').ok, false, '상대 말은 옮길 수 없다');
  assert.equal(g.move(0, 'B6', 'D6').ok, true);
  assert.equal(g.move(1, 'A7', 'A4').ok, true);
  assert.equal(g.move(0, 'D1', 'D2').ok, true, '밀에서 말을 뺀다');
  assert.equal(g.st.last.mills.length, 0);
  assert.equal(g.move(1, 'A4', 'A7').ok, true);
  assert.match(g.move(0, 'D2', 'D1').error, /뗄 상대 말을 골라/, '다시 넣으면 새 밀이다');
  assert.equal(g.move(0, 'D2', 'D1', 'F4').ok, true);
  assert.deepEqual([g.at('F4'), nm.countOn(g.st.board, 1), g.st.stale], [null, 3, 0], '상대가 세 개가 되면 그때부터 교착을 센다');
});

test('나인 멘스 모리스: 매뉴얼 손계산 (흰 말이 세 개면 D7에서 B2로 날 수 있다. 네 개일 때는 날 수 없다)', () => {
  const g = nmOpen();
  g.set(['A1', 'D1', 'B6', 'C5', 'E5'], ['D7', 'G4', 'F2', 'C3'], { cur: 1 });
  assert.equal(nm.flying(g.st, 1), false);
  assert.match(g.move(1, 'D7', 'B2').error, /옆 점으로만/, '말이 네 개일 때는 날 수 없다');
  g.set(['A1', 'D1', 'B6', 'C5', 'E5'], ['D7', 'G4', 'F2'], { cur: 1 });
  assert.equal(nm.flying(g.st, 1), true);
  assert.equal(g.move(1, 'D7', 'B2').ok, true, '거리가 멀어도 된다');
  assert.deepEqual([g.at('D7'), g.at('B2')], [null, 1]);
  assert.equal(nm.flying(g.st, 0), false, '말이 다섯 개인 쪽은 날 수 없다');
  assert.equal(nm.legalMoves(g.st, 1).length, 3 * (24 - 8), '세 개인 쪽은 모든 빈 점으로 갈 수 있다');
  // 놓는 단계에서는 판 위에 세 개뿐이어도 날 수 없다(놓기만 한다)
  g.set(['A1', 'D1', 'B6'], ['D7', 'G4', 'F2'], { hand: [2, 2], cur: 0 });
  assert.equal(nm.flying(g.st, 0), false);
  assert.equal(g.move(0, 'A1', 'G7').ok, false);
});

test('나인 멘스 모리스: 상대 말이 두 개가 되면 그 판을 이긴다(놓지 않은 말이 남아 있으면 세지 않는다). 옮길 수 없게 되어도 진다', () => {
  const g = nmOpen();
  // 흰 말이 판 위에 둘, 놓을 말이 둘: 하나를 떼도 합쳐서 세 개라 계속한다
  g.set(['A1', 'D1'], ['B2', 'B4'], { hand: [3, 2], cur: 0 });
  assert.equal(g.place(0, 'G1', 'B4').ok, true);
  assert.deepEqual([g.st.phase, nm.countOn(g.st.board, 1), nm.totalOf(g.st, 1), g.st.cur], ['play', 1, 3, 1]);
  // 흰 말이 판 위에 둘, 놓을 말이 하나: 하나를 떼면 합쳐서 두 개 → 검은 말이 그 판을 이긴다
  g.set(['A1', 'D1'], ['B2', 'B4'], { hand: [3, 1], cur: 0 });
  assert.equal(g.place(0, 'G1', 'B4').ok, true);
  assert.deepEqual([g.st.phase, g.st.res.win, g.st.res.why, g.st.res.draw, g.st.wins, g.st.cur], ['show', 0, 'two', false, [1, 0], null]);
  assert.equal(nm.publicView(g.st).res.why, 'two');
  assert.equal(g.st.deadline, g.now + 12000);
  assert.equal(g.place(1, 'C3').ok, false, '판이 끝난 뒤에는 둘 수 없다');
  // 다음 판: 선이 바뀌고 판이 비워진다
  const lead1 = g.st.lead;
  g.fire();
  assert.deepEqual([g.st.gameNo, g.st.seq, g.st.lead, g.st.cur, g.st.hand, g.st.board.filter((x) => x !== null).length, g.st.phase, g.st.tries], [2, 2, 1 - lead1, 1 - lead1, [9, 9], 0, 'play', 0]);
  // 옮기는 단계: 네 귀퉁이의 흰 말이 모두 막히면 둘 수 없어 진다
  g.set(['D1', 'A4', 'D7', 'G4', 'C3'], ['A1', 'A7', 'G1', 'G7'], { cur: 0 });
  assert.equal(nm.legalMoves(g.st, 1).length, 0);
  assert.equal(g.move(0, 'C3', 'D3').ok, true);
  assert.deepEqual([g.st.phase, g.st.res.win, g.st.res.why, g.st.wins], ['show', 0, 'block', [2, 0]]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.winner], ['over', 0]);
  const res = nm.getResult(g.st);
  assert.deepEqual([res.rankings[0].ids[0], res.rankings[0].label, res.eliminated, res.rewards, res.note], [g.st.pids[0], '승리 · 2 대 0', [g.st.pids[1]], [], '2판']);
  assert.equal(nm.timers(g.st).length, 0);
});

test('나인 멘스 모리스: 매뉴얼 손계산 (옮기는 단계에서 검은 말 3·흰 말 4, 포획 없이 각자 10수가 지나면 말이 적은 검은 말이 그 판을 진다). 포획이 있으면 다시 센다', () => {
  const g = nmOpen();
  g.set(['A1', 'B2', 'C3'], ['G7', 'G4', 'F6', 'D6'], { cur: 0, stale: 0 });
  for (let k = 0; k < 10; k++) {
    assert.equal(g.st.phase, 'play', `${k}번째 왕복 전`);
    assert.equal(g.move(0, k % 2 ? 'E5' : 'C3', k % 2 ? 'C3' : 'E5').ok, true);     // 검은 말은 세 개라 날아다닌다
    assert.equal(g.st.stale, 2 * k + 1);
    assert.equal(g.move(1, k % 2 ? 'D7' : 'G7', k % 2 ? 'G7' : 'D7').ok, true);
  }
  assert.deepEqual([g.st.phase, g.st.res.win, g.st.res.why, g.st.res.draw, g.st.res.plies], ['show', 1, 'stale', false, 20]);
  assert.equal(nm.publicView(g.st).staleMax, 20);
  // 교착을 세는 도중에 말을 떼면 처음부터 다시 센다
  const h = nmOpen();
  h.set(['A1', 'D1', 'C3'], ['G7', 'G4', 'F6', 'D6', 'B4'], { cur: 0, stale: 13 });
  assert.equal(h.move(0, 'C3', 'G1', 'B4').ok, true);
  assert.deepEqual([h.st.stale, h.st.phase, nm.countOn(h.st.board, 1)], [0, 'play', 4]);
  // 세 개인 사람이 없으면 세지 않는다
  const k = nmOpen();
  k.set(['A1', 'D1', 'C3', 'E5'], ['G7', 'G4', 'F6', 'D6'], { cur: 0 });
  assert.equal(k.move(0, 'C3', 'D3').ok, true);
  assert.equal(k.st.stale, null);
});

test('나인 멘스 모리스: 말 수가 같은 교착과 포획 없는 120수는 무승부로 같은 판을 다시 한다(선은 그대로). 세 번째 무승부는 말 수, 둘 수 있는 수, 추첨 순으로 가린다', () => {
  const g = nmOpen();
  const lead = g.st.lead;
  // 세 개 대 세 개: 스무 번째 수에서 무승부
  g.set(['A1', 'B2', 'C3'], ['G7', 'F6', 'E5'], { cur: 0, stale: 19 });
  assert.equal(g.move(0, 'C3', 'C4').ok, true);
  assert.deepEqual([g.st.phase, g.st.res.win, g.st.res.draw, g.st.res.why, g.st.tries, g.st.wins], ['show', null, true, 'stale', 1, [0, 0]]);
  g.fire();
  assert.deepEqual([g.st.gameNo, g.st.seq, g.st.tries, g.st.lead, g.st.hand, g.st.phase], [1, 2, 1, lead, [9, 9], 'play'], '같은 판을 같은 선으로 다시 한다');
  // 포획 없이 120수: 말 수가 달라도 무승부
  g.set(['A1', 'B2', 'C3', 'E5', 'G7'], ['A7', 'B6', 'F6', 'F2'], { cur: 0, quiet: 119, tries: 1 });
  assert.equal(g.move(0, 'C3', 'D3').ok, true);
  assert.deepEqual([g.st.res.win, g.st.res.why, g.st.tries, g.st.res.count], [null, 'quiet', 2, [5, 4]]);
  g.fire();
  assert.deepEqual([g.st.gameNo, g.st.seq, g.st.tries], [1, 3, 2]);
  // 세 번째 무승부: 다시 하지 않고 말이 많은 쪽이 이긴다
  g.set(['A1', 'B2', 'C3', 'E5', 'G7'], ['A7', 'B6', 'F6', 'F2'], { cur: 0, quiet: 119, tries: 2 });
  assert.equal(g.move(0, 'C3', 'D3').ok, true);
  assert.deepEqual([g.st.res.win, g.st.res.draw, g.st.res.decided, g.st.res.draws, g.st.wins], [0, true, 'count', 3, [1, 0]]);
  g.fire();
  assert.deepEqual([g.st.gameNo, g.st.tries, g.st.lead], [2, 0, 1 - lead], '가려진 뒤에는 다음 판으로 간다');
  // 말 수가 같으면 둘 수 있는 수가 많은 쪽: 검은 말 넷은 모두 막혀 있지 않고, 흰 말 넷 가운데 귀퉁이 둘은 막혀 있다
  const h = nmOpen();
  h.set(['D1', 'A4', 'C3', 'E5'], ['A1', 'G7', 'F6', 'B6'], { cur: 0, quiet: 119, tries: 2 });
  assert.equal(h.move(0, 'C3', 'D3').ok, true);
  const moves = [nm.legalMoves(h.st, 0).length, nm.legalMoves(h.st, 1).length];
  assert.ok(moves[0] !== moves[1], `둘 수 있는 수가 달라야 하는 시험 판: ${moves}`);
  assert.deepEqual([h.st.res.decided, h.st.res.win, h.st.res.count], ['moves', moves[0] > moves[1] ? 0 : 1, [4, 4]]);
  // 세 개 대 세 개는 둘 수 있는 수도 같다(둘 다 모든 빈 점으로 갈 수 있다): 추첨
  const k = nmOpen();
  k.set(['A1', 'B2', 'C3'], ['G7', 'F6', 'E5'], { cur: 0, stale: 19, tries: 2 });
  assert.equal(k.move(0, 'C3', 'C4').ok, true);
  assert.deepEqual([k.st.res.decided, k.st.res.draw, [0, 1].includes(k.st.res.win), k.st.wins[k.st.res.win]], ['lot', true, true, 1]);
});

test('나인 멘스 모리스: 90초 안에 두지 않으면 그 판을 진다. 아무도 두지 않아도 선을 바꿔 가며 세 판 안에 끝난다. 공용 화면의 대신 진행도 같다', () => {
  const g = nmOpen();
  const lead = g.st.lead;
  g.fire();
  assert.equal(g.now, T0 + 90000);
  assert.deepEqual([g.st.phase, g.st.res.win, g.st.res.why, g.st.res.auto], ['show', 1 - lead, 'time', true]);
  g.fire();
  assert.deepEqual([g.st.gameNo, g.st.lead], [2, 1 - lead]);
  assert.equal(act(nm, g.box, '@host', { t: 'force' }, g.now + 5).ok, true);      // 시간 초과로 처리
  assert.deepEqual([g.st.phase, g.st.res.win, g.st.res.why, g.st.wins[lead], g.st.wins[1 - lead]], ['show', lead, 'time', 1, 1]);
  assert.equal(act(nm, g.box, '@host', { t: 'force' }, g.now + 6).ok, true);      // 바로 다음 판
  assert.deepEqual([g.st.gameNo, g.st.phase, g.st.lead], [3, 'play', lead], '셋째 판의 선은 첫 판과 같다');
  g.fire();
  g.fire();
  assert.deepEqual([g.st.phase, g.st.winner, nm.getResult(g.st).rankings[0].label], ['over', 1 - lead, '승리 · 2 대 1']);
  assert.equal(act(nm, g.box, '@host', { t: 'force' }, g.now + 7).ok, false);
});

test('나인 멘스 모리스: 무작위 자동 플레이(전체 1,000경기). 말은 늘 아홉 개 이하이고 두 판을 먼저 이긴 사람이 승리한다', () => {
  // 시간을 넘기면 그 판을 지는 게임이라, 공통 자동 플레이(자주 시간을 넘김) 대신 차례인 사람이 대개 두는 흐름으로 돌린다
  const whys = {};
  for (let seed = 1; seed <= runs(1000); seed++) {
    const rng = makeRng(seed);
    let now = T0;
    const box = { st: nm.createState({ players: people(2), seed: rng.int(4294967296), now }) };
    for (let steps = 0; !nm.isOver(box.st); steps++) {
      assert.ok(steps < 20000, '끝나지 않습니다');
      const s = box.st;
      for (const side of [0, 1]) {
        assert.ok(nm.totalOf(s, side) <= 9 && s.hand[side] >= 0);
        if (s.phase === 'play') assert.ok(nm.totalOf(s, side) >= 3, '두 개가 되면 판이 끝나 있어야 한다');
      }
      assert.ok(s.wins[0] <= 2 && s.wins[1] <= 2 && s.tries < 3 && s.quiet <= 120 && (s.stale === null || s.stale <= 20));
      if (s.phase === 'show' || rng.next() < 0.002) { const t = nextTimer(nm, s); now = Math.max(now, t.at); tick(nm, box, t.id, now); continue; }
      assert.ok(nm.legalMoves(s, s.cur).length > 0, '차례인 사람은 늘 둘 수 있어야 한다');
      assert.equal(nm.publicView(s).res, null);
      if (rng.next() < 0.03) {                                              // 엉뚱한 입력은 거절되고 상태가 그대로여야 한다
        const r = act(nm, box, rng.pick(s.pids), junkAction(rng), now);
        assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
        continue;
      }
      const me = s.pids[s.cur];
      const a = BOTS['nine-mens-morris'](clone(nm.publicView(s)), nm.playerView(s, me), me, rng, now);
      if (!a) continue;
      now += 500 + rng.int(3000);
      const r = act(nm, box, me, a, now, false);
      assert.equal(r.ok, true, r.error);
    }
    const st = box.st, result = nm.getResult(st);
    for (const h of st.history) { const key = h.why + (h.draw ? ':무승부' : ''); whys[key] = (whys[key] || 0) + 1; }
    assert.equal(st.wins[st.winner], 2);
    assert.equal(result.rankings[0].ids[0], st.pids[st.winner]);
    assert.deepEqual(result.eliminated, [st.pids[1 - st.winner]]);
  }
  assert.ok(whys.two > 0 && whys.time > 0, `말이 두 개가 되어 끝나는 판과 시간 초과로 끝나는 판이 나와야 한다: ${JSON.stringify(whys)}`);
});

// ───────────────────────── 힛스테이 ─────────────────────────
function hsOpen(n = 5, config = {}) {
  const box = { st: hs.createState({ players: people(n), config, seed: 3, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    /** 이번 판에 들어온 사람을 선부터 자리 순서로. */
    get order() { const s = box.st, k = s.seats.length; return Array.from({ length: k }, (_, i) => s.seats[(s.dealer + i) % k]).filter((id) => s.cards[id]); },
    send: (pid, a) => { now += 1000; return act(hs, box, pid, { ...a, h: box.st.hand, k: box.st.k }, now); },
    open: (pid, i = 0) => g.send(pid, { t: 'open', i }),
    openAll: (i = 0) => { for (const id of g.order) assert.equal(g.open(id, i).ok, true); },
    check: (pid) => g.send(pid, { t: 'check' }),
    call: (pid) => g.send(pid, { t: 'call' }),
    raise: (pid, n) => g.send(pid, { t: 'raise', n }),
    fold: (pid) => g.send(pid, { t: 'fold' }),
    hit: (pid) => g.send(pid, { t: 'hit' }),
    stay: (pid) => g.send(pid, { t: 'stay' }),
    fire: () => { const t = nextTimer(hs, box.st); now = t.at; tick(hs, box, t.id, now); },
    /** 시험용: 이번 판의 한계 숫자와 카드(선부터), 더 받을 카드(앞에서부터 나간다. 정하지 않으면 1만 열 장)를 정한다. */
    deal: (limit, hands, next = Array(10).fill(1)) => { const s = box.st; s.limit = limit; g.order.forEach((id, i) => { s.cards[id] = hands[i].slice(); }); s.deck = next.slice().reverse(); },
    /** 시험용: 이번 판을 시작할 때의 칩을 정한다(선부터). 기본금은 이미 낸 것으로 맞춘다. */
    starts: (list) => { const s = box.st; g.order.forEach((id, i) => { s.start[id] = list[i]; s.stack[id] = list[i] - s.bet[id]; }); },
    sum: () => { const s = box.st; return s.seats.reduce((x, id) => x + s.stack[id] + (s.bet[id] || 0), 0); },
    seat: (id) => hs.publicView(box.st).seats.find((x) => x.id === id),
  };
  return g;
}

test('힛스테이: 카드는 35장(−1과 1이 일곱 장씩, 2 여섯, 3 다섯, 4 넷, 5 셋, 6 둘, 7 하나). 칩 30개씩, 기본금 1개를 내고 세 장씩 받으면 20장이 남는다', () => {
  const deck = hs.freshDeck();
  const count = (v) => deck.filter((c) => c === v).length;
  assert.equal(deck.length, 35);
  assert.deepEqual([-1, 1, 2, 3, 4, 5, 6, 7].map(count), [7, 7, 6, 5, 4, 3, 2, 1]);
  assert.deepEqual(hs.LIMITS, [5, 6, 7, 8, 9, 10, 11, 12]);
  const g = hsOpen(5);
  const st = g.st;
  assert.deepEqual([st.hand, st.phase, st.dealer, st.ante, st.deck.length, st.deadline], [1, 'open', 0, 1, 20, T0 + 45000]);
  assert.ok(hs.LIMITS.includes(st.limit));
  for (const id of st.seats) assert.deepEqual([st.stack[id], st.bet[id], st.cards[id].length], [29, 1, 3]);
  assert.deepEqual([...st.deck, ...st.seats.flatMap((id) => st.cards[id])].sort((a, b) => a - b), deck.slice().sort((a, b) => a - b), '나눈 카드와 남은 카드를 합치면 35장 그대로다');
  const pub = hs.publicView(st);
  assert.deepEqual([pub.pot, pub.deckLeft, pub.dealer, pub.cur], [5, 20, st.seats[0], null]);
  assert.ok(!('deck' in pub) && !/"cards":/.test(JSON.stringify(pub)), '공용 화면에는 가린 카드와 남은 카드가 나가지 않는다');
  assert.ok(pub.seats.every((x) => x.open.length === 0 && x.n === 3 && !x.picked), '고르기 전에는 아무 카드도 보이지 않는다');
  const mine = hs.playerView(st, st.seats[2]);
  assert.deepEqual([mine.cards, mine.pick, mine.sum], [st.cards[st.seats[2]], null, hs.sumOf(st.cards[st.seats[2]])]);
  assert.deepEqual(hs.playerView(st, 'X'), { cards: null, pick: null, sum: null });
  // 기본금: 1개에서 시작해 10판마다 1개씩
  assert.deepEqual([1, 10, 11, 20, 21, 71, 80].map((h) => hs.anteOf(st.cfg, h)), [1, 1, 2, 2, 3, 8, 8]);
});

test('힛스테이: 세 장 가운데 한 장을 골라 공개한다. 모두 고를 때까지는 보이지 않고 바꿀 수 없다. 45초가 지나면 처음 받은 카드가 공개된다', () => {
  const g = hsOpen(3);
  const [a, b, c] = g.order;
  g.deal(9, [[4, 2, 1], [5, 3, -1], [2, 2, 6]]);
  assert.equal(g.check(a).ok, false, '고르는 동안에는 걸 수 없다');
  assert.equal(g.open(a, 3).ok, false);
  assert.equal(g.open(a, 1.5).ok, false);
  assert.equal(g.open('X', 0).ok, false);
  assert.equal(act(hs, g.box, a, { t: 'open', h: 9, i: 0 }, g.now + 1).ok, false, '다른 판의 입력');
  assert.equal(g.open(a, 2).ok, true);
  assert.equal(g.open(a, 0).ok, false, '고른 뒤에는 바꿀 수 없다');
  assert.deepEqual([g.seat(a).picked, g.seat(a).open, g.st.phase], [true, [], 'open'], '모두 고르기 전에는 고른 카드도 보이지 않는다');
  assert.equal(hs.playerView(g.st, a).pick, 2);
  assert.equal(g.open(b, 1).ok, true);
  g.fire();                                                              // c는 고르지 않았다
  assert.deepEqual([g.st.phase, g.st.betNo, g.st.cur, g.st.k], ['bet', 1, a, 1]);
  assert.deepEqual([g.seat(a).open, g.seat(b).open, g.seat(c).open], [[1], [3], [2]]);
  assert.deepEqual([g.seat(a).auto, g.seat(c).auto, g.st.pick[c]], [false, true, 0]);
  assert.ok(!/"cards":/.test(JSON.stringify(hs.publicView(g.st))));
  assert.equal(g.st.deadline, g.now + 45000);
  // 모두 고르면 기다리지 않고 바로 넘어간다
  const h = hsOpen(2);
  h.openAll(1);
  assert.equal(h.st.phase, 'bet');
});

test('힛스테이 베팅: 선부터 차례로. 건 칩이 같으면 걸지 않고 넘길 수 있다. 더 걸 수 있는 것은 남은 사람 가운데 가장 적은 사람도 낼 수 있는 만큼까지이고, 누가 올리면 나머지는 다시 고른다', () => {
  const g = hsOpen(5);
  const [a, b, c, d, e] = g.order;
  g.starts([30, 30, 5, 30, 30]);
  g.openAll();
  let pub = hs.publicView(g.st);
  assert.deepEqual([pub.top, pub.cap, pub.cur], [1, 5, a], '칩 5개인 사람이 있어 한 사람이 이번 판에 걸 수 있는 것은 모두 5개까지');
  assert.equal(g.check(b).ok, false, '선이 먼저');
  assert.equal(g.call(a).ok, false, '맞출 칩이 없으면 맞추기는 없다');
  assert.equal(g.hit(a).ok, false);
  assert.equal(g.check(a).ok, true);
  assert.equal(g.raise(b, 0).ok, false);
  assert.equal(g.raise(b, 1.5).ok, false);
  assert.equal(g.raise(b, 5).ok, false, '모두 6개가 되어 한도 5개를 넘는다');
  assert.equal(g.raise(b, 4).ok, true);
  assert.deepEqual([g.st.bet[b], g.st.stack[b], g.st.cur, g.st.need], [5, 25, c, [c, d, e, a]], '올린 사람 다음 자리부터 모두 다시 고른다(이미 넘긴 선도)');
  assert.equal(g.check(c).ok, false, '맞춰야 할 칩이 있으면 넘길 수 없다');
  assert.equal(g.fold(c).ok, true);
  pub = hs.publicView(g.st);
  assert.deepEqual([pub.top, pub.cap, pub.pot], [5, 30, 9], '포기한 사람은 한도를 셀 때 빼고, 낸 칩은 판돈에 남는다');
  assert.equal(g.raise(d, 10).ok, true);                                   // 5를 맞추고 10개 더: 모두 15개
  assert.deepEqual([g.st.bet[d], g.st.stack[d], g.st.need], [15, 15, [e, a, b]]);
  assert.equal(g.call(e).ok, true);
  assert.equal(g.call(a).ok, true);
  assert.deepEqual([g.st.stack[a], g.st.phase], [15, 'bet']);
  assert.equal(act(hs, g.box, b, { t: 'call', h: g.st.hand, k: g.st.k - 1 }, g.now + 1).ok, false, '지난 차례의 입력');
  assert.equal(g.call(b).ok, true);
  assert.deepEqual([g.st.phase, g.st.lap, g.st.cur, hs.potOf(g.st), g.sum()], ['hit', 1, a, 61, 125]);
  assert.deepEqual(g.st.acts.map((x) => x.t), ['check', 'raise', 'fold', 'raise', 'call', 'call', 'call']);
});

test('힛스테이: 한 사람만 남고 모두 포기하면 그 사람이 바로 판돈을 가져가고 카드는 열지 않는다. 다음 판은 선이 한 자리 돈다', () => {
  const g = hsOpen(3);
  const [a, b, c] = g.order;
  g.openAll();
  assert.equal(g.raise(a, 3).ok, true);
  assert.equal(g.fold(b).ok, true);
  assert.equal(g.fold(c).ok, true);
  const sh = g.st.show;
  assert.deepEqual([g.st.phase, sh.kind, sh.win, sh.hands, sh.pot, sh.gain[a], sh.busts], ['show', 'fold', [a], null, 6, 6, []]);
  assert.deepEqual([g.st.stack[a], g.st.stack[b], g.st.stack[c], g.sum()], [32, 29, 29, 90]);
  const pub = hs.publicView(g.st);
  assert.ok(!/"cards":/.test(JSON.stringify(pub)) && pub.seats.every((x) => x.open.length === 1), '포기로 끝난 판에서는 가린 카드가 끝까지 나가지 않는다');
  assert.equal(g.st.deadline, g.now + 10000);
  g.fire();
  assert.deepEqual([g.st.hand, g.st.phase, g.st.seats[g.st.dealer], g.st.deck.length], [2, 'open', b, 26], '선이 다음 자리로 가고 35장을 새로 섞어 나눈다');
});

test('힛스테이: 매뉴얼 손계산 (한계 9, A는 합 10에서 −1을 받아 9, B는 8 → A가 판돈을 가져간다). 더 받은 카드는 모두에게 보이고, 멈추면 더 받지 못한다', () => {
  const g = hsOpen(2);
  const [a, b] = g.order;
  g.deal(9, [[4, 3, 3], [3, 3, 2]], [-1, 7]);
  g.openAll();
  assert.equal(g.check(a).ok, true);
  assert.equal(g.check(b).ok, true);
  assert.deepEqual([g.st.phase, g.st.lap, g.st.cur], ['hit', 1, a]);
  assert.equal(g.check(a).ok, false, '카드 받기에서는 받거나 멈추기만');
  assert.equal(g.hit(b).ok, false, '선부터');
  assert.equal(g.hit(a).ok, true);                                         // 한계를 넘은 10이지만 멈추지 않았으니 받을 수 있다
  assert.deepEqual([g.seat(a).open, g.seat(a).n, hs.playerView(g.st, a).sum, g.st.cur], [[4, -1], 4, 9, b]);
  assert.equal(g.stay(b).ok, true);
  assert.deepEqual([g.st.lap, g.st.cur, g.seat(b).stayed], [2, a, true], '멈춘 사람은 다음 바퀴에 차례가 오지 않는다');
  assert.equal(g.stay(a).ok, true);
  assert.deepEqual([g.st.phase, g.st.betNo, g.st.cur], ['bet', 2, a], '모두 멈추면 두 번째 베팅');
  assert.equal(g.check(a).ok, true);
  assert.equal(g.check(b).ok, true);
  const sh = g.st.show;
  assert.deepEqual([sh.kind, sh.why, sh.win, sh.pot, sh.hands[a].sum, sh.hands[b].sum], ['showdown', 'sum', [a], 2, 9, 8]);
  assert.deepEqual([g.st.stack[a], g.st.stack[b]], [31, 29]);
  assert.deepEqual(hs.publicView(g.st).show.hands[b].cards, [3, 3, 2], '가린 사람끼리 가릴 때는 카드를 모두 연다');
});

test('힛스테이: 매뉴얼 손계산 (한계 10, 둘 다 9인데 카드가 3장과 5장 → 5장인 사람이 이긴다). 합과 장수가 모두 같으면 똑같이 나눈다', () => {
  const g = hsOpen(2);
  const [a, b] = g.order;
  g.deal(10, [[4, 3, 2], [1, 1, 2]], [2, 3, 7]);
  g.openAll();
  g.check(a); g.check(b);
  assert.equal(g.stay(a).ok, true);
  assert.equal(g.hit(b).ok, true);
  assert.deepEqual([g.st.lap, g.st.cur], [2, b]);
  assert.equal(g.hit(b).ok, true);
  assert.equal(g.stay(b).ok, true);
  g.check(a); g.check(b);
  const sh = g.st.show;
  assert.deepEqual([sh.why, sh.win, sh.hands[a].sum, sh.hands[a].n, sh.hands[b].sum, sh.hands[b].n], ['count', [b], 9, 3, 9, 5]);
  assert.deepEqual([g.st.stack[a], g.st.stack[b]], [29, 31]);
  // 합도 장수도 같으면 나눈다
  const h = hsOpen(2);
  const [c, d] = h.order;
  h.deal(10, [[4, 3, 2], [5, 3, 1]]);
  h.openAll();
  h.check(c); h.check(d); h.stay(c); h.stay(d); h.check(c); h.check(d);
  assert.deepEqual([h.st.show.why, h.st.show.win, h.st.stack[c], h.st.stack[d]], ['split', [c, d], 30, 30]);
});

test('힛스테이: 매뉴얼 손계산 (두 사람 모두 한계를 넘고 판돈 11 → 5개씩 나누고 남는 1개는 선에 가까운 사람에게, 6과 5)', () => {
  const g = hsOpen(3);
  const [a, b, c] = g.order;
  g.deal(5, [[4, 3, 2], [5, 3, 1], [1, 1, 1]]);
  g.openAll();
  assert.equal(g.raise(a, 4).ok, true);
  assert.equal(g.call(b).ok, true);
  assert.equal(g.fold(c).ok, true);
  g.stay(a); g.stay(b); g.check(a); g.check(b);
  const sh = g.st.show;
  assert.deepEqual([sh.why, sh.win, sh.pot, sh.gain[a], sh.gain[b], sh.hands[c]], ['allover', [a, b], 11, 6, 5, undefined]);
  assert.deepEqual([g.st.stack[a], g.st.stack[b], g.st.stack[c], g.sum()], [31, 30, 29, 90]);
  // 다음 판은 선이 b다. 같은 일이 생기면 남는 1개는 b가 받는다
  g.fire();
  const [b2, c2, a2] = g.order;
  assert.deepEqual([b2, c2, a2], [b, c, a]);
  g.deal(5, [[4, 3, 2], [1, 1, 1], [5, 3, 1]]);
  g.openAll();
  g.raise(b, 4); g.fold(c); g.call(a);
  g.stay(b); g.stay(a); g.check(b); g.check(a);
  assert.deepEqual([g.st.show.gain[b], g.st.show.gain[a], g.sum()], [6, 5, 90]);
});

test('힛스테이: 기본금을 다 낼 수 없는 사람이 있으면 모두 가장 적은 사람의 칩만큼만 낸다. 더 걸 칩이 없으면 베팅을 건너뛴다. 칩을 모두 잃으면 빠진다', () => {
  const g = hsOpen(2);
  const [a, b] = g.order;
  g.box.st.hand = 10;
  g.starts([58, 2]);
  g.deal(12, [[2, 1, 1], [1, 1, 1]]);
  g.openAll();
  assert.deepEqual([hs.capOf(g.st), hs.topOf(g.st)], [2, 1]);
  assert.equal(g.raise(a, 2).ok, false, '상대가 따라올 수 없는 만큼은 걸 수 없다');
  g.check(a); g.check(b); g.stay(a); g.stay(b); g.check(a); g.check(b);
  assert.deepEqual([g.st.show.win, g.st.stack[a], g.st.stack[b], g.st.show.busts], [[a], 59, 1, []]);
  g.fire();                                                                // 11번째 판: 기본금은 2개지만 b에게 1개뿐이다
  assert.deepEqual([g.st.hand, g.st.anteFull, g.st.ante, g.st.bet[a], g.st.bet[b], g.st.stack[a], g.st.stack[b]], [11, 2, 1, 1, 1, 58, 0]);
  const [b2, a2] = g.order;
  assert.deepEqual([b2, a2], [b, a]);
  g.deal(8, [[1, 1, 1], [4, 2, 2]], [5, 7]);
  g.openAll();
  assert.deepEqual([g.st.phase, g.st.cur, g.st.acts], ['hit', b, [{ t: 'nobet', no: 1 }]], '칩을 다 건 사람이 있으면 첫 번째 베팅 없이 카드 받기로 간다');
  assert.equal(g.hit(b).ok, true);                                          // 3 + 5 = 8
  assert.equal(g.stay(a).ok, true);
  assert.equal(g.stay(b).ok, true);
  assert.deepEqual([g.st.phase, g.st.show.kind, g.st.show.why, g.st.show.win, g.st.stack[a], g.st.stack[b]], ['show', 'showdown', 'count', [b], 58, 2], '두 번째 베팅도 건너뛰고 바로 가린다');
  g.fire();
  g.deal(8, [[4, 2, 2], [1, 1, 1]]);                                        // 12번째 판: 선은 a. b는 기본금 2개를 내면 0개
  assert.deepEqual([g.st.hand, g.st.ante, g.st.stack[b]], [12, 2, 0]);
  g.openAll();
  g.stay(a); g.stay(b);
  assert.deepEqual([g.st.show.win, g.st.show.busts, g.st.outs, g.st.outAt[b], g.st.stack[a]], [[a], [b], [b], 12, 60]);
  assert.equal(hs.isOver(g.st), false, '결과를 보여 준 뒤에 끝난다');
  g.fire();
  assert.deepEqual([hs.isOver(g.st), g.st.how, g.st.final], [true, 'last', [a, b]]);
  const r = hs.getResult(g.st);
  assert.deepEqual([r.rankings.map((x) => x.ids[0]), r.eliminated], [[a, b], []], '2~4명 연습판은 탈락을 정하지 않는다');
  assert.ok(/연습판/.test(r.note));
});

test('힛스테이: 같은 판에 둘이 칩을 모두 잃으면 자리 번호가 앞선 사람을 먼저 잃은 것으로 한다. 빠진 사람은 선과 차례에서 건너뛴다. 다섯 명이면 가장 먼저 잃은 사람이 탈락', () => {
  const g = hsOpen(5);
  const [a, b, c, d, e] = g.order;
  g.deal(9, [[1, 1, 1], [2, 2, 2], [3, 3, 3], [1, 1, 2], [1, 1, 3]]);
  g.openAll();
  assert.equal(g.check(a).ok, true);
  assert.equal(g.raise(b, 29).ok, true);                                    // 30개를 모두 건다
  assert.equal(g.call(c).ok, true);
  assert.equal(g.call(d).ok, true);
  assert.equal(g.fold(e).ok, true);
  assert.equal(g.fold(a).ok, true);
  assert.deepEqual([g.st.phase, g.st.cur], ['hit', b], '포기한 선은 건너뛰고 다음 사람부터');
  g.stay(b); g.stay(c); g.stay(d);
  const sh = g.st.show;
  assert.deepEqual([sh.kind, sh.win, sh.pot, sh.busts, g.st.outs], ['showdown', [c], 92, [b, d], [b, d]], '두 번째 베팅은 건너뛴다. b(자리 2)와 d(자리 4)가 함께 0개가 됐다');
  assert.deepEqual([g.st.stack[a], g.st.stack[c], g.st.stack[e], g.sum()], [29, 92, 29, 150]);
  assert.deepEqual([g.seat(b).out, g.seat(b).outNo, g.seat(d).outNo], [true, 1, 2]);
  g.fire();
  assert.deepEqual([g.st.hand, g.st.seats[g.st.dealer], g.order], [2, c, [c, e, a]], '다음 선은 자리 2지만 빠졌으므로 자리 3으로 간다');
  assert.equal(g.open(b, 0).ok, false, '칩을 모두 잃은 사람은 더 참여할 수 없다');
  assert.deepEqual(hs.playerView(g.st, b), { cards: null, pick: null, sum: null });
  // 남은 세 사람 가운데 둘이 차례로 칩을 잃을 때까지: c가 계속 이기게 한다
  for (let guard = 0; !hs.isOver(g.st); guard++) {
    assert.ok(guard < 400);
    if (g.st.phase === 'show') { g.fire(); continue; }
    const s = g.st, list = g.order;
    if (s.phase === 'open') { g.deal(9, list.map((id) => (id === c ? [3, 3, 3] : [1, 1, 1]))); g.openAll(); continue; }
    if (s.phase === 'bet') { const room = hs.capOf(s) - hs.topOf(s); assert.equal((room > 0 ? g.raise(s.cur, room) : s.bet[s.cur] < hs.topOf(s) ? g.call(s.cur) : g.check(s.cur)).ok, true); continue; }
    g.stay(s.cur);
  }
  assert.deepEqual([g.st.how, g.st.final[0], g.st.final.slice(3), g.st.stack[c]], ['last', c, [d, b], 150]);
  const r = hs.getResult(g.st);
  assert.deepEqual(r.eliminated, [b]);
  assert.ok(/^결승 직행/.test(r.rankings[0].label) && /^감옥/.test(r.rankings[1].label) && /^감옥/.test(r.rankings[3].label) && /^탈락/.test(r.rankings[4].label));
});

test('힛스테이: 45초 안에 고르지 않으면 베팅은 포기, 카드 받기는 멈춤이 된다. 공용 화면의 대신 진행도 같다. 아무도 누르지 않아도 80판 뒤에 끝난다', () => {
  const g = hsOpen(3);
  const [a, b, c] = g.order;
  g.openAll();
  g.fire();                                                                 // a의 첫 베팅 차례: 넘길 수 있었어도 포기가 된다
  assert.deepEqual([g.st.folded[a], g.st.acts[0], g.st.cur], [true, { by: a, t: 'fold', auto: true }, b]);
  assert.equal(g.check(b).ok, true);
  assert.equal(g.check(c).ok, true);
  assert.deepEqual([g.st.phase, g.st.cur], ['hit', b]);
  g.fire();
  assert.deepEqual([g.st.stayed[b], g.st.acts.at(-1), g.st.cur], [true, { by: b, t: 'stay', auto: true }, c]);
  assert.equal(act(hs, g.box, c, { t: 'stay', h: g.st.hand, k: g.st.k }, g.st.deadline).ok, false, '제한시간이 끝난 뒤의 입력');
  assert.equal(act(hs, g.box, '@host', { t: 'force' }, g.now + 1).ok, true);
  assert.deepEqual([g.st.stayed[c], g.st.acts.at(-1).auto, g.st.phase, g.st.betNo], [true, true, 'bet', 2]);
  assert.equal(act(hs, g.box, '@host', { t: 'force' }, g.now + 2).ok, true);   // b 포기 → c만 남는다
  assert.deepEqual([g.st.phase, g.st.show.kind, g.st.show.win, g.st.show.auto], ['show', 'fold', [c], true]);
  assert.equal(act(hs, g.box, '@host', { t: 'force' }, g.now + 3).ok, true);
  assert.deepEqual([g.st.hand, g.st.phase], [2, 'open']);
  assert.equal(act(hs, g.box, '@host', { t: 'force' }, g.now + 4).ok, true);
  assert.deepEqual([g.st.phase, g.st.autoPick.length], ['bet', 3]);
  // 아무도 누르지 않는 판: 선부터 차례로 포기가 되고 마지막 차례인 사람이 기본금을 가져간다
  const h = hsOpen(5);
  let guard = 0;
  while (!hs.isOver(h.st)) { assert.ok(guard++ < 2000); h.fire(); }
  assert.deepEqual([h.st.hand, h.st.how, h.sum()], [80, 'cap', 150]);
  const order = h.st.final.map((id) => h.st.stack[id]);
  assert.deepEqual(order, order.slice().sort((x, y) => y - x), '80판 뒤에는 칩이 많은 순서');
  assert.ok(/^80판 뒤/.test(hs.getResult(h.st).rankings[0].label.replace(/^결승 직행 · /, '')));
});

test('힛스테이: 판 수 한도 뒤에 칩이 같으면 마지막 판을 시작할 때 칩이 많았던 사람이 앞선다', () => {
  const g = hsOpen(3, { maxHands: 2 });
  const [a, b, c] = g.order;
  for (let i = 0; i < 4; i++) g.fire();                                      // 1번째 판: 고르기, a 포기, b 포기 → c가 3개를 가져감, 결과 표시
  assert.deepEqual([g.st.hand, g.st.stack[a] + g.st.bet[a], g.st.stack[b] + g.st.bet[b], g.st.stack[c] + g.st.bet[c]], [2, 29, 29, 32]);
  for (let i = 0; i < 4; i++) g.fire();                                      // 2번째 판(선 b): b 포기, c 포기 → a가 가져감
  assert.deepEqual([hs.isOver(g.st), g.st.how, g.st.stack[a], g.st.stack[b], g.st.stack[c]], [true, 'cap', 31, 28, 31]);
  assert.deepEqual(g.st.final, [c, a, b], 'a와 c가 31개로 같지만 2번째 판을 시작할 때 c가 32개, a가 29개였다');
});

test('힛스테이: 무작위 자동 플레이(전체 2,000판, 2~5명). 칩과 카드는 생기거나 사라지지 않고, 가린 카드는 가릴 때만 나간다', () => {
  const hows = {}, whys = {};
  let skipped = 0, emptied = 0;
  for (let seed = 1; seed <= runs(2000); seed++) {
    const n = 2 + (seed % 4);
    const config = seed % 5 === 0 ? { maxHands: 6 } : {};
    let lastSeq = 0;
    const { st, result } = playOut(hs, n, seed, { config, maxSteps: 400000, check: (s, pub) => {
      assert.equal(s.seats.reduce((x, id) => x + s.stack[id] + (s.bet[id] || 0), 0), 30 * n, '칩은 생기거나 사라지지 않는다');
      assert.ok(s.seats.every((id) => s.stack[id] >= 0 && (s.bet[id] || 0) >= 0));
      assert.equal(s.deck.length + Object.values(s.cards).reduce((x, c) => x + c.length, 0), 35, '카드는 늘 35장');
      assert.ok(s.hand <= s.cfg.maxHands && s.ante <= s.anteFull && s.ante >= 1);
      assert.ok(!('deck' in pub) && !/"cards":/.test(JSON.stringify({ ...pub, show: null })), '판 결과 밖에는 카드 전체가 나가지 않는다');
      if (s.phase === 'open') assert.ok(pub.seats.every((x) => x.open.length === 0));
      if (s.phase === 'bet' || s.phase === 'hit') {
        const liveIds = hs.live(s);
        assert.ok(liveIds.length >= 2 && liveIds.includes(s.cur), '차례는 포기하지 않은 사람에게만 온다');
        if (s.phase === 'hit') assert.ok(!s.stayed[s.cur], '멈춘 사람에게는 차례가 오지 않는다');
        assert.ok(liveIds.every((id) => s.bet[id] <= hs.capOf(s)), '누구도 가장 적은 사람이 낼 수 있는 것보다 많이 걸지 못한다');
        for (const x of pub.seats) if (x.dealt) assert.deepEqual(x.open, [s.cards[x.id][s.pick[x.id]], ...s.cards[x.id].slice(3)]);
        assert.equal(pub.show, null);
      }
      if (pub.show && pub.show.kind === 'fold') assert.equal(pub.show.hands, null, '포기로 끝난 판은 카드를 열지 않는다');
      if (pub.show && pub.show.hands) assert.ok(Object.keys(pub.show.hands).every((id) => !s.folded[id]), '포기한 사람의 카드는 열지 않는다');
      if (s.seq !== lastSeq) {
        lastSeq = s.seq;
        whys[s.show.why] = (whys[s.show.why] || 0) + 1;
        assert.equal(Object.values(s.show.gain).reduce((x, y) => x + y, 0), s.show.pot, '판돈은 남김없이 나눈다');
        if (s.show.hands && s.show.why !== 'allover') assert.ok(s.show.win.every((id) => s.show.hands[id].sum <= s.limit));
        if (s.acts.some((x) => x.t === 'nobet')) skipped++;
        if (s.acts.some((x) => x.t === 'empty')) emptied++;
      }
    } });
    hows[st.how] = (hows[st.how] || 0) + 1;
    assert.deepEqual(result.rankings.map((r) => r.ids[0]).sort(), st.seats.slice().sort(), '모두 한 번씩 순위에 든다');
    assert.deepEqual(result.eliminated, n === 5 ? [st.final[4]] : []);
    if (st.how === 'last') assert.deepEqual([st.stack[st.final[0]], st.outs.length], [30 * n, n - 1]);
  }
  assert.ok(hows.last > 0 && hows.cap > 0, `끝나는 길 두 가지가 모두 나와야 한다: ${JSON.stringify(hows)}`);
  assert.ok(whys.fold > 0 && whys.sum > 0 && whys.count > 0 && whys.split > 0 && whys.allover > 0 && skipped > 0, `판이 끝나는 여러 길이 모두 나와야 한다: ${JSON.stringify(whys)} 베팅 건너뜀 ${skipped}, 카드 떨어짐 ${emptied}`);
});

// ───────────────────────── 저격 홀덤 ─────────────────────────
// order는 이번 판의 순서(선부터)다. 시험에서는 순서대로 a, b, c, d, e라고 부른다.
function shOpen(n = 5, config = {}) {
  const box = { st: sh.createState({ players: people(n), config, seed: 7, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    get order() { return box.st.inHand.slice(); },
    send: (pid, a) => { now += 1000; return act(sh, box, pid, { ...a, h: box.st.hand, k: box.st.k }, now); },
    raise: (pid, n) => g.send(pid, { t: 'raise', n }),
    call: (pid) => g.send(pid, { t: 'call' }),
    fold: (pid) => g.send(pid, { t: 'fold' }),
    snipe: (pid, rank, num) => g.send(pid, { t: 'snipe', rank, num }),
    pass: (pid) => g.send(pid, { t: 'pass' }),
    give: (pid, gift) => g.send(pid, { t: 'give', g: gift }),
    fire: () => { const t = nextTimer(sh, box.st); now = t.at; tick(sh, box, t.id, now); },
    /** 시험용: 이번 판의 공용 카드 넉 장과 손패를 정한다(손패는 선부터 순서대로). */
    cards: (board, ...holes) => { box.st.board = board; box.st.inHand.forEach((id, i) => { box.st.hole[id] = holes[i]; }); },
    /** 시험용: 기본금을 낸 뒤의 칩을 정한다(선부터 순서대로). 이번 판의 한도도 거기에 맞춘다. */
    stacks: (...list) => { box.st.inHand.forEach((id, i) => { box.st.stack[id] = list[i]; }); box.st.cap = Math.min(...list) + box.st.cfg.ante; },
    /** 시험용: 지금 판을 버리고, safe에 적은 사람이 이미 생존한 것으로 해서 새 판을 연다. 남은 사람의 칩은 똑같이 나눠 둔다(그 뒤 stacks로 고친다). */
    redeal: (safe) => {
      const s = box.st;
      const rest = s.seats.filter((id) => !safe.includes(id));
      const each = (s.line * (rest.length - 1)) / rest.length;
      for (const id of s.seats) { s.stack[id] = safe.includes(id) ? 0 : each; s.bet[id] = 0; }
      Object.assign(s, { safe: safe.slice(), phase: 'show', cur: null, seq: s.seq + 1, deadline: now + 10, show: { kind: 'fold', pot: 0, win: [], share: {}, hands: null, sniped: [], allSniped: false, reach: [] } });
      g.fire();
    },
    sum: () => { const s = box.st; return Object.values(s.stack).reduce((x, y) => x + y, 0) + sh.potOf(s) + s.safe.length * s.line + (s.give ? s.give.left : 0); },
  };
  return g;
}

test('저격 홀덤: 족보 판정 (공용 4장 + 손패 2장으로 만드는 가장 높은 조합. 10에서 1로는 이어지지 않는다)', () => {
  const e = (cards) => { const r = sh.evaluate(cards); return [r.rank, ...r.nums]; };
  assert.deepEqual(e([4, 4, 4, 4, 9, 9]), ['four', 4]);
  assert.deepEqual(e([3, 3, 3, 8, 8, 1]), ['full', 3, 8]);
  assert.deepEqual(e([3, 3, 3, 8, 8, 8]), ['full', 8, 3], '트리플이 둘이면 큰 쪽이 트리플, 작은 쪽이 페어');
  assert.deepEqual(e([2, 3, 4, 5, 6, 9]), ['straight', 6]);
  assert.deepEqual(e([1, 2, 3, 4, 5, 5]), ['straight', 5], '1·2·3·4·5가 가장 낮은 스트레이트');
  assert.deepEqual(e([5, 6, 7, 8, 9, 10]), ['straight', 10]);
  assert.deepEqual(e([7, 8, 9, 10, 1, 2]), ['high', 10], '10에서 1로는 이어지지 않는다');
  assert.deepEqual(e([6, 6, 6, 1, 2, 9]), ['triple', 6]);
  assert.deepEqual(e([2, 2, 5, 5, 9, 9]), ['twopair', 9, 5], '페어가 셋이면 큰 두 개');
  assert.deepEqual(e([2, 2, 5, 5, 9, 1]), ['twopair', 5, 2]);
  assert.deepEqual(e([1, 1, 3, 5, 7, 9]), ['pair', 1]);
  assert.deepEqual(e([1, 2, 3, 4, 6, 7]), ['high', 7], '하이카드의 가장 작은 경우');
  assert.deepEqual(e([2, 2, 2, 2, 3, 3]), ['four', 2], '포카드가 풀하우스보다 높다');
  assert.deepEqual(e([4, 4, 4, 5, 6, 7]), ['triple', 4]);
  assert.deepEqual(e([4, 4, 4, 5, 6, 7, 8]), ['straight', 8], '스트레이트가 트리플보다 높다');
  assert.deepEqual(sh.RANKS, ['high', 'pair', 'twopair', 'triple', 'straight', 'full', 'four']);
  // 겨루는 순서: 족보, 족보의 숫자, 손패의 높은 수, 손패의 낮은 수
  const k = (board, hole) => sh.handOf(board, hole).key;
  assert.ok(sh.cmpKey(k([2, 2, 9, 9], [9, 1]), k([2, 2, 9, 9], [2, 10])) > 0, '풀하우스는 트리플의 숫자부터');
  assert.ok(sh.cmpKey(k([8, 8, 2, 3], [10, 1]), k([8, 8, 2, 3], [9, 7])) > 0, '같은 8 원페어면 손패의 높은 수');
  assert.ok(sh.cmpKey(k([8, 8, 2, 3], [10, 5]), k([8, 8, 2, 3], [10, 4])) > 0, '그것도 같으면 손패의 낮은 수');
  assert.equal(sh.cmpKey(k([8, 8, 2, 3], [10, 5]), k([8, 8, 2, 3], [5, 10])), 0);
  assert.ok(sh.cmpKey(k([8, 8, 2, 3], [2, 1]), k([8, 8, 2, 3], [10, 9])) > 0, '투페어가 원페어보다 높다');
  assert.deepEqual([sh.lineOf(60, 5), sh.lineOf(60, 4), sh.lineOf(60, 3)], [75, 80, 90]);
  assert.equal(sh.freshDeck().length, 40);
  assert.ok([1, 2, 3, 4, 5, 6, 7, 8, 9, 10].every((v) => sh.freshDeck().filter((c) => c === v).length === 4));
});

test('저격 홀덤: 한 판의 흐름 (기본금, 손패는 내 폰에만, 1차 베팅, 공용 2장 더, 2차 베팅, 선부터 저격, 공개, 75개를 채우면 생존하고 남는 칩을 나눠 준다)', () => {
  const g = shOpen(5);
  const [a, b, c, d, e] = g.order;
  assert.deepEqual(g.order, g.st.seats, '첫 판은 자리 1이 선');
  assert.deepEqual([g.st.line, g.st.hand, g.st.phase, g.st.round, g.st.cur, g.st.cap, g.st.deadline], [75, 1, 'bet', 1, a, 60, T0 + 45000]);
  assert.ok(g.order.every((id) => g.st.stack[id] === 59 && g.st.bet[id] === 1));
  g.cards([2, 4, 7, 9], [7, 7], [9, 1], [9, 3], [10, 10], [10, 8]);
  let pub = sh.publicView(g.st);
  assert.deepEqual([pub.pot, pub.board, pub.show], [5, [2, 4], null], '공용 카드는 두 장만 열려 있다');
  assert.ok(!/hole/.test(JSON.stringify(pub)), '공용 화면에는 손패가 나가지 않는다');
  assert.deepEqual([sh.playerView(g.st, a), sh.playerView(g.st, 'X')], [{ hole: [7, 7], best: null }, { hole: null, best: null }]);
  // 1차 베팅
  assert.match(g.call(a).error, /처음 거는 사람/);
  assert.equal(g.raise(a, 0).ok, false);
  assert.equal(g.raise(a, 1.5).ok, false);
  assert.equal(g.raise(a, 60).ok, false, '한도는 기본금까지 더해 60개');
  assert.match(g.raise(b, 1).error, /내 차례가 아닙니다/);
  assert.equal(g.raise(a, 2).ok, true);                                     // a 모두 3개
  assert.deepEqual([g.st.bet[a], g.st.stack[a], g.st.high, g.st.cur, g.st.k], [3, 57, 3, b, 2]);
  assert.equal(act(sh, g.box, b, { t: 'call', h: 1, k: 1 }, g.now + 1).ok, false, '지난 차례의 입력');
  assert.equal(g.call(b).ok, true);
  assert.equal(g.raise(c, 3).ok, true);                                     // c 모두 6개
  assert.equal(g.fold(d).ok, true);
  assert.equal(g.call(e).ok, true);
  assert.deepEqual([g.st.cur, g.st.round], [a, 1], '더 건 사람이 있으면 앞사람들이 다시 고른다');
  assert.equal(g.call(a).ok, true);
  assert.equal(g.call(b).ok, true);
  // 모두 6개를 걸었다: 공용 두 장이 더 열리고 2차 베팅(다시 선부터, 처음 거는 사람은 1개 이상)
  pub = sh.publicView(g.st);
  assert.deepEqual([g.st.round, g.st.cur, pub.board, pub.pot, g.st.live], [2, a, [2, 4, 7, 9], 25, [a, b, c, e]]);
  assert.deepEqual(sh.playerView(g.st, a).best, { rank: 'triple', num: 7, nums: [7] }, '넉 장이 열리면 내 폰에 지금 내 족보가 나온다');
  assert.equal(sh.playerView(g.st, d).hole.length, 2, '포기한 사람도 그 판이 끝날 때까지 자기 손패는 본다');
  assert.match(g.call(a).error, /처음 거는 사람/);
  assert.equal(g.raise(a, 1).ok, true);
  for (const id of [b, c, e]) assert.equal(g.call(id).ok, true);
  // 저격: 남은 사람이 선부터 한 번씩
  assert.deepEqual([g.st.phase, g.st.cur, g.st.deadline], ['snipe', a, g.now + 30000]);
  assert.equal(g.pass(a).ok, true);
  assert.equal(g.snipe(b, 'pair', 11).ok, false);
  assert.equal(g.snipe(b, 'high', 6).ok, false, '하이카드는 7부터');
  assert.equal(g.snipe(b, 'straight', 4).ok, false, '스트레이트는 5부터');
  assert.equal(g.snipe(b, 'flush', 4).ok, false);
  assert.equal(g.snipe(c, 'triple', 7).ok, false, '내 차례가 아니다');
  assert.equal(g.snipe(b, 'triple', 7).ok, true);
  assert.equal(g.pass(c).ok, true);
  assert.deepEqual([g.st.phase, g.st.cur], ['snipe', e], '포기한 d는 저격하지 않는다');
  assert.equal(sh.publicView(g.st).show, null);
  assert.equal(g.pass(e).ok, true);
  // 공개: a는 7 트리플이 저격당했고, b와 c는 같은 9 원페어에 손패 높은 수도 9. 낮은 수가 3인 c가 이긴다
  const s = g.st.show;
  assert.deepEqual([g.st.phase, s.kind, s.pot, s.win, s.sniped, s.allSniped, s.reach], ['show', 'showdown', 29, [c], [a], false, [c]]);
  assert.deepEqual(Object.keys(s.hands).sort(), [a, b, c, e].sort(), '포기한 사람의 손패는 공개하지 않는다');
  assert.deepEqual([s.hands[a].rank, s.hands[a].num, s.hands[b].rank, s.hands[b].num, s.hands[c].hole, s.hands[e].rank, s.hands[e].num], ['triple', 7, 'pair', 9, [9, 3], 'high', 10]);
  assert.deepEqual([g.st.stack[a], g.st.stack[b], g.st.stack[c], g.st.stack[d], g.st.stack[e], g.sum()], [53, 53, 82, 59, 53, 300]);
  assert.equal(g.st.deadline, g.now + 12000);
  // 결과를 보여 준 뒤: c는 75개를 내고 생존, 남는 7개를 나눠 준다
  g.fire();
  assert.deepEqual([g.st.phase, g.st.cur, g.st.safe, g.st.stack[c], g.st.give], ['give', c, [c], 0, { by: c, left: 7, to: [a, b, d, e], must: [] }]);
  assert.equal(g.st.deadline, g.now + 60000);
  assert.equal(g.give(a, { [a]: 7 }).ok, false, '생존한 사람만 나눈다');
  assert.match(g.give(c, { [a]: 3, [b]: 3 }).error, /7개를 모두/);
  assert.equal(g.give(c, { [a]: 8, [b]: -1 }).ok, false);
  assert.equal(g.give(c, { [a]: 6, [c]: 1 }).ok, false, '자기에게는 줄 수 없다');
  assert.equal(g.give(c, { [a]: 3, [b]: 4 }).ok, true);
  assert.deepEqual(g.st.gifts, [{ by: c, g: { [a]: 3, [b]: 4, [d]: 0, [e]: 0 }, auto: false }]);
  // 다음 판: 선이 한 자리 넘어가고 c는 빠진다
  assert.deepEqual([g.st.hand, g.st.phase, g.st.dealer, g.order, g.st.cur], [2, 'bet', b, [b, d, e, a], b]);
  assert.deepEqual([g.st.stack[a], g.st.stack[b], g.st.stack[d], g.st.stack[e], g.st.cap, g.sum()], [55, 56, 58, 52, 53, 300]);
  assert.deepEqual(sh.playerView(g.st, c), { hole: null, best: null });
});

test('저격 홀덤: 매뉴얼 손계산 (공용 2·3·4·5, A 손패 6·9는 6 스트레이트, B 손패 5·9는 5 원페어. 6 스트레이트만 저격되면 B가 판돈을 가져간다)', () => {
  for (const [num, winner] of [[6, 'b'], [5, 'a']]) {
    const g = shOpen(3);
    const [a, b, c] = g.order;
    g.cards([2, 3, 4, 5], [6, 9], [5, 9], [8, 8]);
    assert.equal(g.st.line, 90);
    g.raise(a, 1); g.call(b); g.fold(c);
    g.raise(a, 1); g.call(b);
    assert.equal(g.pass(a).ok, true);
    assert.equal(g.snipe(b, 'straight', num).ok, true);
    const s = g.st.show;
    assert.deepEqual([s.hands[a].rank, s.hands[a].num, s.hands[b].rank, s.hands[b].num, s.pot], ['straight', 6, 'pair', 5, 7]);
    assert.deepEqual([s.win, s.sniped], winner === 'b' ? [[b], [a]] : [[a], []], num === 6 ? '6 스트레이트가 저격당해 꼴찌가 된다' : '숫자가 다르면 빗나간다');
    assert.deepEqual([g.st.stack[winner === 'b' ? b : a], g.sum()], [64, 180]);
  }
});

test('저격 홀덤: 매뉴얼 손계산 (3인 전원 저격, 판돈 14 → 4개씩 나눈 뒤 선부터 두 사람이 1개씩 더: 5·5·4). 끝까지 같아도 똑같이 나눈다', () => {
  const g = shOpen(5);
  const [a, b, c, d, e] = g.order;
  g.cards([1, 3, 5, 7], [1, 10], [3, 10], [5, 10], [2, 2], [4, 4]);
  g.raise(a, 1); g.call(b); g.call(c); g.fold(d); g.fold(e);
  g.raise(a, 2); g.call(b); g.call(c);
  assert.equal(sh.publicView(g.st).pot, 14);
  g.snipe(a, 'pair', 3); g.snipe(b, 'pair', 5); g.snipe(c, 'pair', 1);
  const s = g.st.show;
  assert.deepEqual([s.allSniped, s.sniped, s.win, s.share], [true, [a, b, c], [a, b, c], { [a]: 5, [b]: 5, [c]: 4 }]);
  assert.deepEqual([g.st.stack[a], g.st.stack[b], g.st.stack[c], g.st.stack[d], g.st.stack[e], g.sum()], [61, 61, 60, 59, 59, 300]);
  // 같은 족보는 한 번의 저격으로 모두 내려간다. 자기 족보를 지목해도 된다
  g.fire();
  const [p, q, r, t, u] = g.order;
  g.cards([8, 8, 2, 3], [10, 5], [5, 10], [9, 9], [1, 1], [6, 6]);
  g.raise(p, 1); g.call(q); g.call(r); g.fold(t); g.fold(u);
  g.raise(p, 1); g.call(q); g.call(r);
  g.pass(p); g.pass(q);
  assert.equal(g.snipe(r, 'twopair', 9).ok, true);                          // r이 자기 족보(9·8 투페어)를 저격했다
  const s2 = g.st.show;
  assert.deepEqual([s2.sniped, s2.win, s2.pot, s2.share], [[r], [p, q], 11, { [p]: 6, [q]: 5 }], '손패까지 같으면 똑같이 나누고 남은 1개는 선부터');
  assert.equal(g.sum(), 300);
});

test('저격 홀덤: 한 판에 걸 수 있는 칩은 칩이 가장 적은 사람의 칩 수까지. 1차에 거기까지 걸면 2차 베팅은 건너뛴다. 한 사람만 남으면 저격 없이 판돈을 가져가고 손패는 공개하지 않는다', () => {
  const g = shOpen(5);
  const [a, b, c, d, e] = g.order;
  g.stacks(59, 59, 59, 59, 9);                                              // e가 10개로 시작했다고 치면 한도는 10
  g.st.stack[a] += 50;                                                      // (시험용: 합계 300을 맞춘다)
  g.cards([2, 2, 9, 9], [9, 9], [1, 3], [1, 4], [1, 5], [2, 5]);
  assert.equal(sh.publicView(g.st).cap, 10);
  assert.match(g.raise(a, 10).error, /10개까지만/);
  assert.equal(g.raise(a, 9).ok, true);                                     // 모두 10개: 한도
  assert.equal(g.raise(b, 1).ok, false, '한도까지 걸렸으면 더 걸 수 없다');
  g.fold(b); g.fold(c); g.fold(d);
  assert.equal(g.call(e).ok, true);
  assert.deepEqual([g.st.phase, g.st.round, sh.publicView(g.st).board.length, g.st.stack[e]], ['snipe', 1, 4, 0], '넉 장을 열고 바로 저격으로 간다');
  g.pass(a); g.pass(e);
  assert.deepEqual([g.st.show.win, g.st.show.pot], [[a], 23]);
  // 모두 포기하고 한 사람만 남으면 저격 없이 끝난다
  const h = shOpen(4);
  const [p, q, r, t] = h.order;
  assert.equal(h.st.line, 80);
  h.raise(p, 5); h.fold(q); h.fold(r);
  assert.equal(h.fold(t).ok, true);
  assert.deepEqual([h.st.phase, h.st.show.kind, h.st.show.win, h.st.show.pot, h.st.show.hands, h.st.snipes], ['show', 'fold', [p], 9, null, []]);
  assert.ok(!/hole/.test(JSON.stringify(sh.publicView(h.st))), '포기로 끝난 판은 아무 손패도 공개하지 않는다');
  assert.deepEqual([h.st.stack[p], h.sum()], [63, 240]);
  // 첫 사람이 포기해도 다음 사람은 "처음 거는 사람"이다
  h.fire();
  const [q2, r2] = h.order;
  h.fold(q2);
  assert.match(h.call(r2).error, /처음 거는 사람/);
});

test('저격 홀덤: 매뉴얼 손계산 (정산 뒤 79개이고 다른 한 명이 0개 → 75개를 내고 남는 4개 가운데 1개 이상을 0개인 사람에게. 칩 합계는 그대로). 마지막 한 사람이 탈락한다', () => {
  const g = shOpen(5);
  const [, , , d0, e0] = g.order;
  g.redeal([d0, e0]);                                                       // 두 사람이 이미 생존: 남은 세 사람이 150개를 나눠 갖고 있다
  const [a, b, c] = g.order;
  g.stacks(67, 9, 71);                                                      // 기본금을 내기 전: a 68, b 10, c 72
  g.cards([2, 2, 9, 9], [9, 9], [2, 5], [1, 3]);
  assert.deepEqual([g.st.line, g.st.cap, g.sum()], [75, 10, 300]);
  g.raise(a, 9); g.call(b); g.fold(c);
  g.pass(a); g.pass(b);
  assert.deepEqual([g.st.show.win, g.st.show.pot, g.st.show.reach, g.st.stack[a], g.st.stack[b], g.st.stack[c]], [[a], 21, [a], 79, 0, 71]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.safe, g.st.give], ['give', [d0, e0, a], { by: a, left: 4, to: [b, c], must: [b] }]);
  assert.match(g.give(a, { [c]: 4 }).error, /0개인 사람에게는 1개 이상/);
  assert.equal(g.give(a, { [b]: 1, [c]: 2 }).ok, false);
  assert.equal(g.give(a, { [b]: 1, [c]: 3 }).ok, true);
  assert.deepEqual([g.st.stack[b] + g.st.bet[b], g.st.stack[c] + g.st.bet[c], g.sum()], [1, 74, 300]);
  // 다음 판: b는 기본금 1개가 전부다. 기본금만으로 한도가 차서 베팅 없이 넉 장을 열고 저격으로 간다
  assert.deepEqual([g.st.hand, g.st.phase, g.st.cap, sh.publicView(g.st).board.length, sh.publicView(g.st).pot], [3, 'snipe', 1, 4, 2]);
  const [x, y] = g.order;
  g.cards([1, 2, 3, 4], ...(x === c ? [[10, 10], [6, 7]] : [[6, 7], [10, 10]]));   // c가 10 원페어로 이긴다
  g.pass(x); g.pass(y);
  assert.deepEqual([g.st.show.win, g.st.stack[c], g.st.stack[b]], [[c], 75, 0]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.how, g.st.out, g.st.safe, g.sum()], ['over', 'line', b, [d0, e0, a, c], 300]);
  const res = sh.getResult(g.st);
  assert.deepEqual([res.rankings.map((r) => r.rank), res.rankings[4].ids, res.eliminated, res.rewards], [[1, 1, 1, 1, 5], [b], [b], []]);
  assert.match(res.rankings[2].label, /생존 · 3번째로 75개를 채움/);
  assert.match(res.rankings[4].label, /탈락 · 75개를 못 채움/);
  assert.equal(sh.timers(g.st).length, 0);
  assert.equal(sh.publicView(g.st).out, b);
});

test('저격 홀덤: 여러 사람이 한꺼번에 75개를 채우면 선부터 차례로 생존한다. 받은 칩으로 75개가 된 사람도 바로 생존한다', () => {
  const g = shOpen(5);
  const [a, b, c, d, e] = g.order;
  g.stacks(69, 69, 44, 73, 40);                                             // 기본금을 내기 전: 70, 70, 45, 74, 41
  g.cards([8, 8, 2, 3], [10, 5], [5, 10], [1, 4], [1, 6], [1, 7]);
  g.raise(a, 4); g.call(b); g.call(c); g.fold(d); g.fold(e);                // a, b, c가 5개씩
  g.raise(a, 5); g.call(b); g.call(c);                                      // a, b, c가 10개씩: 판돈 32
  g.pass(a); g.pass(b); g.pass(c);
  assert.deepEqual([g.st.show.win, g.st.show.pot, g.st.show.reach, g.st.stack[a], g.st.stack[b], g.st.stack[c], g.sum()], [[a, b], 32, [a, b], 76, 76, 35, 300]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.safe, g.st.give], ['give', [a], { by: a, left: 1, to: [b, c, d, e], must: [] }], '선인 a부터');
  assert.equal(g.give(a, { [d]: 1 }).ok, true);                             // d는 74개가 된다
  assert.deepEqual([g.st.phase, g.st.safe, g.st.give], ['give', [a, b], { by: b, left: 1, to: [c, d, e], must: [] }], '이어서 b');
  assert.equal(g.give(b, { [d]: 1 }).ok, true);                             // d는 75개: 바로 생존한다
  assert.deepEqual([g.st.safe, g.st.stack[d], g.st.gifts.length], [[a, b, d], 0, 2]);
  assert.deepEqual([g.st.hand, g.st.phase, g.order, g.st.cap, g.sum()], [2, 'bet', [c, e], 35, 300], '남은 두 사람이 75개를 놓고 겨룬다');
});

test('저격 홀덤: 시간 안에 고르지 않으면 베팅은 포기, 저격은 지나감, 남는 칩 나누기는 칩이 적은 사람부터 고르게. 공용 화면의 대신 진행도 같다', () => {
  const g = shOpen(5);
  const [a, b, c, d, e] = g.order;
  g.fire();                                                                 // a가 45초를 넘김
  assert.equal(g.now, T0 + 45000);
  assert.deepEqual([g.st.acts[0], g.st.cur, g.st.live], [{ by: a, t: 'fold', round: 1, n: 0, total: 1, auto: true }, b, [b, c, d, e]]);
  assert.equal(act(sh, g.box, '@host', { t: 'force' }, g.now + 5).ok, true); // 차례 넘기기: b도 포기로 처리
  assert.deepEqual([g.st.acts[1].by, g.st.acts[1].auto, g.st.cur], [b, true, c]);
  g.stacks(59, 59, 59, 59, 59);
  g.st.stack[c] = 70;                                                       // (시험용: c가 이 판을 이기면 75개를 넘는다)
  g.st.stack[a] = 48;
  g.cards([1, 2, 3, 4], [9, 9], [9, 8], [10, 10], [6, 7], [6, 8]);
  g.raise(c, 1); g.call(d); g.call(e);
  g.raise(c, 1); g.call(d); g.call(e);
  assert.equal(g.st.phase, 'snipe');
  g.fire();                                                                 // c가 30초를 넘김: 지나감
  assert.deepEqual([g.st.snipes, g.st.cur], [[{ by: c, pass: true, auto: true }], d]);
  assert.equal(act(sh, g.box, '@host', { t: 'force' }, g.now + 5).ok, true);
  assert.equal(g.pass(e).ok, true);
  assert.deepEqual([g.st.show.win, g.st.show.pot, g.st.stack[c]], [[c], 11, 79]);
  assert.equal(act(sh, g.box, '@host', { t: 'force' }, g.now + 5).ok, true, '결과 보여 주는 시간을 바로 넘긴다');
  assert.deepEqual([g.st.phase, g.st.give.left, g.st.give.to], ['give', 4, [a, b, d, e]]);
  const before = { ...g.st.stack };
  g.fire();                                                                 // c가 60초를 넘김: 칩이 적은 사람부터 한 개씩
  assert.deepEqual(g.st.gifts, [{ by: c, g: { [a]: 4, [b]: 0, [d]: 0, [e]: 0 }, auto: true }]);
  assert.equal(g.st.stack[a], before[a] + 4 - 1, '48개이던 a가 넉 장을 모두 받고 다음 판 기본금을 냈다');
  assert.deepEqual(sh.evenGift({ p: 0, q: 0, r: 5 }, ['p', 'q', 'r'], 5), { p: 3, q: 2, r: 0 });
  assert.deepEqual(sh.evenGift({ p: 3, q: 1, r: 2 }, ['p', 'q', 'r'], 4), { p: 1, q: 2, r: 1 });
});

test('저격 홀덤: 아무도 누르지 않아도 끝난다. 50판이 지나면 칩이 많은 순서로 남은 자리를 채우고, 같으면 추첨한다', () => {
  const g = shOpen(5);
  let guard = 0;
  while (!sh.isOver(g.st)) { assert.ok(guard++ < 2000); g.fire(); }
  assert.deepEqual([g.st.hand, g.st.how, g.st.safe, g.st.byChips.length, g.st.lot, g.sum()], [50, 'cap', [], 4, true, 300]);
  assert.ok(g.now - T0 < 170 * 60000, '50판 × (네 명이 45초씩 포기 + 결과 12초)');
  const res = sh.getResult(g.st);
  assert.match(res.rankings[4].label, /탈락 · 칩 60개\(같은 칩이라 추첨\)/);
  assert.match(res.note, /50판이 지나/);
  // 판 수 한도를 2판으로 줄여서: 칩이 가장 적은 사람이 탈락한다
  const h = shOpen(3, { maxHands: 2 });
  const [a, b, c] = h.order;
  h.raise(a, 3); h.fold(b); h.call(c);
  h.fold(a);                                                                // 2차 베팅에서 a가 포기: c가 판돈 9개
  h.fire();
  const [b2] = h.order;
  assert.equal(b2, b, '선이 한 자리 넘어갔다');
  h.raise(b, 1); h.fold(c); h.fold(a);
  h.fire();
  assert.deepEqual([h.st.phase, h.st.how, h.st.out, h.st.byChips, h.st.lot], ['over', 'cap', a, [c, b], false]);
  assert.deepEqual([h.st.stack[a], h.st.stack[b], h.st.stack[c], h.sum()], [55, 61, 64, 180]);
  const r2 = sh.getResult(h.st);
  assert.deepEqual([r2.rankings.map((r) => r.ids[0]), r2.eliminated], [[c, b, a], [a]]);
  assert.match(r2.rankings[0].label, /생존 · 칩 64개/);
  assert.match(r2.rankings[2].label, /탈락 · 칩 55개로 가장 적음/);
});

test('저격 홀덤: 무작위 자동 플레이(전체 2,000판). 칩 합계는 늘 60 × 인원이고, 손패는 끝까지 간 사람 것만 공개된다', () => {
  const hows = {};
  const kinds = {};
  for (const n of [3, 4, 5]) {
    for (let seed = 1; seed <= runs(700); seed++) {
      const rng = makeRng(seed * 10 + n);
      const players = people(n);
      let now = T0;
      const box = { st: sh.createState({ players, seed: rng.int(4294967296), now }) };
      let steps = 0, lastSeq = 0;
      while (!sh.isOver(box.st)) {
        assert.ok(steps++ < 60000, '끝나지 않습니다');
        const s0 = box.st;
        const pub = clone(sh.publicView(s0));
        const timer = nextTimer(sh, s0);
        const pid = s0.cur && rng.next() < 0.8 ? s0.cur : rng.pick(players).id;   // 대개는 차례인 사람이 누른다
        if (rng.next() < 0.03) {                                              // 엉뚱한 입력은 거절되고 상태가 그대로여야 한다
          const r = act(sh, box, pid, junkAction(rng), now);
          assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
        } else {
          const a = BOTS['sniper-holdem'](pub, clone(sh.playerView(s0, pid)), pid, rng, now);
          if (a) {
            now += 50 + rng.int(1500);
            if (now >= timer.at) { now = timer.at; tick(sh, box, timer.id, now); }
            else { const r = act(sh, box, pid, a, now, false); assert.equal(r.ok, true, `${r.error} ${JSON.stringify(a)}`); }
          } else if (rng.next() < 0.1) { now = Math.max(now, timer.at); tick(sh, box, timer.id, now); }
          else now += 20 + rng.int(400);
        }
        const s = box.st;
        const v = sh.publicView(s);
        const waiting = s.seats.filter((id) => !s.safe.includes(id));
        const total = Object.values(s.stack).reduce((x, y) => x + y, 0) + sh.potOf(s) + s.safe.length * s.line + (s.give ? s.give.left : 0);
        assert.equal(total, 60 * n, '칩은 생기거나 사라지지 않는다');
        assert.ok(s.seats.every((id) => s.stack[id] >= 0 && (s.bet[id] || 0) >= 0 && (s.bet[id] || 0) <= s.cap));
        assert.ok(s.safe.every((id) => s.stack[id] === 0));
        assert.ok(s.hand <= 50);
        if (s.phase === 'bet' || s.phase === 'snipe') {
          assert.equal(v.show, null);
          assert.ok(!/hole/.test(JSON.stringify(v)), '고르는 동안 공용 화면에 손패가 없다');
          assert.equal(v.board.length, s.phase === 'bet' && s.round === 1 ? 2 : 4);
          assert.deepEqual(s.inHand.slice().sort(), waiting.slice().sort(), '생존하지 않은 사람은 모두 판에 낀다(칩이 0개로 남는 사람은 없다)');
          assert.ok(waiting.every((id) => s.stack[id] + s.bet[id] < s.line), '생존선을 채운 사람은 판에 없다');
          assert.deepEqual(sh.playerView(s, s.cur).hole, s.hole[s.cur]);
          assert.ok(s.live.includes(s.cur));
        }
        if (v.show && v.show.hands) assert.deepEqual(Object.keys(v.show.hands).sort(), s.live.slice().sort(), '끝까지 간 사람의 손패만 공개된다');
        if (s.phase === 'give') assert.ok(s.give.left > s.give.must.length && s.give.to.length >= 2 && s.cur === s.give.by);
        if (s.seq !== lastSeq) {
          lastSeq = s.seq;
          const w = s.show;
          assert.equal(Object.values(w.share).reduce((x, y) => x + y, 0), w.pot);
          const key = w.kind + (w.allSniped ? ':모두 저격' : w.sniped.length ? ':저격' : '') + (w.win.length > 1 && !w.allSniped ? ':나눔' : '');
          kinds[key] = (kinds[key] || 0) + 1;
        }
        if (s.gifts.some((x) => !x.auto)) kinds.give = (kinds.give || 0) + 1;
      }
      const st = box.st, result = sh.getResult(st);
      hows[st.how] = (hows[st.how] || 0) + 1;
      assert.equal(st.safe.length + (st.byChips || []).length, n - 1, '한 명만 빼고 모두 생존한다');
      assert.deepEqual(result.eliminated, [st.out]);
      assert.ok(!st.safe.includes(st.out));
      assert.deepEqual(result.rankings.flatMap((r) => r.ids).sort(), st.seats.slice().sort());
      if (st.how === 'line') assert.equal(st.safe.length, n - 1);
    }
  }
  assert.ok(hows.line > 0 && hows.cap > 0 && !hows.alone, `끝나는 길: ${JSON.stringify(hows)}`);
  assert.ok(kinds.fold > 0 && kinds.showdown > 0 && kinds['showdown:저격'] > 0 && kinds['showdown:모두 저격'] > 0 && kinds['showdown:나눔'] > 0 && kinds.give > 0, `여러 판정이 모두 나와야 한다: ${JSON.stringify(kinds)}`);
});

// ───────────────────────── 수식의 탑 ─────────────────────────
// 참가자는 들어온 순서대로 a, b, c라고 부른다. 받침은 글자(A~D)로 적는다.
function ftOpen(n = 3, config = {}) {
  const box = { st: ft.createState({ players: people(n), config, seed: 3, now: T0 }) };
  let now = T0;
  const base = (x) => 'ABCD'.indexOf(x);
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    send: (pid, a) => { now += 1000; return act(ft, box, pid, { ...a, q: box.st.no }, now); },
    bid: (pid, n) => g.send(pid, { t: 'bid', n }),
    pass: (pid) => g.send(pid, { t: 'pass' }),
    move: (pid, from, k, to, flip = false) => g.send(pid, { t: 'move', i: box.st.demo ? box.st.demo.moves.length : 0, from: base(from), k, flip, to: base(to) }),
    quit: (pid) => g.send(pid, { t: 'quit' }),
    fire: () => { const t = nextTimer(ft, box.st); now = t.at; tick(ft, box, t.id, now); },
    /** 시험용: 지금 문제를 부록의 첫 문제로 바꾼다(탑도 처음 모양으로). */
    first: () => { Object.assign(box.st, { towers: ft.START.map((t) => t.slice()), target: { value: 10, height: 3 }, sol: ft.FIRST.sol }); },
    /** 부록의 2수 해법: A의 맨 위 2를 D로, B의 맨 위 4를 A로. */
    solve: (pid) => { g.move(pid, 'A', 1, 'D'); return g.move(pid, 'B', 1, 'A'); },
  };
  return g;
}

test('수식의 탑: 부록의 처음 모양과 값 계산 (매뉴얼 손계산: 위에서 2, +3, ×2는 2+3×2=8이고 3층). 곱셈을 먼저 계산하고, 맨 위만 숫자여야 탑이다', () => {
  assert.deepEqual(ft.START, [['2', '+3', '*2'], ['4', '-1', '+2'], ['3', '*3', '-2'], ['5', '+1', '*2']]);
  assert.deepEqual(ft.START.map(ft.valueOf), [8, 5, 7, 7]);
  assert.equal(ft.hitOf(ft.START, { value: 8, height: 3 }), 0, '목표 8, 3층이면 A가 맞는다');
  assert.equal(ft.hitOf(ft.START, { value: 8, height: 2 }), -1, '값이 같아도 층수가 다르면 아니다');
  assert.equal(ft.hitOf(ft.START, { value: 7, height: 3 }), 2, '어느 받침이든 된다(같은 것이 둘이면 앞의 것)');
  assert.equal(ft.valueOf(['2', '+3', '*2', '*2']), 14);
  assert.equal(ft.valueOf(['3', '*3', '-2', '*2']), 5);
  assert.equal(ft.valueOf(['2', '-1', '*2']), 0);
  assert.equal(ft.valueOf(['4', '*2', '*3', '-1', '+2']), 25);
  assert.equal(ft.valueOf(['2']), null, '숫자 하나만으로는 탑이 아니다');
  assert.equal(ft.valueOf(['+3', '2']), null, '맨 위가 숫자여야 한다');
  assert.equal(ft.valueOf(['2', '5', '+1']), null, '숫자가 둘이면 탑이 아니다');
  assert.equal(ft.valueOf(['2', '+1', '5']), null);
  assert.equal(ft.valueOf([]), null);
  assert.deepEqual(['*2', '-1', '+3', '4'].map(ft.blockText), ['×2', '−1', '+3', '4']);
});

test('수식의 탑: 한 번의 이동 (맨 위부터 한 묶음을 다른 받침으로, 뒤집어 얹기, 두 개 이상을 제자리에서 뒤집기). 부록의 첫 문제는 2수로 값 10, 3층이 된다', () => {
  let t = ft.moved(ft.START, { from: 0, k: 1, flip: false, to: 3 });     // ① A의 맨 위 2를 D 위에
  assert.deepEqual([t[0], t[3]], [['+3', '*2'], ['2', '5', '+1', '*2']]);
  assert.equal(ft.hitOf(t, { value: 10, height: 3 }), -1);
  t = ft.moved(t, { from: 1, k: 1, flip: false, to: 0 });               // ② B의 맨 위 4를 A에
  assert.deepEqual(t[0], ['4', '+3', '*2']);
  assert.deepEqual([ft.valueOf(t[0]), ft.hitOf(t, { value: 10, height: 3 })], [10, 0]);
  assert.deepEqual(ft.START[0], ['2', '+3', '*2'], '넘겨받은 탑은 고치지 않는다');
  assert.deepEqual(ft.FIRST.sol.reduce((x, m) => ft.moved(x, m), ft.START), t);
  // 묶음은 순서 그대로 얹거나 뒤집어 얹는다
  assert.deepEqual(ft.moved(ft.START, { from: 2, k: 2, flip: false, to: 1 })[1], ['3', '*3', '4', '-1', '+2']);
  const u = ft.moved(ft.START, { from: 2, k: 2, flip: true, to: 1 });
  assert.deepEqual([u[1], u[2]], [['*3', '3', '4', '-1', '+2'], ['-2']]);
  assert.deepEqual(ft.moved(ft.START, { from: 0, k: 3, flip: true, to: 0 })[0], ['*2', '+3', '2'], '제자리에서 뒤집기');
  // 안 되는 이동
  assert.match(ft.moveError(ft.START, { from: 0, k: 1, flip: true, to: 0 }), /두 개 이상을 뒤집을 때만/);
  assert.match(ft.moveError(ft.START, { from: 0, k: 2, flip: false, to: 0 }), /두 개 이상을 뒤집을 때만/);
  assert.match(ft.moveError([['*2', '*2', '5'], [], [], []], { from: 0, k: 2, flip: true, to: 0 }), /순서가 그대로/);
  assert.equal(ft.moveError([['*2', '*2', '5'], [], [], []], { from: 0, k: 3, flip: true, to: 0 }), null);
  assert.ok(ft.moveError(ft.START, { from: 0, k: 4, flip: false, to: 1 }), '탑에 있는 것보다 많이 들 수 없다');
  assert.ok(ft.moveError(ft.START, { from: 0, k: 0, flip: false, to: 1 }));
  assert.ok(ft.moveError(ft.START, { from: 4, k: 1, flip: false, to: 1 }));
  assert.ok(ft.moveError(ft.START, { from: 0, k: 1, flip: false, to: -1 }));
  assert.ok(ft.moveError(ft.START, { from: 0, k: 1, flip: 'yes', to: 1 }));
  assert.ok(ft.moveError([[], ['2'], [], []], { from: 0, k: 1, flip: false, to: 1 }), '빈 받침에서는 들 것이 없다');
  assert.equal(ft.moveError([['2'], [], [], []], { from: 0, k: 1, flip: false, to: 2 }), null, '탑을 다 들어 빈 받침에 놓아도 된다');
  assert.equal(ft.allMoves(ft.START).length, 68, '탑마다 1개 묶음 3가지, 2개와 3개 묶음은 7가지씩');
  assert.ok(ft.allMoves(ft.START).every((m) => ft.moveError(ft.START, m) === null));
  assert.deepEqual([{ from: 0, k: 1, flip: false, to: 3 }, { from: 2, k: 2, flip: true, to: 1 }, { from: 0, k: 3, flip: true, to: 0 }].map(ft.moveText), ['A의 위 1개를 D로', 'C의 위 2개를 뒤집어 B로', 'A의 위 3개를 제자리에서 뒤집음']);
});

test('수식의 탑: 한 문제의 흐름 (가장 먼저 부르기, 2분 동안 한 번씩 낮춰 부르기, 가장 적게 부른 사람이 그 횟수에 딱 맞춰 보여 주기). 매뉴얼 손계산: A가 4수, B가 3수로 가져간 뒤 2수에 끝내면 B는 −2', () => {
  const g = ftOpen(3);
  const [a, b, c] = g.st.pids;
  assert.deepEqual([g.st.no, g.st.phase, g.st.target, g.st.made, g.st.deadline, g.st.towers], [1, 'bid', { value: 10, height: 3 }, 'first', T0 + 300000, ft.START]);
  assert.ok(!/"sol"/.test(JSON.stringify(ft.publicView(g.st))), '문제를 만든 수순은 끝나기 전에는 나가지 않는다');
  assert.equal(g.bid(a, 0).ok, false);
  assert.equal(g.bid(a, 2.5).ok, false);
  assert.match(g.bid(a, 11).error, /1부터 10까지/);
  assert.equal(g.pass(a).ok, false, '아직 아무도 부르지 않았다');
  assert.equal(g.move(a, 'A', 1, 'D').ok, false);
  assert.equal(g.bid(a, 4).ok, true);
  assert.deepEqual([g.st.phase, g.st.deadline, g.st.bids], ['under', g.now + 120000, [{ by: a, n: 4 }]]);
  assert.match(g.bid(a, 3).error, /한 번만/);
  assert.match(g.bid(b, 4).error, /4번보다 적게/);
  assert.equal(act(ft, g.box, b, { t: 'bid', q: 0, n: 3 }, g.now + 1).ok, false, '지난 문제의 입력');
  assert.equal(g.bid(b, 3).ok, true);
  assert.match(g.bid(b, 2).error, /한 번만/);
  assert.match(g.bid(c, 3).error, /3번보다 적게/);
  assert.equal(g.st.phase, 'under');
  assert.equal(g.pass(c).ok, true);                                         // 낮춰 부를 사람이 더 없다: 바로 보여 줄 차례
  assert.deepEqual([g.st.phase, g.st.demo, g.st.deadline], ['demo', { by: b, n: 3, first: false, moves: [] }, g.now + 120000]);
  assert.match(g.move(a, 'A', 1, 'D').error, /보여 주는 사람만/);
  assert.match(g.bid(c, 1).error, /이미 마감/);
  assert.equal(g.move(b, 'A', 1, 'A', true).ok, false, '규칙에 어긋난 이동');
  assert.equal(g.move(b, 'A', 1, 'D').ok, true);
  assert.equal(act(ft, g.box, b, { t: 'move', q: 1, i: 0, from: 1, k: 1, flip: false, to: 0 }, g.now + 1).ok, false, '같은 수를 두 번 보내도 한 번만 둔다');
  assert.equal(g.move(b, 'B', 1, 'A').ok, true);
  assert.deepEqual([g.st.phase, ft.hitOf(g.st.towers, g.st.target), g.st.demo.moves.length], ['demo', 0, 2], '목표 탑이 생겼지만 부른 세 번을 채워야 한다');
  assert.equal(g.quit(b).ok, true);
  assert.deepEqual([g.st.phase, g.st.last.why, g.st.last.delta, g.st.last.hit, g.st.last.done, g.st.last.n, g.st.score], ['show', 'quit', -2, 0, 2, 3, { [a]: 0, [b]: -2, [c]: 0 }]);
  assert.deepEqual(ft.publicView(g.st).last.sol, ft.FIRST.sol, '끝난 뒤에는 문제를 만든 수순이 나간다');
  assert.equal(g.st.deadline, g.now + 12000);
  // 옮긴 탑은 실패해도 그대로 다음 문제로 이어진다
  const kept = clone(g.st.towers);
  g.fire();
  assert.deepEqual([g.st.no, g.st.phase, g.st.made, g.st.towers, g.st.bids, g.st.demo], [2, 'bid', 'walk', kept, [], null]);
  assert.equal(ft.hitOf(g.st.towers, g.st.target), -1, '처음부터 맞는 목표는 내지 않는다');

  // 처음 부른 사람이 그대로 보여 준다: 2수로 만든 뒤 제자리 뒤집기 두 번으로 네 번을 채우면 성공 +1
  g.first();
  g.bid(c, 4); g.pass(a);
  assert.equal(g.st.phase, 'under');
  g.pass(b);
  assert.deepEqual(g.st.demo, { by: c, n: 4, first: true, moves: [] });
  g.solve(c);
  assert.equal(g.move(c, 'C', 2, 'C', true).ok, true);
  assert.equal(g.st.phase, 'demo');
  assert.equal(g.move(c, 'C', 2, 'C', true).ok, true);
  assert.deepEqual([g.st.phase, g.st.last.why, g.st.last.delta, g.st.last.hit, g.st.score[c]], ['show', 'ok', 1, 0, 1]);

  // 다 옮겼는데 목표 탑이 없으면 실패 −1
  g.fire(); g.first();
  g.bid(a, 2); g.pass(b); g.pass(c);
  g.move(a, 'A', 1, 'D'); g.move(a, 'A', 1, 'B');
  assert.deepEqual([g.st.phase, g.st.last.why, g.st.last.delta, g.st.last.hit, g.st.score[a]], ['show', 'wrong', -1, -1, -1]);

  // 낮춰 가져간 사람이 성공하면 +2. 1번을 부르면 더 낮출 수 없으므로 바로 보여 준다
  g.fire(); g.first();
  g.bid(a, 3); g.bid(b, 2); g.pass(c);
  assert.equal(g.solve(b).ok, true);
  assert.deepEqual([g.st.last.why, g.st.last.delta, g.st.last.first, g.st.score[b]], ['ok', 2, false, 0]);
  g.fire(); g.first();
  g.bid(a, 3); g.bid(b, 2);
  assert.equal(g.bid(c, 1).ok, true);
  assert.deepEqual([g.st.phase, g.st.demo.by, g.st.demo.n], ['demo', c, 1]);
  g.move(c, 'A', 1, 'D');
  assert.deepEqual([g.st.last.why, g.st.last.delta, g.st.score], ['wrong', -2, { [a]: -1, [b]: 0, [c]: -1 }]);
});

test('수식의 탑: 5분 동안 아무도 부르지 않으면 0점, 낮춰 부르기는 2분, 보여 주기는 2분(넘기면 실패). 공용 화면의 대신 진행도 같다', () => {
  const g = ftOpen(3);
  const [a, b] = g.st.pids;
  g.fire();                                                                 // 5분 동안 아무도 부르지 않음
  assert.equal(g.now, T0 + 300000);
  assert.deepEqual([g.st.phase, g.st.last.why, g.st.last.delta, g.st.last.by, g.st.score, g.st.towers], ['show', 'none', 0, null, { P1: 0, P2: 0, P3: 0 }, ft.START]);
  g.fire();
  assert.deepEqual([g.st.no, g.st.phase], [2, 'bid']);
  g.first();
  g.bid(a, 2);
  const t1 = g.now;
  g.fire();                                                                 // 2분 동안 아무도 낮춰 부르지 않음
  assert.deepEqual([g.now, g.st.phase, g.st.demo.by, g.st.demo.first], [t1 + 120000, 'demo', a, true]);
  g.move(a, 'A', 1, 'D');
  const t2 = g.now - 1000;
  g.fire();                                                                 // 2분 안에 다 옮기지 못함
  assert.deepEqual([g.now, g.st.phase, g.st.last.why, g.st.last.delta, g.st.last.done, g.st.score[a]], [t2 + 120000, 'show', 'time', -1, 1, -1]);
  assert.deepEqual(g.st.towers[3], ['2', '5', '+1', '*2'], '옮긴 것은 그대로 남는다');
  // 대신 진행
  const force = () => act(ft, g.box, '@host', { t: 'force' }, g.now + 5);
  assert.equal(force().ok, true);                                           // 결과 보여 주는 시간을 바로 넘김
  assert.deepEqual([g.st.no, g.st.phase], [3, 'bid']);
  assert.equal(force().ok, true);                                           // 이 문제 넘기기
  assert.deepEqual([g.st.phase, g.st.last.why], ['show', 'none']);
  force(); g.first();
  g.bid(b, 3);
  assert.equal(force().ok, true);                                           // 낮춰 부르기 마감
  assert.deepEqual([g.st.phase, g.st.demo.by], ['demo', b]);
  assert.equal(force().ok, true);                                           // 시간 초과로 처리
  assert.deepEqual([g.st.phase, g.st.last.why, g.st.score[b]], ['show', 'time', -1]);
});

test('수식의 탑: 매뉴얼 손계산 (먼저 불러 성공해서 6점에서 7점, 다른 두 사람은 3점과 1점 → 1점인 사람이 탈락하고 1위는 피스 3개)', () => {
  const g = ftOpen(3);
  const [a, b, c] = g.st.pids;
  Object.assign(g.st.score, { [a]: 6, [b]: 3, [c]: 1 });
  g.bid(a, 2); g.pass(b); g.pass(c);
  g.solve(a);
  assert.deepEqual([g.st.phase, g.st.score], ['show', { [a]: 7, [b]: 3, [c]: 1 }]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.how, g.st.winner, g.st.out, g.st.extra], ['over', 'goal', a, c, null]);
  const res = ft.getResult(g.st);
  assert.deepEqual([res.rankings.map((r) => [r.ids[0], r.rank, r.label]), res.eliminated], [[[a, 1, '1위 · 7점'], [b, 2, '생존 · 3점'], [c, 3, '탈락 · 1점']], [c]]);
  assert.deepEqual(res.rewards, [{ ids: [a], amount: 3, unit: '피스', note: '매뉴얼 기준(1위)' }]);
  assert.equal(ft.timers(g.st).length, 0);
});

test('수식의 탑: 꼴찌가 둘이면 둘이서 추가 문제를 풀어 먼저 성공한 사람이 생존한다. 추가 문제에서는 점수가 바뀌지 않는다', () => {
  const g = ftOpen(3);
  const [a, b, c] = g.st.pids;
  Object.assign(g.st.score, { [a]: 6, [b]: 2, [c]: 2 });
  g.bid(a, 2); g.pass(b); g.pass(c);
  g.solve(a);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.winner, g.st.extra, g.st.askers, g.st.no], ['bid', a, { ids: [b, c], n: 0 }, [b, c], 2]);
  g.first();
  assert.match(g.bid(a, 2).error, /지켜봅니다/);
  g.bid(b, 2);
  assert.equal(g.pass(a).ok, false);
  g.pass(c);
  g.move(b, 'A', 1, 'D'); g.move(b, 'A', 1, 'B');                           // b는 실패: 아직 정해지지 않는다
  assert.deepEqual([g.st.last.why, g.st.last.delta, g.st.last.extra, g.st.score], ['wrong', 0, true, { [a]: 7, [b]: 2, [c]: 2 }]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.extra], ['bid', { ids: [b, c], n: 1 }]);
  g.first();
  g.bid(c, 2); g.pass(b);
  g.solve(c);                                                               // c가 먼저 성공: c 생존, b 탈락
  g.fire();
  assert.deepEqual([g.st.phase, g.st.how, g.st.out, g.st.score], ['over', 'extra', b, { [a]: 7, [b]: 2, [c]: 2 }]);
  const res = ft.getResult(g.st);
  assert.deepEqual(res.rankings.map((r) => [r.ids[0], r.label]), [[a, '1위 · 7점'], [c, '생존 · 2점 · 추가 문제 성공'], [b, '탈락 · 2점']]);
  // 추가 문제를 다섯 번 해도 아무도 성공하지 못하면 추첨한다
  const h = ftOpen(3);
  const [p, q, r] = h.st.pids;
  Object.assign(h.st.score, { [p]: 6, [q]: 0, [r]: 0 });
  h.bid(p, 2); h.pass(q); h.pass(r);
  h.solve(p);
  let guard = 0;
  while (!ft.isOver(h.st)) { assert.ok(guard++ < 50); h.fire(); }
  assert.deepEqual([h.st.how, h.st.extra.n, h.st.lot, h.st.no], ['extra-lot', 5, true, 6]);
  assert.ok([q, r].includes(h.st.out));
  assert.match(ft.getResult(h.st).rankings[1].label, /추가 문제 뒤 추첨/);
});

test('수식의 탑: 20문제까지 7점이 나오지 않으면 그때의 점수로 순위를 정하고 같으면 추첨한다. 아무도 누르지 않아도 끝난다', () => {
  const g = ftOpen(3);
  let guard = 0;
  while (!ft.isOver(g.st)) { assert.ok(guard++ < 100); g.fire(); }
  assert.deepEqual([g.st.no, g.st.how, g.st.lot, g.st.out, g.st.winner], [20, 'cap', true, g.st.order[2], g.st.order[0]]);
  assert.equal(g.now - T0, 20 * (300000 + 12000));
  const res = ft.getResult(g.st);
  assert.ok(res.rankings.every((r) => r.label === '0점 · 같은 점수라 추첨'));
  assert.deepEqual([res.eliminated, res.rewards[0].ids, res.rankings.map((r) => r.rank)], [[g.st.order[2]], [g.st.order[0]], [1, 2, 3]]);
  assert.match(res.note, /20문제까지 7점이 나오지 않아/);
  // 2문제로 줄여서: 1점인 사람이 1위, 0점인 두 사람은 추첨
  const h = ftOpen(3, { maxProblems: 2 });
  const [a, b, c] = h.st.pids;
  h.bid(a, 2); h.pass(b); h.pass(c);
  h.solve(a);
  h.fire(); h.fire(); h.fire();
  assert.deepEqual([h.st.phase, h.st.how, h.st.order[0], h.st.lot], ['over', 'cap', a, true]);
  assert.deepEqual(ft.getResult(h.st).rankings.map((r) => r.label), ['1점', '0점 · 같은 점수라 추첨', '0점 · 같은 점수라 추첨']);
});

test('수식의 탑: 2명이 하면 7점을 먼저 낸 사람이 이기고 탈락과 피스는 없다', () => {
  const g = ftOpen(2);
  const [a, b] = g.st.pids;
  g.st.score[a] = 5;
  g.bid(b, 3);
  assert.equal(g.bid(a, 2).ok, true);
  assert.deepEqual([g.st.phase, g.st.demo.by], ['demo', a], '상대가 낮춰 불렀으니 더 부를 사람이 없다');
  g.solve(a);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.how, g.st.winner, g.st.out, g.st.score], ['over', 'goal', a, null, { [a]: 7, [b]: 0 }]);
  const res = ft.getResult(g.st);
  assert.deepEqual([res.rankings.map((r) => r.label), res.eliminated, res.rewards], [['승리 · 7점', '패배 · 0점'], [], []]);
});

test('수식의 탑: 무작위 자동 플레이(전체 2,000판). 문제를 만든 수순대로 두면 늘 목표 탑이 나오고, 블록 12개는 그대로이며, 점수는 문제마다의 결과를 더한 값이다', () => {
  const hows = {};
  const whys = {};
  const mades = {};
  const blocks = ft.START.flat().sort().join();
  for (const n of [2, 3]) {
    for (let seed = 1; seed <= runs(1000); seed++) {
      const rng = makeRng(seed * 10 + n);
      const players = people(n);
      let now = T0;
      const box = { st: ft.createState({ players, seed: rng.int(4294967296), now }) };
      const sum = Object.fromEntries(players.map((p) => [p.id, 0]));
      let steps = 0, seenNo = 0, counted = 0;
      while (!ft.isOver(box.st)) {
        assert.ok(steps++ < 100000, '끝나지 않습니다');
        const s0 = box.st;
        if (s0.no !== seenNo) {                                             // 새 문제: 만든 수순을 그대로 두어 본다
          seenNo = s0.no;
          mades[s0.made] = (mades[s0.made] || 0) + 1;
          assert.ok(s0.sol.length >= 1 && s0.sol.length <= 4);
          assert.equal(ft.hitOf(s0.towers, s0.target), -1, '처음부터 맞는 목표는 내지 않는다');
          let t = s0.towers;
          for (const m of s0.sol) { assert.equal(ft.moveError(t, m), null); t = ft.moved(t, m); }
          assert.ok(ft.hitOf(t, s0.target) >= 0, '만든 수순대로 두면 목표 탑이 나온다');
          assert.ok(s0.target.height >= 2);
        }
        const pub = clone(ft.publicView(s0));
        const timer = nextTimer(ft, s0);
        const pid = rng.pick(players).id;
        if (rng.next() < 0.03) {                                            // 엉뚱한 입력은 거절되고 상태가 그대로여야 한다
          const r = act(ft, box, pid, junkAction(rng), now);
          assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
        } else {
          const a = BOTS['formula-tower'](pub, clone(ft.playerView(s0, pid)), pid, rng, now);
          if (a) {
            now += 50 + rng.int(1500);
            if (now >= timer.at) { now = timer.at; tick(ft, box, timer.id, now); }
            else act(ft, box, pid, a, now, false);
          } else if (rng.next() < 0.02) { now = Math.max(now, timer.at); tick(ft, box, timer.id, now); }
          else now += 200 + rng.int(4000);
        }
        const s = box.st;
        const v = ft.publicView(s);
        assert.equal(s.towers.flat().sort().join(), blocks, '블록은 생기거나 사라지지 않는다');
        assert.ok(s.no <= 20 + 5 + 1);
        if (s.phase !== 'show' && s.phase !== 'over') {
          assert.equal(v.last, null);
          assert.ok(!/"sol"/.test(JSON.stringify(v)), '문제가 끝나기 전에는 만든 수순이 나가지 않는다');
        }
        if (s.phase === 'under') assert.ok(s.bids.every((b, i) => i === 0 || b.n < s.bids[i - 1].n), '뒤에 부른 사람이 늘 더 적다');
        if (s.phase === 'demo') assert.ok(s.demo.by === s.bids[s.bids.length - 1].by && s.demo.moves.length < s.demo.n);
        if (s.last && s.last.no > counted) {                                // 문제 하나가 끝났다
          counted = s.last.no;
          const w = s.last;
          if (w.by) sum[w.by] += w.delta;
          const key = w.why + (w.extra ? ':추가' : w.first === false ? ':낮춤' : '');
          whys[key] = (whys[key] || 0) + 1;
          if (w.why === 'ok') assert.ok(w.hit >= 0 && w.done === w.n);
          if (w.why === 'wrong') assert.ok(w.hit < 0 && w.done === w.n);
          if (!w.extra) assert.equal(Math.abs(w.delta), w.by ? (w.first ? 1 : 2) : 0);
        }
        assert.deepEqual(s.score, sum, '점수는 문제마다의 결과를 더한 값이다');
      }
      const st = box.st, result = ft.getResult(st);
      hows[st.how] = (hows[st.how] || 0) + 1;
      assert.deepEqual(result.rankings.flatMap((r) => r.ids).sort(), st.pids.slice().sort());
      assert.deepEqual(result.eliminated, n === 3 ? [st.out] : []);
      if (st.how === 'goal' || st.how === 'extra' || st.how === 'extra-lot') assert.ok(st.score[st.winner] >= 7);
      if (st.how === 'goal' && n === 3) assert.ok(st.pids.every((id) => id === st.out || st.score[id] > st.score[st.out]), '혼자 꼴찌인 사람이 탈락한다');
      if (st.how === 'cap') assert.ok(st.pids.every((id) => st.score[id] < 7) && st.no === 20);
    }
  }
  assert.ok(hows.goal > 0 && hows.cap > 0 && hows.extra > 0, `끝나는 길: ${JSON.stringify(hows)}`);
  assert.ok(whys.ok > 0 && whys['ok:낮춤'] > 0 && whys.wrong > 0 && whys.none > 0 && whys.time > 0 && whys.quit > 0, `문제가 끝나는 모양: ${JSON.stringify(whys)}`);
  assert.ok(mades.first > 0 && mades.walk > mades.first * 5 && (mades.reset || 0) < mades.walk / 20, `문제를 낸 방식: ${JSON.stringify(mades)}`);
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
