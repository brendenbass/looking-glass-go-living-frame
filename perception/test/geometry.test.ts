import { describe, expect, it } from "vitest";
import { angleFromNormalizedX, focalLengthPx, normalizedXFromAngle } from "../src/core/geometry";
import { runScene } from "./harness";
import { projectPerson, type Camera } from "./synth";

const DEG = 180 / Math.PI;

describe("angle sign and magnitude", () => {
  it("is zero at the image centre", () => {
    expect(angleFromNormalizedX(0.5, 70, false)).toBeCloseTo(0, 10);
  });

  it("maps the image edges to plus/minus half the field of view (unmirrored)", () => {
    // Unmirrored frame: the image's left edge is the camera's left, which is the viewer's right.
    expect(angleFromNormalizedX(0, 70, false)).toBeCloseTo(35, 6);
    expect(angleFromNormalizedX(1, 70, false)).toBeCloseTo(-35, 6);
  });

  it("gives atan geometry at known positions", () => {
    // 90 degree FOV: focal length = W/2, so x = 0.75 is atan(0.5) to the image's right.
    expect(angleFromNormalizedX(0.75, 90, false)).toBeCloseTo(-Math.atan(0.5) * DEG, 6);
    expect(angleFromNormalizedX(0.25, 90, false)).toBeCloseTo(Math.atan(0.5) * DEG, 6);
    // Not linear in x: a quarter of the way across is not a quarter of the FOV.
    expect(Math.abs(angleFromNormalizedX(0.25, 90, false))).not.toBeCloseTo(22.5, 1);
  });

  it("flips sign for a mirrored frame and adds the yaw offset", () => {
    expect(angleFromNormalizedX(0.2, 70, true)).toBeCloseTo(-angleFromNormalizedX(0.2, 70, false), 10);
    expect(angleFromNormalizedX(0.5, 70, false, 5)).toBeCloseTo(5, 10);
  });

  it("round-trips through normalizedXFromAngle", () => {
    for (const a of [-30, -12.5, 0, 7, 33]) {
      for (const mirrored of [false, true]) {
        expect(angleFromNormalizedX(normalizedXFromAngle(a, 64, mirrored, 3), 64, mirrored, 3)).toBeCloseTo(a, 8);
      }
    }
  });

  it("is positive when a viewer facing an unmirrored camera steps to their own right", () => {
    // 1 m in front, 0.5 m to the viewer's right: atan(0.5) = 26.57 degrees.
    const cam: Camera = { W: 1280, H: 720, hfovDeg: 70 };
    const spec = { angleDeg: Math.atan(0.5) * DEG, distanceM: Math.hypot(1, 0.5) };
    const { landmarks, centreX } = projectPerson(spec, cam);
    // The viewer's right is the camera's left: they appear in the left half of the frame...
    expect(centreX).toBeLessThan(0.5);
    // ...and their own right shoulder (12) is further left in the image than their left (11).
    expect(landmarks[12]!.x).toBeLessThan(landmarks[11]!.x);
    expect(angleFromNormalizedX(centreX, cam.hfovDeg, false)).toBeCloseTo(26.565, 2);
  });

  it("computes the focal length from the field of view", () => {
    expect(focalLengthPx(1280, 90)).toBeCloseTo(640, 6);
    expect(focalLengthPx(1280, 70)).toBeCloseTo(640 / Math.tan((35 * Math.PI) / 180), 6);
  });
});

describe("angle and distance through the core", () => {
  const still = (angleDeg: number, distanceM: number, extra = {}) =>
    runScene({ durationMs: 1500, people: () => [{ angleDeg, distanceM, ...extra }] }).last.people[0]!;

  it("reports the angle of a person standing still, with sign", () => {
    expect(still(20, 2).angleDeg).toBeCloseTo(20, 0);
    expect(still(-25, 2.5).angleDeg).toBeCloseTo(-25, 0);
    expect(still(0, 1.5).angleDeg).toBeCloseTo(0, 0);
  });

  it("estimates distance from apparent size within 5% on axis", () => {
    for (const d of [0.8, 1.5, 3, 5]) {
      const p = still(0, d);
      expect(p.distanceM).toBeDefined();
      expect(Math.abs(p.distanceM! - d) / d).toBeLessThan(0.05);
    }
  });

  it("corrects distance off axis for a person turned toward the camera", () => {
    for (const a of [-30, 30]) {
      const p = still(a, 2);
      expect(Math.abs(p.distanceM! - 2) / 2).toBeLessThan(0.06);
    }
  });

  it("uses the least foreshortened measure when the body is turned", () => {
    // Shoulders turned 50 degrees look 36% narrower; the torso measure keeps the estimate sane.
    const p = still(0, 2, { bodyYawDeg: 50 });
    expect(Math.abs(p.distanceM! - 2) / 2).toBeLessThan(0.1);
  });

  it("is a rough estimate: a smaller person reads as further away (documented)", () => {
    const p = still(0, 2, { scale: 0.75 });
    expect(p.distanceM!).toBeGreaterThan(2.4);
  });

  it("handles a mirrored source", () => {
    const r = runScene({
      durationMs: 1000,
      camera: { W: 1280, H: 720, hfovDeg: 70, mirrored: true },
      people: () => [{ angleDeg: 20, distanceM: 2 }],
    });
    expect(r.last.people[0]!.angleDeg).toBeCloseTo(20, 0);
  });
});
