// The lively village's skiers (src/scene/skierRound.ts; PLAN-village.md, section 2): one person all
// the way round, nobody popping in or out; the chair and the skier arrive together.
import { describe, expect, it } from "vitest";
import type { V3 } from "../src/scene/globeLayout";
import { LIFT_TOP, MOTION, makeSlope, mountainVillage } from "../src/scene/mountainLayout";
import { LIFT_LIVELY, ROUND, makeLivelyLift, SEAT, SKIER, chairFacing, chairHeading, chairMotion, makeSkierRound, seatHip, skierAt, stationPads, type SkierPose } from "../src/scene/skierRound";

const slope = makeSlope("near");
mountainVillage(slope);
stationPads(slope);
const lift = makeLivelyLift(slope);
const R = makeSkierRound(slope, lift, 16);
const FPS = 30;
const N = Math.round(R.periodS * FPS);
const poses: SkierPose[] = Array.from({ length: N + 1 }, (_, k) => skierAt(R, (k / N) % 1));
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dist = (a: V3, b: V3) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const joints = (p: SkierPose): V3[] => [p.hip, ...p.hips, ...p.knees, ...p.ankles, ...p.shoulders, ...p.elbows, ...p.hands];

describe("the round", () => {
  it("is one round of 32 s (two loops), each skier riding its own chair", () => {
    expect(R.periodS).toBe(16 / MOTION.roundsPerLoop);
    expect(MOTION.skiers).toBe(MOTION.chairs);
    expect(R.moveS + ROUND.wait).toBeCloseTo(R.offS, 9);
  });

  it("passes every station in order: ride, stand-up, slide-off, slope, run-out, queue, sit-down", () => {
    const seen: string[] = [];
    for (const p of poses) if (seen[seen.length - 1] !== p.station) seen.push(p.station);
    expect(seen.slice(0, 8)).toEqual(["ride", "stand-up", "slide-off", "slope", "run-out", "queue", "sit-down", "ride"]);
  });

  it("closes: the last moment of the round leads into its first as any frame into the next", () => {
    let worst = 0, jerk = 0;
    for (let k = 1; k <= N; k++) {
      const a = joints(poses[k - 1]!), b = joints(poses[k]!), c = joints(poses[(k + 1) % N]!);
      a.forEach((q, j) => {
        worst = Math.max(worst, dist(q, b[j]!));
        // how much its step changes from one frame to the next: a pop shows here
        jerk = Math.max(jerk, Math.hypot(...[0, 1, 2].map((i) => c[j]![i]! - 2 * b[j]![i]! + q[i]!)));
      });
    }
    // no joint moves more than 0.08 cm in a frame (4 pixels of a view), nor changes its pace abruptly
    expect(worst).toBeLessThan(0.08);
    expect(jerk).toBeLessThan(0.03);
    expect(dist(poses[0]!.hip, poses[N]!.hip)).toBeLessThan(1e-9);
  });

  it("the skier sits into its chair exactly as the chair reaches it, and leaves it at the top", () => {
    const p0 = skierAt(R, 0);
    expect(dist(p0.hip, seatHip(lift.loop.at(0).p, chairHeading(lift, 0)))).toBeLessThan(1e-9);
    expect(p0.seated).toBe(1);
    // while riding, the hip is on its chair's seat (with the chair's dip and swing)
    for (let k = 10; k < (R.uOff * N) - ROUND.standUp * FPS; k += 7) {
      const u = k / N, m = chairMotion(lift, R.periodS, u);
      expect(dist(poses[k]!.hip, seatHip(lift.loop.at(u).p, chairFacing(lift, R.periodS, u), m.pitch, m.dip))).toBeLessThan(1e-9);
    }
  });

  it("never puts a ski into the snow, and stands on it off the chair", () => {
    let worst = 0;
    poses.forEach((p, k) => {
      for (const a of p.ankles) {
        const snow = slope.height(a[0], a[2]);
        const bottom = a[1] - SKIER.ankle;
        worst = Math.max(worst, snow - bottom);
        if (p.station === "slope" || p.station === "run-out" || p.station === "queue") expect(Math.abs(bottom - snow), `frame ${k}`).toBeLessThan(0.03);
      }
    });
    expect(worst).toBeLessThan(0.012);
  });

  it("bends its knees forward, never backward, whenever it stands", () => {
    for (const p of poses) {
      if (p.seated > 0) continue;
      for (const j of [0, 1]) {
        const mid: V3 = [(p.hips[j]![0] + p.ankles[j]![0]) / 2, (p.hips[j]![1] + p.ankles[j]![1]) / 2, (p.hips[j]![2] + p.ankles[j]![2]) / 2];
        const out = sub(p.knees[j]!, mid);
        expect(out[0] * p.face[0] + out[2] * p.face[2]).toBeGreaterThanOrEqual(-1e-6);
      }
    }
  });

  it("the seat is never through the skier's legs: getting on and off it is behind the calves", () => {
    for (let k = 0; k <= N; k++) {
      const u = (k / N) % 1, p = poses[k]!;
      // its chair's seat (the same phase): a box below the grip, from its back to its front edge
      const g = lift.loop.at(u).p, h = chairFacing(lift, R.periodS, u), m = chairMotion(lift, R.periodS, u);
      const top = g[1] - LIFT_LIVELY.hang + m.dip;
      for (const j of [0, 1]) {
        for (let f = 0; f <= 1; f += 0.25) {
          const q: V3 = [p.knees[j]![0] + (p.ankles[j]![0] - p.knees[j]![0]) * f, p.knees[j]![1] + (p.ankles[j]![1] - p.knees[j]![1]) * f, p.knees[j]![2] + (p.ankles[j]![2] - p.knees[j]![2]) * f];
          const along = (q[0] - g[0]) * h[0] + (q[2] - g[2]) * h[2];
          const inSeat = q[1] < top - 0.005 && q[1] > top - 0.045 && along > -0.06 && along < SEAT.front - 0.005 && Math.abs((q[0] - g[0]) * h[2] - (q[2] - g[2]) * h[0]) < 0.23;
          expect(inSeat, `frame ${k}, ${p.station}, the ${j ? "right" : "left"} shin`).toBe(false);
        }
      }
    }
  });

  it("rides above the snow, and its lift comes down to the pads at the stations", () => {
    const zb = slope.zAt(0.1), zt = slope.zAt(LIFT_TOP.near);
    expect(lift.bottom[1] - slope.height(lift.bottom[0], zb)).toBeCloseTo(LIFT_LIVELY.cableAbove, 6);
    expect(lift.top[1] - slope.height(lift.top[0], zt)).toBeCloseTo(LIFT_LIVELY.topCableAbove, 6);
    for (let k = 0; k <= 200; k++) {
      const { p } = lift.loop.at(k / 200);
      // the empty seat's underside stays over the snow all round
      expect(p[1] - LIFT_LIVELY.hang - 0.06, `at ${k}`).toBeGreaterThan(slope.height(p[0], p[2]));
    }
  });

  it("is calm: under 1 cm/s down the piste, and the chair at under 0.4", () => {
    let fastest = 0;
    for (let t = 0; t < R.moveS; t += 0.1) fastest = Math.max(fastest, (R.sAt(t + 0.1) - R.sAt(t)) / 0.1);
    expect(fastest).toBeLessThan(1);
    expect(R.chairSpeed).toBeLessThan(0.4);
  });
});
