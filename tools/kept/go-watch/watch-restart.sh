#!/bin/bash
# Wait (up to ~20 min) for the Go to go down and come back, then check what survived.
K=(-n -i "$HOME/.ssh/living_frame_go" -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=4)
IP=192.168.1.20
down=0
for i in $(seq 1 400); do
  if ! ping -c 1 -t 2 $IP >/dev/null 2>&1; then down=1; echo "went down at $(date +%H:%M:%S)"; break; fi
  ping -c 2 -i 1 -t 3 $IP >/dev/null 2>&1
done
[ $down = 1 ] || { echo "the Go never went down"; exit 1; }
E=$(mktemp); up=0
for i in $(seq 1 120); do
  if ssh "${K[@]}" lkg@lkg.local true 2>"$E"; then up=1; echo "back, same key accepted, at $(date +%H:%M:%S)"; break; fi
  ping -c 2 -i 2 -t 5 $IP >/dev/null 2>&1
done
if [ $up = 0 ]; then echo "did not come back with the trusted key:"; grep -i -m3 -E "IDENTIFICATION|verification|denied|refused|timed out" "$E"; rm -f "$E"; exit 1; fi
rm -f "$E"
# Give the menu time to start the show.
ping -c 15 -i 2 $IP >/dev/null 2>&1
ssh "${K[@]}" lkg@lkg.local '
echo "player file:    $(sha256sum /home/lkg/bin/lkg-player | cut -c1-16)"
P=$(pgrep -x lkg-player); [ -n "$P" ] && echo "player running: $(sha256sum /proc/$P/exe | cut -c1-16) pid $P" || echo "player running: none"
echo "host key:       $(ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub | cut -d" " -f2)"
echo "key file date:  $(stat -c %y /etc/ssh/ssh_host_ed25519_key | cut -c1-19)"
echo "regenerate:     $(grep ^OPENSSHD_REGENERATE_HOST_KEYS /etc/default/armbian-firstrun)"
echo "root-ro:        $(findmnt -n -o OPTIONS /media/root-ro | cut -d, -f1)"
echo "media:          $(ls /home/lkg/data/media | grep -v json$ | tr "\n" " ")"
echo "uptime:         $(uptime -p)"'
