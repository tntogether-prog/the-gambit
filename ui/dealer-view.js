import { esc, timer } from './dom.js';
import { summarize, prisonOut, seats, candidates, readPlan } from '../core/dealer.js';
import { roundLine, seatLine } from './round-guide.js';
import { revivalConfig } from '../core/revival.js';
import { CONFIG } from '../config.js';
import { rulesOf, GAMES } from '../core/registry.js';
import { revivalGuideHtml } from './revival-guide.js';
export { revivalCue } from './revival-guide.js';

const game = id => GAMES.get(id).meta.name;
const place = { main: '메인 매치', semi: '준결승', prison: '감옥동', death: '데스매치', final: '결승' };
const namesOf = (step, name) => step.players.map(id => name(id)).join(', ');

export function preview(saved, problemWith, log = []) {
  const p = readPlan(saved);
  if (!p.ok) return '';
  const step = seats(p, 0, Array.from({ length: p.n }, (_, i) => i));
  const list = candidates(GAMES, step, problemWith, log);
  const how = p.rounds[0];
  // 시작 전에 이미 알 수 있는 수동 구간은 추첨을 누르기 전에 알린다.
  let note = '';
  for (const r of p.rounds) {
    if (r.revive) {
      if (Math.ceil(r.p/r.count) > 7) { note = '부활전의 조가 7명을 넘으면 대기실에서 직접 진행해 주세요.'; break; }
      continue;
    }
    const people = Array.from({ length: r.x }, (_, i) => i);
    const match = { kind: r.semi ? 'semi' : 'main', players: people };
    const cut = { kind: r.kind, players: people.slice(0, r.kind === 'death' ? 2 : r.m), left: r.e };
    if (!candidates(GAMES, match, problemWith).length || !candidates(GAMES, cut, problemWith).length) {
      note = `${r.no}라운드에 자동 추첨할 수 없는 대진이 있어요. 인원을 바꾸거나 해당 경기부터 직접 진행해 주세요.`;
      break;
    }
  }
  return `<aside class="deal-plan"><b>${esc(summarize(step))} · 총 ${how.k}명 탈락</b>
    <div>추첨 후보 ${list.length}개 · ${list.length ? list.map(id => esc(game(id))).join(' / ') : '계획 인원을 확인해 주세요'}</div>
    ${note ? `<div class="bad">${esc(note)}</div>` : ''}</aside>`;
}

export function resumePreview(saved, name) {
  if (saved.issue) return `<aside class="deal-plan bad" role="status">${esc(saved.issue)}</aside>`;
  const { step, order, ids } = saved;
  const draw = step.kind === 'revive' ? '부활전 신청·준비를 이어 가요' : order ? '이미 뽑은 게임 · ' + game(order.at(-1)) : '추첨 후보 · ' + ids.map(game).join(' / ');
  const queue = step.queue?.length ? ' · 대기 ' + step.queue.map(name).join(', ') : '';
  return `<aside class="deal-plan" role="status"><b>${esc(summarize(step))}</b>
    <div>이번 대진 · ${esc(namesOf(step, name) + queue)}</div><div>${esc(draw)}</div></aside>`;
}

export function drawHtml(d, x, seat = '') {
  const { step, order, at } = d;
  if (step.kind === 'revive') return revivalHtml(d, x);
  const size = order.length, chosen = order[size - 1];
  const elapsed = Math.max(0, x.now - at);
  const cards = [...order].sort().map(id => {
    const i = order.indexOf(id);
    const delay = (size === 1 ? 250 : 1300 + 3700 * i / (size - 1)) - elapsed;
    return `<li class="${id === chosen ? 'stay' : 'fall'}" style="animation-delay:${delay}ms"><b>${esc(game(id))}</b></li>`;
  });
  const route = step.kind === 'prison' ? (prisonOut(chosen, step.players.length) < step.left
    ? '이번 게임에서 탈락자가 나오면 나머지 분들이 다시 겨룹니다.'
    : '이번 게임에서 생존자가 정해집니다.') : '';
  return `<section class="game deal-draw" aria-live="polite">
    <p class="deal-line">${esc(roundLine(step))}</p>
    ${seat ? `<p class="deal-seat">${esc(seat)}</p>` : ''}
    <h2>${size > 1 ? '마지막까지 남는 게임은?' : place[step.kind] + ' 종목이 정해졌어요'}</h2>
    <p class="hint">${step.kind === 'prison' || step.kind === 'death' || step.kind === 'final' ? '참가자 · ' + esc(namesOf(step, x.name)) : step.players.length + '명이 함께합니다.'}${route ? '<br>' + route : ''}</p>
    <ul class="deal-cards${size === 6 ? ' six' : ''}">${cards.join('')}</ul>
    <p class="deal-pick" style="animation-delay:${(size === 1 ? 400 : 5400) - elapsed}ms">이번 게임은 <strong>${esc(game(chosen))}</strong></p>
    ${d.issue ? `<p class="bad">${esc(d.issue)}</p>` : `<p class="hint">규칙 안내까지 ${timer(d.until, x.now)}</p>`}
  </section>`;
}

export function revivalHtml(d, x) {
  const s = d.step, { eligible = [], joined = [], groups = [], ready = [] } = s;
  const names = ids => ids.map(id => esc(x.name(id))).join(', ') || '없음';
  const clock = d.until ? timer(d.until, x.now) : '';
  const button = s.stage === 'enroll' && eligible.includes(x.me) && !d.issue && x.now < d.until
    ? '<button class="btn primary wide" data-act="revivalJoin" ' + (joined.includes(x.me) || x.busy ? 'disabled' : '') + '>' +
      (joined.includes(x.me) ? '참가 신청 완료' : '부활전에 나갈게요') + '</button>' : '';
  const prep = s.stage === 'brief' && joined.includes(x.me) && x.now >= s.readUntil && x.now < d.until && !d.issue
    ? '<button class="btn primary wide" data-act="revivalReady" ' + (x.busy ? 'disabled' : '') + '>' +
      (ready.includes(x.me) ? '준비 완료 (누르면 취소)' : '작전 준비 완료') + '</button>' : '';
  const groupList = groups.map((g,i) => '<p><b>' + (i+1) + '조 · ' + g.players.length + '명 · ' + esc(game(g.id)) + '</b> · ' + names(g.players) + '</p>').join('');
  // 장면이 진행되는 동안은 같은 내용의 긴 규칙 목록을 다시 보이지 않는다.
  // 작전 준비와 안내를 재생할 수 없는 경우에는 기존 글 설명을 그대로 제공한다.
  const guide = s.stage === 'brief' ? revivalGuideHtml(d, x.now) : '';
  const explanations = guide ? '' : [...new Set(groups.map(g => g.id))].map(id => {
    const g = groups.find(row => row.id === id);
    const cfg = { ...CONFIG.games[id], ...revivalConfig(id), role: 'revival' };
    return '<section class="panel"><h3>' + esc(game(id)) + '</h3><ol class="rule-list">' +
      rulesOf(GAMES.get(id).meta, g.players.length, cfg).map(t => '<li>' + esc(t) + '</li>').join('') + '</ol></section>';
  }).join('');
  const body = s.stage === 'done'
    ? '<p>부활한 사람 · ' + names(s.winners) + '</p><p>다음 라운드까지 ' + clock + '</p>'
    : s.stage === 'brief'
      ? groupList + '<p>각 조 1위가 다시 들어와요. 공동 1위끼리 네모 세기 3판 2선승으로 부활자를 정해요. ' + (x.now < s.readUntil ? '설명 ' + timer(s.readUntil, x.now) : '작전 준비 ' + clock) + '</p>' + prep + guide + explanations
      : '<p>참가 신청 ' + clock + ' · ' + joined.length + '명</p><p>신청한 사람 · ' + names(joined) + '</p>' + button;
  return '<section class="game"><h2>' + (s.stage === 'done' ? '부활전 결과' : '부활전 · ' + s.round.count + '명이 다시 들어와요') + '</h2>' + body +
    (d.issue ? '<p class="bad">' + esc(d.issue) + '</p>' : '') + '</section>';
}

export function revivalRestHtml(pub, x) {
  const rest = pub.revivalRest;
  if (!rest || rest.until <= x.now || pub.dealer?.rest) return '';
  const button = rest.players.includes(x.me)
    ? '<button class="btn small" data-act="revivalRestReady">' + (rest.ok.includes(x.me) ? '준비 완료 (누르면 취소)' : '휴식 끝, 준비됐어요') + '</button>' : '';
  return '<aside class="deal-result revival-rest"><span>남은 사람 쉬는 시간 · ' + timer(rest.until, x.now) + ' · 준비 ' + rest.ok.length + ' / ' + rest.players.length + '명</span>' + button + '</aside>';
}

export function resultLine(pub, name) {
  const rows = (pub.result.res.rankings || []).filter(r => r.rank === 1);
  const first = rows.length === 1 && rows[0].ids.length === 1 ? name(rows[0].ids[0]) : null;
  const d = pub.dealer;
  // 실제로 확정한 탈락자만 호명한다. 결승 첫 패배나 판정 보류 때는 추측하지 않는다.
  const elim = d ? ['death', 'prison'].includes(d.step.kind) : pub.setup?.role === 'elim';
  const out = pub.result.res.eliminated || [];
  let win = elim && out.length
    ? `이번 경기에서 ${out.map(id => name(id)).join(', ')} 님이 탈락했습니다.`
    : first ? `${first} 님이 1위를 차지했습니다!` : '모두 수고하셨습니다.';
  if (pub.game?.view?.tieBreak) win = d?.issue ? '동점이 아직 가려지지 않았어요.' : first ? first + ' 님이 동점 판정에서 먼저 2승을 했습니다.' : '동점 판정 결과입니다.';
  if (['main','semi'].includes(d?.step.kind) && out.length) win += ` ${out.map(name).join(', ')} 님은 여기서 탈락입니다.`;
  if (!d) return { win, next: '결과를 확인한 뒤 대기실에서 다음 게임을 골라 주세요.' };
  if (d.champion) return { win: `오늘의 우승자는 ${name(d.champion)} 님입니다! 축하합니다.`, next: '이제 오늘의 기록을 함께 볼게요.' };
  if (d.step.kind === 'revivalGroup' && pub.result.res.revived?.length) win = pub.result.res.revived.map(name).join(', ') + ' 님이 부활했어요! 갬빗 5개를 받아요.';
  if (d.rest && Number.isFinite(d.until)) return { win, next: '최대 3분 쉽니다. 남은 참가자가 모두 준비하면 바로 이어갑니다.' };
  if (d.issue) return { win, next: d.issue };
  const next = d.next;
  if (next.kind === 'revive') return { win, next: '다음은 부활전입니다. 탈락한 분은 폰에서 참가 신청을 해 주세요.' };
  if (next.kind === 'tiebreak') return { win, next: namesOf(next, name) + ' 님의 네모 세기 3판 2선승 동점 판정을 시작합니다.' };
  if (next.kind === 'revivalGroup') return { win, next: (next.group + 1) + '조 ' + namesOf(next, name) + ' 님의 부활전을 시작합니다.' };
  if (next.kind === 'death') {
    const wait = next.queue?.length ? ` 대기 중인 분은 ${next.queue.map(id => name(id)).join(', ')} 님입니다.` : '';
    return { win, next: `데스매치에서 ${name(next.players[0])} 님과 ${name(next.players[1])} 님이 겨룹니다.${wait}` };
  }
  if (next.kind === 'prison') {
    const following = next.kind === d.step.kind;
    return { win, next: `${following ? '다음 감옥동 경기에 나갈 분은' : '감옥동으로 가실 분은'} ${namesOf(next, name)} 님입니다. ${next.left}명이 탈락합니다.` };
  }
  if (next.kind === 'final') {
    return { win, next: d.wins ? `현재 ${d.wins[0]} 대 ${d.wins[1]}입니다. 결승을 이어갈게요.` : `${namesOf(next, name)} 님, 이제 두 분의 결승전입니다!` };
  }
  return { win, next: `살아남은 ${next.players.length}명과 함께 ${next.round.no}라운드 ${place[next.kind]}를 시작할게요.` };
}

// 결과는 20초다. 마지막 판, 순위·탈락, 다음 행동에 한 박자씩 둔다.
// 긴 대기 명단은 결과 화면에 남겨 두고, 지금 겨룰 두 사람 또는 확인할 곳만 안내한다.
export function closingLines(pub, name, message) {
  const { win, next } = resultLine(pub, name);
  const d = pub.dealer, v = pub.game.view;
  const done = pub.game.id === 'two-thirds' && v.end === 'done'
    ? (v.round === 8 ? '여덟' : v.round === 10 ? '열' : v.round) + ' 판을 모두 마쳤습니다.' : '';
  let action = next;
  if (d && !d.issue && !d.champion) {
    const s = d.next;
    if (s.kind === 'prison') action = '다음은 감옥동입니다. 각자 폰에서 참가 여부를 확인해 주세요.';
    if (s.kind === 'death' && s.queue?.length) {
      action = `${name(s.players[0])} 님과 ${name(s.players[1])} 님의 데스매치입니다. 대기 순서는 화면을 봐 주세요.`;
    }
  }
  return [[message, done].filter(Boolean).join(' '), win, action].filter(Boolean);
}

export function resultBanner(pub, x) {
  const d = pub.dealer, line = resultLine(pub, x.name);
  if (d?.rest && Number.isFinite(d.until)) {
    const { players, ok } = d.rest;
    const button = players.includes(x.me)
      ? `<button class="btn primary" data-act="${pub.revivalRest ? 'revivalRestReady' : 'breakReady'}">${ok.includes(x.me) ? '준비 완료 (누르면 취소)' : '휴식 끝, 준비됐어요'}</button>`
      : x.me ? '관전 중' : '모두 준비하면 바로 이어 가요';
    if (d.step.kind === 'revivalGroup') {
      const restUntil = pub.revivalRest?.until || d.until;
      return `<div class="deal-result revival-rest" role="status"><span>${esc(line.win)} <strong>남은 사람 쉬는 시간 · ${timer(restUntil, x.now)}</strong> · 준비 ${ok.length} / ${players.length}명</span>${x.me ? `<span>${button}</span>` : ''}</div>`;
    }
    return `<div class="deal-result" role="status"><div>${esc(line.win)} <strong>중간 휴식 · ${timer(d.until, x.now)}</strong> 준비 ${ok.length} / ${players.length}명</div>${button}</div>`;
  }
  const who = seatLine(pub, x.me);
  // 작은 폰에서 순위표를 끝까지 내리지 않아도 현재 경기의 확정 순위와 다음 행동이 보인다.
  const rows = pub.result.res.rankings || [];
  const myRank = who && d.step.kind === 'main' && !pub.game?.view?.tieBreak ? rows.find(r => r.ids.includes(x.me))?.rank : null;
  const tied = myRank && rows.some(r => r.rank === myRank && (r.ids.length > 1 || !r.ids.includes(x.me)));
  const mine = (myRank ? (tied ? '공동 ' : '') + myRank + '위 · ' : '') + who;
  const out = pub.result.res.eliminated || [];
  const clock = d?.until ? `<span>${d.champion ? '기록 보기' : '다음 추첨'}까지 ${timer(d.until, x.now)}</span>` : d?.left ? '<span>자동 진행 멈춤</span>' : '';
  return `<div class="deal-result" role="status"><div${out.includes(x.me) ? ' class="just-out"' : ''}>${who ? `<b>${esc(mine)}</b>` : ''}<strong${out.length && !d?.champion ? ' class="with-out"' : ''}>${esc(line.win)}</strong> ${esc(line.next)}</div>${clock}</div>`;
}

function scoreVoice(text) {
  return text.replace(/(^|[^0-9])([0-9])점/g, (_, prefix, n) => prefix + '영일이삼사오육칠팔구'[n] + ' 점');
}

// 하나, 둘을 세는 표현과 순서를 구별한다. 새로 열어도 이미 흐른 시간을 더하지 않는다.
const ordinals = ['','첫','두','세','네','다섯','여섯','일곱','여덟','아홉','열','열한','열두','열세','열네','열다섯','열여섯','열일곱','열여덟','열아홉','스무'];
export function narration(id, v, message, now) {
  if (!['two-thirds', 'lone-number', 'trust-pairs', 'price-market', 'doubt-bet', 'bluff-relay'].includes(id)) return message;
  if (id === 'bluff-relay' || id === 'doubt-bet') {
    message = scoreVoice(message).replace(/(\d+)번(?=의 선언|,|부터)/g, (_, n) => n + '번 참가자');
  }
  const text = message.replace(/^(\d+)판/, (_, n) => (ordinals[n] || n) + ' 번째 판');
  if (v.phase !== 'show' || !v.until) return text;
  const sec = Math.ceil((v.until - now) / 1000);
  if (sec <= 3) return text;
  const next = v.po ? '다시 고르기' : Number.isInteger(v.round) && v.round === v.rounds ? '최종 결과 발표' : id === 'bluff-relay' ? '다음 차례' : '다음 판';
  return `${text} ${next}까지 ${sec}초입니다.`;
}
