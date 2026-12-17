#!/bin/bash
# usage: busiest.sh <clip.mp4>  -> start second of the 2-s keyframe group with the most bytes
ffprobe -v error -select_streams v:0 -show_entries packet=size,flags -of csv=p=0 "$1" | awk -F, '
  { if ($2 ~ /K/) g++; s[g]+=$1; n[g]++ }
  END { best=1; for (k in s) if (s[k] > s[best]) best=k; printf "%d %.1fMB %d\n", (best-1)*2, s[best]/1e6, n[best] }'
