#!/bin/bash
# usage: push.sh <go dir> <file>...   copies each file to <go dir>/.<name>.part, checks md5, prints MB and seconds.
set -u
D="$1"; shift
K=(-o BatchMode=yes -i "$HOME/.ssh/living_frame_go")
ssh "${K[@]}" lkg@lkg.local "mkdir -p '$D'" || exit 1
for f in "$@"; do
  n=$(basename "$f"); t0=$(date +%s)
  scp -q "${K[@]}" "$f" "lkg@lkg.local:$D/.$n.part" || { echo "FAIL copy $n"; exit 1; }
  t1=$(date +%s)
  a=$(md5 -q "$f"); b=$(ssh "${K[@]}" lkg@lkg.local "md5sum '$D/.$n.part' | cut -d' ' -f1")
  [ "$a" = "$b" ] && ok=ok || ok=MISMATCH
  echo "$n $(( $(stat -f %z "$f") / 1000000 )) MB $((t1 - t0)) s md5 $ok $a"
  [ "$ok" = ok ] || exit 1
done
