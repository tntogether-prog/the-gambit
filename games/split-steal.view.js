// 나눌까 가질까 화면(부활전 미니게임). 규칙 파일이 추려 준 정보(공개 정보 v, 개인 정보 pv)만으로 그린다.
// 공용 화면: 이야기 시간(남은 시간, "다 얘기했어요"를 누른 사람) → 몰래 고르기(남은 시간만. 누가 확정했는지는 보이지 않는다)
//   → 3, 2, 1 → 공개(사람마다 고른 것과 부활·받는 갬빗). 옆에는 늘 "누가 무엇을 고르면 어떻게 되는지" 표.
// 폰: 이야기 중 "다 얘기했어요" 버튼, 고르기 중 "나눠 갖기"/"나만 갖기" 고르고 "확정"(확정 전에는 바꿀 수 있음, 한 번뿐),
//   공개 뒤 내 결과(부활하며 갬빗 N개 / 부활하지 못함)와 모두의 선택.
// 근거: docs/QUESTIONS.md 56번, ChatGPT 답 docs/ai/gpt/G-1214-130447-2-부활전-나눠갖기.md 2절(진행과 화면).

import { esc, attr, timer, countdown, urgent, demoHtml } from '../ui/dom.js';
import { outcome, WORD, SHARE, TAKE } from './split-steal.logic.js';

const cls = (c) => (c === TAKE ? 'ss-t' : 'ss-s');
const word = (c) => `<b class="${cls(c)}">${WORD[c]}</b>`;
/** 화면에 쓰는 사람 수 말(둘·셋). */
const many = (n) => (n === 2 ? '둘' : n === 3 ? '셋' : `${n}명`);

/**
 * "누가 무엇을 고르면 어떻게 되는지" 표의 줄들. 판정 함수 outcome()을 그대로 불러 만든다(규칙과 표가 어긋나지 않게).
 * 나만 갖기를 고른 사람 수 k = 0..n마다 앞의 k명이 나만 갖기를 골랐다고 치고 결과를 읽는다.
 */
export function tableRows(n, cfg) {
  const pids = Array.from({ length: n }, (_, i) => 'p' + i);
  const rows = [];
  for (let k = 0; k <= n; k++) {
    const picks = Object.fromEntries(pids.map((id, i) => [id, i < k ? TAKE : SHARE]));
    const r = outcome(pids, picks, cfg);
    const back = Object.keys(r.gets);
    const amount = back.length ? r.gets[back[0]] : 0;
    // 누가 돌아오는지: 모두 / 나만 갖기 고른 사람 / 나눠 갖기 고른 사람 / 아무도
    let who;
    if (!back.length) who = '아무도 못 돌아와요';
    else if (back.length === n) who = `${many(n)} 다 돌아와요`;
    else if (back.every((id) => picks[id] === TAKE)) who = '나만 갖기 고른 사람만';
    else who = '나눠 갖기 고른 사람만';
    const pick = k === 0 ? `모두 ${WORD.S}` : k === n ? `모두 ${WORD.T}` : `${WORD.T} ${k}명`;
    rows.push({ k, pick, who, amount: back.length ? (back.length > 1 ? `${amount}개씩` : `${amount}개`) : '–', none: !back.length });
  }
  // 3명판 출발점('first')은 나만 2명과 3명이 같은 결과라 한 줄로 합친다(표가 짧아야 읽힌다)
  if (n === 3 && rows[2].none && rows[3].none) rows.splice(2, 2, { ...rows[2], pick: `${WORD.T} 2명 이상` });
  return rows;
}

function tableHtml(v, small = false) {
  const cfg = { share: v.share, take: v.take, firstShare: v.firstShare, trio: v.trio };
  const rows = tableRows(v.n, cfg).map((r) => `<tr class="${r.none ? 'none' : ''}"><th>${esc(r.pick)}</th><td>${esc(r.who)}</td><td class="ss-amt">${esc(r.amount)}</td></tr>`).join('');
  return `<table class="ss-table ${small ? 'small' : ''}"><thead><tr><th>고른 것</th><th>누가 부활하나</th><th>갬빗</th></tr></thead><tbody>${rows}</tbody></table>
    <p class="hint ss-note">시간 안에 확정하지 않으면 나눠 갖기로 칩니다 · 갬빗은 부활할 때 새로 받고, 다시 탈락하면 사라집니다</p>`;
}

/** 이야기 중 사람 줄: 이름과 "다 얘기했어요" 표시. 고르기·공개 중에는 이름만(확정 여부를 숨긴다). */
function peopleHtml(v, x) {
  return `<ul class="ss-people">${v.players.map((p) => {
    const tag = p.away ? '<span class="tag quiet">자리 비움</span>' : v.phase === 'talk' ? (p.talked ? '<span class="tag ok">다 얘기했어요</span>' : '<span class="tag quiet">이야기 중</span>') : '';
    return `<li class="${p.id === x.me ? 'me' : ''}"><span class="ss-name">${esc(p.name)}</span>${tag}</li>`;
  }).join('')}</ul>`;
}

/** 공개 화면의 사람 카드: 이름, 고른 것, 부활·갬빗. */
function revealHtml(v, x) {
  return `<ul class="ss-reveal">${v.players.map((p) => `<li class="${p.got != null ? 'back' : 'stay'} ${p.id === x.me ? 'me' : ''}">
      <span class="ss-name">${esc(p.name)}</span>
      <span class="ss-pick ${cls(p.c)}">${WORD[p.c]}${p.auto ? '<small>시간 초과</small>' : ''}</span>
      <span class="ss-got">${p.got != null ? `부활 · 갬빗 <b>${p.got}</b>개` : '부활 못 함'}</span></li>`).join('')}</ul>`;
}

/** 공개 화면 맨 위 한 줄(규칙 파일의 결과 문구와 같은 뜻). */
function whyLine(v) {
  const back = v.players.filter((p) => p.got != null);
  if (v.why === 'all-share') return `모두 나눠 갖기 · ${many(back.length)} 다 ${back[0].got}개씩 받고 돌아옵니다`;
  if (v.why === 'one-take') return `혼자 나만 갖기 · ${esc(back[0].name)}님만 ${back[0].got}개를 받고 돌아옵니다`;
  if (v.why === 'one-share') return `둘이 나만 갖기 · 나눠 갖기를 고른 ${esc(back[0].name)}님만 ${back[0].got}개를 받고 돌아옵니다`;
  return '아무도 돌아오지 못합니다';
}

export function publicHtml(v, x) {
  const head = `<header class="g-head"><h2>나눌까 가질까</h2><span class="pill">부활전 · ${v.n}명</span></header>`;
  let stage;
  if (v.phase === 'talk') {
    stage = `<div class="panel center tt-stage ss-stage"><p class="hint">다 같이 이야기하세요 · 모두 폰에서 "다 얘기했어요"를 누르면 바로 고르기로 넘어갑니다</p>
      <p class="tt-clock">${timer(v.deadline, x.now, 'xl')}</p></div>${peopleHtml(v, x)}`;
  } else if (v.phase === 'pick') {
    stage = `<div class="panel center tt-stage ss-stage"><p class="big">폰에서 몰래 고르세요</p>
      <p class="tt-clock">${timer(v.deadline, x.now, 'xl')}</p><p class="hint">누가 확정했는지는 공개할 때까지 아무에게도 보이지 않습니다 · 확정하지 않으면 나눠 갖기</p></div>${peopleHtml(v, x)}`;
  } else if (v.phase === 'open') {
    stage = `<div class="panel center tt-stage ss-stage"><p class="big">모두의 선택을 한꺼번에 공개합니다</p></div>${peopleHtml(v, x)}`;
  } else if (v.phase === 'over') {
    stage = `<div class="panel center tt-reveal ss-result"><p class="ss-why">${whyLine(v)}</p>${revealHtml(v, x)}</div>`;
  } else {
    stage = `<div class="panel center tt-stage ss-stage"><p class="big">곧 이야기를 시작합니다</p><p class="hint">이야기 ${v.n >= 3 ? '1분 30초' : '1분'} · 고르기 20초</p></div>${peopleHtml(v, x)}`;
  }
  // 공개 뒤에는 표를 빼고 사람 카드를 넓게(결과 화면에서는 이 화면이 절반 너비로 들어가 표까지 두면 글자가 세로로 쪼개졌다)
  if (v.phase === 'over') return `${head}${stage}`;
  const count = v.phase === 'gap' ? countdown(v.until, v.countMs, x.now, '이야기 시작') : v.phase === 'open' ? countdown(v.until, v.countMs, x.now, '공개') : '';
  return `${head}<div class="g-cols"><div>${stage}</div><aside>${tableHtml(v)}</aside></div>${count}`;
}

/** 공용 화면이 소리 내어 읽을 안내: 시작, 고르기, 공개 결과. */
export function announce(v) {
  if (v.phase === 'talk') return { key: 'talk', text: '부활전, 나눌까 가질까입니다. 다 같이 이야기하세요.' };
  if (v.phase === 'pick') return { key: 'pick', text: '이야기를 마칩니다. 폰에서 나눠 갖기나 나만 갖기를 몰래 고르세요.' };
  if (v.phase === 'over') {
    const back = v.players.filter((p) => p.got != null);
    return { key: 'over', text: back.length ? `${back.map((p) => `${p.name}님`).join(', ')} 부활입니다.` : '아무도 돌아오지 못합니다.' };
  }
  return null;
}

/** 공용 화면의 "대신 진행". 고르는 중이면 안 고른 사람을 나눠 갖기로 치므로 두 번 눌러야 실행된다. */
export function forceInfo(v) {
  if (v.phase === 'gap') return { label: '바로 시작' };
  if (v.phase === 'talk') return { label: '이야기 끝내고 고르기' };
  if (v.phase === 'pick') return { label: '지금 공개', confirm: true };
  if (v.phase === 'open') return { label: '바로 공개' };
  return null;
}

export const localKey = (v) => `ss:${v.phase}`;

/** 폰에서 고르는 중인 선택(폰에만 있고 "확정"을 눌러야 보내진다. 확정 전에는 바꿀 수 있다). */
export function reduceLocal(local, msg) {
  if (msg.k === 'sel' && (msg.c === SHARE || msg.c === TAKE)) return { c: msg.c };
  return { c: null };
}

export function phoneHtml(v, pv, x) {
  const me = v.players.find((p) => p.id === x.me);
  if (v.phase === 'talk') {
    const btn = pv.talked ? '<p class="tag ok ss-talked">다 얘기했어요 · 다른 사람을 기다리는 중</p>'
      : `<button class="btn primary wide" ${x.busy ? 'disabled' : ''} data-send='${attr({ t: 'talked' })}'>다 얘기했어요</button>`;
    return `<p class="status">${timer(v.deadline, x.now)}</p><div class="panel center"><p class="big">다 같이 이야기하세요</p>
      <p class="hint">모두 "다 얘기했어요"를 누르거나 시간이 끝나면 몰래 고르기(20초)로 넘어갑니다</p>${btn}</div>${tableHtml(v, true)}`;
  }
  if (v.phase === 'pick') {
    const status = `<p class="status">${timer(v.deadline, x.now)}</p>`;
    if (pv.mine) {
      return `${status}<div class="panel center tt-done"><p class="hint">확정한 선택</p><p class="tt-big ${cls(pv.mine)}">${WORD[pv.mine]}</p>
        <p class="hint">모두 확정하거나 시간이 끝나면 공개합니다</p></div>${tableHtml(v, true)}`;
    }
    const c = x.local.c || null;
    const btn = (k) => `<button class="ss-choice ${k === TAKE ? 'take' : 'share'} ${c === k ? 'on' : ''}" data-ui='${attr({ k: 'sel', c: k })}'>${WORD[k]}</button>`;
    return `${urgent(v.deadline)}${status}<div class="ss-choices">${btn(SHARE)}${btn(TAKE)}</div>
      <button class="btn primary ss-confirm" ${!c || x.busy ? 'disabled' : ''} data-send='${attr({ t: 'pick', c })}' data-clear="1">${c ? `${WORD[c]}로 확정` : '하나를 고르세요'}</button>
      <p class="hint center">확정하면 못 바꿉니다 · 시간 안에 확정하지 않으면 나눠 갖기로 칩니다</p>${tableHtml(v, true)}`;
  }
  if (v.phase === 'open') {
    return `<div class="panel center tt-done"><p class="hint">내 선택</p><p class="tt-big ${cls(pv.mine)}">${WORD[pv.mine] || ''}</p>${pv.auto ? '<p class="hint">시간 안에 확정하지 않아 나눠 갖기로 쳤습니다</p>' : ''}</div>${countdown(v.until, v.countMs, x.now, '공개')}`;
  }
  if (v.phase === 'over' && me) {
    const mine = me.got != null ? `<p class="ss-me back">부활!</p><p class="big">갬빗 <b>${me.got}</b>개를 받고 돌아갑니다</p>` : '<p class="ss-me stay">부활하지 못했습니다</p>';
    return `<div class="panel center ss-result">${mine}<p class="hint">내 선택 ${word(me.c)}${me.auto ? ' (시간 초과)' : ''}</p></div>
      <div class="panel center ss-result"><p class="hint">${whyLine(v)}</p>${revealHtml(v, x)}</div>`;
  }
  return `<div class="panel center"><p class="big">곧 이야기를 시작합니다</p><p class="hint">이야기 ${v.n >= 3 ? '1분 30초' : '1분'} → 폰에서 몰래 고르기 20초</p></div>${tableHtml(v, true)}${countdown(v.until, v.countMs, x.now, '이야기 시작')}`;
}

// 규칙 안내의 움직이는 예시. 장면마다 outcome()으로 결과를 계산한다(규칙이 바뀌면 예시도 따라 바뀐다).
//   n: 이번 참가 인원(2·3, 모르면 3), cfg: 설정(3명판 규칙 trio 등). 규칙 안내 화면이 넘긴다.
export function rulesHtml(n = 3, cfg = {}) {
  const k = n === 2 ? 2 : 3;
  const names = ['지아', '민수', '서연'].slice(0, k);
  const scene = (head, picks) => {
    const pids = names.map((_, i) => 'p' + i);
    const p = Object.fromEntries(pids.map((id, i) => [id, picks[i]]));
    const r = outcome(pids, p, cfg);
    const cards = pids.map((id, i) => `<div class="ss-demo-who"><span>${names[i]}</span><span class="demo-swap ss-demo-card"><span class="demo-out">?</span><span class="demo-late ${cls(picks[i])}">${WORD[picks[i]]}</span></span>
      <b class="demo-after ${r.gets[id] != null ? 'ss-back' : 'ss-stay'}">${r.gets[id] != null ? `부활 · ${r.gets[id]}개` : '탈락 그대로'}</b></div>`).join('');
    return { caption: head(r), html: `<div class="ss-demo">${cards}</div>` };
  };
  const S = SHARE, T = TAKE;
  const scenes = k === 2 ? [
    scene((r) => `둘 다 나눠 갖기면 둘 다 ${r.gets.p0}개씩 받고 돌아옵니다.`, [S, S]),
    scene((r) => `한 명만 나만 갖기면 그 사람만 ${r.gets.p1}개를 받고 돌아옵니다.`, [S, T]),
    scene(() => '둘 다 나만 갖기면 아무도 돌아오지 못합니다.', [T, T]),
  ] : [
    scene((r) => `셋 다 나눠 갖기면 셋 다 ${r.gets.p0}개씩 받고 돌아옵니다.`, [S, S, S]),
    scene((r) => `혼자 나만 갖기면 그 사람만 ${r.gets.p2}개를 받고 돌아옵니다.`, [S, S, T]),
    scene((r) => (r.gets.p0 != null ? `둘이 나만 갖기면 나눠 갖기를 고른 사람만 ${r.gets.p0}개를 받고 돌아옵니다.` : '둘이 나만 갖기면 아무도 돌아오지 못합니다.'), [S, T, T]),
    scene(() => '셋 다 나만 갖기면 아무도 돌아오지 못합니다.', [T, T, T]),
  ];
  return demoHtml([
    { caption: '먼저 다 같이 이야기한 뒤, 각자 폰에서 몰래 고르고 확정합니다.', html: `<div class="ss-demo">${names.map((nm) => `<div class="ss-demo-who"><span>${nm}</span><span class="ss-demo-card">?</span></div>`).join('')}</div><p class="hint center">공개 전까지 누가 무엇을 골랐는지 아무도 모릅니다</p>` },
    ...scenes,
  ], { sec: 4, title: '움직이는 예시 · 모두 확정하면 한꺼번에 공개합니다' });
}
