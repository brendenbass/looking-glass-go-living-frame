# Runs on the Go (read-only apart from /tmp): times hardware decoding of test clips, then hashes
# the first 60 decoded frames of the H.265 clips for comparison with the Mac's decode.
export GST_REGISTRY=/tmp/gst-h265-registry.bin
D=/home/lkg/data; H=$D/held/h265-test
echo "player processes: $(pgrep -c -x lkg-player)"
gst-inspect-1.0 v4l2slh265dec >/dev/null 2>&1 && echo "v4l2slh265dec present" || echo "v4l2slh265dec MISSING"
t() { # name file parser decoder frames
  s=$(date +%s.%N)
  err=$(gst-launch-1.0 filesrc location=$2 ! qtdemux ! $3 ! $4 ! video/x-raw,format=NV12 ! fakesink sync=false 2>&1 | grep -i -E "error|warn" | head -2)
  e=$(date +%s.%N)
  awk -v a=$s -v b=$e -v n=$5 -v name="$1" 'BEGIN{printf "%-28s %5.2f s  %6.1f frames a second\n", name, b-a, n/(b-a)}'
  [ -n "$err" ] && echo "   $err"
}
for round in 1 2; do
  echo "round $round"
  t "rain 2880 H.264 (229 Mb/s)" $D/media/07-rain.mp4 h264parse v4l2slh264dec 420
  t "rain 2880 H.265 (152 Mb/s)" $H/rain-h265.mp4 h265parse v4l2slh265dec 420
  t "rain 1472 H.264 (155 Mb/s)" $H/rain-1472-h264.mp4 h264parse v4l2slh264dec 420
  t "wake 2880 H.264 (71 Mb/s)" $D/media/02-wake.mp4 h264parse v4l2slh264dec 595
  t "wake 2880 H.265 (63 Mb/s)" $H/wake-h265.mp4 h265parse v4l2slh265dec 595
done
for f in rain-h265 wake-h265; do
  gst-launch-1.0 -q filesrc location=$H/$f.mp4 ! qtdemux ! h265parse ! v4l2slh265dec ! video/x-raw,format=NV12 ! identity eos-after=60 ! checksumsink hash=0 2>/dev/null | awk '{print $NF}' > /tmp/$f.go-md5.txt
  echo "$f: $(wc -l < /tmp/$f.go-md5.txt) frames hashed"
done
