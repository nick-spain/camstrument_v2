// Every adjustable setting, its control, and its default, in one place.
// The settings panel is generated from SCHEMA, and values persist in localStorage.

import { NOTE_NAMES, SCALES, PROGRESSIONS } from './music.js';
import { INSTRUMENTS } from './audio.js';

const STORAGE_KEY = 'camstrument.settings.v1';

const opts = (obj) => Object.entries(obj).map(([value, label]) => ({ value, label }));
const pct = (v) => Math.round(v * 100) + '%';
const secs = (v) => v.toFixed(2) + ' s';

export const SCHEMA = [
  {
    group: 'Play with',
    items: [
      { key: 'playMode', label: 'Play with', type: 'select', default: 'motion',
        options: [{ value: 'motion', label: 'Any motion' }, { value: 'hands', label: 'Fingertips (hand tracking)' }],
        help: 'Fingertips ignores shadows and background movement. It downloads about 23 MB the first time and needs a real camera.' },
      { key: 'handTrigger', label: 'How fingers play', type: 'select', default: 'touch',
        options: [{ value: 'touch', label: 'Touch: fingertip entering a square' }, { value: 'pinch', label: 'Pinch: thumb + index together' }],
        showIf: (s) => s.playMode === 'hands' },
      { key: 'fingers', label: 'Which fingertips', type: 'select', default: 'index',
        options: [{ value: 'index', label: 'Index fingers only' }, { value: 'all', label: 'All five' }],
        showIf: (s) => s.playMode === 'hands' && s.handTrigger === 'touch' },
      { key: 'numHands', label: 'Hands to track', type: 'select', default: 2,
        options: [{ value: 1, label: 'One' }, { value: 2, label: 'Two' }],
        showIf: (s) => s.playMode === 'hands' },
      { key: 'skeleton', label: 'Draw hand skeleton', type: 'toggle', default: true,
        showIf: (s) => s.playMode === 'hands' },
    ],
  },
  {
    group: 'Input',
    items: [
      { key: 'source', label: 'Source', type: 'select', default: 'camera',
        options: [{ value: 'camera', label: 'Camera' }, { value: 'file', label: 'Video file' }, { value: 'demo', label: 'Demo (no camera)' }],
        help: 'A video file works like a camera pointed at a screen: try a busy street, a ceiling fan or waves.' },
      { key: 'cameraId', label: 'Camera', type: 'select', default: '',
        options: [{ value: '', label: 'Default camera' }], showIf: (s) => s.source === 'camera' },
      { key: 'mirror', label: 'Mirror image', type: 'toggle', default: true },
      { key: 'procWidth', label: 'Detection resolution', type: 'select', default: 160,
        options: [80, 120, 160, 240, 320].map((v) => ({ value: v, label: `${v} px wide` })),
        help: 'Lower is faster (good for Raspberry Pi), higher picks up finer motion.' },
    ],
  },
  {
    group: 'Motion',
    items: [
      { key: 'threshold', label: 'Pixel change threshold', type: 'range', min: 5, max: 80, step: 1, default: 25,
        help: 'How much a pixel must change to count as motion. Lower = more sensitive.' },
      { key: 'shadowFilter', label: 'Ignore shadows', type: 'range', min: 0, max: 1, step: 0.05, default: 0.5,
        format: (v) => (v ? pct(v) : 'Off'),
        help: 'Ignores changes in brightness that keep the same color (shadows). Too high may miss gray clothes on a gray wall.' },
      { key: 'smoothing', label: 'Noise smoothing', type: 'select', default: 0,
        options: [{ value: 0, label: 'Off' }, { value: 1, label: 'Light' }, { value: 2, label: 'Strong (low light)' }] },
      { key: 'autoThreshold', label: 'Auto-adjust to camera noise', type: 'toggle', default: true,
        help: 'Raises the threshold automatically when the image gets grainy (low light).' },
      { key: 'flashLimit', label: 'Ignore lighting flashes', type: 'range', min: 0.2, max: 1, step: 0.05, default: 0.5,
        format: (v) => (v >= 1 ? 'Off' : `> ${pct(v)} of image`),
        help: 'If this much of the image changes at once (lights, auto-exposure), ignore that frame.' },
      { key: 'denoise', label: 'Speckle filter', type: 'toggle', default: true },
      { key: 'cellThreshold', label: 'Cell trigger level', type: 'range', min: 0.005, max: 0.25, step: 0.005,
        default: 0.03, format: pct, help: 'Share of a cell that must move to play its note.' },
      { key: 'cols', label: 'Grid columns', type: 'range', min: 2, max: 16, step: 1, default: 8 },
      { key: 'rows', label: 'Grid rows', type: 'range', min: 2, max: 16, step: 1, default: 8 },
    ],
  },
  {
    group: 'Music',
    items: [
      { key: 'chords', label: 'Chords', type: 'select', default: 'off',
        options: Object.entries(PROGRESSIONS).map(([value, p]) => ({ value, label: p.label })),
        help: 'Plays only the notes of a chord that changes over time, so everything you play fits together.' },
      { key: 'chordSecs', label: 'Change chord every', type: 'range', min: 1, max: 16, step: 0.5, default: 4,
        format: (v) => v + ' s', showIf: (s) => s.chords !== 'off' && s.chords !== 'vamp' },
      { key: 'scale', label: 'Scale', type: 'select', default: 'majorPentatonic',
        options: Object.entries(SCALES).map(([value, s]) => ({ value, label: s.label })),
        showIf: (s) => s.chords === 'off' },
      { key: 'root', label: 'Key', type: 'select', default: 0,
        options: NOTE_NAMES.map((n, i) => ({ value: i, label: n })) },
      { key: 'octave', label: 'Lowest octave', type: 'range', min: 1, max: 6, step: 1, default: 3 },
      { key: 'layout', label: 'Pitch direction', type: 'select', default: 'keys',
        options: [{ value: 'keys', label: 'Left → right (like piano keys)' }, { value: 'rows', label: 'Bottom → top' }] },
      { key: 'step', label: 'Shift per row/column', type: 'range', min: 0, max: 7, step: 1, default: 1,
        help: 'Scale steps added along the other direction. 0 = every row (or column) plays the same notes.' },
      { key: 'cooldown', label: 'Note cooldown', type: 'range', min: 50, max: 1000, step: 10, default: 300,
        format: (v) => v + ' ms' },
      { key: 'retrigger', label: 'Repeat while moving', type: 'toggle', default: true },
      { key: 'maxNotes', label: 'Max new notes per frame', type: 'range', min: 1, max: 8, step: 1, default: 2 },
    ],
  },
  {
    group: 'Sound',
    items: [
      { key: 'instrument', label: 'Instrument', type: 'select', default: 'marimba', options: opts(INSTRUMENTS) },
      { key: 'velocitySens', label: 'Dynamics', type: 'range', min: 0, max: 1, step: 0.05, default: 0.7, format: pct,
        help: 'How much more motion makes a louder note. 0 = every note the same volume.' },
      { key: 'volume', label: 'Volume', type: 'range', min: 0, max: 1, step: 0.01, default: 0.7, format: pct },
      { key: 'midiOut', label: 'Send notes to MIDI devices', type: 'toggle', default: false,
        help: 'Plays your synth or DAW too. Turn Volume down to hear only the MIDI instrument.' },
      { key: 'midiChannel', label: 'MIDI channel', type: 'range', min: 1, max: 16, step: 1, default: 1,
        showIf: (s) => s.midiOut },
      { key: 'length', label: 'Note length', type: 'range', min: 0.2, max: 3, step: 0.05, default: 1,
        format: (v) => v.toFixed(2) + '×' },
      { key: 'brightness', label: 'Brightness', type: 'range', min: 0, max: 1, step: 0.01, default: 0.5, format: pct },
      { key: 'stereo', label: 'Stereo width', type: 'range', min: 0, max: 1, step: 0.01, default: 0.7, format: pct },
      { key: 'reverbMix', label: 'Reverb', type: 'range', min: 0, max: 1, step: 0.01, default: 0.3, format: pct },
      { key: 'reverbSize', label: 'Reverb size', type: 'range', min: 0.5, max: 6, step: 0.1, default: 2.5,
        format: (v) => v.toFixed(1) + ' s' },
      { key: 'echoMix', label: 'Echo', type: 'range', min: 0, max: 0.8, step: 0.01, default: 0.15, format: pct },
      { key: 'echoTime', label: 'Echo time', type: 'range', min: 0.05, max: 1, step: 0.01, default: 0.33, format: secs },
      { key: 'echoFeedback', label: 'Echo repeats', type: 'range', min: 0, max: 0.85, step: 0.01, default: 0.35, format: pct },
    ],
  },
  {
    group: 'Visuals',
    items: [
      { key: 'cameraOpacity', label: 'Camera image', type: 'range', min: 0, max: 1, step: 0.01, default: 0.55, format: pct },
      { key: 'cameraGray', label: 'Black & white camera', type: 'toggle', default: false },
      { key: 'maskOpacity', label: 'Motion overlay', type: 'range', min: 0, max: 1, step: 0.01, default: 0.6, format: pct },
      { key: 'maskColor', label: 'Motion color', type: 'color', default: '#4de1ff' },
      { key: 'maskStyle', label: 'Motion style', type: 'select', default: 'heat',
        options: [{ value: 'solid', label: 'Solid (this frame only)' }, { value: 'heat', label: 'Glowing trail' }] },
      { key: 'maskFade', label: 'Trail fade time', type: 'range', min: 0.1, max: 3, step: 0.05, default: 0.5, format: secs,
        showIf: (s) => s.maskStyle === 'heat' },
      { key: 'colorMode', label: 'Note colors', type: 'select', default: 'pitch',
        options: [{ value: 'pitch', label: 'Rainbow by pitch' }, { value: 'single', label: 'Single color' }] },
      { key: 'accentColor', label: 'Note color', type: 'color', default: '#ff4fd8', showIf: (s) => s.colorMode === 'single' },
      { key: 'glowShape', label: 'Note shape', type: 'select', default: 'squares',
        options: [{ value: 'squares', label: 'Squares' }, { value: 'circles', label: 'Circles' }] },
      { key: 'glowIntensity', label: 'Note glow', type: 'range', min: 0, max: 1, step: 0.01, default: 0.8, format: pct },
      { key: 'glowDecay', label: 'Glow fade time', type: 'range', min: 0.1, max: 3, step: 0.05, default: 0.6, format: secs },
      { key: 'ripples', label: 'Ripples', type: 'toggle', default: true },
      { key: 'particles', label: 'Particles', type: 'toggle', default: true },
      { key: 'showActivity', label: 'Show live cell motion', type: 'toggle', default: true },
      { key: 'gridOpacity', label: 'Grid lines', type: 'range', min: 0, max: 1, step: 0.01, default: 0.15, format: pct },
      { key: 'labels', label: 'Note names', type: 'toggle', default: false },
      { key: 'trails', label: 'Trails', type: 'range', min: 0, max: 0.95, step: 0.01, default: 0, format: pct },
      { key: 'spectrum', label: 'Spectrum bars', type: 'toggle', default: true },
      { key: 'fit', label: 'Fit to window', type: 'select', default: 'contain',
        options: [{ value: 'contain', label: 'Show whole image' }, { value: 'cover', label: 'Fill screen (crops)' }] },
      { key: 'hud', label: 'Stats overlay', type: 'toggle', default: true },
    ],
  },
];

export const DEFAULTS = {};
for (const g of SCHEMA) for (const it of g.items) DEFAULTS[it.key] = it.default;

function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    const out = {};
    for (const [k, v] of Object.entries(saved)) {
      if (k in DEFAULTS && typeof v === typeof DEFAULTS[k]) out[k] = v;
    }
    return out;
  } catch {
    return {};
  }
}

function save() {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  } catch {
    /* private mode or storage full: settings just won't persist */
  }
}

/** The live settings object: modules read it every frame. */
export const settings = { ...DEFAULTS, ...load() };
// A chosen video file can't be reopened after a reload.
if (settings.source === 'file') settings.source = 'camera';

const listeners = new Set();

export function onSettingsChange(fn) {
  listeners.add(fn);
}

export function setSetting(key, value) {
  if (settings[key] === value) return;
  settings[key] = value;
  save();
  listeners.forEach((fn) => fn(key, value));
}

export function resetSettings() {
  for (const k of Object.keys(DEFAULTS)) {
    // Keep the chosen input so a reset doesn't turn the camera off.
    if (k === 'source' || k === 'cameraId') continue;
    setSetting(k, DEFAULTS[k]);
  }
}
