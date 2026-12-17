#!/bin/bash
# Read-only watcher for the Go's slideshow (weather step 5). Writes nothing on the Go.
#   ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'bash -s 330' < watch-go.sh > watch.log
# Every 50 ms: the .mp4 the player has open. At each change of clip it prints the Go's UTC time,
# the clip, and for the clip just ended: seconds open, GPU jobs / 2 per second (frames drawn) and
# decoder interrupts per second (feature 5's measures). It also notes rewinds and a second player.
D=${1:-300}
P=$(pgrep -x lkg-player | head -1)
[ -n "$P" ] || { echo "no lkg-player running"; exit 1; }
echo "player pid $P, exe $(sha256sum /proc/$P/exe | cut -c1-16)"
jobs() { awk '/panfrost-job/{print $2}' /proc/interrupts; }
dec() { awk '/video-codec/{print $2}' /proc/interrupts; }
now() { date -u +%s.%N | cut -c1-14; }
end=$(( $(date +%s) + D )); lf=""; lp=0; t0=""; j0=0; d0=0; n=0
while [ "$(date +%s)" -lt "$end" ]; do
  kill -0 "$P" 2>/dev/null || { echo "$(date -u +%T) player $P ended"; break; }
  f=""; pos=0
  for fd in /proc/$P/fd/*; do
    t=$(readlink "$fd" 2>/dev/null) || continue
    case "$t" in *.mp4) f=$t; pos=$(awk '/^pos:/{print $2}' /proc/$P/fdinfo/${fd##*/} 2>/dev/null);; esac
  done
  if [ "$f" != "$lf" ]; then
    t=$(now); j=$(jobs); d=$(dec)
    if [ -n "$t0" ] && [ -n "$lf" ]; then
      awk -v a="$t0" -v b="$t" -v j="$((j - j0))" -v d="$((d - d0))" -v f="${lf##*/}" 'BEGIN{s=b-a; printf "   %s: open %.2f s, drawn %.2f/s, decoded %.2f/s\n", f, s, j/2/s, d/s}'
    fi
    echo "$(date -u +%T.%N | cut -c1-12) open ${f##*/}"
    lf=$f; t0=$t; j0=$j; d0=$d; lp=${pos:-0}
  elif [ -n "$pos" ] && [ "$pos" -lt "$lp" ]; then
    echo "$(date -u +%T.%N | cut -c1-12) rewind ${f##*/}"; lp=$pos
  else
    lp=${pos:-0}
  fi
  n=$((n + 1))
  [ $((n % 40)) = 0 ] && [ "$(pgrep -c -x lkg-player)" != 1 ] && echo "$(date -u +%T) lkg-player processes: $(pgrep -c -x lkg-player)"
  sleep 0.05
done
echo "end $(date -u +%T); lkg-player processes: $(pgrep -c -x lkg-player); MemAvailable $(awk '/MemAvailable/{print $2}' /proc/meminfo) kB"
