#!/bin/bash
# bright.sh <clip>: mean luma (0..255) of every frame, then a summary (min, max, frames above the median by 5+)
/opt/homebrew/bin/ffmpeg -hide_banner -loglevel error -i "$1" -vf "scale=360:320,signalstats,metadata=print:key=lavfi.signalstats.YAVG:file=-" -f null - | awk -F= '/YAVG/{print $2}' > "$1.yavg"
python3 - "$1.yavg" <<'PY'
import sys, statistics
y=[float(l) for l in open(sys.argv[1])]
med=statistics.median(y)
lit=[i for i,v in enumerate(y) if v>med+5]
print(f"frames {len(y)}, mean luma min {min(y):.1f} median {med:.1f} max {max(y):.1f}; per second: " + " ".join(f"{statistics.mean(y[i:i+30]):.1f}" for i in range(0,len(y),30)))
print("frames 5+ above the median:", lit[:60])
PY
