// 경고음. 브라우저의 소리 합성 기능(Web Audio)으로 짧은 "삐" 소리를 낸다. 소리 파일은 쓰지 않는다.
// - 브라우저는 사용자가 화면을 한 번이라도 누른 뒤에만 소리를 내게 하므로, 화면을 누를 때마다 primeSound()로 길을 열어 둔다.
//   새로고침한 뒤 아직 아무것도 누르지 않은 폰에서는 소리가 나지 않는다(화면 깜빡임은 나온다).
// - 아이폰은 이 방식의 소리를 기본으로 "주변 소리"로 다뤄서 옆면의 무음 스위치를 켜면 함께 꺼진다.
//   Safari 16.4 이상은 소리 종류를 '재생(playback)'으로 바꾸면 무음에서도 난다고 되어 있어 그렇게 설정한다(WebKit 버그 237322의 답변은 iOS 17부터라고 한다).
//   실제 아이폰에서 확인하지는 못했다. 그래서 게임 전에 "시작 전 점검"에서 각자 들리는지 확인한다.
// - 소리 크기는 일부러 작게 잡았다(VOLUME). 실제로 들리는 크기는 각자 폰의 볼륨으로 맞춘다.

const VOLUME = 0.2;       // 0~1
const FREQ = 880;         // 삐 소리의 높이(Hz)

const AC = typeof window !== 'undefined' ? window.AudioContext || window.webkitAudioContext : null;
let ctx = null;

export const sound = {
  supported: !!AC,
  ready: false,           // 소리를 낼 수 있는 상태인지(사용자가 화면을 누른 뒤 true)
  played: [],             // 최근에 울리려 한 경고음(점검용). { pattern, audible }
};

/** 사용자가 화면을 누를 때 부른다. 소리 길을 열거나, 화면이 꺼졌다 켜진 뒤 멈춘 소리 장치를 다시 깨운다. */
export function primeSound() {
  if (!AC) return false;
  try {
    if (!ctx) {
      if (navigator.audioSession) { try { navigator.audioSession.type = 'playback'; } catch { /* 지원하지 않는 값 */ } }
      ctx = new AC();
    }
    if (ctx.state === 'running') sound.ready = true;
    else ctx.resume().then(() => { sound.ready = ctx.state === 'running'; }, () => {});
  } catch { return false; }
  return true;
}

/**
 * 삐 소리를 낸다. pattern은 진동과 같은 형식이다: [울림, 쉼, 울림, ...] (ms).
 * 소리를 실제로 걸었으면 true. 아직 화면을 누른 적이 없어 길이 열리지 않았으면 false.
 */
export function beep(pattern = [200]) {
  const audible = !!ctx && ctx.state === 'running';
  sound.played.push({ pattern, audible });
  if (sound.played.length > 40) sound.played.shift();
  if (!audible) return false;
  try {
    let t = ctx.currentTime + 0.01;
    pattern.forEach((ms, i) => {
      const dur = ms / 1000;
      if (i % 2 === 0) {                               // 짝수 번째가 울림, 홀수 번째가 쉼
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.value = FREQ;
        gain.gain.setValueAtTime(0, t);                // 딱딱 끊기는 잡음이 나지 않게 짧게 올리고 내린다
        gain.gain.linearRampToValueAtTime(VOLUME, t + 0.012);
        gain.gain.setValueAtTime(VOLUME, t + Math.max(0.02, dur - 0.03));
        gain.gain.linearRampToValueAtTime(0, t + dur);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(t);
        osc.stop(t + dur + 0.02);
      }
      t += dur;
    });
    return true;
  } catch { return false; }
}

// 공용 화면의 추첨 연출. 경고음과 구별되게 음높이를 바꾸고, 중간에 나가면 남은 음을 끊는다.
let chimes = [];
export function stopChime() {
  for (const osc of chimes) { try { osc.stop(); } catch {} }
  chimes = [];
}
export function drawChime(at, now, count) {
  stopChime();
  if (!ctx || ctx.state !== 'running') return;
  const tone = (ms, freq, duration) => {
    if (at + ms < now) return;
    const t = ctx.currentTime + (at + ms - now) / 1000;
    const osc = ctx.createOscillator(), amp = ctx.createGain();
    osc.frequency.value = freq;
    amp.gain.setValueAtTime(0, t);
    amp.gain.linearRampToValueAtTime(0.08, t + 0.01);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    osc.connect(amp); amp.connect(ctx.destination);
    osc.start(t); osc.stop(t + duration);
    chimes.push(osc);
  };
  try {
    if (count > 1) for (let i = 0; i < 32; i++) tone(300 + 150 * i, [392, 494, 587, 784][i % 4], 0.14);
    [523, 659, 784, 1047].forEach((f, i) => tone((count > 1 ? 5330 : 400) + i * 100, f, 0.52));
  } catch { stopChime(); }
}
