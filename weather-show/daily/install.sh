#!/bin/bash
# Installs the daily weather show job as a LaunchAgent: it then runs every day at 05:00.
# This is a standing setting on the Mac: the owner runs this script, nobody else.
#   bash weather-show/daily/install.sh
# Safe to run again (it replaces the installed copy). Undo: bash weather-show/daily/uninstall.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
LABEL="com.livingframe.weather-daily"
DEST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

NODE="$(command -v node || true)"
[ -n "$NODE" ] && [ -x "$NODE" ] || { echo "node was not found on PATH; install Node or run from a Terminal where 'node' works." >&2; exit 1; }
for p in "$HERE" "$ROOT" "$NODE"; do
  case "$p" in *'|'*|*'&'*|*'<'*|*'>'*) echo "unexpected character in $p" >&2; exit 1;; esac
done
[ -f "$HOME/.ssh/living_frame_go" ] || echo "warning: ~/.ssh/living_frame_go is missing; runs will fail at the Go check." >&2

mkdir -p "$HERE/logs" "$HOME/Library/LaunchAgents"
TMP="$(mktemp "$HOME/Library/LaunchAgents/.$LABEL.XXXXXX")"
sed -e "s|__NODE__|$NODE|g" -e "s|__DAILY__|$HERE|g" -e "s|__ROOT__|$ROOT|g" "$HERE/$LABEL.plist" > "$TMP"
plutil -lint "$TMP" >/dev/null || { rm -f "$TMP"; echo "the filled-in plist is not valid" >&2; exit 1; }

# An older copy may be loaded: take it out first (no error if it is not).
launchctl bootout "$DOMAIN/$LABEL" 2>/dev/null || true
mv "$TMP" "$DEST"
launchctl bootstrap "$DOMAIN" "$DEST"

echo "Installed $DEST"
echo "  node:  $NODE"
echo "  runs:  every day at 05:00 ($HERE/run.mjs)"
echo "  logs:  $HERE/logs/"
echo "Run it once now:      launchctl kickstart $DOMAIN/$LABEL"
echo "Stop a run under way: launchctl kill TERM $DOMAIN/$LABEL"
echo "Remove it:            bash $HERE/uninstall.sh"
