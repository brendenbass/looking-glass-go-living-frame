# ssh ProxyCommand helper, used as: ssh -o ProxyUseFdpass=yes -o "ProxyCommand=/usr/bin/python3 capped-socket.py %h %p BYTES"
# It opens the TCP connection to the Go with its send buffer capped at BYTES, then hands the socket to
# ssh, which uses it as its own (encryption, key login and host key check are unchanged).
#
# Why: with macOS's self-sizing send buffer (up to 4 MB) a copy keeps 1.7 to 2.3 s of data queued on
# the way to the Go's 2.4 GHz radio and runs at about 2 MB/s. With 256 KB in flight the same copy runs
# at about 5.7 MB/s; at 384 KB and above it falls back towards 2.5 MB/s
# (measured 3 Dec 2026, reports/speed-review/go-transfer.md).
#
# Needs Python 3.9 or later (socket.send_fds); macOS's /usr/bin/python3 is 3.9.
import socket
import sys

host, port, send_buffer = sys.argv[1], int(sys.argv[2]), int(sys.argv[3])
sock, error = None, None
for family, kind, proto, _, address in socket.getaddrinfo(host, port, type=socket.SOCK_STREAM):
    s = socket.socket(family, kind, proto)
    try:
        s.setsockopt(socket.SOL_SOCKET, socket.SO_SNDBUF, send_buffer)
        s.settimeout(15)
        s.connect(address)
        s.settimeout(None)
        sock = s
        break
    except OSError as e:
        error = e
        s.close()
if sock is None:
    sys.exit(f"capped-socket: could not connect to {host} port {port}: {error}")
# ssh made our stdout one end of a socket pair; the connected socket goes back through it.
socket.send_fds(socket.socket(fileno=1), [b"\0"], [sock.fileno()])
