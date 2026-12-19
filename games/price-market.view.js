// 최저가 시장. 고르는 동안에는 직전 판에 공개한 시장과 가격만 다시 보여 준다.
import { esc, attr, timer, countdown, urgent, pagedDemoHtml } from '../ui/dom.js';
import { amount, settle } from './price-market.logic.js';

const marketName = (i) => `${i + 1}시장`;
const marketTag = (i) => `<b class="pm-tag pm-m${i}">${marketName(i)}</b>`;
const roundTag = (v) => `<span class="pill">${v.round} / ${v.rounds}판</span>`;
const progress = (v) => `${v.players.filter((p) => p.done).length} / ${v.players.filter((p) => !p.quit).length}명 확정`;
const next = (v) => v.round === v.rounds ? '최종 순위' : `${v.round + 1}판`;
const count = (v, x) => v.countMs > 0 ? countdown(v.until, v.countMs, x.now, next(v)) : '';

function markets(v) {
  const showing = v.phase === 'show';
  const cards = Array.from({ length: v.marketCount }, (_, i) => {
    const m = v.last?.markets[i];
    const text = !m ? '첫 거래' : !m.n ? '거래 없음' : `최저가 <b>${m.low}</b>`;
    const subtitle = showing ? (m.n ? `${m.n}개 · ${m.winners === 1 ? '단독 판매' : m.winners + '명 분배'}` : '출품 없음')
      : m ? '지난 판' : '출품 접수 중';
    return `<div class="pm-stall pm-m${i}"><strong>${marketName(i)}</strong><span>${text}</span><small>${subtitle}</small></div>`;
  });
  return `<div class="pm-stalls">${cards.join('')}</div>`;
}

function seats(v, x) {
  const rows = v.players.map((p, i) => {
    const offer = v.last?.offers?.[i];
    const away = p.quit ? '빠짐' : p.away ? '자리 비움' : '';
    const price = v.last?.prices?.[i], market = v.last?.marketBySeat?.[i];
    const tag = Number.isInteger(market) ? `${marketTag(market)} ` : '';
    const previous = v.last?.prices ? `<small>직전 ${price == null ? '미출품' : tag + price}</small>` : '';
    let detail = '';
    if (offer) detail = `${marketTag(offer.market)}<span>가격 ${offer.price}</span><b class="pm-profit">+${amount(offer.earned)}</b>`;
    else if (!p.quit) detail = v.phase === 'show' ? '<span class="quiet">미출품 · 0</span>'
      : p.done ? '<b class="pm-done">✓ 확정</b>' : '<span class="quiet">고르는 중</span>';
    return `<li class="pm-seat${offer?.earned ? ' pm-sold' : ''}${p.id === x.me ? ' pm-self' : ''}">
      <span class="pm-no">${i + 1}</span><b class="pm-name">${esc(p.name)}</b>${away ? `<small>${away}</small>` : ''}${previous}${detail}</li>`;
  });
  return `<ol class="pm-seats">${rows.join('')}</ol>`;
}

function finalHtml(v, x) {
  const { table, played, end } = v.final;
  const rows = table.map((r) => {
    const p = v.players[r.i];
    return `<tr${p.id === x.me ? ' class="pm-self"' : ''}><td>${r.rank ?? '–'}</td>
      <th scope="row">${esc(p.name)}${r.lot ? ' <small>추첨</small>' : ''}</th>
      <td><b>${amount(r.total)}</b></td><td>${r.solo}</td><td>${r.valid}</td></tr>`;
  });
  return `<section class="pm-result"><header class="g-head"><h2>최저가 시장</h2><span class="pill">${played}판 집계</span></header>
    ${end === 'few' ? '<p class="hint">두 명만 남아 공개한 판까지만 셌습니다.</p>' : ''}
    ${table[0]?.rank == null ? '<p class="hint">거래가 없어 순위를 매기지 않았습니다.</p>' : ''}
    <table><thead><tr><th>순위</th><th>이름</th><th>매출</th><th>단독</th><th>출품</th></tr></thead><tbody>${rows.join('')}</tbody></table></section>`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  const show = v.phase === 'show';
  const title = show ? `거래 공개 · 곧 ${next(v)}` : progress(v);
  const note = show ? '같은 최저가는 매출을 똑같이 나눕니다. 누계는 각자 폰에서 확인하세요.'
    : '가격을 의논하고 폰에서 몰래 확정하세요. 모두 확정하면 바로 공개합니다.';
  return `<section class="pm-board"><header class="g-head"><h2>최저가 시장</h2>${roundTag(v)}
    <span class="pill quiet">시장 ${v.marketCount}곳</span><span class="grow"></span><b>${title}</b>
    ${timer(v.deadline ?? v.until, x.now, 'xl')}</header>
    ${markets(v)}${seats(v, x)}<p class="hint center">${note}</p></section>${show ? count(v, x) : ''}`;
}

export function announce(v) {
  if (v.round === 1 && v.phase === 'pick') return { key: 'start', text: '최저가 시장을 시작합니다. 가격을 의논하고 폰에서 확정하세요.' };
  if (v.phase !== 'show') return null;
  const summary = v.last.markets.map((m, i) => `${['첫', '두', '세'][i]} 번째 시장은 ${m.n ? '최저가 ' + m.low + '입니다.' : '거래가 없습니다.'}`);
  return { key: 'show' + v.round, text: `${v.round}판 결과입니다. ${summary.join(' ')}` };
}

export function dropList(v) {
  return v.phase === 'over' ? [] : v.players.filter((p) => !p.quit)
    .map((p) => ({ uid: p.id, name: p.name, note: p.away ? '자리 비움' : '' }));
}

export function forceInfo(v) {
  if (v.phase === 'pick') return { label: '이 판 지금 공개', confirm: true };
  if (v.phase === 'show') return { label: v.round === v.rounds ? '바로 결과' : '바로 다음 판' };
  return null;
}

export const localKey = (v) => `pm:${v.round}:${v.phase}`;
export function reduceLocal(local, msg) {
  if (msg.k === 'market') return { ...local, market: msg.market };
  if (msg.k === 'price') return { ...local, price: msg.price };
  return local;
}

function chooser(v, pv, x) {
  const draft = x.local || {};
  const market = v.marketCount === 1 ? 0 : draft.market >= 0 && draft.market < v.marketCount ? draft.market : null;
  const price = pv.remaining[draft.price - 1] > 0 ? draft.price : null;
  const ready = market != null && price != null;
  const choices = Array.from({ length: v.marketCount }, (_, i) => {
    const selected = market === i;
    return `<button class="pm-stall pm-m${i}" data-ui='${attr({ k: 'market', market: i })}' aria-pressed="${selected}">
      ${selected ? '✓ ' : ''}${marketName(i)}</button>`;
  });
  const prices = pv.remaining.map((left, i) => {
    const p = i + 1;
    return `<button class="pm-ticket" data-ui='${attr({ k: 'price', price: p })}' aria-pressed="${p === price}" ${left ? '' : 'disabled'}>
      <b>${p === price ? '✓ ' : ''}${p}</b><small>${left}회</small></button>`;
  });
  const label = ready ? `${marketName(market)} · 가격 ${price} 확정` : market == null ? '시장을 고르세요' : '가격을 고르세요';
  const action = { t: 'pick', r: v.round, market, price };
  return `${urgent(v.deadline)}<div class="pm-stalls" role="group" aria-label="시장">${choices.join('')}</div>
    <div class="pm-line"><b>가격 선택</b><small>숫자 옆은 남은 횟수</small></div>
    <div class="pm-grid" role="group" aria-label="가격">${prices.join('')}</div>
    <button class="btn primary wide" ${!ready || x.busy ? 'disabled' : ''} data-send='${attr(action)}' data-clear="1">${label}</button>
    <p class="hint center">확정 후 변경 불가 · 안 팔려도 한 번 사용</p>`;
}

export function phoneHtml(v, pv, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  if (pv.quit) return '<p class="panel center">이 게임에서 빠졌습니다. 다음 게임부터 다시 참가할 수 있습니다.</p>';
  if (pv.round !== v.round || pv.phase !== v.phase) return '<p class="hint center">내 거래 내역을 받는 중입니다…</p>';
  const status = `<header class="pm-line">${roundTag(v)}<span>내 매출 <b>${amount(pv.total)}</b></span>${timer(v.deadline ?? v.until, x.now)}</header>`;
  const mine = pv.mine;
  let body;
  if (v.phase === 'show') {
    const o = pv.last;
    const sale = o ? `${marketTag(o.market)} 가격 ${o.price} · <b>+${amount(o.earned)}</b>` : '미출품 · 매출 0';
    body = `<div class="pm-line"><span>${sale}</span><small>곧 ${next(v)}</small></div>
      ${markets(v)}${seats(v, x)}${count(v, x)}`;
  } else if (mine) {
    body = `<div class="panel center"><p class="pm-done">✓ 출품 확정</p>
      <p class="big">${marketTag(mine.market)} 가격 ${mine.price}</p><p>이 가격은 ${pv.remaining[mine.price - 1]}회 남았습니다.</p>
      <p class="hint">${progress(v)} · 모두 확정하거나 시간이 끝나면 공개합니다.</p></div>`;
  } else body = chooser(v, pv, x);
  const previous = v.last?.prices ? `<details><summary>직전 판 자리별 시장과 가격</summary>${seats(v, x)}</details>` : '';
  return `<section class="pm-phone">${status}${body}${previous}</section>`;
}

export function rulesHtml() {
  const scene = (title, prices, caption, reveal = false) => {
    const { offers } = settle(prices.map((price) => ({ market: 0, price })), 1);
    const tickets = offers.map(({ price, earned }, i) =>
      `<div class="pm-demo-ticket${reveal && earned ? ' pm-sold' : ''}"><small>${i + 1}번</small>
        <b class="${price < 8 ? 'demo-pulse' : ''}">${price}</b>
        ${reveal ? `<strong class="demo-late">+${amount(earned)}</strong>` : ''}</div>`).join('');
    return { caption, html: `<b class="center">${title}</b><div class="pm-demo">${tickets}</div>` };
  };
  return pagedDemoHtml([
    scene('약속을 지킨다면', [8, 8, 8, 8, 8], '예를 들어 다섯 명이 모두 8을 내면 다섯 개를 팔아 8씩 나눠 갖습니다.', true),
    scene('첫 판 · 한 사람의 선택', [7, 8, 8, 8, 8], '그런데 1번만 몰래 7을 냈습니다. 말로 한 약속보다 폰에서 확정한 가격이 우선입니다.'),
    scene('첫 판 · 7 × 5개', [7, 8, 8, 8, 8], '1번이 혼자 35를 법니다. 못 판 사람도 가격 8을 한 번씩 썼습니다.', true),
    scene('다음 판 · 두 사람의 반격', [7, 6, 6, 8, 8], '이번에는 두 사람이 6을 냅니다. 1번은 7을 두 번 써서 이제 7을 못 냅니다.'),
    scene('다음 판 · 6 × 5개 ÷ 2명', [7, 6, 6, 8, 8], '최저가를 부른 두 사람이 15씩 법니다. 열 판 매출을 모두 더해 순위를 정합니다.', true),
  ].map(scene => ({ ...scene, sec: 5 })), '움직이는 예시 · 첫 번째 시장에 다섯 명');
}
