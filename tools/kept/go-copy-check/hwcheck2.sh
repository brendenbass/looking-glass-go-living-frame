#!/bin/bash
# usage: hwcheck2.sh <clip.mp4> <start s> <name> [wait idx]
# Like ../f5/hwcheck.sh (cut without re-encoding from the keyframe at <start>, 2 s; Go hardware decode,
# NV12, md5 per frame (gst checksumsink, fast enough to finish within one clip) against ffmpeg's
# software decode on the Mac), but the decode on the Go starts
# only right after the player has moved to playlist index <wait idx> (default 1, the 1472 02-wake,
# 19.8 s with no change of clip), so the player allocates nothing while the second decoder runs.
set -u
clip="$1"; ss="$2"; name="$3"; widx="${4:-1}"
K=(-o BatchMode=yes -i "$HOME/.ssh/living_frame_go")
D=$(dirname "$0")/hw; mkdir -p "$D"; cd "$D"
ffmpeg -v error -y -ss "$ss" -i "$clip" -t 2 -c copy -an "cut-$name.mp4" || exit 1
IFS=, read w h < <(ffprobe -v error -select_streams v:0 -show_entries stream=width,height -of csv=p=0 "cut-$name.mp4")
ffmpeg -v error -i "cut-$name.mp4" -pix_fmt nv12 -f framemd5 - | grep -v '^#' | awk -F', *' '{print $NF}' > "$name.mac"
scp -q "${K[@]}" "cut-$name.mp4" lkg@lkg.local:/tmp/f5cut.mp4 || exit 1
ssh "${K[@]}" lkg@lkg.local "P=\$(pgrep -x lkg-player | head -1); PL=\$(tr '\0' '\n' < /proc/\$P/cmdline | sed -n '/^--playlist\$/{n;p}');
  prev=\$(cat \$PL.current); n=0
  while :; do cur=\$(cat \$PL.current); [ \"\$cur\" = $widx ] && [ \"\$prev\" != $widx ] && break; prev=\$cur; sleep 0.2; n=\$((n+1)); [ \$n -gt 1000 ] && { echo TIMEOUT >&2; break; }; done
  echo \"decode start \$(date -u +%T.%N | cut -c1-11) idx \$cur\" >&2
  timeout 60 gst-launch-1.0 -q filesrc location=/tmp/f5cut.mp4 ! qtdemux ! h264parse ! v4l2slh264dec ! 'video/x-raw,format=NV12' ! checksumsink hash=0 2>/tmp/f5cut.err | awk '{print \$NF}'; echo \"decode end \$(date -u +%T.%N | cut -c1-11); errors: \$(grep -v '^\$' /tmp/f5cut.err | head -3 | tr '\n' ' ')\" >&2; rm -f /tmp/f5cut.mp4 /tmp/f5cut.err" > "$name.go" 2> "$name.goerr"
cat "$name.goerr"
node -e '
const fs=require("fs");const [n,w,h]=process.argv.slice(1);
const a=fs.readFileSync(n+".mac","utf8").trim().split("\n"),b=fs.readFileSync(n+".go","utf8").trim().split("\n").filter(l=>/^[0-9a-f]{32}$/.test(l));
let bad=[];for(let i=0;i<a.length;i++) if(a[i]!==b[i]) bad.push(i);
console.log(n.padEnd(24), w+"x"+h, "frames mac/go", a.length+"/"+b.length, "| wrong on the Go:", bad.length, bad.length?("(first "+bad[0]+")"):"");' "$name" "$w" "$h"
