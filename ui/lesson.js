// 화면·음성 공통 대본. 실제 참가자나 이번 판의 비공개 상태는 받지 않는다.
import { rulesOf } from '../core/registry.js';

function coreRules(meta, n, cfg) {
  const r = rulesOf(meta, n, cfg);
  switch (meta.id) {
    case 'heavy13': return ['0~6 중 한 장과 색 칩 하나를 몰래 내요. 한 번씩 쓰고 7라운드 뒤 다시 받아요.', ...r.slice(1)];
    case 'gradation': return [r[1], r[2], r[3], ...(n === 3 ? [r[0] + ' ' + r[4]] : [])];
    case 'double-sided-poker': return r.map(t => t.replace('선의 숫자보다', '선이 정한 면의 숫자보다'));
    case 'trust-pairs': return [r[0], r[1], r[2], '한 명만 배신하면 배신한 사람은 5점, 협력한 사람은 0점이에요. 나만 내면 나는 2점, 짝은 0점이에요.', ...r.slice(4)];
    case 'square-count': return [
      '합이 목표 숫자가 되는 직사각형을 세고 폰에 개수를 입력하세요.',
      r[0], r[1], ...r.slice(2),
    ];
    case 'lone-number': return [
      '처음 ' + n + '명이면 1부터 ' + n + '까지 하나를 몰래 내세요. 다음 판에 같은 숫자를 또 내도 돼요.',
      '혼자 낸 숫자는 작을수록 점수가 커요. 예를 들어 2를 혼자 내면 ' + (n - 1) + '점이에요.', r[1],
    ];
    case 'two-thirds': return [
      '2분 30초 동안 대화하며 0부터 100까지 정수 하나를 몰래 내세요. 모두 확정하면 바로 공개해요.',
      '마감 30초 전에 공용 화면과 아직 안 낸 사람의 폰에 알려요. 안 내면 평균에서 빠지고 벌점 101점을 받아요.',
      '내 수를 포함해 제출한 숫자들의 평균을 내요. 평균을 3으로 나누고 2를 곱하면 이번 판 기준점이에요.',
      '내 숫자와 기준점의 차이가 벌점이에요. 매 판 내 폰에서 확인하고, 순위는 마지막에 함께 봐요.',
    ];
    case 'russian-roulette': return [
      '16크레딧으로 시작해요. 화살표부터 시계 방향으로 카드 한 장씩을 맡아요.',
      '내 차례에 조사하면 옆의 두 칸을 봐요. 모두 보면 1, 혼자 보면 2크레딧이에요.',
      '조사 대신 화살표를 한 자리 돌리면 3, 두 자리 돌리면 4크레딧이에요.',
      '또는 1~3크레딧을 몰래 적립해요. 합계가 6에 닿게 하면 미리 고른 두 칸을 바꿔요.',
      '세 번째 사람이 크레딧을 다 쓰면 끝나요. 양옆과만 작게 대화하고 메모는 하지 마세요.',
    ];
    case 'piggy-bank': return [r[0], r[1], r[2], r[3], '리셋표 세 장이면 컵을 초기화해요. ' + r[5]];
    case 'hit-stay': return cfg.role !== 'semi' ? r : [
      r[0] + ' 세 장을 받고 한 장만 공개해요.', r[2], r[3], r[4], r[5] + ' ' + r[6],
    ];
    case 'sniper-holdem': return [r[0], r[1], r[2], r[3] + ' ' + r[5], r[4]];
    case 'formula-tower': return [r[0], r[1], r[2], r[3], r[4] + ' ' + r[5]];
    case 'wall-baduk-2': return [r[0], r[1], r[2], r[3], r[4] + (n === 3 ? ' ' + r[5] : '')];
    case 'card-janggi': return ['카드 순서를 몰래 짜세요. 처음에만 후공은 다섯 장 중 한 장을 빼고 시작해요.', ...r.slice(1)];
    default: return r;
  }
}

const goals = {
  'monorail': '두 역과 모든 타일을 한 고리로 이으면 이겨요.',
  'double-sided-poker': '앞면이나 뒷면으로 겨뤄 상대 칩을 모으세요.',
  'card-janggi': '상대 큰 말을 잡거나 내 큰 말로 상대 출발 칸을 차지하세요.',
  'point-omok': '내 돌을 정확히 다섯 개 이어 보세요.',
  'twelve-janggi': '상대 왕을 잡거나 내 왕으로 상대 끝줄에서 다음 차례까지 버티세요.',
  'heavy13': '합이 13에 닿지 않게 바위를 놓고 벌점을 피하세요.',
  'lone-number': '열 판 동안 남과 겹치지 않는 숫자로 점수를 가장 많이 모으세요.',
  'trust-pairs': '짝과 협력할지 배신할지 골라 점수를 가장 많이 모으세요.',
  'nine-mens-morris': '상대 말을 둘로 줄이거나 못 움직이게 하세요.',
  'wall-baduk-2': '벽을 세워 내 말이 있는 땅을 가장 넓게 만드세요.',
  'square-count': '남보다 먼저 정답을 맞혀 2점을 모으면 통과해요.',
  'two-thirds': '열 판의 벌점 합이 가장 적으면 이겨요.',
  'gyeol-hap': '열 판 동안 합과 결을 외쳐 점수를 더 많이 얻으면 이겨요.',
  'time-auction': '한정된 시간을 나눠 써서 경매 표식을 최대한 많이 모으세요.',
  'formula-tower': '목표 탑을 만들어 점수를 얻으세요. 누군가 7점에 닿으면 꼴찌가 탈락해요.',
  'sniper-holdem': '저격을 피해 칩을 모으세요. 끝까지 생존선에 못 닿은 한 명이 탈락해요.',
  'color-link': '길을 이을 수 없는 순간을 찾아내거나, 이을 수 있다고 증명해 먼저 3점을 얻으세요.',
};


export function lesson(meta, n, cfg = {}) {
  return { goal: goals[meta.id] || meta.summary, rules: coreRules(meta, n, cfg) };
}

const bans = {
  'sniper-holdem': ['손패 공개 금지', '말로 약속해도 내 손패를 보여 주면 안 돼요.'],
  'russian-roulette': ['양옆과만 작게|메모 금지', '양옆하고만 작게 말하고, 메모하거나 크레딧을 주고받지 마세요.'],
  'piggy-bank': ['메모 금지|도구 금지', '적어 두거나 세는 도구를 쓰면 안 돼요.'],
};

const slide = (title, graphic, text) => ({ title, graphic, text, line: text });

// 설명 전에는 예정 시간, 상의 중에는 방의 마감만 공개된다. 다시 읽어도 새 시간을 안내하지 않는다.
export function guideEnd(id, count, rules, inGame = false) {
  const talkMs = rules?.talkMs;
  const duration = talkMs % 60000 === 0 ? talkMs / 60000 + '분' : Math.ceil(talkMs / 1000) + '초';
  if (!inGame && rules?.talkAllReady && (talkMs || rules.talkUntil)) {
    const invite = id === 'two-thirds' ? '자유롭게 대화해요.' : '자유롭게 상의하세요.';
    return rules.talkUntil
      ? slide('자유 상의', '상의 중|모두 준비하면 시작', id === 'two-thirds'
        ? '남은 시간에 혼자 평균을 예상하거나 함께 의논해 보세요. 서로 떠봐도 좋아요.'
        : '남은 시간에 상의하세요. 모두 준비되면 바로 시작해요.')
      : slide('자유 상의', '최대 ' + duration + '|모두 준비하면 시작', duration + ' 동안 ' + invite + ' 모두 준비되면 바로 시작해요.');
  }
  const last = inGame ? slide('다시 보기', '설명 닫기', '설명을 닫으면 게임으로 돌아가요.')
    : rules?.talkUntil ? slide('자유 상의', '상의 중|폰에서 준비', '남은 시간 동안 상의하세요. 준비되면 폰에서 눌러 주세요.')
    : talkMs ? slide('자유 상의', '상의 ' + duration + '|폰에서 준비', '이제 ' + duration + ' 동안 상의하세요. 준비되면 폰에서 눌러 주세요.')
    : slide('시작 준비', '내 폰|준비됐어요', '준비가 되면 폰에서 준비됐어요를 눌러 주세요.');
  if (id === 'trust-pairs') { last.demo = count - 1; delete last.graphic; }
  return last;
}

// 예시의 자막이 곧 대본이다. 휴대폰의 규칙 목록을 또 읽지 않는다.
export function guideFrames(meta, n, cfg, captions, rules, inGame = false) {
  const { goal } = lesson(meta, n, cfg);
  const id = meta.id;
  const frames = [{ ...slide('게임 목표', meta.name, goal), line: meta.name + '. ' + goal }];
  if (id === 'heavy13') frames.push(slide('내기', '0 ~ 6|색 칩 하나|7라운드 뒤 보충', '숫자 한 장과 색 칩 하나를 몰래 내요. 일곱 라운드 뒤 다시 받아요.'));
  captions.forEach(([text, sec], demo) => {
    frames.push({ title: '플레이 예시', demo, sec, text, line: text });
    if (!demo && ['twelve-janggi', 'monorail', 'nine-mens-morris', 'laser-janggi'].includes(id)) {
      const time = id === 'laser-janggi' ? '60초' : '90초';
      frames.push(slide('한 차례', time + ' 초과|패배', '한 차례에 ' + time + '를 넘기면 그 판을 져요.'));
    }
    if (!demo && id === 'color-link') frames.push(slide('한 차례', '3분 초과|상대 +1점', '3분을 넘기면 상대가 1점을 얻어요.'));
    if (demo === 2 && id === 'card-janggi') frames.push(slide('한 수', '90초 초과|상대가 선택', '90초를 넘기면 상대가 내 수를 골라요.'));
    if (demo === 1 && id === 'point-omok') frames.push(slide('시간이 끝나면', '안 건 사람|1 · 1 · 1', '시간 안에 안 걸면 각 점에 1씩 걸려요.'));
    if (demo === 1 && id === 'hit-stay') frames.push(slide('한 차례', '45초 초과|베팅 포기 · 받기 멈춤', '45초가 지나면 베팅은 포기, 카드 받기는 멈춤이에요.'));
    if (demo === 1 && id === 'price-market') frames.push(slide('시간이 끝나면', '확정 안 함|매출 0', '시간 안에 확정하지 않으면 이번 매출은 0이에요.'));
    if (!demo && id === 'bluff-relay') frames.push(slide('첫 전달', '시간 초과|벌점 3점', '처음 보낼 때 시간을 넘기면 벌점 3점이에요.'));
    if (demo === 1 && id === 'bluff-relay') frames.push(slide('받은 뒤', '시간 초과|표식과 벌점 1점', '받은 뒤 시간을 넘기면 표식을 떠안고 벌점 1점을 더 받아요.'));
    if (!demo && id === 'split-steal') frames.push(slide('시간이 끝나면', '자동 선택|나눠 갖기', '확정하지 않으면 나눠 갖기를 고른 것으로 봐요.'));
    if (demo === 2 && id === 'doubt-bet') frames.push(slide('시간이 끝나면', '확정 안 함|−2점', '시간 안에 확정하지 않으면 2점을 잃어요.'));
    if (!demo && id === 'sniper-holdem') frames.push(slide('베팅 시간', '45초 초과|포기', '베팅할 때 45초를 넘기면 포기한 걸로 봐요.'));
    if (demo === 3 && id === 'sniper-holdem') frames.push(slide('저격 시간', '30초 초과|지나감', '저격할 때 30초를 넘기면 다음 사람에게 넘어가요.'));
  });
  if (id === 'gradation' && n === 3) frames.push(slide('세 명일 때', '승자와 쉰 사람|다음 대국', '이긴 사람이 쉬던 사람과 겨뤄요. 연달아 이기면 결승에 가요.'));
  if (id === 'heavy13') frames.push(slide('열네 라운드 뒤', '벌점이 많은 순|탈락 ' + (n === 7 ? '2명' : '1명'), '열네 라운드 뒤 벌점이 많은 ' + (n === 7 ? '두 명' : '한 명') + '이 탈락해요.'));
  if (bans[id]) frames.push({ ...slide('이건 안 돼요', ...bans[id]), exception: true });
  frames.push(guideEnd(id, captions.length, rules, inGame));
  return frames;
}

const order = ['첫', '두', '세', '네', '다섯'];
export function voiceLines({ line }) {
  // 한 장면마다 음성 한 건. 점수는 한국어로 읽고 소수점과 참가자 번호를 구분한다.
  const signed = line.replace(/([+−-])\s*(?=\d{1,3}점(?!\d))/g, (_, sign) => sign === '+' ? '플러스 ' : '마이너스 ');
  return [signed.replace(/(?<![\d.])(\d{1,3})점(?!\d)/g, (_, num) => {
    const v = Number(num), k = '영일이삼사오육칠팔구';
    const unit = (a, suffix) => a ? (a === 1 ? '' : k[a]) + suffix : '';
    return (unit(Math.floor(v / 100), '백') + unit(Math.floor(v / 10) % 10, '십') + (v % 10 || !v ? k[v % 10] : '')) + ' 점';
  }).replace(/([1-5])번 시장/g, (_, num) => order[num - 1] + ' 번째 시장')
    .replace(/(\d+)번이 /g, '$1번 참가자가 ').replace(/(\d+)번은 /g, '$1번 참가자는 ')
    .replace(/(\d+)번(?=만|의 |부터|에게)/g, '$1번 참가자')];
}

const TIME_SCALE = 1;
export function dwell(frame) {
  const len = (frame.line.match(/[가-힣\dA-Za-z]/g) || []).length;
  return Math.ceil(TIME_SCALE * Math.max(2500, (frame.sec || 0) * 1000, 1280 + len * 1000 / 5.6));
}

// 공용 화면의 음성과 그림이 한 시계로 움직인다. 늦게 도착한 음성 신호는 재생 세대로 구분한다.
export function playGuide(frames, { show, voice, stop, onFinish, clock = globalThis, initial = 0, held = false, follow = false, read = false }) {
  let index = 0, paused = false, ended = false, closed = false, detached = false;
  let generation = 0, timer, watchdog, released = read, remote = { scene: initial, held, read };
  const cancel = () => {
    generation++;
    clock.clearTimeout(timer);
    clock.clearTimeout(watchdog);
    stop?.();
  };
  const paint = (freeze = false) => show(index, { paused, ms: dwell(frames[index]), freeze, ended, detached, follow: follow && !detached });
  function finish() {
    cancel();
    index = frames.length - 1;
    ended = paused = true;
    paint();
    if (!released && !follow) { released = true; onFinish?.(); }
  }
  const clamp = i => Number.isInteger(i) && i >= 0 && i < frames.length ? i : 0;
  function go(i, hold = false) {
    cancel();
    i = clamp(i);
    const frame = frames[i], token = generation, ms = dwell(frame);
    const current = () => token === generation && !closed;
    let begun = false, elapsed = false, said = false;
    const advance = () => {
      if (!current() || !elapsed || !said) return;
      if (index + 1 < frames.length) go(index + 1);
      else finish();
    };
    function begin() {
      if (begun || !current()) return;
      begun = true;
      clock.clearTimeout(watchdog);
      index = i; paused = hold; ended = false;
      paint();
      if (paused) return;
      timer = clock.setTimeout(() => { elapsed = true; advance(); }, ms);
      if (!said) watchdog = clock.setTimeout(() => { said = true; advance(); }, 2 * ms + 2000);
    }
    function spoken(why) {
      if (!current() || said) return;
      if (why === 'blocked' || why === 'error') voice = null;
      said = true;
      clock.clearTimeout(watchdog);
      begin();
      advance();
    }
    if (hold || !voice) return spoken();
    // 말이 시작되기 전에도 첫 화면과 조작 버튼은 보인다.
    if (token === 1) { index = i; paint(); }
    watchdog = clock.setTimeout(() => { spoken('blocked'); stop?.(); }, 4000);
    if (!voice(voiceLines(frame), spoken, begin, ms)) spoken();
  }
  function receive() {
    cancel();
    ended = !!remote.read;
    index = ended ? frames.length - 1 : clamp(remote.scene);
    paused = !!remote.held || ended;
    paint();
  }
  const api = {
    sync(r, last) {
      if (closed || !r) return;
      if (last) {
        frames[frames.length - 1] = last;
        if (index === frames.length - 1) paint();
      }
      if (!follow) return;
      if (remote.scene === r.scene && !!remote.held === !!r.held && !!remote.read === !!r.read) return;
      remote = { scene: r.scene, held: r.held, read: r.read };
      if (!detached) receive();
    },
    move(action) {
      if (closed) return;
      if (follow && action === 'follow') { detached = false; receive(); return; }
      if (follow) detached = true;
      if (action === 'prev') go(Math.max(0, index - 1), paused || follow);
      if (action === 'next') go(Math.min(frames.length - 1, index + 1), paused || follow);
      if (action === 'toggle') {
        if (paused || ended) go(ended ? 0 : index);
        else { cancel(); paused = true; paint(true); }
      }
      if (action === 'demo') go(frames.findIndex(s => s.demo === 0));
      if (action === 'again') go(index);
      if (action === 'start') go(0);
      if (action === 'finish' && !follow) finish();
    },
    close() { closed = true; cancel(); },
  };
  if (follow || read) receive();
  else go(initial, held);
  return api;
}
