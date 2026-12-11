#!/usr/bin/env bash
# Start Camstrument on demand: runs the local server, opens it in Chromium,
# and stops the server again when you close the window.
#
#   bash pi/camstrument.sh             # app window
#   bash pi/camstrument.sh --kiosk     # full screen (leave with Alt+F4)
#   bash pi/camstrument.sh --demo      # skip the start screen and play the demo
#   bash pi/camstrument.sh --camera    # skip the start screen and use the camera
#   bash pi/camstrument.sh --preset brewer2015   # open with a preset (2015 demo look)
#   bash pi/camstrument.sh --debug     # allow remote control for testing (see pi/remote.py)
#
# Works over SSH too: it finds the Pi's desktop session on its own.

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${CAMSTRUMENT_PORT:-8080}"
URL="http://localhost:${PORT}/"
PROFILE="${HOME}/.config/camstrument-browser"

KIOSK=0
DEBUG=0
QUERY=""
PRESET=""
while [ $# -gt 0 ]; do
  arg="$1"; shift
  case "$arg" in
    --preset) PRESET="${1:-}"; shift || true ;;
    --kiosk) KIOSK=1 ; [ -z "$QUERY" ] && QUERY="?autostart=camera" ;;
    --demo) QUERY="?autostart=demo" ;;
    --debug) DEBUG=1 ;;
    --camera) QUERY="?autostart=camera" ;;
    -h|--help) sed -n '2,12p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg (try --help)"; exit 1 ;;
  esac
done

CHROMIUM="$(command -v chromium || command -v chromium-browser || true)"
[ -n "$CHROMIUM" ] || { echo "Chromium wasn't found. Install it with: sudo apt install -y chromium"; exit 1; }

# Started from SSH or a script? Point Chromium at the desktop session.
export XDG_RUNTIME_DIR="${XDG_RUNTIME_DIR:-/run/user/$(id -u)}"
if [ -z "${WAYLAND_DISPLAY:-}" ] && [ -z "${DISPLAY:-}" ]; then
  if [ -S "${XDG_RUNTIME_DIR}/wayland-0" ]; then export WAYLAND_DISPLAY=wayland-0; else export DISPLAY=:0; fi
fi

# Chromium's auto-detect only looks at the session type, which SSH doesn't set.
OZONE="--ozone-platform-hint=auto"
[ -n "${WAYLAND_DISPLAY:-}" ] && OZONE="--ozone-platform=wayland"

up() { python3 -c "import urllib.request; urllib.request.urlopen('${URL}', timeout=1)" 2>/dev/null; }

SERVER_PID=""
cleanup() { [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null || true; }
trap cleanup EXIT INT TERM

if up; then
  echo "Using the Camstrument server already running at ${URL}"
else
  python3 "${APP_DIR}/serve.py" --no-browser --port "${PORT}" >/dev/null 2>&1 &
  SERVER_PID=$!
  for _ in $(seq 1 20); do up && break; sleep 0.25; done
  up || { echo "The local server didn't start (is port ${PORT} taken?)"; exit 1; }
fi

if [ -n "$PRESET" ]; then
  if [ -n "$QUERY" ]; then QUERY="${QUERY}&preset=${PRESET}"; else QUERY="?preset=${PRESET}"; fi
fi
TARGET="${URL}${QUERY}"
if [ "$KIOSK" -eq 1 ]; then ARGS=(--kiosk "$TARGET"); else ARGS=("--app=$TARGET"); fi
# --debug: Chromium's DevTools port, which listens only on this Pi (127.0.0.1).
# Reach it from another computer through SSH: ssh -L 9222:localhost:9222 <pi>
[ "$DEBUG" -eq 1 ] && ARGS=(--remote-debugging-port=9222 --remote-debugging-address=127.0.0.1 "${ARGS[@]}")

# Its own profile keeps your normal Chromium untouched, remembers the camera
# permission, and makes this command wait until the window closes. PipeWire
# cameras are off so USB webcams open directly, without the desktop's extra
# "Turn on camera?" prompt.
"$CHROMIUM" "$OZONE" --user-data-dir="$PROFILE" \
  --no-first-run --noerrdialogs --disable-infobars --password-store=basic \
  --autoplay-policy=no-user-gesture-required --disable-features=WebRtcPipeWireCamera \
  "${ARGS[@]}" >/dev/null 2>&1 || true
