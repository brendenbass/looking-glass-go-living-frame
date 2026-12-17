/**
 * The AudioWorklet processor, as plain JavaScript source. It runs on the browser's audio
 * rendering thread, not the main thread. Per hop (1024 frames, ~21 ms at 48 kHz) it posts the
 * RMS and peak of the full band and the RMS of a rough voice band (one-pole high-pass at
 * 250 Hz and low-pass at 3.5 kHz), and, while capture is on, the hop's samples for the
 * classifier's rolling window. Samples go only to this page's main thread; nothing is stored.
 *
 * It is a string so that it can be loaded with audioWorklet.addModule() from a Blob URL:
 * that needs no bundler support (Vite would otherwise have to emit it as a separate module)
 * and works the same in dev and in a build. test/worklet.test.ts runs it in Node.
 */

export const WORKLET_PROCESSOR_NAME = "living-frame-level";

export const WORKLET_SOURCE = String.raw`
class LivingFrameLevel extends AudioWorkletProcessor {
  constructor(options) {
    super();
    const o = (options && options.processorOptions) || {};
    this.hop = o.hop || 1024;
    this.capture = !!o.capture;
    const sr = sampleRate;
    this.hpA = Math.exp((-2 * Math.PI * 250) / sr);
    this.lpA = Math.exp((-2 * Math.PI * 3500) / sr);
    this.hpX = 0;
    this.hpY = 0;
    this.lp = 0;
    this.n = 0;
    this.sum = 0;
    this.sumV = 0;
    this.peak = 0;
    this.buf = new Float32Array(this.hop);
    this.port.onmessage = (e) => {
      const d = e.data || {};
      if (d.type === "capture") this.capture = !!d.on;
    };
  }

  process(inputs) {
    const input = inputs[0];
    if (!input || input.length === 0) return true;
    const channels = input.length;
    const frames = input[0].length;
    for (let i = 0; i < frames; i++) {
      let x = input[0][i];
      if (channels > 1) {
        for (let c = 1; c < channels; c++) x += input[c][i];
        x /= channels;
      }
      const hp = this.hpA * (this.hpY + x - this.hpX);
      this.hpX = x;
      this.hpY = hp;
      this.lp += (1 - this.lpA) * (hp - this.lp);
      this.sum += x * x;
      this.sumV += this.lp * this.lp;
      const a = x < 0 ? -x : x;
      if (a > this.peak) this.peak = a;
      this.buf[this.n] = x;
      this.n++;
      if (this.n === this.hop) {
        const msg = {
          type: "hop",
          rms: Math.sqrt(this.sum / this.hop),
          peak: this.peak,
          rmsVoice: Math.sqrt(this.sumV / this.hop),
          sampleRate: sampleRate,
        };
        if (this.capture) {
          msg.samples = this.buf;
          this.port.postMessage(msg, [this.buf.buffer]);
          this.buf = new Float32Array(this.hop);
        } else {
          this.port.postMessage(msg);
        }
        this.n = 0;
        this.sum = 0;
        this.sumV = 0;
        this.peak = 0;
      }
    }
    return true;
  }
}
registerProcessor("living-frame-level", LivingFrameLevel);
`;

/** A Blob URL for the processor module (revoke it after addModule resolves). */
export function workletModuleUrl(): string {
  return URL.createObjectURL(new Blob([WORKLET_SOURCE], { type: "text/javascript" }));
}

export interface HopMessage {
  type: "hop";
  rms: number;
  peak: number;
  rmsVoice: number;
  sampleRate: number;
  samples?: Float32Array;
}
