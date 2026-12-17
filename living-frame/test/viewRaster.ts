// A small depth-buffered rasteriser for the checks: what each figure shows of itself in one of the
// display's views (the nativity's N5). It draws the built scene's solid mesh (rest pose) as view v
// sees it through the window, and counts, per figure, the pixels it covers alone and the pixels of
// it that are in front and inside the window.

import { EYE, WINDOW, viewEye } from "../src/scene/nativityLayout";

export interface Mesh {
  pos: ArrayLike<number>;
  idx: ArrayLike<number>;
}

/** The picture's extent on the glass (cm): wider than the window, so what the frame cuts off is counted too. */
const REGION = { x0: -6, x1: 6, y0: -1.5, y1: 14.75 } as const;
/** Pixels per cm: about the display's own (a view is 372 pixels across the 7.45 cm window). */
const PX = 50;

export interface ViewCount {
  /** Pixels the part covers drawn alone (anywhere on the region). */
  alone: number;
  /** Of those, the pixels in front of everything else and inside the window. */
  seen: number;
}

export interface ViewOptions {
  /** The part's top fraction of rows (its head and upper body) counted on its own: 0.35 by default. */
  upper?: number;
  /** Parts in one group do not hide each other (the camel's head, hump and body): a group number per part. */
  group?: number[];
  /** Count what hides each part: by the hiding part's index, -1 the rest of the scene, -2 the window's frame. */
  by?: boolean;
}

interface Raster {
  w: number;
  h: number;
  id: Int32Array;
  depth: Float32Array;
}

function project(mesh: Mesh, v: number): { sx: Float32Array; sy: Float32Array; iw: Float32Array } {
  const n = mesh.pos.length / 3;
  const c = viewEye(v);
  const sx = new Float32Array(n), sy = new Float32Array(n), iw = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = mesh.pos[i * 3]!, y = mesh.pos[i * 3 + 1]!, z = mesh.pos[i * 3 + 2]!;
    const k = EYE.distance / (EYE.distance - z);
    sx[i] = ((c + (x - c) * k) - REGION.x0) * PX;
    sy[i] = (REGION.y1 - (EYE.y + (y - EYE.y) * k)) * PX;
    iw[i] = k;
  }
  return { sx, sy, iw };
}

function raster(mesh: Mesh, v: number, owner: (tri: number) => number, only?: (tri: number) => boolean): Raster {
  const w = Math.ceil((REGION.x1 - REGION.x0) * PX), h = Math.ceil((REGION.y1 - REGION.y0) * PX);
  const id = new Int32Array(w * h).fill(-1);
  const depth = new Float32Array(w * h);
  const { sx, sy, iw } = project(mesh, v);
  const tris = mesh.idx.length / 3;
  for (let t = 0; t < tris; t++) {
    if (only && !only(t)) continue;
    const a = mesh.idx[t * 3]!, b = mesh.idx[t * 3 + 1]!, c = mesh.idx[t * 3 + 2]!;
    const ax = sx[a]!, ay = sy[a]!, bx = sx[b]!, by = sy[b]!, cx = sx[c]!, cy = sy[c]!;
    const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
    if (Math.abs(area) < 1e-9) continue;
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cy))), y1 = Math.min(h - 1, Math.ceil(Math.max(ay, by, cy)));
    const wa = iw[a]!, wb = iw[b]!, wc = iw[c]!;
    const o = owner(t);
    for (let py = y0; py <= y1; py++) {
      const qy = py + 0.5;
      for (let px = x0; px <= x1; px++) {
        const qx = px + 0.5;
        const l0 = ((bx - qx) * (cy - qy) - (cx - qx) * (by - qy)) / area;
        const l1 = ((cx - qx) * (ay - qy) - (ax - qx) * (cy - qy)) / area;
        const l2 = 1 - l0 - l1;
        if (l0 < 0 || l1 < 0 || l2 < 0) continue;
        const d = l0 * wa + l1 * wb + l2 * wc;
        const k = py * w + px;
        if (d > depth[k]!) {
          depth[k] = d;
          id[k] = o;
        }
      }
    }
  }
  return { w, h, id, depth };
}

/** Whether pixel (px, py) of the region lies inside the window. */
function inWindow(px: number, py: number): boolean {
  const x = (px + 0.5) / PX + REGION.x0, y = REGION.y1 - (py + 0.5) / PX;
  return Math.abs(x) <= WINDOW.width / 2 && y >= 0 && y <= WINDOW.height;
}

/**
 * For view v: each part (a list of vertex ranges; a triangle belongs to the part of its first
 * vertex) as drawn alone, and how much of it is seen; `upper`: the same for the part's top
 * fraction of rows (its head and upper body), when given.
 */
export function viewCounts(mesh: Mesh, v: number, parts: [number, number][][], opts: ViewOptions = {}): { whole: ViewCount; top: ViewCount; by?: Record<string, number> }[] {
  const upper = opts.upper ?? 0.35;
  const group = opts.group ?? parts.map((_, i) => i);
  const ownerOfVert = (i: number) => parts.findIndex((rs) => rs.some(([a, b]) => i >= a && i < b));
  const tris = mesh.idx.length / 3;
  const triOwner = new Int32Array(tris);
  for (let t = 0; t < tris; t++) triOwner[t] = ownerOfVert(mesh.idx[t * 3]!);
  const all = raster(mesh, v, (t) => triOwner[t]!);
  return parts.map((_, p) => {
    const alone = raster(mesh, v, () => p, (t) => triOwner[t] === p);
    let rowTop = Infinity, rowBottom = -Infinity;
    for (let k = 0; k < alone.id.length; k++) if (alone.id[k] === p) {
      const r = Math.floor(k / alone.w);
      rowTop = Math.min(rowTop, r);
      rowBottom = Math.max(rowBottom, r);
    }
    const cut = rowTop + (rowBottom - rowTop) * upper;
    const whole = { alone: 0, seen: 0 }, top = { alone: 0, seen: 0 };
    const by: Record<string, number> = {};
    for (let k = 0; k < alone.id.length; k++) {
      if (alone.id[k] !== p) continue;
      const px = k % alone.w, py = Math.floor(k / alone.w);
      const front = all.id[k]!;
      const inside = inWindow(px, py);
      const seen = front >= 0 && group[front] === group[p] && inside;
      whole.alone++;
      if (seen) whole.seen++;
      else if (opts.by) {
        const o = String(!inside ? -2 : front);
        by[o] = (by[o] ?? 0) + 1;
      }
      if (py <= cut) {
        top.alone++;
        if (seen) top.seen++;
      }
    }
    return opts.by ? { whole, top, by } : { whole, top };
  });
}
