# Go-side: samples decoder and GPU interrupts, the player's pid and the HDMI state every 20 ms
# around one `sudo -n systemctl restart lkg-menu.service`; reports the gaps.
import time, os, subprocess
def irq():
    v = g = 0
    for l in open('/proc/interrupts'):
        if 'video-codec' in l: v = sum(int(x) for x in l.split()[1:5])
        elif 'panfrost-job' in l: g = sum(int(x) for x in l.split()[1:5])
    return v, g
def pid():
    for p in os.listdir('/proc'):
        if p.isdigit():
            try:
                if open(f'/proc/{p}/comm').read() == 'lkg-player\n': return int(p)
            except OSError: pass
    return None
def rd(p):
    try: return open(p).read().strip()
    except OSError: return '?'
H = '/sys/class/drm/card0-HDMI-A-1/'
rows = []; t0 = time.time(); tr0 = tr1 = None; rc = None; pd = pid(); i = 0
proc = None
while time.time() - t0 < 25:
    t = time.time() - t0
    if proc is None and t >= 3: tr0 = t; proc = subprocess.Popen(['sudo', '-n', 'systemctl', 'restart', 'lkg-menu.service'])
    if proc is not None and rc is None:
        rc = proc.poll()
        if rc is not None: tr1 = time.time() - t0
    if i % 5 == 0: pd = pid()
    v, g = irq(); rows.append((t, v, g, pd, rd(H + 'enabled'), rd(H + 'dpms'))); i += 1
    time.sleep(0.02)
def gaps(k, name):
    ev = [r[0] for a, r in zip(rows, rows[1:]) if r[k] != a[k]]
    best = max(((b - a, a, b) for a, b in zip(ev, ev[1:]) if b > tr0 - 0.5), default=None)
    pre = sum(1 for a, r in zip(rows, rows[1:]) if r[0] < tr0 and r[k] != a[k]) and (rows[[r[0] for r in rows].index(next(r[0] for r in rows if r[0] >= tr0 - 2))][k], rows[[r[0] for r in rows].index(next(r[0] for r in rows if r[0] >= tr0))][k])
    post = [r[k] for r in rows if r[0] >= 22][:1] + [rows[-1][k]]
    print(f"{name}: longest pause {best[0]:.2f} s, from {best[1]-tr0:+.2f} s to {best[2]-tr0:+.2f} s after the restart call;"
          f" rate before {(pre[1]-pre[0])/2:.0f}/s, at the end {(post[1]-post[0])/(rows[-1][0]-22):.0f}/s")
print(f"restart command: started at 0, returned after {tr1-tr0:.2f} s, exit {rc}")
gaps(1, 'decoder interrupts'); gaps(2, 'GPU jobs')
last = None
for r in rows:
    s = (r[3], r[4], r[5])
    if s != last: print(f"  {r[0]-tr0:+.2f} s: player pid {r[3]}, HDMI {r[4]}, dpms {r[5]}"); last = s
