import { describe, expect, it } from "vitest";
import { DEFAULT_CORE_CONFIG } from "../src/core/config";
import { FocusSelector, focusScore } from "../src/core/focus";
import { runScene, type SceneResult } from "./harness";
import type { PersonSpec } from "./synth";

/** Focus id over time, with each person's id found by which side of the frame they are on. */
function focusTimeline(r: SceneResult) {
  return r.states.filter((s) => s.state.people.length > 0).map((s) => ({ t: s.t, focus: s.state.focusId, people: s.state.people }));
}

function idOnSide(r: SceneResult, sign: 1 | -1): number {
  const s = r.states.find((x) => x.state.people.length === 2)!.state;
  return s.people.find((p) => Math.sign(p.angleDeg) === sign)!.id;
}

describe("focus selection", () => {
  it("prefers the nearest person who is facing the display", () => {
    const r = runScene({
      durationMs: 4000,
      people: () => [
        { angleDeg: 20, distanceM: 1.2, headYawDeg: 70 }, // close but looking away
        { angleDeg: -20, distanceM: 2.5 }, // further, facing
      ],
    });
    const faceAway = r.last.people.find((p) => p.angleDeg > 0)!;
    const facing = r.last.people.find((p) => p.angleDeg < 0)!;
    expect(faceAway.facing).toBe(false);
    expect(facing.facing).toBe(true);
    expect(r.last.focusId).toBe(facing.id);
  });

  it("among people facing, prefers the nearest", () => {
    const r = runScene({ durationMs: 3000, people: () => [{ angleDeg: 15, distanceM: 3 }, { angleDeg: -15, distanceM: 1.5 }] });
    expect(r.last.focusId).toBe(idOnSide(r, -1));
  });

  it("stays sticky when another person is briefly better, then moves when it lasts", () => {
    // A (positive side) stands at 1.6 m. B (negative side) at 2.4 m steps in to 0.9 m for
    // about a second (not long enough), goes back, then steps in again and stays. Steps are
    // walked at 1.25 m/s; the lens is 25 cm above shoulder height so close faces stay in frame.
    const ramp = (t: number, t0: number) => Math.min(Math.max((t - t0) / 1200, 0), 1);
    const bDistance = (t: number) => 2.4 - 1.5 * (ramp(t, 3500) - ramp(t, 5000) + ramp(t, 8000));
    const r = runScene({
      durationMs: 14000,
      people: (t): PersonSpec[] => [
        { angleDeg: 20, distanceM: 1.6, heightM: -0.25 },
        { angleDeg: -20, distanceM: bDistance(t), heightM: -0.25 },
      ],
      noisePx: 1.5,
    });
    const a = idOnSide(r, 1);
    const b = idOnSide(r, -1);
    const tl = focusTimeline(r);
    const at = (t0: number, t1: number) => new Set(tl.filter((x) => x.t >= t0 && x.t < t1).map((x) => x.focus));
    expect(at(1000, 8000)).toEqual(new Set([a])); // never flipped during the brief step-in
    expect(at(11500, 14000)).toEqual(new Set([b])); // moved after a sustained advantage
    expect(r.events.filter((e) => e.type === "person_entered")).toHaveLength(2); // nobody re-identified
    // Moved once, not back and forth.
    let switches = 0;
    for (let i = 1; i < tl.length; i++) if (tl[i]!.focus !== tl[i - 1]!.focus && tl[i - 1]!.focus !== undefined) switches++;
    expect(switches).toBe(1);
  });

  it("does not flip between two similar people with noisy estimates", () => {
    const r = runScene({
      durationMs: 20000,
      people: () => [{ angleDeg: 15, distanceM: 2 }, { angleDeg: -15, distanceM: 2.05 }],
      noisePx: 3,
      seed: 9,
    });
    const ids = new Set(focusTimeline(r).filter((x) => x.people.length === 2).map((x) => x.focus));
    expect(ids.size).toBe(1);
  });

  it("moves at once when the focused person leaves", () => {
    const r = runScene({
      durationMs: 8000,
      people: (t) => (t < 3000 ? [{ angleDeg: 10, distanceM: 1.2 }, { angleDeg: -25, distanceM: 3 }] : [{ angleDeg: -25, distanceM: 3 }]),
    });
    const b = idOnSide(r, -1);
    const left = r.events.find((e) => e.type === "person_left")!;
    const after = r.states.find((s) => s.t >= left.ts - r.states[0]!.state.ts + r.states[0]!.t)!;
    expect(after.state.focusId).toBe(b);
    expect(r.last.focusId).toBe(b);
  });

  it("moves to whoever waves", () => {
    const r = runScene({
      durationMs: 7000,
      people: (t) => [
        { angleDeg: 15, distanceM: 1.2 },
        {
          angleDeg: -20,
          distanceM: 3,
          right: t >= 2000 && t < 4500 ? { kind: "raised", swingM: 0.12 * Math.sin((2 * Math.PI * 1.6 * (t - 2000)) / 1000) } : { kind: "down" },
        },
      ],
      noisePx: 1.5,
    });
    const b = idOnSide(r, -1);
    const wave = r.events.find((e) => e.type === "gesture")!;
    expect(wave.type === "gesture" && wave.person.id).toBe(b);
    const tl = focusTimeline(r);
    expect(tl.filter((x) => x.t < 2000).every((x) => x.focus !== b)).toBe(true);
    expect(tl.find((x) => x.t > wave.ts - r.states[0]!.state.ts + r.states[0]!.t)!.focus).toBe(b);
  });
});

describe("FocusSelector unit", () => {
  const cfg = DEFAULT_CORE_CONFIG.focus;

  it("scores facing above proximity", () => {
    expect(focusScore(true, 4, false, cfg)).toBeGreaterThan(focusScore(false, 0.6, false, cfg));
  });

  it("needs the margin for the whole hold time", () => {
    const f = new FocusSelector(cfg);
    const ids = [1, 2];
    expect(f.update(0, ids, [2.5, 2.0], 2)).toBe(1);
    // Challenger ahead by more than the margin, but drops back before the hold time.
    expect(f.update(100, ids, [2.5, 3.0], 2)).toBe(1);
    expect(f.update(1400, ids, [2.5, 3.0], 2)).toBe(1);
    expect(f.update(1500, ids, [2.5, 2.6], 2)).toBe(1);
    // Ahead again: the clock restarts.
    expect(f.update(1600, ids, [2.5, 3.0], 2)).toBe(1);
    expect(f.update(3000, ids, [2.5, 3.0], 2)).toBe(1);
    expect(f.update(3100, ids, [2.5, 3.0], 2)).toBe(2);
  });
});
