#!/bin/bash
# Copies files to a held/h265-*/ folder on the Go (as .part, then renamed) and checks each MD5.
# Usage: copy-to-go.sh <h265-folder-name> <file>...
set -euo pipefail
NAME="$1"; shift
case "$NAME" in h265-*) ;; *) echo "folder must be h265-*" >&2; exit 2 ;; esac
DEST=/home/lkg/data/held/$NAME
K=(-i "$HOME/.ssh/living_frame_go" -o ConnectTimeout=10 -o BatchMode=yes)
ssh "${K[@]}" lkg@lkg.local "mkdir -p $DEST"
for f in "$@"; do
  b=$(basename "$f")
  scp -q "${K[@]}" "$f" "lkg@lkg.local:$DEST/$b.part"
  remote=$(ssh "${K[@]}" lkg@lkg.local "cd $DEST && mv '$b.part' '$b' && md5sum '$b'" | cut -d' ' -f1)
  local_sum=$(md5 -q "$f")
  if [ "$remote" = "$local_sum" ]; then echo "$b: copied, md5 $local_sum"; else echo "$b: MD5 MISMATCH ($remote vs $local_sum)"; fi
done
