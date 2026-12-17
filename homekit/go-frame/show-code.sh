#!/bin/bash
# Says whether the "Go Frame" helper is running and paired with Apple Home, and while it is not
# paired yet, shows its HomeKit setup code with the steps to add it.
# For the owner's own Terminal window only: the code is printed only to a terminal (never to a
# pipe or a file) and never written to a log. Builders and the orchestrator never run this.
#   bash homekit/go-frame/show-code.sh
set -euo pipefail

HERE="$(cd "$(dirname "$0")" && pwd)"
HOMEKIT="$(cd "$HERE/.." && pwd)"

NODE="$(command -v node || true)"
[ -z "$NODE" ] && [ -x /opt/homebrew/bin/node ] && NODE=/opt/homebrew/bin/node
[ -z "$NODE" ] && [ -x /usr/local/bin/node ] && NODE=/usr/local/bin/node
[ -n "$NODE" ] && [ -x "$NODE" ] || { echo "node was not found (looked in PATH, /opt/homebrew/bin and /usr/local/bin)." >&2; exit 1; }

exec "$NODE" "$HOMEKIT/src/goFrame/showCode.ts"
