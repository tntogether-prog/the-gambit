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

export function toggleSpeech(remember = true) {
  speech.on = !speech.on;
  if (remember) store.set(speech.on ? 'on' : 'off');
  if (!speech.on) stopReading();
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

/** 소리로 읽을 때 기호를 말로 바꾼다(화면 글자는 그대로 둔다). */
export function spoken(text) {
  return String(text)
    .replace(/(\d)\s*~\s*(\d)/g, '$1에서 $2')
    .replace(/−\s*(\d)/g, '마이너스 $1').replace(/\+(\d)/g, '플러스 $1')
    .replace(/×/g, ' 곱하기 ').replace(/÷/g, ' 나누기 ')
    .replace(/·/g, ', ').replace(/→/g, ', ');
}

function utter(text) {
  const u = new window.SpeechSynthesisUtterance(spoken(text));
  u.lang = 'ko-KR';
  const voice = window.speechSynthesis.getVoices().find((v) => /^ko/i.test(v.lang));
  if (voice) u.voice = voice;
  return u;
}

let reading = null;                                   // 지금 읽고 있는 긴 설명(sayAll). 다른 안내가 끼어들면 끝난 것으로 알린다

/** 한 문장을 읽는다. 읽기를 걸었으면 true. */
export function say(text) {
  if (!speech.supported || !speech.on || !text) return false;
  try {
    const u = utter(text);
    const synth = window.speechSynthesis;
    if (reading) reading.finish('cut');
    if (synth.speaking || synth.pending) synth.cancel();   // 앞의 안내가 남아 있을 때만 끊는다(끊자마자 읽으면 새 안내가 묻히는 브라우저가 있다)
    synth.speak(u);
    speech.last = text;
    return true;
  } catch { return false; }
}

/**
 * 여러 문장을 차례로 읽는다(게임 설명). 다 읽거나, 읽을 수 없거나, 중간에 끊기면 onEnd(이유)를 한 번 부른다.
 * 크롬은 한 번에 긴 글을 읽으면 15초쯤에서 끊기는 일이 있어 문장마다 나눠서 건다.
 * 브라우저가 소리를 막으면(화면을 누르기 전 등) 아무 알림 없이 읽지 않는 경우가 있어서, 4초 안에 읽기 시작하지 않으면 읽을 수 없는 것으로 본다.
 * 읽기를 걸었으면 true, 음성 안내가 꺼져 있거나 이 브라우저가 읽을 수 없으면 false(onEnd는 부르지 않는다).
 */
export function sayAll(parts, onEnd = () => {}, onStart, dwellMs) {
  if (!speech.supported || !speech.on || !parts.length) return false;
  const synth = window.speechSynthesis;
  if (reading) reading.finish('cut');
  if (synth.speaking || synth.pending) synth.cancel();
  speech.lastEnd = null;
  const chars = parts.join('').length;
  const r = {
    list: [], started: false, done: false, timers: [],
    finish(why) {
      if (r.done) return;
      r.done = true;
      for (const t of r.timers) clearTimeout(t);
      if (reading === r) reading = null;
      if (why !== 'end' && why !== 'cut') { try { synth.cancel(); } catch { /* 무시 */ } }
      speech.lastEnd = why;
      onEnd(why);
    },
  };
  try {
    r.list = parts.map((text) => {                      // 읽는 동안 붙잡아 둔다(놓치면 끝 알림이 오지 않는 브라우저가 있다)
      const u = utter(text);
      u.onstart = () => {
        if (r.done || r.started) return;
        r.started = true;
        onStart?.();
      };
      u.onerror = (ev) => { if (!r.done) r.finish(ev && ev.error === 'not-allowed' ? 'blocked' : 'error'); };
      return u;
    });
    // 제목과 목표를 한 번에 대기열에 넣으면 기기에 따라 두 문장이 붙어 들린다.
    // 앞말이 실제로 끝난 뒤에만 다음 말을 예약한다. 멈춤·이동은 finish에서 예약도 지운다.
    r.list.forEach((u, i) => {
      u.onend = () => {
        if (r.done) return;
        const next = r.list[i + 1];
        if (!next) return r.finish('end');
        r.timers.push(setTimeout(() => {
          if (r.done) return;
          try { synth.speak(next); } catch { r.finish('error'); }
        }, 550));
      };
    });
    reading = r;
    synth.speak(r.list[0]);
    speech.last = parts.join(' ');
  } catch { reading = null; return false; }
  r.timers.push(setTimeout(() => { if (!r.started) r.finish('blocked'); }, 4000));
  if (!dwellMs) r.timers.push(setTimeout(() => r.finish('timeout'), 8000 + chars * 300));   // 끝 알림을 놓쳐도 영원히 기다리지 않게(한국어는 1초에 대여섯 글자쯤 읽는다)
  return true;
}

/** 읽고 있는 설명을 멈춘다. */
export function stopReading() {
  if (!reading) return;
  const r = reading;
  r.finish('stop');
}

export const isReading = () => !!reading;
