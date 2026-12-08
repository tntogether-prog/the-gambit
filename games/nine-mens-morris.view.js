// 나인 멘스 모리스 화면. 판은 누구에게나 같은 방향(A~G가 왼쪽에서 오른쪽, 1~7이 아래에서 위)으로 그린다.
// 첫 번째 사람이 검은 말, 두 번째 사람이 흰 말이다. 판과 남은 말은 모두 공개한다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { POINTS, legalMoves, millsAfter, boardAfter, removable, placing, flying, countOn } from './nine-mens-morris.logic.js';

const COLOR = ['검은 말', '흰 말'];
const nameOf = (v, side) => esc(v.names[v.pids[side]]);
const sideOf = (v, id) => v.pids.indexOf(id);
const ordinal = (n) => ['첫', '두', '세', '네', '다섯'][n - 1] || String(n);
// 점의 자리(판 너비에 대한 %): 열 A~G, 행 1~7(1이 아래)
// 왼쪽 7%와 아래 7%는 좌표 글자 자리다.
const colX = (c) => 7 + (c + 0.5) / 7 * 93;
const rowY = (r) => (7 - r + 0.5) / 7 * 93;
const xy = (i) => { const p = POINTS[i]; return [colX('ABCDEFG'.indexOf(p[0])), rowY(Number(p[1]))]; };
// 좌표 뒤에 붙는 조사: A1을, B2를
const obj = (name) => `${name}${'1367'.includes(name[1]) ? '을' : '를'}`;
const LINES_SVG = `<svg class="nm-lines" viewBox="0 0 700 700" aria-hidden="true"><g fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round">
  <rect x="50" y="50" width="600" height="600"/><rect x="150" y="150" width="400" height="400"/><rect x="250" y="250" width="200" height="200"/>
  <path d="M350 50V250M350 450V650M50 350H250M450 350H650"/></g></svg>`;
const AXES = `${'ABCDEFG'.split('').map((c, k) => `<small class="nm-ax col" style="left:${colX(k)}%">${c}</small>`).join('')}${[1, 2, 3, 4, 5, 6, 7].map((r) => `<small class="nm-ax row" style="top:${rowY(r)}%">${r}</small>`).join('')}`;

// 방금 둔 수: 옮긴 수는 떠난 자리에서 도착한 자리까지 보라색 길(가운데 화살촉)을 깔고, 떠난 자리에 점선 고리, 도착한 말에 고리를 두른다.
// 내가 고르는 표시(파랑·초록·빨강)와 섞이지 않게 보라색이고, 내 차례에 고르는 동안에도 보인다.
// 수가 막 왔을 때(FRESH_MS 안에 그린 화면)만 말이 떠난 자리에서 미끄러져 오고(놓은 수는 내려앉고), 떼인 말이 흐려지며 사라진다.
const FRESH_MS = 2500;
const PIECE = 0.8 * 12;                                                // 말 지름(판 너비에 대한 %): 점 12%의 80%
// 선 그림(nm-lines, 0~700) 안의 좌표
const sx = (i) => ('ABCDEFG'.indexOf(POINTS[i][0]) + 0.5) * 100;
const sy = (i) => (7 - Number(POINTS[i][1]) + 0.5) * 100;

/**
 * 옮긴 수가 지나간 길. 놓은 수에는 길이 없어 빈 그림이다.
 * 판의 자식 수가 늘 같도록 그림 자체는 늘 두고(화면을 고쳐 그릴 때 점들이 한 칸씩 밀려 갈아 끼워지지 않게), 수마다 data-k를 바꿔 새로 끼운다.
 */
function trailSvg(v, fresh) {
  const m = v.last;
  const head = `<svg class="nm-lines nm-trail${fresh ? ' fresh' : ''}" data-k="nm-trail-${v.seq}-${v.ply}" viewBox="0 0 700 700" aria-hidden="true">`;
  if (!m || m.from === null || m.to === null) return `${head}</svg>`;   // 규칙 안내의 예시는 도착한 말을 따로 그려서 to가 비어 있다
  const [x1, y1, x2, y2] = [sx(m.from), sy(m.from), sx(m.to), sy(m.to)];
  const len = Math.hypot(x2 - x1, y2 - y1), ux = (x2 - x1) / len, uy = (y2 - y1) / len;
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const at = (a, b) => `${(mx + ux * a - uy * b).toFixed(1)},${(my + uy * a + ux * b).toFixed(1)}`;   // 가운데에서 길 방향으로 a, 옆으로 b
  return `${head}<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/><polygon points="${at(13, 0)} ${at(-10, 15)} ${at(-10, -15)}"/></svg>`;
}

/**
 * 판.
 * pick: 폰에서 고르는 중인 것 { side, from, to, take, go(누를 수 있는 빈 점), mine(누를 수 있는 내 말), can(뗄 수 있는 상대 말) }. 없으면 보기만 하는 판.
 */
function boardHtml(v, x, pick = null) {
  const last = v.last;
  const inLastMill = new Set(last ? last.mills.flat() : []);
  const choosing = pick && (pick.from !== null || pick.to !== null);  // 고르기 시작하면 움직임을 다시 틀지 않는다(누를 때마다 되풀이되지 않게)
  const fresh = !!(last && last.at && x.now - last.at < FRESH_MS) && !choosing;
  const pts = POINTS.map((name, i) => {
    const [px, py] = xy(i);
    let s = v.board[i];
    const cls = [];
    let ui = null;
    let move = '';
    let vanish = '';
    if (pick) {
      if (pick.from === i && pick.to !== null) { cls.push('leaving'); }
      else if (pick.from === i) cls.push('sel');
      if (pick.to === i) { s = pick.side; cls.push('ghost'); }
      if (pick.take === i) cls.push('out');
      if (pick.can.includes(i)) { cls.push('can'); ui = { k: 'take', p: i }; }
      else if (pick.mine.includes(i)) { cls.push('mine'); ui = { k: 'from', p: i }; }
      else if (pick.go.includes(i)) { cls.push('go'); ui = { k: 'to', p: i }; }
    }
    if (last) {
      if (last.to === i) {
        cls.push('to');
        if (fresh) {
          cls.push('arr', last.from === null ? 'drop' : 'slide');
          if (last.from !== null) { const [fx, fy] = xy(last.from); move = ` style="--fx:${((fx - px) / PIECE * 100).toFixed(1)}%;--fy:${((fy - py) / PIECE * 100).toFixed(1)}%"`; }
        }
      }
      if (last.from === i) cls.push('from');
      if (last.take === i && !(pick && (pick.go.includes(i) || pick.to === i))) {   // 내가 갈 수 있는 점이 되면 ✕를 치우고 초록 점만
        cls.push('gone');
        if (fresh) vanish = `<i class="nm-p s${1 - last.side} vanish"></i>`;
      }
      if (inLastMill.has(i) && v.board[i] === last.side) cls.push('mill');
    }
    const piece = s === null ? `<i class="nm-hole"></i>${vanish}` : `<i class="nm-p s${s}"${move}></i>`;
    const style = `style="left:${px}%;top:${py}%"`;
    return ui ? `<button class="nm-pt ${cls.join(' ')}" ${style} data-ui='${attr(ui)}' aria-label="${name}">${piece}</button>` : `<span class="nm-pt ${cls.join(' ')}" ${style}>${piece}</span>`;
  });
  return `<div class="nm-board">${LINES_SVG}${trailSvg(v, fresh)}${AXES}${pts.join('')}</div>`;
}

/** 두 사람의 말과 이긴 판 수. */
function playersHtml(v, x) {
  return `<ul class="nm-players">${[0, 1].map((side) => {
    const on = countOn(v.board, side), lost = v.pieces - on - v.hand[side];
    const tags = [];
    if (v.phase === 'play' && v.cur === side) tags.push('<span class="tag hot">차례</span>');
    if (v.phase !== 'over' && v.lead === side) tags.push('<span class="tag">선</span>');
    if (v.phase === 'play' && flying(v, side)) tags.push('<span class="tag ok">세 개 · 어디로든</span>');
    const hand = v.hand[side] ? `<span class="nm-hand">놓을 말 <b>${v.hand[side]}</b> <span class="nm-tray">${`<i class="nm-p s${side} mini"></i>`.repeat(v.hand[side])}</span></span>` : '';
    return `<li class="${v.cur === side ? 'cur' : ''} ${v.pids[side] === x.me ? 'me' : ''}">
      <span class="who"><span class="nm-tray"><i class="nm-p s${side} mini"></i></span>${nameOf(v, side)}${v.pids[side] === x.me ? ' <span class="hint">(나)</span>' : ''}${tags.join('')}</span>
      <span class="nm-count">판 위 <b>${on}</b> · 잃은 말 <b>${lost}</b>${hand}</span>
      <span class="nm-wins">이긴 판 <b>${v.wins[side]}</b></span></li>`;
  }).join('')}</ul>`;
}

/** 방금 둔 수를 한 줄로. */
function moveText(v, m) {
  const where = m.from === null ? `${POINTS[m.to]}에 놓음` : `${POINTS[m.from]} → ${POINTS[m.to]}`;
  const mill = m.take !== null ? ` · <b>밀</b>, ${obj(POINTS[m.take])} 뗌` : m.mill || (m.mills && m.mills.length) ? ' · <b>밀</b>(상대 말이 모두 밀 안이라 떼지 않음)' : '';
  return `<b>${nameOf(v, m.side)}</b> ${where}${mill}`;
}

function logHtml(v, max) {
  const rows = v.log.slice(-max).reverse();
  if (!rows.length) return '<p class="hint">아직 둔 수가 없습니다.</p>';
  return `<ol class="nm-log">${rows.map((m) => `<li><small>${m.n}</small> ${moveText(v, m)}</li>`).join('')}</ol>`;
}

/** 끝난 판을 한 줄로. */
function resultText(v, r) {
  const head = `${ordinal(r.no)} 번째 판`;
  if (r.win === null) return `${head}: 무승부 · ${r.why === 'quiet' ? `포획 없이 ${v.quietMax}수가 지났습니다` : '둘 다 말이 세 개인 채로 포획 없이 각자 10수가 지났습니다'}. 같은 판을 다시 합니다.`;
  const w = nameOf(v, r.win), l = nameOf(v, 1 - r.win);
  if (r.decided) {
    const by = { count: `말이 더 많은(${r.count[r.win]} 대 ${r.count[1 - r.win]})`, moves: '말 수가 같아 둘 수 있는 수가 더 많은', lot: '말 수와 둘 수 있는 수가 모두 같아 추첨으로' }[r.decided];
    return `${head}: ${ordinal(r.draws)} 번째 무승부라 다시 하지 않고 가립니다. ${by} <b>${w}</b> 님 승리.`;
  }
  const why = {
    two: `${l} 님의 말이 두 개가 되었습니다`,
    block: `${l} 님이 둘 수 있는 수가 없습니다`,
    time: `${l} 님이 시간 안에 두지 않았습니다`,
    stale: `말이 세 개인 채로 포획 없이 각자 10수가 지나, 말이 적은 ${l} 님이 집니다`,
  }[r.why];
  return `${head}: <b>${w}</b> 님 승리 · ${why}.`;
}

function historyHtml(v, max = 9) {
  if (!v.history.length) return '';
  return `<ol class="nm-history">${v.history.slice(-max).map((r) => `<li>${resultText(v, r)}</li>`).join('')}</ol>`;
}

/** 교착 규칙이 걸려 있으면 알린다. */
function countersHtml(v) {
  if (v.phase !== 'play') return '';
  const out = [];
  if (v.stale !== null) out.push(`<span class="pill hot">말 세 개 · 포획 없이 ${v.stale} / ${v.staleMax}수 (다 차면 말이 적은 쪽이 집니다)</span>`);
  if (v.quiet >= v.quietMax - 30) out.push(`<span class="pill">포획 없이 ${v.quiet} / ${v.quietMax}수 (다 차면 무승부)</span>`);
  return out.join('');
}

function statusText(v, x) {
  if (v.phase === 'over') return `<span><b>${nameOf(v, v.winner)}</b> 님 승리 · ${v.wins[v.winner]} 대 ${v.wins[1 - v.winner]}</span>`;
  if (v.phase === 'show') return `<span>${resultText(v, v.res)}</span>`;
  const who = v.pids[v.cur] === x.me ? '<b>내</b>' : `<b>${nameOf(v, v.cur)}</b> 님`;
  const what = v.hand[v.cur] > 0 ? '빈 점에 말 놓기' : flying(v, v.cur) ? '말 하나를 어느 빈 점으로나 옮기기' : '말 하나를 옆 점으로 옮기기';
  return `<span>${who} 차례 (${COLOR[v.cur]}) · ${what}</span>${timer(v.deadline, x.now, 'xl')}`;
}

const gameLabel = (v) => `${ordinal(v.gameNo)} 번째 판${v.tries ? ` (무승부 ${v.tries}번 뒤 다시 하는 판)` : ''} · ${v.winGames}판을 먼저 이기면 승리`;

export function publicHtml(v, x) {
  const pills = `<span class="pill">${gameLabel(v)}</span><span class="pill quiet">${placing(v) ? '놓는 단계' : '옮기는 단계'}</span>${countersHtml(v)}`;
  return `<header class="g-head"><h2>나인 멘스 모리스</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status nm-status">${statusText(v, x)}</p>
    <div class="g-cols nm-cols"><div class="nm-main">${boardHtml(v, x)}</div>
      <aside>${playersHtml(v, x)}${historyHtml(v, 3)}${v.phase === 'over' ? '' : `<h4>둔 수</h4>${logHtml(v, v.history.length ? 2 : 3)}`}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 한 판이 끝났을 때. */
export function announce(v) {
  const r = v.res;
  if (v.phase !== 'show' || !r) return null;
  if (r.win === null) return { key: `nm-g${v.seq}`, text: '무승부입니다. 같은 판을 다시 합니다.' };
  return { key: `nm-g${v.seq}`, text: `${v.names[v.pids[r.win]]} 님이 ${ordinal(r.no)} 번째 판을 이겼습니다.` };
}

export function forceInfo(v) {
  if (v.phase === 'play') return { label: '시간 초과로 처리 (차례인 사람이 이 판을 짐)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 판' };
  return null;
}

export const localKey = (v) => `nm:${v.seq}:${v.ply}:${v.phase}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'from') return { from: msg.p };
  if (msg.k === 'to') return { from: local.from, to: msg.p };
  if (msg.k === 'take') return { ...local, take: msg.p };
  if (msg.k === 'clr') return {};
  return local;
}

export function phoneHtml(v, pv, x) {
  const me = sideOf(v, x.me);
  const head = `<p class="status nm-status">${statusText(v, x)}</p>`;
  const foot = `${playersHtml(v, x)}<p class="hint center">${gameLabel(v)}</p>${countersHtml(v) ? `<p class="center">${countersHtml(v)}</p>` : ''}`;
  if (v.phase === 'over') return `${head}${boardHtml(v, x)}${playersHtml(v, x)}${historyHtml(v)}`;
  if (v.phase === 'show') return `${head}${boardHtml(v, x)}${playersHtml(v, x)}${historyHtml(v)}`;
  // 방금 둔 수는 판 바로 위에 판의 보라색 길과 같은 색 표시를 붙여 적는다(예전에는 버튼 아래에 흐린 글씨로 있었다).
  // 아직 둔 수가 없어도 빈 줄로 자리를 잡아 둔다. 첫 수가 올 때 판이 아래로 밀리지 않게 하려는 것이다
  const lastLine = `<p class="nm-last center">${v.last ? `<i class="nm-key" aria-hidden="true"></i>방금: ${moveText(v, v.last)}` : ''}</p>`;
  if (me < 0 || v.cur !== me) return `${head}${lastLine}${boardHtml(v, x)}${foot}`;

  // 내 차례: 놓을 점(옮길 말과 갈 점)을 고르고, 밀이 되면 뗄 말을 고른 뒤 맨 아래 버튼으로 둔다
  const isPt = (p) => Number.isInteger(p) && p >= 0 && p < POINTS.length;
  const place = v.hand[me] > 0;
  const moves = legalMoves(v, me);
  const from = !place && isPt(x.local.from) && moves.some((m) => m.from === x.local.from) ? x.local.from : null;
  const dests = moves.filter((m) => m.from === from).map((m) => m.to);
  const to = isPt(x.local.to) && dests.includes(x.local.to) ? x.local.to : null;
  const mills = to === null ? [] : millsAfter(v.board, me, from, to);
  const can = mills.length ? removable(boardAfter(v.board, me, from, to), me) : [];
  const take = can.includes(x.local.take) ? x.local.take : null;
  const mine = place ? [] : [...new Set(moves.map((m) => m.from))].filter((p) => p !== from || to !== null);
  const pick = { side: me, from, to, take, go: place || from !== null ? dests.filter((p) => p !== to) : [], mine, can };
  const ready = to !== null && (!can.length || take !== null);
  let hint;
  if (to === null) hint = place ? '말을 놓을 빈 점을 누르세요' : from === null ? '옮길 내 말을 누르세요' : flying(v, me) ? '말이 세 개라 어느 빈 점으로나 갈 수 있습니다. 갈 점을 누르세요' : '밝게 표시된 옆 점을 누르세요';
  else if (mills.length && can.length) hint = take === null ? '<b>밀</b>을 만듭니다. 뗄 상대 말(붉은 테두리)을 누르세요' : `<b>밀</b>을 만들고 ${POINTS[take]}의 상대 말을 뗍니다`;
  else if (mills.length) hint = '<b>밀</b>을 만들지만 상대 말이 모두 밀 안에 있어 떼지 않습니다';
  else hint = '아래 버튼을 누르면 둡니다';
  const action = { t: place ? 'place' : 'move', g: v.seq, n: v.ply, to: to === null ? null : POINTS[to] };
  if (!place && from !== null) action.from = POINTS[from];
  if (take !== null) action.take = POINTS[take];
  const label = to === null ? (place ? '놓을 점을 고르세요' : '옮길 말과 갈 점을 고르세요')
    : `${place ? `${POINTS[to]}에 놓기` : `${POINTS[from]} → ${POINTS[to]} 옮기기`}${take !== null ? ` · ${POINTS[take]} 떼기` : can.length ? ' · 뗄 말을 고르세요' : ''}`;
  const anything = from !== null || to !== null;
  return `${urgent(v.deadline)}${head}${lastLine}${boardHtml(v, x, pick)}
    <p class="hint center nm-hint">${hint}</p>
    <div class="nm-acts"><button class="btn primary wide" ${ready && !x.busy ? '' : 'disabled'} data-send='${attr(action)}' data-clear="1">${label}</button>
      <button class="btn" ${anything ? '' : 'disabled'} data-ui='${attr({ k: 'clr' })}'>다시 고르기</button></div>
    ${foot}`;
}

// ----- 규칙 안내의 움직이는 예시 -----
// 실제 게임과 같은 판 그림(boardHtml)으로 장면을 만든다. 방금 둔 자리, 밀, 뗀 자리 표시도 게임 중과 같다.
const P = (name) => POINTS.indexOf(name);
/** 장면 하나: 판(검은 말 b, 흰 말 w), 방금 둔 수(move: { side, from, to }), 밀, 뗀 말. 옮기는 말은 출발점에서 미끄러져 오고, 놓는 말은 커지며 나타난다. */
function demoScene({ b, w, move = null, mill = null, take = null }) {
  const board = POINTS.map((name) => (b.includes(name) ? 0 : w.includes(name) ? 1 : null));
  const to = move ? P(move.to) : null, from = move && move.from ? P(move.from) : null;
  if (to !== null) board[to] = null;                          // 옮겨 오는 말은 따로 그린다
  const last = { side: move ? move.side : 0, to: null, from, take: take ? P(take) : null, mills: mill ? [mill.map(P)] : [] };
  const v = { board, last };
  let html = boardHtml(v, { now: 0 });
  if (move) {
    const [x1, y1] = xy(to), [x0, y0] = from !== null ? xy(from) : [x1, y1];
    const cls = `nm-pt to ${mill && mill.includes(move.to) ? 'mill' : ''} ${from !== null ? 'demo-go' : 'demo-pop'}`;
    html = html.replace(/<\/div>$/, `<span class="${cls}" style="left:${x1}%;top:${y1}%;--x0:${x0}%;--y0:${y0}%;--xm:${(x0 + x1) / 2}%;--ym:${(y0 + y1) / 2}%;--x1:${x1}%;--y1:${y1}%"><i class="nm-p s${move.side}"></i></span></div>`);
  }
  return html;
}

export function rulesHtml() {
  const scenes = [
    { caption: '빈 점에 번갈아 하나씩 놓습니다. 각자 아홉 개.', html: demoScene({ b: ['A7', 'D6'], w: ['G7'], move: { side: 1, to: 'F4' } }) },
    { caption: '내 말 세 개가 한 줄이 되면 밀입니다.', html: demoScene({ b: ['A7', 'D7', 'D6'], w: ['G7', 'F4', 'B4'], move: { side: 0, to: 'D5' }, mill: ['D7', 'D6', 'D5'] }) },
    { caption: '밀을 만들면 상대 말 하나를 뗍니다(✕).', html: demoScene({ b: ['A7', 'D7', 'D6', 'D5'], w: ['G7', 'F4'], mill: ['D7', 'D6', 'D5'], take: 'B4' }) },
    { caption: '다 놓은 뒤에는 말 하나를 선을 따라 옆 빈 점으로 한 칸 옮깁니다.', html: demoScene({ b: ['D7', 'D6', 'D5', 'A1', 'B2'], w: ['G7', 'F4', 'G1', 'D3'], move: { side: 1, from: 'E4', to: 'E3' } }) },
    { caption: '내 말이 세 개만 남으면 어느 빈 점으로나 옮길 수 있습니다.', html: demoScene({ b: ['D7', 'A1'], w: ['G7', 'F4', 'E3', 'G1', 'D2', 'F6'], move: { side: 0, from: 'A4', to: 'E5' } }) },
    { caption: '상대 말이 두 개가 되거나 옮길 곳이 없으면 그 판을 이깁니다.', html: demoScene({ b: ['D7', 'E5'], w: ['G7', 'F4', 'E3', 'G1', 'F6'], move: { side: 1, from: 'D2', to: 'F2' }, mill: ['F2', 'F4', 'F6'], take: 'A1' }) },
  ];
  return demoHtml(scenes);
}
