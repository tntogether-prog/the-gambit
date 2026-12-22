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
// 18:11 KST YS(폰과 노트북에서 보고):
//  - "웬만하면 한 줄로" (8라운드부터 두 줄이던 것) → 열이 14개(13라운드 + 결승)까지는 한 줄. 칸 안을 세 줄로 쌓아 열을 좁혔다.
//    추천 틀은 20명도 9라운드(열 10개)라 늘 한 줄이다. 라운드를 손으로 많이 늘렸을 때만 두 줄.
//  - "맨 왼쪽 메인 매치, 감옥동 데스매치, 라운드 탈락 가로폭이 너무 길다. 메인 매치, 탈락 매치로 세로 글자" → 왼쪽 칸을 세로 글자로 좁게.
//  - "위 줄(제목·총 인원·입장 인원·탈락 매치)이 20%가 아니라 40%" → 라운드별 입장 인원 ±와 감옥동/데스매치 바꾸기를 표 안으로
//    옮겼다(각 라운드 머리 칸에 인원 ±, 탈락 매치 칸의 이름을 누르면 바뀜, 결승 칸을 누르면 단판 ↔ 3판 2선승). 위쪽 설정은 한 줄.
//  - "가로로 볼 수 있는 버튼" (폰이 저절로 안 돌아감) → 폰 세로 화면일 때 머리 줄에 "가로로 보기". 누르면 화면 전체를 90도 돌린다
//    (opts.rotated, 그리기 쪽 상태). 폰을 실제로 가로로 돌렸을 때처럼 낮은 화면에서는 머리·설정·안내를 줄여 표가 보이게(style.css 컨테이너 조건).
//
// 칸의 모양은 오늘의 스코어카드 공용 1쪽(ui/scorecard-view.js의 bandHost)과 같게 둔다: 라운드가 열, 메인 매치와 탈락 매치가 행,
// 결승은 여러 행을 합친 칸. 라운드가 아주 많으면(열이 14개 넘으면) 두 줄로 나눈다. 칸에 이름 빈칸은 두지 않는다(12:42 말씀).
// 결과 스코어카드는 감옥동과 데스매치를 다른 행에 두지만, 여기서는 세로 80% 안에 들어오게 한 행에 두고 칸 색(감옥동 노랑,
// 데스매치 빨강)과 글자로 나눈다(두 행으로 나누면 1366×768 화면에서 칸 글자가 잘렸다).

import { esc } from './dom.js';
import { canAdjust, canToggleKind, canSetRounds, canSetRevive, canSetPlayers, reviveSpotsFor, KINDS, FINALS, REVIVE_MIN, REVIVE_MAX, MIN_PLAYERS, MAX_PLAYERS, DROP_WARN, PREPARATION_SECONDS, BREAK_SECONDS } from '../core/day-plan.js';

/** 초 → "약 2시간 5분" */
export function spanText(sec) {
  const min = Math.round(sec / 60);
  const h = Math.floor(min / 60), m = min % 60;
  return `약 ${h ? `${h}시간${m ? ` ${m}분` : ''}` : `${m}분`}`;
}

/** 부활전 열의 너비(라운드 열을 1로 볼 때) */
const REVIVE_FR = 0.72;   // 0.6이던 것을 칸을 세 줄로 쌓은 뒤 "탈락자 9명"이 들어가게 넓힘(YS 18:11 고침)
/** 한 줄에 놓는 열의 수 한도(라운드·부활전·결승 열). 넘으면 두 줄로 나눈다(YS 18:11 "웬만하면 한 줄로"). */
const ONE_ROW_MAX = 14;
/** 왼쪽 머리 칸 너비(세로 글자). 줄 너비 계산에도 쓴다. */
const HEAD_W = '2.3em';

const btn = (act, data, label, on, aria) => `<button class="btn step" data-act="${act}" ${Object.entries(data).map(([k, v]) => `data-${k}="${v}"`).join(' ')} ${on ? '' : 'disabled'} aria-label="${esc(aria)}">${label}</button>`;

/**
 * 긴 이름과 짧은 이름을 함께 넣고, 좁은 화면(폰 세로)에서는 짧은 쪽만 보인다(style.css .pl-lg/.pl-sh).
 * 예: "1라운드" / "1R", "바로 탈락" / "바로", "데스매치" / "데스".
 */
const two = (long, short) => `<span class="pl-lg">${long}</span><span class="pl-sh">${short}</span>`;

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
 * opts.rotated: 참이면 화면 전체를 90도 돌려 가로로 보인다(폰 세로 화면의 "가로로 보기", YS 18:11). 버튼은 폰 세로 화면에서만 보인다(style.css).
 * 반환: 화면 전체 HTML. 버튼의 data-act: plan-players(d), plan-rounds(d), plan-entry(r, d; 표의 라운드 머리 칸),
 *       plan-kind(r; 표의 탈락 매치 칸, 감옥동 ↔ 데스매치), plan-revive(after; 0이면 없음), plan-revive-count(d),
 *       plan-final(표의 결승 칸, 단판 ↔ 3판 2선승), plan-rotate(가로로 보기 ↔ 세로로 보기), plan-save, plan-close
 */
export function planHtml(plan, { msg = '', note = '', actions = true, saving = '', locked = '', rotated = false } = {}) {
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
  const time = plan.time ? `<span class="pl-time"><small>보통 어림(임시)</small>${spanText(plan.time[1])}</span>` : '';
  // "가로로 보기"는 폰 세로 화면에서만 보인다(style.css .pl-rot). 돌린 뒤에는 "세로로 보기"로 되돌린다.
  const rot = `<button class="btn pl-rot" data-act="plan-rotate" aria-pressed="${rotated}">${rotated ? '세로로 보기' : '가로로 보기'}</button>`;
  const head = `<header class="sc-head"><span class="brand">바보 중에 젤 똑똑이</span><span class="ttl">오늘 게임 짜기</span>`
    + `<span class="meta">${n}명 · ${R}라운드 + 결승 · 감옥동 ${nP}번 · 데스매치 ${nD}번${revive ? ' · 패자부활전 1번' : ''}</span>${time}${rot}</header>`;

  // ----- 위쪽 설정(약 20%) -----
  // 버튼은 누른 뒤의 틀이 실제로 되는지 미리 계산해 보고, 안 되면 흐리게 둔다(GPT 검수 3번)
  const playersCtl = `<div class="pl-ctl"><span class="pl-lbl">총 인원</span>${btn('plan-players', { d: -1 }, '−', n > MIN_PLAYERS && canSetPlayers(plan, n - 1), '총 인원 줄이기')}<b class="pl-val">${n}</b>${btn('plan-players', { d: 1 }, '+', n < MAX_PLAYERS && canSetPlayers(plan, n + 1), '총 인원 늘리기')}</div>`;
  const roundsCtl = `<div class="pl-ctl"><span class="pl-lbl">총 라운드</span>${btn('plan-rounds', { d: -1 }, '−', canSetRounds(plan, R - 1), '라운드 줄이기')}<b class="pl-val">${R}</b>${btn('plan-rounds', { d: 1 }, '+', canSetRounds(plan, R + 1), '라운드 늘리기')}</div>`;
  // 부활전 자리: YS "전체 게임에서 중간쯤 혹은 중간 이후에 한 번, 안 할 수도 있고" → reviveSpots(가운데 라운드 뒤 ~ 마지막 라운드 앞).
  // 계산(check·setRounds)과 같은 범위를 쓴다(GPT 검수 2번).
  // 자리 버튼은 넣은 뒤 실제로 쓰일 라운드 수의 자리로 보여 준다(ChatGPT 2차 검수 G-1218-095810 2). 추천을 따르는 중에 부활전을
  // 처음 넣으면 라운드 수가 늘 수 있어서(17명 7 → 8), 지금 7라운드의 "3·4 사이"를 보여 주면 누른 자리와 들어간 자리가 달랐다.
  const count = revive ? revive.count : REVIVE_MIN;
  const sp = reviveSpotsFor(plan, count);
  const spots = [`<button class="btn pl-spot ${revive ? '' : 'on'}" data-act="plan-revive" data-after="0" aria-pressed="${!revive}" ${revive && !canSetRevive(plan, null) ? 'disabled' : ''}>없음</button>`];
  if (sp) {
    for (let a = sp[0]; a <= sp[1]; a++) {
      // 17명 6라운드의 새 선택만 제한한다. 이미 저장한 다른 자리는 그대로 표시한다.
      if (n === 17 && R === 6 && a !== 3 && revive?.after !== a) continue;
      const on = !!(revive && revive.after === a);
      const can = on || canSetRevive(plan, { after: a, count });
      spots.push(`<button class="btn pl-spot red ${on ? 'on' : ''}" data-act="plan-revive" data-after="${a}" aria-pressed="${on}" ${can ? '' : 'disabled'}>${a}·${a + 1} 사이</button>`);
    }
  }
  const reviveCtl = `<div class="pl-ctl"><span class="pl-lbl">패자부활전</span>${spots.join('')}</div>`;
  const countCtl = revive ? `<div class="pl-ctl"><span class="pl-lbl">부활</span>${btn('plan-revive-count', { d: -1 }, '−', count > REVIVE_MIN && canSetRevive(plan, { ...revive, count: count - 1 }), '부활 인원 줄이기')}<b class="pl-val">${count}명</b>${btn('plan-revive-count', { d: 1 }, '+', count < REVIVE_MAX && canSetRevive(plan, { ...revive, count: count + 1 }), '부활 인원 늘리기')}</div>` : '';
  // 라운드별 입장 인원 ±와 감옥동/데스매치 바꾸기, 결승 방식은 표 안에 둔다(YS 18:11 "위 줄이 40%" → 위쪽 설정은 한 줄).
  const set = `<section class="pl-set"><div class="pl-row">${playersCtl}${roundsCtl}${reviveCtl}${countCtl}</div></section>`;

  // ----- 아래 빈 스코어카드(약 80%) -----
  const cols = [...plan.rounds.map((r) => (r.revive ? { kind: 'revive', r } : { kind: 'round', r })), { kind: 'final' }];
  const per = cols.length > ONE_ROW_MAX ? Math.ceil(cols.length / 2) : cols.length;
  const bands = [];
  for (let i = 0; i < cols.length; i += per) bands.push(cols.slice(i, i + per));
  // 두 줄로 나눌 때 아래 줄이 짧으면 표 너비를 줄여 라운드 칸 너비를 위 줄과 맞춘다(스코어카드 S1과 같은 방법)
  const units = (b) => b.reduce((t, c) => t + (c.kind === 'revive' ? REVIVE_FR : 1), 0);
  const full = Math.max(...bands.map(units));                                  // 가장 넓은 줄을 100%로
  const card = `<main class="sc-body pl-card">${bands.map((b) => bandHtml(b, { plan, small: bands.length > 1, fill: units(b) / full, tight: R >= 16 || cols.length > 10, R, final })).join('')}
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
  const semi = plan.rounds.find(r => r.semi);
  const conflict = semi && (semi.x < 3 || semi.x > 5)
    ? `준결승 ${semi.x}명으로는 힛스테이(3~5명)를 진행할 수 없어요. 인원이나 라운드를 조정하세요.` : '';
  const notes = [conflict, note && esc(note), swappedText, heavyText].filter(Boolean);
  // 평소 안내: 감옥동·데스매치 인원과 탈락 수는 딜러의 추천일 뿐 고정이 아니다(YS 12:42 "추천이지 하드코딩이 아니야")
  const line = msg ? `<span class="bad">${esc(msg)}</span>`
    : locked ? `<span class="bad">${esc(locked)}</span>`
    : saving ? `<span class="pl-note">${esc(saving)}</span>`
    : notes.length ? `<span class="pl-note">${notes.join(' ')}</span>`
    : `빠르면 ${spanText(plan.time[0])}, 길게 잡으면 ${spanText(plan.time[2])}`;
  const buttons = !actions ? null
    : locked ? '<button class="btn" data-act="plan-close">닫기</button>'
    : saving ? '<button class="btn" data-act="plan-close">닫기</button><button class="btn primary" disabled>저장하는 중…</button>'
    : '<button class="btn" data-act="plan-close">저장하지 않고 닫기</button><button class="btn primary" data-act="plan-save">저장하고 대기실로</button>';
  const buttonsHtml = buttons !== null ? buttons
    : '<span class="pl-trial">시안이라 눌러 봐도 저장되지 않습니다</span>';
  const foot = `<footer class="sc-foot"><span class="hint pl-prep">설명 뒤 준비 최대 ${PREPARATION_SECONDS / 60}분${R > 1 ? " · 중간 휴식 1회 최대 " + BREAK_SECONDS / 60 + "분" : ""} · 모두 준비하면 바로 이어 가요 · 실제로는 더 걸릴 수 있음</span><span class="hint">${line}</span>${buttonsHtml}</footer>`;
  // 저장을 기다리는 중이거나 멈췄으면 위쪽 설정을 흐리게 막는다(.pl.busy). 공용 화면의 버튼 처리도 이때 닫기만 받는다.
  return `<div class="sc pl${saving || locked ? ' busy' : ''}${rotated ? ' rot' : ''}">${head}${set}${card}${foot}</div>`;
}

/**
 * 한 줄(band): 머리 행(라운드 이름·입장 인원 ±), 메인 매치 행, 탈락 매치 행(감옥동·데스매치를 칸 색으로 나누고 이름을 누르면 바뀜),
 * 라운드 탈락 행. 부활전은 좁은 빨간 열, 결승은 세 행을 합친 칸(누르면 단판 ↔ 3판 2선승).
 * plan: 버튼을 눌러도 되는지 미리 계산하는 데 쓴다(canAdjust·canToggleKind).
 * tight: 열이 많아(10라운드 넘게 또는 16라운드 이상) 칸이 좁다. 글자를 줄인다.
 * R: 마지막 라운드(= 준결승) 번호. final: 결승 방식('one' | 'bo3').
 */
function bandHtml(cols, { plan, small = false, fill = 1, tight = false, R = 0, final = 'one' } = {}) {
  // 부활전 열 너비는 CSS 변수 --pl-rvw로 둔다: 평소 REVIVE_FR(좁게), 폰 세로처럼 열이 아주 좁을 때는 style.css가 1fr로 넓힌다.
  const tmpl = [HEAD_W, ...cols.map((c) => (c.kind === 'revive' ? `minmax(0, var(--pl-rvw, ${REVIVE_FR}fr))` : 'minmax(0, 1fr)'))].join(' ');
  const c = ['<div class="rh pl-corner"></div>'];
  for (const col of cols) {
    if (col.kind === 'final') { c.push('<div class="ch fin"><span class="pl-ch-t">결승</span><span class="pl-ch-n"><b>2명</b></span></div>'); continue; }
    if (col.kind === 'revive') { c.push(`<div class="ch pl-rv">${two('부활전', '부활')}</div>`); continue; }   // 좁은 폰에서는 "부활"(G-1214-191727 뒤 칸 넘침 재기)
    const r = col.r;
    // 마지막 라운드 = 준결승(메인 매치에서 갬빗을 칩으로 바꿔 모두 쓰고, 1등은 결승 직행). 이름 아래 파란 글자로.
    // 준결승은 바로 탈락 없이 1등을 뺀 x−1명이 모두 탈락 매치에 가서 1명만 산다(core/day-plan.js split의 semi).
    const semi = r.no === R ? '<span class="pl-semi">준결승</span>' : '';
    // 입장 인원: 1라운드는 총 인원 그대로(위쪽 총 인원 ±로 바꿈), 2라운드부터 ±. 누른 뒤의 틀이 안 되면 흐리게.
    // 열이 아주 많으면(tight) "명"을 떼어 숫자만 보인다(style.css .pl-grid.tight .pl-ch-n).
    const x = `<b>${two(`${r.x}명`, `${r.x}`)}</b>`;
    const ent = r.no === 1 ? x
      : `${btn('plan-entry', { r: r.no, d: -1 }, '−', canAdjust(plan, r.no, -1), `${r.no}라운드 인원 줄이기`)}${x}${btn('plan-entry', { r: r.no, d: 1 }, '+', canAdjust(plan, r.no, 1), `${r.no}라운드 인원 늘리기`)}`;
    c.push(`<div class="ch${semi ? ' pl-semi-h' : ''}"><span class="pl-ch-t">${two(`${r.no}라운드`, `${r.no}R`)}</span>${semi}<span class="pl-ch-n">${ent}</span></div>`);
  }
  // 메인 매치: 늘 같은 세 값을 세 줄로. 바로 탈락 N명 / 감옥동 N명 / 데스매치 N명(가지 않는 쪽은 0명으로 흐리게).
  // 예전에는 감옥동·데스매치를 한 줄에 두어 칸이 넓어야 했다(YS 18:11 "한 줄로" → 세 줄로 쌓아 열을 좁힘).
  c.push(`<div class="rh main"><span class="pl-vert">${two('메인 매치', '메인')}</span></div>`);
  for (const col of cols) {
    if (col.kind === 'final') {
      c.push(`<div class="sc-final pl-final" style="grid-row: span 3"><span class="pl-fin-t">1:1 · 갬빗 없이</span>`
        + `<button class="btn pl-fin-btn" data-act="plan-final" aria-label="결승 ${FINALS[final]}, 눌러서 바꾸기">${FINALS[final]}</button>`
        + `${final === 'bo3' ? '<small class="pl-fin-s">판마다 다른 게임</small>' : ''}<span class="pl-q">🏆</span></div>`);
      continue;
    }
    if (col.kind === 'revive') {
      c.push(`<div class="pl-rv${tight ? ' tight' : ''}" style="grid-row: span 2">${tight ? `<span>탈락자</span><span>${col.r.p}명</span><span>→ ${col.r.count}명</span><span>부활</span>` : `<b>${two('부활전', '부활')}</b><span>탈락자</span><span>${col.r.p}명</span><span>→ ${col.r.count}명</span><span>부활</span>`}</div>`);
      continue;
    }
    const r = col.r;
    const toPrison = r.kind === 'prison' ? r.m : 0, toDeath = r.kind === 'death' ? r.m : 0;
    c.push(`<div class="pl-main">`
      + `<span class="pl-line"><span class="pl-l">${two('바로 탈락', '바로')}</span>${num(r.d, 'cut')}</span>`
      + `<span class="pl-line"><span class="pl-l pl-k prison">${two('감옥동', '감옥')}</span>${num(toPrison, 'prison')}</span>`
      + `<span class="pl-line"><span class="pl-l pl-k death">${two('데스매치', '데스')}</span>${num(toDeath, 'death')}</span></div>`);
  }
  // 탈락 매치: "감옥동 6명 중 / 탈락 2명". 감옥동·데스매치 이름은 버튼이라 누르면 바뀐다(그 인원으로 다른 종류가 안 되면 흐리게).
  // 데스매치가 여러 판이면 1:1 몇 판인지도(떨어지는 수 e만큼). 준결승은 이긴 사람끼리 이어서 하므로 "연달아"를 붙인다.
  c.push(`<div class="rh elim"><span class="pl-vert">${two('탈락 매치', '탈락')}</span></div>`);
  for (const col of cols) {
    if (col.kind !== 'round') continue;                                        // 결승·부활전 칸이 이 행까지 차지한다
    const r = col.r;
    const can = canToggleKind(plan, r.no);
    const kind = `<button class="btn pl-kind ${r.kind}" data-act="plan-kind" data-r="${r.no}" ${can ? '' : 'disabled'} aria-label="${r.no}라운드 ${KINDS[r.kind]}${can ? ', 눌러서 바꾸기' : ''}">${two(KINDS[r.kind], r.kind === 'prison' ? '감옥' : '데스')}</button>`;
    // 좁은 화면에서는 "×2"처럼 짧게(폰 세로에서 칸을 넘던 것)
    const many = r.kind === 'death' && r.e > 1 ? `<small class="pl-many">${two(`1:1 ${r.semi ? '연달아 ' : ''}${r.e}판`, `1:1×${r.e}`)}</small>` : '';
    c.push(`<div class="pl-side ${r.kind}">${kind}<span class="pl-line"><span class="pl-of">${r.m}명<span class="pl-of-s"> 중</span></span>${many}</span>`
      + `<span class="pl-line"><span class="pl-l">탈락</span>${num(r.e, 'out')}</span></div>`);
  }
  // 라운드 탈락: 이번 라운드에 떨어지는 사람 수(바로 탈락 + 탈락 매치). 부활전 칸은 돌아오는 수를 초록으로
  c.push('<div class="rh pl-tot-h"><span>라운드<br>탈락</span></div>');
  for (const col of cols) {
    if (col.kind === 'final') continue;
    if (col.kind === 'revive') { c.push(`<div class="pl-tot rv"><b>+${col.r.count}명</b></div>`); continue; }
    const r = col.r;
    // 탈락 인원을 하나 늘리면 다음 라운드 입장이 하나 줄어든다. 준결승의 결승 진출은 항상 두 명이다.
    const drop = d => r.semi ? '' : btn('plan-drop', { r: r.no, d }, d > 0 ? '+' : '−',
      canAdjust(plan, r.no + 1, -d), `${r.no}라운드 탈락 인원 ${d > 0 ? '늘리기' : '줄이기'}`);
    c.push(`<div class="pl-tot${r.k > DROP_WARN ? ' over' : ''}"><span class="pl-ch-n">${drop(-1)}<b>${r.k}명</b>${drop(1)}</span></div>`);
  }
  // --pl-u: 이 줄의 열 너비 합(라운드 열 = 1). 폰 세로처럼 좁은 화면에서 열이 너무 좁아지지 않게 최소 너비를 잡는 데 쓴다(style.css).
  const u = cols.reduce((s, col) => s + (col.kind === 'revive' ? REVIVE_FR : 1), 0);
  return `<div class="sc-grid pl-grid${small ? ' small' : ''}${tight ? ' tight' : ''}" style="grid-template-columns:${tmpl};width:calc(${HEAD_W} + (100% - ${HEAD_W}) * ${fill.toFixed(4)});--pl-u:${u.toFixed(2)}">${c.join('')}</div>`;
}
