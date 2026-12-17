/**
 * Figures as rigid parts on joints (PLAN-village.md, section 6: the people are made in parts, moved
 * by the code at their joints, so a modelled part can replace a coded one later).
 *
 * The convention for every part: its own frame has its origin at the joint it hangs from, +y along
 * the bone toward the next joint (for a body or a head, up it), +z its front, +x = y cross z. A
 * part's shape is triangles in that frame, each corner with its normal and the face's albedo (linear
 * RGB). A modelled part (from Meshy or Blender) is brought into the same frame and replaces the
 * coded shape with the same name; the motion does not change.
 */
import type { V3 } from "./globeLayout";

export interface ShapeTri { p: [V3, V3, V3]; n: [V3, V3, V3]; albedo: V3; emissive?: V3 }
export type Shape = ShapeTri[];
export interface Frame { o: V3; x: V3; y: V3; z: V3 }

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

/** A box in a part's frame, each face flat. */
export function boxShape(x0: number, x1: number, y0: number, y1: number, z0: number, z1: number, albedo: V3, emissive?: V3): Shape {
  const out: Shape = [];
  const q = (n: V3, c: V3[]) => {
    out.push({ p: [c[0]!, c[1]!, c[2]!], n: [n, n, n], albedo, emissive });
    out.push({ p: [c[0]!, c[2]!, c[3]!], n: [n, n, n], albedo, emissive });
  };
  q([1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
  q([-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
  q([0, 1, 0], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]);
  q([0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
  q([0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  q([0, 0, -1], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]);
  return out;
}

/** A ball of radius r round c in a part's frame (lat from +pi/2 at +y); `colour(lat, lon)` gives each band's albedo; smooth normals. */
export function ballShape(c: V3, r: number, colour: (lat: number, lon: number) => V3, segs = 8, rings = 6): Shape {
  const out: Shape = [];
  const at = (i: number, j: number): V3 => {
    const lat = Math.PI / 2 - (Math.PI * i) / rings;
    const lon = (2 * Math.PI * j) / segs;
    return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)];
  };
  for (let i = 0; i < rings; i++) {
    const lat = Math.PI / 2 - (Math.PI * (i + 0.5)) / rings;
    for (let j = 0; j < segs; j++) {
      const albedo = colour(lat, (2 * Math.PI * (j + 0.5)) / segs);
      const a = at(i, j), b = at(i + 1, j), d = at(i + 1, j + 1), e = at(i, j + 1);
      const v = (n: V3) => add(c, scale(n, r));
      out.push({ p: [v(a), v(b), v(d)], n: [a, b, d], albedo });
      out.push({ p: [v(a), v(d), v(e)], n: [a, d, e], albedo });
    }
  }
  return out;
}

/** A small emissive octahedron (a lamp, a flame) in a part's frame. */
export function gemShape(c: V3, s: number, emissive: V3): Shape {
  const out: Shape = [];
  const px: V3 = [c[0] + s, c[1], c[2]], nx: V3 = [c[0] - s, c[1], c[2]];
  const py: V3 = [c[0], c[1] + s * 1.4, c[2]], ny: V3 = [c[0], c[1] - s, c[2]];
  const pz: V3 = [c[0], c[1], c[2] + s], nz: V3 = [c[0], c[1], c[2] - s];
  for (const [a, b] of [[px, pz], [pz, nx], [nx, nz], [nz, px]] as [V3, V3][]) {
    const n1 = unit(add(add(sub(a, c), sub(b, c)), sub(py, c))), n2 = unit(add(add(sub(a, c), sub(b, c)), sub(ny, c)));
    out.push({ p: [a, b, py], n: [n1, n1, n1], albedo: [0, 0, 0], emissive });
    out.push({ p: [b, a, ny], n: [n2, n2, n2], albedo: [0, 0, 0], emissive });
  }
  return out;
}

/** A shape grown by k about its frame's origin (its joint). */
export function scaleShape(shape: Shape, k: number): Shape {
  return shape.map((t) => ({ ...t, p: t.p.map((q) => [q[0] * k, q[1] * k, q[2] * k] as V3) as [V3, V3, V3] }));
}

/** A part's frame from its joint `a` toward `b`, its front as near `front` as the bone allows. */
export function boneFrame(a: V3, b: V3, front: V3): Frame {
  const y = unit(sub(b, a));
  let z = sub(front, scale(y, dot(front, y)));
  if (Math.hypot(z[0], z[1], z[2]) < 1e-6) z = Math.abs(y[1]) < 0.9 ? cross(y, [0, 1, 0]) : cross(y, [1, 0, 0]);
  z = unit(z);
  return { o: a, x: cross(y, z), y, z };
}

/** A frame at `o` with its up `up` and its front as near `front` as possible. */
export function upFrame(o: V3, up: V3, front: V3): Frame {
  const f = boneFrame([0, 0, 0], up, front);
  return { ...f, o };
}

export function toWorld(f: Frame, p: V3, k = 1): V3 {
  return [f.o[0] + (f.x[0] * p[0] + f.y[0] * p[1] + f.z[0] * p[2]) * k, f.o[1] + (f.x[1] * p[0] + f.y[1] * p[1] + f.z[1] * p[2]) * k, f.o[2] + (f.x[2] * p[0] + f.y[2] * p[1] + f.z[2] * p[2]) * k];
}
export function dirToWorld(f: Frame, d: V3): V3 {
  return [f.x[0] * d[0] + f.y[0] * d[1] + f.z[0] * d[2], f.x[1] * d[0] + f.y[1] * d[1] + f.z[1] * d[2], f.x[2] * d[0] + f.y[2] * d[1] + f.z[2] * d[2]];
}

/** Triangles written into fixed arrays each frame; what is hidden collapses to a point far below. */
export class Tris {
  pos: number[] | Float32Array = [];
  col: number[] | Float32Array = [];
  n = 0;
  fixed = false;
  reset(): void {
    this.n = 0;
  }
  vert(p: V3, c: V3): void {
    const o = this.n * 3;
    if (this.fixed) {
      if (this.n >= this.pos.length / 3) throw new Error("rig: more vertices than the first frame had");
      this.pos[o] = p[0]; this.pos[o + 1] = p[1]; this.pos[o + 2] = p[2];
      this.col[o] = c[0]; this.col[o + 1] = c[1]; this.col[o + 2] = c[2];
    } else {
      (this.pos as number[]).push(p[0], p[1], p[2]);
      (this.col as number[]).push(c[0], c[1], c[2]);
    }
    this.n++;
  }
  freeze(): void {
    this.pos = new Float32Array(this.pos);
    this.col = new Float32Array(this.col);
    this.fixed = true;
  }
  finish(): void {
    for (let i = this.n * 3; i < this.pos.length; i += 3) {
      this.pos[i] = 0; this.pos[i + 1] = -50; this.pos[i + 2] = 0;
    }
  }
}

export const HIDDEN: V3 = [0, -50, 0];
/** Light on a face: albedo, its world normal and place to a colour. */
export type Shade = (albedo: V3, n: V3, p: V3) => V3;

/** Writes a part's shape placed by its frame (grown by k about the frame's origin), lit by `shade`; hidden, it collapses. */
export function emit(t: Tris, shape: Shape, f: Frame, shade: Shade, k = 1, hide = false, grow?: { about: V3; k: number }, emissiveK = 1): void {
  for (const tri of shape) {
    for (let c = 0; c < 3; c++) {
      let p = toWorld(f, tri.p[c]!, k);
      if (grow) p = add(grow.about, scale(sub(p, grow.about), grow.k));
      const n = dirToWorld(f, tri.n[c]!);
      const col = shade(tri.albedo, n, p);
      const e = tri.emissive;
      t.vert(hide ? HIDDEN : p, e ? [col[0] + e[0] * emissiveK, col[1] + e[1] * emissiveK, col[2] + e[2] * emissiveK] : col);
    }
  }
}
