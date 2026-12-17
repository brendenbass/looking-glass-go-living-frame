# Runs on the Go (bash -s). Read-only. Arg 1: seconds to run.
# Prints a line when the slideshow index or the open cache file changes ("switch"),
# and when the read position in the open cache file jumps back by more than half
# the file ("rewind"), i.e. the same clip starting again.
DUR=${1:-60}
C=/home/lkg/data/cache
P=$(pgrep -x lkg-player | head -1)
CUR=$(ls $C/.slideshow-*.current | head -1)
echo "player pid=$P exe=$(sha256sum /proc/$P/exe | cut -c1-16) status=$CUR"
end=$(( $(date +%s) + DUR )); last=""; lastpos=0
while [ $(date +%s) -lt $end ]; do
  idx=$(cat "$CUR" 2>/dev/null)
  fdl=$(find /proc/$P/fd -lname "$C/*.mp4" -printf "%f %l\n" 2>/dev/null | head -1)
  fd=${fdl%% *}; open=${fdl#* }; open=${open##*/}
  pos=0; [ -n "$fd" ] && pos=$(awk '/^pos:/{print $2}' /proc/$P/fdinfo/$fd 2>/dev/null)
  s="idx=$idx open=${open:-none}"
  now=$(date +%T.%3N)
  if [ "$s" != "$last" ]; then echo "$now switch $s"; last="$s"; lastpos=${pos:-0}
  elif [ -n "$pos" ] && [ "$pos" -lt $(( lastpos / 2 )) ]; then echo "$now rewind $s pos=$pos"; lastpos=$pos
  else lastpos=${pos:-$lastpos}; fi
  sleep 0.05
done
echo "load: $(cut -d' ' -f1-3 /proc/loadavg)  player: $(ps -o pcpu=,etime= -p $P)"
ls $C/*.mp4 | sed 's|.*/||' | tr '\n' ' '; echo
