// 시간 경매 화면.
// 공용 화면에는 공통 시계와 경매마다 알리는 것(낙찰자, 가장 긴 시간)만 나온다. 누가 누르고 있는지는 어디에도 나오지 않는다.
// 폰에는 누르고 있는 버튼 하나가 있다. 내 남은 시간은 내 폰에도 나오지 않는다.

import { esc, attr, timer, stopwatch } from '../ui/dom.js';

const sec = (n) => (n / 10).toFixed(1);
const nameIn = (v, id) => { const p = v.players.find((q) => q.id === id); return p ? p.name : '?'; };
const roundText = (v) => (v.playoff ? '꼴찌 결정 단판' : `${Math.min(v.round, v.rounds)} / ${v.rounds}경매`);
const lastOf = (v) => (v.hist.length ? v.hist[v.hist.length - 1] : null);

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
  return `<header class="g-head"><h2>시간 경매</h2><span class="pill">전체 공개</span></header>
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
    stage = `<div class="panel center ta-stage"><p class="hint">공통 시계</p><p class="ta-clock">${stopwatch(v.startAt, x.now, 'xl')}<small>초</small></p>
      <p class="hint">${v.playoff ? '가장 짧게 누른 사람이 꼴찌입니다' : '마지막까지 누르고 있는 한 사람이 표식을 가져갑니다'}</p></div>`;
  } else {
    const head = v.playoff ? `<p class="big">꼴찌 결정 단판</p><p>표식과 남은 시간이 같은 ${v.playoff.ids.map((id) => `<b>${esc(nameIn(v, id))}</b>`).join(', ')} 님이 새 ${v.playoff.sec}초로 한 번 더 겨룹니다.</p>`
      : last ? `<p class="hint">${last.round}번째 경매 결과</p><p class="big">${histText(v, last)}</p>` : '<p class="big">곧 첫 경매를 시작합니다</p><p>예고가 나오면 폰의 버튼을 누르고 계세요.</p>';
    stage = `<div class="panel center ta-stage">${head}<p class="hint">${v.playoff ? '단판' : `${v.round}번째 경매`} 예고까지 ${timer(v.until, x.now)}</p></div>`;
  }
  return `<header class="g-head"><h2>시간 경매</h2><span class="pill">${roundText(v)}</span><span class="pill quiet">남은 시간은 본인에게도 보이지 않습니다</span></header>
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

export function phoneHtml(v, pv, x) {
  const me = v.players.find((p) => p.id === x.me);
  const last = lastOf(v);
  const on = pv.holding;
  const able = pv.inPlayoff;
  let status, big, sub, cls = '', off = false;
  if (v.phase === 'ready') {
    status = `<span>예고</span>${timer(v.deadline, x.now)}`;
    if (!able) { big = '대상이 아닙니다'; sub = '단판이 끝나면 결과가 나옵니다'; off = true; }
    else if (on) { big = '누르는 중'; sub = '예고가 끝날 때까지 누르고 있으면 참여입니다. 지금 떼면 불참입니다'; cls = 'on'; }
    else { big = '누르고 있기'; sub = '예고가 끝날 때 누르고 있어야 참여입니다'; }
  } else if (v.phase === 'run') {
    status = `<span>공통 시계</span>${stopwatch(v.startAt, x.now)}<span>초</span>`;
    if (on) { big = '누르는 중'; sub = '손을 떼는 순간까지의 시간이 줄어듭니다'; cls = 'on run'; }
    else { big = '기다리는 중'; sub = '이 경매가 끝나면 결과가 나옵니다'; off = true; }
  } else {
    status = `<span>${v.playoff ? '단판' : `${v.round}번째 경매`} 예고까지</span>${timer(v.until, x.now)}`;
    if (!able) { big = '대상이 아닙니다'; sub = '표식과 남은 시간이 같은 사람들끼리 한 번 더 겨룹니다'; off = true; }
    else if (on) { big = '누르는 중'; sub = '이대로 예고가 끝날 때까지 누르고 있으면 참여입니다'; cls = 'on'; }
    else { big = '누르고 있기'; sub = '5초 예고가 끝날 때 누르고 있으면 참여입니다'; }
  }
  const lastLine = v.playoff ? `<p class="big">꼴찌 결정 단판</p><p class="hint">새 ${v.playoff.sec}초로 겨루고, 가장 짧게 누른 사람이 꼴찌입니다</p>`
    : last ? `<p class="hint">${last.round}번째 경매 결과</p><p>${histText(v, last)}</p>` : '<p class="hint">경매마다 낙찰자와 가장 긴 시간만 알려 드립니다</p>';
  return `<p class="status"><span class="pill">${roundText(v)}</span>${status}</p>
    <button class="ta-hold ${cls}" data-k="hold" ${off ? 'disabled' : ''} data-hold='${attr({ t: 'down', r: v.round })}' data-hold-up='${attr({ t: 'up', r: v.round })}'><b>${big}</b><span>${sub}</span></button>
    ${on ? `<i hidden data-hold-lost='${attr({ t: 'up', r: v.round })}'></i>` : '<i hidden></i>'}
    <div class="panel center ta-info">${lastLine}<p class="hint">내 표식 <b>${me ? me.tokens : 0}</b>개 · 남은 시간은 나에게도 보이지 않습니다</p></div>
    ${tokensHtml(v, x)}`;
}
