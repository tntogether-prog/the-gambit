// 오늘의 스코어카드 화면. 공용 화면(ui/host-app.js)과 폰(ui/play-app.js)이 같이 쓴다.
// 계산은 core/scorecard.js의 computeScorecard()가 하고, 여기서는 그 결과를 HTML 글자로 그리기만 한다(상태를 바꾸지 않는다).
//
// 세 쪽(QUESTIONS 48)
//   1 라운드별: 라운드마다 메인 매치 1·2·3위, 감옥동·데스매치에 간 사람과 살아남은 사람. 결승은 따로 크게.
//   2 특별상:   우승·준우승과 기록으로 주는 상(core/scorecard.js의 awards).
//   3 사람별:   사람마다 한 줄, 라운드마다 한 칸(골프 스코어카드처럼).
// 공용 화면은 가로로 넓게(라운드가 열을 이루는 표), 폰은 세로로(라운드마다 카드 한 장) 그린다.
// 쪽을 넘기는 버튼은 data-act="sc-page"(data-p = 0·1·2), 닫는 버튼은 data-act="sc-close"다. 누르면 무엇을 할지는 각 화면이 정한다.
// 폰에만 있는 버튼: 글자 크기 data-act="sc-zoom"(data-d = -1·1), 사람별 표를 가로로 크게 보기 data-act="sc-wide"와 닫기 "sc-wide-close".
//
// 12월 13일 사용자 의견으로 고친 것(QUESTIONS 48-타)
//   - 1쪽 공용 화면: 같은 숫자가 여러 번 나오지 않게 했다. 인원은 라운드 머리에만 쓰고(게임 이름 옆 인원, 맨 아래 "남은 사람" 줄을 뺌),
//     통과/미통과로 끝나는 게임은 "N명 통과" 한 줄만 쓴다(미통과한 사람은 아래 감옥동 칸에 이름이 나온다). 아무 게임도 없는 줄(감옥동·데스매치)은 뺀다.
//     결승 칸은 트로피와 큰 이름으로 눈에 띄게.
//   - 2쪽 공용 화면: 우승을 가운데 가장 크게, 준우승은 그 아래 작게, 나머지 특별상은 그 아래 칸들로. (폰 2쪽은 좋다고 하셔서 그대로)
//   - 3쪽: "미통과" 대신 어디에 갔는지(감옥동·데스매치)를 쓴다.
//   - 폰: 1쪽 위에 1·2·3위를 크게(시상대), 메인·감옥동·데스매치 줄을 색 띠로 구분, 글자 크기 버튼(아래 줄), 사람별 표를 가로로 크게 보기.

import { esc } from './dom.js';
import { soleWinner } from '../core/scorecard.js';

const PAGES = ['라운드별', '특별상', '사람별'];
const HINTS = ['라운드마다 누가 이기고 누가 살아남았는지', '오늘 기록으로 드리는 특별상', '사람마다 라운드별 성적'];

/** 1·2·3위 동그라미 */
const medal = (r) => `<i class="sc-m m${r}">${r}</i>`;
/** 순위가 있는 줄을 순위 순서로 */
const rankedOf = (g) => g.ranks.filter((x) => x.r != null).sort((a, b) => a.r - b.r);
/** 1위인 사람들(없으면 빈 목록. 예: 무승부로 끝난 게임) */
// 결승의 이긴 사람은 단독 1위일 때만(공동 1위 = 무승부. ChatGPT 검수 C4). 계산과 같은 함수를 쓴다.
const winnersOf = (g) => { const w = soleWinner(g); return w ? [w] : []; };

/** 시각 → "12월 12일" (보는 기기의 시간대로) */
function dayText(at) {
  const d = new Date(at);
  return `${d.getMonth() + 1}월 ${d.getDate()}일`;
}
/** 분 → "2시간 5분" / "45분" */
function spanText(min) {
  const h = Math.floor(min / 60), m = min % 60;
  return h ? `${h}시간${m ? ` ${m}분` : ''}` : `${m}분`;
}

/**
 * 스코어카드 한 화면 전체.
 *   sc: computeScorecard() 결과, card: 그 재료(cardOf() 결과. 날짜·인원에 쓴다)
 *   opt.phone: 폰이면 true, opt.page: 0·1·2, opt.me: 폰 주인의 uid(사람별 쪽에서 자기 줄을 표시)
 *   opt.close: 닫는 버튼 글자(공용 화면 "대기실로", 폰 "대기실 화면으로")
 */
/** 폰의 글자 크기 단계(배율). 가운데(1)가 기본이고, 폰의 "가−·가+"로 한 단계씩 바꾼다. 몇 번째인지는 폰 화면(play-app.js)이 기억한다. */
export const ZOOMS = [0.8, 0.9, 1, 1.12, 1.25];
export const ZOOM_DEFAULT = 2;

export function scorecardHtml(sc, card, { phone = false, page = 0, me = null, close = '대기실로', zoom = ZOOM_DEFAULT, wide = false } = {}) {
  const nm = (id) => esc(sc.nameOf(id));
  const ctx = { sc, nm, phone, me };
  const head = headHtml(ctx, card, page);
  const body = page === 1 ? awardsHtml(ctx) : page === 2 ? peopleHtml(ctx) : phone ? roundsPhone(ctx) : roundsHost(ctx);
  const tabs = PAGES.map((t, i) => `<button class="btn ${i === page ? 'primary' : ''}" data-act="sc-page" data-p="${i}" aria-pressed="${i === page}">${i + 1} ${t}</button>`).join('');
  if (phone) {
    // 글자 크기 버튼과 닫기 버튼은 맨 아래 한 줄에 모은다(스크린샷에서 잘라 내기 쉬운 자리). 표를 가로로 보는 동안에는 그 화면이 전부를 덮는다.
    const z = Math.min(Math.max(Number.isInteger(zoom) ? zoom : ZOOM_DEFAULT, 0), ZOOMS.length - 1);
    const zoomBtns = `<span class="sc-zoom" aria-label="글자 크기"><button class="btn" data-act="sc-zoom" data-d="-1" ${z === 0 ? 'disabled' : ''} aria-label="글자 작게">가−</button><button class="btn" data-act="sc-zoom" data-d="1" ${z === ZOOMS.length - 1 ? 'disabled' : ''} aria-label="글자 크게">가+</button></span>`;
    return `<div class="sc" style="--scz:${ZOOMS[z]}"><div class="sc-tabs" role="tablist">${tabs}</div>${head}<main class="sc-body">${body}</main>
      <footer class="sc-foot">${zoomBtns}<button class="btn wide" data-act="sc-close">${esc(close)}</button></footer>${page === 2 && wide ? wideHtml(ctx, card) : ''}</div>`;
  }
  return `<div class="sc">${head}<main class="sc-body">${body}</main>
    <footer class="sc-foot"><span class="hint">${HINTS[page]}</span>${tabs}${close === '대기실로' ? '<a href="?new=1" class="btn small">새 방 만들기</a>' : ''}<button class="btn" data-act="sc-close">${esc(close)}</button></footer></div>`;
}

/**
 * 머리: 앱 이름, "오늘의 스코어카드", 날짜·인원·게임 수·걸린 시간, 그리고 시상대.
 *   - 공용 화면 2쪽(특별상)은 본문에 우승·준우승을 크게 쓰므로 머리의 시상대를 뺀다(같은 내용이 두 번 나오지 않게).
 *   - 폰 1쪽은 시상대를 머리 아래에 크게(sc-podium) 그린다. 폰 2·3쪽은 머리 안에 한 줄로 작게.
 */
function headHtml(ctx, card, page) {
  const { sc, phone } = ctx;
  const count = Object.keys(card.names).length;
  const meta = `${dayText(card.at)} · ${count}명 · 게임 ${sc.games}개${sc.minutes ? ` · ${spanText(sc.minutes)}` : ''}`;
  const state = sc.champ ? '' : `<span class="tag quiet">아직 진행 중 · 생존 ${card.alive.length}명</span>`;
  const line = !phone && page === 1 ? '' : phone && page === 0 ? '' : podiumHtml(ctx);
  const big = phone && page === 0 ? podiumBig(ctx) : '';
  return `<header class="sc-head"><span class="brand">바보 중에 젤 똑똑이</span><span class="ttl">오늘의 스코어카드</span><span class="meta">${meta}</span>${state}${line}</header>${big}`;
}

/** 최종 p위인 사람들(같은 순위는 함께) */
const placeIds = (sc, p) => sc.people.filter((s) => s.place === p).map((s) => s.id);

/** 폰 1쪽의 큰 시상대: 가운데 우승(가장 크게), 왼쪽 준우승, 오른쪽 3위. 아직 우승자가 없으면 그리지 않는다. */
function podiumBig({ sc, nm }) {
  if (!sc.champ) return '';
  const words = ['', '우승', '준우승', '3위'];
  const step = (p) => { const ids = placeIds(sc, p); return `<div class="st p${p}">${ids.length ? `${medal(p)}<span class="n">${namesShort(ids, nm, 2)}</span><span class="w">${words[p]}</span>` : ''}</div>`; };
  return `<div class="sc-podium">${step(2)}${step(1)}${step(3)}</div>`;
}

/** 머리의 시상대: 최종 1·2·3위(같은 순위는 함께). 아직 우승자가 없으면 그리지 않는다. */
function podiumHtml({ sc, nm }) {
  if (!sc.champ) return '';
  const at = (p) => sc.people.filter((s) => s.place === p).map((s) => s.id);
  const words = ['', '우승', '준우승', '3위'];
  const parts = [1, 2, 3].map((p) => { const ids = at(p); return ids.length ? `<span>${medal(p)}${namesShort(ids, nm, 3)} <small>${words[p]}</small></span>` : ''; });
  return `<div class="sc-pod">${parts.join('')}</div>`;
}

/** 이름 목록. 많으면 앞의 max명만 쓰고 "외 N명"을 붙인다(칸이 넘치지 않게). */
function namesShort(ids, nm, max = 4) {
  const shown = ids.slice(0, max).map(nm).join(', ');
  return ids.length > max ? `${shown} <small>외 ${ids.length - max}명</small>` : shown;
}

/** 게임에 나온 사람들을 순위 순서로, 살아남은 사람은 ✓, 탈락한 사람은 줄을 그어 쓴다(감옥동·데스매치 칸). */
function liveDead(g, nm) {
  const order = [...rankedOf(g).flatMap((x) => x.ids), ...g.ranks.filter((x) => x.r == null).flatMap((x) => x.ids)];
  const rest = g.players.filter((id) => !order.includes(id));             // 순위표에 없는 참가자(기권 등)도 빠뜨리지 않는다
  // 부활전(role 'revive')은 거꾸로: 되살아난 사람(rv)이 살아남은 쪽, 못 돌아온 사람은 탈락 그대로(줄 그음)
  const dead = (id) => (g.role === 'revive' ? !(g.rv || []).includes(id) : g.out.includes(id));
  return `<span class="sc-names">${[...order, ...rest].filter((id) => g.players.includes(id)).map((id) => `<span class="${dead(id) ? 'dead' : 'live'}">${nm(id)}</span>`).join(' ')}</span>`;
}

/**
 * 메인 매치 칸의 내용: 1·2·3위, (통과/미통과로 끝나는 게임이면) "N명 통과", 메인 매치에서 바로 탈락한 사람.
 * 미통과 수는 쓰지 않는다: 미통과한 사람은 같은 라운드의 감옥동 칸에 이름이 나와서, 숫자까지 쓰면 같은 정보가 두 번이 된다(12월 13일 의견).
 */
function mainParts(g, nm) {
  const ranked = rankedOf(g);
  const passFail = g.ranks.some((x) => x.r == null);
  const top = ranked.filter((x) => x.r <= 3).map((x) => `<span>${medal(x.r)}${namesShort(x.ids, nm, 2)}</span>`).join('');
  const pass = passFail ? `${ranked.reduce((a, x) => a + x.ids.length, 0)}명 통과` : '';
  const out = g.out.length ? `<span class="sc-names">${g.out.map((id) => `<span class="dead">${nm(id)}</span>`).join(' ')}</span>` : '';
  return { top, pass, out };
}

/** 공용 화면에서 손으로 고친 것(탈락 처리·되살림)을 한 줄로 */
function manualText(r, nm) {
  if (!r.manual.length) return '';
  // 같은 사람을 여러 번 고쳤으면(탈락 → 되살림 → 탈락) 이름은 한 번만 쓴다
  const outs = [...new Set(r.manual.filter((m) => m.k === 'out').map((m) => m.uid))].map(nm);
  const ins = [...new Set(r.manual.filter((m) => m.k === 'in').map((m) => m.uid))].map(nm);
  return [outs.length ? `직접 탈락 ${outs.join(', ')}` : '', ins.length ? `되살림 ${ins.join(', ')}` : ''].filter(Boolean).join(' · ');
}

// ----- 1쪽: 라운드별 -----

/** 공용 화면: 라운드가 열, 메인 매치·감옥동·데스매치가 행인 표. 라운드가 7개를 넘으면 두 줄로 나눠 한 화면에 들어오게 한다. */
function roundsHost(ctx) {
  const all = ctx.sc.rounds;
  const per = all.length > 7 ? Math.ceil(all.length / 2) : Math.max(all.length, 1);
  const bands = [];
  for (let i = 0; i < all.length; i += per) bands.push(all.slice(i, i + per));
  return bands.map((b) => bandHost(ctx, b, per, bands.length > 1)).join('') + legendRounds();
}

/** 결승의 승자 칸(공용 화면 1쪽): 게임 이름("결승"은 열 머리에 있으니 다시 쓰지 않음), "누구 vs 누구"(이긴 쪽을 밝게), 트로피와 우승자 이름을 크게 */
/**
 * 결승 칸. 트로피와 "우승"은 이 결승이 저녁의 우승을 정한 결승(sc.finalNo, 마지막 라운드의 결승이고 그 단독 1위가 우승자)일 때만 쓴다(C4, C4b).
 *  - 결승에서 이겼지만 우승을 정한 결승이 아닌 경우(그 뒤 되살려 저녁이 이어짐. 같은 사람이 다음 결승도 이겼어도): 이름에 "승리"만.
 *  - 공동 1위(무승부)거나 1위가 없으면: "무승부".
 */
function finalCell(g, nm, span, decisive, manLine = '') {
  const w = winnersOf(g);
  const vs = g.players.map((id) => `<b class="${w.includes(id) ? 'won' : ''}">${nm(id)}</b>`).join('<i>vs</i>');
  const tail = !w.length ? '<span class="lbl">무승부</span>'
    : decisive ? `<span class="trophy" aria-hidden="true">🏆</span><span class="win">${nm(w[0])}</span><span class="lbl">우승</span>`
      : `<span class="lbl">${nm(w[0])} 승리</span>`;
  return `<div class="sc-final" style="grid-row: span ${span}"><span class="lbl">${esc(g.name)}</span><span class="vs">${vs}</span>${tail}${manLine}</div>`;
}

function bandHost({ sc, nm }, rs, cols, small) {
  const c = [];
  const none = '<span class="sc-none">—</span>';
  // 이 줄(band)에 게임이 하나도 없는 행은 뺀다(예: 데스매치가 한 번도 없으면 데스매치 줄이 통째로 "—"가 되지 않게)
  const roles = ['main', ...['prison', 'death', 'revive'].filter((role) => rs.some((r) => !r.final && r.side.some((g) => g.role === role)))];
  c.push('<div class="rh"></div>');
  // 라운드 머리에만 그 라운드를 시작한 인원을 쓴다(게임 이름 옆과 맨 아래 "남은 사람"에는 쓰지 않는다)
  for (const r of rs) c.push(r.final ? '<div class="ch fin">결승</div>' : `<div class="ch">${r.no}라운드<small>${r.alive}명</small></div>`);
  c.push('<div class="rh main">메인 매치</div>');
  for (const r of rs) {
    const man = manualText(r, nm);                                            // 손으로 탈락·되살림한 것은 메인 칸 맨 아래에 작게
    const manLine = man ? `<span class="sc-sub">${man}</span>` : '';
    // 결승은 아래 줄들을 합친 칸 하나에 크게. 결승 뒤에 손으로 고친 것도 그 칸 아래에 보인다(S2: 전에는 결승 칸에서만 빠졌다)
    if (r.final) { c.push(finalCell(r.main, nm, roles.length, r.no === sc.finalNo, manLine)); continue; }
    if (!r.main) { c.push(`<div>${none}${manLine}</div>`); continue; }
    const t = mainParts(r.main, nm);
    c.push(`<div><span class="sc-g">${esc(r.main.name)}${t.pass ? ` <small>· ${t.pass}</small>` : ''}</span><div class="sc-top">${t.top}</div>${t.out ? `<span class="sc-out"><em>탈락</em>${t.out}</span>` : ''}${manLine}</div>`);
  }
  for (const role of roles.slice(1)) {
    c.push(`<div class="rh ${role}">${role === 'death' ? '데스매치' : role === 'revive' ? '부활전' : '감옥동'}</div>`);
    for (const r of rs) {
      if (r.final) continue;                                                  // 결승 칸이 이 줄까지 차지한다
      const gs = r.side.filter((g) => g.role === role);
      c.push(`<div>${gs.length ? gs.map((g) => `<span class="sc-g">${esc(g.name)}</span>${liveDead(g, nm)}`).join('') : none}</div>`);
    }
  }
  // 열 수는 이 줄의 라운드 수다. 두 줄로 나눌 때 아래 줄의 라운드가 적으면(예: 11라운드 = 6 + 5) 전에는 위 줄과 같은 열 수(cols)를
  // 써서 칸이 모자라 다음 행의 첫 칸(행 이름)이 윗줄 끝으로 밀려 올라갔다(ChatGPT 화면 검수 S1).
  // 이제 이 줄의 라운드 수만큼 열을 만들고, 표 너비를 위 줄의 rs.length/cols 만큼으로 줄여 라운드 칸 너비를 위 줄과 맞춘다(--fill).
  return `<div class="sc-grid ${small ? 'small' : ''}" style="--cols:${rs.length};--fill:${rs.length / cols}">${c.join('')}</div>`;
}

function legendRounds() {
  return `<p class="sc-legend"><span>${medal(1)}${medal(2)}${medal(3)} 메인 매치 순위</span><span><b class="sc-ok">✓</b> 살아남음</span><span><span class="sc-x">이름</span> 탈락</span></p>`;
}

/** 폰: 라운드마다 카드 한 장. 줄마다 [구분, 게임, 사람]. 메인·감옥동·데스매치 줄은 왼쪽 색 띠와 바탕색으로 나눈다. */
function roundsPhone({ sc, nm }) {
  const ROLE = { main: '메인', prison: '감옥동', death: '데스매치', revive: '부활전' };
  return sc.rounds.map((r) => {
    const man = manualText(r, nm);
    const manLine = man ? `<div class="sc-rline"><span class="lb">직접</span><span class="gn"></span><span class="sc-sub">${man}</span></div>` : '';
    if (r.final) {
      const g = r.main, w = winnersOf(g);
      // 트로피와 "우승"은 저녁의 우승을 정한 결승일 때만(C4, C4b: 같은 사람이 결승을 두 번 이겨도 마지막 것만). 공동 1위면 "무승부".
      const line = !w.length ? '<div class="sc-rline gold"><span class="lb">결과</span><span class="gn">무승부</span><span></span></div>'
        : r.no === sc.finalNo ? `<div class="sc-rline gold"><span class="lb">우승</span><span class="gn win">🏆 ${nm(w[0])}</span><span></span></div>`
          : `<div class="sc-rline gold"><span class="lb">승리</span><span class="gn">${nm(w[0])}</span><span></span></div>`;
      return `<div class="sc-rcard final"><div class="rt">결승 <small>${esc(g.name)} · ${g.players.map(nm).join(' vs ')}</small></div>${line}${manLine}</div>`;
    }
    const lines = [];
    if (r.main) {
      const t = mainParts(r.main, nm);
      lines.push(`<div class="sc-rline main"><span class="lb">${ROLE.main}</span><span class="gn">${esc(r.main.name)}</span><span class="top">${t.top}${t.out ? ` ${t.out}` : ''}${t.pass ? ` <small class="d">${t.pass}</small>` : ''}</span></div>`);
    }
    for (const g of r.side) lines.push(`<div class="sc-rline ${g.role}"><span class="lb">${ROLE[g.role]}</span><span class="gn">${esc(g.name)}</span>${liveDead(g, nm)}</div>`);
    return `<div class="sc-rcard"><div class="rt">${r.no}라운드 <small>${r.alive}명 → ${r.left}명</small></div>${lines.join('')}${manLine}</div>`;
  }).join('') + `<p class="sc-legend"><span>${medal(1)}${medal(2)}${medal(3)} 메인 매치 순위</span><span><b class="sc-ok">✓</b> 살아남음</span><span><span class="sc-x">이름</span> 탈락</span></p>`;
}

// ----- 2쪽: 특별상 -----

/**
 * 특별상 쪽.
 *   폰: 상마다 칸 하나(우승·준우승이 맨 앞 두 칸). 12월 13일에 "좋다"고 하셔서 그대로 둔다.
 *   공용 화면: 우승을 가운데 가장 크게, 그 아래 준우승을 작게, 나머지 상은 그 아래 칸들로(12월 13일 의견).
 */
function awardsHtml({ sc, nm, phone }) {
  if (!sc.awards.length) return '<p class="hint">아직 드릴 특별상이 없습니다. 게임을 더 하면 생깁니다.</p>';
  const cardOf = (a) => `<div class="sc-aw ${a.key === 'champ' || a.key === 'second' ? 'big' : ''}"><span class="t">${esc(a.title)}</span><span class="n">${namesShort(a.ids, nm)}</span><span class="v">${esc(a.text)}${a.ids.length > 1 ? ' · 공동' : ''}</span><span class="w">${esc(a.what)}</span></div>`;
  const note = '<p class="sc-legend"><span>기록이 같으면 함께 받습니다. 모두 같은 기록인 상은 뺐습니다.</span></p>';
  if (phone) return `<div class="sc-awards">${sc.awards.map(cardOf).join('')}</div>${note}`;
  const champ = sc.awards.find((a) => a.key === 'champ');
  const second = sc.awards.find((a) => a.key === 'second');
  const rest = sc.awards.filter((a) => a !== champ && a !== second);
  const hero = champ ? `<div class="sc-hero"><span class="t">우승</span><span class="n"><span aria-hidden="true">🏆</span> ${namesShort(champ.ids, nm)}</span>${second ? `<span class="s"><span class="t">준우승</span> ${namesShort(second.ids, nm)}</span>` : ''}</div>` : '';
  // 칸 수: 상이 많으면 한 줄에 다섯, 아니면 넷(공용 화면 한 화면 안에 들어오게)
  return `${hero}<div class="sc-awards ${rest.length > 8 ? 'five' : ''}">${rest.map(cardOf).join('')}</div>${note}`;
}

// ----- 3쪽: 사람별 -----

/**
 * 한 사람의 한 라운드 칸.
 *   메인 매치: 1·2·3위는 메달, 그 밖은 "4위"·"통과", 메인에서 바로 떨어지면 "탈락".
 *   메인을 통과하지 못하고 감옥동·데스매치에 갔으면 "미통과"를 쓰지 않고 간 곳만 쓴다(12월 13일 의견. 살아오면 초록, 떨어지면 빨강).
 *   word: 간 곳을 쓰는 글자. 'full' "감옥동"·"데스매치", 'short' "감옥"·"데스", 'one' "감"·"데".
 *   tight면 메인 매치도 기호(○ 통과, − 미통과, 숫자 순위, ✕ 탈락)로 줄인다.
 */
function cellFor(id, r, tight, word = 'full', sc = null) {
  const gs = [r.main, ...r.side].filter(Boolean);
  const xOut = `<span class="x">${tight ? '✕' : '탈락'}</span>`;
  const handOut = (r.manualOut || []).includes(id);                        // 이 라운드에서 손으로 탈락시킨 채 끝남(C5)
  if (!gs.some((g) => g.players.includes(id))) return handOut ? { html: `<span class="c">${xOut}</span>`, cls: 'cut' } : { html: '<span class="d">·</span>', cls: '' };
  if (r.final) {
    // 우승·준우승은 이 결승이 저녁의 우승을 정했을 때만 쓴다: 단독 1위가 저녁의 우승자(C4, C4a).
    //  - 공동 1위(무승부)거나, 결승 뒤 되살려 다른 사람이 우승했으면 둘 다 "결승"(경기 결과만). 전에는 우승자가 있기만 하면
    //    결승에서 진 사람을 "준우승"으로 써서, 되살아나 최종 우승한 사람의 결승 칸에 "준우승"이 나왔다(ChatGPT 재검수 C4a).
    //    C4b: 같은 사람이 결승을 두 번 이기면(되살린 뒤 다시 결승) 첫 결승도 "우승을 정한 결승"으로 보여 우승 칸이 둘,
    //    첫 결승에서 진 최종 3위도 "준우승"이었다. 그래서 우승을 정한 결승 하나(sc.finalNo)만 보고, 준우승은 그 결승에서
    //    진 사람이 최종 2위일 때만 쓴다.
    const decided = !!sc && sc.finalNo != null && r.no === sc.finalNo;
    const won = decided && id === sc.champ;
    const lost = decided && r.main.out.includes(id) && sc.place[id] === 2;
    const base = won ? (tight ? medal(1) : '우승') : lost ? (tight ? medal(2) : '준우승') : '<span class="d">결승</span>';
    // 결승 라운드에서 손으로 탈락시킨 채 끝난 사람은 탈락 표시를 붙인다(ChatGPT 재검수 C5a: 결승에서는 이 확인을 건너뛰었다)
    if (handOut && !won) return { html: `<span class="c">${base}${xOut}</span>`, cls: 'cut' };
    return { html: base, cls: won ? 'champ' : '' };
  }
  const parts = [];
  let cut = false;
  const m = r.main && r.main.players.includes(id) ? r.main : null;
  if (m) {
    const row = m.ranks.find((x) => x.ids.includes(id));
    const passFail = m.ranks.some((x) => x.r == null);                        // 통과/미통과로 끝나는 게임(네모 세기 등)
    const went = r.side.some((g) => g.players.includes(id));                 // 이 라운드에 감옥동·데스매치에 갔나
    if (m.out.includes(id)) { parts.push(`<span class="x">${tight ? '✕' : '탈락'}</span>`); cut = true; }
    else if (!row || row.r == null) { if (!went) parts.push(`<span class="d">${tight ? '−' : row ? '미통과' : '—'}</span>`); }
    else if (row.r <= 3) parts.push(medal(row.r));
    else parts.push(passFail ? `<span>${tight ? '○' : '통과'}</span>` : `<span>${row.r}${tight ? '' : '위'}</span>`);
  }
  for (const g of r.side.filter((x) => x.players.includes(id))) {
    if (g.role === 'revive') {                                                  // 부활전: 돌아왔으면 "부활", 못 돌아왔으면 지운 "부활"(이미 탈락한 사람이라 cut은 그대로)
      const w = { full: '부활전', short: '부활', one: '부' }[word] || '부';
      parts.push(`<span class="k ${(g.rv || []).includes(id) ? 'ok' : 'no'}">${w}</span>`);
      continue;
    }
    const dead = g.out.includes(id);
    if (dead) cut = true;
    const w = { full: ['데스매치', '감옥동'], short: ['데스', '감옥'], one: ['데', '감'] }[word] || ['데', '감'];
    parts.push(`<span class="k ${dead ? 'no' : 'ok'}">${g.role === 'death' ? w[0] : w[1]}</span>`);
  }
  if (handOut && !cut) { parts.push(xOut); cut = true; }                    // 게임에서는 살았지만 라운드 끝에 손으로 탈락
  return { html: `<span class="c">${parts.join('')}</span>`, cls: cut ? 'cut' : '' };
}

/**
 * 사람별 표. opt.wide: 폰에서 가로로 크게 볼 때(글자를 줄이지 않고 "감옥동"·"데스매치"를 다 쓴다).
 * 폰 세로 화면은 칸이 좁아 "감옥"·"데스"로, 라운드가 6개를 넘으면 기호로 줄인다.
 */
function tableHtml({ sc, nm, phone, me }, { wide = false } = {}) {
  const tight = phone && !wide && sc.rounds.length > 6;                       // 폰 세로에서 라운드가 많으면 칸을 기호로만 채운다
  const word = !phone || wide ? (sc.rounds.length > 9 ? 'short' : 'full') : tight ? 'one' : 'short';
  const showPlayed = !phone || wide;
  const head = `<tr><th>순위</th><th class="who">이름</th>${sc.rounds.map((r) => `<th>${r.final ? '결승' : `${r.no}R`}</th>`).join('')}<th>1위</th>${showPlayed ? '<th>출전</th>' : ''}</tr>`;
  const rows = sc.people.filter((s) => s.played > 0 || s.place).map((s) => {
    const cells = sc.rounds.map((r) => { const c = cellFor(s.id, r, tight, word, sc); return `<td class="${c.cls}">${c.html}</td>`; }).join('');
    return `<tr class="${me === s.id ? 'sc-mine' : ''}"><td class="pl">${s.live ? '<span class="live">생존</span>' : (s.place || '–')}</td><td class="who">${nm(s.id)}</td>${cells}<td class="num">${s.wins || '<span class="d">0</span>'}</td>${showPlayed ? `<td class="num">${s.played}</td>` : ''}</tr>`;
  }).join('');
  const w = { full: ['감옥동', '데스매치'], short: ['감옥', '데스'], one: ['감', '데'] }[word];
  const legend = `<p class="sc-legend"><span>${medal(1)}${medal(2)}${medal(3)} 메인 매치 순위</span><span><span class="k ok">${w[0]}</span><span class="k ok">${w[1]}</span> 가서 살아옴</span><span><span class="k no">${w[0]}</span><span class="k no">${w[1]}</span> 거기서 탈락</span><span><span class="sc-cut">붉은 칸</span> 그 라운드에서 탈락</span>${tight ? '<span>○ 통과 · − 미통과 · 숫자 순위 · ✕ 탈락</span>' : ''}</p>`;
  return { table: `<table class="sc-ptab ${tight ? 'tight' : ''} ${sc.people.length > 12 ? 'many' : ''}">${head}${rows}</table>`, legend, rows: sc.people.filter((s) => s.played > 0 || s.place).length };
}

function peopleHtml(ctx) {
  const t = tableHtml(ctx);
  // 폰: 표를 누르거나 버튼을 누르면 가로로 크게 본다(스크린샷은 가로가 낫다는 의견, 12월 13일)
  const wideBtn = ctx.phone ? '<div class="sc-widebar"><button class="btn small" data-act="sc-wide">가로로 크게 보기</button></div>' : '';
  return `${wideBtn}<div class="sc-tablewrap" ${ctx.phone ? 'data-act="sc-wide"' : ''}>${t.table}</div>${t.legend}`;
}

/**
 * 폰에서 사람별 표를 가로로 크게 보는 화면(화면 전체를 덮는다). 아무 데나 누르면 닫힌다.
 *   폰이 세로로 서 있으면 내용을 90도 돌려 그린다: 폰을 옆으로 눕히면 바로 읽힌다(화면 회전 잠금이 켜져 있어도).
 *   폰이 이미 가로(자동 회전으로 화면이 가로가 됨)면 돌리지 않는다. 어느 쪽인지는 CSS(orientation)가 고른다.
 *   글자 크기는 사람 수(--rows)와 칸 수(--cols)로 계산해서 표가 한 화면에 들어오게 한다(style.css의 .sc-wide).
 */
function wideHtml(ctx, card) {
  const t = tableHtml(ctx, { wide: true });
  const cols = ctx.sc.rounds.length + 4;
  return `<div class="sc-wide" data-act="sc-wide-close" role="dialog" aria-label="사람별 표 가로로 보기"><div class="in" style="--rows:${t.rows + 1};--cols:${cols}">
    <span class="sc-wx" aria-label="닫기">✕</span><div class="hd"><span class="brand">바보 중에 젤 똑똑이</span><b>오늘의 스코어카드</b><span>${dayText(card.at)} · 사람별</span>${podiumHtml(ctx)}</div>${t.table}</div></div>`;
}
