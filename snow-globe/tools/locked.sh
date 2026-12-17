#!/bin/bash
# locked.sh <command...>: runs one render command under the render lock folder ($RENDER_LOCK, else
# the main checkout's loops/out/.render.lock beside this worktree's), waiting while another render
# holds it, and gives the lock back when the command ends (also on Ctrl-C). For the tools that do
# not take the lock themselves (snow-globe/tools/film-view.mjs, loops/make-loop.mjs).
set -u
LOCK=${RENDER_LOCK:-$(cd "$(dirname "$0")/../.." && pwd)/loops/out/.render.lock}
until mkdir "$LOCK" 2>/dev/null; do echo "waiting for the render lock ($LOCK)"; sleep 10; done
trap 'rmdir "$LOCK"' EXIT
"$@"
