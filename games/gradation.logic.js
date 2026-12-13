// 그라데이션 (매뉴얼 09, 데블스 플랜 시즌 3 결승 진출전) 규칙.
// 통 일곱 개에 0~9를 왼쪽부터 같거나 커지게(합 30 이하, 같은 숫자는 두 번까지) 숨긴다. 통의 색은 가운데가 흰색이고
// 양 끝으로 갈수록 진해져서, 상대는 색만 보고 큰 쪽인지 작은 쪽인지 추리한다. 3명이면 이어서 두 대국을 이긴 사람이 올라간다.

import { rngOf } from '../core/rng.js';

export const meta = {
  id: 'gradation', name: '그라데이션', kind: 'prison', source: '매뉴얼 09',
  minPlayers: 2, maxPlayers: 3, parity: 'any', needsOrder: false,
  summary: '통 일곱 개에 숫자를 숨기고 하나씩 내서 큰 쪽이 1점입니다. 상대에게는 통의 색만 보입니다.',
  rules: [
    '세 명이면 두 사람이 겨루고 한 사람은 쉽니다.',
    '통 일곱 개에 0~9를 숨깁니다. 숫자는 왼쪽부터 작은 순서로 놓이고, 같은 숫자는 두 번까지, 합은 30 이하입니다.',
    '통은 양 끝이 가장 진하고 가운데가 흰색입니다. 선이 통 하나를 내면 상대는 그 색만 보고 자기 통을 냅니다.',
    '큰 쪽이 1점을 얻고 다음 선이 됩니다. 일곱 번 겨뤄 점수가 높은 사람이 그 대국을 이깁니다.',
    '세 명이면 이긴 사람이 쉬던 사람과 새로 겨룹니다. 두 대국을 연달아 이기면 결승에 갑니다.',
  ],
  // detail: 읽어 주지 않는 전체 규칙(동점, 시간 초과, 한도까지). 폰 "게임 설명"의 "자세한 규칙 보기"를 눌렀을 때만 보인다.
  detail: [
    '2명이면 한 대국만 해서 이긴 사람이 이깁니다. 3명이면 두 사람이 겨루고 한 사람은 쉽니다. 처음 겨룰 두 사람과 선은 추첨합니다.',
    '대국마다 5분 동안 통 일곱 개에 0~9를 하나씩 숨깁니다. 왼쪽부터 같거나 커지게, 같은 숫자는 두 번까지, 합은 30 이하입니다.',
    '통의 색은 왼쪽부터 진한 회색·회색·연한 회색·흰색·연한 회색·회색·진한 회색입니다. 정한 배치는 바꿀 수 없습니다.',
    '선이 통 하나를 내면 상대에게는 그 통의 색만 보입니다. 상대도 자기 통 하나를 내고(30초씩), 두 숫자를 함께 공개합니다.',
    '큰 쪽이 1점과 다음 선을 얻습니다. 같으면 점수 없이 선이 그대로 냅니다. 한번 낸 통은 치웁니다.',
    '일곱 번을 모두 겨뤄 점수가 높은 사람이 그 대국을 이깁니다. 동점이면 같은 두 사람이 새로 배치해서 다시 겨룹니다. 세 번 이어서 동점이면 마지막으로 숫자가 달랐던 비교에서 이긴 사람이, 숫자가 모두 같았으면 추첨으로 이깁니다.',
    '(3명일 때) 이긴 사람은 쉬던 사람과 새 대국을 하고 먼저 냅니다. 대국이 바뀌면 숫자를 새로 배치합니다.',
    '(3명일 때) 이어서 두 대국을 이긴 사람이 결승에 가고, 나머지 두 사람은 탈락합니다. 비긴 대국은 연승을 끊지 않습니다. 12대국이 지나도 없으면 대국 승수, 점수 합, 추첨 순으로 정합니다.',
    '5분 안에 배치하지 않으면 0·1·2·3·4·5·6이 됩니다. 30초 안에 내지 않으면 남은 통 가운데 가장 왼쪽 통이 나갑니다.',
  ],
};

// placeMs: 배치 5분. pickMs: 통 내기 30초. showMs: 공개한 숫자를 보여 주는 시간. betweenMs: 대국 결과를 보여 주고 다음 대국으로 넘어가는 시간.
// maxMatches: 3명일 때 대국 수 한도(매뉴얼의 "전체 12대국"). sumMax: 일곱 수의 합 한도.
const DEFAULTS = { placeMs: 300000, pickMs: 30000, showMs: 6000, betweenMs: 12000, maxMatches: 12, sumMax: 30 };
export const CUPS = 7;
/** 통 번호(0~6, 왼쪽부터) → 색 번호. 0 진한 회색, 1 회색, 2 연한 회색, 3 흰색. */
export const COLORS = [0, 1, 2, 3, 2, 1, 0];
export const COLOR_NAMES = ['진한 회색', '회색', '연한 회색', '흰색'];
export const FALLBACK = [0, 1, 2, 3, 4, 5, 6];
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });

/** 배치가 규칙에 맞는지 본다. 맞으면 null, 아니면 이유. */
export function checkPlacement(nums, sumMax = DEFAULTS.sumMax) {
  if (!Array.isArray(nums) || nums.length !== CUPS || nums.some((n) => !Number.isInteger(n) || n < 0 || n > 9)) return '통 일곱 개에 0~9를 하나씩 넣어 주세요';
  for (let i = 1; i < CUPS; i++) if (nums[i] < nums[i - 1]) return '왼쪽부터 같거나 커져야 합니다';
  for (let n = 0; n <= 9; n++) if (nums.filter((x) => x === n).length > 2) return '같은 숫자는 두 번까지만 쓸 수 있습니다';
  const sum = nums.reduce((a, b) => a + b, 0);
  if (sum > sumMax) return `합이 ${sum}입니다. ${sumMax} 이하여야 합니다`;
  return null;
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const st = { rng: seed >>> 0 };
  const rng = rngOf(st);
  const ids = rng.shuffle(players.map((p) => p.id));                  // 추첨: 앞의 두 사람이 첫 대국, 맨 앞이 선
  const lot = rng.shuffle(ids.slice());                               // 끝까지 가릴 수 없을 때 쓰는 사전 추첨(앞이 위)
  Object.assign(st, {
    cfg: { placeMs: cfg.placeMs, pickMs: cfg.pickMs, showMs: cfg.showMs, betweenMs: cfg.betweenMs, maxMatches: cfg.maxMatches, sumMax: cfg.sumMax },
    ids, lot, three: ids.length === 3,
    names: Object.fromEntries(players.map((p) => [p.id, p.name])),
    matchNo: 0, pair: [], waiting: null, phase: 'place', deadline: null,
    lead: null, round: 0, nums: {}, auto: {}, used: {}, pend: null, score: {}, plays: [],
    drawRun: 0,                                                       // 지금 두 사람이 이어서 비긴 대국 수
    wins: Object.fromEntries(ids.map((id) => [id, 0])),              // 이긴 대국 수
    points: Object.fromEntries(ids.map((id) => [id, 0])),            // 모든 대국에서 얻은 점수의 합
    champ: null, streak: 0,                                           // 방금 이긴 사람과 그 사람이 이어서 이긴 대국 수
    history: [],                                                      // 끝난 대국: { no, a, b, sa, sb, win, how }
    last: null, next: null, winner: null, how: null, capRows: null,
  });
  openMatch(st, [ids[0], ids[1]], ids[0], ids[2] || null, now);
  return st;
}

const otherOf = (st, id) => st.pair.find((x) => x !== id);
const actorOf = (st) => (st.phase === 'lead' ? st.lead : st.phase === 'follow' ? otherOf(st, st.lead) : null);

/** 새 대국을 연다. 숫자는 대국마다 새로 배치하고, 지난 대국의 통이나 점수는 가져오지 않는다. */
function openMatch(st, pair, lead, waiting, now) {
  const [a, b] = pair;
  Object.assign(st, {
    matchNo: st.matchNo + 1, pair, waiting, lead, round: 0, pend: null, plays: [],
    nums: { [a]: null, [b]: null }, auto: { [a]: false, [b]: false },
    used: { [a]: Array(CUPS).fill(false), [b]: Array(CUPS).fill(false) },
    score: { [a]: 0, [b]: 0 },
    phase: 'place', deadline: now + st.cfg.placeMs, next: null,
  });
}

function startRound(st, now) { Object.assign(st, { phase: 'lead', pend: null, deadline: now + st.cfg.pickMs }); }

/** 배치 마감: 내지 않은 사람은 딜러가 미리 정한 0·1·2·3·4·5·6이 된다. */
function closePlacement(st, now) {
  for (const id of st.pair) if (!st.nums[id]) { st.nums[id] = FALLBACK.slice(); st.auto[id] = true; }
  startRound(st, now);
}

function pick(st, pid, i, now, auto = false) {
  if (st.phase === 'lead') { st.pend = { by: pid, i, auto }; st.phase = 'follow'; st.deadline = now + st.cfg.pickMs; return; }
  const lead = st.lead, follow = pid, li = st.pend.i, fi = i;
  const ln = st.nums[lead][li], fn = st.nums[follow][fi];
  st.used[lead][li] = true;
  st.used[follow][fi] = true;
  const win = ln > fn ? lead : fn > ln ? follow : null;
  if (win) { st.score[win]++; st.lead = win; }                        // 큰 쪽이 1점과 다음 선. 같으면 점수도 선도 그대로
  st.plays.push({ lead, follow, li, fi, ln, fn, win, la: st.pend.auto, fa: auto });
  Object.assign(st, { pend: null, phase: 'show', deadline: now + st.cfg.showMs });
}

/** 시간 초과: 남은 통 가운데 가장 왼쪽 통을 낸다. */
function autoPick(st, now) {
  const pid = actorOf(st);
  pick(st, pid, st.used[pid].indexOf(false), now, true);
}

function finish(st, winner, how) {
  Object.assign(st, { winner, how, phase: 'over', deadline: null, next: null });
}

/** 12대국이 지나도 이어서 두 번 이긴 사람이 없을 때: 대국 승수, 모든 대국의 점수 합, 사전 추첨 순. */
function finishByCap(st) {
  st.capRows = st.ids.map((id) => ({ id, wins: st.wins[id], points: st.points[id] }))
    .sort((x, y) => y.wins - x.wins || y.points - x.points || st.lot.indexOf(x.id) - st.lot.indexOf(y.id));
  finish(st, st.capRows[0].id, 'cap');
}

function endMatch(st, now) {
  const [a, b] = st.pair;
  const sa = st.score[a], sb = st.score[b];
  st.points[a] += sa;
  st.points[b] += sb;
  let win = sa > sb ? a : sb > sa ? b : null, how = win ? 'score' : null;
  if (!win && st.drawRun >= 2) {                                      // 두 번 이어서 비긴 뒤 세 번째도 동점: 마지막으로 숫자가 달랐던 비교의 승자, 모두 같았으면 추첨
    const lastDiff = st.plays.slice().reverse().find((p) => p.win);
    win = lastDiff ? lastDiff.win : st.lot.find((id) => st.pair.includes(id));
    how = lastDiff ? 'last' : 'lot';
  }
  const rec = { no: st.matchNo, a, b, sa, sb, win, how };
  st.history.push(rec);
  st.last = { ...rec, nums: { [a]: st.nums[a].slice(), [b]: st.nums[b].slice() } };
  if (!win) {                                                          // 동점: 같은 두 사람이 새로 배치해서 다시 겨룬다. 선은 쥐고 있던 사람이 그대로
    st.drawRun++;
    if (st.three && st.matchNo >= st.cfg.maxMatches) return finishByCap(st);
    st.next = { pair: [a, b], lead: st.lead, waiting: st.waiting };
    return Object.assign(st, { phase: 'between', deadline: now + st.cfg.betweenMs });
  }
  const lose = win === a ? b : a;
  st.wins[win]++;
  st.drawRun = 0;
  st.streak = st.champ === win ? st.streak + 1 : 1;
  st.champ = win;
  if (!st.three) return finish(st, win, 'duel');
  if (st.streak >= 2) return finish(st, win, 'streak');
  if (st.matchNo >= st.cfg.maxMatches) return finishByCap(st);
  st.next = { pair: [win, st.waiting], lead: win, waiting: lose };    // 이긴 사람이 쉬던 사람과 겨루고 먼저 낸다
  Object.assign(st, { phase: 'between', deadline: now + st.cfg.betweenMs });
}

function afterShow(st, now) {
  if (st.round < CUPS - 1) { st.round++; return startRound(st, now); }
  endMatch(st, now);
}

export function applyAction(st, pid, a, ctx) {
  const now = ctx.now;
  if (a.t === 'force') {                                              // 공용 화면의 "대신 진행": 기다리는 시간을 지금 끝낸다
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    if (st.phase === 'place') { closePlacement(st, now); return ok('배치를 마감했습니다'); }
    if (st.phase === 'lead' || st.phase === 'follow') { autoPick(st, now); return ok('가장 왼쪽 통을 냈습니다'); }
    if (st.phase === 'show') { afterShow(st, now); return ok(); }
    if (st.phase === 'between') { openMatch(st, st.next.pair, st.next.lead, st.next.waiting, now); return ok(); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (!st.ids.includes(pid)) return fail('이 게임의 참가자가 아닙니다');
  if (st.phase === 'over') return fail('게임이 끝났습니다');
  if (!st.pair.includes(pid)) return fail('이번 대국은 쉬는 차례입니다');
  if (a.t === 'place') {
    if (st.phase !== 'place') return fail('지금은 배치할 수 없습니다');
    if (a.m !== st.matchNo) return fail('지난 대국의 입력입니다');
    if (st.nums[pid]) return fail('이미 배치를 마쳤습니다. 바꿀 수 없습니다');
    if (now >= st.deadline) return fail('제한시간이 끝났습니다');
    const bad = checkPlacement(a.nums, st.cfg.sumMax);
    if (bad) return fail(bad);
    st.nums[pid] = a.nums.slice();
    if (st.pair.every((id) => st.nums[id])) startRound(st, now);      // 둘 다 마치면 5분을 기다리지 않고 시작한다
    return ok();
  }
  if (a.t !== 'pick') return fail('알 수 없는 입력입니다');
  if (st.phase !== 'lead' && st.phase !== 'follow') return fail('지금은 통을 낼 수 없습니다');
  if (a.m !== st.matchNo || a.r !== st.round) return fail('지난 차례의 입력입니다');
  if (pid !== actorOf(st)) return fail('내 차례가 아닙니다');
  if (now >= st.deadline) return fail('제한시간이 끝났습니다');
  if (!Number.isInteger(a.i) || a.i < 0 || a.i >= CUPS) return fail('낼 통을 골라 주세요');
  if (st.used[pid][a.i]) return fail('이미 낸 통입니다');
  pick(st, pid, a.i, now);
  return ok();
}

const timerId = (st) => ({ place: `p${st.matchNo}`, lead: `l${st.matchNo}.${st.round}`, follow: `f${st.matchNo}.${st.round}`, show: `s${st.matchNo}.${st.round}`, between: `b${st.matchNo}` })[st.phase];

export function timers(st) {
  return st.phase === 'over' ? [] : [{ id: timerId(st), at: st.deadline }];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'over' || id !== timerId(st)) return;
  const now = ctx.now;
  if (st.phase === 'place') closePlacement(st, now);
  else if (st.phase === 'lead' || st.phase === 'follow') autoPick(st, now);
  else if (st.phase === 'show') afterShow(st, now);
  else openMatch(st, st.next.pair, st.next.lead, st.next.waiting, now);
}

export function shiftTime(st, ms) { if (st.deadline) st.deadline += ms; }

/** 남은 통을 색별로 센 것: [진한 회색, 회색, 연한 회색, 흰색]. 어느 쪽(왼쪽·오른쪽) 통이 남았는지는 내보내지 않는다. out은 방금 내서 색이 알려진 통. */
const leftByColor = (used, out = -1) => { const n = [0, 0, 0, 0]; used.forEach((u, i) => { if (!u && i !== out) n[COLORS[i]]++; }); return n; };

export function publicView(st) {
  return {
    phase: st.phase, three: st.three, matchNo: st.matchNo, maxMatches: st.three ? st.cfg.maxMatches : null,
    ids: st.ids, names: st.names, pair: st.pair, waiting: st.waiting, lead: st.lead, cur: actorOf(st), round: st.round, deadline: st.deadline,
    placed: Object.fromEntries(st.pair.map((id) => [id, !!st.nums[id]])),
    auto: st.phase === 'place' ? {} : { ...st.auto },
    score: st.score,
    left: Object.fromEntries(st.pair.map((id) => [id, leftByColor(st.used[id], st.pend && st.pend.by === id ? st.pend.i : -1)])),
    pend: st.phase === 'follow' ? { by: st.pend.by, c: COLORS[st.pend.i], auto: st.pend.auto } : null,   // 선이 낸 통은 색만 나간다
    plays: st.plays.map((p) => ({ lead: p.lead, follow: p.follow, lc: COLORS[p.li], fc: COLORS[p.fi], ln: p.ln, fn: p.fn, win: p.win, la: p.la, fa: p.fa })),
    drawRun: st.drawRun, wins: st.wins, points: st.points, champ: st.champ, streak: st.streak, history: st.history,
    last: st.phase === 'between' || st.phase === 'over' ? st.last : null,
    next: st.next, winner: st.winner, how: st.how, capRows: st.capRows,
  };
}

export function playerView(st, pid) {
  const playing = st.pair.includes(pid);
  if (!playing) return { playing: false };
  return {
    playing: true, nums: st.nums[pid] ? st.nums[pid].slice() : null, auto: !!st.auto[pid], used: st.used[pid].slice(),
    myPick: st.pend && st.pend.by === pid ? st.pend.i : null,
  };
}

export const isOver = (st) => st.phase === 'over';

const HOW = { last: '세 번 이어서 동점이라 마지막으로 숫자가 달랐던 비교의 승자로 정함', lot: '세 번 이어서 동점이고 숫자도 모두 같아 미리 뽑아 둔 추첨으로 정함' };

export function getResult(st) {
  const w = st.winner;
  const notes = [`대국 기록 ${st.history.map((h) => `${st.names[h.a]} ${h.sa}:${h.sb} ${st.names[h.b]}`).join(' / ')}`];
  for (const h of st.history) if (HOW[h.how]) notes.push(`${h.no}번째 대국: ${HOW[h.how]}.`);
  if (!st.three) {
    const l = st.ids.find((id) => id !== w);
    const h = st.history[st.history.length - 1];
    const [sw, sl] = h.a === w ? [h.sa, h.sb] : [h.sb, h.sa];
    return {
      rankings: [
        { ids: [w], name: st.names[w], rank: 1, label: h.how === 'lot' ? `추첨 승 · ${sw} 대 ${sl}` : `승리 · ${sw} 대 ${sl}` },
        { ids: [l], name: st.names[l], rank: 2, label: '패배' },
      ],
      unranked: [], eliminated: [l], rewards: [], note: notes.join(' '),
    };
  }
  const losers = st.ids.filter((id) => id !== w);
  if (st.how === 'cap') notes.push(`${st.cfg.maxMatches}대국이 지나도 이어서 두 번 이긴 사람이 없어, 대국 승수와 점수 합, 사전 추첨 순으로 정했습니다.`);
  return {
    rankings: [
      { ids: [w], name: st.names[w], rank: 1, label: st.how === 'streak' ? '결승 진출 · 이어서 두 대국 승리' : `결승 진출 · 대국 ${st.wins[w]}승, 점수 합 ${st.points[w]}` },
      ...losers.map((id) => ({ ids: [id], name: st.names[id], rank: 2, label: `탈락 · 대국 ${st.wins[id]}승` })),
    ],
    unranked: [], eliminated: losers, rewards: [], note: notes.join(' '),
  };
}
