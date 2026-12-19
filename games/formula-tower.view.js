// 수식의 탑 화면. 숨기는 정보가 없어 공용 화면과 폰이 같은 탑을 본다.
// 고르는 동안에는 탑의 값을 계산해 보여 주지 않는다(값을 찾는 것이 게임이다). 문제가 끝나면 목표 탑과 앱이 문제를 낼 때 둔 수순을 공개한다.

import { esc, attr, timer, urgent, demoHtml as motionHtml } from '../ui/dom.js';
import { BASES, FIRST, blockText, valueOf, hitOf, moveError, moved, moveText, createState, applyAction, publicView } from './formula-tower.logic.js';

const nameOf = (v, id) => esc((v.players.find((p) => p.id === id) || {}).name || '');
const isNum = (b) => /^\d+$/.test(b);
const low = (v) => (v.bids.length ? v.bids[v.bids.length - 1].n : null);
const targetText = (t) => `값 <b>${t.value}</b> · <b>${t.height}</b>층`;
/** 2, +3, ×2 → "2 + 3 × 2"처럼 계산식으로. */
const formula = (tower) => tower.map((b, i) => (i === 0 ? b : `${blockText(b)[0]} ${b.slice(1)}`)).join(' ');

/** 블록 하나. pick이면 눌러서 "여기부터 위를 한 묶음으로" 고른다. */
function blockHtml(b, cls, pick) {
  const c = `ft-b ${isNum(b) ? 'num' : 'op'} ${cls}`;
  return pick ? `<button class="${c}" data-ui='${attr(pick)}'>${blockText(b)}</button>` : `<i class="${c}">${blockText(b)}</i>`;
}

/**
 * 받침 네 개의 탑. 맨 위 블록이 위에 온다.
 * opt.pick: 폰에서 블록을 눌러 고를 수 있게. opt.sel: { from, k, to } 고른 묶음과 놓을 받침. opt.hit: 목표를 맞춘 탑 번호.
 */
function towersHtml(towers, opt = {}) {
  const rows = Math.max(5, ...towers.map((t) => t.length));
  const sel = opt.sel || {};
  const tower = (t, i) => {
    const blocks = t.map((b, j) => {
      const on = sel.from === i && j < sel.k;
      return blockHtml(b, on ? 'sel' : '', opt.pick ? { k: 'grab', from: i, cnt: j + 1 } : null);
    }).join('');
    const cls = [opt.hit === i ? 'hit' : '', sel.to === i && sel.from !== undefined ? 'to' : '', sel.from === i ? 'from' : ''].join(' ');
    return `<div class="ft-tower ${cls}"><div class="ft-stack">${blocks || '<span class="ft-empty">빈 받침</span>'}</div><b class="ft-base">${BASES[i]}</b></div>`;
  };
  return `<div class="ft-towers" style="--rows:${rows}">${towers.map(tower).join('')}</div>`;
}

/** 점수판. row면 가로로 한 줄(공용 화면에서 탑 위에). */
function scoresHtml(v, x, row = false) {
  const over = v.phase === 'over';
  const line = (p) => {
    const bid = v.bids.find((b) => b.by === p.id);
    const first = v.bids[0] && v.bids[0].by === p.id;
    let what = '';
    if (over) what = p.id === v.winner ? `<span class="tag ok">${v.players.length < 3 ? '승리' : '1위'}</span>` : p.id === v.out ? '<span class="tag bad">탈락</span>' : v.players.length >= 3 ? '<span class="tag ok">생존</span>' : '';
    else if (!v.askers.includes(p.id)) what = '<span class="tag quiet">지켜봄</span>';
    else if (bid) what = `<span class="tag ${v.demo && v.demo.by === p.id ? 'hot' : ''}">${first ? '먼저' : '낮춰'} ${bid.n}번</span>`;
    else if (v.passed.includes(p.id)) what = '<span class="tag quiet">안 부름</span>';
    return `<li class="${p.id === x.me ? 'me' : ''}"><span class="who">${nameOf(v, p.id)}</span>${what}<b class="ft-score">${p.score}</b></li>`;
  };
  return `<ol class="ft-scores ${row ? 'row' : ''}">${v.players.map(line).join('')}</ol>`;
}

/** 방금 끝난 문제를 글로. */
function lastText(v) {
  const w = v.last;
  if (!w) return '';
  const who = w.by ? `<b>${nameOf(v, w.by)}</b> 님` : '';
  const pts = w.extra ? '' : w.delta > 0 ? ` <b class="ft-up">+${w.delta}점</b>` : w.delta < 0 ? ` <b class="ft-down">−${-w.delta}점</b>` : '';
  if (w.why === 'none') return '아무도 부르지 않아 0점으로 넘어갑니다.';
  if (w.why === 'ok') return `${who}이 ${w.n}번에 목표 탑을 만들었습니다.${pts}${w.extra ? ' 추가 문제 성공.' : ''}`;
  if (w.why === 'wrong') return `${who}이 ${w.n}번을 다 옮겼지만 목표 탑이 없습니다.${pts}`;
  if (w.why === 'quit') return `${who}이 ${w.done}/${w.n}번 옮기고 그만뒀습니다.${pts}`;
  return `${who}이 시간 안에 다 옮기지 못했습니다(${w.done}/${w.n}번).${pts}`;
}

function overText(v) {
  const name = (id) => `<b>${nameOf(v, id)}</b>`;
  if (v.players.length < 3) return `${name(v.winner)} 님 승리 · ${v.how === 'cap' ? `${v.maxProblems}문제까지 ${v.goal}점이 없어 점수로 정했습니다${v.lot ? '(같은 점수라 추첨)' : ''}` : `${v.goal}점을 먼저 냈습니다`}`;
  const why = v.how === 'extra' ? ' · 꼴찌 둘의 추가 문제에서 먼저 성공하지 못했습니다'
    : v.how === 'extra-lot' ? ` · 추가 문제 ${v.extra.n}개가 모두 실패해 추첨했습니다`
      : v.how === 'cap' ? ` · ${v.maxProblems}문제까지 ${v.goal}점이 없어 점수로 정했습니다${v.lot ? '(같은 점수라 추첨)' : ''}` : '';
  return `${name(v.winner)} 님 1위(피스 3개) · ${name(v.out)} 님 탈락${why}`;
}

function statusText(v, x) {
  if (v.phase === 'over') return `<span>${overText(v)}</span>`;
  if (v.phase === 'show') return `<span>${lastText(v)}</span>`;
  const t = timer(v.deadline, x.now, 'xl');
  if (v.phase === 'bid') return `<span>몇 번에 만들 수 있는지 가장 먼저 부르세요${v.extra ? ` · 추가 문제는 ${v.extra.ids.map((id) => nameOf(v, id)).join(', ')} 님만` : ''}</span>${t}`;
  if (v.phase === 'under') return `<span><b>${nameOf(v, v.bids[0].by)}</b> 님이 ${v.bids[0].n}번을 불렀습니다 · ${v.bids.length > 1 ? `지금 가장 적은 것은 <b>${nameOf(v, v.bids[v.bids.length - 1].by)}</b> 님의 ${low(v)}번 · ` : ''}다른 사람은 한 번씩 더 적게 부를 수 있습니다</span>${t}`;
  const d = v.demo;
  if (d.by === x.me) return `<span><b>내</b>가 ${d.n}번에 보여 줄 차례 · <b>${d.moves.length}</b> / ${d.n}번 옮김</span>${t}`;
  return `<span><b>${nameOf(v, d.by)}</b> 님이 ${d.n}번에 보여 주는 중 · <b>${d.moves.length}</b> / ${d.n}번 옮김</span>${t}`;
}

/** 옮긴 수와 끝난 뒤의 풀이(부른 횟수는 점수판에 붙는다). max를 주면 옮긴 수는 마지막 max줄만 보여 준다(공용 화면에서 아래로 넘치지 않게). */
function logHtml(v, max = 0) {
  const w = v.last;
  const moves = v.demo ? v.demo.moves : w ? w.moves : [];
  const from = max && moves.length > max ? moves.length - max : 0;
  const mv = (from ? `<li class="quiet">… 앞의 ${from}수는 줄였습니다</li>` : '') + moves.slice(from).map((m, i) => `<li>${from + i + 1}. ${moveText(m)}</li>`).join('');
  const sol = w && w.sol ? `<h4>${w.made === 'walk' ? '앱이 이 문제를 낼 때 둔 수' : '매뉴얼 부록의 풀이'} (${w.sol.length}번)</h4><ol class="ft-log">${w.sol.map((m, i) => `<li>${i + 1}. ${moveText(m)}</li>`).join('')}</ol>` : '';
  return `${mv ? `<h4>옮긴 수</h4><ol class="ft-log">${mv}</ol>` : ''}${sol}`;
}

function headHtml(v) {
  const pills = v.phase === 'over' ? '' : `<span class="pill">${v.no}번째 문제${v.extra ? ' · 꼴찌 가리기' : ` / 최대 ${v.maxProblems}`}</span><span class="pill">${v.goal}점이면 끝</span>${v.made === 'reset' && v.phase !== 'show' ? '<span class="pill hot">새 문제가 안 나와 처음 모양으로 되돌림</span>' : ''}`;
  return `<header class="g-head"><h2>수식의 탑</h2>${pills}</header>`;
}

/** 목표. 문제가 끝나면 목표를 맞춘 탑과 그 계산을 함께 보여 준다. */
function targetHtml(v) {
  const done = v.phase === 'show' || v.phase === 'over';
  if (done && !v.last) return '';
  const t = done ? v.last.target : v.target;
  const hit = done ? hitOf(v.towers, t) : -1;
  const val = !done ? '' : hit >= 0 ? `<span class="ft-val">${BASES[hit]} = ${formula(v.towers[hit])} = <b>${valueOf(v.towers[hit])}</b></span>` : '<span class="ft-val none">목표 탑이 없습니다</span>';
  return `<div class="ft-target"><span class="hint">${done ? `${v.last.no}번째 문제` : '목표'}</span><span class="ft-goal">${targetText(t)}</span>${val}</div>`;
}

export function publicHtml(v, x) {
  const hit = v.phase === 'show' || v.phase === 'over' ? hitOf(v.towers, (v.last || {}).target || v.target) : -1;
  const top = `${headHtml(v)}<p class="status ft-status">${statusText(v, x)}</p>`;
  if (v.phase === 'over') return `${top}<div class="ft-main">${targetHtml(v)}${towersHtml(v.towers, { hit })}</div>`;   // 결과 화면: 순위는 옆 목록에 있다
  return `${top}
    <div class="g-cols ft-cols"><div class="ft-main">${targetHtml(v)}${scoresHtml(v, x, true)}${towersHtml(v.towers, { hit })}</div>
      <aside>${logHtml(v, 5)}${v.phase === 'bid' ? '<p class="hint">맨 위가 숫자이고 그 아래가 모두 연산 블록인 탑만 셉니다. 곱셈을 먼저 계산합니다.</p>' : ''}</aside></div>`;
}

// 규칙 안내의 움직이는 예시. 첫 문제(매뉴얼 부록: 값 10 · 3층)를 세 사람이 규칙 파일로 그대로 진행한다.
// 참가자 이름이 받침(A~D)과 헷갈리지 않게 갑·을·병으로 부른다. 갑이 3번을 먼저 부르고, 을이 2번으로 낮춰 2번에 보여 준다.
const DEMO_IDS = [['a', '갑'], ['b', '을'], ['c', '병']];

function demoPlay() {
  const st = createState({ players: DEMO_IDS.map(([id, name]) => ({ id, name })), seed: 1, now: 0 });
  const act = (pid, a) => { const r = applyAction(st, pid, { ...a, q: st.no }, { now: 0 }); if (!r.ok) throw new Error(`수식의 탑 예시: ${r.error}`); };
  const snap = () => JSON.parse(JSON.stringify(publicView(st)));
  const start = snap();
  act('a', { t: 'bid', n: 3 }); act('b', { t: 'bid', n: 2 }); act('c', { t: 'pass' });
  const demo = snap();
  const steps = [];
  FIRST.sol.forEach((m, i) => { const before = snap().towers; act('b', { t: 'move', ...m, i }); steps.push({ m, before, after: snap().towers }); });
  return { start, demo, steps, end: snap() };
}

export function rulesHtml() {
  const { start, demo, steps, end } = demoPlay();
  const L = end.last;
  if (start.target.value !== 10 || start.target.height !== 3 || demo.phase !== 'demo' || demo.demo.by !== 'b' || demo.demo.n !== 2 || L.why !== 'ok' || L.delta !== 2 || L.hit !== 0) throw new Error('수식의 탑 예시: 결과가 어긋남');
  const name = Object.fromEntries(DEMO_IDS);
  /** 탑마다 값(없으면 "값 없음"). hit: 목표를 맞춘 탑. */
  const vals = (towers, cls = '', hit = -1) => `<div class="ft-demo-vals ${cls}">${towers.map((t, i) => { const v = valueOf(t); return `<span class="${v === null ? 'none' : ''} ${hit === i ? 'hit' : ''}">${v === null ? '값 없음' : v}</span>`; }).join('')}</div>`;
  /** 한 번 옮기기: 옮기기 전(고른 묶음과 놓을 받침 표시)에서 옮긴 뒤로 바뀐다. */
  const move = ({ m, before, after }, hit = -1) => `<div class="demo-stack"><div class="demo-out">${towersHtml(before, { sel: { from: m.from, k: m.k, to: m.to } })}</div><div class="demo-late">${towersHtml(after, { hit })}</div></div>${vals(after, 'demo-late', hit)}`;
  const line = (html, cls = '') => `<p class="ft-demo-line ${cls}">${html}</p>`;
  const goal = `<div class="ft-target ft-demo-goal"><span class="hint">목표</span><span class="ft-goal">${targetText(start.target)}</span></div>`;
  // 같은 첫 판에서 두 개를 뒤집어 얹는 선택도 보여 준 뒤 원래 시연으로 돌아간다.
  const flip = { from: 0, k: 2, to: 3, flip: true };
  if (moveError(start.towers, flip)) throw new Error('수식의 탑 예시: 뒤집을 묶음 확인');
  const reversed = moved(start.towers, flip);
  const D = start.towers[3];
  const a = steps[1].after[0];
  const scores = end.players.map((p) => `<li><span class="who">${p.name}</span>${p.id === L.by ? `<span class="tag">낮춰 ${L.n}번</span>` : p.id === 'a' ? '<span class="tag">먼저 3번</span>' : ''}<b class="ft-score">${p.id === L.by ? `<span class="demo-swap"><span class="demo-out">0</span><span class="demo-late">${p.score}</span></span>` : p.score}</b></li>`).join('');
  return motionHtml([
    { caption: '맨 위가 숫자, 그 아래가 모두 연산인 탑만 값이 있습니다. 곱셈이 먼저입니다.',
      html: `${towersHtml(start.towers)}${vals(start.towers, 'demo-late')}${line(`D = ${formula(D)} = <b>${valueOf(D)}</b> (곱셈 먼저)`, 'demo-after')}` },
    { caption: '몇 번 옮겨 만들지 먼저 부르면, 다른 사람은 한 번씩 더 적게 부를 수 있습니다.',
      html: `${goal}${line(`${name.a}: <b>3번</b>에 만들 수 있다`, 'demo-in')}${line(`${name.b}: 더 적게 <b>2번</b>!`, 'demo-late')}${line(`${name.c}: 안 부름 → 가장 적게 부른 ${name.b}이 보여 줍니다`, 'demo-after hint')}` },
    { caption: '예를 들어 위쪽 두 개를 함께 들어 뒤집어 얹어도 돼요.',
      html: `<div class="ft-flip">${move({ m: flip, before: start.towers, after: reversed })}</div>${line('다른 선택 · 묶음을 뒤집어 A에서 D로', 'demo-late')}` },
    { caption: '처음 판으로 돌아가 이번엔 맨 위 한 개만 옮겨 볼게요.',
      html: `${line(`1번: ${moveText(steps[0].m)}`)}${move(steps[0])}${line('D는 2 아래에 숫자 5가 있어 값이 없습니다', 'demo-after hint')}` },
    { caption: '가장 적게 부른 사람은 딱 그 횟수만큼 옮겨야 합니다. 더 적게 옮겨도 실패입니다.',
      html: `${line(`2번: ${moveText(steps[1].m)}`)}${move(steps[1], L.hit)}${line(`A = ${formula(a)} = <b>${valueOf(a)}</b> · ${a.length}층 → 성공`, 'demo-after strong')}` },
    { caption: '처음 부른 사람은 성공 +1·실패 −1, 낮춰 가져간 사람은 +2·−2점입니다.',
      html: `${goal}<ol class="ft-scores ft-demo-scores">${scores}</ol>${line('옮긴 탑은 다음 문제로 이어집니다', 'demo-late hint')}${line('7점이 나오면 꼴찌가 탈락합니다', 'demo-after hint')}` },
  ], { sec: 4.5, title: '움직이는 예시 · 첫 문제(값 10 · 3층)' });
}

/** 공용 화면이 소리 내어 읽을 안내: 새 문제의 목표와 문제의 결과. */
export function announce(v) {
  const name = (id) => (v.players.find((p) => p.id === id) || {}).name;
  if (v.phase === 'bid' && v.target) return { key: `ft-q${v.no}`, text: `${v.no}번째 문제. 값 ${v.target.value}, ${v.target.height}층.` };
  const w = v.last;
  if (v.phase !== 'show' || !w) return null;
  const pts = w.extra || !w.delta ? '' : ` ${w.delta > 0 ? '더하기' : '빼기'} ${Math.abs(w.delta)}점.`;
  if (w.why === 'none') return { key: `ft-s${w.no}`, text: '아무도 부르지 않았습니다.' };
  if (w.why === 'ok') return { key: `ft-s${w.no}`, text: `${name(w.by)} 님 성공.${pts}` };
  return { key: `ft-s${w.no}`, text: `${name(w.by)} 님 실패.${pts}` };
}

export function forceInfo(v) {
  if (v.phase === 'bid') return { label: '이 문제 넘기기 (아무도 안 부른 것으로)', confirm: true };
  if (v.phase === 'under') return { label: '낮춰 부르기 마감', confirm: true };
  if (v.phase === 'demo') return { label: '시간 초과로 처리 (실패)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음으로' };
  return null;
}

export const localKey = (v) => `ft:${v.no}:${v.phase}:${v.demo ? v.demo.moves.length : 0}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'num') return { ...local, n: msg.n };
  if (msg.k === 'grab') {                                              // 같은 블록을 다시 누르면 고른 것을 푼다
    if (local.from === msg.from && local.cnt === msg.cnt) return {};
    return { from: msg.from, cnt: msg.cnt, flip: false, to: local.from === msg.from ? local.to : undefined };
  }
  if (msg.k === 'flip') return { ...local, flip: !local.flip };
  if (msg.k === 'to') return { ...local, to: msg.to };
  return local;
}

/** 부르기와 낮춰 부르기: 숫자를 고르고 확인. */
function bidHtml(v, x) {
  const max = v.phase === 'under' ? low(v) - 1 : v.maxBid;
  const n = Number.isInteger(x.local.n) && x.local.n >= 1 && x.local.n <= max ? x.local.n : null;
  const nums = Array.from({ length: v.maxBid }, (_, i) => i + 1)
    .map((k) => `<button class="btn ${n === k ? 'sel' : ''}" ${k > max ? 'disabled' : ''} data-ui='${attr({ k: 'num', n: k })}'>${k}</button>`).join('');
  const send = n && !x.busy ? `data-send='${attr({ t: 'bid', q: v.no, n })}' data-clear="1"` : 'disabled';
  const pass = v.phase === 'under' ? `<button class="btn" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'pass', q: v.no })}' data-clear="1">안 부름</button>` : '';
  const label = n ? `${n}번에 만들겠다고 부르기` : v.phase === 'under' ? `${low(v)}번보다 적은 수를 고르세요` : '횟수를 고르세요';
  const hint = v.phase === 'under'
    ? `한 번만 부를 수 있습니다. 가장 적게 부른 사람이 그 횟수에 딱 맞춰 보여 줍니다(성공 +2, 실패 −2).`
    : '가장 먼저 부른 사람이 보여 줄 권리를 얻습니다(성공 +1, 실패 −1). 다른 사람이 더 적게 부르면 넘어갑니다.';
  return `<div class="ft-ctl"><div class="ft-nums">${nums}</div>
      <div class="ft-go ${pass ? '' : 'one'}">${pass}<button class="btn primary" ${send}>${label}</button></div></div>
    <p class="hint center">${hint}</p>`;
}

/** 보여 주기: 블록을 눌러 묶음을 고르고, 뒤집을지 정하고, 놓을 받침을 고른 뒤 확정. */
function demoHtml(v, x) {
  const d = v.demo;
  const l = x.local;
  const has = Number.isInteger(l.from);
  const m = has && Number.isInteger(l.to) ? { from: l.from, k: l.cnt, flip: !!l.flip && l.cnt > 1, to: l.to } : null;
  const error = m ? moveError(v.towers, m) : null;
  const tos = BASES.map((b, i) => `<button class="btn ${l.to === i ? 'sel' : ''}" ${has ? '' : 'disabled'} data-ui='${attr({ k: 'to', to: i })}'>${i === l.from ? '제자리' : `${b}로`}</button>`).join('');
  const flip = `<button class="btn ${l.flip && l.cnt > 1 ? 'sel' : ''}" ${has && l.cnt > 1 ? '' : 'disabled'} data-ui='${attr({ k: 'flip' })}'>${l.flip && l.cnt > 1 ? '뒤집어서 ✓' : '뒤집기'}</button>`;
  const ready = m && !error;
  const after = ready ? moved(v.towers, m)[m.to] : null;
  const preview = ready ? `<p class="ft-preview"><span class="hint">옮긴 뒤 ${BASES[m.to]}</span> ${after.map((b) => blockHtml(b, '', null)).join('')}</p>` : '';
  const left = d.n - d.moves.length;
  const send = ready && !x.busy ? `data-send='${attr({ t: 'move', q: v.no, i: d.moves.length, ...m })}' data-clear="1"` : 'disabled';
  const label = ready ? `${moveText(m)} · 이 수 두기` : !has ? '옮길 블록을 누르세요' : !m ? '놓을 받침을 고르세요' : error;
  return `${towersHtml(v.towers, { pick: true, sel: has ? { from: l.from, k: l.cnt, to: l.to } : {} })}
    <div class="ft-ctl"><div class="ft-tos">${tos}${flip}</div>${preview}
      <button class="btn primary wide" ${send}>${label}</button>
      <button class="btn warn wide" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'quit', q: v.no })}' data-clear="1">그만두기 (실패로 처리)</button>
      <p class="hint center">${d.moves.length + 1}번째 수 · 남은 수 <b>${left}</b>번. 블록을 누르면 그 블록부터 맨 위까지 한 묶음입니다. 둔 수는 물릴 수 없습니다.</p></div>`;
}

export function phoneHtml(v, pv, x) {
  const status = `<p class="status ft-status">${statusText(v, x)}</p>`;
  const hit = v.phase === 'show' || v.phase === 'over' ? hitOf(v.towers, (v.last || {}).target || v.target) : -1;
  const plain = `${status}${targetHtml(v)}${towersHtml(v.towers, { hit })}`;
  const foot = `${scoresHtml(v, x)}${logHtml(v)}`;
  if (v.phase === 'over' || v.phase === 'show') return `${plain}${foot}`;
  const asker = v.askers.includes(x.me);
  if (v.phase === 'bid' && asker) return `${urgent(v.deadline)}${plain}${bidHtml(v, x)}${foot}`;
  if (v.phase === 'under' && asker && !v.bids.some((b) => b.by === x.me) && !v.passed.includes(x.me)) return `${urgent(v.deadline)}${plain}${bidHtml(v, x)}${foot}`;
  if (v.phase === 'demo' && v.demo.by === x.me) return `${urgent(v.deadline)}${status}${targetHtml(v)}${demoHtml(v, x)}${foot}`;
  const wait = !asker ? '이번 문제는 지켜봅니다'
    : v.phase === 'under' ? '다른 사람이 더 적게 부르는지 기다립니다'
      : v.phase === 'demo' ? `${nameOf(v, v.demo.by)} 님이 옮기고 있습니다` : '';
  return `${plain}<div class="panel center"><p>${wait}</p></div>${foot}`;
}
