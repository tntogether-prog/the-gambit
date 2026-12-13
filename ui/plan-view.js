// 오늘 게임 짜기 화면(공용 화면): 위쪽 약 20%에 설정, 아래 약 80%에 빈 스코어카드.
//
// 2026-12-14 03:22 KST YS 말씀: "스코어카드 빈칸으로 해서 보여 줘. 지금 양식의 세로를 80% 정도로 줄이고, 위 20% 정도에
// 파라미터를 넣어. 총 라운드 수(늘리면 스코어카드가 쭉쭉 늘어남), 각 라운드에 입장하는 인원(늘리거나 줄이거나),
// 부활전(예: 5라운드와 6라운드 사이에 빨간색으로 표시, 1명이 부활할 수도 2~3명이 부활할 수도)."
// 탈락 매치 인원과 게임 구성은 딜러가 정한다(core/day-plan.js의 split). 이 파일은 그리기만 하고 계산은 day-plan.js가 한다.
//
// 칸의 모양은 오늘의 스코어카드 공용 1쪽(ui/scorecard-view.js의 bandHost)과 같게 둔다: 라운드가 열, 메인 매치·탈락 매치가 행,
// 결승은 두 행을 합친 칸. 라운드가 많으면(열이 8개 이상) 두 줄로 나눈다. 게임 이름과 사람 이름 자리는 빈칸으로 둔다.

import { esc } from './dom.js';
import { canAdjust, roundRange, REVIVE_MIN, REVIVE_MAX } from '../core/day-plan.js';

/** 분 → "약 2시간 5분" */
function spanText(sec) {
  const min = Math.round(sec / 60);
  const h = Math.floor(min / 60), m = min % 60;
  return `약 ${h ? `${h}시간${m ? ` ${m}분` : ''}` : `${m}분`}`;
}

/** 부활전 열의 너비(라운드 열을 1로 볼 때) */
const REVIVE_FR = 0.6;

const btn = (act, data, label, on, aria) => `<button class="btn step" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${v}"`).join(' ')} ${on ? '' : 'disabled'} aria-label="${esc(aria)}">${label}</button>`;

/**
 * plan: core/day-plan.js의 check() 결과(ok, rounds, time 포함). msg: 막힌 까닭 등 한 줄 안내(선택).
 * 반환: 화면 전체 HTML. 버튼의 data-act: plan-rounds(d), plan-entry(r, d), plan-revive(after; 0이면 없음), plan-revive-count(d), plan-start, plan-close
 */
export function planHtml(plan, { msg = '' } = {}) {
  const { n, R, revive } = plan;
  const [least, most] = roundRange(n, revive);
  const time = plan.time ? spanText(plan.time[1]) : '';
  const head = `<header class="sc-head"><span class="brand">바보 중에 젤 똑똑이</span><span class="ttl">오늘 게임 짜기</span>`
    + `<span class="meta">${n}명 · ${R}라운드 + 결승${revive ? ' · 패자부활전 1번' : ''}${time ? ` · 예상 ${time}` : ''}</span></header>`;

  // ----- 위쪽 설정(약 20%) -----
  const roundsCtl = `<div class="pl-ctl"><span class="pl-lbl">총 라운드</span>${btn('plan-rounds', { d: -1 }, '−', R > least, '라운드 줄이기')}<b class="pl-val">${R}</b>${btn('plan-rounds', { d: 1 }, '+', R < most, '라운드 늘리기')}</div>`;
  // 부활전 자리: YS "전체 게임에서 중간쯤 혹은 중간 이후에 한 번, 안 할 수도 있고" → 가운데 라운드 뒤부터 마지막 라운드 앞까지만 고를 수 있게
  const from = Math.max(1, Math.floor(R / 2));
  const spots = [`<button class="btn pl-spot ${revive ? '' : 'on'}" data-act="plan-revive" data-after="0" aria-pressed="${!revive}">없음</button>`];
  for (let a = from; a < R; a++) spots.push(`<button class="btn pl-spot red ${revive && revive.after === a ? 'on' : ''}" data-act="plan-revive" data-after="${a}" aria-pressed="${!!(revive && revive.after === a)}">${a}·${a + 1} 사이</button>`);
  const reviveCtl = `<div class="pl-ctl"><span class="pl-lbl">패자부활전</span>${spots.join('')}</div>`;
  const count = revive ? revive.count : REVIVE_MIN;
  const countCtl = revive ? `<div class="pl-ctl"><span class="pl-lbl">부활</span>${btn('plan-revive-count', { d: -1 }, '−', count > REVIVE_MIN, '부활 인원 줄이기')}<b class="pl-val">${count}명</b>${btn('plan-revive-count', { d: 1 }, '+', count < REVIVE_MAX, '부활 인원 늘리기')}</div>` : '';
  const entryCtl = plan.entries.map((x, i) => {
    const r = i + 1;
    if (r === 1) return `<span class="pl-ent first"><small>1R</small><b>${x}</b></span>`;
    return `<span class="pl-ent"><small>${r}R</small>${btn('plan-entry', { r, d: -1 }, '−', canAdjust(plan, r, -1), `${r}라운드 인원 줄이기`)}<b>${x}</b>${btn('plan-entry', { r, d: 1 }, '+', canAdjust(plan, r, 1), `${r}라운드 인원 늘리기`)}</span>`;
  }).join('');
  const set = `<section class="pl-set">
    <div class="pl-row">${roundsCtl}${reviveCtl}${countCtl}</div>
    <div class="pl-row"><span class="pl-lbl">입장 인원</span><div class="pl-ents">${entryCtl}<span class="pl-ent fin"><small>결승</small><b>2</b></span></div></div>
    ${msg ? `<p class="hint"><span class="bad">${esc(msg)}</span></p>` : ''}
  </section>`;

  // ----- 아래 빈 스코어카드(약 80%) -----
  const cols = [...(plan.rounds || []).map((r) => (r.revive ? { kind: 'revive', r } : { kind: 'round', r })), { kind: 'final' }];
  const per = cols.length > 8 ? Math.ceil(cols.length / 2) : cols.length;
  const bands = [];
  for (let i = 0; i < cols.length; i += per) bands.push(cols.slice(i, i + per));
  // 두 줄로 나눌 때 아래 줄이 짧으면 표 너비를 줄여 라운드 칸 너비를 위 줄과 맞춘다(스코어카드 S1과 같은 방법)
  const units = (b) => b.reduce((t, c) => t + (c.kind === 'revive' ? REVIVE_FR : 1), 0);
  const full = Math.max(...bands.map(units));                                  // 가장 넓은 줄을 100%로
  const card = `<main class="sc-body pl-card">${bands.map((b) => bandHtml(b, bands.length > 1, units(b) / full)).join('')}
    <p class="sc-legend"><span><span class="pl-blank">　</span> 빈칸은 게임을 하며 채워집니다</span><span><b class="sc-cut">바로 탈락</b> 메인 매치 꼴찌</span><span><b class="pl-rv-dot"></b> 패자부활전</span></p></main>`;

  const foot = `<footer class="sc-foot"><span class="hint">바로 떨어질 사람, 탈락 매치에 갈 사람, 게임은 딜러가 정합니다. 시간은 게임 길이를 어림한 값입니다.</span><button class="btn primary" data-act="plan-start" ${plan.ok ? '' : 'disabled'}>이대로 시작</button><button class="btn" data-act="plan-close">대기실로</button></footer>`;
  return `<div class="sc pl">${head}${set}${card}${foot}</div>`;
}

/** 한 줄(band): 머리 행, 메인 매치 행, 탈락 매치 행. 부활전은 좁은 빨간 열, 결승은 두 행을 합친 칸. */
function bandHtml(cols, small, fill = 1) {
  const tmpl = ['6.2em', ...cols.map((c) => `minmax(0, ${c.kind === 'revive' ? REVIVE_FR : 1}fr)`)].join(' ');
  const c = ['<div class="rh"></div>'];
  for (const col of cols) {
    if (col.kind === 'final') c.push('<div class="ch fin">결승<small>2명</small></div>');
    else if (col.kind === 'revive') c.push('<div class="ch pl-rv">부활전</div>');
    else c.push(`<div class="ch">${col.r.no}라운드<small>${col.r.x}명</small></div>`);
  }
  c.push('<div class="rh main">메인 매치</div>');
  for (const col of cols) {
    if (col.kind === 'final') { c.push('<div class="sc-final pl-final" style="grid-row: span 2"><span class="lbl">결승</span><span class="pl-blank wide">　</span><span class="pl-q">🏆</span><span class="pl-blank">　</span></div>'); continue; }
    if (col.kind === 'revive') { c.push(`<div class="pl-rv" style="grid-row: span 2"><b>부활전</b><span>탈락자 ${col.r.p}명</span><span>→ ${col.r.count}명 부활</span><span class="pl-blank">　</span></div>`); continue; }
    const r = col.r;
    c.push(`<div><span class="sc-g pl-blank game">게임</span><div class="pl-top"><span>①<i class="pl-blank">　</i></span><span>②<i class="pl-blank">　</i></span><span>③<i class="pl-blank">　</i></span></div>`
      + `<span class="pl-rule">${r.d ? `<b class="sc-cut">꼴찌 ${r.d}명 바로 탈락</b><br>` : ''}아래 ${r.m}명 → 탈락 매치</span></div>`);
  }
  c.push('<div class="rh elim">탈락 매치</div>');
  for (const col of cols) {
    if (col.kind !== 'round') continue;                                        // 결승·부활전 칸이 이 행까지 차지한다
    const r = col.r;
    c.push(`<div><span class="sc-g pl-blank game">게임</span><span class="pl-rule">${r.m === 2 ? '1:1' : `${r.m}명이 함께`} · ${r.e}명 탈락</span><div class="pl-top"><span>살아남음<i class="pl-blank">　</i></span><span>탈락<i class="pl-blank">　</i></span></div></div>`);
  }
  return `<div class="sc-grid pl-grid ${small ? 'small' : ''}" style="grid-template-columns:${tmpl};width:calc(6.2em + (100% - 6.2em) * ${fill.toFixed(4)})">${c.join('')}</div>`;
}
