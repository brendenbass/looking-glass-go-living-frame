// The snow globe's mountain framing (src/scene/mountainLayout.ts): the slope inside the shelf box,
// the village on its steps, the piste and the lift clear of everything, and the skiers' and chairs'
// exact repeat over the loop.
import { describe, expect, it } from "vitest";
import { GO_WINDOW, applyUrlOverrides, defaultConfig } from "../src/config";
import { SLOPES, type SlopeProfile } from "../src/scene/globeLayout";
import {
  LIFT,
  MOTION,
  PISTE_HALF_WIDTH,
  makeLift,
  makeSlope,
  mountainVillage,
  pisteLine,
  planDistance,
  riderChair,
  routePhase,
  skierAt,
  skierRoute,
} from "../src/scene/mountainLayout";

const W = GO_WINDOW.width / 2;
const HALF = GO_WINDOW.height / 2;

function build(profile: SlopeProfile) {
  const slope = makeSlope(profile);
  const village = mountainVillage(slope);
  const lift = makeLift(slope);
  const route = skierRoute(slope, lift);
  return { slope, village, lift, route, piste: pisteLine(slope) };
}

describe("the mountain's settings", () => {
  it("framing=mountain with slope=deep|near, a 16 s loop by default", () => {
    const parse = (q: string) => {
      const cfg = defaultConfig();
      return { cfg, warnings: applyUrlOverrides(cfg, q) };
    };
    const a = parse("?offline=1&scene=globe&framing=mountain&slope=near&time=day");
    expect(a.warnings).toEqual([]);
    expect(a.cfg.globe).toMatchObject({ framing: "mountain", slope: "near", time: "day", loopS: 16, flakes: 16, skiers: true, arriveS: 0, leaveS: 0 });
    expect(parse("?offline=1&scene=globe&framing=mountain").cfg.globe?.slope).toBe("deep");
    expect(parse("?offline=1&scene=globe&framing=mountain&globeLoopS=12").cfg.globe?.loopS).toBe(12);
    expect(parse("?offline=1&scene=globe&framing=mountain&slope=steep").warnings).toEqual(["ignored slope=steep (use deep or near)"]);
    expect(parse("?offline=1&scene=globe&framing=shelf&slope=near").warnings).toEqual(["ignored slope=near (needs framing=mountain)"]);
    // the earlier framings are as they were
    expect(parse("?offline=1&scene=globe&framing=shelf").cfg.globe).toMatchObject({ loopS: 14, flakes: 34 });
  });
});

for (const profile of SLOPES) {
  describe(`the ${profile} slope`, () => {
    const { slope, village, lift, route, piste } = build(profile);

    it("stops short of the glass, meets the back wall a little over halfway up, banks against the books", () => {
      expect(slope.zFront).toBeLessThan(-0.5);
      expect(slope.height(0, -0.2)).toBe(0); // the board shows in front
      const top = slope.height(0, -7.95);
      expect(top).toBeGreaterThan(HALF);
      expect(top).toBeLessThan(HALF + 1.5);
      expect(slope.height(W - 0.05, -4)).toBeGreaterThan(slope.height(0, -4) + 0.3);
      // it only rises going back (a slope facing the viewer)
      for (let z = slope.zFront; z > -7.9; z -= 0.1) expect(slope.height(2.0, z - 0.1)).toBeGreaterThanOrEqual(slope.height(2.0, z) - 0.02);
    });

    if (profile === "near") {
      it("near: rises within the front 5 cm, then a near-upright drift", () => {
        expect(slope.height(0, -5.5)).toBeGreaterThan(6.8);
        const steepest = Math.max(...[-4.6, -4.8, -5.0, -5.2].map((z) => (slope.height(0, z - 0.1) - slope.height(0, z)) / 0.1));
        expect(steepest).toBeGreaterThan(2.5); // steeper than 68 degrees
      });
    }

    it("everything stands inside the box, behind the glass, on the snow", () => {
      const things = [...village.houses, village.church];
      for (const h of things) {
        expect(Math.abs(h.x) + h.w / 2).toBeLessThan(W - 0.15);
        expect(h.z + h.d / 2).toBeLessThan(slope.zFront);
      }
      for (const t of village.trees) {
        expect(Math.abs(t.x) + t.r).toBeLessThan(W);
        expect(t.z).toBeLessThan(slope.zFront);
      }
      for (const l of village.lamps) expect(l.z).toBeLessThan(slope.zFront);
    });

    it("the buildings stand on level steps", () => {
      for (const h of village.houses) {
        const ys = [-1, 1].flatMap((sx) => [-1, 1].map((sz) => slope.height(h.x + (sx * h.w) / 2, h.z + (sz * h.d) / 2)));
        expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.02);
      }
    });

    it("the piste is clear of the village, and the lift clear of the piste", () => {
      for (const h of [...village.houses]) expect(planDistance(h.x, h.z, piste)).toBeGreaterThan(PISTE_HALF_WIDTH + Math.hypot(h.w, h.d) / 2);
      const c = village.church;
      expect(planDistance(c.x, c.z, piste)).toBeGreaterThan(PISTE_HALF_WIDTH + c.w / 2);
      for (const t of village.trees) expect(planDistance(t.x, t.z, piste), `tree at ${t.x}`).toBeGreaterThan(PISTE_HALF_WIDTH + t.r * 0.8);
      for (const l of village.lamps) expect(planDistance(l.x, l.z, piste)).toBeGreaterThan(PISTE_HALF_WIDTH);
      for (const p of piste) expect(p[0]).toBeLessThan(LIFT.xUp - 0.25);
    });

    it("chairs and riders pass above the snow; the lift fits between the piste and the green book", () => {
      expect(LIFT.xDown + 0.25).toBeLessThan(W);
      for (let k = 0; k <= 200; k++) {
        const { p } = lift.loop.at(k / 200);
        const below = p[1] - LIFT.hang - 0.3; // a rider's skis hang about 0.3 below the seat
        expect(below, `at z ${p[2].toFixed(2)}`).toBeGreaterThan(slope.height(p[0], p[2]));
      }
      for (const py of lift.pylons) expect(py.cable - py.ground).toBeGreaterThan(LIFT.hang + 0.4);
    });

    it("the skiers' route lies on the snow, from the top station to the bottom one", () => {
      for (let k = 0; k <= 100; k++) {
        const { p } = route.at(k / 100);
        expect(p[1]).toBeCloseTo(slope.height(p[0], p[2]) + 0.005, 2);
        expect(Math.abs(p[0])).toBeLessThan(W);
      }
      expect(route.at(0).p[2]).toBeLessThan(route.at(1).p[2] - 2.5);
    });
  });
}

describe("the skiers and chairs repeat exactly over the loop", () => {
  const { lift, route } = build("deep");
  for (const loopS of [12, 16]) {
    it(`loop ${loopS} s: each skier and chair moves into the place of the one ahead`, () => {
      const P = loopS / MOTION.roundsPerLoop;
      const n = loopS * 30;
      const K = MOTION.skiers, N = MOTION.chairs;
      const skip = Math.round(K * MOTION.roundsPerLoop); // places moved per loop
      for (let i = 0; i < K; i++) expect(skierAt(n / 30, P, i, lift, route)).toEqual(skierAt(0, P, (i + skip) % K, lift, route));
      for (let j = 0; j < N; j++) expect(routePhase(n / 30, P, j, N)).toBe(routePhase(0, P, (j + Math.round(N * MOTION.roundsPerLoop)) % N, N));
    });
  }

  it("skier i rides chair riderChair(i), boarding as it leaves the bottom station", () => {
    const P = 32;
    for (let k = 0; k < 960; k += 7) {
      for (let i = 0; i < MOTION.skiers; i++) {
        const s = skierAt(k / 30, P, i, lift, route);
        if (!s.riding) continue;
        expect(s.p).toEqual(lift.loop.at(routePhase(k / 30, P, riderChair(i), MOTION.chairs)).p);
      }
    }
    // the route's end is where the chairs leave
    const end = route.at(1).p, start = lift.loop.at(0).p;
    expect(Math.hypot(end[0] - start[0], end[2] - start[2])).toBeLessThan(0.15);
  });

  it("skiers are slow: under 1 cm/s down the piste", () => {
    const P = 32;
    expect(route.length / ((1 - lift.vTop) * P)).toBeLessThan(1);
    expect(lift.loop.length / P).toBeLessThan(1);
  });
});
