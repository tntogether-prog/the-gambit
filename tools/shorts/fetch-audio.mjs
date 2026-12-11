// jobs.json(줄 번호 → 음성 주소)을 내려받아 audio/<게임>/<장면>.wav로 바꾼다. 앞뒤 무음은 잘라 낸다.
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const lines = JSON.parse(readFileSync('lines.json', 'utf8'));
const jobs = JSON.parse(readFileSync('jobs.json', 'utf8'));
for (const [k, url] of Object.entries(jobs)) {
  const { id, n } = lines[Number(k)];
  const raw = `audio/raw/${String(k).padStart(2, '0')}.mp3`;
  if (!existsSync(raw)) execFileSync('curl', ['-sS', '--fail', '-m', '60', '-o', raw, url], { stdio: 'inherit' });
  mkdirSync(`audio/${id}`, { recursive: true });
  const wav = `audio/${id}/${String(n).padStart(2, '0')}.wav`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse', '-ar', '44100', '-ac', '1', wav]);
  const d = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', wav]).toString().trim();
  const d0 = execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', raw]).toString().trim();
  const syl = (lines[Number(k)].say.match(/[가-힣]/g) || []).length;
  console.log(k, id, n, `원본 ${Number(d0).toFixed(2)}초 → ${Number(d).toFixed(2)}초`, `${syl}음절`, `${(syl / Number(d)).toFixed(1)}음절/초`);
}
