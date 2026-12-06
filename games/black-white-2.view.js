// 흑과 백 II 화면. 판의 모양은 흑과 백과 같고, 남은 타일 대신 "남은 포인트의 범위"가 보인다.

import { esc, attr, timer, urgent } from '../ui/dom.js';
import { bandText } from './black-white-2.logic.js';

const tile = (color, text = '') => `<i class="bw-tile ${color === 'B' ? 'black' : 'white'}">${text}</i>`;
const colorName = (c) => (c === 'B' ? '검정' : '흰색');
const colorRange = (c) => (c === 'B' ? '0~9' : '10 이상');
const lastRound = (v) => (v.log.length ? v.log[v.log.length - 1] : null);
/** 다음 선이 고르는 동안에는 방금 끝난 회의 두 표식을 판에 그대로 둔다. 세트가 바뀌면 판을 비운다. */
const showsPrev = (v) => { const prev = lastRound(v); return !!prev && (v.phase === 'over' || (v.phase === 'lead' && prev.set === v.set)); };
const setName = (v) => (v.sudden ? '한 번 승부' : v.set > 1 ? `연장 ${v.set - 1}세트` : '본 세트');

/** 남은 포인트 범위 표시. 다섯 칸 가운데 지금 범위까지 불이 켜진다. 정확한 수는 자기 폰에만 보인다. */
function bandHtml(i, exact = null) {
  const bar = [0, 1, 2, 3, 4].map((k) => `<i class="${k <= i ? 'on' : ''}"></i>`).join('');
  return `<span class="b2-band"><span class="b2-bar">${bar}</span><span class="hint">남은<span class="wide"> 포인트</span> <b>${bandText(i)}</b>${exact === null ? '' : ` · 정확히 <b>${exact}</b>`}</span></span>`;
}

/**
 * 점수판 겸 플레이 판. 두 사람의 점수 아래에 각자 낸 수의 색 표식이 크게 놓인다.
 * 숫자는 게임이 끝날 때까지 가린다. 자기 폰에서는 자기가 낸 숫자만 자기 표식에 적힌다(pv가 있을 때).
 */
function boardHtml(v, x, pv = null) {
  const prev = lastRound(v);
  const prevOn = showsPrev(v);
  const myNum = (set, round) => { const p = pv && pv.played.find((q) => q.set === set && q.round === round); return p ? p.n : ''; };
  const big = (color, text, cls = '') => `<i class="bw-tile big ${color === 'B' ? 'black' : color === 'W' ? 'white' : 'empty'} ${cls}">${text}</i>`;
  const spot = (id) => {
    if (v.phase === 'follow') {
      if (id !== v.lead) return `${big(null, '?', 'wait')}<span class="bw-what">고르는 중</span>`;
      return `${big(v.leadColor, id === x.me && pv && pv.myLead !== null ? pv.myLead : '')}<span class="bw-what">${colorName(v.leadColor)} · ${colorRange(v.leadColor)}</span>`;
    }
    if (prevOn) {
      const lead = prev.lead === id;
      const color = lead ? prev.lc : prev.fc;
      const n = 'ln' in prev ? (lead ? prev.ln : prev.fn) : id === x.me ? myNum(prev.set, prev.round) : '';
      return `${big(color, n, prev.win === id ? 'won' : '')}<span class="bw-what">${prev.round}회 · ${colorName(color)}${prev.win === id ? ' · <b>승</b>' : ''}</span>`;
    }
    if (v.phase === 'lead' && id === v.lead) return `${big(null, '?', 'wait')}<span class="bw-what">고르는 중</span>`;
    return `${big(null, '')}<span class="bw-what">&nbsp;</span>`;
  };
  return `<div class="duel bw-duel">${v.pids.map((id) => `<div class="side ${id === v.lead && v.phase !== 'over' ? 'cur' : ''} ${id === x.me ? 'me' : ''}">
      <span class="who">${esc(v.names[id])}${id === v.lead && v.phase !== 'choose' && v.phase !== 'over' ? ' <span class="tag">선</span>' : ''}</span>
      <b class="score">${v.score[id]}</b>
      ${spot(id)}
      ${bandHtml(v.band[id])}</div>`).join('<span class="vs">:</span>')}</div>`;
}

function logHtml(v) {
  const rows = v.log.filter((e) => e.set === v.set || v.phase === 'over');
  if (!rows.length) return '';
  return `<ol class="bw-log">${rows.map((e) => `<li><span class="quiet">${v.set > 1 ? `${e.set}세트 ` : ''}${e.round}회</span>
    ${v.pids.map((id) => { const lead = e.lead === id; return tile(lead ? e.lc : e.fc, 'ln' in e ? (lead ? e.ln : e.fn) : ''); }).join(' ')}
    <span>${e.win ? `${esc(v.names[e.win])} 승` : '무승부'}</span></li>`).join('')}</ol>`;
}

function statusText(v, x) {
  const follower = v.pids.find((id) => id !== v.lead);
  const prev = lastRound(v);
  const before = showsPrev(v) && v.phase === 'lead' ? `<span class="tag hot">${prev.round}회 ${prev.win ? `${esc(v.names[prev.win])} 승` : '무승부'}</span>` : '';
  const fresh = v.set > 1 && v.round === 1 && v.phase === 'lead' ? '<span class="tag hot">동점 · 33포인트씩 새로 받았습니다</span>' : '';
  const lot = v.firstByLot && v.set === 1 && v.round === 1 && v.phase !== 'over' ? '<span class="tag">첫 선은 추첨으로 정했습니다</span>' : '';
  if (v.phase === 'choose') return `<span><b>${esc(v.names[v.chooser])}</b> 님이 첫 선을 정합니다 ${timer(v.deadline, x.now)}</span>`;
  if (v.phase === 'lead') return `${before}${fresh}${lot}<span>선 <b>${esc(v.names[v.lead])}</b> 님이 낼 수를 고르는 중 ${timer(v.deadline, x.now)}</span>`;
  if (v.phase === 'follow') return `${lot}<span>선이 <b>${colorName(v.leadColor)}</b>(${colorRange(v.leadColor)})을 냈습니다. <b>${esc(v.names[follower])}</b> 님 차례 ${timer(v.deadline, x.now)}</span>`;
  return `<span><b>${esc(v.names[v.winner])}</b> 승리${v.byLot ? ' (추첨)' : ''}</span>`;
}

export function publicHtml(v, x) {
  const log = logHtml(v);
  const goal = v.sudden ? '높은 수를 내면 바로 승리' : `${v.need}점을 먼저 얻으면 바로 승리`;
  return `<header class="g-head"><h2>흑과 백 II</h2><span class="pill">${setName(v)}</span><span class="pill">${Math.min(v.round, v.rounds)} / ${v.rounds}회</span><span class="pill quiet">${goal}</span></header>
    <div class="g-cols"><div class="bw-main">${boardHtml(v, x)}<p class="status">${statusText(v, x)}</p></div><aside>${log ? `<h4>지난 회</h4>${log}` : ''}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내. key가 바뀔 때 한 번 읽는다. */
export function announce(v) {
  if (v.phase === 'choose') return { key: 'choose', text: `${v.names[v.chooser]} 님, 첫 선을 정해 주세요.` };
  return null;
}

/** 공용 화면의 "대신 진행" 버튼: 첫 선 지정을 기다리지 않고 추첨한다. */
export function forceInfo(v) { return v.phase === 'choose' ? { label: '첫 선 추첨하기' } : null; }

export const localKey = (v) => `b2:${v.set}:${v.round}:${v.phase}`;

export function reduceLocal(local, msg) {
  const n = local.n || '';
  if (msg.k === 'd') return { n: n.length >= 2 ? n : n === '0' ? msg.d : n + msg.d };
  if (msg.k === 'bs') return { n: n.slice(0, -1) };
  return { n: '' };
}

export function phoneHtml(v, pv, x) {
  const head = `${boardHtml(v, x, pv)}<p class="status">${statusText(v, x)}</p>`;
  if (v.phase === 'choose') {
    if (v.chooser !== x.me) return `${head}<div class="panel center"><p>상대가 첫 선을 정하고 있습니다</p></div>`;
    return `${head}${urgent(v.deadline)}<div class="panel hot center"><p class="big">첫 선을 정하세요 ${timer(v.deadline, x.now)}</p><p class="hint">시간 안에 고르지 않으면 추첨합니다</p><div class="row">
      <button class="btn primary" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'first', who: 'me' })}'>내가 먼저</button>
      <button class="btn" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'first', who: 'you' })}'>상대가 먼저</button></div></div>`;
  }
  const mineList = `<p class="hint center">이번 세트에 내가 낸 수: ${pv.played.filter((p) => p.set === v.set).map((p) => p.n).join(' · ') || '없음'}</p>`;
  if (v.phase === 'over') return `${head}${logHtml(v)}`;
  const actor = v.phase === 'lead' ? v.lead : v.pids.find((id) => id !== v.lead);
  const leftLine = `<p class="center">내 남은 포인트 <b class="b2-left">${pv.left}</b><br><span class="hint">상대에게는 ${bandText(v.band[x.me])}로 보입니다</span></p>`;
  if (actor !== x.me) {
    const waitText = pv.myLead !== null ? `내가 낸 수 <b>${pv.myLead}</b> · 상대를 기다리는 중` : '상대 차례입니다';
    return `${head}<div class="panel center"><p>${waitText}</p></div>${leftLine}${mineList}${logHtml(v)}`;
  }
  const n = x.local.n || '';
  const num = n === '' ? null : Number(n);
  const over = num !== null && num > pv.left;
  const key = (d) => `<button class="key" data-ui='${attr({ k: 'd', d })}'>${d}</button>`;
  const what = num === null ? '<i>낼 수</i>' : `${num}<small class="${over ? 'bad' : ''}">${over ? '남은 포인트보다 큽니다' : `${colorName(num <= 9 ? 'B' : 'W')}으로 보입니다`}</small>`;
  return `${head}${urgent(v.deadline)}${leftLine}
    <div class="sq-entry"><output class="sq-n b2-n">${what}</output>
      <button class="btn primary" ${num === null || over || x.busy ? 'disabled' : ''} data-send='${attr({ t: 'play', s: v.set, r: v.round, n: num })}' data-clear="1">내기</button></div>
    <div class="keypad">${['1', '2', '3', '4', '5'].map(key).join('')}<button class="key" data-ui='${attr({ k: 'bs' })}'>←</button>${['6', '7', '8', '9', '0'].map(key).join('')}<button class="key word" data-ui='${attr({ k: 'clr' })}'>지움</button></div>
    <p class="hint center">시간 안에 내지 않으면 0을 낸 것으로 합니다</p>${mineList}${logHtml(v)}`;
}
