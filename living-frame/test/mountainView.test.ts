// The mountain as a view of three clips (PLAN-show-structure.md): arriving from the empty shelf,
// staying (the loop), leaving back to it; the settings for it; the skiers' lean; the mid station.
import { describe, expect, it } from "vitest";
import { applyUrlOverrides, defaultConfig } from "../src/config";
import { GROW, itemRise, loopPhase, viewAt } from "../src/scene/globeLayout";
import { JACKETS, LIFT_TOP, MOTION, PROFILES, SEATS, leanAt, makeLift, makeSlope, riderChair, skierAt, skierRoute } from "../src/scene/mountainLayout";

const A = 8, T = 16, L = 7, FPS = 30;
const frame = (k: number) => viewAt((k * 1000) / FPS / 1000, A, T, L);

describe("the view's settings", () => {
  const parse = (q: string) => {
    const cfg = defaultConfig();
    return { cfg, warnings: applyUrlOverrides(cfg, q) };
  };
  it("arriving, leaving and the skiers are read for the mountain", () => {
    const a = parse("?offline=1&scene=globe&framing=mountain&slope=near&globeArriveS=8&globeLeaveS=7.5&skiers=0");
    expect(a.warnings).toEqual([]);
    expect(a.cfg.globe).toMatchObject({ arriveS: 8, leaveS: 7.5, skiers: false });
  });
  it("are refused elsewhere, or out of range", () => {
    expect(parse("?offline=1&scene=globe&framing=shelf&globeArriveS=8").warnings).toEqual(["ignored globeArriveS=8 (needs framing=mountain)"]);
    expect(parse("?offline=1&scene=globe&framing=shelf&skiers=0").warnings).toEqual(["ignored skiers=0 (needs framing=mountain)"]);
    for (const bad of ["globeArriveS=31", "globeLeaveS=-1", "globeArriveS=2.25", "skiers=no"]) expect(parse(`?offline=1&scene=globe&framing=mountain&${bad}`).warnings, bad).toHaveLength(1);
  });
});

describe("arriving, staying, leaving", () => {
  const n = (A + T + L) * FPS;

  it("begins and ends on the empty shelf, still for a few frames", () => {
    for (const k of [0, 1, 2, 3]) expect(frame(k).shown, `frame ${k}`).toBe(false);
    for (const k of [n - 1, n - 2, n - 10, n - 20]) expect(frame(k).shown, `frame ${k}`).toBe(false);
  });

  it("arrives in order: the snow first, then the drift, the houses and trees, the lift, the lights last", () => {
    const at = (u: number) => viewAt(u * A, A, T, L);
    expect(at(0.1).snowIn).toBeGreaterThan(0);
    expect(at(0.1).grow).toBeLessThan(0.1);
    // the order of the stages as grow rises
    expect(GROW.snow[1]).toBeLessThanOrEqual(GROW.itemStart + GROW.itemSpan);
    expect(itemRise(0, 0.5)).toBeGreaterThan(itemRise(1, 0.5));
    expect(GROW.itemStart + GROW.itemSpread + GROW.itemSpan).toBeLessThanOrEqual(GROW.lights[1]);
    expect(GROW.lights[0]).toBeGreaterThan(GROW.itemStart + GROW.itemSpread);
    // everything is in a moment before the staying loop begins
    expect(at(0.95).grow).toBe(1);
    expect(at(0.95).snowIn).toBe(1);
  });

  it("joins exactly: the arriving's end runs into the staying loop, and the leaving begins where a repeat would", () => {
    const fA = A * FPS, fT = T * FPS;
    expect(frame(fA - 1)).toMatchObject({ grow: 1, snowIn: 1, shown: true });
    expect(frame(fA)).toMatchObject({ grow: 1, snowIn: 1, shown: true, part: "staying" });
    // the frame after the loop is the loop's first frame: the same loop phase, everything in
    const after = frame(fA + fT), first = frame(fA);
    expect(after.part).toBe("leaving");
    expect(after.grow).toBe(first.grow);
    expect(after.snowIn).toBe(first.snowIn);
    expect(loopPhase(after.loopT, T)).toBe(loopPhase(first.loopT, T));
    expect(loopPhase(first.loopT, T)).toBe(0);
  });

  it("leaves in reverse: the lights go first, the snow last", () => {
    const at = (v: number) => viewAt(A + T + v * L, A, T, L);
    const g = at(0.15).grow;
    expect(itemRise(0, g)).toBe(1);
    expect(g).toBeLessThan(GROW.lights[1]);
    expect(at(0.5).snowIn).toBeGreaterThan(0);
    expect(at(0.5).grow).toBeLessThan(0.5);
  });

  it("without arriving or leaving, the scene simply stays (the earlier stills and takes)", () => {
    for (const t of [0, 3, 100]) expect(viewAt(t, 0, T, 0)).toEqual({ loopT: t, grow: 1, snowIn: 1, shown: true, part: "staying" });
  });
});

describe("the near slope's mid station and the skiers", () => {
  const slope = makeSlope("near");
  const lift = makeLift(slope);
  const route = skierRoute(slope, lift);

  it("the run starts at the mid station, below the near-upright drift", () => {
    // the drift begins about 4.4 cm back; the top station and the whole run stay in front of it
    expect(slope.zAt(LIFT_TOP.near)).toBeGreaterThan(-4.4);
    for (let k = 0; k <= 50; k++) {
      const p = route.at(k / 50).p;
      expect(p[2]).toBeGreaterThan(-4.45);
      const steep = (slope.height(p[0], p[2] - 0.1) - slope.height(p[0], p[2])) / 0.1;
      expect(steep, `at z ${p[2].toFixed(2)}`).toBeLessThan(1.9); // under 62 degrees
    }
    expect(PROFILES.near.zFront).toBeGreaterThan(slope.zAt(LIFT_TOP.near));
  });

  it("colours repeat with the loop's step, so the picture closes exactly (each skier and chair takes the place of one dressed the same)", () => {
    const skip = Math.round(MOTION.skiers * MOTION.roundsPerLoop);
    const cskip = Math.round(MOTION.chairs * MOTION.roundsPerLoop);
    for (let i = 0; i < MOTION.skiers; i++) expect(JACKETS[i % JACKETS.length]).toBe(JACKETS[(i + skip) % MOTION.skiers % JACKETS.length]);
    for (let j = 0; j < MOTION.chairs; j++) expect(SEATS[j % SEATS.length]).toBe(SEATS[(j + cskip) % MOTION.chairs % SEATS.length]);
  });

  it("each skier rides its own chair (4 of each), and every chair carries one up", () => {
    expect(MOTION.chairs).toBe(MOTION.skiers);
    for (let i = 0; i < MOTION.skiers; i++) expect(riderChair(i)).toBe(i);
  });

  it("skiers lean into the turns, never more than 0.45 rad, and stand upright on the lift", () => {
    let left = 0, right = 0;
    for (let k = 0; k <= 200; k++) {
      const l = leanAt(route, k / 200);
      expect(Math.abs(l)).toBeLessThanOrEqual(0.45);
      if (l > 0.05) right++;
      if (l < -0.05) left++;
    }
    expect(left).toBeGreaterThan(5);
    expect(right).toBeGreaterThan(5);
    for (let k = 0; k < 960; k += 13) {
      const s = skierAt(k / 30, 32, 0, lift, route);
      if (s.riding) expect(s.lean).toBe(0);
    }
  });
});
