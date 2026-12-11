// Motion detection: three-frame differencing on a small grayscale copy of
// the camera image, then a per-cell "activity" value for a cols x rows grid.
//
// A pixel counts as moving only if it changed between frames 1->2 AND 2->3,
// which ignores one-frame flicker and sensor noise.

export class MotionDetector {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    this.w = 0;
    this.h = 0;
    this.filled = 0;
    this.gridKey = '';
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
    this.bufs = [new Uint8Array(n), new Uint8Array(n), new Uint8Array(n)];
    this.raw = new Uint8Array(n);
    this.eroded = new Uint8Array(n);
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

  /**
   * Process one new frame.
   * @param {CanvasImageSource} source video or canvas
   * @param {number} srcW source width
   * @param {number} srcH source height
   * @param {{procWidth:number, mirror:boolean, threshold:number, denoise:boolean, cols:number, rows:number}} o
   * @returns {null | {w:number,h:number,mask:Uint8Array,activity:Float32Array,cols:number,rows:number,amount:number}}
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

    // Rotate buffers: [prev, curr, next]; the oldest is reused as the newest.
    const next = this.bufs.shift();
    this.bufs.push(next);
    for (let i = 0, j = 0; i < px.length; i += 4, j++) {
      next[j] = (px[i] * 77 + px[i + 1] * 150 + px[i + 2] * 29) >> 8;
    }
    if (this.filled < 3) {
      this.filled++;
      if (this.filled < 3) return null;
    }

    const [prev, curr] = this.bufs;
    const thr = o.threshold;
    const raw = this.raw;
    const n = w * h;
    for (let i = 0; i < n; i++) {
      const c = curr[i];
      const d1 = next[i] > c ? next[i] - c : c - next[i];
      const d2 = c > prev[i] ? c - prev[i] : prev[i] - c;
      raw[i] = d1 > thr && d2 > thr ? 1 : 0;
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
    let total = 0;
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
    for (let k = 0; k < counts.length; k++) activity[k] = counts[k] / cellPixels[k];

    return { w, h, mask, activity, cols, rows, amount: total / n };
  }
}
