# Mac-side raw TCP sender: tx.py HOST PORT FILE
import sys, socket, time
h, p, fn = sys.argv[1], int(sys.argv[2]), sys.argv[3]
import os
if os.environ.get("SNDBUF"):
    s = socket.socket(); s.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF, int(os.environ["SNDBUF"])); s.connect((h, p))
else: s = socket.create_connection((h, p))
t0 = time.time(); n = 0
with open(fn, 'rb') as f:
    while True:
        b = f.read(1 << 20)
        if not b: break
        s.sendall(b); n += len(b)
s.shutdown(socket.SHUT_WR); s.recv(1); dt = time.time() - t0
print(f"tx {n/1e6:.1f} MB in {dt:.2f} s = {n/1e6/dt:.2f} MB/s")
