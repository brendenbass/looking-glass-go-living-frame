#!/bin/bash
# Read-only watcher for the Go's slideshow (feature 4, phase B). Writes nothing on the Go.
# Run from the Mac:
#   ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'bash -s 300' < measure-go.sh > measure.log
# Every 50 ms it reads: the slideshow index (<playlist>.current), the newest .mp4 the
# player has open and that file's read position. It prints a line at each change of index
# or file, and at each rewind (read position falling back), with the Go's UTC time.
# At each change it also prints the player's GPU "shared" memory (panfrost fdinfo):
# imported video frames show up there when a clip is drawn by the graphics route (mode 4);
# with the video layer (mode 5) it should stay low [indicator, not proof].
# Every second it checks how many lkg-player processes run (a second one = preparing).
D=${1:-300}
P=$(pgrep -x lkg-player | head -1)
[ -n "$P" ] || { echo "no lkg-player running"; exit 1; }
PL=$(tr '\0' '\n' < /proc/$P/cmdline | sed -n '/^--playlist$/{n;p}')
echo "player pid $P, exe $(sha256sum /proc/$P/exe | cut -c1-16), playlist $PL"
nl -v0 "$PL" | sed 's#/home/lkg/data/media/##'
gpu_fd=""; best=-1   # the panfrost client holding the most memory is the renderer's
for fd in /proc/$P/fd/*; do
  m=$(awk '/^drm-driver:/{p=($2=="panfrost")} /^drm-total-memory:/{if(p) print $2+0}' /proc/$P/fdinfo/${fd##*/} 2>/dev/null)
  [ -n "$m" ] && [ "$m" -gt "$best" ] && { best=$m; gpu_fd=${fd##*/}; }
done
gpu() { [ -n "$gpu_fd" ] && awk '/^drm-shared-memory:/{printf "gpu-shared=%s%s", $2, $3}' /proc/$P/fdinfo/$gpu_fd 2>/dev/null; }
end=$(( $(date +%s) + D )); li=""; lf=""; lp=0; n=0; lw=1
while [ "$(date +%s)" -lt "$end" ]; do
  kill -0 "$P" 2>/dev/null || { echo "$(date -u +%T.%N | cut -c1-12) player $P ended"; break; }
  i=$(cat "$PL.current" 2>/dev/null); f=""; pos=0
  for fd in /proc/$P/fd/*; do
    t=$(readlink "$fd" 2>/dev/null) || continue
    case "$t" in *.mp4) f=$t; pos=$(awk '/^pos:/{print $2}' /proc/$P/fdinfo/${fd##*/} 2>/dev/null);; esac
  done
  now=$(date -u +%T.%N | cut -c1-12)
  if [ "$i" != "$li" ] || [ "$f" != "$lf" ]; then
    echo "$now index=$i file=${f##*/} $(gpu)"; li=$i; lf=$f; lp=${pos:-0}
  elif [ -n "$pos" ] && [ "$pos" -lt "$lp" ]; then
    echo "$now rewind ${f##*/}"; lp=$pos
  else
    lp=${pos:-0}
  fi
  n=$((n + 1))
  if [ $((n % 20)) = 0 ]; then
    w=$(pgrep -c -x lkg-player)
    [ "$w" != "$lw" ] && echo "$now lkg-player processes: $w"; lw=$w
  fi
  sleep 0.05
done
echo "end $(date -u +%T); lkg-player processes: $(pgrep -c -x lkg-player)"
