// 연습 상대. 폰 한 대처럼 방에 들어와 사람과 비슷한 속도로 게임을 한다.
// "무엇을 낼지"는 core/bots.js의 가상 참가자와 같고(자기 폰에 보이는 정보만 쓴다), 여기서는 "언제 누를지"를 정한다.
// 브라우저의 연습 상대 화면(bots.html)과 자동 시험(tests/practice.test.js)이 함께 쓴다.
// 예외: 네모 세기에서는 판을 직접 세어 정답을 알고, 판이 어려울수록 오래 기다렸다가 낸다(사람이 세는 시간을 흉내 낸다).

import { BOTS, OBSERVE } from './bots.js';
import { solve } from '../games/square-count.logic.js';

/** 빠르기. k는 생각하는 시간에 곱하는 값이다. */
export const SPEEDS = {
  slow: { name: '느리게', k: 1.6 },
  normal: { name: '보통', k: 1 },
  fast: { name: '빠르게', k: 0.45 },
  turbo: { name: '아주 빠르게 (시험용)', k: 0.04 },
};

const sec = (a, b) => [a * 1000, b * 1000];

/**
 * 네모 세기에서 사람이 판 하나를 푸는 데 걸릴 법한 시간(초). 210초를 넘지 않는다.
 * 몸풀기 판과 음수 판은 하나씩 더해 보는 판이라 칸 수와 정답 개수가 많을수록 길다.
 * 구조가 있는 판은 곱셈 몇 번으로 풀리므로 정답 개수와는 상관없이 판의 크기에 따라 정한다.
 * 모두 제가 정한 값이고 실제 사람의 속도를 잰 것이 아니다.
 */
export function countSeconds(grid, answer, kind = 'num') {
  const cells = grid.flat().filter((v) => v !== null).length;        // 판 밖(칸이 없는 곳)은 세지 않는다
  if (kind === 'ones') return Math.min(210, 25 + cells * 1.5);
  if (kind === 'sparse') return Math.min(210, 35 + cells * 1.4);
  if (kind === 'blobs') return Math.min(210, 45 + cells * 3);
  if (kind === 'same') return Math.min(210, 60 + cells * 2);
  return Math.min(210, 8 + cells * 2.2 + answer * 1.6);
}

/**
 * 게임별로 "지금 내가 정할 일"을 돌려준다. 할 일이 없으면 null.
 * key: 같은 일인지 가리는 이름표(바뀌면 새로 생각한다). range: 생각하는 시간 범위(ms, 빠르기를 곱한다).
 * wait: 빠르기와 상관없이 먼저 기다려야 하는 시간(ms). keepDeadline: 마감 직전에는 꼭 누르게 할지.
 */
const PLANS = {
  'square-count'(v, pv, me, now) {
    if (pv.passed) return null;
    // 풀이를 보는 동안: 몇 초 읽다가 "준비 완료"를 누른다(혼자 시험할 때 모두 누르면 넘어가는 모습을 보려는 것이다. 읽는 시간은 제가 정한 값이다)
    if (!v.q) return v.phase === 'gap' && v.last && !pv.ready ? { key: `ready${v.qNo}`, range: sec(3, 9) } : null;
    if (pv.out) return null;                                          // 이 문제에 이미 틀렸으면 다시 내지 못한다
    const base = countSeconds(v.q.grid, solve(v.q.grid, v.q.target).length, v.q.kind);
    const lockWait = Math.max(0, pv.lockUntil - now);
    const retry = !!pv.lastTry && pv.lastTry.qi === v.qNo - 1 && !pv.lastTry.ok;
    if (retry || lockWait) return { key: `q${v.qNo}:retry${pv.lockUntil}`, wait: lockWait, range: [base * 200, base * 500] };   // (횟수 제한이 없는 설정에서) 틀린 뒤: 잠금이 풀리고 다시 센 다음 낸다
    return { key: `q${v.qNo}`, range: [base * 700, base * 1400] };
  },
  heavy13(v, pv, me) {
    if (v.phase === 'submit') return pv.mine ? null : { key: `s${v.round}`, range: sec(3, 12), keepDeadline: true };
    if (v.phase === 'place' && v.cur === me) return { key: `p${v.round}:${(v.queue || []).length}:${(v.held || []).length}:${v.curKind}`, range: sec(2, 6), keepDeadline: true };
    return null;
  },
  'black-white'(v, pv, me) {
    if (v.phase === 'choose') return v.chooser === me ? { key: 'choose', range: sec(2, 5), keepDeadline: true } : null;
    if (v.phase === 'lead') return v.lead === me ? { key: `l${v.set}:${v.round}`, range: sec(3, 9), keepDeadline: true } : null;
    if (v.phase === 'follow') return v.lead !== me ? { key: `f${v.set}:${v.round}`, range: sec(3, 9), keepDeadline: true } : null;
    return null;
  },
  'black-white-2'(v, pv, me) {
    if (v.phase === 'choose') return v.chooser === me ? { key: 'choose', range: sec(2, 5), keepDeadline: true } : null;
    if (v.phase === 'lead') return v.lead === me ? { key: `l${v.set}:${v.round}`, range: sec(3, 10), keepDeadline: true } : null;
    if (v.phase === 'follow') return v.lead !== me ? { key: `f${v.set}:${v.round}`, range: sec(3, 10), keepDeadline: true } : null;
    return null;
  },
  'gyeol-hap'(v, pv, me) {
    if (v.turn !== me) return null;
    if (v.phase === 'turn') return { key: `t${v.bi}:${v.found.length}:${v.log.length}:${JSON.stringify(v.passes)}`, range: sec(1.5, 6), keepDeadline: true };
    if (v.phase === 'name') return { key: `n${v.bi}:${v.log.length}`, range: sec(1, 3), keepDeadline: true };
    return null;
  },
  'twelve-janggi'(v, pv, me) {
    return v.phase === 'play' && v.turn === pv.side ? { key: `m${v.game}:${v.moves}`, range: sec(2, 7), keepDeadline: true } : null;
  },
  'formula-signal'(v, pv, me) {
    // 식을 떠올리고 누르는 시간(제가 정한 값)
    if (v.phase === 'secret') return pv.secret ? null : { key: `s${v.match}`, range: sec(10, 40), keepDeadline: true };
    if (v.phase === 'guess') return pv.guess ? null : { key: `g${v.match}:${v.round}`, range: sec(10, 45), keepDeadline: true };
    return null;
  },
  'russian-roulette'(v, pv, me) {
    return v.phase === 'turn' && v.cur === me ? { key: `t${v.no}`, range: sec(3, 12), keepDeadline: true } : null;
  },
  'piggy-bank'(v, pv, me) {
    // 넣고 보내기, 기억을 더듬어 답하기, 의심할지 망설이기, 리셋 도전(시간은 제가 정한 값). 차례가 아닐 때는 가끔 리셋표를 낼지 생각한다.
    if (v.phase === 'put') return v.cur === me ? { key: `p${v.no}:${v.resets}`, range: sec(4, 12), keepDeadline: true } : pv.ticket ? null : { key: `k${v.no}:${v.resets}`, range: sec(6, 30) };
    if (v.phase === 'answer') return v.ann.to === me ? { key: `a${v.no}`, range: sec(3, 9), keepDeadline: true } : null;
    if (v.phase === 'doubt') return v.ann.to !== me ? { key: `d${v.no}`, range: sec(1.5, 7) } : null;
    if (v.phase === 'guess') return v.rs.cand === me ? { key: `g${v.resets}`, range: sec(8, 25), keepDeadline: true } : null;
    return null;
  },
  'wall-baduk'(v, pv, me) {
    // 놓을 칸을 고르는 시간, 말과 길과 벽을 고르는 시간(제가 정한 값)
    if (v.cur !== me) return null;
    if (v.phase === 'place') return { key: `wp${v.stage}:${v.placeNo}`, range: sec(2, 7), keepDeadline: true };
    if (v.phase === 'move') return { key: `wm${v.stage}:${v.turnNo}`, range: sec(4, 14), keepDeadline: true };
    return null;
  },
  'wall-baduk-2'(v, pv, me) { return PLANS['wall-baduk'](v, pv, me); },   // 벽바둑과 같다
  gradation(v, pv, me) {
    // 숫자 일곱 개를 정하는 시간, 통 하나를 고르는 시간(제가 정한 값)
    if (!pv || !pv.playing) return null;
    if (v.phase === 'place') return pv.nums ? null : { key: `gp${v.matchNo}`, range: sec(15, 60), keepDeadline: true };
    if (v.cur !== me) return null;
    return { key: `gk${v.matchNo}:${v.round}:${v.phase}`, range: sec(3, 12), keepDeadline: true };
  },
  'indian-poker'(v, pv, me) {
    // 상대 카드를 보고 걸지 포기할지 정하는 시간(제가 정한 값)
    return v.phase === 'bet' && v.cur === me ? { key: `ip${v.hand}:${v.k}`, range: sec(3, 15), keepDeadline: true } : null;
  },
  'nine-mens-morris'(v, pv, me) {
    // 놓을 점이나 옮길 말을 고르는 시간(제가 정한 값)
    return v.phase === 'play' && v.pids[v.cur] === me ? { key: `nm${v.seq}:${v.ply}`, range: sec(3, 12), keepDeadline: true } : null;
  },
  'hit-stay'(v, pv, me) {
    // 공개할 카드를 고르는 시간, 걸지 받을지 정하는 시간(제가 정한 값)
    if (!pv || !pv.cards) return null;
    if (v.phase === 'open') return pv.pick === null ? { key: `ho${v.hand}`, range: sec(3, 12), keepDeadline: true } : null;
    return (v.phase === 'bet' || v.phase === 'hit') && v.cur === me ? { key: `hs${v.hand}:${v.k}`, range: sec(2, 10), keepDeadline: true } : null;
  },
  'sniper-holdem'(v, pv, me) {
    // 걸지 포기할지 정하는 시간, 저격할 족보를 고르는 시간, 남는 칩을 나누는 시간(제가 정한 값)
    if (v.cur !== me) return null;
    if (v.phase === 'bet') return { key: `shb${v.hand}:${v.k}`, range: sec(3, 14), keepDeadline: true };
    if (v.phase === 'snipe') return { key: `shn${v.hand}:${v.k}`, range: sec(3, 12), keepDeadline: true };
    if (v.phase === 'give') return { key: `shg${v.hand}:${v.k}`, range: sec(5, 20), keepDeadline: true };
    return null;
  },
  'formula-tower'(v, pv, me) {
    // 수순을 찾아 부르는 시간, 낮춰 부를지 정하는 시간, 블록 한 묶음을 옮기는 시간(제가 정한 값)
    if (v.phase === 'bid') return v.askers.includes(me) ? { key: `ftb${v.no}`, range: sec(8, 45), keepDeadline: true } : null;
    if (v.phase === 'under') return v.askers.includes(me) && !v.bids.some((b) => b.by === me) && !v.passed.includes(me) ? { key: `ftu${v.no}:${v.bids.length}`, range: sec(4, 20), keepDeadline: true } : null;
    if (v.phase === 'demo') return v.demo.by === me ? { key: `ftd${v.no}:${v.demo.moves.length}`, range: sec(3, 9), keepDeadline: true } : null;
    return null;
  },
  'laser-janggi'(v, pv, me) {
    // 빛의 길을 따져 보고 말을 고르는 시간(제가 정한 값)
    return v.phase === 'play' && v.pids[v.cur] === me ? { key: `lj${v.gameNo}:${v.ply}`, range: sec(4, 15), keepDeadline: true } : null;
  },
  'double-sided-poker'(v, pv, me) {
    // 두 면을 견주어 보고 걸지 포기할지 정하는 시간(제가 정한 값)
    return (v.phase === 'bet' || v.phase === 'answer') && v.cur === me ? { key: `dp${v.hand}:${v.k}`, range: sec(3, 15), keepDeadline: true } : null;
  },
  monorail(v, pv, me) {
    // 놓을 자리를 따져 보는 시간, 불가능 선언 뒤 완성해 보이는 시간(제가 정한 값)
    if (pv.side === null) return null;
    if (v.phase === 'prove') return v.claim.prover === pv.side ? { key: `mp${v.n}`, range: sec(20, 90), keepDeadline: true } : null;
    return v.phase === 'play' && v.cur === pv.side ? { key: `mr${v.n}`, range: sec(4, 20), keepDeadline: true } : null;
  },
  'point-omok'(v, pv, me) {
    // 세 점을 고르는 시간, 세 점에 나눠 걸 금액을 정하는 시간(제가 정한 값)
    if (pv.side === null) return null;
    if (v.phase === 'pick') return v.picker === pv.side ? { key: `po${v.seq}`, range: sec(4, 20), keepDeadline: true } : null;
    if (v.phase === 'bid') return pv.bid ? null : { key: `pb${v.seq}`, range: sec(5, 25), keepDeadline: true };
    return null;
  },
  'card-janggi'(v, pv, me) {
    // 카드 순서를 짜는 시간, 수를 따져 보는 시간, 시간을 넘긴 상대 대신 고르는 시간(제가 정한 값)
    if (pv.side === null) return null;
    if (v.phase === 'arrange') return v.arranging.includes(pv.side) && !pv.order ? { key: `ca${v.seq}`, range: sec(10, 60), keepDeadline: true } : null;
    if (v.phase === 'play') return v.turn === pv.side ? { key: `cm${v.seq}`, range: sec(4, 25), keepDeadline: true } : null;
    if (v.phase === 'assist') return v.turn === 1 - pv.side ? { key: `cs${v.seq}`, range: sec(3, 15), keepDeadline: true } : null;
    return null;
  },
  'color-link'(v, pv, me) {
    // 판을 따져 보고 놓는 시간, 증명할 길을 그리는 시간, 다음 판 먼저/나중을 고르는 시간(제가 정한 값)
    if (pv.side === null) return null;
    if (v.phase === 'play') return v.turn === pv.side ? { key: `cp${v.seq}`, range: sec(5, 40), keepDeadline: true } : null;
    if (v.phase === 'prove') return v.claim.prover === pv.side ? { key: `cv${v.seq}`, range: sec(20, 120), keepDeadline: true } : null;
    if (v.phase === 'choose') return v.chooser === pv.side ? { key: `cc${v.seq}`, range: sec(2, 12), keepDeadline: true } : null;
    return null;
  },
  'time-auction'(v, pv, me) {
    // 예고 때 누르고, 신호 뒤에는 몇 초 버티다가 뗀다(버티는 시간은 제가 정한 값). 누르고 떼는 것은 사람의 폰과 같은 입력이다.
    if (!pv.inPlayoff) return null;
    if (v.phase === 'ready') return pv.holding ? null : { key: `d${v.round}`, range: sec(0.3, 2.5), keepDeadline: true };
    if (v.phase === 'run') return pv.holding ? { key: `u${v.round}`, range: sec(0.5, 12) } : null;
    return null;
  },
  'two-thirds'(v, pv) {
    // 숫자를 정하는 시간(제가 정한 값). 마감 전에는 꼭 낸다. 한 번 내면 그 판에는 할 일이 없다.
    if (v.phase !== 'pick' || pv.quit || pv.mine !== null) return null;
    return { key: `p${v.round}`, range: sec(4, 30), keepDeadline: true };
  },
  'lone-number'(v, pv) {
    // 숫자를 정하는 시간(제가 정한 값). 마감 전에는 꼭 낸다. 다시 고르기는 고르는 사람일 때만, 조금 더 빨리.
    if (pv.quit || pv.mine !== null) return null;
    if (v.phase === 'pick') return { key: `p${v.round}`, range: sec(4, 30), keepDeadline: true };
    if (v.phase === 'playoff' && pv.po && pv.po.need) return { key: 'po', range: sec(3, 15), keepDeadline: true };
    return null;
  },
  'trust-pairs'(v, pv) {
    // 짝과 이야기하는 시간(제가 정한 값). 쉬는 판·이미 낸 판에는 할 일이 없다. 마감 전에는 꼭 낸다.
    if (v.phase !== 'pick' || pv.quit || pv.mine || pv.resting || !pv.pair) return null;
    return { key: `p${v.round}`, range: sec(5, 35), keepDeadline: true };
  },
  'price-market'(v, pv) {
    if (v.phase !== 'pick' || pv.round !== v.round || pv.quit || pv.mine) return null;
    return { key: 'price' + v.round, range: sec(4, 25), keepDeadline: true };
  },
  'doubt-bet'(v, pv) {
    if (!pv.canAct || pv.seq !== v.seq) return null;
    return { key: v.phase + ':' + v.seq, range: sec(2, 9), keepDeadline: true };
  },
  'bluff-relay'(v, pv, me) {
    if (v.actor == null || v.players[v.actor]?.id !== me || pv.turn !== v.seq) return null;
    return { key: 'br' + v.seq, range: sec(2, 7), keepDeadline: true };
  },
  'split-steal'(v, pv) {
    // 이야기하는 시간과 고르는 시간(제가 정한 값). 마감 전에는 꼭 누른다(안 고르면 나눠 갖기로 치지만 연습 상대는 직접 고른다).
    if (v.phase === 'talk' && !pv.talked) return { key: 'talk', range: sec(8, 45), keepDeadline: true };
    if (v.phase === 'pick' && !pv.mine) return { key: 'pick', range: sec(3, 12), keepDeadline: true };
    return null;
  },
  hexagon(v, pv, me) {
    // 버저: 기억을 더듬는 시간(제가 정한 값). 상대나 내가 답할 때마다 새로 생각한다.
    if (v.phase === 'open') return { key: `b${v.bi}:${v.silenceUntil}`, range: sec(4, 22) };
    if (v.phase === 'name' && v.turn === me) return { key: `n${v.bi}:${v.deadline}`, range: sec(1.5, 5), keepDeadline: true };
    return null;
  },
};

/** 화면에 보여 줄 "방금 한 일". 숨겨야 하는 내용(낸 숫자 등)은 적지 않는다. */
const LABELS = { ready: '준비 완료를 누름', answer: '답을 냄', submit: '카드를 냄', place: '돌을 놓음', hold: '보류함', first: '첫 선을 정함', play: '타일을 냄', hap: '합 선언', gyeol: '결 선언', pass: '넘김', name: '세 장을 지목', move: '말을 옮김', drop: '말을 내려놓음', buzz: '버저를 누름', 'hexagon:name': '세 칸을 고름', 'black-white-2:play': '수를 냄', secret: '비밀식을 잠금', guess: '추측을 냄', down: '버튼을 누름', up: '버튼에서 손을 뗌', peek: '행동을 함', save: '행동을 함', turn: '화살표를 돌림', put: '컵에 넣어 보냄', 'piggy-bank:answer': '개수를 답함', doubt: '의심함', ticket: '리셋표를 냄', 'piggy-bank:guess': '리셋 도전을 함', skip: '리셋 도전을 하지 않음', 'wall-baduk:place': '말을 놓음', 'wall-baduk:move': '말을 옮기고 벽을 세움', 'gradation:place': '숫자를 배치함', pick: '통을 냄', raise: '칩을 더 걺', call: '맞춰서 공개함', fold: '포기함', 'wall-baduk-2:place': '말을 놓음', 'wall-baduk-2:move': '말을 옮기고 벽을 세움', 'nine-mens-morris:place': '말을 놓음', 'nine-mens-morris:move': '말을 옮김', 'hit-stay:open': '공개할 카드를 고름', check: '걸지 않고 넘김', 'hit-stay:call': '맞춤', hit: '한 장 더 받음', stay: '멈춤', 'sniper-holdem:raise': '칩을 걺', 'sniper-holdem:call': '맞춰서 걺', 'sniper-holdem:pass': '저격 없이 지나감', snipe: '저격함', give: '남는 칩을 나눠 줌', bid: '이동 횟수를 부름', 'formula-tower:pass': '낮춰 부르지 않음', 'formula-tower:move': '블록을 옮김', quit: '보여 주기를 그만둠', 'laser-janggi:move': '말을 옮기고 빛을 쏨', 'laser-janggi:turn': '말을 돌리고 빛을 쏨', double: '양면을 선언함', open: '공개함', 'monorail:place': '철로를 놓음', impossible: '불가능을 선언함', prove: '완성해 보임', 'point-omok:pick': '세 점을 고름', 'point-omok:bid': '포인트를 걺', 'card-janggi:order': '카드 순서를 잠금', 'card-janggi:move': '수를 둠', 'color-link:place': '표식을 놓음', 'color-link:impossible': '불가능을 선언함', 'color-link:prove': '길을 그려 판정을 받음', 'color-link:choose': '먼저/나중을 고름', 'two-thirds:pick': '숫자를 확정함', 'lone-number:pick': '숫자를 확정함', 'trust-pairs:pick': '선택을 확정함', 'price-market:pick': '판매가를 확정함', 'doubt-bet:declare': '조건을 선언함', 'doubt-bet:bet': '베팅을 마침', 'bluff-relay:send': '카드를 보냄', 'bluff-relay:peek': '카드를 확인함', 'bluff-relay:relay': '다음 사람에게 전달함', 'bluff-relay:judge': '판단을 확정함', 'split-steal:pick': '선택을 확정함', talked: '다 얘기했어요를 누름' };

function squareAnswer(v, rng) {
  const answer = solve(v.q.grid, v.q.target).length;
  if (rng.next() < 0.72) return { t: 'answer', q: v.qNo - 1, n: answer };
  const off = rng.pick(answer >= 20 ? [-3, -2, -1, 1, 2, 3] : [-2, -1, 1, 2]);                // 잘못 센 경우
  return { t: 'answer', q: v.qNo - 1, n: Math.max(0, answer + off) };
}

export class PracticeBot {
  /** session: 이미 입장한 PlayerSession. rng: core/rng.js의 난수기. speed: 생각하는 시간에 곱하는 값. */
  constructor({ session, rng, speed = 1, name = '' }) {
    Object.assign(this, { session, rng, speed, name });
    this.key = null;        // 지금 생각 중인 일
    this.at = 0;            // 누를 시각(서버 시각)
    this.note = '연결 중';  // 화면에 보여 줄 상태
    this.sent = 0;
    this.memo = {};         // 게임 도중 적어 두는 것(헥사곤에서 이미 나온 줄, 돼지 저금통에서 컵에 넣었다고 알려진 것)
  }

  /** 새 일이면 누를 시각을 정하고, 그 시각이 됐는지 알려 준다. */
  due(key, now, plan, deadline = null) {
    if (this.key !== key) {
      this.key = key;
      const [lo, hi] = plan.range;
      this.at = now + (plan.wait || 0) + (lo + this.rng.next() * (hi - lo)) * this.speed;
      if (plan.keepDeadline && deadline) this.at = Math.max(now + 250, Math.min(this.at, deadline - 1200));   // 시간 초과로 넘어가지 않게
    }
    return now >= this.at;
  }

  say(note) { this.note = note; return note; }

  /** 주기적으로 부른다. now는 서버 시각(ms). 입력을 보냈으면 true. */
  tick(now) {
    const s = this.session;
    if (!s.registered) { this.say('입장 중'); return false; }
    if (!s.online) { this.say('연결 끊김 · 다시 붙는 중'); return false; }
    const pub = s.pub;
    if (!pub) { this.say('방 정보를 받는 중'); return false; }
    if (!s.inRoster) { this.say('명단에 없음'); return false; }
    if (s.busy) return false;                                         // 보낸 입력의 처리 결과를 기다리는 중
    if (pub.paused) { this.say('일시정지'); return false; }

    if (pub.phase === 'lobby') {
      const mine = pub.roster.find((r) => r.id === s.uid);
      if (mine.ready) { this.key = null; this.say('대기실 · 준비 완료'); return false; }
      if (!this.due('ready', now, { range: sec(0.5, 2.5) })) { this.say('대기실'); return false; }
      this.key = null;
      s.send('ready', { on: true });
      return this.acted('준비 표시');
    }
    if (pub.phase === 'check') {
      const sense = pub.check && pub.check.sense;
      if (sense && !(sense.got && sense.got[s.uid])) {                // 소리·진동 점검: 연습 상대는 소리를 낼 폰이 없으므로 "된다"고만 답한다
        if (!this.due(`sense${sense.n}`, now, { range: sec(1, 5) })) { this.say('시작 전 점검 · 소리와 진동 확인 중'); return false; }
        this.key = null;
        s.send('sense', { s: true, v: true, w: true });
        return this.acted('소리·진동 점검에 답함');
      }
      const order = pub.check && pub.check.order;
      if (!order || !order.open || order.taps.some((t) => t.id === s.uid)) { this.say('시작 전 점검'); return false; }
      if (!this.due(`tap${order.n}`, now, { range: sec(0.3, 2.5) })) { this.say('시작 전 점검 · 누를 준비'); return false; }
      this.key = null;
      s.send('tap', {});
      return this.acted('순서 점검 버튼을 누름');
    }
    if (pub.phase === 'result' && pub.dealer?.rest) {
      const { serial, rest } = pub.dealer;
      if (!rest.players.includes(s.uid) || rest.ok.includes(s.uid) ||
          !this.due('break' + serial, now, { range: sec(3, 12) })) return false;
      this.key = null;
      s.send('breakReady', { serial, on: true });
      return this.acted('휴식 끝, 준비 표시');
    }
    if (pub.phase === 'rules') {                                      // 규칙 안내: 설명을 읽는 사람처럼 몇 초 뒤에 "준비됐어요"를 누른다
      const r = pub.rules;
      if (!r || !pub.setup.picked.includes(s.uid)) { this.key = null; this.say('규칙 안내'); return false; }
      if (r.talkAllReady && r.talkMs) { this.key = null; this.say('규칙 안내 · 상의 시작 대기'); return false; }
      if (r.ok.includes(s.uid)) { this.key = null; this.say('규칙 안내 · 준비 완료'); return false; }
      if (!this.due(`rules${r.n}`, now, { range: sec(3, 12) })) { this.say('규칙 안내 · 설명 읽는 중'); return false; }
      this.key = null;
      s.send('rulesOk', { on: true, g: r.g });                       // g: 이 설명의 번호(엔진이 다른 설명의 늦은 준비를 거절함)
      return this.acted('설명 확인, 준비 표시');
    }
    if (pub.phase !== 'play' || !pub.game) { this.key = null; this.say(pub.phase === 'result' ? '결과 화면' : '게임 고르는 중'); return false; }

    const g = pub.game;
    if (!g.players.includes(s.uid)) { this.say('관전 중'); return false; }
    const priv = s.priv;
    if (!priv || priv.gid !== g.gid || !priv.view || !PLANS[g.id]) return false;   // 내 화면 정보가 아직 안 왔다
    const v = g.view, pv = priv.view;
    if (OBSERVE[g.id]) OBSERVE[g.id](v, this.memo);                 // 내 차례가 아닐 때도 화면에 나온 것을 적어 둔다(돼지 저금통)
    const plan = PLANS[g.id](v, pv, s.uid, now);
    if (!plan) { this.key = null; this.say('차례를 기다리는 중'); return false; }
    if (!this.due(`${g.gid}:${plan.key}`, now, plan, v.deadline || null)) { this.say('생각하는 중'); return false; }
    this.key = null;                                                  // 같은 일을 다시 정하게 되면 새로 생각한다
    const action = g.id !== 'square-count' ? BOTS[g.id](v, pv, s.uid, this.rng, now, this.memo) : v.q ? squareAnswer(v, this.rng) : { t: 'ready', q: v.qNo - 1 };
    if (!action) { this.say('망설이는 중'); return false; }
    s.sendGame(action);
    return this.acted(LABELS[`${g.id}:${action.t}`] || LABELS[action.t] || '입력을 보냄');
  }

  acted(what) { this.sent++; this.say(`${what} (${this.sent}번째 입력)`); return true; }
}
