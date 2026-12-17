# Runs on the Go (bash -s). Feeds sidecars with various "repeat" values to the
# installed player's --prerender-item. No media file exists next to them, so the
# player parses the sidecar, then stops with "Media file ... not found": nothing
# is prepared, the screen and the real cache are not touched. Everything is in /tmp.
T=/tmp/repeat-test; rm -rf $T; mkdir -p $T/cache
base='"movie": true, "quilt_settings": {"viewX": 8, "viewY": 6, "viewTotal": 48, "aspect": 0.5625}'
i=0
for v in 'absent' '3' '1' '1e1' '0' '-2' '2.5' '"3"' 'true' 'null' 'nested'; do
  i=$((i+1)); f=$T/t$i.mp4.json
  case "$v" in
    absent) echo "{ $base }" > $f ;;
    nested) echo "{ \"movie\": true, \"quilt_settings\": {\"viewX\": 8, \"viewY\": 6, \"repeat\": 0} }" > $f ;;
    *) echo "{ $base, \"repeat\": $v }" > $f ;;
  esac
  out=$(/home/lkg/bin/lkg-player --prerender-item $f --calibration /run/lkg/visual.json --cache-dir $T/cache 2>&1); rc=$?
  warn=$(echo "$out" | grep -c "ignoring invalid repeat")
  printf "repeat=%-7s exit=%s warning=%s | %s\n" "$v" "$rc" "$warn" "$(echo "$out" | tail -1 | cut -c1-90)"
done
ls -A $T/cache | wc -l | sed 's/^/files written to test cache: /'
rm -rf $T
