/**
 * Signed-distance description of the cat: a list of parts (ellipsoids, round cones, a flattened
 * cone for each ear), each tied to a bone, smooth-unioned in order into one closed surface. The
 * same parts give the skin weights, so every part is rigid inside and blends only in its fillet.
 */
import {
  CHEEK,
  CHEST,
  EAR,
  EAR_NOTCH,
  FORELEG,
  HALO_EAR_OFFSET,
  HALO_OFFSET,
  HAUNCH,
  HEAD,
  HIND_FOOT,
  HIPS,
  MUZZLE,
  NECK,
  PAW,
  PAW_STAGGER,
  SOFT,
  TAIL_BLEND,
  TAIL_JOINT_BLEND,
  TAIL_POINTS,
  TAIL_RADII,
  type V3,
} from "./design";

export type Dist = (x: number, y: number, z: number) => number;

export interface Part {
  name: string;
  bone: string;
  /** Smooth-union (or smooth-subtract) radius against everything before it, cm. */
  blend: number;
  /** Skin-weight falloff, cm. */
  soft: number;
  subtract: boolean;
  d: Dist;
  /** Bounding sphere for early-outs. */
  bc: V3;
  br: number;
}

// ── Primitives ──────────────────────────────────────────────────────────────────────────────────

function rotationRows(deg: V3): number[] {
  // Rows of R^T for R = Rx * Ry * Rz (applied to world offsets to get local coordinates).
  const [ax, ay, az] = deg.map((d) => (d * Math.PI) / 180) as [number, number, number];
  const cx = Math.cos(ax), sx = Math.sin(ax), cy = Math.cos(ay), sy = Math.sin(ay), cz = Math.cos(az), sz = Math.sin(az);
  // R = Rx Ry Rz
  const r00 = cy * cz, r01 = -cy * sz, r02 = sy;
  const r10 = sx * sy * cz + cx * sz, r11 = -sx * sy * sz + cx * cz, r12 = -sx * cy;
  const r20 = -cx * sy * cz + sx * sz, r21 = cx * sy * sz + sx * cz, r22 = cx * cy;
  // transpose
  return [r00, r10, r20, r01, r11, r21, r02, r12, r22];
}

export function ellipsoid(c: V3, r: V3, tiltDeg?: V3): Dist {
  const [cx, cy, cz] = c;
  const [rx, ry, rz] = r;
  const m = tiltDeg ? rotationRows(tiltDeg) : null;
  return (px, py, pz) => {
    let x = px - cx, y = py - cy, z = pz - cz;
    if (m) {
      const lx = m[0]! * x + m[1]! * y + m[2]! * z;
      const ly = m[3]! * x + m[4]! * y + m[5]! * z;
      const lz = m[6]! * x + m[7]! * y + m[8]! * z;
      x = lx; y = ly; z = lz;
    }
    const k0 = Math.sqrt((x / rx) ** 2 + (y / ry) ** 2 + (z / rz) ** 2);
    const k1 = Math.sqrt((x / (rx * rx)) ** 2 + (y / (ry * ry)) ** 2 + (z / (rz * rz)) ** 2);
    if (k1 < 1e-9) return -Math.min(rx, ry, rz);
    return (k0 * (k0 - 1)) / k1;
  };
}

export function sphere(c: V3, r: number): Dist {
  return (x, y, z) => Math.hypot(x - c[0], y - c[1], z - c[2]) - r;
}

/** Round cone (Quilez): spheres of radius r1 at a and r2 at b joined by their tangent cone. */
export function roundCone(a: V3, b: V3, r1: number, r2: number): Dist {
  const bax = b[0] - a[0], bay = b[1] - a[1], baz = b[2] - a[2];
  const l2 = bax * bax + bay * bay + baz * baz;
  const rr = r1 - r2;
  const a2 = l2 - rr * rr;
  const il2 = 1 / l2;
  return (px, py, pz) => {
    const pax = px - a[0], pay = py - a[1], paz = pz - a[2];
    const y = pax * bax + pay * bay + paz * baz;
    const z = y - l2;
    const xx = pax * l2 - bax * y, xy = pay * l2 - bay * y, xz = paz * l2 - baz * y;
    const x2 = xx * xx + xy * xy + xz * xz;
    const y2 = y * y * l2;
    const z2 = z * z * l2;
    const k = Math.sign(rr) * rr * rr * x2;
    if (Math.sign(z) * a2 * z2 > k) return Math.sqrt(x2 + z2) * il2 - r2;
    if (Math.sign(y) * a2 * y2 < k) return Math.sqrt(x2 + y2) * il2 - r1;
    return (Math.sqrt(x2 * a2 * il2) + y * rr) * il2 - r1;
  };
}

/** A round cone squashed along `w` (unit) by `flat` (thickness / width): the ear. */
export function flatCone(a: V3, b: V3, r1: number, r2: number, w: V3, flat: number): Dist {
  const cone = roundCone(a, b, r1, r2);
  const stretch = 1 / flat - 1;
  const scale = Math.sqrt(flat);
  return (px, py, pz) => {
    const dx = px - a[0], dy = py - a[1], dz = pz - a[2];
    const along = (dx * w[0] + dy * w[1] + dz * w[2]) * stretch;
    return cone(px + w[0] * along, py + w[1] * along, pz + w[2] * along) * scale;
  };
}

export function smin(a: number, b: number, k: number): number {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - (h * h * k) / 4;
}

export function smax(a: number, b: number, k: number): number {
  if (k <= 0) return Math.max(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.max(a, b) + (h * h * k) / 4;
}

// ── Vectors ─────────────────────────────────────────────────────────────────────────────────────

export const mirror = (v: V3): V3 => [-v[0], v[1], v[2]];
export const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
export const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
export const scale3 = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
export const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const len = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
export const norm = (a: V3): V3 => scale3(a, 1 / (len(a) || 1));
export const lerp3 = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];

// ── Ear frame ───────────────────────────────────────────────────────────────────────────────────

export interface EarFrame {
  base: V3;
  tip: V3;
  /** along the ear, base to tip */
  u: V3;
  /** across the ear (outward) */
  v: V3;
  /** out of the opening (front) */
  w: V3;
  length: number;
}

export function earFrame(side: 1 | -1): EarFrame {
  const base: V3 = [EAR.base[0] * side, EAR.base[1], EAR.base[2]];
  const tip: V3 = [EAR.tip[0] * side, EAR.tip[1], EAR.tip[2]];
  const u = norm(sub(tip, base));
  const yaw = (EAR.yawOutDeg * Math.PI) / 180;
  const w0: V3 = [Math.sin(yaw) * side, 0, Math.cos(yaw)];
  const w = norm(sub(w0, scale3(u, dot(u, w0))));
  const v = scale3(cross(u, w), side);
  return { base, tip, u, v, w, length: len(sub(tip, base)) };
}

// ── The cat ─────────────────────────────────────────────────────────────────────────────────────

function ell(name: string, bone: string, c: V3, r: V3, blend: number, soft: number, tilt?: V3): Part {
  return { name, bone, blend, soft, subtract: false, d: ellipsoid(c, r, tilt), bc: c, br: Math.max(r[0], r[1], r[2]) };
}

function cone(name: string, bone: string, a: V3, b: V3, r1: number, r2: number, blend: number, soft: number): Part {
  return {
    name,
    bone,
    blend,
    soft,
    subtract: false,
    d: roundCone(a, b, r1, r2),
    bc: lerp3(a, b, 0.5),
    br: len(sub(b, a)) / 2 + Math.max(r1, r2),
  };
}

/** All parts in smooth-union order. */
export function buildParts(): Part[] {
  const parts: Part[] = [];
  parts.push(ell("hips", "body_1", HIPS.c, HIPS.r, 0, SOFT.hips));
  for (const s of [1, -1] as const) {
    const m = (v: V3): V3 => (s === 1 ? v : mirror(v));
    parts.push(ell(`haunch${s}`, "body_1", m(HAUNCH.c), HAUNCH.r, HAUNCH.blend, SOFT.hips));
    parts.push(ell(`hindfoot${s}`, "body_1", m(HIND_FOOT.c), HIND_FOOT.r, HIND_FOOT.blend, SOFT.hips));
  }
  parts.push(ell("chest", "body_2", CHEST.c, CHEST.r, CHEST.blend, SOFT.chest, CHEST.tilt));
  parts.push(ell("neck", "body_3", NECK.c, NECK.r, NECK.blend, SOFT.neck));
  parts.push(ell("head", "head", HEAD.c, HEAD.r, HEAD.blend, SOFT.head));
  parts.push(ell("cheek_l", "head", CHEEK.c, CHEEK.r, CHEEK.blend, SOFT.head));
  parts.push(ell("cheek_r", "head", mirror(CHEEK.c), CHEEK.r, CHEEK.blend, SOFT.head));
  parts.push(ell("muzzle", "head", MUZZLE.c, MUZZLE.r, MUZZLE.blend, SOFT.head));

  for (const s of [1, -1] as const) {
    const f = earFrame(s);
    const bone = s === 1 ? "ear_l" : "ear_r";
    parts.push({
      name: bone,
      bone,
      blend: EAR.blend,
      soft: SOFT.ear,
      subtract: false,
      d: flatCone(f.base, f.tip, EAR.baseHalfWidth, EAR.tipRadius, f.w, EAR.flatness),
      bc: lerp3(f.base, f.tip, 0.5),
      br: f.length / 2 + EAR.baseHalfWidth,
    });
    if (s === 1) {
      // Notch in the outer edge of the left ear.
      const t = EAR_NOTCH.along;
      const halfWidth = EAR.baseHalfWidth + (EAR.tipRadius - EAR.baseHalfWidth) * t;
      const c = add(lerp3(f.base, f.tip, t), scale3(f.v, halfWidth * EAR_NOTCH.out));
      parts.push({
        name: "ear_notch",
        bone,
        blend: EAR_NOTCH.blend,
        soft: SOFT.ear,
        subtract: true,
        d: sphere(c, EAR_NOTCH.radius),
        bc: c,
        br: EAR_NOTCH.radius,
      });
    }
  }

  for (const s of [1, -1] as const) {
    const m = (v: V3): V3 => (s === 1 ? v : mirror(v));
    const leg = s === 1 ? "leg_l" : "leg_r";
    const paw = s === 1 ? "paw_l" : "paw_r";
    const stagger: V3 = [0, 0, PAW_STAGGER * s];
    parts.push(cone(leg, leg, m(FORELEG.top), add(m(FORELEG.bottom), stagger), FORELEG.rTop, FORELEG.rBottom, FORELEG.blend, SOFT.leg));
    parts.push(ell(paw, paw, add(m(PAW.c), stagger), PAW.r, PAW.blend, SOFT.paw));
  }

  for (let i = 0; i < TAIL_POINTS.length - 1; i++) {
    parts.push(cone(`tail_${i + 1}`, `tail_${i + 1}`, TAIL_POINTS[i]!, TAIL_POINTS[i + 1]!, TAIL_RADII[i]!, TAIL_RADII[i + 1]!, i === 0 ? TAIL_BLEND : TAIL_JOINT_BLEND, SOFT.tail));
  }
  return parts;
}

/** The body field: negative inside. */
export function makeField(parts: Part[]): Dist {
  return (x, y, z) => {
    let d = 1e9;
    for (const p of parts) {
      const lb = Math.hypot(x - p.bc[0], y - p.bc[1], z - p.bc[2]) - p.br;
      if (p.subtract) {
        if (lb >= p.blend - d) continue;
        d = smax(d, -p.d(x, y, z), p.blend);
      } else {
        if (lb >= d + p.blend) continue;
        d = smin(d, p.d(x, y, z), p.blend);
      }
    }
    return d;
  };
}

/**
 * The halo surface: the body without its ears, inflated by HALO_OFFSET, smooth-unioned with the
 * ears inflated only by HALO_EAR_OFFSET, so the glow hugs the thin ears instead of ballooning.
 */
export function haloField(parts: Part[]): Dist {
  const body = makeField(parts.filter((p) => !p.bone.startsWith("ear_")));
  const ears = parts.filter((p) => p.bone.startsWith("ear_") && !p.subtract);
  return (x, y, z) => {
    let d = body(x, y, z) - HALO_OFFSET;
    for (const e of ears) d = smin(d, e.d(x, y, z) - HALO_EAR_OFFSET, 0.2);
    return d;
  };
}

export function gradient(f: Dist, x: number, y: number, z: number, out: number[], eps = 0.004): void {
  const gx = f(x + eps, y, z) - f(x - eps, y, z);
  const gy = f(x, y + eps, z) - f(x, y - eps, z);
  const gz = f(x, y, z + eps) - f(x, y, z - eps);
  const l = Math.hypot(gx, gy, gz) || 1;
  out[0] = gx / l;
  out[1] = gy / l;
  out[2] = gz / l;
}

/**
 * Skin weights of one point: each bone gets `exp(-(d_part - d_min) / soft)` from its parts, the
 * best four are kept and normalised. Writes bone indices and weights (4 each).
 */
export function skinWeights(parts: Part[], boneIndex: Map<string, number>, x: number, y: number, z: number, outIndex: number[], outWeight: number[]): void {
  let dmin = Infinity;
  const ds: number[] = [];
  for (const p of parts) {
    const d = p.subtract ? Infinity : p.d(x, y, z);
    ds.push(d);
    if (d < dmin) dmin = d;
  }
  const acc = new Map<number, number>();
  parts.forEach((p, i) => {
    if (p.subtract) return;
    const w = Math.exp(-Math.max(0, ds[i]! - dmin) / p.soft);
    if (w < 1e-4) return;
    const b = boneIndex.get(p.bone);
    if (b === undefined) throw new Error(`unknown bone ${p.bone}`);
    acc.set(b, (acc.get(b) ?? 0) + w);
  });
  const ranked = [...acc.entries()].sort((a, b) => b[1] - a[1] || a[0] - b[0]).slice(0, 4);
  let sum = ranked.reduce((s, e) => s + e[1], 0);
  const kept = ranked.filter((e) => e[1] / sum >= 0.02);
  sum = kept.reduce((s, e) => s + e[1], 0);
  for (let k = 0; k < 4; k++) {
    const e = kept[k];
    outIndex[k] = e ? e[0] : 0;
    outWeight[k] = e ? e[1] / sum : 0;
  }
  // exact float32 sum: give the remainder to the largest
  const f = new Float32Array(outWeight);
  const rest = (f[1] ?? 0) + (f[2] ?? 0) + (f[3] ?? 0);
  outWeight[0] = 1 - rest;
}
