#!/bin/bash
# For the owner, on the Mac, in your own Terminal window:
#
#   bash homekit/go-frame/on-go/show-code.sh
#
# Shows the setup code of "Go Frame Direct" (the helper running ON THE GO) while it is not paired
# yet, and the steps to add it in the Home app. It runs the helper's own code display on the Go over
# ssh with a terminal (-t): the code goes only to your Terminal, never to a file or a log. Once the
# tile is paired it no longer shows the code. It changes nothing on the Go. It uses the installed
# helper (/var/lib/lkg/config/go-frame-home, install-on-go.sh) when there is one, else the trial's.
set -euo pipefail
[ -t 0 ] && [ -t 1 ] || { echo "Run this in your own Terminal window: the setup code is shown only there." >&2; exit 1; }
exec /usr/bin/ssh -t -i "$HOME/.ssh/living_frame_go" -o BatchMode=yes -o ConnectTimeout=5 lkg@lkg.local '
  G=/var/lib/lkg/config/go-frame-home; N=/usr/local/lib/go-frame-home/node
  if [ -f "$G/go-frame.env" ] && [ -x "$N" ]; then
    cd "$G" || exit 1
  else
    cd /home/lkg/data/go-frame-home 2>/dev/null || { echo "The helper is not on the Go (push.sh)."; exit 1; }
    [ -x "$N" ] || N=/home/lkg/go-frame-trial/node
    [ -x "$N" ] || { echo "Node is not on the Go (after a restart: bash homekit/go-frame/on-go/trial.sh node)."; exit 1; }
  fi
  set -a; . ./go-frame.env; set +a
  exec "$N" app/homekit/src/goFrame/showCode.ts'
