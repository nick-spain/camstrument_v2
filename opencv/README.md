# Camstrument — OpenCV (Python 3)

Play sound with motion, using a webcam and OpenCV, in Python 3.

This is an **original, clean reimplementation** of the technique in
**Sean Brewer's** original camstrument client
(https://github.com/seabre/camstrument_client, Python 2 / OpenCV 2).
His repo has no license to copy, so this is written from scratch — same
approach, current OpenCV (`opencv-python`), Python 3, with a self-contained
sound mode so it runs without a separate server.

> **Runs locally, not in a browser.** This is a desktop/Pi program: it reads
> your webcam directly and plays sound on your machine. It does **not** run on
> GitHub Pages or in a web page. For the *in-browser* motion-instrument
> (MediaPipe hand tracking), see the rest of this repo (Camstrument v2).

## Requirements

- Python 3.8+
- A webcam
- `opencv-python`, `numpy` (core)
- `simpleaudio` (optional, for the built-in tone mode)

## Install

```bash
cd opencv
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
```

## Run

```bash
# see the motion mask in a window (ESC to quit) — best first look
python caminstrument.py --debug

# play a note (pentatonic scale) each time a grid cell has motion
python caminstrument.py --sound tone --verbose

# send "x,y" over UDP to a SuperCollider server (Sean's original protocol)
python caminstrument.py --sound udp --udp-host 127.0.0.1 --udp-port 10001
```

## Options

| Flag | Env | Default | Meaning |
|------|-----|---------|---------|
| `--camera` | `CAMERA` | `0` | camera index |
| `--cols` | `COLS` | `8` | grid columns (left→right = higher pitch) |
| `--rows` | `ROWS` | `8` | grid rows (top = higher octave) |
| `--threshold` | `THRESHOLD` | `20` | 0–255 difference that counts as motion |
| `--sound` | — | `tone` | `tone`, `udp`, or `off` |
| `--udp-host` | `IP` | `127.0.0.1` | UDP destination host (`--sound udp`) |
| `--udp-port` | `PORT` | `10001` | UDP destination port (`--sound udp`) |
| `--debug` | `DEBUG` | off | show the motion-mask window (ESC to quit) |
| `--verbose` | — | off | print each motion event |

Sean's original read all settings from environment variables (`CAMERA`, `IP`,
`PORT`, `THRESHOLD`, `DEBUG`); those are still honored as defaults, and
`GRID_COUNT` maps to both `--rows` and `--cols`.

## How it works

1. Grab three consecutive grayscale frames (prev / curr / next).
2. Motion = pixels that changed across **both** `absdiff(next, curr)` and
   `absdiff(curr, prev)` — this filters out one-frame noise. Threshold and
   erode to a clean mask.
3. Split the frame into a `rows × cols` grid. Any cell with motion is "struck."
4. Each struck cell emits an event:
   - `tone` → plays a pentatonic note (column = scale degree, row = octave).
   - `udp` → sends `x,y` to your SuperCollider server (your server maps it to
     a sound, as in Sean's system).
   - `off` → just prints the event (motion detection only).

## Raspberry Pi / headless

- Install `opencv-python-headless` instead of `opencv-python` (no GUI).
- There's no window on a headless Pi, so use `--sound udp` (point at a
  SuperCollider server) or `--sound tone` if a sound card is available.
- `--debug` needs a display; skip it headless.

## Credits

- Concept & original Python 2 client: **Sean Brewer**
  (https://github.com/seabre/camstrument_client).
- This Python 3 / `opencv-python` reimplementation: original code, not a copy.
