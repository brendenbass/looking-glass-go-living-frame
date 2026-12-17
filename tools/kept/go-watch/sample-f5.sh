#!/bin/bash
# Read-only sampler for feature 5 (writes nothing on the Go). Run from the Mac:
#   ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'bash -s 120' < sample-f5.sh > sample.log
# About once a second: Go UTC time, slideshow index, interrupts a second of the video decoder
# (1c0e000.video-codec: one per decoded frame) and of the GPU's job queue (panfrost-job),
# the video memory pool's free space (CmaFree), MemAvailable, the player's decoder buffers
# (count x size), its GPU shared memory (frames imported for the graphics route), and the
# number of lkg-player processes (a second one would be preparing).
D=${1:-120}
P=$(pgrep -x lkg-player | head -1)
[ -n "$P" ] || { echo "no lkg-player running"; exit 1; }
PL=$(tr '\0' '\n' < /proc/$P/cmdline | sed -n '/^--playlist$/{n;p}')
echo "player pid $P, exe $(sha256sum /proc/$P/exe | cut -c1-16)"
nl -v0 "$PL" | sed 's#/home/lkg/data/media/##'
gpu_fd=""; best=-1
for fd in /proc/$P/fd/*; do
  m=$(awk '/^drm-driver:/{p=($2=="panfrost")} /^drm-total-memory:/{if(p) print $2+0}' /proc/$P/fdinfo/${fd##*/} 2>/dev/null)
  [ -n "$m" ] && [ "$m" -gt "$best" ] && { best=$m; gpu_fd=${fd##*/}; }
done
irq() { awk '/video-codec/{v=$2+$3+$4+$5} /panfrost-job/{g=$2+$3+$4+$5} END{print v, g}' /proc/interrupts; }
read v0 g0 < <(irq); t0=$(date +%s.%N)
end=$(( $(date +%s) + D ))
while [ "$(date +%s)" -lt "$end" ]; do
  sleep 1
  read v g < <(irq); t=$(date +%s.%N)
  i=$(cat "$PL.current" 2>/dev/null)
  bufs=$(for fd in /proc/$P/fd/*; do
      case "$(readlink $fd 2>/dev/null)" in *dmabuf*)
        awk '/^exp_name:/{e=$2} /^size:/{s=$2} END{if (e ~ /videobuf2/) print s}' /proc/$P/fdinfo/${fd##*/};; esac
    done | sort | uniq -c | awk '{printf "%dx%d ", $1, $2}')
  sh=$([ -n "$gpu_fd" ] && awk '/^drm-shared-memory:/{print $2 $3}' /proc/$P/fdinfo/$gpu_fd 2>/dev/null)
  awk -v t="$t" -v t0="$t0" -v v="$v" -v v0="$v0" -v g="$g" -v g0="$g0" -v i="$i" \
      -v cma="$(awk '/^CmaFree/{print $2}' /proc/meminfo)" \
      -v ma="$(awk '/^MemAvailable/{print $2}' /proc/meminfo)" \
      -v np="$(pgrep -c -x lkg-player)" -v bufs="$bufs" -v sh="$sh" \
      'BEGIN{dt=t-t0; printf "%s idx=%s dec=%.1f/s gpujob=%.1f/s cmafree=%.1fMB memavail=%dMB players=%d gpushared=%s bufs=%s\n",
        strftime("%T", int(t), 1) sprintf(".%02d", (t-int(t))*100), i, (v-v0)/dt, (g-g0)/dt, cma/1024, ma/1024, np, sh, bufs}'
  v0=$v; g0=$g; t0=$t
done
