// Presets: built-in looks/sounds, plus your own saved in localStorage.

import { DEFAULTS, setSetting, settings } from './settings.js';

const STORAGE_KEY = 'camstrument.presets.v1';

// Settings that depend on your room and camera, not on taste. "Style" presets
// leave these alone; "room" presets change only these.
export const CALIBRATION_KEYS = [
  'source', 'cameraId', 'mirror', 'procWidth', 'midiOut', 'midiChannel', 'playMode', 'handTrigger', 'fingers', 'numHands',
  'threshold', 'shadowFilter', 'smoothing', 'autoThreshold', 'flashLimit', 'denoise', 'cellThreshold',
];

export const BUILTIN = [
  { id: 'classic', name: 'Classic marimba', kind: 'style', values: {} },
  {
    // Sean Brewer's 2015 demo: an 8x8 grid mapped to a D minor 7 chord, played on
    // piano, with his white-on-black motion window as the picture. His code sent
    // every active cell on every frame, so short cooldown, more notes per frame.
    id: 'brewer2015', name: '2015 demo: D minor 7', kind: 'style',
    values: {
      chords: 'vamp', root: 2, octave: 3, instrument: 'keys', cols: 8, rows: 8, cooldown: 150, maxNotes: 4,
      cameraOpacity: 0, maskStyle: 'solid', maskColor: '#ffffff', maskOpacity: 1, glowIntensity: 0.35,
      ripples: false, particles: false, spectrum: false, gridOpacity: 0.25,
    },
  },
  {
    id: 'ambient', name: 'Ambient pads', kind: 'style',
    values: {
      instrument: 'pad', scale: 'minorPentatonic', root: 9, octave: 3, cooldown: 700, maxNotes: 1,
      reverbMix: 0.6, reverbSize: 5, echoMix: 0.3, echoTime: 0.5, echoFeedback: 0.45, length: 1.4, brightness: 0.35,
      cameraOpacity: 0.2, maskOpacity: 0.8, maskColor: '#7a5cff', maskFade: 1.5, glowShape: 'circles', glowDecay: 2,
      trails: 0.6, ripples: true, particles: false, gridOpacity: 0,
    },
  },
  {
    id: 'kalimba', name: 'Kalimba garden', kind: 'style',
    values: {
      instrument: 'kalimba', scale: 'hirajoshi', root: 2, octave: 4, cooldown: 250, reverbMix: 0.45, echoMix: 0.2,
      maskColor: '#7dffb0', glowShape: 'circles', glowDecay: 0.9, particles: true, ripples: true, cameraOpacity: 0.4,
    },
  },
  {
    id: 'bells', name: 'Glass bells', kind: 'style',
    values: {
      instrument: 'bell', scale: 'major', root: 7, octave: 4, step: 2, cooldown: 400, reverbMix: 0.55, reverbSize: 4,
      echoMix: 0.25, colorMode: 'single', accentColor: '#9fd8ff', maskColor: '#ffffff', maskOpacity: 0.35,
      glowShape: 'circles', glowDecay: 1.4, particles: true, trails: 0.3,
    },
  },
  {
    id: 'blues', name: 'Late-night blues', kind: 'style',
    values: {
      instrument: 'keys', scale: 'blues', root: 4, octave: 2, layout: 'rows', step: 2, cooldown: 350, brightness: 0.4,
      reverbMix: 0.35, echoMix: 0.1, cameraGray: true, cameraOpacity: 0.5, maskColor: '#ffb347', colorMode: 'single',
      accentColor: '#ff7b39', glowShape: 'squares', labels: true,
    },
  },
  {
    id: 'arcade', name: 'Arcade', kind: 'style',
    values: {
      instrument: 'chip', scale: 'major', root: 0, octave: 4, cols: 10, rows: 6, cooldown: 150, maxNotes: 3,
      length: 0.8, reverbMix: 0.1, echoMix: 0.25, echoTime: 0.18, echoFeedback: 0.3, cameraGray: true,
      cameraOpacity: 0.35, maskStyle: 'solid', maskColor: '#39ff14', colorMode: 'single', accentColor: '#39ff14',
      glowDecay: 0.3, gridOpacity: 0.35, ripples: false, particles: true,
    },
  },
  {
    id: 'abstract', name: 'Abstract (no camera image)', kind: 'style',
    values: {
      cameraOpacity: 0, maskOpacity: 1, maskStyle: 'heat', maskFade: 1.2, trails: 0.75, gridOpacity: 0,
      glowShape: 'circles', glowIntensity: 0.6, glowDecay: 1.2, particles: true, ripples: true,
    },
  },
  {
    id: 'lowlight', name: 'Room: low light / shadows', kind: 'room',
    values: { threshold: 22, shadowFilter: 0.6, smoothing: 1, autoThreshold: true, flashLimit: 0.4, denoise: false, cellThreshold: 0.02 },
  },
  {
    id: 'bright', name: 'Room: bright, even light', kind: 'room',
    values: { threshold: 20, shadowFilter: 0.3, smoothing: 0, autoThreshold: true, flashLimit: 0.5, denoise: true, cellThreshold: 0.03 },
  },
];

function loadUser() {
  try {
    const list = JSON.parse(localStorage.getItem(STORAGE_KEY) || '[]');
    return Array.isArray(list) ? list.filter((p) => p && typeof p.name === 'string' && p.values) : [];
  } catch {
    return [];
  }
}

function saveUser(list) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(list));
  } catch {
    /* storage unavailable */
  }
}

export function userPresets() {
  return loadUser();
}

export function applyPreset(preset) {
  const apply = (k, v) => {
    if (k in DEFAULTS && typeof v === typeof DEFAULTS[k]) setSetting(k, v);
  };
  if (preset.kind === 'room') {
    for (const [k, v] of Object.entries(preset.values)) apply(k, v);
  } else if (preset.kind === 'style') {
    // Start from the defaults for everything that isn't room calibration.
    for (const k of Object.keys(DEFAULTS)) {
      if (CALIBRATION_KEYS.includes(k)) continue;
      apply(k, k in preset.values ? preset.values[k] : DEFAULTS[k]);
    }
  } else {
    // Your own preset: everything except which camera to use.
    for (const [k, v] of Object.entries(preset.values)) {
      if (k !== 'source' && k !== 'cameraId') apply(k, v);
    }
  }
}

/** Save the current settings under `name` (replacing one with the same name). */
export function saveCurrentAs(name) {
  const values = { ...settings };
  delete values.source;
  delete values.cameraId;
  const list = loadUser().filter((p) => p.name !== name);
  list.push({ name, kind: 'user', values });
  saveUser(list);
}

export function deleteUserPreset(name) {
  saveUser(loadUser().filter((p) => p.name !== name));
}
