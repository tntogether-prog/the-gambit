// 네모 세기 (매뉴얼 01) 규칙.
// 합이 목표 숫자가 되는 직사각형의 총개수를 먼저 맞히는 게임. 첫 정답에 문제를 닫는다.
// 결정 사항 반영: 숫자 입력 제출, 기회는 문제마다 한 번(모두 틀리면 정답을 공개하고 다음 문제), 정답 2회면 통과,
// 통과 단위가 절반(홀수면 올림)이면 종료, 통과 순서가 순위, 문제는 30개.
// 문제가 닫히면 풀이를 15초 보여 주고 3, 2, 1을 센 뒤 다음 문제를 연다. 통과하지 않은 사람이 모두 "준비 완료"를 누르면 15초를 기다리지 않는다(사용자 결정 12/06).
// 그만둔 사람(폰의 "이 게임 그만하기")과 자리를 비운 사람(폰 연결이 끊겨 공용 화면이 알려 준 사람)은 기다리지 않는다(12/11 실전: 8명 중 2명이 빠져 진행이 막혔다).
//   "모두 오답"과 "준비 완료"는 남아 있는 사람만으로 따진다. 그만둔 사람은 이 게임에서 통과하지 못하고, 자리를 비운 사람은 돌아오면 그대로 이어 한다.

import { BOARDS } from './square-count.boards.js';
import { makeQuestion, planFor, KINDS, EASY, HARD } from './square-count.gen.js';
import { rngOf } from '../core/rng.js';
import { ceilHalf } from '../core/util.js';

// C-1214-181500. 한 팀이라도 있으면 이 게임 전체에서 예비 답을 쓰지 않는다.
const offersBackup = (cfg) => !!cfg.gbEnabled && !cfg.units?.some((group) => group.length !== 1);

export const meta = {
  id: 'square-count', name: '네모 세기', kind: 'main', source: '매뉴얼 01',
  minPlayers: 2, maxPlayers: 20, parity: 'any', needsOrder: true,
  away: true,                 // 폰 연결이 오래 끊긴 참가자를 공용 화면이 알려 주면(입력 'away') 그 사람을 기다리지 않는다
  drop: true,                 // 게임 도중 공용 화면에서 참가자를 이 게임에서 뺄 수 있다(입력 'quit'에 pid를 적어 보낸다)
  // 설명은 세 문장 안팎이다(요약 한 줄 + 규칙 두 줄). 사용자 결정 12/11: 플레이어 입장에서 필요한 것만 짧게.
  // 판이 어떻게 만들어지는지, 문제 수, 제한시간, 풀이를 보여 주는 시간은 적지 않는다(화면에 그때그때 나온다).
  summary: '숫자판에서 합이 목표 숫자가 되는 네모가 모두 몇 개인지 세어, 폰에 개수를 입력하세요.',
  rules: [
    '한 칸짜리도, 서로 겹치는 네모도, 0이 끼어 있는 네모도 모두 따로 셉니다.',
    '가장 먼저 맞힌 한 사람만 1점이고, 답은 문제마다 한 번만 낼 수 있습니다. 2점이면 통과, 절반이 통과하면 끝납니다.',
  ],
  rulesFor(n, cfg = {}) {
    return offersBackup(cfg) ? [...meta.rules, '개인전에서는 다른 숫자 하나를 예비 답으로 함께 낼 수 있습니다. 첫 답이 틀릴 때만 갬빗 2개를 씁니다.'] : meta.rules;
  },
  detailFor(n, cfg = {}) {
    return offersBackup(cfg) ? [...meta.rulesFor(n, cfg),
      '예비 답은 한 게임에 한 번 쓸 수 있습니다. 첫 답이 틀렸을 때 예비 답을 곧바로 채점하며, 예비 답이 맞든 틀리든 갬빗 2개를 씁니다.',
      '첫 답이 맞거나 누군가 먼저 맞혀 문제가 닫히면 갬빗과 사용 기회가 그대로 남습니다.',
    ] : meta.detail;
  },
};

// attempts: 한 문제에 답을 낼 수 있는 횟수. 1이면 틀린 사람은 그 문제에 다시 못 내고, 통과하지 않은 사람이 모두 틀리면 문제를 닫는다(사용자 결정 12/05).
//           0이면 횟수 제한 없이 틀릴 때마다 lockMs 동안 잠근다(예전 방식).
// gapMs: 문제 사이 시간(결과와 풀이 공개 + 카운트다운). countMs: 그 가운데 마지막 카운트다운(3, 2, 1) 시간. 첫 문제 앞에는 카운트다운만 한다.
//        기본값 18초는 풀이 15초 + 카운트다운 3초다. 통과하지 않은 사람이 모두 "준비 완료"(ready)를 누르면 바로 카운트다운으로 넘어간다.
// mainCount: 준비하는 문제 수. 화면의 "문제 n / 30"과 첫 문제 앞의 안내에 나온다.
// source: 'gen'이면 문제를 매번 새로 만들고(square-count.gen.js), 'manual'이면 매뉴얼 부록 판을 1번부터 순서대로 낸다.
// order: 'easy'(기본)면 작은 판 다섯 가지(3×3, 4×4, 1 가득, 곱셈, 음수)만 번호 순으로 되풀이한다(사용자 결정 12/11, square-count.gen.js의 EASY).
//        'levels'면 예전 순서다: 몸풀기 뒤에 구조가 있는 판이 단계를 올려 가며 나온다. 아래 ramp와 kinds는 그 순서에서만 쓰인다.
// easy: 쉬운 순서에서 도는 판의 목록. 비워 두면 EASY. 빼고 싶은 판은 지운다(예: 곱셈 판을 빼려면 ['num3', 'num4', 'ones', 'neg']).
// hard: 쉬운 순서에 가끔 끼는 어려운 문제(한 단계 큰 판). 비워 두면 HARD(10번부터 다섯 문제에 한 번, 30문제 중 5문제). false면 어려운 문제를 내지 않는다.
//       바꾸려면 { from: 12, every: 6, kinds: ['ones', 'neg'] }처럼 적는다.
// ramp: 몸풀기 판(3×3, 4×4)이 끝나는 문제 번호 [3×3의 끝, 4×4의 끝]. 비워 두면 인원에 맞춰 정한다(square-count.gen.js의 planFor).
// kinds: 몸풀기 뒤에 나오는 "구조가 있는 판"의 순서. 비워 두면 1 가득 → 곱셈 → 음수 → 덩어리 → 같은 숫자 묶음(square-count.gen.js의 KINDS).
const DEFAULTS = { qMs: 300000, attempts: 1, lockMs: 30000, need: 2, gapMs: 18000, countMs: 3000, mainCount: 30, passCount: null, source: 'gen', order: 'easy', easy: null, hard: null, ramp: null, kinds: null };

/** 규칙 안내에 보여 줄 예시 문제(매뉴얼 부록 1번 판). 본게임에는 나오지 않는다. */
export const EXAMPLE = { grid: BOARDS[0].grid, target: BOARDS[0].target };
const ok = (note) => ({ ok: true, note });
const wrong = (note) => ({ ok: true, note, bad: true });   // 입력은 받아들였지만 틀렸다(폰에 붉은 알림으로 뜬다)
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

/** 어려운 문제 계획. 설정에 적은 것만 바꾸고 나머지는 HARD를 따른다. */
function hardPlan(over) {
  const o = over && typeof over === 'object' ? over : {};
  return {
    from: Number.isInteger(o.from) && o.from >= 1 ? o.from : HARD.from,
    every: Number.isInteger(o.every) && o.every >= 1 ? o.every : HARD.every,
    kinds: (Array.isArray(o.kinds) && o.kinds.length ? o.kinds : HARD.kinds).slice(),
  };
}

export function createState({ players, config = {}, seed = 1, now }) {
  const cfg = { ...DEFAULTS, ...config };
  const names = Object.fromEntries(players.map((p) => [p.id, p.name]));
  const groups = Array.isArray(cfg.units) && cfg.units.length ? cfg.units : players.map((p) => [p.id]);
  const units = groups.map((members, i) => ({ id: 'u' + (i + 1), members, name: members.map((id) => names[id]).join('·') }));
  const goal = cfg.passCount || ceilHalf(units.length);
  const plan = planFor(goal * cfg.need);              // 게임이 끝나는 데 필요한 최소 문제 수에 맞춘 출제 계획
  const st = {
    cfg: {
      qMs: cfg.qMs, attempts: Number.isInteger(cfg.attempts) && cfg.attempts > 0 ? cfg.attempts : 0, lockMs: cfg.lockMs,
      ...(cfg.tieBreak ? { tieBreak: true } : {}),
      need: cfg.need, gapMs: cfg.gapMs, countMs: Math.min(cfg.countMs, cfg.gapMs),
      source: cfg.source === 'manual' ? 'manual' : 'gen',
      order: cfg.order === 'levels' ? 'levels' : 'easy',
      easy: Array.isArray(cfg.easy) && cfg.easy.length ? cfg.easy.slice() : EASY,
      hard: cfg.hard === false ? null : hardPlan(cfg.hard),
      ramp: Array.isArray(cfg.ramp) && cfg.ramp.length >= 2 ? cfg.ramp.slice(0, 2) : plan.ramp,
      kinds: Array.isArray(cfg.kinds) ? cfg.kinds : KINDS,
      mainCount: cfg.source === 'manual' ? Math.min(cfg.mainCount, BOARDS.length) : cfg.mainCount,
    },
    units, who: Object.fromEntries(units.flatMap((u) => u.members.map((id) => [id, u.id]))),
    goal,
    qi: -1, q: null, phase: 'gap', gapUntil: null,
    score: Object.fromEntries(units.map((u) => [u.id, 0])),
    tsum: Object.fromEntries(units.map((u) => [u.id, 0])),
    ...(cfg.tieBreak ? { seriesRounds: 0, seriesQuestions: 0, noScoreStreak: 0 } : {}),
    passed: [], fills: [], lock: {}, used: {}, ready: {}, tries: {}, quit: {}, away: {}, last: null, rng: seed >>> 0,
  };
  st.gapUntil = now + st.cfg.countMs;                 // 첫 문제 앞: 3, 2, 1 카운트다운
  return st;
}

// 득점 성공 시 연속 무득점 한도를 초기화한다. 별도로 한 자리 30문제 한도는 유지.
const tieLimit = st => st.cfg.tieBreak && (st.seriesQuestions >= 30 || (st.noScoreStreak || 0) >= 5);

function openNext(st, now) {
  st.qi++;
  st.lock = {};
  st.used = {};
  st.ready = {};
  if (st.qi >= st.cfg.mainCount || tieLimit(st)) return finishByExhaustion(st);
  if (st.cfg.tieBreak) st.seriesQuestions++;
  const board = st.cfg.source === 'manual' ? BOARDS[st.qi]
    : makeQuestion(rngOf(st), st.qi + 1, {
      easy: st.cfg.order === 'easy' ? st.cfg.easy : null,                                             // 예전 판에서 저장된 방(order가 없다)은 예전 순서로 이어 간다
      hard: st.cfg.hard || null,
      ramp: Array.isArray(st.cfg.ramp) && st.cfg.ramp.length >= 2 ? st.cfg.ramp : undefined, kinds: st.cfg.kinds || undefined,
    });
  const rects = solve(board.grid, board.target);
  // how: 풀이(구조가 있는 판에만 있다). 문제가 닫힐 때 정답과 함께 공개한다. 정답 개수는 언제나 전수 계산(solve)이 기준이다.
  st.q = { n: board.n, grid: board.grid, target: board.target, kind: board.kind || 'num', openAt: now, deadline: now + st.cfg.qMs, answer: rects.length, rects, how: board.how || null };
  st.phase = 'q';
  st.gapUntil = null;
}

/** why: 문제가 닫힌 까닭. 'correct' 정답, 'time' 시간 초과, 'allwrong' 모두 오답, 'skip' 공용 화면에서 넘김. */
function closeQuestion(st, now, winner, by, why) {
  const q = st.q;
  st.last = { qi: st.qi, n: q.n, grid: q.grid, target: q.target, kind: q.kind, answer: q.answer, rects: q.rects, how: q.how || null, winner, by, why, ms: winner ? now - q.openAt : null };
  st.q = null;
  st.ready = {};
  if (st.cfg.tieBreak) st.noScoreStreak = winner ? 0 : (st.noScoreStreak || 0) + 1;
  if (st.passed.length >= st.goal || nobodyLeft(st)) { st.phase = 'over'; return; }
  st.phase = 'gap';
  st.gapUntil = now + st.cfg.gapMs;
}

/** 그만둔 쪽인지(구성원이 모두 "이 게임 그만하기"를 눌렀다). 이 게임이 끝날 때까지 되돌릴 수 없다. 예전 판에서 저장된 방에는 quit·away 칸이 없다. */
const hasQuit = (st, u) => u.members.every((id) => (st.quit || {})[id]);
/** 지금 없는 쪽인지: 구성원이 모두 그만뒀거나 자리를 비웠다(폰 연결이 끊겼다). */
const isGone = (st, u) => u.members.every((id) => (st.quit || {})[id] || (st.away || {})[id]);
/** 아직 겨루는 쪽: 통과하지 않았고 지금 자리에 있는 쪽. "모두 오답"과 "준비 완료"는 이쪽만으로 따진다. */
const playing = (st) => st.units.filter((u) => !st.passed.includes(u.id) && !isGone(st, u));
/** 통과하지 않은 쪽이 모두 그만뒀는지. 그러면 더 낼 사람이 없으므로 게임을 끝낸다(자리를 비운 사람은 돌아올 수 있으므로 세지 않는다). */
const nobodyLeft = (st) => st.units.every((u) => st.passed.includes(u.id) || hasQuit(st, u));

/** 풀이를 보는 동안 "준비 완료"를 눌러야 하는 쪽: 아직 겨루는 쪽 전부. */
const waiting = (st) => playing(st);

/**
 * 누가 그만두거나 자리를 비운 뒤: 남은 사람만으로 다시 따진다.
 * 문제 도중이면 남은 사람이 모두 틀렸을 때 문제를 닫고, 풀이를 보는 중이면 남은 사람이 모두 준비했을 때 바로 카운트다운으로 넘어간다.
 * 남은 사람이 한 명도 없으면(모두 자리를 비움) 아무것도 닫지 않고 제한시간을 그대로 둔다.
 */
function recheck(st, now) {
  if (st.phase === 'over') return;
  if (nobodyLeft(st)) { if (st.q) closeQuestion(st, now, null, null, 'skip'); else st.phase = 'over'; return; }
  const left = playing(st);
  if (!left.length) return;
  if (st.phase === 'q' && st.cfg.attempts > 0 && left.every((u) => isOut(st, u.id))) closeQuestion(st, now, null, null, 'allwrong');
  else if (st.phase === 'gap' && st.last && left.every((u) => (st.ready || {})[u.id])) st.gapUntil = Math.min(st.gapUntil, now + st.cfg.countMs);
}

/**
 * 문제를 다 쓰면 통과가 확정된 쪽은 그대로 두고, 남은 자리를 정답 수, 누적 정답 시간(짧은 쪽), 추첨 순으로 채운다(매뉴얼).
 * 다만 한 문제도 못 맞힌 쪽은 채우지 않는다(사용자 결정 12/05). 그래서 통과 인원이 정원보다 적게 끝날 수 있다.
 */
function finishByExhaustion(st) {
  // 동점전은 반드시 2승으로만 자리를 정한다. 문제 소진 시 임의 채움 금지.
  if (st.cfg.tieBreak) { st.q = null; st.phase = 'over'; return; }
  const rng = rngOf(st);
  const left = st.units.filter((u) => !st.passed.includes(u.id) && !hasQuit(st, u) && st.score[u.id] > 0).map((u) => ({ id: u.id, score: st.score[u.id], time: st.tsum[u.id], lot: rng.next() }));
  left.sort((a, b) => b.score - a.score || a.time - b.time || a.lot - b.lot);
  st.fills = left.slice(0, Math.max(0, st.goal - st.passed.length)).map((x) => x.id);
  st.q = null;
  st.phase = 'over';
}

/** 이 문제에 더 낼 수 없는 단위인지(기회를 다 썼는지). 횟수 제한이 없는 설정이면 늘 false. */
const isOut = (st, unit) => st.cfg.attempts > 0 && ((st.used || {})[unit] || 0) >= st.cfg.attempts;

export function applyAction(st, pid, a, ctx) {
  if (a.t === 'force') {
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');   // 참가자 폰이 직접 보낸 'force'는 거절한다(남의 차례를 시간 초과로 넘기는 길을 막음. 2026-12-13 ChatGPT 검수 H2, tests/host-only.test.js)
    // 공용 화면의 "대신 진행". 문제 사이에는 바로 다음 문제를 열고, 문제 도중에는 그 문제를 득점 없이 닫는다
    // (모두 틀렸는데 자리를 비운 사람 하나 때문에 5분을 기다리는 일을 막으려는 것이다).
    if (st.phase === 'gap') { openNext(st, ctx.now); return ok(); }
    if (st.phase === 'q') { closeQuestion(st, ctx.now, null, null, 'skip'); return ok('문제를 넘겼습니다'); }
    return fail('지금은 대신 진행할 일이 없습니다');
  }
  if (a.t === 'away') {
    // 공용 화면이 알려 준다: 이 사람의 폰 연결이 끊긴 지 오래됐다(on: true) / 다시 붙었다(on: false).
    // 자리를 비운 사람은 "모두 오답"과 "준비 완료"에서 기다리지 않는다. 점수와 기회는 그대로이고, 돌아오면 이어서 한다.
    if (pid !== '@host') return fail('공용 화면에서만 할 수 있습니다');
    if (!st.who[a.pid]) return fail('이 게임의 참가자가 아닙니다');
    st.away = st.away || {};
    if (!!st.away[a.pid] === !!a.on) return ok();
    if (a.on) st.away[a.pid] = true; else delete st.away[a.pid];
    if (a.on) recheck(st, ctx.now);
    return ok();
  }
  if (a.t === 'quit') {
    if (st.cfg.tieBreak) return fail('동점 판정은 임의 포기·탈락 없이 진행합니다. 대기실에서 같은 판정을 다시 시작할 수 있습니다.');
    // 폰의 "이 게임 그만하기", 또는 공용 화면에서 그 사람을 빼기(보낸 쪽이 공용 화면이고 a.pid가 뺄 사람).
    // 이 게임이 끝날 때까지 되돌릴 수 없고, 통과하지 못한 것으로 끝난다. 참가자는 자기 자신만 그만둘 수 있다.
    const byHost = pid === '@host';
    const who = byHost ? a.pid : pid;
    const mine = st.who[who];
    if (!mine) return fail('이 게임의 참가자가 아닙니다');
    if (st.phase === 'over') return fail('게임이 끝났습니다');
    if (st.passed.includes(mine)) return fail('이미 통과했습니다');
    st.quit = st.quit || {};
    if (st.quit[who]) return fail(byHost ? '이미 빠진 사람입니다' : '이미 그만두었습니다');
    st.quit[who] = true;
    recheck(st, ctx.now);
    return ok(byHost ? '이 게임에서 뺐습니다' : '이 게임을 그만두었습니다');
  }
  if (a.t === 'ready') {
    // 풀이를 다 봤다는 표시. 아직 겨루는 쪽이 모두 누르면 남은 시간을 기다리지 않고 바로 카운트다운(3, 2, 1)으로 넘어간다.
    const mine = st.who[pid];
    if (!mine) return fail('이 게임의 참가자가 아닙니다');
    if (st.phase !== 'gap' || !st.last) return fail('지금은 누를 수 없습니다');
    if (a.q !== st.qi) return fail('지난 문제의 버튼입니다');
    if (st.passed.includes(mine)) return fail('이미 통과했습니다');
    if ((st.quit || {})[pid]) return fail('이 게임을 그만두었습니다');
    if ((st.away || {})[pid]) delete st.away[pid];                   // 눌렀다는 것은 돌아왔다는 뜻이다
    st.ready = st.ready || {};                                       // 예전 판에서 저장된 방에는 이 칸이 없다
    st.ready[mine] = true;
    if (waiting(st).every((u) => st.ready[u.id])) st.gapUntil = Math.min(st.gapUntil, ctx.now + st.cfg.countMs);
    return ok();
  }
  if (a.t !== 'answer') return fail('알 수 없는 입력입니다');
  const unit = st.who[pid];
  if (!unit) return fail('이 게임의 참가자가 아닙니다');
  if ((st.quit || {})[pid]) return fail('이 게임을 그만두었습니다');
  if (st.phase !== 'q') return fail('지금은 답을 낼 수 없습니다');
  if (a.q !== st.qi) return fail('지난 문제에 낸 답입니다');
  if (st.passed.includes(unit)) return fail('이미 통과했습니다');
  if (ctx.now >= st.q.deadline) return fail('제한시간이 끝났습니다');
  if (isOut(st, unit)) return fail('이 문제에는 이미 답을 냈습니다');
  if ((st.lock[unit] || 0) > ctx.now) return fail(`오답 잠금 중입니다 (${Math.ceil((st.lock[unit] - ctx.now) / 1000)}초 남음)`);
  if (!Number.isInteger(a.n) || a.n < 0 || a.n > 9999) return fail('0 이상의 정수를 입력해 주세요');
  // 첫 답의 정오를 살피기 전에 두 숫자와 사용 자격을 함께 검사한다.
  // 잘못된 예비 답을 넣고 접수 여부로 정답을 짐작하거나 다시 시도할 수 없게 한다.
  const backup = a.backup !== undefined;
  if (backup) {
    if (st.cfg.tieBreak) return fail('동점전에서는 갬빗을 쓰지 않습니다');
    if (st.units.some((u) => u.members.length !== 1)) return fail('예비 답은 개인전에서만 낼 수 있습니다');
    if (!Number.isSafeInteger(ctx.gb) || ctx.gb < 2 || st.backupUsed?.[unit]) return fail('예비 답을 쓰려면 갬빗 2개와 사용 기회가 필요합니다');
    if (!Number.isInteger(a.backup) || a.backup < 0 || a.backup > 9999 || a.backup === a.n) return fail('예비 답은 첫 답과 다른 0 이상의 정수로 입력해 주세요');
  }
  if ((st.away || {})[pid]) delete st.away[pid];                     // 답을 냈다는 것은 돌아왔다는 뜻이다

  const use = backup && a.n !== st.q.answer;
  const correct = (use ? a.backup : a.n) === st.q.answer;
  if (use) (st.backupUsed ||= {})[unit] = true;
  st.tries[pid] = { qi: st.qi, n: a.n, ok: correct, ...(use ? { backup: a.backup } : {}) };
  const result = (r) => use ? { ...r, gbCost: 2, note: `예비 답 채점 · 갬빗 2개 사용. ${r.note}` } : r;
  if (!correct) {
    if (!st.cfg.attempts) {                                          // 예전 방식: 잠갔다가 다시 받는다
      st.lock[unit] = ctx.now + st.cfg.lockMs;
      return result(wrong(`오답입니다. ${Math.round(st.cfg.lockMs / 1000)}초 뒤에 다시 낼 수 있습니다`));
    }
    st.used = st.used || {};
    st.used[unit] = (st.used[unit] || 0) + 1;
    if (playing(st).every((u) => isOut(st, u.id))) {                 // 아직 겨루는 사람이 모두 기회를 썼다(그만둔 사람과 자리를 비운 사람은 기다리지 않는다)
      closeQuestion(st, ctx.now, null, null, 'allwrong');
      return result(wrong('오답입니다. 모두 틀려서 정답을 공개합니다'));
    }
    const left = st.cfg.attempts - st.used[unit];
    return result(wrong(left > 0 ? `오답입니다. 이 문제에 ${left}번 더 낼 수 있습니다` : '오답입니다. 이 문제에는 다시 낼 수 없습니다'));
  }
  st.score[unit]++;
  st.tsum[unit] += ctx.now - st.q.openAt;
  const clinched = st.score[unit] >= st.cfg.need;
  if (clinched) st.passed.push(unit);
  if (st.cfg.tieBreak) {
    st.seriesRounds++;
    // 한 자리마다 별도 3판 2선승. 3인 이상 1-1-1이면 그 자리만 다시 겨룬다.
    if (clinched || st.seriesRounds === 3) {
      st.seriesRounds = 0;
      for (const u of st.units) if (!st.passed.includes(u.id)) st.score[u.id] = 0;
    }
  }
  closeQuestion(st, ctx.now, unit, pid, 'correct');
  if (st.cfg.tieBreak) {
    if (clinched) { st.seriesQuestions = 0; st.last.seriesEnd = 'won'; }
    else if (st.seriesRounds === 0) st.last.seriesEnd = 'draw';
  }
  return result(ok('정답입니다'));
}

export const gbBreak = (st) => st.phase === 'gap' && !!st.last;

export function timers(st) {
  if (st.phase === 'q') return [{ id: 'q' + st.qi, at: st.q.deadline }];
  if (st.phase === 'gap') return [{ id: 'gap' + st.qi, at: st.gapUntil }];
  return [];
}

export function onTimer(st, id, ctx) {
  if (st.phase === 'q' && id === 'q' + st.qi) closeQuestion(st, ctx.now, null, null, 'time');   // 5분 안에 정답 없음: 득점 없이 닫는다
  else if (st.phase === 'gap' && id === 'gap' + st.qi) openNext(st, ctx.now);
}

export function shiftTime(st, ms) {
  if (st.q) { st.q.openAt += ms; st.q.deadline += ms; }
  if (st.gapUntil) st.gapUntil += ms;
  for (const k of Object.keys(st.lock)) st.lock[k] += ms;
}

export function publicView(st) {
  return {
    ...(st.cfg.tieBreak ? { tieBreak: true, seriesRounds: st.seriesRounds, tieStopping: st.phase === 'gap' && (tieLimit(st) || st.qi + 1 >= st.cfg.mainCount) } : {}),
    phase: st.phase, qNo: st.qi + 1, total: st.cfg.mainCount, goal: st.goal, need: st.cfg.need,
    q: st.q && { n: st.q.n, grid: st.q.grid, target: st.q.target, kind: st.q.kind, deadline: st.q.deadline },   // 정답과 풀이는 넣지 않는다
    gapUntil: st.gapUntil, countMs: st.cfg.countMs,
    units: st.units.map((u) => ({
      id: u.id, name: u.name, members: u.members, score: st.score[u.id], pass: st.passed.indexOf(u.id) + 1, fill: st.fills.indexOf(u.id) + 1,
      quit: hasQuit(st, u), away: !st.passed.includes(u.id) && !hasQuit(st, u) && isGone(st, u),     // 그만둠 / 자리 비움(폰 연결 끊김)
    })),
    locks: st.lock,
    attempts: st.cfg.attempts || 0,
    out: st.phase === 'q' ? st.units.filter((u) => isOut(st, u.id)).map((u) => u.id) : [],   // 이 문제에 틀려서 더 낼 수 없는 쪽(낸 숫자는 숨긴다)
    // 풀이를 보는 동안: "준비 완료"를 누른 쪽과 눌러야 하는 쪽의 수. 모두 누르면 바로 카운트다운으로 넘어간다
    ready: st.phase === 'gap' && st.last ? waiting(st).filter((u) => (st.ready || {})[u.id]).map((u) => u.id) : [],
    readyOf: st.phase === 'gap' && st.last ? waiting(st).length : 0,
    last: st.last,
  };
}

export function playerView(st, pid) {
  const unit = st.who[pid];
  return { unit, lockUntil: st.lock[unit] || 0, out: st.phase === 'q' && isOut(st, unit), passed: st.passed.includes(unit), quit: !!(st.quit || {})[pid], ready: st.phase === 'gap' && !!(st.ready || {})[unit], lastTry: st.tries[pid] || null };
}

export const isOver = (st) => st.phase === 'over';

export function getResult(st) {
  const unit = (id) => st.units.find((u) => u.id === id);
  const rankings = st.passed.map((id, i) => ({ ids: unit(id).members, name: unit(id).name, rank: i + 1, label: st.cfg.tieBreak ? `${i + 1}번째 2승` : `${i + 1}번째 통과` }));
  st.fills.forEach((id, i) => rankings.push({ ids: unit(id).members, name: unit(id).name, rank: st.passed.length + i + 1, label: `문제 소진 뒤 채움 (정답 ${st.score[id]}회)` }));
  const done = new Set([...st.passed, ...st.fills]);
  const unranked = st.units.filter((u) => !done.has(u.id)).map((u) => ({ ids: u.members, name: u.name, label: st.cfg.tieBreak ? (st.passed.length === st.goal ? '두 번 못 맞힘' : '아직 순서 미확정') : `${hasQuit(st, u) ? '그만둠' : '미통과'} (정답 ${st.score[u.id]}회)` }));
  return { rankings, unranked, eliminated: [], rewards: [], note: st.cfg.tieBreak ? (st.passed.length === st.goal ? '동점 판정 완료 · 별도 갬빗 없음' : '동점 판정 미완료 · 자동으로 자리를 채우지 않습니다') : '통과한 순서가 순위입니다. 미통과끼리의 순위와 보상은 정해지지 않았습니다.' };
}
