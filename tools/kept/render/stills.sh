#!/bin/bash
# stills.sh name frame "page settings" ... : one still at a time (66 views, no cat), then views 0, 33, 65
S=/tmp/scratchpad/wx5
cd /Users/you/holographic-frame
while [ $# -ge 3 ]; do
  name=$1; fr=$2; page=$3; shift 3
  node loops/make-loop.mjs --name "$name" --views 66 --action none --no-cat --still --crossfade off --plan 0,$fr,1 \
    --page "weather=1&hi=72&lo=51&turnS=14&puckX=0&puckZ=-1.3&$page" --no-psnr --no-live-status \
    --out $S/stills --work-dir $S/work > $S/stills/$name.out 2>&1 || { echo "FAILED $name"; tail -5 $S/stills/$name.out; exit 1; }
  $S/views.sh $S/stills/$name/$name-frame0_qs11x6a0.5625.png $S/stills/$name-views.png
  echo "done $name"
done
