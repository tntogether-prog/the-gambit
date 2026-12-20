// 장면별로 따로 뽑기(시범, 2026-12-20). 앱 코드가 아니라 설명 영상 시안 도구다. 저장소 밖(프로젝트 파일)에 둔다.
//   node scenes.mjs <tools/shorts 폴더> <mg-story.mjs> <출력 폴더>
// 하는 일
//   1) build-mg.mjs로 무대 HTML과 시간표만 만든다(영상은 여기서 만들지 않는다).
//   2) 장면마다 4프레임(1/6초) 간격으로 화면을 찍고 대본 글(읽는 말·자막)·길이·음성을 더해 지문(sig)을 만든다. 지난번과 같으면 그 장면 조각은 그대로 둔다.
//      4프레임보다 짧게 스치는 변화는 놓칠 수 있다(G-1220-152937). 밖으로 내보내기 전에는 FULL=1로 모든 장면을 다시 뽑아 확인한다.
//   3) 달라진 장면만 프레임을 다시 찍어 조각(clips/<장면 이름>.mp4)을 만든다.
//   4) 조각을 다시 압축하지 않고 이어 붙여 전체 영상을 만든다(음성이 있으면 시간표 자리에 얹는다).
// 음성은 장면 이름으로 둔다: <story 폴더>/voice/<영상 id>/<장면 이름>.wav. 장면이 늘거나 순서가 바뀌어도 파일 이름이 안 바뀐다.
// build-mg.mjs는 번호 이름(01.wav…)을 읽으므로, 돌리기 전에 번호 이름 링크를 만들어 준다.
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { readFile, writeFile, mkdir, rm, symlink, access, copyFile } from 'node:fs/promises';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const [toolsDir, storyArg, outArg] = process.argv.slice(2);
const TOOLS = path.resolve(toolsDir), STORY = path.resolve(storyArg), OUT = path.resolve(outArg);
const FPS = 24, W = 1280, H = 720, LEAD = 0.18;
const exists = (p) => access(p).then(() => true, () => false);
const story = (await import(pathToFileURL(STORY).href)).default;
const DIR = path.dirname(STORY);
const keys = story.lines.map((l) => l.key);
if (new Set(keys).size !== keys.length || keys.some((k) => !k)) throw new Error('장면 이름(key)이 비었거나 겹침');

// ── 1) 장면 이름으로 둔 음성을 번호 이름으로 이어 준다 ──
const VOICE = path.join(DIR, 'voice', story.id), NUM = path.resolve(DIR, story.audio || `audio/${story.id}`);
await rm(NUM, { recursive: true, force: true }); await mkdir(NUM, { recursive: true });
const voiceOf = {};
for (const [i, k] of keys.entries()) {
  const wav = path.join(VOICE, `${k}.wav`);
  if (await exists(wav)) { voiceOf[k] = wav; await symlink(wav, path.join(NUM, `${String(i + 1).padStart(2, '0')}.wav`)); }
}
await mkdir(path.join(OUT, 'clips'), { recursive: true }); await mkdir(path.join(OUT, 'posters'), { recursive: true });
const base = path.join(OUT, story.id);
// 장면 길이를 프레임(1/24초)에 딱 맞춘다. 그래야 한 장면의 길이를 바꿔도 뒤 장면의 그림이 한 프레임도 달라지지 않아 다시 뽑지 않는다.
// build-mg.mjs와 같은 식(0.18 + max(음성, 음절÷5.6) + 1.1 + hold)으로 길이를 미리 셈해, 모자란 만큼(1/24초 미만)을 hold에 더한 임시 대본을 만든다.
const syll = (s) => (s.match(/[가-힣]/g) || []).length + (s.match(/[0-9]/g) || []).length * 1.2;
const RATE = story.rate || 5.6, PAD = story.pad ?? 1.1, LEAD0 = story.lead ?? 0.18;
const snap = (x) => Math.ceil(x * FPS - 1e-6) / FPS;
const holds = story.lines.map((l) => {
  const v = voiceOf[l.key] ? Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', voiceOf[l.key]]).toString().trim()) : 0;
  const dur = LEAD0 + Math.max(v, syll(l.say) / RATE) + PAD + (l.hold || 0);
  return (l.hold || 0) + (snap(dur) - dur);
});
const TMP = path.join(DIR, `.snap-${story.id}.mjs`);
await writeFile(TMP, `import s from ${JSON.stringify(pathToFileURL(STORY).href)};\nconst H = ${JSON.stringify(holds)};\nexport default { ...s, open: ${snap(story.open ?? (story.titleFrame ? 0.9 : 0.5))}, close: ${snap(story.close ?? 0.9)}, lines: s.lines.map((l, i) => ({ ...l, hold: H[i] })) };\n`);
execFileSync('node', [path.join(TOOLS, 'build-mg.mjs'), TMP, `${base}.mp4`, '--still=0'], { stdio: ['ignore', 'ignore', 'inherit'], cwd: TOOLS });
await rm(TMP, { force: true });
const tl = JSON.parse(await readFile(`${base}.json`, 'utf8'));

// ── 2) 장면 범위: 프레임 격자에 맞춘다(조각을 이어 붙이면 통으로 뽑은 것과 같은 프레임이 된다) ──
const N = tl.scenes.length, frames = Math.ceil(tl.total * FPS);
const cut = tl.scenes.map((s) => Math.round(s.start * FPS)); cut[0] = 0; cut.push(frames);
const browser = await chromium.launch({ executablePath: '/usr/bin/google-chrome', headless: true, args: ['--no-sandbox', '--font-render-hinting=none', '--allow-file-access-from-files'] });
const page = await (await browser.newContext({ viewport: { width: W, height: H }, deviceScaleFactor: 1 })).newPage();
await page.goto(pathToFileURL(`${base}.html`).href);
await page.waitForFunction(() => document.fonts.status === 'loaded');
const shot = async (t, type = 'png') => { await page.evaluate((x) => window.seek(x), t); return page.screenshot({ type, ...(type === 'jpeg' ? { quality: 82 } : {}) }); };
const prevPath = path.join(OUT, 'scenes.json');
const prev = (await exists(prevPath)) ? Object.fromEntries(JSON.parse(await readFile(prevPath, 'utf8')).scenes.map((s) => [s.key, s])) : {};

const scenes = [];
for (let i = 0; i < N; i++) {
  const k = keys[i], f0 = cut[i], f1 = cut[i + 1], s = tl.scenes[i], ln = story.lines[i];
  const hsh = createHash('sha1').update(`${f1 - f0}|${ln.say}|${ln.subs.join('|')}|`);
  for (let f = f0; f < f1; f += 4) hsh.update(await shot(f / FPS));
  hsh.update(await shot((f1 - 1) / FPS));
  if (voiceOf[k]) hsh.update(await readFile(voiceOf[k]));
  const sig = hsh.digest('hex').slice(0, 16);
  const clip = path.join(OUT, 'clips', `${k}.mp4`), poster = path.join(OUT, 'posters', `${k}.jpg`);
  const same = !process.env.FULL && prev[k]?.sig === sig && (await exists(clip));
  if (!same) {
    // 달라진 장면만 다시 찍는다
    const args = ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(FPS), '-c:v', 'png', '-i', '-'];
    if (voiceOf[k]) args.push('-i', voiceOf[k], '-filter_complex', `[1:a]adelay=${Math.round((s.start + LEAD - f0 / FPS) * 1000)}:all=1,apad[a]`, '-map', '0:v', '-map', '[a]', '-c:a', 'aac', '-b:a', '64k', '-ac', '1', '-ar', '44100', '-shortest');
    args.push('-c:v', 'libx264', '-preset', 'slow', '-crf', process.env.CRF || '28', '-pix_fmt', 'yuv420p', '-g', String(FPS * 10), '-movflags', '+faststart', clip);
    const ff = spawn('ffmpeg', args, { stdio: ['pipe', 'inherit', 'inherit'] });
    for (let f = f0; f < f1; f++) { const buf = await shot(f / FPS); if (!ff.stdin.write(buf)) await new Promise((r) => ff.stdin.once('drain', r)); }
    ff.stdin.end(); await new Promise((r) => ff.on('close', r));
    await writeFile(poster, await shot(Math.max(f0 / FPS, s.end - 0.35), 'jpeg'));
  }
  scenes.push({ n: i + 1, key: k, name: ln.name || k, step: s.step, start: Number((f0 / FPS).toFixed(2)), end: Number((f1 / FPS).toFixed(2)), dur: Number(((f1 - f0) / FPS).toFixed(2)),
    say: s.say, cap: s.cap, shows: s.shows, hold: ln.hold || 0, est: Number((syll(ln.say) / RATE).toFixed(2)), syll: s.syll, voiced: !!voiceOf[k], voice: s.voice, sig, rerendered: !same,
    clip: `clips/${k}.mp4`, poster: `posters/${k}.jpg` });
  console.log(`${String(i + 1).padStart(2)} ${k.padEnd(8)} ${(f0 / FPS).toFixed(2)}~${(f1 / FPS).toFixed(2)} ${same ? '그대로 둠' : '다시 뽑음'}${voiceOf[k] ? ' (음성)' : ''}`);
}
await browser.close();

// ── 4) 이어 붙이기(다시 압축하지 않음) ──
const list = path.join(OUT, 'concat.txt');
await writeFile(list, scenes.map((s) => `file '${path.join(OUT, s.clip)}'`).join('\n'));
const silent = `${base}.silent.mp4`, full = `${base}.mp4`;
execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', list, '-map', '0:v', '-c', 'copy', '-movflags', '+faststart', silent]);
const voiced = scenes.filter((s) => s.voiced);
if (voiced.length) {
  const args = ['-y', '-loglevel', 'error', '-i', silent];
  for (const s of voiced) args.push('-i', voiceOf[s.key]);
  const delays = voiced.map((s, j) => `[${j + 1}:a]adelay=${Math.round((tl.scenes[s.n - 1].start + LEAD) * 1000)}:all=1[a${j}]`).join(';');
  args.push('-filter_complex', `${delays};${voiced.map((_, j) => `[a${j}]`).join('')}amix=inputs=${voiced.length}:normalize=0,apad=whole_dur=${tl.total.toFixed(3)},loudnorm=I=-17:TP=-1.5:LRA=11[a]`,
    '-map', '0:v', '-map', '[a]', '-c:v', 'copy', '-c:a', 'aac', '-b:a', '48k', '-ac', '1', '-ar', '44100', '-t', tl.total.toFixed(3), '-movflags', '+faststart', full);
  execFileSync('ffmpeg', args, { stdio: 'inherit' });
} else await copyFile(silent, full);
const size = (await readFile(full)).length;
await writeFile(prevPath, JSON.stringify({ id: story.id, title: story.title, total: Number((frames / FPS).toFixed(2)), fps: FPS, size, steps: story.steps, voiced: voiced.length, rate: RATE, pad: PAD, lead: LEAD0, scenes }, null, 1));
console.log(`→ ${full} ${(size / 1024).toFixed(0)}KB, ${(frames / FPS).toFixed(1)}초, 다시 뽑은 장면 ${scenes.filter((s) => s.rerendered).length}/${N}`);
