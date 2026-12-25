// 화면 공통 도구.

import { esc } from '../core/util.js';
import { beep, primeSound } from './sound.js';
export { esc };

/** 올린 판을 구분하는 표시. 공용 화면 오른쪽 위에 보인다. 새로 올린 뒤 이 값이 바뀌어 보이면 새 파일이 열린 것이다. */
export const BUILD = '12.25-3';

/**
 * 움직이는 예시(규칙 안내와 폰의 "게임 설명"에 붙인다). 장면 [{ html, caption }]을 sec초씩 차례로 되풀이해 보여 준다.
 * CSS 애니메이션만 쓰므로 화면을 다시 그려도(morph) 끊기지 않는다. 장면 안에서
 *  - class="demo-go"인 것은 style의 --x0/--y0 자리에서 --xm/--ym 자리를 거쳐 --x1/--y1 자리로 미끄러진다(말 옮기기. 곧게 갈 때는 가운데를 --xm/--ym으로),
 *  - class="demo-pop"인 것은 작게 시작해 커지며 나타난다(말 놓기),
 *  - class="demo-pulse"인 것은 한 번 커졌다 돌아온다(제자리에 둔 말),
 *  - class="demo-late"인 것은 말이 도착한 뒤에 나타난다(새 벽),
 *  - class="demo-veil"인 것은 그 위를 덮은 판 색이 그다음에 걷힌다(새로 생긴 땅의 색),
 *  - class="demo-turn"인 것은 style의 --rot0만큼 돌아간 데서 제자리로 돈다(말 돌리기),
 *  - class="demo-after"인 것은 맨 나중(장면의 70% 무렵)에 나타나고, class="demo-fade"인 것은 그때 흐려진다(빛에 맞은 말),
 *  - class="demo-out"인 것은 옮기는 말이 도착할 때 사라진다(잡힌 말, 내려놓은 포로, 가려지는 숫자),
 *  - class="demo-in"인 것은 처음에 커지며 나타난다(놓는 타일, 고르는 칸), class="demo-off"인 것은 깜빡인 뒤 일찍 사라진다(철거권으로 지우는 벽).
 * 모두 장면이 열릴 때마다 한 번씩. 장면 안에서 따로 시간을 맞출 때는 장면 하나가 전체 주기의 100/장면 수 %다.
 * head: 제목 아래, 장면 위에 늘 보이는 것(말 이름표 등).
 */
export function demoHtml(scenes, { sec = 2.8, title = '움직이는 예시', head = '' } = {}) {
  const n = scenes.length, cycle = n * sec, slot = 100 / n;
  const f = (x) => x.toFixed(3);
  const css = `@keyframes demo-${n}{0%,${f(slot - 0.01)}%{visibility:visible}${f(slot)}%,100%{visibility:hidden}}`
    + `@keyframes demo-go-${n}{0%,${f(slot * 0.18)}%{left:var(--x0);top:var(--y0)}${f(slot * 0.34)}%{left:var(--xm);top:var(--ym)}${f(slot * 0.5)}%,100%{left:var(--x1);top:var(--y1)}}`
    + `@keyframes demo-pop-${n}{0%,${f(slot * 0.12)}%{transform:translate(-50%,-50%) scale(0)}${f(slot * 0.3)}%,100%{transform:translate(-50%,-50%) scale(1)}}`
    + `@keyframes demo-pulse-${n}{0%,${f(slot * 0.12)}%,${f(slot * 0.36)}%,100%{transform:scale(1)}${f(slot * 0.24)}%{transform:scale(1.3)}}`
    + `@keyframes demo-late-${n}{0%,${f(slot * 0.54)}%{opacity:0}${f(slot * 0.6)}%,100%{opacity:1}}`
    + `@keyframes demo-veil-${n}{0%,${f(slot * 0.62)}%{opacity:1}${f(slot * 0.72)}%,100%{opacity:0}}`
    + `@keyframes demo-turn-${n}{0%,${f(slot * 0.12)}%{transform:rotate(var(--rot0))}${f(slot * 0.32)}%,100%{transform:rotate(0deg)}}`
    + `@keyframes demo-after-${n}{0%,${f(slot * 0.7)}%{opacity:0}${f(slot * 0.74)}%,100%{opacity:1}}`
    + `@keyframes demo-fade-${n}{0%,${f(slot * 0.7)}%{opacity:1}${f(slot * 0.76)}%,100%{opacity:.4}}`
    + `@keyframes demo-out-${n}{0%,${f(slot * 0.5)}%{opacity:1}${f(slot * 0.55)}%,100%{opacity:0}}`
    + `@keyframes demo-in-${n}{0%,${f(slot * 0.15)}%{transform:scale(0)}${f(slot * 0.3)}%,100%{transform:scale(1)}}`
    + `@keyframes demo-off-${n}{0%,${f(slot * 0.08)}%{opacity:1}${f(slot * 0.12)}%,${f(slot * 0.16)}%{opacity:.2}${f(slot * 0.2)}%{opacity:1}${f(slot * 0.26)}%,100%{opacity:0}}`;
  const vars = ['go', 'pop', 'pulse', 'late', 'veil', 'turn', 'after', 'fade', 'out', 'off', 'in'].map((a) => `--demo-${a}:demo-${a}-${n}`).join(';');
  const body = scenes.map((s, k) => `<div class="demo-scene" style="--demo-cycle:${cycle}s;--demo-delay:${f(k * sec - cycle)}s;${vars};animation-name:demo-${n}">${s.html}<p class="demo-cap"><b>${k + 1}/${n}</b> ${esc(s.caption)}</p></div>`).join('');
  return `<figure class="demo"><figcaption class="demo-title">${esc(title)}</figcaption>${head}<style>${css}</style><div class="demo-stage">${body}</div></figure>`;
}

/** 객체를 HTML 속성에 넣을 수 있는 글자로. */
export const attr = (obj) => esc(JSON.stringify(obj));

// 예시의 쪽과 재생 상태는 기기마다 별개다. 준비 인원 등이 바뀌어 화면을 다시 그려도 유지한다.
// 진행 막대의 CSS 애니메이션이 끝나면 다음 쪽으로 넘어간다. 창을 닫으면 함께 사라진다.
const demoPages = new WeakMap();
function syncDemoPages(deck) {
  let state = demoPages.get(deck);
  if (!state) {
    state = { index: 0, paused: false };
    demoPages.set(deck, state);
    const move = (delta) => {
      const count = deck.querySelectorAll('.demo-scene').length;
      state.index = (state.index + count + delta) % count;
      syncDemoPages(deck);
    };
    deck.addEventListener('click', (ev) => {
      const button = ev.target.closest('[data-step]');
      if (!button) return;
      const delta = Number(button.dataset.step);
      state.paused = delta ? true : !state.paused;
      move(delta);
    });
    deck.addEventListener('animationend', (ev) => {
      if (ev.animationName === 'demo-page-time' && !state.paused && ev.target.closest('.is-current')) move(1);
    });
  }
  deck.querySelectorAll('.demo-scene').forEach((scene, i) => {
    scene.classList.toggle('is-current', state.index === i);
  });
  deck.classList.toggle('is-paused', state.paused);
  const toggle = deck.querySelector('[data-step="0"]');
  toggle.textContent = state.paused ? '자동 재생' : '멈춤';
}

export function pagedDemoHtml(scenes, title) {
  const body = scenes.map((s, k) => `<div class="demo-scene" style="--page-sec:${s.sec}s">
    ${s.html}<p class="demo-cap"><b>${k + 1}/${scenes.length}</b> ${esc(s.caption)}</p>
    <i class="demo-progress" aria-hidden="true"></i></div>`).join('');
  return `<figure class="demo demo-pages" data-k="${esc(title)}"><figcaption class="demo-title">${esc(title)}</figcaption>
    <div class="demo-stage">${body}</div>
    <div class="demo-nav" role="group" aria-label="예시 넘기기">
      <button type="button" class="btn small" data-step="-1">이전</button>
      <button type="button" class="btn small" data-step="0">멈춤</button>
      <button type="button" class="btn small" data-step="1">다음</button>
    </div></figure>`;
}

/** 새 HTML과 달라진 부분만 고친다. 눌리는 중인 버튼이나 입력 칸이 통째로 갈아 끼워지지 않게 하려는 것이다. */
export function morph(root, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  patchChildren(root, tpl.content);
  if (html.includes('demo-pages')) root.querySelectorAll('.demo-pages').forEach(syncDemoPages);
}

function patchChildren(a, b) {
  let ac = a.firstChild;
  let bc = b.firstChild;
  while (bc) {
    const next = bc.nextSibling;
    if (!ac) a.appendChild(bc);
    else if (sameKind(ac, bc)) { patchNode(ac, bc); ac = ac.nextSibling; }
    else { a.insertBefore(bc, ac); const old = ac; ac = ac.nextSibling; a.removeChild(old); }
    bc = next;
  }
  while (ac) { const next = ac.nextSibling; a.removeChild(ac); ac = next; }
}

function sameKind(x, y) {
  if (x.nodeType !== y.nodeType || x.nodeName !== y.nodeName) return false;
  return x.nodeType !== 1 || x.getAttribute('data-k') === y.getAttribute('data-k');
}

function patchNode(x, y) {
  if (x.nodeType !== 1) { if (x.nodeValue !== y.nodeValue) x.nodeValue = y.nodeValue; return; }
  // data-k가 같으면 진행 중인 안내의 재생 위치와 눌린 버튼을 유지한다.
  if (x.hasAttribute('data-presentation')) return;
  for (const { name } of [...x.attributes]) if (!y.hasAttribute(name)) x.removeAttribute(name);
  for (const { name, value } of [...y.attributes]) if (x.getAttribute(name) !== value) x.setAttribute(name, value);
  if (x.nodeName === 'INPUT' || x.nodeName === 'TEXTAREA') return;
  patchChildren(x, y);
}

export function left(ms) {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return s >= 60 ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` : `${s}초`;
}

/** 남은 시간 표시. 화면을 다시 그리지 않아도 startTicker가 숫자를 계속 갱신한다. */
export function timer(until, now, cls = '') {
  if (!until) return '';
  const ms = until - now;
  return `<span class="timer ${cls} ${ms < 10000 ? 'hot' : ''}" data-until="${until}">${left(ms)}</span>`;
}

/** 0.1초 단위로 적은 시간(예: 12.3). 0.1초 미만은 버린다. */
export const tenths = (ms) => (Math.max(0, Math.floor(ms / 100)) / 10).toFixed(1);

/** 흐른 시간 표시(위로 올라가는 시계). since부터 지금까지를 0.1초 단위로 보여 주고, startTicker가 숫자를 계속 갱신한다. */
export function stopwatch(since, now, cls = '') {
  if (!since) return '';
  return `<span class="stopwatch ${cls}" data-since="${since}">${tenths(now - since)}</span>`;
}

// 0이 된 뒤에도 잠깐은 화면을 덮어 둔다. 공용 화면이 다음 문제를 여는 데 0.3초쯤(먼저 낸 입력을 기다리는 시간) 걸리고 폰에 닿는 데 조금 더 걸리는데,
// 그 사이에 지난 문제 화면이 다시 비치지 않게 하려는 것이다. 다음 문제가 오면 화면을 새로 그리면서 사라진다.
const COUNT_HOLD_MS = 1200;
const countShown = (ms, countMs) => ms > -COUNT_HOLD_MS && ms <= countMs;
const countText = (ms) => (ms > 0 ? String(Math.ceil(ms / 1000)) : '');

/** 화면 가득 3, 2, 1을 보여 주는 카운트다운. until 직전 countMs 동안 보이고, 숫자는 startTicker가 갱신한다. */
export function countdown(until, countMs, now, label = '') {
  if (!until) return '';
  const ms = until - now;
  return `<div class="countdown" data-count="${until}" data-count-ms="${countMs}" ${countShown(ms, countMs) ? '' : 'hidden'}><b>${countText(ms)}</b><span>${esc(label)}</span></div>`;
}

/**
 * 마감이 임박했음을 알리는 표시(화면에는 보이지 않는다). 폰 화면에서 "지금 내가 눌러야 하는 일"에만 붙인다.
 * 마감 ms 전부터 startTicker가 화면을 붉게 깜빡이고, 작은 경고음을 내고, 진동을 지원하는 폰(안드로이드)은 진동도 울린다.
 * 제한시간이 있는 내 차례에는 모두 붙인다(사용자 결정 12/05).
 */
export function urgent(until, ms = 5000) {
  return until ? `<i class="urgent-mark" data-urgent="${until}" data-urgent-ms="${ms}" hidden></i>` : '';
}

export function buzz(pattern) {
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pattern); } catch { /* 진동을 못 쓰는 기기 */ }
}

/** 경고 한 번: 진동과 경고음을 같은 박자로 낸다. 처음에는 세 번 끊어서, 그 뒤로는 1초마다 짧게 한 번. */
function ring(first) {
  const pattern = first ? [220, 110, 220, 110, 220] : [160];
  buzz(pattern);
  beep(pattern);
}

const demo = { until: 0, sec: null };
/** 경고를 시험 삼아 울린다(시작 전 점검의 "경고 울려 보기"). 실제 경고와 같은 깜빡임, 진동, 소리가 ms 동안 난다. 버튼을 누른 자리에서 부른다. */
export function demoAlert(ms = 2600) {
  primeSound();
  demo.until = Date.now() + ms;
  demo.sec = Math.ceil(ms / 1000);
  ring(true);
}

// 마감 시각은 일시정지로 바뀐다. 방·게임·판으로 구분해 재개나 새로고침 때 중복 알림을 막는다.
export function roundReminder(channel, notify) {
  let last;
  const slot = 'gambit.reminder.' + channel;
  try { last = sessionStorage.getItem(slot); } catch { /* 저장을 막은 탭에서는 메모리만 쓴다. */ }
  return (room, pub, ms) => {
    if (!pub?.game || pub.phase !== 'play' || pub.paused || pub.pausing || ms <= 0) return;
    const key = [room, pub.game.gid, pub.game.view.round].join(':');
    if (last === key) return;
    last = key;
    try { sessionStorage.setItem(slot, key); } catch { /* 메모리로 중복 방지 */ }
    notify(Math.ceil(ms / 1000));
  };
}

export function startTicker(root, getNow, onZero = null, serverNow = getNow, onReminder = null) {
  // 위로 올라가는 시계(stopwatch)는 0.1초 단위라 더 자주 고친다
  setInterval(() => {
    const els = root.querySelectorAll('[data-since]');
    if (!els.length) return;
    const now = getNow();
    for (const el of els) { const text = tenths(now - Number(el.getAttribute('data-since'))); if (el.textContent !== text) el.textContent = text; }
  }, 50);
  const fired = new Set();
  const buzzed = new Map();           // 마감 시각 → 마지막으로 경고를 울린 초
  let flashing = false;
  return setInterval(() => {
    const now = getNow();
    let hit = false;
    let urgentNow = false;
    // 판의 시계가 멈춰 있어도 복귀 안내의 남은 시간은 서버 시계로 줄어든다.
    for (const el of root.querySelectorAll('[data-wait-until]')) {
      const text = leftText(Number(el.dataset.waitUntil) - serverNow());
      if (el.textContent !== text) el.textContent = text;
    }
    const paused = document.body.classList.contains('is-paused');
    for (const el of root.querySelectorAll('[data-remind]')) {
      const ms = Number(el.dataset.remind) - now;
      const show = !paused && ms > 0 && ms <= Number(el.dataset.lead);
      if (el.hidden === show) el.hidden = !show;
      if (show) onReminder?.(ms);
    }
    for (const el of root.querySelectorAll('[data-urgent]')) {
      const until = Number(el.getAttribute('data-urgent'));
      const ms = until - now;
      if (paused || ms <= 0 || ms > Number(el.getAttribute('data-urgent-ms') || 5000)) continue;
      urgentNow = true;
      const sec = Math.ceil(ms / 1000);
      if (buzzed.get(until) !== sec) { ring(!buzzed.has(until)); buzzed.set(until, sec); }
    }
    const demoLeft = demo.until - Date.now();                        // 시험 삼아 울리는 경고(기기 시계로 잰다)
    if (demoLeft > 0) {
      urgentNow = true;
      const sec = Math.ceil(demoLeft / 1000);
      if (demo.sec !== sec) { ring(false); demo.sec = sec; }
    }
    if (urgentNow !== flashing) { flashing = urgentNow; document.body.classList.toggle('urgent', flashing); }
    for (const el of root.querySelectorAll('[data-count]')) {
      const ms = Number(el.getAttribute('data-count')) - now;
      const show = countShown(ms, Number(el.getAttribute('data-count-ms') || 3000));
      if (el.hidden === show) el.hidden = !show;
      if (show) { const num = el.querySelector('b'); const text = countText(ms); if (num && num.textContent !== text) num.textContent = text; }
    }
    for (const el of root.querySelectorAll('[data-until]')) {
      const until = el.getAttribute('data-until');
      const ms = Number(until) - now;
      const text = left(ms);
      if (el.textContent !== text) el.textContent = text;
      el.classList.toggle('hot', ms < 10000);
      if (ms <= 0 && !fired.has(until)) { fired.add(until); hit = true; }
    }
    if (hit && onZero) onZero();                      // 시간이 다 된 표시가 있으면 화면을 한 번 다시 그린다
  }, 200);
}

/**
 * 화면이 꺼지지 않게 요청한다(Screen Wake Lock). 지원하지 않거나 거절되어도 게임은 계속된다.
 * - 화면이 보이는 동안에만 유지된다. 다른 탭이나 앱으로 갔다 오면 브라우저가 풀어 버리므로, 화면이 다시 보일 때와 화면을 누를 때 다시 요청한다.
 * - 크롬·엣지 84, 파이어폭스 126, 사파리 16.4(아이폰·아이패드·맥) 이상에서 된다. 그보다 오래된 기기나 절전 모드에서는 안 될 수 있다.
 * - onState(true/false)로 지금 유지되고 있는지 알려 준다. 화면에 "화면 꺼짐 주의" 표시를 띄우는 데 쓴다.
 */
export function keepAwake(onState = () => {}) {
  let lock = null;
  let asking = false;
  const held = () => !!lock && !lock.released;
  const ask = async () => {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return onState(false);
    if (held() || asking) return;
    asking = true;
    try {
      lock = await navigator.wakeLock.request('screen');
      onState(true);
      lock.addEventListener('release', () => onState(false));
    } catch { onState(false); }
    asking = false;
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ask(); });
  document.addEventListener('pointerdown', () => { if (!held()) ask(); }, { passive: true });
  ask();
}

/** 카카오톡 같은 앱 안의 브라우저인지 짐작한다. */
export function inAppBrowser(ua = navigator.userAgent) {
  const m = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.exec(ua);
  return m ? m[0] : null;
}

/** 관리자 화면의 "허락한 기기" 목록에 보일 이 기기의 짧은 이름. 브라우저와 기기 종류만 적는다. */
export function deviceLabel(ua = navigator.userAgent) {
  const os = /iPad/.test(ua) ? '아이패드' : /iPhone/.test(ua) ? '아이폰' : /Android/.test(ua) ? '안드로이드' : /Windows/.test(ua) ? '윈도우' : /CrOS/.test(ua) ? '크롬북' : /Mac OS X|Macintosh/.test(ua) ? '맥' : /Linux/.test(ua) ? '리눅스' : '기기';
  const br = /SamsungBrowser/.test(ua) ? '삼성 인터넷' : /Edg\//.test(ua) ? '엣지' : /Whale/.test(ua) ? '웨일' : /Firefox|FxiOS/.test(ua) ? '파이어폭스' : /CriOS|Chrome/.test(ua) ? '크롬' : /Safari/.test(ua) ? '사파리' : '브라우저';
  return `${br} · ${os}`;
}

/** 남은 시간을 "23시간 12분", "9분 41초"처럼 적는다. */
export function leftText(ms) {
  const sec = Math.max(0, Math.ceil(ms / 1000));
  if (sec >= 3600) return `${Math.floor(sec / 3600)}시간 ${Math.floor((sec % 3600) / 60)}분`;
  if (sec >= 60) return `${Math.floor(sec / 60)}분 ${sec % 60}초`;
  return `${sec}초`;
}

export function connectionBanner(pub, now, names = []) {
  const w = pub.wait;
  if (!w) return '';
  const until = Math.min(w.until, w.goAt ?? Infinity);
  const waiting = w.count && names.length === w.count
    ? names.map(esc).join('·') + ' 님의 연결을 기다려요'
    : '연결이 끊긴 ' + w.count + '명을 기다려요';
  const clock = `<b data-wait-until="${until}">${leftText(until - now)}</b>`;
  const action = pub.phase === 'rules' ? '시작 준비를 이어가요' : '다시 시작해요';
  const end = pub.phase === 'rules' ? '' : '시간이 끝나면 경기를 이어가요.';
  return `<div class="banner hot" role="status">${w.count ? `${waiting} · ${clock} 남음. ${end}` : `모두 돌아왔어요. ${clock} 뒤 ${action}.`}</div>`;
}

export const browserSched = {
  after(ms, fn) { const id = setTimeout(fn, ms); return () => clearTimeout(id); },
};

export function resultHtml(result, name, me = null) {
  if (!result) return '';
  const res = result.res;
  const row = (r, rank) => `<li class="${r.ids.includes(me) ? 'me' : ''} ${r.ids.some((id) => res.eliminated.includes(id)) ? 'out' : ''}">
    <span class="rank">${rank}</span><span class="who">${esc(r.name || r.ids.map(name).join('·'))}</span><span class="note">${esc(r.label || '')}</span>
    ${r.ids.some((id) => res.eliminated.includes(id)) ? '<span class="tag bad">탈락</span>' : ''}</li>`;
  return `<section class="result">
    <h2>${esc(result.name)} 결과</h2>
    <ol class="ranks">${res.rankings.map((r) => row(r, r.rank)).join('')}${res.unranked.map((r) => row(r, '–')).join('')}</ol>
    ${res.rewards.map((w) => w.unit === '갬빗' && w.ids.length && w.ids.every(id => res.revived?.includes(id))
      ? w.ids.map(id => `<p class="hint">${esc(name(id))} 님 갬빗 ${w.amount}개</p>`).join('')
      : `<p class="hint">보상: ${esc(w.ids.map(name).join(', '))} ${w.ids.length > 1 ? '각 ' : ''}${w.amount}${esc(w.unit)} · ${esc(w.note)}</p>`).join('')}
    ${res.note ? `<p class="hint">${esc(res.note)}</p>` : ''}
  </section>`;
}
