// 공용 화면(호스트). 이 창이 방의 진행과 판정을 맡는다.

import { guideView, presenter } from './presenter.js';
import { preview, resumePreview, drawHtml, closingLines, resultBanner, revivalRestHtml, revivalCue, narration } from './dealer-view.js';
import { primeSound, drawChime, stopChime } from './sound.js';
import { lobbyOutIds } from '../core/roster.js';
import { CONFIG } from '../config.js';
import { connect, transportName } from '../core/transport.js';
import { readyInfo, roundLine } from './round-guide.js';
import { HostEngine, problemWith } from '../core/engine.js';
import { GAMES, GAME_LIST } from '../core/registry.js';
import { createRoom, P, L, GRANT_HINT, readGrant, claimHost, takeRoom } from '../core/room.js';
import { normalizeCode, SERVER_TS } from '../core/util.js';
import { connectionBanner, morph, esc, attr, timer, startTicker, roundReminder, keepAwake, browserSched, resultHtml, deviceLabel, leftText, BUILD } from './dom.js';
import { speech, primeSpeech, toggleSpeech, say, sayAll, stopReading, isReading } from './speech.js';
import { RUN_PREFIX, parseRun, resumeFrom, nextRun, mayForget } from '../core/host-run.js';
import { VIEWS } from './views.js';
import { qrSvg } from './qr.js';
import { noticeQueue } from './notice-queue.js';
import { finalCardOf, computeScorecard, cardKey } from '../core/scorecard.js';
import { scorecardHtml } from './scorecard-view.js';
import { roleProblem } from '../core/gambit-play.js';
import { settlementControl, announcement, roleOptions, useNotice } from './gambit-view.js';
import { planHtml } from './plan-view.js';
import { planSaveState, PLAN_SAVE_TEXT } from './plan-save.js';
import { defaultPlan, check as checkPlan, savedOf as planSaved, setRounds, setRevive, adjustEntry, setKind, setPlayers, setFinal, MIN_PLAYERS, MAX_PLAYERS } from '../core/day-plan.js';

const app = document.getElementById('app');
const ui = { stage: 'boot', error: null, online: {}, confirm: null, toast: null, awake: false, saved: null, grant: null, openLog: null, card: null, cardSeen: null, plan: null, planSave: null, planRot: false };
// plan: 오늘 게임 짜기 화면을 열어 두었으면 { plan: 바꾸는 중인 틀, msg: 막힌 까닭, note: 함께 바뀐 것 }, 아니면 null(아래 planScreen).
// planSave: 저장을 보내고 서버가 받아 주기를 기다리는 중이면 { need: 그 저장이 들어 있는 첫 기록 번호, unsure: 멈춘 뒤 답을 기다리는 중이라 알렸으면 true }, 아니면 null(planSaveCheck).
//   화면을 닫아도 남아, 서버가 받으면 "저장했습니다", 공용 화면이 멈추면 "저장하지 못했습니다"를 띄운다.
// card: 오늘의 스코어카드를 보고 있으면 쪽 번호(0 라운드별, 1 특별상, 2 사람별), 아니면 null.
// cardSeen: 우승자가 정해져 스코어카드를 저절로 띄운 때의 재료 열쇠(cardKey: 저녁 시작 시각 + 기록 줄 수). 닫은 뒤 다시 저절로 뜨지 않게 기억한다.
//   게임을 더 하거나, 되살렸다가 다시 한 명만 남기거나, 새 저녁이면 열쇠가 바뀌어 다시 뜬다(예전에는 게임 수라서 게임 없이 다시 끝나면 안 떴다. ChatGPT 검수 C1).
let conn = null, engine = null, code = '';

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장이 막힌 브라우저 */ } },
  del(k) { try { localStorage.removeItem(k); } catch { /* 무시 */ } },
};
// 방마다 공용 화면이 마지막으로 살아 있던 때를 이 브라우저에 적어 둔다(GPT 재검수 R2, 3차 ⑤). 무엇을 언제 적고 어떻게 읽는지는
// core/host-run.js에 있다. 같은 방을 다시 열 때 이것을 보고 엔진에 멈춘 때를 넘긴다(resumeFrom). 멈춘 기록이 있으면 그때, 멈춘 기록 없이
// 꺼졌는데 그사이 사용 기간이 끝났으면 마지막으로 살아 있던 때에 일시정지된 것으로 연다. 그래서 15초 전 일시정지를 놓쳤어도
// 지나간 마감이 "재개" 전에 저절로 처리되지 않는다. 방마다 따로 적으므로 다른 방을 열어도 지워지지 않고,
// 엔진이 시작에 성공한 뒤에야 새 기록으로 덮인다. 같은 방을 나중에 연 탭의 기록은 먼저 연 탭이 덮지 않는다.
const LEGACY_HALT_KEY = 'gambit.host.halt';               // 12.13-1에서 쓰던 한 칸짜리 기록(방 하나만 기억). 읽기만 하고 지운다
const RUN_KEEP_MS = 30 * 86400000;                       // 이보다 오래된 방의 기록은 지운다
const PAUSE_BEFORE_MS = 15000;                           // 허락이 끝나기 이만큼 전에 진행 중인 게임을 스스로 일시정지해 저장해 둔다

const rehearsalLink = '<a class="btn small" href="host.html?rehearsal=1" target="_blank" rel="noopener">공용 화면 리허설</a>';
let rehearsal = null;
const fast = () => rehearsal && rehearsal.scale() !== 1;

// 운영 방과 별개로, 서버가 확인한 공용 화면 허락의 만료·회수만 실제 시각으로 지켜본다.
// 가상 시계로 24시간을 건너뛰어도 실제 허락 기간과 마지막 방은 그대로다.
async function bootRehearsal(params, auth, grant) {
  ui.stage = 'rehearsal-loading';
  const { openRehearsal } = await import('./host-rehearsal.js');
  const failed = err => {
    ui.stage = 'rehearsal-error';
    ui.error = err.message;
    render();
  };
  rehearsal = await openRehearsal(params, { render, toast, failed });
  conn = rehearsal.conn;
  engine = rehearsal.engine;
  code = rehearsal.code;
  ui.stage = 'run';
  ui.grant = null;
  window.__engine = engine;
  rehearsal.start();
  if (grant.state === 'ok') {
    let until = grant.until;
    const check = () => {
      if (until > auth.serverNow()) return;
      clearInterval(timer);
      ui.stage = 'ended';
      store.del(GRANT_HINT);
      rehearsal.close();
      render();
    };
    const timer = setInterval(check, 1000);
    auth.onValue(L.host(auth.uid), value => { until = value?.until || 0; check(); }, () => { until = 0; check(); });
    check();
  }
  render();
}

let taking = false;                                       // 이 기기에서 다시 열기로 방을 이어받는 중(실패하면 그에 맞는 안내를 띄우려고)
async function boot() {
  const params = new URLSearchParams(location.search);
  if (params.has('rehearsal') && (params.get('rehearsal') !== '1' ||
      ['room', 'key', 'take', 'go', 'new'].some(k => params.has(k)))) {
    ui.stage = 'rehearsal-error';
    ui.error = '리허설은 실제 방이나 일회용 코드와 함께 열 수 없습니다.';
    return render();
  }
  code = normalizeCode(params.get('room') || '');
  const key = normalizeCode(params.get('key') || '');         // 첫 화면에서 넣은 일회용 코드
  ui.saved = store.get('gambit.host.room');
  ui.stage = 'connecting';
  render();
  setTimeout(() => { if (ui.stage === 'connecting') { ui.slow = true; render(); } }, 8000);
  try {
    conn = await connect(CONFIG);
    await conn.signIn();
    // 잠금: 공용 화면은 관리자가 만든 일회용 코드로 허락받은 기기에서만 열린다. 판정은 서버 규칙이 하고, 여기서는 안내만 고른다.
    if (key) {
      const got = await claimHost(conn, key, { grantMs: CONFIG.lock.grantMs, label: deviceLabel() });
      if (!got) { ui.stage = 'denied'; return render(); }
      store.set(GRANT_HINT, String(got.until));
      if (!params.has('go')) { location.replace('index.html'); return undefined; }   // 첫 화면이 "허락되었습니다" 안내를 보여 준다
      history.replaceState(null, '', location.pathname);       // 관리자 화면의 "이 기기를 공용 화면으로"에서 왔으면 그대로 공용 화면을 연다
    }
    const grant = await readGrant(conn);
    if (grant.state === 'none') {
      const had = store.get(GRANT_HINT);
      store.del(GRANT_HINT);
      if (!had) { location.replace('index.html'); return undefined; }   // 허락받은 적 없는 기기에는 이런 화면이 있다는 것도 보이지 않게 한다
      ui.stage = 'ended';
      return render();
    }
    ui.grant = grant;                                            // 'legacy'는 서버에 옛 규칙이 게시되어 있는 동안만 나온다(그때는 서버도 막지 않는다)
    if (grant.state === 'ok') store.set(GRANT_HINT, String(grant.until));
    if (params.has('rehearsal')) {
      await bootRehearsal(params, conn, grant);
      return;
    }
    if (code && params.has('take')) {
      taking = true;
      // 관리자 화면의 "이 기기에서 다시 열기"(질문 47-아): 남의 기기가 만든 방을 이 기기가 이어받는다. 방의 호스트를 이 접속자로 바꾼다.
      // 서버 규칙은 관리자가 그 방(과 그 방의 세대)을 적어 만든 코드로 사용 기간을 받은 기기에게만, 호스트 칸 하나를, 한 번만 바꾸게 한다
      // (rooms/$code/meta/hostUid/.write, core/room.js의 takeRoom. ChatGPT 검수 R1). 원래 기기는 이제 이 방에 쓸 수 없어 멈춘다.
      // 이미 이 기기의 방이면 아무것도 쓰지 않는다.
      await takeRoom(conn, code);
      history.replaceState(null, '', `?room=${code}`);
    }
    if (!code && !params.has('new') && ui.saved) { ui.stage = 'choose'; return render(); }
    if (!code) {
      code = await createRoom(conn, { len: CONFIG.room.codeLen });
      history.replaceState(null, '', `?room=${code}`);
    }
    store.set('gambit.host.room', code);
    engine = new HostEngine({ conn, code, games: GAMES, cfg: CONFIG, sched: browserSched, onChange: render, log: (...a) => console.warn(...a) });
    pruneRuns();
    const resume = resumeFrom(readRun(code), conn.serverNow());
    await engine.start({ resume });
    store.del(LEGACY_HALT_KEY);                                  // 시작에 성공한 뒤에 지운다(실패하면 다음에 다시 쓸 수 있게)
    if (grantLeft() !== null) engine.setGrantUntil(ui.grant.until);
    setInterval(watchAway, 1000);
    setInterval(watchEnd, 1000);
    setInterval(() => beat(true), CONFIG.room.beatMs || 300000);
    watchGrant();
    ui.stage = 'run';
    window.__engine = engine;                           // 점검용
  } catch (err) {
    console.error(err);
    ui.stage = params.has('rehearsal') ? 'rehearsal-error' : 'error';
    ui.error = err && err.code === 'PERMISSION_DENIED'
      ? (taking
        ? `${code} 방을 이 기기로 이어받지 못했습니다. 서버 규칙을 새로 게시했는지 확인하고, 관리자 화면에서 다시 눌러 주세요.`
        : `이 브라우저는 ${code} 방의 공용 화면이 아닙니다. 방을 만든 기기의 같은 브라우저에서 열거나 새 방을 만들어 주세요.`)
      : `연결하지 못했습니다: ${err && err.message ? err.message : err}`;
  }
  render();
}

/**
 * 허락 지켜보기. 관리자가 끊거나 기간이 끝나면 서버가 이 화면의 기록을 거절하므로, 바로 알 수 있게 위쪽에 알린다.
 * 관리자 화면의 "허락한 기기" 목록에 보이도록 지금 연 방과 켜져 있다는 표시도 적어 둔다(끊기면 서버가 표시를 지운다).
 */
function watchGrant() {
  if (!ui.grant || ui.grant.state !== 'ok') return;
  const path = L.host(conn.uid);
  conn.onValue(path, (g) => {
    ui.grant = g && typeof g.until === 'number' ? { state: 'ok', until: g.until } : { state: 'gone' };
    if (ui.grant.state === 'ok') store.set(GRANT_HINT, String(g.until)); else store.del(GRANT_HINT);
    if (engine) { if (ui.grant.state === 'gone') engine.halt('grant'); else if (grantLeft() !== null) engine.setGrantUntil(g.until); }   // 관리자가 끊었으면 그 자리에서 멈춘다
    render();
  }, () => {});
  conn.set(`${path}/room`, code).catch(() => {});
  conn.onConnection((on) => {
    if (!on || (engine && engine.halted)) return;            // 멈춘 공용 화면은 켜져 있다고 적지 않는다(R5)
    conn.onDisconnectSet(`${path}/on`, null);
    conn.set(`${path}/on`, true).catch(() => {});
  });
  setInterval(() => { const left = grantLeft(); if (left !== null && left <= CONFIG.lock.warnMs) render(); }, 15000);   // 남은 시간 표시와 "끝났습니다" 안내가 제때 바뀌게
}
/**
 * "아직 쓰는 중" 표시. 공용 화면이 켜져 있는 동안 방에 지금 시각과 진행 단계, 게임 이름을 적는다(rooms/{코드}/host/beat).
 * 관리자 화면은 이 시각부터 오래된 방을 가린다(질문 47). 그래서 게임이 몇 시간 걸려도, 공용 화면이 켜져 있는 한 방은 지워지지 않는다.
 * 몇 분마다(beatMs) 적고, 그 사이에 단계나 게임이 바뀌면 바로 적는다(관리자 화면의 "대기실 / 게임 중: 네모 세기" 표시가 맞게).
 * 다른 창에 방을 넘겨준 창(yielded)은 적지 않는다. 쓰기가 거절돼도(허락이 끝남, 관리자가 방을 지움) 화면은 그대로 둔다.
 */
let beatKey = null;
function beat(force = false) {
  const pub = engine && engine.pub;
  if (rehearsal || !pub || engine.yielded || engine.halted || ui.stage !== 'run') return;
  const game = pub.game && GAMES.get(pub.game.id) ? GAMES.get(pub.game.id).meta.name : '';
  const key = `${pub.phase}|${game}`;
  if (!force && key === beatKey) return;
  beatKey = key;
  conn.set(P.hostBeat(code), { at: SERVER_TS, phase: pub.phase, game }).catch(() => {});
}

/**
 * 허락이 끝나는 때 챙기기(1초마다). 끝나기 15초 전에 게임 중이면 스스로 일시정지해서 그 상태를 저장해 두고(허락이 살아 있을 때라 저장된다),
 * 끝나면 엔진을 멈춘다. 그래서 새 코드로 다시 열면 멈춘 곳에서, 남은 시간 그대로 이어진다(QUESTIONS 45-바).
 */
let grantPaused = false;
function watchEnd() {
  noteRun();
  if (!engine || engine.halted || engine.yielded || ui.stage !== 'run') return;
  const left = grantLeft();
  if (left === null) return;
  if (left <= 0) { engine.halt('grant'); return; }
  const pub = engine.pub;
  if (left <= PAUSE_BEFORE_MS && !grantPaused && pub && pub.phase === 'play' && (!pub.paused || pub.pausedBy === 'connection')) {
    grantPaused = true;
    engine.command('game.pause', { by: 'grant' });
  }
}

/** 이 방의 공용 화면 기록을 읽는다(없거나 깨졌으면 null). 12.13-1의 한 칸짜리 멈춘 기록이 이 방 것이면 그것을 쓴다. */
function readRun(room) {
  let rec = parseRun(store.get(RUN_PREFIX + room));
  if (!rec) {
    try { const h = JSON.parse(store.get(LEGACY_HALT_KEY) || 'null'); if (h && h.room === room) rec = { at: h.at, n: h.n, until: null, halt: 'grant' }; } catch { /* 깨진 값은 버린다 */ }
  }
  return rec && typeof rec.at === 'number' ? rec : null;
}

/** 오래된 방의 기록을 지운다(브라우저에 쌓이지 않게). */
function pruneRuns() {
  try {
    const now = Date.now();
    for (let i = localStorage.length - 1; i >= 0; i--) {
      const k = localStorage.key(i);
      if (!k || !k.startsWith(RUN_PREFIX)) continue;
      let rec = null;
      try { rec = JSON.parse(localStorage.getItem(k)); } catch { rec = null; }
      if (!rec || typeof rec.at !== 'number' || now - rec.at > RUN_KEEP_MS) localStorage.removeItem(k);
    }
  } catch { /* 저장이 막힌 브라우저 */ }
}

/**
 * 이 방의 공용 화면 기록을 적는다. 돌고 있으면 1초마다(watchEnd), 멈추면 바로(render). 무엇을 적을지는 core/host-run.js의 nextRun:
 * 서버에 붙어 있지 않은 동안은 살아 있던 때를 늘리지 않고, 멈춘 뒤에는 멈춘 기록을 한 번만 적고, 같은 방을 나중에 연 탭의 기록은 덮지 않는다.
 * 멈췄으면 말하던 것을 그친다. 방이 지워졌으면 이 방의 기록과 "이어서 열기"를 한 번 지운다(나중에 연 탭의 기록이면 두고 간다).
 */
let goneNoted = false;
function noteRun() {
  if (!engine || !engine.s || engine.yielded || ui.stage !== 'run') return;
  const h = engine.halted;
  if (h) stopReading();
  const prev = readRun(code);
  if (h && h.reason === 'gone') {
    if (goneNoted) return;
    goneNoted = true;
    if (mayForget(prev, engine.sid)) { store.del(RUN_PREFIX + code); if (store.get('gambit.host.room') === code) store.del('gambit.host.room'); }
    return;
  }
  const rec = nextRun(prev, { sid: engine.sid, halted: h, connected: engine.connected, now: conn.serverNow(), savedN: engine.savedN, until: engine.grantUntil });
  if (rec) store.set(RUN_PREFIX + code, JSON.stringify(rec));
}

/** 허락이 얼마나 남았는지. 잠금이 없는 서버(옛 규칙, 잠금 없는 시험 서버)에서는 null. */
function grantLeft() {
  const g = ui.grant;
  if (!g || g.state === 'legacy') return null;
  if (g.state === 'gone') return 0;
  return g.until > Date.now() + 3650 * 86400000 ? null : Math.max(0, g.until - conn.serverNow());
}

/**
 * 자리 비움 알리기. 게임 도중 폰 연결이 awayMs(20초) 넘게 끊겨 있는 참가자를 엔진에 알리고, 다시 붙으면 바로 푼다.
 * "모두가 낼 때까지 기다리는" 게임이 꺼진 폰 하나 때문에 멈추지 않게 하려는 것이다(12/11 실전). 받을 줄 아는 게임(규칙 파일의 meta.away)에서만 한다.
 * 공용 화면 자신의 연결이 끊긴 동안에는 폰들의 상태를 알 수 없으므로 세지 않고, 다시 붙은 뒤부터 새로 센다.
 */
const offSince = {};                                    // uid → 끊긴 것을 처음 본 시각
function watchAway() {
  const pub = engine && engine.pub;
  const game = pub && pub.phase === 'play' && pub.game && !engine.yielded && !engine.halted && engine.connected ? pub.game : null;
  if (!game || !GAMES.get(game.id).meta.away) { for (const uid of Object.keys(offSince)) delete offSince[uid]; return; }
  // ② 대기 중에는 20초 판정을 보내지 않는다. 한도에 도달한 첫 순간은 엔진이 처리한다.
  if (!engine.online || (game.inputNo != null && !game.waitUsed)) {
    for (const uid of Object.keys(offSince)) delete offSince[uid];
    return;
  }
  if (pub.paused || pub.pausing) return;                 // 일시정지 중과 멈추는 중(누른 뒤 0.3초 남짓)에는 엔진이 공용 화면 버튼을 받지 않는다. 풀린 뒤에 지금 연결 상태로 다시 알린다(ChatGPT 4차 ①a)
  const known = (engine.s.game && engine.s.game.st.away) || {};   // 게임이 지금 자리 비움으로 알고 있는 사람들(이런 게임은 상태의 away 칸에 적어 둔다). 공용 화면을 새로고침해도 여기서 이어진다
  const now = Date.now();
  for (const uid of game.players) {
    if (ui.online[uid]) delete offSince[uid]; else if (!offSince[uid]) offSince[uid] = now;
    // 붙어 있으면 자리 비움을 푼다. 끊긴 지 awayMs가 지났으면 자리 비움으로 알린다. 끊긴 지 얼마 안 됐으면 아직 건드리지 않는다
    const want = ui.online[uid] ? false : now - offSince[uid] >= (CONFIG.engine.awayMs || 20000) ? true : null;
    if (want === null || want === !!known[uid]) continue;
    engine.command('game.away', { uid, on: want });
  }
}

const joinUrl = () => new URL(`play.html?room=${code}`, location.href).href;
/** 대기실에 띄우는 참가 주소 QR 코드. 주소가 바뀔 때만 새로 만든다. */
let qrCache = { url: '', svg: '' };
function joinQr() {
  const url = joinUrl();
  if (qrCache.url !== url) {
    let svg = '';
    try { svg = qrSvg(url, { label: `참가 주소 QR 코드: ${url}` }); } catch (err) { console.error(err); }   // 만들지 못하면 QR 없이 코드와 주소만 보인다
    qrCache = { url, svg };
  }
  return qrCache.svg;
}
/** 화면에 쓰는 현재 시각. 일시정지 중에는 멈춘 시각에, 엔진이 멈췄으면 멈춘 때에 머문다(남은 시간 표시가 흐르지 않게, R5). */
const screenNow = () => {
  const pub = engine && engine.pub;
  if (pub && pub.paused && pub.pausedAt) return pub.pausedAt;
  if (engine && engine.halted) return engine.halted.at;
  return conn ? conn.serverNow() : Date.now();
};
const nameOf = (id) => { const r = engine && engine.s && engine.s.roster[id]; return r ? r.name : '?'; };
// 위쪽 띠에 잠깐 띄우는 알림. 방금 누른 버튼의 안내(toast)와 적용 때 안 된 까닭(엔진 notices)을 한 차례로 다룬다(ui/notice-queue.js, G-1214-022516 3a).
const notices = noticeQueue({ after: (ms, fn) => setTimeout(fn, ms), onChange: () => render() });
function toast(text) { notices.toast(text); render(); }
const cmd = (type, payload) => `data-cmd='${attr({ type, payload })}'`;
const btn = (label, type, payload, cls = '', off = false) => `<button class="btn ${cls}" ${off ? 'disabled' : ''} ${cmd(type, payload)}>${label}</button>`;

function render() {
  ui.online = engine?.online || {};
  document.body.classList.toggle('is-paused', !!engine?.pub?.paused);
  if (!rehearsal && engine && engine.halted) noteRun();
  // 누른 버튼이 0.3초 뒤 실제로 적용될 때 안 됐으면(그사이 그 사람이 먼저 통과했거나 게임이 넘어감) 그 까닭을 띄운다(ChatGPT G-1213-235249 H1)
  const notes = engine && engine.takeNotices ? engine.takeNotices() : [];
  // 여러 건이면 한 건씩 5초 동안 차례로 띄운다(한 줄에 이어 붙이면 띠를 넘쳐 아래를 가렸다, G-1214-014811 3).
  if (notes.length) notices.notes(notes);
  planSaveCheck();                                    // 오늘 게임 틀 저장이 서버에 닿았는지(닿았으면 알림을 띄우고 화면을 닫음)
  ui.toast = notices.text;
  morph(app, html()); readRules(); announce(); beat();
}

// 음성·자막이 마지막 장면에 도달하면 이 방의 이 안내에만 완료를 보낸다.
// 끝나기 전에 설명을 다시 시작하거나 방을 떠나면 늦게 온 완료는 버린다.
const syncGuide = presenter({
  get clock() { return rehearsal?.clock; },
  voice: (...args) => rehearsal ? rehearsal.voice(...args) : sayAll(...args), stop: stopReading,
  scene(n, scene, held) {
    const owner = engine;
    setTimeout(() => {
      const r = owner?.pub?.rules;
      if (!r || owner !== engine || owner.halted || owner.yielded || r.n !== n || r.read ||
          (scene === (r.scene ?? 0) && held === !!r.held)) return;
      owner.command('rules.scene', { n, scene, held });
    }, 0);
  },
  done(n) {
    const owner = engine;
    setTimeout(() => {
      const pub = owner?.pub;
      if (owner !== engine || owner.halted || owner.yielded || pub?.phase !== 'rules'
          || pub.rules?.n !== n || pub.rules.read) return;
      owner.command('rules.read', { n });
    }, 0);
  },
});
function readRules() {
  const active = ui.stage === 'run' && engine?.pub?.phase === 'rules' && !engine.halted && !engine.yielded;
  syncGuide(active ? app : null, active ? engine.pub.rules : null);
}

/** 게임 화면이 정해 둔 안내 문장을 소리 내어 읽는다. 같은 안내는 한 번만 읽는다. */
let spokenKey = null;
let closingKey = null;
let drawn = null;
function announce() {
  const pub = engine && engine.pub;
  // 진행자가 바로 다음 추첨이나 대기실로 넘어가도 지난 경기의 다음 문장이 뒤늦게 들리지 않게 한다.
  if (closingKey && (pub?.phase !== 'result' || closingKey !== pub.game?.gid)) stopReading();
  if (ui.stage !== 'run' || !pub || pub.paused || engine.yielded || engine.halted) return;
  if (fast()) { stopChime(); return; }
  const cue = revivalCue(pub, screenNow());
  if (cue && speech.on && spokenKey !== cue.key) { spokenKey = cue.key; say(cue.text); }
  if (pub.phase !== 'setup' || !speech.on || !pub.dealer) stopChime();
  if (pub.phase === 'setup' && pub.dealer && !pub.dealer.issue && pub.dealer.order.length && pub.dealer.serial !== drawn) {
    drawn = pub.dealer.serial;
    if (speech.on) drawChime(pub.dealer.at, screenNow(), pub.dealer.order.length);
  }
  if (!pub.game || !['play','result'].includes(pub.phase)) return;
  const view = VIEWS[pub.game.id];
  // 마지막 판이 바로 결과로 넘어가는 게임은 별도의 결과 안내를 등록할 수 있다.
  const read = pub.phase === 'play' ? view?.announce : pub.phase === 'result' ? view?.announceResult : null;
  const viewState = pub.game.view;
  const a = read?.(viewState);
  const end = pub.phase === 'result';
  if (!end && !a) return;
  const key = pub.game.gid + ':' + (end ? 'end' : a.key);
  if (key === spokenKey) return;
  spokenKey = key;
  const message = a ? narration(pub.game.id, viewState, a.text, screenNow()) : '';
  if (end) {
    const lines = closingLines(pub, nameOf, message);
    const gid = pub.game.gid;
    if (sayAll(lines, () => { if (closingKey === gid) closingKey = null; })) closingKey = gid;
  } else say(message);
}

function html() {
  if (ui.stage === 'rehearsal-error') return `<main class="center-page"><h1>리허설을 멈췄습니다</h1><p class="hint">${esc(ui.error)}</p><a class="btn" href="?rehearsal=1">다시 열기</a></main>`;
  if (ui.stage === 'boot' || ui.stage === 'connecting' || ui.stage === 'rehearsal-loading') return `<main class="center-page"><h1>바보 중에 젤 똑똑이</h1><p class="hint">공용 화면을 준비하는 중…</p>${ui.slow ? '<p class="hint bad">연결이 오래 걸립니다. 인터넷 연결을 확인해 주세요.</p>' : ''}</main>`;
  if (ui.stage === 'choose') return `<main class="center-page"><h1>바보 중에 젤 똑똑이</h1>
    <p>이 브라우저에서 열었던 방 <b class="code">${esc(ui.saved)}</b> 이(가) 있습니다.</p>
    <div class="row"><a class="btn primary" href="?room=${esc(ui.saved)}">이어서 열기</a><a class="btn" href="?new=1">새 방 만들기</a>${rehearsalLink}</div></main>`;
  if (ui.stage === 'denied') return `<main class="center-page"><h1>들어갈 수 없습니다</h1><p>맞는 코드가 아니거나 이미 끝난 코드입니다.</p><a class="btn primary" href="index.html?code=1">코드 다시 넣기</a></main>`;
  if (ui.stage === 'ended') return `<main class="center-page"><h1>이 기기의 공용 화면 사용 기간이 끝났습니다</h1><p>관리자에게 새 코드를 받아 넣어 주세요.</p><a class="btn primary" href="index.html?code=1">코드 넣기</a></main>`;
  if (ui.stage === 'error') return `<main class="center-page"><h1>공용 화면을 열 수 없습니다</h1><p>${esc(ui.error)}</p><div class="row"><a class="btn primary" href="?new=1">새 방 만들기</a><a class="btn" href="index.html">처음으로</a></div></main>`;
  const pub = engine.pub;
  if (!pub) return `<main class="center-page"><p class="hint">방을 불러오는 중…</p></main>`;
  const x = { me: null, now: screenNow(), name: nameOf, local: {}, busy: false };
  const left = grantLeft();
  const status = [
    `<span class="pill ${engine.connected ? 'ok' : 'bad'}">${engine.connected ? '연결됨' : '연결 끊김'}</span>`,
    engine.lastCommitError ? `<span class="pill bad">기록 실패</span>` : '',
    left !== null && left > 0 && left <= CONFIG.lock.warnMs ? `<span class="pill hot" title="이 시간이 지나면 이 기기는 공용 화면으로 쓸 수 없습니다. 더 쓰려면 관리자에게 새 코드를 받아 첫 화면에서 넣습니다.">사용 기간 ${leftText(left)} 남음</span>` : '',
    `<span class="pill quiet">${transportName(CONFIG)}</span>`,
    pub.eve ? `<span class="pill ok" title="게임이 끝날 때마다 탈락한 사람과 순위를 이 방에 남기는 중입니다">탈락 기록 중 · 생존 ${pub.roster.filter((r) => !r.out).length}명</span>` : '',
    speech.supported ? `<button class="pill ${speech.on ? 'ok' : 'quiet'} as-btn" data-act="voice" title="공용 화면의 음성 안내를 켜거나 끕니다">음성 안내 ${speech.on ? '켜짐' : '꺼짐'}</button>` : `<span class="pill quiet" title="이 브라우저는 읽어 주기 기능이 없습니다">음성 안내 불가</span>`,
    `<span class="pill quiet" title="올린 판 표시">버전 ${BUILD}</span>`,
    ui.awake ? '' : `<span class="pill hot" title="화면 꺼짐 방지가 걸리지 않았습니다. 이 기기의 화면이 꺼지면 게임 진행이 멈추니, 기기 설정에서 화면 자동 꺼짐을 꺼 두세요.">화면 꺼짐 주의</span>`,
  ].join('');
  const bar = rehearsal ? rehearsal.bar() + (ui.toast ? `<div class="toast" role="status">${esc(ui.toast)}</div>` : '') : `<header class="topbar"><span class="brand">바보 중에 젤 똑똑이</span><span class="room">방 코드 <b class="code">${esc(code)}</b></span>${ui.toast ? `<span class="bar-note" role="status">${esc(ui.toast)}</span>` : useNotice(engine.s.gb, nameOf, conn.serverNow()) || `<span class="url">${esc(joinUrl())}</span>`}<span class="grow"></span>${status}</header>`;
  const saveLine = planSaveLine();
  const overlay = engine.yielded ? `<div class="overlay"><div class="panel center"><h2>이 창은 멈췄습니다</h2><p>같은 방의 공용 화면이 다른 창에서 열렸습니다.</p>${saveLine ? `<p class="plan-save-line">${esc(saveLine)}</p>` : ''}<a class="btn primary" href="?room=${esc(code)}">이 창에서 다시 맡기</a></div></div>` : '';
  const err = pub.err ? `<div class="banner bad">${esc(pub.err)} ${btn('닫기', 'error.clear', {}, 'small')}</div>` : '';
  const resumeHint = '폰들이 다시 들어온 것을 확인한 뒤 아래 "재개"를 누르면 남은 시간부터 이어집니다.';
  const paused = pub.wait ? connectionBanner(pub, conn.serverNow(), (engine.s.rules?.wait || engine.s.paused)?.missing?.map(nameOf)) : !pub.paused ? ''
    : pub.pausedBy === 'grant' ? `<div class="banner hot">공용 화면 사용 기간이 끝나기 직전이라 게임을 멈춰 두었습니다. 시간이 멈춰 있습니다. 새 코드로 다시 열었다면 ${resumeHint}</div>`
    : pub.pausedBy === 'halt' ? `<div class="banner hot">공용 화면 사용 기간이 끝나 멈췄던 게임입니다. 시간이 멈춰 있습니다. ${resumeHint}</div>`
    : pub.pausedBy === 'lost' ? `<div class="banner hot">공용 화면이 꺼진 채로 사용 기간이 끝났던 게임이라, 마지막으로 켜져 있던 때에서 멈춰 두었습니다. ${resumeHint}</div>`
    : `<div class="banner hot">일시정지 중입니다. 시간이 멈춰 있습니다.</div>`;
  const ended = haltBanner(left, saveLine);
  const grantWarn = grantWarnBanner(pub, left);
  // 알림은 위쪽 띠의 참가 주소 자리에 잠깐 바꿔 넣는다(연결·사용 기간 표시와 아래쪽 버튼, 게임판을 가리지 않게, G-1214-014811 3).
  // 위쪽 띠가 없는 스코어카드 화면에서만 아래쪽에 띄운다.
  const toastHtml = ui.toast ? `<div class="toast">${esc(ui.toast)}</div>` : '';
  const card = scorecardScreen(pub);
  if (card) return `${rehearsal ? bar : ''}${ended}${err}${card}${toastHtml}${overlay}`;      // 스코어카드는 위쪽 띠 없이 화면 전체에(스크린샷 한 장에 들어가게)
  const plan = planScreen(pub);
  if (plan) return `${ended}${err}${plan}${toastHtml}${overlay}`;      // 오늘 게임 짜기도 위쪽 띠 없이 화면 전체에(세로 80%가 빈 스코어카드)
  return `${bar}${ended}${err}${grantWarn}${paused}<main class="stage phase-${pub.phase} ${engine.halted ? 'halted' : ''}">${revivalRestHtml(pub, x)}${phaseHtml(pub, x)}</main>${overlay}`;
}

/**
 * 공용 화면 사용 기간이 6시간(CONFIG.lock.warnMs) 안으로 남았을 때 대기실에 띄우는 경고 띠(12월 14일 YS).
 * 전날 코드를 넣은 노트북으로 다음 날 모임을 시작하면 도중에 사용 기간이 끝나 게임이 멈춘다. 게임을 시작하기 전인 대기실에서 크게 알린다.
 * 게임 중에는 위쪽 띠의 "사용 기간 N 남음"만 보인다(게임판을 가리지 않게). 이미 끝났으면 haltBanner가 대신 알린다.
 */
function grantWarnBanner(pub, left) {
  if (pub.phase !== 'lobby' || left === null || left <= 0 || left > CONFIG.lock.warnMs || engine.halted) return '';
  return `<div class="banner hot">이 기기의 공용 화면 사용 기간이 <b>${leftText(left)}</b> 남았습니다. 모임이 그보다 길어질 수 있으면 시작 전에 관리자에게 새 코드를 받아 <a href="index.html?code=1" style="color:inherit">첫 화면</a>에서 넣어 주세요(그때부터 다시 하루). 넣은 뒤 "공용 화면 열기", "이어서 열기"를 누르면 이 방이 그대로 열립니다.</div>`;
}

/**
 * 멈춘 공용 화면의 안내 띠. 엔진이 멈췄거나(허락이 끝남, 관리자가 끊음, 서버가 거절, 방이 지워짐) 허락 시각이 지났으면 보인다.
 * 멈춘 동안에는 아래 화면이 흐리게 보이고 버튼이 눌리지 않는다(눌러도 엔진이 받지 않는다).
 */
function haltBanner(left, line = '') {
  const h = engine.halted;
  if (!h && left !== 0) return '';
  // line: 오늘 게임 틀 저장을 확인 못 했거나 못 했을 때의 한 줄(planSaveLine). 어느 화면에 있든 이 띠에 남는다(G-1214-152910 2).
  const sub = line ? `<div class="banner-sub">${esc(line)}</div>` : '';
  if (h && h.reason === 'gone') return `<div class="banner bad">이 방은 관리자 화면에서 지워져 진행을 멈췄습니다. <a href="?new=1" style="color:inherit">새 방 만들기</a>${sub}</div>`;
  if (h && h.reason === 'denied' && ui.grant && ui.grant.state !== 'gone' && left !== 0) return `<div class="banner bad">서버가 이 공용 화면의 기록을 받아 주지 않아 진행을 멈췄습니다. 마지막으로 저장된 곳까지는 남아 있습니다. <a href="?room=${esc(code)}" style="color:inherit">다시 열기</a>${sub}</div>`;
  return `<div class="banner bad">공용 화면 사용 기간이 끝나 진행을 멈췄습니다. 게임과 남은 시간은 멈춘 그대로 저장되어 있습니다. 관리자에게 새 코드를 받아 <a href="index.html?code=1" style="color:inherit">첫 화면</a>에서 넣으면 이 방을 멈춘 곳에서 이어서 엽니다.${sub}</div>`;
}

/**
 * 오늘의 스코어카드(QUESTIONS 48). 탈락 기록 중 대기실에서만 연다.
 *  - 저녁 도중에는 대기실의 "오늘 결과 보기"를 눌러 공용 화면에서만 본다(폰에는 가지 않는다).
 *  - 한 명만 남아(우승자가 정해져) 대기실로 돌아오면 저절로 뜬다. 같은 때 엔진이 폰에도 재료를 보내 모든 폰에 뜬다(engine.finished()).
 * 보여 줄 것이 없으면 빈 글자를 돌려준다.
 */
let scMemo = { key: null, sc: null, card: null };
function scorecardScreen(pub) {
  const eve = engine.s.eve;
  if (pub.phase !== 'lobby' || !eve || !eve.games) { ui.card = null; return ''; }
  if (pub.eve && pub.eve.card && ui.cardSeen !== cardKey(pub.eve.card)) { ui.cardSeen = cardKey(pub.eve.card); ui.card = 0; }   // 우승자가 정해지면 그 결과마다 한 번 저절로 연다
  if (ui.card === null) return '';
  // 계산은 기록이 바뀔 때만 다시 한다(화면은 시계 때문에 자주 다시 그린다).
  // 살아 있는 사람은 폰·관리자 화면과 같은 것을 쓴다: 붙잡아 둔 우승자가 있으면 그 한 사람(engine.cardAlive). 지금 명단으로 다시 세면
  // 우승 뒤 새 사람이 들어왔을 때 공용 화면만 "아직 진행 중 · 생존 2명"이 되었다(ChatGPT 검수 G-1218-102409 첫째)
  // 재료는 폰에 보내는 것(엔진 buildPublic)과 같은 finalCardOf로 만든다: 붙잡아 둔 우승이 맞으면 우승이 정해진 때의 기록으로 고정해서,
  // 우승 뒤 대기실에서 손으로 탈락시킨 새 사람이 준우승이 되지 않게 한다(ChatGPT 재검수 G-1218-110745 1)
  const alive = engine.cardAlive();
  const key = `${eve.at}|${eve.log.length}|${alive.join(',')}`;
  if (scMemo.key !== key) { const card = finalCardOf(eve, engine.s.roster, engine.aliveIds()); scMemo = { key, card, sc: computeScorecard(card) }; }
  // 오늘 게임 짜기를 열어 둔 채 스코어카드가 저절로 뜨면(우승자가 정해짐) 닫을 때 짜던 화면으로 돌아간다(GPT 검수 G-1214-140429)
  return scorecardHtml(scMemo.sc, scMemo.card, { page: ui.card, close: ui.plan ? '오늘 게임 짜기로' : '대기실로' });
}

/**
 * 오늘 게임 짜기(QUESTIONS 55, YS 12-14 03:22 "빈 스코어카드 위에서 틀만 정하기", 12:42 뒤 "고친 뒤 대기실에 붙이기").
 * 대기실 명단 제목 옆의 "오늘 게임 짜기"를 누르면 공용 화면 전체에 뜬다(스코어카드처럼 위쪽 띠 없이). 대기실에서만 열린다.
 *  - 바꾸는 동안은 이 화면 안에서만 바뀐다(ui.plan). "저장하고 대기실로"를 눌러야 방에 남고(엔진 plan.save), "저장하지 않고 닫기"는 버린다.
 *  - 계산은 core/day-plan.js, 그리기는 ui/plan-view.js. 시안 쪽(plan-preview.html)과 같은 함수를 쓴다.
 *  - 아직 진행은 이 틀을 쓰지 않는다. 라운드마다 게임을 고르는 딜러 진행이 다음 순서에서 쓴다.
 * 보여 줄 것이 없으면 빈 글자.
 */
let planMemo = { key: null, extra: '', html: '' };
function planScreen(pub) {
  if (pub.phase !== 'lobby') { ui.plan = null; return ''; }                 // 다른 화면으로 넘어가면 닫는다(저장하지 않은 것은 버림)
  if (!ui.plan) return '';
  const locked = planLocked();
  // 저장을 기다리는 동안의 안내: 서버에 닿지 않으면 다시 보내는 중이라고(엔진이 1·2·4…15초 뒤 다시 보낸다), 닫아도 이어진다고 알린다
  const saving = !ui.planSave ? ''
    : engine.lastCommitError || !engine.connected ? '서버에 닿지 않아 다시 보내는 중입니다. 연결되면 저절로 저장되고, 닫아도 저장은 이어집니다.'
    : '저장하는 중입니다…';
  // 공용 화면은 시계 때문에 자주 다시 그린다. 버튼마다 "눌러도 되는지" 계산을 하므로 틀이나 안내가 바뀔 때만 다시 만든다(ui.plan은 조작마다 새 객체).
  const extra = `${locked}|${saving}|${ui.planRot}`;
  // planRot: 폰 세로 화면의 "가로로 보기"(YS 12-14 18:11). 보기만 바꾸므로 저장·멈춤과 상관없이 누를 수 있다.
  if (planMemo.key !== ui.plan || planMemo.extra !== extra) planMemo = { key: ui.plan, extra, html: planHtml(ui.plan.plan, { msg: ui.plan.msg, note: ui.plan.note, actions: true, saving, locked, rotated: ui.planRot }) };
  return planMemo.html;
}

/** 지금 틀을 바꾸거나 저장할 수 없는 까닭(공용 화면이 멈춤·다른 창에 넘어감). 없으면 빈 글자(GPT 검수 G-1214-140429 B). */
function planLocked() {
  if (!engine) return '공용 화면이 준비되지 않았습니다.';
  if (engine.yielded) return '같은 방의 공용 화면이 다른 창에서 열려 여기서는 바꾸거나 저장할 수 없습니다.';
  if (engine.halted) return '공용 화면이 멈춰 바꾸거나 저장할 수 없습니다. 다시 연 뒤 짜 주세요.';
  return '';
}

/**
 * 저장이 서버에 닿았는지 본다(화면을 그릴 때마다. 엔진은 기록이 서버에 닿거나 실패하면 onChange로 다시 그리게 한다).
 * 판단은 ui/plan-save.js의 planSaveState(시험 tests/plan-save.test.js).
 *  - saved : "저장했습니다"를 띄우고 짜는 화면이 열려 있으면 닫는다. 앞에서 "확인하지 못했습니다"라고 했으면 바로잡는 문구로.
 *  - unsure: 공용 화면이 멈췄는데 저장이 든 기록은 이미 가는 중이었다. 단정하지 않고 "확인하지 못했습니다"라고 한 번 알리고
 *            늦게 오는 답을 계속 기다린다(GPT 검수 G-1214-144730 2). 멈춘 공용 화면이라 틀은 여전히 바꾸거나 다시 저장할 수 없다.
 *  - failed: 서버에 남지 않았다. "저장하지 못했습니다"를 띄우고 짜던 틀은 화면에 남긴다(GPT 검수 G-1214-140429 A·B).
 * 알림에는 'plan' 꼬리표를 단다. 저장을 새로 시작하면 앞 저장의 알림을 거두기 위해서다(planAct, G-1214-144730 1).
 */
function planSaveCheck() {
  const w = ui.planSave;
  if (w && w.failed) return;                          // 저장 못 함으로 끝났다(멈춘 공용 화면은 더 보내지 않는다). 다시 열 때까지 그대로 둔다
  const st = planSaveState(w, engine);
  if (!st || st === 'wait') return;
  const tell = (text) => { if (ui.plan) ui.plan = { ...ui.plan, msg: text, note: '' }; else notices.toast(text, 'plan'); };
  if (st === 'saved') {
    ui.planSave = null;
    if (ui.plan) ui.plan = null;
    notices.toast(w.unsure ? PLAN_SAVE_TEXT.savedLate : PLAN_SAVE_TEXT.saved, 'plan');
    return;
  }
  if (st === 'unsure') {
    if (w.unsure) return;                             // 이미 알렸다. 답이 올 때까지 기다린다
    ui.planSave = { ...w, unsure: true };
    tell(PLAN_SAVE_TEXT.unsure);
    return;
  }
  // failed: 상태는 남겨 둔다. 대기실 버튼이 서버에 없는 인원·라운드(이 화면 속 틀) 대신 "저장 못 함"을 보이고,
  // 멈춤 안내 띠에도 한 줄 남게 한다(GPT 검수 G-1214-152910 1·2).
  ui.planSave = { ...w, failed: true };
  tell(PLAN_SAVE_TEXT.failed);
}

/**
 * 대기실 "오늘 게임 짜기" 버튼 아래 작은 글자. 저장을 기다리거나 결과를 모를 때·못 했을 때는 그 상태를, 아니면 저장한 틀의 인원·라운드.
 * 저장이 확인되지 않았는데 이 화면 속 틀(engine.s.plan)의 인원을 보이면 서버에 없는 틀을 저장본으로 오인한다(GPT 검수 G-1214-152910 1).
 */
function planBtnSmall(sp) {
  const w = ui.planSave;
  const text = w ? (w.failed ? PLAN_SAVE_TEXT.failedBtn : w.unsure ? PLAN_SAVE_TEXT.unsureBtn : PLAN_SAVE_TEXT.savingBtn)
    : sp ? `${sp.n}명 · ${sp.R}라운드` : '';
  return text ? `<small>${esc(text)}</small>` : '';
}

/**
 * 멈춘 공용 화면의 위쪽 빨간 띠와 다른 창 안내에 붙이는 한 줄. 저장 결과를 모르거나 못 했을 때만.
 * 짜는 화면을 연 채라면 그 화면 아래 안내에 이미 있으므로 붙이지 않는다. 게임 고르기 등 다른 화면으로 옮겨도 확인할 길이 남게(G-1214-152910 2).
 */
function planSaveLine() {
  const w = ui.planSave;
  if (!w || ui.plan) return '';
  return w.failed ? PLAN_SAVE_TEXT.failedLine : w.unsure ? PLAN_SAVE_TEXT.unsureLine : '';
}

/**
 * 오늘 게임 짜기를 연다. 저장한 틀이 있으면 그것을, 없으면 지금 인원(탈락 기록 중이면 생존자)의 추천 틀을 연다.
 * 인원이 5~20명 밖이면(아직 다 안 들어왔거나 너무 많음) 가까운 값으로 열고 알린다. 아무도 안 들어왔으면 기본 17명.
 */
function openPlan(pub) {
  // 화면을 열 때마다 보통(안 돌린) 화면으로 시작한다(GPT 검수 G-1214-191727 3): 전에는 "가로로 보기"를 켠 채 닫으면
  // 다음에 열 때도 돌린 채로 열렸다. 돌린 화면은 보기만 바꾸는 것이라 틀·저장과는 상관없다.
  ui.planRot = false;
  const who = pub.eve ? '생존자' : '참가자';
  const now = pub.roster.filter((r) => !r.out).length;
  // 저장한 틀의 종류 목록이 라운드 수보다 길면(이 검사가 생기기 전에 저장된 것) 넘치는 칸은 버리고 읽는다(GPT 검수 G-1214-140429 C)
  const sp = engine.s.plan;
  const saved = sp ? checkPlan(Array.isArray(sp.picked) && Number.isInteger(sp.R) ? { ...sp, picked: sp.picked.slice(0, sp.R) } : sp) : null;
  // 저장 결과를 모르거나 못 한 채 멈췄으면(멈춘 화면에서도 열어 볼 수 있다) 이 화면 속 틀이 서버에 있다고 말하지 않는다(G-1214-152910 1)
  const w = ui.planSave;
  const lost = w && w.failed ? PLAN_SAVE_TEXT.failed : w && w.unsure ? PLAN_SAVE_TEXT.unsure : '';
  if (saved && saved.ok) {
    ui.plan = { plan: saved, msg: lost, note: saved.n !== now ? `저장한 틀은 ${saved.n}명 기준입니다(지금 ${who} ${now}명). 총 인원 ±로 맞출 수 있습니다.` : '' };
    return;
  }
  const n = now < MIN_PLAYERS ? 17 : Math.min(now, MAX_PLAYERS);
  const why = saved ? '저장한 틀을 읽지 못해 추천 틀로 보여 드립니다. ' : '';
  const off = n === now ? '' : now < MIN_PLAYERS ? `지금 ${who}가 ${now}명이라 기본 17명으로 보여 드립니다. 총 인원 ±로 맞추세요.` : `참가 인원은 ${MAX_PLAYERS}명까지라 ${MAX_PLAYERS}명으로 보여 드립니다.`;
  ui.plan = { plan: defaultPlan(n), msg: '', note: why + off };
}

/**
 * 오늘 게임 짜기 화면의 버튼(data-act가 plan-로 시작). 바꾸는 함수들은 늘 말이 되는 틀을 돌려주고, 막히면 앞의 틀 + 까닭(blocked)을,
 * 함께 바뀐 것은 notice를 붙인다(core/day-plan.js). 말이 되는 틀만 들고 있는다(시안 쪽과 같은 방식).
 */
function planAct(b) {
  const act = b.getAttribute('data-act');
  if (act === 'plan-open') { if (engine.pub && engine.pub.phase === 'lobby') openPlan(engine.pub); return; }
  if (!ui.plan) return;
  if (act === 'plan-close') { ui.plan = null; return; }                    // 저장을 기다리는 중이면 저장은 이어진다(ui.planSave)
  if (act === 'plan-rotate') { ui.planRot = !ui.planRot; return; }        // 보기만 돌린다(틀은 그대로). 저장 중·멈춤에도 된다
  if (ui.planSave || planLocked()) return;                                // 저장을 기다리는 중이거나 멈췄으면 닫기만 받는다
  if (act === 'plan-save') {
    // "저장했습니다"는 서버가 받아 준 뒤에 띄운다(planSaveCheck). 그래서 이 저장이 들어갈 기록 번호를 명령 전에 적어 둔다.
    const need = engine.nextCommitNo();
    // 앞 저장의 "저장했습니다"가 아직 떠 있으면 거둔다. 남겨 두면 이번 틀이 서버에 닿기 전인데도 저장된 것처럼 보인다(GPT 검수 G-1214-144730 1).
    // 'plan' 꼬리표가 붙은 안내만 거두고, 다른 버튼의 안내나 공용 버튼의 까닭은 그대로 둔다.
    notices.drop('plan');
    const r = engine.command('plan.save', { plan: planSaved(ui.plan.plan) });
    if (!r.ok) { ui.plan = { ...ui.plan, msg: r.error || '저장하지 못했습니다', note: '' }; return; }
    ui.planSave = { need };
    ui.plan = { ...ui.plan, msg: '', note: '' };
    return;
  }
  const p = ui.plan.plan;
  const d = Number(b.getAttribute('data-d')), r = Number(b.getAttribute('data-r'));
  let next = null;
  if (act === 'plan-players') next = setPlayers(p, p.n + d);
  else if (act === 'plan-rounds') next = setRounds(p, p.R + d);
  else if (act === 'plan-entry') next = adjustEntry(p, r, d);
  else if (act === 'plan-drop') next = adjustEntry(p, r + 1, -d);
  else if (act === 'plan-kind') next = setKind(p, r, p.kinds[r - 1] === 'prison' ? 'death' : 'prison');
  else if (act === 'plan-final') next = setFinal(p, p.final === 'bo3' ? 'one' : 'bo3');
  else if (act === 'plan-revive') { const a = Number(b.getAttribute('data-after')); next = setRevive(p, a ? { after: a, count: p.revive ? p.revive.count : 1 } : null); }
  else if (act === 'plan-revive-count' && p.revive) next = setRevive(p, { ...p.revive, count: p.revive.count + d });
  if (!next) return;
  const good = next.ok && Array.isArray(next.entries);
  // 아래 안내 줄: 이번에 함께 바뀐 것(notice) + 틀의 총 인원이 지금 명단과 다르면 그 차이(55-더). 차이는 다를 동안 계속 보인다.
  // 전에는 연 때만 보이고 아무 버튼이나 누르면 사라져, 같은 "없음"을 다시 눌러도 "지금 참가자 18명" 안내가 없어졌다(ChatGPT 3차 검수 G-1218-104759 2)
  ui.plan = { plan: good ? next : p, msg: next.blocked || (good ? '' : next.reason || '바꿀 수 없습니다.'), note: [next.notice, planCountNote(good ? next : p)].filter(Boolean).join(' ') };
}

/** 틀의 총 인원이 지금 명단(탈락 기록 중이면 생존자)과 다를 때 안내 줄에 남길 말. 같으면 빈 글자(55-더: 저장은 막지 않음) */
function planCountNote(plan) {
  const pub = engine.pub;
  if (!pub || !plan) return '';
  if (pub.rosterLocked) {
    const restart = pub.eve && engine.dealerResume()?.issue;
    const n = restart ? pub.roster.filter(r => !r.out).length : engine.s.rosterLock.members.length;
    const who = restart ? '지금 생존자' : '오늘 확정한 참가자';
    return plan.n !== n ? `계획은 ${plan.n}명, ${who}는 ${n}명입니다.` : '';
  }
  const who = pub.eve ? '생존자' : '참가자';
  const now = pub.roster.filter((r) => !r.out).length;
  return plan.n !== now ? `이 틀은 ${plan.n}명 기준입니다(지금 ${who} ${now}명). 총 인원 ±로 맞출 수 있습니다.` : '';
}

/** 탈락한 사람 옆에 붙이는 말: 몇 번째 게임에서 탈락했는지. 공용 화면에서 손으로 처리했으면 "직접 처리". */
const outLabel = (o) => (o && o.g ? `${o.n}번째 · ${o.g}` : '직접 처리');
/** 한 번 누르면 되묻는 글자로 바뀌고, 4초 안에 한 번 더 눌러야 실행되는 작은 버튼(명단의 내보내기, 탈락, 되살리기). */
const twoTap = (key, type, uid, label, askLabel, title) => `<button class="x ${label.length > 1 ? 'mark' : ''} ${ui.confirm === key ? 'danger' : ''}" data-confirm="${esc(key)}" ${cmd(type, { uid })} title="${title}">${ui.confirm === key ? askLabel : label}</button>`;

/**
 * 참가자 명단. 대기실(kick)에서는 내보내기 버튼이, 게임 고르기(pickable)에서는 이름을 눌러 고르는 버튼이 붙는다.
 * 탈락 기록 중에는 생존자를 위에, 탈락한 사람을 아래에 따로 보여 준다. 대기실에서는 이름 옆의 "탈락", "되살리기"로 손으로 고칠 수 있고,
 * 게임 고르기에서는 탈락한 사람을 고를 수 없다.
 */
// revive: 부활전 게임(meta.kind 'revive')의 참가자 고르기. 거꾸로 탈락한 사람만 고를 수 있고, 탈락 칸을 위에 둔다(QUESTIONS 56-바).
function rosterHtml(pub, { kick = false, pickable = null, revive = false } = {}) {
  const empty = pub.rosterLocked && !pub.roster.length ? '<p class="hint big">모두 나갔습니다. 새 모임은 새 방에서 시작해 주세요.</p>' : '';
  if (!pub.roster.length && !empty) return `<p class="hint big">아직 아무도 들어오지 않았습니다. 폰에서 위 주소를 열거나 방 코드를 입력하세요.</p>`;
  const eve = pub.eve;
  const item = (r) => {
    // 나간 사람은 명단에 기록만 남긴다. 접속 표시·되살리기·내보내기·선발 버튼은 붙이지 않는다.
    if (r.departed) return `<li class="out"><span class="who">${esc(r.name)}</span><span class="tag bad">탈주</span></li>`;
    const on = ui.online[r.id];
    const picked = pickable && pickable.includes(r.id);
    const inner = `<i class="dot ${on ? 'on' : ''}" title="${on ? '접속 중' : '끊김'}"></i><span class="who">${esc(r.name)}</span>${r.ready && !r.out && !pub.rosterLocked ? '<span class="tag ok">준비</span>' : ''}${r.out ? `<span class="tag bad">${esc(outLabel(eve.out[r.id]))}</span>` : ''}`;
    // 고를 수 없는 사람: 보통 게임은 탈락한 사람, 부활전은 살아 있는 사람(탈락 기록 중일 때만. 기록이 꺼져 있으면 모두 고를 수 있다)
    const off = revive ? !!eve && !r.out : r.out;
    // 부활전에서 못 고르는 살아 있는 사람은 줄을 긋지 않고 흐리게만(줄 그음은 "탈락"으로 읽힌다)
    if (pickable) return `<li><button class="pick ${picked ? 'sel' : ''} ${off ? (revive ? 'idle' : 'out') : ''}" ${off ? 'disabled' : ''} ${cmd('setup.toggle', { uid: r.id })}>${inner}</button></li>`;
    const mark = !eve || !kick ? '' : r.out ? twoTap(`in:${r.id}`, 'eve.in', r.id, '되살리기', '되살릴까요?', '탈락을 되돌립니다') : twoTap(`out:${r.id}`, 'eve.out', r.id, '탈락', '탈락 처리?', '이 참가자를 탈락으로 표시합니다');
    return `<li class="${r.out ? 'out' : ''}">${inner}${mark}${kick ? twoTap(`kick:${r.id}`, 'kick', r.id, '×', pub.rosterLocked ? '탈주 처리?' : '내보내기?', pub.rosterLocked ? '오늘 다시 참가할 수 없습니다' : '내보내기') : ''}</li>`;
  };
  const alive = pub.roster.filter((r) => !r.out), outs = pub.roster.filter((r) => r.out);
  if (pickable && revive && eve) {
    return `<h3 class="roster-sub">탈락 ${outs.length}명 <small>부활전에 나올 사람을 고르세요</small></h3><ul class="roster eve outs revive">${outs.map(item).join('')}</ul>`
      + `<h3 class="roster-sub">생존 ${alive.length}명 <small>부활전에는 나오지 않습니다</small></h3><ul class="roster eve">${alive.map(item).join('')}</ul>`;
  }
  if (kick && pub.rosterLocked) {
    for (const id of lobbyOutIds(pub)) {
      if (!pub.roster.some((r) => r.id === id)) outs.push({ name: nameOf(id), departed: true });
    }
  }
  return `${empty}<ul class="roster ${eve ? 'eve' : ''}">${alive.map(item).join('')}</ul>${outs.length ? `<h3 class="roster-sub">탈락 ${outs.length}명${pickable ? ' <small>고를 수 없습니다</small>' : ''}</h3><ul class="roster eve outs">${outs.map(item).join('')}</ul>` : ''}`;
}

/**
 * 지난 게임 기록(탈락 기록 중일 때 대기실에 보인다). 새 것이 위다. 게임마다 몇 명이 했고 누가 탈락했는지,
 * "순위 보기"를 누르면 그 게임의 순위표가 펼쳐진다. 공용 화면에서 손으로 탈락시키거나 되살린 것도 한 줄씩 남는다.
 */
function eveLogHtml() {
  const eve = engine.s.eve;
  if (!eve) return '';
  if (!eve.log.length) return `<h2>지난 게임 <small>아직 없습니다</small></h2>`;
  const rows = [...eve.log].reverse().map((e) => {
    if (e.k !== 'game') return `<li class="edit"><span class="tag quiet">${e.by === 'leave' ? '탈주' : '직접'}</span><span>${e.k === 'out' ? '탈락 처리' : '되살림'}: <b>${esc(nameOf(e.uid))}</b></span><small>${e.n ? `${e.n}번째 게임 뒤` : '첫 게임 전'}</small></li>`;
    const open = ui.openLog === e.n;
    const outs = Array.isArray(e.rv) ? (e.rv.length ? `<span class="tag ok">부활</span><span>${esc(e.rv.map(nameOf).join(', '))}</span>` : '<span class="tag quiet">부활 없음</span>')   // 부활전
      : e.out.length ? `<span class="tag bad">탈락</span><span>${esc(e.out.map(nameOf).join(', '))}</span>` : '<span class="tag quiet">탈락 없음</span>';
    const ranks = !open ? '' : `<ol class="ranks">${e.ranks.map((r) => `<li class="${r.ids.some((id) => e.out.includes(id)) ? 'out' : ''}"><span class="rank">${r.r === null ? '–' : r.r}</span><span class="who">${esc(r.name || r.ids.map(nameOf).join('·'))}</span><span class="note">${esc(r.l || '')}</span>${r.ids.some((id) => e.out.includes(id)) ? '<span class="tag bad">탈락</span>' : ''}</li>`).join('')}</ol>`;
    return `<li data-k="g${e.n}"><b class="no">${e.n}</b><b class="gname">${esc(e.name)}</b><small>${e.players.length}명</small>${outs}<button class="btn small" data-act="log" data-n="${e.n}">${open ? '순위 접기' : '순위 보기'}</button>${ranks}</li>`;
  }).join('');
  return `<h2>지난 게임 <small>${eve.games}개</small></h2><ol class="eve-log">${rows}</ol>`;
}

/** 소리·진동 점검 칸. 폰이 보낸 결과를 사람별로 보여 준다. */
function senseHtml(pub) {
  const sense = pub.check.sense;
  if (!sense) {
    return `<p>게임 중 자기 차례의 제한시간이 5초 남으면 그 사람 폰이 화면을 붉게 깜빡이면서 작은 경고음과 진동으로 알려 줍니다. 시작하기 전에 각자 폰에서 맞춰 봅니다.</p>
      ${btn('소리·진동 점검 시작', 'check.sense', {}, 'primary')}`;
  }
  const got = sense.got || {};
  const done = pub.roster.filter((r) => got[r.id]);
  const count = (fn) => done.filter((r) => fn(got[r.id])).length;
  const rows = pub.roster.map((r) => {
    const g = got[r.id];
    const tags = !g ? '<span class="tag quiet">확인 전</span>'
      : `<span class="tag ${g.s ? 'ok' : 'bad'}">소리 ${g.s ? '○' : '✕'}</span><span class="tag ${g.v ? 'ok' : g.v === null ? 'quiet' : 'bad'}">진동 ${g.v ? '○' : g.v === null ? '없음' : '✕'}</span>${g.w ? '' : '<span class="tag hot">화면</span>'}`;
    return `<li><span class="who">${esc(r.name)}</span>${tags}</li>`;
  }).join('');
  return `<ol class="steps">
      <li>폰에서 <b>경고 울려 보기</b>를 누릅니다.</li>
      <li>경고음이 <b>본인에게 들릴 만큼만</b> 폰의 볼륨을 맞춥니다.</li>
      <li>진동이 오는지 확인합니다. <b>아이폰은 브라우저에서 진동이 되지 않아</b> 소리와 화면 깜빡임으로만 알립니다.</li>
      <li>폰에서 결과를 누릅니다.</li>
    </ol>
    <p><b>확인 ${done.length} / ${pub.roster.length}명</b> · 소리 안 들림(✕) ${count((g) => !g.s)}명 · 진동 안 옴(✕) ${count((g) => g.v === false)}명 · 진동 없는 폰 ${count((g) => g.v === null)}명 · 화면 꺼짐 방지 안 됨(<span class="tag hot">화면</span>) ${count((g) => !g.w)}명</p>
    <ul class="sense-list">${rows}</ul>
    ${btn('처음부터 다시', 'check.sense', {})}`;
}

/**
 * 게임 중 공용 화면 아래의 버튼.
 * - 일시정지/재개
 * - 기다리지 않고 넘기기: 제한시간이 끝났을 때 앱이 하는 일을 지금 한다(예: "바로 다음 판", "시간 초과로 처리"). 지금 할 일이 있을 때만 그 일의 이름으로 보인다.
 * - 참가자 빼기: 도중에 그만두거나 폰이 꺼진 사람을 이 게임에서 뺀다(12/11 실전). 받을 줄 아는 게임(화면 파일의 dropList)에서만 보인다.
 *   누르면 아직 겨루는 사람들의 이름이 뜨고, 이름을 누르면 한 번 더 묻는다.
 * - 게임 중단: 결과 없이 대기실로.
 * 되돌릴 수 없는 버튼은 처음 누르면 아래 줄 전체가 "정말 할까요?" 확인 줄로 바뀐다(다른 버튼은 그동안 숨긴다).
 */
function forceInfoOf(view, pub) {
  if (pub.paused || !view.forceInfo) return null;
  return view.forceInfo(pub.game.view) || null;
}
function playControls(view, pub) {
  const info = forceInfoOf(view, pub);
  if (ui.confirm && ui.confirm.key === 'force' && !(info && info.confirm && info.label === ui.confirm.label)) ui.confirm = null;   // 그사이 할 일이 바뀌었으면 확인 줄을 닫는다
  const drops = !pub.paused && view.dropList ? view.dropList(pub.game.view) : [];      // 이 게임에서 뺄 수 있는 사람들
  if (ui.confirm && (ui.confirm.key === 'drop' || ui.confirm.key === 'drop1') && !(ui.confirm.key === 'drop' ? drops.length : drops.some((d) => d.uid === ui.confirm.uid))) ui.confirm = null;   // 그사이 뺄 사람이 없어졌으면 닫는다
  const c = ui.confirm;
  if (c && c.key === 'drop') {
    const who = drops.map((d) => {
      const note = d.note || (ui.online[d.uid] ? '' : '연결 끊김');
      return `<button class="btn" data-ask='${attr({ key: 'drop1', uid: d.uid })}'>${esc(d.name || nameOf(d.uid))}${note ? `<small class="tag quiet">${note}</small>` : ''}</button>`;
    }).join('');
    return `<div class="drop-sheet panel" role="dialog" aria-label="참가자 빼기"><h4>누구를 이 게임에서 뺄까요?</h4><div class="drop-list">${who}</div></div>
      <footer class="controls ask"><p class="ask-text"><b>참가자 빼기</b> · 위에서 이름을 누르면 한 번 더 묻습니다.</p>${btn('취소', 'ui.cancel', {})}</footer>`;
  }
  if (c && c.key === 'drop1') {
    return `<footer class="controls ask"><p class="ask-text"><b>${esc(nameOf(c.uid))} 님을 이 게임에서 뺄까요?</b> 이 게임이 끝날 때까지 되돌릴 수 없습니다. 다음 게임에는 그대로 참가할 수 있습니다.</p>${btn('취소', 'ui.cancel', {})}${btn('빼기', 'game.drop', { uid: c.uid }, 'danger')}</footer>`;
  }
  if (c && c.key === 'abort') {
    return `<footer class="controls ask"><p class="ask-text"><b>게임을 중단할까요?</b> 결과 없이 대기실로 돌아갑니다.</p>${btn('취소', 'ui.cancel', {})}${btn('중단하기', 'game.abort', {}, 'danger')}</footer>`;
  }
  if (c && c.key === 'force') {
    return `<footer class="controls ask"><p class="ask-text"><b>${esc(info.label)}</b> · 제한시간이 끝난 것처럼 지금 처리합니다. 실행할까요?</p>${btn('취소', 'ui.cancel', {})}${btn('실행', 'game.force', {}, 'danger')}</footer>`;
  }
  const force = !info ? '' : info.confirm ? askBtn(info.label, { key: 'force', label: info.label }) : btn(info.label, 'game.force', {});
  const pauseBtn = pub.wait ? '<button class="btn" disabled>자동 재개 대기</button>' : pub.paused ? btn('재개', 'game.resume', {}, 'primary')
    : pub.pausing ? '<button class="btn" disabled>멈추는 중…</button>'          // 누른 때보다 먼저 온 입력을 처리하는 0.3초 남짓(재검수 3차 ④)
    : btn('일시정지', 'game.pause', {});
  return `<footer class="controls">${pauseBtn}${force}${drops.length ? askBtn('참가자 빼기', { key: 'drop' }) : ''}${askBtn('게임 중단', { key: 'abort' }, 'ghost')}</footer>`;
}
/** 누르면 확인 줄을 여는 버튼. */
const askBtn = (label, ask, cls = '') => `<button class="btn ${cls}" data-ask='${attr(ask)}'>${esc(label)}</button>`;

/** 규칙 안내의 준비한 사람 칸: 명수, 과반 기준, 이름마다 준비 표시. */
function readyHtml(pub) {
  const picked = pub.setup.picked;
  const r = pub.rules;
  if (!r) return `<p class="hint">참가자 ${picked.length}명: ${esc(picked.map(nameOf).join(', '))}</p>`;
  const ok = new Set(r.ok);
  const { count, clock, note } = readyInfo(pub, screenNow(), true);
  if (!r.read) return `<div class="ready-box"><b>${count}</b> · ${clock || note}</div>`;
  return `<div class="ready-box"><p class="ready-count"><b>${count}</b> <span class="hint">${clock} ${note}</span></p>
    <ul class="ready-list">${picked.map(id => {
      const offline = engine.online && !ui.online[id];
      return `<li class="${offline ? 'offline' : ok.has(id) ? 'ok' : ''}"><i class="dot ${ui.online[id] ? 'on' : ''}"></i>${esc(nameOf(id))}${offline ? ' · 끊김' : ok.has(id) ? '<b>✓</b>' : ''}</li>`;
    }).join('')}</ul></div>`;
}

/** 규칙 안내에서 설명을 읽고 있는지. */
function voiceState(pub) {
  if (!pub.rules) return '';
  if (fast()) return '<span class="pill quiet">배속 중 자막</span>';
  if (!speech.supported) return '<span class="pill quiet">이 브라우저는 소리로 읽지 못합니다</span>';
  if (!speech.on) return '<span class="pill quiet">음성 안내 꺼짐</span>';
  if (!pub.rules.read) return `<span class="pill hot">🔊 설명 시간</span>`;
  const why = speech.lastEnd;                       // 소리가 안 났을 때 원인을 화면에 남긴다(실제 기기에서 확인할 때 쓴다)
  const trouble = why === 'blocked' ? '<span class="pill hot" title="브라우저가 소리를 막았습니다. 화면을 한 번 누른 뒤 설명 다시 읽기를 누르세요.">소리가 막힘 · 화면을 누르고 다시 읽기</span>'
    : why === 'error' ? '<span class="pill hot" title="이 기기의 브라우저가 소리로 읽지 못했습니다. 크롬이나 사파리로 열어 보세요.">이 기기에서 소리로 읽지 못함</span>' : '';
  return `<span class="pill ok">설명 끝</span>${trouble}`;
}

const SENSE_SPEECH = '소리와 진동을 점검합니다. 각자 폰에서 경고 울려 보기를 눌러 주세요. 경고음이 본인에게 들릴 만큼만 볼륨을 맞추고, 진동이 오는지 확인해 주세요. 아이폰은 진동이 되지 않아 소리와 화면 깜빡임으로만 알립니다. 확인했으면 폰에서 결과를 눌러 주세요.';

/** 결과 화면 아래 줄의 안내(탈락 기록 중일 때): 이 게임이 몇 번째로 남았고 누가 탈락으로 들어갔는지. */
function eveNoteHtml(auto) {
  const eve = engine.s.eve;
  const last = eve ? eve.log.filter((e) => e.k === 'game').pop() : null;
  if (!last) return '';
  if (auto) return `<p class="hint left eve-note">오늘 ${last.n}번째 경기 · 탈락 ${last.out.length}명</p>`;
  // 한 명만 남았으면(우승자가 정해졌으면) 대기실로 가는 순간 스코어카드가 공용 화면과 모든 폰에 뜬다는 것을 미리 알린다
  const fin = engine.cardAlive().length === 1 ? ' <b>대기실로를 누르면 오늘의 스코어카드가 공용 화면과 모든 폰에 뜹니다.</b>' : ' 더 떨어뜨리거나 되돌릴 사람은 대기실 명단에서 고칩니다.';
  // 부활전(기록 줄에 rv가 있음)은 탈락 대신 누가 돌아왔는지를 쓴다
  const what = Array.isArray(last.rv) ? (last.rv.length ? `부활 ${last.rv.length}명: ${esc(last.rv.map(nameOf).join(', '))}. 대기실 명단의 생존 칸으로 돌아갔습니다.` : '아무도 부활하지 못했습니다.')
    : last.out.length ? `탈락 ${last.out.length}명: ${esc(last.out.map(nameOf).join(', '))}.` : '이 게임은 탈락이 없습니다.';
  return `<p class="hint left eve-note"><b>${last.n}번째 게임으로 기록했습니다.</b> ${what}${fin}</p>`;
}

const newRoom = '<a class="btn small" href="?new=1" title="새 코드로 친구를 초대합니다. 지금 방과 기록은 남습니다.">새 방 만들기</a>';

function phaseHtml(pub, x) {
  const online = pub.roster.filter((r) => ui.online[r.id]).length;
  if (pub.phase === 'lobby') {
    const gb = engine.s.gb;
    if (gb?.show) return announcement(gb, nameOf, x.now, btn);
    const qr = rehearsal ? '' : joinQr();
    const eve = pub.eve;
    const alive = pub.roster.filter((r) => !r.out).length;
    // 탈락 기록을 켜고 끄는 버튼은 명단 제목 옆에 둔다(아래 버튼 줄은 폰 너비에서 세 개가 한계다)
    const eveBtn = eve ? `<button class="btn small ghost" data-ask='${attr({ key: 'eveEnd' })}'>탈락 기록 끝내기</button>`
      : `<button class="btn small" ${pub.roster.length ? '' : 'disabled'} ${pub.checkingRoster ? 'disabled' : ''} ${cmd('eve.start', {})} title="켜 두면 게임이 끝날 때마다 탈락한 사람과 순위가 이 방에 남고, 탈락한 사람은 다음 게임의 참가자에서 빠집니다">${rehearsal ? '첫 게임부터 탈락한 사람 기록' : '탈락 기록 시작'}</button>`;
    // 게임을 하나라도 기록했으면 "오늘 결과 보기"로 스코어카드를 연다(공용 화면에서만. 폰에는 우승자가 정해졌을 때만 간다)
    const scBtn = eve && eve.n ? `<button class="btn small sc-open" data-act="sc-open" title="오늘 지금까지의 라운드별 결과, 특별상, 사람별 성적을 공용 화면에 띄웁니다">오늘 결과 보기</button>` : '';
    // 오늘 게임 짜기(QUESTIONS 55): 저장한 틀이 있으면 버튼 안에 "17명 · 8라운드"를 작게. 참가자가 없어도 열 수 있다(미리 짜 두기)
    const sp = engine.s.plan;
    const resume = engine.dealerResume();
    const label = resume?.step && (resume.step.kind === 'final' ? '결승' : ['revive','revivalGroup'].includes(resume.step.kind) ? '부활전' : resume.step.round.no + '라운드');
    const restartReady = resume?.issue && engine.dealerRestartReady();
    const dealBtn = resume && !resume.issue
      ? btn(resume.step.kind === 'tiebreak' ? '동점 판정 이어서 하기' : label + '부터 이어서', 'dealer.resume', { serial: resume.serial }, 'primary')
      : sp && (!resume || restartReady) ? rehearsal && !pub.rosterLocked
        ? '<button class="btn primary" data-rehearsal-action="begin"' + (pub.checkingRoster ? ' disabled' : '') + '>리허설 시작</button>'
        : btn('계획대로 자동 추첨', 'dealer.start', {}, 'primary', !!pub.checkingRoster || !pub.roster.length) : '';
    const dealerPreview = resume
      ? resumePreview(resume, nameOf) + (resume.issue
        ? restartReady
          ? '<p class="hint">새 틀의 첫 라운드를 시작할 수 있어요. 오늘의 경기 기록과 갬빗은 그대로 유지합니다.</p>' + preview(sp, problemWith, engine.s.eve?.log)
          : alive >= MIN_PLAYERS && alive <= MAX_PLAYERS
            ? `<p class="hint">지금 인원(${alive}명)으로 오늘 게임 짜기를 다시 저장하면 새 틀로 시작할 수 있어요.</p>`
            : `<p class="hint">지금 인원(${alive}명)은 새 틀의 ${MIN_PLAYERS}~${MAX_PLAYERS}명 범위 밖입니다. 대기실에서 직접 진행해 주세요.</p>`
        : '')
      : sp ? preview(sp, problemWith, engine.s.eve?.log) : '';
    const planBtn = `<button class="btn small plan-open" data-act="plan-open" title="총 인원, 총 라운드, 라운드별 입장 인원, 감옥동/데스매치, 패자부활전, 결승 방식을 빈 스코어카드 위에서 정합니다">오늘 게임 짜기${planBtnSmall(sp)}</button>`;
    const head = eve ? `<h2 class="roster-head">생존 ${alive}명 <small>(탈락 ${lobbyOutIds(pub).length}명 · 접속 ${online}명)</small> ${planBtn}${scBtn}${settlementControl(gb, btn)}${eveBtn}</h2>` : `<h2 class="roster-head">참가자 ${pub.roster.length}명 <small>(접속 ${online}명)</small> ${planBtn}${eveBtn}</h2>`;
    const eveTip = eve ? '<p class="hint lobby-tip">게임이 끝나면 탈락한 사람이 아래 칸으로 내려가고 다음 게임의 참가자에서 빠집니다. 더 떨어뜨리거나 되돌릴 때는 이름 옆의 <b>탈락</b>, <b>되살리기</b>를 두 번 누르세요.</p>' : '';
    const rosterNote = pub.checkingRoster ? '준비한 분을 확인하고 있습니다…'
      : pub.rosterLocked ? `오늘 참가 명단이 정해졌습니다. ${planCountNote(sp)}`
      : pub.rosterLocked === false ? `준비 ${pub.roster.filter((r) => r.ready).length} / ${pub.roster.length}명 · ${rehearsal ? '탈락한 사람의 기록이나 첫 게임 설명을 시작하면' : '탈락 기록이나 첫 게임 설명이 시작되면'} 준비한 분만 오늘 참가합니다.` : '';
    const join = rehearsal ? rehearsal.lobby() : `<div class="join-box ${qr ? 'has-qr' : ''} ${eve ? 'compact' : ''}">${qr ? `<div class="join-qr" data-url="${esc(joinUrl())}">${qr}</div>` : ''}<div class="join-text"><p>${pub.rosterLocked ? '참가한 폰으로 다시 연결하세요' : '폰으로 들어오세요'}</p>${qr ? '<p class="hint">폰 카메라로 QR 코드를 찍거나, 방 코드를 넣으세요</p>' : ''}<p class="code xl">${esc(code)}</p><p class="url">${esc(joinUrl())}</p>${rehearsalLink}</div></div>`;
    const body = `<section class="lobby">${join}
      ${head}${dealerPreview}${pub.rosterLocked && !rehearsal ? '<p class="hint">지금 명단으로 계속할 수 있어요. 친구를 바꾸려면 새 방을 만들어 새 코드를 알려 주세요.</p>' : ''}${rosterNote ? `<p class="hint" role="status">${esc(rosterNote)}</p>` : ''}${rosterHtml(pub, { kick: true })}${eveTip}
      ${!rehearsal && pub.roster.length && !pub.sensed ? '<p class="hint lobby-tip">게임을 시작하기 전에 <b>시작 전 점검</b>에서 각자 폰의 경고음 볼륨과 진동을 맞춰 주세요.</p>' : ''}${eveLogHtml()}</section>`;
    if (rehearsal?.waiting) return `<section class="lobby">${join}<h2>준비 ${pub.roster.filter(r => r.ready).length} / ${pub.roster.length}명</h2>${rosterHtml(pub)}</section>
      <footer class="controls"><button class="btn" data-rehearsal-action="cancel">시작 취소</button></footer>`;
    if (ui.confirm && ui.confirm.key === 'eveEnd' && !eve) ui.confirm = null;
    if (ui.confirm && ui.confirm.key === 'eveEnd') {
      return `${body}
      <footer class="controls ask"><p class="ask-text"><b>탈락 기록을 끝낼까요?</b> 생존·탈락 표시와 지난 게임 기록${gb ? ', 갬빗' : ''}이 지워집니다. 참가자 명단은 그대로입니다.</p>${btn('취소', 'ui.cancel', {})}${btn('기록 끝내기', 'eve.end', {}, 'danger')}</footer>`;
    }
    const practice = rehearsal ? '' : `<a class="btn ghost left" href="bots.html?room=${esc(code)}" target="_blank" rel="noopener" title="혼자 시험할 때 쓰는 연습 상대를 새 창에서 들여보냅니다">연습 상대<span class="wide"> (혼자 시험용)</span></a>`;
    return `${body}
      <footer class="controls">${practice}${btn('시작 전 점검', 'check.open', {}, '', !pub.roster.length)}${rehearsal ? '' : newRoom}${btn('게임 고르기', 'setup.open', {}, sp ? '' : 'primary', !pub.roster.length)}${dealBtn}</footer>`;
  }
  if (pub.phase === 'check') {
    const secret = pub.check.secret, order = pub.check.order;
    const secretBox = !secret ? `<p>각 폰에 서로 다른 세 자리 번호를 보냅니다. 자기 폰에 번호가 하나만 보이는지 확인하세요.</p>${btn('번호 보내기', 'check.secret', {}, 'primary')}`
      : !secret.shown ? `<p>폰에 뜬 번호를 기억한 뒤 아래 버튼을 누르면 여기에 전체 번호가 나옵니다. 자기 번호와 같은지 대조하세요.</p>${btn('번호 공개해서 대조', 'check.reveal', {}, 'primary')}${btn('다시 보내기', 'check.secret', {})}`
        : `<ul class="codes">${pub.roster.map((r) => `<li><span class="who">${esc(r.name)}</span><b class="code">${esc(secret.codes[r.id] || '–')}</b></li>`).join('')}</ul>${btn('다시 보내기', 'check.secret', {})}`;
    const orderBox = !order ? `<p>모두가 동시에 버튼을 누르면 서버에 닿은 순서와 간격이 나옵니다.</p>${btn('순서 점검 시작', 'check.order', {}, 'primary')}`
      : `<p>${order.open ? '지금 폰의 버튼을 누르세요!' : '멈췄습니다.'} ${order.taps.length} / ${pub.roster.length}명</p>
        <ol class="taps">${order.taps.map((t, i) => `<li><span class="rank">${i + 1}</span><span class="who">${esc(nameOf(t.id))}</span><span class="note">${i === 0 ? '기준' : `+${(t.ms / 1000).toFixed(3)}초`}</span></li>`).join('')}</ol>
        ${btn('다시 하기', 'check.order', {}, 'primary')}${order.open ? btn('멈춤', 'check.orderStop', {}) : ''}`;
    return `<section class="check"><div class="panel"><h2>소리·진동 점검</h2>${senseHtml(pub)}</div><div class="panel"><h2>비밀 채널 점검</h2>${secretBox}</div><div class="panel"><h2>순서 점검</h2>${orderBox}</div></section>
      <footer class="controls">${btn('대기실로', 'check.close', {})}</footer>`;
  }
  if (pub.phase === 'setup') {
    const awaitingBots = rehearsal && !pub.rosterLocked && pub.roster.some(r => !r.ready);
    if (pub.dealer?.step.kind === 'revive') return drawHtml(pub.dealer, x) +
      '<footer class="controls">' + btn('멈추고 대기실로', 'setup.close', {}) + '</footer>';
    if (pub.dealer) return drawHtml(pub.dealer, x) +
      `<footer class="controls">${btn('추첨 취소 · 대기실로', 'setup.close', {})}${btn('바로 규칙 보기', 'dealer.advance', { serial: pub.dealer.serial }, 'primary', !!pub.dealer.issue)}</footer>`;
    const picked = pub.setup.picked;
    const meta = pub.setup.gameId ? GAMES.get(pub.setup.gameId).meta : null;
    const problem = meta ? problemWith(meta, picked.length) ||
      roleProblem(meta.id, pub.setup.role, picked.length, pub.roster.filter(r => !r.out).length) : '게임을 고르세요';
    // 지금 나갈 수 있는 인원(탈락 기록 중에는 생존자)에 맞춰 게임을 세 묶음으로 나눈다: 모두 함께 / 몇 명만 골라서 / 인원이 모자라 못 함(누를 수 없다)
    const eve = pub.eve;
    const n = pub.roster.filter((r) => !r.out).length;
    const who = eve ? '생존자' : '참가자';
    const played = {};
    if (eve) for (const e of engine.s.eve.log) if (e.k === 'game') played[e.id] = (played[e.id] || 0) + 1;
    // 부활전 게임(meta.kind 'revive')은 탈락한 사람끼리 하므로 탈락한 사람 수로 따지고, 따로 "부활전" 묶음에 둔다(QUESTIONS 56-바).
    // 탈락 기록이 꺼져 있으면 탈락한 사람이 없으니 참가자 전원으로 따진다(연습·시험용).
    const nOut = pub.roster.length - n;
    const isRevive = (m) => m.kind === 'revive';
    const fitOf = (m) => {
      const k = isRevive(m) && eve ? nOut : n;
      return !problemWith(m, k) ? 'all' : k >= m.minPlayers ? 'some' : 'none';
    };
    const card = (g, fit) => `<button class="game-card ${meta && meta.id === g.meta.id ? 'sel' : ''} ${fit === 'none' ? 'off' : ''}" ${fit === 'none' ? 'disabled' : ''} ${cmd('setup.game', { id: g.meta.id })}>
      <h3>${esc(g.meta.name)}</h3><p>${esc(g.meta.summary)}</p><span class="tags"><span class="tag">${g.meta.minPlayers === g.meta.maxPlayers ? `${g.meta.minPlayers}명` : `${g.meta.minPlayers}~${g.meta.maxPlayers}명`}</span><span class="tag quiet">${esc(g.meta.source)}</span>${fit === 'none' ? `<span class="tag bad">${isRevive(g.meta) && eve ? `탈락한 사람 ${g.meta.minPlayers - nOut}명 모자람` : `${g.meta.minPlayers - n}명 모자람`}</span>` : ''}${played[g.meta.id] ? `<span class="tag ok">오늘 ${played[g.meta.id]}번 함</span>` : ''}</span></button>`;
    const group = (fit, title) => {
      const list = GAME_LIST.filter((g) => !isRevive(g.meta) && fitOf(g.meta) === fit);
      return list.length ? `<h3 class="cards-head">${title} <small>${list.length}개</small></h3><div class="game-cards">${list.map((g) => card(g, fit)).join('')}</div>` : '';
    };
    // 부활전 묶음: 할 수 없으면(탈락한 사람이 모자라면) 카드를 누를 수 없게 같은 묶음 안에 둔다
    const revives = GAME_LIST.filter((g) => isRevive(g.meta));
    const reviveGroup = revives.length ? `<h3 class="cards-head">부활전 <small>${eve ? `탈락한 ${nOut}명 가운데 몇 명이 다시 살아날 기회를 두고 합니다` : '탈락 기록 중에는 탈락한 사람끼리 합니다'}</small></h3><div class="game-cards">${revives.map((g) => card(g, fitOf(g.meta))).join('')}</div>` : '';
    const cards = group('all', `${who} ${n}명이 모두 함께 하는 게임`) + group('some', `${n}명 가운데 몇 명만 골라서 하는 게임`) + reviveGroup + group('none', '지금 인원으로는 할 수 없는 게임');
    const revivePick = !!meta && isRevive(meta);
    const note = pub.rosterLocked === false ? `<p class="hint" role="status">${pub.checkingRoster ? '준비한 분을 확인하고 있습니다…' : '규칙 안내를 열면 대기실에서 준비한 분만 오늘 명단에 남습니다.'}</p>` : '';
    return `<section class="setup"><h2>게임 고르기</h2>${note}${cards}
      ${roleOptions(pub.setup, engine.s.gb, btn)}
      ${meta ? `<h2>참가자 고르기 <small>${picked.length}명 선택</small> ${btn(eve ? (revivePick ? '탈락자 전원' : '생존자 전원') : '전원', 'setup.all', {}, 'small')}${btn('비우기', 'setup.none', {}, 'small')}</h2>${rosterHtml(pub, { pickable: picked, revive: revivePick })}` : ''}
      ${problem ? `<p class="hint bad">${esc(problem)}</p>` : ''}</section>
      <footer class="controls">${btn('취소', 'setup.close', {})}${btn(pub.checkingRoster ? '명단 확인 중…' : awaitingBots ? '가상 참가자 준비 중…' : '규칙 안내로', 'setup.rules', {}, 'primary', !!problem || pub.checkingRoster || awaitingBots)}</footer>`;
  }
  if (pub.phase === 'rules') {
    if (['revivalGroup','tiebreak'].includes(pub.dealer?.step.kind)) return '<section class="game"><h2>' + esc(roundLine(pub.dealer.step)) + '</h2>' + (pub.dealer.step.kind === 'tiebreak' ? '<p>먼저 맞힌 사람 1점 · 먼저 두 번 맞히는 사람부터 순서가 정해져요. 아무도 못 맞힌 문제는 세지 않아요 · 갬빗 없음</p>' : '') + '<p>참가자 연결 확인 뒤 바로 시작합니다.</p></section>' +
      '<footer class="controls">' + btn('멈추고 대기실로', 'rules.back', {}) + '</footer>';
    const meta = GAMES.get(pub.setup.gameId).meta;
    const guide = guideView(meta, pub.setup.picked.length, pub.setup, pub.rules);
    const route = roundLine(pub.dealer?.step, meta.id);
    const blocked = !!pub.wait || (!pub.rules?.waitExpired && !!pub.rules?.offlineCount);
    return `<section class="rules ${pub.rules?.read ? 'discussing' : 'teaching'}"><div class="rules-top"><div class="rules-title"><div class="g-head"><h2>${esc(meta.name)}</h2>${voiceState(pub)}</div>${route ? `<p class="lesson-route">${esc(route)}</p>` : ''}</div>${readyHtml(pub)}</div>${guide.html}</section>
      <footer class="controls">${btn(pub.dealer ? '자동 종료 · 직접 고르기' : '뒤로', 'rules.back', {}, 'left')}${pub.rules ? btn('설명 다시 읽기', 'rules.reread', {}) : ''}${btn('지금 시작', 'rules.start', {}, 'primary', blocked)}</footer>`;
  }
  if (pub.phase === 'play') {
    const view = VIEWS[pub.game.id];
    // 멈춘 동안에는 암기 문제나 선착순 판을 더 볼 수 없도록 가린다.
    if (pub.pausedBy === 'connection') return `<section class="game center"><h2>게임을 잠시 멈췄어요</h2><p>연결이 돌아오면 남은 시간부터 이어집니다.</p></section>${playControls(view, pub)}`;
    return `<section class="game g-${pub.game.id}">${['revivalGroup','tiebreak'].includes(pub.dealer?.step.kind) ? '<p>' + esc(roundLine(pub.dealer.step)) + '</p>' : ''}${view.publicHtml(pub.game.view, x)}</section>
      ${playControls(view, pub)}`;
  }
  if (pub.phase === 'result') {
    const view = VIEWS[pub.game.id];
    const d = pub.dealer;
    const auto = d && !d.issue;
    const forward = auto && !d.rest ? btn(d.until ? '결과 더 보기' : '자동 진행 재개', 'dealer.hold', { serial: d.serial }) +
      btn(d.champion ? '오늘의 기록 보기' : '지금 추첨', 'dealer.advance', { serial: d.serial }, 'primary') : '';
    return `${resultBanner(pub, x)}<section class="game g-cols even">${resultHtml(pub.result, nameOf)}<div class="final g-${pub.game.id}">${view.publicHtml(pub.game.view, x)}</div></section>
      <footer class="controls">${eveNoteHtml(auto)}${auto || rehearsal ? '' : newRoom}${btn(auto && !d.champion ? '멈추고 대기실로' : '대기실로', 'result.close', {}, auto ? '' : 'primary')}${forward}</footer>`;
  }
  return '';
}

app.addEventListener('change', ev => {
  if (rehearsal && ev.target.dataset.rehearsal) rehearsal.change(ev.target);
});
app.addEventListener('click', (ev) => {
  primeSound();
  primeSpeech();                                                      // 브라우저는 화면을 누른 뒤에만 소리를 내게 한다
  const action = ev.target.closest('[data-rehearsal-action]');
  if (rehearsal && action) return rehearsal.action(action.dataset.rehearsalAction);
  if (ev.target.closest('[data-act="voice"]')) { if (toggleSpeech(!rehearsal) && !fast() && !isReading()) say('음성 안내를 켰습니다.'); render(); return; }
  const sc = ev.target.closest('[data-act^="sc-"]');                // 오늘의 스코어카드: 열기, 쪽 넘기기, 닫기(이 화면 안에서만 바뀐다)
  if (sc) {
    const kind = sc.getAttribute('data-act');
    ui.card = kind === 'sc-close' ? null : kind === 'sc-page' ? Number(sc.getAttribute('data-p')) || 0 : 0;
    render();
    return;
  }
  const pb = ev.target.closest('[data-act^="plan-"]');               // 오늘 게임 짜기: 열기, 설정 바꾸기, 저장, 닫기(planAct)
  if (pb) { if (!pb.disabled) planAct(pb); render(); return; }
  const logBtn = ev.target.closest('[data-act="log"]');
  if (logBtn) { const n = Number(logBtn.getAttribute('data-n')); ui.openLog = ui.openLog === n ? null : n; render(); return; }   // 지난 게임의 순위 보기/접기
  const ask = ev.target.closest('[data-ask]');
  if (ask) {                                                          // 되돌릴 수 없는 버튼: 확인 줄을 연다. 8초 안에 고르지 않으면 닫힌다
    const c = JSON.parse(ask.getAttribute('data-ask'));
    ui.confirm = c;
    render();
    setTimeout(() => { if (ui.confirm === c) { ui.confirm = null; render(); } }, c.key === 'drop' ? 20000 : 8000);   // 이름을 고르는 목록은 조금 더 오래 열어 둔다
    return;
  }
  const el = ev.target.closest('[data-cmd]');
  if (!el || el.disabled || !engine) return;
  const key = el.getAttribute('data-confirm');
  if (key && ui.confirm !== key) {                        // 두 번 눌러야 실행되는 버튼
    ui.confirm = key;
    render();
    setTimeout(() => { if (ui.confirm === key) { ui.confirm = null; render(); } }, 4000);
    return;
  }
  ui.confirm = null;
  const { type, payload } = JSON.parse(el.getAttribute('data-cmd'));
  if (type === 'ui.cancel') return render();
  if (rehearsal && type === 'eve.start' && !engine.pub.rosterLocked && engine.pub.roster.some(r => !r.ready))
    return rehearsal.action('record');
  const result = engine.command(type, payload || {});
  if (!result.ok) toast(result.error || '실행하지 못했습니다');
  else { if (type === 'check.sense') say(SENSE_SPEECH); render(); }
});

const remindHost = roundReminder('host', sec => {
  if (sec > 5) say(`숫자 제출 마감까지 ${sec}초 남았습니다.`);
});
startTicker(app, screenNow, () => render(), () => conn.serverNow(), ms => {
  if (!fast() && engine?.connected && !engine.halted && !engine.yielded) remindHost(code, engine.pub, ms);
});
keepAwake((on) => { if (ui.awake !== on) { ui.awake = on; render(); } });
boot();
