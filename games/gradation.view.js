// 그라데이션 화면. 통의 색만 보이고 숫자는 둘 다 냈을 때 함께 공개된다. 자기 통의 숫자는 자기 폰에만 보인다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { CUPS, COLORS, COLOR_NAMES, checkPlacement, createState, applyAction, publicView } from './gradation.logic.js';

const SHORT = ['진회', '회', '연회', '흰'];
const nameOf = (v, id) => esc(v.names[id]);
/** 통 하나. c: 색 번호(0 진한 회색 … 3 흰색), 없으면 빈 자리. text: 통에 적을 글자. */
const cup = (c, text = '', cls = '') => `<i class="gr-cup ${c === null ? 'empty' : `c${c}`} ${cls}">${text}</i>`;
const lastPlay = (v) => (v.plays.length ? v.plays[v.plays.length - 1] : null);
const followerOf = (v) => v.pair.find((id) => id !== v.lead);

/** 남은 통을 색별로 보여 준다. 같은 색이 왼쪽 통인지 오른쪽 통인지는 알 수 없다. */
function leftHtml(v, id) {
  const cups = v.left[id].map((n, c) => Array.from({ length: n }, () => cup(c, SHORT[c], 'mini')).join('')).join('');
  return `<span class="gr-left">${cups || '<span class="hint">남은 통 없음</span>'}</span>`;
}

/** 두 사람의 점수와 이번에 낸 통. 숫자는 둘 다 낸 뒤에만 적힌다. 자기 폰에서는 자기가 방금 낸 통의 숫자가 먼저 보인다(pv). */
function boardHtml(v, x, pv = null) {
  const p = lastPlay(v);
  const spot = (id) => {
    if (v.phase === 'place') return `${cup(null, v.placed[id] ? '✓' : '?', v.placed[id] ? '' : 'wait')}<span class="bw-what">${v.placed[id] ? '배치 마침' : '배치하는 중'}</span>`;
    if (v.phase === 'lead') return id === v.lead ? `${cup(null, '?', 'wait')}<span class="bw-what">고르는 중</span>` : `${cup(null, '')}<span class="bw-what">&nbsp;</span>`;
    if (v.phase === 'follow') {
      if (id !== v.lead) return `${cup(null, '?', 'wait')}<span class="bw-what">고르는 중</span>`;
      const mine = id === x.me && pv && pv.myPick !== null && pv.nums ? pv.nums[pv.myPick] : '';
      return `${cup(v.pend.c, mine)}<span class="bw-what">${COLOR_NAMES[v.pend.c]} 통${v.pend.auto ? ' · 시간 초과' : ''}</span>`;
    }
    if (!p) return `${cup(null, '')}<span class="bw-what">&nbsp;</span>`;
    const lead = p.lead === id;
    return `${cup(lead ? p.lc : p.fc, lead ? p.ln : p.fn, p.win === id ? 'won' : '')}<span class="bw-what">${COLOR_NAMES[lead ? p.lc : p.fc]}${(lead ? p.la : p.fa) ? ' · 시간 초과' : ''}${p.win === id ? ' · <b>1점</b>' : ''}</span>`;
  };
  const live = v.phase !== 'over' && v.phase !== 'between';
  return `<div class="duel gr-duel">${v.pair.map((id) => `<div class="side ${live && id === v.cur ? 'cur' : ''} ${id === x.me ? 'me' : ''}">
      <span class="who">${nameOf(v, id)}${live && v.phase !== 'place' && id === v.lead ? ' <span class="tag">선</span>' : ''}</span>
      <b class="score">${v.score[id]}</b>
      <span class="gr-spot">${spot(id)}</span>
      ${v.phase === 'place' ? '' : leftHtml(v, id)}</div>`).join('<span class="vs">:</span>')}</div>`;
}

/** 이번 대국에서 지금까지 겨룬 것. */
function logHtml(v) {
  if (!v.plays.length) return '';
  return `<ol class="bw-log gr-log">${v.plays.map((p, k) => `<li><span class="quiet">${k + 1}</span>
    ${v.pair.map((id) => { const lead = p.lead === id; return cup(lead ? p.lc : p.fc, lead ? p.ln : p.fn, `mini ${p.win === id ? 'won' : ''}`); }).join('<span class="quiet">:</span>')}
    <span>${p.win ? `${nameOf(v, p.win)} 1점` : '같음'}</span></li>`).join('')}</ol>`;
}

/** 3명일 때: 대국 전적과 지금 쉬는 사람. */
function standingsHtml(v) {
  if (!v.three) return '';
  return `<ul class="gr-stand">${v.ids.map((id) => `<li><span class="who">${nameOf(v, id)}</span>
    ${v.phase !== 'over' && id === v.waiting ? '<span class="tag quiet">쉬는 중</span>' : ''}${v.phase !== 'over' && v.champ === id && v.streak === 1 ? '<span class="tag hot">한 번 더 이기면 결승</span>' : ''}
    <span class="pen">대국 ${v.wins[id]}승</span></li>`).join('')}</ul>`;
}

const HOW = { last: '세 번 이어서 동점이라, 마지막으로 숫자가 달랐던 비교에서 이긴 사람으로 정했습니다.', lot: '세 번 이어서 동점이고 숫자도 모두 같아, 미리 뽑아 둔 추첨으로 정했습니다.' };

/** 방금 끝난 대국의 결과와 두 사람의 배치 전체. */
function lastHtml(v) {
  const l = v.last;
  if (!l) return '';
  const row = (id, s) => `<li><span class="who">${nameOf(v, id)}</span><b>${s}점</b><span class="gr-row">${l.nums[id].map((n, i) => cup(COLORS[i], n, 'mini')).join('')}</span></li>`;
  return `<div class="panel gr-last"><h4>${l.no}번째 대국 · ${l.win ? `${nameOf(v, l.win)} 승` : '동점'}</h4><ul>${row(l.a, l.sa)}${row(l.b, l.sb)}</ul>
    ${HOW[l.how] ? `<p class="hint">${HOW[l.how]}</p>` : ''}${!l.win && v.phase === 'between' ? '<p class="hint">동점이라 같은 두 사람이 새로 배치해서 다시 겨룹니다.</p>' : ''}</div>`;
}

function statusText(v, x) {
  const who = (id) => (id === x.me ? '<b>내</b>' : `<b>${nameOf(v, id)}</b> 님`);
  if (v.phase === 'over') {
    const why = v.how === 'streak' ? '이어서 두 대국을 이겨 결승에 갑니다' : v.how === 'cap' ? `${v.maxMatches}대국 뒤 대국 승수와 점수 합으로 결승에 갑니다` : '이겼습니다';
    return `<span><b>${nameOf(v, v.winner)}</b> 님이 ${why}</span>`;
  }
  if (v.phase === 'between') return `<span>다음 대국: <b>${nameOf(v, v.next.lead)}</b>(선) 대 <b>${nameOf(v, v.next.pair.find((id) => id !== v.next.lead))}</b></span>${timer(v.deadline, x.now)}`;
  if (v.phase === 'place') return `<span>통 일곱 개에 숫자를 배치하는 중</span>${timer(v.deadline, x.now, 'xl')}`;
  if (v.phase === 'lead') return `<span>선 ${who(v.lead)} 차례 · 낼 통 고르기</span>${timer(v.deadline, x.now, 'xl')}`;
  if (v.phase === 'follow') return `<span>선이 <b>${COLOR_NAMES[v.pend.c]}</b> 통을 냈습니다. ${who(followerOf(v))} 차례</span>${timer(v.deadline, x.now, 'xl')}`;
  const p = lastPlay(v);
  return `<span>${p.ln} 대 ${p.fn} · ${p.win ? `<b>${nameOf(v, p.win)}</b> 님 1점, 다음 선` : '같아서 점수 없음, 선 그대로'}</span>`;
}

const autoNote = (v) => v.pair.filter((id) => v.auto && v.auto[id]).map((id) => `<p class="hint">${nameOf(v, id)} 님은 시간 안에 배치하지 않아 0·1·2·3·4·5·6이 되었습니다.</p>`).join('');

export function publicHtml(v, x) {
  const pills = [
    v.three ? `<span class="pill">대국 ${v.matchNo} / ${v.maxMatches}</span>` : v.matchNo > 1 ? `<span class="pill">다시 겨루기 ${v.matchNo - 1}</span>` : '',
    v.phase === 'place' ? '<span class="pill">배치 5분</span>' : `<span class="pill">${Math.min(v.round + 1, CUPS)} / ${CUPS}번째 비교</span>`,
    v.three ? '<span class="pill quiet">이어서 두 대국을 이기면 결승</span>' : '',
  ].join('');
  const done = v.phase === 'over' || v.phase === 'between';
  if (v.phase === 'over') return `<header class="g-head"><h2>그라데이션</h2></header><p class="status">${statusText(v, x)}</p><div class="gr-over">${lastHtml(v)}${standingsHtml(v)}</div>`;
  return `<header class="g-head"><h2>그라데이션</h2>${pills}</header>
    <p class="status">${statusText(v, x)}</p>
    <div class="g-cols gr-cols"><div class="bw-main">${boardHtml(v, x)}${done ? '' : autoNote(v)}
      ${v.phase === 'place' ? '<p class="hint">왼쪽부터 같거나 커지게, 같은 숫자는 두 번까지, 합은 30 이하입니다. 통의 색은 진한 회색·회색·연한 회색·흰색·연한 회색·회색·진한 회색 순서입니다.</p>' : ''}</div>
      <aside>${done ? lastHtml(v) : logHtml(v)}${standingsHtml(v)}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 대국이 끝났을 때. */
export function announce(v) {
  const l = v.last;
  if (v.phase === 'between' && l) {
    const next = `${v.names[v.next.lead]} 님과 ${v.names[v.next.pair.find((id) => id !== v.next.lead)]} 님`;
    if (!l.win) return { key: `gr-m${l.no}`, text: `${l.sa} 대 ${l.sb}, 동점입니다. ${next}이 새로 배치해서 다시 겨룹니다.` };
    return { key: `gr-m${l.no}`, text: `${v.names[l.win]} 님이 이겼습니다. 다음 대국은 ${next}입니다.` };
  }
  return null;
}

export function forceInfo(v) {
  if (v.phase === 'place') return { label: '배치 지금 마감 (안 낸 사람은 0~6)', confirm: true };
  if (v.phase === 'lead' || v.phase === 'follow') return { label: '차례 넘기기 (가장 왼쪽 통)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 비교' };
  if (v.phase === 'between') return { label: '바로 다음 대국' };
  return null;
}

export const localKey = (v) => `gr:${v.matchNo}:${v.phase === 'place' ? 'place' : `${v.round}:${v.phase}`}`;

export function reduceLocal(local, msg) {
  const bag = local.bag || [];
  if (msg.k === 'add') return bag.length >= CUPS || bag.filter((n) => n === msg.n).length >= 2 ? { bag } : { bag: [...bag, msg.n] };
  if (msg.k === 'bs') return { bag: bag.slice(0, -1) };
  if (msg.k === 'clr') return { bag: [] };
  if (msg.k === 'sel') return { ...local, sel: msg.i };
  return local;
}

/** 내 통 일곱 개. 숫자는 나만 본다. pick이 있으면 남은 통을 눌러 고를 수 있다. */
function myCupsHtml(pv, { pick = false, sel = -1 } = {}) {
  return `<div class="gr-mine">${pv.nums.map((n, i) => {
    const used = pv.used[i] || pv.myPick === i;
    const cls = `${used ? 'used' : ''} ${sel === i ? 'sel' : ''}`;
    return pick && !used ? `<button class="gr-cup c${COLORS[i]} ${cls}" data-ui='${attr({ k: 'sel', i })}'>${n}</button>` : cup(COLORS[i], n, cls);
  }).join('')}</div>`;
}

function placeHtml(v, pv, x) {
  const bag = x.local.bag || [];
  const nums = bag.slice().sort((a, b) => a - b);
  const sum = nums.reduce((a, b) => a + b, 0);
  const bad = nums.length === CUPS ? checkPlacement(nums) : null;
  const key = (n) => `<button class="key" ${bag.length >= CUPS || bag.filter((q) => q === n).length >= 2 ? 'disabled' : ''} data-ui='${attr({ k: 'add', n })}'>${n}</button>`;
  return `${urgent(v.deadline)}<p class="status gr-status"><span>통에 넣을 숫자 일곱 개를 고르세요</span>${timer(v.deadline, x.now, 'xl')}</p>
    <div class="gr-mine">${Array.from({ length: CUPS }, (_, i) => cup(COLORS[i], i < nums.length ? nums[i] : '', i < nums.length ? '' : 'blank')).join('')}</div>
    <p class="hint center gr-tip">${bad ? `<b class="bad">${bad}</b>` : `고른 숫자는 작은 것부터 왼쪽 통에 들어갑니다 · 합 <b>${sum}</b> / 30`}</p>
    <div class="keypad">${[1, 2, 3, 4, 5].map(key).join('')}<button class="key" data-ui='${attr({ k: 'bs' })}'>←</button>${[6, 7, 8, 9, 0].map(key).join('')}<button class="key word" data-ui='${attr({ k: 'clr' })}'>지움</button></div>
    <button class="btn primary wide" ${nums.length === CUPS && !bad && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'place', m: v.matchNo, nums })}' data-clear="1">${nums.length === CUPS ? '이 배치로 정하기 (바꿀 수 없음)' : `숫자 ${CUPS - nums.length}개를 더 고르세요`}</button>
    <p class="hint center">같은 숫자는 두 번까지 · 시간 안에 정하지 않으면 0·1·2·3·4·5·6</p>`;
}

export function phoneHtml(v, pv, x) {
  const board = boardHtml(v, x, pv);
  const status = `<p class="status gr-status">${statusText(v, x)}</p>`;
  const foot = `${logHtml(v)}${standingsHtml(v)}`;
  if (v.phase === 'over') return `${status}${lastHtml(v)}${standingsHtml(v)}`;
  if (v.phase === 'between') return `${status}${board}${lastHtml(v)}${standingsHtml(v)}`;
  if (!pv || !pv.playing) return `${status}${board}<div class="panel center"><p>이번 대국은 쉽니다. 이긴 사람과 다음 대국을 합니다.</p></div>${foot}`;
  if (v.phase === 'place') {
    if (!pv.nums) return `${placeHtml(v, pv, x)}${standingsHtml(v)}`;
    return `${status}${board}${myCupsHtml(pv)}<div class="panel center"><p>배치를 마쳤습니다. 상대를 기다리는 중입니다.</p></div>${standingsHtml(v)}`;
  }
  const note = pv.auto ? '<p class="hint center">시간 안에 배치하지 않아 0·1·2·3·4·5·6이 되었습니다.</p>' : '';
  if (v.cur !== x.me) {
    const wait = v.phase === 'show' ? '' : `<div class="panel center"><p>${pv.myPick !== null ? `내가 낸 통 <b>${pv.nums[pv.myPick]}</b> · 상대를 기다리는 중` : '상대 차례입니다'}</p></div>`;
    return `${status}${board}${myCupsHtml(pv)}${note}${wait}${foot}`;
  }
  const sel = Number.isInteger(x.local.sel) && !pv.used[x.local.sel] ? x.local.sel : -1;
  return `${urgent(v.deadline)}${status}${board}${myCupsHtml(pv, { pick: true, sel })}${note}
    <button class="btn primary wide" ${sel >= 0 && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'pick', m: v.matchNo, r: v.round, i: sel })}' data-clear="1">${sel >= 0 ? `${COLOR_NAMES[COLORS[sel]]} 통(${pv.nums[sel]}) 내기` : '낼 통을 누르세요'}</button>
    <p class="hint center">상대에게는 통의 색만 보입니다 · 시간 안에 내지 않으면 가장 왼쪽 통</p>${foot}`;
}

// 규칙 안내의 움직이는 예시. 두 사람의 배치와 세 번의 비교를 규칙 파일로 그대로 진행해 공용 화면 판을 보여 준다.
const DEMO = { a: [0, 1, 3, 4, 5, 7, 9], b: [0, 2, 3, 4, 5, 6, 8], wrong: [2, 3, 4, 5, 6, 7, 8] };
const DEMO_PICKS = [['a', 3, 'b', 6], ['b', 0, 'a', 2], ['a', 4, 'b', 4]];   // [선, 선의 통, 상대, 상대의 통]

function demoPlay() {
  const st = createState({ players: [{ id: 'a', name: 'A' }, { id: 'b', name: 'B' }], seed: 1, now: 0 });
  Object.assign(st, { pair: ['a', 'b'], lead: 'a' });
  const ctx = { now: 0 };
  const act = (pid, a) => { const r = applyAction(st, pid, { ...a, m: st.matchNo, r: st.round }, ctx); if (!r.ok) throw new Error(`그라데이션 예시: ${r.error}`); };
  const snap = () => JSON.parse(JSON.stringify(publicView(st)));
  act('a', { t: 'place', nums: DEMO.a });
  act('b', { t: 'place', nums: DEMO.b });
  return DEMO_PICKS.map(([lead, li, follow, fi]) => {
    if (st.lead !== lead) throw new Error('그라데이션 예시: 선이 어긋남');
    act(lead, { t: 'pick', i: li });
    const before = snap();
    act(follow, { t: 'pick', i: fi });
    const after = snap();
    act('@host', { t: 'force' });   // 공용 화면의 "대신 진행"과 같은 길(참가자가 보낸 force는 거절되므로 '@host'로 보낸다. 2026-12-13)
    return { before, after, p: after.plays[after.plays.length - 1] };
  });
}

export function rulesHtml() {
  const rounds = demoPlay();
  const wins = rounds.map((r) => r.p.win);
  if (wins.join() !== 'b,a,' || checkPlacement(DEMO.a) || !checkPlacement(DEMO.wrong)) throw new Error('그라데이션 예시: 결과가 어긋남');
  const x = { me: null };
  const sum = (nums) => nums.reduce((a, b) => a + b, 0);
  const row = (nums) => `<div class="gr-mine">${nums.map((n, i) => cup(COLORS[i], n)).join('')}</div>`;
  const note = (text, cls = '') => `<p class="gr-demo-note ${cls}">${text}</p>`;
  const scene = ({ before, after, p }) => {
    const num = (id) => (p.lead === id ? p.ln : p.fn);
    const res = `<b>A</b> ${num('a')} 대 ${num('b')} <b>B</b> · ${p.win ? `${p.win.toUpperCase()} 1점, 다음 선` : '같아서 점수 없음, 선 그대로'}`;
    return `<div class="demo-stack"><div class="demo-out">${boardHtml(before, x)}</div><div class="demo-late">${boardHtml(after, x)}</div></div>${note(res, 'demo-after strong')}`;
  };
  return demoHtml([
    { caption: '통 일곱 개에 왼쪽부터 같거나 커지게 숨깁니다. 합은 30 이하여야 합니다.',
      html: `${note('A의 배치 · A만 숫자를 봅니다')}${row(DEMO.a)}${note(`합 ${sum(DEMO.a)} · 맞는 배치`, 'ok')}<div class="demo-late">${row(DEMO.wrong)}${note(esc(checkPlacement(DEMO.wrong)), 'bad')}</div>` },
    { caption: '흰 통은 가운데 수입니다. B는 오른쪽 끝 통(8)을 내서 이깁니다.', html: scene(rounds[0]) },
    { caption: '진한 회색은 가장 작은 수도 가장 큰 수도 됩니다. 이번엔 B의 0이었습니다.', html: scene(rounds[1]) },
    { caption: '같으면 점수 없이 선이 그대로입니다. 일곱 번 뒤 점수가 높은 쪽이 이깁니다.', html: scene(rounds[2]) },
  ], { sec: 4.2, title: '움직이는 예시 · 숫자는 예시에서만 보임' });
}
