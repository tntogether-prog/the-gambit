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
#   4) 받은 편지함 = 열린 PR 가운데 제목이 "GPT 답 받은 편지함"으로 시작하는 것(보통 하나).
#      받은 편지함 PR을 새로 여는 사이(몇십 초)에 답이 올 수 있어 30초 간격으로
#      몇 번 다시 찾는다. 그래도 없거나 댓글을 못 달면 실패로 끝낸다(작업 기록이
#      빨간색이 되어 알림이 빠진 것이 보이게. 검수 P1·P4).
#      열린 받은 편지함이 둘 이상이면 모두에 단다(어느 쪽을 지켜보는지 모르므로).
#   5) 단 뒤에 다시 확인(검수 P5): 받은 편지함을 찾은 뒤 댓글을 달기 전에 그 PR이
#      닫히고 새 받은 편지함이 열리면(받은 편지함을 연 스레드가 자기 작업을 올릴 때),
#      닫힌 PR에만 댓글이 남고 아무도 못 본다. 그래서 단 뒤 열린 받은 편지함을 다시
#      찾아, 아직 안 단 받은 편지함이 생겼으면 거기에도 단다(그쪽의 숨은 표시로 다시
#      거르므로 이미 단 곳에 두 번 달지 않는다). 최대 네 바퀴.
#      한 받은 편지함에서 지난 표시를 못 읽거나 댓글을 못 달아도 다른 받은 편지함과
#      다음 바퀴는 계속 본다. 그곳만 보류(댓글을 달지 않음)하고, 끝에 실패한 곳을 모아
#      실패로 끝낸다(3차 검수 P5a: 첫 곳의 오류가 정상인 곳의 알림까지 막지 않게).
#      남는 한계(검수 P3a·P3b, 낮음): 받은 편지함을 새로 열면 지난 표시가 없어 옛 답이
#      다시 알려질 수 있고, 서로 다른 답 PR 두 개가 동시에 돌면 같은 답이 두 번 갈 수
#      있다. 받는 스레드가 G 번호로 이미 넘긴 답인지 보고 거른다.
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
INBOX_TRIES="${INBOX_TRIES:-6}"      # 한 번 찾을 때 받은 편지함을 찾는 횟수(30초 간격)
WAIT_BUDGET="${WAIT_BUDGET:-300}"    # 한 실행에서 받은 편지함을 기다리는 시간의 합 상한(초).
                                     # 워크플로 제한 8분 안에 조회·댓글 시간이 남게(3차 검수 "대기 상한").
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

# ── 받은 편지함 찾기와 지난 표시 읽기(함수) ──────────────────────────────────────
# 열린 받은 편지함 PR 번호들(작은 번호부터, 공백으로 나눔). 없으면 빈 문자열.
find_inboxes() {
  gh api "repos/$REPO/pulls?state=open&per_page=100" \
    --jq '[.[] | select(.title | startswith("GPT 답 받은 편지함")) | .number] | sort | map(tostring) | join(" ")'
}
# 받은 편지함이 나올 때까지 30초 간격으로 INBOX_TRIES 번 찾는다(새로 여는 사이를 견디려고).
# 결과는 전역 INBOXES 에 둔다. $( ) 로 부르지 않는 까닭: 기다린 시간의 합(WAITED)을
# 실행 전체에서 세어 WAIT_BUDGET 을 넘지 않게 하려고(하위 셸에서는 값이 사라진다).
INBOXES=""
WAITED=0
wait_inboxes() {
  local try
  INBOXES=""
  for try in $(seq 1 "$INBOX_TRIES"); do
    INBOXES=$(find_inboxes || true)
    [ -n "$INBOXES" ] && return 0
    [ -n "$DRY_RUN" ] && return 0
    echo "받은 편지함 PR이 아직 없음($try/$INBOX_TRIES, 지금까지 ${WAITED}초 기다림)"
    if [ "$try" -ge "$INBOX_TRIES" ]; then break; fi
    if [ $((WAITED + 30)) -gt "$WAIT_BUDGET" ]; then
      echo "기다리는 시간 상한(${WAIT_BUDGET}초)에 닿아 더 기다리지 않습니다"
      break
    fi
    sleep 30
    WAITED=$((WAITED + 30))
  done
  return 0
}
# 받은 편지함 하나의 지난 봇 댓글에서 숨은 표시의 답 이름을 모두 모은다(" G-a G-b " 꼴).
# 사람이 적은 같은 모양의 표시는 보지 않는다(봇 댓글만). 100개씩 쪽을 넘긴다.
read_seen() {
  local inbox="$1" page=1 json n marks m w out=" "
  while [ "$page" -le 50 ]; do
    json=$(gh api "repos/$REPO/issues/$inbox/comments?per_page=100&page=$page") || return 1
    n=$(jq 'length' <<< "$json")
    marks=$(jq -r '.[] | select(.user.login == "github-actions[bot]") | .body' <<< "$json" \
      | grep -oE "<!-- ${MARK}[^>]*-->" || true)
    while IFS= read -r m; do
      [ -z "$m" ] && continue
      m=${m#"<!-- $MARK"}; m=${m%-->}
      for w in $m; do out+="$w "; done
    done <<< "$marks"
    [ "$n" -lt 100 ] && break
    page=$((page + 1))
  done
  echo "$out"
}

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

# ── 2)·4) 받은 편지함 하나에 새 답만 알리기 ─────────────────────────────────────
# 이 함수는 $( ) 안에서 부르지 않는다(find_pr 가 결과를 where 에 모아 두므로).
# 그곳의 표시를 못 읽거나 댓글을 못 달면 1을 돌려준다(부른 쪽이 모아서 끝에 실패 처리).
deliver() {
  local inbox="$1" seen=" " k cs id parts lines="" body
  local -a new=()
  if [ -n "$inbox" ] && [ -z "$IGNORE_SEEN" ]; then
    if ! seen=$(read_seen "$inbox"); then
      # 중복 검사를 건너뛰고 달지 않는다. 이 곳만 보류하고 다른 곳은 계속 본다(P5a).
      echo "::warning::받은 편지함 #$inbox 의 지난 댓글을 읽지 못해 이곳은 보류합니다(같은 답을 두 번 알리지 않으려고)"
      return 1
    fi
  fi
  for k in "${keys[@]}"; do
    if [[ "$seen" == *" $k "* ]]; then echo "#$inbox: 이미 알린 답 $k"; else new+=("$k"); fi
  done
  if [ "${#new[@]}" -eq 0 ]; then
    echo "#$inbox: 답 PR #$ANSWER_PR 에 새로 알릴 답이 없습니다(모두 이미 알림)"
    return 0
  fi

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

  if [ -n "$DRY_RUN" ]; then
    echo "--- 받은 편지함 #${inbox:-(없음)} 에 달 댓글(DRY_RUN) ---"
    echo "$body"
    return 0
  fi
  if ! gh api "repos/$REPO/issues/$inbox/comments" -f body="$body" > /dev/null; then
    echo "::warning::받은 편지함 #$inbox 에 댓글을 달지 못했습니다"
    return 1
  fi
  echo "받은 편지함 #$inbox 에 알림을 달았습니다: ${new[*]}"
}

# ── 5) 달고 나서 받은 편지함이 바뀌지 않았는지 다시 확인(검수 P5) ──────────────────
done_set=" "                 # 이번 실행에서 이미 다룬 받은 편지함 번호들
failed=""                    # 보류(표시 못 읽음)하거나 댓글을 못 단 받은 편지함들(P5a)
settled=""                   # 받은 편지함이 더 바뀌지 않음을 확인했으면 1
for round in 1 2 3 4; do
  wait_inboxes
  if [ -z "$INBOXES" ]; then
    if [ -n "$DRY_RUN" ]; then deliver "" || true; exit 0; fi
    fail "열린 받은 편지함 PR(제목이 'GPT 답 받은 편지함'으로 시작)이 없어 알림을 달지 못했습니다${failed:+ (실패한 곳:$failed)}"
  fi
  pending=""
  for i in $INBOXES; do [[ "$done_set" == *" $i "* ]] || pending+=" $i"; done
  if [ -z "$pending" ]; then
    echo "받은 편지함이 그대로입니다($INBOXES)"
    settled=1
    break
  fi
  [ "$round" -gt 1 ] && echo "받은 편지함이 바뀌었습니다: 새로 생긴 곳($pending)에도 답니다"
  for i in $pending; do
    deliver "$i" || failed+=" #$i"
    done_set+="$i "
  done
  [ -n "$DRY_RUN" ] && exit 0
done
[ -z "$settled" ] && echo "::warning::받은 편지함이 계속 바뀌어 네 바퀴 만에 멈췄습니다(다룬 곳:$done_set)"
if [ -n "$failed" ]; then
  fail "알림을 달지 못한 받은 편지함이 있습니다:$failed"
fi
echo "끝"
