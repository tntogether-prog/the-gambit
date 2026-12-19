// 컬러 링크 화면. 판의 표식과 남은 표식은 모두에게 보인다. 판의 아래쪽이 1행이다(매뉴얼의 공통 모눈).
// 폰에서 놓을 때는 글자를 고르고 빈칸을 눌러 미리 깔아 본 뒤 맨 아래 버튼으로 놓는다.
// 증명할 때는 글자를 고르고 그 표식에서부터 이웃 칸을 차례로 눌러 길을 그린다. 그린 칸을 다시 누르면 거기까지로 줄어든다.
// 판정은 한 번뿐이라 "다 그렸습니다"를 누른 뒤 한 번 더 확인한다. 판이 끝나면 그린 길을 공용 화면에 보여 준다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { N, MIN_LEN, LETTERS, cellName, cellOf, adjacent, tokensOf, whyText, checkProof, createState, applyAction, publicView } from './color-link.logic.js';

const nameOf = (v, side) => esc(v.names[v.pids[side]]);
// 글자마다 정해진 색(판이 바뀌어도 같다). 글자도 함께 적어 색을 구분하기 어려운 사람도 읽을 수 있게 한다.
export const COLOR = {
  A: '#e5484d', B: '#30a46c', C: '#3e63dd', D: '#f76b15', E: '#8e4ec6', F: '#05a2c2', G: '#d6409f',
  H: '#99d52a', I: '#ffb3c8', J: '#12a594', K: '#b4a0ff', L: '#a1724a', M: '#ffd60a', N: '#7a1f2b',
};
const DARK_TEXT = new Set(['H', 'I', 'K', 'M']);
const tokStyle = (l) => `style="--c:${COLOR[l]}"`;
const tokHtml = (l, cls = '') => `<span class="cl-t ${cls} ${DARK_TEXT.has(l) ? 'dk' : ''}" ${tokStyle(l)}>${l}</span>`;
const ctr = (i) => [i % N + 0.5, N - 1 - Math.floor(i / N) + 0.5];

/** 그린 길 그림(판 위에 겹친다). bad: 판정에 걸린 글자. cur: 폰에서 지금 그리는 글자. */
function pathsSvg(paths, { bad = null, cur = null } = {}) {
  if (!paths) return '';
  const lines = Object.entries(paths).filter(([, p]) => Array.isArray(p) && p.length).map(([l, p]) => {
    const pts = p.filter((c) => Number.isInteger(c) && c >= 0 && c < N * N).map((c) => ctr(c).join(',')).join(' ');
    const end = ctr(p[p.length - 1]);
    const cls = [l === bad ? 'bad' : '', l === cur ? 'cur' : ''].join(' ');
    const mark = l === bad ? `<polyline class="x" points="${pts}"/>` : '';         // 판정에 걸린 길: 빨간 점선을 겹친다
    return `<g class="${cls}" style="--c:${COLOR[l] || '#888'}"><polyline points="${pts}"/>${mark}${p.length > 1 ? `<circle cx="${end[0]}" cy="${end[1]}" r=".16"/>` : ''}</g>`;
  });
  return `<svg class="cl-paths" viewBox="0 0 ${N} ${N}" aria-hidden="true">${lines.join('')}</svg>`;
}

/**
 * 판. paths: 겹쳐 그릴 길. pend: 폰에서 미리 깐 표식 [[칸, 글자]]. ui: 칸마다 누를 때 보낼 것(칸 번호 → data-ui).
 * mark: 칸마다 덧붙일 class(칸 번호 → 'go' 등).
 */
function boardHtml(v, { paths = null, bad = null, cur = null, pend = [], ui = null, mark = null } = {}) {
  const lastSet = new Set(v.last && !paths ? v.last.cells.map(([c]) => c) : []);
  const pendMap = new Map(pend);
  const ends = new Set();                                              // 한쪽 끝만 나온 글자의 짝 칸(그린 길의 끝)
  if (paths) for (const [l, p] of Object.entries(paths)) if (Array.isArray(p) && p.length > 1 && v.board[p[p.length - 1]] !== l && v.board[p[0]] === l) ends.add(p[p.length - 1]);
  const cells = [];
  for (let y = N - 1; y >= 0; y--) {
    for (let x = 0; x < N; x++) {
      const i = y * N + x, l = v.board[i], pl = pendMap.get(i);
      const cls = ['cl-c'];
      if (lastSet.has(i)) cls.push('last');
      if (mark && mark[i]) cls.push(mark[i]);
      let inner = '';
      if (l) inner = tokHtml(l);
      else if (pl) { inner = tokHtml(pl, 'new'); cls.push('pend'); }
      else if (ends.has(i)) inner = '<span class="cl-pair"></span>';
      const label = `${cellName(i)}${l ? ` ${l}` : pl ? ` ${pl}(놓을 자리)` : ''}`;
      const u = ui && ui[i];
      cells.push(u ? `<button class="${cls.join(' ')}" data-cell="${cellName(i)}" data-ui='${attr(u)}' aria-label="${label}">${inner}</button>`
        : `<span class="${cls.join(' ')}" data-cell="${cellName(i)}" aria-label="${label}">${inner}</span>`);
    }
  }
  const rows = [7, 6, 5, 4, 3, 2, 1], cols = 'ABCDEFG'.split('');
  return `<div class="cl-wrap"><div class="cl-rows">${rows.map((r) => `<small>${r}</small>`).join('')}</div>
    <div class="cl-board"><div class="cl-grid">${cells.join('')}</div>${pathsSvg(paths, { bad, cur })}</div>
    <div class="cl-colnames">${cols.map((c) => `<small>${c}</small>`).join('')}</div></div>`;
}

/** 남은 표식: 글자마다 두 개 중 몇 개가 남았는지. */
function leftHtml(v) {
  return `<ul class="cl-left">${LETTERS.map((l) => `<li class="${v.left[l] ? '' : 'out'}" data-l="${l}">${tokHtml(l)}<b>${v.left[l]}</b></li>`).join('')}</ul>`;
}

function playersHtml(v, x) {
  return `<ul class="cl-players">${[0, 1].map((side) => {
    const tags = [];
    if (v.phase === 'play' && v.turn === side) tags.push('<span class="tag hot">차례</span>');
    if (v.phase === 'prove' && v.claim.prover === side) tags.push('<span class="tag hot">증명 중</span>');
    if (v.phase === 'prove' && v.claim.by === side && !v.claim.auto) tags.push('<span class="tag">불가능 선언</span>');
    if (v.phase === 'choose' && v.chooser === side) tags.push('<span class="tag hot">먼저/나중 고르는 중</span>');
    if (v.phase !== 'over' && v.phase !== 'choose' && v.first === side) tags.push('<span class="tag">선</span>');
    const cur = (v.phase === 'play' && v.turn === side) || (v.phase === 'prove' && v.claim.prover === side) || (v.phase === 'choose' && v.chooser === side);
    const me = v.pids[side] === x.me;
    return `<li class="${cur ? 'cur' : ''} ${me ? 'me' : ''}"><span class="who">${nameOf(v, side)}${me ? ' <span class="hint">(나)</span>' : ''}${tags.join('')}<b class="cl-score">${v.score[side]}점</b></span></li>`;
  }).join('')}</ul>`;
}

function lastText(v) {
  const L = v.last;
  if (!L) return '';
  return `방금 ${nameOf(v, L.side)} 님: ${L.cells.map(([c, l]) => `${l} → ${cellName(c)}`).join(', ')}`;
}

function roundsText(v) {
  if (!v.rounds.length) return '';
  return `<p class="hint cl-rounds">${v.rounds.map((r) => `${r.no}판 ${nameOf(v, r.winner)} 1점(${whyText(r.why)})`).join(' / ')}</p>`;
}

/** 판이 끝났을 때의 설명 한 줄. */
function resultText(v) {
  const r = v.rounds[v.rounds.length - 1];
  if (!r) return '';
  const p = v.proof;
  const got = `${nameOf(v, r.winner)} 님이 1점을 얻었습니다.`;
  if (r.why === 'timeout') return `${nameOf(v, 1 - r.winner)} 님이 3분 안에 놓지 못해 ${got}`;
  const start = r.auto ? `서로 다른 글자 두 개를 더 놓을 수 없어 ${nameOf(v, r.prover)} 님이 자동으로 증명` : `${nameOf(v, r.claimBy)} 님의 불가능 선언에 ${nameOf(v, r.prover)} 님이 증명`;
  if (r.why === 'proved') return `${start}했고, 모든 길이 맞아 ${got}`;
  if (r.why === 'late') return `${start}해야 했지만 5분 안에 판정을 받지 않아 ${got}`;
  return `${start}했지만 판정에 걸렸습니다: ${esc(p && p.why ? p.why : '길이 맞지 않습니다')}. ${got}`;
}

function statusText(v, x, short = false) {
  const t = timer(v.deadline, x.now, 'xl');
  if (v.phase === 'over') return `<span><b>${nameOf(v, v.winner)}</b> 님 승리 · ${v.score[v.winner]}:${v.score[1 - v.winner]}</span>`;
  if (v.phase === 'show') {
    const r = v.rounds[v.rounds.length - 1];
    return `<span>${r.no}판 <b>${nameOf(v, r.winner)}</b> 님 1점${short ? '' : `(${whyText(r.why)})`}</span>${t}`;
  }
  if (v.phase === 'choose') return `<span><b>${nameOf(v, v.chooser)}</b> 님이 ${short ? '먼저/나중을' : '다음 판을 먼저 할지 나중에 할지'} 고르는 중</span>${t}`;
  if (v.phase === 'prove') {
    if (short) return `<span>${v.pids[v.claim.prover] === x.me ? '<b>내가</b>' : `<b>${nameOf(v, v.claim.prover)}</b> 님이`} 증명하는 중</span>${t}`;
    const why = v.claim.auto ? '더 놓을 수 없음' : `<b>${nameOf(v, v.claim.by)}</b> 님의 불가능 선언`;
    return `<span>${why} · <b>${nameOf(v, v.claim.prover)}</b> 님이 모든 길을 그리는 중</span>${t}`;
  }
  const who = v.pids[v.turn] === x.me ? '<b>내</b>' : `<b>${nameOf(v, v.turn)}</b> 님`;
  const what = short ? '' : v.turnNo === 0 ? ' · 첫 수는 표식 한 개' : ' · 서로 다른 글자 두 개 또는 불가능 선언';
  return `<span>${who} 차례${what}</span>${t}`;
}

// 규칙 안내의 움직이는 예시. 한 판의 처음 두 차례와 불가능 선언, 증명을 규칙 파일로 그대로 진행한다.
// 참가자 이름이 글자(A·B)와 헷갈리지 않게 갑·을로 부른다. 틀린 길(5칸)은 판정 함수(checkProof)로 걸러지는 것을 보여 준다.
const DEMO_TURNS = [['a', [['B2', 'A']]], ['b', [['F2', 'A'], ['D4', 'B']]]];
const DEMO_SHORT = { A: ['B2', 'C2', 'D2', 'E2', 'F2'], B: ['D4', 'D5', 'D6', 'D7', 'E7', 'F7'] };
const DEMO_PROOF = { A: ['B2', 'B3', 'C3', 'D3', 'E3', 'F3', 'F2'], B: ['D4', 'D5', 'D6', 'D7', 'E7', 'F7'] };

function demoPlay() {
  const st = createState({ players: [{ id: 'a', name: '갑' }, { id: 'b', name: '을' }], seed: 1, now: 0 });
  Object.assign(st, { first: 0, turn: 0 });
  const act = (pid, a) => { const r = applyAction(st, pid, { ...a, s: st.seq }, { now: 0 }); if (!r.ok) throw new Error(`컬러 링크 예시: ${r.error}`); };
  const snap = () => JSON.parse(JSON.stringify(publicView(st)));
  const after = [];
  for (const [pid, tokens] of DEMO_TURNS) { act(pid, { t: 'place', tokens }); after.push(snap()); }
  act('a', { t: 'impossible' });
  const claim = snap();
  const cells = (paths) => Object.fromEntries(Object.entries(paths).map(([l, p]) => [l, p.map(cellOf)]));
  const short = checkProof(st.board, cells(DEMO_SHORT));
  act('b', { t: 'prove', paths: DEMO_PROOF });
  return { after, claim, short, end: snap(), cells };
}

export function rulesHtml() {
  const { after, claim, short, end, cells } = demoPlay();
  if (claim.phase !== 'prove' || claim.claim.prover !== 1 || short.ok || short.letter !== 'A' || !short.why.includes('짧습니다') || !end.proof.ok || end.rounds[0].winner !== 1 || end.score[1] !== 1) throw new Error('컬러 링크 예시: 결과가 어긋남');
  const n = 4, slot = 100 / n;
  const head = `<style>@keyframes cl-draw-${n}{0%,${(slot * 0.12).toFixed(3)}%{stroke-dashoffset:1}${(slot * 0.5).toFixed(3)}%,100%{stroke-dashoffset:0}}</style>`;
  /** 길을 한 칸씩 그려 나가게: 선의 길이를 1로 두고 지운 부분을 줄여 간다. */
  const drawn = (html) => html.replace(/<polyline points=/g, '<polyline pathLength="1" points=');
  const board = (v, opt = {}, cls = '') => `<div class="cl-demo ${cls}">${drawn(boardHtml(v, opt))}</div>`;
  const line = (html, k = '') => `<p class="cl-demo-line ${k}">${html}</p>`;
  const put = (v) => v.last.cells.map(([c, l]) => `${l} → ${cellName(c)}`).join(', ');
  const v1 = { ...after[0], last: null }, v2 = { ...after[1], last: null };
  return demoHtml([
    { caption: '판의 첫 수는 표식 한 개, 그 뒤로는 서로 다른 글자 두 개씩 놓습니다.',
      html: `<div class="demo-stack"><div class="demo-out">${board(v1)}</div><div class="demo-late">${board(v2)}</div></div>${line(`갑: ${put(after[0])}`, 'demo-in')}${line(`을: ${put(after[1])}`, 'demo-late')}` },
    { caption: '놓기 전에 "불가능"을 선언하면, 방금 놓은 사람이 모든 길을 그려 보입니다.',
      html: `${board(v2)}${line('갑: 불가능 선언!', 'demo-in strong')}${line('을이 5분 안에 모든 길을 그립니다', 'demo-late')}` },
    { caption: '길은 두 끝을 포함해 6칸 이상, 상하좌우로만 잇습니다. 5칸은 안 됩니다.',
      html: `${board(v2, { paths: { A: cells(DEMO_SHORT).A }, bad: 'A' }, 'draw')}${line(`✕ ${short.letter}의 길이 ${DEMO_SHORT.A.length}칸 · ${MIN_LEN}칸보다 짧음`, 'demo-after bad')}` },
    { caption: '한쪽만 나온 B는 빈칸을 짝으로 정해 잇습니다. 길끼리는 겹칠 수 없습니다.',
      html: `${board(v2, { paths: end.proof.paths }, 'draw')}${line('모든 길이 맞음 · 증명한 을 1점', 'demo-after strong')}${line('증명을 못 하면 선언한 사람이 1점', 'demo-after hint')}` },
  ], { sec: 4.5, title: '움직이는 예시 · 갑과 을의 한 판', head });
}

export function publicHtml(v, x) {
  const pills = `<span class="pill">${v.roundNo}판 · 먼저 ${v.need}점</span>`;
  const showing = v.phase === 'show' || (v.phase === 'over' && v.proof);
  const paths = showing && v.proof ? v.proof.paths : null;
  const last = lastText(v);
  const side = showing
    ? `<p class="cl-result">${resultText(v)}</p>`
    : `${last ? `<p class="cl-last">${last}</p>` : ''}<h4 class="cl-h">남은 표식</h4>${leftHtml(v)}`;
  const hint = v.phase === 'play' ? `<p class="hint">길은 같은 글자의 두 끝을 포함해 ${MIN_LEN}칸 이상, 상하좌우로만 잇고 다른 길·표식과 칸을 같이 쓰지 않습니다. 먼저 ${v.need}점이면 승리.</p>` : '';
  return `<header class="g-head"><h2>컬러 링크</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status cl-status">${statusText(v, x)}</p>
    <div class="g-cols cl-layout"><div class="cl-main">${boardHtml(v, { paths, bad: v.proof && !v.proof.ok ? v.proof.letter : null })}</div>
      <aside>${playersHtml(v, x)}${side}${roundsText(v)}${hint}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 증명 시작과 판 결과. */
export function announce(v) {
  const name = (side) => v.names[v.pids[side]];
  if (v.phase === 'prove') {
    const text = v.claim.auto
      ? `서로 다른 글자 두 개를 더 놓을 수 없습니다. ${name(v.claim.prover)} 님이 5분 안에 모든 길을 그려 보여야 합니다.`
      : `${name(v.claim.by)} 님이 불가능을 선언했습니다. ${name(v.claim.prover)} 님이 5분 안에 모든 길을 그려 보여야 합니다.`;
    return { key: `cl-c${v.roundNo}`, text };
  }
  if (v.phase === 'show') {
    const r = v.rounds[v.rounds.length - 1];
    return { key: `cl-r${r.no}`, text: `${r.no}판은 ${name(r.winner)} 님이 1점을 얻었습니다. ${whyText(r.why)}입니다.` };
  }
  return null;
}

export function forceInfo(v) {
  if (v.phase === 'play') return { label: '시간 초과로 처리 (차례인 사람이 이 판을 짐)', confirm: true };
  if (v.phase === 'prove') return { label: '증명 시간 초과로 처리 (선언한 사람 1점)', confirm: true };
  if (v.phase === 'choose') return { label: '시간 초과로 처리 (진 사람이 먼저)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 판' };
  return null;
}

export const localKey = (v) => `cl:${v.seq}`;

const isCell = (c) => Number.isInteger(c) && c >= 0 && c < N * N;
export function reduceLocal(local, msg) {
  if (msg.k === 'let' && LETTERS.includes(msg.l)) return { ...local, l: msg.l, ask: false };
  if (msg.k === 'pend' && Array.isArray(msg.t) && msg.t.length <= 2 && msg.t.every((x) => Array.isArray(x) && isCell(x[0]) && LETTERS.includes(x[1]))) return { ...local, t: msg.t, ask: false };
  if (msg.k === 'path' && LETTERS.includes(msg.l) && Array.isArray(msg.p) && msg.p.every(isCell)) return { ...local, l: msg.l, p: { ...(local.p || {}), [msg.l]: msg.p }, ask: false };
  if (msg.k === 'clr') return {};
  if (msg.k === 'ask') return { ...local, ask: !!msg.on };
  return local;
}

/** 폰: 내 차례에 놓기. */
function placeHtml(v, me, x, head, foot) {
  const want = v.turnNo === 0 ? 1 : 2;
  const pend = (Array.isArray(x.local.t) ? x.local.t : []).filter(([c, l]) => v.board[c] === null && v.left[l] > 0).slice(0, want);
  const sel = LETTERS.includes(x.local.l) && v.left[x.local.l] > 0 ? x.local.l : null;
  const ui = {};
  v.board.forEach((l, i) => {
    if (l !== null) return;
    const at = pend.findIndex(([c]) => c === i);
    if (at >= 0) { ui[i] = { k: 'pend', t: pend.filter((_, k) => k !== at) }; return; }   // 깐 표식을 다시 누르면 뺀다
    if (!sel) return;
    const others = pend.filter(([, l2]) => l2 !== sel);                // 같은 글자를 다른 칸에 누르면 옮긴다
    if (others.length < want) ui[i] = { k: 'pend', t: [...others, [i, sel]] };
    else if (want === 1) ui[i] = { k: 'pend', t: [[i, sel]] };
  });
  const letters = `<div class="cl-pick">${LETTERS.map((l) => `<button class="btn ${l === sel ? 'on' : ''}" data-l="${l}" ${v.left[l] ? '' : 'disabled'} data-ui='${attr({ k: 'let', l })}'>${tokHtml(l)}<small>${v.left[l]}</small></button>`).join('')}</div>`;
  const ready = pend.length === want && new Set(pend.map(([, l]) => l)).size === want;
  let hint;
  if (!sel && !pend.length) hint = want === 1 ? '첫 수: 글자 하나를 고르고 빈칸을 누르세요' : '서로 다른 글자 두 개: 글자를 고르고 빈칸을 누르세요';
  else if (!ready) hint = pend.length ? '하나 더: 다른 글자를 고르고 빈칸을 누르세요' : '빈칸을 누르세요. 깐 표식을 누르면 뺍니다';
  else hint = '아래 버튼으로 놓습니다(놓은 뒤에는 못 바꿈)';
  const send = { t: 'place', s: v.seq, tokens: pend.map(([c, l]) => [cellName(c), l]) };
  const label = ready ? `놓기: ${pend.map(([c, l]) => `${l} → ${cellName(c)}`).join(', ')}` : `${want === 1 ? '한 개' : '두 개'}를 고르세요`;
  const dis = x.busy ? 'disabled' : '';
  // 불가능 선언: 맨 위 오른쪽 버튼을 누르면 놓는 칸 대신 확인 칸이 나온다
  if (v.turnNo > 0 && x.local.ask) {
    return `${urgent(v.deadline)}${head}${boardHtml(v)}<div class="panel cl-ask"><p>불가능을 선언할까요? <b>${nameOf(v, 1 - me)}</b> 님이 5분 안에 모든 길을 그리면 상대가 1점, 못 그리면 내가 1점입니다.</p>
      <div class="cl-row"><button class="btn warn wide cl-claim" ${dis} data-send='${attr({ t: 'impossible', s: v.seq })}' data-clear="1">불가능 선언</button>
      <button class="btn" data-ui='${attr({ k: 'ask', on: false })}'>취소</button></div></div>${foot}`;
  }
  const top = v.turnNo === 0 ? head : `<div class="cl-top">${head}<button class="btn cl-ask-btn" data-ui='${attr({ k: 'ask', on: true })}'>불가능 선언…</button></div>`;
  return `${urgent(v.deadline)}${top}${boardHtml(v, { pend, ui })}${letters}<p class="hint center cl-hint">${hint}</p>
    <div class="cl-row"><button class="btn primary wide cl-go" ${ready && !x.busy ? '' : 'disabled'} data-send='${attr(send)}' data-clear="1">${label}</button>
    <button class="btn" ${pend.length || sel ? '' : 'disabled'} data-ui='${attr({ k: 'clr' })}'>다시 고르기</button></div>${foot}`;
}

/** 길 하나의 상태: 'fin'(판정 조건을 갖춘 듯함), 'open'(끝에 닿지 않음), 'short'(6칸보다 짧음). 판정은 서버가 한 번만 한다. */
function pathState(v, tok, l, p) {
  const [a, b] = tok[l];
  if (!p || p.length < 2) return 'open';   // class 이름으로도 쓴다: fin(이어짐) · open · short
  const end = p[p.length - 1];
  if (b !== undefined ? end !== (p[0] === a ? b : a) : v.board[end] !== null) return 'open';
  return p.length >= MIN_LEN ? 'fin' : 'short';
}

/** 폰: 증명. 글자를 고르고 그 표식에서부터 칸을 이어 누른다. */
function proveHtml(v, x, head, foot) {
  const tok = tokensOf(v.board);
  const need = Object.keys(tok).sort();
  const raw = x.local.p && typeof x.local.p === 'object' ? x.local.p : {};
  const paths = {};
  for (const l of need) if (Array.isArray(raw[l]) && raw[l].length && raw[l][0] === tok[l][0]) paths[l] = raw[l];
  const sel = need.includes(x.local.l) ? x.local.l : null;
  const usedBy = new Map();
  for (const [l, p] of Object.entries(paths)) for (const c of p) usedBy.set(c, l);
  const ui = {}, mark = {};
  // 표식이나 다른 글자의 길을 누르면 그 글자로 바꾼다
  v.board.forEach((l, i) => { if (l) ui[i] = { k: 'path', l, p: paths[l] || [tok[l][0]] }; });
  for (const [l, p] of Object.entries(paths)) for (const c of p) if (l !== sel) ui[c] = { k: 'path', l, p };
  if (sel) {
    const p = paths[sel] || [tok[sel][0]];
    const [a, b] = tok[sel];
    const end = p[p.length - 1];
    const closed = b !== undefined && p.length > 1 && end === b;
    p.forEach((c, k) => { ui[c] = { k: 'path', l: sel, p: k === p.length - 1 ? p.slice(0, Math.max(1, k)) : p.slice(0, k + 1) }; mark[c] = 'on'; });
    if (!closed) {
      for (let i = 0; i < N * N; i++) {
        if (!adjacent(end, i)) continue;
        if ((v.board[i] === null && !usedBy.has(i)) || (b !== undefined && i === b)) { ui[i] = { k: 'path', l: sel, p: [...p, i] }; mark[i] = 'go'; }
      }
    }
    mark[a] = 'on';
  }
  const states = Object.fromEntries(need.map((l) => [l, pathState(v, tok, l, paths[l])]));
  const done = need.filter((l) => states[l] === 'fin').length;
  const chips = `<div class="cl-pick prove">${need.map((l) => {
    const n = paths[l] ? paths[l].length : 1;
    const st = states[l];
    return `<button class="btn ${l === sel ? 'on' : ''} ${st}" data-l="${l}" data-ui='${attr({ k: 'path', l, p: paths[l] || [tok[l][0]] })}'>${tokHtml(l)}<small>${st === 'fin' ? '✓' : `${n}칸`}</small></button>`;
  }).join('')}</div>`;
  let hint;
  if (!sel) hint = '글자를 고르세요. 그 표식에서부터 이웃 칸(초록 점)을 차례로 눌러 길을 그립니다';
  else {
    const st = states[sel], n = (paths[sel] || [1]).length;
    const one = tok[sel].length === 1;
    if (st === 'fin') hint = `${sel} ${n}칸 이어짐. 그린 칸을 누르면 거기까지로 줄어듭니다`;
    else if (st === 'short') hint = `${sel} ${n}칸: ${MIN_LEN}칸보다 짧습니다`;
    else hint = one ? `${sel}는 하나뿐이라 끝나는 빈칸이 짝이 됩니다. ${MIN_LEN}칸 이상 그리세요 (지금 ${n}칸)` : `${sel}의 다른 끝(${cellName(tok[sel][1])})까지 이어 그리세요 (지금 ${n}칸)`;
  }
  const send = { t: 'prove', s: v.seq, paths: Object.fromEntries(Object.entries(paths).map(([l, p]) => [l, p.map(cellName)])) };
  const ask = x.local.ask
    ? `<div class="panel cl-ask"><p>판정은 한 번뿐입니다. 하나라도 틀리면 상대가 1점.</p>
        <div class="cl-row"><button class="btn primary wide cl-prove" ${x.busy ? 'disabled' : ''} data-send='${attr(send)}' data-clear="1">판정 받기 (${done}/${need.length}글자 이어짐)</button>
        <button class="btn" data-ui='${attr({ k: 'ask', on: false })}'>더 그리기</button></div></div>`
    : `<div class="cl-row"><button class="btn primary wide cl-done" data-ui='${attr({ k: 'ask', on: true })}'>다 그렸습니다 (${done}/${need.length})</button>
        <button class="btn" ${Object.keys(paths).length ? '' : 'disabled'} data-ui='${attr({ k: 'clr' })}'>모두 지우기</button></div>`;
  return `${urgent(v.deadline)}${head}${boardHtml(v, { paths, cur: sel, ui: x.local.ask ? null : ui, mark: x.local.ask ? null : mark })}${x.local.ask ? '' : `${chips}<p class="hint center cl-hint">${hint}</p>`}${ask}
    <p class="hint center">판에 나온 글자 ${need.length}종의 길을 모두 그려야 합니다. 판에 없는 글자는 그리지 않습니다.</p>${foot}`;
}

export function phoneHtml(v, pv, x) {
  const me = pv.side;
  const head = `<p class="status cl-status">${statusText(v, x, true)}</p>`;
  const last = lastText(v);
  const foot = `${playersHtml(v, x)}${roundsText(v)}`;
  if (me !== null && v.phase === 'play' && v.turn === me) return placeHtml(v, me, x, head, `${last ? `<p class="cl-last">${last}</p>` : ''}${foot}`);
  if (me !== null && v.phase === 'prove' && v.claim.prover === me) return proveHtml(v, x, head, foot);
  if (me !== null && v.phase === 'choose' && v.chooser === me) {
    const dis = x.busy ? 'disabled' : '';
    return `${urgent(v.deadline)}${head}<div class="panel center cl-choose"><p>다음 판을 먼저 할까요, 나중에 할까요?</p>
      <div class="cl-row two"><button class="btn primary cl-first" ${dis} data-send='${attr({ t: 'choose', s: v.seq, first: true })}'>먼저 두기</button>
      <button class="btn primary cl-second" ${dis} data-send='${attr({ t: 'choose', s: v.seq, first: false })}'>나중에 두기</button></div>
      <p class="hint">30초 안에 고르지 않으면 내가 먼저 둡니다. 판은 빈 판으로 다시 시작합니다.</p></div>${foot}`;
  }
  const showing = v.phase === 'show' || (v.phase === 'over' && v.proof);
  const paths = showing && v.proof ? v.proof.paths : null;
  let wait = '';
  if (v.phase === 'prove') wait = `<div class="panel center"><p>${me === v.claim.by ? '상대가 모든 길을 그리는 중입니다. 못 그리면 내가 1점입니다' : '증명을 기다리는 중입니다'}</p></div>`;
  if (showing) wait = `<p class="cl-result">${resultText(v)}</p>`;
  if (v.phase === 'choose') wait = '<div class="panel center"><p>상대가 다음 판을 먼저 할지 나중에 할지 고르는 중입니다</p></div>';
  return `${head}${boardHtml(v, { paths, bad: v.proof && !v.proof.ok ? v.proof.letter : null })}${wait}${!showing && last ? `<p class="cl-last">${last}</p>` : ''}${foot}`;
}
