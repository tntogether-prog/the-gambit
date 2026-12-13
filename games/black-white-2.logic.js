// 흑과 백 II (매뉴얼 27, 더 지니어스 시즌 3 데스매치) 규칙.
// 정해진 타일 대신 포인트 99점을 아홉 번에 나눠 쓴다. 상대에게는 낸 수의 색(0~9 검정, 10 이상 흰색)과
// 남은 포인트가 다섯 범위 중 어디인지만 보이고, 숫자는 끝날 때까지 숨긴다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'black-white-2', name: '흑과 백 II', kind: 'duel', source: '매뉴얼 27',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '99포인트를 아홉 번에 나눠 냅니다. 큰 수를 낸 쪽이 1점이고, 상대에게는 숫자 대신 색만 보입니다.',
  rules: [
    '선이 남은 포인트 안에서 숫자를 몰래 냅니다. 낸 만큼 포인트가 줄어듭니다.',
    '상대에게는 색과 남은 포인트의 범위만 보입니다. 0~9는 검정, 10 이상은 흰색입니다.',
    '상대도 숫자를 냅니다. 큰 수가 1점을 얻고 다음 선이 됩니다. 숫자는 끝날 때까지 공개하지 않습니다.',
    '먼저 5점을 얻으면 바로 이깁니다. 아니면 아홉 번 뒤 점수가 높은 쪽이 이깁니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '두 사람이 99포인트씩 갖고 시작합니다. 선이 남은 포인트 안에서 0 이상의 수를 몰래 내면, 낸 만큼 바로 줄어듭니다.',
    '낸 수가 0~9면 검정, 10 이상이면 흰색으로 표시됩니다. 남은 포인트는 0~19, 20~39, 40~59, 60~79, 80~99 다섯 범위 중 어디인지만 보입니다.',
    '상대는 선의 색과 줄어든 범위를 본 뒤에 자기 수를 냅니다. 큰 수가 1점, 같으면 둘 다 0점입니다. 낸 숫자는 경기가 끝날 때까지 공개하지 않고, 끝나면 양쪽 숫자를 모두 보여 줍니다(9는 검정, 10은 흰색).',
    '이긴 사람이 다음 선이고, 비기면 직전 선이 그대로 냅니다. 같은 수를 여러 번 내도 되고, 포인트를 다 쓴 뒤에도 0은 낼 수 있습니다.',
    '먼저 5점을 얻으면 바로 이깁니다. 아니면 아홉 번을 겨뤄 점수가 높은 쪽이 이깁니다. 동점이면 남은 포인트를 버리고 33포인트씩 새로 받아 세 번 연장합니다.',
    '30초 안에 내지 않으면 0을 낸 것으로 합니다.',
    '첫 선은 추첨으로 뽑힌 지정권자가 자신과 상대 중에서 고릅니다. 30초 안에 고르지 않으면 추첨으로 정합니다.',
  ],
};

// budget·rounds: 본 세트(99포인트, 아홉 번). extBudget·extRounds: 연장 세트(33포인트, 세 번). extSets: 연장 세트 수.
// 연장도 모두 비기면 33포인트를 새로 받아 한 번씩 겨루고(높은 수가 바로 승리), suddenTies번 내내 같으면 추첨한다.
const DEFAULTS = { turnMs: 30000, chooseMs: 30000, budget: 99, rounds: 9, extBudget: 33, extRounds: 3, extSets: 2, suddenTies: 3 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
export const colorOf = (n) => (n <= 9 ? 'B' : 'W');
/** 남은 포인트의 범위 번호. 0: 0~19, 1: 20~39, 2: 40~59, 3: 60~79, 4: 80~99. */
export const bandOf = (left) => Math.min(4, Math.floor(left / 20));
export const bandText = (i) => `${i * 20}~${i * 20 + 19}`;

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { turnMs: cfg.turnMs, chooseMs: cfg.chooseMs, budget: cfg.budget, rounds: cfg.rounds, extBudget: cfg.extBudget, extRounds: cfg.extRounds, extSets: cfg.extSets, suddenTies: cfg.suddenTies },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    chooser: rngOf(st).pick(pids),                       // 지목된 사람이 없는 판: 흑과 백과 같이 첫 선 지정권자를 추첨한다
    phase: 'choose', set: 1, round: 1, rounds: cfg.rounds, sudden: false,
    firstByLot: false, lead: null, leadBid: null, deadline: now + cfg.chooseMs,
    left: Object.fromEntries(pids.map((id) => [id, cfg.budget])),
    score: Object.fromEntries(pids.map((id) => [id, 0])),
    sets: [], log: [], winner: null, byLot: false,
  });
  return st;
}

const other = (st, id) => st.pids.find((x) => x !== id);
/** 이 세트에서 바로 이기는 점수: 아홉 번이면 5점, 세 번이면 2점(더 겨뤄도 뒤집히지 않는 점수). */
const needOf = (st) => Math.floor(st.rounds / 2) + 1;

function startTurn(st, now) { st.phase = 'lead'; st.leadBid = null; st.deadline = now + st.cfg.turnMs; }

function lotFirst(st, now) {
  st.lead = rngOf(st).pick(st.pids);
  st.firstByLot = true;
  startTurn(st, now);
}

/** 동점: 남은 포인트를 버리고 33포인트씩 새로 받는다. 선은 평소 규칙대로 이어진다(방금 이긴 사람, 비겼으면 직전 선). */
function newSet(st, now, sudden) {
  st.sets.push({ ...st.score });
  st.set++;
  st.round = 1;
  st.sudden = sudden;
  st.rounds = sudden ? st.cfg.suddenTies : st.cfg.extRounds;
  for (const id of st.pids) { st.left[id] = st.cfg.extBudget; st.score[id] = 0; }
  startTurn(st, now);
}

function finish(st, winner, byLot = false) {
  st.sets.push({ ...st.score });
  Object.assign(st, { winner, byLot, phase: 'over', deadline: null, leadBid: null });
}

function play(st, pid, n, now) {
  st.left[pid] -= n;                                       // 내는 즉시 차감한다
  if (st.phase === 'lead') { st.leadBid = n; st.phase = 'follow'; st.deadline = now + st.cfg.turnMs; return; }
  const lead = st.lead, follow = pid, ln = st.leadBid, fn = n;
  const win = ln > fn ? lead : fn > ln ? follow : null;
  if (win) { st.score[win]++; st.lead = win; }             // 이긴 사람이 다음 선, 비기면 직전 선 유지
  st.log.push({ set: st.set, round: st.round, lead, follow, ln, fn, win });
  if (st.sudden) {                                         // 한 번씩 겨루기: 다르면 끝, 세 번 내내 같으면 추첨
    if (win) return finish(st, win);
    if (st.round >= st.rounds) return finish(st, rngOf(st).pick(st.pids), true);
    st.round++;
    return startTurn(st, now);
  }
  if (win && st.score[win] >= needOf(st)) return finish(st, win);   // 5점(연장은 2점)에 닿으면 바로 승리
  if (st.round >= st.rounds) {
    const [a, b] = st.pids;
    if (st.score[a] !== st.score[b]) return finish(st, st.score[a] > st.score[b] ? a : b);
    return newSet(st, now, st.set > st.cfg.extSets);       // 연장 두 세트까지 비기면 한 번씩 겨루기로
  }
  st.round++;
  startTurn(st, now);
}

export function applyAction(st, pid, a, ctx) {
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    // 공용 화면의 "대신 진행". 첫 선 지정을 30초 기다리지 않고 바로 추첨한다. 수를 내는 단계는 30초 뒤 자동으로 처리되므로 대신 진행할 일이 없다.
    if (st.phase !== 'choose') return fail('지금은 대신 진행할 일이 없습니다');
    lotFirst(st, ctx.now);
    return ok('첫 선을 추첨으로 정했습니다');
  }
  if (!st.pids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (a.t === 'first') {
    if (st.phase !== 'choose') return fail('첫 선은 이미 정해졌습니다');
    if (pid !== st.chooser) return fail('첫 선 지정권이 없습니다');
    if (ctx.now >= st.deadline) return fail('제한시간이 끝났습니다');
    if (a.who !== 'me' && a.who !== 'you') return fail('나 또는 상대를 골라 주세요');
    st.lead = a.who === 'me' ? pid : other(st, pid);
    startTurn(st, ctx.now);
    return ok();
  }
  if (a.t !== 'play') return fail('알 수 없는 입력입니다');
  if (st.phase !== 'lead' && st.phase !== 'follow') return fail('지금은 낼 수 없습니다');
  if (a.s !== st.set || a.r !== st.round) return fail('지난 차례의 입력입니다');
  const actor = st.phase === 'lead' ? st.lead : other(st, st.lead);
  if (pid !== actor) return fail('내 차례가 아닙니다');
  if (!Number.isInteger(a.n) || a.n < 0) return fail('0 이상의 정수를 내 주세요');
  if (a.n > st.left[pid]) return fail('남은 포인트보다 큰 수는 낼 수 없습니다');
  play(st, pid, a.n, ctx.now);
  return ok();
}

export function timers(st) {
  if (st.phase === 'choose') return [{ id: 'choose', at: st.deadline }];
  return st.phase === 'lead' || st.phase === 'follow' ? [{ id: `t${st.set}.${st.round}.${st.phase}`, at: st.deadline }] : [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'choose') { if (id === 'choose') lotFirst(st, ctx.now); return; }   // 시간 초과: 첫 선 추첨
  if (id !== `t${st.set}.${st.round}.${st.phase}`) return;
  const actor = st.phase === 'lead' ? st.lead : other(st, st.lead);
  play(st, actor, 0, ctx.now);                             // 시간 초과: 0으로 잠근다
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  const over = st.phase === 'over';
  return {
    phase: st.phase, set: st.set, round: st.round, rounds: st.rounds, need: st.sudden ? 1 : needOf(st), sudden: st.sudden,
    pids: st.pids, names: st.names, chooser: st.chooser, firstByLot: !!st.firstByLot, lead: st.lead, deadline: st.deadline,
    score: st.score, sets: st.sets,
    band: Object.fromEntries(st.pids.map((id) => [id, bandOf(st.left[id])])),      // 남은 포인트는 범위만 나간다(0과 19는 똑같이 보인다)
    leadColor: st.phase === 'follow' ? colorOf(st.leadBid) : null,
    log: st.log.map((e) => ({ set: e.set, round: e.round, lead: e.lead, follow: e.follow, lc: colorOf(e.ln), fc: colorOf(e.fn), win: e.win, ...(over ? { ln: e.ln, fn: e.fn } : {}) })),
    winner: st.winner, byLot: st.byLot,
  };
}

export function playerView(st, pid) {
  return {
    left: st.left[pid],
    played: st.log.map((e) => ({ set: e.set, round: e.round, n: e.lead === pid ? e.ln : e.fn })),
    myLead: st.phase === 'follow' && st.lead === pid ? st.leadBid : null,
  };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const loser = other(st, st.winner);
  return {
    rankings: [
      { ids: [st.winner], name: st.names[st.winner], rank: 1, label: st.byLot ? '추첨 승' : '승리' },
      { ids: [loser], name: st.names[loser], rank: 2, label: '패배' },
    ],
    unranked: [], eliminated: [loser], rewards: [],
    note: `세트별 점수 ${st.sets.map((x) => st.pids.map((id) => x[id]).join(':')).join(' / ')}`,
  };
}
