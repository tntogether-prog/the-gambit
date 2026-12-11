// 모노레일 화면. 놓인 타일은 모두에게 보인다. 판은 놓인 타일을 둘러싼 만큼에 한 칸씩 여유를 두고 그린다.
// 폰에서는 모양을 고르고 빈칸을 눌러 놓을 타일을 미리 깔아 본 뒤 "놓기"로 보낸다. 미리 깐 것은 보내기 전까지 내 폰에만 있다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { key, SHAPES, exitsOf, dirsOf, checkTiles, reasonOf, startTiles, loopCheck, solve } from './monorail.logic.js';

const nameOf = (v, side) => esc(v.names[v.pids[side]]);
const MID = { 1: '5 0', 2: '10 5', 4: '5 10', 8: '0 5' };
const SHAPE_NAME = { H: '가로 곧은 길', V: '세로 곧은 길', NE: '위·오른쪽 굽이', ES: '오른쪽·아래 굽이', SW: '아래·왼쪽 굽이', WN: '왼쪽·위 굽이' };

/** 타일 그림 하나. 출구 두 곳의 가운데를 잇는 길이다(곧은 길이든 굽이든 같은 식으로 그린다). */
export function tileSvg(s) {
  const [a, b] = dirsOf(exitsOf(s));
  const d = `M${MID[a]}Q5 5 ${MID[b]}`;
  const stn = s === 'A' || s === 'B' ? '<rect class="stn" x="2.2" y="2.9" width="5.6" height="4.2" rx="0.8"/><text x="5" y="6.25">역</text>' : '';
  return `<svg class="mr-t" viewBox="0 0 10 10" aria-hidden="true"><path class="bed" d="${d}"/><path class="rail" d="${d}"/>${stn}</svg>`;
}

/**
 * 판. extra: 놓인 타일 위에 더해 그릴 것 { tiles: [[x, y, s]], cls: 'new'|'proof'|'bad' }.
 * edit: 폰에서 누를 수 있게 할 때 true(빈칸과 미리 깐 칸이 버튼이 된다).
 * box: 그릴 칸의 범위 { x0, x1, y0, y1 }(규칙 안내 예시에서 장면마다 판 크기가 같게). 없으면 타일에 맞춘다.
 */
function boardHtml(v, { extra = null, edit = false, box = null } = {}) {
  const placed = new Map(v.tiles.map((t) => [key(t.x, t.y), t]));
  const more = new Map((extra ? extra.tiles : []).map(([x, y, s]) => [key(x, y), s]));
  const lastSet = new Set(v.last ? v.last.tiles.map(([x, y]) => key(x, y)) : []);
  const xs = [...v.tiles.map((t) => t.x), ...(extra ? extra.tiles.map((t) => t[0]) : [])];
  const ys = [...v.tiles.map((t) => t.y), ...(extra ? extra.tiles.map((t) => t[1]) : [])];
  const { x0, x1, y0, y1 } = box || { x0: Math.min(...xs) - 1, x1: Math.max(...xs) + 1, y0: Math.min(...ys) - 1, y1: Math.max(...ys) + 1 };
  const cells = [];
  for (let y = y0; y <= y1; y++) {
    for (let x = x0; x <= x1; x++) {
      const k = key(x, y), t = placed.get(k), s = more.get(k);
      if (t) {
        const cls = ['mr-c', 'on', t.by === null ? 'st' : `o${t.by}`];
        if (lastSet.has(k)) cls.push('last');
        cells.push(`<span class="${cls.join(' ')}" data-x="${x}" data-y="${y}">${tileSvg(t.s)}</span>`);
      } else if (s) {
        const inner = tileSvg(s);
        cells.push(edit ? `<button class="mr-c on ${extra.cls}" data-x="${x}" data-y="${y}" data-ui='${attr({ k: 'cell', x, y })}' aria-label="${SHAPE_NAME[s]} 빼거나 바꾸기">${inner}</button>`
          : `<span class="mr-c on ${extra.cls}" data-x="${x}" data-y="${y}">${inner}</span>`);
      } else {
        cells.push(edit ? `<button class="mr-c can" data-x="${x}" data-y="${y}" data-ui='${attr({ k: 'cell', x, y })}' aria-label="빈칸"></button>` : `<span class="mr-c" data-x="${x}" data-y="${y}"></span>`);
      }
    }
  }
  return `<div class="mr-wrap"><div class="mr-board" style="--cols:${x1 - x0 + 1};--rows:${y1 - y0 + 1}">${cells.join('')}</div></div>`;
}

/** 두 사람과 놓은 장수. */
function playersHtml(v, x) {
  const count = [0, 1].map((side) => v.tiles.filter((t) => t.by === side).length);
  return `<ul class="mr-players">${[0, 1].map((side) => {
    const tags = [];
    if (v.phase === 'play' && v.cur === side) tags.push('<span class="tag hot">차례</span>');
    if (v.phase === 'prove' && v.claim.prover === side) tags.push('<span class="tag hot">증명 중</span>');
    if (v.phase !== 'over' && v.first === side) tags.push('<span class="tag">선</span>');
    return `<li class="${v.cur === side ? 'cur' : ''} ${v.pids[side] === x.me ? 'me' : ''}">
      <span class="who"><i class="mr-dot o${side}"></i>${nameOf(v, side)}${v.pids[side] === x.me ? ' <span class="hint">(나)</span>' : ''}${tags.join('')}</span>
      <span class="mr-count">놓은 철로 <b>${count[side]}</b>장</span></li>`;
  }).join('')}</ul>`;
}

const leftText = (v) => `남은 철로 ${v.left} / ${v.rails}장`;

function lastText(v) {
  if (v.phase === 'over' && v.proof) {
    const p = v.proof;
    if (p.why === 'time') return '증명할 타일을 내지 못하고 시간이 끝났습니다.';
    return p.ok ? `남은 철로 ${p.tiles.length}장을 놓아 고리를 완성했습니다.` : `낸 타일 ${p.tiles.length}장(빨간 점선)으로는 ${p.why === 'split' ? '떨어진 고리가 남습니다' : '끊긴 곳이 남습니다'}. 판정에 쓴 타일은 판에 더하지 않습니다.`;
  }
  if (!v.last) return '아직 놓은 철로가 없습니다.';
  return `방금: <b>${nameOf(v, v.last.by)}</b> 님이 ${v.last.tiles.length}장을 놓았습니다(테두리 표시).`;
}

function statusText(v, x, short = false) {
  if (v.phase === 'over') return `<span><b>${nameOf(v, v.winner)}</b> 님 승리 · ${esc(reasonOf(v))}</span>`;
  if (v.phase === 'prove') {
    const me = v.pids[v.claim.prover] === x.me;
    const who = me ? '<b>내가</b>' : `<b>${nameOf(v, v.claim.prover)}</b> 님이`;
    return `<span><b>${nameOf(v, v.claim.by)}</b> 님의 불가능 선언 · ${who} 남은 ${v.left}장으로 고리를 완성해 보이는 중</span>${timer(v.deadline, x.now, 'xl')}`;
  }
  const who = v.pids[v.cur] === x.me ? '<b>내</b>' : `<b>${nameOf(v, v.cur)}</b> 님`;
  return `<span>${who} 차례${short ? '' : ' · 1~3장 놓기 또는 불가능 선언'}</span>${timer(v.deadline, x.now, 'xl')}`;
}

/** 규칙 안내 화면에 붙는 예시: 가장 작은 고리(역 2칸 + 철로 6장). */
// ── 규칙 안내의 움직이는 예시 ──
// 두 판을 보여 준다. 앞의 세 장면은 고리를 완성해 이기는 판, 뒤의 두 장면은 길을 막고 불가능을 선언하는 판.
// 놓는 수마다 규칙 파일(checkTiles)로 확인하고, 완성과 불가능도 규칙 파일(loopCheck, solve)로 확인한 것만 그린다.
const DEMO = { names: ['노랑', '파랑'], rails: 16, box: { x0: -2, x1: 3, y0: -1, y1: 2 } };
/** tiles에 by가 adds([x, y, 모양]…)를 놓은 장면. 새 타일은 커지며 나타난다. */
function demoPlace(tiles, by, adds) {
  const used = tiles.filter((t) => t.by !== null).length;
  const err = checkTiles(tiles, adds, DEMO.rails - used);
  if (err) throw new Error(`모노레일 예시: ${err}`);
  const next = [...tiles, ...adds.map(([x, y, s]) => ({ x, y, s, by }))];
  const html = boardHtml({ tiles: next, last: { tiles: adds } }, { box: DEMO.box }).replace(/class="mr-c on (o\d) last"/g, 'class="mr-c on $1 last demo-in"');
  return { tiles: next, html };
}
const demoTag = (text, cls) => `<b class="mr-demo-tag ${cls}">${esc(text)}</b>`;
const withTag = (html, tag) => html.replace(/<\/div><\/div>$/, `${tag}</div></div>`);

export function rulesHtml() {
  const [Y, B] = [0, 1];
  const s1 = demoPlace(startTiles(), Y, [[-1, 0, 'ES'], [-1, 1, 'NE']]);
  const s2 = demoPlace(s1.tiles, B, [[0, 1, 'H'], [1, 1, 'H']]);
  const s3 = demoPlace(s2.tiles, Y, [[2, 0, 'SW'], [2, 1, 'WN']]);
  if (loopCheck(s2.tiles).ok || !loopCheck(s3.tiles).ok) throw new Error('모노레일 예시: 완성 판정이 어긋남');
  const s4 = demoPlace(s1.tiles, B, [[2, 0, 'V']]);
  if (solve(s4.tiles, DEMO.rails - 3) !== null) throw new Error('모노레일 예시: 막힌 판이 아님');
  const s5 = boardHtml({ tiles: s4.tiles, last: null }, { box: DEMO.box }).replace('class="mr-c on o1"', 'class="mr-c on o1 bad"');
  return demoHtml([
    { caption: '차례마다 1~3장을 놓인 타일에 변이 닿게, 빈틈 없이 한 줄로 놓습니다.', html: s1.html },
    { caption: '곧은 길이나 굽은 길을 아무 방향으로나 놓을 수 있습니다.', html: s2.html },
    { caption: '두 역과 모든 타일이 고리 하나로 이어지면 놓은 사람이 바로 이깁니다.', html: withTag(s3.html, demoTag('고리 완성 · 노랑 승리', 'demo-after')) },
    { caption: '다른 판입니다. 길이 이어지지 않게 놓아도 됩니다(역 오른쪽이 막힘).', html: s4.html },
    { caption: '"불가능"을 선언하면 상대가 고리를 완성해 보여야 하고, 못 하면 선언한 쪽이 이깁니다.', html: withTag(s5, demoTag('노랑: 불가능 선언', 'demo-pop')) },
  ], { sec: 3.2, title: '움직이는 예시 · 노랑과 파랑이 번갈아 놓음' });
}

export function publicHtml(v, x) {
  const pills = `<span class="pill">${leftText(v)}</span>`;
  const extra = v.phase === 'over' && v.proof && !v.proof.ok && v.proof.tiles.length ? { tiles: v.proof.tiles, cls: 'bad' } : null;
  return `<header class="g-head"><h2>모노레일</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status mr-status">${statusText(v, x)}</p>
    <div class="g-cols mr-cols"><div class="mr-main">${boardHtml(v, { extra })}</div>
      <aside>${playersHtml(v, x)}<p class="mr-last">${lastText(v)}</p>
        <p class="hint">두 역(초록)과 놓인 철로가 모두 고리 하나로 이어지면 완성입니다. 놓을 때 길끼리 바로 이어질 필요는 없습니다.</p></aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 불가능 선언. */
export function announce(v) {
  if (v.phase !== 'prove') return null;
  return { key: `mr-c${v.n}`, text: `${v.names[v.pids[v.claim.by]]} 님이 불가능을 선언했습니다. ${v.names[v.pids[v.claim.prover]]} 님이 5분 안에 남은 타일로 고리를 완성해 보여야 합니다.` };
}

export function forceInfo(v) {
  if (v.phase === 'play') return { label: '시간 초과로 처리 (차례인 사람이 짐)', confirm: true };
  if (v.phase === 'prove') return { label: '증명 시간 초과로 처리 (선언한 사람이 이김)', confirm: true };
  return null;
}

export const localKey = (v) => `mr:${v.n}:${v.phase}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'shape' && SHAPES[msg.s]) return { ...local, s: msg.s };
  if (msg.k === 'cell' && Number.isInteger(msg.x) && Number.isInteger(msg.y)) {
    const add = { ...(local.add || {}) }, k = key(msg.x, msg.y), s = SHAPES[local.s] ? local.s : 'H';
    if (add[k] === s) delete add[k]; else add[k] = s;                 // 같은 모양으로 다시 누르면 빼고, 다른 모양이면 바꾼다
    return { ...local, add, ask: false };
  }
  if (msg.k === 'clr') return { ...local, add: {}, ask: false };
  if (msg.k === 'ask') return { ...local, ask: !!msg.on };
  return local;
}

/** 미리 깐 타일 목록(위에서 아래, 왼쪽에서 오른쪽 순서). */
function addsOf(local) {
  return Object.entries(local.add || {}).map(([k, s]) => { const [x, y] = k.split(',').map(Number); return [x, y, s]; })
    .sort((a, b) => a[1] - b[1] || a[0] - b[0]);
}

export function phoneHtml(v, pv, x) {
  const me = pv.side;
  const head = `<p class="status mr-status">${statusText(v, x, true)}</p>`;
  const foot = `${playersHtml(v, x)}<p class="hint center">${leftText(v)}</p>`;
  const proving = v.phase === 'prove' && me !== null && v.claim.prover === me;
  const playing = v.phase === 'play' && me !== null && v.cur === me;
  if (!proving && !playing) {
    const extra = v.phase === 'over' && v.proof && !v.proof.ok && v.proof.tiles.length ? { tiles: v.proof.tiles, cls: 'bad' } : null;
    const wait = v.phase === 'prove' ? `<div class="panel center"><p>${me === v.claim.by ? '상대가 고리를 완성해 보이는 중입니다. 완성하지 못하면 내가 이깁니다' : '불가능 선언 뒤 증명을 기다리는 중입니다'}</p></div>` : '';
    return `${head}${boardHtml(v, { extra })}${wait}<p class="hint center mr-last">${lastText(v)}</p>${foot}`;
  }
  const shape = SHAPES[x.local.s] ? x.local.s : 'H';
  const adds = addsOf(x.local);
  const err = checkTiles(v.tiles, adds, v.left, !proving);
  const pick = `<div class="mr-shapes">${Object.keys(SHAPES).map((s) => `<button class="btn ${s === shape ? 'on' : ''}" data-ui='${attr({ k: 'shape', s })}' data-shape="${s}" aria-label="${SHAPE_NAME[s]}">${tileSvg(s)}</button>`).join('')}</div>`;
  const board = boardHtml(v, { extra: { tiles: adds, cls: 'new' }, edit: true });
  const clear = `<button class="btn" ${adds.length ? '' : 'disabled'} data-ui='${attr({ k: 'clr' })}'>모두 빼기</button>`;
  const dis = x.busy ? 'disabled' : '';

  if (proving) {                                                       // 불가능 선언을 받았다: 남은 타일로 고리를 완성해 보인다(장수·한 줄 제한 없음)
    const hint = err || `${adds.length}장을 깔았습니다. 다 깔았으면 판정을 받으세요.`;
    const ask = x.local.ask && !err
      ? `<div class="panel mr-ask"><p>판정은 한 번뿐입니다. 고리가 아니면 내가 집니다.</p>
          <div class="mr-row"><button class="btn primary wide mr-prove" ${dis} data-send='${attr({ t: 'prove', n: v.n, tiles: adds })}' data-clear="1">판정 받기 (${adds.length}장)</button>
          <button class="btn" data-ui='${attr({ k: 'ask', on: false })}'>더 고치기</button></div></div>`
      : `<div class="mr-row"><button class="btn primary wide mr-go" ${err ? 'disabled' : ''} data-ui='${attr({ k: 'ask', on: true })}'>다 깔았습니다 (${adds.length}장)</button>${clear}</div>`;
    return `${urgent(v.deadline)}${head}${board}${pick}<p class="hint center mr-hint">모양을 고르고 칸을 누르세요. ${esc(hint)}</p>${ask}
      <p class="hint center">남은 ${v.left}장 안에서 몇 장이든, 어디든 놓을 수 있습니다. 놓여 있던 타일은 그대로입니다.</p>${foot}`;
  }

  // 내 차례: 1~3장을 한 줄로 깔고 놓기, 또는 불가능 선언
  const hint = adds.length ? (err || '아래 버튼을 누르면 놓습니다') : '모양을 고르고 빈칸을 누르세요. 깐 칸을 다시 누르면 뺍니다';
  const send = { t: 'place', n: v.n, tiles: adds };
  const canClaim = v.n >= 1;
  const claim = !canClaim ? '' : x.local.ask
    ? `<div class="panel mr-ask"><p>불가능을 선언할까요? <b>${nameOf(v, 1 - me)}</b> 님이 남은 ${v.left}장으로 5분 안에 고리를 완성해 보이면 내가 집니다.</p>
        <div class="mr-row"><button class="btn warn wide mr-claim" ${dis} data-send='${attr({ t: 'impossible', n: v.n })}' data-clear="1">불가능 선언</button>
        <button class="btn" data-ui='${attr({ k: 'ask', on: false })}'>취소</button></div></div>`
    : `<button class="btn wide mr-ask-btn" data-ui='${attr({ k: 'ask', on: true })}'>불가능 선언…</button>`;
  return `${urgent(v.deadline)}${head}${board}${pick}<p class="hint center mr-hint">${esc(hint)}</p>
    <div class="mr-row"><button class="btn primary wide mr-go" ${err || x.busy ? 'disabled' : ''} data-send='${attr(send)}' data-clear="1">${adds.length ? `${adds.length}장 놓기` : '놓을 칸을 고르세요'}</button>${clear}</div>
    ${claim}<p class="hint center mr-last">${lastText(v)}</p>${foot}`;
}
