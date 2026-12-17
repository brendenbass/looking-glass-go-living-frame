/**
 * Surface nets: one vertex per grid cell that the surface crosses, one quad per crossed grid edge.
 * Each vertex is then projected onto the true surface (a few Newton steps, clamped to its cell
 * neighbourhood) and given the field's gradient as its normal, so the mesh is closed, smooth and
 * free of grid stair-steps.
 */
import { gradient, type Dist } from "./sdf";
import type { V3 } from "./design";

export interface RawMesh {
  positions: number[];
  normals: number[];
  indices: number[];
}

const EDGES: Array<[number, number]> = [];
for (let a = 0; a < 8; a++) for (const bit of [1, 2, 4]) if (!(a & bit)) EDGES.push([a, a | bit]);

export function surfaceNets(f: Dist, min: V3, max: V3, h: number): RawMesh {
  const nx = Math.ceil((max[0] - min[0]) / h) + 1;
  const ny = Math.ceil((max[1] - min[1]) / h) + 1;
  const nz = Math.ceil((max[2] - min[2]) / h) + 1;
  const ox = min[0], oy = min[1], oz = min[2];
  const vals = new Float32Array(nx * ny * nz);
  const gi = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) vals[gi(i, j, k)] = f(ox + i * h, oy + j * h, oz + k * h);

  const cx = nx - 1, cy = ny - 1, cz = nz - 1;
  const cellVert = new Int32Array(cx * cy * cz).fill(-1);
  const ci = (i: number, j: number, k: number) => i + cx * (j + cy * k);
  const positions: number[] = [];
  const corner = new Float32Array(8);
  for (let k = 0; k < cz; k++)
    for (let j = 0; j < cy; j++)
      for (let i = 0; i < cx; i++) {
        let inside = 0;
        for (let c = 0; c < 8; c++) {
          const v = vals[gi(i + (c & 1), j + ((c >> 1) & 1), k + ((c >> 2) & 1))]!;
          corner[c] = v;
          if (v < 0) inside++;
        }
        if (inside === 0 || inside === 8) continue;
        let sx = 0, sy = 0, sz = 0, n = 0;
        for (const [a, b] of EDGES) {
          const va = corner[a]!, vb = corner[b]!;
          if (va < 0 === vb < 0) continue;
          const t = va / (va - vb);
          const ax = a & 1, ay = (a >> 1) & 1, az = (a >> 2) & 1;
          const bx = b & 1, by = (b >> 1) & 1, bz = (b >> 2) & 1;
          sx += ax + (bx - ax) * t;
          sy += ay + (by - ay) * t;
          sz += az + (bz - az) * t;
          n++;
        }
        cellVert[ci(i, j, k)] = positions.length / 3;
        positions.push(ox + (i + sx / n) * h, oy + (j + sy / n) * h, oz + (k + sz / n) * h);
      }

  const indices: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) [b, d] = [d, b];
    // split along the shorter diagonal
    const d1 = dist2(positions, a, c), d2 = dist2(positions, b, d);
    if (d1 <= d2) indices.push(a, b, c, a, c, d);
    else indices.push(a, b, d, b, c, d);
  };
  for (let k = 0; k < nz; k++)
    for (let j = 0; j < ny; j++)
      for (let i = 0; i < nx; i++) {
        const v0 = vals[gi(i, j, k)]!;
        const in0 = v0 < 0;
        // x edge (i,j,k)-(i+1,j,k): the four cells around it, ordered so the quad faces +x
        if (i < cx && j >= 1 && j < cy && k >= 1 && k < cz && in0 !== vals[gi(i + 1, j, k)]! < 0)
          quad(cellVert[ci(i, j - 1, k - 1)]!, cellVert[ci(i, j, k - 1)]!, cellVert[ci(i, j, k)]!, cellVert[ci(i, j - 1, k)]!, !in0);
        // y edge, quad faces +y
        if (j < cy && i >= 1 && i < cx && k >= 1 && k < cz && in0 !== vals[gi(i, j + 1, k)]! < 0)
          quad(cellVert[ci(i - 1, j, k - 1)]!, cellVert[ci(i - 1, j, k)]!, cellVert[ci(i, j, k)]!, cellVert[ci(i, j, k - 1)]!, !in0);
        // z edge, quad faces +z
        if (k < cz && i >= 1 && i < cx && j >= 1 && j < cy && in0 !== vals[gi(i, j, k + 1)]! < 0)
          quad(cellVert[ci(i - 1, j - 1, k)]!, cellVert[ci(i, j - 1, k)]!, cellVert[ci(i, j, k)]!, cellVert[ci(i - 1, j, k)]!, !in0);
      }

  // Project onto the surface and take normals from the gradient.
  const normals: number[] = new Array(positions.length).fill(0);
  const g = [0, 0, 0];
  const limit = h * 0.9;
  for (let v = 0; v < positions.length / 3; v++) {
    const x0 = positions[v * 3]!, y0 = positions[v * 3 + 1]!, z0 = positions[v * 3 + 2]!;
    let x = x0, y = y0, z = z0;
    for (let it = 0; it < 4; it++) {
      const d = f(x, y, z);
      if (Math.abs(d) < 1e-5) break;
      gradient(f, x, y, z, g);
      x -= g[0]! * d;
      y -= g[1]! * d;
      z -= g[2]! * d;
      const ex = x - x0, ey = y - y0, ez = z - z0;
      const m = Math.hypot(ex, ey, ez);
      if (m > limit) {
        x = x0 + (ex * limit) / m;
        y = y0 + (ey * limit) / m;
        z = z0 + (ez * limit) / m;
      }
    }
    positions[v * 3] = x;
    positions[v * 3 + 1] = y;
    positions[v * 3 + 2] = z;
    gradient(f, x, y, z, g);
    normals[v * 3] = g[0]!;
    normals[v * 3 + 1] = g[1]!;
    normals[v * 3 + 2] = g[2]!;
  }
  return { positions, normals, indices };
}

function dist2(p: number[], a: number, b: number): number {
  const dx = p[a * 3]! - p[b * 3]!, dy = p[a * 3 + 1]! - p[b * 3 + 1]!, dz = p[a * 3 + 2]! - p[b * 3 + 2]!;
  return dx * dx + dy * dy + dz * dz;
}
