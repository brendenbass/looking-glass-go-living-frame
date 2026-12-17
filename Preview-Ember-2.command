#!/bin/sh
# Double-click in Finder to show Ember 2 on the Looking Glass Go for this run.
set -eu

cd "$(dirname "$0")"
PATH="$PATH:/opt/homebrew/bin:/usr/local/bin"
export PATH

print_usage() {
  node --input-type=commonjs -e '
    const { today } = require("./director/data/usage.json");
    const { date, requests, estimatedCostUsd } = today;
    if (typeof date !== "string" || !Number.isFinite(requests) || !Number.isFinite(estimatedCostUsd)) {
      throw new Error("The director usage file is missing its daily totals.");
    }
    console.log(`${date}: ${requests} requests, $${estimatedCostUsd.toFixed(6)} estimated`);
  '
}

preview_dir=$(mktemp -d "${TMPDIR:-/tmp}/ember-2-preview.XXXXXX")
start_attempted=0
finish() {
  result=$?
  if [ "$start_attempted" -eq 0 ]; then
    rm -rf -- "$preview_dir"
  else
    printf '\nDirector usage after start attempt\n'
    print_usage || printf 'Could not read daily director usage.\n' >&2
    # The detached frame may already be serving this bundle, even if status timed out.
    printf '\nPreview bundle: %s\n' "$preview_dir"
  fi
  exit "$result"
}
trap finish EXIT

npm --prefix living-frame run build -- --outDir "$preview_dir" --manifest
node --input-type=commonjs - "$preview_dir/.vite/manifest.json" <<'JS'
const fs = require("node:fs");
const path = require("node:path");
const manifestPath = process.argv[2];
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
const bundle = path.dirname(path.dirname(manifestPath));
for (const cat of ["ember", "ember-2"]) {
  const entry = Object.entries(manifest).find(([key]) => key.endsWith(`/entries/${cat}/index.ts`));
  if (!entry || !fs.statSync(path.join(bundle, entry[1].file)).isFile()) {
    throw new Error(`The preview build is missing ${cat}.`);
  }
}
JS

printf '\nDirector usage before start\n'
print_usage

# If a listener exists, require it to answer as the frame before issuing stop.
if /usr/sbin/lsof -t -iTCP:5180 -sTCP:LISTEN >/dev/null; then
  if ! ./frame status >/dev/null; then
    printf 'Port 5180 is occupied and the frame did not answer. Open Terminal on the Mac and run ./frame status.\n' >&2
    exit 1
  fi
fi

./frame stop
if /usr/sbin/lsof -t -iTCP:5180 -sTCP:LISTEN >/dev/null; then
  printf 'Port 5180 is still in use after stopping the frame. Resolve this before retrying.\n' >&2
  exit 1
fi

start_attempted=1
./frame start --detach --site "$preview_dir" --page 'cat=ember-2'
ready_result=0
./frame ready --wait 75 || ready_result=$?
./frame status
exit "$ready_result"
