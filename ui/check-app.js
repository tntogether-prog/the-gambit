// 연결 점검 화면. 실제 서버(Firebase 또는 로컬 시험 서버)에 붙어서
// 로그인, 읽기·쓰기, 접근 규칙, 끊김 감지가 설계대로 동작하는지 차례로 확인한다.
// 게임 진행에는 쓰이지 않는다. 점검용 방을 하나 만들었다가 끝나면 지운다.
// 한 브라우저 안에서 "공용 화면 역할"과 "참가자 역할" 두 접속자를 따로 만들어 서로 확인한다.
// 잠금(2026-12-12): 공용 화면 역할은 이 기기가 받은 허락으로 움직이고, 참가자 역할은 허락받지 않은 기기 노릇을 한다.
// 그래서 이 점검은 공용 화면으로 허락받은 기기에서 돌려야 끝까지 간다.

import { CONFIG } from '../config.js';
import { connect, transportName } from '../core/transport.js';
import { P, L, pack, unpack, readGrant, isDenied } from '../core/room.js';
import { SERVER_TS, randomCode, esc } from '../core/util.js';
import { leftText } from './dom.js';

const app = document.getElementById('app');
const steps = [];
let running = false;
let finished = false;
let startedAt = null;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** 통과도 실패도 아닌 것(앞 단계 때문에 확인할 수 없는 것). 건너뜀으로 적는다. */
const skip = (note) => Object.assign(new Error(note), { skip: true });
/** 실패지만 뒤 단계는 이어서 확인할 수 있는 것. */
const soft = (note) => Object.assign(new Error(note), { soft: true });
const NO_LOCK = '서버에 새 규칙(잠금)이 게시되어 있지 않습니다. 저장소의 rules/database.rules.json을 Firebase 콘솔 → Realtime Database → 규칙에 붙여 넣고 게시해 주세요.';

/** 오래 걸리면 멈춘 것으로 본다. */
function within(promise, ms, what) {
  let timer;
  return Promise.race([
    promise,
    new Promise((_, reject) => { timer = setTimeout(() => reject(new Error(`${what}: ${Math.round(ms / 1000)}초 안에 응답이 없습니다`)), ms); }),
  ]).finally(() => clearTimeout(timer));
}

async function waitFor(test, ms, what) {
  const t0 = Date.now();
  while (!test()) {
    if (Date.now() - t0 > ms) throw new Error(`${what}: ${Math.round(ms / 1000)}초 안에 확인되지 않았습니다`);
    await sleep(100);
  }
  return Date.now() - t0;
}

/** 거절되어야 정상인 동작. 받아들여지면 실패다. */
async function mustDeny(promise, what) {
  try { await within(promise, 12000, what); } catch (err) {
    if (isDenied(err)) return;
    throw err;
  }
  throw new Error(`${what}: 거절되어야 하는데 받아들여졌습니다`);
}

/** 오류를 사람이 읽을 말로 바꾼다. 원래 오류 문구는 뒤에 그대로 붙인다. */
function explain(err) {
  const code = String((err && err.code) || '');
  const raw = String((err && err.message) || err);
  let hint = '';
  if (/operation-not-allowed|admin-restricted-operation/.test(code)) hint = '익명 로그인이 꺼져 있습니다. Firebase 콘솔 → Authentication → 로그인 방법 → 익명을 켜 주세요.';
  else if (/unauthorized-domain/.test(code)) hint = '이 사이트 주소가 허용 목록에 없습니다. Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 이 주소를 추가해 주세요.';
  else if (/too-many-requests/.test(code)) hint = '같은 인터넷 주소에서 새 로그인이 너무 많았습니다. 한 시간쯤 뒤에 다시 해 주세요.';
  else if (/api-key|invalid-api-key/.test(code)) hint = '설정값(apiKey)이 맞지 않습니다.';
  else if (/network-request-failed/.test(code)) hint = '인터넷 연결을 확인해 주세요.';
  else if (isDenied(err)) hint = '서버가 거절했습니다. 보안 규칙이 게시되지 않았거나(Firebase의 처음 상태 그대로) 내용이 다릅니다.';
  if (err && (err.skip || err.soft)) return raw;
  return hint ? `${hint} [${code || raw}]` : (code ? `${raw} [${code}]` : raw);
}

function render() {
  const mark = { wait: '·', run: '…', ok: '✓', fail: '✗', skip: '–' };
  const done = steps.filter((s) => s.state === 'ok').length;
  const failed = steps.filter((s) => s.state === 'fail');
  let head;
  if (!startedAt) head = '<p class="hint">서버에 실제로 붙어서 로그인과 읽기·쓰기 규칙, 잠금을 확인합니다. 20초쯤 걸립니다. 코드를 넣어 공용 화면으로 쓰고 있는 기기에서 돌려 주세요.</p>';
  else if (!finished) head = `<p class="hint">점검 중… (${done}/${steps.length})</p>`;
  else if (failed.length === 0 && done === steps.length) head = `<div class="panel hot"><b>전부 통과했습니다 (${done}/${steps.length})</b><span class="hint">이 화면을 캡처해 두면 됩니다.</span></div>`;
  else if (failed.length === 0) head = `<div class="panel bad"><b>확인하지 못한 단계가 있습니다</b><span>이 화면을 캡처해서 보내 주세요.</span></div>`;
  else head = `<div class="panel bad"><b>${failed.length}개가 통과하지 못했습니다</b><span>이 화면을 캡처해서 보내 주세요.</span></div>`;
  const list = steps.map((s) => `<li class="${s.state}"><span class="mark">${mark[s.state]}</span><span>${esc(s.label)}</span>${s.note ? `<span class="note">${esc(s.note)}</span>` : ''}</li>`).join('');
  const info = `연결: ${esc(transportName(CONFIG))} · 프로젝트: ${esc((CONFIG.firebase || {}).projectId || '-')} · 주소: ${esc(location.origin + location.pathname)} · ${esc(new Date().toLocaleString('ko-KR'))}<br>${esc(navigator.userAgent)}`;
  app.innerHTML = `<main class="check"><h1>연결 점검</h1>${head}
    <button class="btn primary wide" id="go" ${running ? 'disabled' : ''}>${startedAt ? (running ? '점검 중…' : '다시 점검') : '점검 시작'}</button>
    <ul class="check-list">${list}</ul><p class="check-info">${info}</p></main>`;
  document.getElementById('go').onclick = () => { if (!running) run(); };
}

async function run() {
  running = true; finished = false; startedAt = Date.now();
  steps.length = 0;
  const plan = [];
  // loose: 통과하지 못해도 뒤 단계를 이어서 확인한다(방을 만들기 전의 잠금 확인)
  const add = (label, fn, { loose = false } = {}) => { const s = { label, state: 'wait', note: '' }; steps.push(s); plan.push({ s, fn, loose }); };

  const ctx = { a: null, b: null, uidA: null, uidB: null, code: null, key: null, offs: [], grant: null, open: false };

  add('앱 파일과 서버 연결부 불러오기', async () => {
    ctx.a = await connect(CONFIG);
    ctx.b = await connect(CONFIG, { name: 'gambit-check' });
    return transportName(CONFIG);
  });
  add('익명 로그인 (공용 화면 역할)', async () => { ctx.uidA = await within(ctx.a.signIn(), 20000, '로그인'); return `식별값 …${ctx.uidA.slice(-6)}`; });
  add('익명 로그인 (참가자 역할)', async () => {
    ctx.uidB = await within(ctx.b.signIn(), 20000, '로그인');
    if (ctx.uidB === ctx.uidA) throw new Error('두 접속자의 식별값이 같습니다');
    return `식별값 …${ctx.uidB.slice(-6)}`;
  });
  add('데이터베이스 연결', async () => {
    let on = false;
    ctx.offs.push(ctx.a.onConnection((v) => { on = v; }));
    const ms = await waitFor(() => on, 15000, '연결');
    return `${(ms / 1000).toFixed(1)}초`;
  });
  add('서버 시계와 이 기기 시계의 차이', async () => {
    await sleep(600);
    const diff = Math.round(ctx.a.serverNow() - Date.now());
    return `${diff >= 0 ? '+' : ''}${diff}ms (게임은 서버 시계를 기준으로 합니다)`;
  });
  add('이 기기를 공용 화면으로 쓸 수 있는지', async () => {
    ctx.grant = await within(readGrant(ctx.a), 12000, '읽기');
    if (ctx.grant.state === 'legacy') throw soft(NO_LOCK);
    if (ctx.grant.state === 'none') { ctx.stop = true; throw new Error('이 기기는 공용 화면으로 쓸 수 없습니다(코드를 넣지 않았거나 사용 기간이 끝남). 관리자 화면에서 일회용 코드를 만들어 첫 화면에 넣은 뒤 다시 점검해 주세요.'); }
    ctx.open = ctx.grant.until > Date.now() + 3650 * 86400000;
    return ctx.open ? '잠금 없이 도는 시험 서버입니다(누구나 공용 화면으로 쓸 수 있습니다)' : `사용 기간 ${leftText(ctx.grant.until - ctx.a.serverNow())} 남음`;
  });
  add('코드를 넣지 않은 기기는 방을 만들 수 없음', async () => {
    if (ctx.grant.state === 'legacy') throw skip('새 규칙이 게시되지 않아 확인하지 않았습니다');
    if (ctx.open) return '잠금 없이 도는 시험 서버라 확인하지 않음';
    const junk = randomCode(CONFIG.room.codeLen);
    try { await within(ctx.b.set(P.meta(junk), { hostUid: ctx.uidB, createdAt: SERVER_TS }), 12000, '방 만들기'); } catch (err) {
      if (isDenied(err)) return '';
      throw soft(explain(err));
    }
    try { await within(ctx.b.set(P.room(junk), null), 8000, '지우기'); } catch { /* 무시 */ }
    throw soft('코드를 넣지 않은 기기가 방을 만들 수 있었습니다. 서버 규칙이 저장소의 rules/database.rules.json과 같은지 확인해 주세요.');
  });
  add('코드를 넣지 않은 기기는 스스로 사용 기간을 만들 수 없음', async () => {
    if (ctx.grant.state === 'legacy') throw skip('새 규칙이 게시되지 않아 확인하지 않았습니다');
    const fake = '0'.repeat(CONFIG.lock.codeLen);                  // 코드에 쓰지 않는 글자라 실제 코드와 겹치지 않는다
    await mustDeny(ctx.b.set(`${L.code(fake)}/used`, { by: ctx.uidB, at: SERVER_TS }), '없는 코드 차지하기');
    await mustDeny(ctx.b.set(L.code(fake), { exp: ctx.b.serverNow() + 60000 }), '코드 만들기');
    await mustDeny(ctx.b.set(L.host(ctx.uidB), { code: fake, until: ctx.b.serverNow() + 60000 }), '사용 기간 기록 쓰기');
    await mustDeny(ctx.b.set(L.admin(ctx.uidB), true), '관리자 등록');
    return '';
  }, { loose: true });
  add('남의 사용 기간 기록과 코드 목록은 읽을 수 없음', async () => {
    if (ctx.grant.state === 'legacy') throw skip('새 규칙이 게시되지 않아 확인하지 않았습니다');
    await mustDeny(ctx.b.get(L.host(ctx.uidA)), '남의 사용 기간 기록 읽기');
    await mustDeny(ctx.b.get(L.hosts), '사용 기간 목록 읽기');
    await mustDeny(ctx.b.get(L.codes), '코드 목록 읽기');
    await mustDeny(ctx.b.get(L.admin(ctx.uidA)), '남의 관리자 등록 읽기');
    return '';
  }, { loose: true });
  add('방 만들기 (공용 화면)', async () => {
    let last = null;
    for (let i = 0; i < 3; i++) {
      const code = randomCode(CONFIG.room.codeLen);
      try {
        await within(ctx.a.set(P.meta(code), { hostUid: ctx.uidA, createdAt: SERVER_TS }), 12000, '방 만들기');
        ctx.code = code;
        return `점검용 방 ${code}`;
      } catch (err) { last = err; if (!isDenied(err)) throw err; }
    }
    throw last;
  });
  add('사용 기간 기록에 지금 연 방 적기 (관리자 화면에 보이는 표시)', async () => {
    if (ctx.grant.state === 'legacy') throw skip('새 규칙이 게시되지 않아 확인하지 않았습니다');
    const path = `${L.host(ctx.uidA)}/room`;
    const before = await within(ctx.a.get(path), 12000, '읽기');
    await within(ctx.a.set(path, ctx.code), 12000, '쓰기');
    if ((await within(ctx.a.get(path), 12000, '읽기')) !== ctx.code) throw new Error('적은 내용이 읽히지 않습니다');
    await within(ctx.a.set(path, before), 12000, '되돌리기');   // 이 기기에서 열어 둔 공용 화면이 있으면 그 방 표시로 되돌린다
    await mustDeny(ctx.a.set(`${L.host(ctx.uidA)}/until`, ctx.a.serverNow() + 400 * 86400000), '사용 기간 마음대로 늘리기');
    return '';
  });
  add('방 정보 읽기 (참가자)', async () => {
    const meta = await within(ctx.b.get(P.meta(ctx.code)), 12000, '읽기');
    if (!meta || meta.hostUid !== ctx.uidA || typeof meta.createdAt !== 'number') throw new Error('방 정보가 기대와 다릅니다');
    return '';
  });
  add('공개 화면 내용: 공용 화면이 쓰고 참가자가 읽기', async () => {
    await within(ctx.a.set(P.pub(ctx.code), pack({ check: 1 }, 1)), 12000, '쓰기');
    const got = unpack(await within(ctx.b.get(P.pub(ctx.code)), 12000, '읽기'));
    if (!got || got.check !== 1) throw new Error('읽은 내용이 쓴 내용과 다릅니다');
    return '';
  });
  add('참가자는 공개 화면 내용을 고칠 수 없음', () => mustDeny(ctx.b.set(P.pub(ctx.code), pack({ hack: 1 }, 2)), '쓰기'));
  add('참가자 입장 등록', async () => {
    await within(ctx.b.set(`${P.players(ctx.code)}/${ctx.uidB}`, { name: '점검', joinedAt: SERVER_TS }), 12000, '등록');
    const all = await within(ctx.a.get(P.players(ctx.code)), 12000, '읽기');
    if (!all || !all[ctx.uidB] || all[ctx.uidB].name !== '점검') throw new Error('공용 화면에서 참가자가 보이지 않습니다');
    return '';
  });
  add('남의 자리로는 등록할 수 없음', () => mustDeny(ctx.b.set(`${P.players(ctx.code)}/${ctx.uidA}`, { name: '가짜', joinedAt: SERVER_TS }), '등록'));
  add('참가자 입력 보내기 → 공용 화면 도착 (서버 시각 도장)', async () => {
    const seen = new Map();
    ctx.offs.push(ctx.a.onChildAdded(P.inbox(ctx.code), (key, value) => seen.set(key, value)));
    const { key, done } = ctx.b.push(P.inbox(ctx.code), { uid: ctx.uidB, type: 'check', at: SERVER_TS, j: '{"n":1}' });
    await within(done, 12000, '보내기');
    const ms = await waitFor(() => seen.has(key) && typeof seen.get(key).at === 'number', 10000, '도착');
    ctx.key = key;
    const v = seen.get(key);
    if (v.uid !== ctx.uidB || v.type !== 'check') throw new Error('도착한 내용이 보낸 내용과 다릅니다');
    return `도착까지 ${ms}ms, 서버 시각 도장과 지금의 차이 ${Math.round(Math.abs(ctx.a.serverNow() - v.at))}ms`;
  });
  add('남의 이름으로는 입력을 보낼 수 없음', () => mustDeny(ctx.b.push(P.inbox(ctx.code), { uid: ctx.uidA, type: 'check', at: SERVER_TS, j: '{}' }).done, '보내기'));
  add('시각을 꾸민 입력은 보낼 수 없음', () => mustDeny(ctx.b.push(P.inbox(ctx.code), { uid: ctx.uidB, type: 'check', at: 1234567890123, j: '{}' }).done, '보내기'));
  add('참가자는 남의 입력을 읽을 수 없음', () => mustDeny(ctx.b.get(P.inbox(ctx.code)), '읽기'));
  add('비공개 내용: 본인만 읽을 수 있음', async () => {
    await within(ctx.a.set(P.priv(ctx.code, ctx.uidB), pack({ secret: 7 }, 1)), 12000, '쓰기');
    const mine = unpack(await within(ctx.b.get(P.priv(ctx.code, ctx.uidB)), 12000, '읽기'));
    if (!mine || mine.secret !== 7) throw new Error('자기 비공개 내용을 읽지 못했습니다');
    await mustDeny(ctx.b.get(P.priv(ctx.code, ctx.uidA)), '남의 비공개 내용 읽기');
    await mustDeny(ctx.b.get(P.room(ctx.code)), '방 전체 읽기');
    return '';
  });
  add('여러 곳을 한 번에 쓰기 (게임 진행 방식)', async () => {
    await within(ctx.a.update({
      [P.pub(ctx.code)]: pack({ check: 2 }, 2),
      [P.priv(ctx.code, ctx.uidB)]: pack({ secret: 8 }, 2),
      [`${P.inbox(ctx.code)}/${ctx.key}`]: null,
      [P.hostSnap(ctx.code)]: pack({ snap: 1 }, 1),
    }), 12000, '쓰기');
    const pub = unpack(await within(ctx.b.get(P.pub(ctx.code)), 12000, '읽기'));
    const priv = unpack(await within(ctx.b.get(P.priv(ctx.code, ctx.uidB)), 12000, '읽기'));
    const inbox = await within(ctx.a.get(P.inbox(ctx.code)), 12000, '읽기');
    if (!pub || pub.check !== 2 || !priv || priv.secret !== 8) throw new Error('한 번에 쓴 내용이 반영되지 않았습니다');
    if (inbox && inbox[ctx.key]) throw new Error('처리한 입력이 지워지지 않았습니다');
    return '';
  });
  add('접속 표시와 끊김 감지', async () => {
    const path = `${P.presence(ctx.code)}/${ctx.uidB}`;
    let seen = null;
    ctx.offs.push(ctx.a.onValue(path, (v) => { seen = v; }));
    await within(Promise.resolve(ctx.b.onDisconnectSet(`${path}/check`, null)), 12000, '끊김 예약');
    await within(ctx.b.set(`${path}/check`, { at: SERVER_TS }), 12000, '접속 표시');
    await waitFor(() => !!(seen && seen.check), 10000, '접속 표시 확인');
    ctx.b.setOffline(true);
    const ms = await waitFor(() => !(seen && seen.check), 30000, '끊김 감지');
    ctx.b.setOffline(false);
    let back = false;
    ctx.offs.push(ctx.b.onConnection((v) => { back = v; }));
    const ms2 = await waitFor(() => back, 20000, '다시 연결');
    return `끊김을 ${(ms / 1000).toFixed(1)}초 만에 알아챔, 다시 연결까지 ${(ms2 / 1000).toFixed(1)}초`;
  });
  add('점검용 방 지우기', async () => {
    for (const off of ctx.offs.splice(0)) { try { off(); } catch { /* 무시 */ } }
    await within(ctx.a.set(P.room(ctx.code), null), 12000, '지우기');
    const meta = await within(ctx.b.get(P.meta(ctx.code)), 12000, '읽기');
    if (meta) throw new Error('방이 지워지지 않았습니다');
    return '';
  });

  render();
  let broken = false;
  for (const { s, fn, loose } of plan) {
    if (broken) { s.state = 'skip'; s.note = '앞 단계가 통과하지 못해 건너뜀'; continue; }
    s.state = 'run'; render();
    try { s.note = (await fn()) || ''; s.state = 'ok'; } catch (err) {
      s.state = err && err.skip ? 'skip' : 'fail'; s.note = explain(err);
      // 로그인·연결·방 만들기가 안 되면 뒤 단계는 의미가 없다. 그 밖의 실패는 계속 진행해 나머지도 확인한다.
      // (방을 만들기 전의 잠금 확인은 실패해도 이어서 본다. 다만 이 기기에 허락이 없으면 방을 만들 수 없으니 멈춘다.)
      if (ctx.stop || !ctx.uidA || !ctx.uidB || (!ctx.code && !loose && !(err && (err.skip || err.soft)))) broken = true;
    }
    render();
  }
  // 도중에 멈췄더라도 점검용 방은 지우려고 시도한다.
  const last = steps[steps.length - 1];
  if (ctx.code && last.state !== 'ok') { try { await within(ctx.a.set(P.room(ctx.code), null), 8000, '지우기'); } catch { /* 무시 */ } }
  for (const off of ctx.offs.splice(0)) { try { off(); } catch { /* 무시 */ } }
  running = false; finished = true;
  window.__check = { ok: steps.every((s) => s.state === 'ok'), steps: steps.map((s) => ({ label: s.label, state: s.state, note: s.note })) };
  render();
}

render();
