#!/usr/bin/env bash
# ─────────────────────────────────────────────────────────────────────────────
# GPT 답 알림 (.github/workflows/gpt-answer-ping.yml 이 부른다)
#
# 무엇을 하나
#   ChatGPT가 답 PR(gpt/… 가지)을 열거나 그 PR에 답을 더 올리면, 늘 열어 두는
#   "GPT 답 받은 편지함" PR 하나에 댓글을 단다. 댓글에는 새로 온 답(G-…)마다
#   그 답이 가리키는 요청(C-…)과, 그 요청을 처음 docs/ai/TO-GPT.md 에 적어 올린
#   Claude PR(번호·작업 가지)을 적는다. 받은 편지함 PR을 지켜보는 Claude 스레드
#   ("GPT 답이 오면 작업이 저절로 이어지게")가 댓글로 깨어, 그 작업 가지의 스레드를
#   깨워 답을 넘긴다.
#
# 왜 이렇게 하나
#   Claude 스레드는 자기가 지켜보는(subscribe_pr_activity) PR의 댓글·리뷰로만 깰 수
#   있다. GPT의 답은 늘 새 PR로 오고, Claude PR은 열자마자 합치는데 합치면 지켜보기가
#   저절로 끊긴다(2026-12-14 #72에서 확인). 그래서 답이 와도 몇 시간씩 아무도 처리하지
#   않는 일이 생겼다(2026-12-13: #33·#45). 합치지 않고 늘 열어 두는 PR 하나만 지켜보면
#   끊기지 않으므로, 알림을 거기로 모은다.
#   (#72의 첫 판은 요청을 올린 Claude PR에 직접 댓글을 달았는데, 위 까닭으로 #74에서 바꿨다.
#    이 판(2차)은 GPT 1차 검수 G-1214-022516-2 의 P1~P4와 쌓인 답 PR 문제를 고쳤다.)
#
# 어떻게 찾나
#   1) 새로 온 답 모으기: FROM-GPT.md 에 이 PR이 새로 더한 답 머리줄
#      "### G-… · C-…의 답 (…)" 을 하나씩 읽는다. 답 하나(G 번호) = 알림의 한 줄.
#      - 그 줄에서 "C-…의 답" 모양의 번호만 요청으로 본다. 머리줄에 참고로 적은
#        다른 번호나, PR 본문에 지나가며 적은 번호는 보지 않는다(검수 P2: 엉뚱한
#        스레드를 깨우지 않으려고). "…의 답" 모양이 없으면 그 줄의 C 번호를 다 쓴다.
#      - 머리줄이 하나도 없으면(FROM-GPT.md 를 안 바꾼 답) PR 제목, 그다음 본문에서
#        번호를 찾고, 이 경우 답 하나의 이름은 "PR#번호"로 한다.
#   2) 이미 알린 답은 빼기: 받은 편지함의 지난 봇 댓글 끝에 숨겨 둔 표시
#      "<!-- gpt-answer-ping keys: G-… G-… -->" 를 모두 읽어, 거기 있는 답은 다시
#      알리지 않는다. 그래서 같은 PR을 다시 열거나(검수 P3), 열린 답 PR에 답을 더
#      올리거나(synchronize), 앞 답 PR의 내용을 품은 채 main 을 기준으로 쌓은 답 PR이
#      와도 새 답만 알린다. 새 답이 없으면 댓글을 달지 않는다.
#   3) 요청마다 올린 Claude PR 찾기: main 기록에서 TO-GPT.md 에 "### C-… ·" 머리줄을
#      처음 넣은 커밋을 찾고(git log -S), 그 커밋을 합친 claude/… 가지의 PR을 GitHub에
#      묻는다. 후보가 여럿이면 모두 적는다(검수: 가장 작은 번호가 처음 올린 스레드라는
#      보장이 없어서. 받은 스레드가 고른다). 작업 가지(claude/project-thread-…)는
#      스레드마다 하나라서, 받은 스레드가 가지 이름으로 어느 스레드인지 안다.
#      - 못 찾음(요청이 TO-GPT 에 없음, 또는 PR 없이 main 에 바로 올린 옛 요청)과
#        GitHub 묻기 실패를 따로 적는다(검수 P1).
#      - 일부 요청만 찾고 일부는 못 찾아도, 못 찾은 것까지 같은 댓글에 적는다(검수 P1).
#   4) 받은 편지함 = 열린 PR 가운데 제목이 "GPT 답 받은 편지함"으로 시작하는 것.
#      받은 편지함 PR을 새로 여는 사이(몇십 초)에 답이 올 수 있어 30초 간격으로
#      몇 번 다시 찾는다. 그래도 없거나 댓글을 못 달면 실패로 끝낸다(작업 기록이
#      빨간색이 되어 알림이 빠진 것이 보이게. 검수 P1·P4).
#
# 막으려는 것
#   - 답 PR의 코드를 실행하지 않는다: 워크플로는 main 을 받아 이 파일(main 판)만
#     돌린다. 제목·본문은 환경 변수로만 받고, 받은 글자를 다시 명령으로 실행하지 않는다.
#     (다만 pull_request 는 PR 쪽 합침 커밋의 "워크플로 파일"을 쓴다. 답 PR이 워크플로
#      파일을 바꾸는 것은 README ChatGPT 규칙 1·2(docs/ai 안만 바꿈)와 쓰기 권한을 가진
#      사람에 대한 믿음으로만 막는다. 기술적으로 막지는 못한다.)
#   - 같은 답을 두 번 알리지 않는다(2).
#   - 실패해도 GPT 답 PR 자체에는 아무 영향이 없다(댓글만 못 달 뿐).
#
# 손으로 시험할 때: DRY_RUN=1 이면 댓글을 달지 않고 무엇을 달지 출력만 한다.
#   예) REPO=tntogether-prog/the-gambit ANSWER_PR=73 \
#       ANSWER_TITLE="$(gh api repos/tntogether-prog/the-gambit/pulls/73 --jq .title)" \
#       ANSWER_BODY="$(gh api repos/tntogether-prog/the-gambit/pulls/73 --jq .body)" \
#       DRY_RUN=1 bash .github/scripts/gpt-answer-ping.sh
#   DRY_RUN 일 때는 "이미 알린 답"도 빼지 않으려면 IGNORE_SEEN=1 을 더한다.
# ─────────────────────────────────────────────────────────────────────────────
set -euo pipefail

: "${REPO:?REPO 가 필요합니다}" "${ANSWER_PR:?ANSWER_PR 이 필요합니다}"
ANSWER_TITLE="${ANSWER_TITLE:-}"
ANSWER_BODY="${ANSWER_BODY:-}"
DRY_RUN="${DRY_RUN:-}"
IGNORE_SEEN="${IGNORE_SEEN:-}"
INBOX_TRIES="${INBOX_TRIES:-6}"      # 받은 편지함을 찾는 횟수(30초 간격)
MARK='gpt-answer-ping keys:'          # 봇 댓글 끝에 숨기는 표시의 머리

# 번호 모양: 요청 C-1213-201930(-2), 답 G-1214-022516(-2)
C_RE='C-[0-9]{4}-[0-9]{6}(-[0-9]+)?'
G_RE='G-[0-9]{4}-[0-9]{6}(-[0-9]+)?'

fail() { echo "::error::$*"; exit 1; }

# 한 줄에서 요청 번호 고르기: "C-…의 답" 모양이 있으면 그것만, 없으면 그 줄의 C 번호 전부.
# 출력: 공백으로 나눈 번호들(없으면 빈 문자열)
pick_c() {
  local s="$1" out
  out=$(printf '%s\n' "$s" | grep -oE "(${C_RE})의 답" | grep -oE "$C_RE" | sort -u | tr '\n' ' ' || true)
  [ -z "${out// /}" ] && out=$(printf '%s\n' "$s" | grep -oE "$C_RE" | sort -u | tr '\n' ' ' || true)
  echo "${out% }"
}

# ── 0) 받은 편지함 PR 찾기(새로 여는 사이를 견디려고 몇 번 다시 찾음) ──────────────
inbox=""
for try in $(seq 1 "$INBOX_TRIES"); do
  inbox=$(gh api "repos/$REPO/pulls?state=open&per_page=100" \
    --jq '[.[] | select(.title | startswith("GPT 답 받은 편지함"))] | sort_by(.number) | (.[0].number // empty)' || true)
  [ -n "$inbox" ] && break
  [ -n "$DRY_RUN" ] && break
  echo "받은 편지함 PR이 아직 없음($try/$INBOX_TRIES)"
  if [ "$try" -lt "$INBOX_TRIES" ]; then sleep 30; fi
done

# ── 1) 새로 온 답 모으기 ────────────────────────────────────────────────────────
# FROM-GPT.md 에 이 PR이 새로 더한 줄 가운데 답 머리줄만.
patch=$(gh api "repos/$REPO/pulls/$ANSWER_PR/files?per_page=100" \
  --jq '.[] | select(.filename == "docs/ai/FROM-GPT.md") | (.patch // "")') \
  || fail "답 PR #$ANSWER_PR 의 바뀐 파일 목록을 GitHub에서 읽지 못했습니다"
heads=$(printf '%s\n' "$patch" | grep -E '^\+### G-' || true)

keys=()                      # 답 이름(G 번호 또는 PR#번호), 나온 순서대로
declare -A creq=()           # 답 이름 → 그 답이 가리키는 요청 번호들(공백으로 나눔)
while IFS= read -r line; do
  [ -z "$line" ] && continue
  g=$(printf '%s\n' "$line" | grep -oE "$G_RE" | head -n1 || true)
  [ -z "$g" ] && continue
  [ -n "${creq[$g]+x}" ] && continue          # 같은 머리줄이 두 번 나오면 한 번만
  keys+=("$g")
  creq[$g]=$(pick_c "$line")
done <<< "$heads"

if [ "${#keys[@]}" -eq 0 ]; then
  # 머리줄이 없는 답: 제목 → 본문 순서로 번호를 찾는다.
  k="PR#$ANSWER_PR"
  keys=("$k")
  creq[$k]=$(pick_c "$ANSWER_TITLE")
  [ -z "${creq[$k]}" ] && creq[$k]=$(pick_c "$ANSWER_BODY")
fi

# ── 2) 이미 알린 답은 빼기 ──────────────────────────────────────────────────────
seen=" "
if [ -n "$inbox" ] && [ -z "$IGNORE_SEEN" ]; then
  page=1
  while [ "$page" -le 50 ]; do
    json=$(gh api "repos/$REPO/issues/$inbox/comments?per_page=100&page=$page") \
      || fail "받은 편지함 #$inbox 의 지난 댓글을 읽지 못했습니다(같은 답을 두 번 알리지 않으려고 멈춤)"
    n=$(jq 'length' <<< "$json")
    marks=$(jq -r '.[] | select(.user.login == "github-actions[bot]") | .body' <<< "$json" \
      | grep -oE "<!-- ${MARK}[^>]*-->" || true)
    while IFS= read -r m; do
      [ -z "$m" ] && continue
      m=${m#"<!-- $MARK"}; m=${m%-->}
      for w in $m; do seen+="$w "; done
    done <<< "$marks"
    [ "$n" -lt 100 ] && break
    page=$((page + 1))
  done
fi

new=()
for k in "${keys[@]}"; do
  if [[ "$seen" == *" $k "* ]]; then echo "이미 알린 답: $k"; else new+=("$k"); fi
done
if [ "${#new[@]}" -eq 0 ]; then
  echo "답 PR #$ANSWER_PR 에 새로 알릴 답이 없습니다(모두 이미 알림)"
  exit 0
fi

# ── 3) 요청마다 올린 Claude PR 찾기 ─────────────────────────────────────────────
declare -A where=()          # 요청 번호 → "#43 (`claude/…`)" 또는 못 찾은 까닭
find_pr() {
  local id="$1" sha hit
  # TO-GPT.md 에 "### C-… ·" 머리줄을 처음 넣은 커밋(가장 오래된 것).
  # " ·" 까지 붙여야 C-…-2 같은 뒷번호와 섞이지 않는다.
  # --diff-merges=first-parent: 요청을 "main과 합침" 커밋 안에서 적은 경우(예: C-1214-014225,
  # 커밋 2fc2b91)도 찾으려고. 기본값이면 git log -S 는 합침 커밋의 변경을 보지 않는다.
  sha=$(git log HEAD --format=%H --reverse --diff-merges=first-parent -S "### $id ·" -- docs/ai/TO-GPT.md | head -n1 || true)
  if [ -z "$sha" ]; then
    where[$id]="못 찾음(TO-GPT.md 에 이 요청이 없음)"; return
  fi
  # 그 커밋을 합친 PR 가운데 Claude 작업 가지(claude/…)에서 온, 합쳐진 PR. 여럿이면 모두.
  if ! hit=$(gh api "repos/$REPO/commits/$sha/pulls" \
      --jq '[.[] | select(.merged_at != null and (.head.ref | startswith("claude/")))] | sort_by(.number) | map("#\(.number) (`\(.head.ref)`)") | join(" 또는 ")'); then
    where[$id]="찾다가 오류(GitHub에 커밋 ${sha:0:7} 의 PR을 묻지 못함)"; return
  fi
  if [ -z "$hit" ]; then
    where[$id]="못 찾음(커밋 ${sha:0:7} 을 합친 Claude PR이 없음. PR 없이 main 에 바로 올린 옛 요청일 수 있음)"; return
  fi
  where[$id]="$hit"
}

lines=""
for k in "${new[@]}"; do
  cs="${creq[$k]}"
  if [ -z "$cs" ]; then
    lines+=$'\n'"- $k ← 요청 번호 없음(YS가 ChatGPT에게 직접 맡긴 일일 수 있음). 내용을 보고 맡을 스레드를 골라 주세요."
    continue
  fi
  parts=""
  for id in $cs; do
    [ -z "${where[$id]+x}" ] && find_pr "$id"
    echo "  $k · $id → ${where[$id]}"
    parts+="${parts:+; }$id ← ${where[$id]}"
  done
  lines+=$'\n'"- $k: $parts"
done

body="🔔 ChatGPT 답이 열렸습니다: #$ANSWER_PR
- 제목: $ANSWER_TITLE

새로 온 답: 요청 번호 ← 그 요청을 올린 Claude PR(작업 가지)$lines

이 PR을 지켜보는 Claude 스레드는 위 작업 가지의 스레드를 깨워 답을 넘겨 주세요(docs/ai/README.md \"Claude를 위한 규칙\" 8).

_자동 알림 · .github/workflows/gpt-answer-ping.yml_
<!-- $MARK ${new[*]} -->"

# ── 4) 댓글 달기 ────────────────────────────────────────────────────────────────
if [ -n "$DRY_RUN" ]; then
  echo "--- 받은 편지함 #${inbox:-(없음)} 에 달 댓글(DRY_RUN) ---"
  echo "$body"
  exit 0
fi
if [ -z "$inbox" ]; then
  echo "$body"
  fail "열린 받은 편지함 PR(제목이 'GPT 답 받은 편지함'으로 시작)이 없어 알림을 달지 못했습니다"
fi
gh api "repos/$REPO/issues/$inbox/comments" -f body="$body" > /dev/null \
  || fail "받은 편지함 #$inbox 에 댓글을 달지 못했습니다"
echo "받은 편지함 #$inbox 에 알림을 달았습니다: ${new[*]}"
