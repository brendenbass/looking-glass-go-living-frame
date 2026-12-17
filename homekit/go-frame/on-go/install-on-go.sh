#!/bin/bash
# Makes the Go Frame helper ("Go Frame Direct") start by itself at every power-on of the Go, from
# the Go's settings partition, keeping the trial's pairing (no new pairing in the Home app).
# UNTESTED as root (written 04 Dec 2026, step 3 of PLAN-go-frame-on-the-go.md): only --check has
# been run, as lkg. Read it before running it; the first real run is the test.
#
# For the owner, ON THE GO, after push.sh (which puts this script and the staged helper there):
#
#   ssh -i ~/.ssh/living_frame_go lkg@lkg.local 'bash /home/lkg/data/go-frame-home/install-on-go.sh --check'
#   ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/go-frame-home/install-on-go.sh'
#
# then restart the Go; the tile comes back by itself after about a minute.
#   --check    runs every check and changes nothing (needs no sudo)
#   --remove   takes Node and the service out of the permanent layer again; leaves the new home alone
#
# Where things go:
#   /var/lib/lkg/config/go-frame-home/   the helper's home, owner lkg, 0700: app/, go-frame.env,
#       helper.log, pairing/ (0700, files 0600). The settings partition: ext4, always mounted, not
#       handed over in USB-disk mode. Nothing of the installed helper stays on the data partition
#       (/home/lkg/data): the Go unmounts that for its USB-disk mode and refuses the mode while a
#       process holds it; and it is exFAT, where chmod does nothing.
#   /media/root-ro/usr/local/lib/go-frame-home/node        Node 26.3.0 (permanent layer)
#   /media/root-ro/etc/systemd/system/go-frame-home.service  and its multi-user.target.wants link
#
# In order, every check before any change, safe to run twice:
#  1. checks;  2. stops the trial helper (its recorded pid, only if that process is the helper);
#  3. Node into the permanent layer;  4. the new home, with the helper and its settings copied from
#  the staged copy (/home/lkg/data/go-frame-home), checked file by file;  5. the trial's pairing
#  carried across (never shown; a pairing already in the new home is kept);  6. the service into the
#  permanent layer, switched on. It starts nothing: the next power-on does.
set -euo pipefail
umask 022

ARCHIVE_NAME=node-v26.3.0-linux-arm64.tar.xz
ARCHIVE_SHA256=392f291d00c74644f35ec0325cd03d9d4f5a627c926213fbd05167c0cba9f977
NODE_SHA256=0b6dcfa2a9f42c90bd0ca9aeffe93e0499c67084073e57d49abdc80b22367ce1
H=/home/lkg/data/go-frame-home          # the staged copy and the trial (data partition)
CONF=/var/lib/lkg/config                # the settings partition
G=$CONF/go-frame-home                   # the installed helper's home
RO=/media/root-ro
NODE_DIR=$RO/usr/local/lib/go-frame-home
UNIT=go-frame-home.service
UNIT_DIR=$RO/etc/systemd/system
WANTS=$UNIT_DIR/multi-user.target.wants
MAIN=app/homekit/src/goFrame/main.ts
ENV_SRC=$H/go-frame-installed.env

say() { echo "install-on-go: $*"; }
TRIAL_STOPPED=""
die() {
  echo "install-on-go: STOP: $*" >&2
  [ -z "$TRIAL_STOPPED" ] || echo "install-on-go: the trial helper was stopped; on the Mac, bash homekit/go-frame/on-go/trial.sh start brings it back for now" >&2
  exit 1
}
PROBLEMS=0
problem() { echo "install-on-go: problem: $*" >&2; PROBLEMS=$((PROBLEMS + 1)); }
sum() { sha256sum "$1" | cut -d' ' -f1; }
count_files() { find "$1" -type f | wc -l; }
# One checksum over a folder's file names and contents. Only ever compared, never shown.
tree_sum() { (cd "$1" && find . -type f -print0 | LC_ALL=C sort -z | xargs -0 -r sha256sum | sha256sum | cut -d' ' -f1); }
# The trial helper: the given pid runs main.ts from the trial's folder.
is_trial_helper() {
  local p=$1 cmd cwd
  case "$p" in "" | *[!0-9]*) return 1 ;; esac
  cmd=$(tr '\0' ' ' < "/proc/$p/cmdline" 2>/dev/null) || return 1
  cwd=$(readlink "/proc/$p/cwd" 2>/dev/null) || return 1
  case "$cmd" in *"$MAIN"*) ;; *) return 1 ;; esac
  [ "$cwd" = "$H" ]
}

MODE=install
case "${1:-}" in
  "") ;;
  --check) MODE=check ;;
  --remove) MODE=remove ;;
  *) die "use: install-on-go.sh [--check | --remove]" ;;
esac
[ $# -le 1 ] || die "use: install-on-go.sh [--check | --remove]"

# ---- 1. Checks (nothing changes before all of them pass) ----
if [ "$(id -u)" != 0 ]; then
  if [ "$MODE" = check ]; then say "note: not root; every check still runs, but the install itself needs sudo"
  else problem "run it with sudo"; fi
fi
case "$(findmnt -n -o OPTIONS / 2>/dev/null)" in *"lowerdir=$RO"*) ;; *) problem "/ is not an overlay on $RO" ;; esac
[ -d "$UNIT_DIR" ] || problem "$UNIT_DIR is missing"

NODE_OK=""; TRIAL_PID=""; G_PAIRED=0; SRC_PAIRED=0
if [ "$MODE" != remove ]; then
  # The settings partition: mounted, ext4, writable.
  if mountpoint -q "$CONF" && [ "$(findmnt -n -o FSTYPE "$CONF")" = ext4 ]; then
    case ",$(findmnt -n -o OPTIONS "$CONF")," in *,rw,*) ;; *) problem "$CONF is not mounted writable" ;; esac
  else
    problem "$CONF is not the mounted ext4 settings partition"
  fi
  [ "$(id -u lkg 2>/dev/null)" = 1000 ] && [ "$(id -g lkg 2>/dev/null)" = 1000 ] || problem "user lkg is not uid/gid 1000"

  # Node: already installed, or the checked archive is there.
  if [ "$(sum "$NODE_DIR/node" 2>/dev/null || true)" = "$NODE_SHA256" ]; then
    NODE_OK=1
  elif [ ! -f "$H/dist/$ARCHIVE_NAME" ]; then
    problem "no Node archive at $H/dist/$ARCHIVE_NAME (on the Mac: trial.sh node copies it there)"
  elif [ "$(sum "$H/dist/$ARCHIVE_NAME")" != "$ARCHIVE_SHA256" ]; then
    problem "$H/dist/$ARCHIVE_NAME does not have the checked checksum"
  fi

  # The staged service file and settings: the new home's paths, nothing on the data partition.
  if [ ! -f "$H/$UNIT" ]; then
    problem "no $H/$UNIT (push.sh copies it there)"
  elif ! grep -qx "ExecStart=/usr/local/lib/go-frame-home/node $G/$MAIN" "$H/$UNIT"; then
    problem "$H/$UNIT is not the expected service file (an old one? push.sh)"
  elif grep -q '^[^#]*/home/lkg/data' "$H/$UNIT"; then
    problem "$H/$UNIT still uses the data partition"
  fi
  if [ ! -f "$ENV_SRC" ]; then
    problem "no $ENV_SRC (push.sh copies it there)"
  elif ! grep -qx "GO_FRAME_PERSIST_DIR=$G/pairing" "$ENV_SRC" || ! grep -qx "GO_FRAME_LOG_FILE=$G/helper.log" "$ENV_SRC"; then
    problem "$ENV_SRC does not point at $G"
  elif grep -q '^[^#]*/home/lkg/data' "$ENV_SRC"; then
    problem "$ENV_SRC still uses the data partition"
  fi

  # The staged helper: complete (every listed file there with its checksum), and room for it.
  if [ ! -f "$H/$MAIN" ] || [ ! -f "$H/app/.app.sha256" ]; then
    problem "the staged helper is missing in $H/app (push.sh)"
  elif ! (cd "$H/app" && sha256sum -c --quiet --strict .app.sha256 > /dev/null 2>&1); then
    problem "the staged helper in $H/app is incomplete or changed (push.sh again)"
  else
    need=$(( $(du -sk --apparent-size "$H/app" | cut -f1) * 2 + 20480 ))
    free=$(df -Pk "$CONF" | awk 'NR == 2 { print $4 }')
    [ "$free" -gt "$need" ] || problem "only ${free} KB free on $CONF; ${need} KB wanted"
  fi

  # The new home, if it exists already: a real folder; its pairing kept if it holds one.
  if [ -L "$G" ] || { [ -e "$G" ] && [ ! -d "$G" ]; }; then
    problem "$G exists but is not a folder"
  elif [ -d "$G" ]; then
    [ ! -L "$G/pairing" ] || problem "$G/pairing is a link"
    [ ! -L "$G/app" ] || problem "$G/app is a link"
    if [ -d "$G/pairing" ] && [ ! -L "$G/pairing" ]; then
      G_PAIRED=$(count_files "$G/pairing") || problem "cannot read $G/pairing (owner?)"
    fi
  fi

  # The trial's pairing, to carry across.
  [ ! -L "$H/pairing" ] || problem "$H/pairing is a link"
  if [ -d "$H/pairing" ] && [ ! -L "$H/pairing" ]; then SRC_PAIRED=$(count_files "$H/pairing"); fi

  # The trial helper: stopped in step 2 if it runs.
  p=$(cat "$H/helper.pid" 2>/dev/null || true)
  if is_trial_helper "$p"; then TRIAL_PID=$p
  elif [ -n "$p" ] && [ -d "/proc/$p" ]; then say "note: $H/helper.pid names pid $p, which is not the trial helper; left alone"; fi
fi

[ "$PROBLEMS" = 0 ] || die "$PROBLEMS problem(s) above; nothing was changed"

if [ "$MODE" = check ]; then
  say "every check passed; nothing was changed. The install would:"
  [ -z "$TRIAL_PID" ] || say "  stop the trial helper (pid $TRIAL_PID)"
  [ -n "$NODE_OK" ] && say "  leave Node as it is (already installed)" || say "  install Node 26.3.0 in $NODE_DIR"
  [ -d "$G" ] && say "  update $G" || say "  make $G (lkg, 0700) and copy the helper and its settings into it"
  if [ "$G_PAIRED" -gt 0 ]; then say "  keep the pairing already in $G ($G_PAIRED files)"
  elif [ "$SRC_PAIRED" -gt 0 ]; then say "  carry the trial's pairing across ($SRC_PAIRED files)"
  else say "  carry no pairing (none in the trial): the tile would need pairing after the restart"; fi
  say "  install and switch on $UNIT in the permanent layer"
  systemctl is-active --quiet "$UNIT" 2>/dev/null && say "note: $UNIT runs now; new files take effect when it restarts"
  exit 0
fi

# ---- 2. Stop the trial helper ----
if [ "$MODE" = install ] && [ -n "$TRIAL_PID" ] && is_trial_helper "$TRIAL_PID"; then
  kill -TERM "$TRIAL_PID"
  for _ in $(seq 1 40); do kill -0 "$TRIAL_PID" 2> /dev/null || break; sleep 0.25; done
  kill -0 "$TRIAL_PID" 2> /dev/null && die "the trial helper (pid $TRIAL_PID) did not stop within 10 s; nothing else was changed"
  TRIAL_STOPPED=1
  rm -f "$H/helper.pid"
  say "stopped the trial helper (pid $TRIAL_PID); the tile says No Response until the Go restarts"
fi

# The permanent layer, writable for steps 3 and 6 (and --remove), read-only again at the end.
WAS_RO=0
case ",$(findmnt -n -o OPTIONS "$RO")," in
  *,ro,*)
    WAS_RO=1
    mount -o remount,rw "$RO"
    trap 'sync; if mount -o remount,ro "$RO" 2>/dev/null; then say "$RO is read-only again"; else say "$RO stays writable until the next power-on (mount busy); harmless, everything is saved"; fi' EXIT
    ;;
esac

if [ "$MODE" = remove ]; then
  rm -f "$WANTS/$UNIT" "$UNIT_DIR/$UNIT"
  rm -rf "$NODE_DIR"
  sync
  say "removed from the permanent layer: $UNIT and Node; both are gone after the next restart of the Go"
  systemctl is-active --quiet "$UNIT" 2>/dev/null && say "it still runs until then (to stop it now: sudo systemctl stop $UNIT)"
  say "left alone: $G (the helper, its settings, log and pairing)."
  say "to delete it by hand, after removing the tile in the Home app: sudo rm -rf $G"
  exit 0
fi

# ---- 3. Node ----
mkdir -p "$NODE_DIR"
if [ -z "$NODE_OK" ]; then
  tar -xJOf "$H/dist/$ARCHIVE_NAME" node-v26.3.0-linux-arm64/bin/node > "$NODE_DIR/.node.new"
  [ "$(sum "$NODE_DIR/.node.new")" = "$NODE_SHA256" ] || { rm -f "$NODE_DIR/.node.new"; die "bin/node's checksum differs after unpacking"; }
  chown root:root "$NODE_DIR/.node.new"
  chmod 755 "$NODE_DIR/.node.new"
  mv -f "$NODE_DIR/.node.new" "$NODE_DIR/node"
  say "installed Node 26.3.0 in $NODE_DIR"
else
  say "Node was already installed"
fi

# ---- 4. The new home: the helper and its settings ----
if [ ! -d "$G" ]; then
  install -d -o lkg -g lkg -m 700 "$G"
  say "made $G (lkg, 0700)"
else
  chown lkg:lkg "$G"
  chmod 700 "$G"
fi
n=$(cd "$H/app" && find . -type f | wc -l)
if [ -f "$G/app/.app.sha256" ] && cmp -s "$H/app/.app.sha256" "$G/app/.app.sha256" \
  && (cd "$G/app" && sha256sum -c --quiet --strict .app.sha256 > /dev/null 2>&1); then
  say "the helper's files were already in place in $G/app"
else
  rm -rf "$G/.app.new"
  cp -R "$H/app" "$G/.app.new"
  (cd "$G/.app.new" && sha256sum -c --quiet --strict .app.sha256 > /dev/null 2>&1) \
    && [ "$(cd "$G/.app.new" && find . -type f | wc -l)" = "$n" ] \
    || { rm -rf "$G/.app.new"; die "the copy in $G differs from the staged helper; removed the copy"; }
  chown -R lkg:lkg "$G/.app.new"
  rm -rf "$G/app.old"
  [ ! -d "$G/app" ] || mv "$G/app" "$G/app.old"
  mv "$G/.app.new" "$G/app"
  rm -rf "$G/app.old"
  say "copied the helper into $G/app ($n files, each checked)"
fi
if ! cmp -s "$ENV_SRC" "$G/go-frame.env"; then
  install -o lkg -g lkg -m 600 "$ENV_SRC" "$G/.go-frame.env.new"
  mv -f "$G/.go-frame.env.new" "$G/go-frame.env"
  say "settings in $G/go-frame.env"
else
  say "the settings were already in place"
fi
if [ ! -f "$G/helper.log" ]; then
  install -o lkg -g lkg -m 600 /dev/null "$G/helper.log"
  say "made an empty log, $G/helper.log"
fi

# ---- 5. The pairing: carried across, never shown (only counted and compared) ----
if [ "$G_PAIRED" -gt 0 ]; then
  say "the new home already holds a pairing ($G_PAIRED files); left as it is"
elif [ "$SRC_PAIRED" -gt 0 ]; then
  rm -rf "$G/.pairing.new"
  (umask 077 && cp -R "$H/pairing" "$G/.pairing.new")
  chown -R lkg:lkg "$G/.pairing.new"
  find "$G/.pairing.new" -type d -exec chmod 700 {} +
  find "$G/.pairing.new" -type f -exec chmod 600 {} +
  [ "$(count_files "$G/.pairing.new")" = "$SRC_PAIRED" ] && [ "$(tree_sum "$G/.pairing.new")" = "$(tree_sum "$H/pairing")" ] \
    || { rm -rf "$G/.pairing.new"; die "the pairing's copy differs from the trial's; removed the copy (the trial's is untouched)"; }
  rm -rf "$G/pairing"   # at most an empty folder: it held no files (checked above)
  mv "$G/.pairing.new" "$G/pairing"
  say "carried the trial's pairing across ($SRC_PAIRED files, checked, not shown): no new pairing needed"
else
  say "no pairing to carry across: the installed tile starts unpaired; after the restart, pair it with show-code.sh"
fi

# ---- 6. The service, switched on in the permanent layer ----
if ! cmp -s "$H/$UNIT" "$UNIT_DIR/$UNIT"; then
  install -o root -g root -m 644 "$H/$UNIT" "$UNIT_DIR/.$UNIT.new"
  mv -f "$UNIT_DIR/.$UNIT.new" "$UNIT_DIR/$UNIT"
  say "installed $UNIT_DIR/$UNIT"
else
  say "the service file was already installed"
fi
mkdir -p "$WANTS"
if [ "$(readlink "$WANTS/$UNIT" 2>/dev/null || true)" != "/etc/systemd/system/$UNIT" ]; then
  ln -sfn "/etc/systemd/system/$UNIT" "$WANTS/$UNIT"
  say "switched $UNIT on (starts at every power-on)"
else
  say "$UNIT was already switched on"
fi
sync

# ---- Check ----
bad=0
[ "$(stat -c %U:%a "$G")" = lkg:700 ] || { say "check: $G is not lkg, 0700"; bad=1; }
if [ -d "$G/pairing" ]; then
  wrong=$(find "$G/pairing" \( -type d ! -perm 700 \) -o \( -type f ! -perm 600 \) -o ! -user lkg | wc -l)
  [ "$wrong" = 0 ] || { say "check: $wrong entries in $G/pairing are not lkg with 0700/0600"; bad=1; }
fi
(cd "$G/app" && sha256sum -c --quiet --strict .app.sha256 > /dev/null 2>&1) || { say "check: $G/app does not match its checksums"; bad=1; }
say "node:    $(sum "$NODE_DIR/node" | cut -c1-16)"
say "service: $(sum "$UNIT_DIR/$UNIT" | cut -c1-16), link -> $(readlink "$WANTS/$UNIT")"
say "home:    $G ($(stat -c '%U, %a' "$G")), helper $n files, pairing $(if [ -d "$G/pairing" ]; then count_files "$G/pairing"; else echo 0; fi) files"
[ "$WAS_RO" = 1 ] || say "note: $RO was already writable; left as it was"
[ "$bad" = 0 ] || die "the final check found the problems above"
say "done. Nothing started; restart the Go and the tile comes back by itself."
