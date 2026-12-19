// 힛스테이 화면.
// 가린 두 장은 그 사람의 폰에만 보인다. 공용 화면과 남의 폰에는 공개한 한 장과 더 받은 카드만 나온다.
// 카드를 모두 여는 것은 포기하지 않은 사람끼리 가릴 때뿐이고, 포기한 사람의 가린 카드는 끝까지 나오지 않는다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { createState, applyAction, publicView, sumOf } from './hit-stay.logic.js';

const num = (c) => (c < 0 ? `−${-c}` : `${c}`);
const card = (c, cls = '') => `<i class="hs-card ${cls}">${c === null ? '' : num(c)}</i>`;
const chips = (n) => `<b>${n}</b>개`;
const seatOf = (v, id) => v.seats.find((s) => s.id === id);
const nameOf = (v, id) => { const s = seatOf(v, id); return s ? esc(s.name) : '?'; };
const names = (v, ids) => ids.map((id) => `<b>${nameOf(v, id)}</b>`).join(', ');
const NTH = { 1: '첫 번째', 2: '두 번째' };
// 숫자 뒤에 붙는 조사. 끝자리로 받침을 가린다(0 영·십, 1 일, 3 삼, 6 육, 7 칠, 8 팔은 받침이 있고, 1·7·8은 ㄹ받침이다).
const JONG = [true, true, false, true, false, false, true, true, true, false];
const RIEUL = [false, true, false, false, false, false, false, true, true, false];
const eul = (n) => `${num(n)}${JONG[Math.abs(n) % 10] ? '을' : '를'}`;
const ro = (n) => { const d = Math.abs(n) % 10; return `${num(n)}${JONG[d] && !RIEUL[d] ? '으로' : '로'}`; };
/** 이번 판 결과를 보여 주는 중인가(게임이 끝난 뒤의 마지막 판도 같다). */
const shown = (v) => (v.phase === 'show' || v.phase === 'over' ? v.show : null);

/** 이번 판에 한 일 한 줄. */
function actLine(v, a) {
  const late = a.auto ? ' <span class="tag">시간 초과</span>' : '';
  if (a.t === 'nobet') return `<span class="quiet">더 걸 수 있는 칩이 없어 ${NTH[a.no]} 베팅을 건너뜁니다</span>`;
  if (a.t === 'empty') return '<span class="quiet">카드가 떨어져 카드 받기를 마칩니다</span>';
  const who = `<b>${nameOf(v, a.by)}</b>`;
  if (a.t === 'check') return `${who} 걸지 않고 넘김`;
  if (a.t === 'call') return `${who} 맞춤 · 모두 ${a.total}개`;
  if (a.t === 'raise') return `${who} ${a.n}개 더 걸기 · 모두 ${a.total}개`;
  if (a.t === 'fold') return `${who} 포기${late}`;
  if (a.t === 'hit') return `${who} 한 장 더 ${card(a.c, 'tiny')}`;
  return `${who} 멈춤${late}`;
}

/** 이번 판에 한 일. 길어지면 뒤의 keep줄만 보여 준다. */
function actsHtml(v, keep) {
  if (!v.acts.length) return '';
  const cut = Math.max(0, v.acts.length - keep);
  return `<ol class="hs-acts">${cut ? `<li class="quiet">앞의 ${cut}줄은 줄였습니다</li>` : ''}${v.acts.slice(cut).map((a) => `<li>${actLine(v, a)}</li>`).join('')}</ol>`;
}

/** 방금 끝난 판을 글로. */
function showText(v) {
  const s = v.show;
  if (!s) return '';
  const bust = s.busts.length ? ` ${names(v, s.busts)} 님은 칩을 모두 잃었습니다.` : '';
  if (s.kind === 'fold') return `모두 포기하고 ${names(v, s.win)} 님만 남았습니다. 판돈 ${chips(s.pot)}를 가져갑니다. 카드는 열지 않습니다.${bust}`;
  const w = s.win[0];
  if (s.why === 'allover') return `모두 한계 숫자 ${eul(s.limit)} 넘었습니다. 남은 ${s.win.length}명이 판돈 ${chips(s.pot)}를 나눕니다.${bust}`;
  if (s.why === 'split') return `합 ${s.hands[w].sum}, 카드 ${s.hands[w].n}장으로 같습니다. ${names(v, s.win)} 님이 판돈 ${chips(s.pot)}를 나눕니다.${bust}`;
  if (s.why === 'count') return `합이 ${ro(s.hands[w].sum)} 같아 카드가 더 많은 ${names(v, s.win)} 님(${s.hands[w].n}장)이 판돈 ${chips(s.pot)}를 가져갑니다.${bust}`;
  return `${names(v, s.win)} 님이 합 ${ro(s.hands[w].sum)} 판돈 ${chips(s.pot)}를 가져갑니다.${bust}`;
}

function statusText(v, x) {
  if (v.phase === 'over') {
    const first = v.final[0];
    if (v.semi) return `<span>준결승 1위 <b>${nameOf(v, first)}</b> 님 결승 직행 · 나머지 ${v.seats.length - 1}명은 탈락 매치에서 한 명만 결승에 진출합니다.</span>`;
    return `<span><b>${nameOf(v, first)}</b> 님 1위 · ${v.how === 'cap' ? `${v.maxHands}판이 지나 칩이 많은 순서로 정했습니다` : '마지막까지 칩을 가졌습니다'}</span>`;
  }
  if (v.phase === 'show') return `<span>${showText(v)}</span>`;
  if (v.phase === 'open') {
    const all = v.seats.filter((s) => s.dealt), done = all.filter((s) => s.picked);
    return `<span>공개할 카드 한 장을 고르는 중 · ${done.length} / ${all.length}명</span>${timer(v.deadline, x.now, 'xl')}`;
  }
  const who = v.cur === x.me ? '<b>내</b>' : `<b>${nameOf(v, v.cur)}</b> 님`;
  const what = v.phase === 'bet' ? `${NTH[v.betNo]} 베팅` : `카드 받기 ${v.lap}바퀴`;
  return `<span>${what} · ${who} 차례</span>${timer(v.deadline, x.now, 'xl')}`;
}

/** 한 사람의 카드 줄(모두에게 보이는 대로). */
function cardsOf(v, s) {
  const sh = shown(v);
  const hand = sh && sh.hands && sh.hands[s.id];
  if (hand) return hand.cards.map((c, i) => card(c, i < 3 && i !== hand.open ? 'hid' : '')).join('');      // 모두 연 판: 가렸던 두 장은 점선 테두리
  if (!s.dealt) return '';
  if (v.phase === 'open') return card(null, 'back').repeat(3);
  return `${card(s.open[0])}${card(null, 'back').repeat(2)}${s.open.slice(1).map((c) => card(c)).join('')}`;
}

/** 자리 순서대로 한 줄씩: 이름, 카드, 상태, 건 칩, 가진 칩. */
function seatsHtml(v, x) {
  const sh = shown(v);
  return `<ul class="hs-seats">${v.seats.map((s) => {
    const hand = sh && sh.hands && sh.hands[s.id];
    const won = sh && sh.win.includes(s.id);
    const tags = [];
    if (s.out) tags.push(`<span class="tag bad">${s.outNo}번째로 칩을 모두 잃음</span>`);
    else if (v.phase === 'open') tags.push(s.picked ? '<span class="tag ok">골랐음</span>' : '<span class="tag">고르는 중</span>');
    if (!s.out || (sh && sh.busts.includes(s.id))) {
      if (s.folded) tags.push('<span class="tag">포기</span>');
      else if (hand) tags.push(`<span class="tag ${hand.sum > sh.limit ? 'bad' : 'ok'}">합 ${num(hand.sum)}${hand.sum > sh.limit ? ' · 넘음' : ''}</span>`);
      else if (s.stayed && !sh) tags.push('<span class="tag">멈춤</span>');
      if (s.auto && v.phase !== 'open' && !sh) tags.push('<span class="tag quiet">공개 카드 자동</span>');
    }
    if (won) tags.push(`<span class="tag hot">+${sh.gain[s.id]}</span>`);
    const bet = sh ? (sh.paid[s.id] ? `낸 칩 <b>${sh.paid[s.id]}</b>` : '') : s.dealt ? `건 칩 <b>${s.bet}</b>` : '';
    return `<li class="${v.cur === s.id ? 'cur' : ''} ${s.id === x.me ? 'me' : ''} ${s.out ? 'out' : ''} ${s.folded ? 'folded' : ''} ${won ? 'won' : ''}">
      <span class="hs-who"><small>자리 ${s.seat}${s.id === v.dealer && v.phase !== 'over' ? ' · <em>선</em>' : ''}</small><b>${esc(s.name)}</b></span>
      <span class="hs-cards">${cardsOf(v, s)}</span>
      <span class="hs-tags">${tags.join('')}</span>
      <span class="hs-bet">${bet}</span>
      <span class="hs-stack">칩 <b>${s.stack}</b></span></li>`;
  }).join('')}</ul>`;
}

/** 한계 숫자와 판돈. */
function boardHtml(v) {
  const sh = shown(v);
  return `<div class="hs-nums"><div class="hs-limit"><span class="hint">한계 숫자</span><b>${v.limit}</b></div>
    <div class="hs-pot"><span class="hint">판돈</span><b>${sh ? sh.pot : v.pot}</b></div></div>`;
}

const anteText = (v) => (v.ante < v.anteFull ? `기본금 ${v.ante}개 (칩이 모자라 ${v.anteFull}개에서 줄임)` : `기본금 ${v.ante}개`);

export function publicHtml(v, x) {
  const pills = `<span class="pill">${v.hand} / ${v.maxHands}번째 판</span><span class="pill">${anteText(v)}</span><span class="pill">남은 카드 ${v.deckLeft}장</span><span class="pill quiet">35장 · 판마다 새로 섞음</span>`;
  const side = v.phase === 'over' ? `<p class="hint">마지막 판: ${showText(v)}</p>`
    : `${actsHtml(v, 5) || `<p class="hint">모두 기본금 ${v.ante}개를 냈습니다.</p>`}
      <p class="hint hs-note">가린 두 장은 각자의 폰에만 보입니다. 포기한 사람의 카드는 열지 않습니다.</p>`;
  return `<header class="g-head"><h2>${v.semi ? '준결승 · ' : ''}힛스테이</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status hs-status">${statusText(v, x)}</p>
    <div class="g-cols hs-cols"><div>${seatsHtml(v, x)}</div><aside>${boardHtml(v)}${side}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 새 판의 한계 숫자와 판 결과. */
export function announce(v) {
  const name = (id) => { const s = seatOf(v, id); return s ? s.name : ''; };
  if (v.phase === 'open') return { key: `hs-o${v.hand}`, text: `${v.semi && v.hand === 1 ? '준결승 힛스테이입니다. ' : ''}${v.hand}번째 판. 한계 숫자는 ${v.limit}입니다. 공개할 카드를 고르세요.` };
  const s = v.show;
  if (v.phase !== 'show' || !s) return null;
  const who = s.win.map(name).join(', ');
  const bust = s.busts.length ? ` ${s.busts.map(name).join(', ')} 님은 칩을 모두 잃었습니다.` : '';
  const text = s.kind === 'fold' ? `${who} 님만 남아 판돈 ${s.pot}개를 가져갑니다.`
    : s.why === 'allover' ? `모두 한계 숫자를 넘었습니다. 판돈 ${s.pot}개를 나눕니다.`
      : s.win.length > 1 ? `${who} 님이 판돈 ${s.pot}개를 나눕니다.` : `${who} 님이 합 ${ro(s.hands[s.win[0]].sum)} 판돈 ${s.pot}개를 가져갑니다.`;
  const direct = v.semi && v.finalist ? ` 준결승 1위 ${name(v.finalist)} 님이 결승에 직행합니다. 나머지 분들은 탈락 매치에 참여합니다.` : '';
  return { key: `hs-s${v.seq}`, text: `${text}${bust}${direct}` };
}

export function forceInfo(v) {
  if (v.phase === 'open') return { label: '바로 공개 (고르지 않은 사람은 처음 받은 카드)', confirm: true };
  if (v.phase === 'bet') return { label: '차례 넘기기 (포기로 처리)', confirm: true };
  if (v.phase === 'hit') return { label: '차례 넘기기 (멈춤으로 처리)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 판' };
  return null;
}

export const localKey = (v) => `hs:${v.hand}:${v.k}:${v.phase}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'set') return { ...local, n: msg.n };
  if (msg.k === 'pick') return { ...local, i: msg.i };
  return local;
}

/** 내 카드와 합. 가린 두 장에는 파란 테두리를 둔다. */
function mineHtml(v, pv, opened = false) {
  if (!pv || !pv.cards) return '';
  const over = pv.sum > v.limit;
  const picked = Number.isInteger(pv.pick);
  const size = pv.cards.length >= 6 ? ' n6' : pv.cards.length >= 4 ? ' n4' : '';   // 카드가 늘면 한 줄에 들어가게 줄인다
  return `<div class="panel hs-mine"><div class="hs-cards big${size}">${pv.cards.map((c, i) => card(c, picked && !opened && i < 3 && i !== pv.pick ? 'mine' : '')).join('')}</div>
    <p>내 합 <b class="${over ? 'hs-over' : ''}">${num(pv.sum)}</b> / 한계 <b>${v.limit}</b>${over ? ' · <span class="hs-over">넘었습니다</span>' : ''}</p>
    <p class="hint">${opened ? '카드를 모두 열었습니다' : picked ? '파란 테두리 두 장은 나만 봅니다' : '아직 아무 카드도 공개되지 않았습니다'}</p></div>`;
}

export function phoneHtml(v, pv, x) {
  const me = seatOf(v, x.me);
  const head = `<p class="status hs-status">${statusText(v, x)}</p>${boardHtml(v)}`;
  const info = `<p class="hint center">${v.semi ? '준결승 · ' : ''}${v.hand} / ${v.maxHands}번째 판 · ${anteText(v)} · 남은 카드 ${v.deckLeft}장</p>`;
  const table = seatsHtml(v, x);
  if (v.phase === 'over') return `${head}${table}<p class="hint center">마지막 판: ${showText(v)}</p>`;
  const foot = `${table}${actsHtml(v, 5)}${info}`;
  if (!me) return `${head}${foot}`;
  if (me.out) return `${head}<div class="panel center"><p>칩을 모두 잃었습니다. ${v.semi ? '힛스테이가 끝나면 탈락 매치에 참여합니다.' : '남은 판은 지켜볼 수 있습니다.'}</p></div>${foot}`;
  if (v.phase === 'show') return `${head}${mineHtml(v, pv, !!(v.show && v.show.hands && v.show.hands[x.me]))}${foot}`;
  const dis = x.busy ? 'disabled' : '';
  const base = { h: v.hand, k: v.k };

  if (v.phase === 'open') {
    if (Number.isInteger(pv.pick)) return `${head}${mineHtml(v, pv)}<div class="panel center"><p>골랐습니다. 모두 고르면 한꺼번에 공개됩니다.</p></div>${foot}`;
    const i = [0, 1, 2].includes(x.local.i) ? x.local.i : null;
    const picks = pv.cards.map((c, k) => `<button class="hs-pick ${i === k ? 'sel' : ''}" data-ui='${attr({ k: 'pick', i: k })}'>${card(c)}</button>`).join('');
    return `${urgent(v.deadline)}${head}
      <div class="panel hot hs-open"><p class="center"><b>모두에게 공개할 카드 한 장을 고르세요</b></p><div class="hs-picks">${picks}</div>
        <p class="center">세 장의 합 <b>${num(pv.sum)}</b> / 한계 <b>${v.limit}</b></p>
        <button class="btn primary wide" ${i === null || x.busy ? 'disabled' : ''} ${i === null ? '' : `data-send='${attr({ t: 'open', h: v.hand, i })}' data-clear="1"`}>${i === null ? '카드를 누르세요' : `${num(pv.cards[i])} 공개하기 (바꿀 수 없음)`}</button>
        <p class="hint center">나머지 두 장은 나만 봅니다. 시간 안에 고르지 않으면 맨 왼쪽 카드가 공개됩니다.</p></div>${foot}`;
  }

  if (v.cur !== x.me) {
    const wait = me.folded ? '이번 판은 포기했습니다' : `${nameOf(v, v.cur)} 님이 고르고 있습니다`;
    return `${head}${mineHtml(v, pv)}<div class="panel center"><p>${wait}</p></div>${foot}`;
  }

  if (v.phase === 'bet') {
    const need = v.top - me.bet;                                       // 맞추려면 더 내야 하는 칩
    const room = v.cap - v.top;                                        // 더 걸 수 있는 칩
    const n = Math.max(1, Math.min(room, Number.isInteger(x.local.n) ? x.local.n : 1));
    const step = (to, text, off) => `<button class="btn" ${off ? 'disabled' : ''} data-ui='${attr({ k: 'set', n: to })}'>${text}</button>`;
    const pass = need > 0 ? `<button class="btn ok wide" ${dis} data-send='${attr({ t: 'call', ...base })}' data-clear="1">맞추기 (${need}개 냄)</button>`
      : `<button class="btn ok wide" ${dis} data-send='${attr({ t: 'check', ...base })}' data-clear="1">걸지 않고 넘기기</button>`;
    const raise = room >= 1 ? `<div class="ip-raise"><span class="hint">더 걸 칩</span>${step(n - 1, '−', n <= 1)}<output>${n}</output>${step(n + 1, '+', n >= room)}${step(room, `최대 ${room}`, n >= room)}</div>
      <button class="btn primary wide" ${dis} data-send='${attr({ t: 'raise', ...base, n })}' data-clear="1">${need > 0 ? `맞추고 ${n}개 더 걸기` : `${n}개 더 걸기`} (${need + n}개 냄)</button>` : '<p class="hint center">더 걸 수 있는 칩이 없습니다</p>';
    return `${urgent(v.deadline)}${head}${mineHtml(v, pv)}
      <div class="ip-ctl">${pass}${raise}
        <button class="btn warn wide" ${dis} data-send='${attr({ t: 'fold', ...base })}' data-clear="1">포기 (이번 판에 낸 ${me.bet}개를 잃음)</button></div>
      <p class="hint center">시간 안에 고르지 않으면 포기한 것으로 합니다</p>${foot}`;
  }

  return `${urgent(v.deadline)}${head}${mineHtml(v, pv)}
    <div class="ip-ctl"><button class="btn primary wide" ${dis} data-send='${attr({ t: 'hit', ...base })}' data-clear="1">한 장 더 받기 (모두에게 보임)</button>
      <button class="btn warn wide" ${dis} data-send='${attr({ t: 'stay', ...base })}' data-clear="1">멈추기 (이번 판에는 더 받지 못함)</button></div>
    <p class="hint center">시간 안에 고르지 않으면 멈춘 것으로 합니다</p>${foot}`;
}

// 규칙 안내의 움직이는 예시. 세 사람의 한 판을 규칙 파일로 그대로 진행한다(한계 숫자와 카드만 정해 준다).
// 실제 게임에서는 가린 두 장이 본인 폰에만 보인다. 예시에서는 점선 카드로 보여 준다.
const DEMO_IDS = ['a', 'b', 'c'];
const DEMO_CARDS = { a: [3, 4, -1], b: [5, 1, 2], c: [2, 6, 1] };

function demoPlay() {
  const st = createState({ players: DEMO_IDS.map((id) => ({ id, name: id.toUpperCase() })), seed: 1, now: 0 });
  Object.assign(st, { seats: DEMO_IDS.slice(), dealer: 0, limit: 9, cards: structuredClone(DEMO_CARDS), deck: [1, 1, 3, 2] });   // 더 받는 카드: A는 2, C는 3
  const act = (pid, a) => { const r = applyAction(st, pid, { ...a, h: st.hand, k: st.k }, { now: 0 }); if (!r.ok) throw new Error(`힛스테이 예시: ${r.error}`); };
  const snap = () => JSON.parse(JSON.stringify(publicView(st)));
  for (const id of DEMO_IDS) act(id, { t: 'open', i: 0 });
  const s0 = snap();
  act('a', { t: 'raise', n: 2 }); act('b', { t: 'call' }); act('c', { t: 'call' });
  const s1 = snap();
  act('a', { t: 'hit' }); act('b', { t: 'stay' }); act('c', { t: 'hit' });
  const s2 = snap();
  act('a', { t: 'stay' }); act('c', { t: 'stay' });
  act('a', { t: 'check' }); act('b', { t: 'check' }); act('c', { t: 'fold' });
  return { s0, s1, s2, end: snap(), cards: st.cards };
}

export function rulesHtml() {
  const d = demoPlay();
  const sh = d.end.show;
  if (d.s1.phase !== 'hit' || sumOf(d.cards.c) <= 9 || sh.why !== 'count' || sh.win.join() !== 'a' || sh.pot !== d.s1.pot) throw new Error('힛스테이 예시: 결과가 어긋남');
  const up = (id) => id.toUpperCase();
  const swap = (a, b) => `<span class="demo-swap"><span class="demo-out">${a}</span><span class="demo-late">${b}</span></span>`;
  const nums = (pot, potTo = pot) => `<div class="hs-nums"><div class="hs-limit"><span class="hint">한계</span><b>${d.s0.limit}</b></div><div class="hs-pot"><span class="hint">판돈</span><b>${pot === potTo ? pot : swap(pot, potTo)}</b></div></div>`;
  /** 한 사람의 카드 줄. extra: 더 받은 카드와 그 효과, tag·tagCls: 오른쪽 글. */
  const row = (id, { extra = [], tag = '', tagCls = '', cls = '' } = {}) => {
    const [o, ...hid] = DEMO_CARDS[id];
    return `<div class="hs-demo-row ${cls}"><b>${up(id)}</b><span class="hs-cards">${card(o)}${hid.map((c) => card(c, 'hid')).join('')}${extra.map(([c, k]) => card(c, k)).join('')}</span><span class="hs-demo-tag ${tagCls}">${tag}</span></div>`;
  };
  const line = (html, cls = '') => `<p class="hs-demo-line ${cls}">${html}</p>`;
  const hitOf = (id) => d.cards[id][3];
  const sum = (id) => sumOf(d.cards[id]);
  return demoHtml([
    { caption: '예를 들어 세 명이 세 장씩 받아 한 장만 공개하고 나머지는 숨겨요.',
      html: `${nums(d.s0.pot)}${DEMO_IDS.map((id) => row(id)).join('')}${line('점선 카드는 본인 폰에만 보입니다', 'demo-late hint')}` },
    { caption: '베팅은 선부터 넘기기·더 걸기·맞추기·포기 가운데 하나를 고릅니다.',
      html: `${nums(d.s0.pot, d.s1.pot)}${row('a', { tag: '2개 더', tagCls: 'demo-in' })}${row('b', { tag: '맞춤', tagCls: 'demo-late' })}${row('c', { tag: '맞춤', tagCls: 'demo-late' })}` },
    { caption: '선부터 한 장 더 받거나 멈춥니다. 더 받은 카드는 모두에게 보입니다.',
      html: `${nums(d.s1.pot)}${row('a', { extra: [[hitOf('a'), 'demo-in']], tag: `합 ${sum('a')}`, tagCls: 'demo-after' })}${row('b', { tag: `멈춤 · 합 ${sum('b')}`, tagCls: 'demo-late' })}${row('c', { extra: [[hitOf('c'), 'demo-late']], tag: `합 ${sum('c')} 넘음`, tagCls: 'demo-after bad' })}` },
    { caption: '한계를 넘지 않고 가장 큰 쪽이 가져갑니다. 합이 같으면 카드가 많은 쪽입니다.',
      html: `${nums(d.s1.pot)}${row('a', { extra: [[hitOf('a'), '']], tag: `합 ${sum('a')} · 4장`, cls: 'demo-win' })}${row('b', { tag: `합 ${sum('b')} · 3장` })}${row('c', { extra: [[hitOf('c'), '']], tag: '포기', tagCls: 'demo-in bad', cls: 'hs-demo-fold' })}${line(`합 ${sum('a')}로 같아 카드가 많은 <b>A</b>가 판돈 ${sh.pot}개`, 'demo-after strong')}` },
  ], { sec: 4.5, title: '세 명 예시 · 가린 카드는 예시에서만 보임' });
}
