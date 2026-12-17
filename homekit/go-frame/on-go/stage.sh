#!/bin/bash
# Builds, on the Mac, the folder the Go Frame helper needs on the Go: its sources and only the
# library packages it loads. Nothing is sent anywhere; push.sh sends the result.
#
#   bash homekit/go-frame/on-go/stage.sh OUTDIR      (OUTDIR must not exist yet)
#
# OUTDIR/app/ mirrors the repository's layout (homekit/src, homekit/node_modules, shared/), so the
# sources run unchanged. OUTDIR/app.sha256 lists every file's checksum, for the check on the Go.
#
# Made for the Go's data partition (exFAT): no symlinks, no `.bin` folders, files 0644 and folders
# 0755 (the only modes exFAT keeps there, so tar never needs a chmod), no names exFAT refuses.
# Packages: those Node loads when the helper's three entry points (main, cli, showCode) are
# imported, which runs none of them. None of them is a compiled add-on (checked below).
set -euo pipefail

die() { echo "stage: STOP: $*" >&2; exit 1; }
HERE=$(cd "$(dirname "$0")" && pwd)
HK=$(cd "$HERE/../.." && pwd)
REPO=$(cd "$HK/.." && pwd)
[ $# -eq 1 ] || die "use: stage.sh OUTDIR"
OUT=$1
[ ! -e "$OUT" ] || die "$OUT exists already"
[ -d "$HK/node_modules/hap-nodejs" ] || die "homekit/node_modules is missing (npm ci in homekit/ first)"

SRC=(config.ts identity.ts log.ts accessory.ts directorLink.ts rows.ts
  goFrame/accessory.ts goFrame/cli.ts goFrame/goLink.ts goFrame/localLink.ts goFrame/main.ts
  goFrame/pairing.ts goFrame/screen.ts goFrame/settings.ts goFrame/showCode.ts
  goFrame/player.ts goFrame/showFiles.ts goFrame/viewIds.ts goFrame/views.ts)

mkdir -p "$OUT/app/homekit/src/goFrame" "$OUT/app/homekit/node_modules" "$OUT/app/shared"
for f in "${SRC[@]}"; do cp "$HK/src/$f" "$OUT/app/homekit/src/$f"; done
cp "$HK/package.json" "$OUT/app/homekit/package.json"
cp "$REPO/shared/protocol.ts" "$OUT/app/shared/protocol.ts"

# The packages Node really loads (from the repository's own node_modules).
PKGS=$(cd "$HK" && node --input-type=module -e '
import { createRequire } from "node:module";
const hk = process.argv[1];
for (const f of ["main.ts", "cli.ts", "showCode.ts"]) await import(`${hk}/src/goFrame/${f}`);
const pk = new Set();
for (const k of Object.keys(createRequire(import.meta.url).cache)) {
  const m = /\/node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(k);
  if (m) pk.add(m[1]);
}
console.log([...pk].sort().join("\n"));
' "$HK")
[ -n "$PKGS" ] || die "no packages found"
# "./" first: macOS tar reads a name starting with "@" as another archive to include.
# shellcheck disable=SC2046
(cd "$HK/node_modules" && COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata -cf - --exclude .bin $(printf './%s ' $PKGS)) | (cd "$OUT/app/homekit/node_modules" && tar -xf -)

# What exFAT and the Go cannot take, or what would need building for the Go.
[ -z "$(find "$OUT" -type l | head -1)" ] || die "a symlink was staged"
[ -z "$(find "$OUT" -name '*.node' | head -1)" ] || die "a compiled add-on (.node) was staged: it would need building for the Go"
[ -z "$(find "$OUT" -name '*[\":<>?\\|*]*' | head -1)" ] || die "a file name exFAT refuses was staged"
[ -z "$(find "$OUT" -name '._*' | head -1)" ] || die "a macOS ._ file was staged"
find "$OUT" -type d -exec chmod 755 {} +
find "$OUT" -type f -exec chmod 644 {} +

# The staged copy must load on its own (with only these packages), before anything is sent.
node --input-type=module -e '
const app = process.argv[1];
for (const f of ["main.ts", "cli.ts", "showCode.ts"]) await import(`${app}/homekit/src/goFrame/${f}`);
' "$OUT/app" || die "the staged helper does not load on its own"

(cd "$OUT/app" && find . -type f -print0 | xargs -0 shasum -a 256) > "$OUT/app.sha256"
echo "stage: $(echo "$PKGS" | wc -l | tr -d ' ') packages, $(wc -l < "$OUT/app.sha256" | tr -d ' ') files, $(du -sk "$OUT/app" | cut -f1) KB in $OUT/app"
