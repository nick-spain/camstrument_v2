// Draws everything on the main canvas: camera image, motion overlay, grid,
// note glows, ripples, note names and spectrum bars.

import { midiName } from './music.js';

function hexToRgb(hex) {
  const n = parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export class Visuals {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.maskCanvas = document.createElement('canvas');
    this.maskCtx = this.maskCanvas.getContext('2d');
    this.maskImage = null;
    this.n = 0;
    this.ripples = [];
    this.rect = { x: 0, y: 0, w: 0, h: 0 };
    this.resize();
    window.addEventListener('resize', () => this.resize());
  }

  resize() {
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(window.innerWidth * this.dpr);
    this.canvas.height = Math.round(window.innerHeight * this.dpr);
  }

  _grid(cols, rows) {
    if (cols * rows === this.n && cols === this.cols) return;
    this.cols = cols;
    this.rows = rows;
    this.n = cols * rows;
    this.glow = new Float32Array(this.n);
    this.cellMidi = new Int16Array(this.n);
    this.ripples = [];
  }

  /** Called when a cell plays a note. */
  noteHit(cell, midi, velocity, s) {
    this._grid(s.cols, s.rows);
    if (cell >= this.n) return;
    this.glow[cell] = Math.max(this.glow[cell], velocity);
    this.cellMidi[cell] = midi;
    if (s.ripples) {
      this.ripples.push({ cell, midi, age: 0, v: velocity });
      if (this.ripples.length > 80) this.ripples.shift();
    }
  }

  _color(midi, alpha, s, light = 60) {
    if (s.colorMode === 'single') {
      const [r, g, b] = hexToRgb(s.accentColor);
      return `rgba(${r},${g},${b},${alpha})`;
    }
    return `hsla(${(midi % 12) * 30},95%,${light}%,${alpha})`;
  }

  /**
   * @param {{source?:CanvasImageSource, srcW:number, srcH:number, motion:any, s:any, dt:number,
   *          spectrum:Uint8Array|null, midiFor:(col:number,row:number)=>number}} f
   */
  render({ source, srcW, srcH, motion, s, dt, spectrum, midiFor }) {
    const { ctx, canvas } = this;
    const cw = canvas.width;
    const ch = canvas.height;
    this._grid(s.cols, s.rows);

    // Background (with optional trails)
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
    ctx.fillStyle = s.trails > 0 ? `rgba(5,6,12,${1 - s.trails})` : '#05060c';
    ctx.fillRect(0, 0, cw, ch);
    if (!source || !srcW || !srcH) return;

    // Fit the source image into the window
    const scale = s.fit === 'cover' ? Math.max(cw / srcW, ch / srcH) : Math.min(cw / srcW, ch / srcH);
    const w = srcW * scale;
    const h = srcH * scale;
    const x = (cw - w) / 2;
    const y = (ch - h) / 2;
    this.rect = { x, y, w, h };

    // Camera image
    if (s.cameraOpacity > 0) {
      ctx.save();
      ctx.globalAlpha = s.cameraOpacity;
      if (s.cameraGray) ctx.filter = 'grayscale(1)';
      if (s.mirror) {
        ctx.translate(x + w, y);
        ctx.scale(-1, 1);
        ctx.drawImage(source, 0, 0, w, h);
      } else {
        ctx.drawImage(source, x, y, w, h);
      }
      ctx.restore();
    }

    // Motion overlay (the mask is already mirrored to match the screen)
    if (motion && s.maskOpacity > 0) {
      const { w: mw, h: mh, mask } = motion;
      if (this.maskCanvas.width !== mw || this.maskCanvas.height !== mh || !this.maskImage) {
        this.maskCanvas.width = mw;
        this.maskCanvas.height = mh;
        this.maskImage = this.maskCtx.createImageData(mw, mh);
      }
      const [r, g, b] = hexToRgb(s.maskColor);
      const d = this.maskImage.data;
      for (let i = 0, j = 0; i < mask.length; i++, j += 4) {
        d[j] = r;
        d[j + 1] = g;
        d[j + 2] = b;
        d[j + 3] = mask[i] ? 255 : 0;
      }
      this.maskCtx.putImageData(this.maskImage, 0, 0);
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = s.maskOpacity;
      ctx.imageSmoothingEnabled = true;
      ctx.drawImage(this.maskCanvas, x, y, w, h);
      ctx.restore();
    }

    const cols = s.cols;
    const rows = s.rows;
    const cellW = w / cols;
    const cellH = h / rows;

    // Live per-cell motion
    if (s.showActivity && motion && motion.activity.length === this.n) {
      ctx.save();
      for (let k = 0; k < this.n; k++) {
        const a = motion.activity[k];
        if (a < s.cellThreshold * 0.5) continue;
        const cx = x + (k % cols) * cellW;
        const cy = y + Math.floor(k / cols) * cellH;
        ctx.strokeStyle = `rgba(255,255,255,${Math.min(0.6, a * 3)})`;
        ctx.lineWidth = 2 * this.dpr;
        ctx.strokeRect(cx + 2, cy + 2, cellW - 4, cellH - 4);
      }
      ctx.restore();
    }

    // Note glows
    const fade = Math.exp(-dt / Math.max(0.05, s.glowDecay));
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (let k = 0; k < this.n; k++) {
      const g = this.glow[k];
      if (g < 0.01) {
        this.glow[k] = 0;
        continue;
      }
      const a = g * s.glowIntensity;
      const cx = x + (k % cols) * cellW;
      const cy = y + Math.floor(k / cols) * cellH;
      ctx.fillStyle = this._color(this.cellMidi[k], a * 0.75, s);
      if (s.glowShape === 'circles') {
        ctx.beginPath();
        ctx.arc(cx + cellW / 2, cy + cellH / 2, (Math.min(cellW, cellH) / 2) * (0.5 + 0.5 * g), 0, Math.PI * 2);
        ctx.fill();
      } else {
        const pad = (1 - g) * Math.min(cellW, cellH) * 0.15;
        ctx.fillRect(cx + pad, cy + pad, cellW - pad * 2, cellH - pad * 2);
      }
      this.glow[k] = g * fade;
    }

    // Ripples
    for (const r of this.ripples) {
      r.age += dt;
      const life = 1.2;
      const t = r.age / life;
      if (t >= 1) continue;
      const cx = x + ((r.cell % cols) + 0.5) * cellW;
      const cy = y + (Math.floor(r.cell / cols) + 0.5) * cellH;
      ctx.strokeStyle = this._color(r.midi, (1 - t) * r.v * 0.9, s, 70);
      ctx.lineWidth = (1 + 4 * (1 - t)) * this.dpr;
      ctx.beginPath();
      ctx.arc(cx, cy, Math.min(cellW, cellH) * (0.3 + t * 1.6), 0, Math.PI * 2);
      ctx.stroke();
    }
    this.ripples = this.ripples.filter((r) => r.age < 1.2);
    ctx.restore();

    // Grid lines
    if (s.gridOpacity > 0) {
      ctx.save();
      ctx.strokeStyle = `rgba(255,255,255,${s.gridOpacity})`;
      ctx.lineWidth = 1 * this.dpr;
      ctx.beginPath();
      for (let c = 0; c <= cols; c++) {
        ctx.moveTo(x + c * cellW, y);
        ctx.lineTo(x + c * cellW, y + h);
      }
      for (let r = 0; r <= rows; r++) {
        ctx.moveTo(x, y + r * cellH);
        ctx.lineTo(x + w, y + r * cellH);
      }
      ctx.stroke();
      ctx.restore();
    }

    // Note names
    if (s.labels) {
      ctx.save();
      const size = Math.max(9, Math.min(cellW, cellH) * 0.22);
      ctx.font = `600 ${size}px system-ui, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      for (let k = 0; k < this.n; k++) {
        const col = k % cols;
        const row = Math.floor(k / cols);
        ctx.fillStyle = `rgba(255,255,255,${0.45 + this.glow[k] * 0.55})`;
        ctx.fillText(midiName(midiFor(col, row)), x + (col + 0.5) * cellW, y + (row + 0.5) * cellH);
      }
      ctx.restore();
    }

    // Spectrum bars along the bottom
    if (s.spectrum && spectrum) {
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      const bins = 64;
      const bw = cw / bins;
      const maxH = ch * 0.18;
      for (let i = 0; i < bins; i++) {
        const v = spectrum[i] / 255;
        if (v < 0.02) continue;
        const bh = v * v * maxH;
        ctx.fillStyle = s.colorMode === 'single'
          ? this._color(0, 0.25 + v * 0.4, s)
          : `hsla(${(i / bins) * 300},90%,60%,${0.25 + v * 0.4})`;
        ctx.fillRect(i * bw + 1, ch - bh, bw - 2, bh);
      }
      ctx.restore();
    }
  }
}
