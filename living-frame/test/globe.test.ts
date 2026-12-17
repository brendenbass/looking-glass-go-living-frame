// The snow globe scene's pure parts (src/scene/globeLayout.ts): its settings, the snow's exact
// repeat, the village's place inside the shelf box, and light that makes sense.
import { describe, expect, it } from "vitest";
import { GO_WINDOW, applyUrlOverrides, defaultConfig } from "../src/config";
import {
  BALL,
  FLAKES,
  WINDOW,
  blocked,
  contactOcclusion,
  flakeAt,
  groundHeight,
  groundS,
  irradianceAt,
  loopFrames,
  loopPhase,
  makeFlakes,
  villageFor,
  type Framing,
  type LightEnv,
  type LightSpec,
  type V3,
} from "../src/scene/globeLayout";

function parse(search: string) {
  const cfg = defaultConfig();
  const warnings = applyUrlOverrides(cfg, search);
  return { cfg, warnings };
}

const HALF_W = GO_WINDOW.width / 2;
const flat = (x: number, z: number) => (Math.abs(x) < 99 && z < 99 ? 0.25 : 0);

describe("the snow globe's settings", () => {
  it("are read in offline mode, with defaults", () => {
    const a = parse("?offline=1&scene=globe&framing=shelf&time=day");
    expect(a.warnings).toEqual([]);
    expect(a.cfg.globe).toEqual({ framing: "shelf", time: "day", loopS: 14, flakes: FLAKES.shelf, shown: true, slope: "deep", skiers: true, arriveS: 0, leaveS: 0, lively: false });
    const b = parse("?offline=1&scene=globe");
    expect(b.cfg.globe).toEqual({ framing: "ball", time: "night", loopS: 14, flakes: FLAKES.ball, shown: true, slope: "deep", skiers: true, arriveS: 0, leaveS: 0, lively: false });
    const c = parse("?offline=1&scene=globe&globeLoopS=12.5&flakes=0&globeIn=0");
    expect(c.warnings).toEqual([]);
    expect(c.cfg.globe).toMatchObject({ loopS: 12.5, flakes: 0, shown: false });
  });

  it("refuses bad values (never clamps) and keeps the defaults", () => {
    const { cfg, warnings } = parse("?offline=1&scene=globe&framing=cube&time=dusk&globeLoopS=11&flakes=81&globeIn=2");
    expect(cfg.globe).toEqual({ framing: "ball", time: "night", loopS: 14, flakes: FLAKES.ball, shown: true, slope: "deep", skiers: true, arriveS: 0, leaveS: 0, lively: false });
    expect(warnings).toHaveLength(5);
    for (const bad of ["globeLoopS=16.05", "globeLoopS=abc", "globeLoopS=", "flakes=2.5", "flakes=-1"]) {
      const r = parse(`?offline=1&scene=globe&${bad}`);
      expect(r.warnings, bad).toHaveLength(1);
      expect(r.cfg.globe?.loopS).toBe(14);
    }
  });

  it("does nothing outside offline mode, or without scene=globe", () => {
    const live = parse("?scene=globe&framing=shelf");
    expect(live.cfg.globe).toBeNull();
    expect(live.warnings).toEqual(["ignored scene=globe (offline mode only)", "ignored framing=shelf (offline mode only)"]);
    const kiosk = parse("?kiosk=1&scene=globe");
    expect(kiosk.cfg.globe).toBeNull();
    const noScene = parse("?offline=1&framing=ball");
    expect(noScene.cfg.globe).toBeNull();
    expect(noScene.warnings).toEqual(["ignored framing=ball (needs scene=globe)"]);
    expect(parse("?offline=1&scene=village").warnings).toEqual(["ignored scene=village (use scene=globe or scene=nativity)"]);
  });

  it("leaves the live frame's settings as they were", () => {
    const cfg = defaultConfig();
    expect(cfg.globe).toBeNull();
    expect(cfg.preview).toBeNull();
    expect(parse("?offline=1").cfg.globe).toBeNull();
  });

  it("uses the Go's real window", () => {
    expect(WINDOW.width).toBeCloseTo(GO_WINDOW.width, 12);
    expect(WINDOW.height).toBeCloseTo(GO_WINDOW.height, 12);
  });
});

describe("the snow repeats exactly over the loop", () => {
  for (const framing of ["ball", "shelf"] as Framing[]) {
    for (const loopS of [12, 12.3, 14, 16]) {
      it(`${framing}, ${loopS} s at 30 frames a second`, () => {
        const n = loopFrames(loopS, 30);
        expect(Number.isInteger(n)).toBe(true);
        expect(loopPhase(n / 30, loopS)).toBe(0);
        const flakes = makeFlakes(framing, 40, loopS, flat);
        for (const f of flakes) {
          expect(Number.isInteger(f.falls) && f.falls >= 1).toBe(true);
          expect(Number.isInteger(f.cycles) && f.cycles >= 1).toBe(true);
          // the frame after the loop is the loop's first frame, to the last bit
          expect(flakeAt(f, loopPhase(n / 30, loopS))).toEqual(flakeAt(f, loopPhase(0, loopS)));
          for (let k = 0; k < n; k += 7) {
            const a = flakeAt(f, loopPhase(k / 30, loopS));
            const b = flakeAt(f, loopPhase((k + n) / 30, loopS));
            expect(Math.abs(a.y - b.y) + Math.abs(a.x - b.x) + Math.abs(a.z - b.z) + Math.abs(a.fade - b.fade)).toBeLessThan(1e-9);
          }
        }
      });
    }
  }

  it("the same flakes every run (seeded)", () => {
    expect(makeFlakes("shelf", 10, 14, flat)).toEqual(makeFlakes("shelf", 10, 14, flat));
  });

  it("flakes are slow: under 1 cm/s (the Go cannot play fast particles)", () => {
    for (const framing of ["ball", "shelf"] as Framing[]) {
      for (const f of makeFlakes(framing, 60, 14, flat)) expect((f.falls * (f.top - f.bottom)) / 14).toBeLessThan(1.2);
    }
  });

  it("stay inside the ball, or inside the shelf box behind the glass", () => {
    const R = BALL.radius;
    const [cx, cy, cz] = BALL.centre;
    for (const f of makeFlakes("ball", 60, 14, () => BALL.groundY + 0.2)) {
      for (let k = 0; k < 420; k += 5) {
        const p = flakeAt(f, k / 420);
        expect(Math.hypot(p.x - cx, p.y - cy, p.z - cz) + f.size).toBeLessThan(R);
      }
    }
    for (const f of makeFlakes("shelf", 60, 14, flat)) {
      for (let k = 0; k < 420; k += 5) {
        const p = flakeAt(f, k / 420);
        expect(Math.abs(p.x) + f.size).toBeLessThan(HALF_W);
        expect(p.z + f.size).toBeLessThan(0);
        expect(p.y + f.size).toBeLessThan(GO_WINDOW.height);
      }
    }
  });
});

describe("the village stands inside the shelf box", () => {
  it("shelf framing: between the books, behind the glass, on the snow", () => {
    const v = villageFor("shelf");
    for (const h of [...v.houses, v.church]) {
      expect(Math.abs(h.x) + h.w / 2 + 0.12).toBeLessThan(HALF_W);
      expect(h.z + h.d / 2).toBeLessThan(0);
      expect(groundS(v.ground, h.x, h.z)).toBeLessThan(1);
    }
    for (const t of v.trees) {
      expect(Math.abs(t.x) + t.r).toBeLessThan(HALF_W);
      expect(t.z + t.r).toBeLessThan(0);
    }
    for (const l of v.lamps) expect(l.z).toBeLessThan(0);
    for (const f of v.fences) {
      expect(Math.max(Math.abs(f.x0), Math.abs(f.x1))).toBeLessThan(HALF_W);
      expect(f.z).toBeLessThan(0);
    }
    // the snow is inside the walls and behind the glass
    expect(v.ground.a).toBeLessThan(HALF_W);
    expect(v.ground.cz + v.ground.b).toBeLessThan(0);
    // the steeple, the tallest thing, stays well inside the window
    const c = v.church;
    expect(c.h + c.towerH + c.spire).toBeLessThan(GO_WINDOW.height);
  });

  it("ball framing: the ball and its base on the board, the village on the snow inside the glass", () => {
    const R = BALL.radius;
    const [cx, cy, cz] = BALL.centre;
    expect(Math.abs(cx) + R + 0.3).toBeLessThan(HALF_W);
    expect(cz + BALL.baseBottomR).toBeLessThan(0);
    // the glass sits in the base: its circle at the base's top is narrower than the base
    expect(Math.sqrt(R * R - (cy - BALL.baseH) ** 2)).toBeLessThan(BALL.baseTopR);
    const v = villageFor("ball");
    const [ox, oy, oz] = v.origin;
    const inside = (x: number, y: number, z: number) => Math.hypot(ox + x - cx, oy + y - cy, oz + z - cz) < R - 0.05;
    for (const h of v.houses) {
      for (const sx of [-1, 1]) for (const sz of [-1, 1]) expect(groundS(v.ground, h.x + (sx * h.w) / 2, h.z + (sz * h.d) / 2)).toBeLessThan(1);
      expect(inside(h.x, groundHeight(v.ground, h.x, h.z) + h.h + h.roof, h.z)).toBe(true);
    }
    const c = v.church;
    expect(inside(c.x, groundHeight(v.ground, c.x, c.z) + c.towerH + c.spire, c.z + c.d / 2)).toBe(true);
    for (const t of v.trees) {
      expect(groundS(v.ground, t.x, t.z)).toBeLessThan(1);
      expect(inside(t.x, groundHeight(v.ground, t.x, t.z) + t.h + 0.2, t.z)).toBe(true);
    }
    for (const f of v.fences) for (const x of [f.x0, f.x1]) expect(groundS(v.ground, x, f.z)).toBeLessThan(1);
    // the snow meets the glass
    expect(Math.hypot(v.ground.a, BALL.groundY - cy)).toBeLessThan(R);
  });
});

describe("light that makes sense", () => {
  const box = { min: [-0.5, 0, -0.5] as V3, max: [0.5, 1.5, 0.5] as V3, item: 7 };
  const up: V3 = [0, 1, 0];

  it("by day, shadows fall away from the light", () => {
    const sun: LightSpec = { kind: "dir", dir: [-0.85, 0.36, 0.38], color: [1, 1, 1], soft: 0.07, samples: 12 };
    const env: LightEnv = { sky: [0.1, 0.1, 0.1], ground: [0, 0, 0], lights: [sun], occluders: [box] };
    const cache = new Map<LightSpec, V3[]>();
    const away = irradianceAt([1.4, 0, -0.3], up, 0, env, cache); // beyond the house from the light
    const towards = irradianceAt([-1.4, 0, 0.3], up, 0, env, cache); // between the light and the house
    expect(towards[0]).toBeGreaterThan(0.4);
    expect(away[0]).toBeLessThan(towards[0] * 0.5);
    // a long shadow: still dark three house-heights away
    expect(irradianceAt([3.0, 0, -0.9], up, 0, env, cache)[0]).toBeLessThan(towards[0] * 0.5);
    // and soft: its edge is partly lit
    const edge = irradianceAt([1.4, 0, 0.1], up, 0, env, cache)[0];
    expect(edge).toBeGreaterThan(away[0]);
    expect(edge).toBeLessThan(towards[0]);
  });

  it("at night, a lamp's pool is brightest near it, and shadowed behind a house", () => {
    const lamp: LightSpec = { kind: "point", pos: [-1.2, 1.8, 0], color: [1, 0.6, 0.3], r0: 0.6, range: 3.4, shadow: true, item: 9 };
    const env: LightEnv = { sky: [0, 0, 0], ground: [0, 0, 0], lights: [lamp], occluders: [box] };
    const cache = new Map<LightSpec, V3[]>();
    const near = irradianceAt([-1.2, 0, 0.2], up, 0, env, cache)[0];
    const far = irradianceAt([-1.2, 0, 2.6], up, 0, env, cache)[0];
    const behind = irradianceAt([0.9, 0, 0], up, 0, env, cache)[0];
    expect(near).toBeGreaterThan(far);
    expect(behind).toBe(0);
    // a window's spill lights only what its wall faces
    const win: LightSpec = { kind: "point", pos: [0, 0.6, 0.6], color: [1, 1, 1], r0: 0.4, range: 1.6, facing: [0, 0, 1], shadow: false, item: 7 };
    const env2: LightEnv = { sky: [0, 0, 0], ground: [0, 0, 0], lights: [win], occluders: [] };
    expect(irradianceAt([0, 0, 1.0], up, 0, env2, cache)[0]).toBeGreaterThan(0);
    expect(irradianceAt([0, 0, 0.2], up, 0, env2, cache)[0]).toBe(0);
  });

  it("an item does not shadow itself", () => {
    expect(blocked([0, 0.5, 0.6], [0, 0, -1], 5, [box], 7)).toBe(false);
    expect(blocked([0, 0.5, 0.6], [0, 0, -1], 5, [box], 1)).toBe(true);
  });

  it("the snow darkens softly where it meets a wall", () => {
    const at = contactOcclusion([0.55, 0, 0], [box]);
    const away = contactOcclusion([2, 0, 0], [box]);
    expect(at).toBeLessThan(away);
    expect(at).toBeGreaterThanOrEqual(0.55);
    expect(away).toBeLessThanOrEqual(1);
  });
});
