// 협력과 배신 화면. 규칙 파일이 추려 준 정보(공개 정보 v, 개인 정보 pv)만으로 그린다.
// 공용 화면: 판·남은 시간·낸 사람 수, 짝 목록(짝마다 같은 기호·색, 자리 번호·이름·확정 여부, 두 열 다섯 줄), 쉬는 사람, 점수표.
//   공개 때는 전체에서 협력·배신이 몇 번 나왔는지와 둘 다 협력한 짝 수만(누가 무엇을 냈는지 없이). 누적 점수와 순위는 끝날 때까지 없다.
// 폰: 내 짝(같은 기호, 자리 번호·이름, 그 사람이 바로 전 대결에서 낸 선택), 점수표, "협력"/"배신" 고르고 "확정"(한 번뿐). 고르는 동안은 바꿀 수 있다.
//   공개 뒤에는 내 짝과의 결과와 내 총점. 내 기록은 내 폰에만 나온다.
// 근거: docs/ai/gpt/G-1213-204442-협력-배신-지시서.md 3절(화면과 안내).

import { esc, attr, timer, countdown, urgent, demoHtml } from '../ui/dom.js';
import { gbAskHtml, gbReduce } from '../ui/gb-view.js';
import { createState, applyAction, PAY } from './trust-pairs.logic.js';

/** 짝 번호마다 붙는 기호(최대 10짝 = 20명). 색은 CSS의 .tp-s1 ~ .tp-s10. */
export const SYMS = ['★', '●', '▲', '◆', '♥', '♣', '♠', '■', '✚', '☾'];
const sym = (no) => `<b class="tp-sym tp-s${no}">${SYMS[(no - 1) % SYMS.length]}</b>`;
const WORD = { C: '협력', D: '배신' };
// 이름을 따로 감싸 두어, 칸이 좁으면 이름만 말줄임(…)되고 자리 번호와 '냄/생각 중' 표시는 잘리지 않게 한다(GPT 검수 G-1213-231800 E)
const seatName = (p) => `<span class="tp-seat">${p.seat}</span><span class="tp-name">${esc(p.name)}</span>`;

const roundPill = (v) => `<span class="pill">${Math.max(1, Math.min(v.round, v.rounds))} / ${v.rounds}판</span>`;
/** 낼 사람(짝이 있고 빠지지 않은 사람) 중 확정한 수. */
function doneCount(v) {
  const need = v.pairs.flat().map((i) => v.players[i]).filter((p) => !p.quit);
  return `${need.filter((p) => p.done).length} / ${need.length}`;
}

/**
 * 쉬는 사람이 받을 점수를 화면에 적는 말. 쉼은 보통 2점이지만 아무도 안 낸 판은 쉰 사람도 0점이다(closeRound).
 * 내는 중에는 아직 모르므로 "2점(아무도 안 내면 0점)", 공개 때는 실제 결과(협력+배신이 0이면 +0)를 적는다.
 * 전에는 공개 화면에 "모두 0점"과 "쉼 (+2점)"이 함께 나왔다(GPT 검수 G-1213-231800 A).
 */
function restPts(v) {
  if (v.phase === 'show' && v.last) return v.last.C + v.last.D ? `+${v.rest}점` : '+0점';
  return `${v.rest}점, 아무도 안 내면 0점`;
}

/**
 * 공용 화면 내는 중의 "낸 사람"과 공개 안내. 판 도중 짝이 모두 취소되면 낼 사람이 0명인데, 최소 대기(minPickMs)가 있으면
 * 그때까지 기다리므로 "낸 사람 0 / 0 · 모두 내면 바로 공개"로 두면 멈춘 것처럼 보인다(GPT 재검수 G-1214-001441 C2). 기본(0)에서는 바로 닫혀 이 화면이 나오지 않는다.
 */
function pickStatus(v) {
  const need = v.pairs.flat().filter((i) => !v.players[i].quit).length;
  if (!need) return '<p class="big">모든 짝이 취소됐습니다</p><p class="hint">잠시 뒤 공개합니다</p>';
  const early = v.minPickMs > 0 ? `모두 내도 ${Math.round(v.minPickMs / 1000)}초가 지나야 공개합니다` : '모두 내면 바로 공개합니다';
  return `<p class="big">낸 사람 ${doneCount(v)}</p><p class="hint">${early}</p>`;
}

/** 점수표(둘 다 협력 3·3, 혼자 배신 5·0, 둘 다 배신 1·1, 안 냄·쉼 2). */
function payHtml(v, small = false) {
  return `<table class="tp-pay ${small ? 'small' : ''}"><thead><tr><th></th><th>짝 협력</th><th>짝 배신</th></tr></thead><tbody>
    <tr><th>나 협력</th><td class="cc">${PAY.C.C} · ${PAY.C.C}</td><td class="cd">${PAY.C.D} · ${PAY.D.C}</td></tr>
    <tr><th>나 배신</th><td class="dc">${PAY.D.C} · ${PAY.C.D}</td><td class="dd">${PAY.D.D} · ${PAY.D.D}</td></tr></tbody></table>
    <p class="hint tp-pay-note">칸마다 "나 · 짝" 점수 · 짝만 안 내면 나 ${v.rest}점 · 쉬면 ${v.rest}점 · 아무도 안 낸 판은 모두 0점</p>`;
}

/** 짝 목록(두 열). 내는 중에는 확정 여부만, 공개 화면에서도 누가 무엇을 냈는지는 없다. */
function pairsHtml(v, x) {
  const who = (i) => {
    const p = v.players[i];
    const tag = p.quit ? '<span class="tag quiet">빠짐</span>' : p.away ? '<span class="tag quiet">자리 비움</span>' : v.phase === 'pick' ? (p.done ? '<span class="tag ok">냄</span>' : '<span class="tag quiet">생각 중</span>') : '';
    return `<span class="tp-who ${p.id === x.me ? 'me' : ''}">${seatName(p)}${tag}</span>`;
  };
  const rest = v.resting.length ? `<p class="tp-rest">쉼 · ${v.resting.map((i) => `<span class="tp-who ${v.players[i].id === x.me ? 'me' : ''}">${seatName(v.players[i])}</span>`).join(' ')} <span class="quiet">(${restPts(v)})</span></p>` : '';
  return `<ol class="tp-pairs">${v.pairs.map(([a, b], k) => `<li>${sym((v.pnos && v.pnos[k]) || k + 1)}${who(a)}${who(b)}</li>`).join('')}</ol>${rest}`;
}

/** 공개한 판의 요약: "협력 11 · 배신 5 · 둘 다 협력 4짝 · 안 냄 1". */
function sumLine(r) {
  if (!r.C && !r.D) return '아무도 내지 않았습니다 · 이번 판은 모두 0점';
  return `협력 <b class="tp-c">${r.C}</b> · 배신 <b class="tp-d">${r.D}</b> · 둘 다 협력한 짝 <b>${r.both}</b>${r.miss ? ` · 안 냄 ${r.miss}` : ''}`;
}

/** 판 사이와 첫 판 앞의 3, 2, 1. */
function nextCount(v, x) {
  if (v.phase === 'gap') return countdown(v.until, v.countMs, x.now, `첫 판 · 모두 ${v.rounds}판`);
  if (v.phase === 'show') return countdown(v.until, v.countMs, x.now, `${v.round + 1}판`);
  return '';
}

/** 끝난 뒤: 사람마다 판별 선택(협·배·쉼·–)과 점수, 오른쪽에 총점·둘 다 협력 횟수. */
function finalHtml(v, x) {
  const f = v.final;
  const head = f.rounds.map((h) => `<th>${h.round}</th>`).join('');
  const cell = (h, i) => {
    const c = h.ch[i];
    if (c === 'C') return `<td class="tp-fc">협${h.pts[i]}</td>`;
    if (c === 'D') return `<td class="tp-fd">배${h.pts[i]}</td>`;
    if (c === 'R') return `<td class="quiet">쉼${h.pts[i]}</td>`;
    return '<td class="quiet">–</td>';
  };
  const rows = f.table.map((r) => `<tr class="${v.players[r.i].id === x.me ? 'me' : ''}"><th>${r.rank ? `${r.rank}.` : '–'} ${esc(v.players[r.i].name)}</th>${f.rounds.map((h) => cell(h, r.i)).join('')}<td><b>${r.score}</b></td><td class="quiet">${r.mutual}</td></tr>`).join('');
  const end = v.end === 'one' ? '<p class="hint">한 사람만 남아 일찍 끝났습니다.</p>' : '';
  return `<header class="g-head"><h2>협력과 배신</h2><span class="pill">전체 공개</span></header>${end}
    <div class="tt-scroll"><table class="tt-final tp-final"><thead><tr><th>판</th>${head}<th>점수</th><th>둘 다 협력</th></tr></thead><tbody>${rows}</tbody></table></div>
    <p class="hint">칸마다 그 판의 선택과 받은 점수입니다. 협 = 협력, 배 = 배신, 쉼 = 쉼(또는 짝이 빠짐), – 는 안 냄. 빠진 사람은 표에 없습니다.</p>`;
}

export function publicHtml(v, x) {
  if (v.phase === 'over') return finalHtml(v, x);
  let stage, aside;
  if (v.phase === 'pick') {
    stage = `<div class="panel center tt-stage tp-stage"><p class="hint">같은 기호의 짝과 이야기한 뒤 폰에서 협력이나 배신을 몰래 확정하세요</p>
      <p class="tt-clock">${timer(v.deadline, x.now, 'xl')}</p>${pickStatus(v)}</div>${pairsHtml(v, x)}`;
    aside = `${payHtml(v)}${v.last ? `<p class="hint">${v.last.round}판 · ${sumLine(v.last)}</p>` : ''}`;
  } else if (v.phase === 'show' && v.last) {
    stage = `<div class="panel center tt-stage tt-reveal tp-reveal"><p class="hint">${v.last.round}판 공개</p><p class="tp-big">${sumLine(v.last)}</p><p class="hint">내 짝과의 결과와 내 점수는 각자 폰에서 · 모두의 점수는 끝나고 공개합니다</p></div>${pairsHtml(v, x)}`;
    aside = payHtml(v);
  } else {
    stage = `<div class="panel center tt-stage"><p class="big">곧 첫 판을 시작합니다</p><p class="hint">모두 ${v.rounds}판 · 판마다 짝이 바뀝니다 · 90초 안에 협력이나 배신</p></div>`;
    aside = payHtml(v);
  }
  const head = `<header class="g-head"><h2>협력과 배신</h2>${roundPill(v)}${v.phase === 'show' ? `<span class="pill quiet">${v.round}판 공개</span>` : ''}<span class="pill quiet">내 점수는 각자 폰에서</span></header>`;
  return `${head}<div class="g-cols"><div>${stage}</div><aside>${aside}</aside></div>${nextCount(v, x)}`;
}

/** 공용 화면이 소리 내어 읽을 안내. 시작과, 판마다 공개할 때의 협력·배신 수. 마지막 판은 곧바로 결과로 간다. */
export function announce(v) {
  if (v.phase === 'gap' && v.round === 0) return { key: 'start', text: '협력과 배신을 시작합니다. 같은 기호의 짝을 찾으세요.' };
  if (v.phase === 'pick' && v.round > 1) return { key: `p${v.round}`, text: `${v.round}판, 새 짝을 찾으세요.` };
  if (v.phase === 'show' && v.last) {
    const r = v.last;
    return { key: `r${r.round}`, text: !r.C && !r.D ? '아무도 선택을 내지 않았습니다.' : `${r.round}판, 협력 ${r.C}, 배신 ${r.D}입니다.` };
  }
  return null;
}

/** 공용 화면의 "참가자 빼기"에 띄울 사람들: 아직 빠지지 않은 사람. */
export function dropList(v) {
  if (v.phase === 'over') return [];
  return v.players.filter((p) => !p.quit).map((p) => ({ uid: p.id, name: p.name, note: p.away ? '자리 비움' : '' }));
}

/** 공용 화면의 "대신 진행". 내는 중이면 지금까지 낸 것으로 공개하므로(안 낸 사람은 0점) 두 번 눌러야 실행된다. */
export function forceInfo(v) {
  if (v.phase === 'pick') return { label: '이 판 지금 공개', confirm: true };
  if (v.phase === 'gap') return { label: '바로 시작' };
  if (v.phase === 'show') return { label: '바로 다음 판' };
  return null;
}

export const localKey = (v) => `tp:${v.round}:${v.phase}`;

/** 폰에서 고르는 중인 선택(폰에만 있고 "확정"을 눌러야 보내진다. 확정 전에는 바꿀 수 있다. 지시서). */
export function reduceLocal(local, msg) {
  const gb = gbReduce(local, msg);                                     // 갬빗 쓰기를 한 번 더 묻는 칸(고르던 선택은 그대로 둔다)
  if (gb) return gb;
  if (msg.k === 'sel' && (msg.c === 'C' || msg.c === 'D')) return { ...local, c: msg.c };
  return { c: null };
}

/**
 * 갬빗으로 짝의 최근 협력 보기(메인 매치로 할 때만, core/gambit.js). 본 답은 이번 판 동안 짝 카드 아래에 남는다.
 * 짝의 낸 기록이 세 번이 안 되면 버튼 대신 까닭만 보인다(갬빗이 빠지지 않는다).
 */
function peekHtml(v, pv, x) {
  if (pv.peek) return `<p class="gb-use done">갬빗으로 확인: 이번 짝은 최근 세 번 가운데 ${pv.peek.yes ? '<b class="tp-c">두 번 이상 협력</b>했습니다' : '<b class="tp-d">협력이 한 번 이하</b>였습니다'}</p>`;
  const item = x.gb && x.gb.item;
  if (!item) return '';
  if (!pv.peekable) return `<p class="gb-use off">갬빗 ${item.price}개로 짝의 최근 협력을 볼 수 있습니다 · 짝이 낸 기록이 아직 세 번이 안 됩니다</p>`;
  return gbAskHtml({ item, label: `갬빗 ${item.price}개: 짝이 최근 세 번 중 두 번 이상 협력했는지 보기`, action: { t: 'gb', r: v.round }, local: x.local, busy: x.busy });
}

/** 내 지난 판들: 판마다 내 선택과 짝의 선택, 점수. 맨 위에 내 총점. */
function myHistHtml(v, pv) {
  if (!pv.hist.length) return '';
  const say = (c) => (c === 'C' ? '<span class="tp-c">협력</span>' : c === 'D' ? '<span class="tp-d">배신</span>' : c === 'R' ? '쉼' : '안 냄');
  const rows = pv.hist.slice().reverse().map((h) => {
    const mate = h.mate >= 0 ? v.players[h.mate] : null;
    const body = h.c === 'R' ? '쉼' : `나 ${say(h.c)} · ${mate ? esc(mate.name) : '짝'} ${say(h.m)}`;
    return `<li><span class="quiet">${h.round}판</span><span>${body}</span><span class="tt-d">${h.pts >= 0 ? '+' : ''}${h.pts}</span></li>`;
  }).join('');
  return `<div class="panel tt-mine"><p>내 총점 <b class="tt-total">${pv.total}</b><span class="hint"> · 둘 다 협력 ${pv.mutual}번</span></p><ol class="tt-hist">${rows}</ol></div>`;
}

/** 폰 맨 위의 내 짝 카드: 기호, 상대 자리 번호·이름, 그 사람이 바로 전 대결에서 낸 선택. */
function mateCard(v, pv) {
  const p = v.players[pv.pair.mate];
  const prev = pv.pair.prev ? `바로 전 대결(${pv.pair.prev.round}판)에서 <b class="${pv.pair.prev.c === 'C' ? 'tp-c' : 'tp-d'}">${WORD[pv.pair.prev.c]}</b>` : '아직 낸 기록이 없습니다';
  return `<div class="panel center tp-mate">${sym(pv.pair.no)}<p class="tp-mate-name">${seatName(p)}</p><p class="hint">이번 판 내 짝 · ${prev}</p></div>`;
}

export function phoneHtml(v, pv, x) {
  if (pv.quit) return `<div class="panel center"><p class="big">이 게임에서 빠졌습니다</p><p class="hint">남은 사람들이 끝날 때까지 기다려 주세요 · 다음 게임에는 그대로 참가할 수 있습니다</p></div>`;
  const status = `<p class="status">${roundPill(v)}${v.phase === 'pick' ? timer(v.deadline, x.now) : ''}</p>`;
  if (v.phase === 'pick') {
    if (pv.resting) return `${status}<div class="panel center"><p class="big">이번 판은 쉽니다</p><p class="hint">${restPts(v)} · ${v.round >= v.rounds ? '이번 판이 끝나면 최종 결과가 나옵니다' : '다음 판까지 기다려 주세요'}</p></div>${myHistHtml(v, pv)}`;
    if (!pv.pair) return `${status}<div class="panel center"><p class="big">잠시만 기다려 주세요</p></div>`;
    if (pv.mine) {
      return `${status}${mateCard(v, pv)}<div class="panel center tt-done"><p class="hint">${v.round}판에 낸 선택</p><p class="tt-big ${pv.mine === 'C' ? 'tp-c' : 'tp-d'}">${WORD[pv.mine]}</p>
        <p class="hint">${v.minPickMs > 0 ? `모두 내도 ${Math.round(v.minPickMs / 1000)}초가 지나야 공개합니다` : '모두 내거나 시간이 끝나면 공개합니다'} · 낸 사람 ${doneCount(v)}</p></div>${myHistHtml(v, pv)}`;   // 최소 대기가 있으면 공용 화면과 같은 조건을 폰에도(GPT 3차 검수 G-1214-010435)
    }
    const c = x.local.c || null;
    const btn = (k) => `<button class="tp-choice ${k === 'C' ? 'coop' : 'betray'} ${c === k ? 'on' : ''}" data-ui='${attr({ k: 'sel', c: k })}'>${WORD[k]}</button>`;
    return `${urgent(v.deadline)}${status}${mateCard(v, pv)}${peekHtml(v, pv, x)}
      <div class="tp-choices">${btn('C')}${btn('D')}</div>
      <button class="btn primary tp-confirm" ${!c || x.busy ? 'disabled' : ''} data-send='${attr({ t: 'pick', r: v.round, c })}' data-clear="1">${c ? `${WORD[c]}으로 확정` : '협력이나 배신을 고르세요'}</button>
      <p class="hint center">확정하면 못 바꿉니다 · 안 내면 0점</p>
      ${payHtml(v, true)}${myHistHtml(v, pv)}`;
  }
  if (v.phase === 'show' && v.last) {
    const me = pv.hist.length ? pv.hist[pv.hist.length - 1] : null;
    let mine = '';
    if (me && me.round === v.last.round) {
      const mate = me.mate >= 0 ? v.players[me.mate] : null;
      mine = me.c === 'R' ? `이번 판은 쉬었습니다 · <b>+${me.pts}</b>`
        : me.c === '.' ? `안 냈습니다 · 0점${mate && (me.m === 'C' || me.m === 'D') ? ` (${esc(mate.name)} ${WORD[me.m]})` : ''}`
        : `나 <b class="${me.c === 'C' ? 'tp-c' : 'tp-d'}">${WORD[me.c]}</b> · ${mate ? esc(mate.name) : '짝'} ${me.m === 'C' || me.m === 'D' ? `<b class="${me.m === 'C' ? 'tp-c' : 'tp-d'}">${WORD[me.m]}</b>` : '안 냄'} → <b class="tp-plus">+${me.pts}</b>`;
    }
    return `${status}<div class="panel tt-reveal"><p class="hint">${v.last.round}판 공개</p>${mine ? `<p class="big center">${mine}</p>` : ''}<p class="hint center">전체 · ${sumLine(v.last)}</p></div>${myHistHtml(v, pv)}${nextCount(v, x)}`;
  }
  return `${status}<div class="panel center"><p class="big">곧 첫 판을 시작합니다</p><p class="hint">모두 ${v.rounds}판 · 판마다 짝이 바뀝니다</p></div>${payHtml(v, true)}${nextCount(v, x)}`;
}

// 규칙 안내의 움직이는 예시(지시서 4절의 장면 계획). 네 가지 조합의 점수는 규칙 파일의 점수표로 계산한다.
function demoPair(a, b) {
  // 두 사람 + 나머지 여섯 명(서로 짝)으로 한 판을 열고, 두 사람만 a·b를 낸 뒤 마감한다. a·b가 null이면 안 냄.
  const players = Array.from({ length: 8 }, (_, i) => ({ id: 'p' + i, name: String(i) }));
  const st = createState({ players, seed: 3, now: 0 });
  const act = (pid, x) => { const r = applyAction(st, pid, x, { now: 1000 }); if (!r.ok) throw new Error(`협력과 배신 예시: ${r.error}`); };
  act('@host', { t: 'force' });
  const [i, j] = st.pairs[0];
  if (a) act(st.pids[i], { t: 'pick', r: 1, c: a });
  if (b) act(st.pids[j], { t: 'pick', r: 1, c: b });
  act('@host', { t: 'force' });
  return [st.hist[0].pts[i], st.hist[0].pts[j]];
}

export function rulesHtml() {
  const cc = demoPair('C', 'C'), dc = demoPair('D', 'C'), dd = demoPair('D', 'D'), cm = demoPair('C', null);
  if (cc.join() !== '3,3' || dc.join() !== '5,0' || dd.join() !== '1,1' || cm.join() !== '2,0') throw new Error('협력과 배신 예시: 점수가 어긋남');
  const two = (l, r, pl, pr, cls = '') => `<div class="tp-demo-pair ${cls}"><span class="tp-demo-card">${l}</span><span class="tp-demo-card">${r}</span></div><p class="tp-demo-pts demo-after"><b>+${pl}</b><b>+${pr}</b></p>`;
  const card = (c) => (c ? `<span class="${c === 'C' ? 'tp-c' : 'tp-d'}">${WORD[c]}</span>` : '<span class="quiet">안 냄</span>');
  const back = (c) => `<span class="demo-swap"><span class="demo-out">?</span><span class="demo-late">${card(c)}</span></span>`;
  return demoHtml([
    { caption: '판마다 짝이 정해집니다. 공용 화면과 폰의 같은 기호를 보고 짝을 찾아 이야기하세요.',
      html: `<div class="tp-demo-find">${sym(3)}<span class="tp-who"><span class="tp-seat">2</span>지아</span><span class="tp-who"><span class="tp-seat">17</span>민수</span></div><p class="hint center">이야기한 뒤 각자 폰에서 몰래 확정</p>` },
    { caption: `둘 다 협력하면 ${cc[0]}점씩입니다.`, html: `<p class="tt-demo-head">둘 다 협력</p>${two(back('C'), back('C'), cc[0], cc[1])}` },
    { caption: `한 사람만 배신하면 배신한 사람 ${dc[0]}점, 협력한 사람 ${dc[1]}점입니다.`, html: `<p class="tt-demo-head">혼자 배신</p>${two(back('D'), back('C'), dc[0], dc[1])}` },
    { caption: `둘 다 배신하면 ${dd[0]}점씩입니다.`, html: `<p class="tt-demo-head">둘 다 배신</p>${two(back('D'), back('D'), dd[0], dd[1])}` },
    { caption: `짝이 안 내면 낸 사람은 ${cm[0]}점, 안 낸 사람은 0점입니다.`, html: `<p class="tt-demo-head">짝이 안 냄</p>${two(back('C'), back(null), cm[0], cm[1])}` },
    { caption: `다음 판에는 새 짝을 만납니다. 사람 수가 홀수면 한 명이 쉬고 ${cm[0]}점을 받습니다.`,
      html: `<div class="tp-demo-find">${sym(5)}<span class="tp-who"><span class="tp-seat">2</span>지아</span><span class="tp-who"><span class="tp-seat">9</span>하준</span></div><p class="tp-rest center">쉼 · <span class="tp-who"><span class="tp-seat">1</span>서연</span> <span class="quiet">(+${cm[0]}점)</span></p>` },
  ], { sec: 4, title: '움직이는 예시 · 실제 게임에서는 내 짝과의 결과가 내 폰에만 나옵니다' });
}
