// 혼자 숫자 화면. 규칙 파일이 추려 준 정보(공개 정보 v, 개인 정보 pv)만으로 그린다.
// 공용 화면: 판·남은 시간·낸 사람 수, 공개 때는 숫자마다 몇 명이 냈는지 막대(누가 냈는지 없이)와 혼자 낸 숫자의 점수. 모두의 총점은 열 판이 끝나야 나온다.
// 폰: 1~N 숫자판(칸마다 "혼자면 +점")에서 고르고 "확정"(한 번뿐). 고르는 동안은 바꿀 수 있다(폰에만 있음). 아래에 판마다 내 숫자·점수와 내 총점.
// 근거: docs/ai/gpt/G-1213-204441-혼자-숫자-지시서.md 3절(공용 2열 10행, 숫자별 인원 막대와 단독 점수, 누적은 마지막에만, 폰 4열×5행 숫자와 예상 점수).

import { esc, attr, timer, countdown, urgent, pagedDemoHtml } from '../ui/dom.js';
import { createState, applyAction, countsOf, pointsFor } from './lone-number.logic.js';

const live = (v) => v.players.filter((p) => !p.quit);
/** players 자리 번호 i의 사람이 든 다시 고르기 묶음 번호(없으면 −1). 공개 정보는 크기를 줄이려고 id 대신 자리 번호를 쓴다. */
const groupOf = (v, i) => (v.po ? v.po.groups.findIndex((g) => g.includes(i)) : -1);

/** 혼자 낸 숫자들(작은 것부터)과 그 점수. */
const solos = (counts, N) => counts.map((c, i) => (c === 1 ? { x: i + 1, pts: N + 1 - (i + 1) } : null)).filter(Boolean);

/**
 * 숫자마다 몇 명이 냈는지 막대. 혼자 낸 숫자는 민트색에 "+점", 겹친 숫자는 붉은 회색에 "겹침", 아무도 안 낸 숫자는 빈칸.
 * opts.mark: 강조할 숫자(폰에서 내 숫자), opts.small: 폰·예시용.
 * 예시용: opts.plain(색 없이 막대만), opts.plainSolo(혼자 낸 막대만 색 없이), opts.hidePts / opts.hideDup(점수·"겹침" 글자 숨김),
 * opts.ptsCls / opts.dupCls(점수·"겹침" 글자에만 붙일 클래스. 예: 나중에 나타나게 하는 demo-late).
 * 이름은 붙이지 않는다(누가 냈는지는 보여 주지 않는다. 지시서).
 */
export function barsHtml(counts, N, opts = {}) {
  const max = Math.max(1, ...counts);
  const cols = counts.map((c, i) => {
    const x = i + 1;
    const kind = c === 1 ? 'solo' : c > 1 ? 'dup' : 'none';
    const cls = opts.plain || (opts.plainSolo && kind === 'solo') ? '' : kind;
    const h = c ? Math.max(12, Math.round((c / max) * 100)) : 0;
    const top = c === 1 ? (opts.hidePts ? '' : `<em class="ln-pts ${opts.ptsCls || ''}">+${N + 1 - x}</em>`)
      : c > 1 ? (opts.hideDup ? '' : `<em class="ln-dupn ${opts.dupCls || ''}">겹침</em>`) : '';
    return `<span class="ln-col ${cls} ${opts.mark === x ? 'me' : ''}"><span class="ln-barbox">${top}${c ? `<i class="ln-bar" style="height:${h}%"><b>${c}</b></i>` : ''}</span><span class="ln-x">${x}</span></span>`;
  }).join('');
  return `<div class="ln-bars ${opts.small ? 'small' : ''}" style="--n:${N}">${cols}</div>`;
}

/** 공개한 판의 한 줄 요약: "혼자 낸 숫자 3개 · 가장 작은 것 2(+16점) · 15명 냄, 2명 안 냄". */
function sumLine(r, N) {
  const s = solos(r.counts, N);
  const who = `${r.n}명 냄${r.miss ? `, ${r.miss}명 안 냄` : ''}`;
  if (!r.n) return '아무도 내지 않았습니다 · 모두 0점';
  if (!s.length) return `혼자 낸 숫자가 없습니다 · 모두 0점 · ${who}`;
  return `혼자 낸 숫자 ${s.length}개 · 가장 작은 것 <b>${s[0].x}</b>(+${s[0].pts}점) · ${who}`;
}

/** 이름과 상태(2열 10행). 내는 중에는 "냄"만 보이고 숫자는 어디에도 없다. 다시 고르기 중에는 고르는 사람만 상태를 붙인다. */
function playersHtml(v, x) {
  const picking = v.phase === 'pick' || v.phase === 'playoff';
  return `<ul class="tt-players">${v.players.map((p) => {
    const inPo = v.phase !== 'playoff' || groupOf(v, v.players.indexOf(p)) >= 0;
    const tag = p.quit ? '<span class="tag quiet">빠짐</span>' : p.away ? '<span class="tag quiet">자리 비움</span>'
      : picking && inPo ? (p.done ? '<span class="tag ok">냄</span>' : '<span class="tag quiet">생각 중</span>') : '';
    return `<li class="${p.id === x.me ? 'me' : ''} ${p.quit ? 'gone' : ''}"><span class="who">${esc(p.name)}</span>${tag}</li>`;
  }).join('')}</ul>`;
}

/**
 * 열 판이 끝난 뒤의 총점표(점수가 높은 순). 같은 묶음(총점·혼자 횟수가 같은 사람들)은 "다시 고르기"로 묶어 보여 준다.
 * 아직 다시 고르기 전이면 묶음 안의 순서는 정해지지 않았으므로 등수 대신 점수만 적는다.
 */
function scoresHtml(v, x) {
  // 다시 고르기를 닫은 뒤에는 그 점수까지 반영해 늘어놓는다(그래도 같으면 추첨이고, 추첨 결과는 끝난 뒤 순위표에 나온다)
  const poPts = (i) => { const g = groupOf(v, i); return g >= 0 && v.po.pts ? v.po.pts[g][v.po.groups[g].indexOf(i)] ?? 0 : 0; };
  const rows = v.players.map((p, i) => ({ p, i, score: v.scores[i][0], solo: v.scores[i][1] })).filter((r) => !r.p.quit)
    .sort((a, b) => b.score - a.score || b.solo - a.solo || poPts(b.i) - poPts(a.i));
  // 열한 명 이상이면 공용 화면 오른쪽 칸에 한 줄씩으로는 다 들어가지 않는다(17명 시험에서 TV 아래로 70px 넘침).
  // 그때는 두 줄로 나누되 왼쪽 줄을 위에서 아래로 다 채운 뒤 오른쪽 줄로 넘어가게 해(grid-auto-flow: column) 순위를 위→아래로 읽게 한다.
  const two = rows.length > 10;
  return `<ol class="ln-scores ${two ? 'two' : ''}"${two ? ` style="--rows:${Math.ceil(rows.length / 2)}"` : ''}>${rows.map((r) => {
    const g = groupOf(v, r.i);
    return `<li class="${r.p.id === x.me ? 'me' : ''} ${g >= 0 ? 'tie' : ''}"><span class="who">${esc(r.p.name)}</span><span class="ln-sc"><b>${r.score}</b>점 · 혼자 ${r.solo}번</span>${g >= 0 ? `<span class="tag">다시${v.po.groups.length > 1 ? ' ' + (g + 1) : ''}</span>` : ''}</li>`;
  }).join('')}</ol>`;
}

const roundPill = (v) => `<span class="pill">${Math.max(1, Math.min(v.round, v.rounds))} / ${v.rounds}판</span>`;
const doneCount = (v) => { const ps = live(v); return `${ps.filter((p) => p.done).length} / ${ps.length}`; };
const isFinalShow = (v) => v.phase === 'show' && v.round >= v.rounds && v.po;
/** 다시 고르기에서 숫자를 내야 하는 사람(남은 사람이 둘 이상인 묶음의 남은 사람). */
const poNeed = (v) => (v.po ? v.po.groups.flatMap((g) => { const ps = g.map((i) => v.players[i]).filter((p) => !p.quit); return ps.length >= 2 ? ps : []; }) : []);

/** 판 사이와 첫 판 앞의 3, 2, 1. */
function nextCount(v, x) {
  if (v.phase === 'gap') return countdown(v.until, v.countMs, x.now, `첫 판 · 모두 ${v.rounds}판`);
  if (v.phase === 'show') return countdown(v.until, v.countMs, x.now, isFinalShow(v) ? '동점 다시 고르기' : `${v.round + 1}판`);
  if (v.phase === 'pshow') return countdown(v.until, v.countMs, x.now, '최종 결과');
  return '';
}

/**
 * 다시 고르기 묶음 카드. 닫힌 뒤(xs가 있을 때)는 각자 낸 숫자와 점수를 함께 보여 준다.
 * phone: 폰에서 그릴 때. 폰은 너비가 좁아 여러 열로 나누면 한 칸이 약 56px(360px 폰, 네 열)이 되어 이름과 판정이 읽히지 않는다.
 *        그래서 폰은 언제나 한 열로 그린다(GPT 재검수 G-1213-234454 L2a). 내 결과는 phoneHtml이 맨 위에 따로 보여 준다.
 * 공용 화면은 묶음이 넷 이상이면(예: 두 명씩 열 묶음) 카드를 작게 해 한 줄에 네 개씩 놓는다(같은 검수 L2b: 큰 카드 세 개씩 네 줄이면 1366×768 아래로 밀림).
 */
function groupsHtml(v, x, phone = false) {
  const po = v.po;
  const many = !phone && po.groups.length >= 4;
  return `<div class="ln-groups${many ? ' many' : ''}">${po.groups.map((g, gi) => {
    const hi = po.his[gi];
    const ps = g.map((i) => v.players[i]).filter((p) => !p.quit);
    const rows = g.map((i, k) => {
      const p = v.players[i];
      let right = '';
      if (p.quit) right = '<span class="tag quiet">빠짐</span>';
      else if (po.xs) {
        const xx = po.xs[gi][k], pts = po.pts[gi][k];
        right = ps.length < 2 ? '<span class="quiet">혼자 남아 그대로</span>'
          : xx === null ? '<span class="quiet">안 냄 · 맨 뒤</span>'
          // 작은 카드(many)에서는 점수를 빼고 "혼자"만 적어 이름 자리를 넓힌다. 다시 고르기 점수는 총점에 더하지 않고 묶음 안 순서만 정하며,
          // 그 순서는 혼자 낸 숫자가 작은 순서와 같으므로 숫자만 보여도 정보가 줄지 않는다.
          : pts > 0 ? `<b class="ln-x-big">${xx}</b> <span class="ln-plus">${many ? '혼자' : `혼자 · ${pts}`}</span>` : `<b class="ln-x-big">${xx}</b> <span class="quiet">겹침</span>`;
      } else if (v.phase === 'playoff' && ps.length >= 2) right = p.done ? '<span class="tag ok">냄</span>' : '<span class="tag quiet">생각 중</span>';
      return `<li class="${p.id === x.me ? 'me' : ''}"><span class="who">${esc(p.name)}</span>${right}</li>`;
    }).join('');
    // 묶음이 크면(예: 20명이 열 판 내내 같은 숫자를 내 한 묶음) 한 줄씩 늘어놓으면 공용 화면 아래 조작 줄 밑으로 사람이 가려진다(GPT 검수 G-1213-224736 L2).
    // 다섯 명마다 한 열씩(최대 네 열) 나누고, 세 열 이상이면 카드를 화면 너비로 펼친다.
    const cols = phone ? 1 : Math.min(4, Math.ceil(g.length / 5));
    const size = cols >= 3 ? 'wide' : cols === 2 ? 'mid' : '';
    return `<div class="panel ln-group ${size}"><p class="hint">${po.groups.length > 1 ? `묶음 ${gi + 1} · ` : ''}1~${hi} 중 하나</p><ul${cols > 1 ? ` class="cols" style="--cols:${cols}"` : ''}>${rows}</ul></div>`;
  }).join('')}</div>`;
}

/**
 * 폰의 다시 고르기 결과 맨 위에 보여 줄 "내 결과" 한 줄. 명단에서 내 이름을 찾지 않아도 되게(GPT 재검수 G-1213-234454 L2a).
 * 다시 고르기에 없던 사람(동점이 아니었던 사람)은 빈 문자열.
 */
function myPlayoffLine(v, x) {
  const po = v.po;
  const me = v.players.findIndex((p) => p.id === x.me);
  const gi = po.groups.findIndex((g) => g.includes(me));
  if (me < 0 || gi < 0 || !po.xs) return '';
  const k = po.groups[gi].indexOf(me);
  const alive = po.groups[gi].filter((i) => !v.players[i].quit).length;
  const xx = po.xs[gi][k], pts = po.pts[gi][k];
  // 혼자 낸 사람이 여럿이면 그중에서도 작은 숫자가 앞서므로 "앞섭니다"라고 단정하지 않는다. 안 낸 사람이 여럿이면 그들끼리는 추첨이라 "맨 뒤"도 쓰지 않는다
  // (GPT 3차 검수 G-1214-003912 L2a 문구). 정확한 순위는 곧 나오는 최종 결과 화면에서 본다.
  const body = alive < 2 ? '혼자 남아 순서 그대로'
    : xx === null ? '안 냈습니다 · 겹친 사람 다음'
    : pts > 0 ? `내 숫자 <b>${xx}</b> · 혼자` : `내 숫자 <b>${xx}</b> · 겹침`;
  return `<p class="big center ln-mine">${body}</p>`;
}

/** 끝난 뒤: 사람마다 판별로 낸 숫자. 혼자였던 칸은 민트색. 오른쪽에 총점·혼자 횟수(다시 고르기를 했으면 그 점수도). */
function finalHtml(v, x) {
  const f = v.final;
  const R = f.counts.length;
  const head = Array.from({ length: R }, (_, i) => `<th>${i + 1}</th>`).join('');
  const hasPo = f.table.some((r) => r.po !== null);
  const rows = f.table.map((r) => `<tr class="${v.players[r.i].id === x.me ? 'me' : ''}"><th>${r.rank ? `${r.rank}.` : '–'} ${esc(v.players[r.i].name)}</th>${r.xs.map((p, i) => {
    if (p === null) return '<td class="quiet">–</td>';
    return `<td class="${f.counts[i][p - 1] === 1 ? 'win' : ''}">${p}</td>`;
  }).join('')}<td><b>${r.score}</b></td><td class="quiet">${r.solo}</td>${hasPo ? `<td class="quiet">${r.po === null ? '' : r.po}</td>` : ''}</tr>`).join('');
  const end = v.end === 'one' ? '<p class="hint">한 사람만 남아 일찍 끝났습니다.</p>' : '';
  return `<header class="g-head"><h2>혼자 숫자</h2><span class="pill">전체 공개</span></header>${end}
    <div class="tt-scroll"><table class="tt-final ln-final"><thead><tr><th>판</th>${head}<th>점수</th><th>혼자</th>${hasPo ? '<th>다시</th>' : ''}</tr></thead><tbody>${rows}</tbody></table></div>
    <p class="hint">숫자는 그 판에 낸 숫자입니다. – 는 안 냄, 색이 있는 칸은 혼자 낸 숫자(점수를 받은 칸)입니다. 빠진 사람은 표에 없습니다.</p>`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  let stage, aside = playersHtml(v, x);
  if (v.phase === 'pick') {
    const prev = v.last ? `<div class="tt-prev"><p class="hint">${v.last.round}판 결과 · ${sumLine(v.last, v.N)}</p>${barsHtml(v.last.counts, v.N, { small: true })}</div>` : '';
    stage = `<div class="panel center tt-stage"><p class="hint">1부터 ${v.N}까지 정수 하나를 폰으로 몰래 내세요</p>
      <p class="tt-clock">${timer(v.deadline, x.now, 'xl')}</p>
      <p class="big">낸 사람 ${doneCount(v)}</p><p class="hint">나 혼자 낸 숫자만 점수 · 작을수록 큽니다 · 모두 내면 바로 공개합니다</p></div>${prev}`;
  } else if (v.phase === 'show' && v.last) {
    const tail = isFinalShow(v) ? `<p class="ln-note">열 판이 끝났습니다. 점수와 혼자 횟수가 같은 사람은 그 사람들끼리 한 번 더 고릅니다.</p>` : '';
    stage = `<div class="panel tt-stage tt-reveal"><p class="tt-sum">${v.last.round}판 · ${sumLine(v.last, v.N)}</p>${barsHtml(v.last.counts, v.N)}${tail}</div>`;
    if (v.scores) aside = scoresHtml(v, x);
  } else if (v.phase === 'playoff') {
    const ps = poNeed(v);
    stage = `<div class="panel center tt-stage"><p class="hint">동점인 사람끼리 한 번 더 고릅니다 · 혼자 낸 작은 숫자가 앞섭니다</p>
      <p class="tt-clock">${timer(v.deadline, x.now, 'xl')}</p>
      <p class="big">낸 사람 ${ps.filter((p) => p.done).length} / ${ps.length}</p><p class="hint">다른 묶음과는 같은 숫자를 내도 겹치지 않습니다 · 이 점수는 총점에 더하지 않습니다</p></div>${groupsHtml(v, x)}`;
    aside = scoresHtml(v, x);
  } else if (v.phase === 'pshow') {
    stage = `<div class="panel tt-stage"><p class="tt-sum">다시 고르기 결과 · 혼자 낸 작은 숫자 → 겹친 사람 → 안 낸 사람 순</p>${groupsHtml(v, x)}</div>`;
    aside = scoresHtml(v, x);
  } else {
    stage = `<div class="panel center tt-stage"><p class="big">곧 첫 판을 시작합니다</p><p class="hint">모두 ${v.rounds}판 · 판마다 1부터 ${v.N}까지 숫자 하나</p></div>`;
  }
  const label = v.phase === 'show' ? `<span class="pill quiet">${v.round}판 공개</span><span>${isFinalShow(v) ? '다시 고르기' : '다음 판'}까지 ${timer(v.until, x.now)}</span>` : v.phase === 'playoff' || v.phase === 'pshow' ? '<span class="pill quiet">동점 다시 고르기</span>' : '';
  const head = `<header class="g-head"><h2>혼자 숫자</h2>${roundPill(v)}${label}<span class="pill quiet">${v.scores ? '총점 공개' : '내 점수는 각자 폰에서'}</span></header>`;
  return `${head}<div class="g-cols"><div>${stage}</div><aside>${aside}</aside></div>${nextCount(v, x)}`;
}

/** 공용 화면이 소리 내어 읽을 안내. 시작, 판마다 공개, 다시 고르기 알림과 그 결과. */
export function announce(v) {
  if (v.phase === 'gap' && v.round === 0) return { key: 'start', text: '혼자 숫자를 시작합니다.' };
  if (v.phase === 'show' && v.last) {
    if (isFinalShow(v)) return { key: `r${v.last.round}`, text: `${v.last.round}판 결과입니다. 동점인 사람들은 한 번 더 고릅니다.` };
    const s = solos(v.last.counts, v.N);
    return { key: `r${v.last.round}`, text: !v.last.n ? '아무도 숫자를 내지 않았습니다.' : s.length ? `${v.last.round}판, 혼자 낸 가장 작은 숫자는 ${s[0].x}입니다.` : `${v.last.round}판은 혼자 낸 숫자가 없습니다.` };
  }
  if (v.phase === 'pshow') return { key: 'pshow', text: '다시 고르기 결과입니다.' };
  return null;
}

/** 공용 화면의 "참가자 빼기"에 띄울 사람들: 아직 빠지지 않은 사람. */
export function dropList(v) {
  if (v.phase === 'over') return [];
  return v.players.filter((p) => !p.quit).map((p) => ({ uid: p.id, name: p.name, note: p.away ? '자리 비움' : '' }));
}

/** 공용 화면의 "대신 진행". 내는 중이면 지금까지 낸 것으로 공개하므로(안 낸 사람은 0점) 두 번 눌러야 실행된다. */
export function forceInfo(v) {
  if (v.phase === 'pick') return { label: '이 판 지금 공개', confirm: true };
  if (v.phase === 'playoff') return { label: '다시 고르기 지금 공개', confirm: true };
  if (v.phase === 'gap') return { label: '바로 시작' };
  if (v.phase === 'show') return { label: isFinalShow(v) ? '바로 다시 고르기' : '바로 다음 판' };
  if (v.phase === 'pshow') return { label: '바로 결과' };
  return null;
}

export const localKey = (v) => `ln:${v.round}:${v.phase}`;

/**
 * 폰의 고르는 중인 숫자(폰에만 있고 "확정"을 눌러야 보내진다. 확정 전에는 몇 번이고 바꿀 수 있다. 지시서).
 * 숫자판 칸을 누르면 {k:'sel', x}, 다시 고르기 범위가 20을 넘을 때 쓰는 숫자 키는 {k:'d'}/{k:'bs'}/{k:'clr'}.
 */
export function reduceLocal(local, msg) {
  const n = local.n || '';
  if (msg.k === 'sel') return { n: String(msg.x) };
  if (msg.k === 'd') return { n: n.length >= 3 ? n : n === '0' ? msg.d : n + msg.d };
  if (msg.k === 'bs') return { n: n.slice(0, -1) };
  return { n: '' };
}

/** 내 지난 판들: 판마다 내 숫자와 점수. 맨 위에 내 총점과 혼자였던 횟수. */
function myHistHtml(v, pv) {
  if (!pv.hist.length) return '';
  const rows = pv.hist.slice().reverse().map((h) => `<li><span class="quiet">${h.round}판</span><span>${h.x === null ? '안 냄' : `낸 숫자 <b>${h.x}</b>`}</span><span class="tt-d">${h.x === null ? '0점' : h.pts > 0 ? `혼자 · +${h.pts}` : '겹침 · 0점'}</span></li>`).join('');
  return `<div class="panel tt-mine"><p>내 총점 <b class="tt-total">${pv.total}</b><span class="hint"> · 혼자 ${pv.solo}번</span></p><ol class="tt-hist">${rows}</ol></div>`;
}

/**
 * 고르는 화면. hi가 20 이하면 숫자판(4열, 칸마다 혼자면 받을 점수), 넘으면 숫자 키(다시 고르기에서 묶음이 다섯 명 넘을 때).
 * send: 확정할 때 보낼 입력(x는 채워 넣는다). pts: 칸에 적을 점수 함수(없으면 적지 않는다).
 */
function chooser(v, pv, x, hi, send, pts, missText = '안 내면 0점') {
  const n = x.local.n || '';
  const val = n === '' ? null : Number(n);
  const bad = val !== null && (val < 1 || val > hi);
  let pad;
  if (hi <= 20) {
    pad = `<div class="ln-grid">${Array.from({ length: hi }, (_, i) => i + 1).map((k) => `<button class="ln-cell ${val === k ? 'on' : ''}" data-ui='${attr({ k: 'sel', x: k })}'><b>${k}</b>${pts ? `<small>+${pts(k)}</small>` : ''}</button>`).join('')}</div>`;
  } else {
    const key = (d) => `<button class="key" data-ui='${attr({ k: 'd', d })}'>${d}</button>`;
    pad = `<div class="keypad">${['1', '2', '3', '4', '5'].map(key).join('')}<button class="key" data-ui='${attr({ k: 'bs' })}'>←</button>${['6', '7', '8', '9', '0'].map(key).join('')}<button class="key word" data-ui='${attr({ k: 'clr' })}'>지움</button></div>`;
  }
  const label = val === null || bad ? '확정' : pts ? `${val} 확정 · 혼자면 +${pts(val)}` : `${val} 확정`;
  return `<div class="sq-entry tt-entry ln-entry"><output class="sq-n">${n === '' ? '<i>숫자</i>' : esc(n)}</output>
      <button class="btn primary" ${val === null || bad || x.busy ? 'disabled' : ''} data-send='${attr({ ...send, x: val })}' data-clear="1">${label}</button></div>
    ${bad ? `<p class="hint bad center">1부터 ${hi}까지만 낼 수 있습니다</p>` : `<p class="hint center">확정하면 못 바꿉니다 · ${missText}</p>`}
    ${pad}`;
}

function countHistory(v) {
  const rows = v.pastCounts;
  if (!rows?.length) return '';
  const cells = Array.from({ length: v.N }, (_, i) => {
    const counts = rows.map(r => r[i]);
    const solo = counts.filter(c => c === 1).length;
    return `<tr><th>${i + 1}</th><td>${counts[counts.length - 1]}명</td><td>${solo}번</td><td>${counts.filter(c => c > 1).length}번</td><td>${counts.filter(c => c === 0).length}번</td></tr>`;
  });
  return `<section class="ln-history"><h3>지난 ${rows.length}판 숫자 기록</h3>
    <p class="hint">‘직전’은 바로 전 판에 그 숫자를 고른 인원이에요. 나머지는 지금까지의 횟수예요.</p>
    <table><thead><tr><th>숫자</th><th>직전</th><th>혼자</th><th>겹침</th><th>안 나옴</th></tr></thead><tbody>${cells.join('')}</tbody></table></section>`;
}

export function phoneHtml(v, pv, x) {
  if (pv.quit) return `<div class="panel center"><p class="big">이 게임에서 빠졌습니다</p><p class="hint">남은 사람들이 끝날 때까지 기다려 주세요 · 다음 게임에는 그대로 참가할 수 있습니다</p></div>`;
  const picking = v.phase === 'pick' || v.phase === 'playoff';
  const status = `<p class="status">${roundPill(v)}${picking ? timer(v.deadline, x.now) : v.phase === 'show' ? `${isFinalShow(v) ? '다시 고르기' : '다음 판'}까지 ${timer(v.until, x.now)}` : ''}</p>`;
  if (v.phase === 'pick') {
    if (pv.mine !== null) {
      return `${status}<div class="panel center tt-done"><p class="hint">${v.round}판에 낸 숫자</p><p class="tt-big">${pv.mine}</p>
        <p class="hint">혼자면 +${v.N + 1 - pv.mine}점 · 모두 내거나 시간이 끝나면 공개합니다 · 낸 사람 ${doneCount(v)}</p></div>${countHistory(v)}${myHistHtml(v, pv)}`;
    }
    return `${urgent(v.deadline)}${status}
      <p class="hint center">1~${v.N} 중 하나 · 다시 낼 수 있어요${v.pastCounts ? ' · 아래에 숫자 기록 ↓' : ''}</p>
      ${chooser(v, pv, x, v.N, { t: 'pick', r: v.round }, (k) => v.N + 1 - k)}
      ${countHistory(v)}${myHistHtml(v, pv)}`;
  }
  if (v.phase === 'playoff') {
    const po = pv.po;
    if (po && po.need) {
      if (pv.mine !== null) {
        return `${status}<div class="panel center tt-done"><p class="hint">다시 고르기에 낸 숫자</p><p class="tt-big">${pv.mine}</p><p class="hint">모두 내거나 시간이 끝나면 공개합니다</p></div>`;
      }
      return `${urgent(v.deadline)}${status}
        <p class="hint center">동점 다시 고르기 · 1~${po.hi} 중 하나 · 같은 묶음에서 혼자 낸 작은 숫자가 앞섭니다</p>
        ${chooser(v, pv, x, po.hi, { t: 'pick', r: v.round, po: 1 }, null, '안 내면 겹친 사람보다 뒤 · 총점은 그대로')}`;   // 다시 고르기에서 안 내면 −1(겹친 사람의 0보다 뒤). "0점"이라 쓰면 겹친 사람과 같다고 오해한다(GPT 검수 G-1213-224736 L1)
    }
    return `${status}<div class="panel center"><p class="big">동점인 사람들이 다시 고르는 중입니다</p><p class="hint">내 총점 ${pv.total} · 혼자 ${pv.solo}번 · 잠시만 기다려 주세요</p></div>`;
  }
  if (v.phase === 'show' && v.last) {
    const me = pv.hist.length ? pv.hist[pv.hist.length - 1] : null;
    const mineNow = me && me.round === v.last.round;
    const mine = !mineNow ? '' : me.x === null ? '안 냈습니다 · 0점' : me.pts > 0 ? `내 숫자 <b>${me.x}</b> · 혼자! <b class="ln-plus">+${me.pts}</b>` : `내 숫자 <b>${me.x}</b> · 겹침 0점`;
    const po = isFinalShow(v) ? (pv.po ? `<p class="ln-note center">점수와 혼자 횟수가 같은 사람이 있어 곧 그 사람들끼리 1~${pv.po.hi} 중 하나를 다시 고릅니다</p>` : '<p class="hint center">동점인 사람들이 다시 고른 뒤 최종 결과가 나옵니다</p>') : '';
    return `${status}<div class="panel tt-reveal"><p class="hint">${v.last.round}판 공개</p><p>${sumLine(v.last, v.N)}</p>${barsHtml(v.last.counts, v.N, { small: true, mark: mineNow ? me.x : null })}${mine ? `<p class="big center">${mine}</p>` : ''}${po}</div>${countHistory(v)}${myHistHtml(v, pv)}${nextCount(v, x)}`;
  }
  if (v.phase === 'pshow' && v.po) {
    return `${status}<div class="panel tt-reveal"><p class="hint">다시 고르기 결과</p>${myPlayoffLine(v, x)}${groupsHtml(v, x, true)}</div>${nextCount(v, x)}`;
  }
  return `${status}<div class="panel center"><p class="big">곧 첫 판을 시작합니다</p><p class="hint">모두 ${v.rounds}판 · 판마다 1부터 ${v.N}까지 숫자 하나</p></div>${nextCount(v, x)}`;
}

// 규칙 안내의 움직이는 예시. 여덟 명이 1·1·2·4·4·5·8을 내고 한 명은 안 낸 한 판을 규칙 파일로 그대로 채점한다(지시서 4절의 예).
const DEMO = [1, 1, 2, 4, 4, 5, 8, null];

function demoRound(n) {
  const picks = DEMO.concat(Array.from({ length: n - 8 }, (_, i) => i + 9));
  const players = picks.map((_, i) => ({ id: 'p' + i, name: String.fromCharCode(65 + i) }));
  const st = createState({ players, seed: 1, now: 0 });
  const act = (pid, a) => { const r = applyAction(st, pid, a, { now: 1000 }); if (!r.ok) throw new Error(`혼자 숫자 예시: ${r.error}`); };
  act('@host', { t: 'force' });                                                        // 첫 판 열기
  picks.forEach((x, i) => { if (x !== null) act('p' + i, { t: 'pick', r: 1, x }); });  // 한 명은 안 낸다
  act('@host', { t: 'force' });                                                        // 마감
  return st;
}

export function rulesHtml(n = 8) {
  if (!Number.isInteger(n) || n < 8 || n > 20) n = 8;
  const st = demoRound(n);
  const h = st.hist[0], N = st.N;
  const counts = countsOf(h.xs, N);
  const p = i => pointsFor(N, h.xs[i], counts);
  const pts = p(5);
  if (N !== n || p(2) !== N - 1 || pts !== N - 4 || p(6) !== N - 7 || p(0) || p(3) || st.score.p5 !== pts || h.xs[7] !== null) throw new Error('혼자 숫자 예시: 결과가 어긋남');
  const scale = `<div class="story-scale">${(N > 8 ? [1, 2, 3, null, 5, null, N] : counts.map((_, i) => i + 1)).map(x => x ?
    `<span class="${x === 5 ? 'mine' : ''}"><b>${x}</b><small>${N + 1 - x}점</small></span>` : '…').join('')}</div>`;
  const bars = (step) => barsHtml(counts, N, {
    mark: 5, small: true, plain: step < 4, plainSolo: step < 6, hidePts: step < 6, hideDup: step < 4,
  });
  return pagedDemoHtml([
    { caption: `판마다 1부터 ${N}까지 하나를 몰래 내요. 같은 수도 다시 낼 수 있어요.`,
      html: `<div class="story-phone mine">나 · 내 폰<b class="reveal-num">5</b><small>1 ~ ${N} · 확정</small></div>` },
    { caption: `혼자 낸 수가 작을수록 유리해요. 1이면 ${N}점, ${N}이면 1점이에요.`,
      html: '<small>나 · 5 선택</small>' + scale },
    { caption: '숫자마다 몇 명이 냈는지만 함께 봐요.', html: bars(3) },
    { caption: '같은 수를 두 명 이상 냈다면 그 사람들은 모두 0점이에요.',
      html: bars(4) + '<strong class="loss reveal-num">겹침 · 0점</strong>' },
    { caption: '안 낸 사람도 0점이에요.', html: bars(5) + '<strong class="quiet reveal-num">♙ 안 냄 · 0점</strong>' },
    { caption: `나는 5를 혼자 냈으니 ${pts}점을 받아요.`, html: bars(6) + `<strong class="mine reveal-num">나 +${pts}점</strong>` },
    { caption: `지난 판까지 9점이면 내 폰에 보이는 합계는 이제 ${9 + pts}점이에요.`,
      html: `<div class="story-phone mine">나 · 내 폰<b>9점 + ${pts}점</b><b class="reveal-num">합계 ${9 + pts}점</b></div>` },
    { caption: '열 판 뒤 점수 합이 가장 높은 사람이 이겨요.', html: '<div class="story-rounds">' + '<i></i>'.repeat(10) + '</div><strong>10판 · 점수 합이 큰 순</strong>' },
  ].map((s, i) => ({ ...s, sec: i === 6 ? 6 : 4 })), `움직이는 예시 · ${N}명 중 내가 5를 냈다면`);
}
