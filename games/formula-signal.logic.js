// 수식 신호등 (매뉴얼 13, 데블스 플랜 시즌 3 결승 3경기) 규칙.
// 서로에게 아홉 칸짜리 참인 수식을 하나씩 숨긴다. 매 차례 둘이 동시에 아홉 칸 추측을 내고,
// 칸마다 초록(자리와 글자가 같음)·노랑(글자는 있지만 자리가 다름)·빨강(없음)을 돌려받아 상대의 식을 먼저 맞힌다.
// 기호는 안에서 + - * / = ^ 로 적고, 화면에서는 + − × ÷ = ^ 로 보여 준다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'formula-signal', name: '수식 신호등', kind: 'duel', source: '매뉴얼 13',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '상대가 숨긴 아홉 칸짜리 수식을 색 힌트로 먼저 맞히면 이깁니다.',
  rules: [
    '먼저 각자 아홉 칸에 딱 맞는 참인 수식을 몰래 정합니다.',
    '매 차례 두 사람이 동시에 아홉 칸 추측을 냅니다. 추측은 참인 식이 아니어도 됩니다.',
    '칸마다 색으로 답이 옵니다. 초록은 자리까지 맞음, 노랑은 식에 있지만 자리가 다름, 빨강은 식에 없음입니다.',
    '아홉 칸이 모두 초록이면 승리입니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '먼저 5분 안에 참인 아홉 칸 수식을 각자 몰래 정합니다. 숫자 0~9와 + − × ÷ = ^ 만 쓰고, 등호가 하나 이상 있어야 합니다.',
    '두 자리 이상의 수는 0으로 시작할 수 없고, 기호를 연달아 쓸 수 없습니다. 나눗셈은 나누어떨어질 때만 쓸 수 있습니다. 0으로 나누기, 0의 0제곱, 계산 도중 10000을 넘는 값은 안 됩니다.',
    '매 차례 5분 안에 둘이 동시에 아홉 칸 추측을 냅니다. 추측은 참인 식이 아니어도 됩니다.',
    '초록은 자리와 글자가 모두 맞은 칸, 노랑은 글자는 식에 있지만 자리가 다른 칸, 빨강은 식에 없는 글자입니다. 같은 글자의 초록과 노랑을 합친 수는 식에 든 그 글자의 수를 넘지 않습니다.',
    '아홉 칸이 모두 초록이면 승리입니다. 같은 차례에 둘 다 맞히면 새 식으로 다시 합니다. 5분 안에 추측을 내지 못하면 그 차례의 색 힌트를 받지 못합니다.',
    '12차례까지 아무도 못 맞히면 한 번에 받은 초록이 가장 많았던 쪽, 같으면 초록과 노랑을 합쳐 가장 많았던 쪽이 이기고, 그것도 같으면 추첨합니다.',
  ],
};

const DEFAULTS = { secretMs: 300000, guessMs: 300000, maxRounds: 12 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

export const SIZE = 9;
export const SYMBOLS = '0123456789+-*/=^';
const LIMIT = 10000;
/** 매뉴얼 부록의 딜러용 예비식 13개. 5분 안에 비밀식을 내지 못한 사람에게 하나를 무작위로 준다. */
export const SPARES = ['12+3=10+5', '14-2=15-3', '18/3=24/4', '12+4=20-4', '15-3=18-6', '11+7=20-2', '18-3=10+5', '24/3=16/2', '21-4=10+7', '23-7=20-4', '18+2=25-5', '30/5=24/4', '36/6=18/3'];

const isDigit = (ch) => ch >= '0' && ch <= '9';
const bad = (error) => ({ ok: false, error });
const TOO_BIG = `계산 도중 ${LIMIT}을 넘는 값이 나오면 안 됩니다`;

function power(a, b) {
  if (a === 0 && b === 0) return { error: '0의 0제곱은 쓸 수 없습니다' };
  if (b === 0 || a === 1) return { v: 1 };
  if (a === 0) return { v: 0 };
  let v = 1;
  for (let i = 0; i < b; i++) { v *= a; if (v > LIMIT) return { error: TOO_BIG }; }
  return { v };
}

/** 등호가 없는 식 하나(수와 기호가 번갈아 나오는 목록)의 값을 구한다. ^는 오른쪽부터, 그다음 ×÷, 그다음 +−를 왼쪽부터 계산한다. */
function evalSide(tokens) {
  const t = tokens.slice();
  for (const n of t) if (typeof n === 'number' && n > LIMIT) return { error: TOO_BIG };
  for (let i = t.length - 2; i >= 1; i -= 2) {
    if (t[i] !== '^') continue;
    const r = power(t[i - 1], t[i + 1]);
    if (r.error) return r;
    t.splice(i - 1, 3, r.v);
  }
  for (const ops of ['*/', '+-']) {
    for (let i = 1; i < t.length - 1;) {
      if (!ops.includes(t[i])) { i += 2; continue; }
      const a = t[i - 1], b = t[i + 1];
      let v;
      if (t[i] === '*') v = a * b;
      else if (t[i] === '+') v = a + b;
      else if (t[i] === '-') v = a - b;
      else {
        if (b === 0) return { error: '0으로 나눌 수 없습니다' };
        if (a % b !== 0) return { error: '나누어떨어지지 않는 나눗셈은 쓸 수 없습니다' };
        v = a / b;
      }
      if (Math.abs(v) > LIMIT) return { error: TOO_BIG };
      t.splice(i - 1, 3, v);
    }
  }
  return { v: t[0] };
}

/** 추측으로 낼 수 있는 글자열인지: 정해진 기호로만 된 아홉 칸. 참인 식일 필요는 없다. */
export const isGuess = (text) => typeof text === 'string' && text.length === SIZE && [...text].every((ch) => SYMBOLS.includes(ch));

/**
 * 비밀식으로 쓸 수 있는지 검사한다. 쓸 수 있으면 { ok: true, values: [등호로 나뉜 각 부분의 값] }, 아니면 { ok: false, error }.
 * 수는 음이 아닌 정수만, 기호는 두 수 사이에만 온다(음수 부호나 곱셈 생략은 없다).
 */
export function checkFormula(text) {
  if (typeof text !== 'string' || ![...text].every((ch) => SYMBOLS.includes(ch))) return bad('쓸 수 없는 글자가 있습니다');
  if (text.length !== SIZE) return bad(`아홉 칸을 모두 채워 주세요 (지금 ${text.length}칸)`);
  if (!text.includes('=')) return bad('등호(=)가 하나 이상 있어야 합니다');
  const sides = [];
  let tokens = [], num = '';
  const endNumber = () => {
    if (num === '') return bad('기호를 연달아 쓰거나 식의 처음과 끝에 둘 수 없습니다');
    if (num.length > 1 && num[0] === '0') return bad('두 자리 이상의 수는 0으로 시작할 수 없습니다');
    tokens.push(Number(num)); num = '';
    return null;
  };
  for (const ch of text) {
    if (isDigit(ch)) { num += ch; continue; }
    const err = endNumber();
    if (err) return err;
    if (ch === '=') { sides.push(tokens); tokens = []; } else tokens.push(ch);
  }
  const err = endNumber();
  if (err) return err;
  sides.push(tokens);
  const values = [];
  for (const side of sides) {
    const r = evalSide(side);
    if (r.error) return bad(r.error);
    values.push(r.v);
  }
  if (!values.every((v) => v === values[0])) return bad(`등호 양쪽의 값이 다릅니다 (${values.join(', ')})`);
  return { ok: true, values };
}

/**
 * 색 판정. 먼저 자리와 글자가 같은 칸을 모두 초록(G)으로 지운다. 남은 칸은 왼쪽부터 보며,
 * 아직 짝지어지지 않은 정답 글자가 있으면 노랑(Y)으로 하고 하나를 지우며, 없으면 빨강(R)이다.
 */
export function judge(secret, guess) {
  const out = new Array(SIZE).fill('R');
  const stock = {};
  for (let i = 0; i < SIZE; i++) {
    if (guess[i] === secret[i]) out[i] = 'G';
    else stock[secret[i]] = (stock[secret[i]] || 0) + 1;
  }
  for (let i = 0; i < SIZE; i++) {
    if (out[i] === 'G' || !stock[guess[i]]) continue;
    out[i] = 'Y';
    stock[guess[i]]--;
  }
  return out.join('');
}
const count = (text, ch) => [...text].filter((c) => c === ch).length;

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { secretMs: cfg.secretMs, guessMs: cfg.guessMs, maxRounds: cfg.maxRounds },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    match: 0, usedSpares: [], last: null, winner: null, byLot: false, why: null,
  });
  openMatch(st, now);
  return st;
}

const other = (st, id) => st.pids.find((x) => x !== id);
const blank = (st, value) => Object.fromEntries(st.pids.map((id) => [id, value()]));

/** 새 판: 비밀식을 다시 정한다. */
function openMatch(st, now) {
  st.match++;
  Object.assign(st, {
    phase: 'secret', round: 0, deadline: now + st.cfg.secretMs,
    secret: blank(st, () => null), spare: blank(st, () => false), cur: blank(st, () => null),
    hist: blank(st, () => []), best: blank(st, () => ({ g: 0, gy: 0 })),
  });
}

function startRound(st, now) { st.phase = 'guess'; st.round++; st.deadline = now + st.cfg.guessMs; }

/** 비밀식을 내지 못한 사람에게 예비식을 무작위로 준다. 한 번 쓴 예비식은 다시 쓰지 않는다. */
function giveSpares(st) {
  for (const id of st.pids) {
    if (st.secret[id]) continue;
    if (st.usedSpares.length >= SPARES.length) st.usedSpares = [];
    const left = SPARES.map((_, i) => i).filter((i) => !st.usedSpares.includes(i));
    const pick = rngOf(st).pick(left);
    st.usedSpares.push(pick);
    st.secret[id] = SPARES[pick];
    st.spare[id] = true;
  }
}

function finish(st, winner, why) {
  Object.assign(st, { winner, why, byLot: why === 'lot', phase: 'over', deadline: null });
}

/** 한 차례를 닫는다: 낸 추측마다 색을 매기고, 맞힌 사람이 있는지 본다. */
function closeRound(st, now) {
  const solved = [];
  for (const id of st.pids) {
    const g = st.cur[id];
    const fb = g ? judge(st.secret[other(st, id)], g) : null;         // 내지 못한 사람은 이 차례의 색 힌트가 없다
    st.hist[id].push({ r: st.round, g, fb });
    st.cur[id] = null;
    if (!fb) continue;
    const green = count(fb, 'G'), both = green + count(fb, 'Y');
    st.best[id].g = Math.max(st.best[id].g, green);
    st.best[id].gy = Math.max(st.best[id].gy, both);
    if (green === SIZE) solved.push(id);
  }
  if (solved.length === 2) {                                           // 같은 차례에 둘 다 맞힘: 새 식으로 다시
    st.last = { match: st.match, round: st.round, secret: { ...st.secret } };
    return openMatch(st, now);
  }
  if (solved.length === 1) return finish(st, solved[0], 'solved');
  if (st.round >= st.cfg.maxRounds) {                                  // 12차례 뒤: 최고 초록 수 → 최고 초록+노랑 수 → 추첨
    const [a, b] = st.pids;
    if (st.best[a].g !== st.best[b].g) return finish(st, st.best[a].g > st.best[b].g ? a : b, 'green');
    if (st.best[a].gy !== st.best[b].gy) return finish(st, st.best[a].gy > st.best[b].gy ? a : b, 'both');
    return finish(st, rngOf(st).pick(st.pids), 'lot');
  }
  startRound(st, now);
}

/** 지금 단계를 마감 시각이 된 것처럼 닫는다. */
function closePhase(st, now) {
  if (st.phase === 'secret') { giveSpares(st); startRound(st, now); } else closeRound(st, now);
}

export function applyAction(st, pid, a, ctx) {
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    // 공용 화면의 "대신 진행": 5분을 다 기다리지 않고 지금 단계를 닫는다. 아직 내지 않은 사람은 시간 초과와 똑같이 처리된다.
    if (st.phase !== 'secret' && st.phase !== 'guess') return fail('지금은 대신 진행할 일이 없습니다');
    closePhase(st, ctx.now);
    return ok();
  }
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (a.m !== st.match) return fail('지난 판의 입력입니다');
  if (a.t === 'secret') {
    if (st.phase !== 'secret') return fail('비밀식을 정하는 때가 아닙니다');
    if (st.secret[pid]) return fail('비밀식은 이미 잠갔습니다');
    if (ctx.now >= st.deadline) return fail('제한시간이 끝났습니다');
    const check = checkFormula(a.f);
    if (!check.ok) return fail(check.error);
    st.secret[pid] = a.f;
    if (st.pids.every((id) => st.secret[id])) startRound(st, ctx.now);   // 둘 다 잠갔으면 5분을 기다리지 않는다
    return ok('비밀식을 잠갔습니다');
  }
  if (a.t === 'guess') {
    if (st.phase !== 'guess') return fail('추측을 내는 때가 아닙니다');
    if (a.r !== st.round) return fail('지난 차례의 입력입니다');
    if (st.cur[pid]) return fail('이 차례의 추측은 이미 냈습니다');
    if (ctx.now >= st.deadline) return fail('제한시간이 끝났습니다');
    if (!isGuess(a.g)) return fail('아홉 칸을 모두 채워 주세요');
    st.cur[pid] = a.g;
    if (st.pids.every((id) => st.cur[id])) closeRound(st, ctx.now);      // 둘 다 냈으면 바로 색을 매긴다
    return ok();
  }
  return fail('알 수 없는 입력입니다');
}

export function timers(st) {
  if (st.phase === 'secret') return [{ id: `s${st.match}`, at: st.deadline }];
  if (st.phase === 'guess') return [{ id: `g${st.match}.${st.round}`, at: st.deadline }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'secret' && id === `s${st.match}`) closePhase(st, ctx.now);
  else if (st.phase === 'guess' && id === `g${st.match}.${st.round}`) closePhase(st, ctx.now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  const over = st.phase === 'over';
  return {
    phase: st.phase, match: st.match, round: st.round, maxRounds: st.cfg.maxRounds, deadline: st.deadline,
    pids: st.pids, names: st.names,
    // 누가 냈는지만 나간다. 비밀식, 추측, 색 힌트는 게임이 끝날 때까지 각자의 폰에만 보인다
    done: Object.fromEntries(st.pids.map((id) => [id, st.phase === 'secret' ? !!st.secret[id] : st.phase === 'guess' ? !!st.cur[id] : true])),
    last: st.last,                                                     // 둘 다 맞혀 다시 하게 된 지난 판(두 사람 모두 이미 아는 식)
    ...(over ? { secret: st.secret, spare: st.spare, hist: st.hist, best: st.best } : {}),
    winner: st.winner, byLot: st.byLot, why: st.why,
  };
}

export function playerView(st, pid) {
  return { secret: st.secret[pid], spare: st.spare[pid], guess: st.cur[pid], hist: st.hist[pid] };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const loser = other(st, st.winner);
  const label = { solved: `${st.round}차례에 맞힘`, green: `최고 초록 ${st.best[st.winner].g}개`, both: `초록+노랑 ${st.best[st.winner].gy}개`, lot: '추첨 승' }[st.why];
  return {
    rankings: [
      { ids: [st.winner], name: st.names[st.winner], rank: 1, label },
      { ids: [loser], name: st.names[loser], rank: 2, label: st.why === 'solved' ? '패배' : `최고 초록 ${st.best[loser].g}개` },
    ],
    unranked: [], eliminated: [loser], rewards: [],
    note: `${st.match > 1 ? `${st.match}번째 판 · ` : ''}${st.round}차례 진행`,
  };
}
