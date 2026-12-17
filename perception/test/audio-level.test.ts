import { describe, expect, it } from "vitest";
import { DEFAULT_AUDIO_CORE_CONFIG } from "../src/core/audio/config";
import { LevelMeter } from "../src/core/audio/level";
import { HOP_MS, runAudio, talking } from "./audio-harness";

const at = <T extends { t: number }>(trace: T[], t: number): T => trace.find((x) => x.t >= t)!;

describe("noise floor and level", () => {
  it("calibrates to a quiet room and a noisy room alike", () => {
    for (const roomDb of [-68, -40]) {
      const r = runAudio({ durationMs: 10000, level: () => ({ db: roomDb }), jitterDb: 1.5, seed: 3 });
      const end = r.trace.at(-1)!;
      expect(Math.abs(end.floor - roomDb)).toBeLessThan(2.5);
      expect(end.level).toBeLessThan(0.05);
      expect(end.silent).toBe(true);
      expect(r.trace.slice(100).every((x) => !x.voice)).toBe(true);
    }
  });

  it("measures level relative to the room, so the same voice reads the same in both", () => {
    const levels = [-68, -40].map((room) => {
      const r = runAudio({ durationMs: 12000, level: (t) => ({ db: t > 9000 ? room + 25 : room }), jitterDb: 1 });
      return at(r.trace, 11000).level;
    });
    expect(levels[0]!).toBeGreaterThan(0.45);
    expect(Math.abs(levels[0]! - levels[1]!)).toBeLessThan(0.05);
  });

  it("does not let talking lift the floor (gaps between syllables keep it down)", () => {
    const room = -60;
    const r = runAudio({
      durationMs: 30000,
      level: (t) => ({ db: t > 5000 && t < 28000 ? talking(t, room + 25, room + 2) : room }),
      jitterDb: 1,
    });
    const during = r.trace.filter((x) => x.t > 6000 && x.t < 28000);
    expect(Math.max(...during.map((x) => x.floor))).toBeLessThan(room + 4);
  });

  it("adapts to a new steady noise (a fan switched on) within the floor window", () => {
    const r = runAudio({ durationMs: 30000, level: (t) => ({ db: t > 10000 ? -45 : -62 }), jitterDb: 1 });
    expect(at(r.trace, 9000).floor).toBeLessThan(-60);
    const later = at(r.trace, 25000);
    expect(later.floor).toBeGreaterThan(-48);
    expect(later.level).toBeLessThan(0.08);
    expect(later.silent).toBe(true);
  });

  it("rises fast and falls slower (attack/release)", () => {
    const r = runAudio({ durationMs: 12000, level: (t) => ({ db: t > 9000 && t < 10000 ? -25 : -65 }) });
    const top = at(r.trace, 9900).level;
    expect(top).toBeGreaterThan(0.85);
    expect(at(r.trace, 9100).level).toBeGreaterThan(0.85 * top * 0.9); // within ~100 ms
    const after = at(r.trace, 10100).level; // 100 ms after the drop
    expect(after).toBeGreaterThan(0.4 * top);
    expect(at(r.trace, 11500).level).toBeLessThan(0.1);
  });
});

describe("silence gate", () => {
  it("opens at once on sound and closes after the hold time", () => {
    const r = runAudio({ durationMs: 15000, level: (t) => ({ db: t > 9000 && t < 9500 ? -40 : -65 }) });
    expect(at(r.trace, 8900).silent).toBe(true);
    expect(at(r.trace, 9030).silent).toBe(false);
    expect(at(r.trace, 10400).silent).toBe(false); // within the 1.5 s hold after the sound
    // Closes 1.5 s after the smoothed level is back near the floor (~0.4 s of release).
    expect(at(r.trace, 11700).silent).toBe(true);
  });
});

describe("voice activity hysteresis", () => {
  const meterRun = (voice: (t: number) => number, durationMs: number) => {
    const m = new LevelMeter(DEFAULT_AUDIO_CORE_CONFIG.level);
    const out: Array<{ t: number; v: boolean }> = [];
    for (let t = 0; t < durationMs; t += HOP_MS) {
      const vdb = voice(t);
      m.update(t, 10 ** (-63 / 20), 10 ** (-60 / 20), 10 ** (vdb / 20));
      out.push({ t, v: m.voiceActive });
    }
    return out;
  };
  const floor = -66;

  it("ignores a burst shorter than the on-hold time (a click)", () => {
    const out = meterRun((t) => (t > 9000 && t < 9080 ? floor + 15 : floor), 11000);
    expect(out.some((x) => x.v)).toBe(false);
  });

  it("turns on for sustained voice, rides through short gaps, and turns off after the hang-over", () => {
    const out = meterRun((t) => {
      if (t > 9000 && t < 10000) return floor + 15;
      if (t >= 10000 && t < 10200) return floor + 1; // a 200 ms gap between words
      if (t >= 10200 && t < 11000) return floor + 15;
      return floor;
    }, 13000);
    const v = (t: number) => out.find((x) => x.t >= t)!.v;
    expect(v(9100)).toBe(false); // not yet (on-hold)
    expect(v(9300)).toBe(true);
    expect(v(10150)).toBe(true); // gap shorter than the hang-over
    expect(v(11300)).toBe(true); // hang-over after the end
    expect(v(11700)).toBe(false);
  });

  it("holds its state between the on and off thresholds", () => {
    const out = meterRun((t) => (t > 9000 && t < 9600 ? floor + 15 : t >= 9600 && t < 12000 ? floor + 8 : floor), 13000);
    const v = (t: number) => out.find((x) => x.t >= t)!.v;
    expect(v(9500)).toBe(true);
    expect(v(11800)).toBe(true); // +8 dB: between off (+6) and on (+10)
    expect(v(12800)).toBe(false);
  });
});

describe("sudden onsets", () => {
  it("flags one onset for a sudden bang, none for a slow swell", () => {
    const bang = runAudio({ durationMs: 12000, level: (t) => ({ db: t > 9000 && t < 9040 ? -30 : -65 }) });
    expect(bang.trace.filter((_, i) => i > 0).length).toBeGreaterThan(0);
    const swell = runAudio({ durationMs: 14000, level: (t) => ({ db: t > 9000 ? Math.min(-30, -65 + ((t - 9000) / 3000) * 35) : -65 }) });
    // Onsets are surfaced through loud_noise events; with no classifier they fire at once.
    expect(bang.events.filter((e) => e.type === "sound")).toHaveLength(1);
    expect(swell.events.filter((e) => e.type === "sound")).toHaveLength(0);
  });
});
