/**
 * The nativity scene (`?offline=1&scene=nativity`; plan: `PLAN-nativity.md`, layout:
 * `nativityLayout.ts`): the night of the Nativity as a crib scene of simple shapes inside the
 * unchanged bookshelf box. Offline mode only; without `scene=nativity` nothing here is built.
 *
 * Drawn cheaply, because every view draws it (66 times a frame):
 * - **Everything solid** (the hillside, the stable, the figures, Bethlehem, the star) is one merged
 *   mesh, unlit: its light is baked into the vertex colours once at build time, one share per
 *   light (the star from above and in front, with soft shadows falling down and back; the lantern;
 *   the Child's glow; the deep blue night fill), so each share can breathe on its own clock in the
 *   shader. The few things that move (the star turning and swelling, the angel's lift and wings,
 *   one sheep's head, the donkey's ear) are parts of the same mesh, moved in the vertex shader on
 *   the loop's phase, so the loop repeats exactly. 1 draw call.
 * - **The glows** round the star, the lantern, the Child and Bethlehem's lit windows: one mesh of
 *   quads facing each view (added light; no rays, nothing computed across the screen). 1 draw call.
 * - **Light on the shelf:** the box is never changed; the star's and the lantern's own point lights
 *   light the board, the back and the book covers a little, as real lights in a shelf would.
 * - **The light pass** (a layout with `light`, the depth version; LightPass in nativityLayout.ts):
 *   the star stands still and flickers; a wide faint glow round its close one; the angel glows (a
 *   halo behind her head, wings and body, and a little of her own colour) and her light goes with
 *   her over the scene (per pixel, the stable's roof stopping it) and the shelf; every source (the
 *   star, the angel, the lantern, the Child, the town's windows) has its own light on the shelf.
 *
 * `nativityIn=0` (or `setShown(false)`) hides everything here, lights included, so the page draws
 * the empty shelf exactly.
 *
 * Where everything stands comes from a layout (nativityLayout.ts): TODAY, the scene in the daily
 * programme, by default; FULL_DEPTH with `nativityDepth=full` (the depth pass: the star and the
 * angel well in front of the glass, a tongue of rock in front with the lamb and a sheep, the stable
 * on a rise, the hill in separate ridges). The figures, the motion and the bake are the same.
 */
import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Group, Matrix3, Mesh, OneFactor, PointLight, ShaderMaterial, Vector3 } from "three";
import { contactOcclusion, irradianceAt, loopPhase, seededRandom, smoothstep, type LightEnv, type LightSpec, type Occluder, type PointLightSpec, type V3 } from "./globeLayout";
import { addModelled, anchorOf, glowByPart, modelledFigure, recolourByPart, SHEEP_MODEL_COLOURS, wingFrame } from "./figures/modelled";
import {
  ARRIVAL,
  BACK_Z,
  DOME,
  MOTION,
  PATH_HALF_WIDTH,
  SAND,
  FRONT_BOTTOM,
  FIGURES as FIGURES_TODAY,
  levelOf,
  WINDOW,
  angelSweepAt,
  layoutFor,
  makeHill,
  makeTongue,
  motionAt,
  nativityViewAt,
  pathNearest,
  stageIn,
  type FigureSpec,
  type GlowSpot,
  type Hill,
  type LightsSpec,
  type NativityConfig,
  type NativityLayout,
  type StrawHeapSpec,
  type TongueSpec,
} from "./nativityLayout";

const HALF_W = WINDOW.width / 2;
const BLACK: V3 = [0, 0, 0];
const DEG = Math.PI / 180;

/** sRGB hex to linear RGB (three's colour management does the conversion). */
function lin(hex: string, k = 1): V3 {
  const c = new Color(hex);
  return [c.r * k, c.g * k, c.b * k];
}
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];


// ---------------------------------------------------------------------------------------------
// A small affine frame (rotation and translation) for building figures in their own coordinates
// ---------------------------------------------------------------------------------------------

interface Mat { r: number[]; t: V3 }
const IDENT: Mat = { r: [1, 0, 0, 0, 1, 0, 0, 0, 1], t: [0, 0, 0] };
function rot(m: Mat, v: V3): V3 {
  const r = m.r;
  return [r[0]! * v[0] + r[1]! * v[1] + r[2]! * v[2], r[3]! * v[0] + r[4]! * v[1] + r[5]! * v[2], r[6]! * v[0] + r[7]! * v[1] + r[8]! * v[2]];
}
const apply = (m: Mat, p: V3): V3 => add(rot(m, p), m.t);
function mul(a: Mat, b: Mat): Mat {
  const r: number[] = [];
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r.push(a.r[i * 3]! * b.r[j]! + a.r[i * 3 + 1]! * b.r[3 + j]! + a.r[i * 3 + 2]! * b.r[6 + j]!);
  return { r, t: apply(a, b.t) };
}
/** Turn about +y: local +z goes to (sin a, 0, cos a). */
const rotY = (a: number): Mat => ({ r: [Math.cos(a), 0, Math.sin(a), 0, 1, 0, -Math.sin(a), 0, Math.cos(a)], t: [0, 0, 0] });
/** Turn about +x: a point above the origin moves toward +z (a bow, for a figure facing +z). */
const rotX = (a: number): Mat => ({ r: [1, 0, 0, 0, Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a)], t: [0, 0, 0] });
const rotZ = (a: number): Mat => ({ r: [Math.cos(a), -Math.sin(a), 0, Math.sin(a), Math.cos(a), 0, 0, 0, 1], t: [0, 0, 0] });
const move = (t: V3): Mat => ({ r: IDENT.r, t });
/** A turn about the point `p`. */
const about = (p: V3, m: Mat): Mat => mul(move(p), mul(m, move(scale(p, -1))));

// ---------------------------------------------------------------------------------------------
// The merged mesh and what the bake needs per vertex
// ---------------------------------------------------------------------------------------------

/** Arrival groups, in the order of the shader's uStage array; the last two are lights only. */
const STAGES = ["star", "hill", "bethlehem", "stable", "animals", "family", "child", "angel", "shepherds", "kings", "lantern", "mangerGlow"] as const;
type StageName = (typeof STAGES)[number];
const stageIndex = (s: StageName) => STAGES.indexOf(s);

/** Moving parts (the vertex shader moves them): 0 still. */
const PART = { still: 0, star: 1, angel: 2, wing: 3, graze: 4, ear: 5 } as const;
/** How an emissive surface is driven: 0 steady, 1 the lantern, 2 the Child's glow, 3 a window's twinkle, 4 the star, 5 the angel's own glow (a layout with `light`). */
const EMIT = { steady: 0, lantern: 1, manger: 2, window: 3, star: 4, angel: 5 } as const;
/**
 * How a thing arrives: 0 the ground (rises from the board), 1 an item (grows from its base), 2 grows
 * from its middle (the star, the angel, the Child), 3 ground in front of the glass (the depth
 * version's tongue: rises from the window's bottom line, where no view sees it, so the bottom edge
 * never cuts it).
 */
const KIND = { ground: 0, item: 1, middle: 2, front: 3 } as const;

interface ItemInfo { id: string; name: string; place: V3; colors: Record<string, string>; group?: string; top?: number; ground?: number; carries?: string; lift?: number }

class Builder {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly alb: number[] = [];
  readonly emi: number[] = [];
  readonly emode: number[] = [];
  readonly item: number[] = [];
  readonly ao: number[] = [];
  readonly part: number[] = [];
  readonly axis: number[] = [];
  readonly rise: number[] = [];
  readonly base: number[] = [];
  readonly idx: number[] = [];
  readonly occluders: Occluder[] = [];
  readonly bounds = new Map<number, { min: V3; max: V3 }>();
  readonly infos = new Map<number, ItemInfo>();
  /** Each item's arrival group. */
  readonly itemStage = new Map<number, StageName>();
  /** Named parts of an item (the animals' muzzles): their vertex ranges, for the checks. */
  readonly marks = new Map<number, Record<string, [number, number]>>();
  m: Mat = IDENT;
  itemId = 0;
  private nextItem = 1;
  partId: number = PART.still;
  pivot: V3 = [0, 0, 0];
  partAxis: V3 = [0, 0, 1];
  stage: StageName = "hill";
  kind: number = KIND.ground;
  riseBase: V3 = [0, 0, 0];
  emitMode: [number, number] = [EMIT.steady, 0];
  aoFlag = 0;

  /** A new item (its own shadows, bounds and arrival); `base` is where it grows from (world). */
  begin(info: ItemInfo | null, stage: StageName, kind: number, base: V3): number {
    const id = this.nextItem++;
    this.itemId = id;
    this.stage = stage;
    this.kind = kind;
    this.riseBase = base;
    this.partId = PART.still;
    this.emitMode = [EMIT.steady, 0];
    if (info) this.infos.set(id, info);
    this.itemStage.set(id, stage);
    return id;
  }

  /** Names the vertices made since `from` as a part of the current item. */
  mark(name: string, from: number): void {
    const m = this.marks.get(this.itemId) ?? {};
    m[name] = [from, this.pos.length / 3];
    this.marks.set(this.itemId, m);
  }

  /** Runs `fn` with `m` applied after the current frame (m in the current frame's coordinates). */
  within(m: Mat, fn: () => void): void {
    const prev = this.m;
    this.m = mul(prev, m);
    try {
      fn();
    } finally {
      this.m = prev;
    }
  }

  /** The following vertices move as `part` about `pivot` along `axis` (local coordinates of the current frame). */
  setPart(part: number, pivot: V3 = [0, 0, 0], axis: V3 = [0, 0, 1]): void {
    this.partId = part;
    this.pivot = apply(this.m, pivot);
    this.partAxis = unit(rot(this.m, axis));
  }

  vert(p: V3, n: V3, a: V3, e: V3 = BLACK): number {
    const w = apply(this.m, p);
    const nn = unit(rot(this.m, n));
    this.pos.push(...w);
    this.nrm.push(...nn);
    this.alb.push(...a);
    this.emi.push(...e);
    this.emode.push(...this.emitMode);
    this.item.push(this.itemId);
    this.ao.push(this.aoFlag);
    this.part.push(this.partId, ...this.pivot);
    this.axis.push(...this.partAxis);
    this.rise.push(stageIndex(this.stage), this.kind);
    this.base.push(...this.riseBase);
    const b = this.bounds.get(this.itemId);
    if (!b) this.bounds.set(this.itemId, { min: [...w], max: [...w] });
    else for (let k = 0; k < 3; k++) {
      b.min[k] = Math.min(b.min[k]!, w[k]!);
      b.max[k] = Math.max(b.max[k]!, w[k]!);
    }
    return this.pos.length / 3 - 1;
  }

  /** A flat convex polygon (local); its normal is `n`, or turned away from `from`, or as wound. */
  face(ps: V3[], a: V3, e: V3 = BLACK, from: V3 | null = null, n: V3 | null = null): void {
    let nn = n ?? unit(cross(sub(ps[1]!, ps[0]!), sub(ps[2]!, ps[0]!)));
    if (from && !n) {
      const c = scale(ps.reduce((s, p) => add(s, p), [0, 0, 0] as V3), 1 / ps.length);
      if (dot(nn, sub(c, from)) < 0) nn = scale(nn, -1);
    }
    const base = this.pos.length / 3;
    for (const p of ps) this.vert(p, nn, a, e);
    for (let i = 1; i < ps.length - 1; i++) this.idx.push(base, base + i, base + i + 1);
  }

  /** An axis-aligned box in the current frame. */
  box(min: V3, max: V3, a: V3, e: V3 = BLACK, bottom = false): void {
    const [x0, y0, z0] = min;
    const [x1, y1, z1] = max;
    const c: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], a, e, c);
    this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], a, e, c);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], a, e, c);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], a, e, c);
    this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], a, e, c);
    if (bottom) this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], a, e, c);
  }

  /**
   * A grid of points (rows of columns, local) as a smooth surface, normals turned away from
   * `centre` (local). `closed`: each row wraps round.
   */
  grid(rows: V3[][], closed: boolean, a: V3 | ((r: number) => V3), centre: V3, e: V3 = BLACK, flat = false): void {
    const R = rows.length, C = rows[0]!.length;
    const col = (r: number) => (typeof a === "function" ? a(r) : a);
    if (flat) {
      for (let r = 0; r < R - 1; r++) for (let c = 0; c < (closed ? C : C - 1); c++) {
        const c1 = (c + 1) % C;
        const q = [rows[r]![c]!, rows[r]![c1]!, rows[r + 1]![c1]!, rows[r + 1]![c]!];
        if (Math.hypot(...sub(q[0]!, q[3]!)) < 1e-6 && Math.hypot(...sub(q[1]!, q[2]!)) < 1e-6) continue;
        this.face([q[0]!, q[1]!, q[2]!], col(r), e, centre);
        this.face([q[0]!, q[2]!, q[3]!], col(r), e, centre);
      }
      return;
    }
    const nrm: V3[][] = rows.map((row) => row.map(() => [0, 0, 0] as V3));
    const acc = (r: number, c: number, n: V3) => {
      const v = nrm[r]![c]!;
      v[0] += n[0]; v[1] += n[1]; v[2] += n[2];
    };
    const cols = closed ? C : C - 1;
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < cols; c++) {
      const c1 = (c + 1) % C;
      const p00 = rows[r]![c]!, p01 = rows[r]![c1]!, p10 = rows[r + 1]![c]!, p11 = rows[r + 1]![c1]!;
      const n = cross(sub(p01, p00), sub(p10, p00));
      const n2 = cross(sub(p10, p11), sub(p01, p11));
      const nn = add(n, n2);
      acc(r, c, nn); acc(r, c1, nn); acc(r + 1, c, nn); acc(r + 1, c1, nn);
    }
    // turn every normal away from the centre (rows' own centre line for a lathe)
    let sum = 0;
    rows.forEach((row, r) => row.forEach((p, c) => (sum += dot(nrm[r]![c]!, sub(p, centre)))));
    const flip = sum < 0 ? -1 : 1;
    const ids = rows.map((row, r) => row.map((p, c) => {
      let n = nrm[r]![c]!;
      if (Math.hypot(...n) < 1e-9) n = sub(p, centre);
      return this.vert(p, scale(unit(n), flip), col(r), e);
    }));
    for (let r = 0; r < R - 1; r++) for (let c = 0; c < cols; c++) {
      const c1 = (c + 1) % C;
      this.idx.push(ids[r]![c]!, ids[r]![c1]!, ids[r + 1]![c1]!, ids[r]![c]!, ids[r + 1]![c1]!, ids[r + 1]![c]!);
    }
  }

  /** A fan cap (local) over a ring of points, facing `n`. */
  cap(ring: V3[], n: V3, a: V3, e: V3 = BLACK): void {
    const c = scale(ring.reduce((s, p) => add(s, p), [0, 0, 0] as V3), 1 / ring.length);
    const base = this.pos.length / 3;
    this.vert(c, n, a, e);
    for (const p of ring) this.vert(p, n, a, e);
    for (let i = 0; i < ring.length; i++) this.idx.push(base, base + 1 + i, base + 1 + ((i + 1) % ring.length));
  }

  /**
   * A surface of revolution (local): rings of (y, rx, rz, cz) round the y axis, from angle `from`
   * to `to` (degrees from +z toward +x; the whole way round by default), capped at the bottom.
   */
  lathe(rings: [number, number, number, number?][], segs: number, a: V3 | ((r: number) => V3), opts: { from?: number; to?: number; capBottom?: boolean; capTop?: boolean; e?: V3 } = {}): void {
    const full = opts.from === undefined;
    const a0 = (opts.from ?? 0) * DEG, a1 = (opts.to ?? 360) * DEG;
    const n = full ? segs : segs + 1;
    const rows = rings.map(([y, rx, rz, cz]) => {
      const row: V3[] = [];
      for (let j = 0; j < n; j++) {
        const t = a0 + ((a1 - a0) * j) / segs;
        row.push([rx * Math.sin(t), y, (cz ?? 0) + rz * Math.cos(t)]);
      }
      return row;
    });
    const ymid = (rings[0]![0] + rings[rings.length - 1]![0]) / 2;
    const czm = rings.reduce((s, r) => s + (r[3] ?? 0), 0) / rings.length;
    this.grid(rows, full, a, [0, ymid, czm], opts.e);
    const col = (r: number) => (typeof a === "function" ? a(r) : a);
    if (full && opts.capBottom !== false) this.cap([...rows[0]!].reverse(), [0, -1, 0], col(0), opts.e);
    if (full && opts.capTop) this.cap(rows[rows.length - 1]!, [0, 1, 0], col(rows.length - 1), opts.e);
  }

  /** An ellipsoid (local), or part of one: longitude `from`..`to` (deg from +z toward +x), latitude `top`..`bottom` (deg from the top). */
  ellipsoid(c: V3, r: V3, a: V3, opts: { segs?: number; rings?: number; from?: number; to?: number; top?: number; bottom?: number; e?: V3; flat?: boolean; jitter?: () => number } = {}): void {
    const segs = opts.segs ?? 12, rings = opts.rings ?? 8;
    const full = opts.from === undefined;
    const a0 = (opts.from ?? 0) * DEG, a1 = (opts.to ?? 360) * DEG;
    const l0 = (opts.top ?? 0) * DEG, l1 = (opts.bottom ?? 180) * DEG;
    const n = full ? segs : segs + 1;
    const rows: V3[][] = [];
    for (let i = 0; i <= rings; i++) {
      const phi = l0 + ((l1 - l0) * i) / rings;
      const row: V3[] = [];
      for (let j = 0; j < n; j++) {
        const t = a0 + ((a1 - a0) * j) / segs;
        const k = opts.jitter && i > 0 && i < rings ? 1 + opts.jitter() : 1;
        row.push([c[0] + r[0] * Math.sin(phi) * Math.sin(t) * k, c[1] + r[1] * Math.cos(phi) * k, c[2] + r[2] * Math.sin(phi) * Math.cos(t) * k]);
      }
      if (opts.jitter && (i === 0 || i === rings) && Math.abs(Math.sin(phi)) < 1e-6) for (let j = 1; j < n; j++) row[j] = row[0]!;
      rows.push(row);
    }
    this.grid(rows, full, a, c, opts.e, opts.flat);
  }

  /** A round tube (local) along points with radii, `segs` round; capped at both ends. */
  tube(pts: V3[], radii: number[], segs: number, a: V3, opts: { e?: V3; caps?: boolean } = {}): void {
    const rows: V3[][] = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]!;
      const d = unit(sub(pts[Math.min(pts.length - 1, i + 1)]!, pts[Math.max(0, i - 1)]!));
      const ref: V3 = Math.abs(d[1]) > 0.9 ? [1, 0, 0] : [0, 1, 0];
      const u = unit(cross(d, ref));
      const v = cross(d, u);
      const r = radii[Math.min(i, radii.length - 1)]!;
      const row: V3[] = [];
      for (let j = 0; j < segs; j++) {
        const t = (j / segs) * Math.PI * 2;
        row.push(add(p, add(scale(u, r * Math.cos(t)), scale(v, r * Math.sin(t)))));
      }
      rows.push(row);
    }
    // normals: away from the tube's own axis (each row from its own point)
    const ids = rows.map((row, i) => row.map((q) => this.vert(q, unit(sub(q, pts[i]!)), a, opts.e)));
    for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < segs; j++) {
      const j1 = (j + 1) % segs;
      this.idx.push(ids[i]![j]!, ids[i]![j1]!, ids[i + 1]![j1]!, ids[i]![j]!, ids[i + 1]![j1]!, ids[i + 1]![j]!);
    }
    if (opts.caps !== false) {
      this.cap([...rows[0]!].reverse(), unit(sub(pts[0]!, pts[1]!)), a, opts.e);
      this.cap(rows[rows.length - 1]!, unit(sub(pts[pts.length - 1]!, pts[pts.length - 2]!)), a, opts.e);
    }
  }

  /** A shadow-casting box for the current item, in the current frame's coordinates (only moved by it: the frames it is used in are not turned). */
  occ(min: V3, max: V3): void {
    const t = this.m.t;
    this.occluders.push({ min: add(min, t), max: add(max, t), item: this.itemId });
  }

  /** The box round the vertices made from `from` to `to` (world). */
  boundsOf(from: number, to: number): { min: V3; max: V3 } {
    const min: V3 = [Infinity, Infinity, Infinity], max: V3 = [-Infinity, -Infinity, -Infinity];
    for (let i = from; i < to; i++) for (let k = 0; k < 3; k++) {
      min[k] = Math.min(min[k]!, this.pos[i * 3 + k]!);
      max[k] = Math.max(max[k]!, this.pos[i * 3 + k]!);
    }
    return { min, max };
  }

  /** Shadow boxes from the current item's own bounds: the lower part wide, the upper part narrower (a robed figure, an animal). */
  occFromBounds(split = 0.6, lowerK = 0.85, upperK = 0.6): void {
    const b = this.bounds.get(this.itemId);
    if (!b) return;
    const h = b.max[1] - b.min[1];
    const cx = (b.min[0] + b.max[0]) / 2, cz = (b.min[2] + b.max[2]) / 2;
    const hx = (b.max[0] - b.min[0]) / 2, hz = (b.max[2] - b.min[2]) / 2;
    const ys = b.min[1] + h * split;
    this.occ([cx - hx * lowerK, b.min[1], cz - hz * lowerK], [cx + hx * lowerK, ys, cz + hz * lowerK]);
    this.occ([cx - hx * upperK, ys, cz - hz * upperK], [cx + hx * upperK, b.max[1], cz + hz * upperK]);
  }
}

// ---------------------------------------------------------------------------------------------
// Figures (each in its own coordinates: feet at the origin, facing +z, its left toward +x)
// ---------------------------------------------------------------------------------------------

type Arms = "pray" | "open" | "carry" | "staffL" | "staffR";

interface PersonLook {
  /** The standing figure's height to the top of its head, cm (a kneeling one is 0.75 of it). */
  H: number;
  kneel?: boolean;
  /** The angel: a robe ending in a hem in the air. */
  hover?: boolean;
  robe: V3;
  skin: V3;
  sleeve?: V3;
  /** A mantle or cloak over the robe, open at the front: its colour, the angle it leaves open (deg either side of the front), from the shoulders down to `down` (fraction of the body). */
  over?: { col: V3; open: number; down: number };
  /** A head covering open at the face: its colour and the angle left open (deg either side); `inner` a lighter veil inside it. */
  hood?: { col: V3; open: number; inner?: V3; band?: V3 };
  /** Hair down to the shoulders at the back (the angel). */
  longHair?: boolean;
  hair?: V3;
  beard?: V3;
  crown?: V3;
  sash?: V3;
  arms: Arms;
  /** Head bowed (rad). */
  bow?: number;
  /** Sleeves widening to the wrist (the angel). */
  flare?: number;
  /** The robe below the waist narrower than the usual bell (a shepherd's tunic, a wise man's straight robe): a factor on its width. */
  slim?: number;
  /** Elbows and hands held closer to the body: a factor on their distance from the middle, sideways. */
  armsIn?: number;
}

/** A robed figure; returns its hands (local). */
function person(b: Builder, L: PersonLook): { left: V3; right: V3; shoulderY: number; headC: V3; rh: number; top: number } {
  const H = L.H;
  const rh = 0.068 * H;
  const kneel = !!L.kneel;
  const sh = (kneel ? 0.545 : 0.795) * H;
  const neck = sh + 0.045 * H;
  const top = (kneel ? 0.75 : 1) * H;
  const lower: [number, number, number, number][] = kneel
    ? [[0, 0.165, 0.2, 0.07], [0.03, 0.168, 0.2, 0.07], [0.12, 0.16, 0.18, 0.05], [0.2, 0.14, 0.13, 0.02], [0.32, 0.124, 0.1, 0], [0.44, 0.124, 0.092, 0.004]]
    : L.hover
      ? [[0, 0.1, 0.09, 0.01], [0.015, 0.155, 0.135, 0.012], [0.05, 0.162, 0.14, 0.012], [0.25, 0.122, 0.104, 0.004], [0.45, 0.106, 0.088, 0], [0.6, 0.11, 0.086, 0], [0.72, 0.12, 0.088, 0.004]]
      : [[0, 0.17, 0.15, 0.012], [0.03, 0.172, 0.152, 0.012], [0.2, 0.15, 0.13, 0.006], [0.42, 0.128, 0.105, 0], [0.6, 0.122, 0.095, 0], [0.72, 0.126, 0.092, 0.004]];
  const upper: [number, number, number, number][] = [[sh / H - 0.02, 0.118, 0.082, 0], [sh / H, 0.092, 0.07, 0], [sh / H + 0.025, 0.045, 0.042, 0], [neck / H, 0.032, 0.032, 0.004]];
  const sl = L.slim ?? 1;
  const rings = [...lower.map(([y, rx, rz, cz]) => [y, rx * sl, rz * sl, cz] as [number, number, number, number]), ...upper].map(([y, rx, rz, cz]) => [y * H, rx * H, rz * H, cz * H] as [number, number, number, number]);
  b.lathe(rings, 18, L.robe);
  // a mantle or cloak over the robe, open at the front, from `down` of the body to the shoulders
  if (L.over) {
    const o = L.over;
    const downY = sh - o.down * sh;
    const at = (y: number): [number, number, number, number] => {
      let i = 0;
      while (i < rings.length - 2 && rings[i + 1]![0] < y) i++;
      const a = rings[i]!, c = rings[i + 1]!;
      const t = Math.min(1, Math.max(0, (y - a[0]) / (c[0] - a[0] || 1)));
      return [y, a[1] + (c[1] - a[1]) * t, a[2] + (c[2] - a[2]) * t, a[3] + (c[3] - a[3]) * t];
    };
    const r2 = [at(downY), ...rings.filter(([y]) => y > downY + 1e-6 && y <= sh + 0.001)].map(([y, rx, rz, cz]) => [y, rx + 0.016 * H, rz + 0.016 * H, cz] as [number, number, number, number]);
    r2.push([sh + 0.03 * H, 0.06 * H, 0.055 * H, -0.006 * H]);
    b.lathe(r2, 16, o.col, { from: o.open, to: 360 - o.open });
  }
  if (L.sash) {
    const y = 0.6 * H;
    b.lathe([[y - 0.018 * H, 0.127 * H, 0.1 * H, 0], [y + 0.018 * H, 0.127 * H, 0.1 * H, 0]], 18, L.sash, { capBottom: false });
  }
  // the head (bowed about the neck)
  const headC: V3 = [0, top - rh, 0.004 * H];
  b.within(about([0, neck, 0], rotX(L.bow ?? 0)), () => {
    b.ellipsoid(headC, [0.92 * rh, rh, 0.98 * rh], L.skin, { segs: 14, rings: 9 });
    if (L.hood) {
      const hood = L.hood;
      const hc = add(headC, [0, 0.03 * rh, -0.06 * rh]);
      // the cloth wraps the whole head; the face shows through a round opening toward where the
      // figure looks, a little below level (N11: not split down the middle from the side)
      b.within(about(hc, rotX(Math.PI / 2 + 0.12)), () => {
        if (hood.inner) b.ellipsoid(hc, [1.1 * rh, 1.1 * rh, 1.1 * rh], hood.inner, { top: hood.open - 11, bottom: 180, segs: 18, rings: 12 });
        b.ellipsoid(hc, [1.2 * rh, 1.2 * rh, 1.2 * rh], hood.col, { top: hood.open, bottom: 180, segs: 18, rings: 12 });
      });
      // a band holding the cloth on the head, above the brow, clear of the face's opening (N12: not
      // across the eyes)
      const band = hood.band;
      if (band) {
        const ring = (y: number): [number, number, number, number] => {
          const r = Math.sqrt(1.44 - (y / rh) ** 2) * rh + 0.03 * rh;
          return [y, r, r, 0];
        };
        const y0 = 1.2 * Math.sin((hood.open - 7) * DEG) + 0.03;
        b.within(move(hc), () => b.lathe([ring(y0 * rh), ring((y0 + 0.22) * rh)], 18, band, { capBottom: false }));
      }
    }
    if (L.hair) {
      b.ellipsoid(add(headC, [0, 0.06 * rh, -0.04 * rh]), [1.04 * rh, 1.02 * rh, 1.04 * rh], L.hair, { top: 0, bottom: 50, segs: 14, rings: 5 });
      b.ellipsoid(add(headC, [0, 0.06 * rh, -0.08 * rh]), [1.03 * rh, 1.0 * rh, 1.03 * rh], L.hair, { from: 70, to: 290, top: 40, bottom: 108, segs: 14, rings: 5 });
      // the angel's hair falls to the shoulders at the back and frames the face at the sides
      if (L.longHair) b.ellipsoid(add(headC, [0, -0.35 * rh, -0.16 * rh]), [1.12 * rh, 1.45 * rh, 1.0 * rh], L.hair, { from: 58, to: 302, top: 20, bottom: 150, segs: 16, rings: 8 });
    }
    if (L.beard) b.ellipsoid(add(headC, [0, -0.72 * rh, 0.5 * rh]), [0.5 * rh, 0.46 * rh, 0.36 * rh], L.beard, { segs: 10, rings: 6 });
    if (L.crown) {
      const cy = headC[1] + 0.55 * rh;
      const cr = 1.0 * rh;
      b.lathe([[cy, cr, cr, -0.04 * rh], [cy + 0.34 * rh, cr * 1.04, cr * 1.04, -0.04 * rh]], 16, L.crown, { capBottom: false });
      for (let k = 0; k < 7; k++) {
        const t = (k / 7) * Math.PI * 2;
        const t1 = ((k + 0.5) / 7) * Math.PI * 2, t2 = ((k + 1) / 7) * Math.PI * 2;
        const r = cr * 1.04;
        const p1: V3 = [r * Math.sin(t), cy + 0.34 * rh, -0.04 * rh + r * Math.cos(t)];
        const p2: V3 = [r * Math.sin(t2), cy + 0.34 * rh, -0.04 * rh + r * Math.cos(t2)];
        const tip: V3 = [r * 1.06 * Math.sin(t1), cy + 0.78 * rh, -0.04 * rh + r * 1.06 * Math.cos(t1)];
        b.face([p1, p2, tip], L.crown, BLACK, [0, cy, -0.04 * rh]);
      }
    }
  });
  // the arms: shoulder, elbow, hand (each side), as sleeves with a hand at the end
  const sy = sh - 0.03 * H;
  const P = (x: number, y: number, z: number): V3 => [x * H, sy + y * H, z * H];
  const poses: Record<Arms, { le: V3; lh: V3; re: V3; rh: V3 }> = {
    pray: { le: P(0.13, -0.17, 0.05), lh: P(0.018, -0.12, 0.15), re: P(-0.13, -0.17, 0.05), rh: P(-0.018, -0.12, 0.15) },
    open: { le: P(0.2, -0.09, 0.06), lh: P(0.31, -0.02, 0.12), re: P(-0.2, -0.09, 0.06), rh: P(-0.31, -0.02, 0.12) },
    carry: { le: P(0.14, -0.2, 0.05), lh: P(0.06, -0.22, 0.17), re: P(-0.14, -0.2, 0.05), rh: P(-0.06, -0.22, 0.17) },
    staffL: { le: P(0.17, -0.16, 0.02), lh: P(0.17, -0.18, 0.11), re: P(-0.13, -0.2, 0.04), rh: P(-0.05, -0.25, 0.13) },
    staffR: { le: P(0.13, -0.2, 0.04), lh: P(0.05, -0.25, 0.13), re: P(-0.17, -0.16, 0.02), rh: P(-0.17, -0.18, 0.11) },
  };
  const ai = L.armsIn ?? 1;
  const inward = (q: V3): V3 => [q[0] * ai, q[1], q[2]];
  const p0 = poses[L.arms];
  const pose = { le: inward(p0.le), lh: inward(p0.lh), re: inward(p0.re), rh: inward(p0.rh) };
  const sleeve = L.sleeve ?? L.over?.col ?? L.robe;
  const flare = L.flare ?? 0;
  for (const [s, e, h] of [[[0.108 * H, sy, -0.01 * H] as V3, pose.le, pose.lh], [[-0.108 * H, sy, -0.01 * H] as V3, pose.re, pose.rh]] as [V3, V3, V3][]) {
    const wrist = add(e, scale(sub(h, e), 0.8));
    b.tube([s, e], [0.046 * H, 0.04 * H], 10, sleeve, { caps: false });
    b.ellipsoid(e, [0.041 * H, 0.041 * H, 0.041 * H], sleeve, { segs: 10, rings: 6 });
    b.tube([e, wrist], [0.04 * H, (0.036 + flare) * H], 10, sleeve, { caps: true });
    b.ellipsoid(h, [0.03 * H, 0.034 * H, 0.03 * H], L.skin, { segs: 10, rings: 6 });
  }
  return { left: pose.lh, right: pose.rh, shoulderY: sh, headC, rh, top: top + (L.crown ? 0.33 * rh : 0) };
}

/** A staff from the ground through the hand (local), with a shepherd's hook if `crook`. */
function staff(b: Builder, hand: V3, height: number, r: number, col: V3, crook: boolean): void {
  const foot: V3 = [hand[0], 0, hand[2] + 0.02];
  const topP: V3 = [hand[0], height, hand[2] - 0.01];
  b.tube([foot, topP], [r, r], 8, col);
  if (crook) {
    const rr = 0.11;
    const pts: V3[] = [];
    for (let k = 0; k <= 8; k++) {
      const a = Math.PI - (k / 8) * Math.PI;
      pts.push([topP[0], topP[1] + rr * Math.sin(a), topP[2] + rr + rr * Math.cos(a)]);
    }
    pts.push([topP[0], topP[1] - 0.07, topP[2] + 2 * rr]);
    b.tube(pts, [r], 8, col);
  }
}

function sheep(b: Builder, s: number, c: Record<string, string>, grazes: boolean): void {
  const wool = lin(c["wool"]!), face = lin(c["face"]!), leg = lin(c["leg"]!);
  // short, thick legs, about a third of the body's height, the body near the ground (N16, P3):
  // everything above them 0.14 lower
  const d = 0.14;
  for (const [x, z] of [[0.08, 0.15], [-0.08, 0.15], [0.08, -0.15], [-0.08, -0.15]] as [number, number][]) b.tube([[x * s, (0.26 - d) * s, z * s], [x * s, 0, z * s]], [0.04 * s, 0.035 * s], 7, leg);
  b.ellipsoid([0, (0.37 - d) * s, 0], [0.18 * s, 0.16 * s, 0.27 * s], wool, { segs: 14, rings: 8 });
  b.ellipsoid([0, (0.46 - d) * s, -0.08 * s], [0.13 * s, 0.11 * s, 0.14 * s], wool, { segs: 12, rings: 7 });
  b.ellipsoid([0, (0.45 - d) * s, 0.1 * s], [0.13 * s, 0.11 * s, 0.13 * s], wool, { segs: 12, rings: 7 });
  b.ellipsoid([0, (0.38 - d) * s, -0.27 * s], [0.05 * s, 0.05 * s, 0.05 * s], wool, { segs: 8, rings: 5 });
  // the head, on its neck (the grazing sheep's moves)
  const neck: V3 = [0, (0.43 - d) * s, 0.22 * s];
  if (grazes) b.setPart(PART.graze, neck, [1, 0, 0]);
  b.ellipsoid([0, (0.5 - d) * s, 0.33 * s], [0.068 * s, 0.08 * s, 0.11 * s], face, { segs: 10, rings: 7 });
  b.ellipsoid([0, (0.56 - d) * s, 0.29 * s], [0.07 * s, 0.05 * s, 0.07 * s], wool, { segs: 10, rings: 6 });
  for (const sx of [1, -1]) b.ellipsoid([sx * 0.085 * s, (0.53 - d) * s, 0.29 * s], [0.05 * s, 0.022 * s, 0.03 * s], face, { segs: 8, rings: 4 });
  b.partId = PART.still;
}

function lamb(b: Builder, c: Record<string, string>): void {
  const wool = lin(c["wool"]!), face = lin(c["face"]!), hoof = lin(c["hoof"]!);
  b.ellipsoid([0, 0.12, -0.02], [0.15, 0.12, 0.23], wool, { segs: 14, rings: 8 });
  b.ellipsoid([0, 0.17, -0.08], [0.12, 0.09, 0.13], wool, { segs: 12, rings: 6 });
  for (const sx of [1, -1]) {
    b.ellipsoid([sx * 0.12, 0.045, 0.14], [0.05, 0.04, 0.09], wool, { segs: 8, rings: 5 });
    b.ellipsoid([sx * 0.08, 0.025, 0.22], [0.025, 0.022, 0.025], hoof, { segs: 6, rings: 4 });
  }
  b.ellipsoid([0, 0.25, 0.17], [0.06, 0.068, 0.085], face, { segs: 10, rings: 7 });
  b.ellipsoid([0, 0.3, 0.14], [0.06, 0.04, 0.06], wool, { segs: 10, rings: 5 });
  for (const sx of [1, -1]) b.ellipsoid([sx * 0.075, 0.28, 0.14], [0.045, 0.015, 0.025], face, { segs: 8, rings: 4 });
}

function ox(b: Builder, c: Record<string, string>, headTurn: number): void {
  const hide = lin(c["hide"]!), muzzle = lin(c["muzzle"]!), horn = lin(c["horn"]!), hoof = lin(c["hoof"]!);
  b.ellipsoid([0, 0.3, 0], [0.3, 0.29, 0.55], hide, { segs: 16, rings: 10 });
  b.ellipsoid([0, 0.44, 0.27], [0.24, 0.2, 0.24], hide, { segs: 14, rings: 8 });
  for (const sx of [1, -1]) {
    b.ellipsoid([sx * 0.24, 0.08, 0.33], [0.08, 0.07, 0.16], hide, { segs: 10, rings: 6 });
    b.ellipsoid([sx * 0.13, 0.04, 0.48], [0.045, 0.035, 0.05], hoof, { segs: 8, rings: 5 });
    b.ellipsoid([sx * 0.26, 0.1, -0.32], [0.09, 0.09, 0.16], hide, { segs: 10, rings: 6 });
  }
  // the tail laid along the ground beside the rump, inside the stable (N16)
  b.tube([[0, 0.32, -0.5], [0.08, 0.14, -0.56], [0.17, 0.04, -0.5]], [0.03, 0.025, 0.02], 6, hide);
  // the head held up over the manger's end, looking down at the Child, its muzzle well clear of
  // him (N1): the neck rising from the shoulders, the head pitched a little down
  const nb: V3 = [0, 0.48, 0.38];
  b.within(about(nb, rotY(headTurn)), () => {
    b.tube([nb, [0, 0.74, 0.46], [0, 0.98, 0.48]], [0.17, 0.15, 0.13], 12, hide, { caps: false });
    const poll: V3 = [0, 1.09, 0.47];
    b.within(about(poll, rotX(0.32)), () => {
      b.ellipsoid(add(poll, [0, -0.02, 0.1]), [0.13, 0.14, 0.17], hide, { segs: 12, rings: 8 });
      const m0 = b.pos.length / 3;
      b.ellipsoid(add(poll, [0, -0.04, 0.245]), [0.11, 0.095, 0.08], muzzle, { segs: 12, rings: 7 });
      b.mark("muzzle", m0);
      for (const sx of [1, -1]) {
        b.tube([add(poll, [sx * 0.09, 0.05, -0.02]), add(poll, [sx * 0.19, 0.1, -0.03]), add(poll, [sx * 0.25, 0.16, -0.05]), add(poll, [sx * 0.26, 0.21, -0.07])], [0.03, 0.025, 0.018, 0.013], 7, horn);
        b.ellipsoid(add(poll, [sx * 0.17, -0.0, 0.0]), [0.08, 0.035, 0.05], hide, { segs: 8, rings: 5 });
      }
    });
  });
}

function donkey(b: Builder, c: Record<string, string>, headTurn: number): void {
  const coat = lin(c["coat"]!), muzzle = lin(c["muzzle"]!), mane = lin(c["mane"]!), hoof = lin(c["hoof"]!);
  for (const [x, z] of [[0.1, 0.27], [-0.1, 0.27], [0.1, -0.27], [-0.1, -0.27]] as [number, number][]) {
    b.tube([[x, 0.55, z], [x, 0.28, z], [x, 0.05, z]], [0.045, 0.034, 0.03], 8, coat);
    b.tube([[x, 0.05, z], [x, 0, z]], [0.034, 0.036], 8, hoof);
  }
  b.ellipsoid([0, 0.63, 0], [0.2, 0.2, 0.42], coat, { segs: 16, rings: 9 });
  b.ellipsoid([0, 0.56, 0.02], [0.16, 0.1, 0.3], muzzle, { segs: 12, rings: 6, top: 90, bottom: 180 });
  b.tube([[0, 0.62, -0.4], [0, 0.52, -0.44], [0, 0.42, -0.45]], [0.03, 0.025, 0.02], 6, coat);
  b.ellipsoid([0, 0.39, -0.45], [0.03, 0.05, 0.03], mane, { segs: 6, rings: 4 });
  // the head held up over the manger, looking down at the Child, its muzzle well clear of his
  // feet (N1): the neck rising, the head pitched down; no eyes drawn (N16)
  const nb: V3 = [0, 0.7, 0.3];
  b.within(about(nb, rotY(headTurn)), () => {
    b.tube([nb, [0, 0.9, 0.34], [0, 1.05, 0.36]], [0.11, 0.09, 0.08], 12, coat, { caps: false });
    b.tube([[0, 0.8, 0.24], [0, 1.1, 0.31]], [0.025, 0.025], 6, mane);
    const poll: V3 = [0, 1.12, 0.36];
    b.within(about(poll, rotX(0.47)), () => {
      b.ellipsoid(add(poll, [0, -0.01, 0.13]), [0.09, 0.1, 0.18], coat, { segs: 12, rings: 8 });
      const m0 = b.pos.length / 3;
      b.ellipsoid(add(poll, [0, -0.02, 0.29]), [0.078, 0.078, 0.072], muzzle, { segs: 10, rings: 6 });
      b.mark("muzzle", m0);
    });
    // the ears: shorter, splayed and laid back (N16), dark at the tips; the right one flicks once a loop
    const earTip = lin(c["ear"] ?? c["mane"]!);
    for (const sx of [1, -1]) {
      const root: V3 = [sx * 0.05, 1.17, 0.33];
      if (sx < 0) b.setPart(PART.ear, root, [1, 0, 0]);
      b.within(about(root, mul(rotZ(-sx * 0.6), rotX(-0.75))), () => {
        b.ellipsoid(add(root, [0, 0.085, -0.01]), [0.03, 0.095, 0.042], coat, { segs: 8, rings: 7 });
        b.ellipsoid(add(root, [0, 0.16, -0.015]), [0.022, 0.035, 0.03], earTip, { segs: 8, rings: 5 });
      });
      b.partId = PART.still;
    }
  });
}

function camel(b: Builder, c: Record<string, string>): void {
  const coat = lin(c["coat"]!), blanket = lin(c["blanket"]!), trim = lin(c["trim"]!), hoof = lin(c["hoof"]!);
  // the legs about half as thick again as before (N16)
  const feet: [number, number][] = [[0.13, 0.38], [-0.13, 0.38], [0.13, -0.4], [-0.13, -0.4]];
  for (const [x, z] of feet) b.tube([[x, 0.92, z], [x, 0.5, z + 0.02], [x, 0.06, z]], [0.105, 0.084, 0.075], 9, coat);
  const f0 = b.pos.length / 3;
  for (const [x, z] of feet) b.ellipsoid([x, 0.035, z + 0.02], [0.085, 0.035, 0.095], hoof, { segs: 8, rings: 4 });
  b.mark("hooves", f0);
  b.ellipsoid([0, 1.06, 0], [0.27, 0.31, 0.62], coat, { segs: 16, rings: 9 });
  const h0 = b.pos.length / 3;
  b.ellipsoid([0, 1.28, -0.04], [0.22, 0.28, 0.3], coat, { segs: 14, rings: 8 });
  b.mark("hump", h0);
  // the saddle cloth (N16): draped over the flanks below the hump in soft folds, its hem a
  // straight gold edge
  const prof: [number, number][] = [];
  for (const th of [40, 55, 70, 85]) prof.push([0.27 * 1.05 * Math.sin(th * DEG), 1.06 + 0.31 * 1.04 * Math.cos(th * DEG)]);
  prof.push([0.29, 0.98], [0.296, 0.93], [0.298, 0.925], [0.302, 0.87]);
  const zs = Array.from({ length: 15 }, (_, k) => -0.4 + (0.74 * k) / 14);
  for (const sx of [1, -1]) {
    const rows = prof.map(([x, y], r) => zs.map((z) => {
      const fold = 1 + 0.04 * Math.sin(z * 26 + sx) * (r / (prof.length - 1));
      return [sx * x * fold, y, z] as V3;
    }));
    b.grid(rows, false, (r) => (r >= 6 ? trim : blanket), [0, 1.0, -0.03]);
  }
  b.tube([[0, 1.1, 0.5], [0, 1.22, 0.78], [0, 1.48, 0.95], [0, 1.72, 0.98]], [0.12, 0.1, 0.085, 0.08], 12, coat);
  b.within(about([0, 1.76, 1.0], rotX(0.25)), () => {
    const m0 = b.pos.length / 3;
    b.ellipsoid([0, 1.8, 1.08], [0.095, 0.105, 0.17], coat, { segs: 12, rings: 8 });
    b.mark("head", m0);
    b.ellipsoid([0, 1.76, 1.24], [0.07, 0.075, 0.09], coat, { segs: 10, rings: 6 });
    for (const sx of [1, -1]) b.ellipsoid([sx * 0.07, 1.9, 1.0], [0.025, 0.05, 0.025], coat, { segs: 6, rings: 4 });
  });
  b.tube([[0, 1.05, -0.6], [0, 0.85, -0.68], [0, 0.68, -0.7]], [0.03, 0.025, 0.018], 6, coat);
}

/** One of the angel's wings (local to the angel), its root at `root`, spreading toward `side` (+1 its left, -1 its right). */
function wing(b: Builder, root: V3, side: number, W: number, white: V3, gold: V3): void {
  // the leading edge rising to a high tip, the trailing edge in long feathers pointing down and out
  // the top edge arched as a bird's, from the root over to the wrist; the long feathers hanging
  // from it, their tips pointing down (N25)
  const outline: [number, number][] = [[0, 0], [0.03, 0.17], [0.1, 0.34], [0.21, 0.48], [0.34, 0.57], [0.48, 0.6], [0.61, 0.56], [0.71, 0.46], [0.76, 0.34], [0.77, 0.14], [0.71, 0.24], [0.69, 0.02], [0.62, 0.12], [0.58, -0.1], [0.52, 0.02], [0.46, -0.17], [0.4, -0.04], [0.33, -0.2], [0.27, -0.07], [0.2, -0.19], [0.14, -0.08], [0.07, -0.13]];
  const beta = 30 * DEG, gamma = 32 * DEG;
  const u: V3 = [side * Math.cos(beta), 0, -Math.sin(beta)];
  const v: V3 = [0, Math.cos(gamma), -Math.sin(gamma)];
  let n = unit(cross(u, v));
  if (n[2] < 0) n = scale(n, -1);
  const at = (U: number, V: number, k: number, off: number): V3 => add(add(root, scale(n, off)), add(scale(u, U * W * k), scale(v, V * W * k)));
  const centre: [number, number] = [0.4, 0.22];
  for (const [col, k, off] of [[gold, 1.05, -0.014], [white, 1.0, 0]] as [V3, number, number][]) {
    const c = at(centre[0], centre[1], k, off);
    const base = b.pos.length / 3;
    b.vert(c, n, col);
    for (const [U, V] of outline) b.vert(at(U, V, k, off), n, col);
    for (let i = 0; i < outline.length; i++) b.idx.push(base, base + 1 + i, base + 1 + ((i + 1) % outline.length));
  }
  // three soft feather lines on the white
  for (const [a0, a1] of [[[0.14, 0.3], [0.62, 0.48]], [[0.18, 0.14], [0.64, 0.28]], [[0.18, 0.02], [0.56, 0.1]]] as [[number, number], [number, number]][]) {
    const p0 = at(a0[0], a0[1], 1, 0.004), p1 = at(a1[0], a1[1], 1, 0.004);
    const w = scale(v, 0.012);
    b.face([sub(p0, w), sub(p1, w), add(p1, w), add(p0, w)], mix3(white, gold, 0.55), BLACK, null, n);
  }
}

/** How much of the star's light the ground sends back up (its pale sand, about a third), on faces turned sideways half that. */
const BOUNCE = 0.3;
/** The star's light falling on an upward-facing point at p (falloff as the bake's, no shadow). */
function starBounce(p: V3, S: LightsSpec["star"]): number {
  const d = Math.hypot(S.pos[0] - p[0], S.pos[1] - p[1], S.pos[2] - p[2]);
  if (d < 1e-6) return 0;
  const up = Math.max(0, (S.pos[1] - p[1]) / d);
  return up / (1 + (d / S.r0) ** 2);
}

/** The lantern's glow: its half-size, and how far out its glass and iron frame reach sideways from its middle (cm). */
const LANTERN_GLOW = 0.58;
/** The lantern's glow's half-size, and the half-width of its glass and frame (the glow's hole), as large as the stable's details. */
const lanternGlow = (L: NativityLayout) => LANTERN_GLOW * (L.stable.detail ?? 1);
const lanternGlassX = (L: NativityLayout) => L.lantern.w / 2 + 0.012 * (L.stable.detail ?? 1);

// ---------------------------------------------------------------------------------------------
// Shaders
// ---------------------------------------------------------------------------------------------

/** The arrival of ground in front of the glass (KIND.front), only in a layout that has some: from the window's bottom line up. */
const frontRise = (L: NativityLayout) =>
  L.tongue
    ? `    } else if (aRise.y > 2.5) {
      // ground in front of the glass rises from the window's bottom line (seen edge-on from every
      // view), so the window's bottom edge never cuts it
      float floorY = ${FRONT_BOTTOM.k.toFixed(4)} * max(p.z, 0.0) + ${FRONT_BOTTOM.margin.toFixed(3)};
      p.y = floorY + (p.y - floorY) * k;
`
    : "";

/**
 * The angel's round (a layout with `angelSweep` only): it is moved and turned about its middle as a
 * whole, wings and all, after its own bob and wing beat; and its starlight follows it. Its light is
 * baked where it is built, so the shader scales the baked star share by the star's light where it
 * is now over the star's light where it was baked (direct and bounced, as the bake has them; the
 * star's own shadows do not reach it).
 */
const sweepHead = (L: NativityLayout) =>
  L.angelSweep
    ? `uniform mat3 uAngelRot;
uniform vec3 uAngelMove;
uniform vec3 uAngelPivot;
float starAt(vec3 q, vec3 m) {
  vec3 d = vec3(${L.lights.star.pos.map((v) => v.toFixed(4)).join(", ")}) - q;
  float l = length(d);
  float fall = 1.0 / (1.0 + (l / ${L.lights.star.r0.toFixed(4)}) * (l / ${L.lights.star.r0.toFixed(4)}));
  vec3 u = normalize(m);
  return max(0.0, dot(u, d / l)) * fall + max(0.0, d.y / l) * fall * ${BOUNCE.toFixed(4)} * (1.0 - u.y) * 0.5;
}
`
    : "";
const sweepMove = (L: NativityLayout) =>
  L.angelSweep
    ? `  vec3 bse = aBase;
  if (part == ${PART.angel} || part == ${PART.wing}) {
    p = uAngelPivot + uAngelRot * (p - uAngelPivot) + uAngelMove;
    n = uAngelRot * n;
    bse = uAngelPivot + uAngelRot * (aBase - uAngelPivot) + uAngelMove;
  }
  vec3 litP = p, litN = n;
`
    : "";
const sweepLight = (L: NativityLayout) =>
  L.angelSweep
    ? `  if (part == ${PART.angel} || part == ${PART.wing}) {
    float was = starAt(position, normal);
    star *= was > 0.001 ? clamp(starAt(litP, litN) / was, 0.0, 3.0) : 1.0;
  }
`
    : "";

/**
 * The angel's own light on the scene below her (a layout with `light`; LightPass.angelLight): one
 * point light that goes with her, falling softly with distance as the bake's lights do, on each
 * pixel's normal (per pixel, not per vertex: the stable's boards are long faces, and a light
 * reaching only their top ends would wash down them); nothing but the stable's roof stops it (the
 * plane of its eaves, so what is under it stays in the lantern's and the Child's warm light). Each
 * vertex carries its own colour for it (aAlbedo); she does not light herself. The tone curve
 * (`shoulder`) is applied per pixel after it.
 */
const angelLightHead = (L: NativityLayout) =>
  L.light
    ? `uniform float uStarSelf;
attribute vec3 aAlbedo;
varying vec3 vAWorld;
varying vec3 vANrm;
varying vec3 vAAlb;
`
    : "";
const angelLightPass = (L: NativityLayout) =>
  L.light
    ? `  vAWorld = p;
  vANrm = n;
  vAAlb = part == ${PART.angel} || part == ${PART.wing} ? vec3(0.0) : aAlbedo * lit;
`
    : "";
const mainFrag = (L: NativityLayout) =>
  L.light
    ? /* glsl */ `
uniform vec3 uALPos;
uniform vec3 uALCol;
varying vec3 vCol;
varying float vCut;
varying vec3 vAWorld;
varying vec3 vANrm;
varying vec3 vAAlb;
float shoulder(float c) { return c < 0.8 ? c : 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.2)); }
float roofOpen(vec3 q, vec3 a) {
  float e = ${(L.stable.ground + L.stable.eave).toFixed(4)};
  if (q.y >= e || a.y <= e) return 1.0;
  vec2 h = mix(q.xz, a.xz, (e - q.y) / (a.y - q.y));
  float out_ = max(max(${(L.stable.x0 - L.stable.overhangSide).toFixed(4)} - h.x, h.x - ${(L.stable.x1 + L.stable.overhangSide).toFixed(4)}), max(${(L.stable.zBack - L.stable.overhangBack).toFixed(4)} - h.y, h.y - ${(L.stable.zFront + L.stable.overhangFront).toFixed(4)}));
  return smoothstep(-0.05, 0.15, out_);
}
void main() {
  if (vCut < 0.0) discard;
  vec3 d = uALPos - vAWorld;
  float l = max(length(d), 1e-4);
  float fall = 1.0 / (1.0 + (l / ${L.light.angelLight.r0.toFixed(4)}) * (l / ${L.light.angelLight.r0.toFixed(4)}));
  vec3 nn = vANrm / max(length(vANrm), 1e-4);
  vec3 c = vCol + vAAlb * uALCol * max(0.0, dot(nn, d / l)) * fall * roofOpen(vAWorld, uALPos);
  gl_FragColor = vec4(shoulder(c.r), shoulder(c.g), shoulder(c.b), 1.0);
  #include <colorspace_fragment>
}`
    : MAIN_FRAG;

const mainVert = (L: NativityLayout) => /* glsl */ `
${sweepHead(L)}${angelLightHead(L)}uniform float uStage[${STAGES.length}];
uniform float uPhase;
uniform float uStarAngle;
uniform float uStarScale;
uniform float uStarL;
uniform float uLanternL;
uniform float uMangerL;
uniform float uTownL;
uniform float uAngelLift;
uniform float uWing;
uniform float uGraze;
uniform float uEar;
attribute vec3 aStar;
attribute vec3 aLantern;
attribute vec3 aManger;
attribute vec3 aEmit;
attribute vec2 aEmitMode;
attribute vec4 aPart;
attribute vec3 aAxis;
attribute vec2 aRise;
attribute vec2 aRise2;
attribute vec3 aBase;
attribute vec3 aStarFree;
varying vec3 vCol;
varying float vCut;
float shoulder(float c) { return c < 0.8 ? c : 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.2)); }
vec3 turn(vec3 v, vec3 k, float a) { float c = cos(a), s = sin(a); return v * c + cross(k, v) * s + k * dot(k, v) * (1.0 - c); }
void main() {
  vec3 p = position;
  vec3 n = normal;
  int part = int(aPart.x + 0.5);
  vec3 pv = aPart.yzw;
  if (part == ${PART.star}) {
    // the star turns about its own axis (toward the viewer) and swells
    p = pv + turn(p - pv, vec3(0.0, 0.0, 1.0), uStarAngle) * uStarScale;
    n = turn(n, vec3(0.0, 0.0, 1.0), uStarAngle);
  } else if (part == ${PART.angel}) {
    p.y += uAngelLift;
  } else if (part == ${PART.wing}) {
    p = pv + turn(p - pv, aAxis, uWing);
    p.y += uAngelLift;
  } else if (part == ${PART.graze}) {
    p = pv + turn(p - pv, aAxis, uGraze);
  } else if (part == ${PART.ear}) {
    p = pv + turn(p - pv, aAxis, uEar);
  }
${sweepMove(L)}  // arriving and leaving: each group in its turn (nativityLayout.ts ARRIVAL, LEAVING); all in, nothing changes
  float k = uStage[int(aRise.x + 0.5)];
  float lit = 1.0;
  vCut = 1.0;
  if (k < 1.0) {
    if (aRise.y < 0.5) {
      // the land rises from the board, lifted a hair while it is thin so it never lies in the board's plane
      p.y = p.y * k + 0.012 * (1.0 - k);
    } else if (aRise.y < 1.5) {
      // an item keeps its proportions and comes up out of the ground (which hides what is still
      // below it), out of the dark
      vec3 b = vec3(aBase.x, aBase.y * uStage[1], aBase.z);
      p = b + (p - aBase) - vec3(0.0, (1.0 - k) * aRise2.x, 0.0);
      lit = smoothstep(0.0, 0.8, k);
      vCut = p.y - b.y + 0.002;
${frontRise(L)}    } else {
      // the star, the angel, the Child: grow from their own middle, out of the dark
      p = ${L.angelSweep ? "bse" : "aBase"} + (p - ${L.angelSweep ? "bse" : "aBase"}) * (aPart.x > 0.5 && aPart.x < 1.5 ? k : mix(0.55, 1.0, k));
      lit = aPart.x > 0.5 && aPart.x < 1.5 ? 1.0 : smoothstep(0.0, 0.8, k);
    }
    if (k <= 0.0) p = vec3(0.0, -50.0, 0.0);
  }
  // a shadow comes and goes with what casts it: before its caster is in, the star's light without it
  vec3 star = aStar;
  if (aRise2.y > -0.5) star += (aStarFree - aStar) * (1.0 - uStage[int(aRise2.y + 0.5)]);
${sweepLight(L)}  vec3 c = (color + star * uStarL + aLantern * uLanternL + aManger * uMangerL) * lit;
  int mode = int(aEmitMode.x + 0.5);
  if (mode == ${EMIT.steady}) c += aEmit * lit;
  else if (mode == ${EMIT.lantern}) c += aEmit * uLanternL;
  else if (mode == ${EMIT.manger}) c += aEmit * uMangerL * lit;
  else if (mode == ${EMIT.window}) c += aEmit * uTownL * (1.0 - ${MOTION.windowK.toFixed(3)} * (0.5 + 0.5 * sin(6.2831853 * (${MOTION.windowTwinkles.toFixed(1)} * uPhase + aEmitMode.y))));
  else {
    // the star's faces: brighter where they face the upper front, so its facets and its thickness
    // show (the darkest about 0.4 of the brightest) and change as it turns
    float f = max(0.0, dot(normalize(n), normalize(vec3(0.45, 0.6, 0.66))));
    c += aEmit * ${L.light ? `uStarSelf * (${L.light.starFaceFloor.toFixed(3)} + ${(1 - L.light.starFaceFloor).toFixed(3)} * f * f)` : "uStarL * (0.4 + 0.6 * f * f)"};
  }
${angelLightPass(L)}  vCol = ${L.light ? "c" : "vec3(shoulder(c.r), shoulder(c.g), shoulder(c.b))"};
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const MAIN_FRAG = /* glsl */ `
varying vec3 vCol;
varying float vCut;
void main() {
  if (vCut < 0.0) discard;
  gl_FragColor = vec4(vCol, 1.0);
  #include <colorspace_fragment>
}`;

/** The angel's glow goes with her: her bob, then her round (a layout with `light`). */
const glowAngelHead = (L: NativityLayout) =>
  L.light
    ? `uniform float uStarSelf;
uniform float uAngelGlow;
uniform float uAngelLift;
uniform mat3 uAngelRot;
uniform vec3 uAngelMove;
uniform vec3 uAngelPivot;
`
    : "";
const glowAngelMove = (L: NativityLayout) =>
  L.light
    ? `  vec3 pos = position;
  if (mode == ${EMIT.angel}) {
    // her halo, just behind her (her own body hides its middle), so only her outline glows
    k = uAngelGlow;
    push = -aMode.y;
    pos.y += uAngelLift;
    pos = uAngelPivot + uAngelRot * (pos - uAngelPivot) + uAngelMove;
  }
`
    : "";

const glowVert = (L: NativityLayout) => /* glsl */ `
${glowAngelHead(L)}uniform float uPhase;
uniform float uStarL;
uniform float uStarScale;
uniform float uStarIn;
uniform float uLanternL;
uniform float uMangerL;
uniform float uTownL;
attribute vec2 aCorner;
attribute float aSize;
attribute vec3 aColor;
attribute vec2 aMode;
varying vec2 vCorner;
varying vec3 vColor;
varying float vHole;
void main() {
  int mode = int(aMode.x + 0.5);
  vHole = mode == ${EMIT.lantern} ? 1.0 : 0.0;
  float k = 1.0;
  float size = aSize;
  // how far the glow is moved along the line from the eye to its source (toward the eye, +), so it
  // stays centred on its source from every view (N6)
  float push = aSize * 0.38;
  if (mode == ${EMIT.lantern}) k = uLanternL;
  else if (mode == ${EMIT.manger}) k = uMangerL;
  else if (mode == ${EMIT.window}) k = uTownL * (1.0 - ${MOTION.windowK.toFixed(3)} * (0.5 + 0.5 * sin(6.2831853 * (${MOTION.windowTwinkles.toFixed(1)} * uPhase + aMode.y))));
  else if (mode == ${EMIT.star}) {
    // the star's glow grows with the star, and lies just behind it: the star's own faces hide its
    // middle, so it begins right at the star's edge and only falls with distance (no dark ring),
    // and nothing is added over the faces (P1)
    k = ${L.light ? "uStarSelf" : "uStarL"};
    size *= uStarScale * uStarIn;
    push = -(${L.star.depth.toFixed(3)} * uStarScale * uStarIn + 0.03);
  }
${glowAngelMove(L)}  vec4 mv = modelViewMatrix * vec4(${L.light ? "pos" : "position"}, 1.0);
  // a glow is drawn a little nearer the eye, so the light it surrounds does not cut it (the star's
  // behind it, above): along the line from the eye to its source, so it stays centred on it from
  // every view
  mv.xyz -= normalize(mv.xyz) * push;
  mv.xy += aCorner * size;
  gl_Position = projectionMatrix * mv;
  vCorner = aCorner;
  vColor = aColor * k;
}`;

const glowFrag = (L: NativityLayout) => /* glsl */ `
varying vec2 vCorner;
varying vec3 vColor;
varying float vHole;
void main() {
  float r = length(vCorner);
  // a narrow Gaussian well inside its quad: its tail is soft to the eye too (a curve that reaches 0
  // only at the edge looks like a disc with a rim once the screen's gamma is applied), and nothing
  // at all at the quad's edge
  float a = exp(-r * r * 9.0) * (1.0 - smoothstep(0.85, 1.0, r));
  // the lantern's glow begins right at its glass and frame, not over them, so the amber glass keeps
  // its own light (the glow is added after the screen's gamma); no gap between them (P1)
  if (vHole > 0.5 && abs(vCorner.x) < ${(lanternGlassX(L) / lanternGlow(L)).toFixed(4)} && abs(vCorner.y) < ${(L.lantern.h / 2 / lanternGlow(L)).toFixed(4)}) a = 0.0;
  gl_FragColor = vec4(vColor * a, 0.0);
  #include <colorspace_fragment>
}`;

// ---------------------------------------------------------------------------------------------
// The scene
// ---------------------------------------------------------------------------------------------

export interface NativityItem {
  id: string;
  name: string;
  /** Where it stands (feet, or base), world cm. */
  place: V3;
  /** Its height above that place, cm (rest pose): a figure's to the top of its head (a crown included). */
  height: number;
  /** How high anything of it reaches above that place (a staff, a crook, wings, ears), cm. */
  reach: number;
  /** A figure's: the height of the ground under its place (the hill, the stable's floor, the hay, the roof below the angel), cm. */
  ground?: number;
  /** A figure's: what it holds or bears. */
  carries?: string;
  bounds: { min: V3; max: V3 };
  /**
   * A figure's outline in eight bands of height (rest pose): each band's own box, so checks of what
   * hides what can follow a bell-shaped robe instead of one box round the whole figure.
   */
  bands?: { min: V3; max: V3 }[];
  /** Named parts (the animals' muzzles, the camel's head and hump): their vertex ranges in the solid mesh. */
  marks?: Record<string, [number, number]>;
  /** A figure's: its vertices in the solid mesh (first, one past the last). */
  verts?: [number, number];
  colors: Record<string, string>;
}

export interface NativityDescription {
  loopS: number;
  arriveS: number;
  leaveS: number;
  meshes: number;
  triangles: { solid: number; glows: number; total: number };
  vertices: number;
  pointLights: number;
  occluders: number;
  bakeMs: number;
  shown: boolean;
  items: NativityItem[];
}

interface Glow { c: V3; size: number; color: V3; mode: number; offset: number }
/** Whose light a point light on the shelf is. */
type ShelfLightOf = "star" | "lantern" | "angel" | "manger" | "town";

const round3 = (v: V3): V3 => [Math.round(v[0] * 100) / 100, Math.round(v[1] * 100) / 100, Math.round(v[2] * 100) / 100];

export class NativityScene {
  readonly group = new Group();
  private readonly owned: { dispose(): void }[] = [];
  private readonly info: NativityDescription;
  private readonly u = {
    uStage: { value: new Array<number>(STAGES.length).fill(1) },
    uPhase: { value: 0 },
    uStarAngle: { value: 0 },
    uStarScale: { value: 1 },
    uStarL: { value: 1 },
    uLanternL: { value: 1 },
    uMangerL: { value: 1 },
    uTownL: { value: 1 },
    uAngelLift: { value: 0 },
    uWing: { value: 0 },
    uGraze: { value: 0 },
    uEar: { value: 0 },
    uAngelRot: { value: new Matrix3() },
    uAngelMove: { value: new Vector3() },
    uAngelPivot: { value: new Vector3() },
    uStarIn: { value: 1 },
    uStarSelf: { value: 1 },
    uAngelGlow: { value: 0 },
    uALPos: { value: new Vector3() },
    uALCol: { value: new Vector3() },
  };
  private readonly shelfLights: { light: PointLight; full: number; which: ShelfLightOf }[] = [];
  /** Where the angel's light is in her, as built (a layout with `light`), and the angel's shelf light. */
  private angelLightAt: V3 | null = null;
  private angelShelf: PointLight | null = null;
  private shownSetting = true;
  /** Where everything stands (nativityLayout.ts: TODAY, or FULL_DEPTH with `nativityDepth=full`). */
  private readonly L: NativityLayout;

  private constructor(readonly config: NativityConfig) {
    this.group.name = "nativity";
    const t0 = performance.now();
    const L = (this.L = layoutFor(config.depth));
    const S0 = L.stable;
    const hill = makeHill(L);
    const b = new Builder();
    const glows: Glow[] = [];
    const ground = (x: number, z: number) => hill.height(x, z);

    // ---- level ground: the stable and the houses have their own patches; the side groups stand on
    // the shared levels (nativityLayout.ts LEVELS), so no two patches overlap (N2) ----
    hill.cut({ x: (S0.x0 + S0.x1) / 2, z: (S0.zFront + S0.zBack) / 2 - 0.05, w: S0.x1 - S0.x0 + 0.5, d: S0.zFront - S0.zBack + 0.45 }, S0.ground + 0.03);
    for (const h of L.bethlehem) hill.cut({ x: h.x, z: h.z, w: h.w + 0.3, d: h.d + 0.3 });

    this.buildGround(b, hill);
    if (L.tongue) this.buildTongue(b, L.tongue);
    this.buildStable(b, glows);
    for (const f of L.figures) this.buildFigure(b, f, f.level ? levelOf(f.level, L.levels).y : f.y ?? ground(f.x, f.z), glows);
    this.buildStar(b, glows);
    this.buildTown(b, hill, glows);

    // ---- bake the light: one share per light, so each can breathe on its own clock ----
    const occ = b.occluders;
    const LIGHTS = L.lights;
    const fill: LightEnv = { sky: LIGHTS.sky, ground: LIGHTS.ground, lights: [], occluders: occ };
    const S = LIGHTS.star;
    const starLights: PointLightSpec[] = [];
    for (let i = 0; i < S.samples; i++) {
      const r = i === 0 ? 0 : S.soft * Math.sqrt(i / (S.samples - 1));
      const a = i * 2.39996323;
      starLights.push({ kind: "point", pos: [S.pos[0] + r * Math.cos(a), S.pos[1] + r * Math.sin(a), S.pos[2]], color: scale(S.color, 1 / S.samples), r0: S.r0, range: S.range, shadow: true, item: -10 });
    }
    const none: V3 = [0, 0, 0];
    const starEnv: LightEnv = { sky: none, ground: none, lights: starLights, occluders: occ };
    const lanternId = [...b.infos.entries()].find(([, v]) => v.id === "lantern")?.[0] ?? -11;
    const hillId = [...b.infos.entries()].find(([, v]) => v.id === "hill")?.[0] ?? -13;
    const behind = L.figures.filter((f) => f.backdrop);
    const childId = [...b.infos.entries()].find(([, v]) => v.id === "child")?.[0] ?? -12;
    const lanternEnv: LightEnv = { sky: none, ground: none, lights: [{ kind: "point", pos: LIGHTS.lantern.pos, color: LIGHTS.lantern.color, r0: LIGHTS.lantern.r0, range: LIGHTS.lantern.range, shadow: true, item: lanternId }], occluders: occ };
    const mangerEnv: LightEnv = { sky: none, ground: none, lights: [{ kind: "point", pos: LIGHTS.manger.pos, color: LIGHTS.manger.color, r0: LIGHTS.manger.r0, range: LIGHTS.manger.range, shadow: true, item: childId }], occluders: occ };
    // a shadow belongs to its caster's arrival (N8): the star's light also without the shadows of
    // anything that arrives after the land, and for each shadowed point the group that casts it
    const stageOfOcc = (o: Occluder): StageName => b.itemStage.get(o.item) ?? "hill";
    const landOcc = occ.filter((o) => stageOfOcc(o) === "hill");
    const casters = new Map<StageName, Occluder[]>();
    for (const o of occ) {
      const st = stageOfOcc(o);
      if (st === "hill") continue;
      if (!casters.has(st)) casters.set(st, [...landOcc]);
      casters.get(st)!.push(o);
    }
    const starFreeEnv: LightEnv = { ...starEnv, occluders: landOcc };
    const cache = new Map<LightSpec, V3[]>();
    const count = b.pos.length / 3;
    const base = new Float32Array(count * 3), star = new Float32Array(count * 3), starFree = new Float32Array(count * 3), lantern = new Float32Array(count * 3), manger = new Float32Array(count * 3);
    const shadowStage = new Float32Array(count).fill(-1);
    const sum3 = (v: V3) => v[0] + v[1] + v[2];
    for (let i = 0; i < count; i++) {
      const a: V3 = [b.alb[i * 3]!, b.alb[i * 3 + 1]!, b.alb[i * 3 + 2]!];
      if (a[0] + a[1] + a[2] <= 0) continue;
      const p: V3 = [b.pos[i * 3]!, b.pos[i * 3 + 1]!, b.pos[i * 3 + 2]!];
      const n: V3 = [b.nrm[i * 3]!, b.nrm[i * 3 + 1]!, b.nrm[i * 3 + 2]!];
      const id = b.item[i]!;
      const k = b.ao[i] ? contactOcclusion(p, occ) : 1;
      const share = (env: LightEnv, out: Float32Array): V3 => {
        const irr = irradianceAt(p, n, id, env, cache);
        out[i * 3] = a[0] * irr[0] * k;
        out[i * 3 + 1] = a[1] * irr[1] * k;
        out[i * 3 + 2] = a[2] * irr[2] * k;
        return irr;
      };
      share(fill, base);
      const sAll = share(starEnv, star);
      const sFree = share(starFreeEnv, starFree);
      if (sum3(sFree) - sum3(sAll) > 1e-5) {
        let best = 0;
        for (const [st, list] of casters) {
          const drop = sum3(sFree) - sum3(irradianceAt(p, n, id, { ...starEnv, occluders: list }, cache));
          if (drop > best) {
            best = drop;
            shadowStage[i] = stageIndex(st);
          }
        }
      }
      // the hill a shade darker and cooler right behind a figure that would sink into it
      // (FigureSpec.backdrop): in the star's light, as a shadow is, so it comes and goes with the figure
      if (id === hillId && behind.length) {
        let w = 0, st = -1;
        for (const f of behind) {
          const fy = f.level ? levelOf(f.level, L.levels).y : f.y ?? 0;
          if (p[2] > f.z - 0.12 || p[1] < fy) continue;
          const wf = 1 - smoothstep(0.55, 1, Math.hypot((p[0] - f.x) / 0.75, (p[2] - (f.z - 0.95)) / 0.9));
          if (wf > w) [w, st] = [wf, stageIndex(f.stage)];
        }
        if (w > 0) {
          star[i * 3]! *= 1 - 0.45 * w;
          star[i * 3 + 1]! *= 1 - 0.4 * w;
          star[i * 3 + 2]! *= 1 - 0.22 * w;
          shadowStage[i] = st;
        }
      }
      share(lanternEnv, lantern);
      share(mangerEnv, manger);
      // the star's light bounced off the ground below: faces and anything turned down are not black (N11)
      const inf = b.infos.get(id);
      const bounce = inf?.ground !== undefined ? starBounce(p, S) * BOUNCE * (inf.lift ?? 1) * (1 - n[1]) / 2 : 0;
      for (let c = 0; c < 3; c++) {
        const add = a[c]! * S.color[c]! * bounce * k;
        star[i * 3 + c]! += add;
        starFree[i * 3 + c]! += add;
      }
      // the night haze far back: Bethlehem sits behind the lit hill face, darker and bluer; its
      // houses and palms whole, whatever their depth (N15)
      const grp = b.infos.get(id)?.group;
      const HAZE = L.haze;
      const hz = grp === "bethlehem" || grp === "palms" ? 1 : smoothstep(HAZE.z0, HAZE.z1, p[2]);
      if (hz > 0) for (let c = 0; c < 3; c++) {
        star[i * 3 + c]! *= 1 - HAZE.starCut * hz;
        starFree[i * 3 + c]! *= 1 - HAZE.starCut * hz;
        base[i * 3 + c]! += HAZE.blue[c]! * hz * (a[0] + a[1] + a[2]) / 1.2;
      }
      if (id === childId) for (let c = 0; c < 3; c++) manger[i * 3 + c]! *= 0.2;
    }
    // how far each item sinks below the ground before it arrives: its own height, the stable's
    // parts all together (so the stable comes up whole), the land with the land
    const rise2 = new Float32Array(count * 2);
    for (let i = 0; i < count; i++) {
      const id = b.item[i]!;
      const bb = b.bounds.get(id);
      const st = b.itemStage.get(id);
      const drop = st === "stable" ? S0.ridge + S0.thatch + 0.15 : bb ? bb.max[1] - b.base[i * 3 + 1]! + 0.12 : 0;
      rise2[i * 2] = drop;
      rise2[i * 2 + 1] = shadowStage[i]!;
    }

    // ---- the solid mesh ----
    {
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(b.pos), 3));
      g.setAttribute("normal", new BufferAttribute(new Float32Array(b.nrm), 3));
      g.setAttribute("color", new BufferAttribute(base, 3));
      g.setAttribute("aStar", new BufferAttribute(star, 3));
      g.setAttribute("aLantern", new BufferAttribute(lantern, 3));
      g.setAttribute("aManger", new BufferAttribute(manger, 3));
      g.setAttribute("aEmit", new BufferAttribute(new Float32Array(b.emi), 3));
      g.setAttribute("aEmitMode", new BufferAttribute(new Float32Array(b.emode), 2));
      g.setAttribute("aPart", new BufferAttribute(new Float32Array(b.part), 4));
      g.setAttribute("aAxis", new BufferAttribute(new Float32Array(b.axis), 3));
      g.setAttribute("aRise", new BufferAttribute(new Float32Array(b.rise), 2));
      g.setAttribute("aRise2", new BufferAttribute(rise2, 2));
      g.setAttribute("aBase", new BufferAttribute(new Float32Array(b.base), 3));
      g.setAttribute("aStarFree", new BufferAttribute(starFree, 3));
      // each vertex's own colour (with its contact shadow) for the angel's light, which moves (LightPass.angelLight)
      if (L.light) {
        const albedo = new Float32Array(count * 3);
        for (let i = 0; i < count; i++) {
          const kk = b.ao[i] ? contactOcclusion([b.pos[i * 3]!, b.pos[i * 3 + 1]!, b.pos[i * 3 + 2]!], occ) : 1;
          for (let c = 0; c < 3; c++) albedo[i * 3 + c] = b.alb[i * 3 + c]! * kk;
        }
        g.setAttribute("aAlbedo", new BufferAttribute(albedo, 3));
      }
      g.setIndex(b.idx);
      const mat = new ShaderMaterial({
        vertexShader: mainVert(L),
        fragmentShader: mainFrag(L),
        uniforms: this.u,
        vertexColors: true,
        side: DoubleSide,
        toneMapped: false,
        // no polygon offset (N4): it pulled edge-on faces in front of nearer ones (dashes on the roof
        // and robes); the thin rising land is lifted a hair in the shader instead
      });
      const mesh = new Mesh(g, mat);
      mesh.name = "nativity-solid";
      this.group.add(mesh);
      this.owned.push(g, mat);
    }

    // ---- the glows ----
    {
      const n = glows.length;
      const pos = new Float32Array(n * 12), corner = new Float32Array(n * 8), size = new Float32Array(n * 4), color = new Float32Array(n * 12), mode = new Float32Array(n * 8);
      const idx: number[] = [];
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
      glows.forEach((gl, i) => {
        for (let c = 0; c < 4; c++) {
          const vi = i * 4 + c;
          pos.set(gl.c, vi * 3);
          corner.set(corners[c]!, vi * 2);
          size[vi] = gl.size;
          color.set(gl.color, vi * 3);
          mode.set([gl.mode, gl.offset], vi * 2);
        }
        idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      });
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(pos, 3));
      g.setAttribute("aCorner", new BufferAttribute(corner, 2));
      g.setAttribute("aSize", new BufferAttribute(size, 1));
      g.setAttribute("aColor", new BufferAttribute(color, 3));
      g.setAttribute("aMode", new BufferAttribute(mode, 2));
      g.setIndex(idx);
      const mat = new ShaderMaterial({
        vertexShader: glowVert(L),
        fragmentShader: glowFrag(L),
        uniforms: {
          uPhase: this.u.uPhase, uStarL: this.u.uStarL, uStarScale: this.u.uStarScale, uStarIn: this.u.uStarIn, uLanternL: this.u.uLanternL, uMangerL: this.u.uMangerL, uTownL: this.u.uTownL,
          ...(L.light ? { uStarSelf: this.u.uStarSelf, uAngelGlow: this.u.uAngelGlow, uAngelLift: this.u.uAngelLift, uAngelRot: this.u.uAngelRot, uAngelMove: this.u.uAngelMove, uAngelPivot: this.u.uAngelPivot } : {}),
        },
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneFactor,
        toneMapped: false,
      });
      const mesh = new Mesh(g, mat);
      mesh.name = "nativity-glows";
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.owned.push(g, mat);
    }

    // ---- the star's and the lantern's own light on the (unchanged) shelf; with the light pass,
    // every source's (LightPass.shelf: the star's, the angel's, the lantern's, the Child's and the
    // town's windows'), the angel's going with her ----
    const LP = L.light;
    const starLight = new PointLight(new Color(1.0, 0.94, 0.8), LP ? LP.shelf.star : LIGHTS.shelfStar, LP ? LP.shelf.starReach : 0, 2);
    starLight.position.set(...LIGHTS.star.pos);
    const lanternLight = new PointLight(new Color(1.0, 0.66, 0.34), LP ? LP.shelf.lantern : 1.6, 8, 2);
    lanternLight.position.set(...LIGHTS.lantern.pos);
    const shelf: [PointLight, ShelfLightOf][] = [[starLight, "star"], [lanternLight, "lantern"]];
    if (LP) {
      // her light's colour at full strength 1 (its strength on the shelf is LP.shelf.angel)
      const top = Math.max(...LP.angelLight.color);
      const angelLight = new PointLight(top > 0 ? new Color(...LP.angelLight.color).multiplyScalar(1 / top) : new Color(1, 1, 1), LP.shelf.angel, 0, 2);
      this.angelShelf = angelLight;
      const mangerLight = new PointLight(new Color(1.0, 0.76, 0.46), LP.shelf.manger, 6, 2);
      mangerLight.position.set(...LIGHTS.manger.pos);
      const townLight = new PointLight(new Color(1.0, 0.62, 0.27), LP.shelf.town, LP.shelf.townReach, 2);
      townLight.position.set(...LP.shelf.townPos);
      shelf.push([angelLight, "angel"], [mangerLight, "manger"], [townLight, "town"]);
    }
    for (const [light, which] of shelf) {
      this.group.add(light);
      this.shelfLights.push({ light, full: light.intensity, which });
    }

    // the angel's round turns it about its middle (a layout with `angelSweep`)
    const angel = L.figures.find((x) => x.kind === "angel");
    if (L.angelSweep && angel) this.u.uAngelPivot.value.set(angel.x, (angel.y ?? 0) + 0.5 * angel.height, angel.z);
    if (L.light && angel) this.angelLightAt = [angel.x, (angel.y ?? 0) + L.light.angelLight.at * angel.height, angel.z];
    this.group.traverse((o) => {
      o.frustumCulled = false;
    });
    this.shownSetting = config.shown;
    this.group.visible = config.shown;
    this.update(0);
    const items: NativityItem[] = [];
    // the figures' vertices (and the ground's, for the checks of what stands on it)
    const figureIds = new Set([...L.figures.map((f) => f.id), "hill", "tongue"]);
    const byItem = new Map<number, number[]>();
    for (let i = 0; i < count; i++) {
      const id = b.item[i]!;
      if (!figureIds.has(b.infos.get(id)?.id ?? "")) continue;
      let list = byItem.get(id);
      if (!list) byItem.set(id, (list = []));
      list.push(i);
    }
    for (const [id, inf] of b.infos) {
      const bb = b.bounds.get(id);
      if (!bb) continue;
      const r2 = (v: number) => Math.round(v * 100) / 100;
      let bands: { min: V3; max: V3 }[] | undefined;
      const list = byItem.get(id);
      if (list) {
        const n = 8, h = (bb.max[1] - bb.min[1]) / n || 1;
        const acc = Array.from({ length: n }, () => ({ min: [Infinity, Infinity, Infinity] as V3, max: [-Infinity, -Infinity, -Infinity] as V3 }));
        for (const i of list) {
          const q: V3 = [b.pos[i * 3]!, b.pos[i * 3 + 1]!, b.pos[i * 3 + 2]!];
          const band = acc[Math.min(n - 1, Math.floor((q[1] - bb.min[1]) / h))]!;
          for (let k = 0; k < 3; k++) {
            band.min[k] = Math.min(band.min[k]!, q[k]!);
            band.max[k] = Math.max(band.max[k]!, q[k]!);
          }
        }
        bands = acc.filter((x) => x.min[0] <= x.max[0]).map((x) => ({ min: round3(x.min), max: round3(x.max) }));
      }
      items.push({ id: inf.id, name: inf.name, place: round3(inf.place), height: r2((inf.top ?? bb.max[1]) - inf.place[1]), reach: r2(bb.max[1] - inf.place[1]), bounds: { min: round3(bb.min), max: round3(bb.max) }, ...(bands ? { bands } : {}), ...(b.marks.has(id) ? { marks: { ...b.marks.get(id)! } } : {}), ...(list ? { verts: [list[0]!, list[list.length - 1]! + 1] as [number, number] } : {}), ...(inf.ground !== undefined ? { ground: r2(inf.ground), carries: inf.carries ?? "nothing" } : {}), colors: inf.colors });
    }
    const solid = b.idx.length / 3;
    this.info = {
      loopS: config.loopS,
      arriveS: config.arriveS,
      leaveS: config.leaveS,
      meshes: 2,
      triangles: { solid, glows: glows.length * 2, total: solid + glows.length * 2 },
      vertices: count,
      pointLights: this.shelfLights.length,
      occluders: occ.length,
      bakeMs: Math.round(performance.now() - t0),
      shown: config.shown,
      items,
    };
  }

  static create(config: NativityConfig): NativityScene {
    return new NativityScene(config);
  }

  // ---------------------------------------------------------------------------------------------
  // Building
  // ---------------------------------------------------------------------------------------------

  /** The sandy, rocky hillside, wall to wall, from just behind the glass to the back wall, with a rounded front lip; its rocks, shrubs and olive trees. */
  private buildGround(b: Builder, hill: Hill): void {
    const L = this.L;
    b.begin({ id: "hill", name: "the hillside", place: [0, 0, hill.zFront], colors: SAND }, "hill", KIND.ground, [0, 0, 0]);
    b.aoFlag = 1;
    const W = HALF_W - 0.004;
    const nx = 64, nz = 116;
    const e = 0.02;
    const zs: number[] = [hill.zFront + 0.1, hill.zFront + 0.05];
    for (let k = 0; k <= nz; k++) zs.push(hill.zFront + (BACK_Z + 0.004 - hill.zFront) * Math.pow(k / nz, 1.1));
    const tone = L.hill.pathTone ?? { shade: 0.84, mix: 0.05 };
    // a path drawn as a band along the ground (pathTone.band): its line sampled every 0.04 cm on the ground
    let track: number[] | null = null;
    if (tone.band !== undefined) {
      track = [];
      for (let i = 1; i < L.path.length; i++) {
        const [ax, az] = L.path[i - 1]!, [bx, bz] = L.path[i]!;
        const n = Math.max(1, Math.ceil(Math.hypot(bx! - ax!, bz! - az!) / 0.04));
        for (let k = 0; k <= n; k++) {
          const x = ax! + ((bx! - ax!) * k) / n, z = az! + ((bz! - az!) * k) / n;
          track.push(x, hill.height(x, z), z);
        }
      }
    }
    const sand = lin(SAND.base), rock = lin(SAND.rock), path = mix3(scale(sand, tone.shade), lin(SAND.path), tone.mix);
    const [rock0, rock1] = L.hill.rock ?? [0.9, 2.2];
    const rnd = seededRandom(0x4e7a71);
    const grid: number[][] = [];
    zs.forEach((z, r) => {
      const row: number[] = [];
      for (let i = 0; i <= nx; i++) {
        const x = -W + (2 * W * i) / nx;
        const lip = r === 0 ? 0 : r === 1 ? 0.7 : 1;
        const y = r < 2 ? Math.max(0.004, hill.height(x, hill.zFront) * lip) : hill.height(x, z);
        const dydx = (hill.height(x + e, z) - hill.height(x - e, z)) / (2 * e), dydz = (hill.height(x, z + e) - hill.height(x, z - e)) / (2 * e);
        const n: V3 = r < 2 ? unit([0, 0.4, 1]) : unit([-dydx, 1, -dydz]);
        // sand, darker and rockier where the face is steep; the path lighter; darker at the walls
        // (also over a wider step, so a ledge's riser and its broken edge take the rock's tone: P3)
        const E = 0.09;
        const wide = Math.hypot(hill.height(x + E, z) - hill.height(x - E, z), hill.height(x, z + E) - hill.height(x, z - E)) / (2 * E);
        const steep = smoothstep(rock0, rock1, Math.max(Math.hypot(dydx, dydz), r >= 2 ? wide : 0));
        let a = mix3(sand, rock, Math.min(1, steep * 0.8 + 0.25 * (0.5 + 0.5 * Math.sin(2.3 * x - 1.7 * z) * Math.sin(1.3 * x + 2.9 * z))));
        if (track) {
          // the path as a worn track on the ground's surface: by the distance to it along the
          // ground, so it shows as a band on a steep face too
          const y = hill.height(x, z);
          let d2 = Infinity;
          for (let k = 0; k < track.length; k += 3) d2 = Math.min(d2, (track[k]! - x) ** 2 + (track[k + 1]! - y) ** 2 + (track[k + 2]! - z) ** 2);
          a = mix3(a, path, 1 - smoothstep(tone.band! * 0.55, tone.band! * 1.05, Math.sqrt(d2)));
        } else {
          const pn = pathNearest(x, z, L.path);
          const onPath = 1 - smoothstep(PATH_HALF_WIDTH * 0.55, PATH_HALF_WIDTH * 1.05, pn.d);
          a = mix3(a, path, onPath);
          // the uphill edge of the track, where it is cut into the slope, a little darker
          if (onPath > 0 && pn.d > PATH_HALF_WIDTH * 0.35 && r >= 2) {
            const P0 = L.path[pn.i - 1]!, P1 = L.path[pn.i]!;
            const px = P0[0] + (P1[0] - P0[0]) * pn.t, pz = P0[1] + (P1[1] - P0[1]) * pn.t;
            if (hill.height(x, z) > hill.height(px, pz) + 0.015) a = scale(a, 1 - 0.28 * smoothstep(PATH_HALF_WIDTH * 0.35, PATH_HALF_WIDTH * 0.8, pn.d));
          }
        }
        // the level steps the figures stand on (not the stable's floor or the houses'), packed and lighter
        let onStep = 0;
        for (const t of hill.terraces) {
          if (t.w > 2.5 || t.z < -5.3) continue;
          const dx = Math.max(Math.abs(x - t.x) - t.w / 2, 0), dz = Math.max(Math.abs(z - t.z) - t.d / 2, 0);
          onStep = Math.max(onStep, 1 - smoothstep(0, 0.14, Math.hypot(dx, dz)));
        }
        a = mix3(a, lin(SAND.step), onStep * 0.6);
        const k = (0.9 + 0.1 * rnd()) * (1 - 0.18 * Math.exp(-(HALF_W - Math.abs(x)) / 0.35)) * (1 - 0.18 * Math.exp(-(z - BACK_Z) / 0.4));
        row.push(b.vert([x, y, z], n, scale(a, k)));
      }
      grid.push(row);
    });
    for (let r = 1; r < grid.length; r++) {
      const a = grid[r - 1]!, c = grid[r]!;
      for (let i = 0; i < nx; i++) b.idx.push(a[i]!, a[i + 1]!, c[i + 1]!, a[i]!, c[i + 1]!, c[i]!);
    }
    b.aoFlag = 0;
    // rocks, sunk a third into the ground, and a few dark shrubs
    const jr = seededRandom(0x70c4);
    for (const rk of L.rocks) {
      const y = hill.raw(rk.x, rk.z);
      b.begin({ id: "rock", name: "rocks", place: [rk.x, y, rk.z], colors: { rock: rk.color }, group: "rocks" }, "hill", KIND.item, [rk.x, y, rk.z]);
      b.ellipsoid([rk.x, y + rk.r * rk.squash * 0.2, rk.z], [rk.r, rk.r * rk.squash, rk.r * 0.85], lin(rk.color), { segs: 10, rings: 6, jitter: () => 0.16 * (jr() - 0.5) });
      b.occ([rk.x - rk.r * 0.8, y, rk.z - rk.r * 0.7], [rk.x + rk.r * 0.8, y + rk.r * rk.squash * 1.2, rk.z + rk.r * 0.7]);
    }
    for (const s of L.shrubs) {
      const y = hill.raw(s.x, s.z);
      b.begin({ id: "shrub", name: "shrubs", place: [s.x, y, s.z], colors: { leaves: "#3d4a2c" }, group: "shrubs" }, "hill", KIND.item, [s.x, y, s.z]);
      const g = lin("#3d4a2c");
      b.ellipsoid([s.x, y + s.r * 0.55, s.z], [s.r, s.r * 0.7, s.r * 0.85], g, { segs: 9, rings: 5 });
      b.ellipsoid([s.x + s.r * 0.55, y + s.r * 0.4, s.z + 0.05], [s.r * 0.6, s.r * 0.5, s.r * 0.6], lin("#45532f"), { segs: 8, rings: 5 });
      b.ellipsoid([s.x - s.r * 0.5, y + s.r * 0.35, s.z - 0.03], [s.r * 0.55, s.r * 0.45, s.r * 0.55], lin("#36432a"), { segs: 8, rings: 5 });
      b.occ([s.x - s.r, y, s.z - s.r * 0.7], [s.x + s.r, y + s.r * 1.2, s.z + s.r * 0.7]);
    }
    // olive trees: a crooked trunk and a round grey-green crown
    for (const ol of L.olives) {
      const y = hill.raw(ol.x, ol.z) - 0.04;
      b.begin({ id: "olive", name: "olive trees", place: [ol.x, y, ol.z], colors: { trunk: "#4d3b2b", leaves: "#56603f" }, group: "olives" }, "hill", KIND.item, [ol.x, y, ol.z]);
      const top: V3 = [ol.x + 0.06, y + ol.h * 0.6, ol.z];
      b.tube([[ol.x, y, ol.z], [ol.x - 0.05, y + ol.h * 0.3, ol.z + 0.02], top], [0.07, 0.055, 0.045], 7, lin("#4d3b2b"));
      const leaf = lin("#56603f");
      b.ellipsoid(add(top, [0, ol.r * 0.55, 0]), [ol.r, ol.r * 0.62, ol.r * 0.8], leaf, { segs: 12, rings: 7 });
      b.ellipsoid(add(top, [ol.r * 0.55, ol.r * 0.35, 0.05]), [ol.r * 0.55, ol.r * 0.45, ol.r * 0.55], lin("#5e6844"), { segs: 10, rings: 6 });
      b.ellipsoid(add(top, [-ol.r * 0.5, ol.r * 0.4, -0.04]), [ol.r * 0.55, ol.r * 0.45, ol.r * 0.55], lin("#4c5638"), { segs: 10, rings: 6 });
      b.occ([ol.x - ol.r, top[1], ol.z - ol.r * 0.7], [ol.x + ol.r, top[1] + ol.r * 1.2, ol.z + ol.r * 0.7]);
    }
  }

  /** The open-fronted timber stable with its thatch, the floor and straw, the manger, the lantern on its bracket. */
  private buildStable(b: Builder, glows: Glow[]): void {
    // built from its own ground up (today the board), and placed on it
    const S = this.L.stable;
    b.within(move([0, S.ground, 0]), () => this.buildStableParts(b, glows));
  }

  private buildStableParts(b: Builder, glows: Glow[]): void {
    const L = this.L, S = L.stable, g = S.ground;
    // the stable's own small sizes (beams, planks, the low side walls, the manger's boards, the
    // lantern's frame) grow with it in a layout that draws it larger (StableSpec.detail)
    const d = S.detail ?? 1;
    const mid = (S.x0 + S.x1) / 2;
    const wood = lin("#5b3d25"), dark = lin("#3e2a1a"), plank = "#8a6544";
    const straw = lin(SAND.straw), thatch = lin("#a2874e"), thatchUnder = lin("#5e4a2c");
    const p = S.post / 2;
    const at: V3 = [mid, g, S.zFront];
    // ---- the floor: packed earth strewn with straw, and straw spilling out under the lamb ----
    b.begin({ id: "stable-floor", name: "the stable's floor, strewn with straw", place: at, colors: { earth: SAND.floor, straw: SAND.straw } }, "stable", KIND.item, at);
    b.box([S.x0 - 0.16 * d, 0, S.zBack - 0.14 * d], [S.x1 + 0.16 * d, S.floor, 0], lin(SAND.floor));
    b.box([S.x0 - 0.05 * d, S.floor - 0.003 * d, S.zBack + 0.02 * d], [S.x1 + 0.05 * d, S.floor + 0.006 * d, S.zFront + 0.12 * d], mix3(lin(SAND.floor), straw, 0.45));
    // the straw heap (today's layout): the lamb lies on it before the manger
    const H = L.strawHeap;
    const heapAt = H ? this.buildStrawHeap(b, H) : null;
    // loose straws: on the floor round the manger, and on the heap, some reaching past its ragged edge
    const sr = seededRandom(0x57a3);
    const strand = (x: number, z: number, onHeap: boolean) => {
      const a = sr() * Math.PI, l = (0.1 + 0.14 * sr()) * d, w = 0.014 * d;
      const dd: V3 = [Math.cos(a) * l / 2, 0, Math.sin(a) * l / 2], q: V3 = [-Math.sin(a) * w, 0, Math.cos(a) * w];
      const yAt = (px: number, pz: number) => (onHeap ? heapAt!(px, pz) + 0.004 : S.floor + 0.008 * d);
      const ends: V3[] = [sub(sub([x, 0, z], dd), q), add(sub([x, 0, z], dd), q), add(add([x, 0, z], dd), q), sub(add([x, 0, z], dd), q)];
      if (onHeap && ends.some((e) => e[2] > H!.z1)) return;
      b.face(ends.map((e) => [e[0], yAt(e[0], e[2]) + 0.003 * d * sr(), e[2]] as V3), mix3(straw, lin("#e0c27a"), sr()), BLACK, null, [0, 1, 0]);
    };
    for (let k = 0; k < 40; k++) {
      const x = L.manger.x + (sr() - 0.5) * 2.4 * d, z = L.manger.z + (sr() - 0.5) * 1.3 * d + (k < 8 ? 0.5 * d : 0);
      if (z > S.zFront - 0.02 * d || z < S.zBack + 0.05 * d) continue;
      strand(x, z, false);
    }
    if (H) for (let k = 0; k < 34; k++) {
      const t = sr() * Math.PI * 2, r = Math.sqrt(sr()) * 1.08;
      strand(H.x + H.rx * r * Math.cos(t), H.z + H.rz * r * Math.sin(t), true);
    }
    // ---- the posts, the beams ----
    b.begin({ id: "stable", name: "the stable (posts and beams)", place: at, colors: { wood: "#5b3d25", beams: "#3e2a1a" } }, "stable", KIND.item, at);
    for (const x of [S.x0, S.x1]) for (const z of [S.zFront, S.zBack]) {
      b.box([x - p, 0, z - p], [x + p, S.eave, z + p], wood);
      b.occ([x - p, 0, z - p], [x + p, S.eave, z + p]);
    }
    b.box([mid - p, 0, S.zBack - p], [mid + p, S.ridge, S.zBack + p], wood);
    for (const z of [S.zFront, S.zBack]) {
      b.box([S.x0 - 0.14 * d, S.eave - 0.12 * d, z - 0.07 * d], [S.x1 + 0.14 * d, S.eave + 0.02 * d, z + 0.07 * d], dark);
      b.occ([S.x0 - 0.14 * d, S.eave - 0.12 * d, z - 0.07 * d], [S.x1 + 0.14 * d, S.eave + 0.02 * d, z + 0.07 * d]);
    }
    for (const x of [S.x0, S.x1]) b.box([x - 0.07 * d, S.eave - 0.04 * d, S.zBack - 0.08 * d], [x + 0.07 * d, S.eave + 0.06 * d, S.zFront + 0.08 * d], dark);
    // the ridge beam, and the two front rafters along the gable
    const fz = S.zFront + S.overhangFront, bz = S.zBack - S.overhangBack;
    b.box([mid - 0.06 * d, S.ridge - 0.06 * d, bz], [mid + 0.06 * d, S.ridge + 0.05 * d, fz + 0.03 * d], dark);
    for (const x of [S.x0, S.x1]) b.tube([[x, S.eave + 0.02 * d, S.zFront + 0.02 * d], [mid, S.ridge - 0.02 * d, S.zFront + 0.02 * d]], [0.055 * d, 0.055 * d], 6, dark);
    // ---- the back wall: planks to the eaves, the gable filled to the roof ----
    b.begin({ id: "stable-back", name: "the stable's back wall", place: [mid, g, S.zBack], colors: { planks: plank } }, "stable", KIND.item, [mid, g, S.zBack]);
    const pr = seededRandom(0x91a2);
    const planks = 14;
    const slope = (S.ridge - S.eave) / ((S.x1 - S.x0) / 2);
    for (let k = 0; k < planks; k++) {
      const x0 = S.x0 + ((S.x1 - S.x0) * k) / planks, x1 = S.x0 + ((S.x1 - S.x0) * (k + 1)) / planks;
      const roofAt = (x: number) => S.ridge - slope * Math.abs(x - mid) - 0.04 * d;
      const col = lin(plank, 0.82 + 0.3 * pr());
      const z0 = S.zBack - 0.07 * d, z1 = S.zBack - 0.02 * d;
      const ya = roofAt(x0), yb = roofAt(x1);
      // the plank's front face, cut along the roof's slope at its top
      b.face([[x0, 0, z1], [x1, 0, z1], [x1, yb, z1], [x0, ya, z1]], col, BLACK, null, [0, 0, 1]);
      b.face([[x1, 0, z0], [x0, 0, z0], [x0, ya, z0], [x1, yb, z0]], col, BLACK, null, [0, 0, -1]);
      if (k % 2 === 0) b.face([[x1 - 0.013 * d, 0.02 * d, z1 + 0.006 * d], [x1 + 0.013 * d, 0.02 * d, z1 + 0.006 * d], [x1 + 0.013 * d, Math.min(ya, yb) - 0.02 * d, z1 + 0.006 * d], [x1 - 0.013 * d, Math.min(ya, yb) - 0.02 * d, z1 + 0.006 * d]], lin("#24180f"), BLACK, null, [0, 0, 1]);
    }
    b.occ([S.x0, 0, S.zBack - 0.08 * d], [S.x1, S.ridge, S.zBack - 0.01 * d]);
    // ---- low side walls at the back half ----
    b.begin({ id: "stable-sides", name: "the stable's low side walls", place: [mid, g, S.zBack], colors: { planks: plank } }, "stable", KIND.item, [mid, g, S.zBack]);
    for (const x of [S.x0, S.x1]) {
      for (const [y0, y1] of [[0.0, 0.3], [0.33, 0.63], [0.66, 0.96]]) b.box([x - 0.035 * d, y0! * d, S.zBack + p], [x + 0.035 * d, y1! * d, S.zBack + 0.82 * d], lin(plank, 0.85 + 0.25 * pr()));
      b.box([x - 0.05 * d, 0, S.zBack + 0.82 * d], [x + 0.05 * d, 1.12 * d, S.zBack + 0.92 * d], wood);
      b.occ([x - 0.035 * d, 0, S.zBack], [x + 0.035 * d, 0.96 * d, S.zBack + 0.92 * d]);
    }
    // ---- the thatch roof: two slabs from the ridge past the eaves, with a ragged fringe ----
    b.begin({ id: "stable-roof", name: "the stable's thatch roof", place: [mid, g + S.eave, S.zFront], colors: { thatch: "#a2874e", underside: "#5e4a2c" } }, "stable", KIND.item, [mid, g, S.zFront]);
    for (const side of [-1, 1]) {
      const ex = side < 0 ? S.x0 - S.overhangSide : S.x1 + S.overhangSide;
      const eyl = S.eave - slope * S.overhangSide;
      const t = S.thatch;
      const up = unit([-side * slope, 1, 0]);
      const lift = (q: V3): V3 => add(q, scale(up, t));
      const r0: V3 = [mid, S.ridge + 0.01 * d, fz], r1: V3 = [mid, S.ridge + 0.01 * d, bz], e0: V3 = [ex, eyl, fz], e1: V3 = [ex, eyl, bz];
      b.face([lift(r0), lift(e0), lift(e1), lift(r1)], thatch, BLACK, null, up);
      b.face([r0, r1, e1, e0], thatchUnder, BLACK, null, scale(up, -1));
      b.face([r0, e0, lift(e0), lift(r0)], mix3(thatch, thatchUnder, 0.35), BLACK, null, [0, 0, 1]);
      b.face([r1, lift(r1), lift(e1), e1], mix3(thatch, thatchUnder, 0.5), BLACK, null, [0, 0, -1]);
      // the fringe along the eave: straws hanging a little, unevenly
      const fringe = 18;
      for (let k = 0; k < fringe; k++) {
        const z0 = fz + ((bz - fz) * k) / fringe, z1 = fz + ((bz - fz) * (k + 1)) / fringe;
        const drop = (0.05 + 0.05 * pr()) * d;
        b.face([[ex, eyl, z0], [ex, eyl, z1], [ex + side * 0.01 * d, eyl - drop, (z0 + z1) / 2]], mix3(thatch, thatchUnder, 0.25), BLACK, null, [side, -0.2, 0]);
      }
      // along the front edge too, where it shows most
      const n = 9;
      for (let k = 0; k < n; k++) {
        const qa = mix3(e0, r0, k / n), qb = mix3(e0, r0, (k + 1) / n);
        const drop = (0.04 + 0.04 * pr()) * d;
        const m = mix3(qa, qb, 0.5);
        b.face([qa, qb, [m[0], m[1] - drop, m[2] + 0.005 * d]], mix3(thatch, thatchUnder, 0.3), BLACK, null, [0, -0.15, 1]);
      }
      for (let k = 0; k < 6; k++) {
        const xa = ex + ((mid - ex) * k) / 6, xb = ex + ((mid - ex) * (k + 1)) / 6;
        const ya = eyl + ((S.ridge - eyl) * k) / 6, yb = eyl + ((S.ridge - eyl) * (k + 1)) / 6;
        b.occ([Math.min(xa, xb), ya - 0.02 * d, bz], [Math.max(xa, xb), yb + t + 0.02 * d, fz]);
      }
    }
    // ---- the manger: a trough on crossed legs, heaped with hay ----
    const M = L.manger;
    b.begin({ id: "manger", name: "the manger, heaped with hay", place: [M.x, g + S.floor, M.z], colors: { wood: "#6b4a2c", hay: "#d4b35a" } }, "stable", KIND.item, [M.x, g + S.floor, M.z]);
    const mw = lin("#6b4a2c"), hay = lin("#d4b35a");
    const hx = M.length / 2, hz = M.width / 2;
    const yb = M.rim - 0.2 * d;
    // the boards: the ends stand a little proud of the sides, the bottom inside them, so no two
    // faces lie in one plane (N19)
    b.box([M.x - hx + 0.01 * d, yb + 0.004 * d, M.z + hz - 0.05 * d], [M.x + hx - 0.01 * d, M.rim, M.z + hz], mw);
    b.box([M.x - hx + 0.01 * d, yb + 0.004 * d, M.z - hz], [M.x + hx - 0.01 * d, M.rim + 0.02 * d, M.z - hz + 0.05 * d], mw);
    for (const sx of [-1, 1]) b.box([M.x + sx * hx - (sx > 0 ? 0.05 * d : 0.012 * d), yb, M.z - hz - 0.012 * d], [M.x + sx * hx + (sx < 0 ? 0.05 * d : 0.012 * d), M.rim + 0.03 * d, M.z + hz + 0.012 * d], mw);
    b.box([M.x - hx + 0.02 * d, yb + 0.008 * d, M.z - hz + 0.012 * d], [M.x + hx - 0.02 * d, yb + 0.04 * d, M.z + hz - 0.012 * d], mw);
    for (const sx of [-1, 1]) {
      const x = M.x + sx * (hx - 0.12 * d);
      b.tube([[x - 0.12 * d, S.floor, M.z + hz - 0.02 * d], [x + 0.08 * d, yb + 0.06 * d, M.z - hz + 0.06 * d]], [0.028 * d, 0.028 * d], 6, mw);
      b.tube([[x + 0.12 * d, S.floor, M.z + hz - 0.02 * d], [x - 0.08 * d, yb + 0.06 * d, M.z - hz + 0.06 * d]], [0.028 * d, 0.028 * d], 6, mw);
    }
    b.ellipsoid([M.x, M.rim - 0.03 * d, M.z], [hx * 0.97, M.hay - M.rim + 0.06 * d, hz * 0.95], hay, { segs: 16, rings: 6, top: 0, bottom: 90 });
    for (let k = 0; k < 14; k++) {
      const a = (k / 14) * Math.PI * 2 + 0.3;
      const x0 = M.x + Math.cos(a) * hx * 0.8, z0 = M.z + Math.sin(a) * hz * 0.8;
      b.tube([[x0, M.rim, z0], [x0 + Math.cos(a) * 0.12 * d, M.rim - 0.04 * d + 0.03 * d * Math.sin(k), z0 + Math.sin(a) * 0.08 * d]], [0.014 * d, 0.013 * d], 5, mix3(hay, lin("#efd58c"), 0.5), { caps: false });
    }
    b.occ([M.x - hx, 0, M.z - hz], [M.x + hx, M.rim, M.z + hz]);
    // ---- the lantern on its bracket at the right front post ----
    const Lt = L.lantern;
    b.begin({ id: "lantern", name: "the lantern, hung beside Joseph", place: [Lt.x, g + Lt.y - Lt.h / 2, Lt.z], colors: { frame: "#2a2420", glass: "amber light" } }, "stable", KIND.item, [Lt.x, g, Lt.z]);
    const iron = lin("#2a2420");
    const by = Lt.y + Lt.h / 2 + 0.2 * d;
    b.box([Lt.x - 0.02 * d, by - 0.02 * d, Lt.z - 0.02 * d], [S.x1 - p, by + 0.02 * d, Lt.z + 0.02 * d], iron);
    b.tube([[Lt.x, by - 0.02 * d, Lt.z], [Lt.x, Lt.y + Lt.h / 2 + 0.06 * d, Lt.z]], [0.013 * d, 0.013 * d], 5, iron);
    const w = Lt.w / 2, h = Lt.h / 2;
    b.box([Lt.x - w - 0.01 * d, Lt.y - h - 0.02 * d, Lt.z - w - 0.01 * d], [Lt.x + w + 0.01 * d, Lt.y - h, Lt.z + w + 0.01 * d], iron);
    for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.box([Lt.x + sx * w - 0.012 * d, Lt.y - h, Lt.z + sz * w - 0.012 * d], [Lt.x + sx * w + 0.012 * d, Lt.y + h, Lt.z + sz * w + 0.012 * d], iron);
    b.emitMode = [EMIT.lantern, 0];
    b.box([Lt.x - w + 0.004 * d, Lt.y - h, Lt.z - w + 0.004 * d], [Lt.x + w - 0.004 * d, Lt.y + h, Lt.z + w - 0.004 * d], BLACK, [0.42, 0.18, 0.03]);
    b.emitMode = [EMIT.steady, 0];
    b.within(move([Lt.x, Lt.y + h, Lt.z]), () => b.lathe([[0, w + 0.03 * d, w + 0.03 * d, 0], [0.09 * d, 0.02 * d, 0.02 * d, 0]], 4, iron, { capBottom: true }));
    b.tube([[Lt.x, Lt.y + h + 0.09 * d, Lt.z], [Lt.x, Lt.y + h + 0.12 * d, Lt.z]], [0.025 * d, 0.025 * d], 6, iron);
    glows.push({ c: [Lt.x, g + Lt.y, Lt.z + 0.02 * d], size: lanternGlow(L), color: [0.16, 0.07, 0.015], mode: EMIT.lantern, offset: 0 });
  }

  /**
   * The tongue of rock coming out of the scene in front of the glass (the depth version): a path of
   * pale packed sand along its top, rock on its sides, which fall to its underside on the window's
   * bottom line (where no view sees them). Its root lies inside the stable's rise.
   */
  private buildTongue(b: Builder, T: TongueSpec): void {
    const t = makeTongue(T);
    const mz = (t.z0 + t.z1) / 2;
    b.begin({ id: "tongue", name: "a tongue of rock before the stable, the lamb and a sheep on it", place: [t.centreAt(mz), t.ridgeAt(mz), mz], colors: { path: SAND.path, rock: SAND.rock } }, "hill", KIND.front, [0, 0, 0]);
    b.aoFlag = 1;
    const NZ = 48, NU = 18;
    // its top a darker, rockier sand than the hill's, so the white lamb and the sheep stand apart from it
    const sand = lin(SAND.base), rock = lin(SAND.rock), top = scale(mix3(sand, rock, 0.45), 0.82);
    const P: V3[][] = [];
    for (let r = 0; r <= NZ; r++) {
      const z = t.z0 + ((t.z1 - t.z0) * r) / NZ;
      const cx = t.centreAt(z), hw = t.halfWidthAt(z), bot = t.bottomAt(z), ridge = t.ridgeAt(z);
      const row: V3[] = [];
      for (let c = 0; c <= NU; c++) {
        const u = -1 + (2 * c) / NU;
        row.push([cx + u * hw, bot + (ridge - bot) * t.across(u), z]);
      }
      P.push(row);
    }
    const rnd = seededRandom(0x7016);
    const ids = P.map((row, r) => row.map((q, c) => {
      const tu = sub(row[Math.min(NU, c + 1)]!, row[Math.max(0, c - 1)]!);
      const tz = sub(P[Math.min(NZ, r + 1)]![c]!, P[Math.max(0, r - 1)]![c]!);
      const n = unit(cross(tz, tu));
      const steep = smoothstep(0.25, 0.75, 1 - n[1]);
      return b.vert(q, n, scale(mix3(top, rock, steep), 0.92 + 0.12 * rnd()));
    }));
    for (let r = 0; r < NZ; r++) for (let c = 0; c < NU; c++) b.idx.push(ids[r]![c]!, ids[r]![c + 1]!, ids[r + 1]![c + 1]!, ids[r]![c]!, ids[r + 1]![c + 1]!, ids[r + 1]![c]!);
    // its underside, closed
    const under = P.map((row) => [b.vert(row[0]!, [0, -1, 0], scale(rock, 0.6)), b.vert(row[NU]!, [0, -1, 0], scale(rock, 0.6))]);
    for (let r = 0; r < NZ; r++) b.idx.push(under[r]![0]!, under[r + 1]![1]!, under[r]![1]!, under[r]![0]!, under[r + 1]![0]!, under[r + 1]![1]!);
    b.aoFlag = 0;
  }

  /**
   * The straw heap (N3): low and ragged, out over the board's edge to z +0.45 at most, its underside
   * everywhere above the window's bottom edge (y >= 0.123 z + 0.03 in front of the glass). In the
   * stable's coordinates, which today are the world's (its ground is the board). Returns the heap's
   * top at (x, z).
   */
  private buildStrawHeap(b: Builder, H: StrawHeapSpec): (x: number, z: number) => number {
    const S = this.L.stable;
    const straw = lin(SAND.straw);
    const heapCol = mix3(lin(SAND.floor), straw, 0.62);
    const under = (z: number) => Math.max(S.floor - 0.004, FRONT_BOTTOM.k * z + FRONT_BOTTOM.margin + 0.004);
    const hr = seededRandom(0x5a17);
    const NA = 30, NR = 5;
    const edge = Array.from({ length: NA }, () => 0.82 + 0.3 * hr());
    const rim = (j: number, r: number): [number, number] => {
      const t = (j / NA) * Math.PI * 2;
      const f = r * edge[j % NA]!;
      return [H.x + H.rx * f * Math.cos(t), Math.min(H.z + H.rz * f * Math.sin(t), H.z1 - 0.01)];
    };
    const lift = (r: number) => Math.pow(Math.max(0, 1 - r * r), 0.6);
    const heapAt = (x: number, z: number): number => {
      const r = Math.hypot((x - H.x) / H.rx, (z - H.z) / H.rz) / 0.97;
      const y0 = under(z);
      return y0 + (H.top - y0) * lift(r);
    };
    const c0 = b.vert([H.x, H.top, H.z], [0, 1, 0], heapCol);
    const ringIds: number[][] = [];
    let outerAt: V3[] = [];
    for (let i = 1; i <= NR; i++) {
      const r = i / NR;
      const row: number[] = [];
      const at: V3[] = [];
      for (let j = 0; j < NA; j++) {
        const [x, z] = rim(j, r);
        const y0 = under(z);
        const y = y0 + (H.top - y0) * lift(r) + (i < NR ? 0.01 * (hr() - 0.5) : 0);
        const n = unit([((x - H.x) / H.rx) * 0.6 * r, 1, ((z - H.z) / H.rz) * 0.6 * r]);
        row.push(b.vert([x, y, z], n, scale(heapCol, 0.92 + 0.16 * hr())));
        at.push([x, y, z]);
      }
      ringIds.push(row);
      outerAt = at;
    }
    for (let j = 0; j < NA; j++) b.idx.push(c0, ringIds[0]![j]!, ringIds[0]![(j + 1) % NA]!);
    for (let i = 1; i < NR; i++) for (let j = 0; j < NA; j++) {
      const a0 = ringIds[i - 1]!, a1 = ringIds[i]!, j1 = (j + 1) % NA;
      b.idx.push(a0[j]!, a1[j]!, a1[j1]!, a0[j]!, a1[j1]!, a0[j1]!);
    }
    // its underside, closed (it lies on the line of the window's bottom edge)
    const cu = b.vert([H.x, under(H.z), H.z], [0, -1, 0], scale(heapCol, 0.6));
    const outerU = outerAt.map((q) => b.vert(q, [0, -1, 0], scale(heapCol, 0.6)));
    for (let j = 0; j < NA; j++) b.idx.push(cu, outerU[(j + 1) % NA]!, outerU[j]!);
    return heapAt;
  }

  /**
   * A modelled figure in the layout's part colours, when the layout gives it others than the model
   * was made with (today's, `FIGURES`): each part recoloured, its shading in the folds kept
   * (figures/modelled.ts `recolourByPart`). Nothing when they are the same.
   */
  private layoutColours(f: FigureSpec): { recolour?: (albedo: V3) => V3 } {
    const made = FIGURES_TODAY.find((x) => x.id === f.id)?.colors ?? f.colors;
    const keys = Object.keys(made);
    if (keys.every((k) => f.colors[k] === undefined || f.colors[k] === made[k])) return {};
    return { recolour: recolourByPart(keys.map((k) => [lin(made[k]!), lin(f.colors[k] ?? made[k]!)] as [V3, V3])) };
  }

  /** One figure, placed and turned as the layout says. */
  private buildFigure(b: Builder, f: FigureSpec, y: number, glows: Glow[]): void {
    const place: V3 = [f.x, y, f.z];
    const kind = f.kind === "angel" || f.kind === "child" ? KIND.middle : KIND.item;
    // the ground under it, for the inventory and the checks: the roof below the angel, the hay, the straw before the manger (or what the layout puts it on in front of the glass), the stable's floor
    const L = this.L, S = L.stable;
    const under = f.kind === "angel" ? S.ground + S.ridge + S.thatch : f.kind === "child" ? S.ground + L.manger.hay : f.z > 0 ? L.strawHeap?.top ?? y : f.y !== undefined ? S.ground + S.floor : y;
    b.begin({ id: f.id, name: f.name, place, colors: f.colors, ground: under, carries: f.carries ?? "nothing", ...(f.lift !== undefined ? { lift: f.lift } : {}) }, f.stage, kind, place);
    const c = f.colors;
    const col = (k: string) => lin(c[k]!);
    // a figure far back may be drawn smaller than life (FigureSpec.scale), so distance reads beside a small town
    const s = f.scale ?? 1;
    const frame = mul(mul(move(place), rotY(f.face * DEG)), { r: [s, 0, 0, 0, s, 0, 0, 0, s], t: [0, 0, 0] });
    let headTop: number | null = null;
    // the angel's body and wings, as vertex ranges (its shadow in parts: FigureSpec.shadow)
    const first = b.pos.length / 3;
    const parts: [number, number][] = [];
    b.within(frame, () => {
      switch (f.kind) {
        case "mary": {
          // a modelled Mary with `mary=blender|meshy` (figures/modelled.ts), else today's, in code
          const model = modelledFigure("mary");
          headTop = model ? addModelled(b, model, this.layoutColours(f)) : person(b, { H: f.height / 0.75, kneel: true, robe: col("robe"), skin: col("skin"), sleeve: col("robe"), over: { col: col("mantle"), open: 48, down: 1 }, hood: { col: col("mantle"), open: 56, inner: col("veil") }, arms: "pray", bow: 0.3 }).top;
          break;
        }
        case "joseph": {
          // a modelled Joseph with `joseph=meshy`: his staff still in code, through his closed hand
          const model = modelledFigure("joseph");
          if (model) {
            const k = f.height / model.top;
            headTop = addModelled(b, model, { scale: k });
            staff(b, anchorOf(model, "staffHand", k), f.height * 1.08, 0.026, col("staff"), false);
            break;
          }
          const hands = person(b, { H: f.height, robe: col("robe"), skin: col("skin"), sleeve: col("cloak"), over: { col: col("cloak"), open: 52, down: 0.95 }, hood: { col: col("headcloth"), open: 58 }, beard: col("beard"), arms: "staffL", bow: 0.1 });
          headTop = hands.top;
          staff(b, hands.left, f.height * 1.08, 0.026, col("staff"), false);
          break;
        }
        case "shepherd-standing": {
          // a modelled shepherd with `shepherdStanding=meshy`, as slim as the layout asks: his crook
          // still in code, through his closed hand, its hook turned back from the glass
          const model = modelledFigure("shepherdStanding");
          if (model) {
            const k = f.height / model.top, s: V3 = [k * (f.slim ?? 1), k, k * (f.slim ?? 1)];
            headTop = addModelled(b, model, { scale: s });
            const hand = anchorOf(model, "crookHand", s);
            b.within(about(hand, rotY(Math.PI)), () => staff(b, hand, f.height * 1.02, 0.022, col("crook"), true));
            break;
          }
          const hands = person(b, { H: f.height, robe: col("tunic"), skin: col("skin"), over: { col: col("fleece"), open: 36, down: 0.3 }, hood: { col: col("headcloth"), open: 47, band: col("band") }, beard: col("beard"), arms: "staffR", bow: 0.05, slim: f.slim, armsIn: f.armsIn });
          headTop = hands.top;
          staff(b, hands.right, f.height * 1.02, 0.022, col("crook"), true);
          break;
        }
        case "shepherd-kneeling": {
          // a modelled shepherd with `shepherdKneeling=meshy` (as slim as the layout asks), else today's, in code
          const model = modelledFigure("shepherdKneeling");
          headTop = model ? addModelled(b, model, { scale: [(f.slim ?? 1) * f.height / model.top, f.height / model.top, (f.slim ?? 1) * f.height / model.top] }) : person(b, { H: f.height / 0.75, kneel: true, robe: col("tunic"), skin: col("skin"), over: { col: col("cloak"), open: 62, down: 0.55 }, hood: { col: col("headcloth"), open: 46, band: col("band") }, arms: "pray", bow: 0.12, slim: f.slim, armsIn: f.armsIn }).top;
          break;
        }
        case "king": {
          // a modelled wise man with `kingGold|kingFrankincense|kingMyrrh=meshy`: gold and myrrh in his
          // hands in the model, the censer drawn in code from his closed hand, as below
          const model = modelledFigure(f.gift === "gold" ? "kingGold" : f.gift === "myrrh" ? "kingMyrrh" : "kingFrankincense");
          if (model) {
            // as slim as the layout asks, as the code's robes are
            const k = f.height / model.top, s: V3 = [k * (f.slim ?? 1), k, k * (f.slim ?? 1)];
            headTop = addModelled(b, model, { scale: s });
            if (f.gift === "frankincense") {
              const h = anchorOf(model, "censerHand", s), g = col("gift"), gold = col("crown");
              const bowl: V3 = add(h, [0.02, -0.36, 0.06]);
              b.tube([h, add(bowl, [0, 0.08, 0])], [0.013, 0.013], 5, gold, { caps: false });
              b.within(move(sub(bowl, [0, 0.04, 0])), () => b.lathe([[0, 0.02, 0.02, 0], [0.02, 0.06, 0.06, 0], [0.06, 0.068, 0.068, 0], [0.1, 0.05, 0.05, 0], [0.13, 0.015, 0.015, 0]], 12, g, { capTop: true }));
              b.ellipsoid(add(bowl, [0, 0.1, 0]), [0.016, 0.016, 0.016], gold, { segs: 6, rings: 4 });
            }
            break;
          }
          const H = f.height - 0.06;
          const hands = person(b, { H, robe: col("robe"), skin: col("skin"), sleeve: col("robe"), over: { col: col("mantle"), open: 50, down: 0.97 }, hair: col("hair"), beard: f.gift === "myrrh" ? undefined : col("hair"), crown: col("crown"), sash: col("crown"), arms: f.gift === "frankincense" ? "staffL" : "carry", bow: 0.06, slim: f.slim, armsIn: f.armsIn });
          headTop = hands.top;
          const g = col("gift"), gold = col("crown");
          if (f.gift === "gold") {
            const m = scale(add(hands.left, hands.right), 0.5);
            b.box(add(m, [-0.1, -0.02, -0.06]), add(m, [0.1, 0.1, 0.07]), g);
            b.box(add(m, [-0.11, 0.1, -0.07]), add(m, [0.11, 0.14, 0.08]), mix3(g, [1, 1, 1], 0.15));
            b.ellipsoid(add(m, [0, 0.16, 0]), [0.025, 0.025, 0.025], gold, { segs: 6, rings: 4 });
          } else if (f.gift === "myrrh") {
            const m = scale(add(hands.left, hands.right), 0.5);
            b.within(move(add(m, [0, 0.03, 0.02])), () => {
              b.lathe([[0, 0.036, 0.036, 0], [0.02, 0.058, 0.058, 0], [0.1, 0.068, 0.068, 0], [0.165, 0.052, 0.052, 0], [0.2, 0.028, 0.028, 0], [0.245, 0.026, 0.026, 0], [0.255, 0.035, 0.035, 0], [0.262, 0.03, 0.03, 0]], 14, g, { capTop: true });
              b.lathe([[0.255, 0.022, 0.022, 0], [0.295, 0.024, 0.024, 0], [0.31, 0.012, 0.012, 0]], 10, gold, { capTop: true });
            });
          } else {
            // the censer hangs from his left hand on a chain
            const h = hands.left;
            const bowl: V3 = add(h, [0.02, -0.36, 0.06]);
            b.tube([h, add(bowl, [0, 0.08, 0])], [0.013, 0.013], 5, gold, { caps: false });
            b.within(move(sub(bowl, [0, 0.04, 0])), () => b.lathe([[0, 0.02, 0.02, 0], [0.02, 0.06, 0.06, 0], [0.06, 0.068, 0.068, 0], [0.1, 0.05, 0.05, 0], [0.13, 0.015, 0.015, 0]], 12, g, { capTop: true }));
            b.ellipsoid(add(bowl, [0, 0.1, 0]), [0.016, 0.016, 0.016], gold, { segs: 6, rings: 4 });
          }
          break;
        }
        case "angel": {
          // a modelled angel with `angel=meshy`: her body, and one wing model on each side (mirrored
          // for her right), fixed at her back and beaten about the joint as below
          const model = modelledFigure("angel"), wingModel = modelledFigure("angelWing");
          if (model && wingModel) {
            const k = f.height / model.top;
            // with the light pass, lit a little from within: she gives off part of her own colour (LightPass.angelGlow.inner)
            const inner = L.light ? { emit: (a: V3) => scale(a, L.light!.angelGlow.inner) } : {};
            b.setPart(PART.angel);
            headTop = addModelled(b, model, { scale: k, ...inner });
            for (const side of [1, -1]) {
              const a = anchorOf(model, "wingRoot", k);
              const root: V3 = [side * Math.abs(a[0]), a[1], a[2]];
              b.setPart(PART.wing, root, [0, 0, side]);
              b.within(wingFrame(root, side), () => addModelled(b, wingModel, { scale: k, flip: side < 0, ...inner }));
            }
            b.partId = PART.still;
            break;
          }
          const H = f.height;
          b.setPart(PART.angel);
          headTop = person(b, { H, hover: true, robe: col("robe"), skin: col("skin"), sleeve: col("robe"), hair: col("hair"), longHair: true, sash: col("gold"), arms: "open", flare: 0.022, bow: 0.32 }).top;
          parts.push([first, b.pos.length / 3]);
          for (const side of [1, -1]) {
            const root: V3 = [side * 0.05 * H, 0.73 * H, -0.075 * H];
            b.setPart(PART.wing, root, [0, 0, side]);
            const w0 = b.pos.length / 3;
            wing(b, root, side, 1.32, col("wing"), col("gold"));
            parts.push([w0, b.pos.length / 3]);
          }
          b.partId = PART.still;
          break;
        }
        case "child": {
          // facing 90 turns its length (local z) along the manger (world x); the head at local -z,
          // toward Mary; tipped toward the viewer (local -x is world +z) on the hay. It is the
          // source of the manger's glow, so it glows a little itself (modestly: not a white blob).
          b.emitMode = [EMIT.manger, 0];
          b.within(rotZ(L.child.tipDeg * DEG), () => {
            const L2 = L.child.length / 2;
            const glow: V3 = [0.16, 0.135, 0.09];
            // a modelled Child with `child=meshy` (lying along z, head at -z, face up), glowing by part as below
            const model = modelledFigure("child");
            if (model) {
              addModelled(b, model, { scale: (2 * L2) / model.size[2], emit: glowByPart([[col("wrap"), glow], [col("band"), scale(glow, 0.8)], [col("skin"), scale(glow, 0.35)]]) });
              return;
            }
            // the swaddled body, warm cream, two bands
            b.ellipsoid([0, 0, 0.06], [0.1, 0.09, L2 * 0.78], col("wrap"), { segs: 14, rings: 9, e: glow });
            for (const z of [0.02, 0.16]) b.tube([[0, 0, z - 0.016], [0, 0, z + 0.016]], [0.103, 0.103], 12, col("band"), { e: scale(glow, 0.8) });
            // the head (N10): about 0.1 in radius, its face skin, turned up and toward the viewer
            // (the frame's +y), the wrap's edge round the back and crown of it
            const head: V3 = [0, 0.02, 0.06 - L2 * 0.78 - 0.06];
            b.ellipsoid(head, [0.1, 0.098, 0.1], col("skin"), { segs: 14, rings: 9, e: scale(glow, 0.35) });
            b.ellipsoid(add(head, [0, -0.01, -0.006]), [0.114, 0.112, 0.114], col("wrap"), { top: 84, bottom: 180, segs: 16, rings: 8, e: scale(glow, 0.9) });
          });
          b.emitMode = [EMIT.steady, 0];
          glows.push({ c: [L.child.x, L.child.y + 0.08 * s, L.child.z + 0.1 * s], size: 0.8 * s, color: [0.09, 0.07, 0.035], mode: EMIT.manger, offset: 0 });
          break;
        }
        case "ox": {
          // a modelled ox with `ox=meshy` (its muzzle marked for N1), else today's, in code
          const model = modelledFigure("ox");
          if (model) addModelled(b, model, { scale: f.height / model.top });
          else ox(b, c, -15 * DEG);
          break;
        }
        case "donkey": {
          // a modelled donkey with `donkey=meshy`: its muzzle marked, its right ear flicking about its root
          const model = modelledFigure("donkey");
          if (model) {
            const k = f.height / model.top;
            addModelled(b, model, { scale: k, parts: { earR: { begin: () => b.setPart(PART.ear, anchorOf(model, "earRoot", k), [1, 0, 0]), end: () => (b.partId = PART.still) } } });
          } else donkey(b, c, 48 * DEG);
          break;
        }
        case "sheep": {
          // a modelled sheep with `sheep=meshy` (one model for the three, each in its own wool), the head grazing about its neck
          const model = modelledFigure("sheep");
          if (model) {
            const k = f.height / model.top;
            const from = SHEEP_MODEL_COLOURS;
            addModelled(b, model, {
              scale: k,
              recolour: recolourByPart((["wool", "face", "leg"] as const).map((part) => [lin(from[part]), col(part)] as [V3, V3])),
              parts: { head: { begin: () => { if (f.moves === "graze") b.setPart(PART.graze, anchorOf(model, "neck", k), [1, 0, 0]); }, end: () => (b.partId = PART.still) } },
            });
          } else sheep(b, f.height / 0.47, c, f.moves === "graze");
          break;
        }
        case "lamb": {
          const model = modelledFigure("lamb");
          if (model) addModelled(b, model, { scale: f.height / model.top });
          else lamb(b, c);
          break;
        }
        case "camel": {
          // a modelled camel with `camel=meshy` (its head, hump and hooves marked for the checks), else today's
          const model = modelledFigure("camel");
          if (model) addModelled(b, model, { scale: f.height / model.top });
          else camel(b, c);
          break;
        }
      }
    });
    const info = b.infos.get(b.itemId);
    if (info && headTop !== null) info.top = place[1] + headTop * s;
    if (f.kind === "angel" && L.light) this.angelHalo(b, first, glows);
    if (f.kind !== "angel") b.occFromBounds(f.kind === "ox" || f.kind === "donkey" || f.kind === "camel" || f.kind === "sheep" || f.kind === "lamb" ? 0.55 : 0.62, 0.8, f.kind === "camel" ? 0.8 : 0.55);
    else if (f.shadow === "parts") {
      // its body (the robe below, the arms and head above) and each wing apart
      const [body, ...wings] = parts.map(([a, z]) => b.boundsOf(a, z));
      const h = body!.max[1] - body!.min[1], mid = body!.min[1] + 0.62 * h;
      const shrink = (lo: V3, hi: V3, k: number): [V3, V3] => {
        const c = scale(add(lo, hi), 0.5), e = scale(sub(hi, lo), 0.5 * k);
        return [[c[0] - e[0], lo[1], c[2] - e[2]], [c[0] + e[0], hi[1], c[2] + e[2]]];
      };
      b.occ(...shrink(body!.min, [body!.max[0], mid, body!.max[2]], 0.75));
      b.occ(...shrink([body!.min[0], mid, body!.min[2]], body!.max, 0.55));
      for (const w of wings) b.occ(...shrink(w.min, w.max, 0.85));
    } else if (f.shadow !== "none") b.occFromBounds(0.7, 0.7, 0.5);
  }

  /**
   * The angel's halo (LightPass.angelGlow): soft glows just behind her head, each wing and her body,
   * placed from her vertices as built (from vertex `first` on), moving with her in the shader.
   */
  private angelHalo(b: Builder, first: number, glows: Glow[]): void {
    const G = this.L.light!.angelGlow;
    const end = b.pos.length / 3;
    const at = (i: number): V3 => [b.pos[i * 3]!, b.pos[i * 3 + 1]!, b.pos[i * 3 + 2]!];
    const mean = (list: number[]): V3 => scale(list.reduce<V3>((s, i) => add(s, at(i)), [0, 0, 0]), 1 / Math.max(1, list.length));
    const body: number[] = [], wings: [number[], number[]] = [[], []];
    let top = -Infinity, bottom = Infinity;
    for (let i = first; i < end; i++) {
      const part = b.part[i * 4];
      if (part === PART.angel) {
        body.push(i);
        top = Math.max(top, b.pos[i * 3 + 1]!);
        bottom = Math.min(bottom, b.pos[i * 3 + 1]!);
      } else if (part === PART.wing) wings[b.axis[i * 3 + 2]! > 0 ? 0 : 1].push(i);
    }
    if (!body.length) return;
    // the head: the top eighth of her body
    const head = mean(body.filter((i) => b.pos[i * 3 + 1]! > top - 0.12 * (top - bottom)));
    const spots: [V3, GlowSpot][] = [[head, G.head], [mean(body), G.body]];
    for (const w of wings) if (w.length) spots.push([mean(w), G.wings]);
    for (const [c, g] of spots) glows.push({ c, size: g.size, color: g.color, mode: EMIT.angel, offset: G.behind });
  }

  /** The star: solid, eight points with real thickness, high in the window in front of the glass. Its glow. */
  private buildStar(b: Builder, glows: Glow[]): void {
    const STAR = this.L.star;
    const c: V3 = [STAR.x, STAR.y, STAR.z];
    b.begin({ id: "star", name: "the star", place: c, colors: { light: "white-gold" } }, "star", KIND.middle, c);
    b.setPart(PART.star, c, [0, 0, 1]);
    b.emitMode = [EMIT.star, 0];
    const e: V3 = [1.0, 0.94, 0.74];
    const F: V3 = [c[0], c[1], c[2] + STAR.depth], B: V3 = [c[0], c[1], c[2] - STAR.depth];
    const N = STAR.points;
    const P: V3[] = [], Q: V3[] = [];
    for (let i = 0; i < N; i++) {
      const a = Math.PI / 2 + (i * 2 * Math.PI) / N;
      P.push([c[0] + STAR.outer * Math.cos(a), c[1] + STAR.outer * Math.sin(a), c[2]]);
      const a2 = a + Math.PI / N;
      Q.push([c[0] + STAR.inner * Math.cos(a2), c[1] + STAR.inner * Math.sin(a2), c[2]]);
    }
    for (let i = 0; i < N; i++) {
      const p = P[i]!, q = Q[i]!, qp = Q[(i + N - 1) % N]!;
      for (const apex of [F, B]) {
        b.face([apex, qp, p], BLACK, e, c);
        b.face([apex, p, q], BLACK, e, c);
      }
    }
    b.emitMode = [EMIT.steady, 0];
    b.partId = PART.still;
    glows.push({ c, size: STAR.glow, color: this.L.light?.starClose ?? [0.17, 0.155, 0.11], mode: EMIT.star, offset: 0 });
    // with the light pass, a second wide and faint glow round the close one
    const wide = this.L.light?.starWide;
    if (wide) glows.push({ c, size: wide.size, color: wide.color, mode: EMIT.star, offset: 0 });
  }

  /** Bethlehem on the hilltop: flat-roofed and domed houses, a few warm windows, two palms. */
  private buildTown(b: Builder, hill: Hill, glows: Glow[]): void {
    let wi = 0;
    for (const [n, h] of this.L.bethlehem.entries()) {
      const y = hill.height(h.x, h.z) - 0.04;
      const place: V3 = [h.x, y, h.z];
      b.begin({ id: `house-${n + 1}`, name: `a house of Bethlehem${h.roof === "dome" ? ", domed" : ", flat-roofed"}`, place, colors: { wall: h.wall, ...(h.roof === "dome" ? { dome: DOME.color } : {}) }, group: "bethlehem" }, "bethlehem", KIND.item, place);
      const wall = lin(h.wall);
      const x0 = h.x - h.w / 2, x1 = h.x + h.w / 2, z0 = h.z - h.d / 2, z1 = h.z + h.d / 2, yt = y + h.h;
      b.box([x0, y, z0], [x1, yt, z1], wall);
      if (h.roof === "flat") {
        b.box([x0 - 0.04, yt, z0 - 0.04], [x1 + 0.04, yt + 0.06, z1 + 0.04], mix3(wall, [0, 0, 0], 0.12));
        // the parapets: the front one a hair proud of the sides, all set into the roof, so no two faces share a plane (N19)
        for (const [a, c] of [[[x0 - 0.046, yt + 0.054, z1 - 0.02], [x1 + 0.046, yt + 0.146, z1 + 0.046]], [[x0 - 0.04, yt + 0.054, z0 - 0.035], [x0 + 0.02, yt + 0.14, z1 - 0.02]], [[x1 - 0.02, yt + 0.054, z0 - 0.035], [x1 + 0.04, yt + 0.14, z1 - 0.02]]] as [V3, V3][]) b.box(a, c, mix3(wall, [0, 0, 0], 0.06));
      } else {
        const r = DOME.radius;
        b.within(move([h.x, yt, h.z]), () => {
          b.lathe([[0, r * 1.02, r * 1.02, 0], [0.12, r * 1.02, r * 1.02, 0]], 18, mix3(wall, [0, 0, 0], 0.08), { capBottom: false });
          b.ellipsoid([0, 0.12, 0], [r, r * 0.95, r], lin(DOME.color), { segs: 18, rings: 9, top: 0, bottom: 90 });
          b.tube([[0, 0.12 + r * 0.95, 0], [0, 0.12 + r * 0.95 + 0.1, 0]], [0.02, 0.0135], 5, lin(DOME.color));
        });
      }
      const front = z1 + 0.006;
      if (h.door) {
        const dw = Math.min(0.22, h.w * 0.22), dh = Math.min(0.42, h.h * 0.5);
        const dx = h.x - h.w * 0.22;
        b.face([[dx - dw / 2, y + 0.04, front], [dx + dw / 2, y + 0.04, front], [dx + dw / 2, y + 0.04 + dh, front], [dx - dw / 2, y + 0.04 + dh, front]], lin("#3a2a1e"), BLACK, null, [0, 0, 1]);
      }
      for (const win of h.windows) {
        const ww = 0.13, wh = 0.17;
        const wx = x0 + h.w * win.u, wy = y + h.h * win.v;
        const quad: V3[] = [[wx - ww / 2, wy - wh / 2, front], [wx + ww / 2, wy - wh / 2, front], [wx + ww / 2, wy + wh / 2, front], [wx - ww / 2, wy + wh / 2, front]];
        if (win.lit) {
          const off = (wi++ * 0.37) % 1;
          b.emitMode = [EMIT.window, off];
          b.face(quad, BLACK, [1.0, 0.62, 0.27], null, [0, 0, 1]);
          b.emitMode = [EMIT.steady, 0];
          glows.push({ c: [wx, wy, front + 0.03], size: 0.32, color: [0.16, 0.09, 0.03], mode: EMIT.window, offset: off });
        } else b.face(quad, lin("#2b231d"), BLACK, null, [0, 0, 1]);
      }
      b.occ([x0, y, z0], [x1, yt + (h.roof === "dome" ? DOME.radius : 0.1), z1]);
    }
    // ---- the palms ----
    for (const [n, pm] of this.L.palms.entries()) {
      const y = hill.raw(pm.x, pm.z) - 0.05;
      const place: V3 = [pm.x, y, pm.z];
      b.begin({ id: `palm-${n + 1}`, name: "a palm tree", place, colors: { trunk: "#5a4632", fronds: "#344b2c" }, group: "palms" }, "bethlehem", KIND.item, place);
      const pts: V3[] = [];
      for (let k = 0; k <= 6; k++) {
        const t = k / 6;
        pts.push([pm.x + pm.lean * t * t, y + pm.h * t, pm.z]);
      }
      b.tube(pts, [0.07, 0.065, 0.06, 0.055, 0.05, 0.045, 0.04], 7, lin("#5a4632"));
      const topP = pts[pts.length - 1]!;
      const frond = lin("#344b2c");
      for (let k = 0; k < 8; k++) {
        const a = (k / 8) * Math.PI * 2 + n * 0.4;
        const dir: V3 = [Math.cos(a), 0, Math.sin(a) * 0.8];
        const Lf = 0.7 + 0.12 * Math.sin(k * 1.7);
        const side = unit(cross(dir, [0, 1, 0]));
        const seg = 5;
        let prevA: V3 | null = null, prevB: V3 | null = null;
        for (let s = 0; s <= seg; s++) {
          const t = s / seg;
          const c = add(topP, [dir[0] * Lf * t, 0.22 * Lf * t - 0.62 * Lf * t * t, dir[2] * Lf * t]);
          const w = 0.11 * Math.sin(Math.PI * Math.min(1, t * 1.05 + 0.05));
          const pa = add(c, scale(side, w)), pb = sub(c, scale(side, w));
          if (prevA && prevB) {
            b.face([prevA, pa, pb], frond, BLACK, null, [0, 1, 0]);
            b.face([prevA, pb, prevB], frond, BLACK, null, [0, 1, 0]);
          }
          prevA = pa;
          prevB = pb;
        }
      }
      b.occ([pm.x - 0.07, y, pm.z - 0.07], [pm.x + 0.07, y + pm.h, pm.z + 0.07]);
    }
  }

  // ---------------------------------------------------------------------------------------------
  // Time
  // ---------------------------------------------------------------------------------------------

  /**
   * Everything at scene time `timeS` (s): what moves on the loop's clock (exactly the same every
   * `loopS`), and, with `nativityArriveS` / `nativityLeaveS`, how far the view has arrived or left
   * (nativityLayout.ts nativityViewAt, ARRIVAL); fully out, nothing is drawn.
   */
  update(timeS: number): void {
    const c = this.config;
    const v = nativityViewAt(timeS, c.arriveS, c.loopS, c.leaveS);
    const ph = loopPhase(v.loopT, c.loopS);
    const m = motionAt(ph, this.L.light);
    const st = this.u.uStage.value;
    STAGES.forEach((s, i) => (st[i] = stageIn(s as keyof typeof ARRIVAL, v.grow, v.part === "leaving")));
    const at = (s: StageName) => st[stageIndex(s)]!;
    this.u.uPhase.value = ph;
    this.u.uStarAngle.value = m.starAngle;
    this.u.uStarScale.value = m.starScale;
    this.u.uStarIn.value = at("star");
    this.u.uStarL.value = m.starLight * at("star");
    this.u.uStarSelf.value = m.starSelf * at("star");
    this.u.uLanternL.value = m.lantern * at("lantern");
    this.u.uMangerL.value = m.manger * at("mangerGlow");
    // the windows light only once the houses are up (and go out first as they sink): their glows do not move with them
    this.u.uTownL.value = smoothstep(0.8, 1, at("bethlehem"));
    this.u.uAngelLift.value = m.angelLift;
    this.u.uWing.value = m.wing;
    this.u.uGraze.value = m.graze;
    this.u.uEar.value = m.ear;
    if (this.L.angelSweep) {
      const pose = angelSweepAt(this.L.angelSweep, ph);
      const r = pose.rot;
      this.u.uAngelRot.value.set(r[0]!, r[1]!, r[2]!, r[3]!, r[4]!, r[5]!, r[6]!, r[7]!, r[8]!);
      this.u.uAngelMove.value.set(...pose.move);
    }
    if (this.L.light && this.angelLightAt) {
      // her own glow and her light come once she is in (and go first as she leaves); her light goes with her
      const g = smoothstep(0.6, 1, at("angel"));
      this.u.uAngelGlow.value = g;
      const a = this.angelLightAt, pv = this.u.uAngelPivot.value;
      const q = new Vector3(a[0], a[1] + m.angelLift, a[2]).sub(pv).applyMatrix3(this.u.uAngelRot.value).add(pv).add(this.u.uAngelMove.value);
      this.u.uALPos.value.copy(q);
      this.u.uALCol.value.set(...this.L.light.angelLight.color).multiplyScalar(g);
      this.angelShelf?.position.copy(q);
    }
    const level = { star: this.u.uStarL.value, lantern: this.u.uLanternL.value, angel: this.u.uAngelGlow.value, manger: this.u.uMangerL.value, town: this.u.uTownL.value };
    for (const s of this.shelfLights) s.light.intensity = s.full * level[s.which];
    this.group.visible = this.shownSetting && v.shown;
  }

  /** Everything of the scene, its lights included, in or out. */
  setShown(shown: boolean): void {
    this.shownSetting = shown;
    this.group.visible = shown;
    this.info.shown = shown;
  }

  describe(): NativityDescription {
    return { ...this.info, triangles: { ...this.info.triangles }, items: this.info.items.map((i) => ({ ...i, ...(i.bands ? { bands: i.bands.map((x) => ({ min: [...x.min] as V3, max: [...x.max] as V3 })) } : {}) })) };
  }

  dispose(): void {
    this.owned.forEach((r) => r.dispose());
  }
}
