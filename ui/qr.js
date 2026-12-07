// 참가 주소를 QR 코드 그림(SVG)으로 만든다. 페이지 안에서 만들고, 주소를 다른 사이트로 보내지 않는다.
// 부호화는 vendor/qrcode/qrcode.js(qrcode-generator, MIT)가 하고, 여기서는 검은 칸을 SVG 하나로 그린다.

import qrcode from '../vendor/qrcode/qrcode.js';

/** 글자를 QR 칸 표로 바꾼다. 오류 정정은 M(약 15% 가려져도 읽힘), 크기는 글자 길이에 맞춰 자동. */
export function qrMatrix(text) {
  const qr = qrcode(0, 'M');
  qr.addData(String(text), 'Byte');
  qr.make();
  const n = qr.getModuleCount();
  return Array.from({ length: n }, (_, r) => Array.from({ length: n }, (_, c) => qr.isDark(r, c)));
}

/**
 * QR 코드 SVG. 흰 바탕에 검은 칸이고, 둘레에 4칸의 빈 테두리를 둔다(어두운 화면 위에서도 폰 카메라가 읽게).
 * 크기는 CSS로 정한다(viewBox만 있고 width·height는 없음).
 */
export function qrSvg(text, { label = '' } = {}) {
  const m = qrMatrix(text);
  const pad = 4, size = m.length + pad * 2;
  let d = '';
  m.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (!row[c]) continue;
      let w = 1;
      while (c + w < row.length && row[c + w]) w++;   // 가로로 이어진 검은 칸은 한 조각으로
      d += `M${c + pad} ${r + pad}h${w}v1h-${w}z`;
      c += w - 1;
    }
  });
  const aria = label ? ` role="img" aria-label="${label.replace(/[&<>"]/g, (ch) => `&#${ch.charCodeAt(0)};`)}"` : ' aria-hidden="true"';
  return `<svg class="qr" viewBox="0 0 ${size} ${size}" shape-rendering="crispEdges"${aria}><rect width="${size}" height="${size}" fill="#fff"/><path d="${d}" fill="#000"/></svg>`;
}
