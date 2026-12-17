/**
 * Modelled figures in the nativity (PLAN-scene-tools.md, step 3; the skill `hologram-scene`,
 * "A modelled figure"). Blender and Meshy supply the shape only; it joins the scene's one merged
 * mesh with its colours on the vertices, so the scene's baked light falls on it like the rest, and
 * it adds no draw call.
 *
 * A figure is a generated data module in this folder (`living-frame/figures/glb-to-figure.mjs`
 * makes it from the figure's GLB): positions in the figure's own frame (feet on y = 0, facing +z,
 * its left toward +x, cm), normals, linear colours and an index, quantised. Its colours are the
 * part colours of FIGURES, already linear and already darkened in the folds (0.7 to 1.0), so they go
 * into the mesh exactly as stored: never through `lin()` again.
 *
 * The data is fetched only when asked for (`useFigures` before the scene is built); with
 * `mary=code` nothing is loaded and `modelledFigure` answers null, so the scene is built as before.
 */
import type { V3 } from "../globeLayout";
import type { FigureChoice, FigureId } from "./figureParams";

/** A figure as stored (base64, little-endian). */
export interface FigureData {
  vertices: number;
  triangles: number;
  /** The box the positions are quantised over, cm. */
  min: V3;
  max: V3;
  /** Indices are 32-bit (more than 65,535 vertices). */
  index32: boolean;
  /** Positions, 3 x uint16 over the box. */
  pos: string;
  /** Normals, 3 x int8 (/127). */
  nrm: string;
  /** Linear RGB, 3 x uint16 (/65535). */
  col: string;
  /** Triangles, uint16 (or uint32). */
  idx: string;
  /** Named points in the figure's frame, cm (a hand that holds a staff drawn in code). */
  anchors?: Record<string, V3>;
  /** Named parts, each one run of vertices [first, end) (a muzzle for the checks, a head that grazes). */
  marks?: Record<string, [number, number]>;
}

/** A figure ready to build. */
export interface FigureMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** Linear RGB, as stored. */
  colors: Float32Array;
  index: Uint16Array | Uint32Array;
  vertices: number;
  triangles: number;
  /** The highest point, cm above its feet. */
  top: number;
  /** Its extent along x, y and z, cm. */
  size: V3;
  anchors: Record<string, V3>;
  marks: Record<string, [number, number]>;
}

function bytes(b64: string): ArrayBuffer {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

export function decodeFigure(d: FigureData): FigureMesh {
  const n = d.vertices;
  const p = new Uint16Array(bytes(d.pos));
  const q = new Int8Array(bytes(d.nrm));
  const c = new Uint16Array(bytes(d.col));
  const index = d.index32 ? new Uint32Array(bytes(d.idx)) : new Uint16Array(bytes(d.idx));
  if (p.length !== n * 3 || q.length !== n * 3 || c.length !== n * 3 || index.length !== d.triangles * 3) throw new Error("a figure's data does not match its counts");
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), colors = new Float32Array(n * 3);
  let top = -Infinity;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = d.min[k]! + ((d.max[k]! - d.min[k]!) * p[i * 3 + k]!) / 65535;
      colors[i * 3 + k] = c[i * 3 + k]! / 65535;
    }
    const x = q[i * 3]!, y = q[i * 3 + 1]!, z = q[i * 3 + 2]!;
    const l = Math.hypot(x, y, z) || 1;
    normals[i * 3] = x / l;
    normals[i * 3 + 1] = y / l;
    normals[i * 3 + 2] = z / l;
    top = Math.max(top, positions[i * 3 + 1]!);
  }
  for (const v of index) if (v >= n) throw new Error("a figure's index points past its vertices");
  const size: V3 = [d.max[0] - d.min[0], d.max[1] - d.min[1], d.max[2] - d.min[2]];
  for (const [name, [a, b]] of Object.entries(d.marks ?? {})) if (!(a >= 0 && a < b && b <= n)) throw new Error(`a figure's part ${name} is not within its vertices`);
  return { positions, normals, colors, index, vertices: n, triangles: d.triangles, top, size, anchors: { ...(d.anchors ?? {}) }, marks: { ...(d.marks ?? {}) } };
}

/** Where each model's data is (fetched only when asked for), and the setting that brings it: the angel's wing comes with the angel. */
type ModelId = FigureId | "angelWing";
const LOADERS: Record<ModelId, { by: FigureId; sources: Partial<Record<string, () => Promise<FigureData>>> }> = {
  mary: { by: "mary", sources: { blender: async () => (await import("./maryBlender")).MARY_BLENDER, meshy: async () => (await import("./maryMeshy")).MARY_MESHY } },
  child: { by: "child", sources: { meshy: async () => (await import("./childMeshy")).CHILD_MESHY } },
  joseph: { by: "joseph", sources: { meshy: async () => (await import("./josephMeshy")).JOSEPH_MESHY } },
  shepherdStanding: { by: "shepherdStanding", sources: { meshy: async () => (await import("./shepherdStandingMeshy")).SHEPHERD_STANDING_MESHY } },
  shepherdKneeling: { by: "shepherdKneeling", sources: { meshy: async () => (await import("./shepherdKneelingMeshy")).SHEPHERD_KNEELING_MESHY } },
  kingGold: { by: "kingGold", sources: { meshy: async () => (await import("./kingGoldMeshy")).KING_GOLD_MESHY } },
  kingFrankincense: { by: "kingFrankincense", sources: { meshy: async () => (await import("./kingFrankincenseMeshy")).KING_FRANKINCENSE_MESHY } },
  kingMyrrh: { by: "kingMyrrh", sources: { meshy: async () => (await import("./kingMyrrhMeshy")).KING_MYRRH_MESHY } },
  angel: { by: "angel", sources: { meshy: async () => (await import("./angelMeshy")).ANGEL_MESHY } },
  angelWing: { by: "angel", sources: { meshy: async () => (await import("./angelWingMeshy")).ANGEL_WING_MESHY } },
  ox: { by: "ox", sources: { meshy: async () => (await import("./oxMeshy")).OX_MESHY } },
  donkey: { by: "donkey", sources: { meshy: async () => (await import("./donkeyMeshy")).DONKEY_MESHY } },
  camel: { by: "camel", sources: { meshy: async () => (await import("./camelMeshy")).CAMEL_MESHY } },
  sheep: { by: "sheep", sources: { meshy: async () => (await import("./sheepMeshy")).SHEEP_MESHY } },
  lamb: { by: "lamb", sources: { meshy: async () => (await import("./lambMeshy")).LAMB_MESHY } },
};

/** The sheep model's own colours (sheep-c's, `prepare_meshy_figure.py`); each sheep is recoloured from them to its own. */
export const SHEEP_MODEL_COLOURS = { wool: "#e9e3d5", face: "#5a4c44", leg: "#4e423b" } as const;

let loaded: Partial<Record<ModelId, FigureMesh>> = {};

/** Loads the figures the address asks for (nothing for `code`); call before the scene is built. */
export async function useFigures(choice: Partial<FigureChoice>): Promise<void> {
  const next: Partial<Record<ModelId, FigureMesh>> = {};
  for (const [id, { by, sources }] of Object.entries(LOADERS) as [ModelId, (typeof LOADERS)[ModelId]][]) {
    const source = choice[by];
    const load = source && source !== "code" ? sources[source] : undefined;
    if (load) next[id] = decodeFigure(await load());
  }
  loaded = next;
}

/** The modelled figure in use for `id`, or null: build it in code. */
export function modelledFigure(id: ModelId): FigureMesh | null {
  return loaded[id] ?? null;
}

/** What the scene's mesh builder offers (nativity.ts `Builder`): a vertex in the current frame, the index, and naming a part. */
export interface FigureSink {
  vert(p: V3, n: V3, a: V3, e?: V3): number;
  readonly idx: number[];
  mark?(name: string, from: number): void;
}

/** What the scene does at a marked part's run of vertices: set its motion before it, clear it after. */
export interface PartHooks {
  begin?(): void;
  end?(): void;
}

/**
 * Adds the figure to the merged mesh in the current frame (its place and facing); returns its top
 * (cm). `scale` sizes it (a layout's height over the figure's own; per axis, x y z, for the Child);
 * `emit` gives a vertex its own light from its colour (the Child glows a little, by part:
 * `glowByPart`).
 */
export function addModelled(
  b: FigureSink,
  m: FigureMesh,
  opts: { scale?: number | V3; emit?: (albedo: V3) => V3; recolour?: (albedo: V3) => V3; parts?: Record<string, PartHooks>; flip?: boolean } = {},
): number {
  const P = m.positions, N = m.normals, C = m.colors;
  const k: V3 = typeof opts.scale === "number" ? [opts.scale, opts.scale, opts.scale] : opts.scale ?? [1, 1, 1];
  const uniform = k[0] === k[1] && k[1] === k[2];
  // each marked part's first and end vertex: its hooks run there, and the scene names it
  const starts = new Map<number, string[]>(), ends = new Map<number, string[]>();
  for (const [name, [a0, a1]] of Object.entries(m.marks)) {
    starts.set(a0, [...(starts.get(a0) ?? []), name]);
    ends.set(a1, [...(ends.get(a1) ?? []), name]);
  }
  const from = new Map<string, number>();
  const close = (i: number) => {
    for (const name of ends.get(i) ?? []) {
      b.mark?.(name, from.get(name)!);
      opts.parts?.[name]?.end?.();
    }
  };
  let base = -1;
  for (let i = 0; i < m.vertices; i++) {
    close(i);
    for (const name of starts.get(i) ?? []) {
      opts.parts?.[name]?.begin?.();
      from.set(name, base < 0 ? 0 : base + i);
    }
    let a: V3 = [C[i * 3]!, C[i * 3 + 1]!, C[i * 3 + 2]!];
    if (opts.recolour) a = opts.recolour(a);
    const p: V3 = [P[i * 3]! * k[0], P[i * 3 + 1]! * k[1], P[i * 3 + 2]! * k[2]];
    let n: V3 = [N[i * 3]!, N[i * 3 + 1]!, N[i * 3 + 2]!];
    if (!uniform) {
      // a normal under a scale that differs by axis: divided by it, then made unit again
      n = [n[0] / k[0], n[1] / k[1], n[2] / k[2]];
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      n = [n[0] / l, n[1] / l, n[2] / l];
    }
    const v = opts.emit ? b.vert(p, n, a, opts.emit(a)) : b.vert(p, n, a);
    if (i === 0) {
      base = v;
      for (const name of starts.get(0) ?? []) from.set(name, v);
    }
  }
  close(m.vertices);
  const I = m.index;
  // in a mirrored frame each triangle is wound the other way round, to keep its front outward
  if (opts.flip) for (let t = 0; t < I.length; t += 3) b.idx.push(base + I[t]!, base + I[t + 2]!, base + I[t + 1]!);
  else for (const j of I) b.idx.push(base + j);
  return m.top * k[1];
}

/**
 * Colours a figure afresh by part (one model for several sheep, each its own wool): a vertex's
 * colour is a multiple (its shading in the folds) of one of `pairs`' first colours; it becomes the
 * same multiple of the second.
 */
export function recolourByPart(pairs: [V3, V3][]): (albedo: V3) => V3 {
  return (c) => {
    let best = Infinity, out: V3 = c;
    for (const [p, q] of pairs) {
      const s = (c[0] * p[0] + c[1] * p[1] + c[2] * p[2]) / (p[0] * p[0] + p[1] * p[1] + p[2] * p[2] || 1);
      const r = Math.hypot(c[0] - s * p[0], c[1] - s * p[1], c[2] - s * p[2]);
      if (r < best) [best, out] = [r, [q[0] * s, q[1] * s, q[2] * s]];
    }
    return out;
  };
}

/**
 * The frame of one of the angel's wings, as `wing()` in nativity.ts sets its own: the model's +x
 * (along the wing, from its joint) turned out to the angel's side and 30 degrees back, its +y up
 * and 32 degrees back, its face (+z) toward the viewer. For the right wing (`side` -1) the frame is
 * a mirror image, so one model serves both: add it with `flip`.
 */
export function wingFrame(root: V3, side: number): { r: number[]; t: V3 } {
  const beta = (30 * Math.PI) / 180, gamma = (32 * Math.PI) / 180;
  const u: V3 = [side * Math.cos(beta), 0, -Math.sin(beta)];
  const v: V3 = [0, Math.cos(gamma), -Math.sin(gamma)];
  let n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const l = Math.hypot(n[0], n[1], n[2]);
  n = [n[0] / l, n[1] / l, n[2] / l];
  if (n[2] < 0) n = [-n[0], -n[1], -n[2]];
  // columns u, v, n (row-major), then the joint at `root`
  return { r: [u[0], v[0], n[0], u[1], v[1], n[1], u[2], v[2], n[2]], t: root };
}

/** A named point of the figure (its frame, cm), sized as `addModelled` sizes it. */
export function anchorOf(m: FigureMesh, name: string, scale: number | V3 = 1): V3 {
  const a = m.anchors[name];
  if (!a) throw new Error(`a modelled figure has no anchor ${name}`);
  const k: V3 = typeof scale === "number" ? [scale, scale, scale] : scale;
  return [a[0] * k[0], a[1] * k[1], a[2] * k[2]];
}

/**
 * Each vertex's own light by its part: the part whose colour (linear) its colour is a multiple of,
 * as the shading in the folds left it (0.7 to 1 of the part's colour). `parts`: [colour, light].
 */
export function glowByPart(parts: [V3, V3][]): (albedo: V3) => V3 {
  return (c) => {
    let best = Infinity, light: V3 = [0, 0, 0];
    for (const [p, e] of parts) {
      const s = (c[0] * p[0] + c[1] * p[1] + c[2] * p[2]) / (p[0] * p[0] + p[1] * p[1] + p[2] * p[2] || 1);
      const r = Math.hypot(c[0] - s * p[0], c[1] - s * p[1], c[2] - s * p[2]);
      if (r < best) [best, light] = [r, e];
    }
    return light;
  };
}
