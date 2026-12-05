// 공용 화면(호스트). 이 창이 방의 진행과 판정을 맡는다.

import { CONFIG } from '../config.js';
import { connect, transportName } from '../core/transport.js';
import { HostEngine, problemWith } from '../core/engine.js';
import { GAMES, GAME_LIST } from '../core/registry.js';
import { createRoom, P } from '../core/room.js';
import { normalizeCode } from '../core/util.js';
import { morph, esc, attr, timer, startTicker, keepAwake, browserSched, resultHtml, BUILD } from './dom.js';
import { speech, primeSpeech, toggleSpeech, say } from './speech.js';
import { VIEWS } from './views.js';

const app = document.getElementById('app');
const ui = { stage: 'boot', error: null, online: {}, confirm: null, toast: null, awake: false, saved: null };
let conn = null, engine = null, code = '';

const store = {
  get(k) { try { return localStorage.getItem(k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem(k, v); } catch { /* 저장이 막힌 브라우저 */ } },
};

async function boot() {
  const params = new URLSearchParams(location.search);
  code = normalizeCode(params.get('room') || '');
  ui.saved = store.get('gambit.host.room');
  if (!code && !params.has('new') && ui.saved) { ui.stage = 'choose'; return render(); }
  ui.stage = 'connecting';
  render();
  setTimeout(() => { if (ui.stage === 'connecting') { ui.slow = true; render(); } }, 8000);
  try {
    conn = await connect(CONFIG);
    await conn.signIn();
    if (!code) {
      code = await createRoom(conn, { len: CONFIG.room.codeLen });
      history.replaceState(null, '', `?room=${code}`);
    }
    store.set('gambit.host.room', code);
    engine = new HostEngine({ conn, code, games: GAMES, cfg: CONFIG, sched: browserSched, onChange: render, log: (...a) => console.warn(...a) });
    await engine.start();
    conn.onValue(P.presence(code), (map) => {
      ui.online = Object.fromEntries(Object.entries(map || {}).map(([uid, v]) => [uid, !!v && Object.keys(v).length > 0]));
      render();
    });
    ui.stage = 'run';
    window.__engine = engine;                           // 점검용
  } catch (err) {
    console.error(err);
    ui.stage = 'error';
    ui.error = err && err.code === 'PERMISSION_DENIED'
      ? `이 브라우저는 ${code} 방의 공용 화면이 아닙니다. 방을 만든 기기의 같은 브라우저에서 열거나 새 방을 만들어 주세요.`
      : `연결하지 못했습니다: ${err && err.message ? err.message : err}`;
  }
  render();
}

const joinUrl = () => new URL(`play.html?room=${code}`, location.href).href;
/** 화면에 쓰는 현재 시각. 일시정지 중에는 멈춘 시각에 머문다(남은 시간 표시가 흐르지 않게). */
const screenNow = () => { const pub = engine && engine.pub; return pub && pub.paused && pub.pausedAt ? pub.pausedAt : conn ? conn.serverNow() : Date.now(); };
const nameOf = (id) => { const r = engine && engine.s && engine.s.roster[id]; return r ? r.name : '?'; };
function toast(text) { ui.toast = text; render(); setTimeout(() => { if (ui.toast === text) { ui.toast = null; render(); } }, 3500); }
const cmd = (type, payload) => `data-cmd='${attr({ type, payload })}'`;
const btn = (label, type, payload, cls = '', off = false) => `<button class="btn ${cls}" ${off ? 'disabled' : ''} ${cmd(type, payload)}>${label}</button>`;
const sure = (label, key, type, payload, cls = '') => `<button class="btn ${cls} ${ui.confirm === key ? 'danger' : ''}" data-confirm="${esc(key)}" ${cmd(type, payload)}>${ui.confirm === key ? '한 번 더 누르면 실행' : label}</button>`;

function render() { morph(app, html()); announce(); }

/** 게임 화면이 정해 둔 안내 문장을 소리 내어 읽는다. 같은 안내는 한 번만 읽는다. */
let spokenKey = null;
function announce() {
  const pub = engine && engine.pub;
  if (!pub || pub.phase !== 'play' || !pub.game || pub.paused || engine.yielded) return;
  const view = VIEWS[pub.game.id];
  const a = view && view.announce ? view.announce(pub.game.view) : null;
  const key = a ? `${pub.game.gid}:${a.key}` : null;
  if (key === spokenKey) return;
  spokenKey = key;
  if (a) say(a.text);
}

function html() {
  if (ui.stage === 'boot' || ui.stage === 'connecting') return `<main class="center-page"><h1>바보 중에 젤 똑똑이</h1><p class="hint">공용 화면을 준비하는 중…</p>${ui.slow ? '<p class="hint bad">연결이 오래 걸립니다. 인터넷 연결을 확인해 주세요.</p>' : ''}</main>`;
  if (ui.stage === 'choose') return `<main class="center-page"><h1>바보 중에 젤 똑똑이</h1>
    <p>이 브라우저에서 열었던 방 <b class="code">${esc(ui.saved)}</b> 이(가) 있습니다.</p>
    <div class="row"><a class="btn primary" href="?room=${esc(ui.saved)}">이어서 열기</a><a class="btn" href="?new=1">새 방 만들기</a></div></main>`;
  if (ui.stage === 'error') return `<main class="center-page"><h1>공용 화면을 열 수 없습니다</h1><p>${esc(ui.error)}</p><div class="row"><a class="btn primary" href="?new=1">새 방 만들기</a><a class="btn" href="index.html">처음으로</a></div></main>`;
  const pub = engine.pub;
  if (!pub) return `<main class="center-page"><p class="hint">방을 불러오는 중…</p></main>`;
  const x = { me: null, now: screenNow(), name: nameOf, local: {}, busy: false };
  const status = [
    `<span class="pill ${engine.connected ? 'ok' : 'bad'}">${engine.connected ? '연결됨' : '연결 끊김'}</span>`,
    engine.lastCommitError ? `<span class="pill bad">기록 실패</span>` : '',
    `<span class="pill quiet">${transportName(CONFIG)}</span>`,
    speech.supported ? `<button class="pill ${speech.on ? 'ok' : 'quiet'} as-btn" data-act="voice" title="공용 화면의 음성 안내를 켜거나 끕니다">음성 안내 ${speech.on ? '켜짐' : '꺼짐'}</button>` : `<span class="pill quiet" title="이 브라우저는 읽어 주기 기능이 없습니다">음성 안내 불가</span>`,
    `<span class="pill quiet" title="올린 판 표시">버전 ${BUILD}</span>`,
    ui.awake ? '' : `<span class="pill quiet" title="이 브라우저는 화면 꺼짐 방지를 쓸 수 없습니다">화면 꺼짐 주의</span>`,
  ].join('');
  const bar = `<header class="topbar"><span class="brand">바보 중에 젤 똑똑이</span><span class="room">방 코드 <b class="code">${esc(code)}</b></span><span class="url">${esc(joinUrl())}</span><span class="grow"></span>${status}</header>`;
  const overlay = engine.yielded ? `<div class="overlay"><div class="panel center"><h2>이 창은 멈췄습니다</h2><p>같은 방의 공용 화면이 다른 창에서 열렸습니다.</p><a class="btn primary" href="?room=${esc(code)}">이 창에서 다시 맡기</a></div></div>` : '';
  const err = pub.err ? `<div class="banner bad">${esc(pub.err)} ${btn('닫기', 'error.clear', {}, 'small')}</div>` : '';
  const paused = pub.paused ? `<div class="banner hot">일시정지 중입니다. 시간이 멈춰 있습니다.</div>` : '';
  const toastHtml = ui.toast ? `<div class="toast">${esc(ui.toast)}</div>` : '';
  return `${bar}${err}${paused}<main class="stage phase-${pub.phase}">${phaseHtml(pub, x)}</main>${toastHtml}${overlay}`;
}

function rosterHtml(pub, { kick = false, pickable = null } = {}) {
  if (!pub.roster.length) return `<p class="hint big">아직 아무도 들어오지 않았습니다. 폰에서 위 주소를 열거나 방 코드를 입력하세요.</p>`;
  return `<ul class="roster">${pub.roster.map((r) => {
    const on = ui.online[r.id];
    const picked = pickable && pickable.includes(r.id);
    const inner = `<i class="dot ${on ? 'on' : ''}" title="${on ? '접속 중' : '끊김'}"></i><span class="who">${esc(r.name)}</span>${r.ready ? '<span class="tag ok">준비</span>' : ''}`;
    if (pickable) return `<li><button class="pick ${picked ? 'sel' : ''}" ${cmd('setup.toggle', { uid: r.id })}>${inner}</button></li>`;
    return `<li>${inner}${kick ? `<button class="x ${ui.confirm === 'kick:' + r.id ? 'danger' : ''}" data-confirm="kick:${esc(r.id)}" ${cmd('kick', { uid: r.id })} title="내보내기">${ui.confirm === 'kick:' + r.id ? '내보내기?' : '×'}</button>` : ''}</li>`;
  }).join('')}</ul>`;
}

function phaseHtml(pub, x) {
  const online = pub.roster.filter((r) => ui.online[r.id]).length;
  if (pub.phase === 'lobby') {
    return `<section class="lobby"><div class="join-box"><p>폰으로 들어오세요</p><p class="code xl">${esc(code)}</p><p class="url">${esc(joinUrl())}</p></div>
      <h2>참가자 ${pub.roster.length}명 <small>(접속 ${online}명)</small></h2>${rosterHtml(pub, { kick: true })}</section>
      <footer class="controls"><a class="btn ghost left" href="bots.html?room=${esc(code)}" target="_blank" rel="noopener" title="혼자 시험할 때 쓰는 연습 상대를 새 창에서 들여보냅니다">연습 상대<span class="wide"> (혼자 시험용)</span></a>${btn('연결 점검', 'check.open', {}, '', !pub.roster.length)}${btn('게임 고르기', 'setup.open', {}, 'primary', !pub.roster.length)}</footer>`;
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
    return `<section class="check g-cols even"><div class="panel"><h2>비밀 채널 점검</h2>${secretBox}</div><div class="panel"><h2>순서 점검</h2>${orderBox}</div></section>
      <footer class="controls">${btn('대기실로', 'check.close', {})}</footer>`;
  }
  if (pub.phase === 'setup') {
    const picked = pub.setup.picked;
    const meta = pub.setup.gameId ? GAMES.get(pub.setup.gameId).meta : null;
    const problem = meta ? problemWith(meta, picked.length) : '게임을 고르세요';
    const cards = GAME_LIST.map((g) => `<button class="game-card ${meta && meta.id === g.meta.id ? 'sel' : ''}" ${cmd('setup.game', { id: g.meta.id })}>
      <h3>${esc(g.meta.name)}</h3><p>${esc(g.meta.summary)}</p><span class="tag">${g.meta.minPlayers === g.meta.maxPlayers ? `${g.meta.minPlayers}명` : `${g.meta.minPlayers}~${g.meta.maxPlayers}명`}</span><span class="tag quiet">${esc(g.meta.source)}</span></button>`).join('');
    return `<section class="setup"><h2>게임 고르기</h2><div class="game-cards">${cards}</div>
      ${meta ? `<h2>참가자 고르기 <small>${picked.length}명 선택</small> ${btn('전원', 'setup.all', {}, 'small')}${btn('비우기', 'setup.none', {}, 'small')}</h2>${rosterHtml(pub, { pickable: picked })}` : ''}
      ${problem ? `<p class="hint bad">${esc(problem)}</p>` : ''}</section>
      <footer class="controls">${btn('취소', 'setup.close', {})}${btn('규칙 안내로', 'setup.rules', {}, 'primary', !!problem)}</footer>`;
  }
  if (pub.phase === 'rules') {
    const meta = GAMES.get(pub.setup.gameId).meta;
    return `<section class="rules"><h2>${esc(meta.name)}</h2><p class="big">${esc(meta.summary)}</p><div class="rules-body ${VIEWS[meta.id].rulesHtml ? 'split' : ''}"><ol class="rule-list">${meta.rules.map((r) => `<li>${esc(r)}</li>`).join('')}</ol>${VIEWS[meta.id].rulesHtml ? VIEWS[meta.id].rulesHtml() : ''}</div>
      <p class="hint">참가자 ${pub.setup.picked.length}명: ${esc(pub.setup.picked.map(nameOf).join(', '))}</p></section>
      <footer class="controls">${btn('뒤로', 'rules.back', {})}${btn('게임 시작', 'rules.start', {}, 'primary')}</footer>`;
  }
  if (pub.phase === 'play') {
    const view = VIEWS[pub.game.id];
    return `<section class="game g-${pub.game.id}">${view.publicHtml(pub.game.view, x)}</section>
      <footer class="controls">${pub.paused ? btn('재개', 'game.resume', {}, 'primary') : btn('일시정지', 'game.pause', {})}${btn('대신 진행', 'game.force', {})}${sure('게임 중단', 'abort', 'game.abort', {})}</footer>`;
  }
  if (pub.phase === 'result') {
    const view = VIEWS[pub.game.id];
    return `<section class="game g-cols even">${resultHtml(pub.result, nameOf)}<div class="final g-${pub.game.id}">${view.publicHtml(pub.game.view, x)}</div></section>
      <footer class="controls">${btn('대기실로', 'result.close', {}, 'primary')}</footer>`;
  }
  return '';
}

app.addEventListener('click', (ev) => {
  primeSpeech();                                                      // 브라우저는 화면을 누른 뒤에만 소리를 내게 한다
  if (ev.target.closest('[data-act="voice"]')) { if (toggleSpeech()) say('음성 안내를 켰습니다.'); render(); return; }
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
  const result = engine.command(type, payload || {});
  if (!result.ok) toast(result.error || '실행하지 못했습니다');
  else render();
});

startTicker(app, screenNow, () => render());
keepAwake((on) => { if (ui.awake !== on) { ui.awake = on; render(); } });
boot();
