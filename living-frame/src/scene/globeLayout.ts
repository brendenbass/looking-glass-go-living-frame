/**
 * The snow globe scene's pure parts (no WebGL): its page settings, the village's layout for each
 * framing, the snow's exact repeat, and the light baked into the village's vertex colours. The
 * scene itself is `snowGlobe.ts`; the plan is `PLAN-snow-globe.md`.
 *
 * Owner's rule (4 Dec): the bookshelf box (board, red book left, green book right, wooden back)
 * stays exactly as it is in every view. The village stands inside it; the scene never changes the
 * shelf, and with the scene switched out (`globeIn=0`) the page draws the empty shelf, dot for dot.
 *
 * Units are the page's: cm, the glass at z = 0, the board at y = 0, the box 7.45 cm wide.
 */
/** The Go's window, cm (config.ts's GO_WINDOW; repeated here because config.ts imports this file). */
export const WINDOW = { width: (1440 / 491) * 2.54, height: (2560 / 491) * 2.54 } as const;

// ---------------------------------------------------------------------------------------------
// Page settings (offline mode only): scene=globe&framing=ball|shelf&time=day|night
// ---------------------------------------------------------------------------------------------

export const GLOBE_PARAMS = ["scene", "framing", "time", "globeLoopS", "flakes", "globeIn", "slope", "skiers", "globeArriveS", "globeLeaveS", "lively"] as const;
export const FRAMINGS = ["ball", "shelf", "mountain"] as const;
/** The mountain's depth profiles (mountainLayout.ts): the whole depth, or steeper and nearer the glass. */
export const SLOPES = ["deep", "near"] as const;
export type SlopeProfile = (typeof SLOPES)[number];
export const TIMES = ["day", "night"] as const;
export type Framing = (typeof FRAMINGS)[number];
export type TimeOfDay = (typeof TIMES)[number];

/** The snow's loop, s: it repeats exactly after this long (12 to 16, in tenths). The mountain's skiers and lift default to 16. */
export const GLOBE_LOOP_RANGE = { min: 12, max: 16, default: 14, mountain: 16 } as const;
/** Flakes: the default per framing, and the most the address may ask for. */
export const FLAKES = { ball: 22, shelf: 34, mountain: 16, max: 80 } as const;
/** The arriving and leaving parts of a view (globeArriveS, globeLeaveS), s: 0 for none. */
export const VIEW_PART_RANGE = { min: 0, max: 30 } as const;

export interface GlobeConfig {
  framing: Framing;
  time: TimeOfDay;
  /** The snow's loop, s. */
  loopS: number;
  /** How many flakes (0: none). */
  flakes: number;
  /** false: the scene is switched out completely (the page draws the empty shelf). */
  shown: boolean;
  /** The mountain's depth profile (mountain framing only). */
  slope: SlopeProfile;
  /** The mountain's skiers and lift (mountain framing only; false leaves them out). */
  skiers: boolean;
  /**
   * The view as one take (PLAN-show-structure.md): `arriveS` of arriving from the empty shelf, one
   * loop of staying, `leaveS` of leaving back to it. Both 0 (the default): the scene simply stays.
   */
  arriveS: number;
  leaveS: number;
  /**
   * The mountain's lively parts (livelyLayout.ts, `lively=1`): snow in front of the glass, climbers
   * on the books, a hot-air balloon. Off by default: the village exactly as before.
   */
  lively: boolean;
}

/**
 * The globe's settings from the address (`get` reads one parameter). Null without `scene=globe`;
 * then any other globe setting is refused with a warning. Bad values are refused, never clamped.
 */
export function parseGlobeParams(get: (key: string) => string | null): { globe: GlobeConfig | null; warnings: string[] } {
  const warnings: string[] = [];
  const scene = get("scene");
  if (scene !== "globe") {
    if (scene !== null) warnings.push(`ignored scene=${scene} (use scene=globe or scene=nativity)`);
    for (const key of GLOBE_PARAMS) {
      const raw = get(key);
      if (key !== "scene" && raw !== null) warnings.push(`ignored ${key}=${raw} (needs scene=globe)`);
    }
    return { globe: null, warnings };
  }
  const globe: GlobeConfig = { framing: "ball", time: "night", loopS: -1, flakes: -1, shown: true, slope: "deep", skiers: true, arriveS: 0, leaveS: 0, lively: false };
  const framing = get("framing");
  if (framing !== null) {
    if ((FRAMINGS as readonly string[]).includes(framing)) globe.framing = framing as Framing;
    else warnings.push(`ignored framing=${framing} (use ${FRAMINGS.join(" or ")})`);
  }
  const time = get("time");
  if (time !== null) {
    if ((TIMES as readonly string[]).includes(time)) globe.time = time as TimeOfDay;
    else warnings.push(`ignored time=${time} (use ${TIMES.join(" or ")})`);
  }
  const loop = get("globeLoopS");
  if (loop !== null) {
    const v = Number(loop);
    const tenths = Math.round(v * 10);
    if (loop.trim() !== "" && Number.isFinite(v) && Math.abs(v * 10 - tenths) < 1e-9 && v >= GLOBE_LOOP_RANGE.min && v <= GLOBE_LOOP_RANGE.max) globe.loopS = tenths / 10;
    else warnings.push(`ignored globeLoopS=${loop} (use ${GLOBE_LOOP_RANGE.min} to ${GLOBE_LOOP_RANGE.max} s in tenths)`);
  }
  const flakes = get("flakes");
  if (flakes !== null) {
    if (/^\s*\d+\s*$/.test(flakes) && Number(flakes) <= FLAKES.max) globe.flakes = Number(flakes);
    else warnings.push(`ignored flakes=${flakes} (use a whole number from 0 to ${FLAKES.max})`);
  }
  const shown = get("globeIn");
  if (shown !== null) {
    if (shown === "0" || shown === "1") globe.shown = shown === "1";
    else warnings.push(`ignored globeIn=${shown} (use 0 or 1)`);
  }
  const slope = get("slope");
  if (slope !== null) {
    if (globe.framing !== "mountain") warnings.push(`ignored slope=${slope} (needs framing=mountain)`);
    else if ((SLOPES as readonly string[]).includes(slope)) globe.slope = slope as SlopeProfile;
    else warnings.push(`ignored slope=${slope} (use ${SLOPES.join(" or ")})`);
  }
  const skiers = get("skiers");
  if (skiers !== null) {
    if (globe.framing !== "mountain") warnings.push(`ignored skiers=${skiers} (needs framing=mountain)`);
    else if (skiers === "0" || skiers === "1") globe.skiers = skiers === "1";
    else warnings.push(`ignored skiers=${skiers} (use 0 or 1)`);
  }
  const lively = get("lively");
  if (lively !== null) {
    if (globe.framing !== "mountain") warnings.push(`ignored lively=${lively} (needs framing=mountain)`);
    else if (lively === "0" || lively === "1") globe.lively = lively === "1";
    else warnings.push(`ignored lively=${lively} (use 0 or 1)`);
  }
  for (const [key, field] of [["globeArriveS", "arriveS"], ["globeLeaveS", "leaveS"]] as const) {
    const raw = get(key);
    if (raw === null) continue;
    if (globe.framing !== "mountain") {
      warnings.push(`ignored ${key}=${raw} (needs framing=mountain)`);
      continue;
    }
    const v = Number(raw);
    if (raw.trim() !== "" && Number.isFinite(v) && Math.abs(v * 10 - Math.round(v * 10)) < 1e-9 && v >= VIEW_PART_RANGE.min && v <= VIEW_PART_RANGE.max) globe[field] = Math.round(v * 10) / 10;
    else warnings.push(`ignored ${key}=${raw} (use ${VIEW_PART_RANGE.min} to ${VIEW_PART_RANGE.max} s in tenths)`);
  }
  if (globe.flakes < 0) globe.flakes = FLAKES[globe.framing];
  if (globe.loopS < 0) globe.loopS = globe.framing === "mountain" ? GLOBE_LOOP_RANGE.mountain : GLOBE_LOOP_RANGE.default;
  return { globe, warnings };
}

/** Frames in one loop of the snow at `fps` (whole: the loop is in tenths of a second and fps divides 10 or is a multiple of it). */
export function loopFrames(loopS: number, fps: number): number {
  return Math.round(loopS * fps);
}

// ---------------------------------------------------------------------------------------------
// The view as one take: arriving, one loop of staying, leaving (PLAN-show-structure.md)
// ---------------------------------------------------------------------------------------------

/**
 * When each thing comes in, as `grow` goes 0 to 1 during the arrival (and back, 1 to 0, during the
 * leaving, so the leaving is the arrival in reverse): the drift builds first, then the houses and
 * trees rise on their steps from the lowest (r = 0) to the highest (r = 1), the lift last, the
 * lights on last of all. The shaders and the moving parts use the same numbers.
 */
export const GROW = {
  snow: [0, 0.4],
  /** An item of order r rises over [start(r), start(r) + span]. */
  itemStart: 0.3,
  itemSpread: 0.45,
  itemSpan: 0.15,
  lights: [0.88, 1],
  smoke: [0.75, 0.95],
} as const;

/** How far an item of order r (0 the lowest, 1 the lift) has risen at `grow`, 0..1. */
export function itemRise(r: number, grow: number): number {
  const a = GROW.itemStart + GROW.itemSpread * r;
  return smoothstep(a, a + GROW.itemSpan, grow);
}

export interface ViewState {
  /** Time on the loop's clock, s (0 at the start of the staying loop). */
  loopT: number;
  /** 0 nothing, 1 everything in (see GROW). */
  grow: number;
  /** The falling snow, 0 none, 1 all (each flake fades in or out at its own point). */
  snowIn: number;
  /** Anything to draw at all (false: the empty shelf exactly). */
  shown: boolean;
  part: "arriving" | "staying" | "leaving" | "gone";
}

/**
 * The view at scene time t: arriving over [0, A), staying over [A, A + T), leaving over
 * [A + T, A + T + L), then gone. The first and last moments of the take are the empty shelf, still,
 * and the staying part is full presence, so its loop joins the arriving's end and the leaving's start.
 * With A = L = 0 the scene stays for ever (the earlier stills and takes).
 */
export function viewAt(t: number, arriveS: number, loopS: number, leaveS: number): ViewState {
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  if (arriveS <= 0 && leaveS <= 0) return { loopT: t, grow: 1, snowIn: 1, shown: true, part: "staying" };
  const A = arriveS;
  if (t < A) {
    const u = t / A;
    const grow = clamp((u - 0.05) / 0.87);
    const snowIn = clamp((u - 0.02) / 0.5);
    return { loopT: t - A, grow, snowIn, shown: grow > 0 || snowIn > 0, part: "arriving" };
  }
  if (t < A + loopS || leaveS <= 0) return { loopT: t - A, grow: 1, snowIn: 1, shown: true, part: "staying" };
  const v = (t - A - loopS) / leaveS;
  if (v >= 1) return { loopT: t - A, grow: 0, snowIn: 0, shown: false, part: "gone" };
  const grow = 1 - clamp((v - 0.05) / 0.8);
  const snowIn = 1 - clamp((v - 0.35) / 0.5);
  return { loopT: t - A, grow, snowIn, shown: grow > 0 || snowIn > 0, part: "leaving" };
}

// ---------------------------------------------------------------------------------------------
// Small maths
// ---------------------------------------------------------------------------------------------

export type V3 = [number, number, number];

/** Small seeded random numbers (mulberry32): the same snow and village every run. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

function norm(v: V3): V3 {
  const l = Math.hypot(v[0], v[1], v[2]) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
}

// ---------------------------------------------------------------------------------------------
// The village: data for both framings
// ---------------------------------------------------------------------------------------------

/** A gabled house; its gable (and door) faces the glass (+z). Sizes in cm; colours sRGB hex. */
export interface HouseSpec { x: number; z: number; w: number; d: number; h: number; roof: number; wall: string; trim: string; windows: number; chimney: boolean }
export interface ChurchSpec { x: number; z: number; w: number; d: number; h: number; roof: number; wall: string; towerW: number; towerH: number; spire: number }
export interface TreeSpec { x: number; z: number; h: number; r: number; star: boolean }
export interface LampSpec { x: number; z: number; h: number }
export interface FenceSpec { x0: number; x1: number; z: number; h: number }
/** A string of coloured lights hung between two lamps' tops, sagging `sag` cm in the middle. */
export interface StringSpec { from: number; to: number; sag: number; bulbs: number }
/** Soft snow: a rounded slab (a superellipse of half-sizes a, b and power p) with drifts. */
export interface GroundSpec { cx: number; cz: number; a: number; b: number; p: number; depth: number; drifts: { x: number; z: number; r: number; h: number }[] }

export interface VillageSpec {
  /** World position of the village's own origin (its ground's base). */
  origin: V3;
  ground: GroundSpec;
  houses: HouseSpec[];
  church: ChurchSpec;
  trees: TreeSpec[];
  lamps: LampSpec[];
  fences: FenceSpec[];
  strings: StringSpec[];
}

/** The glass ball and its wooden base (ball framing only), world cm. */
export const BALL = {
  /** Centre of the sphere. */
  centre: [0, 3.13, -2.4] as V3,
  radius: 2.8,
  /** The base: a turned wooden frustum standing on the board. */
  baseBottomR: 2.32,
  baseTopR: 2.08,
  baseH: 1.0,
  /** The snow inside sits on the base's top, just above it. */
  groundY: 1.12,
} as const;

const HALF_W = WINDOW.width / 2;

/** The village filling the shelf between the two books, standing on the board. */
const SHELF_VILLAGE: VillageSpec = {
  origin: [0, 0, 0],
  ground: {
    cx: 0, cz: -3.45, a: HALF_W - 0.12, b: 3.3, p: 5, depth: 0.24,
    drifts: [
      { x: -3.2, z: -2.6, r: 0.7, h: 0.22 }, { x: 3.25, z: -4.4, r: 0.8, h: 0.25 }, { x: -1.2, z: -1.0, r: 0.45, h: 0.1 },
      { x: 1.2, z: -1.6, r: 0.5, h: 0.12 }, { x: -0.8, z: -5.9, r: 0.8, h: 0.18 }, { x: 0.9, z: -0.55, r: 0.6, h: 0.08 },
      { x: -2.6, z: -0.6, r: 0.5, h: 0.12 }, { x: 2.7, z: -1.0, r: 0.45, h: 0.1 },
    ],
  },
  houses: [
    { x: -2.2, z: -1.75, w: 1.9, d: 1.5, h: 1.45, roof: 1.05, wall: "#b4554c", trim: "#6b2f2b", windows: 2, chimney: true },
    { x: 2.15, z: -2.2, w: 1.75, d: 1.45, h: 1.3, roof: 0.95, wall: "#d8b36c", trim: "#7a5a2a", windows: 2, chimney: false },
    { x: -2.35, z: -4.95, w: 1.6, d: 1.4, h: 1.2, roof: 0.85, wall: "#7f9db8", trim: "#3f5468", windows: 1, chimney: true },
    { x: 2.4, z: -5.15, w: 1.5, d: 1.3, h: 1.15, roof: 0.8, wall: "#9cb27c", trim: "#4f6238", windows: 1, chimney: false },
  ],
  church: { x: 0.2, z: -4.75, w: 1.9, d: 2.3, h: 2.0, roof: 1.15, wall: "#e9e2d2", towerW: 0.95, towerH: 4.0, spire: 2.3 },
  trees: [
    { x: -0.85, z: -2.75, h: 2.3, r: 0.72, star: true },
    { x: -3.0, z: -3.45, h: 2.1, r: 0.6, star: false },
    { x: 3.05, z: -3.75, h: 2.5, r: 0.65, star: false },
    { x: -1.25, z: -5.95, h: 1.7, r: 0.5, star: false },
    { x: 1.75, z: -6.2, h: 2.0, r: 0.55, star: false },
    { x: -3.05, z: -6.1, h: 1.5, r: 0.45, star: false },
    { x: 3.0, z: -0.85, h: 1.15, r: 0.38, star: false },
  ],
  lamps: [
    { x: -0.95, z: -0.75, h: 1.9 },
    { x: 1.05, z: -1.05, h: 1.9 },
    { x: -1.45, z: -3.95, h: 1.8 },
  ],
  fences: [
    { x0: -3.4, x1: -1.35, z: -0.55, h: 0.42 },
    { x0: 1.5, x1: 2.6, z: -0.7, h: 0.4 },
  ],
  strings: [{ from: 0, to: 1, sag: 0.42, bulbs: 13 }],
};

/** The smaller village inside the ball, on a round mound of snow (coordinates relative to the mound's centre). */
const BALL_VILLAGE: VillageSpec = {
  origin: [BALL.centre[0], BALL.groundY, BALL.centre[2]],
  ground: {
    cx: 0, cz: 0, a: 1.94, b: 1.94, p: 2, depth: 0.3,
    drifts: [{ x: -1.3, z: 0.9, r: 0.5, h: 0.08 }, { x: 1.2, z: -1.0, r: 0.5, h: 0.08 }, { x: 0.3, z: 1.3, r: 0.4, h: 0.05 }],
  },
  houses: [
    { x: -0.95, z: 0.4, w: 0.92, d: 0.78, h: 0.72, roof: 0.52, wall: "#b4554c", trim: "#6b2f2b", windows: 1, chimney: true },
    { x: 1.0, z: 0.15, w: 0.86, d: 0.74, h: 0.66, roof: 0.48, wall: "#d8b36c", trim: "#7a5a2a", windows: 1, chimney: false },
  ],
  church: { x: 0.05, z: -0.85, w: 0.9, d: 1.05, h: 0.95, roof: 0.58, wall: "#e9e2d2", towerW: 0.44, towerH: 1.85, spire: 1.05 },
  trees: [
    { x: -1.45, z: -0.55, h: 1.15, r: 0.36, star: false },
    { x: 1.45, z: -0.8, h: 1.3, r: 0.38, star: false },
    { x: -0.75, z: -1.45, h: 0.85, r: 0.27, star: false },
    { x: 0.95, z: -1.35, h: 0.95, r: 0.3, star: false },
    { x: 0.2, z: 1.05, h: 0.8, r: 0.27, star: true },
  ],
  lamps: [
    { x: -0.4, z: 1.2, h: 0.9 },
    { x: 0.75, z: 1.05, h: 0.9 },
  ],
  fences: [{ x0: -1.35, x1: -0.65, z: 1.05, h: 0.2 }],
  strings: [{ from: 0, to: 1, sag: 0.2, bulbs: 7 }],
};

/** The ball's and the shelf's villages (the mountain's is placed on its slope: mountainLayout.ts). */
export function villageFor(framing: Framing): VillageSpec {
  return framing === "ball" ? BALL_VILLAGE : SHELF_VILLAGE;
}

/** Normalised superellipse radius of (x, z) on the ground (1 at its edge). */
export function groundS(g: GroundSpec, x: number, z: number): number {
  const u = Math.abs(x - g.cx) / g.a;
  const v = Math.abs(z - g.cz) / g.b;
  return Math.pow(Math.pow(u, g.p) + Math.pow(v, g.p), 1 / g.p);
}

/** Height of the snow's top above the village origin at (x, z) (village coordinates); 0 outside. */
export function groundHeight(g: GroundSpec, x: number, z: number): number {
  const s = groundS(g, x, z);
  if (s > 1) return 0;
  const edge = smoothstep(1, 0.86, s);
  let h = g.depth * edge;
  if (g.p === 2) h += 0.18 * (1 - s * s) * edge; // the ball's mound rises gently to the middle
  for (const d of g.drifts) {
    const r2 = ((x - d.x) ** 2 + (z - d.z) ** 2) / (d.r * d.r);
    h += d.h * Math.exp(-2 * r2) * edge;
  }
  return Math.max(0.015, h);
}

// ---------------------------------------------------------------------------------------------
// Snow: a few large, slow flakes that repeat exactly over the loop
// ---------------------------------------------------------------------------------------------

export interface Flake {
  x: number;
  z: number;
  /** Where in its fall the flake is at the loop's start, 0..1. */
  y0: number;
  /** Whole falls per loop (so the loop repeats exactly). */
  falls: number;
  top: number;
  bottom: number;
  /** Sideways sway: amplitude (cm), whole cycles per loop, phase (rad). */
  amp: number;
  cycles: number;
  phase: number;
  /** Radius, cm. */
  size: number;
}

/** The loop's phase at scene time `t`, 0 <= phase < 1 (exactly 0 at every whole loop). */
export function loopPhase(t: number, loopS: number): number {
  const m = t % loopS;
  return (m < 0 ? m + loopS : m) / loopS;
}

/** Where a flake is at loop phase `ph`, and how visible (fading in at the top and out where it lands). Mirrors the shader in snowGlobe.ts. */
export function flakeAt(f: Flake, ph: number): { x: number; y: number; z: number; fade: number } {
  const raw = f.y0 + f.falls * ph;
  const fall = raw - Math.floor(raw);
  const a = 2 * Math.PI * f.cycles * ph + f.phase;
  return {
    x: f.x + f.amp * Math.sin(a),
    y: f.top - fall * (f.top - f.bottom),
    z: f.z + 0.5 * f.amp * Math.cos(a),
    fade: smoothstep(0, 0.06, fall) * (1 - smoothstep(0.9, 1, fall)),
  };
}

/** Whole falls per loop for a wanted speed (cm/s) over `span` cm: at least one. */
export function fallsPerLoop(speed: number, span: number, loopS: number): number {
  return Math.max(1, Math.round((speed * loopS) / span));
}

/** Top of whatever stands at (x, z) (world): the snow, or a roof or tree under the flake (world y). */
export type LandingHeight = (x: number, z: number) => number;

/** The flakes for a framing, seeded (the same every run). */
export function makeFlakes(framing: Framing, count: number, loopS: number, land: LandingHeight): Flake[] {
  const rand = seededRandom(framing === "ball" ? 0x9106e1 : framing === "mountain" ? 0x5e1f52 : 0x5e1f51);
  const out: Flake[] = [];
  for (let i = 0; i < count; i++) {
    if (framing === "ball") {
      const R = BALL.radius;
      const [cx, cy, cz] = BALL.centre;
      const r = 1.55 * Math.sqrt(rand());
      const th = rand() * Math.PI * 2;
      const x = cx + r * Math.cos(th);
      const z = cz + r * Math.sin(th);
      const top = cy + Math.sqrt(R * R - r * r) - 0.3;
      const bottom = land(x, z) + 0.03;
      const speed = 0.32 + 0.22 * rand();
      const amp = Math.min(0.1 + 0.1 * rand(), Math.max(0, R - r - 0.45));
      out.push({ x, z, y0: rand(), falls: fallsPerLoop(speed, top - bottom, loopS), top, bottom, amp, cycles: 1 + Math.floor(rand() * 2), phase: rand() * Math.PI * 2, size: 0.05 + 0.025 * rand() });
    } else {
      const x = (rand() * 2 - 1) * (HALF_W - 0.45);
      const z = -0.3 - (framing === "mountain" ? 7.0 : 5.2) * rand();
      const top = WINDOW.height - 0.2;
      const bottom = land(x, z) + 0.03;
      const speed = 0.6 + 0.35 * rand();
      out.push({ x, z, y0: rand(), falls: fallsPerLoop(speed, top - bottom, loopS), top, bottom, amp: 0.15 + 0.2 * rand(), cycles: 1 + Math.floor(rand() * 2), phase: rand() * Math.PI * 2, size: 0.07 + 0.035 * rand() });
    }
  }
  return out;
}

// ---------------------------------------------------------------------------------------------
// Light, baked into the village's vertex colours (linear RGB)
// ---------------------------------------------------------------------------------------------

/** An axis-aligned box that casts shadow; `item` is its owner (an item does not shadow itself). */
export interface Occluder { min: V3; max: V3; item: number }

/** Light from one direction (towards the light), softened over `soft` rad with `samples` rays. */
export interface DirLightSpec { kind: "dir"; dir: V3; color: V3; soft: number; samples: number }
/**
 * A small light at `pos`: falls off as 1 / (1 + (d / r0)^2), gone by `range`. With `facing`, it
 * lights only the side its window faces. `shadow`: rays to it are tested against the occluders.
 */
export interface PointLightSpec { kind: "point"; pos: V3; color: V3; r0: number; range: number; facing?: V3; shadow: boolean; item: number }
export type LightSpec = DirLightSpec | PointLightSpec;

export interface LightEnv {
  /** Hemisphere fill: from above (sky) and from below (snow bounce). */
  sky: V3;
  ground: V3;
  lights: LightSpec[];
  occluders: Occluder[];
}

/** Does the segment from `p` along `d` (unit) for `maxT` cm hit any occluder other than those of `item` and `item2`? Slab test. */
export function blocked(p: V3, d: V3, maxT: number, occluders: readonly Occluder[], item: number, item2 = -1): boolean {
  for (const o of occluders) {
    if (o.item === item || o.item === item2) continue;
    let t0 = 0.002;
    let t1 = maxT;
    let hit = true;
    for (let k = 0; k < 3; k++) {
      const dk = d[k]!;
      const pk = p[k]!;
      if (Math.abs(dk) < 1e-9) {
        if (pk < o.min[k]! || pk > o.max[k]!) { hit = false; break; }
        continue;
      }
      let a = (o.min[k]! - pk) / dk;
      let b = (o.max[k]! - pk) / dk;
      if (a > b) [a, b] = [b, a];
      if (a > t0) t0 = a;
      if (b < t1) t1 = b;
      if (t0 > t1) { hit = false; break; }
    }
    if (hit) return true;
  }
  return false;
}

/** `n` unit directions spread over a cone of half-angle `soft` around `dir` (golden-angle spiral; the first is `dir`). */
export function coneSamples(dir: V3, soft: number, n: number): V3[] {
  const d = norm(dir);
  const up: V3 = Math.abs(d[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
  const u = norm([up[1] * d[2] - up[2] * d[1], up[2] * d[0] - up[0] * d[2], up[0] * d[1] - up[1] * d[0]]);
  const v: V3 = [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]];
  const out: V3[] = [];
  for (let i = 0; i < n; i++) {
    const r = soft * Math.sqrt(i / Math.max(1, n - 1));
    const a = i * 2.39996323;
    const cu = r * Math.cos(a);
    const cv = r * Math.sin(a);
    out.push(norm([d[0] + cu * u[0] + cv * v[0], d[1] + cu * u[1] + cv * v[1], d[2] + cu * u[2] + cv * v[2]]));
  }
  return out;
}

/** Light reaching a surface point `p` with normal `n` (linear RGB irradiance; albedo multiplies it). `samples` caches the soft rays per light. */
export function irradianceAt(p: V3, n: V3, item: number, env: LightEnv, samples: Map<LightSpec, V3[]>): V3 {
  const hemi = 0.5 + 0.5 * n[1];
  const out: V3 = [
    env.sky[0] * hemi + env.ground[0] * (1 - hemi),
    env.sky[1] * hemi + env.ground[1] * (1 - hemi),
    env.sky[2] * hemi + env.ground[2] * (1 - hemi),
  ];
  const lifted: V3 = [p[0] + n[0] * 0.01, p[1] + n[1] * 0.01, p[2] + n[2] * 0.01];
  for (const L of env.lights) {
    if (L.kind === "dir") {
      let dirs = samples.get(L);
      if (!dirs) samples.set(L, (dirs = coneSamples(L.dir, L.soft, L.samples)));
      let sum = 0;
      for (const d of dirs) {
        const c = n[0] * d[0] + n[1] * d[1] + n[2] * d[2];
        if (c <= 0) continue;
        if (!blocked(lifted, d, 40, env.occluders, item)) sum += c;
      }
      const k = sum / dirs.length;
      out[0] += L.color[0] * k;
      out[1] += L.color[1] * k;
      out[2] += L.color[2] * k;
    } else {
      const dx = L.pos[0] - p[0], dy = L.pos[1] - p[1], dz = L.pos[2] - p[2];
      const dist = Math.hypot(dx, dy, dz);
      if (dist >= L.range || dist < 1e-6) continue;
      const d: V3 = [dx / dist, dy / dist, dz / dist];
      const c = Math.max(0, n[0] * d[0] + n[1] * d[1] + n[2] * d[2]);
      if (c <= 0) continue;
      let face = 1;
      if (L.facing) face = Math.max(0, -(L.facing[0] * d[0] + L.facing[1] * d[1] + L.facing[2] * d[2]));
      if (face <= 0) continue;
      if (L.shadow && blocked(lifted, d, dist - 0.05, env.occluders, item, L.item)) continue;
      const fall = (1 / (1 + (dist / L.r0) ** 2)) * (1 - smoothstep(0.6 * L.range, L.range, dist));
      const k = c * face * fall;
      out[0] += L.color[0] * k;
      out[1] += L.color[1] * k;
      out[2] += L.color[2] * k;
    }
  }
  return out;
}

/** Soft darkening of the snow where it meets a wall or trunk (0.55..1): the snow under the eaves and round the posts. */
export function contactOcclusion(p: V3, occluders: readonly Occluder[]): number {
  let k = 1;
  for (const o of occluders) {
    if (o.min[1] > p[1] + 0.1) continue;
    const dx = Math.max(o.min[0] - p[0], 0, p[0] - o.max[0]);
    const dz = Math.max(o.min[2] - p[2], 0, p[2] - o.max[2]);
    const d = Math.hypot(dx, dz);
    const size = Math.min(1, Math.max(o.max[0] - o.min[0], o.max[2] - o.min[2]));
    k *= 1 - 0.35 * size * Math.exp(-d / 0.18);
  }
  return Math.max(0.55, k);
}
