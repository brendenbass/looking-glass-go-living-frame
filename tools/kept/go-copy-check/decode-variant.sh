#!/bin/bash
# usage: variant.sh <name> <extra ffmpeg args...>   Re-encodes hop.mp4 with today's settings plus the extras,
# decodes it on the Go's hardware and counts frames that differ from the correct (software) decode.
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
