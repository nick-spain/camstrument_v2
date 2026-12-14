# Camstrument v2: how the original works, and the plan

Status: Phases 1–3 built, plus fingertip mode (2026-12-10), tested on the Pi 5 over SSH (2026-12-11), plus features from Sean Brewer's talk (see "What the 2015 talk adds" at the end).

## 1. What's in this repo today

`nick-spain/camstrument_v2` is a new repo, not a GitHub fork. It contains only a README, so there is no code to port yet.

Sean Brewer's original is two public repos from May 2015:

| Repo | Language | Role |
|---|---|---|
| [seabre/camstrument_client](https://github.com/seabre/camstrument_client) | Python 2 + OpenCV 2 | Watches the camera and sends "motion in cell x,y" messages over UDP |
| [seabre/overtone-in-motion](https://github.com/seabre/overtone-in-motion) | Clojure + Overtone (a SuperCollider front end) | Listens on UDP port 10001 and plays a piano note for each message |

The demo video, ["Computer Vision With Python And OpenCV w/Sean Brewer"](https://www.youtube.com/watch?v=cpfBpndtUmU) (May 2015, 44 min), is a recorded meetup talk. This section was first written from the code alone; the talk is summarized in "What the 2015 talk adds" at the end.

## 2. How the original works

**Camera side** (`camstrument_client.py`):

1. Opens camera `CAMERA` (default 0) with `cv2.VideoCapture` and keeps the last three frames in grayscale.
2. **Three-frame differencing:** `absdiff(next, curr) AND absdiff(curr, prev)`. Something counts as motion only when a pixel changed across both frame pairs, which filters out one-frame noise.
3. Thresholds the result to black and white (`THRESHOLD`, default 20 of 255), then erodes it with a 2×2 kernel to remove speckles.
4. Splits the frame into a `GRID_COUNT` × `GRID_COUNT` grid (default 8×8). Any cell with motion pixels sends the UDP string `"x,y"` (column,row) to `IP:PORT` (default 127.0.0.1:10001).
5. `DEBUG=True` shows the motion mask in a window, and Esc quits.

**Sound side** (`motion.clj`):

1. Loads Overtone's sampled piano and builds a note table with 8 rows, each holding the E4 pentatonic scale.
2. For each UDP packet `"x,y"` it plays `notes[x][y]` on the piano at volume 0.5. In other words, the column picks the row of the note table and the camera row picks the note.
3. It also has some unrelated code for an OSC "GridStrument" iPad controller that drives a plucked-string synth, plus a GLSL visual (`shadertone`). Neither is part of the camera instrument.

**Quirks worth knowing** (I'll fix these in v2 rather than copy them):

- **No debouncing.** Every moving cell sends a message every frame, so a waving hand retriggers piano notes about 30 times a second.
- Each pentatonic row has only 6 notes but the grid has 8 rows, so motion in the bottom two rows should look up a note that doesn't exist (`nil`). Those rows are probably silent or throw an error.
- All 8 columns play the same scale, so left-to-right position doesn't change the sound.
- The client is Python 2 code using the OpenCV 2 API (`xrange`, `cv2.CV_WINDOW_AUTOSIZE`). It won't run on a current Python or OpenCV without changes.
- The sound side needs a JVM, Leiningen and a SuperCollider server. That's a heavy setup for a Raspberry Pi and impossible in a browser.

The core idea is small: three-frame difference, a grid, and one note per active cell. It runs comfortably in a browser with no OpenCV at all.

## 3. License: what it means for a public demo

- `camstrument_client` has **no license** (the GitHub API reports `license: null`, and there's no LICENSE file). By default that means all rights reserved: you can read it, but you have no permission to copy or redistribute the code.
- `overtone-in-motion`'s README contains the Leiningen template text ("Copyright © 2015 FIXME … Eclipse Public License"). That's boilerplate, not a clear grant, so treat this repo the same way.
- **What follows:** write v2 from scratch in JavaScript and don't copy any of Sean's code. The technique (frame differencing, a grid, notes) is a general idea and isn't protected. Credit him on the page and in the README, e.g. "Inspired by Sean Brewer's camstrument (2015)" with links. Optionally, email him to say hello or ask him to add a license; it's a nice gesture but not required for a clean-room rewrite.
- Choose a license for your own v2 (MIT is the simple default) and add the LICENSE file in phase 1.
- Audio assets need their own license check. Use synthesized sounds, or samples with a clear license such as the Salamander Grand Piano (CC-BY 3.0, needs credit). Don't reuse Overtone's sample set without checking its license.

## 4. Recommended architecture: one static web app, used everywhere

```
getUserMedia (webcam) ─▶ <video> ─▶ small canvas (e.g. 160×120, grayscale)
      ─▶ 3-frame diff + threshold + speckle filter (plain JS, typed arrays)
      ─▶ grid of cell activity (with per-cell cooldown / note-on-note-off)
      ─▶ music mapping (scale, root, rows=pitch, columns=instrument/octave/pan)
      ─▶ Web Audio (Tone.js: sampler or synths) ─▶ speakers
      ─▶ overlay canvas: mirrored video + lit-up grid cells
```

- **Stack:** Vite + TypeScript, no UI framework, with Tone.js for audio. The build output is static files with no backend, and all video stays on the user's device (say so on the page; it's a good privacy point for a portfolio).
- **Why not OpenCV.js:** it's a multi-megabyte WASM download for about 30 lines of pixel math. Doing it in plain JS on a downscaled frame is about 19k pixels per frame, which is trivial even on a Pi.
- **Hosting:** any static host with HTTPS (getUserMedia only works on HTTPS or localhost), e.g. GitHub Pages now and a subpath of your portfolio site later. Set Vite's `base` so it works under `/camstrument/`.
- **Running standalone on Windows, macOS, Linux and Pi:** make the same app an installable **PWA** (manifest + service worker), so after one visit it installs like an app and works offline. A one-line local server (`npx serve dist` or `python -m http.server`) covers fully offline machines.
  - Electron or Tauri would add 100+ MB (or native build toolchains per OS) and wouldn't make the camera or audio any better, so I recommend against them unless you later need something a browser can't do, like MIDI to a DAW without Web MIDI or GPIO.
- **Pi:** run Chromium in kiosk mode pointing at the local copy, and auto-start it on boot. Same code, nothing to fork.

## 5. Raspberry Pi specifics

- **Which model:** a Pi 5 (4 or 8 GB) or a Pi 4 (4 GB+) runs Chromium plus this app well. A Pi 3B+ / Zero 2 W struggles with Chromium; for those, a small headless Python version (OpenCV + a software synth) would be the fallback, but I'd only build it if you have one of those boards. **Which Pi did you get?**
- **Camera:**
  - A **USB webcam** is the recommended choice: it works with Chromium's getUserMedia out of the box, any cheap 720p one is fine, and it's what laptop users will have anyway.
  - The **Pi Camera Module** (CSI ribbon) goes through libcamera, which browsers don't always see as a normal webcam. It can be made to work (e.g. libcamera's V4L2 compatibility layer), but expect extra fiddling. Treat it as an optional later step.
- **Audio out:**
  - The **Pi 5 has no 3.5 mm headphone jack.** Use HDMI audio (a monitor or TV with speakers), a cheap USB audio adapter, Bluetooth (adds noticeable latency, which is bad for an instrument), or an I2S DAC HAT.
  - The Pi 4's jack works but is a bit noisy.
  - In every case, pick the output device in Raspberry Pi OS's volume menu (PipeWire).
- **Performance:** process at 160×120 or 320×240 and keep the camera at 640×480/30 fps. Audio latency through Chromium on PipeWire is usually 20–50 ms, which is fine for this. A heatsink or fan on a Pi 5 is worth having.
- **Setup steps** (I'll write these out properly in phase 3): flash Raspberry Pi OS (64-bit, desktop) with Raspberry Pi Imager → plug in webcam + audio → copy the built app or clone the repo → `chromium-browser --kiosk --use-fake-ui-for-media-stream http://localhost:8080` from an autostart entry, with a tiny local static server as a systemd service. The flag auto-allows the camera prompt; only use it on your own kiosk Pi.

## 6. Phased plan

| Phase | What you get | Size |
|---|---|---|
| **1. Core web app** | Vite + TS project, MIT LICENSE, credits. Webcam → motion grid → notes in Web Audio, with debouncing, a mirrored video and grid overlay, and a "click to start" button (browsers need a click before audio can play). Runs locally in any browser. | Main chunk |
| **2. Make it fun to play** | Controls for grid size, sensitivity, scale and root, and sound (piano sampler / synth / pads). Columns mapped to something audible (octave, pan or instrument). Reverb. Settings saved in localStorage. A "motion only" view. | Medium |
| **3. Standalone + Pi** | PWA install + offline. Docs for running locally on Win/Mac/Linux. Pi kiosk setup script + guide, tested on your Pi with a USB webcam. | Medium; needs your Pi for testing |
| **4. Hosting** | GitHub Pages deploy via a GitHub Actions workflow now; base-path ready for your portfolio site later. Short README with a GIF. | Small |
| Optional | Pi Camera Module support, Web MIDI out (play a DAW or synth), a headless Python version for older Pis, hand tracking (MediaPipe) as an alternative "play mode". | Later |

I'll check with you before each phase. Phase 1 is ready to start once you approve.

## Changes since the first draft

- **No build step.** Node.js wasn't installed, and a zero-dependency app is simpler anyway: plain JavaScript modules, HTML and CSS that any static server can host as-is (Python's `http.server` locally, GitHub Pages, your portfolio, a Pi). Tone.js is replaced by a small Web Audio engine of my own (`js/audio.js`), so there are no sample files to license. TypeScript, tests or a bundler can come later if they're worth it.
- **Visuals and settings came forward into Phase 1** (you asked to see and tweak the visuals and sound). The panel already covers detection, grid, scale/key, instrument, reverb/echo, and many visual options (camera opacity, motion overlay color, glow shape/fade, ripples, trails, note names, spectrum). Settings persist in localStorage.
- **Demo mode** (a fake camera with moving shapes) so visitors without a webcam, or who'd rather not share it, can still try it.
- **Phase 2 is now mostly about feel:** presets, better default sounds, more visual styles, and tuning against a real camera.

## Phase 2 (done)

- **Shadows and low light** (from testing with a real webcam): a shadow filter that ignores changes in brightness alone, unless the color changes too. Also optional noise smoothing, a threshold that rises automatically with camera noise, and rejection of frames where most of the image changes at once (lights, auto-exposure). The stats overlay shows the live threshold and noise level.
- **Presets:** 7 style presets (sound + visuals), 2 room presets (detection only), and your own saved presets.
- **New visuals:** a glowing motion trail (the default motion style) and particle bursts on each note.
- **Sound:** a kalimba voice, and a Dynamics control (how much motion affects loudness).
- **Limits:** the demo's synthetic hands can't show real shadows or a dark room. The filter defaults are a starting point to tune with a real camera.

## Fingertip mode (done)

- **Play with → Fingertips:** MediaPipe Hand Landmarker (v1.3.0, Apache-2.0) finds 21 points per hand, and only fingertips play the grid. Shadows and background movement are ignored. Two ways to play: *touch* (index fingers or all five) and *pinch* (thumb + index, drag while pinching).
- **Loading:** loaded from a CDN the first time it's switched on (about 23 MB, then cached). For the offline Pi kiosk (Phase 3), bundle the files locally instead.
- **Tested:** loading, detection on a sample photo (both hands found, 6–33 ms per frame on this PC), skeleton alignment with and without mirroring, and notes firing as fingertips cross squares. Also tested live with a real webcam: both fingertip (touch) and pinch modes work well (Nick, 2026-12-13). On the Pi 5, hand tracking runs at about 16 fps (~33 ms/frame).

## Soundscapes and background music (direction, 2026-12-13)

Nick wants Camstrument to make soundscapes / background music that actually sounds good — not just one-shot triggered notes — so it can sit underneath while he plays guitar or another instrument. This means:

- **Richer, layered output** — pads, drones, slow arpeggios, reverb-washed textures — rather than only single plucks, tuned to sound musical in a mix.
- **A wide range of instrument voices to choose from.** The Web Audio synth in `js/audio.js` already has marimba, kalimba, keys, bell, pluck, pad and chiptune; the direction is to expand and blend these into ambient layers, with pleasing defaults that sound good with no tuning.
- **Musical in context** — it should support, not compete with, a human playing another instrument on top.

Related future goal: **auto-tracking** so Nick can walk around the room and play (see the next section).

## Later idea: a camera that follows you around the room

Goal: a background instrument you play while walking around. The camera keeps you in the shot, and your body movement drives the sound.

1. **Body tracking instead of hands.** Fingertips are too small to track from across a room. MediaPipe's Pose Landmarker (same library) tracks 33 body points (wrists, elbows, knees, head), so the music could follow arm swings, steps and where you are in the room.
2. **Keeping you in frame, two hardware routes:**
   - **Off-the-shelf auto-tracking webcam** (an "AI tracking" USB webcam with a built-in gimbal). It follows you by itself and shows up as a normal webcam, so it needs no code changes. The quickest path.
   - **DIY pan-tilt on the Pi:** two servos (a pan-tilt kit or HAT) on the Pi 5. The browser can't drive the Pi's GPIO pins directly, so a small local service on the Pi would take "person is left/right/up/down of center" from the web app over a WebSocket and turn the servos. The app already knows where you are from body tracking. Needs care: smoothing so it doesn't jitter, and limits so it can't over-rotate.
3. **Wider view alternative:** a wide-angle webcam might be enough with no motors at all.

Order: body-tracking mode first (works with any camera), then motors once the hardware is chosen.

## Phase 3 (done)

- **Installable and offline:** a web app manifest, icons and a service worker. The app's own files are fetched network-first, so edits show up, with the cached copy used offline. The MediaPipe files are cached after first use. Tested in the browser: with the server stopped, the app reloaded, auto-started and loaded hand tracking from the cache.
- **`serve.py`:** a cross-platform local server (Python 3, no installs). It sets file types explicitly (Windows can serve .js as text/plain, which breaks modules) and refuses a port that's already in use.
- **Auto-start:** `?autostart=camera|demo` skips the start screen. If the browser blocks sound until a click, the app shows "tap to turn the sound on" instead of hanging.
- **Raspberry Pi:** `pi/setup.sh` installs a systemd service for the server and an app-menu entry, and with `--kiosk` adds a labwc autostart entry that opens Chromium full screen with camera and sound allowed. `pi/README.md` covers hardware (USB webcam; audio via the Argon ONE V5 jack, HDMI or USB), setup, updating and troubleshooting.
- **Tested on the Pi 5** over SSH: demo mode in kiosk ran at about 23 fps. The always-on service was later replaced by `pi/camstrument.sh`, which runs the server only while the app is open. Still open: the exact Argon V5 audio setup (follow Argon's manual).

## What the 2015 talk adds

From the full transcript and the recording at 720p (its highest), with the projector zoomed to fill the frame so the slides and code are readable:

- **Setup:** a webcam on a Banana Pi (a Raspberry Pi 2-class board with gigabit Ethernet) ran the Python/OpenCV detector and sent the active grid cell to a laptop running Clojure/Overtone, which made the sound. He first wrote the detector in Clojure too, but it was too slow on the board.
- **Detection, built up step by step:** a single frame difference (picked up the ceiling's duct work when he moved fast), then three-frame differencing combined with a bitwise AND (removed those artifacts), then erosion to remove speckles from lighting. Then an 8×8 grid, and a cell plays when its average brightness in the motion image passes a threshold. v2 does all of this, plus the shadow, noise and flash handling.
- **The code on screen** matches the published `camstrument_client` line for line: `bitwise_and` of the two differences, threshold, erode with a 2×2 kernel, tiles from `GRID_COUNT`, and `is_b_or_w`, which calls a tile active when its mean in the motion image is above about 2 out of 255 (under 1% of the tile moving). Every active tile was sent on every frame, with no cooldown.
- **What it looked like:** while explaining the code he showed the motion window: sparse white strokes, mostly outlines, on black. The live demo had no picture at all (the projector showed the "DEMO" slide); the Banana Pi just made the laptop play notes. An audience member held up a phone playing a video to the camera.
- **Music:** the 8×8 grid was mapped to a **D minor 7** chord. He meant it to **change chords** over time but it wasn't working that night. He said his grid "doesn't sound like I think it should".
- **Playing along:** he played a Misa Kitara (a guitar-like touch-screen instrument that speaks OSC) on top of the camera's notes.
- **Uses he described:** point it at anything with a repeating pattern (a ceiling fan) for a continuous piece; point it at a video playing on a screen; put cameras around the city (in front of the library, at traffic) and "play the city"; stream the sound online.
- **Audience ideas:** save the video; instead of a grid, use the motion's direction and strength (a vector) to pick notes.

**Added to v2 from this:** chord mode with timed progressions (and a one-chord vamp), a "2015 demo: D minor 7" preset (piano, short cooldown, and his white-on-black motion look), video files as an input, recording to a video file, and MIDI output for playing along or recording into a DAW.

**Later ideas from the talk:**

- **Direction mode:** compute the overall motion direction and strength (optical flow or the motion centroid) and map angle to pitch and strength to volume, instead of grid cells.
- **Camera node and sound node:** like the 2015 split, run detection on one device (say, the second Pi with the ribbon camera and touch screen) and send notes over the network (WebSocket or OSC) to another that makes the sound. Fits with the follow-me camera idea.
- **Network camera input:** play from an IP camera or stream, for the "play the city" idea.

