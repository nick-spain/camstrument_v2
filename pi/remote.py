#!/usr/bin/env python3
"""Control a Camstrument page running on the Pi from another computer, for testing.

On the Pi, start it with remote control allowed:
    bash ~/camstrument/pi/camstrument.sh --camera --debug
On this computer, forward the port over SSH (leave it running):
    ssh -N -L 9222:localhost:9222 raspberrypi
Then:
    python pi/remote.py eval "camstrument.settings.playMode"
    python pi/remote.py set playMode hands
    python pi/remote.py hud
    python pi/remote.py shot page.png      # screenshot of the page only
    python pi/remote.py reload

Uses Chromium's DevTools protocol over a WebSocket, with the standard library
only (no installs). The port only listens on the Pi itself, so it's reachable
only through SSH.
"""

import base64
import json
import os
import socket
import struct
import sys
import urllib.request

HOST, PORT = "127.0.0.1", int(os.environ.get("CDP_PORT", "9222"))


def page_ws_url():
    with urllib.request.urlopen(f"http://{HOST}:{PORT}/json", timeout=5) as r:
        targets = json.load(r)
    for t in targets:
        if t.get("type") == "page" and ":8080" in t.get("url", ""):
            return t["webSocketDebuggerUrl"]
    sys.exit("No Camstrument page found. Is it running with --debug, and is the SSH tunnel open?")


class Socket:
    """Just enough of a WebSocket client for DevTools (text frames, client masking)."""

    def __init__(self, url):
        path = url.split(str(PORT), 1)[1]
        self.s = socket.create_connection((HOST, PORT), timeout=30)
        key = base64.b64encode(os.urandom(16)).decode()
        self.s.sendall(
            f"GET {path} HTTP/1.1\r\nHost: {HOST}:{PORT}\r\nUpgrade: websocket\r\n"
            f"Connection: Upgrade\r\nSec-WebSocket-Key: {key}\r\nSec-WebSocket-Version: 13\r\n\r\n".encode()
        )
        head = b""
        while b"\r\n\r\n" not in head:
            head += self.s.recv(1)
        if b" 101 " not in head.split(b"\r\n")[0]:
            sys.exit("DevTools refused the connection: " + head.decode(errors="replace"))
        self.next_id = 0

    def _recv_exact(self, n):
        buf = b""
        while len(buf) < n:
            chunk = self.s.recv(n - len(buf))
            if not chunk:
                raise ConnectionError("connection closed")
            buf += chunk
        return buf

    def send(self, obj):
        data = json.dumps(obj).encode()
        n = len(data)
        head = bytes([0x81])
        if n < 126:
            head += bytes([0x80 | n])
        elif n < 65536:
            head += bytes([0x80 | 126]) + struct.pack(">H", n)
        else:
            head += bytes([0x80 | 127]) + struct.pack(">Q", n)
        mask = os.urandom(4)
        self.s.sendall(head + mask + bytes(b ^ mask[i % 4] for i, b in enumerate(data)))

    def recv(self):
        msg = b""
        while True:
            b0, b1 = self._recv_exact(2)
            n = b1 & 0x7F
            if n == 126:
                n = struct.unpack(">H", self._recv_exact(2))[0]
            elif n == 127:
                n = struct.unpack(">Q", self._recv_exact(8))[0]
            msg += self._recv_exact(n)
            if b0 & 0x80:
                return json.loads(msg)

    def call(self, method, **params):
        self.next_id += 1
        self.send({"id": self.next_id, "method": method, "params": params})
        while True:
            m = self.recv()
            if m.get("id") == self.next_id:
                if "error" in m:
                    sys.exit(f"{method} failed: {m['error']}")
                return m["result"]


def evaluate(ws, expr):
    r = ws.call("Runtime.evaluate", expression=expr, awaitPromise=True, returnByValue=True, replMode=True)
    if "exceptionDetails" in r:
        sys.exit("Error in page: " + r["exceptionDetails"].get("exception", {}).get("description", str(r)))
    return r["result"].get("value")


def main(argv):
    sys.stdout.reconfigure(encoding="utf-8")
    if not argv or argv[0] in ("-h", "--help"):
        print(__doc__)
        return
    ws = Socket(page_ws_url())
    cmd, args = argv[0], argv[1:]
    if cmd == "eval":
        print(json.dumps(evaluate(ws, " ".join(args)), indent=2))
    elif cmd == "set":
        key, raw = args[0], " ".join(args[1:])
        try:
            value = json.loads(raw)
        except ValueError:
            value = raw
        evaluate(ws, f"camstrument.setSetting({json.dumps(key)}, {json.dumps(value)})")
        print(key, "=", json.dumps(evaluate(ws, f"camstrument.settings[{json.dumps(key)}]")))
    elif cmd == "hud":
        print(evaluate(ws, "document.querySelector('#hud').textContent"))
    elif cmd == "shot":
        out = args[0] if args else "page.png"
        data = ws.call("Page.captureScreenshot", format="png")["data"]
        with open(out, "wb") as f:
            f.write(base64.b64decode(data))
        print("saved", out)
    elif cmd == "reload":
        ws.call("Page.reload")
        print("reloaded")
    else:
        sys.exit(f"Unknown command: {cmd} (try --help)")


if __name__ == "__main__":
    main(sys.argv[1:])
