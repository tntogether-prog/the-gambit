// 오늘 게임 짜기 화면(공용 화면): 위쪽 약 20%에 설정, 아래 약 80%에 빈 스코어카드.
//
// 2026-12-14 03:22 KST YS 말씀: "스코어카드 빈칸으로 해서 보여 줘. 지금 양식의 세로를 80% 정도로 줄이고, 위 20% 정도에
// 파라미터를 넣어. 총 라운드 수(늘리면 스코어카드가 쭉쭉 늘어남), 각 라운드에 입장하는 인원(늘리거나 줄이거나),
// 부활전(예: 5라운드와 6라운드 사이에 빨간색으로 표시, 1명이 부활할 수도 2~3명이 부활할 수도)."
// 탈락 매치 인원과 게임 구성은 딜러가 정한다(core/day-plan.js의 split). 이 파일은 그리기만 하고 계산은 day-plan.js가 한다.
// 03:41 KST 시안을 본 YS: "거의 다 데스매치로 가서 감옥동 방식을 버린 것 같다" → 라운드마다 감옥동/데스매치를 섞고(기본 번갈아),
// 입장 인원 칸 아래에 그 라운드의 종류 버튼을 두어 눌러서 바꾸게 했다.
//
// 12:42 KST YS(1차 완성 시안을 보고):
//  - "1, 2, 3 숫자 써 있는 빈칸은 필요 없을 것 같고, 나한테 중요한 건 메인 매치에서 바로 탈락이 있는지 없는지, 몇 명이 감옥동
//    가는지 혹은 데스매치로 가는지, 거기서 몇 명이 탈락하는지. 그래서 이번 라운드에 탈락이 몇 명인지." "메인 매치에 바로 탈락: 0,
//    그 아랫줄에 감옥동 6명, 데스매치 0명 이런 식으로 적어 놓으면 포맷이 통일되잖아."
//    → 메인 매치 칸은 늘 같은 세 값(바로 탈락 N명 / 감옥동 N명 · 데스매치 N명), 탈락 매치 칸은 "감옥동 N명 중 / 탈락 N명",
//      맨 아래 줄에 "라운드 탈락 N명"을 크게. 1·2·3등과 생존·탈락 이름 빈칸, "게임" 자리 글자는 뺐다.
//      칸이 좁으면 "감옥동 N명 · 데스매치 N명"이 두 줄로 나뉜다(그래도 같은 모양).
//  - "주소 끝에 숫자를 칠 수가 없다. 총 라운드 앞에 총 인원" → 위쪽 첫 칸에 총 인원 ±. "예상 시간도 눈에 띄게" → 머리 줄 오른쪽에 크게.
//  - "준결승에서 갬빗을 칩으로 바꿔 다 쓰고, 결승은 갬빗 없이 진검승부. 단판 또는 3판 2선승(판마다 다른 게임)"
//    → 마지막 라운드에 "준결승" 표시, 결승 칸에 방식, 입장 인원 줄 끝의 결승 칸 버튼으로 단판 ↔ 3판 2선승.
//    준결승은 1등만 결승 직행이고 나머지는 모두 탈락 매치에서 1명만 산다(바로 탈락 0명). 데스매치면 1:1을 이어서 하므로
//    "(1:1 연달아 n판)"으로 적는다(GPT 검수 G-1214-130447-3 1번).
//  - "초반에는 3명씩, 후반에 많이 떨어뜨리지는 마" → 4명 이상 떨어지는 라운드는 라운드 탈락 칸을 노랗게 두르고 아래 안내 줄에
//    알린다. 막지는 않는다("하드코딩이 아니고 추천이지", QUESTIONS 55-거).
//
// 칸의 모양은 오늘의 스코어카드 공용 1쪽(ui/scorecard-view.js의 bandHost)과 같게 둔다: 라운드가 열, 메인 매치와 탈락 매치가 행,
// 결승은 여러 행을 합친 칸. 라운드가 많으면(열이 8개 이상) 두 줄로 나눈다. 칸에 이름 빈칸은 두지 않는다(12:42 말씀).
// 결과 스코어카드는 감옥동과 데스매치를 다른 행에 두지만, 여기서는 세로 80% 안에 들어오게 한 행에 두고 칸 색(감옥동 노랑,
// 데스매치 빨강)과 글자로 나눈다(두 행으로 나누면 1366×768 화면에서 칸 글자가 잘렸다).

import { esc } from './dom.js';
import { canAdjust, canToggleKind, canSetRounds, canSetRevive, canSetPlayers, reviveSpots, KINDS, FINALS, REVIVE_MIN, REVIVE_MAX, MIN_PLAYERS, MAX_PLAYERS, DROP_WARN } from '../core/day-plan.js';

/** 초 → "약 2시간 5분" */
export function spanText(sec) {
  const min = Math.round(sec / 60);
  const h = Math.floor(min / 60), m = min % 60;
  return `약 ${h ? `${h}시간${m ? ` ${m}분` : ''}` : `${m}분`}`;
}

/** 부활전 열의 너비(라운드 열을 1로 볼 때) */
const REVIVE_FR = 0.6;

const btn = (act, data, label, on, aria) => `<button class="btn step" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${v}"`).join(' ')} ${on ? '' : 'disabled'} aria-label="${esc(aria)}">${label}</button>`;

/** 숫자 한 칸: 0이면 흐리게(있는지 없는지가 색으로도 보이게), 아니면 cls 색으로 굵게 */
const num = (v, cls = '') => `<b class="pl-n ${v ? cls : 'zero'}">${v}명</b>`;

/**
 * plan: core/day-plan.js가 돌려준 말이 되는 틀(ok, entries, rounds, time, final 포함).
 * opts.msg: 막힌 까닭(빨강), opts.note: 함께 바뀐 것 알림(노랑). 둘 다 아래 안내 줄에 한 줄로 나온다(위쪽 설정 높이가 늘지 않게).
 * opts.actions: 참이면 "저장하고 대기실로"·"저장하지 않고 닫기" 버튼을 둔다(공용 화면 대기실, ui/host-app.js). 닫기만 누르면 바꾼 것을
 *   버린다는 것이 버튼 글자로 보이게 했다. 시안 쪽(plan-preview.html)은 거짓: 눌러도 저장되지 않는다고 적는다.
 * opts.saving: 저장을 보내고 서버가 받아 주기를 기다리는 중이면 그 안내(노랑). 그동안 위쪽 설정은 흐리게 막고 저장 버튼은 "저장하는 중…"으로,
 *   닫기는 "닫기"(닫아도 저장은 이어짐)로 둔다(GPT 검수 G-1214-140429 A).
 * opts.locked: 공용 화면이 멈췄거나 다른 창에 넘어가 바꾸거나 저장할 수 없으면 그 까닭(빨강). 닫기만 남긴다(같은 검수 B).
 * 반환: 화면 전체 HTML. 버튼의 data-act: plan-players(d), plan-rounds(d), plan-entry(r, d), plan-kind(r; 감옥동 ↔ 데스매치),
 *       plan-revive(after; 0이면 없음), plan-revive-count(d), plan-final(단판 ↔ 3판 2선승), plan-save, plan-close
 */
export function planHtml(plan, { msg = '', note = '', actions = true, saving = '', locked = '' } = {}) {
  // 말이 안 되는 틀이 들어오면 그리다 멈추지 않고 까닭만 보인다(GPT 검수 G-1214-044102 1번. 바꾸는 함수들은 이런 틀을 돌려주지 않는다)
  if (!plan || !plan.ok || !Array.isArray(plan.entries) || !Array.isArray(plan.rounds)) {
    return `<div class="sc pl"><header class="sc-head"><span class="brand">바보 중에 젤 똑똑이</span><span class="ttl">오늘 게임 짜기</span></header>`
      + `<main class="sc-body"><p class="hint"><span class="bad">${esc((plan && plan.reason) || '틀을 그릴 수 없습니다.')}</span></p></main></div>`;
  }
  const { n, R, revive } = plan;
  const final = plan.final === 'bo3' ? 'bo3' : 'one';
  const kinds = plan.kinds || [];
  const nP = kinds.filter((k) => k === 'prison').length, nD = kinds.filter((k) => k === 'death').length;
  // 예상 시간은 머리 줄 오른쪽에 크게(YS: "예상 시간도 좀 눈에 띄게"). 어림이라는 것은 아래 안내 줄에 적는다.
  const time = plan.time ? `<span class="pl-time"><small>예상</small>${spanText(plan.time[1])}</span>` : '';
  const head = `<header class="sc-head"><span class="brand">바보 중에 젤 똑똑이</span><span class="ttl">오늘 게임 짜기</span>`
    + `<span class="meta">${n}명 · ${R}라운드 + 결승 · 감옥동 ${nP}번 · 데스매치 ${nD}번${revive ? ' · 패자부활전 1번' : ''}</span>${time}</header>`;

  // ----- 위쪽 설정(약 20%) -----
  // 버튼은 누른 뒤의 틀이 실제로 되는지 미리 계산해 보고, 안 되면 흐리게 둔다(GPT 검수 3번)
  const playersCtl = `<div class="pl-ctl"><span class="pl-lbl">총 인원</span>${btn('plan-players', { d: -1 }, '−', n > MIN_PLAYERS && canSetPlayers(plan, n - 1), '총 인원 줄이기')}<b class="pl-val">${n}</b>${btn('plan-players', { d: 1 }, '+', n < MAX_PLAYERS && canSetPlayers(plan, n + 1), '총 인원 늘리기')}</div>`;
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
  // 결승 칸: 아래 버튼으로 단판 ↔ 3판 2선승(종류 버튼과 같은 자리라 위쪽 설정 높이가 늘지 않는다)
  const finalCtl = `<span class="pl-ent fin"><span class="pl-ent-n"><small>결승</small><b>2</b></span><button class="btn pl-kind pl-fin" data-act="plan-final" aria-label="결승 ${FINALS[final]}, 눌러서 바꾸기">${FINALS[final]}</button></span>`;
  const set = `<section class="pl-set${R >= 10 ? ' many' : ''}${R >= 16 ? ' most' : ''}">
    <div class="pl-row">${playersCtl}${roundsCtl}${reviveCtl}${countCtl}</div>
    <div class="pl-row ents"><span class="pl-lbl two">입장 인원<br>탈락 매치</span><div class="pl-ents">${entryCtl}${finalCtl}</div></div>
  </section>`;

  // ----- 아래 빈 스코어카드(약 80%) -----
  const cols = [...plan.rounds.map((r) => (r.revive ? { kind: 'revive', r } : { kind: 'round', r })), { kind: 'final' }];
  const per = cols.length > 8 ? Math.ceil(cols.length / 2) : cols.length;
  const bands = [];
  for (let i = 0; i < cols.length; i += per) bands.push(cols.slice(i, i + per));
  // 두 줄로 나눌 때 아래 줄이 짧으면 표 너비를 줄여 라운드 칸 너비를 위 줄과 맞춘다(스코어카드 S1과 같은 방법)
  const units = (b) => b.reduce((t, c) => t + (c.kind === 'revive' ? REVIVE_FR : 1), 0);
  const full = Math.max(...bands.map(units));                                  // 가장 넓은 줄을 100%로
  const card = `<main class="sc-body pl-card">${bands.map((b) => bandHtml(b, { small: bands.length > 1, fill: units(b) / full, tight: R >= 16, R, final })).join('')}
    <p class="sc-legend"><span><b class="sc-cut">바로 탈락</b> 메인 매치 꼴찌</span><span>감옥동·데스매치는 바로 탈락한 사람 빼고 아래 순위부터</span><span><b class="pl-semi-dot">준결승</b> 갬빗을 칩으로 바꿔 모두 씀, 1등은 결승 직행, 나머지는 탈락 매치에서 1명만 결승</span><span><b class="pl-rv-dot"></b> 패자부활전</span></p></main>`;

  // 아래 안내 줄: 막힌 까닭(빨강)이 있으면 그것만. 없으면 이번에 함께 바뀐 것(note)과 YS가 고른 종류를 인원 때문에 바꿔 둔 라운드를
  // 둘 다 한 줄에 잇는다(GPT 2차 검수 G-1214-045810 1번: 한쪽 알림이 다른 쪽 변경을 가리던 것). 둘 다 없으면 평소 안내.
  // 종류를 바꿔 둔 라운드는 실제로 무엇이 되었는지까지 말한다(GPT 3차 검수 G-1214-051229 2번: 함께 뜨는 가장 긴 안내가
  // 1366×768에서 오른쪽 글을 다음 줄로 밀어서 더 짧게). 예: "10·11라운드는 인원에 맞춰 데스매치로 바꿨습니다."
  const swappedBy = { prison: [], death: [] };
  for (const r of plan.swapped || []) if (swappedBy[kinds[r - 1]]) swappedBy[kinds[r - 1]].push(r);
  const swappedText = Object.entries(swappedBy).filter(([, rs]) => rs.length)
    .map(([k, rs]) => `${rs.join('·')}라운드는 인원에 맞춰 ${KINDS[k]}${k === 'prison' ? '으로' : '로'} 바꿨습니다.`).join(' ');
  // 4명 이상 떨어지는 라운드(YS 12:42 "라운드마다 1~3명, 후반에 많이 떨어뜨리지 마"). 막지 않고 알리기만 한다(55-거).
  const heavy = plan.rounds.filter((r) => !r.revive && r.k > DROP_WARN).map((r) => r.no);
  const heavyText = heavy.length ? `${heavy.join('·')}라운드에서 ${DROP_WARN + 1}명 이상 떨어집니다(라운드마다 1~${DROP_WARN}명 권장).` : '';
  const notes = [note && esc(note), swappedText, heavyText].filter(Boolean);
  // 평소 안내: 감옥동·데스매치 인원과 탈락 수는 딜러의 추천일 뿐 고정이 아니다(YS 12:42 "추천이지 하드코딩이 아니야")
  const line = msg ? `<span class="bad">${esc(msg)}</span>`
    : locked ? `<span class="bad">${esc(locked)}</span>`
    : saving ? `<span class="pl-note">${esc(saving)}</span>`
    : notes.length ? `<span class="pl-note">${notes.join(' ')}</span>`
    : '감옥동·데스매치 인원과 탈락 수는 딜러의 추천이고, 고른 게임에 따라 바뀔 수 있습니다. 시간은 어림입니다.';
  const buttons = !actions ? null
    : locked ? '<button class="btn" data-act="plan-close">닫기</button>'
    : saving ? '<button class="btn" data-act="plan-close">닫기</button><button class="btn primary" disabled>저장하는 중…</button>'
    : '<button class="btn" data-act="plan-close">저장하지 않고 닫기</button><button class="btn primary" data-act="plan-save">저장하고 대기실로</button>';
  const buttonsHtml = buttons !== null ? buttons
    : '<span class="pl-trial">시안이라 눌러 봐도 저장되지 않습니다</span>';
  const foot = `<footer class="sc-foot"><span class="hint">${line}</span>${buttonsHtml}</footer>`;
  // 저장을 기다리는 중이거나 멈췄으면 위쪽 설정을 흐리게 막는다(.pl.busy). 공용 화면의 버튼 처리도 이때 닫기만 받는다.
  return `<div class="sc pl${saving || locked ? ' busy' : ''}">${head}${set}${card}${foot}</div>`;
}

/**
 * 한 줄(band): 머리 행, 메인 매치 행, 탈락 매치 행(감옥동·데스매치를 칸 색으로 나눔), 라운드 탈락 행.
 * 부활전은 좁은 빨간 열, 결승은 세 행을 합친 칸.
 * tight: 16라운드 이상(부활전으로 21라운드까지). 칸이 좁고 낮아 글자를 줄인다.
 * R: 마지막 라운드(= 준결승) 번호. final: 결승 방식('one' | 'bo3').
 */
function bandHtml(cols, { small = false, fill = 1, tight = false, R = 0, final = 'one' } = {}) {
  const tmpl = ['6.2em', ...cols.map((c) => `minmax(0, ${c.kind === 'revive' ? REVIVE_FR : 1}fr)`)].join(' ');
  const c = ['<div class="rh"></div>'];
  for (const col of cols) {
    if (col.kind === 'final') c.push('<div class="ch fin">결승<small>2명</small></div>');
    else if (col.kind === 'revive') c.push('<div class="ch pl-rv">부활전</div>');
    // 마지막 라운드 = 준결승(메인 매치에서 갬빗을 칩으로 바꿔 모두 쓰고, 1등은 결승 직행). 머리 칸에 둘째 줄로 적는다.
    // 준결승은 바로 탈락 없이 1등을 뺀 x−1명이 모두 탈락 매치에 가서 1명만 산다(core/day-plan.js split의 semi).
    else if (col.r.no === R) c.push(`<div class="ch pl-semi-h">${col.r.no}라운드<small>${col.r.x}명</small><span class="pl-semi">준결승</span></div>`);
    else c.push(`<div class="ch">${col.r.no}라운드<small>${col.r.x}명</small></div>`);
  }
  // 메인 매치: 늘 같은 세 값. 바로 탈락 N명 / 감옥동 N명 · 데스매치 N명(가지 않는 쪽은 0명으로 흐리게)
  c.push('<div class="rh main">메인 매치</div>');
  for (const col of cols) {
    if (col.kind === 'final') {
      c.push(`<div class="sc-final pl-final" style="grid-row: span 3"><span class="lbl">결승</span><span class="pl-fin-t">1:1 · 갬빗 없이</span>`
        + `<b class="pl-fin-m">${FINALS[final]}</b>${final === 'bo3' ? '<small class="pl-fin-s">판마다 다른 게임</small>' : ''}<span class="pl-q">🏆</span></div>`);
      continue;
    }
    if (col.kind === 'revive') {
      c.push(`<div class="pl-rv${tight ? ' tight' : ''}" style="grid-row: span 2">${tight ? `<span>탈락자</span><span>${col.r.p}명</span><span>→ ${col.r.count}명</span><span>부활</span>` : `<b>부활전</b><span>탈락자 ${col.r.p}명</span><span>→ ${col.r.count}명 부활</span>`}</div>`);
      continue;
    }
    const r = col.r;
    const toPrison = r.kind === 'prison' ? r.m : 0, toDeath = r.kind === 'death' ? r.m : 0;
    c.push(`<div class="pl-main">`
      + `<span class="pl-line"><span class="pl-l">바로 탈락</span>${num(r.d, 'cut')}</span>`
      + `<span class="pl-line two"><span class="pl-pair"><span class="pl-l pl-k prison">감옥동</span>${num(toPrison, 'prison')}</span>`
      + `<span class="pl-pair"><span class="pl-l pl-k death">데스매치</span>${num(toDeath, 'death')}</span></span></div>`);
  }
  // 탈락 매치: "감옥동 6명 중 / 탈락 2명". 데스매치가 여러 판이면 1:1 몇 판인지도(떨어지는 수 e만큼).
  // 보통 라운드는 따로따로 1:1(4명이면 두 쌍), 준결승은 이긴 사람끼리 이어서 하므로 "연달아"를 붙인다.
  c.push(`<div class="rh elim"><span><b class="pl-k prison">${KINDS.prison}</b><br><b class="pl-k death">${KINDS.death}</b></span></div>`);
  for (const col of cols) {
    if (col.kind !== 'round') continue;                                        // 결승·부활전 칸이 이 행까지 차지한다
    const r = col.r;
    const many = r.kind === 'death' && r.e > 1 ? ` <small>(1:1 ${r.semi ? '연달아 ' : ''}${r.e}판)</small>` : '';
    c.push(`<div class="pl-side ${r.kind}"><span class="pl-line"><span class="pl-l pl-k ${r.kind}">${KINDS[r.kind]}</span><span class="pl-of">${r.m}명 중${many}</span></span>`
      + `<span class="pl-line"><span class="pl-l">탈락</span>${num(r.e, 'out')}</span></div>`);
  }
  // 라운드 탈락: 이번 라운드에 떨어지는 사람 수(바로 탈락 + 탈락 매치). 부활전 칸은 돌아오는 수를 초록으로
  c.push('<div class="rh pl-tot-h">라운드 탈락</div>');
  for (const col of cols) {
    if (col.kind === 'final') continue;
    if (col.kind === 'revive') { c.push(`<div class="pl-tot rv"><b>+${col.r.count}명</b></div>`); continue; }
    c.push(`<div class="pl-tot${col.r.k > DROP_WARN ? ' over' : ''}"><b>${col.r.k}명</b></div>`);   // 4명 이상이면 노랗게 두름
  }
  return `<div class="sc-grid pl-grid${small ? ' small' : ''}${tight ? ' tight' : ''}" style="grid-template-columns:${tmpl};width:calc(6.2em + (100% - 6.2em) * ${fill.toFixed(4)})">${c.join('')}</div>`;
}
