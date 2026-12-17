#!/bin/bash
# nativity-series.sh <out dir> [port]: the review pack's series of centre views, from the whole take
# (arriving 8 s, staying 16 s, leaving 7 s): arriving every 0.5 s, the staying loop every 2 s with
# the frame after the loop's end, leaving every 0.5 s. Each still takes the render lock itself.
set -eu
OUT=$1; PORT=${2:-5221}
cd "$(dirname "$0")/../.."
TAKE="nativityArriveS=8&nativityLoopS=16&nativityLeaveS=7"
seq_frames() { local a=$1 b=$2 s=$3 out=""; for ((f=a; f<=b; f+=s)); do out="$out,$f"; done; echo "${out#,}"; }
node snow-globe/tools/nativity-stills.mjs --out "$OUT/arriving" --name arriving --page "$TAKE" --series "$(seq_frames 0 240 15)" --label arriving --port "$PORT"
node snow-globe/tools/nativity-stills.mjs --out "$OUT/staying" --name staying --page "$TAKE" --series "$(seq_frames 240 720 60)" --label-offset 8 --label loop --port "$PORT"
node snow-globe/tools/nativity-stills.mjs --out "$OUT/leaving" --name leaving --page "$TAKE" --series "$(seq_frames 720 915 15),929" --label-offset 24 --label leaving --port "$PORT"
