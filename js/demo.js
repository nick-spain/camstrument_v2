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
    bg.addColorStop(0, '#5d6274');
    bg.addColorStop(1, '#3b3f4d');
    ctx.fillStyle = bg;
    ctx.fillRect(0, 0, W, H);
    if (!this.wall) this.wall = makeWallTexture(W, H);
    ctx.drawImage(this.wall, 0, 0);

    const hands = [
      [0.5 + 0.4 * Math.sin(t * 0.9), 0.5 + 0.35 * Math.sin(t * 1.7 + 1), '#f0d2b8'],
      [0.5 + 0.38 * Math.sin(t * 0.55 + 2), 0.5 + 0.32 * Math.cos(t * 1.15), '#e8c4a4'],
    ];
    // Two-tone rings: the inside of the shape needs detail that changes color as
    // it moves, or three-frame differencing and the shadow filter barely see it
    // (a real hand has edges against the background that do this).
    for (const [hx, hy, color] of hands) {
      const cx = hx * W;
      const cy = hy * H;
      const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, 28);
      for (let i = 0; i <= 7; i++) g.addColorStop(i / 7, i % 2 ? '#3c5a78' : color);
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(cx, cy, 22, 28, Math.sin(t) * 0.5, 0, Math.PI * 2);
      ctx.fill();
    }
  }
}

// A faint blotchy texture, like a painted wall.
function makeWallTexture(W, H) {
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d');
  let seed = 7;
  const rand = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let i = 0; i < 400; i++) {
    const v = rand() < 0.5 ? 255 : 0;
    g.fillStyle = `rgba(${v},${v},${v},${0.04 + rand() * 0.08})`;
    g.beginPath();
    g.arc(rand() * W, rand() * H, 2 + rand() * 7, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}
