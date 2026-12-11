// 흑과 백 설명 영상 대본과 장면. 문장은 games/black-white.logic.js의 규칙 안내(meta.rules)에서 줄였다.
import { readFileSync } from 'node:fs';
const m = JSON.parse(readFileSync(new URL('./cap/black-white/meta.json', import.meta.url)));
const P = (n) => `picks[${n}]`;

export default {
  id: 'black-white', title: '흑과 백', cap: 'cap/black-white',
  steps: ['소개', '규칙 1', '규칙 2', '규칙 3', '주의', '승리'],
  scenes: [
    { step: 0, kind: 'intro', bg: 'h-2-result', chips: ['2명', '1:1 대결', '9회'],
      tagline: '숫자는 숨긴 채, <b>색과 승패</b>만으로 상대의 수를 읽어라',
      say: '흑과 백. 숫자는 숨긴 채, 타일의 색과 승패만으로 상대의 수를 읽는 게임입니다.' },

    { step: 1, badge: '규칙 1', layout: 'ps', phone: 'px-0-hand', phoneLabel: '내 폰',
      say: '하나. 영부터 팔까지 타일 아홉 장을 갖습니다. 짝수는 검정, 홀수는 흰색입니다.',
      cap: '<b>0부터 8까지</b> 타일 아홉 장을 갖습니다. <b>짝수는 검정, 홀수는 흰색</b>입니다.',
      marks: [
        { dev: 'phone', r: 'hand', t: 0.6, until: 2.6, pad: 5, round: 12 },
        { dev: 'phone', r: [P(0), P(2), P(4), P(6), P(8)], t: 2.9, until: 4.3, stagger: 0.07, c: 'blue', pad: 2, round: 8 },
        { dev: 'phone', r: [P(1), P(3), P(5), P(7)], t: 4.4, stagger: 0.07, pad: 2, round: 8 },
      ],
      side: { lines: [
        { html: '타일 <b>0 ~ 8</b>, 아홉 장<small>두 사람이 똑같이 갖고 시작합니다</small>', t: 0.7 },
        { html: '짝수 0 · 2 · 4 · 6 · 8 은 <b>검정</b>', t: 2.9 },
        { html: '홀수 1 · 3 · 5 · 7 은 <b>흰색</b>', t: 4.4 },
      ] } },

    { step: 2, badge: '규칙 2', layout: 'hp', host: 'h-0-start', phone: 'px-1-sel', phoneLabel: '선의 폰', phoneLabel2: { text: '상대의 폰', t: 2.7 },
      say: '둘. 선이 한 장을 내면, 상대는 그 색만 보고 한 장을 냅니다.',
      cap: '<b>선</b>이 한 장을 내면, 상대는 <b>그 색만 보고</b> 한 장을 냅니다.',
      marks: [
        { dev: 'phone', r: P(5), t: 0.4, until: 1.5, pad: 3, round: 8, label: '5를 낸다', labPos: 'top' },
        { dev: 'phone', kind: 'tap', r: 'send', t: 1.1 },
        { dev: 'host', r: 'bigs[0]', on: 'h-1-lead', t: 1.7, pad: 6, round: 14, label: '색만 보인다', labPos: 'right' },
        { dev: 'phone', r: 'hand', on: 'py-1-follow', t: 3.1, c: 'blue', pad: 5, round: 12 },
      ],
      swaps: [{ dev: 'host', img: 'h-1-lead', t: 1.45 }, { dev: 'phone', img: 'px-1-sent', t: 1.45 }, { dev: 'phone', img: 'py-1-follow', t: 2.7 }] },

    { step: 3, badge: '규칙 3', layout: 'hp', host: 'h-1-lead', phone: 'py-2-sel', phoneLabel: '상대의 폰',
      say: '셋. 큰 수를 낸 사람이 일 점을 얻고, 다음 선이 됩니다. 숫자는 게임이 끝날 때까지 숨깁니다.',
      cap: '<b>큰 수</b>를 낸 사람이 <i class="ok">1점</i>을 얻고 다음 선이 됩니다. <b>숫자는 끝날 때까지 숨깁니다.</b>',
      marks: [
        { dev: 'phone', r: P(6), t: 0.3, until: 1.3, pad: 3, round: 8, label: '6을 낸다', labPos: 'top' },
        { dev: 'phone', kind: 'tap', r: 'send', t: 0.9 },
        { dev: 'host', r: `sides[${m.y}]`, on: 'h-2-result', t: 1.6, until: 4.6, c: 'ok', pad: 3, round: 14, label: '6 > 5 · 1점', labPos: 'bottom' },
        { dev: 'host', r: ['bigs[0]', 'bigs[1]'], on: 'h-2-result', t: 4.8, pad: 6, round: 14, join: true, label: '숫자는 안 보인다', labPos: 'bottom' },
      ],
      swaps: [{ dev: 'host', img: 'h-2-result', t: 1.3 }, { dev: 'phone', img: 'py-2-result', t: 1.3 }] },

    { step: 4, badge: '주의', badgeC: 'bad', layout: 'ps', phone: 'px-5-mid', phoneLabel: '내 폰 (5회가 끝난 뒤)',
      say: '단, 한 번 낸 타일은 다시 쓸 수 없습니다. 삼십 초 안에 안 내면 가장 작은 수가 나갑니다.',
      cap: '단, <b>한 번 낸 타일</b>은 다시 쓸 수 없습니다. <b>30초</b> 안에 안 내면 <i class="bad">가장 작은 수</i>가 나갑니다.',
      marks: [
        { dev: 'phone', r: 'hand', t: 0.6, until: 3.6, c: 'bad', pad: 5, round: 12 },
        { dev: 'phone', r: P(2), t: 3.9, c: 'bad', pad: 3, round: 8 },
      ],
      side: { lines: [
        { html: '낸 타일은 <b>다시 못 쓴다</b><small>남은 타일만 낼 수 있습니다</small>', c: 'bad', t: 0.6 },
        { html: '30초를 넘기면 <b>가장 작은 수</b>가 나간다<small>지금이라면 2가 나갑니다</small>', c: 'bad', t: 3.7 },
      ] } },

    { step: 5, kind: 'recap', badge: '승리', badgeC: 'ok', hold: 0.7,
      say: '아홉 번 겨뤄 점수가 높은 사람이 승리합니다.',
      cap: '<b>아홉 번</b> 겨뤄 점수가 높은 사람이 승리합니다.',
      rows: [
        { k: '규칙 1', v: '타일 0~8. <b>짝수 검정, 홀수 흰색</b>' },
        { k: '규칙 2', v: '선이 내면 상대는 <b>색만 보고</b> 낸다' },
        { k: '규칙 3', v: '<b>큰 수가 1점</b>, 다음 선. 숫자는 비공개' },
        { k: '주의', v: '낸 타일은 못 쓴다. 30초 넘기면 가장 작은 수', c: 'bad' },
      ],
      win: '<b>아홉 번</b> 겨뤄<br>점수가 높은 사람', winAt: 1.2 },
  ],
};
