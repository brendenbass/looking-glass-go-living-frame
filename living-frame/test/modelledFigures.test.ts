// Modelled figures (PLAN-scene-tools.md step 3; src/scene/figures/): the settings, the data files'
// bounds, colours that are linear and never converted twice, and the figures in the built nativity
// for each way of making them. The nativity's own tests run again with the modelled figures in
// nativityMaryBlender.test.ts, nativityMaryMeshy.test.ts and nativityFiguresMeshy.test.ts.
import { Color } from "three";
import { afterAll, describe, expect, it } from "vitest";
import { applyUrlOverrides, defaultConfig } from "../src/config";
import { DEFAULT_FIGURES, FIGURE_IDS, FIGURE_SOURCES, NOT_IN_MESHY_SET, parseFigureParams, type FigureChoice, type FigureId } from "../src/scene/figures/figureParams";
import { addModelled, anchorOf, decodeFigure, glowByPart, modelledFigure, recolourByPart, SHEEP_MODEL_COLOURS, useFigures, wingFrame, type FigureData } from "../src/scene/figures/modelled";
import { MARY_BLENDER } from "../src/scene/figures/maryBlender";
import { MARY_MESHY } from "../src/scene/figures/maryMeshy";
import { CHILD_MESHY } from "../src/scene/figures/childMeshy";
import { JOSEPH_MESHY } from "../src/scene/figures/josephMeshy";
import { SHEPHERD_STANDING_MESHY } from "../src/scene/figures/shepherdStandingMeshy";
import { SHEPHERD_KNEELING_MESHY } from "../src/scene/figures/shepherdKneelingMeshy";
import maryBlenderSource from "../src/scene/figures/maryBlender.ts?raw";
import maryMeshySource from "../src/scene/figures/maryMeshy.ts?raw";
import childSource from "../src/scene/figures/childMeshy.ts?raw";
import josephSource from "../src/scene/figures/josephMeshy.ts?raw";
import shepherdStandingSource from "../src/scene/figures/shepherdStandingMeshy.ts?raw";
import shepherdKneelingSource from "../src/scene/figures/shepherdKneelingMeshy.ts?raw";
import { KING_GOLD_MESHY } from "../src/scene/figures/kingGoldMeshy";
import { KING_FRANKINCENSE_MESHY } from "../src/scene/figures/kingFrankincenseMeshy";
import { KING_MYRRH_MESHY } from "../src/scene/figures/kingMyrrhMeshy";
import { ANGEL_MESHY } from "../src/scene/figures/angelMeshy";
import { ANGEL_WING_MESHY } from "../src/scene/figures/angelWingMeshy";
import { OX_MESHY } from "../src/scene/figures/oxMeshy";
import { DONKEY_MESHY } from "../src/scene/figures/donkeyMeshy";
import { CAMEL_MESHY } from "../src/scene/figures/camelMeshy";
import { SHEEP_MESHY } from "../src/scene/figures/sheepMeshy";
import { LAMB_MESHY } from "../src/scene/figures/lambMeshy";
import kingGoldSource from "../src/scene/figures/kingGoldMeshy.ts?raw";
import kingFrankincenseSource from "../src/scene/figures/kingFrankincenseMeshy.ts?raw";
import kingMyrrhSource from "../src/scene/figures/kingMyrrhMeshy.ts?raw";
import angelSource from "../src/scene/figures/angelMeshy.ts?raw";
import angelWingSource from "../src/scene/figures/angelWingMeshy.ts?raw";
import oxSource from "../src/scene/figures/oxMeshy.ts?raw";
import donkeySource from "../src/scene/figures/donkeyMeshy.ts?raw";
import camelSource from "../src/scene/figures/camelMeshy.ts?raw";
import sheepSource from "../src/scene/figures/sheepMeshy.ts?raw";
import lambSource from "../src/scene/figures/lambMeshy.ts?raw";
import figureTools from "../figures/figure_tools.py?raw";
import prepareFigure from "../figures/prepare_meshy_figure.py?raw";
import { NativityScene } from "../src/scene/nativity";
import { CHILD, EYE, FIGURES, LEVELS } from "../src/scene/nativityLayout";
import { viewCounts } from "./viewRaster";
import type { V3 } from "../src/scene/globeLayout";

const fig = (id: string) => FIGURES.find((f) => f.id === id)!;
const lin = (hex: string): V3 => {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
};
const without = (colors: Record<string, string>, ...drop: string[]) => Object.fromEntries(Object.entries(colors).filter(([k]) => !drop.includes(k)));

/** Each data file: its name, data, source text, the FIGURES item it stands for, the colours on it (a staff or crook is drawn in code), and where its Python colours are. */
const DATA: { name: string; data: FigureData; source: string; id: string; colors: Record<string, string>; py: string }[] = [
  { name: "Mary, Blender", data: MARY_BLENDER, source: maryBlenderSource, id: "mary", colors: fig("mary").colors, py: figureTools },
  { name: "Mary, Meshy", data: MARY_MESHY, source: maryMeshySource, id: "mary", colors: fig("mary").colors, py: figureTools },
  { name: "the Child, Meshy", data: CHILD_MESHY, source: childSource, id: "child", colors: fig("child").colors, py: prepareFigure },
  { name: "Joseph, Meshy", data: JOSEPH_MESHY, source: josephSource, id: "joseph", colors: without(fig("joseph").colors, "staff"), py: prepareFigure },
  { name: "the standing shepherd, Meshy", data: SHEPHERD_STANDING_MESHY, source: shepherdStandingSource, id: "shepherd-standing", colors: without(fig("shepherd-standing").colors, "crook"), py: prepareFigure },
  { name: "the kneeling shepherd, Meshy", data: SHEPHERD_KNEELING_MESHY, source: shepherdKneelingSource, id: "shepherd-kneeling", colors: fig("shepherd-kneeling").colors, py: prepareFigure },
  { name: "the old wise man, Meshy", data: KING_GOLD_MESHY, source: kingGoldSource, id: "king-gold", colors: fig("king-gold").colors, py: prepareFigure },
  // the censer is drawn in code
  { name: "the wise man with the censer, Meshy", data: KING_FRANKINCENSE_MESHY, source: kingFrankincenseSource, id: "king-frankincense", colors: without(fig("king-frankincense").colors, "gift"), py: prepareFigure },
  // his jar is his mantle's cream: one colour
  { name: "the young wise man, Meshy", data: KING_MYRRH_MESHY, source: kingMyrrhSource, id: "king-myrrh", colors: without(fig("king-myrrh").colors, "gift"), py: prepareFigure },
  { name: "the angel, Meshy", data: ANGEL_MESHY, source: angelSource, id: "angel", colors: without(fig("angel").colors, "wing"), py: prepareFigure },
  { name: "the angel's wing, Meshy", data: ANGEL_WING_MESHY, source: angelWingSource, id: "angel-wing", colors: { wing: fig("angel").colors["wing"]!, gold: fig("angel").colors["gold"]! }, py: prepareFigure },
  { name: "the ox, Meshy", data: OX_MESHY, source: oxSource, id: "ox", colors: fig("ox").colors, py: prepareFigure },
  // its ear tips are its mane's colour (the same in FIGURES)
  { name: "the donkey, Meshy", data: DONKEY_MESHY, source: donkeySource, id: "donkey", colors: without(fig("donkey").colors, "ear"), py: prepareFigure },
  { name: "the camel, Meshy", data: CAMEL_MESHY, source: camelSource, id: "camel", colors: fig("camel").colors, py: prepareFigure },
  { name: "the sheep, Meshy", data: SHEEP_MESHY, source: sheepSource, id: "sheep-c", colors: fig("sheep-c").colors, py: prepareFigure },
  { name: "the lamb, Meshy", data: LAMB_MESHY, source: lambSource, id: "lamb", colors: fig("lamb").colors, py: prepareFigure },
];

afterAll(() => useFigures(DEFAULT_FIGURES));

describe("the figure settings", () => {
  it("are code unless asked; mary takes blender or meshy, the others meshy, with scene=nativity", () => {
    expect(FIGURE_SOURCES).toEqual(["code", "blender", "meshy"]);
    expect(FIGURE_IDS).toEqual(["mary", "child", "joseph", "shepherdStanding", "shepherdKneeling", "kingGold", "kingFrankincense", "kingMyrrh", "angel", "ox", "donkey", "camel", "sheep", "lamb"]);
    expect(parseFigureParams(() => null, true)).toEqual({ figures: DEFAULT_FIGURES, warnings: [] });
    for (const s of FIGURE_SOURCES) expect(parseFigureParams((k) => (k === "mary" ? s : null), true)).toEqual({ figures: { ...DEFAULT_FIGURES, mary: s }, warnings: [] });
    expect(parseFigureParams((k) => (k === "mary" ? "wax" : null), true).warnings).toEqual(["ignored mary=wax (use code, blender, meshy)"]);
    expect(parseFigureParams((k) => (k === "joseph" ? "blender" : null), true).warnings).toEqual(["ignored joseph=blender (use code, meshy)"]);
    expect(parseFigureParams((k) => (k === "mary" ? "meshy" : null), false)).toEqual({ figures: DEFAULT_FIGURES, warnings: ["ignored mary=meshy (needs scene=nativity)"] });
  });

  it("figures=meshy sets them all but the ox and the donkey; a figure's own setting wins", () => {
    expect(NOT_IN_MESHY_SET).toEqual(["ox", "donkey"]);
    const ALL = { ...Object.fromEntries(FIGURE_IDS.map((id) => [id, "meshy"])), ox: "code", donkey: "code" };
    const all = parseFigureParams((k) => (k === "figures" ? "meshy" : null), true);
    expect(all).toEqual({ figures: ALL, warnings: [] });
    const some = parseFigureParams((k) => ({ figures: "meshy", joseph: "code", mary: "blender", ox: "code" })[k] ?? null, true);
    expect(some.figures).toEqual({ ...ALL, mary: "blender", joseph: "code", ox: "code" });
    expect(parseFigureParams((k) => (k === "figures" ? "blender" : null), true).warnings).toEqual(["ignored figures=blender (use code, meshy)"]);
  });

  it("are read from the address with the nativity, refused elsewhere", () => {
    const a = defaultConfig();
    expect(applyUrlOverrides(a, "?offline=1&scene=nativity&figures=meshy&shepherdKneeling=code")).toEqual([]);
    expect(a.figures).toEqual({ ...Object.fromEntries(FIGURE_IDS.map((id) => [id, "meshy"])), ox: "code", donkey: "code", shepherdKneeling: "code" });
    const b = defaultConfig();
    expect(b.figures).toEqual(DEFAULT_FIGURES);
    expect(applyUrlOverrides(b, "?offline=1&scene=globe&mary=blender&figures=meshy")).toEqual(expect.arrayContaining(["ignored mary=blender (needs scene=nativity)", "ignored figures=meshy (needs scene=nativity)"]));
    expect(b.figures).toEqual(DEFAULT_FIGURES);
  });
});

describe.each(DATA)("the data: $name", ({ data, source, id, colors, py }) => {
  const m = decodeFigure(data);
  const f = fig(id === "angel-wing" ? "angel" : id);

  it("within the plan's bounds: at most 10,000 triangles, at most 300 KB, at its planned size, on its feet", () => {
    expect(m.triangles).toBeLessThanOrEqual(10_000);
    expect(source.length).toBeLessThanOrEqual(300 * 1024);
    if (id === "angel-wing") {
      // its joint at the origin, 1 cm long along +x, thick enough to hold up (S1)
      expect(m.size[0]).toBeCloseTo(1, 3);
      expect(Math.hypot(...data.min.map((v, k) => Math.min(Math.abs(v), Math.abs(data.max[k]!))) as [number, number, number])).toBeLessThan(0.2);
      expect(m.size[2]).toBeGreaterThan(0.05);
      return;
    }
    if (id === "child") {
      // he lies along z, head at -z, face up; as long as the code's Child, his underside 0.09 below his middle
      expect(m.size[2]).toBeCloseTo(CHILD.length, 3);
      expect(data.min[1]).toBeCloseTo(-0.09, 3);
      return;
    }
    expect(m.top).toBeCloseTo(f.height, 3);
    if (id === "angel") return; // she floats: her hem is her lowest point, checked below

    let low = Infinity;
    for (let i = 0; i < m.vertices; i++) low = Math.min(low, m.positions[i * 3 + 1]!);
    expect(Math.abs(low)).toBeLessThan(1e-4);
    // facing +z: something of it (knees, hands, feet) well forward of the middle of its body
    expect(data.max[2]).toBeGreaterThan(0.1);
  });

  it("colours linear, each a FIGURES part colour darkened in its folds to between 0.7 and 1, never converted twice", () => {
    // the colours here are the ones the Blender scripts use
    const parts = Object.values(colors);
    for (const hex of parts) expect(py).toContain(`"${hex}"`);
    const L = parts.map(lin);
    let worst = 0;
    const used = new Set<number>();
    for (let i = 0; i < m.vertices; i++) {
      const c: V3 = [m.colors[i * 3]!, m.colors[i * 3 + 1]!, m.colors[i * 3 + 2]!];
      let best = Infinity, part = -1, k = 0;
      L.forEach((p, j) => {
        const s = (c[0] * p[0] + c[1] * p[1] + c[2] * p[2]) / (p[0] ** 2 + p[1] ** 2 + p[2] ** 2);
        const r = Math.hypot(c[0] - s * p[0], c[1] - s * p[1], c[2] - s * p[2]);
        if (r < best) [best, part, k] = [r, j, s];
      });
      worst = Math.max(worst, best);
      used.add(part);
      expect(k, `vertex ${i}`).toBeGreaterThanOrEqual(0.7 - 1e-3);
      expect(k, `vertex ${i}`).toBeLessThanOrEqual(1 + 1e-3);
    }
    expect(worst).toBeLessThan(1e-3);
    expect(used.size).toBe(parts.length);
    // and the page adds them exactly as stored (no lin() on the way in)
    const got: number[] = [];
    const sink = { idx: [] as number[], vert: (_p: V3, _n: V3, a: V3) => (got.push(...a), got.length / 3 - 1) };
    addModelled(sink, m);
    expect(got).toEqual(Array.from(m.colors));
    expect(sink.idx.length).toBe(m.triangles * 3);
  });
});

describe("a hand that holds a staff drawn in code", () => {
  it.each([["Joseph", JOSEPH_MESHY, "staffHand", "joseph"], ["the standing shepherd", SHEPHERD_STANDING_MESHY, "crookHand", "shepherd-standing"]] as const)("%s: the anchor is in his skin-coloured hand, on the side and at the height the plan's pose has it", (_n, data, name, id) => {
    const m = decodeFigure(data);
    const a = anchorOf(m, name);
    const skin = lin(fig(id).colors["skin"]!);
    let near = Infinity;
    for (let i = 0; i < m.vertices; i++) {
      const c = [m.colors[i * 3]!, m.colors[i * 3 + 1]!, m.colors[i * 3 + 2]!];
      const s = (c[0]! * skin[0] + c[1]! * skin[1] + c[2]! * skin[2]) / (skin[0] ** 2 + skin[1] ** 2 + skin[2] ** 2);
      if (Math.hypot(c[0]! - s * skin[0], c[1]! - s * skin[1], c[2]! - s * skin[2]) > 1e-3) continue;
      near = Math.min(near, Math.hypot(m.positions[i * 3]! - a[0], m.positions[i * 3 + 1]! - a[1], m.positions[i * 3 + 2]! - a[2]));
    }
    expect(near).toBeLessThan(0.05);
    // Joseph holds it in his left hand (+x), the shepherd in his right (-x), as in code
    expect(Math.sign(a[0])).toBe(id === "joseph" ? 1 : -1);
    expect(a[1] / m.top).toBeGreaterThan(0.3);
    expect(a[1] / m.top).toBeLessThan(0.8);
    expect(anchorOf(m, name, 2)).toEqual([a[0] * 2, a[1] * 2, a[2] * 2]);
  });

  it("the wise man's censer hangs from his left fist; the angel's wings are fixed at her back", () => {
    const k = decodeFigure(KING_FRANKINCENSE_MESHY), a = anchorOf(k, "censerHand");
    expect(a[0]).toBeGreaterThan(0);
    expect(a[1] / k.top).toBeGreaterThan(0.3);
    expect(a[1] / k.top).toBeLessThan(0.65);
    const g = decodeFigure(ANGEL_MESHY), w = anchorOf(g, "wingRoot");
    expect(w[2]).toBeLessThan(0); // behind her middle
    expect(w[1] / g.top).toBeCloseTo(0.73, 2);
    // the right wing's frame is a mirror of the left's (one model for both), the left's is not (both
    // lean back as the code's wings do, so neither is a pure turn)
    const det = (r: number[]) => r[0]! * (r[4]! * r[8]! - r[5]! * r[7]!) - r[1]! * (r[3]! * r[8]! - r[5]! * r[6]!) + r[2]! * (r[3]! * r[7]! - r[4]! * r[6]!);
    expect(det(wingFrame([0, 0, 0], 1).r)).toBeGreaterThan(0.9);
    expect(det(wingFrame([0, 0, 0], -1).r)).toBeLessThan(-0.9);
    // both wings face the viewer
    expect(wingFrame([0, 0, 0], 1).r[8]).toBeGreaterThan(0);
    expect(wingFrame([0, 0, 0], -1).r[8]).toBeGreaterThan(0);
  });

  it("the parts that move or are checked are marked: the muzzles, the donkey's ear, the camel's head, hump and hooves, the sheep's head", () => {
    expect(Object.keys(decodeFigure(OX_MESHY).marks)).toEqual(["muzzle"]);
    const d = decodeFigure(DONKEY_MESHY);
    expect(Object.keys(d.marks).sort()).toEqual(["earR", "muzzle"]);
    const ear = anchorOf(d, "earRoot");
    expect(ear[0]).toBeLessThan(0); // its right ear
    expect(ear[1] / d.top).toBeGreaterThan(0.6);
    expect(Object.keys(decodeFigure(CAMEL_MESHY).marks).sort()).toEqual(["head", "hooves", "hump"]);
    const sh = decodeFigure(SHEEP_MESHY);
    expect(Object.keys(sh.marks)).toEqual(["head"]);
    const neck = anchorOf(sh, "neck");
    expect(neck[2]).toBeGreaterThan(0); // in front of its middle
    // each part is one run, and the marks do not overlap
    for (const m of [OX_MESHY, DONKEY_MESHY, CAMEL_MESHY, SHEEP_MESHY].map(decodeFigure)) {
      const runs = Object.values(m.marks).sort((a, b) => a[0] - b[0]);
      runs.forEach((r, i) => { if (i) expect(r[0]).toBeGreaterThanOrEqual(runs[i - 1]![1]); });
    }
  });

  it("one sheep model in every sheep's own wool", () => {
    for (const id of ["sheep-a", "sheep-b", "sheep-c"]) {
      const c = fig(id).colors;
      const re = recolourByPart((["wool", "face", "leg"] as const).map((p) => [lin(SHEEP_MODEL_COLOURS[p]), lin(c[p]!)] as [V3, V3]));
      const w = lin(SHEEP_MODEL_COLOURS.wool);
      const out = re([w[0] * 0.8, w[1] * 0.8, w[2] * 0.8]);
      const want = lin(c["wool"]!);
      out.forEach((v, k) => expect(v).toBeCloseTo(want[k]! * 0.8, 6));
    }
    expect(prepareFigure).toContain(`"wool": "${SHEEP_MODEL_COLOURS.wool}"`);
  });

  it("the Child glows by part, as in code", () => {
    const glow = glowByPart([[[1, 0.5, 0.25], [1, 0, 0]], [[0.25, 0.5, 1], [0, 0, 1]]]);
    expect(glow([0.8, 0.4, 0.2])).toEqual([1, 0, 0]);
    expect(glow([0.2, 0.4, 0.8])).toEqual([0, 0, 1]);
  });
});

describe("the figures in the built nativity, each way", () => {
  type Built = ReturnType<NativityScene["describe"]> & { pos: ArrayLike<number>; idx: ArrayLike<number>; tris: Map<string, number> };
  const built = new Map<string, Built>();
  const MODELLED: { id: string; key: FigureId }[] = [
    { id: "mary", key: "mary" },
    { id: "child", key: "child" },
    { id: "joseph", key: "joseph" },
    { id: "shepherd-standing", key: "shepherdStanding" },
    { id: "shepherd-kneeling", key: "shepherdKneeling" },
    { id: "king-gold", key: "kingGold" },
    { id: "king-frankincense", key: "kingFrankincense" },
    { id: "king-myrrh", key: "kingMyrrh" },
    { id: "angel", key: "angel" },
    { id: "ox", key: "ox" },
    { id: "donkey", key: "donkey" },
    { id: "camel", key: "camel" },
    { id: "sheep-a", key: "sheep" },
    { id: "sheep-b", key: "sheep" },
    { id: "sheep-c", key: "sheep" },
    { id: "lamb", key: "lamb" },
  ];
  const build = async (name: string, choice: Partial<FigureChoice>) => {
    await useFigures({ ...DEFAULT_FIGURES, ...choice });
    const scene = NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 });
    const solid = scene.group.children.find((o) => o.name === "nativity-solid") as unknown as { geometry: { getAttribute(n: string): { array: ArrayLike<number> }; getIndex(): { array: ArrayLike<number> } } };
    const d = scene.describe();
    const idx = solid.geometry.getIndex().array;
    const tris = new Map<string, number>();
    for (const { id } of MODELLED) {
      const [a, b] = d.items.find((i) => i.id === id)!.verts!;
      let n = 0;
      for (let t = 0; t < idx.length; t += 3) if (idx[t]! >= a && idx[t]! < b) n++;
      tris.set(id, n);
    }
    built.set(name, { ...d, pos: solid.geometry.getAttribute("position").array, idx, tris });
  };

  it("builds each; code is the default and comes back after the modelled ones", async () => {
    await build("mary-blender", { mary: "blender" });
    expect(modelledFigure("mary")).not.toBeNull();
    await build("mary-meshy", { mary: "meshy" });
    await build("meshy", Object.fromEntries(FIGURE_IDS.map((id) => [id, "meshy"])));
    for (const { key } of MODELLED) expect(modelledFigure(key), key).not.toBeNull();
    await build("code", {});
    for (const { key } of MODELLED) expect(modelledFigure(key), key).toBeNull();
    const fresh = NativityScene.create({ loopS: 16, shown: true, arriveS: 0, leaveS: 0 }).describe();
    expect({ ...built.get("code")!, pos: 0, idx: 0, tris: 0, bakeMs: 0 }).toEqual({ ...fresh, pos: 0, idx: 0, tris: 0, bakeMs: 0 });
  });

  it("each in today's place and facing, as tall, its own triangles only, no new draw call; every other item where it was", () => {
    const code = built.get("code")!;
    const own: Record<string, Record<string, number>> = {
      "mary-blender": { mary: MARY_BLENDER.triangles },
      "mary-meshy": { mary: MARY_MESHY.triangles },
      meshy: {
        mary: MARY_MESHY.triangles, child: CHILD_MESHY.triangles, joseph: JOSEPH_MESHY.triangles, "shepherd-standing": SHEPHERD_STANDING_MESHY.triangles, "shepherd-kneeling": SHEPHERD_KNEELING_MESHY.triangles,
        "king-gold": KING_GOLD_MESHY.triangles, "king-frankincense": KING_FRANKINCENSE_MESHY.triangles, "king-myrrh": KING_MYRRH_MESHY.triangles,
        angel: ANGEL_MESHY.triangles + 2 * ANGEL_WING_MESHY.triangles, ox: OX_MESHY.triangles, donkey: DONKEY_MESHY.triangles, camel: CAMEL_MESHY.triangles,
        "sheep-a": SHEEP_MESHY.triangles, "sheep-b": SHEEP_MESHY.triangles, "sheep-c": SHEEP_MESHY.triangles, lamb: LAMB_MESHY.triangles,
      },
    };
    for (const [name, mine] of Object.entries(own)) {
      const d = built.get(name)!;
      expect(d.meshes, name).toBe(code.meshes);
      expect(d.items.map((i) => i.id)).toEqual(code.items.map((i) => i.id));
      let delta = 0;
      for (const [id, t] of Object.entries(mine)) {
        const f = fig(id);
        const it = d.items.find((i) => i.id === id)!;
        expect(it.place, `${name}: ${id}`).toEqual(code.items.find((i) => i.id === id)!.place);
        if (id !== "child") expect(Math.abs(it.height - f.height), `${name}: ${id}'s height`).toBeLessThan(0.02);
        // a staff, crook or censer drawn in code is counted with its figure
        const extra = id === "joseph" || id === "shepherd-standing" || id === "king-frankincense" ? d.tris.get(id)! - t : 0;
        expect(extra, `${name}: ${id}'s triangles beyond its model (its staff)`).toBeGreaterThanOrEqual(0);
        expect(extra).toBeLessThan(400);
        delta += d.tris.get(id)! - code.tris.get(id)!;
      }
      expect(d.triangles.solid - code.triangles.solid, name).toBe(delta);
      d.items.forEach((i, k) => {
        if (!(i.id in mine)) expect({ ...i, verts: 0, marks: 0 }, `${name}: ${k} ${i.id}`).toEqual({ ...code.items[k]!, verts: 0, marks: 0 });
      });
    }
    // the whole scene stays within the nativity's own bound
    expect(built.get("meshy")!.triangles.total).toBeLessThan(80_000);
  });

  it("the wise men from Meshy within today's layout by the skill's bounds: in front of the glass inside W5, head and upper body seen in views 8 to 57 (W8), on their level", () => {
    const d = built.get("meshy")!;
    const P = d.pos;
    const D = EYE.distance, E = 26.99, HALF = 3.725;
    for (const id of ["king-gold", "king-frankincense", "king-myrrh"]) {
      const it = d.items.find((i) => i.id === id)!;
      const y = LEVELS.find((l) => l.id === fig(id).level)!.y;
      let low = Infinity;
      for (let v = it.verts![0]; v < it.verts![1]; v++) {
        const x = P[v * 3]!, py = P[v * 3 + 1]!, z = P[v * 3 + 2]!;
        low = Math.min(low, py);
        if (z > 0) expect(Math.abs(x), `${id}: a point ${z.toFixed(3)} in front of the glass`).toBeLessThanOrEqual((HALF * (D - z) - E * z) / D);
      }
      expect(Math.abs(low - y), `${id}: its lowest point on its level`).toBeLessThan(0.02);
    }
    // W8: each wise man's head and upper body seen in views 8 to 57, counted as the nativity's own test counts
    const kings = ["king-gold", "king-frankincense", "king-myrrh"];
    const parts = kings.map((id) => [d.items.find((i) => i.id === id)!.verts!]);
    for (const v of [8, 16, 24, 33, 41, 49, 57]) {
      const c = viewCounts({ pos: P, idx: d.idx }, v, parts, { group: kings.map((_, i) => i) });
      kings.forEach((id, i) => expect((100 * c[i]!.top.seen) / Math.max(1, c[i]!.top.alone), `${id}'s head and upper body in view ${v}`).toBeGreaterThanOrEqual(98));
    }
  });

  it("Mary at least 0.15 cm clear of the ox, and behind the glass", () => {
    for (const name of ["code", "mary-blender", "mary-meshy", "meshy"]) {
      const d = built.get(name)!;
      const mary = d.items.find((i) => i.id === "mary")!, ox = d.items.find((i) => i.id === "ox")!;
      const P = d.pos;
      let gap = Infinity;
      for (let i = mary.verts![0]; i < mary.verts![1]; i++) for (let j = ox.verts![0]; j < ox.verts![1]; j++) {
        gap = Math.min(gap, Math.hypot(P[i * 3]! - P[j * 3]!, P[i * 3 + 1]! - P[j * 3 + 1]!, P[i * 3 + 2]! - P[j * 3 + 2]!));
      }
      expect(gap, `${name}: the least distance between Mary's and the ox's vertices`).toBeGreaterThanOrEqual(0.15);
      expect(mary.bounds.max[2], name).toBeLessThan(0);
    }
  });
});

