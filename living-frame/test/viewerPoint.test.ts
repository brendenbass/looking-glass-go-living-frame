import { describe, expect, it } from "vitest";
import { DEFAULT_VIEWER_POINT_OPTIONS, focusedPerson, viewerWorldPoint, type Point3 } from "../src/viewer/viewerPoint";

const opts = DEFAULT_VIEWER_POINT_OPTIONS;
const at = (angleDeg: number, elevationDeg?: number, distanceM?: number): Point3 =>
  viewerWorldPoint({ angleDeg, elevationDeg, distanceM }, opts, { x: 0, y: 0, z: 0 });

describe("viewerWorldPoint", () => {
  it("puts a person straight ahead on the display's centre line, in front of the glass", () => {
    const p = at(0, 0, 2);
    expect(p.x).toBeCloseTo(0, 6);
    expect(p.y).toBeCloseTo(opts.centre.y, 6);
    expect(p.z).toBeCloseTo(200, 6); // cm
  });

  it("maps positive angleDeg (the person's own right while facing the display) to +x, the scene's right", () => {
    // Contract: positive when the person stands to their own right of centre while facing the display.
    // Facing the display = facing -z; the right hand of anyone facing -z points to +x.
    const right = at(30, 0, 1);
    const left = at(-30, 0, 1);
    expect(right.x).toBeGreaterThan(0);
    expect(left.x).toBeLessThan(0);
    expect(right.x).toBeCloseTo(100 * Math.sin(Math.PI / 6), 6);
    expect(right.z).toBeCloseTo(100 * Math.cos(Math.PI / 6), 6);
    expect(left.x).toBeCloseTo(-right.x, 6);
  });

  it("maps positive elevationDeg to above the display centre", () => {
    const up = at(0, 20, 1.5);
    const down = at(0, -10, 1.5);
    expect(up.y - opts.centre.y).toBeCloseTo(150 * Math.sin((20 * Math.PI) / 180), 6);
    expect(down.y).toBeLessThan(opts.centre.y);
    // Range is along the line of sight: horizontal distance shrinks with elevation.
    expect(up.z).toBeCloseTo(150 * Math.cos((20 * Math.PI) / 180), 6);
  });

  it("uses the default distance when it is unknown and clamps silly values", () => {
    expect(at(0).z).toBeCloseTo(opts.defaultDistanceM * 100, 6);
    expect(at(0, 0, 0.01).z).toBeCloseTo(opts.minDistanceM * 100, 6);
    expect(at(0, 0, 50).z).toBeCloseTo(opts.maxDistanceM * 100, 6);
    expect(at(170, 0, 1).x).toBeCloseTo(100 * Math.sin((opts.maxAngleDeg * Math.PI) / 180), 6);
    expect(at(Number.NaN, 0, 1).x).toBeCloseTo(0, 6);
  });

  it("is relative to the configured display centre", () => {
    const p = viewerWorldPoint({ angleDeg: 0, elevationDeg: 0, distanceM: 1 }, { ...opts, centre: { x: 1, y: 2, z: 3 } }, { x: 0, y: 0, z: 0 });
    expect(p).toEqual({ x: 1, y: 2, z: 103 });
  });
});

describe("focusedPerson", () => {
  const a = { id: 1, angleDeg: -10, facing: false };
  const b = { id: 2, angleDeg: 10, facing: true };
  it("follows focusId, then a facing person, then the first", () => {
    expect(focusedPerson({ ts: 0, people: [a, b], focusId: 1 })).toBe(a);
    expect(focusedPerson({ ts: 0, people: [a, b] })).toBe(b);
    expect(focusedPerson({ ts: 0, people: [a] })).toBe(a);
    expect(focusedPerson({ ts: 0, people: [a, b], focusId: 99 })).toBe(b);
    expect(focusedPerson({ ts: 0, people: [] })).toBeUndefined();
  });
});
