#!/bin/bash
# Installs the "Go Frame" helper as a LaunchAgent: it then runs all the time (from login, and again
# if it stops), so Apple Home can switch the Looking Glass Go's screen.
# This is a standing setting on the Mac: the owner runs this script, nobody else.
#   bash homekit/go-frame/install.sh
# Safe to run again (it replaces the installed copy). Undo: bash homekit/go-frame/uninstall.sh
# Then add it to Home with the code from: bash homekit/go-frame/show-code.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
HOMEKIT="$(cd "$HERE/.." && pwd)"
LABEL="com.livingframe.go-frame-home"
DEST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"
LOGDIR="$HOME/Library/Logs/living-frame"
LOG="$LOGDIR/go-frame-home.log"
PORT=51827

NODE="$(command -v node || true)"
[ -z "$NODE" ] && [ -x /opt/homebrew/bin/node ] && NODE=/opt/homebrew/bin/node
[ -z "$NODE" ] && [ -x /usr/local/bin/node ] && NODE=/usr/local/bin/node
[ -n "$NODE" ] && [ -x "$NODE" ] || { echo "node was not found (looked in PATH, /opt/homebrew/bin and /usr/local/bin)." >&2; exit 1; }
"$NODE" -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 26 ? 0 : 1)' || { echo "$NODE is Node $("$NODE" --version); the helper needs Node 26 or newer." >&2; exit 1; }
for p in "$HOMEKIT" "$NODE" "$LOG"; do
  case "$p" in *'|'*|*'&'*|*'<'*|*'>'*) echo "unexpected character in $p" >&2; exit 1;; esac
done
[ -d "$HOMEKIT/node_modules/hap-nodejs" ] || { echo "homekit/node_modules is missing: run 'npm install' in $HOMEKIT first." >&2; exit 1; }
[ -f "$HOME/.ssh/living_frame_go" ] || echo "warning: ~/.ssh/living_frame_go is missing; the helper will not reach the Go (Home shows \"No Response\")." >&2

# An older copy may be loaded: take it out first (no error if it is not).
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
if lsof -nP -iTCP:"$PORT" -sTCP:LISTEN >/dev/null 2>&1; then
  echo "warning: something already listens on port $PORT; the helper will keep restarting until it is free (see the log)." >&2
fi

mkdir -p "$LOGDIR" "$HOME/Library/LaunchAgents"
TMP="$(mktemp "$HOME/Library/LaunchAgents/.$LABEL.XXXXXX")"
sed -e "s|__NODE__|$NODE|g" -e "s|__HOMEKIT__|$HOMEKIT|g" -e "s|__LOG__|$LOG|g" "$HERE/$LABEL.plist" > "$TMP"
plutil -lint "$TMP" >/dev/null || { rm -f "$TMP"; echo "the filled-in plist is not valid" >&2; exit 1; }
if grep -q '__[A-Z]*__' "$TMP"; then rm -f "$TMP"; echo "the filled-in plist still has a placeholder" >&2; exit 1; fi

mv "$TMP" "$DEST"
launchctl bootstrap "$DOMAIN" "$DEST"

echo "Installed $DEST"
echo "  node:     $NODE"
echo "  runs:     $HOMEKIT/src/goFrame/main.ts (always; started again if it stops)"
echo "  log:      $LOG"
echo "  pairing:  $HOME/Library/Application Support/living-frame/go-frame-home/ (made at its first start)"
echo "Next, in about ten seconds: bash $HERE/show-code.sh   (shows the setup code for the Home app)"
echo "Restart it:  launchctl kickstart -k $DOMAIN/$LABEL"
echo "Remove it:   bash $HERE/uninstall.sh"
