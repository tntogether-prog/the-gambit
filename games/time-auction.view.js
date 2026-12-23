// 시간 경매 화면.
// 예고가 끝나면 공용 화면과 폰에서 시계를 내린다. 낙찰자와 가장 긴 시간은 경매가 끝난 뒤 알린다.
// 폰에는 누르고 있는 버튼 하나가 있다. 내 남은 시간은 내 폰에도 나오지 않는다.

import { esc, attr, timer, demoHtml } from '../ui/dom.js';
import { createState, applyAction, onTimer, publicView, standings } from './time-auction.logic.js';

const sec = (n) => (n / 10).toFixed(1);
const nameIn = (v, id) => { const p = v.players.find((q) => q.id === id); return p ? p.name : '?'; };
const roundText = (v) => (v.playoff ? '꼴찌 결정 단판' : `${Math.min(v.round, v.rounds)} / ${v.rounds}경매`);
const lastOf = (v) => (v.hist.length ? v.hist[v.hist.length - 1] : null);
const roleTag = (v) => v.role === 'revival' ? '<span class="pill ok">부활전</span>' : v.role === 'main' ? '<span class="pill ok">메인 매치</span>' : '';

/** 경매 하나의 결과를 한 줄로. 알리는 것은 낙찰자와 가장 긴 시간뿐이다. */
function histText(v, e) {
  if (e.kind === 'win') return `<b>${esc(nameIn(v, e.winner))}</b> 낙찰 · ${sec(e.top)}초`;
  if (e.kind === 'tie') return `유찰 · 가장 긴 시간 ${sec(e.top)}초가 같음`;
  return '아무도 참여하지 않음 · 표식 버림';
}

function tokensHtml(v, x) {
  return `<ul class="ta-players">${v.players.map((p) => `<li class="${p.id === x.me ? 'me' : ''}"><span class="who">${esc(p.name)}</span><span class="ta-dots">${'●'.repeat(p.tokens)}</span><span class="pen">표식 <b>${p.tokens}</b></span></li>`).join('')}</ul>`;
}

function histHtml(v) {
  if (!v.hist.length) return '';
  const short = (e) => (e.kind === 'win' ? `<b>${esc(nameIn(v, e.winner))}</b> ${sec(e.top)}초` : e.kind === 'tie' ? `유찰 ${sec(e.top)}초` : '불참');
  return `<div class="ta-hist"><h4>지난 경매 (낙찰자와 가장 긴 시간)</h4><ol>${v.hist.map((e) => `<li class="${e.kind}"><span class="quiet">${e.round}</span><span>${short(e)}</span></li>`).join('')}</ol></div>`;
}

/** 끝난 뒤 공개: 각자 남은 시간과, 경매마다 누가 얼마나 눌렀는지. */
function finalHtml(v, x) {
  const f = v.final;
  const cell = (e, id) => {
    if (!(id in e.bids)) return '<td class="quiet">–</td>';
    const mark = e.kind === 'playoff' ? (e.out === id ? 'bad' : '') : e.winner === id ? 'win' : '';
    return `<td class="${mark}">${sec(e.bids[id])}</td>`;
  };
  const rows = f.log.map((e) => `<tr><th>${e.kind === 'playoff' ? '단판' : e.round}</th>${v.players.map((p) => cell(e, p.id)).join('')}</tr>`).join('');
  const how = v.playoff ? `<p class="hint">표식과 남은 시간이 같아 ${v.playoff.ids.map((id) => esc(nameIn(v, id))).join(', ')} 님이 새 ${v.playoff.sec}초로 단판을 했습니다${v.lot ? '. 거기서도 같아 추첨으로 정했습니다' : ''}.</p>` : '';
  return `<header class="g-head"><h2>시간 경매</h2>${roleTag(v)}<span class="pill">전체 공개</span></header>
    <table class="ta-final"><thead><tr><th>경매</th>${v.players.map((p) => `<th class="${p.id === v.out ? 'bad' : ''}">${esc(p.name)}</th>`).join('')}</tr></thead>
    <tbody>${rows}</tbody>
    <tfoot><tr><th>표식</th>${v.players.map((p) => `<td><b>${p.tokens}</b></td>`).join('')}</tr><tr><th>남은 시간</th>${v.players.map((p) => `<td>${sec(f.bal[p.id])}</td>`).join('')}</tr></tfoot></table>
    <p class="hint">숫자는 그 경매에서 누른 시간(초)입니다. – 는 불참, 색이 있는 칸은 낙찰입니다.</p>${how}`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  const last = lastOf(v);
  let stage;
  if (v.phase === 'ready') {
    stage = `<div class="panel center hot ta-stage"><p class="big">${v.playoff ? '꼴찌 결정 단판' : `${v.round}번째 경매`} 예고</p><p class="ta-clock">${timer(v.deadline, x.now, 'xl')}</p>
      <p>${v.playoff ? `${v.playoff.ids.map((id) => `<b>${esc(nameIn(v, id))}</b>`).join(', ')} 님은 지금 버튼을 누르고 계세요.` : '참여할 사람은 지금 폰의 버튼을 누르고 계세요.'}</p><p class="hint">예고가 끝나기 전에 손을 떼면 불참입니다</p></div>`;
  } else if (v.phase === 'run') {
    stage = `<div class="panel center ta-stage"><p class="big">경매 진행 중</p><p>원하는 순간에 손을 떼세요.</p>
      <p class="hint">${v.playoff ? '가장 짧게 누른 사람이 꼴찌입니다' : '가장 오래 누른 한 사람이 표식을 가져갑니다'}</p></div>`;
  } else {
    const head = v.playoff ? `<p class="big">꼴찌 결정 단판</p><p>표식과 남은 시간이 같은 ${v.playoff.ids.map((id) => `<b>${esc(nameIn(v, id))}</b>`).join(', ')} 님이 새 ${v.playoff.sec}초로 한 번 더 겨룹니다.</p>`
      : last ? `<p class="hint">${last.round}번째 경매 결과</p><p class="big">${histText(v, last)}</p>` : '<p class="big">곧 첫 경매를 시작합니다</p><p>예고가 나오면 폰의 버튼을 누르고 계세요.</p>';
    stage = `<div class="panel center ta-stage">${head}
      ${v.hintOpen && x.now < v.until ? '<p class="hot">지금 갬빗 2개로 내 시간이 절반 이상 남았는지 확인할 수 있습니다.</p>' : ''}
      <p class="hint">${v.playoff ? '단판' : `${v.round}번째 경매`} 예고까지 ${timer(v.until, x.now)}</p></div>`;
  }
  return `<header class="g-head"><h2>시간 경매</h2>${roleTag(v)}<span class="pill">${roundText(v)}</span><span class="pill quiet">남은 시간은 본인에게도 보이지 않습니다</span></header>
    <div class="g-cols"><div>${stage}${histHtml(v)}</div><aside>${tokensHtml(v, x)}</aside></div>`;
}

export const localKey = (v) => `ta:${v.round}`;
export function reduceLocal(local) { return local; }

export function announce(v) {
  if (v.phase === 'ready') return { key: `go${v.round}`, text: v.playoff ? '꼴찌를 가리는 단판입니다. 대상자는 버튼을 누르고 계세요.' : `${v.round}번째 경매. 참여하려면 버튼을 누르고 계세요.` };
  const last = lastOf(v);
  if (v.phase === 'gap' && last && !v.playoff) {
    const text = last.kind === 'win' ? `${nameIn(v, last.winner)} 님 낙찰. ${sec(last.top)}초.` : last.kind === 'tie' ? `유찰입니다. 가장 긴 시간 ${sec(last.top)}초가 같았습니다.` : '아무도 참여하지 않아 표식을 버립니다.';
    return { key: `r${last.round}`, text };
  }
  return null;
}

export function forceInfo(v) {
  if (v.phase === 'gap') return { label: '바로 예고 시작' };
  if (v.phase === 'run') return { label: '이 경매 지금 마감', confirm: true };
  return null;
}

// 10회가 끝난 시점의 답이다. 이후에는 현재 시간에 대한 정보로 오해하지 않도록 기준 시점을 함께 남긴다.
function hintHtml(v, pv, x) {
  if (typeof pv.gbHint === 'boolean') {
    return `<p class="hint">10번째 경매 직후 내 시간은 처음의 <b>${pv.gbHint ? '절반 이상' : '절반 미만'}</b>이었습니다.</p>`;
  }
  if (!v.hintOpen || !(x.gb >= 2) || x.now >= v.until) return '';
  return `<button class="btn warn" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'gb', r: 10 })}'>절반 이상 남았는지 확인 · 갬빗 2개</button>`;
}

export function phoneHtml(v, pv, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  const me = v.players.find((p) => p.id === x.me);
  const last = lastOf(v);
  const on = pv.holding;
  const able = pv.inPlayoff;
  let status, big, sub, cls = '', off = false;
  if (v.phase === 'ready') {
    status = `<span>예고</span>${timer(v.deadline, x.now)}`;
    // 예고 시간이 지났는데 아직 다음 화면이 오지 않았다: 공용 화면이 예고 끝 직전 입력을 기다리는 중이다(보통 0.3초,
    // 공용 화면 인터넷이 느린 날은 최대 1.5초, QUESTIONS 45-저-2). 참여는 이미 정해졌고 시계는 예고 끝부터 흐르므로 "지금 떼면 불참"이라고 하지 않는다
    // (ChatGPT G-1214-010233 2번). 시간이 0이 되는 순간 startTicker가 화면을 다시 그려서(0.2초 간격) 이 문구로 바뀐다.
    // 이때는 누르고 있는지(pv.holding)와 상관없이 같은 문구다. holding은 공용 화면이 마지막으로 알려 준 값이라, 새로고침으로 손이 떨어졌거나
    // 막 눌렀는데 아직 알려 주지 않은 경우 지금 손 상태와 다를 수 있다. 참여나 불참을 단정하지 않는다(G-1214-014811 2a).
    const past = v.deadline && x.now >= v.deadline;
    if (!able) { big = '대상이 아닙니다'; sub = '단판이 끝나면 결과가 나옵니다'; off = true; }
    else if (past) { big = '예고 끝'; sub = '참여 확인 중 · 예고가 끝날 때 누르고 있었다면 손을 뗀 시각까지 계산합니다'; }
    else if (on) { big = '누르는 중'; sub = '예고가 끝날 때까지 누르고 있으면 참여입니다. 지금 떼면 불참입니다'; cls = 'on'; }
    else { big = '누르고 있기'; sub = '예고가 끝날 때 누르고 있어야 참여입니다'; }
  } else if (v.phase === 'run') {
    status = '<span>경매 진행 중</span>';
    if (on) { big = '누르는 중'; sub = '손을 떼는 순간까지의 시간이 줄어듭니다'; cls = 'on run'; }
    else { big = '기다리는 중'; sub = '이 경매가 끝나면 결과가 나옵니다'; off = true; }
  } else {
    status = `<span>${v.playoff ? '단판' : `${v.round}번째 경매`} 예고까지</span>${timer(v.until, x.now)}`;
    if (!able) { big = '대상이 아닙니다'; sub = '표식과 남은 시간이 같은 사람들끼리 한 번 더 겨룹니다'; off = true; }
    else if (on) { big = '누르는 중'; sub = '이대로 예고가 끝날 때까지 누르고 있으면 참여입니다'; cls = 'on'; }
    else { big = '누르고 있기'; sub = '예고가 끝날 때 누르고 있으면 참여입니다'; }
  }
  const lastLine = v.playoff ? `<p class="big">꼴찌 결정 단판</p><p class="hint">새 ${v.playoff.sec}초로 겨루고, 가장 짧게 누른 사람이 꼴찌입니다</p>`
    : last ? `<p class="hint">${last.round}번째 경매 결과</p><p>${histText(v, last)}</p>` : '<p class="hint">경매마다 낙찰자와 가장 긴 시간만 알려 드립니다</p>';
  return `<p class="status">${roleTag(v)}<span class="pill">${roundText(v)}</span>${status}</p>
    <button class="ta-hold ${cls}" data-k="hold" ${off ? 'disabled' : ''} data-hold='${attr({ t: 'down', r: v.round })}' data-hold-up='${attr({ t: 'up', r: v.round })}'><b>${big}</b><span>${sub}</span></button>
    ${on ? `<i hidden data-hold-lost='${attr({ t: 'up', r: v.round })}'></i>` : '<i hidden></i>'}
    <div class="panel center ta-info">${lastLine}${hintHtml(v, pv, x)}<p class="hint">내 표식 <b>${me ? me.tokens : 0}</b>개 · 남은 시간은 나에게도 보이지 않습니다</p></div>
    ${tokensHtml(v, x)}`;
}

// 규칙 안내의 움직이는 예시. 세 사람의 경매 두 번을 규칙 파일로 그대로 진행한다(누른 시각과 뗀 시각만 정해 준다).
// 실제 게임에서는 누가 누르고 있는지와 각자 쓴 시간이 끝날 때까지 어디에도 나오지 않는다. 예시에서만 보여 준다.
const DEMO_PLAYERS = ['A', 'B', 'C'].map((name) => ({ id: name.toLowerCase(), name }));

function demoPlay() {
  const st = createState({ players: DEMO_PLAYERS, seed: 1, now: 0 });
  const act = (pid, a, now) => { const r = applyAction(st, pid, { ...a, r: st.round }, { now }); if (!r.ok) throw new Error(`시간 경매 예시: ${r.error}`); };
  /** 경매 하나: 예고 중 모두 누르고, early 사람은 예고가 끝나기 전에 뗀다. ups: 신호부터 손을 뗀 때(ms). */
  const auction = (t0, early, ups) => {
    act('@host', { t: 'force' }, t0);                                    // 예고 시작(5초)
    for (const p of DEMO_PLAYERS) act(p.id, { t: 'down' }, t0 + 1000);
    for (const id of early) act(id, { t: 'up' }, t0 + 3000);
    const go = st.startAt;
    onTimer(st, `go${st.round}`, { now: go });
    const joined = st.in.slice();
    for (const [id, ms] of ups) act(id, { t: 'up' }, go + ms);
    return { joined, log: st.log[st.log.length - 1], view: JSON.parse(JSON.stringify(publicView(st))) };
  };
  return [auction(0, ['c'], [['a', 3200], ['b', 7500]]), auction(30000, [], [['c', 1500], ['a', 4000], ['b', 4000]])];
}

/** 끝난 뒤의 세 사람을 예로 든다. 메인은 남은 시간까지 같으면 공동 순위다. */
function demoEnd(main) {
  const st = createState({ players: DEMO_PLAYERS, seed: 1, now: 0 });
  if (main) Object.assign(st, { tokens: { a: 6, b: 6, c: 5 }, bal: { a: 350, b: 350, c: 31 } });
  else Object.assign(st, { tokens: { a: 6, b: 6, c: 7 }, bal: { a: 350, b: 124, c: 31 } });
  return standings(st);
}

const BAR_MAX = 80;                                                   // 막대 끝 = 8.0초
/** 막대가 같은 빠르기로 자라다가 손을 뗀 때 멈춘다. 장면 하나(slot%) 안에서 12%에 시작해 8초가 67%에 닿는다. */
const growCss = (n, lens) => { const slot = 100 / n; return [...new Set(lens)].map((len) => `@keyframes ta-grow-${n}-${len}{0%,${(slot * 0.12).toFixed(3)}%{transform:scaleX(0)}${(slot * (0.12 + 0.55 * len / BAR_MAX)).toFixed(3)}%,100%{transform:scaleX(1)}}`).join(''); };

export function rulesHtml(n, cfg = {}) {
  const [r1, r2] = demoPlay();
  const main = ['main', 'revival'].includes(cfg.role);
  const end = demoEnd(main);
  const validEnd = main ? end.map((r) => r.rank).join() === '1,1,3' : end[2].id === 'b';
  if (r1.joined.join() !== 'a,b' || r1.log.kind !== 'win' || r1.log.winner !== 'b' || r2.log.kind !== 'tie' || !validEnd) throw new Error('시간 경매 예시: 결과가 어긋남');
  const N = 5;
  const name = (id) => id.toUpperCase();
  const chip = (text, cls = '') => `<span class="ta-demo-chip ${cls}">${text}</span>`;
  const bars = (log) => `<div class="ta-demo-bars">${DEMO_PLAYERS.map(({ id }) => {
    const len = log.bids[id];
    if (len === undefined) return `<div class="ta-demo-row"><span class="who">${name(id)}</span><span class="ta-demo-track"><span class="hint">불참</span></span><span class="ta-demo-sec"></span></div>`;
    const win = log.winner === id;
    return `<div class="ta-demo-row"><span class="who">${name(id)}</span><span class="ta-demo-track"><i class="ta-demo-bar ${win ? 'win' : ''}" style="width:${(100 * len / BAR_MAX).toFixed(2)}%;animation-name:ta-grow-${N}-${len}"></i></span><span class="ta-demo-sec demo-after">${sec(len)}초</span></div>`;
  }).join('')}</div>`;
  const result = (v, e) => `<p class="ta-demo-result demo-after">${histText(v, e)}</p>`;
  const lens = [r1.log, r2.log].flatMap((l) => Object.values(l.bids));
  const hold = DEMO_PLAYERS.map(({ id }) => `<div class="ta-demo-row"><span class="who">${name(id)}</span>${r1.joined.includes(id) ? chip('누르는 중', 'on') : `<span class="demo-swap">${chip('누르는 중', 'on demo-out')}${chip('예고 중에 뗌 · 불참', 'off demo-late')}</span>`}</div>`).join('');
  const v1 = r1.view;
  const endRows = end.map((r) => {
    const out = !main && r.rank === end.length;
    const label = main ? `<b class="demo-after">${r.rank}위</b>` : out ? '<b class="ta-demo-out demo-after">꼴찌</b>' : '';
    return `<li class="${out ? 'out' : ''}"><span class="who">${name(r.id)}</span><span class="ta-dots">${'●'.repeat(r.tokens)}</span><span class="pen">표식 <b>${r.tokens}</b> · 남은 ${sec(r.bal)}초</span>${label}</li>`;
  }).join('');
  return demoHtml([
    { caption: '세 명이 입찰할 때, 예고 5초가 끝나기 전에 뗀 C는 빠져요.',
      html: `<p class="ta-demo-head"><span class="demo-swap"><span class="demo-out">첫 번째 경매 · 예고 5초</span><span class="demo-after">신호! 이제부터 시간이 줄어듭니다</span></span></p><div class="ta-demo-bars">${hold}</div>` },
    { caption: '가장 오래 누른 B가 표식을 받습니다. 진 A가 쓴 3.2초도 돌아오지 않습니다.',
      html: `<p class="ta-demo-head">첫 번째 경매 · 누른 시간</p>${bars(r1.log)}${result(v1, r1.log)}` },
    { caption: '화면에는 낙찰자와 가장 긴 시간만 나옵니다. 남은 시간은 나도 못 봅니다.',
      html: `<p class="ta-demo-head">공용 화면</p><div class="panel center ta-demo-screen"><p class="hint">첫 번째 경매 결과</p><p class="big">${histText(v1, v1.hist[0])}</p></div>${tokensHtml(v1, { me: null })}` },
    { caption: '가장 긴 시간이 같으면 유찰입니다. 표식은 없고 쓴 시간만 줄어듭니다.',
      html: `<p class="ta-demo-head">두 번째 경매 · 누른 시간</p>${bars(r2.log)}${result(r2.view, r2.log)}` },
    { caption: main ? (cfg.role === 'revival' ? '12번' : '19번') + ' 뒤 표식과 남은 시간이 같은 A와 B는 공동 1위입니다.' : '19번 뒤 표식이 가장 적으면 꼴찌, 같으면 시간이 적게 남은 쪽이 꼴찌입니다.',
      html: `<p class="ta-demo-head">19번 뒤 · 전체 공개</p><ul class="ta-players ta-demo-end">${endRows}</ul>` },
  ], { sec: 4, title: '세 사람의 예시 · 실제로 누를 때는 시계가 없습니다', head: `<style>${growCss(N, lens)}</style>` });
}
