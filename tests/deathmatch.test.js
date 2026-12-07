// 데스매치 게임팩(레이저 장기, 양면포커, 모노레일) 규칙 테스트.
// 매뉴얼의 "딜러 손계산" 사례를 그대로 넣고, 무작위 자동 플레이로 규칙이 깨지지 않는지 본다.
// 게임팩을 여러 갈래에서 함께 만드는 동안 tests/logic.test.js가 서로 부딪히지 않게 파일을 따로 두었다(도우미 몇 개는 그 파일과 같은 것이다).

import test from 'node:test';
import assert from 'node:assert/strict';
import { clone } from '../core/util.js';
import { makeRng } from '../core/rng.js';
import { BOTS, junkAction } from '../core/bots.js';
import * as lj from '../games/laser-janggi.logic.js';
import * as dp from '../games/double-sided-poker.logic.js';
import * as mr from '../games/monorail.logic.js';

const T0 = 1_800_000_000_000;
// 무작위 판 수. 기본은 빠른 확인용이고, GAMBIT_SCALE=1 로 돌리면 본문에 적힌 판 수를 전부 돈다.
const SCALE = Number(process.env.GAMBIT_SCALE || 0.05);
const runs = (full) => Math.max(40, Math.round(full * SCALE));
const people = (n) => Array.from({ length: n }, (_, i) => ({ id: 'P' + (i + 1), name: '참가자' + (i + 1) }));

/** 엔진과 같은 방식으로 입력 하나를 적용한다: 복사본에 적용하고 거절이면 버린다. */
function act(logic, box, pid, action, now, strict = true) {
  const draft = clone(box.st);
  const before = strict ? JSON.stringify(box.st) : null;
  const r = logic.applyAction(draft, pid, action, { now });
  if (strict) assert.equal(JSON.stringify(box.st), before, '규칙 함수는 넘겨받은 복사본만 고쳐야 한다');
  if (r && r.ok) box.st = draft;
  return r;
}
function tick(logic, box, timerId, now) { const d = clone(box.st); logic.onTimer(d, timerId, { now }); box.st = d; }
function nextTimer(logic, st) { return (logic.timers(st) || []).slice().sort((a, b) => a.at - b.at)[0] || null; }

// ───────────────────────── 레이저 장기 ─────────────────────────
const N = 0, E = 1, S = 2, W = 3;            // 방향 번호
const NE = 0, SE = 1, SW = 2, NW = 3;        // 삼각 기사의 거울이 향한 쪽
const SLASH = 0, BACK = 1;                   // 분기 말의 기울기: '/', '╲'

/** 시험용 판. list: ['A1', 주인, 종류, 방향] 묶음들. */
function ljBoard(list) {
  const cells = Array(64).fill(null);
  for (const [name, o, t, d = 0] of list) { assert.ok(lj.cellOf(name) >= 0 && !cells[lj.cellOf(name)], `시험 판의 칸 이름 ${name}`); cells[lj.cellOf(name)] = { o, t, d }; }
  return cells;
}
// 두 발사대와 두 왕만 있는 판에 말을 더한다. 왕은 발사대가 어느 쪽을 보든 빛이 바로 닿지 않는 B7과 G2에 둔다(kings로 바꿀 수 있다)
const ljBase = (list, { b = E, w = W, kings = ['B7', 'G2'] } = {}) => ljBoard([['A1', 0, 'L', b], ['H8', 1, 'L', w], [kings[0], 0, 'K'], [kings[1], 1, 'K'], ...list]);
const segNames = (beam) => beam.segs.map(([c1, r1, c2, r2]) => `${'ABCDEFGH'[c1]}${r1 + 1}>${c2 < 0 || c2 > 7 || r2 < 0 || r2 > 7 ? '밖' : 'ABCDEFGH'[c2] + (r2 + 1)}`);

function ljOpen(config = {}, seed = 5) {
  const box = { st: lj.createState({ players: people(2), config, seed, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    send: (side, a) => { now += 1000; return act(lj, box, box.st.pids[side], { ...a, g: box.st.gameNo, n: box.st.ply }, now); },
    move: (side, from, to) => g.send(side, { t: 'move', from, to }),
    turn: (side, at, cw) => g.send(side, cw === undefined ? { t: 'turn', at } : { t: 'turn', at, cw }),
    fire: () => { const t = nextTimer(lj, box.st); now = t.at; tick(lj, box, t.id, now); },
    /** 시험용: 판과 둘 차례를 정해 놓는다. */
    set: (cells, cur = 0, more = {}) => { Object.assign(box.st, { cells, cur, ...more }); },
    at: (name) => box.st.cells[lj.cellOf(name)],
  };
  return g;
}

test('레이저 장기: 시작 배치가 매뉴얼 32와 같다 (검은 편 좌표, 흰 편은 180도 돌린 자리. 처음 쏜 빛은 아무도 맞히지 않는다)', () => {
  const cells = lj.startCells();
  const show = (name) => { const p = cells[lj.cellOf(name)]; return p ? `${p.o}${p.t}${p.d}` : null; };
  // 검은 편: A1 발사대 동, A4 왕, H1 분기 ╲, 삼각 H7 북서·A6 북동·D5 북동·D4 남동·E1 북서, 사각 A3·A5 동
  assert.deepEqual(['A1', 'A4', 'H1', 'H7', 'A6', 'D5', 'D4', 'E1', 'A3', 'A5'].map(show),
    [`0L${E}`, '0K0', `0S${BACK}`, `0T${NW}`, `0T${NE}`, `0T${NE}`, `0T${SE}`, `0T${NW}`, `0Q${E}`, `0Q${E}`]);
  // 흰 편: 열은 A↔H, 행은 1↔8로 뒤집은 자리. 방향도 반대(분기 말의 기울기는 180도 돌려도 같다)
  assert.deepEqual(['H8', 'H5', 'A8', 'A2', 'H3', 'E4', 'E5', 'D8', 'H6', 'H4'].map(show),
    [`1L${W}`, '1K0', `1S${BACK}`, `1T${SE}`, `1T${SW}`, `1T${SW}`, `1T${NW}`, `1T${SE}`, `1Q${W}`, `1Q${W}`]);
  for (const side of [0, 1]) {
    const mine = cells.filter((p) => p && p.o === side).map((p) => p.t).sort().join('');
    assert.equal(mine, 'KLQQSTTTTT', '발사대 1, 왕 1, 분기 말 1, 삼각 기사 5, 사각 기사 2');
  }
  assert.deepEqual(lj.knights(cells), [7, 7]);
  // 검은 편의 첫 빛: A1에서 동쪽 → E1 삼각(서로 들어와 북으로) → E4 흰 삼각(남으로 들어와 서로) → D4 삼각(동으로 들어와 남으로) → 판 밖
  const black = lj.trace(cells, 0);
  assert.deepEqual([segNames(black), black.hits, black.kings], [['A1>E1', 'E1>E4', 'E4>D4', 'D4>밖'], [], []]);
  const white = lj.trace(cells, 1);
  assert.deepEqual([segNames(white), white.hits, white.kings], [['H8>D8', 'D8>D5', 'D5>E5', 'E5>밖'], [], []]);
});

test('레이저 장기: 매뉴얼 손계산 (북동 삼각에 북쪽 면으로 들어오면 동쪽으로 나가고 기사는 남는다)', () => {
  const cells = ljBase([['H3', 0, 'T', NE]], { w: S });
  const beam = lj.trace(cells, 1);                                     // 흰 발사대 H8이 남쪽으로 쏜다
  assert.deepEqual([segNames(beam), beam.hits, beam.kings], [['H8>H3', 'H3>밖'], [], []]);
  assert.deepEqual(beam.segs[1], [7, 2, 8, 2], '동쪽으로 판 밖까지');
  // 삼각 기사 네 방향: 거울 두 면으로 들어오면 서로 바꿔 나가고, 나머지 두 면으로 들어오면 사라진다
  for (const [d, a, b] of [[NE, N, E], [SE, E, S], [SW, S, W], [NW, W, N]]) {
    for (let travel = 0; travel < 4; travel++) {
      // D4의 삼각 기사에 travel 방향으로 가는 빛을 보낸다: 검은 발사대를 그 반대쪽 끝에 둔 것처럼 직접 따라간다
      const from = { [N]: 'D1', [E]: 'A4', [S]: 'D8', [W]: 'H4' }[travel];
      const board = ljBoard([[from, 0, 'L', travel], ['D4', 1, 'T', d], ['A8', 0, 'K'], ['H1', 1, 'K']]);
      const face = (travel + 2) % 4;                                    // 빛이 들어오는 면
      const out = lj.trace(board, 0);
      if (face === a || face === b) {
        const exit = face === a ? b : a;
        assert.deepEqual(out.hits, [], `삼각 ${d}, 들어온 면 ${face}`);
        const last = out.segs[out.segs.length - 1];
        assert.deepEqual([Math.sign(last[2] - last[0]), Math.sign(last[3] - last[1])], lj.DIRS[exit], `삼각 ${d}: ${face} 면으로 들어오면 ${exit} 면으로 나간다`);
      } else assert.deepEqual([out.hits, out.segs.length], [[lj.cellOf('D4')], 1], `삼각 ${d}: 거울이 없는 ${face} 면에 맞으면 사라진다`);
    }
  }
});

test('레이저 장기: 매뉴얼 손계산 (서쪽에만 거울이 있는 사각에 남쪽 면으로 들어오면 기사가 사라지고 그 가지는 끝난다)', () => {
  const cells = ljBase([['A4', 1, 'Q', W]], { b: N });
  const beam = lj.trace(cells, 0);                                     // 검은 발사대 A1이 북쪽으로 쏜다
  assert.deepEqual([segNames(beam), beam.hits, beam.kings], [['A1>A4'], [lj.cellOf('A4')], []]);
  // 거울 면(남쪽)으로 들어오면 온 길로 되돌아가 발사대에서 끝난다. 발사대는 사라지지 않는다
  const back = lj.trace(ljBase([['A4', 1, 'Q', S]], { b: N }), 0);
  assert.deepEqual([segNames(back), back.hits, back.kings], [['A1>A4', 'A4>A1'], [], []]);
});

test('레이저 장기: 분기 말은 빛을 지나가는 가지와 꺾이는 가지로 나눈다. 기울기에 따라 꺾이는 쪽이 다르다', () => {
  // '/' : 북↔서, 남↔동 면이 짝. 동쪽으로 가던 빛(서쪽 면으로 들어옴)은 북쪽 면으로 나간다
  const slash = lj.trace(ljBase([['D1', 0, 'S', SLASH]]), 0);
  assert.deepEqual(slash.segs.map((s) => s.join()).sort(), ['0,0,3,0', '3,0,3,8', '3,0,8,0'], 'A1에서 D1까지, 꺾인 가지는 북쪽으로 판 밖까지, 지나간 가지는 동쪽으로 판 밖까지');
  const toKing = lj.trace(ljBase([['D1', 0, 'S', SLASH]], { kings: ['B7', 'G1'] }), 0);
  assert.deepEqual([toKing.kings, toKing.segs.some((s) => s.join() === '3,0,6,0')], [[1], true], '지나간 가지가 G1의 흰 왕에 닿는다');
  // '╲' : 북↔동, 남↔서 면이 짝. 동쪽으로 가던 빛은 남쪽 면으로 나간다(1행에서는 바로 판 밖)
  const back = lj.trace(ljBase([['D1', 0, 'S', BACK]]), 0);
  assert.deepEqual(back.segs.find((s) => s[0] === 3 && s[2] === 3), [3, 0, 3, -1]);
  // 북쪽으로 가던 빛: '/'는 동쪽으로, '╲'는 서쪽으로 꺾는다
  const up1 = lj.trace(ljBase([['A3', 0, 'S', SLASH]], { b: N }), 0);
  assert.ok(up1.segs.some((s) => s.join() === '0,2,8,2') && up1.segs.some((s) => s.join() === '0,2,0,8'));
  const up2 = lj.trace(ljBase([['A3', 0, 'S', BACK]], { b: N }), 0);
  assert.ok(up2.segs.some((s) => s.join() === '0,2,-1,2'));
  // 분기 말과 발사대는 맞아도 사라지지 않는다
  assert.deepEqual([slash.hits, back.hits, up1.hits, up2.hits], [[], [], [], []]);
});

test('레이저 장기: 같은 칸을 같은 방향으로 다시 지나게 되는 빛은 거기서 닫는다 (돌고 도는 길에서도 끝난다)', () => {
  // A1에서 북쪽 → A3 삼각(동쪽으로) → D3 분기 ╲ → G3 삼각(북쪽으로) → G6 삼각(서쪽으로) → D6 삼각(남쪽으로) → 다시 D3 분기 말
  const cells = ljBase([['A3', 0, 'T', SE], ['D3', 0, 'S', BACK], ['G3', 0, 'T', NW], ['G6', 0, 'T', SW], ['D6', 0, 'T', SE]], { b: N });
  const beam = lj.trace(cells, 0);
  assert.deepEqual([beam.hits, beam.kings], [[], []]);
  assert.ok(beam.segs.length <= 12, `구간 수 ${beam.segs.length}`);
  assert.ok(beam.segs.every(([c1, r1, c2, r2]) => c1 === c2 || r1 === r2), '빛은 가로나 세로로만 간다');
  // 마주 보는 사각 기사 사이를 오가는 빛도 끝난다
  const pong = lj.trace(ljBase([['C1', 0, 'S', SLASH], ['F1', 1, 'Q', W], ['C5', 1, 'Q', S]]), 0);
  assert.deepEqual([pong.hits, pong.kings], [[], []]);
});

test('레이저 장기: 한 칸 옮기기와 90도 돌리기. 발사대는 못 옮기고 판 안쪽 두 방향만, 왕은 못 돌린다', () => {
  const g = ljOpen();
  g.set(lj.startCells(), 0);
  assert.match(g.move(0, 'A1', 'B1').error, /발사대는 옮길 수 없습니다/);
  assert.match(g.move(0, 'A3', 'C3').error, /한 칸만/);
  assert.match(g.move(0, 'A3', 'A4').error, /빈칸으로만/);
  assert.match(g.move(0, 'H6', 'G6').error, /내 말을/, '상대 말은 옮길 수 없다');
  assert.match(g.move(0, 'B2', 'B3').error, /내 말을/, '빈칸에는 말이 없다');
  assert.match(g.turn(0, 'A4', true).error, /왕은 돌릴 수 없습니다/);
  assert.match(g.turn(0, 'A3').error, /돌릴 방향/);
  assert.match(g.turn(1, 'H6', true).error, /내 차례가 아닙니다/);
  assert.match(act(lj, g.box, g.st.pids[0], { t: 'turn', at: 'A3', cw: true, g: 1, n: 5 }, g.now + 1).error, /지난 차례/);
  assert.match(act(lj, g.box, 'P9', { t: 'turn', at: 'A3', cw: true, g: 1, n: 0 }, g.now + 1).error, /참가자가 아닙니다/);
  // 사각 기사 A3(동쪽 거울)을 시계 방향으로 돌리면 남쪽, 반시계 방향이면 북쪽
  assert.equal(g.turn(0, 'A3', true).ok, true);
  assert.deepEqual([g.at('A3').d, g.st.ply, g.st.cur, g.st.last.t, g.st.last.p, g.st.last.cw], [S, 1, 1, 'turn', 'Q', true]);
  assert.equal(g.turn(1, 'H6', false).ok, true);
  assert.equal(g.at('H6').d, S, '서쪽 거울을 반시계 방향으로 돌리면 남쪽');
  // 발사대: 검은 편은 북·동, 흰 편은 남·서 사이만 오간다(어느 쪽으로 돌려도 같다)
  assert.equal(g.turn(0, 'A1', false).ok, true);
  assert.deepEqual([g.at('A1').d, g.st.last.cw, segNames(g.st.last.beam)], [N, null, ['A1>A2', 'A2>밖']], '북쪽으로 쏜 빛은 A2의 흰 삼각에 꺾여 동쪽으로 나간다');
  assert.equal(g.turn(1, 'H8').ok, true);
  assert.deepEqual([g.at('H8').d, segNames(g.st.last.beam)], [S, ['H8>H7', 'H7>밖']]);
  assert.equal(g.turn(0, 'A1', true).ok, true);
  assert.equal(g.at('A1').d, E);
  assert.equal(g.turn(1, 'H8', true).ok, true);
  assert.equal(g.at('H8').d, W);
  // 분기 말은 옮길 수도 있고, 돌리면 기울기가 바뀐다
  assert.equal(g.move(0, 'H1', 'G2').ok, true);
  assert.deepEqual([g.at('H1'), g.at('G2').t, g.st.last.from, g.st.last.to, g.st.last.p], [null, 'S', lj.cellOf('H1'), lj.cellOf('G2'), 'S']);
  assert.equal(g.turn(1, 'A8').ok, true);
  assert.equal(g.at('A8').d, SLASH);
  // 대각선으로 한 칸. 왕도 한 칸 옮길 수 있다
  assert.equal(g.move(0, 'A6', 'B7').ok, true);
  assert.deepEqual([g.at('A6'), g.at('B7').t], [null, 'T']);
  assert.equal(g.move(1, 'H5', 'G5').ok, true);
  assert.equal(g.at('G5').t, 'K');
  assert.deepEqual([g.st.phase, g.st.ply, lj.knights(g.st.cells)], ['play', 10, [7, 7]], '여기까지 아무 말도 사라지지 않았다');
  // 시작 배치에서 D4의 삼각을 치우면 E4에서 꺾인 빛이 A4의 내 왕까지 간다: 첫 수에도 스스로 질 수 있다
  const h = ljOpen();
  h.set(lj.startCells(), 0);
  assert.equal(h.move(0, 'D4', 'C3').ok, true);
  assert.deepEqual([h.st.phase, h.st.winner, h.st.last.beam.kings, segNames(h.st.last.beam)], ['over', 1, [0], ['A1>E1', 'E1>E4', 'E4>A4']]);
});

test('레이저 장기: 거울이 없는 면에 맞은 기사는 내 것이든 상대 것이든 함께 사라진다. 갈라진 빛에 맞은 말은 한꺼번에 치운다', () => {
  const g = ljOpen();
  // 검은 편이 분기 말 C2를 C1로 옮긴다: 지나간 가지는 F1의 흰 삼각(거울 없는 면), 꺾인 가지는 C5의 검은 사각(거울 없는 면)에 닿는다
  g.set(ljBase([['C2', 0, 'S', SLASH], ['F1', 1, 'T', NE], ['C5', 0, 'Q', N]]), 0);
  assert.equal(g.move(0, 'C2', 'C1').ok, true);
  assert.deepEqual(g.st.last.beam.hits, [lj.cellOf('F1'), lj.cellOf('C5')]);
  assert.deepEqual(g.st.last.removed.map((p) => [lj.cellName(p.i), p.o, p.t]), [['F1', 1, 'T'], ['C5', 0, 'Q']]);
  assert.deepEqual([g.at('F1'), g.at('C5'), g.at('C1').t, g.st.phase, g.st.cur], [null, null, 'S', 'play', 1]);
  assert.deepEqual(lj.knights(g.st.cells), [0, 0]);
});

test('레이저 장기: 왕이 빛에 맞으면 그 왕의 주인이 진다. 내가 쏜 빛에 내 왕이 맞아도 진다', () => {
  const g = ljOpen();
  g.set(ljBase([['E2', 0, 'T', NW]]), 0);                              // 삼각을 E1로 내리면 빛이 북쪽으로 꺾인다. E 열에는 아무것도 없다
  assert.equal(g.move(0, 'E2', 'E1').ok, true);
  assert.equal(g.st.phase, 'play');
  const h = ljOpen();
  h.set(ljBase([['E2', 0, 'T', NW]], { kings: ['B7', 'E6'] }), 0);   // 흰 왕을 E6에 둔다
  assert.equal(h.move(0, 'E2', 'E1').ok, true);
  assert.deepEqual([h.st.phase, h.st.winner, h.st.res.why, h.st.res.by, h.st.last.beam.kings], ['over', 0, 'king', 0, [1]]);
  assert.equal(lj.getResult(h.st).rankings[0].label, '승리 (상대 왕을 맞힘)');
  assert.deepEqual(lj.getResult(h.st).eliminated, [h.st.pids[1]]);
  // 자기 왕을 맞히면 쏜 사람이 진다
  const k = ljOpen();
  k.set(ljBase([['E2', 0, 'T', NW]], { kings: ['E6', 'G2'] }), 0);
  assert.equal(k.move(0, 'E2', 'E1').ok, true);
  assert.deepEqual([k.st.phase, k.st.winner, k.st.res.why, k.st.res.by], ['over', 1, 'king', 0]);
  assert.equal(lj.getResult(k.st).rankings[0].label, '승리 (상대가 자기 왕을 맞힘)');
  assert.match(k.move(1, 'H8', 'G8').error, /지금은 둘 수 없습니다/);
});

test('레이저 장기: 매뉴얼 손계산 (갈라진 빛이 두 왕에 함께 닿으면 선을 바꿔 한 번 다시 한다. 다시 한 판에서도 그러면 남은 기사 수, 같으면 추첨)', () => {
  // 분기 말을 D1로 옮기면 지나간 가지는 G1의 흰 왕, 꺾인 가지는 D5의 검은 왕에 닿는다
  const both = (extra = []) => ljBoard([['A1', 0, 'L', E], ['H8', 1, 'L', W], ['D5', 0, 'K'], ['G1', 1, 'K'], ['D2', 0, 'S', SLASH], ...extra]);
  const g = ljOpen();
  const lead = g.st.lead;
  g.set(both(), 0);
  assert.equal(g.move(0, 'D2', 'D1').ok, true);
  assert.deepEqual([g.st.phase, g.st.res.win, g.st.res.why, g.st.last.beam.kings, g.st.deadline], ['show', null, 'both', [0, 1], g.now + 12000]);
  assert.equal(lj.isOver(g.st), false);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.gameNo, g.st.lead, g.st.cur, g.st.ply, g.st.last], ['play', 2, 1 - lead, 1 - lead, 0, null], '선을 바꿔 처음 배치부터 다시');
  assert.deepEqual(g.st.cells, lj.startCells());
  // 다시 한 판에서도 함께 맞으면 남은 기사 수로 가린다: 검은 편 삼각 1개, 흰 편 0개
  g.set(both([['A8', 0, 'T', NE]]), 0);
  assert.equal(g.move(0, 'D2', 'D1').ok, true);
  assert.deepEqual([g.st.phase, g.st.winner, g.st.res.why, g.st.res.decided, g.st.res.count], ['over', 0, 'both', 'count', [1, 0]]);
  assert.equal(lj.getResult(g.st).rankings[0].label, '승리 (두 왕이 다시 함께 맞아 남은 기사 수 1 대 0)');
  assert.match(lj.getResult(g.st).note, /다시 한 판/);
  // 기사 수도 같으면 추첨
  const h = ljOpen();
  h.set(both(), 0);
  h.move(0, 'D2', 'D1');
  h.fire();
  h.set(both(), 0);
  assert.equal(h.move(0, 'D2', 'D1').ok, true);
  assert.deepEqual([h.st.phase, h.st.res.decided, [0, 1].includes(h.st.winner), h.st.res.count], ['over', 'lot', true, [0, 0]]);
});

test('레이저 장기: 한 판이 120수가 되면 남은 기사 수, 같으면 추첨으로 가린다', () => {
  const g = ljOpen({ maxPlies: 4 });
  g.set(ljBase([['C6', 0, 'Q', N], ['F5', 1, 'Q', S], ['F3', 1, 'Q', S]]), 0);
  assert.equal(g.turn(0, 'C6', true).ok, true);
  assert.equal(g.turn(1, 'F3', true).ok, true);
  assert.equal(g.turn(0, 'C6', false).ok, true);
  assert.equal(g.st.phase, 'play');
  assert.equal(g.turn(1, 'F3', false).ok, true);
  assert.deepEqual([g.st.phase, g.st.winner, g.st.res.why, g.st.res.decided, g.st.res.count, g.st.res.plies], ['over', 1, 'plies', 'count', [1, 2], 4]);
  assert.equal(lj.getResult(g.st).rankings[0].label, '승리 (4수가 되어 남은 기사 수 2 대 1)');
  const h = ljOpen({ maxPlies: 2 });
  h.set(lj.startCells(), 0);
  assert.equal(h.turn(0, 'A3', true).ok, true);
  assert.equal(h.turn(1, 'H6', true).ok, true);
  assert.deepEqual([h.st.phase, h.st.res.decided, h.st.res.count], ['over', 'lot', [7, 7]]);
  assert.equal(lj.createState({ players: people(2), seed: 1, now: T0 }).cfg.maxPlies, 120);
});

test('레이저 장기: 60초 안에 두지 않으면 진다. 공용 화면의 대신 진행도 같고, 참가자는 대신 진행을 보낼 수 없다', () => {
  const g = ljOpen();
  const lead = g.st.lead;
  assert.equal(g.st.deadline, T0 + 60000);
  assert.match(act(lj, g.box, g.st.pids[lead], { t: 'turn', at: lead ? 'H8' : 'A1', g: 1, n: 0 }, T0 + 60000).error, /제한시간이 끝났습니다/);
  g.fire();
  assert.deepEqual([g.now, g.st.phase, g.st.winner, g.st.res.why, g.st.res.auto], [T0 + 60000, 'over', 1 - lead, 'time', false]);
  assert.equal(lj.getResult(g.st).rankings[0].label, '승리 (상대 시간 초과)');
  assert.deepEqual(lj.timers(g.st), []);
  const h = ljOpen();
  assert.match(act(lj, h.box, h.st.pids[0], { t: 'force' }, T0 + 5).error, /공용 화면에서만/);
  assert.equal(act(lj, h.box, '@host', { t: 'force' }, T0 + 5).ok, true);
  assert.deepEqual([h.st.phase, h.st.winner, h.st.res.why, h.st.res.auto], ['over', 1 - h.st.lead, 'time', true]);
  assert.equal(act(lj, h.box, '@host', { t: 'force' }, T0 + 6).ok, false);
  // 두 왕이 함께 맞은 판을 보여 주는 동안에는 대신 진행이 바로 다시 시작한다
  const k = ljOpen();
  k.set(ljBoard([['A1', 0, 'L', E], ['H8', 1, 'L', W], ['D5', 0, 'K'], ['G1', 1, 'K'], ['D2', 0, 'S', SLASH]]), 0);
  k.move(0, 'D2', 'D1');
  assert.equal(act(lj, k.box, '@host', { t: 'force' }, k.now + 5).ok, true);
  assert.deepEqual([k.st.phase, k.st.gameNo, k.st.deadline], ['play', 2, k.now + 5 + 60000]);
});

test('레이저 장기: 무작위 자동 플레이(전체 1,000경기). 발사대·왕·분기 말은 늘 하나씩 남고, 왕이 맞은 사람이 진다', () => {
  const whys = {};
  for (let seed = 1; seed <= runs(1000); seed++) {
    const rng = makeRng(seed);
    let now = T0;
    const box = { st: lj.createState({ players: people(2), seed: rng.int(4294967296), now }) };
    for (let steps = 0; !lj.isOver(box.st); steps++) {
      assert.ok(steps < 20000, '끝나지 않습니다');
      const s = box.st;
      for (const side of [0, 1]) {
        const mine = s.cells.filter((p) => p && p.o === side);
        assert.deepEqual(['L', 'K', 'S'].map((t) => mine.filter((p) => p.t === t).length), [1, 1, 1]);
        const laser = s.cells[side ? 63 : 0];
        assert.ok(laser && laser.t === 'L' && laser.o === side && (side ? [S, W] : [N, E]).includes(laser.d), '발사대는 제 구석에서 판 안쪽만 본다');
        assert.ok(lj.knights(s.cells)[side] <= 7);
      }
      assert.ok(s.ply < 120 && s.gameNo <= 2 && s.history.length < 2);
      if (s.phase === 'show' || rng.next() < 0.002) { const t = nextTimer(lj, s); now = Math.max(now, t.at); tick(lj, box, t.id, now); continue; }
      assert.ok(lj.legalActions(s.cells, s.cur).length > 0, '차례인 사람은 늘 둘 수 있어야 한다');
      if (rng.next() < 0.03) {                                              // 엉뚱한 입력은 거절되고 상태가 그대로여야 한다
        const r = act(lj, box, rng.pick(s.pids), junkAction(rng), now);
        assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
        continue;
      }
      const me = s.pids[s.cur];
      const a = BOTS['laser-janggi'](clone(lj.publicView(s)), lj.playerView(s, me), me, rng, now);
      if (!a) continue;
      now += 500 + rng.int(3000);
      const before = s.cells.filter(Boolean).length;
      const r = act(lj, box, me, a, now, false);
      assert.equal(r.ok, true, r.error);
      assert.equal(box.st.cells.filter(Boolean).length, before - box.st.last.removed.length, '사라진 말만큼만 줄어든다');
      assert.ok(box.st.last.removed.every((p) => p.t === 'T' || p.t === 'Q'), '기사만 사라진다');
    }
    const st = box.st, res = st.res, result = lj.getResult(st);
    const key = res.why + (res.decided ? `:${res.decided}` : '') + (res.why === 'king' ? (res.by === res.win ? ':상대' : ':자기') : '') + (st.history.length > 1 ? '+다시' : '');
    whys[key] = (whys[key] || 0) + 1;
    if (res.why === 'king') assert.deepEqual(st.last.beam.kings, [1 - st.winner]);
    assert.equal(result.rankings[0].ids[0], st.pids[st.winner]);
    assert.deepEqual(result.eliminated, [st.pids[1 - st.winner]]);
  }
  assert.ok(whys['king:상대'] > 0 && whys.time > 0, `상대 왕을 맞혀 끝나는 판과 시간 초과로 끝나는 판이 나와야 한다: ${JSON.stringify(whys)}`);
});

// ───────────────────────── 양면포커 ─────────────────────────
function dpOpen(config = {}, seed = 3) {
  const box = { st: dp.createState({ players: people(2), config, seed, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    get lead() { return box.st.lead; },                                   // 이번 판의 선
    get foll() { return box.st.pids.find((id) => id !== box.st.lead); },  // 선이 아닌 사람
    send: (pid, a) => { now += 1000; return act(dp, box, pid, { ...a, h: box.st.hand, k: box.st.k }, now); },
    fire: () => { const t = nextTimer(dp, box.st); now = t.at; tick(dp, box, t.id, now); },
    /** 시험용: 이번 판의 카드를 정한다(선의 카드, 선이 아닌 사람의 카드). [앞, 뒤] */
    cards: ([lf, lb], [ff, fb]) => { box.st.card = { [g.lead]: { f: lf, b: lb }, [g.foll]: { f: ff, b: fb } }; },
    /** 시험용: 기본금을 낸 뒤의 칩을 정한다(선, 선이 아닌 사람). */
    stacks: (l, f) => { box.st.stack = { [g.lead]: l, [g.foll]: f }; },
    all: () => { const t = box.st; return t.stack[t.pids[0]] + t.stack[t.pids[1]] + t.bet[t.pids[0]] + t.bet[t.pids[1]] + t.carry; },
  };
  return g;
}

test('양면포커: 시즌 4 묶음은 앞 1~10에 홀짝이 반대인 뒤 다섯 가지를 네 벌씩 200장 (매뉴얼 손계산: 앞 2·뒤 7은 있고 앞 2·뒤 8은 0장). 시즌 3 묶음은 앞뒤가 다른 90장', () => {
  const d4 = dp.freshDeck();
  assert.equal(d4.length, 200);
  assert.ok(d4.every((c) => c.f >= 1 && c.f <= 10 && c.b >= 1 && c.b <= 10 && (c.f + c.b) % 2 === 1), '앞과 뒤는 홀짝이 반대');
  const count = (deck, f, b) => deck.filter((c) => c.f === f && c.b === b).length;
  assert.equal(new Set(d4.map((c) => `${c.f}.${c.b}`)).size, 50);
  assert.equal(count(d4, 2, 7), 4);
  assert.equal(count(d4, 2, 8), 0);
  const d3 = dp.freshDeck(3);
  assert.equal(d3.length, 90);
  assert.ok(d3.every((c) => c.f !== c.b));
  assert.deepEqual([count(d3, 2, 8), count(d3, 8, 2), count(d3, 2, 7)], [1, 1, 1]);
  // 시작 칩: 시즌 4는 40개씩, 시즌 3은 30개씩. 첫 판에 기본금 1개씩을 낸 상태로 시작한다
  const g4 = dpOpen(), g3 = dpOpen({ season: 3 });
  assert.deepEqual(g4.st.pids.map((id) => g4.st.stack[id] + g4.st.bet[id]), [40, 40]);
  assert.deepEqual(g3.st.pids.map((id) => g3.st.stack[id] + g3.st.bet[id]), [30, 30]);
  assert.deepEqual([g4.st.deck.length, g3.st.deck.length], [198, 88]);
  assert.deepEqual([g4.st.hand, g4.st.phase, g4.st.cur, g4.st.pot, g4.all()], [1, 'bet', g4.lead, undefined, 80]);
});

test('양면포커: 앞면은 모두에게 보이고 뒷면은 자기 폰에만 보인다. 뒷면 숫자는 그 면으로 승부해 공개한 때에만 공개 정보에 들어간다', () => {
  const g = dpOpen();
  g.cards([8, 3], [4, 9]);
  const pub = dp.publicView(g.st);
  assert.deepEqual(pub.fronts, { [g.lead]: 8, [g.foll]: 4 });
  assert.equal(pub.show, null);
  assert.ok(!('card' in pub) && !('deck' in pub), '공개 정보에 카드 묶음이나 뒷면이 통째로 들어가면 안 된다');
  assert.ok(!/"b":/.test(JSON.stringify(pub)), '공개 정보에 뒷면 숫자가 없어야 한다');
  assert.deepEqual(dp.playerView(g.st, g.lead), { f: 8, b: 3 });
  assert.deepEqual(dp.playerView(g.st, g.foll), { f: 4, b: 9 });
  assert.deepEqual(dp.playerView(g.st, 'X'), { f: null, b: null });
  // 선은 앞면 8로 2개를 더 걸고, 상대는 뒷면 9로 맞춰서 공개한다: 8 대 9, 뒷면으로 승부한 사람의 뒷면만 드러난다
  assert.equal(g.send(g.lead, { t: 'raise', n: 2, side: 'F' }).ok, true);
  assert.deepEqual(dp.publicView(g.st).side, { [g.lead]: 'F', [g.foll]: null }, '정한 면은 바로 알려진다');
  assert.equal(g.send(g.foll, { t: 'call', side: 'B' }).ok, true);
  const s = dp.publicView(g.st).show;
  assert.deepEqual([s.kind, s.win, s.pot, s.tie], ['showdown', g.foll, 6, false]);
  assert.deepEqual(s.nums, { [g.lead]: 8, [g.foll]: 9 });
  assert.deepEqual(s.backs, { [g.foll]: 9 }, '앞면으로 승부한 선의 뒷면 3은 끝까지 드러나지 않는다');
  assert.deepEqual([g.st.stack[g.lead], g.st.stack[g.foll], g.all()], [37, 43, 80]);
});

test('양면포커: 처음 걸 때 앞·뒤 가운데 하나를 정해야 하고, 정한 면은 그 판에 바꿀 수 없다', () => {
  const g = dpOpen();
  g.cards([3, 8], [6, 1]);
  assert.match(g.send(g.lead, { t: 'raise', n: 1 }).error, /먼저 정해야/);
  assert.match(g.send(g.lead, { t: 'raise', n: 1, side: 'D' }).error, /먼저 정해야/);
  assert.match(g.send(g.lead, { t: 'raise', n: 1, side: 'X' }).error, /먼저 정해야/);
  assert.match(g.send(g.lead, { t: 'call', side: 'F' }).error, /선은 1개 이상/);
  assert.match(g.send(g.foll, { t: 'raise', n: 1, side: 'F' }).error, /내 차례가 아닙니다/);
  assert.equal(g.send(g.lead, { t: 'raise', n: 1, side: 'B' }).ok, true);            // 선: 뒷면 8
  assert.match(g.send(g.foll, { t: 'call' }).error, /먼저 정해야/);
  assert.equal(g.send(g.foll, { t: 'raise', n: 2, side: 'F' }).ok, true);            // 상대: 앞면 6으로 맞추고 2개 더
  assert.deepEqual([g.st.bet[g.lead], g.st.bet[g.foll], g.st.lastAdd], [2, 4, 3]);
  assert.match(g.send(g.lead, { t: 'raise', n: 1, side: 'F' }).error, /바꿀 수 없습니다/);
  assert.match(g.send(g.lead, { t: 'call', side: 'F' }).error, /바꿀 수 없습니다/);
  assert.match(g.send(g.lead, { t: 'double' }).error, /이미 정했습니다/);
  assert.equal(g.send(g.lead, { t: 'raise', n: 1, side: 'B' }).ok, true, '같은 면을 다시 보내는 것은 괜찮다');
  assert.equal(g.send(g.foll, { t: 'call' }).ok, true, '이미 정한 사람은 면 없이 보내도 된다');
  const s = g.st.show;
  assert.deepEqual([s.kind, s.win, s.pot], ['showdown', g.lead, 10]);                  // 뒷면 8 대 앞면 6
  assert.deepEqual([s.sides[g.lead], s.sides[g.foll], s.nums[g.lead], s.nums[g.foll]], ['B', 'F', 8, 6]);
  // 더 걸 수 있는 것은 두 사람이 모두 낼 수 있는 만큼까지
  g.fire();
  assert.deepEqual([g.st.hand, g.st.phase, g.st.cur], [2, 'bet', g.lead]);
  assert.match(g.send(g.lead, { t: 'raise', n: g.st.stack[g.lead] + 1, side: 'F' }).error, /모두 낼 수 있는 만큼/);
  assert.match(g.send(g.lead, { t: 'raise', n: 0, side: 'F' }).error, /1개 이상/);
  assert.match(g.send(g.lead, { t: 'raise', n: 1.5, side: 'F' }).error, /1개 이상/);
});

test('양면포커: 매뉴얼 손계산 (내 8·5, 상대가 정한 숫자 4, 상대가 방금 더 낸 3 → 내가 더 낼 것은 2×3=6, 8과 5가 모두 4보다 커서 판돈과 칩 10개)', () => {
  const g = dpOpen();
  g.cards([4, 7], [8, 5]);
  assert.equal(dp.publicView(g.st).dblCost, 0, '선의 첫 차례에는 양면을 선언할 수 없다');
  assert.match(g.send(g.lead, { t: 'double' }).error, /상대가 먼저 걸어야/);
  assert.equal(g.send(g.lead, { t: 'raise', n: 3, side: 'F' }).ok, true);
  assert.equal(dp.publicView(g.st).dblCost, 6);
  assert.equal(g.send(g.foll, { t: 'double' }).ok, true);
  assert.deepEqual([g.st.phase, g.st.cur, g.st.side[g.foll], g.st.bet[g.lead], g.st.bet[g.foll], g.st.stack[g.foll]], ['answer', g.lead, 'D', 4, 7, 33]);
  assert.equal(dp.publicView(g.st).show, null);
  // 선언을 받은 사람은 더 내지 않고 공개하거나 포기한다. 더 걸거나 맞출 수는 없고, 선언한 사람은 기다린다
  assert.match(g.send(g.lead, { t: 'raise', n: 1 }).error, /공개하거나 포기/);
  assert.match(g.send(g.lead, { t: 'call' }).error, /공개하거나 포기/);
  assert.match(g.send(g.foll, { t: 'open' }).error, /내 차례가 아닙니다/);
  assert.equal(g.send(g.lead, { t: 'open' }).ok, true);
  const s = g.st.show;
  assert.deepEqual([s.kind, s.win, s.pot, s.bonus, s.dbl.by, s.dbl.good], ['double', g.foll, 11, 10, g.foll, true]);
  assert.deepEqual(s.backs, { [g.foll]: 5 }, '선언한 사람의 뒷면은 드러나고, 앞면으로 승부한 선의 뒷면은 드러나지 않는다');
  assert.deepEqual([g.st.stack[g.lead], g.st.stack[g.foll], g.all()], [26, 54, 80]);   // 선 40-4-10, 상대 40-7+11+10
});

test('양면포커: 매뉴얼 손계산 (내 8·5, 상대가 정한 숫자 5 → 5는 5보다 크지 않아 실패, 상대가 판돈을 가져가고 더 내는 10개는 없다)', () => {
  const g = dpOpen();
  g.cards([2, 5], [8, 5]);
  assert.equal(g.send(g.lead, { t: 'raise', n: 3, side: 'B' }).ok, true);            // 선이 정한 숫자는 뒷면 5
  assert.equal(g.send(g.foll, { t: 'double' }).ok, true);
  assert.equal(g.send(g.lead, { t: 'open' }).ok, true);
  const s = g.st.show;
  assert.deepEqual([s.kind, s.win, s.pot, s.bonus, s.dbl.good], ['double', g.lead, 11, 0, false]);
  assert.deepEqual(s.backs, { [g.lead]: 5, [g.foll]: 5 });
  assert.deepEqual([g.st.stack[g.lead], g.st.stack[g.foll], g.all()], [47, 33, 80]);   // 선 40-4+11, 상대 40-7
  // 앞면만 골랐다면 이겼을 카드도 양면으로는 진다(매뉴얼 예시: 8·5 대 6)
  g.fire();
  g.cards([8, 5], [6, 3]);                                                           // 이번 판은 선이 바뀌었다
  assert.equal(g.send(g.lead, { t: 'raise', n: 1, side: 'F' }).ok, true);
  assert.equal(g.send(g.foll, { t: 'double' }).ok, true);                            // 6·3으로 8에 양면: 실패
  assert.equal(g.send(g.lead, { t: 'open' }).ok, true);
  assert.deepEqual([g.st.show.dbl.good, g.st.show.win, g.st.show.bonus], [false, g.lead, 0]);
});

test('양면포커: 매뉴얼 손계산 (양면 선언을 받은 사람이 포기, 남은 칩 6 → 더 내는 것은 min(10, 6)=6, 판돈은 따로, 남은 칩 0)', () => {
  const g = dpOpen();
  g.cards([4, 7], [3, 2]);
  g.stacks(9, 30);
  assert.equal(g.send(g.lead, { t: 'raise', n: 3, side: 'F' }).ok, true);            // 선의 칩 9 → 6
  assert.equal(g.send(g.foll, { t: 'double' }).ok, true);                            // 3·2로도 선언은 할 수 있다(허세)
  assert.equal(g.send(g.lead, { t: 'fold' }).ok, true);
  const s = g.st.show;
  assert.deepEqual([s.kind, s.folder, s.win, s.pot, s.bonus, s.dbl.by], ['fold', g.lead, g.foll, 11, 6, g.foll]);
  assert.deepEqual(s.backs, {}, '포기한 판에서는 뒷면이 드러나지 않는다');
  assert.deepEqual([g.st.stack[g.lead], g.st.stack[g.foll]], [0, 41]);                 // 상대 30-6+11+6
  const winner = g.foll;
  g.fire();
  assert.deepEqual([g.st.phase, g.st.winner, g.st.how], ['over', winner, 'bust']);
  const r = dp.getResult(g.st);
  assert.deepEqual([r.rankings[0].ids[0], r.eliminated.length, r.rankings[1].label], [winner, 1, '패배 · 칩을 모두 잃음']);
});

test('양면포커: 칩이 모자란 양면 선언은 받지 않고 다른 것을 다시 고르게 한다. 일반 포기에는 더 내는 칩이 없다', () => {
  const g = dpOpen();
  g.cards([4, 7], [8, 5]);
  g.stacks(39, 5);
  assert.equal(g.send(g.lead, { t: 'raise', n: 3, side: 'F' }).ok, true);
  const before = JSON.stringify(g.st);
  assert.match(g.send(g.foll, { t: 'double' }).error, /6개가 필요/);                   // 가진 칩 5
  assert.equal(JSON.stringify(g.st), before, '거절된 선언은 아무것도 바꾸지 않는다(면도 잠기지 않는다)');
  assert.equal(dp.publicView(g.st).dblCost, 6, '칩이 모자라도 필요한 개수는 알려 준다');
  assert.equal(g.send(g.foll, { t: 'call', side: 'F' }).ok, true);                   // 앞면 8로 맞춰서 공개
  assert.deepEqual([g.st.show.kind, g.st.show.win, g.st.show.pot], ['showdown', g.foll, 8]);
  // 일반 포기: 판돈만 넘어간다
  g.fire();
  g.cards([10, 9], [1, 2]);
  const [l, f] = [g.lead, g.foll];
  const was = { ...g.st.stack };
  assert.equal(g.send(l, { t: 'fold' }).ok, true);
  assert.deepEqual([g.st.show.kind, g.st.show.bonus, g.st.show.dbl, g.st.show.pot], ['fold', 0, null, 2]);
  assert.deepEqual([g.st.stack[l], g.st.stack[f]], [was[l], was[f] + 2]);
});

test('양면포커: 같은 숫자면 판돈이 다음 판으로 넘어가고, 세 번 이어서 같으면 추첨으로 준다', () => {
  const g = dpOpen();
  for (let i = 1; i <= 3; i++) {
    g.cards([6, 3], [1, 6]);
    assert.equal(g.send(g.lead, { t: 'raise', n: 1, side: 'F' }).ok, true);
    assert.equal(g.send(g.foll, { t: 'call', side: 'B' }).ok, true);                 // 앞면 6 대 뒷면 6
    const s = g.st.show;
    assert.deepEqual([s.kind, s.tie, s.pot], ['showdown', true, 4 * i]);
    if (i < 3) {
      assert.deepEqual([s.win, s.lot, g.st.carry, g.st.tieRun], [null, false, 4 * i, i]);
      g.fire();
      assert.deepEqual([g.st.hand, g.st.carry, dp.publicView(g.st).pot], [i + 1, 4 * i, 4 * i + 2]);
    } else {
      assert.ok(s.lot && g.st.pids.includes(s.win));
      assert.deepEqual([g.st.carry, g.st.tieRun, g.st.stack[s.win], g.all()], [0, 0, 46, 80]);
    }
  }
});

test('양면포커: 기본금을 내고 나서 더 걸 칩이 없으면 앞면끼리 바로 가린다. 넘어온 판돈이 있는데 기본금을 못 내면 걸지 않고 앞면으로 가린다', () => {
  // 한 사람의 칩이 1개: 기본금을 내면 0개라 아무도 더 걸 수 없다 → 앞면끼리 바로 공개
  const g = dpOpen({ showMs: 5000 });
  g.cards([6, 3], [1, 6]);
  assert.equal(g.send(g.lead, { t: 'raise', n: 1, side: 'F' }).ok, true);
  assert.equal(g.send(g.foll, { t: 'call', side: 'B' }).ok, true);                   // 같아서 4개가 넘어간다
  const poor = g.foll;                                                               // 다음 판의 선
  g.st.stack[poor] = 1; g.st.stack[g.lead] = 75;
  g.fire();
  assert.deepEqual([g.st.hand, g.st.phase, g.st.show.kind, g.st.show.pot], [2, 'show', 'allin', 6]);
  assert.deepEqual([g.st.show.sides[g.st.pids[0]], g.st.show.sides[g.st.pids[1]]], ['F', 'F']);
  assert.deepEqual(g.st.show.backs, {});
  assert.deepEqual(g.st.show.nums, dp.publicView(g.st).show.fronts);
  // 넘어온 판돈이 있고 한 사람이 기본금을 못 낸다 → 새 카드를 받아 걸지 않고 앞면으로 가린다
  const h = dpOpen({ showMs: 5000 });
  h.cards([6, 3], [1, 6]);
  h.send(h.lead, { t: 'raise', n: 1, side: 'F' });
  h.send(h.foll, { t: 'call', side: 'B' });
  h.st.stack[h.lead] = 0; h.st.stack[h.foll] = 76;
  const zero = h.lead, rich = h.foll;
  /** 시험용: 다음에 나눌 두 장을 정한다(카드는 pids 순서로 한 장씩 꺼낸다). */
  const next = (st, cards) => { st.deck.push(cards[st.pids[1]], cards[st.pids[0]]); };
  const saved = clone(h.st);
  next(h.st, { [zero]: { f: 2, b: 9 }, [rich]: { f: 9, b: 2 } });                  // 뒷면은 9 대 2지만 앞면으로 가린다
  h.fire();
  assert.deepEqual([h.st.hand, h.st.show.kind, h.st.show.pot, h.st.show.win], [1, 'nobet', 4, rich], '걸지 않는 비교는 판 수에 넣지 않는다');
  assert.deepEqual(h.st.show.nums, { [zero]: 2, [rich]: 9 });
  h.fire();
  assert.deepEqual([h.st.phase, h.st.winner, h.st.how, h.st.stack[rich]], ['over', rich, 'bust', 80]);
  // 같은 자리에서 칩이 없던 사람이 앞면으로 이기면 넘어온 판돈을 받아 다음 판을 이어 간다
  h.box.st = saved;
  next(h.st, { [zero]: { f: 9, b: 2 }, [rich]: { f: 2, b: 9 } });
  h.fire();
  assert.deepEqual([h.st.show.kind, h.st.show.win, h.st.stack[zero]], ['nobet', zero, 4]);
  h.fire();
  assert.deepEqual([h.st.phase, h.st.hand, h.st.stack[zero], h.all()], ['bet', 2, 3, 80]);
});

test('양면포커: 60판이 지나면 칩이 많은 사람이 이기고, 같으면 앞면 한 장으로 가린다', () => {
  const g = dpOpen({ maxHands: 2 });
  g.cards([9, 2], [2, 9]);
  assert.equal(g.send(g.lead, { t: 'raise', n: 4, side: 'F' }).ok, true);
  assert.equal(g.send(g.foll, { t: 'fold' }).ok, true);
  const ahead = g.lead;
  g.fire();
  assert.equal(g.send(g.lead, { t: 'fold' }).ok, true);                              // 둘째 판: 선(첫 판에 포기한 사람)이 또 포기
  g.fire();
  assert.deepEqual([g.st.phase, g.st.winner, g.st.how, g.st.stack[ahead]], ['over', ahead, 'cap', 42]);
  assert.match(dp.getResult(g.st).rankings[0].label, /2판 뒤 칩 42 대 38/);
  // 칩이 같으면 걸지 않고 앞면 한 장
  const h = dpOpen({ maxHands: 2 });
  h.send(h.lead, { t: 'fold' });
  h.fire();
  h.send(h.lead, { t: 'fold' });                                                     // 한 번씩 포기해 40 대 40
  h.fire();
  assert.deepEqual([h.st.phase, h.st.show.kind, h.st.hand], ['show', 'final', 2]);
  for (let i = 0; i < 6 && h.st.phase === 'show'; i++) h.fire();
  assert.equal(h.st.phase, 'over');
  assert.ok(['final', 'lot'].includes(h.st.how));
});

test('양면포커: 60초 안에 고르지 않으면 포기이고, 양면 선언에 답하지 않으면 공개한다. 공용 화면의 대신 진행도 같고, 참가자는 대신 진행을 보낼 수 없다', () => {
  const g = dpOpen();
  g.cards([4, 7], [8, 5]);
  assert.match(g.send(g.lead, { t: 'force' }).error, /공용 화면에서만/);
  const lead = g.lead, foll = g.foll;
  g.fire();                                                                          // 선이 60초를 넘김
  assert.deepEqual([g.st.show.kind, g.st.show.folder, g.st.show.auto, g.st.stack[foll]], ['fold', lead, true, 41]);
  g.fire();
  g.cards([4, 7], [8, 5]);
  assert.equal(g.send(g.lead, { t: 'raise', n: 2, side: 'F' }).ok, true);
  assert.equal(g.send(g.foll, { t: 'double' }).ok, true);
  assert.deepEqual(nextTimer(dp, g.st).at, g.now + 60000);
  g.fire();                                                                          // 선언을 받은 사람이 60초를 넘김 → 공개
  assert.deepEqual([g.st.show.kind, g.st.show.auto, g.st.show.dbl.good, g.st.show.bonus], ['double', true, true, 10]);
  assert.equal(g.st.acts.at(-1).t, 'open');
  // 공용 화면의 대신 진행
  assert.equal(act(dp, g.box, '@host', { t: 'force' }, g.now + 10).ok, true);        // 결과를 보는 동안: 바로 다음 판
  assert.equal(g.st.phase, 'bet');
  const cur = g.st.cur;
  assert.equal(act(dp, g.box, '@host', { t: 'force' }, g.now + 20).ok, true);        // 고르는 동안: 포기로 처리
  assert.deepEqual([g.st.show.kind, g.st.show.folder, g.st.show.auto], ['fold', cur, true]);
  // 지난 차례의 입력과 시간이 끝난 뒤의 입력은 받지 않는다
  g.fire();
  assert.match(act(dp, g.box, g.st.cur, { t: 'fold', h: g.st.hand - 1, k: 0 }, g.now + 1).error, /지난 차례/);
  assert.match(act(dp, g.box, g.st.cur, { t: 'fold', h: g.st.hand, k: 0 }, g.st.deadline).error, /제한시간/);
});

test('양면포커: 무작위 자동 플레이(전체 1,000경기). 칩 합계가 늘 80개이고, 공개 정보에 뒷면이 새지 않으며, 엉뚱한 입력은 거절된다', () => {
  const kinds = {}, hows = {};
  for (let game = 0; game < runs(1000); game++) {
    const rng = makeRng(7000 + game);
    const box = { st: dp.createState({ players: people(2), config: game % 5 === 4 ? { season: 3 } : {}, seed: 900 + game, now: T0 }) };
    const total = 2 * box.st.cfg.chips;
    let now = T0, seq = 0;
    for (let steps = 0; !dp.isOver(box.st); steps++) {
      assert.ok(steps < 50000, '끝나지 않습니다');
      const s = box.st, [a, b] = s.pids;
      assert.equal(s.stack[a] + s.stack[b] + s.bet[a] + s.bet[b] + s.carry, total, '칩 합계');
      assert.ok(s.stack[a] >= 0 && s.stack[b] >= 0 && s.hand <= s.cfg.maxHands);
      const pub = clone(dp.publicView(s));
      if (s.phase === 'bet' || s.phase === 'answer') {
        assert.ok(pub.show === null && !/"b":/.test(JSON.stringify(pub)), '고르는 동안 공개 정보에 뒷면이 있으면 안 된다');
        assert.ok(s.side[s.cur] === null || s.side[s.cur] === 'F' || s.side[s.cur] === 'B', '차례인 사람이 양면을 선언한 상태일 수는 없다');
        if (s.phase === 'answer') assert.ok(Object.values(s.side).includes('D') && s.side[s.cur] !== null);
      } else {
        for (const id of Object.keys(pub.show.backs)) assert.ok(pub.show.sides[id] === 'B' || pub.show.sides[id] === 'D', '뒷면은 그 면으로 승부한 사람 것만 드러난다');
        if (pub.show.kind === 'fold') assert.deepEqual(pub.show.backs, {});
        if (seq !== s.seq) { seq = s.seq; const k = pub.show.kind + (pub.show.dbl ? (pub.show.dbl.good === null ? ':포기' : pub.show.dbl.good ? ':성공' : ':실패') : ''); kinds[k] = (kinds[k] || 0) + 1; }
      }
      if (s.phase === 'show' || rng.next() < 0.01) { const t = nextTimer(dp, s); now = Math.max(now, t.at); tick(dp, box, t.id, now); continue; }
      if (rng.next() < 0.03) {                                              // 엉뚱한 입력은 거절되고 상태가 그대로여야 한다
        const r = act(dp, box, rng.pick(s.pids), junkAction(rng), now);
        assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
        continue;
      }
      const me = s.cur;
      const action = BOTS['double-sided-poker'](pub, dp.playerView(s, me), me, rng, now);
      if (!action) continue;
      now += 500 + rng.int(3000);
      const r = act(dp, box, me, action, now, false);
      assert.equal(r.ok, true, r.error);
    }
    const st = box.st, result = dp.getResult(st);
    hows[st.how] = (hows[st.how] || 0) + 1;
    const loser = st.pids.find((id) => id !== st.winner);
    assert.deepEqual([result.rankings[0].ids[0], result.eliminated[0]], [st.winner, loser]);
    if (st.how === 'bust') assert.ok(st.stack[loser] < st.cfg.ante && st.carry === 0);
    if (st.how === 'cap') assert.ok(st.stack[st.winner] > st.stack[loser] && st.hand === st.cfg.maxHands);
  }
  for (const k of ['showdown', 'fold', 'double:성공', 'double:실패']) assert.ok(kinds[k] > 0, `${k}로 끝난 판이 나와야 한다: ${JSON.stringify(kinds)}`);
  assert.ok(hows.bust > 0, JSON.stringify(hows));
});

// ───────────────────────── 모노레일 ─────────────────────────
/** 시험용 판: 역 두 칸에 [x, y, 모양] 타일들을 더한다(놓은 사람은 0번 자리로 둔다). */
const mrTiles = (list) => [...mr.startTiles(), ...list.map(([x, y, s]) => ({ x, y, s, by: 0 }))];
// 매뉴얼 손계산 1의 4×2 둘레: 역 두 칸이 위쪽 가운데, 나머지 둘레 6칸에 철로
const RECT = [[-1, 0, 'ES'], [2, 0, 'SW'], [-1, 1, 'NE'], [0, 1, 'H'], [1, 1, 'H'], [2, 1, 'WN']];

function mrOpen(config = {}, seed = 4) {
  const box = { st: mr.createState({ players: people(2), config, seed, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    get a() { return box.st.cur; },                                    // 지금 차례인 자리
    send: (side, a) => { now += 1000; return act(mr, box, box.st.pids[side], { ...a, n: box.st.n }, now); },
    place: (side, tiles) => g.send(side, { t: 'place', tiles }),
    fire: () => { const t = nextTimer(mr, box.st); now = t.at; tick(mr, box, t.id, now); },
    /** 시험용: 판과 놓은 장수, 차례 수를 정해 놓는다. */
    set: (list, more = {}) => { Object.assign(box.st, { tiles: mrTiles(list), used: list.length, n: Math.max(1, box.st.n), ...more }); },
  };
  return g;
}

test('모노레일: 처음에는 역 두 칸만 가로로 붙어 있다. 매뉴얼 손계산 (4×2 둘레에서 역 2칸과 철로 6장이면 고리가 완성되고, 마지막으로 놓은 사람이 바로 이긴다)', () => {
  const g = mrOpen();
  assert.deepEqual(g.st.tiles.map((t) => [t.x, t.y, t.s]), [[0, 0, 'A'], [1, 0, 'B']]);
  assert.deepEqual([g.st.phase, g.st.used, g.st.n, mr.publicView(g.st).left], ['play', 0, 0, 16]);
  assert.ok(g.st.cur === g.st.first && [0, 1].includes(g.st.first), '선은 추첨');
  assert.deepEqual(mr.loopCheck(mrTiles([])), { ok: false, why: 'open' });
  assert.deepEqual(mr.loopCheck(mrTiles(RECT)), { ok: true, why: null });
  assert.deepEqual(mr.loopCheck(mrTiles(RECT.slice(0, 5))), { ok: false, why: 'open' });
  // 번갈아 놓는다: 세로 두 장, 가로 세 장(아래 줄), 마지막 한 장
  const a = g.a, b = 1 - a;
  assert.equal(g.place(a, [[-1, 0, 'ES'], [-1, 1, 'NE']]).ok, true);
  assert.deepEqual([g.st.cur, g.st.used, g.st.n, g.st.phase], [b, 2, 1, 'play']);
  assert.equal(g.place(b, [[0, 1, 'H'], [1, 1, 'H'], [2, 1, 'WN']]).ok, true);
  assert.equal(g.st.phase, 'play', '아직 한 칸이 비어 있다');
  assert.equal(g.place(a, [[2, 0, 'SW']]).ok, true);
  assert.deepEqual([g.st.phase, g.st.winner, g.st.why, g.st.used], ['over', a, 'loop', 6]);
  const r = mr.getResult(g.st);
  assert.deepEqual([r.rankings[0].ids[0], r.eliminated[0], r.rankings[0].label], [g.st.pids[a], g.st.pids[b], '승리 (고리를 완성함)']);
});

test('모노레일: 한 번에 1~3장, 두 장 이상이면 빈틈 없는 한 줄, 놓인 타일과 변이 닿아야 한다. 매뉴얼 손계산 (세 장을 ㄴ자로 접어 놓기는 안 된다). 길끼리 이어질 필요는 없다', () => {
  const g = mrOpen();
  const a = g.a;
  const bad = (tiles, re) => assert.match(g.place(a, tiles).error, re, JSON.stringify(tiles));
  bad([[-1, 0, 'H'], [-1, 1, 'H'], [0, 1, 'H']], /한 줄/);                // ㄴ자
  bad([[-1, 0, 'H'], [-3, 0, 'H']], /한 줄/);                             // 사이가 빔
  bad([[-1, 0, 'H'], [-2, 0, 'H'], [-3, 0, 'H'], [-4, 0, 'H']], /3장까지/);
  bad([], /놓을 칸/);
  bad([[3, 3, 'H']], /변이 닿아야/);                                      // 대각선 이웃도 닿은 것이 아니다
  bad([[2, 1, 'H']], /변이 닿아야/);
  bad([[0, 0, 'H']], /이미 타일이/);
  bad([[-1, 0, 'H'], [-1, 0, 'V']], /이미 타일이/);
  bad([[-1, 0, 'X']], /모양/);
  bad([[-1.5, 0, 'H']], /칸/);
  bad([[-1, 0]], /알 수 없는/);
  assert.match(g.send(a, { t: 'place' }).error, /놓을 타일이 없습니다/);
  assert.match(g.place(1 - a, [[-1, 0, 'H']]).error, /내 차례가 아닙니다/);
  assert.match(g.send(a, { t: 'impossible' }).error, /아직 아무도/, '아무도 놓지 않았을 때는 불가능을 선언할 수 없다');
  assert.equal(g.st.used, 0, '거절된 입력은 아무것도 바꾸지 않는다');
  // 역의 위쪽에 길과 이어지지 않는 세로 타일 세 장을 한 줄로: 변만 닿으면 된다
  assert.equal(g.place(a, [[0, -1, 'H'], [1, -1, 'H'], [2, -1, 'V']]).ok, true);
  assert.deepEqual(g.st.last, { by: a, tiles: [[0, -1, 'H'], [1, -1, 'H'], [2, -1, 'V']] });
  // 새 줄의 한 장만 놓인 타일에 닿아도 된다(바깥으로 뻗는 한 줄)
  assert.equal(g.place(1 - a, [[2, 0, 'H'], [3, 0, 'H'], [4, 0, 'H']]).ok, true);
  assert.equal(g.place(a, [[0, -4, 'H']]).error, '이미 놓인 타일과 변이 닿아야 합니다');
  assert.equal(g.place(a, [[0, -2, 'V'], [0, -3, 'V'], [0, -4, 'V']]).ok, true, '세로 한 줄');
});

test('모노레일: 매뉴얼 손계산 (역을 지나는 고리와 떨어진 둘째 고리가 남으면 완성이 아니다)', () => {
  const ring = [[4, 0, 'ES'], [5, 0, 'SW'], [4, 1, 'NE'], [5, 1, 'WN']];   // 역과 떨어진 작은 고리(2×2)
  assert.deepEqual(mr.loopCheck(mrTiles([...RECT, ...ring])), { ok: false, why: 'split' });
  const g = mrOpen();
  const a = g.a;
  g.set([...RECT.slice(0, 5), ...ring]);
  assert.equal(g.place(a, [[2, 1, 'WN']]).ok, true, '둘레의 마지막 칸');   // 역의 고리는 닫혔지만 둘째 고리가 남는다
  assert.deepEqual([g.st.phase, g.st.cur], ['play', 1 - a], '완성이 아니므로 차례가 넘어간다');
  assert.equal(mr.solve(g.st.tiles, mr.publicView(g.st).left), null, '떨어진 고리는 남은 타일로도 이을 수 없다');
});

test('모노레일: 매뉴얼 손계산 (15장을 썼고 열린 두 끝 사이를 메우는 데 2칸 넘게 필요하면 남은 1장으로는 안 된다 → 불가능 선언, 증명 실패로 선언한 사람이 이긴다)', () => {
  // 8×4 둘레(철로 18장)에서 아래 줄 가운데 세 칸을 뺀 15장. 고리의 칸 수는 늘 짝수라서, 열린 두 끝 사이는 2장으로도 메울 수 없고 3장이 든다
  const path = [[-3, 0, 'ES'], [-2, 0, 'H'], [-1, 0, 'H'], [2, 0, 'H'], [3, 0, 'H'], [4, 0, 'SW'], [4, 1, 'V'], [4, 2, 'V'], [4, 3, 'WN'],
    [3, 3, 'H'], [-1, 3, 'H'], [-2, 3, 'H'], [-3, 3, 'NE'], [-3, 2, 'V'], [-3, 1, 'V']];
  assert.equal(path.length, 15);
  assert.equal(mr.loopCheck(mrTiles(path)).ok, false);
  const g = mrOpen();
  g.set(path);
  const declarer = g.a, prover = 1 - declarer;
  assert.equal(mr.publicView(g.st).left, 1);
  assert.equal(mr.solve(g.st.tiles, 1), null, '남은 1장으로는 안 된다');
  assert.equal(mr.solve(g.st.tiles, 2), null, '2장으로도 안 된다(짝수)');
  assert.deepEqual(mr.solve(g.st.tiles, 3), [[0, 3, 'H'], [1, 3, 'H'], [2, 3, 'H']], '3장이면 된다');
  // 차례인 사람이 놓기 전에 불가능을 선언한다 → 방금 놓은 상대가 5분 안에 증명
  assert.equal(g.send(declarer, { t: 'impossible' }).ok, true);
  assert.deepEqual([g.st.phase, g.st.claim, g.st.cur, g.st.deadline - g.now], ['prove', { by: declarer, prover }, null, 300000]);
  assert.match(g.send(declarer, { t: 'place', tiles: [[2, -1, 'H']] }).error, /증명을 기다리는/);
  assert.match(g.send(declarer, { t: 'prove', tiles: [] }).error, /증명할 사람이 아닙니다/);
  assert.match(g.send(prover, { t: 'prove', tiles: [[2, 3, 'H'], [1, 3, 'H']] }).error, /남은 타일은 1장/, '남은 장수보다 많이는 낼 수 없다(판정하지 않고 되돌린다)');
  assert.match(g.send(prover, { t: 'prove', tiles: [[4, 0, 'H']] }).error, /이미 타일이/);
  assert.equal(g.st.phase, 'prove');
  assert.equal(g.send(prover, { t: 'prove', tiles: [[2, 3, 'H']] }).ok, true);
  assert.deepEqual([g.st.phase, g.st.winner, g.st.why, g.st.proof.ok, g.st.proof.why], ['over', declarer, 'failed', false, 'open']);
  assert.equal(g.st.used, 15, '실패한 증명의 타일은 판에 더하지 않는다');
  assert.match(mr.getResult(g.st).rankings[0].label, /불가능 선언 뒤 .* 완성해 보이지 못함/);
});

test('모노레일: 증명할 때는 장수와 한 줄 제한이 없다. 완성해 보이면 증명한 사람이 이긴다. 떨어진 곳에 놓아도 고리만 되면 된다', () => {
  const g = mrOpen();
  g.set([[-1, 0, 'ES']]);
  const declarer = g.a, prover = 1 - declarer;
  assert.equal(g.send(declarer, { t: 'impossible' }).ok, true);
  const rest = RECT.slice(1);                                             // 다섯 장, 한 줄이 아님
  assert.equal(g.send(prover, { t: 'prove', tiles: rest }).ok, true);
  assert.deepEqual([g.st.winner, g.st.why, g.st.proof.ok, g.st.used], [prover, 'proved', true, 6]);
  assert.match(mr.getResult(g.st).rankings[0].label, /불가능 선언에 고리를 완성해 보임/);
});

test('모노레일: 16장을 다 놓았는데 고리가 아니면 마지막에 놓은 사람이 진다. 16번째로 완성하면 이긴다', () => {
  const g = mrOpen({ rails: 8 });                                         // 시험에서는 철로를 8장으로 줄여 본다
  g.set(RECT.slice(0, 5).concat([[3, 0, 'H'], [-2, 0, 'H']]));         // 7장
  const a = g.a;
  assert.equal(g.place(a, [[2, -1, 'V']]).ok, true);                       // 8번째, 미완성
  assert.deepEqual([g.st.phase, g.st.winner, g.st.why, g.st.used], ['over', 1 - a, 'out', 8]);
  assert.match(mr.getResult(g.st).rankings[0].label, /8장을 다 놓았는데|16장을 다 놓았는데/);
  const h = mrOpen({ rails: 6 });
  h.set(RECT.slice(0, 5));
  assert.equal(h.place(h.a, [[2, 1, 'WN'], [3, 1, 'H']]).error, '남은 타일은 1장입니다');
  const b = h.a;
  assert.equal(h.place(b, [[2, 1, 'WN']]).ok, true);
  assert.deepEqual([h.st.winner, h.st.why], [b, 'loop'], '마지막 장으로 완성하면 완성이 먼저다');
});

test('모노레일: 90초를 넘기면 차례인 사람이 지고, 증명 5분을 넘기면 선언한 사람이 이긴다. 공용 화면의 대신 진행도 같고, 참가자는 보낼 수 없다', () => {
  const g = mrOpen();
  const a = g.a;
  assert.equal(nextTimer(mr, g.st).at - T0, 90000);
  assert.match(g.send(a, { t: 'force' }).error, /공용 화면에서만/);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.winner, g.st.why], ['over', 1 - a, 'time']);
  assert.match(mr.getResult(g.st).rankings[0].label, /시간 초과/);
  const h = mrOpen();
  h.set([[-1, 0, 'ES']]);
  const d = h.a;
  h.send(d, { t: 'impossible' });
  h.fire();
  assert.deepEqual([h.st.winner, h.st.why, h.st.proof.why], [d, 'proofTime', 'time']);
  // 대신 진행
  const k = mrOpen();
  assert.equal(act(mr, k.box, '@host', { t: 'force' }, T0 + 5).ok, true);
  assert.equal(k.st.why, 'time');
  const m = mrOpen();
  m.set([[-1, 0, 'ES']]);
  const d2 = m.a;
  m.send(d2, { t: 'impossible' });
  assert.equal(act(mr, m.box, '@host', { t: 'force' }, m.now + 5).ok, true);
  assert.deepEqual([m.st.winner, m.st.why], [d2, 'proofTime']);
  // 지난 차례의 입력과 시간이 끝난 뒤의 입력은 받지 않는다
  const q = mrOpen();
  assert.match(act(mr, q.box, q.st.pids[q.a], { t: 'place', n: 3, tiles: [[-1, 0, 'H']] }, T0 + 1).error, /지난 차례/);
  assert.match(act(mr, q.box, q.st.pids[q.a], { t: 'place', n: 0, tiles: [[-1, 0, 'H']] }, T0 + 90000).error, /제한시간/);
});

test('모노레일: 고리 찾기 (빈 판에서 6장이면 되고 5장이면 안 된다. 어긋나게 붙은 타일이 있으면 어떻게 해도 안 된다)', () => {
  const six = mr.solve(mr.startTiles(), 6);
  assert.equal(six.length, 6);
  assert.equal(mr.loopCheck(mrTiles(six)).ok, true);
  assert.equal(mr.solve(mr.startTiles(), 5), null);
  assert.equal(mr.solve(mrTiles([[-1, 0, 'V']]), 16), null, '역의 서쪽 출구를 막는 세로 타일');
  assert.equal(mr.solve(mrTiles([[0, 1, 'V']]), 16), null, '역 아래에서 역을 향하는 타일');
  // 한 줄 조건을 붙여 찾기: 남은 세 칸이 한 줄이면 찾고, ㄱ자면 못 찾는다
  assert.deepEqual(mr.solve(mrTiles(RECT.slice(0, 3)), 3, { filter: mr.inLine }), [[0, 1, 'H'], [1, 1, 'H'], [2, 1, 'WN']]);
  const bent = [[-1, 0, 'ES'], [-1, 1, 'NE'], [0, 1, 'H']];
  assert.deepEqual(mr.solve(mrTiles(bent), 3), [[1, 1, 'H'], [2, 1, 'WN'], [2, 0, 'SW']]);
  assert.equal(mr.solve(mrTiles(bent), 3, { filter: mr.inLine }), null);
});

test('모노레일: 무작위 자동 플레이(전체 1,000경기). 타일은 겹치지 않고, 한 차례에 한 줄 1~3장이며, 이긴 까닭이 판과 맞는다', () => {
  const whys = {};
  for (let game = 0; game < runs(1000); game++) {
    const rng = makeRng(9100 + game);
    const box = { st: mr.createState({ players: people(2), seed: 300 + game, now: T0 }) };
    let now = T0;
    for (let steps = 0; !mr.isOver(box.st); steps++) {
      assert.ok(steps < 5000, '끝나지 않습니다');
      const s = box.st;
      assert.equal(new Set(s.tiles.map((t) => mr.key(t.x, t.y))).size, s.tiles.length, '타일이 겹치면 안 된다');
      assert.equal(s.tiles.length, s.used + 2);
      assert.ok(s.used < s.cfg.rails);
      if (rng.next() < 0.01) { const t = nextTimer(mr, s); now = Math.max(now, t.at); tick(mr, box, t.id, now); continue; }
      if (rng.next() < 0.03) {
        const r = act(mr, box, rng.pick(s.pids), junkAction(rng), now);
        assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
        continue;
      }
      const side = s.phase === 'prove' ? s.claim.prover : s.cur;
      const a = BOTS.monorail(clone(mr.publicView(s)), mr.playerView(s, s.pids[side]), s.pids[side], rng, now);
      if (!a) continue;
      now += 500 + rng.int(3000);
      if (now >= s.deadline) { const t = nextTimer(mr, s); tick(mr, box, t.id, now); continue; }
      const n = s.n;
      const r = act(mr, box, s.pids[side], a, now, false);
      assert.equal(r.ok, true, `${r.error} ${JSON.stringify(a)}`);
      if (a.t === 'place') {
        assert.ok(a.tiles.length >= 1 && a.tiles.length <= 3 && mr.inLine(a.tiles));
        assert.equal(box.st.n, n + 1);
      }
    }
    const st = box.st, result = mr.getResult(st);
    whys[st.why] = (whys[st.why] || 0) + 1;
    if (st.why === 'loop' || st.why === 'proved') assert.equal(mr.loopCheck(st.tiles).ok, true);
    else assert.equal(mr.loopCheck(st.tiles).ok, false);
    if (st.why === 'failed') assert.equal(mr.loopCheck([...st.tiles, ...st.proof.tiles.map(([x, y, s]) => ({ x, y, s }))]).ok, false);
    if (st.why === 'loop') assert.equal(st.winner, st.last.by, '마지막으로 놓은 사람이 완성해서 이긴다');
    assert.deepEqual([result.rankings[0].ids[0], result.eliminated[0]], [st.pids[st.winner], st.pids[1 - st.winner]]);
  }
  for (const k of ['loop', 'failed']) assert.ok(whys[k] > 0, `${k}로 끝난 판이 나와야 한다: ${JSON.stringify(whys)}`);
});
