// The rain chance in depth (PLAN-depth.md, "View by view", 3; the brief of 17 Dec 2026): a few small
// drops in front beside the beam and under the number, the beam's six as they were, a quiet rain behind.
import { describe, expect, it } from "vitest";
import rainScript from "../../weather-show/programme-rain.json";
import { parseProgramme, programmeStateAt } from "../src/scene/showTimeline";
import { backClass, frontDropInside, RAIN_DEPTH, rainAt, rainInDepth, type RainDrop } from "../src/scene/rainLayout";
import { EYE, viewEye } from "../src/scene/nativityLayout";
import { DROPS, FULL_BEAM } from "../src/scene/weatherLayout";

const TURN_S = 14;
const H = DROPS.sizeCm;
const all = rainInDepth(H);
const front = all.filter((d) => d.layer === "front");
const back = all.filter((d) => d.layer === "back");
const times = Array.from({ length: 561 }, (_, i) => (i * TURN_S) / 560);
/** The rain chance's number's bottom (cm; weather.ts buildStack: its top level with the pair's, 11.53, two digits and a percent sign at full size). */
const NUMBER_BOTTOM = 8.79;
const BEAM_TOP_R = 1.605;

describe("the rain chance in depth: in front", () => {
  it("has 2 small soft drops at +1 to +3", () => {
    expect(front.length).toBe(2);
    for (const d of front) {
      expect(d.z).toBeGreaterThanOrEqual(1);
      expect(d.z).toBeLessThanOrEqual(3);
      expect(d.scale).toBeLessThan(1);
      expect(d.light).toBeLessThan(0.8);
    }
  });

  it("each whole inside the window from every view while it shows, and only under the number", () => {
    for (const d of front) {
      for (const t of times) {
        const p = rainAt(d, t, TURN_S);
        if (p.alpha <= 0) continue;
        expect(frontDropInside(d, p, H), `z ${d.z} t ${t.toFixed(2)}`).toBe(true);
        const k = EYE.distance / (EYE.distance - d.z);
        expect(EYE.y + (p.y + (H * d.scale) / 2 - EYE.y) * k).toBeLessThan(NUMBER_BOTTOM);
      }
    }
  });

  it("two in view at any moment: one always whole, both more than half seen 88% of the time (each fades at its fall's ends)", () => {
    let both = 0;
    for (const t of times) {
      const a = front.map((d) => rainAt(d, t, TURN_S).alpha);
      expect(Math.max(...a), `t ${t.toFixed(2)}`).toBeGreaterThan(0.99);
      if (Math.min(...a) > 0.5) both++;
    }
    expect(both / times.length).toBeGreaterThan(0.88);
  });

  it("beside the beam and its drops, never across them, from the middle views (21 to 44)", () => {
    const seen = (x: number, y: number, z: number, v: number) => {
      const c = viewEye(v);
      const k = EYE.distance / (EYE.distance - z);
      return { X: c + (x - c) * k, Y: EYE.y + (y - EYE.y) * k, k };
    };
    const beamR = (y: number) => (y >= FULL_BEAM.topY ? BEAM_TOP_R : 0.14 + (BEAM_TOP_R - 0.14) * Math.max(0, (y - 0.48) / (FULL_BEAM.topY - 0.48)));
    for (const d of front) {
      for (const t of times) {
        const p = rainAt(d, t, TURN_S);
        if (p.alpha <= 0.02) continue;
        for (let v = 21; v <= 44; v++) {
          const s = seen(p.x, p.y, p.z, v);
          const beam = seen(0, s.Y, -0.3, v);
          const R = (H * d.scale * s.k) / 2;
          expect(Math.abs(s.X - beam.X) > beamR(s.Y) * beam.k + R, `z ${d.z} across the beam from view ${v} at t ${t.toFixed(2)}`).toBe(true);
        }
      }
    }
  });
});

describe("the rain chance in depth: behind", () => {
  it("a quiet rain over -1.5 to -7.5, each streak at its own depth, none in a column", () => {
    expect(back.length).toBeGreaterThanOrEqual(24);
    expect(back.length).toBeLessThanOrEqual(40);
    const zs = back.map((d) => d.z).sort((a, b) => a - b);
    expect(zs[0]!).toBeGreaterThanOrEqual(-7.5);
    expect(zs[zs.length - 1]!).toBeLessThanOrEqual(-1.5);
    expect(zs[zs.length - 1]! - zs[0]!).toBeGreaterThan(5.5);
    for (let i = 1; i < zs.length; i++) expect(zs[i]! - zs[i - 1]!).toBeGreaterThan(0.02);
    const xs = back.map((d) => d.x).sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(RAIN_DEPTH.back.minApart - 1e-9);
    // never thinner than a view can show (0.25 mm)
    for (const d of back) expect(2 * d.width).toBeGreaterThanOrEqual(0.025 - 1e-9);
  });

  it("three sizes told apart: the nearest third thicker, longer and brighter streaks, the far two thirds quiet", () => {
    const by = (c: string) => back.filter((d) => backClass(d.z) === c);
    const near = by("near"), middle = by("middle"), far = by("far");
    for (const l of [near, middle, far]) expect(l.length).toBeGreaterThanOrEqual(5);
    for (const d of near) {
      expect(d.z).toBeGreaterThanOrEqual(-3.0);
      expect(d.falls).toBe(3);
    }
    const k = (d: RainDrop) => EYE.distance / (EYE.distance - d.z);
    // as seen (sizes shrink with depth): each class clearly apart from the next
    const mean = (l: RainDrop[], g: (d: RainDrop) => number) => l.reduce((a, d) => a + g(d), 0) / l.length;
    expect(mean(near, (d) => d.width * k(d)) / mean(middle, (d) => d.width * k(d))).toBeGreaterThan(1.6);
    expect(mean(near, (d) => d.light) / mean(middle, (d) => d.light)).toBeGreaterThan(2);
    expect(mean(middle, (d) => d.length * k(d)) / mean(far, (d) => d.length * k(d))).toBeGreaterThan(1.5);
    expect(mean(middle, (d) => d.light) / mean(far, (d) => d.light)).toBeGreaterThan(2);
    // the far two thirds quiet
    for (const d of [...middle, ...far]) expect(d.light).toBeLessThanOrEqual(0.25);
  });

  it("finer, dimmer and slower to the eye the farther back, and catching the number's blue", () => {
    const sorted = [...back].sort((a, b) => b.z - a.z);
    const q = Math.floor(sorted.length / 4);
    const near = sorted.slice(0, q), far = sorted.slice(-q);
    const mean = (l: RainDrop[], g: (d: RainDrop) => number) => l.reduce((a, d) => a + g(d), 0) / l.length;
    const k = (d: RainDrop) => EYE.distance / (EYE.distance - d.z);
    expect(mean(near, (d) => d.length * k(d)) / mean(far, (d) => d.length * k(d))).toBeGreaterThan(2);
    expect(mean(near, (d) => d.light) / mean(far, (d) => d.light)).toBeGreaterThan(2.5);
    const speed = (d: RainDrop) => ((d.yTop - d.yBot) * d.falls * k(d)) / TURN_S;
    expect(mean(near, speed) / mean(far, speed)).toBeGreaterThan(2);
    for (const d of back) expect(d.catchLight).toBeGreaterThan(0);
  });
});

describe("the rain chance in depth: the loop and Home 2", () => {
  it("every drop falls a whole number of times a turn, so the staying clip closes exactly", () => {
    for (const d of all) {
      expect(Number.isInteger(d.falls)).toBe(true);
      for (const t of [0, 2.2, 7, 11.9]) {
        const a = rainAt(d, t, TURN_S), b = rainAt(d, t + TURN_S, TURN_S);
        expect(b.alpha).toBeCloseTo(a.alpha, 9);
        // (at the very end of a fall, where it is not seen, the turn's end may round to the next fall's start)
        if (a.alpha > 0) expect(b.y).toBeCloseTo(a.y, 9);
      }
    }
  });

  it("nothing is shown at Home 2: the drops and the rain behind fade with the number (weather.ts hides them at 0)", () => {
    const tl = parseProgramme(rainScript, TURN_S);
    for (const f of [0, 420, 1260]) {
      const s = programmeStateAt(tl, (tl.cycleFrames + f) / tl.fps).state;
      expect(s.digits).toBe(0);
      expect(s.weather).toBe(0);
    }
  });
});
