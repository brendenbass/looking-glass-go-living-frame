/**
 * The snow globe's third framing, `framing=mountain` (the owner's idea, 4 Dec): a snow slope inside
 * the unchanged shelf box, rising from just behind the glass (a strip of the board shows in front)
 * to meet the back wall a little over halfway up, banked against the two book walls. The village
 * stands on small level steps cut into it; skiers come down a piste in easy curves and a chair lift
 * carries them back up. Pure parts only (no WebGL); the drawing is in snowGlobe.ts and mountain.ts.
 *
 * Two depth profiles (`slope=deep|near`), because the Go is sharp only near the glass:
 * - deep: the slope uses the box's whole depth, its top meeting the back wall 8 cm behind the glass;
 * - near: the slope rises within the front 5 cm, then a near-upright drift, then a short level top.
 *
 * The motion repeats exactly over the loop T (`globeLoopS`, default 16 s): K = 4 identical skiers
 * spaced evenly round one closed route (seated on a chair up the lift, then down the piste), and
 * N = 8 chairs spaced evenly round the lift's loop, both going round once every 2T. After one loop
 * every skier stands exactly where the skier two places ahead stood, and every chair where the
 * chair four places ahead hung. Skier i rides chair 2i: both have the same phase, so a skier reaches
 * the bottom station exactly as its chair leaves.
 */
import type { HouseSpec, ChurchSpec, TreeSpec, LampSpec, FenceSpec, StringSpec, SlopeProfile, V3 } from "./globeLayout";
import { smoothstep, WINDOW } from "./globeLayout";

const W = WINDOW.width / 2;
/** The back wall's inner face (the shelf box is 8 cm deep; config.box.depth). */
export const BACK_Z = -7.98;

/** Each profile: where the snow starts behind the glass, where "the top" is, and (z, y) points of its height along the middle, from the front. */
export const PROFILES: Record<SlopeProfile, { zFront: number; zTop: number; pts: [number, number][] }> = {
  deep: {
    zFront: -0.7,
    zTop: -7.55,
    pts: [[-0.7, 0.12], [-1.8, 0.4], [-3.2, 1.15], [-4.6, 2.45], [-6.0, 4.35], [-7.2, 6.4], [BACK_Z, 7.35]],
  },
  near: {
    zFront: -0.6,
    zTop: -5.95,
    pts: [[-0.6, 0.12], [-1.5, 0.45], [-2.5, 1.25], [-3.5, 2.55], [-4.4, 4.25], [-5.0, 5.95], [-5.45, 7.0], [-5.9, 7.45], [-6.6, 7.6], [BACK_Z, 7.7]],
  },
};

/** A monotone cubic through the points (Fritsch-Carlson): no overshoot, so the slope never dips. */
export function monotoneCubic(pts: readonly [number, number][]): (x: number) => number {
  const xs = pts.map((p) => p[0]);
  const ys = pts.map((p) => p[1]);
  const n = xs.length;
  const d: number[] = [];
  for (let i = 0; i < n - 1; i++) d.push((ys[i + 1]! - ys[i]!) / (xs[i + 1]! - xs[i]!));
  const m: number[] = [d[0]!];
  for (let i = 1; i < n - 1; i++) m.push(d[i - 1]! * d[i]! <= 0 ? 0 : (d[i - 1]! + d[i]!) / 2);
  m.push(d[n - 2]!);
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) { m[i] = 0; m[i + 1] = 0; continue; }
    const a = m[i]! / d[i]!, b = m[i + 1]! / d[i]!;
    const s = a * a + b * b;
    if (s > 9) { const t = 3 / Math.sqrt(s); m[i] = t * a * d[i]!; m[i + 1] = t * b * d[i]!; }
  }
  return (x: number) => {
    if (x <= xs[0]!) return ys[0]!;
    if (x >= xs[n - 1]!) return ys[n - 1]!;
    let i = 0;
    while (x > xs[i + 1]!) i++;
    const h = xs[i + 1]! - xs[i]!, t = (x - xs[i]!) / h;
    const t2 = t * t, t3 = t2 * t;
    return (2 * t3 - 3 * t2 + 1) * ys[i]! + (t3 - 2 * t2 + t) * h * m[i]! + (-2 * t3 + 3 * t2) * ys[i + 1]! + (t3 - t2) * h * m[i + 1]!;
  };
}

/** A flat step cut into the slope (rounded rectangle, world cm) at height y. */
export interface Terrace { x: number; z: number; w: number; d: number; y: number; blend?: number }

export interface Slope {
  profile: SlopeProfile;
  zFront: number;
  zTop: number;
  /** z of a place `s` of the way up (0 the front edge, 1 the top). */
  zAt(s: number): number;
  /** The snow's top at (x, z), world cm; 0 in front of the snow. */
  height(x: number, z: number): number;
  terraces: Terrace[];
}

/** The slope for a profile, with steps cut for the buildings (added later with `cut`). */
export function makeSlope(profile: SlopeProfile): Slope & { cut(t: Omit<Terrace, "y"> & { y?: number; blend?: number }): number } {
  const P = PROFILES[profile];
  // the profile is defined along -z (front to back)
  const base = monotoneCubic(P.pts.map(([z, y]) => [-z, y]));
  const terraces: Terrace[] = [];
  const raw = (x: number, z: number) => {
    if (z > P.zFront) return 0;
    let h = base(-z);
    // drifts piled against the two book walls, nothing at the front edge
    const wall = Math.max(0, W - Math.abs(x));
    h += 0.75 * Math.exp(-wall / 0.45) * smoothstep(0, 1.5, P.zFront - z);
    // a gentle unevenness, so the snow does not look machined
    h += 0.05 * Math.sin(1.7 * x + 0.9 * z) * Math.sin(0.8 * x - 1.3 * z) * smoothstep(0, 0.8, P.zFront - z);
    return h;
  };
  const slope = {
    profile,
    zFront: P.zFront,
    zTop: P.zTop,
    terraces,
    zAt: (s: number) => P.zFront + s * (P.zTop - P.zFront),
    height(x: number, z: number): number {
      const h = raw(x, z);
      if (z > P.zFront) return 0;
      // the nearest step wins, so every footprint is exactly level
      let best = 0;
      let y = h;
      for (const t of terraces) {
        const dx = Math.max(Math.abs(x - t.x) - t.w / 2, 0);
        const dz = Math.max(Math.abs(z - t.z) - t.d / 2, 0);
        const k = 1 - smoothstep(0, t.blend ?? 0.4, Math.hypot(dx, dz));
        if (k > best) {
          best = k;
          y = t.y;
        }
      }
      return h + (y - h) * best;
    },
    /** Cuts a level step for a footprint, at the slope's height at its middle (or at `y`), blended into the snow over 0.4 cm (or `blend`); returns that height. */
    cut(t: Omit<Terrace, "y"> & { y?: number; blend?: number }): number {
      const y = t.y ?? raw(t.x, t.z);
      terraces.push(t.blend === undefined ? { x: t.x, z: t.z, w: t.w, d: t.d, y } : { x: t.x, z: t.z, w: t.w, d: t.d, y, blend: t.blend });
      return y;
    },
  };
  return slope;
}

// ---------------------------------------------------------------------------------------------
// The village, the piste and the lift, placed by (x, s): s is how far up the slope (0..1)
// ---------------------------------------------------------------------------------------------

/**
 * Piste centre line, (x, u), from the top (u = 1, by the lift's top station) to the bottom (u = 0,
 * by its bottom station). u runs from s = 0.08 to just below the lift's top (`pisteXZ`).
 */
export const PISTE_XU: [number, number][] = [[1.75, 1], [0.85, 0.88], [0.15, 0.75], [0.6, 0.59], [1.45, 0.435], [0.35, 0.26], [0.85, 0.095], [1.7, 0]];
export const PISTE_HALF_WIDTH = 0.4;

/** The lift: its up line and return line (x), and its two wheels' places up the slope. */
export const LIFT = { xUp: 2.28, xDown: 2.82, sBottom: 0.1, cableAbove: 1.05, topCableAbove: 1.5, hang: 0.5 } as const;
/**
 * Where the lift's top station stands (s). On the near slope it is a mid station at the head of the
 * even slope (s 0.68), below the near-upright drift, so the run never comes down the drift.
 */
export const LIFT_TOP: Record<SlopeProfile, number> = { deep: 0.955, near: 0.66 };

/** Loop plan: 4 skiers and 4 chairs go round once every two loops; skier i rides chair i. */
export const MOTION = { skiers: 4, chairs: 4, roundsPerLoop: 0.5 } as const;

/**
 * Jacket and seat colours, one strong colour each. In one loop every skier and chair moves
 * skiers x roundsPerLoop places on, into another's place, so the colours repeat with that step
 * (here two places: two colours alternating), or the loop would not close exactly.
 */
export const JACKETS = ["#ff3b30", "#2fb0ff"] as const;
export const SEATS = ["#ff7a1a", "#3ad16b"] as const;

/** The piste's control points in (x, z) for this slope. */
export function pisteXZ(slope: Slope): [number, number][] {
  const top = LIFT_TOP[slope.profile] - 0.03;
  return PISTE_XU.map(([x, u]) => [x, slope.zAt(0.08 + u * (top - 0.08))]);
}

export interface MountainVillage {
  houses: HouseSpec[];
  church: ChurchSpec;
  trees: TreeSpec[];
  lamps: LampSpec[];
  fences: FenceSpec[];
  strings: StringSpec[];
}

/** The village on the slope: fine detail low and near the glass, big simple shapes high. Buildings get level steps. */
export function mountainVillage(slope: ReturnType<typeof makeSlope>): MountainVillage {
  const z = (s: number) => slope.zAt(s);
  const houses: HouseSpec[] = [
    { x: -2.45, z: z(0.14), w: 1.35, d: 1.1, h: 1.05, roof: 0.75, wall: "#b4554c", trim: "#6b2f2b", windows: 2, chimney: true },
    { x: -0.85, z: z(0.12), w: 1.2, d: 1.0, h: 0.95, roof: 0.68, wall: "#d8b36c", trim: "#7a5a2a", windows: 2, chimney: false },
    { x: -2.55, z: z(0.4), w: 1.15, d: 0.95, h: 0.9, roof: 0.62, wall: "#7f9db8", trim: "#3f5468", windows: 1, chimney: true },
  ];
  const church: ChurchSpec = { x: -1.05, z: z(0.33), w: 1.3, d: 1.55, h: 1.35, roof: 0.8, wall: "#e9e2d2", towerW: 0.64, towerH: 2.7, spire: 1.5 };
  for (const h of houses) slope.cut({ x: h.x, z: h.z, w: h.w + 0.3, d: h.d + 0.3 });
  slope.cut({ x: church.x, z: church.z + 0.25, w: church.w + 0.3, d: church.d + church.towerW + 0.3 });
  const trees: TreeSpec[] = [
    { x: -1.75, z: z(0.19), h: 1.35, r: 0.42, star: true },
    { x: -3.0, z: z(0.6), h: 1.9, r: 0.55, star: false },
    { x: -1.75, z: z(0.62), h: 1.7, r: 0.5, star: false },
    { x: -2.7, z: z(0.82), h: 2.1, r: 0.6, star: false },
    { x: -1.15, z: z(0.9), h: 1.9, r: 0.55, star: false },
    { x: 0.3, z: z(0.97), h: 1.7, r: 0.5, star: false },
    { x: -0.35, z: z(0.92), h: 1.2, r: 0.38, star: false },
  ];
  // above the near slope's mid station there is room for one more big pine (on the deep slope the run is there)
  if (slope.profile === "near") trees.push({ x: 1.75, z: z(0.86), h: 1.4, r: 0.42, star: false });
  // two lamps at the foot of the piste carry the string of lights; four more stand along the run,
  // on alternate sides of it, where their pools fall on the slope
  const lamps: LampSpec[] = [
    { x: 0.05, z: z(0.06), h: 1.05 },
    { x: 1.65, z: z(0.2), h: 1.0 },
  ];
  const run = makePath(smoothOnSlope(pisteXZ(slope), 12, (x, zz) => slope.height(x, zz)));
  const line = run.points;
  for (let f = 0.12; f < 0.8 && lamps.length < 6; f += 0.04) {
    const { p, dir } = run.at(f);
    const l = Math.hypot(dir[0], dir[2]) || 1;
    // the side of the run with more room (outside its bend), if it has enough
    const spots = [-1, 1].map((side) => {
      const x = p[0] + (side * (PISTE_HALF_WIDTH + 0.28) * dir[2]) / l, zz = p[2] - (side * (PISTE_HALF_WIDTH + 0.28) * dir[0]) / l;
      return { x, z: zz, room: planDistance(x, zz, line) };
    });
    const best = spots[0]!.room >= spots[1]!.room ? spots[0]! : spots[1]!;
    const spaced = lamps.every((o) => Math.hypot(o.x - best.x, o.z - best.z) > 1.1);
    if (spaced && best.room > PISTE_HALF_WIDTH + 0.15 && best.x < LIFT.xUp - 0.3 && Math.abs(best.x) < 3.2) lamps.push({ x: best.x, z: best.z, h: 0.95 });
  }
  for (const l of lamps) slope.cut({ x: l.x, z: l.z, w: 0.3, d: 0.3 });
  const fences: FenceSpec[] = [{ x0: -3.45, x1: -1.6, z: z(0.015), h: 0.3 }];
  const strings: StringSpec[] = [{ from: 0, to: 1, sag: 0.3, bulbs: 11 }];
  return { houses, church, trees, lamps, fences, strings };
}

// ---------------------------------------------------------------------------------------------
// Paths and the exact loop
// ---------------------------------------------------------------------------------------------

/** A polyline with its cumulative lengths: `at(f)` is the point a fraction f along it, with its direction. */
export interface Path {
  points: V3[];
  length: number;
  at(f: number): { p: V3; dir: V3 };
}

export function makePath(points: V3[]): Path {
  const cum = [0];
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1]!, b = points[i]!;
    cum.push(cum[i - 1]! + Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]));
  }
  const length = cum[cum.length - 1]!;
  return {
    points,
    length,
    at(f: number) {
      const s = Math.min(1, Math.max(0, f)) * length;
      let i = 1;
      while (i < points.length - 1 && cum[i]! < s) i++;
      const a = points[i - 1]!, b = points[i]!;
      const seg = cum[i]! - cum[i - 1]! || 1;
      const t = (s - cum[i - 1]!) / seg;
      const dir: V3 = [(b[0] - a[0]) / seg, (b[1] - a[1]) / seg, (b[2] - a[2]) / seg];
      return { p: [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t], dir };
    },
  };
}

/** Catmull-Rom through (x, z) points, `per` samples a span, lying on the snow. */
export function smoothOnSlope(xz: [number, number][], per: number, height: (x: number, z: number) => number, lift = 0): V3[] {
  const out: V3[] = [];
  for (let i = 0; i < xz.length - 1; i++) {
    const p0 = xz[Math.max(0, i - 1)]!, p1 = xz[i]!, p2 = xz[i + 1]!, p3 = xz[Math.min(xz.length - 1, i + 2)]!;
    for (let k = 0; k < per; k++) {
      const t = k / per, t2 = t * t, t3 = t2 * t;
      const c = (a: number, b: number, cc: number, d: number) => 0.5 * (2 * b + (-a + cc) * t + (2 * a - 5 * b + 4 * cc - d) * t2 + (-a + 3 * b - 3 * cc + d) * t3);
      const x = c(p0[0], p1[0], p2[0], p3[0]), z = c(p0[1], p1[1], p2[1], p3[1]);
      out.push([x, height(x, z) + lift, z]);
    }
  }
  const last = xz[xz.length - 1]!;
  out.push([last[0], height(last[0], last[1]) + lift, last[1]]);
  return out;
}

/** Phase (0..1) of object `i` of `count` on a route it goes round once every `periodS`, at time t: exact at whole loops. */
export function routePhase(t: number, periodS: number, i: number, count: number): number {
  const raw = t / periodS + i / count;
  return raw - Math.floor(raw);
}

export interface Lift {
  /** The chairs' closed loop: up line, round the top wheel, return line, round the bottom wheel (at cable height). */
  loop: Path;
  /** Fraction of the loop at the top wheel (the end of the up line): a skier rides from 0 to here. */
  vTop: number;
  bottom: V3;
  top: V3;
  pylons: { z: number; ground: number; cable: number }[];
}

/**
 * The lift for a slope. `heights` (the lively village only, skierRound.ts): the cable's height over
 * the snow at the two stations, lower, so a chair's seat comes down to the skiers there.
 */
export function makeLift(slope: Slope, heights: { cableAbove: number; topCableAbove: number } = LIFT): Lift {
  const xc = (LIFT.xUp + LIFT.xDown) / 2, r = (LIFT.xDown - LIFT.xUp) / 2;
  const zb = slope.zAt(LIFT.sBottom), zt = slope.zAt(LIFT_TOP[slope.profile]);
  const bottom: V3 = [xc, slope.height(xc, zb) + heights.cableAbove, zb];
  const top: V3 = [xc, slope.height(xc, zt) + heights.topCableAbove, zt];
  const pts: V3[] = [[LIFT.xUp, bottom[1], zb], [LIFT.xUp, top[1], zt]];
  for (let k = 1; k < 12; k++) {
    const a = Math.PI - (k / 12) * Math.PI; // round the back of the top wheel, from the up side to the return side
    pts.push([xc + r * Math.cos(a), top[1], zt - r * Math.sin(a)]);
  }
  pts.push([LIFT.xDown, top[1], zt], [LIFT.xDown, bottom[1], zb]);
  for (let k = 1; k < 12; k++) {
    const a = (k / 12) * Math.PI; // round the front of the bottom wheel, back to the up side
    pts.push([xc + r * Math.cos(a), bottom[1], zb + r * Math.sin(a)]);
  }
  pts.push([LIFT.xUp, bottom[1], zb]);
  const loop = makePath(pts);
  const up = Math.hypot(top[1] - bottom[1], zt - zb);
  const pylons = [0.36, 0.7].map((f) => {
    const z = zb + (zt - zb) * f;
    return { z, ground: Math.min(slope.height(LIFT.xUp, z), slope.height(LIFT.xDown, z)), cable: bottom[1] + (top[1] - bottom[1]) * f };
  });
  return { loop, vTop: up / loop.length, bottom, top, pylons };
}

/** The standing skiers' route: off the lift at the top, down the piste, to the chairs at the bottom. */
export function skierRoute(slope: Slope, lift: Lift): Path {
  const h = (x: number, z: number) => slope.height(x, z);
  const xz: [number, number][] = [[LIFT.xUp - 0.05, lift.top[2] + 0.25], ...pisteXZ(slope), [LIFT.xUp - 0.05, lift.bottom[2] + 0.05]];
  return makePath(smoothOnSlope(xz, 24, h, 0.005));
}

/** The piste's centre line alone, (x, z) samples, for tinting the snow and checking clearances. */
export function pisteLine(slope: Slope): V3[] {
  return smoothOnSlope(pisteXZ(slope), 12, (x, z) => slope.height(x, z));
}

/** Distance in plan (x, z) from a point to a polyline. */
export function planDistance(x: number, z: number, line: readonly V3[]): number {
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const a = line[i - 1]!, b = line[i]!;
    const ex = b[0] - a[0], ez = b[2] - a[2];
    const l2 = ex * ex + ez * ez || 1;
    const t = Math.min(1, Math.max(0, ((x - a[0]) * ex + (z - a[2]) * ez) / l2));
    const d = Math.hypot(x - (a[0] + ex * t), z - (a[2] + ez * t));
    if (d < best) best = d;
  }
  return best;
}

/** The chair skier i rides (chairs and skiers share phases: chairs / skiers is a whole number). */
export function riderChair(i: number): number {
  return (i * MOTION.chairs) / MOTION.skiers;
}

/**
 * Where skier i is at time t: riding (seated on its chair, phase < vTop) or standing at a point of
 * the standing route, with its lean into the turn (rad, positive to its right). `periodS` is the
 * time for one round (2 loops).
 */
export function skierAt(t: number, periodS: number, i: number, lift: Lift, route: Path): { riding: boolean; p: V3; dir: V3; phase: number; lean: number } {
  const u = routePhase(t, periodS, i, MOTION.skiers);
  if (u < lift.vTop) {
    const c = lift.loop.at(u);
    return { riding: true, p: c.p, dir: c.dir, phase: u, lean: 0 };
  }
  const f = (u - lift.vTop) / (1 - lift.vTop);
  const r = route.at(f);
  return { riding: false, p: r.p, dir: r.dir, phase: u, lean: leanAt(route, f) };
}

/** The lean into the turn at fraction f of a route (rad, positive to the right; at most 0.45). */
export function leanAt(route: Path, f: number): number {
  const ds = 0.25; // cm either side
  const df = ds / route.length;
  const a = route.at(Math.max(0, f - df)).dir, b = route.at(Math.min(1, f + df)).dir;
  const la = Math.hypot(a[0], a[2]) || 1, lb = Math.hypot(b[0], b[2]) || 1;
  // how far the heading turns to the right (towards (fz, -fx)) over 2 ds
  const turn = Math.asin(Math.max(-1, Math.min(1, (b[0] / lb) * (a[2] / la) - (b[2] / lb) * (a[0] / la))));
  return Math.max(-0.45, Math.min(0.45, (turn / (2 * ds)) * 0.6));
}
