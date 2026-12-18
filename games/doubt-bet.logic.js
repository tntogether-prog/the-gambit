// 의심 베팅 · 전원 동시 판정형 (QUESTIONS 58-가, G-1214-185851 2~3절).
// 자리는 처음 한 번 섞은 pids의 인덱스다. 도중에 빠져도 줄이지 않는다.
// 개인 패는 판정 전까지, 개인 표는 판정 순간까지만 필요하다. 공개 기록에는 원패를 남기지 않는다.
import { makeRng, rngOf, seedFrom } from '../core/rng.js';

export const UNIT = 2520; // 판정 자리 수 2~9의 공배수. 누계도 정수로 비교한다.
export const SYMBOLS = ['별', '달', '해'];

const SECONDS = { // 시작 인원별 선언, 대화·베팅, 공개. 이탈 뒤에도 처음 시간표를 쓴다.
  5: [30, 75, 15], 6: [25, 60, 15], 7: [20, 50, 15],
  8: [20, 40, 15], 9: [16, 38, 12], 10: [15, 33, 12],
};

function settings(n, config = {}) {
  const [d, b, s] = SECONDS[n];
  const ms = (value, limit) => Number.isSafeInteger(value) && value > 0 ? Math.min(value, 1000 * limit) : 1000 * limit;
  const showMs = ms(config.showMs, s);
  const countMs = Number.isSafeInteger(config.countMs) ? Math.max(0, config.countMs) : 3000;
  return { declareMs: ms(config.declareMs, d), betMs: ms(config.betMs, b), showMs,
    countMs: Math.min(countMs, showMs), gambit: null }; // 별도 도움 구매는 아직 쓰지 않는다.
}

function detailFor(n, config) {
  const cfg = SECONDS[n] && settings(n, config);
  return [
    '자리를 한 번 섞어 두 바퀴 돕니다. 한 사람씩 두 번 선언하고 나머지는 모두 베팅합니다.',
    '매판 별·달·해 중 하나를 같은 확률로 세 번 뽑습니다. 같은 기호가 여러 번 나올 수 있습니다. 내 패만 보입니다.',
    '선언자는 기호 하나와 최소 개수를 고릅니다. 최소 개수는 판 시작 인원수 또는 그보다 하나 많은 수입니다. 세 명만 남은 판은 4개와 5개 중 고릅니다.',
    '모두의 패에서 그 기호가 선언한 개수 이상이면 참입니다. 말은 자유롭게 하되 폰으로 확정한 선언과 베팅만 인정합니다. 한 번 확정하면 바꿀 수 없습니다.',
    '참이나 거짓에 1점 또는 2점을 거세요. 맞히면 건 만큼 얻고 틀리면 잃습니다. 총점이 음수여도 걸 수 있습니다.',
    cfg ? `${n}명은 2점권을 각자 ${n - 1}장 받습니다. 2점을 걸면 맞든 틀리든 한 장씩 씁니다.`
      : '2점권은 시작 인원보다 한 장 적게 받습니다. 2점을 걸면 맞든 틀리든 한 장씩 씁니다.',
    '선언자 점수는 오답자 수에서 정답자 수를 빼고 2를 곱한 뒤, 판 시작 때 선언자를 뺀 사람 수로 나눕니다. 베팅액은 관계없습니다.',
    '확정하지 않으면 2점을 잃습니다. 선언은 자동으로 정하고, 빠진 베팅은 정답과 오답에 세지 않으며 2점권도 쓰지 않습니다.',
    cfg ? `모두 ${2 * n}판입니다. 선언은 ${cfg.declareMs / 1000}초, 대화와 베팅은 ${cfg.betMs / 1000}초, 공개는 ${cfg.showMs / 1000}초입니다.`
      : '시작 인원에 맞춰 시간을 정합니다. 한 경기 최대 20분입니다.',
    '모두 확정하면 곧바로 기호별 합계와 각자 건 방향·점수, 손익과 총점을 공개합니다. 개인 패는 끝까지 공개하지 않습니다.',
    '연결이 끊겨도 확정한 선택은 유지됩니다. 중간에 빠진 사람은 그 판의 패와 선언만 남기고 베팅과 다음 차례는 뺍니다. 두 명만 남으면 끝낸 판까지만 셉니다.',
    '화면에는 소수 첫째 자리까지 표시하며, 반올림 전 총점이 높을수록 앞섭니다. 동점이면 맞힌 횟수, 직접 확정한 선언과 베팅 횟수, 처음 정해 둔 추첨 순으로 가릅니다. 한 번도 유효한 베팅이 없으면 순위를 내지 않습니다.',
  ];
}

export const meta = {
  id: 'doubt-bet', name: '의심 베팅', kind: 'main', source: '새 게임',
  minPlayers: 5, maxPlayers: 10, parity: 'any', needsOrder: true, away: true, drop: true,
  summary: '모두의 패를 추리해 선언을 맞히거나 남을 헷갈리게 해서 점수를 가장 많이 모으세요.',
  rules: [
    '판마다 내 기호 세 개를 보고 모두의 패에 별이나 달, 해가 몇 개 있을지 짐작하세요.',
    '한 명이 기호와 최소 개수를 부르면 나머지는 참이나 거짓에 1점 또는 2점을 겁니다. 딱 그 개수여도 참입니다.',
    '맞히면 건 만큼 얻고 틀리면 잃습니다. 선언자는 틀린 사람이 많을수록 유리합니다. 시간 안에 확정하지 않으면 2점을 잃습니다.',
  ],
  detail: detailFor(0), detailFor,
};

export function points(value) {
  if (value % UNIT === 0) return String(value / UNIT);
  // 표시할 때만 소수 첫째 자리까지 반올림한다. 순위와 누계는 원래 정수 단위를 쓴다.
  const tenths = Math.round(Math.abs(value) * 10 / UNIT);
  return (value < 0 && tenths ? '-' : '') + (tenths / 10).toFixed(1);
}

const ok = (note) => ({ ok: true, note });
const fail = (error) => ({ ok: false, error });
export const isOver = (st) => st.phase === 'over';
export const gbBreak = (st) => st.phase === 'show' && st.queue.length > 0;
export const activeIds = (st) => st.pids.filter((id) => !st.quit[id]);

export function createState({ players, config = {}, seed = 1, now = 0 }) {
  const N = players.length;
  if (N < meta.minPlayers || N > meta.maxPlayers) throw new RangeError('의심 베팅은 5~10명으로 시작합니다.');
  const seats = makeRng(`${seed}:seats`).shuffle(players);
  const indices = seats.map((_, i) => i);
  const st = {
    cfg: settings(N, config), N, pids: seats.map((p) => p.id), names: seats.map((p) => p.name),
    queue: [...indices, ...indices], lots: makeRng(`${seed}:lots`).shuffle(indices),
    rng: seedFrom(`${seed}:hands`), autoRng: seedFrom(`${seed}:auto`),
    score: Array(N).fill(0), hits: Array(N).fill(0), valid: Array(N).fill(0), tickets: Array(N).fill(N - 1),
    round: 0, seq: 0, hist: [], away: {}, quit: {}, end: null,
  };
  openRound(st, now);
  return st;
}

function openRound(st, now) {
  st.phase = 'declare';
  st.seq++;
  st.round++;
  st.caller = st.queue.shift();
  st.n = activeIds(st).length;
  st.low = Math.max(4, st.n);
  st.claim = null;
  st.bets = Array(st.N).fill(null);
  // 자동 선언은 매판 패와 다른 난수기로 미리 뽑는다. 자동 여부도 다음 판 패에 영향을 주지 않는다.
  const code = rngOf(st, 'autoRng').int(6);
  st.fallback = { color: code % 3, min: st.low + Math.floor(code / 3) };
  const rng = rngOf(st);
  st.hands = st.pids.map((id) => st.quit[id] ? null : [rng.int(3), rng.int(3), rng.int(3)]);
  st.until = now + st.cfg.declareMs;
  st.roundEnd = st.until + st.cfg.betMs + st.cfg.showMs;
}

function declare(st, now, claim) {
  st.claim = { ...(claim || st.fallback), auto: !claim };
  st.fallback = null;
  st.phase = 'bet';
  st.seq++;
  st.until = Math.min(now + st.cfg.betMs, st.roundEnd - st.cfg.showMs);
}

// 표는 자리 순으로 참 +1/+2, 거짓 −1/−2. null은 베팅 없음. 선언과 미제출은 공개 때 구분한다.
function settle(st, now) {
  const counts = [0, 0, 0];
  for (const hand of st.hands) if (hand) for (const color of hand) counts[color]++;
  const { caller, n, claim, bets } = st;
  const truth = counts[claim.color] >= claim.min;
  const delta = Array(st.N).fill(null);
  let right = 0, wrong = 0;
  st.pids.forEach((id, i) => {
    if (st.quit[id] || i === caller) return;
    const bet = bets[i];
    if (bet === null) { delta[i] = -2 * UNIT; return; }
    st.valid[i]++;
    const hit = (bet > 0) === truth;
    if (hit) { right++; st.hits[i]++; } else wrong++;
    delta[i] = (hit ? 1 : -1) * Math.abs(bet) * UNIT;
  });
  if (!st.quit[st.pids[caller]]) {
    if (!claim.auto) st.valid[caller]++;
    delta[caller] = claim.auto ? -2 * UNIT : 2 * (wrong - right) * (UNIT / (n - 1));
  }
  delta.forEach((value, i) => { if (value !== null) st.score[i] += value; });
  st.hist.push({ round: st.round, caller, n, claim, counts, truth, right, wrong, bets, delta });
  st.phase = 'show';
  st.seq++;
  st.hands = st.bets = null;
  st.until = Math.min(now + st.cfg.showMs, st.roundEnd);
}

function finish(st, end) {
  // 인원이 부족해 미결 판을 버릴 때는 이미 잠근 2점권도 돌린다. 점수·적중·유효 횟수는 공개 때만 바뀐다.
  if (st.bets) st.bets.forEach((bet, i) => { if (Math.abs(bet) === 2) st.tickets[i]++; });
  st.phase = 'over';
  st.seq++;
  st.end = end;
  st.round = st.hist.length;
  st.queue = [];
  st.hands = st.bets = st.claim = st.fallback = null;
  st.until = st.roundEnd = null;
}

function advance(st, now) {
  if (st.phase === 'declare') declare(st, now, null);
  else if (st.phase === 'bet') settle(st, now);
  else if (st.queue.length) openRound(st, now);
  else finish(st, 'done');
}

function checkEarly(st, now) {
  if (st.phase === 'bet' && st.pids.every((id, i) => i === st.caller || st.quit[id] || st.bets[i] !== null)) settle(st, now);
}

function hostAction(st, a, now) {
  if (a.t === 'force') {
    if (now >= st.until) return fail('이미 마감했습니다');
    advance(st, now);
    return ok();
  }
  if (!st.pids.includes(a.pid)) return fail('이 게임의 참가자가 아닙니다');
  if (a.t === 'away') {
    if (a.on) st.away[a.pid] = true; else delete st.away[a.pid];
    return ok();
  }
  if (a.t !== 'quit') return fail('알 수 없는 입력입니다');
  if (st.quit[a.pid]) return fail('이미 빠진 사람입니다');
  if (now >= st.until) return fail('이미 마감했습니다');
  const i = st.pids.indexOf(a.pid);
  st.quit[a.pid] = true;
  delete st.away[a.pid];
  st.queue = st.queue.filter((seat) => seat !== i);
  if (activeIds(st).length < 3) finish(st, 'few');
  else if (st.phase === 'declare' && st.caller === i) declare(st, now, null);
  else if (st.phase === 'bet') {
    // 발표한 기준과 배포한 패, 판정 자리 수는 그대로다. 이미 마감한 판의 표는 건드리지 않는다.
    st.bets[i] = null;
    checkEarly(st, now);
  }
  return ok('이 게임에서 뺐습니다');
}

export function applyAction(st, pid, a, { now }) {
  if (isOver(st)) return fail('게임이 끝났습니다');
  if (!a || typeof a !== 'object') return fail('알 수 없는 입력입니다');
  if (pid === '@host') return hostAction(st, a, now);
  const i = st.pids.indexOf(pid);
  if (i < 0 || st.quit[pid]) return fail('이 게임에 참가하고 있지 않습니다');
  if (a.t !== 'declare' && a.t !== 'bet') return fail('참가자가 할 수 없는 입력입니다');
  if (a.t !== st.phase || a.r !== st.round || a.seq !== st.seq) return fail('이번 차례의 입력이 아닙니다');
  if (now >= st.until) return fail('이미 마감했습니다');
  if (a.t === 'declare') {
    if (i !== st.caller) return fail('선언할 차례가 아닙니다');
    if (!Number.isInteger(a.color) || a.color < 0 || a.color >= SYMBOLS.length ||
        (a.min !== st.low && a.min !== st.low + 1)) return fail('기호와 최소 개수를 다시 골라 주세요');
    declare(st, now, { color: a.color, min: a.min });
  } else {
    if (i === st.caller || st.bets[i] !== null) return fail('지금은 베팅할 수 없습니다');
    if (typeof a.yes !== 'boolean' || (a.stake !== 1 && a.stake !== 2)) return fail('참이나 거짓과 걸 점수를 골라 주세요');
    if (a.stake === 2 && !st.tickets[i]) return fail('2점권을 다 썼습니다');
    if (a.stake === 2) st.tickets[i]--;
    st.bets[i] = a.yes ? a.stake : -a.stake;
    checkEarly(st, now);
  }
  delete st.away[pid];
  return ok('확정했습니다');
}

export function timers(st) {
  return isOver(st) ? [] : [{ id: `${st.phase}:${st.seq}`, at: st.until }];
}

export function onTimer(st, id, { now }) {
  // 늦게 깨어나도 다음 마감은 원래 시각 기준이다. 이전 단계 타이머가 다시 오면 무시한다.
  if (timers(st)[0]?.id === id && now >= st.until) advance(st, st.until);
}

export function shiftTime(st, ms) {
  if (isOver(st)) return;
  st.until += ms;
  st.roundEnd += ms;
}

// 유효 베팅이 하나도 없으면 추첨 순서도 드러내지 않는다.
export function standings(st) {
  const ranked = st.hist.some((h) => h.right + h.wrong > 0);
  const rows = st.pids.flatMap((id, i) => st.quit[id] ? [] : [{ i, score: st.score[i], hits: st.hits[i], valid: st.valid[i] }]);
  const compare = (a, b) => b.score - a.score || b.hits - a.hits || b.valid - a.valid;
  if (ranked) rows.sort((a, b) => compare(a, b) || st.lots.indexOf(a.i) - st.lots.indexOf(b.i));
  return rows.map((r, k) => ({ ...r, rank: ranked ? k + 1 : null,
    lot: ranked && rows.some((other) => other !== r && !compare(other, r)) }));
}

const claimOf = ({ color, min, auto }) => ({ color, min, auto });
function revealOf({ round, caller, n, claim, counts, truth, right, wrong, bets, delta }) {
  return { round, caller, n, claim: claimOf(claim), counts: counts.slice(), truth, right, wrong, bets: bets.slice(), delta: delta.slice() };
}

export function publicView(st) {
  const show = st.phase === 'show';
  const over = isOver(st);
  // 접수 표시 이외의 베팅 정보, 2점권, 원패, 난수는 보내지 않는다. last는 마감된 같은 판에만 붙인다.
  return {
    phase: st.phase, round: st.round, rounds: st.round + st.queue.length, seq: st.seq, N: st.N,
    n: st.n, low: st.low, caller: over ? null : st.caller, claim: st.claim && claimOf(st.claim),
    deadline: show ? null : st.until, until: show ? st.until : null, countMs: st.cfg.countMs,
    players: st.pids.map((id, i) => ({
      id, name: st.names[i], seat: i + 1, away: !!st.away[id] && !st.quit[id], quit: !!st.quit[id],
      done: st.phase === 'bet' && i !== st.caller && st.bets[i] !== null, score: st.score[i],
    })),
    last: show ? revealOf(st.hist[st.hist.length - 1]) : null,
    end: st.end, final: over ? { table: standings(st) } : null,
  };
}

export function playerView(st, pid) {
  const i = st.pids.indexOf(pid);
  if (i < 0 || st.quit[pid]) return { quit: true, canAct: false, seq: st.seq };
  const mine = st.bets ? st.bets[i] : null;
  return {
    seq: st.seq, i, quit: false, hand: st.hands ? st.hands[i].slice() : null, tickets: st.tickets[i], mine,
    canAct: st.phase === 'declare' ? i === st.caller : st.phase === 'bet' && i !== st.caller && mine === null,
  };
}

export function getResult(st) {
  const table = standings(st);
  const ranked = table.some((r) => r.rank !== null);
  const row = (i, label) => ({ ids: [st.pids[i]], name: st.names[i], label });
  const rankings = ranked ? table.map((r) => ({
    ...row(r.i, `${points(r.score)}점 · 적중 ${r.hits}회 · 확정 ${r.valid}회${r.lot ? ' · 추첨' : ''}`), rank: r.rank,
  })) : [];
  const unranked = ranked ? [] : table.map((r) => row(r.i, '유효 베팅 없음'));
  st.pids.forEach((id, i) => { if (st.quit[id]) unranked.push(row(i, '중간에 빠짐')); });
  const early = st.end === 'few' ? `두 명만 남아 마친 ${st.hist.length}판까지만 셌습니다. ` : '';
  const changed = Object.keys(st.quit).length ? ' 중간에 빠진 사람이 있어 베팅 기회가 달라질 수 있습니다.' : '';
  const rule = ranked ? '반올림 전 총점, 적중 횟수, 직접 확정한 횟수 순입니다.' : '유효한 베팅이 없어 순위를 정하지 않았습니다.';
  const draw = table.some((r) => r.lot) ? ' 동점은 시작 때 정한 추첨 순으로 갈랐습니다.' : '';
  return { rankings, unranked, eliminated: [], rewards: [], note: early + rule + draw + changed };
}
