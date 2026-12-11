// Music theory helpers and the logic that decides when a grid cell plays a note.

export const NOTE_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];

export const SCALES = {
  majorPentatonic: { label: 'Major pentatonic', steps: [0, 2, 4, 7, 9] },
  minorPentatonic: { label: 'Minor pentatonic', steps: [0, 3, 5, 7, 10] },
  blues: { label: 'Blues', steps: [0, 3, 5, 6, 7, 10] },
  major: { label: 'Major', steps: [0, 2, 4, 5, 7, 9, 11] },
  minor: { label: 'Natural minor', steps: [0, 2, 3, 5, 7, 8, 10] },
  dorian: { label: 'Dorian', steps: [0, 2, 3, 5, 7, 9, 10] },
  mixolydian: { label: 'Mixolydian', steps: [0, 2, 4, 5, 7, 9, 10] },
  harmonicMinor: { label: 'Harmonic minor', steps: [0, 2, 3, 5, 7, 8, 11] },
  hirajoshi: { label: 'Hirajoshi', steps: [0, 2, 3, 7, 8] },
  wholeTone: { label: 'Whole tone', steps: [0, 2, 4, 6, 8, 10] },
  chromatic: { label: 'Chromatic', steps: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11] },
};

export function midiToFreq(m) {
  return 440 * Math.pow(2, (m - 69) / 12);
}

export function midiName(m) {
  return NOTE_NAMES[((m % 12) + 12) % 12] + (Math.floor(m / 12) - 1);
}

/**
 * Which MIDI note a grid cell plays.
 * layout "keys": columns are pitch (left = low), each row up shifts by `step` scale degrees.
 * layout "rows": rows are pitch (bottom = low), each column right shifts by `step`.
 */
export function cellMidi(col, row, cols, rows, s) {
  const up = rows - 1 - row;
  const primary = s.layout === 'rows' ? up : col;
  const secondary = s.layout === 'rows' ? col : up;
  const deg = primary + secondary * s.step;
  const steps = (SCALES[s.scale] || SCALES.majorPentatonic).steps;
  const oct = Math.floor(deg / steps.length);
  const midi = 12 * (s.octave + 1) + s.root + oct * 12 + steps[deg % steps.length];
  return Math.min(midi, 115);
}

/**
 * Turns per-cell motion into note events, with a cooldown per cell and a cap
 * on new notes per frame (the 2015 original retriggered every frame).
 */
export class Trigger {
  constructor() {
    this.n = 0;
  }

  resize(n) {
    if (n === this.n) return;
    this.n = n;
    this.on = new Uint8Array(n);
    this.last = new Float64Array(n).fill(-1e9);
  }

  /** @returns {{cell:number, velocity:number}[]} */
  update(activity, now, s) {
    this.resize(activity.length);
    const thr = s.cellThreshold;
    const candidates = [];
    for (let k = 0; k < activity.length; k++) {
      const a = activity[k];
      if (a >= thr) {
        const ready = now - this.last[k] >= s.cooldown;
        if (ready && (!this.on[k] || s.retrigger)) candidates.push(k);
      } else if (a < thr * 0.5) {
        this.on[k] = 0; // hysteresis: must clearly go quiet before re-arming
      }
    }
    candidates.sort((x, y) => activity[y] - activity[x]);
    if (candidates.length > s.maxNotes) candidates.length = s.maxNotes;
    return candidates.map((k) => {
      this.on[k] = 1;
      this.last[k] = now;
      const v = 0.3 + 0.7 * Math.min(1, (activity[k] - thr) / 0.25);
      return { cell: k, velocity: v };
    });
  }
}
