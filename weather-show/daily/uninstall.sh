#!/bin/bash
# Removes the daily weather show job's LaunchAgent: no more 05:00 runs. A run under way is stopped
# (the Go keeps the show it has). Logs, state and renders in this folder are kept.
#   bash weather-show/daily/uninstall.sh
set -uo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
LABEL="com.livingframe.weather-daily"
DEST="$HOME/Library/LaunchAgents/$LABEL.plist"
DOMAIN="gui/$(id -u)"

if launchctl print "$DOMAIN/$LABEL" >/dev/null 2>&1; then
  launchctl bootout "$DOMAIN/$LABEL" && echo "Unloaded $LABEL."
else
  echo "$LABEL was not loaded."
fi
if [ -f "$DEST" ]; then
  rm -f "$DEST" && echo "Removed $DEST."
else
  echo "No $DEST to remove."
fi
echo "Kept: $HERE/logs/, $HERE/state/, $HERE/renders/ (delete them by hand if wanted)."
