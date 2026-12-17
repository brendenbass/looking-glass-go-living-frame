/**
 * The mountainside village, livelier (`scene=globe&framing=mountain&lively=1`; the owner, 17 Dec:
 * "maybe the snow falling could be farther out of the screen a bit to give some more parallax of
 * snow gently falling at different depths. Maybe it could be funny if some hikers / mountain
 * climbers were scaling the sides of the books right at the screen edge"; PLAN-depth.md, "The
 * village, more lively and fun"). Pure parts only (no WebGL); the drawing is `lively.ts`. With
 * `lively=0` (the default) nothing here is used and the village is exactly as before.
 *
 * Three layers added to the village, which itself is unchanged:
 * - **Snow in front:** 8 large soft flakes from +1.2 to +4.4 cm in front of the glass, nearer the
 *   middle the farther out, each fading in and out well inside the window from every view; the
 *   village's own 16 flakes stay where they were, from the glass to the back wall.
 * - **Climbers on the books,** right at the glass (z -0.3): on the red book three on one fixed
 *   rope, climbing it hand over hand with their feet on the cover; the last one slips, dangles and
 *   twirls on the rope, and catches on again. On the green book two; the upper one stops, turns
 *   round to wave at the viewer, and the one below bumps into his boots. Each team slides back down
 *   its rope at the end of its climb to where it started, so every loop is the same climb.
 * - **A hot-air balloon,** fat and striped, 1.6 cm across, drifting once round a flat oval over
 *   the village, from 2.5 cm behind the glass to 3.2 in front, its passenger waving as it comes
 *   near; at night its burner fires now and then and lights the envelope from inside.
 *
 * Everything is a function of the loop's phase, so the loop closes exactly. Units are the page's:
 * cm, the glass at z = 0 (minus is behind it), the board at y = 0, the box 7.45 cm wide.
 */
import { WINDOW, smoothstep, viewAt, type V3, type ViewState } from "./globeLayout";
import { EYE, VIEWS, viewEye } from "./nativityLayout";

export const HALF_W = WINDOW.width / 2;
const TAU = Math.PI * 2;
/** The timings below are written for a 16 s loop and scale with the loop. */
export const UNITS = 16;
const clamp01 = (x: number) => Math.min(1, Math.max(0, x));
const fract = (x: number) => x - Math.floor(x);

// ---------------------------------------------------------------------------------------------
// The take: the village arrives and leaves as before; the lively parts come after it and go first
// ---------------------------------------------------------------------------------------------

/**
 * The lively parts' own share of the take, s: they come in during the last `arriveS` of the
 * arriving and go during the first `leaveS` of the leaving. A lively take is filmed with the
 * arriving and leaving this much longer (10.5 and 9.5 s for the village's 8 and 7), so the
 * village's own arriving and leaving are exactly as before, only shifted.
 */
export const LIVELY_TAKE = { arriveS: 2.5, leaveS: 2.5 } as const;

export interface LivelyView {
  /** The village's own state (its loop clock runs from the start of the staying loop, as before). */
  view: ViewState;
  /** How far the lively parts are in: 0 none, 1 all (each part in its turn: `livelyStage`). */
  inK: number;
}

/** The view at scene time t with the lively parts: arriving [0, A), staying [A, A + T), leaving [A + T, A + T + L). */
export function livelyViewAt(t: number, A: number, T: number, L: number): LivelyView {
  if (A <= 0 && L <= 0) return { view: viewAt(t, 0, T, 0), inK: 1 };
  const dA = Math.min(LIVELY_TAKE.arriveS, A), dL = Math.min(LIVELY_TAKE.leaveS, L);
  const vA = A - dA, vL = L - dL;
  let base: ViewState;
  let inK: number;
  if (t < A) {
    base = t < vA ? viewAt(t, vA, T, vL) : { loopT: 0, grow: 1, snowIn: 1, shown: true, part: "arriving" };
    inK = dA > 0 ? clamp01((t - vA) / dA) : 1;
    base = { ...base, part: "arriving" };
  } else if (t < A + T) {
    base = { loopT: 0, grow: 1, snowIn: 1, shown: true, part: "staying" };
    inK = 1;
  } else {
    const v = t - A - T;
    base = v < dL ? { loopT: 0, grow: 1, snowIn: 1, shown: true, part: "leaving" } : viewAt(vA + T + (v - dL), vA, T, vL);
    inK = dL > 0 ? 1 - clamp01(v / dL) : 0;
    if (base.part !== "gone") base = { ...base, part: "leaving" };
  }
  return { view: { ...base, loopT: t - A, shown: base.shown || inK > 0 }, inK };
}

/**
 * Each part's own 0..1 as the lively parts come in (`inK` rising) and, the same numbers falling,
 * go: the red book's rope and climbers first, then the green's, the balloon last (it comes down
 * from above the window, behind the glass); leaving, the balloon rises away first.
 */
export const STAGES = {
  redRope: [0, 0.16],
  red: [0.06, 0.4],
  greenRope: [0.14, 0.3],
  green: [0.2, 0.5],
  balloon: [0.34, 1],
} as const;
export type Stage = keyof typeof STAGES;
export function livelyStage(stage: Stage, inK: number): number {
  const [a, b] = STAGES[stage];
  if (inK >= 1) return 1;
  if (inK <= 0) return 0;
  return smoothstep(a, b, inK);
}

// ---------------------------------------------------------------------------------------------
// Bounds: what stays inside the window from every view
// ---------------------------------------------------------------------------------------------

/** The outermost views' eyes, cm to the side (view 0 at the left). */
export const OUTER_EYE = Math.abs(viewEye(0));

/** Where point p appears on the glass from an eye `c` cm to the side (the views differ only sideways). */
export function onGlass(p: V3, c: number): [number, number] {
  const k = EYE.distance / (EYE.distance - p[2]);
  return [c + (p[0] - c) * k, EYE.y + (p[1] - EYE.y) * k];
}

/** Whether a disc of radius r round p (facing the eye, as a sprite does) is inside the window from every view. */
export function discInside(p: V3, r: number): boolean {
  const k = EYE.distance / (EYE.distance - p[2]);
  const R = r * k;
  for (const c of [viewEye(0), viewEye(VIEWS.count - 1)]) {
    const [X, Y] = onGlass(p, c);
    if (Math.abs(X) + R > HALF_W || Y - R < 0 || Y + R > WINDOW.height) return false;
  }
  return true;
}

/** The half-width allowed at depth z (in front) for a point to stay inside the window from every view, cm. */
export function frontHalfWidth(z: number): number {
  const k = EYE.distance / (EYE.distance - z);
  return (HALF_W - OUTER_EYE * (k - 1)) / k;
}

// ---------------------------------------------------------------------------------------------
// Snow in front of the glass
// ---------------------------------------------------------------------------------------------

export interface FrontFlake {
  /** Where it falls (the middle of its sway), cm. */
  x: number;
  z: number;
  /** Radius of its soft disc (the sprite's half-size), cm. */
  r: number;
  /** Its fall runs from yTop to yBot once a loop (both outside what is seen); it shows only between yLo and yHi. */
  yTop: number;
  yBot: number;
  yHi: number;
  yLo: number;
  /** Over how many cm it fades in below yHi, and out above yLo. */
  fadeTop: number;
  fadeBottom: number;
  /** Where in its fall it is at the loop's start, 0..1. */
  y0: number;
  /** Sideways sway: amplitude (cm), whole cycles a loop, phase (rad); half of it in depth. */
  amp: number;
  cycles: number;
  phase: number;
  /** How opaque at most, and how bright (of the snow's colour). */
  alpha: number;
  bright: number;
  /** Whole falls a loop (1 unless given). */
  falls?: number;
}

/**
 * The flakes in front (PLAN-village.md, section 1): 5, at +1.1 to +2.5, 60 % of the first pass's
 * size and half as opaque, falling only through the empty sky above the village (they fade out
 * above 7 cm, over the church's spire and the lift's top), so at most 4 are in view at once.
 */
const FRONT: [number, number, number, number][] = [
  // z, x, amp, cycles
  [1.1, -1.95, 0.14, 1],
  [1.45, 1.7, 0.13, 2],
  [1.8, -0.55, 0.12, 1],
  [2.15, 1.0, 0.11, 2],
  [2.5, -1.35, 0.1, 1],
];
/** Fall speed of the front flakes, cm/s: a little faster to the eye than those behind. */
export const FRONT_SPEED = { min: 0.8, max: 0.95 } as const;
/** The front flakes show only above this height (cm): the empty sky over the village. */
export const FRONT_LOWEST = 7.0;

export function frontFlakes(loopS: number): FrontFlake[] {
  return FRONT.map(([z, x, amp, cycles], i) => {
    const r = 0.6 * (0.15 + 0.016 * z);
    const k = EYE.distance / (EYE.distance - z);
    const yHi = WINDOW.height - 0.123 * z - r * k - 0.25;
    const yLo = FRONT_LOWEST;
    const speed = FRONT_SPEED.min + ((FRONT_SPEED.max - FRONT_SPEED.min) * ((i * 3) % 5)) / 4;
    const span = speed * loopS;
    const yTop = yHi + (span - (yHi - yLo)) / 2;
    return { x, z, r, yTop, yBot: yTop - span, yHi, yLo, fadeTop: 0.9, fadeBottom: 0.9, y0: fract(i * 0.4 + 0.1), amp, cycles, phase: i * 2.3, alpha: 0.45, bright: 1 };
  });
}

/**
 * The snow behind (PLAN-village.md, section 1): three layers, at the glass, about 3 cm back and about
 * 6 cm back, each finer and dimmer than the one before; each flake falls from above the window to
 * the snow or roof under it (`land`), fading in at the top and out where it lands.
 */
export const BACK_LAYERS = [
  { n: 7, z: [-0.45, -0.12], r: 0.06, bright: 0.9, alpha: 0.85, speed: [0.62, 0.8] },
  { n: 9, z: [-3.4, -2.6], r: 0.048, bright: 0.66, alpha: 0.8, speed: [0.5, 0.66] },
  { n: 10, z: [-6.4, -5.6], r: 0.042, bright: 0.46, alpha: 0.75, speed: [0.4, 0.55] },
] as const;

export function backFlakes(loopS: number, land: (x: number, z: number) => number): FrontFlake[] {
  const rand = seeded(0x5e1f77);
  const out: FrontFlake[] = [];
  for (const L of BACK_LAYERS) {
    for (let i = 0; i < L.n; i++) {
      const x = (((i + 0.5) / L.n) * 2 - 1) * (HALF_W - 0.35) + (rand() - 0.5) * 0.4;
      const z = L.z[0] + (L.z[1] - L.z[0]) * rand();
      const yLo = land(x, z) + 0.04;
      const yHi = WINDOW.height + 0.3;
      const speed = L.speed[0] + (L.speed[1] - L.speed[0]) * rand();
      // whole falls a loop, at about this speed, from a little above the window to the snow
      // (never fewer cm a fall than from above the window to the snow, so every fall ends on it, unseen)
      const need = yHi + 0.9 - yLo;
      const falls = Math.max(1, Math.floor((speed * loopS) / need));
      const span = Math.max(need, (speed * loopS) / falls);
      const yBot = yLo - 0.02, yTop = yBot + span;
      out.push({ x, z, r: L.r, yTop, yBot, yHi, yLo, fadeTop: 0.8, fadeBottom: 0.22, y0: rand(), amp: 0.12 + 0.12 * rand(), cycles: falls * (1 + Math.floor(rand() * 2)), phase: rand() * TAU, alpha: L.alpha, bright: L.bright, falls });
    }
  }
  return out;
}

/** Small seeded random numbers (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** How many whole falls a flake makes in a loop (the front ones one, the back ones as their speed asks). */
export function fallsOf(f: FrontFlake): number {
  return f.falls ?? 1;
}

/** Where a flake is at loop phase ph, and how much of it shows. Mirrors the shader in lively.ts. */
export function frontFlakeAt(f: FrontFlake, ph: number): { x: number; y: number; z: number; alpha: number } {
  const fall = fract(f.y0 + fallsOf(f) * ph);
  const y = f.yTop - fall * (f.yTop - f.yBot);
  const a = TAU * f.cycles * ph + f.phase;
  const alpha = (1 - smoothstep(f.yHi - f.fadeTop, f.yHi, y)) * smoothstep(f.yLo, f.yLo + f.fadeBottom, y);
  return { x: f.x + f.amp * Math.sin(a), y, z: f.z + 0.5 * f.amp * Math.cos(a), alpha };
}

// ---------------------------------------------------------------------------------------------
// The hot-air balloon
// ---------------------------------------------------------------------------------------------

/**
 * The balloon, cm. The envelope's profile is (height above its mouth, radius); its widest is 1.6
 * across. Its path: once round a flat oval a loop, from z -2.5 (behind the glass, at the loop's
 * start) round by the right to +3.2 (in front) and back by the left, slower at the front.
 */
export const BALLOON = {
  profile: [[0, 0.17], [0.12, 0.22], [0.35, 0.36], [0.65, 0.58], [0.95, 0.74], [1.22, 0.8], [1.48, 0.77], [1.7, 0.64], [1.86, 0.43], [1.96, 0.18], [2.0, 0]] as [number, number][],
  gores: 12,
  colors: ["#e8392f", "#ffcf2e"] as const,
  skirt: "#2f6fd8",
  basket: { w: 0.34, h: 0.27, below: 0.42 },
  path: { xr: 1.05, zc: 0.35, zr: 2.85, y: 9.2, bob: 0.1, slowFront: 0.32 },
  /**
   * The burner by night (PLAN-village.md, section 4): two bursts a loop (start, in loop units of
   * 16): up in about a second, a living flame while it burns, down over two and a half; between,
   * the pilot flame's faint warm rest, never dark.
   */
  burns: [[1.0, 1.4], [9.0, 1.4]] as [number, number][],
  burnUp: 1.0,
  burnDown: 2.6,
  pilot: 0.16,
  /** How far above its place it starts coming down (arriving) and ends rising (leaving), cm. */
  rise: 5.6,
} as const;

export interface BalloonState {
  /** The envelope's mouth (the burner's place), world cm. */
  mouth: V3;
  /** Turn about the vertical (rad; 0 its passenger faces the viewer) and its gentle sway (rad). */
  yaw: number;
  roll: number;
  pitch: number;
  /** The burner, 0 out .. 1 full (the pilot flame not included), and the pilot's rest. */
  burn: number;
  rest: number;
  /** The passenger's wave, 0 still .. 1 waving; the arm's angle (rad). */
  wave: number;
  arm: number;
}

/** The oval's angle at loop phase ph (0 at the back, pi at the front), slower near the front. */
export function balloonAngle(ph: number): number {
  const a = TAU * ph;
  return a + BALLOON.path.slowFront * Math.sin(a);
}

export function balloonAt(ph: number, k = 1): BalloonState {
  const P = BALLOON.path;
  const th = balloonAngle(ph);
  const u = ph * UNITS;
  // arriving it comes down from above the window, slowing as it comes; leaving it rises away
  const dy = BALLOON.rise * (1 - k) ** 2;
  const mouth: V3 = [P.xr * Math.sin(th), P.y + P.bob * Math.sin(2 * TAU * ph) + dy, P.zc - P.zr * Math.cos(th)];
  let burn = 0;
  for (const [s, hold] of BALLOON.burns) {
    const d = fract((u - s) / UNITS) * UNITS;
    const up = BALLOON.burnUp, down = BALLOON.burnDown;
    if (d < up + hold + down) burn = Math.max(burn, smoothstep(0, up, d) * (1 - smoothstep(up + hold, up + hold + down, d)));
  }
  // an uneven flame: three flickers of whole numbers of cycles a loop, deeper while it burns
  const fl = 0.5 * Math.sin(TAU * 23 * ph) + 0.3 * Math.sin(TAU * 37 * ph + 1.3) + 0.2 * Math.sin(TAU * 61 * ph + 2.1);
  burn = Math.max(0, burn * (1 + 0.22 * fl));
  const rest = BALLOON.pilot * (1 + 0.12 * fl);
  // the passenger waves while the balloon is nearest (the front half of its round)
  const front = 0.5 - 0.5 * Math.cos(th);
  const wave = smoothstep(0.55, 0.85, front);
  return {
    mouth,
    yaw: 0.28 * Math.sin(TAU * ph) + 0.08 * Math.sin(2 * TAU * ph),
    roll: 0.045 * Math.sin(3 * TAU * ph + 0.7),
    pitch: 0.035 * Math.sin(2 * TAU * ph + 1.9),
    burn,
    rest,
    wave,
    arm: wave * 0.55 * Math.sin(TAU * 9 * ph),
  };
}

// ---------------------------------------------------------------------------------------------
// The climbers
// ---------------------------------------------------------------------------------------------

export interface ClimberSpec { jacket: string; pack: string; helmet: string }

export interface TeamSpec {
  id: "red" | "green";
  /** -1 the red book (the left wall), +1 the green book (the right). */
  side: -1 | 1;
  /** The rope's place along the cover (behind the glass), cm. */
  z: number;
  /** The lowest climber's hip at rest, and the spacing between hips, cm. */
  start: number;
  spacing: number;
  /** The rope's anchor (a bolt in the cover) and its free end, cm. */
  anchor: number;
  ropeEnd: number;
  rope: string;
  /** Loop time (units of 16) at which the team is at rest at the foot of its climb. */
  offset: number;
  /** From the top (the leader) down. */
  climbers: ClimberSpec[];
}

/**
 * The climbers' bodies (cm, about 0.85 tall: a big head in a helmet, a toy's proportions) and
 * how they climb: each pull, one hand reaches up the rope while the feet walk the cover, then the
 * body is pulled up `step`.
 */
export const BODY_BASE = { thigh: 0.19, shin: 0.19, torso: 0.24, upper: 0.17, fore: 0.16, head: 0.1, neck: 0.035, hipOut: 0.3, ropeOut: 0.14, lean: 0.2, shoulder: 0.112, hip: 0.05, footOut: 0.11 } as const;
/** The climbers are this much larger than they were first made (the orchestrator, 17 Dec: 20 %); every length of their bodies and moves scales with it. */
export const CLIMBER_K = 1.2;
export const BODY = Object.fromEntries(Object.entries(BODY_BASE).map(([k, v]) => [k, k === "lean" ? v : v * CLIMBER_K])) as { readonly [K in keyof typeof BODY_BASE]: number };
const K = CLIMBER_K;
export const GAIT = { pull: 0.85, reach: 0.42, step: 0.12 * K, handHi: 0.48 * K, footHi: -0.02 * K } as const;

/** Each team's script, in loop units from its rest: climbing, its event, the slide back, the rest. */
export const SCRIPT = { climbEnd: 13.2, slideEnd: 15.4, end: UNITS } as const;
/** The red book's slip (the last climber) and the middle one's look down; the green book's wave and the bump below it. */
export const EVENTS = {
  slip: [9.0, 11.8] as [number, number],
  lookDown: [9.3, 11.3] as [number, number],
  wave: [8.1, 10.6] as [number, number],
  bump: [9.0, 10.9] as [number, number],
} as const;

export const TEAMS: TeamSpec[] = [
  {
    id: "red",
    side: -1,
    z: -0.36,
    start: 3.35,
    spacing: 1.34,
    anchor: 9.4,
    ropeEnd: 1.45,
    rope: "#ff8a00",
    offset: 12.6,
    climbers: [
      { jacket: "#ffd21f", pack: "#2a55c8", helmet: "#f4f4f4" },
      { jacket: "#2fb6ff", pack: "#e8402a", helmet: "#ffd21f" },
      { jacket: "#7be01f", pack: "#7a3fd0", helmet: "#ff4a2a" },
    ],
  },
  {
    id: "green",
    side: 1,
    z: -0.36,
    start: 2.4,
    spacing: 1.2,
    anchor: 7.3,
    ropeEnd: 0.9,
    rope: "#21d0ff",
    offset: 10.4,
    climbers: [
      { jacket: "#ff3b30", pack: "#ffd21f", helmet: "#f4f4f4" },
      { jacket: "#ffa31a", pack: "#2a55c8", helmet: "#ff3b30" },
    ],
  },
];

/** A climber's pause in climbing (units from its team's rest), if any. */
function pausesOf(team: TeamSpec, i: number): [number, number][] {
  if (team.id === "red" && i === team.climbers.length - 1) return [EVENTS.slip];
  if (team.id === "red" && i === 1) return [EVENTS.lookDown];
  if (team.id === "green" && i === 0) return [EVENTS.wave];
  if (team.id === "green" && i === 1) return [EVENTS.bump];
  return [];
}

/** Climbing time up to tau (units), less the pauses. */
function climbed(tau: number, pauses: [number, number][]): number {
  const end = Math.min(tau, SCRIPT.climbEnd);
  let c = end;
  for (const [a, b] of pauses) c -= Math.max(0, Math.min(end, b) - a);
  return Math.max(0, c);
}

const ease = (s: number) => s * s * (3 - 2 * s);
/** The pull: the body rises with a little overshoot at the end (its weight comes on the arms). */
function pullRise(s: number): number {
  return ease(s) + 0.07 * Math.sin(Math.PI * s) * s;
}

/** The gait after `c` units of climbing: the hip's rise over its rest, and where each hand and foot holds (rise over the rest hip), moving or not. */
export function gaitAt(c: number): { hip: number; sag: number; hands: { y: number; move: number }[]; feet: { y: number; move: number }[] } {
  const n = c / GAIT.pull;
  const m = Math.floor(n), f = n - m;
  const R = GAIT.reach, D = GAIT.step;
  const reaching = f < R;
  const hip = D * (m + (reaching ? 0 : pullRise((f - R) / (1 - R))));
  // while one hand lets go to reach, the body sags a little on the other
  const sag = reaching ? -0.016 * Math.sin((Math.PI * f) / R) : 0;
  const holdAt = (j: number, hi: number, parity: number) => {
    // limb j moves in the pulls m with m % 2 === (j + parity) % 2, during the reach
    const mine = ((m % 2) + 2) % 2 === (j + parity) % 2;
    if (mine && reaching) {
      const s = ease(f / R);
      return { y: D * (m - 2) + hi + 2 * D * s, move: Math.sin(Math.PI * s) };
    }
    const p = mine ? m : m - 1;
    return { y: D * p + hi, move: 0 };
  };
  return {
    hip,
    sag,
    hands: [holdAt(0, GAIT.handHi, 0), holdAt(1, GAIT.handHi, 0)],
    feet: [holdAt(0, GAIT.footHi, 1), holdAt(1, GAIT.footHi, 1)],
  };
}

export interface ClimberPose {
  /** Local frame on the cover: o out from it, y up, w along it toward the glass (+z). */
  hip: V3;
  /** Which way the body faces, rad about the vertical: 0 the cover, +pi/2 the glass (the viewer). */
  yaw: number;
  /** How far the torso leans back from the cover, rad. */
  lean: number;
  hands: V3[];
  feet: V3[];
  /** The head's look: up (+) or down (-), rad. */
  look: number;
  /** How far each hand holds the rope (1 on it: the rope runs through it; 0 off it). */
  grip: [number, number];
}

/** The team's own time (units from its rest) at loop phase ph. */
export function teamTime(team: TeamSpec, ph: number): number {
  return fract((ph * UNITS - team.offset) / UNITS) * UNITS;
}

/** The hip's rest height of climber i (0 the leader). */
export function restHip(team: TeamSpec, i: number): number {
  return team.start + (team.climbers.length - 1 - i) * team.spacing;
}

/** The climbing pose after c units of climbing, at a rest hip h0 (local frame, w 0 the rope). */
function climbPose(h0: number, c: number): ClimberPose {
  const g = gaitAt(c);
  const H = h0 + g.hip + g.sag;
  const B = BODY;
  const hands = g.hands.map((h, j): V3 => [B.ropeOut + 0.07 * K * h.move, h0 + h.y, (j ? -1 : 1) * 0.012 * K]);
  const feet = g.feet.map((h, j): V3 => [BODY.footOut + 0.09 * K * h.move, h0 + h.y, (j ? -1 : 1) * 0.055 * K]);
  return { hip: [B.hipOut, H, 0], yaw: 0, lean: B.lean, hands, feet, look: 0.25, grip: [1, 1] };
}

function mixPose(a: ClimberPose, b: ClimberPose, t: number): ClimberPose {
  const m = (p: V3, q: V3): V3 => [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t, p[2] + (q[2] - p[2]) * t];
  return {
    hip: m(a.hip, b.hip),
    yaw: a.yaw + (b.yaw - a.yaw) * t,
    lean: a.lean + (b.lean - a.lean) * t,
    hands: a.hands.map((h, j) => m(h, b.hands[j]!)),
    feet: a.feet.map((h, j) => m(h, b.feet[j]!)),
    look: a.look + (b.look - a.look) * t,
    grip: [a.grip[0] + (b.grip[0] - a.grip[0]) * t, a.grip[1] + (b.grip[1] - a.grip[1]) * t],
  };
}

/** Climber i of a team at loop phase ph: its pose in the local frame of its cover. */
export function climberAt(team: TeamSpec, i: number, ph: number): ClimberPose {
  const tau = teamTime(team, ph);
  const h0 = restHip(team, i);
  const pauses = pausesOf(team, i);
  const c = climbed(tau, pauses);
  const rest = climbPose(h0, 0);
  if (tau >= SCRIPT.climbEnd) {
    // the slide back down the rope, then the rest
    const top = shift(climbPose(h0, climbed(SCRIPT.climbEnd, pauses)), -slipDrop(team, i, SCRIPT.climbEnd));
    const s = clamp01((tau - SCRIPT.climbEnd) / (SCRIPT.slideEnd - SCRIPT.climbEnd));
    const drop = top.hip[1] - rest.hip[1];
    // a slow start, the rope running through the hands, and a soft stop (at most 0.05 cm a frame)
    const e = ease(s);
    const hipY = top.hip[1] - drop * e;
    const sliding: ClimberPose = {
      hip: [BODY.hipOut - 0.05 * K, hipY, 0],
      yaw: 0,
      lean: BODY.lean + 0.15,
      hands: [[BODY.ropeOut, hipY + 0.46 * K, 0.012 * K], [BODY.ropeOut, hipY + 0.36 * K, -0.012 * K]],
      feet: [[BODY.footOut + 0.02 * K, hipY - 0.2 * K, 0.055 * K], [BODY.footOut + 0.05 * K, hipY - 0.24 * K, -0.055 * K]],
      look: -0.35,
      grip: [1, 1],
    };
    const into = clamp01((tau - SCRIPT.climbEnd) / 0.6);
    let p = mixPose(top, sliding, ease(into));
    // landing: into the rest pose over the last part
    const land = clamp01((tau - SCRIPT.slideEnd + 0.15) / (SCRIPT.end - SCRIPT.slideEnd + 0.15));
    if (land > 0) p = mixPose(p, rest, ease(land));
    return p;
  }
  let p = climbPose(h0, c);
  const drop = slipDrop(team, i, tau);
  if (drop !== 0) p = shift(p, -drop);
  if (team.id === "red" && i === team.climbers.length - 1) p = slipPose(p, tau);
  if (team.id === "red" && i === 1) {
    p = lookPose(p, tau, EVENTS.lookDown, -0.7);
    // the tug as the rope below catches the one who slipped
    const x = tau - EVENTS.slip[0] - SLIP.fallS;
    if (x > 0 && x < 1.5) p = shift(p, -0.035 * K * Math.sin(Math.PI * Math.min(1, x / 0.3)) * Math.exp(-x / 0.4));
  }
  if (team.id === "green" && i === 0) p = wavePose(p, tau);
  if (team.id === "green" && i === 1) p = bumpPose(p, tau);
  return p;
}

function shift(p: ClimberPose, dy: number): ClimberPose {
  const s = (q: V3): V3 => [q[0], q[1] + dy, q[2]];
  return { ...p, hip: s(p.hip), hands: p.hands.map(s), feet: p.feet.map(s) };
}

/** How far the slipping climber has dropped below where it would be (cm), at team time tau. */
export function slipDrop(team: TeamSpec, i: number, tau: number): number {
  if (team.id !== "red" || i !== team.climbers.length - 1) return 0;
  const [a] = EVENTS.slip;
  if (tau < a) return 0;
  return slipFall(tau - a);
}

/** The slip's drop d units after the hands let go: a short fall, then the rope takes the weight, stretches and springs back, settling 0.42 lower. */
export function slipFall(d: number): number {
  const F = SLIP.fallS, D0 = SLIP.fall;
  if (d <= F) return D0 * (d / F) ** 2;
  // a damped spring from the end of the fall, its speed carried on: x = d - F
  const x = d - F, v0 = (2 * D0) / F, w = 2 * Math.PI * SLIP.springHz, tau = SLIP.damp;
  const A = D0 - SLIP.settle, B = (v0 + A / tau) / w;
  return SLIP.settle + Math.exp(-x / tau) * (A * Math.cos(w * x) + B * Math.sin(w * x));
}
export const SLIP = { fall: 0.2 * CLIMBER_K, fallS: 0.36, settle: 0.42 * CLIMBER_K, springHz: 1.5, damp: 0.32 } as const;

/** The slip: hands slide up the rope, the feet come off the cover, it dangles and twirls, kicks, and catches on again. */
function slipPose(p: ClimberPose, tau: number): ClimberPose {
  const [a, b] = EVENTS.slip;
  if (tau < a || tau >= b) return p;
  const d = tau - a, len = b - a;
  const off = smoothstep(0, 0.95, d) * (1 - smoothstep(len - 1.1, len - 0.05, d));
  const H = p.hip[1];
  // hanging from both hands, straight above; swinging in and out from the cover from the moment the
  // rope catches, slower and smaller each time; twirling round the rope
  const caught = Math.max(0, d - SLIP.fallS);
  const swing = 0.08 * K * Math.sin(TAU * 0.85 * caught) * Math.exp(-0.45 * caught) * smoothstep(0, 0.15, caught);
  const twirl = 1.6 * Math.sin(TAU * 0.42 * (d - 0.2)) * smoothstep(0.2, 0.6, d) * Math.exp(-0.5 * d);
  const kick = Math.sin(TAU * 2.2 * d);
  const hang: ClimberPose = {
    hip: [0.26 * K + swing, H, 0],
    yaw: twirl,
    lean: -0.05,
    hands: [[BODY.ropeOut, H + 0.56 * K, 0.01 * K], [BODY.ropeOut, H + 0.47 * K, -0.01 * K]],
    feet: [[(0.2 + 0.05 * kick) * K + swing, H - 0.3 * K, 0.06 * K], [(0.22 - 0.05 * kick) * K + swing, H + (-0.28 + 0.06 * kick) * K, -0.06 * K]],
    look: -0.5,
    grip: [1, 1],
  };
  return mixPose(p, hang, off);
}

function lookPose(p: ClimberPose, tau: number, [a, b]: [number, number], look: number): ClimberPose {
  const k = smoothstep(a, a + 0.3, tau) * (1 - smoothstep(b - 0.3, b, tau));
  return { ...p, look: p.look + (look - p.look) * k };
}

/** The wave: the upper green climber turns round to face the viewer, one hand on the rope, and waves with the other. */
function wavePose(p: ClimberPose, tau: number): ClimberPose {
  const [a, b] = EVENTS.wave;
  if (tau < a || tau >= b) return p;
  const d = tau - a, len = b - a;
  const k = smoothstep(0, 0.45, d) * (1 - smoothstep(len - 0.45, len, d));
  const H = p.hip[1];
  const waving = smoothstep(0.4, 0.6, d) * (1 - smoothstep(len - 0.6, len - 0.4, d));
  const arm = 0.6 * Math.sin(TAU * 1.5 * (d - 0.5)) * waving;
  // the waving hand, high and out to the side toward the viewer, swinging
  const handUp: V3 = [(0.32 + 0.16 * Math.sin(arm)) * K, H + (0.62 - 0.05 * Math.abs(Math.sin(arm))) * K, 0.2 * K];
  const turned: ClimberPose = {
    hip: [0.27 * K, H, -0.04 * K],
    yaw: 1.25,
    lean: 0.12,
    hands: [[BODY.ropeOut, H + 0.43 * K, 0], handUp],
    feet: [[BODY.footOut, H - 0.16 * K, -0.08 * K], [0.16 * K, H - 0.3 * K, 0.07 * K]],
    look: 0.1,
    grip: [1, 0],
  };
  return mixPose(p, turned, k);
}

/** Below the waver: it climbs into his boots, jolts back from the cover a little, looks up, and waits. */
function bumpPose(p: ClimberPose, tau: number): ClimberPose {
  const [a, b] = EVENTS.bump;
  if (tau < a || tau >= b) return p;
  const d = tau - a;
  const jolt = 0.07 * K * Math.sin(Math.PI * clamp01(d / 0.35));
  const k = smoothstep(a, a + 0.2, tau) * (1 - smoothstep(b - 0.3, b, tau));
  return { ...p, hip: [p.hip[0] + jolt, p.hip[1], p.hip[2]], look: p.look + (0.75 - p.look) * k };
}

/** Local (o, y, w) on a team's cover to world. */
export function coverToWorld(team: TeamSpec, q: V3): V3 {
  return [team.side * (HALF_W - q[0]), q[1], team.z + q[2]];
}
