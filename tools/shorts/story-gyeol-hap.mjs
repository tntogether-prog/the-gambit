// 결! 합! 설명 영상 대본과 장면. 문장은 games/gyeol-hap.logic.js의 규칙 안내(meta.rules)에서 줄였다.
import { readFileSync } from 'node:fs';
const m = JSON.parse(readFileSync(new URL('./cap/gyeol-hap/meta.json', import.meta.url)));
const T = (n) => `tiles[${n - 1}]`;

export default {
  id: 'gyeol-hap', title: '결! 합!', cap: 'cap/gyeol-hap',
  steps: ['소개', '규칙 1', '규칙 2', '규칙 3', '주의', '승리'],
  scenes: [
    { step: 0, kind: 'intro', bg: 'h-0-start', chips: ['2명', '1:1 대결', '10판'],
      tagline: '그림 아홉 장에서 <b>합</b>이 되는 세 장을 먼저 찾아라',
      say: '결! 합! 그림 아홉 장에서 합이 되는 세 장을 먼저 찾는 게임입니다.' },

    { step: 1, badge: '규칙 1', layout: 'hs', host: 'h-0-start',
      say: '하나. 세 장의 모양, 도형 색, 배경 색이 각각 모두 같거나 모두 다르면 합입니다.',
      cap: '세 장의 <b>모양, 도형 색, 배경 색</b>이 각각 <b>모두 같거나 모두 다르면</b> 합입니다.',
      marks: [{ r: [T(3), T(6), T(8)], t: 0.7, stagger: 0.14, c: 'ok', round: 14 }],
      side: { title: '3 · 6 · 8번을 따져 보면', groups: [{ from: 'h-0-start', crops: [T(3), T(6), T(8)], t: 1.1,
        rows: [{ k: '모양', v: '모두 같음 ✓', ok: true, t: 1.9 }, { k: '도형 색', v: '모두 다름 ✓', ok: true, t: 2.7 }, { k: '배경 색', v: '모두 다름 ✓', ok: true, t: 3.5 }],
        res: { text: '합!', ok: true, t: 4.3 } }] } },

    { step: 1, badge: '규칙 1', layout: 'hs', host: 'h-0-start', min: 3.2,
      say: '두 장만 같으면 합이 아닙니다.',
      cap: '<i class="bad">두 장만 같으면</i> 합이 아닙니다.',
      marks: [{ r: [T(3), T(6), T(7)], t: 0.3, stagger: 0.1, c: 'bad', round: 14 }],
      side: { title: '3 · 6 · 7번을 따져 보면', groups: [{ from: 'h-0-start', crops: [T(3), T(6), T(7)], t: 0.45,
        rows: [{ k: '모양', v: '모두 같음 ✓', ok: true, t: 0.9 }, { k: '도형 색', v: '두 장만 같음 ✗', ok: false, t: 1.3 }, { k: '배경 색', v: '모두 다름 ✓', ok: true, t: 1.7 }],
        res: { text: '합이 아님', ok: false, t: 2.2 } }] } },

    { step: 2, badge: '규칙 2', layout: 'hp', host: 'h-0-start', phone: 'p-0-turn', phoneLabel: '차례인 사람의 폰',
      say: '둘. 내 차례 십 초 안에 합을 외치고 세 장을 고릅니다. 맞으면 일 점을 얻습니다.',
      cap: '<b>내 차례 10초</b> 안에 <b>합!</b>을 외치고 세 장을 고릅니다. 맞으면 <i class="ok">+1점</i>.',
      marks: [
        { dev: 'host', r: 'status', t: 0.5, until: 1.9, pad: 2, round: 8 },
        { dev: 'phone', r: 'btn[0]', t: 0.9, until: 1.9, round: 10 },
        { dev: 'phone', kind: 'tap', r: 'btn[0]', t: 1.6 },
        { dev: 'phone', kind: 'tap', r: 'confirm', t: 3.4 },
        { dev: 'host', r: `sides[${m.a}]`, t: 3.9, c: 'ok', label: '+1점', labPos: 'bottom' },
      ],
      swaps: [{ dev: 'phone', img: 'p-1-pick', t: 1.9 }, { dev: 'host', img: 'h-1-pick', t: 1.9 }, { dev: 'host', img: 'h-2-hap', t: 3.7 }],
      stamps: [{ text: '합!', c: 'ok', x: 330, y: 250, t: 3.8 }] },

    { step: 2, badge: '규칙 2', layout: 'hp', host: 'h-3-wrongpick', phone: 'p-3-wrongpick', phoneLabel: '상대의 폰', min: 2.9,
      say: '틀리면 일 점을 잃습니다.',
      cap: '틀리면 <i class="bad">−1점</i>입니다.',
      marks: [
        { dev: 'phone', kind: 'tap', r: 'confirm', t: 0.7 },
        { dev: 'host', r: `sides[${m.q}]`, t: 1.25, c: 'bad', label: '−1점', labPos: 'bottom' },
        { dev: 'host', r: 'logs[1]', on: 'h-4-wrong', t: 1.5, c: 'bad', pad: 3, round: 8 },
      ],
      swaps: [{ dev: 'host', img: 'h-4-wrong', t: 1.0 }],
      stamps: [{ text: '합이 아님', c: 'bad', x: 270, y: 250, t: 1.15 }] },

    { step: 3, badge: '규칙 3', layout: 'hp', host: 'h-5-all', phone: 'p-5-gyeol', phoneLabel: '차례인 사람의 폰',
      say: '셋. 남은 합이 없으면 결을 외칩니다. 맞으면 삼 점, 그 판이 끝납니다.',
      cap: '<b>남은 합이 없으면 결!</b>을 외칩니다. 맞으면 <i class="ok">+3점</i>, 그 판이 끝납니다.',
      marks: [
        { dev: 'host', r: 'found', t: 0.5, until: 3.1, pad: 2, label: '합이 다 나왔다', labPos: 'bottom' },
        { dev: 'phone', r: 'btn[1]', t: 1.5, until: 3.1, round: 10 },
        { dev: 'phone', kind: 'tap', r: 'btn[1]', t: 2.7 },
        { dev: 'host', r: `sides[${m.a}]`, on: 'h-6-gyeol', t: 3.4, c: 'ok', label: '+3점', labPos: 'bottom' },
      ],
      swaps: [{ dev: 'host', img: 'h-6-gyeol', t: 3.1 }, { dev: 'phone', img: 'p-6-gyeol', t: 3.1 }],
      stamps: [{ text: '결!', c: 'ok', x: 340, y: 250, t: 3.25 }] },

    { step: 4, badge: '주의', badgeC: 'bad', layout: 'hs', host: 'h-4-wrong',
      say: '단, 이미 나온 합을 부르거나, 합이 남았는데 결을 외치면 일 점을 잃습니다.',
      cap: '단, <b>이미 나온 합</b>을 부르거나 <b>합이 남았는데 결</b>을 외치면 <i class="bad">−1점</i>입니다.',
      marks: [{ dev: 'host', r: 'founds[0]', t: 0.6, c: 'bad', pad: 5, round: 10 }],
      side: { lines: [
        { html: '<b>이미 나온 합</b>을 또 부르면 −1점', c: 'bad', t: 0.5 },
        { html: '합이 <b>남았는데 결</b>을 외치면 −1점', c: 'bad', t: 2.4 },
      ] } },

    { step: 5, kind: 'recap', badge: '승리', badgeC: 'ok', hold: 0.7,
      say: '열 판을 해서 점수가 높은 사람이 승리합니다.',
      cap: '<b>10판</b>을 해서 점수가 높은 사람이 승리합니다.',
      rows: [
        { k: '규칙 1', v: '세 가지가 각각 <b>모두 같거나 모두 다르면</b> 합' },
        { k: '규칙 2', v: '내 차례 10초 안에 <b>합!</b> 맞으면 +1, 틀리면 −1' },
        { k: '규칙 3', v: '남은 합이 없으면 <b>결!</b> 맞으면 +3' },
        { k: '주의', v: '이미 나온 합, 틀린 결은 −1', c: 'bad' },
      ],
      win: '<b>10판</b>을 해서<br>점수가 높은 사람', winAt: 1.2 },
  ],
};
