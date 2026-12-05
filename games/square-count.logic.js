// 네모 세기 (매뉴얼 01) 규칙.
// 합이 목표 숫자가 되는 직사각형의 총개수를 먼저 맞히는 게임. 첫 정답에 문제를 닫는다.
// 결정 사항 반영: 숫자 입력 제출, 오답은 30초 잠금, 정답 2회면 통과, 통과 단위가 절반(홀수면 올림)이면 종료, 통과 순서가 순위.

import { BOARDS } from './square-count.boards.js';
import { makeQuestion, planFor } from './square-count.gen.js';
import { rngOf } from '../core/rng.js';
import { ceilHalf } from '../core/util.js';

export const meta = {
  id: 'square-count', name: '네모 세기', kind: 'main', source: '매뉴얼 01',
  minPlayers: 2, maxPlayers: 20, parity: 'any', needsOrder: true,
  summary: '숫자판에서 합이 목표 숫자가 되는 직사각형을 빠짐없이 세어 총개수를 가장 먼저 맞히세요.',
  rules: [
    '숫자판과 목표 숫자가 동시에 공개되고 문제마다 5분이 주어집니다.',
    '한 칸, 정사각형, 서로 겹치는 직사각형도 경계가 다르면 각각 셉니다. 빈칸은 0입니다.',
    '문제는 매번 새로 만들어집니다. 3×3 판에서 시작해 뒤로 갈수록 커지고, 사이사이 계단 모양 덩어리 세 개로 된 큰 판이 나옵니다. 칸이 없는 곳을 지나는 직사각형은 세지 않습니다. 목표 숫자가 0이면 빈칸으로만 된 직사각형을 셉니다.',
    '총개수를 숫자로 입력해 제출합니다. 가장 먼저 맞힌 쪽이 정답 1회를 얻고 그 문제는 닫힙니다.',
    '틀리면 30초 동안 다시 낼 수 없습니다.',
    '정답 2회를 얻으면 통과합니다. 참가 단위의 절반(홀수면 올림)이 통과하면 끝나고, 통과한 순서가 순위입니다.',
    '문제는 모두 24개입니다. 24문제를 다 쓰고도 통과 자리가 남으면 한 문제를 맞힌 쪽이 빨리 맞힌 순서로 그 자리를 채웁니다. 한 문제도 못 맞힌 쪽은 통과하지 못합니다.',
  ],
};

// gapMs: 문제 사이 시간(결과 공개 + 카운트다운). countMs: 그 가운데 마지막 카운트다운(3, 2, 1) 시간. 첫 문제 앞에는 카운트다운만 한다.
// source: 'gen'이면 문제를 매번 새로 만들고(square-count.gen.js), 'manual'이면 매뉴얼 부록 판을 1번부터 순서대로 낸다.
// ramp: 판 크기 단계가 끝나는 문제 번호 목록. bigEvery: 몇 번째 문제마다 큰 판을 낼지(0이면 큰 판 없음).
//       둘 다 비워 두면 인원에 맞춰 정한다(square-count.gen.js의 planFor). 인원이 적으면 단계가 짧아져 큰 판까지 빨리 간다.
// bigStyle: 큰 판의 모양. 'chunks'는 계단 모양 덩어리 세 개, 'rect'는 네모난 판.
const DEFAULTS = { qMs: 300000, lockMs: 30000, need: 2, gapMs: 7000, countMs: 3000, mainCount: 24, passCount: null, source: 'gen', ramp: null, bigEvery: null, bigStyle: 'chunks' };

/** 규칙 안내에 보여 줄 예시 문제(매뉴얼 부록 1번 판). 본게임에는 나오지 않는다. */
export const EXAMPLE = { grid: BOARDS[0].grid, target: BOARDS[0].target };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

/**
 * 합이 목표와 같은 직사각형을 전부 찾는다. [왼쪽 위, 오른쪽 아래] 좌표 쌍 목록. 열은 A부터, 행은 1부터.
 * 칸 값이 null이면 판 밖(칸이 없는 곳)이다. 판 밖을 하나라도 포함하는 직사각형은 세지 않는다.
 */
export function solve(grid, target) {
  const R = grid.length, C = grid[0].length;
  const found = [];
  for (let r1 = 0; r1 < R; r1++) for (let c1 = 0; c1 < C; c1++) {
    for (let r2 = r1; r2 < R; r2++) for (let c2 = c1; c2 < C; c2++) {
      let sum = 0, onBoard = true;
      for (let r = r1; r <= r2 && onBoard; r++) for (let c = c1; c <= c2; c++) {
        if (grid[r][c] === null) { onBoard = false; break; }
        sum += grid[r][c];
      }
      if (onBoard && sum === target) found.push([cell(r1, c1), cell(r2, c2)]);
    }
  }
  return found;
}
const cell = (r, c) => String.fromCharCode(65 + c) + (r + 1);

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
  const groups = Array.isArray(cfg.units) && cfg.units.length ? cfg.units : players.map((p) => [p.id]);
  const units = groups.map((members, i) => ({ id: 'u' + (i + 1), members, name: members.map((id) => names[id]).join('·') }));
  const goal = cfg.passCount || ceilHalf(units.length);
  const plan = planFor(goal * cfg.need);              // 게임이 끝나는 데 필요한 최소 문제 수에 맞춘 출제 계획
  const st = {
    cfg: {
      qMs: cfg.qMs, lockMs: cfg.lockMs, need: cfg.need, gapMs: cfg.gapMs, countMs: Math.min(cfg.countMs, cfg.gapMs),
      source: cfg.source === 'manual' ? 'manual' : 'gen',
      ramp: Array.isArray(cfg.ramp) ? cfg.ramp : plan.ramp,
      bigEvery: Number.isInteger(cfg.bigEvery) ? cfg.bigEvery : plan.bigEvery,
      bigStyle: cfg.bigStyle === 'rect' ? 'rect' : 'chunks',
      mainCount: cfg.source === 'manual' ? Math.min(cfg.mainCount, BOARDS.length) : cfg.mainCount,
    },
    units, who: Object.fromEntries(units.flatMap((u) => u.members.map((id) => [id, u.id]))),
    goal,
    qi: -1, q: null, phase: 'gap', gapUntil: null,
    score: Object.fromEntries(units.map((u) => [u.id, 0])),
    tsum: Object.fromEntries(units.map((u) => [u.id, 0])),
    passed: [], fills: [], lock: {}, tries: {}, last: null, rng: seed >>> 0,
  };
  st.gapUntil = now + st.cfg.countMs;                 // 첫 문제 앞: 3, 2, 1 카운트다운
  return st;
}

function openNext(st, now) {
  st.qi++;
  st.lock = {};
  if (st.qi >= st.cfg.mainCount) return finishByExhaustion(st);
  const board = st.cfg.source === 'manual' ? BOARDS[st.qi]
    : makeQuestion(rngOf(st), st.qi + 1, { ramp: st.cfg.ramp || undefined, bigEvery: st.cfg.bigEvery ?? undefined, bigStyle: st.cfg.bigStyle || 'rect' });   // 예전 판에서 저장된 방은 예전 방식으로 이어 간다
  const rects = solve(board.grid, board.target);
  st.q = { n: board.n, grid: board.grid, target: board.target, openAt: now, deadline: now + st.cfg.qMs, answer: rects.length, rects };
  st.phase = 'q';
  st.gapUntil = null;
}

function closeQuestion(st, now, winner, by) {
  const q = st.q;
  st.last = { qi: st.qi, n: q.n, grid: q.grid, target: q.target, answer: q.answer, rects: q.rects, winner, by, ms: winner ? now - q.openAt : null };
  st.q = null;
  if (st.passed.length >= st.goal) { st.phase = 'over'; return; }
  st.phase = 'gap';
  st.gapUntil = now + st.cfg.gapMs;
}

/**
 * 문제를 다 쓰면 통과가 확정된 쪽은 그대로 두고, 남은 자리를 정답 수, 누적 정답 시간(짧은 쪽), 추첨 순으로 채운다(매뉴얼).
 * 다만 한 문제도 못 맞힌 쪽은 채우지 않는다(사용자 결정 12/05). 그래서 통과 인원이 정원보다 적게 끝날 수 있다.
 */
function finishByExhaustion(st) {
  const rng = rngOf(st);
  const left = st.units.filter((u) => !st.passed.includes(u.id) && st.score[u.id] > 0).map((u) => ({ id: u.id, score: st.score[u.id], time: st.tsum[u.id], lot: rng.next() }));
  left.sort((a, b) => b.score - a.score || a.time - b.time || a.lot - b.lot);
  st.fills = left.slice(0, Math.max(0, st.goal - st.passed.length)).map((x) => x.id);
  st.q = null;
  st.phase = 'over';
}

export function applyAction(st, pid, a, ctx) {
  if (a.t === 'force') {
    if (st.phase !== 'gap') return fail('지금은 대신 진행할 일이 없습니다');
    openNext(st, ctx.now);
    return ok();
  }
  if (a.t !== 'answer') return fail('알 수 없는 입력입니다');
  const unit = st.who[pid];
  if (!unit) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase !== 'q') return fail('지금은 답을 낼 수 없습니다');
  if (a.q !== st.qi) return fail('지난 문제에 낸 답입니다');
  if (st.passed.includes(unit)) return fail('이미 통과했습니다');
  if (ctx.now >= st.q.deadline) return fail('제한시간이 끝났습니다');
  if ((st.lock[unit] || 0) > ctx.now) return fail(`오답 잠금 중입니다 (${Math.ceil((st.lock[unit] - ctx.now) / 1000)}초 남음)`);
  if (!Number.isInteger(a.n) || a.n < 0 || a.n > 9999) return fail('0 이상의 정수를 입력해 주세요');

  if (a.n !== st.q.answer) {
    st.lock[unit] = ctx.now + st.cfg.lockMs;
    st.tries[pid] = { qi: st.qi, n: a.n, ok: false };
    return ok(`오답입니다. ${Math.round(st.cfg.lockMs / 1000)}초 뒤에 다시 낼 수 있습니다`);
  }
  st.tries[pid] = { qi: st.qi, n: a.n, ok: true };
  st.score[unit]++;
  st.tsum[unit] += ctx.now - st.q.openAt;
  if (st.score[unit] >= st.cfg.need) st.passed.push(unit);
  closeQuestion(st, ctx.now, unit, pid);
  return ok('정답입니다');
}

export function timers(st) {
  if (st.phase === 'q') return [{ id: 'q' + st.qi, at: st.q.deadline }];
  if (st.phase === 'gap') return [{ id: 'gap' + st.qi, at: st.gapUntil }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'q' && id === 'q' + st.qi) closeQuestion(st, ctx.now, null, null);   // 5분 안에 정답 없음: 득점 없이 닫는다
  else if (st.phase === 'gap' && id === 'gap' + st.qi) openNext(st, ctx.now);
}

export function shiftTime(st, ms) {
  if (st.q) { st.q.openAt += ms; st.q.deadline += ms; }
  if (st.gapUntil) st.gapUntil += ms;
  for (const k of Object.keys(st.lock)) st.lock[k] += ms;
}

export function publicView(st) {
  return {
    phase: st.phase, qNo: st.qi + 1, total: st.cfg.mainCount, goal: st.goal, need: st.cfg.need,
    q: st.q && { n: st.q.n, grid: st.q.grid, target: st.q.target, deadline: st.q.deadline },   // 정답은 넣지 않는다
    gapUntil: st.gapUntil, countMs: st.cfg.countMs,
    units: st.units.map((u) => ({ id: u.id, name: u.name, members: u.members, score: st.score[u.id], pass: st.passed.indexOf(u.id) + 1, fill: st.fills.indexOf(u.id) + 1 })),
    locks: st.lock,
    last: st.last,
  };
}

export function playerView(st, pid) {
  const unit = st.who[pid];
  return { unit, lockUntil: st.lock[unit] || 0, passed: st.passed.includes(unit), lastTry: st.tries[pid] || null };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const unit = (id) => st.units.find((u) => u.id === id);
  const rankings = st.passed.map((id, i) => ({ ids: unit(id).members, name: unit(id).name, rank: i + 1, label: `${i + 1}번째 통과` }));
  st.fills.forEach((id, i) => rankings.push({ ids: unit(id).members, name: unit(id).name, rank: st.passed.length + i + 1, label: `문제 소진 뒤 채움 (정답 ${st.score[id]}회)` }));
  const done = new Set([...st.passed, ...st.fills]);
  const unranked = st.units.filter((u) => !done.has(u.id)).map((u) => ({ ids: u.members, name: u.name, label: `미통과 (정답 ${st.score[u.id]}회)` }));
  return { rankings, unranked, eliminated: [], rewards: [], note: '통과한 순서가 순위입니다. 미통과끼리의 순위와 보상은 정해지지 않았습니다.' };
}
