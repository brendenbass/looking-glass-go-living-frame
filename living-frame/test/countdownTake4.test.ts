// The countdown's fourth take (PLAN-countdown.md, 17 Dec 2026): snow in three layers with gaps, a tree
// that changes as it turns, and the hologram's light on the shelf. The number, the beam, the fades and
// Home 2 are as before (their tests are in programme.test.ts and countdownDeeper.test.ts).
import { describe, expect, it } from "vitest";
import countdown from "../../weather-show/programme-countdown.json";
import { parseProgramme, programmeStateAt } from "../src/scene/showTimeline";
import {
  backFlakeRule, boughTip, byDepth, catchAt, countdownSnow3, flakeLookAt, pairSnow, frontSeenFrom, MIRROR, mirrorMismatchOf, discInside, envelopeAt, flakeAt, frontHalfWidth, garlandPath, numberLightPositions, SHELF_LIGHT, SNOW3, TREE4, treeBaubles, treeBoughs, treeLightDir, treeLights, turnY, type Flake,
} from "../src/scene/countdownLayout";
import { EYE, viewEye } from "../src/scene/nativityLayout";
import { BEAM_TREE, FULL_BEAM, parseWeatherParams, PAIR, pairSlotsY, shortBeamTop, TREE_IN_BEAM } from "../src/scene/weatherLayout";

const TURN_S = 14;
/** The number's turning axis, z (weather.ts WEATHER_LAYOUT.number.z). */
const WEATHER_Z = -0.3;
const DEPTH = parseWeatherParams((k) => new URLSearchParams(countdown.page).get(k)).weather!.snowDepth!;
const snow = countdownSnow3(DEPTH);
const layer = (l: Flake["layer"]) => snow.filter((f) => f.layer === l);
const TAU = Math.PI * 2;
/** Times through one turn, finely. */
const times = Array.from({ length: 701 }, (_, i) => (i * TURN_S) / 700);
/** The countdown's number, from the centre view (cm): about ±2.1 across, from its bottom to its top. */
const TWO_DIGIT_H = 3.175;
const numberTop = pairSlotsY("A", PAIR.A.hi * TWO_DIGIT_H, PAIR.A.lo * TWO_DIGIT_H).top;
const NUMBER_BOX = { x: 2.1, yLo: numberTop - TREE_IN_BEAM.numberShare * TWO_DIGIT_H, yHi: numberTop };

describe("the fourth take's snow: three layers with gaps", () => {
  it("has a few small soft flakes in front at +1.5 to +3.5, 4 or 5 round the number, about two dozen dark ones behind over -1.5 to -7.5", () => {
    const f = layer("front"), m = layer("middle"), b = layer("back");
    expect(f.length).toBeGreaterThanOrEqual(3);
    expect(f.length).toBeLessThanOrEqual(5);
    expect(m.length).toBeGreaterThanOrEqual(4);
    expect(m.length).toBeLessThanOrEqual(5);
    expect(b.length).toBeGreaterThanOrEqual(20);
    expect(b.length).toBeLessThanOrEqual(28);
    for (const x of f) {
      expect(x.z).toBeGreaterThanOrEqual(1.5);
      expect(x.z).toBeLessThanOrEqual(3.5);
      expect(x.soft).toBeGreaterThan(0.5);
      // the owner, 17 Dec, of the village's front snow: "almost too big or distracting": about 60 % of the 0.34 to 0.41 first planned, about half as bright
      expect(x.radius).toBeLessThan(0.26);
      expect(x.light).toBeLessThanOrEqual(0.55);
    }
    for (const x of b) {
      expect(x.z).toBeGreaterThanOrEqual(-7.5);
      expect(x.z).toBeLessThanOrEqual(-1.5);
      // the same soft ring round them as round the flakes in front (the owner's flat snow, 17 Dec)
      expect(x.glow).toBeCloseTo(SNOW3.front.glow, 9);
      expect(x.tint).toBe("dark");
    }
    // the layers do not touch: gaps between them
    const zs = (l: Flake[]) => l.map((x) => x.z);
    expect(Math.min(...zs(f)) - Math.max(...zs(m))).toBeGreaterThan(0.5);
    expect(Math.min(...zs(m)) - Math.max(...zs(b))).toBeGreaterThan(0.5);
    // behind quieter than round the number (without the blue they catch), in front about half as bright
    const meanLight = (l: Flake[]) => l.reduce((a, x) => a + x.light, 0) / l.length;
    expect(meanLight(b) / meanLight(m)).toBeLessThan(0.3);
    expect(meanLight(f) / meanLight(m)).toBeLessThan(0.65);
    // behind, over the whole width
    expect(Math.max(...b.map((x) => x.x)) - Math.min(...b.map((x) => x.x))).toBeGreaterThan(5);
  });

  it("in front: nearer the middle the farther out, and no flake cut by any edge of the window from any view while it shows", () => {
    const f = layer("front");
    const byDepth = [...f].sort((a, b) => a.z - b.z);
    for (let i = 1; i < byDepth.length; i++) expect(Math.abs(byDepth[i]!.x)).toBeLessThanOrEqual(Math.abs(byDepth[i - 1]!.x) + 0.05);
    for (const x of f) {
      expect(Math.abs(x.x) + x.amp + x.radius).toBeLessThan(frontHalfWidth(x.z));
      for (const t of times) {
        const p = flakeAt(x, t, TURN_S);
        if (p.alpha > 0) expect(discInside([p.x, p.y, p.z], x.radius), `front flake at z ${x.z}, t ${t.toFixed(2)}`).toBe(true);
      }
    }
    // it fades in and out inside the window: gone at the ends of its fall
    for (const x of f) {
      expect(flakeAt({ ...x, phase: 0 }, 0, TURN_S).alpha).toBe(0);
      expect(flakeAt({ ...x, phase: 0 }, TURN_S * 0.99999, TURN_S).alpha).toBe(0);
    }
  });

  it("in front: at most 3 in view at once, and beside the number, the tree and the beam, never across them, from the middle views (21 to 44)", () => {
    const seen = (p: [number, number, number], v: number): [number, number, number] => {
      const c = viewEye(v);
      const k = EYE.distance / (EYE.distance - p[2]);
      return [c + (p[0] - c) * k, EYE.y + (p[1] - EYE.y) * k, k];
    };
    // the number at its widest (two digits facing front, its face 0.22 in front of the glass), the tree, the beam's cone
    const things = [
      { what: "number", hw: NUMBER_BOX.x, y0: NUMBER_BOX.yLo, y1: NUMBER_BOX.yHi, z: 0.22 },
      { what: "tree", hw: 1.0, y0: FULL_BEAM.topY, y1: FULL_BEAM.topY + 2.8, z: -0.3 },
    ];
    const beamR = (y: number) => 0.14 + (1.605 - 0.14) * Math.max(0, (y - 0.48) / (FULL_BEAM.topY - 0.48));
    let most = 0;
    for (const t of times) {
      let n = 0;
      for (const x of layer("front")) {
        const p = flakeAt(x, t, TURN_S);
        if (p.alpha <= 0.02) continue;
        n++;
        for (let v = 21; v <= 44; v++) {
          const [X, Y, k] = seen([p.x, p.y, p.z], v);
          const R = x.radius * k;
          for (const o of things) {
            const [OX, , ok] = seen([0, (o.y0 + o.y1) / 2, o.z], v);
            const across = Y + R > o.y0 && Y - R < o.y1 && Math.abs(X - OX) < o.hw * ok + R;
            expect(across, `front flake at z ${x.z} across the ${o.what} from view ${v} at t ${t.toFixed(2)}`).toBe(false);
          }
          const [BX] = seen([0, Y, -0.3], v);
          expect(Y < FULL_BEAM.topY && Math.abs(X - BX) < beamR(Y) + R, `front flake at z ${x.z} across the beam from view ${v}`).toBe(false);
        }
      }
      most = Math.max(most, n);
    }
    expect(most).toBeLessThanOrEqual(3);
  });

  it("behind (the owner's flat snow, 17 Dec): the deeper the larger and softer, dimmer and slower; at least four times its shift per view across; crystals only nearer than -3; none tilts", () => {
    const b = [...layer("back")].sort((p, q) => q.z - p.z);
    const quarter = Math.floor(b.length / 4);
    const near = b.slice(0, quarter), far = b.slice(-quarter);
    const mean = (l: Flake[], g: (x: Flake) => number) => l.reduce((a, x) => a + g(x), 0) / l.length;
    const screenSpeed = (x: Flake) => ((x.yTop - x.yBot) * x.falls) / TURN_S * (EYE.distance / (EYE.distance - x.z));
    const screenSize = (x: Flake) => x.radius * (EYE.distance / (EYE.distance - x.z));
    // the far ones drawn larger on the glass than the near ones, as large as the eye's smear across views asks
    expect(mean(far, screenSize) / mean(near, screenSize)).toBeGreaterThan(1.4);
    for (const x of b) {
      const r = backFlakeRule(x.z, x.radius);
      expect(r.across, `z ${x.z.toFixed(2)}`).toBeGreaterThanOrEqual(4 * r.shiftPerView);
    }
    // about 0.4 cm across at -7.5, 0.2 at -3 (or more)
    expect(backFlakeRule(-7.5, byDepth(SNOW3.back.radius, -7.5)).across).toBeGreaterThan(0.38);
    expect(backFlakeRule(-3, byDepth(SNOW3.back.radius, -3)).across).toBeGreaterThan(0.19);
    expect(mean(near, (x) => x.light) / mean(far, (x) => x.light)).toBeGreaterThan(2.5);
    expect(mean(near, screenSpeed) / mean(far, screenSpeed)).toBeGreaterThan(1.6);
    // nothing behind falls faster to the eye than the flakes in front
    expect(Math.max(...b.map(screenSpeed))).toBeLessThanOrEqual(Math.min(...layer("front").map(screenSpeed)));
    // spread over the whole depth, each at its own: no two layers alike
    expect(Math.max(...b.map((x) => x.z)) - Math.min(...b.map((x) => x.z))).toBeGreaterThan(5.5);
    const zs = b.map((x) => x.z).sort((p, q) => p - q);
    for (let i = 1; i < zs.length; i++) expect(zs[i]! - zs[i - 1]!).toBeGreaterThan(0.02);
    // no column the eye can find
    const xs = b.map((x) => x.x).sort((p, q) => p - q);
    for (let i = 1; i < xs.length; i++) expect(xs[i]! - xs[i - 1]!).toBeGreaterThanOrEqual(SNOW3.back.minApart - 1e-9);
    // six-armed crystals only nearer than -3, turning in their own plane; farther, soft discs, softer the deeper; none tumbles
    for (const x of b) {
      expect(x.tumble).toBe(0);
      if (x.z > SNOW3.back.crystalTo) {
        expect(SNOW3.back.crystalTo).toBeGreaterThanOrEqual(-3.0);
        expect(x.soft).toBe(0);
        expect(Math.abs(x.spinTurns)).toBeGreaterThanOrEqual(1);
      } else {
        expect(x.soft).toBeGreaterThan(1);
      }
      expect(x.catchLight).toBeGreaterThan(0);
    }
    const discs = b.filter((x) => x.soft > 1).sort((p, q) => q.z - p.z);
    for (let i = 1; i < discs.length; i++) expect(discs[i]!.soft).toBeGreaterThanOrEqual(discs[i - 1]!.soft);
    // they catch the number's blue near it, little away from it
    expect(catchAt(1.2) / catchAt(5)).toBeGreaterThan(3);
  });

  it("every flake (all layers, and the snow day's) is drawn as tall as it is wide (0.9 to 1.1) in every view and frame", () => {
    for (const x of [...countdownSnow3(0.8), ...pairSnow()]) {
      for (let k = 0; k <= 84; k++) {
        const w = flakeLookAt(x, (k * TURN_S) / 84, TURN_S).width;
        // drawn as a quad facing each view: its height is its radius, its width its radius times w
        expect(1 / w).toBeGreaterThanOrEqual(0.9);
        expect(1 / w).toBeLessThanOrEqual(1.1);
      }
    }
  });


  it("closes exactly over the staying clip's turn: every flake's place, fade, turn and tumble come back a turn later", () => {
    for (const x of snow) {
      expect(Number.isInteger(x.falls)).toBe(true);
      expect(Number.isInteger(x.cycles)).toBe(true);
      expect(Number.isInteger(x.tumble)).toBe(true);
      expect(Number.isInteger(x.spinTurns)).toBe(true);
      for (const t of [0, 1.3, 5.55, 7, 9.9, 13.2]) {
        const a = flakeAt(x, t, TURN_S), b = flakeAt(x, t + TURN_S, TURN_S);
        expect(b.x).toBeCloseTo(a.x, 9);
        expect(b.y).toBeCloseTo(a.y, 9);
        expect(b.alpha).toBeCloseTo(a.alpha, 9);
        const la = flakeLookAt(x, t, TURN_S), lb = flakeLookAt(x, t + TURN_S, TURN_S);
        expect(lb.width).toBeCloseTo(la.width, 9);
        expect(Math.cos(lb.spin)).toBeCloseTo(Math.cos(la.spin), 9);
        expect(Math.sin(lb.spin)).toBeCloseTo(Math.sin(la.spin), 9);
      }
    }
  });

  it("the middle layer is take 3's flakes at the script's depth (0.8 cm), fewer", () => {
    const zs = [...new Set(layer("middle").map((x) => x.z))].sort((a, b) => a - b);
    expect(zs[0]).toBeCloseTo(-0.8, 9);
    expect(zs[1]).toBe(0);
    expect(zs[2]).toBeCloseTo(0.667, 3);
  });
});

describe("the fourth take's tree: it changes as it turns", () => {
  const boughs = treeBoughs();
  const k = TREE_IN_BEAM.treeH / BEAM_TREE.refH;
  const beamTopR = shortBeamTop({ y: 8.053, r: 2.319 }, 0.48).r;

  it("has 7 to 9 separate boughs on each tier, uneven, with gaps that show the dark inside", () => {
    TREE4.tiers.forEach(([R, H], t) => {
      const on = boughs.filter((b) => b.tier === t);
      expect(on.length).toBeGreaterThanOrEqual(7);
      expect(on.length).toBeLessThanOrEqual(9);
      // the boughs' widths at their broadest, round the tier there, leave gaps (at least 20 % open)
      const room = on.reduce((a, b) => a + b.width / (0.62 * b.length), 0);
      expect(room).toBeLessThan(0.8 * TAU);
      // uneven: lengths and droops differ
      const ls = on.map((b) => b.length / R);
      expect(Math.max(...ls) - Math.min(...ls)).toBeGreaterThan(0.12);
      const ds = on.map((b) => b.tipY);
      expect(Math.max(...ds) - Math.min(...ds)).toBeGreaterThan(0.08 * H);
      // not evenly spaced
      const as = on.map((b) => ((b.angle % TAU) + TAU) % TAU).sort((a, b) => a - b);
      const gaps = as.map((a, i) => ((as[(i + 1) % as.length]! - a + TAU) % TAU));
      expect(Math.max(...gaps) - Math.min(...gaps)).toBeGreaterThan(0.1);
    });
    expect(TREE4.core).toBeLessThan(0.6);
    expect(TREE4.coreShade).toBeLessThan(0.5);
  });

  it("stands as before: inside the beam's top, under the star, as tall", () => {
    for (const b of boughs) {
      const tip = boughTip(b);
      expect(Math.hypot(tip[0], tip[2]) * k).toBeLessThan(beamTopR);
      expect(tip[1]).toBeGreaterThan(-0.15);
      expect(b.rootTop).toBeLessThan(BEAM_TREE.star.y);
    }
    for (const l of treeLights(boughs)) expect((Math.hypot(l[0], l[2]) + 0.06) * k).toBeLessThan(beamTopR);
    const [, , top] = TREE4.leader as readonly number[];
    expect(top!).toBeLessThan(BEAM_TREE.star.y);
    expect(top!).toBeGreaterThan(BEAM_TREE.star.y - BEAM_TREE.star.outer);
    // the star (unchanged) still tops it: the same height as before
    expect((BEAM_TREE.star.y + BEAM_TREE.star.outer) * k).toBeCloseTo(2.758, 2);
    // its foot on the beam's top
    expect(FULL_BEAM.topY).toBe(5.57);
  });

  it("has its 14 lights at bough tips, baubles under others, and a garland that winds down round it, behind as well as in front", () => {
    const lights = treeLights(boughs);
    expect(lights.length).toBe(14);
    const tips = boughs.map(boughTip);
    for (const l of lights) expect(Math.min(...tips.map((p) => Math.hypot(p[0] - l[0], p[1] - l[1], p[2] - l[2])))).toBeLessThan(0.15);
    // at uneven heights
    expect(new Set(lights.map((l) => l[1].toFixed(2))).size).toBeGreaterThan(10);
    const baubles = treeBaubles(boughs);
    expect(baubles.length).toBe(TREE4.baubles);
    expect(new Set(baubles.map((b) => b.color)).size).toBe(3);
    const g = garlandPath();
    let turned = 0;
    for (let i = 1; i < g.length; i++) {
      const a0 = Math.atan2(g[i - 1]![0], g[i - 1]![2]), a1 = Math.atan2(g[i]![0], g[i]![2]);
      turned += Math.atan2(Math.sin(a1 - a0), Math.cos(a1 - a0));
    }
    expect(Math.abs(turned) / TAU).toBeGreaterThan(1.5);
    expect(g.some((p) => p[2] < -0.3)).toBe(true);
    expect(g.some((p) => p[2] > 0.3)).toBe(true);
    expect(g[0]![1]).toBeGreaterThan(g[g.length - 1]![1]);
    // it rests on the boughs (where it sags past a tier's foot, on the tier above's tips)
    for (const p of g) expect(Math.hypot(p[0], p[2])).toBeLessThan(Math.max(envelopeAt(p[1]), envelopeAt(p[1] + 0.06)) + 0.12);
  });

  it("looks different at every 30 degrees: its outline (the bough tips seen from the front) is not the same from one step to the next", () => {
    const outline = (yaw: number) =>
      TREE4.tiers.map((_, t) => {
        const xs = boughs.filter((b) => b.tier === t).map((b) => turnY(boughTip(b), yaw)[0]);
        return [Math.min(...xs), Math.max(...xs)];
      });
    for (let s = 0; s < 12; s++) {
      const a = outline(-30 * s), b = outline(-30 * (s + 1));
      const change = a.reduce((sum, [lo, hi], t) => sum + Math.abs(lo! - b[t]![0]!) + Math.abs(hi! - b[t]![1]!), 0);
      expect(change, `${30 * s} to ${30 * (s + 1)} degrees`).toBeGreaterThan(0.08);
    }
  });

  it("is lit from one fixed side (the left) while it turns", () => {
    const L = treeLightDir();
    expect(Math.hypot(...L)).toBeCloseTo(1, 9);
    expect(L[0]).toBeLessThan(-0.7);
    expect(TREE4.ambient).toBeLessThan(0.3);
  });

  it("turns with the number the other way and closes over the staying clip (the turn itself: countdownDeeper.test.ts)", () => {
    const tl = parseProgramme(countdown, TURN_S);
    const yaw = (f: number) => programmeStateAt(tl, (tl.cycleFrames + f) / tl.fps).state.yawDeg;
    const pts = (f: number) => boughs.map((b) => turnY(boughTip(b), -yaw(f)).map((v) => v.toFixed(9)).join(","));
    expect(pts(1050)).toEqual(pts(630));
  });
});

describe("the fourth take's light on the shelf", () => {
  it("comes from the number's two faces and the tree, and is strong enough to see (tuned on stills to grey 56 to 80 on the books)", () => {
    expect(SHELF_LIGHT.number.intensity).toBeGreaterThan(0);
    expect(SHELF_LIGHT.tree.intensity).toBeGreaterThan(0);
    expect(SHELF_LIGHT.warm.intensity).toBeGreaterThan(0);
    // blue from the number, green from the tree, warm from its lights
    expect(SHELF_LIGHT.number.color[2]).toBeGreaterThan(SHELF_LIGHT.number.color[0]!);
    expect(SHELF_LIGHT.tree.color[1]).toBeGreaterThan(SHELF_LIGHT.tree.color[0]!);
    expect(SHELF_LIGHT.warm.color[0]).toBeGreaterThan(SHELF_LIGHT.warm.color[2]!);
  });

  it("the face turned to a book lights it more: the number's two lights swing toward the books as it turns", () => {
    const c: [number, number, number] = [0, 10, -0.3];
    const [a0, b0] = numberLightPositions(c, 0);
    expect(a0[0]).toBeCloseTo(0, 9);
    expect(a0[2]).toBeGreaterThan(c[2]);
    expect(b0[2]).toBeLessThan(c[2]);
    const [a90, b90] = numberLightPositions(c, 90);
    expect(a90[0]).toBeCloseTo(SHELF_LIGHT.number.offset, 9);
    expect(b90[0]).toBeCloseTo(-SHELF_LIGHT.number.offset, 9);
    // the same after a whole turn: the loop closes
    const [a360] = numberLightPositions(c, 360);
    for (let i = 0; i < 3; i++) expect(a360[i]).toBeCloseTo(a0[i]!, 9);
  });

  it("is nothing at Home 2: what is shown is gone there (the lights fade with it; weather.ts hides them at 0)", () => {
    const tl = parseProgramme(countdown, TURN_S);
    for (const f of [0, 420, 1260]) expect(programmeStateAt(tl, (tl.cycleFrames + f) / tl.fps).state.digits).toBe(0);
  });
});

describe("the fourth take: settings", () => {
  it("snowDepth stands with snow=0 (a still without the snow), and is still refused without a countdown", () => {
    const p = (q: string) => parseWeatherParams((k) => new URLSearchParams(q).get(k));
    expect(p("weather=1&count=8&tree=beam&snow=0&snowDepth=0.8").warnings).toEqual([]);
    expect(p("weather=1&snowDepth=0.8").warnings[0]).toMatch(/only with count/);
  });
});

describe("the fifth take: the number is one solid turning about its own middle", () => {
  it("measures a number against its mirror: a symmetric outline is its own mirror, an uneven one is not", () => {
    const w = 20, h = 10;
    const ring = new Uint8Array(w * h);
    for (let y = 2; y < 8; y++) for (let x = 3; x < 17; x++) ring[y * w + x] = x < 6 || x > 13 || y < 4 || y > 5 ? 1 : 0;
    expect(mirrorMismatchOf(ring, w, h)).toBe(0);
    const seven = new Uint8Array(w * h);
    for (let x = 3; x < 17; x++) seven[2 * w + x] = 1;
    for (let y = 3; y < 9; y++) seven[y * w + 16 - y] = 1;
    expect(mirrorMismatchOf(seven, w, h)).toBeGreaterThan(MIRROR.same);
  });

  it("each view changes from the front text to the back one at its own moment, when its eye is edge-on to the number", () => {
    const centre: [number, number] = [0, WEATHER_Z];
    for (const v of [0, 8, 33, 57, 65]) {
      const eye: [number, number] = [viewEye(v), EYE.distance];
      let changed: number | null = null;
      for (let yaw = 0; yaw <= 180; yaw += 0.25) {
        if (frontSeenFrom(eye, centre, yaw) !== frontSeenFrom(eye, centre, 0)) {
          changed = yaw;
          break;
        }
      }
      // edge-on for that eye: its direction from the number is at right angles to the faces
      const edgeOn = 90 + (Math.atan2(eye[0] - centre[0], eye[1] - centre[1]) * 180) / Math.PI;
      expect(changed, `view ${v}`).not.toBeNull();
      expect(Math.abs(changed! - edgeOn), `view ${v}`).toBeLessThan(0.3);
    }
    // views 0 and 65 change over far apart (the cone is 54 degrees wide)
    const at = (v: number) => {
      for (let yaw = 0; yaw <= 180; yaw += 0.25) if (!frontSeenFrom([viewEye(v), EYE.distance], [0, WEATHER_Z], yaw)) return yaw;
      return NaN;
    };
    expect(at(65) - at(0)).toBeGreaterThan(45);
  });
});
