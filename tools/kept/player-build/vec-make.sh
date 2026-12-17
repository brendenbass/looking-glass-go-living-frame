#!/bin/bash
# Small H.265 clips of each kind, for the hvcC parser's test vectors.
set -e
cd "$(dirname "$0")"
X="log-level=error:ref=1:open-gop=0:pools=2:frame-threads=1"
enc() { # out size profile pixfmt x265params
  ffmpeg -hide_banner -loglevel error -y -f lavfi -i "testsrc2=size=$2:rate=30" -frames:v 8 \
    -c:v libx265 -preset fast -profile:v "$3" -pix_fmt "$4" -x265-params "$5" -tag:v hvc1 "$1"
}
enc main-nob.mp4 64x64 main yuv420p "$X:bframes=0"
enc main-b3.mp4 64x64 main yuv420p "log-level=error:bframes=3:pools=2:frame-threads=1"
enc main10.mp4 64x64 main10 yuv420p10le "$X:bframes=0"
enc main444.mp4 64x64 main444-8 yuv444p "$X:bframes=0"
enc crop100.mp4 100x100 main yuv420p "$X:bframes=0"
enc tl3.mp4 64x64 main yuv420p "$X:bframes=0:temporal-layers=3" || echo "temporal-layers failed"
for f in *.mp4; do
  echo "$f: $(ffprobe -v error -select_streams v:0 -show_entries stream=profile,pix_fmt,width,height,has_b_frames,level -of csv=p=0 "$f")"
done
