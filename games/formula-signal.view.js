// 수식 신호등 화면. 비밀식과 추측, 색 힌트는 각자의 폰에만 보이고, 공용 화면에는 누가 냈는지만 보인다. 게임이 끝나면 모두 공개한다.

import { esc, attr, timer, urgent, demoHtml } from '../ui/dom.js';
import { SIZE, SPARES, checkFormula, judge } from './formula-signal.logic.js';

const SHOW = { '-': '−', '*': '×', '/': '÷' };
const show = (ch) => SHOW[ch] || ch;
const COLOR = { G: 'g', Y: 'y', R: 'r' };

/** 아홉 칸 한 줄. text가 짧으면 남은 칸은 비워 둔다. fb가 있으면 칸마다 색을 칠한다. */
function rowHtml(text = '', fb = null, cls = '') {
  const cells = Array.from({ length: SIZE }, (_, i) => `<i class="fs-c ${fb ? COLOR[fb[i]] : ''} ${i === text.length && cls.includes('edit') ? 'cur' : ''}">${text[i] ? esc(show(text[i])) : ''}</i>`).join('');
  return `<div class="fs-row ${cls}">${cells}</div>`;
}

const legendHtml = () => `<div class="fs-legend"><span><i class="fs-c g"></i>자리와 글자가 맞음</span><span><i class="fs-c y"></i>글자는 있지만 자리가 다름</span><span><i class="fs-c r"></i>식에 없는 글자</span></div>`;

/** 추측 기록. 내지 못한 차례는 빈 줄로 남긴다. */
function histHtml(hist) {
  if (!hist.length) return '';
  return `<ol class="fs-hist">${hist.map((h) => `<li><span class="quiet">${h.r}</span>${h.g ? rowHtml(h.g, h.fb) : `<span class="hint">내지 못함 · 색 힌트 없음</span>`}</li>`).join('')}</ol>`;
}

const roundText = (v) => (v.phase === 'secret' ? '비밀식 정하기' : `${v.round} / ${v.maxRounds}차례`);
const WHY = { solved: '상대의 식을 맞혔습니다', green: '12차례 동안 한 번에 받은 초록이 더 많았습니다', both: '초록 수가 같아 초록과 노랑을 합친 수로 가렸습니다', lot: '초록과 노랑 수가 모두 같아 추첨했습니다' };

function statusText(v, x) {
  if (v.phase === 'over') return `<span><b>${esc(v.names[v.winner])}</b> 승리 · ${WHY[v.why]}</span>`;
  const again = v.last && v.last.match === v.match - 1 && v.phase === 'secret' ? `<span class="tag hot">둘 다 ${v.last.round}차례에 맞혀 새 식으로 다시 합니다</span>` : '';
  if (v.phase === 'secret') return `${again}<span>아홉 칸짜리 참인 수식을 각자 몰래 정하세요</span>${timer(v.deadline, x.now, 'xl')}`;
  return `<span>상대의 식을 추측해 아홉 칸을 내세요</span>${timer(v.deadline, x.now, 'xl')}`;
}

function sidesHtml(v, x) {
  const what = (id) => {
    if (v.phase === 'over') return v.winner === id ? '승리' : '';
    if (v.phase === 'secret') return v.done[id] ? '식 잠금 완료' : '식을 정하는 중';
    return v.done[id] ? '추측 제출 완료' : '생각하는 중';
  };
  return `<div class="duel">${v.pids.map((id) => `<div class="side ${v.phase !== 'over' && !v.done[id] ? 'cur' : ''} ${id === x.me ? 'me' : ''}">
    <span class="who">${esc(v.names[id])}</span><span class="fs-state ${v.done[id] && v.phase !== 'over' ? 'ok' : ''}">${what(id)}</span></div>`).join('<span class="vs">:</span>')}</div>`;
}

/** 끝난 뒤: 두 사람의 비밀식과 추측 기록을 모두 공개한다. */
function revealHtml(v) {
  if (v.phase !== 'over') return '';
  return `<div class="fs-reveal">${v.pids.map((id) => {
    const foe = v.pids.find((p) => p !== id);
    return `<div class="panel"><h4>${esc(v.names[id])} 님의 추측 · 맞혀야 했던 식(${esc(v.names[foe])} 님${v.spare[foe] ? ', 딜러가 정해 준 식' : ''})</h4>${rowHtml(v.secret[foe], 'GGGGGGGGG')}
      ${histHtml(v.hist[id]) || '<p class="hint">낸 추측이 없습니다</p>'}<p class="hint">한 번에 받은 최고 초록 ${v.best[id].g}개 · 초록+노랑 ${v.best[id].gy}개</p></div>`;
  }).join('')}</div>`;
}

export function publicHtml(v, x) {
  const body = v.phase === 'over' ? revealHtml(v)
    : `<div class="panel center"><p class="hint">비밀식과 추측, 색 힌트는 각자의 폰에만 보입니다. 게임이 끝나면 모두 공개합니다.</p>${legendHtml()}</div>`;
  return `<header class="g-head"><h2>수식 신호등</h2>${v.match > 1 ? `<span class="pill">${v.match}번째 판</span>` : ''}<span class="pill">${roundText(v)}</span></header>
    <p class="status">${statusText(v, x)}</p>${v.phase === 'over' ? '' : sidesHtml(v, x)}${body}`;
}

/** 공용 화면의 "대신 진행" 버튼: 5분을 다 기다리지 않고 지금 단계를 닫는다. 아직 내지 않은 사람은 시간 초과로 처리되므로 두 번 눌러야 실행된다. */
export function forceInfo(v) {
  if (v.phase === 'secret') return { label: '지금 마감 (안 낸 사람은 딜러 식)', confirm: true };
  if (v.phase === 'guess') return { label: '이 차례 지금 마감', confirm: true };
  return null;
}

export const localKey = (v) => `fs:${v.match}:${v.phase}:${v.round}`;

export function reduceLocal(local, msg) {
  const s = local.s || '';
  if (msg.k === 'c') return { s: s.length >= SIZE ? s : s + msg.c };
  if (msg.k === 'bs') return { s: s.slice(0, -1) };
  return { s: '' };
}

/** 글자판: 숫자 열 개와 기호 여섯 개, 지우기 두 개를 여섯 칸씩 세 줄로 놓는다. */
function keysHtml() {
  const key = (c) => `<button class="key" data-ui='${attr({ k: 'c', c })}'>${show(c)}</button>`;
  return `<div class="keypad fs-keys">${['1', '2', '3', '4', '5'].map(key).join('')}<button class="key" data-ui='${attr({ k: 'bs' })}'>←</button>
    ${['6', '7', '8', '9', '0'].map(key).join('')}<button class="key word" data-ui='${attr({ k: 'clr' })}'>지움</button>
    ${['+', '-', '*', '/', '=', '^'].map(key).join('')}</div>`;
}

export function phoneHtml(v, pv, x) {
  const head = `<p class="status"><span class="pill">${roundText(v)}</span>${statusText(v, x)}</p>`;
  const mine = pv.secret ? `<p class="hint center">내 비밀식 <b class="fs-mine">${esc([...pv.secret].map(show).join(''))}</b>${pv.spare ? ' · 시간 안에 내지 못해 딜러가 정해 준 식입니다' : ''}</p>` : '';
  if (v.phase === 'over') return `${head}${revealHtml(v)}`;
  const s = x.local.s || '';
  if (v.phase === 'secret') {
    if (pv.secret) return `${head}${sidesHtml(v, x)}<div class="panel center"><p class="big">비밀식을 잠갔습니다</p>${rowHtml(pv.secret)}<p class="hint">상대가 식을 정하면 바로 시작합니다</p></div>`;
    const check = checkFormula(s);
    const note = s.length === 0 ? '참인 식을 아홉 칸에 딱 맞게 만드세요. 예: 12+3=10+5' : check.ok ? `참인 식입니다 (값 ${check.values[0]})` : check.error;
    return `${head}${urgent(v.deadline)}${rowHtml(s, null, 'edit')}
      <p class="hint center ${s.length === SIZE && !check.ok ? 'bad' : ''}">${esc(note)}</p>
      <button class="btn primary wide" ${check.ok && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'secret', m: v.match, f: s })}' data-clear="1">이 식으로 잠그기</button>
      ${keysHtml()}<p class="hint center">잠근 뒤에는 바꿀 수 없습니다. 5분 안에 잠그지 못하면 딜러가 식을 정해 줍니다.</p>${sidesHtml(v, x)}`;
  }
  // 추측 단계의 폰: 기록이 열두 줄까지 쌓여도 글자판이 한 화면에 들어오도록 머리말을 한 줄로 줄인다
  const slim = `<p class="status"><span class="pill">${roundText(v)}</span><span class="hint">남은 시간</span>${timer(v.deadline, x.now)}</p>`;
  const hist = histHtml(pv.hist);
  if (pv.guess) return `${slim}${hist}<div class="fs-pending">${rowHtml(pv.guess)}</div><div class="panel center"><p>추측을 냈습니다 · 상대가 내면 색이 나옵니다</p></div>${legendHtml()}${mine}${sidesHtml(v, x)}`;
  return `${slim}${urgent(v.deadline)}${hist}${rowHtml(s, null, 'edit')}
    <button class="btn primary wide" ${s.length === SIZE && !x.busy ? '' : 'disabled'} data-send='${attr({ t: 'guess', m: v.match, r: v.round, g: s })}' data-clear="1">${s.length === SIZE ? '이 추측 내기' : `아홉 칸을 채우세요 (${s.length}/${SIZE})`}</button>
    ${keysHtml()}${legendHtml()}${mine}${sidesHtml(v, x)}`;
}

// 규칙 안내의 움직이는 예시. B가 숨긴 식을 A가 맞혀 가는 모습을 규칙 파일의 checkFormula·judge로 계산해 보여 준다.
// 예시 식은 딜러용 예비식(SPARES)이 아닌 것을 쓴다(예비식을 미리 보여 주지 않으려고).
const DEMO_SECRET = '13+4=20-3';
const DEMO_GUESSES = ['10+7=24-7', '13+3=23-3', DEMO_SECRET];

/** 칸만 채운 줄 위에 색이 칠해진 줄을 겹쳐 두고, 장면 중간에 색 줄로 바꾼다. */
const colorRow = (g, fb) => `<div class="demo-stack"><div class="demo-out">${rowHtml(g)}</div><div class="demo-late">${rowHtml(g, fb)}</div></div>`;
const COUNT = { G: '초록', Y: '노랑', R: '빨강' };
const countText = (fb) => Object.keys(COUNT).map((c) => [c, [...fb].filter((f) => f === c).length]).filter(([, n]) => n).map(([c, n]) => `${COUNT[c]} ${n}`).join(' · ');

export function rulesHtml() {
  const ok = checkFormula(DEMO_SECRET), wrong = '13+4=20-2', no = checkFormula(wrong);
  if (!ok.ok || no.ok || SPARES.includes(DEMO_SECRET)) throw new Error('수식 신호등 예시: 비밀식이 어긋남');
  const fbs = DEMO_GUESSES.map((g) => judge(DEMO_SECRET, g));
  if (fbs[2] !== 'G'.repeat(SIZE) || !['G', 'Y', 'R'].every((c) => fbs[0].includes(c))) throw new Error('수식 신호등 예시: 색이 어긋남');
  const label = (text, cls = '') => `<p class="fs-demo-label ${cls}">${text}</p>`;
  const secret = `${label('B의 비밀식 · A에게는 안 보임')}<div class="fs-demo-secret">${rowHtml(DEMO_SECRET)}</div>`;
  const guess = (k, after) => `${secret}${label(`A의 추측 ${k + 1}`)}${colorRow(DEMO_GUESSES[k], fbs[k])}${label(after, 'demo-after strong')}`;
  return demoHtml([
    { caption: '아홉 칸에 딱 맞는 참인 식을 몰래 정합니다. 양쪽 값이 다르면 잠글 수 없습니다.',
      html: `${label('B가 정한 비밀식')}${rowHtml(DEMO_SECRET)}${label(`참인 식 (양쪽 모두 ${ok.values[0]})`, 'ok')}<div class="demo-late">${rowHtml(wrong)}${label(esc(no.error), 'bad')}</div>` },
    { caption: '추측을 내면 칸마다 색으로 답이 옵니다. 추측은 참인 식이 아니어도 됩니다.',
      html: `${guess(0, countText(fbs[0]))}${legendHtml()}` },
    { caption: '식에 3이 둘뿐이고 둘 다 초록이라, 나머지 3은 노랑이 아닌 빨강입니다.',
      html: guess(1, countText(fbs[1])) },
    { caption: '아홉 칸 모두 초록이면 승리입니다. 같은 차례에 둘 다 맞히면 다시 합니다.',
      html: guess(2, 'A 승리') },
  ], { sec: 4.2 });
}
