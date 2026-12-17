/**
 * Crude example: a glowing blob with two ears and a tail. A few primitives are merged into ONE
 * geometry, each rigidly skinned (weight 1) to one bone of a small skeleton built with identity
 * rotations. Positions are in centimetres for a 7 cm cat and scaled to `ctx.targetHeight`.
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

type V3 = [number, number, number];

interface BoneDef {
  name: string;
  parent: string | null;
  /** Absolute rest position, cm for a 7 cm cat. */
  at: V3;
}

interface PartDef {
  bone: string;
  color: string;
  /** Uses the face texture (sphere UVs); every other part samples the plain glow texel. */
  face?: boolean;
  shape:
    | { kind: "sphere"; r: number; at: V3 }
    | { kind: "capsule"; r: number; from: V3; to: V3 }
    | { kind: "cone"; r: number; base: V3; height: number; down?: boolean };
}

const flip = (v: V3): V3 => [-v[0], v[1], v[2]];
const other = (name: string) => (name.endsWith("_l") ? name.slice(0, -2) + "_r" : name);

/** Adds the right-hand copy of every `_l` bone and part. */
function mirrorBones(defs: BoneDef[]): BoneDef[] {
  return defs.flatMap((d) => (d.name.endsWith("_l") ? [d, { name: other(d.name), parent: d.parent, at: flip(d.at) }] : [d]));
}
function mirrorParts(parts: PartDef[]): PartDef[] {
  return parts.flatMap((p) => {
    if (!p.bone.endsWith("_l")) return [p];
    const s = p.shape;
    const shape =
      s.kind === "sphere" ? { ...s, at: flip(s.at) } : s.kind === "capsule" ? { ...s, from: flip(s.from), to: flip(s.to) } : { ...s, base: flip(s.base) };
    return [p, { ...p, bone: other(p.bone), shape }];
  });
}

export const BONES: BoneDef[] = mirrorBones([
  { name: "root", parent: null, at: [0, 0, 0] },
  { name: "body_1", parent: "root", at: [0, 2.2, 0] },
  { name: "body_2", parent: "body_1", at: [0, 3.4, 0] },
  { name: "head", parent: "body_2", at: [0, 4.3, 0] },
  { name: "ear_l", parent: "head", at: [0.75, 6.1, 0] },
  { name: "paw_l", parent: "body_2", at: [0.7, 3.3, 0.5] },
  { name: "tail_1", parent: "body_1", at: [0, 2.0, -0.9] },
  { name: "tail_2", parent: "tail_1", at: [0, 2.0, -1.7] },
  { name: "tail_3", parent: "tail_2", at: [0, 2.0, -2.5] },
  { name: "tail_4", parent: "tail_3", at: [0, 2.0, -3.3] },
]);

const BODY = "#cfe9f2";
export const PARTS: PartDef[] = mirrorParts([
  { bone: "body_1", color: BODY, shape: { kind: "cone", r: 1.0, base: [0, 2.1, 0], height: 1.6, down: true } },
  { bone: "body_1", color: BODY, shape: { kind: "sphere", r: 1.25, at: [0, 2.45, 0] } },
  { bone: "body_2", color: BODY, shape: { kind: "sphere", r: 1.0, at: [0, 3.45, 0.1] } },
  { bone: "head", color: BODY, face: true, shape: { kind: "sphere", r: 1.5, at: [0, 5.1, 0.1] } },
  { bone: "ear_l", color: BODY, shape: { kind: "cone", r: 0.45, base: [0.75, 6.1, 0], height: 1.4 } },
  { bone: "paw_l", color: BODY, shape: { kind: "sphere", r: 0.36, at: [0.75, 2.6, 1.05] } },
  { bone: "tail_1", color: BODY, shape: { kind: "capsule", r: 0.24, from: [0, 2.0, -0.9], to: [0, 2.0, -1.7] } },
  { bone: "tail_2", color: BODY, shape: { kind: "capsule", r: 0.21, from: [0, 2.0, -1.7], to: [0, 2.0, -2.5] } },
  { bone: "tail_3", color: BODY, shape: { kind: "capsule", r: 0.18, from: [0, 2.0, -2.5], to: [0, 2.0, -3.3] } },
  { bone: "tail_4", color: BODY, shape: { kind: "capsule", r: 0.15, from: [0, 2.0, -3.3], to: [0, 2.0, -4.1] } },
]);

/** The glow halo: a few slightly larger spheres around the body and head, skinned to them. */
export const HALO_PARTS: PartDef[] = [
  { bone: "body_1", color: "#ffffff", shape: { kind: "sphere", r: 1.55, at: [0, 2.35, 0] } },
  { bone: "body_2", color: "#ffffff", shape: { kind: "sphere", r: 1.3, at: [0, 3.45, 0.1] } },
  { bone: "head", color: "#ffffff", shape: { kind: "sphere", r: 1.85, at: [0, 5.1, 0.1] } },
];

function partGeometry(part: PartDef, s: number): BufferGeometry {
  const p = part.shape;
  let g: BufferGeometry;
  if (p.kind === "sphere") {
    g = new SphereGeometry(p.r * s, part.face ? 28 : 16, part.face ? 20 : 12);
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
    g = new ConeGeometry(p.r * s, p.height * s, 14, 1, true);
    if (p.down) g.rotateX(Math.PI);
    const cy = p.down ? p.base[1] - p.height / 2 : p.base[1] + p.height / 2;
    g.translate(p.base[0] * s, cy * s, p.base[2] * s);
  }
  return g;
}

/** Merges parts into one indexed geometry, each vertex rigidly skinned to its part's bone. */
function mergeParts(parts: PartDef[], ordered: Bone[], s: number): BufferGeometry {
  const positions: number[] = [];
  const normals: number[] = [];
  const uvs: number[] = [];
  const colors: number[] = [];
  const skinIndex: number[] = [];
  const skinWeight: number[] = [];
  const indices: number[] = [];
  const color = new Color();
  for (const part of parts) {
    const g = partGeometry(part, s);
    const boneIndex = ordered.findIndex((b) => b.name === part.bone);
    color.set(part.color);
    const pos = g.getAttribute("position");
    const nor = g.getAttribute("normal");
    const uv = g.getAttribute("uv");
    const base = positions.length / 3;
    for (let i = 0; i < pos.count; i++) {
      positions.push(pos.getX(i), pos.getY(i), pos.getZ(i));
      normals.push(nor.getX(i), nor.getY(i), nor.getZ(i));
      if (part.face) uvs.push(uv.getX(i), uv.getY(i));
      else uvs.push(0.95, 0.95);
      colors.push(color.r, color.g, color.b);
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
  skeleton: Skeleton;
  geometry: BufferGeometry;
  haloGeometry: BufferGeometry;
}

/** Bones first (identity rotations), then one merged, rigidly skinned geometry. */
export function buildRig(height: number): BuiltRig {
  const s = height / 7;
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

  const geometry = mergeParts(PARTS, ordered, s);
  const haloGeometry = mergeParts(HALO_PARTS, ordered, s);
  return { root, bones, skeleton, geometry, haloGeometry };
}
