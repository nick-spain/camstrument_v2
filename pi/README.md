# Camstrument on a Raspberry Pi

Tested target: Raspberry Pi 5 (16 GB) in an Argon ONE V5 case, Raspberry Pi OS (64-bit, desktop). A Pi 4 with 4 GB or more should also work. The app runs in Chromium, served from the Pi itself, so it works without internet once it's set up (fingertip mode needs internet the first time it's switched on, to download the hand-tracking model).

## What you need

- **A USB webcam.** Any UVC webcam works with Chromium out of the box (tested with a "1080P Pro Stream" webcam). The Pi Camera Module (ribbon cable) needs extra setup before browsers can see it, so start with USB.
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

1. Adds **Camstrument** to the app menu. Nothing runs in the background: opening it starts the small local server, and closing the window stops it.
2. Removes the always-on service that earlier versions of this script installed, if it's there.
3. Lists the cameras and sound outputs it finds.

You can also start it from a terminal, or over SSH (it finds the Pi's desktop on its own):

```
bash ~/camstrument/pi/camstrument.sh            # app window
bash ~/camstrument/pi/camstrument.sh --camera   # skip the start screen
bash ~/camstrument/pi/camstrument.sh --kiosk    # full screen; leave with Alt+F4
bash ~/camstrument/pi/camstrument.sh --camera --preset brewer2015   # open in the 2015 demo look
```

The first time it opens the camera, Chromium asks for permission: click **Allow while visiting the site**. It remembers that (the launcher uses its own Chromium profile, so your normal browser is untouched).

Then pick your sound output: right-click the speaker icon on the taskbar and choose the Argon jack, HDMI or USB device.

### Kiosk mode (boots straight into Camstrument)

```
bash pi/setup.sh --kiosk
sudo reboot
```

After logging in, Chromium opens Camstrument full screen with the camera already started, and sound starts without a click. Allow the camera once (from the menu entry or the kiosk); after that it isn't asked again. Press **Alt+F4** to leave it.

To turn kiosk mode off again, run `bash pi/setup.sh` without `--kiosk`. To remove everything: `bash pi/setup.sh --uninstall`.

## Updating

```
cd ~/camstrument && git pull
```

Then reload the page (or reboot in kiosk mode). There's nothing to rebuild.

## Performance tips

Measured on a Pi 5 (16 GB) with a USB webcam, in the app window: about 37 frames per second in motion mode (about 23 in full-screen kiosk demo at 1080p). Fingertip mode runs at about 16 frames per second: hand tracking takes about 33 ms per frame on the Pi's GPU (Broadcom V3D through WebGL 2), the same with one hand or two.

- Set **Detection resolution** to 120 px or 80 px if motion mode feels sluggish. The stats overlay (top left) shows frames per second.
- Fingertip mode is heavier than motion mode (about 16 fps). Tracking one hand instead of two didn't make it faster in testing.
- The Argon case's fan keeps the Pi 5 from slowing down when it gets hot.

## Troubleshooting

| Problem | Try |
|---|---|
| "Camera permission was blocked" | Clicked "Never allow" by mistake? Remove `~/.config/camstrument-browser` (the launcher's own browser profile) and open Camstrument again: it asks again. |
| No camera found | `v4l2-ctl --list-devices` should list your webcam by name. Try another USB port, or unplug and replug it. |
| No sound | Check the taskbar speaker icon's output, and that the app's **Mute** isn't on. `speaker-test -t wav -c 2` plays a test sound. For the Argon jack, make sure the case's setup has been done (see above). |
| Blank screen or nothing opens | Wait a few seconds after login. Run `bash ~/camstrument/pi/camstrument.sh` in a terminal to see its messages (for example, port 8080 already in use). |
| Chromium says "Missing X server" when started over SSH | Use `pi/camstrument.sh`, which handles this. Started by hand, Chromium can't tell the desktop uses Wayland: add `--ozone-platform=wayland` and set `WAYLAND_DISPLAY=wayland-0` and `XDG_RUNTIME_DIR=/run/user/$(id -u)`. |
| Port 8080 already in use | Something else uses it. Stop that, or start Camstrument on another port: `CAMSTRUMENT_PORT=8090 bash ~/camstrument/pi/camstrument.sh`. |

## Pi Camera Module (ribbon cable)

Chromium on Raspberry Pi OS Bookworm doesn't see the Camera Module directly: it isn't a USB (UVC) camera, and it's driven through libcamera. Options when you get to it:

- Run the launcher through `libcamerify` (from the `libcamera-tools` package), which makes libcamera cameras look like ordinary webcams to programs that don't support libcamera. Untested here.
- Turn PipeWire camera support back on (remove `--disable-features=WebRtcPipeWireCamera` from `pi/camstrument.sh`). Desktop apps then reach cameras through the desktop's camera portal, which can include libcamera cameras, at the cost of an extra "Turn on camera?" prompt. The launcher turns it off because, with a USB webcam, it only adds that prompt.

## Remote testing (for development)

`--debug` lets another computer control the page over SSH, to change settings, read the stats and take screenshots without touching the Pi:

```
bash ~/camstrument/pi/camstrument.sh --camera --debug     # on the Pi
ssh -N -L 9222:localhost:9222 raspberrypi                 # on your computer, leave running
python pi/remote.py hud                                   # on your computer
python pi/remote.py set playMode hands
python pi/remote.py shot page.png
```

The control port only listens on the Pi itself (127.0.0.1), so it's reachable only through SSH. Anyone who can reach it can control that Chromium window, so only use `--debug` while testing; the menu entry and kiosk never turn it on.
