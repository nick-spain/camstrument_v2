// Hand tracking with Google's MediaPipe Hand Landmarker (Apache-2.0).
// Loaded from a CDN only when hand mode is turned on (~23 MB the first time,
// then cached by the browser). Finds 21 points per hand; we use the fingertips.

import { cellMidi } from './music.js';

const VERSION = '1.3.0';
const CDN = `https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@${VERSION}`;
const MODEL =
  'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task';

export const TIPS = { thumb: 4, index: 8, middle: 12, ring: 16, pinky: 20 };
const WRIST = 0;
const MIDDLE_KNUCKLE = 9;

export class HandTracker {
  constructor() {
    this.status = 'off'; // off | loading | ready | error
    this.error = '';
    this.landmarker = null;
    this.connections = [];
    this.hands = []; // [{ points: [{x,y}], handedness }] in screen space (mirrored if needed)
    this.lastTs = 0;
    this.numHands = 2;
  }

  /** Load MediaPipe (once). Resolves when ready; never throws. */
  load(numHands) {
    if (this.loading) return this.loading;
    this.status = 'loading';
    this.loading = (async () => {
      try {
        const vision = await import(`${CDN}/vision_bundle.mjs`);
        const fileset = await vision.FilesetResolver.forVisionTasks(`${CDN}/wasm`);
        const make = (delegate) =>
          vision.HandLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL, delegate },
            runningMode: 'VIDEO',
            numHands,
          });
        try {
          this.landmarker = await make('GPU');
        } catch {
          this.landmarker = await make('CPU'); // no WebGL: slower but works
        }
        this.connections = vision.HandLandmarker.HAND_CONNECTIONS.map((c) => [c.start, c.end]);
        this.numHands = numHands;
        this.status = 'ready';
      } catch (e) {
        console.error(e);
        this.status = 'error';
        this.error = navigator.onLine === false
          ? 'Hand tracking needs internet the first time (to download the model).'
          : `Couldn't load hand tracking (${e.message || e}).`;
        this.loading = null; // allow a retry
      }
    })();
    return this.loading;
  }

  async setNumHands(n) {
    if (this.landmarker && n !== this.numHands) {
      this.numHands = n;
      await this.landmarker.setOptions({ numHands: n });
    }
  }

  /** Run detection on the current frame. */
  detect(source, mirror) {
    if (this.status !== 'ready') return this.hands;
    const ts = Math.max(performance.now(), this.lastTs + 1); // must keep increasing
    this.lastTs = ts;
    let res;
    try {
      res = this.landmarker.detectForVideo(source, ts);
    } catch (e) {
      console.error(e);
      return this.hands;
    }
    this.hands = res.landmarks.map((pts, i) => ({
      points: pts.map((p) => ({ x: mirror ? 1 - p.x : p.x, y: p.y })),
      handedness: res.handedness?.[i]?.[0]?.categoryName || '',
    }));
    return this.hands;
  }
}

/**
 * Turns fingertip positions into notes.
 * mode "touch": a fingertip entering a cell plays it.
 * mode "pinch": pinch thumb and index together to play the cell between them;
 *               keep pinching and drag to play more cells.
 */
export class FingerTrigger {
  constructor() {
    this.state = new Map(); // key -> { cell, x, y, t, pinching }
    this.lastPlayed = new Map(); // cell -> time
  }

  /** @returns {{cell:number, velocity:number, x:number, y:number}[]} plus `active` points for drawing */
  update(hands, now, s) {
    const cols = s.cols;
    const rows = s.rows;
    const hits = [];
    const active = [];
    const seen = new Set();
    const cellAt = (x, y) => {
      if (x < 0 || x >= 1 || y < 0 || y >= 1) return -1;
      return Math.floor(y * rows) * cols + Math.floor(x * cols);
    };
    const fire = (cell, speed, x, y) => {
      if (cell < 0) return;
      if (now - (this.lastPlayed.get(cell) ?? -1e9) < s.cooldown) return;
      this.lastPlayed.set(cell, now);
      hits.push({ cell, velocity: Math.min(1, 0.35 + speed / 2), x, y });
    };

    hands.forEach((hand, h) => {
      const p = hand.points;
      const size = Math.hypot(p[WRIST].x - p[MIDDLE_KNUCKLE].x, p[WRIST].y - p[MIDDLE_KNUCKLE].y) || 0.1;
      if (s.handTrigger === 'pinch') {
        const a = p[TIPS.thumb];
        const b = p[TIPS.index];
        const x = (a.x + b.x) / 2;
        const y = (a.y + b.y) / 2;
        const pinching = Math.hypot(a.x - b.x, a.y - b.y) / size < 0.35;
        const key = `${h}:pinch`;
        seen.add(key);
        const prev = this.state.get(key);
        const cell = cellAt(x, y);
        const speed = prev ? Math.hypot(x - prev.x, y - prev.y) / Math.max(0.001, (now - prev.t) / 1000) : 0;
        if (pinching && (!prev || !prev.pinching || prev.cell !== cell)) fire(cell, speed, x, y);
        this.state.set(key, { cell, x, y, t: now, pinching });
        active.push({ x, y, pinching });
      } else {
        const names = s.fingers === 'all' ? Object.keys(TIPS) : ['index'];
        for (const name of names) {
          const tip = p[TIPS[name]];
          const key = `${h}:${name}`;
          seen.add(key);
          const prev = this.state.get(key);
          const cell = cellAt(tip.x, tip.y);
          const speed = prev ? Math.hypot(tip.x - prev.x, tip.y - prev.y) / Math.max(0.001, (now - prev.t) / 1000) : 0;
          // Play when a fingertip moves into a new cell, or (with "repeat while
          // moving") keeps moving inside one. A still finger stays quiet.
          const entered = !prev || prev.cell !== cell;
          const moving = s.retrigger && speed > 0.6;
          if (entered || moving) fire(cell, speed, tip.x, tip.y);
          this.state.set(key, { cell, x: tip.x, y: tip.y, t: now });
          active.push({ x: tip.x, y: tip.y, pinching: false });
        }
      }
    });
    for (const key of this.state.keys()) if (!seen.has(key)) this.state.delete(key);
    hits.active = active;
    return hits;
  }
}

/** Note for a cell index (helper shared with main). */
export function cellNote(cell, s) {
  const col = cell % s.cols;
  const row = Math.floor(cell / s.cols);
  return { col, row, midi: cellMidi(col, row, s.cols, s.rows, s) };
}
