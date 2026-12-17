# Read-only nl80211 query: band, channel width, signal, bitrates. Prints no names or addresses.
import socket, struct, os
def attrs(b):
    out = {}; i = 0
    while i + 4 <= len(b):
        ln, t = struct.unpack_from("HH", b, i)
        if ln < 4: break
        out[t & 0x3fff] = b[i+4:i+ln]; i += (ln + 3) & ~3
    return out
def attr(t, v):
    ln = 4 + len(v); return struct.pack("HH", ln, t) + v + b"\0" * (((ln + 3) & ~3) - ln)
s = socket.socket(socket.AF_NETLINK, socket.SOCK_RAW, 16); s.bind((0, 0)); seq = [1]
def req(fam, cmd, payload, flags=1):
    seq[0] += 1; body = struct.pack("BBH", cmd, 1, 0) + payload
    s.send(struct.pack("IHHII", 16 + len(body), fam, flags, seq[0], 0) + body); msgs = []
    while True:
        d = s.recv(65536); i = 0; done = False
        while i < len(d):
            ln, ty, fl, sq, pid = struct.unpack_from("IHHII", d, i)
            if ty == 3: done = True
            elif ty == 2:
                err = struct.unpack_from("i", d, i + 16)[0]
                if err: raise OSError(-err, "netlink")
                done = True
            else: msgs.append(attrs(d[i+20:i+ln]))
            i += (ln + 3) & ~3
        if done or not (flags & 0x300): return msgs
fam = struct.unpack("H", req(0x10, 3, attr(2, b"nl80211\0"))[0][1][:2])[0]
idx = socket.if_nametoindex("wlan0")
for m in req(fam, 5, attr(3, struct.pack("I", idx)), 1 | 0x300):
    if 38 in m:
        f = struct.unpack("I", m[38][:4])[0]
        w = {0:"20 no-HT",1:"20",2:"40",3:"80",4:"80+80",5:"160"}.get(struct.unpack("I", m[159][:4])[0] if 159 in m else -1, "?")
        print(f"freq {f} MHz ({'2.4 GHz' if f < 3000 else '5 GHz' if f < 5900 else '6 GHz'}), width {w} MHz")
def rate(b):
    r = attrs(b); br = struct.unpack("I", r[5][:4])[0] if 5 in r else struct.unpack("H", r[1][:2])[0] if 1 in r else 0
    x = f"{br/10:.1f} Mbit/s"
    if 2 in r: x += f" MCS {r[2][0]}"
    if 6 in r: x += f" VHT-MCS {r[6][0]} NSS {r[7][0] if 7 in r else '?'}"
    if 3 in r: x += " 40MHz"
    if 4 in r: x += " SGI"
    return x
for m in req(fam, 17, attr(3, struct.pack("I", idx)), 1 | 0x300):
    si = attrs(m.get(21, b""))
    g = lambda k, f="I": struct.unpack(f, si[k][:struct.calcsize(f)])[0] if k in si else None
    print("signal", g(7, "b"), "dBm, avg", g(13, "b"), "dBm")
    print("tx bitrate", rate(si[8]) if 8 in si else None)
    print("rx bitrate", rate(si[14]) if 14 in si else None)
    print("tx packets", g(10), "retries", g(11), "failed", g(12), "| connected", g(16), "s")
try:
    for m in req(fam, 62, attr(3, struct.pack("I", idx)), 1):
        print("power save", {0: "off", 1: "on"}.get(struct.unpack("I", m[93][:4])[0], "?") if 93 in m else "unknown")
except OSError as e: print("power save: not readable", e)
