/**
 * The village pieces' data format and its decoder: the same as the crib figures' (figures/modelled.ts on
 * the figure builder's branch), copied here so the village's folder stands alone on the village
 * builder's branch. Generated modules (living-frame/figures/glb-to-figure.mjs) import the type from here.
 */
import type { V3 } from "../globeLayout";

export interface FigureData {
  vertices: number;
  triangles: number;
  /** The box the positions are quantised over, cm. */
  min: V3;
  max: V3;
  /** Indices are 32-bit (more than 65,535 vertices). */
  index32: boolean;
  /** Positions, 3 x uint16 over the box. */
  pos: string;
  /** Normals, 3 x int8 (/127). */
  nrm: string;
  /** Linear RGB, 3 x uint16 (/65535). */
  col: string;
  /** Triangles, uint16 (or uint32). */
  idx: string;
  /** Named points in the figure's frame, cm (a hand that holds a staff drawn in code). */
  anchors?: Record<string, V3>;
  /** Named parts, each one run of vertices [first, end) (a muzzle for the checks, a head that grazes). */
  marks?: Record<string, [number, number]>;
}

/** A figure ready to build. */
export interface FigureMesh {
  positions: Float32Array;
  normals: Float32Array;
  /** Linear RGB, as stored. */
  colors: Float32Array;
  index: Uint16Array | Uint32Array;
  vertices: number;
  triangles: number;
  /** The highest point, cm above its feet. */
  top: number;
  /** Its extent along x, y and z, cm. */
  size: V3;
  anchors: Record<string, V3>;
  marks: Record<string, [number, number]>;
}

function bytes(b64: string): ArrayBuffer {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out.buffer;
}

export function decodeFigure(d: FigureData): FigureMesh {
  const n = d.vertices;
  const p = new Uint16Array(bytes(d.pos));
  const q = new Int8Array(bytes(d.nrm));
  const c = new Uint16Array(bytes(d.col));
  const index = d.index32 ? new Uint32Array(bytes(d.idx)) : new Uint16Array(bytes(d.idx));
  if (p.length !== n * 3 || q.length !== n * 3 || c.length !== n * 3 || index.length !== d.triangles * 3) throw new Error("a figure's data does not match its counts");
  const positions = new Float32Array(n * 3), normals = new Float32Array(n * 3), colors = new Float32Array(n * 3);
  let top = -Infinity;
  for (let i = 0; i < n; i++) {
    for (let k = 0; k < 3; k++) {
      positions[i * 3 + k] = d.min[k]! + ((d.max[k]! - d.min[k]!) * p[i * 3 + k]!) / 65535;
      colors[i * 3 + k] = c[i * 3 + k]! / 65535;
    }
    const x = q[i * 3]!, y = q[i * 3 + 1]!, z = q[i * 3 + 2]!;
    const l = Math.hypot(x, y, z) || 1;
    normals[i * 3] = x / l;
    normals[i * 3 + 1] = y / l;
    normals[i * 3 + 2] = z / l;
    top = Math.max(top, positions[i * 3 + 1]!);
  }
  for (const v of index) if (v >= n) throw new Error("a figure's index points past its vertices");
  const size: V3 = [d.max[0] - d.min[0], d.max[1] - d.min[1], d.max[2] - d.min[2]];
  for (const [name, [a, b]] of Object.entries(d.marks ?? {})) if (!(a >= 0 && a < b && b <= n)) throw new Error(`a figure's part ${name} is not within its vertices`);
  return { positions, normals, colors, index, vertices: n, triangles: d.triangles, top, size, anchors: { ...(d.anchors ?? {}) }, marks: { ...(d.marks ?? {}) } };
}
