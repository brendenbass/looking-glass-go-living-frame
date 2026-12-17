#!/bin/bash
# Sends the Go Frame helper (stage.sh's folder), its settings and this kit to the Go, from the Mac.
# No password. The pairing folders are never touched.
#
#   bash homekit/go-frame/on-go/push.sh
#
# - The staged copy, /home/lkg/data/go-frame-home/ (data partition): app/, go-frame.env (the
#   trial's settings), go-frame-installed.env, go-frame-home.service and install-on-go.sh. The trial
#   runs from it; install-on-go.sh installs from it. Its app/ is not swapped while the trial runs
#   (trial.sh stop first); when app/ is unchanged, the rest goes even with the trial running.
# - The installed helper, when its home /var/lib/lkg/config/go-frame-home/ exists (lkg's own folder,
#   so no password): its app/ and go-frame.env (from go-frame-installed.env) are updated as well.
#   If either changed while go-frame-home.service runs, push.sh ends the helper (its own process)
#   and systemd starts it again with the new files about 10 s later.
# - Copies under a temporary name and checks every file's checksum on the Go before swapping.
set -euo pipefail

H=/home/lkg/data/go-frame-home
G=/var/lib/lkg/config/go-frame-home
KIT="go-frame.env go-frame-installed.env go-frame-home.service install-on-go.sh"
HERE=$(cd "$(dirname "$0")" && pwd)
die() { echo "push: STOP: $*" >&2; exit 1; }
on_go() { /usr/bin/ssh -i "$HOME/.ssh/living_frame_go" -o BatchMode=yes -o ConnectTimeout=5 lkg@lkg.local "$@"; }
remote() { { echo "{"; echo "trap '' HUP PIPE"; echo "set -u"; echo "H=$H; G=$G"; cat; echo "}"; } | on_go 'bash -s'; }

TMP=$(mktemp -d "${TMPDIR:-/tmp}/go-frame-push.XXXXXX")
trap 'rm -rf "$TMP"' EXIT
bash "$HERE/stage.sh" "$TMP/stage"
for f in $KIT; do cp "$HERE/$f" "$TMP/stage/$f"; chmod 644 "$TMP/stage/$f"; done
cp "$TMP/stage/app.sha256" "$TMP/stage/app/.app.sha256"
chmod 644 "$TMP/stage/app/.app.sha256"
# shellcheck disable=SC2086
(cd "$TMP/stage" && COPYFILE_DISABLE=1 tar --no-xattrs --no-mac-metadata -czf "$TMP/app.tgz" app $KIT)
SUM=$(shasum -a 256 "$TMP/app.tgz" | cut -d' ' -f1)

echo 'mkdir -p "$H" || { echo "push: STOP: cannot make $H (is the data partition mounted?)"; exit 1; }' | remote
echo "push: sending $(($(stat -f %z "$TMP/app.tgz") / 1024)) KB..."
on_go "cat > $H/.app.tgz.part" < "$TMP/app.tgz"
{ echo "SUM=$SUM"; echo "KIT=\"$KIT\""; cat <<'INNER'
MAIN=app/homekit/src/goFrame/main.ts
UNIT=go-frame-home.service
cd "$H" || exit 1
fail() { rm -rf .push.new .app.tgz.part; echo "push: STOP: $*"; exit 1; }
# The trial helper: the recorded pid runs main.ts from the trial's folder.
trial_pid() {
  local p; p=$(cat "$H/helper.pid" 2>/dev/null) || return 1
  case "$p" in "" | *[!0-9]*) return 1 ;; esac
  case "$(tr "\0" " " < "/proc/$p/cmdline" 2>/dev/null)" in *"$MAIN"*) ;; *) return 1 ;; esac
  [ "$(readlink "/proc/$p/cwd" 2>/dev/null)" = "$H" ] || return 1
  echo "$p"
}

# Checks, before anything changes.
[ "$(sha256sum .app.tgz.part | cut -d" " -f1)" = "$SUM" ] || fail "the copy's checksum differs; removed it, nothing was changed"
rm -rf .push.new && mkdir .push.new
# exFAT keeps no owners and fixed modes; the staged modes are already those, so tar sets none.
tar -xzf .app.tgz.part -C .push.new --no-same-owner --no-same-permissions || fail "unpacking failed; nothing was changed"
(cd .push.new/app && sha256sum -c --quiet .app.sha256) || fail "a file differs after unpacking; nothing was changed"
n=$(wc -l < .push.new/app/.app.sha256)
SAME=""
[ -f app/.app.sha256 ] && cmp -s .push.new/app/.app.sha256 app/.app.sha256 && SAME=1
if [ -z "$SAME" ] && t=$(trial_pid); then fail "the helper's files changed and the trial runs (pid $t): trial.sh stop first; nothing was changed"; fi
INST=""
if [ -f "$G/go-frame.env" ]; then
  [ -w "$G" ] || fail "$G is not writable by $(id -un); nothing was changed"
  INST=1
fi

# 1. The staged copy on the data partition.
if [ -n "$SAME" ]; then
  echo "push: the staged helper in $H/app was already up to date ($n files)"
else
  rm -rf app.old
  if [ -d app ]; then mv app app.old; fi
  mv .push.new/app app
  rm -rf app.old
  echo "push: $n files checked and in place in $H/app"
fi
for f in $KIT; do mv -f ".push.new/$f" "$f"; done
rm -rf .push.new .app.tgz.part
echo "push: settings and kit in $H: $KIT"

# 2. The installed helper, if its home exists.
[ -n "$INST" ] || exit 0
changed=""
if [ -f "$G/app/.app.sha256" ] && cmp -s app/.app.sha256 "$G/app/.app.sha256"; then
  echo "push: the installed helper in $G/app was already up to date"
else
  rm -rf "$G/.app.new"
  cp -R app "$G/.app.new"
  (cd "$G/.app.new" && sha256sum -c --quiet .app.sha256) || { rm -rf "$G/.app.new"; echo "push: STOP: the copy in $G differs; removed it, the installed helper is unchanged"; exit 1; }
  rm -rf "$G/app.old"
  if [ -d "$G/app" ]; then mv "$G/app" "$G/app.old"; fi
  mv "$G/.app.new" "$G/app"
  rm -rf "$G/app.old"
  changed=1
  echo "push: $n files checked and in place in $G/app"
fi
if ! cmp -s go-frame-installed.env "$G/go-frame.env"; then
  cp go-frame-installed.env "$G/.go-frame.env.new" && chmod 600 "$G/.go-frame.env.new" && mv -f "$G/.go-frame.env.new" "$G/go-frame.env"
  changed=1
  echo "push: settings in $G/go-frame.env"
fi
[ -n "$changed" ] || exit 0
if ! systemctl is-active --quiet "$UNIT"; then echo "push: $UNIT is not running; it uses the new files when it starts"; exit 0; fi
# Restart without a password: end the helper (lkg's own process); Restart=always starts it again.
sp=$(systemctl show -p MainPID --value "$UNIT")
case "$sp" in "" | 0 | *[!0-9]*) echo "push: $UNIT has no main pid; the new files are used at its next start"; exit 0 ;; esac
case "$(tr "\0" " " < "/proc/$sp/cmdline" 2>/dev/null)" in
  *"$G/$MAIN"*) ;;
  *) echo "push: pid $sp is not the installed helper as expected; not restarted: restart the Go to use the new files"; exit 0 ;;
esac
[ "$(stat -c %u "/proc/$sp")" = "$(id -u)" ] || { echo "push: pid $sp is not $(id -un)'s; not restarted: restart the Go to use the new files"; exit 0; }
kill -TERM "$sp"
np=0
for _ in $(seq 1 30); do
  sleep 1
  np=$(systemctl show -p MainPID --value "$UNIT")
  [ "$np" != 0 ] && [ "$np" != "$sp" ] && break
done
if [ "$np" != 0 ] && [ "$np" != "$sp" ]; then echo "push: the installed helper restarted with the new files (pid $sp, now $np)"
else echo "push: ended pid $sp; systemd has not started it again yet: trial.sh status in a minute"; fi
INNER
} | remote
