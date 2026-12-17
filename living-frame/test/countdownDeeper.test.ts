// The deeper countdown (PLAN-countdown.md, 6 Dec 2026, the owner's take 3): the number turns as the
// temperatures do, the tree (fuller, lights all round) turns the other way, and a few slow snowflakes
// fall near the glass. The beam, the tree's place and height, the number's size and its fades stay.
import { describe, expect, it } from "vitest";
import temps from "../../weather-show/programme-temps.json";
import countdown from "../../weather-show/programme-countdown.json";
import { parseProgramme, programmeStateAt, type ProgrammeTimeline } from "../src/scene/showTimeline";
import {
  BEAM_TREE, beamTreeLights, beamTreeRadiusAt, COUNT_SNOW, countdownSnow, FULL_BEAM, parseWeatherParams, PAIR, pairSlotsY, shortBeamTop, snowFade, snowFlakeAt, TREE_IN_BEAM, treeYawDeg, WINDOW_WIDTH_CM,
} from "../src/scene/weatherLayout";

const TURN_S = 14;
const params = (q: string) => {
  const p = new URLSearchParams(q);
  return parseWeatherParams((k) => p.get(k));
};
const cd = parseProgramme(countdown, TURN_S);
const tp = parseProgramme(temps, TURN_S);
const at = (tl: ProgrammeTimeline, f: number) => programmeStateAt(tl, (tl.cycleFrames + f) / tl.fps);
const mod360 = (d: number) => ((d % 360) + 360) % 360;
/** The old tree's star tip (ref units): its middle 2.97, its points 0.36 out. */
const OLD_STAR_TIP = 3.33;
/** The full beam's top radius (this morning's cone cut at FULL_BEAM.topY: see programme.test.ts). */
const BEAM_TOP_R = shortBeamTop({ y: 8.053, r: 2.319 }, 0.48).r;
/** A two-digit number's ink height at today's size (cm; as programme.test.ts). */
const TWO_DIGIT_H = 3.175;

describe("the deeper countdown: the page settings", () => {
  it("reads snow=1 and snowDepth, only with the countdown and the snow", () => {
    expect(params("weather=1&count=18&tree=beam&snow=1").weather).toMatchObject({ count: 18, tree: "beam", snow: true });
    expect(params("weather=1&count=18&tree=beam&snow=0").weather?.snow).toBeUndefined();
    expect(params("weather=1&count=18&snow=1").warnings).toEqual([]);
    expect(params("weather=1&snow=1").warnings).toEqual(["ignored snow=1 (only with count)"]);
    expect(params("weather=1&count=18&snow=2").warnings[0]).toMatch(/ignored snow=2/);
    expect(params("weather=1&count=18&snow=1&snowDepth=0.35").weather?.snowDepth).toBe(0.35);
    // (with snow=0 it is simply unused, so a still can switch the snow off without a warning)
    expect(params("weather=1&count=18&snowDepth=0.35").warnings).toEqual([]);
    expect(params("weather=1&snowDepth=0.35").warnings).toContain("ignored snowDepth=0.35 (only with count)");
    expect(params("weather=1&count=18&snow=1&snowDepth=0.9").warnings[0]).toMatch(/ignored snowDepth=0.9 \(cm from 0 to 0.8\)/);
    // without them nothing changes
    expect(params("weather=1&count=21&tree=beam").weather).not.toHaveProperty("snow");
  });

  it("the countdown's script asks for the tree in the beam and the snow 0.8 cm deep, at the full beam", () => {
    expect(countdown.page).toMatch(/(^|&)tree=beam(&|$)/);
    expect(countdown.page).toMatch(/(^|&)snow=1(&|$)/);
    expect(countdown.page).toMatch(/(^|&)beam=full(&|$)/);
    const r = params(countdown.page);
    expect(r.warnings).toEqual([]);
    expect(r.weather).toMatchObject({ count: 21, tree: "beam", snow: true, snowDepth: 0.8 });
  });
});

describe("the deeper countdown: the number turns as the temperatures do", () => {
  it("has the temperatures' turn, eases and fades, frame for frame", () => {
    expect(countdown.hologram.spin).toEqual(temps.hologram.spin);
    expect(countdown.hologram.digitsOn).toEqual(temps.hologram.digitsOn);
    expect(countdown.hologram.digitsOff).toEqual(temps.hologram.digitsOff);
    expect(countdown.clips.map((c) => [c.from, c.to, c.repeat])).toEqual(temps.clips.map((c) => [c.from, c.to, c.repeat]));
    for (let f = 0; f <= 1260; f += 5) {
      expect(at(cd, f).state.yawDeg, `frame ${f}`).toBe(at(tp, f).state.yawDeg);
      expect(at(cd, f).state.digits, `frame ${f}`).toBe(at(tp, f).state.digits);
    }
  });

  it("faces front where the staying clip starts and ends, edge-on a quarter of the way, its back half way", () => {
    expect(at(cd, 630).state.yawDeg).toBe(0);
    expect(at(cd, 1050).state.yawDeg).toBe(360);
    expect(at(cd, 735).state.yawDeg).toBeCloseTo(90, 9);
    expect(at(cd, 840).state.yawDeg).toBeCloseTo(180, 9);
    expect(at(cd, 945).state.yawDeg).toBeCloseTo(270, 9);
    // still while it fades up and away (turned back by the ease's half, as the temperatures)
    expect(at(cd, 440).state.yawDeg).toBe(at(cd, 465).state.yawDeg);
    expect(at(cd, 1210).state.yawDeg).toBe(at(cd, 1239).state.yawDeg);
    expect(Math.abs(at(cd, 440).state.yawDeg)).toBeGreaterThan(20);
  });
});

describe("the deeper countdown: the tree", () => {
  const k = TREE_IN_BEAM.treeH / BEAM_TREE.refH;

  it("turns the other way at the same speed, and faces front with the number, so the staying clip closes", () => {
    for (const f of [550, 600, 700, 735, 900, 1100]) expect(treeYawDeg(at(cd, f).state.yawDeg)).toBe(-at(cd, f).state.yawDeg);
    expect(mod360(treeYawDeg(at(cd, 630).state.yawDeg))).toBe(0);
    expect(mod360(treeYawDeg(at(cd, 1050).state.yawDeg))).toBe(0);
    expect(mod360(treeYawDeg(at(cd, 735).state.yawDeg))).toBeCloseTo(270, 9);
  });

  it("is as tall as before (the same star in the same place) and fuller, still narrower than the beam's top", () => {
    expect(BEAM_TREE.star.y + BEAM_TREE.star.outer).toBeCloseTo(OLD_STAR_TIP, 9);
    expect(BEAM_TREE.refH).toBe(3.2);
    expect(BEAM_TREE.tiers.length).toBeGreaterThan(3);
    // wider at the foot than the side and front trees' lowest tier (0.95)
    expect(BEAM_TREE.tiers[0]![0]).toBeGreaterThan(1.1);
    // its widest point, lights included, inside the beam's top
    expect((BEAM_TREE.tiers[0]![0] + BEAM_TREE.lightOut) * k).toBeLessThan(BEAM_TOP_R);
    // under the number, as before
    const numberBottom = pairSlotsY("A", PAIR.A.hi * TWO_DIGIT_H, PAIR.A.lo * TWO_DIGIT_H).top - TREE_IN_BEAM.numberShare * TWO_DIGIT_H;
    expect(numberBottom - (FULL_BEAM.topY + OLD_STAR_TIP * k)).toBeGreaterThan(0.2);
    // tiers overlap (each starts under the top of the one below) and the top one ends under the star's middle
    for (let i = 1; i < BEAM_TREE.tiers.length; i++) {
      const [, h0, f0] = BEAM_TREE.tiers[i - 1]!;
      expect(BEAM_TREE.tiers[i]![2]).toBeLessThan(f0 + h0);
      expect(BEAM_TREE.tiers[i]![0]).toBeLessThan(BEAM_TREE.tiers[i - 1]![0]);
    }
    const [, ht, ft] = BEAM_TREE.tiers[BEAM_TREE.tiers.length - 1]!;
    expect(ft + ht).toBeLessThan(BEAM_TREE.star.y);
    expect(ft + ht).toBeGreaterThan(BEAM_TREE.star.y - BEAM_TREE.star.outer);
  });

  it("has lights all round it, just outside its boughs, the same in every run", () => {
    const lights = beamTreeLights();
    expect(lights).toEqual(beamTreeLights());
    expect(lights.length).toBe(BEAM_TREE.lightsPerTier.reduce((a, b) => a + b, 0));
    // every quarter round the tree has lights: they travel round the front and behind as it turns
    const quarters = new Set(lights.map((l) => Math.floor(mod360((Math.atan2(l.x, l.z) * 180) / Math.PI) / 90)));
    expect(quarters.size).toBe(4);
    expect(lights.filter((l) => l.z < 0).length).toBeGreaterThan(3);
    expect(lights.filter((l) => l.z > 0).length).toBeGreaterThan(3);
    for (const l of lights) {
      expect(Math.hypot(l.x, l.z)).toBeCloseTo(beamTreeRadiusAt(l.y) + BEAM_TREE.lightOut, 9);
      expect(beamTreeRadiusAt(l.y)).toBeGreaterThan(0.2);
      expect(l.y).toBeGreaterThan(BEAM_TREE.tiers[0]![2]);
      expect(l.y).toBeLessThan(BEAM_TREE.star.y - BEAM_TREE.star.outer);
    }
    // lit from the bottom tier to the top one
    expect(Math.min(...lights.map((l) => l.y))).toBeLessThan(0.7);
    expect(Math.max(...lights.map((l) => l.y))).toBeGreaterThan(2);
  });
});

describe("the deeper countdown: the snow", () => {
  const flakes = countdownSnow();

  it("is a few large flakes in three layers, the same in every run", () => {
    expect(flakes.length).toBe(COUNT_SNOW.count);
    expect(flakes.length).toBeLessThanOrEqual(8);
    expect(countdownSnow()).toEqual(flakes);
    expect(new Set(flakes.map((f) => f.z)).size).toBe(3);
    for (const f of flakes) {
      // as built (without snowDepth): close to the glass and to the number's depth
      expect(Math.abs(f.z)).toBeLessThanOrEqual(0.12);
      expect(Math.abs(f.z - COUNT_SNOW.numberZ)).toBeLessThanOrEqual(COUNT_SNOW.maxFromNumber);
      // large: about half a centimetre across or more
      expect(f.radius).toBeGreaterThan(0.23);
      expect(f.light).toBeGreaterThan(0.5);
      expect(f.light).toBeLessThanOrEqual(1);
    }
    expect(COUNT_SNOW.maxFromNumber).toBe(0.8);
    // nearer layers are larger and brighter
    const L = COUNT_SNOW.layers;
    for (let i = 1; i < L.length; i++) {
      expect(L[i]!.z).toBeLessThan(L[i - 1]!.z);
      expect(L[i]!.radius).toBeLessThan(L[i - 1]!.radius);
      expect(L[i]!.light).toBeLessThan(L[i - 1]!.light);
    }
  });

  it("falls slowly from above the number to the beam's top, inside the window, spread through the fall", () => {
    const numberTop = pairSlotsY("A", PAIR.A.hi * TWO_DIGIT_H, PAIR.A.lo * TWO_DIGIT_H).top;
    expect(COUNT_SNOW.topY).toBeGreaterThan(numberTop + 0.5);
    expect(COUNT_SNOW.topY + 0.35).toBeLessThan(13.24);
    for (const f of flakes) {
      expect(Number.isInteger(f.falls)).toBe(true);
      expect(Number.isInteger(f.cycles)).toBe(true);
      // slow: a fall of about 7 cm takes at least 10 s
      expect(TURN_S / f.falls).toBeGreaterThanOrEqual(10);
      expect(Math.abs(f.x) + f.amp + f.radius).toBeLessThan(WINDOW_WIDTH_CM / 2 - 0.4);
    }
    // where it starts and ends
    const f0 = { ...flakes[0]!, phase: 0 };
    expect(snowFlakeAt(f0, 0, TURN_S, FULL_BEAM.topY).y).toBe(COUNT_SNOW.topY);
    expect(snowFlakeAt(f0, TURN_S * 0.999999, TURN_S, FULL_BEAM.topY).y).toBeCloseTo(FULL_BEAM.topY, 4);
    // the phases are spread: at any moment the flakes are at different heights
    const ys = flakes.map((f) => snowFlakeAt(f, 3.3, TURN_S, FULL_BEAM.topY).y).sort((a, b) => a - b);
    for (let i = 1; i < ys.length; i++) expect(ys[i]! - ys[i - 1]!).toBeGreaterThan(0.3);
    // spread across too
    expect(Math.max(...flakes.map((f) => f.x)) - Math.min(...flakes.map((f) => f.x))).toBeGreaterThan(4);
  });

  it("fades in at the top and out at the beam's top, and repeats exactly every turn", () => {
    expect(snowFade(0)).toBe(0);
    expect(snowFade(1)).toBe(0);
    expect(snowFade(0.5)).toBe(1);
    for (const f of flakes) {
      for (const t of [0, 1.7, 7, 9.33, 13.9]) {
        const a = snowFlakeAt(f, t, TURN_S, FULL_BEAM.topY);
        const b = snowFlakeAt(f, t + TURN_S, TURN_S, FULL_BEAM.topY);
        expect(b.x).toBeCloseTo(a.x, 9);
        expect(b.y).toBeCloseTo(a.y, 9);
        expect(b.fade).toBeCloseTo(a.fade, 9);
      }
    }
  });

  it("is gone at Home 2: it fades with the number, and the number is not there at Home 2", () => {
    for (const f of [0, 420, 1260]) expect(at(cd, f).state.digits).toBe(0);
    for (let f = 630; f < 1050; f += 30) expect(at(cd, f).state.digits).toBe(1);
  });

  it("snowDepth moves the layers apart, the middle one staying at the glass", () => {
    const deep = countdownSnow(0.4);
    const zs = [...new Set(deep.map((f) => f.z))].sort((a, b) => a - b);
    expect(zs[0]).toBeCloseTo(-0.4, 9);
    expect(zs[1]).toBe(0);
    expect(zs[2]).toBeCloseTo(0.4 * (COUNT_SNOW.layers[0]!.z / 0.12), 9);
    // everything else as built
    expect(deep.map((f) => ({ ...f, z: 0 }))).toEqual(flakes.map((f) => ({ ...f, z: 0 })));
  });

  it("in the countdown's script (snowDepth=0.8): the back layer 0.8 cm behind the glass, the front 0.67 in front, nothing farther", () => {
    const depth = params(countdown.page).weather!.snowDepth!;
    expect(depth).toBe(0.8);
    const zs = [...new Set(countdownSnow(depth).map((f) => f.z))].sort((a, b) => a - b);
    expect(zs.length).toBe(3);
    expect(zs[0]).toBeCloseTo(-0.8, 9);
    expect(zs[1]).toBe(0);
    expect(zs[2]).toBeCloseTo(0.667, 3);
    for (const z of zs) expect(Math.abs(z)).toBeLessThanOrEqual(COUNT_SNOW.maxFromNumber);
    // the back layer is behind the number's turning axis, the front one in front of its face (about z 0.22)
    expect(zs[0]).toBeLessThan(COUNT_SNOW.numberZ);
    expect(zs[2]).toBeGreaterThan(0.22);
  });
});
