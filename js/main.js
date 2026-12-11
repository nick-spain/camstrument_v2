// Wires camera/demo -> motion detection -> notes -> sound + visuals.

import { settings, onSettingsChange, setSetting, resetSettings } from './settings.js';
import { buildPanel } from './panel.js';
import { MotionDetector } from './motion.js';
import { Trigger, cellMidi, currentChord } from './music.js';
import { MidiOut } from './midi.js';
import { Recorder } from './recorder.js';
import { AudioEngine } from './audio.js';
import { Visuals } from './visuals.js';
import { DemoSource } from './demo.js';
import { HandTracker, FingerTrigger } from './hands.js';
import { BUILTIN, userPresets, applyPreset } from './presets.js';
import { cameraSupported, openCamera, stopCamera, listCameras, cameraErrorMessage } from './camera.js';

const $ = (sel) => document.querySelector(sel);
const video = $('#video');
const overlay = $('#start');
const errorBox = $('#start-error');
const hud = $('#hud');

const audio = new AudioEngine();
const motion = new MotionDetector();
const trigger = new Trigger();
const visuals = new Visuals($('#stage'));
const demo = new DemoSource();
const handTracker = new HandTracker();
const fingerTrigger = new FingerTrigger();
const toast = $('#toast');
const panel = buildPanel($('#panel-body'));
const midiOut = new MidiOut();
const recorder = new Recorder($('#stage'), audio);
const fileInput = $('#file-input');
let fileUrl = null;
let fileName = '';

let started = false;
let inputKind = null; // 'camera' | 'file' | 'demo' | null
let lastMotion = null;
let newFrame = false;
let lastVideoTime = -1;
let demoAcc = 0;
let handResult = null; // { hands, active } from the last hand-tracking frame

let toastTimer = 0;
function showToast(text, ms = 4000) {
  toast.textContent = text;
  toast.hidden = false;
  clearTimeout(toastTimer);
  if (ms) toastTimer = setTimeout(() => (toast.hidden = true), ms);
}

async function ensureHands() {
  if (settings.playMode !== 'hands' || !started) return;
  if (handTracker.status === 'ready') {
    await handTracker.setNumHands(settings.numHands);
    return;
  }
  showToast('Loading hand tracking… (about 23 MB the first time)', 0);
  await handTracker.load(settings.numHands);
  if (handTracker.status === 'ready') {
    showToast(inputKind === 'demo'
      ? 'Hand tracking ready. It needs a real camera: the demo has no hands to find.'
      : 'Hand tracking ready. Point a fingertip into a square to play it.');
  } else {
    showToast(handTracker.error + ' Switched back to motion.', 8000);
    setSetting('playMode', 'motion');
  }
}

const AUDIO_KEYS = new Set(['volume', 'reverbMix', 'reverbSize', 'echoMix', 'echoTime', 'echoFeedback']);

// ---------- input ----------

function watchVideoFrames() {
  if (!('requestVideoFrameCallback' in HTMLVideoElement.prototype)) return;
  const onFrame = () => {
    newFrame = true;
    video.requestVideoFrameCallback(onFrame);
  };
  video.requestVideoFrameCallback(onFrame);
}

async function refreshCameraList() {
  try {
    panel.setOptions('cameraId', [{ value: '', label: 'Default camera' }, ...(await listCameras())]);
  } catch {
    /* enumerateDevices unsupported: keep the default entry */
  }
}

async function startInput() {
  motion.reset();
  lastMotion = null;
  if (settings.source === 'camera') {
    if (!cameraSupported()) {
      throw new Error(
        window.isSecureContext
          ? "This browser can't use a camera."
          : 'Camera access needs HTTPS or localhost. Open the page from a secure address.',
      );
    }
    inputKind = null;
    await openCamera(video, settings.cameraId);
    inputKind = 'camera';
    refreshCameraList();
  } else if (settings.source === 'file') {
    if (!fileUrl) throw new Error('Choose a video file first.');
    stopCamera(video);
    inputKind = null;
    video.src = fileUrl;
    video.loop = true;
    await video.play();
    inputKind = 'file';
    showToast(`Playing ${fileName} on repeat.`);
  } else {
    stopCamera(video);
    video.removeAttribute('src');
    inputKind = 'demo';
  }
}

// Picking a video file: from the start screen or by choosing "Video file" as the source.
let fileFromStart = false;
fileInput.addEventListener('change', () => {
  const f = fileInput.files[0];
  fileInput.value = '';
  if (!f) return;
  if (fileUrl) URL.revokeObjectURL(fileUrl);
  fileUrl = URL.createObjectURL(f);
  fileName = f.name;
  if (fileFromStart || !started) begin('file');
  else if (settings.source === 'file') restartInput();
  else setSetting('source', 'file');
});
fileInput.addEventListener('cancel', () => {
  // Chose "Video file" in settings but then cancelled: go back to what was running.
  if (!fileFromStart && settings.source === 'file' && !fileUrl) setSetting('source', inputKind || 'camera');
});
function pickFile(fromStart) {
  fileFromStart = fromStart;
  fileInput.click();
}

function inputErrorMessage(e) {
  if (settings.source === 'file' && e.name) {
    return "Couldn't play that video file. Try an MP4 or WebM video.";
  }
  return e.name ? cameraErrorMessage(e) : e.message;
}

async function restartInput() {
  try {
    await startInput();
  } catch (e) {
    console.error(e);
    overlay.hidden = false;
    started = false;
    errorBox.textContent = inputErrorMessage(e);
  }
}

async function begin(source) {
  errorBox.textContent = '';
  setSetting('source', source);
  try {
    await audio.start(settings);
    await startInput();
    overlay.hidden = true;
    started = true;
    ensureHands();
  } catch (e) {
    console.error(e);
    errorBox.textContent = inputErrorMessage(e);
  }
}

$('#btn-start-camera').addEventListener('click', () => begin('camera'));
$('#btn-start-demo').addEventListener('click', () => begin('demo'));
$('#btn-start-file').addEventListener('click', () => pickFile(true));

// ---------- settings reactions ----------

onSettingsChange(async (key) => {
  if (AUDIO_KEYS.has(key)) audio.apply(settings);
  if (key === 'playMode' || key === 'numHands') {
    handResult = null;
    ensureHands();
  }
  if (['procWidth', 'mirror', 'cols', 'rows', 'smoothing'].includes(key)) motion.reset();
  if (key === 'midiOut' && settings.midiOut) {
    try {
      const n = await midiOut.enable();
      showToast(n ? `Sending notes to ${midiOut.outputs.map((o) => o.name).join(', ')}.`
        : 'MIDI is on, but no MIDI devices are connected yet.', 6000);
    } catch (e) {
      showToast((e.message || 'MIDI access was blocked.') + ' MIDI turned off.', 6000);
      setSetting('midiOut', false);
    }
  }
  if (key === 'source' && settings.source === 'file' && !fileUrl) {
    pickFile(false); // the change event is a user gesture, so the file picker may open
    return;
  }
  if (started && (key === 'source' || key === 'cameraId')) restartInput();
});

$('#btn-reset').addEventListener('click', () => resetSettings());

// ---------- toolbar + keyboard ----------

function togglePanel() {
  document.body.classList.toggle('panel-open');
}

function toggleMute() {
  audio.setMuted(!audio.muted, settings);
  $('#btn-mute').textContent = audio.muted ? 'Unmute' : 'Mute';
  $('#btn-mute').setAttribute('aria-pressed', String(audio.muted));
}

const recordBtn = $('#btn-record');
function toggleRecord() {
  if (!recorder.supported) {
    showToast("This browser can't record the canvas.");
    return;
  }
  if (recorder.recording) {
    recorder.stop();
    showToast('Saved the recording to your downloads.');
  } else {
    if (!started) return showToast('Start the camera, a video or the demo first.');
    recorder.start();
  }
  recordBtn.classList.toggle('recording', recorder.recording);
  recordBtn.setAttribute('aria-pressed', String(recorder.recording));
  recordBtn.textContent = recorder.recording ? 'Stop 0:00' : 'Record';
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.();
}

$('#btn-settings').addEventListener('click', togglePanel);
$('#btn-close-panel').addEventListener('click', togglePanel);
$('#btn-mute').addEventListener('click', toggleMute);
recordBtn.addEventListener('click', toggleRecord);
$('#btn-fullscreen').addEventListener('click', toggleFullscreen);

window.addEventListener('keydown', (e) => {
  if (e.target.closest('input, select, textarea') || e.ctrlKey || e.metaKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 's') togglePanel();
  else if (k === 'm') toggleMute();
  else if (k === 'f') toggleFullscreen();
  else if (k === 'r') toggleRecord();
  else if (k === 'l') setSetting('labels', !settings.labels);
});

// ---------- main loop ----------

const stats = { frames: 0, detections: 0, notes: 0, since: performance.now() };
const midiFor = (col, row) => cellMidi(col, row, settings.cols, settings.rows, settings);

watchVideoFrames();
let lastT = performance.now();

function frame(t) {
  const dt = Math.min(0.1, (t - lastT) / 1000);
  lastT = t;

  let src = null;
  let sw = 0;
  let sh = 0;
  if ((inputKind === 'camera' || inputKind === 'file') && video.readyState >= 2) {
    src = video;
    sw = video.videoWidth;
    sh = video.videoHeight;
    if (!('requestVideoFrameCallback' in video) && video.currentTime !== lastVideoTime) {
      lastVideoTime = video.currentTime;
      newFrame = true;
    }
  } else if (inputKind === 'demo') {
    demoAcc += dt;
    if (demoAcc >= 1 / 30) {
      demo.update(demoAcc);
      demoAcc = 0;
      newFrame = true;
    }
    src = demo.canvas;
    sw = demo.width;
    sh = demo.height;
  }

  if (src && newFrame) {
    newFrame = false;
    const useHands = settings.playMode === 'hands';
    // Motion detection still runs in hand mode when its overlay is visible.
    const res = !useHands || settings.maskOpacity > 0 ? motion.process(src, sw, sh, settings) : null;
    if (res) lastMotion = res;
    else if (useHands) lastMotion = null; // overlay off: don't leave a frozen mask
    let hits = [];
    if (useHands) {
      if (handTracker.status === 'ready') {
        const hands = handTracker.detect(src, settings.mirror);
        hits = fingerTrigger.update(hands, t, settings);
        handResult = { hands, active: hits.active };
        stats.detections++;
      }
    } else if (res) {
      hits = trigger.update(res.activity, t, settings);
      stats.detections++;
    }
    for (const hit of hits) {
      const col = hit.cell % settings.cols;
      const row = Math.floor(hit.cell / settings.cols);
      const midi = cellMidi(col, row, settings.cols, settings.rows, settings);
      const pan = (((col + 0.5) / settings.cols) * 2 - 1) * settings.stereo;
      const velocity = 1 - settings.velocitySens + settings.velocitySens * hit.velocity;
      audio.play(midi, velocity, pan, settings);
      if (settings.midiOut) midiOut.play(midi, velocity, 0.4 * settings.length, settings.midiChannel);
      visuals.noteHit(hit.cell, midi, velocity, settings);
      stats.notes++;
    }
  }

  visuals.render({
    source: src,
    srcW: sw,
    srcH: sh,
    motion: lastMotion,
    hands: settings.playMode === 'hands' ? handResult : null,
    connections: handTracker.connections,
    s: settings,
    dt,
    spectrum: settings.spectrum ? audio.getSpectrum() : null,
    midiFor,
  });

  stats.frames++;
  const elapsed = t - stats.since;
  if (elapsed >= 500) {
    if (recorder.recording) {
      const sec = Math.floor(recorder.seconds);
      recordBtn.textContent = `Stop ${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    }
    const chord = currentChord(settings, t);
    hud.hidden = !settings.hud || !started;
    if (!hud.hidden) {
      const sec = elapsed / 1000;
      hud.textContent =
        `${Math.round(stats.frames / sec)} fps · ` +
        `${Math.round(stats.detections / sec)} detections/s · ` +
        `motion ${lastMotion ? (lastMotion.amount * 100).toFixed(1) : 0}% · ` +
        (settings.playMode === 'hands'
          ? `hands ${handResult ? handResult.hands.length : 0} (${handTracker.status}) · `
          : `threshold ${motion.effThreshold} (noise ${motion.noise.toFixed(1)}) · `) +
        (motion.flash ? 'lighting change ignored · ' : '') +
        (chord ? `chord ${chord.name} · ` : '') +
        `${Math.round(stats.notes / sec)} notes/s · ` +
        `${audio.voices} voices · audio ${audio.ctx ? audio.ctx.state : 'off'}`;
    }
    stats.frames = stats.detections = stats.notes = 0;
    stats.since = t;
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Browsers suspend audio when a tab sleeps; resume on the next interaction.
document.addEventListener('pointerdown', () => {
  if (started && audio.ctx && audio.ctx.state !== 'running') audio.ctx.resume();
});

// ---------- kiosk / auto-start ----------
// ?autostart=camera (or demo) skips the start screen: used by the Raspberry Pi
// kiosk. Audio may still need one tap unless the browser allows autoplay
// (the Pi kiosk starts Chromium with --autoplay-policy=no-user-gesture-required).
const params = new URLSearchParams(location.search);
// ?preset=brewer2015 (a built-in preset's id, or the name of one you saved)
// applies that preset on load: lets the Pi launcher open straight into a look.
const presetParam = params.get('preset');
if (presetParam) {
  const p = BUILTIN.find((x) => x.id === presetParam) || userPresets().find((x) => x.name === presetParam);
  if (p) applyPreset(p);
  else console.warn('Unknown preset:', presetParam);
}
const autostart = params.get('autostart');
if (autostart === 'camera' || autostart === 'demo') {
  begin(autostart).then(() => {
    if (started && audio.ctx && audio.ctx.state !== 'running') {
      showToast('Tap or click anywhere to turn the sound on.', 0);
      document.addEventListener('pointerdown', () => (toast.hidden = true), { once: true });
    }
  });
}

// ---------- offline support ----------
// Register the service worker (needs https or localhost) so the app works
// offline and can be installed as an app.
if ('serviceWorker' in navigator && window.isSecureContext) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('sw.js').catch((e) => console.warn('Offline support unavailable:', e));
  });
}

// Expose for debugging in the browser console.
window.camstrument = { settings, audio, motion, trigger, demo, setSetting, handTracker, fingerTrigger, midiOut, recorder };
