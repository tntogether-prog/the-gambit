// 화면 공통 도구.

import { esc } from '../core/util.js';
export { esc };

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

export function startTicker(root, getNow, onZero = null) {
  const fired = new Set();
  return setInterval(() => {
    const now = getNow();
    let hit = false;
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
