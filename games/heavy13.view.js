// 무거운 13 화면.

import { esc, attr, timer, urgent } from '../ui/dom.js';

const COLOR_NAME = { R: '빨강', G: '초록', B: '파랑', W: '무지개' };
const chip = (c, text = '') => `<i class="chip c-${c}">${text}</i>`;

function pedestals(v) {
  return `<div class="h13-peds">${['R', 'G', 'B'].map((c) => {
    const rocks = v.ped[c];
    const sum = rocks.reduce((a, n) => a + n, 0);
    return `<div class="ped c-${c}"><h3>${COLOR_NAME[c]}</h3><div class="rocks">${rocks.map((n) => `<b class="rock">${n}</b>`).join('') || '<span class="hint">비어 있음</span>'}</div>
      <p class="sum">합 <b>${sum}</b> / ${v.bust} · 바위 ${rocks.length}개</p></div>`;
  }).join('')}</div>`;
}

function logHtml(log, x, title) {
  if (!log || !log.length) return '';
  return `<div class="panel h13-log"><h4>${title}</h4><ol>${log.map((e) => (e.hold
    ? `<li class="quiet">${esc(x.name(e.id))} 보류</li>`
    : `<li class="${e.pen ? 'bad' : ''}">${esc(x.name(e.id))} · <b>${e.n}</b> ${chip(e.c)} → ${COLOR_NAME[e.to]} (합 ${e.sum})${e.pen ? ` <b>벌점 +${e.pen}</b>` : ''}${e.auto ? ' <span class="tag">자동 제출</span>' : ''}${e.late ? ' <span class="tag">자동으로 놓음</span>' : ''}</li>`)).join('')}</ol></div>`;
}

function seatsHtml(v, x) {
  return `<ul class="h13-seats">${v.seats.map((s) => {
    const sub = v.shown && v.shown[s.id];
    const state = v.phase === 'submit' ? (s.done ? '<span class="tag ok">제출</span>' : '<span class="tag">고르는 중</span>')
      : sub ? `<span class="pair"><b>${sub.n}</b>${chip(sub.c)}</span>${sub.auto ? '<span class="tag">자동</span>' : ''}` : '';
    const mark = v.cur === s.id ? '<span class="tag hot">차례</span>' : v.held.includes(s.id) ? '<span class="tag">보류</span>' : '';
    return `<li class="${v.cur === s.id ? 'cur' : ''} ${s.id === x.me ? 'me' : ''}"><span class="who">${s.id === v.lead ? '★ ' : ''}${esc(s.name)}</span>${state}${mark}<span class="pen">벌점 <b>${s.pen}</b></span></li>`;
  }).join('')}</ul>`;
}

export function publicHtml(v, x) {
  const status = v.phase === 'submit' ? `카드와 색 칩을 고르는 중 ${timer(v.deadline, x.now, 'xl')}`
    : v.phase === 'place' ? `<b>${esc(x.name(v.cur))}</b> 차례${v.curKind === 'held' ? ' (보류 뒤 배치)' : ''} ${timer(v.deadline, x.now, 'xl')}` : '종료';
  return `<header class="g-head"><h2>무거운 13</h2><span class="pill">${Math.min(v.round, v.rounds)} / ${v.rounds} 라운드</span><span class="pill">선 ★ ${esc(x.name(v.lead))}</span></header>
    <p class="status">${status}</p>
    <div class="g-cols"><div>${pedestals(v)}${logHtml(v.log, x, '이번 라운드')}${v.phase === 'submit' && v.prev ? logHtml(v.prev.log, x, `${v.prev.round}라운드 결과`) : ''}</div><aside>${seatsHtml(v, x)}</aside></div>`;
}

/** 공용 화면의 "기다리지 않고 넘기기" 버튼: 바위를 놓는 차례를 시간 초과와 똑같이 지금 처리한다. */
export function forceInfo(v) { return v.phase === 'place' && v.cur ? { label: '차례 넘기기 (바위를 자동으로 놓음)', confirm: true } : null; }

export const localKey = (v) => `h13:${v.round}:${v.phase}`;
export function reduceLocal(local, msg) { return msg.k === 'n' ? { ...local, n: msg.n } : { ...local, c: msg.c }; }

export function phoneHtml(v, pv, x) {
  const my = v.seats.find((s) => s.id === x.me);
  const head = `<p class="status">${v.round} / ${v.rounds} 라운드 · 내 벌점 <b>${my.pen}</b></p>`;
  if (v.phase === 'submit') {
    const n = x.local.n ?? (pv.mine ? pv.mine.n : null);
    const c = x.local.c ?? (pv.mine ? pv.mine.c : null);
    const ready = n !== null && c !== null && pv.hand.nums.includes(n) && pv.hand.chips[c] > 0;
    return `${head}${pv.mine ? '' : urgent(v.deadline)}<p class="hint">숫자 한 장과 색 칩 하나를 고르세요 ${timer(v.deadline, x.now)}</p>
      <div class="cards">${pv.hand.nums.map((k) => `<button class="card ${k === n ? 'sel' : ''}" data-ui='${attr({ k: 'n', n: k })}'>${k}</button>`).join('')}</div>
      <div class="chips">${['R', 'G', 'B', 'W'].map((k) => `<button class="chipbtn c-${k} ${k === c ? 'sel' : ''}" ${pv.hand.chips[k] > 0 ? '' : 'disabled'} data-ui='${attr({ k: 'c', c: k })}'>${COLOR_NAME[k]} ×${pv.hand.chips[k]}</button>`).join('')}</div>
      <button class="btn primary wide" ${ready && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'submit', r: v.round, n, c })}'>${pv.mine ? '바꿔서 다시 내기' : '내기'}</button>
      ${pv.mine ? `<p class="hint center">낸 것: <b>${pv.mine.n}</b> ${chip(pv.mine.c)} · 모두 낼 때까지 바꿀 수 있습니다</p>` : ''}
      ${miniPeds(v)}`;
  }
  const mine = pv.mine;
  let action = `<div class="panel center"><p class="big">${esc(x.name(v.cur))} 차례 ${timer(v.deadline, x.now)}</p></div>`;
  if (v.cur === x.me) {
    const place = pv.mustPick
      ? ['R', 'G', 'B'].map((k) => `<button class="btn c-${k}" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'place', r: v.round, to: k })}'>${COLOR_NAME[k]}에 놓기</button>`).join('')
      : `<button class="btn primary" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'place', r: v.round })}'>${COLOR_NAME[mine.c]}에 놓기</button>`;
    action = `${urgent(v.deadline)}<div class="panel hot center"><p class="big">내 차례 ${timer(v.deadline, x.now)}</p><p class="hint">시간 안에 누르지 않으면 보류 없이 바로 놓입니다</p><div class="row">${place}</div>
      ${pv.canHold ? `<button class="btn ghost wide" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'hold', r: v.round })}'>보류 (이번 라운드 한 번)</button>` : ''}</div>`;
  }
  return `${head}${mine ? `<p class="hint center">내가 낸 것: <b>${mine.n}</b> ${chip(mine.c)}${mine.auto ? ' · 시간이 지나 자동으로 나갔습니다' : ''}</p>` : ''}${action}${miniPeds(v)}`;
}

function miniPeds(v) {
  return `<div class="h13-mini">${['R', 'G', 'B'].map((c) => `<div class="ped c-${c}"><h4>${COLOR_NAME[c]}</h4><p>${v.ped[c].join(' · ') || '–'}</p><p class="sum">합 ${v.ped[c].reduce((a, n) => a + n, 0)}</p></div>`).join('')}</div>`;
}
