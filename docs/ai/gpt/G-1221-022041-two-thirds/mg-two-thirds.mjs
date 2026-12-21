// 평균의 3분의 2 방송식 설명 영상(시범 한 편, 2026-12-20). 7판 검토본은 장면표에 맞춰 재생한다.
// 순서: 목표(제목 프레임) → 내는 법(몰래, 시간 끝이면 101점) → 가상 한 판(여덟 명, 평균 60, 기준점 40, 나 45 → 5점, 35도 5점)
//       → 쌓이는 벌점(7 + 5 = 12) → 승리(합계가 가장 적은 사람) → 매 판 대화와 제출, 30초 경고 → 첫 판 전 자유 상의.
// 장면마다 고정 이름(key)과 보여 줄 이름(name)을 둔다. 장면이 늘거나 순서가 바뀌어도 피드백·음성 파일은 key로 찾는다.
// 예시 숫자는 앱의 규칙 안내(games/two-thirds.view.js의 DEMO)와 같다. 실제 채점 함수로 다시 계산해 어긋나면 멈춘다.
import { pathToFileURL } from 'node:url';
import { kit, pawnSvg } from './mg-kit.mjs';
const REPO = (process.env.REPO || process.cwd()).replace(/\\/g,'/').replace(/\/$/, '');
const T = await import(pathToFileURL(`${REPO}/games/two-thirds.logic.js`).href);

// ── 예시 한 판: 자리 순서(왼쪽부터)의 숫자. 넷째 자리가 "나"(45) ──
const VALS = [70, 35, 90, 45, 60, 75, 40, 65];
const ME = 3, MINE = VALS[ME], OTHER = 35, BEFORE = 7;
const players = VALS.map((_, i) => ({ id: 'p' + i, name: String.fromCharCode(65 + i) }));
const st = T.createState({ players, seed: 1, now: 0 });
const act = (pid, x) => { const r = T.applyAction(st, pid, x, { now: 1000 }); if (!r.ok) throw new Error(`예시 채점: ${r.error}`); };
act('@host', { t: 'force' });                                   // 첫 판 열기
VALS.forEach((x, i) => act('p' + i, { t: 'pick', r: 1, x }));   // 모두 내면 바로 공개
const R1 = st.hist[0];
const pts = (x) => T.scaledDist(x, R1.n, R1.sum) / T.UNIT;
const SUM = R1.sum, N = R1.n, AVG = SUM / N, TARGET = (AVG * 2) / 3, D = pts(MINE);
if (SUM !== 480 || N !== 8 || AVG !== 60 || TARGET !== 40 || D !== 5 || pts(OTHER) !== 5 || pts(TARGET) !== 0 || T.MISS !== 101) throw new Error('예시가 규칙과 어긋남');
// 시간·판 수·상의 시간은 앱 설정과 같아야 한다
const { CONFIG } = await import(pathToFileURL(REPO + '/config.js').href);
const CFG = CONFIG.games['two-thirds'];
if (CFG.pickMs !== 150000 || CFG.rounds !== 10 || CFG.minPickMs !== 0 || CFG.talkMs !== 300000 || !CFG.talkAllReady) {
  throw new Error('상의 시간·시작 조건·제출 시간·판 수를 확인하세요.');
}
// 미제출과 정상 제출이 같은 지난 벌점에서 서로 다른 합계로 끝나는지 실제 두 판으로 확인한다.
for (const submit of [false, true]) {
  const a = T.createState({ players, seed: 1, now: 0 });
  const expire = id => T.onTimer(a, id, { now: a.until });
  const play = xs => xs.forEach((x, i) => {
    if (x === null) return;
    const result = T.applyAction(a, 'p' + i, { t: 'pick', r: a.round, x }, { now: a.openAt + 2000 });
    if (!result.ok) throw new Error(result.error);
  });
  expire('go');
  play([70, 35, 88, 47, 60, 75, 40, 65]);
  if (a.phase === 'pick') expire('p1');
  if (a.dist.p3 !== BEFORE * T.UNIT) throw new Error('지난 판 합계가 다릅니다.');
  expire('s1');
  play(VALS.map((x,i) => !submit && i === ME ? null : x));
  if (a.phase === 'pick') expire('p2');
  const r = a.hist[1];
  if (r.n !== (submit ? 8 : 7) || r.sum !== (submit ? 480 : 435) ||
      r.xs[ME] !== (submit ? MINE : null) || a.dist.p3 !== (submit ? 12 : 108) * T.UNIT) {
    throw new Error('두 예시의 합계가 다릅니다.');
  }
}
const SORTED = VALS.slice().sort((a, b) => a - b);
// 자막 칸이 flex라 강조 글자(<b>, <i>) 앞뒤 띄어쓰기가 접힌다. 한 겹 감싸 띄어쓰기를 지킨다.
const wrapSubs = (lines) => lines.map((l) => ({ ...l, subs: l.subs.map((x) => `<span>${x}</span>`) }));

export default {
  id: 'two-thirds-mg', title: '평균의 3분의 2', kicker: '게임 설명', audio: 'audio/two-thirds-7',
  // 무음 시연은 장면표의 길이를 쓴다. 별도 음성 파일이 있는 경우는 실제 길이를 쓴다.
  rate: 6.0, pad: 0.43, open: 0.50, close: 0.48,
  steps: ['목표', '내는 법', '가상 한 판', '쌓이는 벌점', '승리', '마감 안내', '첫 상의'],
  titleFrame: { tagline: '기준점에 <b>가까운 숫자</b>를 내서<br>벌점을 적게 모아야 하는 게임입니다', chips: ['① 숫자를 몰래 낸다', '② 기준점에서 먼 만큼 벌점', '③ 열 판 합계가 가장 적으면 승리'] },
  lines: wrapSubs([
    { key: 'goal', name: '목표', step: 0,
      say: '평균의 삼분의 이. 기준점에 가까운 숫자를 내서, 벌점을 적게 모아야 하는 게임입니다.',
      subs: ['평균의 3분의 2', '기준점에 가까운 숫자를 내서 벌점을 적게 모아야 하는 게임입니다'],
      shows: '제목 프레임. 흐린 배경 위에 게임 이름과 한 줄 정의, 흐름 세 단계(몰래 낸다 → 먼 만큼 벌점 → 합계가 가장 적으면 승리)가 뜨고, 걷히면 플레이어 여덟 명이 보인다.' },
    { key: 'pick', name: '몰래 내기', step: 1,
      say: '매 판, 영부터 백까지 숫자 하나를 몰래 고릅니다. 한 번 확정하면 바꿀 수 없습니다.',
      subs: ['매 판 0부터 100까지 숫자 하나를 <b>몰래</b> 고릅니다', '한 번 확정하면 바꿀 수 없습니다'],
      shows: '넷째 사람에 "나" 표시. 가운데 내 폰에 45를 쳐서 확정하고, 여덟 명 옆에 숫자가 가려진 카드(?)가 하나씩 생긴다. 폰 옆에 "한 번 확정하면 바꿀 수 없음" 알림.' },
    // 4판. 실제 제출값과 누적 벌점을 다른 예시로 구분한다.
    { key: 'timeout', name: '미제출 · 7점에서 108점', step: 1,
      say: '이 분 삼십 초 안에 내지 않으면 평균 계산에서 빠집니다. 지난 판까지 칠 점이었다면, 벌점 백일 점을 더해 총 백팔 점이 됩니다.',
      subs: ['2분 30초 안에 내지 않으면 <b>평균 계산에서 빠집니다</b>', '지난 판까지 7점이었다면', '벌점 <i class="bad">101점</i>을 더해 총 <b>108점</b>이 됩니다'],
      shows: '시간 안에 확정하지 않은 예시. 미제출자는 평균에서 빠지고, 지난 판까지 7점에 이번 판 벌점 101점을 더해 108점이 된다. 8명 전원의 결과와 기준점 40은 다음 예시에서만 보여 준다.' },
    { key: 'dots', name: '점으로만 공개', step: 2,
      say: '이번에는 여덟 명이 모두 숫자를 냈습니다. 결과는 바로 공개되지만, 이름 없이 점으로만 보입니다.',
      subs: ['이번에는 여덟 명이 모두 숫자를 냈습니다', '결과는 바로 공개되지만 이름 없이 <b>점으로만</b> 보입니다'],
      shows: '0~100 수직선이 생기고 여덟 장의 카드가 날아가 점 여덟 개가 된다. 사람들은 흐려진다. 내 점만 초록과 "나" 표시(설명용이라고 밝힘).' },
    { key: 'mean', name: '평균 60', step: 2,
      say: '여덟 숫자를 모두 더해 여덟으로 나누면 평균은 육십입니다.',
      subs: ['여덟 숫자를 모두 더해 여덟으로 나누면', '평균은 <b>60</b>입니다'],
      shows: `점 아래에 숫자가 잠깐 보이고, 위에 "${SORTED.join(' + ')} = ${SUM}", 이어서 "${SUM} ÷ ${N} = 평균 ${AVG}". 수직선 ${AVG} 자리에 파란 "평균 ${AVG}" 표시.` },
    { key: 'target', name: '기준점 40', step: 2,
      say: '평균의 삼분의 이인 사십이 이번 판의 기준점입니다.',
      subs: ['평균의 3분의 2인 <b>40</b>이', '이번 판의 기준점입니다'],
      shows: `"${AVG} ÷ 3 × 2 = 기준점 ${TARGET}" 줄이 생기고, 수직선 ${TARGET} 자리에 노란 "기준점 ${TARGET}" 표시.` },
    { key: 'mine', name: '내 벌점 5점', step: 2,
      say: '저는 사십오를 냈습니다. 기준점보다 오만큼 높아서 벌점은 오 점입니다.',
      subs: ['저는 <b>45</b>를 냈습니다', '기준점보다 <i class="bad">5</i>만큼 높아서 벌점은 <i class="bad">5점</i>입니다'],
      shows: `내 점(45)에 테두리. 기준점 40과 45 사이에 빨간 막대와 "5". 위에 "${MINE} − ${TARGET} = 벌점 ${D}점".` },
    // "내가 35를 냈어도"라고 하면 안 된다: 나만 45에서 35로 바꾸면 합이 470, 기준점이 약 39.17로 같이 움직여 벌점은 약 4.17이다(G-1220-152937).
    // 그래서 같은 판에 실제로 35를 낸 다른 사람을 가리킨다. 내 점은 45에 그대로 둔다.
    { key: 'mirror', name: '35를 낸 사람도 5점', step: 2,
      say: '같은 판에 삼십오를 낸 사람은 어떨까요? 기준점보다 오만큼 낮아서 벌점은 똑같이 오 점입니다.',
      subs: ['같은 판에 <b>35</b>를 낸 사람은 어떨까요?', '기준점보다 <i class="bad">5</i>만큼 낮아서 벌점은 똑같이 <i class="bad">5점</i>입니다'],
      shows: `35 점에 테두리와 "다른 사람" 표시. 내 점은 45에 그대로. 35와 40 사이에도 같은 길이 막대와 "5"가 생겨 양쪽 막대가 나란히 보인다. "${TARGET} − ${OTHER} = 벌점 ${pts(OTHER)}점" 줄이 더해진다.` },
    { key: 'total', name: '제출과 미제출 비교', step: 3,
      say: '지난 판까지 칠 점이었다면, 이번 판 오 점을 더해 합계는 십이 점입니다.',
      subs: [`지난 판까지 ${BEFORE}점이었다면`, `이번 판 ${D}점을 더해 합계는 <b>${BEFORE + D}점</b>입니다`],
      shows: '지난 판까지 7점인 두 경우를 나란히 비교한다. 45를 냈을 때는 벌점 5점을 더해 12점. 내지 않았다면 벌점 101점을 더해 108점. 합산은 각각 따로 한다.' },
    { key: 'win', name: '승리', step: 4,
      say: '열 판이 끝나면 순위를 공개합니다. 벌점 합계가 가장 적은 사람이 이깁니다.',
      subs: ['<b>열 판</b>이 끝나면 순위를 공개합니다', '벌점 합계가 <b>가장 적은</b> 사람이 이깁니다'],
      shows: '판 표시 열 개가 차례로 켜진 뒤, "예시: 세 사람의 최종 합계" 아래 52·71·38점이 뜨고 가장 적은 38점에 금색 "승리". "합계가 적을수록 앞섭니다" 알림.' },
    { key: 'deadline', name: '매 판 2분 30초 · 마감 안내', step: 5,
      say: '매 판 이 분 삼십 초 동안 대화하면서 언제든 숫자를 낼 수 있습니다. 삼십 초가 남으면 공용 화면에서 한 번 알려 드립니다. 아직 내지 않은 분의 휴대폰에도 알림이 뜹니다.',
      subs: ['매 판 <b>2분 30초</b> 동안 대화하면서 언제든 숫자를 낼 수 있습니다', '<b>30초</b>가 남으면 공용 화면에서 한 번 알려 드립니다', '아직 내지 않은 분의 <b>휴대폰에도 알림</b>이 뜹니다'],
      shows: '시계를 2:30에서 0:30으로 건너뛴다. 공용 화면은 한 번 말하고, 미제출자의 폰에만 경고가 뜬다. 모두 확정하면 바로 공개한다.' },
    { key: 'talk', name: '첫 판 전 자유 상의 5분', step: 6,
      say: '첫 판 전에는 오 분 동안 자유롭게 이야기를 나눠 보세요. 혼자 판단할까요? 함께 의논할까요? 아니면 다른 사람을 헷갈리게 해 볼까요? 자신만의 전략을 세워 보세요. 모두 준비되면 바로 시작합니다.',
      subs: ['첫 판 전에는 <b>5분</b> 동안 자유롭게 이야기를 나눠 보세요', '혼자 판단할까요?', '함께 의논할까요?', '아니면 다른 사람을 헷갈리게 해 볼까요?', '자신만의 전략을 세워 보세요', '모두 준비되면 <b>바로 시작</b>합니다'],
      shows: '첫 판 전 시계가 5:00에서 출발한다. 혼자 판단하기, 함께 의논하기, 상대를 헷갈리게 하기 중 무엇이든 가능하다. 여덟 명이 모두 준비하면 바로 시작한다.' },
  ]),

  stage(h) {
    const { S, at, a, show } = h;
    const k = kit(h, { L: 250, R: 1030 });
    const { el, css } = k;
    const X = (v) => 140 + v * 10, LY = 500;                         // 수직선: 0 → x 140, 100 → x 1140
    const PX = (i) => 640 + (i - 3.5) * 130, PT = 124, PW = 70, PH = 99;   // 여덟 명 줄
    const ME_SVG = (id) => pawnSvg(id, '#e2fff3', '#2f9f75', '#a5e8cc');
    const out = (t, d = 0.25) => a('out', t, d, 'ease', 'forwards');

    // ── 여덟 명(제목 프레임 뒤 배경, 2~4장면) ──
    const tDim = at(3, '이름'), tPawnsOut = S(4);
    VALS.forEach((_, i) => el.push(`<div class="pw" style="left:${PX(i) - PW / 2}px;top:${PT}px;width:${PW}px;height:${PH}px;animation:${a('pop', 0.3 + i * 0.05, 0.4)},${a('dimp', tDim, 0.4, 'ease', 'forwards')},${out(tPawnsOut)}">${i === ME ? ME_SVG('pwme') : pawnSvg('pw' + i)}</div>`));
    el.push(`<b class="metag" style="left:${PX(ME)}px;top:${PT - 30}px;animation:${a('popc', S(1) + 0.15, 0.35)},${a('dimp', tDim, 0.4, 'ease', 'forwards')},${out(tPawnsOut)}">나</b>`);

    // ── 2. 내 폰에 45를 쳐서 확정, 모두 가린 카드를 낸다 ──
    const PHX = 520, PHY = 270, PHW = 240, PHH = 300;
    const tT1 = at(1, '숫자') - 0.25, tT2 = tT1 + 0.4, tTap = Math.max(tT2 + .35, at(1, '몰래'));
    const ph1 = h.moves('ph1', [{ x: PHX, y: PHY }, { t: S(2) + 0.05, x: PHX - 270, y: PHY, dur: 0.5 }]);   // 3에서 왼쪽으로 물러난다
    css.push(ph1.css);
    el.push(`<div class="mvw low" style="${ph1.style}"><div class="ph" style="position:relative;width:${PHW}px;height:${PHH}px;animation:${a('pop', S(1) + 0.1, 0.4)},${a('dimp', S(2) + 0.05, 0.5, 'ease', 'forwards')},${out(S(3))}">
      <p class="ph-h">나 · 내 폰</p>
      <div class="ph-in"><b style="${show(tT1, tT2, 'fade', 0.12)}">4</b><b style="${show(tT2, undefined, 'fade', 0.12)}">45</b></div>
      <p class="ph-c">0 ~ 100 사이 정수</p>
      <p class="ph-btn">이 숫자로 확정<span style="${show(tTap + 0.15, undefined, 'fade', 0.2)}">확정 ✓</span></p></div></div>`);
    k.note(PHX + PHW + 150, PHY + 225, '한 번 확정하면 바꿀 수 없음', at(1, '한 번'), S(2));
    el.push(`<i class="tap" style="left:${PHX + PHW / 2}px;top:${PHY + 244}px;animation:${a('tap', tTap, 0.6, 'ease-out')}"></i>`);
    const ORDER = [5, 1, 7, 0, 6, 2, 4];                              // 다른 사람이 내는 순서(나는 확정할 때)
    const tCard = (i) => (i === ME ? tTap + 0.15 : at(1, '몰래') + 0.1 + ORDER.indexOf(i) * 0.13);
    const hideMine = a('dimp', S(2), .28, 'ease', 'forwards') + ',' + a('undim', S(3), .28, 'ease', 'forwards') + ',';
    // ── 4. 카드가 수직선으로 날아가 점이 된다 ──
    const tFly = (i) => at(3, '바로') + i * 0.07, FLY = 0.6, land = (i) => tFly(i) + FLY;
    const CW = 34, CH = 44;
    VALS.forEach((v, i) => {
      const cx = PX(i) + 22, cy = PT + 34, dx = X(v) - CW / 2, dy = LY - CH / 2;
      const mv = h.moves('card' + i, [{ x: cx, y: cy }, { t: tFly(i), x: dx, y: dy, s: 0.8, dur: FLY }]);
      css.push(mv.css);
      el.push(`<div class="mvw" style="${mv.style}"><i class="card${i === ME ? ' me' : ''}" style="animation:${a('pop', tCard(i), 0.35)},${i === ME ? hideMine : ''}${out(land(i), 0.12)}">?</i></div>`);
      el.push(`<i class="dot${i === ME ? ' me' : ''}" style="left:${X(v) - 13}px;top:${LY - 13}px;animation:${a('pop', land(i) - 0.05, 0.3)},${out(S(8))}"></i>`);
    });

    // ── 3. 시간 안에 안 내면 벌점 101점 ──
    const t3a = S(2) + 0.15, t3b = at(2, '안에') - .35, t3end = at(2, '내지 않으면') + .1;
    const prev = at(2, '지난'), add = at(2, '백일') - .12, sum = at(2, '백팔') - .12;
    k.note(640, PHY - 44, '시간 안에 내지 않았다면?', t3a, S(3), 'amber');
    // 숫자 하나가 사라지는 동안 다음 숫자가 겹쳐 보이지 않도록 한 시각에 한 글자만 보인다.
    const digit = (start, end) => 'animation:' + a('digit', start, end - start, 'linear', 'none');
    const CLOCK = ['2:30', '1:00', '0:30', '0:10', '0:00'];
    const ct = CLOCK.map((_, j) => (j === 0 ? t3a : t3b + ((t3end - t3b) * j) / (CLOCK.length - 1)));
    el.push(`<div class="ph" style="left:${PHX}px;top:${PHY}px;width:${PHW}px;height:${PHH}px;${show(t3a, S(3), 'pop', 0.4)}">
      <p class="ph-h">안 냈을 때 · 남은 시간</p>
      <div class="ph-clock">${CLOCK.map((c, j) => `<b class="${j === CLOCK.length - 1 ? 'zero' : ''}" style="${digit(ct[j], ct[j + 1] ?? S(3))}">${c}</b>`).join('')}</div>
      <p class="ph-c" style="font-size:21px;color:white;${show(t3end, undefined, 'fade', 0.25)}">낸 숫자 없음</p>
      <p class="ph-stamp" style="font-size:25px;${show(at(2,'평균'),undefined,'stamp',.35)}">평균에서 제외</p></div>
      <div class="ledger" style="${show(prev-.3,S(3),'rise',.3)}">
       <h2>내 벌점</h2>
       <p style="${show(prev,undefined,'rise',.3)}">지난 판까지 <b>${BEFORE}점</b></p>
       <p style="${show(add,undefined,'rise',.3)}">이번 판 벌점 <b class="pen">+ ${T.MISS}점</b></p>
       <p class="grand" style="${show(sum,undefined,'pop',.34)}">합계 <b>${BEFORE+T.MISS}점</b></p>
      </div>`);
    css.push(`.ledger{position:absolute;left:808px;top:270px;width:352px;height:300px;background:#101722;border:2px solid #44516a;z-index:12;border-radius:24px;padding:18px 22px;box-shadow:0 12px 32px #0006}
      .ledger h2{font-size:20px;color:#acbbd3;margin:0 0 5px;letter-spacing:.04em}
      .ledger p{height:67px;display:flex;align-items:center;justify-content:space-between;font-size:23px;color:#ced8e8;font-weight:700}
      .ledger b{font-size:38px;font-variant-numeric:tabular-nums;color:white}.ledger b.pen{color:#ff7477}
      .ledger .grand{margin:9px -7px 0;padding:0 10px;height:78px;background:#ffc24d;color:#211904;border-radius:14px;font-size:26px}
      .ledger .grand b{font-size:46px;color:inherit}`);

    // ── 4~8. 수직선(0~100). 눈금은 10마다, 숫자는 0과 100만(앱 화면처럼) ──
    const tLine = at(3, '여덟');
    el.push(`<div class="nl" style="left:${X(0)}px;top:${LY - 2}px;width:${X(100) - X(0)}px;${show(tLine, S(8), 'fade', 0.4)}">
      ${Array.from({ length: 11 }, (_, j) => `<i style="left:${j * 100 - 1}px"></i>`).join('')}<span style="left:0">0</span><span style="left:1000px">100</span></div>`);
    const tMeDot = land(ME);
    el.push(`<b class="dotme" style="left:${X(MINE)}px;top:${LY - 46}px;${show(tMeDot + 0.1, S(8), 'popc', 0.3)}">나</b>`);
    el.push(`<span class="aside" style="top:${LY + 84}px;${show(tMeDot + 0.4, S(8), 'fade', 0.3)}">예시에서만 내 점을 초록색으로 표시합니다</span>`);

    // ── 5. 평균 60 ──
    const row = (y, size, html, t1, extra = '') => el.push(`<p class="calc" style="top:${y}px;font-size:${size}px;animation:${a('rise', t1, 0.4)}${extra}">${html}</p>`);
    const tSum = at(4, '모두'), tDiv = at(4, '나누면'), tAvg = at(4, '육십');
    SORTED.forEach((v, j) => el.push(`<span class="dnum" style="left:${X(v)}px;top:${LY + 16}px;${show(tSum + j * 0.08, S(5), 'fadec', 0.25)}">${v}</span>`));
    row(140, 34, `${SORTED.join(' + ')} = <b>${SUM}</b>`, tSum, `,${out(S(5) + 0.1)}`);
    row(196, 50, `${SUM} ÷ ${N} = <b class="avg" style="animation:${a('glowtx', tAvg, 0.6)}">평균 ${AVG}</b>`, tDiv, `,${out(S(6))}`);
    const marker = (v, cls, label, t) => {
      el.push(`<i class="mk ${cls}" style="left:${X(v) - 2}px;top:${LY - 62}px;${show(t, S(8), 'fade', 0.3)}"></i>`);
      el.push(`<b class="pill ${cls}" style="left:${X(v)}px;top:${LY - 104}px;${show(t, S(8), 'popc', 0.35)}">${label}</b>`);
    };
    marker(AVG, 'avg', `평균 ${AVG}`, tAvg);

    // ── 6. 기준점 40 ──
    const tThird = at(5, '평균의'), tTarget = at(5, '사십');
    row(268, 50, `${AVG} ÷ 3 × 2 = <b class="tg" style="animation:${a('glowtx', tTarget, 0.6)}">기준점 ${TARGET}</b>`, tThird, `,${out(S(6))}`);
    marker(TARGET, 'tg', `기준점 ${TARGET}`, tTarget);

    // ── 7. 나 45 → 차이 5 = 벌점 5 ──
    const ring = (v, t1, t2) => el.push(`<i class="ring" style="left:${X(v) - 22}px;top:${LY - 22}px;animation:${a('ringin', t1, 0.35)},${out(t2)}"></i>`);
    const gap = (from, len, t, cls) => {
      el.push(`<i class="gap ${cls}" style="left:${X(from)}px;top:${LY + 26}px;width:${len * 10}px;animation:${a(cls === 'l' ? 'growr' : 'growl', t, 0.5)},${out(S(8))}"></i>`);
      el.push(`<b class="gapn" style="left:${X(from) + len * 5}px;top:${LY + 38}px;${show(t + 0.35, S(8), 'popc', 0.3)}">${len}</b>`);
    };
    const tMine = at(6, '사십오'), tDiff = at(6, '오만큼'), tPen = at(6, '벌점');
    el.push(`<p class="calc trail" style="top:136px;${show(S(6) + 0.05, S(8), 'fade', 0.3)}">평균 ${AVG} → 기준점 ${TARGET}</p>`);
    ring(MINE, tMine, S(7));
    gap(TARGET, D, tDiff, 'r');
    row(186, 54, `${MINE} − ${TARGET} = <b class="pen" style="animation:${a('glowtx', tPen, 0.6)}">벌점 ${D}점</b>`, tDiff, `,${out(S(8))}`);

    // ── 8. 35도 같은 거리라 벌점 5 ──
    const tOther = at(7, '삼십오'), tDiff2 = at(7, '오만큼');
    ring(OTHER, tOther, S(8));
    el.push(`<b class="dotme other" style="left:${X(OTHER) - 14}px;top:${LY - 46}px;${show(tOther + 0.1, S(8), 'popc', 0.3)}">다른 사람</b>`);
    gap(OTHER, TARGET - OTHER, tDiff2, 'l');
    row(266, 54, `${TARGET} − ${OTHER} = <b class="pen">벌점 ${pts(OTHER)}점</b>`, tDiff2, `,${out(S(8))}`);

    // ── 9. 벌점은 쌓인다: 내 폰의 합계 7 + 5 = 12 ──
    const tPrev = at(8, '지난'), tNow = at(8, '이번 판'), tTot = at(8, '십이');
    el.push(`<div class="ph big" style="left:195px;top:122px;width:414px;height:384px;${show(S(8) + 0.15, S(9), 'pop', 0.4)}">
      <p class="ph-h" style="color:var(--mint)">45를 냈을 때</p>
      <p class="ph-row" style="${show(tPrev, undefined, 'rise', 0.35)}"><span>지난 판까지</span><b>${BEFORE}점</b></p>
      <p class="ph-row" style="${show(tNow, undefined, 'rise', 0.35)}"><span>이번 판</span><b class="pen">+ ${D}점</b></p>
      <p class="ph-sum" style="${show(tTot, undefined, 'stamp', 0.45)}"><span>합계</span><b>${BEFORE + D}점</b></p></div>`);
    el.push(`<div class="ph big" style="left:672px;top:122px;width:414px;height:384px;border-color:#536179;background:#121a2a;box-shadow:none;${show(S(8)+.15,S(9),'fade',.4)}">
      <p class="ph-h">내지 않았다면</p>
      <p class="ph-row" style="${show(tPrev,undefined,'rise',.35)}"><span>지난 판까지</span><b>${BEFORE}점</b></p>
      <p class="ph-row" style="${show(tNow,undefined,'rise',.35)}"><span>이번 판</span><b class="pen">+ ${T.MISS}점</b></p>
      <p class="ph-sum" style="background:#2a374c;color:#e7ecf4;${show(tTot,undefined,'rise',.4)}"><span>합계</span><b style="color:inherit">${BEFORE+T.MISS}점</b></p></div>`);
    k.note(640, 518, '내 벌점은 내 폰에만 보입니다', tTot + 0.3, S(9));

    // ── 10. 열 판 뒤 합계가 가장 적은 사람이 승리 ──
    k.el.push(`<div style="${show(S(9) + 0.05, S(10), 'fade', 0.2)}">`);
    k.rounds(CFG.rounds, CFG.rounds, 112, S(9) + 0.1, at(9, '열') + 0.1, at(9, '끝나면') + 0.5);
    k.el.push('</div>');
    const FIN = [[400, 52], [640, 71], [880, 38]];
    const best = Math.min(...FIN.map((f) => f[1]));
    const tTot3 = at(9, '벌점'), tLow = at(9, '가장 적은'), tWin = at(9, '이깁니다');
    FIN.forEach(([x, v], j) => {
      const win = v === best;
      el.push(`<div class="pw" style="left:${x - 50}px;top:264px;width:100px;height:141px;animation:${a('pop', S(9) + 0.3 + j * 0.1, 0.4)}${win ? '' : `,${a('dimp', tWin, 0.4, 'ease', 'forwards')}`},${out(S(10))}">${pawnSvg('fin' + j)}</div>`);
      el.push(`<p class="tot${win ? ' best' : ''}" style="left:${x - 66}px;top:416px;animation:${a('pop', tTot3 + j * 0.15, 0.35)}${win ? `,${a('bestbox', tWin, 0.4, 'ease', 'forwards')}` : `,${a('dimp', tWin, 0.4, 'ease', 'forwards')}`},${out(S(10))}"><small>합계</small>${v}점</p>`);
      if (win) el.push(`<b class="pt win" style="left:${x}px;top:200px;${show(tWin, S(10), 'stampc', 0.5)}">승리</b>`);
    });
    el.push(`<span class="cap3" style="${show(tTot3 - 0.1, S(10), 'fade', 0.3)}">예시: 세 사람의 최종 합계</span>`);
    k.note(640, 500, '합계가 적을수록 앞섭니다', tLow, S(10));

    // 11. 실제로는 같은 150초 안에서 대화와 제출을 한다. 시연은 마지막 30초로 건너뛴다.
    const tOpen = S(10) + .16, warn = at(10, '삼십 초가'), phone = at(10, '아직');
    el.push(`<div class="talk" style="${show(tOpen, S(11), 'popc', .32)}"><small>숫자 제출까지</small>
      <b style="${digit(tOpen, warn)}">2:30</b><b style="color:var(--amber);${digit(warn, S(11))}">0:30</b></div>`);
    for (const [x, when, label, message] of [
      [236, tOpen, '대화하면서 제출', '매 판 2분 30초'],
      [640, warn, '공용 화면', '음성 안내 한 번'],
      [1044, phone, '아직 안 낸 사람의 폰', '화면 알림 · 진동'],
    ]) {
      el.push(`<div class="notice" style="left:${x}px;${show(when, S(11), 'popc', .32)}">${label}<strong>${message}</strong></div>`);
    }
    k.note(640, 508, '모두 확정하면 바로 결과를 공개합니다', tOpen + .2, warn);
    k.note(640, 508, '이미 확정한 폰에는 경고가 뜨지 않습니다', warn + .25, S(11));

    // 12. 첫 판 전 자유 상의. 참가자를 편으로 나누지 않는다.
    const tTalk = S(11) + .24, agreed = at(11, '모두'), announce = at(11, '바로');
    const secs = Math.max(1, Math.ceil(announce - tTalk - 1e-6));
    el.push(`<div class="talk" style="${show(tTalk, announce, 'popc', 0.36)}"><small>자유 상의</small>${Array.from({ length: secs }, (_, j) => {
      const s = CFG.talkMs / 1000 - j, t = tTalk + j;
      return `<b style="${digit(t, Math.min(t + 1, announce))}">${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}</b>`;
    }).join('')}</div>`);
    el.push(`<div class="talk go" style="${show(announce + .18, undefined, 'popc', .32)}"><small>8명 모두 준비 완료</small><strong>첫 판 시작</strong></div>`);
    VALS.forEach((_, i) => {
      const x = PX(i), time = tTalk + .05 + i * .045;
      const svg = i === ME ? ME_SVG('tkme') : pawnSvg('tk' + i);
      el.push(`<div class="pw" style="left:${x - 41}px;top:340px;width:82px;height:116px;animation:${a('pop', time, .35)}">${svg}</div>`);
      const t = agreed + (announce - agreed) * [1, 5, 0, 7, 2, 6, 3, 4][i] / 8;
      el.push(`<b class="readyTick" style="left:${x}px;${show(t, undefined, 'popc', .2)}">✓</b>`);
    });
    for (const [x, word, message] of [[230, '혼자', '혼자 판단할까?'], [640, '함께', '함께 의논할까?'], [1050, '아니면', '상대를 헷갈리게 할까?']]) {
      el.push(`<div class="deal" style="left:${x}px;${show(at(11, word), agreed, 'popc', .32)}">${message}</div>`);
    }
    k.note(640, 526, '어떤 전략을 택하든 벌점은 각자 받습니다', at(11, '자유롭게'), agreed);
    k.note(640, 526, '전원 준비 시 즉시 시작 · 5분 뒤에는 과반 준비 시 시작', agreed + .2);

    css.push(`
@keyframes growl{from{transform:scaleX(0)}to{transform:none}}
@keyframes growr{from{transform:scaleX(0)}to{transform:none}}
@keyframes glowtx{0%{text-shadow:0 0 0 transparent}40%{text-shadow:0 0 22px currentColor}100%{text-shadow:0 2px 10px #0008}}
@keyframes bestbox{to{background:linear-gradient(#ffe08a,#f0a81e);color:#2a1a00;border-color:#fff3c4}}
.pw{position:absolute;z-index:4;filter:drop-shadow(0 8px 12px #000a)}.pw svg{display:block;width:100%;height:100%}
.metag,.dotme{position:absolute;font-size:20px;font-weight:900;padding:1px 12px;border-radius:99px;background:var(--mint);color:#04170f;z-index:7;white-space:nowrap}
.dotme{font-size:18px;padding:0 10px}
.mvw{position:absolute;left:0;top:0;z-index:8}.mvw.low{z-index:5}
.dotme.other{background:#e9edf5;color:#161a23}
.cap3{position:absolute;left:300px;width:440px;top:222px;text-align:center;font-size:20px;font-weight:800;color:var(--dim);z-index:5}
.card{display:flex;width:34px;height:44px;border-radius:7px;background:#2b3550;border:2px solid #8ea0c0;align-items:center;justify-content:center;font-style:normal;font-size:24px;font-weight:900;color:#cfd8ea;box-shadow:0 4px 10px #0009}
.card.me{border-color:var(--mint);color:var(--mint)}
.ph{position:absolute;border-radius:30px;background:#0f131b;border:4px solid #c9d2e2;box-shadow:0 14px 40px #000c;z-index:6;text-align:center}
.ph-h{margin-top:22px;font-size:19px;font-weight:800;color:var(--dim)}
.ph-in{position:relative;margin:18px 22px 0;height:100px;border-radius:14px;border:2px solid #4a5876;background:#161b26}
.ph-in b,.ph-clock b{position:absolute;left:0;width:100%;top:0;line-height:100px;font-size:66px;font-weight:900;opacity:0}
.ph-c{margin-top:12px;font-size:20px;font-weight:800;color:var(--dim)}
.ph-btn{position:relative;margin:20px 22px 0;height:62px;line-height:62px;border-radius:14px;background:var(--amber);color:#1c1300;font-size:22px;font-weight:900}
.ph-btn span{position:absolute;inset:0;border-radius:14px;background:var(--mint);color:#04170f;opacity:0}
.ph-clock{position:relative;margin:18px 22px 0;height:100px}
.ph-clock b.zero{color:var(--red)}
.ph-stamp{margin:16px 18px 0;padding:10px 0;border-radius:14px;border:3px solid var(--red);color:var(--red);font-size:34px;font-weight:900;background:#3a1c22;opacity:0}
.ph.big .ph-h{font-size:22px;margin-top:28px}
.ph-row{display:flex;justify-content:space-between;align-items:baseline;margin:26px 34px 0;font-size:26px;font-weight:800;color:var(--ink);opacity:0}
.ph-row span{color:var(--dim)}.ph-row b{font-size:40px;font-weight:900}
.ph-sum{display:flex;justify-content:space-between;align-items:baseline;margin:24px 22px 0;padding:11px 14px 11px 20px;border-radius:16px;background:var(--amber);color:#1c1300;opacity:0}
.ph-sum span{font-size:28px;font-weight:900}.ph-sum b{font-size:60px;font-weight:900}
b.pen,.ph-row b.pen{color:var(--red)}b.avg{color:var(--blue)}b.tg{color:var(--amber)}
.nl{position:absolute;height:4px;border-radius:2px;background:#8ea0c0;z-index:3}
.nl i{position:absolute;top:-7px;width:2px;height:18px;background:#8ea0c0}
.nl span{position:absolute;top:18px;transform:translateX(-50%);font-size:20px;font-weight:800;color:var(--dim)}
.dot{position:absolute;width:26px;height:26px;border-radius:50%;background:#e9edf5;border:3px solid #0b0d12;z-index:7;box-shadow:0 3px 8px #000a}
.dot.me{background:var(--mint)}
.aside{position:absolute;left:0;width:100%;text-align:center;font-size:18px;font-weight:700;color:var(--dim);z-index:4}
.dnum{position:absolute;font-size:22px;font-weight:900;color:var(--ink);z-index:5}
.calc{position:absolute;left:0;width:100%;text-align:center;font-weight:900;letter-spacing:-.01em;z-index:5;text-shadow:0 2px 10px #0008;white-space:nowrap}
.calc.trail{font-size:24px;font-weight:800;color:var(--dim)}
.mk{position:absolute;width:4px;height:62px;border-radius:2px;z-index:6}
.mk.avg{background:var(--blue)}.mk.tg{background:var(--amber)}
.pill{position:absolute;height:38px;line-height:38px;padding:0 16px;border-radius:99px;font-size:22px;font-weight:900;white-space:nowrap;z-index:7}
.pill.avg{background:var(--blue);color:#06142c}.pill.tg{background:var(--amber);color:#1c1300}
.ring{position:absolute;width:44px;height:44px;border-radius:50%;border:4px solid var(--amber);z-index:8;box-shadow:0 0 14px #ffc24d99}
.gap{position:absolute;height:10px;border-radius:5px;z-index:5}
.gap.r{background:var(--red);transform-origin:0 50%}.gap.l{background:#ff8a5c;transform-origin:100% 50%}
.gapn{position:absolute;font-size:28px;font-weight:900;color:var(--red);z-index:5}
.tot{position:absolute;width:132px;height:56px;line-height:54px;border-radius:14px;background:var(--panel);border:2px solid var(--line);text-align:center;font-size:30px;font-weight:900;z-index:5}
.tot small{font-size:17px;font-weight:800;color:var(--dim);margin-right:6px}
.tot.best small{color:inherit}
.talk{position:absolute;left:640px;top:126px;width:300px;height:120px;border-radius:24px;background:var(--panel);border:2px solid var(--line);text-align:center;z-index:6}
.talk small{display:block;margin-top:12px;font-size:22px;font-weight:800;color:var(--amber)}
@keyframes digit{from,to{opacity:1}}
.talk b{position:absolute;left:0;width:100%;top:40px;font-size:58px;font-weight:900;line-height:66px;font-variant-numeric:tabular-nums;opacity:0}
.talk.go{border-color:var(--mint);background:#123630}
.talk.go small{color:var(--mint)}.talk.go strong{display:block;margin-top:2px;font-size:39px}
.notice,.deal,.readyTick{position:absolute;z-index:7;text-align:center;font-weight:800}
.notice{top:306px;background:var(--panel);color:var(--dim);border:2px solid var(--line);border-radius:24px;width:364px;padding:24px 8px;font-size:25px}
.notice strong{display:block;margin-top:10px;color:var(--amber);font-size:35px}
.deal{top:264px;background:#8ccaff;font-size:27px;line-height:54px;white-space:nowrap;border-radius:20px;padding:0 22px;color:#0e1d30}
.readyTick{top:462px;height:41px;width:41px;font:900 30px/41px sans-serif;border-radius:50%;background:var(--mint);color:#0a2921}
`);
    return { css: css.join(''), html: el.join('\n') };
  },
};
