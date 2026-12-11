// Sends the notes Camstrument plays to MIDI devices (a hardware synth, or a DAW
// through a virtual MIDI port), so you can record them or play along on another
// instrument. Sean Brewer's 2015 setup did the same over the network: the
// camera computer sent each note to a second machine that made the sound, and
// he played along on a separate controller.

export class MidiOut {
  constructor() {
    this.access = null;
  }

  get supported() {
    return typeof navigator.requestMIDIAccess === 'function';
  }

  get outputs() {
    return this.access ? [...this.access.outputs.values()] : [];
  }

  /** Asks for MIDI access (the browser may show a prompt). Returns the number of outputs. */
  async enable() {
    if (!this.supported) throw new Error("This browser can't send MIDI (try Chrome or Edge).");
    if (!this.access) this.access = await navigator.requestMIDIAccess();
    return this.outputs.length;
  }

  /** Note on now, note off after `seconds`. `channel` is 1-16. */
  play(midi, velocity, seconds, channel) {
    const outs = this.outputs;
    if (!outs.length) return;
    const ch = (channel - 1) & 15;
    const note = Math.max(0, Math.min(127, Math.round(midi)));
    const vel = Math.max(1, Math.min(127, Math.round(velocity * 127)));
    const off = performance.now() + seconds * 1000;
    for (const o of outs) {
      o.send([0x90 | ch, note, vel]);
      o.send([0x80 | ch, note, 0], off);
    }
  }
}
