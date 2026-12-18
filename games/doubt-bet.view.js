// 의심 베팅 · 공용 화면에는 공개 정보만, 내 폰의 미확정 선택은 local에만 둔다.
import { attr, countdown, demoHtml, esc, timer, urgent } from '../ui/dom.js';
import { applyAction, createState, playerView, points, publicView, SYMBOLS } from './doubt-bet.logic.js';

// 글꼴에 따라 이모지로 바뀌지 않도록 세 기호를 선과 면으로 그리고 이름도 함께 적는다.
const SHAPES = [
  '<path d="M12 1 15 8l8 .7-6 5.4 1.8 8L12 18l-6.8 4.1L7 14.1 1 8.7 9 8Z"/>',
  '<path d="M15.5 1.8A10.6 10.6 0 1 0 22 17 10 10 0 0 1 15.5 1.8Z"/>',
  '<circle cx="12" cy="12" r="6.4"/><path stroke="currentColor" stroke-width="2" stroke-linecap="round" d="M12 1v2m0 18v2M1 12h2m18 0h2M4.2 4.2l1.4 1.4m12.8 12.8 1.4 1.4M4.2 19.8l1.4-1.4M18.4 5.6l1.4-1.4"/>',
];

function symbol(color) {
  return `<span class="db-symbol db-c${color}"><svg viewBox="0 0 24 24" aria-hidden="true">${SHAPES[color]}</svg>${SYMBOLS[color]}</span>`;
}

const signed = (d) => d === null ? '–' : `<b class="${d > 0 ? 'db-win' : d < 0 ? 'db-loss' : ''}">${d > 0 ? '+' : ''}${points(d)}</b>`;
const betText = (b) => b === null ? '미확정' : `${b > 0 ? '참' : '거짓'} ${Math.abs(b)}점`;
const verdict = (h) => h.truth ? '참' : '거짓';
const claimHtml = (claim) => `<span class="db-claim">${symbol(claim.color)} <strong>${claim.min}개</strong> 이상</span>`;
const roundText = (v) => `${v.round} / ${v.rounds}판`;
const leader = (v) => `${v.caller + 1}번 ${esc(v.players[v.caller].name)}${v.claim?.auto ? ' · 자동 선언' : ''}`;
const handHtml = (hand) => `<div class="db-hand">${hand.map(symbol).join('')}</div>`;

function received(v) {
  const judges = v.players.filter((p, i) => !p.quit && i !== v.caller);
  return `베팅 ${judges.filter((p) => p.done).length} / ${judges.length}명`;
}

function nextCount(v, x) {
  return v.phase === 'show' && v.round < v.rounds && v.countMs > 0 ? countdown(v.until, v.countMs, x.now, '다음 판') : '';
}

function totals(h) {
  return `<div class="db-totals">${h.counts.map((n, color) =>
    `<span class="db-total db-c${color}${color === h.claim.color ? ' db-focus' : ''}">${symbol(color)} <b>${n}개</b></span>`).join('')}</div>`;
}

function callerResult(h) {
  if (h.delta[h.caller] === null) return '선언자가 빠졌습니다 · 이번 판에는 처음 나눈 패를 씁니다';
  const delta = signed(h.delta[h.caller]);
  if (h.claim.auto) return `자동 선언 · 시간 초과 ${delta}점`;
  return `선언자 ${delta}점 · (오답 ${h.wrong}명 − 정답 ${h.right}명) × 2 ÷ 판 시작 시 베팅자 ${h.n - 1}명`;
}

function reveal(v) {
  const h = v.last;
  return `<div class="db-reveal">
    <div class="db-outcome">${claimHtml(h.claim)}<b class="db-verdict">${verdict(h)}</b></div>
    ${totals(h)}<p class="db-formula">${callerResult(h)}</p>
  </div>`;
}

// 공개 전에는 접수 상태만, 마감 뒤에는 같은 자리에 방향·건 점수·손익·누계를 그린다.
// 공개 중 나갔어도 방금 닫힌 판의 결과는 남긴다.
function roster(v, x) {
  const h = v.last;
  const rows = v.players.map((p, i) => {
    const caller = i === v.caller;
    let state;
    if (h) state = h.delta[i] === null ? '빠짐' : caller ? (h.claim.auto ? '자동 선언' : '선언') : betText(h.bets[i]);
    else if (p.quit) state = '빠짐';
    else if (caller) state = v.claim?.auto ? '자동 선언' : v.claim ? '선언 완료' : '선언 중';
    else state = p.done ? '<b class="db-win">확정</b>' : v.phase === 'declare' ? '대기' : '생각 중';
    const note = !h && p.away ? '자리 비움' : h && p.quit && h.delta[i] !== null ? '빠짐' : '';
    return `<li class="${caller ? 'db-caller' : ''} ${p.id === x.me ? 'db-me' : ''}">
      <b class="db-seat">${p.seat}</b><span class="db-name">${esc(p.name)}</span>
      ${note ? `<small>${note}</small>` : ''}<span class="db-state">${state}</span>
      ${h ? `<span class="db-delta">${signed(h.delta[i])}</span><span class="db-cum">${points(p.score)}점</span>` : ''}</li>`;
  });
  return `<ol class="db-players" style="--db-rows:${Math.ceil(rows.length / 2)}">${rows.join('')}</ol>`;
}

function finalHtml(v, x) {
  const rows = v.final.table.map((r) => {
    const p = v.players[r.i];
    return `<tr class="${p.id === x.me ? 'db-me' : ''}"><td>${r.rank ?? '–'}</td><th>${esc(p.name)}${r.lot ? ' · 추첨' : ''}</th>
      <td>${r.hits}</td><td>${r.valid}</td><td>${points(r.score)}</td></tr>`;
  }).join('');
  const note = v.final.table[0]?.rank ? '반올림 전 총점으로 순위를 매깁니다. 확정 횟수에는 직접 한 선언도 포함됩니다.' : '유효한 베팅이 없어 순위가 없습니다.';
  return `<div class="db-board"><header class="g-head"><h2>의심 베팅</h2><span class="pill">${v.round}판 종료</span></header>
    <table class="db-final"><thead><tr><th>등수</th><th>이름</th><th>적중</th><th>확정</th><th>총점</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="hint">${note}</p></div>`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  const showing = v.phase === 'show';
  const betting = v.phase === 'bet';
  const stage = showing ? reveal(v) : `<div class="db-live">
    <p class="db-by">${leader(v)}${v.claim ? '' : ' · 선언할 차례'}</p>
    ${v.claim ? claimHtml(v.claim) : `<div class="db-options">${SYMBOLS.map((_, i) => symbol(i)).join('')}</div>`}
    <p class="hint">${betting ? '같아도 참입니다 · 참이나 거짓에 1점 또는 2점을 거세요' : `기호 하나와 최소 개수 ${v.low}개 또는 ${v.low + 1}개를 고릅니다`}</p>
  </div>`;
  const stageName = showing ? (v.round < v.rounds ? '다음 판까지' : '결과까지') : betting ? received(v) : '선언까지';
  return `<div class="db-board">
    <header class="g-head"><h2>의심 베팅</h2><span class="pill">${roundText(v)}</span>
      <span class="pill quiet">${v.n}명 · 기호 ${3 * v.n}개</span>
      <span class="db-label">${showing ? '판정 · 손익 · 총점' : '접수 현황'}</span>
    </header>
    <div class="db-stage">${stage}<div class="db-clock"><span>${stageName}</span>${timer(v.deadline ?? v.until, x.now, showing ? 'calm' : '')}</div></div>
    ${roster(v, x)}
  </div>${nextCount(v, x)}`;
}

export function announce(v) {
  const key = `db-${v.seq}`;
  if (v.phase === 'declare') return { key, text: `${v.round}판, ${v.caller + 1}번의 선언입니다.` };
  if (v.phase === 'bet') return { key, text: `${v.claim.auto ? '자동 선언입니다. ' : ''}${SYMBOLS[v.claim.color]} ${v.claim.min}개 이상. 베팅해 주세요.` };
  if (v.phase === 'show') return { key, text: `${SYMBOLS[v.claim.color]} ${v.last.counts[v.claim.color]}개로 ${verdict(v.last)}입니다. ${v.last.right}명이 맞혔습니다.` };
  return null;
}

export function dropList(v) {
  if (v.phase === 'over') return [];
  return v.players.filter((p) => !p.quit).map((p) => ({ uid: p.id, name: p.name, note: p.away ? '자리 비움' : '' }));
}

export function forceInfo(v) {
  if (v.phase === 'declare') return { label: '지금 자동 선언', confirm: true };
  if (v.phase === 'bet') return { label: '지금 베팅 마감', confirm: true };
  if (v.phase === 'show') return { label: v.round < v.rounds ? '바로 다음 판' : '바로 결과' };
  return null;
}

export const localKey = (v) => `db:${v.seq}`;
export function reduceLocal(local, msg) {
  if (msg.k === 'claim') return { color: msg.color, min: msg.min };
  if (msg.k === 'yes') return { ...local, yes: msg.yes };
  if (msg.k === 'stake') return { ...local, stake: msg.stake };
  return local;
}

function choice(msg, on, label, disabled = false) {
  return `<button class="db-choice" data-ui='${attr(msg)}' aria-pressed="${on}" ${disabled ? 'disabled' : ''}>${label}</button>`;
}

function controls(v, pv, x) {
  const { color, min, yes, stake } = x.local || {};
  const action = { t: v.phase, r: v.round, seq: v.seq };
  let grid, label, ready;
  if (v.phase === 'declare') {
    Object.assign(action, { color, min });
    ready = Number.isInteger(color) && [v.low, v.low + 1].includes(min);
    label = ready ? `${SYMBOLS[color]} ${min}개 이상 선언` : '선언 확정';
    grid = `<div class="db-pick db-six">${[v.low, v.low + 1].flatMap((m) => SYMBOLS.map((_, c) =>
      choice({ k: 'claim', color: c, min: m }, c === color && m === min, `${symbol(c)}<span>${m}개 이상</span>`))).join('')}</div>`;
  } else {
    Object.assign(action, { yes, stake });
    ready = typeof yes === 'boolean' && (stake === 1 || (stake === 2 && pv.tickets > 0));
    label = ready ? `${yes ? '참' : '거짓'} · ${stake}점 확정` : '베팅 확정';
    grid = `<div class="db-pick db-four">
      ${choice({ k: 'yes', yes: true }, yes === true, `<b>참</b><small>${v.claim.min}개 이상</small>`)}
      ${choice({ k: 'yes', yes: false }, yes === false, `<b>거짓</b><small>${v.claim.min}개 미만</small>`)}
      ${choice({ k: 'stake', stake: 1 }, stake === 1, '1점')}
      ${choice({ k: 'stake', stake: 2 }, stake === 2, pv.tickets ? '2점' : '2점권 없음', !pv.tickets)}
    </div>`;
  }
  return `${urgent(v.deadline)}${grid}
    <button class="btn primary wide" data-send='${attr(action)}' data-clear="1" ${!ready || x.busy ? 'disabled' : ''}>${label}</button>
    <p class="hint center">확정하면 바꿀 수 없습니다 · 미확정 −2점</p>`;
}

export function phoneHtml(v, pv, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  if (pv.quit) return '<p class="panel center">이 게임에서 빠졌습니다. 다음 게임까지 기다려 주세요.</p>';
  // 공개·개인 정보가 서로 다른 시각에 도착해도 지난 판 패나 이미 확정한 버튼을 새 판에 붙이지 않는다.
  const me = v.players[pv.i];
  if (pv.seq !== v.seq || !me || me.id !== x.me || me.quit || (me.done && pv.mine === null)) return '<p class="hint center">내 화면을 받는 중…</p>';
  const showing = v.phase === 'show';
  const head = `<header class="db-top"><b>${roundText(v)}</b><span>${me.seat}번 · ${points(me.score)}점</span>${timer(v.deadline ?? v.until, x.now, showing ? 'calm' : '')}</header>`;
  if (showing) {
    return `<div class="db-board db-phone db-shown">${head}${reveal(v)}
      <p class="db-self">이번 판 ${signed(v.last.delta[pv.i])}점 · 내 총점 ${points(me.score)}점</p>${roster(v, x)}</div>${nextCount(v, x)}`;
  }
  const before = v.phase === 'declare';
  const caller = v.caller === pv.i;
  const title = before ? caller ? '내 선언 · 기호와 개수를 고르세요' : `${leader(v)} · 선언 중` : leader(v);
  const hint = before ? '선언이 나오면 참이나 거짓에 거세요' : caller ?
    (v.claim.auto ? '자동 선언 · 이번 판 −2점' : '틀린 사람이 많을수록 유리합니다') : `${betText(pv.mine)} 확정`;
  return `<div class="db-board db-phone">
    ${head}
    <div class="db-private">${handHtml(pv.hand)}<span>2점권 <b>${pv.tickets}장</b></span></div>
    <div class="db-prompt"><p>${title}</p>${v.claim ? claimHtml(v.claim) : ''}<small>이번 판 ${v.n}명 · 기호 ${v.n * 3}개</small></div>
    ${pv.canAct ? controls(v, pv, x) : `<div class="db-wait"><b>${hint}</b>${before ? '' : `<p class="hint">${received(v)} · 모두 확정하면 바로 공개합니다</p>`}</div>`}
  </div>`;
}

// 실제 한 판의 패·선언·채점으로 만든 다섯 장면. 2번 자리에서 별 둘을 보고 참에 2점을 건다.
export function rulesHtml() {
  const players = Array.from({ length: 5 }, (_, i) => ({ id: 'p' + i, name: String(i + 1) }));
  const st = createState({ players, seed: 82, now: 0 });
  const hand = playerView(st, st.pids[1]).hand;
  const act = (i, a) => {
    const result = applyAction(st, st.pids[i], { ...a, r: 1, seq: st.seq }, { now: 1000 });
    if (!result.ok) throw new Error(result.error);
  };
  act(0, { t: 'declare', color: 0, min: 6 });
  for (let i = 1; i < 5; i++) act(i, { t: 'bet', yes: i === 1, stake: i === 1 ? 2 : 1 });
  const h = publicView(st).last;
  const stars = hand.filter((c) => c === 0).length;
  const scene = (html, caption) => ({ html: `<div class="db-sample">${html}</div>`, caption });
  return demoHtml([
    scene(`${handHtml(hand)}<div class="db-hidden">${'<i>?</i>'.repeat(12)}</div>`, `다섯 명 중 내가 받은 별은 ${stars}개입니다. 다른 네 명의 기호 열두 개는 보이지 않습니다.`),
    scene(`<span>1번의 선언</span><div class="demo-in">${claimHtml(h.claim)}</div>`, '선언자가 별 6개 이상을 부릅니다. 자기 패까지 모두 합친 개수입니다.'),
    scene(`${handHtml(hand)}<b class="db-verdict demo-pulse">참 · 2점 확정</b>`, '참에 2점을 겁니다. 맞든 틀리든 2점권 한 장을 씁니다.'),
    scene(`${totals(h)}<b class="db-verdict demo-late">별 ${h.counts[0]}개 · ${verdict(h)}</b>`, '전원이 확정하면 전체 개수를 셉니다. 별이 딱 6개여도 참입니다.'),
    scene(`<p class="big">내 점수 ${signed(h.delta[1])}점</p><p class="demo-late">${callerResult(h)}</p>`, '나는 맞혀서 2점을 얻습니다. 세 명이 틀리고 한 명이 맞혀 선언자는 1점을 얻습니다.'),
  ], { sec: 4, title: '움직이는 예시 · 5명 중 내가 2번일 때' });
}
