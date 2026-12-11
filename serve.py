#!/usr/bin/env python3
"""Run Camstrument locally: serve this folder on http://localhost:8080 and open it.

Works on Windows, macOS, Linux and Raspberry Pi with Python 3.8+ and nothing else.

    python serve.py                 # serve and open your browser
    python serve.py --port 9000     # another port
    python serve.py --no-browser    # just serve (used by the Raspberry Pi service)

The camera only works on localhost or https, so this binds to 127.0.0.1:
other devices on your network can't reach it (by design).
"""

import argparse
import functools
import http.server
import os
import sys
import threading
import webbrowser

ROOT = os.path.dirname(os.path.abspath(__file__))

# Set file types explicitly: on some Windows machines the registry maps .js to
# text/plain, which stops browsers from running the app's modules.
TYPES = {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".mjs": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".json": "application/json",
    ".webmanifest": "application/manifest+json",
    ".png": "image/png",
    ".svg": "image/svg+xml",
    ".md": "text/plain; charset=utf-8",
}


class Server(http.server.ThreadingHTTPServer):
    # On Windows, address reuse lets two servers share a port silently.
    # Turn it off there so a second copy reports "port in use" instead.
    allow_reuse_address = os.name != "nt"


class Handler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map, **TYPES}

    def end_headers(self):
        # Always revalidate, so edits show up on reload.
        self.send_header("Cache-Control", "no-cache")
        super().end_headers()

    def log_message(self, fmt, *args):
        pass  # keep the terminal quiet


def main():
    parser = argparse.ArgumentParser(description="Serve Camstrument locally.")
    parser.add_argument("--port", type=int, default=8080)
    parser.add_argument("--no-browser", action="store_true", help="don't open a browser")
    args = parser.parse_args()

    handler = functools.partial(Handler, directory=ROOT)
    try:
        server = Server(("127.0.0.1", args.port), handler)
    except OSError as e:
        sys.exit(f"Couldn't use port {args.port} ({e.strerror}). Is Camstrument already running? "
                 f"Try --port {args.port + 1}.")

    url = f"http://localhost:{args.port}/"
    print(f"Camstrument is running at {url}  (press Ctrl+C to stop)")
    if not args.no_browser:
        threading.Timer(0.5, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")


if __name__ == "__main__":
    main()
