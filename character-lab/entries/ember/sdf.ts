/**
 * Signed-distance modelling: a few ellipsoids and round cones, smooth-unioned into one field, and a
 * surface-nets polygoniser that turns an iso-level of that field into one closed, indexed surface
 * with normals taken from the field's gradient. Runs once per instance at build time.
 */
import type { PrimDef } from "./design";

const STRIDE = 14;
/** Glow shells: below this gradient length (1 = a true distance field) a vertex is not projected. */
const SHELL_MIN_GRADIENT = 0.6;
/** Rounding of a carve's edge, cm. */
const CARVE_K = 0.06;

/** One group of primitives, smooth-unioned in order. */
export class Field {
  readonly count: number;
  /** Per primitive: a(3) b(3) ra rb flat k, bounding centre(3) radius. */
  private readonly p: Float64Array;
  private readonly kind: Uint8Array;
  /** Parameter along the axis of the cone evaluated last by `dist` (0 for ellipsoids). */
  lastT = 0;

  /** Ellipsoids cut out after the union (centre, radii), each with a soft 0.06 cm edge. Weights ignore them. */
  private readonly carves: ReadonlyArray<{ c: readonly [number, number, number]; r: readonly [number, number, number] }>;

  constructor(readonly prims: readonly PrimDef[], carves: ReadonlyArray<{ c: readonly [number, number, number]; r: readonly [number, number, number] }> = []) {
    this.carves = carves;
    this.count = prims.length;
    this.p = new Float64Array(this.count * STRIDE);
    this.kind = new Uint8Array(this.count);
    prims.forEach((prim, i) => {
      const o = i * STRIDE;
      const P = this.p;
      P[o] = prim.a[0];
      P[o + 1] = prim.a[1];
      P[o + 2] = prim.a[2];
      P[o + 3] = prim.b[0];
      P[o + 4] = prim.b[1];
      P[o + 5] = prim.b[2];
      P[o + 6] = prim.ra;
      P[o + 7] = prim.rb;
      P[o + 8] = prim.flat;
      P[o + 9] = prim.k;
      if (prim.shape === "ellipsoid") {
        this.kind[i] = 0;
        P[o + 10] = prim.a[0];
        P[o + 11] = prim.a[1];
        P[o + 12] = prim.a[2];
        P[o + 13] = Math.max(prim.b[0], prim.b[1], prim.b[2]);
      } else {
        this.kind[i] = 1;
        P[o + 10] = (prim.a[0] + prim.b[0]) / 2;
        P[o + 11] = (prim.a[1] + prim.b[1]) / 2;
        P[o + 12] = (prim.a[2] + prim.b[2]) / 2;
        P[o + 13] = Math.hypot(prim.b[0] - prim.a[0], prim.b[1] - prim.a[1], prim.b[2] - prim.a[2]) / 2 + Math.max(prim.ra, prim.rb);
      }
    });
  }

  /** Distance to one primitive. */
  dist(i: number, x: number, y: number, z: number): number {
    const P = this.p;
    const o = i * STRIDE;
    if (this.kind[i] === 0) {
      const px = x - P[o]!, py = y - P[o + 1]!, pz = z - P[o + 2]!;
      const rx = P[o + 3]!, ry = P[o + 4]!, rz = P[o + 5]!;
      const ax = px / rx, ay = py / ry, az = pz / rz;
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
      const bx = ax / rx, by = ay / ry, bz = az / rz;
      const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
      this.lastT = 0;
      return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(rx, ry, rz);
    }
    const flat = P[o + 8]!;
    const pax = x - P[o]!, pay = y - P[o + 1]!, paz = (z - P[o + 2]!) * flat;
    const bax = P[o + 3]! - P[o]!, bay = P[o + 4]! - P[o + 1]!, baz = (P[o + 5]! - P[o + 2]!) * flat;
    let t = (pax * bax + pay * bay + paz * baz) / (bax * bax + bay * bay + baz * baz);
    t = t < 0 ? 0 : t > 1 ? 1 : t;
    this.lastT = t;
    const dx = pax - bax * t, dy = pay - bay * t, dz = paz - baz * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - (P[o + 6]! + (P[o + 7]! - P[o + 6]!) * t);
  }

  /** The smooth union of every primitive. */
  value(x: number, y: number, z: number): number {
    const P = this.p;
    let d = 1e9;
    for (let i = 0, o = 0; i < this.count; i++, o += STRIDE) {
      const k = P[o + 9]!;
      if (d < 1e8) {
        // A primitive farther than d + k cannot change the result.
        const m = d + k + P[o + 13]! + 0.3;
        if (m <= 0) continue;
        const ex = x - P[o + 10]!, ey = y - P[o + 11]!, ez = z - P[o + 12]!;
        if (ex * ex + ey * ey + ez * ez > m * m) continue;
        const di = this.dist(i, x, y, z);
        const h = Math.max(k - Math.abs(d - di), 0) / k;
        d = Math.min(d, di) - h * h * k * 0.25;
      } else {
        d = this.dist(i, x, y, z);
      }
    }
    for (const cv of this.carves) {
      const px = x - cv.c[0], py = y - cv.c[1], pz = z - cv.c[2];
      const r = Math.max(cv.r[0], cv.r[1], cv.r[2]);
      if (px * px + py * py + pz * pz > (r + CARVE_K + 0.3) ** 2) continue;
      const ax = px / cv.r[0], ay = py / cv.r[1], az = pz / cv.r[2];
      const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
      const bx = ax / cv.r[0], by = ay / cv.r[1], bz = az / cv.r[2];
      const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
      const dc = k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(cv.r[0], cv.r[1], cv.r[2]);
      // smooth subtraction: max(d, -dc), rounded over CARVE_K
      const h = Math.max(CARVE_K - Math.abs(d + dc), 0) / CARVE_K;
      d = Math.max(d, -dc) + h * h * CARVE_K * 0.25;
    }
    return d;
  }

  /** Gradient by central differences (not normalised). */
  gradient(x: number, y: number, z: number, out: Float64Array): void {
    const h = 0.012;
    out[0] = this.value(x + h, y, z) - this.value(x - h, y, z);
    out[1] = this.value(x, y + h, z) - this.value(x, y - h, z);
    out[2] = this.value(x, y, z + h) - this.value(x, y, z - h);
  }

  /** Bounds of every primitive's bounding sphere. */
  bounds(): { min: [number, number, number]; max: [number, number, number] } {
    const min: [number, number, number] = [Infinity, Infinity, Infinity];
    const max: [number, number, number] = [-Infinity, -Infinity, -Infinity];
    for (let i = 0; i < this.count; i++) {
      const o = i * STRIDE;
      const r = this.p[o + 13]!;
      for (let a = 0; a < 3; a++) {
        min[a] = Math.min(min[a]!, this.p[o + 10 + a]! - r);
        max[a] = Math.max(max[a]!, this.p[o + 10 + a]! + r);
      }
    }
    return { min, max };
  }
}

export interface RawMesh {
  positions: number[];
  normals: number[];
  indices: number[];
  /** Glow shells only: 1 where the surface is clean, falling to 0 where two sheets pinch together. */
  quality?: number[];
}

const CORNER = [
  [0, 0, 0], [1, 0, 0], [0, 1, 0], [1, 1, 0],
  [0, 0, 1], [1, 0, 1], [0, 1, 1], [1, 1, 1],
] as const;
const EDGES = [
  [0, 1], [2, 3], [4, 5], [6, 7],
  [0, 2], [1, 3], [4, 6], [5, 7],
  [0, 4], [1, 5], [2, 6], [3, 7],
] as const;

/**
 * Surface nets: one vertex per grid cell the surface passes through, one quad per grid edge it
 * crosses. Vertices are then projected onto the exact iso-surface and take the gradient as normal.
 *
 * `shell` is for the glow shells, which are coarse offset surfaces that pinch where the tail's
 * glow meets the body's. There the field has no clear direction, so a shell vertex is only
 * projected where the gradient is trustworthy, the net keeps its own (always consistent) winding,
 * and the normals come from the triangles, so the shading always agrees with the geometry.
 */
export function polygonise(field: Field, iso: number, cell: number, shell = false): RawMesh {
  const b = field.bounds();
  const pad = iso + cell * 2.5;
  const min = [b.min[0] - pad, b.min[1] - pad, b.min[2] - pad];
  const n = [0, 1, 2].map((a) => Math.ceil((b.max[a]! + pad - min[a]!) / cell) + 1);
  const nx = n[0]!, ny = n[1]!, nz = n[2]!;
  const vals = new Float32Array(nx * ny * nz);
  {
    let o = 0;
    for (let k = 0; k < nz; k++) {
      const z = min[2]! + k * cell;
      for (let j = 0; j < ny; j++) {
        const y = min[1]! + j * cell;
        for (let i = 0; i < nx; i++) vals[o++] = field.value(min[0]! + i * cell, y, z) - iso;
      }
    }
  }
  const node = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cellVert = new Int32Array(cx * cy * cz).fill(-1);
  const cellIndex = (i: number, j: number, k: number) => i + cx * (j + cy * k);
  const positions: number[] = [];
  const v = new Float64Array(8);

  for (let k = 0; k < cz; k++) {
    for (let j = 0; j < cy; j++) {
      for (let i = 0; i < cx; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          const co = CORNER[c]!;
          const val = vals[node(i + co[0], j + co[1], k + co[2])]!;
          v[c] = val;
          if (val < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let sx = 0, sy = 0, sz = 0, count = 0;
        for (let e = 0; e < 12; e++) {
          const ed = EDGES[e]!;
          const v0 = v[ed[0]]!, v1 = v[ed[1]]!;
          if (v0 < 0 === v1 < 0) continue;
          const t = v0 / (v0 - v1);
          const c0 = CORNER[ed[0]]!, c1 = CORNER[ed[1]]!;
          sx += c0[0] + (c1[0] - c0[0]) * t;
          sy += c0[1] + (c1[1] - c0[1]) * t;
          sz += c0[2] + (c1[2] - c0[2]) * t;
          count++;
        }
        cellVert[cellIndex(i, j, k)] = positions.length / 3;
        positions.push(min[0]! + (i + sx / count) * cell, min[1]! + (j + sy / count) * cell, min[2]! + (k + sz / count) * cell);
      }
    }
  }

  // Project onto the iso-surface (two Newton steps) and take the gradient as the normal.
  const normals: number[] = new Array<number>(positions.length);
  const g = new Float64Array(3);
  const maxStep = cell * 0.6;
  for (let i = 0; i < positions.length; i += 3) {
    let x = positions[i]!, y = positions[i + 1]!, z = positions[i + 2]!;
    for (let it = 0; it < 2; it++) {
      const f = field.value(x, y, z) - iso;
      field.gradient(x, y, z, g);
      const gx = g[0]! / 0.024, gy = g[1]! / 0.024, gz = g[2]! / 0.024;
      const len2 = gx * gx + gy * gy + gz * gz;
      if (len2 < (shell ? SHELL_MIN_GRADIENT * SHELL_MIN_GRADIENT : 1e-8)) break;
      let s = f / len2;
      const move = Math.abs(s) * Math.sqrt(len2);
      if (move > maxStep) s *= maxStep / move;
      x -= gx * s;
      y -= gy * s;
      z -= gz * s;
    }
    field.gradient(x, y, z, g);
    const len = Math.hypot(g[0]!, g[1]!, g[2]!) || 1;
    positions[i] = x;
    positions[i + 1] = y;
    positions[i + 2] = z;
    normals[i] = g[0]! / len;
    normals[i + 1] = g[1]! / len;
    normals[i + 2] = g[2]! / len;
  }

  // Quads around every grid edge that crosses the surface.
  const indices: number[] = [];
  const dims = [nx, ny, nz];
  const cdims = [cx, cy, cz];
  const idx = [0, 0, 0];
  const cc = [0, 0, 0];
  const quad = [0, 0, 0, 0];
  const dist2 = (p: number, q: number) => {
    const dx = positions[p * 3]! - positions[q * 3]!;
    const dy = positions[p * 3 + 1]! - positions[q * 3 + 1]!;
    const dz = positions[p * 3 + 2]! - positions[q * 3 + 2]!;
    return dx * dx + dy * dy + dz * dz;
  };
  for (let k = 0; k < nz; k++) {
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < nx; i++) {
        idx[0] = i;
        idx[1] = j;
        idx[2] = k;
        const v0 = vals[node(i, j, k)]!;
        for (let a = 0; a < 3; a++) {
          if (idx[a]! + 1 >= dims[a]!) continue;
          const v1 = vals[node(i + (a === 0 ? 1 : 0), j + (a === 1 ? 1 : 0), k + (a === 2 ? 1 : 0))]!;
          if (v0 < 0 === v1 < 0) continue;
          const bA = (a + 1) % 3, cA = (a + 2) % 3;
          if (idx[bA]! < 1 || idx[cA]! < 1 || idx[bA]! >= cdims[bA]! || idx[cA]! >= cdims[cA]! || idx[a]! >= cdims[a]!) continue;
          let ok = true;
          for (let q = 0; q < 4; q++) {
            cc[a] = idx[a]!;
            cc[bA] = idx[bA]! - (q === 0 || q === 3 ? 1 : 0);
            cc[cA] = idx[cA]! - (q === 0 || q === 1 ? 1 : 0);
            const vi = cellVert[cellIndex(cc[0]!, cc[1]!, cc[2]!)]!;
            if (vi < 0) ok = false;
            quad[q] = vi;
          }
          if (!ok) continue;
          let q0 = quad[0]!, q1 = quad[1]!, q2 = quad[2]!, q3 = quad[3]!;
          if (v0 >= 0) {
            const t = q1;
            q1 = q3;
            q3 = t;
          }
          if (dist2(q0, q2) <= dist2(q1, q3)) indices.push(q0, q1, q2, q0, q2, q3);
          else indices.push(q0, q1, q3, q1, q2, q3);
        }
      }
    }
  }

  if (shell) {
    // How trustworthy the field is at each vertex (its gradient is 1 on a clean distance field and
    // falls toward 0 between two sheets that face each other).
    const clean = new Array<number>(positions.length / 3);
    for (let i = 0; i < clean.length; i++) {
      field.gradient(positions[i * 3]!, positions[i * 3 + 1]!, positions[i * 3 + 2]!, g);
      clean[i] = ramp(0.4, 0.85, Math.hypot(g[0]!, g[1]!, g[2]!) / 0.024);
    }
    return { positions, indices, ...faceNormals(positions, indices, normals, clean) };
  }

  // Where two sheets of the surface share a cell the quad winding can come out wrong: make every
  // triangle face the way the field's gradient says, and drop the ones with no area.
  const out: number[] = [];
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3, b2 = indices[i + 1]! * 3, c = indices[i + 2]! * 3;
    const ux = positions[b2]! - positions[a]!, uy = positions[b2 + 1]! - positions[a + 1]!, uz = positions[b2 + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!, vy = positions[c + 1]! - positions[a + 1]!, vz = positions[c + 2]! - positions[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    if (nx * nx + ny * ny + nz * nz < 1e-12) continue;
    const facing =
      nx * (normals[a]! + normals[b2]! + normals[c]!) + ny * (normals[a + 1]! + normals[b2 + 1]! + normals[c + 1]!) + nz * (normals[a + 2]! + normals[b2 + 2]! + normals[c + 2]!);
    if (facing >= 0) out.push(indices[i]!, indices[i + 1]!, indices[i + 2]!);
    else out.push(indices[i]!, indices[i + 2]!, indices[i + 1]!);
  }
  return { positions, normals, indices: out };
}

const ramp = (a: number, b: number, x: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

/**
 * Area-weighted vertex normals from the triangles (`fallback` where a vertex has no clear one), and
 * a quality per vertex: `clean`, lowered where a triangle at the vertex faces well away from the
 * vertex normal (a crease or a pinch the coarse shell cannot resolve).
 */
function faceNormals(positions: number[], indices: number[], fallback: number[], clean: number[]): { normals: number[]; quality: number[] } {
  const out = new Array<number>(positions.length).fill(0);
  const tri = new Array<number>(indices.length);
  for (let i = 0; i < indices.length; i += 3) {
    const a = indices[i]! * 3, b = indices[i + 1]! * 3, c = indices[i + 2]! * 3;
    const ux = positions[b]! - positions[a]!, uy = positions[b + 1]! - positions[a + 1]!, uz = positions[b + 2]! - positions[a + 2]!;
    const vx = positions[c]! - positions[a]!, vy = positions[c + 1]! - positions[a + 1]!, vz = positions[c + 2]! - positions[a + 2]!;
    const nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
    for (const k of [a, b, c]) {
      out[k] = out[k]! + nx;
      out[k + 1] = out[k + 1]! + ny;
      out[k + 2] = out[k + 2]! + nz;
    }
    const len = Math.hypot(nx, ny, nz) || 1;
    tri[i] = nx / len;
    tri[i + 1] = ny / len;
    tri[i + 2] = nz / len;
  }
  for (let i = 0; i < out.length; i += 3) {
    const len = Math.hypot(out[i]!, out[i + 1]!, out[i + 2]!);
    if (len > 1e-9) {
      out[i] = out[i]! / len;
      out[i + 1] = out[i + 1]! / len;
      out[i + 2] = out[i + 2]! / len;
    } else {
      out[i] = fallback[i]!;
      out[i + 1] = fallback[i + 1]!;
      out[i + 2] = fallback[i + 2]!;
    }
  }
  const worst = new Array<number>(positions.length / 3).fill(1);
  for (let i = 0; i < indices.length; i += 3) {
    for (let c = 0; c < 3; c++) {
      const k = indices[i + c]!;
      const d = tri[i]! * out[k * 3]! + tri[i + 1]! * out[k * 3 + 1]! + tri[i + 2]! * out[k * 3 + 2]!;
      if (d < worst[k]!) worst[k] = d;
    }
  }
  return { normals: out, quality: worst.map((d, k) => clean[k]! * ramp(0.25, 0.7, d)) };
}
