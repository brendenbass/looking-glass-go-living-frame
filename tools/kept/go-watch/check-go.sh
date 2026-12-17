#!/bin/bash
K=(-n -i "$HOME/.ssh/living_frame_go" -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=4)
E=$(mktemp)
for i in $(seq 1 60); do
  if ssh "${K[@]}" lkg@lkg.local true 2>"$E"; then echo "reachable, trusted key accepted, at $(date +%H:%M:%S)"; break; fi
  ping -c 2 -i 2 -t 5 192.168.1.20 >/dev/null 2>&1
done
grep -i -m3 -E "IDENTIFICATION|verification|denied" "$E"; rm -f "$E"
ssh "${K[@]}" lkg@lkg.local '
echo "uptime:         $(uptime -p)"
echo "player file:    $(sha256sum /home/lkg/bin/lkg-player | cut -c1-16)"
P=$(pgrep -x lkg-player); [ -n "$P" ] && echo "player running: $(sha256sum /proc/$P/exe | cut -c1-16)" || echo "player running: none"
echo "host key:       $(ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub | cut -d" " -f2)"
echo "key file date:  $(stat -c %y /etc/ssh/ssh_host_ed25519_key | cut -c1-19)"
echo "regenerate:     $(grep ^OPENSSHD_REGENERATE_HOST_KEYS /etc/default/armbian-firstrun)"
echo "root-ro:        $(findmnt -n -o OPTIONS /media/root-ro | cut -d, -f1)"
echo "media:          $(ls /home/lkg/data/media | grep -v json$ | tr "\n" " ")"'
