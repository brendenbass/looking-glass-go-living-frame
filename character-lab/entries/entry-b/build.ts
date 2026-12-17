/**
 * Builds the skeleton (identity rest rotations), the body surface and the halo surfaces from the
 * primitives in `design.ts`, with skin weights and tints derived from the same primitives.
 */
import { Bone, BufferGeometry, Float32BufferAttribute, Group, Skeleton, Uint16BufferAttribute } from "three";
import { BONES, EMBER, HEIGHT, HOVER, MESH, PRIMS, type PrimDef, type V3 } from "./design";
import { Field, polygonise, type RawMesh } from "./sdf";

const sat = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);
const ss = (a: number, b: number, x: number) => {
  const t = sat((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};

/** A convex stand-in for one primitive, used to keep the body above the board. */
export interface FloorProxy {
  bone: number;
  /** Centre in the bone's rest frame. */
  x: number;
  y: number;
  z: number;
  rx: number;
  ry: number;
  rz: number;
}

export interface BuiltCat {
  root: Group;
  bones: Bone[];
  index: Map<string, number>;
  skeleton: Skeleton;
  bodyGeometry: BufferGeometry;
  haloGeometry: BufferGeometry;
  /** Rest position of each bone in root space. */
  rest: Float64Array;
  parent: Int32Array;
  proxies: FloorProxy[];
  /** Design centimetres to built centimetres. */
  scale: number;
  /** Maps a design-space point to root space. */
  place(v: V3): [number, number, number];
}

/** Skin weights and tints at a point, from the primitives of one group. */
class Skinner {
  readonly outIndex = new Uint16Array(4);
  readonly outWeight = new Float32Array(4);
  face = 0;
  ember = 0;
  ear = 0;
  /** Parameter along the ear's axis and sideways offset over its local radius (ear vertices). */
  earT = 0;
  earSide = 0;
  paw = 0;
  /** Where along the tail this point is (0 root … 1 tip); 1 away from the tail. */
  tailS = 1;
  private readonly d: Float64Array;
  private readonly t: Float64Array;
  private readonly acc: Float64Array;
  private readonly bone: Int32Array;
  private readonly prev: Int32Array;
  private readonly next: Int32Array;

  constructor(private readonly field: Field, index: Map<string, number>, bones: number) {
    const n = field.count;
    this.d = new Float64Array(n);
    this.t = new Float64Array(n);
    this.acc = new Float64Array(bones);
    const find = (name: string | undefined) => (name === undefined ? -1 : (index.get(name) ?? -1));
    this.bone = Int32Array.from(field.prims, (p) => find(p.bone));
    this.prev = Int32Array.from(field.prims, (p) => find(p.prev));
    this.next = Int32Array.from(field.prims, (p) => find(p.next));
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
    let total = 0, face = 0, ember = 0, ear = 0, earBest = 0, paw = 0, tailS = 0, tailW = 0;
    for (let i = 0; i < field.count; i++) {
      const prim = prims[i]!;
      let a = 1 - (d[i]! - dmin) / prim.soft;
      if (a <= 0) continue;
      a = a * a * (3 - 2 * a);
      const ti = t[i]!;
      const wp = this.prev[i]! >= 0 ? 0.5 * (1 - ss(0, 0.5, ti)) : 0;
      const wn = this.next[i]! >= 0 ? 0.5 * ss(0.5, 1, ti) : 0;
      acc[this.bone[i]!]! += a * (1 - wp - wn);
      if (wp > 0) acc[this.prev[i]!]! += a * wp;
      if (wn > 0) acc[this.next[i]!]! += a * wn;
      total += a;
      const s = (prim.s0 ?? 0) + ((prim.s1 ?? 0) - (prim.s0 ?? 0)) * ti;
      if (prim.tag === "skull" || prim.tag === "face") face += a;
      else if (prim.tag === "tail") {
        ember += a * (EMBER.tailBase + (1 - EMBER.tailBase) * ss(EMBER.tailFrom, EMBER.tailTo, s)) * ss(0.02, 0.22, s);
        tailS += a * s;
        tailW += a;
      } else if (prim.tag === "wisp") ember += a * EMBER.wisp * ss(EMBER.wispFrom, EMBER.wispTo, s);
      else if (prim.tag === "leg") paw += a * ss(0.5, 1, s);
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
    this.tailS = tailW > 0 ? tailS / tailW : 1;

    // Four strongest bones, small shares dropped, normalised.
    let sum = 0;
    for (let k = 0; k < 4; k++) {
      let best = -1;
      let bestW = 0.03 * total;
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

interface Arrays {
  position: number[];
  normal: number[];
  skinIndex: number[];
  skinWeight: number[];
  tint: number[];
  index: number[];
}

const newArrays = (): Arrays => ({ position: [], normal: [], skinIndex: [], skinWeight: [], tint: [], index: [] });

function toGeometry(a: Arrays, tintName: string, tintSize: number): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(a.position, 3));
  g.setAttribute("normal", new Float32BufferAttribute(a.normal, 3));
  g.setAttribute("skinIndex", new Uint16BufferAttribute(a.skinIndex, 4));
  g.setAttribute("skinWeight", new Float32BufferAttribute(a.skinWeight, 4));
  g.setAttribute(tintName, new Float32BufferAttribute(a.tint, tintSize));
  g.setIndex(a.index);
  return g;
}

export function buildCat(targetHeight: number): BuiltCat {
  const groups = new Map<string, PrimDef[]>();
  for (const prim of PRIMS) {
    const list = groups.get(prim.group) ?? [];
    list.push(prim);
    groups.set(prim.group, list);
  }
  const main = new Field(groups.get("main") ?? []);
  const legL = new Field(groups.get("leg_l") ?? []);
  const legR = new Field(groups.get("leg_r") ?? []);

  const bodyPieces: Array<[Field, RawMesh]> = [
    [main, polygonise(main, 0, MESH.bodyCell)],
    [legL, polygonise(legL, 0, MESH.legCell)],
    [legR, polygonise(legR, 0, MESH.legCell)],
  ];

  // Normalise: exactly `targetHeight` from the lowest vertex to the highest, lowest at the hover.
  let minY = Infinity;
  let maxY = -Infinity;
  for (const [, mesh] of bodyPieces) {
    for (let i = 1; i < mesh.positions.length; i += 3) {
      minY = Math.min(minY, mesh.positions[i]!);
      maxY = Math.max(maxY, mesh.positions[i]!);
    }
  }
  const scale = targetHeight / (maxY - minY);
  const hover = (HOVER * targetHeight) / HEIGHT;
  const place = (v: V3): [number, number, number] => [v[0] * scale, (v[1] - minY) * scale + hover, v[2] * scale];

  // Skeleton.
  const root = new Group();
  root.name = "ghost-cat";
  const bones: Bone[] = [];
  const index = new Map<string, number>();
  const rest = new Float64Array(BONES.length * 3);
  const parent = new Int32Array(BONES.length).fill(-1);
  BONES.forEach((def, i) => {
    const bone = new Bone();
    bone.name = def.name;
    const at = def.parent === null ? ([0, 0, 0] as [number, number, number]) : place(def.at);
    rest.set(at, i * 3);
    const pi = def.parent === null ? -1 : (index.get(def.parent) ?? -1);
    parent[i] = pi;
    if (pi >= 0) {
      bone.position.set(at[0] - rest[pi * 3]!, at[1] - rest[pi * 3 + 1]!, at[2] - rest[pi * 3 + 2]!);
      bones[pi]!.add(bone);
    } else {
      root.add(bone);
    }
    bones.push(bone);
    index.set(def.name, i);
  });
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(bones);

  const append = (out: Arrays, field: Field, mesh: RawMesh, tint: (s: Skinner, nx: number, ny: number, nz: number, vertex: number) => number[]) => {
    const skinner = new Skinner(field, index, bones.length);
    const base = out.position.length / 3;
    for (let i = 0; i < mesh.positions.length; i += 3) {
      const x = mesh.positions[i]!, y = mesh.positions[i + 1]!, z = mesh.positions[i + 2]!;
      const nx = mesh.normals[i]!, ny = mesh.normals[i + 1]!, nz = mesh.normals[i + 2]!;
      skinner.weigh(x, y, z);
      const p = place([x, y, z]);
      out.position.push(p[0], p[1], p[2]);
      out.normal.push(nx, ny, nz);
      out.skinIndex.push(skinner.outIndex[0]!, skinner.outIndex[1]!, skinner.outIndex[2]!, skinner.outIndex[3]!);
      out.skinWeight.push(skinner.outWeight[0]!, skinner.outWeight[1]!, skinner.outWeight[2]!, skinner.outWeight[3]!);
      out.tint.push(...tint(skinner, nx, ny, nz, i / 3));
    }
    for (const k of mesh.indices) out.index.push(base + k);
  };

  // Body: x ember (tail tip, wisp tip, paws), y inner ear, z face mask, w paw.
  const body = newArrays();
  for (const [field, mesh] of bodyPieces) {
    append(body, field, mesh, (s, _nx, _ny, nz) => {
      const inner = s.ear * ss(0.15, 0.6, nz) * (1 - ss(0.3, 0.72, s.earSide)) * ss(0.04, 0.22, s.earT) * (1 - ss(0.62, 0.9, s.earT));
      return [s.ember, inner, s.face, s.paw];
    });
  }

  // Halo: x layer strength (faded out where the shell pinches), y ember, z 0 inner layer … 1 outer layer.
  // The wide outer layer is built separately for the tail and for the rest: one merged shell would
  // bridge the tail to the body and the head, and those bridges stretch into shards when the tail moves.
  const mainPrims = groups.get("main") ?? [];
  const tailOnly = new Field(mainPrims.filter((p) => p.tag === "tail"));
  const noTail = new Field(mainPrims.filter((p) => p.tag !== "tail"));
  const halo = newArrays();
  const shells: Array<[Field, number, number, number, number, boolean]> = [
    [main, MESH.haloInner, MESH.haloInnerCell, 1, 0, false],
    [noTail, MESH.haloOuter, MESH.haloOuterCell, 0.45, 1, false],
    [tailOnly, MESH.haloOuter, MESH.haloOuterCell, 0.45, 1, true],
    [legL, MESH.legHalo, MESH.legHaloCell, 0.8, 0, false],
    [legR, MESH.legHalo, MESH.legHaloCell, 0.8, 0, false],
  ];
  for (const [field, iso, cell, strength, layer, fadeIn] of shells) {
    const mesh = polygonise(field, iso, cell, true);
    append(halo, field, mesh, (s, _nx, _ny, _nz, vertex) => {
      const along = fadeIn ? ss(MESH.tailHaloFrom, MESH.tailHaloFull, s.tailS) : 1;
      return [strength * along * (mesh.quality?.[vertex] ?? 1), s.ember, layer];
    });
  }

  // Floor proxies.
  const proxies: FloorProxy[] = [];
  const addProxy = (boneName: string, at: V3, rx: number, ry: number, rz: number) => {
    const bi = index.get(boneName);
    if (bi === undefined) return;
    const p = place(at);
    proxies.push({ bone: bi, x: p[0] - rest[bi * 3]!, y: p[1] - rest[bi * 3 + 1]!, z: p[2] - rest[bi * 3 + 2]!, rx: rx * scale, ry: ry * scale, rz: rz * scale });
  };
  for (const prim of PRIMS) {
    if (prim.shape === "ellipsoid") addProxy(prim.bone, prim.a, prim.b[0], prim.b[1], prim.b[2]);
    else {
      addProxy(prim.bone, prim.a, prim.ra, prim.ra, prim.ra);
      addProxy(prim.next ?? prim.bone, prim.b, prim.rb, prim.rb, prim.rb);
    }
  }

  return {
    root,
    bones,
    index,
    skeleton,
    bodyGeometry: toGeometry(body, "aTint", 4),
    haloGeometry: toGeometry(halo, "aHalo", 3),
    rest,
    parent,
    proxies,
    scale,
    place,
  };
}
