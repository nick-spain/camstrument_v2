#!/usr/bin/env bash
# Start Camstrument on demand: runs the local server, opens it in Chromium,
# and stops the server again when you close the window.
#
#   bash pi/camstrument.sh             # app window
#   bash pi/camstrument.sh --kiosk     # full screen (leave with Alt+F4)
#   bash pi/camstrument.sh --demo      # skip the start screen and play the demo
#   bash pi/camstrument.sh --camera    # skip the start screen and use the camera
#
# Works over SSH too: it finds the Pi's desktop session on its own.

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT="${CAMSTRUMENT_PORT:-8080}"
URL="http://localhost:${PORT}/"
PROFILE="${HOME}/.config/camstrument-browser"

MODE=(--app="__URL__")
QUERY=""
for arg in "$@"; do
  case "$arg" in
    --kiosk) MODE=(--kiosk "__URL__") ; [ -z "$QUERY" ] && QUERY="?autostart=camera" ;;
    --demo) QUERY="?autostart=demo" ;;
    --camera) QUERY="?autostart=camera" ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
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

TARGET="${URL}${QUERY}"
ARGS=()
for a in "${MODE[@]}"; do ARGS+=("${a//__URL__/$TARGET}"); done

# Its own profile keeps your normal Chromium untouched and makes this command
# wait until the window closes. The camera prompt is auto-allowed because this
# profile only ever opens Camstrument on localhost.
"$CHROMIUM" "$OZONE" --user-data-dir="$PROFILE" \
  --no-first-run --noerrdialogs --disable-infobars --password-store=basic \
  --autoplay-policy=no-user-gesture-required --disable-features=WebRtcPipeWireCamera \
  "${ARGS[@]}" >/dev/null 2>&1 || true
