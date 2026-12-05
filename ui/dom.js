// 화면 공통 도구.

import { esc } from '../core/util.js';
export { esc };

/** 올린 판을 구분하는 표시. 공용 화면 오른쪽 위에 보인다. 새로 올린 뒤 이 값이 바뀌어 보이면 새 파일이 열린 것이다. */
export const BUILD = '12.05-3';

/** 객체를 HTML 속성에 넣을 수 있는 글자로. */
export const attr = (obj) => esc(JSON.stringify(obj));

/** 새 HTML과 달라진 부분만 고친다. 눌리는 중인 버튼이나 입력 칸이 통째로 갈아 끼워지지 않게 하려는 것이다. */
export function morph(root, html) {
  const tpl = document.createElement('template');
  tpl.innerHTML = html;
  patchChildren(root, tpl.content);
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
 * 마감 ms 전부터 startTicker가 화면을 붉게 깜빡이고, 진동을 지원하는 폰(안드로이드)은 진동도 울린다.
 */
export function urgent(until, ms = 5000) {
  return until ? `<i class="urgent-mark" data-urgent="${until}" data-urgent-ms="${ms}" hidden></i>` : '';
}

function buzz(pattern) {
  try { if (typeof navigator !== 'undefined' && navigator.vibrate) navigator.vibrate(pattern); } catch { /* 진동을 못 쓰는 기기 */ }
}

export function startTicker(root, getNow, onZero = null) {
  const fired = new Set();
  const buzzed = new Map();           // 마감 시각 → 마지막으로 진동을 울린 초
  let flashing = false;
  return setInterval(() => {
    const now = getNow();
    let hit = false;
    let urgentNow = false;
    const paused = document.body.classList.contains('is-paused');
    for (const el of root.querySelectorAll('[data-urgent]')) {
      const until = Number(el.getAttribute('data-urgent'));
      const ms = until - now;
      if (paused || ms <= 0 || ms > Number(el.getAttribute('data-urgent-ms') || 5000)) continue;
      urgentNow = true;
      const sec = Math.ceil(ms / 1000);
      if (buzzed.get(until) !== sec) {                                  // 처음에는 세 번 끊어서, 그 뒤로는 1초마다 짧게
        buzz(buzzed.has(until) ? [160] : [220, 110, 220, 110, 220]);
        buzzed.set(until, sec);
      }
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

/** 화면이 꺼지지 않게 요청한다. 지원하지 않거나 거절되어도 게임은 계속된다. 화면이 다시 보이면 다시 요청한다. */
export function keepAwake(onState = () => {}) {
  let lock = null;
  const ask = async () => {
    if (!('wakeLock' in navigator) || document.visibilityState !== 'visible') return onState(false);
    try { lock = await navigator.wakeLock.request('screen'); onState(true); lock.addEventListener('release', () => onState(false)); } catch { onState(false); }
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') ask(); });
  document.addEventListener('pointerdown', () => { if (!lock || lock.released) ask(); }, { passive: true });
  ask();
}

/** 카카오톡 같은 앱 안의 브라우저인지 짐작한다. */
export function inAppBrowser(ua = navigator.userAgent) {
  const m = /KAKAOTALK|NAVER\(inapp|Instagram|FBAN|FBAV|Line\/|DaumApps|everytimeApp/i.exec(ua);
  return m ? m[0] : null;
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
    ${res.rewards.map((w) => `<p class="hint">보상: ${esc(w.ids.map(name).join(', '))} ${w.ids.length > 1 ? '각 ' : ''}${w.amount}${esc(w.unit)} · ${esc(w.note)}</p>`).join('')}
    ${res.note ? `<p class="hint">${esc(res.note)}</p>` : ''}
  </section>`;
}
