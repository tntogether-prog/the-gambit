// 관리자 화면. 공용 화면을 열어 줄 일회용 코드를 만들고, 허락한 기기를 보고 끊는다.
// 구글 계정으로 로그인한 사람 가운데 서버의 admins 목록에 있는 계정만 쓸 수 있다(판정은 서버 규칙이 한다).
// 코드는 이 화면에 뜬다. 문자나 메일로 보내지 않는다. 코드 옆에 QR(사이트 주소 + 코드)을 함께 띄워서, 공용 화면으로 쓸 기기가 카메라로 찍기만 하면 바로 공용 화면이 열리게 한다.
// 맨 아래에는 서버에 남아 있는 방 목록을 보여 주고 지울 수 있게 한다(질문 47). 공용 화면이 꺼진 뒤 오래된 방(CONFIG.room.keepMs)은
// 이 화면을 열 때와 열어 둔 동안 몇 분마다 저절로 지운다. Firebase 무료 요금제에는 서버가 혼자 도는 기능이 없어서 관리자 화면이 맡는다.

import { CONFIG } from '../config.js';
import { connect, transportName } from '../core/transport.js';
import { L, P, isDenied, roomInfo, hostState, roomLive, roomStale, staleRooms, sweepRooms, dropEndedGrant, dropOldCode } from '../core/room.js';
import { SERVER_TS, randomCode } from '../core/util.js';
import { morph, esc, leftText, inAppBrowser, BUILD } from './dom.js';
import { qrSvg } from './qr.js';

const app = document.getElementById('app');
const ui = { stage: 'boot', me: null, error: null, codes: null, hosts: null, busy: false, confirm: null, toast: null, shown: null,
  rooms: null,          // 서버에 있는 방 목록(core/room.js의 roomInfo 모양). null이면 아직 못 읽음, 'denied'면 서버 규칙이 관리자에게 방 목록을 열어 주지 않음(새 규칙을 게시하기 전)
  roomsAt: null,        // 방 목록을 마지막으로 읽은 때
  roomAsk: null,        // "이 방을 지울까요?"를 띄운 방 코드
  swept: null,          // 이 화면이 마지막으로 저절로 지운 것 { n, at }. 알림은 몇 초 뒤 사라지므로 방 목록 칸에도 한 줄 남긴다
  loadingRooms: false };
let conn = null;
const onRelay = transportName(CONFIG) !== 'Firebase';
const now = () => (conn ? conn.serverNow() : Date.now());
const site = new URL('.', location.href);                  // 이 화면이 있는 폴더가 곧 사이트 주소다(실제 주소에서는 tntogether-prog.github.io/the-gambit)
const siteText = (site.host + site.pathname).replace(/\/$/, '');
const siteHtml = esc(siteText).replace(/\//, '/</span><span>');   // 좁은 화면에서는 "tntogether-prog.github.io/" 와 "the-gambit" 사이에서만 줄을 바꾼다
const hostUrl = (code) => new URL(`host.html?key=${code}&go=1`, site).href;   // 찍으면 코드를 넣은 채로 공용 화면이 열리는 주소
const qr = { code: null, svg: '' };                         // 화면을 1초마다 다시 그리므로 QR 그림은 코드가 바뀔 때만 새로 만든다

async function boot() {
  try {
    conn = await connect(CONFIG, { name: 'gambit-admin' });
    let me = await conn.adminUser();
    const key = new URLSearchParams(location.search).get('key');
    if (!me && onRelay && key) me = await conn.adminSignIn(key);
    if (me) return enter(me);
    ui.stage = 'login';
  } catch (err) { fail(err); ui.stage = 'login'; }
  return render();
}

/** 오류를 사람이 읽을 말로 바꾼다. */
function fail(err) {
  console.error(err);
  const code = String((err && err.code) || '');
  const raw = String((err && err.message) || err);
  if (/popup-closed-by-user|cancelled-popup-request|user-cancelled/.test(code)) ui.error = null;
  else if (/popup-blocked/.test(code)) ui.error = '브라우저가 로그인 창을 막았습니다. 팝업을 허용하거나 크롬, 삼성 인터넷, 사파리에서 다시 열어 주세요.';
  else if (/operation-not-allowed/.test(code)) ui.error = '구글 로그인이 꺼져 있습니다. Firebase 콘솔 → Authentication → 로그인 방법에서 Google을 켜 주세요.';
  else if (/unauthorized-domain/.test(code)) ui.error = '이 사이트 주소가 허용 목록에 없습니다. Firebase 콘솔 → Authentication → 설정 → 승인된 도메인에 이 주소를 추가해 주세요.';
  else if (/network-request-failed/.test(code)) ui.error = '인터넷 연결을 확인해 주세요.';
  else if (isDenied(err)) ui.error = onRelay ? '관리자 열쇠가 맞지 않거나, 이 시험 서버가 잠금 없이 켜져 있습니다(node server/relay.js --lock 으로 켜면 관리자 화면을 씁니다).' : '서버가 거절했습니다.';
  else ui.error = code ? `${raw} [${code}]` : raw;
}

async function enter(me) {
  ui.me = me; ui.error = null;
  let ok = false;
  try { ok = (await conn.get(L.admin(me.uid))) === true; } catch (err) {
    if (!isDenied(err)) { fail(err); ui.stage = 'login'; return render(); }
    ui.stage = 'norules';                                   // 자기 등록 여부를 읽는 것조차 거절되면 서버에 옛 규칙이 게시되어 있는 것이다
    return render();
  }
  if (!ok) { ui.stage = 'notadmin'; return render(); }
  ui.stage = 'run';
  conn.onValue(L.codes, (v) => { noteUsed(v || {}); ui.codes = v || {}; tidy(); render(); }, (err) => { fail(err); render(); });
  conn.onValue(L.hosts, (v) => {
    const first = ui.hosts === null;
    ui.hosts = v || {};                                     // 방 목록의 켜짐·꺼짐은 그릴 때마다 이것과 지금 시각으로 다시 구한다(roomLive)
    tidy();
    if (first) loadRooms();                                 // 방마다 공용 화면이 켜져 있는지 알아야 오래된 방을 가릴 수 있으므로, 허락 기록을 받은 뒤에 방 목록을 읽는다
    render();
  }, (err) => { fail(err); render(); });
  setInterval(() => { if (ui.stage === 'run') render(); }, 1000);
  setInterval(tidy, 60000);
  setInterval(() => { if (ui.stage === 'run' && document.visibilityState !== 'hidden') loadRooms(); }, CONFIG.room.sweepMs || 600000);
  return render();
}

/** 지금 쓸 수 있는 코드(아직 안 쓰였고 시간이 남은 것 가운데 가장 늦게 끝나는 것). */
function activeCode() {
  let best = null;
  for (const [code, rec] of Object.entries(ui.codes || {})) {
    if (!rec || rec.used || typeof rec.exp !== 'number' || rec.exp <= now()) continue;
    if (!best || rec.exp > best.exp) best = { code, exp: rec.exp };
  }
  return best;
}

/** 화면에 띄워 둔 코드가 방금 쓰였으면 알린다. */
function noteUsed(next) {
  const code = ui.shown;
  if (!code || !next[code] || !next[code].used) return;
  ui.shown = null;
  toast('코드가 쓰였습니다. 아래 "공용 화면으로 쓰는 기기"에 보입니다.');
}

function liveHosts() {
  return Object.entries(ui.hosts || {})
    .filter(([, g]) => g && typeof g.until === 'number' && g.until > now())
    .map(([uid, g]) => ({ uid, ...g }))
    .sort((a, b) => (b.at || 0) - (a.at || 0));
}

/**
 * 끝난 것을 치운다: 시간이 지난 허락 기록, 그리고 살아 있는 허락이 쓰고 있지 않은 지난 코드.
 * 받아 둔 목록(ui.hosts, ui.codes)으로 고르기만 하고, 지울 때는 하나씩 트랜잭션으로 서버의 지금 값을 다시 본다(core/room.js의 dropEndedGrant, dropOldCode).
 * 고른 뒤 지우기 전에 같은 기기가 새로 허락받으면 그 새 기록을 지우지 않으려는 것이다(ChatGPT 검수 B4). 지난 코드는 끝난 지 2분이 지나야 지운다.
 * 목록이 바뀔 때마다 불리므로, 앞의 정리가 끝나기 전에는 새로 시작하지 않는다.
 */
let tidying = false;
async function tidy() {
  if (tidying || ui.stage !== 'run' || !ui.codes || !ui.hosts) return;
  tidying = true;
  try {
    const t = now();
    const grace = CONFIG.lock.codeGraceMs || 120000;
    const live = (g) => !!g && typeof g.until === 'number' && g.until > now();
    const inUse = (code) => Object.values(ui.hosts || {}).some((g) => live(g) && g.code === code);   // 지울 때의 최신 목록으로 다시 본다
    const jobs = [];
    for (const [uid, g] of Object.entries(ui.hosts)) if (!live(g)) jobs.push(dropEndedGrant(conn, uid, now));
    for (const [code, rec] of Object.entries(ui.codes)) {
      if (!inUse(code) && (!rec || typeof rec.exp !== 'number' || rec.exp <= t - grace)) jobs.push(dropOldCode(conn, code, now, inUse, grace));
    }
    await Promise.allSettled(jobs);                         // 정리는 실패해도 해가 없다. 다음 정리 때 다시 한다
  } finally { tidying = false; }
}

/**
 * 서버의 방 목록을 한 번 읽고, 오래된 방을 지운다.
 * 실시간으로 지켜보지 않고 한 번씩만 읽는다: 게임 중인 방은 1초에도 여러 번 바뀌므로 지켜보면 관리자 폰이 그 내용을 계속 내려받게 된다.
 * 읽기가 거절되면 서버에 아직 방 목록을 열어 주는 규칙이 게시되지 않은 것이다(12.12-6까지의 규칙). 그때는 목록 자리에 안내만 띄운다.
 */
async function loadRooms() {
  if (ui.loadingRooms || ui.stage !== 'run' || ui.hosts === null) return;
  ui.loadingRooms = true; render();
  try {
    const all = (await conn.get(P.rooms)) || {};
    const list = Object.entries(all).map(([code, room]) => roomInfo(code, room));
    ui.rooms = list; ui.roomsAt = now();
    const { keepMs, liveMs } = CONFIG.room;
    const stale = staleRooms(list, ui.hosts, now(), keepMs, liveMs);   // 받아 둔 목록으로 고르고
    if (stale.length) {
      // 지울 때는 방마다 서버의 지금 값으로 다시 판단한다. 그사이 다시 쓰인 방은 남는다(검수 B1). 허락 기록과 시각도 그 순간의 것을 쓴다
      const gone = await sweepRooms(conn, stale, (info) => roomStale(info, ui.hosts, now(), keepMs, liveMs));
      ui.rooms = ui.rooms.filter((r) => !gone.includes(r.code));
      if (gone.includes(ui.roomAsk)) ui.roomAsk = null;
      if (gone.length) {
        ui.swept = { n: gone.length, at: now() };
        toast(`오래된 방 ${gone.length}개를 지웠습니다`);
      }
    }
  } catch (err) {
    if (isDenied(err)) ui.rooms = 'denied'; else fail(err);
  }
  ui.loadingRooms = false;
  render();
}

async function act(name, arg) {
  if (ui.busy) return;
  ui.busy = true; ui.error = null; render();
  try {
    if (name === 'login') await enter(await conn.adminSignIn());
    else if (name === 'logout') { await conn.adminSignOut(); location.replace(location.pathname); return; }   // 주소에 붙은 것(시험 서버의 열쇠)을 떼고 다시 연다
    else if (name === 'recheck') await enter(ui.me);
    else if (name === 'copy') { await navigator.clipboard.writeText(ui.me.uid); toast('복사했습니다'); }
    else if (name === 'make') ui.shown = await makeCode();
    else if (name === 'self') {                             // 이 기기를 공용 화면으로: 코드를 만들어 이 브라우저의 공용 화면 쪽(익명 접속자)이 바로 쓴다
      const code = await makeCode();
      location.href = `host.html?key=${code}&go=1`;
      return;
    } else if (name === 'drop') {
      const cur = activeCode();
      if (cur) await conn.set(L.code(cur.code), null);
      ui.shown = null;
    } else if (name === 'ask') ui.confirm = arg;
    else if (name === 'cancel') { ui.confirm = null; ui.roomAsk = null; }
    else if (name === 'rooms') { ui.busy = false; await loadRooms(); }   // 새로 고침(오래된 방 정리도 함께 한다)
    else if (name === 'askRoom') ui.roomAsk = arg;
    else if (name === 'delRoom') {                          // 손으로 지우기: 켜져 있는 방도 지울 수 있다(확인 줄에서 경고한다)
      await conn.set(P.room(arg), null);
      if (Array.isArray(ui.rooms)) ui.rooms = ui.rooms.filter((r) => r.code !== arg);
      ui.roomAsk = null;
      toast(`${arg} 방을 지웠습니다`);
    }
    else if (name === 'cut') {
      const g = (ui.hosts || {})[arg];
      const map = { [L.host(arg)]: null };
      if (g && typeof g.code === 'string' && (ui.codes || {})[g.code]) map[L.code(g.code)] = null;   // 코드도 지워야 그 기기가 같은 코드로 다시 허락받지 못한다
      await conn.update(map);
      ui.confirm = null;
      toast('끊었습니다');
    }
  } catch (err) { fail(err); }
  ui.busy = false;
  render();
}

/** 일회용 코드를 하나 만든다. 안 쓴 예전 코드는 없앤다(살아 있는 코드는 한 번에 하나뿐이다). */
async function makeCode() {
  const map = {};
  for (const [code, rec] of Object.entries(ui.codes || {})) if (rec && !rec.used) map[L.code(code)] = null;
  const code = randomCode(CONFIG.lock.codeLen);
  map[L.code(code)] = { exp: now() + CONFIG.lock.codeMs, by: ui.me.uid, at: SERVER_TS };
  await conn.update(map);
  return code;
}

function toast(text) { ui.toast = text; render(); setTimeout(() => { if (ui.toast === text) { ui.toast = null; render(); } }, 3500); }

function when(ts) {
  if (typeof ts !== 'number') return '';
  const d = new Date(ts), t = new Date();
  const days = Math.round((new Date(t.getFullYear(), t.getMonth(), t.getDate()) - new Date(d.getFullYear(), d.getMonth(), d.getDate())) / 86400000);
  const day = days === 0 ? '오늘' : days === 1 ? '어제' : days === -1 ? '내일' : `${d.getMonth() + 1}월 ${d.getDate()}일`;
  return `${day} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

const PHASE = { lobby: '대기실', check: '시작 전 점검', setup: '게임 고르는 중', rules: '규칙 안내', play: '게임 중', result: '결과 화면' };
/** 남길 시간을 사람 말로(24시간, 3일). */
function span(ms) { const h = Math.round(ms / 3600000); return h % 24 === 0 && h >= 48 ? `${h / 24}일` : `${h}시간`; }

/** "서버에 있는 방" 칸. 켜져 있는 방을 위에, 그다음은 마지막으로 켜져 있던 때가 늦은 순서로. */
function roomsHtml() {
  const keep = CONFIG.room.keepMs;
  const rule = keep > 0
    ? `공용 화면이 꺼진 뒤 <b>${span(keep)}</b>이 지난 방은 이 화면을 열 때 저절로 지웁니다. 공용 화면이 켜져 있는 방은 지우지 않습니다.`
    : '저절로 지우지 않습니다. 필요 없는 방은 여기서 지워 주세요.';
  const head = `<div class="top"><h3>서버에 있는 방${Array.isArray(ui.rooms) ? ` <span class="hint">${ui.rooms.length}개</span>` : ''}</h3>
    <button class="btn small" data-act="rooms" ${ui.loadingRooms || ui.rooms === 'denied' ? 'disabled' : ''}>${ui.loadingRooms ? '읽는 중…' : '새로 고침'}</button></div>`;
  if (ui.rooms === 'denied') {
    return `<div class="panel admin-rooms">${head}<p class="keep">방 목록은 Firebase 콘솔에 새 서버 규칙을 게시한 뒤에 보입니다(안내: docs/FIREBASE_SETUP.md 6절).</p></div>`;
  }
  if (!Array.isArray(ui.rooms)) return `<div class="panel admin-rooms">${head}<p class="hint">불러오는 중…</p></div>`;
  const t = now();
  const list = ui.rooms.map((r) => ({ ...r, on: roomLive(r, ui.hosts, t, CONFIG.room.liveMs), label: hostState(r.code, r.hostUid, ui.hosts).label }))
    .sort((a, b) => (b.on - a.on) || ((b.last || 0) - (a.last || 0)));
  const rows = list.map((r) => {
    const what = [r.phase ? PHASE[r.phase] || r.phase : '상태 모름', r.phase === 'play' || r.phase === 'rules' || r.phase === 'result' ? r.game : '', `참가자 ${r.players}명`, r.games ? `탈락 기록 게임 ${r.games}개` : ''].filter(Boolean).join(' · ');
    const end = r.on ? '공용 화면이 켜져 있어 지우지 않음'
      : keep > 0 && typeof r.last === 'number' ? (r.last + keep <= now() ? '곧 지워짐' : `${when(r.last + keep)}에 저절로 지워짐`) : '';
    const times = [when(r.createdAt) ? `${when(r.createdAt)}에 만듦` : '', !r.on && when(r.last) ? `마지막으로 켜져 있던 때 ${when(r.last)}` : '', end].filter(Boolean).join(' · ');
    const lost = [r.players ? `참가자 명단(${r.players}명)` : '', r.games ? `탈락 기록(게임 ${r.games}개)` : ''].filter(Boolean).join('과 ');
    const ask = ui.roomAsk === r.code
      ? `<div class="admin-ask ${r.on ? 'hot' : ''}"><span>${r.on ? '<b>지금 공용 화면이 켜져 있는 방입니다.</b> 지우면 진행 중인 게임이 멈추고 참가자 화면이 닫힙니다. ' : ''}${esc(r.code)} 방을 지울까요?${lost ? ` ${esc(lost)}도 함께 사라집니다.` : ''} 되돌릴 수 없습니다.</span>
          <div class="row left"><button class="btn small" data-act="cancel">취소</button><button class="btn small danger" data-act="delRoom" data-arg="${esc(r.code)}" ${ui.busy ? 'disabled' : ''}>지우기</button></div></div>`
      : `<div class="row left"><button class="btn small danger" data-act="askRoom" data-arg="${esc(r.code)}">지우기</button></div>`;
    return `<div class="admin-room" data-room="${esc(r.code)}"><div class="top"><b class="code">${esc(r.code)}</b>
        <span class="pill ${r.on ? 'ok' : 'quiet'}">${r.on ? `공용 화면 켜짐${r.label ? ` · ${esc(r.label)}` : ''}` : '꺼져 있음'}</span></div>
      <span>${esc(what)}</span><span class="hint">${esc(times)}</span>${ask}</div>`;
  }).join('');
  const swept = ui.swept ? `<p class="keep">${esc(when(ui.swept.at))}에 오래된 방 ${ui.swept.n}개를 지웠습니다.</p>` : '';
  return `<div class="panel admin-rooms">${head}<p class="hint keep">${rule}</p>${swept}${rows || '<p class="hint">서버에 남은 방이 없습니다.</p>'}</div>`;
}

function html() {
  const err = ui.error ? `<p class="hint bad">${esc(ui.error)}</p>` : '';
  const toastHtml = ui.toast ? `<div class="toast">${esc(ui.toast)}</div>` : '';
  if (ui.stage === 'boot') return `<main class="center-page"><p class="hint">불러오는 중…</p></main>`;
  if (ui.stage === 'login') {
    const inapp = inAppBrowser();
    return `<main class="center-page"><h1>관리자</h1>
      <button class="btn wide admin-google" data-act="login" ${ui.busy ? 'disabled' : ''}><span class="admin-gdot"></span>Google 계정으로 로그인</button>
      <p class="hint">관리자로 등록된 계정만 들어올 수 있습니다</p>
      ${inapp ? '<p class="hint bad">앱 안의 브라우저에서는 구글 로그인이 막힐 수 있습니다. 크롬, 삼성 인터넷, 사파리에서 열어 주세요.</p>' : ''}${err}</main>`;
  }
  if (ui.stage === 'notadmin' || ui.stage === 'norules') {
    const why = ui.stage === 'norules'
      ? '<p class="keep">서버에 새 규칙(잠금)이 아직 게시되지 않았습니다. 아래 값을 관리자로 등록하고 새 규칙을 게시한 뒤 "다시 확인"을 눌러 주세요.</p>'
      : '<p class="keep">이 계정은 관리자로 등록되어 있지 않습니다.</p>';
    return `<main class="center-page"><h1>관리자</h1>${why}
      <div class="panel admin-uid"><span class="hint">이 계정의 식별값</span><b class="code">${esc(ui.me.uid)}</b><button class="btn small" data-act="copy">복사</button></div>
      <p class="hint keep">Firebase 콘솔 → Realtime Database → 데이터에서 <b>admins</b> 아래에 이 식별값을 이름으로, <b>true</b>를 값으로 넣으면 이 계정이 관리자가 됩니다.</p>
      <div class="row"><button class="btn primary" data-act="recheck" ${ui.busy ? 'disabled' : ''}>다시 확인</button><button class="btn" data-act="logout">로그아웃</button></div>${err}${toastHtml}</main>`;
  }
  const cur = activeCode();
  if (cur && qr.code !== cur.code) {
    qr.code = cur.code;
    try { qr.svg = qrSvg(hostUrl(cur.code), { label: '공용 화면을 여는 QR 코드' }); } catch (err) { console.error(err); qr.svg = ''; }   // 만들지 못하면 QR 없이 주소와 코드만 보인다
  }
  const codeBox = cur
    ? `<div class="panel hot admin-give"><h3>공용 화면 열어 주기</h3>
        ${qr.svg ? `<div class="admin-qr" data-qr="${esc(hostUrl(cur.code))}">${qr.svg}</div>
        <p class="center keep">공용 화면으로 쓸 기기의 <b>카메라로 이 QR을 찍으면</b> 바로 열립니다</p>` : ''}
        <div class="admin-or keep"><span class="hint">${qr.svg ? '찍기 어려우면 ' : ''}그 기기에서 이 주소를 열고</span><b class="admin-addr" data-site><span>${siteHtml}</span></b><span class="hint">아래 코드를 넣으세요</span></div>
        <div class="code xl center" data-code>${esc(cur.code)}</div>
        <p class="center"><b>${leftText(cur.exp - now())}</b> 안에 <b>한 번만</b> 쓸 수 있습니다</p>
        <div class="row"><button class="btn small" data-act="make" ${ui.busy ? 'disabled' : ''}>새 코드 만들기</button><button class="btn small" data-act="drop" ${ui.busy ? 'disabled' : ''}>이 코드 없애기</button></div>
        <p class="hint keep">윈도우 노트북은 '카메라' 앱의 바코드 모드로 QR을 찍을 수 있습니다.</p></div>`
    : `<div class="panel"><h3>공용 화면 열어 주기</h3>
        <button class="btn primary wide" data-act="make" ${ui.busy || !ui.codes ? 'disabled' : ''}>일회용 코드 만들기</button>
        <p class="hint keep">코드를 만들면 QR도 함께 뜹니다. 공용 화면으로 쓸 기기의 카메라로 QR을 찍거나, 그 기기에서 사이트 주소를 열고 코드를 넣으면 그 기기가 공용 화면이 됩니다.</p></div>`;
  const selfBox = `<div class="panel"><button class="btn wide" data-act="self" ${ui.busy || !ui.codes ? 'disabled' : ''}>이 기기를 공용 화면으로</button>
      <p class="hint keep">지금 이 화면을 연 기기를 그대로 공용 화면으로 씁니다. 코드를 옮겨 적지 않아도 됩니다.</p></div>`;
  const hosts = liveHosts();
  const list = hosts.length ? hosts.map((g) => {
    const asking = ui.confirm === g.uid;
    return `<div class="admin-dev" data-host="${esc(g.uid)}"><div class="top"><b>${esc(g.label || '기기')}</b><span class="pill ${g.on ? 'ok' : 'quiet'}">${g.on ? '공용 화면 켜짐' : '꺼져 있음'}</span></div>
      <span class="hint">${esc([when(g.at) ? `${when(g.at)}에 코드 넣음` : '', g.room ? `방 ${g.room}` : '', `${leftText(g.until - now())} 남음`].filter(Boolean).join(' · '))}</span>
      ${asking
        ? `<div class="row left"><span>이 기기를 끊을까요? 진행 중인 게임도 멈춥니다.</span><button class="btn small" data-act="cancel">취소</button><button class="btn small danger" data-act="cut" data-arg="${esc(g.uid)}" ${ui.busy ? 'disabled' : ''}>끊기</button></div>`
        : `<div class="row left"><button class="btn small danger" data-act="ask" data-arg="${esc(g.uid)}">지금 끊기</button></div>`}</div>`;
  }).join('') : `<p class="hint">${ui.hosts ? '지금 공용 화면으로 쓰는 기기가 없습니다.' : '불러오는 중…'}</p>`;
  return `<main class="admin"><div class="admin-head"><h2>관리자</h2><span class="hint">${esc(ui.me.name || '로그인됨')}</span><button class="btn small ghost" data-act="logout">로그아웃</button></div>
    ${codeBox}${selfBox}<div class="panel"><h3>공용 화면으로 쓰는 기기</h3>${list}</div>${roomsHtml()}${err}
    <p class="hint center">${esc(transportName(CONFIG))} · 버전 ${BUILD}</p>${toastHtml}</main>`;
}

function render() { morph(app, html()); }

app.addEventListener('click', (ev) => {
  const el = ev.target.closest && ev.target.closest('[data-act]');
  if (!el || el.disabled) return;
  act(el.getAttribute('data-act'), el.getAttribute('data-arg'));
});

window.__admin = ui;                                        // 점검용
boot();
