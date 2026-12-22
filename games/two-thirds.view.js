// 평균의 3분의 2 화면. 규칙 파일이 추려 준 정보(공개 정보 v, 개인 정보 pv)만으로 그린다.
// 공용 화면: 판·남은 시간, 가운데에 지난 판의 숫자 분포(누가 냈는지 없이 점만), 옆에 이름과 "냄/생각 중" 상태. 누적 차이와 순위는 끝날 때까지 없다.
// 폰: 숫자판으로 0~100을 적고 "이 숫자로 확정"(한 번뿐). 아래에 판마다 내 숫자·기준점·차이와 내 차이 합. 내 기록은 내 폰에만 나온다.

import { esc, attr, timer, countdown, urgent, pagedDemoHtml } from '../ui/dom.js';
import { createState, applyAction, scaledDist, MISS, MAX_PICK, UNIT, shown, DEFAULT_ROUNDS, roundCountText } from './two-thirds.logic.js';

const fix2 = (n) => n.toFixed(2);
/** 기준점(평균의 3분의 2)와 평균. 낸 사람이 없으면 null. 화면용 소수이고, 판정은 규칙 파일이 정수로 한다. */
const targetOf = (r) => (r && r.n ? (2 * r.sum) / (3 * r.n) : null);
const avgOf = (r) => (r && r.n ? r.sum / r.n : null);
/** 소리로 읽을 때: 끝의 0을 떼어 "20" 또는 "20.33"으로. */
const spoken = (x) => String(Number(x.toFixed(2)));
const nameOf = (v, id) => { const p = v.players.find((q) => q.id === id); return p ? p.name : '?'; };

/**
 * 0~100 수직선 위의 점 분포. 같은 숫자는 위로 쌓고, 다섯 개가 넘으면 맨 위에 개수를 적는다(지시서 3절: 겹친 점은 개수 표시).
 * 평균은 점선, 기준점은 굵은 선과 숫자. opts.mark: 강조할 숫자(폰에서 내 숫자), opts.small: 폰·예시용 작은 크기.
 * 이름은 붙이지 않는다(첫 판부터 표적이 되지 않게. 지시서 3절).
 */
export function lineHtml(r, opts = {}) {
  const t = targetOf(r), avg = avgOf(r);
  const counts = new Map();
  for (const x of r.dots) counts.set(x, (counts.get(x) || 0) + 1);
  const STACK = 5;
  // 개수 표시(다섯 명이 넘는 숫자)가 서로 가까우면 겹친다(예: 0과 1에 열 명씩. GPT 검수 G-1213-215619 F: 360px 폰에서 두 열 사이 약 2.8px).
  // 처음에는 하나를 점 위로 올렸지만, 0·1·2처럼 셋이 붙으면 첫째와 셋째가 다시 같은 높이에 온다(재검수 G-1213-224736-2 F 잔여).
  // 그래서 서로 NEAR 안에 있는 표시들은 막대 위에 적지 않고, 수직선 아래 한 줄("0에 6명 · 1에 6명 · 2에 8명")로 모아 적는다.
  const NEAR = 6;
  const many = [...counts.entries()].filter(([, c]) => c > STACK).map(([x]) => x).sort((a, b) => a - b);
  const crowded = new Set(many.filter((x, i) => (i > 0 && x - many[i - 1] < NEAR) || (i < many.length - 1 && many[i + 1] - x < NEAR)));
  const cols = [...counts.entries()].sort((a, b) => a[0] - b[0]).map(([x, c]) => {
    // 내 숫자(opts.mark)는 그 숫자의 점 가운데 맨 아래 하나만 칠한다(같은 숫자를 낸 사람이 여럿이어도 나는 한 명이다)
    const dots = Array.from({ length: Math.min(c, STACK) }, (_, k) => `<i class="tt-dot ${opts.mark === x && k === 0 ? 'me' : ''} ${opts.dotCls || ''}"></i>`).join('');
    const label = c > STACK && !crowded.has(x) ? `<b class="tt-many">${c}</b>` : '';
    return `<span class="tt-col" style="left:${x}%">${label}${dots}</span>`;
  }).join('');
  const crowdLine = crowded.size ? `<p class="tt-crowd">${[...crowded].map((x) => `${x}에 ${counts.get(x)}명`).join(' · ')}</p>` : '';
  const ticks = [0, 20, 40, 60, 80, 100].map((x) => `<span class="tt-tick" style="left:${x}%">${x}</span>`).join('');
  // 이름표가 화면 밖으로 나가지 않게: 평균이 오른쪽 끝 가까이면 이름표를 선 왼쪽에, 기준점이 왼쪽 끝 가까이면 이름표를 선 오른쪽으로 붙인다.
  const avgLine = avg === null ? '' : `<span class="tt-avg ${avg > 72 ? 'flip' : ''} ${opts.avgCls || ''}" style="left:${avg}%"><em>평균 ${fix2(avg)}</em></span>`;
  const tLine = t === null ? '' : `<span class="tt-target ${t < 8 ? 'lo' : ''} ${opts.targetCls || ''}" style="left:${t}%"><em>기준점 ${fix2(t)}</em></span>`;
  return `<div class="tt-line ${opts.small ? 'small' : ''}"><div class="tt-track">${cols}${avgLine}${tLine}</div><div class="tt-ticks">${ticks}</div>${crowdLine}</div>`;
}

/** 기준점에 가장 가까운 숫자(들)와 그 숫자를 낸 사람 수. 이름은 없다. 같은 거리에 두 숫자가 있으면 둘 다(예: 기준점 20.5에 20과 21). */
function nearest(r) {
  const t = targetOf(r);
  if (t === null || !r.dots.length) return null;
  const best = Math.min(...r.dots.map((x) => Math.abs(x - t)));
  const xs = [...new Set(r.dots.filter((x) => Math.abs(Math.abs(x - t) - best) < 1e-9))];
  return { xs, count: r.dots.filter((x) => xs.includes(x)).length };
}
const nearText = (r) => { const n = nearest(r); return n ? `기준점에 가장 가까운 숫자 <b>${n.xs.join('·')}</b> (${n.count}명)` : ''; };

/** 공개한 판의 한 줄 요약: "평균 30.00 × 3분의 2 = 기준점 20.00 · 16명 냄, 1명 안 냄(벌점 101점)". */
function sumLine(r) {
  if (!r.n) return `아무도 내지 않아 기준점이 없습니다 · 모두 벌점 ${MISS}점`;
  return `평균 ${fix2(avgOf(r))}의 3분의 2 = 기준점 <b>${fix2(targetOf(r))}</b> · ${r.n}명 냄${r.miss ? `, ${r.miss}명 안 냄(벌점 ${MISS}점)` : ''}`;
}

/** 이름과 상태(2열). 내는 중에는 "냄"만 보이고 숫자는 어디에도 없다. */
function playersHtml(v, x) {
  return `<ul class="tt-players">${v.players.map((p) => {
    const tag = p.quit ? '<span class="tag quiet">빠짐</span>' : p.away ? '<span class="tag quiet">자리 비움</span>' : v.phase === 'pick' ? (p.done ? '<span class="tag ok">냄</span>' : '<span class="tag quiet">생각 중</span>') : '';
    return `<li class="${p.id === x.me ? 'me' : ''} ${p.quit ? 'gone' : ''}"><span class="who">${esc(p.name)}</span>${tag}</li>`;
  }).join('')}</ul>`;
}

const roundPill = (v) => `<span class="pill">${Math.max(1, Math.min(v.round, v.rounds))} / ${v.rounds}판</span>`;
const doneCount = (v) => { const live = v.players.filter((p) => !p.quit); return `${live.filter((p) => p.done).length} / ${live.length}`; };

// 판이 바뀌거나 제출하면 표시 자체가 사라진다. 5초 경고와 달리 한 번만 알린다.
function reminder(v, x, label) {
  if (v.phase !== 'pick' || !v.players.some(p => !p.quit && !p.done)) return '';
  const ms = v.deadline - x.now;
  return `<span class="tt-reminder" role="alert" data-remind="${v.deadline}" data-lead="30000"${ms > 0 && ms <= 30000 ? '' : ' hidden'}>${label}</span>`;
}

function pickDuration(v) {
  const seconds = Math.ceil(v.pickMs / 1000);
  return [seconds >= 60 && Math.floor(seconds / 60) + '분', seconds % 60 && seconds % 60 + '초'].filter(Boolean).join(' ');
}

/** 폰과 공용 화면 모두 같은 마감 시각을 쓴다. 숫자를 낸 뒤에도 공개 전까지 남은 시간을 보여 준다. */
function pickClock(v, x) {
  return `<div class="tt-clock" role="timer" aria-label="남은 시간"><span>남은 시간</span>${timer(v.deadline, x.now)}</div>`;
}

/** 공개가 끝나면 다음 판이 열리는 시각을 그대로 쓴다. 마지막 결과에는 다음 판이 없다. */
function nextClock(v, x) {
  if (v.phase !== 'show') return '';
  return `<span class="tt-next" role="timer">다음 판까지 ${timer(v.until, x.now, 'calm')}</span>`;
}

/** 판 사이와 첫 판 앞의 3, 2, 1. */
function nextCount(v, x) {
  if (v.phase === 'gap') return countdown(v.until, v.countMs, x.now, `첫 판 · 모두 ${v.rounds}판`);
  if (v.phase === 'show') return countdown(v.until, v.countMs, x.now, `${v.round + 1}판`);
  return '';
}

/** 끝난 뒤: 판마다 기준점과, 사람마다 낸 숫자. 그 판에서 기준점에 가장 가까운 숫자는 색으로 칠한다. 순위와 차이 합은 결과 목록에 있다. */
function finalHtml(v, x) {
  const f = v.final;
  const head = f.rounds.map((h) => `<th>${h.round}</th>`).join('');
  const tRow = f.rounds.map((h) => `<td class="quiet">${h.n ? fix2(targetOf(h)) : '–'}</td>`).join('');
  // 판마다 기준점에 가장 가까운 숫자(near)는 규칙 쪽이 판을 닫을 때의 모두로 구해 보낸다. 화면이 남은 사람만 보고 다시 구하면
  // 가장 가까웠던 사람이 뒤에 빠졌을 때 다른 칸이 칠해지기 때문이다(GPT 검수 G-1213-215619 E). 같은 거리면 여럿을 칠한다.
  // 순위(rank)가 없으면(아무도 한 번도 안 낸 경기) 순위 자리에 '–'를 적는다(같은 검수 D: 결과 목록에는 순위가 없는데 표에만 순위가 나오던 것).
  const rows = f.table.map((r) => `<tr class="${r.id === x.me ? 'me' : ''}"><th>${r.rank ? `${r.rank}.` : '–'} ${esc(nameOf(v, r.id))}</th>${r.xs.map((p, i) => {
    if (p === null) return '<td class="quiet">–</td>';
    const near = (f.rounds[i].near || []).includes(p);
    return `<td class="${near ? 'win' : ''}">${p}</td>`;
  }).join('')}<td><b>${r.rank ? shown(r.dist) : '–'}</b></td></tr>`).join('');
  const lastH = v.last;
  return `<header class="g-head"><h2>평균의 3분의 2</h2><span class="pill">전체 공개</span></header>
    ${lastH && lastH.n ? `<div class="tt-final-last"><p class="hint">${lastH.round}판 · ${sumLine(lastH)}</p>${lineHtml(lastH, { small: true })}</div>` : ''}
    <div class="tt-scroll"><table class="tt-final"><thead><tr><th>판</th>${head}<th>누적 벌점</th></tr><tr><th class="quiet">기준점</th>${tRow}<td></td></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="hint">각 칸은 그 판에 낸 숫자입니다. 색이 있는 칸은 기준점에 가장 가까운 숫자이고, – 는 안 낸 판입니다(벌점 ${MISS}점). 게임에서 빠진 사람은 표에 없습니다.</p>`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  let stage;
  if (v.phase === 'pick') {
    const prev = v.last ? `<div class="tt-prev"><p class="hint">${v.last.round}판 결과 · ${sumLine(v.last)}</p>${lineHtml(v.last, { small: true })}</div>` : '';
    stage = `<div class="panel center tt-stage"><p>대화하면서 언제든 0부터 100까지 숫자 하나를 몰래 내세요.</p>
      <p class="hint">내 숫자도 평균에 들어가요. 그 평균의 3분의 2에 가까울수록 유리해요.</p>
      <p><b class="big">낸 사람 ${doneCount(v)}</b><span class="hint"> · 모두 확정하면 바로 공개해요.</span></p>
      ${pickClock(v, x)}</div>${prev}`;
  } else if (v.phase === 'show' && v.last) {
    stage = `<div class="panel tt-stage tt-reveal"><p class="tt-sum">${sumLine(v.last)}</p>${lineHtml(v.last)}<p class="tt-near">${nearText(v.last)}</p></div>`;
  } else {
    stage = `<div class="panel center tt-stage"><p class="big">곧 첫 판을 시작합니다</p><p class="hint">모두 ${v.rounds}판 · 판마다 ${pickDuration(v)} 안에 숫자 하나</p></div>`;
  }
  const head = `<header class="g-head"><h2>평균의 3분의 2</h2>${roundPill(v)}${nextClock(v, x)}${x.me == null ? reminder(v, x, '제출 마감 임박') : ''}<span class="pill quiet">내 벌점은 각자 폰에서 · 순위는 마지막에 공개</span></header>`;
  return `${head}<div class="g-cols"><div>${stage}</div><aside>${playersHtml(v, x)}</aside></div>${nextCount(v, x)}`;
}

/** 판마다 공개된 평균과 기준점만 읽는다. 중간 순위나 사람별 숫자는 말하지 않는다. */
function roundAnnouncement(r, last = false) {
  if (!r) return null;
  const round = last ? '마지막 판' : r.round + '판';
  const reminder = r.round === 1 && !last ? '평균의 3분의 2인 ' : '';
  const text = r.n ? `${round} 평균은 ${spoken(avgOf(r))}입니다. ${reminder}기준점은 ${spoken(targetOf(r))}입니다.` : '아무도 숫자를 내지 않았습니다.';
  return { key: `r${r.round}`, text };
}

export function announce(v) {
  if (v.phase === 'gap' && v.round === 0) return { key: 'start', text: '첫 판입니다. 폰에서 숫자를 골라 확정해 주세요.' };
  return v.phase === 'show' ? roundAnnouncement(v.last) : null;
}

// 마지막 판은 공개 화면을 건너뛴다. 중도 종료로 직전 판을 다시 읽지 않는다.
export function announceResult(v) {
  return v.phase === 'over' && v.end === 'done' ? roundAnnouncement(v.last, true) : null;
}

/** 공용 화면의 "참가자 빼기"에 띄울 사람들: 아직 빠지지 않은 사람. */
export function dropList(v) {
  if (v.phase === 'over') return [];
  return v.players.filter((p) => !p.quit).map((p) => ({ uid: p.id, name: p.name, note: p.away ? '자리 비움' : '' }));
}

/** 공용 화면의 "대신 진행". 내는 중이면 지금까지 낸 것으로 공개하므로(안 낸 사람은 차이 101) 두 번 눌러야 실행된다. */
export function forceInfo(v) {
  if (v.phase === 'pick') return { label: '이 판 지금 공개', confirm: true };
  if (v.phase === 'gap') return { label: '바로 시작' };
  if (v.phase === 'show') return { label: '바로 다음 판' };
  return null;
}

export const localKey = (v) => `tt:${v.round}:${v.phase}`;

/** 폰의 숫자판. 적고 있는 숫자는 폰에만 있고, "이 숫자로 확정"을 눌러야 보내진다. 세 자리까지(100이 가장 크다). */
export function reduceLocal(local, msg) {
  const n = local.n || '';
  if (msg.k === 'd') return { n: n.length >= 3 ? n : n === '0' ? msg.d : n + msg.d };
  if (msg.k === 'bs') return { n: n.slice(0, -1) };
  return { n: '' };
}

/** 내 지난 판들. 판마다 내 숫자와 벌점, 위에 누적 벌점. */
function myHistHtml(v, pv) {
  if (!pv.hist.length) return '';
  const rows = pv.hist.slice().reverse().map((h) => `<li><span class="quiet">${h.round}판</span><span>${h.x === null ? '안 냄' : `낸 숫자 <b>${h.x}</b>`}</span><span class="tt-d">벌점 ${shown(h.d)}점</span></li>`).join('');
  return `<div class="panel tt-mine"><p>내 누적 벌점 <b class="tt-total">${shown(pv.total)}점</b><span class="hint"> · 적을수록 유리해요</span></p><ol class="tt-hist">${rows}</ol></div>`;
}

export function phoneHtml(v, pv, x) {
  if (pv.quit) return `<div class="panel center"><p class="big">이 게임에서 빠졌습니다</p><p class="hint">남은 사람들이 끝날 때까지 기다려 주세요 · 다음 게임에는 그대로 참가할 수 있습니다</p></div>`;
  const status = `<p class="status">${roundPill(v)}${nextClock(v, x)}</p>`;
  if (v.phase === 'pick') {
    if (pv.mine !== null) {
      return `${status}<div class="panel center tt-done"><p class="hint">${v.round}판에 낸 숫자</p><p class="tt-big">${pv.mine}</p>
        <p class="hint">낸 사람 ${doneCount(v)} · 모두 내거나 시간이 끝나면 공개해요.</p></div>${pickClock(v, x)}${myHistHtml(v, pv)}`;
    }
    const n = x.local.n || '';
    const over = n !== '' && Number(n) > MAX_PICK;
    const key = (d) => `<button class="key" data-ui='${attr({ k: 'd', d })}'>${d}</button>`;
    const pending = !x.busy && v.players.some(p => p.id === x.me && !p.quit && !p.done);
    return `${pending ? urgent(v.deadline) : ''}<p class="status">${roundPill(v)}${pending ? reminder(v, x, '마감 임박 · 확정하세요') : ''}</p>
      <p class="center tt-guide">대화하면서 숫자 하나를 확정하세요.<br>숫자들의 평균 × <b>2/3</b>에 가까울수록 유리해요.</p>
      <div class="sq-entry tt-entry"><output class="sq-n">${n === '' ? '<i>0~100</i>' : esc(n)}</output>
        <button class="btn primary" ${n === '' || over || x.busy ? 'disabled' : ''} data-send='${attr({ t: 'pick', r: v.round, x: Number(n) })}' data-clear="1">이 숫자로 확정</button></div>
      ${over ? '<p class="hint bad center">100보다 클 수 없습니다</p>' : `<p class="hint center">확정하면 바꿀 수 없어요 · 안 내면 벌점 ${MISS}점</p>`}
      <div class="keypad">${['1', '2', '3', '4', '5'].map(key).join('')}<button class="key" data-ui='${attr({ k: 'bs' })}'>←</button>${['6', '7', '8', '9', '0'].map(key).join('')}<button class="key word" data-ui='${attr({ k: 'clr' })}'>지움</button></div>
      ${pickClock(v, x)}${myHistHtml(v, pv)}`;
  }
  if (v.phase === 'show' && v.last) {
    const me = pv.hist.length ? pv.hist[pv.hist.length - 1] : null;
    const mine = me && me.round === v.last.round ? (me.x === null ? `안 냈습니다 · 벌점 ${MISS}점` : `내 숫자 <b>${me.x}</b> · 벌점 <b>${shown(me.d)}점</b>`) : '';
    return `${status}<div class="panel tt-reveal"><p class="hint">${v.last.round}판 공개</p><p>${sumLine(v.last)}</p>${lineHtml(v.last, { small: true, mark: me && me.round === v.last.round ? me.x : null })}<p class="tt-near">${nearText(v.last)}</p>${mine ? `<p class="big center">${mine}</p>` : ''}</div>${myHistHtml(v, pv)}${nextCount(v, x)}`;
  }
  return `${status}<div class="panel center"><p class="big">곧 첫 판을 시작합니다</p><p class="hint">모두 ${v.rounds}판 · 판마다 ${pickDuration(v)} 안에 0부터 100까지 숫자 하나</p></div>${nextCount(v, x)}`;
}

// 읽어 주는 예시와 같은 한 판을 실제 게임 규칙으로 채점한다. 평균 60, 기준점 40.
const DEMO = [35, 40, 45, 60, 65, 70, 75, 90];

function demoRound() {
  const players = DEMO.map((_, i) => ({ id: 'p' + i, name: String.fromCharCode(65 + i) }));
  const st = createState({ players, seed: 1, now: 0 });
  const act = (pid, a) => { const r = applyAction(st, pid, a, { now: 1000 }); if (!r.ok) throw new Error(`평균의 3분의 2 예시: ${r.error}`); };
  act('@host', { t: 'force' });                                         // 첫 판 열기
  DEMO.forEach((x, i) => act('p' + i, { t: 'pick', r: 1, x }));        // 모두 내면 바로 공개된다
  return st.hist[0];
}

export function rulesHtml(n, cfg = {}) {
  const rounds = cfg.rounds ?? DEFAULT_ROUNDS;
  const h = demoRound();
  const r = { n: h.n, sum: h.sum, miss: 0, dots: h.xs.slice().sort((a, b) => a - b) };
  const points = x => scaledDist(x, h.n, h.sum) / UNIT;
  const avg = avgOf(r), target = targetOf(r), mine = 45, d = points(mine);
  if (avg !== 60 || target !== 40 || points(40) !== 0 || points(35) !== d || d !== 5 || MISS !== 101) throw new Error('평균의 3분의 2 예시: 결과가 어긋남');
  const trail = '평균 ' + avg + ' → 기준점 ' + target;
  const plot = (step, x) => `<div class="story-axis">
    ${step >= 4 ? `<i class="mean" style="left:${avg}%"></i>` : ''}
    ${step >= 5 ? `<i class="target" style="left:${target}%"></i>` : ''}
    ${r.dots.map(v => `<b style="left:${v}%" class="${v === mine ? 'mine' : ''}"><small>${v === mine ? '나' : ''}</small></b>`).join('')}
    ${x ? `<em class="gap" style="left:${Math.min(x, target)}%;width:${points(x)}%"></em>` : ''}
    <span>0</span><span>100</span></div>`;
  const shot = (caption, html, sec = 4) => ({ caption, html, sec });
  return pagedDemoHtml([
    shot('매 판 0부터 100까지 숫자 하나를 몰래 내요. 저는 45를 골랐어요. 한 번 확정하면 바꿀 수 없어요.',
      '<div class="story-phone mine">내 폰 · 0~100<b class="reveal-num">45</b><small>이 숫자로 확정</small></div><small>2분 30초 · 확정하면 바꿀 수 없어요</small>'),
    shot('2분 30초 안에 내지 않으면 평균에서 빠져요.', '<div class="story-phone">제한 시간<b class="loss">0:00</b>미제출 · 평균에서 제외</div>'),
    shot(`지난 판까지 7점이었다면 벌점 ${MISS}점이 추가돼요. 그러면 합계는 ${7 + MISS}점이에요.`,
      `<small>낸 숫자 없음 · 평균에서 제외</small><div class="story-pair"><div class="mine">45로 확정<b>7 + ${d}</b><strong>${7 + d}점</strong></div><div>미제출<b>7 + ${MISS}</b><strong class="loss reveal-num">${7 + MISS}점</strong></div></div>`, 7),
    shot('이번에는 여덟 명 모두 냈어요. 결과는 바로 공개되지만 이름 없이 점으로만 보여요.', plot(3) + '<small>이름은 가려져요 · 초록 점은 설명에서만 표시</small>'),
    shot(`여덟 숫자의 합 ${r.sum}을 8로 나누면 평균은 ${avg}이에요.`,
      `<small>${r.sum} ÷ ${r.n}</small>${plot(4)}<strong class="reveal-num">평균 ${avg}</strong>`),
    shot(`평균 ${avg}의 3분의 2, 바로 ${target}이 기준점이에요.`,
      `<small>평균 ${avg} ÷ 3 = ${avg / 3} → × 2</small>${plot(5)}<strong class="reveal-num">기준점 ${target}</strong>`, 5),
    shot(`제가 낸 ${mine}는 ${target}보다 ${d}만큼 크죠. 벌점은 ${d}점이에요.`,
      `<small>${trail}</small>${plot(6, mine)}<strong>${mine} − ${target} = <b class="reveal-num loss">벌점 ${d}점</b></strong>`, 6),
    shot(`같은 판에 35를 낸 사람도 벌점은 ${d}점이에요.`,
      `<small>${trail}</small>${plot(7, 35)}<strong>${target} − 35 = <b class="reveal-num loss">벌점 ${points(35)}점</b></strong>`, 5),
    shot(`지난 판까지 7점에 이번 벌점 ${d}점을 더하면 합계는 ${7 + d}점이에요.`,
      `<small>내 폰에서 확인</small><div class="story-pair"><div class="mine">45로 확정<b>7점 + ${d}점</b><strong>합계 ${7 + d}점</strong></div><div>미제출<b>7 + ${MISS}</b><strong>${7 + MISS}점</strong></div></div>`, 5),
    shot(roundCountText(rounds) + ' 판의 벌점 합계가 가장 적으면 이깁니다.',
      '<div class="story-rounds">' + '<i></i>'.repeat(rounds) + '</div><strong>' + rounds + '판 · 벌점 합계가 적은 순</strong><small>순위는 마지막에 함께 확인해요</small>', 4),
    shot('매 판 2분 30초 동안 대화하면서 언제든 숫자를 내세요. 모두 확정하면 바로 공개해요.',
      '<strong>2:30</strong><small>대화와 숫자 제출 · 모두 확정하면 바로 공개</small>', 6),
    shot('30초가 남으면 공용 화면에서 한 번 알려요. 아직 내지 않은 분의 휴대폰에도 알림이 옵니다.',
      '<small>마감 30초 전 알림</small><strong>0:30</strong><div class="story-pair"><div>공용 화면<b>음성 한 번</b></div><div>미확정자 폰<b>알림 · 진동</b></div></div>', 7),
  ], '움직이는 예시 · 여덟 명이 낸 한 판');
}
