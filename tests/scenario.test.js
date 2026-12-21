// 실사용 기준 백테스트. 실제 모임처럼 공용 화면 1대와 폰 17대를 가상으로 붙이고,
// 지연, 폰 시계 차이, 화면 잠금(끊김), 새로고침, 공용 화면 재시작, 중복 터치를 섞어 만든 게임을 모두(지금 32개) 끝까지 돌린다.

import test from 'node:test';
import assert from 'node:assert/strict';
import { clone, SERVER_TS } from '../core/util.js';
import { GAMES } from '../core/registry.js';
import { P } from '../core/room.js';
import { MemoryConn } from '../core/transport-memory.js';
import { HostEngine } from '../core/engine.js';
import { World, drive } from './helpers/world.js';
import { BOTS, junkAction } from '../core/bots.js';
import { solve } from '../games/square-count.logic.js';

const SCALE = Number(process.env.GAMBIT_SCALE || 0.05);
const EVENINGS = Math.max(3, Math.round(60 * SCALE));          // GAMBIT_SCALE=1 이면 60번의 저녁
const NAMES = ['민수', '지은', '서준', '하윤', '도윤', '서연', '민수', '예준', '지우', '시우', '수아', '주원', '지호', '하은', '준서', '유나', '건우'];

/** 기록된 처리 내역을 새 규칙 인스턴스에 처음부터 다시 적용한다. 엔진의 최종 상태와 같아야 한다. */
function replay(journal) {
  const from = journal.map((e) => e.k).lastIndexOf('start');
  const start = journal[from];
  const logic = GAMES.get(start.id);
  let st = logic.createState({ players: start.players, config: start.config, seed: start.seed, now: start.now });
  for (const e of journal.slice(from + 1)) {
    if (e.k === 'a') {
      const draft = clone(st);
      const r = logic.applyAction(draft, e.uid, e.a, { now: e.now });
      assert.equal(!!(r && r.ok), e.ok, '다시 적용했을 때 접수 여부가 달라졌습니다');
      if (e.ok) st = draft;
    } else if (e.k === 't') { const draft = clone(st); logic.onTimer(draft, e.id, { now: e.now }); st = draft; }
    else if (e.k === 'shift') logic.shiftTime(st, e.ms);
  }
  return st;
}

async function openEvening(seed, count = 17, opts = {}) {
  const w = new World({ seed, ...opts });
  await w.openRoom();
  for (let i = 0; i < count; i++) { await w.addPhone(NAMES[i % NAMES.length]); await w.idle(w.rng.int(400)); }
  await w.idle(3000);
  return w;
}

async function startGame(w, id, uids) {
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id }).ok, true);
  w.cmd('setup.none');
  for (const uid of uids) w.cmd('setup.toggle', { uid });
  const r = await w.readyCommand('setup.rules');
  assert.equal(r.ok, true, r.error);
  assert.equal(w.cmd('rules.start').ok, true);
  assert.equal(w.s.phase, 'play');
}

/** 게임 하나를 봇들로 끝까지 돌린다. chaos가 켜져 있으면 끊김과 재시작을 섞는다. */
async function playGame(w, id, uids, { chaos = true, capMs = 8 * 3600e3 } = {}) {
  await startGame(w, id, uids);
  const bot = BOTS[id];
  const began = w.sim.now;
  const stats = { sleeps: 0, phoneReloads: 0, hostReloads: 0, hostBlips: 0, dupes: 0, junk: 0, pauses: 0, lateJoin: 0, sent: 0 };
  let paused = false;
  while (w.s.phase === 'play') {
    assert.ok(w.sim.now - began < capMs, `${id}: 가상 시간 ${capMs / 3600e3}시간 안에 끝나지 않았습니다`);
    await w.sim.advance(150 + w.rng.int(900));
    if (chaos) {
      const roll = w.rng.next();
      const phone = w.rng.pick(w.phones);
      if (roll < 0.012 && phone.conn.online) {                           // 화면 잠금, 다른 앱, 전화
        stats.sleeps++;
        phone.conn.setOffline(true);
        w.sim.after(1500 + w.rng.int(40000), () => phone.conn.setOffline(false));
      } else if (roll < 0.016) { stats.phoneReloads++; await w.bootPhone(phone); }        // 폰 새로고침
      else if (roll < 0.019) { stats.hostReloads++; await w.bootHost({ freshConn: true }); }   // 공용 화면 새로고침
      else if (roll < 0.022 && w.hostConn.online) {                      // 공용 화면 와이파이 순간 끊김
        stats.hostBlips++;
        const conn = w.hostConn;
        conn.setOffline(true);
        w.sim.after(800 + w.rng.int(6000), () => conn.setOffline(false));
      } else if (roll < 0.03) { stats.junk++; phone.session.sendGame(junkAction(w.rng)); }
      else if (roll < 0.033 && !paused && stats.pauses < 2) {            // 진행 중 일시정지
        stats.pauses++; paused = true;
        w.cmd('game.pause');
        const resume = () => {                                             // 공용 화면이 다시 켜지는 중이면 조금 뒤에 다시 누른다
          if (!w.s) return w.sim.after(500, resume);
          paused = false;
          if (w.s.phase === 'play' && w.s.paused) w.cmd('game.resume');
        };
        w.sim.after(5000 + w.rng.int(30000), resume);
      } else if (roll < 0.035 && !stats.lateJoin && w.phones.length < 19) {   // 게임 도중 새로 온 사람
        stats.lateJoin++;
        const late = await w.addPhone('늦은사람');
        late.session.sendGame({ t: 'answer', q: 0, n: 1 });              // 참가자가 아니므로 거절되어야 한다
      }
    }
    for (const uid of uids) {
      const phone = w.phone(uid);
      const s = phone.session;
      if (!s.pub || !s.pub.game || s.pub.game.id !== id || s.pub.phase !== 'play') continue;
      if (!phone.conn.online && w.rng.next() < 0.9) continue;            // 끊긴 폰은 대개 조용하지만 가끔 누른다(나중에 전송됨)
      if (w.rng.next() < 0.5) continue;
      const action = bot(s.pub.game.view, s.priv && s.priv.view, uid, w.rng, phone.conn.serverNow());
      if (!action) continue;
      s.sendGame(action);
      stats.sent++;
      if (chaos && w.rng.next() < 0.02) { stats.dupes++; s.sendGame(action); }   // 두 번 눌림
    }
  }
  // 모두 다시 연결하고 조용해질 때까지 기다린 뒤 검사한다
  w.hostConn.setOffline(false);
  for (const phone of w.phones) phone.conn.setOffline(false);
  await w.idle(60000);
  assert.equal(w.s.phase, 'result');
  assert.deepEqual(w.mismatches(), [], '폰이 받은 화면 정보가 공용 화면과 다릅니다');
  assert.equal(w.inboxSize(), 0, '처리되지 않은 입력이 남았습니다');
  assert.deepEqual(w.log, [], '엔진 오류 기록');
  assert.equal(w.s.lastError, null);
  const fromStart = w.journal.slice(w.journal.map((e) => e.k).lastIndexOf('start'));
  const keys = fromStart.filter((e) => e.k === 'a' && e.key).map((e) => e.key);
  assert.equal(new Set(keys).size, keys.length, '같은 입력이 두 번 처리됐습니다');
  assert.equal(JSON.stringify(replay(w.journal)), JSON.stringify(w.s.game.st), '기록을 다시 적용한 결과가 엔진 상태와 다릅니다');
  if (GAMES.get(id).meta.needsOrder) {
    const stamps = fromStart.filter((e) => e.k === 'a' && e.at).map((e) => e.at);
    assert.deepEqual(stamps, stamps.slice().sort((a, b) => a - b), '서버 시각 순서대로 처리되지 않았습니다');
  }
  const result = w.s.result.res;
  assert.equal(w.cmd('result.close').ok, true);
  await w.idle(2000);
  return { result, stats, minutes: Math.round((w.sim.now - began) / 60000) };
}

// ───────────────────────── 한 저녁 통째로 ─────────────────────────
test(`실사용: 17명이 게임 32개를 연달아 한다 (저녁 ${EVENINGS}번, 끊김·새로고침·재시작 포함)`, async () => {
  const total = { sleeps: 0, phoneReloads: 0, hostReloads: 0, hostBlips: 0, dupes: 0, junk: 0, pauses: 0, lateJoin: 0, sent: 0, events: 0 };
  const firstSeed = Number(process.env.GAMBIT_SEED || 1);
  for (let seed = firstSeed; seed < firstSeed + EVENINGS; seed++) {
    try { await evening(seed, total); } catch (err) { err.message = `[저녁 씨앗 ${seed}] ${err.message}`; throw err; }
  }
  console.log(`      가상 저녁 ${EVENINGS}번: 입력 ${total.sent}건, 폰 끊김 ${total.sleeps}회, 폰 새로고침 ${total.phoneReloads}회, 공용 화면 새로고침 ${total.hostReloads}회, 공용 화면 순간 끊김 ${total.hostBlips}회, 중복 터치 ${total.dupes}회, 엉뚱한 입력 ${total.junk}건, 일시정지 ${total.pauses}회, 도중 입장 ${total.lateJoin}명`);
});

async function evening(seed, total) {
  {
    const w = await openEvening(seed);
    assert.equal(w.pub.roster.length, 17);
    assert.equal(new Set(w.pub.roster.map((r) => r.name)).size, 17, '같은 닉네임은 번호를 붙여 구분해야 합니다');
    assert.deepEqual(w.mismatches(), []);
    const ids = () => w.rng.shuffle(w.pub.roster.map((r) => r.id).filter((id) => w.phone(id)));
    const plan = [['square-count', 17], ['heavy13', 7], ['black-white', 2], ['gyeol-hap', 2], ['twelve-janggi', 2], ['hexagon', 2], ['black-white-2', 2], ['formula-signal', 2], ['time-auction', 6], ['russian-roulette', 6], ['piggy-bank', 4], ['wall-baduk', 3], ['gradation', 3], ['indian-poker', 2], ['nine-mens-morris', 2], ['hit-stay', 5], ['sniper-holdem', 5], ['formula-tower', 3], ['wall-baduk-2', 3], ['laser-janggi', 2], ['double-sided-poker', 2], ['monorail', 2], ['point-omok', 2], ['card-janggi', 2], ['color-link', 2], ['two-thirds', 17], ['lone-number', 17], ['trust-pairs', 17], ['price-market', 5], ['doubt-bet', 8], ['bluff-relay', 10], ['split-steal', 3]];
    for (const [id, n] of plan) {
      const uids = ids().slice(0, n);
      const { result, stats } = await playGame(w, id, uids);
      for (const k of Object.keys(stats)) total[k] += stats[k];
      const ranked = result.rankings.flatMap((r) => r.ids).concat(result.unranked.flatMap((r) => r.ids));
      assert.deepEqual(ranked.slice().sort(), uids.slice().sort(), `${id}: 결과에 참가자 전원이 한 번씩 있어야 합니다`);
      assert.ok(result.eliminated.every((x) => uids.includes(x)));
    }
    total.events += w.sim.count;
  }
}

// ───────────────────────── 입장과 명단 ─────────────────────────
test('구판 방 입장: 같은 닉네임, 새로고침 복귀, 내보내기와 다시 입장, 게임 도중 입장', async () => {
  const w = await openEvening(101, 4);
  w.s.ver = 1;  // 명단 확정 전 구판 방의 도중 입장. 새 방은 roster.test.js에서 확인
  assert.deepEqual(w.pub.roster.map((r) => r.name), ['민수', '지은', '서준', '하윤']);
  const twin = await w.addPhone('민수');
  await w.idle(2000);
  assert.equal(w.pub.roster.find((r) => r.id === twin.uid).name, '민수2');
  // 새로고침: 닉네임을 다시 묻지 않고 같은 사람으로 돌아온다
  const info = await w.bootPhone(w.phones[1]);
  assert.deepEqual([info.registered, info.name], [true, '지은']);
  await w.idle(2000);
  assert.equal(w.pub.roster.length, 5);
  // 준비 표시
  w.phones[2].session.send('ready', { on: true });
  await w.idle(2000);
  assert.equal(w.pub.roster[2].ready, true);
  // 내보내기 → 명단에서 빠지고, 다시 입장하면 돌아온다
  assert.equal(w.cmd('kick', { uid: twin.uid }).ok, true);
  await w.idle(2000);
  assert.equal(w.pub.roster.length, 4);
  assert.equal(twin.session.inRoster, false);
  await drive(w.sim, twin.session.register('민수'));
  await w.idle(2000);
  assert.equal(w.pub.roster.length, 5);
  // 없는 방
  const stray = new MemoryConn({ hub: w.hub, sim: w.sim, uid: 'STRAY' });
  await drive(w.sim, stray.signIn());
  assert.equal(await drive(w.sim, stray.get(P.meta('ZZZZZ'))), null);
  // 게임 도중 입장한 사람은 명단에는 보이지만 그 판에는 참여하지 못한다
  await startGame(w, 'square-count', w.pub.roster.map((r) => r.id));
  const late = await w.addPhone('늦은사람');
  await w.idle(2000);
  assert.equal(w.pub.roster.length, 6);
  assert.equal(late.session.priv.view, null);
  late.session.sendGame({ t: 'answer', q: 0, n: 4 });
  await w.idle(2000);
  assert.deepEqual([late.session.lastAck.ok, late.session.lastAck.msg], [false, '이 게임의 참가자가 아닙니다']);
  assert.deepEqual(w.mismatches(), []);
});

// ───────────────────────── 점검 화면 ─────────────────────────
test('점검: 비밀 번호는 본인 폰에만 가고, 순서 점검은 서버에 닿은 순서대로 나온다', async () => {
  const w = await openEvening(202, 17);
  w.cmd('check.open');
  w.cmd('check.secret');
  await w.idle(3000);
  const codes = w.s.check.secret.codes;
  assert.equal(new Set(Object.values(codes)).size, 17);
  for (const phone of w.phones) {
    assert.equal(phone.session.priv.secret, codes[phone.uid]);
    assert.equal(w.rawPublic().check.secret.codes, null, '공개 전에는 공개 정보에 번호가 없어야 합니다');
    const other = w.phones.find((p) => p !== phone);
    await assert.rejects(drive(w.sim, phone.conn.get(P.priv(w.code, other.uid))), /PERMISSION_DENIED/);   // 남의 번호는 못 읽는다
    await assert.rejects(drive(w.sim, phone.conn.get(P.hostSnap(w.code))), /PERMISSION_DENIED/);
  }
  w.cmd('check.reveal');
  await w.idle(3000);
  assert.deepEqual(w.phones[0].session.pub.check.secret.codes, codes);

  // 순서 점검: 누른 시각과 지연이 제각각이어도 "서버에 닿은 시각" 순서가 그대로 나와야 한다
  for (let round = 0; round < 5; round++) {
    w.cmd('check.order');
    await w.idle(1500);
    const arrivals = [];
    const hubWrite = w.hub.applyWrite.bind(w.hub);
    w.hub.applyWrite = (uid, ops) => { if (ops.some(([p]) => p.includes('/inbox/')) && uid !== 'HOSTUID') arrivals.push(uid); return hubWrite(uid, ops); };
    for (const phone of w.rng.shuffle(w.phones)) w.sim.after(w.rng.int(300), () => phone.session.send('tap', {}));
    await w.idle(5000);
    w.hub.applyWrite = hubWrite;
    const shown = w.pub.check.order.taps;
    assert.equal(shown.length, 17);
    assert.deepEqual(shown.map((t) => t.id), arrivals, '공용 화면의 순서가 서버에 닿은 순서와 다릅니다');
    assert.deepEqual(shown.map((t) => t.ms), shown.map((t) => t.ms).slice().sort((a, b) => a - b));
    w.phones[3].session.send('tap', {});                                  // 두 번 누르면 거절
    await w.idle(2000);
    assert.equal(w.phones[3].session.lastAck.ok, false);
  }
  w.cmd('check.close');
  await w.idle(1000);
  assert.equal(w.s.phase, 'lobby');
  assert.deepEqual(w.mismatches(), []);
});

test('점검: 소리·진동 점검은 폰마다 보낸 결과가 공용 화면에 모이고, 다시 시작하면 비워진다', async () => {
  const w = await openEvening(203, 5);
  const [a, b, c, d] = w.phones;
  assert.equal(w.pub.sensed, false);
  a.session.send('sense', { s: true, v: true, w: true });                 // 대기실에서는 받지 않는다
  await w.idle(2000);
  assert.deepEqual([a.session.lastAck.ok, a.session.lastAck.msg], [false, '소리·진동 점검 중이 아닙니다']);
  w.cmd('check.open');
  await w.idle(1000);
  assert.equal(w.pub.check.sense, null);
  a.session.send('sense', { s: true, v: true, w: true });                 // 점검 화면이어도 시작 전에는 받지 않는다
  await w.idle(2000);
  assert.equal(a.session.lastAck.ok, false);
  assert.equal(w.cmd('check.sense').ok, true);
  await w.idle(1000);
  assert.deepEqual(w.pub.check.sense, { n: 1, got: {} });
  assert.equal(w.pub.sensed, true);
  a.session.send('sense', { s: true, v: true, w: true });                 // 안드로이드 폰: 소리와 진동 모두 됨
  b.session.send('sense', { s: true, v: null, w: true });                 // 아이폰: 진동 기능이 없다
  c.session.send('sense', { s: false, v: false, w: false });              // 둘 다 안 되고 화면 꺼짐 방지도 안 걸림
  d.session.send('sense', { s: 'yes', v: 'maybe' });                      // 엉뚱한 값은 참/거짓과 "없음"으로 정리된다
  await w.idle(3000);
  assert.deepEqual(w.pub.check.sense.got, {
    [a.uid]: { s: true, v: true, w: true }, [b.uid]: { s: true, v: null, w: true },
    [c.uid]: { s: false, v: false, w: false }, [d.uid]: { s: true, v: null, w: false },
  });
  c.session.send('sense', { s: true, v: false, w: true });                // 볼륨을 올린 뒤 다시 보내면 바뀐다
  await w.idle(2000);
  assert.deepEqual(w.pub.check.sense.got[c.uid], { s: true, v: false, w: true });
  assert.deepEqual(w.mismatches(), []);
  assert.equal(w.cmd('check.sense').ok, true);                            // 처음부터 다시
  await w.idle(1000);
  assert.deepEqual(w.pub.check.sense, { n: 2, got: {} });
  w.cmd('check.close');
  await w.idle(1000);
  assert.equal(w.pub.sensed, true, '한 번 점검한 방은 대기실 안내가 꺼진다');
  assert.equal(w.cmd('check.sense').ok, false, '대기실에서는 시작할 수 없다');
});

// ───────────────────────── 순서와 마감 ─────────────────────────
test('규칙 안내: 참가자가 폰에서 준비하면 명단에 모이고, 설명을 다 읽은 뒤 과반이 준비되면 게임이 시작된다', async () => {
  const w = await openEvening(131, 5);
  const ids = w.pub.roster.map((r) => r.id);
  const picked = ids.slice(0, 4);                                    // 4명 게임, 5번째 사람은 관전
  assert.equal(w.cmd('setup.open').ok, true);
  assert.equal(w.cmd('setup.game', { id: 'heavy13' }).ok, true);
  w.cmd('setup.none');
  for (const uid of picked) w.cmd('setup.toggle', { uid });
  assert.equal((await w.readyCommand('setup.rules')).ok, true);
  await w.idle(1000);
  // g = 이 안내 묶음의 번호(다시 읽기에도 그대로). 폰은 준비를 보낼 때 g를 같이 보내고, 엔진은 다른 g의 준비를 받지 않는다
  assert.deepEqual(w.pub.rules, { n: 1, g: 1, read: false, ok: [] });
  const phone = (uid) => w.phones.find((p) => p.uid === uid).session;
  // 관전하는 사람은 준비할 수 없다
  phone(ids[4]).send('rulesOk', { on: true });
  await w.idle(1500);
  assert.deepEqual([phone(ids[4]).lastAck.ok, phone(ids[4]).lastAck.msg], [false, '이번 게임 참가자가 아닙니다']);
  // 설명을 읽는 동안에는 3명(과반)이 준비해도 시작하지 않는다
  for (const uid of picked.slice(0, 3)) phone(uid).send('rulesOk', { on: true });
  await w.idle(1500);
  assert.equal(w.s.phase, 'rules');
  assert.deepEqual(w.pub.rules.ok, picked.slice(0, 3));
  assert.equal(phone(picked[0]).pub.rules.ok.length, 3, '폰에도 준비한 사람이 보인다');
  // 한 사람이 취소해서 2명(절반)이 된 뒤 설명이 끝나면 아직 시작하지 않는다
  phone(picked[2]).send('rulesOk', { on: false });
  await w.idle(1500);
  assert.equal(w.cmd('rules.read', { n: 0 }).ok, false, '지난 안내의 끝 알림은 받지 않는다');
  assert.equal(w.cmd('rules.read', { n: 1 }).ok, true);
  assert.deepEqual([w.s.phase, w.pub.rules.read, w.pub.rules.ok.length], ['rules', true, 2]);
  // 다시 읽기를 누르면 다 읽을 때까지 다시 기다린다
  assert.equal(w.cmd('rules.reread').ok, true);
  assert.deepEqual([w.pub.rules.n, w.pub.rules.read], [2, false]);
  phone(picked[2]).send('rulesOk', { on: true });
  await w.idle(1500);
  assert.equal(w.s.phase, 'rules');
  assert.equal(w.cmd('rules.read', { n: 2 }).ok, true);           // 설명이 끝났고 3/4명이 준비 → 바로 시작
  assert.equal(w.s.phase, 'play');
  assert.deepEqual(w.pub.game.players, picked);
  assert.equal(w.pub.rules, null);
  await w.idle(1500);
  assert.equal(phone(picked[3]).pub.phase, 'play');
  w.cmd('game.abort');
  // 설명이 먼저 끝나 있으면 과반이 되는 순간(폰의 입력)에 시작한다. 뒤로 가면 준비가 지워진다
  w.cmd('setup.open'); w.cmd('setup.game', { id: 'heavy13' }); w.cmd('setup.none');
  for (const uid of picked) w.cmd('setup.toggle', { uid });
  await w.readyCommand('setup.rules');
  for (const uid of picked.slice(0, 2)) phone(uid).send('rulesOk', { on: true });
  await w.idle(1500);
  assert.equal(w.cmd('rules.back').ok, true);
  assert.equal((await w.readyCommand('setup.rules')).ok, true);
  // 안내 번호는 방 안에서 줄지 않는다(12.18-2): 처음 안내 1, 다시 읽기 2, 두 번째 안내 3, 뒤로 갔다 다시 들어온 지금 4.
  // 예전에는 다시 들어오면 1로 돌아가서, 늦게 닿은 지난 안내의 준비·끝 알림이 새 안내에 섞일 수 있었다
  assert.deepEqual(w.pub.rules, { n: 4, g: 4, read: false, ok: [] }, '다시 들어오면 준비를 처음부터 받는다');
  assert.equal(w.cmd('rules.read', { n: 3 }).ok, false, '뒤로 가기 전 안내의 끝 알림은 받지 않는다');
  assert.equal(w.cmd('rules.read', { n: 4 }).ok, true);
  for (const uid of picked.slice(0, 2)) phone(uid).send('rulesOk', { on: true });
  await w.idle(1500);
  assert.equal(w.s.phase, 'rules');
  phone(picked[3]).send('rulesOk', { on: true });
  await w.idle(1500);
  assert.equal(w.s.phase, 'play');
  assert.equal(phone(picked[3]).lastAck.msg, '준비한 사람이 과반이 되어 게임을 시작합니다');
  // 공용 화면의 "지금 시작"은 준비와 상관없이 바로 시작한다
  w.cmd('game.abort');
  w.cmd('setup.open'); w.cmd('setup.game', { id: 'heavy13' }); w.cmd('setup.none');
  for (const uid of picked) w.cmd('setup.toggle', { uid });
  await w.readyCommand('setup.rules');
  assert.equal(w.cmd('rules.start').ok, true);
  assert.equal(w.s.phase, 'play');
  await w.idle(1500);
  assert.deepEqual(w.mismatches(), []);
});

test('제출 순서: 늦게 닿은 입력이 서버 시각으로는 더 이르면 그쪽이 득점한다', async () => {
  const w = await openEvening(303, 3);
  const uids = w.pub.roster.map((r) => r.id);
  await startGame(w, 'square-count', uids);
  await w.idle(4000);                                                     // 첫 문제 앞 카운트다운 3초
  const view = w.pub.game.view;
  const n = solve(view.q.grid, view.q.target).length;
  const gid = w.s.game.gid;
  const t = w.hostConn.serverNow();
  const entry = (uid, at) => ({ uid, type: 'g', at, j: JSON.stringify({ gid, inputNo: w.s.game.inputNo, a: { t: 'answer', q: 0, n } }) });
  // 공용 화면에는 B의 입력이 먼저 닿지만, 서버 시각은 A가 40ms 이르다
  w.engine.onInbox('k-b', entry(uids[1], t + 40));
  w.sim.after(150, () => w.engine.onInbox('k-a', entry(uids[0], t)));
  await w.idle(3000);
  assert.equal(w.s.game.st.last.by, uids[0]);
  assert.equal(w.s.game.st.score.u1, 1);
  assert.equal(w.s.game.st.score.u2, 0);
});

test('마감 경계: 마감 5ms 전에 서버에 닿은 수는 인정되고, 마감 뒤에 닿은 수는 시간패가 된다', async () => {
  for (const late of [false, true]) {
    const w = new World({ seed: 404, latency: [40, 40], hostLatency: [200, 200], skewMs: 9000 });
    await w.openRoom();
    await w.addPhone('가'); await w.addPhone('나');
    await w.idle(2000);
    await startGame(w, 'twelve-janggi', ['U01', 'U02']);
    await w.idle(1000);
    const st = w.s.game.st;
    const mover = w.phone(st.pids[st.turn]);
    const deadline = st.deadline;
    const pv = mover.session.pub.game.view;
    const move = BOTS['twelve-janggi'](pv, mover.session.priv.view, mover.uid, w.rng);
    // 폰에서 서버까지 40ms. 마감 5ms 전(또는 5ms 후)에 닿도록 보낸다.
    w.sim.at(deadline - 40 + (late ? 5 : -5), () => mover.session.sendGame(move));
    await w.sim.run(deadline + 5000);
    if (late) {
      assert.equal(w.s.phase, 'result');
      assert.equal(w.s.game.st.why, 'time');
      assert.equal(w.s.result.res.eliminated[0], mover.uid);
    } else {
      assert.equal(w.s.phase, 'play');
      assert.equal(w.s.game.st.moves, 1, '마감 전에 닿은 수가 인정되어야 합니다');
    }
  }
});

test('공용 화면 통신이 끊긴 동안에는 마감을 처리하지 않고, 돌아온 뒤 서버 시각 순서로 처리한다', async () => {
  const w = new World({ seed: 505, latency: [30, 60], hostLatency: [20, 40] });
  await w.openRoom();
  await w.addPhone('가'); await w.addPhone('나');
  await w.idle(2000);
  await startGame(w, 'twelve-janggi', ['U01', 'U02']);
  await w.idle(1000);
  const st = w.s.game.st;
  const mover = w.phone(st.pids[st.turn]);
  const move = BOTS['twelve-janggi'](mover.session.pub.game.view, mover.session.priv.view, mover.uid, w.rng);
  w.hostConn.setOffline(true);                                            // 공용 화면 와이파이가 끊김
  w.sim.at(st.deadline - 20000, () => mover.session.sendGame(move));      // 그 사이 참가자는 제때 수를 뒀다
  await w.sim.run(st.deadline + 30000);
  assert.equal(w.s.game.st.moves, 0);
  assert.equal(w.s.phase, 'play', '끊긴 동안 시간패를 선언하면 안 됩니다');
  w.hostConn.setOffline(false);
  await w.idle(4000);
  assert.equal(w.s.game.st.moves, 1, '제때 둔 수가 인정되어야 합니다');
  assert.equal(w.s.phase, 'play');
});

// ───────────────────────── 복구와 중복 ─────────────────────────
test('공용 화면이 어느 순간에 꺼졌다 켜져도 입력은 한 번씩만 처리된다', async () => {
  let totalReloads = 0;
  for (let seed = 1; seed <= 6; seed++) {
    const w = await openEvening(600 + seed, 6);
    const uids = w.pub.roster.map((r) => r.id);
    await startGame(w, 'heavy13', uids);
    let reloads = 0;
    while (w.s.phase === 'play') {
      await w.sim.advance(40 + w.rng.int(260));                           // 처리 직후, 기록 전송 도중 등 아무 때나 끈다
      if (w.rng.next() < 0.2) { reloads++; await w.bootHost({ freshConn: true }); }
      for (const uid of uids) {
        const s = w.phone(uid).session;
        if (!s.pub || !s.pub.game || s.pub.phase !== 'play' || w.rng.next() < 0.6) continue;
        const a = BOTS.heavy13(s.pub.game.view, s.priv && s.priv.view, uid, w.rng);
        if (a) s.sendGame(a);
      }
    }
    await w.idle(20000);
    totalReloads += reloads;
    assert.deepEqual(w.mismatches(), []);
    assert.equal(w.inboxSize(), 0);
    assert.equal(JSON.stringify(replay(w.journal)), JSON.stringify(w.s.game.st));
    assert.equal(w.s.game.st.round, 14);
    const keys = w.journal.filter((e) => e.k === 'a' && e.key).map((e) => e.key);
    assert.equal(new Set(keys).size, keys.length, '같은 입력이 두 번 처리됐습니다');
  }
  assert.ok(totalReloads >= 30, `재시작이 충분히 일어나지 않았습니다 (${totalReloads}회)`);
  console.log(`      공용 화면 재시작 ${totalReloads}회`);
});

test('폰이 확인을 못 받고 다시 보낸 입력은 한 번만 처리된다', async () => {
  const w = new World({ seed: 707, latency: [100, 100], hostLatency: [10, 10] });
  await w.openRoom();
  await w.addPhone('가'); await w.addPhone('나'); await w.addPhone('다');
  await w.idle(2000);
  await startGame(w, 'square-count', ['U01', 'U02', 'U03']);
  await w.idle(4000);                                                     // 첫 문제 앞 카운트다운 3초
  const phone = w.phone('U01');
  const view = phone.session.pub.game.view;
  const wrong = solve(view.q.grid, view.q.target).length + 1;
  phone.session.sendGame({ t: 'answer', q: 0, n: wrong });               // 100ms 뒤 서버 도착, 200ms 뒤 확인 도착 예정
  await w.sim.advance(150);
  phone.conn.setOffline(true);                                            // 확인을 받기 전에 끊김 → 다시 붙으면 재전송
  await w.sim.advance(3000);
  assert.equal(w.inboxSize(), 0);                                         // 공용 화면은 이미 처리하고 지웠다
  phone.conn.setOffline(false);
  await w.idle(5000);
  assert.equal(phone.conn.stats.resent, 1);
  const answers = w.journal.filter((e) => e.k === 'a' && e.uid === 'U01');
  assert.equal(answers.length, 1, '재전송된 입력이 다시 처리됐습니다');
  assert.equal(w.inboxSize(), 0);
  assert.equal(phone.session.lastAck.ok, true);
  assert.deepEqual(w.mismatches(), []);
});

test('자리 비움과 그만하기: 공용 화면이 끊긴 폰을 알리면 네모 세기는 그 사람을 기다리지 않고, 폰의 "이 게임 그만하기"와 공용 화면의 "참가자 빼기"도 같다. 다른 게임은 받지 않는다', async () => {
  const w = new World({ seed: 1211, latency: [50, 50], hostLatency: [10, 10] });
  await w.openRoom();
  for (const name of ['가', '나', '다', '라']) await w.addPhone(name);
  await w.idle(2000);
  assert.equal(w.cmd('game.away', { uid: 'U04', on: true }).ok, false, '게임 중이 아니면 받지 않는다');
  await startGame(w, 'square-count', ['U01', 'U02', 'U03', 'U04']);
  await w.idle(4000);                                                     // 첫 문제 앞 카운트다운 3초
  const view = () => w.phone('U01').session.pub.game.view;
  const wrongBy = (uid) => { const v = view(); w.phone(uid).session.sendGame({ t: 'answer', q: v.qNo - 1, n: solve(v.q.grid, v.q.target).length + 1 }); };
  // 넷째의 폰이 꺼졌다 → 공용 화면이 알린다. 참가자 목록에 표시되고, 남은 셋이 틀리면 5분을 기다리지 않고 닫힌다
  w.phone('U04').conn.setOffline(true);
  await w.idle(1000);
  assert.equal(w.pub.wait, null);
  assert.equal(w.pub.game.waitUsed, true);
  const deadline = w.s.game.st.q.deadline;
  await w.idle(20000); // 공용 화면의 watchAway와 같은 순서로 알린다.
  assert.equal(w.s.game.st.q.deadline, deadline);
  assert.equal(w.cmd('game.away', { uid: 'U04', on: true }).ok, true);
  await w.idle(600);
  assert.equal(w.s.paused, null);
  assert.equal(w.journal.filter((e) => e.k === 'a' && e.a.t === 'away').length, 1);
  assert.equal(w.cmd('game.away', { uid: 'U99', on: true }).ok, false, '참가자가 아닌 사람');
  await w.idle(500);
  assert.deepEqual(view().units.map((u) => u.away), [false, false, false, true]);
  wrongBy('U01'); wrongBy('U02'); await w.idle(1000);
  assert.equal(view().phase, 'q');
  wrongBy('U03'); await w.idle(1000);
  assert.deepEqual([view().phase, view().last.why, view().readyOf], ['gap', 'allwrong', 3]);
  // 폰이 다시 붙으면 공용 화면이 풀어 준다
  w.phone('U04').conn.setOffline(false);
  assert.equal(w.cmd('game.away', { uid: 'U04', on: false }).ok, true);
  await w.idle(500);
  assert.deepEqual(view().units.map((u) => u.away), [false, false, false, false]);
  // 셋째가 폰에서 그만둔다 → 본인 화면과 목록에 표시되고, 풀이 화면에서 기다리는 사람이 셋이 된다
  w.phone('U03').session.sendGame({ t: 'quit' });
  await w.idle(1000);
  assert.equal(w.phone('U03').session.priv.view.quit, true);
  assert.deepEqual([view().units.map((u) => u.quit), view().readyOf], [[false, false, true, false], 3]);
  // 참가자는 남을 자리 비움으로 만들 수 없다
  w.phone('U01').session.sendGame({ t: 'away', pid: 'U02', on: true });
  await w.idle(1000);
  assert.deepEqual([w.phone('U01').session.lastAck.ok, view().units[1].away], [false, false]);
  // 공용 화면에서 넷째를 뺀다 → 넷째의 폰에 빠진 것으로 보이고, 방의 명단에는 그대로 남는다. 참가자가 아닌 사람과 이미 빠진 사람은 뺄 수 없다
  assert.equal(w.cmd('game.drop', { uid: 'U99' }).error, '이 게임의 참가자가 아닙니다');
  assert.equal(w.cmd('game.drop', { uid: 'U04' }).ok, true);
  assert.equal(w.cmd('game.drop', { uid: 'U04' }).error, '이미 빠진 사람입니다');
  await w.idle(1000);
  assert.equal(w.phone('U04').session.priv.view.quit, true);
  assert.deepEqual([view().units.map((u) => u.quit), view().readyOf], [[false, false, true, true], 2]);
  assert.ok(w.s.roster.U04, '방의 명단에서는 빠지지 않는다');
  assert.deepEqual(w.mismatches(), []);
  assert.deepEqual(replay(w.journal), w.s.game.st, '기록을 처음부터 다시 적용해도 같은 상태가 된다');
  // 다른 게임은 자리 비움을 받지 않는다(상태도 그대로다)
  w.cmd('game.abort');
  await startGame(w, 'black-white', ['U01', 'U02']);
  const before = JSON.stringify(w.s.game.st);
  assert.equal(w.cmd('game.away', { uid: 'U02', on: true }).error, '자리 비움을 받지 않는 게임입니다');
  assert.equal(w.cmd('game.drop', { uid: 'U02' }).error, '도중에 참가자를 뺄 수 없는 게임입니다');
  assert.equal(JSON.stringify(w.s.game.st), before);
});

test('같은 방의 공용 화면을 두 번 열면 먼저 열린 쪽이 물러난다', async () => {
  const w = await openEvening(808, 3);
  const first = w.engine;
  const conn2 = new MemoryConn({ hub: w.hub, sim: w.sim, uid: 'HOSTUID', latency: () => 20, rnd: w.rng.next });
  const second = new HostEngine({ conn: conn2, code: w.code, games: GAMES, cfg: w.cfg, sched: w.sched });
  await drive(w.sim, second.start());
  await w.idle(1000);
  assert.equal(first.yielded, true);
  assert.equal(first.command('setup.open').ok, false);
  assert.equal(second.command('setup.open').ok, true);
  assert.deepEqual(second.s.roster, first.s.roster);
  // 호스트가 아닌 사람은 공용 화면을 열 수 없다
  const fake = new HostEngine({ conn: w.phones[0].conn, code: w.code, games: GAMES, cfg: w.cfg, sched: w.sched });
  await assert.rejects(drive(w.sim, fake.start()), /PERMISSION_DENIED/);
});

test('일시정지: 멈춘 동안 마감이 흐르지 않고 입력도 받지 않는다', async () => {
  const w = await openEvening(909, 2);
  await startGame(w, 'twelve-janggi', ['U01', 'U02']);
  await w.idle(1000);
  const st = w.s.game.st;
  const mover = w.phone(st.pids[st.turn]);
  const before = st.deadline;
  assert.equal(w.cmd('game.pause').ok, true);
  await w.idle(5000);
  mover.session.sendGame(BOTS['twelve-janggi'](mover.session.pub.game.view, mover.session.priv.view, mover.uid, w.rng));
  await w.idle(200000);                                                   // 90초가 훌쩍 지나도
  assert.equal(w.s.phase, 'play');
  assert.equal(mover.session.lastAck.msg, '일시정지 중입니다');
  assert.equal(w.cmd('game.resume').ok, true);
  assert.ok(w.s.game.st.deadline - before >= 205000 - 1000);
  await w.idle(2000);
  mover.session.sendGame(BOTS['twelve-janggi'](mover.session.pub.game.view, mover.session.priv.view, mover.uid, w.rng));
  await w.idle(3000);
  assert.equal(w.s.game.st.moves, 1);
  assert.equal(w.cmd('game.abort').ok, true);
  assert.equal(w.s.phase, 'lobby');
});

test('규칙: 참가자는 공개 정보를 고치거나 남의 이름으로 입력하거나 서버 시각을 속일 수 없다', async () => {
  const w = await openEvening(111, 3);
  const conn = w.phones[0].conn;
  const denied = (p) => assert.rejects(drive(w.sim, p), /PERMISSION_DENIED/);
  await denied(conn.set(P.pub(w.code), { v: 1, j: '{}' }));
  await denied(conn.set(`${P.inbox(w.code)}/x1`, { uid: 'U02', type: 'tap', at: SERVER_TS }));        // 남의 이름
  await denied(conn.set(`${P.inbox(w.code)}/x2`, { uid: 'U01', type: 'tap', at: w.sim.now - 60000 })); // 과거 시각
  await denied(conn.set(`${P.inbox(w.code)}/x3`, { uid: 'U01', type: 'tap', at: w.sim.now + 60000 })); // 미래 시각
  await denied(conn.set(P.meta(w.code), { hostUid: 'U01', createdAt: SERVER_TS }));                   // 방 가로채기
  await denied(conn.set(`${P.players(w.code)}/U02`, { name: '사칭' }));
  await denied(conn.set(P.priv(w.code, 'U01'), { v: 9, j: '{}' }));
  await denied(conn.get(P.inbox(w.code)));
  w.hostConn.setOffline(true);                                                                        // 공용 화면이 처리해 지우기 전의 입력으로 확인한다
  await drive(w.sim, conn.set(`${P.inbox(w.code)}/x4`, { uid: 'U01', type: 'ready', at: SERVER_TS, j: '{"on":true}' }));   // 정상 입력
  await denied(conn.set(`${P.inbox(w.code)}/x4`, { uid: 'U01', type: 'ready', at: SERVER_TS, j: '{"on":false}' }));       // 이미 쓴 입력 고치기
  await denied(conn.set(`${P.inbox(w.code)}/x4`, null));                                              // 지우기
  await denied(conn.set(`${P.players('NOROOM')}/U01`, { name: '유령' }));                              // 없는 방에 쓰기
  w.hostConn.setOffline(false);
  await w.idle(4000);
  assert.equal(w.pub.roster[0].ready, true);
});
