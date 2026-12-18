// 연습 상대 화면. 혼자 시험할 때 쓴다.
// 이 창 하나가 폰 여러 대인 것처럼 방에 들어가서, 준비 표시와 시작 전 점검에 응답하고 게임에서는 사람과 비슷한 속도로 입력한다.
// 각 연습 상대는 참가자와 똑같은 길(익명 로그인 → 입장 → 입력함에 쓰기)로 붙으므로 공용 화면에서는 진짜 폰과 구별되지 않는다.
// 숨겨야 하는 정보(낸 숫자 등)는 이 화면에 보여 주지 않는다.

import { CONFIG } from '../config.js';
import { connect, transportName } from '../core/transport.js';
import { PlayerSession } from '../core/client.js';
import { PracticeBot, SPEEDS } from '../core/practice-bot.js';
import { makeRng } from '../core/rng.js';
import { normalizeCode } from '../core/util.js';
import { morph, esc, BUILD } from './dom.js';

const MAX = 19;
const app = document.getElementById('app');
const params = new URLSearchParams(location.search);
const ui = { stage: 'form', code: normalizeCode(params.get('room') || ''), want: Math.min(MAX, Math.max(1, Number(params.get('n')) || 3)), speed: SPEEDS[params.get('speed')] ? params.get('speed') : 'normal', error: null, busy: false };
const bots = [];            // { no, name, conn, session, bot, error }

// ───── 시계 ─────
// 이 창이 다른 창에 가려지면 브라우저가 창 안의 타이머를 느리게 돌린다. 워커 안의 타이머는 그 영향을 덜 받으므로 워커가 0.1초마다 깨워 준다.
const timers = new Set();
const sched = {
  after(ms, fn) { const t = { at: performance.now() + ms, fn }; timers.add(t); return () => timers.delete(t); },
};
function beat() {
  const t = performance.now();
  for (const item of [...timers]) if (item.at <= t && timers.delete(item)) { try { item.fn(); } catch (err) { console.error(err); } }
  let acted = false;
  for (const b of bots) {
    if (!b.bot) continue;
    try { if (b.bot.tick(b.conn.serverNow())) acted = true; } catch (err) { b.error = err && err.message ? err.message : String(err); console.error(err); }
  }
  if (acted || t - lastDraw > 400) { lastDraw = t; render(); }
}
let lastDraw = 0;
function startClock() {
  try {
    const worker = new Worker(URL.createObjectURL(new Blob(['setInterval(() => postMessage(0), 100);'], { type: 'text/javascript' })));
    worker.onmessage = beat;
    worker.onerror = () => { worker.terminate(); setInterval(beat, 100); };
  } catch { setInterval(beat, 100); }
}

// ───── 연습 상대 만들기 ─────
async function addBot() {
  const no = bots.length + 1;
  const entry = { no, name: `연습${no}`, conn: null, session: null, bot: null, error: null };
  bots.push(entry);
  render();
  try {
    entry.conn = await connect(CONFIG, { name: `bot${no}` });                    // 연습 상대마다 다른 접속자로 붙는다
    const session = new PlayerSession({ conn: entry.conn, code: ui.code, sched, onChange: () => {} });
    const info = await session.open();
    if (!info.exists) throw new Error(`방 ${ui.code}을(를) 찾을 수 없습니다`);
    if (info.blocked) { entry.error = info.blocked; entry.conn.close(); render(); return; }
    await session.register(entry.name);                                          // 이미 들어와 있었으면 그대로, 내보내진 뒤였으면 다시 들어간다
    session.start();
    entry.session = session;
    entry.bot = new PracticeBot({ session, rng: makeRng(`${ui.code}:${no}:${Date.now()}`), speed: SPEEDS[ui.speed].k, name: entry.name });
  } catch (err) {
    console.error(err);
    entry.error = err && err.code === 'PERMISSION_DENIED' ? '입장이 거절됐습니다' : err && err.message ? err.message : String(err);
  }
  render();
}

async function start() {
  ui.stage = 'run';
  ui.busy = true;
  history.replaceState(null, '', `?room=${ui.code}&n=${ui.want}&speed=${ui.speed}`);
  render();
  while (bots.length < ui.want) {
    await addBot();
    if (bots[bots.length - 1].error && bots.length === 1) break;                 // 첫 번째부터 실패하면 방 코드나 연결 문제다
  }
  ui.busy = false;
  render();
}

/** 대기실에서 한꺼번에 내보낸다(게임 중에는 공용 화면이 거절한다). 그 뒤 연결을 끊는다. */
async function leaveAll() {
  ui.busy = true; render();
  for (const b of bots) if (b.session && b.session.online && b.session.inRoster) b.session.send('leave', {});
  await new Promise((r) => sched.after(1500, r));
  for (const b of bots) { if (b.session) b.session.stop(); if (b.conn) b.conn.close(); b.bot = null; b.left = true; }
  ui.busy = false; ui.stage = 'left';
  render();
}

// ───── 화면 ─────
function render() { morph(app, html()); }

function html() {
  const speedOptions = Object.entries(SPEEDS).map(([id, s]) => `<option value="${id}" ${id === ui.speed ? 'selected' : ''}>${esc(s.name)}</option>`).join('');
  if (ui.stage === 'form') {
    return `<main class="center-page"><h1>연습 상대</h1>
      <p class="hint">혼자 시험할 때 쓰는 화면입니다. 이 창이 폰 여러 대처럼 방에 들어가 게임을 합니다.</p>
      <form data-form="start" class="bots-form">
        <label class="full">방 코드<input name="code" value="${esc(ui.code)}" inputmode="latin" autocapitalize="characters" autocomplete="off" maxlength="8" placeholder="공용 화면의 코드" required></label>
        <label>몇 명<input name="n" type="number" min="1" max="${MAX}" value="${ui.want}" required></label>
        <label>빠르기<select name="speed">${speedOptions}</select></label>
        <button class="btn primary wide full">들여보내기</button>
        ${ui.error ? `<p class="hint bad full">${esc(ui.error)}</p>` : ''}
      </form>
      <p class="hint">연결 방식: ${esc(transportName(CONFIG))} · 버전 ${BUILD}</p></main>`;
  }
  const rows = bots.map((b) => {
    const s = b.session;
    const state = b.error ? `<span class="tag bad">실패</span>` : b.left ? `<span class="tag quiet">나감</span>` : !s ? `<span class="tag quiet">들어가는 중</span>` : s.online ? `<span class="tag ok">연결됨</span>` : `<span class="tag bad">끊김</span>`;
    return `<li><span class="who">${esc(b.name)}</span>${state}<span class="note">${esc(b.error || (b.left ? '' : b.bot ? b.bot.note : ''))}</span></li>`;
  }).join('');
  const pub = (bots.find((b) => b.session && b.session.pub) || {}).session;
  const phase = pub ? ({ lobby: '대기실', check: '시작 전 점검', setup: '게임 고르는 중', rules: '규칙 안내', play: '게임 진행 중', result: '결과 화면' }[pub.pub.phase] || '') : '';
  return `<header class="topbar"><span class="who">연습 상대 ${bots.filter((b) => b.bot).length}명</span><span class="room">방 <b class="code">${esc(ui.code)}</b></span><span class="grow"></span><span class="pill quiet">${esc(phase)}</span></header>
    <main class="bots">
      ${pub?.pub.rosterLocked ? '<p class="hint">명단이 확정되어 새로 추가하거나 나간 뒤 다시 참가할 수 없습니다.</p>' : ''}
      <p class="hint">공용 화면에서 평소처럼 게임을 고르고 시작하면 됩니다. 이 창은 닫지 말고 따로 띄워 두세요. 창이 다른 창에 완전히 가려지거나 최소화되면 브라우저가 이 창을 느리게 돌릴 수 있습니다.</p>
      <ul class="bot-list">${rows}</ul>
      ${ui.stage === 'left' ? `<div class="panel center"><p>모두 내보내고 연결을 끊었습니다.</p>${pub?.pub.rosterLocked ? '' : `<a class="btn primary" href="${esc(location.pathname)}?room=${esc(ui.code)}">다시 들여보내기</a>`}</div>` : `
      <div class="row">
        <label>빠르기<select data-act="speed">${speedOptions}</select></label>
        <button class="btn" data-act="add" ${ui.busy || pub?.pub.rosterLocked || bots.length >= MAX ? 'disabled' : ''}>한 명 더</button>
        <button class="btn" data-act="leave" ${ui.busy ? 'disabled' : ''}>모두 내보내기</button>
      </div>
      <p class="hint">"모두 내보내기"는 대기실 화면일 때만 명단에서 빠집니다. 게임 도중에 이 창을 닫으면 연습 상대는 명단에 남고(끊김 표시), 그 게임에서는 시간 초과로 처리됩니다.</p>`}
    </main>`;
}

app.addEventListener('submit', (ev) => {
  ev.preventDefault();
  const data = new FormData(ev.target);
  ui.code = normalizeCode(String(data.get('code') || ''));
  ui.want = Math.min(MAX, Math.max(1, Number(data.get('n')) || 1));
  ui.speed = SPEEDS[data.get('speed')] ? String(data.get('speed')) : 'normal';
  if (!ui.code) { ui.error = '방 코드를 입력해 주세요'; return render(); }
  start();
});

app.addEventListener('change', (ev) => {
  const el = ev.target.closest('[data-act="speed"]');
  if (!el || !SPEEDS[el.value]) return;
  ui.speed = el.value;
  for (const b of bots) if (b.bot) { b.bot.speed = SPEEDS[ui.speed].k; b.bot.key = null; }
  history.replaceState(null, '', `?room=${ui.code}&n=${bots.length}&speed=${ui.speed}`);
  render();
});

app.addEventListener('click', (ev) => {
  const el = ev.target.closest('button[data-act]');
  if (!el || el.disabled) return;
  const act = el.getAttribute('data-act');
  if (act === 'add') { ui.want = bots.length + 1; ui.busy = true; addBot().then(() => { ui.busy = false; render(); }); }
  if (act === 'leave') leaveAll();
});

window.__bots = { list: bots, ui };                      // 점검용
startClock();
if (ui.code && params.has('n')) start(); else render();   // 주소에 방과 인원이 있으면 바로 들여보낸다
