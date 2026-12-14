// 관리자 화면. 공용 화면을 열어 줄 일회용 코드를 만들고, 허락한 기기를 보고 끊는다.
// 구글 계정으로 로그인한 사람 가운데 서버의 admins 목록에 있는 계정만 쓸 수 있다(판정은 서버 규칙이 한다).
// 코드는 이 화면에 뜬다. 문자나 메일로 보내지 않는다. 코드 옆에 QR(사이트 주소 + 코드)을 함께 띄워서, 공용 화면으로 쓸 기기가 카메라로 찍기만 하면 바로 공용 화면이 열리게 한다.
// 맨 아래에는 서버에 남아 있는 방 목록을 보여 주고 지울 수 있게 한다(질문 47). 공용 화면이 꺼진 뒤 오래된 방(CONFIG.room.keepMs)은
// 이 화면을 열 때와 "새로 고침"을 누를 때 저절로 지운다(열어 둔 동안 몇 분마다 하던 것은 2026-12-14 YS 결정으로 뺐다, 질문 47-차). Firebase 무료 요금제에는 서버가 혼자 도는 기능이 없어서 관리자 화면이 맡는다.
// 방마다 "결과 보기"(그 방의 스코어카드를 이 화면에서 봄)와 "이 기기에서 다시 열기"(남의 노트북이 만든 방도 이 기기의 공용 화면으로 이어받음)가 있다(질문 47-아).

import { CONFIG } from '../config.js';
import { connect, transportName } from '../core/transport.js';
import { L, P, isDenied, roomInfo, hostState, roomLive, roomStale, staleRooms, sweepRooms, dropEndedGrant, dropOldCode, roomMark, dropRoomIfSame } from '../core/room.js';
import { SERVER_TS, randomCode } from '../core/util.js';
import { morph, esc, leftText, inAppBrowser, BUILD } from './dom.js';
import { qrSvg } from './qr.js';
import { resultOf } from '../core/room-result.js';
import { computeScorecard } from '../core/scorecard.js';
import { scorecardHtml, ZOOMS, ZOOM_DEFAULT } from './scorecard-view.js';

const app = document.getElementById('app');
const ui = { stage: 'boot', me: null, error: null, codes: null, hosts: null, busy: false, confirm: null, toast: null, shown: null,
  rooms: null,          // 서버에 있는 방 목록(core/room.js의 roomInfo 모양). null이면 아직 못 읽음, 'denied'면 서버 규칙이 관리자에게 방 목록을 열어 주지 않음(새 규칙을 게시하기 전)
  roomsAt: null,        // 방 목록을 마지막으로 읽은 때
  roomAsk: null,        // "이 방을 지울까요?"를 띄운 방 코드
  roomFresh: null,      // 그 방의 켜짐을 방금 서버에서 다시 확인했는지: null 확인하는 중, true 확인함, false 확인하지 못함(검수 B2-2)
  roomSeen: null,       // 확인 줄을 띄울 때 서버에서 본 그 방(core/room.js의 roomMark). "지우기"를 누를 때 이것과 같아야 지운다(재검수 B2-3)
  roomChanged: false,   // "지우기"를 눌렀는데 지우지 않고 확인 줄을 다시 띄운 까닭: false | 'moved'(그사이 방이 바뀜, B2-3) | 'unread'(확인 줄을 띄울 때 서버를 못 읽어 기준이 없었음, B2-5)
  openSeen: null,       // "이 기기에서 다시 열기"를 물을 때 서버에서 본 그 방(roomMark). 열 때 그 방의 세대(만든 시각)가 이것과 같아야 연다(재검수 G-1214-024738)
  openAsk: null,        // "이 기기에서 다시 열기"를 눌렀는데 그 방의 공용 화면이 켜져 있어 한 번 더 묻는 방 코드
  view: null,           // "결과 보기"로 연 지난 방: { code, card, sc, names, page, zoom, wide }. 있으면 화면 전체가 그 방의 스코어카드가 된다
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
  setInterval(tidy, 60000);                                 // 끝난 사용 기간·지난 코드 정리. 이미 실시간으로 받아 둔 작은 두 목록(codes, hosts)만 보므로 새로 내려받는 것은 없다
  // 방 목록은 화면을 켤 때 한 번(위의 첫 hosts 뒤)과 "새로 고침"을 누를 때만 읽는다. 열어 둔 동안 10분마다 다시 읽던 것은 뺐다
  // (2026-12-14 03:22 KST YS: "관리자 화면 켤 때 보여 주고 새로 고침 누를 때만 받으면 된다", 질문 47-차).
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
    const grace = CONFIG.lock.codeGraceMs ?? 1800000;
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
 * 손으로 지우기·다시 열기 전에 그 방 하나를 서버에서 다시 읽어 목록의 그 줄을 지금 모습으로 바꾼다(ChatGPT 재검수 B2-2).
 * 목록은 화면을 켤 때와 "새로 고침"을 누를 때만 읽으므로, 그사이 공용 화면이 다시 켜졌거나 다른 기기가 이어받았거나
 * 사람이 들어오고 게임이 끝났어도 목록에는 예전 모습이 남아 있다. 그러면 켜짐 경고가 빠지거나(B2-4) "함께 사라집니다"의 참가자·게임 수가 틀린다(B2-6).
 *
 * 그 방 하나를 통째로 읽는다(누를 때 한 번, 방 하나라 수십 KB). 2026-12-14 재검수 G-1214-034007의 B2-6:
 * 예전(12.14-10)에는 작은 세 칸(표시·창 표식·방 정보)만 읽고 같은 세대면 참가자 수·게임 수를 목록 값으로 두어서,
 * 목록을 읽은 뒤 5명이 들어와 게임 2개를 마친 방도 "참가자 0명"으로 묻고 그대로 지웠다. 방 전체로 만든 roomInfo·roomMark는
 * "지우기"를 누를 때의 트랜잭션(방 전체)과 같은 함수·같은 재료라 비교 기준이 어긋나지 않는다.
 *
 * 돌려주는 것
 *   { kind: 'ok', mark, was }  다시 읽었다. mark는 "지우기"·"열기"를 누를 때 서버의 방과 비교하는 기준(core/room.js의 roomMark, B2-3).
 *                              was는 고치기 전 목록 줄의 만든 시각(다시 열기가 "누르기 전에 새 방으로 바뀌었는지" 보는 데 쓴다, B2-7)
 *   { kind: 'gone' }           서버에 그 방이 없다(목록에서 그 줄을 뺀다)
 *   { kind: 'fail' }           읽지 못했다(확인 줄은 "확인하지 못했습니다"와 "다시 확인"만 보인다, B2-5·B2-7)
 */
async function refreshRoom(code) {
  let room;
  try { room = await conn.get(P.room(code)); } catch { return { kind: 'fail' }; }
  const row = Array.isArray(ui.rooms) ? ui.rooms.find((r) => r.code === code) : null;
  const was = row ? row.createdAt : null;
  if (!room) {
    if (Array.isArray(ui.rooms)) ui.rooms = ui.rooms.filter((r) => r.code !== code);
    return { kind: 'gone' };
  }
  const info = roomInfo(code, room);
  if (Array.isArray(ui.rooms)) ui.rooms = ui.rooms.map((r) => (r.code === code ? info : r));
  return { kind: 'ok', mark: roomMark(code, room, ui.hosts, now(), CONFIG.room.liveMs), was };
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

async function act(name, arg, el = null) {
  if (name.startsWith('sc-')) return scAct(name, el);      // 결과 보기 화면의 쪽 넘기기·글자 크기·닫기(서버를 쓰지 않으므로 바쁨 표시 없이)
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
    else if (name === 'cancel') { ui.confirm = null; ui.roomAsk = null; ui.roomFresh = null; ui.roomSeen = null; ui.roomChanged = false; ui.openAsk = null; ui.openSeen = null; }
    else if (name === 'view') await openResult(arg);
    else if (name === 'askOpen') {                          // 이 기기에서 다시 열기: 그 방의 공용 화면이 지금 켜져 있으면 한 번 더 묻고, 아니면 바로 연다
      ui.roomAsk = null; ui.openAsk = null; ui.openSeen = null; ui.roomSeen = null; ui.roomChanged = false;
      const got = await refreshRoom(arg);
      if (got.kind === 'gone') { ui.roomFresh = null; toast(`${arg} 방은 이미 지워졌습니다`); }
      else if (got.kind === 'fail') {                       // 읽지 못했으면 열지 않고 "다시 확인"만 보인다(재검수 G-1214-034007의 B2-7: 기준 없이 열면 그사이 같은 코드로 생긴 남의 새 방을 이어받을 수 있었다)
        ui.roomFresh = false; ui.openAsk = arg;
      } else if (typeof got.mark.createdAt !== 'number' || got.mark.createdAt !== got.was) {
        // 목록에 보이던 방과 지금 서버의 방이 다른 세대다(지워지고 같은 코드로 새 방이 생김), 또는 만든 시각이 없는 깨진 방이다.
        // 사람이 고른 것은 목록의 옛 방이므로 열지 않고, 그 줄을 지금 모습으로 바꾼 뒤 다시 고르게 한다(B2-7)
        ui.roomFresh = null;
        toast(typeof got.mark.createdAt !== 'number' ? `${arg} 방은 기록이 깨져 있어 열 수 없습니다` : `${arg} 방이 방금 새로 만들어진 방으로 바뀌었습니다. 목록을 보고 다시 골라 주세요`);
      } else {
        // 켜짐 판단은 지우기와 같은 기준(다시 읽은 방으로 만든 mark)을 쓴다(재검수 G-1214-024738의 B2-4: "다시 열기의 확인도 같은 상태로")
        ui.roomFresh = true;
        ui.openSeen = got.mark;
        if (got.mark.live) ui.openAsk = arg;
        else if (await reopen(arg, got.mark.createdAt)) return;   // 공용 화면으로 넘어간다. 방이 없어졌거나 새 방으로 바뀌었으면 알리고 이 화면에 남는다
      }
    }
    else if (name === 'open') {                             // 켜진 방이라 한 번 더 물은 뒤 "이 기기에서 열기". 물을 때 본 방(openSeen)이 있어야 연다
      if (ui.openSeen && typeof ui.openSeen.createdAt === 'number') { if (await reopen(arg, ui.openSeen.createdAt)) return; }
      else { ui.openAsk = null; ui.roomFresh = null; }      // 기준이 없다(읽지 못한 채로 물었다): 열지 않는다. 화면에는 이 버튼이 보이지 않지만 혹시 눌려도 막는다
    }
    else if (name === 'rooms') { ui.busy = false; await loadRooms(); }   // 새로 고침(오래된 방 정리도 함께 한다)
    else if (name === 'askRoom') {                          // 지울지 묻기 전에 그 방이 지금 켜져 있는지 서버에서 다시 본다(목록은 화면을 켜거나 새로 고친 때의 것이다). "다시 확인"도 이것
      ui.roomAsk = arg; ui.roomFresh = null; ui.roomSeen = null; ui.roomChanged = false; ui.openAsk = null; ui.openSeen = null; render();
      const got = await refreshRoom(arg);
      if (got.kind === 'gone') {                            // 서버에 이미 없다: 확인 줄을 닫는다(재검수 B2-5. 예전에는 기준 없이 확인 줄이 떠서, 누르기 전에 같은 코드로 생긴 새 방을 지울 수 있었다)
        ui.roomAsk = null; ui.roomFresh = null;
        toast(`${arg} 방은 이미 지워져 있었습니다`);
      } else {
        ui.roomFresh = got.kind === 'ok';
        ui.roomSeen = got.kind === 'ok' ? got.mark : null;  // 이 기준의 live가 확인 줄에 보인 켜짐 경고다. 시간이 지나 화면의 켜짐이 바뀌어도 경고는 남긴다
      }
    }
    else if (name === 'delRoom') {                          // 손으로 지우기: 켜져 있는 방도 지울 수 있다(확인 줄에서 경고한다)
      // 확인 줄을 띄운 뒤 그사이 다른 기기가 이 방을 열었거나 공용 화면이 다시 켜졌으면, 누른 순간 서버의 방이 확인 줄을 띄울 때와 달라진다.
      // 그때는 지우지 않고 지금 모습으로 확인 줄을 다시 띄운다(재검수 B2-3). 비교와 지우기는 한 트랜잭션이라 그 사이에 끼어들 틈이 없다.
      // 확인 줄을 띄울 때 서버를 읽지 못했으면 비교할 기준이 없다. 그때도 방이 있으면 지우지 않고 지금 모습을 보여 준다(재검수 B2-5).
      const seen = ui.roomFresh === true ? ui.roomSeen : null;
      const res = await dropRoomIfSame(conn, arg, seen, (room) => roomMark(arg, room, ui.hosts, now(), CONFIG.room.liveMs));
      if (res.done) {
        if (Array.isArray(ui.rooms)) ui.rooms = ui.rooms.filter((r) => r.code !== arg);
        ui.roomAsk = null; ui.roomFresh = null; ui.roomSeen = null; ui.roomChanged = false;
        toast(res.gone ? `${arg} 방은 이미 지워져 있었습니다` : `${arg} 방을 지웠습니다`);
      } else if (res.mark) {
        if (res.info && Array.isArray(ui.rooms)) ui.rooms = ui.rooms.map((r) => (r.code === arg ? res.info : r));
        ui.roomChanged = seen ? 'moved' : 'unread';
        ui.roomFresh = true; ui.roomSeen = res.mark;        // 한 번 더 누르면 지금 모습 그대로일 때 지운다
      } else {                                              // 서버가 끝내 답하지 않았다(드묾): 확인하지 못한 것으로 두고 "다시 확인"을 보인다
        ui.roomFresh = false; ui.roomSeen = null; ui.roomChanged = false;
      }
    }
    else if (name === 'cut') {
      const g = (ui.hosts || {})[arg];
      const map = { [L.host(arg)]: null };
      if (g && typeof g.code === 'string' && (ui.codes || {})[g.code]) map[L.code(g.code)] = null;   // 코드도 지워야 그 기기가 같은 코드로 다시 허락받지 못한다
      // 사용 기간이 끝나기 전에 새 코드를 넣어 늘린 기기(6시간 경고, 12월 14일)는 앞서 쓴 코드도 아직 남아 있을 수 있다(정리는 만료 30분 뒤).
      // 그 코드로도 다시 허락받을 수 있으니(규칙은 used.by만 본다) 이 기기가 쓴 코드는 모두 지운다.
      for (const [c, rec] of Object.entries(ui.codes || {})) if (rec && rec.used && rec.used.by === arg) map[L.code(c)] = null;
      await conn.update(map);
      ui.confirm = null;
      toast('끊었습니다');
    }
  } catch (err) { fail(err); }
  ui.busy = false;
  render();
}

/**
 * 이 기기에서 다시 열기(질문 47-아). "이 기기를 공용 화면으로"와 같은 길인데, 코드에 이어받을 방(room)을 함께 적는다.
 * 이 브라우저의 공용 화면 쪽(익명 접속자)이 그 코드로 사용 기간을 받으면, 서버 규칙이 그 방의 호스트를 자기로 바꾸는 쓰기를 한 번 허락한다
 * (rules/database.rules.json의 rooms/$code/.write 세 번째 절). 그래서 남의 노트북이 만든 방도 이 기기의 공용 화면으로 이어서 연다.
 * 원래 노트북은 그 방에 더 쓸 수 없어 멈춘다. 코드를 만들 수 있는 것은 관리자뿐이므로 관리자만 이 길을 연다.
 */
async function reopen(code, seenAt) {   // seenAt: 사람이 확인한 그 방의 만든 시각(반드시 넘긴다)
  // 그 방의 세대(만든 시각)를 코드에 함께 적는다. 서버 규칙은 이어받을 때 지금 그 방의 만든 시각이 이 값과 같아야 허락한다(R1).
  // 그사이 방이 지워지고 같은 코드로 남의 새 방이 생겼으면 그 방을 이어받지 않게 하려는 것이다.
  const createdAt = await conn.get(`${P.meta(code)}/createdAt`);
  if (typeof createdAt !== 'number') {
    if (Array.isArray(ui.rooms)) ui.rooms = ui.rooms.filter((r) => r.code !== code);
    ui.openAsk = null; ui.openSeen = null;
    toast(`${code} 방은 이미 지워졌습니다`);
    return false;
  }
  // 물을 때 본 방(seenAt)과 세대가 다르면(물은 뒤 지워지고 같은 코드로 새 방이 생겼으면) 열지 않고 그 줄을 지금 모습으로 고친다(재검수 G-1214-024738)
  if (createdAt !== seenAt) {
    ui.openAsk = null; ui.openSeen = null;
    const got = await refreshRoom(code);                    // 그 줄을 지금 모습으로. 다시 읽기의 결과에 맞춰 알린다(G-1214-034007: 실패인데 "목록을 보고 다시 고르라"고 하던 것)
    toast(got.kind === 'gone' ? `${code} 방은 이미 지워졌습니다`
      : got.kind === 'fail' ? `${code} 방이 바뀐 것 같은데 서버를 다시 읽지 못했습니다. 잠시 뒤 "새로 고침"을 눌러 주세요`
        : `${code} 방이 방금 새로 만들어진 방으로 바뀌었습니다. 목록을 보고 다시 골라 주세요`);
    return false;
  }
  const key = await makeCode({ room: code, roomAt: createdAt });
  location.href = `host.html?key=${key}&go=1&room=${encodeURIComponent(code)}&take=1`;
  return true;
}

/**
 * 결과 보기(질문 47-아): 그 방의 복구 기록을 한 번 읽어 스코어카드를 이 화면에 띄운다.
 * 관리자는 방 안을 모두 읽을 수 있으므로, 방을 만든 노트북이 아니어도, 공용 화면의 사용 기간이 끝났어도 된다. 방에는 아무것도 쓰지 않는다.
 */
async function openResult(code) {
  const res = resultOf(await conn.get(P.hostSnap(code)));
  if (!res) { toast(`${code} 방에는 아직 남은 기록이 없습니다`); return; }
  // 스코어카드 계산이 실패하면(기록이 깨진 경우) 화면이 멈추지 않게 "기록이 불완전합니다"로 연다(G-1213-205027-2의 R2)
  let sc = null; let broken = res.broken;
  if (res.card) { try { sc = computeScorecard(res.card); } catch { broken = true; } }
  ui.view = { code, card: sc ? res.card : null, sc, broken, names: res.names, page: 0, zoom: ZOOM_DEFAULT, wide: false };
}

/** 결과 보기 화면의 버튼들. 폰 화면(play-app.js)의 스코어카드와 같은 이름(data-act="sc-…")을 쓴다. */
function scAct(name, el) {
  const v = ui.view;
  if (!v) return;
  if (name === 'sc-page') { v.page = Number(el && el.getAttribute('data-p')) || 0; v.wide = false; }
  else if (name === 'sc-close') { ui.view = null; }
  else if (name === 'sc-zoom') v.zoom = Math.min(Math.max(v.zoom + (Number(el && el.getAttribute('data-d')) || 0), 0), ZOOMS.length - 1);
  else if (name === 'sc-wide') v.wide = true;
  else if (name === 'sc-wide-close') v.wide = false;
  render();
  if (name === 'sc-page' || name === 'sc-close') window.scrollTo(0, 0);
}

/** 결과 보기 화면. 탈락 기록이 없거나 깨진 방은 스코어카드 대신 누가 왔는지만 보인다. */
function viewHtml() {
  const v = ui.view;
  if (v.card && v.sc) return scorecardHtml(v.sc, v.card, { phone: true, page: v.page, close: '관리자 화면으로', zoom: v.zoom, wide: v.wide });
  return `<main class="admin"><div class="panel"><h3>${esc(v.code)} 방</h3>
      <p class="keep">${v.broken ? '탈락 기록의 일부가 깨져 있어 스코어카드를 만들 수 없습니다(기록 불완전).' : '탈락 기록을 켜지 않았거나 끝난 게임이 없어서 스코어카드가 없습니다.'}</p>
      <p class="hint keep">${v.names.length ? `참가자 ${v.names.length}명: ${esc(v.names.join(', '))}` : '참가자가 없습니다.'}</p>
      <button class="btn wide" data-act="sc-close">관리자 화면으로</button></div></main>`;
}

/** 일회용 코드를 하나 만든다. 안 쓴 예전 코드는 없앤다(살아 있는 코드는 한 번에 하나뿐이다).
 *  room을 주면 그 방을 이어받을 코드가 된다(이 기기에서 다시 열기). roomAt은 그 방을 만든 시각(방의 세대, R1). */
async function makeCode({ room = null, roomAt = null } = {}) {
  const map = {};
  for (const [code, rec] of Object.entries(ui.codes || {})) if (rec && !rec.used) map[L.code(code)] = null;
  const code = randomCode(CONFIG.lock.codeLen);
  map[L.code(code)] = { exp: now() + CONFIG.lock.codeMs, by: ui.me.uid, at: SERVER_TS, ...(room ? { room, roomAt } : {}) };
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
    ? `공용 화면이 꺼진 뒤 <b>${span(keep)}</b>이 지난 방은 이 화면을 열 때와 "새로 고침"을 누를 때 저절로 지웁니다. 공용 화면이 켜져 있는 방은 지우지 않습니다.`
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
    // 확인 줄의 경고: 켜져 있으면 빨간 경고. 방금 서버에서 다시 확인하지 못했으면 켜져 있을 수도 있다고 경고한다(검수 B2-2).
    // 확인할 때 켜져 있다고 본 방(roomSeen.live)은, 확인 줄을 띄워 둔 사이 시간이 지나 화면의 켜짐이 꺼짐으로 바뀌어도 경고를 남긴다(재검수 G-1214-024738의 B2-4).
    //   "지우기"를 누를 때의 비교는 이 경고를 보았다는 전제로 "아직 쓰는 중" 시각의 변화를 넘어가기 때문이다(core/room.js의 sameMark).
    const seenOn = ui.roomAsk === r.code && !!(ui.roomSeen && ui.roomSeen.live);
    const unsure = ui.roomFresh === false;
    // "지우기"를 눌렀는데 지우지 않았으면 그 까닭부터 알린다(재검수 B2-3, B2-5)
    const moved = ui.roomChanged === 'moved' ? '<b>방금 이 방의 상태가 바뀌어 지우지 않았습니다.</b> 다른 기기가 이 방을 열었거나, 공용 화면이 다시 켜졌거나, 참가자나 게임 기록이 늘었을 수 있습니다. 아래는 지금 모습입니다. '
      : ui.roomChanged === 'unread' ? '<b>확인 줄을 띄울 때 서버를 읽지 못해 아직 지우지 않았습니다.</b> 아래는 방금 서버에서 읽은 모습입니다. ' : '';
    const warn = moved + (r.on ? '<b>지금 공용 화면이 켜져 있는 방입니다.</b> 지우면 진행 중인 게임이 멈추고 참가자 화면이 닫힙니다. '
      : seenOn ? '<b>조금 전 확인할 때 공용 화면이 켜져 있던 방입니다.</b> 아직 켜져 있다면 지울 때 진행 중인 게임이 멈추고 참가자 화면이 닫힙니다. '
      : '') + (unsure ? '<b>이 방을 서버에서 다시 읽지 못했습니다.</b> 지금 켜져 있는지, 몇 명이 들어 있는지 모르는 채로 지우지 않도록 "다시 확인"을 눌러 주세요. ' : '');
    const ask = ui.roomAsk === r.code
      ? (ui.roomFresh === null
        ? `<div class="admin-ask"><span>공용 화면이 켜져 있는지 확인하는 중…</span></div>`
        : ui.roomFresh === false
          // 서버를 읽지 못했으면 지우기를 묻지 않고 "다시 확인"만 둔다(G-1214-034007 권고: 지우기까지 보이면 무엇을 누를지 헷갈린다. 눌러도 B2-5로 지우지는 않았다)
          ? `<div class="admin-ask hot"><span>${warn}</span>
          <div class="row left"><button class="btn small" data-act="cancel">취소</button><button class="btn small" data-act="askRoom" data-arg="${esc(r.code)}" ${ui.busy ? 'disabled' : ''}>다시 확인</button></div></div>`
        : `<div class="admin-ask ${r.on || seenOn || unsure || ui.roomChanged ? 'hot' : ''}"><span>${warn}${esc(r.code)} 방을 지울까요?${lost ? ` ${esc(lost)}도 함께 사라집니다.` : ''} 되돌릴 수 없습니다.</span>
          <div class="row left"><button class="btn small" data-act="cancel">취소</button><button class="btn small danger" data-act="delRoom" data-arg="${esc(r.code)}" ${ui.busy ? 'disabled' : ''}>지우기</button></div></div>`)
      : ui.openAsk === r.code
        ? (ui.roomFresh === false
          // 서버를 읽지 못했으면 열지 않고 "다시 확인"만(재검수 G-1214-034007의 B2-7)
          ? `<div class="admin-ask hot"><span><b>이 방을 서버에서 다시 읽지 못했습니다.</b> 지금 누가 쓰고 있는지 모르는 채로 열면 다른 화면을 멈출 수 있어 열지 않았습니다. "다시 확인"을 눌러 주세요.</span>
          <div class="row left"><button class="btn small" data-act="cancel">취소</button><button class="btn small" data-act="askOpen" data-arg="${esc(r.code)}" ${ui.busy ? 'disabled' : ''}>다시 확인</button></div></div>`
          : `<div class="admin-ask hot"><span><b>지금 공용 화면이 켜져 있는 방입니다.</b> 이 기기에서 열면 그 화면은 이 방에서 멈추고, 참가자는 같은 방 코드로 이 기기의 방에 이어서 들어옵니다.</span>
          <div class="row left"><button class="btn small" data-act="cancel">취소</button><button class="btn small primary" data-act="open" data-arg="${esc(r.code)}" ${ui.busy ? 'disabled' : ''}>이 기기에서 열기</button></div></div>`)
        : `<div class="row left">${r.players || r.games ? `<button class="btn small" data-act="view" data-arg="${esc(r.code)}" ${ui.busy ? 'disabled' : ''}>결과 보기</button>` : ''}<button class="btn small" data-act="askOpen" data-arg="${esc(r.code)}" ${ui.busy ? 'disabled' : ''}>이 기기에서 다시 열기</button><button class="btn small danger" data-act="askRoom" data-arg="${esc(r.code)}">지우기</button></div>`;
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
  if (ui.view) return viewHtml();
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
  act(el.getAttribute('data-act'), el.getAttribute('data-arg'), el);
});

window.__admin = ui;                                        // 점검용
window.__adminConn = () => conn;                            // 점검용(크롬 시험이 서버 읽기 실패를 만들 때 쓴다)
boot();
