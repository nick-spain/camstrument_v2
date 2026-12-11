// Motion detection: three-frame differencing on a small, slightly blurred copy
// of the camera image, then a per-cell "activity" value for a cols x rows grid.
//
// A pixel counts as moving only if it changed between frames 1->2 AND 2->3,
// which ignores one-frame flicker. On top of that:
//  - Shadow filter: a shadow makes a spot darker but keeps its color
//    (chromaticity), so brightness-only changes are ignored.
//  - Auto threshold: in low light, webcams add noise; the threshold rises with
//    the measured noise level.
//  - Lighting flash rejection: when most of the image changes at once (lights,
//    camera auto-exposure), the frame is ignored.

const CHROMA_DARK = 24; // below this brightness, color is too noisy to trust

export class MotionDetector {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.w = 0;
    this.h = 0;
    this.filled = 0;
    this.gridKey = '';
    this.noise = 0; // smoothed noise estimate (median luma difference)
    this.effThreshold = 0;
    this.flash = false;
  }

  /** Forget previous frames (after a source or resolution change). */
  reset() {
    this.filled = 0;
  }

  _resize(w, h) {
    this.w = w;
    this.h = h;
    this.canvas.width = w;
    this.canvas.height = h;
    const n = w * h;
    const frame = () => ({ l: new Uint8Array(n), r: new Uint8Array(n), g: new Uint8Array(n) });
    this.frames = [frame(), frame(), frame()];
    this.planes = [new Uint8ClampedArray(n), new Uint8ClampedArray(n), new Uint8ClampedArray(n)];
    this.tmp = new Uint8ClampedArray(n);
    this.raw = new Uint8Array(n);
    this.eroded = new Uint8Array(n);
    this.hist = new Uint32Array(256);
    this.filled = 0;
    this.gridKey = '';
  }

  _layoutGrid(cols, rows) {
    const key = `${this.w}x${this.h}x${cols}x${rows}`;
    if (key === this.gridKey) return;
    this.gridKey = key;
    const { w, h } = this;
    this.colOf = new Uint16Array(w);
    this.rowOf = new Uint16Array(h);
    for (let x = 0; x < w; x++) this.colOf[x] = Math.min(cols - 1, Math.floor((x * cols) / w));
    for (let y = 0; y < h; y++) this.rowOf[y] = Math.min(rows - 1, Math.floor((y * rows) / h));
    this.cellPixels = new Float32Array(cols * rows);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) this.cellPixels[this.rowOf[y] * cols + this.colOf[x]]++;
    }
    this.counts = new Float32Array(cols * rows);
    this.activity = new Float32Array(cols * rows);
  }

  /** 3x3 box blur, in place, `passes` times. */
  _blur(p, passes) {
    const { w, h, tmp } = this;
    for (let pass = 0; pass < passes; pass++) {
      for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
          const l = x > 0 ? x - 1 : x;
          const r = x < w - 1 ? x + 1 : x;
          tmp[row + x] = (p[row + l] + p[row + x] + p[row + r]) / 3;
        }
      }
      for (let y = 0; y < h; y++) {
        const up = (y > 0 ? y - 1 : y) * w;
        const row = y * w;
        const dn = (y < h - 1 ? y + 1 : y) * w;
        for (let x = 0; x < w; x++) p[row + x] = (tmp[up + x] + tmp[row + x] + tmp[dn + x]) / 3;
      }
    }
  }

  /**
   * Process one new frame.
   * @param {CanvasImageSource} source video or canvas
   * @param {number} srcW
   * @param {number} srcH
   * @param {object} o settings: procWidth, mirror, threshold, denoise, cols, rows,
   *   smoothing, shadowFilter, autoThreshold, flashLimit
   */
  process(source, srcW, srcH, o) {
    if (!srcW || !srcH) return null;
    const w = Math.max(16, o.procWidth | 0);
    const h = Math.max(1, Math.round((w * srcH) / srcW));
    if (w !== this.w || h !== this.h) this._resize(w, h);

    const ctx = this.ctx;
    if (o.mirror) ctx.setTransform(-1, 0, 0, 1, w, 0);
    else ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(source, 0, 0, w, h);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    const px = ctx.getImageData(0, 0, w, h).data;

    // Split into R, G, B planes and blur them to calm sensor noise.
    const [R, G, B] = this.planes;
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
      R[j] = px[i];
      G[j] = px[i + 1];
      B[j] = px[i + 2];
    }
    const passes = o.smoothing | 0;
    if (passes > 0) {
      this._blur(R, passes);
      this._blur(G, passes);
      this._blur(B, passes);
    }

    // Rotate frames: [prev, curr, next]; the oldest is reused as the newest.
    const next = this.frames.shift();
    this.frames.push(next);
    const n = w * h;
    for (let j = 0; j < n; j++) {
      const r = R[j];
      const g = G[j];
      const b = B[j];
      next.l[j] = (r * 77 + g * 150 + b * 29) >> 8;
      const sum = r + g + b;
      // Chromaticity: color with brightness divided out (neutral gray = 85, 85).
      next.r[j] = sum ? ((r * 255) / sum) | 0 : 85;
      next.g[j] = sum ? ((g * 255) / sum) | 0 : 85;
    }
    if (this.filled < 3) {
      this.filled++;
      if (this.filled < 3) return null;
    }
    const [prev, curr] = this.frames;

    // Noise estimate: median brightness change between the last two frames.
    // Most of the picture is still, so the median is a good noise measure.
    let thr = o.threshold;
    if (o.autoThreshold) {
      const hist = this.hist;
      hist.fill(0);
      for (let i = 0; i < n; i++) {
        const d = next.l[i] - curr.l[i];
        hist[d < 0 ? -d : d]++;
      }
      let acc = 0;
      let median = 0;
      while (median < 255 && acc + hist[median] < n / 2) acc += hist[median++];
      this.noise = this.noise ? this.noise * 0.9 + median * 0.1 : median;
      thr = Math.max(thr, Math.round(this.noise * 5 + 6));
    }
    this.effThreshold = thr;

    // Shadow filter parameters (strength 0 = off).
    const sf = o.shadowFilter;
    const chromaTol = 3 + 15 * sf;
    const minRatio = 0.6 - 0.3 * sf; // darker than this is "an object", not a shadow

    // 0 = no change, 1 = brightness-only change (could be a shadow), 2 = real change.
    const change = (a, b, i) => {
      const la = a.l[i];
      const lb = b.l[i];
      const d = la > lb ? la - lb : lb - la;
      if (d <= thr) return 0;
      if (sf <= 0) return 2;
      const hi = la > lb ? la : lb;
      const lo = la > lb ? lb : la;
      if (hi < CHROMA_DARK) return 2; // too dark to judge color
      if (lo / hi < minRatio) return 2; // much darker: an object, not a shadow
      const dr = a.r[i] - b.r[i];
      const dg = a.g[i] - b.g[i];
      const dc = (dr < 0 ? -dr : dr) + (dg < 0 ? -dg : dg);
      return dc > chromaTol ? 2 : 1;
    };

    // Moving = changed in both frame pairs, and at least one change wasn't
    // brightness-only. A shadow sliding over a wall never changes color, but a
    // hand arriving over a wall does (the hand's own texture alone doesn't count).
    const raw = this.raw;
    let rawCount = 0;
    for (let i = 0; i < n; i++) {
      let m = 0;
      const c1 = change(curr, next, i);
      if (c1) {
        const c0 = change(prev, curr, i);
        if (c0 && (c0 === 2 || c1 === 2)) m = 1;
      }
      raw[i] = m;
      rawCount += m;
    }

    // Optional speckle filter: keep a pixel only if its 2x2 block is all motion.
    let mask = raw;
    if (o.denoise) {
      mask = this.eroded;
      mask.fill(0);
      for (let y = 0; y < h - 1; y++) {
        const row = y * w;
        for (let x = 0; x < w - 1; x++) {
          const i = row + x;
          mask[i] = raw[i] & raw[i + 1] & raw[i + w] & raw[i + w + 1];
        }
      }
    }

    const cols = o.cols | 0;
    const rows = o.rows | 0;
    this._layoutGrid(cols, rows);
    const { counts, activity, colOf, rowOf, cellPixels } = this;
    counts.fill(0);

    // Lighting flash: too much of the picture changed at once.
    this.flash = o.flashLimit < 1 && rawCount / n > o.flashLimit;
    let total = 0;
    if (!this.flash) {
      for (let y = 0; y < h; y++) {
        const base = rowOf[y] * cols;
        const row = y * w;
        for (let x = 0; x < w; x++) {
          if (mask[row + x]) {
            counts[base + colOf[x]]++;
            total++;
          }
        }
      }
    }
    for (let k = 0; k < counts.length; k++) activity[k] = counts[k] / cellPixels[k];

    return { w, h, mask, activity, cols, rows, amount: total / n, flash: this.flash, threshold: thr };
  }
}
