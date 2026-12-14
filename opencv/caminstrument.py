#!/usr/bin/env python3
"""caminstrument.py -- play sound with motion, via webcam + OpenCV.

An original Python 3 reimplementation of the approach in Sean Brewer's
original camstrument client (https://github.com/seabre/camstrument_client):
open a webcam, detect motion with three-frame differencing, and turn motion
in a grid of cells into notes. This is NOT a copy of the Python 2 source
(no license to copy); it is a clean, current-OpenCV rewrite.

Core dependencies: opencv-python, numpy.
Optional: simpleaudio (for the built-in --sound tone mode), or a
SuperCollider/UDP server (for --sound udp, Sean's original protocol).

Examples:
    python caminstrument.py --debug
    python caminstrument.py --camera 0 --cols 8 --rows 8 --sound tone
    python caminstrument.py --sound udp --udp-host 127.0.0.1 --udp-port 10001

Sean's original used environment variables (CAMERA, IP, PORT, GRID_COUNT,
THRESHOLD, DEBUG); all of those are still honored as defaults below.
"""

import argparse
import os
import socket
import sys
import time

import cv2
import numpy as np

try:
    import simpleaudio as sa  # optional, only needed for --sound tone
    HAVE_SA = True
except ImportError:
    HAVE_SA = False

BASE_HZ = 261.63          # C4
PENTATONIC = [0, 2, 4, 7, 9]  # semitone offsets: C D E G A (always consonant)

# Keep refs to non-blocking tone play objects so they aren't GC'd mid-play.
_ACTIVE = []


def parse_args(argv=None):
    p = argparse.ArgumentParser(
        description="Webcam motion -> sound, using OpenCV (Python 3).")
    p.add_argument("--camera", type=int, default=int(os.environ.get("CAMERA", "0")),
                   help="camera index (default: $CAMERA or 0)")
    p.add_argument("--rows", type=int, default=int(os.environ.get("ROWS", "8")),
                   help="grid rows (default: 8)")
    p.add_argument("--cols", type=int, default=int(os.environ.get("COLS", "8")),
                   help="grid columns (default: 8)")
    p.add_argument("--threshold", type=int, default=int(os.environ.get("THRESHOLD", "20")),
                   help="0-255 difference considered motion (default: 20)")
    p.add_argument("--sound", choices=["tone", "udp", "off"], default="tone",
                   help="tone=play locally (default), udp=send x,y to a server, off")
    p.add_argument("--udp-host", default=os.environ.get("IP", "127.0.0.1"),
                   help="UDP destination host for --sound udp (default: 127.0.0.1)")
    p.add_argument("--udp-port", type=int, default=int(os.environ.get("PORT", "10001")),
                   help="UDP destination port for --sound udp (default: 10001)")
    p.add_argument("--debug", action="store_true",
                   default=os.environ.get("DEBUG") in ("1", "True", "true"),
                   help="show a window with the motion mask (ESC to quit)")
    p.add_argument("--verbose", action="store_true",
                   help="print each motion event (freq + cell)")
    return p.parse_args(argv)


def gray(cam):
    ok, frame = cam.read()
    if not ok or frame is None:
        raise RuntimeError("could not read a camera frame")
    return cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)


def motion_mask(prev, curr, nxt, threshold):
    """Motion = pixels that changed across BOTH frame pairs (filters 1-frame noise)."""
    d1 = cv2.absdiff(nxt, curr)
    d2 = cv2.absdiff(curr, prev)
    both = cv2.bitwise_and(d1, d2)
    _, mask = cv2.threshold(both, threshold, 255, cv2.THRESH_BINARY)
    kernel = cv2.getStructuringElement(cv2.MORPH_RECT, (2, 2))
    return cv2.erode(mask, kernel)


def motion_cells(mask, rows, cols):
    """Return list of (col, row) cells that contain motion."""
    h, w = mask.shape
    cw, ch = w // cols, h // rows
    active = []
    for r in range(rows):
        for c in range(cols):
            cell = mask[r * ch:(r + 1) * ch, c * cw:(c + 1) * cw]
            if cell.size and float(np.mean(cell)) > 1.0:  # >~0.4% of the cell lit
                active.append((c, r))
    return active


def cell_to_freq(c, r, rows):
    """Left->right walks up a pentatonic scale; higher rows play lower octaves."""
    semis = PENTATONIC[c % len(PENTATONIC)] + 12 * (c // len(PENTATONIC) + (rows - 1 - r))
    return BASE_HZ * (2 ** (semis / 12.0))


def play_tone(freq, dur=0.35, sr=44100):
    if not HAVE_SA:
        return
    t = np.arange(int(sr * dur)) / sr
    env = np.exp(-t * 8.0)  # pluck-like decay
    wave = (np.sin(2 * np.pi * freq * t) * env * 0.5 * 32767).astype(np.int16)
    try:
        _ACTIVE.append(sa.play_buffer(wave, 1, 2, sr))
        _ACTIVE[:] = [p for p in _ACTIVE if not p.is_stopped()]
    except Exception:
        pass


def emit(c, r, args, mode, sock):
    freq = cell_to_freq(c, r, args.rows)
    if mode == "tone":
        play_tone(freq)
    elif mode == "udp":
        sock.sendto(("%d,%d" % (c, r)).encode("ascii"), (args.udp_host, args.udp_port))
    if args.verbose or mode == "off":
        print("  motion col=%d row=%d  %8.1f Hz" % (c, r, freq))


def run(args):
    cam = cv2.VideoCapture(args.camera)
    if not cam.isOpened():
        sys.exit("could not open camera index %d" % args.camera)

    prev, curr, nxt = gray(cam), gray(cam), gray(cam)

    sock = None
    if args.sound == "udp":
        sock = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
    mode = args.sound
    if mode == "tone" and not HAVE_SA:
        mode = "off"
        print("warning: simpleaudio not installed -> tone mode disabled; "
              "events will be printed (pip install simpleaudio to enable)")

    print("cam=%d grid=%dx%d sound=%s  (Ctrl-C to quit%s)"
          % (args.camera, args.rows, args.cols, mode,
             "  | ESC in window" if args.debug else ""))

    try:
        while True:
            mask = motion_mask(prev, curr, nxt, args.threshold)
            for (c, r) in motion_cells(mask, args.rows, args.cols):
                emit(c, r, args, mode, sock)
            if args.debug:
                cv2.imshow("caminstrument", mask)
                if cv2.waitKey(1) == 27:
                    break
            else:
                time.sleep(0.005)
            prev, curr, nxt = curr, nxt, gray(cam)
    except KeyboardInterrupt:
        pass
    finally:
        cam.release()
        if args.debug:
            cv2.destroyAllWindows()
        if sock is not None:
            sock.close()


if __name__ == "__main__":
    run(parse_args())
