// Sound engine: plain Web Audio, no samples or libraries.
// voices -> bus -> (dry | reverb | echo) -> compressor -> master -> analyser -> speakers

import { midiToFreq } from './music.js';

export const INSTRUMENTS = {
  marimba: 'Marimba',
  kalimba: 'Kalimba',
  keys: 'Soft keys',
  bell: 'Glass bell',
  pluck: 'Pluck',
  pad: 'Warm pad',
  chip: 'Chiptune',
};

const MAX_VOICES = 32;

function makeImpulse(ctx, seconds) {
  const rate = ctx.sampleRate;
  const len = Math.max(1, Math.floor(rate * seconds));
  const buf = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  }
  return buf;
}

/** Percussive envelope: quick rise to `peak`, exponential fall. Returns the end time. */
function perc(param, t, attack, peak, decay) {
  param.setValueAtTime(0, t);
  param.linearRampToValueAtTime(peak, t + attack);
  param.exponentialRampToValueAtTime(0.0001, t + attack + decay);
  return t + attack + decay;
}

export class AudioEngine {
  constructor() {
    this.ctx = null;
    this.active = [];
    this.muted = false;
    this.spectrum = new Uint8Array(128);
  }

  get running() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  /** Must be called from a click/tap (browser autoplay rules). */
  async start(s) {
    if (this.ctx) {
      await this._tryResume();
      return;
    }
    const AC = window.AudioContext || window.webkitAudioContext;
    const ctx = (this.ctx = new AC({ latencyHint: 'interactive' }));

    this.bus = ctx.createGain();
    this.dry = ctx.createGain();
    this.reverb = ctx.createConvolver();
    this.reverbGain = ctx.createGain();
    this.delay = ctx.createDelay(2);
    this.delayFilter = ctx.createBiquadFilter();
    this.delayFilter.type = 'lowpass';
    this.delayFilter.frequency.value = 3500;
    this.feedback = ctx.createGain();
    this.delayGain = ctx.createGain();
    this.comp = ctx.createDynamicsCompressor();
    this.comp.threshold.value = -14;
    this.comp.ratio.value = 4;
    this.comp.attack.value = 0.003;
    this.comp.release.value = 0.25;
    this.master = ctx.createGain();
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.8;

    this.bus.connect(this.dry).connect(this.comp);
    this.bus.connect(this.reverb).connect(this.reverbGain).connect(this.comp);
    this.bus.connect(this.delay).connect(this.delayFilter).connect(this.feedback).connect(this.delay);
    this.delayFilter.connect(this.delayGain).connect(this.comp);
    this.comp.connect(this.master).connect(this.analyser).connect(ctx.destination);

    this.apply(s, true);
    await this._tryResume();
  }

  /** resume() can stay pending until the user clicks (autoplay rules): don't wait forever. */
  _tryResume() {
    return Promise.race([this.ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 300))]);
  }

  /** Push current settings into the audio graph. */
  apply(s, force = false) {
    const ctx = this.ctx;
    if (!ctx) return;
    const t = ctx.currentTime;
    const set = (param, v) => param.setTargetAtTime(v, t, 0.03);
    set(this.master.gain, this.muted ? 0 : s.volume);
    set(this.reverbGain.gain, s.reverbMix * 1.5);
    set(this.dry.gain, 1 - s.reverbMix * 0.4);
    set(this.delayGain.gain, s.echoMix);
    set(this.delay.delayTime, s.echoTime);
    set(this.feedback.gain, s.echoFeedback);
    if (force || s.reverbSize !== this.irSize) {
      this.irSize = s.reverbSize;
      this.reverb.buffer = makeImpulse(ctx, s.reverbSize);
    }
  }

  setMuted(muted, s) {
    this.muted = muted;
    this.apply(s);
  }

  getSpectrum() {
    if (!this.analyser) return null;
    this.analyser.getByteFrequencyData(this.spectrum);
    return this.spectrum;
  }

  /**
   * Play one note.
   * @param {number} midi
   * @param {number} velocity 0..1
   * @param {number} pan -1..1
   */
  /** A MediaStream of the final mix, for recording. */
  recordStream() {
    if (!this.ctx) return null;
    if (!this.recordDest) {
      this.recordDest = this.ctx.createMediaStreamDestination();
      this.analyser.connect(this.recordDest);
    }
    return this.recordDest.stream;
  }

  play(midi, velocity, pan, s) {
    if (!this.running) return;
    const ctx = this.ctx;
    // Too many notes ringing: fade out the oldest instead of dropping the new one.
    while (this.active.length >= MAX_VOICES) this._release(this.active.shift());
    const t = ctx.currentTime + 0.005;
    const f = midiToFreq(midi);
    const len = s.length;
    const bright = s.brightness;
    const amp = velocity * 0.35;

    const out = ctx.createGain();
    out.gain.value = 0;
    const panner = ctx.createStereoPanner();
    panner.pan.value = Math.max(-1, Math.min(1, pan));
    out.connect(panner).connect(this.bus);

    const oscs = [];
    const osc = (type, freq, dest, detune = 0) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      o.connect(dest);
      oscs.push(o);
      return o;
    };
    const lowpass = (cutoff, q = 0.7) => {
      const fl = ctx.createBiquadFilter();
      fl.type = 'lowpass';
      fl.frequency.value = Math.min(cutoff, 18000);
      fl.Q.value = q;
      fl.connect(out);
      return fl;
    };

    let end;
    switch (s.instrument) {
      case 'keys': {
        const cutoff = Math.min(f * (2 + bright * 10), 18000);
        const fl = lowpass(cutoff, 0.5);
        const decay = 1.8 * len;
        fl.frequency.setValueAtTime(cutoff, t);
        fl.frequency.exponentialRampToValueAtTime(Math.max(f * 1.5, 40), t + decay);
        osc('triangle', f, fl);
        osc('triangle', f, fl, 6);
        const g2 = ctx.createGain();
        g2.gain.value = 0.25;
        g2.connect(fl);
        osc('sine', f * 2, g2);
        end = perc(out.gain, t, 0.005, amp * 0.9, decay);
        break;
      }
      case 'bell': {
        const carrier = osc('sine', f, out);
        const modGain = ctx.createGain();
        modGain.connect(carrier.frequency);
        osc('sine', f * 3.5, modGain);
        perc(modGain.gain, t, 0.002, f * (1 + bright * 4), 0.8 * len);
        end = perc(out.gain, t, 0.002, amp * 0.8, 2.6 * len);
        break;
      }
      case 'pluck': {
        const start = Math.min(f * (3 + bright * 20), 18000);
        const fl = lowpass(start, 2);
        fl.frequency.setValueAtTime(start, t);
        fl.frequency.exponentialRampToValueAtTime(Math.max(f * 1.2, 40), t + 0.3 * len);
        osc('sawtooth', f, fl);
        end = perc(out.gain, t, 0.002, amp * 0.7, 0.7 * len);
        break;
      }
      case 'pad': {
        const fl = lowpass(f * (1.5 + bright * 6), 0.7);
        for (const d of [-9, 0, 9]) osc('sawtooth', f, fl, d);
        const sub = ctx.createGain();
        sub.gain.value = 0.3;
        sub.connect(fl);
        osc('sine', f / 2, sub);
        const attack = 0.25;
        const hold = t + attack + 0.3 * len;
        out.gain.setValueAtTime(0, t);
        out.gain.linearRampToValueAtTime(amp * 0.3, t + attack);
        out.gain.linearRampToValueAtTime(amp * 0.27, hold);
        end = hold + 2.2 * len;
        out.gain.exponentialRampToValueAtTime(0.0001, end);
        break;
      }
      case 'kalimba': {
        // Thumb piano: pure tone plus a bright, inharmonic "tine" partial and a soft click.
        osc('sine', f, out);
        const tine = ctx.createGain();
        tine.connect(out);
        osc('sine', f * 5.4, tine);
        perc(tine.gain, t, 0.001, 0.2 + bright * 0.4, 0.08 * len);
        const click = ctx.createGain();
        click.connect(out);
        osc('triangle', f * 12, click);
        perc(click.gain, t, 0.0005, 0.05 + bright * 0.1, 0.015);
        end = perc(out.gain, t, 0.002, amp * 0.9, 1.4 * len);
        break;
      }
      case 'chip': {
        const fl = lowpass(f * (4 + bright * 20));
        osc('square', f, fl);
        end = perc(out.gain, t, 0.002, amp * 0.35, 0.3 * len);
        break;
      }
      case 'marimba':
      default: {
        osc('sine', f, out);
        const g2 = ctx.createGain();
        g2.connect(out);
        osc('sine', f * 3.93, g2);
        perc(g2.gain, t, 0.002, 0.15 + bright * 0.5, 0.12 * len);
        end = perc(out.gain, t, 0.004, amp, 0.9 * len);
        break;
      }
    }

    const voice = { out, oscs };
    this.active.push(voice);
    oscs.forEach((o) => {
      o.start(t);
      o.stop(end + 0.05);
    });
    oscs[0].onended = () => {
      const i = this.active.indexOf(voice);
      if (i >= 0) this.active.splice(i, 1);
      panner.disconnect();
      out.disconnect();
    };
  }

  /** Quickly fade a voice out (voice stealing). */
  _release(voice) {
    const t = this.ctx.currentTime;
    voice.out.gain.cancelScheduledValues(t);
    voice.out.gain.setTargetAtTime(0, t, 0.02);
    voice.oscs.forEach((o) => {
      try {
        o.stop(t + 0.12);
      } catch {
        /* already stopped */
      }
    });
  }

  get voices() {
    return this.active.length;
  }
}
