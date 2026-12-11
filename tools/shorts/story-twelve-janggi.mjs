// 십이장기 설명 영상 대본과 장면. 문장은 games/twelve-janggi.logic.js의 규칙 안내(meta.rules)에서 줄였다.
const at = (name) => (Number(name[1]) - 1) * 3 + 'ABC'.indexOf(name[0]);
const C = (name) => `cells[${at(name)}]`;

export default {
  id: 'twelve-janggi', title: '십이장기', cap: 'cap/twelve-janggi',
  steps: ['소개', '규칙 1', '규칙 2', '규칙 3', '주의', '승리'],
  scenes: [
    { step: 0, kind: 'intro', bg: 'h-0-start', chips: ['2명', '1:1 대결', '한 수 90초'],
      tagline: '가로 3칸, 세로 4줄의 작은 판에서 <b>상대 왕</b>을 잡아라',
      say: '십이장기. 가로 세 칸, 세로 네 줄의 작은 판에서 상대 왕을 잡는 게임입니다.' },

    { step: 1, badge: '규칙 1', layout: 'ps', phone: 'px-0-start', phoneLabel: '내 폰',
      say: '하나. 내 차례에 말 하나를 한 칸 옮깁니다. 말에 찍힌 점이 갈 수 있는 방향입니다.',
      cap: '내 차례에 말 하나를 <b>한 칸</b> 옮깁니다. 말에 찍힌 <b>점이 갈 수 있는 방향</b>입니다.',
      marks: [
        { dev: 'phone', kind: 'tap', r: C('B2'), t: 0.8 },
        { dev: 'phone', r: C('B3'), on: 'px-1-sel', t: 1.3, c: 'ok', pad: 2, round: 6 },
      ],
      swaps: [{ dev: 'phone', img: 'px-1-sel', t: 1.05 }],
      side: { title: '말에 찍힌 점 = 갈 수 있는 방향', titleAt: 2.6, groups: [{ from: 'px-0-start', k: 0.86, crops: [C('B1'), C('C1'), C('A1'), C('B2')], t: 2.8,
        rows: [{ k: '왕', v: '여덟 방향', t: 3.3 }, { k: '장', v: '앞뒤좌우', t: 3.7 }, { k: '상', v: '대각선', t: 4.1 }, { k: '자', v: '앞으로만', t: 4.5 }] }] } },

    { step: 2, badge: '규칙 2', layout: 'hp', host: 'h-0-start', phone: 'px-1-sel', phoneLabel: '내 폰',
      say: '둘. 상대 말을 잡으면 포로가 됩니다. 포로는 내 차례에 빈칸에 내려놓아 내 말로 씁니다.',
      cap: '상대 말을 잡으면 <b>포로</b>가 됩니다. 포로는 내 차례에 <b>빈칸에 내려놓아</b> 내 말로 씁니다.',
      marks: [
        { dev: 'phone', kind: 'tap', r: C('B3'), t: 0.5 },
        { dev: 'phone', r: 'slots', on: 'px-1-cap', t: 1.1, until: 2.9, pad: 4, round: 8, label: '포로', labPos: 'right' },
        { dev: 'host', r: 'slots', on: 'h-1-cap', t: 1.1, until: 2.9, pad: 4, round: 8, label: '포로', labPos: 'right' },
        { dev: 'phone', kind: 'tap', r: 'slots[1]', on: 'px-2-turn', t: 3.6 },
        { dev: 'phone', kind: 'tap', r: C('C3'), t: 4.7 },
        { dev: 'phone', r: C('C3'), on: 'px-3-drop', t: 5.15, c: 'ok', pad: 2, round: 6 },
        { dev: 'host', r: C('C3'), on: 'h-3-drop', t: 5.15, c: 'ok', pad: 2, round: 6, label: '내 말이 된다', labPos: 'right' },
      ],
      swaps: [
        { dev: 'phone', img: 'px-1-cap', t: 0.8 }, { dev: 'host', img: 'h-1-cap', t: 0.8 },
        { dev: 'phone', img: 'px-2-turn', t: 3.0 }, { dev: 'host', img: 'h-2-turn', t: 3.0 },
        { dev: 'phone', img: 'px-3-dropsel', t: 3.85 },
        { dev: 'phone', img: 'px-3-drop', t: 5.0 }, { dev: 'host', img: 'h-3-drop', t: 5.0 },
      ] },

    { step: 3, badge: '규칙 3', layout: 'hp', host: 'h-4-turn', phone: 'px-4-turn', phoneLabel: '내 폰',
      say: '셋. 자가 상대 끝줄에 들어가면 후가 되어, 더 많은 방향으로 움직입니다.',
      cap: '<b>자</b>가 상대 끝줄에 들어가면 <b>후</b>가 되어, 더 많은 방향으로 움직입니다.',
      marks: [
        { dev: 'phone', kind: 'tap', r: C('C3'), t: 0.5 },
        { dev: 'phone', kind: 'tap', r: C('C4'), t: 1.6 },
        { dev: 'phone', r: C('C4'), on: 'px-5-promo', t: 2.1, c: 'ok', pad: 2, round: 6 },
        { dev: 'host', r: C('C4'), on: 'h-5-promo', t: 2.1, c: 'ok', pad: 2, round: 6, label: '자 → 후', labPos: 'right' },
      ],
      swaps: [{ dev: 'phone', img: 'px-5-sel', t: 0.8 }, { dev: 'phone', img: 'px-5-promo', t: 1.9 }, { dev: 'host', img: 'h-5-promo', t: 1.9 }] },

    { step: 4, badge: '주의', badgeC: 'bad', layout: 'ps', phone: 'px-3-dropsel', phoneLabel: '포로를 내려놓을 때',
      say: '단, 포로를 상대 끝줄에는 놓을 수 없습니다. 한 수는 구십 초, 넘기면 집니다.',
      cap: '단, 포로를 <b>상대 끝줄</b>에는 놓을 수 없습니다. 한 수는 <b>90초</b>, 넘기면 <i class="bad">집니다</i>.',
      marks: [
        { dev: 'phone', r: C('C4'), t: 0.7, until: 3.3, c: 'bad', pad: 2, round: 6 },
        { dev: 'phone', r: 'status', t: 3.5, c: 'bad', pad: 2, round: 8 },
      ],
      side: { lines: [
        { html: '포로는 <b>상대 끝줄</b>에 못 놓는다<small>초록으로 밝혀진 칸에만 놓을 수 있습니다</small>', c: 'bad', t: 0.6 },
        { html: '한 수는 <b>90초</b>. 넘기면 <b>패배</b>', c: 'bad', t: 3.4 },
      ] } },

    { step: 5, badge: '승리', badgeC: 'ok', layout: 'hp', host: 'h-6-turn', phone: 'px-6-turn', phoneLabel: '내 폰', min: 3.0,
      say: '상대 왕을 잡으면 승리.',
      cap: '<b>상대 왕</b>을 잡으면 승리.',
      marks: [
        { dev: 'phone', kind: 'tap', r: C('C4'), t: 0.35 },
        { dev: 'phone', kind: 'tap', r: C('B4'), t: 1.2 },
        { dev: 'host', r: 'result', on: 'h-7-win', t: 1.8, c: 'ok', pad: 3, round: 10 },
      ],
      swaps: [{ dev: 'phone', img: 'px-7-sel', t: 0.6 }, { dev: 'phone', img: 'px-7-win', t: 1.45 }, { dev: 'host', img: 'h-7-win', t: 1.45 }] },

    { step: 5, kind: 'recap', badge: '승리', badgeC: 'ok', hold: 0.7,
      say: '내 왕이 상대 끝줄에 들어가 한 차례를 버텨도 승리합니다.',
      cap: '<b>내 왕</b>이 상대 끝줄에 들어가 <b>한 차례를 버텨도</b> 승리합니다.',
      rows: [
        { k: '규칙 1', v: '내 차례에 말 하나를 <b>한 칸</b>. 점이 방향' },
        { k: '규칙 2', v: '잡은 말은 <b>포로</b>. 빈칸에 내려놓아 쓴다' },
        { k: '규칙 3', v: '자가 상대 끝줄에 가면 <b>후</b>' },
        { k: '주의', v: '포로는 끝줄에 못 놓는다. 한 수 90초', c: 'bad' },
      ],
      win: '상대 <b>왕을 잡거나</b><br>내 왕이 끝줄에서<br><b>한 차례 버티면</b>', winAt: 0.6 },
  ],
};
