// 거짓말 전달 · G-1214-190134 2~3절. 자리 번호는 끝까지 고정하고 화면에서만 1을 더한다.
// 한 차례는 send → judge → (몰래 보면 relay → final) → show. 확정하면 남은 시간은 버린다.
// 판정 전 손, 실물, 추첨 순서가 든 원본은 호스트에만 있다. 두 뷰는 아래에서 따로 조립한다.

import { makeRng, rngOf, seedFrom } from '../core/rng.js';

export const MARKS = ['문', '열쇠', '종', '등불'];

export const meta = {
  id: 'bluff-relay', name: '거짓말 전달', kind: 'main', source: '새 게임',
  minPlayers: 5, maxPlayers: 10, parity: 'any', needsOrder: true, away: true, drop: true,
  summary: '같은 표식이 쌓일수록 벌점이 커집니다. 벌점이 가장 적은 사람이 이깁니다.',
  rules: [
    '손에서 표식 하나를 숨겨 건네며 무엇인지 말하세요. 거짓말도 됩니다.',
    '받으면 참인지 거짓인지 고르세요. 맞히면 보낸 사람이, 틀리면 내가 표식을 떠안습니다.',
    '처음 받았다면 몰래 보고 다른 사람에게 넘길 수도 있습니다. 한 게임에 두 번뿐입니다.',
  ],
  detailFor,
  detail: [
    '다섯 명은 네 바퀴, 여섯 명 이상은 세 바퀴를 돕니다. 한 바퀴에 누구나 한 번씩 먼저 보냅니다.',
    '처음 순서는 추첨합니다. 먼저 보낸 횟수가 가장 적은 사람 중에서 직전 패자가 우선이고, 그 밖에는 처음 순서대로입니다.',
    '문, 열쇠, 종, 등불 중 세 장을 받습니다. 같은 종류가 나올 수 있습니다. 손에서 하나를 골라 보내면 바로 한 장을 새로 받습니다. 손에 없는 표식을 말해도 됩니다.',
    '이번 차례에 거쳐 간 사람에게는 보낼 수 없습니다. 다른 후보가 있으면 직전에 받은 사람도 뺍니다. 남은 후보 중 지목을 가장 적게 받은 사람과 그보다 한 번 더 받은 사람에게 보낼 수 있습니다.',
    '말은 자유롭게 하세요. 폰에서 확정한 선택만 인정하며 확정하면 곧바로 다음 단계로 넘어갑니다.',
    '처음 받은 사람만 몰래 보고 넘길 수 있습니다. 한 게임에 두 번, 한 차례에 한 번입니다. 누르면 취소할 수 없습니다. 같은 표식을 그대로 넘기되 말은 바꿔도 됩니다.',
    '마지막 말과 실제 표식이 같으면 참, 다르면 거짓입니다. 맞히면 마지막으로 보낸 사람이, 틀리면 판정한 사람이 떠안습니다. 상대는 대결 성공 한 번을 얻습니다.',
    '떠안은 표식은 손에 넣지 않습니다. 같은 종류의 첫 장은 벌점 1점, 두 번째는 2점, 세 번째는 3점이 더해져 합계 6점입니다.',
    '처음 보낼 때 시간을 넘기면 손은 그대로 두고 벌점 3점입니다. 받은 뒤 시간을 넘기면 몰래 본 경우에도 그 표식을 떠안고 벌점 1점을 더 받습니다. 양쪽 모두 대결 성공은 없습니다.',
    '벌점이 적은 순서입니다. 같으면 대결 성공이 많은 사람이 앞섭니다. 그다음은 직접 보내거나, 넘기거나, 판정한 유효 차례가 많은 순서입니다. 그래도 같으면 시작할 때 뽑은 순서로 정합니다.',
    '폰이 끊겨도 마감까지 돌아올 수 있습니다. 중간에 빠진 사람은 순위에서 빠집니다. 현재 대결 중인 사람이 빠지면 그 차례는 무효입니다. 쓴 손과 넘기기 기회, 지목 횟수는 그대로입니다.',
    '두 명 이하가 남으면 끝난 차례까지만 셉니다. 첫 전달 시간 초과만 있었거나 아무도 표식을 떠안지 않았다면 순위를 정하지 않습니다.',
  ],
};

// 인원별 초 단위 상한. 설정은 연습과 시험에서 단축할 수 있다. 실제 갬빗 결제·효과는 아직 없다.
const TIMES = {
  5: [17, 13, 10, 12, 8], 6: [19, 14, 11, 13, 9], 7: [16, 12, 10, 11, 8],
  8: [14, 11, 8, 10, 7], 9: [12, 10, 7, 9, 6], 10: [11, 9, 7, 7, 6],
};
const STAGES = ['send', 'judge', 'relay', 'final', 'show'];
const shorter = (x, max) => Number.isInteger(x) && x > 0 ? Math.min(x, max) : max;
const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
const isMark = (m) => Number.isInteger(m) && m >= 0 && m < MARKS.length;
const active = (st) => st.order.filter((i) => !st.players[i].quit);
const indexOf = (st, id) => st.players.findIndex((p) => p.id === id);

function settings(n, config) {
  const cfg = { laps: shorter(config.laps, n === 5 ? 4 : 3), gambit: null };
  STAGES.forEach((key, k) => { cfg[key + 'Ms'] = shorter(config[key + 'Ms'], TIMES[n][k] * 1000); });
  return cfg;
}

function detailFor(n, config = {}) {
  if (!TIMES[n]) return meta.detail;
  const cfg = settings(n, config);
  return [
    `${n}명이 ${cfg.laps}바퀴, 모두 ${n * cfg.laps}차례를 진행합니다. 한 바퀴에 누구나 한 번씩 먼저 보냅니다.`,
    `처음 보내기 ${cfg.sendMs / 1000}초, 첫 판단 ${cfg.judgeMs / 1000}초, 넘기기 ${cfg.relayMs / 1000}초, 마지막 판단 ${cfg.finalMs / 1000}초, 공개 ${cfg.showMs / 1000}초입니다.`,
    ...meta.detail.slice(1),
  ];
}

export function createState({ players, seed = 1, now = 0, config = {} }) {
  const n = players.length;
  if (n < meta.minPlayers || n > meta.maxPlayers) throw new RangeError('거짓말 전달은 5~10명이 시작할 수 있습니다');
  if (new Set(players.map((p) => p.id)).size !== n) throw new Error('중복 참가자가 있습니다');
  const cfg = settings(n, config);
  const turnMs = STAGES.reduce((total, key) => total + cfg[key + 'Ms'], 0);
  const seats = players.map((_, i) => i);
  const st = {
    cfg, turnMs, gameEnd: now + turnMs * n * cfg.laps,
    order: makeRng('first:' + seed).shuffle(seats),
    lots: makeRng('lots:' + seed).shuffle(seats),  // 선 순서와 별도 추첨. 끝까지 공개하지 않는다.
    rng: seedFrom('marks:' + seed),
    players: [], round: 0, seq: 0, lastTo: null, last: null, resolved: 0, end: null,
  };
  const rng = rngOf(st);
  st.players = players.map(({ id, name }) => {
    const hand = Array.from({ length: 3 }, () => rng.int(MARKS.length));
    return {
      id, name, hand, savedHand: hand.slice(), marks: MARKS.map(() => 0),
      leads: 0, received: 0, passes: 2, score: 0, wins: 0, plays: 0, away: false, quit: false,
    };
  });
  openTurn(st, now);
  return st;
}

// 저장된 손이 비면 마지막으로 정상 보충한 세 장을 사용한다. 난수를 더 뽑지 않는다.
function handOf(p) {
  return p.hand?.length === 3 && p.hand.every(isMark) ? p.hand : p.savedHand;
}

function nextLeader(st) {
  const seats = active(st).filter((i) => st.players[i].leads < st.cfg.laps);
  if (!seats.length) return null;
  const min = Math.min(...seats.map((i) => st.players[i].leads));
  const group = seats.filter((i) => st.players[i].leads === min);
  return group.includes(st.last?.loser) ? st.last.loser : group[0];
}

function stage(st, phase, now) {
  st.phase = phase;
  st.seq++;
  st.opened = now;
  st.until = Math.min(st.turnEnd, now + st.cfg[phase + 'Ms']);
}

function openTurn(st, now) {
  const lead = nextLeader(st);
  if (lead === null) return finish(st, 'done');
  st.players[lead].leads++; // 미발송, 무효도 한 차례로 센다.
  st.round++;
  st.path = [lead];
  st.claims = [];
  st.card = null;
  st.turnEnd = Math.min(st.gameEnd, now + st.turnMs);
  stage(st, 'send', now);
}

const actor = (st) => st.phase === 'show' || st.phase === 'over' ? null : st.path.at(-1);

// 직전 수신자를 먼저 제외한 뒤에 남은 사람들 중 최솟값을 잡아야 선택지가 사라지지 않는다.
export function targets(st) {
  let seats = active(st).filter((i) => !st.path.includes(i));
  if (seats.length >= 2) seats = seats.filter((i) => i !== st.lastTo);
  const min = Math.min(...seats.map((i) => st.players[i].received));
  return seats.filter((i) => st.players[i].received <= min + 1).sort((a, b) => a - b);
}

const mayPeek = (st) => st.phase === 'judge' && st.players[actor(st)].passes > 0 && targets(st).length > 0;

function send(st, a, now) {
  const first = st.phase === 'send';
  if (!targets(st).includes(a.to)) return fail('지금 보낼 수 있는 사람을 고르세요');
  if (!isMark(a.claim)) return fail('말할 표식을 고르세요');
  const p = st.players[actor(st)];
  if (first) {
    if (!Number.isInteger(a.slot) || a.slot < 0 || a.slot >= 3) return fail('손에서 한 장을 고르세요');
    const hand = handOf(p);
    if (hand?.length !== 3 || !hand.every(isMark)) return fail('저장된 손을 확인해 주세요');
    p.hand = hand.slice();
    st.card = p.hand[a.slot];
    p.hand[a.slot] = rngOf(st).int(MARKS.length);
    p.savedHand = p.hand.slice();
  }
  p.away = false;
  st.path.push(a.to);
  st.claims.push(a.claim);
  st.players[a.to].received++;
  st.lastTo = a.to;
  stage(st, first ? 'judge' : 'final', now);
  return ok('보냈습니다');
}

// 완결된 차례에 한 번만 정산한다. 무효면 소모된 손·기회·지목 이력만 유지한다.
// 미입력자는 참여에 넣지 않는다. 자동 패배에서 마지막으로 보낸 사람에게 성공을 주지 않는다.
function settle(st, now, reason, truth = null) {
  const receiver = actor(st), sender = st.path.at(-2);
  const last = {
    round: st.round, reason, path: st.path.slice(), claims: st.claims.slice(),
    truth, card: null, winner: null, loser: null, gain: 0,
  };
  if (reason === 'miss') {
    st.players[receiver].score += 3;
    last.gain = 3;
  } else if (reason !== 'void') {
    const manual = reason === 'judge';
    const right = manual && truth === (st.claims.at(-1) === st.card);
    last.card = st.card;
    last.loser = right ? sender : receiver;
    const loser = st.players[last.loser];
    last.gain = ++loser.marks[st.card] + (manual ? 0 : 1);
    loser.score += last.gain;
    if (manual) {
      last.winner = right ? receiver : sender;
      st.players[last.winner].wins++;
    }
    // 경로에는 중복이 없다. 보낸 사람 전원과 직접 판단한 마지막 사람만 참여로 센다.
    for (const seat of st.path) if (manual || seat !== receiver) st.players[seat].plays++;
    st.resolved++;
  }
  st.last = last;
  st.card = null;
  stage(st, 'show', now);
}

function finish(st, end) {
  st.phase = 'over';
  st.seq++;
  st.end = end;
  st.until = null;
  st.card = null;
  st.claims = [];
  st.path = [];
}

function expire(st, now) {
  if (st.phase === 'show') openTurn(st, now);
  else settle(st, now, st.phase === 'send' ? 'miss' : 'timeout');
}

function drop(st, i, now) {
  st.players[i].quit = true;
  st.players[i].away = false;
  if (active(st).length <= 2) return finish(st, 'few');
  if (st.phase === 'show') return; // 공개된 결과는 소급해 바꾸지 않는다.
  // 재전달을 마친 뒤에는 첫 발신자가 빠져도 마지막 두 사람의 대결은 계속된다.
  if (i === actor(st) || i === st.path.at(-2) || (st.phase === 'relay' && !targets(st).length)) {
    settle(st, now, 'void');
  }
}

export function applyAction(st, pid, a, { now }) {
  if (isOver(st)) return fail('게임이 끝났습니다');
  if (!a || typeof a.t !== 'string' || !Number.isFinite(now)) return fail('입력을 확인해 주세요');
  if (a.t === 'force' || a.t === 'quit' || a.t === 'away') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');
    if (a.t === 'force') {
      if (now >= st.until) return fail('이미 시간이 끝났습니다');
      expire(st, now);
      return ok();
    }
    const i = indexOf(st, a.pid);
    if (i < 0 || st.players[i].quit) return fail('이 게임의 참가자가 아닙니다');
    if (a.t === 'quit') drop(st, i, now);
    else st.players[i].away = !!a.on;
    return ok();
  }

  const seat = indexOf(st, pid);
  if (seat < 0 || st.players[seat].quit || seat !== actor(st)) return fail('지금은 내 차례가 아닙니다');
  if (a.r !== st.round || a.phase !== st.phase || a.seq !== st.seq) return fail('지난 차례의 입력입니다');
  if (now < st.opened || now >= st.until) return fail('입력 시간이 아닙니다');
  if ((a.t === 'send' || a.t === 'relay') && a.t === st.phase) return send(st, a, now);
  if (a.t === 'peek' && mayPeek(st)) {
    st.players[seat].passes--;
    st.players[seat].away = false;
    stage(st, 'relay', now);
    return ok('다른 사람에게 넘겨주세요');
  }
  if (a.t === 'judge' && (st.phase === 'judge' || st.phase === 'final') && typeof a.truth === 'boolean') {
    st.players[seat].away = false;
    settle(st, now, 'judge', a.truth);
    return ok();
  }
  return fail('지금 할 수 없는 선택입니다');
}

export const isOver = (st) => st.phase === 'over';
export const gbBreak = (st) => st.phase === 'show' && nextLeader(st) !== null;
const timerId = (st) => `br.${st.round}.${st.phase}.${st.seq}`;
export const timers = (st) => isOver(st) ? [] : [{ id: timerId(st), at: st.until }];

export function onTimer(st, id, { now }) {
  // 늦게 온 타이머가 다음 단계의 시각을 밀지 않게 원래 마감에서 이어 간다.
  if (!isOver(st) && id === timerId(st) && now >= st.until) expire(st, st.until);
}

export function shiftTime(st, ms) {
  if (isOver(st)) return;
  st.opened += ms;
  st.until += ms;
  st.turnEnd += ms;
  st.gameEnd += ms;
}

function standings(st) {
  const rows = st.players.map((p, i) => ({ i, p })).filter(({ p }) => !p.quit);
  const compare = (a, b) => a.p.score - b.p.score || b.p.wins - a.p.wins || b.p.plays - a.p.plays;
  if (st.resolved) rows.sort((a, b) => compare(a, b) || st.lots.indexOf(a.i) - st.lots.indexOf(b.i));
  return rows.map((r, k) => ({
    i: r.i, rank: st.resolved ? k + 1 : null,
    lot: !!st.resolved && rows.some((other) => other !== r && compare(other, r) === 0),
  }));
}

export function publicView(st) {
  const who = actor(st);
  const remaining = active(st).reduce((n, i) => n + st.cfg.laps - st.players[i].leads, 0);
  const h = st.last;
  return {
    phase: st.phase, seq: st.seq, actor: who, round: st.round, rounds: st.round + (isOver(st) ? 0 : remaining),
    deadline: who === null ? null : st.until, until: st.phase === 'show' ? st.until : null,
    path: st.path.slice(), claims: st.claims.slice(), next: st.phase === 'show' ? nextLeader(st) : null,
    players: st.players.map((p) => ({
      id: p.id, name: p.name, quit: p.quit, away: p.away, score: p.score, marks: p.marks.slice(),
      wins: p.wins, plays: p.plays, received: p.received, passes: p.passes,
    })),
    last: h && {
      round: h.round, reason: h.reason, path: h.path.slice(), claims: h.claims.slice(),
      truth: h.truth, card: h.card, winner: h.winner, loser: h.loser, gain: h.gain,
    },
    end: st.end, final: isOver(st) ? standings(st) : null,
  };
}

export function playerView(st, pid) {
  const i = indexOf(st, pid), p = st.players[i];
  if (!p || p.quit) return { quit: true, turn: null };
  const mine = i === actor(st);
  // 몰래 본 사람만 재접속 후에도 그 카드를 본다. 다음 수신자와 관전자는 끝까지 볼 수 없다.
  const peeked = (st.phase === 'relay' || st.phase === 'final') && st.path[1] === i;
  return {
    quit: false, turn: mine ? st.seq : null,
    hand: isOver(st) ? [] : handOf(p)?.slice() || [],
    card: peeked ? st.card : null,
    mayPeek: mine && mayPeek(st),
    targets: mine && (st.phase === 'send' || st.phase === 'relay') ? targets(st) : [],
  };
}

export function getResult(st) {
  const entry = (p) => ({ ids: [p.id], name: p.name });
  const unranked = st.players.filter((p) => p.quit).map((p) => ({ ...entry(p), label: '중간에 빠짐' }));
  const rankings = [];
  let note = st.end === 'few' ? '두 명 이하가 남아 끝난 차례까지만 셌습니다. ' : '';
  if (!st.resolved) {
    for (const p of st.players) if (!p.quit) unranked.push({ ...entry(p), label: '유효한 대결 없음' });
    note += '아무도 표식을 떠안지 않아 순위를 정하지 않았습니다.';
  } else {
    const rows = standings(st);
    for (const { i, rank, lot } of rows) {
      const p = st.players[i];
      rankings.push({ ...entry(p), rank, label: `벌점 ${p.score}점 · 성공 ${p.wins}회 · 참여 ${p.plays}회${lot ? ' · 추첨' : ''}` });
    }
    note += '벌점이 적은 순서입니다. 같으면 대결 성공, 유효 참여가 많은 사람이 앞섭니다.';
    if (rows.some((r) => r.lot)) note += ' 그래도 같은 사람은 추첨으로 정했습니다.';
  }
  return { rankings, unranked, eliminated: [], rewards: [], note };
}
