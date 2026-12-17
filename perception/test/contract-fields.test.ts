/** Fields added in contract v2 (kept in v3 and v4): elevationDeg, coasting, visitSeconds, and the stall hook ordering. */

import { describe, expect, it } from "vitest";
import { PROTOCOL_VERSION } from "../src/protocol";
import { PerceptionCore } from "../src/core/engine";
import { elevationFromNormalized, verticalFovDeg } from "../src/core/geometry";
import { ofType, runScene, T0 } from "./harness";
import { CAM, makePose } from "./synth";

const DEG = 180 / Math.PI;

describe("contract", () => {
  // Version 4 added the walking cat's actions; the events perception produces are as in version 3.
  it("is version 4", () => {
    expect(PROTOCOL_VERSION).toBe(4);
  });
});

describe("elevationDeg", () => {
  it("derives the vertical field of view from the horizontal one and the aspect ratio", () => {
    expect(verticalFovDeg(70, 1280, 720)).toBeCloseTo(2 * Math.atan(Math.tan((35 * Math.PI) / 180) * (720 / 1280)) * DEG, 6);
    expect(verticalFovDeg(90, 1000, 1000)).toBeCloseTo(90, 6);
    expect(verticalFovDeg(70, 640, 480)).toBeGreaterThan(verticalFovDeg(70, 1280, 720)); // 4:3 is taller
  });

  it("is zero on the centre line, plus/minus half the vertical FOV at the top/bottom edges", () => {
    const v = verticalFovDeg(70, 1280, 720);
    expect(elevationFromNormalized(0.5, 0.5, 1280, 720, 70)).toBeCloseTo(0, 10);
    expect(elevationFromNormalized(0.5, 0, 1280, 720, 70)).toBeCloseTo(v / 2, 6); // top = above
    expect(elevationFromNormalized(0.5, 1, 1280, 720, 70)).toBeCloseTo(-v / 2, 6);
  });

  it("matches atan geometry at known points, including off to the side", () => {
    // 90 degree horizontal FOV on 1280x720: f = 640 px. y = 0.25 is 180 px above centre.
    expect(elevationFromNormalized(0.5, 0.25, 1280, 720, 90)).toBeCloseTo(Math.atan(180 / 640) * DEG, 6);
    // 320 px to the side: the elevation is measured along the direction to the point.
    expect(elevationFromNormalized(0.75, 0.25, 1280, 720, 90)).toBeCloseTo(Math.atan(180 / Math.hypot(320, 640)) * DEG, 6);
  });

  it("adds the camera's tilt", () => {
    expect(elevationFromNormalized(0.5, 0.5, 1280, 720, 70, 10)).toBeCloseTo(10, 10);
    expect(elevationFromNormalized(0.5, 0.25, 1280, 720, 70, -5)).toBeCloseTo(elevationFromNormalized(0.5, 0.25, 1280, 720, 70) - 5, 10);
  });

  it("reports the head's elevation through the core", () => {
    // Nose is 0.25 m above shoulder height and 0.1 m nearer the camera than the shoulders.
    const at = (heightM: number, angleDeg: number, distanceM: number, pitch = 0) =>
      runScene({ durationMs: 1500, people: () => [{ angleDeg, distanceM, heightM }], core: { camera: { horizontalFovDeg: 70, pitchOffsetDeg: pitch } } }).last
        .people[0]!.elevationDeg!;
    expect(at(-0.25, 0, 2)).toBeCloseTo(0, 0); // head level with the lens
    expect(at(0.25, 0, 2)).toBeCloseTo(Math.atan(0.5 / 1.9) * DEG, 0); // head above
    expect(at(-0.75, 0, 2.5)).toBeCloseTo(Math.atan(-0.5 / 2.4) * DEG, 0); // head below (seated, child)
    expect(at(0.25, 25, 2)).toBeCloseTo(Math.atan(0.5 / 1.9) * DEG, 0); // same off to the side
    expect(at(-0.25, 0, 2, 8)).toBeCloseTo(8, 0); // camera tilted up 8 degrees
  });
});

describe("coasting", () => {
  it("is true only while a person is held without a current detection", () => {
    const r = runScene({
      durationMs: 6000,
      people: () => [{ angleDeg: 5, distanceM: 2 }],
      dropout: (t) => t >= 2500 && t < 3500,
    });
    const during = r.states.filter((s) => s.t > 2550 && s.t < 3450).map((s) => s.state.people[0]!);
    expect(during.length).toBeGreaterThan(5);
    expect(during.every((p) => p.coasting === true)).toBe(true);
    // Held where they were last seen.
    expect(during.every((p) => Math.abs(p.angleDeg - 5) < 0.5)).toBe(true);
    const seen = r.states.filter((s) => (s.t > 1000 && s.t < 2450) || s.t > 3550).map((s) => s.state.people[0]!);
    expect(seen.every((p) => p.coasting === undefined)).toBe(true); // omitted, not false
    expect(r.events.map((e) => e.type)).toEqual(["person_entered"]);
  });

  it("is carried on events raised while coasting", () => {
    const r = runScene({
      durationMs: 9500,
      people: () => [{ angleDeg: 0, distanceM: 2 }],
      dropout: (t) => t >= 7800 && t < 9000, // lingering fires at ~8.2 s, mid-dropout
    });
    const linger = ofType(r.events, "person_lingering")[0]!;
    expect(linger.person.coasting).toBe(true);
    expect(ofType(r.events, "person_entered")[0]!.person.coasting).toBeUndefined();
  });
});

describe("visitSeconds", () => {
  it("is the time from arrival to the last detection (the leave grace is not counted)", () => {
    const r = runScene({ durationMs: 26000, people: (t) => (t >= 1000 && t < 21000 ? [{ angleDeg: 0, distanceM: 2 }] : []) });
    const entered = ofType(r.events, "person_entered")[0]!;
    const left = ofType(r.events, "person_left")[0]!;
    // Arrival confirmed at ~1.17 s, last seen at ~20.92 s.
    expect(left.visitSeconds).toBeCloseTo((T0 + 20917 - entered.ts) / 1000, 0);
    expect(left.visitSeconds!).toBeLessThan((left.ts - entered.ts) / 1000 - 1.5);
  });

  it("is present on departures declared by the watchdog", () => {
    const r = runScene({ durationMs: 9000, people: (t) => (t < 5000 ? [{ angleDeg: 0, distanceM: 2 }] : null) });
    const left = ofType(r.events, "person_left")[0]!;
    expect(left.visitSeconds).toBeGreaterThan(4.5);
    expect(left.visitSeconds).toBeLessThan(5);
  });
});

describe("stall hook", () => {
  it("fires before the watchdog's person_left events", () => {
    const log: string[] = [];
    const core = new PerceptionCore(
      { camera: { horizontalFovDeg: CAM.hfovDeg } },
      { onEvent: (e) => log.push(e.type), onStall: () => log.push("STALL") },
    );
    for (let i = 0; i < 24; i++) {
      const ts = T0 + (i * 1000) / 12;
      core.ingestPose({ ts, imageWidth: CAM.W, imageHeight: CAM.H, poses: [makePose({ angleDeg: 10, distanceM: 2 }), makePose({ angleDeg: -10, distanceM: 2.5 })] });
    }
    core.tick(T0 + 2000 + 1000);
    core.tick(T0 + 2000 + 5000); // only once
    expect(log).toEqual(["person_entered", "person_entered", "STALL", "person_left", "person_left"]);
  });

  it("does not fire for people simply leaving, or on stop/reset", () => {
    let stalls = 0;
    const core = new PerceptionCore({ camera: { horizontalFovDeg: CAM.hfovDeg } }, { onStall: () => stalls++ });
    for (let i = 0; i < 60; i++) {
      const ts = T0 + (i * 1000) / 12;
      core.ingestPose({ ts, imageWidth: CAM.W, imageHeight: CAM.H, poses: i < 12 ? [makePose({ angleDeg: 0, distanceM: 2 })] : [] });
      core.tick(ts);
    }
    expect(core.count).toBe(0);
    core.reset(T0 + 6000);
    expect(stalls).toBe(0);
  });
});
