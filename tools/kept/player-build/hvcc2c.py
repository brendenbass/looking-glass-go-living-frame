"""Writes each MP4's hvcC box payload as a C array (test vectors for go-player/test/hevc_check_test.c).
   name=path keeps the box whole; name=path:nosei drops its SEI arrays (x265's settings text) to keep it short."""
import struct
import sys


def strip_sei(p):
    head, arrays = bytearray(p[:22]), []
    pos, n = 23, p[22]
    for _ in range(n):
        t = p[pos] & 0x3F
        count = struct.unpack(">H", p[pos + 1:pos + 3])[0]
        start = pos
        pos += 3
        for _ in range(count):
            length = struct.unpack(">H", p[pos:pos + 2])[0]
            pos += 2 + length
        if t not in (39, 40):
            arrays.append(p[start:pos])
    return bytes(head) + bytes([len(arrays)]) + b"".join(arrays)


out = []
for spec in sys.argv[1:]:
    name, path = spec.split("=", 1)
    nosei = path.endswith(":nosei")
    path = path[:-6] if nosei else path
    data = open(path, "rb").read()
    moov = data.find(b"moov")
    i = data.find(b"hvcC", moov)
    if moov < 0 or i < 0:
        raise SystemExit(f"{path}: no hvcC")
    size = struct.unpack(">I", data[i - 4:i])[0]
    payload = data[i + 4:i - 4 + size]
    if nosei:
        payload = strip_sei(payload)
    rows = []
    for k in range(0, len(payload), 16):
        rows.append("    " + ", ".join(f"0x{b:02x}" for b in payload[k:k + 16]) + ",")
    what = "without its SEI arrays" if nosei else "whole"
    out.append(f"/* {name}: hvcC of {path.split('/')[-1]} ({what}), {len(payload)} bytes */\n"
               f"static const uint8_t {name}[] = {{\n" + "\n".join(rows) + "\n};\n")
print("\n".join(out))
