// 수식의 탑 (매뉴얼 07) 규칙.
// 받침 네 개(A~D)에 블록 12개가 쌓여 있다. 맨 위가 숫자, 그 아래가 모두 연산 블록인 탑은 위에서부터 읽어 값을 낸다(곱셈 먼저).
// 문제마다 목표 값과 층수가 나온다. 몇 번 옮겨서 만들지 가장 먼저 부른 사람이 있으면, 다른 사람이 한 번씩 더 적은 횟수를 부를 수 있고,
// 가장 적게 부른 사람이 딱 그 횟수만큼 옮겨서 보여 준다. 먼저 부른 사람은 성공 +1·실패 −1, 낮춰 가져간 사람은 +2·−2. 7점이 나오면 꼴찌가 탈락한다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'formula-tower', name: '수식의 탑', kind: 'prison', source: '매뉴얼 07',
  minPlayers: 2, maxPlayers: 3, parity: 'any', needsOrder: true,
  summary: '목표 탑을 몇 번 만에 만들 수 있는지 가장 먼저 부르고, 딱 그 횟수로 옮겨 보여 줍니다.',
  rules: [
    '받침 네 곳에 숫자 블록과 연산 블록이 쌓여 있습니다. 탑은 위에서부터 읽고 곱셈을 먼저 계산합니다.',
    '문제마다 목표 값과 층수가 나옵니다. 몇 번 옮기면 되는지 가장 먼저 부른 사람이 도전합니다.',
    '한 번 옮기기는 탑 위쪽 블록 묶음을 다른 받침에 얹는 것입니다. 뒤집어 얹어도 됩니다.',
    '다른 사람은 2분 안에 더 적은 횟수를 불러 도전을 가져갈 수 있습니다.',
    '딱 그 횟수로 만들면 +1점, 실패하면 −1점입니다. 낮춰 가져간 사람은 +2점, −2점입니다.',
    '누군가 7점이 되면 끝나고 꼴찌가 탈락합니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '받침 A~D에 블록 12개가 있습니다. 맨 위가 숫자이고 그 아래가 모두 연산 블록인 탑만 값을 가집니다. 위에서부터 읽고 곱셈을 먼저 합니다.',
    '문제마다 목표 값과 층수가 나옵니다. 그 탑을 몇 번 옮겨 만들 수 있는지 5분 안에 가장 먼저 부릅니다. 아무도 안 부르면 0점입니다.',
    '한 번 옮기기: 한 탑의 맨 위부터 원하는 개수를 한 묶음으로 다른 받침에 얹습니다. 뒤집어 얹어도 되고, 두 개 이상을 제자리에서 뒤집어도 한 번입니다.',
    '누가 부르면 2분 동안 다른 사람이 한 번씩 더 적게 부를 수 있습니다. 가장 적게 부른 사람이 2분 안에 딱 그 횟수만큼 옮겨 보여 줍니다(더 적게 옮겨도 실패).',
    '처음 부른 사람은 성공 +1점, 실패 −1점. 낮춰 가져간 사람은 +2점, −2점. 옮긴 탑은 다음 문제로 이어집니다.',
    '7점이 나오면 혼자 꼴찌인 사람이 탈락하고 1위가 피스 3개를 받습니다. 꼴찌가 둘이면 둘이서 추가 문제를 풀어 먼저 성공한 사람이 생존합니다.',
    '20문제까지 7점이 없으면 그때 점수로 순위를 정합니다(같으면 추첨). 2명이면 7점을 먼저 낸 사람이 이기고 탈락은 없습니다.',
  ],
};

// bidMs: 첫 사람이 부를 때까지(매뉴얼 5분). underMs: 낮춰 부르는 시간(매뉴얼 2분). demoMs: 보여 주는 시간(매뉴얼 2분). showMs: 결과를 보여 주는 시간.
// goal: 끝나는 점수(매뉴얼 7점). maxProblems: 문제 수 한도(매뉴얼 20문제). maxBid: 부를 수 있는 가장 큰 횟수(매뉴얼에 없어 정한 값).
// extraMax: 꼴찌를 가리는 추가 문제 수 한도(매뉴얼에 없어 정한 값. 넘으면 추첨). pieces: 3명일 때 1위가 받는 피스(매뉴얼 3개).
const DEFAULTS = { bidMs: 300000, underMs: 120000, demoMs: 120000, showMs: 12000, goal: 7, maxProblems: 20, maxBid: 10, extraMax: 5, pieces: 3 };
/** 문제를 낼 때 한 번의 시도에서 아무렇게나 옮겨 보는 횟수(제가 정한 값). */
const WALKS = 40;
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export const BASES = ['A', 'B', 'C', 'D'];
/** 처음 놓는 모양(매뉴얼 부록). 탑마다 맨 위가 앞이다. 연산 블록은 +3, -1, *2처럼 적는다. */
export const START = [['2', '+3', '*2'], ['4', '-1', '+2'], ['3', '*3', '-2'], ['5', '+1', '*2']];
/** 첫 문제(매뉴얼 부록): 값 10, 3층. A의 맨 위 2를 D로, B의 맨 위 4를 A로 옮기면 A가 4, +3, ×2 = 10이 된다. */
export const FIRST = { value: 10, height: 3, sol: [{ from: 0, k: 1, flip: false, to: 3 }, { from: 1, k: 1, flip: false, to: 0 }] };

const isNum = (b) => /^\d+$/.test(b);
/** 블록을 화면에 적는 글자로(× −). */
export const blockText = (b) => b.replace('*', '×').replace('-', '−');

/** 탑의 값. 맨 위가 숫자이고 그 아래가 모두 연산 블록(한 개 이상)일 때만 값이 있다. 아니면 null. 곱셈을 먼저 계산한다. */
export function valueOf(tower) {
  if (tower.length < 2 || !isNum(tower[0]) || tower.slice(1).some(isNum)) return null;
  let sum = 0, term = Number(tower[0]);
  for (const b of tower.slice(1)) {
    const n = Number(b.slice(1));
    if (b[0] === '*') term *= n;
    else { sum += term; term = b[0] === '+' ? n : -n; }
  }
  return sum + term;
}

/** 목표 값과 층수가 모두 맞는 탑의 번호. 없으면 -1. 어느 받침이든 된다. */
export const hitOf = (towers, target) => towers.findIndex((t) => t.length === target.height && valueOf(t) === target.value);

/** 한 번의 이동이 규칙에 맞는지. from 탑의 맨 위 k개를 한 묶음으로 들어 to 받침에 얹는다(flip이면 뒤집어서). 제자리(to가 from과 같음)는 두 개 이상을 뒤집어 순서가 바뀔 때만 된다. */
export function moveError(towers, m) {
  if (!m || ![m.from, m.to].every((i) => Number.isInteger(i) && i >= 0 && i < towers.length)) return '받침을 골라 주세요';
  if (!Number.isInteger(m.k) || m.k < 1 || m.k > towers[m.from].length) return '옮길 블록을 골라 주세요';
  if (typeof m.flip !== 'boolean') return '뒤집을지 정해 주세요';
  if (m.to !== m.from) return null;
  if (!m.flip || m.k < 2) return '제자리에서는 두 개 이상을 뒤집을 때만 한 번으로 칩니다';
  const bundle = towers[m.from].slice(0, m.k);
  return bundle.join() === bundle.slice().reverse().join() ? '뒤집어도 순서가 그대로입니다' : null;
}

/** 이동을 적용한 새 탑 모양(넘겨받은 것은 고치지 않는다). */
export function moved(towers, m) {
  const next = towers.map((t) => t.slice());
  const bundle = next[m.from].splice(0, m.k);
  if (m.flip) bundle.reverse();
  next[m.to].unshift(...bundle);
  return next;
}

/** 지금 둘 수 있는 모든 이동. 한 개짜리 묶음은 뒤집어도 같으므로 뒤집지 않은 것만 넣는다. */
export function allMoves(towers) {
  const out = [];
  towers.forEach((t, from) => {
    for (let k = 1; k <= t.length; k++) {
      for (let to = 0; to < towers.length; to++) {
        for (const flip of k === 1 ? [false] : [false, true]) {
          const m = { from, k, flip, to };
          if (!moveError(towers, m)) out.push(m);
        }
      }
    }
  });
  return out;
}

/** "A의 위 2개를 뒤집어 D로"처럼 한 수를 글로. */
export function moveText(m) {
  const what = `${BASES[m.from]}의 위 ${m.k}개`;
  if (m.to === m.from) return `${what}를 제자리에서 뒤집음`;
  return `${what}를 ${m.flip && m.k > 1 ? '뒤집어 ' : ''}${BASES[m.to]}로`;
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { bidMs: cfg.bidMs, underMs: cfg.underMs, demoMs: cfg.demoMs, showMs: cfg.showMs, goal: cfg.goal, maxProblems: cfg.maxProblems, maxBid: cfg.maxBid, extraMax: cfg.extraMax, pieces: cfg.pieces },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    score: Object.fromEntries(pids.map((id) => [id, 0])),
    towers: START.map((t) => t.slice()),
    no: 0,                                                             // 문제 번호(추가 문제도 이어서 센다)
    target: null, sol: null,                                           // 목표(값, 층수)와 문제를 만들 때 실제로 둔 수순(끝나기 전에는 공개하지 않는다)
    made: null,                                                        // 이번 문제를 어떻게 냈는지: 'first'(부록 첫 문제) | 'walk'(지금 모양에서 옮겨 만듦) | 'reset'(세 번 못 만들어 처음 모양으로 되돌림)
    phase: 'bid', deadline: null,
    askers: pids.slice(),                                              // 이번 문제에 부를 수 있는 사람(추가 문제에서는 꼴찌 둘)
    bids: [], passed: [],                                              // 부른 순서대로 { by, n }, 낮춰 부르지 않겠다고 한 사람
    demo: null,                                                        // 보여 주는 중: { by, n, first, moves: [] }
    last: null,                                                        // 방금 끝난 문제
    extra: null,                                                       // 꼴찌 가리기: { ids: [둘], n: 푼 추가 문제 수 }
    winner: null, out: null, how: null, order: null, lot: false,
  });
  nextProblem(st, now);
  return st;
}

/** 다음 문제를 낸다. 지금 모양의 사본에서 1~4번 실제로 옮겨 보고, 처음에는 없다가 새로 생긴 탑의 값과 층수를 목표로 삼는다(매뉴얼). */
function nextProblem(st, now) {
  const rng = rngOf(st);
  st.no++;
  let made = null;
  if (st.no === 1) made = { ...FIRST, made: 'first' };
  for (let attempt = 0; !made && attempt < 3; attempt++) {
    const steps = 1 + rng.int(4);                                      // 이번 시도에서 옮길 횟수
    for (let walk = 0; !made && walk < WALKS; walk++) {                // 사람 딜러는 탑이 되게끔 골라서 옮긴다. 여기서는 아무렇게나 옮겨 보기를 여러 번 해서 탑이 생긴 것을 고른다
      let towers = st.towers;
      const sol = [];
      for (let i = 0; i < steps; i++) { const m = rng.pick(allMoves(towers)); towers = moved(towers, m); sol.push(m); }
      const fresh = towers.map((t) => ({ value: valueOf(t), height: t.length })).filter((t) => t.value !== null && hitOf(st.towers, t) < 0);
      if (fresh.length) made = { ...rng.pick(fresh), sol, made: 'walk' };
    }
  }
  if (!made) { st.towers = START.map((t) => t.slice()); made = { ...FIRST, made: 'reset' }; }   // 세 번 실패: 처음 모양과 첫 문제로 돌아간다
  Object.assign(st, { target: { value: made.value, height: made.height }, sol: made.sol, made: made.made, phase: 'bid', deadline: now + st.cfg.bidMs, bids: [], passed: [], demo: null });
  st.askers = st.extra ? st.extra.ids.slice() : st.pids.slice();
}

const lowest = (st) => st.bids[st.bids.length - 1];

/** 낮춰 부르기를 마감하고 가장 적게 부른 사람이 보여 줄 차례로 넘어간다. */
function startDemo(st, now) {
  const low = lowest(st);
  st.demo = { by: low.by, n: low.n, first: st.bids.length === 1, moves: [] };
  Object.assign(st, { phase: 'demo', deadline: now + st.cfg.demoMs });
}

/** 낮춰 부를 사람이 더 없으면 바로 보여 줄 차례로 간다. */
function afterUnder(st, now) {
  const waiting = st.askers.filter((id) => !st.bids.some((b) => b.by === id) && !st.passed.includes(id));
  if (!waiting.length || lowest(st).n === 1) startDemo(st, now);
}

/** 문제 하나를 끝낸다. why: 'ok'(성공) | 'wrong'(다 옮겼는데 목표 탑이 없음) | 'quit'(그만둠) | 'time'(시간 초과) | 'none'(아무도 부르지 않음). */
function endProblem(st, why, now) {
  const d = st.demo;
  const delta = !d ? 0 : (d.first ? 1 : 2) * (why === 'ok' ? 1 : -1);
  if (d && !st.extra) st.score[d.by] += delta;                         // 추가 문제는 점수를 바꾸지 않는다(먼저 성공한 사람이 생존)
  st.last = { no: st.no, target: st.target, why, by: d ? d.by : null, n: d ? d.n : null, first: d ? d.first : null, done: d ? d.moves.length : 0, moves: d ? d.moves : [], delta: st.extra ? 0 : delta, hit: hitOf(st.towers, st.target), sol: st.sol, made: st.made, extra: !!st.extra };
  if (st.extra) st.extra.n++;
  Object.assign(st, { phase: 'show', deadline: now + st.cfg.showMs, demo: null });
}

function finish(st, how) { Object.assign(st, { phase: 'over', deadline: null, how }); }

/** 점수가 높은 순서. 같으면 추첨(추첨을 했으면 lot). */
function rankByScore(st) {
  const order = rngOf(st).shuffle(st.pids).sort((a, b) => st.score[b] - st.score[a]);
  st.lot = order.some((id, i) => i > 0 && st.score[id] === st.score[order[i - 1]]);
  return order;
}

/** 결과를 보여 준 뒤: 끝났는지 보고, 아니면 다음 문제를 낸다. */
function afterShow(st, now) {
  const three = st.pids.length >= 3;
  if (st.extra) {                                                      // 꼴찌 가리기: 먼저 성공한 사람이 생존한다
    if (st.last.why === 'ok') { st.out = st.extra.ids.find((id) => id !== st.last.by); return finish(st, 'extra'); }
    if (st.extra.n >= st.cfg.extraMax) { st.out = rngOf(st).pick(st.extra.ids); st.lot = true; return finish(st, 'extra-lot'); }
    return nextProblem(st, now);
  }
  const top = st.pids.find((id) => st.score[id] >= st.cfg.goal);
  if (top) {
    st.winner = top;
    if (!three) return finish(st, 'goal');
    const low = Math.min(...st.pids.map((id) => st.score[id]));
    const lasts = st.pids.filter((id) => st.score[id] === low);
    if (lasts.length === 1) { st.out = lasts[0]; return finish(st, 'goal'); }
    st.extra = { ids: lasts, n: 0 };                                   // 꼴찌가 둘: 둘이서 추가 문제
    return nextProblem(st, now);
  }
  if (st.no >= st.cfg.maxProblems) {                                   // 문제 수 한도: 그때의 점수로 순위를 정하고 같으면 추첨
    st.order = rankByScore(st);
    st.winner = st.order[0];
    if (three) st.out = st.order[st.order.length - 1];
    return finish(st, 'cap');
  }
  nextProblem(st, now);
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                               // 공용 화면의 "대신 진행": 시간 초과와 같게 처리한다
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    if (st.phase === 'bid') { endProblem(st, 'none', now); return ok(); }
    if (st.phase === 'under') { startDemo(st, now); return ok(); }
    if (st.phase === 'demo') { endProblem(st, 'time', now); return ok('시간 초과로 처리했습니다'); }
    if (st.phase === 'show') { afterShow(st, now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase === 'show' || st.phase === 'over') return fail('지금은 고를 수 없습니다');
  if (a.q !== st.no) return fail('지난 문제의 입력입니다');
  if (now >= st.deadline) return fail('제한시간이 끝났습니다');

  if (a.t === 'bid') {
    if (st.phase === 'demo') return fail('이미 마감했습니다');
    if (!st.askers.includes(pid)) return fail('이번 문제는 지켜봅니다');
    if (!Number.isInteger(a.n) || a.n < 1 || a.n > st.cfg.maxBid) return fail(`1부터 ${st.cfg.maxBid}까지 부를 수 있습니다`);
    if (st.phase === 'bid') {
      st.bids.push({ by: pid, n: a.n });
      Object.assign(st, { phase: 'under', deadline: now + st.cfg.underMs });
      afterUnder(st, now);
      return ok();
    }
    if (st.bids.some((b) => b.by === pid)) return fail('한 번만 부를 수 있습니다');
    if (st.passed.includes(pid)) return fail('이미 부르지 않겠다고 했습니다');
    if (a.n >= lowest(st).n) return fail(`${lowest(st).n}번보다 적게 불러야 합니다`);
    st.bids.push({ by: pid, n: a.n });
    afterUnder(st, now);
    return ok();
  }
  if (a.t === 'pass') {
    if (st.phase !== 'under') return fail('지금은 고를 수 없습니다');
    if (!st.askers.includes(pid) || st.bids.some((b) => b.by === pid)) return fail('낮춰 부를 차례가 아닙니다');
    if (st.passed.includes(pid)) return fail('이미 부르지 않겠다고 했습니다');
    st.passed.push(pid);
    afterUnder(st, now);
    return ok();
  }
  if (a.t === 'move' || a.t === 'quit') {
    if (st.phase !== 'demo') return fail('지금은 옮길 수 없습니다');
    if (pid !== st.demo.by) return fail('보여 주는 사람만 옮길 수 있습니다');
    if (a.t === 'quit') { endProblem(st, 'quit', now); return ok(); }
    if (a.i !== st.demo.moves.length) return fail('이미 처리한 수입니다');
    const m = { from: a.from, k: a.k, flip: a.flip, to: a.to };
    const error = moveError(st.towers, m);
    if (error) return fail(error);
    st.towers = moved(st.towers, m);
    st.demo.moves.push(m);
    if (st.demo.moves.length === st.demo.n) endProblem(st, hitOf(st.towers, st.target) >= 0 ? 'ok' : 'wrong', now);
    return ok();
  }
  return fail('알 수 없는 입력입니다');
}

const timerId = (st) => `${{ bid: 'b', under: 'u', demo: 'd', show: 's' }[st.phase]}${st.no}`;

export function timers(st) { return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }]; }

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  if (st.phase === 'bid') endProblem(st, 'none', ctx.now);            // 5분 동안 아무도 부르지 않음: 0점
  else if (st.phase === 'under') startDemo(st, ctx.now);              // 2분이 지나면 가장 적게 부른 사람이 보여 준다
  else if (st.phase === 'demo') endProblem(st, 'time', ctx.now);      // 2분 안에 다 옮기지 못함: 실패
  else afterShow(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  const shown = st.phase === 'show' || st.phase === 'over';
  return {
    phase: st.phase, no: st.no, maxProblems: st.cfg.maxProblems, goal: st.cfg.goal, maxBid: st.cfg.maxBid, deadline: st.deadline,
    players: st.pids.map((id) => ({ id, name: st.names[id], score: st.score[id] })),
    towers: st.towers, target: st.target, made: st.made,
    askers: st.askers, bids: st.bids, passed: st.passed,
    demo: st.demo,
    last: shown ? st.last : null,                                      // 문제를 만든 수순(sol)은 그 문제가 끝난 뒤에만 나간다
    extra: st.extra, winner: st.winner, out: st.out, how: st.how, order: st.order, lot: st.lot,
  };
}

/** 숨기는 정보가 없다. 폰 화면은 공개 정보만으로 그린다. */
export function playerView(st, pid) { return { playing: st.pids.includes(pid) }; }

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const row = (id, rank, label) => ({ ids: [id], name: st.names[id], rank, label });
  const pts = (id) => `${st.score[id]}점`;
  const three = st.pids.length >= 3;
  const note = st.how === 'cap' ? `${st.cfg.maxProblems}문제까지 ${st.cfg.goal}점이 나오지 않아 그때의 점수로 정했습니다.` : `${st.no}문제`;
  let rankings;
  if (st.how === 'cap') {
    rankings = st.order.map((id, i) => row(id, i + 1, `${pts(id)}${st.lot && st.order.some((x) => x !== id && st.score[x] === st.score[id]) ? ' · 같은 점수라 추첨' : ''}`));
  } else if (!three) {
    const lose = st.pids.find((id) => id !== st.winner);
    rankings = [row(st.winner, 1, `승리 · ${pts(st.winner)}`), row(lose, 2, `패배 · ${pts(lose)}`)];
  } else {
    const mid = st.pids.find((id) => id !== st.winner && id !== st.out);
    const how = st.how === 'extra' ? ' · 추가 문제 성공' : st.how === 'extra-lot' ? ' · 추가 문제 뒤 추첨' : '';
    rankings = [row(st.winner, 1, `1위 · ${pts(st.winner)}`), row(mid, 2, `생존 · ${pts(mid)}${how}`), row(st.out, 3, `탈락 · ${pts(st.out)}`)];
  }
  return {
    rankings, unranked: [], eliminated: three ? [st.out] : [],
    rewards: three && st.cfg.pieces > 0 ? [{ ids: [st.winner], amount: st.cfg.pieces, unit: '피스', note: '매뉴얼 기준(1위)' }] : [],
    note,
  };
}
