# Go-side test helper (lives only in held/speedtest/). Modes: cpu | rx PORT DEST | disk DIR MB | hash FILE...
import sys, os, time, socket, threading, hashlib, subprocess
def snap():
    with open('/proc/stat') as f:
        rows = [l.split() for l in f if l.startswith('cpu') and l[3] != ' ']
    return [(sum(map(int, r[1:9])), int(r[4]), int(r[5]), int(r[7])) for r in rows]
def pcpu(name):
    t = 0
    for p in os.listdir('/proc'):
        if p.isdigit():
            try:
                if open(f'/proc/{p}/comm').read().strip() == name:
                    s = open(f'/proc/{p}/stat').read().rsplit(')', 1)[1].split(); t += int(s[11]) + int(s[12])
            except OSError: pass
    return t
class Mon:
    def __init__(s): s.rows = []; s.stop = threading.Event(); s.t = threading.Thread(target=s.run, daemon=True)
    def run(s):
        a = snap(); pa = pcpu('lkg-player'); ta = time.time()
        while not s.stop.wait(1.0):
            b = snap(); pb = pcpu('lkg-player'); tb = time.time()
            s.rows.append(([100 * (1 - (y[1] - x[1] + y[2] - x[2]) / max(1, y[0] - x[0])) for x, y in zip(a, b)],
                           [100 * (y[3] - x[3]) / max(1, y[0] - x[0]) for x, y in zip(a, b)],
                           [100 * (y[2] - x[2]) / max(1, y[0] - x[0]) for x, y in zip(a, b)],
                           (pb - pa) / os.sysconf('SC_CLK_TCK') / (tb - ta) * 100))
            a, pa, ta = b, pb, tb
    def start(s): s.t.start(); return s
    def summary(s):
        s.stop.set(); s.t.join()
        r = s.rows or [([0], [0], [0], 0)]
        n = len(r[0][0]); avg = [sum(x[0][i] for x in r) / len(r) for i in range(n)]
        mx = max(max(x[0]) for x in r); sirq = max(max(x[1]) for x in r); iow = max(max(x[2]) for x in r)
        pl = sum(x[3] for x in r) / len(r)
        return f"cpu busy avg/core {'/'.join(f'{v:.0f}' for v in avg)}%, busiest core-second {mx:.0f}%, softirq max {sirq:.0f}%, iowait max {iow:.0f}%, player {pl:.0f}% ({len(r)} s)"
m = sys.argv[1]
if m == 'cpu':
    mon = Mon().start(); sys.stdin.read(); print(mon.summary())
elif m == 'rx':
    port, dest = int(sys.argv[2]), sys.argv[3]; md5 = len(sys.argv) > 4
    ls = socket.socket(); ls.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    if os.environ.get('RCVBUF'): ls.setsockopt(socket.SOL_SOCKET, socket.SO_RCVBUF, int(os.environ['RCVBUF']))
    ls.bind(('0.0.0.0', port)); ls.listen(1)
    print('READY', flush=True); c, _ = ls.accept(); mon = Mon().start(); t0 = time.time(); n = 0
    h = hashlib.md5() if md5 else None
    f = open(dest, 'wb', buffering=0) if dest != '/dev/null' else None
    buf = bytearray(1 << 20); mv = memoryview(buf)
    while True:
        k = c.recv_into(buf)
        if not k: break
        n += k
        if f: f.write(mv[:k])
        if h: h.update(mv[:k])
    t1 = time.time()
    if f: os.fsync(f.fileno()); f.close()
    t2 = time.time(); c.close()
    print(f"rx {n/1e6:.1f} MB in {t1-t0:.2f} s = {n/1e6/(t1-t0):.2f} MB/s; fsync after {t2-t1:.2f} s" + (f"; md5 {h.hexdigest()[:8]}" if h else "") + "; " + mon.summary())
elif m == 'disk':
    d, mb = sys.argv[2], int(sys.argv[3]); p = os.path.join(d, 'disk.bin'); blk = os.urandom(1 << 20)
    mon = Mon().start(); t0 = time.time()
    with open(p, 'wb', buffering=0) as f:
        for i in range(mb): f.write(blk)
        t1 = time.time(); os.fsync(f.fileno())
    t2 = time.time(); w = mon.summary()
    fd = os.open(p, os.O_RDONLY); os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
    mon = Mon().start(); t3 = time.time()
    while os.read(fd, 1 << 20): pass
    t4 = time.time(); os.close(fd); r = mon.summary()
    print(f"write {mb} MiB: {mb*1.048576/(t2-t0):.2f} MB/s ({t1-t0:.2f} s to cache + {t2-t1:.2f} s fsync); {w}")
    print(f"read (uncached) {mb} MiB: {mb*1.048576/(t4-t3):.2f} MB/s ({t4-t3:.2f} s); {r}")
elif m == 'hash':
    for fn in sys.argv[2:]:
        sz = os.path.getsize(fn) / 1e6
        for cache in ('cached', 'uncached'):
            for tool in (['md5sum'], ['sha1sum'], ['sha256sum'], ['b2sum'], ['cksum']):
                fd = os.open(fn, os.O_RDONLY)
                if cache == 'uncached': os.posix_fadvise(fd, 0, 0, os.POSIX_FADV_DONTNEED)
                else:
                    while os.read(fd, 1 << 20): pass
                os.close(fd); t0 = time.time(); subprocess.run(tool + [fn], stdout=subprocess.DEVNULL); dt = time.time() - t0
                print(f"{cache:8s} {tool[0]:9s} {sz:.0f} MB {dt:.2f} s = {sz/dt:.0f} MB/s", flush=True)
                if cache == 'uncached' and tool[0] != 'md5sum': pass
            time.sleep(1)
