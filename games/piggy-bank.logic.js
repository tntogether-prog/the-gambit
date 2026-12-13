// 돼지 저금통 (매뉴얼 04) 규칙.
// 컵(저금통) 다섯 개에 검정·흰색 동전이 하나씩 들어 있다. 네 사람이 아래 칸에 하나씩 갖고, 차례인 사람만 위 칸에 하나를 더 갖는다.
// 차례인 사람은 아래 컵에 동전 1~5개를 넣고(색별 개수는 모두에게 알린다) 다른 사람에게 보낸다. 위 컵은 아래로 내려온다.
// 받은 사람은 20초 안에 그 컵의 "질문 색" 동전이 모두 몇 개인지 답한다(거짓도 된다). 질문 색은 검정부터 차례마다 번갈아 바뀐다.
// 나머지 세 사람은 10초 안에 의심할 수 있고, 첫 의심만 받아 컵을 연다. 틀린 답이면 의심한 사람 +1·답한 사람 −1, 맞는 답이면 의심한 사람만 −1.
// 연 컵은 치우고, 점수를 잃은 사람이 새 컵(검정 1, 흰색 1)을 위 칸에 받아 다음 차례가 된다. 의심이 없으면 받은 사람이 다음 차례다.
// 리셋표가 세 장 모이면 컵을 처음 상태로 되돌린다. 표를 내지 않은 한 사람은 그 직전 모든 컵의 흑백 수를 맞히는 데 도전할 수 있다(+3 / −2).
// 누군가 5점에 닿고 꼴찌가 한 명이면 끝난다. 40차례가 지나면 그때 점수와 자리 순서로 정한다.
// 컵 안의 내용은 열기 전까지 누구의 화면에도 나오지 않는다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'piggy-bank', name: '돼지 저금통', kind: 'prison', source: '매뉴얼 04',
  minPlayers: 4, maxPlayers: 4, parity: 'any', needsOrder: true,
  summary: '컵에 동전을 넣어 돌리며 컵마다 무엇이 몇 개 들었는지 외웁니다. 틀린 답을 의심해 잡아내면 점수를 얻습니다.',
  rules: [
    '컵마다 검정과 흰색 동전이 하나씩 든 채로 시작합니다. 컵 안은 아무도 볼 수 없습니다.',
    '차례인 사람이 컵에 동전 1~5개를 넣어 다른 사람에게 보냅니다. 넣은 색과 개수는 모두에게 알려집니다.',
    '받은 사람은 그 컵에 질문 색 동전이 모두 몇 개인지 답합니다. 거짓으로 답해도 됩니다.',
    '나머지는 10초 안에 의심할 수 있습니다. 답이 틀렸으면 의심한 사람 +1점, 답한 사람 −1점. 답이 맞았으면 의심한 사람이 −1점입니다.',
    '리셋표가 세 장 모이면 모든 컵이 처음 상태로 돌아갑니다.',
    '누군가 5점이 되었을 때 혼자 꼴찌인 사람이 탈락합니다. 적어 두는 것은 안 됩니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '컵 다섯 개에 검정·흰색 동전이 하나씩 들어 있고, 컵 안은 아무도 볼 수 없습니다. 네 사람이 하나씩 갖고, 차례인 사람만 위 칸에 하나를 더 갖습니다.',
    '차례인 사람은 아래 컵에 동전 1~5개를 넣어 다른 사람에게 보냅니다. 넣은 색과 개수는 모두에게 그대로 알려집니다.',
    '받은 사람은 20초 안에 그 컵의 질문 색 동전이 모두 몇 개인지 답합니다(거짓도 됩니다). 질문 색은 검정부터 번갈아 바뀝니다.',
    '나머지 세 사람은 10초 안에 의심할 수 있고, 가장 먼저 누른 한 사람만 받아 컵을 엽니다.',
    '답이 틀렸으면 의심한 사람 +1, 답한 사람 −1. 답이 맞았으면 의심한 사람만 −1. 20초 안에 답하지 못하면 답할 사람만 −1.',
    '의심이 없으면 받은 사람이 다음 차례입니다. 컵을 열었으면 그 컵은 치우고, 점수를 잃은 사람이 새 컵을 받아 다음 차례가 됩니다.',
    '리셋표 세 장이 모이면 컵을 처음으로 되돌립니다. 내지 않은 한 사람은 모든 컵의 내용 맞히기에 도전할 수 있습니다(+3 / −2).',
    '누군가 5점에 닿고 꼴찌가 한 명이면 끝나고 그 사람이 탈락합니다. 40차례가 지나면 그때 점수로 정합니다.',
    '적어 두거나 세는 도구는 쓰지 않습니다.',
  ],
};

// putMs: 넣고 보내는 시간(매뉴얼에 없어 정한 값). answerMs: 답하는 20초. doubtMs: 의심하는 10초. showMs: 연 컵과 리셋 결과를 보여 주는 시간. guessMs: 리셋 도전 시간(정한 값).
const DEFAULTS = { putMs: 45000, answerMs: 20000, doubtMs: 10000, showMs: 8000, guessMs: 90000, goal: 5, maxTurns: 40, pieces: 3 };
export const SEAT_NAMES = ['A', 'B', 'C', 'D'];
export const COLORS = ['B', 'W'];
const key = { B: 'b', W: 'w' };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
const count = (n, max) => Number.isInteger(n) && n >= 0 && n <= max;

/** 컵을 처음 상태로 놓는다: 자리 A~D의 아래 칸에 컵 1~4, 선의 위 칸에 컵 5. 모두 검정 1, 흰색 1. */
function deal(st, lead) {
  st.cups = {};
  for (let n = 1; n <= 5; n++) st.cups[n] = { b: 1, w: 1 };
  st.low = Object.fromEntries(st.seats.map((id, i) => [id, i + 1]));
  st.up = Object.fromEntries(st.seats.map((id) => [id, id === lead ? 5 : null]));
  st.nextCup = 6;
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const rng = rngOf(st);
  const seats = rng.shuffle(players.map((p) => p.id));                 // 자리 추첨. seats[0]이 A. 40차례에서 끝날 때 동점은 이 순서로 가른다
  const lead = rng.pick(seats);                                         // 선 추첨
  Object.assign(st, {
    cfg: { putMs: cfg.putMs, answerMs: cfg.answerMs, doubtMs: cfg.doubtMs, showMs: cfg.showMs, guessMs: cfg.guessMs, goal: cfg.goal, maxTurns: cfg.maxTurns, pieces: cfg.pieces },
    seats, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    score: Object.fromEntries(seats.map((id) => [id, 0])),
    color: 'B',                                                         // 이번 차례의 질문 색
    no: 1, done: 0,                                                     // 지금 차례 번호, 답과 의심 처리까지 끝난 차례 수
    phase: 'put', cur: lead, deadline: now + cfg.putMs,
    ann: null,                                                          // 이번 차례에 넣은 것: { from, to, cup, b, w, auto }
    ans: null,                                                          // 받은 사람의 답: { n }
    opened: null,                                                       // 연 컵: { cup, b, w, by, said, right, gain, lose, late }
    tickets: [],                                                        // 리셋표를 낸 사람(낸 순서)
    resetAt: 0, resets: 0,                                              // 마지막으로 리셋을 처리한 차례 번호(한 차례에 한 번만), 처리한 리셋 수
    rs: null,                                                           // 리셋 처리 중: { cand, declined, guess, ok, rows }
    reached: false, endWhy: null,
  });
  deal(st, lead);
  return st;
}

const cupsInPlay = (st) => st.seats.flatMap((id) => [st.up[id], st.low[id]]).filter((n) => n !== null).sort((a, b) => a - b);
const others = (st, id) => st.seats.filter((x) => x !== id);

/** 끝났는지 본다. 누군가 5점에 닿은 적이 있고 꼴찌가 한 명이면 끝난다. */
function checkEnd(st) {
  if (st.seats.some((id) => st.score[id] >= st.cfg.goal)) st.reached = true;
  if (!st.reached) return false;
  const min = Math.min(...st.seats.map((id) => st.score[id]));
  if (st.seats.filter((id) => st.score[id] === min).length !== 1) return false;
  finish(st, 'goal');
  return true;
}

function finish(st, why) {
  st.phase = 'over'; st.endWhy = why; st.deadline = null;
}

function openPut(st, now) {
  st.phase = 'put'; st.deadline = now + st.cfg.putMs;
  st.ann = null; st.ans = null; st.opened = null; st.rs = null;
}

/** cur의 차례를 연다. 리셋표가 세 장 모여 있고 이 차례에 아직 리셋하지 않았으면 리셋부터 처리한다. */
function begin(st, cur, now) {
  st.cur = cur;
  if (st.tickets.length >= 3 && st.resetAt !== st.no) openGuess(st, now);
  else openPut(st, now);
}

/** 답과 의심 처리가 끝났다. next가 다음 차례다. */
function settle(st, next, now) {
  st.done++;
  if (checkEnd(st)) return;
  if (st.done >= st.cfg.maxTurns) { finish(st, 'cap'); return; }
  st.no++;
  st.color = st.color === 'B' ? 'W' : 'B';
  begin(st, next, now);
}

function doPut(st, b, w, to, now, auto = false) {
  const from = st.cur;
  const cup = st.low[from];
  st.cups[cup].b += b; st.cups[cup].w += w;
  st.up[to] = cup;                                                      // 받은 사람의 위 칸으로
  st.low[from] = st.up[from]; st.up[from] = null;                        // 내 위 컵은 아래로
  st.ann = { from, to, cup, b, w, auto };
  st.ans = null;
  st.phase = 'answer'; st.deadline = now + st.cfg.answerMs;
}

/** 시간 초과로 대신 넣는 것: 검정 1개를 다음 자리 사람에게. */
function autoPut(st, now) {
  const i = st.seats.indexOf(st.cur);
  doPut(st, 1, 0, st.seats[(i + 1) % st.seats.length], now, true);
}

/** 받은 컵을 열고 치운다. 점수를 잃은 사람이 새 컵을 위 칸에 받는다. by가 없으면 시간 초과로 연 것이다. */
function openCup(st, by, now) {
  const { to, cup } = st.ann;
  const { b, w } = st.cups[cup];
  const said = st.ans ? st.ans.n : null;
  const right = said !== null && said === st.cups[cup][key[st.color]];
  let gain = null, lose = to;
  if (by && right) { lose = by; st.score[by] -= 1; }
  else { st.score[to] -= 1; if (by) { gain = by; st.score[by] += 1; } }
  delete st.cups[cup];
  st.up[to] = null;
  const fresh = st.nextCup++;
  st.cups[fresh] = { b: 1, w: 1 };
  st.up[lose] = fresh;
  st.opened = { cup, b, w, by, said, right, gain, lose, fresh, late: said === null };
  st.phase = 'open'; st.deadline = now + st.cfg.showMs;
}

function openGuess(st, now) {
  st.rs = { cand: st.seats.find((id) => !st.tickets.includes(id)) || null, declined: false, guess: null, ok: null, rows: null };
  st.phase = 'guess'; st.deadline = now + st.cfg.guessMs;
  st.ann = null; st.ans = null; st.opened = null;
}

function closeGuess(st, guess, now) {
  const rs = st.rs;
  if (guess) {
    const rows = cupsInPlay(st).map((n) => ({ cup: n, b: st.cups[n].b, w: st.cups[n].w, gb: guess[n][0], gw: guess[n][1] }));
    rs.guess = true; rs.rows = rows;
    rs.ok = rows.every((r) => r.b === r.gb && r.w === r.gw);
    st.score[rs.cand] += rs.ok ? 3 : -2;                                // 부분 점수는 없다
  } else rs.declined = true;
  st.phase = 'reset'; st.deadline = now + st.cfg.showMs;
}

/** 컵만 처음 상태로 되돌린다. 점수는 그대로, 리셋표는 다시 낼 수 있게 된다. 선은 리셋 직전에 차례였던 사람이다. */
function doReset(st, now) {
  deal(st, st.cur);
  st.tickets = []; st.resetAt = st.no; st.resets++;
  if (checkEnd(st)) return;
  openPut(st, now);
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    // 공용 화면의 "대신 진행". 시간 초과와 같게 처리한다.
    if (st.phase === 'put') { autoPut(st, now); return ok(); }
    if (st.phase === 'answer') { openCup(st, null, now); return ok(); }
    if (st.phase === 'doubt') { settle(st, st.ann.to, now); return ok(); }
    if (st.phase === 'open') { settle(st, st.opened.lose, now); return ok(); }
    if (st.phase === 'guess') { closeGuess(st, null, now); return ok(); }
    if (st.phase === 'reset') { doReset(st, now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (!st.seats.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase === 'over') return fail('게임이 끝났습니다');

  if (a.t === 'ticket') {
    if (st.phase === 'guess' || st.phase === 'reset') return fail('리셋을 처리하는 중입니다');
    if (st.tickets.includes(pid)) return fail('이미 리셋표를 냈습니다');
    if (st.tickets.length >= 3) return fail('리셋표 세 장이 이미 모였습니다');
    st.tickets.push(pid);
    // 세 번째 표: 문답이 진행 중이 아니면 바로 처리하고, 진행 중이면 정산 뒤에 처리한다. 한 차례에 리셋은 한 번만 받는다.
    if (st.tickets.length >= 3 && st.phase === 'put' && st.resetAt !== st.no) openGuess(st, now);
    return ok();
  }
  if (a.t === 'put') {
    if (st.phase !== 'put') return fail('지금은 넣을 수 없습니다');
    if (st.cur !== pid) return fail('내 차례가 아닙니다');
    if (a.k !== st.no) return fail('지난 차례의 입력입니다');
    if (now >= st.deadline) return fail('제한시간이 끝났습니다');
    if (!count(a.b, 5) || !count(a.w, 5) || a.b + a.w < 1 || a.b + a.w > 5) return fail('동전은 합쳐서 1~5개를 넣습니다');
    if (a.to === pid || !st.seats.includes(a.to)) return fail('보낼 사람을 골라 주세요');
    doPut(st, a.b, a.w, a.to, now);
    return ok();
  }
  if (a.t === 'answer') {
    if (st.phase !== 'answer') return fail('지금은 답할 수 없습니다');
    if (st.ann.to !== pid) return fail('컵을 받은 사람만 답합니다');
    if (a.k !== st.no) return fail('지난 차례의 입력입니다');
    if (now >= st.deadline) return fail('제한시간이 끝났습니다');
    if (!count(a.n, 99)) return fail('개수를 0~99로 답해 주세요');
    st.ans = { n: a.n };
    st.phase = 'doubt'; st.deadline = now + st.cfg.doubtMs;
    return ok();
  }
  if (a.t === 'doubt') {
    if (st.phase !== 'doubt') return fail('지금은 의심할 수 없습니다');
    if (st.ann.to === pid) return fail('답한 사람은 의심할 수 없습니다');
    if (a.k !== st.no) return fail('지난 차례의 입력입니다');
    if (now >= st.deadline) return fail('제한시간이 끝났습니다');
    openCup(st, pid, now);                                              // 첫 의심만 받는다(이 뒤로는 phase가 open이라 거절된다)
    return ok();
  }
  if (a.t === 'guess' || a.t === 'skip') {
    if (st.phase !== 'guess') return fail('지금은 리셋 도전을 할 수 없습니다');
    if (st.rs.cand !== pid) return fail('리셋표를 내지 않은 한 사람만 도전할 수 있습니다');
    if (a.r !== st.resets) return fail('지난 리셋의 입력입니다');
    if (now >= st.deadline) return fail('제한시간이 끝났습니다');
    if (a.t === 'skip') { closeGuess(st, null, now); return ok(); }
    const cups = cupsInPlay(st);
    const g = a.g;
    if (!g || typeof g !== 'object' || Object.keys(g).length !== cups.length) return fail('모든 컵의 개수를 적어 주세요');
    for (const n of cups) {
      if (!Array.isArray(g[n]) || g[n].length !== 2 || !count(g[n][0], 99) || !count(g[n][1], 99)) return fail('모든 컵의 검정과 흰색 개수를 적어 주세요');
    }
    closeGuess(st, g, now);
    return ok();
  }
  return fail('알 수 없는 입력입니다');
}

export function timers(st) {
  if (st.phase === 'put') return [{ id: `p${st.no}:${st.resets}`, at: st.deadline }];
  if (st.phase === 'answer') return [{ id: 'a' + st.no, at: st.deadline }];
  if (st.phase === 'doubt') return [{ id: 'd' + st.no, at: st.deadline }];
  if (st.phase === 'open') return [{ id: 'o' + st.no, at: st.deadline }];
  if (st.phase === 'guess') return [{ id: 'g' + st.resets, at: st.deadline }];
  if (st.phase === 'reset') return [{ id: 'r' + st.resets, at: st.deadline }];
  return [];
}

export function onTimer(st, id, ctx) {
  const now = ctx.now;
  if (st.phase === 'put' && id === `p${st.no}:${st.resets}`) autoPut(st, now);             // 시간 초과: 검정 1개를 다음 자리 사람에게
  else if (st.phase === 'answer' && id === 'a' + st.no) openCup(st, null, now);             // 시간 초과 답: 틀린 답으로 열고 답할 사람만 −1
  else if (st.phase === 'doubt' && id === 'd' + st.no) settle(st, st.ann.to, now);          // 의심 없음: 받은 사람이 다음 차례
  else if (st.phase === 'open' && id === 'o' + st.no) settle(st, st.opened.lose, now);      // 점수를 잃은 사람이 다음 차례
  else if (st.phase === 'guess' && id === 'g' + st.resets) closeGuess(st, null, now);       // 시간 초과: 도전하지 않은 것으로
  else if (st.phase === 'reset' && id === 'r' + st.resets) doReset(st, now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

/** 순위. 점수가 높은 순이고, 40차례로 끝났을 때만 동점을 자리 순서(A가 위)로 가른다. */
export function standings(st) {
  const rows = st.seats.map((id, i) => ({ id, score: st.score[id], seat: i }));
  rows.sort((x, y) => y.score - x.score || x.seat - y.seat);
  rows.forEach((r, i) => {
    const tie = i > 0 && rows[i - 1].score === r.score && st.endWhy !== 'cap';
    r.rank = tie ? rows[i - 1].rank : i + 1;
  });
  return rows;
}

export function publicView(st) {
  const over = st.phase === 'over';
  const rs = st.rs;
  return {
    phase: st.phase, no: st.no, done: st.done, maxTurns: st.cfg.maxTurns, goal: st.cfg.goal, color: st.color,
    cur: st.cur, deadline: st.deadline, resets: st.resets,
    players: st.seats.map((id, i) => ({ id, name: st.names[id], seat: SEAT_NAMES[i], score: st.score[id], low: st.low[id], up: st.up[id], ticket: st.tickets.includes(id) })),
    ann: st.ann,                                                        // 이번 차례에 넣은 것(다음 차례가 열리면 사라진다)
    ans: st.ans,
    opened: st.phase === 'open' ? st.opened : null,                     // 연 컵의 내용은 여는 동안만
    // 리셋: 도전 중에는 누가 도전하는지와 맞혀야 할 컵 번호만, 결과를 보여 줄 때는 도전했을 때만 컵 내용을 공개한다
    rs: rs && { cand: rs.cand, cups: cupsInPlay(st), declined: rs.declined, guessed: !!rs.guess, ok: rs.ok, rows: st.phase === 'reset' && rs.guess ? rs.rows : null },
    reached: st.reached, endWhy: st.endWhy,
    cups: over ? cupsInPlay(st).map((n) => ({ cup: n, b: st.cups[n].b, w: st.cups[n].w })) : null,   // 끝난 뒤에만 컵 내용 공개
  };
}

export function playerView(st, pid) {
  return { ticket: st.tickets.includes(pid) };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const rows = standings(st);
  const last = rows[rows.length - 1];
  const top = rows.filter((r) => r.score === rows[0].score).map((r) => r.id);
  const each = Math.floor(st.cfg.pieces / top.length);                  // 공동 1위면 나누고 나머지는 버린다
  const cap = st.endWhy === 'cap';
  return {
    rankings: rows.map((r) => ({ ids: [r.id], name: st.names[r.id], rank: r.rank, label: `${r.score < 0 ? '−' + -r.score : r.score}점 · 자리 ${SEAT_NAMES[r.seat]}` })),
    unranked: [], eliminated: [last.id],
    rewards: each > 0 ? [{ ids: top, amount: each, unit: '피스', note: top.length > 1 ? `매뉴얼 기준(1위 ${st.cfg.pieces}개를 나누고 나머지는 버림)` : '매뉴얼 기준(1위)' }] : [],
    note: cap ? `${st.cfg.maxTurns}차례가 지나 그때 점수로 정했습니다. 점수가 같으면 처음에 추첨한 자리 순서(A가 위)로 가릅니다.` : `${st.cfg.goal}점에 닿은 사람이 나왔고 꼴찌가 한 명이라 끝났습니다.`,
  };
}
