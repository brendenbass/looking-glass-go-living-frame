// The temperatures' weather in layers (the orchestrator's brief, 17 Dec 2026): on rain days the rain
// chance's quiet rain in depth with two drops in front beside the beam's foot; on clear, partly
// cloudy and cloudy days one small soft cloud in front at the side, above the high number, and two
// far back. High and low read first: nothing in front crosses them.
import { describe, expect, it } from "vitest";
import tempsScript from "../../weather-show/programme-temps.json";
import { parseProgramme, programmeStateAt } from "../src/scene/showTimeline";
import { backClass, frontDropInside, rainAt, rainInDepth } from "../src/scene/rainLayout";
import { CLOUDS3, CLOUD_ASPECT, cloudAt, cloudsFor, frontCloudFits, PAIR_TOP, puffRadius, type CloudKind } from "../src/scene/cloudLayout";
import { countdownSnow3, discInside, flakeAt, pairSnow } from "../src/scene/countdownLayout";
import { EYE, viewEye } from "../src/scene/nativityLayout";
import { DROPS, FULL_BEAM } from "../src/scene/weatherLayout";

const TURN_S = 14;
const H = DROPS.sizeCm;
const times = Array.from({ length: 561 }, (_, i) => (i * TURN_S) / 560);
/** The low number's bottom (cm): its slot at 6.652, 2.134 cm tall (weather.ts describe(), pair=A). */
const LOW_BOTTOM = 6.652 - 2.134 / 2;
const BEAM_TOP_R = 1.605;
const seen = (x: number, y: number, z: number, v: number) => {
  const c = viewEye(v);
  const k = EYE.distance / (EYE.distance - z);
  return { X: c + (x - c) * k, Y: EYE.y + (y - EYE.y) * k, k };
};

describe("the temperatures on a rain day", () => {
  const all = rainInDepth(H, true);
  const front = all.filter((d) => d.layer === "front");
  it("every other streak of the rain chance's rain behind, all three sizes still there", () => {
    const chance = rainInDepth(H).filter((d) => d.layer === "back");
    const mine = all.filter((d) => d.layer === "back");
    expect(mine).toEqual(chance.filter((_, i) => i % 2 === 0));
    for (const c of ["near", "middle", "far"]) expect(mine.filter((d) => backClass(d.z) === c).length).toBeGreaterThanOrEqual(3);
  });

  it("two small drops in front, low beside the beam's foot, well under the low number, inside the window", () => {
    expect(front.length).toBe(2);
    for (const d of front) {
      expect(d.z).toBeGreaterThanOrEqual(1);
      expect(d.z).toBeLessThanOrEqual(3);
      expect(Number.isInteger(d.falls)).toBe(true);
      for (const t of times) {
        const p = rainAt(d, t, TURN_S);
        if (p.alpha <= 0) continue;
        expect(frontDropInside(d, p, H)).toBe(true);
        const k = EYE.distance / (EYE.distance - d.z);
        expect(EYE.y + (p.y + (H * d.scale) / 2 - EYE.y) * k).toBeLessThan(LOW_BOTTOM - 1.5);
      }
    }
  });

  it("never across the beam from the middle views (21 to 44)", () => {
    const beamR = (y: number) => (y >= FULL_BEAM.topY ? BEAM_TOP_R : 0.14 + (BEAM_TOP_R - 0.14) * Math.max(0, (y - 0.48) / (FULL_BEAM.topY - 0.48)));
    for (const d of front) {
      for (const t of times) {
        const p = rainAt(d, t, TURN_S);
        if (p.alpha <= 0.02) continue;
        for (let v = 21; v <= 44; v++) {
          const s = seen(p.x, p.y, p.z, v);
          const beam = seen(0, s.Y, -0.3, v);
          expect(Math.abs(s.X - beam.X) > beamR(s.Y) * beam.k + (H * d.scale * s.k) / 2, `z ${d.z} view ${v} t ${t.toFixed(2)}`).toBe(true);
        }
      }
    }
  });
});

describe("the temperatures' clouds", () => {
  const front = CLOUDS3.filter((c) => c.layer === "front");
  const back = CLOUDS3.filter((c) => c.layer === "back");

  it("one small soft cloud in front at +1.5 to +2.5, one or two far back", () => {
    expect(front.length).toBe(1);
    expect(back.length).toBeGreaterThanOrEqual(1);
    expect(back.length).toBeLessThanOrEqual(2);
    const c = front[0]!;
    expect(c.z).toBeGreaterThanOrEqual(1.5);
    expect(c.z).toBeLessThanOrEqual(2.5);
    const left = Math.min(...c.puffs.map(([dx, , r]) => dx - r * CLOUD_ASPECT));
    const right = Math.max(...c.puffs.map(([dx, , r]) => dx + r * CLOUD_ASPECT));
    expect(right - left).toBeLessThan(2);
    for (const b of back) {
      expect(b.z).toBeLessThanOrEqual(-5);
      expect(b.light).toBeLessThan(c.light);
    }
  });

  it("the front cloud whole inside the window and wholly above the high number from every view, all the turn", () => {
    for (const t of times) {
      const r = frontCloudFits(front[0]!, t, TURN_S);
      expect(r.inside, `t ${t.toFixed(2)}`).toBe(true);
      expect(r.abovePair, `t ${t.toFixed(2)}`).toBe(true);
    }
    expect(PAIR_TOP).toBeCloseTo(9.94 + 3.185 / 2, 1);
  });

  it("drifting slowly, a whole number of times a turn, so the staying clip closes", () => {
    for (const c of CLOUDS3) {
      expect(Number.isInteger(c.cycles)).toBe(true);
      // slowly: under 0.2 cm/s across
      expect((2 * Math.PI * c.amp * c.cycles) / TURN_S).toBeLessThan(0.2);
      for (const t of [0, 3.1, 9.4]) {
        expect(cloudAt(c, t + TURN_S, TURN_S).x).toBeCloseTo(cloudAt(c, t, TURN_S).x, 9);
        c.puffs.forEach((_, i) => expect(puffRadius(c, i, t + TURN_S, TURN_S)).toBeCloseTo(puffRadius(c, i, t, TURN_S), 9));
      }
    }
  });
});

describe("the temperatures at Home 2", () => {
  it("the weather is out of the picture at 0, 420 and 1260 (weather.ts hides its parts at 0)", () => {
    const tl = parseProgramme(tempsScript, TURN_S);
    for (const f of [0, 420, 1260]) {
      const s = programmeStateAt(tl, (tl.cycleFrames + f) / tl.fps).state;
      expect(s.weather).toBe(0);
    }
  });
});

describe("the temperatures' other weathers (17 Dec, second pass)", () => {
  it("a clear day has only the small white cloud in front; partly cloudy that one and one light one behind; cloudy all three", () => {
    const n = (k: CloudKind) => ({ front: cloudsFor(k).filter((c) => c.layer === "front").length, back: cloudsFor(k).filter((c) => c.layer === "back").length });
    expect(n("clear")).toEqual({ front: 1, back: 0 });
    expect(n("partly")).toEqual({ front: 1, back: 1 });
    expect(n("cloudy")).toEqual({ front: 1, back: 2 });
    const partly = cloudsFor("partly");
    expect(partly[1]!.light).toBeGreaterThan(CLOUDS3[1]!.light);
    expect(partly[1]!.light).toBeLessThan(partly[0]!.light);
  });

  const snow = pairSnow();
  const front = snow.filter((f) => f.layer === "front");
  const back = snow.filter((f) => f.layer === "back");
  it("a snow day: two of every three of the countdown's snow behind (16 over -1.5 to -7.5), none in the middle, a few small ones in front", () => {
    expect(back).toEqual(countdownSnow3().filter((f) => f.layer === "back").filter((_, i) => i % 3 !== 2));
    expect(back.length).toBe(16);
    const zs = back.map((f) => f.z);
    expect(Math.max(...zs) - Math.min(...zs)).toBeGreaterThan(5);
    expect(snow.filter((f) => f.layer === "middle").length).toBe(0);
    expect(front.length).toBeGreaterThanOrEqual(2);
    expect(front.length).toBeLessThanOrEqual(4);
    for (const f of front) {
      expect(f.z).toBeGreaterThanOrEqual(1);
      expect(f.z).toBeLessThanOrEqual(3);
      expect(f.radius).toBeLessThan(0.25);
      expect(Number.isInteger(f.falls)).toBe(true);
    }
  });

  it("the front flakes whole inside the window from every view, well under the low number, never across the beam from views 21 to 44", () => {
    const beamR = (y: number) => (y >= FULL_BEAM.topY ? BEAM_TOP_R : 0.14 + (BEAM_TOP_R - 0.14) * Math.max(0, (y - 0.48) / (FULL_BEAM.topY - 0.48)));
    for (const f of front) {
      for (const t of times) {
        const p = flakeAt(f, t, TURN_S);
        if (p.alpha <= 0) continue;
        expect(discInside([p.x, p.y, p.z], f.radius)).toBe(true);
        const k = EYE.distance / (EYE.distance - f.z);
        expect(EYE.y + (p.y + f.radius - EYE.y) * k).toBeLessThan(LOW_BOTTOM - 1.5);
        if (p.alpha <= 0.02) continue;
        for (let v = 21; v <= 44; v++) {
          const s = seen(p.x, p.y, p.z, v);
          const b = seen(0, s.Y, -0.3, v);
          expect(Math.abs(s.X - b.X) > beamR(s.Y) * b.k + f.radius * s.k, `z ${f.z} view ${v}`).toBe(true);
        }
      }
    }
  });

  it("the snow closes the loop: every flake the same a turn later", () => {
    for (const f of snow) {
      for (const t of [0, 3.3, 8.8]) {
        const a = flakeAt(f, t, TURN_S), b = flakeAt(f, t + TURN_S, TURN_S);
        expect(b.alpha).toBeCloseTo(a.alpha, 9);
        if (a.alpha > 0) {
          expect(b.y).toBeCloseTo(a.y, 9);
          expect(b.x).toBeCloseTo(a.x, 9);
        }
      }
    }
  });
});
