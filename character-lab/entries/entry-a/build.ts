/**
 * Builds the skeleton and the three skinned geometries (body, halo shell, face shell) from the
 * signed-distance parts. Everything is built in design centimetres and then fitted: one uniform
 * scale and a vertical shift so the body is exactly `targetHeight` tall with its lowest point at
 * `HOVER_CM`.
 */
import { Bone, BufferGeometry, Color, Float32BufferAttribute, Group, Skeleton, Uint16BufferAttribute, Uint32BufferAttribute } from "three";
import {
  BODY_CELL,
  BONE_AT,
  CHEST,
  DESIGN_HEIGHT,
  EAR,
  EYE,
  HALO_CELL,
  HOVER_CM,
  MUZZLE,
  NOSE,
  PALETTE,
  TAIL_POINTS,
  type V3,
} from "./design";
import { surfaceNets, type RawMesh } from "./mesher";
import {
  add,
  buildParts,
  cross,
  dot,
  earFrame,
  gradient,
  haloField,
  len,
  lerp3,
  makeField,
  mirror,
  norm,
  scale3,
  skinWeights,
  sub,
  type Dist,
  type Part,
} from "./sdf";

/** Bones in hierarchy order (parents first): name and parent. */
export const BONE_ORDER: ReadonlyArray<[string, string | null]> = [
  ["root", null],
  ["body_1", "root"],
  ["body_2", "body_1"],
  ["body_3", "body_2"],
  ["head", "body_3"],
  ["ear_l", "head"],
  ["ear_r", "head"],
  ["lid_l", "head"],
  ["eye_l", "lid_l"],
  ["pupil_l", "eye_l"],
  ["lid_r", "head"],
  ["eye_r", "lid_r"],
  ["pupil_r", "eye_r"],
  ["leg_l", "body_2"],
  ["paw_l", "leg_l"],
  ["leg_r", "body_2"],
  ["paw_r", "leg_r"],
  ["tail_1", "body_1"],
  ["tail_2", "tail_1"],
  ["tail_3", "tail_2"],
  ["tail_4", "tail_3"],
  ["tail_5", "tail_4"],
  ["tail_6", "tail_5"],
];

export interface EyeInfo {
  /** Where the eye centre meets the uncarved head surface. */
  s: V3;
  /** Lens centre (design cm). */
  c: V3;
  /** Socket axis: the head normal at the eye. */
  n: V3;
  /** Rest gaze direction. */
  g: V3;
}

export interface BuiltCat {
  root: Group;
  skeleton: Skeleton;
  bones: Map<string, Bone>;
  body: BufferGeometry;
  halo: BufferGeometry;
  face: BufferGeometry;
  /** Design cm → world cm scale. */
  unit: number;
  /** Bind-pose body vertices for the floor guard (root space). */
  floor: { positions: Float32Array; index: Uint16Array; weight: Float32Array };
}

const SEGMENTS = 28;

function colorOf(hex: string): [number, number, number] {
  const c = new Color(hex);
  return [c.r, c.g, c.b];
}
const mix3 = (a: number[], b: number[], t: number): [number, number, number] => [
  a[0]! + (b[0]! - a[0]!) * t,
  a[1]! + (b[1]! - a[1]!) * t,
  a[2]! + (b[2]! - a[2]!) * t,
];
const smooth = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/** March from `from` along `dir` until the field turns negative; returns the surface point. */
function raycast(f: Dist, from: V3, dir: V3): V3 {
  let t = 0;
  let prev = f(from[0], from[1], from[2]);
  for (let i = 0; i < 400; i++) {
    const step = Math.max(0.004, prev * 0.8);
    const tn = t + step;
    const p = add(from, scale3(dir, tn));
    const v = f(p[0], p[1], p[2]);
    if (v < 0) {
      let lo = t, hi = tn;
      for (let k = 0; k < 30; k++) {
        const mid = (lo + hi) / 2;
        const q = add(from, scale3(dir, mid));
        if (f(q[0], q[1], q[2]) < 0) hi = mid;
        else lo = mid;
      }
      return add(from, scale3(dir, (lo + hi) / 2));
    }
    t = tn;
    prev = v;
  }
  throw new Error("raycast missed the head");
}

function normalAt(f: Dist, p: V3): V3 {
  const g = [0, 0, 0];
  gradient(f, p[0], p[1], p[2], g);
  return [g[0]!, g[1]!, g[2]!];
}

function eyeBasis(n: V3): { e1: V3; e2: V3 } {
  const e1 = norm(sub([1, 0, 0], scale3(n, n[0])));
  const e2 = cross(n, e1);
  return { e1, e2 };
}

function dirOnLens(n: V3, e1: V3, e2: V3, theta: number, phi: number): V3 {
  const s = Math.sin(theta);
  return add(scale3(n, Math.cos(theta)), add(scale3(e1, s * Math.cos(phi)), scale3(e2, s * Math.sin(phi))));
}

/**
 * Places one eye: the socket axis is the head normal at the design point; the lens (a sphere of
 * radius `lensRadius`) is sunk just deep enough that its rim, at the socket radius, is below the
 * head surface in every direction. The socket (carved by `socketPart`) then exposes a clean circle.
 */
function placeEye(f: Dist, side: 1 | -1): EyeInfo {
  const s = raycast(f, [EYE.x * side, EYE.y, 4], [0, 0, -1]);
  const n = normalAt(f, s);
  const { e1, e2 } = eyeBasis(n);
  const R = EYE.lensRadius, r = EYE.radius * EYE.socketScale;
  let minH = Infinity;
  for (let q = 0; q < SEGMENTS; q++) {
    const phi = (q / SEGMENTS) * Math.PI * 2;
    const off = add(scale3(e1, r * Math.cos(phi)), scale3(e2, r * Math.sin(phi)));
    const hit = raycast(f, add(add(s, off), scale3(n, 1)), scale3(n, -1));
    minH = Math.min(minH, dot(sub(hit, s), n));
  }
  const lensDrop = Math.sqrt(R * R - r * r) - R;
  const bulge = Math.min(EYE.maxBulge, minH - EYE.socketMargin - lensDrop);
  const c = sub(s, scale3(n, R - bulge));
  const g = norm(lerp3(n, [0, 0, 1], EYE.gazeForward));
  return { s, c, n, g };
}

/** The socket: inside the eye's cylinder, in front of the lens centre, outside the lens sphere. */
function socketPart(e: EyeInfo): Part {
  const R = EYE.lensRadius - EYE.socketFloor;
  const r = EYE.radius * EYE.socketScale;
  const { c, n } = e;
  return {
    name: "eye_socket",
    bone: "head",
    blend: EYE.socketBlend,
    soft: 0.1,
    subtract: true,
    d: (x, y, z) => {
      const dx = x - c[0], dy = y - c[1], dz = z - c[2];
      const along = dx * n[0] + dy * n[1] + dz * n[2];
      const radial = Math.hypot(dx - n[0] * along, dy - n[1] * along, dz - n[2] * along);
      return Math.max(radial - r, R - Math.hypot(dx, dy, dz), -along);
    },
    bc: e.s,
    br: r + 0.4,
  };
}

// ── Geometry assembly ───────────────────────────────────────────────────────────────────────────

class GeoBuilder {
  pos: number[] = [];
  nor: number[] = [];
  col: number[] = [];
  glow: number[] = [];
  si: number[] = [];
  sw: number[] = [];
  idx: number[] = [];
  get count(): number {
    return this.pos.length / 3;
  }
  vertex(p: V3, n: V3, color: number[], glow: number[] | null, bones: number[], weights: number[]): number {
    this.pos.push(p[0], p[1], p[2]);
    this.nor.push(n[0], n[1], n[2]);
    this.col.push(color[0]!, color[1]!, color[2]!);
    if (glow) this.glow.push(glow[0]!, glow[1]!, glow[2]!);
    this.si.push(bones[0]!, bones[1]!, bones[2]!, bones[3]!);
    this.sw.push(weights[0]!, weights[1]!, weights[2]!, weights[3]!);
    return this.count - 1;
  }
  geometry(fit: (p: V3) => V3): BufferGeometry {
    const g = new BufferGeometry();
    const pos = new Float32Array(this.pos.length);
    for (let i = 0; i < this.count; i++) {
      const q = fit([this.pos[i * 3]!, this.pos[i * 3 + 1]!, this.pos[i * 3 + 2]!]);
      pos[i * 3] = q[0];
      pos[i * 3 + 1] = q[1];
      pos[i * 3 + 2] = q[2];
    }
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setAttribute("normal", new Float32BufferAttribute(this.nor, 3));
    g.setAttribute("color", new Float32BufferAttribute(this.col, 3));
    if (this.glow.length) g.setAttribute("aGlow", new Float32BufferAttribute(this.glow, 3));
    g.setAttribute("skinIndex", new Uint16BufferAttribute(this.si, 4));
    g.setAttribute("skinWeight", new Float32BufferAttribute(this.sw, 4));
    g.setIndex(this.count > 65535 ? new Uint32BufferAttribute(this.idx, 1) : new Uint16BufferAttribute(this.idx, 1));
    return g;
  }
}

function partBounds(parts: Part[], pad: number): { min: V3; max: V3 } {
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  for (const p of parts) {
    if (p.subtract) continue;
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a]!, p.bc[a]! - p.br - pad);
      max[a] = Math.max(max[a]!, p.bc[a]! + p.br + pad);
    }
  }
  return { min, max };
}

export function buildCat(targetHeight: number): BuiltCat {
  const parts = buildParts();
  const uncarved = makeField(parts);
  const eyes = { l: placeEye(uncarved, 1), r: placeEye(uncarved, -1) };
  parts.push(socketPart(eyes.l), socketPart(eyes.r));
  const field = makeField(parts);
  const boneIndex = new Map<string, number>(BONE_ORDER.map(([name], i) => [name, i]));

  // ── Mesh the body ──
  const box = partBounds(parts, 2 * BODY_CELL);
  const raw: RawMesh = surfaceNets(field, box.min, box.max, BODY_CELL);
  let minY = Infinity, maxY = -Infinity;
  for (let i = 1; i < raw.positions.length; i += 3) {
    minY = Math.min(minY, raw.positions[i]!);
    maxY = Math.max(maxY, raw.positions[i]!);
  }
  const k = DESIGN_HEIGHT / (maxY - minY);
  const s = targetHeight / DESIGN_HEIGHT;
  const unit = k * s;
  const shiftY = (HOVER_CM - k * minY) * s;
  const fit = (p: V3): V3 => [p[0] * unit, p[1] * unit + shiftY, p[2] * unit];

  // ── Bones ──
  const at = new Map<string, V3>();
  for (const [name, v] of Object.entries(BONE_AT)) {
    at.set(name, v);
    if (name.endsWith("_l")) at.set(name.slice(0, -2) + "_r", mirror(v));
  }
  for (const side of ["l", "r"] as const) {
    const e = eyes[side];
    at.set(`lid_${side}`, e.c);
    at.set(`eye_${side}`, e.c);
    at.set(`pupil_${side}`, add(e.c, scale3(e.g, EYE.lensRadius + EYE.pupilLift)));
  }
  TAIL_POINTS.slice(0, 6).forEach((p, i) => at.set(`tail_${i + 1}`, p));

  const root = new Group();
  root.name = "entry-a-ghost-cat";
  const bones = new Map<string, Bone>();
  const ordered: Bone[] = [];
  for (const [name, parent] of BONE_ORDER) {
    const bone = new Bone();
    bone.name = name;
    // The root bone sits at the origin; every other bone is placed from fitted absolute positions.
    const p = name === "root" ? ([0, 0, 0] as V3) : fit(at.get(name)!);
    const pp = parent && parent !== "root" ? fit(at.get(parent)!) : ([0, 0, 0] as V3);
    bone.position.set(p[0] - pp[0], p[1] - pp[1], p[2] - pp[2]);
    (parent ? bones.get(parent)! : root).add(bone);
    bones.set(name, bone);
    ordered.push(bone);
  }
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(ordered);

  // ── Body attributes ──
  const C = {
    albedo: colorOf(PALETTE.bodyAlbedo),
    glow: colorOf(PALETTE.bodyGlow),
    innerEar: colorOf(PALETTE.innerEar),
    innerEarGlow: colorOf(PALETTE.innerEarGlow),
    pale: colorOf(PALETTE.pale),
    paleGlow: colorOf(PALETTE.paleGlow),
    liner: colorOf(PALETTE.eyeliner),
    linerGlow: colorOf(PALETTE.eyelinerGlow),
    tailTip: colorOf(PALETTE.tailTipGlow),
  };
  const ears = { l: earFrame(1), r: earFrame(-1) };
  const body = new GeoBuilder();
  const bi = [0, 0, 0, 0];
  const bw = [0, 0, 0, 0];
  const nv = raw.positions.length / 3;
  for (let v = 0; v < nv; v++) {
    const p: V3 = [raw.positions[v * 3]!, raw.positions[v * 3 + 1]!, raw.positions[v * 3 + 2]!];
    const n: V3 = [raw.normals[v * 3]!, raw.normals[v * 3 + 1]!, raw.normals[v * 3 + 2]!];
    skinWeights(parts, boneIndex, p[0], p[1], p[2], bi, bw);
    const weightOf = (name: string) => {
      const b = boneIndex.get(name);
      let w = 0;
      for (let q = 0; q < 4; q++) if (bi[q] === b) w += bw[q]!;
      return w;
    };
    let albedo: number[] = C.albedo;
    let glow: number[] = C.glow;

    // pale muzzle and chest blaze
    const mz = Math.hypot((p[0] - MUZZLE.c[0]) / 0.66, (p[1] - (MUZZLE.c[1] - 0.04)) / 0.42, (p[2] - (MUZZLE.c[2] + 0.1)) / 0.5);
    const blaze =
      (1 - smooth(0.7, 1.15, Math.hypot((p[0] - 0.1) / 0.5, (p[1] - 2.7) / 0.8, (p[2] - (CHEST.c[2] + 0.8)) / 0.7))) * smooth(0.2, 0.5, n[2]);
    const pale = Math.max(1 - smooth(0.75, 1.1, mz), blaze * 0.8);
    // mittens: front paws and the bottom of the forelegs
    const mitten = Math.max(weightOf("paw_l"), weightOf("paw_r")) * 0.9 + (Math.max(weightOf("leg_l"), weightOf("leg_r")) > 0.5 ? 1 - smooth(0.8, 1.15, p[1]) : 0);
    const paleAll = Math.min(1, Math.max(pale, mitten));
    albedo = mix3(albedo, C.pale, paleAll);
    glow = mix3(glow, C.paleGlow, paleAll);

    // inner ears
    for (const side of ["l", "r"] as const) {
      const fr = ears[side];
      const ew = weightOf(`ear_${side}`);
      if (ew < 0.3) continue;
      const d = sub(p, fr.base);
      const t = dot(d, fr.u) / fr.length;
      const across = Math.abs(dot(d, fr.v));
      const hw = EAR.baseHalfWidth + (EAR.tipRadius - EAR.baseHalfWidth) * t;
      const inner =
        smooth(0.22, 0.38, t) * (1 - smooth(0.8, 0.92, t)) * (1 - smooth(0.5, 0.7, across / Math.max(0.05, hw))) * smooth(0.25, 0.55, dot(n, fr.w)) * smooth(0.3, 0.7, ew);
      albedo = mix3(albedo, C.innerEar, inner);
      glow = mix3(glow, C.innerEarGlow, inner);
    }

    // the carved socket (below the uncarved head surface) is dark, so the eye's outline follows
    // the socket's geometric rim instead of a soft colour ring
    const carved = smooth(-0.004, -0.03, uncarved(p[0], p[1], p[2]));
    if (carved > 0) {
      albedo = mix3(albedo, C.liner, carved);
      glow = mix3(glow, C.linerGlow, carved);
    }

    // brighter tail tip
    const tip = weightOf("tail_6") * smooth(2.9, 3.4, p[1]);
    glow = mix3(glow, C.tailTip, tip);

    body.vertex(p, n, albedo, glow, bi, bw);
  }
  body.idx = raw.indices;
  const bodyGeometry = body.geometry(fit);

  // floor guard data
  const fp = bodyGeometry.getAttribute("position");
  const floor = {
    positions: new Float32Array(fp.array as ArrayLike<number>),
    index: new Uint16Array(body.si),
    weight: new Float32Array(body.sw),
  };

  // ── Halo shell ──
  const hf = haloField(parts);
  const hbox = partBounds(parts, 2 * HALO_CELL + 0.4);
  const hraw = surfaceNets(hf, hbox.min, hbox.max, HALO_CELL);
  const halo = new GeoBuilder();
  for (let v = 0; v < hraw.positions.length / 3; v++) {
    const p: V3 = [hraw.positions[v * 3]!, hraw.positions[v * 3 + 1]!, hraw.positions[v * 3 + 2]!];
    const n: V3 = [hraw.normals[v * 3]!, hraw.normals[v * 3 + 1]!, hraw.normals[v * 3 + 2]!];
    skinWeights(parts, boneIndex, p[0], p[1], p[2], bi, bw);
    halo.vertex(p, n, [1, 1, 1], null, bi, bw);
  }
  halo.idx = hraw.indices;
  const haloGeometry = halo.geometry(fit);

  // ── Face shell: lenses, pupils, catchlights, nose ──
  const face = new GeoBuilder();
  for (const side of ["l", "r"] as const) {
    buildEye(face, eyes[side], boneIndex.get(`lid_${side}`)!, boneIndex.get(`pupil_${side}`)!);
    buildEyeliner(face, uncarved, eyes[side], boneIndex.get("head")!);
  }
  buildNose(face, field, boneIndex.get("head")!);
  const faceGeometry = face.geometry(fit);

  return { root, skeleton, bones, body: bodyGeometry, halo: haloGeometry, face: faceGeometry, unit, floor };
}

// ── Eye and nose geometry ───────────────────────────────────────────────────────────────────────

const IRIS_STOPS: Array<[number, string]> = [
  [0, PALETTE.irisCore],
  [0.42, PALETTE.irisMid],
  [0.8, PALETTE.irisOuter],
  [0.93, PALETTE.irisRim],
  [1.0, PALETTE.irisEdge],
];
const IRIS = IRIS_STOPS.map(([t, hex]) => [t, colorOf(hex)] as const);
function irisColor(rho: number): number[] {
  for (let i = 1; i < IRIS.length; i++) {
    const [t1, c1] = IRIS[i]!;
    const [t0, c0] = IRIS[i - 1]!;
    if (rho <= t1) return mix3(c0, c1, (rho - t0) / (t1 - t0));
  }
  return IRIS[IRIS.length - 1]![1];
}

function buildEye(g: GeoBuilder, e: EyeInfo, lidBone: number, pupilBone: number): void {
  const R = EYE.lensRadius;
  const { e1, e2 } = eyeBasis(e.n);
  const rigid = (b: number) => [[b, 0, 0, 0], [1, 0, 0, 0]] as const;
  const [lb, lw] = rigid(lidBone);
  // Lens: rings in rho = angle / visible angle.
  const rings = [0, 0.18, 0.36, 0.52, 0.66, 0.78, 0.87, 0.93, 0.97, 1.0, 1.1, EYE.socketScale * (1 + EYE.lensOverrun)];
  const centre = g.vertex(add(e.c, scale3(e.n, R)), e.n, irisColor(0), null, [...lb], [...lw]);
  const ringStart: number[] = [];
  for (let r = 1; r < rings.length; r++) {
    ringStart.push(g.count);
    for (let sgi = 0; sgi < SEGMENTS; sgi++) {
      const phi = (sgi / SEGMENTS) * Math.PI * 2;
      const th = Math.asin(Math.min(0.98, (rings[r]! * EYE.radius) / R));
      const d = dirOnLens(e.n, e1, e2, th, phi);
      g.vertex(add(e.c, scale3(d, R)), d, irisColor(rings[r]!), null, [...lb], [...lw]);
    }
  }
  for (let sgi = 0; sgi < SEGMENTS; sgi++) {
    const a = ringStart[0]! + sgi, b = ringStart[0]! + ((sgi + 1) % SEGMENTS);
    g.idx.push(centre, a, b);
  }
  for (let r = 0; r < ringStart.length - 1; r++) {
    for (let sgi = 0; sgi < SEGMENTS; sgi++) {
      const a = ringStart[r]! + sgi, b = ringStart[r]! + ((sgi + 1) % SEGMENTS);
      const c = ringStart[r + 1]! + sgi, d = ringStart[r + 1]! + ((sgi + 1) % SEGMENTS);
      g.idx.push(a, c, d, a, d, b);
    }
  }

  // Pupil: a vertical vesica on a sphere just above the lens, around the rest gaze direction.
  const pupilColor = colorOf(PALETTE.pupil);
  const [pb, pw] = rigid(pupilBone);
  const t1 = norm(sub([1, 0, 0], scale3(e.g, e.g[0])));
  const t2 = cross(e.g, t1);
  const rows = 10, cols = 6;
  const base = g.count;
  const pr = R + EYE.pupilLift;
  for (let j = 0; j <= rows; j++) {
    const vy = -1 + (2 * j) / rows;
    const width = Math.pow(Math.max(0, 1 - vy * vy), 0.7);
    for (let i = 0; i <= cols; i++) {
      const ux = (-1 + (2 * i) / cols) * width;
      const d = norm(add(e.g, add(scale3(t1, Math.tan((ux * EYE.pupilHalfWidth) / R)), scale3(t2, Math.tan((vy * EYE.pupilHalfHeight) / R)))));
      g.vertex(add(e.c, scale3(d, pr)), d, pupilColor, null, [...pb], [...pw]);
    }
  }
  for (let j = 0; j < rows; j++)
    for (let i = 0; i < cols; i++) {
      const a = base + j * (cols + 1) + i, b = a + 1, c = a + cols + 1, d = c + 1;
      g.idx.push(a, b, d, a, d, c);
    }

  // Catchlight: small disc toward the stage key light (upper left as seen from the front).
  const white = colorOf(PALETTE.catchlight).map((v) => v * 1.3);
  const gc = norm(add(e.n, add(scale3(e1, EYE.catchSide), scale3(e2, EYE.catchUp))));
  const c1 = norm(sub([1, 0, 0], scale3(gc, gc[0])));
  const c2 = cross(gc, c1);
  const cr = R + EYE.catchLift;
  const cc = g.vertex(add(e.c, scale3(gc, cr)), gc, white, null, [...lb], [...lw]);
  const cs = g.count;
  const n = 14;
  for (let q = 0; q < n; q++) {
    const a = (q / n) * Math.PI * 2;
    const d = norm(add(gc, add(scale3(c1, Math.cos(a) * EYE.catchRadius), scale3(c2, Math.sin(a) * EYE.catchRadius * 1.1))));
    g.vertex(add(e.c, scale3(d, cr)), d, white, null, [...lb], [...lw]);
  }
  for (let q = 0; q < n; q++) g.idx.push(cc, cs + q, cs + ((q + 1) % n));
}

/**
 * A thin dark ring lying on the true (uncarved) head surface around the socket, so the eye's
 * outline is a clean circle rather than the body mesh's ragged socket rim.
 */
function buildEyeliner(g: GeoBuilder, f: Dist, e: EyeInfo, headBone: number): void {
  const { e1, e2 } = eyeBasis(e.n);
  const color = colorOf(PALETTE.eyeliner);
  const bones = [headBone, 0, 0, 0];
  const weights = [1, 0, 0, 0];
  const radii = [EYE.radius * EYE.linerInner, EYE.radius * EYE.socketScale * EYE.linerOuter];
  const start = g.count;
  for (const r of radii) {
    for (let q = 0; q < SEGMENTS; q++) {
      const phi = (q / SEGMENTS) * Math.PI * 2;
      const off = add(scale3(e1, r * Math.cos(phi)), scale3(e2, r * Math.sin(phi)));
      const hit = raycast(f, add(add(e.s, off), scale3(e.n, 1)), scale3(e.n, -1));
      const nn = normalAt(f, hit);
      g.vertex(add(hit, scale3(nn, EYE.linerLift)), nn, color, null, bones, weights);
    }
  }
  for (let q = 0; q < SEGMENTS; q++) {
    const a = start + q, b = start + ((q + 1) % SEGMENTS);
    const c = a + SEGMENTS, d = b + SEGMENTS;
    g.idx.push(a, c, d, a, d, b);
  }
}

function buildNose(g: GeoBuilder, f: Dist, headBone: number): void {
  const s0 = raycast(f, [0, NOSE.y, 4], [0, 0, -1]);
  const n = normalAt(f, s0);
  const up = norm(sub([0, 1, 0], scale3(n, n[1])));
  const right = cross(up, n);
  const color = colorOf(PALETTE.nose);
  const bones = [headBone, 0, 0, 0];
  const weights = [1, 0, 0, 0];
  // Rounded triangle outline: point down.
  const corners: Array<[number, number]> = [
    [-NOSE.halfWidth, NOSE.top],
    [NOSE.halfWidth, NOSE.top],
    [0, -NOSE.bottom],
  ];
  const outline: Array<[number, number]> = [];
  const per = 8;
  for (let c = 0; c < 3; c++) {
    const a = corners[c]!, b = corners[(c + 1) % 3]!;
    for (let q = 0; q < per; q++) {
      const t = q / per;
      outline.push([a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]);
    }
  }
  // soften: average with neighbours twice
  for (let pass = 0; pass < 3; pass++) {
    const copy = outline.map((p) => [p[0], p[1]] as [number, number]);
    for (let q = 0; q < outline.length; q++) {
      const pa = copy[(q + outline.length - 1) % outline.length]!, pb = copy[(q + 1) % outline.length]!, pc = copy[q]!;
      outline[q] = [(pa[0] + 2 * pc[0] + pb[0]) / 4, (pa[1] + 2 * pc[1] + pb[1]) / 4];
    }
  }
  const project = (u: number, v: number, lift: number): V3 => {
    const from = add(add(s0, add(scale3(right, u), scale3(up, v))), scale3(n, 1));
    const hit = raycast(f, from, scale3(n, -1));
    return add(hit, scale3(n, lift));
  };
  const centre = g.vertex(project(0, 0.01, NOSE.lift + 0.02), n, color.map((v) => v * 1.1), null, bones, weights);
  const start = g.count;
  for (const [u, v] of outline) g.vertex(project(u, v, NOSE.lift), n, color, null, bones, weights);
  // the outline runs clockwise in (right, up), so wind the fan the other way to face out
  for (let q = 0; q < outline.length; q++) g.idx.push(centre, start + ((q + 1) % outline.length), start + q);
}
