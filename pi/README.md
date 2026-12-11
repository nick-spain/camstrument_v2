# Camstrument on a Raspberry Pi

Tested target: Raspberry Pi 5 (16 GB) in an Argon ONE V5 case, Raspberry Pi OS (64-bit, desktop). A Pi 4 with 4 GB or more should also work. The app runs in Chromium, served from the Pi itself, so it works without internet once it's set up (fingertip mode needs internet the first time it's switched on, to download the hand-tracking model).

## What you need

- **A USB webcam.** Any UVC webcam works with Chromium out of the box. The Pi Camera Module (ribbon cable) needs extra setup before browsers can see it, so start with USB.
- **Speakers or headphones.** The Pi 5 has no headphone jack, so use one of:
  - **The Argon ONE V5's front 3.5 mm jack** (it has its own audio chip). It's off until the case's setup is done: follow the Argon ONE V5 manual or Argon40's setup script, which also sets up the fan and power button. Afterwards, `aplay -l` should list an extra sound card.
  - **HDMI:** a monitor or TV with speakers.
  - **A USB audio adapter** into powered speakers.
  - Avoid Bluetooth speakers: their delay is noticeable on an instrument.
- **A screen, keyboard and mouse** for setup. After that, kiosk mode can run hands-free.

## Setup

Open a terminal on the Pi (or connect over SSH) and run:

```
sudo apt update && sudo apt install -y git chromium
git clone https://github.com/nick-spain/camstrument_v2 ~/camstrument
cd ~/camstrument
bash pi/setup.sh
```

This:

1. Installs a small service that serves the app on `http://localhost:8080` and starts at every boot.
2. Adds **Camstrument** to the app menu (it opens in its own window).
3. Lists the cameras and sound outputs it finds.

Then pick your sound output: right-click the speaker icon on the taskbar and choose the Argon jack, HDMI or USB device.

### Kiosk mode (boots straight into Camstrument)

```
bash pi/setup.sh --kiosk
sudo reboot
```

After logging in, Chromium opens Camstrument full screen with the camera already started. Sound starts without a click, and the camera permission prompt is skipped (the kiosk only ever opens Camstrument on this Pi). Press **Alt+F4** to leave it.

To turn kiosk mode off again, run `bash pi/setup.sh` without `--kiosk`. To remove everything: `bash pi/setup.sh --uninstall`.

## Updating

```
cd ~/camstrument && git pull
```

Then reload the page (or reboot in kiosk mode). There's nothing to rebuild.

## Performance tips

Measured on a Pi 5 (16 GB) driving a 1080p monitor, demo mode in kiosk: about 23 frames per second for the visuals, with notes and sound running smoothly.

- Set **Detection resolution** to 120 px or 80 px if motion mode feels sluggish. The stats overlay (top left) shows frames per second.
- Fingertip mode is heavier than motion mode. If it lags, track **one hand** instead of two.
- The Argon case's fan keeps the Pi 5 from slowing down when it gets hot.

## Troubleshooting

| Problem | Try |
|---|---|
| "Camera permission was blocked" | In the menu-launched window, click the camera icon in the address bar and allow it. In kiosk mode it's allowed automatically. |
| No camera found | `v4l2-ctl --list-devices` should list your webcam by name. Try another USB port, or unplug and replug it. |
| No sound | Check the taskbar speaker icon's output, and that the app's **Mute** isn't on. `speaker-test -t wav -c 2` plays a test sound. For the Argon jack, make sure the case's setup has been done (see above). |
| Blank screen in kiosk mode | Wait a few seconds after login. Check the service: `systemctl status camstrument`. |
| Chromium says "Missing X server" when started over SSH | Over SSH it can't tell the desktop uses Wayland. Add `--ozone-platform=wayland` and set `WAYLAND_DISPLAY=wayland-0` and `XDG_RUNTIME_DIR=/run/user/$(id -u)`. |
| Port 8080 already in use | Something else uses it. Stop that, or change `PORT=` at the top of `pi/setup.sh` and run it again. |
