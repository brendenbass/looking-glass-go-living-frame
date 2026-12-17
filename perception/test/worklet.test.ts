/** Runs the AudioWorklet processor source in Node with a fake AudioWorkletProcessor. */

import { describe, expect, it } from "vitest";
import { WORKLET_PROCESSOR_NAME, WORKLET_SOURCE, type HopMessage } from "../src/browser/worklet";

interface FakeProcessor {
  process(inputs: Float32Array[][]): boolean;
  port: { posted: HopMessage[]; transfers: unknown[]; onmessage: ((e: { data: unknown }) => void) | null };
}

function load(sampleRate: number, processorOptions: Record<string, unknown> = {}): { name: string; proc: FakeProcessor } {
  class AudioWorkletProcessor {
    port = {
      posted: [] as HopMessage[],
      transfers: [] as unknown[],
      onmessage: null as ((e: { data: unknown }) => void) | null,
      postMessage(m: HopMessage, t?: unknown[]) {
        // Simulate transfer by copying, as structured clone would.
        this.posted.push({ ...m, samples: m.samples ? Float32Array.from(m.samples) : undefined });
        if (t) this.transfers.push(...t);
      },
    };
  }
  let registered: { name: string; cls: new (o: unknown) => FakeProcessor } | undefined;
  const registerProcessor = (name: string, cls: new (o: unknown) => FakeProcessor) => (registered = { name, cls });
  new Function("AudioWorkletProcessor", "registerProcessor", "sampleRate", WORKLET_SOURCE)(AudioWorkletProcessor, registerProcessor, sampleRate);
  if (!registered) throw new Error("not registered");
  return { name: registered.name, proc: new registered.cls({ processorOptions }) };
}

/** Feed `seconds` of a signal in 128-frame render quanta. */
function feed(proc: FakeProcessor, sr: number, seconds: number, signal: (t: number) => number | [number, number]) {
  const frames = Math.round(sr * seconds);
  for (let start = 0; start < frames; start += 128) {
    const l = new Float32Array(128);
    const r = new Float32Array(128);
    let stereo = false;
    for (let i = 0; i < 128; i++) {
      const v = signal((start + i) / sr);
      if (Array.isArray(v)) {
        stereo = true;
        l[i] = v[0];
        r[i] = v[1];
      } else l[i] = v;
    }
    proc.process([stereo ? [l, r] : [l]]);
  }
}

const sine = (hz: number, amp: number) => (t: number) => amp * Math.sin(2 * Math.PI * hz * t);

describe("AudioWorklet processor", () => {
  it("registers under the expected name", () => {
    expect(load(48000).name).toBe(WORKLET_PROCESSOR_NAME);
  });

  it("posts one hop per 1024 frames with RMS and peak", () => {
    const { proc } = load(48000);
    feed(proc, 48000, 1, sine(1000, 0.5));
    const hops = proc.port.posted;
    expect(hops.length).toBe(Math.floor(48000 / 1024));
    const last = hops.at(-1)!;
    expect(last.rms).toBeCloseTo(0.5 / Math.SQRT2, 2);
    expect(last.peak).toBeCloseTo(0.5, 2);
    expect(last.sampleRate).toBe(48000);
    expect(last.samples).toBeUndefined();
  });

  it("measures a voice band that passes 1 kHz and rejects hum and hiss", () => {
    const ratio = (hz: number) => {
      const { proc } = load(48000);
      feed(proc, 48000, 0.5, sine(hz, 0.5));
      const h = proc.port.posted.at(-1)!;
      return h.rmsVoice / h.rms;
    };
    expect(ratio(1000)).toBeGreaterThan(0.85);
    expect(ratio(50)).toBeLessThan(0.3);
    expect(ratio(9000)).toBeLessThan(0.5);
  });

  it("captures samples only when asked, and mixes stereo to mono", () => {
    const { proc } = load(48000);
    feed(proc, 48000, 0.05, () => [0.2, 0.4]);
    expect(proc.port.posted.every((h) => !h.samples)).toBe(true);
    proc.port.onmessage!({ data: { type: "capture", on: true } });
    feed(proc, 48000, 0.05, () => [0.2, 0.4]);
    const withSamples = proc.port.posted.filter((h) => h.samples);
    expect(withSamples.length).toBeGreaterThan(0);
    expect(withSamples[0]!.samples!.length).toBe(1024);
    expect(withSamples[0]!.samples![10]).toBeCloseTo(0.3, 5);
    expect(proc.port.transfers.length).toBe(withSamples.length);
  });

  it("works at 44.1 kHz and with a custom hop", () => {
    const { proc } = load(44100, { hop: 512 });
    feed(proc, 44100, 0.5, sine(440, 0.1));
    expect(proc.port.posted.length).toBe(Math.floor((0.5 * 44100) / 512));
  });
});
