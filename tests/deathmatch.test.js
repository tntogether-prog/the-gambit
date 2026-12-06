// 데스매치 게임팩(레이저 장기, 양면포커, 모노레일) 규칙 테스트.
// 매뉴얼의 "딜러 손계산" 사례를 그대로 넣고, 무작위 자동 플레이로 규칙이 깨지지 않는지 본다.
// 게임팩을 여러 갈래에서 함께 만드는 동안 tests/logic.test.js가 서로 부딪히지 않게 파일을 따로 두었다(도우미 몇 개는 그 파일과 같은 것이다).

import test from 'node:test';
import assert from 'node:assert/strict';
import { clone } from '../core/util.js';
import { makeRng } from '../core/rng.js';
import { BOTS, junkAction } from '../core/bots.js';
import * as lj from '../games/laser-janggi.logic.js';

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
