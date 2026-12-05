// 공용 화면의 음성 안내. 브라우저에 들어 있는 읽어 주기 기능(Web Speech API)을 쓴다.
// 브라우저는 사용자가 화면을 한 번이라도 누른 뒤에만 소리를 내게 하므로, 처음 누를 때 소리 없는 말을 한 번 걸어 길을 열어 둔다.
// 한국어 목소리가 없는 기기에서는 기기의 기본 목소리로 읽거나 아무 소리도 나지 않을 수 있다.

const KEY = 'gambit.voice';
const store = {
  get() { try { return localStorage.getItem(KEY); } catch { return null; } },
  set(v) { try { localStorage.setItem(KEY, v); } catch { /* 저장이 막힌 브라우저 */ } },
};

export const speech = {
  supported: typeof window !== 'undefined' && 'speechSynthesis' in window && typeof window.SpeechSynthesisUtterance === 'function',
  on: store.get() !== 'off',
  primed: false,
  last: null,                 // 마지막으로 읽은 문장(점검용)
};

export function toggleSpeech() {
  speech.on = !speech.on;
  store.set(speech.on ? 'on' : 'off');
  if (!speech.on && speech.supported) { try { window.speechSynthesis.cancel(); } catch { /* 무시 */ } }
  return speech.on;
}

/** 사용자가 화면을 처음 누를 때 부른다. */
export function primeSpeech() {
  if (!speech.supported || speech.primed) return;
  speech.primed = true;
  try {
    const u = new window.SpeechSynthesisUtterance(' ');
    u.volume = 0;
    window.speechSynthesis.speak(u);
  } catch { /* 무시 */ }
}

/** 한 문장을 읽는다. 읽기를 걸었으면 true. */
export function say(text) {
  if (!speech.supported || !speech.on || !text) return false;
  try {
    const u = new window.SpeechSynthesisUtterance(text);
    u.lang = 'ko-KR';
    const voice = window.speechSynthesis.getVoices().find((v) => /^ko/i.test(v.lang));
    if (voice) u.voice = voice;
    const synth = window.speechSynthesis;
    if (synth.speaking || synth.pending) synth.cancel();   // 앞의 안내가 남아 있을 때만 끊는다(끊자마자 읽으면 새 안내가 묻히는 브라우저가 있다)
    synth.speak(u);
    speech.last = text;
    return true;
  } catch { return false; }
}
