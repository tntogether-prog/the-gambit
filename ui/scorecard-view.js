// 오늘의 스코어카드 화면. 공용 화면(ui/host-app.js)과 폰(ui/play-app.js)이 같이 쓴다.
// 계산은 core/scorecard.js의 computeScorecard()가 하고, 여기서는 그 결과를 HTML 글자로 그리기만 한다(상태를 바꾸지 않는다).
//
// 세 쪽(QUESTIONS 48)
//   1 라운드별: 라운드마다 메인 매치 1·2·3위, 감옥동·데스매치에 간 사람과 살아남은 사람, 남은 인원. 결승은 따로 크게.
//   2 특별상:   우승·준우승과 기록으로 주는 상(core/scorecard.js의 awards).
//   3 사람별:   사람마다 한 줄, 라운드마다 한 칸(골프 스코어카드처럼).
// 공용 화면은 가로로 넓게(라운드가 열을 이루는 표), 폰은 세로로(라운드마다 카드 한 장) 그린다.
// 쪽을 넘기는 버튼은 data-act="sc-page"(data-p = 0·1·2), 닫는 버튼은 data-act="sc-close"다. 누르면 무엇을 할지는 각 화면이 정한다.

import { esc } from './dom.js';

const PAGES = ['라운드별', '특별상', '사람별'];
const HINTS = ['라운드마다 누가 이기고 누가 살아남았는지', '오늘 기록으로 드리는 특별상', '사람마다 라운드별 성적'];

/** 1·2·3위 동그라미 */
const medal = (r) => `<i class="sc-m m${r}">${r}</i>`;
/** 순위가 있는 줄을 순위 순서로 */
const rankedOf = (g) => g.ranks.filter((x) => x.r != null).sort((a, b) => a.r - b.r);
/** 1위인 사람들(없으면 빈 목록. 예: 무승부로 끝난 게임) */
const winnersOf = (g) => { const w = g.ranks.find((x) => x.r === 1); return w ? w.ids : []; };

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
export function scorecardHtml(sc, card, { phone = false, page = 0, me = null, close = '대기실로' } = {}) {
  const nm = (id) => esc(sc.nameOf(id));
  const ctx = { sc, nm, phone, me };
  const count = Object.keys(card.names).length;
  const meta = `${dayText(card.at)} · ${count}명 · 게임 ${sc.games}개${sc.minutes ? ` · ${spanText(sc.minutes)}` : ''}`;
  const state = sc.champ ? '' : `<span class="tag quiet">아직 진행 중 · 생존 ${card.alive.length}명</span>`;
  const head = `<header class="sc-head"><span class="brand">바보 중에 젤 똑똑이</span><span class="ttl">오늘의 스코어카드</span><span class="meta">${meta}</span>${state}${podiumHtml(ctx)}</header>`;
  const body = page === 1 ? awardsHtml(ctx) : page === 2 ? peopleHtml(ctx) : phone ? roundsPhone(ctx) : roundsHost(ctx);
  const tabs = PAGES.map((t, i) => `<button class="btn ${i === page ? 'primary' : ''}" data-act="sc-page" data-p="${i}" aria-pressed="${i === page}">${i + 1} ${t}</button>`).join('');
  if (phone) {
    return `<div class="sc"><div class="sc-tabs" role="tablist">${tabs}</div>${head}<main class="sc-body">${body}</main>
      <footer class="sc-foot"><button class="btn wide" data-act="sc-close">${esc(close)}</button></footer></div>`;
  }
  return `<div class="sc">${head}<main class="sc-body">${body}</main>
    <footer class="sc-foot"><span class="hint">${HINTS[page]}</span>${tabs}<button class="btn" data-act="sc-close">${esc(close)}</button></footer></div>`;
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
  return `<span class="sc-names">${[...order, ...rest].filter((id) => g.players.includes(id)).map((id) => `<span class="${g.out.includes(id) ? 'dead' : 'live'}">${nm(id)}</span>`).join(' ')}</span>`;
}

/** 메인 매치 칸의 내용: 1·2·3위, (통과/미통과로 끝나는 게임이면) 통과 수, 메인 매치에서 바로 탈락한 사람 */
function mainParts(g, nm) {
  const ranked = rankedOf(g);
  const un = g.ranks.filter((x) => x.r == null);
  const top = ranked.filter((x) => x.r <= 3).map((x) => `<span>${medal(x.r)}${namesShort(x.ids, nm, 2)}</span>`).join('');
  const sub = un.length ? `통과 ${ranked.reduce((a, x) => a + x.ids.length, 0)} · 미통과 ${un.reduce((a, x) => a + x.ids.length, 0)}` : '';
  const out = g.out.length ? `<span class="sc-names">${g.out.map((id) => `<span class="dead">${nm(id)}</span>`).join(' ')}</span>` : '';
  return { top, sub, out };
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

/** 공용 화면: 라운드가 열, 메인 매치·감옥동·데스매치·남은 사람이 행인 표. 라운드가 7개를 넘으면 두 줄로 나눠 한 화면에 들어오게 한다. */
function roundsHost(ctx) {
  const all = ctx.sc.rounds;
  const per = all.length > 7 ? Math.ceil(all.length / 2) : Math.max(all.length, 1);
  const bands = [];
  for (let i = 0; i < all.length; i += per) bands.push(all.slice(i, i + per));
  return bands.map((b) => bandHost(ctx, b, per, bands.length > 1)).join('') + legendRounds();
}

function bandHost({ sc, nm }, rs, cols, small) {
  const c = [];
  const none = '<span class="sc-none">—</span>';
  c.push('<div class="rh"></div>');
  for (const r of rs) c.push(`<div class="ch">${r.final ? '결승' : `${r.no}라운드`}<small>${r.alive}명</small></div>`);
  c.push('<div class="rh main">메인 매치</div>');
  for (const r of rs) {
    if (r.final) {                                                            // 결승은 세 줄을 합친 칸 하나에 크게
      const g = r.main, w = winnersOf(g);
      c.push(`<div class="sc-final"><span class="crown">결승</span><span class="sc-g">${esc(g.name)}</span><span>${g.players.map(nm).join(' 대 ')}</span>${w.length ? `<span class="crown">우승</span><span class="win">${w.map(nm).join(', ')}</span>` : ''}</div>`);
      continue;
    }
    if (!r.main) { c.push(`<div>${none}</div>`); continue; }
    const t = mainParts(r.main, nm);
    c.push(`<div><span class="sc-g">${esc(r.main.name)} <small>${r.main.players.length}명</small></span><div class="sc-top">${t.top}</div>${t.sub ? `<span class="sc-sub">${t.sub}</span>` : ''}${t.out ? `<span class="sc-sub">메인 탈락 ${t.out}</span>` : ''}</div>`);
  }
  for (const [role, label] of [['prison', '감옥동'], ['death', '데스매치']]) {
    c.push(`<div class="rh ${role}">${label}</div>`);
    for (const r of rs) {
      if (r.final) continue;                                                  // 결승 칸이 이 줄까지 차지한다
      const gs = r.side.filter((g) => g.role === role);
      c.push(`<div>${gs.length ? gs.map((g) => `<span class="sc-g">${esc(g.name)}${g.players.length > 2 ? ` <small>${g.players.length}명</small>` : ''}</span>${liveDead(g, nm)}`).join('') : none}</div>`);
    }
  }
  c.push('<div class="rh">남은 사람</div>');
  for (const r of rs) {
    const w = r.final ? winnersOf(r.main) : [];
    const man = manualText(r, nm);
    c.push(`<div class="sc-left">${r.final && w.length && sc.champ ? `<b>우승 ${nm(sc.champ)}</b>` : `<b>${r.left}명</b>`}${man ? `<span class="sc-sub">${man}</span>` : ''}</div>`);
  }
  return `<div class="sc-grid ${small ? 'small' : ''}" style="--cols:${cols}">${c.join('')}</div>`;
}

function legendRounds() {
  return `<p class="sc-legend"><span>${medal(1)}${medal(2)}${medal(3)} 메인 매치 순위</span><span><b class="sc-ok">✓</b> 살아남음</span><span><span class="sc-x">이름</span> 탈락</span><span>살아 있는 사람이 모두 나온 게임을 메인 매치로, 일부만 나온 게임을 감옥동(3명 이상)·데스매치(2명)로 나눴습니다</span></p>`;
}

/** 폰: 라운드마다 카드 한 장. 줄마다 [구분, 게임, 사람] */
function roundsPhone({ sc, nm }) {
  return sc.rounds.map((r) => {
    const man = manualText(r, nm);
    const manLine = man ? `<div class="sc-rline"><span class="lb">직접</span><span class="gn"></span><span class="sc-sub">${man}</span></div>` : '';
    if (r.final) {
      const g = r.main, w = winnersOf(g);
      return `<div class="sc-rcard final"><div class="rt">결승 <small>${esc(g.name)} · ${g.players.map(nm).join(' 대 ')}</small></div>${w.length ? `<div class="sc-rline"><span class="lb gold">우승</span><span class="gn win">${w.map(nm).join(', ')}</span><span></span></div>` : ''}${manLine}</div>`;
    }
    const lines = [];
    if (r.main) {
      const t = mainParts(r.main, nm);
      lines.push(`<div class="sc-rline"><span class="lb main">메인</span><span class="gn">${esc(r.main.name)}</span><span class="top">${t.top}${t.out ? ` ${t.out}` : ''}</span></div>`);
    }
    for (const g of r.side) lines.push(`<div class="sc-rline"><span class="lb ${g.role}">${g.role === 'death' ? '데스' : '감옥동'}</span><span class="gn">${esc(g.name)}</span>${liveDead(g, nm)}</div>`);
    return `<div class="sc-rcard"><div class="rt">${r.no}라운드 <small>${r.alive}명 → ${r.left}명</small></div>${lines.join('')}${manLine}</div>`;
  }).join('') + `<p class="sc-legend"><span>${medal(1)}${medal(2)}${medal(3)} 메인 매치 순위</span><span><b class="sc-ok">✓</b> 살아남음</span><span><span class="sc-x">이름</span> 탈락</span></p>`;
}

// ----- 2쪽: 특별상 -----

function awardsHtml({ sc, nm }) {
  if (!sc.awards.length) return '<p class="hint">아직 드릴 특별상이 없습니다. 게임을 더 하면 생깁니다.</p>';
  const cards = sc.awards.map((a) => `<div class="sc-aw ${a.key === 'champ' || a.key === 'second' ? 'big' : ''}"><span class="t">${esc(a.title)}</span><span class="n">${namesShort(a.ids, nm)}</span><span class="v">${esc(a.text)}${a.ids.length > 1 ? ' · 공동' : ''}</span><span class="w">${esc(a.what)}</span></div>`);
  return `<div class="sc-awards">${cards.join('')}</div><p class="sc-legend"><span>기록이 같으면 함께 받습니다. 모두 같은 기록인 상은 뺐습니다.</span></p>`;
}

// ----- 3쪽: 사람별 -----

/** 한 사람의 한 라운드 칸. tight면 글자 대신 기호(○ 통과, − 미통과, 숫자 순위, ✕ 탈락)로 줄인다. */
function cellFor(id, r, tight) {
  const gs = [r.main, ...r.side].filter(Boolean);
  if (!gs.some((g) => g.players.includes(id))) return { html: '<span class="d">·</span>', cls: '' };
  if (r.final) {
    const won = winnersOf(r.main).includes(id);
    const lost = r.main.out.includes(id);
    return { html: won ? (tight ? medal(1) : '우승') : lost ? (tight ? medal(2) : '준우승') : '<span class="d">결승</span>', cls: won ? 'champ' : '' };
  }
  const parts = [];
  let cut = false;
  const m = r.main && r.main.players.includes(id) ? r.main : null;
  if (m) {
    const row = m.ranks.find((x) => x.ids.includes(id));
    const passFail = m.ranks.some((x) => x.r == null);                        // 통과/미통과로 끝나는 게임(네모 세기 등)
    if (m.out.includes(id)) { parts.push(`<span class="x">${tight ? '✕' : '탈락'}</span>`); cut = true; }
    else if (!row || row.r == null) parts.push(`<span class="d">${tight ? '−' : row ? '미통과' : '—'}</span>`);
    else if (row.r <= 3) parts.push(medal(row.r));
    else parts.push(passFail ? `<span>${tight ? '○' : '통과'}</span>` : `<span>${row.r}${tight ? '' : '위'}</span>`);
  }
  for (const g of r.side.filter((x) => x.players.includes(id))) {
    const dead = g.out.includes(id);
    if (dead) cut = true;
    parts.push(`<span class="k ${dead ? 'no' : 'ok'}">${g.role === 'death' ? '데' : '감'}</span>`);
  }
  return { html: `<span class="c">${parts.join('')}</span>`, cls: cut ? 'cut' : '' };
}

function peopleHtml({ sc, nm, phone, me }) {
  const tight = phone && sc.rounds.length > 6;                                // 폰에서 라운드가 많으면 칸을 기호로만 채운다
  const head = `<tr><th>순위</th><th class="who">이름</th>${sc.rounds.map((r) => `<th>${r.final ? '결승' : `${r.no}R`}</th>`).join('')}<th>1위</th>${phone ? '' : '<th>출전</th>'}</tr>`;
  const rows = sc.people.filter((s) => s.played > 0 || s.place).map((s) => {
    const cells = sc.rounds.map((r) => { const c = cellFor(s.id, r, tight); return `<td class="${c.cls}">${c.html}</td>`; }).join('');
    return `<tr class="${me === s.id ? 'sc-mine' : ''}"><td class="pl">${s.place || '–'}</td><td class="who">${nm(s.id)}</td>${cells}<td class="num">${s.wins || '<span class="d">0</span>'}</td>${phone ? '' : `<td class="num">${s.played}</td>`}</tr>`;
  }).join('');
  const legend = `<p class="sc-legend"><span>${medal(1)}${medal(2)}${medal(3)} 메인 매치 순위</span><span><span class="k ok">감</span> 감옥동에서 살아옴</span><span><span class="k ok">데</span> 데스매치에서 살아옴</span><span><span class="k no">감</span><span class="k no">데</span> 거기서 탈락</span><span><span class="sc-cut">붉은 칸</span> 그 라운드에서 탈락</span>${tight ? '<span>○ 통과 · − 미통과 · 숫자 순위 · ✕ 탈락</span>' : ''}</p>`;
  return `<div class="sc-tablewrap"><table class="sc-ptab ${tight ? 'tight' : ''} ${sc.people.length > 12 ? 'many' : ''}">${head}${rows}</table></div>${legend}`;
}
