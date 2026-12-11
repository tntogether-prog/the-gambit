// 게임 설명 영상 만들기: 대본(story)과 실제 화면 캡처로 장면을 짜고, 크롬에서 한 프레임씩 찍어 ffmpeg로 묶는다.
//   node build.mjs <story.mjs> <출력.mp4> [--still 초,초,…] [--html]
// 대본의 문장마다 음성 파일(<음성폴더>/<번호>.wav)이 있으면 그 길이에 장면 길이를 맞추고 소리를 넣는다. 없으면 글자 수로 어림한다.
import { readFile, writeFile, mkdir, access } from 'node:fs/promises';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [storyPath, outPath, ...flags] = process.argv.slice(2);
const stills = (flags.find((f) => f.startsWith('--still=')) || '').replace('--still=', '').split(',').filter(Boolean).map(Number);
const story = (await import(pathToFileURL(path.resolve(storyPath)).href)).default;
const DIR = path.dirname(path.resolve(storyPath));
const CAP = path.resolve(DIR, story.cap);
const AUDIO = path.resolve(DIR, story.audio || `audio/${story.id}`);
const W = 1280, H = 720, FPS = Number(process.env.FPS || 24);
const exists = (p) => access(p).then(() => true, () => false);
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;');

// ── 장면 길이: 음성이 있으면 음성 길이 + 여유, 없으면 음절 수로 어림 ──
const PAD = story.pad ?? 0.45;
const RATE = Number(process.env.RATE || 6.8);   // 음성이 없을 때 어림하는 말 빠르기(음절/초)
const syll = (s) => (s.match(/[가-힣]/g) || []).length + (s.match(/[0-9]/g) || []).length * 1.2;
let t0 = 0;
const scenes = [];
for (const [i, sc] of story.scenes.entries()) {
  const wav = `${AUDIO}/${String(i + 1).padStart(2, '0')}.wav`;
  let voice = null, dur;
  if (await exists(wav)) {
    voice = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]).toString().trim());
    dur = voice + PAD + (sc.hold || 0);
  } else dur = syll(sc.say) / RATE + PAD + 0.15 + (sc.hold || 0);
  // 장면 안의 마지막 움직임이 끝나고도 조금은 보이게 한다
  const times = [...(sc.marks || []).map((m) => m.t + (m.stagger || 0) * 4), ...(sc.swaps || []).map((x) => x.t), ...(sc.stamps || []).map((x) => x.t),
    ...((sc.side && sc.side.lines) || []).map((x) => x.t), ...((sc.side && sc.side.groups) || []).flatMap((g) => [g.t, ...(g.rows || []).map((r) => r.t), g.res ? g.res.t : 0])];
  dur = Math.max(dur, sc.min || 0, times.length ? Math.max(...times) + 1.0 : 0);
  scenes.push({ ...sc, i, start: t0, dur, wav: voice ? wav : null, voice });
  t0 += dur;
}
const TOTAL = t0 + 0.4;

// ── 화면 캡처 정보 ──
const capInfo = {};
async function cap(name) {
  if (!capInfo[name]) capInfo[name] = { ...JSON.parse(await readFile(`${CAP}/${name}.json`, 'utf8')), url: pathToFileURL(`${CAP}/${name}.png`).href };
  return capInfo[name];
}
const rectOf = (info, r) => {
  if (Array.isArray(r)) return r;
  const m = /^(\w+)(?:\[(\d+)\])?$/.exec(r);
  let v = info.rects[m[1]];
  if (!v) throw new Error(`자리 이름이 없음: ${r}`);
  if (m[2] !== undefined && !(typeof v[0] === 'number' && m[2] === '0')) v = v[Number(m[2])];
  if (!v || typeof v[0] !== 'number') throw new Error(`자리 하나가 아님: ${r}`);
  return v;
};
/** 여러 자리를 한데 감싸는 네모 */
const union = (rs) => { const x = Math.min(...rs.map((r) => r[0])), y = Math.min(...rs.map((r) => r[1])); return [x, y, Math.max(...rs.map((r) => r[0] + r[2])) - x, Math.max(...rs.map((r) => r[1] + r[3])) - y]; };

// ── 배치: 가운데 영역(y 60~596)에 공용 화면과 폰을 놓는다 ──
const MID_Y = 62, MID_H = 530;
const HOST_S = 0.72, PHONE_S = 0.58;
const LAYOUT = {
  hp: { host: 124, phone: 916 },          // 공용 화면 + 폰
  hs: { host: 40, side: [812, 428] },     // 공용 화면 + 설명 칸
  ps: { phone: 150, side: [470, 700] },   // 폰 + 설명 칸
  h: { host: 271 },
  sp: { side: [70, 700], phone: 900 },
};
const anim = (name, at, dur, extra = '') => `animation:${name} ${dur}s ${extra || 'cubic-bezier(.2,.8,.2,1)'} ${at.toFixed(3)}s both`;

async function deviceHtml(kind, sc, x) {
  const first = sc[kind];
  if (!first) return '';
  const s = kind === 'host' ? HOST_S : PHONE_S;
  const info = await cap(first);
  // 공용 화면은 위쪽 줄(방 코드, 시험 서버 주소)을 잘라 내고 게임 화면만 보인다
  const cut = kind === 'host' && info.rects.topbar ? info.rects.topbar[3] : 0;
  const w = info.vp.width * s, h = (info.vp.height - cut) * s, ih = info.vp.height * s;
  const y = MID_Y + (MID_H - h) / 2 + (kind === 'phone' ? 6 : 4);
  const imgs = [`<img src="${info.url}" style="width:${w}px;height:${ih}px;top:${-cut * s}px">`];
  let cur = info;
  const order = [];
  for (const sw of sc.swaps || []) {
    if (sw.dev !== kind) continue;
    const ni = await cap(sw.img);
    imgs.push(`<img src="${ni.url}" style="width:${w}px;height:${ih}px;top:${-cut * s}px;${anim('fade', sc.start + sw.t, 0.28, 'ease')}">`);
    order.push({ t: sw.t, info: ni });
  }
  const infoAt = (t) => { let c = info; for (const o of order) if (t >= o.t) c = o.info; return c; };
  const marks = [];
  for (const m of sc.marks || []) {
    if ((m.dev || 'host') !== kind) continue;
    const src = m.on ? await cap(m.on) : infoAt(m.t);
    const rs = (Array.isArray(m.r) && typeof m.r[0] !== 'number' ? m.r : [m.r]).map((r) => rectOf(src, r));
    const list = m.join ? [union(rs)] : rs;
    const padPx = m.pad ?? 4;
    list.forEach((r, k) => {
      const at = sc.start + m.t + (m.stagger || 0) * k;
      const end = m.until !== undefined ? `,fade .25s ease ${(sc.start + m.until).toFixed(3)}s reverse forwards` : '';
      const st = `left:${r[0] * s - padPx}px;top:${(r[1] - cut) * s - padPx}px;width:${r[2] * s + padPx * 2}px;height:${r[3] * s + padPx * 2}px;`;
      if (m.kind === 'tap') {
        marks.push(`<i class="tap" style="left:${(r[0] + r[2] / 2) * s}px;top:${(r[1] - cut + r[3] / 2) * s}px;${anim('tap', at, 0.7, 'ease-out')}"></i>`);
      } else {
        marks.push(`<div class="ring ${m.c || ''}" style="${st}border-radius:${m.round ?? 12}px;animation:ring .5s cubic-bezier(.2,.8,.2,1) ${at.toFixed(3)}s both${end}">${m.label && k === list.length - 1 ? `<b class="lab ${m.labPos || 'top'}">${m.label}</b>` : ''}</div>`);
      }
    });
  }
  const label = kind === 'host' ? '공용 화면' : (sc.phoneLabel || '내 폰');
  // 폰 주인이 장면 안에서 바뀌면 이름표도 바꾼다
  const l2 = kind === 'phone' && sc.phoneLabel2;
  const labels = l2
    ? `<span class="dev-label" style="animation:fade .2s ease ${(sc.start + l2.t).toFixed(3)}s reverse forwards">${label}</span><span class="dev-label on" style="${anim('pop', sc.start + l2.t, 0.4)}">${l2.text}</span>`
    : `<span class="dev-label">${label}</span>`;
  return `<div class="dev ${kind}" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px">${labels}<div class="dev-clip">${imgs.join('')}</div>${marks.join('')}</div>`;
}

/** 설명 칸: 캡처에서 오려 낸 그림 조각, 따져 보는 줄, 판정 */
async function sideHtml(sc, [x, w]) {
  const sd = sc.side;
  if (!sd) return '';
  const parts = [];
  if (sd.title) parts.push(`<p class="sd-title" style="${anim('rise', sc.start + (sd.titleAt ?? 0.15), 0.4)}">${sd.title}</p>`);
  for (const g of sd.groups || []) {
    const info = await cap(g.from);
    const k = g.k || 0.62;
    const crops = g.crops.map((r, n) => {
      const [rx, ry, rw, rh] = rectOf(info, r);
      return `<i class="crop" style="width:${rw * k}px;height:${rh * k}px;background-image:url(${info.url});background-size:${info.vp.width * k}px ${info.vp.height * k}px;background-position:${-rx * k}px ${-ry * k}px;${anim('pop', sc.start + g.t + n * 0.12, 0.4)}"></i>`;
    }).join('');
    const rows = (g.rows || []).map((r) => `<p class="sd-row ${r.ok === false ? 'bad' : r.ok ? 'ok' : ''}" style="${anim('rise', sc.start + r.t, 0.35)}"><span>${r.k}</span><b>${r.v}</b></p>`).join('');
    const res = g.res ? `<p class="sd-res ${g.res.ok ? 'ok' : 'bad'}" style="${anim('stamp', sc.start + g.res.t, 0.45)}">${g.res.text}</p>` : '';
    parts.push(`<div class="sd-group"><div class="crops">${crops}</div>${rows}${res}</div>`);
  }
  for (const l of sd.lines || []) parts.push(`<p class="sd-line ${l.c || ''}" style="${anim('rise', sc.start + l.t, 0.4)}">${l.html}</p>`);
  return `<div class="side" style="left:${x}px;top:${MID_Y}px;width:${w}px;height:${MID_H}px">${parts.join('')}</div>`;
}

function topHtml(sc) {
  const steps = story.steps.map((s, k) => `<span class="step ${k === sc.step ? 'on' : k < sc.step ? 'done' : ''}">${s}</span>`).join('');
  return `<div class="top"><span class="name">${esc(story.title)}</span><span class="sub">게임 설명</span><span class="steps">${steps}</span></div>`;
}

function capHtml(sc) {
  const badge = sc.badge ? `<span class="badge ${sc.badgeC || ''}" style="${anim('pop', sc.start + 0.05, 0.4)}">${sc.badge}</span>` : '';
  return `<div class="cap">${badge}<p style="${anim('rise', sc.start + 0.08, 0.4)}">${sc.cap}</p></div>`;
}

async function sceneHtml(sc) {
  const z = 10 + sc.i;
  const wrap = (inner) => `<section class="scene" style="z-index:${z};animation:fade .28s linear ${sc.start.toFixed(3)}s both,hide .01s linear ${(sc.start + sc.dur + 0.35).toFixed(3)}s forwards">${inner}</section>`;
  if (sc.kind === 'intro') {
    const bg = sc.bg ? await cap(sc.bg) : null;
    const chips = (sc.chips || []).map((c, k) => `<span style="${anim('pop', sc.start + 0.9 + k * 0.12, 0.4)}">${c}</span>`).join('');
    return wrap(`${bg ? `<div class="intro-bg" style="background-image:url(${bg.url})"></div>` : ''}<div class="intro">
      <p class="intro-k" style="${anim('rise', sc.start + 0.05, 0.4)}">${sc.kicker || '게임 설명'}</p>
      <h1 style="${anim('title', sc.start + 0.12, 0.6)}">${esc(story.title)}</h1>
      <p class="intro-tag" style="${anim('rise', sc.start + 0.55, 0.45)}">${sc.tagline}</p>
      <p class="intro-chips">${chips}</p></div>`);
  }
  if (sc.kind === 'recap') {
    const rows = sc.rows.map((r, k) => `<li class="${r.c || ''}" style="${anim('rise', sc.start + 0.15 + k * (r.gap ?? 0.22), 0.4)}"><span class="rk">${r.k}</span><span class="rv">${r.v}</span></li>`).join('');
    return wrap(`${topHtml(sc)}<div class="recap"><ol>${rows}</ol><p class="win" style="${anim('stamp', sc.start + (sc.winAt ?? 1.3), 0.5)}"><span>승리 조건</span><em>${sc.win}</em></p></div>${capHtml(sc)}`);
  }
  const L = LAYOUT[sc.layout || 'hp'];
  const parts = [topHtml(sc)];
  if (L.host !== undefined) parts.push(await deviceHtml('host', sc, L.host));
  if (L.phone !== undefined) parts.push(await deviceHtml('phone', sc, L.phone));
  if (L.side) parts.push(await sideHtml(sc, L.side));
  for (const s of sc.stamps || []) parts.push(`<b class="stampx ${s.c || ''}" style="left:${s.x}px;top:${s.y}px;${anim('stamp', sc.start + s.t, 0.5)}${s.until !== undefined ? `,fade .25s ease ${(sc.start + s.until).toFixed(3)}s reverse forwards` : ''}">${s.text}</b>`);
  parts.push(capHtml(sc));
  return wrap(parts.join(''));
}

const CSS = `
:root{--bg:#0b0d12;--panel:#151a24;--panel2:#1d2431;--line:#2b3445;--ink:#eef2f8;--dim:#96a1b5;--red:#ff5a5f;--amber:#ffc24d;--mint:#45d9a0;--blue:#5aa2ff}
*{box-sizing:border-box}html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:var(--bg);color:var(--ink);font-family:Pretendard,sans-serif;-webkit-font-smoothing:antialiased}
p,h1,ol,li{margin:0;padding:0;list-style:none;word-break:keep-all}
.scene{position:absolute;inset:0;background:var(--bg);opacity:0;overflow:hidden}
@keyframes hide{from{opacity:0}to{opacity:0}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes pop{0%{opacity:0;transform:scale(.6)}70%{opacity:1;transform:scale(1.06)}100%{opacity:1;transform:scale(1)}}
@keyframes title{0%{opacity:0;transform:scale(1.25);letter-spacing:.12em}100%{opacity:1;transform:scale(1);letter-spacing:0}}
@keyframes stamp{0%{opacity:0;transform:scale(1.7) rotate(-4deg)}60%{opacity:1;transform:scale(.96) rotate(0)}100%{opacity:1;transform:scale(1)}}
@keyframes ring{0%{opacity:0;transform:scale(1.22)}60%{opacity:1;transform:scale(.985)}100%{opacity:1;transform:scale(1)}}
@keyframes tap{0%{opacity:0;transform:translate(-50%,-50%) scale(.3)}25%{opacity:.95}100%{opacity:0;transform:translate(-50%,-50%) scale(1.5)}}
@keyframes bar{from{width:0}to{width:100%}}
.bar{position:absolute;left:0;top:0;height:4px;background:var(--amber);z-index:99;animation:bar ${TOTAL.toFixed(3)}s linear 0s both}
.top{position:absolute;left:0;top:4px;width:100%;height:52px;display:flex;align-items:center;padding:0 30px;gap:12px}
.top .name{font-weight:800;font-size:25px;letter-spacing:-.02em}.top .sub{font-size:15px;color:var(--dim);font-weight:600;padding-top:4px}
.steps{margin-left:auto;display:flex;gap:6px}.step{font-size:14px;font-weight:600;padding:4px 11px;border-radius:99px;border:1px solid var(--line);color:#5d687c}
.step.done{color:var(--dim);border-color:#3a455a}.step.on{background:var(--amber);border-color:var(--amber);color:#1c1300;font-weight:800}
.dev{position:absolute}.dev-clip{position:absolute;inset:0;overflow:hidden;border-radius:12px;border:1px solid var(--line);background:var(--bg)}
.dev.phone .dev-label{top:-27px}.dev-label.on{color:#1c1300;background:var(--amber);border-color:var(--amber)}.dev.phone .dev-clip{inset:-5px;border-radius:26px;border:5px solid #323c50;box-shadow:0 10px 40px #000a}.dev.host .dev-clip{box-shadow:0 10px 40px #0008}
.dev-clip img{position:absolute;left:0;top:0;display:block}
.dev-label{position:absolute;left:0;right:0;margin:0 auto;width:max-content;top:-8px;z-index:3;font-size:13px;font-weight:700;color:var(--dim);background:var(--panel2);border:1px solid var(--line);padding:1px 10px;border-radius:99px;white-space:nowrap}
.ring{position:absolute;border:4px solid var(--amber);box-shadow:0 0 0 3px #ffc24d33,0 0 22px #ffc24d88;z-index:4}
.ring.ok{border-color:var(--mint);box-shadow:0 0 0 3px #45d9a033,0 0 22px #45d9a088}.ring.bad{border-color:var(--red);box-shadow:0 0 0 3px #ff5a5f33,0 0 22px #ff5a5f88}
.ring.blue{border-color:var(--blue);box-shadow:0 0 0 3px #5aa2ff33,0 0 22px #5aa2ff88}
.lab{position:absolute;left:50%;transform:translateX(-50%);white-space:nowrap;font-size:17px;font-weight:800;padding:3px 12px;border-radius:99px;background:var(--amber);color:#1c1300}
.lab.top{bottom:calc(100% + 8px)}.lab.bottom{top:calc(100% + 8px)}.lab.right{left:calc(100% + 10px);transform:none;top:50%;margin-top:-16px}.lab.left{left:auto;right:calc(100% + 10px);transform:none;top:50%;margin-top:-16px}
.ring.ok .lab{background:var(--mint);color:#04170f}.ring.bad .lab{background:var(--red);color:#1d0304}.ring.blue .lab{background:var(--blue);color:#06101f}
.tap{position:absolute;width:74px;height:74px;border-radius:50%;background:#ffffff55;border:3px solid #fff;z-index:5;opacity:0}
.side{position:absolute;display:flex;flex-direction:column;justify-content:center;gap:16px}
.sd-title{font-size:21px;font-weight:700;color:var(--dim)}
.sd-group{display:flex;flex-direction:column;gap:9px;background:var(--panel);border:1px solid var(--line);border-radius:16px;padding:16px 18px}
.crops{display:flex;gap:10px;justify-content:center;margin-bottom:4px}.crop{display:block;border-radius:9px;background-repeat:no-repeat}
.sd-row{display:flex;align-items:center;justify-content:space-between;font-size:21px;font-weight:600;padding:5px 12px;border-radius:9px;background:var(--panel2)}
.sd-row span{color:var(--dim)}.sd-row.ok b{color:var(--mint)}.sd-row.bad{background:#3a1c22}.sd-row.bad b{color:var(--red)}
.sd-res{align-self:center;font-size:26px;font-weight:900;padding:4px 20px;border-radius:99px;margin-top:2px}
.sd-res.ok{background:var(--mint);color:#04170f}.sd-res.bad{background:var(--red);color:#1d0304}
.sd-line{font-size:25px;font-weight:700;line-height:1.35;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:13px 18px}
.sd-line b{color:var(--amber)}.sd-line.ok{border-color:var(--mint)}.sd-line.ok b{color:var(--mint)}.sd-line.bad{border-color:var(--red)}.sd-line.bad b{color:var(--red)}
.sd-line small{display:block;font-size:17px;color:var(--dim);font-weight:600;margin-top:2px}
.stampx{position:absolute;z-index:8;font-size:46px;font-weight:900;padding:4px 26px;border-radius:16px;background:var(--amber);color:#1c1300;box-shadow:0 8px 30px #000a;white-space:nowrap}
.stampx.ok{background:var(--mint);color:#04170f}.stampx.bad{background:var(--red);color:#1d0304}
.cap{position:absolute;left:0;top:602px;width:100%;height:118px;display:flex;align-items:center;gap:20px;padding:0 44px;background:linear-gradient(#11151d,#0d1017);border-top:1px solid var(--line)}
.cap p{font-size:32px;font-weight:700;line-height:1.32;letter-spacing:-.01em;flex:1}.cap b{color:var(--amber);font-weight:800}.cap i{font-style:normal}.cap i.bad{color:var(--red)}.cap i.ok{color:var(--mint)}
.badge{flex:none;font-size:22px;font-weight:900;padding:7px 18px;border-radius:12px;background:var(--amber);color:#1c1300;white-space:nowrap}
.badge.bad{background:var(--red);color:#1d0304}.badge.ok{background:var(--mint);color:#04170f}.badge.blue{background:var(--blue);color:#06101f}
.intro-bg{position:absolute;inset:-30px;background-size:cover;background-position:center 30%;filter:blur(7px) brightness(.32) saturate(1.2)}
.intro{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;text-align:center}
.intro-k{font-size:22px;font-weight:700;color:var(--amber);letter-spacing:.2em}
.intro h1{font-size:128px;font-weight:900;letter-spacing:-.02em;line-height:1.05;text-shadow:0 6px 40px #000}
.intro-tag{font-size:36px;font-weight:700;max-width:1050px;line-height:1.3}.intro-tag b{color:var(--amber)}
.intro-chips{display:flex;gap:10px;margin-top:10px}.intro-chips span{font-size:20px;font-weight:700;padding:5px 16px;border-radius:99px;background:#ffffff1c;border:1px solid #ffffff40}
.recap{position:absolute;left:0;top:${MID_Y}px;width:100%;height:${MID_H}px;display:flex;align-items:center;justify-content:center;gap:44px;padding:0 60px}
.recap ol{display:flex;flex-direction:column;gap:12px;flex:1.25}
.recap li{display:flex;align-items:center;gap:16px;background:var(--panel);border:1px solid var(--line);border-radius:14px;padding:12px 18px;font-size:24px;font-weight:700;line-height:1.3}
.recap .rk{flex:none;font-size:18px;font-weight:900;padding:4px 13px;border-radius:9px;background:var(--amber);color:#1c1300}
.recap li.bad{border-color:#7a3136}.recap li.bad .rk{background:var(--red);color:#1d0304}
.recap .rv b{color:var(--amber)}
.win{flex:1;display:flex;flex-direction:column;gap:10px;align-items:center;text-align:center;font-size:34px;font-weight:900;line-height:1.3;background:linear-gradient(#2a2410,#1b1a12);border:2px solid var(--amber);border-radius:20px;padding:30px 24px}
.win span{font-size:19px;color:var(--amber);letter-spacing:.14em}.win b{color:var(--amber)}.win em{font-style:normal;display:block}
`;

const html = `<!doctype html><meta charset="utf-8"><style>${CSS}</style><div class="bar"></div>${(await Promise.all(scenes.map(sceneHtml))).join('\n')}
<script>window.seek=(t)=>{for(const a of document.getAnimations()){a.pause();a.currentTime=t*1000;}};</script>`;
await mkdir(path.dirname(path.resolve(outPath)), { recursive: true });
const htmlPath = path.resolve(outPath).replace(/\.mp4$/, '.html');
await writeFile(htmlPath, html);

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--font-render-hinting=none', '--allow-file-access-from-files'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => console.log('page error', e.message));
await page.goto(pathToFileURL(htmlPath).href);
await page.waitForFunction(() => [...document.images].every((i) => i.complete) && document.fonts.status === 'loaded');
await page.evaluate(() => document.fonts.ready);

console.log(`${story.title}: ${scenes.length}장면, ${TOTAL.toFixed(1)}초`);
for (const s of scenes) console.log(`  ${String(s.i + 1).padStart(2)} ${s.start.toFixed(2)}~${(s.start + s.dur).toFixed(2)} ${s.voice ? `(음성 ${s.voice.toFixed(2)}초)` : '(어림)'} ${s.say}`);

const stripTags = (h) => String(h || '').replace(/<[^>]+>/g, '');
await writeFile(path.resolve(outPath).replace(/\.mp4$/, '.json'), JSON.stringify({ id: story.id, title: story.title, total: Number(TOTAL.toFixed(2)), steps: story.steps,
  scenes: scenes.map((s) => ({ start: Number(s.start.toFixed(2)), end: Number((s.start + s.dur).toFixed(2)), step: story.steps[s.step], say: s.say, cap: stripTags(s.cap || s.tagline), voiced: !!s.voice })) }, null, 1));
if (stills.length) {
  for (const t of stills) { await page.evaluate((t) => window.seek(t), t); await page.screenshot({ path: path.resolve(outPath).replace(/\.mp4$/, `-${String(t).replace('.', '_')}.png`) }); }
  await browser.close();
  process.exit(0);
}

// ── 프레임을 찍어 ffmpeg로 보낸다 ──
const silent = path.resolve(outPath).replace(/\.mp4$/, '.silent.mp4');
const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-',
  '-c:v', 'libx264', '-preset', 'veryslow', '-crf', process.env.CRF || '30', '-pix_fmt', 'yuv420p', '-g', String(FPS * 10), '-movflags', '+faststart', silent], { stdio: ['pipe', 'inherit', 'inherit'] });
const frames = Math.ceil(TOTAL * FPS);
for (let f = 0; f < frames; f++) {
  await page.evaluate((t) => window.seek(t), f / FPS);
  const buf = await page.screenshot({ type: 'png' });
  if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r));
}
ff.stdin.end();
await new Promise((r) => ff.on('close', r));
await browser.close();

// ── 음성을 장면 시작에 맞춰 깐다 ──
const voiced = scenes.filter((s) => s.wav);
if (voiced.length) {
  const args = ['-y', '-loglevel', 'error', '-i', silent];
  for (const s of voiced) args.push('-i', s.wav);
  const delays = voiced.map((s, k) => `[${k + 1}:a]adelay=${Math.round((s.start + (story.lead ?? 0.2)) * 1000)}:all=1[a${k}]`).join(';');
  const mix = `${delays};${voiced.map((_, k) => `[a${k}]`).join('')}amix=inputs=${voiced.length}:normalize=0,apad=whole_dur=${TOTAL.toFixed(3)},loudnorm=I=-17:TP=-1.5:LRA=11[a]`;
  args.push('-filter_complex', mix, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', process.env.ABR || '48k', '-ac', '1', '-ar', '44100', '-t', TOTAL.toFixed(3), '-movflags', '+faststart', path.resolve(outPath));
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
} else {
  execFileSync('cp', [silent, path.resolve(outPath)]);
}
const size = (await readFile(path.resolve(outPath))).length;
console.log(`→ ${outPath} ${(size / 1024).toFixed(0)}KB, ${TOTAL.toFixed(1)}초, ${W}x${H}, ${FPS}fps${voiced.length ? ', 음성 있음' : ', 음성 없음'}`);
