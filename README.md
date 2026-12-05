# 바보 중에 젤 똑똑이 (THE GAMBIT) v2

> **처음 보는 사람(또는 새 대화의 Claude)은 `docs/HANDOFF.md`부터 읽으세요.** 지금까지의 결정, 일하는 규칙, 현재 상태, 남은 질문이 한곳에 정리되어 있습니다.

> 이 프로젝트는 'Devils Console'이라는 가칭으로 시작했고, 지금은 'THE GAMBIT(더 갬빗)'이라는 정식 이름으로 진행하고 있습니다.

공용 화면 한 대(iPad 등)와 참가자 각자의 폰으로 하는 두뇌 게임 진행 앱입니다. 진행자 없이 앱이 딜러 역할을 합니다.
이 폴더는 통신 뼈대와 게임 5개(네모 세기, 무거운 13, 흑과 백, 결! 합!, 십이장기)를 담고 있습니다.
가칭 시절에 만든 이전 시제품의 코드는 한 줄도 가져오지 않고 새로 썼습니다.

## 바로 돌려 보기 (Firebase 없이)

Node 20 이상이 설치된 컴퓨터에서:

```
node server/relay.js
```

화면에 나오는 주소(`http://192.168.x.x:8080` 같은 것)를 같은 와이파이에 있는 기기에서 엽니다.

1. 공용 화면으로 쓸 기기에서 주소를 열고 "공용 화면 열기"를 누릅니다. 방 코드가 나옵니다.
2. 폰에서 같은 주소를 열어 방 코드를 넣거나, 공용 화면 위쪽에 보이는 `play.html?room=코드` 주소를 엽니다.
3. 공용 화면에서 "시작 전 점검"(폰의 경고음 볼륨과 진동 맞추기, 비밀 번호와 순서 확인)을 하고 "게임 고르기"를 누릅니다.

이 방식은 시험과 비상용입니다. 로그인 확인이 없고, 서버를 끄면 방이 사라지며, `https`가 아니라서 폰의 화면 꺼짐 방지가 동작하지 않습니다.
이 서버로 연 페이지는 `config.js`에 Firebase 설정값이 들어 있어도 항상 시험 서버에 연결합니다.

## 실제 모임용 (Firebase)

`docs/FIREBASE_SETUP.md`를 따라 Firebase 프로젝트를 만들고 `config.js`에 설정값을 붙여 넣은 뒤, 이 폴더를 `https` 주소로 올리면 됩니다.
`config.js`에 설정값이 있으면 자동으로 Firebase에 연결합니다. 지금 `config.js`에는 YSplayground 프로젝트의 설정값이 들어 있습니다.

올린 뒤에는 먼저 `올린주소/check.html`(연결 점검)을 열어 "점검 시작"을 누릅니다. 로그인, 읽기·쓰기, 보안 규칙, 끊김 감지를 실제 서버에서 차례로 확인하고, 점검용 방은 끝나면 지웁니다.

## 혼자 시험하기 (연습 상대)

공용 화면 대기실 아래의 "연습 상대 (혼자 시험용)"을 누르거나 `bots.html?room=방코드`를 새 창에서 엽니다. 몇 명을 들여보낼지와 빠르기를 고르면, 그 창이 폰 여러 대처럼 방에 들어가 준비 표시를 하고 게임을 합니다.

- 최대 19명. 빠르기는 느리게, 보통, 빠르게, 아주 빠르게(시험용).
- 창을 닫지 말고 따로 띄워 둡니다. 다른 창에 완전히 가려지거나 최소화되면 브라우저가 그 창을 느리게 돌릴 수 있습니다.
- "모두 내보내기"는 대기실 화면일 때 명단에서 빼 줍니다.
- 네모 세기에서는 정답을 알고 판 크기에 맞춰 기다렸다가 내고(일부러 틀리기도 합니다), 나머지 게임에서는 규칙에 맞는 수를 거의 무작위로 둡니다. 진행 확인용입니다.

## 네모 세기 문제를 혼자 풀어 보기

`올린주소/try.html`(로컬 시험 서버에서는 `http://주소/try.html`)을 열면 게임에 나오는 것과 같은 방식으로 만든 문제를 유형과 단계별로 풀어 볼 수 있습니다. 걸린 시간을 재고, 풀이를 보여 주고, 기록을 글로 복사할 수 있습니다. 방이나 점수와는 연결되지 않습니다. 난이도를 가늠하려고 만든 화면이고, 첫 화면에는 링크를 두지 않았습니다.

## 폴더 구조

```
index.html  host.html  play.html     첫 화면, 공용 화면, 참가자 폰
check.html                           연결 점검 (올린 뒤 실제 서버에서 로그인·규칙·끊김 감지를 확인)
bots.html                            연습 상대 (혼자 시험할 때 폰 여러 대 역할)
try.html                             네모 세기 문제를 혼자 풀어 보는 화면 (게임과 연결되지 않음)
config.js                            Firebase 설정값과 게임 숫자(제한시간 등)
core/
  engine.js                          호스트 엔진: 입력을 서버 시각 순서로 처리하는 유일한 판정자
  client.js                          참가자 폰 쪽 연결
  room.js  registry.js  util.js  rng.js
  bots.js  practice-bot.js           가상 참가자의 판단과, 사람과 비슷한 속도로 누르는 연습 상대
  transport.js                       전송 계층 고르기
  transport-firebase.js              Firebase 실시간 DB (실제 모임용)
  transport-relay.js                 로컬 시험 서버용
  transport-memory.js  hub-memory.js  policy.js  sim.js    자동 테스트용 메모리 서버와 가상 시계
games/
  이름.logic.js                      게임 규칙 (화면·통신과 무관, 브라우저 없이 실행됨)
  이름.view.js                       게임 화면 (규칙이 추려 준 정보만으로 그림)
  이름.boards.js                     문제판 (매뉴얼 부록에서 그대로 옮김)
  square-count.gen.js                네모 세기 문제 생성기 (유형별 판 크기와 정답 개수 범위 표 LEVELS가 위쪽에 있음. 풀이도 여기에서 만든다)
ui/                                  공용 화면, 폰 화면, 스타일
rules/database.rules.json            Firebase에 올릴 보안 규칙
server/relay.js                      로컬 시험 서버
vendor/firebase/                     Firebase SDK 묶음 파일 (13.4.0)
tests/                               자동 테스트 (규칙, 엔진, 실사용 시나리오, 보안 규칙)
tests-e2e/                           실제 브라우저 시험
tools/                               개발할 때 쓰는 확인 도구 (방송 판 검산, 문제 생성 통계, 시뮬레이션, 화면 캡처). tools/README.md 참고
docs/                                인수인계 문서(HANDOFF.md), 완료 보고서, 질문 목록, 실제 폰 점검표, Firebase 준비 안내, 프로젝트 지침 문구
docs/screens/                        화면 캡처 모음(게임 5개의 공용 화면과 폰 화면)
```

## 테스트

```
npm test            빠른 확인 (약 20초)
npm run test:full   전체 판 수로 실행 (몇 분)
npm install && npm run e2e     실제 크롬으로 화면을 눌러 가며 시험 (크롬 필요, CHROME=경로 로 지정 가능)
npm run e2e:check   연결 점검 화면을 로컬 시험 서버에서 실제 크롬으로 확인
npm run e2e:bots    연습 상대 9명만으로 게임 5개가 끝까지 진행되는지 실제 크롬으로 확인
npm run e2e:alerts  시작 전 점검의 소리·진동 점검, 마감 5초 전 경고(깜빡임·진동·경고음), 음성 안내 호출, 시간 초과 추첨을 실제 크롬으로 확인
npm run e2e:try     혼자 풀어 보는 화면(try.html)에서 유형·단계를 모두 돌며 오답, 정답, 풀이 보기, 기록을 확인
```

`npm test`는 추가 설치 없이 돌아갑니다. 다만 `rules/database.rules.json`을 판정하는 테스트는 `npm install`로 평가기(targaryen)를 설치해야 실행되고, 없으면 건너뜁니다.

## 게임을 추가하려면

`games/이름.logic.js`에 아래 함수를 만들고 `core/registry.js`와 `ui/views.js`에 한 줄씩 등록합니다. 통신 코드는 건드리지 않습니다.

| 함수 | 역할 |
| --- | --- |
| `meta` | 이름, 인원, 요약, 규칙 안내문, 순서 판정 필요 여부(`needsOrder`) |
| `createState({ players, config, seed, now })` | 시작 상태. 무작위는 씨앗으로만 |
| `applyAction(state, playerId, action, ctx)` | 입력 하나 적용. 엔진이 넘긴 복사본만 고치고 `{ ok }` 또는 `{ ok: false, error }`를 돌려줌 |
| `timers(state)` / `onTimer(state, id, ctx)` | 걸려 있는 마감 목록과 마감 처리 |
| `shiftTime(state, ms)` | 일시정지한 만큼 모든 시각을 뒤로 미룸 |
| `publicView(state)` / `playerView(state, playerId)` | 모두에게 보일 정보와 한 사람에게만 보일 정보 |
| `isOver(state)` / `getResult(state)` | 종료 여부와 결과(순위, 탈락자, 보상) |

화면 파일(`이름.view.js`)은 `publicHtml`, `phoneHtml`, `localKey`, `reduceLocal`을 내보냅니다. 규칙 안내 화면에 예시를 붙이려면 `rulesHtml`도 내보냅니다(네모 세기 참고). 기존 다섯 개를 참고하면 됩니다.
공용 화면이 소리 내어 읽을 안내는 `announce(v)`가 `{ key, text }`를 돌려주면 됩니다(key가 바뀔 때 한 번 읽습니다. 흑과 백, 네모 세기 참고).
제한시간이 있는 내 차례에는 폰 화면에 `urgent(마감 시각)`을 넣습니다(`ui/dom.js`). 마감 5초 전부터 화면이 붉게 깜빡이고 경고음(`ui/sound.js`)과 진동이 울립니다. 다섯 게임 모두 넣어 두었습니다.
공용 화면의 "대신 진행" 버튼이 지금 하는 일을 다르게 보여 주려면 `forceInfo(v)`가 `{ label, confirm }`을 돌려주면 됩니다(네모 세기의 "이 문제 넘기기" 참고).
연습 상대가 새 게임을 하게 하려면 `core/bots.js`에 판단을, `core/practice-bot.js`의 `PLANS`에 누르는 때를 한 항목씩 더합니다.
