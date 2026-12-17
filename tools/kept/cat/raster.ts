// A tiny software rasteriser for looking at the skinned body (orthographic, camera on +z rotated by yaw).
import { writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";

export interface Snap {
  P: Float32Array; // skinned positions (world)
  N: Float32Array; // skinned normals
  idx: ArrayLike<number>;
  nTri: number;
  tag?: Uint8Array; // per-vertex tag colour index
}

/**
 * Writes a PNG: front-facing nearest surface shaded by N.V (grey), red where the nearest triangle
 * is back-facing (a fold: culled on screen), blue where only back faces exist (a hole), yellow where
 * the front surface's shading normal points away from the camera.
 */
export function render(s: Snap, out: string, yawDeg: number, pitchDeg = 0, pxPerCm = 60, box?: { cx: number; cy: number; w: number; h: number }) {
  const cy0 = Math.cos((yawDeg * Math.PI) / 180), sy0 = Math.sin((yawDeg * Math.PI) / 180);
  const cp = Math.cos((pitchDeg * Math.PI) / 180), sp = Math.sin((pitchDeg * Math.PI) / 180);
  const nv = s.P.length / 3;
  const X = new Float32Array(nv), Y = new Float32Array(nv), Z = new Float32Array(nv);
  let minx = Infinity, maxx = -Infinity, miny = Infinity, maxy = -Infinity;
  for (let i = 0; i < nv; i++) {
    const x = s.P[i * 3]!, y = s.P[i * 3 + 1]!, z = s.P[i * 3 + 2]!;
    // yaw about y (camera moves to +x for positive yaw), then pitch about x
    const x1 = cy0 * x - sy0 * z, z1 = sy0 * x + cy0 * z;
    const y2 = cp * y - sp * z1, z2 = sp * y + cp * z1;
    X[i] = x1; Y[i] = y2; Z[i] = z2; // camera looks along -Z; larger Z is nearer
    if (x1 < minx) minx = x1; if (x1 > maxx) maxx = x1; if (y2 < miny) miny = y2; if (y2 > maxy) maxy = y2;
  }
  const b = box ?? { cx: (minx + maxx) / 2, cy: (miny + maxy) / 2, w: maxx - minx + 0.6, h: maxy - miny + 0.6 };
  const W = Math.round(b.w * pxPerCm), H = Math.round(b.h * pxPerCm);
  const depthAll = new Float32Array(W * H).fill(-Infinity), faceAll = new Int8Array(W * H), triAll = new Int32Array(W * H).fill(-1);
  const depthF = new Float32Array(W * H).fill(-Infinity), shadeF = new Float32Array(W * H), tagF = new Int16Array(W * H).fill(-1);
  const sx = (x: number) => (x - (b.cx - b.w / 2)) * pxPerCm, sy = (y: number) => ((b.cy + b.h / 2) - y) * pxPerCm;
  // view direction in world (towards camera)
  const V = [sy0 * cp, sp, cy0 * cp];
  for (let t = 0; t < s.nTri; t++) {
    const a = s.idx[t * 3]!, bb = s.idx[t * 3 + 1]!, c = s.idx[t * 3 + 2]!;
    const ax = sx(X[a]!), ay = sy(Y[a]!), bx = sx(X[bb]!), by = sy(Y[bb]!), cx = sx(X[c]!), cyy = sy(Y[c]!);
    const area = (bx - ax) * (cyy - ay) - (by - ay) * (cx - ax);
    if (Math.abs(area) < 1e-9) continue;
    const front = area < 0; // screen y is down: counter-clockwise in world shows as clockwise
    const x0 = Math.max(0, Math.floor(Math.min(ax, bx, cx))), x1 = Math.min(W - 1, Math.ceil(Math.max(ax, bx, cx)));
    const y0 = Math.max(0, Math.floor(Math.min(ay, by, cyy))), y1 = Math.min(H - 1, Math.ceil(Math.max(ay, by, cyy)));
    for (let py = y0; py <= y1; py++) for (let px = x0; px <= x1; px++) {
      const qx = px + 0.5, qy = py + 0.5;
      const w0 = ((bx - qx) * (cyy - qy) - (by - qy) * (cx - qx)) / area;
      const w1 = ((cx - qx) * (ay - qy) - (cyy - qy) * (ax - qx)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * Z[a]! + w1 * Z[bb]! + w2 * Z[c]!;
      const k = py * W + px;
      if (z > depthAll[k]!) { depthAll[k] = z; faceAll[k] = front ? 1 : -1; triAll[k] = t; }
      if (front && z > depthF[k]!) {
        depthF[k] = z;
        let nx = 0, ny = 0, nz = 0;
        for (const [v, w] of [[a, w0], [bb, w1], [c, w2]] as const) { nx += w * s.N[v * 3]!; ny += w * s.N[v * 3 + 1]!; nz += w * s.N[v * 3 + 2]!; }
        const l = Math.hypot(nx, ny, nz) || 1;
        shadeF[k] = (nx * V[0]! + ny * V[1]! + nz * V[2]!) / l;
        if (s.tag) tagF[k] = s.tag[a]!;
      }
    }
  }
  const img = Buffer.alloc(W * H * 3);
  const TAGC = [[90, 90, 90], [70, 160, 90], [80, 110, 200], [200, 140, 60], [170, 80, 170], [60, 170, 170]];
  for (let k = 0; k < W * H; k++) {
    let r = 12, g = 12, bl = 16;
    if (depthF[k]! > -Infinity) {
      const sh = shadeF[k]!;
      const base = s.tag && tagF[k]! >= 0 ? TAGC[tagF[k]! % TAGC.length]! : [200, 200, 200];
      const l = 0.25 + 0.75 * Math.max(0, sh);
      r = base[0]! * l; g = base[1]! * l; bl = base[2]! * l;
      if (sh < 0) { r = 230; g = 210; bl = 40; }
    }
    if (faceAll[k] === -1) {
      if (depthF[k] === -Infinity) { r = 40; g = 80; bl = 255; } else { r = 255; g = 30; bl = 30; }
    }
    img[k * 3] = r; img[k * 3 + 1] = g; img[k * 3 + 2] = bl;
  }
  const ppm = out.replace(/\.png$/, ".ppm");
  writeFileSync(ppm, Buffer.concat([Buffer.from(`P6 ${W} ${H} 255\n`), img]));
  execFileSync("/opt/homebrew/bin/ffmpeg", ["-v", "error", "-y", "-i", ppm, out]);
  let folds = 0, holes = 0, inv = 0;
  const bad = new Map<number, number>();
  for (let k = 0; k < W * H; k++) if (faceAll[k] === -1) bad.set(triAll[k]!, (bad.get(triAll[k]!) ?? 0) + 1);
  for (let k = 0; k < W * H; k++) { if (faceAll[k] === -1) { if (depthF[k] === -Infinity) holes++; else folds++; } else if (depthF[k]! > -Infinity && shadeF[k]! < 0) inv++; }
  return { folds, holes, inv, box: b, bad };
}
