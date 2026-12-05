# 매뉴얼 검산과 시뮬레이션 (12월 4일에 쓴 것)

35게임 매뉴얼을 검증할 때 쓴 파이썬 스크립트입니다. 매뉴얼 원본(HTML)은 저장소에 없고 사용자가 가지고 있습니다.
결과는 Claude 문서 "35게임 매뉴얼 보완·검증 보고서"에 정리되어 있습니다. 다른 게임을 만들 때 다시 확인하는 용도로 남겨 둡니다.

```
python3 tools/manual-check/html2txt.py 매뉴얼.html manual.txt      매뉴얼 HTML을 글로 바꾼다
python3 tools/manual-check/verify_boards.py manual.txt            네모 세기 28판, 헥사곤 16판, 결! 합! 16판의 정답지를 계산과 대조한다
python3 tools/manual-check/verify_more.py manual.txt              수식 신호등 예비식 13개, 히든 워드 점수표를 확인한다
python3 tools/manual-check/piggy_sim.py 150000                    돼지 저금통: 리셋 뒤 선을 누구로 하느냐에 따른 탈락률 비교(판 수)
```

돼지 저금통 시뮬레이션의 결론(15만 판, 4명): 리셋 직후 선의 탈락률은 "직전 차례였던 사람" 규칙에서 26.3~26.4%, 추첨에서 24.4~25.0%로 큰 차이가 없어서, 단순한 "직전 차례였던 사람"으로 정했습니다.
