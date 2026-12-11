// 흑과 백 방송식 설명 영상. 순서: 정의(제목 프레임) → 준비(타일 아홉 장, 색) → 진행(선이 내고, 상대가 색만 보고 내고, 큰 수가 1점) → 금지(숫자 비공개, 다시 못 씀) → 승리.
// 문장은 games/black-white.logic.js의 meta.rules·meta.detail(12.12-2)에서 가져왔다. 타일 색은 규칙 파일의 colorOf로 정한다.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { kit } from './mg-kit.mjs';
const local = new URL('../../games/black-white.logic.js', import.meta.url);
const REPO = process.env.REPO || (existsSync(local) ? fileURLToPath(new URL('../../', import.meta.url)) : '/home/claude/the-gambit/');
const { colorOf } = await import(`${REPO.replace(/\/$/, '')}/games/black-white.logic.js`);

const NS = [0, 1, 2, 3, 4, 5, 6, 7, 8];
const cls = (n) => (colorOf(n) === 'B' ? 'black' : 'white');
if (NS.filter((n) => colorOf(n) === 'B').join('') !== '02468') throw new Error('짝수가 검정이 아님');
// 예시 한 회: 선이 6(검정)을 내고 상대가 7(흰색)을 낸다. 큰 수 7이 이겨 1점을 얻고 다음 선이 된다.
const LEAD = 6, FOLLOW = 7;
if (!(FOLLOW > LEAD) || cls(LEAD) !== 'black' || cls(FOLLOW) !== 'white') throw new Error('예시가 규칙과 어긋남');

export default {
  id: 'black-white-mg', title: '흑과 백', kicker: '게임 설명', audio: 'audio/black-white-mg',
  steps: ['정의', '준비', '진행', '점수', '금지', '승리'],
  titleFrame: { tagline: '타일을 한 장씩 내서 <b>더 큰 수</b>로<br>점수를 얻어야 하는 게임입니다', chips: ['2명', '1:1 대결', '아홉 번 승부'] },
  lines: [
    { step: 0, say: '흑과 백은 타일을 한 장씩 내서 더 큰 수로 점수를 얻어야 하는 게임입니다.', hold: 0.5,
      subs: ['흑과 백은 타일을 한 장씩 내서', '더 큰 수로 점수를 얻어야 하는 게임입니다'],
      shows: '제목 프레임. 흐린 배경 위에 게임 이름과 한 줄 정의가 크게 뜨고, 끝나면 배경이 선명해지며 타일 아홉 장과 플레이어 둘이 보인다.' },
    { step: 1, say: '플레이어들은 영부터 팔까지 타일 아홉 장을 갖습니다.',
      subs: ['플레이어들은 0부터 8까지', '타일 아홉 장을 갖습니다'],
      shows: '0부터 8까지 타일에 노란 테두리가 차례로 지나가고 "각자 9장" 알림이 뜬다.' },
    { step: 1, say: '짝수는 검정, 홀수는 흰색입니다.',
      subs: ['짝수는 검정, 홀수는 흰색입니다'],
      shows: '짝수 다섯 장이 먼저 올라오고, 이어서 홀수 네 장이 올라온다.' },
    { step: 2, say: '선 플레이어가 먼저 타일 한 장을 숫자가 보이지 않게 냅니다.',
      subs: ['선 플레이어가 먼저 타일 한 장을', '숫자가 보이지 않게 냅니다'],
      shows: '타일이 두 플레이어의 손으로 나뉜다. "선" 딱지가 붙은 쪽에서 타일 한 장이 가운데로 나가는데, 숫자 없이 검은 색만 보인다.' },
    { step: 2, say: '상대는 그 타일의 색만 보고 한 장을 냅니다.',
      subs: ['상대는 그 타일의 색만 보고', '한 장을 냅니다'],
      shows: '상대 쪽에 "검정이면 짝수" 생각 깃발이 뜨고, 흰 타일 한 장이 가운데로 나간다.' },
    { step: 3, say: '더 큰 수를 낸 플레이어가 일 점을 얻고 다음 선이 됩니다.',
      subs: ['더 큰 수를 낸 플레이어가 1점을 얻고', '다음 선이 됩니다'],
      shows: '설명을 위해 두 타일의 숫자(6과 7)를 잠깐 보여 준다. 큰 쪽에 테두리와 +1 딱지가 붙고 "선" 딱지가 그쪽으로 옮겨 간다.' },
    { step: 4, say: '낸 숫자는 게임이 끝날 때까지 공개되지 않습니다.',
      subs: ['낸 숫자는 게임이 끝날 때까지', '공개되지 않습니다'],
      shows: '두 타일의 숫자가 물음표로 바뀌고 "공개되는 것은 색과 승패뿐" 알림이 뜬다.' },
    { step: 4, say: '한 번 낸 타일은 다시 쓸 수 없습니다.',
      subs: ['한 번 낸 타일은 다시 쓸 수 없습니다'],
      shows: '두 플레이어의 손에서 방금 낸 자리가 비어 있고, 그 자리에 빨간 X가 붙는다.' },
    { step: 5, say: '아홉 번을 겨뤄 점수가 높은 플레이어가 승리합니다.', hold: 0.5,
      subs: ['아홉 번을 겨뤄', '점수가 높은 플레이어가 승리합니다'],
      shows: '회 표시 아홉 개가 차례로 켜지며 점수가 오르고, 점수가 높은 쪽에 금색 "승리" 딱지가 붙는다.' },
  ],

  stage(h) {
    const { S, at, a, show } = h;
    const L = 250, R = 1030, PYT = 336;
    const k = kit(h, { L, R, PYT });
    const { el, css } = k;
    let uid = 0;
    const tile = (n, face = true) => `<span class="bwt ${cls(n)}">${face ? n : ''}</span>`;

    // 플레이어 둘(끝에는 진 쪽을 흐리게)
    const tWin = at(8, '승리');
    k.pawns(0.3, { fx: ['', a('dimp', tWin, 0.4, 'ease', 'forwards')], phoneOut: S(8) });

    // 1~3. 타일 아홉 장(큰 줄)
    const BW = 84, BH = 112, BX = (n) => 214 + n * 96, BY = 150;
    const tEven = at(2, '짝수'), tOdd = at(2, '홀수');
    css.push('@keyframes lift{to{transform:translateY(-16px)}}@keyframes unlift{to{transform:none}}');
    NS.forEach((n) => {
      const even = n % 2 === 0;
      const lift = even ? `${a('lift', tEven, 0.3, 'ease', 'forwards')},${a('unlift', tOdd - 0.1, 0.3, 'ease', 'forwards')}` : a('lift', tOdd, 0.3, 'ease', 'forwards');
      const sweep = at(1, '영부터') + n * ((at(1, '타일') - at(1, '영부터')) / 9);
      const ring2 = even ? [tEven, tOdd - 0.1] : [tOdd, S(3)];
      el.push(`<div class="bigt" style="left:${BX(n)}px;top:${BY}px;width:${BW}px;height:${BH}px;animation:${a('pop', at(0, 0.25) + n * 0.07, 0.4)},${a('out', S(3), 0.25, 'ease', 'forwards')}"><div style="width:100%;height:100%;animation:${lift}">${tile(n)}
        <i class="hlr" style="animation:${a('ringin', sweep, 0.3)},${a('out', sweep + 0.5, 0.25, 'ease', 'forwards')}"></i><i class="hlr" style="animation:${a('ringin', ring2[0], 0.3)},${a('out', ring2[1], 0.25, 'ease', 'forwards')}"></i></div></div>`);
    });
    k.note(640, 286, '각자 9장', at(1, '아홉'), S(2), 'amber');
    k.note(450, 286, `짝수 = 검정 ${tile(4, false)}`, tEven + 0.15, S(3));
    k.note(830, 286, `홀수 = 흰색 ${tile(5, false)}`, tOdd + 0.15, S(3));

    // 4~. 손(작은 타일 아홉 장씩)과 가운데 자리
    const HW = 38, HH = 50, HX = (side, n) => (side === 0 ? 60 : 842) + n * 42, HY = 150;
    const SX = [500, 676], SY = 226, SW = 104, SH = 138;
    const tLead = at(3, '타일 한'), tFollow = at(4, '한 장을');
    [0, 1].forEach((side) => {
      el.push(`<span class="handlab" style="left:${HX(side, 0)}px;top:${HY - 34}px;${show(S(3) + 0.2, S(8), 'fade', 0.3)}">남은 타일</span>`);
      NS.forEach((n) => {
        const used = (side === 0 && n === LEAD) || (side === 1 && n === FOLLOW);
        const tUse = side === 0 ? tLead : tFollow;
        el.push(`<i class="hslot" style="left:${HX(side, n)}px;top:${HY}px;width:${HW}px;height:${HH}px;${show(S(3) + 0.2, S(8), 'fade', 0.3)}"></i>`);
        el.push(`<div class="handt" style="left:${HX(side, n)}px;top:${HY}px;width:${HW}px;height:${HH}px;animation:${a('pop', S(3) + 0.25 + n * 0.03, 0.3)},${a('out', used ? tUse : S(8), 0.25, 'ease', 'forwards')}">${tile(n)}</div>`);
      });
      el.push(`<i class="slot" style="left:${SX[side]}px;top:${SY}px;width:${SW}px;height:${SH}px;${show(S(3) + 0.35, S(8), 'fade', 0.3)}"></i>`);
    });

    /** 손에서 가운데 자리로 나가는 타일. 숫자는 tNum~tHide 동안만 보이고 그 뒤에는 물음표 */
    const play = (side, n, t, tNum, tHide, tOut) => {
      const id = `bwfly${uid++}`, r = HW / SW;
      css.push(`@keyframes ${id}{from{opacity:0;transform:translate(${HX(side, n) - SX[side]}px,${HY - SY}px) scale(${r})}15%{opacity:1}to{opacity:1;transform:none}}`);
      el.push(`<div class="tablet" style="left:${SX[side]}px;top:${SY}px;width:${SW}px;height:${SH}px;animation:${a(id, t, 0.55, 'cubic-bezier(.3,.1,.2,1)')},${a('out', tOut, 0.3, 'ease', 'forwards')}">${tile(n, false)}<b class="tn ${cls(n)}" style="${show(tNum, tHide, 'fade', 0.3)}">${n}</b><b class="tn q ${cls(n)}" style="${show(tHide + 0.2, undefined, 'fade', 0.3)}">?</b></div>`);
    };
    const tShowNum = at(5, 0) + 0.1, tHideNum = at(6, 0) + 0.2;
    // 4. 선이 먼저, 숫자가 보이지 않게
    el.push(`<b class="lead" style="left:${L - 92}px;top:${PYT + 8}px;${show(at(3, '선'), at(5, '다음 선'), 'pop', 0.35)}">선</b>`);
    k.glow(L, at(3, '선'), S(4));
    k.tap(L, tLead - 0.1);
    play(0, LEAD, tLead, tShowNum, tHideNum, S(7));
    k.note(SX[0] + SW / 2, SY + SH + 14, '숫자는 가림', at(3, '숫자가'), S(5));
    // 5. 상대는 색만 보고
    k.glow(R, S(4), S(5));
    el.push(`<i class="hlr tb" style="left:${SX[0] - 7}px;top:${SY - 7}px;width:${SW + 14}px;height:${SH + 14}px;animation:${a('ringin', at(4, '그 타일'), 0.35)},${a('out', S(5), 0.25, 'ease', 'forwards')}"></i>`);
    k.flag(R, 0, '검정이면 짝수', at(4, '색만'), S(5), 'think');
    k.tap(R, tFollow - 0.1);
    play(1, FOLLOW, tFollow, tShowNum, tHideNum, S(7));
    // 6. 큰 수가 1점, 다음 선
    const tBig = at(5, '더 큰') + 0.5, tPlus = at(5, '일 점'), tNext = at(5, '다음 선');
    k.note(640, SY - 54, '설명을 위해 잠깐 보여 주는 숫자', tShowNum, tHideNum);
    el.push(`<b class="cmp" style="left:640px;top:${SY + 34}px;${show(tBig, S(7), 'popc', 0.35)}">&lt;</b>`);
    el.push(`<i class="hlr tb win" style="left:${SX[1] - 7}px;top:${SY - 7}px;width:${SW + 14}px;height:${SH + 14}px;animation:${a('ringin', tBig + 0.15, 0.35)},${a('out', S(7), 0.25, 'ease', 'forwards')}"></i>`);
    k.tagAt(R, '+1', 'ok', tPlus, S(6));
    el.push(`<b class="lead" style="left:${R + 52}px;top:${PYT + 8}px;${show(tNext + 0.1, S(8), 'pop', 0.35)}">선</b>`);
    // 7. 숫자는 끝까지 비공개
    k.note(640, SY - 54, '공개되는 것은 색과 승패뿐', at(6, '공개되지') - 0.2, S(7), 'amber');
    // 8. 한 번 낸 타일은 다시 못 쓴다
    const tNo = at(7, '다시');
    [[0, LEAD], [1, FOLLOW]].forEach(([side, n], i) => {
      el.push(`<i class="hlr bad hs" style="left:${HX(side, n) - 5}px;top:${HY - 5}px;width:${HW + 10}px;height:${HH + 10}px;animation:${a('ringin', at(7, '한 번') + 0.2 + i * 0.12, 0.35)},${a('out', S(8), 0.25, 'ease', 'forwards')}"></i>`);
      el.push(`<i class="xb2" style="left:${HX(side, n) + HW / 2}px;top:${HY + HH / 2}px;animation:${a('popc2', tNo + i * 0.12, 0.35)},${a('out', S(8), 0.25, 'ease', 'forwards')}">✕</i>`);
    });
    k.note(640, SY + 40, '낸 타일은 돌아오지 않습니다', tNo + 0.1, S(8), 'bad');

    // 9. 아홉 번, 점수가 높은 쪽이 승리
    const tNine = at(8, 0), tHigh = at(8, '점수가');
    const rt = k.rounds(9, 9, 190, S(8) + 0.1, tNine + 0.15, tHigh + 0.5, '아홉 번');
    k.score(L, [[S(3) + 0.4, 0], [rt[3], 2], [rt[6], 4], [rt[8], 5]]);
    k.score(R, [[S(3) + 0.5, 0], [tPlus + 0.1, 1], [rt[3], 2], [rt[6], 3], [rt[8], 4]]);
    k.glow(L, tWin - 0.2, undefined, 'gold');
    k.tagAt(L, '승리', 'win', tWin, undefined);

    css.push(`
@keyframes popc2{0%{opacity:0;transform:translate(-50%,-50%) scale(.5)}70%{opacity:1;transform:translate(-50%,-50%) scale(1.1)}100%{opacity:1;transform:translate(-50%,-50%) scale(1)}}
.bwt{display:flex;align-items:center;justify-content:center;width:100%;height:100%;border-radius:14%;font-weight:900;border:3px solid #8a93a5;box-shadow:0 4px 12px #0009}
.bwt.black{background:#0c0e13;color:#fff}.bwt.white{background:#f3f5f8;color:#0c0e13}
.bigt{position:absolute;z-index:5;font-size:54px}
.handt{position:absolute;z-index:5;font-size:25px}.handt .bwt{border-width:2px;box-shadow:0 2px 5px #0008}
.hslot{position:absolute;border:2px dashed #4a5876;border-radius:6px;z-index:4;opacity:0}
.handlab{position:absolute;font-size:20px;font-weight:700;color:var(--dim);z-index:4}
.slot{position:absolute;border:3px dashed #4a5876;border-radius:15px;z-index:3;opacity:0}
.tablet{position:absolute;z-index:6;transform-origin:0 0;font-size:60px}
.tn{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:62px;font-weight:900;opacity:0}
.tn.black{color:#fff}.tn.white{color:#0c0e13}.tn.q{color:#8a93a5}
.hlr{position:absolute;inset:-7px;border:5px solid var(--amber);border-radius:18px;box-shadow:0 0 0 3px #ffc24d33,0 0 20px #ffc24daa;z-index:7;opacity:0}
.hlr.tb{inset:auto}.hlr.win{border-color:var(--mint);box-shadow:0 0 0 3px #45d9a033,0 0 22px #45d9a0aa}
.hlr.hs{inset:auto;border-width:3px;border-radius:9px}.hlr.bad{border-color:var(--red);box-shadow:0 0 0 2px #ff5a5f33,0 0 14px #ff5a5faa}
.xb2{position:absolute;width:30px;height:30px;border-radius:50%;background:var(--red);color:#fff;font-style:normal;font-size:18px;font-weight:900;display:flex;align-items:center;justify-content:center;border:2px solid #fff;z-index:9;opacity:0}
.lead{position:absolute;width:40px;height:40px;border-radius:50%;background:var(--amber);color:#1c1300;font-size:22px;font-weight:900;display:flex;align-items:center;justify-content:center;z-index:8;box-shadow:0 4px 12px #0009;opacity:0}
.cmp{position:absolute;font-size:64px;font-weight:900;color:var(--amber);z-index:8;text-shadow:0 3px 12px #000;line-height:1}
.note .bwt{display:inline-flex;width:22px;height:28px;border-width:2px;vertical-align:-7px;margin-left:6px;box-shadow:none;border-radius:4px}
`);
    return { css: css.join('\n'), html: el.join('\n') };
  },
};
