// Shared parts of the village models' stills: read a data module, split it into its parts, light it as
// the lively village lights its things (the village builder's lively.ts: shadeFor by day and night,
// skierShade for the people and chairs), pose parts as rig.ts does, and draw triangles into a picture
// with a depth buffer (orthographic, seen from the front and a little above, as the Go's eye sees the
// village). No WebGL: plain arithmetic, so the pictures are the same on every run.
import { readFileSync } from "node:fs";

export const V = {
  add: (a, b) => [a[0] + b[0], a[1] + b[1], a[2] + b[2]],
  sub: (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]],
  scale: (a, k) => [a[0] * k, a[1] * k, a[2] * k],
  dot: (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2],
  cross: (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]],
  unit: (a) => { const l = Math.hypot(a[0], a[1], a[2]) || 1; return [a[0] / l, a[1] / l, a[2] / l]; },
  mix: (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t],
};
const UP = [0, 1, 0];

/** The figure data object in a generated module (its literal is plain JSON-like data). */
export function readModule(file) {
  const src = readFileSync(file, "utf8");
  const m = src.match(/export const \w+: FigureData = (\{[\s\S]*?\n\});/);
  if (!m) throw new Error(`no figure data in ${file}`);
  return Function(`return (${m[1]});`)();
}

export function decode(d) {
  const b = (s) => { const buf = Buffer.from(s, "base64"); return buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length); };
  const p = new Uint16Array(b(d.pos)), q = new Int8Array(b(d.nrm)), c = new Uint16Array(b(d.col));
  const index = d.index32 ? new Uint32Array(b(d.idx)) : new Uint16Array(b(d.idx));
  const n = d.vertices;
  const pos = [], nrm = [], col = [];
  for (let i = 0; i < n; i++) {
    pos.push([0, 1, 2].map((k) => d.min[k] + ((d.max[k] - d.min[k]) * p[i * 3 + k]) / 65535));
    nrm.push(V.unit([q[i * 3] / 127, q[i * 3 + 1] / 127, q[i * 3 + 2] / 127]));
    col.push([0, 1, 2].map((k) => c[i * 3 + k] / 65535));
  }
  return { pos, nrm, col, index, marks: d.marks ?? {}, anchors: d.anchors ?? {}, triangles: d.triangles };
}

/** Triangles as rig.ts Shapes ({ p, n, albedo }), by mark (each triangle in the run of its first corner), or all under "all". */
export function shapes(m) {
  const out = {};
  const runs = Object.entries(m.marks);
  for (let t = 0; t < m.index.length; t += 3) {
    const ids = [m.index[t], m.index[t + 1], m.index[t + 2]];
    const run = runs.find(([, [a, e]]) => ids[0] >= a && ids[0] < e);
    const name = run ? run[0] : "all";
    const albedo = V.scale(V.add(V.add(m.col[ids[0]], m.col[ids[1]]), m.col[ids[2]]), 1 / 3);
    (out[name] ??= []).push({ p: ids.map((i) => m.pos[i]), n: ids.map((i) => m.nrm[i]), albedo });
  }
  return out;
}

export function lin(hex) {
  const v = parseInt(hex.slice(1), 16);
  return [(v >> 16) & 255, (v >> 8) & 255, v & 255].map((c) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; });
}

// ---- light, as the lively village's (lively.ts, 17 Dec) ----
const SUN_DIR = V.unit([-0.85, 0.36, 0.38]);
const DAY = { sky: [0.3, 0.36, 0.48], ground: [0.22, 0.23, 0.27], sun: [1.05, 0.97, 0.86] };
const NIGHT = { sky: [0.17, 0.19, 0.31], ground: [0.1, 0.1, 0.15], glowDir: V.unit([0, -0.35, 1]), glow: [0.16, 0.1, 0.05] };
const shoulder = (c) => (c < 0.8 ? c : 0.8 + 0.2 * (1 - Math.exp(-(c - 0.8) / 0.2)));
/** shadeFor: what stands in the village (houses, trees, lamps, the balloon, the climbers). */
export function villageShade(night) {
  return (a, n) => {
    const hemi = 0.5 + 0.5 * n[1];
    let l;
    if (night) {
      l = V.add(V.scale(NIGHT.sky, hemi), V.scale(NIGHT.ground, 1 - hemi));
      l = V.add(l, V.scale(NIGHT.glow, Math.max(0, V.dot(n, NIGHT.glowDir))));
    } else {
      l = V.add(V.add(V.scale(DAY.sky, hemi), V.scale(DAY.ground, 1 - hemi)), V.scale(DAY.sun, Math.max(0, V.dot(n, SUN_DIR))));
    }
    return [shoulder(a[0] * l[0]), shoulder(a[1] * l[1]), shoulder(a[2] * l[2])];
  };
}
/** skierShade: the skiers and chairs (a soft top light by day; by night a dim blue fill and one lamp's pool). */
export function skierShade(night, lamp = null) {
  return (a, n, p) => {
    const k = 0.775 + 0.275 * n[1] + 0.05 * n[2] - 0.1 * n[0];
    let l = [1, 1, 1];
    if (night) {
      l = [0.2, 0.22, 0.34];
      if (lamp) {
        const d = Math.hypot(lamp.pos[0] - p[0], lamp.pos[1] - p[1], lamp.pos[2] - p[2]);
        const f = 1 / (1 + (d / lamp.r0) ** 2);
        l = V.add(l, V.scale(lamp.color, f));
      }
    }
    return [Math.min(1, a[0] * k * l[0]), Math.min(1, a[1] * k * l[1]), Math.min(1, a[2] * k * l[2])];
  };
}

// ---- frames, as rig.ts ----
export function boneFrame(a, b, front) {
  const y = V.unit(V.sub(b, a));
  let z = V.sub(front, V.scale(y, V.dot(front, y)));
  if (Math.hypot(...z) < 1e-6) z = Math.abs(y[1]) < 0.9 ? V.cross(y, UP) : V.cross(y, [1, 0, 0]);
  z = V.unit(z);
  return { o: a, x: V.cross(y, z), y, z };
}
export function upFrame(o, up, front) {
  return { ...boneFrame([0, 0, 0], up, front), o };
}
const toWorld = (f, p) => V.add(f.o, V.add(V.add(V.scale(f.x, p[0]), V.scale(f.y, p[1])), V.scale(f.z, p[2])));
const dirToWorld = (f, d) => V.add(V.add(V.scale(f.x, d[0]), V.scale(f.y, d[1])), V.scale(f.z, d[2]));

/** World triangles ({ p, c }: corners and their lit colours) of a shape placed by a frame. */
export function place(shape, f, shade) {
  return shape.map((t) => {
    const p = t.p.map((q) => toWorld(f, q));
    const n = t.n.map((q) => V.unit(dirToWorld(f, q)));
    return { p, c: p.map((q, i) => shade(t.albedo, n[i], q)) };
  });
}
export const IDENTITY = { o: [0, 0, 0], x: [1, 0, 0], y: [0, 1, 0], z: [0, 0, 1] };

/** A box shape (rig.ts boxShape), for today's coded shapes. */
export function boxShape(x0, x1, y0, y1, z0, z1, albedo) {
  const out = [];
  const q = (n, c) => { out.push({ p: [c[0], c[1], c[2]], n: [n, n, n], albedo }); out.push({ p: [c[0], c[2], c[3]], n: [n, n, n], albedo }); };
  q([1, 0, 0], [[x1, y0, z0], [x1, y1, z0], [x1, y1, z1], [x1, y0, z1]]);
  q([-1, 0, 0], [[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]]);
  q([0, 1, 0], [[x0, y1, z0], [x0, y1, z1], [x1, y1, z1], [x1, y1, z0]]);
  q([0, -1, 0], [[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]]);
  q([0, 0, 1], [[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]]);
  q([0, 0, -1], [[x0, y0, z0], [x0, y1, z0], [x1, y1, z0], [x1, y0, z0]]);
  return out;
}
export function ballShape(c, r, colour, segs = 8, rings = 6) {
  const out = [];
  const at = (i, j) => { const lat = Math.PI / 2 - (Math.PI * i) / rings, lon = (2 * Math.PI * j) / segs; return [Math.cos(lat) * Math.sin(lon), Math.sin(lat), Math.cos(lat) * Math.cos(lon)]; };
  for (let i = 0; i < rings; i++) for (let j = 0; j < segs; j++) {
    const albedo = colour(Math.PI / 2 - (Math.PI * (i + 0.5)) / rings);
    const a = at(i, j), b = at(i + 1, j), d = at(i + 1, j + 1), e = at(i, j + 1);
    const v = (n) => V.add(c, V.scale(n, r));
    out.push({ p: [v(a), v(b), v(d)], n: [a, b, d], albedo });
    out.push({ p: [v(a), v(d), v(e)], n: [a, d, e], albedo });
  }
  return out;
}

/**
 * Draws world triangles into an RGB picture: `ppc` pixels a cm, centred on `centre`, w x h pixels,
 * seen along -z after turning the world by `yaw` about the vertical and tilting it `pitch` toward the
 * viewer (from above). Supersampled `ss` x `ss`, then averaged. Returns { rgb (Buffer, sRGB), w, h }.
 */
export function draw(tris, { w, h, ppc, centre, yaw = 0, pitch = 0.06, bg = [0.5, 0.5, 0.5], ss = 3 }) {
  const W = w * ss, H = h * ss, k = ppc * ss;
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch);
  const view = (q) => {
    let x = q[0] - centre[0], y = q[1] - centre[1], z = q[2] - centre[2];
    [x, z] = [x * cy + z * sy, -x * sy + z * cy];
    [y, z] = [y * cp - z * sp, y * sp + z * cp];
    return [W / 2 + x * k, H / 2 - y * k, z];
  };
  const col = new Float32Array(W * H * 3), depth = new Float32Array(W * H).fill(-Infinity);
  for (let i = 0; i < W * H; i++) col.set(bg, i * 3);
  for (const t of tris) {
    const a = view(t.p[0]), b = view(t.p[1]), c = view(t.p[2]);
    const area = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    if (Math.abs(area) < 1e-12) continue;
    const x0 = Math.max(0, Math.floor(Math.min(a[0], b[0], c[0]))), x1 = Math.min(W - 1, Math.ceil(Math.max(a[0], b[0], c[0])));
    const y0 = Math.max(0, Math.floor(Math.min(a[1], b[1], c[1]))), y1 = Math.min(H - 1, Math.ceil(Math.max(a[1], b[1], c[1])));
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const px = x + 0.5, py = y + 0.5;
      const w0 = ((b[0] - px) * (c[1] - py) - (b[1] - py) * (c[0] - px)) / area;
      const w1 = ((c[0] - px) * (a[1] - py) - (c[1] - py) * (a[0] - px)) / area;
      const w2 = 1 - w0 - w1;
      if (w0 < 0 || w1 < 0 || w2 < 0) continue;
      const z = w0 * a[2] + w1 * b[2] + w2 * c[2];
      const i = y * W + x;
      if (z <= depth[i]) continue;
      depth[i] = z;
      for (let ch = 0; ch < 3; ch++) col[i * 3 + ch] = w0 * t.c[0][ch] + w1 * t.c[1][ch] + w2 * t.c[2][ch];
    }
  }
  const rgb = Buffer.alloc(w * h * 3);
  const enc = (v) => { v = Math.min(1, Math.max(0, v)); return Math.round(255 * (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055)); };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let ch = 0; ch < 3; ch++) {
    let s = 0;
    for (let dy = 0; dy < ss; dy++) for (let dx = 0; dx < ss; dx++) s += col[((y * ss + dy) * W + x * ss + dx) * 3 + ch];
    rgb[(y * w + x) * 3 + ch] = enc(s / (ss * ss));
  }
  return { rgb, w, h };
}

/** A picture enlarged n times, nearest (to see a view's own pixels). */
export function enlarge(pic, n) {
  const w = pic.w * n, h = pic.h * n, rgb = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) pic.rgb.copy(rgb, (y * w + x) * 3, ((Math.floor(y / n) * pic.w) + Math.floor(x / n)) * 3, ((Math.floor(y / n) * pic.w) + Math.floor(x / n)) * 3 + 3);
  return { rgb, w, h };
}
