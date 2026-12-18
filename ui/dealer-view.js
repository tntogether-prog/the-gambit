import { esc, timer } from './dom.js';
import { summarize, prisonOut, seats, candidates, readPlan } from '../core/dealer.js';
import { GAMES } from '../core/registry.js';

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
    if (r.revive) { note = '패자부활전부터는 대기실에서 직접 진행해 주세요.'; break; }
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

export function drawHtml(d, x) {
  const { step, order, at } = d;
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
    <p class="deal-line">${esc(summarize(step))}</p>
    <h2>${size > 1 ? '마지막까지 남는 게임은?' : '조건에 맞는 게임이 하나예요'}</h2>
    <p class="hint">${step.kind === 'prison' || step.kind === 'death' || step.kind === 'final' ? esc(namesOf(step, x.name)) : '참가 인원과 탈락 조건을 확인했어요.'} ${route}</p>
    <ul class="deal-cards${size === 6 ? ' six' : ''}">${cards.join('')}</ul>
    <p class="deal-pick" style="animation-delay:${(size === 1 ? 400 : 5400) - elapsed}ms">이번 게임은 <strong>${esc(game(chosen))}</strong></p>
    ${d.issue ? `<p class="bad">${esc(d.issue)}</p>` : `<p class="hint">규칙 안내까지 ${timer(d.until, x.now)}</p>`}
  </section>`;
}

export function resultLine(pub, name) {
  const rows = (pub.result.res.rankings || []).filter(r => r.rank === 1);
  const first = rows.length === 1 && rows[0].ids.length === 1 ? name(rows[0].ids[0]) : null;
  const d = pub.dealer;
  // 실제로 확정한 탈락자만 호명한다. 결승 첫 패배나 판정 보류 때는 추측하지 않는다.
  const elim = d ? ['death', 'prison'].includes(d.step.kind) : pub.setup?.role === 'elim';
  const out = pub.result.res.eliminated || [];
  const win = elim && out.length
    ? `이번 경기에서 ${out.map(id => name(id)).join(', ')} 님이 탈락했습니다.`
    : first ? `${first} 님이 1위를 차지했습니다!` : '모두 수고하셨습니다.';
  if (!d) return { win, next: '결과를 확인한 뒤 대기실에서 다음 게임을 골라 주세요.' };
  if (d.champion) return { win: `오늘의 우승자는 ${name(d.champion)} 님입니다! 축하합니다.`, next: '이제 오늘의 기록을 함께 볼게요.' };
  if (d.issue) return { win, next: d.issue };
  const next = d.next;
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

export function resultBanner(pub, x) {
  const d = pub.dealer, line = resultLine(pub, x.name);
  const playing = d?.next?.players;
  const who = x.me && playing && !d.issue ? (playing.includes(x.me) ? '다음 게임에 참가해요' : d.next.queue?.includes(x.me) ? '데스매치 순서를 기다려 주세요' : '다음 게임은 관전해요') : '';
  const clock = d?.until ? `<span>${d.champion ? '기록 보기' : '다음 추첨'}까지 ${timer(d.until, x.now)}</span>` : d?.left ? '<span>자동 진행 멈춤</span>' : '';
  return `<div class="deal-result" role="status"><div><strong>${esc(line.win)}</strong> ${esc(line.next)} ${who ? `<b>${who}</b>` : ''}</div>${clock}</div>`;
}

// 딜러가 규칙을 읽고 한 가지 상황을 끝까지 설명한다. 개인별 선택이나 실제 판 결과를 가져오지 않는다.
export function exampleLines(id, n) {
  switch (id) {
    case 'price-market': return [
      '한 시장에 다섯 명이 모였다고 해 볼게요. 모두 가격을 8로 맞추자고 약속했어요.',
      '그런데 나만 몰래 7을 냈다면요? 내 가격이 가장 싸니까 내가 다섯 개를 전부 팔아요. 나는 35를 벌고, 나머지 네 명은 한 푼도 못 벌어요.',
      '다음 판에 두 사람이 최저가 6을 냈다면요? 다섯 개를 팔아 번 30을 그 두 사람이 15씩 나눠 가져요.',
    ];
    case 'two-thirds': return [
      '다 같이 낸 숫자의 평균이 60이라고 해 볼게요. 그 값의 3분의 2는 40이죠. 이게 이번 판 기준점이에요.',
      '내가 45를 냈다면 5만큼 빗나갔어요. 지난 판까지 벌점이 7점이면 이제 12점이에요.',
    ];
    case 'lone-number': return [
      `지금은 ${n}명이니까 1부터 ${n}까지 고를 수 있어요. 내가 혼자 2를 고르면 ${n - 1}점을 받아요.`,
      '그런데 딱 한 명만 더 2를 골라도 둘 다 0점이에요. 남들이 피할 만한 숫자를 생각해 보세요.',
    ];
    case 'trust-pairs': return [
      '서로 협력하자고 약속했다고 해 볼게요. 둘 다 지키면 나도 3점, 짝도 3점이에요.',
      '그런데 나만 약속을 어기면요? 나는 5점이고 짝은 0점이에요. 짝도 배신했다면 둘 다 1점씩 받아요.',
    ];
    case 'doubt-bet': return [
      `누군가 별이 ${n}개 이상이라고 선언했다고 해 볼게요. 나는 참에 1점을 걸었어요.`,
      `다 같이 가진 별이 딱 ${n}개라면 맞혀서 1점을 얻고, ${n - 1}개라면 틀려서 1점을 잃어요.`,
    ];
    case 'bluff-relay': return [
      '앞사람이 문을 건네면서 종이라고 말했어요. 내가 거짓이라고 맞히면 누가 그 문을 떠안을까요?',
      '거짓말한 사람이 떠안아요. 반대로 내가 믿어 버렸다면 내가 떠안고, 벌써 문이 한 장 있었다면 이번에 벌점 2점이 더 붙어요.',
    ];
    default: return [];
  }
}

export function exampleHtml(id, n) {
  const lines = exampleLines(id, n);
  return lines.length ? `<div class="rule-story"><b>예를 들어 볼게요</b><p>${lines.map(esc).join(' ')}</p></div>` : '';
}

export function readGuide(meta, n, rules, talkMs) {
  const story = exampleLines(meta.id, n);
  const end = talkMs ? `이제 ${talkMs === 120000 ? '2분' : Math.round(talkMs / 1000) + '초'} 동안 자유롭게 상의하세요. 준비가 되면 폰에서 알려 주세요.` :
    '설명을 마쳤습니다. 다 읽었으면 각자 폰에서 준비됐어요를 눌러 주세요.';
  const lines = [`${meta.name}. ${meta.summary}`, ...rules, ...(story.length ? ['그럼 예를 들어 볼게요.', ...story] : []), end];
  return story.length ? lines.map(scoreVoice) : lines;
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
