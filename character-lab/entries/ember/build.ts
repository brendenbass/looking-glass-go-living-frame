/**
 * Builds Ember's surfaces from the primitives in `design.ts`: one closed body surface for the whole
 * cat (so nothing has a seam), glow shells per part, and the soft pools of light on the board. Skin
 * weights and tints come from the same primitives that make the surface: rigid on the skull, the
 * chest and the paws, and smooth quadratic B-spline weights along the spine, the legs and the tail,
 * so every bend is a curve and never a crease.
 *
 * `buildRaw()` works in design centimetres; `assemble(raw, k)` scales it to the target height and
 * makes the bones (bind pose: standing, identity rotations) and the two geometries.
 */
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Skeleton, Uint16BufferAttribute, Uint32BufferAttribute } from "three";
import { BONES, CARVES, EMBER, MESH, PRIMS, TAIL_DIR, TAIL_SEGMENTS, tailPoint, type Group as PartGroup, type PrimDef, type V3 } from "./design";
import { Field, polygonise, type RawMesh } from "./sdf";

const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a: number, b: number, x: number) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A convex stand-in for one primitive end, used to keep the body above the board. */
export interface FloorProxy {
  bone: number;
  /** Centre in the bone's bind frame (offset from the bone's bind position), cm. */
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

/** A soft pool of light on the board under one part of the cat. */
interface PoolDef {
  bone: string;
  /** Anchor in design space (bind pose). */
  at: V3;
  radius: number;
  strength: number;
  ember: number;
}

const POOLS: PoolDef[] = [
  { bone: "body_3", at: [0, 2.5, 0.7], radius: 3.0, strength: 0.62, ember: 0 },
  { bone: "body_1", at: [0, 2.3, -1.0], radius: 2.8, strength: 0.58, ember: 0 },
  { bone: "paw_l", at: [0.62, 0, 1.0], radius: 1.05, strength: 0.42, ember: 0 },
  { bone: "paw_r", at: [-0.62, 0, 1.0], radius: 1.05, strength: 0.42, ember: 0 },
  { bone: "hind_paw_l", at: [0.74, 0, -1.0], radius: 1.05, strength: 0.42, ember: 0 },
  { bone: "hind_paw_r", at: [-0.74, 0, -1.0], radius: 1.05, strength: 0.42, ember: 0 },
  { bone: `tail_${TAIL_SEGMENTS}`, at: tailPoint(TAIL_SEGMENTS - 0.2), radius: 1.7, strength: 0.85, ember: 1 },
  { bone: `tail_${Math.round(TAIL_SEGMENTS / 2)}`, at: tailPoint(TAIL_SEGMENTS / 2 - 0.5), radius: 1.3, strength: 0.35, ember: 0.2 },
  { bone: "head", at: [0, 4.0, 1.5], radius: 2.2, strength: 0.4, ember: 0 },
];

/** Skin weights and tints at a point, from the primitives of one field. */
class Skinner {
  readonly outIndex = new Uint16Array(4);
  readonly outWeight = new Float32Array(4);
  face = 0;
  ember = 0;
  ear = 0;
  earT = 0;
  earSide = 0;
  paw = 0;
  /** Where along its limb or the tail this point is (0 root … 1 tip); 1 away from any chain. */
  chainS = 1;
  private readonly d: Float64Array;
  private readonly t: Float64Array;
  private readonly acc: Float64Array;
  private readonly bone: Int32Array;
  private readonly prev: Int32Array;
  private readonly next: Int32Array;
  /** Body only: the bones of each front leg, and the chest they share (see `weigh`). */
  private readonly frontL: number[] = [];
  private readonly frontR: number[] = [];
  private readonly chest: number = -1;

  constructor(private readonly field: Field, index: Map<string, number>, bones: number, shareFront = false) {
    const n = field.count;
    this.d = new Float64Array(n);
    this.t = new Float64Array(n);
    this.acc = new Float64Array(bones);
    const find = (name: string | undefined) => (name === undefined ? -1 : (index.get(name) ?? -1));
    this.bone = Int32Array.from(field.prims, (p) => find(p.bone));
    this.prev = Int32Array.from(field.prims, (p) => find(p.prev));
    this.next = Int32Array.from(field.prims, (p) => find(p.next));
    if (shareFront) {
      this.frontL = ["arm_l", "forearm_l", "paw_l"].map(find).filter((b) => b >= 0);
      this.frontR = ["arm_r", "forearm_r", "paw_r"].map(find).filter((b) => b >= 0);
      this.chest = find("body_3");
    }
  }

  weigh(x: number, y: number, z: number): void {
    const { field, d, t, acc } = this;
    const prims = field.prims;
    let dmin = Infinity;
    for (let i = 0; i < field.count; i++) {
      d[i] = field.dist(i, x, y, z);
      t[i] = field.lastT;
      if (d[i]! < dmin) dmin = d[i]!;
    }
    acc.fill(0);
    let total = 0, face = 0, ember = 0, ear = 0, earBest = 0, paw = 0, chainS = 0, chainW = 0, pawBest = 0, pawBone = -1;
    for (let i = 0; i < field.count; i++) {
      const prim = prims[i]!;
      let a = 1 - (d[i]! - dmin) / prim.soft;
      if (a <= 0) continue;
      a = a * a * (3 - 2 * a);
      const ti = t[i]!;
      if (prim.shape === "cone" && (this.prev[i]! >= 0 || this.next[i]! >= 0)) {
        // quadratic B-spline weights along a chain: C1 across every joint
        let own = 0.75 - (ti - 0.5) * (ti - 0.5);
        const wp = 0.5 * (1 - ti) * (1 - ti);
        const wn = 0.5 * ti * ti;
        if (this.prev[i]! >= 0) acc[this.prev[i]!]! += a * wp;
        else own += wp;
        if (this.next[i]! >= 0) acc[this.next[i]!]! += a * wn;
        else own += wn;
        acc[this.bone[i]!]! += a * own;
      } else {
        acc[this.bone[i]!]! += a;
      }
      total += a;
      const s = prim.s0 !== undefined ? prim.s0 + ((prim.s1 ?? prim.s0) - prim.s0) * ti : prim.tag === "paw" ? 1 : -1;
      if (s >= 0) {
        chainS += a * s;
        chainW += a;
      }
      if (prim.tag === "skull" || prim.tag === "face") face += a;
      else if (prim.tag === "tail") ember += a * (EMBER.tailBase + (1 - EMBER.tailBase) * ss(EMBER.tailFrom, EMBER.tailTo, s)) * ss(0.02, 0.2, s);
      else if (prim.tag === "paw") {
        paw += a;
        if (a > pawBest) {
          pawBest = a;
          pawBone = this.bone[i]!;
        }
      } else if (prim.tag === "leg") paw += a * ss(0.6, 0.95, s) * 0.6;
      else if (prim.tag === "ear_l" || prim.tag === "ear_r") {
        ear += a;
        if (a > earBest) {
          earBest = a;
          const ax = prim.a[0] + (prim.b[0] - prim.a[0]) * ti;
          this.earT = ti;
          this.earSide = Math.abs(x - ax) / (prim.ra + (prim.rb - prim.ra) * ti);
        }
      }
    }
    this.face = face / total;
    this.ember = ember / total;
    this.ear = ear / total;
    this.paw = paw / total;
    this.chainS = chainW > 0 ? chainS / chainW : 1;

    // Soles are rigid with their paw: a planted paw must not be pulled through the floor.
    if (pawBone >= 0 && y < MESH.soleBlendAbove) {
      const keep = ss(MESH.soleRigidBelow, MESH.soleBlendAbove, y);
      let moved = 0;
      for (let b = 0; b < acc.length; b++) {
        if (b === pawBone || acc[b] === 0) continue;
        moved += acc[b]! * (1 - keep);
        acc[b] = acc[b]! * keep;
      }
      acc[pawBone] = acc[pawBone]! + moved;
    }

    // Under the chest the two elbows are joined (the chest's fillet, and the mesh between them):
    // skin there that both front legs claim follows the chest, so a raised paw cannot drag it up
    // and fold it (it showed as a dark streak under the chest during the wave).
    if (this.chest >= 0) {
      let l = 0, r = 0;
      for (const b of this.frontL) l += acc[b]!;
      for (const b of this.frontR) r += acc[b]!;
      const both = Math.max(l, r) > 0 ? Math.min(l, r) / Math.max(l, r) : 0;
      const give = ss(0.04, 0.3, both);
      if (give > 0) {
        let moved = 0;
        for (const b of [...this.frontL, ...this.frontR]) {
          moved += acc[b]! * give;
          acc[b] = acc[b]! * (1 - give);
        }
        acc[this.chest] = acc[this.chest]! + moved;
      }
    }

    // Four strongest bones, small shares dropped, normalised.
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      let best = -1;
      let bestW = 0.02 * total;
      for (let b = 0; b < acc.length; b++) {
        if (acc[b]! > bestW) {
          bestW = acc[b]!;
          best = b;
        }
      }
      if (best < 0) {
        this.outIndex[k] = 0;
        this.outWeight[k] = 0;
      } else {
        this.outIndex[k] = best;
        this.outWeight[k] = bestW;
        sum += bestW;
        acc[best] = 0;
      }
    }
    for (let k = 0; k < 4; k++) this.outWeight[k] = this.outWeight[k]! / sum;
  }
}

/** One surface's attribute arrays (design centimetres until `assemble`). */
export interface SurfaceArrays {
  position: number[];
  normal: number[];
  skinIndex: number[];
  skinWeight: number[];
  /** Body: ember, inner ear, face mask, paw. Halo: strength, ember, layer, kind (0 shell, 1 pool). */
  tint: number[];
  index: number[];
}

const newArrays = (): SurfaceArrays => ({ position: [], normal: [], skinIndex: [], skinWeight: [], tint: [], index: [] });

export interface RawCat {
  body: SurfaceArrays;
  halo: SurfaceArrays;
  /** Halo only: quad corner offsets of the floor pools (cm, x and z), zero for shells. */
  haloCorner: number[];
  boneNames: string[];
  boneIndex: Map<string, number>;
  /** Bind position of each bone (design cm, absolute). */
  bind: Float64Array;
  parent: Int32Array;
  proxies: FloorProxy[];
}

/**
 * Polygonises on a grid pitched about x by `angle`, so that the tail's bind axis is a grid axis.
 * Surface nets put one ring of vertices in every grid layer a tube passes through. With the tube
 * along the grid the rings are square to it and line up from layer to layer, so the tail's facets
 * run its whole length; on a grid it crosses at a slant they are slanted rings, which the rim
 * light showed as faint bands across the tail.
 */
function polygoniseTilted(field: Field, iso: number, cell: number, angle: number, shell = false): RawMesh {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  // bounds on the tilted grid, from each primitive's bounding spheres
  const min: [number, number, number] = [Infinity, Infinity, Infinity];
  const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
  const grow = (at: V3, r: number): void => {
    const q = [at[0], c * at[1] + s * at[2], -s * at[1] + c * at[2]];
    for (let a = 0; a < 3; a++) {
      min[a] = Math.min(min[a]!, q[a]! - r);
      max[a] = Math.max(max[a]!, q[a]! + r);
    }
  };
  for (const prim of field.prims) {
    if (prim.shape === "ellipsoid") grow(prim.a, Math.max(prim.b[0], prim.b[1], prim.b[2]));
    else {
      grow(prim.a, prim.ra);
      grow(prim.b, prim.rb);
    }
  }
  const tilted = {
    bounds: () => ({ min, max }),
    value: (x: number, y: number, z: number): number => field.value(x, c * y - s * z, s * y + c * z),
    gradient: (x: number, y: number, z: number, out: Float64Array): void => {
      field.gradient(x, c * y - s * z, s * y + c * z, out);
      const gy = out[1]!;
      const gz = out[2]!;
      out[1] = c * gy + s * gz;
      out[2] = -s * gy + c * gz;
    },
  };
  const mesh = polygonise(tilted as unknown as Field, iso, cell, shell);
  for (const a of [mesh.positions, mesh.normals]) {
    for (let i = 0; i < a.length; i += 3) {
      const y = a[i + 1]!;
      const z = a[i + 2]!;
      a[i + 1] = c * y - s * z;
      a[i + 2] = s * y + c * z;
    }
  }
  return mesh;
}

/** The grid pitch that lays the tail's bind axis along the grid's -z. */
const TAIL_TILT = Math.atan2(TAIL_DIR[1], -TAIL_DIR[2]);

/** Polygonises and skins everything, in design centimetres. */
export function buildRaw(): RawCat {
  const boneNames = BONES.map((b) => b.name);
  const boneIndex = new Map(boneNames.map((n, i) => [n, i]));
  const bind = new Float64Array(BONES.length * 3);
  const parent = new Int32Array(BONES.length).fill(-1);
  BONES.forEach((def, i) => {
    bind.set(def.at, i * 3);
    parent[i] = def.parent === null ? -1 : (boneIndex.get(def.parent) ?? -1);
  });

  const append = (out: SurfaceArrays, field: Field, mesh: RawMesh, tint: (s: Skinner, nz: number, vertex: number) => number[], floorAt?: number, shareFront = false): void => {
    const skinner = new Skinner(field, boneIndex, BONES.length, shareFront);
    const base = out.position.length / 3;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!;
      let y = mesh.positions[i + 1]!;
      const z = mesh.positions[i + 2]!;
      let nx = mesh.normals[i]!, ny = mesh.normals[i + 1]!, nz = mesh.normals[i + 2]!;
      if (floorAt !== undefined && y < floorAt) {
        // flat soles: the standing cat touches the board exactly
        y = floorAt;
        nx *= 0.25;
        nz *= 0.25;
        ny = -1;
        const l = Math.hypot(nx, ny, nz);
        nx /= l;
        ny /= l;
        nz /= l;
      }
      skinner.weigh(x, y, z);
      out.position.push(x, y, z);
      out.normal.push(nx, ny, nz);
      out.skinIndex.push(skinner.outIndex[0]!, skinner.outIndex[1]!, skinner.outIndex[2]!, skinner.outIndex[3]!);
      out.skinWeight.push(skinner.outWeight[0]!, skinner.outWeight[1]!, skinner.outWeight[2]!, skinner.outWeight[3]!);
      out.tint.push(...tint(skinner, nz, i / 3));
    }
    for (const k of mesh.indices) out.index.push(base + k);
  };

  // Body: every primitive in one smooth union, one closed surface.
  const all = new Field(PRIMS, CARVES);
  const body = newArrays();
  append(
    body,
    all,
    polygoniseTilted(all, 0, MESH.bodyCell, TAIL_TILT),
    (s, nz) => {
      const inner = s.ear * ss(0.1, 0.55, nz) * (1 - ss(0.3, 0.74, s.earSide)) * ss(0.04, 0.22, s.earT) * (1 - ss(0.62, 0.9, s.earT));
      return [s.ember, inner, s.face, s.paw];
    },
    0,
    true,
  );

  // Halo shells, per part.
  const byGroup = (g: PartGroup, withRoots: boolean) => PRIMS.filter((p) => p.group === g || (withRoots && p.alsoCore === true));
  const halo = newArrays();
  const haloCorner: number[] = [];
  const shell = (prims: PrimDef[], iso: number, cell: number, strength: number, layer: number, fade: boolean): void => {
    if (prims.length === 0) return;
    const field = new Field(prims);
    const mesh = polygonise(field, iso, cell, true);
    append(halo, field, mesh, (s, _nz, vertex) => {
      const along = fade ? ss(MESH.fadeFrom, MESH.fadeFull, s.chainS) : 1;
      return [strength * along * (mesh.quality?.[vertex] ?? 1), s.ember, layer, 0];
    });
  };
  shell(byGroup("core", true), MESH.coreHalo, MESH.coreHaloCell, 1, 1, false);
  shell(byGroup("tail", false), MESH.tailHalo, MESH.tailHaloCell, 0.9, 1, true);
  for (const g of ["fl", "fr", "hl", "hr"] as const) shell(byGroup(g, false), MESH.limbHalo, MESH.limbHaloCell, 0.8, 0.5, true);
  while (haloCorner.length < (halo.position.length / 3) * 2) haloCorner.push(0);

  // Pools of light on the board: one quad each, flattened onto the floor in the vertex shader.
  for (const pool of POOLS) {
    const bi = boneIndex.get(pool.bone);
    if (bi === undefined) continue;
    const base = halo.position.length / 3;
    for (const [cx, cz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const) {
      halo.position.push(pool.at[0], pool.at[1], pool.at[2]);
      halo.normal.push(0, 1, 0);
      halo.skinIndex.push(bi, 0, 0, 0);
      halo.skinWeight.push(1, 0, 0, 0);
      halo.tint.push(pool.strength, pool.ember, pool.radius, 1);
      haloCorner.push(cx * pool.radius, cz * pool.radius);
    }
    // wound to face down: the halo material draws back faces, and the pools are seen from above
    halo.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }

  // Floor proxies: the torso, the neck, the head and the haunches (legs and tail look after themselves).
  const proxies: FloorProxy[] = [];
  const addProxy = (boneName: string, at: V3, rx: number, ry: number, rz: number) => {
    const bi = boneIndex.get(boneName);
    if (bi === undefined) return;
    proxies.push({ bone: bi, x: at[0] - bind[bi * 3]!, y: at[1] - bind[bi * 3 + 1]!, z: at[2] - bind[bi * 3 + 2]!, rx, ry, rz });
  };
  for (const prim of PRIMS) {
    if (prim.group !== "core" && !(prim.alsoCore && prim.tag !== "tail")) continue;
    if (prim.shape === "ellipsoid") addProxy(prim.bone, prim.a, prim.b[0], prim.b[1], prim.b[2]);
    else {
      addProxy(prim.bone, prim.a, prim.ra, prim.ra, prim.ra);
      addProxy(prim.next ?? prim.bone, prim.b, prim.rb, prim.rb, prim.rb);
    }
  }

  return { body, halo, haloCorner, boneNames, boneIndex, bind, parent, proxies };
}

export interface BuiltCat {
  root: Group;
  bones: Bone[];
  byName: Map<string, Bone>;
  skeleton: Skeleton;
  bodyGeometry: BufferGeometry;
  haloGeometry: BufferGeometry;
  /** Design centimetres to built centimetres. */
  scale: number;
}

/** The bones in their bind pose (standing, identity rotations), scaled by `k`. */
export function makeBones(raw: RawCat, k: number): { root: Group; bones: Bone[]; byName: Map<string, Bone> } {
  const root = new Group();
  root.name = "ember";
  const bones: Bone[] = [];
  const byName = new Map<string, Bone>();
  raw.boneNames.forEach((name, i) => {
    const bone = new Bone();
    bone.name = name;
    const pi = raw.parent[i]!;
    const px = pi >= 0 ? raw.bind[pi * 3]! : 0, py = pi >= 0 ? raw.bind[pi * 3 + 1]! : 0, pz = pi >= 0 ? raw.bind[pi * 3 + 2]! : 0;
    bone.position.set((raw.bind[i * 3]! - px) * k, (raw.bind[i * 3 + 1]! - py) * k, (raw.bind[i * 3 + 2]! - pz) * k);
    (pi >= 0 ? bones[pi]! : root).add(bone);
    bones.push(bone);
    byName.set(name, bone);
  });
  root.updateMatrixWorld(true);
  return { root, bones, byName };
}

/**
 * Scales the raw cat by `k` and makes the bones and geometries. The body's triangles are in the
 * index buffer twice: first a depth-only copy, then the colour copy (see `materials.ts`), so the
 * translucent body shows only its front-most surface, in one draw.
 */
export function assemble(raw: RawCat, k: number): BuiltCat {
  const { root, bones, byName } = makeBones(raw, k);
  const skeleton = new Skeleton(bones);

  const scaled = (a: number[]) => a.map((v) => v * k);
  const indexAttr = (index: number[], vertices: number) => (vertices > 65535 ? new Uint32BufferAttribute(index, 1) : new Uint16BufferAttribute(index, 1));

  // body: two copies of every vertex (depth pass, colour pass)
  const b = raw.body;
  const n = b.position.length / 3;
  const twice = (a: number[]) => [...a, ...a];
  const pass: number[] = new Array<number>(2 * n);
  for (let i = 0; i < n; i++) {
    pass[i] = 0;
    pass[n + i] = 1;
  }
  const bodyGeometry = new BufferGeometry();
  bodyGeometry.setAttribute("position", new Float32BufferAttribute(twice(scaled(b.position)), 3));
  bodyGeometry.setAttribute("normal", new Float32BufferAttribute(twice(b.normal), 3));
  bodyGeometry.setAttribute("skinIndex", new Uint16BufferAttribute(twice(b.skinIndex), 4));
  bodyGeometry.setAttribute("skinWeight", new Float32BufferAttribute(twice(b.skinWeight), 4));
  bodyGeometry.setAttribute("aTint", new Float32BufferAttribute(twice(b.tint), 4));
  bodyGeometry.setAttribute("aPass", new Float32BufferAttribute(pass, 1));
  bodyGeometry.setIndex(indexAttr([...b.index, ...b.index.map((v) => v + n)], 2 * n));

  const h = raw.halo;
  const haloGeometry = new BufferGeometry();
  haloGeometry.setAttribute("position", new Float32BufferAttribute(scaled(h.position), 3));
  haloGeometry.setAttribute("normal", new Float32BufferAttribute(h.normal, 3));
  haloGeometry.setAttribute("skinIndex", new Uint16BufferAttribute(h.skinIndex, 4));
  haloGeometry.setAttribute("skinWeight", new Float32BufferAttribute(h.skinWeight, 4));
  // pool radius (tint.z of pool vertices) is a length: scale it with the cat
  const tint = h.tint.slice();
  for (let i = 0; i < tint.length; i += 4) if (tint[i + 3]! > 0.5) tint[i + 2] = tint[i + 2]! * k;
  haloGeometry.setAttribute("aHalo", new Float32BufferAttribute(tint, 4));
  haloGeometry.setAttribute("aCorner", new Float32BufferAttribute(scaled(raw.haloCorner), 2));
  haloGeometry.setIndex(indexAttr(h.index, h.position.length / 3));

  return { root, bones, byName, skeleton, bodyGeometry, haloGeometry, scale: k };
}

/**
 * CPU skinning of a raw surface for measuring extents at build time (the same formula as the
 * skinning shader). `world` holds each bone's matrix in root space (16 numbers per bone, column
 * major) for a cat built at scale `k`.
 */
export interface Box {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
  /** Largest |x| among the points in front of (z ≥ 0) and behind (z < 0) the origin. */
  halfFront: number;
  halfRear: number;
}

export function skinnedBounds(body: SurfaceArrays | null, halo: SurfaceArrays | null, bind: Float64Array, world: Float64Array, k: number): Box {
  const box: Box = { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity, halfFront: 0, halfRear: 0 };
  for (const s of [body, halo]) {
    if (!s) continue;
    const count = s.position.length / 3;
    for (let i = 0; i < count; i++) {
      // the floor pools are not part of the cat's outline
      if (s === halo && s.tint[i * 4 + 3]! > 0.5) continue;
      const px = s.position[i * 3]!, py = s.position[i * 3 + 1]!, pz = s.position[i * 3 + 2]!;
      let x = 0, y = 0, z = 0;
      for (let j = 0; j < 4; j++) {
        const w = s.skinWeight[i * 4 + j]!;
        if (w === 0) continue;
        const bi = s.skinIndex[i * 4 + j]!;
        const o = bi * 16;
        const lx = (px - bind[bi * 3]!) * k, ly = (py - bind[bi * 3 + 1]!) * k, lz = (pz - bind[bi * 3 + 2]!) * k;
        x += w * (world[o]! * lx + world[o + 4]! * ly + world[o + 8]! * lz + world[o + 12]!);
        y += w * (world[o + 1]! * lx + world[o + 5]! * ly + world[o + 9]! * lz + world[o + 13]!);
        z += w * (world[o + 2]! * lx + world[o + 6]! * ly + world[o + 10]! * lz + world[o + 14]!);
      }
      if (x < box.minX) box.minX = x;
      if (x > box.maxX) box.maxX = x;
      if (y < box.minY) box.minY = y;
      if (y > box.maxY) box.maxY = y;
      if (z < box.minZ) box.minZ = z;
      if (z > box.maxZ) box.maxZ = z;
      if (z >= 0) box.halfFront = Math.max(box.halfFront, Math.abs(x));
      else box.halfRear = Math.max(box.halfRear, Math.abs(x));
    }
  }
  return box;
}
