/**
 * The lively village's modelled pieces (PLAN-village.md section 6; the pieces and their loader are
 * the figure builder's, in ./village/): loaded together before the village is built, so the
 * village's baked mesh (houses, church, pines, lamps, the lift's stations) and the moving one (the
 * skiers, climbers and chairs) can use them. Only with `lively=1`; without it nothing here loads.
 */
import type { V3 } from "./globeLayout";
import type { Shape } from "./rig";
import { linHex, loadVillageModel, recolour, type ModelShape, type VillageModel, type VillageModelId, type VillageWindow } from "./village/villageModels";

export type LivelyModels = Record<VillageModelId, VillageModel>;

const USED: VillageModelId[] = ["skier", "climber", "houseRed", "houseOchre", "houseBlue", "church", "pineSlim", "pineBroad", "lamp", "liftStation", "liftChair"];

/** The still pieces, whose thin colour bands are folded into their neighbours on loading (`foldThinBands`). */
const STILL: VillageModelId[] = ["houseRed", "houseOchre", "houseBlue", "church", "pineSlim", "pineBroad", "lamp", "liftStation"];

/** Every piece the lively village uses (the balloon stays drawn in code). */
export async function loadLivelyModels(): Promise<LivelyModels> {
  const out = {} as LivelyModels;
  for (const id of USED) {
    const m = await loadVillageModel(id);
    out[id] = STILL.includes(id) ? foldThinBands(m) : id === "climber" || id === "skier" ? dropLoose(m) : m;
  }
  return out;
}

/**
 * A piece cleaned for drawing at a view's size (the data modules are unchanged). Seen at a view's own
 * size x3 (17 Dec), dotted dark lines like cracks ran down the church's tower and the houses' walls:
 * - the houses' `inside` part (the shell's inner faces, for seeing through windows) pokes through
 *   the thin walls along their folds; our panes cover the windows, so it is left out;
 * - hair-thin triangles (least height under `thin` cm: Meshy's board lines and the sides of shallow
 *   grooves) are drawn as their broadest neighbour across an edge that is not thin: its colour, its
 *   part and its normal (so the bake lights a groove's side as the wall, not as a dark seam). A
 *   neighbour in nearly the same plane is preferred.
 */
export function foldThinBands(m0: VillageModel, thin = 0.012): VillageModel {
  const m: VillageModel = { ...m0, parts: Object.fromEntries(Object.entries(m0.parts).filter(([k]) => k !== "inside")) };
  const tris = Object.values(m.parts).flat();
  const key = (q: V3) => `${Math.round(q[0] * 4000)},${Math.round(q[1] * 4000)},${Math.round(q[2] * 4000)}`;
  const edgeKey = (a: V3, b: V3) => {
    const ka = key(a), kb = key(b);
    return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`;
  };
  const info = tris.map((t) => {
    const [a, b, c] = t.p;
    const ab: V3 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], ac: V3 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    const cr: V3 = [ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]];
    const area2 = Math.hypot(cr[0], cr[1], cr[2]);
    const longest = Math.max(Math.hypot(...ab), Math.hypot(...ac), Math.hypot(c[0] - b[0], c[1] - b[1], c[2] - b[2]));
    const n: V3 = area2 > 0 ? [cr[0] / area2, cr[1] / area2, cr[2] / area2] : [0, 1, 0];
    return { area: area2 / 2, thin: area2 / (longest || 1) < thin, n };
  });
  const byEdge = new Map<string, number[]>();
  tris.forEach((t, i) => {
    for (let e = 0; e < 3; e++) {
      const k = edgeKey(t.p[e]!, t.p[(e + 1) % 3]!);
      const l = byEdge.get(k);
      if (l) l.push(i);
      else byEdge.set(k, [i]);
    }
  });
  const take = new Map<number, number>();
  tris.forEach((t, i) => {
    if (!info[i]!.thin) return;
    let flat = -1, any = -1;
    for (let e = 0; e < 3; e++) {
      for (const j of byEdge.get(edgeKey(t.p[e]!, t.p[(e + 1) % 3]!)) ?? []) {
        if (j === i || info[j]!.thin) continue;
        const d = Math.abs(info[i]!.n[0] * info[j]!.n[0] + info[i]!.n[1] * info[j]!.n[1] + info[i]!.n[2] * info[j]!.n[2]);
        if (d >= 0.8 && (flat < 0 || info[j]!.area > info[flat]!.area)) flat = j;
        if (any < 0 || info[j]!.area > info[any]!.area) any = j;
      }
    }
    const best = flat >= 0 ? flat : any;
    if (best >= 0) take.set(i, best);
  });
  const parts: Record<string, ModelShape> = {};
  tris.forEach((t, i) => {
    const j = take.get(i);
    let nt = t;
    if (j !== undefined) {
      const o = tris[j]!;
      const n: V3 = [0, 1, 2].map((k) => o.n[0][k]! + o.n[1][k]! + o.n[2][k]!) as V3;
      const l = Math.hypot(n[0], n[1], n[2]) || 1;
      const u: V3 = [n[0] / l, n[1] / l, n[2] / l];
      nt = { ...t, albedo: o.albedo, part: o.part, n: [u, u, u] };
    }
    (parts[nt.part] ??= []).push(nt);
  });
  return { ...m, parts };
}

/**
 * A person with the loose bits of its parts left out: each upper arm of the climber carries three
 * faces of the pack's strap, apart from the arm (behind it, 0.1 cm back); on a moving arm they flew
 * about as stray specks (17 Dec). Any piece of a part under `min` triangles not joined to the rest
 * goes (the joints' balls, 36 each, stay).
 */
export function dropLoose(m: VillageModel, min = 8): VillageModel {
  const parts: Record<string, ModelShape> = {};
  for (const [name, tris] of Object.entries(m.parts)) {
    const key = (q: V3) => `${Math.round(q[0] * 20000)},${Math.round(q[1] * 20000)},${Math.round(q[2] * 20000)}`;
    const parent = tris.map((_, i) => i);
    const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i]!)));
    const owner = new Map<string, number>();
    tris.forEach((t, i) => t.p.forEach((q) => {
      const k = key(q), o = owner.get(k);
      if (o === undefined) owner.set(k, i);
      else parent[find(i)] = find(o);
    }));
    const size = new Map<number, number>();
    tris.forEach((_, i) => size.set(find(i), (size.get(find(i)) ?? 0) + 1));
    parts[name] = tris.filter((_, i) => size.get(find(i))! >= min);
  }
  return { ...m, parts };
}

/**
 * A shape with several colours swapped at once (each triangle by its own first colour, so a swap
 * never takes another's result: a climber whose jacket is the model's helmet colour keeps its own).
 */
export function swapColours(shape: ModelShape, swaps: Record<string, string>): ModelShape {
  const pairs = Object.entries(swaps).filter(([a, b]) => a.toLowerCase() !== b.toLowerCase());
  if (!pairs.length) return shape;
  return shape.map((t) => {
    for (const [from, to] of pairs) {
      const r = recolour([t], from, to)[0]!;
      if (r !== t) return r;
    }
    return t;
  });
}

/** A model's part as a rig shape. */
export function asShape(shape: ModelShape): Shape {
  return shape;
}

/**
 * Every triangle of a still piece whose part is in `parts` (or all), placed by a transform (scale per
 * axis, then move). `squash`: everything above a height (in the piece's frame) pressed down by a
 * factor first (the lift's stations: a lower roof, so the riders show beneath and behind it).
 */
export function placed(m: VillageModel, at: V3, k: V3, parts?: string[], squash?: { above: number; k: number }): { p: [V3, V3, V3]; n: [V3, V3, V3]; albedo: V3; part: string }[] {
  const out: { p: [V3, V3, V3]; n: [V3, V3, V3]; albedo: V3; part: string }[] = [];
  for (const [name, shape] of Object.entries(m.parts)) {
    if (parts && !parts.includes(name)) continue;
    for (const t of shape) {
      const up = (y: number) => (squash && y > squash.above ? squash.above + (y - squash.above) * squash.k : y);
      const p = t.p.map((q) => [at[0] + q[0] * k[0], at[1] + up(q[1]) * k[1], at[2] + q[2] * k[2]] as V3) as [V3, V3, V3];
      const pressed = !!squash && t.p.some((q) => q[1] > squash.above);
      // normals under a scale per axis: divided by the scale, then made unit again
      const n = t.n.map((q) => {
        const v: V3 = [q[0] / k[0], q[1] / k[1] / (pressed ? squash!.k : 1), q[2] / k[2]];
        const l = Math.hypot(v[0], v[1], v[2]) || 1;
        return [v[0] / l, v[1] / l, v[2] / l] as V3;
      }) as [V3, V3, V3];
      out.push({ p, n, albedo: t.albedo, part: name });
    }
  }
  return out;
}

/** The box round a still piece's part (or all of it), in its own frame. */
export function boundsOf(m: VillageModel, parts?: string[]): { min: V3; max: V3 } {
  const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
  for (const [name, shape] of Object.entries(m.parts)) {
    if (parts && !parts.includes(name)) continue;
    for (const t of shape) for (const q of t.p) for (let i = 0; i < 3; i++) {
      min[i] = Math.min(min[i]!, q[i]!);
      max[i] = Math.max(max[i]!, q[i]!);
    }
  }
  return { min, max };
}

export { linHex };

/**
 * How each still piece is fitted where it stands. Houses by their wall colour: `k` the growth per
 * axis, `extra` windows of our own in the piece's frame (lit as the model's). The red house has a
 * gable window, as today's has; the blue one, behind the red, is grown so its roof, chimney and a
 * window show over the red one's ridge. Lamps: their width and height against today's height.
 */
export const LIVELY_PIECES: {
  house: Record<string, { k: V3; extra: VillageWindow[] }>;
  lamp: { across: number; up: number };
  station: { roofAbove: number; roofK: number; coverBelow: number };
  church: { nightWall: number; nightGlow: number };
} = {
  house: {
    "#b4554c": { k: [1, 1, 1], extra: [{ c: [0, 1.1, 0.552], normal: [0, 0, 1], w: 0.18, h: 0.2, shape: "square" }] },
    "#7f9db8": { k: [1.1, 1.45, 1.1], extra: [] },
  },
  lamp: { across: 0.62, up: 1 },
  // the roof from its eaves (1.05 over the pad) pressed to 0.4 of its height: its ridge 1.25, not 1.54
  // ... and without Meshy's wheel and its crumpled cover (the roof's faces under 0.9): the wheel
  // is drawn in code, turning with the cable (lively.ts)
  station: { roofAbove: 1.05, roofK: 0.4, coverBelow: 0.9 },
  // the church by night: a quarter darker, its windows' halos and light at 0.55, so the houses' windows lead
  church: { nightWall: 0.75, nightGlow: 0.55 },
};
