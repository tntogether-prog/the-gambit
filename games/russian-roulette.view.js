// 러시안 룰렛 화면.
// 카드 여섯 장을 "지금 대응하는 자리" 앞에 그린다. 화살표가 가리키는 자리 앞에 카드 1이 있고, 화살표를 돌리면 카드 여섯 장이 통째로 옆자리로 넘어간다.
// 색은 모두에게 보이는 조사 직후 잠깐과 게임이 끝난 뒤에만 보인다. 혼자 본 결과는 그 사람 폰에만 나온다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { COST, createState, applyAction, publicView, losers } from './russian-roulette.logic.js';

const COLOR = { B: '검정', W: '흰색' };
const pairText = (p) => `${p + 1}·${((p + 1) % 6) + 1}`;
// 숫자 뒤에 붙는 조사(1 일, 3 삼, 6 육은 받침이 있다)
const JONG = { 1: true, 2: false, 3: true, 4: false, 5: false, 6: true };
const eun = (n) => `${n}${JONG[n] ? '은' : '는'}`;
const gwa = (n) => `${n}${JONG[n] ? '과' : '와'}`;
const eul = (n) => `${n}${JONG[n] ? '을' : '를'}`;
/** "1·2를"처럼 두 칸 뒤에 목적격 조사를 붙인다. */
const pairEul = (p) => `${p + 1}·${eul(((p + 1) % 6) + 1)}`;
const nameOf = (v, id) => { const s = v.seats.find((x) => x.id === id); return s ? s.name : '?'; };
const pos = (i, r) => { const a = ((i * 60 - 90) * Math.PI) / 180; return `left:${(50 + r * Math.cos(a)).toFixed(2)}%;top:${(50 + r * Math.sin(a)).toFixed(2)}%`; };

/** 둥근 판. picked: 폰에서 고르고 있는 두 칸(쌍 번호), mine: 내가 혼자 본 결과(내 폰에서만). */
function ringHtml(v, x, { picked = null, mine = null, mini = false } = {}) {
  const face = {};                                                     // 카드 번호(0부터) → 보여 줄 색
  if (v.cards) v.cards.forEach((c, i) => { face[i] = c; });
  else if (v.shown && v.shown.kind === 'pub') { face[v.shown.pair] = v.shown.colors[0]; face[(v.shown.pair + 1) % 6] = v.shown.colors[1]; }
  const mineFace = {};
  if (!v.cards && mine && mine.colors) { mineFace[mine.pair] = mine.colors[0]; mineFace[(mine.pair + 1) % 6] = mine.colors[1]; }
  const sel = picked === null ? [] : [picked, (picked + 1) % 6];
  const seats = v.seats.map((s, i) => {
    const card = (i - v.arrow + 6) % 6;
    const out = v.out && v.out.includes(s.id);
    const c = face[card] || null, m = mineFace[card] || null;
    return `<div class="rr-seat ${v.cur === s.id ? 'cur' : ''} ${s.id === x.me ? 'me' : ''} ${out ? 'out' : ''} ${i === v.arrow ? 'aim' : ''}" style="${pos(i, 41)}"><small>자리 ${s.seat}</small><b>${esc(s.name)}</b>${s.skipped ? '<small class="zero">크레딧 0</small>' : ''}</div>
      <div class="rr-card ${c ? 'c-' + c : ''} ${!c && m ? 'm-' + m : ''} ${sel.includes(card) ? 'sel' : ''}" style="${pos(i, 21)}">${card + 1}</div>`;
  }).join('');
  return `<div class="rr-ring ${mini ? 'mini' : ''}"><div class="rr-arrow" style="transform:rotate(${v.arrow * 60}deg)"></div>${seats}</div>`;
}

function shownText(v) {
  const s = v.shown;
  if (!s) return '';
  const who = `<b>${esc(nameOf(v, s.by))}</b>`;
  if (s.kind === 'pub') return `${who}: 카드 ${pairEul(s.pair)} 모두에게 공개 · 카드 ${eun(s.pair + 1)} <b>${COLOR[s.colors[0]]}</b>, 카드 ${eun(((s.pair + 1) % 6) + 1)} <b>${COLOR[s.colors[1]]}</b>${s.auto ? ' <span class="tag">시간 초과</span>' : ''}`;
  if (s.kind === 'rot') return `${who}: 화살표를 시계 방향으로 ${s.n}자리 옮김`;
  return `${who}: 봉투 (혼자 보기 또는 적립)`;
}

function recentHtml(v) {
  if (!v.recent.length) return '';
  const line = (e) => (e.kind === 'pub' ? `카드 ${pairText(e.pair)} 공개 조사${e.auto ? ' (시간 초과)' : ''}` : e.kind === 'rot' ? `화살표 ${e.n}자리` : '봉투');
  return `<div class="panel rr-recent"><h4>최근 행동 (색은 남기지 않습니다)</h4><ol>${v.recent.slice().reverse().map((e) => `<li><span class="who">${esc(nameOf(v, e.by))}</span><span>${line(e)}</span></li>`).join('')}</ol></div>`;
}

function costHtml() {
  return `<p class="hint rr-cost">공개 조사 ${COST.pub} · 혼자 보기 ${COST.priv} · 적립 1~3 · 화살표 한 자리 ${COST.rot1}, 두 자리 ${COST.rot2}</p>`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') {
    const outs = v.seats.filter((s) => v.out.includes(s.id));
    return `<header class="g-head"><h2>러시안 룰렛</h2><span class="pill">카드 공개</span></header>
      ${ringHtml(v, x)}
      <p class="status"><span>검정 카드: ${outs.map((s) => `자리 ${s.seat} <b>${esc(s.name)}</b>`).join(', ')}</span></p>
      <p class="hint">카드 1은 화살표가 가리키는 자리의 것이고, 거기서부터 시계 방향으로 한 장씩 대응합니다.</p>`;
  }
  const status = v.phase === 'turn' ? `<span><b>${esc(nameOf(v, v.cur))}</b> 차례</span>${timer(v.deadline, x.now, 'xl')}`
    : `<span>${shownText(v)}</span>`;
  const ending = v.ending ? '<div class="panel hot center"><p><b>세 번째 사람의 크레딧이 0이 되었습니다.</b></p><p>곧 카드를 모두 공개합니다.</p></div>' : '';
  return `<header class="g-head"><h2>러시안 룰렛</h2><span class="pill">${v.lap}바퀴 · ${v.no}번째 차례</span><span class="pill quiet">검정 2장 · 흰색 4장</span></header>
    <div class="g-cols"><div>${ringHtml(v, x)}</div><aside><p class="status rr-status">${status}</p>${ending}${recentHtml(v)}${v.ending ? '' : costHtml()}</aside></div>`;
}

export const localKey = (v) => `rr:${v.no}:${v.phase}`;
export function reduceLocal(local, msg) {
  if (msg.k === 'act') return { act: msg.act, pair: local.pair ?? null, n: local.n ?? null };
  if (msg.k === 'pair') return { ...local, pair: msg.p };
  if (msg.k === 'n') return { ...local, n: msg.n };
  return local;
}

export function announce(v) {
  return v.ending ? { key: 'ending', text: '세 번째 사람의 크레딧이 0이 되었습니다. 카드를 모두 공개합니다.' } : null;
}

export function forceInfo(v) {
  if (v.phase === 'turn') return { label: '차례 넘기기 (칸 1·2 공개 조사)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 차례' };
  return null;
}

/** 내가 혼자 본 결과. 내 다음 차례가 오면 사라진다. */
function mineHtml(pv) {
  const m = pv.mine;
  if (!m) return '';
  const a = m.pair + 1, b = ((m.pair + 1) % 6) + 1;
  const body = m.kind === 'peek' ? `혼자 본 결과: 카드 ${eun(a)} <b>${COLOR[m.colors[0]]}</b>, 카드 ${eun(b)} <b>${COLOR[m.colors[1]]}</b>`
    : m.hit ? `적립 합계가 6에 닿아 카드 ${gwa(a)} ${eul(b)} 서로 바꿨습니다. 지금 카드 ${eun(a)} <b>${COLOR[m.colors[0]]}</b>, 카드 ${eun(b)} <b>${COLOR[m.colors[1]]}</b>입니다`
      : `${m.n}크레딧을 적립했습니다. 합계가 아직 6에 닿지 않았습니다`;
  return `<div class="panel rr-mine"><p>${body}</p><p class="hint">나에게만 보입니다. 내 다음 차례가 오면 사라집니다.</p></div>`;
}

export function phoneHtml(v, pv, x) {
  const me = v.seats.find((s) => s.id === x.me);
  const head = `<span class="pill">${v.no}번째 차례</span>`;
  const credit = `<span class="rr-bal">내 크레딧 <b>${pv.bal}</b></span>`;
  if (v.phase !== 'turn' || v.cur !== x.me) {
    const status = v.phase === 'turn' ? `<span><b>${esc(nameOf(v, v.cur))}</b> 차례</span>${timer(v.deadline, x.now)}` : `<span>${shownText(v)}</span>`;
    return `<p class="status">${head}${credit}</p><p class="status rr-status">${status}</p>
      ${v.ending ? '<div class="panel hot center"><p>세 번째 사람의 크레딧이 0이 되었습니다. 곧 카드를 모두 공개합니다.</p></div>' : ''}
      ${ringHtml(v, x, { mine: pv.mine })}${mineHtml(pv)}
      ${pv.bal === 0 ? '<p class="hint center">크레딧을 다 써서 내 차례는 건너뜁니다</p>' : ''}${recentHtml(v)}
      <p class="hint center">나는 자리 ${me ? me.seat : '?'}입니다. 내 앞의 카드가 지금 나에게 대응한 카드입니다.</p>`;
  }
  // 내 차례: 행동 → (두 칸) → (적립 크레딧) → 실행
  const L = x.local;
  const act = L.act || null;
  const acts = [
    ['pub', '공개 조사', COST.pub], ['priv', '혼자 보기', COST.priv], ['save', '적립', 1],
    ['rot1', '화살표 한 자리', COST.rot1], ['rot2', '화살표 두 자리', COST.rot2],
  ];
  const actBtns = acts.map(([id, label, cost]) => `<button class="btn rr-act ${act === id ? 'sel' : ''}" ${pv.bal < cost ? 'disabled' : ''} data-ui='${attr({ k: 'act', act: id })}'>${label}<small>${id === 'save' ? '1~3' : cost}</small></button>`).join('');
  const needPair = act === 'pub' || act === 'priv' || act === 'save';
  const nBtns = act === 'save' ? `<div class="rr-row"><span class="hint">적립할 크레딧</span><div class="rr-pairs three">${[1, 2, 3].map((n) => `<button class="btn ${L.n === n ? 'sel' : ''}" ${pv.bal < n ? 'disabled' : ''} data-ui='${attr({ k: 'n', n })}'>${n}</button>`).join('')}</div></div>` : '';
  const pairBtns = needPair ? `<p class="hint rr-lab">${act === 'save' ? '합계가 6에 닿으면 서로 바꿀 두 칸' : '볼 두 칸'}</p><div class="rr-pairs">${[0, 1, 2, 3, 4, 5].map((p) => `<button class="btn ${L.pair === p ? 'sel' : ''}" data-ui='${attr({ k: 'pair', p })}'>${pairText(p)}</button>`).join('')}</div>` : '';
  let send = null, label = '행동을 고르세요';
  const pairOk = Number.isInteger(L.pair);
  if (act === 'pub') { label = pairOk ? `카드 ${pairEul(L.pair)} 모두에게 보이기 (1)` : '볼 두 칸을 고르세요'; if (pairOk) send = { t: 'peek', k: v.no, open: true, pair: L.pair }; }
  if (act === 'priv') { label = pairOk ? `카드 ${pairEul(L.pair)} 혼자 보기 (2)` : '볼 두 칸을 고르세요'; if (pairOk) send = { t: 'peek', k: v.no, open: false, pair: L.pair }; }
  if (act === 'save') {
    const nOk = Number.isInteger(L.n) && L.n <= pv.bal;
    label = !pairOk ? '바꿀 두 칸을 고르세요' : !nOk ? '적립할 크레딧을 고르세요' : `${L.n}크레딧 적립 (차면 카드 ${pairText(L.pair)} 바꾸기)`;
    if (pairOk && nOk) send = { t: 'save', k: v.no, n: L.n, pair: L.pair };
  }
  if (act === 'rot1') { label = '화살표를 시계 방향으로 한 자리 (3)'; send = { t: 'turn', k: v.no, by: 1 }; }
  if (act === 'rot2') { label = '화살표를 시계 방향으로 두 자리 (4)'; send = { t: 'turn', k: v.no, by: 2 }; }
  return `<p class="status"><span><b>내 차례</b></span>${timer(v.deadline, x.now)}${credit}</p>${urgent(v.deadline)}
    ${ringHtml(v, x, { picked: needPair && pairOk ? L.pair : null, mini: true })}
    <div class="rr-acts">${actBtns}</div>${nBtns}${pairBtns}
    <button class="btn primary wide" ${send && !x.busy ? '' : 'disabled'} ${send ? `data-send='${attr(send)}' data-clear="1"` : ''}>${label}</button>
    <p class="hint center">45초 안에 실행하지 않으면 칸 1·2를 모두에게 보이는 조사(1크레딧)를 한 것으로 합니다</p>`;
}

// 규칙 안내의 움직이는 예시. 여섯 사람의 여덟 차례를 규칙 파일로 그대로 진행하고, 그중 장면 다섯 개를 보여 준다.
// 카드는 1~6 가운데 2와 6이 검정인 판으로 정해 둔다(예시에서만 색을 보여 준다).
const DEMO_IDS = ['a', 'b', 'c', 'd', 'e', 'f'];
const DEMO_CARDS = ['W', 'B', 'W', 'W', 'W', 'B'];
const DEMO_TURNS = [['a', { t: 'peek', pair: 0, open: true }], ['b', { t: 'turn', by: 1 }], ['c', { t: 'peek', pair: 1, open: false }], ['d', { t: 'save', n: 3, pair: 0 }],
  ['e', { t: 'save', n: 2, pair: 4 }], ['f', { t: 'peek', pair: 4, open: false }], ['b', { t: 'peek', pair: 0, open: false }], ['c', { t: 'save', n: 1, pair: 1 }]];

function demoPlay() {
  const st = createState({ players: DEMO_IDS.map((id) => ({ id, name: id.toUpperCase() })), seed: 1, now: 0 });
  Object.assign(st, { seats: DEMO_IDS.slice(), cards: DEMO_CARDS.slice(), cur: 'a' });
  return DEMO_TURNS.map(([pid, a]) => {
    if (st.cur !== pid) throw new Error('러시안 룰렛 예시: 차례가 어긋남');
    const before = { arrow: st.arrow, cards: st.cards.slice() };
    const r = applyAction(st, pid, { ...a, k: st.no }, { now: 0 });
    if (!r.ok) throw new Error(`러시안 룰렛 예시: ${r.error}`);
    const out = { pid, a, before, view: JSON.parse(JSON.stringify(publicView(st))), mine: st.mine[pid] ? { ...st.mine[pid] } : null, cards: st.cards.slice(), arrow: st.arrow, losers: losers(st) };
    applyAction(st, '@host', { t: 'force' }, { now: 0 });                   // 결과 보여 주기를 끝내고 다음 차례로
    return out;
  });
}

/** 예시용 둥근 판. move: 이 장면에서 화살표가 돌아가는 자리 수(카드도 함께 옮겨 간다). face: 처음부터 보이는 색, late: 장면 중간에 드러나는 색, sel: 테두리를 칠할 카드. */
function demoRing(names, arrow, { move = 0, face = {}, late = {}, sel = [] } = {}) {
  const goPos = (from, to) => {
    const xy = (seatF) => { const a = ((seatF * 60 - 90) * Math.PI) / 180; return [(50 + 21 * Math.cos(a)).toFixed(2), (50 + 21 * Math.sin(a)).toFixed(2)]; };
    const [x0, y0] = xy(from), [xm, ym] = xy((from + to) / 2), [x1, y1] = xy(to);
    return `--x0:${x0}%;--y0:${y0}%;--xm:${xm}%;--ym:${ym}%;--x1:${x1}%;--y1:${y1}%;left:${x1}%;top:${y1}%`;
  };
  const seats = names.map((name, i) => `<div class="rr-seat" style="${pos(i, 41)}"><small>자리 ${i + 1}</small><b>${name}</b></div>`).join('');
  const cards = DEMO_CARDS.map((_, card) => {
    const seat = (arrow + card) % 6;
    const where = move ? goPos(seat - move, seat) : pos(seat, 21);
    const lateCard = late[card] ? `<div class="rr-card c-${late[card]} demo-late" style="${pos(seat, 21)}">${card + 1}</div>` : '';
    return `<div class="rr-card ${face[card] ? 'c-' + face[card] : ''} ${sel.includes(card) ? 'sel' : ''} ${move ? 'demo-go' : ''}" style="${where}">${card + 1}</div>${lateCard}`;
  }).join('');
  return `<div class="rr-ring rr-demo"><div class="rr-arrow-wrap" style="transform:rotate(${arrow * 60}deg)"><div class="rr-arrow ${move ? 'demo-turn' : ''}" style="--rot0:${-move * 60}deg"></div></div>${seats}${cards}</div>`;
}

export function rulesHtml() {
  const t = demoPlay();
  const [peek, turn, , d, e, , , hit] = t;
  if (peek.view.shown.colors.join() !== 'W,B' || turn.arrow !== 1 || !hit.mine.hit || hit.losers.join() !== 'd,a') throw new Error('러시안 룰렛 예시: 결과가 어긋남');
  const names = DEMO_IDS.map((id) => id.toUpperCase());
  const line = (html, cls = '') => `<p class="rr-demo-line ${cls}">${html}</p>`;
  const env = (who, real) => `<span class="rr-demo-env"><b>${who}</b> ✉ 봉투 <small class="demo-late">(${real})</small></span>`;
  const [x, y] = [hit.mine.pair, (hit.mine.pair + 1) % 6];
  const lastFace = Object.fromEntries(hit.cards.map((c, i) => [i, c]));
  const outIds = DEMO_IDS.filter((id) => hit.losers.includes(id));
  return demoHtml([
    { caption: '화살표부터 1번이에요. A는 1크레딧으로 1번과 2번을 모두에게 보여 줘요.',
      html: `${demoRing(names, 0, { late: { 0: peek.view.shown.colors[0], 1: peek.view.shown.colors[1] } })}${line('<b>A</b>: 1·2 공개 조사 · 2는 검정(B 앞)', 'demo-after')}` },
    { caption: '3크레딧을 써서 화살표를 한 칸 돌리면 카드가 옆자리로 넘어가요.',
      html: `${demoRing(names, 1, { move: 1 })}${line('<b>B</b>: 화살표 한 자리 · 검정 2는 이제 C 앞', 'demo-after')}` },
    { caption: '혼자 보기는 2크레딧, 적립은 1~3크레딧이에요. 남들은 봉투만 봐요.',
      html: `${demoRing(names, 1)}<div class="rr-demo-envs">${env('C', '혼자 보기')}${env('D', `적립 ${d.a.n}`)}${env('E', `적립 ${e.a.n}`)}</div>` },
    { caption: '적립 합계를 6으로 채운 C가 미리 고른 두 칸을 바꾸고, 결과는 혼자 봅니다.',
      html: `${demoRing(names, 1, { sel: [x, y] })}${line(`<b>C</b> ✉ 봉투 <small>(적립 ${hit.a.n} · 합계 6)</small>`)}${line(`${x + 1}·${y + 1}을 바꿈 · C만 봄: ${x + 1} ${COLOR[hit.mine.colors[0]]}, ${y + 1} ${COLOR[hit.mine.colors[1]]}`, 'demo-late')}` },
    { caption: '세 번째 사람의 크레딧이 0이 되면 끝. 검정 카드 앞의 두 사람이 탈락합니다.',
      html: `${demoRing(names, 1, { late: lastFace })}${line(`이대로 끝난다면 · 자리 ${outIds.map((id) => DEMO_IDS.indexOf(id) + 1).join('·')}(${outIds.map((id) => id.toUpperCase()).join('·')}) 탈락`, 'demo-after bad')}` },
  ], { sec: 4.5, title: '움직이는 예시 · 카드 색은 예시에서만 보임' });
}
