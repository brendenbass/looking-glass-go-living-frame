#!/bin/bash
# daily-picture.sh <tree> <out> [frame ...]
# Proves a merge left the daily show's picture as it was: makes single pictures of the daily show
# (frames of weather-show/show-timeline.json, default 500 and 1000) from the code in <tree>, with
# the daily job's own loop maker options, and prints the md5 of each decoded picture. Run it on a
# checkout of the commit before the merge and on main, and compare the lines.
#
#   git worktree add --detach /some/scratch/before <commit>
#   ln -s "$PWD/living-frame/node_modules" /some/scratch/before/living-frame/node_modules
#   weather-show/tools/daily-picture.sh /some/scratch/before /some/scratch/out-before
#   weather-show/tools/daily-picture.sh "$PWD" /some/scratch/out-main
#   git worktree remove --force /some/scratch/before
#
# About 10 s a picture. Takes the render lock folder ($RENDER_LOCK, else <tree>/loops/out/.render.lock)
# and stops if it is held: one render at a time on this Mac. Sends nothing anywhere.
set -euo pipefail
TREE=$1; OUT=$2; shift 2
FRAMES=("$@"); [ ${#FRAMES[@]} -gt 0 ] || FRAMES=(500 1000)
LOCK=${RENDER_LOCK:-$TREE/loops/out/.render.lock}
mkdir "$LOCK" || { echo "the render lock $LOCK is held: not rendering beside another take"; exit 3; }
trap 'rmdir "$LOCK"' EXIT
mkdir -p "$OUT"
cd "$TREE"
for F in "${FRAMES[@]}"; do
  node loops/make-loop.mjs --name "chk$F" --views 66 --timeline weather-show/show-timeline.json --page 'hi=80&lo=69&wx=cloudy' --at "$F" --out "$OUT" --hevc --no-psnr --no-live-status > "$OUT/chk$F.log" 2>&1 || { tail -5 "$OUT/chk$F.log"; exit 1; }
  M=$(find "$OUT" -name "chk$F*.mp4" | head -1)
  echo "frame $F: $(/opt/homebrew/bin/ffmpeg -v error -i "$M" -frames:v 1 -pix_fmt rgb24 -f md5 -)"
done
