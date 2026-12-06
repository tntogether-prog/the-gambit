// 인디언 포커 화면. 공용 화면에는 공개하기 전까지 카드 숫자가 나오지 않는다(두 사람이 함께 보는 화면이라서). 각자의 폰에 상대 카드만 보인다.

import { esc, attr, timer, urgent } from '../ui/dom.js';

const nameOf = (v, id) => esc(v.names[id]);
const otherOf = (v, id) => v.pids.find((x) => x !== id);
const card = (text, cls = '') => `<i class="ip-card ${cls}">${text}</i>`;
const chips = (n) => `<b>${n}</b>개`;

/** 이번 판에 고른 것을 한 줄씩. */
function actsHtml(v) {
  if (!v.acts.length) return '';
  const line = (a) => {
    const late = a.auto ? ' <span class="tag">시간 초과</span>' : '';
    if (a.t === 'fold') return `<b>${nameOf(v, a.by)}</b> 포기${late}`;
    if (a.t === 'call') return `<b>${nameOf(v, a.by)}</b> 맞춰서 공개 · 모두 ${a.total}개`;
    return `<b>${nameOf(v, a.by)}</b> ${a.n}개 더 걸기 · 모두 ${a.total}개`;
  };
  return `<ol class="ip-acts">${v.acts.map((a) => `<li>${line(a)}</li>`).join('')}</ol>`;
}

/** 방금 끝난 판을 글로. */
function showText(v) {
  const s = v.show;
  if (!s) return '';
  const [a, b] = v.pids;
  if (s.kind === 'fold') {
    const ten = s.ten ? ` 포기한 카드가 <b>10</b>이어서 ${chips(s.penalty)}를 더 냅니다.` : ' 포기한 카드는 10이 아니었습니다.';
    return `<b>${nameOf(v, s.folder)}</b> 님이 포기했습니다${s.auto ? '(시간 초과)' : ''}. <b>${nameOf(v, s.win)}</b> 님이 판돈 ${chips(s.pot)}를 가져갑니다.${ten}`;
  }
  const nums = `${s.cards[a]} 대 ${s.cards[b]}`;
  const pre = s.kind === 'nobet' ? '넘어온 판돈을 걸지 않고 가립니다. ' : s.kind === 'final' ? '칩이 같아 한 장으로 가립니다. ' : s.kind === 'allin' ? '더 걸 칩이 없어 바로 공개합니다. ' : '';
  if (s.kind === 'final') return `${pre}${nums} · ${s.win ? `<b>${nameOf(v, s.win)}</b> 님 승리${s.lot ? '(세 번 이어서 같아 추첨)' : ''}` : '같아서 한 번 더 합니다'}`;
  if (s.tie && s.lot) return `${pre}${nums} · 세 번 이어서 같아 추첨으로 <b>${nameOf(v, s.win)}</b> 님이 판돈 ${chips(s.pot)}를 가져갑니다.`;
  if (s.tie) return `${pre}${nums} · 같아서 판돈 ${chips(s.pot)}는 다음 판으로 넘어갑니다.`;
  return `${pre}${nums} · <b>${nameOf(v, s.win)}</b> 님이 판돈 ${chips(s.pot)}를 가져갑니다.`;
}

/**
 * 두 사람의 칩과 카드, 가운데 판돈. 공용 화면에서는 공개 전까지 두 카드가 모두 뒷면이다.
 * 폰에서는 상대 카드가 보이고(see) 내 카드는 뒷면이다.
 */
function boardHtml(v, x, pv = null) {
  const s = v.phase === 'bet' ? null : v.show;
  const side = (id) => {
    let c;
    if (s && s.cards) c = card(s.cards[id], s.win === id ? 'won' : '');
    else if (pv && Number.isInteger(pv.see) && id !== x.me && v.pids.includes(x.me)) c = card(pv.see, 'seen');
    else c = card('?', 'back');
    const what = s && s.kind === 'fold' && s.folder === id ? '포기' : s && s.win === id ? '<b>판돈을 가져감</b>' : v.phase === 'bet' ? `${pv ? '건 칩' : '이번 판에 건 칩'} <b>${v.bet[id]}</b>` : '&nbsp;';
    return `<div class="side ${v.cur === id ? 'cur' : ''} ${id === x.me ? 'me' : ''}">
      <span class="who">${nameOf(v, id)}${v.phase !== 'over' && id === v.lead ? ' <span class="tag">선</span>' : ''}</span>
      ${c}<span class="bw-what">${what}</span>
      <span class="ip-stack">칩 <b>${v.stack[id]}</b></span></div>`;
  };
  const [a, b] = v.pids;
  // 가운데: 고르는 동안에는 지금 판돈, 끝난 판에는 그 판의 판돈(같아서 넘어가면 그렇게 적는다)
  const [label, pot, sub] = !s ? ['판돈', v.pot, v.carry ? `넘어온 ${v.carry} 포함` : ''] : s.kind === 'final' ? ['한 장 승부', null, ''] : s.tie && !s.win ? ['판돈', s.pot, '다음 판으로 넘어감'] : ['판돈', s.pot, ''];
  return `<div class="duel ip-duel">${side(a)}<div class="ip-pot"><span class="hint">${label}</span>${pot === null ? '' : `<b>${pot}</b>`}${sub ? `<span class="hint">${sub}</span>` : ''}</div>${side(b)}</div>`;
}

function statusText(v, x) {
  if (v.phase === 'over') {
    const why = { bust: '상대의 칩을 모두 가져왔습니다', cap: `${v.maxHands}판 뒤 칩이 더 많습니다`, final: `${v.maxHands}판 뒤 한 장 승부에서 이겼습니다`, lot: '추첨으로 이겼습니다' }[v.how];
    return `<span><b>${nameOf(v, v.winner)}</b> 님 승리 · ${why}</span>`;
  }
  if (v.phase === 'show') return `<span>${showText(v)}</span>`;
  const who = v.cur === x.me ? '<b>내</b>' : `<b>${nameOf(v, v.cur)}</b> 님`;
  const first = v.bet[v.cur] === v.bet[otherOf(v, v.cur)];
  return `<span>${who} 차례 · ${first ? '더 걸기 또는 포기' : '맞춰서 공개, 더 걸기, 포기'}</span>${timer(v.deadline, x.now, 'xl')}`;
}

export function publicHtml(v, x) {
  const pills = `<span class="pill">${v.hand} / ${v.maxHands}번째 판</span><span class="pill">이번 묶음에서 남은 카드 ${v.deckLeft}장</span><span class="pill quiet">1~10 두 장씩 · 20장을 다 쓰면 새로 섞음</span>`;
  return `<header class="g-head"><h2>인디언 포커</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status ip-status">${statusText(v, x)}</p>
    <div class="g-cols ip-cols"><div class="bw-main">${boardHtml(v, x)}</div>
      <aside>${v.phase === 'over' ? `<p class="hint">마지막 판: ${showText(v)}</p>` : `<h4>이번 판</h4>${actsHtml(v) || '<p class="hint">둘 다 기본금 1개를 냈습니다.</p>'}
        <p class="hint">카드 숫자는 공개할 때만 이 화면에 나옵니다. 각자의 폰에는 상대 카드가 보입니다. 지난 판의 카드는 남기지 않습니다.</p>`}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 판이 끝났을 때. */
export function announce(v) {
  const s = v.show;
  if (v.phase !== 'show' || !s) return null;
  const [a, b] = v.pids;
  const name = (id) => v.names[id];
  if (s.kind === 'fold') return { key: `ip-s${v.seq}`, text: `${name(s.folder)} 님이 포기했습니다. ${s.ten ? `10을 들고 포기해서 ${s.penalty}개를 더 냅니다.` : ''}` };
  const nums = `${s.cards[a]} 대 ${s.cards[b]}.`;
  if (s.kind === 'final') return { key: `ip-s${v.seq}`, text: `${nums} ${s.win ? `${name(s.win)} 님이 이겼습니다.` : '같습니다. 한 번 더 합니다.'}` };
  if (s.tie && !s.lot) return { key: `ip-s${v.seq}`, text: `${nums} 같습니다. 판돈 ${s.pot}개는 다음 판으로 넘어갑니다.` };
  return { key: `ip-s${v.seq}`, text: `${nums} ${s.lot ? '세 번 이어서 같아 추첨으로 ' : ''}${name(s.win)} 님이 판돈 ${s.pot}개를 가져갑니다.` };
}

export function forceInfo(v) {
  if (v.phase === 'bet') return { label: '차례 넘기기 (포기로 처리)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 판' };
  return null;
}

export const localKey = (v) => `ip:${v.hand}:${v.k}:${v.phase}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'set') return { n: msg.n };
  return local;
}

export function phoneHtml(v, pv, x) {
  const playing = v.pids.includes(x.me);
  const head = `<p class="status ip-status">${statusText(v, x)}</p>${boardHtml(v, x, pv)}`;
  const foot = `${actsHtml(v)}<p class="hint center">${v.hand} / ${v.maxHands}번째 판 · 이번 묶음에서 남은 카드 ${v.deckLeft}장</p>`;
  if (v.phase === 'over') return `${head}<p class="hint center">마지막 판: ${showText(v)}</p>`;
  if (v.phase === 'show' || !playing) return `${head}${foot}`;
  if (v.cur !== x.me) return `${head}<div class="panel center"><p>상대가 고르고 있습니다</p></div>${foot}`;
  const opp = otherOf(v, x.me);
  const need = v.bet[opp] - v.bet[x.me];                               // 맞추려면 더 내야 하는 칩
  const room = v.cap - v.bet[opp];                                     // 더 걸 수 있는 칩
  const n = Math.max(1, Math.min(room, Number.isInteger(x.local.n) ? x.local.n : 1));
  const base = { h: v.hand, k: v.k };
  const dis = x.busy ? 'disabled' : '';
  const step = (to, text, off) => `<button class="btn" ${off ? 'disabled' : ''} data-ui='${attr({ k: 'set', n: to })}'>${text}</button>`;
  const raise = room >= 1 ? `<div class="ip-raise"><span class="hint">더 걸 칩</span>${step(n - 1, '−', n <= 1)}<output>${n}</output>${step(n + 1, '+', n >= room)}${step(room, `최대 ${room}`, n >= room)}</div>
    <button class="btn primary wide" ${dis} data-send='${attr({ t: 'raise', ...base, n })}' data-clear="1">${need > 0 ? `맞추고 ${n}개 더 걸기` : `${n}개 더 걸기`} (${need + n}개 냄)</button>` : '<p class="hint center">더 걸 수 있는 칩이 없습니다</p>';
  const call = need > 0 ? `<button class="btn ok wide" ${dis} data-send='${attr({ t: 'call', ...base })}' data-clear="1">맞춰서 공개 (${need}개 냄)</button>` : '';
  return `${urgent(v.deadline)}${head}
    <div class="ip-ctl">${call}${raise}
      <button class="btn warn wide" ${dis} data-send='${attr({ t: 'fold', ...base })}' data-clear="1">포기 (내 카드가 10이면 10개를 더 냄)</button></div>
    <p class="hint center">시간 안에 고르지 않으면 포기한 것으로 합니다</p>${foot}`;
}
