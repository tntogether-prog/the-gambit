// 방송식 설명 영상에서 게임마다 같이 쓰는 그림: 체스 폰 모양 플레이어, 폰, 누르는 표시, 말 깃발, 점수판, 딱지, 스톱워치, 판 표시.
// (결! 합!은 처음 만든 편이라 mg-gyeol-hap.mjs 안에 같은 것을 따로 갖고 있다.)
export const pawnSvg = (id = 'pg', c1 = '#f4f7fc', c2 = '#8d9ab3', c3 = '#c3ccdb') => `<svg viewBox="0 0 130 184"><defs><linearGradient id="${id}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${c1}"/><stop offset="1" stop-color="${c2}"/></linearGradient></defs>
<path d="M47 70 Q65 84 83 70 L103 152 H27 Z" fill="url(#${id})"/><rect x="14" y="148" width="102" height="24" rx="11" fill="url(#${id})"/>
<ellipse cx="65" cy="70" rx="27" ry="8" fill="${c3}"/><circle cx="65" cy="40" r="29" fill="url(#${id})"/></svg>`;

export function kit(h, { L, R, PYT = 336, PYR = PYT, PW = 150, PH = 212 }) {
  const { a, show } = h;
  const el = [], css = [];
  const top = (cx) => (cx === R ? PYR : PYT);
  const phoneX = (cx) => (cx === L ? cx + 84 : cx - 84 - 38);
  const k = {
    el, css, L, R, PYT, PYR, PW, PH,
    /** 플레이어 둘. fx[k] = 그 플레이어에 거는 추가 animation(흐리게 등) */
    pawns(t, { fx = ['', ''], phoneOut, svgs = [pawnSvg('pgL'), pawnSvg('pgR')] } = {}) {
      [L, R].forEach((cx, i) => el.push(`<div class="who"${fx[i] ? ` style="animation:${fx[i]}"` : ''}><div class="pawn" style="left:${cx - PW / 2}px;top:${top(cx)}px;animation:${a('pop', t + i * 0.12, 0.45)}">${svgs[i]}</div>
        <i class="phone" style="left:${phoneX(cx)}px;top:${top(cx) + 128}px;animation:${a('pop', t + 0.12 + i * 0.12, 0.4)}${phoneOut !== undefined ? `,${a('out', phoneOut, 0.25, 'ease', 'forwards')}` : ''}"></i></div>`));
    },
    glow: (cx, t1, t2, c = '') => el.push(`<i class="glow ${c}" style="left:${cx - 110}px;top:${top(cx) + 170}px;${show(t1, t2, 'fade', 0.3)}"></i>`),
    tap: (cx, t) => el.push(`<i class="tap" style="left:${phoneX(cx) + 19}px;top:${top(cx) + 128 + 33}px;animation:${a('tap', t, 0.6, 'ease-out')}"></i>`),
    spark: (cx, t) => el.push(`<svg class="spark" viewBox="0 0 80 40" style="left:${cx - 40}px;top:${top(cx) - 40}px;${show(t, t + 0.7, 'pop', 0.3)}"><path d="M14 34 L4 14 M40 30 V4 M66 34 L76 14" stroke="#ffc24d" stroke-width="6" stroke-linecap="round" fill="none"/></svg>`),
    /** 점수판: [[시각, 점수], …] */
    score: (cx, list) => el.push(`<div class="score" style="left:${cx - 58}px;top:${top(cx) + 216}px;animation:${a('pop', list[0][0], 0.4)}">${list.map(([t, v], i) => `<b class="${v < 0 ? 'neg' : ''}" style="${show(t, list[i + 1] ? list[i + 1][0] : undefined, i ? 'pop' : 'fade', 0.3)}">${String(v).replace('-', '−')}</b>`).join('')}<span>점</span></div>`),
    /** 말 깃발. noAt이 있으면 그때 빨간 X가 붙고 어두워진다 */
    flag: (cx, row, html, t1, t2, c = '', noAt) => el.push(`<div class="flag ${cx === L ? 'l' : 'r'} ${c}" style="${cx === L ? `left:${L + 136}px` : `right:${1280 - R + 136}px`};top:${top(cx) + 52 + row * 66}px;animation:${a('pop', t1, 0.35)}${noAt ? `,${a('nofl', noAt, 0.25, 'ease', 'forwards')}` : ''},${a('out', t2, 0.25, 'ease', 'forwards')}">${html}${noAt ? `<i class="xb" style="animation:${a('pop', noAt, 0.35)}">✕</i>` : ''}</div>`),
    /** 머리 위 딱지(+1, −1, 승리) */
    tagAt: (cx, text, c, t1, t2) => el.push(`<b class="pt ${c}" style="left:${cx}px;top:${top(cx) - (c === 'win' ? 64 : 58)}px;${show(t1, t2, 'stampc', c === 'win' ? 0.5 : 0.45)}">${text}</b>`),
    /** 가운데 맞춘 작은 알림 */
    note: (x, y, html, t1, t2, c = '') => el.push(`<span class="note ${c}" style="left:${x}px;top:${y}px;${show(t1, t2, 'popc', 0.35)}">${html}</span>`),
    /** 스톱워치: from부터 1초에 하나씩 줄어든다 */
    stopwatch(x, y, t1, t2, from, unit = '초', n = 5) {
      const C = 2 * Math.PI * 20, id = `pie${el.length}`;
      css.push(`@keyframes ${id}{from{stroke-dasharray:0 ${C}}to{stroke-dasharray:${(C * 0.42).toFixed(1)} ${C}}}`);
      const nums = Array.from({ length: n }, (_, i) => `<b style="${show(t1 + 0.45 + (i ? i * 1.0 : -0.45), t1 + 0.45 + (i + 1) * 1.0, i ? 'fade' : 'pop', i ? 0.15 : 0.4)}">${from - i}</b>`).join('');
      el.push(`<div class="sw" style="left:${x}px;top:${y}px;${show(t1, t2, 'pop', 0.4)}"><svg viewBox="0 0 100 100"><rect x="44" y="2" width="12" height="12" rx="3" fill="#e9edf5"/><circle cx="50" cy="56" r="40" fill="#161b26" stroke="#e9edf5" stroke-width="6"/><circle cx="50" cy="56" r="20" fill="none" stroke="#ffc24d" stroke-width="40" transform="rotate(-90 50 56)" style="animation:${a(id, t1 + 0.45, 4.2, 'linear')}"/></svg>${nums}<span>${unit}</span></div>`);
    },
    /** 판(회) 표시 n개를 t1~t2 사이에 차례로 켠다. 켜지는 시각 배열을 돌려준다 */
    rounds(n, perRow, y, tShow, t1, t2, label) {
      const step = (t2 - t1) / n, x0 = 640 - (Math.min(n, perRow) * 72 - 14) / 2, times = [];
      for (let i = 0; i < n; i++) {
        times.push(t1 + i * step);
        el.push(`<span class="round" style="left:${x0 + (i % perRow) * 72}px;top:${y + Math.floor(i / perRow) * 72}px;animation:${a('pop', tShow + i * 0.03, 0.3)}"><b>${i + 1}</b><i style="animation:${a('fade', t1 + i * step, 0.15, 'ease')}">${i + 1}</i></span>`);
      }
      if (label) el.push(`<span class="roundlab" style="left:640px;top:${y + Math.ceil(n / perRow) * 72 + 4}px;${show(tShow + 0.3, undefined, 'fadec', 0.3)}">${label}</span>`);
      return times;
    },
  };
  css.push(`
@keyframes stampc{0%{opacity:0;transform:translate(-50%,0) scale(1.8) rotate(-5deg)}60%{opacity:1;transform:translate(-50%,0) scale(.95)}100%{opacity:1;transform:translate(-50%,0) scale(1)}}
@keyframes popc{0%{opacity:0;transform:translate(-50%,0) scale(.55)}70%{opacity:1;transform:translate(-50%,0) scale(1.07)}100%{opacity:1;transform:translate(-50%,0) scale(1)}}
@keyframes fadec{from{opacity:0;transform:translate(-50%,0)}to{opacity:1;transform:translate(-50%,0)}}
@keyframes tap{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}25%{opacity:.95}100%{opacity:0;transform:translate(-50%,-50%) scale(1.5)}}
@keyframes dimp{to{opacity:.4}}
@keyframes nofl{to{background:#4a2630;color:#e7b9bd}}
.who{position:absolute;left:0;top:0}
.pawn{position:absolute;width:${PW}px;height:${PH}px;z-index:4;filter:drop-shadow(0 10px 16px #000a)}.pawn svg{display:block;width:100%;height:100%}
.phone{position:absolute;width:38px;height:66px;border-radius:9px;background:#0b0d12;border:3px solid #c9d2e2;box-shadow:0 6px 14px #0009;z-index:5}
.phone::after{content:"";position:absolute;left:5px;right:5px;bottom:7px;height:13px;border-radius:4px;background:var(--amber)}
.tap{position:absolute;width:70px;height:70px;border-radius:50%;background:#ffffff55;border:3px solid #fff;z-index:9;opacity:0}
.spark{position:absolute;width:80px;height:40px;z-index:6;opacity:0}
.glow{position:absolute;width:220px;height:56px;border-radius:50%;background:radial-gradient(ellipse,#ffc24dee 0%,#ffc24d66 45%,transparent 70%);z-index:3;opacity:0}
.glow.gold{background:radial-gradient(ellipse,#ffe07aff 0%,#ffc24d99 50%,transparent 72%);height:64px;width:236px;margin-left:-8px;margin-top:-4px}
.score{position:absolute;width:116px;height:48px;border-radius:13px;background:var(--panel);border:1px solid var(--line);z-index:4}
.score b{position:absolute;left:0;width:74px;text-align:right;top:0;line-height:46px;font-size:36px;font-weight:900;opacity:0}.score b.neg{color:var(--red)}
.score span{position:absolute;right:13px;top:0;line-height:48px;font-size:20px;font-weight:700;color:var(--dim)}
.flag{position:absolute;height:58px;display:flex;align-items:center;gap:12px;padding:0 20px;border-radius:12px;background:#6d5efc;color:#fff;font-size:31px;font-weight:800;white-space:nowrap;z-index:7;box-shadow:0 6px 18px #0008}
.flag.l{border-bottom-left-radius:0}.flag.r{border-bottom-right-radius:0}
.flag.big{font-size:36px;font-weight:900}.flag.gy{background:var(--amber);color:#1c1300}.flag.think{background:var(--panel2);border:2px dashed #8ea0c0;color:var(--ink);font-size:27px}
.flag small{font-size:19px;font-weight:700;opacity:.9}
.xb{position:absolute;left:-17px;top:-17px;width:38px;height:38px;border-radius:50%;background:var(--red);color:#fff;font-style:normal;font-size:23px;font-weight:900;display:flex;align-items:center;justify-content:center;border:3px solid #fff;opacity:0}
.pt{position:absolute;font-size:36px;font-weight:900;padding:2px 22px;border-radius:99px;white-space:nowrap;z-index:9;box-shadow:0 6px 18px #0009}
.pt.ok{background:var(--mint);color:#04170f}.pt.bad{background:var(--red);color:#1d0304}
.pt.win{font-size:42px;padding:4px 30px;background:linear-gradient(#ffe08a,#f0a81e);color:#2a1a00;border:2px solid #fff3c4}
.note{position:absolute;height:40px;line-height:38px;padding:0 18px;border-radius:99px;font-size:23px;font-weight:800;background:var(--panel2);border:1px solid #4a5876;color:var(--ink);white-space:nowrap;z-index:8}
.note.amber{background:var(--amber);border-color:var(--amber);color:#1c1300}.note.bad{background:#3a1c22;border-color:#8a343a;color:#ffb3b5}.note.ok{background:#12352a;border-color:#1f6149;color:var(--mint)}
.sw{position:absolute;width:124px;height:124px;z-index:6}.sw svg{display:block;width:100%;height:100%;filter:drop-shadow(0 6px 12px #0009)}
.sw b{position:absolute;left:0;width:100%;top:42px;text-align:center;font-size:40px;font-weight:900;line-height:1;color:#fff;text-shadow:0 1px 4px #000,0 0 8px #000;opacity:0}
.sw span{position:absolute;left:0;width:100%;top:84px;text-align:center;font-size:16px;font-weight:800;color:#fff;text-shadow:0 1px 3px #000}
.round{position:absolute;width:58px;height:58px;border-radius:50%;background:var(--panel);border:2px solid var(--line);z-index:4}
.round b,.round i{position:absolute;inset:-2px;border-radius:50%;display:flex;align-items:center;justify-content:center;font-size:25px;font-weight:900;font-style:normal;color:#8b96aa}
.round i{background:var(--amber);color:#1c1300;opacity:0}
.roundlab{position:absolute;font-size:22px;font-weight:800;color:var(--dim);z-index:4}
`);
  return k;
}
