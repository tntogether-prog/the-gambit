// 공용 화면의 입력원과 시계만 전환한다. 진행, 순위, 설명, 게임판은 host-app.js가 그대로 그린다.
import { createRehearsal } from '../core/rehearsal.js';
import { MIN_PLAYERS, MAX_PLAYERS } from '../core/day-plan.js';
import { say, sayAll, speech, stopReading } from './speech.js';
import { stopChime } from './sound.js';

const speeds = { real: '실시간', play15: '경기만 15배', play60: '경기만 60배', all15: '전체 15배', all60: '전체 60배', all180: '전체 180배' };
const profiles = { novice: '첫 모임', regular: '익숙한 모임', expert: '숙련자' };
const options = (items, selected) => Object.entries(items).map(([v,label]) =>
  '<option value="' + v + '"' + (String(selected) === v ? ' selected' : '') + '>' + label + '</option>').join('');
const counts = Object.fromEntries(Array.from({ length: MAX_PLAYERS - 1 }, (_, i) => [i+2, (i+2) + '명']));
const read = (p, key, table, fallback) => Object.hasOwn(table, p.get(key)) ? p.get(key) : fallback;
const elapsed = ms => {
  const s = Math.floor(ms / 1000);
  return [Math.floor(s / 3600), Math.floor(s / 60) % 60, s % 60].map(x => String(x).padStart(2,'0')).join(':');
};

export async function openRehearsal(params, { render, toast, failed }) {
  const n = Number(read(params, 'n', counts, '17'));
  const profile = read(params, 'profile', profiles, 'regular');
  let speed = read(params, 'speed', speeds, 'real');
  let dirty = false, stopped = false, waiting = false, started = null, finished = null;
  let nextFrame, lastTime, fraction = 0, lastWarning = false;
  const room = await createRehearsal({ n, profile, startTime: Date.now(), deferReady: true, onChange: () => { dirty = true; } });
  const { sim, engine } = room;
  const scale = () => speed.startsWith('all') ? Number(speed.slice(3)) :
    speed.startsWith('play') && engine.pub.phase === 'play' ? Number(speed.slice(4)) : 1;
  const time = () => elapsed(started === null ? 0 : (finished ?? sim.now) - started);
  const reset = () => '?rehearsal=1&n=' + n + '&profile=' + profile + '&speed=' + speed;
  const quiet = () => {
    stopChime();
    stopReading();
    try { if (speech.supported) window.speechSynthesis.cancel(); } catch { /* 브라우저가 낭독을 이미 종료함 */ }
  };
  function close() {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(nextFrame);
    quiet();
    room.close();
  }
  function autoStart() {
    if (!waiting || engine.pub.phase !== 'lobby') return;
    const roster = engine.pub.roster;
    if ((waiting === 'dealer.start' && roster.length !== engine.s.plan?.n) || roster.some(r => !r.ready && !engine.pub.rosterLocked)) {
      if (sim.now - started >= 90000 && !lastWarning) {
        waiting = false;
        lastWarning = true;
        toast('준비 인원을 확인해 주세요. 참가자 수와 대진 인원이 같아야 합니다.');
      }
      return;
    }
    const cmd = waiting;
    waiting = false;
    const result = engine.command(cmd);
    if (!result.ok) toast(result.error);
    else if (cmd === 'dealer.start' && scale() === 1) say('모두 준비됐습니다. 첫 번째 메인 매치를 추첨합니다.');
    dirty = true;
  }
  const frozen = () => (engine.pub.paused && engine.pub.pausedBy !== 'connection') ||
    (engine.pub.phase === 'rules' && engine.pub.rules?.held && !engine.pub.rules.read);
  async function frame(now) {
    if (stopped) return;
    try {
      const dt = Math.min(150, Math.max(0, now - (lastTime ?? now)));
      lastTime = now;
      const before = engine.pub.phase;
      if (before !== 'lobby') room.startSeats();
      const factor = scale();
      // 안내와 결과 경계를 넘겨 다음 화면의 시간을 한 번에 소진하지 않는다.
      const span = Math.min(dt * factor + fraction, 6000);
      fraction = span % 1;
      for (let left = Math.floor(span); left > 0 && !frozen(); left -= 250) {
        await sim.advance(Math.min(left, 250));
        if (stopped) return;
        if (engine.pub.phase !== before) break;
      }
      if (engine.pub.phase !== 'lobby') {
        if (started === null) started = sim.now;
        if (waiting) waiting = false;
      }
      autoStart();
      if (finished === null && engine.pub.phase === 'lobby' && engine.finished()) finished = sim.now;
      if (dirty) { dirty = false; render(); }
      if (before === 'setup' || before === 'rules') {
        for (const anim of document.getAnimations?.() || []) {
          if (anim.playbackRate !== factor && anim.effect?.target?.closest?.('.deal-draw, .showcase'))
            anim.playbackRate = factor;
        }
      }
      const clock = document.querySelector('[data-rehearsal-time]');
      if (clock && clock.textContent !== time()) clock.textContent = time();
      nextFrame = requestAnimationFrame(frame);
    } catch (e) { close(); failed(e); }
  }
  function start() {
    nextFrame = requestAnimationFrame(frame);
    window.addEventListener('pagehide', event => { if (!event.persisted) close(); }, { once: true });
  }
  function change(input) {
    const key = input.dataset.rehearsal;
    if (key === 'speed' && Object.hasOwn(speeds, input.value)) {
      speed = input.value;
      if (scale() !== 1) quiet();
      history.replaceState(null, '', reset());
      render();
    } else if (['n', 'profile'].includes(key)) {
      const url = new URL(reset(), location.href);
      url.searchParams.set(key, input.value);
      location.replace(url);
    }
  }
  function action(key) {
    if (key === 'voice-test') {
      if (!speech.on) toast('상단에서 음성 안내를 켜 주세요.');
      else if (!say('더 갬빗에 오신 여러분을 환영합니다. 지금부터 첫 번째 경기를 시작하겠습니다.')) toast('이 브라우저에서 한국어 음성을 사용할 수 없습니다.');
    } else if (key === 'begin' || key === 'record') {
      const target = engine.s.plan?.n;
      if (key === 'begin' && target !== engine.pub.roster.length) return toast('가상 참가자 수와 오늘 게임 짜기의 인원을 맞춰 주세요.');
      room.startSeats();
      waiting = key === 'record' ? 'eve.start' : 'dealer.start';
      started = sim.now; lastWarning = false;
      if (engine.pub.roster.some(p => !p.ready) && scale() === 1) say('아직 준비 중인 분이 있습니다. 준비가 되면 준비 버튼을 눌러 주세요.');
      autoStart();
    } else if (key === 'cancel') { waiting = false; started = null; }
    render();
  }
  function bar() {
    return '<header class="topbar rehearsal-bar"><strong>공용 화면 <span class="pill ok">리허설</span></strong>' +
      '<b data-rehearsal-time>' + time() + '</b><select aria-label="진행 속도" data-rehearsal="speed">' + options(speeds, speed) + '</select>' +
      '<span class="grow"></span>' +
      (!speech.supported ? '<span class="pill quiet">음성 안내 불가</span>' :
      '<button class="pill as-btn ' + (speech.on ? 'ok' : 'quiet') + '" data-act="voice">음성 안내 ' + (speech.on ? '켜짐' : '꺼짐') + '</button>') +
      (scale() > 1 && speech.on ? '<span class="pill quiet">배속 중 자막</span>' : '') +
      '<a href="' + reset() + '">처음부터</a><a href="index.html">나가기</a></header>';
  }
  function lobby() {
    const locked = waiting || engine.pub.rosterLocked || engine.s.eve;
    const revive = engine.s.plan?.revive;
    const planTip = revive ? revive.after + '라운드 뒤 ' + revive.count + '명 부활.' :
      '부활전은 오늘 게임 짜기에서 켤 수 있습니다.';
    return '<div class="join-box rehearsal-options">' +
      (locked ? '<strong>가상 참가자 ' + n + '명 · ' + profiles[profile] + '</strong>' :
      '<label>가상 참가자 <select data-rehearsal="n">' + options(counts, n) + '</select></label>' +
      '<label>숙련도 <select data-rehearsal="profile">' + options(profiles, profile) + '</select></label>') +
      (speech.supported ? '<button class="btn small" data-rehearsal-action="voice-test">목소리 확인</button>' : '') +
      '<p class="hint">' + (waiting === 'eve.start' ? '전원이 준비되면 첫 게임부터 탈락한 사람을 기록해요.' : waiting ? '전원이 준비되면 바로 추첨합니다.' :
        n < MIN_PLAYERS ? '2~4명은 게임 고르기에서 한 경기씩 진행합니다.' :
        planTip + ' 경기만 배속하면 설명과 결과는 정상 속도로 들을 수 있습니다.') +
      '</p><small>이 탭에서만 진행합니다. 인원·숙련도 변경이나 새로고침 시 처음부터 시작합니다.</small></div>';
  }
  return { ...room, start, close, bar, lobby, action, change, scale, time, reset, get waiting() { return waiting; },
    voice: (...args) => scale() === 1 && sayAll(...args) };
}
