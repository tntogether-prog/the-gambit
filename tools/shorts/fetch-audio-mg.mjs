// 방송식 내레이션 내려받기: narration-mg.json의 주소를 받아 <audio>/<줄 두 자리>.wav로 바꾼다. 앞뒤 무음은 잘라 낸다.
//   node fetch-audio-mg.mjs [narration-mg.json]
// 주소 파일은 저장소(공개)에 없다. 프로젝트 파일 설명-영상-시안/내레이션-작업번호-방송식.json을 쓴다.
// 힉스필드 결과 주소(d8j0ntlcm91z4.cloudfront.net)가 열려 있는 환경에서만 된다. 받은 뒤 build-mg.mjs를 돌리면 소리가 들어간다.
import { readFileSync, mkdirSync, existsSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
const { lines } = JSON.parse(readFileSync(process.argv[2] || 'narration-mg.json', 'utf8'));
const probe = (f) => Number(execFileSync('ffprobe', ['-v', 'error', '-show_entries', 'format=duration', '-of', 'csv=p=0', f]).toString().trim());
mkdirSync('audio/raw-mg', { recursive: true });
for (const l of lines) {
  const raw = `audio/raw-mg/${String(l.k).padStart(2, '0')}.mp3`;
  if (!existsSync(raw)) execFileSync('curl', ['-sS', '--fail', '-m', '60', '-o', raw, l.url], { stdio: 'inherit' });
  mkdirSync(l.audio, { recursive: true });
  const wav = `${l.audio}/${String(l.n).padStart(2, '0')}.wav`;
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', raw, '-af', 'silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.03,areverse,silenceremove=start_periods=1:start_threshold=-45dB:start_silence=0.08,areverse', '-ar', '44100', '-ac', '1', wav]);
  const syl = (l.say.match(/[가-힣]/g) || []).length, d = probe(wav);
  console.log(l.k, l.id, l.n, `원본 ${probe(raw).toFixed(2)}초 → ${d.toFixed(2)}초`, `${syl}음절`, `${(syl / d).toFixed(1)}음절/초`);
}
