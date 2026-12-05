// 가상 참가자의 판단. 자기 폰에 보이는 정보(공개 정보 + 자기 개인 정보)만 보고 입력을 정한다.
// 가끔 일부러 틀리거나 섣부른 선언도 한다. 자동 시험(tests/)과 연습 상대(core/practice-bot.js)가 함께 쓴다.

import { solve } from '../games/square-count.logic.js';
import { findSets } from '../games/gyeol-hap.logic.js';
import { legalMoves } from '../games/twelve-janggi.logic.js';

const COLORS = ['R', 'G', 'B'];

export const BOTS = {
  'square-count'(pub, priv, me, rng, now) {
    if (!priv || priv.passed) return null;
    if (!pub.q) {                                                           // 풀이를 보는 동안: 뜸을 들이다가 "준비 완료"를 누른다
      if (pub.phase !== 'gap' || !pub.last || priv.ready || rng.next() < 0.5) return null;
      return { t: 'ready', q: pub.qNo - 1 };
    }
    if (priv.out || priv.lockUntil > now) return null;
    if (rng.next() < 0.55) return null;                                     // 아직 세는 중
    const answer = solve(pub.q.grid, pub.q.target).length;
    const n = rng.next() < 0.6 ? answer : Math.max(0, answer + rng.pick([-2, -1, 1, 2]));
    return { t: 'answer', q: pub.qNo - 1, n };
  },

  heavy13(pub, priv, me, rng) {
    if (!priv) return null;
    if (pub.phase === 'submit') {
      if (priv.mine && rng.next() < 0.9) return null;
      const chips = Object.keys(priv.hand.chips).filter((c) => priv.hand.chips[c] > 0);
      return { t: 'submit', r: pub.round, n: rng.pick(priv.hand.nums), c: rng.pick(chips) };
    }
    if (pub.phase === 'place' && pub.cur === me) {
      if (priv.canHold && rng.next() < 0.3) return { t: 'hold', r: pub.round };
      return priv.mustPick ? { t: 'place', r: pub.round, to: rng.pick(COLORS) } : { t: 'place', r: pub.round };
    }
    return null;
  },

  'black-white'(pub, priv, me, rng) {
    if (!priv) return null;
    if (pub.phase === 'choose') return pub.chooser === me ? { t: 'first', who: rng.pick(['me', 'you']) } : null;
    const actor = pub.phase === 'lead' ? pub.lead : pub.pids.find((id) => id !== pub.lead);
    if ((pub.phase !== 'lead' && pub.phase !== 'follow') || actor !== me) return null;
    return { t: 'play', s: pub.set, r: pub.round, n: rng.pick(priv.tiles) };
  },

  'gyeol-hap'(pub, priv, me, rng) {
    if (pub.turn !== me) return null;
    const left = findSets(pub.tiles).filter((s) => !pub.found.includes(s.join('-')));
    if (pub.phase === 'name') {
      if (left.length && rng.next() < 0.8) return { t: 'name', b: pub.bi, cards: rng.shuffle(left[0]) };
      return { t: 'name', b: pub.bi, cards: rng.shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 3) };
    }
    if (pub.phase !== 'turn') return null;
    const roll = rng.next();
    if (!left.length) return roll < 0.7 ? { t: 'gyeol', b: pub.bi } : roll < 0.85 ? { t: 'pass', b: pub.bi } : null;
    if (roll < 0.6) return { t: 'hap', b: pub.bi };
    if (roll < 0.66) return { t: 'gyeol', b: pub.bi };                       // 섣부른 결
    if (roll < 0.8) return { t: 'pass', b: pub.bi };
    return null;                                                             // 시간을 흘려보낸다
  },

  'twelve-janggi'(pub, priv, me, rng) {
    if (!priv || pub.phase !== 'play' || pub.turn !== priv.side) return null;
    const moves = legalMoves(pub, priv.side);
    const kingTake = moves.find((m) => m.t === 'move' && pub.cells[m.to] && pub.cells[m.to].t === 'K');
    const move = kingTake && rng.next() < 0.9 ? kingTake : rng.pick(moves);
    return { ...move, g: pub.game, m: pub.moves };
  },
};

/** 규칙에 어긋나거나 때늦은 입력. 거절되어야 한다. */
export function junkAction(rng) {
  return rng.pick([
    { t: 'answer', q: -1, n: 3 }, { t: 'answer', q: 999, n: 1 }, { t: 'submit', r: 999, n: 1, c: 'R' }, { t: 'place', r: 0 },
    { t: 'play', s: 0, r: 0, n: 5 }, { t: 'name', b: -5, cards: [1, 2, 3] }, { t: 'move', g: 0, m: -1, from: 0, to: 3 },
    { t: 'nope' }, {},
  ]);
}
