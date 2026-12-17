# Per-file overhead: 12 small files (6 x 100 KB + 6 sidecars), three ways, three rounds.
import subprocess, time, os, glob
os.chdir(os.path.dirname(os.path.abspath(__file__)))
K = os.path.expanduser('~/.ssh/living_frame_go'); T = '/home/lkg/data/held/speedtest'
base = ['-i', K, '-o', 'BatchMode=yes', '-o', 'ConnectTimeout=15', '-o', 'ServerAliveInterval=15', '-o', 'ServerAliveCountMax=4', 'lkg@lkg.local']
files = sorted(glob.glob('small/*'))
def per_file(extra):
    for f in files:
        with open(f, 'rb') as fh:
            r = subprocess.run(['ssh'] + extra + base + [f"cat > {T}/.{os.path.basename(f)}.part"], stdin=fh)
            assert r.returncode == 0
def tar_stream():
    p1 = subprocess.Popen(['tar', 'cf', '-', '-C', 'small'] + [os.path.basename(f) for f in files], stdout=subprocess.PIPE)
    r = subprocess.run(['ssh'] + base + [f"mkdir -p {T}/tar && tar xf - -C {T}/tar"], stdin=p1.stdout); p1.wait()
    assert r.returncode == 0 and p1.returncode == 0
res = {'A per-file ssh (job)': [], 'B kept-open (ControlMaster)': [], 'C one tar stream': []}
for rnd in range(3):
    t = time.time(); per_file([]); res['A per-file ssh (job)'].append(time.time() - t); time.sleep(2)
    m = subprocess.Popen(['ssh', '-M', '-N', '-o', 'ControlPath=cm.sock', '-o', 'ControlPersist=no'] + base, stdin=subprocess.DEVNULL)
    while not os.path.exists('cm.sock'): time.sleep(0.05)
    t = time.time(); per_file(['-o', 'ControlPath=cm.sock']); res['B kept-open (ControlMaster)'].append(time.time() - t)
    m.terminate(); m.wait(); time.sleep(2)
    t = time.time(); tar_stream(); res['C one tar stream'].append(time.time() - t); time.sleep(2)
for k, v in res.items(): print(f"{k}: " + ", ".join(f"{x:.2f}" for x in v) + " s for 12 files")
