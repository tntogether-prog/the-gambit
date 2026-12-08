// 결! 합! 화면. 그림 코드 세 자리는 모양(원·삼각형·사각형), 도형 색(파랑·빨강·노랑), 배경(흰·회색·검정)이다.

import { esc, attr, timer, urgent } from '../ui/dom.js';

const FG = ['#2f6df6', '#e5383b', '#f4c20d'];
const BG = ['#ffffff', '#9aa0a6', '#15171c'];

function tileSvg(code) {
  const [a, b, c] = code.split('').map(Number);
  const paint = `fill="${FG[b]}" stroke="rgba(0,0,0,.45)" stroke-width="2"`;
  const shape = a === 0 ? `<circle cx="50" cy="50" r="29" ${paint}/>` : a === 1 ? `<polygon points="50,19 83,77 17,77" ${paint}/>` : `<rect x="23" y="23" width="54" height="54" ${paint}/>`;
  return `<svg viewBox="0 0 100 100" aria-hidden="true"><rect x="1" y="1" width="98" height="98" rx="10" fill="${BG[c]}" stroke="#6b7280" stroke-width="2"/>${shape}</svg>`;
}

function boardHtml(tiles, { pick = null, sel = [] } = {}) {
  return `<div class="gh-board">${tiles.map((code, i) => {
    const n = i + 1;
    const inner = `${tileSvg(code)}<b class="gh-n">${n}</b>`;
    return pick ? `<button class="gh-tile ${sel.includes(n) ? 'sel' : ''}" data-ui='${attr({ n })}'>${inner}</button>` : `<div class="gh-tile">${inner}</div>`;
  }).join('')}</div>`;
}

const LOG = { hap: '합 +1', bad: '틀린 합 −1', noname: '번호 미지정 −1', gyeol: '결 +3', badgyeol: '틀린 결 −1', pass: '패스' };

function sideHtml(v, x) {
  const scores = `<div class="duel">${v.pids.map((id) => `<div class="side ${v.turn === id && v.phase !== 'gap' && v.phase !== 'over' ? 'cur' : ''} ${id === x.me ? 'me' : ''}"><span class="who">${esc(v.names[id])}</span><b class="score">${v.score[id]}</b></div>`).join('<span class="vs">:</span>')}</div>`;
  const found = `<div class="panel"><h4>나온 합 ${v.found.length}개</h4><p class="gh-found">${v.found.map((k) => `<span>${k.replace(/-/g, '·')}</span>`).join('') || '<span class="quiet">아직 없음</span>'}</p>
    <p class="hint">연속 무선언 ${v.passes} / ${v.passLimit}${v.boardEnd ? ` · 이 판 남은 시간 ${timer(v.boardEnd, x.now)}` : ''}</p></div>`;
  const log = v.log.length ? `<ol class="gh-log">${v.log.slice(-6).map((e) => `<li class="${e.delta > 0 ? 'ok' : e.delta < 0 ? 'bad' : 'quiet'}">${esc(v.names[e.id])} · ${LOG[e.kind]}${e.cards ? ` (${e.cards.join('·')})` : ''}</li>`).join('')}</ol>` : '';
  return scores + found + log;
}

function statusText(v, x) {
  if (v.phase === 'over') return `<b>${esc(v.names[v.winner])}</b> 승리${v.byLot ? ' (추첨)' : ''}`;
  if (v.phase === 'gap') {
    const why = { gyeol: '결! 판을 닫았습니다', silence: '여섯 차례 연속 무선언으로 판을 닫습니다', time: '5분이 지나 판을 닫습니다' }[v.last.why];
    return `${why} · 다음 판까지 ${timer(v.gapUntil, x.now)}`;
  }
  const who = `<b>${esc(v.names[v.turn])}</b>`;
  return v.phase === 'name' ? `${who} 님이 합! 세 번호를 고르는 중 ${timer(v.deadline, x.now, 'xl')}` : `${who} 님 차례 ${timer(v.deadline, x.now, 'xl')}`;
}

function lastHtml(v) {
  if (v.phase !== 'gap' || !v.last) return '';
  const missed = v.last.sets.filter((k) => !v.last.found.includes(k));
  return `<div class="panel"><h4>${v.last.n}번 판의 합은 모두 ${v.last.sets.length}개</h4><p class="gh-found">${v.last.sets.map((k) => `<span class="${v.last.found.includes(k) ? '' : 'miss'}">${k.replace(/-/g, '·')}</span>`).join('')}</p>
    ${missed.length ? `<p class="hint">못 찾은 합 ${missed.length}개는 흐리게 표시했습니다</p>` : ''}</div>`;
}

const modeText = (v) => (v.mode === 'sudden' ? '첫 정답 승부' : v.mode === 'ext' ? `연장 ${v.boardNo - v.mainBoards}판` : `${v.boardNo} / ${v.mainBoards}판`);

export function publicHtml(v, x) {
  return `<header class="g-head"><h2>결! 합!</h2><span class="pill">${modeText(v)}</span></header>
    <p class="status">${statusText(v, x)}</p>
    <div class="g-cols"><div>${boardHtml(v.phase === 'gap' ? v.last.tiles : v.tiles)}${lastHtml(v)}</div><aside>${sideHtml(v, x)}</aside></div>`;
}

/** 공용 화면의 "기다리지 않고 넘기기" 버튼: 판 사이 6초를 기다리지 않는다. */
export function forceInfo(v) { return v.phase === 'gap' ? { label: '바로 다음 판' } : null; }

export const localKey = (v) => `gh:${v.bi}:${v.phase}:${v.turn}:${v.deadline}`;

export function reduceLocal(local, msg) {
  const sel = local.sel || [];
  if (sel.includes(msg.n)) return { sel: sel.filter((n) => n !== msg.n) };
  return { sel: sel.length >= 3 ? sel : sel.concat(msg.n) };
}

export function phoneHtml(v, pv, x) {
  const mine = v.turn === x.me;
  const head = `<p class="status">${modeText(v)} · ${statusText(v, x)}</p>`;
  if (v.phase === 'gap') return `${head}${boardHtml(v.last.tiles)}${lastHtml(v)}${sideHtml(v, x)}`;
  let controls = `<div class="panel center">상대 차례입니다</div>`;
  let board = boardHtml(v.tiles);
  if (mine && v.phase === 'turn') {
    controls = `<div class="row three">
      <button class="btn primary" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'hap', b: v.bi })}'>합!</button>
      <button class="btn warn" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'gyeol', b: v.bi })}'>결!</button>
      <button class="btn ghost" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'pass', b: v.bi })}'>패스</button></div>`;
  } else if (mine && v.phase === 'name') {
    const sel = x.local.sel || [];
    board = boardHtml(v.tiles, { pick: true, sel });
    controls = `<button class="btn primary wide" ${sel.length === 3 && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'name', b: v.bi, cards: sel })}'>${sel.length === 3 ? `${sel.slice().sort((a, b) => a - b).join('·')} 확정` : `그림 세 장을 고르세요 (${sel.length}/3)`}</button>`;
  }
  // 마감 5초 전 경고. 제한시간이 짧은 단계(세 장 고르기 5초)는 내내 울리지 않게 제한시간의 절반 전부터만 켠다.
  const limit = v.phase === 'name' ? v.nameMs : v.turnMs;
  const warn = mine ? urgent(v.deadline, Math.min(5000, (limit || 10000) / 2)) : '';
  return `${head}${warn}${board}${controls}${sideHtml(v, x)}`;
}
