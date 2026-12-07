// 대기실 참가 주소 QR 코드(ui/qr.js) 테스트. QR 코드의 생김새 규칙(크기, 모서리의 위치 표시, 줄무늬)과 SVG 모양을 본다.
// 찍었을 때 실제로 주소가 읽히는지는 여기서 보지 않는다(해독기가 없음). 12월 7일에 크롬 화면 캡처를 해독기 두 가지로 읽어 확인했다(docs/REPORT.md).

import test from 'node:test';
import assert from 'node:assert/strict';
import { qrMatrix, qrSvg } from '../ui/qr.js';

const REAL = 'https://tntogether-prog.github.io/the-gambit/play.html?room=ABCDE';

/** (r, c)에서 시작하는 7×7 위치 표시: 바깥 테두리 검정, 그 안 한 줄 흰색, 가운데 3×3 검정. */
function finderAt(m, r0, c0) {
  for (let r = 0; r < 7; r++) for (let c = 0; c < 7; c++) {
    const ring = Math.max(Math.abs(r - 3), Math.abs(c - 3));
    if (m[r0 + r][c0 + c] !== (ring !== 2)) return false;
  }
  return true;
}

test('QR 코드: 실제 주소 길이(65자)는 37×37칸이고 세 모서리에 위치 표시와 줄무늬가 있다', () => {
  const m = qrMatrix(REAL);
  assert.equal(m.length, 37, '5형(37×37칸)이어야 한다');
  assert.ok(m.every((row) => row.length === 37));
  assert.ok(finderAt(m, 0, 0) && finderAt(m, 0, 30) && finderAt(m, 30, 0), '왼쪽 위, 오른쪽 위, 왼쪽 아래의 위치 표시');
  for (let i = 8; i < 29; i++) {
    assert.equal(m[6][i], i % 2 === 0, `가로 줄무늬 ${i}`);
    assert.equal(m[i][6], i % 2 === 0, `세로 줄무늬 ${i}`);
  }
  assert.equal(m[4 * 5 + 9][8], true, '항상 검정인 칸');
});

test('QR 코드: 같은 주소는 같은 그림, 방 코드가 다르면 다른 그림', () => {
  assert.deepEqual(qrMatrix(REAL), qrMatrix(REAL));
  assert.notDeepEqual(qrMatrix(REAL), qrMatrix(REAL.replace('ABCDE', 'ABCDF')));
});

test('QR 코드: SVG는 흰 바탕에 둘레 4칸의 빈 테두리를 두고, 크기는 CSS에 맡긴다', () => {
  const svg = qrSvg(REAL, { label: '참가 주소 "QR" <코드>' });
  assert.match(svg, /^<svg class="qr" viewBox="0 0 45 45" shape-rendering="crispEdges" role="img" aria-label="[^"<>]*">/);
  assert.ok(!/ (width|height)=/.test(svg.slice(0, svg.indexOf('>'))), 'svg 태그에 고정 크기를 쓰지 않는다');
  assert.ok(svg.includes('<rect width="45" height="45" fill="#fff"/>'));
  const path = /<path d="([^"]+)" fill="#000"\/>/.exec(svg);
  assert.ok(path, '검은 칸은 path 하나');
  // path가 그리는 칸을 다시 표로 만들어 원래 표와 같은지 본다
  const m = qrMatrix(REAL);
  const drawn = m.map((row) => row.map(() => false));
  for (const [, x, y, w] of path[1].matchAll(/M(\d+) (\d+)h(\d+)v1h-\3z/g)) {
    for (let i = 0; i < Number(w); i++) drawn[Number(y) - 4][Number(x) - 4 + i] = true;
  }
  assert.deepEqual(drawn, m);
  assert.match(qrSvg('x'), /aria-hidden="true"/, '이름표가 없으면 읽어 주기에서 감춘다');
});
