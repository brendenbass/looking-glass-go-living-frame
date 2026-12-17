/**
 * CPU skinning for the checks: the same formula as three's skinning shader
 * (world = modelMatrix * bindMatrixInverse * sum_j w_j * boneWorld_j * boneInverse_j * bindMatrix * p),
 * written with flat typed arrays so it can run thousands of times per check.
 * Morph targets are ignored (the contract does not use them).
 */
import { Matrix4, SkinnedMesh } from "three";

export interface Bounds {
  minX: number;
  minY: number;
  minZ: number;
  maxX: number;
  maxY: number;
  maxZ: number;
}

export class SkinSampler {
  readonly vertexCount: number;
  private readonly base: Float32Array;
  private readonly index: Uint16Array;
  private readonly weight: Float32Array;
  private readonly boneMats: Float32Array;
  readonly out: Float32Array;
  private readonly tmp = new Matrix4();
  private readonly pre = new Matrix4();

  constructor(private readonly mesh: SkinnedMesh) {
    const g = mesh.geometry;
    const pos = g.getAttribute("position");
    const si = g.getAttribute("skinIndex");
    const sw = g.getAttribute("skinWeight");
    this.vertexCount = pos.count;
    this.base = new Float32Array(pos.count * 3);
    this.index = new Uint16Array(pos.count * 4);
    this.weight = new Float32Array(pos.count * 4);
    this.out = new Float32Array(pos.count * 3);
    for (let i = 0; i < pos.count; i++) {
      this.base[i * 3] = pos.getX(i);
      this.base[i * 3 + 1] = pos.getY(i);
      this.base[i * 3 + 2] = pos.getZ(i);
      for (let k = 0; k < 4; k++) {
        this.index[i * 4 + k] = si ? si.getComponent(i, k) : 0;
        this.weight[i * 4 + k] = sw ? sw.getComponent(i, k) : k === 0 ? 1 : 0;
      }
    }
    this.boneMats = new Float32Array(mesh.skeleton.bones.length * 16);
  }

  /** Skins every vertex into world space (`out`). Call after `updateMatrixWorld`. */
  update(): Float32Array {
    const mesh = this.mesh;
    const bones = mesh.skeleton.bones;
    const inverses = mesh.skeleton.boneInverses;
    this.pre.multiplyMatrices(mesh.matrixWorld, mesh.bindMatrixInverse);
    for (let j = 0; j < bones.length; j++) {
      const bone = bones[j];
      const inv = inverses[j];
      if (!bone || !inv) continue;
      this.tmp.multiplyMatrices(bone.matrixWorld, inv).premultiply(this.pre).multiply(mesh.bindMatrix);
      this.boneMats.set(this.tmp.elements, j * 16);
    }
    const m = this.boneMats;
    const b = this.base;
    const out = this.out;
    for (let i = 0; i < this.vertexCount; i++) {
      const x = b[i * 3]!, y = b[i * 3 + 1]!, z = b[i * 3 + 2]!;
      let ox = 0, oy = 0, oz = 0;
      for (let k = 0; k < 4; k++) {
        const w = this.weight[i * 4 + k]!;
        if (w === 0) continue;
        const o = this.index[i * 4 + k]! * 16;
        ox += w * (m[o]! * x + m[o + 4]! * y + m[o + 8]! * z + m[o + 12]!);
        oy += w * (m[o + 1]! * x + m[o + 5]! * y + m[o + 9]! * z + m[o + 13]!);
        oz += w * (m[o + 2]! * x + m[o + 6]! * y + m[o + 10]! * z + m[o + 14]!);
      }
      out[i * 3] = ox;
      out[i * 3 + 1] = oy;
      out[i * 3 + 2] = oz;
    }
    return out;
  }

  bounds(): Bounds {
    const out = this.update();
    const r: Bounds = { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
    for (let i = 0; i < this.vertexCount; i++) {
      const x = out[i * 3]!, y = out[i * 3 + 1]!, z = out[i * 3 + 2]!;
      if (x < r.minX) r.minX = x;
      if (x > r.maxX) r.maxX = x;
      if (y < r.minY) r.minY = y;
      if (y > r.maxY) r.maxY = y;
      if (z < r.minZ) r.minZ = z;
      if (z > r.maxZ) r.maxZ = z;
    }
    return r;
  }

  /** Lowest world y over all vertices (skins first). */
  lowestY(): number {
    const out = this.update();
    let min = Infinity;
    for (let i = 0; i < this.vertexCount; i++) {
      const y = out[i * 3 + 1]!;
      if (y < min) min = y;
    }
    return min;
  }

  /** Dominant bone index of each vertex. */
  dominantBone(i: number): number {
    let best = 0;
    let bestW = -1;
    for (let k = 0; k < 4; k++) {
      const w = this.weight[i * 4 + k]!;
      if (w > bestW) {
        bestW = w;
        best = this.index[i * 4 + k]!;
      }
    }
    return best;
  }
}
