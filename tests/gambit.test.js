// 하루 화폐 "갬빗"(core/gambit.js) 시험. 가상 모임에서 공용 화면 1대와 폰 여러 대로 장부가 맞게 움직이는지 본다.
// - 탈락 기록을 켜면 모두 1개로 시작하고, 끄면 장부도 닫힌다(꺼져 있으면 갬빗이 없다).
// - 메인 매치 협상 시간(규칙 안내)과 판 사이에만 보낼 수 있고, 받는 사람이 "받기"를 눌러야 그 사람 것이 된다.
// - 메인 매치가 끝나면 단독 1등 2개, 상위 3분의 1 1개. 탈락하면 사라지고, 우체통은 보낸 사람에게 돌아간다.
// - 게임 안에서 쓰기(시간 경매: 남은 시간 절반 이상?)는 메인 매치로 할 때 한 게임에 한 번, 공용 화면 알림이 남는다.
// - 준결승(힛스테이)은 갬빗을 칩으로 바꿔 시작 칩에 더하고 0개가 된다.
// - 갬빗 변동 발표는 지난 개수가 많은 순으로 세우고 장부는 바꾸지 않는다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { World } from './helpers/world.js';
import { BOTS } from '../core/bots.js';
import { earnTable, gbConfig, reviveAmount } from '../core/gambit.js';
import * as auction from '../games/time-auction.logic.js';
import * as pairs from '../games/trust-pairs.logic.js';
import * as squares from '../games/square-count.logic.js';

const NAMES = ['민수', '지은', '서준', '하윤', '도윤', '서연', '예준', '지우'];

async function open(seed, count = 6) {
  const w = new World({ seed });
  await w.openRoom();
  for (let i = 0; i < count; i++) await w.addPhone(NAMES[i]);
  await w.idle(3000);
  return w;
}

/** 게임을 고르고 규칙 안내까지(시작은 하지 않는다). role을 주면 이번 게임의 쓰임을 바꾼다. */
function toRules(w, id, uids, role) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id }).ok, true);
  w.cmd('setup.none');
  for (const uid of uids) assert.equal(w.cmd('setup.toggle', { uid }).ok, true);
  if (role) assert.equal(w.cmd('setup.role', { role }).ok, true);
  const r = w.cmd('setup.rules');
  assert.equal(r.ok, true, r.error);
}

/** 폰에서 입력을 보내고 공용 화면이 처리한 답(ack)을 기다린다. */
async function send(w, uid, type, payload) {
  const s = w.phone(uid).session;
  const key = s.send(type, payload);
  await w.idle(1500);
  assert.ok(s.lastAck && s.lastAck.key === key, `${type}: 답을 받지 못했습니다`);
  return s.lastAck;
}
const sendGame = (w, uid, a) => send(w, uid, 'g', { gid: w.s.game.gid, a });

/** 가상 참가자로 게임을 끝까지(결과 화면에 머문다). */
async function playBots(w, id, uids, capMs = 6 * 3600e3) {
  const bot = BOTS[id];
  const began = w.sim.now;
  while (w.s.phase === 'play') {
    assert.ok(w.sim.now - began < capMs, `${id}: 가상 시간 안에 끝나지 않았습니다`);
    await w.sim.advance(150 + w.rng.int(600));
    for (const uid of uids) {
      const s = w.phone(uid).session;
      if (!s.pub || !s.pub.game || s.pub.game.id !== id || s.pub.phase !== 'play' || w.rng.next() < 0.4) continue;
      const action = bot(s.pub.game.view, s.priv && s.priv.view, uid, w.rng, w.phone(uid).conn.serverNow());
      if (action) s.sendGame(action);
    }
  }
  await w.idle(5000);
  assert.equal(w.s.phase, 'result');
  assert.deepEqual(w.log, [], '엔진 오류 기록');
  return w.s.result.res;
}

const bal = (w) => ({ ...w.s.gb.bal });

test('갬빗 받는 수: 단독 1등 2개, 상위 3분의 1 1개, 공동 1등은 각 1개, 경계에 걸친 공동 등수는 0개', () => {
  const R = (...groups) => groups.map(([rank, ...ids]) => ({ rank, ids }));
  assert.deepEqual(earnTable(R([1, 'a'], [2, 'b'], [3, 'c'], [4, 'd'], [5, 'e'], [6, 'f'])), { a: 2, b: 1 }, '6명: 상위 2명');
  assert.deepEqual(earnTable(R([1, 'a', 'b', 'c'], [4, 'd'], [5, 'e'])), { a: 1, b: 1, c: 1 }, '5명 공동 1등 셋: 경계(2명)를 넘어도 각 1개');
  assert.deepEqual(earnTable(R([1, 'a'], [2, 'b'], [3, 'c', 'd'], [5, 'e'], [6, 'f'], [7, 'g'])), { a: 2, b: 1 }, '7명(상위 3명): 3~4등 공동은 경계에 걸쳐 0개');
  assert.deepEqual(earnTable(R([1, 'a'], [2, 'b', 'c'], [4, 'd'], [5, 'e'], [6, 'f'], [7, 'g'], [8, 'h'], [9, 'i'])), { a: 2, b: 1, c: 1 }, '9명(상위 3명): 2~3등 공동은 안쪽이라 1개씩');
  assert.deepEqual(earnTable([{ rank: 1, ids: ['a'] }, { rank: null, ids: ['b'] }]), { a: 2 }, '순위 없는 사람은 세지 않는다(1명 중 1등)');
  assert.deepEqual(earnTable([]), {});
  assert.equal(reviveAmount({ rewards: [{ ids: ['x'], amount: 5, unit: '갬빗' }, { ids: ['x'], amount: 1, unit: '피스' }] }, 'x'), 5, '부활 보상은 갬빗 단위만');
  const cfg = gbConfig({ items: { 'trust-pairs': null, 'time-auction': { price: 3 } } });
  assert.equal(cfg.items['trust-pairs'], null, '한 게임만 끌 수 있다');
  assert.deepEqual(cfg.items['time-auction'], { price: 3, notice: true }, '한 게임의 값만 바꿔도 나머지 설정은 남는다');
  assert.deepEqual(cfg.items['square-count'], { price: 2, notice: true });
});

test('갬빗 장부: 하루를 시작하면 모두 1개, 주고받기는 메인 매치 협상 시간에만, 받기를 눌러야 내 것', async () => {
  const w = await open(41);
  assert.equal(w.s.gb, null, '탈락 기록을 켜기 전에는 갬빗이 없다');
  assert.equal(w.cmd('gb.show').ok, false);
  assert.equal(w.cmd('eve.start').ok, true);
  await w.idle(1500);
  assert.deepEqual(bal(w), { U01: 1, U02: 1, U03: 1, U04: 1, U05: 1, U06: 1 });
  const p1 = w.phone('U01').session.priv;
  assert.equal(p1.gb.n, 1, '내 폰에는 내 개수');
  assert.equal(p1.st, '생존');
  assert.equal(p1.gb.open, false);
  assert.equal(w.pub.gb, undefined, '공개 기록(폰이 읽을 수 있는 곳)에는 장부를 넣지 않는다');
  assert.equal(w.pub.gbOn, true, '갬빗을 쓰는 날이라는 것만 공개');
  assert.equal(JSON.stringify(w.pub).includes('"bal"'), false);

  // 대기실에서는 보낼 수 없다
  let a = await send(w, 'U01', 'gb.send', { to: 'U02', n: 1 });
  assert.equal(a.ok, false);
  assert.match(a.msg, /메인 매치 설명 시간과 판 사이/);

  // 메인 매치(시간 경매를 메인으로)의 규칙 안내 = 협상 시간
  toRules(w, 'time-auction', ['U01', 'U02', 'U03', 'U04', 'U05', 'U06'], 'main');
  await w.idle(1000);
  assert.equal(w.phone('U01').session.priv.gb.open, true, '협상 시간에는 열린다');
  assert.equal((await send(w, 'U01', 'gb.send', { to: 'U01', n: 1 })).ok, false, '나에게는 못 보낸다');
  assert.equal((await send(w, 'U01', 'gb.send', { to: 'U02', n: 2 })).ok, false, '가진 것보다 많이는 못 보낸다');
  a = await send(w, 'U01', 'gb.send', { to: 'U02', n: 1 });
  assert.equal(a.ok, true, a.msg);
  assert.deepEqual(w.s.gb.mail, { U02: { U01: 1 } });
  assert.equal(w.s.gb.bal.U01, 0);
  assert.equal(w.s.gb.bal.U02, 1, '받기 전에는 받는 사람 것이 아니다');
  assert.deepEqual(w.phone('U02').session.priv.gb.in, [{ from: 'U01', n: 1 }], '받는 사람 폰의 우체통');
  assert.deepEqual(w.phone('U01').session.priv.gb.out, [{ to: 'U02', n: 1 }], '보낸 사람 폰의 보내 놓은 것');
  assert.equal((await send(w, 'U03', 'gb.send', { to: 'U02', n: 1 })).ok, true, '받는 수에는 제한이 없다');
  assert.equal((await send(w, 'U02', 'gb.take', { from: 'U01', n: 2 })).ok, false, '본 개수가 다르면 받지 않는다');
  a = await send(w, 'U02', 'gb.take', { from: 'U01', n: 1 });
  assert.equal(a.ok, true, a.msg);
  assert.equal(w.s.gb.bal.U02, 2);
  assert.equal((await send(w, 'U01', 'gb.back', { to: 'U02', n: 1 })).ok, false, '받아 간 뒤에는 거둘 수 없다');
  assert.equal((await send(w, 'U03', 'gb.back', { to: 'U02', n: 1 })).ok, true, '받기 전에는 거둘 수 있다');
  assert.equal(w.s.gb.bal.U03, 1);
  assert.deepEqual(w.s.gb.mail, {});
  assert.equal((await send(w, 'U04', 'gb.send', { to: 'U05', n: 1 })).ok, true, '받지 않은 채로 게임으로 넘어간다');

  // 게임이 시작되고 경매가 진행되는 동안(판 사이가 아님)에는 닫힌다
  assert.equal(w.cmd('rules.start').ok, true);
  await w.idle(500);
  assert.equal(w.s.game.role, 'main');
  assert.equal(w.s.game.st.cfg.main, true, '시간 경매가 메인 매치 규칙(순위만)으로 시작했다');
  assert.equal(w.s.game.st.cfg.budget, 3000, '각자 300초');
  await w.sim.advance(6500);                                          // 첫 경매 예고(판 사이가 끝남)
  await w.idle(300);
  assert.equal(w.s.game.st.phase, 'ready');
  a = await send(w, 'U02', 'gb.send', { to: 'U06', n: 1 });
  assert.equal(a.ok, false, '경매 예고·진행 중에는 보낼 수 없다');
  assert.equal((await send(w, 'U05', 'gb.take', { from: 'U04', n: 1 })).ok, true, '받기는 언제든 된다');
  assert.equal(w.s.gb.bal.U05, 2);
  assert.deepEqual(w.mismatches(), []);
});

test('갬빗 정산: 메인 매치(시간 경매)는 탈락 없이 순위만, 1등 2개·상위 3분의 1 1개, 손으로 탈락하면 사라지고 우체통은 돌아간다', async () => {
  const w = await open(42);
  assert.equal(w.cmd('eve.start').ok, true);
  const all = ['U01', 'U02', 'U03', 'U04', 'U05', 'U06'];
  toRules(w, 'time-auction', all, 'main');
  assert.equal((await send(w, 'U06', 'gb.send', { to: 'U05', n: 1 })).ok, true);   // U06 → U05, 받지 않음
  assert.equal((await send(w, 'U04', 'gb.send', { to: 'U06', n: 1 })).ok, true);   // U04 → U06, 받지 않음
  const before = bal(w);
  assert.equal(w.cmd('rules.start').ok, true);
  const res = await playBots(w, 'time-auction', all);
  assert.deepEqual(res.eliminated, [], '메인 매치로 쓰면 꼴찌 탈락이 없다');
  assert.deepEqual(res.rewards, [], '피스 보상도 없다');
  assert.equal(w.s.game.st.playoff, null, '단판도 없다');
  const row = w.s.eve.log[0];
  assert.equal(row.role, 'main');
  assert.deepEqual(row.out, []);
  const want = earnTable(res.rankings);
  for (const id of all) assert.equal(w.s.gb.bal[id], before[id] + (want[id] || 0), `${id}: 결과가 나오자마자 받는다`);
  assert.ok(Object.values(want).reduce((t, n) => t + n, 0) >= 2, '누군가는 받는다');
  const after = bal(w);
  assert.equal(w.cmd('result.close').ok, true);
  await w.idle(1000);

  // 갬빗 변동 발표: 지난 발표(시작 때 1개씩) 순으로 줄을 세우고, 지금 개수를 함께 담는다. 장부는 그대로
  assert.equal(w.cmd('gb.show').ok, true);
  const show = w.s.gb.show;
  assert.equal(show.n, 1);
  assert.deepEqual(show.rows.map((r) => r.id), all, '처음에는 모두 1개라 자리 순서 그대로');
  assert.ok(show.rows.every((r) => r.a === 1 && r.b === after[r.id]));
  assert.deepEqual(bal(w), after, '발표는 장부를 바꾸지 않는다');
  assert.equal(w.cmd('gb.show').ok, true);
  const again = w.s.gb.show.rows;
  for (let i = 1; i < again.length; i++) assert.ok(again[i - 1].a >= again[i].a, '두 번째 발표는 지난 발표의 개수가 많은 순');
  assert.ok(again.every((r) => r.a === r.b), '그사이 바뀐 것이 없으면 숫자도 그대로');

  // 손으로 탈락: U06의 갬빗과 보내 놓은 것(→U05)은 사라지고, U06에게 온 것(U04가 보냄)은 U04에게 돌아간다
  const u4 = w.s.gb.bal.U04;
  assert.equal(w.cmd('eve.out', { uid: 'U06' }).ok, true);
  assert.equal(w.s.gb.bal.U06, 0);
  assert.equal(w.s.gb.bal.U04, u4 + 1, '받는 사람이 탈락하면 보낸 사람에게 돌아간다');
  assert.deepEqual(w.s.gb.mail, {}, '보낸 사람이 탈락하면 받지 않은 편지는 사라진다');
  await w.idle(1000);
  assert.equal(w.phone('U06').session.priv.st, '탈락');
  assert.equal(w.phone('U06').session.priv.gb.n, 0);
  assert.equal(w.cmd('eve.in', { uid: 'U06' }).ok, true);
  assert.equal(w.s.gb.bal.U06, 0, '손으로 되살리면 0개로 다시 시작한다');
  assert.equal(w.cmd('gb.show').ok, true);
  assert.ok(w.s.gb.show.rows.some((r) => r.id === 'U06' && r.b === 0));
  assert.equal(w.cmd('eve.end').ok, true);
  assert.equal(w.s.gb, null, '탈락 기록을 끝내면 장부도 닫힌다');
  await w.idle(1000);
  assert.equal(w.phone('U01').session.priv.gb, null);
  assert.equal(w.phone('U01').session.priv.st, null);
  assert.deepEqual(w.mismatches(), []);
});

test('갬빗 쓰기: 시간 경매를 메인으로 할 때 10번째 경매 뒤 갬빗 2개로 남은 시간 절반 이상을 본다(한 게임에 한 번, 공용 화면 알림)', async () => {
  const w = await open(43, 3);
  assert.equal(w.cmd('eve.start').ok, true);
  w.s.gb.bal.U01 = 5;                                               // 시험을 위해 장부에 직접 넣는다(메인 매치에서 번 셈)
  toRules(w, 'time-auction', ['U01', 'U02', 'U03'], 'main');
  assert.equal(w.cmd('rules.start').ok, true);
  await w.idle(500);
  let a = await sendGame(w, 'U01', { t: 'gb' });
  assert.equal(a.ok, false, '10번째 경매 전에는 못 본다');
  assert.equal(w.s.gb.bal.U01, 5, '거절되면 빠지지 않는다');
  // 아무도 누르지 않으면 경매마다 결과 6초 + 예고 5초 뒤 바로 닫힌다. 10번이 지나 11번째 경매의 판 사이가 될 때까지
  while (w.s.game.st.round < 11) await w.sim.advance(1000);
  await w.idle(300);
  assert.equal(w.s.game.st.phase, 'gap');
  assert.equal(w.phone('U01').session.priv.view.hintOpen, true);
  assert.deepEqual(w.phone('U01').session.priv.gb.item, { price: 2, can: true, why: null });
  assert.equal(w.phone('U02').session.priv.gb.item.can, false, 'U02는 1개뿐이라 못 쓴다');
  a = await sendGame(w, 'U02', { t: 'gb' });
  assert.equal(a.ok, false);
  assert.match(a.msg, /모자랍니다/);
  a = await sendGame(w, 'U01', { t: 'gb' });
  assert.equal(a.ok, true, a.msg);
  assert.equal(a.msg, '남은 시간이 절반 이상입니다', '아무도 누르지 않았으니 300초가 그대로 남았다');
  assert.equal(w.s.gb.bal.U01, 3);
  assert.equal(w.s.gb.used.U01, w.s.game.gid);
  assert.equal(w.s.gb.note.length, 1);
  assert.equal(w.s.gb.note[0].id, 'U01', '공용 화면 알림: 누가 썼는지');
  assert.deepEqual(w.phone('U01').session.priv.view.hint, { yes: true, r: 10 }, '답은 내 폰에만');
  assert.equal(w.phone('U02').session.priv.view.hint, null);
  assert.equal(JSON.stringify(w.pub).includes('"hint"'), false, '공개 기록에는 답이 없다');
  a = await sendGame(w, 'U01', { t: 'gb' });
  assert.equal(a.ok, false, '한 게임에 한 번');
  assert.equal(w.s.gb.bal.U01, 3);
  const used = w.journal.filter((e) => e.k === 'a' && e.gb);
  assert.ok(used.length >= 1, '갬빗을 넘긴 입력은 기록(journal)에 그 값이 남는다');
  assert.deepEqual(w.mismatches(), []);
});

test('갬빗 쓰기: 메인 매치가 아니면(탈락 매치로 쓴 시간 경매) 쓸 수 없고, 시간 경매는 원래대로 꼴찌를 가린다', async () => {
  const w = await open(44, 3);
  assert.equal(w.cmd('eve.start').ok, true);
  w.s.gb.bal.U01 = 5;
  toRules(w, 'time-auction', ['U01', 'U02', 'U03']);                // 감옥동 게임이라 기본은 탈락 매치
  assert.equal(w.s.setup.role, 'elim');
  await w.idle(1000);
  assert.equal(w.phone('U01').session.priv.gb.open, false, '탈락 매치 설명 시간은 협상 시간이 아니다');
  assert.equal(w.cmd('rules.start').ok, true);
  await w.idle(1000);
  assert.equal(w.phone('U01').session.priv.st, '감옥동');
  assert.equal(w.phone('U01').session.priv.gb.item.can, false);
  assert.match(w.phone('U01').session.priv.gb.item.why, /메인 매치에서만/);
  assert.equal(w.s.game.st.cfg.main, false);
  const res = await playBots(w, 'time-auction', ['U01', 'U02', 'U03']);
  assert.equal(res.eliminated.length, 1, '탈락 매치로 쓰면 꼴찌 한 명이 떨어진다');
  const out = res.eliminated[0];
  assert.equal(w.s.gb.bal[out], 0, '떨어진 사람의 갬빗은 사라진다');
  assert.equal(w.s.eve.log[0].role, 'elim');
  const start = { U01: 5, U02: 1, U03: 1 };
  for (const id of ['U01', 'U02', 'U03']) assert.equal(w.s.gb.bal[id], id === out ? 0 : start[id], `${id}: 탈락 매치는 갬빗을 주지 않는다`);
});

test('준결승: 힛스테이를 준결승으로 하면 갬빗을 1개 = 1칩으로 시작 칩에 더하고 모두 0개, 받지 않은 우체통은 먼저 보낸 사람에게', async () => {
  const w = await open(45, 3);
  assert.equal(w.cmd('eve.start').ok, true);
  Object.assign(w.s.gb.bal, { U01: 4, U02: 0, U03: 2 });
  w.s.gb.mail = { U02: { U01: 1 } };                                 // U01이 U02에게 1개 보내 놓고 받지 않은 채
  toRules(w, 'hit-stay', ['U01', 'U02', 'U03'], 'semi');
  assert.equal(w.cmd('rules.start').ok, true);
  await w.idle(500);
  assert.deepEqual(w.s.game.st.start, { U01: 35, U02: 30, U03: 32 }, '첫 판을 시작할 때의 칩: 30 + (U01 4 + 돌려받은 1), 30 + 0, 30 + 2');
  assert.deepEqual(bal(w), { U01: 0, U02: 0, U03: 0 });
  assert.deepEqual(w.s.gb.mail, {});
  assert.equal(w.s.game.role, 'semi');
});

test('갬빗 쓰기(규칙 파일): 협력과 배신은 짝의 낸 기록이 세 번 이상일 때만, 네모 세기 예비 답은 첫 답이 틀릴 때만 갬빗이 빠진다', () => {
  const can = { price: 1, can: true, why: null };
  // 협력과 배신: 8명, 3판 동안 모두 협력 → 4판째 짝은 세 번 모두 협력
  const players = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: String(i) }));
  const st = pairs.createState({ players, seed: 5, now: 0 });
  pairs.applyAction(st, '@host', { t: 'force' }, { now: 1 });          // 1판 열기
  let r = pairs.applyAction(st, 'p0', { t: 'gb', r: 1 }, { now: 2, gb: can });
  assert.equal(r.ok, false, '짝의 기록이 세 번이 안 되면 팔지 않는다');
  for (let round = 1; round <= 3; round++) {
    for (const p of players) pairs.applyAction(st, p.id, { t: 'pick', r: round, c: p.id === 'p1' && round === 2 ? 'D' : 'C' }, { now: round * 1000 });
    if (st.phase === 'pick') pairs.applyAction(st, '@host', { t: 'force' }, { now: round * 1000 + 1 });
    pairs.applyAction(st, '@host', { t: 'force' }, { now: round * 1000 + 2 });   // 다음 판
  }
  assert.equal(st.round, 4);
  assert.equal(pairs.gbBreak(st), false, '내는 중은 판 사이가 아니다');
  const me = 'p0', i = st.pids.indexOf(me);
  r = pairs.applyAction(st, me, { t: 'gb', r: 4 }, { now: 5000, gb: { ...can, can: false, why: '이 게임에서는 이미 갬빗을 썼습니다' } });
  assert.equal(r.ok, false, '엔진이 못 쓴다고 하면 거절');
  r = pairs.applyAction(st, me, { t: 'gb', r: 4 }, { now: 5000, gb: can });
  assert.equal(r.ok, true, r.error);
  assert.deepEqual(r.gb, { spend: 1 });
  const mate = st.peek[me].mate;
  assert.ok(mate >= 0 && mate !== i);
  assert.equal(pairs.playerView(st, me).peek.yes, pairs.recentChoices(st, mate).filter((c) => c === 'C').length >= 2);
  assert.equal(pairs.playerView(st, st.pids[mate]).peek, null, '짝의 폰에는 없다');
  assert.equal(JSON.stringify(pairs.publicView(st)).includes('peek'), false, '공개 화면에는 없다');

  // 네모 세기: 혼자 하는 판, 기회 한 번
  const sq = squares.createState({ players: players.slice(0, 3), seed: 9, now: 0 });
  squares.onTimer(sq, 'gap-1', { now: sq.gapUntil });
  assert.equal(sq.phase, 'q');
  const ans = sq.q.answer;
  const gb2 = { price: 2, can: true, why: null };
  r = squares.applyAction(sq, 'p0', { t: 'answer', q: sq.qi, n: ans, alt: ans + 1 }, { now: 10, gb: gb2 });
  assert.equal(r.ok, true);
  assert.equal(r.gb, undefined, '첫 답이 맞으면 갬빗이 빠지지 않는다');
  assert.equal(r.note, '정답입니다');
  squares.applyAction(sq, '@host', { t: 'force' }, { now: 20 });       // 다음 문제
  const ans2 = sq.q.answer;
  r = squares.applyAction(sq, 'p1', { t: 'answer', q: sq.qi, n: ans2 + 1, alt: ans2 + 1 }, { now: 30, gb: gb2 });
  assert.equal(r.ok, false, '예비 답이 첫 답과 같으면 받지 않는다');
  r = squares.applyAction(sq, 'p1', { t: 'answer', q: sq.qi, n: ans2 + 1, alt: ans2 }, { now: 30, gb: gb2 });
  assert.equal(r.ok, true);
  assert.deepEqual(r.gb, { spend: 2 }, '첫 답이 틀려 예비 답을 채점: 갬빗 2개');
  assert.match(r.note, /예비 답 .*채점했습니다\(갬빗 2개\)\. 정답입니다/);
  assert.equal(sq.score.u2, 1);
  squares.applyAction(sq, '@host', { t: 'force' }, { now: 40 });
  const ans3 = sq.q.answer;
  r = squares.applyAction(sq, 'p2', { t: 'answer', q: sq.qi, n: ans3 + 1, alt: ans3 + 2 }, { now: 50, gb: gb2 });
  assert.equal(r.ok, true);
  assert.equal(r.bad, true, '둘 다 틀리면 오답');
  assert.deepEqual(r.gb, { spend: 2 }, '둘 다 틀려도 예비 답을 채점했으니 빠진다');
  assert.equal(squares.playerView(sq, 'p2').out, true, '기회를 따로 쓰지 않고 그 문제는 끝');
  assert.deepEqual(squares.playerView(sq, 'p2').lastTry, { qi: sq.qi, n: ans3 + 2, ok: false, first: ans3 + 1 });
  r = squares.applyAction(sq, 'p0', { t: 'answer', q: sq.qi, n: ans3 + 1, alt: ans3 }, { now: 60 });
  assert.equal(r.ok, false, '엔진이 갬빗을 넘기지 않으면(메인 매치가 아님) 예비 답을 받지 않는다');
  // 시간 경매 규칙 파일: 메인이면 끝에 단판 없이 끝난다
  const ta = auction.createState({ players: players.slice(0, 2), config: { role: 'main', rounds: 1 }, seed: 1, now: 0 });
  auction.onTimer(ta, 'gap1', { now: ta.until });
  auction.onTimer(ta, 'go1', { now: ta.startAt });
  assert.equal(ta.phase, 'over', '아무도 안 눌러도 단판 없이 끝');
  const res = auction.getResult(ta);
  assert.deepEqual(res.eliminated, []);
  assert.deepEqual(res.rankings.map((x) => x.rank), [1, 1], '표식과 남은 시간이 같으면 같은 등수');
});
