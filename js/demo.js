// A stand-in "camera" for people without a webcam (or who'd rather not share it):
// two soft blobs drift around like hands waving in front of a camera.

export class DemoSource {
  constructor() {
    this.canvas = document.createElement('canvas');
    this.canvas.width = 320;
    this.canvas.height = 240;
    this.ctx = this.canvas.getContext('2d');
    this.t = 0;
  }

  get width() {
    return this.canvas.width;
  }

  get height() {
    return this.canvas.height;
  }

  update(dt) {
    this.t += dt;
    const { ctx, t } = this;
    const W = this.canvas.width;
    const H = this.canvas.height;
    const bg = ctx.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, '#2a2d3a');
    bg.addColorStop(1, '#14161e');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);

    const hands = [
      [0.5 + 0.4 * Math.sin(t * 0.9), 0.5 + 0.35 * Math.sin(t * 1.7 + 1), '#f0d2b8'],
      [0.5 + 0.38 * Math.sin(t * 0.55 + 2), 0.5 + 0.32 * Math.cos(t * 1.15), '#e8c4a4'],
    ];
    // Ringed texture: like a real hand, the inside of the shape has detail, so
    // three-frame differencing sees it move (a flat-colored blob barely registers).
    for (const [hx, hy, color] of hands) {
      const cx = hx * W;
      const cy = hy * H;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 28);
      for (let i = 0; i <= 7; i++) g.addColorStop(i / 7, i % 2 ? '#6b5544' : color);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 22, 28, Math.sin(t) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}
