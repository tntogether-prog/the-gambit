// 돼지 저금통 화면.
// 누가 어느 컵을 갖고 있는지(위 칸, 아래 칸), 점수, 리셋표를 냈는지는 늘 보인다.
// 넣은 색과 개수는 그 차례 동안만 보이고 기록으로 남기지 않는다(외우는 게임이다). 컵 안의 내용은 열었을 때와 끝난 뒤에만 나온다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { createState, applyAction } from './piggy-bank.logic.js';

const COLOR = { B: '검정', W: '흰색' };
const nameOf = (v, id) => { const p = v.players.find((x) => x.id === id); return p ? p.name : '?'; };
const signed = (n) => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : '0');
/** 색 이름표. 검정 바탕에 흰 글씨 "검정", 흰 바탕에 검은 글씨 "흰색". short면 한 글자만 쓴다. */
const chip = (c, short = false) => `<i class="pb-chip ${c}">${short ? (c === 'B' ? '검' : '흰') : COLOR[c]}</i>`;
/** "검정 2개, 흰색 1개"처럼 넣은 것을 글로 적는다(0개인 색은 뺀다). */
const putText = (b, w) => [b ? `검정 ${b}개` : '', w ? `흰색 ${w}개` : ''].filter(Boolean).join(', ');
const cupHtml = (n, hot) => (n === null ? '<span class="pb-cup none">없음</span>' : `<span class="pb-cup ${hot ? 'hot' : ''}"><i>컵 </i>${n}</span>`);
const colorPill = (v) => `<span class="pill quiet">질문 색 ${chip(v.color)}</span>`;

/** 이번 차례에 묻고 있는 컵 번호(답, 의심 동안). */
const askedCup = (v) => (v.ann && (v.phase === 'answer' || v.phase === 'doubt') ? v.ann.cup : null);

function playersHtml(v, x) {
  const asked = askedCup(v);
  const answerer = v.ann && (v.phase === 'answer' || v.phase === 'doubt') ? v.ann.to : null;
  return `<div class="pb-players">${v.players.map((p) => {
    const turn = v.phase === 'put' && v.cur === p.id;
    const role = turn ? '<span class="tag hot pb-role">차례</span>' : answerer === p.id ? '<span class="tag hot pb-role">답할 사람</span>' : v.rs && v.rs.cand === p.id && v.phase === 'guess' ? '<span class="tag hot pb-role">리셋 도전</span>' : '';
    return `<div class="pb-player ${role ? 'cur' : ''} ${p.id === x.me ? 'me' : ''}">
      <div class="pb-who"><small>자리 ${p.seat}</small><b>${esc(p.name)}</b>${role}${p.ticket ? '<span class="tag pb-tk"><i>리셋</i>표 냄</span>' : ''}</div>
      <b class="pb-score">${signed(p.score)}</b>
      <div class="pb-slots"><span><small>위</small>${cupHtml(p.up, p.up !== null && p.up === asked)}</span><span><small>아래</small>${cupHtml(p.low, false)}</span></div></div>`;
  }).join('')}</div>`;
}

/** 이번 차례에 넣은 것. 그 차례 동안만 보인다. */
function annHtml(v) {
  const a = v.ann;
  if (!a) return '';
  return `<div class="panel pb-ann"><p><b>${esc(nameOf(v, a.from))}</b>: <b>컵 ${a.cup}</b>에 넣어 <b>${esc(nameOf(v, a.to))}</b>에게 보냄${a.auto ? ' <span class="tag">시간 초과</span>' : ''}</p>
    <p class="pb-coins">${a.b ? `<span>${chip('B')} +${a.b}</span>` : ''}${a.w ? `<span>${chip('W')} +${a.w}</span>` : ''}</p></div>`;
}

function openedHtml(v) {
  const o = v.opened, a = v.ann;
  const head = o.late ? `<b>${esc(nameOf(v, a.to))}</b>: 20초 안에 답하지 못함` : `<b>${esc(nameOf(v, o.by))}</b>의 의심 · 컵을 엽니다`;
  const verdict = o.late ? `틀린 답으로 칩니다 · ${esc(nameOf(v, o.lose))} −1`
    : o.right ? `답 ${o.said}개가 맞았습니다 · ${esc(nameOf(v, o.by))} −1`
      : `답 ${o.said}개는 틀렸습니다 · ${esc(nameOf(v, o.gain))} +1, ${esc(nameOf(v, o.lose))} −1`;
  return `<div class="panel hot pb-open"><p>${head}</p>
    <p class="pb-coins"><span>컵 ${o.cup}</span><span>${chip('B')} ${o.b}</span><span>${chip('W')} ${o.w}</span></p>
    <p><b>${verdict}</b></p>
    <p class="hint">연 컵 ${o.cup}: 치움 · 새 컵 ${o.fresh}: ${esc(nameOf(v, o.lose))}의 위 칸으로 · 다음 차례: ${esc(nameOf(v, o.lose))}</p></div>`;
}

function resetHtml(v) {
  const rs = v.rs, who = esc(nameOf(v, rs.cand));
  if (v.phase === 'guess') {
    return `<div class="panel hot"><p><b>리셋표 세 장이 모였습니다.</b></p><p>리셋 도전 기회: <b>${who}</b></p><p>모든 컵(${rs.cups.join(', ')})의 검정·흰색 개수를 다 맞히면 +3, 하나라도 틀리면 −2입니다. 도전하지 않아도 됩니다.</p></div>`;
  }
  if (!rs.guessed) return `<div class="panel hot"><p><b>${who}</b>: 리셋 도전을 하지 않음</p><p>컵을 모두 처음 상태로 되돌립니다.</p></div>`;
  const rows = rs.rows.map((r) => {
    const hit = r.b === r.gb && r.w === r.gw;
    return `<tr class="${hit ? 'ok' : 'bad'}"><th>컵 ${r.cup}</th><td>${chip('B', true)} ${r.b} ${chip('W', true)} ${r.w}</td><td>${chip('B', true)} ${r.gb} ${chip('W', true)} ${r.gw}</td><td>${hit ? '맞음' : '틀림'}</td></tr>`;
  }).join('');
  return `<div class="panel hot"><p><b>${who}</b>의 리셋 도전: <b>${rs.ok ? '모두 맞혔습니다 · +3' : '틀렸습니다 · −2'}</b></p>
    <table class="pb-reset"><thead><tr><th></th><th>실제</th><th>답</th><th></th></tr></thead><tbody>${rows}</tbody></table>
    <p class="hint">컵을 모두 처음 상태로 되돌립니다.</p></div>`;
}

function stageHtml(v, x, big) {
  const cls = big ? 'xl' : '';
  if (v.phase === 'put') {
    const p = v.players.find((q) => q.id === v.cur);
    return `<p class="status pb-status"><span><b>${esc(p.name)}</b> 차례</span>${timer(v.deadline, x.now, cls)}</p>
      <p>아래 칸의 컵 ${p.low}에 동전 1~5개를 넣어 다른 사람에게 보냅니다.</p>`;
  }
  if (v.phase === 'answer') {
    return `${annHtml(v)}<p class="status pb-status"><span><b>${esc(nameOf(v, v.ann.to))}</b>, 컵 ${v.ann.cup}의 ${chip(v.color)}은 모두 몇 개?</span>${timer(v.deadline, x.now, cls)}</p>`;
  }
  if (v.phase === 'doubt') {
    return `${annHtml(v)}<div class="panel hot center"><p><b>${esc(nameOf(v, v.ann.to))}</b>의 답: 컵 ${v.ann.cup}의 ${COLOR[v.color]}은</p><p class="pb-said">${v.ans.n}개</p></div>
      <p class="status pb-status"><span>틀렸다고 생각하면 의심하세요</span>${timer(v.deadline, x.now, cls)}</p>`;
  }
  if (v.phase === 'open') return `${annHtml(v)}${openedHtml(v)}`;
  if (v.phase === 'guess') return `${resetHtml(v)}<p class="status pb-status"><span>리셋 도전</span>${timer(v.deadline, x.now, cls)}</p>`;
  if (v.phase === 'reset') return resetHtml(v);
  return '';
}

function finalHtml(v) {
  const why = v.endWhy === 'cap' ? `${v.maxTurns}차례가 지나 그때 점수로 정했습니다.` : `${v.goal}점에 닿은 사람이 나왔고 꼴찌가 한 명이라 끝났습니다.`;
  return `<p class="status"><span>${why}</span></p>
    <p class="hint">끝났을 때 컵에 들어 있던 것</p>
    <p class="pb-coins wrap">${v.cups.map((c) => `<span>컵 ${c.cup} · ${chip('B', true)} ${c.b} ${chip('W', true)} ${c.w}</span>`).join('')}</p>`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') {
    return `<header class="g-head"><h2>돼지 저금통</h2><span class="pill">${v.done}차례</span></header>${playersHtml(v, x)}${finalHtml(v)}`;
  }
  const tickets = v.players.filter((p) => p.ticket).length;
  return `<header class="g-head"><h2>돼지 저금통</h2><span class="pill">${v.no}번째 차례 · 최대 ${v.maxTurns}</span>${colorPill(v)}<span class="pill quiet">리셋표 ${tickets} / 3</span>${v.reached ? `<span class="pill hot">${v.goal}점 도달 · 꼴찌가 한 명이 되면 끝</span>` : ''}</header>
    <div class="g-cols even"><div>${playersHtml(v, x)}<p class="hint pb-note">넣은 색과 개수는 그 차례에만 보입니다. 컵 안은 열기 전까지 아무도 볼 수 없습니다.</p></div><aside>${stageHtml(v, x, true)}</aside></div>`;
}

export const localKey = (v) => `pb:${v.no}:${v.phase}:${v.resets}`;

export function reduceLocal(local, msg) {
  if (msg.k === 'b') return { ...local, b: msg.n };
  if (msg.k === 'w') return { ...local, w: msg.n };
  if (msg.k === 'to') return { ...local, to: msg.id };
  if (msg.k === 'd') { const n = local.n || ''; return { ...local, n: n.length >= 2 ? n : n === '0' ? msg.d : n + msg.d }; }
  if (msg.k === 'bs') return { ...local, n: (local.n || '').slice(0, -1) };
  if (msg.k === 'clr') return { ...local, n: '' };
  if (msg.k === 'arm') return { ...local, arm: msg.on };
  if (msg.k === 'g') {                                                  // 리셋 도전: 컵 하나의 한 색을 1 올리거나 내린다
    const g = { ...(local.g || {}) };
    const cur = g[msg.cup] || [1, 1];
    const next = cur.slice();
    next[msg.i] = Math.max(0, Math.min(99, next[msg.i] + msg.d));
    g[msg.cup] = next;
    return { ...local, g };
  }
  return local;
}

export function announce(v) {
  const who = (id) => `${nameOf(v, id)} 님`;
  if (v.phase === 'answer') {
    const a = v.ann;
    return { key: 'ann' + v.no, text: `${who(a.from)}이 컵 ${a.cup}에 ${putText(a.b, a.w)}를 넣어 ${who(a.to)}에게 보냈습니다. ${who(a.to)}, 컵 ${a.cup}의 ${COLOR[v.color]}은 모두 몇 개입니까?` };
  }
  if (v.phase === 'doubt') return { key: 'ans' + v.no, text: `${who(v.ann.to)}의 답은 ${v.ans.n}개입니다. 틀렸다고 생각하면 10초 안에 의심하세요.` };
  if (v.phase === 'open') {
    const o = v.opened;
    if (o.late) return { key: 'open' + v.no, text: `시간 초과입니다. ${who(o.lose)}이 1점을 잃습니다.` };
    return { key: 'open' + v.no, text: `${who(o.by)}이 의심했습니다. 컵 ${o.cup}에는 검정 ${o.b}개, 흰색 ${o.w}개가 있었습니다. ${o.right ? `답이 맞았습니다. ${who(o.by)}이 1점을 잃습니다.` : `답이 틀렸습니다. ${who(o.gain)}이 1점을 얻고 ${who(o.lose)}이 1점을 잃습니다.`}` };
  }
  if (v.phase === 'guess') return { key: 'rs' + v.resets, text: `리셋표 세 장이 모였습니다. ${who(v.rs.cand)}이 모든 컵 맞히기에 도전할 수 있습니다.` };
  if (v.phase === 'reset') {
    const rs = v.rs;
    return { key: 'rsr' + v.resets, text: `${!rs.guessed ? `${who(rs.cand)}은 도전하지 않았습니다.` : rs.ok ? `${who(rs.cand)}이 모두 맞혔습니다. 3점을 얻습니다.` : `${who(rs.cand)}이 틀렸습니다. 2점을 잃습니다.`} 컵을 처음 상태로 되돌립니다.` };
  }
  return null;
}

export function forceInfo(v) {
  if (v.phase === 'put') return { label: '차례 넘기기 (검정 1개를 다음 자리로)', confirm: true };
  if (v.phase === 'answer') return { label: '답 시간 지금 마감 (답할 사람 −1)', confirm: true };
  if (v.phase === 'doubt') return { label: '의심 시간 지금 마감' };
  if (v.phase === 'open' || v.phase === 'reset') return { label: '바로 다음으로' };
  if (v.phase === 'guess') return { label: '리셋 도전 지금 마감 (도전하지 않음)', confirm: true };
  return null;
}

/** 폰 아래쪽의 리셋표. 한 번 내면 물릴 수 없어서 두 번 눌러야 낸다. */
function ticketHtml(v, pv, x) {
  const tickets = v.players.filter((p) => p.ticket).length;
  if (v.phase === 'guess' || v.phase === 'reset' || v.phase === 'over') return '';
  if (tickets >= 3) return '<p class="hint center pb-ticket">리셋표 세 장이 모였습니다. 이번 문답이 끝나면 리셋합니다.</p>';
  if (pv.ticket) return `<p class="hint center pb-ticket">리셋표를 냈습니다 (${tickets} / 3)</p>`;
  if (!x.local.arm) return `<div class="pb-ticket"><button class="btn" data-k="arm" data-ui='${attr({ k: 'arm', on: true })}'>리셋표 내기 (지금 ${tickets} / 3)</button></div>`;
  return `<div class="pb-ticket armed"><span>리셋표를 내면 물릴 수 없습니다</span><button class="btn danger" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'ticket' })}' data-clear="1">내기</button><button class="btn" data-ui='${attr({ k: 'arm', on: false })}'>취소</button></div>`;
}

export function phoneHtml(v, pv, x) {
  const me = v.players.find((p) => p.id === x.me);
  const head = `<p class="status"><span class="pill">${v.no}번째 차례</span>${colorPill(v)}<span class="pb-my">내 점수 <b>${signed(me.score)}</b></span></p>${playersHtml(v, x)}`;
  const L = x.local;
  let body;
  if (v.phase === 'put' && v.cur === x.me) {
    const b = Number.isInteger(L.b) ? L.b : 0, w = Number.isInteger(L.w) ? L.w : 0;
    const row = (k, c, cur, other) => `<div class="pb-pick"><span>${chip(c)}</span>${[0, 1, 2, 3, 4, 5].map((n) => `<button class="btn ${cur === n ? 'sel' : ''}" ${n + other > 5 ? 'disabled' : ''} data-ui='${attr({ k, n })}'>${n}</button>`).join('')}</div>`;
    const tos = v.players.filter((p) => p.id !== x.me).map((p) => `<button class="btn ${L.to === p.id ? 'sel' : ''}" data-ui='${attr({ k: 'to', id: p.id })}'>${esc(p.name)}</button>`).join('');
    const total = b + w;
    const ready = total >= 1 && total <= 5 && L.to && v.players.some((p) => p.id === L.to && p.id !== x.me);
    const label = total < 1 ? '넣을 동전을 고르세요 (합쳐서 1~5개)' : !ready ? '보낼 사람을 고르세요' : `${[b ? `검정 ${b}` : '', w ? `흰색 ${w}` : ''].filter(Boolean).join(' · ')} 넣어 ${esc(nameOf(v, L.to))}에게 보내기`;
    body = `<p class="status"><span><b>내 차례</b> · 아래 컵 ${me.low}에 넣기</span>${timer(v.deadline, x.now)}</p>${urgent(v.deadline)}
      ${row('b', 'B', b, w)}${row('w', 'W', w, b)}
      <div class="pb-pick to"><span>보낼 사람</span>${tos}</div>
      <button class="btn primary wide" ${ready && !x.busy ? '' : 'disabled'} ${ready ? `data-send='${attr({ t: 'put', k: v.no, b, w, to: L.to })}' data-clear="1"` : ''}>${label}</button>
      <p class="hint center">45초가 지나면 검정 1개를 다음 자리 사람에게 보낸 것으로 합니다</p>`;
  } else if (v.phase === 'answer' && v.ann.to === x.me) {
    const n = L.n || '';
    const key = (d) => `<button class="key" data-ui='${attr({ k: 'd', d })}'>${d}</button>`;
    body = `${annHtml(v)}<p class="status"><span>컵 ${v.ann.cup}의 ${chip(v.color)}은 모두 몇 개?</span>${timer(v.deadline, x.now)}</p>${urgent(v.deadline)}
      <div class="sq-entry"><output class="sq-n">${n === '' ? '<i>못 하면 −1</i>' : `${Number(n)}개`}</output>
        <button class="btn primary" ${n === '' || x.busy ? 'disabled' : ''} data-send='${attr({ t: 'answer', k: v.no, n: Number(n) })}' data-clear="1">답하기</button></div>
      <div class="keypad">${['1', '2', '3', '4', '5'].map(key).join('')}<button class="key" data-ui='${attr({ k: 'bs' })}'>←</button>${['6', '7', '8', '9', '0'].map(key).join('')}<button class="key word" data-ui='${attr({ k: 'clr' })}'>지움</button></div>`;
  } else if (v.phase === 'doubt' && v.ann.to !== x.me) {
    body = `${annHtml(v)}<div class="panel hot center"><p><b>${esc(nameOf(v, v.ann.to))}</b>의 답: 컵 ${v.ann.cup}의 ${COLOR[v.color]}은 <b class="big">${v.ans.n}개</b></p></div>
      <button class="btn danger wide pb-doubt" data-k="doubt" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'doubt', k: v.no })}'>의심! ${timer(v.deadline, x.now)}</button>
      <p class="hint center">답이 틀렸으면 나 +1, 답한 사람 −1. 답이 맞았으면 나만 −1. 가장 먼저 누른 한 사람만 받습니다.</p>`;
  } else if (v.phase === 'guess' && v.rs.cand === x.me) {
    const g = L.g || {};
    const step = (cup, i, d, label) => `<button class="btn" data-ui='${attr({ k: 'g', cup, i, d })}'>${label}</button>`;
    const rows = v.rs.cups.map((cup) => {
      const [gb, gw] = g[cup] || [1, 1];
      return `<div class="pb-guess"><b>컵 ${cup}</b><span>${chip('B', true)}${step(cup, 0, -1, '−')}<output>${gb}</output>${step(cup, 0, 1, '+')}</span><span>${chip('W', true)}${step(cup, 1, -1, '−')}<output>${gw}</output>${step(cup, 1, 1, '+')}</span></div>`;
    }).join('');
    const full = Object.fromEntries(v.rs.cups.map((cup) => [cup, g[cup] || [1, 1]]));
    body = `<p class="status"><span><b>리셋 도전</b> · 모든 컵의 개수</span>${timer(v.deadline, x.now)}</p>${urgent(v.deadline)}
      ${rows}
      <div class="pb-two"><button class="btn primary" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'guess', r: v.resets, g: full })}' data-clear="1">이대로 맞히기</button>
      <button class="btn" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'skip', r: v.resets })}' data-clear="1">도전하지 않기</button></div>
      <p class="hint center">다 맞히면 +3, 하나라도 틀리면 −2입니다. 90초 안에 고르지 않으면 도전하지 않은 것으로 합니다.</p>`;
  } else if (v.phase === 'over') {
    body = finalHtml(v);
  } else {
    body = stageHtml(v, x, false);
    if (v.phase === 'doubt') body += '<p class="hint center">내 답입니다. 의심을 기다리는 중입니다.</p>';
  }
  return `${head}${body}${ticketHtml(v, pv, x)}`;
}

// 규칙 안내의 움직이는 예시. 네 사람의 세 차례를 규칙 파일로 그대로 진행한다. 실제 게임에서는 컵 안이 열기 전까지 보이지 않는다.
const DEMO_IDS = ['a', 'b', 'c', 'd'];

function demoPlay() {
  const st = createState({ players: DEMO_IDS.map((id) => ({ id, name: id.toUpperCase() })), seed: 1, now: 0 });
  Object.assign(st, { seats: DEMO_IDS.slice(), cur: 'a', low: { a: 1, b: 2, c: 3, d: 4 }, up: { a: 5, b: null, c: null, d: null } });
  const act = (pid, a) => { const r = applyAction(st, pid, { ...a, k: st.no }, { now: 0 }); if (!r.ok) throw new Error(`돼지 저금통 예시: ${r.error}`); };
  const turns = [];
  /** 한 차례: who가 b·w개를 넣어 to에게 보내고, to가 n이라 답한다. doubt가 있으면 그 사람이 의심한다. */
  const turn = (who, b, w, to, n, doubt) => {
    const color = st.color, cup = st.low[who], before = { ...st.cups[cup] }, score0 = { ...st.score };
    act(who, { t: 'put', b, w, to });
    const inside = { ...st.cups[cup] };
    act(to, { t: 'answer', n });
    if (doubt) act(doubt, { t: 'doubt' });
    const opened = st.opened && { ...st.opened };
    act('@host', { t: 'force' });                                         // 연 컵 보여 주기(또는 의심 기다리기)를 끝낸다
    turns.push({ who, b, w, to, n, doubt, color, cup, before, inside, opened, score0, score: { ...st.score }, next: st.cur });
  };
  turn('a', 2, 1, 'b', 3, 'c');
  turn('c', 0, 3, 'd', 2, 'a');
  turn('d', 1, 0, 'a', 2, null);
  return turns;
}

export function rulesHtml() {
  const [t1, t2, t3] = demoPlay();
  if (!t1.opened.right || t1.next !== 'c' || t2.opened.right || t2.next !== 'd' || t3.next !== 'a' || t3.color !== 'B' || t3.inside.b !== t3.n) throw new Error('돼지 저금통 예시: 결과가 어긋남');
  const up = (id) => id.toUpperCase();
  const swap = (a, b, late = 'demo-late') => `<span class="demo-swap"><span class="demo-out">${a}</span><span class="${late}">${b}</span></span>`;
  const coins = (c) => `${chip('B', true)} ${c.b} ${chip('W', true)} ${c.w}`;
  const seats = (s0, s1) => `<div class="pb-demo-seats">${DEMO_IDS.map((id) => `<span><b>${up(id)}</b> <b class="pb-score">${s0[id] === s1[id] ? signed(s1[id]) : swap(signed(s0[id]), signed(s1[id]))}</b></span>`).join('')}</div>`;
  const cupBox = (n, inner) => `<div class="pb-demo-cup"><span class="pb-cup"><i>컵 </i>${n}</span><span class="pb-demo-in">${inner}</span></div>`;
  const line = (html, cls = '') => `<p class="pb-demo-line ${cls}">${html}</p>`;
  const ask = (t) => line(`질문 · 컵 ${t.cup}의 ${chip(t.color)}은 모두 몇 개?`);
  const put = (t) => `${t.b ? `${chip('B')} +${t.b} ` : ''}${t.w ? `${chip('W')} +${t.w}` : ''}`;
  const opened = (t) => cupBox(t.cup, swap('<span class="hint">안은 안 보임</span>', `열어 보니 ${coins(t.opened)}`));
  return demoHtml([
    { caption: '아래 컵에 동전 1~5개를 넣어 남에게 보냅니다. 넣은 것은 모두에게 보입니다.',
      html: `${seats(t1.score0, t1.score0)}${line(`<b>A</b> 차례 · 아래 칸의 컵 ${t1.cup}에 넣기`)}${cupBox(t1.cup, swap(coins(t1.before), coins(t1.inside)))}${line(put(t1), 'demo-in big')}${line(`컵 ${t1.cup}을 <b>${up(t1.to)}</b>에게 보냄`, 'demo-after')}` },
    { caption: '받은 사람이 답하고, 맞는 답을 의심하면 의심한 사람만 1점을 잃습니다.',
      html: `${seats(t1.score0, t1.score)}${ask(t1)}${line(`<b>${up(t1.to)}</b>의 답 <b>${t1.n}개</b> · <b>${up(t1.doubt)}</b> 의심!`, 'demo-in')}${opened(t1)}${line(`맞는 답 · ${up(t1.doubt)} −1 · ${up(t1.next)}가 새 컵으로 다음 차례`, 'demo-after strong')}` },
    { caption: '틀린 답을 의심하면 의심한 사람 +1, 답한 사람 −1입니다. 거짓 답도 됩니다.',
      html: `${seats(t2.score0, t2.score)}${line(`<b>${up(t2.who)}</b>가 컵 ${t2.cup}에 ${put(t2)} 넣어 <b>${up(t2.to)}</b>에게`)}${ask(t2)}${line(`<b>${up(t2.to)}</b>의 답 <b>${t2.n}개</b> · <b>${up(t2.doubt)}</b> 의심!`, 'demo-in')}${opened(t2)}${line(`틀린 답 · ${up(t2.doubt)} +1, ${up(t2.to)} −1 · ${up(t2.next)}가 다음 차례`, 'demo-after strong')}` },
    { caption: '아무도 의심하지 않으면 컵을 열지 않고, 받은 사람이 다음 차례입니다.',
      html: `${seats(t3.score0, t3.score)}${line(`<b>${up(t3.who)}</b>가 컵 ${t3.cup}에 ${put(t3)} 넣어 <b>${up(t3.to)}</b>에게`)}${ask(t3)}${line(`<b>${up(t3.to)}</b>의 답 <b>${t3.n}개</b>`, 'demo-in')}${cupBox(t3.cup, '<span class="hint">안은 안 보임</span>')}${line('10초 동안 의심 없음', 'demo-late')}${line(`<b>${up(t3.next)}</b>가 다음 차례 · 질문 색이 바뀝니다`, 'demo-after strong')}` },
  ], { sec: 4.5, title: '움직이는 예시 · 컵 안은 예시에서만 보임' });
}
