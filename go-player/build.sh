#!/bin/bash
# Builds the Looking Glass Go's player (lkg-player) on this Mac, in a Debian 13
# ARM64 container, from upstream commit 75ff77ce2c plus the patches in patches/.
#
#   ./go-player/build.sh                 -> go-player/out/lkg-player (patched)
#   ./go-player/build.sh --no-patches    -> go-player/out/lkg-player-unpatched
#   ./go-player/build.sh --test          runs go-player/test/*_test.c against the
#                                        patched source (builds no player)
#
# Needs colima running (colima start) and the docker CLI. The upstream code is
# treated as untrusted: only `make` runs from it, inside the container, with no
# network and no shared folder.
#
# The source goes into the container through a pipe (tar), and the program comes
# back the same way. Not through a shared folder: colima's shared folders can show
# a folder that was just deleted and made again in its old state (seen 1 Dec 2026,
# 22:11 EST: "No such file" for a file the patches had just made, and "build
# failed", when builds and tests ran one after the other). The paths inside the
# container are the same as before (/src/lkg-player), so the program is byte for
# byte what the shared-folder build gave.
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
REPO=https://github.com/megabitsenmzq/OpenGlass-Go-Apps
COMMIT=75ff77ce2c1d5e7bb9bd60211efffee0801ccad8
IMAGE=lkg-player-build:trixie
UP="$HERE/upstream"
OUT="$HERE/out"

PATCHES=1
NAME=lkg-player
TEST=0
case "${1:-}" in
  --no-patches) PATCHES=0; NAME=lkg-player-unpatched ;;
  --test) TEST=1 ;;
esac

# 1. Upstream source at the pinned commit.
if [ ! -d "$UP/.git" ]; then git clone -q "$REPO" "$UP"; fi
git -C "$UP" cat-file -e "$COMMIT^{commit}" 2>/dev/null || git -C "$UP" fetch -q origin

# 2. A clean copy of that commit (edits in the clone's working tree are ignored),
#    with our patches applied in name order.
rm -rf "$OUT/src"
mkdir -p "$OUT/src"
git -C "$UP" archive "$COMMIT" | tar -x -C "$OUT/src"
APPLIED=""
if [ "$PATCHES" = 1 ]; then
  for p in "$HERE"/patches/*.patch; do
    [ -e "$p" ] || continue
    patch -p1 -s -N -d "$OUT/src" -i "$p"
    APPLIED="$APPLIED $(basename "$p")"
  done
fi

# 3. The build image (cached by docker after the first time).
docker build -q --platform linux/arm64 -t "$IMAGE" - < "$HERE/Dockerfile" > "$OUT/image-build.log" 2>&1 \
  || { tail -20 "$OUT/image-build.log" >&2; exit 1; }

# The prepared source as a tar stream (plus more folders: "test").
send() { COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata -cf - -C "$OUT" src "$@"; }

# Tests (--test): each go-player/test/*_test.c, compiled against the patched
# source's headers and run in the container, no network. Nothing is written
# outside the container's /tmp.
if [ "$TEST" = 1 ]; then
  send -C "$HERE" test | docker run -i --rm --platform linux/arm64 --network none \
    --user "$(id -u):$(id -g)" "$IMAGE" sh -c 'set -e; mkdir /tmp/t; tar -x -C /tmp/t
    for t in /tmp/t/test/*_test.c; do
      n=$(basename "$t" .c)
      cc -std=c11 -Wall -Wextra -Wpedantic -Werror -O2 -D_POSIX_C_SOURCE=200809L \
        -I/tmp/t/src/lkg-player/src -o "/tmp/$n" "$t"
      echo "== $n"; "/tmp/$n"
    done'
  exit
fi

# 4. Build: make only, no network; the program comes back on stdout, make's
#    output in out/build.log (errors and warnings are shown).
rm -f "$OUT/$NAME.new"
BUILT=0
if send | docker run -i --rm --platform linux/arm64 --network none "$IMAGE" \
     sh -c 'tar -x -C / && cd /src/lkg-player && make -j4 >&2 && cat lkg-player' \
     > "$OUT/$NAME.new" 2> "$OUT/build.log"; then BUILT=1; fi
grep -E "error:|warning:|-o lkg-player " "$OUT/build.log" || true
if [ "$BUILT" != 1 ] || [ ! -s "$OUT/$NAME.new" ]; then
  rm -f "$OUT/$NAME.new"; tail -20 "$OUT/build.log" >&2; echo "build failed" >&2; exit 1
fi
chmod 755 "$OUT/$NAME.new"
mv "$OUT/$NAME.new" "$OUT/$NAME"
SUM=$(shasum -a 256 "$OUT/$NAME" | cut -d' ' -f1)
{
  echo "built:   $(date '+%Y-%m-%d %H:%M %Z')"
  echo "commit:  $COMMIT"
  echo "patches:${APPLIED:- none}"
  echo "sha256:  $SUM"
  echo "needs:"
  docker run -i --rm --platform linux/arm64 --network none "$IMAGE" \
    sh -c "cat > /tmp/p && readelf -d /tmp/p | sed -n 's/.*(NEEDED).*\[\(.*\)\]/  \1/p'" < "$OUT/$NAME"
} > "$OUT/$NAME.info"
cat "$OUT/$NAME.info"
echo "-> $OUT/$NAME"
