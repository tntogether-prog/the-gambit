// 저격 홀덤 화면. 손패는 각자의 폰에만 보인다. 공용 화면에는 끝까지 간 사람의 손패만, 패를 열 때 나온다(포기한 사람의 손패는 어디에도 나오지 않는다).

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { RANKS, RANK_NAME, SNIPE_MIN, createState, applyAction, publicView } from './sniper-holdem.logic.js';

const nameOf = (v, id) => esc((v.seats.find((s) => s.id === id) || {}).name || '');
const card = (text, cls = '') => `<i class="sh-card ${cls}">${text}</i>`;
const back = (cls = '') => card('?', `back ${cls}`);
/** "7 트리플"처럼 저격할 때 부르는 이름. */
const handName = (rank, num) => `${num} ${RANK_NAME[rank]}`;
const names = (v, ids) => ids.map((id) => `<b>${nameOf(v, id)}</b>`).join(', ');
/** 지금 보여 줄 판 결과. 고르는 동안에는 없다. */
const shown = (v) => (v.phase === 'bet' || v.phase === 'snipe' ? null : v.show);

/** 공용 카드 넉 장(아직 안 열린 것은 뒷면)과 판돈. */
function tableHtml(v) {
  const s = shown(v);
  const cards = [0, 1, 2, 3].map((i) => (i < v.board.length ? card(v.board[i]) : back())).join('');
  const pot = s ? s.pot : v.pot;
  return `<div class="sh-table"><div class="sh-board">${cards}</div>
    <div class="sh-pot"><span class="hint">판돈</span><b>${pot}</b>${s ? '' : `<span class="hint">한 사람 ${v.cap}개까지</span>`}</div></div>`;
}

/** 자리마다: 이름, 손패(뒷면 또는 공개된 패), 이번 판에 한 일, 칩. */
function seatsHtml(v, x) {
  const s = shown(v);
  const over = v.phase === 'over';
  const seat = ({ id }) => {
    const safe = v.safe.includes(id) || (over && (v.byChips || []).includes(id));
    const out = over && v.out === id;
    const inHand = v.inHand.includes(id) && !v.safe.includes(id);
    const live = v.live.includes(id);
    const hand = s && s.hands && s.hands[id];
    const won = s && s.win.includes(id);
    let hole = '';
    let what = '&nbsp;';
    if (hand) {
      hole = hand.hole.map((c) => card(c, won ? 'won' : '')).join('');
      what = `${handName(hand.rank, hand.num)}${s.sniped.includes(id) ? ' <span class="tag bad">저격당함</span>' : ''}${won ? ` <b class="sh-gain">+${s.share[id]}</b>` : ''}`;
    } else if (inHand && !over) {
      hole = back(live ? '' : 'dim') + back(live ? '' : 'dim');
      if (!live) what = '포기';
      else if (s) what = won ? `<b class="sh-gain">+${s.share[id]}</b>` : '&nbsp;';
      else what = `건 칩 <b>${v.bet[id]}</b>`;
    }
    if (v.safe.includes(id)) what = `<span class="tag ok">생존</span>${hand ? ` ${what}` : ''}`;
    else if (over && safe) what = '<span class="tag ok">생존</span>';
    else if (out) what = '<span class="tag bad">탈락</span>';
    else if (s && s.reach.includes(id)) what += ` <span class="tag ok">${v.line}개 달성</span>`;
    const stack = v.safe.includes(id) ? `<span class="sh-stack quiet">${v.line}개 냄</span>` : `<span class="sh-stack">칩 <b>${v.stack[id]}</b></span>`;
    const cls = [v.cur === id ? 'cur' : '', id === x.me ? 'me' : '', inHand && !live && !over ? 'fold' : '', safe ? 'safe' : '', out ? 'out' : ''].join(' ');
    return `<div class="sh-seat ${cls}"><span class="who">${nameOf(v, id)}${!over && v.dealer === id ? ' <span class="tag">선</span>' : ''}</span>
      <span class="sh-hole">${hole}</span><span class="sh-what">${what}</span>${stack}</div>`;
  };
  return `<div class="sh-seats" style="--n:${v.seats.length}">${v.seats.map(seat).join('')}</div>`;
}

/** 방금 끝난 판을 글로. */
function showText(v) {
  const s = v.show;
  if (!s) return '';
  const reach = s.reach.length ? ` ${names(v, s.reach)} 님은 ${v.line}개를 채워 생존합니다.` : '';
  if (s.kind === 'fold') return `모두 포기해서 ${names(v, s.win)} 님이 판돈 <b>${s.pot}</b>개를 가져갑니다(손패는 공개하지 않습니다).${reach}`;
  const hit = [...new Set(s.sniped.map((id) => handName(s.hands[id].rank, s.hands[id].num)))];
  const sniped = hit.length ? `<b>${hit.join(', ')}</b> 저격 성공. ` : '';
  if (s.allSniped) return `${sniped}남은 사람이 모두 저격당해 판돈 <b>${s.pot}</b>개를 똑같이 나눕니다.${reach}`;
  const h = s.hands[s.win[0]];
  if (s.win.length > 1) return `${sniped}${names(v, s.win)} 님이 <b>${handName(h.rank, h.num)}</b>로 끝까지 같아 판돈 <b>${s.pot}</b>개를 나눕니다.${reach}`;
  return `${sniped}${names(v, s.win)} 님이 <b>${handName(h.rank, h.num)}</b>로 판돈 <b>${s.pot}</b>개를 가져갑니다.${reach}`;
}

function overText(v) {
  const why = v.how === 'line' ? `끝까지 ${v.line}개를 채우지 못했습니다` : `${v.how === 'cap' ? `${v.maxHands}판이 지나 ` : ''}칩이 가장 적습니다${v.lot ? '(같은 칩이라 추첨)' : ''}`;
  return `<b>${nameOf(v, v.out)}</b> 님 탈락 · ${why} · 나머지 ${v.seats.length - 1}명 생존`;
}

function statusText(v, x) {
  if (v.phase === 'over') return `<span>${overText(v)}</span>`;
  if (v.phase === 'show') return `<span>${showText(v)}</span>`;
  const who = v.cur === x.me ? '<b>내</b>' : `<b>${nameOf(v, v.cur)}</b> 님`;
  if (v.phase === 'give') {
    const mine = v.cur === x.me;
    return `<span>${mine ? '<b>생존했습니다!</b>' : `<b>${nameOf(v, v.cur)}</b> 님이 ${v.line}개를 내고 생존했습니다 ·`} 남는 칩 <b>${v.give.left}</b>개를 나눠 ${mine ? '주세요' : '주는 중'}</span>${timer(v.deadline, x.now, 'xl')}`;
  }
  if (v.phase === 'snipe') return `<span>${who} 차례 · 저격하거나 지나가기</span>${timer(v.deadline, x.now, 'xl')}`;
  const need = v.high - v.bet[v.cur];
  return `<span>${who} 차례 · ${v.round}차 베팅 · ${v.opened ? `맞추기(${need}개), 더 걸기, 포기` : '1개 이상 걸기 또는 포기'}</span>${timer(v.deadline, x.now, 'xl')}`;
}

/** 이번 판에 고른 것을 한 줄씩. max를 주면 마지막 max줄만 보여 준다(공용 화면에서 아래로 넘치지 않게). */
function actsHtml(v, max = 0) {
  const late = (a) => (a.auto ? ' <span class="tag">시간 초과</span>' : '');
  const line = (a) => {
    if (a.t === 'fold') return `<b>${nameOf(v, a.by)}</b> 포기${late(a)}`;
    if (a.t === 'call') return `<b>${nameOf(v, a.by)}</b> 맞추기 · 모두 ${a.total}개`;
    return `<b>${nameOf(v, a.by)}</b> ${a.n}개 더 걸기 · 모두 ${a.total}개`;
  };
  const rows = [];
  let round = 1;
  for (const a of v.acts) {
    if (a.round !== round) { round = a.round; rows.push('<li class="sh-sep">공용 카드 두 장을 더 열었습니다</li>'); }
    rows.push(`<li>${line(a)}</li>`);
  }
  for (const s of v.snipes) rows.push(s.pass ? `<li><b>${nameOf(v, s.by)}</b> 저격 없이 지나감${late(s)}</li>` : `<li class="sh-shot"><b>${nameOf(v, s.by)}</b> 저격 → <b>${handName(s.rank, s.num)}</b></li>`);
  for (const gift of v.gifts) {
    const got = Object.entries(gift.g).filter(([, n]) => n > 0).map(([id, n]) => `${nameOf(v, id)} ${n}개`).join(', ');
    if (got) rows.push(`<li class="sh-gift"><b>${nameOf(v, gift.by)}</b> 님이 남는 칩을 줌 → ${got}${gift.auto ? ' <span class="tag">자동</span>' : ''}</li>`);
  }
  if (max && rows.length > max) rows.splice(0, rows.length - max + 1, `<li class="sh-sep">… 앞의 ${rows.length - max + 1}줄은 줄였습니다</li>`);
  return rows.length ? `<ol class="sh-acts">${rows.join('')}</ol>` : '';
}

const ORDER_HINT = '포카드 › 풀하우스 › 스트레이트 › 포카드 › 풀하우스 › 스트레이트 › 트리플 › 투페어 › 원페어 › 하이카드';

export function publicHtml(v, x) {
  const left = v.seats.length - v.safe.length;
  const pills = `<span class="pill">${v.hand} / ${v.maxHands}번째 판</span><span class="pill">생존선 ${v.line}개</span><span class="pill">남은 사람 ${left}명</span><span class="pill quiet">1~10 네 장씩 · 판마다 새로 섞음</span>`;
  return `<header class="g-head"><h2>저격 홀덤</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status sh-status">${statusText(v, x)}</p>
    <div class="g-cols sh-cols"><div class="sh-main">${tableHtml(v)}${seatsHtml(v, x)}</div>
      <aside>${v.phase === 'over' ? `<p class="hint">마지막 판: ${showText(v)}</p>` : `<h4>이번 판</h4>${actsHtml(v, 7) || '<p class="hint">모두 기본금 1개를 냈습니다.</p>'}
        <p class="hint">${ORDER_HINT}</p>
        <p class="hint">손패는 각자의 폰에만 보입니다. 끝까지 간 사람의 손패만 공개합니다.</p>`}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 저격했을 때와 판이 끝났을 때. */
export function announce(v) {
  const name = (id) => (v.seats.find((s) => s.id === id) || {}).name;
  if (v.phase === 'snipe') {
    const last = v.snipes[v.snipes.length - 1];
    return last && !last.pass ? { key: `sh-n${v.hand}.${v.snipes.length}`, text: `${name(last.by)} 님, ${handName(last.rank, last.num)} 저격.` } : null;
  }
  const s = v.show;
  if (v.phase !== 'show' || !s) return null;
  const who = s.win.map(name).join(', ');
  const reach = s.reach.length ? ` ${s.reach.map(name).join(', ')} 님은 ${v.line}개를 채워 생존합니다.` : '';
  if (s.kind === 'fold') return { key: `sh-s${v.seq}`, text: `모두 포기했습니다. ${who} 님이 판돈 ${s.pot}개를 가져갑니다.${reach}` };
  const hit = [...new Set(s.sniped.map((id) => handName(s.hands[id].rank, s.hands[id].num)))];
  const sniped = hit.length ? `${hit.join(', ')} 저격 성공. ` : '';
  if (s.allSniped) return { key: `sh-s${v.seq}`, text: `${sniped}모두 저격당해 판돈 ${s.pot}개를 똑같이 나눕니다.${reach}` };
  const h = s.hands[s.win[0]];
  return { key: `sh-s${v.seq}`, text: `${sniped}${who} 님이 ${handName(h.rank, h.num)}로 판돈 ${s.pot}개를 ${s.win.length > 1 ? '나눠 ' : ''}가져갑니다.${reach}` };
}

export function forceInfo(v) {
  if (v.phase === 'bet') return { label: '차례 넘기기 (포기로 처리)', confirm: true };
  if (v.phase === 'snipe') return { label: '차례 넘기기 (저격 없이 지나감)', confirm: true };
  if (v.phase === 'give') return { label: '대신 나누기 (칩이 적은 사람부터 고르게)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음으로' };
  return null;
}

export const localKey = (v) => `sh:${v.hand}:${v.k}:${v.phase}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'set') return { ...local, n: msg.n };
  if (msg.k === 'rank') return { ...local, rank: msg.rank };
  if (msg.k === 'num') return { ...local, num: msg.num };
  if (msg.k === 'gift') return { ...local, g: { ...(local.g || {}), [msg.id]: msg.n } };
  return local;
}

const step = (msg, text, off) => `<button class="btn" ${off ? 'disabled' : ''} data-ui='${attr(msg)}'>${text}</button>`;

/** 베팅: 맞추기, 더 걸기(개수 고르기), 포기. */
function betHtml(v, x) {
  const need = v.high - v.bet[x.me];                                   // 맞추려면 더 내야 하는 칩
  const room = v.cap - v.high;                                         // 더 걸 수 있는 칩
  const n = Math.max(1, Math.min(room, Number.isInteger(x.local.n) ? x.local.n : 1));
  const base = { h: v.hand, k: v.k };
  const dis = x.busy ? 'disabled' : '';
  const set = (to, text, off) => step({ k: 'set', n: Math.max(1, Math.min(room, to)) }, text, off);
  const call = v.opened ? `<button class="btn ok wide" ${dis} data-send='${attr({ t: 'call', ...base })}' data-clear="1">맞추기 (${need}개 냄)</button>` : '';
  const raise = room >= 1 ? `<div class="sh-raise">${set(n - 5, '−5', n <= 1)}${set(n - 1, '−', n <= 1)}<output>${n}</output>${set(n + 1, '+', n >= room)}${set(n + 5, '+5', n >= room)}${set(room, `최대 ${room}`, n >= room)}</div>
    <button class="btn primary wide" ${dis} data-send='${attr({ t: 'raise', ...base, n })}' data-clear="1">${v.opened ? `맞추고 ${n}개 더 걸기` : `${n}개 걸기`} (${need + n}개 냄)</button>` : '<p class="hint center">이번 판의 한도까지 걸려 있어 더 걸 수 없습니다</p>';
  return `<div class="sh-ctl">${call}${raise}
      <button class="btn warn wide" ${dis} data-send='${attr({ t: 'fold', ...base })}' data-clear="1">포기 (지금까지 건 ${v.bet[x.me]}개를 잃음)</button></div>
    <p class="hint center">이번 판은 한 사람이 ${v.cap}개까지 걸 수 있습니다(지금 ${v.high}개). 시간 안에 고르지 않으면 포기한 것으로 합니다</p>`;
}

/** 저격: 족보와 숫자를 골라 저격하거나 지나간다. */
function snipeHtml(v, pv, x) {
  const base = { h: v.hand, k: v.k };
  const dis = x.busy ? 'disabled' : '';
  const rank = RANKS.includes(x.local.rank) ? x.local.rank : null;
  const num = rank && Number.isInteger(x.local.num) && x.local.num >= SNIPE_MIN[rank] ? x.local.num : null;
  const ranks = RANKS.slice().reverse().map((r) => `<button class="btn ${rank === r ? 'sel' : ''}" data-ui='${attr({ k: 'rank', rank: r })}'>${RANK_NAME[r]}</button>`).join('');
  const nums = Array.from({ length: 10 }, (_, i) => i + 1).map((n) => `<button class="btn ${num === n ? 'sel' : ''}" ${rank && n < SNIPE_MIN[rank] ? 'disabled' : ''} data-ui='${attr({ k: 'num', num: n })}'>${n}</button>`).join('');
  const ready = rank && num;
  return `<div class="sh-ctl"><div class="sh-ranks">${ranks}</div><div class="sh-nums">${nums}</div>
      <div class="sh-go"><button class="btn" ${dis} data-send='${attr({ t: 'pass', ...base })}' data-clear="1">지나가기</button>
        <button class="btn primary" ${ready && !x.busy ? '' : 'disabled'} ${ready ? `data-send='${attr({ t: 'snipe', ...base, rank, num })}' data-clear="1"` : ''}>${ready ? `${handName(rank, num)} 저격` : '족보와 숫자를 고르면 저격'}</button></div></div>
    <p class="hint center">숫자는 풀하우스는 트리플, 투페어는 큰 페어, 스트레이트와 하이카드는 가장 큰 수입니다. 저격당한 족보는 가진 사람 모두 꼴찌가 됩니다. 시간 안에 고르지 않으면 지나갑니다</p>`;
}

/** 남는 칩 나누기: 사람마다 줄 개수를 정한다. 칩이 0개인 사람에게는 1개 이상. */
function giveHtml(v, x) {
  const { to, left, must } = v.give;
  const min = (id) => (must.includes(id) ? 1 : 0);
  const g = Object.fromEntries(to.map((id) => [id, Math.max(min(id), Number.isInteger((x.local.g || {})[id]) ? x.local.g[id] : 0)]));
  let rest = left - to.reduce((sum, id) => sum + g[id], 0);
  if (rest < 0) { for (const id of to) g[id] = min(id); rest = left - must.length; }   // 어긋나면 처음부터
  const set = (id, n, text, off) => step({ k: 'gift', id, n }, text, off);
  const rows = to.map((id) => `<div class="sh-give-row"><span class="who"><b>${nameOf(v, id)}</b> <span class="hint">칩 ${v.stack[id]}${must.includes(id) ? ' · 1개 이상' : ''}</span></span>
      ${set(id, g[id] - 1, '−', g[id] <= min(id))}<output>${g[id]}</output>${set(id, g[id] + 1, '+', rest < 1)}${set(id, g[id] + Math.min(5, rest), '+5', rest < 2)}${set(id, g[id] + rest, '모두', rest < 1)}</div>`).join('');
  const done = rest === 0;
  return `<div class="panel sh-give"><p><b>${v.line}개를 내고 생존이 확정됐습니다.</b> 남는 칩 <b>${left}</b>개를 남은 사람들에게 나눠 주세요.</p>${rows}
      <p class="center">아직 안 준 칩 <b>${rest}</b>개</p>
      <button class="btn primary wide" ${done && !x.busy ? '' : 'disabled'} ${done ? `data-send='${attr({ t: 'give', h: v.hand, k: v.k, g })}' data-clear="1"` : ''}>${done ? '이대로 나눠 주기' : '남는 칩을 모두 나눠야 합니다'}</button></div>
    <p class="hint center">시간 안에 정하지 않으면 칩이 적은 사람부터 한 개씩 줍니다</p>`;
}

export function phoneHtml(v, pv, x) {
  const mine = v.cur === x.me;
  const safe = v.safe.includes(x.me);
  const inHand = v.inHand.includes(x.me) && !safe;
  const live = v.live.includes(x.me);
  const status = `<p class="status sh-status">${statusText(v, x)}</p>`;
  const hole = pv && pv.hole ? `<div class="sh-mine"><span class="hint">내 손패</span><span class="sh-hole">${pv.hole.map((c) => card(c)).join('')}</span>
      <span class="sh-best">${pv.best ? `지금 내 족보 <b>${handName(pv.best.rank, pv.best.num)}</b>` : '<span class="hint">공용 카드가 다 열리면 족보를 알려 드립니다</span>'}</span></div>` : '';
  const head = `${status}${tableHtml(v)}${hole}`;
  const foot = `${seatsHtml(v, x)}${actsHtml(v)}<p class="hint center">${v.phase === 'over' ? '' : `${v.hand} / ${v.maxHands}번째 판 · 생존선 ${v.line}개 · `}${ORDER_HINT}</p>`;
  if (v.phase === 'over') return `${head}${foot}`;
  if (v.phase === 'give') return mine ? `${urgent(v.deadline)}${status}${giveHtml(v, x)}${seatsHtml(v, x)}` : `${head}<div class="panel center"><p>${nameOf(v, v.cur)} 님이 남는 칩을 나눠 주고 있습니다</p></div>${foot}`;
  if (v.phase === 'show') return `${head}${foot}`;
  if (safe) return `${head}<div class="panel center"><p><b>생존이 확정됐습니다.</b> 남은 판을 지켜봅니다</p></div>${foot}`;
  if (inHand && !live) return `${head}<div class="panel center"><p>이번 판은 포기했습니다</p></div>${foot}`;
  if (!mine) return `${head}<div class="panel center"><p>${nameOf(v, v.cur)} 님이 고르고 있습니다</p></div>${foot}`;
  return `${urgent(v.deadline)}${head}${v.phase === 'bet' ? betHtml(v, x) : snipeHtml(v, pv, x)}${foot}`;
}

// 규칙 안내의 움직이는 예시. 세 사람의 한 판을 규칙 파일로 그대로 진행한다(칩과 카드만 정해 준다).
// 실제 게임에서는 손패가 본인 폰에만 보이고, 패를 열 때 끝까지 간 사람 것만 공개한다. 예시에서는 점선 카드로 처음부터 보여 준다.
const DEMO_IDS = ['a', 'b', 'c'];
const DEMO_STACK = { a: 55, b: 80, c: 45 };                            // 합이 180(60개씩 세 명)이 되게. B가 이 판을 이기면 생존선 90개를 넘는다
const DEMO_HOLE = { a: [7, 2], b: [9, 3], c: [5, 6] };
const DEMO_BOARD = [7, 7, 3, 9];

function demoPlay() {
  const st = createState({ players: DEMO_IDS.map((id) => ({ id, name: id.toUpperCase() })), seed: 1, now: 0 });
  const stack = Object.fromEntries(DEMO_IDS.map((id) => [id, DEMO_STACK[id] - st.cfg.ante]));
  Object.assign(st, {
    seats: DEMO_IDS.slice(), dealer: 'a', cur: 'a', stack, hole: structuredClone(DEMO_HOLE), board: DEMO_BOARD.slice(), open: 2,
    cap: Math.min(...Object.values(DEMO_STACK)), bet: Object.fromEntries(DEMO_IDS.map((id) => [id, st.cfg.ante])), high: st.cfg.ante,
    inHand: DEMO_IDS.slice(), live: DEMO_IDS.slice(), opened: false, acted: {}, acts: [], snipes: [],
  });
  const act = (pid, a) => { const r = applyAction(st, pid, { ...a, h: st.hand, k: st.k }, { now: 0 }); if (!r.ok) throw new Error(`저격 홀덤 예시: ${r.error}`); };
  const snap = () => JSON.parse(JSON.stringify(publicView(st)));
  const s0 = snap();
  act('a', { t: 'raise', n: 2 }); act('b', { t: 'call' }); act('c', { t: 'call' });
  const s1 = snap();
  act('a', { t: 'raise', n: 3 }); act('b', { t: 'call' }); act('c', { t: 'call' });
  const s2 = snap();
  act('a', { t: 'snipe', rank: 'triple', num: 9 }); act('b', { t: 'snipe', rank: 'triple', num: 7 }); act('c', { t: 'pass' });
  const show = snap();
  const before = { ...show.stack };
  act('@host', { t: 'force' });                                            // 결과를 다 보여 준 뒤: 생존선에 닿은 B가 남는 칩을 나눈다
  const give = snap();
  act('b', { t: 'give', g: { a: 1, c: 1 } });
  const after = snap();                                                // 다음 판이 이미 열려 기본금을 냈으므로, 나눠 준 뒤의 칩은 gifts로 센다
  const got = (after.gifts.find((x) => x.by === 'b') || { g: {} }).g;
  const kept = Object.fromEntries(['a', 'c'].map((id) => [id, give.stack[id] + (got[id] || 0)]));
  return { s0, s1, s2, show, before, give, after, got, kept };
}

export function rulesHtml() {
  const d = demoPlay();
  const sh = d.show.show;
  const hands = sh && sh.hands;
  const name = (id) => handName(hands[id].rank, hands[id].num);
  if (d.s1.round !== 2 || d.s1.board.length !== 4 || d.s2.phase !== 'snipe' || sh.kind !== 'showdown' || sh.win.join() !== 'b' || sh.sniped.join() !== 'a'
    || name('a') !== '7 트리플' || name('b') !== '9 투페어' || name('c') !== '7 원페어' || sh.reach.join() !== 'b'
    || d.give.phase !== 'give' || d.give.give.left !== 2 || !d.after.safe.includes('b') || d.got.a !== 1 || d.got.c !== 1) throw new Error('저격 홀덤 예시: 결과가 어긋남');
  const up = (id) => id.toUpperCase();
  const swap = (a, b) => `<span class="demo-swap"><span class="demo-out">${a}</span><span class="demo-late">${b}</span></span>`;
  const table = (open, pot, potTo = pot, fresh = '') => {
    const cards = DEMO_BOARD.map((c, i) => (i < open ? card(c, i >= 2 ? fresh : '') : back())).join('');
    return `<div class="sh-table sh-demo-table"><div class="sh-board">${cards}</div><div class="sh-pot"><span class="hint">판돈</span><b>${pot === potTo ? pot : swap(pot, potTo)}</b></div></div>`;
  };
  /** 한 사람의 줄: 이름, 손패(점선), 오른쪽 글. */
  const row = (id, tag = '', { cls = '', tagCls = '' } = {}) => `<div class="sh-demo-row ${cls}"><b>${up(id)}</b><span class="sh-hole">${id === 'a' ? '<small>내 폰</small>' + DEMO_HOLE[id].map(c => card(c, 'hid')).join('') : back() + back()}</span><span class="sh-demo-tag ${tagCls}">${tag}</span></div>`;
  const line = (html, cls = '') => `<p class="sh-demo-line ${cls}">${html}</p>`;
  const shot = (s) => (s.pass ? `<b>${up(s.by)}</b> 지나감` : `<b>${up(s.by)}</b> 저격 → <b>${handName(s.rank, s.num)}</b>`);
  const [s1, s2, s3] = d.show.snipes;
  const acts = (round) => d.show.acts.filter((a) => a.round === round);
  const betTag = (a) => (a.t === 'raise' ? `${a.n}개 더 · 모두 ${a.total}개` : `맞춤 · 모두 ${a.total}개`);
  const betRows = (round) => acts(round).map((a, i) => row(a.by, betTag(a), { tagCls: i ? 'demo-late' : 'demo-in' })).join('');
  const chips = (id) => `칩 ${swap(d.before[id], d.kept[id])}`;
  return demoHtml([
    { caption: '예를 들어 세 명이라면, 내 손패는 나만 보고 공용 두 장으로 베팅해요.',
      html: `${table(2, d.s0.pot, d.s1.pot)}${betRows(1)}${line('나는 A · 다른 사람의 손패는 보이지 않아요', 'demo-after hint')}` },
    { caption: '2장이 더 열리면 2차 베팅입니다. 첫 사람은 1개 이상 걸거나 포기합니다.',
      html: `${table(4, d.s1.pot, d.s2.pot, 'demo-in')}${betRows(2)}` },
    { caption: '족보는 공용 4장과 손패 2장으로 만듭니다. 지금은 A가 가장 높습니다.',
      html: `${table(4, d.s2.pot)}${DEMO_IDS.map((id, i) => row(id, name(id), { tagCls: ['demo-in', 'demo-late', 'demo-late'][i], cls: id === 'a' ? 'sh-demo-top' : '' })).join('')}${line('포카드 › 풀하우스 › 스트레이트 › 트리플 › 투페어 › 원페어', 'demo-after hint')}` },
    { caption: '패를 열기 전에 선부터 족보와 숫자를 부릅니다. 둘 다 맞아야 저격됩니다.',
      html: `${table(4, d.s2.pot)}<ol class="sh-demo-shots"><li class="demo-in"><span>${shot(s1)}</span><em>빗나감 · B는 ${name('b')}</em></li><li class="sh-demo-hit demo-late"><span>${shot(s2)}</span><em>A 명중</em></li><li class="demo-after"><span>${shot(s3)}</span></li></ol>` },
    { caption: '저격당한 족보는 꼴찌입니다. 남은 패 가운데 가장 높은 B가 판돈을 가져갑니다.',
      html: `${table(4, sh.pot)}${row('a', `${name('a')} · 저격당해 꼴찌`, { tagCls: 'bad', cls: 'demo-fade' })}${row('b', `${name('b')} · +${sh.share.b}`, { cls: 'demo-win' })}${row('c', name('c'))}${line(`<b>B</b> 님이 ${name('b')}로 판돈 ${sh.pot}개`, 'demo-after strong')}` },
    { caption: `세 명일 때는 ${d.show.line}개를 내면 생존해요. 남는 칩은 남은 사람에게 줘요.`,
      html: `<div class="sh-demo-chips">${DEMO_IDS.map((id) => `<div class="sh-demo-row"><b>${up(id)}</b><span>${id === 'b' ? swap(`칩 ${d.before.b}`, `${d.show.line}개 냄 · ${d.give.give.left}개 남음`) : chips(id)}</span><span class="sh-demo-tag ${id === 'b' ? 'ok demo-late' : 'demo-late'}">${id === 'b' ? '생존' : `+${d.got[id]}`}</span></div>`).join('')}</div>${line(`남는 ${d.give.give.left}개는 B가 A·C에게 1개씩 줍니다`, 'demo-late')}${line('끝까지 남은 한 사람이 탈락합니다', 'demo-after strong')}` },
  ], { sec: 4.5, title: '세 명 예시 · 가상 손패는 내 폰에서만' });
}
