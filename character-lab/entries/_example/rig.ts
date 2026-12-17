/**
 * Crude example: a four-legged glowing cat made of a few primitives merged into ONE geometry, each
 * vertex rigidly skinned (weight 1) to one bone. The bind pose is the cat STANDING at the origin
 * facing +z, every bone with an identity rotation. Numbers are "units" of a cat about 6.4 units tall
 * sitting; `index.ts` measures the sitting height and scales everything so it is exactly
 * `ctx.targetHeight`.
 *
 * Paw bones (`paw_l`, `paw_r`, `hind_paw_l`, `hind_paw_r`) have their origin at the middle of the
 * sole (y = 0 in the bind pose), as the contract asks. Each leg has two IK segments: front leg
 * `arm` (shoulder to elbow) and `forearm`; hind leg `thigh` (hip to hock: thigh and shin in one)
 * and `shin` (the metatarsal). Elbows and hocks both bend backward, as a cat's do. Leg bones are named by the cat's own side:
 * `_l` is at +x in the bind pose (the viewer's right while the cat faces the viewer).
 */
import {
  Bone,
  BufferAttribute,
  BufferGeometry,
  CapsuleGeometry,
  Color,
  ConeGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Quaternion,
  Skeleton,
  SphereGeometry,
  Uint16BufferAttribute,
  Uint32BufferAttribute,
  Vector3,
} from "three";

export type V3 = [number, number, number];

export interface BoneDef {
  name: string;
  parent: string | null;
  /** Absolute bind position, units. */
  at: V3;
}

export interface PartDef {
  bone: string;
  /** Uses the face texture (sphere UVs); every other part samples the plain glow texel. */
  face?: boolean;
  shape:
    | { kind: "ellipsoid"; r: V3; at: V3; segments?: [number, number] }
    | { kind: "capsule"; r: number; from: V3; to: V3 }
    | { kind: "cone"; r: number; base: V3; height: number };
}

const flip = (v: V3): V3 => [-v[0], v[1], v[2]];
const other = (name: string) => (name.endsWith("_l") ? name.slice(0, -2) + "_r" : name);

function mirrorBones(defs: BoneDef[]): BoneDef[] {
  return defs.flatMap((d) => (d.name.endsWith("_l") ? [d, { name: other(d.name), parent: d.parent ? other(d.parent) : null, at: flip(d.at) }] : [d]));
}

function mirrorParts(parts: PartDef[]): PartDef[] {
  return parts.flatMap((p) => {
    if (!p.bone.endsWith("_l")) return [p];
    const s = p.shape;
    const shape =
      s.kind === "ellipsoid" ? { ...s, at: flip(s.at) } : s.kind === "capsule" ? { ...s, from: flip(s.from), to: flip(s.to) } : { ...s, base: flip(s.base) };
    return [p, { ...p, bone: other(p.bone), shape }];
  });
}

/** Bones in parent-first order. */
export const BONES: BoneDef[] = mirrorBones([
  { name: "root", parent: null, at: [0, 0, 0] },
  { name: "body_1", parent: "root", at: [0, 3.1, -1.05] },
  { name: "body_2", parent: "body_1", at: [0, 3.2, 0.95] },
  { name: "neck", parent: "body_2", at: [0, 3.65, 1.3] },
  { name: "head", parent: "neck", at: [0, 4.25, 1.8] },
  { name: "ear_l", parent: "head", at: [0.48, 5.3, 1.8] },
  { name: "tail_1", parent: "body_1", at: [0, 3.3, -1.85] },
  { name: "tail_2", parent: "tail_1", at: [0, 3.3, -2.55] },
  { name: "tail_3", parent: "tail_2", at: [0, 3.3, -3.25] },
  { name: "tail_4", parent: "tail_3", at: [0, 3.3, -3.95] },
  { name: "arm_l", parent: "body_2", at: [0.55, 2.85, 1.05] },
  { name: "forearm_l", parent: "arm_l", at: [0.55, 1.45, 0.8] },
  { name: "paw_l", parent: "forearm_l", at: [0.55, 0, 1.15] },
  { name: "thigh_l", parent: "body_1", at: [0.6, 2.9, -1.0] },
  { name: "shin_l", parent: "thigh_l", at: [0.6, 1.5, -1.55] },
  { name: "hind_paw_l", parent: "shin_l", at: [0.6, 0, -1.15] },
]);

export const TAIL_END: V3 = [0, 3.3, -4.65];

export const PARTS: PartDef[] = mirrorParts([
  { bone: "body_1", shape: { kind: "ellipsoid", r: [0.92, 0.82, 0.95], at: [0, 3.12, -1.1] } },
  { bone: "body_1", shape: { kind: "ellipsoid", r: [0.82, 0.78, 0.95], at: [0, 3.12, -0.15] } },
  { bone: "body_2", shape: { kind: "ellipsoid", r: [0.92, 0.98, 1.0], at: [0, 3.2, 0.85] } },
  { bone: "neck", shape: { kind: "capsule", r: 0.52, from: [0, 3.55, 1.2], to: [0, 4.25, 1.8] } },
  { bone: "head", face: true, shape: { kind: "ellipsoid", r: [1.05, 1.0, 1.0], at: [0, 4.65, 2.05], segments: [28, 20] } },
  { bone: "ear_l", shape: { kind: "cone", r: 0.4, base: [0.48, 5.25, 1.9], height: 1.0 } },
  { bone: "tail_1", shape: { kind: "capsule", r: 0.25, from: [0, 3.3, -1.85], to: [0, 3.3, -2.55] } },
  { bone: "tail_2", shape: { kind: "capsule", r: 0.22, from: [0, 3.3, -2.55], to: [0, 3.3, -3.25] } },
  { bone: "tail_3", shape: { kind: "capsule", r: 0.19, from: [0, 3.3, -3.25], to: [0, 3.3, -3.95] } },
  { bone: "tail_4", shape: { kind: "capsule", r: 0.16, from: [0, 3.3, -3.95], to: TAIL_END } },
  { bone: "arm_l", shape: { kind: "capsule", r: 0.36, from: [0.55, 2.85, 1.05], to: [0.55, 1.45, 0.8] } },
  { bone: "forearm_l", shape: { kind: "capsule", r: 0.23, from: [0.55, 1.45, 0.8], to: [0.55, 0.55, 1.02] } },
  { bone: "paw_l", shape: { kind: "ellipsoid", r: [0.3, 0.22, 0.4], at: [0.55, 0.22, 1.15] } },
  { bone: "thigh_l", shape: { kind: "capsule", r: 0.44, from: [0.6, 2.85, -1.0], to: [0.6, 2.25, -1.22] } },
  { bone: "thigh_l", shape: { kind: "capsule", r: 0.27, from: [0.6, 2.25, -1.22], to: [0.6, 1.5, -1.55] } },
  { bone: "shin_l", shape: { kind: "capsule", r: 0.2, from: [0.6, 1.5, -1.55], to: [0.6, 0.45, -1.27] } },
  { bone: "hind_paw_l", shape: { kind: "ellipsoid", r: [0.29, 0.22, 0.42], at: [0.6, 0.22, -1.1] } },
]);

/** The glow halo: a few larger spheres around body and head, skinned to them. */
export const HALO_PARTS: PartDef[] = [
  { bone: "body_1", shape: { kind: "ellipsoid", r: [1.2, 1.1, 1.5], at: [0, 3.12, -0.7] } },
  { bone: "body_2", shape: { kind: "ellipsoid", r: [1.2, 1.25, 1.25], at: [0, 3.2, 0.85] } },
  { bone: "head", shape: { kind: "ellipsoid", r: [1.35, 1.3, 1.3], at: [0, 4.7, 2.05] } },
];

function partGeometry(part: PartDef, s: number): BufferGeometry {
  const p = part.shape;
  let g: BufferGeometry;
  if (p.kind === "ellipsoid") {
    const [ws, hs] = p.segments ?? [14, 10];
    g = new SphereGeometry(1, ws, hs);
    g.scale(p.r[0] * s, p.r[1] * s, p.r[2] * s);
    g.translate(p.at[0] * s, p.at[1] * s, p.at[2] * s);
  } else if (p.kind === "capsule") {
    const from = new Vector3(...p.from).multiplyScalar(s);
    const to = new Vector3(...p.to).multiplyScalar(s);
    g = new CapsuleGeometry(p.r * s, from.distanceTo(to), 3, 10);
    const dir = to.clone().sub(from).normalize();
    g.applyMatrix4(new Matrix4().makeRotationFromQuaternion(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), dir)));
    const mid = from.clone().add(to).multiplyScalar(0.5);
    g.translate(mid.x, mid.y, mid.z);
  } else {
    g = new ConeGeometry(p.r * s, p.height * s, 12, 1, true);
    g.translate(p.base[0] * s, (p.base[1] + p.height / 2) * s, p.base[2] * s);
  }
  return g;
}

/** Merges parts into one indexed geometry, each vertex rigidly skinned to its part's bone. */
function mergeParts(parts: PartDef[], ordered: Bone[], s: number, color: string): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const indices: number[] = [];
  const c = new Color(color);
  for (const part of parts) {
    const g = partGeometry(part, s);
    const boneIndex = ordered.findIndex((b) => b.name === part.bone);
    if (boneIndex < 0) throw new Error(`part on unknown bone ${part.bone}`);
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const uv = g.getAttribute("uv");
    const base = positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      if (part.face) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0.95, 0.95);
      colors.push(c.r, c.g, c.b);
      skinIndex.push(boneIndex, 0, 0, 0);
      skinWeight.push(1, 0, 0, 0);
    }
    const index = g.getIndex();
    if (index) for (let i = 0; i < index.count; i++) indices.push(base + index.getX(i));
    g.dispose();
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new Float32BufferAttribute(positions, 3));
  geometry.setAttribute("normal", new Float32BufferAttribute(normals, 3));
  geometry.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  geometry.setAttribute("color", new Float32BufferAttribute(colors, 3));
  geometry.setAttribute("skinIndex", new Uint16BufferAttribute(skinIndex, 4));
  geometry.setAttribute("skinWeight", new Float32BufferAttribute(skinWeight, 4));
  const count = positions.length / 3;
  geometry.setIndex(count > 65535 ? new Uint32BufferAttribute(indices, 1) : (new Uint16BufferAttribute(indices, 1) as BufferAttribute));
  return geometry;
}

export interface BuiltRig {
  root: Group;
  bones: Map<string, Bone>;
  ordered: Bone[];
  skeleton: Skeleton;
  geometry: BufferGeometry;
  haloGeometry: BufferGeometry;
}

/** Bones first (identity rotations), then one merged, rigidly skinned geometry. `s` scales units to cm. */
export function buildRig(s: number): BuiltRig {
  const root = new Group();
  root.name = "ghost-cat";
  const bones = new Map<string, Bone>();
  const ordered: Bone[] = [];
  for (const def of BONES) {
    const bone = new Bone();
    bone.name = def.name;
    const parentDef = def.parent ? BONES.find((d) => d.name === def.parent) : undefined;
    const p = parentDef ? parentDef.at : ([0, 0, 0] as V3);
    bone.position.set((def.at[0] - p[0]) * s, (def.at[1] - p[1]) * s, (def.at[2] - p[2]) * s);
    (def.parent ? bones.get(def.parent)! : root).add(bone);
    bones.set(def.name, bone);
    ordered.push(bone);
  }
  root.updateMatrixWorld(true);
  const skeleton = new Skeleton(ordered);
  const geometry = mergeParts(PARTS, ordered, s, "#cfe9f2");
  const haloGeometry = mergeParts(HALO_PARTS, ordered, s, "#ffffff");
  return { root, bones, ordered, skeleton, geometry, haloGeometry };
}

/** Bind positions (units) by bone name. */
export function bindPositions(): Map<string, V3> {
  return new Map(BONES.map((b) => [b.name, b.at]));
}
