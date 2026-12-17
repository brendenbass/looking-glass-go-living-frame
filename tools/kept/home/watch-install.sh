#!/bin/bash
# Wait (up to about 25 min) for the Go to come back from a restart with the installed helper, then report.
K=(-n -i "$HOME/.ssh/living_frame_go" -o BatchMode=yes -o StrictHostKeyChecking=yes -o ConnectTimeout=4)
ok=0
for i in $(seq 1 240); do
  s=$(ssh "${K[@]}" lkg@lkg.local 'echo "$(systemctl is-active go-frame-home.service 2>/dev/null) $(cut -d. -f1 /proc/uptime)"' 2>/dev/null)
  set -- $s
  if [ "$1" = active ] && [ -n "$2" ] && [ "$2" -lt 900 ] && [ "$2" -gt 60 ]; then ok=1; break; fi
  ping -c 3 -i 2 -t 6 127.0.0.1 >/dev/null 2>&1
done
date "+checked at %H:%M:%S %Z"
[ $ok = 1 ] || { echo "the installed helper was not seen running after a restart within the wait"; ssh "${K[@]}" lkg@lkg.local 'systemctl is-active go-frame-home.service; uptime -p' 2>&1 | head -3; exit 1; }
ssh "${K[@]}" lkg@lkg.local '
G=/var/lib/lkg/config/go-frame-home
echo "uptime: $(uptime -p)"
echo "service: $(systemctl is-active go-frame-home.service), enabled: $(systemctl is-enabled go-frame-home.service 2>/dev/null)"
P=$(systemctl show -p MainPID --value go-frame-home.service)
echo "helper: pid $P, program $(readlink /proc/$P/exe), working folder $(readlink /proc/$P/cwd), $(awk "/VmRSS/{print int(\$2/1024) \" MB\"}" /proc/$P/status)"
echo "files it holds on the data partition: $(ls -l /proc/$P/fd 2>/dev/null | grep -c "lkg/data")"
echo "home: $(stat -c "%U %a" $G), pairing folder $(stat -c "%U %a" $G/pairing 2>/dev/null)"
echo "log, last lines:"; grep -E "advertised|paired|from Home|warn|error" $G/helper.log | tail -4 | cut -c1-140
echo "code-shaped strings in the log: $(grep -c -E "[0-9]{3}-[0-9]{2}-[0-9]{3}|[0-9]{8}" $G/helper.log)"
echo "permanent layer: $(findmnt -n -o OPTIONS /media/root-ro | cut -d, -f1); player build $(sha256sum /home/lkg/bin/lkg-player | cut -c1-8)"
pgrep -x lkg-player >/dev/null && echo "show playing; screen $(cat /sys/class/drm/card0-HDMI-A-1/dpms)"
ls /home/lkg/go-frame-trial 2>/dev/null | head -1 | sed "s/^/trial Node still in memory: /"'
