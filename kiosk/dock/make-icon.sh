#!/bin/sh
# Rebuilds the Dock app's icon: kiosk/dock/icon-1024.png and kiosk/dock/LivingFrame.icns.
# Only needed when the picture changes; `./frame dock-app install` uses the .icns as it is.
# Needs the Command Line Tools (swift) and macOS's own sips and iconutil. Run from anywhere.
set -eu
DOCK="$(cd "$(dirname "$0")" && pwd)"
PROJECT="$(cd "$DOCK/../.." && pwd)"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

swift "$DOCK/make-icon.swift" "$PROJECT/character-lab/captures/ember/turnaround.png" "$DOCK/icon-1024.png"

SET="$TMP/LivingFrame.iconset"
mkdir "$SET"
for n in 16 32 128 256 512; do
  /usr/bin/sips -z "$n" "$n" "$DOCK/icon-1024.png" --out "$SET/icon_${n}x${n}.png" >/dev/null
  d=$((n * 2))
  /usr/bin/sips -z "$d" "$d" "$DOCK/icon-1024.png" --out "$SET/icon_${n}x${n}@2x.png" >/dev/null
done
/usr/bin/iconutil -c icns -o "$DOCK/LivingFrame.icns" "$SET"
echo "wrote $DOCK/LivingFrame.icns"
