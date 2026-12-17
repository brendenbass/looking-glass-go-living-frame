import { describe, expect, it } from "vitest";
import { DEFAULT_CORE_CONFIG } from "../src/core/config";
import { WaveDetector, type ArmSample } from "../src/core/wave";
import { ofType, runScene, swing } from "./harness";
import { CAM, type ArmPose, type Camera, type PersonSpec } from "./synth";

/** A person standing at `distanceM` who waves the right hand between `from` and `to` (ms). */
function waver(distanceM: number, from: number, to: number, arm: (s: number) => ArmPose = (s) => ({ kind: "raised", swingM: s })) {
  return (t: number): PersonSpec[] => [
    {
      angleDeg: 10,
      distanceM,
      right: t >= from && t < to ? arm(swing(t, from)) : { kind: "down" },
    },
  ];
}

describe("wave detector through the core", () => {
  it("detects a wave close up (1 m)", () => {
    const r = runScene({ durationMs: 6000, people: waver(1, 1500, 4000), noisePx: 1.5 });
    const waves = ofType(r.events, "gesture").filter((e) => e.gesture === "wave");
    expect(waves).toHaveLength(1);
    expect(waves[0]!.person.id).toBe(1);
    expect(waves[0]!.ts - r.events[0]!.ts).toBeLessThan(4000);
  });

  it("detects the same wave far away (4 m), since motion is measured in shoulder widths", () => {
    const r = runScene({ durationMs: 6000, people: waver(4, 1500, 4000), noisePx: 1.5 });
    expect(ofType(r.events, "gesture").filter((e) => e.gesture === "wave")).toHaveLength(1);
  });

  it("detects a slower, wider wave at 2.5 m", () => {
    const r = runScene({
      durationMs: 7000,
      people: (t) => [{ angleDeg: -15, distanceM: 2.5, left: t >= 1500 && t < 5000 ? { kind: "raised", swingM: swing(t, 1500, 1.0, 0.18) } : { kind: "down" } }],
      noisePx: 1.5,
    });
    expect(ofType(r.events, "gesture").filter((e) => e.gesture === "wave")).toHaveLength(1);
  });

  it("fires once for a long wave", () => {
    const r = runScene({ durationMs: 14000, people: waver(2, 1500, 12000), noisePx: 1.5 });
    expect(ofType(r.events, "gesture").filter((e) => e.gesture === "wave")).toHaveLength(1);
  });

  it("does not count a raised but still hand", () => {
    const r = runScene({
      durationMs: 10000,
      people: () => [{ angleDeg: 0, distanceM: 2, right: { kind: "raised", swingM: 0 } }],
      noisePx: 2.5,
      seed: 7,
    });
    expect(ofType(r.events, "gesture")).toHaveLength(0);
  });

  it("does not count side-to-side motion with the wrist below the elbow", () => {
    const r = runScene({ durationMs: 6000, people: waver(2, 1500, 5000, (s) => ({ kind: "low", swingM: s })), noisePx: 1.5 });
    expect(ofType(r.events, "gesture")).toHaveLength(0);
  });

  it("does not count walking past with a raised still hand (motion is relative to the body)", () => {
    const r = runScene({
      durationMs: 8000,
      people: (t) => [{ angleDeg: 25 - (t / 8000) * 50, distanceM: 2, right: { kind: "raised", swingM: 0 } }],
      noisePx: 1.5,
    });
    expect(ofType(r.events, "gesture")).toHaveLength(0);
  });

  it("fires again after the hand drops and the cooldown passes", () => {
    const r = runScene({
      durationMs: 12000,
      people: (t) => [
        {
          angleDeg: 0,
          distanceM: 1.8,
          right:
            (t >= 1500 && t < 4000) || (t >= 6000 && t < 9000)
              ? { kind: "raised", swingM: swing(t, t < 5000 ? 1500 : 6000) }
              : { kind: "down" },
        },
      ],
      noisePx: 1.5,
    });
    expect(ofType(r.events, "gesture").filter((e) => e.gesture === "wave")).toHaveLength(2);
  });

  it("fires once when waving with both hands", () => {
    const r = runScene({
      durationMs: 6000,
      people: (t) => {
        const on = t >= 1500 && t < 4500;
        return [
          {
            angleDeg: 0,
            distanceM: 2,
            left: on ? { kind: "raised", swingM: swing(t, 1500) } : { kind: "down" },
            right: on ? { kind: "raised", swingM: -swing(t, 1500) } : { kind: "down" },
          },
        ];
      },
      noisePx: 1.5,
    });
    expect(ofType(r.events, "gesture").filter((e) => e.gesture === "wave")).toHaveLength(1);
  });
});

describe("wave detector under landmark jitter", () => {
  it("never fires for a still raised hand at 4 m with 2 px of per-frame jitter", () => {
    for (let seed = 1; seed <= 5; seed++) {
      const r = runScene({
        durationMs: 20000,
        people: () => [{ angleDeg: 0, distanceM: 4, right: { kind: "raised", swingM: 0 } }],
        noisePx: 2,
        seed,
      });
      expect(ofType(r.events, "gesture")).toHaveLength(0);
    }
  });

  /**
   * The trade, written down (not a limit): the 16 px floor is set for 2 px of jitter. With 5 px
   * a still raised hand gives a false wave in some raises far from the camera. Measured on
   * 28 Nov 2026 (synthetic sweep, 5 runs of 40 raises of 3 s, so 200 raises per cell; raises
   * with a false wave):
   *   laptop 70°: 1 m 0, 2 m 0, 3 m 1, 4 m 25
   *   G100 120°:  1 m 0, 2 m 116, 3 m 175, 4 m 145
   * (before this change, with 0.4 SW and three reversals: G100 3 m 61, 4 m 98, the rest 0).
   * A false wave costs one paw wave: the detector disarms after firing until the hand has been
   * lowered, so a person gets at most one per raise of the arm. (Under this much jitter the
   * tracker sometimes splits one small person into two tracks, each of which can wave once.)
   */
  it("5 px of jitter at the 16 px floor: false waves in some raises far away, never more than one per raise per person", () => {
    const period = 4500;
    const cycles = 40;
    for (const camera of [CAM, G100]) {
      for (const distanceM of [1, 2, 3, 4]) {
        const r = runScene({
          durationMs: 1000 + cycles * period + 500,
          camera,
          noisePx: 5,
          seed: 1,
          people: (t) => [{ angleDeg: 0, distanceM, right: t >= 1000 && (t - 1000) % period < 3000 && t < 1000 + cycles * period ? { kind: "raised", swingM: 0 } : { kind: "down" } }],
        });
        const seen = new Set<string>();
        for (const w of wavesIn(r)) {
          const key = `${Math.floor((w.ts - 1_750_000_000_000 - 1000) / period)}/${w.person.id}`;
          expect(seen.has(key), `${camera.hfovDeg}° ${distanceM} m: two waves in raise/person ${key}`).toBe(false);
          seen.add(key);
        }
      }
    }
  });

  it("still catches slow, normal and fast waves at 4 m with 4 px of jitter", () => {
    for (const [freqHz, ampM] of [
      [1, 0.15],
      [1.6, 0.12],
      [3, 0.1],
    ] as const) {
      for (let seed = 1; seed <= 3; seed++) {
        const r = runScene({
          durationMs: 5000,
          people: (t) => [{ angleDeg: 0, distanceM: 4, right: t > 1500 && t < 4000 ? { kind: "raised", swingM: swing(t, 1500, freqHz, ampM) } : { kind: "down" } }],
          noisePx: 4,
          seed,
        });
        expect(ofType(r.events, "gesture").filter((e) => e.gesture === "wave"), `${freqHz} Hz seed ${seed}`).toHaveLength(1);
      }
    }
  });
});

describe("WaveDetector unit", () => {
  const cfg = DEFAULT_CORE_CONFIG.wave;
  const sample = (x: number, raised = true): ArmSample => ({
    wristX: 500 + x * 100,
    wristY: raised ? 300 : 500,
    wristVis: 0.95,
    elbowX: 500,
    elbowY: 400,
    elbowVis: 0.95,
    bodyX: 450,
    shoulderPx: 100,
  });

  it("clears its motion history across a stall instead of latching it", () => {
    const d = new WaveDetector(cfg);
    let t = 0;
    // One reversal short of a wave.
    const xs = [0, 0.5];
    for (let i = 1; i < cfg.minReversals; i++) xs.push(i % 2 === 1 ? 0 : 0.5);
    for (const x of xs) {
      expect(d.update(t, sample(x))).toBe(false);
      t += 120;
    }
    expect(d.reversalsInWindow).toBe(cfg.minReversals - 1);
    // Pipeline stalls for a second, then one more reversal arrives: must not complete a wave.
    t += 1000;
    expect(d.update(t, sample(0))).toBe(false);
    expect(d.update(t + 120, sample(0.5))).toBe(false);
    expect(d.reversalsInWindow).toBeLessThan(cfg.minReversals);
  });

  it("lets old reversals expire one by one (rolling window, no hard reset)", () => {
    // Pinned to three reversals in 1.6 s, so the window holds more than one reversal at once.
    const d = new WaveDetector({ ...cfg, minReversals: 3, windowMs: 1600 });
    // Very slow swings: one reversal about every 1.1 s, so never 3 inside the 1.6 s window,
    // however long it goes on; but the latest reversals stay counted.
    let fired = false;
    let maxInWindow = 0;
    for (let i = 0; i < 60; i++) {
      const x = Math.floor(i / 9) % 2 === 0 ? 0 : 0.5;
      fired ||= d.update(i * 120, sample(x));
      maxInWindow = Math.max(maxInWindow, d.reversalsInWindow);
    }
    expect(fired).toBe(false);
    expect(maxInWindow).toBe(2);
  });

  it("tolerates a one-frame visibility glitch mid-wave", () => {
    const d = new WaveDetector(cfg);
    const xs = [0, 0.5, 0, 0.5, 0, 0.5];
    let fired = false;
    for (let i = 0; i < xs.length; i++) {
      const s = sample(xs[i]!);
      if (i === 3) s.wristVis = 0.2; // motion blur
      fired ||= d.update(i * 120, s);
    }
    // The glitched sample is skipped, so this needs one more reversal.
    fired ||= d.update(6 * 120, sample(0));
    expect(fired).toBe(true);
  });
});

/** The wide-angle network camera (Aqara G100) as the frame uses it: 1280 px across 120 degrees. */
const G100: Camera = { W: 1280, H: 720, hfovDeg: 120 };
/** The detector's settings before 28 Nov 2026, for before/after comparisons in one run. */
const OLD = { wave: { raiseMarginSW: 0.15, minSwingSW: 0.4, minSwingPx: 0, minReversals: 3, windowMs: 1600 } };
const wavesIn = (r: ReturnType<typeof runScene>) => ofType(r.events, "gesture").filter((e) => e.gesture === "wave");

describe("an easier wave (28 Nov 2026)", () => {
  it("catches a smaller wave close up (12 cm side to side, 0.32 SW, at 1.5 m) that the old settings missed", () => {
    const scene = { durationMs: 5000, people: waver(1.5, 1500, 4000, (s) => ({ kind: "raised", swingM: s * 0.5 })), noisePx: 1.5 };
    expect(wavesIn(runScene(scene))).toHaveLength(1);
    expect(wavesIn(runScene({ ...scene, core: OLD }))).toHaveLength(0);
  });

  it("catches a short wave: two reversals, the arm up for 1.1 s", () => {
    // The old settings needed a third reversal, about 1.3 s after the arm went up.
    const scene = { durationMs: 4000, people: waver(2, 1500, 2600), noisePx: 1.5 };
    const r = runScene(scene);
    expect(wavesIn(r)).toHaveLength(1);
    expect(wavesIn(r)[0]!.ts - r.events[0]!.ts).toBeGreaterThan(0);
    expect(wavesIn(runScene({ ...scene, core: OLD }))).toHaveLength(0);
  });

  it("answers an ordinary wave (1.6 Hz, 24 cm, 2 m) within a second of the arm going up", () => {
    const r = runScene({ durationMs: 5000, people: waver(2, 1500, 4500), noisePx: 1.5 });
    const w = wavesIn(r);
    expect(w).toHaveLength(1);
    expect(w[0]!.ts - (1_750_000_000_000 + 1500)).toBeLessThan(1000);
  });

  it("counts the wrist level with the elbow (0.08 SW above it), which the old settings did not", () => {
    const arm = (s: number): ArmPose => ({ kind: "at", elbow: [-0.3, 0.02, 0.05], wrist: [-0.3 + s, 0.02 + 0.08 * 0.38, 0.05] });
    const scene = { durationMs: 5000, people: waver(1.5, 1500, 4000, arm), noisePx: 1.5 };
    expect(wavesIn(runScene(scene))).toHaveLength(1);
    expect(wavesIn(runScene({ ...scene, core: OLD }))).toHaveLength(0);
  });

  it("does not count the same swing with the wrist below the elbow", () => {
    const arm = (s: number): ArmPose => ({ kind: "at", elbow: [-0.3, 0.02, 0.05], wrist: [-0.3 + s, 0.0, 0.05] });
    expect(ofType(runScene({ durationMs: 5000, people: waver(1.5, 1500, 4000, arm), noisePx: 1.5 }).events, "gesture")).toHaveLength(0);
  });

  it("far away the swing must also be 16 px: the G100 at 4 m (shoulders about 35 px)", () => {
    // 12 cm side to side is 0.32 SW (more than 0.28) but only 11 px: not a wave.
    const small = runScene({ durationMs: 5000, camera: G100, people: waver(4, 1500, 4000, (s) => ({ kind: "raised", swingM: s / 2 })), noisePx: 0.5 });
    expect(wavesIn(small)).toHaveLength(0);
    // 21 cm side to side is 19 px: a wave.
    const big = runScene({ durationMs: 5000, camera: G100, people: waver(4, 1500, 4000, (s) => ({ kind: "raised", swingM: (s / 0.12) * 0.105 })), noisePx: 0.5 });
    expect(wavesIn(big)).toHaveLength(1);
  });

  it("the G100 at 2 and 3 m catches a 12 cm wave, which the old settings did not", () => {
    for (const d of [2, 3]) {
      const scene = { durationMs: 5000, camera: G100, people: waver(d, 1500, 4000, (s) => ({ kind: "raised", swingM: s / 2 })), noisePx: 1.5 };
      expect(wavesIn(runScene(scene)), `${d} m`).toHaveLength(1);
      expect(wavesIn(runScene({ ...scene, core: OLD })), `${d} m, old`).toHaveLength(0);
    }
  });

  it("never fires for a still raised hand with 2 px of jitter at 1 to 4 m, on the laptop camera or the G100", () => {
    for (const camera of [CAM, G100]) {
      for (const distanceM of [1, 2, 3, 4]) {
        for (let seed = 1; seed <= 10; seed++) {
          const r = runScene({ durationMs: 20000, camera, people: () => [{ angleDeg: 0, distanceM, right: { kind: "raised", swingM: 0 } }], noisePx: 2, seed });
          expect(ofType(r.events, "gesture"), `${camera.hfovDeg}° ${distanceM} m seed ${seed}`).toHaveLength(0);
        }
      }
    }
  });

  it("the pixel floor in the detector itself", () => {
    const cfg = DEFAULT_CORE_CONFIG.wave;
    const run = (shoulderPx: number, swingSW: number): boolean => {
      const d = new WaveDetector(cfg);
      let fired = false;
      for (let i = 0; i < 12; i++) {
        const x = i % 2 === 0 ? 0 : swingSW;
        fired ||= d.update(i * 120, { wristX: 500 + x * shoulderPx, wristY: 300, wristVis: 0.95, elbowX: 500, elbowY: 300 + shoulderPx, elbowVis: 0.95, bodyX: 450, shoulderPx });
      }
      return fired;
    };
    expect(run(40, 0.3)).toBe(false); // 0.3 SW but 12 px
    expect(run(40, 0.5)).toBe(true); // 20 px
    expect(run(300, 0.25)).toBe(false); // 75 px, but under 0.28 SW
    expect(run(300, 0.3)).toBe(true);
    // The floor is a setting.
    const d = new WaveDetector({ ...cfg, minSwingPx: 30 });
    let fired = false;
    for (let i = 0; i < 12; i++) fired ||= d.update(i * 120, { wristX: 500 + (i % 2) * 0.5 * 40, wristY: 300, wristVis: 0.95, elbowX: 500, elbowY: 340, elbowVis: 0.95, bodyX: 450, shoulderPx: 40 });
    expect(fired).toBe(false);
  });
});

describe("raised-arm episodes (numbers for near misses)", () => {
  it("a counted wave: one episode, counted, with its swing, reversals and size", () => {
    const r = runScene({ durationMs: 6000, people: waver(2, 1500, 4000), noisePx: 1.5 });
    expect(wavesIn(r)).toHaveLength(1);
    expect(r.episodes).toHaveLength(1);
    const e = r.episodes[0]!;
    expect(e.counted).toBe(true);
    expect(e.why).toBe("");
    expect(e.swings).toBeGreaterThanOrEqual(2);
    expect(e.shoulderPx).toBeGreaterThan(174 * 0.9);
    expect(e.shoulderPx).toBeLessThan(174 * 1.1);
    expect(e.swingSW).toBeGreaterThan(0.5); // 24 cm is 0.63 SW
    expect(e.swingSW).toBeLessThan(0.75);
    expect(e.endTs - e.startTs).toBeGreaterThan(2000);
  });

  it("a swing too small: 'swing 0.2x of 0.28'", () => {
    const r = runScene({ durationMs: 6000, people: waver(2, 1500, 4000, (s) => ({ kind: "raised", swingM: s / 3 })), noisePx: 1.5 });
    expect(wavesIn(r)).toHaveLength(0);
    expect(r.episodes).toHaveLength(1);
    const e = r.episodes[0]!;
    expect(e.counted).toBe(false);
    expect(e.swingSW).toBeGreaterThan(0.15); // 8 cm is 0.21 SW
    expect(e.swingSW).toBeLessThan(0.28);
    expect(e.why).toMatch(/^swing 0\.[12]\d of 0\.28$/);
  });

  it("big enough in shoulder widths but under the pixel floor: 'too far: shoulders N px'", () => {
    const r = runScene({ durationMs: 6000, camera: G100, people: waver(4, 1500, 4000, (s) => ({ kind: "raised", swingM: s / 2 })), noisePx: 0.5 });
    expect(r.episodes).toHaveLength(1);
    const e = r.episodes[0]!;
    expect(e.counted).toBe(false);
    expect(e.swingSW).toBeGreaterThan(0.28);
    expect(e.neededSW).toBeCloseTo(16 / e.shoulderPx, 5);
    expect(e.why).toMatch(/^too far: shoulders 3\d px$/);
  });

  it("one swing out and back: '1 swing of 2'", () => {
    // Arm up for 2.5 s; one 30 cm excursion out and back in the middle of it.
    const bump = (t: number): number => (t > 2000 && t < 3200 ? 0.15 * (1 - Math.cos((2 * Math.PI * (t - 2000)) / 1200)) : 0);
    const r = runScene({ durationMs: 6000, people: (t) => [{ angleDeg: 10, distanceM: 2, right: t >= 1500 && t < 4000 ? { kind: "raised", swingM: bump(t) } : { kind: "down" } }], noisePx: 1.5 });
    expect(wavesIn(r)).toHaveLength(0);
    expect(r.episodes).toHaveLength(1);
    expect(r.episodes[0]!.why).toBe("1 swing of 2");
  });

  it("a brief raise: 'arm not above elbow long enough'; a blip of a frame or two is not an episode", () => {
    const raisedBetween = (from: number, to: number) => (t: number): PersonSpec[] => [{ angleDeg: 10, distanceM: 2, right: t >= from && t < to ? { kind: "raised", swingM: 0 } : { kind: "down" } }];
    const brief = runScene({ durationMs: 4000, people: raisedBetween(1500, 1900), noisePx: 1.5 });
    expect(brief.episodes).toHaveLength(1);
    expect(brief.episodes[0]!.why).toBe("arm not above elbow long enough");
    const blip = runScene({ durationMs: 4000, people: raisedBetween(1500, 1650), noisePx: 1.5 });
    expect(blip.episodes).toHaveLength(0);
  });

  it("waving with both hands: one counted, the other arm 'just counted a wave'", () => {
    const r = runScene({
      durationMs: 6000,
      people: (t) => {
        const on = t >= 1500 && t < 4500;
        return [{ angleDeg: 0, distanceM: 2, left: on ? { kind: "raised", swingM: swing(t, 1500) } : { kind: "down" }, right: on ? { kind: "raised", swingM: -swing(t, 1500) } : { kind: "down" } }];
      },
      noisePx: 1.5,
    });
    expect(wavesIn(r)).toHaveLength(1);
    expect(r.episodes).toHaveLength(2);
    expect(r.episodes.filter((e) => e.counted)).toHaveLength(1);
    expect(r.episodes.find((e) => !e.counted)!.why).toBe("just counted a wave");
  });

  it("jitterPx: a still raised hand reads the wrist's jitter against the shoulder midpoint (1.22 x the landmark jitter)", () => {
    for (const [camera, distanceM] of [[CAM, 2], [G100, 2.3]] as const) {
      for (const noisePx of [0, 2, 5]) {
        const r = runScene({ durationMs: 7000, camera, noisePx, seed: 3, people: (t) => [{ angleDeg: 0, distanceM, right: t >= 1000 && t < 6000 ? { kind: "raised", swingM: 0 } : { kind: "down" } }] });
        expect(r.episodes).toHaveLength(1);
        const j = r.episodes[0]!.jitterPx;
        // The wrist's own jitter plus the shoulder midpoint's (two shoulders averaged): sqrt(1.5).
        if (noisePx === 0) expect(j).toBe(0);
        else {
          expect(j, `${camera.hfovDeg}° ${noisePx} px`).toBeGreaterThan(noisePx * Math.sqrt(1.5) * 0.85);
          expect(j, `${camera.hfovDeg}° ${noisePx} px`).toBeLessThan(noisePx * Math.sqrt(1.5) * 1.15);
        }
      }
    }
  });

  it("jitterPx leaves out the first and last 0.3 s, so the arm going up and coming down does not count", () => {
    // Up for 3 s; the wrist sweeps 25 cm sideways in the first and last quarter second, still between.
    const off = (tau: number): number => (tau < 250 ? 0.25 * (1 - tau / 250) : tau > 2750 ? 0.25 * ((tau - 2750) / 250) : 0);
    const r = runScene({
      durationMs: 6000,
      noisePx: 1,
      people: (t) => [{ angleDeg: 0, distanceM: 2, right: t >= 1500 && t <= 4500 ? { kind: "at", elbow: [-0.3, 0.02, 0.05], wrist: [-0.3 - off(t - 1500), 0.3, 0.05] } : { kind: "down" } }],
    });
    expect(r.episodes).toHaveLength(1);
    const e = r.episodes[0]!;
    expect(e.swingSW).toBeGreaterThan(0.5); // the largest excursion still includes the sweeps
    expect(e.jitterPx).toBeLessThan(1.6); // about 1.22 for 1 px of landmark jitter
  });

  it("jitterPx is NaN for an episode too short to tell (under about 0.85 s at 12 results a second)", () => {
    const r = runScene({ durationMs: 4000, noisePx: 1.5, people: (t) => [{ angleDeg: 0, distanceM: 2, right: t >= 1500 && t < 2200 ? { kind: "raised", swingM: 0 } : { kind: "down" } }] });
    expect(r.episodes).toHaveLength(1);
    expect(r.episodes[0]!.jitterPx).toBeNaN();
  });

  it("swingsAtHalf: a near miss that went back and forth shows several, one movement 0 or 1, a counted wave at least its swings", () => {
    // The owner's near miss: G100 at 2.3 m (shoulders about 60 px), a 6 cm wave (0.15 SW).
    const near = runScene({ durationMs: 7000, camera: G100, noisePx: 1.5, people: (t) => [{ angleDeg: 0, distanceM: 2.3, right: t >= 1500 && t < 4500 ? { kind: "raised", swingM: swing(t, 1500, 1.6, 0.0285) } : { kind: "down" } }] });
    expect(near.episodes).toHaveLength(1);
    expect(near.episodes[0]!.counted).toBe(false);
    expect(near.episodes[0]!.swings).toBe(0);
    expect(near.episodes[0]!.swingsAtHalf).toBeGreaterThanOrEqual(3);
    // One movement 8 cm out and back (0.21 SW): under the threshold, over half of it.
    const bump = (t: number): number => (t > 2000 && t < 3200 ? 0.04 * (1 - Math.cos((2 * Math.PI * (t - 2000)) / 1200)) : 0);
    const one = runScene({ durationMs: 6000, noisePx: 1.5, people: (t) => [{ angleDeg: 0, distanceM: 2, right: t >= 1500 && t < 4000 ? { kind: "raised", swingM: bump(t) } : { kind: "down" } }] });
    expect(one.episodes).toHaveLength(1);
    expect(one.episodes[0]!.swings).toBe(0);
    expect(one.episodes[0]!.swingsAtHalf).toBeLessThanOrEqual(1);
    // A counted wave.
    const wave = runScene({ durationMs: 6000, people: waver(2, 1500, 4000), noisePx: 1.5 });
    expect(wave.episodes[0]!.counted).toBe(true);
    expect(wave.episodes[0]!.swingsAtHalf).toBeGreaterThanOrEqual(wave.episodes[0]!.swings);
  });

  it("the threshold in shoulder widths is a setting too: a 0.2 SW wave close to the G100 counts at 0.15, not at the default 0.28", () => {
    // About 1.1 m from the G100 (shoulders about 127 px): 7.6 cm side to side is 0.2 SW, 25 px.
    const people = (t: number): PersonSpec[] => [{ angleDeg: 0, distanceM: 1.1, right: t >= 1500 && t < 4500 ? { kind: "raised", swingM: swing(t, 1500, 1.6, 0.038) } : { kind: "down" } }];
    const byDefault = runScene({ durationMs: 6000, camera: G100, noisePx: 1.5, people });
    expect(wavesIn(byDefault)).toHaveLength(0);
    expect(byDefault.episodes[0]!.why).toMatch(/^swing 0\.2\d of 0\.28$/);
    const loose = runScene({ durationMs: 6000, camera: G100, noisePx: 1.5, people, core: { wave: { minSwingSW: 0.15 } } });
    expect(wavesIn(loose)).toHaveLength(1);
  });

  it("an arm still up when the person leaves ends its episode then", () => {
    const r = runScene({ durationMs: 8000, people: (t) => (t < 4000 ? [{ angleDeg: 0, distanceM: 2, right: { kind: "raised", swingM: 0 } }] : []), noisePx: 1.5 });
    expect(ofType(r.events, "person_left")).toHaveLength(1);
    expect(r.episodes).toHaveLength(1);
    expect(r.episodes[0]!.counted).toBe(false);
  });
});
