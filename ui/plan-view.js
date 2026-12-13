// 오늘 게임 짜기 화면(공용 화면): 위쪽 약 20%에 설정, 아래 약 80%에 빈 스코어카드.
//
// 2026-12-14 03:22 KST YS 말씀: "스코어카드 빈칸으로 해서 보여 줘. 지금 양식의 세로를 80% 정도로 줄이고, 위 20% 정도에
// 파라미터를 넣어. 총 라운드 수(늘리면 스코어카드가 쭉쭉 늘어남), 각 라운드에 입장하는 인원(늘리거나 줄이거나),
// 부활전(예: 5라운드와 6라운드 사이에 빨간색으로 표시, 1명이 부활할 수도 2~3명이 부활할 수도)."
// 탈락 매치 인원과 게임 구성은 딜러가 정한다(core/day-plan.js의 split). 이 파일은 그리기만 하고 계산은 day-plan.js가 한다.
// 03:41 KST 시안을 본 YS: "거의 다 데스매치로 가서 감옥동 방식을 버린 것 같다" → 라운드마다 감옥동/데스매치를 섞고(기본 번갈아),
// 입장 인원 칸 아래에 그 라운드의 종류 버튼을 두어 눌러서 바꾸게 했다.
//
// 칸의 모양은 오늘의 스코어카드 공용 1쪽(ui/scorecard-view.js의 bandHost)과 같게 둔다: 라운드가 열, 메인 매치와 탈락 매치가 행,
// 결승은 두 행을 합친 칸. 라운드가 많으면(열이 8개 이상) 두 줄로 나눈다. 게임 이름과 사람 이름 자리는 빈칸으로 둔다.
// 결과 스코어카드는 감옥동과 데스매치를 다른 행에 두지만, 여기서는 세로 80% 안에 들어오게 한 행에 두고 칸 색(감옥동 노랑,
// 데스매치 빨강)과 글자로 나눈다(두 행으로 나누면 1366×768 화면에서 칸 글자가 잘렸다).

import { esc } from './dom.js';
import { canAdjust, canToggleKind, canSetRounds, canSetRevive, reviveSpots, KINDS, REVIVE_MIN, REVIVE_MAX } from '../core/day-plan.js';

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
 * plan: core/day-plan.js가 돌려준 말이 되는 틀(ok, entries, rounds, time 포함).
 * opts.msg: 막힌 까닭(빨강), opts.note: 함께 바뀐 것 알림(노랑). 둘 다 아래 안내 줄에 한 줄로 나온다(위쪽 설정 높이가 늘지 않게).
 * opts.actions: 참이면 "이 틀로 저장"·"대기실로" 버튼을 둔다. 시안 쪽(plan-preview.html)은 거짓: 눌러도 저장되지 않는다고 적는다.
 * 반환: 화면 전체 HTML. 버튼의 data-act: plan-rounds(d), plan-entry(r, d), plan-kind(r; 감옥동 ↔ 데스매치), plan-revive(after; 0이면 없음),
 *       plan-revive-count(d), plan-save, plan-close
 */
export function planHtml(plan, { msg = '', note = '', actions = true } = {}) {
  // 말이 안 되는 틀이 들어오면 그리다 멈추지 않고 까닭만 보인다(GPT 검수 G-1214-044102 1번. 바꾸는 함수들은 이런 틀을 돌려주지 않는다)
  if (!plan || !plan.ok || !Array.isArray(plan.entries) || !Array.isArray(plan.rounds)) {
    return `<div class="sc pl"><header class="sc-head"><span class="brand">바보 중에 젤 똑똑이</span><span class="ttl">오늘 게임 짜기</span></header>`
      + `<main class="sc-body"><p class="hint"><span class="bad">${esc((plan && plan.reason) || '틀을 그릴 수 없습니다.')}</span></p></main></div>`;
  }
  const { n, R, revive } = plan;
  const kinds = plan.kinds || [];
  const time = plan.time ? spanText(plan.time[1]) : '';
  const nP = kinds.filter((k) => k === 'prison').length, nD = kinds.filter((k) => k === 'death').length;
  const head = `<header class="sc-head"><span class="brand">바보 중에 젤 똑똑이</span><span class="ttl">오늘 게임 짜기</span>`
    + `<span class="meta">${n}명 · ${R}라운드 + 결승 · 감옥동 ${nP}번 · 데스매치 ${nD}번${revive ? ' · 패자부활전 1번' : ''}${time ? ` · 예상 ${time}` : ''}</span></header>`;

  // ----- 위쪽 설정(약 20%) -----
  // 버튼은 누른 뒤의 틀이 실제로 되는지 미리 계산해 보고, 안 되면 흐리게 둔다(GPT 검수 3번)
  const roundsCtl = `<div class="pl-ctl"><span class="pl-lbl">총 라운드</span>${btn('plan-rounds', { d: -1 }, '−', canSetRounds(plan, R - 1), '라운드 줄이기')}<b class="pl-val">${R}</b>${btn('plan-rounds', { d: 1 }, '+', canSetRounds(plan, R + 1), '라운드 늘리기')}</div>`;
  // 부활전 자리: YS "전체 게임에서 중간쯤 혹은 중간 이후에 한 번, 안 할 수도 있고" → reviveSpots(가운데 라운드 뒤 ~ 마지막 라운드 앞).
  // 계산(check·setRounds)과 같은 범위를 쓴다(GPT 검수 2번).
  const count = revive ? revive.count : REVIVE_MIN;
  const sp = reviveSpots(R);
  const spots = [`<button class="btn pl-spot ${revive ? '' : 'on'}" data-act="plan-revive" data-after="0" aria-pressed="${!revive}" ${revive && !canSetRevive(plan, null) ? 'disabled' : ''}>없음</button>`];
  if (sp) {
    for (let a = sp[0]; a <= sp[1]; a++) {
      const on = !!(revive && revive.after === a);
      const can = on || canSetRevive(plan, { after: a, count });
      spots.push(`<button class="btn pl-spot red ${on ? 'on' : ''}" data-act="plan-revive" data-after="${a}" aria-pressed="${on}" ${can ? '' : 'disabled'}>${a}·${a + 1} 사이</button>`);
    }
  }
  const reviveCtl = `<div class="pl-ctl"><span class="pl-lbl">패자부활전</span>${spots.join('')}</div>`;
  const countCtl = revive ? `<div class="pl-ctl"><span class="pl-lbl">부활</span>${btn('plan-revive-count', { d: -1 }, '−', count > REVIVE_MIN && canSetRevive(plan, { ...revive, count: count - 1 }), '부활 인원 줄이기')}<b class="pl-val">${count}명</b>${btn('plan-revive-count', { d: 1 }, '+', count < REVIVE_MAX && canSetRevive(plan, { ...revive, count: count + 1 }), '부활 인원 늘리기')}</div>` : '';
  // 입장 인원 칸: 위는 인원 ±, 아래는 그 라운드의 탈락 매치 종류(누르면 감옥동 ↔ 데스매치). 그 인원으로 다른 종류가 안 되면 흐리게.
  const kindBtn = (r) => {
    const k = kinds[r - 1];
    if (!k) return '';
    const can = canToggleKind(plan, r);
    return `<button class="btn pl-kind ${k}" data-act="plan-kind" data-r="${r}" ${can ? '' : 'disabled'} aria-label="${r}라운드 ${KINDS[k]}${can ? ', 눌러서 바꾸기' : ''}">${KINDS[k]}</button>`;
  };
  const entryCtl = plan.entries.map((x, i) => {
    const r = i + 1;
    const top = r === 1
      ? `<span class="pl-ent-n"><small>1R</small><b>${x}</b></span>`
      : `<span class="pl-ent-n"><small>${r}R</small>${btn('plan-entry', { r, d: -1 }, '−', canAdjust(plan, r, -1), `${r}라운드 인원 줄이기`)}<b>${x}</b>${btn('plan-entry', { r, d: 1 }, '+', canAdjust(plan, r, 1), `${r}라운드 인원 늘리기`)}</span>`;
    return `<span class="pl-ent${r === 1 ? ' first' : ''}">${top}${kindBtn(r)}</span>`;
  }).join('');
  const set = `<section class="pl-set${R >= 10 ? ' many' : ''}${R >= 16 ? ' most' : ''}">
    <div class="pl-row">${roundsCtl}${reviveCtl}${countCtl}</div>
    <div class="pl-row ents"><span class="pl-lbl two">입장 인원<br>탈락 매치</span><div class="pl-ents">${entryCtl}<span class="pl-ent fin"><span class="pl-ent-n"><small>결승</small><b>2</b></span><span class="pl-kind-none">　</span></span></div></div>
  </section>`;

  // ----- 아래 빈 스코어카드(약 80%) -----
  const cols = [...plan.rounds.map((r) => (r.revive ? { kind: 'revive', r } : { kind: 'round', r })), { kind: 'final' }];
  const per = cols.length > 8 ? Math.ceil(cols.length / 2) : cols.length;
  const bands = [];
  for (let i = 0; i < cols.length; i += per) bands.push(cols.slice(i, i + per));
  // 두 줄로 나눌 때 아래 줄이 짧으면 표 너비를 줄여 라운드 칸 너비를 위 줄과 맞춘다(스코어카드 S1과 같은 방법)
  const units = (b) => b.reduce((t, c) => t + (c.kind === 'revive' ? REVIVE_FR : 1), 0);
  const full = Math.max(...bands.map(units));                                  // 가장 넓은 줄을 100%로
  const card = `<main class="sc-body pl-card">${bands.map((b) => bandHtml(b, bands.length > 1, units(b) / full, R >= 16)).join('')}
    <p class="sc-legend"><span><span class="pl-blank">　</span> 빈칸은 게임을 하며 채워집니다</span><span><b class="sc-cut">바로 탈락</b> 메인 매치 꼴찌</span><span>감옥동·데스매치는 바로 탈락한 사람 빼고 아래 순위부터</span><span><b class="pl-rv-dot"></b> 패자부활전</span></p></main>`;

  // 아래 안내 줄: 막힌 까닭(빨강)이 있으면 그것만. 없으면 이번에 함께 바뀐 것(note)과 YS가 고른 종류를 인원 때문에 바꿔 둔 라운드를
  // 둘 다 한 줄에 잇는다(GPT 2차 검수 G-1214-045810 1번: 한쪽 알림이 다른 쪽 변경을 가리던 것). 둘 다 없으면 평소 안내.
  // 종류를 바꿔 둔 라운드는 실제로 무엇이 되었는지까지 말한다(GPT 3차 검수 G-1214-051229 2번: 함께 뜨는 가장 긴 안내가
  // 1366×768에서 오른쪽 글을 다음 줄로 밀어서 더 짧게). 예: "10·11라운드는 인원에 맞춰 데스매치로 바꿨습니다."
  const swappedBy = { prison: [], death: [] };
  for (const r of plan.swapped || []) if (swappedBy[kinds[r - 1]]) swappedBy[kinds[r - 1]].push(r);
  const swappedText = Object.entries(swappedBy).filter(([, rs]) => rs.length)
    .map(([k, rs]) => `${rs.join('·')}라운드는 인원에 맞춰 ${KINDS[k]}${k === 'prison' ? '으로' : '로'} 바꿨습니다.`).join(' ');
  const notes = [note && esc(note), swappedText].filter(Boolean);
  const line = msg ? `<span class="bad">${esc(msg)}</span>`
    : notes.length ? `<span class="pl-note">${notes.join(' ')}</span>`
    : '바로 떨어질 사람, 감옥동·데스매치에 갈 사람, 게임은 딜러가 정합니다. 시간은 게임 길이를 어림한 값입니다.';
  const buttons = actions
    ? '<button class="btn primary" data-act="plan-save">이 틀로 저장</button><button class="btn" data-act="plan-close">대기실로</button>'
    : '<span class="pl-trial">시안이라 눌러 봐도 저장되지 않습니다</span>';
  const foot = `<footer class="sc-foot"><span class="hint">${line}</span>${buttons}</footer>`;
  return `<div class="sc pl">${head}${set}${card}${foot}</div>`;
}

/**
 * 한 줄(band): 머리 행, 메인 매치 행, 탈락 매치 행(감옥동·데스매치를 칸 색으로 나눔). 부활전은 좁은 빨간 열, 결승은 두 행을 합친 칸.
 * tight: 16라운드 이상(부활전으로 21라운드까지). 칸이 좁고 낮아 "게임" 자리 글자를 빼고, 탈락 매치 칸은 종류 글자 대신 칸 색으로만 나눈다.
 */
function bandHtml(cols, small, fill = 1, tight = false) {
  const game = tight ? '' : '<span class="sc-g pl-blank game">게임</span>';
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
    if (col.kind === 'revive') { c.push(`<div class="pl-rv${tight ? ' tight' : ''}" style="grid-row: span 2">${tight ? `<span>탈락자</span><span>${col.r.p}명</span><span>→ ${col.r.count}명</span><span>부활</span>` : `<b>부활전</b><span>탈락자 ${col.r.p}명</span><span>→ ${col.r.count}명 부활</span>`}<span class="pl-blank">　</span></div>`); continue; }
    const r = col.r;
    // 감옥동 라운드는 메인 매치에서 아무도 안 떨어진다. 데스매치 라운드는 꼴찌 1명이 바로 떨어지고 그 위 사람들이 1:1로 간다.
    // tight(16라운드 이상)는 칸 글자 자리가 약 86px(1366×768)라 "아래 6명 → 감옥동"이 두 줄로 넘어가 칸 밖으로 밀렸다
    // (GPT 2차 검수 G-1214-045810 3번). 그래서 "아래"·"그 위"·"바로"를 빼고 짧게 쓴다. 빨간 "꼴찌 1명 탈락"의 뜻은 아래 범례
    // ("바로 탈락 = 메인 매치 꼴찌")가 알려 준다.
    const to = (m, kind) => `${tight ? '' : (kind === 'prison' || !r.d ? '아래 ' : '그 위 ')}${m}명 → <b class="pl-k ${kind}">${KINDS[kind]}</b>`;
    const safe = '<span class="pl-safe">바로 탈락 없음</span>';
    const rule = r.kind === 'prison'
      ? `${safe}<br>${to(r.m, 'prison')}`
      : `${r.d ? `<b class="sc-cut">꼴찌 ${r.d}명 ${tight ? '' : '바로 '}탈락</b>` : safe}<br>${to(r.m, 'death')}`;
    c.push(`<div>${game}<div class="pl-top"><span>①<i class="pl-blank">　</i></span><span>②<i class="pl-blank">　</i></span><span>③<i class="pl-blank">　</i></span></div>`
      + `<span class="pl-rule">${rule}</span></div>`);
  }
  c.push(`<div class="rh elim"><span><b class="pl-k prison">${KINDS.prison}</b><br><b class="pl-k death">${KINDS.death}</b></span></div>`);
  for (const col of cols) {
    if (col.kind !== 'round') continue;                                        // 결승·부활전 칸이 이 행까지 차지한다
    const r = col.r;
    const what = r.kind === 'prison' ? `${r.m}명 · ${r.e}명 탈락` : (r.m === 2 ? '1:1 · 1명 탈락' : `1:1 ${r.m / 2}판 · ${r.e}명 탈락`);
    c.push(`<div class="pl-side ${r.kind}">${game}<span class="pl-rule">${tight ? '' : `<b class="pl-k ${r.kind}">${KINDS[r.kind]}</b> `}${what}</span><div class="pl-top"><span>${tight ? '생존' : '살아남음'}<i class="pl-blank">　</i></span><span>탈락<i class="pl-blank">　</i></span></div></div>`);
  }
  return `<div class="sc-grid pl-grid${small ? ' small' : ''}${tight ? ' tight' : ''}" style="grid-template-columns:${tmpl};width:calc(6.2em + (100% - 6.2em) * ${fill.toFixed(4)})">${c.join('')}</div>`;
}
