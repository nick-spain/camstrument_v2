#!/usr/bin/env bash
# Camstrument setup for Raspberry Pi OS (desktop, 64-bit).
#
#   bash pi/setup.sh            # local server at boot + "Camstrument" in the app menu
#   bash pi/setup.sh --kiosk    # ...and open it full screen automatically when the Pi boots
#   bash pi/setup.sh --uninstall
#
# Run it as your normal user from the camstrument folder; it asks for sudo when needed.
# Safe to run again (it replaces what it set up before).

set -euo pipefail

APP_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PORT=8080
URL="http://localhost:${PORT}/"
SERVICE=/etc/systemd/system/camstrument.service
LAUNCHER="$HOME/.local/share/applications/camstrument.desktop"
AUTOSTART="$HOME/.config/labwc/autostart"
MARK_BEGIN="# >>> camstrument kiosk >>>"
MARK_END="# <<< camstrument kiosk <<<"

KIOSK=0
UNINSTALL=0
for arg in "$@"; do
  case "$arg" in
    --kiosk) KIOSK=1 ;;
    --uninstall) UNINSTALL=1 ;;
    -h|--help) sed -n '2,10p' "$0"; exit 0 ;;
    *) echo "Unknown option: $arg (try --help)"; exit 1 ;;
  esac
done

if [ "$(id -u)" -eq 0 ]; then
  echo "Run this as your normal user, not with sudo. It asks for sudo itself when needed."
  exit 1
fi

say() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }
warn() { printf '\033[1;33m!! %s\033[0m\n' "$*"; }

remove_kiosk() {
  if [ -f "$AUTOSTART" ]; then
    sed -i "/^${MARK_BEGIN}\$/,/^${MARK_END}\$/d" "$AUTOSTART"
  fi
}

if [ "$UNINSTALL" -eq 1 ]; then
  say "Removing Camstrument's service, menu entry and kiosk auto-start"
  sudo systemctl disable --now camstrument.service 2>/dev/null || true
  sudo rm -f "$SERVICE"
  sudo systemctl daemon-reload
  rm -f "$LAUNCHER"
  remove_kiosk
  echo "Done. The camstrument folder itself is untouched."
  exit 0
fi

# ---------- checks ----------
command -v python3 >/dev/null || { echo "python3 is missing: sudo apt install -y python3"; exit 1; }

CHROMIUM="$(command -v chromium || command -v chromium-browser || true)"
if [ -z "$CHROMIUM" ]; then
  warn "Chromium wasn't found. Install it with: sudo apt install -y chromium"
fi

# ---------- local web server, started at boot ----------
say "Installing the local web server as a service (camstrument.service)"
sudo tee "$SERVICE" >/dev/null <<EOF
[Unit]
Description=Camstrument local web server
After=network.target

[Service]
User=$(id -un)
ExecStart=/usr/bin/env python3 "${APP_DIR}/serve.py" --no-browser --port ${PORT}
Restart=on-failure

[Install]
WantedBy=multi-user.target
EOF
sudo systemctl daemon-reload
sudo systemctl enable --now camstrument.service
sudo systemctl restart camstrument.service

for _ in 1 2 3 4 5 6 7 8 9 10; do
  if python3 -c "import urllib.request; urllib.request.urlopen('${URL}', timeout=1)" 2>/dev/null; then
    echo "Server is up at ${URL}"
    break
  fi
  sleep 0.5
done

# ---------- app menu entry ----------
if [ -n "$CHROMIUM" ]; then
  say "Adding Camstrument to the app menu"
  mkdir -p "$(dirname "$LAUNCHER")"
  cat >"$LAUNCHER" <<EOF
[Desktop Entry]
Type=Application
Name=Camstrument
Comment=Play music by moving in front of your camera
Exec=${CHROMIUM} --ozone-platform-hint=auto --app=${URL} --autoplay-policy=no-user-gesture-required
Icon=${APP_DIR}/icons/icon-192.png
Categories=AudioVideo;Audio;
Terminal=false
EOF
fi

# ---------- kiosk: full screen at boot ----------
remove_kiosk
if [ "$KIOSK" -eq 1 ]; then
  if [ -z "$CHROMIUM" ]; then
    warn "Skipping kiosk: Chromium isn't installed."
  else
    if ! command -v labwc >/dev/null; then
      warn "This desktop doesn't look like labwc (the Raspberry Pi OS default), so ${AUTOSTART} may not run."
    fi
    say "Setting up kiosk mode: Camstrument opens full screen when you log in"
    mkdir -p "$(dirname "$AUTOSTART")"
    # --use-fake-ui-for-media-stream auto-allows the camera prompt. That's fine
    # for this kiosk, which only ever opens Camstrument on localhost, and it uses
    # its own browser profile so your normal Chromium is unaffected.
    cat >>"$AUTOSTART" <<EOF
${MARK_BEGIN}
(sleep 4 && "${CHROMIUM}" --ozone-platform-hint=auto --kiosk --user-data-dir="${HOME}/.config/camstrument-kiosk" \\
  --noerrdialogs --disable-infobars --no-first-run --password-store=basic \\
  --autoplay-policy=no-user-gesture-required --use-fake-ui-for-media-stream \\
  "${URL}?autostart=camera") &
${MARK_END}
EOF
    echo "Kiosk will start at the next login. To leave it, press Alt+F4."
  fi
fi

# ---------- report on camera and sound ----------
say "USB cameras found"
# Only list USB cameras: the Pi's own video hardware (pispbe, hevc) also shows up in v4l2.
if command -v v4l2-ctl >/dev/null; then
  CAMS="$(v4l2-ctl --list-devices 2>/dev/null | awk '/\(usb-/{print; getline; print}' || true)"
  if [ -n "$CAMS" ]; then echo "$CAMS"; else echo "(none: plug in a USB webcam)"; fi
else
  ls /dev/video* 2>/dev/null || echo "(no /dev/video devices: plug in a USB webcam)"
fi

say "Sound outputs found"
aplay -l 2>/dev/null | grep -E "^card" || warn "No sound devices found."
echo "Pick the output (case jack, HDMI or USB) from the speaker icon on the taskbar."

say "All set"
echo "Open Camstrument from the app menu, or browse to ${URL}"
[ "$KIOSK" -eq 1 ] && echo "Reboot to try kiosk mode: sudo reboot"
echo "To update later: cd \"${APP_DIR}\" && git pull   (then reload the page)"
