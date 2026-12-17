import { describe, expect, it } from "vitest";
import { JITTER_EPISODES_KEPT, WaveTally } from "../src/viewer/waveTally";

const DEFAULTS = { minSwingPx: 16, minSwingSW: 0.28 };
const ep = (o: Partial<Parameters<WaveTally["episode"]>[0]> = {}) => ({ swingSW: 0.2, swings: 0, shoulderPx: 60, counted: false, why: "swing 0.20 of 0.28", jitterPx: 1.5, swingsAtHalf: 0, ...o });

describe("WaveTally (heartbeat senses.wave)", () => {
  it("counts episodes, waves among them, palms and late answers, and keeps the latest episode", () => {
    const t = new WaveTally();
    expect(t.summary(0, DEFAULTS)).toEqual({ arms: 0, waves: 0, palms: 0, held: 0, last: null, minPx: 16, minSW: 0.28, jitterPx: null });
    t.episode(ep({ swingSW: 0.31, swings: 2, shoulderPx: 120, counted: true, why: "", jitterPx: 4.2, swingsAtHalf: 5 }), 100);
    t.episode(ep({ swingSW: 0.9, swings: 1, shoulderPx: 47.4, why: "1 swing of 2", jitterPx: 1.1, swingsAtHalf: 1 }), 900);
    t.episode(ep({ swingSW: 0.333, swings: 0, shoulderPx: 36.6, why: "too far: shoulders 37 px", jitterPx: 1.26, swingsAtHalf: 3 }), 2000);
    t.answered("wave", 0);
    t.answered("wave", 4100);
    t.answered("open_palm", 1200);
    expect(t.summary(2500, { minSwingPx: 20, minSwingSW: 0.15 })).toEqual({
      arms: 3,
      waves: 1,
      palms: 1,
      held: 2,
      last: { agoMs: 500, swingSW: 0.33, swings: 0, shoulderPx: 37, counted: false, why: "too far: shoulders 37 px", jitterPx: 1.3, swingsAtHalf: 3 },
      minPx: 20,
      minSW: 0.15,
      jitterPx: 1.3, // the median of 4.2, 1.1 and 1.26
    });
  });

  it("jitterPx: a running median over the episodes, skipping those too short to tell, over the latest ones", () => {
    const t = new WaveTally();
    t.episode(ep({ jitterPx: Number.NaN }), 0);
    expect(t.summary(0, DEFAULTS).jitterPx).toBeNull();
    expect(t.summary(0, DEFAULTS).last!.jitterPx).toBeNull();
    t.episode(ep({ jitterPx: 2 }), 0);
    t.episode(ep({ jitterPx: 1 }), 0);
    expect(t.summary(0, DEFAULTS).jitterPx).toBe(1.5); // even count: the mean of the middle two
    t.episode(ep({ jitterPx: 9 }), 0);
    expect(t.summary(0, DEFAULTS).jitterPx).toBe(2); // one waving episode does not drag it up
    expect(t.arms).toBe(4);
    // Only the latest JITTER_EPISODES_KEPT count.
    for (let i = 0; i < JITTER_EPISODES_KEPT; i++) t.episode(ep({ jitterPx: 0.8 }), 0);
    expect(t.summary(0, DEFAULTS).jitterPx).toBe(0.8);
  });

  it("never sends a negative age or a number JSON cannot carry", () => {
    const t = new WaveTally();
    t.episode(ep({ swingSW: Number.NaN, shoulderPx: Number.POSITIVE_INFINITY, jitterPx: Number.NaN, why: "x" }), 1000);
    const s = t.summary(900, { minSwingPx: Number.NaN, minSwingSW: Number.NaN });
    expect(s.last!.agoMs).toBe(0);
    expect(s.last!.swingSW).toBe(0);
    expect(s.last!.shoulderPx).toBe(0);
    expect(s.last!.jitterPx).toBeNull();
    expect(s.minPx).toBe(0);
    expect(s.minSW).toBe(0);
    expect(JSON.parse(JSON.stringify(s))).toEqual(s);
  });
});
