// 네모 세기 화면. 규칙 파일이 추려 준 정보(공개 정보 v, 개인 정보 pv)만으로 그린다.

import { esc, attr, timer, countdown, urgent } from '../ui/dom.js';
import { solve, EXAMPLE } from './square-count.logic.js';

const rectName = (r) => (r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`);
/** 숫자 뒤에 붙는 조사. 2, 4, 5, 9로 끝나는 수는 받침 없이 읽히므로 '가', 나머지는 '이'. */
const iGa = (n) => ([2, 4, 5, 9].includes(Math.abs(n) % 10) ? '가' : '이');
const eunNeun = (n) => ([2, 4, 5, 9].includes(Math.abs(n) % 10) ? '는' : '은');
/**
 * 칸에 적는 글자. 0도 0이라고 적는다(사용자 의견 12/11: 비워 두니 칸이 없는 곳인지 0인지 알 수 없었다. 흐린 글씨로 적는다). 음수는 긴 빼기표로 적는다.
 */
const numText = (n) => (n < 0 ? `−${-n}` : String(n));

export function gridHtml(grid, cls = '') {
  const cols = grid[0].length;
  if (grid.length * cols >= 36) cls += ' big';                                // 큰 판은 칸 사이를 좁힌다
  if (grid.some((row) => row.includes(null))) cls += ' holes';                // 칸이 없는 곳이 있는 판: 빈칸도 또렷하게 그려 모양이 보이게 한다
  const head = `<span class="sq-h"></span>${grid[0].map((_, c) => `<span class="sq-h">${String.fromCharCode(65 + c)}</span>`).join('')}`;
  // 칸 값이 null이면 판 밖(칸이 없는 곳)이다. 자리만 차지하고 그리지 않는다.
  const rows = grid.map((row, r) => `<span class="sq-h">${r + 1}</span>${row.map((n) => (n === null ? '<span class="sq-x"></span>' : `<span class="sq-c ${n === 0 ? 'zero' : ''}">${numText(n)}</span>`)).join('')}`).join('');
  return `<div class="sq-grid ${cls}" style="--cols:${cols};--rows:${grid.length}">${head}${rows}</div>`;
}

/** 직전 문제의 결과 한 줄: 누가 맞혔는지와 정답 개수. */
function lastLine(v) {
  const last = v.last;
  const who = last.winner ? esc(v.units.find((u) => u.id === last.winner).name) : null;
  const head = who ? `<span class="sq-who">${who}</span> 정답!` : last.why === 'allwrong' ? '모두 오답' : last.why === 'skip' ? '넘긴 문제' : '시간 초과';
  return `${head} · 정답은 <b>${last.answer}개</b>`;
}

/** 정답 직사각형 목록. 많으면 앞의 몇 개만 보여 준다. */
function rectsText(last, max) {
  if (!last.rects.length) return '해당하는 직사각형이 없습니다';
  const shown = last.rects.length > max ? last.rects.slice(0, max - 4) : last.rects;
  return shown.map((r) => `<span class="nb">${rectName(r)}</span>`).join(' · ') + (shown.length < last.rects.length ? ` · <span class="nb">… 외 ${last.rects.length - shown.length}개</span>` : '');
}

/**
 * 풀이에 줄마다의 식과 맨 위의 공식 설명까지 보여 줄지. false면 "어디에서 몇 개"와 그 합만 보여 준다
 * (사용자 결정 12/06: 풀이는 최대한 간단하게, 정답이 틀리지 않았다는 것을 보여 주는 정도로).
 * 식은 문제를 만들 때 계속 함께 만들어 두므로(how의 expr), true로 바꾸면 전처럼 나온다.
 */
const HOW_DETAIL = false;

/** 유형별로 풀이 맨 위에 붙이는 한 줄(무엇을 곱했는지). HOW_DETAIL이 true일 때만 나온다. */
const HOW_TIP = {
  ones: '넓이가 목표와 같은 모양(세로×가로)마다: 놓을 자리 수 − 구멍마다 그 구멍을 덮는 자리 수',
  sparse: '품는 숫자의 합이 목표인 묶음마다: 왼쪽 × 오른쪽 × 위 × 아래로 늘릴 수 있는 가짓수',
  blobs: '꽉 찬 a×b 안의 직사각형은 a(a+1)/2 × b(b+1)/2개. 네모 둘을 겹친 덩어리는 둘을 더하고 겹친 곳을 뺍니다',
  same: '묶음 안에서는 넓이가 (목표 ÷ 그 숫자)인 모양(세로×가로), 길목을 지나는 것은 모양별로',
};

/** 풀이 식을 항 단위로 끊어, 좁은 화면에서 줄이 바뀌더라도 항 가운데에서 끊기지 않게 한다. */
const exprHtml = (expr) => esc(expr).split(/ (?=[+−] )/)
  .flatMap((part) => part.split(', ').map((piece, i, all) => (i < all.length - 1 ? `${piece},` : piece)))
  .map((part) => `<span class="nb">${part}</span>`).join(' ');

/**
 * 닫힌 문제의 풀이. 구조가 있는 판은 "어디에서 몇 개"를 줄마다 보여 주고(HOW_DETAIL이 true면 그 줄의 식도), 나머지 판은 정답 직사각형 목록을 보여 준다.
 * 풀이의 개수를 모두 더하면 정답이다(문제를 만들 때 맞춰 두었고 테스트가 확인한다).
 */
export function solutionHtml(last, max) {
  if (!last.how || !last.how.length) return `<p class="hint">${rectsText(last, max)}</p>`;
  const rows = last.how.map((p) => `<li><span class="sq-how-label">${esc(p.label)}</span><span class="sq-how-expr">${HOW_DETAIL && p.expr ? `${exprHtml(p.expr)} <span class="nb">= <b>${p.n}</b></span>` : `<b>${p.n}</b>`}</span></li>`).join('');
  const sum = last.how.length > 1 ? `<p class="sq-how-sum">${last.how.map((p) => p.n).join(' + ')} = <b>${last.answer}</b></p>` : '';
  return `${HOW_DETAIL && HOW_TIP[last.kind] ? `<p class="hint">${HOW_TIP[last.kind]}</p>` : ''}<ul class="sq-how">${rows}</ul>${sum}`;
}

function unitsHtml(v, x) {
  return `<ul class="sq-units ${v.units.length > 9 ? 'many' : ''}">${v.units.map((u) => {
    const lock = v.phase === 'q' && (v.locks[u.id] || 0) > x.now;
    const out = v.phase === 'q' && (v.out || []).includes(u.id);       // 이 문제에 틀려서 더 낼 수 없다(낸 숫자는 보여 주지 않는다)
    const ready = !v.q && (v.ready || []).includes(u.id);              // 풀이를 다 보고 "준비 완료"를 눌렀다
    const dots = Array.from({ length: v.need }, (_, i) => `<i class="dot ${i < u.score ? 'on' : ''}"></i>`).join('');
    // 그만둔 사람과 자리를 비운 사람(폰 연결이 끊김)은 흐리게 그리고 표시를 붙인다. 이 사람들은 기다리지 않는다.
    const gone = !u.pass && !u.fill && (u.quit ? '그만둠' : u.away ? '자리 비움' : '');
    return `<li class="${u.pass || u.fill ? 'pass' : ''} ${gone ? 'gone' : ''} ${u.members.includes(x.me) ? 'me' : ''}">
      <span class="who">${esc(u.name)}</span><span class="dots">${dots}</span>
      ${gone ? `<span class="tag quiet">${gone}</span>` : u.pass ? `<span class="tag ok">${u.pass}번째 통과</span>` : u.fill ? '<span class="tag ok">채움</span>' : ready ? '<span class="tag ok">준비</span>' : out ? '<span class="tag bad">오답</span>' : lock ? `<span class="tag bad">잠금 ${timer(v.locks[u.id], x.now)}</span>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

export function publicHtml(v, x) {
  const passed = v.units.filter((u) => u.pass).length;
  // 풀이를 보여 주는 동안에는 "준비 완료"를 누른 사람 수와 다음 문제까지 남은 시간을 함께 보여 준다. 모두 누르면 바로 3, 2, 1로 넘어간다.
  const showing = v.phase === 'gap' && !!v.last && v.readyOf > 0;
  const readyPill = showing ? `<span class="pill ${v.ready.length >= v.readyOf ? 'ok' : ''}" data-k="ready">준비 ${v.ready.length} / ${v.readyOf}</span><span class="pill quiet" data-k="next">다음 문제까지 ${timer(v.gapUntil, x.now, 'calm')}</span>` : '';
  const head = `<header class="g-head"><h2>네모 세기</h2><span class="pill">문제 ${Math.min(v.qNo, v.total)} / ${v.total}</span><span class="pill">통과 ${passed} / ${v.goal}</span>${readyPill}</header>`;
  // 문제가 닫히면 목표 숫자가 있던 자리에 결과가 나오고, 판은 같은 자리에 흐리게 남는다.
  // 문제가 닫히면 목표 숫자가 있던 자리에 결과가 나오고, 판은 왼쪽으로 줄어들며 그 오른쪽에 풀이가 나온다. 참가자 목록은 제자리에 그대로 있다.
  const lastBox = v.last ? `<div class="panel sq-last"><h4>목표 숫자 ${v.last.target} · ${v.last.how && v.last.how.length ? '풀이' : `합이 ${v.last.target}${iGa(v.last.target)} 되는 직사각형`}</h4>${solutionHtml(v.last, 16)}</div>` : '';
  const body = v.q
    ? `<div class="sq-main"><div class="sq-target">목표 숫자 <b>${v.q.target}</b>${timer(v.q.deadline, x.now, 'xl')}</div>${gridHtml(v.q.grid, 'xl')}</div>`
    : v.last
      ? `<div class="sq-main"><div class="sq-target sq-done">${lastLine(v)}</div><div class="sq-reveal"><div class="sq-board">${gridHtml(v.last.grid, 'xl dim')}</div>${lastBox}</div></div>`
      : `<div class="sq-main">${v.phase === 'gap' ? `<p class="big">곧 첫 문제가 공개됩니다</p><p class="hint">문제는 모두 ${v.total}개 준비되어 있습니다</p>` : ''}</div>`;
  return `${head}<div class="g-cols">${body}<aside>${unitsHtml(v, x)}</aside></div>${gapCount(v, x)}`;
}

/**
 * 공용 화면이 소리 내어 읽을 안내. key가 바뀔 때 한 번 읽는다. 시작을 알리고, 모두 틀려 닫힌 문제는 정답을 알린다.
 * 시작 안내는 한 문장이다(사용자 의견 12/11: 게임이 시작된 뒤에도 음성이 이어졌다. 전에는 문제 수와 기회 수까지 읽어서
 * 첫 문제 앞의 3초를 넘겨 문제 위로 겹쳤다). 문제 수는 화면의 "문제 n / 30"과 카운트다운 아래에 그대로 나온다.
 */
export function announce(v) {
  if (v.phase === 'gap' && v.qNo === 0) return { key: 'start', text: '네모 세기를 시작합니다.' };
  if (!v.q && v.last && v.last.why === 'allwrong') return { key: `allwrong${v.last.qi}`, text: `모두 오답입니다. 정답은 ${v.last.answer}개입니다.` };
  return null;
}

/**
 * 공용 화면의 "참가자 빼기"에 띄울 사람들: 아직 겨루는 중인 참가자(통과하지 않았고 그만두지 않은 사람).
 * 돌려주는 값: [{ uid, name, note }]. note는 이름 옆에 붙는 상태('자리 비움' 등)다.
 */
export function dropList(v) {
  if (v.phase === 'over') return [];
  return v.units.filter((u) => !u.pass && !u.fill && !u.quit).flatMap((u) => u.members.map((uid) => ({ uid, name: u.members.length > 1 ? null : u.name, note: u.away ? '자리 비움' : '' })));
}

/** 공용 화면의 "대신 진행" 버튼이 지금 하는 일. 문제 도중에는 그 문제를 닫으므로 두 번 눌러야 실행된다. */
export function forceInfo(v) {
  if (v.phase === 'q') return { label: '이 문제 넘기기', confirm: true };
  if (v.phase === 'gap') return { label: '바로 다음 문제' };
  return null;
}

/** 문제 사이(그리고 첫 문제 앞)의 3, 2, 1. */
function gapCount(v, x) {
  return v.phase === 'gap' ? countdown(v.gapUntil, v.countMs, x.now, v.last ? '다음 문제' : `첫 문제 · 준비된 문제는 모두 ${v.total}개`) : '';
}

/** 규칙 안내 화면에 붙는 예시 문제. 2×2 판은 본게임에 나오지 않는다. */
export function rulesHtml() {
  const { grid, target } = EXAMPLE;
  const rects = solve(grid, target);
  const pos = (name) => [Number(name.slice(1)) - 1, name.charCodeAt(0) - 65];
  const mini = (rect) => {
    const [r1, c1] = pos(rect[0]), [r2, c2] = pos(rect[1]);
    const cells = grid.map((row, r) => row.map((n, c) => `<span class="sq-c ${n === 0 ? 'zero' : ''} ${r >= r1 && r <= r2 && c >= c1 && c <= c2 ? 'on' : ''}">${numText(n)}</span>`).join('')).join('');
    return `<figure class="sq-mini"><div class="sq-minigrid" style="--cols:${grid[0].length}">${cells}</div><figcaption>${rectName(rect)}</figcaption></figure>`;
  };
  return `<div class="panel sq-example"><h4>예시 문제</h4>
    <div class="sq-target">목표 숫자 <b>${target}</b></div>${gridHtml(grid)}
    <p>합이 ${target}${iGa(target)} 되는 직사각형은 아래 ${rects.length}개 → 정답 <b>${rects.length}</b></p>
    <div class="sq-minis">${rects.map(mini).join('')}</div>
    <p class="hint">A1–B1처럼 0이 끼어 있어도 합이 맞으면 셉니다.</p></div>`;
}

export const localKey = (v) => `sq:${v.qNo}:${v.phase}`;

/**
 * 폰에서 넣는 중인 답(제출 전에는 폰에만 있다).
 * n: 첫 답, alt: 갬빗 예비 답(on이 true일 때만), f: 숫자판이 채우는 칸('n' 또는 'alt').
 * 예비 답 칸은 메인 매치로 할 때 갬빗을 쓸 수 있는 사람에게만 나온다(core/gambit.js, 아래 phoneHtml).
 */
export function reduceLocal(local, msg) {
  const n = local.n || '';
  const alt = local.alt || '';
  const keep = { n, ...(local.on ? { on: true, alt, f: local.f || 'n' } : {}) };
  const edit = (fn) => (keep.on && keep.f === 'alt' ? { ...keep, alt: fn(alt) } : { ...keep, n: fn(n) });
  if (msg.k === 'quit?') return { ...keep, ask: true };                // "이 게임 그만하기"를 눌렀다: 한 번 더 묻는다
  if (msg.k === 'quit-no') return keep;
  if (msg.k === 'alt-on') return { n, on: true, alt: '', f: n === '' ? 'n' : 'alt' };   // 예비 답 칸을 연다(첫 답을 넣었으면 바로 예비 답 칸으로)
  if (msg.k === 'alt-off') return { n };
  if (msg.k === 'f' && keep.on) return { ...keep, f: msg.f === 'alt' ? 'alt' : 'n' };
  if (msg.k === 'd') return edit((s) => (s.length >= 3 ? s : s === '0' ? msg.d : s + msg.d));
  if (msg.k === 'bs') return edit((s) => s.slice(0, -1));
  if (msg.k === 'clr') return edit(() => '');
  return { n: '' };
}

/**
 * 폰 맨 아래의 "이 게임 그만하기"(12/11 실전: 도중에 그만두는 사람을 처리할 길이 없어 진행이 막혔다).
 * 잘못 누르지 않게 한 번 더 묻는다. 그만두면 이 게임에서는 통과하지 못하고, 남은 사람들은 이 사람을 기다리지 않는다.
 */
function quitHtml(x) {
  if (!x.local.ask) return `<button class="btn ghost small sq-quit" data-ui='${attr({ k: 'quit?' })}'>이 게임 그만하기</button>`;
  return `<div class="panel sq-quit-ask"><p>이 게임을 그만할까요? 그만두면 이 게임에는 다시 들어올 수 없고, 통과하지 못한 것으로 끝납니다.</p>
    <div class="row"><button class="btn" data-ui='${attr({ k: 'quit-no' })}'>계속하기</button><button class="btn danger" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'quit' })}' data-clear="1">그만하기</button></div></div>`;
}

/**
 * 답 넣는 칸과 제출 버튼. 갬빗 예비 답(메인 매치로 할 때, core/gambit.js)을 쓸 수 있으면 아래에 "예비 답 함께 내기"가 나오고,
 * 누르면 첫 답·예비 답 두 칸이 된다(칸을 눌러 숫자판이 채울 칸을 고른다). 첫 답이 맞으면 갬빗은 빠지지 않는다.
 * 혼자 하는 판이 아니면(두 명이 한 칸) 예비 답을 내지 않는다(규칙 파일이 거절한다).
 */
function entryHtml(v, x, n, locked, mine) {
  const item = x.gb && x.gb.item;
  const solo = mine && mine.members && mine.members.length === 1;
  const send = (a) => `data-send='${attr(a)}' data-clear="1"`;
  const L = x.local;
  if (!(item && solo && L.on)) {
    const plain = `<div class="sq-entry"><output class="sq-n">${n === '' ? '<i>개수</i>' : esc(n)}</output>
      <button class="btn primary" ${n === '' || locked || x.busy ? 'disabled' : ''} ${send({ t: 'answer', q: v.qNo - 1, n: Number(n) })}>제출</button></div>`;
    if (!item || !solo || locked) return plain;
    const more = item.can ? `<button class="btn small gb-use sq-alt-on" data-ui='${attr({ k: 'alt-on' })}'>갬빗 ${item.price}개로 예비 답 함께 내기</button>`
      : `<p class="gb-use off">예비 답(갬빗 ${item.price}개) · ${esc(item.why)}</p>`;
    return `${plain}${more}`;
  }
  const alt = L.alt || '';
  const f = L.f || 'n';
  const box = (k, label, val) => `<button class="sq-n sq-box ${f === k ? 'on' : ''}" data-ui='${attr({ k: 'f', f: k })}'><small>${label}</small>${val === '' ? '<i>개수</i>' : esc(val)}</button>`;
  const same = n !== '' && alt !== '' && n === alt;
  const ready = n !== '' && alt !== '' && !same && !locked && !x.busy;
  return `<div class="sq-entry sq-two">${box('n', '첫 답', n)}${box('alt', '예비 답', alt)}</div>
    <button class="btn primary wide" ${ready ? '' : 'disabled'} ${send({ t: 'answer', q: v.qNo - 1, n: Number(n), alt: Number(alt) })}>둘 다 제출</button>
    <p class="hint center gb-note">${same ? '예비 답은 첫 답과 다른 숫자로 넣어 주세요' : `첫 답이 틀리면 예비 답을 채점하고 갬빗 ${item.price}개가 빠집니다 · 첫 답이 맞으면 그대로`}
      · <button class="link" data-ui='${attr({ k: 'alt-off' })}'>예비 답 빼기</button></p>`;
}

export function phoneHtml(v, pv, x) {
  const mine = v.units.find((u) => u.id === pv.unit);
  if (pv.passed) return `<div class="panel center"><p class="big">통과했습니다</p><p class="hint">${mine.pass}번째 통과 · 남은 사람들이 끝날 때까지 기다려 주세요</p></div>${unitsHtml(v, x)}`;
  if (pv.quit) return `<div class="panel center"><p class="big">이 게임에서 빠졌습니다</p><p class="hint">남은 사람들이 끝날 때까지 기다려 주세요 · 다음 게임에는 그대로 참가할 수 있습니다</p></div>${unitsHtml(v, x)}`;
  if (!v.q) {
    const box = v.last ? `<div class="panel sq-last"><p class="big">${lastLine(v)}</p>${solutionHtml(v.last, 24)}</div>` : `<div class="panel center"><p class="big">곧 첫 문제가 공개됩니다</p><p class="hint">문제는 모두 ${v.total}개 준비되어 있습니다</p></div>`;
    // 풀이를 다 봤으면 "준비 완료"를 누른다. 통과하지 않은 사람이 모두 누르면 남은 시간을 기다리지 않고 바로 3, 2, 1로 넘어간다. 누르지 않아도 시간이 되면 넘어간다.
    const count = `${(v.ready || []).length} / ${v.readyOf}`;
    const ready = !(v.phase === 'gap' && v.last && v.readyOf > 0) ? ''
      : pv.ready ? `<p class="hint center sq-ready-note">준비 완료 · 다른 사람을 기다리는 중 (${count}) · ${timer(v.gapUntil, x.now, 'calm')} 뒤 다음 문제</p>`
        : `<button class="btn primary wide sq-ready" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'ready', q: v.qNo - 1 })}'>준비 완료</button>
           <p class="hint center sq-ready-note">모두 누르면 바로 다음 문제로 넘어갑니다 (${count}) · 누르지 않아도 ${timer(v.gapUntil, x.now, 'calm')} 뒤에 넘어갑니다</p>`;
    return `${box}${ready}${unitsHtml(v, x)}${v.phase === 'gap' ? quitHtml(x) : ''}${gapCount(v, x)}`;
  }
  const locked = pv.lockUntil > x.now;
  const out = !!pv.out;                                                 // 이 문제의 기회를 다 썼다
  const n = x.local.n || '';
  const key = (d) => `<button class="key" data-ui='${attr({ k: 'd', d })}'>${d}</button>`;
  const head = `<div class="sq-target">문제 ${v.qNo} / ${v.total} · 목표 <b>${v.q.target}</b>${timer(v.q.deadline, x.now)}</div>${gridHtml(v.q.grid)}`;
  if (out) {
    const t = pv.lastTry && pv.lastTry.qi === v.qNo - 1 && !pv.lastTry.ok ? pv.lastTry : null;
    // 갬빗 예비 답을 함께 냈으면 두 숫자를 다 보여 준다(t.first: 틀린 첫 답, t.n: 채점한 예비 답)
    const tried = !t ? '' : t.first !== undefined ? `첫 답 ${t.first}, 예비 답 ${t.n} 모두 ` : `낸 답 ${t.n}${eunNeun(t.n)} `;
    return `<div class="sq-phone">${head}
      <div class="panel bad center"><p>${tried}오답입니다. 이 문제에는 다시 낼 수 없습니다</p></div>
      <p class="hint center">누가 맞히거나 남은 사람이 모두 틀리면 다음 문제로 넘어갑니다 · 내 정답 ${mine.score} / ${v.need}</p>${quitHtml(x)}</div>`;
  }
  // 숫자판은 두 줄이다. 큰 판이 나와도 판과 숫자판이 한 화면에 들어오게 하려는 것이다.
  return `<div class="sq-phone">${locked ? '' : urgent(v.q.deadline)}
    ${head}
    ${locked ? `<div class="panel bad center"><p>오답입니다. ${timer(pv.lockUntil, x.now)} 뒤에 다시 낼 수 있습니다</p></div>`
    : `<p class="hint center">합이 ${v.q.target}${iGa(v.q.target)} 되는 직사각형은 모두 몇 개? · ${v.attempts === 1 ? '기회는 한 번 · ' : ''}내 정답 ${mine.score} / ${v.need}</p>`}
    ${entryHtml(v, x, n, locked, mine)}
    <div class="keypad">${['1', '2', '3', '4', '5'].map(key).join('')}<button class="key" data-ui='${attr({ k: 'bs' })}'>←</button>${['6', '7', '8', '9', '0'].map(key).join('')}<button class="key word" data-ui='${attr({ k: 'clr' })}'>지움</button></div>
    ${quitHtml(x)}
  </div>`;
}
