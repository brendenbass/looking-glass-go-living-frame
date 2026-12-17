// The nativity scene (PLAN-nativity.md): its settings, the picture's bounds from the plan, the
// loop that closes exactly, the order of arriving and leaving, and what the built scene holds.
import { describe, expect, it } from "vitest";
import { applyUrlOverrides, defaultConfig } from "../src/config";
import { loopPhase, type V3 } from "../src/scene/globeLayout";
import {
  ARRIVAL,
  BACK_Z,
  BETHLEHEM,
  CHILD,
  FIGURES,
  FRONT_X_LIMIT,
  HAZE,
  HILL,
  LANTERN,
  LIGHTS,
  MANGER,
  MOTION,
  NATIVITY_LOOP_RANGE,
  PALMS,
  STABLE,
  STABLE_MID_X,
  STAR,
  STRAW_HEAP,
  FRONT_BOTTOM,
  LEVELS,
  LEAVING,
  WALL_GAP,
  WINDOW,
  PATH,
  PATH_CUT,
  EYE,
  centreView,
  viewEye,
  makeHill,
  motionAt,
  nativityViewAt,
  stageIn,
  windowTwinkle,
  type Stage,
} from "../src/scene/nativityLayout";
import { NativityScene } from "../src/scene/nativity";
import { viewCounts } from "./viewRaster";

function parse(search: string) {
  const cfg = defaultConfig();
  const warnings = applyUrlOverrides(cfg, search);
  return { cfg, warnings };
}
const fig = (id: string) => {
  const f = FIGURES.find((x) => x.id === id);
  if (!f) throw new Error(`no figure ${id}`);
  return f;
};
const HALF_W = WINDOW.width / 2;

describe("the nativity's settings", () => {
  it("are read in offline mode, with defaults; the snow globe stays out", () => {
    const a = parse("?offline=1&scene=nativity");
    expect(a.warnings).toEqual([]);
    expect(a.cfg.nativity).toEqual({ loopS: NATIVITY_LOOP_RANGE.default, shown: true, arriveS: 0, leaveS: 0 });
    expect(a.cfg.globe).toBeNull();
    const b = parse("?offline=1&scene=nativity&nativityIn=0&nativityLoopS=14.5&nativityArriveS=8&nativityLeaveS=7");
    expect(b.warnings).toEqual([]);
    expect(b.cfg.nativity).toEqual({ loopS: 14.5, shown: false, arriveS: 8, leaveS: 7 });
  });

  it("refuses bad values, never clamping them", () => {
    for (const bad of ["nativityIn=2", "nativityLoopS=11", "nativityLoopS=20.5", "nativityLoopS=16.25", "nativityArriveS=31", "nativityLeaveS=-1", "nativityArriveS="]) {
      const r = parse(`?offline=1&scene=nativity&${bad}`);
      expect(r.warnings, bad).toHaveLength(1);
      expect(r.cfg.nativity, bad).toEqual({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 });
    }
  });

  it("does nothing outside offline mode, and keeps each scene's settings to itself", () => {
    expect(parse("?scene=nativity").warnings).toEqual(["ignored scene=nativity (offline mode only)"]);
    expect(parse("?scene=nativity").cfg.nativity).toBeNull();
    expect(parse("?offline=1&nativityIn=0").warnings).toEqual(["ignored nativityIn=0 (needs scene=nativity)"]);
    expect(parse("?offline=1&scene=globe&nativityLoopS=16").warnings).toEqual(["ignored nativityLoopS=16 (needs scene=nativity)"]);
    expect(parse("?offline=1&scene=nativity&framing=shelf").warnings).toEqual(["ignored framing=shelf (needs scene=globe)"]);
    expect(parse("?offline=1&scene=crib").warnings).toEqual(["ignored scene=crib (use scene=globe or scene=nativity)"]);
  });

  it("leaves the snow globe's settings as they were", () => {
    const g = parse("?offline=1&scene=globe&framing=mountain&slope=near&time=night");
    expect(g.warnings).toEqual([]);
    expect(g.cfg.globe).toMatchObject({ framing: "mountain", slope: "near", time: "night" });
    expect(g.cfg.nativity).toBeNull();
  });
});

describe("the picture, within the plan's bounds", () => {
  it("the stable: about 4 cm wide and 3.2 cm tall, a little left of the middle, at the glass", () => {
    const roofW = STABLE.x1 - STABLE.x0 + 2 * STABLE.overhangSide;
    expect(roofW).toBeGreaterThan(3.7);
    expect(roofW).toBeLessThan(4.3);
    expect(STABLE.ridge + STABLE.thatch).toBeGreaterThan(3.0);
    expect(STABLE.ridge + STABLE.thatch).toBeLessThan(3.45);
    expect(STABLE_MID_X).toBeLessThan(0);
    expect(STABLE_MID_X).toBeGreaterThan(-0.8);
    expect(STABLE.zFront + STABLE.overhangFront).toBeLessThanOrEqual(0.05);
    // the back wall stands a little behind the sharp zone, to leave the animals room behind the manger
    expect(STABLE.zBack).toBeGreaterThan(-1.8);
  });

  it("the manger in its middle with the Child; Mary at its left, Joseph at its right, the ox and donkey behind it", () => {
    expect(Math.abs(MANGER.x - STABLE_MID_X)).toBeLessThan(0.2);
    expect(Math.abs(CHILD.x - MANGER.x)).toBeLessThan(0.05);
    expect(CHILD.y).toBeGreaterThan(MANGER.rim);
    expect(fig("mary").x).toBeLessThan(MANGER.x - MANGER.length / 2);
    expect(fig("joseph").x).toBeGreaterThan(MANGER.x + MANGER.length / 2);
    for (const id of ["ox", "donkey"]) expect(fig(id).z, id).toBeLessThan(MANGER.z - MANGER.width / 2);
    // Mary and Joseph turned toward the Child (and partly toward the viewer)
    expect(fig("mary").face).toBeGreaterThan(20);
    expect(fig("joseph").face).toBeLessThan(-20);
    for (const id of ["mary", "joseph", "child", "ox", "donkey"]) {
      expect(fig(id).z, id).toBeLessThanOrEqual(0);
      expect(fig(id).z, id).toBeGreaterThanOrEqual(-1.5);
    }
  });

  it("figures are crib-sized: 1.6 to 2.0 cm standing (a crown or ears included up to 2.05), about 1.2 kneeling", () => {
    for (const id of ["joseph", "shepherd-standing", "king-gold", "king-frankincense", "king-myrrh", "angel"]) {
      expect(fig(id).height, id).toBeGreaterThanOrEqual(1.6);
      expect(fig(id).height, id).toBeLessThanOrEqual(2.05);
    }
    for (const id of ["mary", "shepherd-kneeling"]) {
      expect(fig(id).height, id).toBeGreaterThanOrEqual(1.1);
      expect(fig(id).height, id).toBeLessThanOrEqual(1.3);
    }
  });

  it("in front of the glass only the lamb, its straw and the star, none reaching the outer fifth of the window", () => {
    expect(FRONT_X_LIMIT).toBeCloseTo(HALF_W - WINDOW.width / 5, 9);
    const front = FIGURES.filter((f) => f.z > 0);
    expect(front.map((f) => f.id)).toEqual(["lamb"]);
    const lamb = fig("lamb");
    expect(lamb.z).toBeLessThanOrEqual(0.8);
    expect(Math.abs(lamb.x) + 0.3).toBeLessThan(FRONT_X_LIMIT);
    expect(Math.abs(STRAW_HEAP.x) + STRAW_HEAP.rx * 1.12).toBeLessThan(FRONT_X_LIMIT);
    expect(STRAW_HEAP.z1).toBeLessThanOrEqual(0.45);
    expect(Math.abs(STAR.x) + STAR.outer).toBeLessThan(FRONT_X_LIMIT);
    expect(STAR.z + STAR.depth).toBeLessThanOrEqual(0.8);
  });

  it("the star: eight points, solid (real thickness), high in the window at or just in front of the glass", () => {
    expect(STAR.points).toBe(8);
    expect(STAR.depth).toBeGreaterThan(0.15);
    expect(STAR.y).toBeGreaterThan(10.3);
    expect(STAR.y).toBeLessThan(11.5);
    expect(STAR.y + STAR.outer).toBeLessThan(WINDOW.height - 0.5);
    expect(STAR.z).toBeGreaterThanOrEqual(0);
    expect(STAR.z).toBeLessThanOrEqual(0.5);
  });

  it("the angel over the stable roof, about half a centimetre behind the glass", () => {
    const a = fig("angel");
    expect(a.y).toBeGreaterThan(STABLE.ridge + STABLE.thatch);
    expect(a.z).toBeGreaterThan(-0.8);
    expect(a.z).toBeLessThan(-0.3);
    expect(a.x).toBeGreaterThan(STABLE.x0);
    expect(a.x).toBeLessThan(STABLE.x1);
  });

  it("left, near the glass: two shepherds (one standing with a crook, one kneeling) and three sheep, between 0.4 and 2.2 cm behind the glass (N5)", () => {
    const left = FIGURES.filter((f) => f.stage === "shepherds" && f.id !== "lamb");
    expect(left.filter((f) => f.kind === "shepherd-standing")).toHaveLength(1);
    expect(left.filter((f) => f.kind === "shepherd-kneeling")).toHaveLength(1);
    expect(left.filter((f) => f.kind === "sheep")).toHaveLength(3);
    for (const f of left) {
      expect(f.x, f.id).toBeLessThan(STABLE.x0);
      expect(f.z, f.id).toBeLessThanOrEqual(-0.4);
      expect(f.z, f.id).toBeGreaterThanOrEqual(-2.2);
      expect(f.level, f.id).toMatch(/^left-/);
    }
    // the shepherds at the foot, near the glass; the sheep on the steps above them
    for (const id of ["shepherd-standing", "shepherd-kneeling"]) expect(fig(id).z, id).toBeGreaterThan(-0.7);
    expect(left.filter((f) => f.moves === "graze")).toHaveLength(1);
  });

  it("right, near the glass: three wise men, each a different rich colour with a crown and one gift; two side by side, the third behind and above them; the camel behind, turned toward the viewer (N5)", () => {
    const kings = FIGURES.filter((f) => f.kind === "king");
    expect(kings).toHaveLength(3);
    expect(new Set(kings.map((k) => k.gift))).toEqual(new Set(["gold", "frankincense", "myrrh"]));
    expect(new Set(kings.map((k) => k.colors["robe"])).size).toBe(3);
    for (const k of kings) {
      expect(k.colors["crown"], k.id).toBeDefined();
      expect(k.x, k.id).toBeGreaterThan(STABLE.x1);
      expect(k.z, k.id).toBeLessThanOrEqual(-0.4);
      expect(k.z, k.id).toBeGreaterThanOrEqual(-2.2);
      expect(k.face, k.id).toBeLessThan(-30); // toward the stable
    }
    const level = (id: string) => LEVELS.find((l) => l.id === fig(id).level)!.y;
    expect(fig("king-myrrh").z).toBeLessThan(Math.min(fig("king-gold").z, fig("king-frankincense").z));
    expect(level("king-myrrh")).toBeGreaterThan(Math.max(level("king-gold"), level("king-frankincense")) + 1.5);
    const camel = fig("camel");
    for (const k of kings) expect(camel.z).toBeLessThan(k.z);
    expect(camel.z).toBeGreaterThanOrEqual(-3.5);
    expect(camel.face).toBeLessThan(0);
    expect(camel.face).toBeGreaterThan(-45);
  });

  it("Bethlehem far back on the hilltop: flat-roofed and domed houses, two or three warm windows, two palms", () => {
    for (const h of BETHLEHEM) {
      expect(h.z - h.d / 2).toBeGreaterThanOrEqual(BACK_Z);
      expect(h.z + h.d / 2).toBeLessThanOrEqual(-5.0);
      expect(Math.abs(h.x) + h.w / 2).toBeLessThan(HALF_W);
    }
    expect(BETHLEHEM.some((h) => h.roof === "dome")).toBe(true);
    expect(BETHLEHEM.filter((h) => h.roof === "flat").length).toBeGreaterThanOrEqual(3);
    const lit = BETHLEHEM.flatMap((h) => h.windows).filter((w) => w.lit).length;
    expect(lit).toBeGreaterThanOrEqual(2);
    expect(lit).toBeLessThanOrEqual(3);
    expect(PALMS).toHaveLength(2);
    for (const p of PALMS) expect(p.z).toBeLessThanOrEqual(-5.0);
  });

  it("the hillside: the board in front, rising from just behind the glass to the back wall, banked at the book walls", () => {
    const hill = makeHill();
    expect(HILL.zFront).toBeLessThan(-0.2);
    expect(HILL.zFront).toBeGreaterThan(-0.7);
    expect(hill.height(0, 0)).toBe(0);
    expect(hill.height(-3, -0.1)).toBe(0);
    let prev = -1;
    for (let z = HILL.zFront - 0.01; z > BACK_Z; z -= 0.25) {
      const y = hill.raw(0, z);
      expect(y, `z ${z.toFixed(2)}`).toBeGreaterThanOrEqual(prev - 0.12); // rocky, but always rising overall
      prev = Math.max(prev, y);
    }
    expect(hill.raw(0, BACK_Z + 0.05)).toBeGreaterThan(6.5);
    expect(hill.raw(HALF_W - 0.02, -2)).toBeGreaterThan(hill.raw(0, -2) + 0.5);
  });

  it("the wise men's track is cut level across into the hill, and climbs from the stable toward Bethlehem", () => {
    const hill = makeHill();
    for (let i = 1; i < PATH.length; i++) {
      const [ax, az] = PATH[i - 1]!, [bx, bz] = PATH[i]!;
      const mx = (ax + bx) / 2, mz = (az + bz) / 2;
      const l = Math.hypot(bx - ax, bz - az);
      const nx = -(bz - az) / l, nz = (bx - ax) / l;
      const k = PATH_CUT.level * 0.9;
      // (where the track comes down onto the board, there is no slope to cut into)
      if (mz + Math.abs(nz) * k > HILL.zFront) continue;
      expect(hill.raw(mx + nx * k, mz + nz * k), `segment ${i}`).toBeCloseTo(hill.raw(mx - nx * k, mz - nz * k), 6);
    }
    const ends = [PATH[2]!, PATH[PATH.length - 1]!];
    expect(hill.raw(ends[1]![0], ends[1]![1])).toBeGreaterThan(hill.raw(ends[0]![0], ends[0]![1]) + 5);
  });

  it("Bethlehem sits back in the night haze: the star's light on it cut, a little blue added", () => {
    expect(HAZE.z0).toBeLessThan(-5);
    for (const h of BETHLEHEM) expect(h.z, `house at ${h.x}`).toBeLessThan(HAZE.z0);
    expect(HAZE.starCut).toBeGreaterThan(0.5);
    expect(HAZE.blue[2]).toBeGreaterThan(2 * HAZE.blue[0]);
  });

  it("level patches are exactly level across their footprint", () => {
    const hill = makeHill();
    const y = hill.cut({ x: 0.2, z: -4.3, w: 0.7, d: 0.7 });
    for (const [dx, dz] of [[0, 0], [0.3, 0.3], [-0.34, 0.2], [0.1, -0.34]] as [number, number][]) expect(hill.height(0.2 + dx, -4.3 + dz)).toBe(y);
    for (const l of LEVELS) for (const [u, w] of [[0.01, 0.01], [0.99, 0.01], [0.01, 0.99], [0.99, 0.99], [0.5, 0.5]] as [number, number][]) {
      expect(hill.height(l.x0 + (l.x1 - l.x0) * u, l.z0 + (l.z1 - l.z0) * w), l.id).toBe(l.y);
    }
  });

  it("no two level patches overlap (N2): the side groups' shared levels, the stable's, the houses'", () => {
    const rects = [
      ...LEVELS.map((l) => ({ id: l.id, x0: l.x0, x1: l.x1, z0: l.z0, z1: l.z1 })),
      { id: "stable", x0: STABLE_MID_X - (STABLE.x1 - STABLE.x0 + 0.5) / 2, x1: STABLE_MID_X + (STABLE.x1 - STABLE.x0 + 0.5) / 2, z0: (STABLE.zFront + STABLE.zBack) / 2 - 0.05 - (STABLE.zFront - STABLE.zBack + 0.45) / 2, z1: (STABLE.zFront + STABLE.zBack) / 2 - 0.05 + (STABLE.zFront - STABLE.zBack + 0.45) / 2 },
      ...BETHLEHEM.map((h, i) => ({ id: `house-${i + 1}`, x0: h.x - (h.w + 0.3) / 2, x1: h.x + (h.w + 0.3) / 2, z0: h.z - (h.d + 0.3) / 2, z1: h.z + (h.d + 0.3) / 2 })),
    ];
    for (let a = 0; a < rects.length; a++) for (let b = a + 1; b < rects.length; b++) {
      const A = rects[a]!, B = rects[b]!;
      if (A.id.startsWith("house") && B.id.startsWith("house")) continue; // the houses touch each other on the hilltop, as built before
      const over = Math.min(A.x1, B.x1) > Math.max(A.x0, B.x0) && Math.min(A.z1, B.z1) > Math.max(A.z0, B.z0);
      expect(over, `${A.id} and ${B.id}`).toBe(false);
    }
    // every side figure stands well inside its level
    for (const f of FIGURES) {
      if (!f.level) continue;
      const l = LEVELS.find((x) => x.id === f.level)!;
      expect(f.x > l.x0 && f.x < l.x1 && f.z > l.z0 && f.z < l.z1, f.id).toBe(true);
    }
  });

  it("every light has a source you can see, and sits on it", () => {
    expect(LIGHTS.star.pos).toEqual([STAR.x, STAR.y, STAR.z]);
    expect(Math.hypot(LIGHTS.lantern.pos[0] - LANTERN.x, LIGHTS.lantern.pos[1] - LANTERN.y, LIGHTS.lantern.pos[2] - LANTERN.z)).toBeLessThan(0.1);
    expect(Math.hypot(LIGHTS.manger.pos[0] - CHILD.x, LIGHTS.manger.pos[1] - CHILD.y, LIGHTS.manger.pos[2] - CHILD.z)).toBeLessThan(0.35);
    // the lantern beside Joseph, on the stable's right front post
    expect(Math.abs(LANTERN.x - fig("joseph").x)).toBeLessThan(0.8);
    expect(Math.abs(LANTERN.x - STABLE.x1)).toBeLessThan(0.35);
    // the night fill is deep blue
    expect(LIGHTS.sky[2]).toBeGreaterThan(2 * LIGHTS.sky[0]);
  });
});

describe("the staying loop", () => {
  const T = NATIVITY_LOOP_RANGE.default;

  it("closes exactly: the frame after the loop is its first frame", () => {
    expect(loopPhase(T, T)).toBe(0);
    expect(motionAt(loopPhase(T, T))).toEqual(motionAt(0));
    expect(motionAt(loopPhase(3 * T, T))).toEqual(motionAt(0));
  });

  it("runs on without a jump: its last moment leads into its first (the star by its own symmetry)", () => {
    const a = motionAt(1 - 1e-7), b = motionAt(0);
    expect(a.starAngle).toBeCloseTo(b.starAngle + (2 * Math.PI) / STAR.points, 5);
    for (const k of ["starScale", "starLight", "lantern", "manger", "angelLift", "wing", "graze", "ear"] as const) expect(a[k], k).toBeCloseTo(b[k], 5);
    for (const off of [0, 0.37, 0.74]) expect(windowTwinkle(1 - 1e-7, off)).toBeCloseTo(windowTwinkle(0, off), 5);
  });

  it("everything moves a whole number of times a loop; nothing walks", () => {
    for (const k of ["starSwells", "lanternBreaths", "mangerBreaths", "angelBobs", "wingBeats", "windowTwinkles"] as const) expect(Number.isInteger(MOTION[k]), k).toBe(true);
    expect(MOTION.starTurns * STAR.points).toBe(1);
  });

  it("the sheep lowers its head and lifts it again once; the donkey's ear flicks once, still the rest of the loop", () => {
    expect(motionAt(0).graze).toBe(0);
    expect(motionAt(0.5).graze).toBeCloseTo((MOTION.grazeDeg * Math.PI) / 180, 9);
    let flicks = 0;
    for (let k = 0; k < 480; k++) {
      const e = motionAt(k / 480).ear;
      expect(e).toBeGreaterThanOrEqual(0);
      if (e > 0 && motionAt((k - 1) / 480).ear === 0) flicks++;
    }
    expect(flicks).toBe(1);
    expect(motionAt(0).ear).toBe(0);
  });

  it("the breathing is gentle: the lights within 15 %, the star's size within 5 %", () => {
    for (let k = 0; k < 64; k++) {
      const m = motionAt(k / 64);
      expect(Math.abs(m.lantern - 1)).toBeLessThanOrEqual(0.15);
      expect(Math.abs(m.manger - 1)).toBeLessThanOrEqual(0.15);
      expect(Math.abs(m.starScale - 1)).toBeLessThanOrEqual(0.05);
    }
  });
});

describe("arriving and leaving", () => {
  const A = 8, T = 16, L = 7, FPS = 30;
  const frame = (k: number) => nativityViewAt(k / FPS, A, T, L);

  it("arrives in the story's order: the star, the hill and Bethlehem, the stable, the ox and donkey, Mary and Joseph, the Child, the angel, the shepherds, the wise men", () => {
    const order: Stage[] = ["star", "hill", "bethlehem", "stable", "animals", "family", "child", "angel", "shepherds", "kings"];
    for (let i = 1; i < order.length; i++) expect(ARRIVAL[order[i]!][0], order[i]).toBeGreaterThan(ARRIVAL[order[i - 1]!][0]);
    expect(ARRIVAL.star[0]).toBe(0);
    expect(ARRIVAL.mangerGlow[0]).toBeGreaterThan(ARRIVAL.child[0]);
    expect(ARRIVAL.lantern[0]).toBeGreaterThan(ARRIVAL.family[0]);
    for (const [, [a, b]] of Object.entries(ARRIVAL)) {
      expect(b).toBeGreaterThan(a);
      expect(b).toBeLessThanOrEqual(1);
    }
  });

  it("begins and ends on the empty shelf, still for a few frames", () => {
    const n = (A + T + L) * FPS;
    for (const k of [0, 1, 2, 3, 4]) expect(frame(k).shown, `frame ${k}`).toBe(false);
    for (const k of [n - 1, n - 2, n - 5, n - 10]) expect(frame(k).shown, `frame ${k}`).toBe(false);
  });

  it("joins exactly: everything is in before the loop starts, and the leaving starts from the loop's first picture", () => {
    const fA = A * FPS, fT = T * FPS;
    expect(frame(fA - 1).grow).toBe(1);
    expect(frame(fA)).toMatchObject({ grow: 1, shown: true, part: "staying" });
    const after = frame(fA + fT), first = frame(fA);
    expect(after.part).toBe("leaving");
    expect(after.grow).toBe(1);
    expect(loopPhase(after.loopT, T)).toBe(loopPhase(first.loopT, T));
    expect(loopPhase(first.loopT, T)).toBe(0);
  });

  it("leaves: the wise men first; the Child, Mary and Joseph together with the manger's glow; then the animals, the stable, the land, the star last (N17)", () => {
    const at = (v: number) => nativityViewAt(A + T + v * L, A, T, L).grow;
    const g = at(0.2);
    expect(stageIn("kings", g, true)).toBeLessThan(1);
    expect(stageIn("star", g, true)).toBe(1);
    const late = at(0.9);
    expect(stageIn("kings", late, true)).toBe(0);
    expect(stageIn("star", late, true)).toBeGreaterThan(0);
    // the Child never leaves Mary and Joseph at an empty crib: they, and the glow, go as one
    for (let v = 0; v <= 1; v += 0.01) {
      const gg = at(v);
      for (const s of ["child", "mangerGlow", "lantern"] as const) expect(stageIn(s, gg, true), `${s} at ${v.toFixed(2)}`).toBe(stageIn("family", gg, true));
    }
    // the order they begin to go (as grow falls from 1), each after the one before
    const order = ["kings", "shepherds", "angel", "family", "animals", "stable", "bethlehem", "hill", "star"] as const;
    for (let i = 1; i < order.length; i++) expect(LEAVING[order[i]!][1], order[i]).toBeLessThan(LEAVING[order[i - 1]!][1]);
    expect(LEAVING.family[0]).toBeGreaterThanOrEqual(LEAVING.animals[1]);
    expect(LEAVING.star[0]).toBe(0);
    // arriving is as planned
    expect(stageIn("child", 0.6)).toBe(stageIn("child", 0.6, false));
    expect(ARRIVAL.child[0]).toBeGreaterThan(ARRIVAL.family[0]);
  });

  it("without arriving or leaving, the scene simply stays", () => {
    for (const t of [0, 3, 100]) expect(nativityViewAt(t, 0, T, 0)).toEqual({ loopT: t, grow: 1, shown: true, part: "staying" });
  });
});

describe("the built scene", () => {
  const scene = NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 });
  const d = scene.describe();
  const item = (id: string) => {
    const i = d.items.find((x) => x.id === id);
    if (!i) throw new Error(`nothing built as ${id}`);
    return i;
  };
  const LEFT = ["shepherd-kneeling", "shepherd-standing", "sheep-a", "sheep-b", "sheep-c"];
  const RIGHT = ["king-gold", "king-frankincense", "king-myrrh", "camel"];

  // the solid mesh as built (rest pose), for the checks drawn as the display's views see it
  const solid = scene.group.children.find((o) => o.name === "nativity-solid") as unknown as { geometry: { getAttribute(n: string): { array: ArrayLike<number> }; getIndex(): { array: ArrayLike<number> } } };
  const mesh = { pos: solid.geometry.getAttribute("position").array, idx: solid.geometry.getIndex().array };
  const PERSONS = ["mary", "joseph", "angel", "shepherd-kneeling", "shepherd-standing", "king-gold", "king-frankincense", "king-myrrh"];
  const SHEEP = ["sheep-a", "sheep-b", "sheep-c"];
  const parts = [...PERSONS, ...SHEEP].map((id) => [item(id).verts!]);
  const camelParts = [[item("camel").marks!["head"]!], [item("camel").marks!["hump"]!], [item("camel").verts!]];
  const all = [...parts, ...camelParts];
  const group = all.map((_, i) => (i >= parts.length ? 100 : i));
  const counted = new Map<number, ReturnType<typeof viewCounts>>();
  const countsAt = (v: number) => {
    if (!counted.has(v)) counted.set(v, viewCounts(mesh, v, all, { group }));
    return counted.get(v)!;
  };
  const pct = (c: { alone: number; seen: number }) => (100 * c.seen) / Math.max(1, c.alone);

  it("the side figures stand apart in the centre view: none hides another or is hidden by the stable, all three sheep whole; none within 0.4 cm of a book wall", () => {
    for (const v of [32, 33]) {
      const c = countsAt(v);
      [...PERSONS, ...SHEEP].forEach((id, i) => expect(pct(c[i]!.whole), `${id} in view ${v}`).toBeGreaterThanOrEqual(99));
    }
    for (const id of LEFT) expect(item(id).bounds.min[0], id).toBeGreaterThanOrEqual(-WINDOW.width / 2 + WALL_GAP - 0.01);
    for (const id of RIGHT) expect(item(id).bounds.max[0], id).toBeLessThanOrEqual(WINDOW.width / 2 - WALL_GAP);
  });

  it("every person whole in views 8 to 57; head and upper body in views 0 and 65; the camel's head and hump in every view (N5)", () => {
    for (const v of [8, 16, 24, 41, 49, 57]) {
      const c = countsAt(v);
      PERSONS.forEach((id, i) => expect(pct(c[i]!.whole), `${id} in view ${v}`).toBeGreaterThanOrEqual(99));
    }
    for (const v of [0, 65]) {
      const c = countsAt(v);
      PERSONS.forEach((id, i) => expect(pct(c[i]!.top), `${id}'s head and upper body in view ${v}`).toBeGreaterThanOrEqual(98));
    }
    for (const v of [0, 8, 16, 24, 33, 41, 49, 57, 65]) {
      const c = countsAt(v);
      expect(pct(c[parts.length]!.top), `the camel's head in view ${v}`).toBeGreaterThanOrEqual(98);
      expect(pct(c[parts.length + 1]!.top), `the camel's hump in view ${v}`).toBeGreaterThanOrEqual(98);
    }
  });

  it("the ox's and the donkey's muzzles stand clear of the Child, over the manger's rim (N1)", () => {
    const P = mesh.pos;
    const pts = (r: [number, number]) => {
      const out: [number, number][] = [];
      for (let i = r[0]; i < r[1]; i++) out.push(centreView([P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!]));
      return out;
    };
    const child = pts(item("child").verts!);
    const childTop = Math.max(...child.map((q) => q[1]));
    for (const a of ["ox", "donkey"]) {
      const r = item(a).marks!["muzzle"]!;
      const m = pts(r);
      let gap = Infinity;
      for (const p of m) for (const q of child) gap = Math.min(gap, Math.hypot(p[0] - q[0], p[1] - q[1]));
      expect(gap, `${a}: the least gap between its muzzle and the Child, seen from the centre`).toBeGreaterThanOrEqual(0.15);
      expect(Math.min(...m.map((p) => p[1])), a).toBeGreaterThan(childTop);
      let low = Infinity;
      for (let i = r[0]; i < r[1]; i++) low = Math.min(low, P[i * 3 + 1]!);
      expect(low, `${a}: its muzzle above the manger's rim`).toBeGreaterThan(MANGER.rim + 0.2);
    }
  });

  it("every vertex of every figure on or above the drawn ground, and every figure's lowest point on it (N2)", () => {
    // the drawn ground: the hill's grid (its rows run from the front back, 65 points a row) and, in
    // the stable, its floor
    const R = solid.geometry.getAttribute("aRise").array;
    const gi: number[] = [];
    for (let i = 0; i < R.length / 2; i++) if (R[i * 2] === 1 && R[i * 2 + 1] === 0) gi.push(i);
    const P = mesh.pos;
    const NX = 65, rows = gi.length / NX;
    const gp = (r: number, c: number): V3 => [P[gi[r * NX + c]! * 3]!, P[gi[r * NX + c]! * 3 + 1]!, P[gi[r * NX + c]! * 3 + 2]!];
    const zr = Array.from({ length: rows }, (_, r) => gp(r, 0)[2]), xc = Array.from({ length: NX }, (_, c) => gp(0, c)[0]);
    const groundAt = (x: number, z: number): number => {
      const inStable = x > STABLE.x0 - 0.16 && x < STABLE.x1 + 0.16 && z > STABLE.zBack - 0.14 && z < 0;
      if (z > zr[0]!) return inStable ? STABLE.floor : 0;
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
      return inStable ? Math.max(g, STABLE.floor) : g;
    };
    for (const f of FIGURES) {
      if (f.kind === "angel" || f.kind === "child" || f.kind === "lamb") continue;
      const [a, b] = item(f.id).verts!;
      let worstSunk = 0, lowest = Infinity;
      for (let i = a; i < b; i++) {
        const x = P[i * 3]!, y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
        const gy = groundAt(x, z);
        worstSunk = Math.max(worstSunk, gy - y);
        lowest = Math.min(lowest, y - gy);
      }
      expect(worstSunk, `${f.id}: sunk into the ground by`).toBeLessThan(0.02);
      expect(lowest, `${f.id}: its lowest point above the ground by`).toBeLessThan(0.02);
    }
  });

  it("in front of the glass everything stays above the window's bottom edge from every view (y at least 0.123 z + 0.03), the straw ending by z +0.45 (N3)", () => {
    const P = mesh.pos;
    let n = 0;
    for (let i = 0; i < P.length / 3; i++) {
      const y = P[i * 3 + 1]!, z = P[i * 3 + 2]!;
      if (z <= 0 || y > 5) continue; // the star is high in the window
      n++;
      expect(y, `a point at z ${z.toFixed(3)}`).toBeGreaterThanOrEqual(FRONT_BOTTOM.k * z + FRONT_BOTTOM.margin - 1e-6);
      expect(z).toBeLessThanOrEqual(STRAW_HEAP.z1 + 1e-6);
    }
    expect(n).toBeGreaterThan(100);
    // the bound itself: from the lowest eye (the centre view, the eye at half the window's height),
    // a point at height y, z in front of the glass is seen above the window's bottom edge if
    // y > z * EYE.y / EYE.distance; the margin keeps it clear in every view
    expect(FRONT_BOTTOM.k).toBeCloseTo(EYE.y / EYE.distance, 3);
  });

  it("the star: eight-fold, the same after an eighth of a turn; its front tip no farther forward than z +0.5 at full swell (N9)", () => {
    const P = mesh.pos;
    const R = solid.geometry.getAttribute("aPart").array;
    const pts: V3[] = [];
    for (let i = 0; i < P.length / 3; i++) if (R[i * 4] === 1) pts.push([P[i * 3]!, P[i * 3 + 1]!, P[i * 3 + 2]!]);
    expect(pts.length).toBeGreaterThan(40);
    const a = Math.PI / 4;
    for (const p of pts) {
      const dx = p[0] - STAR.x, dy = p[1] - STAR.y;
      const q: V3 = [STAR.x + dx * Math.cos(a) - dy * Math.sin(a), STAR.y + dx * Math.sin(a) + dy * Math.cos(a), p[2]];
      expect(Math.min(...pts.map((o) => Math.hypot(o[0] - q[0], o[1] - q[1], o[2] - q[2])))).toBeLessThan(1e-4);
    }
    const front = Math.max(...pts.map((p) => p[2]));
    expect(STAR.z + (front - STAR.z) * (1 + MOTION.starSwellK)).toBeLessThanOrEqual(0.5);
  });

  it("the star's glow is brightest at the star's edge and only falls with distance: no dark ring, nothing over the star's faces (P1)", () => {
    const glows = scene.group.children.find((o) => o.name === "nativity-glows") as unknown as { material: { vertexShader: string; fragmentShader: string } };
    const vs = glows.material.vertexShader, fs = glows.material.fragmentShader;
    // the falloff (as the fragment shader has it), and no hole round the star: only the lantern's glass is masked
    expect(fs).toContain("float a = exp(-r * r * 9.0) * (1.0 - smoothstep(0.85, 1.0, r));");
    expect(vs).toContain("vHole = mode == 1 ? 1.0 : 0.0;");
    // the star's glow lies behind the star at its fullest, so the star's own faces hide its middle
    expect(vs).toContain(`push = -(${STAR.depth.toFixed(3)} * uStarScale * uStarIn + 0.03);`);
    for (const swell of [1 - MOTION.starSwellK, 1, 1 + MOTION.starSwellK]) expect(STAR.depth * swell + 0.03).toBeGreaterThan(STAR.depth * swell);
    // outward from the star's edge between two points (its inner corner), along each of the eight
    // lines between the points: the glow's brightness never rises
    const smooth = (a: number, b: number, x: number) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
    const falloff = (r: number) => Math.exp(-r * r * 9) * (1 - smooth(0.85, 1, r));
    const size = 2.0;
    for (const swell of [1 - MOTION.starSwellK, 1 + MOTION.starSwellK]) {
      let prev = Infinity;
      for (let d = STAR.inner * swell; d <= size * swell; d += 0.005) {
        const a = falloff(d / (size * swell));
        expect(a, `${d.toFixed(3)} cm from the middle`).toBeLessThanOrEqual(prev + 1e-12);
        prev = a;
      }
      expect(falloff((STAR.inner * swell) / (size * swell))).toBeGreaterThan(0.8);
    }
  });

  it("each glow stays centred on its source from the outermost views (N6)", () => {
    const glows = scene.group.children.find((o) => o.name === "nativity-glows") as unknown as { geometry: { getAttribute(n: string): { array: ArrayLike<number> } }; material: { vertexShader: string } };
    // the glow is moved along the line from the eye to its source (toward the eye, or for the star
    // behind it)
    expect(glows.material.vertexShader).toContain("mv.xyz -= normalize(mv.xyz) * push;");
    const pos = glows.geometry.getAttribute("position").array, size = glows.geometry.getAttribute("aSize").array, mode = glows.geometry.getAttribute("aMode").array;
    for (const v of [0, 65]) {
      const eye: V3 = [viewEye(v), EYE.y, EYE.distance];
      for (let i = 0; i < size.length; i += 4) {
        const c: V3 = [pos[i * 3]!, pos[i * 3 + 1]!, pos[i * 3 + 2]!];
        const mv: V3 = [c[0] - eye[0], c[1] - eye[1], c[2] - eye[2]];
        const push = mode[i * 2] === 4 ? -(STAR.depth * (1 + MOTION.starSwellK) + 0.03) : size[i]! * 0.38;
        const l = Math.hypot(...mv), k = push / l;
        const moved: V3 = [c[0] - mv[0] * k, c[1] - mv[1] * k, c[2] - mv[2] * k];
        const onGlass = (p: V3) => [eye[0] + (p[0] - eye[0]) * (EYE.distance / (EYE.distance - p[2])), eye[1] + (p[1] - eye[1]) * (EYE.distance / (EYE.distance - p[2]))];
        const [ax, ay] = onGlass(c), [bx, by] = onGlass(moved);
        expect(Math.hypot(ax! - bx!, ay! - by!), `glow ${i / 4} in view ${v}`).toBeLessThan(1e-6);
      }
    }
  });

  it("every figure stands on the ground (its feet on the hill, the floor or its own level step)", () => {
    const hill = makeHill();
    for (const f of FIGURES) {
      if (f.kind === "angel" || f.kind === "child") continue;
      const b = item(f.id);
      // the lowest point of the figure is on the ground under it (the hill, the floor, the straw), within a millimetre or two
      expect(b.ground, f.id).toBeDefined();
      expect(Math.abs(b.bounds.min[1] - b.ground!), `${f.id}: lowest ${b.bounds.min[1]}, ground ${b.ground}`).toBeLessThan(0.03);
      if (f.level) expect(b.ground, f.id).toBe(LEVELS.find((l) => l.id === f.level)!.y);
      if (f.y === undefined) expect(b.place[1], f.id).toBeGreaterThan(hill.raw(f.x, f.z) - 0.6);
    }
  });

  it("is two meshes, cheap to draw (at most about 12 draw calls a view)", () => {
    expect(d.meshes).toBe(2);
    let meshes = 0;
    scene.group.traverse((o) => {
      if ((o as { isMesh?: boolean }).isMesh) meshes++;
    });
    expect(meshes).toBe(2);
    expect(d.triangles.total).toBeLessThan(80_000);
  });

  it("holds every figure of the plan, as tall as the plan says (within 0.15 cm)", () => {
    for (const f of FIGURES) {
      const b = item(f.id);
      if (f.kind === "child") continue;
      expect(Math.abs(b.height - f.height), `${f.id}: built ${b.height}, planned ${f.height}`).toBeLessThan(0.15);
      expect(b.reach, f.id).toBeGreaterThanOrEqual(b.height);
    }
    // the angel's wings reach above its head; Joseph's staff and the shepherd's crook a little above theirs
    expect(item("angel").reach).toBeGreaterThan(item("angel").height + 0.2);
    for (const id of ["joseph", "shepherd-standing"]) expect(item(id).reach - item(id).height, id).toBeLessThan(0.3);
  });

  it("keeps everything inside the box, and nothing in front of the glass beyond the window's inner part", () => {
    for (const i of d.items) {
      expect(i.bounds.min[0], i.id).toBeGreaterThanOrEqual(-HALF_W - 0.01);
      expect(i.bounds.max[0], i.id).toBeLessThanOrEqual(HALF_W + 0.01);
      expect(i.bounds.min[2], i.id).toBeGreaterThanOrEqual(BACK_Z - 0.01);
      expect(i.bounds.max[1], i.id).toBeLessThan(WINDOW.height);
      if (i.bounds.max[2] > 0.01) {
        expect(Math.max(Math.abs(i.bounds.min[0]), Math.abs(i.bounds.max[0])), i.id).toBeLessThan(FRONT_X_LIMIT);
        expect(i.bounds.max[2], i.id).toBeLessThanOrEqual(0.8);
      }
    }
  });

  it("is the same every time it is built", () => {
    const again = NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 }).describe();
    expect({ ...again, bakeMs: 0 }).toEqual({ ...d, bakeMs: 0 });
  });

  it("draws nothing at the take's first and last moments, and everything while it stays", () => {
    const take = NativityScene.create({ loopS: 16, shown: true, arriveS: 8, leaveS: 7 });
    take.update(0);
    expect(take.group.visible).toBe(false);
    take.update(8 + 16 + 7 - 1 / 30);
    expect(take.group.visible).toBe(false);
    take.update(8);
    expect(take.group.visible).toBe(true);
    const off = NativityScene.create({ loopS: 16, shown: false, arriveS: 0, leaveS: 0 });
    off.update(3);
    expect(off.group.visible).toBe(false);
  });
});
