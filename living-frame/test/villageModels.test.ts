// The village's pieces from Meshy (PLAN-village.md section 6): each data module reads, sits in its
// frame as the village builder's HANDOFF-lively.md asks, keeps its colours linear, and together
// what is placed stays under 50,000 triangles.
import { describe, expect, it } from "vitest";
import { VILLAGE_MODEL_IDS, linHex, loadVillageModel, personParts, recolour, wholeShape, windowOutline, windowTriangles, type VillageModel, type VillageModelId } from "../src/scene/village/villageModels";

const models = {} as Record<VillageModelId, VillageModel>;
for (const id of VILLAGE_MODEL_IDS) models[id] = await loadVillageModel(id);

// how many of each the lively village places (HANDOFF-lively.md: 4 skiers and chairs, 5 climbers, 8 pines, 6 lamps, 2 stations)
const PLACED: Record<VillageModelId, number> = {
  skier: 4, climber: 5, houseRed: 1, houseOchre: 1, houseBlue: 1, church: 1,
  pineSlim: 4, pineBroad: 4, lamp: 6, liftStation: 2, liftChair: 4,
};
const PARTS = ["torso", "head", "upperR", "upperL", "foreR", "foreL", "thighR", "thighL", "shinR", "shinL", "bootR", "bootL"];
type B3 = [number, number, number];
const bounds = (shape: { p: B3[] }[]): { lo: B3; hi: B3 } => {
  const lo: B3 = [Infinity, Infinity, Infinity], hi: B3 = [-Infinity, -Infinity, -Infinity];
  for (const t of shape) for (const q of t.p) for (const k of [0, 1, 2] as const) { lo[k] = Math.min(lo[k], q[k]); hi[k] = Math.max(hi[k], q[k]); }
  return { lo, hi };
};

describe("the village's pieces", () => {
  it("all placed stay under 50,000 triangles", () => {
    const total = VILLAGE_MODEL_IDS.reduce((s, id) => s + models[id].mesh.triangles * PLACED[id], 0);
    expect(total).toBeLessThan(50000);
  });

  it("every colour is linear and every triangle belongs to a named part", () => {
    for (const id of VILLAGE_MODEL_IDS) {
      const m = models[id];
      for (const v of m.mesh.colors) expect(v >= 0 && v <= 1).toBe(true);
      expect(m.parts.rest).toBeUndefined();
    }
  });

  it("the people come in the rig's parts, each limb as long as the code's bone", () => {
    const bones = { skier: { upper: 0.11, fore: 0.1, thigh: 0.13, shin: 0.13 }, climber: { upper: 0.17, fore: 0.16, thigh: 0.19, shin: 0.19 } };
    for (const who of ["skier", "climber"] as const) {
      const m = models[who];
      expect(Object.keys(m.parts).sort()).toEqual([...PARTS].sort());
      for (const [bone, len] of Object.entries(bones[who])) for (const s of "RL") {
        const b = bounds(m.parts[bone + s]!);
        // from its joint (a ball round it, under the limb's thickness) along +y to about the next joint
        expect(b.lo[1]).toBeGreaterThan(-0.07);
        expect(b.lo[1]).toBeLessThan(0);
        expect(b.hi[1]).toBeGreaterThan(len * 0.85);
        expect(b.hi[1]).toBeLessThan(len * 1.9); // the hand's mitten reaches past the hand's middle
        expect(Math.max(-b.lo[0], b.hi[0], -b.lo[2], b.hi[2])).toBeLessThan(0.13); // the climber's are stout on purpose
      }
      // the body is cut level at its hip joints (the seat goes with the thighs, under the balls at the hips), the head sits on its neck
      expect(bounds(m.parts.torso!).lo[1]).toBeCloseTo(0, 2);
      expect(bounds(m.parts.head!).lo[1]).toBeGreaterThan(-0.02);
    }
  });

  it("a person's jacket is recoloured and nothing else", () => {
    const m = models.skier;
    const { both } = personParts(m, { "#ff3b30": "#2fb6ff" });
    const red = linHex("#ff3b30"), blue = linHex("#2fb6ff");
    const isC = (a: number[], c: number[]) => a.every((v, i) => Math.abs(v - c[i]!) < 1e-3);
    const before = m.parts.torso!.filter((t) => isC(t.albedo, red)).length;
    expect(before).toBeGreaterThan(50);
    expect(both.torso!.filter((t) => isC(t.albedo, red)).length).toBe(0);
    expect(both.torso!.filter((t) => isC(t.albedo, blue)).length).toBe(before);
    expect(recolour(m.parts.bootR!, "#ff3b30", "#2fb6ff")).toEqual(m.parts.bootR);
  });

  it("still pieces stand on the middle of their footprint, facing +z, at today's size", () => {
    const today: Partial<Record<VillageModelId, { w?: number; d?: number; h: [number, number] }>> = {
      houseRed: { w: 1.35, d: 1.1, h: [1.6, 2.0] },
      houseOchre: { w: 1.2, d: 1.0, h: [1.5, 2.0] },
      houseBlue: { w: 1.15, d: 0.95, h: [0.9, 1.6] },
      church: { h: [4.0, 4.6] },
      pineSlim: { h: [0.99, 1.01] },
      pineBroad: { h: [0.99, 1.01] },
      lamp: { h: [0.99, 1.01] },
    };
    for (const [id, t] of Object.entries(today) as [VillageModelId, NonNullable<(typeof today)[VillageModelId]>][]) {
      const b = bounds(wholeShape(models[id]));
      expect(b.lo[1]).toBeCloseTo(0, 3);
      expect(b.hi[1]).toBeGreaterThan(t.h[0]);
      expect(b.hi[1]).toBeLessThan(t.h[1]);
      if (t.w) expect(b.hi[0] - b.lo[0]).toBeCloseTo(t.w + 0.16, 2);
      if (t.d) expect(b.hi[2] - b.lo[2]).toBeCloseTo(t.d + 0.16, 2);
      if (id !== "church") expect(Math.abs(b.lo[0] + b.hi[0])).toBeLessThan(0.02);
    }
    // the church's nave is centred, its tower in front
    const c = bounds(wholeShape(models.church));
    expect(c.lo[2]).toBeGreaterThan(-0.9);
    expect(c.hi[2]).toBeGreaterThan(1.3);
  });

  it("the houses list their windows; the lamp its lantern; the snow is a part of its own", () => {
    for (const id of ["houseRed", "houseOchre", "houseBlue", "church"] as const) {
      const w = models[id].windows;
      expect(w.length).toBeGreaterThan(1);
      for (const x of w) {
        expect(Math.hypot(...x.normal)).toBeCloseTo(1, 3);
        expect(x.w).toBeGreaterThan(0.04);
        expect(x.h).toBeGreaterThan(0.04);
      }
    }
    expect(models.houseRed.windows.filter((x) => x.normal[2] > 0.9).length).toBe(2);
    // the ochre house's porch roof has no window; the church's are set by hand: arches and the belfry's glow, none on the spire
    expect(models.houseOchre.windows.every((x) => x.c[2] < 0.5)).toBe(true);
    const ch = models.church.windows;
    expect(ch.map((x) => x.shape).sort()).toEqual(["arch", "arch", "arch", "arch", "arch", "arch", "glow"]);
    expect(Math.max(...ch.map((x) => x.c[1]))).toBeLessThan(2.6);
    expect(models.houseRed.windows.every((x) => x.shape === "square")).toBe(true);
    expect(models.lamp.anchors.lantern![1]).toBeGreaterThan(0.6);
    for (const id of ["houseRed", "houseOchre", "houseBlue", "church", "pineSlim", "pineBroad", "lamp", "liftStation"] as const) expect(models[id].parts.snow!.length).toBeGreaterThan(30);
  });

  it("a pointed arch's outline closes at its top, inside its box", () => {
    const o = windowOutline(0.17, 0.56, "arch");
    const top = o.reduce((a, p) => (p[1] > a[1] ? p : a));
    expect(top[0]).toBeCloseTo(0, 6);
    expect(top[1]).toBeCloseTo(0.28, 6);
    for (const [x, y] of o) {
      expect(Math.abs(x)).toBeLessThanOrEqual(0.085 + 1e-9);
      expect(Math.abs(y)).toBeLessThanOrEqual(0.28 + 1e-9);
    }
    const win = models.church.windows.find((x) => x.shape === "arch" && x.normal[0] > 0.9)!;
    const tris = windowTriangles(win);
    expect(tris.length).toBe(o.length);
    for (const t of tris) for (const p of t) expect(p[0]).toBeCloseTo(win.c[0] + 0.012, 6);
  });

  it("the skier's hat above its white band is the jacket's colour (it changes with the jacket)", () => {
    const skin = linHex("#f0c8a0");
    const head = models.skier.parts.head!;
    const top = Math.max(...head.flatMap((t) => t.p.map((q) => q[1])));
    const crown = head.filter((t) => Math.min(...t.p.map((q) => q[1])) > top - 0.06 && Math.max(...t.p.map((q) => q[1])) < top - 0.02);
    expect(crown.length).toBeGreaterThan(10);
    expect(crown.filter((t) => t.albedo.every((v, i) => Math.abs(v - skin[i]!) < 1e-3)).length).toBe(0);
    const red = linHex("#ff3b30");
    expect(crown.filter((t) => t.albedo.every((v, i) => Math.abs(v - red[i]!) < 1e-3)).length / crown.length).toBeGreaterThan(0.6);
  });

  it("the chair and the station fit the lively village's", () => {
    const seat = bounds(models.liftChair.parts.seat!);
    expect(seat.hi[1]).toBeCloseTo(-0.68 + 0.13, 2); // the low back's top
    expect(seat.lo[0]).toBeCloseTo(-0.23, 2);
    const ch = bounds(wholeShape(models.liftChair));
    expect(ch.hi[1]).toBeLessThan(0.05);
    expect(ch.lo[1]).toBeCloseTo(-0.725, 2);
    const wheel = bounds(models.liftStation.parts.wheel!);
    expect((wheel.hi[0] - wheel.lo[0]) / 2).toBeCloseTo(0.27, 1);
    expect(wheel.hi[1]).toBeCloseTo(0.84, 1);
  });
});
