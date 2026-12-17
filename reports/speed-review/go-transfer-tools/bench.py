# Mac-side: run CMD with stdin from FILE, timed, while the Go samples its CPU. Usage: bench.py LABEL FILE|- CMD...
import sys, subprocess, time, os
GO = ['ssh', '-i', os.path.expanduser('~/.ssh/living_frame_go'), '-o', 'BatchMode=yes', 'lkg@lkg.local']
label, fin, cmd = sys.argv[1], sys.argv[2], sys.argv[3:]
mon = subprocess.Popen(GO + ['python3 /home/lkg/data/held/speedtest/gox.py cpu'], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True)
time.sleep(2.0)
size = os.path.getsize(fin) if fin != '-' else 0
t0 = time.time()
r = subprocess.run(cmd, stdin=open(fin, 'rb') if fin != '-' else subprocess.DEVNULL, capture_output=True, text=True)
dt = time.time() - t0
mon.stdin.close(); out = mon.stdout.read().strip(); mon.wait()
extra = (r.stdout.strip() + ' ' + r.stderr.strip()).strip()[-200:]
print(f"{label}: {size/1e6:.1f} MB in {dt:.2f} s = {size/1e6/dt if size else 0:.2f} MB/s; exit {r.returncode}; {extra} | {out}")
