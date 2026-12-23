// 무거운 13 화면.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { createState, applyAction } from './heavy13.logic.js';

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
  return `<header class="g-head"><h2>무거운 13</h2>${v.role === 'revival' ? '<span class="pill ok">부활전 · 벌점이 적은 순</span>' : v.role === 'main' ? '<span class="pill ok">메인 매치 · 벌점이 적은 순</span>' : ''}<span class="pill">${Math.min(v.round, v.rounds)} / ${v.rounds} 라운드</span><span class="pill">선 ★ ${esc(x.name(v.lead))}</span></header>
    <p class="status">${status}</p>
    <div class="g-cols"><div>${pedestals(v)}${logHtml(v.log, x, '이번 라운드')}${v.phase === 'submit' && v.prev ? logHtml(v.prev.log, x, `${v.prev.round}라운드 결과`) : ''}</div><aside>${seatsHtml(v, x)}</aside></div>`;
}

/** 공용 화면의 "기다리지 않고 넘기기" 버튼: 바위를 놓는 차례를 시간 초과와 똑같이 지금 처리한다. */
export function forceInfo(v) { return v.phase === 'place' && v.cur ? { label: '차례 넘기기 (바위를 자동으로 놓음)', confirm: true } : null; }

export const localKey = (v) => `h13:${v.round}:${v.phase}`;
export function reduceLocal(local, msg) { return msg.k === 'n' ? { ...local, n: msg.n } : { ...local, c: msg.c }; }

export function phoneHtml(v, pv, x) {
  if (v.phase === 'over') return publicHtml(v, x);
  const my = v.seats.find((s) => s.id === x.me);
  const head = `<p class="status">${v.role === 'revival' ? '<span class="pill ok">부활전</span>' : v.role === 'main' ? '<span class="pill ok">메인</span>' : ''}${v.round} / ${v.rounds} 라운드 · 내 벌점 <b>${my.pen}</b></p>`;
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

// 규칙 안내의 움직이는 예시. 네 사람의 두 라운드를 규칙 파일로 그대로 진행하고, 2라운드를 장면으로 나눠 보여 준다.
// 1라운드: A 4빨강, B 3빨강, C 1초록, D 2파랑. 2라운드: A 6빨강, B 5무지개(파랑에 놓음), C 6빨강, D 3초록. A가 보류한다.
const DEMO_IDS = ['a', 'b', 'c', 'd'];
const DEMO_SUBS = [[['a', 4, 'R'], ['b', 3, 'R'], ['c', 1, 'G'], ['d', 2, 'B']], [['a', 6, 'R'], ['b', 5, 'W'], ['c', 6, 'R'], ['d', 3, 'G']]];

function demoPlay() {
  const st = createState({ players: DEMO_IDS.map((id) => ({ id, name: id.toUpperCase() })), seed: 1, now: 0 });
  Object.assign(st, { seats: DEMO_IDS.slice(), lead: 'a' });
  const act = (pid, a) => { const r = applyAction(st, pid, { ...a, r: st.round }, { now: 0 }); if (!r.ok) throw new Error(`무거운 13 예시: ${r.error}`); };
  const submit = (subs) => { for (const [id, n, c] of subs) act(id, { t: 'submit', n, c }); };
  submit(DEMO_SUBS[0]);
  while (st.phase === 'place') act(st.cur, { t: 'place' });
  submit(DEMO_SUBS[1]);
  const order = st.queue.slice(), ped0 = structuredClone(st.ped);
  const noHold = structuredClone(st);                                  // 보류하지 않았다면: 비교용으로 따로 진행
  const alt = (pid, a) => { const r = applyAction(noHold, pid, { ...a, r: noHold.round }, { now: 0 }); if (!r.ok) throw new Error(`무거운 13 예시: ${r.error}`); };
  alt('b', { t: 'place', to: 'B' }); alt('a', { t: 'place' });
  act('b', { t: 'place', to: 'B' });
  act('a', { t: 'hold' });
  act('c', { t: 'place' });
  act('d', { t: 'place' });                                            // 보류한 A의 바위는 D 다음에 저절로 놓인다
  return { order, ped0, log: st.prev.log, pen: st.pen, lead: st.lead, noHoldPen: noHold.pen.a };
}

export function rulesHtml(n, cfg = {}) {
  const d = demoPlay();
  const [bLog, hold, cLog, dLog, aLog] = d.log;
  if (d.order.join() !== 'b,a,c,d' || !hold.hold || cLog.pen !== 2 || aLog.pen !== 0 || d.lead !== 'c' || d.noHoldPen !== 2) throw new Error('무거운 13 예시: 결과가 어긋남');
  const up = (id) => id.toUpperCase();
  const sumOf = (rocks) => rocks.reduce((a, n) => a + n, 0);
  const swap = (a, b, late = 'demo-late') => `<span class="demo-swap"><span class="demo-out">${a}</span><span class="${late}">${b}</span></span>`;
  /** 받침대 하나. rocks: 이미 있던 바위, add: 새로 놓이는 바위 [{ n, cls }], gone: 있던 바위가 치워짐, sum: 합 줄. */
  const ped = (c, rocks, { add = [], gone = false, sum = `합 <b>${sumOf(rocks)}</b>` } = {}) => `<div class="ped c-${c}"><h3>${COLOR_NAME[c]}</h3><div class="rocks">${rocks.map((n) => `<b class="rock ${gone ? 'h13-gone' : ''}">${n}</b>`).join('')}${add.map((r) => `<b class="rock ${r.cls}">${r.n}</b>`).join('')}</div><p class="sum">${sum}</p></div>`;
  const peds = (R, G, B) => `<div class="h13-peds">${R}${G}${B}</div>`;
  const line = (html, cls) => `<p class="h13-demo-line ${cls}">${html}</p>`;
  const p0 = d.ped0, bAfter = [...p0.B, bLog.n];
  const subs = DEMO_SUBS[1].map(([id, n, c]) => `<span class="h13-demo-sub"><b>${id === 'a' ? '★' : ''}${up(id)}</b>${swap('<span class="tag ok">제출</span>', `<span class="pair"><b>${n}</b>${chip(c)}</span>`)}</span>`).join('');
  const orderText = d.order.map((id) => { const [, n, c] = DEMO_SUBS[1].find((x) => x[0] === id); return c === 'W' ? `${up(id)}(무지개)` : `${up(id)} ${n}`; }).join(' → ');
  return demoHtml([
    { caption: '모두 낸 뒤 함께 공개하고, 무지개부터, 그다음 큰 수부터 놓습니다.',
      html: `<p class="h13-demo-head">2라운드 · 숫자와 색 칩 공개</p><div class="h13-demo-subs">${subs}</div>${peds(ped('R', p0.R), ped('G', p0.G), ped('B', p0.B))}${line(`순서 ${orderText}<br><span class="hint">같은 수는 선(★)부터</span>`, 'demo-after')}` },
    { caption: '무지개는 받침대를 고릅니다. 보류(라운드에 한 번)하면 맨 뒤에 놓습니다.',
      html: `<p class="h13-demo-head">B는 파랑에, A는 보류</p>${peds(ped('R', p0.R), ped('G', p0.G), ped('B', p0.B, { add: [{ n: bLog.n, cls: 'demo-in' }], sum: swap(`합 <b>${sumOf(p0.B)}</b>`, `합 <b>${bLog.sum}</b>`) }))}${line('<b>A</b> 보류 · 남이 다 놓은 뒤에 놓습니다', 'demo-late')}` },
    { caption: '합이 13 이상이면 먼저 있던 바위 수(2)만큼 벌점이고, 새 바위만 남습니다.',
      html: `<p class="h13-demo-head">C가 6을 빨강에</p>${peds(ped('R', p0.R, { add: [{ n: cLog.n, cls: 'demo-in' }], gone: true, sum: swap(`합 <b>${sumOf(p0.R)}</b>`, `합 <b>${cLog.sum}</b>`) }), ped('G', p0.G), ped('B', bAfter))}${line(`<b>C</b> 벌점 +${cLog.pen} · 빨강에는 ${cLog.n}만 남습니다`, 'demo-after bad')}` },
    { caption: 'A는 보류 덕에 벌점을 피했습니다. 마지막으로 벌점을 받은 C가 다음 선입니다.',
      html: `<p class="h13-demo-head">D는 초록에, 마지막으로 A가 빨강에</p>${peds(ped('R', [cLog.n], { add: [{ n: aLog.n, cls: 'demo-late' }], sum: swap(`합 <b>${cLog.n}</b>`, `합 <b>${aLog.sum}</b>`) }), ped('G', p0.G, { add: [{ n: dLog.n, cls: 'demo-in' }], sum: swap(`합 <b>${sumOf(p0.G)}</b>`, `합 <b>${dLog.sum}</b>`, 'demo-late') }), ped('B', bAfter))}${line(`<b>A</b> ${aLog.sum - aLog.n}+${aLog.n}=${aLog.sum} · 벌점 없음 · 다음 선 ★<b>C</b>`, 'demo-after')}` },
  ], { sec: 4.5, title: cfg.role === 'main' ? '움직이는 예시 · 네 사람의 차례만 봅니다' : '움직이는 예시' });
}
