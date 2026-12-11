// 결! 합! 방송식 설명 영상. 대본 순서는 방송 설명을 따른다: 정의 → 준비 → 합의 조건 → 진행(일어나는 순서) → 벌칙은 그 행동 바로 뒤 → 결 → 승리.
// 문장은 games/gyeol-hap.logic.js의 meta.rules·meta.detail(12.12-2)에서 가져왔다. 그림 색과 모양은 앱(games/gyeol-hap.view.js)과 같다.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
const local = new URL('../../games/gyeol-hap.logic.js', import.meta.url);
const REPO = process.env.REPO || (existsSync(local) ? fileURLToPath(new URL('../../', import.meta.url)) : '/home/claude/the-gambit/');
const { findSets, isSet } = await import(`${REPO.replace(/\/$/, '')}/games/gyeol-hap.logic.js`);

const FG = ['#2f6df6', '#e5383b', '#f4c20d'], BG = ['#ffffff', '#9aa0a6', '#15171c'];
const SHN = ['원', '삼각형', '사각형'], FGN = ['파랑', '빨강', '노랑'], BGN = ['흰색', '회색', '검정'];
// 시안(실제 화면판)에서 찍은 것과 같은 그림판. 합은 1·4·7, 1·5·9, 3·6·8 셋뿐이다.
const TILES = ['100', '200', '010', '202', '012', '002', '001', '021', '221'];
const SETS = findSets(TILES.map((c) => c.split('').map(Number)));
const key = (s) => s.join('·');
if (SETS.map(key).join(' ') !== '1·4·7 1·5·9 3·6·8') throw new Error(`합이 예상과 다름: ${SETS.map(key).join(' ')}`);
const codes = (ns) => ns.map((n) => TILES[n - 1].split('').map(Number));
if (!isSet(...codes([3, 6, 8])) || isSet(...codes([3, 6, 7]))) throw new Error('예시가 규칙과 어긋남');

function tileSvg(code) {
  const [a, b, c] = code.split('').map(Number);
  const paint = `fill="${FG[b]}" stroke="rgba(0,0,0,.45)" stroke-width="2"`;
  const shape = a === 0 ? `<circle cx="50" cy="50" r="29" ${paint}/>` : a === 1 ? `<polygon points="50,19 83,77 17,77" ${paint}/>` : `<rect x="23" y="23" width="54" height="54" ${paint}/>`;
  return `<svg viewBox="0 0 100 100"><rect x="1" y="1" width="98" height="98" rx="10" fill="${BG[c]}" stroke="#6b7280" stroke-width="2"/>${shape}</svg>`;
}
/** 속성 하나만 보여 주는 작은 그림: d = 0 모양, 1 도형 색, 2 배경 색 */
function glyph(d, v) {
  const svg = (inner) => `<svg viewBox="0 0 100 100">${inner}</svg>`;
  if (d === 0) {
    const p = 'fill="#d9dee8" stroke="rgba(0,0,0,.5)" stroke-width="4"';
    return svg(v === 0 ? `<circle cx="50" cy="50" r="38" ${p}/>` : v === 1 ? `<polygon points="50,10 92,88 8,88" ${p}/>` : `<rect x="14" y="14" width="72" height="72" ${p}/>`);
  }
  if (d === 1) return svg(`<circle cx="50" cy="50" r="38" fill="${FG[v]}" stroke="rgba(0,0,0,.5)" stroke-width="4"/>`);
  return svg(`<rect x="10" y="10" width="80" height="80" rx="14" fill="${BG[v]}" stroke="#8b93a1" stroke-width="6"/>`);
}
const ATTR = ['모양', '도형 색', '배경 색'];

const pawn = `<svg viewBox="0 0 130 184"><defs><linearGradient id="pg" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f4f7fc"/><stop offset="1" stop-color="#8d9ab3"/></linearGradient></defs>
<path d="M47 70 Q65 84 83 70 L103 152 H27 Z" fill="url(#pg)"/><rect x="14" y="148" width="102" height="24" rx="11" fill="url(#pg)"/>
<ellipse cx="65" cy="70" rx="27" ry="8" fill="#c3ccdb"/><circle cx="65" cy="40" r="29" fill="url(#pg)"/></svg>`;

export default {
  id: 'gyeol-hap-mg', title: '결! 합!', kicker: '게임 설명', audio: 'audio/gyeol-hap-mg',
  steps: ['정의', '준비', '합의 조건', '진행', '점수와 벌칙', '결', '승리'],
  // 첫 문장은 제목 프레임에서 말한다(YS 12-12: 처음엔 집중이 안 돼 있으니 게임 이름과 한 줄 정의를 크게)
  titleFrame: { tagline: '그림 아홉 장에서 <b>합</b>이 되는 세 장을<br>찾아야 하는 게임입니다', chips: ['2명', '1:1 대결', '10판'] },
  lines: [
    { step: 0, say: '결! 합!은 그림 아홉 장에서 합이 되는 세 장을 찾아야 하는 게임입니다.', hold: 0.5,
      subs: ['결! 합!은 그림 아홉 장에서', '합이 되는 세 장을 찾아야 하는 게임입니다'],
      shows: '제목 프레임. 흐린 배경 위에 게임 이름과 한 줄 정의가 크게 뜨고, 끝나면 배경이 선명해지며 그림 아홉 장이 보인다.' },
    { step: 1, say: '그림마다 모양, 도형 색, 배경 색이 있습니다.',
      subs: ['그림마다 모양, 도형 색, 배경 색이 있습니다'],
      shows: '그림판이 오른쪽으로 비키고, 3번 그림을 크게 꺼내 세 가지 속성을 하나씩 짚는다.' },
    { step: 2, say: '고른 세 장이 세 가지 각각에서 다 같거나 다 다르면 합입니다.',
      subs: ['고른 세 장이 세 가지 각각에서', '다 같거나 다 다르면 합입니다'],
      shows: '3·6·8번을 꺼내 모양, 도형 색, 배경 색을 한 줄씩 따진 뒤 "합!" 딱지를 찍는다.' },
    { step: 2, say: '두 장만 같은 것이 하나라도 있으면 합이 아닙니다.',
      subs: ['두 장만 같은 것이 하나라도 있으면', '합이 아닙니다'],
      shows: '8번을 7번으로 바꾼다. 도형 색 줄이 빨갛게 "두 장만 같음"이 되고 "합이 아님" 딱지가 찍힌다.' },
    { step: 3, say: '차례가 된 플레이어는 십 초 안에 합을 외치고 세 장을 고릅니다.',
      subs: ['차례가 된 플레이어는 10초 안에', '합을 외치고 세 장을 고릅니다'],
      shows: '그림판이 위로 작아지고 플레이어 둘이 나온다. 차례인 쪽에 10초 스톱워치가 돌고 "합!"과 고른 번호 깃발이 뜬다.' },
    { step: 4, say: '새 합이면 일 점을 얻고, 틀리거나 이미 나온 합이면 일 점을 잃습니다.',
      subs: ['새 합이면 1점을 얻고', '틀리거나 이미 나온 합이면 1점을 잃습니다'],
      shows: '왼쪽에 +1 딱지. 이어서 오른쪽이 부른 틀린 합과 이미 나온 합에 빨간 X가 쳐지고 −1 딱지가 붙는다.' },
    { step: 5, say: '남은 합이 없다고 보면 결을 외칩니다.',
      subs: ['남은 합이 없다고 보면 결을 외칩니다'],
      shows: '나온 합 세 개가 그림판 아래에 모이고, 차례인 쪽에서 "결!" 깃발이 뜬다.' },
    { step: 5, say: '맞으면 삼 점을 얻고 판이 끝나며, 합이 남아 있으면 일 점을 잃습니다.',
      subs: ['맞으면 3점을 얻고 판이 끝나며', '합이 남아 있으면 1점을 잃습니다'],
      shows: '+3 딱지와 "판 종료" 판. 이어서 합이 하나 남은 경우로 바뀌어, 결을 외친 쪽에 빨간 X와 −1 딱지가 붙는다.' },
    { step: 6, say: '열 판을 마쳤을 때 점수가 높은 플레이어가 승리합니다.', hold: 0.5,
      subs: ['열 판을 마쳤을 때', '점수가 높은 플레이어가 승리합니다'],
      shows: '판 표시 열 개가 차례로 켜지며 점수가 오르고, 점수가 높은 쪽에 금색 "승리" 딱지가 붙는다.' },
  ],

  stage(h) {
    const { S, at, a, show } = h;
    const css = [], el = [];
    let uid = 0;

    // ── 그림판 ──
    const TS = 108, GAP = 10, PADB = 16, BW = PADB * 2 + TS * 3 + GAP * 2;
    const B0 = { x: 640 - BW / 2, y: 128, s: 1 }, B1 = { x: 856, y: 128, s: 1 }, B2 = { x: 640 - (BW * 0.6) / 2, y: 96, s: 0.6 };
    const tx = (n) => PADB + ((n - 1) % 3) * (TS + GAP), ty = (n) => PADB + Math.floor((n - 1) / 3) * (TS + GAP);
    const hls = [];
    /** 그림판의 n번에 테두리를 t1~t2 동안 켠다 */
    const hl = (ns, t1, t2, c = '', stagger = 0.1) => ns.forEach((n, k) => hls.push(`<i class="hl ${c}" style="left:${tx(n) - 5}px;top:${ty(n) - 5}px;width:${TS + 10}px;height:${TS + 10}px;animation:${a('ringin', t1 + k * stagger, 0.4)},${a('out', t2, 0.2, 'ease', 'forwards')}"></i>`));
    /** 그림판에서 n번을 꺼내 (x, y)에 size 크기로 놓는다 */
    const fly = (n, B, x, y, size, t1, t2) => {
      const id = `fly${uid++}`, r = (TS * B.s) / size;
      css.push(`@keyframes ${id}{from{opacity:0;transform:translate(${B.x + tx(n) * B.s - x}px,${B.y + ty(n) * B.s - y}px) scale(${r})}15%{opacity:1}to{opacity:1;transform:none}}`);
      el.push(`<div class="fly" style="left:${x}px;top:${y}px;width:${size}px;height:${size}px;animation:${a(id, t1, 0.5, 'cubic-bezier(.3,.1,.2,1)')},${a('out', t2, 0.25, 'ease', 'forwards')}">${tileSvg(TILES[n - 1])}<b class="num">${n}</b></div>`);
    };

    // 1. 정의: 아홉 장이 나오고, 합이 되는 세 장
    const tFlip = at(0, '그림') - 0.25;

    // 2. 준비: 3번을 꺼내 속성 셋
    hl([3], S(1) + 0.35, S(2) - 0.05);
    fly(3, B1, 130, 176, 210, S(1) + 0.4, S(2));
    const [sh, fg, bg] = TILES[2].split('').map(Number);
    [[0, sh, SHN[sh], '모양'], [1, fg, FGN[fg], '도형'], [2, bg, BGN[bg], '배경']].forEach(([d, v, name, word], k) =>
      el.push(`<div class="attr" style="left:400px;top:${186 + k * 72}px;animation:${a('rise', Math.max(at(1, word), S(1) + 0.75 + k * 0.1), 0.35)},${a('out', S(2), 0.25, 'ease', 'forwards')}"><i class="g">${glyph(d, v)}</i><b>${ATTR[d]}</b><span>${name}</span></div>`));

    // 3·4. 합의 조건: 세 장을 꺼내 한 줄씩 따진다
    const PX = [200, 340, 480], PY = 128, PS = 124;
    const verdict = (vals) => { const n = new Set(vals).size; return n === 1 ? ['다 같음 ✓', 'ok'] : n === 3 ? ['다 다름 ✓', 'ok'] : ['두 장만 같음 ✗', 'bad']; };
    const rows = (ns, times, tOut) => codes(ns)[0].map((_, d) => {
      const vals = codes(ns).map((c) => c[d]);
      const [txt, c] = verdict(vals);
      return `<div class="row ${c}" style="top:${270 + d * 60}px;animation:${a('rise', times[d], 0.35)},${a('out', tOut, 0.25, 'ease', 'forwards')}"><b>${ATTR[d]}</b>${vals.map((v, k) => `<i class="g" style="left:${PX[k] + PS / 2 - 70 - 19}px">${glyph(d, v)}</i>`).join('')}<em>${txt}</em></div>`;
    }).join('');
    const tA = at(2, 0);
    hl([3, 6], tA, S(4) - 0.05, '', 0.12);
    hl([8], tA + 0.24, S(3) - 0.05);
    fly(3, B1, PX[0], PY, PS, tA + 0.05, S(4));
    fly(6, B1, PX[1], PY, PS, tA + 0.17, S(4));
    fly(8, B1, PX[2], PY, PS, tA + 0.29, S(3));
    const tR = at(2, '세 가지');
    el.push(rows([3, 6, 8], [tR, tR + 0.45, tR + 0.9], S(3)));
    el.push(`<b class="tag ok" style="left:402px;top:456px;${show(at(2, '합입니다'), S(3), 'stampc', 0.45)}">합!</b>`);
    const tB = at(3, 0);
    hl([7], tB + 0.1, S(4) - 0.05, 'bad');
    fly(7, B1, PX[2], PY, PS, tB + 0.1, S(4));
    el.push(rows([3, 6, 7], [tB + 0.35, tB + 0.47, tB + 0.59], S(4)));
    el.push(`<b class="tag bad" style="left:402px;top:456px;${show(at(3, '합이 아닙니다'), S(4), 'stampc', 0.45)}">합이 아님</b>`);

    // 5~9. 진행: 그림판은 위로, 아래에 플레이어 둘
    const L = 300, R = 980, PYT = 336, PW = 150, PH = 212;
    const tWrong = at(5, '틀리거나'), tAgain = at(5, '이미'), tLeft = at(7, '합이 남아');
    const tWin = at(8, '승리');
    // 차례인 쪽은 밝게, 아닌 쪽은 흐리게: 왼쪽 → 오른쪽 → 왼쪽 → 오른쪽 → (마지막) 이긴 쪽만 밝게
    const turns = [[S(4) + 0.9, 0], [tWrong, 1], [S(6), 0], [tLeft, 1], [S(8), 2], [tWin, 0]];
    [L, R].forEach((cx, k) => {
      const fx = turns.map(([t, who]) => a(who === k || who === 2 ? 'undim' : 'dimp', t, 0.3, 'ease', 'forwards')).join(',');
      const px = k === 0 ? cx + 84 : cx - 84 - 38;
      el.push(`<div class="who" style="animation:${fx}"><div class="pawn" style="left:${cx - PW / 2}px;top:${PYT}px;animation:${a('pop', S(4) + 0.3 + k * 0.12, 0.45)}">${pawn}</div>
        <i class="phone" style="left:${px}px;top:${PYT + 128}px;animation:${a('pop', S(4) + 0.42 + k * 0.12, 0.4)},${a('out', S(8), 0.25, 'ease', 'forwards')}"></i></div>`);
    });
    const glow = (cx, t1, t2) => el.push(`<i class="glow" style="left:${cx - 110}px;top:${PYT + 170}px;${show(t1, t2, 'fade', 0.3)}"></i>`);
    glow(L, S(4) + 0.9, tWrong); glow(R, tWrong, S(6)); glow(L, S(6), tLeft); glow(R, tLeft, S(8));
    const tap = (cx, k, t) => el.push(`<i class="tap" style="left:${(k === 0 ? cx + 84 : cx - 84 - 38) + 19}px;top:${PYT + 128 + 33}px;animation:${a('tap', t, 0.6, 'ease-out')}"></i>`);
    /** 외칠 때 머리 위에 튀는 선 */
    const spark = (cx, t) => el.push(`<svg class="spark" viewBox="0 0 80 40" style="left:${cx - 40}px;top:${PYT - 40}px;${show(t, t + 0.7, 'pop', 0.3)}"><path d="M14 34 L4 14 M40 30 V4 M66 34 L76 14" stroke="#ffc24d" stroke-width="6" stroke-linecap="round" fill="none"/></svg>`);
    /** 점수판: [[시각, 점수], …] */
    const score = (cx, list) => el.push(`<div class="score" style="left:${cx - 58}px;top:${PYT + 216}px;animation:${a('pop', list[0][0], 0.4)}">${list.map(([t, v], k) => `<b class="${v < 0 ? 'neg' : ''}" style="${show(t, list[k + 1] ? list[k + 1][0] : undefined, k ? 'pop' : 'fade', 0.3)}">${String(v).replace('-', '−')}</b>`).join('')}<span>점</span></div>`);
    /** 말 깃발. noAt이 있으면 그때 빨간 X가 붙고 어두워진다 */
    const flag = (side, row, html, t1, t2, c = '', noAt) => el.push(`<div class="flag ${side} ${c}" style="${side === 'l' ? `left:${L + 136}px` : `right:${1280 - R + 136}px`};top:${388 + row * 66}px;animation:${a('pop', t1, 0.35)}${noAt ? `,${a('nofl', noAt, 0.25, 'ease', 'forwards')}` : ''},${a('out', t2, 0.25, 'ease', 'forwards')}">${html}${noAt ? `<i class="xb" style="animation:${a('pop', noAt, 0.35)}">✕</i>` : ''}</div>`);
    const tagAt = (cx, text, c, t1, t2) => el.push(`<b class="pt ${c}" style="left:${cx}px;top:${PYT - 58}px;${show(t1, t2, 'stampc', 0.45)}">${text}</b>`);

    // 5. 차례, 10초, 합!, 세 장
    const tSw = at(4, '십 초') - 0.15, tHap = at(4, '합을'), tPick = at(4, '세 장을');
    const C = 2 * Math.PI * 20;
    css.push(`@keyframes pie{from{stroke-dasharray:0 ${C}}to{stroke-dasharray:${(C * 0.42).toFixed(1)} ${C}}}`);
    const nums = [10, 9, 8, 7, 6].map((n, k) => `<b style="${show(tSw + 0.45 + (k ? k * 1.0 : -0.45), tSw + 0.45 + (k + 1) * 1.0, k ? 'fade' : 'pop', k ? 0.15 : 0.4)}">${n}</b>`).join('');
    el.push(`<div class="sw" style="left:${L - PW / 2 - 24 - 124}px;top:${PYT + 26}px;${show(tSw, S(5), 'pop', 0.4)}"><svg viewBox="0 0 100 100"><rect x="44" y="2" width="12" height="12" rx="3" fill="#e9edf5"/><circle cx="50" cy="56" r="40" fill="#161b26" stroke="#e9edf5" stroke-width="6"/><circle cx="50" cy="56" r="20" fill="none" stroke="#ffc24d" stroke-width="40" transform="rotate(-90 50 56)" style="animation:${a('pie', tSw + 0.45, 4.2, 'linear')}"/></svg>${nums}<span>초</span></div>`);
    tap(L, 0, tHap - 0.1); tap(L, 0, tPick + 0.1); spark(L, tHap);
    flag('l', 0, '합!', tHap, tWrong, 'big');
    flag('l', 1, '3 · 6 · 8', tPick + 0.15, tWrong);
    hl([3, 6, 8], tPick + 0.2, tWrong, '', 0.1);

    // 6. +1, 그리고 틀린 합·이미 나온 합은 −1
    const tPlus = at(5, '일 점'), tMinus = at(5, '잃습니다') - 0.45;
    tagAt(L, '+1', 'ok', tPlus, tWrong + 0.2);
    tap(R, 1, tWrong + 0.1); tap(R, 1, tAgain + 0.1);
    flag('r', 0, `3 · 6 · 7<small>틀린 합</small>`, tWrong + 0.15, S(6), '', tWrong + 0.55);
    hl([3, 6, 7], tWrong + 0.2, tAgain, 'bad', 0.08);
    flag('r', 1, `3 · 6 · 8<small>이미 나온 합</small>`, tAgain + 0.15, S(6), '', tAgain + 0.55);
    hl([3, 6, 8], tAgain + 0.2, S(6), 'bad', 0.08);
    tagAt(R, '−1', 'bad', tMinus, S(6));

    // 나온 합 목록(그림판 아래)
    const CX0 = 443;
    el.push(`<span class="chiplab" style="left:${CX0}px;top:330px;${show(tPlus, S(8), 'fade', 0.3)}">나온 합</span>`);
    const chip = (k, text, t1, t2, c = '') => el.push(`<span class="chip ${c}" style="left:${CX0 + 90 + k * 104}px;top:330px;${show(t1, t2, 'pop', 0.35)}">${text}</span>`);
    chip(0, '3·6·8', tPlus, S(8));
    // 7. 남은 합이 없으면 결!
    const tGy = at(6, '결을');
    chip(1, '1·4·7', S(6) + 0.1, S(8)); chip(2, '1·5·9', S(6) + 0.28, tLeft);
    tap(L, 0, tGy - 0.1); spark(L, tGy);
    flag('l', 0, '결!', tGy, tLeft, 'big gy');
    // 8. 맞으면 +3, 판 종료. 합이 남아 있으면 −1
    const tP3 = at(7, '삼 점'), tEnd = at(7, '판이');
    tagAt(L, '+3', 'ok', tP3, tLeft);
    el.push(`<b class="plate" style="left:640px;top:${B2.y + (BW * B2.s) / 2}px;${show(tEnd, tLeft, 'stampc', 0.45)}">판 종료</b>`);
    chip(2, '?', tLeft + 0.15, S(8), 'left');
    tap(R, 1, tLeft + 0.3); spark(R, tLeft + 0.35);
    flag('r', 0, `결!<small>합이 남아 있음</small>`, tLeft + 0.35, S(8), 'big gy', tLeft + 0.8);
    const tM2 = at(7, '잃습니다') - 0.45;
    tagAt(R, '−1', 'bad', tM2, S(8));

    // 9. 열 판, 점수가 높은 쪽이 승리
    const tTen = at(8, 0), tHigh = at(8, '점수가');
    const step = (tHigh - tTen + 0.5) / 10;
    for (let k = 0; k < 10; k++) el.push(`<span class="round" style="left:${640 - 174 + (k % 5) * 72}px;top:${138 + Math.floor(k / 5) * 72}px;animation:${a('pop', S(8) + 0.1 + k * 0.03, 0.3)}"><b>${k + 1}</b><i style="animation:${a('fade', tTen + 0.15 + k * step, 0.15, 'ease')}">${k + 1}</i></span>`);
    el.push(`<span class="roundlab" style="left:640px;top:296px;${show(S(8) + 0.3, undefined, 'fadec', 0.3)}">10판</span>`);
    score(L, [[S(4) + 0.5, 0], [tPlus + 0.1, 1], [tP3 + 0.1, 4], [tTen + 0.15 + 3 * step, 7], [tTen + 0.15 + 6 * step, 9], [tTen + 0.15 + 9 * step, 12]]);
    score(R, [[S(4) + 0.6, 0], [tMinus + 0.1, -1], [tM2 + 0.1, -2], [tTen + 0.15 + 3 * step, 2], [tTen + 0.15 + 6 * step, 5], [tTen + 0.15 + 9 * step, 8]]);
    el.push(`<i class="glow gold" style="left:${L - 118}px;top:${PYT + 166}px;${show(tWin - 0.2, undefined, 'fade', 0.3)}"></i>`);
    el.push(`<b class="pt win" style="left:${L}px;top:${PYT - 64}px;${show(tWin, undefined, 'stampc', 0.5)}">승리</b>`);

    // 그림판(자리 옮김: 가운데 → 오른쪽 → 위 가운데 작게)
    const mv = h.moves('board', [B0, { ...B1, t: S(1) }, { ...B2, t: S(4) }]);
    css.push(mv.css);
    const tiles = TILES.map((code, k) => `<div class="tile" style="left:${tx(k + 1)}px;top:${ty(k + 1)}px;animation:${a('flip', tFlip + k * 0.07, 0.4, 'ease-out')}">${tileSvg(code)}<b class="num">${k + 1}</b></div>`).join('');
    const board = `<div class="boardpos" style="${mv.style}"><div class="board" style="animation:${a('pop', 0.15, 0.45)},${a('dim', tEnd, 0.3, 'ease', 'forwards')},${a('undim', tLeft, 0.3, 'ease', 'forwards')},${a('out', S(8), 0.3, 'ease', 'forwards')}">${tiles}${hls.join('')}</div></div>`;

    css.push(`
@keyframes stampc{0%{opacity:0;transform:translate(-50%,0) scale(1.8) rotate(-5deg)}60%{opacity:1;transform:translate(-50%,0) scale(.95)}100%{opacity:1;transform:translate(-50%,0) scale(1)}}
@keyframes fadec{from{opacity:0;transform:translate(-50%,0)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes tap{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}25%{opacity:.95}100%{opacity:0;transform:translate(-50%,-50%) scale(1.5)}}
@keyframes dimp{to{opacity:.4}}
@keyframes nofl{to{background:#4a2630;color:#e7b9bd}}
.boardpos{position:absolute;left:0;top:0;width:${BW}px;height:${BW}px;z-index:5}
.board{position:absolute;inset:0;border-radius:22px;background:linear-gradient(160deg,#34405a,#222b3e);border:1px solid #4a5876;box-shadow:0 16px 50px #000a}
.tile{position:absolute;width:${TS}px;height:${TS}px}.tile svg,.fly svg{display:block;width:100%;height:100%;filter:drop-shadow(0 2px 4px #0007)}
.num{position:absolute;left:4%;top:4%;min-width:22%;height:22%;display:flex;align-items:center;justify-content:center;font-weight:800;color:#fff;background:#2b2f38e6;border-radius:22%}
.tile .num{font-size:17px}.fly{position:absolute;z-index:8}.fly .num{font-size:19px}
.hl{position:absolute;border:5px solid var(--amber);border-radius:15px;box-shadow:0 0 0 3px #ffc24d33,0 0 20px #ffc24daa;z-index:3;opacity:0}
.hl.bad{border-color:var(--red);box-shadow:0 0 0 3px #ff5a5f33,0 0 20px #ff5a5faa}
.g{display:block}.g svg{display:block;width:100%;height:100%}
.attr{position:absolute;display:flex;align-items:center;gap:16px;height:58px;padding:0 22px 0 12px;border-radius:14px;background:var(--panel);border:1px solid var(--line);font-size:28px}
.attr .g{width:42px;height:42px}.attr b{font-weight:800;width:112px}.attr span{font-weight:700;color:#1c1300;background:var(--amber);border-radius:99px;padding:2px 16px;font-size:24px}
.row{position:absolute;left:70px;width:740px;height:50px;border-radius:12px;background:var(--panel);border:1px solid var(--line)}
.row b{position:absolute;left:18px;top:0;line-height:48px;font-size:24px;font-weight:800}.row .g{position:absolute;top:5px;width:38px;height:38px}
.row em{position:absolute;left:556px;top:0;line-height:48px;font-style:normal;font-size:23px;font-weight:800;color:var(--mint);white-space:nowrap}
.row.bad{background:#3a1c22;border-color:#8a343a}.row.bad em{color:var(--red)}
.tag{position:absolute;font-size:38px;font-weight:900;padding:4px 30px;border-radius:99px;white-space:nowrap;z-index:9;box-shadow:0 8px 26px #0009}
.tag.ok{background:var(--mint);color:#04170f}.tag.bad{background:var(--red);color:#1d0304}
.who{position:absolute;left:0;top:0}
.pawn{position:absolute;width:${PW}px;height:${PH}px;z-index:4;filter:drop-shadow(0 10px 16px #000a)}.pawn svg{display:block;width:100%;height:100%}
.phone{position:absolute;width:38px;height:66px;border-radius:9px;background:#0b0d12;border:3px solid #c9d2e2;box-shadow:0 6px 14px #0009;z-index:5}
.phone::after{content:"";position:absolute;left:5px;right:5px;bottom:7px;height:13px;border-radius:4px;background:var(--amber)}
.tap{position:absolute;width:70px;height:70px;border-radius:50%;background:#ffffff55;border:3px solid #fff;z-index:9;opacity:0}
.spark{position:absolute;width:80px;height:40px;z-index:6;opacity:0}
.glow{position:absolute;width:220px;height:56px;border-radius:50%;background:radial-gradient(ellipse,#ffc24dee 0%,#ffc24d66 45%,transparent 70%);z-index:3;opacity:0}
.glow.gold{background:radial-gradient(ellipse,#ffe07aff 0%,#ffc24d99 50%,transparent 72%);height:64px;width:236px}
.score{position:absolute;width:116px;height:48px;border-radius:13px;background:var(--panel);border:1px solid var(--line);z-index:4}
.score b{position:absolute;left:0;width:74px;text-align:right;top:0;line-height:46px;font-size:36px;font-weight:900;opacity:0}.score b.neg{color:var(--red)}
.score span{position:absolute;right:13px;top:0;line-height:48px;font-size:20px;font-weight:700;color:var(--dim)}
.flag{position:absolute;height:58px;display:flex;align-items:center;gap:12px;padding:0 20px;border-radius:12px;background:#6d5efc;color:#fff;font-size:31px;font-weight:800;white-space:nowrap;z-index:7;box-shadow:0 6px 18px #0008}
.flag.l{border-bottom-left-radius:0}.flag.r{border-bottom-right-radius:0}
.flag.big{font-size:36px;font-weight:900}.flag.gy{background:var(--amber);color:#1c1300}
.flag small{font-size:19px;font-weight:700;opacity:.9}
.xb{position:absolute;left:-17px;top:-17px;width:38px;height:38px;border-radius:50%;background:var(--red);color:#fff;font-style:normal;font-size:23px;font-weight:900;display:flex;align-items:center;justify-content:center;border:3px solid #fff;opacity:0}
.pt{position:absolute;font-size:36px;font-weight:900;padding:2px 22px;border-radius:99px;white-space:nowrap;z-index:9;box-shadow:0 6px 18px #0009}
.pt.ok{background:var(--mint);color:#04170f}.pt.bad{background:var(--red);color:#1d0304}
.pt.win{font-size:42px;padding:4px 30px;background:linear-gradient(#ffe08a,#f0a81e);color:#2a1a00;border:2px solid #fff3c4}
.chiplab{position:absolute;width:82px;height:36px;line-height:36px;text-align:right;font-size:19px;font-weight:700;color:var(--dim);z-index:6}
.chip{position:absolute;width:96px;height:36px;line-height:34px;text-align:center;border-radius:99px;font-size:22px;font-weight:800;background:var(--panel2);border:1px solid #4a5876;color:var(--ink);z-index:6}
.chip.left{border:2px dashed var(--amber);color:var(--amber);background:#2a2410;line-height:32px}
.plate{position:absolute;margin-top:-30px;font-size:38px;font-weight:900;padding:6px 26px;border-radius:12px;background:var(--amber);color:#1c1300;white-space:nowrap;z-index:10;box-shadow:0 10px 30px #000b}
.sw{position:absolute;width:124px;height:124px;z-index:6}.sw svg{display:block;width:100%;height:100%;filter:drop-shadow(0 6px 12px #0009)}
.sw b{position:absolute;left:0;width:100%;top:42px;text-align:center;font-size:40px;font-weight:900;line-height:1;color:#fff;text-shadow:0 1px 4px #000,0 0 8px #000;opacity:0}
.sw span{position:absolute;left:0;width:100%;top:84px;text-align:center;font-size:16px;font-weight:800;color:#fff;text-shadow:0 1px 3px #000}
.round{position:absolute;width:58px;height:58px;border-radius:50%;background:var(--panel);border:2px solid var(--line);z-index:4}
.round b,.round i{position:absolute;inset:-2px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:25px;font-weight:900;font-style:normal;color:#8b96aa}
.round i{background:var(--amber);color:#1c1300;opacity:0}
.roundlab{position:absolute;font-size:22px;font-weight:800;color:var(--dim);z-index:4}
`);
    return { css: css.join('\n'), html: board + el.join('\n') };
  },
};
