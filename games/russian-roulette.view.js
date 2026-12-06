// 러시안 룰렛 화면.
// 카드 여섯 장을 "지금 대응하는 자리" 앞에 그린다. 화살표가 가리키는 자리 앞에 카드 1이 있고, 화살표를 돌리면 카드 여섯 장이 통째로 옆자리로 넘어간다.
// 색은 모두에게 보이는 조사 직후 잠깐과 게임이 끝난 뒤에만 보인다. 혼자 본 결과는 그 사람 폰에만 나온다.

import { esc, attr, timer, urgent } from '../ui/dom.js';
import { COST } from './russian-roulette.logic.js';

const COLOR = { B: '검정', W: '흰색' };
const pairText = (p) => `${p + 1}·${((p + 1) % 6) + 1}`;
// 숫자 뒤에 붙는 조사(1 일, 3 삼, 6 육은 받침이 있다)
const JONG = { 1: true, 2: false, 3: true, 4: false, 5: false, 6: true };
const eun = (n) => `${n}${JONG[n] ? '은' : '는'}`;
const gwa = (n) => `${n}${JONG[n] ? '과' : '와'}`;
const eul = (n) => `${n}${JONG[n] ? '을' : '를'}`;
/** "1·2를"처럼 두 칸 뒤에 목적격 조사를 붙인다. */
const pairEul = (p) => `${p + 1}·${eul(((p + 1) % 6) + 1)}`;
const nameOf = (v, id) => { const s = v.seats.find((x) => x.id === id); return s ? s.name : '?'; };
const pos = (i, r) => { const a = ((i * 60 - 90) * Math.PI) / 180; return `left:${(50 + r * Math.cos(a)).toFixed(2)}%;top:${(50 + r * Math.sin(a)).toFixed(2)}%`; };

/** 둥근 판. picked: 폰에서 고르고 있는 두 칸(쌍 번호), mine: 내가 혼자 본 결과(내 폰에서만). */
function ringHtml(v, x, { picked = null, mine = null, mini = false } = {}) {
  const face = {};                                                     // 카드 번호(0부터) → 보여 줄 색
  if (v.cards) v.cards.forEach((c, i) => { face[i] = c; });
  else if (v.shown && v.shown.kind === 'pub') { face[v.shown.pair] = v.shown.colors[0]; face[(v.shown.pair + 1) % 6] = v.shown.colors[1]; }
  const mineFace = {};
  if (!v.cards && mine && mine.colors) { mineFace[mine.pair] = mine.colors[0]; mineFace[(mine.pair + 1) % 6] = mine.colors[1]; }
  const sel = picked === null ? [] : [picked, (picked + 1) % 6];
  const seats = v.seats.map((s, i) => {
    const card = (i - v.arrow + 6) % 6;
    const out = v.out && v.out.includes(s.id);
    const c = face[card] || null, m = mineFace[card] || null;
    return `<div class="rr-seat ${v.cur === s.id ? 'cur' : ''} ${s.id === x.me ? 'me' : ''} ${out ? 'out' : ''} ${i === v.arrow ? 'aim' : ''}" style="${pos(i, 41)}"><small>자리 ${s.seat}</small><b>${esc(s.name)}</b>${s.skipped ? '<small class="zero">크레딧 0</small>' : ''}</div>
      <div class="rr-card ${c ? 'c-' + c : ''} ${!c && m ? 'm-' + m : ''} ${sel.includes(card) ? 'sel' : ''}" style="${pos(i, 21)}">${card + 1}</div>`;
  }).join('');
  return `<div class="rr-ring ${mini ? 'mini' : ''}"><div class="rr-arrow" style="transform:rotate(${v.arrow * 60}deg)"></div>${seats}</div>`;
}

function shownText(v) {
  const s = v.shown;
  if (!s) return '';
  const who = `<b>${esc(nameOf(v, s.by))}</b>`;
  if (s.kind === 'pub') return `${who}: 카드 ${pairEul(s.pair)} 모두에게 공개 · 카드 ${eun(s.pair + 1)} <b>${COLOR[s.colors[0]]}</b>, 카드 ${eun(((s.pair + 1) % 6) + 1)} <b>${COLOR[s.colors[1]]}</b>${s.auto ? ' <span class="tag">시간 초과</span>' : ''}`;
  if (s.kind === 'rot') return `${who}: 화살표를 시계 방향으로 ${s.n}자리 옮김`;
  return `${who}: 봉투 (혼자 보기 또는 적립)`;
}

function recentHtml(v) {
  if (!v.recent.length) return '';
  const line = (e) => (e.kind === 'pub' ? `카드 ${pairText(e.pair)} 공개 조사${e.auto ? ' (시간 초과)' : ''}` : e.kind === 'rot' ? `화살표 ${e.n}자리` : '봉투');
  return `<div class="panel rr-recent"><h4>최근 행동 (색은 남기지 않습니다)</h4><ol>${v.recent.slice().reverse().map((e) => `<li><span class="who">${esc(nameOf(v, e.by))}</span><span>${line(e)}</span></li>`).join('')}</ol></div>`;
}

function costHtml() {
  return `<p class="hint rr-cost">공개 조사 ${COST.pub} · 혼자 보기 ${COST.priv} · 적립 1~3 · 화살표 한 자리 ${COST.rot1}, 두 자리 ${COST.rot2}</p>`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') {
    const outs = v.seats.filter((s) => v.out.includes(s.id));
    return `<header class="g-head"><h2>러시안 룰렛</h2><span class="pill">카드 공개</span></header>
      ${ringHtml(v, x)}
      <p class="status"><span>검정 카드: ${outs.map((s) => `자리 ${s.seat} <b>${esc(s.name)}</b>`).join(', ')}</span></p>
      <p class="hint">카드 1은 화살표가 가리키는 자리의 것이고, 거기서부터 시계 방향으로 한 장씩 대응합니다.</p>`;
  }
  const status = v.phase === 'turn' ? `<span><b>${esc(nameOf(v, v.cur))}</b> 차례</span>${timer(v.deadline, x.now, 'xl')}`
    : `<span>${shownText(v)}</span>`;
  const ending = v.ending ? '<div class="panel hot center"><p><b>세 번째 사람의 크레딧이 0이 되었습니다.</b></p><p>곧 카드를 모두 공개합니다.</p></div>' : '';
  return `<header class="g-head"><h2>러시안 룰렛</h2><span class="pill">${v.lap}바퀴 · ${v.no}번째 차례</span><span class="pill quiet">검정 2장 · 흰색 4장</span></header>
    <div class="g-cols"><div>${ringHtml(v, x)}</div><aside><p class="status rr-status">${status}</p>${ending}${recentHtml(v)}${v.ending ? '' : costHtml()}</aside></div>`;
}

export const localKey = (v) => `rr:${v.no}:${v.phase}`;
export function reduceLocal(local, msg) {
  if (msg.k === 'act') return { act: msg.act, pair: local.pair ?? null, n: local.n ?? null };
  if (msg.k === 'pair') return { ...local, pair: msg.p };
  if (msg.k === 'n') return { ...local, n: msg.n };
  return local;
}

export function announce(v) {
  return v.ending ? { key: 'ending', text: '세 번째 사람의 크레딧이 0이 되었습니다. 카드를 모두 공개합니다.' } : null;
}

export function forceInfo(v) {
  if (v.phase === 'turn') return { label: '차례 넘기기 (칸 1·2 공개 조사)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 차례' };
  return null;
}

/** 내가 혼자 본 결과. 내 다음 차례가 오면 사라진다. */
function mineHtml(pv) {
  const m = pv.mine;
  if (!m) return '';
  const a = m.pair + 1, b = ((m.pair + 1) % 6) + 1;
  const body = m.kind === 'peek' ? `혼자 본 결과: 카드 ${eun(a)} <b>${COLOR[m.colors[0]]}</b>, 카드 ${eun(b)} <b>${COLOR[m.colors[1]]}</b>`
    : m.hit ? `적립 합계가 6에 닿아 카드 ${gwa(a)} ${eul(b)} 서로 바꿨습니다. 지금 카드 ${eun(a)} <b>${COLOR[m.colors[0]]}</b>, 카드 ${eun(b)} <b>${COLOR[m.colors[1]]}</b>입니다`
      : `${m.n}크레딧을 적립했습니다. 합계가 아직 6에 닿지 않았습니다`;
  return `<div class="panel rr-mine"><p>${body}</p><p class="hint">나에게만 보입니다. 내 다음 차례가 오면 사라집니다.</p></div>`;
}

export function phoneHtml(v, pv, x) {
  const me = v.seats.find((s) => s.id === x.me);
  const head = `<span class="pill">${v.no}번째 차례</span>`;
  const credit = `<span class="rr-bal">내 크레딧 <b>${pv.bal}</b></span>`;
  if (v.phase !== 'turn' || v.cur !== x.me) {
    const status = v.phase === 'turn' ? `<span><b>${esc(nameOf(v, v.cur))}</b> 차례</span>${timer(v.deadline, x.now)}` : `<span>${shownText(v)}</span>`;
    return `<p class="status">${head}${credit}</p><p class="status rr-status">${status}</p>
      ${v.ending ? '<div class="panel hot center"><p>세 번째 사람의 크레딧이 0이 되었습니다. 곧 카드를 모두 공개합니다.</p></div>' : ''}
      ${ringHtml(v, x, { mine: pv.mine })}${mineHtml(pv)}
      ${pv.bal === 0 ? '<p class="hint center">크레딧을 다 써서 내 차례는 건너뜁니다</p>' : ''}${recentHtml(v)}
      <p class="hint center">나는 자리 ${me ? me.seat : '?'}입니다. 내 앞의 카드가 지금 나에게 대응한 카드입니다.</p>`;
  }
  // 내 차례: 행동 → (두 칸) → (적립 크레딧) → 실행
  const L = x.local;
  const act = L.act || null;
  const acts = [
    ['pub', '공개 조사', COST.pub], ['priv', '혼자 보기', COST.priv], ['save', '적립', 1],
    ['rot1', '화살표 한 자리', COST.rot1], ['rot2', '화살표 두 자리', COST.rot2],
  ];
  const actBtns = acts.map(([id, label, cost]) => `<button class="btn rr-act ${act === id ? 'sel' : ''}" ${pv.bal < cost ? 'disabled' : ''} data-ui='${attr({ k: 'act', act: id })}'>${label}<small>${id === 'save' ? '1~3' : cost}</small></button>`).join('');
  const needPair = act === 'pub' || act === 'priv' || act === 'save';
  const nBtns = act === 'save' ? `<div class="rr-row"><span class="hint">적립할 크레딧</span><div class="rr-pairs three">${[1, 2, 3].map((n) => `<button class="btn ${L.n === n ? 'sel' : ''}" ${pv.bal < n ? 'disabled' : ''} data-ui='${attr({ k: 'n', n })}'>${n}</button>`).join('')}</div></div>` : '';
  const pairBtns = needPair ? `<p class="hint rr-lab">${act === 'save' ? '합계가 6에 닿으면 서로 바꿀 두 칸' : '볼 두 칸'}</p><div class="rr-pairs">${[0, 1, 2, 3, 4, 5].map((p) => `<button class="btn ${L.pair === p ? 'sel' : ''}" data-ui='${attr({ k: 'pair', p })}'>${pairText(p)}</button>`).join('')}</div>` : '';
  let send = null, label = '행동을 고르세요';
  const pairOk = Number.isInteger(L.pair);
  if (act === 'pub') { label = pairOk ? `카드 ${pairEul(L.pair)} 모두에게 보이기 (1)` : '볼 두 칸을 고르세요'; if (pairOk) send = { t: 'peek', k: v.no, open: true, pair: L.pair }; }
  if (act === 'priv') { label = pairOk ? `카드 ${pairEul(L.pair)} 혼자 보기 (2)` : '볼 두 칸을 고르세요'; if (pairOk) send = { t: 'peek', k: v.no, open: false, pair: L.pair }; }
  if (act === 'save') {
    const nOk = Number.isInteger(L.n) && L.n <= pv.bal;
    label = !pairOk ? '바꿀 두 칸을 고르세요' : !nOk ? '적립할 크레딧을 고르세요' : `${L.n}크레딧 적립 (차면 카드 ${pairText(L.pair)} 바꾸기)`;
    if (pairOk && nOk) send = { t: 'save', k: v.no, n: L.n, pair: L.pair };
  }
  if (act === 'rot1') { label = '화살표를 시계 방향으로 한 자리 (3)'; send = { t: 'turn', k: v.no, by: 1 }; }
  if (act === 'rot2') { label = '화살표를 시계 방향으로 두 자리 (4)'; send = { t: 'turn', k: v.no, by: 2 }; }
  return `<p class="status"><span><b>내 차례</b></span>${timer(v.deadline, x.now)}${credit}</p>${urgent(v.deadline)}
    ${ringHtml(v, x, { picked: needPair && pairOk ? L.pair : null, mini: true })}
    <div class="rr-acts">${actBtns}</div>${nBtns}${pairBtns}
    <button class="btn primary wide" ${send && !x.busy ? '' : 'disabled'} ${send ? `data-send='${attr(send)}' data-clear="1"` : ''}>${label}</button>
    <p class="hint center">45초 안에 실행하지 않으면 칸 1·2를 모두에게 보이는 조사(1크레딧)를 한 것으로 합니다</p>`;
}
