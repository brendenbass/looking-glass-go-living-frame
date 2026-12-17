#!/bin/bash
# Removes the "Go Frame" helper's LaunchAgent: it stops, and does not start at login any more.
# The Home tile then shows "No Response". The Go's screen is left as it is (if it is dark, a button
# on the Go lights it again). The pairing folder and the log are kept, so installing again later
# needs no new pairing.
#   bash homekit/go-frame/uninstall.sh
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
LABEL="com.livingframe.go-frame-home"
DEST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
  launchctl bootout "$DOMAIN/$LABEL" && echo "Stopped and unloaded $LABEL."
else
  echo "$LABEL was not loaded."
fi
if [ -f "$DEST" ]; then
  rm -f "$DEST" && echo "Removed $DEST."
else
  echo "No $DEST to remove."
fi
echo "Kept: the pairing folder ($HOME/Library/Application Support/living-frame/go-frame-home/) and the log ($HOME/Library/Logs/living-frame/go-frame-home.log)."
echo "To forget the pairing for good: remove the \"Go Frame\" tile in the Home app, then delete that folder by hand."
echo "Install again: bash $HERE/install.sh"
