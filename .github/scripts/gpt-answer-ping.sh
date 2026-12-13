#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# GPT 답 알림 (.github/workflows/gpt-answer-ping.yml 이 부른다)
#
# 무엇을 하나
#   ChatGPT가 답 PR(gpt/… 가지)을 열면, 늘 열어 두는 "GPT 답 받은 편지함" PR 하나에
#   댓글을 단다. 댓글에는 그 답이 가리키는 요청(C-…)과, 그 요청을 처음
#   docs/ai/TO-GPT.md 에 적어 올린 Claude PR(번호·작업 가지)을 적는다.
#   받은 편지함 PR을 지켜보는 Claude 스레드("GPT 답이 오면 작업이 저절로 이어지게")가
#   댓글로 깨어, 그 작업 가지의 스레드를 깨워 답을 넘긴다.
#
# 왜 이렇게 하나
#   Claude 스레드는 자기가 지켜보는(subscribe_pr_activity) PR의 댓글·리뷰로만 깰 수
#   있다. 그런데 GPT의 답은 늘 새 PR로 오고, Claude PR은 열자마자 합치는데 합치면
#   지켜보기가 저절로 끊긴다(2026-12-14 #72에서 확인). 그래서 답이 와도 몇 시간씩
#   아무도 처리하지 않는 일이 생겼다(2026-12-13: #33·#45). 합치지 않고 늘 열어 두는
#   PR 하나만 지켜보면 끊기지 않으므로, 알림을 거기로 모은다.
#   (#72의 첫 판은 요청을 올린 Claude PR에 직접 댓글을 달았는데, 위 까닭으로 바꿨다.)
#
# 어떻게 찾나
#   1) 요청 번호 모으기: 답 PR의 제목·본문(README GPT 규칙 2: 본문에 모든 C/G
#      번호를 적는다)과, FROM-GPT.md 에 새로 더한 답 머리줄
#      "### G-… · C-…의 답" 에서 C-MMDD-HHMMSS(-n) 모양을 모은다.
#   2) 요청마다: main 기록에서 TO-GPT.md 에 "### C-… ·" 머리줄을 처음 넣은 커밋을
#      찾고(git log -S), 그 커밋을 합친 claude/… 가지의 PR을 GitHub에 묻는다.
#      작업 가지(claude/project-thread-…)는 스레드마다 하나라서, 받은 스레드가
#      가지 이름으로 어느 스레드인지 안다.
#   3) 하나도 못 찾으면(YS가 GPT에게 직접 맡긴 일처럼 C 번호가 없는 답) 그렇다고 적는다.
#      받은 스레드가 내용을 보고 맡을 스레드를 고른다.
#   4) 받은 편지함 = 열린 PR 가운데 제목이 "GPT 답 받은 편지함"으로 시작하는 것.
#      없으면(누가 닫았으면) 알림을 못 단다고 기록만 남기고 끝낸다.
#
# 막으려는 것
#   - 답 PR의 코드를 실행하지 않는다: 워크플로는 main 을 받아 이 파일(main 판)만
#     돌린다. 제목·본문은 환경 변수로만 받아 셸 명령으로 해석되지 않게 한다.
#   - 답 PR 하나에 댓글은 한 번(요청 번호를 모아서).
#   - 실패해도 GPT 답 PR 자체에는 아무 영향이 없다(댓글만 못 달 뿐).
#
# 손으로 시험할 때: DRY_RUN=1 이면 댓글을 달지 않고 무엇을 달지 출력만 한다.
#   예) REPO=tntogether-prog/the-gambit ANSWER_PR=45 \
#       ANSWER_TITLE="$(gh api repos/tntogether-prog/the-gambit/pulls/45 --jq .title)" \
#       ANSWER_BODY="$(gh api repos/tntogether-prog/the-gambit/pulls/45 --jq .body)" \
#       DRY_RUN=1 bash .github/scripts/gpt-answer-ping.sh
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

: "${REPO:?REPO 가 필요합니다}" "${ANSWER_PR:?ANSWER_PR 이 필요합니다}"
ANSWER_TITLE="${ANSWER_TITLE:-}"
ANSWER_BODY="${ANSWER_BODY:-}"
DRY_RUN="${DRY_RUN:-}"

# 요청 번호 모양: C-1213-201930, C-1213-201930-2
ID_RE='C-[0-9]{4}-[0-9]{6}(-[0-9]+)?'

# 1) FROM-GPT.md 에 새로 더한 줄 가운데 답 머리줄만(본문 속 다른 번호 언급은 빼려고)
heads=$(gh api "repos/$REPO/pulls/$ANSWER_PR/files?per_page=100" \
  --jq '.[] | select(.filename == "docs/ai/FROM-GPT.md") | (.patch // "")' \
  | grep -E '^\+### G-' || true)

ids=$(printf '%s\n%s\n%s\n' "$ANSWER_TITLE" "$ANSWER_BODY" "$heads" \
  | grep -oE "$ID_RE" | sort -u || true)
echo "답 PR #$ANSWER_PR 이 가리키는 요청: $(echo ${ids:-'(없음)'})"

declare -A reqs=()    # Claude PR 번호 → 그 PR이 올린 요청 번호들
declare -A refs=()    # Claude PR 번호 → 작업 가지(스레드마다 하나)
missing=""            # 올린 PR을 못 찾은 요청 번호들

# 2) 요청마다 그 요청을 올린 Claude PR 찾기
for id in $ids; do
  # TO-GPT.md 에 "### C-… ·" 머리줄을 처음 넣은 커밋(가장 오래된 것).
  # " ·" 까지 붙여야 C-…-2 같은 뒷번호와 섞이지 않는다.
  # --diff-merges=first-parent: 요청을 "main과 합침" 커밋 안에서 적은 경우(예: C-1214-014225,
  # 커밋 2fc2b91)도 찾으려고. 기본값이면 git log -S 는 합침 커밋의 변경을 보지 않는다.
  sha=$(git log HEAD --format=%H --reverse --diff-merges=first-parent -S "### $id ·" -- docs/ai/TO-GPT.md | head -n1 || true)
  if [ -z "$sha" ]; then echo "  $id: TO-GPT.md 에서 요청을 찾지 못함"; missing="$missing $id"; continue; fi
  # 그 커밋을 합친 PR 가운데 Claude 작업 가지(claude/…)에서 온, 합쳐진 PR. 여럿이면 가장 먼저 연 것.
  hit=$(gh api "repos/$REPO/commits/$sha/pulls" \
    --jq '[.[] | select(.merged_at != null and (.head.ref | startswith("claude/")))] | sort_by(.number) | (.[0] // empty) | "\(.number) \(.head.ref)"' || true)
  if [ -z "$hit" ]; then echo "  $id: 커밋 ${sha:0:7} 을 합친 Claude PR을 찾지 못함"; missing="$missing $id"; continue; fi
  pr=${hit%% *}
  ref=${hit#* }
  echo "  $id → #$pr ($ref)"
  reqs[$pr]="${reqs[$pr]:-}${reqs[$pr]:+, }$id"
  refs[$pr]="$ref"
done

# 3) 댓글에 넣을 줄: "- #43 (`claude/project-thread-…`) ← C-…, C-…"
lines=""
for pr in "${!reqs[@]}"; do
  lines+=$'\n'"- #$pr (\`${refs[$pr]}\`) ← ${reqs[$pr]}"
done
if [ -n "$missing" ]; then
  lines+=$'\n'"- 올린 Claude PR을 못 찾은 요청:$missing"
fi
if [ -z "$ids" ]; then
  lines+=$'\n'"- 요청 번호 없음(YS가 ChatGPT에게 직접 맡긴 일일 수 있음). 내용을 보고 맡을 스레드를 골라 주세요."
fi

body="🔔 ChatGPT 답이 열렸습니다: #$ANSWER_PR
- 제목: $ANSWER_TITLE

요청을 올린 Claude PR(작업 가지) ← 요청 번호:$lines

이 PR을 지켜보는 Claude 스레드는 위 작업 가지의 스레드를 깨워 답을 넘겨 주세요(docs/ai/README.md \"Claude를 위한 규칙\" 8).

_자동 알림 · .github/workflows/gpt-answer-ping.yml_"

# 4) 받은 편지함 PR 찾기: 열린 PR 가운데 제목이 "GPT 답 받은 편지함"으로 시작하는 것
inbox=$(gh api "repos/$REPO/pulls?state=open&per_page=100" \
  --jq '[.[] | select(.title | startswith("GPT 답 받은 편지함"))] | sort_by(.number) | (.[0].number // empty)' || true)

if [ -z "$inbox" ]; then
  echo "열린 받은 편지함 PR(제목이 'GPT 답 받은 편지함'으로 시작)이 없어 알림을 달지 못함"
  echo "$body"
  exit 0
fi
if [ -n "$DRY_RUN" ]; then
  echo "--- 받은 편지함 #$inbox 에 달 댓글(DRY_RUN) ---"
  echo "$body"
else
  gh api "repos/$REPO/issues/$inbox/comments" -f body="$body" > /dev/null
  echo "받은 편지함 #$inbox 에 알림을 달았습니다"
fi
