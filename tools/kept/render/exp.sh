#!/bin/bash
# exp.sh name "page settings": a 2 s test take (60 frames, 66 views, interlaced, no cat) to measure the double-wide clip's bit rate
S=/tmp/scratchpad/wx5
cd /Users/you/holographic-frame
name=$1; page=$2; extra=$3
node loops/make-loop.mjs --name "$name" --views 66 --interlaced --action none --no-cat --seconds 2 --crossfade off --codecs h264 --no-psnr --no-live-status $extra \
  --page "weather=1&hi=72&lo=51&turn=spin&turnS=14&puckX=0&puckZ=-1.3&$page" --out $S/exp --work-dir $S/work > $S/exp/$name.out 2>&1 || { echo "FAILED $name"; tail -5 $S/exp/$name.out; exit 1; }
f=$(ls $S/exp/$name/*go-wide-2880x2560.mp4)
echo "$name: $(grep -o 'done in [0-9.]* s' $S/exp/$name.out), wide clip $(/opt/homebrew/bin/ffprobe -v error -select_streams v:0 -show_entries stream=bit_rate -of csv=p=0 $f | awk '{printf "%.1f Mbit/s", $1/1e6}')"
