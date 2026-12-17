import { describe, expect, it } from "vitest";
import { ofType, runScene, T0, timesOf } from "./harness";
import { makePose, Rng } from "./synth";

describe("entering, lingering, leaving", () => {
  it("produces entered -> lingering -> left for one visit", () => {
    const r = runScene({
      durationMs: 30000,
      people: (t) => (t >= 1000 && t < 21000 ? [{ angleDeg: 12, distanceM: 2.2 }] : []),
      noisePx: 1.5,
    });
    expect(r.events.map((e) => e.type)).toEqual(["person_entered", "person_lingering", "person_left"]);

    const [entered] = ofType(r.events, "person_entered");
    expect(entered!.count).toBe(1);
    expect(entered!.person.id).toBe(1);
    expect(entered!.person.angleDeg).toBeCloseTo(12, 0);
    expect(entered!.person.distanceM!).toBeGreaterThan(2);
    expect(entered!.person.distanceM!).toBeLessThan(2.4);
    expect(entered!.person.facing).toBe(true);
    // Confirmed within three frames of first appearing.
    expect(entered!.ts - T0).toBeGreaterThanOrEqual(1000);
    expect(entered!.ts - T0).toBeLessThan(1300);

    const [linger] = ofType(r.events, "person_lingering");
    expect(linger!.seconds).toBe(8);
    expect(linger!.person.id).toBe(1);

    const [left] = ofType(r.events, "person_left");
    expect(left!.personId).toBe(1);
    expect(left!.count).toBe(0);
    // Leaves after the 2 s dropout grace.
    expect(left!.ts - T0).toBeGreaterThan(22900);
    expect(left!.ts - T0).toBeLessThan(23200);
    expect(r.last.people).toHaveLength(0);
    expect(r.last.focusId).toBeUndefined();
  });

  it("publishes the person in ViewerState while present, with focus", () => {
    const r = runScene({ durationMs: 5000, people: (t) => (t >= 1000 ? [{ angleDeg: -8, distanceM: 1.5 }] : []) });
    expect(r.last.people).toHaveLength(1);
    expect(r.last.focusId).toBe(1);
    expect(r.last.people[0]!.facing).toBe(true);
    // Nothing published as a person before confirmation.
    const before = r.states.filter((s) => s.t < 1000);
    expect(before.every((s) => s.state.people.length === 0)).toBe(true);
  });

  it("repeats lingering at the long interval, once per interval", () => {
    const r = runScene({
      durationMs: 26000,
      core: { events: { lingerAfterMs: 8000, lingerRepeatMs: 6000 } },
      people: () => [{ angleDeg: 0, distanceM: 2 }],
    });
    expect(ofType(r.events, "person_lingering").map((e) => e.seconds)).toEqual([8, 14, 20]);
  });

  it("keeps counts consistent with two people arriving and leaving", () => {
    const r = runScene({
      durationMs: 20000,
      people: (t) => {
        const out = [];
        if (t >= 1000 && t < 12000) out.push({ angleDeg: 20, distanceM: 2 });
        if (t >= 3000 && t < 15000) out.push({ angleDeg: -20, distanceM: 2.5 });
        return out;
      },
    });
    const seq = r.events.filter((e) => e.type === "person_entered" || e.type === "person_left").map((e) => `${e.type}:${"count" in e ? e.count : ""}`);
    expect(seq).toEqual(["person_entered:1", "person_entered:2", "person_left:1", "person_left:0"]);
  });
});

describe("flicker does not spam enter/leave", () => {
  it("rides through detector dropouts shorter than the grace period", () => {
    const rng = new Rng(3);
    const r = runScene({
      durationMs: 30000,
      people: (t) => (t < 25000 ? [{ angleDeg: 5, distanceM: 2.5 }] : []),
      // 1.2 s blackout every 4 s, plus 30% random single-frame misses.
      dropout: (t) => t % 4000 > 2800 || rng.next() < 0.3,
      noisePx: 2,
    });
    expect(timesOf(r.events, "person_entered")).toHaveLength(1);
    expect(timesOf(r.events, "person_left")).toHaveLength(1);
    expect(ofType(r.events, "person_left")[0]!.personId).toBe(1);
  });

  it("never announces a ghost that flickers on and off in one place", () => {
    let frame = 0;
    const r = runScene({
      durationMs: 30000,
      people: () => [],
      // A poster-like false detection on every other frame.
      ghosts: () => (++frame % 2 === 0 ? [makePose({ angleDeg: -30, distanceM: 3 })] : []),
    });
    expect(r.events).toHaveLength(0);
    expect(r.states.every((s) => s.state.people.length === 0)).toBe(true);
  });

  it("never announces one-frame ghosts at random places", () => {
    const rng = new Rng(11);
    const r = runScene({
      durationMs: 30000,
      people: () => [],
      ghosts: () => (rng.next() < 0.1 ? [makePose({ angleDeg: rng.next() * 60 - 30, distanceM: 1 + rng.next() * 4 })] : []),
    });
    expect(r.events).toHaveLength(0);
  });

  it("is not confused by one-frame ghosts next to a real person", () => {
    const rng = new Rng(5);
    const r = runScene({
      durationMs: 20000,
      people: (t) => (t < 15000 ? [{ angleDeg: 0, distanceM: 2 }] : []),
      ghosts: () => (rng.next() < 0.15 ? [makePose({ angleDeg: rng.next() * 60 - 30, distanceM: 1 + rng.next() * 4 })] : []),
      noisePx: 1.5,
    });
    expect(r.events.filter((e) => e.type !== "person_lingering").map((e) => e.type)).toEqual(["person_entered", "person_left"]);
  });

  it("treats a dropout longer than the grace period as leave + a new visit", () => {
    const r = runScene({
      durationMs: 12000,
      people: (t) => (t < 3000 || t >= 6000 ? [{ angleDeg: 0, distanceM: 2 }] : []),
    });
    expect(r.events.map((e) => e.type)).toEqual(["person_entered", "person_left", "person_entered"]);
    expect(ofType(r.events, "person_entered").map((e) => e.person.id)).toEqual([1, 2]);
  });
});

describe("tracking identities", () => {
  it("keeps the id through a brief dropout while the person moves", () => {
    const r = runScene({
      durationMs: 8000,
      people: (t) => [{ angleDeg: 20 - (t / 8000) * 30, distanceM: 2 }],
      dropout: (t) => t > 3000 && t < 4200,
      noisePx: 1.5,
    });
    expect(r.events.map((e) => e.type)).toEqual(["person_entered"]);
    expect(r.last.people.map((p) => p.id)).toEqual([1]);
  });

  for (const [label, dA, dB, seconds] of [
    ["at the same depth, walking", 2, 2, 4],
    ["at the same depth, briskly", 2, 2, 2],
    ["at different depths", 1.6, 3, 4],
  ] as const) {
    it(`keeps identities when two people cross ${label}, with occlusion`, () => {
      const dur = seconds * 1000;
      const angleA = (t: number) => 25 - (Math.min(Math.max(t - 1000, 0), dur) / dur) * 50;
      const r = runScene({
        durationMs: dur + 3000,
        people: (t) => [
          { angleDeg: angleA(t), distanceM: dA },
          { angleDeg: -angleA(t), distanceM: dB },
        ],
        // The further (or second) person is hidden while they overlap.
        dropout: (t, i) => i === 1 && Math.abs(angleA(t)) < 6,
        noisePx: 1.5,
      });
      const startState = r.states.find((s) => s.t > 800 && s.state.people.length === 2)!.state;
      const idA = startState.people.find((p) => p.angleDeg > 0)!.id; // A starts on the positive side
      expect(r.events.filter((e) => e.type !== "person_lingering").map((e) => e.type)).toEqual(["person_entered", "person_entered"]);
      const endA = r.last.people.find((p) => p.id === idA)!;
      expect(endA.angleDeg).toBeLessThan(-20); // A ended on the negative side, same id
      expect(r.last.people).toHaveLength(2);
    });
  }
});

describe("approaching", () => {
  it("fires once when someone walks toward the display", () => {
    const r = runScene({
      durationMs: 14000,
      people: (t) => {
        const walk = Math.min(Math.max(t - 2000, 0) / 1000, 4.4); // 0.8 m/s for 4.4 s
        return [{ angleDeg: 5, distanceM: 4.5 - 0.8 * walk }];
      },
      noisePx: 1.5,
    });
    const app = ofType(r.events, "person_approaching");
    expect(app).toHaveLength(1);
    expect(app[0]!.ts - T0).toBeGreaterThan(2500);
    expect(app[0]!.ts - T0).toBeLessThan(4000);
    expect(app[0]!.person.approachSpeedMps!).toBeGreaterThan(0.5);
    expect(app[0]!.person.approachSpeedMps!).toBeLessThan(1.1);
    // And the continuous state reports a positive approach speed while walking.
    const mid = r.states.find((s) => s.t > 4000)!.state.people[0]!;
    expect(mid.approachSpeedMps!).toBeGreaterThan(0.5);
  });

  it("does not fire for someone standing still, walking past, or walking away", () => {
    const still = runScene({ durationMs: 20000, people: () => [{ angleDeg: 0, distanceM: 3 }], noisePx: 3, seed: 5 });
    expect(ofType(still.events, "person_approaching")).toHaveLength(0);
    const past = runScene({ durationMs: 10000, people: (t) => [{ angleDeg: 30 - t / 160, distanceM: 2.5 }], noisePx: 2 });
    expect(ofType(past.events, "person_approaching")).toHaveLength(0);
    const away = runScene({ durationMs: 5000, people: (t) => [{ angleDeg: 0, distanceM: 1 + Math.max(0, t - 1000) / 1000 }], noisePx: 2 });
    expect(ofType(away.events, "person_approaching")).toHaveLength(0);
    expect(away.last.people[0]!.approachSpeedMps!).toBeLessThan(-0.5);
  });

  it("re-arms after the person stops, then fires again on a second approach", () => {
    const r = runScene({
      durationMs: 30000,
      people: (t) => {
        // In at 0.8 m/s, stop, back out, stop, in again.
        const seg = (a: number, b: number) => Math.min(Math.max(t - a, 0), b - a) / 1000;
        const d = 4.5 - 0.8 * seg(2000, 6000) + 0.8 * seg(10000, 14000) - 0.8 * seg(18000, 22000);
        return [{ angleDeg: 0, distanceM: d }];
      },
      noisePx: 1.5,
    });
    expect(ofType(r.events, "person_approaching")).toHaveLength(2);
  });
});

describe("watchdog", () => {
  it("declares the scene empty when results stop, and starts fresh when they resume", () => {
    const r = runScene({
      durationMs: 14000,
      // Pipeline stalls between 5 s and 10 s (no results at all).
      people: (t) => (t >= 5000 && t < 10000 ? null : [{ angleDeg: 0, distanceM: 2 }]),
    });
    const types = r.events.map((e) => `${e.type}@${Math.round((e.ts - T0) / 100) / 10}`);
    expect(types[0]).toMatch(/^person_entered@/);
    const left = ofType(r.events, "person_left")[0]!;
    expect(left.count).toBe(0);
    expect(left.ts - T0).toBeGreaterThan(5000 + 2000 - 100);
    expect(left.ts - T0).toBeLessThan(5000 + 2000 + 300);
    // The published state is emptied at the same moment, not latched.
    const flushed = r.states.filter((s) => s.t > 5000 && s.t < 10000);
    expect(flushed).toHaveLength(1);
    expect(flushed[0]!.t).toBeCloseTo(left.ts - T0, 0);
    expect(flushed[0]!.state.people).toHaveLength(0);
    expect(flushed[0]!.state.focusId).toBeUndefined();
    // Resumes as a new visit with a new id.
    const entered = ofType(r.events, "person_entered");
    expect(entered.map((e) => e.person.id)).toEqual([1, 2]);
    expect(r.core.stallCount).toBe(1);
  });

  it("does nothing before the first result arrives", () => {
    const r = runScene({ durationMs: 5000, people: () => null });
    expect(r.events).toHaveLength(0);
    expect(r.core.stallCount).toBe(0);
  });
});
