import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from './helpers/world.js';
import { replay } from './helpers/replay.js';
import { useNotice, walletAction, walletHtml, announcement } from '../ui/gambit-view.js';

const [A, B, C] = ['U01', 'U02', 'U03'];
test('갬빗 사용 알림은 동시 사용자 이름을 5초 안에 모두 표시하고 사라진다', () => {
  const notices = Array.from({ length: 20 }, (_, i) => ({ at: 20, uid: '이름' + (i + 10) }));
  const labels = Array.from({ length: 25 }, (_, i) => useNotice({ notices }, id => id, 20 + i * 200)
    .replace(/<[^>]+>/g, '')).join(' ');
  for (const row of notices) assert.ok(labels.includes(row.uid));
  assert.equal(useNotice({ notices }, id => id, 5020), '');
});

const cmd = (w, t, p) => { const result = w.cmd(t, p); assert.ok(result.ok, t + ' ' + result.error); };
const send = (w, uid, a) => w.phone(uid).session.sendGame(a);
async function table(n) {
  const w = new World({ seed: 721, latency: [20, 20], hostLatency: [10, 10], skewMs: 0 });
  await w.openRoom();
  for (let i = 0; i < n; i++) await w.addPhone('손님' + i);
  await w.idle();
  assert.ok((await w.readyCommand('eve.start')).ok);
  return w;
}
async function setup(w, id, flags) {
  cmd(w, 'setup.open');
  cmd(w, 'setup.game', { id, ...flags });
  cmd(w, 'setup.rules');
  await w.idle(700);
}
async function start(w, config = {}) {
  cmd(w, 'rules.start', { config });
  await w.idle(1200);
  assert.equal(w.s.phase, 'play');
}
async function gift(w) {
  const window = w.rawPrivate(A).gb.window;
  w.phone(A).session.send('gb.send', { to: B, n: 1, tx: 'one', window });
  await w.idle(700);
  w.phone(B).session.send('gb.take', { from: A, v: w.rawPrivate(B).gb.incoming[A].v, tx: 'two', window });
  await w.idle(700);
  assert.equal(w.rawPrivate(B).gb.bal, 2);
}

test('네모 세기 · 구매와 채점을 한 번만 저장하고 공용 화면은 정답 공개 후 5초만 이름을 알린다', async () => {
  const w = await table(5);
  await setup(w, 'square-count');
  await gift(w);
  await start(w, { countMs: 200, gapMs: 30000, attempts: 1, need: 2 });
  const st = w.s.game.st, q = st.qi, answer = st.q.answer;
  assert.equal(w.rawPrivate(B).gbAvailable, 2);
  const action = { t: 'answer', q, n: (answer + 1) % 10000, backup: (answer + 2) % 10000 };
  send(w, B, action);
  await w.idle(800);
  assert.equal(w.rawPrivate(B).gb.bal, 0);
  assert.equal(w.rawPrivate(B).gbAvailable, null);
  assert.equal(w.rawPrivate(C).view.lastTry?.backup, undefined);
  assert.ok(!JSON.stringify(w.rawPublic()).includes('backup'));
  assert.equal(useNotice(w.s.gb, id => id, w.sim.now), '');
  send(w, B, action);
  await w.idle(800);
  assert.equal(w.s.gb.log.filter(e => e.k === 'use').length, 1);
  send(w, C, { t: 'answer', q, n: answer });
  await w.idle(800);
  const at = w.s.gb.notices[0].at;
  assert.match(useNotice(w.s.gb, id => id, at + 4999), /U02 님이 갬빗을 썼습니다/);
  assert.equal(useNotice(w.s.gb, id => id, at + 5000), '');
  assert.equal(w.rawPublic().gb, undefined);
  assert.deepEqual(w.mismatches(), []);
});

test('네모 세기 · 첫 답 정답이면 예비 답은 무료, 둘째 문제 예비 정답은 2개. 알림 끄기와 저널 재현', async () => {
  const w = await table(5);
  await setup(w, 'square-count', { notice: false });
  await gift(w);
  await start(w, { countMs: 200, gapMs: 2000, attempts: 1, need: 3 });
  const g = w.s.game.st;
  send(w, B, { t: 'answer', q: g.qi, n: g.q.answer, backup: (g.q.answer + 1) % 10000 });
  await w.idle(3000);
  assert.equal(w.rawPrivate(B).gb.bal, 2);
  const next = w.s.game.st;
  const n = next.q.answer;
  send(w, B, { t: 'answer', q: next.qi, n: (n + 1) % 10000, backup: n });
  await w.idle(800);
  assert.equal(w.rawPrivate(B).gb.bal, 0);
  assert.equal(w.s.game.st.score[w.s.game.st.who[B]], 2);
  assert.equal(useNotice(w.s.gb, id => id, w.sim.now), '');
  assert.deepEqual(replay(w.journal), w.s.game.st);
});

test('힛스테이 기본판은 메인으로 잘못 기록하지 않고 다른 게임에 준결승이나 지급 역할을 끼워 넣을 수 없다', async () => {
  const w = await table(5);
  cmd(w, 'setup.open');
  for (const [id, role] of [['square-count', 'semi'], ['black-white', 'main'], ['hit-stay', 'main'], ['trust-pairs', 'elim']]) {
    assert.equal(w.cmd('setup.game', { id, role }).ok, false);
  }
  cmd(w, 'setup.game', { id: 'hit-stay' });
  assert.equal(w.s.setup.role, 'classic');
  cmd(w, 'setup.rules');
  assert.equal(w.s.gb.window, null);
  await start(w, { maxHands: 1 });
  assert.equal(w.s.game.role, 'classic');
  assert.equal(w.s.gb.bal[A], 1);
});

test('힛스테이 준결승 · 전원 참여, 미수령 갬빗과 잔액을 칩으로 한 번 바꾸고 중단하면 이전 우편까지 복원', async () => {
  const w = await table(5);
  await setup(w, 'square-count');
  await gift(w);
  const window = w.rawPrivate(C).gb.window;
  w.phone(C).session.send('gb.send', { window, tx: 'before-semi', to: A, n: 1 });
  await w.idle(700);
  const book = structuredClone(w.s.gb.bal), mail = structuredClone(w.s.gb.mail);
  cmd(w, 'rules.back');
  await w.idle(700);
  cmd(w, 'setup.game', { id: 'hit-stay', role: 'semi' });
  cmd(w, 'setup.toggle', { uid: C });
  assert.ok(!w.cmd('setup.rules').ok);
  cmd(w, 'setup.all');
  cmd(w, 'setup.rules');
  await start(w);
  const expected = { U01: 30, U02: 32, U03: 31, U04: 31, U05: 31 };
  assert.deepEqual(w.s.game.st.start, expected);
  assert.deepEqual(w.s.gb.mail, {});
  assert.equal(w.rawPrivate(C).gb.bal, 0);
  assert.ok(!JSON.stringify(w.rawPublic()).includes('chipBonus'));
  await w.bootHost({ freshConn: true });
  await w.idle(1000);
  assert.deepEqual(w.s.game.st.start, expected);
  cmd(w, 'game.abort');
  await w.idle(600);
  assert.deepEqual(w.s.gb.bal, book);
  assert.deepEqual(w.s.gb.mail, mail);
  assert.deepEqual(w.mismatches(), []);
});

test('준결승 설명 중 지각자는 잠긴 명단·지갑·칩 교환에 들어가지 않는다', async () => {
  for (const auto of [false, true]) {
    const w = await table(5);
    await setup(w, 'hit-stay', { role: 'semi' });
    const late = await w.addPhone('늦게 온 사람');
    await w.idle(500);
    if (auto) {
      cmd(w, 'rules.read', { n: w.s.rules.n });
      for (const id of [A, B, C]) w.phone(id).session.send('rulesOk', { on: true, g: w.s.rules.g });
    } else cmd(w, 'rules.start');
    await w.idle(900);
    assert.equal(w.s.phase, 'play');
    assert.equal(w.s.game.players.length, 5);
    assert.equal(w.s.game.st.start[A], 31);
    assert.ok(!w.s.game.players.includes(late.uid));
    assert.ok(!late.session.priv?.gb);
    assert.equal(w.s.gb.log.filter(row => row.k === 'convert').length, 1);
  }
});

test('낭독이 끝나는 순간 받은 시작·뒤로 버튼도 순서대로 한 번 처리한다', async () => {
  for (const action of ['rules.start', 'rules.back']) {
    const w = await table(5);
    await setup(w, 'square-count');
    cmd(w, 'rules.read', { n: w.s.rules.n });
    await w.idle(15);
    cmd(w, action);
    await w.idle(1000);
    assert.equal(w.s.phase, action === 'rules.start' ? 'play' : 'setup');
    assert.equal(w.s.gb.closing, null);
    assert.equal(w.s.gb.window, null);
  }
});

test('메인 전용 인원과 감옥동 역할을 분리하고, 10회 직후에만 시간 힌트를 판매한다', async () => {
  const w = await table(5);
  cmd(w, 'setup.open');
  cmd(w, 'setup.game', { id: 'heavy13', role: 'main' });
  assert.ok(!w.cmd('setup.rules').ok);
  cmd(w, 'setup.game', { id: 'time-auction', role: 'main' });
  cmd(w, 'setup.toggle', { uid: A });
  assert.ok(!w.cmd('setup.rules').ok);
  cmd(w, 'setup.all');
  cmd(w, 'setup.rules');
  await w.idle(1000);
  await gift(w);
  await start(w, { gapMs: 3000, readyMs: 800 });
  send(w, B, { t: 'gb', r: 10 });
  await w.idle(800);
  assert.equal(w.rawPrivate(B).gb.bal, 2);
  for (let i = 0; i < 120 && w.s.game.st.round < 11; i++) await w.idle(500);
  assert.equal(w.s.game.st.round, 11);
  send(w, B, { t: 'gb', r: 10 });
  await w.idle(700);
  assert.equal(w.rawPrivate(B).gb.bal, 0);
  assert.equal(w.rawPrivate(B).view.gbHint, true);
  assert.ok(w.rawPrivate(C).view.gbHint == null);
  assert.ok(!JSON.stringify(w.rawPublic()).includes('gbHint'));
  assert.deepEqual(w.mismatches(), []);
});


test('송금 확인 0.5초 동안 두 번째 탭을 막고, 창이 바뀌면 보내지 않는다', () => {
  const ui = {};
  const gb = { window: 3, status: 'alive', bal: 2 };
  const s = { uid: A, online: true, inRoster: true, pub: { phase: 'rules', eve: {}, roster: [{ id: B }] },
    priv: { gb }, send() { assert.fail('확인 대기 중 발송'); } };
  const tap = (op, now) => walletAction(ui, s, { op, window: 3, to: B, n: 1 }, now);
  tap('open', 0);
  tap('choose', 20);
  tap('confirm', 100);
  tap('send', 599);
  assert.match(walletHtml(ui, s, id => id, 599), /disabled>확인하고 보내기/);
  assert.doesNotMatch(walletHtml(ui, s, id => id, 600), /disabled>확인하고 보내기/);
  gb.window++;
  tap('send', 601);
  assert.equal(ui.wallet, null);
});

test('발표는 5명 3행, 17명 9행에 두 열로 배치하고 숫자만 바꾼다', () => {
  for (const n of [5, 17]) {
    const order = Array.from({ length: n }, (_, i) => 'P' + i);
    const show = { order, at: 0, before: { P0: 1 }, after: { P0: 3 } };
    const html = now => announcement({ show }, id => id, now, () => '');
    const first = html(0);
    assert.equal(first.includes('gb-dense'), n === 17);
    assert.ok(first.includes('--gb-rows:' + Math.ceil(n / 2)));
    assert.equal(first.split('<li>').length - 1, n);
    assert.match(first, /P0<\/span><b>1<\/b>/);
    assert.match(html(2000), /P0<\/span><b>3<\/b>/);
  }
});
