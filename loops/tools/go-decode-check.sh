#!/bin/bash
# Go decode check: does the Looking Glass Go's hardware decoder give the same frames as a correct
# (software) decode? Found 1 Dec 2026: it mis-decodes B-frames (blocks and specks while things move).
#
# Usage, from a folder holding hop.mp4 (a short cut of a busy moment, made without re-encoding:
#   ffmpeg -ss <s> -i clip.mp4 -t 4 -c copy -avoid_negative_ts make_zero hop.mp4):
#   loops/tools/go-decode-check.sh <name> [extra ffmpeg encode args, e.g. -bf 0]
# It re-encodes hop.mp4 with the loop maker's settings plus the extras, decodes it on the Go
# (gst-launch-1.0 ... v4l2slh264dec ! video/x-raw,format=NV12 ! filesink; the caps filter matters:
# without it the raw output has another layout and every frame looks wrong), and counts the frames
# whose md5 differs from ffmpeg's decode on the Mac. 0 wrong frames is the only good answer.
# Uses /home/lkg/data/held/tmp-decode-check/ and /tmp/v.mp4 on the Go; remove them afterwards.
name="$1"; shift
ffmpeg -y -loglevel error -i hop.mp4 -an -c:v libx264 -preset slow -crf 14 -profile:v high -pix_fmt yuv420p -g 60 -threads 4 -colorspace smpte170m -color_range tv -tag:v avc1 -movflags +faststart "$@" "v-$name.mp4" || exit 1
ffmpeg -y -loglevel error -i "v-$name.mp4" -pix_fmt nv12 -f framemd5 - | grep -v '^#' | awk -F', *' '{print $NF}' > "v-$name.mac"
size=$(stat -f %z "v-$name.mp4")
scp -q -o BatchMode=yes -i ~/.ssh/living_frame_go "v-$name.mp4" lkg@lkg.local:/tmp/v.mp4 || exit 1
ssh -o BatchMode=yes -i ~/.ssh/living_frame_go lkg@lkg.local 'D=/home/lkg/data/held/tmp-decode-check; cd $D; rm -f hw.nv12; timeout 120 gst-launch-1.0 -q filesrc location=/tmp/v.mp4 ! qtdemux ! h264parse ! v4l2slh264dec ! "video/x-raw,format=NV12" ! filesink location=$D/hw.nv12 2>&1 | grep -E "ERROR" | head -2; python3 -c "
import hashlib
n=1472*2560*3//2
f=open(\"hw.nv12\",\"rb\")
while True:
    b=f.read(n)
    if len(b)<n: break
    print(hashlib.md5(b).hexdigest())
"' > "v-$name.go"
node -e '
const fs=require("fs");const [n,size]=process.argv.slice(1);
const a=fs.readFileSync("v-"+n+".mac","utf8").trim().split("\n"),b=fs.readFileSync("v-"+n+".go","utf8").trim().split("\n").filter(l=>/^[0-9a-f]{32}$/.test(l));
let bad=[];for(let i=0;i<a.length;i++) if(a[i]!==b[i]) bad.push(i);
console.log(n.padEnd(22), (size/1e6).toFixed(1).padStart(6)+" MB", "frames", a.length+"/"+b.length, "| wrong on the Go:", String(bad.length).padStart(3), bad.length?("(first "+bad[0]+")"):"");' "$name" "$size"
