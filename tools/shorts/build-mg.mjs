// 방송식 게임 설명 영상 만들기: 실제 화면 캡처 대신 설명용 그림(작은 예시, 도형 사람, 스톱워치, 딱지)으로 짠다.
//   node build-mg.mjs <mg-story.mjs> <출력.mp4> [--still=초,초,…]
// 틀은 끝까지 고정이다(위 가운데 제목, 아래 가운데 자막). 자막 한 구절에 그림 변화 하나를 맞춘다.
// 문장마다 음성 파일(audio/<id>/<번호>.wav)이 있으면 그 길이에 맞추고 소리를 넣는다. 없으면 글자 수로 어림한다.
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
const AUDIO = path.resolve(DIR, story.audio || `audio/${story.id}`);
const W = 1280, H = 720, FPS = Number(process.env.FPS || 24);
const exists = (p) => access(p).then(() => true, () => false);

// ── 문장 길이: 음성이 있으면 음성 길이, 없으면 음절 수로 어림 ──
// 빠르기(2026-12-12 YS: 글자를 못 따라간다, 30%쯤 더 시간을 쓸 것): 말은 초당 5.6음절로 어림하고, 문장이 끝난 뒤 1.1초를 머문다.
// 음성이 어림보다 짧아도 장면은 어림한 길이만큼 둔다(말이 끝난 뒤 머무는 시간이 늘어난다).
const LEAD = story.lead ?? 0.18, PAD = story.pad ?? 1.1;
const RATE = Number(process.env.RATE || story.rate || 5.6);
const syll = (s) => (s.match(/[가-힣]/g) || []).length + (s.match(/[0-9]/g) || []).length * 1.2;
const lines = [];
const TF = story.titleFrame || null;   // 제목 프레임: 첫 문장 동안 무대를 흐리게 하고 게임 이름과 한 줄 정의를 크게 띄운다
let t0 = story.open ?? (TF ? 0.9 : 0.5);   // 첫 문장 앞에 제목만 보이는 시간
for (const [i, ln] of story.lines.entries()) {
  const wav = `${AUDIO}/${String(i + 1).padStart(2, '0')}.wav`;
  let voice = null;
  if (await exists(wav)) voice = Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]).toString().trim());
  const est = syll(ln.say) / RATE;
  const speak = voice ?? est;
  const dur = LEAD + Math.max(speak, est) + PAD + (ln.hold || 0);
  lines.push({ ...ln, i, start: t0, speak, dur, wav: voice ? wav : null, voice });
  t0 += dur;
}
const TOTAL = t0 + (story.close ?? 0.9);
const TF_END = TF ? lines[1].start - 0.75 : 0;   // 제목 프레임이 걷히는 때

// ── 대본 속 낱말이 나오는 때를 음절 위치로 어림한다 ──
const fracOf = (say, key) => {
  const k = say.indexOf(key);
  if (k < 0) throw new Error(`대본에 없는 낱말: "${key}" ← ${say}`);
  return syll(say.slice(0, k)) / syll(say);
};
const h = {
  W, H, TOTAL, lines, TF_END,
  S: (i) => (i >= lines.length ? TOTAL : lines[i].start),
  /** i번째 문장에서 key(낱말 또는 0~1 비율)가 나오는 때 + dx초 */
  at: (i, key = 0, dx = 0) => { const l = lines[i]; const p = typeof key === 'number' ? key : fracOf(l.say, key); return l.start + LEAD + p * l.speak + dx; },
  a: (name, t, dur = 0.4, ease = 'cubic-bezier(.2,.8,.2,1)', fill = 'both') => `${name} ${dur}s ${ease} ${t.toFixed(3)}s ${fill}`,
  /** t1에 나타나 t2에 사라진다 */
  show: (t1, t2, enter = 'pop', dur = 0.4) => `animation:${h.a(enter, t1, dur)}${t2 !== undefined && t2 < TOTAL ? `,${h.a('out', t2, 0.25, 'ease', 'forwards')}` : ''}`,
  /** 자리 옮기기: states = [{t, x, y, s}], 첫 항목이 처음 자리 */
  moves: (id, states, dur = 0.6) => {
    const tf = (st) => `translate(${st.x}px,${st.y}px) scale(${st.s ?? 1})`;
    const kf = states.slice(1).map((st, k) => `@keyframes mv-${id}-${k}{to{transform:${tf(st)}}}`).join('');
    const an = states.slice(1).map((st, k) => h.a(`mv-${id}-${k}`, st.t, st.dur ?? dur, 'cubic-bezier(.5,0,.2,1)', 'forwards')).join(',');
    return { css: kf, style: `transform:${tf(states[0])};transform-origin:0 0;${an ? `animation:${an}` : ''}` };
  },
};

// ── 자막: 구절마다 음절 수 비율로 시간을 나눈다 ──
function subsHtml() {
  const out = [];
  for (const l of lines) {
    if (TF && l.i === 0) continue;   // 제목 프레임의 한 줄 정의가 자막을 대신한다
    const total = l.subs.reduce((n, s) => n + syll(s), 0);
    let acc = 0;
    l.subs.forEach((s, k) => {
      const t1 = l.start + (k === 0 ? 0.02 : LEAD + (acc / total) * l.speak);
      acc += syll(s);
      const t2 = k === l.subs.length - 1 ? l.start + l.dur : l.start + LEAD + (acc / total) * l.speak;
      out.push(`<p class="sub" style="animation:${h.a('subin', t1, 0.18, 'ease')},${h.a('out', t2, 0.01, 'linear', 'forwards')}">${s}</p>`);
    });
  }
  return out.join('');
}

const stage = story.stage(h);
const CSS = `
:root{--bg:#0b0d12;--panel:#161b26;--panel2:#1f2735;--line:#313b4e;--ink:#f2f5fa;--dim:#9aa5b8;--red:#ff5a5f;--amber:#ffc24d;--mint:#45d9a0;--blue:#5aa2ff}
*{box-sizing:border-box}html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:var(--bg);color:var(--ink);font-family:Pretendard,sans-serif;-webkit-font-smoothing:antialiased}
p,h1{margin:0;padding:0;word-break:keep-all}
.wall{position:absolute;inset:0;background:radial-gradient(ellipse 78% 72% at 50% 42%,#2c3750 0%,#182031 50%,#0b0e14 100%)}
.wall::after{content:"";position:absolute;inset:0;background:repeating-linear-gradient(115deg,#ffffff05 0 2px,transparent 2px 9px),repeating-linear-gradient(25deg,#00000014 0 3px,transparent 3px 13px)}
@keyframes out{to{opacity:0}}
@keyframes fade{from{opacity:0}to{opacity:1}}
@keyframes subin{from{opacity:0;transform:translateY(6px)}to{opacity:1;transform:none}}
@keyframes rise{from{opacity:0;transform:translateY(14px)}to{opacity:1;transform:none}}
@keyframes pop{0%{opacity:0;transform:scale(.55)}70%{opacity:1;transform:scale(1.07)}100%{opacity:1;transform:scale(1)}}
@keyframes stamp{0%{opacity:0;transform:scale(1.8) rotate(-5deg)}60%{opacity:1;transform:scale(.95) rotate(0)}100%{opacity:1;transform:scale(1)}}
@keyframes flip{0%{opacity:0;transform:perspective(500px) rotateY(88deg)}100%{opacity:1;transform:none}}
@keyframes ringin{0%{opacity:0;transform:scale(1.25)}60%{opacity:1;transform:scale(.98)}100%{opacity:1;transform:scale(1)}}
@keyframes dim{to{opacity:.28}}
@keyframes undim{to{opacity:1}}
.head{position:absolute;left:0;top:14px;width:100%;display:flex;flex-direction:column;align-items:center;gap:3px;z-index:50}
.head .kick{font-size:14px;font-weight:800;letter-spacing:.16em;color:#1c1300;background:var(--amber);padding:2px 12px 2px 14px;border-radius:99px}
.head h1{font-size:40px;font-weight:900;letter-spacing:-.01em;line-height:1.1;text-shadow:0 3px 18px #000c}
.subs{position:absolute;left:0;top:606px;width:100%;height:100px;z-index:60}
.sub{position:absolute;left:0;width:100%;top:0;height:100px;display:flex;align-items:center;justify-content:center;text-align:center;font-size:35px;font-weight:700;letter-spacing:-.01em;line-height:1.3;opacity:0;text-shadow:0 2px 3px #000,0 0 18px #000c}
.sub b{color:var(--amber);font-weight:800}.sub i{font-style:normal}.sub i.ok{color:var(--mint)}.sub i.bad{color:var(--red)}
@keyframes unblur{from{filter:blur(11px) brightness(.36) saturate(1.2)}to{filter:none}}
@keyframes tfTitle{0%{opacity:0;transform:scale(1.25);letter-spacing:.12em}100%{opacity:1;transform:scale(1);letter-spacing:0}}
.stagewrap{position:absolute;inset:0}
.tf{position:absolute;inset:0;z-index:80;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:16px;text-align:center}
.tf-k{font-size:22px;font-weight:800;color:var(--amber);letter-spacing:.2em}
.tf h1{font-size:132px;font-weight:900;letter-spacing:-.02em;line-height:1.05;text-shadow:0 6px 40px #000}
.tf-tag{font-size:40px;font-weight:700;max-width:1080px;line-height:1.35;text-shadow:0 2px 14px #000}.tf-tag b{color:var(--amber);font-weight:800}
.tf-chips{display:flex;gap:10px;margin-top:8px}.tf-chips span{font-size:21px;font-weight:700;padding:5px 17px;border-radius:99px;background:#ffffff1c;border:1px solid #ffffff40}
${stage.css}`;

const html = `<!doctype html><meta charset="utf-8"><style>${CSS}</style><div class="wall"></div>
<div class="head"${TF ? ` style="animation:${h.a('fade', TF_END, 0.4, 'ease')}"` : ''}><span class="kick">${story.kicker || '게임 설명'}</span><h1>${story.title}</h1></div>
<div class="stagewrap"${TF ? ` style="animation:${h.a('unblur', TF_END, 0.55, 'ease')}"` : ''}>${stage.html}</div>
${TF ? `<div class="tf" style="animation:${h.a('out', TF_END, 0.35, 'ease', 'forwards')}">
  <p class="tf-k" style="animation:${h.a('rise', 0.1, 0.4)}">${story.kicker || '게임 설명'}</p>
  <h1 style="animation:${h.a('tfTitle', 0.18, 0.6)}">${story.title}</h1>
  <p class="tf-tag" style="animation:${h.a('rise', lines[0].start + 0.05, 0.45)}">${TF.tagline}</p>
  <p class="tf-chips">${(TF.chips || []).map((c, k) => `<span style="animation:${h.a('pop', h.at(0, 0.55) + k * 0.14, 0.4)}">${c}</span>`).join('')}</p>
</div>` : ''}
<div class="subs">${subsHtml()}</div>
<script>window.seek=(t)=>{for(const a of document.getAnimations()){a.pause();a.currentTime=t*1000;}};</script>`;
await mkdir(path.dirname(path.resolve(outPath)), { recursive: true });
const htmlPath = path.resolve(outPath).replace(/\.mp4$/, '.html');
await writeFile(htmlPath, html);

const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--font-render-hinting=none', '--allow-file-access-from-files'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
page.on('pageerror', (e) => console.log('page error', e.message));
await page.goto(pathToFileURL(htmlPath).href);
await page.waitForFunction(() => document.fonts.status === 'loaded');
await page.evaluate(() => document.fonts.ready);

console.log(`${story.title}(방송식): ${lines.length}문장, ${TOTAL.toFixed(1)}초`);
for (const l of lines) console.log(`  ${String(l.i + 1).padStart(2)} ${l.start.toFixed(2)}~${(l.start + l.dur).toFixed(2)} ${l.voice ? `(음성 ${l.voice.toFixed(2)}초)` : '(어림)'} ${l.say}`);

const strip = (s) => String(s || '').replace(/<[^>]+>/g, '');
await writeFile(path.resolve(outPath).replace(/\.mp4$/, '.json'), JSON.stringify({ id: story.id, title: story.title, style: 'broadcast', total: Number(TOTAL.toFixed(2)), steps: story.steps,
  scenes: lines.map((l) => ({ start: Number(l.start.toFixed(2)), end: Number((l.start + l.dur).toFixed(2)), step: story.steps[l.step], say: l.say, cap: l.subs.map(strip).join(' '), shows: l.shows || '', voiced: !!l.voice, voice: l.voice ? Number(l.voice.toFixed(2)) : null, syll: syll(l.say) })) }, null, 1));
if (stills.length) {
  for (const t of stills) { await page.evaluate((t) => window.seek(t), t); await page.screenshot({ path: path.resolve(outPath).replace(/\.mp4$/, `-${String(t).replace('.', '_')}.png`) }); }
  await browser.close();
  process.exit(0);
}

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

const voiced = lines.filter((l) => l.wav);
if (voiced.length) {
  const args = ['-y', '-loglevel', 'error', '-i', silent];
  for (const l of voiced) args.push('-i', l.wav);
  const delays = voiced.map((l, k) => `[${k + 1}:a]adelay=${Math.round((l.start + LEAD) * 1000)}:all=1[a${k}]`).join(';');
  const mix = `${delays};${voiced.map((_, k) => `[a${k}]`).join('')}amix=inputs=${voiced.length}:normalize=0,apad=whole_dur=${TOTAL.toFixed(3)},loudnorm=I=-17:TP=-1.5:LRA=11[a]`;
  args.push('-filter_complex', mix, '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', process.env.ABR || '48k', '-ac', '1', '-ar', '44100', '-t', TOTAL.toFixed(3), '-movflags', '+faststart', path.resolve(outPath));
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
} else execFileSync('cp', [silent, path.resolve(outPath)]);
const size = (await readFile(path.resolve(outPath))).length;
console.log(`→ ${outPath} ${(size / 1024).toFixed(0)}KB, ${TOTAL.toFixed(1)}초, ${W}x${H}, ${FPS}fps${voiced.length ? ', 음성 있음' : ', 음성 없음'}`);
