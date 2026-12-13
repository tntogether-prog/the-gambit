// 흑과 백 (매뉴얼 33) 규칙.
// 0~8 타일을 한 장씩 겨룬다. 상대에게는 타일의 색(짝수 검정, 홀수 흰색)과 승패만 보이고 숫자는 끝날 때까지 숨긴다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'black-white', name: '흑과 백', kind: 'duel', source: '매뉴얼 33',
  minPlayers: 2, maxPlayers: 2, parity: 'even', needsOrder: false,
  summary: '타일을 한 장씩 내서 숫자가 큰 쪽이 1점입니다. 상대에게는 숫자 대신 색만 보입니다.',
  rules: [
    '각자 0~8 타일 아홉 장을 갖습니다. 짝수는 검정, 홀수는 흰색입니다.',
    '선이 먼저 한 장을 내면, 상대는 그 색만 보고 한 장을 냅니다.',
    '큰 수가 1점을 얻고 다음 선이 됩니다. 숫자는 끝날 때까지 공개하지 않습니다.',
    '한 번 낸 타일은 다시 못 씁니다. 아홉 번 겨뤄 점수가 높은 쪽이 이깁니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '두 사람이 0~8 타일을 아홉 장씩 갖습니다. 짝수 다섯 장은 검정, 홀수 네 장은 흰색입니다.',
    '선이 한 장을 뒤집어 내면 상대는 그 색을 보고 한 장을 냅니다. 큰 수가 1점, 같으면 둘 다 0점입니다. 낸 숫자는 경기가 끝날 때까지 공개하지 않고, 끝나면 양쪽 숫자를 모두 보여 줍니다.',
    '이긴 사람이 다음 선이고, 비기면 직전 선이 그대로 냅니다. 한 번 낸 타일은 그 세트에서 다시 쓸 수 없습니다.',
    '아홉 번 겨뤄 점수가 높은 쪽이 이깁니다. 동점이면 타일을 모두 되돌려 연장 세트를 합니다.',
    '30초 안에 내지 않으면 남은 타일 중 가장 작은 수가 나갑니다.',
    '첫 선은 추첨으로 뽑힌 지정권자가 자신과 상대 중에서 고릅니다. 30초 안에 고르지 않으면 추첨으로 정합니다.',
  ],
};

const DEFAULTS = { turnMs: 30000, chooseMs: 30000, rounds: 9, extSets: 2 };
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
export const colorOf = (n) => (n % 2 === 0 ? 'B' : 'W');
const allTiles = () => [0, 1, 2, 3, 4, 5, 6, 7, 8];

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const pids = players.map((p) => p.id);
  Object.assign(st, {
    cfg: { turnMs: cfg.turnMs, chooseMs: cfg.chooseMs, rounds: cfg.rounds, extSets: cfg.extSets },
    pids, names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    chooser: rngOf(st).pick(pids),                       // 가넷 없이 여는 판: 첫 선 지정권자를 추첨(동전)
    phase: 'choose', set: 1, round: 1, sudden: false,
    firstLead: null, firstByLot: false, lead: null, leadTile: null, deadline: now + cfg.chooseMs,   // 첫 선 지정에도 제한시간이 있다(사용자 결정 12/05)
    tiles: Object.fromEntries(pids.map((id) => [id, allTiles()])),
    score: Object.fromEntries(pids.map((id) => [id, 0])),
    sets: [], log: [], winner: null, byLot: false,
  });
  return st;
}

const other = (st, id) => st.pids.find((x) => x !== id);

function startTurn(st, now) { st.phase = 'lead'; st.leadTile = null; st.deadline = now + st.cfg.turnMs; }

/** 지정권자가 제한시간 안에 고르지 않았거나 공용 화면에서 대신 진행을 눌렀을 때: 첫 선을 추첨한다. */
function lotFirst(st, now) {
  st.firstLead = rngOf(st).pick(st.pids);
  st.firstByLot = true;
  st.lead = st.firstLead;
  startTurn(st, now);
}

function newSet(st, now, sudden) {
  st.sets.push({ ...st.score });
  st.set++;
  st.round = 1;
  st.sudden = sudden;
  for (const id of st.pids) { st.tiles[id] = allTiles(); st.score[id] = 0; }
  st.firstLead = other(st, st.firstLead);                 // 새 세트의 선은 이전 세트 첫 선과 바꾼다
  st.lead = st.firstLead;
  startTurn(st, now);
}

function finish(st, winner, byLot = false) {
  st.sets.push({ ...st.score });
  Object.assign(st, { winner, byLot, phase: 'over', deadline: null, leadTile: null });
}

function play(st, pid, n, now) {
  st.tiles[pid] = st.tiles[pid].filter((x) => x !== n);
  if (st.phase === 'lead') { st.leadTile = n; st.phase = 'follow'; st.deadline = now + st.cfg.turnMs; return; }
  const lead = st.lead, follow = pid, ln = st.leadTile, fn = n;
  const win = ln > fn ? lead : fn > ln ? follow : null;
  if (win) st.score[win]++;
  st.log.push({ set: st.set, round: st.round, lead, follow, ln, fn, win });
  if (st.sudden) {                                         // 한 수 승부: 다르면 끝, 같으면 그 타일을 뺀 채 계속
    if (win) return finish(st, win);
    if (!st.tiles[lead].length) return finish(st, rngOf(st).pick(st.pids), true);   // 아홉 수 내내 같으면 추첨
    st.round++;
    return startTurn(st, now);
  }
  if (st.round >= st.cfg.rounds) {
    const [a, b] = st.pids;
    if (st.score[a] !== st.score[b]) return finish(st, st.score[a] > st.score[b] ? a : b);
    return newSet(st, now, st.set > st.cfg.extSets);       // 연장 두 세트까지 비기면 한 수 승부로
  }
  st.round++;
  if (win) st.lead = win;                                  // 이긴 사람이 다음 선, 비기면 직전 선 유지
  startTurn(st, now);
}

export function applyAction(st, pid, a, ctx) {
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    // 공용 화면의 "대신 진행". 첫 선 지정을 30초 기다리지 않고 바로 추첨한다. 타일을 내는 단계는 30초 뒤 자동으로 처리되므로 대신 진행할 일이 없다.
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
    st.firstLead = a.who === 'me' ? pid : other(st, pid);
    st.lead = st.firstLead;
    startTurn(st, ctx.now);
    return ok();
  }
  if (a.t !== 'play') return fail('알 수 없는 입력입니다');
  if (st.phase !== 'lead' && st.phase !== 'follow') return fail('지금은 타일을 낼 수 없습니다');
  if (a.s !== st.set || a.r !== st.round) return fail('지난 차례의 입력입니다');
  const actor = st.phase === 'lead' ? st.lead : other(st, st.lead);
  if (pid !== actor) return fail('내 차례가 아닙니다');
  if (!st.tiles[pid].includes(a.n)) return fail('이미 쓴 타일입니다');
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
  play(st, actor, Math.min(...st.tiles[actor]), ctx.now);  // 시간 초과: 남은 최소 숫자
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

export function publicView(st) {
  const over = st.phase === 'over';
  const used = Object.fromEntries(st.pids.map((id) => [id, { B: 0, W: 0 }]));
  for (const id of st.pids) for (const n of allTiles()) if (!st.tiles[id].includes(n)) used[id][colorOf(n)]++;
  return {
    phase: st.phase, set: st.set, round: st.round, rounds: st.cfg.rounds, sudden: st.sudden,
    pids: st.pids, names: st.names, chooser: st.chooser, firstByLot: !!st.firstByLot, lead: st.lead, deadline: st.deadline,
    score: st.score, sets: st.sets, used,
    leadColor: st.phase === 'follow' ? colorOf(st.leadTile) : null,
    log: st.log.map((e) => ({ set: e.set, round: e.round, lead: e.lead, follow: e.follow, lc: colorOf(e.ln), fc: colorOf(e.fn), win: e.win, ...(over ? { ln: e.ln, fn: e.fn } : {}) })),
    winner: st.winner, byLot: st.byLot,
  };
}

export function playerView(st, pid) {
  return {
    tiles: st.tiles[pid],
    played: st.log.map((e) => ({ set: e.set, round: e.round, n: e.lead === pid ? e.ln : e.fn })),
    myLead: st.phase === 'follow' && st.lead === pid ? st.leadTile : null,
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
