/**
 * The skiers of the lively village (`lively=1`; PLAN-village.md, section 2): one person all the way
 * round, nobody appearing or vanishing. Pure parts only (no WebGL); the drawing is in lively.ts.
 *
 * The round is one path with named stations, and the pose is a smooth function of the place on it:
 *   ride (seated on a chair up the lift) -> standing up (as the chair comes onto the top pad, skis on
 *   the snow) -> slide-off (down the little ramp, turning round) -> slope (linked turns down the
 *   piste, leaning into each, arms out) -> run-out (straightening, slowing, turning to the lift) ->
 *   queue (waiting, a small shuffle forward, looking back for the chair) -> sitting down (the chair
 *   comes round behind, the knees bend, the skier sits) -> ride again.
 * Skier i rides chair i: both are at phase u of the same period, the chair on the lift's loop, the
 * skier on its round, so the chair and the skier arrive together by construction. The seat's place
 * at u = 0 fixes where the skier waits; the seat at the top fixes where the skier stands up.
 *
 * The lift is lower at its stations (LIFT_LIVELY), so the seat comes down to a standing skier's
 * knees there, over level pads cut into the snow (stationPads). The loop closes as before: 4
 * skiers and 4 chairs go round once every two loops, each taking the place of the one two ahead,
 * dressed the same.
 */
import { smoothstep, type V3 } from "./globeLayout";
import { LIFT, LIFT_TOP, MOTION, makePath, pisteXZ, smoothOnSlope, type Lift, type Path, type Slope } from "./mountainLayout";

/** The lively lift: the cable 0.84 over the snow at both stations, the chairs hanging 0.68 below it, so the seat is 0.16 over the pads. */
export const LIFT_LIVELY = { cableAbove: 0.84, topCableAbove: 0.84, hang: 0.68 } as const;

/** The skier's body (cm; 0.71 tall standing, as the village's skiers are). */
export const SKIER = {
  ankle: 0.04, shin: 0.13, thigh: 0.13, torso: 0.22, neck: 0.03, head: 0.055,
  upper: 0.11, fore: 0.1, shoulder: 0.115, hip: 0.045, skiGap: 0.05,
} as const;
/**
 * Where the rider sits in its chair's frame (cm): the hip over the seat just forward of its back; the
 * seat's front edge; and where a standing skier's feet are, ahead of that edge (getting on and off,
 * the seat is behind the calves, never through them).
 */
export const SEAT = { up: 0.04, fwd: 0.01, front: 0.1, feet: 0.21 } as const;

/** Times in the round (s). */
export const ROUND = {
  /** Standing up: the last part of the ride, moving with the chair onto the top pad. */
  standUp: 1.2,
  /** Sitting down: the last part of the wait, as the chair comes round behind. */
  sit: 0.8,
  /** The skier is at its place by the lift this long before its chair (turn, shuffle, sit). */
  wait: 2.6,
  /** It is off its seat this long before the chair reaches the top wheel, so the chair turns away behind it. */
  unload: 0.6,
} as const;

/**
 * The lively lift: the same place, stations and wheels as the village's, the cable 0.84 over the
 * pads at both stations, and between them never lower than the snow ahead of a rider's skis allows
 * (on the steep part near the top it follows the slope, as towers near a terminal bring it in), so
 * a seated skier's skis clear the snow until they reach the top pad.
 */
export function makeLivelyLift(slope: Slope): Lift {
  const xc = (LIFT.xUp + LIFT.xDown) / 2, r = (LIFT.xDown - LIFT.xUp) / 2;
  const zb = slope.zAt(LIFT.sBottom), zt = slope.zAt(LIFT_TOP[slope.profile]);
  const yb = slope.height(xc, zb) + LIFT_LIVELY.cableAbove, yt = slope.height(xc, zt) + LIFT_LIVELY.topCableAbove;
  const n = 48;
  const line = (x: number): V3[] => {
    const pts: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const f = i / n, z = zb + (zt - zb) * f;
      const chord = yb + (yt - yb) * f;
      // the highest snow under a rider's skis (from its hip to its ski tips, uphill)
      let ahead = -Infinity;
      for (let d = 0; d <= 0.46; d += 0.04) ahead = Math.max(ahead, slope.height(x, z - d), slope.height(x + 0.1, z - d), slope.height(x - 0.1, z - d));
      pts.push([x, i === 0 ? yb : i === n ? yt : Math.max(chord, ahead + 0.87), z]);
    }
    // bent gently at its towers: relaxed upward, its ends kept
    for (let pass = 0; pass < 24; pass++) for (let i = 1; i < n; i++) pts[i]![1] = Math.max(pts[i]![1], 0.25 * pts[i - 1]![1] + 0.5 * pts[i]![1] + 0.25 * pts[i + 1]![1]);
    return pts;
  };
  const up = line(LIFT.xUp), back = line(LIFT.xDown).reverse();
  const pts: V3[] = [...up];
  for (let k = 1; k < 12; k++) {
    const a = Math.PI - (k / 12) * Math.PI;
    pts.push([xc + r * Math.cos(a), yt, zt - r * Math.sin(a)]);
  }
  pts.push(...back);
  for (let k = 1; k < 12; k++) {
    const a = (k / 12) * Math.PI;
    pts.push([xc + r * Math.cos(a), yb, zb + r * Math.sin(a)]);
  }
  pts.push([LIFT.xUp, yb, zb]);
  const loop = makePath(pts);
  let upLen = 0;
  for (let i = 1; i < up.length; i++) upLen += Math.hypot(up[i]![0] - up[i - 1]![0], up[i]![1] - up[i - 1]![1], up[i]![2] - up[i - 1]![2]);
  const cableAt = (f: number) => {
    const x = f * n, i = Math.min(n - 1, Math.floor(x));
    return up[i]![1] + (up[i + 1]![1] - up[i]![1]) * (x - i);
  };
  const pylons = [0.36, 0.7].map((f) => {
    const z = zb + (zt - zb) * f;
    return { z, ground: Math.min(slope.height(LIFT.xUp, z), slope.height(LIFT.xDown, z)), cable: cableAt(f) };
  });
  return { loop, vTop: upLen / loop.length, bottom: [xc, yb, zb], top: [xc, yt, zt], pylons };
}

/** The level pads cut for the lift's stations (lively only): the top one dug into the slope behind the top wheel. */
export function stationPads(slope: Slope & { cut(t: { x: number; z: number; w: number; d: number; y?: number; blend?: number }): number }): void {
  const xc = (LIFT.xUp + LIFT.xDown) / 2;
  const zb = slope.zAt(LIFT.sBottom), zt = slope.zAt(LIFT_TOP[slope.profile]);
  // each level with the snow at the station's front: the bottom one under the loading place, the top
  // one dug back into the slope behind the top wheel, where the skiers stand up and turn
  slope.cut({ x: xc - 0.1, z: zb - 0.06, w: 1.15, d: 0.62, y: slope.height(xc, zb) });
  // (no deeper than the station's roof, and blended back into the slope over 0.8 cm, so its wall of
  // snow is a soft bank that the roof mostly hides)
  slope.cut({ x: xc - 0.08, z: zt - 0.3, w: 1.35, d: 0.6, y: slope.height(xc, zt), blend: 0.8 });
}

export interface SkierRound {
  slope: Slope;
  lift: Lift;
  periodS: number;
  /** The chair's speed along its loop, cm/s. */
  chairSpeed: number;
  /** The off-chair path (ski bottoms, on the snow), from where the skier stands up to where it waits. */
  path: Path;
  /** Time off the chair (s) to arc length along the path, and the time of arrival at the wait place. */
  sAt(t: number): number;
  moveS: number;
  offS: number;
  /** Arc length where the piste starts and ends along the path (for the stations' names). */
  pisteFrom: number;
  pisteTo: number;
  /** The fraction of the round where the skier leaves its seat (a little before the top wheel). */
  uOff: number;
}

/**
 * The chair's turn on its hanger while it carries its rider up (rad, toward the village, -x on the
 * up line): the rider is seen side-on from the middle views instead of as a back behind a board.
 * Straight at both stations, so the skier sits into it and stands off it along the line.
 */
export const SWIVEL = { angle: 0.52, from: 1.0, inS: 1.6, outS: 1.6, before: 0.6 } as const;

export function chairSwivel(lift: Lift, periodS: number, u: number): number {
  const uOff = unloadAt(lift, periodS);
  if (u >= uOff) return 0;
  const t = u * periodS, end = uOff * periodS - ROUND.standUp - SWIVEL.before;
  return SWIVEL.angle * smoothstep(SWIVEL.from, SWIVEL.from + SWIVEL.inS, t) * (1 - smoothstep(end - SWIVEL.outS, end, t));
}

/** Which way the chair (and its rider) faces: along the cable, turned on its hanger by its swivel. */
export function chairFacing(lift: Lift, periodS: number, u: number): V3 {
  return turn(chairHeading(lift, u), [0, 1, 0], chairSwivel(lift, periodS, u));
}

/** Where on the round the skier leaves its seat (a fraction, a little before the top of the up line). */
export function unloadAt(lift: Lift, periodS: number): number {
  return lift.vTop - ROUND.unload / periodS;
}

/** Where the rider's hip is for a chair at grip g, heading h (horizontal unit), with its pitch about the side axis. */
export function seatHip(g: V3, h: V3, pitch = 0, dip = 0): V3 {
  const down = -LIFT_LIVELY.hang + SEAT.up;
  // the chair swings about its grip: the seat's offset turned by the pitch in the (heading, up) plane
  const c = Math.cos(pitch), s = Math.sin(pitch);
  const f = SEAT.fwd * c - down * s, u = SEAT.fwd * s + down * c;
  return [g[0] + h[0] * f, g[1] + u + dip, g[2] + h[2] * f];
}

/** The heading of the chair at fraction u of the lift's loop (horizontal unit; on the lines, along them). */
export function chairHeading(lift: Lift, u: number): V3 {
  const d = lift.loop.at(u).dir;
  const l = Math.hypot(d[0], d[2]) || 1;
  return [d[0] / l, 0, d[2] / l];
}

export function makeSkierRound(slope: Slope, lift: Lift, loopS: number): SkierRound {
  const periodS = loopS / MOTION.roundsPerLoop;
  const chairSpeed = lift.loop.length / periodS;
  const h = (x: number, z: number) => slope.height(x, z);
  // where the skier stands up: the feet under the knees of the rider as the chair reaches the top
  const uOff = unloadAt(lift, periodS);
  const gTop = lift.loop.at(uOff).p, hTop = chairHeading(lift, uOff);
  const hipTop = seatHip(gTop, hTop);
  const up: [number, number] = [hipTop[0] + hTop[0] * SEAT.feet, hipTop[2] + hTop[2] * SEAT.feet];
  // where it waits: the feet under the knees of the rider sitting in its chair at the loading point
  const g0 = lift.loop.at(0).p, h0 = chairHeading(lift, 0);
  const hip0 = seatHip(g0, h0);
  const wait: [number, number] = [hip0[0] + h0[0] * SEAT.feet, hip0[2] + h0[2] * SEAT.feet];
  const piste = pisteXZ(slope);
  // the slide-off: on along the line a little, round to the left on the top pad, and down onto the piste
  const top: [number, number][] = [
    up,
    [up[0], up[1] - 0.15],
    [up[0] - 0.08, up[1] - 0.27],
    [up[0] - 0.24, up[1] - 0.3],
    [up[0] - 0.38, up[1] - 0.16],
    [up[0] - 0.45, up[1] + 0.05],
  ];
  // the run-out: the piste's end sweeps right toward the lift, straightens and turns uphill into the wait place
  const runOut: [number, number][] = [
    [wait[0] - 0.33, wait[1] + 0.32],
    [wait[0] - 0.08, wait[1] + 0.34],
    [wait[0], wait[1] + 0.17],
    wait,
  ];
  const xz = [...top, ...piste.slice(0, -1), ...runOut];
  // the piste's line has tight hairpins at its apexes: the skier's own line is that, finely sampled
  // and relaxed a few times (its ends kept), so it carves round them in linked turns
  const raw = smoothOnSlope(xz, 30, h, 0);
  let flat = raw.map((q) => [q[0], q[2]] as [number, number]);
  for (let pass = 0; pass < 140; pass++) {
    flat = flat.map((q, i) => {
      if (i < 3 || i > flat.length - 4) return q;
      const a = flat[i - 1]!, b = flat[i + 1]!;
      return [0.25 * a[0] + 0.5 * q[0] + 0.25 * b[0], 0.25 * a[1] + 0.5 * q[1] + 0.25 * b[1]];
    });
  }
  const pts: V3[] = flat.map(([x, z]) => [x, h(x, z), z]);
  const path = makePath(pts);
  // the piste's share of the path (for the stations)
  const nearest = (q: [number, number]) => {
    let best = 0, d = Infinity;
    for (let i = 0; i < pts.length; i++) {
      const e = Math.hypot(pts[i]![0] - q[0], pts[i]![2] - q[1]);
      if (e < d) { d = e; best = i; }
    }
    let s = 0;
    for (let i = 1; i <= best; i++) s += Math.hypot(pts[i]![0] - pts[i - 1]![0], pts[i]![1] - pts[i - 1]![1], pts[i]![2] - pts[i - 1]![2]);
    return s;
  };
  const pisteFrom = nearest(piste[0]!), pisteTo = nearest(piste[piste.length - 1]!);
  const offS = (1 - uOff) * periodS;
  const moveS = offS - ROUND.wait;
  // the pace along the path: leaving the chair at its speed, faster on the piste, slowing on the
  // run-out, and to a stop at the wait place with an even braking; its scale is found so the skier
  // arrives exactly ROUND.wait before its chair
  const L = path.length;
  const brake = 0.22;
  const pace = (s: number, k: number) => {
    const onPiste = smoothstep(pisteFrom - 0.3, pisteFrom + 0.4, s) * (1 - smoothstep(pisteTo - 0.6, pisteTo + 0.2, s));
    const runOutV = 0.5 * k;
    // off the seat it pushes on, a little faster than the chair, round the turn on the pad and away
    const v = chairSpeed * (1 + 0.6 * smoothstep(0, 0.25, s)) + (k - chairSpeed * 1.6) * smoothstep(0.3, pisteFrom + 0.2, s);
    let w = onPiste > 0 ? v + (k - v) * onPiste : v;
    // slower through the piste's tightest turns
    w /= 1 + 0.5 * Math.abs(curvature(path, s)) * onPiste;
    if (s > pisteTo - 0.6) w = w + (runOutV - w) * smoothstep(pisteTo - 0.6, pisteTo + 0.2, s);
    // an even braking to a stop over the last `brake` cm: v = vb * sqrt(left / brake)
    const left = L - s;
    if (left < brake) w = Math.max(1e-3, w * Math.sqrt(Math.max(0, left) / brake));
    return w;
  };
  const N = 2000;
  const table = (k: number) => {
    const ts = new Float64Array(N + 1);
    for (let i = 1; i <= N; i++) {
      const s0 = ((i - 1) * L) / N, s1 = (i * L) / N;
      const left0 = L - s0, left1 = L - s1;
      if (left0 <= brake) {
        // exact time over the braking part: dt = ds / (vb sqrt(left / brake))
        const vb = pace(L - brake - 1e-9, k);
        ts[i] = ts[i - 1]! + (2 * Math.sqrt(brake) * (Math.sqrt(left0) - Math.sqrt(Math.max(0, left1)))) / vb;
      } else ts[i] = ts[i - 1]! + (s1 - s0) / pace((s0 + s1) / 2, k);
    }
    return ts;
  };
  let lo = chairSpeed, hi = 20;
  for (let it = 0; it < 60; it++) {
    const mid = (lo + hi) / 2;
    const ts = table(mid);
    if (ts[N]! > moveS) lo = mid;
    else hi = mid;
  }
  const ts = table(hi);
  const scale = moveS / ts[N]!;
  const sAt = (t: number): number => {
    if (t <= 0) return t * chairSpeed;
    if (t >= moveS) return L;
    const tt = t / scale;
    let a = 0, b = N;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (ts[m]! <= tt) a = m;
      else b = m;
    }
    const f = (tt - ts[a]!) / (ts[b]! - ts[a]! || 1);
    return ((a + f) * L) / N;
  };
  return { slope, lift, periodS, chairSpeed, path, sAt, moveS, offS, pisteFrom, pisteTo, uOff };
}

/** Chair motion: the dip as the skier sits, and the swing as the skier stands off it at the top. */
export function chairMotion(lift: Lift, periodS: number, u: number): { dip: number; pitch: number } {
  const since = u * periodS;
  const dip = -0.035 * (1 - Math.exp(-since / 0.12)) * Math.exp(-since / 0.9);
  const uOff = unloadAt(lift, periodS);
  const off = (u - uOff) * periodS;
  // relieved of its rider it swings back (away from the skier sliding off ahead of it), and settles
  const pitch = off > 0 ? -0.2 * Math.sin(2 * Math.PI * 1.05 * off) * Math.exp(-off / 1.3) : 0;
  // a little lean back as the skier sits into it
  const sit = -0.06 * smoothstep(0, 0.4, since) * (1 - smoothstep(uOff * periodS - 0.8, uOff * periodS, since));
  return { dip, pitch: pitch + (u < uOff ? sit : 0) };
}

/** The joints of a skier (world cm), and how its body is turned. */
export interface SkierPose {
  hip: V3;
  /** Up the body (from the hip to the neck), and the way it faces (horizontal unit). */
  torsoUp: V3;
  face: V3;
  /** The head's look: turned from `face` about the vertical (rad). */
  look: number;
  hips: [V3, V3];
  knees: [V3, V3];
  ankles: [V3, V3];
  shoulders: [V3, V3];
  elbows: [V3, V3];
  hands: [V3, V3];
  /** Each ski: along it (unit) and its up (unit). */
  skiDir: [V3, V3];
  skiUp: [V3, V3];
  /** Which station (for the checks). */
  station: "ride" | "stand-up" | "slide-off" | "slope" | "run-out" | "queue" | "sit-down";
  /** On the chair? (its seat carries the hip). */
  seated: number;
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));
const mix = (a: V3, b: V3, t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const UP: V3 = [0, 1, 0];
/** Rotation of v about the unit axis k by angle a. */
function turn(v: V3, k: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a);
  return add(add(scale(v, c), scale(cross(k, v), s)), scale(k, dot(k, v) * (1 - c)));
}

/** Two-bone reach: the middle joint between a and b, bending toward `hint`. */
export function reach2(a: V3, b: V3, l1: number, l2: number, hint: V3): V3 {
  const d0 = sub(b, a);
  const dist = Math.min(Math.max(Math.hypot(d0[0], d0[1], d0[2]), Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4);
  const u = unit(d0);
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const hh = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const v = unit(sub(hint, scale(u, dot(hint, u))));
  return add(add(a, scale(u, x)), scale(v, hh));
}

/** A standing pose on skis at feet point F (ski bottoms), facing f, the body crouched c (0 upright .. 1), leaning `lean` into a turn (rad, + to its right), arms out `arms` (0 down .. 1 out). */
function standing(F: V3, f: V3, c: number, lean: number, arms: number, look: number, shuffle: [number, number] = [0, 0], ground?: (x: number, z: number) => number): SkierPose {
  const S = SKIER;
  const r = unit(cross(f, UP));
  // the body above the feet turns about the heading through the feet by the lean
  const R = (v: V3) => turn(v, f, lean);
  const hipH = 0.3 - 0.06 * c;
  const hip = add(F, R(add(scale(UP, hipH), scale(f, -0.035 * c))));
  const bend = 0.08 + 0.26 * c;
  const torsoUp = R(unit(add(scale(UP, Math.cos(bend)), scale(f, Math.sin(bend)))));
  const neck = add(hip, scale(torsoUp, S.torso));
  // each ski on the snow under it (on a traverse the uphill one is higher)
  const ankles: [V3, V3] = [0, 1].map((j) => {
    const a = add(add(F, scale(r, (j ? -1 : 1) * S.skiGap)), scale(f, shuffle[j]!));
    return [a[0], (ground ? ground(a[0], a[2]) : a[1]) + S.ankle, a[2]] as V3;
  }) as [V3, V3];
  const hips: [V3, V3] = [0, 1].map((j) => add(hip, scale(R(r), (j ? -1 : 1) * S.hip))) as [V3, V3];
  const knees = [0, 1].map((j) => reach2(hips[j]!, ankles[j]!, S.thigh, S.shin, add(scale(f, 1), scale(UP, 0.2)))) as [V3, V3];
  const shoulders: [V3, V3] = [0, 1].map((j) => add(add(neck, scale(torsoUp, -0.035)), scale(R(r), (j ? -1 : 1) * S.shoulder))) as [V3, V3];
  const hands = [0, 1].map((j) => {
    const side = (j ? -1 : 1) * (0.035 + 0.12 * arms);
    return add(add(add(shoulders[j]!, scale(R(r), side)), scale(f, 0.05 + 0.08 * arms)), scale(UP, -0.19 + 0.09 * arms));
  }) as [V3, V3];
  const elbows = [0, 1].map((j) => reach2(shoulders[j]!, hands[j]!, S.upper, S.fore, add(add(scale(UP, -1), scale(R(r), (j ? -1 : 1) * 0.6)), scale(f, -0.4)))) as [V3, V3];
  const skiUp = R(scale(UP, 1));
  const edged: V3 = unit(mix(UP, skiUp, 0.5));
  return { hip, torsoUp, face: f, look, hips, knees, ankles, shoulders, elbows, hands, skiDir: [f, f], skiUp: [edged, edged], station: "slope", seated: 0 };
}

/**
 * Seated on its chair (grip g, facing h, pitch and dip): leaning back a little, thighs along the
 * facing, shins hanging and swinging, its left arm along the chair's rail and its right hand on its
 * thigh; `cross` (0..1) crosses its skis' tips.
 */
function seated(g: V3, h: V3, pitch: number, dip: number, swing: number, look: number, tipUp = 0, cross01 = 0): SkierPose {
  const S = SKIER;
  const r = unit(cross(h, UP));
  const hip = seatHip(g, h, pitch, dip);
  const back = 0.22 - pitch;
  const torsoUp = unit(add(scale(UP, Math.cos(back)), scale(h, -Math.sin(back))));
  const neck = add(hip, scale(torsoUp, S.torso));
  const hips: [V3, V3] = [0, 1].map((j) => add(hip, scale(r, (j ? -1 : 1) * S.hip))) as [V3, V3];
  const thighDir = unit(add(scale(h, Math.cos(pitch)), scale(UP, Math.sin(pitch))));
  const knees: [V3, V3] = [0, 1].map((j) => add(add(hips[j]!, scale(thighDir, S.thigh)), scale(r, (j ? 1 : -1) * 0.012 * cross01))) as [V3, V3];
  const sw = (j: number) => swing * (j ? 0.85 : 1);
  const shin = (j: number) => turn(scale(UP, -S.shin), r, sw(j));
  const ankles: [V3, V3] = [0, 1].map((j) => add(add(knees[j]!, shin(j)), scale(r, (j ? 1 : -1) * 0.025 * cross01))) as [V3, V3];
  const shoulders: [V3, V3] = [0, 1].map((j) => add(add(neck, scale(torsoUp, -0.035)), scale(r, (j ? -1 : 1) * S.shoulder))) as [V3, V3];
  // the right hand on its thigh; the left forearm along the rail (the rail's front end, just above the seat's side)
  const railHand = add(add(add(hip, scale(r, -0.17)), scale(h, 0.07)), scale(UP, 0.075));
  const hands: [V3, V3] = [add(add(mix(hips[0], knees[0], 0.7), scale(UP, 0.05)), scale(r, 0.02)), railHand];
  const elbows = [0, 1].map((j) => reach2(shoulders[j]!, hands[j]!, S.upper, S.fore, add(add(scale(r, (j ? -1 : 1) * 1), scale(h, -0.7)), scale(UP, -0.3)))) as [V3, V3];
  // the skis hang from the boots, tips a little up, more over a steep slope (lifted clear of it); crossing, the tips turn in
  const skiDir = [0, 1].map((j) => unit(turn(turn(h, r, -Math.max(sw(j) * 0.8 + 0.15, tipUp)), UP, (j ? -1 : 1) * 0.3 * cross01))) as [V3, V3];
  const skiUp = [0, 1].map((j) => unit(cross(r, skiDir[j]!))).map((v) => (v[1] < 0 ? scale(v, -1) : v)) as [V3, V3];
  return { hip, torsoUp, face: h, look, hips, knees, ankles, shoulders, elbows, hands, skiDir, skiUp, station: "ride", seated: 1 };
}

function blend(a: SkierPose, b: SkierPose, t: number): SkierPose {
  const m2 = (p: [V3, V3], q: [V3, V3]): [V3, V3] => [mix(p[0], q[0], t), mix(p[1], q[1], t)];
  return {
    hip: mix(a.hip, b.hip, t),
    torsoUp: unit(mix(a.torsoUp, b.torsoUp, t)),
    face: unit(mix(a.face, b.face, t)),
    look: a.look + (b.look - a.look) * t,
    hips: m2(a.hips, b.hips),
    knees: m2(a.knees, b.knees),
    ankles: m2(a.ankles, b.ankles),
    shoulders: m2(a.shoulders, b.shoulders),
    elbows: m2(a.elbows, b.elbows),
    hands: m2(a.hands, b.hands),
    skiDir: [unit(mix(a.skiDir[0], b.skiDir[0], t)), unit(mix(a.skiDir[1], b.skiDir[1], t))],
    skiUp: [unit(mix(a.skiUp[0], b.skiUp[0], t)), unit(mix(a.skiUp[1], b.skiUp[1], t))],
    station: t < 0.5 ? a.station : b.station,
    seated: a.seated + (b.seated - a.seated) * t,
  };
}

/** Re-solve knees and elbows after a blend, so the limbs keep their lengths. */
function settle(p: SkierPose): SkierPose {
  const S = SKIER;
  // each knee and elbow bends the way the blended pose already bends it (so nothing flips), its
  // bones kept at their lengths
  const bend = (a: V3, mid: V3, b: V3, fallback: V3): V3 => {
    const h = sub(mid, scale(add(a, b), 0.5));
    return Math.hypot(h[0], h[1], h[2]) > 1e-4 ? h : fallback;
  };
  const knees = [0, 1].map((j) => reach2(p.hips[j]!, p.ankles[j]!, S.thigh, S.shin, bend(p.hips[j]!, p.knees[j]!, p.ankles[j]!, p.face))) as [V3, V3];
  const elbows = [0, 1].map((j) => reach2(p.shoulders[j]!, p.hands[j]!, S.upper, S.fore, bend(p.shoulders[j]!, p.elbows[j]!, p.hands[j]!, scale(UP, -1)))) as [V3, V3];
  return { ...p, knees, elbows };
}

/** The way the skier faces at arc length s: chords of the path either side, averaged, so it turns smoothly (never in steps). */
function headingOn(path: Path, s: number): V3 {
  let x = 0, z = 0;
  const at = (q: number) => path.at(Math.min(path.length, Math.max(0, q)) / path.length).p;
  for (const d of [0.06, 0.1, 0.14, 0.18]) {
    const a = at(s - d), b = at(s + d);
    const w = 1 / d;
    x += (b[0] - a[0]) * w;
    z += (b[2] - a[2]) * w;
  }
  return unit([x, 0, z]);
}

/** The path's curvature at arc length s (1/cm, + turning right), from its smoothed heading either side. */
function curvature(path: Path, s: number): number {
  const ds = 0.15;
  const a = headingOn(path, s - ds), b = headingOn(path, s + ds);
  return Math.atan2(b[0] * a[2] - b[2] * a[0], a[0] * b[0] + a[2] * b[2]) / (2 * ds);
}

/**
 * The lean into the turn at arc length s (rad, + to the right): from the curvature averaged over a
 * body's length either side (so it never flips in a frame) and the speed, easing to at most 0.42.
 */
function leanOn(path: Path, s: number, v: number): number {
  let sum = 0, wsum = 0;
  for (let i = -4; i <= 4; i++) {
    const w = Math.exp(-((i / 4) ** 2) * 2.5);
    sum += w * curvature(path, s + i * 0.08);
    wsum += w;
  }
  const want = (sum / wsum) * v * v * 1.6;
  return 0.42 * Math.tanh(want / 0.42);
}

/**
 * On its skis at time t after leaving the seat (before that, t < 0: where its feet are while it
 * stands up, moving on with the chair): the place on the path, the heading, the lean and the crouch.
 */
function moving(R: SkierRound, t: number): SkierPose {
  const { path } = R;
  const gnd = (x: number, z: number) => R.slope.height(x, z);
  const s = R.sAt(t);
  const h0 = headingOn(path, 0);
  const F: V3 = s < 0 ? add(path.points[0]!, scale(h0, s)) : path.at(s / path.length).p;
  const dir = s < 0 ? h0 : headingOn(path, s);
  const dt = 0.05;
  const v = (R.sAt(Math.min(R.moveS, t + dt)) - R.sAt(Math.min(R.moveS, t - dt))) / (2 * dt);
  const onPiste = smoothstep(R.pisteFrom - 0.2, R.pisteFrom + 0.4, s) * (1 - smoothstep(R.pisteTo - 0.5, R.pisteTo, s));
  const runOut = smoothstep(R.pisteTo - 0.5, R.pisteTo + 0.3, s);
  const lean = leanOn(path, Math.max(0, s), v) * (0.35 + 0.65 * onPiste);
  const c = 0.35 + 0.65 * onPiste - 0.25 * runOut;
  const arms = 0.3 + 0.7 * onPiste - 0.2 * runOut;
  const p = standing([F[0], gnd(F[0], F[2]), F[2]], dir, Math.max(0.1, c), lean, Math.max(0.1, arms), 0, [0, 0], gnd);
  p.station = s < R.pisteFrom ? "slide-off" : s < R.pisteTo ? "slope" : "run-out";
  return p;
}

/**
 * Seated in its chair at fraction u of the round (u < its unload point): on the way up its skis
 * swing, it looks about once, crosses its skis once, and lifts its tips over the steep part.
 */
function riding(R: SkierRound, u: number): SkierPose {
  const { lift, periodS: P, uOff } = R;
  const t = u * P;
  // the skis swing under the seat on the way up (not while sitting down or standing up), forward of
  // hanging straight only: behind it the shins would meet the seat's edge
  const swing = 0.11 * (1 - Math.cos(2 * Math.PI * 0.55 * t)) * smoothstep(0.3, 1.8, t) * (1 - smoothstep(uOff * P - 2.8, uOff * P - 1.4, t));
  // it looks round once, and crosses its skis once
  const look = 0.9 * smoothstep(4.5, 5.6, t) * (1 - smoothstep(6.8, 7.9, t));
  const crossed = smoothstep(8.2, 9.0, t) * (1 - smoothstep(10.0, 10.8, t));
  const m = chairMotion(lift, P, u);
  const g = lift.loop.at(u).p, h = chairFacing(lift, P, u);
  // over a steep slope the rider lifts its ski tips clear of the snow ahead
  const hip0 = seatHip(g, h, m.pitch, m.dip);
  const ax = hip0[0] + h[0] * 0.14, az = hip0[2] + h[2] * 0.14;
  const rise = (R.slope.height(ax + h[0] * 0.3, az + h[2] * 0.3) - R.slope.height(ax, az)) / 0.3;
  const tipUp = Math.atan(Math.max(0, rise)) * 0.9 * (1 - smoothstep(uOff * P - ROUND.standUp, uOff * P - ROUND.standUp * 0.4, t));
  return seated(g, h, m.pitch, m.dip, swing, look, tipUp, crossed);
}

/** Skier at fraction u of its round (0 when it sits in its chair at the bottom). Its chair is at the same u. */
export function skierAt(R: SkierRound, u: number): SkierPose {
  const { periodS, path } = R;
  const P = periodS;
  const uOff = R.uOff;
  const ground = (q: V3) => R.slope.height(q[0], q[2]) + SKIER.ankle;
  const gnd = (x: number, z: number) => R.slope.height(x, z);
  if (u < uOff) {
    const t = u * P;
    let p = riding(R, u);
    // standing up as the chair comes onto the top pad, the skis sliding on it
    const left = uOff * P - t;
    if (left < ROUND.standUp) {
      const k = smoothstep(0, 1, 1 - left / ROUND.standUp);
      // the pose it rises into is the slide-off's own, already moving with the chair
      const st = moving(R, -left);
      p = blend(p, st, k);
      // the skis never go into the snow
      p.ankles = [0, 1].map((j) => [p.ankles[j]![0], Math.max(p.ankles[j]![1], ground(p.ankles[j]!)), p.ankles[j]![2]] as V3) as [V3, V3];
      p = settle(p);
      p.station = "stand-up";
    }
    return p;
  }
  // off the chair
  const t = (u - uOff) * P;
  if (t < R.moveS) return moving(R, t);
  // at the lift: settle, shuffle forward a little, look back for the chair, and sit as it comes
  const w = t - R.moveS;
  const end = path.points[path.points.length - 1]!;
  const dir0 = path.at(0.9999).dir;
  const f: V3 = unit([dir0[0], 0, dir0[2]]);
  const left = R.offS - t;
  // two small shuffles of the skis (each ski slides forward and back)
  const sh = (j: number) => 0.025 * Math.sin(Math.PI * smoothstep(0.5 + j * 0.45, 0.95 + j * 0.45, w));
  const look = -0.75 * smoothstep(0.9, 1.4, w) * (1 - smoothstep(ROUND.wait - 0.9, ROUND.wait - 0.5, w));
  let p = standing(end, f, 0.1 * (1 - smoothstep(0, 0.6, w)), 0, 0.1, look, [sh(0), sh(1)], gnd);
  p.station = "queue";
  if (left < ROUND.sit) {
    const k = smoothstep(0, 1, 1 - left / ROUND.sit);
    // the seat it sits into: its chair at u = 0, coming round behind it now
    const sat = riding(R, 0);
    const feet = smoothstep(0.55, 1, k);
    const b = blend(p, sat, k);
    // the feet stay on the snow until the very end, when the weight is on the seat
    b.ankles = [mix(p.ankles[0], sat.ankles[0], feet), mix(p.ankles[1], sat.ankles[1], feet)];
    b.skiDir = [unit(mix(p.skiDir[0], sat.skiDir[0], feet)), unit(mix(p.skiDir[1], sat.skiDir[1], feet))];
    b.skiUp = [unit(mix(p.skiUp[0], sat.skiUp[0], feet)), unit(mix(p.skiUp[1], sat.skiUp[1], feet))];
    p = k < 1 ? settle(b) : sat;
    p.station = "sit-down";
    p.seated = k;
  }
  return p;
}

/** A pose at time t of the round for skier i (phase offset i / count). */
export function skierPhase(t: number, periodS: number, i: number, count: number): number {
  const raw = t / periodS + i / count;
  return raw - Math.floor(raw);
}
