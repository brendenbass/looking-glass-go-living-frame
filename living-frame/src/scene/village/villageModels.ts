/**
 * The village's pieces from Meshy (PLAN-village.md section 6), for the lively village: data modules
 * made by living-frame/figures/prepare_village_person.py (the people, in parts at their joints) and
 * prepare_village_model.py (the still pieces), build_village_chair.py (the chair), read here into the rig's
 * shapes (rig.ts on the village builder's branch: triangles with corner normals and a face albedo,
 * linear RGB), so a part can replace the coded shape of the same name.
 *
 * Every piece is in cm, x its left, y up, z its front (the page's axes when unturned):
 * - people: each part in its own frame (origin at the joint it hangs from, +y along the bone, +z its
 *   front, +x = y cross z), sized to SKIER (skierRound.ts) or BODY_BASE (livelyLayout.ts; the code
 *   grows a climber by CLIMBER_K). Parts: torso, head, upperR/L, foreR/L, thighR/L, shinR/L,
 *   bootR/L (R is the figure's right, the code's j = 0). The skier's boot sits on the code's ski at
 *   the ankle; the climber's boot has its toe at -z, as climberParts' boot.
 * - still pieces: origin at the middle of the footprint on the snow, facing +z, at today's size
 *   (pines and the lamp at height 1, to be scaled to each one's height). Their parts are their
 *   colours (wall, trim, snow, door, chimney, inside; pine, trunk; post, pane, foot; ...), so the
 *   code can light the snow as the slope and the panes by night; windows are anchors (`windows`).
 * - chair: origin at the grip on the cable (lively.ts chairShape). The balloon stays today's coded one
 *   (Meshy's stripes tore at its top and mouth).
 * The colours are today's village colours; the skier's and climber's jackets (and the climber's
 * pack and helmet) are recoloured per person with `recolour`.
 */
import type { V3 } from "../globeLayout";
import { decodeFigure, type FigureData, type FigureMesh } from "./villageData";

/** A triangle of a part, as rig.ts ShapeTri (plus the part of the piece it belongs to). */
export interface ModelTri { p: [V3, V3, V3]; n: [V3, V3, V3]; albedo: V3; part: string }
export type ModelShape = ModelTri[];

export type VillageModelId =
  | "skier" | "climber"
  | "houseRed" | "houseOchre" | "houseBlue" | "church"
  | "pineSlim" | "pineBroad" | "lamp" | "liftStation" | "liftChair";

const LOADERS: Record<VillageModelId, () => Promise<FigureData>> = {
  skier: async () => (await import("./skierMeshy")).SKIER_MESHY,
  climber: async () => (await import("./climberMeshy")).CLIMBER_MESHY,
  houseRed: async () => (await import("./houseRedMeshy")).HOUSE_RED_MESHY,
  houseOchre: async () => (await import("./houseOchreMeshy")).HOUSE_OCHRE_MESHY,
  houseBlue: async () => (await import("./houseBlueMeshy")).HOUSE_BLUE_MESHY,
  church: async () => (await import("./churchMeshy")).CHURCH_MESHY,
  pineSlim: async () => (await import("./pineSlimMeshy")).PINE_SLIM_MESHY,
  pineBroad: async () => (await import("./pineBroadMeshy")).PINE_BROAD_MESHY,
  lamp: async () => (await import("./lampMeshy")).LAMP_MESHY,
  liftStation: async () => (await import("./liftStationMeshy")).LIFT_STATION_MESHY,
  liftChair: async () => (await import("./liftChairMeshy")).LIFT_CHAIR_MESHY,
};

export const VILLAGE_MODEL_IDS = Object.keys(LOADERS) as VillageModelId[];

/**
 * A window: `square` a pane on a house's wall (the houses' frames); `arch` a narrow pointed arch (the
 * church's openings); `glow` a light inside an opening (the church's belfry), drawn as a glow, not a pane.
 */
export interface VillageWindow { c: V3; normal: V3; w: number; h: number; shape: "square" | "arch" | "glow" }
const WINDOW_SHAPES = ["square", "arch", "glow"] as const;

/**
 * A window's outline in its own plane (x across, y up, from its middle), counter-clockwise seen from
 * outside: a rectangle, or a pointed arch (straight sides up to h/2 - w/2 ... then two arcs of radius w
 * meeting at the top, the Gothic "equilateral" arch), `segs` points an arc.
 */
export function windowOutline(w: number, h: number, shape: VillageWindow["shape"], segs = 5): [number, number][] {
  const hw = w / 2, hh = h / 2;
  if (shape === "square") return [[-hw, -hh], [hw, -hh], [hw, hh], [-hw, hh]];
  // the arch's spring line: the arcs (centres at the opposite side, radius w) rise sqrt(3)/2 w to the point
  const rise = Math.min(h * 0.6, (Math.sqrt(3) / 2) * w);
  const spring = hh - rise;
  const out: [number, number][] = [[-hw, -hh], [hw, -hh], [hw, spring]];
  // right arc: centre (-hw, spring), from angle 0 to 60 degrees, scaled to the rise
  for (let i = 1; i <= segs; i++) {
    const a = (i / segs) * (Math.PI / 3);
    out.push([-hw + w * Math.cos(a), spring + (w * Math.sin(a) * rise) / ((Math.sqrt(3) / 2) * w)]);
  }
  // left arc back down: centre (hw, spring), from 120 to 180 degrees (its first point is the top, already in)
  for (let i = 1; i <= segs; i++) {
    const a = Math.PI * (2 / 3) + (i / segs) * (Math.PI / 3);
    out.push([hw + w * Math.cos(a), spring + (w * Math.sin(a) * rise) / ((Math.sqrt(3) / 2) * w)]);
  }
  return out;
}

/** A window's pane as triangles in the piece's frame (a fan from its middle), `out` cm in front of the wall's face. */
export function windowTriangles(win: VillageWindow, out = 0.012, segs = 5): [V3, V3, V3][] {
  const n = win.normal;
  const len = Math.hypot(n[0], n[2]) || 1;
  const right: V3 = [n[2] / len, 0, -n[0] / len]; // up cross normal
  const at = (x: number, y: number): V3 => [win.c[0] + n[0] * out + right[0] * x, win.c[1] + y, win.c[2] + n[2] * out + right[2] * x];
  const pts = windowOutline(win.w, win.h, win.shape, segs).map(([x, y]) => at(x, y));
  const mid = at(0, 0);
  return pts.map((p, i) => [mid, p, pts[(i + 1) % pts.length]!] as [V3, V3, V3]);
}

export interface VillageModel {
  mesh: FigureMesh;
  /** The triangles of each mark (a person's parts; a still piece's colour parts). */
  parts: Record<string, ModelShape>;
  anchors: Record<string, V3>;
  /** Windows on the walls (houses, church): middle on the wall's face, outward normal, width and height, and shape, as snowGlobe.ts windowList. */
  windows: VillageWindow[];
}

/** Reads a decoded piece into shapes by its marks. */
export function villageModel(mesh: FigureMesh): VillageModel {
  const runs = Object.entries(mesh.marks);
  const parts: Record<string, ModelShape> = {};
  const P = mesh.positions, N = mesh.normals, C = mesh.colors;
  const v3 = (a: Float32Array, i: number): V3 => [a[i * 3]!, a[i * 3 + 1]!, a[i * 3 + 2]!];
  for (let t = 0; t < mesh.index.length; t += 3) {
    const a = mesh.index[t]!, b = mesh.index[t + 1]!, c = mesh.index[t + 2]!;
    const run = runs.find(([, [s, e]]) => a >= s && a < e);
    const part = run ? run[0] : "rest";
    const albedo: V3 = [0, 1, 2].map((k) => (C[a * 3 + k]! + C[b * 3 + k]! + C[c * 3 + k]!) / 3) as V3;
    (parts[part] ??= []).push({ p: [v3(P, a), v3(P, b), v3(P, c)], n: [v3(N, a), v3(N, b), v3(N, c)], albedo, part });
  }
  const windows: VillageWindow[] = [];
  for (let k = 0; mesh.anchors[`win${k}`]; k++) {
    const s = mesh.anchors[`win${k}s`]!;
    windows.push({ c: mesh.anchors[`win${k}`]!, normal: mesh.anchors[`win${k}n`]!, w: s[0], h: s[1], shape: WINDOW_SHAPES[s[2]] ?? "square" });
  }
  return { mesh, parts, anchors: mesh.anchors, windows };
}

const cache = new Map<VillageModelId, VillageModel>();
/** Loads and reads a piece once (the data modules are imported only when asked for). */
export async function loadVillageModel(id: VillageModelId): Promise<VillageModel> {
  const had = cache.get(id);
  if (had) return had;
  const m = villageModel(decodeFigure(await LOADERS[id]()));
  cache.set(id, m);
  return m;
}

/** sRGB hex to linear RGB, as the data's colours are. */
export function linHex(hex: string): V3 {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => {
    const s = c / 255;
    return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  }) as V3;
}

/**
 * A shape with one colour swapped for another: every triangle whose albedo is `from` (times the
 * shading baked into a still piece's folds, 0.7 to 1) takes `to` times the same shading. The people
 * have no baked shading, so their jackets match exactly. Other triangles are shared, not copied.
 */
export function recolour(shape: ModelShape, from: string, to: string): ModelShape {
  const a = linHex(from), b = linHex(to);
  const big = a.indexOf(Math.max(...a));
  return shape.map((t) => {
    const k = t.albedo[big]! / a[big]!;
    if (!(k > 0.6 && k < 1.02)) return t;
    if (t.albedo.some((v, i) => Math.abs(v - a[i]! * k) > 0.01)) return t;
    return { ...t, albedo: [b[0] * k, b[1] * k, b[2] * k] };
  });
}

/** A person's parts in rig.ts names for one side (`j` 0 the right, 1 the left), with colours swapped (`{ from: to }`). */
export function personParts(m: VillageModel, swaps: Record<string, string> = {}): { both: Record<string, ModelShape>; side: (name: string, j: 0 | 1) => ModelShape } {
  const both: Record<string, ModelShape> = {};
  for (const [name, shape] of Object.entries(m.parts)) {
    let s = shape;
    for (const [from, to] of Object.entries(swaps)) s = recolour(s, from, to);
    both[name] = s;
  }
  return { both, side: (name, j) => both[name + (j === 0 ? "R" : "L")] ?? both[name]! };
}

/** All of a piece's triangles together (a still piece placed whole). */
export function wholeShape(m: VillageModel): ModelShape {
  return Object.values(m.parts).flat();
}
