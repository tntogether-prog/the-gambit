// 참가자 폰 화면. 자기에게 보여도 되는 정보만 받아서 그리고, 누른 것은 입력함으로 보낸다.

import { lobbyOutIds } from '../core/roster.js';
import { CONFIG } from '../config.js';
import { connect } from '../core/transport.js';
import { PlayerSession } from '../core/client.js';
import { GAMES, detailOf } from '../core/registry.js';
import { readyInfo, seatLine } from './round-guide.js';
import { normalizeCode } from '../core/util.js';
import { guideView, presenter } from './presenter.js';
import { resultBanner, revivalRestHtml, drawHtml } from './dealer-view.js';
import { connectionBanner, morph, esc, attr, timer, startTicker, roundReminder, buzz, keepAwake, browserSched, inAppBrowser, resultHtml, demoAlert, BUILD } from './dom.js';
import { sound, primeSound } from './sound.js';
import { walletButton, walletHtml, walletAction, syncWallet } from './gambit-view.js';
import { VIEWS } from './views.js';
import { computeScorecard, cardKey } from '../core/scorecard.js';
import { scorecardHtml, ZOOMS, ZOOM_DEFAULT } from './scorecard-view.js';

const app = document.getElementById('app');
const syncGuide = presenter();
const ui = { stage: 'boot', error: null, local: {}, localKey: null, toast: null, toastKey: null, busyName: false, awake: false, sheet: false, more: false, scPage: 0, scHide: null, scZoom: loadZoom(), scWide: false };
// scPage: 오늘의 스코어카드에서 보고 있는 쪽(0 라운드별, 1 특별상, 2 사람별). 폰마다 따로 넘긴다.
// scHide: "대기실 화면으로"를 눌러 닫은 스코어카드 재료의 열쇠(cardKey: 저녁 시작 시각 + 기록 줄 수). 같은 결과는 다시 저절로 뜨지 않게 한다.
//   되살렸다가 게임 없이 다시 한 명만 남기거나 새 저녁이 같은 게임 수로 끝나도 열쇠가 바뀌어 다시 뜬다(ChatGPT 검수 C1).
// scZoom: 스코어카드 글자 크기 단계(ui/scorecard-view.js의 ZOOMS 안의 번호). 폰에 기억해 두어 다음에 열어도 같은 크기로.
// scWide: 사람별 표를 가로로 크게 보는 중이면 true(쪽을 넘기거나 닫으면 풀린다).
let conn = null, session = null, code = '';

async function boot() {
  code = normalizeCode(new URLSearchParams(location.search).get('room') || '');
  if (!code) { ui.stage = 'code'; render(); location.replace('index.html?code=1'); return; }   // 코드는 첫 화면 한곳에서만 받는다
  ui.stage = 'connecting';
  render();
  setTimeout(() => { if (ui.stage === 'connecting') { ui.slow = true; render(); } }, 8000);
  try {
    conn = await connect(CONFIG);
    session = new PlayerSession({ conn, code, sched: browserSched, onChange: render });
    const info = await session.open();
    if (!info.exists) ui.stage = 'noroom';
    else if (info.blocked) ui.stage = 'blocked';
    else if (info.registered) { session.start(); ui.stage = 'run'; }
    else ui.stage = 'name';
    window.__session = session;                           // 점검용
    window.__sound = sound;
  } catch (err) {
    console.error(err);
    ui.stage = 'error';
    ui.error = `연결하지 못했습니다: ${err && err.message ? err.message : err}`;
  }
  render();
}

/** 화면에 쓰는 현재 시각. 일시정지 중에는 멈춘 시각에 머문다. */
const screenNow = () => { const pub = session && session.pub; return pub && pub.paused && pub.pausedAt ? pub.pausedAt : conn ? conn.serverNow() : Date.now(); };

function render() {
  if (session?.pub?.phase !== 'lobby' || !session?.online) ui.leave = false;
  showAck();
  document.body.classList.toggle('is-paused', !!(session && session.pub && session.pub.paused));   // 멈춘 동안에는 마감 임박 경고도 멈춘다
  const pub = session?.pub;
  if (hold && (!session?.online || hold.gid !== pub?.game?.gid || hold.r !== pub?.game?.view.round ||
      (pub.pausedBy === 'connection' && (!hold.goAt || hold.goAt !== pub.wait?.goAt)))) hold = null;
  document.body.classList.toggle('is-holding', !!hold);
  if (ui.sheet && (!session?.online || session.pub?.wait)) ui.sheet = false;
  if (ui.sheet && !(session && session.pub && session.pub.game && (session.pub.phase === 'play' || session.pub.phase === 'result'))) ui.sheet = false;   // 게임이 끝나 대기실로 가면 설명 창을 닫는다
  syncWallet(ui, session);
  const card = session?.pub?.eve?.card;
  if (card && ui.scHide !== cardKey(card)) ui.wallet = null;
  document.body.classList.toggle('sheet-open', ui.sheet || !!ui.wallet);
  if (ui.more && !ui.sheet && !(session && session.pub && session.pub.phase === 'rules')) ui.more = false;   // 설명을 닫거나 규칙 안내를 떠나면 자세한 규칙은 다시 접는다
  morph(app, html());
  const rules = session?.pub?.rules;
  syncGuide(app, rules && { ...rules, readyHere: rules.ok.includes(session.uid) });
  settleHold();
}

// ----- 누르고 있는 버튼(data-hold) -----
// 처음 누른 게임과 경매 번호를 기억해 다음 경매로 손 뗌이 넘어가지 않게 한다.
// 손을 뗀 것을 놓치면 시간이 계속 흐르므로, 화면을 벗어나거나 창이 가려질 때도 뗀 것으로 본다.
let hold = null; // 포인터와 경매 번호, 재개 확인을 보낸 예고 시각
function holdDown(ev) {
  const el = ev.target.closest && ev.target.closest('[data-hold]');
  if (!el || el.disabled || hold || !session) return;
  ev.preventDefault();
  primeSound();
  const a = JSON.parse(el.getAttribute('data-hold'));
  const game = session.pub?.game;
  if (!game || !session.online) return;
  hold = { id: ev.pointerId, gid: game.gid, inputNo: game.inputNo, r: a.r, goAt: a.goAt ?? null };
  if (a.t === 'rehold') sendRehold(hold, true);
  else session.sendGame(a);
  render();
}
function sendRehold(h, on) {
  session.send('g', { gid: h.gid, inputNo: h.inputNo, a: { t: 'rehold', r: h.r, goAt: h.goAt, on } });
}

function auctionPrompt(pub, priv) {
  const game = pub.game;
  if (!session.online || game?.id !== 'time-auction' || priv?.gid !== game.gid || !priv.view?.holding) return '';
  const goAt = pub.wait?.goAt;
  if (!goAt) return '<p>모두 돌아오면 다시 눌러 주세요. 누르지 않으면 멈춘 순간에 손을 뗀 것으로 봅니다.</p>';
  const data = attr({ t: 'rehold', r: game.view.round, goAt });
  return `<button class="ta-hold" data-k="rehold" data-hold='${data}'><b>${hold ? '계속 누르는 중' : '이어서 누르기'}</b>
    <span>재개할 때까지 다시 꾹 누르세요. 누르지 않으면 멈춘 순간에 손을 뗀 것으로 봅니다.</span></button>`;
}

function holdUp(ev) {
  if (!hold || (ev && ev.pointerId !== undefined && ev.pointerId !== hold.id)) return;
  const h = hold;
  hold = null;
  const pub = session?.pub;
  if (session?.online && pub?.game?.gid === h.gid && pub.game.view.round === h.r) {
    if (h.goAt && pub.wait?.goAt === h.goAt) sendRehold(h, false);
    else if (!pub.paused && !pub.pausing) session.sendGame({ t: 'up', r: h.r });
  }
  render();
}
/** 서버는 누르고 있다고 아는데 실제로는 누르고 있지 않으면(새로고침, 일시정지 중에 뗌, 전송 실패) 뗀 것으로 알린다. */
function settleHold() {
  if (hold || !session || session.closed || session.busy || !session.online || session.pub?.pausing || session.pub?.paused) return;
  const el = app.querySelector('[data-hold-lost]');
  if (el) session.sendGame(JSON.parse(el.getAttribute('data-hold-lost')));
}
app.addEventListener('pointerdown', holdDown);
window.addEventListener('pointerup', holdUp);
window.addEventListener('pointercancel', holdUp);
window.addEventListener('blur', () => holdUp());
document.addEventListener('visibilitychange', () => { if (document.visibilityState !== 'visible') holdUp(); });
app.addEventListener('contextmenu', (ev) => { if (ev.target.closest && ev.target.closest('[data-hold]')) ev.preventDefault(); });   // 길게 누르면 뜨는 메뉴를 막는다


function shell(body) {
  const inApp = inAppBrowser();
  return `${inApp ? `<div class="banner hot">앱 안의 브라우저에서 열렸습니다. 화면이 끊길 수 있으니 Safari나 Chrome으로 열어 주세요. <button class="btn small" data-act="copy">주소 복사</button></div>` : ''}${body}`;
}

function html() {
  if (ui.stage === 'boot' || ui.stage === 'connecting') return shell(`<main class="center-page"><h1>바보 중에 젤 똑똑이</h1><p class="hint">방 ${esc(code)}에 연결하는 중…</p>${ui.slow ? '<p class="hint bad">연결이 오래 걸립니다. 인터넷 연결을 확인해 주세요.</p>' : ''}</main>`);
  if (ui.stage === 'code') return shell(`<main class="center-page"><p class="hint">첫 화면으로 가는 중…</p></main>`);
  if (ui.stage === 'noroom') return shell(`<main class="center-page"><h1>들어갈 수 없습니다</h1><p>맞는 코드가 아니거나 이미 끝난 코드입니다.</p><a class="btn primary" href="index.html?code=1">코드 다시 넣기</a></main>`);
  if (ui.stage === 'error') return shell(`<main class="center-page"><h1>연결 실패</h1><p>${esc(ui.error)}</p><a class="btn primary" href="${esc(location.href)}">다시 시도</a></main>`);
  // 명단 밖의 폰에는 재참가·관전·점수표를 그리기 전에 안내 한 화면만 보인다.
  if (session?.blocked && !session.closed) return `<header class="topbar"><span class="room">방 <b class="code">${esc(code)}</b></span></header><main class="center-page"><h1>참가 마감</h1><p>${esc(session.blocked)}</p></main>`;
  if (ui.stage === 'name') return shell(`<main class="center-page"><h1>방 ${esc(code)}</h1>
    <form data-form="name" class="stack"><label>닉네임<input name="name" maxlength="${CONFIG.engine.nameMax}" autocomplete="off" placeholder="${CONFIG.engine.nameMax}자까지" required></label>
    <button class="btn primary wide" ${ui.busyName ? 'disabled' : ''}>참가하기</button>${ui.error ? `<p class="hint bad">${esc(ui.error)}</p>` : ''}</form></main>`);
  return shell(runHtml());
}

/**
 * 방이 닫혔을 때(공용 화면의 허락이 끝남, 관리자가 끊음, 방이 지워짐) 보이는 화면. 구독은 이미 끊겨 있고 입력도 보내지 않는다.
 * 공용 화면이 새 허락으로 같은 방을 다시 열면 "다시 들어가기"로 그대로 이어서 들어온다(이름은 서버에 남아 있다).
 */
function closedHtml(reason) {
  if (reason === 'gone') return `<main class="center-page"><h1>방이 지워졌습니다</h1><p>이 방은 더 이상 없습니다. 새 방의 코드를 받아 넣어 주세요.</p><a class="btn primary" href="index.html?code=1">코드 다시 넣기</a></main>`;
  return `<main class="center-page"><h1>방이 닫혔습니다</h1><p class="keep">공용 화면의 사용 기간이 끝났거나 관리자가 끊어서 이 방이 잠시 닫혔습니다. 공용 화면이 다시 열리면 아래 "다시 들어가기"를 눌러 주세요. 하던 게임은 멈춘 곳에서 이어집니다.</p>
    <div class="row"><a class="btn primary" href="play.html?room=${esc(code)}">다시 들어가기</a><a class="btn" href="index.html?code=1">코드 다시 넣기</a></div></main>`;
}

function runHtml() {
  if (session.closed) return closedHtml(session.closed);
  const pub = session.pub, priv = session.priv, me = session.uid;
  if (!pub) return `<main class="center-page"><p class="hint">${session.online ? '방 정보를 받는 중…' : '연결을 기다리는 중…'}</p></main>`;
  const mine = pub.roster.find((r) => r.id === me);
  const nameOf = (id) => { const r = pub.roster.find((p) => p.id === id); return r ? r.name : '?'; };
  const net = !session.online ? `<span class="pill bad">연결 끊김 · 다시 붙는 중</span>` : session.slow ? `<span class="pill hot">전송 지연</span>` : session.busy ? `<span class="pill quiet">전송 중</span>` : `<span class="pill ok">연결됨</span>`;
  const awake = ui.awake ? '' : `<span class="pill quiet" title="화면 꺼짐 방지가 걸리지 않았습니다. 화면이 꺼지면 다시 켜 주세요.">화면 꺼짐 주의</span>`;
  const bar = `<header class="topbar"><span class="who">${esc(mine ? mine.name : session.name)}</span>${mine && mine.out ? '<span class="tag bad">탈락</span>' : ''}<span class="room">방 <b class="code">${esc(code)}</b></span><span class="grow"></span>${awake}${net}${mine && pub.eve && session.online && pub.pausedBy !== 'connection' ? walletButton(priv?.gb) : ''}</header>`;
  if (!mine) return `${bar}<main class="center-page"><h2>명단에 없습니다</h2><p>공용 화면에서 내보냈거나 아직 등록되지 않았습니다.</p><button class="btn primary" data-act="rejoin">다시 참가</button></main>`;
  const toastEarly = ui.toast ? `<div class="toast ${ui.toast.ok ? 'ok' : 'bad'}">${esc(ui.toast.msg)}</div>` : '';
  const card = scorecardScreen(pub, me);
  if (card) return `${card}${toastEarly}`;                    // 우승자가 정해지면 대기실 대신 오늘의 스코어카드(스크린샷 한 장에 들어가게 위쪽 띠 없이)
  const x = { me, now: screenNow(), name: nameOf, local: ui.local, busy: session.busy };
  // 끊긴 폰은 정지 통지도 받을 수 없다. 마지막 문제와 입력 버튼부터 숨긴다.
  if ((pub.phase === 'play' && pub.pausedBy === 'connection') || (!session.online && ['rules', 'play'].includes(pub.phase))) {
    const message = session.online ? connectionBanner(pub, conn.serverNow()) : '<div class="banner hot">연결이 끊겼어요. 이 화면을 열어 두세요.</div>';
    return `${bar}${message}<main class="phone center-page"><h2>${pub.phase === 'play' ? '게임을 잠시 멈췄어요' : '시작 준비 중'}</h2>${auctionPrompt(pub, priv)}</main>`;
  }
  const paused = pub.wait ? connectionBanner(pub, conn.serverNow()) : pub.paused ? `<div class="banner hot">일시정지 중입니다</div>` : '';
  const toast = ui.toast ? `<div class="toast ${ui.toast.ok ? 'ok' : 'bad'}">${esc(ui.toast.msg)}</div>` : '';
  // 게임 중에는 위쪽에 게임 이름과 "게임 설명" 버튼을 둔다. 누르면 규칙 안내와 같은 내용이 화면 위에 열린다(게임은 그대로 흐른다)
  const meta = pub.game && (pub.phase === 'play' || pub.phase === 'result') ? GAMES.get(pub.game.id).meta : null;
  const gameBar = meta ? `<div class="gamebar"><b class="gname">${esc(meta.name)}</b><button class="btn small" data-act="sheet">게임 설명</button></div>` : '';
  const sheet = meta && ui.sheet ? `<div class="sheet" role="dialog" aria-label="${esc(meta.name)} 게임 설명"><div class="sheet-head"><b>${esc(meta.name)} 설명</b><button class="btn small" data-act="sheet-close">닫기</button></div>
    ${rulesContent(meta, pub.game.players.length)}<button class="btn primary wide" data-act="sheet-close">닫고 게임으로</button></div>` : '';
  return `${bar}${gameBar}${paused}<main class="phone phase-${pub.phase}">${revivalRestHtml(pub, x)}${phaseHtml(pub, priv, x, mine)}</main>${sheet}${walletHtml(ui, session, nameOf)}${toast}`;
}

/**
 * 오늘의 스코어카드(QUESTIONS 48). 공용 화면 엔진은 탈락 기록 중 한 명만 남아 대기실로 돌아왔을 때만 재료(pub.eve.card)를 보낸다.
 * 재료가 있고 이 폰에서 닫지 않았으면 스코어카드 화면 전체를 돌려주고, 아니면 빈 글자를 돌려준다.
 * 저녁 도중의 결과는 폰에 보내지 않는다(공용 화면의 "오늘 결과 보기"로만 본다. 46-마: 순위가 담긴 기록은 공용 화면만 가진다).
 */
let scMemo = { card: null, sc: null };
function scorecardScreen(pub, me) {
  const card = pub.phase === 'lobby' && pub.eve && pub.eve.card;
  if (!card || ui.scHide === cardKey(card)) return '';
  if (scMemo.card !== card) scMemo = { card, sc: computeScorecard(card) };   // 같은 재료면 다시 계산하지 않는다
  return scorecardHtml(scMemo.sc, card, { phone: true, page: ui.scPage, me, close: '대기실 화면으로', zoom: ui.scZoom, wide: ui.scWide });
}

/** 스코어카드 글자 크기 단계를 폰에 기억한다(저장이 막힌 브라우저면 기본 크기). 방이나 저녁이 바뀌어도 그 폰의 크기는 같다. */
const ZOOM_KEY = 'gambit.scZoom';
function loadZoom() {
  try { const z = Number(localStorage.getItem(ZOOM_KEY)); return Number.isInteger(z) && z >= 0 && z < ZOOMS.length && localStorage.getItem(ZOOM_KEY) !== null ? z : ZOOM_DEFAULT; } catch { return ZOOM_DEFAULT; }
}
function saveZoom(z) { try { localStorage.setItem(ZOOM_KEY, String(z)); } catch { /* 저장이 막힌 브라우저 */ } }

/**
 * 게임 설명: 요약, 규칙 목록, 예시(있는 게임만). 규칙 안내 화면과 게임 중의 "게임 설명"이 같이 쓴다.
 * 맨 아래 "자세한 규칙 보기"를 누르면 읽어 주지 않는 전체 규칙(meta.detail, 인원에 따라 다르면 detailFor: 동점, 시간 초과, 한도 등)이 펼쳐진다.
 */
function rulesContent(meta, n, spectator = false) {
  // n: 이번 참가 인원. 인원에 따라 규칙이 다른 게임(나눌까 가질까 등)은 그 인원의 문구와 예시를 보인다(core/registry.js rulesOf)
  const setup = session.pub.setup;
  const gcfg = { ...CONFIG.games[meta.id], role: setup?.role, gbEnabled: setup?.gbEnabled };
  const guide = guideView(meta, n, setup, session.pub.rules, session.pub.game?.gid, spectator);
  const detail = detailOf(meta, n, gcfg);                                     // 인원·설정에 따라 다른 게임은 읽는 문구와 같은 값으로 만든다
  const more = !(detail && detail.length) ? '' : `<div class="rule-more"><button class="btn small" data-act="more" aria-expanded="${ui.more ? 'true' : 'false'}">${ui.more ? '자세한 규칙 접기' : '자세한 규칙 보기 (동점, 시간 초과 등)'}</button>
    ${ui.more ? `<ol class="rule-list rule-detail">${detail.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>` : ''}</div>`;
  return `${guide.html}${more}`;
}

/** 규칙 안내의 "준비됐어요" 줄. 이번 게임 참가자에게만 버튼이 있고, 관전하는 사람은 명수만 본다. */
function readyBar(pub, x, inGame) {
  const r = pub.rules;
  if (!r) return '';
  const { count, clock, note } = readyInfo(pub, x.now);
  const mine = r.ok.includes(x.me);
  const beforeTalk = r.talkAllReady && r.talkMs;
  const earlyWait = !!pub.wait?.earlyStrategy;
  const label = earlyWait ? '작전 준비가 끝났어요' : r.strategy && beforeTalk ? '설명 뒤에 준비할 수 있어요'
    : r.strategy && r.talkUntil && !mine ? '작전 준비 완료'
    : beforeTalk ? '상의가 시작되면 준비할 수 있어요' : mine ? '준비 완료 (누르면 취소)'
    : r.talkAllReady && r.talkUntil ? '상의 끝, 준비됐어요' : '설명 확인, 준비됐어요';
  const button = inGame ? `<button class="btn ${mine ? 'ok' : 'primary'} wide" ${x.busy || beforeTalk || earlyWait ? 'disabled' : ''} data-act="rulesOk">${label}</button>` : '';
  return `<div class="ready-bar">${button}<p class="hint center"><b>${count}</b>${clock ? ' · ' + clock + '<br>' : ' · '}${inGame ? note : '관전 중에는 준비를 누르지 않아도 돼요'}</p></div>`;
}

function phaseHtml(pub, priv, x, mine) {
  if (pub.phase === 'lobby') {
    const sending = [...session.pending.values()].some((p) => p.type === 'ready');
    const ready = pub.rosterLocked ? '<p class="tag ok">오늘 참가가 확정됐습니다</p>'
      : `<button class="btn ${mine.ready ? 'ok' : 'primary'} wide" data-act="ready" ${sending || !session.online || pub.checkingRoster ? 'disabled' : ''}>${sending ? '준비 전송 중…' : pub.checkingRoster ? '명단 확인 중…' : mine.ready ? '준비 완료 (누르면 취소)' : '준비됐어요'}</button>
        ${pub.rosterLocked === false ? '<p class="hint">처음에 준비를 누른 분만 오늘 게임에 참가할 수 있어요.</p>' : ''}`;
    const leave = pub.rosterLocked && !pub.eve?.card ? (ui.leave
      ? `<p>나가면 오늘은 다시 참가할 수 없어요.</p><button class="btn" data-act="stay">취소</button> <button class="btn danger" data-act="leave" ${x.busy || !session.online ? 'disabled' : ''}>나가기 확정</button>`
      : '<p><button class="btn small ghost" data-act="ask-leave">오늘 모임 나가기</button></p>') : '';
    const scBtn = pub.eve && pub.eve.card ? '<button class="btn wide sc-open" data-act="sc-open">오늘의 스코어카드 보기</button>' : '';   // 닫은 스코어카드를 다시 연다
    return `<div class="panel center"><p class="big">대기실</p>${eveStatus(pub, x.me)}${scBtn}<p class="hint">참가자 ${pub.roster.length}명 · 공용 화면에서 시작하면 여기 화면이 바뀝니다</p>
      ${ready}${leave}</div>
      <p class="hint center">버전 ${BUILD}</p>`;
  }
  if (pub.phase === 'check') {
    const order = pub.check.order;
    const myTap = order ? order.taps.findIndex((t) => t.id === x.me) : -1;
    const secret = pub.check.secret ? `<div class="panel center"><p class="hint">내 폰에만 보이는 번호</p><p class="code xl">${esc((priv && priv.secret) || '…')}</p>${pub.check.secret.shown ? '<p class="hint">공용 화면의 내 번호와 같은지 확인하세요</p>' : ''}</div>` : '';
    const tap = !order ? '' : myTap >= 0 ? `<div class="panel center"><p class="big">${myTap + 1}번째</p><p class="hint">${myTap === 0 ? '가장 먼저 닿았습니다' : `1등보다 ${(order.taps[myTap].ms / 1000).toFixed(3)}초 늦게 닿았습니다`}</p></div>`
      : order.open ? `<button class="btn primary huge" ${x.busy ? 'disabled' : ''} data-act="tap">지금 누르기</button>` : `<div class="panel center">순서 점검이 멈췄습니다</div>`;
    const sense = senseHtml(pub, x);
    // 지금 눌러야 하는 것을 맨 위에 둔다: 순서 점검 버튼 → 아직 답하지 않은 소리·진동 점검 → 나머지
    const needTap = !!order && order.open && myTap < 0;
    const needSense = !!sense && !(pub.check.sense.got && pub.check.sense.got[x.me]);
    const parts = [needTap ? tap : '', needSense ? sense : '', secret, needTap ? '' : tap, needSense ? '' : sense];
    return parts.join('') || '<div class="panel center"><p class="big">시작 전 점검</p><p class="hint">공용 화면의 안내를 따라 주세요</p></div>';
  }
  if (pub.phase === 'setup' && pub.dealer) return drawHtml(pub.dealer, x, seatLine(pub, x.me));
  if (pub.phase === 'rules' && ['revivalGroup','tiebreak'].includes(pub.dealer?.step.kind))
    return '<section class="panel"><p>' + esc(seatLine(pub, x.me)) + '</p>' + (pub.dealer.step.kind === 'tiebreak' ? '<p>먼저 맞힌 사람 1점 · 먼저 두 번 맞히는 사람부터 순서가 정해져요. 아무도 못 맞힌 문제는 세지 않아요 · 갬빗 없음</p>' : '') + '<p>참가자 연결 확인 뒤 바로 시작합니다.</p></section>';
  if (pub.phase === 'setup' || pub.phase === 'rules') {
    const meta = pub.setup && pub.setup.gameId ? GAMES.get(pub.setup.gameId).meta : null;
    if (!meta) return `<div class="panel center"><p class="big">게임을 고르는 중</p><p class="hint">공용 화면을 봐 주세요</p></div>`;
    const inGame = pub.setup.picked.includes(x.me);
    if (pub.phase !== 'rules') return `<div class="panel"><p class="big">${esc(meta.name)}</p><p>${esc(meta.summary)}</p><p class="tag ${inGame ? 'ok' : ''}">${inGame ? '이번 게임 참가자입니다' : '이번 게임은 관전합니다'}</p></div>`;
    return `<div class="panel phone-lesson"><p class="big">${esc(meta.name)} <small class="lesson-seat">${esc(seatLine(pub, x.me) || (inGame ? '참가' : '관전'))}</small></p>
      ${rulesContent(meta, pub.setup.picked.length, !inGame)}</div>${readyBar(pub, x, inGame)}`;
  }
  if (pub.phase === 'play' || pub.phase === 'result') {
    const game = pub.game;
    const view = VIEWS[game.id];
    const result = pub.phase === 'result' ? resultBanner(pub, x) + resultHtml(pub.result, x.name, x.me) : '';
    if (!game.players.includes(x.me) || pub.phase === 'result') {
      return `${result}${pub.phase === 'play' ? `<p class="tag watching">${esc(seatLine(pub, x.me) || '관전 중')}</p>` : ''}<div class="spectate g-${game.id}">${safe(() => view.publicHtml(game.view, x))}</div>`;
    }
    if (!priv || priv.gid !== game.gid || !priv.view) return `<div class="panel center"><p class="hint">내 화면을 받는 중…</p></div>`;
    x.gb = priv.gbAvailable ?? undefined;
    const key = game.gid + ':' + view.localKey(game.view);
    if (key !== ui.localKey) { ui.localKey = key; ui.local = {}; x.local = ui.local; }
    return `<div class="g-${game.id}">${safe(() => view.phoneHtml(game.view, priv.view, x))}</div>`;
  }
  return '';
}

/** 대기실의 내 상태(공용 화면이 탈락을 기록하는 동안만): 생존 중인지, 탈락했다면 몇 번째 게임에서였는지. */
function eveStatus(pub, me) {
  if (!pub.eve) return '';
  const alive = pub.roster.filter((r) => !r.out).length;
  const count = `생존 ${alive}명 · 탈락 ${lobbyOutIds(pub).length}명`;
  const out = pub.eve.out[me];
  if (!out) return `<p class="eve-me ok"><b>생존 중</b><small>${count}</small></p>`;
  return `<p class="eve-me bad"><b>탈락</b><small>${out.g ? `${out.n}번째 게임 ${esc(out.g)}에서 탈락했습니다` : '공용 화면에서 탈락 처리했습니다'} · 이제부터 관전합니다</small><small>${count}</small></p>`;
}

/** 시작 전 점검의 소리·진동 칸. 경고를 직접 울려 보고, 들리는지와 진동이 오는지를 공용 화면에 알린다. */
function senseHtml(pub, x) {
  const sense = pub.check && pub.check.sense;
  if (!sense) return '';
  const canVibrate = typeof navigator.vibrate === 'function';
  const mine = sense.got && sense.got[x.me];
  const answer = (label, s, v, cls = '') => `<button class="btn ${cls}" ${x.busy ? 'disabled' : ''} data-act="sense" data-s="${s ? 1 : 0}" data-v="${v === null ? '' : v ? 1 : 0}">${label}</button>`;
  const answers = canVibrate
    ? `${answer('소리·진동 다 됨', true, true, 'primary')}${answer('소리만 됨', true, false)}${answer('진동만 됨', false, true)}${answer('둘 다 안 됨', false, false)}`
    : `${answer('소리 들림', true, null, 'primary')}${answer('소리 안 들림', false, null)}`;
  const sent = mine ? `<p class="tag ok">보냈습니다 · 소리 ${mine.s ? '들림' : '안 들림'}${mine.v === null ? '' : ` · 진동 ${mine.v ? '옴' : '안 옴'}`}</p><p class="hint center">볼륨을 바꾼 뒤 다시 누르면 결과가 바뀝니다</p>` : '';
  return `<div class="panel center sense-box"><p class="big">소리·진동 점검</p>
    <button class="btn warn wide" data-act="ring">경고 울려 보기</button>
    <p class="hint">게임 중 내 차례의 제한시간이 5초 남으면 이렇게 알려 줍니다. 경고음이 <b>나에게 들릴 만큼만</b> 폰의 볼륨을 맞춰 주세요.</p>
    ${canVibrate
    ? '<p class="hint">소리가 안 나면 볼륨(미디어 볼륨)을 올려 주세요. 진동이 안 오면 폰의 진동 설정과 무음·방해 금지 모드를 확인해 주세요.</p>'
    : '<p class="hint"><b>이 폰의 브라우저는 진동을 쓸 수 없습니다</b>(아이폰은 모두 그렇습니다). 소리와 화면 깜빡임으로 알려 드립니다.</p><p class="hint">소리가 안 나면 볼륨을 올려 주세요. 아이폰은 무음 모드에서 소리가 안 날 수 있습니다.</p>'}
    <div class="sense-answers">${answers}</div>${sent}</div>`;
}

/** 공개 정보와 개인 정보는 따로 도착하므로 잠깐 어긋날 수 있다. 그 사이에는 기다린다. */
function safe(fn) {
  try { return fn(); } catch (err) { console.warn('화면 그리기 대기', err); return `<div class="panel center"><p class="hint">화면을 맞추는 중…</p></div>`; }
}

function showAck() {
  const ack = session && session.lastAck;
  if (!ack || ack.key === ui.toastKey) return;
  ui.toastKey = ack.key;
  if (!ack.msg && ack.ok) return;
  const toast = { ok: ack.ok && !ack.bad, msg: ack.msg || '처리하지 못했습니다' };   // 오답처럼 받아들였지만 나쁜 소식은 붉게
  ui.toast = toast;
  setTimeout(() => { if (ui.toast === toast) { ui.toast = null; render(); } }, 3500);
}

app.addEventListener('click', (ev) => {
  primeSound();                                                       // 브라우저는 화면을 누른 뒤에만 소리를 내게 한다
  const wallet = ev.target.closest('[data-wallet]');
  if (wallet) {
    if (wallet.disabled || !session) return;
    const action = JSON.parse(wallet.dataset.wallet);
    walletAction(ui, session, action);
    if (action.op === 'confirm') setTimeout(render, 510);
    return render();
  }
  if (ui.wallet) return;
  const send = ev.target.closest('[data-send]');
  if (send) {
    if (send.disabled || session.busy || !session.online || session.pub?.paused || session.pub?.pausing) return;
    session.sendGame(JSON.parse(send.getAttribute('data-send')));
    if (send.hasAttribute('data-clear')) ui.local = {};
    return render();
  }
  const local = ev.target.closest('[data-ui]');
  if (local && session && session.pub && session.pub.game) {
    if (local.disabled) return;
    ui.local = VIEWS[session.pub.game.id].reduceLocal(ui.local, JSON.parse(local.getAttribute('data-ui')));
    return render();
  }
  const act = ev.target.closest('[data-act]');
  if (!act || act.disabled) return;
  const kind = act.getAttribute('data-act');
  if (kind === 'ask-leave') ui.leave = true;
  if (kind === 'stay') ui.leave = false;
  if (kind === 'leave' && ui.leave && session.online && session.pub.phase === 'lobby') {
    ui.leave = false;
    session.send('leave', {});
  }
  if (kind === 'ready') { const mine = session.pub.roster.find((r) => r.id === session.uid); session.send('ready', { on: !(mine && mine.ready) }); }
  // g: 어느 게임 설명에 누른 준비인지(엔진이 다른 설명의 늦은 준비를 거절함, G-1218-013400 A)
  if (kind === 'revivalJoin' || kind === 'revivalReady') {
    const d = session.pub.dealer;
    if (d && !session.busy && session.online) session.send(kind, { serial: d.serial, on: !d.step.ready?.includes(session.uid) });
  }
  if (kind === 'revivalRestReady') {
    const rest = session.pub.revivalRest;
    if (rest && !session.busy && session.online) session.send(kind, { at: rest.at, on: !rest.ok.includes(session.uid) });
  }
  if (kind === 'breakReady') {
    const d = session.pub.dealer;
    if (d?.rest && !session.busy && session.online) session.send('breakReady', { serial: d.serial, on: !d.rest.ok.includes(session.uid) });
  }
  if (kind === 'rulesOk' && session.pub.rules) session.send('rulesOk', { on: !session.pub.rules.ok.includes(session.uid), g: session.pub.rules.g });
  if (kind === 'sc-page') { ui.scPage = Number(act.getAttribute('data-p')) || 0; ui.scWide = false; }
  if (kind === 'sc-close') { ui.scHide = session.pub && session.pub.eve ? cardKey(session.pub.eve.card) : null; ui.scWide = false; }
  if (kind === 'sc-open') { ui.scHide = null; ui.scPage = 0; ui.scWide = false; }
  if (kind === 'sc-zoom') { ui.scZoom = Math.min(Math.max(ui.scZoom + (Number(act.getAttribute('data-d')) || 0), 0), ZOOMS.length - 1); saveZoom(ui.scZoom); }
  if (kind === 'sc-wide') ui.scWide = true;                           // 사람별 표를 가로로 크게(화면 전체를 덮음)
  if (kind === 'sc-wide-close') ui.scWide = false;                    // 그 화면 아무 데나 누르면 닫힌다
  if (kind === 'sheet') ui.sheet = true;
  if (kind === 'sheet-close') ui.sheet = false;
  if (kind === 'more') ui.more = !ui.more;
  if (kind === 'tap') session.send('tap', {});
  if (kind === 'ring') demoAlert();                                   // 경고를 시험 삼아 울린다(깜빡임, 진동, 소리)
  if (kind === 'sense') {
    const v = act.getAttribute('data-v');
    session.send('sense', { s: act.getAttribute('data-s') === '1', v: v === '' ? null : v === '1', w: ui.awake });
  }
  if (kind === 'rejoin') session.register(session.name || '참가자').catch((err) => { ui.toast = { ok: false, msg: err.message }; render(); });
  if (kind === 'copy' && navigator.clipboard) navigator.clipboard.writeText(location.href).catch(() => {});
  render();
});

app.addEventListener('submit', async (ev) => {
  ev.preventDefault();
  const form = ev.target;
  const data = new FormData(form);
  if (form.getAttribute('data-form') === 'name') {
    ui.busyName = true; ui.error = null; render();
    try {
      await session.register(String(data.get('name') || ''));
      session.start();
      ui.stage = 'run';
    } catch (err) { ui.error = err && err.message ? err.message : String(err); }
    ui.busyName = false;
    render();
  }
});

document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') render(); });
const remindPhone = roundReminder('phone', sec => {
  if (sec > 5) buzz([180, 90, 180]);   // 늦게 돌아와 이미 5초 경고 중이면 그 경고만 울린다.
});
startTicker(app, screenNow, () => render(), () => conn.serverNow(), ms => {
  if (session?.online && !session.busy) remindPhone(code, session.pub, ms);
});
keepAwake((on) => { if (ui.awake !== on) { ui.awake = on; render(); } });
boot();
