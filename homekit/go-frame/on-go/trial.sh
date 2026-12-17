#!/bin/bash
# The by-hand trial of the Go Frame helper ON THE GO, run from the Mac. Nothing permanent: no
# password, no sudo, nothing under /media/root-ro. The pairing folder is never opened.
#
#   bash homekit/go-frame/on-go/trial.sh node     put Node in the Go's memory layer (gone at a restart)
#   bash homekit/go-frame/on-go/trial.sh start    start the helper, detached, logging to helper.log
#   bash homekit/go-frame/on-go/trial.sh status   is it running, its memory and processor time, the log's end
#   bash homekit/go-frame/on-go/trial.sh stop     stop it (SIGTERM to the pid it was started with)
#
# Once install-on-go.sh has installed the helper (its home /var/lib/lkg/config/go-frame-home and
# Node in the permanent layer), `status` shows the installed service instead, `node` and `start`
# are not needed, and `stop` explains how to stop the service (it needs sudo).
#
# Before `start`: push.sh (the helper and its settings on the data partition) and `node`.
# Node: the official 26.3.0 linux-arm64 build, checked against nodejs.org's SHASUMS256.txt on 04 Dec
# 2026. Its archive is kept in homekit/go-frame/on-go/dist/ (git-ignored); NODE_ARCHIVE=path overrides.
set -euo pipefail

ARCHIVE_NAME=node-v26.3.0-linux-arm64.tar.xz
ARCHIVE_SHA256=392f291d00c74644f35ec0325cd03d9d4f5a627c926213fbd05167c0cba9f977
NODE_SHA256=0b6dcfa2a9f42c90bd0ca9aeffe93e0499c67084073e57d49abdc80b22367ce1   # its bin/node
H=/home/lkg/data/go-frame-home
TRIAL=/home/lkg/go-frame-trial
G=/var/lib/lkg/config/go-frame-home        # the installed helper's home (install-on-go.sh)
NODE_INST=/usr/local/lib/go-frame-home/node
UNIT=go-frame-home.service

HERE=$(cd "$(dirname "$0")" && pwd)
die() { echo "trial: STOP: $*" >&2; exit 1; }
on_go() { /usr/bin/ssh -i "$HOME/.ssh/living_frame_go" -o BatchMode=yes -o ConnectTimeout=5 lkg@lkg.local "$@"; }

# Every remote script: one { } group (parsed whole before it runs), HUP and PIPE ignored.
remote() { { echo "{"; echo "trap '' HUP PIPE"; echo "set -u"; echo "H=$H; TRIAL=$TRIAL; G=$G; NODE_INST=$NODE_INST; UNIT=$UNIT; ARCHIVE_NAME=$ARCHIVE_NAME; ARCHIVE_SHA256=$ARCHIVE_SHA256; NODE_SHA256=$NODE_SHA256"; echo "$INSTALLED"; cat; echo "}"; } | on_go 'bash -s'; }

# The installed layout: the new home's settings and Node in the permanent layer.
INSTALLED='installed() { [ -f "$G/go-frame.env" ] && [ -x "$NODE_INST" ]; }'

# The pid the trial was started with, if that process is still the helper.
HELPER_PID='helper_pid() { p=$(cat "$H/helper.pid" 2>/dev/null) || return 1; case "$p" in ""|*[!0-9]*) return 1 ;; esac; tr "\0" " " < "/proc/$p/cmdline" 2>/dev/null | grep -q "app/homekit/src/goFrame/main.ts" || return 1; echo "$p"; }'

case "${1:-}" in
node)
  if [ "$(echo 'installed && echo yes || echo no' | remote)" = yes ]; then echo "trial: not needed: the helper is installed, with Node in the permanent layer"; exit 0; fi
  A=${NODE_ARCHIVE:-$HERE/dist/$ARCHIVE_NAME}
  [ -f "$A" ] || die "no $A (the checked Node archive)"
  [ "$(shasum -a 256 "$A" | cut -d' ' -f1)" = "$ARCHIVE_SHA256" ] || die "$A does not have the checked checksum"
  have=$(echo '[ "$(sha256sum "$H/dist/$ARCHIVE_NAME" 2>/dev/null | cut -d" " -f1)" = "$ARCHIVE_SHA256" ] && echo yes || echo no' | remote)
  if [ "$have" != yes ]; then
    echo "trial: copying $(($(stat -f %z "$A") / 1048576)) MB to the Go's data partition..."
    on_go "mkdir -p $H/dist && cat > $H/dist/.$ARCHIVE_NAME.part" < "$A"
    remote <<'EOF'
if [ "$(sha256sum "$H/dist/.$ARCHIVE_NAME.part" | cut -d" " -f1)" = "$ARCHIVE_SHA256" ]; then mv -f "$H/dist/.$ARCHIVE_NAME.part" "$H/dist/$ARCHIVE_NAME"; echo "trial: archive copied and checked"; else rm -f "$H/dist/.$ARCHIVE_NAME.part"; echo "trial: STOP: the copy's checksum differs; removed"; exit 1; fi
EOF
  fi
  remote <<'EOF'
mkdir -p "$TRIAL"
if [ "$(sha256sum "$TRIAL/node" 2>/dev/null | cut -d" " -f1)" != "$NODE_SHA256" ]; then
  # Only bin/node, unpacked slowly (nice) beside the show, under a temporary name.
  nice -n 19 tar -xJOf "$H/dist/$ARCHIVE_NAME" node-v26.3.0-linux-arm64/bin/node > "$TRIAL/.node.part"
  if [ "$(sha256sum "$TRIAL/.node.part" | cut -d" " -f1)" != "$NODE_SHA256" ]; then rm -f "$TRIAL/.node.part"; echo "trial: STOP: bin/node's checksum differs"; exit 1; fi
  chmod 755 "$TRIAL/.node.part" && mv -f "$TRIAL/.node.part" "$TRIAL/node"
fi
echo "trial: Node in the memory layer: $("$TRIAL/node" --version), $(du -m "$TRIAL/node" | cut -f1) MB"
EOF
  ;;
start)
  remote <<EOF
$HELPER_PID
if p=\$(helper_pid); then echo "trial: already running, pid \$p"; exit 0; fi
if systemctl is-active --quiet "\$UNIT" 2>/dev/null; then echo "trial: not needed: the installed helper runs (\$UNIT, pid \$(systemctl show -p MainPID --value "\$UNIT"))"; exit 0; fi
if installed; then echo "trial: STOP: the helper is installed: it starts at the Go's next power-on (or now, on the Go: sudo systemctl start \$UNIT)"; exit 1; fi
[ -x "\$TRIAL/node" ] || { echo "trial: STOP: no Node at \$TRIAL/node (after a restart of the Go): run trial.sh node"; exit 1; }
[ -f "\$H/app/homekit/src/goFrame/main.ts" ] && [ -f "\$H/go-frame.env" ] || { echo "trial: STOP: the helper is not on the Go: run push.sh"; exit 1; }
cd "\$H" || exit 1
set -a; . ./go-frame.env; set +a
nohup setsid "\$TRIAL/node" app/homekit/src/goFrame/main.ts >> helper.log 2>&1 < /dev/null &
echo \$! > helper.pid
sleep 4
if p=\$(helper_pid); then echo "trial: started, pid \$p"; else echo "trial: STOP: it did not stay up; the log's end:"; tail -n 5 helper.log; exit 1; fi
EOF
  ;;
status)
  remote <<EOF
$HELPER_PID
if installed; then
  what="installed helper (\$UNIT: \$(systemctl is-active "\$UNIT" 2>/dev/null))"; L=\$G/helper.log
  p=\$(systemctl show -p MainPID --value "\$UNIT" 2>/dev/null); [ "\$p" != 0 ] || p=""
  if t=\$(helper_pid); then echo "trial: note: a trial helper runs as well (pid \$t): trial.sh stop"; fi
else
  what="trial helper"; L=\$H/helper.log; p=\$(helper_pid) || p=""
fi
if [ -n "\$p" ]; then
  rss=\$(awk '/^VmRSS/ {print \$2}' /proc/\$p/status)
  set -- \$(cut -d' ' -f14,15,22 /proc/\$p/stat)
  hz=\$(getconf CLK_TCK); up=\$(cut -d' ' -f1 /proc/uptime)
  echo "trial: \$what running, pid \$p, memory \$((rss / 1024)) MB, processor \$(( (\$1 + \$2) / hz )) s in \$(awk -v u="\$up" -v s="\$3" -v hz="\$hz" 'BEGIN { printf "%d", u - s / hz }') s"
else
  echo "trial: \$what not running"
fi
echo "--- the log's last lines (\$L)"
tail -n 8 "\$L" 2>/dev/null || echo "(no log yet)"
EOF
  ;;
stop)
  remote <<EOF
$HELPER_PID
if ! p=\$(helper_pid); then
  if installed; then echo "trial: the installed helper is a service and starts again by itself; to stop it until the next power-on: ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo systemctl stop \$UNIT'"; exit 1; fi
  echo "trial: not running"; exit 0
fi
kill -TERM "\$p"
for i in \$(seq 1 40); do kill -0 "\$p" 2>/dev/null || { echo "trial: stopped (pid \$p)"; rm -f "\$H/helper.pid"; exit 0; }; sleep 0.25; done
echo "trial: pid \$p did not stop within 10 s; nothing more was done"; exit 1
EOF
  ;;
*)
  echo "use: bash homekit/go-frame/on-go/trial.sh node | start | status | stop" >&2
  exit 2
  ;;
esac
