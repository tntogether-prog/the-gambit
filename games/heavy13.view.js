// 무거운 13 화면.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { createState, applyAction } from './heavy13.logic.js';

const COLOR_NAME = { R: '빨강', G: '초록', B: '파랑', W: '무지개' };
const chip = (c, text = '') => `<i class="chip c-${c}">${text}</i>`;
/** 숫자 뒤의 '을/를'(0 영, 1 일, 3 삼, 6 육은 받침이 있다). */
const eul = (n) => ([2, 4, 5].includes(n) ? '를' : '을');
const RULE = '놓는 순서: 무지개 → 큰 숫자 → 같으면 선(★)부터 자리 순서. 보류하면 맨 뒤로 가고, 보류한 사람끼리는 보류한 역순입니다(먼저 보류한 사람이 맨 마지막).';

function pedestals(v) {
  return `<div class="h13-peds h13-arena">${['R', 'G', 'B'].map((c) => {
    const rocks = v.ped[c];
    const sum = rocks.reduce((a, n) => a + n, 0);
    return `<div class="ped c-${c}"><h3>${COLOR_NAME[c]}</h3><div class="rocks">${rocks.map((n) => `<b class="rock">${n}</b>`).join('') || '<span class="hint">비어 있음</span>'}</div>
      <p class="sum">합 <b>${sum}</b> / ${v.bust}<span class="cnt"><i class="sep"> · </i>바위 ${rocks.length}개</span></p></div>`;
  }).join('')}</div>`;
}

/** 선부터 시계 방향(자리 순서). 같은 숫자나 무지개끼리는 이 순서로 먼저 놓는다. */
function fromLead(v) {
  const ids = v.seats.map((s) => s.id);
  const i = Math.max(0, ids.indexOf(v.lead));
  return ids.slice(i).concat(ids.slice(0, i));
}

/** 이번 라운드에 놓는 순서: 놓은 사람 → 지금 차례 → 기다리는 사람 → 보류한 사람(보류한 역순). */
export function placeOrder(v) {
  if (v.phase !== 'place') return [];
  const done = (v.log || []).filter((e) => !e.hold).map((e) => ({ id: e.id, st: 'done', to: e.to }));
  const cur = v.cur ? [{ id: v.cur, st: 'cur' }] : [];
  const wait = (v.curKind === 'normal' ? v.queue.slice(1) : v.queue).map((id) => ({ id, st: 'wait' }));
  const held = v.held.slice().reverse().filter((id) => id !== v.cur).map((id) => ({ id, st: 'held' }));
  return [...done, ...cur, ...wait, ...held];
}

const who = (id, x) => `${esc(x.name(id))}${id === x.me ? ' (나)' : ''}`;

function orderHtml(v, x) {
  const list = placeOrder(v);
  return `<div class="h13-order"><h4>이번 라운드 놓는 순서</h4><ol>${list.map((o, i) => {
    const s = v.shown && v.shown[o.id];
    const mark = o.st === 'cur' ? '<span class="tag hot">차례</span>' : o.st === 'held' ? '<span class="tag">보류 · 맨 뒤</span>'
      : o.st === 'done' ? `<span class="tag quiet">${COLOR_NAME[o.to]}에 놓음</span>` : '';
    return `<li class="${o.st} ${o.id === x.me ? 'me' : ''}"><span class="no">${i + 1}</span><span class="who">${who(o.id, x)}</span>${s ? `<span class="pair"><b>${s.n}</b>${chip(s.c)}</span>` : ''}${mark}</li>`;
  }).join('')}</ol><p class="hint">${RULE}</p></div>`;
}

/** 내기 단계에서 보여 주는 자리 순서(선부터). */
function tieHtml(v, x) {
  return `<div class="h13-tie"><h4>자리 순서 (같은 숫자면 이 순서로 먼저 놓음)</h4><p>${fromLead(v).map((id) => `<span class="${id === x.me ? 'me' : ''}">${id === v.lead ? '★ ' : ''}${who(id, x)}</span>`).join('<i class="arrow">→</i>')}</p></div>`;
}

function logHtml(log, x, title) {
  if (!log || !log.length) return '';
  return `<div class="panel h13-log"><h4>${title}</h4><ol>${log.map((e) => (e.hold
    ? `<li class="quiet">${esc(x.name(e.id))} 보류</li>`
    : `<li class="${e.pen ? 'bad' : ''}">${esc(x.name(e.id))} · <b>${e.n}</b> ${chip(e.c)} → ${COLOR_NAME[e.to]} (합 ${e.sum})${e.pen ? ` <b>벌점 +${e.pen}</b>` : ''}${e.auto ? ' <span class="tag">자동 제출</span>' : ''}${e.late ? ' <span class="tag">자동으로 놓음</span>' : ''}</li>`)).join('')}</ol></div>`;
}

/** 공용 화면 오른쪽 명단: 내기 단계에는 선부터 자리 순서, 놓는 단계에는 이번 라운드 놓는 순서로 번호를 붙인다. */
function seatsHtml(v, x) {
  const pen = Object.fromEntries(v.seats.map((s) => [s.id, s]));
  const place = v.phase === 'place';
  const list = place ? placeOrder(v) : fromLead(v).map((id) => ({ id, st: 'seat' }));
  return `<div class="h13-roster"><h4>${place ? '이번 라운드 놓는 순서' : '자리 순서 (선 ★부터 시계 방향)'}</h4><ul class="h13-seats">${list.map((o, i) => {
    const s = pen[o.id];
    const sub = v.shown && v.shown[o.id];
    const state = v.phase === 'submit' ? (s.done ? '<span class="tag ok">제출</span>' : '<span class="tag">고르는 중</span>')
      : sub ? `<span class="pair"><b>${sub.n}</b>${chip(sub.c)}</span>${sub.auto ? '<span class="tag">자동</span>' : ''}` : '';
    const mark = o.st === 'cur' ? '<span class="tag hot">차례</span>' : o.st === 'held' ? '<span class="tag">보류 · 맨 뒤</span>'
      : o.st === 'done' ? `<span class="tag quiet">${COLOR_NAME[o.to]}에 놓음</span>` : '';
    return `<li class="${o.st} ${o.id === x.me ? 'me' : ''}"><span class="no">${i + 1}</span><span class="who">${o.id === v.lead ? '★ ' : ''}${esc(s.name)}</span>${state}${mark}<span class="pen">벌점 <b>${s.pen}</b></span></li>`;
  }).join('')}</ul><p class="hint">${place ? RULE : '같은 숫자나 무지개끼리는 이 순서로 먼저 놓습니다.'}</p></div>`;
}

/** 지금 차례인 사람이 할 일(딜러가 읽어 주는 말). */
function curTask(v) {
  const s = v.shown && v.shown[v.cur];
  if (!s) return '';
  if (v.curKind === 'held') return `보류했던 바위 ${s.n}${eul(s.n)} 놓을 받침대를 고릅니다`;
  if (s.c === 'W') return `무지개 칩이라 바위 ${s.n}${eul(s.n)} 놓을 받침대를 고르거나 보류합니다`;
  return `바위 ${s.n}${eul(s.n)} ${COLOR_NAME[s.c]} 받침대에 놓거나 보류합니다`;
}

export function publicHtml(v, x) {
  const done = v.seats.filter((s) => s.done).length;
  const status = v.phase === 'submit'
    ? `<span><b>${v.round}라운드</b> · 각자 폰에서 숫자 카드 한 장과 색 칩 하나를 골라 내세요. 모두 내면 한꺼번에 공개합니다.</span>${timer(v.deadline, x.now, 'xl')}<span class="pill">제출 ${done} / ${v.seats.length}명</span>`
    : v.phase === 'place' ? `<span><b>${esc(x.name(v.cur))}</b> 님 차례 · ${curTask(v)}</span>${timer(v.deadline, x.now, 'xl')}` : '종료';
    return `<header class="g-head"><h2>무거운 13</h2><span class="pill">${Math.min(v.round, v.rounds)} / ${v.rounds} 라운드</span><span class="pill">선 ★ ${esc(x.name(v.lead))}</span></header>
    <p class="status h13-say">${status}</p>
    <div class="g-cols"><div>${pedestals(v)}${v.phase === 'place' ? logHtml(v.log, x, '이번 라운드') : v.prev ? logHtml(v.prev.log, x, `${v.prev.round}라운드 결과`) : ''}</div><aside>${seatsHtml(v, x)}</aside></div>`;
}

/** 공용 화면의 "기다리지 않고 넘기기" 버튼: 바위를 놓는 차례를 시간 초과와 똑같이 지금 처리한다. */
export function forceInfo(v) { return v.phase === 'place' && v.cur ? { label: '차례 넘기기 (바위를 자동으로 놓음)', confirm: true } : null; }

export const localKey = (v) => `h13:${v.round}:${v.phase}`;
export function reduceLocal(local, msg) { return msg.k === 'n' ? { ...local, n: msg.n } : { ...local, c: msg.c }; }

/** 폰 맨 위의 딜러 안내: 지금 할 일과 남은 시간을 크게. */
function dealBox({ cap, say, body, deadline, now, hot }) {
  return `<div class="h13-deal ${hot ? 'mine' : ''}"><p class="cap">${cap}</p>
    <div class="say"><b>${say}</b>${deadline ? `<span class="clock"><small>남은 시간</small>${timer(deadline, now, 'xl')}</span>` : ''}</div>
    ${body ? `<p class="body">${body}</p>` : ''}</div>`;
}

export function phoneHtml(v, pv, x) {
  const my = v.seats.find((s) => s.id === x.me);
  const cap = `${v.round} / ${v.rounds} 라운드 · 내 벌점 <b>${my.pen}</b>`;
  if (v.phase === 'submit') {
    const n = x.local.n ?? (pv.mine ? pv.mine.n : null);
    const c = x.local.c ?? (pv.mine ? pv.mine.c : null);
    const ready = n !== null && c !== null && pv.hand.nums.includes(n) && pv.hand.chips[c] > 0;
    const done = v.seats.filter((s) => s.done).length;
    const deal = pv.mine
      ? dealBox({ cap, say: '냈습니다. 다른 사람을 기다리는 중', body: `제출 ${done} / ${v.seats.length}명 · 낸 것: <b>${pv.mine.n}</b> ${chip(pv.mine.c)} · 모두 낼 때까지 바꿔 낼 수 있습니다`, deadline: v.deadline, now: x.now })
      : dealBox({ cap, say: '이번 라운드에 낼 것을 고르세요', body: '숫자 카드 한 장과 색 칩 하나를 골라 <b>내기</b>를 누르세요. 모두 내면 한꺼번에 공개합니다.', deadline: v.deadline, now: x.now, hot: true });
    return `${pv.mine ? '' : urgent(v.deadline)}${deal}${pedestals(v)}${tieHtml(v, x)}
      <div class="cards">${pv.hand.nums.map((k) => `<button class="card ${k === n ? 'sel' : ''}" data-ui='${attr({ k: 'n', n: k })}'>${k}</button>`).join('')}</div>
      <div class="chips">${['R', 'G', 'B', 'W'].map((k) => `<button class="chipbtn c-${k} ${k === c ? 'sel' : ''}" ${pv.hand.chips[k] > 0 ? '' : 'disabled'} data-ui='${attr({ k: 'c', c: k })}'>${COLOR_NAME[k]} ×${pv.hand.chips[k]}</button>`).join('')}</div>
      <button class="btn primary wide" ${ready && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'submit', r: v.round, n, c })}'>${pv.mine ? '바꿔서 다시 내기' : '내기'}</button>`;
  }
  const mine = pv.mine;
  const capPlace = `${cap}${mine ? ` · 내가 낸 것 <b>${mine.n}</b> ${chip(mine.c)}${mine.auto ? ' (시간이 지나 자동으로 나감)' : ''}` : ''}`;
  if (v.phase !== 'place') return `${dealBox({ cap: capPlace, say: '게임이 끝났습니다' })}${pedestals(v)}`;
  const list = placeOrder(v);
  const at = list.findIndex((o) => o.id === x.me);
  const meAt = list[at];
  if (v.cur === x.me) {
    const say = v.curKind === 'held' ? '보류했던 내 차례입니다' : '내 차례입니다';
    const body = pv.mustPick ? `${v.curKind === 'held' ? '' : '무지개 칩이라 '}바위 <b>${mine.n}</b>${eul(mine.n)} 놓을 받침대를 고르세요.${pv.canHold ? ' 보류하면 맨 뒤로 갑니다(이번 라운드 한 번).' : ''}`
      : `바위 <b>${mine.n}</b>${eul(mine.n)} <b>${COLOR_NAME[mine.c]}</b> 받침대에 놓으세요.${pv.canHold ? ' 보류하면 맨 뒤로 갑니다(이번 라운드 한 번).' : ''}`;
    const place = pv.mustPick
      ? ['R', 'G', 'B'].map((k) => `<button class="btn c-${k}" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'place', r: v.round, to: k })}'>${COLOR_NAME[k]}에 놓기</button>`).join('')
      : `<button class="btn primary" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'place', r: v.round })}'>${COLOR_NAME[mine.c]}에 놓기</button>`;
    return `${urgent(v.deadline)}${dealBox({ cap: capPlace, say, body, deadline: v.deadline, now: x.now, hot: true })}${pedestals(v)}
      <div class="panel hot center"><div class="row">${place}</div>
      ${pv.canHold ? `<button class="btn ghost wide" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'hold', r: v.round })}'>보류 (이번 라운드 한 번)</button>` : ''}
      <p class="hint">시간 안에 누르지 않으면 보류 없이 바로 놓입니다</p></div>${orderHtml(v, x)}`;
  }
  const where = !meAt ? '' : meAt.st === 'done' ? `나는 ${COLOR_NAME[meAt.to]}에 놓았습니다.`
    : meAt.st === 'held' ? `나는 보류해서 맨 뒤에 놓입니다(${at + 1}번째).` : `나는 ${at + 1}번째입니다(앞에 ${at - list.findIndex((o) => o.st === 'cur')}명).`;
  return `${dealBox({ cap: capPlace, say: `${esc(x.name(v.cur))} 님 차례`, body: `${curTask(v)}. ${where}`, deadline: v.deadline, now: x.now })}${pedestals(v)}${orderHtml(v, x)}`;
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

export function rulesHtml() {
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
  ], { sec: 4.5 });
}
