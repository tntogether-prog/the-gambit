// 흑과 백 화면.

import { esc, attr, timer } from '../ui/dom.js';

const tile = (color, text = '') => `<i class="bw-tile ${color === 'B' ? 'black' : 'white'}">${text}</i>`;
const colorName = (c) => (c === 'B' ? '검정' : '흰색');

function scoreHtml(v, x) {
  return `<div class="duel">${v.pids.map((id) => {
    const used = v.used[id];
    return `<div class="side ${id === v.lead && v.phase !== 'over' ? 'cur' : ''} ${id === x.me ? 'me' : ''}">
      <span class="who">${esc(v.names[id])}${id === v.lead && v.phase !== 'choose' && v.phase !== 'over' ? ' <span class="tag">선</span>' : ''}</span>
      <b class="score">${v.score[id]}</b>
      <span class="hint">남은 타일 ${tile('B')} ${5 - used.B} · ${tile('W')} ${4 - used.W}</span></div>`;
  }).join('<span class="vs">:</span>')}</div>`;
}

function logHtml(v) {
  const rows = v.log.filter((e) => e.set === v.set || v.phase === 'over');
  if (!rows.length) return '';
  return `<ol class="bw-log">${rows.map((e) => `<li><span class="quiet">${v.sets.length > 0 || v.set > 1 ? `${e.set}세트 ` : ''}${e.round}회</span>
    ${v.pids.map((id) => { const lead = e.lead === id; return tile(lead ? e.lc : e.fc, 'ln' in e ? (lead ? e.ln : e.fn) : ''); }).join(' ')}
    <span>${e.win ? `${esc(v.names[e.win])} 승` : '무승부'}</span></li>`).join('')}</ol>`;
}

function statusText(v, x) {
  const follower = v.pids.find((id) => id !== v.lead);
  if (v.phase === 'choose') return `<b>${esc(v.names[v.chooser])}</b> 님이 첫 선을 정합니다`;
  if (v.phase === 'lead') return `선 <b>${esc(v.names[v.lead])}</b> 님이 타일을 고르는 중 ${timer(v.deadline, x.now)}`;
  if (v.phase === 'follow') return `선이 ${tile(v.leadColor)} <b>${colorName(v.leadColor)}</b> 타일을 냈습니다. <b>${esc(v.names[follower])}</b> 님 차례 ${timer(v.deadline, x.now)}`;
  return `<b>${esc(v.names[v.winner])}</b> 승리${v.byLot ? ' (추첨)' : ''}`;
}

export function publicHtml(v, x) {
  return `<header class="g-head"><h2>흑과 백</h2><span class="pill">${v.sudden ? '한 수 승부' : v.set > 1 ? `연장 ${v.set - 1}세트` : '본 세트'}</span><span class="pill">${Math.min(v.round, v.rounds)} / ${v.rounds}회</span></header>
    ${scoreHtml(v, x)}<p class="status">${statusText(v, x)}</p>${logHtml(v)}`;
}

export const localKey = (v) => `bw:${v.set}:${v.round}:${v.phase}`;
export function reduceLocal(local, msg) { return { n: msg.n }; }

export function phoneHtml(v, pv, x) {
  const head = `${scoreHtml(v, x)}<p class="status">${statusText(v, x)}</p>`;
  if (v.phase === 'choose') {
    if (v.chooser !== x.me) return `${head}<div class="panel center">상대가 첫 선을 정하고 있습니다</div>`;
    return `${head}<div class="panel hot center"><p class="big">첫 선을 정하세요</p><div class="row">
      <button class="btn primary" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'first', who: 'me' })}'>내가 먼저</button>
      <button class="btn" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'first', who: 'you' })}'>상대가 먼저</button></div></div>`;
  }
  const actor = v.phase === 'lead' ? v.lead : v.pids.find((id) => id !== v.lead);
  const mine = actor === x.me;
  const sel = x.local.n ?? null;
  const tiles = pv.tiles.map((n) => `<button class="bw-pick ${n % 2 === 0 ? 'black' : 'white'} ${n === sel ? 'sel' : ''}" ${mine ? '' : 'disabled'} data-ui='${attr({ n })}'>${n}</button>`).join('');
  const waitText = pv.myLead !== null ? `내가 낸 타일 <b>${pv.myLead}</b> · 상대를 기다리는 중` : '상대 차례입니다';
  return `${head}
    <div class="bw-hand">${tiles}</div>
    ${mine ? `<button class="btn primary wide" ${sel === null || !pv.tiles.includes(sel) || x.busy ? 'disabled' : ''} data-send='${attr({ t: 'play', s: v.set, r: v.round, n: sel })}'>${sel === null ? '타일을 고르세요' : `${sel} 내기`}</button>` : `<div class="panel center">${waitText}</div>`}
    <p class="hint center">내가 낸 숫자: ${pv.played.filter((p) => p.set === v.set).map((p) => p.n).join(' · ') || '없음'}</p>${logHtml(v)}`;
}
