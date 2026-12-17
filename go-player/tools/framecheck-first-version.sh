#!/bin/bash
# Frame-exact check of H.265 clips on the Go: every frame's NV12 MD5 from the Go's hardware
# decoder (GStreamer v4l2slh265dec, registry kept in the clip's held/ folder) against the Mac's
# ffmpeg decode. Usage: framecheck.sh <go held dir> <local clip>...
# Run only while the Go has no player trial running (the decoder is shared).
set -uo pipefail
GODIR="$1"; shift
K=(-i "$HOME/.ssh/living_frame_go" -o ConnectTimeout=10)
OUT=/tmp/scratchpad/h265b/framecheck
mkdir -p "$OUT"
for f in "$@"; do
  b=$(basename "$f")
  /opt/homebrew/bin/ffmpeg -v error -i "$f" -map 0:v -f framemd5 -pix_fmt nv12 - | grep -v '^#' | awk -F', *' '{print $NF}' > "$OUT/$b.mac"
  t0=$(date +%s)
  ssh "${K[@]}" lkg@lkg.local "GST_REGISTRY=$GODIR/registry.bin gst-launch-1.0 -q filesrc location=$GODIR/$b ! qtdemux ! h265parse ! v4l2slh265dec ! video/x-raw,format=NV12 ! checksumsink hash=0 sync=false" | awk '{print $NF}' > "$OUT/$b.go"
  t1=$(date +%s)
  nm=$(wc -l < "$OUT/$b.mac" | tr -d ' '); ng=$(wc -l < "$OUT/$b.go" | tr -d ' ')
  if cmp -s "$OUT/$b.mac" "$OUT/$b.go"; then r="IDENTICAL"; else r="DIFFER (first differing line $(cmp "$OUT/$b.mac" "$OUT/$b.go" 2>&1 | sed -n 's/.*line \([0-9]*\).*/\1/p'))"; fi
  echo "$b: Mac $nm frames, Go $ng frames, $r, Go decode $((t1 - t0)) s"
done
