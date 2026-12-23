// 네모 세기 화면. 규칙 파일이 추려 준 정보(공개 정보 v, 개인 정보 pv)만으로 그린다.

import { esc, attr, timer, countdown, urgent, demoHtml } from '../ui/dom.js';
import { solve, EXAMPLE } from './square-count.logic.js';

const rectName = (r) => (r[0] === r[1] ? r[0] : `${r[0]}–${r[1]}`);
/** 숫자 뒤에 붙는 조사. 2, 4, 5, 9로 끝나는 수는 받침 없이 읽히므로 '가', 나머지는 '이'. */
const iGa = (n) => ([2, 4, 5, 9].includes(Math.abs(n) % 10) ? '가' : '이');
const eunNeun = (n) => ([2, 4, 5, 9].includes(Math.abs(n) % 10) ? '는' : '은');
/**
 * 칸에 적는 글자. 0도 0이라고 적는다(사용자 의견 12/11: 비워 두니 칸이 없는 곳인지 0인지 알 수 없었다. 흐린 글씨로 적는다). 음수는 긴 빼기표로 적는다.
 */
const numText = (n) => (n < 0 ? `−${-n}` : String(n));

export function gridHtml(grid, cls = '', compact = false) {
  const cols = grid[0].length;
  if (grid.length * cols >= 36) cls += ' big';                                // 큰 판은 칸 사이를 좁힌다
  if (grid.some((row) => row.includes(null))) cls += ' holes';                // 칸이 없는 곳이 있는 판: 빈칸도 또렷하게 그려 모양이 보이게 한다
  const head = `<span class="sq-h"></span>${grid[0].map((_, c) => `<span class="sq-h">${String.fromCharCode(65 + c)}</span>`).join('')}`;
  // 칸 값이 null이면 판 밖(칸이 없는 곳)이다. 자리만 차지하고 그리지 않는다.
  const rows = grid.map((row, r) => `<span class="sq-h">${r + 1}</span>${row.map((n) => (n === null ? '<span class="sq-x"></span>' : `<span class="sq-c ${n === 0 ? 'zero' : ''}">${numText(n)}</span>`)).join('')}`).join('');
  // 폰 위쪽 '내 정보' 때문에 두 줄이 돼도 예비 답과 숫자판 맨 아래까지 누를 수 있게 한다.
  const height = compact ? ';--fit-h:max(10rem,calc(100dvh - 26rem))' : '';
  return `<div class="sq-grid ${cls}" style="--cols:${cols};--rows:${grid.length}${height}">${head}${rows}</div>`;
}

/** 직전 문제의 결과 한 줄: 누가 맞혔는지와 정답 개수. */
function lastLine(v) {
  const last = v.last;
  const who = last.winner ? esc(v.units.find((u) => u.id === last.winner).name) : null;
  const head = who ? `<span class="sq-who">${who}</span> 정답!` : last.why === 'allwrong' ? '모두 오답' : last.why === 'skip' ? '넘긴 문제' : '시간 초과';
  return `${head} · 정답은 <b>${last.answer}개</b>${last.seriesEnd === 'draw' ? ' · 1승씩, 이번 자리 다시 3판 2선승' : last.seriesEnd === 'won' ? ' · 순서 확정' : ''}`;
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
      ${gone ? `<span class="tag quiet">${gone}</span>` : u.pass ? `<span class="tag ok">${u.pass}번째 ${v.tieBreak ? "2승" : "통과"}</span>` : u.fill ? '<span class="tag ok">채움</span>' : ready ? '<span class="tag ok">준비</span>' : out ? '<span class="tag bad">오답</span>' : lock ? `<span class="tag bad">잠금 ${timer(v.locks[u.id], x.now)}</span>` : ''}
    </li>`;
  }).join('')}</ul>`;
}

export function publicHtml(v, x) {
  const passed = v.units.filter((u) => u.pass).length;
  // 풀이를 보여 주는 동안에는 "준비 완료"를 누른 사람 수와 다음 문제까지 남은 시간을 함께 보여 준다. 모두 누르면 바로 3, 2, 1로 넘어간다.
  const showing = v.phase === 'gap' && !!v.last && v.readyOf > 0;
  const readyPill = showing ? `<span class="pill ${v.ready.length >= v.readyOf ? 'ok' : ''}" data-k="ready">준비 ${v.ready.length} / ${v.readyOf}</span><span class="pill quiet" data-k="next">${v.tieStopping ? "결과까지" : "다음 문제까지"} ${timer(v.gapUntil, x.now, 'calm')}</span>` : '';
  const head = `<header class="g-head"><h2>${v.tieBreak ? "동점 판정 · 네모 세기" : "네모 세기"}</h2><span class="pill">${v.tieBreak && !v.qNo ? "첫 문제 준비" : "문제 " + Math.min(v.qNo, v.total)}${v.tieBreak ? "" : " / " + v.total}</span><span class="pill">${v.tieBreak ? "순서 확정" : "통과"} ${passed} / ${v.goal}</span>${readyPill}</header>${v.tieBreak ? `<p class="hint">먼저 두 번 맞히는 사람부터 순서가 정해져요. 아무도 못 맞힌 문제는 세지 않아요 · 갬빗 없음</p>` : ""}`;
  // 문제가 닫히면 목표 숫자가 있던 자리에 결과가 나오고, 판은 같은 자리에 흐리게 남는다.
  // 문제가 닫히면 목표 숫자가 있던 자리에 결과가 나오고, 판은 왼쪽으로 줄어들며 그 오른쪽에 풀이가 나온다. 참가자 목록은 제자리에 그대로 있다.
  const lastBox = v.last ? `<div class="panel sq-last"><h4>목표 숫자 ${v.last.target} · ${v.last.how && v.last.how.length ? '풀이' : `합이 ${v.last.target}${iGa(v.last.target)} 되는 직사각형`}</h4>${solutionHtml(v.last, 16)}</div>` : '';
  const body = v.q
    ? `<div class="sq-main"><div class="sq-target">목표 숫자 <b>${v.q.target}</b>${timer(v.q.deadline, x.now, 'xl')}</div>${gridHtml(v.q.grid, 'xl')}</div>`
    : v.last
      ? `<div class="sq-main"><div class="sq-target sq-done">${lastLine(v)}</div><div class="sq-reveal"><div class="sq-board">${gridHtml(v.last.grid, 'xl dim')}</div>${lastBox}</div></div>`
      : `<div class="sq-main">${v.phase === 'gap' ? `<p class="big">곧 첫 문제가 공개됩니다</p>${v.tieBreak ? "" : `<p class="hint">문제는 모두 ${v.total}개 준비되어 있습니다</p>`}` : ''}</div>`;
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
  if (v.phase === 'over' || v.tieBreak) return [];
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
  return v.phase === 'gap' ? countdown(v.gapUntil, v.countMs, x.now, v.tieStopping ? '동점 판정 결과' : v.last ? '다음 문제' : v.tieBreak ? '첫 문제' : `첫 문제 · 준비된 문제는 모두 ${v.total}개`) : '';
}

/**
 * 규칙 안내의 움직이는 예시: 예시 문제(2×2 판, 본게임에 나오지 않음)에서 직사각형을 하나씩 센다.
 * 맞는 직사각형은 규칙 파일의 solve가 찾은 것이고, 틀린 예 두 개는 solve의 목록에 없는 것을 확인해서 쓴다.
 */
export function rulesHtml() {
  const { grid, target } = EXAMPLE;
  const rects = solve(grid, target);
  const key = (r) => r.join('-');
  const pos = (name) => [Number(name.slice(1)) - 1, name.charCodeAt(0) - 65];
  const cellsOf = (rect) => { const [r1, c1] = pos(rect[0]), [r2, c2] = pos(rect[1]); const out = []; for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) out.push(grid[r][c]); return out; };
  const single = rects.filter((r) => r[0] === r[1]), wide = rects.filter((r) => r[0] !== r[1]);
  const wrong = [['A1', 'A2'], ['A1', 'B2']];
  if (rects.length !== 4 || single.length !== 2 || !wide.every((r) => cellsOf(r).includes(0)) || wrong.some((r) => rects.some((x) => key(x) === key(r)))) throw new Error('네모 세기 예시: 결과가 어긋남');
  /** 직사각형 하나를 칠한 작은 판과 그 합. ok: 맞는 것(셈) 또는 틀린 것. */
  const mini = (rect, ok, cls = '') => {
    const [r1, c1] = pos(rect[0]), [r2, c2] = pos(rect[1]);
    const cells = grid.map((row, r) => row.map((n, c) => `<span class="sq-c ${n === 0 ? 'zero' : ''} ${r >= r1 && r <= r2 && c >= c1 && c <= c2 ? 'on' : ''}">${numText(n)}</span>`).join('')).join('');
    const sum = cellsOf(rect);
    return `<figure class="sq-mini ${ok ? 'ok' : 'bad'} ${cls}"><div class="sq-minigrid" style="--cols:${grid[0].length}">${cells}</div><figcaption>${rectName(rect)}<br>${sum.length > 1 ? `${sum.join('+')} = ` : '합 '}<b>${sum.reduce((a, b) => a + b, 0)}</b> ${ok ? '✓' : '✕'}</figcaption></figure>`;
  };
  const minis = (html) => `<div class="sq-minis sq-demo-minis">${html}</div>`;
  const count = (from, to) => `<p class="sq-demo-count">센 개수 <b>${from === to ? to : `<span class="demo-swap"><span class="demo-out">${from}</span><span class="demo-late">${to}</span></span>`}</b></p>`;
  const target1 = `<div class="sq-target">목표 숫자 <b>${target}</b></div>`;
  const line = (html, cls = '') => `<p class="sq-demo-line ${cls}">${html}</p>`;
  return demoHtml([
    { caption: '숫자판과 목표 숫자가 함께 공개됩니다. 합이 목표인 직사각형을 모두 셉니다.',
      html: `${target1}${gridHtml(grid, 'sq-demo-grid')}${line('0도 숫자예요', 'demo-late hint')}` },
    { caption: '한 칸도 직사각형입니다. 합이 목표와 같은 칸을 셉니다.',
      html: `${target1}${minis(single.map((r, i) => mini(r, true, i ? 'demo-late' : 'demo-in')).join(''))}${count(0, single.length)}` },
    { caption: '0을 포함해 다른 네모와 겹쳐도 경계가 다르면 하나 더 세요.',
      html: `${target1}${minis(wide.map((r, i) => mini(r, true, i ? 'demo-late' : 'demo-in')).join(''))}${count(single.length, rects.length)}` },
    { caption: '합이 목표와 다르면 세지 않습니다.',
      html: `${target1}${minis(wrong.map((r, i) => mini(r, false, i ? 'demo-late' : 'demo-in')).join(''))}${count(rects.length, rects.length)}` },
    { caption: '두 개의 1마다 한 칸짜리와 0을 붙인 네모를 하나씩 세면 돼요.',
      html: `${target1}${gridHtml(grid, 'sq-demo-grid')}${line('2곳 × 2가지 = ' + rects.length + '개', 'demo-late big')}` },
    { caption: '정답은 폰으로 한 번만 내요.',
      html: `<div class="story-phone mine">나 · 내 폰<b class="reveal-num">${rects.length}개</b>확정</div>` },
    { caption: '가장 먼저 4개를 맞힌 한 사람만 1점을 받아요.',
      html: `${target1}${line(`정답 <b>${rects.length}</b>개`, 'demo-in big')}${line('기회는 문제마다 한 번입니다', 'demo-late hint')}${line('이 그림은 연습용이에요', 'demo-after hint')}` },
  ], { sec: 4.2, title: '움직이는 예시 · 연습용 2×2 판' });
}

export const localKey = (v) => `sq:${v.qNo}:${v.phase}`;

export function reduceLocal(local, msg) {
  const next = { ...local };
  delete next.ask;
  if (msg.k === 'quit?') return { ...next, ask: true };
  if (msg.k === 'quit-no') return next;
  if (msg.k === 'edit') return { ...next, second: msg.second };
  const field = next.second ? 'backup' : 'n';
  const value = next[field] || '';
  if (msg.k === 'd') next[field] = value.length >= 3 ? value : value === '0' ? msg.d : value + msg.d;
  else if (msg.k === 'bs') next[field] = value.slice(0, -1);
  else { next[field] = ''; next.second = false; } // 예비 답에서 지움을 누르면 첫 답만 내는 상태로 돌아간다.
  return next;
}

function entryHtml(v, x, locked, canBuy) {
  const n = x.local.n || '';
  const backup = canBuy ? x.local.backup || '' : '';
  const second = canBuy && !!x.local.second;
  const same = backup !== '' && n !== '' && Number(n) === Number(backup);
  const action = { t: 'answer', q: v.qNo - 1, n: Number(n) };
  if (backup !== '') action.backup = Number(backup);
  const disabled = n === '' || (second && !backup) || same || locked || x.busy;
  const field = (which, text) => `<button class="btn ${which === second ? 'warn' : 'ghost'}" style="flex:1;padding:.35em .1em"
    aria-pressed="${which === second}" data-ui='${attr({ k: 'edit', second: which })}'>${text}</button>`;
  const fields = canBuy ? field(false, `첫 답 ${esc(n || '–')}`) + field(true, `예비 답 ${esc(backup || '–')}`)
    : `<output class="sq-n">${n === '' ? '<i>개수</i>' : esc(n)}</output>`;
  return `<div class="sq-entry">${fields}<button class="btn primary" ${disabled ? 'disabled' : ''}
    data-send='${attr(action)}' data-clear="1">제출</button></div>`;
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

export function phoneHtml(v, pv, x) {
  const mine = v.units.find((u) => u.id === pv.unit);
  const tried = pv.lastTry?.qi === v.qNo - 1 ? pv.lastTry : null;
  const backupNote = tried?.backup !== undefined ? `<p class="hint center">예비 답 ${tried.backup} · ${tried.ok ? '정답' : '오답'} · 갬빗 2개 사용</p>` : '';
  if (pv.passed) return `<div class="panel center"><p class="big">${v.tieBreak ? "2승을 확정했습니다" : "통과했습니다"}</p>${backupNote}<p class="hint">${mine.pass}번째 ${v.tieBreak ? "2승" : "통과"} · 남은 사람들이 끝날 때까지 기다려 주세요</p></div>${unitsHtml(v, x)}`;
  if (pv.quit) return `<div class="panel center"><p class="big">이 게임에서 빠졌습니다</p><p class="hint">남은 사람들이 끝날 때까지 기다려 주세요 · 다음 게임에는 그대로 참가할 수 있습니다</p></div>${unitsHtml(v, x)}`;
  if (!v.q) {
    const box = v.last ? `<div class="panel sq-last"><p class="big">${lastLine(v)}</p>${solutionHtml(v.last, 24)}</div>` : `<div class="panel center"><p class="big">곧 첫 문제가 공개됩니다</p>${v.tieBreak ? "" : `<p class="hint">문제는 모두 ${v.total}개 준비되어 있습니다</p>`}</div>`;
    // 풀이를 다 봤으면 "준비 완료"를 누른다. 통과하지 않은 사람이 모두 누르면 남은 시간을 기다리지 않고 바로 3, 2, 1로 넘어간다. 누르지 않아도 시간이 되면 넘어간다.
    const count = `${(v.ready || []).length} / ${v.readyOf}`;
    const ready = !(v.phase === 'gap' && v.last && v.readyOf > 0) ? ''
      : pv.ready ? `<p class="hint center sq-ready-note">준비 완료 · 다른 사람을 기다리는 중 (${count}) · ${timer(v.gapUntil, x.now, 'calm')} 뒤 ${v.tieStopping ? "결과" : "다음 문제"}</p>`
        : `<button class="btn primary wide sq-ready" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'ready', q: v.qNo - 1 })}'>준비 완료</button>
           <p class="hint center sq-ready-note">모두 누르면 바로 ${v.tieStopping ? "결과" : "다음 문제"}로 넘어갑니다 (${count}) · 누르지 않아도 ${timer(v.gapUntil, x.now, 'calm')} 뒤에 넘어갑니다</p>`;
    return `${backupNote}${box}${ready}${unitsHtml(v, x)}${v.phase === 'gap' && !v.tieBreak ? quitHtml(x) : ''}${gapCount(v, x)}`;
  }
  const locked = pv.lockUntil > x.now;
  const out = !!pv.out;                                                 // 이 문제의 기회를 다 썼다
  const offer = !v.tieBreak && Number.isSafeInteger(x.gb) && x.gb >= 2 && v.units.every((u) => u.members.length === 1);
  const repeated = x.local.backup && x.local.n && x.local.backup === x.local.n;
  const key = (d) => `<button class="key" data-ui='${attr({ k: 'd', d })}'>${d}</button>`;
  const head = `<div class="sq-target">문제 ${v.qNo}${v.tieBreak ? "" : " / " + v.total} · 목표 <b>${v.q.target}</b>${timer(v.q.deadline, x.now)}</div>${gridHtml(v.q.grid, '', Number.isSafeInteger(x.gb))}`;
  if (out) {
    const answer = tried && !tried.ok ? `낸 답 ${tried.n}${eunNeun(tried.n)} ` : '';
    return `<div class="sq-phone">${head}
      <div class="panel bad center"><p>${answer}오답입니다. 이 문제에는 다시 낼 수 없습니다</p>${backupNote}</div>
      <p class="hint center">누가 맞히거나 남은 사람이 모두 틀리면 다음 문제로 넘어갑니다 · 내 정답 ${mine.score} / ${v.need}</p>${v.tieBreak ? '' : quitHtml(x)}</div>`;
  }
  // 숫자판은 두 줄이다. 큰 판이 나와도 판과 숫자판이 한 화면에 들어오게 하려는 것이다.
  return `<div class="sq-phone">${locked ? '' : urgent(v.q.deadline)}
    ${head}
    ${v.tieBreak ? '<p class="hint center">동점 판정 · 3판 2선승 · 갬빗 없음</p>' : ''}
    ${locked ? `<div class="panel bad center"><p>오답입니다. ${timer(pv.lockUntil, x.now)} 뒤에 다시 낼 수 있습니다</p></div>`
    : offer ? `<p class="hint center ${repeated ? 'bad' : ''}">${repeated ? '서로 다른 숫자를 내세요' : '예비 답 채점 때만 갬빗 2개'} · ${x.local.second ? '지움으로 취소' : `내 정답 ${mine.score} / ${v.need}`}</p>`
    : `<p class="hint center">합이 ${v.q.target}${iGa(v.q.target)} 되는 직사각형은 모두 몇 개? · ${v.attempts === 1 ? '기회는 한 번 · ' : ''}내 정답 ${mine.score} / ${v.need}</p>`}
    ${entryHtml(v, x, locked, offer)}
    <div class="keypad">${['1', '2', '3', '4', '5'].map(key).join('')}<button class="key" data-ui='${attr({ k: 'bs' })}'>←</button>${['6', '7', '8', '9', '0'].map(key).join('')}<button class="key word" data-ui='${attr({ k: 'clr' })}'>지움</button></div>
    ${v.tieBreak ? '' : quitHtml(x)}
  </div>`;
}
