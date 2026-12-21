// 5판 검토용 재생본. 같은 저장소 tools/shorts/build-mg.mjs (1142d5b1)의 장면 계산을 24fps에 맞췄다.

import { readFileSync, writeFileSync, existsSync, realpathSync } from 'node:fs';

import { execFileSync } from 'node:child_process';

import path from 'node:path';

import story from './mg-two-thirds.mjs';

const reference = JSON.parse(readFileSync(new URL('./scenes.json', import.meta.url), 'utf8'));

const compose = (story,clipLengths)=>{const FPS=24,W=1280,H=720;const round=x=>Math.ceil(x*FPS-1e-6)/FPS;
const LEAD = story.lead ?? 0.18, PAD = story.pad ?? 1.1;
const RATE = story.rate||5.6;
const syll = (s) => (s.match(/[가-힣]/g) || []).length + (s.match(/[0-9]/g) || []).length * 1.2;
const lines = [];
const TF = story.titleFrame || null;   // 제목 프레임: 첫 문장 동안 무대를 흐리게 하고 게임 이름과 한 줄 정의를 크게 띄운다
let t0 = round(story.open ?? (TF ? 0.9 : 0.5));   // 첫 문장 앞에 제목만 보이는 시간
for (const [i, ln] of story.lines.entries()) {
  const voice=clipLengths[i];
  const est=syll(ln.say)/RATE;
  const speak=voice??est;
  const dur=round(LEAD+Math.max(est,speak)+PAD+(ln.hold||0));
  lines.push({...ln, i, start:t0,speak,dur,voice});
  t0+=dur;
}
const TOTAL=round(t0+round(story.close??0.9));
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
    const parts = {talk:['첫 판 전 오 분 동안 자유롭게 연합을 꾸려 보세요','모두 준비되면 바로 시작합니다'],pick:['판마다 모두 영부터 백까지 숫자 하나를 몰래 내고','한 번 내면 바꿀 수 없습니다'],timeout:['일 분 사십 초 안에 내지 않으면 평균 계산에서 빠집니다','지난 판까지 칠 점이었다면','백일 점을 더해 총 백팔 점입니다'],mine:['나는 사십오를 냈고','기준점보다 오만큼 높아서 벌점은 오 점입니다'],mirror:['같은 판에 삼십오를 낸 사람은','오만큼 낮아서 벌점이 똑같이 오 점입니다'],total:['지난 판까지 칠 점이었다면','이번 판 오 점을 더해 합계는 십이 점이 됩니다']}[l.key]??l.subs;
    const total = parts.reduce((n, s) => n + syll(s), 0);
    let acc = 0;
    l.subs.forEach((s, k) => {
      const t1 = l.start + (k === 0 ? 0.02 : LEAD + (acc / total) * l.speak);
      acc += syll(parts[k]);
      const t2 = k === l.subs.length - 1 ? l.start + l.dur : l.start + LEAD + (acc / total) * l.speak;
      out.push(`<p class="sub" style="animation:${h.a('subin', t1, 0.18, 'ease')},${h.a('out', t2, 0.01, 'linear', 'forwards')}">${s}</p>`);
    });
  }
  return out.join('');
}

const stage = story.stage(h);
const CSS = `
:root{--bg:#0b0d12;--panel:#161b26;--panel2:#1f2735;--line:#313b4e;--ink:#f2f5fa;--dim:#9aa5b8;--red:#ff5a5f;--amber:#ffc24d;--mint:#45d9a0;--blue:#5aa2ff}
*{box-sizing:border-box}html,body{margin:0;width:${W}px;height:${H}px;overflow:hidden;background:var(--bg);color:var(--ink);font-family:Pretendard,"Malgun Gothic",sans-serif;-webkit-font-smoothing:antialiased}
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

const markup = `<div class="wall"></div>
<div class="head"${TF ? ` style="animation:${h.a('fade', TF_END, 0.4, 'ease')}"` : ''}><span class="kick">${story.kicker || '게임 설명'}</span><h1>${story.title}</h1></div>
<div class="stagewrap"${TF ? ` style="animation:${h.a('unblur', TF_END, 0.55, 'ease')}"` : ''}>${stage.html}</div>
${TF ? `<div class="tf" style="animation:${h.a('out', TF_END, 0.35, 'ease', 'forwards')}">
  <p class="tf-k" style="animation:${h.a('rise', 0.1, 0.4)}">${story.kicker || '게임 설명'}</p>
  <h1 style="animation:${h.a('tfTitle', 0.18, 0.6)}">${story.title}</h1>
  <p class="tf-tag" style="animation:${h.a('rise', lines[0].start + 0.05, 0.45)}">${TF.tagline}</p>
  <p class="tf-chips">${(TF.chips || []).map((c, k) => `<span style="animation:${h.a('pop', h.at(0, 0.55) + k * 0.14, 0.4)}">${c}</span>`).join('')}</p>
</div>` : ''}
<div class="subs">${subsHtml()}</div>`;

const meta=lines.map((l,i)=>{
 return {key:l.key,n:i+1,label:l.name,start:i?Math.round(l.start*FPS):0,end:i+1<lines.length?Math.round(lines[i+1].start*FPS):Math.round(TOTAL*FPS),voice:l.voice,cue:Math.round((l.start+LEAD)*1000),say:l.say,cap:l.subs.map(x=>x.replace(/<[^>]+>/g,'')).join(' '),desc:l.shows};
});

return {meta,TOTAL,style:CSS,markup};
};

function player(meta, hasAudio) {
  const $ = id => document.getElementById(id);
  const host = $('host'), root = host.attachShadow({ mode: 'open' });
  root.append($('stage').content.cloneNode(true));
  const fit = () => { host.style.transform = 'scale(' + $('screen').clientWidth / 1280 + ')'; };
  fit();
  new ResizeObserver(fit).observe($('screen'));
  host.getBoundingClientRect();
  const anims = root.getAnimations();
  anims.forEach(a => a.pause());
  const audio = $('narration'), end = meta.at(-1).end, range = $('time');
  let f = 0, playing = false, start = 0, raf = 0;
  range.max = end - 1;
  function draw(frame) {
    f = Math.max(0, Math.min(end - 1, Math.floor(frame)));
    anims.forEach(a => { a.currentTime = f * 1000 / 24; });
    range.value = f;
    const s = meta.find(x => f < x.end);
    $('chapter').value = s.key;
    $('line').textContent = s.say;
    $('progress').textContent = (f / 24).toFixed(2) + '초 / ' + (end / 24).toFixed(2) + '초 · ' + f + '프레임 · ' +
      (s.recorded ? '음성' : '무음');
  }
  function stop() {
    playing = false;
    cancelAnimationFrame(raf);
    audio.pause();
    $('play').textContent = '재생';
  }
  function jump(frame) {
    stop();
    draw(frame);
    if (hasAudio) audio.currentTime = f / 24;
  }
  function tick(t) {
    if (!playing) return;
    const next = Math.floor((hasAudio ? audio.currentTime : (t - start) / 1000) * 24);
    if (next >= end) { stop(); draw(end - 1); return; }
    if (next !== f) draw(next);
    raf = requestAnimationFrame(tick);
  }
  $('play').onclick = async () => {
    if (playing) return stop();
    if (f === end - 1) jump(0);
    playing = true;
    $('play').textContent = '정지';
    start = performance.now() - f * 1000 / 24;
    if (hasAudio) {
      try { await audio.play(); }
      catch { if (playing) { stop(); $('progress').textContent = '음성을 재생할 수 없습니다.'; } return; }
    }
    if (playing) raf = requestAnimationFrame(tick);
  };
  for (const s of meta) $('chapter').add(new Option(s.n + ' · ' + s.label, s.key));
  $('chapter').onchange = e => jump(meta.find(x => x.key === e.target.value).start);
  range.oninput = e => jump(+e.target.value);
  audio.onended = () => { stop(); draw(end - 1); };
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  draw(0);
}

function preview({style,markup,meta}, audio='') {
  const data = meta.map(({n,key,label,say,start,end,recorded}) => ({n,key,label,say,start,end,recorded}));
  const safe = JSON.stringify(data).replaceAll('<', '\\u003c');
  return `<!doctype html><html lang="ko"><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>평균의 3분의 2 · 5판</title>
<style>
body{background:#10141c;color:#f4f6fe;max-width:1280px;margin:auto;font:16px/1.5 system-ui,sans-serif}
#screen{position:relative;aspect-ratio:16/9;overflow:hidden}
#host{position:absolute;transform-origin:top left}
input{display:block;width:100%;accent-color:#ffc24d;margin:12px 0}
main{padding:12px}select,button{font:inherit;padding:7px 13px;border-radius:6px;border:0;margin:0 7px 7px 0}
button{background:#ffca62}output{display:inline-block;color:#bfcce4}
</style>
<template id="stage"><style>${style.replace(':root{',':host{').replace('html,body{',':host{')}:host{display:block;line-height:normal}</style>${markup}</template>
<div id="screen"><div id="host"></div></div>
<main><input aria-label="현재 프레임" id="time" type="range" min="0" step="1">
<button id="play">재생</button><select id="chapter" aria-label="장면"></select><output id="progress"></output>
<div id="line"></div></main>
<audio id="narration" preload="auto"${audio ? ' src="data:audio/wav;base64,' + audio + '"' : ''}></audio>
<script>(${player.toString()})(${safe},${!!audio})</script></html>`;
}

// 명령행 입력은 로컬 경로만 받는다. 녹음과 소리가 들어간 파일은 저장소 밖에 둔다.
const [target, folder] = process.argv.slice(2);
if (!target || !/\.html$/i.test(target)) throw Error('새 HTML 출력 경로를 지정하세요.');
const outside = p => {
  const fromRoot = path.relative(realpathSync(process.env.REPO || process.cwd()), realpathSync(p));
  return fromRoot === '..' || fromRoot.startsWith('..' + path.sep) || path.isAbsolute(fromRoot);
};
if (!outside(path.dirname(target)) || (folder && !outside(folder))) throw Error('저장소 밖의 경로를 지정하세요.');
const files = new Map();
const timing = story.lines.map((l,i) => {
  const row = reference[i];
  if (!row || l.key !== row.key || l.say !== row.say) throw Error('대본과 장면표가 다릅니다. ' + l.key);
  if (!folder) return row.referenceSeconds;
  const wav = path.resolve(folder, l.key + '.wav');
  if (!existsSync(wav)) return row.referenceSeconds;
  const txt = path.resolve(folder, l.key + '.txt');
  if (!outside(wav) || !existsSync(txt) || !outside(txt) || readFileSync(txt, 'utf8').trim() !== l.say) {
    throw Error('녹음 당시의 대본과 불일치하거나 확인할 수 없음. ' + l.key);
  }
  const seconds = Number(execFileSync('ffprobe', [
    '-v','error','-f','wav','-show_entries','format=duration','-of','csv=p=0',wav
  ]).toString().trim());
  if (!(seconds > 0 && seconds <= 60)) throw Error('녹음 길이 확인 필요. ' + l.key);
  files.set(l.key, wav);
  return seconds;
});
if (folder && !files.size) throw Error('이 폴더에 고정 이름으로 된 녹음이 없습니다.');
const film = compose(story, timing);
if (film.meta.length !== reference.length || new Set(film.meta.map(l=>l.key)).size !== reference.length) {
  throw Error('장면 이름 또는 개수를 확인하세요.');
}
for (const [i,line] of film.meta.entries()) {
  const row = reference[i];
  line.recorded = files.has(line.key);
  if (row.cap !== line.cap || row.desc !== line.desc || row.label !== line.label ||
      (!files.size && (row.start !== line.start || row.end !== line.end))) {
    throw Error('검토용 장면표와 일치하지 않음. ' + line.key);
  }
  if (line.recorded && line.cue / 1000 + line.voice > line.end / 24) throw Error('음성 넘침. ' + line.key);
  console.log(line.key, line.start, line.end, line.recorded ? '녹음' : '무음');
}
function track() {
  if (!files.size) return '';
  const args = ['-nostdin','-v','error'], filters = [], pads = [];
  for (const line of film.meta.filter(l => l.recorded)) {
    const i = pads.length;
    args.push('-f','wav','-i',files.get(line.key));
    filters.push('[' + i + ':a]aresample=24000,adelay=' + line.cue + ':all=1[a' + i + ']');
    pads.push('[a' + i + ']');
  }
  const samples = film.meta.at(-1).end * 1000; // 24,000 Hz / 24 fps
  filters.push(pads.join('') + 'amix=inputs=' + pads.length + ':normalize=0,apad,atrim=end_sample=' + samples + '[out]');
  // 크기가 정해진 PCM에 WAV 헤더를 붙여 브라우저에서 임의의 위치로 이동할 수 있게 한다.
  const pcm = execFileSync('ffmpeg', [...args,'-filter_complex',filters.join(';'),'-map','[out]',
    '-ac','1','-ar','24000','-f','s16le','pipe:1'], {maxBuffer:samples*2+65536});
  if (pcm.length !== samples*2) throw Error('합친 녹음 길이가 영상과 다릅니다.');
  const head = Buffer.alloc(44);
  head.write('RIFF'); head.writeUInt32LE(pcm.length + 36, 4); head.write('WAVEfmt ', 8);
  head.writeUInt32LE(16, 16); head.writeUInt16LE(1, 20); head.writeUInt16LE(1, 22);
  head.writeUInt32LE(24000, 24); head.writeUInt32LE(48000, 28);
  head.writeUInt16LE(2, 32); head.writeUInt16LE(16, 34);
  head.write('data', 36); head.writeUInt32LE(pcm.length, 40);
  return Buffer.concat([head,pcm]).toString('base64');
}
writeFileSync(target, preview(film, track()), {flag:'wx', mode:0o600});
console.log('녹음 ' + files.size + '/' + film.meta.length + ' · ' + film.TOTAL.toFixed(2) + '초');
