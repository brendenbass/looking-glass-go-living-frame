#!/bin/zsh
# Independent cross-check: every 3 s, top's MEM of Chrome (headless run), ffmpeg (mine), node make-loop, until the run ends.
S=/tmp/scratchpad/loops
OUT=$S/topsample.txt; : > $OUT
while ! grep -q "^exit " $S/run66b.out 2>/dev/null; do
  date "+%H:%M:%S" >> $OUT
  top -l 1 -o mem -stats pid,mem,command -n 25 | grep -E "Google Chrome|ffmpeg|node" >> $OUT
  sleep 3
done
