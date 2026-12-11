// 결! 합! 화면. 그림 코드 세 자리는 모양(원·삼각형·사각형), 도형 색(파랑·빨강·노랑), 배경(흰·회색·검정)이다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { findSets, isSet } from './gyeol-hap.logic.js';
import { BOARDS } from './gyeol-hap.boards.js';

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

// ── 규칙 안내의 움직이는 예시 ──
// 예시 판은 매뉴얼의 문제판 16개를 미리 보여 주지 않으려고 따로 만든 연습용이다.
// 합은 규칙 파일(findSets, isSet)로 구하고, 예시에 나오는 합의 세 장이 문제판 어느 판에도 함께 들어 있지 않은지 확인한다.
const DEMO = ['001', '002', '200', '102', '010', '221', '220', '212', '000'];
const ATTR = ['모양', '도형 색', '배경 색'];
const DEMO_SEC = 5;

/** 속성 하나의 작은 그림: 모양은 무채색 도형, 도형 색은 색 점, 배경 색은 색 네모. */
function glyph(d, v) {
  const svg = (inner) => `<svg class="gh-g" viewBox="0 0 100 100" aria-hidden="true">${inner}</svg>`;
  if (d === 0) {
    const p = 'fill="#d9dee8" stroke="rgba(0,0,0,.5)" stroke-width="4"';
    return svg(v === 0 ? `<circle cx="50" cy="50" r="38" ${p}/>` : v === 1 ? `<polygon points="50,10 92,88 8,88" ${p}/>` : `<rect x="14" y="14" width="72" height="72" ${p}/>`);
  }
  if (d === 1) return svg(`<circle cx="50" cy="50" r="38" fill="${FG[v]}" stroke="rgba(0,0,0,.5)" stroke-width="4"/>`);
  return svg(`<rect x="10" y="10" width="80" height="80" rx="14" fill="${BG[v]}" stroke="#8b93a1" stroke-width="6"/>`);
}

/** 장면이 시작하고 t초 뒤에 나타나게 하는 속성(demo-late의 시작을 앞당긴다. t는 DEMO_SEC × 0.54 이하). */
const at = (t) => `style="animation-delay:calc(var(--demo-delay) - ${(DEMO_SEC * 0.54 - t).toFixed(2)}s)"`;

/** 연습용 판. pick이 있으면 고른 세 장을 테두리로, 나머지는 흐리게. */
function demoBoard(pick = []) {
  return `<div class="gh-board gh-demo">${DEMO.map((code, i) => {
    const n = i + 1;
    const cls = pick.length ? (pick.includes(n) ? 'sel' : 'dim') : '';
    return `<div class="gh-tile ${cls}">${tileSvg(code)}<b class="gh-n">${n}</b></div>`;
  }).join('')}</div>`;
}

/** 세 장을 고른 장면: 속성마다 한 줄씩 "다 같음 / 다 다름 / 두 장만 같음"을 차례로 보인 뒤 판정. */
function pickScene(pick) {
  const codes = pick.map((n) => DEMO[n - 1]);
  const good = isSet(...codes);
  const rows = ATTR.map((name, d) => {
    const vals = codes.map((c) => Number(c[d]));
    const kinds = new Set(vals).size;
    const verdict = kinds === 1 ? '다 같음 ✓' : kinds === 3 ? '다 다름 ✓' : '두 장만 같음 ✗';
    return `<div class="gh-row ${kinds === 2 ? 'bad' : 'ok'} demo-late" ${at(0.6 + d * 0.65)}><span class="gh-attr">${name}</span><span class="gh-gs">${vals.map((v) => glyph(d, v)).join('')}</span><b>${verdict}</b></div>`;
  }).join('');
  const res = `<p class="gh-demo-res ${good ? 'ok' : 'bad'} demo-late" ${at(DEMO_SEC * 0.54)}>${good ? '합! +1점' : '합이 아닙니다 · 외치면 −1점'}</p>`;
  return `<p class="gh-demo-top">${pick.join('·')}번 세 장을 고르면</p><div class="gh-demo-body">${demoBoard(pick)}<div class="gh-check">${rows}${res}</div></div>`;
}

/** 결 장면: 나온 합이 판의 합 전부이면 결이 맞다. */
function gyeolScene(sets) {
  const list = `<p class="gh-found gh-demo-found">${sets.map((s) => `<span>${s.join('·')}</span>`).join('')}</p>`;
  return `<p class="gh-demo-top">나온 합 ${sets.length}개</p><div class="gh-demo-body">${demoBoard()}<div class="gh-check">${list}
    <p class="gh-demo-res ok demo-late" ${at(1.2)}>남은 합이 없다 → 결!</p><p class="gh-demo-res ok demo-late" ${at(DEMO_SEC * 0.54)}>맞으면 +3점, 그 판이 끝납니다</p></div></div>`;
}

export function rulesHtml() {
  if (BOARDS.some((b) => b.tiles.slice().sort().join() === DEMO.slice().sort().join())) throw new Error('결! 합! 예시: 문제판과 같은 판');
  const sets = findSets(DEMO);
  for (const s of sets) {
    const trio = s.map((n) => DEMO[n - 1]);
    if (BOARDS.some((b) => trio.every((c) => b.tiles.includes(c)))) throw new Error(`결! 합! 예시: ${s.join('·')}가 문제판에도 있는 합`);
  }
  const has = (p) => sets.some((s) => s.join() === p.join());
  const picks = [
    { p: [3, 6, 8], ok: true, caption: '모양은 셋 다 같고, 도형 색과 배경 색은 셋 다 다르니 합입니다.' },
    { p: [3, 7, 8], ok: false, caption: '배경 색이 두 장만 같으면 합이 아닙니다.' },
    { p: [1, 3, 4], ok: true, caption: '모양이 달라도 됩니다. 속성마다 다 같거나 다 다르면 합입니다.' },
    { p: [1, 2, 9], ok: true, caption: '모양과 도형 색이 같고 배경 색만 다 달라도 합입니다.' },
    { p: [4, 5, 6], ok: true, caption: '세 가지가 모두 다 달라도 합입니다.' },
  ];
  for (const k of picks) if (has(k.p) !== k.ok) throw new Error(`결! 합! 예시: ${k.p.join('·')}의 판정이 다름`);
  if (picks.filter((k) => k.ok).length !== sets.length) throw new Error('결! 합! 예시: 판의 합을 모두 보여 주지 않음');
  return demoHtml([
    ...picks.map((k) => ({ caption: k.caption, html: pickScene(k.p) })),
    { caption: '합이 다 나왔다고 보면 결을 외칩니다. 합이 남아 있으면 −1점입니다.', html: gyeolScene(sets) },
  ], { sec: DEMO_SEC, title: '움직이는 예시 · 실제 문제판 아님' }).replace('<figure class="demo">', '<figure class="demo gh-wide">');
}
