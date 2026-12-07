// 가상 참가자의 판단. 자기 폰에 보이는 정보(공개 정보 + 자기 개인 정보)만 보고 입력을 정한다.
// 가끔 일부러 틀리거나 섣부른 선언도 한다. 자동 시험(tests/)과 연습 상대(core/practice-bot.js)가 함께 쓴다.

import { solve } from '../games/square-count.logic.js';
import { findSets } from '../games/gyeol-hap.logic.js';
import { legalMoves } from '../games/twelve-janggi.logic.js';
import { findLines, LINES as HX_LINES } from '../games/hexagon.logic.js';
import { BOARDS as HX_BOARDS } from '../games/hexagon.boards.js';
import { SPARES as FS_SPARES, SYMBOLS as FS_SYMBOLS, judge as fsJudge } from '../games/formula-signal.logic.js';
import { N as WB_N, legalMoves as wbMoves, edgeOf as wbEdge, neighbor as wbNeighbor } from '../games/wall-baduk.logic.js';
import { legalActions as ljActions, tryAction as ljTry } from '../games/laser-janggi.logic.js';
import * as MR from '../games/monorail.logic.js';
import { POINTS as NM_POINTS, legalMoves as nmMoves, millsAfter as nmMills, boardAfter as nmAfter, removable as nmRemovable } from '../games/nine-mens-morris.logic.js';

const COLORS = ['R', 'G', 'B'];
/** 수식 신호등에서 가상 참가자가 아는 식. 비밀식도 여기서 고르고, 추측도 여기서 색 힌트에 맞는 것을 고른다. */
export const FS_POOL = [...FS_SPARES, '47=2^5+15', '3*4=2*6+0', '2^3=4+4+0', '100-10=90', '9-8=7-6+0', '1234=1234', '16*2=40-8', '4+4=2*4=8'];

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

  // 흑과 백 II: 남은 회 수로 나눈 몫의 두 배까지에서 아무 수나 낸다(가끔 한꺼번에 많이 쓴다).
  'black-white-2'(pub, priv, me, rng) {
    if (!priv) return null;
    if (pub.phase === 'choose') return pub.chooser === me ? { t: 'first', who: rng.pick(['me', 'you']) } : null;
    const actor = pub.phase === 'lead' ? pub.lead : pub.pids.find((id) => id !== pub.lead);
    if ((pub.phase !== 'lead' && pub.phase !== 'follow') || actor !== me) return null;
    const roundsLeft = Math.max(1, pub.rounds - pub.round + 1);
    const cap = rng.next() < 0.1 ? priv.left : Math.min(priv.left, Math.ceil((priv.left / roundsLeft) * 2));
    return { t: 'play', s: pub.set, r: pub.round, n: rng.int(cap + 1) };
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

  // 수식 신호등: 아는 식 가운데 지금까지 받은 색 힌트와 어긋나지 않는 것을 낸다. 가끔 엉뚱한 아홉 칸을 내거나 시간을 흘려보낸다.
  'formula-signal'(pub, priv, me, rng) {
    if (!priv) return null;
    if (pub.phase === 'secret') {
      if (priv.secret || rng.next() < 0.4) return null;
      return { t: 'secret', m: pub.match, f: rng.next() < 0.12 ? '02+3=10-5' : rng.pick(FS_POOL) };   // 가끔 0으로 시작하는 수를 넣는다(거절된다)
    }
    if (pub.phase !== 'guess' || priv.guess || rng.next() < 0.45) return null;
    const fits = FS_POOL.filter((f) => priv.hist.every((h) => !h.g || fsJudge(f, h.g) === h.fb));
    const junk = () => Array.from({ length: 9 }, () => rng.pick([...FS_SYMBOLS])).join('');
    return { t: 'guess', m: pub.match, r: pub.round, g: fits.length && rng.next() < 0.75 ? rng.pick(fits) : junk() };
  },

  // 러시안 룰렛: 내 차례에 크레딧이 되는 행동 가운데 아무거나 한다. 가끔 45초를 넘긴다.
  'russian-roulette'(pub, priv, me, rng) {
    if (!priv || pub.phase !== 'turn' || pub.cur !== me) return null;
    if (rng.next() < 0.06) return null;
    const pair = rng.int(6);
    const options = [{ t: 'peek', k: pub.no, open: true, pair }];
    if (priv.bal >= 2) options.push({ t: 'peek', k: pub.no, open: false, pair });
    for (const n of [1, 2, 3]) if (priv.bal >= n) options.push({ t: 'save', k: pub.no, n, pair });
    if (priv.bal >= 3) options.push({ t: 'turn', k: pub.no, by: 1 });
    if (priv.bal >= 4) options.push({ t: 'turn', k: pub.no, by: 2 });
    return rng.pick(options);
  },

  // 벽바둑: 놓을 때는 아무 빈칸, 옮길 때는 "내 말이 남의 말보다 먼저 닿는 칸"이 가장 많아지는 수를 고른다. 가끔은 아무 수나 둔다(철거권도 그때 쓴다).
  'wall-baduk'(pub, priv, me, rng) {
    if (!priv || pub.cur !== me) return null;
    if (rng.next() < 0.3) return null;
    if (pub.phase === 'place') {
      const taken = new Set(pub.pieces.map((p) => p.c));
      const free = Array.from({ length: WB_N * WB_N }, (_, i) => i).filter((i) => !taken.has(i));
      return { t: 'place', s: pub.stage, k: pub.placeNo, c: rng.pick(free) };
    }
    if (pub.phase !== 'move') return null;
    const moves = wbMoves(pub, me, { ticket: priv.ticket });
    if (!moves.length) return null;
    let m = rng.pick(moves);
    if (rng.next() < 0.8) {
      const plain = moves.filter((x) => !x.brk);
      let best = -Infinity;
      for (const x of plain.length ? plain : moves) {
        const b = { pieces: pub.pieces.map((p, k) => (k === x.p ? { o: p.o, c: x.to } : p)), walls: pub.walls.slice() };
        if (x.broke !== null) b.walls[x.broke] = null;
        b.walls[x.edge] = me;
        const value = wbReach(b, me) + rng.next() * 0.9;
        if (value > best) { best = value; m = x; }
      }
    }
    return { t: 'move', s: pub.stage, k: pub.turnNo, p: m.p, path: m.path, wall: m.wall, brk: m.brk };
  },

  // 그라데이션: 규칙에 맞는 배치를 아무렇게나 고르고(가끔 5분을 넘겨 0~6이 된다), 낼 차례에는 남은 통 가운데 아무거나 낸다.
  gradation(pub, priv, me, rng) {
    if (!priv || !priv.playing) return null;
    if (pub.phase === 'place') {
      if (priv.nums || rng.next() < 0.35) return null;
      for (let k = 0; k < 40; k++) {
        const nums = rng.shuffle([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 0, 1, 2, 3, 4, 5, 6, 7, 8, 9]).slice(0, 7).sort((a, b) => a - b);
        if (nums.reduce((a, b) => a + b, 0) <= 30) return { t: 'place', m: pub.matchNo, nums };
      }
      return { t: 'place', m: pub.matchNo, nums: [0, 0, 1, 3, 6, 9, 9] };
    }
    if (pub.cur !== me || rng.next() < 0.25) return null;
    const free = priv.used.map((u, i) => (u ? -1 : i)).filter((i) => i >= 0);
    return { t: 'pick', m: pub.matchNo, r: pub.round, i: rng.pick(free) };
  },

  // 인디언 포커: 상대 카드가 높을수록 자주 포기하고, 낮으면 더 건다. 가끔 60초를 넘겨 포기가 된다.
  'indian-poker'(pub, priv, me, rng) {
    if (!priv || pub.phase !== 'bet' || pub.cur !== me) return null;
    if (rng.next() < 0.25) return null;
    const opp = pub.pids.find((id) => id !== me);
    const need = pub.bet[opp] - pub.bet[me];                         // 맞추려면 더 내야 하는 칩
    const room = pub.cap - pub.bet[opp];                             // 더 걸 수 있는 칩
    const base = { h: pub.hand, k: pub.k };
    if (rng.next() < (priv.see >= 9 ? 0.6 : priv.see >= 7 ? 0.3 : 0.06)) return { t: 'fold', ...base };
    if (need > 0 && (room < 1 || rng.next() < 0.55)) return { t: 'call', ...base };
    if (room < 1) return { t: 'fold', ...base };
    return { t: 'raise', ...base, n: 1 + rng.int(Math.min(room, priv.see <= 4 ? 5 : 2)) };
  },

  // 양면포커: 큰 쪽 면을 주로 고른다. 두 숫자가 모두 상대 앞면보다 크면 양면을 자주 선언하고, 아니어도 드물게 선언한다. 가끔 60초를 넘겨 포기가 된다.
  'double-sided-poker'(pub, priv, me, rng) {
    if (!priv || !Number.isInteger(priv.f) || pub.cur !== me || (pub.phase !== 'bet' && pub.phase !== 'answer')) return null;
    if (rng.next() < 0.2) return null;
    const opp = pub.pids.find((id) => id !== me);
    const base = { h: pub.hand, k: pub.k };
    if (pub.phase === 'answer') return { t: rng.next() < 0.92 ? 'open' : 'fold', ...base };   // 양면 선언을 받으면 대개 공개한다
    const locked = pub.side[me];
    const side = locked || (rng.next() < 0.8 ? (priv.f >= priv.b ? 'F' : 'B') : rng.pick(['F', 'B']));
    const mine = side === 'F' ? priv.f : priv.b;
    const withSide = locked ? {} : { side };
    const need = pub.bet[opp] - pub.bet[me];                         // 맞추려면 더 내야 하는 칩
    const room = pub.cap - pub.bet[opp];                             // 더 걸 수 있는 칩
    // 상대가 앞면으로 정했으면 그 숫자를 알고, 뒷면으로 정했으면 모른다(내 두 숫자가 모두 8 이상일 때만 자주 선언)
    const sure = pub.side[opp] === 'F' ? Math.min(priv.f, priv.b) > pub.fronts[opp] : Math.min(priv.f, priv.b) >= 8;
    if (pub.dblCost && pub.dblCost <= pub.stack[me] && rng.next() < (sure ? 0.7 : 0.05)) return { t: 'double', ...base };
    if (rng.next() < (mine <= 3 ? 0.5 : mine <= 5 ? 0.2 : 0.05)) return { t: 'fold', ...base };
    if (need > 0 && (room < 1 || rng.next() < 0.55)) return { t: 'call', ...base, ...withSide };
    if (room < 1) return { t: 'fold', ...base };
    return { t: 'raise', ...base, ...withSide, n: 1 + rng.int(Math.min(room, mine >= 8 ? 5 : 2)) };
  },

  // 모노레일: 한 줄 3장 안에 고리를 완성할 수 있으면 대개 완성한다. 남은 타일로 완성할 수 없다고 확인되면 대개 불가능을 선언한다.
  // 나머지는 끊긴 끝에 타일을 하나(가끔 곧은 길 두세 장)를 잇거나, 아무 데나 붙인다. 증명할 차례면 찾은 답을 낸다. 가끔 시간을 넘겨 진다.
  monorail(pub, priv, me, rng) {
    if (!priv || priv.side === null || pub.phase === 'over') return null;
    const side = priv.side;
    if (pub.phase === 'prove') {
      if (pub.claim.prover !== side || rng.next() < 0.3) return null;
      const found = MR.solve(pub.tiles, pub.left, { budget: 30000 });
      return { t: 'prove', n: pub.n, tiles: Array.isArray(found) && rng.next() < 0.9 ? found : [] };
    }
    if (pub.cur !== side || rng.next() < 0.15) return null;
    const base = { n: pub.n };
    const win = MR.solve(pub.tiles, Math.min(3, pub.left), { budget: 3000, filter: MR.inLine });
    if (Array.isArray(win) && rng.next() < 0.85) return { t: 'place', ...base, tiles: win };
    if (pub.n >= 1) {
      const can = pub.left <= 10 ? MR.solve(pub.tiles, pub.left, { budget: 4000 }) : undefined;
      if ((can === null && rng.next() < 0.85) || (pub.n >= 3 && rng.next() < 0.03)) return { t: 'impossible', ...base };
    }
    const taken = new Set(pub.tiles.map((t) => MR.key(t.x, t.y)));
    const ends = [];
    for (const t of pub.tiles) for (const d of MR.dirsOf(MR.exitsOf(t.s))) {
      const x = t.x + MR.STEP[d][0], y = t.y + MR.STEP[d][1];
      if (!taken.has(MR.key(x, y))) ends.push({ x, y, d });
    }
    let tiles;
    if (ends.length && rng.next() < 0.8) {
      const { x, y, d } = rng.pick(ends);
      const out = rng.pick([d, MR.LEFT[d], MR.RIGHT[d]]);
      tiles = [[x, y, MR.SHAPE_OF[MR.OPP[d] | out]]];
      if (out === d && rng.next() < 0.3) {                            // 곧게 두세 장
        for (let i = 1; i < 1 + rng.int(2) + 1 && tiles.length < pub.left; i++) {
          const nx = x + MR.STEP[d][0] * i, ny = y + MR.STEP[d][1] * i;
          if (taken.has(MR.key(nx, ny))) break;
          tiles.push([nx, ny, MR.SHAPE_OF[MR.OPP[d] | d]]);
        }
      }
    }
    if (!tiles || MR.checkTiles(pub.tiles, tiles, pub.left, true)) {  // 아무 데나 붙인다: 놓인 타일 옆 빈칸에 아무 모양
      const free = [];
      for (const t of pub.tiles) for (const d of [1, 2, 4, 8]) {
        const x = t.x + MR.STEP[d][0], y = t.y + MR.STEP[d][1];
        if (!taken.has(MR.key(x, y))) free.push([x, y]);
      }
      const [x, y] = rng.pick(free);
      tiles = [[x, y, rng.pick(Object.keys(MR.SHAPES))]];
    }
    return { t: 'place', ...base, tiles };
  },

  // 나인 멘스 모리스: 밀을 만들 수 있으면 대개 만들고, 놓는 단계에서는 상대의 밀을 대개 막는다. 나머지는 무작위. 가끔 90초를 넘겨 그 판을 진다.
  'nine-mens-morris'(pub, priv, me, rng) {
    if (!priv || pub.phase !== 'play' || pub.pids[pub.cur] !== me) return null;
    if (rng.next() < 0.2) return null;
    const side = pub.cur;
    const moves = nmMoves(pub, side);
    const mill = moves.filter((m) => nmMills(pub.board, side, m.from, m.to).length);
    const block = moves.filter((m) => m.from === null && nmMills(pub.board, 1 - side, null, m.to).length);
    const m = mill.length && rng.next() < 0.85 ? rng.pick(mill) : block.length && rng.next() < 0.75 ? rng.pick(block) : rng.pick(moves);
    const can = nmMills(pub.board, side, m.from, m.to).length ? nmRemovable(nmAfter(pub.board, side, m.from, m.to), side) : [];
    const a = { t: m.from === null ? 'place' : 'move', g: pub.seq, n: pub.ply, to: NM_POINTS[m.to] };
    if (m.from !== null) a.from = NM_POINTS[m.from];
    if (can.length) a.take = NM_POINTS[rng.pick(can)];
    return a;
  },

  // 레이저 장기: 둘 수 있는 수를 모두 쏘아 보고 고른다. 상대 왕만 맞는 수가 있으면 대개 그 수를 두고, 내 왕이 맞는 수는 대개 피한다.
  // 내 기사는 잃지 않고 상대 기사만 없애는 수를 조금 더 좋아한다. 가끔 아무 수나 두고(자기 왕을 맞히기도 한다), 드물게 60초를 넘겨 진다.
  'laser-janggi'(pub, priv, me, rng) {
    if (!priv || pub.phase !== 'play' || pub.pids[pub.cur] !== me) return null;
    if (rng.next() < 0.04) return null;
    const side = pub.cur;
    const tried = ljActions(pub.cells, side).map((a) => ({ a, r: ljTry(pub.cells, side, a) }));
    const kill = tried.filter((x) => x.r.beam.kings.length === 1 && x.r.beam.kings[0] !== side);
    const safe = tried.filter((x) => !x.r.beam.kings.includes(side));
    const gain = safe.filter((x) => x.r.removed.length && x.r.removed.every((p) => p.o !== side));
    const roll = rng.next();
    const pick = kill.length && roll < 0.9 ? rng.pick(kill) : roll > 0.96 || !safe.length ? rng.pick(tried) : gain.length && roll < 0.6 ? rng.pick(gain) : rng.pick(safe);
    return { ...pick.a, g: pub.gameNo, n: pub.ply };
  },

  // 돼지 저금통: 컵 안은 봇도 볼 수 없다. 연습 상대는 memo에 "넣었다고 알려진 것"을 컵 번호별로 더해 두고(OBSERVE) 그것으로 답하고 의심한다.
  // 가끔 틀리게 기억한 답을 하고, 맞는 답을 섣불리 의심하기도 한다. 자동 시험(memo 없음)에서는 답과 의심을 무작위로 한다.
  'piggy-bank'(pub, priv, me, rng, now, memo = null) {
    if (!priv) return null;
    const know = memo ? OBSERVE['piggy-bank'](pub, memo) : null;
    const held = (cup) => (know && know.cups[cup]) || { b: 1, w: 1 };
    const k = pub.color === 'B' ? 'b' : 'w';
    const ticket = () => (!priv.ticket && pub.players.filter((p) => p.ticket).length < 3 && rng.next() < (memo ? 0.05 : 0.02) ? { t: 'ticket' } : null);
    if (pub.phase === 'put') {
      if (pub.cur !== me) return ticket();
      if (rng.next() < 0.3) return null;
      const total = 1 + rng.int(5), b = rng.int(total + 1);
      return { t: 'put', k: pub.no, b, w: total - b, to: rng.pick(pub.players.filter((p) => p.id !== me)).id };
    }
    if (pub.phase === 'answer') {
      if (pub.ann.to !== me) return ticket();
      if (rng.next() < 0.3) return null;
      const n = know ? (rng.next() < 0.75 ? held(pub.ann.cup)[k] : Math.max(0, held(pub.ann.cup)[k] + rng.pick([-1, 1, 2]))) : 1 + rng.int(8);
      return { t: 'answer', k: pub.no, n };
    }
    if (pub.phase === 'doubt') {
      if (pub.ann.to === me) return null;
      const chance = !know ? 0.1 : held(pub.ann.cup)[k] !== pub.ans.n ? 0.5 : 0.01;
      return rng.next() < chance ? { t: 'doubt', k: pub.no } : null;
    }
    if (pub.phase === 'guess' && pub.rs.cand === me) {
      if (rng.next() < 0.5) return null;
      if (rng.next() < 0.4) return { t: 'skip', r: pub.resets };
      return { t: 'guess', r: pub.resets, g: Object.fromEntries(pub.rs.cups.map((n) => [n, [held(n).b, held(n).w]])) };
    }
    return null;
  },

  // 시간 경매: 예고 때 버튼을 누르고, 신호 뒤에는 조금 버티다가 뗀다. 자기 남은 시간은 봇도 모른다.
  // 연습 상대는 memo에 "이번 경매에 낄지"를 적어 두고 그대로 한다. 자동 시험에서는 그때그때 정하고, 가끔 예고 중에 마음을 바꿔 뗀다.
  'time-auction'(pub, priv, me, rng, now, memo = null) {
    if (!priv || !priv.inPlayoff) return null;
    if (pub.phase === 'run') return priv.holding && rng.next() < 0.35 ? { t: 'up', r: pub.round } : null;
    if (pub.phase !== 'gap' && pub.phase !== 'ready') return null;
    if (priv.holding) return !memo && rng.next() < 0.05 ? { t: 'up', r: pub.round } : null;
    if (pub.phase !== 'ready') return null;
    if (!memo) return rng.next() < 0.5 ? { t: 'down', r: pub.round } : null;
    if (!memo.ta || memo.ta.round !== pub.round) memo.ta = { round: pub.round, join: rng.next() < 0.7 };
    return memo.ta.join ? { t: 'down', r: pub.round } : null;
  },

  // 헥사곤: 숫자는 가려져 있으므로, 사람이 외운 것을 흉내 내려고 판 번호로 숫자를 되찾는다.
  // 이미 나온 줄의 목록은 화면에 없어서 봇도 모른다. 그래서 자동 시험에서는 이미 나온 줄을 다시 부르기도 한다.
  // 연습 상대는 memo(자기만 쓰는 메모)를 넘겨 준다. 그러면 방금 나온 답을 볼 때마다 적어 두고, 적어 둔 줄은 다시 부르지 않는다.
  hexagon(pub, priv, me, rng, now, memo = null) {
    let said = [];
    if (memo) {
      if (!memo.hx || memo.hx.bi !== pub.bi) memo.hx = { bi: pub.bi, said: [] };
      said = memo.hx.said;
      if (pub.call && pub.call.key && !said.includes(pub.call.key)) said.push(pub.call.key);
    }
    if (pub.phase === 'open') return rng.next() < 0.6 ? { t: 'buzz', b: pub.bi } : null;
    if (pub.phase !== 'name' || pub.turn !== me) return null;
    const board = HX_BOARDS.find((b) => b.n === pub.n);
    const good = findLines(board.nums, board.target).filter((l) => !said.includes(l.join('-')));
    const roll = rng.next();
    if (roll < 0.08) return null;                                            // 10초를 넘긴다
    const cells = roll < 0.7 && good.length ? rng.pick(good) : roll < 0.92 ? rng.pick(HX_LINES) : rng.shuffle([...Array(19).keys()]).slice(0, 3);
    return { t: 'name', b: pub.bi, cells: rng.shuffle(cells) };
  },
};

/** 규칙에 어긋나거나 때늦은 입력. 거절되어야 한다. */
/** 벽바둑: 벽을 넘지 않고 걸어서, me의 말이 다른 사람의 말보다 먼저 닿는 칸 수에서 남들 중 가장 많은 사람의 칸 수를 뺀 값. */
function wbReach(b, me) {
  const dist = {};
  for (const o of new Set(b.pieces.map((p) => p.o))) {
    const d = Array(WB_N * WB_N).fill(Infinity);
    const queue = b.pieces.filter((p) => p.o === o).map((p) => p.c);
    for (const c of queue) d[c] = 0;
    for (let k = 0; k < queue.length; k++) {
      for (let dir = 0; dir < 4; dir++) {
        const e = wbEdge(queue[k], dir);
        if (e < 0 || b.walls[e] !== null) continue;
        const nx = wbNeighbor(queue[k], dir);
        if (d[nx] === Infinity) { d[nx] = d[queue[k]] + 1; queue.push(nx); }
      }
    }
    dist[o] = d;
  }
  const count = {};
  for (let c = 0; c < WB_N * WB_N; c++) {
    let who = null, min = Infinity, tie = false;
    for (const o of Object.keys(dist)) { if (dist[o][c] < min) { min = dist[o][c]; who = o; tie = false; } else if (dist[o][c] === min) tie = true; }
    if (who !== null && !tie && min < Infinity) count[who] = (count[who] || 0) + 1;
  }
  const others = Object.keys(dist).filter((o) => o !== me).map((o) => count[o] || 0);
  return (count[me] || 0) - Math.max(0, ...others);
}

/**
 * 연습 상대가 자기 차례가 아닐 때도 화면에 나온 것을 memo에 적어 두는 곳(사람이 듣고 외우는 것을 흉내 낸다).
 * 돼지 저금통: 차례마다 "어느 컵에 무엇을 몇 개 넣었다"가 한 번 알려진다. 컵 번호별로 더해 둔다. 리셋되면 지운다.
 */
export const OBSERVE = {
  'piggy-bank'(pub, memo) {
    if (!memo.pb || memo.pb.resets !== pub.resets) memo.pb = { resets: pub.resets, cups: {}, seen: 0 };
    const know = memo.pb;
    if (pub.ann && know.seen !== pub.no) {
      know.seen = pub.no;
      const c = know.cups[pub.ann.cup] || (know.cups[pub.ann.cup] = { b: 1, w: 1 });
      c.b += pub.ann.b; c.w += pub.ann.w;
    }
    return know;
  },
};

export function junkAction(rng) {
  return rng.pick([
    { t: 'answer', q: -1, n: 3 }, { t: 'answer', q: 999, n: 1 }, { t: 'submit', r: 999, n: 1, c: 'R' }, { t: 'place', r: 0 },
    { t: 'play', s: 0, r: 0, n: 5 }, { t: 'name', b: -5, cards: [1, 2, 3] }, { t: 'move', g: 0, m: -1, from: 0, to: 3 },
    { t: 'secret', m: 1, f: '1+1=3+0+0' }, { t: 'secret', m: 1, f: '12+3=15' }, { t: 'guess', m: 1, r: 99, g: '111111111' }, { t: 'guess', m: 1, r: 1, g: '12+3' },
    { t: 'play', s: 1, r: 1, n: -3 }, { t: 'play', s: 1, r: 1, n: 1.5 }, { t: 'play', s: 1, r: 1, n: 500 }, { t: 'buzz', b: -1 }, { t: 'name', b: -5, cells: [0, 1, 2] },
    { t: 'down', r: -1 }, { t: 'up', r: 999 }, { t: 'down' },
    { t: 'peek', k: -1, open: true, pair: 0 }, { t: 'peek', k: 1, open: true, pair: 9 }, { t: 'save', k: 1, n: 9, pair: 0 }, { t: 'turn', k: 1, by: 5 },
    { t: 'put', k: -1, b: 1, w: 1, to: 'P1' }, { t: 'put', k: 1, b: 9, w: 0, to: 'P1' }, { t: 'put', k: 1, b: 0, w: 0, to: 'P1' }, { t: 'doubt', k: -1 }, { t: 'guess', r: -1, g: {} }, { t: 'skip', r: -1 },
    { t: 'place', s: -1, k: 0, c: 3 }, { t: 'place', s: 1, k: -1, c: 3 }, { t: 'move', s: 1, k: -1, p: 0, path: [1], wall: 1 }, { t: 'move', s: 2, k: -1, p: 0, path: [], wall: 0 },
    { t: 'place', m: -1, nums: [0, 1, 2, 3, 4, 5, 6] }, { t: 'place', m: 1, nums: [9, 9, 9, 9, 9, 9, 9] }, { t: 'place', m: 1, nums: [0, 1, 2, 3, 7, 9, 9] }, { t: 'pick', m: -1, r: 0, i: 0 }, { t: 'pick', m: 1, r: 0, i: 7 },
    { t: 'raise', h: -1, k: 0, n: 1 }, { t: 'raise', h: 1, k: 0, n: 0 }, { t: 'raise', h: 1, k: 0, n: 999 }, { t: 'call', h: -1, k: 0 }, { t: 'fold', h: -1, k: 0 }, { t: 'fold', h: 1, k: -1 },
    { t: 'place', g: -1, n: 0, to: 'A1' }, { t: 'place', g: 1, n: 0, to: 'D4' }, { t: 'place', g: 1, n: -1, to: 'A1' }, { t: 'move', g: 1, n: -1, from: 'A1', to: 'D1' }, { t: 'move', g: 1, n: 0, from: 'A1', to: 'D1', take: 'G7' },
    { t: 'move', g: 1, n: 0, from: 'A1', to: 'B2' }, { t: 'move', g: 1, n: 0, from: 'C3', to: 'C4' }, { t: 'turn', g: 1, n: 0, at: 'A4', cw: true }, { t: 'turn', g: 1, n: 0, at: 'H5', cw: true }, { t: 'turn', g: -1, n: 0, at: 'A1', cw: true }, { t: 'turn', g: 1, n: 0, at: 'Z9' },
    { t: 'double', h: -1, k: 0 }, { t: 'double', h: 1, k: 0 }, { t: 'open', h: 1, k: 0 },
    { t: 'place', n: -1, tiles: [[-1, 0, 'H']] }, { t: 'place', n: 0, tiles: [[5, 5, 'H']] }, { t: 'place', n: 0, tiles: [[-1, 0, 'Q']] }, { t: 'impossible', n: -1 }, { t: 'impossible', n: 0 }, { t: 'prove', n: 0, tiles: [] },
    { t: 'nope' }, {},
  ]);
}
