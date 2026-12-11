// Records what's on screen plus the sound into a video file you can keep.
// (Asked about in the 2015 talk's Q&A: "could you capture that video?")

const TYPES = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'];

export class Recorder {
  constructor(canvas, audio) {
    this.canvas = canvas;
    this.audio = audio;
    this.rec = null;
    this.started = 0;
  }

  get supported() {
    return typeof MediaRecorder === 'function' && typeof this.canvas.captureStream === 'function';
  }

  get recording() {
    return !!this.rec;
  }

  get seconds() {
    return this.rec ? (performance.now() - this.started) / 1000 : 0;
  }

  start() {
    const stream = this.canvas.captureStream(30);
    const sound = this.audio.recordStream();
    if (sound) sound.getAudioTracks().forEach((t) => stream.addTrack(t));
    const mimeType = TYPES.find((t) => MediaRecorder.isTypeSupported(t)) || '';
    const chunks = [];
    const rec = new MediaRecorder(stream, mimeType ? { mimeType } : {});
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data);
    rec.onstop = () => {
      stream.getVideoTracks().forEach((t) => t.stop());
      const type = rec.mimeType || 'video/webm';
      save(new Blob(chunks, { type }), type.includes('mp4') ? 'mp4' : 'webm');
    };
    rec.start(1000);
    this.rec = rec;
    this.started = performance.now();
  }

  stop() {
    if (!this.rec) return;
    this.rec.stop();
    this.rec = null;
  }
}

function save(blob, ext) {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  const name = `camstrument-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}.${ext}`;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
}
