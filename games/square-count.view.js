// 네모 세기 화면. 규칙 파일이 추려 준 정보(공개 정보 v, 개인 정보 pv)만으로 그린다.

import { esc, attr, timer } from '../ui/dom.js';

function gridHtml(grid, cls = '') {
  const cols = grid[0].length;
  const head = `<span class="sq-h"></span>${grid[0].map((_, c) => `<span class="sq-h">${String.fromCharCode(65 + c)}</span>`).join('')}`;
  const rows = grid.map((row, r) => `<span class="sq-h">${r + 1}</span>${row.map((n) => `<span class="sq-c ${n === 0 ? 'zero' : ''}">${n === 0 ? '' : n}</span>`).join('')}`).join('');
  return `<div class="sq-grid ${cls}" style="--cols:${cols}">${head}${rows}</div>`;
}

function lastHtml(v, x) {
  const last = v.last;
  if (!last) return '';
  const who = last.winner ? esc(v.units.find((u) => u.id === last.winner).name) : null;
  return `<div class="panel sq-last">
    <p class="big">${who ? `<b>${who}</b> 정답!` : '시간 초과'} · 정답은 <b>${last.answer}개</b></p>
    <p class="hint">${last.rects.length ? last.rects.map((r) => (r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`)).join('  ·  ') : '해당하는 직사각형이 없습니다'}</p>
    ${v.phase === 'gap' ? `<p class="hint">다음 문제까지 ${timer(v.gapUntil, x.now)}</p>` : ''}
  </div>`;
}

function unitsHtml(v, x) {
  return `<ul class="sq-units ${v.units.length > 9 ? 'many' : ''}">${v.units.map((u) => {
    const lock = (v.locks[u.id] || 0) > x.now;
    const dots = Array.from({ length: v.need }, (_, i) => `<i class="dot ${i < u.score ? 'on' : ''}"></i>`).join('');
    return `<li class="${u.pass || u.fill ? 'pass' : ''} ${u.members.includes(x.me) ? 'me' : ''}">
      <span class="who">${esc(u.name)}</span><span class="dots">${dots}</span>
      ${u.pass ? `<span class="tag ok">${u.pass}번째 통과</span>` : u.fill ? '<span class="tag ok">채움</span>' : lock ? `<span class="tag bad">잠금 ${timer(v.locks[u.id], x.now)}</span>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

export function publicHtml(v, x) {
  const passed = v.units.filter((u) => u.pass).length;
  const head = `<header class="g-head"><h2>네모 세기</h2><span class="pill">문제 ${Math.min(v.qNo, v.total)} / ${v.total}</span><span class="pill">통과 ${passed} / ${v.goal}</span></header>`;
  const body = v.q
    ? `<div class="sq-main"><div class="sq-target">목표 숫자 <b>${v.q.target}</b>${timer(v.q.deadline, x.now, 'xl')}</div>${gridHtml(v.q.grid, 'xl')}</div>`
    : `<div class="sq-main">${v.last ? `<div class="sq-target">목표 숫자 <b>${v.last.target}</b></div>${gridHtml(v.last.grid, 'xl dim')}` : ''}${lastHtml(v, x)}</div>`;
  return `${head}<div class="g-cols">${body}<aside>${unitsHtml(v, x)}</aside></div>`;
}

export const localKey = (v) => `sq:${v.qNo}:${v.phase}`;

export function reduceLocal(local, msg) {
  const n = local.n || '';
  if (msg.k === 'd') return { n: n.length >= 3 ? n : n === '0' ? msg.d : n + msg.d };
  if (msg.k === 'bs') return { n: n.slice(0, -1) };
  return { n: '' };
}

export function phoneHtml(v, pv, x) {
  const mine = v.units.find((u) => u.id === pv.unit);
  if (pv.passed) return `<div class="panel center"><p class="big">통과했습니다</p><p class="hint">${mine.pass}번째 통과 · 남은 사람들이 끝날 때까지 기다려 주세요</p></div>${unitsHtml(v, x)}`;
  if (!v.q) return `${lastHtml(v, x)}${unitsHtml(v, x)}`;
  const locked = pv.lockUntil > x.now;
  const n = x.local.n || '';
  const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => `<button class="key" data-ui='${attr({ k: 'd', d })}'>${d}</button>`).join('');
  return `<div class="sq-phone">
    <div class="sq-target">문제 ${v.qNo} · 목표 <b>${v.q.target}</b>${timer(v.q.deadline, x.now)}</div>
    ${gridHtml(v.q.grid)}
    <p class="hint">합이 ${v.q.target}이 되는 직사각형은 모두 몇 개? · 내 정답 ${mine.score} / ${v.need}</p>
    ${locked ? `<div class="panel bad center">오답입니다. ${timer(pv.lockUntil, x.now)} 뒤에 다시 낼 수 있습니다</div>` : ''}
    <div class="sq-entry"><output class="sq-n">${n === '' ? '<i>개수</i>' : esc(n)}</output>
      <button class="btn primary" ${n === '' || locked || x.busy ? 'disabled' : ''} data-send='${attr({ t: 'answer', q: v.qNo - 1, n: Number(n) })}' data-clear="1">제출</button></div>
    <div class="keypad">${keys}<button class="key" data-ui='${attr({ k: 'clr' })}'>지움</button><button class="key" data-ui='${attr({ k: 'd', d: '0' })}'>0</button><button class="key" data-ui='${attr({ k: 'bs' })}'>←</button></div>
  </div>`;
}
