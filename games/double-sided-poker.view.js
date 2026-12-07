// 양면포커 화면. 두 사람의 앞면은 공용 화면과 모든 폰에 보이고, 뒷면은 자기 폰에만 보인다.
// 정한 면(앞·뒤·양면)은 누구에게나 보인다. 뒷면 숫자는 그 면으로 승부해 공개한 판의 결과에만 나온다.

import { esc, attr, timer, urgent } from '../ui/dom.js';

const nameOf = (v, id) => esc(v.names[id]);
const otherOf = (v, id) => v.pids.find((x) => x !== id);
const chips = (n) => `<b>${n}</b>개`;
const SIDE = { F: '앞면', B: '뒷면', D: '양면' };

/** 카드 한 면. label은 '앞' 또는 '뒤'. */
const face = (label, text, cls = '') => `<span class="dp-face"><i class="ip-card dp-card ${cls}">${text}</i><small>${label}</small></span>`;

/** 이번 판에 고른 것을 한 줄씩. 처음 걸 때 정한 면을 함께 적는다. */
function actsHtml(v) {
  if (!v.acts.length) return '';
  const seen = new Set();
  const line = (a) => {
    const late = a.auto ? ' <span class="tag">시간 초과</span>' : '';
    const first = !seen.has(a.by) && (a.side === 'F' || a.side === 'B') && (a.t === 'raise' || a.t === 'call');
    seen.add(a.by);
    const side = first ? ` <span class="tag hot">${SIDE[a.side]}</span>` : '';
    if (a.t === 'fold') return `<b>${nameOf(v, a.by)}</b> 포기${late}`;
    if (a.t === 'open') return `<b>${nameOf(v, a.by)}</b> 공개${late}`;
    if (a.t === 'double') return `<b>${nameOf(v, a.by)}</b> <span class="tag hot">양면</span> 선언 · ${a.n}개 더 냄 · 모두 ${a.total}개`;
    if (a.t === 'call') return `<b>${nameOf(v, a.by)}</b>${side} 맞춰서 공개 · 모두 ${a.total}개`;
    return `<b>${nameOf(v, a.by)}</b>${side} ${a.n}개 더 걸기 · 모두 ${a.total}개`;
  };
  return `<ol class="ip-acts">${v.acts.map((a) => `<li>${line(a)}</li>`).join('')}</ol>`;
}

/** 방금 끝난 판을 글로. */
function showText(v) {
  const s = v.show;
  if (!s) return '';
  const [a, b] = v.pids;
  if (s.kind === 'fold') {
    const who = `<b>${nameOf(v, s.folder)}</b> 님이 ${s.dbl ? '양면 선언에 ' : ''}포기했습니다${s.auto ? '(시간 초과)' : ''}.`;
    return `${who} <b>${nameOf(v, s.win)}</b> 님이 판돈 ${chips(s.pot)}${s.dbl ? `와 칩 ${chips(s.bonus)}를 더` : '를'} 가져갑니다.`;
  }
  if (s.kind === 'double') {
    const by = s.dbl.by, opp = otherOf(v, by);
    const mine = `<b>${nameOf(v, by)}</b> 님의 앞 ${s.fronts[by]}, 뒤 ${s.backs[by]}`;
    const yours = `<b>${nameOf(v, opp)}</b> 님의 ${SIDE[s.sides[opp]]} ${s.nums[opp]}`;
    if (s.dbl.good) return `양면 성공 · ${mine} 모두 ${yours}보다 큽니다. 판돈 ${chips(s.pot)}와 칩 ${chips(s.bonus)}를 더 가져갑니다.`;
    return `양면 실패 · ${mine} 가운데 ${yours}보다 크지 않은 숫자가 있습니다. <b>${nameOf(v, opp)}</b> 님이 판돈 ${chips(s.pot)}를 가져갑니다.`;
  }
  const one = (id) => `${SIDE[s.sides[id]]} ${s.nums[id]}`;
  const nums = s.kind === 'showdown' ? `${one(a)} 대 ${one(b)}` : `앞면 ${s.nums[a]} 대 ${s.nums[b]}`;
  const pre = s.kind === 'nobet' ? '넘어온 판돈을 걸지 않고 앞면으로 가립니다. ' : s.kind === 'final' ? '칩이 같아 앞면 한 장으로 가립니다. ' : s.kind === 'allin' ? '더 걸 칩이 없어 앞면으로 바로 가립니다. ' : '';
  if (s.kind === 'final') return `${pre}${nums} · ${s.win ? `<b>${nameOf(v, s.win)}</b> 님 승리${s.lot ? '(세 번 이어서 같아 추첨)' : ''}` : '같아서 한 번 더 합니다'}`;
  if (s.tie && s.lot) return `${pre}${nums} · 세 번 이어서 같아 추첨으로 <b>${nameOf(v, s.win)}</b> 님이 판돈 ${chips(s.pot)}를 가져갑니다.`;
  if (s.tie) return `${pre}${nums} · 같아서 판돈 ${chips(s.pot)}는 다음 판으로 넘어갑니다.`;
  return `${pre}${nums} · <b>${nameOf(v, s.win)}</b> 님이 판돈 ${chips(s.pot)}를 가져갑니다.`;
}

/**
 * 두 사람의 칩과 카드, 가운데 판돈. 앞면은 늘 보인다. 뒷면은 내 폰의 내 카드에만 보이고(pv), 공개한 판에서는 승부에 쓴 뒷면이 모두에게 보인다.
 * pick: 내 폰에서 아직 보내지 않고 골라 둔 면(테두리로 표시).
 */
function boardHtml(v, x, pv = null, pick = null) {
  const s = v.phase === 'show' || v.phase === 'over' ? v.show : null;
  const mine = (id) => pv && id === x.me && Number.isInteger(pv.b);
  const side = (id) => {
    const chosen = s ? s.sides[id] : v.side[id] || (id === x.me ? pick : null);
    const on = (k) => (chosen === k || chosen === 'D' ? 'pick' : '');
    const f = s ? s.fronts[id] : v.fronts ? v.fronts[id] : '?';
    const back = s && s.backs[id] !== undefined ? face('뒤', s.backs[id], on('B')) : mine(id) ? face('뒤(나만)', pv.b, `seen ${on('B')}`) : face('뒤', '?', `back ${on('B')}`);
    const locked = s ? s.sides[id] : v.side[id];
    const tag = locked ? `<span class="tag hot">${SIDE[locked]}${locked === 'D' ? ' 선언' : '으로 승부'}</span>` : v.phase === 'bet' ? '<span class="tag quiet">면을 아직 안 정함</span>' : '';
    const what = s && s.kind === 'fold' && s.folder === id ? '포기' : s && s.win === id ? '<b>판돈을 가져감</b>' : !s ? `${pv ? '건 칩' : '이번 판에 건 칩'} <b>${v.bet[id]}</b>` : '&nbsp;';
    return `<div class="side ${v.cur === id ? 'cur' : ''} ${id === x.me ? 'me' : ''} ${s && s.win === id ? 'won' : ''}">
      <span class="who">${nameOf(v, id)}${v.phase !== 'over' && id === v.lead ? ' <span class="tag">선</span>' : ''}</span>
      <span class="dp-pair">${face('앞', f, on('F'))}${back}</span>
      <span class="dp-side">${tag || '&nbsp;'}</span>
      <span class="dp-nums ${s ? '' : 'row'}"><span class="bw-what">${what}</span><span class="ip-stack">칩 <b>${v.stack[id]}</b></span></span></div>`;
  };
  const [a, b] = v.pids;
  const [label, pot, sub] = !s ? ['판돈', v.pot, v.carry ? `넘어온 ${v.carry} 포함` : '']
    : s.kind === 'final' ? ['한 장 승부', null, ''] : s.tie && !s.win ? ['판돈', s.pot, '다음 판으로 넘어감'] : ['판돈', s.pot, s.bonus ? `+ 칩 ${s.bonus}` : ''];
  return `<div class="duel ip-duel dp-duel">${side(a)}<div class="ip-pot"><span class="hint">${label}</span>${pot === null ? '' : `<b>${pot}</b>`}${sub ? `<span class="hint">${sub}</span>` : ''}</div>${side(b)}</div>`;
}

/** short: 폰에서는 버튼이 고를 것을 보여 주므로 누구 차례인지만 적는다. */
function statusText(v, x, short = false) {
  if (v.phase === 'over') {
    const why = { bust: '상대의 칩을 모두 가져왔습니다', cap: `${v.maxHands}판 뒤 칩이 더 많습니다`, final: `${v.maxHands}판 뒤 앞면 한 장 승부에서 이겼습니다`, lot: '추첨으로 이겼습니다' }[v.how];
    return `<span><b>${nameOf(v, v.winner)}</b> 님 승리 · ${why}</span>`;
  }
  if (v.phase === 'show') return `<span>${showText(v)}</span>`;
  const who = v.cur === x.me ? '<b>내</b>' : `<b>${nameOf(v, v.cur)}</b> 님`;
  if (v.phase === 'answer') return `<span>${who} 차례 · ${short ? '양면 선언에 답하기' : '양면 선언에 공개 또는 포기'}</span>${timer(v.deadline, x.now, 'xl')}`;
  const first = v.bet[v.cur] === v.bet[otherOf(v, v.cur)];
  const what = short ? '' : ` · ${first ? '더 걸기 또는 포기' : `맞춰서 공개, 더 걸기, ${v.dblCost ? '양면, ' : ''}포기`}`;
  return `<span>${who} 차례${what}</span>${timer(v.deadline, x.now, 'xl')}`;
}

const deckText = (v) => (v.season === 3 ? '앞뒤가 다른 90장' : '앞 1~10 · 뒤는 홀짝이 반대 · 200장');

/** 규칙 안내 화면에 붙는 예시: 같은 카드가 한 면으로는 이기고 양면으로는 지는 경우. */
export function rulesHtml() {
  return `<div class="panel dp-example"><h4>예시 <span class="hint">· 내 카드가 앞 8, 뒤 5일 때</span></h4>
    <div class="dp-ex"><span class="dp-pair">${face('앞', 8)}${face('뒤', 5, 'seen')}</span>
      <ul><li>상대가 정한 숫자가 <b>6</b>이면: 앞면으로는 이기고, 뒷면이나 양면으로는 집니다.</li>
      <li>상대가 정한 숫자가 <b>4</b>이면: 양면도 이깁니다(8과 5가 모두 4보다 큼).</li>
      <li>상대가 정한 숫자가 <b>5</b>이면: 양면은 집니다(같은 숫자는 큰 것이 아님).</li></ul></div></div>`;
}

export function publicHtml(v, x) {
  const pills = `<span class="pill">${v.hand} / ${v.maxHands}번째 판</span><span class="pill">남은 카드 ${v.deckLeft}장</span><span class="pill quiet">${deckText(v)}</span>`;
  return `<header class="g-head"><h2>양면포커</h2>${v.phase === 'over' ? '' : pills}</header>
    <p class="status ip-status">${statusText(v, x)}</p>
    <div class="g-cols ip-cols"><div class="bw-main">${boardHtml(v, x)}</div>
      <aside>${v.phase === 'over' ? `<p class="hint">마지막 판: ${showText(v)}</p>` : `<h4>이번 판</h4>${actsHtml(v) || '<p class="hint">둘 다 기본금 1개를 냈습니다.</p>'}
        <p class="hint">앞면은 이 화면에 늘 보입니다. 뒷면은 각자의 폰에만 보이고, 뒷면이나 양면으로 승부해 공개한 때에만 이 화면에 나옵니다.</p>`}</aside></div>`;
}

/** 공용 화면이 소리 내어 읽을 안내: 판이 끝났을 때. */
export function announce(v) {
  const s = v.show;
  if (v.phase !== 'show' || !s) return null;
  const [a, b] = v.pids;
  const name = (id) => v.names[id];
  const key = `dp-s${v.seq}`;
  if (s.kind === 'fold') return { key, text: `${name(s.folder)} 님이 포기했습니다.${s.dbl ? ` 양면 선언에 포기해서 ${s.bonus}개를 더 냅니다.` : ''}` };
  if (s.kind === 'double') {
    return { key, text: s.dbl.good ? `양면 성공. ${name(s.win)} 님이 판돈 ${s.pot}개와 칩 ${s.bonus}개를 더 가져갑니다.` : `양면 실패. ${name(s.win)} 님이 판돈 ${s.pot}개를 가져갑니다.` };
  }
  const nums = `${s.nums[a]} 대 ${s.nums[b]}.`;
  if (s.kind === 'final') return { key, text: `${nums} ${s.win ? `${name(s.win)} 님이 이겼습니다.` : '같습니다. 한 번 더 합니다.'}` };
  if (s.tie && !s.lot) return { key, text: `${nums} 같습니다. 판돈 ${s.pot}개는 다음 판으로 넘어갑니다.` };
  return { key, text: `${nums} ${s.lot ? '세 번 이어서 같아 추첨으로 ' : ''}${name(s.win)} 님이 판돈 ${s.pot}개를 가져갑니다.` };
}

export function forceInfo(v) {
  if (v.phase === 'bet') return { label: '차례 넘기기 (포기로 처리)', confirm: true };
  if (v.phase === 'answer') return { label: '차례 넘기기 (공개로 처리)', confirm: true };
  if (v.phase === 'show') return { label: '바로 다음 판' };
  return null;
}

export const localKey = (v) => `dp:${v.hand}:${v.k}:${v.phase}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'set') return { ...local, n: msg.n };
  if (msg.k === 'side') return { ...local, s: msg.s };
  return local;
}

export function phoneHtml(v, pv, x) {
  const playing = v.pids.includes(x.me);
  const myTurn = playing && v.cur === x.me && (v.phase === 'bet' || v.phase === 'answer');
  const locked = playing ? v.side[x.me] : null;
  const pick = myTurn && !locked && (x.local.s === 'F' || x.local.s === 'B') ? x.local.s : null;
  const head = `<p class="status ip-status">${statusText(v, x, true)}</p>${boardHtml(v, x, pv, pick)}`;
  const foot = `${actsHtml(v)}<p class="hint center">${v.hand} / ${v.maxHands}번째 판 · 남은 카드 ${v.deckLeft}장</p>`;
  if (v.phase === 'over') return `${head}<p class="hint center">마지막 판: ${showText(v)}</p>`;
  if (v.phase === 'show' || !playing) return `${head}${foot}`;
  if (v.cur !== x.me) return `${head}<div class="panel center"><p>${v.phase === 'answer' ? '상대가 공개할지 포기할지 고르고 있습니다' : '상대가 고르고 있습니다'}</p></div>${foot}`;
  const opp = otherOf(v, x.me);
  const base = { h: v.hand, k: v.k };
  const dis = x.busy ? 'disabled' : '';
  if (v.phase === 'answer') {                                          // 상대가 양면을 선언했다
    const mineNum = locked === 'B' ? pv.b : pv.f;
    const lose = Math.min(v.bonus, v.stack[x.me]);
    return `${urgent(v.deadline)}${head}
      <div class="panel dp-note"><p>상대가 <b>양면</b>을 선언했습니다. 상대 카드의 두 숫자(앞 <b>${v.fronts[opp]}</b>, 뒤는 모름)가 모두 내 ${SIDE[locked]} <b>${mineNum}</b>보다 커야 상대가 이깁니다.</p></div>
      <div class="ip-ctl"><button class="btn ok wide" ${dis} data-send='${attr({ t: 'open', ...base })}' data-clear="1">공개 (더 내지 않음)</button>
        <button class="btn warn wide" ${dis} data-send='${attr({ t: 'fold', ...base })}' data-clear="1">포기 (판돈에 더해 ${lose}개를 내줌)</button></div>
      <p class="hint center">공개해서 져도 내주는 것은 포기와 같습니다. 시간 안에 고르지 않으면 공개합니다.</p>${foot}`;
  }
  const need = v.bet[opp] - v.bet[x.me];                               // 맞추려면 더 내야 하는 칩
  const room = v.cap - v.bet[opp];                                     // 더 걸 수 있는 칩
  const n = Math.max(1, Math.min(room, Number.isInteger(x.local.n) ? x.local.n : 1));
  const sideOf = locked || pick;                                       // 이번에 보낼 면(이미 정했으면 그 면)
  const withSide = locked ? {} : { side: pick };
  const wait = sideOf ? '' : 'disabled';
  const sideBtn = (k, num) => `<button class="btn ${pick === k ? 'on' : ''}" data-ui='${attr({ k: 'side', s: k })}'><span>${SIDE[k]} <b>${num}</b></span></button>`;
  const chooser = locked ? `<p class="hint center dp-locked">이번 판에 정한 면: <b>${SIDE[locked]} ${locked === 'B' ? pv.b : pv.f}</b></p>`
    : `<div class="dp-choose"><span class="hint">승부할 면</span>${sideBtn('F', pv.f)}${sideBtn('B', pv.b)}</div>`;
  const step = (to, text, off) => `<button class="btn" ${off ? 'disabled' : ''} data-ui='${attr({ k: 'set', n: to })}'>${text}</button>`;
  const raise = room >= 1 ? `<div class="ip-raise"><span class="hint">더 걸 칩</span>${step(n - 1, '−', n <= 1)}<output>${n}</output>${step(n + 1, '+', n >= room)}${step(room, `최대 ${room}`, n >= room)}</div>
    <button class="btn primary wide dp-raise" ${dis} ${wait} data-send='${attr({ t: 'raise', ...base, n, ...withSide })}' data-clear="1">${sideOf ? `${SIDE[sideOf]}으로 ` : ''}${need > 0 ? `맞추고 ${n}개 더 걸기` : `${n}개 더 걸기`} (${need + n}개 냄)</button>` : '<p class="hint center">더 걸 수 있는 칩이 없습니다</p>';
  const call = need > 0 ? `<button class="btn ok wide dp-call" ${dis} ${wait} data-send='${attr({ t: 'call', ...base, ...withSide })}' data-clear="1">${sideOf ? `${SIDE[sideOf]}으로 ` : ''}맞춰서 공개 (${need}개 냄)</button>` : '';
  const short = v.dblCost > v.stack[x.me];
  const dbl = v.dblCost ? `<button class="btn wide dp-dbl" ${dis} ${short ? 'disabled' : ''} data-send='${attr({ t: 'double', ...base })}' data-clear="1">양면 선언 (${v.dblCost}개 냄)${short ? ' · 칩이 모자람' : ''}</button>` : '';
  return `${urgent(v.deadline)}${head}
    <div class="ip-ctl">${chooser}${call}${raise}${dbl}
      <button class="btn warn wide" ${dis} data-send='${attr({ t: 'fold', ...base })}' data-clear="1">포기</button></div>
    <p class="hint center">${v.dblCost ? '양면은 내 두 숫자가 모두 상대가 정한 숫자보다 커야 이깁니다. ' : sideOf ? '' : '앞면과 뒷면 가운데 하나를 먼저 골라 주세요. '}시간 안에 고르지 않으면 포기한 것으로 합니다</p>${foot}`;
}
