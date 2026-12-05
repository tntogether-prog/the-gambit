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

  room: { codeLen: 5 },

  engine: {
    confirmMs: 300,          // 순서가 승패를 가르는 입력과 마감을 확정하기 전에 기다리는 시간
    reconnectGraceMs: 1000,  // 공용 화면이 다시 연결된 뒤 밀린 입력을 받기 위해 기다리는 시간
    takeoverMs: 600,         // 같은 방을 다른 창에서 열었을 때 이전 창이 물러나기를 기다리는 시간
    nameMax: 8,              // 닉네임 길이
    ackKeep: 6,
  },

  games: {
    // 네모 세기: 문제당 5분, 오답 잠금 30초, 정답 2회 통과. 문제 사이 7초(결과 4초 + 3, 2, 1 카운트다운 3초).
    // 판 크기 단계와 큰 판 주기는 인원에 맞춰 자동으로 정한다(games/square-count.gen.js의 planFor와 위쪽 표).
    // 고정하려면 bigEvery: 6(큰 판 주기, 0이면 큰 판 없음), ramp: [3, 8, 13](단계가 끝나는 문제 번호), bigStyle: 'rect'(네모난 큰 판)를 넣는다.
    'square-count': { qMs: 300000, lockMs: 30000, need: 2, gapMs: 7000, countMs: 3000 },
    heavy13: { subMs: 180000 },                                              // 제출 3분
    'black-white': { turnMs: 30000, chooseMs: 30000 },                                        // 타일 선택 30초, 첫 선 지정 30초(지나면 추첨)
    'gyeol-hap': { turnMs: 10000, nameMs: 5000, boardMs: 300000, passLimit: 6, gapMs: 6000 },
    'twelve-janggi': { turnMs: 90000 },                                      // 한 수 90초
  },
};
