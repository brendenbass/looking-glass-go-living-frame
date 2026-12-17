#!/bin/bash
# views.sh <quilt 11x6 4092x4092 png or video> <out.png> [frame]: views 0, 33, 65 side by side
in=$1; out=$2; fr=${3:-0}
/opt/homebrew/bin/ffmpeg -hide_banner -loglevel error -y -i "$in" -filter_complex \
 "[0:v]select=eq(n\,$fr),split=3[a][b][c];[a]crop=372:682:0:3410[v0];[b]crop=372:682:0:1364[v33];[c]crop=372:682:3720:0[v65];[v0][v33][v65]hstack=3" \
 -frames:v 1 -update 1 "$out"
