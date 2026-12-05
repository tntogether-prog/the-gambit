# 화면 모음 (2026년 12월 5일 밤, 버전 12.05-5. 02·08·09번은 12월 6일 버전 12.06-2, 10번은 12월 6일 버전 12.06-1)

화면이 어떻게 생겼는지 한눈에 보려고 모아 둔 캡처입니다. 실제 크롬으로 자동 시험을 돌리면서 찍었고, 이름은 시험용 닉네임입니다.
화면의 실물은 코드입니다(`ui/style.css`, `ui/host-app.js`, `ui/play-app.js`, `games/*.view.js`). 화면을 고치면 이 캡처는 옛 모습이 되니 다시 찍어 바꿔 주세요.

| 파일 | 내용 |
| --- | --- |
| `01-lobby-check-host.png` | 공용 화면: 대기실, 시작 전 점검(소리·진동, 비밀 채널, 순서) |
| `01-lobby-check-phone.png` | 폰: 대기실, 시작 전 점검 |
| `02-square-count-host.png` | 네모 세기 공용 화면: 게임 고르기, 규칙 안내, 문제 사이의 3, 2, 1(몸풀기 판, 모두 "준비 완료"를 누른 뒤), 결과 |
| `02-square-count-phone.png` | 네모 세기 폰: 문제 사이(모두 "준비 완료"를 누르고 다음 문제로 넘어가는 순간), 다른 폰, 결과 |
| `03-heavy13-host.png` / `-phone.png` | 무거운 13 |
| `04-black-white-host.png` / `-phone.png` | 흑과 백 |
| `05-gyeol-hap-host.png` / `-phone.png` | 결! 합! |
| `06-twelve-janggi-host.png` / `-phone.png` | 십이장기 |
| `07-square-count-kinds-host.png` | 네모 세기의 구조가 있는 판(1 가득, 곱셈, 덩어리, 같은 숫자 묶음) 문제 화면, 참가자 17명 |
| `08-square-count-solution-host.png` | 구조가 있는 판의 정답 공개와 풀이. 위쪽에 "준비 0 / 17"과 "다음 문제까지 18초" |
| `09-square-count-kinds-phone.png` | 구조가 있는 판의 폰 화면과 풀이(풀이 아래에 "준비 완료" 버튼) |
| `10-try-phone.png` | 혼자 풀어 보는 화면(`try.html`): 첫 화면, 문제, 묶음의 마지막 문제와 풀이, 새로고침 뒤 이어서 풀기 |

공용 화면 크기는 01~06이 1024×768, 07~08이 1366×768입니다. 폰은 390×844입니다.

다시 찍는 법

```
SHOTS=찍을폴더 npm run e2e                                  게임 5개의 화면 43장
node tools/shots-square-count.mjs 찍을폴더 1366x768 15 17    네모 세기의 구조가 있는 판과 풀이
SHOTS=찍을폴더 npm run e2e:try                              혼자 풀어 보는 화면
```
