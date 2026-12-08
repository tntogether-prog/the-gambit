// 결승용 1:1 게임(포인트 오목, 카드 장기, 컬러 링크) 규칙 테스트.
// 매뉴얼의 "딜러 손계산" 사례를 그대로 넣고, 무작위 자동 플레이로 규칙이 깨지지 않는지 본다.
// 게임팩을 여러 갈래에서 함께 만드는 동안 tests/logic.test.js가 서로 부딪히지 않게 파일을 따로 두었다(도우미 몇 개는 tests/deathmatch.test.js와 같다).

import test from 'node:test';
import assert from 'node:assert/strict';
import { clone } from '../core/util.js';
import { makeRng } from '../core/rng.js';
import { BOTS, junkAction } from '../core/bots.js';
import * as po from '../games/point-omok.logic.js';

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
