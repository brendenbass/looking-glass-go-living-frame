// The nativity's depth version (PLAN-nativity.md, "The depth pass"; `nativityDepth=full`): today's
// scene unchanged by default, the depth layout's planned layers, nothing in front of the glass cut
// by the window from any view, the Holy Family never hidden by what is in front, every person's
// head and upper body seen, feet on the ground, and the star's light following it.
import { describe, expect, it } from "vitest";
import { applyUrlOverrides, defaultConfig } from "../src/config";
import { loopPhase, smoothstep, type V3 } from "../src/scene/globeLayout";
import {
  BACK_Z,
  BETHLEHEM,
  CHILD,
  EYE,
  FIGURES,
  FRONT_BOTTOM,
  FULL_DEPTH,
  HILL,
  LEVELS,
  LIGHTS,
  MANGER,
  MOTION,
  STABLE,
  STAR,
  TODAY,
  WINDOW,
  angelSweepAt,
  flickerAt,
  layoutFor,
  makeHill,
  motionAt,
  nativityViewAt,
  moundsHeight,
  viewEye,
  type NativityLayout,
} from "../src/scene/nativityLayout";
import { NativityScene } from "../src/scene/nativity";
import { useFigures } from "../src/scene/figures/modelled";
import { DEFAULT_FIGURES } from "../src/scene/figures/figureParams";
import { viewCounts } from "./viewRaster";

const HALF_W = WINDOW.width / 2;

function parse(search: string) {
  const cfg = defaultConfig();
  const warnings = applyUrlOverrides(cfg, search);
  return { cfg, warnings };
}

/** FNV-1a over bytes. */
function fnv(bytes: Uint8Array): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return (h >>> 0).toString(16);
}

interface Geo { getAttribute(n: string): { array: Float32Array }; getIndex(): { array: Uint32Array | Uint16Array }; attributes: Record<string, { array: Float32Array }> }
interface Built { name: string; isMesh?: boolean; isPointLight?: boolean; geometry: Geo; material: { vertexShader: string; fragmentShader: string }; position: { x: number; y: number; z: number }; intensity: number }

/** Every attribute, index and shader of both meshes, and the shelf's lights: hashed. */
function fingerprint(scene: NativityScene): Record<string, string> {
  const out: Record<string, string> = {};
  const bytes = (a: ArrayBufferView) => new Uint8Array(a.buffer, a.byteOffset, a.byteLength);
  scene.group.traverse((o) => {
    const m = o as unknown as Built;
    if (m.isMesh) {
      for (const [k, a] of Object.entries(m.geometry.attributes)) out[`${m.name}.${k}`] = fnv(bytes(a.array));
      out[`${m.name}.index`] = fnv(bytes(m.geometry.getIndex().array));
      out[`${m.name}.vs`] = fnv(new TextEncoder().encode(m.material.vertexShader));
      out[`${m.name}.fs`] = fnv(new TextEncoder().encode(m.material.fragmentShader));
    }
    if (m.isPointLight) out[`light.${m.position.x},${m.position.y},${m.position.z}`] = String(m.intensity);
  });
  return out;
}

/**
 * Today's scene as built at commit f72e43d (15 Dec 2026, before the depth pass), the day it is in
 * the daily programme: the same hashes mean the same mesh, light, shaders and shelf lights, to the
 * byte.
 */
const TODAY_AT_F72E43D: Record<string, string> = {
  "nativity-solid.position": "dcb245f9", "nativity-solid.normal": "1af5a78b", "nativity-solid.color": "c991f988", "nativity-solid.aStar": "c78edc8",
  "nativity-solid.aLantern": "c6f83ff3", "nativity-solid.aManger": "9a7f42d4", "nativity-solid.aEmit": "4a04a425", "nativity-solid.aEmitMode": "59ba86bd",
  "nativity-solid.aPart": "3f1a8ba2", "nativity-solid.aAxis": "362e2742", "nativity-solid.aRise": "b5b764a2", "nativity-solid.aRise2": "812ce6ec",
  "nativity-solid.aBase": "74532503", "nativity-solid.aStarFree": "838c62aa", "nativity-solid.index": "47745906", "nativity-solid.vs": "842a920e",
  "nativity-solid.fs": "cf388e3f", "nativity-glows.position": "40915ba5", "nativity-glows.aCorner": "f62eb545", "nativity-glows.aSize": "76fcb85",
  "nativity-glows.aColor": "f3841ab5", "nativity-glows.aMode": "1d2ca77d", "nativity-glows.index": "a1697625", "nativity-glows.vs": "64ef7698",
  "nativity-glows.fs": "d2270225", "light.-0.1,10.8,0.2": "38", "light.1.4,1.74,-0.14": "1.7503987666484768",
};

describe("the depth setting, and today's scene by default", () => {
  it("nativityDepth=full asks for the depth version; today (or nothing) leaves the config as it was; anything else is refused", () => {
    expect(parse("?offline=1&scene=nativity&nativityDepth=full").cfg.nativity).toEqual({ loopS: 16, shown: true, arriveS: 0, leaveS: 0, depth: "full" });
    for (const q of ["?offline=1&scene=nativity", "?offline=1&scene=nativity&nativityDepth=today"]) {
      const r = parse(q);
      expect(r.warnings, q).toEqual([]);
      expect(r.cfg.nativity, q).toEqual({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 });
    }
    const bad = parse("?offline=1&scene=nativity&nativityDepth=deep");
    expect(bad.warnings).toEqual(["ignored nativityDepth=deep (use today or full)"]);
    expect(bad.cfg.nativity).toEqual({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 });
    expect(parse("?offline=1&nativityDepth=full").warnings).toEqual(["ignored nativityDepth=full (needs scene=nativity)"]);
    // the library's own depth setting (depthiness) is untouched
    expect(parse("?offline=1&scene=nativity&nativityDepth=full&depth=1").cfg.lookingGlass.depthiness).toBe(1);
  });

  it("the default layout is today's, made of today's constants", () => {
    expect(layoutFor(undefined)).toBe(TODAY);
    expect(layoutFor("today")).toBe(TODAY);
    expect(layoutFor("full")).toBe(FULL_DEPTH);
    expect(TODAY.figures).toBe(FIGURES);
    expect(TODAY.hill).toBe(HILL);
    expect(TODAY.levels).toBe(LEVELS);
    expect(TODAY.bethlehem).toBe(BETHLEHEM);
    expect(TODAY.lights.star).toBe(LIGHTS.star);
    expect(TODAY.stable).toEqual({ ...STABLE, ground: 0 });
    expect(TODAY.star).toEqual({ ...STAR, glow: 2.0 });
    expect(TODAY.tongue).toBeNull();
  });

  it("today's scene is built byte for byte as at f72e43d, by default and when asked for by name", async () => {
    await useFigures(DEFAULT_FIGURES);
    expect(fingerprint(NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 }))).toEqual(TODAY_AT_F72E43D);
    expect(fingerprint(NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0, depth: "today" }))).toEqual(TODAY_AT_F72E43D);
    expect(fingerprint(NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0, depth: "full" }))).not.toEqual(TODAY_AT_F72E43D);
    await useFigures(DEPTH_FIGURES);
  });

  it("the depth version takes Meshy's cast unless the address says otherwise (all but the ox and the donkey, as figures=meshy); today's keeps its own", () => {
    const meshy = parse("?offline=1&scene=nativity&figures=meshy").cfg.figures;
    expect(parse("?offline=1&scene=nativity&nativityDepth=full").cfg.figures).toEqual(meshy);
    expect(meshy.ox).toBe("code");
    expect(meshy.angel).toBe("meshy");
    expect(parse("?offline=1&scene=nativity&nativityDepth=full&mary=code").cfg.figures).toEqual({ ...meshy, mary: "code" });
    expect(parse("?offline=1&scene=nativity&nativityDepth=full&figures=code").cfg.figures).toEqual(DEFAULT_FIGURES);
    expect(parse("?offline=1&scene=nativity").cfg.figures).toEqual(DEFAULT_FIGURES);
    expect(parse("?offline=1&scene=nativity&mary=meshy").cfg.figures).toEqual({ ...DEFAULT_FIGURES, mary: "meshy" });
  });
});

// ---------------------------------------------------------------------------------------------
// The depth version as built
// ---------------------------------------------------------------------------------------------

const L: NativityLayout = FULL_DEPTH;
const DEPTH_FIGURES = parse("?offline=1&scene=nativity&nativityDepth=full").cfg.figures;
// as the page draws it: with Meshy's cast (FULL_DEPTH.modelled)
await useFigures(DEPTH_FIGURES);
const scene = NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0, depth: "full" });
const d = scene.describe();
const item = (id: string) => {
  const i = d.items.find((x) => x.id === id);
  if (!i) throw new Error(`nothing built as ${id}`);
  return i;
};
const fig = (id: string) => {
  const f = L.figures.find((x) => x.id === id);
  if (!f) throw new Error(`no figure ${id}`);
  return f;
};
const solid = scene.group.children.find((o) => o.name === "nativity-solid") as unknown as { geometry: Geo };
const glowMesh = scene.group.children.find((o) => o.name === "nativity-glows") as unknown as { geometry: Geo };
const P = solid.geometry.getAttribute("position").array;
const IDX = solid.geometry.getIndex().array;
const mesh = { pos: P, idx: IDX };
const PART = solid.geometry.getAttribute("aPart").array;
const AXIS = solid.geometry.getAttribute("aAxis").array;
const k = (z: number) => EYE.distance / (EYE.distance - z);
const onGlass = (p: V3, v: number): [number, number] => {
  const c = viewEye(v);
  return [c + (p[0] - c) * k(p[2]), EYE.y + (p[1] - EYE.y) * k(p[2])];
};
/** The turn of v about the unit axis by a (radians), as the shader's `turn`. */
const turnAbout = (v: V3, ax: V3, a: number): V3 => {
  const c = Math.cos(a), s2 = Math.sin(a), d2 = ax[0] * v[0] + ax[1] * v[1] + ax[2] * v[2];
  const cr: V3 = [ax[1] * v[2] - ax[2] * v[1], ax[2] * v[0] - ax[0] * v[2], ax[0] * v[1] - ax[1] * v[0]];
  return [v[0] * c + cr[0] * s2 + ax[0] * d2 * (1 - c), v[1] * c + cr[1] * s2 + ax[1] * d2 * (1 - c), v[2] * c + cr[2] * s2 + ax[2] * d2 * (1 - c)];
};
const ANGEL = L.figures.find((f) => f.kind === "angel")!;
const PIVOT: V3 = [ANGEL.x, (ANGEL.y ?? 0) + 0.5 * ANGEL.height, ANGEL.z];
/** The angel's round at phase ph applied to a point (and to its base), as the shader does it. */
const swept = (q: V3, ph: number): V3 => {
  const pose = angelSweepAt(L.angelSweep!, ph), r = pose.rot;
  const d: V3 = [q[0] - PIVOT[0], q[1] - PIVOT[1], q[2] - PIVOT[2]];
  return [PIVOT[0] + r[0]! * d[0] + r[1]! * d[1] + r[2]! * d[2] + pose.move[0], PIVOT[1] + r[3]! * d[0] + r[4]! * d[1] + r[5]! * d[2] + pose.move[1], PIVOT[2] + r[6]! * d[0] + r[7]! * d[1] + r[8]! * d[2] + pose.move[2]];
};
/** Where vertex i of a mesh is at loop phase ph (the star turning and swelling, the angel's bob, wings and round), before any arriving. */
const posedAt = (pos: ArrayLike<number>, part: ArrayLike<number>, axis: ArrayLike<number>, i: number, ph: number): V3 => {
  const m = motionAt(ph, L.light);
  const p: V3 = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
  const pi = part[i * 4]!, pv: V3 = [part[i * 4 + 1]!, part[i * 4 + 2]!, part[i * 4 + 3]!];
  const rel: V3 = [p[0] - pv[0], p[1] - pv[1], p[2] - pv[2]];
  if (pi === 1) {
    const q = turnAbout(rel, [0, 0, 1], m.starAngle);
    return [pv[0] + q[0] * m.starScale, pv[1] + q[1] * m.starScale, pv[2] + q[2] * m.starScale];
  }
  if (pi === 2) return swept([p[0], p[1] + m.angelLift, p[2]], ph);
  if (pi === 3) {
    const q = turnAbout(rel, [axis[i * 3]!, axis[i * 3 + 1]!, axis[i * 3 + 2]!], m.wing);
    return swept([pv[0] + q[0], pv[1] + q[1] + m.angelLift, pv[2] + q[2]], ph);
  }
  return p;
};
const PERSONS = ["mary", "joseph", "angel", "shepherd-kneeling", "shepherd-standing", "king-gold", "king-frankincense", "king-myrrh"];

describe("the depth version's layers (PLAN-nativity.md, the depth pass)", () => {
  it("in front of the glass: the star (+2.8 to +3.2) and the angel's round (+0.8 to +2.8) only; no tongue; the stable's front edge under +0.1", () => {
    // still things in front no farther out than about +3 (W0b)
    expect(L.star.z).toBeGreaterThanOrEqual(2.8);
    expect(L.star.z).toBeLessThanOrEqual(3.2);
    expect(L.star.outer).toBe(STAR.outer); // at its present size
    expect(Math.abs(L.star.x)).toBeLessThan(0.3); // in the middle
    // the angel goes round from about +0.8 out to about +2.8 and back
    const zs = Array.from({ length: 64 }, (_, k) => fig("angel").z + angelSweepAt(L.angelSweep!, k / 64).move[2]);
    expect(Math.min(...zs)).toBeCloseTo(0.8, 2);
    expect(Math.max(...zs)).toBeCloseTo(2.8, 1);
    expect(L.tongue).toBeNull();
    expect(L.strawHeap).toBeNull();
    for (const i of d.items) {
      if (i.id === "star" || i.id === "angel") continue;
      expect(i.bounds.max[2], `${i.id} in front of the glass`).toBeLessThanOrEqual(0.1);
    }
    for (const f of L.figures) if (f.kind !== "angel") expect(f.z, f.id).toBeLessThan(0);
  });

  it("at the glass: the stable at the window's foot, its front posts on the glass, it and the Holy Family 1.2 to 1.3 times today's, the Child, Mary and Joseph near its front", () => {
    const S = L.stable;
    expect(S.ground).toBe(0);
    // the front posts' front faces on the glass, the thatch's front edge just past it
    expect(Math.abs(S.zFront + S.post / 2)).toBeLessThan(0.01);
    expect(S.zFront + S.overhangFront).toBeGreaterThan(0);
    expect(S.zFront + S.overhangFront).toBeLessThanOrEqual(0.1);
    const k = (S.x1 - S.x0) / (STABLE.x1 - STABLE.x0);
    expect(k).toBeGreaterThanOrEqual(1.2);
    expect(k).toBeLessThanOrEqual(1.3);
    for (const key of ["eave", "ridge", "post", "thatch", "floor"] as const) expect(S[key] / STABLE[key], key).toBeCloseTo(k, 9);
    expect((S.zFront - S.zBack) / (STABLE.zFront - STABLE.zBack)).toBeCloseTo(k, 9);
    expect(S.detail).toBeCloseTo(k, 9);
    expect(L.manger.length / MANGER.length).toBeCloseTo(k, 9);
    for (const id of ["mary", "joseph", "child", "ox", "donkey"]) {
      const a = fig(id), b = FIGURES.find((f) => f.id === id)!;
      expect(a.scale, id).toBeCloseTo(k, 9);
      expect(a.height, id).toBe(b.height);
      if (id !== "child") expect(a.y, id).toBeCloseTo(S.ground + S.floor, 9);
    }
    // the Child, Mary and Joseph near the front, where the Go is sharpest; the ox and the donkey behind them
    for (const id of ["mary", "joseph", "child"]) {
      expect(fig(id).z, id).toBeLessThanOrEqual(-0.1);
      expect(fig(id).z, id).toBeGreaterThanOrEqual(-0.7);
    }
    for (const id of ["ox", "donkey"]) expect(fig(id).z, id).toBeLessThan(Math.min(fig("mary").z, fig("joseph").z, fig("child").z) - 0.4);
    expect(L.child.y).toBeCloseTo(CHILD.y * k, 9);
  });

  it("behind: the near ridge beside the stable 1.75 to 1.95 back (behind its back wall between), the middle one about 3.2, then Bethlehem's hill with open space before it, the town no deeper than about 6.5", () => {
    const M = L.hill.mounds!;
    expect(M.length).toBe(4);
    const crestZ = (i: number, x: number) => {
      const pts = M[i]!.crestZ;
      let best = pts[0]!;
      for (const p of pts) if (Math.abs(p[0] - x) < Math.abs(best[0] - x)) best = p;
      return best[1];
    };
    const S = L.stable;
    // (at the right a little deeper, so the second wise man stands above the first's crown)
    for (const x of [-3.8, -3.0, 3.0, 3.8]) {
      expect(crestZ(0, x)).toBeLessThanOrEqual(-1.4);
      expect(crestZ(0, x)).toBeGreaterThanOrEqual(-2.0);
    }
    for (const x of [-1.2, 0.3, 1.6]) expect(crestZ(0, x)).toBeLessThan(S.zBack - 0.25);
    for (const x of [-3.8, -2.2, -0.6, 0.9, 2.4, 3.8]) {
      expect(crestZ(1, x)).toBeLessThanOrEqual(-2.9);
      expect(crestZ(1, x)).toBeGreaterThanOrEqual(-3.5);
    }
    const hill = makeHill(L);
    // along the sides, where the ridges show beside the stable: crest, valley, crest, valley, the town's hill
    for (const x of [-3.3, -3.0, 3.0, 3.3]) {
      const at = (z: number) => hill.raw(x, z);
      const c1 = Math.max(...[-1.6, -1.7, -1.8, -1.9, -2.0].map(at));
      const v1 = Math.min(...[-2.4, -2.5, -2.6].map(at));
      const c2 = Math.max(...[-3.0, -3.1, -3.2, -3.3, -3.4].map(at));
      const v2 = Math.min(...[-3.9, -4.0, -4.1, -4.2].map(at));
      const town = at(-5.6);
      expect(v1, `x ${x}: the first valley below the near crest`).toBeLessThan(c1 - 0.4);
      expect(c2, `x ${x}: the middle ridge above the near one`).toBeGreaterThan(c1 + 1.2);
      expect(v2, `x ${x}: open space before the town`).toBeLessThan(c2 - 1.0);
      expect(town, `x ${x}: the town's hill above the middle ridge`).toBeGreaterThan(c2 + 0.5);
    }
    for (const h of L.bethlehem) {
      expect(h.z - h.d / 2).toBeGreaterThanOrEqual(BACK_Z);
      expect(h.z).toBeLessThanOrEqual(-5.5);
      expect(h.z).toBeGreaterThanOrEqual(-6.6);
    }
    for (const p of L.palms) expect(p.z).toBeLessThanOrEqual(-5.0);
  });

  it("no two level patches overlap: the side groups' levels, the stable's, the houses'", () => {
    const S = L.stable, mid = (S.x0 + S.x1) / 2, sw = S.x1 - S.x0 + 0.5, sz = (S.zFront + S.zBack) / 2 - 0.05, sd = S.zFront - S.zBack + 0.45;
    const rects = [
      ...L.levels.map((l) => ({ id: l.id, x0: l.x0, x1: l.x1, z0: l.z0, z1: l.z1 })),
      { id: "stable", x0: mid - sw / 2, x1: mid + sw / 2, z0: sz - sd / 2, z1: sz + sd / 2 },
      ...L.bethlehem.map((h, i) => ({ id: `house-${i + 1}`, x0: h.x - (h.w + 0.3) / 2, x1: h.x + (h.w + 0.3) / 2, z0: h.z - (h.d + 0.3) / 2, z1: h.z + (h.d + 0.3) / 2 })),
    ];
    for (let a = 0; a < rects.length; a++) for (let b = a + 1; b < rects.length; b++) {
      const A = rects[a]!, B = rects[b]!;
      if (A.id.startsWith("house") && B.id.startsWith("house")) continue;
      expect(Math.min(A.x1, B.x1) > Math.max(A.x0, B.x0) && Math.min(A.z1, B.z1) > Math.max(A.z0, B.z0), `${A.id} and ${B.id}`).toBe(false);
    }
    for (const f of L.figures) {
      if (!f.level) continue;
      const l = L.levels.find((x) => x.id === f.level)!;
      expect(f.x > l.x0 && f.x < l.x1 && f.z > l.z0 && f.z < l.z1, f.id).toBe(true);
    }
  });

  it("the third wise man and the camel are drawn at half size beside the town, clear of the angel from every view 8 to 57", () => {
    for (const id of ["king-myrrh", "camel"]) {
      expect(fig(id).scale, id).toBe(0.5);
      const b = item(id).bounds;
      // no taller than the town's houses beside them
      expect(b.max[1] - b.min[1], id).toBeLessThan(Math.max(...L.bethlehem.map((h) => h.h)) + 0.2);
    }
    const parts = [[item("king-myrrh").verts!], [item("camel").verts!], [item("angel").verts!]];
    for (let v = 8; v <= 57; v++) {
      const c = viewCounts(mesh, v, parts, { by: true });
      for (const [i, id] of [[0, "king-myrrh"], [1, "camel"]] as const) {
        expect(c[i]!.by?.["2"] ?? 0, `${id} behind the angel in view ${v}`).toBe(0);
        expect((100 * c[i]!.whole.seen) / c[i]!.whole.alone, `${id} seen in view ${v}`).toBeGreaterThanOrEqual(95);
      }
    }
  }, 60_000);

  it("the side figures are spread over the depths: by the glass, on the near ridge, on the middle ridge, by the town", () => {
    const zs = ["shepherd-kneeling", "shepherd-standing", "sheep-b", "king-gold", "king-frankincense", "king-myrrh", "camel"].map((id) => fig(id).z);
    expect(Math.max(...zs)).toBeGreaterThan(-1);
    expect(Math.min(...zs)).toBeLessThan(-5.0);
    expect(fig("king-frankincense").z).toBeLessThan(fig("king-gold").z - 1);
    expect(fig("king-myrrh").z).toBeLessThan(fig("king-frankincense").z - 3);
    expect(fig("shepherd-standing").z).toBeLessThan(fig("shepherd-kneeling").z - 0.9);
  });

  it("the ridges are rounded bumps, highest at their crests", () => {
    const h = moundsHeight([{ crestZ: [[-1, -3], [1, -3]], crestY: [[-1, 2], [1, 2]], front: 1, back: 1 }]);
    expect(h(0, -3, 0)).toBeCloseTo(2, 9);
    expect(h(0, -2.5, 0)).toBeLessThan(2);
    expect(h(0, -2.5, 0)).toBeGreaterThan(0.5);
    expect(h(0, -1.9, 0.4)).toBe(0.4);
    expect(h(0, -1.5, 0.4)).toBeCloseTo(0.4, 9);
  });
});

describe("the depth version as built", () => {
  it("nothing in front of the glass is cut by the window's edges in views 0 and 65, top and bottom too, whatever the star, the angel and its wings are doing all round the loop", () => {
    const margin = 0.03;
    const swell = MOTION.starSwellK;
    let n = 0, worstX = 0, lowest = Infinity, highest = -Infinity;
    for (let i = 0; i < P.length / 3; i++) {
      const p: V3 = [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!];
      const part = PART[i * 4]!, pv: V3 = [PART[i * 4 + 1]!, PART[i * 4 + 2]!, PART[i * 4 + 3]!];
      // every pose this vertex takes over the loop (as the shader moves it), at its extremes
      const poses: V3[] = [];
      if (part === 1) {
        for (let a = 0; a < 64; a++) for (const sc of [1 - swell, 1 + swell]) {
          const q = turnAbout([p[0] - pv[0], p[1] - pv[1], p[2] - pv[2]], [0, 0, 1], (a / 64) * 2 * Math.PI);
          poses.push([pv[0] + q[0] * sc, pv[1] + q[1] * sc, pv[2] + q[2] * sc]);
        }
      } else if (part === 2 || part === 3) for (let k = 0; k < 96; k++) poses.push(posedAt(P, PART, AXIS, i, k / 96));
      else poses.push(p);
      for (const q of poses) {
        if (q[2] <= 0) continue;
        n++;
        for (const v of [0, 65]) {
          const [x, y] = onGlass(q, v);
          worstX = Math.max(worstX, Math.abs(x));
          lowest = Math.min(lowest, y);
          highest = Math.max(highest, y);
        }
      }
    }
    expect(n).toBeGreaterThan(3000);
    expect(worstX, "the farthest point in front from the middle, on the glass").toBeLessThanOrEqual(HALF_W - margin);
    expect(lowest, "the lowest point in front, on the glass").toBeGreaterThanOrEqual(FRONT_BOTTOM.margin - 0.005);
    expect(highest, "the highest point in front, on the glass").toBeLessThanOrEqual(WINDOW.height - margin);
  });

  it("arriving and leaving, nothing in front of the glass is cut by the window's edges: every vertex as the shader moves it, every 0.1 s, in views 0 and 65", () => {
    // the main vertex shader's arrival (nativity.ts mainVert), on the CPU, for the vertices in front
    const take = NativityScene.create({ loopS: 16, shown: true, arriveS: 8, leaveS: 7, depth: "full" });
    const tg = (take.group.children.find((o) => o.name === "nativity-solid") as unknown as { geometry: Geo }).geometry;
    const tp = tg.getAttribute("position").array, part = tg.getAttribute("aPart").array, axis = tg.getAttribute("aAxis").array;
    const rise = tg.getAttribute("aRise").array, rise2 = tg.getAttribute("aRise2").array, base = tg.getAttribute("aBase").array;
    const u = (take as unknown as { u: Record<string, { value: number & number[] }> }).u;
    const front: number[] = [];
    for (let i = 0; i < tp.length / 3; i++) if (tp[i * 3 + 2]! > -0.2) front.push(i);
    const mix = (a: number, b: number, t: number) => a + (b - a) * t;
    let checked = 0, worstX = 0, lowest = Infinity, highest = -Infinity;
    for (let t = 0; t <= 8 + 16 + 7 + 1e-9; t += 0.1) {
      if (t > 8.2 && t < 8 + 16 - 0.2) continue; // staying: tested above
      take.update(t);
      const st = u["uStage"]!.value as unknown as number[];
      const ph = loopPhase(nativityViewAt(t, 8, 16, 7).loopT, 16);
      for (const i of front) {
        const pi = part[i * 4]!;
        let p = posedAt(tp, part, axis, i, ph);
        const k2 = st[Math.round(rise[i * 2]!)]!, kind = rise[i * 2 + 1]!;
        let b: V3 = [base[i * 3]!, base[i * 3 + 1]!, base[i * 3 + 2]!];
        if (pi === 2 || pi === 3) b = swept(b, ph);
        if (k2 < 1) {
          if (k2 <= 0) continue;
          if (kind < 0.5) p[1] = p[1] * k2 + 0.012 * (1 - k2);
          else if (kind < 1.5) {
            const by = b[1] * st[1]!;
            p = [b[0] + p[0] - b[0], by + p[1] - b[1] - (1 - k2) * rise2[i * 2]!, b[2] + p[2] - b[2]];
            if (p[1] - by + 0.002 < 0) continue; // below the ground: not drawn
          } else if (kind > 2.5) {
            const floorY = FRONT_BOTTOM.k * Math.max(p[2], 0) + FRONT_BOTTOM.margin;
            p[1] = floorY + (p[1] - floorY) * k2;
          } else {
            const f = pi === 1 ? k2 : mix(0.55, 1, k2);
            p = [b[0] + (p[0] - b[0]) * f, b[1] + (p[1] - b[1]) * f, b[2] + (p[2] - b[2]) * f];
          }
        }
        if (p[2] <= 0) continue;
        checked++;
        for (const v of [0, 65]) {
          const [x, y] = onGlass(p, v);
          worstX = Math.max(worstX, Math.abs(x));
          lowest = Math.min(lowest, y);
          highest = Math.max(highest, y);
        }
      }
    }
    expect(checked).toBeGreaterThan(100_000);
    expect(worstX).toBeLessThanOrEqual(HALF_W - 0.03);
    expect(lowest, "the lowest point in front, on the glass").toBeGreaterThanOrEqual(0);
    expect(highest).toBeLessThanOrEqual(WINDOW.height - 0.03);
  }, 120_000);

  it("with no tongue, the shader has no step for ground in front of the glass; the land rises from the board", () => {
    const vs = (sc: NativityScene) => (sc.group.children.find((o) => o.name === "nativity-solid") as unknown as { material: { vertexShader: string } }).material.vertexShader;
    expect(vs(scene)).not.toContain("aRise.y > 2.5");
    const rise = solid.geometry.getAttribute("aRise").array;
    for (let i = 0; i < rise.length / 2; i++) expect(rise[i * 2 + 1]).not.toBe(3);
  });

  it("the angel glides once round the loop: 0.8 to 2.8 in front and back, about 1 cm across, rising and sinking, never stopping, its wings beating a whole number of times", () => {
    const S = L.angelSweep!;
    const at = (ph: number) => angelSweepAt(S, ph).move;
    const xs: number[] = [], ys: number[] = [], speeds: number[] = [];
    for (let k = 0; k < 480; k++) {
      const a = at(k / 480), b = at((k + 1) / 480);
      xs.push(a[0]);
      ys.push(a[1]);
      speeds.push(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) * 30); // cm a second at 30 frames a second over 16 s
    }
    expect(Math.max(...xs) - Math.min(...xs)).toBeCloseTo(1.0, 2);
    expect(Math.max(...ys) - Math.min(...ys)).toBeGreaterThan(0.15);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(0.4);
    // slowest at its two ends, but never still; and calm
    expect(Math.min(...speeds)).toBeGreaterThan(0.15);
    expect(Math.max(...speeds)).toBeLessThan(0.5);
    // the round closes: its last frame leads into its first as any other
    const a0 = at(0), a1 = at(1 - 1e-9);
    expect(Math.hypot(a0[0] - a1[0], a0[1] - a1[1], a0[2] - a1[2])).toBeLessThan(1e-6);
    expect(Number.isInteger(MOTION.wingBeats)).toBe(true);
    // turning and leaning a few degrees
    const poses = Array.from({ length: 64 }, (_, k) => angelSweepAt(S, k / 64));
    for (const q of poses) for (const v of [q.yawDeg, q.pitchDeg, q.rollDeg]) expect(Math.abs(v)).toBeLessThanOrEqual(10);
  });

  it("all round the loop the angel stays clear of the roof, above the Holy Family's heads and below the far wise man's feet in the picture, from every view", () => {
    const [a0, a1] = item("angel").verts!;
    let lowY = Infinity, highY = -Infinity, lowWorld = Infinity;
    for (let k = 0; k < 64; k++) for (let i = a0; i < a1; i += 3) {
      const q = posedAt(P, PART, AXIS, i, k / 64);
      // the vertical place on the glass is the same from every view
      const [, y] = onGlass(q, 33);
      lowY = Math.min(lowY, y);
      highY = Math.max(highY, y);
      lowWorld = Math.min(lowWorld, q[1]);
    }
    const roofTop = item("stable-roof").bounds.max[1];
    expect(lowWorld - roofTop, "the angel's lowest point above the roof's top, cm").toBeGreaterThan(0.1);
    const yOf = (id: string, which: "min" | "max") => {
      const b = item(id).bounds;
      return onGlass([0, b[which][1], which === "max" ? b.min[2] : b.max[2]], 33)[1];
    };
    for (const id of ["mary", "joseph", "child"]) expect(lowY, id).toBeGreaterThan(yOf(id, "max") + 0.5);
    for (const id of ["king-myrrh", "camel"]) expect(highY, id).toBeLessThan(yOf(id, "min"));
  });

  it("the angel casts no baked shadow (it moves), and its starlight follows it round", () => {
    const r2 = solid.geometry.getAttribute("aRise2").array;
    const angelStage = 7; // nativity.ts STAGES
    for (let i = 0; i < r2.length / 2; i++) expect(r2[i * 2 + 1], `vertex ${i}`).not.toBe(angelStage);
    const vs = (scene.group.children.find((o) => o.name === "nativity-solid") as unknown as { material: { vertexShader: string } }).material.vertexShader;
    expect(vs).toContain("star *= was > 0.001 ? clamp(starAt(litP, litN) / was, 0.0, 3.0) : 1.0;");
    // its face toward the viewer takes more of the star's light at its nearest than at its farthest,
    // where the star is right above it
    const S = L.lights.star;
    const starAt = (q: V3, m: V3) => {
      const d: V3 = [S.pos[0] - q[0], S.pos[1] - q[1], S.pos[2] - q[2]], l = Math.hypot(...d), fall = 1 / (1 + (l / S.r0) ** 2);
      return Math.max(0, (m[0] * d[0] + m[1] * d[1] + m[2] * d[2]) / l) * fall;
    };
    const face: V3 = [ANGEL.x, (ANGEL.y ?? 0) + ANGEL.height - 0.15, ANGEL.z + 0.1];
    expect(starAt(swept(face, 0), [0, 0, 1])).toBeGreaterThan(2 * starAt(swept(face, 0.5), [0, 0, 1]));
    const today = (NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 }).group.children.find((o) => o.name === "nativity-solid") as unknown as { material: { vertexShader: string } }).material.vertexShader;
    expect(today).not.toContain("starAt");
  });

  it("the ox's and the donkey's muzzles stand clear of the Child, over the manger's rim (N1), in the middle views", () => {
    const pts = (r: [number, number], v: number) => {
      const out: [number, number][] = [];
      for (let i = r[0]; i < r[1]; i++) out.push(onGlass([P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!], v));
      return out;
    };
    for (const v of [24, 33, 41]) {
      const child = pts(item("child").verts!, v);
      const childTop = Math.max(...child.map((q) => q[1]));
      for (const a of ["ox", "donkey"]) {
        const m = pts(item(a).marks!["muzzle"]!, v);
        let gap = Infinity;
        for (const p of m) for (const q of child) gap = Math.min(gap, Math.hypot(p[0] - q[0], p[1] - q[1]));
        expect(gap, `${a}: the least gap between its muzzle and the Child, view ${v}`).toBeGreaterThanOrEqual(0.15);
        expect(Math.min(...m.map((p) => p[1])), `${a} in view ${v}`).toBeGreaterThan(childTop);
      }
    }
    const [m0, m1] = item("ox").marks!["muzzle"]!;
    let low = Infinity;
    for (let i = m0; i < m1; i++) low = Math.min(low, P[i * 3 + 1]!);
    expect(low, "the ox's muzzle above the manger's rim").toBeGreaterThan(L.stable.ground + L.manger.rim + 0.2);
    // and neither passes the stable's posts
    for (const a of ["ox", "donkey"]) {
      expect(item(a).bounds.min[0], a).toBeGreaterThan(L.stable.x0);
      expect(item(a).bounds.max[0], a).toBeLessThan(L.stable.x1);
    }
  });

  it("the hill darker right behind the shepherds and the two near wise men comes and goes with them, as a shadow does", () => {
    const r2 = solid.geometry.getAttribute("aRise2").array, st = solid.geometry.getAttribute("aStar").array, sf = solid.geometry.getAttribute("aStarFree").array;
    const [h0, h1] = item("hill").verts!;
    const shepherds = 8, kings = 9; // nativity.ts STAGES
    const n: Record<number, number> = { [shepherds]: 0, [kings]: 0 };
    for (let i = h0; i < h1; i++) {
      const s2 = r2[i * 2 + 1]!;
      if (s2 === shepherds || s2 === kings) {
        n[s2]!++;
        expect(st[i * 3]!, `hill vertex ${i}`).toBeLessThanOrEqual(sf[i * 3]! + 1e-6);
      }
    }
    expect(n[shepherds]).toBeGreaterThan(50);
    expect(n[kings]).toBeGreaterThan(50);
    for (const id of ["shepherd-standing", "shepherd-kneeling", "king-gold", "king-frankincense"]) expect(fig(id).backdrop, id).toBe(true);
  });

  it("the glows in front of the glass (the star's close and wide ones, the angel's halo all round her round) have faded to nothing by the window's side edges in views 0 and 65", () => {
    const pos = glowMesh.geometry.getAttribute("position").array, size = glowMesh.geometry.getAttribute("aSize").array, mode = glowMesh.geometry.getAttribute("aMode").array, color = glowMesh.geometry.getAttribute("aColor").array;
    // the star's largest size over the loop (it stands still with the light pass) and its brightest flicker
    const phases = Array.from({ length: 96 }, (_, j) => j / 96);
    const starScale = Math.max(...phases.map((ph) => motionAt(ph, L.light).starScale));
    const starSelf = Math.max(...phases.map((ph) => motionAt(ph, L.light).starSelf));
    let star = 0, angel = 0, worst = 0;
    for (let i = 0; i < size.length; i += 4) {
      const m = mode[i * 2]!;
      if (m !== 4 && m !== 5) continue;
      const c: V3 = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
      const peak = Math.max(color[i * 3]!, color[i * 3 + 1]!, color[i * 3 + 2]!) * (m === 4 ? starSelf : 1);
      // where it is: the star's stays; the angel's goes with her (her bob, then her round)
      const places = m === 4 ? [c] : phases.map((ph) => swept([c[0], c[1] + motionAt(ph, L.light).angelLift, c[2]], ph));
      for (const q of places) for (const v of [0, 65]) {
        const [x] = onGlass(q, v);
        // the distance to the nearer side edge, in the glow's own plane, over its size (the star's at its largest)
        const r = (HALF_W - Math.abs(x)) / k(q[2]) / (size[i]! * (m === 4 ? starScale : 1));
        const a = Math.exp(-9 * r * r) * peak;
        // the light it adds at the edge, after the screen's gamma (sRGB, near black 12.92 times the
        // linear value): at most 2 grey levels of 255
        worst = Math.max(worst, 12.92 * a * 255);
        expect(12.92 * a * 255, `a glow (mode ${m}) at the edge in view ${v}, grey levels`).toBeLessThan(2);
      }
      if (m === 4) star++;
      else angel++;
    }
    // the star's close glow and its wide one; the angel's head, body and two wings
    expect(star).toBe(2);
    expect(angel).toBe(4);
    expect(worst).toBeGreaterThan(0.1);
  });

  it("the Child, Mary and Joseph are never hidden by anything in front of the glass in views 8 to 57, and at least 98 % seen", () => {
    // what stands in front of the glass (past the stable's own front edge, 0.1 at most): every run of vertices there
    const front: [number, number][] = [];
    let start = -1;
    for (let i = 0; i <= P.length / 3; i++) {
      const inFront = i < P.length / 3 && P[i * 3 + 2]! > 0.1;
      if (inFront && start < 0) start = i;
      if (!inFront && start >= 0) {
        front.push([start, i]);
        start = -1;
      }
    }
    const family = ["child", "mary", "joseph"];
    const parts = [...family.map((id) => [item(id).verts!]), front];
    for (let v = 8; v <= 57; v++) {
      const c = viewCounts(mesh, v, parts, { by: true });
      family.forEach((id, i) => {
        expect(c[i]!.by?.["3"] ?? 0, `${id} hidden by what is in front, view ${v}`).toBe(0);
        expect((100 * c[i]!.whole.seen) / c[i]!.whole.alone, `${id} seen in view ${v}`).toBeGreaterThanOrEqual(98);
      });
    }
  }, 60_000);

  it("the side figures stand apart in the middle views (none hides another, none hidden by the stable); the sheep and the lamb whole from views 8 to 57, beside the stable, none before it", () => {
    const SIDE = ["shepherd-kneeling", "shepherd-standing", "king-gold", "king-frankincense"], FLOCK = ["sheep-a", "sheep-c", "lamb"];
    const ids = [...SIDE, ...FLOCK];
    const parts = ids.map((id) => [item(id).verts!]);
    const pct = (c: { alone: number; seen: number }) => (100 * c.seen) / Math.max(1, c.alone);
    for (const v of [32, 33, 34]) {
      const c = viewCounts(mesh, v, parts);
      ids.forEach((id, i) => expect(pct(c[i]!.whole), `${id} in view ${v}`).toBeGreaterThanOrEqual(99));
    }
    for (const v of [8, 16, 24, 41, 49, 57]) {
      const c = viewCounts(mesh, v, parts);
      FLOCK.forEach((id) => expect(pct(c[ids.indexOf(id)]!.whole), `${id} in view ${v}`).toBeGreaterThanOrEqual(98));
    }
    const S = L.stable;
    for (const id of FLOCK) {
      const b = item(id).bounds;
      expect(b.max[0] < S.x0 - S.post / 2 || b.min[0] > S.x1 + S.post / 2, `${id} beside the stable`).toBe(true);
    }
  }, 60_000);

  it("every person's head and upper body is seen in views 8 to 57 (the relaxed N5)", () => {
    const parts = PERSONS.map((id) => [item(id).verts!]);
    for (const v of [8, 12, 16, 20, 24, 28, 33, 37, 41, 45, 49, 53, 57]) {
      const c = viewCounts(mesh, v, parts);
      PERSONS.forEach((id, i) => expect((100 * c[i]!.top.seen) / c[i]!.top.alone, `${id}'s head and upper body in view ${v}`).toBeGreaterThanOrEqual(98));
    }
  }, 60_000);

  it("every vertex of every figure on or above the drawn ground, and every figure's lowest point on it", () => {
    // the drawn hill: its grid (rows from the front back, 65 points a row)
    const [h0, h1] = item("hill").verts!;
    const NX = 65, rows = (h1 - h0) / NX;
    expect(Number.isInteger(rows)).toBe(true);
    const gp = (r: number, c: number): V3 => {
      const i = h0 + r * NX + c;
      return [P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!];
    };
    const zr = Array.from({ length: rows }, (_, r) => gp(r, 0)[2]), xc = Array.from({ length: NX }, (_, c) => gp(0, c)[0]);
    const S = L.stable, dt = S.detail ?? 1;
    const groundAt = (x: number, z: number): number => {
      const inStable = x > S.x0 - 0.16 * dt && x < S.x1 + 0.16 * dt && z > S.zBack - 0.14 * dt && z < 0;
      if (z > zr[0]!) return inStable ? S.ground + S.floor : 0;
      let r = 0;
      while (r < rows - 2 && zr[r + 1]! > z) r++;
      let c = 0;
      while (c < NX - 2 && xc[c + 1]! < x) c++;
      const a0 = gp(r, c), a1 = gp(r, c + 1), c0 = gp(r + 1, c), c1 = gp(r + 1, c + 1);
      const bary = (p: V3, q: V3, w: V3): number | null => {
        const dd = (q[0] - p[0]) * (w[2] - p[2]) - (w[0] - p[0]) * (q[2] - p[2]);
        const l1 = ((x - p[0]) * (w[2] - p[2]) - (w[0] - p[0]) * (z - p[2])) / dd;
        const l2 = ((q[0] - p[0]) * (z - p[2]) - (x - p[0]) * (q[2] - p[2])) / dd;
        const l0 = 1 - l1 - l2;
        if (l0 < -1e-6 || l1 < -1e-6 || l2 < -1e-6) return null;
        return l0 * p[1] + l1 * q[1] + l2 * w[1];
      };
      const g = bary(a0, a1, c1) ?? bary(a0, c1, c0) ?? (a0[1] + a1[1] + c0[1] + c1[1]) / 4;
      return inStable ? Math.max(g, S.ground + S.floor) : g;
    };
    for (const f of L.figures) {
      if (f.kind === "angel" || f.kind === "child") continue;
      const [a, b] = item(f.id).verts!;
      let worstSunk = 0, lowest = Infinity;
      for (let i = a; i < b; i++) {
        const gy = groundAt(P[i * 3]!, P[i * 3 + 2]!);
        worstSunk = Math.max(worstSunk, gy - P[i * 3 + 1]!);
        lowest = Math.min(lowest, P[i * 3 + 1]! - gy);
      }
      expect(worstSunk, `${f.id}: sunk into the ground by`).toBeLessThan(0.02);
      expect(lowest, `${f.id}: its lowest point above the ground by`).toBeLessThan(0.02);
    }
  });

  it("everything in front of the glass but the star and the angel is the stable's front edge: high, or a hair from the glass above the window's bottom line", () => {
    const sb = item("star").bounds, an = item("angel").verts!;
    const inStar = (i: number) => [0, 1, 2].every((c) => P[i * 3 + c]! >= sb.min[c]! - 1e-6 && P[i * 3 + c]! <= sb.max[c]! + 1e-6);
    let n = 0;
    for (let i = 0; i < P.length / 3; i++) {
      const z = P[i * 3 + 2]!;
      if (z <= 0 || (i >= an[0] && i < an[1]) || inStar(i)) continue;
      n++;
      expect(z).toBeLessThanOrEqual(0.1);
      expect(P[i * 3 + 1]!, `a point at z ${z.toFixed(3)}`).toBeGreaterThanOrEqual(FRONT_BOTTOM.k * z + FRONT_BOTTOM.margin - 1e-6);
    }
    expect(n).toBeGreaterThan(0);
  });

  it("the star is the main light and its light follows it: from 3.1 cm in front it reaches the Child under the larger thatch", () => {
    expect(L.lights.star.pos).toEqual([L.star.x, L.star.y, L.star.z]);
    const shelf = scene.group.children.filter((o) => (o as unknown as Built).isPointLight) as unknown as Built[];
    expect(shelf.map((s) => [s.position.x, s.position.y, s.position.z])).toContainEqual([L.star.x, L.star.y, L.star.z]);
    // the lantern and the Child's glow on their sources (with the stable)
    const lt = L.lantern, g = L.stable.ground;
    expect(Math.hypot(L.lights.lantern.pos[0] - lt.x, L.lights.lantern.pos[1] - (lt.y + g), L.lights.lantern.pos[2] - lt.z)).toBeLessThan(0.1);
    expect(g).toBe(0);
    expect(Math.hypot(L.lights.manger.pos[0] - L.child.x, L.lights.manger.pos[1] - L.child.y, L.lights.manger.pos[2] - L.child.z)).toBeLessThan(0.35);
    // the Child: its starlight with every shadow, against the same without the shadows of anything arriving after the land
    const st = solid.geometry.getAttribute("aStar").array, sf = solid.geometry.getAttribute("aStarFree").array;
    const [c0, c1] = item("child").verts!;
    let lit = 0, free = 0;
    for (let i = c0; i < c1; i++) for (let c = 0; c < 3; c++) {
      lit += st[i * 3 + c]!;
      free += sf[i * 3 + c]!;
    }
    expect(lit / free).toBeGreaterThan(0.95);
  });

  it("no face goes darker than today's by more than a tenth (the head's front half, as drawn)", () => {
    const faces = (sc: NativityScene, layout: NativityLayout): Record<string, number> => {
      const dd = sc.describe();
      const g = (sc.group.children.find((o) => o.name === "nativity-solid") as unknown as { geometry: Geo }).geometry;
      const pos = g.getAttribute("position").array, nrm = g.getAttribute("normal").array;
      const parts = ["color", "aStar", "aLantern", "aManger", "aEmit"].map((n) => g.getAttribute(n).array);
      const out: Record<string, number> = {};
      for (const id of [...PERSONS, "child"]) {
        const f = layout.figures.find((x) => x.id === id)!;
        const it = dd.items.find((x) => x.id === id)!;
        const [a, b] = it.verts!;
        const fd = [Math.sin((f.face * Math.PI) / 180), Math.cos((f.face * Math.PI) / 180)];
        const hgt = it.bounds.max[1] - it.bounds.min[1];
        const below = it.bounds.max[1] - (f.kind === "child" ? 0.4 : 0.22 * hgt) - (f.kind === "angel" ? 0.6 : 0.1) * (hgt / f.height);
        let sum = 0, n = 0;
        for (let i = a; i < b; i++) {
          if (pos[i * 3 + 1]! < below) continue;
          if (f.kind === "angel" && Math.abs(pos[i * 3]! - f.x) > 0.15) continue;
          if (nrm[i * 3]! * fd[0]! + nrm[i * 3 + 2]! * fd[1]! < 0.3) continue;
          let lum = 0;
          for (const [c, w] of [[0, 0.2126], [1, 0.7152], [2, 0.0722]] as const) lum += w * parts.reduce((s, arr) => s + arr[i * 3 + c]!, 0);
          sum += lum;
          n++;
        }
        out[id] = sum / n;
      }
      return out;
    };
    const today = faces(NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 }), TODAY);
    const deep = faces(scene, L);
    // the wise man with myrrh stands at half size 6 cm back, in the night haze (far things sink into
    // the blue by design): his face no darker than 0.6 of today's, the others 0.9
    for (const id of Object.keys(today)) expect(deep[id]!, id).toBeGreaterThan((id === "king-myrrh" ? 0.6 : 0.9) * today[id]!);
  });

  it("is still two meshes and cheap to draw", () => {
    let meshes = 0;
    scene.group.traverse((o) => {
      if ((o as { isMesh?: boolean }).isMesh) meshes++;
    });
    expect(meshes).toBe(2);
    expect(d.meshes).toBe(2);
    expect(d.triangles.total).toBeLessThan(80_000);
  });

  it("keeps everything inside the box", () => {
    for (const i of d.items) {
      expect(i.bounds.min[0], i.id).toBeGreaterThanOrEqual(-HALF_W - 0.01);
      expect(i.bounds.max[0], i.id).toBeLessThanOrEqual(HALF_W + 0.01);
      expect(i.bounds.min[2], i.id).toBeGreaterThanOrEqual(BACK_Z - 0.01);
      expect(i.bounds.max[1], i.id).toBeLessThan(WINDOW.height);
    }
  });

  it("is the same every time it is built, and draws nothing at a take's first and last moments", () => {
    const again = NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0, depth: "full" }).describe();
    expect({ ...again, bakeMs: 0 }).toEqual({ ...d, bakeMs: 0 });
    const take = NativityScene.create({ loopS: 16, shown: true, arriveS: 8, leaveS: 7, depth: "full" });
    take.update(0);
    expect(take.group.visible).toBe(false);
    take.update(8 + 16 + 7 - 1 / 30);
    expect(take.group.visible).toBe(false);
    take.update(8);
    expect(take.group.visible).toBe(true);
  });
});

// ---------------------------------------------------------------------------------------------
// The light pass (the owner, 17 Dec): the star still and flickering, the angel glowing with a
// light that goes with her, every source on the shelf (L6b)
// ---------------------------------------------------------------------------------------------

describe("the depth version's light", () => {
  const LP = L.light!;
  const phases = Array.from({ length: 960 }, (_, j) => j / 960);

  it("the star stands still: no turn, no swell, all round the loop; today's still turns and swells", () => {
    for (const ph of phases) {
      const m = motionAt(ph, LP);
      expect(m.starAngle).toBe(0);
      expect(m.starScale).toBe(1);
    }
    expect(motionAt(0.25).starAngle).toBeGreaterThan(0);
    expect(new Set(phases.map((ph) => motionAt(ph).starScale.toFixed(4))).size).toBeGreaterThan(10);
    // today's star: its own brightness is its light, as it was
    for (const ph of phases) expect(motionAt(ph).starSelf).toBe(motionAt(ph).starLight);
  });

  it("the star flickers slowly and unevenly, 10 to 15 % either way, never off; its light on everything a little less; the loop closes", () => {
    const self = phases.map((ph) => motionAt(ph, LP).starSelf);
    const light = phases.map((ph) => motionAt(ph, LP).starLight);
    const swing = (v: number[]) => Math.max(...v.map((x) => Math.abs(x - 1)));
    expect(swing(self)).toBeGreaterThanOrEqual(0.1);
    expect(swing(self)).toBeLessThanOrEqual(0.15);
    expect(Math.min(...self)).toBeGreaterThan(0.84);
    expect(swing(light)).toBeLessThan(swing(self));
    expect(swing(light)).toBeGreaterThan(0.5 * swing(self));
    // whole numbers of cycles: the loop's end is its start
    expect(LP.flicker.cycles.every((n) => Number.isInteger(n) && n > 0)).toBe(true);
    expect(motionAt(1 - 1e-9, LP).starSelf).toBeCloseTo(motionAt(0, LP).starSelf, 6);
    // uneven: not a single rhythm (several unrelated cycles, the second half not the first upside
    // down), and slow (no faster than about one swing a second)
    expect(new Set(LP.flicker.cycles).size).toBeGreaterThanOrEqual(3);
    expect(LP.flicker.cycles.some((n) => n % 2 === 0) && LP.flicker.cycles.some((n) => n % 2 === 1)).toBe(true);
    expect(Math.max(...LP.flicker.cycles)).toBeLessThanOrEqual(16);
    const f = phases.map((ph) => flickerAt(LP.flicker, ph));
    let peaks = 0;
    for (let i = 0; i < f.length; i++) if (f[i]! > f[(i + f.length - 1) % f.length]! && f[i]! > f[(i + 1) % f.length]!) peaks++;
    expect(peaks).toBeGreaterThanOrEqual(5);
    // its peaks are not all alike
    const tops = f.filter((x, i) => x > f[(i + f.length - 1) % f.length]! && x > f[(i + 1) % f.length]!);
    expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(0.3);
  });

  it("the star's faces and glows follow its own flicker, everything it lights the lesser one; today's shaders as they were", () => {
    const solidMat = (solid as unknown as { material: { vertexShader: string } }).material;
    const glowMat = (glowMesh as unknown as { material: { vertexShader: string } }).material;
    expect(solidMat.vertexShader).toContain("c += aEmit * uStarSelf");
    expect(solidMat.vertexShader).toContain("star * uStarL");
    expect(glowMat.vertexShader).toContain("k = uStarSelf");
    scene.update(4);
    const u = (scene as unknown as { u: Record<string, { value: number }> }).u;
    expect(u.uStarSelf!.value).toBeCloseTo(motionAt(loopPhase(4, 16), LP).starSelf, 9);
    expect(u.uStarL!.value).toBeCloseTo(motionAt(loopPhase(4, 16), LP).starLight, 9);
  });

  it("the star has a second, wide and faint glow round its close one, and stays faceted", () => {
    const size = glowMesh.geometry.getAttribute("aSize").array, mode = glowMesh.geometry.getAttribute("aMode").array, color = glowMesh.geometry.getAttribute("aColor").array;
    const star: { size: number; peak: number }[] = [];
    for (let i = 0; i < size.length; i += 4) if (mode[i * 2] === 4) star.push({ size: size[i]!, peak: Math.max(color[i * 3]!, color[i * 3 + 1]!, color[i * 3 + 2]!) });
    expect(star.length).toBe(2);
    const [close, wide] = star[0]!.size < star[1]!.size ? [star[0]!, star[1]!] : [star[1]!, star[0]!];
    expect(close.size).toBe(L.star.glow);
    expect(wide.size).toBeGreaterThan(1.3 * close.size);
    expect(wide.peak).toBeLessThan(0.25 * close.peak);
    // the close one a little under today's (0.17), so the star stays the brightest thing before a lit book
    expect(close.peak).toBeGreaterThan(0.7 * 0.17);
    expect(close.peak).toBeLessThanOrEqual(0.17);
    // its darkest faces a little lighter than today's 0.4 of its brightest, still plainly faceted
    expect(LP.starFaceFloor).toBeGreaterThanOrEqual(0.4);
    expect(LP.starFaceFloor).toBeLessThanOrEqual(0.6);
    const vs = (solid as unknown as { material: { vertexShader: string } }).material.vertexShader;
    expect(vs).toContain(`uStarSelf * (${LP.starFaceFloor.toFixed(3)} + ${(1 - LP.starFaceFloor).toFixed(3)} * f * f)`);
  });

  it("the angel's halo: four soft glows (head, body, a wing each side) just behind her, the head's the strongest with the wings'; they go with her round", () => {
    const pos = glowMesh.geometry.getAttribute("position").array, size = glowMesh.geometry.getAttribute("aSize").array, mode = glowMesh.geometry.getAttribute("aMode").array, color = glowMesh.geometry.getAttribute("aColor").array;
    const spots: { c: V3; size: number; peak: number; behind: number }[] = [];
    for (let i = 0; i < size.length; i += 4) if (mode[i * 2] === 5) spots.push({ c: [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!], size: size[i]!, peak: color[i * 3]!, behind: mode[i * 2 + 1]! });
    expect(spots.length).toBe(4);
    const a = item("angel");
    for (const s of spots) {
      // on her, as built
      for (const j of [0, 1, 2]) {
        expect(s.c[j]!, `a halo spot inside her bounds (${j})`).toBeGreaterThanOrEqual(a.bounds.min[j]! - 0.01);
        expect(s.c[j]!, `a halo spot inside her bounds (${j})`).toBeLessThanOrEqual(a.bounds.max[j]! + 0.01);
      }
      expect(s.behind).toBeCloseTo(LP.angelGlow.behind, 6);
    }
    const head = spots.reduce((h, s) => (s.c[1] > h.c[1] ? s : h));
    expect(head.peak).toBeCloseTo(LP.angelGlow.head.color[0], 6);
    expect(head.c[1]).toBeGreaterThan(a.place[1] + a.height - 0.35);
    // the star stays brighter than she: its close glow's peak over her head's
    expect(LP.angelGlow.head.color[0]).toBeLessThan(0.5 * 0.17);
    expect(LP.angelGlow.wings.color[0]).toBeGreaterThan(LP.angelGlow.body.color[0]);
    // the glow shader moves them as the solid shader moves her: her bob, then her round
    const glowMat = (glowMesh as unknown as { material: { vertexShader: string } }).material;
    expect(glowMat.vertexShader).toContain("pos.y += uAngelLift;");
    expect(glowMat.vertexShader).toContain("pos = uAngelPivot + uAngelRot * (pos - uAngelPivot) + uAngelMove;");
  });

  /** The angel's light's place at loop time t (s), as the scene puts it: built at her middle-up, then her bob and round. */
  const lightAt = (t: number): V3 => {
    const ph = loopPhase(t, 16);
    const a: V3 = [ANGEL.x, (ANGEL.y ?? 0) + LP.angelLight.at * ANGEL.height + motionAt(ph, LP).angelLift, ANGEL.z];
    return swept(a, ph);
  };
  const shelfLights = () => {
    const out: { p: V3; i: number; d: number }[] = [];
    scene.group.traverse((o) => {
      const l = o as unknown as { isPointLight?: boolean; position: { x: number; y: number; z: number }; intensity: number; distance: number };
      if (l.isPointLight) out.push({ p: [l.position.x, l.position.y, l.position.z], i: l.intensity, d: l.distance });
    });
    return out;
  };

  it("her light goes with her, in the scene and on the shelf, and comes and goes with her", () => {
    const u = (scene as unknown as { u: Record<string, { value: { x: number; y: number; z: number } | number }> }).u;
    for (const t of [0, 2, 4, 6, 8, 10, 12, 14]) {
      scene.update(t);
      const q = lightAt(t), p = u.uALPos!.value as { x: number; y: number; z: number };
      expect(Math.hypot(p.x - q[0], p.y - q[1], p.z - q[2]), `her light at ${t} s`).toBeLessThan(1e-5);
      const onShelf = shelfLights().filter((l) => Math.hypot(l.p[0] - q[0], l.p[1] - q[1], l.p[2] - q[2]) < 1e-5);
      expect(onShelf.length, `her shelf light at ${t} s`).toBe(1);
      expect(onShelf[0]!.i).toBeCloseTo(LP.shelf.angel, 6);
    }
    // in front of the glass all round, nearer the green book at a quarter of the loop, the red at three quarters
    expect(lightAt(4)[0]).toBeGreaterThan(lightAt(12)[0] + 0.8);
    // out before she arrives
    const take = NativityScene.create({ loopS: 16, shown: true, arriveS: 8, leaveS: 7, depth: "full" });
    take.update(0.5);
    const tu = (take as unknown as { u: Record<string, { value: number }> }).u;
    expect(tu.uAngelGlow!.value).toBe(0);
    take.update(8);
    expect(tu.uAngelGlow!.value).toBe(1);
    scene.update(0);
  });

  it("her light lands on the roof and the ground below her; the stable's roof keeps it out of the stable's depths (its back wall all round the loop, the animals while she is over the stable)", () => {
    const S = L.stable;
    const e = S.ground + S.eave;
    // the shader's roof test, on the CPU
    const roofOpen = (q: V3, a: V3): number => {
      if (q[1] >= e || a[1] <= e) return 1;
      const t = (e - q[1]) / (a[1] - q[1]);
      const hx = q[0] + (a[0] - q[0]) * t, hz = q[2] + (a[2] - q[2]) * t;
      const out = Math.max(S.x0 - S.overhangSide - hx, hx - S.x1 - S.overhangSide, S.zBack - S.overhangBack - hz, hz - S.zFront - S.overhangFront);
      return smoothstep(-0.05, 0.15, out);
    };
    const face = (id: string): V3 => {
      const i = item(id);
      return [(i.bounds.min[0] + i.bounds.max[0]) / 2, i.place[1] + i.height - 0.12, i.bounds.max[2]];
    };
    // the back wall inside, from the middle of its height up: shaded all round her loop
    for (let t = 0; t < 16; t += 0.5) for (const x of [S.x0 + 0.3, (S.x0 + S.x1) / 2, S.x1 - 0.3]) for (const f of [0.5, 0.75, 0.95]) {
      expect(roofOpen([x, S.ground + f * S.eave, S.zBack + 0.1], lightAt(t)), `the back wall at ${t} s`).toBeLessThan(0.01);
    }
    // nearest the glass (the start of the loop) she is over the stable's front: the ox and the donkey in the shade
    for (const id of ["ox", "donkey"]) expect(roofOpen(face(id), lightAt(0)), `${id} under the roof`).toBeLessThan(0.05);
    // (the Child, Mary and Joseph lie and stand at the stable's front, under an eave only 0.14 deep:
    // from in front of the glass she reaches them, as she would; the Child least)
    expect(roofOpen([L.child.x, L.child.y, L.child.z], lightAt(0))).toBeLessThan(0.3);
    // the roof's thatch, the tongue's lamb and the near wise man are in it
    expect(roofOpen([0, S.ground + S.ridge + S.thatch, -0.9], lightAt(0))).toBeCloseTo(1, 5);
    expect(roofOpen(item("lamb").place, lightAt(0))).toBeCloseTo(1, 5);
    expect(roofOpen(face("king-gold"), lightAt(0))).toBeGreaterThan(0.8);
    const fs = (solid as unknown as { material: { fragmentShader: string } }).material.fragmentShader;
    expect(fs).toContain(`float e = ${e.toFixed(4)};`);
    expect(fs).toContain("roofOpen(vAWorld, uALPos)");
    // per pixel: the stable's boards are long faces
    expect((solid as unknown as { material: { vertexShader: string } }).material.vertexShader).not.toContain("roofOpen");
  });

  it("every source lights the shelf: the star (still, soft pool on the back wall), the angel, the lantern, the Child and the town's windows", () => {
    scene.update(0);
    const lights = shelfLights();
    expect(lights.length).toBe(5);
    expect(d.pointLights).toBe(5);
    const at = (p: V3) => lights.find((l) => Math.hypot(l.p[0] - p[0], l.p[1] - p[1], l.p[2] - p[2]) < 1e-6);
    const star = at(L.lights.star.pos)!;
    expect(star.i).toBeCloseTo(LP.shelf.star * motionAt(0, LP).starLight, 6);
    expect(star.d).toBe(LP.shelf.starReach);
    // its reach: past the back wall straight behind it (11.1 cm), so the wall has a pool there
    // fading toward its corners, and the books' front halves are well within it
    const toWall = Math.hypot(0, 0, L.star.z - BACK_Z);
    expect(LP.shelf.starReach).toBeGreaterThan(toWall + 1);
    expect(LP.shelf.starReach).toBeLessThan(Math.hypot(HALF_W, WINDOW.height - L.star.y, L.star.z - BACK_Z) + 2);
    expect(at(L.lights.lantern.pos)).toBeDefined();
    expect(at(L.lights.manger.pos)).toBeDefined();
    const town = at(LP.shelf.townPos)!;
    expect(town.i).toBeGreaterThan(0);
    // the town's light in front of its houses, above the hill
    expect(LP.shelf.townPos[2]).toBeGreaterThan(Math.max(...L.bethlehem.map((h) => h.z)) - 0.5);
    expect(LP.shelf.townPos[1]).toBeGreaterThan(makeHill(L).height(LP.shelf.townPos[0], LP.shelf.townPos[2]) + 0.3);
  });
});
