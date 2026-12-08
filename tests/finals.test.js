// 결승용 1:1 게임(포인트 오목, 카드 장기, 컬러 링크) 규칙 테스트.
// 매뉴얼의 "딜러 손계산" 사례를 그대로 넣고, 무작위 자동 플레이로 규칙이 깨지지 않는지 본다.
// 게임팩을 여러 갈래에서 함께 만드는 동안 tests/logic.test.js가 서로 부딪히지 않게 파일을 따로 두었다(도우미 몇 개는 tests/deathmatch.test.js와 같다).

import test from 'node:test';
import assert from 'node:assert/strict';
import { clone } from '../core/util.js';
import { makeRng } from '../core/rng.js';
import { BOTS, junkAction } from '../core/bots.js';
import * as po from '../games/point-omok.logic.js';
import * as cj from '../games/card-janggi.logic.js';
import * as cl from '../games/color-link.logic.js';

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

// ───────────────────────── 포인트 오목 ─────────────────────────
const P = (names) => names.split(' ').map(po.pointOf);

function poOpen(config = {}, seed = 7) {
  const box = { st: po.createState({ players: people(2), config, seed, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    send: (side, a) => { now += 1000; return act(po, box, box.st.pids[side], { ...a, s: box.st.seq }, now); },
    pick: (names) => g.send(box.st.picker, { t: 'pick', cells: P(names) }),
    bid: (side, amounts) => g.send(side, { t: 'bid', amounts }),
    fire: () => { const t = nextTimer(po, box.st); now = t.at; tick(po, box, t.id, now); },
    /** 시험용: 판에 돌을 미리 놓는다. stones: { 0: 'A1 B1', 1: 'C3' } */
    put: (stones) => { for (const side of [0, 1]) for (const c of P(stones[side] || '')) box.st.board[c] = side; },
  };
  return g;
}

test('포인트 오목: 판은 15×15이고 점 이름은 A1(왼쪽 아래)부터 O15(오른쪽 위)까지다. 처음 고르는 사람은 추첨, 둘 다 포인트 10으로 시작한다', () => {
  assert.deepEqual([po.pointName(0), po.pointName(14), po.pointName(15), po.pointName(224), po.pointName(7 * 15 + 7)], ['A1', 'O1', 'A2', 'O15', 'H8']);
  assert.deepEqual([po.pointOf('A1'), po.pointOf('H8'), po.pointOf('O15'), po.pointOf('P1'), po.pointOf('A16'), po.pointOf('A0')], [0, 112, 224, -1, -1, -1]);
  const leads = new Set();
  for (let seed = 1; seed < 30; seed++) {
    const g = poOpen({}, seed);
    leads.add(g.st.lead);
    assert.deepEqual([g.st.phase, g.st.gameNo, g.st.round, g.st.picker, g.st.budget, g.st.board.filter((c) => c !== null).length], ['pick', 1, 1, g.st.lead, [10, 10], 0]);
  }
  assert.deepEqual([...leads].sort(), [0, 1], '처음 고르는 사람은 추첨');
});

test('포인트 오목: 세 점은 가로·세로·대각선으로 붙은 빈 점이어야 한다 (떨어진 점, 꺾인 점, 놓인 돌, 같은 점 두 번, 판 밖은 안 된다)', () => {
  const g = poOpen();
  const b = g.st.board;
  const ok = (s) => po.lineOf(b, P(s));
  assert.deepEqual(ok('H8 I8 J8'), P('H8 I8 J8'));
  assert.deepEqual(ok('J8 H8 I8'), P('H8 I8 J8'), '누른 순서와 상관없이 한 줄이면 된다');
  assert.deepEqual(ok('H8 H9 H10'), P('H8 H9 H10'));
  assert.deepEqual(ok('H8 I9 J10'), P('H8 I9 J10'));
  assert.deepEqual(ok('J8 I9 H10'), P('J8 I9 H10'));
  assert.deepEqual(ok('M13 N14 O15'), P('M13 N14 O15'));
  for (const bad of ['H8 I8 K8', 'H8 I8 I9', 'H8 I9 J9', 'A1 B1', 'A1 B1 C1 D1', 'N1 O1 A2', 'O1 A2 B3']) assert.equal(ok(bad), null, bad);
  assert.equal(po.lineOf(b, [112, 112, 113]), null);
  assert.equal(po.lineOf(b, [223, 224, 225]), null);
  assert.equal(po.lineOf(b, [1.5, 2, 3]), null);
  g.put({ 0: 'I8' });
  assert.equal(po.lineOf(b, P('H8 I8 J8')), null, '돌이 놓인 점은 고를 수 없다');
  // 고르는 사람만, 지금 판의 입력만
  const picker = g.st.picker;
  assert.equal(g.send(1 - picker, { t: 'pick', cells: P('A1 B1 C1') }).ok, false);
  assert.equal(act(po, g.box, g.st.pids[picker], { t: 'pick', s: g.st.seq - 1, cells: P('A1 B1 C1') }, g.now).ok, false, '지난 판 번호');
  assert.equal(g.pick('H8 I8 J8').ok, false);
  assert.equal(g.pick('A1 B2 C3').ok, true);
  assert.deepEqual([g.st.phase, g.st.triple, g.st.autoPick], ['bid', P('A1 B2 C3'), false]);
  assert.equal(g.pick('D1 E1 F1').ok, false, '이미 골랐다');
});

test('포인트 오목: 매뉴얼 손계산 (A 4·2·1, B 4·1·3 → ①은 같아서 고르지 않은 B, ②는 A, ③은 B. 남은 3과 2의 절반 1씩 넘어가 다음 판은 둘 다 11)', () => {
  const g = poOpen();
  const A = g.st.picker, B = 1 - A;
  assert.equal(g.pick('G8 H8 I8').ok, true);
  assert.equal(g.bid(A, [4, 2, 1]).ok, true);
  const pubMid = po.publicView(g.st);
  assert.deepEqual(pubMid.sent, A === 0 ? [true, false] : [false, true]);
  assert.ok(!JSON.stringify(pubMid).includes('[4,2,1]'), '상대가 내기 전에는 금액이 공개 정보에 없다');
  assert.equal(po.playerView(g.st, g.st.pids[B]).bid, null, '상대 폰에도 없다');
  assert.deepEqual(po.playerView(g.st, g.st.pids[A]).bid, [4, 2, 1]);
  assert.equal(g.bid(A, [1, 1, 1]).ok, false, '낸 뒤에는 바꿀 수 없다');
  assert.equal(g.bid(B, [4, 1, 3]).ok, true);
  const b = g.st.board;
  assert.deepEqual(P('G8 H8 I8').map((c) => b[c]), [B, A, B]);
  assert.deepEqual(g.st.last.won, [B, A, B]);
  assert.deepEqual(g.st.last.carry, [1, 1]);
  assert.deepEqual(g.st.budget, [11, 11]);
  assert.deepEqual([g.st.phase, g.st.round, g.st.picker, g.st.triple], ['pick', 2, B, null], '다음 판은 B가 고른다');
});

test('포인트 오목: 점마다 1 이상, 합은 가진 포인트 이하. 다 쓰면 넘어가는 것이 없고, 1·1·1만 쓰면 남은 7의 절반 3이 넘어간다', () => {
  const g = poOpen();
  const A = g.st.picker, B = 1 - A;
  g.pick('A1 B1 C1');
  for (const bad of [[0, 5, 5], [1, 1], [1, 1, 1, 1], [1.5, 1, 1], [-1, 6, 5], [5, 5, 1], ['1', 1, 1], null]) assert.equal(g.bid(A, bad).ok, false, JSON.stringify(bad));
  assert.equal(g.bid(A, [8, 1, 1]).ok, true);
  assert.equal(g.bid(B, [1, 1, 1]).ok, true);
  assert.deepEqual(g.st.last.carry.map((c, s) => [s, c]).sort((x, y) => x[0] - y[0]).map((x) => x[1]), A === 0 ? [0, 3] : [3, 0]);
  assert.deepEqual(g.st.budget[A], 10);
  assert.deepEqual(g.st.budget[B], 13);
  // 같은 금액이면 고르지 않은 사람(이번에는 A)의 돌
  g.pick('A3 B3 C3');
  assert.equal(g.bid(B, [11, 1, 1]).ok, true, 'B는 13까지 걸 수 있다');
  assert.equal(g.bid(A, [1, 1, 1]).ok, true);
  assert.deepEqual(P('A3 B3 C3').map((c) => g.st.board[c]), [B, A, A]);
});

test('포인트 오목: 매뉴얼 손계산 (A는 여섯 개가 이어지고 B는 정확히 다섯 → 여섯은 세지 않아 B가 1:0으로 이긴다)', () => {
  const g = poOpen();
  const A = g.st.picker, B = 1 - A;
  g.put({ [A]: 'A1 B1 C1 D1 E1 F1', [B]: 'A3 B3 C3 D3' });
  assert.deepEqual([po.fivesOf(g.st.board, A).length, po.fivesOf(g.st.board, B).length], [0, 0]);
  g.pick('E3 F3 G3');
  g.bid(A, [1, 5, 4]);
  g.bid(B, [8, 1, 1]);
  assert.deepEqual([g.st.phase, g.st.winner, g.st.how], ['over', B, 'fives']);
  assert.deepEqual(g.st.fives[B], [P('A3 B3 C3 D3 E3')], '다섯 줄은 아래·왼쪽 끝부터 적는다');
  assert.deepEqual(g.st.fives[A], []);
  const r = po.getResult(g.st);
  assert.deepEqual([r.rankings[0].ids[0], r.eliminated[0], r.rankings[0].label], [g.st.pids[B], g.st.pids[A], '승리 · 오목 1줄 대 0줄']);
});

test('포인트 오목: 매뉴얼 손계산 (한 판에 A는 가로·세로 다섯이 함께, B는 대각선 다섯 하나 → A가 2:1로 이긴다)', () => {
  const g = poOpen();
  const A = g.st.picker, B = 1 - A;
  g.put({ [A]: 'D8 E8 F8 G8 H4 H5 H6 H7', [B]: 'J7 K6 L5 M4' });
  g.pick('H8 I8 J8');
  g.bid(A, [6, 1, 3]);
  g.bid(B, [1, 6, 1]);
  assert.deepEqual(P('H8 I8 J8').map((c) => g.st.board[c]), [A, B, A]);
  assert.deepEqual([g.st.fives[A].length, g.st.fives[B].length], [2, 1]);
  assert.deepEqual([g.st.phase, g.st.winner, po.reasonOf(g.st)], ['over', A, '오목 2줄 대 1줄']);
});

test('포인트 오목: 다섯 줄 수가 같으면 무승부. 처음 고르는 사람을 바꾸고 판과 포인트를 처음으로 되돌려 다시 한다', () => {
  const g = poOpen();
  const A = g.st.picker, B = 1 - A;
  g.put({ [A]: 'A1 B1 C1 D1', [B]: 'A3 B3 C3 D3' });
  g.pick('E1 E2 E3');
  g.bid(A, [5, 1, 1]);
  g.bid(B, [1, 1, 5]);
  assert.deepEqual(P('E1 E2 E3').map((c) => g.st.board[c]), [A, B, B]);
  assert.deepEqual([g.st.phase, g.st.games.length, g.st.games[0].draw, g.st.games[0].why, g.st.games[0].fives], ['show', 1, true, 'same', [1, 1]]);
  assert.equal(g.pick('F5 G5 H5').ok, false, '보여 주는 동안에는 입력을 받지 않는다');
  g.fire();
  assert.deepEqual([g.st.phase, g.st.gameNo, g.st.round, g.st.lead, g.st.picker, g.st.budget, g.st.board.filter((c) => c !== null).length, g.st.last], ['pick', 2, 1, B, B, [10, 10], 0, null]);
});

test('포인트 오목: 고를 수 있는 세 점이 더 없으면 무승부. 세 경기 모두 비기면 세 번째 경기의 돌 수, 같으면 추첨', () => {
  // 이 무늬는 어느 방향으로도 같은 돌이 세 개 넘게 이어지지 않는다
  const pattern = (x, y) => ((x + 2 * y) >> 1) % 2;
  const fill = (g, empties) => {
    for (let y = 0; y < 15; y++) for (let x = 0; x < 15; x++) g.st.board[y * 15 + x] = pattern(x, y);
    for (const c of P(empties)) g.st.board[c] = null;
    assert.deepEqual([po.fivesOf(g.st.board, 0).length, po.fivesOf(g.st.board, 1).length], [0, 0]);
  };
  const g = poOpen();
  fill(g, 'G7 G8 G9');
  assert.deepEqual(po.allTriples(g.st.board), [P('G7 G8 G9')]);
  assert.equal(g.pick('G7 G8 G9').ok, true);
  g.bid(0, [1, 1, 1]);
  g.bid(1, [1, 1, 1]);
  assert.equal(po.firstTriple(g.st.board), null);
  assert.deepEqual([g.st.phase, g.st.games[0].why], ['show', 'full']);
  g.fire();
  // 세 번째 경기라고 놓고 같은 판에서 비기게 한다: 돌 수가 많은 쪽이 이긴다
  Object.assign(g.st, { gameNo: 3 });
  fill(g, 'G7 G8 G9');
  const stones = (s) => g.st.board.filter((c) => c === s).length;
  g.pick('G7 G8 G9');
  assert.equal(g.bid(0, [4, 4, 1]).ok, true);
  assert.equal(g.bid(1, [1, 1, 5]).ok, true);
  const w = stones(0) > stones(1) ? 0 : 1;
  assert.notEqual(stones(0), stones(1));
  assert.deepEqual([g.st.phase, g.st.how, g.st.winner, g.st.games.length], ['over', 'stones', w, 2]);
  assert.match(po.getResult(g.st).rankings[0].label, /^승리 · 세 경기 모두 비겨 세 번째 경기의 돌 \d+개 대 \d+개$/);
  // 돌 수까지 같으면 추첨: 세 번째 경기에서 둘 다 다섯 한 줄씩(무승부), 돌도 6개씩
  const lots = new Set();
  for (let seed = 1; seed < 40; seed++) {
    const h = poOpen({}, seed);
    Object.assign(h.st, { gameNo: 3 });
    h.put({ 0: 'A1 B1 C1 D1 O15', 1: 'A3 B3 C3 D3' });
    assert.equal(h.pick('E1 E2 E3').ok, true);
    assert.equal(h.bid(0, [5, 1, 1]).ok, true);
    assert.equal(h.bid(1, [1, 4, 4]).ok, true);
    assert.deepEqual([h.st.phase, h.st.how, h.st.games[h.st.games.length - 1].fives, h.st.games[h.st.games.length - 1].stones], ['over', 'lot', [1, 1], [6, 6]]);
    lots.add(h.st.winner);
  }
  assert.deepEqual([...lots].sort(), [0, 1], '돌 수가 같을 때 추첨으로 둘 다 이길 수 있다');
});

test('포인트 오목: 60초 안에 안 고르면 앱이 좌표 순서로 첫 세 점을 고르고, 걸지 않은 사람은 1·1·1. 공용 화면의 대신 진행도 같고 참가자는 보낼 수 없다', () => {
  const g = poOpen();
  const A = g.st.picker, B = 1 - A;
  assert.equal(g.send(A, { t: 'force' }).ok, false);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.triple, g.st.autoPick], ['bid', P('A1 B1 C1'), true]);
  assert.equal(g.bid(B, [2, 3, 4]).ok, true);
  g.fire();
  assert.deepEqual(g.st.last.bids[A], [1, 1, 1]);
  assert.deepEqual(g.st.last.auto, A === 0 ? [true, false] : [false, true]);
  assert.deepEqual(P('A1 B1 C1').map((c) => g.st.board[c]), [B, B, B]);
  assert.deepEqual([g.st.phase, g.st.picker, g.st.budget[A], g.st.budget[B]], ['pick', B, 13, 10]);
  // 첫 세 점은 놓인 돌을 건너뛴다: A1~C1이 찼으니 D1 E1 F1
  const r = act(po, g.box, '@host', { t: 'force' }, g.now + 10);
  assert.equal(r.ok, true);
  assert.deepEqual(g.st.triple, P('D1 E1 F1'));
  // 시간이 지난 입력은 받지 않는다
  assert.equal(act(po, g.box, g.st.pids[A], { t: 'bid', s: g.st.seq, amounts: [1, 1, 1] }, g.st.deadline).ok, false);
  // 둘 다 안 내도 넘어간다(같으면 고르지 않은 사람 = A)
  act(po, g.box, '@host', { t: 'force' }, g.now + 20);
  assert.deepEqual(P('D1 E1 F1').map((c) => g.st.board[c]), [A, A, A]);
  // 지난 타이머는 아무것도 하지 않는다
  const before = JSON.stringify(g.st);
  tick(po, g.box, 'pick1', g.now + 30);
  assert.equal(JSON.stringify(g.st), before);
});

test('포인트 오목: 첫 세 점은 아래 줄 왼쪽부터 가로·세로·대각선 순서로 찾는다', () => {
  const g = poOpen();
  assert.deepEqual(po.firstTriple(g.st.board), P('A1 B1 C1'));
  g.put({ 0: 'C1' });
  assert.deepEqual(po.firstTriple(g.st.board), P('A1 A2 A3'));
  g.put({ 1: 'A3' });
  assert.deepEqual(po.firstTriple(g.st.board), P('A1 B2 C3'));
});

test('포인트 오목: 무작위 자동 플레이(전체 1,000경기). 돌은 판마다 세 개씩 늘고, 건 포인트는 가진 것을 넘지 않으며, 이긴 까닭이 판과 맞는다', () => {
  const hows = {};
  const rounds = [];
  for (let game = 0; game < runs(1000); game++) {
    const rng = makeRng(7100 + game);
    const box = { st: po.createState({ players: people(2), seed: 500 + game, now: T0 }) };
    let now = T0;
    for (let steps = 0; !po.isOver(box.st); steps++) {
      assert.ok(steps < 20000, '끝나지 않습니다');
      const s = box.st;
      assert.equal(s.board.filter((c) => c !== null).length, 3 * (s.phase === 'show' ? s.round : s.round - 1), '돌은 판마다 세 개');
      assert.ok(s.budget.every((b) => b >= s.cfg.grant && b <= 17), `포인트 ${s.budget}`);
      if (rng.next() < 0.01) { const t = nextTimer(po, s); now = Math.max(now, t.at); tick(po, box, t.id, now); continue; }
      if (rng.next() < 0.03) {
        const r = act(po, box, rng.pick(s.pids), junkAction(rng), now);
        assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
        continue;
      }
      const side = rng.int(2);
      const a = BOTS['point-omok'](clone(po.publicView(s)), po.playerView(s, s.pids[side]), s.pids[side], rng, now);
      if (!a) { if (rng.next() < 0.2) { const t = nextTimer(po, s); now = Math.max(now, t.at); tick(po, box, t.id, now); } continue; }
      now += 500 + rng.int(3000);
      if (now >= s.deadline) { const t = nextTimer(po, s); tick(po, box, t.id, now); continue; }
      const r = act(po, box, s.pids[side], a, now, false);
      assert.equal(r.ok, true, `${r.error} ${JSON.stringify(a)}`);
    }
    const st = box.st, result = po.getResult(st);
    hows[st.how] = (hows[st.how] || 0) + 1;
    rounds.push(st.games.reduce((n, g) => n + g.rounds, 0));
    const g = st.games[st.games.length - 1];
    if (st.how === 'fives') assert.ok(g.fives[st.winner] > g.fives[1 - st.winner] && !g.draw);
    else assert.ok(st.games.length === 3 && st.games.every((x) => x.draw));
    for (const x of st.games.slice(0, -1)) assert.equal(x.draw, true, '앞 경기는 비긴 경기뿐');
    assert.deepEqual([result.rankings[0].ids[0], result.eliminated[0]], [st.pids[st.winner], st.pids[1 - st.winner]]);
  }
  assert.ok(hows.fives > 0, JSON.stringify(hows));
});

// ───────────────────────── 카드 장기 ─────────────────────────
const C = (names) => names.split(' ').map(cj.cellOf);

function cjOpen(config = {}, seed = 3) {
  const box = { st: cj.createState({ players: people(2), config, seed, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    send: (side, a) => { now += 1000; return act(cj, box, box.st.pids[side], { ...a, s: box.st.seq }, now); },
    order: (side, cards) => g.send(side, { t: 'order', cards }),
    move: (side, from, to) => g.send(side, { t: 'move', from, to }),
    fire: () => { const t = nextTimer(cj, box.st); now = t.at; tick(cj, box, t.id, now); },
    /** 시험용: 판을 정해 놓는다. list: ['C1', 자리, 큰 말이면 true] 묶음들. */
    board: (list) => { box.st.board = Array(30).fill(null); for (const [n, o, big = false] of list) box.st.board[cj.cellOf(n)] = { o, big }; },
    /** 시험용: 지금 카드를 정해 놓는다. */
    cards: (c0, c1) => { box.st.cur = [c0, c1]; },
  };
  return g;
}
/** 두 사람 모두 순서를 잠가 첫 카드를 연다. */
function cjStart(g, o0 = ['rat', 'horse', 'monkey', 'elephant', 'giraffe'], o1 = ['giraffe', 'elephant', 'monkey', 'horse', 'rat']) {
  const F = g.st.first;
  const orders = [o0, o1];
  for (const s of [0, 1]) assert.equal(g.order(s, orders[s].slice(0, g.st.size[s])).ok, true);
  return F;
}

test('카드 장기: 시작 배치와 카드. 선은 추첨이고, 그 판의 첫 순서만 후공은 네 장이다', () => {
  const firsts = new Set();
  for (let seed = 1; seed < 30; seed++) {
    const g = cjOpen({}, seed);
    firsts.add(g.st.first);
    const F = g.st.first;
    assert.deepEqual([g.st.phase, g.st.gameNo, g.st.need, g.st.size[F], g.st.size[1 - F]], ['arrange', 1, [0, 1], 5, 4]);
  }
  assert.deepEqual([...firsts].sort(), [0, 1]);
  const b = cj.startBoard();
  const at = (o, big) => b.map((p, i) => (p && p.o === o && p.big === big ? cj.cellName(i) : null)).filter(Boolean);
  assert.deepEqual([at(0, true), at(0, false), at(1, true), at(1, false)], [['C1'], ['B1', 'D1', 'C2'], ['C6'], ['C5', 'B6', 'D6']]);
  assert.deepEqual([cj.cellName(cj.targetOf(0)), cj.cellName(cj.targetOf(1))], ['C6', 'C1']);
  assert.deepEqual(cj.CARDS.map((c) => cj.CARD_NAME[c]), ['쥐', '말', '원숭이', '코끼리', '기린']);
});

test('카드 장기: 카드마다 움직임 (판 가운데에서 쥐 4칸, 원숭이 8칸, 말 8칸, 코끼리 8칸, 기린 4칸. 내 말 위로는 못 가고 상대 말은 잡는다)', () => {
  const g = cjOpen();
  g.board([['C3', 0, true]]);
  const d = (card) => cj.destsOf(g.st.board, cj.cellOf('C3'), card).map(cj.cellName).sort();
  assert.deepEqual(d('rat'), ['B3', 'C2', 'C4', 'D3']);
  assert.deepEqual(d('monkey'), ['B2', 'B3', 'B4', 'C2', 'C4', 'D2', 'D3', 'D4']);
  assert.deepEqual(d('horse'), ['A2', 'A4', 'B1', 'B5', 'D1', 'D5', 'E2', 'E4']);
  assert.deepEqual(d('elephant'), ['A1', 'A5', 'B2', 'B4', 'D2', 'D4', 'E1', 'E5']);
  assert.deepEqual(d('giraffe'), ['A3', 'C1', 'C5', 'E3']);
  g.board([['C3', 0, true], ['C4', 0], ['D3', 1]]);
  assert.deepEqual(d('rat'), ['B3', 'C2', 'D3'], '내 말(C4)에는 못 가고 상대 말(D3)은 잡을 수 있다');
  g.board([['A1', 0]]);
  assert.deepEqual(cj.destsOf(g.st.board, 0, 'horse').map(cj.cellName).sort(), ['B3', 'C2'], '판 밖은 없다');
});

test('카드 장기: 매뉴얼 손계산 (기린 C2→C4는 C3에 내 말이 있어도 된다. 코끼리 A1→C3은 B2에 말이 있으면 못 간다)', () => {
  const g = cjOpen();
  g.board([['C2', 0], ['C3', 0], ['C1', 0, true], ['C6', 1, true]]);
  assert.ok(cj.destsOf(g.st.board, cj.cellOf('C2'), 'giraffe').includes(cj.cellOf('C4')));
  g.board([['A1', 0], ['B2', 1], ['C1', 0, true], ['C6', 1, true]]);
  assert.ok(!cj.destsOf(g.st.board, cj.cellOf('A1'), 'elephant').includes(cj.cellOf('C3')), '첫 대각선 칸이 막힘');
  assert.ok(cj.destsOf(g.st.board, cj.cellOf('A1'), 'elephant').includes(cj.cellOf('B2')), '막는 말이 상대 말이면 한 칸 가서 잡을 수는 있다');
  g.board([['A1', 0], ['B2', 0], ['C1', 0, true], ['C6', 1, true]]);
  assert.ok(!cj.destsOf(g.st.board, cj.cellOf('A1'), 'elephant').includes(cj.cellOf('C3')), '내 말이 막아도 못 간다');
  g.board([['A1', 0], ['C1', 0, true], ['C6', 1, true]]);
  assert.ok(cj.destsOf(g.st.board, cj.cellOf('A1'), 'elephant').includes(cj.cellOf('C3')));
});

test('카드 장기: 순서 짜기 (장수, 중복, 없는 카드, 순서를 짤 사람이 아님, 두 번 잠금은 안 된다). 둘 다 잠그면 첫 카드를 함께 열고 선부터 둔다', () => {
  const g = cjOpen();
  const F = g.st.first, L = 1 - F;
  for (const bad of [['rat'], ['rat', 'rat', 'horse', 'monkey', 'elephant'], ['rat', 'horse', 'monkey', 'elephant', 'lion'], null]) assert.equal(g.order(F, bad).ok, false, JSON.stringify(bad));
  assert.equal(g.order(L, ['rat', 'horse', 'monkey', 'elephant', 'giraffe']).ok, false, '후공은 네 장');
  assert.equal(g.order(L, ['giraffe', 'horse', 'monkey', 'rat']).ok, true);
  assert.equal(g.order(L, ['giraffe', 'horse', 'monkey', 'elephant']).ok, false, '이미 잠갔다');
  assert.equal(cj.publicView(g.st).sent[L], true);
  assert.ok(!JSON.stringify(cj.publicView(g.st)).includes('giraffe'), '잠근 순서는 공개 정보에 없다');
  assert.equal(cj.playerView(g.st, g.st.pids[F]).order, null);
  assert.equal(g.move(F, 'C2', 'C3').ok, false, '아직 둘 때가 아니다');
  assert.equal(g.order(F, ['monkey', 'rat', 'horse', 'elephant', 'giraffe']).ok, true);
  assert.deepEqual([g.st.phase, g.st.round, g.st.turn, g.st.cur[F], g.st.cur[L]], ['play', 1, F, 'monkey', 'giraffe']);
  assert.deepEqual(cj.publicView(g.st).left, F === 0 ? [4, 3] : [3, 4]);
  assert.deepEqual(cj.playerView(g.st, g.st.pids[L]).deck, ['horse', 'monkey', 'rat'], '내 폰에는 아직 열지 않은 내 카드 순서');
  assert.ok(!JSON.stringify(cj.publicView(g.st)).includes('"horse"'), '열지 않은 카드는 공개 정보에 없다');
});

test('카드 장기: 선이 두고 후공이 두면 다음 카드를 함께 연다. 후공은 네 장을 먼저 다 써서, 다섯째 차례 앞에 혼자 3분 안에 다섯 장을 다시 짠다(그동안 판은 기다림)', () => {
  const g = cjOpen();
  const F = cjStart(g), L = 1 - F;
  const any = (side) => { const [from, to] = cj.movesOf(g.st.board, side, g.st.cur[side])[0]; return g.move(side, cj.cellName(from), cj.cellName(to)); };
  for (let r = 1; r <= 4; r++) {
    assert.deepEqual([g.st.round, g.st.turn], [r, F]);
    assert.equal(g.move(L, 'C2', 'C3').ok, false, '선이 먼저 둔다');
    assert.equal(any(F).ok, true);
    assert.equal(g.st.cur[F], null, '선의 카드는 쓴 뒤 다음 차례까지 열리지 않는다');
    assert.ok(g.st.cur[L]);
    assert.equal(any(L).ok, true);
    if (g.st.phase === 'over' || g.st.phase === 'show') return;   // (판이 일찍 끝나는 씨앗이면 여기서 멈춘다)
  }
  assert.deepEqual([g.st.phase, g.st.need, g.st.size[L], g.st.deck[F].length, g.st.used[L].length, g.st.ply], ['arrange', [L], 5, 1, 4, 8]);
  assert.equal(g.order(F, ['rat', 'horse', 'monkey', 'elephant', 'giraffe']).ok, false, '카드가 남은 사람은 짜지 않는다');
  assert.equal(g.order(L, ['rat', 'horse', 'monkey', 'elephant', 'giraffe']).ok, true);
  assert.deepEqual([g.st.phase, g.st.round, g.st.used[L], g.st.cur[L], g.st.deck[F].length], ['play', 5, [], 'rat', 0]);
  assert.equal(any(F).ok, true);
  assert.equal(any(L).ok, true);
  if (g.st.phase !== 'arrange') return;
  assert.deepEqual([g.st.need, g.st.size[F]], [[F], 5], '여섯째 차례 앞에는 선이 다시 짠다');
});

test('카드 장기: 순서를 못 짜면 지난 순서 그대로(처음이면 쥐·말·원숭이·코끼리·기린, 후공 네 장이면 앞의 네 장)', () => {
  assert.deepEqual(cj.fillOrder(null, 5), ['rat', 'horse', 'monkey', 'elephant', 'giraffe']);
  assert.deepEqual(cj.fillOrder(null, 4), ['rat', 'horse', 'monkey', 'elephant']);
  assert.deepEqual(cj.fillOrder(['giraffe', 'rat', 'monkey', 'horse'], 5), ['giraffe', 'rat', 'monkey', 'horse', 'elephant'], '네 장으로 짰던 순서는 빠진 카드를 뒤에 붙인다');
  const g = cjOpen();
  const F = g.st.first, L = 1 - F;
  assert.equal(g.order(F, ['giraffe', 'elephant', 'monkey', 'horse', 'rat']).ok, true);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.cur[F], g.st.cur[L], g.st.deck[L]], ['play', 'giraffe', 'rat', ['horse', 'monkey', 'elephant']]);
  assert.deepEqual(g.st.lastOrder[L], ['rat', 'horse', 'monkey', 'elephant']);
});

test('카드 장기: 90초를 넘기면 상대가 내 지금 카드로 내 말의 수를 골라 준다. 상대도 넘기면 앱이 좌표 순서로 첫 수를 둔다. 공용 화면의 대신 진행도 같고 참가자는 보낼 수 없다', () => {
  const g = cjOpen();
  const F = cjStart(g), L = 1 - F;
  assert.equal(g.send(F, { t: 'force' }).ok, false);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.turn], ['assist', F]);
  const [from, to] = cj.movesOf(g.st.board, F, g.st.cur[F]).slice(-1)[0];
  assert.equal(g.move(F, cj.cellName(from), cj.cellName(to)).ok, false, '시간을 넘긴 사람은 이제 못 둔다');
  const opp = cj.movesOf(g.st.board, L, g.st.cur[F])[0];
  if (opp) assert.equal(g.move(L, cj.cellName(opp[0]), cj.cellName(opp[1])).ok, false, '골라 주는 사람의 말은 못 옮긴다');
  assert.equal(g.move(L, cj.cellName(from), cj.cellName(to)).ok, true);
  assert.deepEqual([g.st.last.by, g.st.last.from, g.st.last.to, g.st.turn, g.st.phase], ['assist', from, to, L, 'play']);
  // 후공도 넘기고, 골라 줄 선도 넘긴다: 앱이 좌표 순서로 첫 수
  const first = cj.movesOf(g.st.board, L, g.st.cur[L])[0];
  act(cj, g.box, '@host', { t: 'force' }, g.now + 10);
  assert.equal(g.st.phase, 'assist');
  act(cj, g.box, '@host', { t: 'force' }, g.now + 20);
  assert.deepEqual([g.st.last.by, g.st.last.from, g.st.last.to, g.st.round], ['app', first[0], first[1], 2]);
});

test('카드 장기: 그 카드로 둘 수 있는 수가 없으면 움직이지 않고 카드만 쓴다 (실제 판의 말 네 개로는 생기지 않아 시험용 판으로 본다)', () => {
  const g = cjOpen();
  const F = cjStart(g), L = 1 - F;
  // 선의 말 여섯 개를 기린이 뛰는 칸끼리만 놓으면 기린으로는 모두 내 말 위라 갈 곳이 없다
  g.board([['B2', F, true], ['B4', F], ['B6', F], ['D2', F], ['D4', F], ['D6', F], ['A1', L, true]]);
  assert.deepEqual(cj.movesOf(g.st.board, F, 'giraffe'), []);
  // 후공 차례에서 후공이 두면 다음 카드를 함께 여는데, 선의 다음 카드가 기린이다
  Object.assign(g.st, { turn: L, phase: 'play' });
  g.st.cur = F === 0 ? [null, 'rat'] : ['rat', null];
  g.st.deck[F] = ['giraffe', 'rat'];
  g.st.deck[L] = ['rat', 'rat'];
  const before = g.st.ply;
  assert.equal(g.move(L, 'A1', 'A2').ok, true);
  assert.deepEqual([g.st.last.side, g.st.last.pass, g.st.last.card, g.st.cur[F], g.st.used[F].slice(-1)[0], g.st.turn, g.st.phase, g.st.ply - before], [F, true, 'giraffe', null, 'giraffe', L, 'play', 2], '선은 기린으로 둘 곳이 없어 카드만 쓰고 후공 차례');
});

test('카드 장기: 매뉴얼 손계산 (아래편 큰 말이 C6에 들어가면 상대 큰 말이 E5에 살아 있어도 바로 그 판을 이긴다). 상대 큰 말을 잡아도 이긴다', () => {
  const g = cjOpen({}, 11);
  cjStart(g);
  const up = 0, dn = 1;
  g.board([['C5', up, true], ['E5', dn, true], ['A1', dn]]);
  g.st.turn = up;
  g.st.cur[up] = 'rat';
  g.st.phase = 'play';
  assert.equal(g.move(up, 'C5', 'C6').ok, true);
  assert.deepEqual([g.st.phase, g.st.score, g.st.games[0].why, g.st.games[0].winner], ['show', [1, 0], 'enter', up]);
  // 작은 말이 C6에 들어가는 것은 아무 일도 없다
  const h = cjOpen({}, 11);
  cjStart(h);
  h.board([['C5', 0], ['C4', 0, true], ['E5', 1, true]]);
  Object.assign(h.st, { turn: 0, phase: 'play' });
  h.st.cur[0] = 'rat';
  h.st.cur[1] = 'rat';
  assert.equal(h.move(0, 'C5', 'C6').ok, true);
  assert.equal(h.st.games.length, 0);
  // 상대 큰 말을 잡는다
  const k = cjOpen({}, 11);
  cjStart(k);
  k.board([['B2', 1], ['C3', 1, true], ['A1', 0, true], ['A2', 0]]);
  Object.assign(k.st, { turn: 1, phase: 'play' });
  k.st.cur[1] = 'horse';
  k.st.cur[0] = 'rat';
  assert.equal(k.move(1, 'C3', 'B1').ok, true, '큰 말끼리도 잡을 수 있다(말: C3→B1)');
  assert.deepEqual([k.st.games.length], [0]);
  Object.assign(k.st, { turn: 1, phase: 'play' });
  k.st.cur[1] = 'rat';
  assert.equal(k.move(1, 'B1', 'A1').ok, true);
  assert.deepEqual([k.st.games[0].winner, k.st.games[0].why], [1, 'capture']);
});

test('카드 장기: 판이 끝나면 선을 바꿔 새 판(후공이 바뀌어 네 장도 바뀜). 두 판을 먼저 이기면 승리', () => {
  const g = cjOpen();
  const F = cjStart(g);
  const win = (side) => {
    g.board([['C5', side, true], ['C2', 1 - side, true]]);
    if (side === 1) g.board([['C2', side, true], ['C5', 1 - side, true]]);
    Object.assign(g.st, { turn: side, phase: 'play' });
    g.st.cur[side] = 'rat';
    return g.move(side, side === 0 ? 'C5' : 'C2', side === 0 ? 'C6' : 'C1');
  };
  assert.equal(win(0).ok, true);
  assert.equal(g.st.phase, 'show');
  g.fire();
  assert.deepEqual([g.st.phase, g.st.gameNo, g.st.first, g.st.size[F], g.st.size[1 - F], g.st.board.filter(Boolean).length, g.st.score], ['arrange', 2, 1 - F, 4, 5, 8, [1, 0]]);
  cjStart(g);
  assert.equal(win(1).ok, true);
  g.fire();
  cjStart(g);
  assert.equal(win(1).ok, true);
  assert.deepEqual([g.st.phase, g.st.winner, g.st.score], ['over', 1, [1, 2]]);
  const r = cj.getResult(g.st);
  assert.deepEqual([r.rankings[0].ids[0], r.eliminated[0], r.rankings[0].label], [g.st.pids[1], g.st.pids[0], '승리 · 2:1 (마지막 판: 큰 말이 상대 출발 칸에 들어감)']);
});

test('카드 장기: 한 판이 100수가 되면 남은 말이 많은 쪽, 같으면 큰 말이 목표에 가까운 쪽, 또 같으면 추첨', () => {
  const run = (list, seed = 5) => {
    const g = cjOpen({}, seed);
    const F = cjStart(g);
    g.board(list);
    const side = 1 - F;                                                // 후공의 수가 100번째
    Object.assign(g.st, { ply: 99, turn: side, phase: 'play' });
    g.st.cur[side] = 'rat';
    const piece = list.find(([, o, big]) => o === side && !big);
    const to = cj.destsOf(g.st.board, cj.cellOf(piece[0]), 'rat').map(cj.cellName).find((n) => !g.st.board[cj.cellOf(n)]);
    assert.equal(g.move(side, piece[0], to).ok, true);
    return g.st.games[0];
  };
  assert.deepEqual([run([['A1', 0, true], ['A3', 0], ['B3', 0], ['E6', 1, true], ['E4', 1]]).winner, run([['A1', 0, true], ['A3', 0], ['B3', 0], ['E6', 1, true], ['E4', 1]]).why], [0, 'count']);
  const d = run([['C4', 0, true], ['A3', 0], ['E2', 1, true], ['E4', 1]]);
  assert.deepEqual([d.winner, d.why, d.dist], [0, 'dist', [2, 3]]);
  const lots = new Set();
  for (let seed = 1; seed < 30; seed++) { const e = run([['C4', 0, true], ['A3', 0], ['C3', 1, true], ['E4', 1]], seed); assert.equal(e.why, 'lot'); lots.add(e.winner); }
  assert.deepEqual([...lots].sort(), [0, 1]);
});

test('카드 장기: 무작위 자동 플레이(전체 1,000경기). 말은 겹치지 않고 큰 말은 하나씩, 열지 않은 카드는 새지 않으며, 이긴 까닭이 판과 맞는다', () => {
  const whys = {};
  const plies = [];
  for (let game = 0; game < runs(1000); game++) {
    const rng = makeRng(8100 + game);
    const box = { st: cj.createState({ players: people(2), seed: 700 + game, now: T0 }) };
    let now = T0;
    for (let steps = 0; !cj.isOver(box.st); steps++) {
      assert.ok(steps < 20000, '끝나지 않습니다');
      const s = box.st;
      if (s.phase === 'play' || s.phase === 'assist') {
        for (const side of [0, 1]) assert.equal(s.board.filter((p) => p && p.o === side && p.big).length, 1, '큰 말은 하나');
        assert.ok(s.cur[s.turn], '둘 차례에는 지금 카드가 열려 있다');
        for (const side of [0, 1]) assert.equal(s.deck[side].length + s.used[side].length + (s.cur[side] ? 1 : 0), s.lastOrder[side].length, '카드 장수');
        const pub = cj.publicView(s);
        assert.ok(!('deck' in pub) && !('orders' in pub), '열지 않은 순서는 공개 정보에 없다');
        assert.deepEqual(pub.left, s.deck.map((d) => d.length));
      }
      if (rng.next() < 0.01) { const t = nextTimer(cj, s); now = Math.max(now, t.at); tick(cj, box, t.id, now); continue; }
      if (rng.next() < 0.03) {
        const r = act(cj, box, rng.pick(s.pids), junkAction(rng), now);
        assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
        continue;
      }
      const side = rng.int(2);
      const a = BOTS['card-janggi'](clone(cj.publicView(s)), cj.playerView(s, s.pids[side]), s.pids[side], rng, now);
      if (!a) { if (rng.next() < 0.1) { const t = nextTimer(cj, s); now = Math.max(now, t.at); tick(cj, box, t.id, now); } continue; }
      now += 500 + rng.int(3000);
      if (now >= s.deadline) { const t = nextTimer(cj, s); tick(cj, box, t.id, now); continue; }
      const r = act(cj, box, s.pids[side], a, now, false);
      assert.equal(r.ok, true, `${r.error} ${JSON.stringify(a)}`);
    }
    const st = box.st, result = cj.getResult(st);
    assert.equal(st.score[st.winner], 2);
    assert.ok(st.games.length >= 2 && st.games.length <= 3);
    for (const x of st.games) {
      whys[x.why] = (whys[x.why] || 0) + 1;
      plies.push(x.ply);
      assert.ok(x.ply <= 100);
      if (x.why === 'count') assert.ok(x.pieces[x.winner] > x.pieces[1 - x.winner]);
      if (x.why === 'dist') assert.ok(x.dist[x.winner] < x.dist[1 - x.winner]);
    }
    assert.deepEqual([result.rankings[0].ids[0], result.eliminated[0]], [st.pids[st.winner], st.pids[1 - st.winner]]);
  }
  assert.ok(whys.capture > 0 && whys.enter > 0, JSON.stringify(whys));
});

// ───────────────────────── 컬러 링크 ─────────────────────────
const L = (names) => names.split(' ').map(cl.cellOf);
/** 시험용 판: { A: 'A1 F1', B: 'C3' } */
function clBoard(spec) {
  const b = Array(49).fill(null);
  for (const [l, cells] of Object.entries(spec)) for (const c of L(cells)) b[c] = l;
  return b;
}

function clOpen(config = {}, seed = 3) {
  const box = { st: cl.createState({ players: people(2), config, seed, now: T0 }) };
  let now = T0;
  const g = {
    box,
    get st() { return box.st; },
    get now() { return now; },
    send: (side, a) => { now += 1000; return act(cl, box, box.st.pids[side], { ...a, s: box.st.seq }, now); },
    place: (side, ...tokens) => g.send(side, { t: 'place', tokens: tokens.map((x) => x.split(':')) }),   // 'A1:A'
    claim: (side) => g.send(side, { t: 'impossible' }),
    prove: (side, paths) => g.send(side, { t: 'prove', paths }),
    fire: () => { const t = nextTimer(cl, box.st); now = t.at; tick(cl, box, t.id, now); },
  };
  return g;
}

test('컬러 링크: 판은 7×7이고 표식은 A~N 두 개씩. 첫 판의 선은 추첨이다', () => {
  const firsts = new Set();
  for (let seed = 1; seed < 30; seed++) {
    const g = clOpen({}, seed);
    firsts.add(g.st.first);
    assert.deepEqual([g.st.phase, g.st.roundNo, g.st.turn, g.st.turnNo, g.st.board.length, Object.values(g.st.left).reduce((a, b) => a + b, 0)], ['play', 1, g.st.first, 0, 49, 28]);
  }
  assert.deepEqual([...firsts].sort(), [0, 1]);
  assert.deepEqual([cl.cellName(0), cl.cellName(6), cl.cellName(48), cl.cellOf('D4'), cl.cellOf('H1'), cl.cellOf('A8')], ['A1', 'G1', 'G7', 24, -1, -1]);
});

test('컬러 링크: 판의 첫 수에는 표식 한 개, 다음부터는 서로 다른 글자 두 개를 빈칸에 놓는다. 매뉴얼 손계산 (첫 수 다음에 B와 B는 안 된다)', () => {
  const g = clOpen();
  const A = g.st.first, B = 1 - A;
  assert.equal(g.place(B, 'A1:A').ok, false, '내 차례가 아니다');
  assert.equal(g.place(A, 'A1:A', 'B1:B').ok, false, '첫 수는 한 개');
  assert.equal(g.claim(A).ok, false, '아직 상대가 놓지 않았다');
  assert.equal(g.place(A, 'D4:A').ok, true);
  assert.deepEqual([g.st.turn, g.st.turnNo, g.st.left.A, g.st.board[cl.cellOf('D4')]], [B, 1, 1, 'A']);
  assert.equal(g.place(B, 'A1:B', 'B1:B').ok, false, '서로 다른 글자여야 한다');
  assert.equal(g.place(B, 'A1:B').ok, false, '두 개를 놓아야 한다');
  assert.equal(g.place(B, 'D4:B', 'B1:C').ok, false, '빈칸에만');
  assert.equal(g.place(B, 'A1:B', 'A1:C').ok, false, '같은 칸 두 번');
  assert.equal(g.place(B, 'A1:Z', 'B1:C').ok, false, '없는 글자');
  assert.equal(g.place(B, 'A1:A', 'G7:B').ok, true, '판에 있는 글자의 짝을 놓아도 된다');
  assert.equal(g.st.left.A, 0);
  assert.equal(g.place(A, 'C3:A', 'C4:B').ok, false, 'A는 다 썼다');
});

test('컬러 링크: 길 판정 (매뉴얼 손계산: A가 A1·F1이고 다른 표식이 없으면 가로 6칸으로 증명 성공)', () => {
  let b = clBoard({ A: 'A1 F1' });
  assert.deepEqual(cl.checkProof(b, { A: L('A1 B1 C1 D1 E1 F1') }), { ok: true, letter: null, why: null });
  assert.equal(cl.checkProof(b, { A: L('F1 E1 D1 C1 B1 A1') }).ok, true, '어느 끝에서 그려도 된다');
  b = clBoard({ A: 'A1 E1' });
  assert.match(cl.checkProof(b, { A: L('A1 B1 C1 D1 E1') }).why, /5칸으로 6칸보다 짧습니다/);
  assert.equal(cl.checkProof(b, { A: L('A1 A2 B2 C2 D2 E2 E1') }).ok, true, '돌아가면 6칸 이상');
  assert.match(cl.checkProof(b, { A: L('A1 B1 C2 D2 E2 E1') }).why, /끊깁니다/, '대각선으로는 못 간다');
  assert.match(cl.checkProof(b, { A: L('A1 A2 B2 B1 B2 C2 D2 E2 E1') }).why, /두 번/);
  b = clBoard({ A: 'A1 E1', B: 'A2 E2' });
  assert.match(cl.checkProof(b, { A: L('A1 A2 B2 C2 D2 E2 E1'), B: L('A2 B2 C2 D2 E2') }).why, /표식을 지납니다/);
  assert.match(cl.checkProof(b, { A: L('A1 B1 C1 D1 E1') }).why, /짧습니다/);
  assert.match(cl.checkProof(b, { A: L('A1 B1 B2 B3 C3 D3 D2 D1 E1') }).why, /B의 길을 그리지 않았습니다/);
  assert.match(cl.checkProof(b, { A: L('A1 B1 B2 B3 C3 D3 D2 D1 E1'), B: L('A2 A3 B3 C3 D3 E3 E2') }).why, /겹칩니다/);
  assert.equal(cl.checkProof(b, { A: L('A1 B1 C1 C2 C3 C4 D4 E4 F4 F3 F2 F1 E1'), B: L('A2 A3 B3 B4 B5 C5 D5 E5 E4') }).ok, false, '끝이 E2가 아니다');
  assert.equal(cl.checkProof(b, { A: L('A1 B1 C1 D1 D2 D3 E3 F3 F2 F1 E1'), B: L('A2 A3 A4 B4 C4 D4 E4 E3') }).ok, false, '길끼리 겹침(E3)');
  assert.equal(cl.checkProof(b, { A: L('A1 B1 C1 D1 D2 D3 E3 F3 F2 F1 E1'), B: L('A2 A3 A4 B4 C4 D4 E4 F4 G4 G3 G2 F2') }).ok, false, '끝이 E2가 아니다');
  assert.equal(cl.checkProof(b, { A: L('A1 B1 C1 D1 F1 E1') }).ok, false);
  // 한쪽 끝만 나온 글자: 빈칸 하나를 짝으로 정한다. 짝 칸이 표식이면 안 된다
  b = clBoard({ C: 'D4', A: 'A1 F1' });
  assert.equal(cl.checkProof(b, { A: L('A1 B1 C1 D1 E1 F1'), C: L('D4 D5 D6 D7 E7 F7') }).ok, true);
  assert.equal(cl.checkProof(b, { A: L('A1 B1 C1 D1 E1 F1'), C: L('F7 E7 D7 D6 D5 D4') }).ok, true, '짝에서 거꾸로 그려도 된다');
  assert.match(cl.checkProof(b, { A: L('A1 B1 C1 D1 E1 F1'), C: L('D4 D3 D2 E2 F2 F1') }).why, /빈칸이 아닙니다|겹칩니다/);
  assert.match(cl.checkProof(b, { A: L('A1 B1 C1 D1 E1 F1'), C: L('D4 D5 D6 D7 E7 F7'), N: L('G1') }).why, /판에 없는 글자/);
  assert.equal(cl.checkProof(b, null).ok, false);
});

test('컬러 링크: 매뉴얼 손계산 (서로 다른 글자가 9종 나오면 최소 9×6=54칸이 필요해 49칸 판에서는 증명할 수 없다). 길 찾기는 빈 판의 글자 8종까지는 찾는다', () => {
  const nine = clBoard({ A: 'A1', B: 'C1', C: 'E1', D: 'G1', E: 'A4', F: 'D4', G: 'G4', H: 'B7', I: 'F7' });
  assert.deepEqual(cl.solve(nine), { impossible: true });
  const one = cl.solve(clBoard({ A: 'A1 F1' }));
  assert.equal(cl.checkProof(clBoard({ A: 'A1 F1' }), one.paths).ok, true);
  const few = clBoard({ A: 'A1 G1', B: 'A7 G7', C: 'D4', D: 'B3 F5' });
  const r = cl.solve(few);
  assert.ok(r.paths, JSON.stringify(r));
  assert.equal(cl.checkProof(few, r.paths).ok, true);
  // 막힌 판: B의 길(왼쪽 끝 A4에서 오른쪽 끝 G4까지)이 판을 위아래로 갈라 A1과 A7을 이을 수 없다.
  // 길 찾기는 계산 한도가 작으면 "모름"이라고 답한다(앱의 판정에는 쓰지 않으므로 괜찮다)
  const cut = clBoard({ A: 'A1 A7', B: 'A4 G4' });
  assert.deepEqual(cl.solve(cut, { budget: 50 }), { unknown: true });
  assert.deepEqual(cl.solve(cut), { impossible: true });
  // 마주 보는 모서리끼리 엇갈린 두 글자도 이을 수 없다
  assert.deepEqual(cl.solve(clBoard({ A: 'A1 G7', B: 'G1 A7' })), { impossible: true });
});

test('컬러 링크: 내 차례에 놓기 전에 불가능을 선언하면 방금 놓은 사람이 증명한다. 증명하면 증명한 사람이, 못 하면 선언한 사람이 1점', () => {
  const g = clOpen();
  const A = g.st.first, B = 1 - A;
  g.place(A, 'A1:A');
  g.place(B, 'F1:A', 'D4:B');
  assert.equal(g.claim(B).ok, false, '내 차례가 아니다');
  assert.equal(g.claim(A).ok, true);
  assert.deepEqual([g.st.phase, g.st.claim], ['prove', { by: A, prover: B, auto: false }]);
  assert.equal(g.prove(A, {}).ok, false, '선언한 사람은 증명하지 않는다');
  assert.equal(g.prove(B, { A: L('A1 B1 C1 D1 E1 F1'), B: L('D4 D5 D6 D7 E7 F7') }).ok, true);
  assert.deepEqual([g.st.phase, g.st.score[B], g.st.score[A], g.st.proof.ok, g.st.rounds[0].why, g.st.rounds[0].winner], ['show', 1, 0, true, 'proved', B]);
  // 다음 판: 진 사람(A)이 먼저/나중을 고른다
  g.fire();
  assert.deepEqual([g.st.phase, g.st.chooser], ['choose', A]);
  assert.equal(g.send(B, { t: 'choose', first: true }).ok, false);
  assert.equal(g.send(A, { t: 'choose', first: false }).ok, true);
  assert.deepEqual([g.st.phase, g.st.roundNo, g.st.first, g.st.turnNo, g.st.board.filter(Boolean).length, g.st.left.A], ['play', 2, B, 0, 0, 2], '빈 판으로 다시');
  // 증명 실패: 짧은 길
  g.place(B, 'A1:C');
  g.place(A, 'A2:C', 'G7:D');
  g.claim(B);
  assert.equal(g.prove(A, { C: L('A1 A2'), D: L('G7 G6 G5 G4 G3 G2') }).ok, true);
  assert.deepEqual([g.st.proof.ok, g.st.proof.letter, g.st.rounds[1].why, g.st.rounds[1].winner, g.st.score[B]], [false, 'C', 'failed', B, 2], '선언한 B가 1점 더');
});

test('컬러 링크: 시간 초과 (차례 3분을 넘기면 상대 1점, 증명 5분을 넘기면 선언한 사람 1점, 30초 안에 고르지 않으면 진 사람이 먼저). 공용 화면의 대신 진행도 같고 참가자는 보낼 수 없다', () => {
  const g = clOpen();
  const A = g.st.first, B = 1 - A;
  assert.equal(g.send(A, { t: 'force' }).ok, false);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.score[B], g.st.rounds[0].why], ['show', 1, 'timeout']);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.chooser], ['choose', A]);
  g.fire();
  assert.deepEqual([g.st.phase, g.st.first, g.st.turn], ['play', A, A], '고르지 않으면 진 사람이 먼저');
  g.place(A, 'D4:N');
  g.claim(B);
  act(cl, g.box, '@host', { t: 'force' }, g.now + 10);
  assert.deepEqual([g.st.phase, g.st.score[B], g.st.rounds[1].why, g.st.proof.ok], ['show', 2, 'late', false]);
});

test('컬러 링크: 서로 다른 글자 두 개를 더 놓을 수 없으면 직전에 놓은 사람이 자동으로 증명한다 (매뉴얼: 남은 두 표식이 같은 글자)', () => {
  const g = clOpen();
  const A = g.st.first, B = 1 - A;
  g.place(A, 'A1:A');
  // 시험용: 남은 표식을 A 하나, B 하나, C 두 개로 줄여 둔다
  for (const l of cl.LETTERS) g.st.left[l] = 0;
  Object.assign(g.st.left, { A: 1, B: 1, C: 2 });
  assert.equal(cl.canPlaceTwo(g.st.board, g.st.left), true);
  assert.equal(g.place(B, 'F1:A', 'D4:B').ok, true);
  assert.deepEqual([g.st.phase, g.st.claim], ['prove', { by: A, prover: B, auto: true }], '남은 것이 C 두 개뿐이라 A는 놓을 수 없다');
  assert.equal(g.prove(B, { A: L('A1 B1 C1 D1 E1 F1'), B: L('D4 D5 D6 D7 E7 F7') }).ok, true);
  assert.deepEqual([g.st.rounds[0].auto, g.st.rounds[0].winner], [true, B]);
});

test('컬러 링크: 먼저 3점이면 승리', () => {
  const g = clOpen();
  for (let k = 0; k < 3; k++) {
    const loser = g.st.turn;
    g.fire();                                                          // 차례 시간 초과: 상대 1점
    assert.equal(g.st.score[1 - loser] >= 1, true);
    if (g.st.phase === 'over') break;
    g.fire(); g.fire();
  }
  assert.equal(g.st.phase, 'over');
  const w = g.st.winner;
  assert.equal(g.st.score[w], 3);
  const r = cl.getResult(g.st);
  assert.deepEqual([r.rankings[0].ids[0], r.eliminated[0], r.rankings[0].label], [g.st.pids[w], g.st.pids[1 - w], `승리 · 3:${g.st.score[1 - w]}`]);
});

test('컬러 링크: 무작위 자동 플레이(전체 300경기). 표식 수가 맞고, 증명 성공이면 그린 길이 판정을 통과하며, 점수 합이 판 수와 같다', () => {
  const whys = {};
  const turns = [];
  for (let game = 0; game < runs(300); game++) {
    const rng = makeRng(9300 + game);
    const box = { st: cl.createState({ players: people(2), seed: 900 + game, now: T0 }) };
    let now = T0;
    for (let steps = 0; !cl.isOver(box.st); steps++) {
      assert.ok(steps < 5000, '끝나지 않습니다');
      const s = box.st;
      const placed = s.board.filter(Boolean).length;
      assert.equal(placed + Object.values(s.left).reduce((a, b) => a + b, 0), 28, '표식 수');
      assert.equal(placed, s.turnNo === 0 ? 0 : 2 * s.turnNo - 1, '첫 수 한 개, 그 뒤로 두 개씩');
      if (rng.next() < 0.01) { const t = nextTimer(cl, s); now = Math.max(now, t.at); tick(cl, box, t.id, now); continue; }
      if (rng.next() < 0.03) {
        const r = act(cl, box, rng.pick(s.pids), junkAction(rng), now);
        assert.ok(!r || !r.ok, '엉뚱한 입력이 받아들여졌습니다');
        continue;
      }
      const side = rng.int(2);
      const a = BOTS['color-link'](clone(cl.publicView(s)), cl.playerView(s, s.pids[side]), s.pids[side], rng, now);
      if (!a) { if (rng.next() < 0.05) { const t = nextTimer(cl, s); now = Math.max(now, t.at); tick(cl, box, t.id, now); } continue; }
      now += 500 + rng.int(3000);
      if (now >= s.deadline) { const t = nextTimer(cl, s); tick(cl, box, t.id, now); continue; }
      const r = act(cl, box, s.pids[side], a, now, false);
      assert.equal(r.ok, true, `${r.error} ${JSON.stringify(a)}`);
      if (a.t === 'prove') {
        const p = box.st.proof;
        assert.equal(p.ok, cl.checkProof(s.board, Object.fromEntries(Object.entries(a.paths).map(([l, x]) => [l, x]))).ok);
      }
    }
    const st = box.st;
    assert.equal(st.score[0] + st.score[1], st.rounds.length);
    assert.equal(st.score[st.winner], 3);
    for (const r of st.rounds) { whys[r.why] = (whys[r.why] || 0) + 1; turns.push(r.turns); }
  }
  assert.ok(whys.proved > 0 && whys.failed > 0, JSON.stringify(whys));
});
