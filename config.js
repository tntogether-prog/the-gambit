// 설정 모음. 숫자를 바꾸고 싶으면 여기만 고치면 된다.

export const CONFIG = {
  // Firebase 콘솔에서 웹 앱을 등록하면 나오는 설정값(firebaseConfig)을 그대로 붙여 넣는다.
  // 아래 값은 2026-12-05에 받은 YSplayground 프로젝트(웹 앱 이름 console)의 설정값이다. 손으로 고치지 않는다.
  firebase: {
    apiKey: 'AIzaSyA2bb2fJC_yGC_rJHAXTjsMIj8eBfEBPRY',
    authDomain: 'ysplayground.firebaseapp.com',
    databaseURL: 'https://ysplayground-default-rtdb.asia-southeast1.firebasedatabase.app',
    projectId: 'ysplayground',
    storageBucket: 'ysplayground.firebasestorage.app',
    messagingSenderId: '951830613096',
    appId: '1:951830613096:web:645945acb0d822ba4bffdd',
  },

  // 'auto': 위 설정값이 있으면 Firebase, 없으면 로컬 시험 서버. 'firebase' 또는 'relay'로 고정할 수도 있다.
  // 로컬 시험 서버(server/relay.js)로 연 페이지는 이 값과 상관없이 항상 시험 서버에 연결한다.
  transport: 'auto',

  // 방. keepMs: 공용 화면이 마지막으로 켜져 있던 때부터 이만큼 지난 방은 관리자 화면을 열 때 저절로 지운다(7일. 12월 13일 YS가 24시간에서 늘림. 0이면 저절로 지우지 않고 목록에서 손으로만).
  // 공용 화면이 켜져 있는 방은 시간이 지나도 지우지 않는다. beatMs: 공용 화면이 "아직 쓰는 중"을 방에 적는 간격(5분).
  // 방 목록은 관리자 화면을 켤 때와 "새로 고침"을 누를 때만 읽는다(12월 14일 YS. 열어 둔 동안 10분마다 읽던 sweepMs는 뺐다, 질문 47-차).
  // liveMs: 공용 화면이 이만큼 안에 "아직 쓰는 중"을 적었으면 그 방은 켜져 있는 것으로 본다(5분 간격의 두 배 + 2분 여유. 창을 닫으면 길어야 12분 뒤 꺼짐으로 바뀐다).
  room: { codeLen: 5, keepMs: 604800000, beatMs: 300000, liveMs: 720000 },

  // 잠금: 공용 화면은 관리자 화면(admin.html)에서 만든 일회용 코드로 허락받은 기기에서만 열린다.
  // codeLen(일회용 코드 글자 수)은 방 코드(room.codeLen)와 달라야 한다. 첫 화면의 코드 칸이 글자 수로 둘을 가른다.
  // codeMs(코드를 쓸 수 있는 시간 10분)는 15분을 넘길 수 없고, grantMs(허락 기간 24시간)는 서버 규칙에도 적혀 있다.
  // 바꾸려면 rules/database.rules.json의 900000, 86400000과 core/policy.js의 CODE_MAX_MS, GRANT_MS도 함께 바꾸고 규칙을 다시 게시한다.
  // codeGraceMs: 관리자 화면이 끝난 코드를 지우기 전에 기다리는 시간 30분. 끝나기 직전에 코드를 차지한 기기가 허락 기록을 쓰기 전에 끊겼다가 다시 와도
  // 같은 코드로 마저 받을 수 있게 넉넉히 둔다(검수 B4, 재검수 B4-2: 2분이면 그사이 정리가 먼저 돌아 이어받지 못했다). 끝난 코드는 새로 차지할 수 없으므로 남아 있어도 해가 없다.
  lock: { codeLen: 6, codeMs: 600000, grantMs: 86400000, warnMs: 21600000, codeGraceMs: 1800000 },   // warnMs: 공용 화면 사용 기간이 이만큼(6시간) 남으면 위쪽 띠와 대기실에 알린다(12월 14일 YS. 전날 코드를 넣은 노트북으로 다음 날 모임을 시작하지 않게)

  engine: {
    confirmMs: 300,          // 순서가 승패를 가르는 입력과 마감을 확정하기 전에 기다리는 시간
    confirmMaxMs: 1500,      // 공용 화면의 인터넷이 느린 날 위 시간을 늘릴 수 있는 한도. 입력이 닿는 데 걸린 시간 + 0.15초만큼 기다린다(QUESTIONS 45-저-2)
    reconnectGraceMs: 1000,  // 공용 화면이 다시 연결된 뒤 밀린 입력을 받기 위해 기다리는 시간
    takeoverMs: 600,         // 같은 방을 다른 창에서 열었을 때 이전 창이 물러나기를 기다리는 시간
    nameMax: 8,              // 닉네임 길이
    ackKeep: 6,
    awayMs: 20000,           // 게임 도중 폰 연결이 이만큼 끊겨 있으면 "자리 비움"으로 보고 그 사람을 기다리지 않는다(네모 세기. 다시 붙으면 바로 풀린다)
  },

  // 하루 화폐 "갬빗"(가넷·피스 자리, YS 12-14). 탈락 기록을 켤 때 모두 start개로 시작한다. 자세한 규칙은 core/gambit.js 맨 위.
  // first: 메인 매치 단독 1등, top: 상위 3분의 1. notice: 갬빗을 쓰면 공용 화면에 5초 동안 소리 없이 "○○ 님이 갬빗을 썼습니다".
  // semiRate: 준결승에서 갬빗 1개를 칩 몇 개로 바꾸는지(데블스 플랜 시즌 3처럼 1개 = 1칩).
  // items: 메인 매치로 할 때 게임마다 갬빗을 쓰는 곳과 값. notice: false면 그 게임에서는 쓴 사람을 알리지 않는다. 빼려면 그 줄을 null로.
  //   네모 세기 예비 답 2개, 협력과 배신 "짝이 최근 세 번 가운데 두 번 이상 협력했나" 1개, 시간 경매 "내 남은 시간이 절반 이상인가" 2개(YS 12-14 18:11)
  gambit: {
    on: true, start: 1, first: 2, top: 1, notice: true, noticeMs: 5000, semiRate: 1,
    items: {
      'square-count': { price: 2, notice: true },
      'trust-pairs': { price: 1, notice: true },
      'time-auction': { price: 2, notice: true },
    },
  },

  games: {
    // 네모 세기: 문제당 5분, 기회는 문제마다 한 번(attempts: 1), 정답 2회 통과, 문제 30개(mainCount: 30).
    // 문제 사이 18초(gapMs: 풀이 15초 + 3, 2, 1 카운트다운 3초). 통과하지 않은 사람이 모두 폰에서 "준비 완료"를 누르면 15초를 기다리지 않고 바로 3, 2, 1로 넘어간다.
    // attempts: 0으로 바꾸면 예전처럼 횟수 제한 없이 틀릴 때마다 lockMs(30초) 동안 잠근다.
    // 3×3, 4×4 판으로 몸을 푼 뒤에는 "구조가 있는 판"이 돌아가며 나온다(games/square-count.gen.js). 몸풀기 길이는 인원에 맞춰 자동으로 정한다.
    // 고정하려면 ramp: [3, 6](3×3의 끝 번호, 4×4의 끝 번호), kinds: ['ones', 'sparse', 'neg', 'blobs', 'same'](나오는 순서, 빼고 싶은 유형은 지운다)를 넣는다.
    'square-count': { qMs: 300000, attempts: 1, lockMs: 30000, need: 2, mainCount: 30, gapMs: 18000, countMs: 3000 },
    heavy13: { subMs: 180000, placeMs: 30000 },                             // 제출 3분, 놓는 차례 30초(지나면 보류 없이 바로 놓인다)
    'black-white': { turnMs: 30000, chooseMs: 30000 },                                        // 타일 선택 30초, 첫 선 지정 30초(지나면 추첨)
    'gyeol-hap': { turnMs: 10000, nameMs: 5000, boardMs: 300000, passLimit: 6, gapMs: 6000 },
    'twelve-janggi': { turnMs: 90000 },                                      // 한 수 90초
    'black-white-2': { turnMs: 30000, chooseMs: 30000 },                                      // 수 내기 30초(지나면 0), 첫 선 지정 30초(지나면 추첨)
    'formula-signal': { secretMs: 300000, guessMs: 300000 },                                   // 비밀식 정하기 5분, 추측 한 차례 5분
    'time-auction': { readyMs: 5000, gapMs: 6000 },                                            // 경매 예고 5초, 경매 사이에 결과를 보여 주는 시간 6초(각자 300초(매뉴얼 600초, YS 12-14), 19번은 규칙 파일에 있다. 바꾸려면 budgetMs: 300000)
    'russian-roulette': { turnMs: 45000, showMs: 6000 },                                       // 한 차례 45초(지나면 칸 1·2 공개 조사), 행동 뒤 결과를 보여 주는 시간 6초
    'piggy-bank': { putMs: 45000, showMs: 8000, guessMs: 90000 },                              // 넣고 보내기 45초(지나면 검정 1개를 다음 자리로), 연 컵과 리셋 결과를 보여 주는 시간 8초, 리셋 도전 90초
    'wall-baduk': { turnMs: 90000, placeMs: 90000, showMs: 15000 },                             // 한 수 90초(지나면 정해진 순서의 첫 수), 말 놓기 90초(지나면 첫 빈칸), 3인전 결과를 보여 주고 재대결로 넘어가는 시간 15초
    'wall-baduk-2': { turnMs: 90000, placeMs: 90000, showMs: 15000 },                           // 벽바둑 II(사각·원형 말). 시간은 벽바둑과 같다
    gradation: { placeMs: 300000, pickMs: 30000, showMs: 6000, betweenMs: 12000 },              // 배치 5분(지나면 0·1·2·3·4·5·6), 통 내기 30초(지나면 가장 왼쪽 통), 공개한 숫자를 보여 주는 시간 6초, 대국 결과를 보여 주고 다음 대국으로 넘어가는 시간 12초
    'indian-poker': { betMs: 60000, showMs: 8000 },                                            // 한 번 고르는 시간 60초(지나면 포기. 매뉴얼에 없어 정한 값), 판 결과를 보여 주는 시간 8초(칩 20개씩, 기본금 1개, 10을 들고 포기하면 10개, 60판 한도는 규칙 파일에 있다)
    'nine-mens-morris': { turnMs: 90000, showMs: 12000 },                                      // 한 수 90초(지나면 그 판을 짐), 판 결과를 보여 주는 시간 12초(말 아홉 개씩, 두 판 선취, 세 말 교착 각자 10수, 포획 없이 120수는 규칙 파일에 있다)
    'hit-stay': { openMs: 45000, turnMs: 45000, showMs: 10000 },                                // 공개할 한 장을 고르는 시간 45초(지나면 처음 받은 카드. 매뉴얼에 없어 정한 값), 한 차례 45초(매뉴얼: 지나면 베팅은 포기, 카드 받기는 멈춤), 판 결과를 보여 주는 시간 10초(칩 30개씩, 기본금 1개에서 10판마다 +1, 80판 한도는 규칙 파일에 있다)
    'sniper-holdem': { betMs: 45000, snipeMs: 30000, giveMs: 60000, showMs: 12000 },           // 베팅 한 번 45초(지나면 포기), 저격 한 번 30초(지나면 지나감), 남는 칩 나누기 60초(지나면 칩이 적은 사람부터 고르게. 매뉴얼에 없어 정한 값), 판 결과를 보여 주는 시간 12초(칩 60개씩, 기본금 1개, 50판 한도는 규칙 파일에 있다)
    'formula-tower': { bidMs: 300000, underMs: 120000, demoMs: 120000, showMs: 12000 },           // 첫 사람이 부를 때까지 5분(지나면 0점으로 다음 문제), 낮춰 부르기 2분, 보여 주기 2분(지나면 실패), 결과를 보여 주는 시간 12초(7점, 20문제 한도, 블록 12개는 규칙 파일에 있다)
    'laser-janggi': { turnMs: 60000, showMs: 12000 },                                          // 한 수 60초(지나면 짐), 두 왕이 함께 맞은 판을 보여 주고 다시 시작하기까지 12초(한 판 120수 한도, 다시 하기 한 번은 규칙 파일에 있다)
    'double-sided-poker': { betMs: 60000, showMs: 8000 },                                      // 한 번 고르는 시간 60초(지나면 포기, 양면 선언에 답할 때는 공개. 매뉴얼에 없어 정한 값), 판 결과를 보여 주는 시간 8초. 시즌 3 구성(90장·칩 30개)은 season: 3
    monorail: { turnMs: 90000, proofMs: 300000 },                                              // 한 차례 90초(지나면 짐), 불가능 선언 뒤 완성해 보이는 시간 5분(지나면 선언한 사람이 이김). 매뉴얼 모임 규칙의 값
    'point-omok': { pickMs: 60000, bidMs: 60000, showMs: 12000 },                              // 세 점 고르기 60초(넘기면 앱이 좌표 순서로 첫 세 점), 걸기 60초(안 내면 1·1·1). 매뉴얼 모임 규칙의 값. 비긴 경기의 판을 12초 보여 주고 다시 시작
    'card-janggi': { moveMs: 90000, assistMs: 90000, arrangeMs: 180000, showMs: 10000 },       // 한 수 90초(넘기면 상대가 90초 안에 대신 고르고, 상대도 넘기면 앱이 좌표 순서로 첫 수), 순서 짜기 3분. 매뉴얼 값. 판 결과를 10초 보여 주고 다음 판
    'color-link': { turnMs: 180000, proveMs: 300000, chooseMs: 30000, showMs: 12000 },          // 한 차례 3분(넘기면 그 판을 짐), 증명 5분(넘기면 선언한 사람 1점). 매뉴얼 값. 진 사람이 먼저/나중을 고르는 30초(넘기면 진 사람이 먼저), 그린 길을 12초 보여 주고 다음 판
    // 평균의 3분의 2(8~20명): 8판, 판마다 숫자 내기 100초, 공개를 보여 주는 20초(마지막 3초는 3, 2, 1). 모두 확정하면 바로 공개한다.
    // ChatGPT 지시서는 모두 확정해도 80초까지는 기다려 대화할 시간을 지키자고 했다. 그렇게 하려면 minPickMs: 80000 (QUESTIONS.md 50-가).
    'two-thirds': { rounds: 8, pickMs: 100000, showMs: 20000, countMs: 3000, minPickMs: 0 },
    // 혼자 숫자(8~20명): 10판, 판마다 숫자 내기 85초, 공개 20초(마지막 3초는 3, 2, 1). 동점이면 한 번만 다시 고르기(45초, 범위는 동점자 수 × spread, 결과 15초).
    // ChatGPT 지시서는 모두 확정해도 65초까지 기다리자고 했다. 그렇게 하려면 minPickMs: 65000 (QUESTIONS.md 51-가).
    'lone-number': { rounds: 10, pickMs: 85000, showMs: 20000, countMs: 3000, minPickMs: 0, playMs: 45000, playShowMs: 15000, spread: 5 },
    // 협력과 배신(8~20명): 12판, 판마다 짝과 이야기하고 협력·배신 내기 90초, 공개 20초(마지막 3초는 3, 2, 1). 홀수면 판마다 한 명이 쉬고 rest점.
    // ChatGPT 지시서는 모두 확정해도 60초까지 기다리자고 했다. 그렇게 하려면 minPickMs: 60000 (QUESTIONS.md 52-가).
    'trust-pairs': { rounds: 12, pickMs: 90000, showMs: 20000, countMs: 3000, minPickMs: 0, rest: 2 },
    // 나눌까 가질까(부활전, 탈락한 사람 2~3명): 이야기 2명 60초·3명 90초(모두 "다 얘기했어요"를 누르면 바로 넘어감), 몰래 고르기 20초,
    // 시작 전 3초, 모두 고른 뒤 공개까지 3초. 나눠 갖기 몫 5개, 혼자 살아남은 몫 10개(YS 12-14 2명판).
    // trio: 3명판 규칙. 'first' = YS가 정한 안(셋이 나누면 firstShare개씩, 혼자 나만 갖기면 그 사람만 take개, 둘 이상 나만 갖기면 아무도. 2026-12-14 18:11 KST) / 'odd' = 한 명만 다르게 고르면 그 사람만 산다 / 'mine' = 'odd'와 같지만 나눔은 share개. QUESTIONS 56-가
    // firstShare: 3명이 모두 나눌 때 각자 받는 갬빗(YS "보상은 훨씬 작게", 처음 말씀하신 "3개 남짓")
    'split-steal': { talkMs2: 60000, talkMs3: 90000, pickMs: 20000, gapMs: 3000, openMs: 3000, share: 5, take: 10, firstShare: 3, trio: 'first' },
    hexagon: { memoMs: 30000, nameMs: 10000, silenceMs: 90000, boardMs: 300000, gapMs: 6000 },   // 외우기 30초, 버저 뒤 10초, 버저 없이 90초면 닫음, 한 판 최장 5분
  },
};
