#!/bin/bash
# 사용: sheet-mg.sh <story> <out.mp4> <이름> 초,초,…  → out/<이름>.png (3열 묶음)
set -e
story=$1; out=$2; name=$3; times=$4
node build-mg.mjs "$story" "$out" --still="$times" >/dev/null
base=${out%.mp4}
args=(); n=0
IFS=',' read -ra T <<< "$times"
for t in "${T[@]}"; do f="$base-${t/./_}.png"; args+=(-i "$f"); n=$((n+1)); done
rows=$(( (n+2)/3 ))
filt=""; for ((k=0;k<n;k++)); do filt+="[$k:v]scale=660:-1,drawtext=text='${T[$k]}s':x=8:y=8:fontsize=22:fontcolor=yellow:box=1:boxcolor=black@0.6[v$k];"; done
for ((k=0;k<n;k++)); do filt+="[v$k]"; done
filt+="xstack=inputs=$n:layout="
for ((k=0;k<n;k++)); do c=$((k%3)); r=$((k/3)); filt+="$((c*660))_$((r*371))"; [ $k -lt $((n-1)) ] && filt+="|"; done
ffmpeg -y -loglevel error "${args[@]}" -filter_complex "$filt" -frames:v 1 "out/$name.png"
echo "out/$name.png"
