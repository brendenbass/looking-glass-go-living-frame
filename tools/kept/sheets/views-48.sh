#!/bin/sh
# usage: views.sh <quilt.png> <outprefix>  -> <outprefix>-v24.png, -v0.png, -v47.png (2x), side by side -all.png (lower half of each tile, where the cat is)
Q="$1"; O="$2"; F=/opt/homebrew/bin/ffmpeg
crop() { $F -v error -y -i "$Q" -vf "crop=372:682:$2:$3,scale=744:1364:flags=lanczos" "$O-v$1.png"; }
crop 24 0 1364; crop 0 0 3410; crop 47 2604 0
$F -v error -y -i "$O-v0.png" -i "$O-v24.png" -i "$O-v47.png" -filter_complex "[0]crop=560:520:90:780[a];[1]crop=560:520:90:780[b];[2]crop=560:520:90:780[c];[a][b][c]hstack=3" "$O-all.png"
