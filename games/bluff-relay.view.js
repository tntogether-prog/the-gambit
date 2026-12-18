// 거짓말 전달. 판정 중에는 공용 화면과 관전 폰이 같은 공개 자료만 본다.
// 손과 몰래 본 표식은 내 폰에서, 아직 확정하지 않은 선택은 x.local에서만 읽는다.
import { attr, pagedDemoHtml, esc, timer, urgent } from '../ui/dom.js';
import { applyAction, createState, MARKS, publicView } from './bluff-relay.logic.js';

// 문, 열쇠, 종, 등불. 색을 못 구분해도 모양과 한글 이름으로 읽을 수 있게 한다.
const paths = [
  '<path d="M3 21h18M5 21V9a7 7 0 0 1 14 0v12M8 21V9a4 4 0 0 1 8 0v12"/><circle cx="13" cy="14" r=".7"/>',
  '<circle cx="16" cy="8" r="5.5"/><path d="M12 12 3 21m2-2 2 2m1-5 2 2"/><circle cx="17.5" cy="6.5" r=".7"/>',
  '<path d="M5 11a7 7 0 0 1 14 0v2l2 4H3l2-4zM10 20a2.5 2.5 0 0 0 4 0M12 2v2M8 11q0-3 2-3.5"/>',
  '<path d="M9 7V5a3 3 0 0 1 6 0v2M5 7h14l-2 3H7zM7 10v8l-2 3h14l-2-3v-8M7 18h10M12 13v2"/>',
];
function mark(i) {
  return `<span class="bfr-mark bfr-m${i}"><svg viewBox="0 0 24 24" aria-hidden="true">${paths[i]}</svg>${MARKS[i]}</span>`;
}
const num = (i) => `${i + 1}번`;
const who = (v, i) => `${num(i)} ${esc(v.players[i].name)}`;
const label = { send: '첫 전달', judge: '첫 판단', relay: '다시 전달', final: '마지막 판단', show: '결과 공개' };
const roundPill = (v) => `<span class="pill">${v.round} / ${v.rounds}차례</span>`;
const choice = (truth) => truth ? '참' : '거짓';

// 경로에는 주장만 적는다. 결과가 공개되기 전까지 실제 표식은 이 함수의 자료에 없다.
function route(path, claims) {
  return `<div class="bfr-route">${path.map((i, k) =>
    `${k ? `<span class="bfr-link">─ ${mark(claims[k - 1])} →</span>` : ''}<b>${num(i)}</b>`).join('')}</div>`;
}

function summary(h) {
  if (h.reason === 'void') return '참가자가 빠져 이번 차례는 무효입니다';
  if (h.reason === 'miss') return `${num(h.path[0])}이 보내지 못해 벌점 +3점`;
  const cause = h.reason === 'timeout' ? '시간 초과' : `${num(h.path.at(-1))}의 선택은 ‘${choice(h.truth)}’`;
  return `${cause} · 실제 ${mark(h.card)} · <strong>${num(h.loser)} 벌점 +${h.gain}점</strong>`;
}

function stage(v) {
  if (v.phase === 'show') {
    const next = v.next === null ? '곧 최종 결과를 공개합니다' : `다음은 ${who(v, v.next)} 차례입니다`;
    return `<div class="bfr-headline">${summary(v.last)}</div>${route(v.path, v.claims)}<p>${next}</p>`;
  }
  if (v.phase === 'send') {
    const last = v.last ? `직전 결과 · ${summary(v.last)}` : '손에서 한 장을 골라 숨기고 무엇인지 말하세요';
    return `<div class="bfr-headline">${who(v, v.actor)} 님이 보낼 사람을 고릅니다</div>
      <div class="bfr-route">${MARKS.map((_, i) => mark(i)).join('')}</div><p>${last}</p>`;
  }
  const claim = v.claims.at(-1);
  const message = v.phase === 'relay' ? `${num(v.actor)}이 몰래 보고 다시 보낼 사람을 고릅니다`
    : `${num(v.path.at(-2))}이 ${num(v.actor)}에게 ${mark(claim)}${claim === 1 ? '라고' : '이라고'} 말했습니다`;
  const guide = v.phase === 'relay' ? '같은 표식을 보내세요. 말은 바꿔도 됩니다.'
    : v.phase === 'final' ? '이번에는 참과 거짓 중 하나를 고르세요.' : '맞히면 보낸 사람이, 틀리면 받은 사람이 떠안습니다.';
  return `<div class="bfr-headline">${message}</div>${route(v.path, v.claims)}<p>${guide}</p>`;
}

function tally(p) {
  return `<div class="bfr-tally">${p.marks.map((n, i) => `<span class="${n ? 'bfr-has' : ''}">${mark(i)} <b>${n}</b></span>`).join('')}</div>`;
}

function board(v, x) {
  return `<ol class="bfr-board">${v.players.map((p, i) => {
    const hit = v.phase === 'show' && (v.last.loser === i || (v.last.reason === 'miss' && v.last.path[0] === i));
    const status = p.quit ? '빠짐' : p.away ? '자리 비움' : i === v.actor ? label[v.phase]
      : i === v.next ? '다음 차례' : hit ? `+${v.last.gain}점` : p.id === x.me ? '나' : '';
    return `<li class="${p.quit ? 'bfr-out' : hit ? 'bfr-hit' : v.actor === i ? 'bfr-active' : ''}">
      <div class="bfr-person"><b>${who(v, i)}</b><span>${status}</span></div>
      ${tally(p)}<b class="bfr-score">${p.score}점</b></li>`;
  }).join('')}</ol>`;
}

function finalHtml(v, x) {
  const rows = v.final.map((r) => {
    const p = v.players[r.i];
    return `<tr class="${p.id === x.me ? 'me' : ''}"><th>${r.rank ?? '–'}</th><th>${who(v, r.i)}</th>
      <td>${p.score}</td><td>${p.wins}</td><td>${p.plays}</td><td>${r.lot ? '추첨' : ''}</td></tr>`;
  }).join('');
  return `<header class="g-head"><h2>거짓말 전달</h2><span class="pill">${v.final[0]?.rank ? '최종 결과' : '순위 없음'}</span></header>
    <div class="tt-scroll"><table class="tt-final bfr-final"><thead><tr><th>순위</th><th>자리</th><th>벌점</th><th>성공</th><th>참여</th><th>추첨</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="hint">${v.end === 'few' ? '두 명 이하가 남아 끝난 차례까지만 셌습니다. ' : ''}${v.final[0]?.rank ? '벌점이 적은 순서입니다. 같으면 대결 성공, 유효 참여, 추첨 순입니다.' : '아무도 표식을 떠안지 않아 순위가 없습니다. 첫 전달 시간 초과로 생긴 벌점만으로는 순위를 정하지 않습니다.'}</p>`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  return `<div class="bfr-public">
    <header class="g-head"><h2>거짓말 전달</h2>${roundPill(v)}<span class="pill">${label[v.phase]}</span>
      <span class="grow"></span>${timer(v.deadline || v.until, x.now, v.deadline ? 'xl' : 'calm')}</header>
    <section class="bfr-stage" data-k="bfr-${v.seq}">${stage(v)}</section>
    <p class="bfr-legend">떠안은 표식 · 같은 종류는 벌점 +1, +2, +3… · 벌점이 적어야 이깁니다</p>
    ${board(v, x)}</div>`;
}

export function announce(v) {
  if (v.phase === 'over') return null;
  const h = v.last;
  const text = v.phase === 'send' ? `${num(v.actor)}부터 보내세요.`
    : v.phase === 'relay' ? `${num(v.actor)}, 다시 넘기세요.`
    : v.phase !== 'show' ? `${num(v.actor)}, ${MARKS[v.claims.at(-1)]}. 믿으시겠습니까?`
    : h.reason === 'void' ? '이번 차례는 무효입니다.'
    : h.reason === 'miss' ? `${num(h.path[0])}, 시간 초과로 벌점 3점입니다.`
    : `실제 표식은 ${MARKS[h.card]}입니다. ${num(h.loser)}, 벌점 ${h.gain}점입니다.`;
  return { key: 'br' + v.seq, text };
}

export function forceInfo(v) {
  if (v.phase === 'over') return null;
  if (v.phase === 'show') return { label: v.next === null ? '바로 결과' : '바로 다음 차례' };
  return { label: `${num(v.actor)} ${label[v.phase]} 시간 초과 처리`, confirm: true };
}

export function dropList(v) {
  return v.phase === 'over' ? [] : v.players.filter((p) => !p.quit).map((p) => ({
    uid: p.id, name: p.name, note: p.away ? '자리 비움' : '',
  }));
}

export const localKey = (v) => `br:${v.seq}:${v.phase}`;

export function reduceLocal(local, msg) {
  return ['slot', 'to', 'claim'].includes(msg.k) ? { ...local, [msg.k]: msg.value } : local;
}

const payload = (v, a) => attr({ r: v.round, phase: v.phase, seq: v.seq, ...a });

function sendForm(v, pv, x) {
  const first = v.phase === 'send';
  const { slot, to, claim } = x.local || {};
  const valid = (!first || pv.hand[slot] != null) && pv.targets.includes(to) && MARKS[claim] != null;
  const pick = (k, value, on, body, disabled = false) => `<button class="bfr-pick" aria-pressed="${on && !disabled}"
    data-ui='${attr({ k, value })}' ${disabled || x.busy ? 'disabled' : ''}>${body}</button>`;
  const hand = first ? `<div><p class="bfr-step">내 손에서 한 장 <small>나만 보입니다</small></p>
    <div class="bfr-grid">${pv.hand.map((m, i) => pick('slot', i, slot === i, mark(m))).join('')}</div></div>`
    : `<div class="bfr-secret">몰래 본 표식 ${mark(pv.card)}<small>이대로 넘겨요</small></div>`;
  // 자리 번호를 고정한다. 선택 도중 후보가 빠져도 다른 사람으로 자동 변경하지 않는다.
  const candidates = v.players.map((p, i) => v.path.includes(i) ? ''
    : pick('to', i, to === i, `<b>${num(i)}</b><span class="bfr-name">${p.quit ? '빠짐' : esc(p.name)}</span>`, !pv.targets.includes(i))).join('');
  const claims = MARKS.map((_, i) => pick('claim', i, claim === i, mark(i))).join('');
  const action = { t: v.phase, to, claim, ...(first ? { slot } : {}) };
  const button = valid ? `${num(to)}에게 ‘${MARKS[claim]}’ 전달 확정` : '전달 확정';
  return `${hand}<div><p class="bfr-step">누구에게 <small>밝은 자리만 가능</small></p><div class="bfr-grid">${candidates}</div></div>
    <div><p class="bfr-step">무엇이라고 할까요? <small>거짓말 가능</small></p><div class="bfr-grid bfr-four">${claims}</div></div>
    <button class="btn primary wide" data-send='${payload(v, action)}' ${!valid || x.busy ? 'disabled' : ''}>${button}</button>
    <p class="hint center">확정하면 못 바꿉니다 · 시간 초과 시 ${first ? '벌점 3점' : '표식과 추가 벌점 1점'}</p>`;
}

function judgeForm(v, pv, x) {
  const p = v.players[v.actor];
  const verdict = (truth, text) => `<button class="btn bfr-judge" data-send='${payload(v, { t: 'judge', truth })}' ${x.busy ? 'disabled' : ''}>
    <b>${choice(truth)}</b><span>${text}</span></button>`;
  const relay = pv.mayPeek ? `<button class="btn wide" data-send='${payload(v, { t: 'peek' })}' ${x.busy ? 'disabled' : ''}>몰래 보고 넘기기 · ${p.passes}회 남음</button>
    <p class="hint center">누르는 즉시 기회 한 번을 씁니다. 취소할 수 없습니다.</p>`
    : `<p class="hint center">${v.phase === 'final' ? '이미 한 번 넘긴 표식입니다.' : '지금은 넘길 수 없습니다.'} 참이나 거짓을 골라 주세요.</p>`;
  return `<div class="bfr-prompt">${who(v, v.path.at(-2))} 님의 말<strong>${mark(v.claims.at(-1))}</strong>
      <p>맞히면 상대가, 틀리면 내가 떠안습니다</p></div>
    <div class="bfr-two">${verdict(true, '같은 표식')}${verdict(false, '다른 표식')}</div>${relay}
    <p class="hint center">시간 초과 시 표식과 추가 벌점 1점</p>`;
}

export function phoneHtml(v, pv, x) {
  if (pv.quit) return '<p class="panel center">이 게임에서 빠졌습니다.</p>';
  if (v.phase === 'over') return finalHtml(v, x);
  const i = v.players.findIndex((p) => p.id === x.me);
  if (i < 0) return publicHtml(v, x);
  const p = v.players[i], mine = i === v.actor;
  const status = `<div class="bfr-status">${roundPill(v)}<b>${num(i)} · ${p.score}점</b>${timer(v.deadline || v.until, x.now, mine ? '' : 'calm')}</div>`;
  let body;
  if (mine) {
    body = pv.turn !== v.seq ? '<p class="panel center">내 차례를 불러오는 중…</p>'
      : urgent(v.deadline) + (v.phase === 'send' || v.phase === 'relay' ? sendForm(v, pv, x) : judgeForm(v, pv, x));
  } else {
    const seen = v.phase === 'final' && v.path[1] === i && pv.card != null ? `<p class="bfr-secret">내가 넘긴 표식 ${mark(pv.card)}</p>` : '';
    const mineLine = v.phase === 'show' && v.last.winner === i ? '<p class="bfr-success">대결 성공 +1회</p>' : '';
    body = `<section class="bfr-stage">${stage(v)}${mineLine}</section>${seen}
      <div class="panel"><p>내가 떠안은 표식 · 벌점 ${p.score}점</p>${tally(p)}<p class="hint">대결 성공 ${p.wins}회 · 넘기기 ${p.passes}회 남음</p></div>
      <div class="bfr-pocket">내 손 ${pv.hand.map(mark).join('')}</div>`;
  }
  return `<div class="bfr-phone" data-k="bfr-${v.seq}">${status}${body}</div>`;
}

// 지시서의 다섯 장면. 예시의 손과 앞서 받은 문 한 장만 정하고 득점과 다음 선은 실제 규칙으로 구한다.
export function rulesHtml() {
  const players = Array.from({ length: 5 }, (_, i) => ({ id: 'p' + i, name: num(i) }));
  const st = createState({ players, seed: 1, now: 0 });
  const [a, b, c] = st.order;
  st.players[a].hand[0] = 0;
  st.players[c].marks[0] = st.players[c].score = 1;
  const act = (i, action) => {
    const r = applyAction(st, players[i].id, { r: st.round, phase: st.phase, seq: st.seq, ...action }, { now: st.seq });
    if (!r.ok) throw new Error('거짓말 전달 예시를 진행할 수 없습니다');
  };
  act(a, { t: 'send', slot: 0, to: b, claim: 2 });
  act(b, { t: 'peek' });
  act(b, { t: 'relay', to: c, claim: 0 });
  act(c, { t: 'judge', truth: false });
  const { last: h, next } = publicView(st);
  const scene = (left, middle, right) => `<div class="bfr-scene"><b>${left}</b><span class="demo-pulse">${middle}</span><b class="demo-late">${right}</b></div>`;
  return pagedDemoHtml([
    { caption: `${num(a)}이 문을 숨겨 건네며 종이라고 말합니다.`, html: scene(num(a), mark(0), `‘종’ → ${num(b)}`) },
    { caption: `${num(b)}이 넘기기 기회를 써서 몰래 봅니다. 이제 되돌릴 수 없습니다.`, html: scene(num(b), '몰래 보기', mark(0)) },
    { caption: `${num(b)}이 같은 표식을 ${num(c)}에게 보내며 문이라고 말을 바꿉니다.`, html: scene(num(b), mark(0), `‘문’ → ${num(c)}`) },
    { caption: `${num(c)}이 거짓을 골랐지만 실제 표식은 문입니다. 마지막 말은 참입니다.`, html: scene(num(c), '거짓?', `실제 ${mark(h.card)}`) },
    { caption: `${num(h.loser)}이 두 번째 문을 떠안아 벌점 ${h.gain}점이 더해집니다. 다음은 ${num(next)} 차례입니다.`,
      html: scene(`${mark(0)} × 2`, `+${h.gain}점`, `다음 ${num(next)}`) },
  ].map(scene => ({ ...scene, sec: 8 })), '움직이는 예시 · 마지막으로 들은 말을 판단하세요');
}
