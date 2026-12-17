#!/bin/sh
# Frame-exact check of the H.265 clips with the Go's hardware decoder (v4l2slh265dec), against
# the Mac's ffmpeg decode: <clip>.mac beside each clip holds one MD5 per frame (NV12), made on the
# Mac with
#   ffmpeg -v error -i <clip> -map 0:v -f framemd5 -pix_fmt nv12 - | grep -v '^#' | awk -F', *' '{print $NF}'
# Run it ONLY with the show stopped: a second decoder beside the player fails for lack of video
# memory ("Not enough memory to allocate source buffers", 3 Dec 16:28 UTC) or slows the player.
# It reads the clips and writes only <clip>.go beside each one. The seconds it prints include a
# copy of every frame to ordinary memory: not a playing-speed measurement.
# Usage: sh /home/lkg/data/held/h265-check/framecheck.sh /home/lkg/data/held/h265-show /home/lkg/data/held/h265-rain
REG=/home/lkg/data/held/h265-check/registry.bin
for dir in "$@"; do
  for mac in "$dir"/*.mp4.mac; do
    clip=${mac%.mac}
    t0=$(date +%s)
    GST_REGISTRY=$REG gst-launch-1.0 -q filesrc location="$clip" ! qtdemux ! h265parse ! \
      v4l2slh265dec ! video/x-raw,format=NV12 ! checksumsink hash=0 sync=false |
      awk '{print $NF}' > "$clip.go"
    t1=$(date +%s)
    nm=$(wc -l < "$mac"); ng=$(wc -l < "$clip.go")
    if cmp -s "$mac" "$clip.go"; then r=IDENTICAL; else r="DIFFER (see cmp $mac $clip.go)"; fi
    echo "$(basename "$clip"): Mac $nm frames, Go $ng frames, $r, $((t1 - t0)) s"
  done
done
