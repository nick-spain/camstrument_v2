# Camstrument v2

Play music by moving in front of your camera. The camera image is split into a grid, and each cell is a note: wave a hand through it and it plays. It runs entirely in the browser: no install, no server-side processing, and your video never leaves your device.

My own take on Sean Brewer's [camstrument](https://github.com/seabre/camstrument_client) (2015), rewritten from scratch for the browser. See [PLAN.md](PLAN.md) for how the original worked and where this is going.

## Run it locally (Windows, macOS, Linux)

You need a web browser (Chrome, Edge, Firefox or Safari) and Python 3, which is already on macOS, Linux and Raspberry Pi OS (on Windows, install it from python.org or the Microsoft Store).

```
cd camstrument
python serve.py
```

That serves the app on <http://localhost:8080> and opens it in your browser. Click **Start with camera** (or **Try the demo** if you don't have a camera), and turn your sound on. Press Ctrl+C in the terminal to stop it. Use `python3` instead of `python` on macOS and Linux.

Opening `index.html` directly from disk won't work: browsers only allow the camera and JavaScript modules on `http://localhost` or `https://`.

### Install it as an app, and use it offline

In Chrome or Edge, click the install icon at the right end of the address bar (or menu → *Install Camstrument*). It then opens in its own window from your Start menu, Dock or app launcher. After you've opened it once, it keeps working without internet, including fingertip mode once that's been switched on one time.

Auto-start (skips the start screen): add `?autostart=camera` or `?autostart=demo` to the address.

### Raspberry Pi

See [pi/README.md](pi/README.md): a setup script installs it as a service, adds it to the app menu, and can boot the Pi straight into a full-screen kiosk.

## Controls

- **Settings** (or <kbd>S</kbd>): every detection, music, sound and visual setting, saved in your browser.
- **Play with** (top of the settings panel): *Any motion* (the original idea) or *Fingertips*, which uses hand tracking so only your fingertips play: no shadows, no background movement. Fingertips can play by **touch** (a fingertip entering a square) or **pinch** (thumb and index together; keep pinching and drag to play more squares).
- **Presets**: *style* presets change the sound and visuals; *room* presets only tune motion detection for your lighting. **Save current as…** stores your own.
- <kbd>M</kbd> mute, <kbd>F</kbd> full screen, <kbd>L</kbd> show note names.

Tuning tips:

- Shadows playing notes: raise **Ignore shadows**, or load the **Room: low light / shadows** preset. It works by ignoring changes that make a spot darker or lighter without changing its color. Set it too high and a gray sleeve on a gray wall gets ignored too.
- Grainy image in low light: keep **Auto-adjust to camera noise** on, and try **Noise smoothing: Light**. The stats overlay shows the threshold it's using and the noise level it measures.
- Whole picture flickering when lights change or the camera re-exposes: lower **Ignore lighting flashes**.
- Notes firing when nothing moves: raise **Pixel change threshold** or **Cell trigger level**.
- Too busy: raise **Note cooldown**, lower **Max new notes per frame**, or turn off **Repeat while moving**.
- Raspberry Pi or a slow laptop: set **Detection resolution** to 80 or 120.

## How it works

| File | What it does |
|---|---|
| `js/camera.js` | Opens the webcam with `getUserMedia` |
| `js/demo.js` | A fake camera with moving shapes, for people without a webcam |
| `js/motion.js` | Three-frame differencing on a small copy of each frame, with a shadow filter (color vs brightness), auto noise threshold and lighting-flash rejection, then motion per grid cell |
| `js/music.js` | Scales, cell → note mapping, and when a cell triggers (cooldown, hysteresis, notes-per-frame cap) |
| `js/audio.js` | Web Audio synth voices (marimba, kalimba, keys, bell, pluck, pad, chiptune), reverb, echo, compressor |
| `js/visuals.js` | Canvas drawing: camera, motion overlay (solid or glowing trail), note glows, ripples, particles, labels, spectrum |
| `js/settings.js` | Every setting with its default; the panel is generated from this list |
| `js/hands.js` | Hand tracking (MediaPipe Hand Landmarker, loaded from a CDN on first use) and fingertip/pinch triggering |
| `js/presets.js` | Built-in style and room presets, and your saved ones |
| `js/panel.js` | The settings panel |
| `js/main.js` | Wires everything together and runs the frame loop |
| `sw.js`, `manifest.webmanifest` | Offline support and app install |
| `serve.py` | Local web server for any OS (sets file types correctly on Windows) |
| `pi/setup.sh` | Raspberry Pi service, menu entry and kiosk mode |

No build step: plain JavaScript modules, HTML and CSS. The only outside code is Google's [MediaPipe](https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker) hand tracker (Apache-2.0), downloaded from jsDelivr and Google's servers (about 23 MB, then cached) only when you switch to fingertip mode.

## License

MIT. See [LICENSE](LICENSE).
