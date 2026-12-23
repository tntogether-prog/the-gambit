// 화면·음성 공통 대본. 실제 참가자나 이번 판의 비공개 상태는 받지 않는다.
import { rulesOf } from '../core/registry.js';
import { roundCountText } from '../games/two-thirds.logic.js';

function coreRules(meta, n, cfg) {
  const r = rulesOf(meta, n, cfg);
  switch (meta.id) {
    case 'heavy13': if (cfg.role === 'revival') return r; return ['0~6 중 한 장과 색 칩 하나를 몰래 내요. 한 번씩 쓰고 7라운드 뒤 다시 받아요.', ...r.slice(1)];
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
      '동점인 사람끼리 다시 고를 때 안 내면 겹친 사람보다 뒤예요.',
    ];
    case 'two-thirds': return [
      '매 판 2분 30초 동안 대화하며 0~100 중 하나를 몰래 내세요. 모두 확정하면 바로 공개해요.',
      '낸 숫자들의 평균에 3분의 2를 곱하면 기준점이에요. 내 숫자도 평균에 들어가요.',
      '기준점과 내 숫자의 차이가 벌점이에요. ' + roundCountText(cfg.rounds) + ' 판의 벌점 합이 가장 적으면 이겨요.',
      '마감 30초 전에 아직 안 낸 사람에게 알려요. 못 내면 평균에서 빠지고 벌점 101점을 받아요.',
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
  'price-market': '가장 싸게 부른 사람이 그 시장의 물건을 다 팔아요. 매출 1위를 노리세요.',
  'bluff-relay': '받은 말이 참인지 거짓인지 맞혀 보세요. 틀리면 표식을 떠안고 벌점을 받아요.',
  'russian-roulette': '여섯 장 중 두 장이 검정이에요. 끝날 때 내 앞에 검정 카드가 없도록 하세요.',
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
  'gyeol-hap': '열 판 동안 합과 결을 외쳐 점수를 더 많이 얻으면 이겨요.',
  'time-auction': '버튼을 가장 오래 누르면 표식을 받아요. 표식을 가장 많이 모으세요.',
  'formula-tower': '목표 탑을 만들어 점수를 얻으세요. 누군가 7점에 닿으면 꼴찌가 탈락해요.',
  'sniper-holdem': '저격을 피해 칩을 모으세요. 끝까지 생존선에 못 닿은 한 명이 탈락해요.',
  'color-link': '길을 이을 수 없는 순간을 찾아내거나, 이을 수 있다고 증명해 먼저 3점을 얻으세요.',
};


export function lesson(meta, n, cfg = {}) {
  return { goal: meta.id === 'two-thirds' ? '기준점에 가까운 수를 내서 ' + roundCountText(cfg.rounds) + ' 판의 벌점을 줄이는 게임입니다.' : goals[meta.id] || meta.summary, rules: coreRules(meta, n, cfg) };
}

const bans = {
  'time-auction': ['남의 폰과 손 엿보기 금지', '남의 폰이나 손을 보거나, 손을 떼자는 신호를 주고받지 마세요.'],
  'sniper-holdem': ['손패 공개 금지', '말로 약속해도 내 손패를 보여 주면 안 돼요.'],
  'russian-roulette': ['양옆과만 작게|메모 금지', '양옆하고만 작게 말하고, 메모하거나 크레딧을 주고받지 마세요.'],
  'piggy-bank': ['메모 금지|도구 금지', '적어 두거나 세는 도구를 쓰면 안 돼요.'],
};

const slide = (title, graphic, text) => ({ title, graphic, text, line: text });

// 시간은 방의 남은 시계를 쓴다. 특정 약속이나 연합을 요구하지 않는다.
const discussionPrompt = {
  'two-thirds': '첫 판의 평균은 얼마일까요? 남은 시간에 혼자 예상하거나 함께 이야기해 보세요.',
  'lone-number': '다른 사람과 겹치지 않을 숫자는 뭘까요? 남은 시간에 생각해 보세요.',
  'price-market': '어느 시장에 얼마를 부를까요? 남은 시간에 판매 전략을 세워 보세요.',
  'trust-pairs': '첫 짝과 협력할까요? 남은 시간에 각자 전략을 생각해 보세요.',
  'bluff-relay': '표식을 받으면 맞힐까요, 넘길까요? 남은 시간에 생각해 보세요.',
  'doubt-bet': '어떤 선언에 점수를 걸까요? 남은 시간에 전략을 정해 보세요.',
};

// 설명 전에는 예정 시간, 상의 중에는 방의 마감만 공개된다. 다시 읽어도 새 시간을 안내하지 않는다.
export function guideEnd(id, count, rules, inGame = false) {
  const talkMs = rules?.talkMs;
  const duration = talkMs % 60000 === 0 ? talkMs / 60000 + '분' : Math.ceil(talkMs / 1000) + '초';
  if (!inGame && rules?.strategy && id !== 'two-thirds' && (talkMs || rules.talkUntil)) {
    return rules.talkUntil
      ? slide('작전 준비', '남은 시간에 준비 | 폰에서 준비 완료', '이번 경기 참가자만 준비해 주세요. 모두 준비하거나 시간이 다 되면 시작해요.')
      : slide('작전 준비', '최대 ' + duration + '|모두 준비하면 시작', '이제 최대 ' + duration + ' 동안 작전을 생각해 보세요. 참가자가 모두 준비하면 바로 시작해요.');
  }
  if (!inGame && rules?.talkAllReady && (talkMs || rules.talkUntil)) {
    return rules.talkUntil
      ? slide('자유 상의', '전략을 생각할 시간|폰에서 준비', discussionPrompt[id] || '남은 시간에 상의하세요. 준비되면 폰에서 알려 주세요.')
      : id === 'two-thirds' ? slide('자유 상의', '최대 ' + duration + '|모두 준비하면 시작', '폰에서 준비를 눌러 주세요. 모두 준비되면 바로 시작해요.')
      : slide('자유 상의', '최대 ' + duration + '|모두 준비하면 시작', '첫 판 전 ' + duration + ' 동안 자유롭게 대화해요. 모두 준비되면 바로 시작해요.');
  }
  const last = inGame ? slide('다시 보기', '설명 닫기', '설명을 닫으면 게임으로 돌아가요.')
    : rules?.talkUntil ? slide('자유 상의', '상의 중|폰에서 준비', discussionPrompt[id] || '남은 시간 동안 상의하세요. 준비되면 폰에서 알려 주세요.')
    : talkMs ? slide('자유 상의', '상의 ' + duration + '|폰에서 준비', '첫 판 전 ' + duration + ' 동안 상의하세요. 준비되면 폰에서 알려 주세요.')
    : slide('시작 준비', '참가자만|준비됐어요', '이번 경기 참가자는 폰에서 준비됐어요를 눌러 주세요.');
  if (id === 'trust-pairs') { last.demo = count - 1; delete last.graphic; }
  return last;
}

// 예시의 자막이 곧 대본이다. 휴대폰의 규칙 목록을 또 읽지 않는다.
export function guideFrames(meta, n, cfg, captions, rules, inGame = false) {
  const { goal } = lesson(meta, n, cfg);
  const id = meta.id;
  const frames = [{ ...slide('게임 목표', meta.name, goal), intro: true, line: meta.name + '. ' + goal }];
  if (id === 'heavy13' && cfg.role === 'revival') frames.push(slide('내기', '0 ~ 6|색 칩 하나|7라운드', '숫자 한 장과 색 칩 하나를 몰래 내요. 일곱 라운드 동안 보충 없이 써요.'));
  else if (id === 'heavy13') frames.push(slide('내기', '0 ~ 6|색 칩 하나|7라운드 뒤 보충', '숫자 한 장과 색 칩 하나를 몰래 내요. 일곱 라운드 뒤 다시 받아요.'));
  if (id === 'time-auction') frames.push(slide('입찰 방법', '예고 중에 누르기|신호 뒤에 떼기', '예고가 끝날 때까지 버튼을 누르고 있어야 경매에 참여해요.'));
  if (id === 'russian-roulette') frames.push(slide('내 차례', '조사|회전|적립', '각자 16크레딧으로 시작해요. 내 차례에 세 가지 중 하나를 고르세요.'));
  if (id === 'price-market') frames.push(slide('내 선택', '시장 한 곳|가격 1~12', '시장과 가격을 몰래 정하세요. 같은 가격은 두 번까지 쓸 수 있어요.'));
  const labels = id === 'two-thirds' ? ['숫자 확정', '시간 초과', '미제출 벌점', '함께 공개', '평균', '기준점', '내 벌점', '다른 사람', '내 합계', '최종 순위', '대화와 제출', '마감 알림'] : [];
  captions.forEach(([text, sec], demo) => {
    frames.push({ title: labels[demo] || '플레이 예시', demo, sec, text, line: text,
      exception: id === 'two-thirds' && (demo === 1 || demo === 2) });
  });
  // 한 판의 원인과 결과를 먼저 잇고, 시간 초과와 금지 사항은 그 뒤에 설명한다.
  const caution = (...args) => frames.push({ ...slide(...args), exception: true });
  // C-1222-124500: 입력을 놓쳤을 때의 기존 판정만 알려 준다. 공개·정산 시계와는 구별한다.
  if (['twelve-janggi', 'monorail', 'nine-mens-morris', 'laser-janggi'].includes(id)) {
    const time = id === 'laser-janggi' ? '60초' : '90초';
    caution('한 차례', time + ' 초과|패배', '한 차례에 ' + time + '를 넘기면 그 판을 져요.');
  }
  if (id === 'monorail') caution('증명 시간', '증명 실패|선언한 쪽 승리', '증명 시간 안에 못 이으면 선언한 쪽이 이겨요.');
  if (id === 'square-count') caution('시간이 끝나면', '정답 없음|점수 없음', '시간 안에 정답이 없으면 점수 없이 다음 문제로 넘어가요.');
  if (id === 'heavy13') caution('시간이 끝나면', '앱이 대신 선택|대신 놓기', '시간 안에 내거나 놓지 못하면 앱이 대신 내고 놓아요.');
  if (id === 'black-white') caution('시간이 끝나면', '첫 선 추첨|남은 가장 작은 숫자', '첫 선을 못 정하면 추첨하고, 못 내면 앱이 남은 가장 작은 숫자를 내요.');
  if (id === 'black-white-2') caution('시간이 끝나면', '첫 선 추첨|앱이 0을 냄', '첫 선을 못 정하면 추첨하고, 못 내면 앱이 0을 내요.');
  if (id === 'gyeol-hap') caution('시간이 끝나면', '안 외치면 넘어감|번호 못 대면 −1점', '안 외치면 넘어가고, 번호를 못 대면 1점을 잃어요.');
  if (id === 'hexagon') caution('버저를 누른 뒤', '못 고르면 −1점|동점 뒤 마지막 판은 패배', '버저를 누르고 못 고르면 1점을 잃어요. 동점 뒤 마지막 판에서는 바로 져요.');
  if (id === 'formula-signal') caution('시간이 끝나면', '비밀식: 자동 선택|추측: 색 힌트 없음', '비밀식은 앱이 정하고, 못 낸 추측은 색 힌트가 없어요.');
  if (id === 'time-auction') caution('시간을 다 쓰면', '남은 시간 0|내 입찰 끝', '내 시간을 다 쓰면 내 입찰이 끝나요.');
  if (id === 'russian-roulette') caution('시간이 끝나면', '1·2번 공개 조사|1크레딧', '시간 안에 못 고르면 앱이 1크레딧으로 1번과 2번을 공개 조사해요.');
  if (id === 'piggy-bank') caution('시간이 끝나면', '검정 1개 자동|답 못 함: −1점', '못 넣으면 다음 사람에게 검정 1개, 답 못 하면 −1점, 의심·도전은 건너뛰어요.');
  if (['wall-baduk', 'wall-baduk-2'].includes(id)) caution('시간이 끝나면', '앱이 대신 놓고 이동', '시간 안에 놓거나 움직이지 못하면 앱이 대신 둬요.');
  if (id === 'gradation') caution('시간이 끝나면', '자동 배치|왼쪽 첫 남은 통', '배치를 못 하면 앱이 정하고, 못 내면 남은 맨 왼쪽 통이 나가요.');
  if (id === 'indian-poker') caution('시간이 끝나면', '베팅 포기', '시간 안에 베팅하지 않으면 포기예요.');
  if (id === 'double-sided-poker') caution('시간이 끝나면', '베팅: 포기|양면 답: 공개', '베팅 시간이 끝나면 포기, 양면에 답하지 못하면 공개해요.');
  if (id === 'color-link') caution('시간이 끝나면', '3분 넘으면 상대 +1점|증명 시간이 끝나면 선언자 +1점', '3분 안에 못 두면 상대가 1점을 얻어요. 증명 시간을 넘기면 선언한 사람이 1점을 얻어요.');
  if (id === 'card-janggi') caution('시간이 끝나면', '앱이 순서 정함|내 수는 상대가 고름|상대도 안 고르면 앱이 고름', '순서를 못 짜면 앱이 정해요. 수를 못 두면 상대가, 상대도 안 두면 앱이 골라요.');
  if (id === 'point-omok') caution('시간이 끝나면', '앱이 세 점 고름|안 걸면 1 · 1 · 1', '세 점을 못 고르면 앱이 고르고, 안 걸면 각 점에 1씩 걸려요.');
  if (id === 'hit-stay') caution('시간이 끝나면', '첫 카드 공개|베팅 포기|받기 멈춤', '카드를 못 고르면 첫 카드 공개, 베팅은 포기, 카드 받기는 멈춤이에요.');
  if (id === 'formula-tower') caution('시간이 끝나면', '안 부르면 0점|못 마치면 실패', '아무도 안 부르면 0점이에요. 보여 주다가 시간 안에 못 마치면 실패예요.');
  if (id === 'lone-number') caution('동점 다시 고르기', '안 내면|겹친 사람보다 뒤', '동점끼리 다시 고를 때 안 내면 겹친 사람보다 뒤예요.');
  if (id === 'price-market') caution('시간이 끝나면', '확정 안 함|매출 0', '시간 안에 확정하지 않으면 매출은 0, 가격 횟수는 그대로예요.');
  if (id === 'bluff-relay') {
    caution('첫 전달', '시간 초과|벌점 3점', '처음 보낼 때 시간을 넘기면 벌점 3점이에요.');
    caution('받은 뒤', '시간 초과|표식과 벌점 1점', '받은 뒤 시간을 넘기면 표식을 떠안고 벌점 1점을 더 받아요.');
  }
  if (id === 'split-steal') caution('시간이 끝나면', '자동 선택|나눠 갖기', '확정하지 않으면 나눠 갖기를 고른 것으로 봐요.');
  if (id === 'doubt-bet') caution('시간이 끝나면', '선언 못 하면 −2점|베팅 안 하면 −2점', '선언을 못 하면 앱이 대신 정하고 2점을 잃어요. 베팅을 확정하지 않아도 2점을 잃어요.');
  if (id === 'sniper-holdem') {
    caution('베팅 시간', '45초 초과|포기', '베팅할 때 45초를 넘기면 포기한 걸로 봐요.');
    caution('저격 시간', '30초 초과|지나감', '저격할 때 30초를 넘기면 다음 사람에게 넘어가요.');
    caution('남은 칩 나누기', '시간 초과|앱이 고르게 나눔', '시간 안에 못 나누면 칩이 적은 사람부터 고르게 나눠요.');
  }
  if (id === 'gradation' && n === 3) frames.push(slide('세 명일 때', '승자와 쉰 사람|다음 대국', '이긴 사람이 쉬던 사람과 겨뤄요. 연달아 이기면 결승에 가요.'));
  if (id === 'heavy13' && cfg.role === 'revival') frames.push(slide('일곱 라운드 뒤', '벌점이 적은 순|1위 부활', '일곱 라운드가 끝나면 벌점이 적은 순서로 순위를 정해요.'));
  else if (id === 'heavy13' && cfg.role === 'main') frames.push(slide('열네 라운드 뒤', '벌점이 적은 순', '열네 라운드가 끝나면 벌점이 적은 순서로 순위를 정해요.'));
  else if (id === 'heavy13') frames.push(slide('열네 라운드 뒤', '벌점이 많은 순|탈락 ' + (n === 7 ? '2명' : '1명'), '열네 라운드 뒤 벌점이 많은 ' + (n === 7 ? '두 명' : '한 명') + '이 탈락해요.'));
  if (bans[id]) caution('이건 안 돼요', ...bans[id]);
  if (id === 'two-thirds' && !inGame && (rules?.talkMs || rules?.talkUntil)) {
    frames.push(slide('작전 준비', '혼자 판단하기 | 함께 의논하기 | 상대의 예상 흔들기',
      (rules.talkUntil ? '남은 시간에 대화해요.' : '첫 판 전에는 최대 ' + (rules.talkMs / 60000) + '분 동안 자유롭게 대화해요.') +
      ' 혼자 판단할까요? 함께 의논할까요? 아니면 다른 사람을 헷갈리게 해 볼까요?'));
  }
  frames.push(guideEnd(id, captions.length, rules, inGame));
  return frames;
}

const order = ['첫', '두', '세', '네', '다섯'];
export function voiceLines({ line, intro, graphic, text }) {
  // 제목은 독립적으로 읽어 게임 이름과 첫 문장 사이에 쉴 틈을 둔다.
  if (intro) return [graphic.replace(/ II$/, ' 투'), ...voiceLines({ line: text })];
  // 점수는 한국어로 읽고 소수점과 참가자 번호를 구분한다.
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
