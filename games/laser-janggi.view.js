// 레이저 장기 화면. 공용 화면은 검은 편이 아래에 오고, 폰은 내 편이 아래에 오도록 판을 180도 돌려 그린다.
// 판과 말의 방향은 모두 공개한다. 빛은 두고 난 뒤에만 그린다(두기 전에 미리 보여 주지 않는다).

import { esc, attr, timer, urgent } from '../ui/dom.js';
import { N, cellName, knights, turned, reasonOf, startCells, trace } from './laser-janggi.logic.js';

const COLOR = ['검은 편', '흰 편'];
const KIND = { L: '발사대', K: '왕', S: '분기 말', T: '삼각 기사', Q: '사각 기사' };
const nameOf = (v, side) => esc(v.names[v.pids[side]]);
// 좌표 뒤에 붙는 조사: A1을, B2를
const obj = (name) => `${name}${'1367'.includes(name[1]) ? '을' : '를'}`;
const flipDir = (p) => (p.t === 'K' || p.t === 'S' ? p.d : (p.d + 2) % 4);

/** 말 그림. 굵은 하늘색 선이 거울이다. flip이면 180도 돌린 판에 맞춰 그린다. */
function pieceSvg(p, flip = false) {
  const d = flip ? flipDir(p) : p.d;
  const rot = `transform="rotate(${d * 90} 50 50)"`;
  const shape = {
    T: `<g ${rot}><path class="b" d="M14 14V86H86Z"/><path class="m" d="M14 14L86 86"/></g>`,
    Q: `<g ${rot}><rect class="b" x="18" y="18" width="64" height="64" rx="6"/><path class="m" d="M18 18H82"/></g>`,
    S: `<circle class="b" cx="50" cy="50" r="27"/><path class="m s" d="${d === 0 ? 'M12 88L88 12' : 'M12 12L88 88'}"/>`,
    K: '<circle class="b" cx="50" cy="50" r="37"/><text x="50" y="53">왕</text>',
    L: `<g ${rot}><path class="b" d="M24 90V48L50 22L76 48V90Z"/><path class="ray" d="M50 22V3"/></g>`,
  }[p.t];
  return `<svg class="lj-p o${p.o} t${p.t}" viewBox="0 0 100 100" aria-hidden="true">${shape}</svg>`;
}

/** 빛. 판 밖으로 나간 구간은 판 가장자리까지만 그린다. */
function beamSvg(beam, cells, flip) {
  const X = (c) => Math.min(N, Math.max(0, (flip ? N - 1 - c : c) + 0.5));
  const Y = (r) => Math.min(N, Math.max(0, (flip ? r : N - 1 - r) + 0.5));
  const path = beam.segs.map(([c1, r1, c2, r2]) => `M${X(c1)} ${Y(r1)}L${X(c2)} ${Y(r2)}`).join('');
  const kingAt = beam.kings.map((side) => cells.findIndex((p) => p && p.t === 'K' && p.o === side));
  const burst = (i, cls) => `<circle class="burst ${cls}" cx="${X(i % N)}" cy="${Y(Math.floor(i / N))}" r="${cls ? 0.4 : 0.26}"/>`;
  return `<svg class="lj-beam" viewBox="0 0 ${N} ${N}" aria-hidden="true"><path class="glow" d="${path}"/><path class="core" d="${path}"/>${beam.hits.map((i) => burst(i, '')).join('')}${kingAt.map((i) => burst(i, 'king')).join('')}</svg>`;
}

/**
 * 판. flip이면 180도 돌려 흰 편이 아래에 오게 그린다.
 * pick: 폰에서 고르는 중인 것 { cells(고른 수를 반영한 판), sel(고른 말의 칸), to(옮길 칸), turned(돌려 보는 중인가), mine(누를 수 있는 내 말), go(갈 수 있는 빈칸) }.
 * pick이 없거나 아직 아무것도 고르지 않았으면 방금 둔 수와 그 빛을 보여 준다.
 */
function boardHtml(v, { flip = false, pick = null } = {}) {
  const picking = !!pick && pick.sel !== null;
  const last = picking ? null : v.last;
  const cellsNow = picking ? pick.cells : v.cells;
  const gone = new Map((last ? last.removed : []).map((p) => [p.i, p]));
  const struck = new Set(last ? last.beam.kings.map((side) => v.cells.findIndex((p) => p && p.t === 'K' && p.o === side)) : []);
  const order = [];
  for (let r = N - 1; r >= 0; r--) for (let c = 0; c < N; c++) order.push(r * N + c);
  if (flip) order.reverse();
  const cells = order.map((i) => {
    const p = cellsNow[i] || gone.get(i) || null;
    const cls = [(i % N + Math.floor(i / N)) % 2 ? '' : 'dark'];
    let ui = null;
    if (last) {
      if (last.t === 'move' && last.from === i) cls.push('from');
      if ((last.t === 'move' ? last.to : last.at) === i) cls.push('to');
      if (gone.has(i)) cls.push('gone');
      if (struck.has(i)) cls.push('struck');
    }
    if (pick) {
      if (picking && pick.sel === i) cls.push(pick.to !== null ? 'leaving' : 'sel');
      if (picking && pick.to === i) cls.push('ghost');
      if (pick.go.includes(i)) { cls.push('go'); ui = { k: 'to', i }; }
      else if (pick.mine.includes(i)) { cls.push('mine'); ui = { k: 'pick', i }; }
    }
    const shown = picking && pick.sel === i && pick.to !== null ? v.cells[i] : p;      // 옮겨 보는 중이면 떠나는 자리에 흐리게 남긴다
    const inner = shown ? pieceSvg(shown, flip) : '';
    const name = cellName(i);
    return ui ? `<button class="lj-c ${cls.join(' ')}" data-cell="${name}" data-ui='${attr(ui)}' aria-label="${name}${p ? ` ${KIND[p.t]}` : ''}">${inner}</button>`
      : `<span class="lj-c ${cls.join(' ')}" data-cell="${name}">${inner}</span>`;
  });
  const rows = [1, 2, 3, 4, 5, 6, 7, 8], cols = 'ABCDEFGH'.split('');
  if (flip) cols.reverse(); else rows.reverse();
  return `<div class="lj-wrap"><div class="lj-rows">${rows.map((r) => `<small>${r}</small>`).join('')}</div>
    <div class="lj-board">${cells.join('')}${last ? beamSvg(last.beam, v.cells, flip) : ''}</div>
    <div class="lj-colnames">${cols.map((c) => `<small>${c}</small>`).join('')}</div></div>`;
}

/** 두 사람의 편과 남은 기사 수. */
function playersHtml(v, x) {
  const left = knights(v.cells);
  return `<ul class="lj-players">${[0, 1].map((side) => {
    const tags = [];
    if (v.phase === 'play' && v.cur === side) tags.push('<span class="tag hot">차례</span>');
    if (v.phase !== 'over' && v.lead === side) tags.push('<span class="tag">선</span>');
    const tri = v.cells.filter((p) => p && p.o === side && p.t === 'T').length;
    return `<li class="${v.cur === side ? 'cur' : ''} ${v.pids[side] === x.me ? 'me' : ''}">
      <span class="who"><i class="lj-dot o${side}"></i>${nameOf(v, side)}${v.pids[side] === x.me ? ' <span class="hint">(나)</span>' : ''}${tags.join('')}</span>
      <span class="lj-count">${COLOR[side]} · 남은 기사 <b>${left[side]}</b> <span class="hint">(삼각 ${tri} · 사각 ${left[side] - tri})</span></span></li>`;
  }).join('')}</ul>`;
}

/** 방금 둔 수를 한 줄로. */
function moveText(v, m) {
  const what = m.t === 'move' ? `${KIND[m.p]} ${cellName(m.from)} → ${cellName(m.to)}`
    : `${obj(cellName(m.at))} ${m.cw === null ? '' : m.cw ? '시계 방향으로 ' : '반시계 방향으로 '}돌림 (${KIND[m.p]})`;
  const lost = m.removed.map((p) => `${cellName(p.i)} ${COLOR[p.o]} ${KIND[p.t]}`);
  const kings = m.beam.kings.map((side) => `<b>${nameOf(v, side)}</b> 님의 왕`);
  const hit = [...kings, ...lost];
  return `<b>${nameOf(v, m.side)}</b> ${what} · ${hit.length ? `빛에 맞음: ${hit.join(', ')}` : '빛에 맞은 말 없음'}`;
}

function statusText(v, x) {
  if (v.phase === 'over') return `<span><b>${nameOf(v, v.winner)}</b> 님 승리 · ${esc(reasonOf(v.res))}</span>`;
  if (v.phase === 'show') return `<span>두 왕이 한꺼번에 빛에 맞았습니다. 선을 바꿔 처음부터 다시 합니다.</span>${timer(v.deadline, x.now, 'calm')}`;
  const who = v.pids[v.cur] === x.me ? '<b>내</b>' : `<b>${nameOf(v, v.cur)}</b> 님`;
  return `<span>${who} 차례 (${COLOR[v.cur]})${x.phone ? '' : ' · 말 하나를 옮기거나 돌리기'}</span>${timer(v.deadline, x.now, 'xl')}`;
}

const LEGEND = [
  [{ o: 0, t: 'T', d: 0 }, '삼각 기사', '하늘색 선이 거울입니다. 거울로 들어온 빛은 꺾여 나가고, 다른 면에 맞으면 사라집니다.'],
  [{ o: 0, t: 'Q', d: 0 }, '사각 기사', '거울이 한 면뿐입니다. 거울에 맞은 빛은 되돌아가고, 다른 면에 맞으면 사라집니다.'],
  [{ o: 0, t: 'S', d: 1 }, '분기 말', '빛을 둘로 나눕니다. 맞아도 사라지지 않습니다.'],
  [{ o: 0, t: 'L', d: 1 }, '발사대', '뾰족한 쪽으로 빛을 쏩니다. 옮길 수 없습니다.'],
  [{ o: 0, t: 'K', d: 0 }, '왕', '빛에 맞으면 집니다. 돌릴 수 없습니다.'],
];
const legendHtml = () => `<ul class="lj-legend">${LEGEND.map(([p, name, text]) => `<li>${pieceSvg(p)}<span><b>${name}</b> ${text}</span></li>`).join('')}</ul>`;

/** 규칙 안내 화면에 붙는 말 설명과 예시(시작 배치에서 검은 편이 쏜 빛). */
export function rulesHtml() {
  const cells = startCells();
  const v = { cells, last: { t: 'turn', at: -1, beam: trace(cells, 0), removed: [] } };
  const names = `<ul class="lj-names">${LEGEND.map(([p, name]) => `<li>${pieceSvg(p)}${name}</li>`).join('')}</ul>`;
  return `<div class="panel lj-example"><h4>말과 빛 <span class="hint">· 하늘색 선이 거울</span></h4>${names}${boardHtml(v)}
    <p class="hint">검은 편(아래)의 발사대 A1이 처음 쏘는 빛입니다. 거울에 세 번 꺾여 판 밖으로 나갑니다.</p></div>`;
}

const capLabel = (v) => `${v.ply} / ${v.maxPlies}수`;

export function publicHtml(v, x) {
  const pills = `${v.gameNo > 1 ? '<span class="pill hot">두 왕이 함께 맞아 다시 하는 판</span>' : ''}<span class="pill quiet">${capLabel(v)}</span>`;
  return `<header class="g-head"><h2>레이저 장기</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status lj-status">${statusText(v, x)}</p>
    <div class="g-cols lj-cols"><div class="lj-main">${boardHtml(v)}</div>
      <aside>${playersHtml(v, x)}${v.last ? `<p class="lj-last">방금: ${moveText(v, v.last)}</p>` : '<p class="hint">아직 둔 수가 없습니다.</p>'}${legendHtml()}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 두 왕이 함께 맞아 다시 할 때. */
export function announce(v) {
  if (v.phase !== 'show') return null;
  return { key: `lj-g${v.gameNo}`, text: '두 왕이 한꺼번에 빛에 맞았습니다. 선을 바꿔 다시 합니다.' };
}

export function forceInfo(v) {
  if (v.phase === 'play') return { label: '시간 초과로 처리 (차례인 사람이 짐)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다시 시작' };
  return null;
}

export const localKey = (v) => `lj:${v.gameNo}:${v.ply}:${v.phase}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'pick') return local.at === msg.i && local.to === undefined && local.rot === undefined ? {} : { at: msg.i };
  if (msg.k === 'to') return { at: local.at, to: msg.i };
  if (msg.k === 'rot') return { at: local.at, rot: msg.cw ? 'cw' : 'ccw' };
  if (msg.k === 'clr') return {};
  return local;
}

export function phoneHtml(v, pv, x) {
  const me = pv.side;
  const flip = me === 1;
  const head = `<p class="status lj-status">${statusText(v, { ...x, phone: true })}</p>`;
  const lastLine = v.last ? `<p class="hint center lj-last">방금: ${moveText(v, v.last)}</p>` : '';
  const foot = `${playersHtml(v, x)}<p class="hint center">${capLabel(v)}${v.gameNo > 1 ? ' · 두 왕이 함께 맞아 다시 하는 판' : ''}</p>${legendHtml()}`;
  if (v.phase !== 'play' || me === null || v.cur !== me) return `${head}${boardHtml(v, { flip })}${lastLine}${foot}`;

  // 내 차례: 말을 고르고, 갈 칸을 누르거나 돌릴 방향을 고른 뒤, 맨 아래 버튼으로 둔다
  const isCell = (i) => Number.isInteger(i) && i >= 0 && i < N * N;
  const mineAll = v.cells.map((p, i) => (p && p.o === me ? i : -1)).filter((i) => i >= 0);
  const sel = isCell(x.local.at) && mineAll.includes(x.local.at) ? x.local.at : null;
  const p = sel === null ? null : v.cells[sel];
  const dests = [];
  if (p && p.t !== 'L') {
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      const c = sel % N + dc, r = Math.floor(sel / N) + dr;
      if ((dr || dc) && c >= 0 && c < N && r >= 0 && r < N && !v.cells[r * N + c]) dests.push(r * N + c);
    }
  }
  const to = dests.includes(x.local.to) ? x.local.to : null;
  const canTurn = !!p && p.t !== 'K';
  const both = canTurn && (p.t === 'T' || p.t === 'Q');                 // 시계·반시계가 다른 말
  const rot = canTurn && to === null && (x.local.rot === 'cw' || x.local.rot === 'ccw') ? x.local.rot : null;
  let cells = v.cells;
  if (to !== null) { cells = v.cells.slice(); cells[to] = p; cells[sel] = null; }
  else if (rot) { cells = v.cells.slice(); cells[sel] = { ...p, d: turned(p, rot === 'cw') }; }
  const pick = { cells, sel, to, mine: mineAll.filter((i) => i !== sel || to !== null || rot !== null), go: dests.filter((i) => i !== to) };
  const stamp = { g: v.gameNo, n: v.ply };
  const action = to !== null ? { t: 'move', ...stamp, from: cellName(sel), to: cellName(to) } : rot ? { t: 'turn', ...stamp, at: cellName(sel), cw: rot === 'cw' } : null;

  let hint;
  if (sel === null) hint = '옮기거나 돌릴 내 말을 누르세요';
  else if (action) hint = '아래 버튼을 누르면 두고, 바로 빛이 나갑니다';
  else if (p.t === 'L') hint = '발사대는 돌리기만 할 수 있습니다';
  else if (p.t === 'K') hint = dests.length ? '갈 칸(초록 점)을 누르세요. 왕은 못 돌립니다' : '왕 옆에 빈칸이 없습니다. 다른 말을 고르세요';
  else hint = dests.length ? '갈 칸(초록 점)이나 돌릴 방향을 고르세요' : '옆에 빈칸이 없어 돌리기만 할 수 있습니다';
  const rotBtn = (cw, label) => `<button class="btn ${rot === (cw ? 'cw' : 'ccw') ? 'on' : ''}" ${canTurn ? '' : 'disabled'} data-ui='${attr({ k: 'rot', cw })}' data-rot="${cw ? 'cw' : 'ccw'}">${label}</button>`;
  const rotRow = canTurn && !both ? rotBtn(true, '↻ 90도 돌리기') : `${rotBtn(false, '↺ 반시계')}${rotBtn(true, '↻ 시계')}`;
  const label = !action ? (sel === null ? '내 말을 고르세요' : '갈 칸이나 방향을 고르세요')
    : action.t === 'move' ? `${cellName(sel)} → ${cellName(to)} 옮기고 빛 쏘기`
      : `${obj(cellName(sel))} ${both ? (rot === 'cw' ? '시계 방향으로 ' : '반시계 방향으로 ') : ''}돌리고 빛 쏘기`;
  return `${urgent(v.deadline)}${head}${boardHtml(v, { flip, pick })}
    <p class="hint center lj-hint">${hint}</p>
    <div class="lj-rot ${canTurn && !both ? 'one' : ''}">${rotRow}<button class="btn" ${sel !== null ? '' : 'disabled'} data-ui='${attr({ k: 'clr' })}'>다시 고르기</button></div>
    <button class="btn primary wide lj-go" ${action && !x.busy ? '' : 'disabled'} data-send='${attr(action || {})}' data-clear="1">${label}</button>
    ${lastLine}${foot}`;
}
