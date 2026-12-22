# 32종 설명의 시간 초과 안내 대조 (C-1222-124500 부탁 3)

기준 main `0f68f76b0079df75d209aebf5878fe68092bb3a9` · G-1222-144841 · 2026-12-22 KST

YS의 결정에 따라 공용 화면 설명·음성에서 실제 선택 마감의 결과를 한마디 안내한다. 아래는 각 `games/<id>.logic.js`의 `onTimer`와 그 호출 대상, 기존 `ui/lesson.js` 및 각 게임 시연 자막을 대조한 결과다. 공개·정산·예고를 위한 단순 자동 전환, 접속 대기 정책, 승패 판정·입력 시간 자체는 변경하지 않는다. 예시는 기존 공개용 가상 자료만 쓴다.

| 종목 ID | 마감 판정(기존 코드) | 이번 설명 |
| --- | --- | --- |
| square-count | closeQuestion: 정답 없음, 무득점으로 문제 종료 | 추가 |
| heavy13 | autoPair, autoPlace: 앱이 제출·놓기 | 추가 |
| black-white | lotFirst, play: 첫 선 추첨·남은 최소 숫자 | 추가 |
| gyeol-hap | nextTurn: 호출 안 함 패스, 번호 미입력 −1 | 추가 |
| twelve-janggi | finish: 차례 90초 초과 해당 판 패배 | 유지 |
| hexagon | settle: 버저 후 입력 못 하면 −1, 동점 단판은 패배; 90초 침묵이면 판 종료 | 입력 마감 추가, 침묵 자막 유지 |
| black-white-2 | lotFirst, play: 첫 선 추첨·0 제출 | 추가 |
| formula-signal | closePhase, giveSpares: 비밀식 자동, 미제출 추측 힌트 없음 | 추가 |
| time-auction | startRun, closeAuction: 경매에 미참가; 내 잔여 시간 내로 계산 | 기존 신호 자막 유지, 잔여 시간 안내 추가 |
| russian-roulette | doPublic: 1크레딧, 1·2번 공개 조사 | 추가 |
| piggy-bank | autoPut, openCup, settle, closeGuess: 검정 1개를 다음 자리로, 답 미입력 −1, 의심·도전 생략 | 추가 |
| wall-baduk | autoPlace, autoMove: 앱이 대신 놓고 이동 | 추가 |
| gradation | closePlacement, autoPick: 기본 배치, 가장 왼쪽 남은 통 | 추가 |
| indian-poker | fold: 포기 | 추가 |
| nine-mens-morris | endGame: 차례 90초 초과 해당 판 패배 | 유지 |
| hit-stay | closeOpen, betAct, hitAct: 첫 카드 공개, 포기, 멈춤 | 기존 장면 보완 |
| sniper-holdem | doFold, doPass, evenGift: 포기·저격 지나감·칩 적은 사람부터 균등 배분 | 앞 두 장면 유지, 분배 추가 |
| formula-tower | endProblem, startDemo: 무입찰 0점, 최저 횟수 시연 시작, 시연 미완료 실패 | 추가 |
| wall-baduk-2 | autoPlace, autoMove: 앱이 대신 놓고 이동 | 추가 |
| laser-janggi | finish: 차례 60초 초과 해당 판 패배 | 유지 |
| double-sided-poker | fold, openDouble: 포기, 양면에 답하지 않으면 공개 | 추가 |
| monorail | finish: 차례 90초 초과 해당 판 패배, 증명 마감 실패이면 선언자가 승리 | 증명 마감 추가 |
| point-omok | timeUp: 세 점 자동 선택, 미베팅 각 1씩 | 기존 장면 보완 |
| card-janggi | timeUp: 자동 순서, 내 수는 상대 선택, 상대도 안 하면 앱 선택 | 기존 장면 보완 |
| color-link | timeUp: 차례 3분 초과 상대 +1, 증명 5분 초과 선언자 +1, 선 미선택은 패자부터 | 기존 장면 보완 |
| two-thirds | closeRound: 평균 제외, 벌점 101 | 기존 미제출 예시 유지 |
| lone-number | closeRound, closePlayoff: 일반 0점, 다시 고르기 미제출은 겹친 사람보다 뒤 | 일반 자막 유지, 동점 재선택 추가 |
| trust-pairs | closeRound: 제출 없이 0, 낸 짝 2점 | 유지 |
| price-market | advance: 매출 0, 가격 사용 횟수 유지 | 기존 장면 보완 |
| doubt-bet | advance, settle: 선언 자동 및 선언자 −2, 미베팅 −2 | #252 검수 후 두 벌점 모두 보완 |
| bluff-relay | expire: 처음 전달 시 벌점 3, 받은 뒤 표식과 벌점 1 | 유지 |
| split-steal | closePick: 나눠 갖기 | 유지 |

합계 32종 중 25종 문구 보완, 7종 기존 유지. 평균의 3분의 2는 기존 시연 흐름(미제출 예시를 초반에 설명)을 보존했다. 새 예외 장면은 본 예시 뒤에 붙였다. 일반 시간 상한(45·60초, 복잡 종목 75초, 평균의 3분의 2 100초)은 완화하지 않았다. 새 시험은 32종 모두의 예상 판정 문구와 화면 역할/지원 최소·최대 인원에서의 누락 여부를 확인한다. 기존 전체 조합 및 영상 흐름 시험도 유지한다.

이전 규칙·판정 시험과 안내 문구가 일치한다는 확인이지 새 승패·경제·공개 규칙 승인 또는 실제 음성·개별 휴대폰 체험이 아니다. 복잡한 예외 전체를 설명에서 읽는 것이 아니라 선택을 놓친 결과를 먼저 알리는 범위다.

## #252 검수 후 고침 (12.22-9)

의심 베팅의 선언 미응답도 정산할 때 −2점임을 보완했다. 컬러 링크의 선 선택 기본값 및 수식의 탑의 낮추기 단계 종료는 벌칙이 아니라 진행 순서이므로 예외 장면에서 빼되 위 실제 코드 판정 기록에는 남긴다. 헥사곤·결! 합!·컬러 링크·수식의 탑은 읽는 문장을 자연스럽게 고쳤다. 45초 시험 상한은 결! 합!과 컬러 링크 두 종목만 47초로 조정(모든 지원 인원·역할·갬빗 조합의 실제 무음 길이 최대 45.988초·46.285초). 다른 종목 상한과 게임 입력 시간·판정 로직은 유지한다.
