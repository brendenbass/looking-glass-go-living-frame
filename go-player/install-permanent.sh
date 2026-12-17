#!/bin/bash
# Makes the changed player and the Go's current SSH host keys permanent.
# For the owner to run ON THE GO, with their password (sudo asks for it):
#
#   ssh -t -i ~/.ssh/living_frame_go lkg@lkg.local 'sudo bash /home/lkg/data/held/install-permanent.sh <sha256> <fingerprint>'
#
# What it does (safe to run twice; each step checks first):
#  1. Copies the changed player (/home/lkg/bin/lkg-player, now in the memory layer)
#     into the permanent layer, /media/root-ro/home/lkg/bin/lkg-player, keeping the
#     original there as lkg-player.stock.
#  2. Copies the SSH host keys the Mac now trusts into /media/root-ro/etc/ssh/,
#     keeping the old ones in /media/root-ro/root/living-frame-stock/ssh/.
#  3. Stops the keys being made again at every start: Armbian's first-run script,
#     which the firmware runs at every boot, deletes and regenerates the host keys
#     when OPENSSHD_REGENERATE_HOST_KEYS=true in /etc/default/armbian-firstrun.
#     That one line is set to false in the permanent layer (original kept).
#
# It checks the player's checksum and the key's fingerprint first and stops if
# either differs (for example after a restart, which brings back the stock
# player and new keys). Nothing else is changed. It does not restart anything.
set -euo pipefail

# YOUR build's sha256 (go-player/out/lkg-player.info) and YOUR Go's ED25519 host key fingerprint
# (on the Go: ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub), given as the two arguments.
PLAYER_SHA256=${1:-}
# (earlier builds: 06bc62d2... = 0001 only, made permanent on 01 Dec 08:14 EST; 0e5ee2b9... =
#  0001 + 0002, made permanent on 01 Dec 10:20 EST; ec0486b9... = 0001 + 0002 + 0003, made
#  permanent on 01 Dec 15:44 EST; edb7f2b5... = 0001 to 0004, made permanent on 03 Dec 11:33 EST;
#  6235bd95... = 0001 to 0005, made permanent on 03 Dec 13:17 EST. Running this again over any of
#  them keeps lkg-player.stock as it is and only replaces lkg-player.)
# Prepared on 15 Dec 2026 for 0006, not run: copy it to the Go only after the 0006 trial passed
# and the owner agrees; until then the copy in held/ is the 0005 version.
STOCK_SHA256=f3fdfabd04658f53427596873975a9058e5b6c58973df6601873eae45fb0fea3    # OpenGlass 1.1.1 player
KEY_FP=${2:-}

RO=/media/root-ro
KEEP=$RO/root/living-frame-stock
BIN=$RO/home/lkg/bin
DEF=$RO/etc/default/armbian-firstrun

say() { echo "install-permanent: $*"; }
die() { echo "install-permanent: STOP: $*" >&2; exit 1; }
[[ $PLAYER_SHA256 =~ ^[0-9a-f]{64}$ && $KEY_FP =~ ^SHA256:[A-Za-z0-9+/]{43}$ ]] || die "usage: install-permanent.sh <player sha256> <SHA256:host key fingerprint>"
sum() { sha256sum "$1" | cut -d' ' -f1; }

[ "$(id -u)" = 0 ] || die "run it with sudo"
findmnt -n -o OPTIONS / | grep -q "lowerdir=$RO" || die "/ is not an overlay on $RO"
[ "$(sum /home/lkg/bin/lkg-player)" = "$PLAYER_SHA256" ] ||
  die "/home/lkg/bin/lkg-player is not the expected build (restarted since the test?)"
[ "$(ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub | awk '{print $2}')" = "$KEY_FP" ] ||
  die "the Go's ED25519 host key is not $KEY_FP (restarted since it was accepted?)"
[ -f "$BIN/lkg-player" ] && [ -f "$DEF" ] || die "expected files missing under $RO"

WAS_RO=0
if findmnt -n -o OPTIONS "$RO" | grep -qw ro; then
  WAS_RO=1
  mount -o remount,rw "$RO"
  trap 'sync; if mount -o remount,ro "$RO" 2>/dev/null; then say "$RO is read-only again"; else say "$RO stays writable until the next power-on (mount busy); harmless, everything is saved"; fi' EXIT
fi
mkdir -p "$KEEP/ssh"

# 1. Player.
if [ ! -e "$BIN/lkg-player.stock" ]; then
  [ "$(sum "$BIN/lkg-player")" = "$STOCK_SHA256" ] ||
    die "$BIN/lkg-player is neither stock nor saved as lkg-player.stock; not touching it"
  cp -p "$BIN/lkg-player" "$BIN/lkg-player.stock"
  say "kept the original as $BIN/lkg-player.stock"
fi
if [ "$(sum "$BIN/lkg-player")" != "$PLAYER_SHA256" ]; then
  install -o lkg -g lkg -m 755 /home/lkg/bin/lkg-player "$BIN/.lkg-player.new"
  mv -f "$BIN/.lkg-player.new" "$BIN/lkg-player"
  say "installed the changed player"
else
  say "the changed player was already installed"
fi

# 2. SSH host keys.
if [ -z "$(ls -A "$KEEP/ssh")" ]; then
  cp -p "$RO"/etc/ssh/ssh_host_* "$KEEP/ssh/"
  say "kept the old host keys in $KEEP/ssh/"
fi
for f in /etc/ssh/ssh_host_*; do
  n=$(basename "$f")
  if ! cmp -s "$f" "$RO/etc/ssh/$n"; then
    cp -p "$f" "$RO/etc/ssh/.$n.new"
    mv -f "$RO/etc/ssh/.$n.new" "$RO/etc/ssh/$n"
    say "saved $n"
  fi
done

# 3. Stop the first-run script regenerating them at each start.
[ -e "$KEEP/armbian-firstrun.default" ] || cp -p "$DEF" "$KEEP/armbian-firstrun.default"
if grep -q '^OPENSSHD_REGENERATE_HOST_KEYS=true' "$DEF"; then
  sed 's/^OPENSSHD_REGENERATE_HOST_KEYS=true/OPENSSHD_REGENERATE_HOST_KEYS=false/' "$DEF" > "$DEF.new"
  chmod --reference="$DEF" "$DEF.new"
  mv -f "$DEF.new" "$DEF"
  say "set OPENSSHD_REGENERATE_HOST_KEYS=false"
else
  say "host key regeneration was already off"
fi
sync

# Check.
say "player:   $(sum "$BIN/lkg-player" | cut -c1-16)  stock: $(sum "$BIN/lkg-player.stock" | cut -c1-16)"
say "host key: $(ssh-keygen -lf "$RO/etc/ssh/ssh_host_ed25519_key.pub" | awk '{print $2}')"
say "setting:  $(grep '^OPENSSHD_REGENERATE_HOST_KEYS' "$DEF")"
[ "$WAS_RO" = 1 ] || say "note: $RO was already writable; left as it was"
say "done. Nothing restarted; the next power-on uses these."
