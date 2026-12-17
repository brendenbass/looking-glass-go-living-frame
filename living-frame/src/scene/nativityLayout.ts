/**
 * The nativity scene's pure parts (no WebGL; plan: `PLAN-nativity.md`): its page settings, the
 * hillside, where every figure and building stands, the three lights, what moves over the loop and
 * the order things come and go. The drawing is `nativity.ts`.
 *
 * The night of the Nativity as a crib scene inside the unchanged bookshelf box (the red book left,
 * the green right, the wooden back and board): a sandy, rocky hillside rising from just behind the
 * glass to the back wall; at the glass an open timber stable with the Holy Family, the ox and the
 * donkey; a lamb in front of the glass; shepherds and sheep on the first rise at the left; the three
 * wise men coming down a path at the right with their camel; the angel over the stable roof;
 * Bethlehem on the hilltop against the back wall; and high in the window, in front of the glass,
 * the star, the scene's main light.
 *
 * Units are the page's: cm, the glass at z = 0 (minus is behind it), the board at y = 0, the box
 * 7.45 cm wide. A figure's `face` is the way it looks, in degrees from straight at the viewer (+z)
 * toward +x: 0 looks out of the glass, 90 looks to the right, -90 to the left.
 */
import { VIEW_PART_RANGE, WINDOW, smoothstep, type V3 } from "./globeLayout";
import { BACK_Z, monotoneCubic } from "./mountainLayout";
import { FIGURE_IDS, NOT_IN_MESHY_SET, type FigureChoice } from "./figures/figureParams";

export { BACK_Z, WINDOW };
const HALF_W = WINDOW.width / 2;

// ---------------------------------------------------------------------------------------------
// Page settings (offline mode only): scene=nativity
// ---------------------------------------------------------------------------------------------

/** The nativity's own settings (`scene` is shared with the snow globe: globeLayout.ts GLOBE_PARAMS). */
export const NATIVITY_PARAMS = ["scene", "nativityIn", "nativityLoopS", "nativityArriveS", "nativityLeaveS", "nativityDepth"] as const;
/** The staying loop, s: everything that moves repeats exactly after this long (in tenths). */
export const NATIVITY_LOOP_RANGE = { min: 12, max: 20, default: 16 } as const;

/**
 * Which layout the scene stands in (PLAN-nativity.md, "The depth pass"): "today" (the default, the
 * scene in the daily programme since 15 Dec 2026, unchanged) or "full" (`nativityDepth=full`: the
 * whole depth from the star 4.2 cm in front of the glass to Bethlehem by the back wall, the hill in
 * separate ridges). The figures, the motion and the bake are the same; only where things stand
 * differs (TODAY, FULL_DEPTH below).
 */
export type NativityDepth = "today" | "full";

export interface NativityConfig {
  /** The staying loop, s. */
  loopS: number;
  /** The layout; absent: "today". */
  depth?: NativityDepth;
  /** false: the scene is switched out completely (the page draws the empty shelf). */
  shown: boolean;
  /**
   * The view as one take (PLAN-show-structure.md): `arriveS` of arriving from the empty shelf, one
   * loop of staying, `leaveS` of leaving back to it. Both 0 (the default): the scene simply stays.
   */
  arriveS: number;
  leaveS: number;
}

const tenths = (raw: string, min: number, max: number): number | null => {
  const v = Number(raw);
  if (raw.trim() === "" || !Number.isFinite(v) || Math.abs(v * 10 - Math.round(v * 10)) > 1e-9 || v < min || v > max) return null;
  return Math.round(v * 10) / 10;
};

/**
 * The nativity's settings from the address (`get` reads one parameter). Null without
 * `scene=nativity`; then any of its own settings is refused with a warning (the snow globe's
 * parser speaks for `scene` itself). Bad values are refused, never clamped.
 */
export function parseNativityParams(get: (key: string) => string | null): { nativity: NativityConfig | null; warnings: string[] } {
  const warnings: string[] = [];
  if (get("scene") !== "nativity") {
    for (const key of NATIVITY_PARAMS) {
      const raw = get(key);
      if (key !== "scene" && raw !== null) warnings.push(`ignored ${key}=${raw} (needs scene=nativity)`);
    }
    return { nativity: null, warnings };
  }
  const n: NativityConfig = { loopS: NATIVITY_LOOP_RANGE.default, shown: true, arriveS: 0, leaveS: 0 };
  const shown = get("nativityIn");
  if (shown !== null) {
    if (shown === "0" || shown === "1") n.shown = shown === "1";
    else warnings.push(`ignored nativityIn=${shown} (use 0 or 1)`);
  }
  const loop = get("nativityLoopS");
  if (loop !== null) {
    const v = tenths(loop, NATIVITY_LOOP_RANGE.min, NATIVITY_LOOP_RANGE.max);
    if (v !== null) n.loopS = v;
    else warnings.push(`ignored nativityLoopS=${loop} (use ${NATIVITY_LOOP_RANGE.min} to ${NATIVITY_LOOP_RANGE.max} s in tenths)`);
  }
  const depth = get("nativityDepth");
  if (depth !== null) {
    if (depth === "full") n.depth = "full";
    else if (depth !== "today") warnings.push(`ignored nativityDepth=${depth} (use today or full)`);
  }
  for (const [key, field] of [["nativityArriveS", "arriveS"], ["nativityLeaveS", "leaveS"]] as const) {
    const raw = get(key);
    if (raw === null) continue;
    const v = tenths(raw, VIEW_PART_RANGE.min, VIEW_PART_RANGE.max);
    if (v !== null) n[field] = v;
    else warnings.push(`ignored ${key}=${raw} (use ${VIEW_PART_RANGE.min} to ${VIEW_PART_RANGE.max} s in tenths)`);
  }
  return { nativity: n, warnings };
}

// ---------------------------------------------------------------------------------------------
// The hillside
// ---------------------------------------------------------------------------------------------

/**
 * The hill's height along the middle, (z, y) from the front: a strip of board in front, the
 * stable's level ground at the glass, the first rise, a steep rocky face, and Bethlehem's hilltop
 * against the back wall. Shaped like the village's near slope (mountainLayout.ts PROFILES.near).
 */
/** A hillside: its profile along the middle, its banks at the book walls and its rises at either side (HILL is today's). */
export interface HillSpec {
  /** Where the sand begins behind the glass (in front of it: the board). */
  zFront: number;
  /** The height along the middle, (z, y) from the front. */
  pts: readonly (readonly [number, number])[];
  bank: number;
  bankReach: number;
  left: { inner: number; outer: number; pts: readonly (readonly [number, number])[] };
  right: { inner: number; innerBack: number; backFrom: number; backTo: number; outer: number; pts: readonly (readonly [number, number])[] };
  /**
   * The depth version: separate ridges standing on the profile (`pts`, then the valleys' floor),
   * the ground the higher of the two, blended. Absent: today's one slope (and its side rises).
   */
  mounds?: readonly Mound[];
  /** How steep the sand must be to turn to rock (slope, rise over run: begins, complete); today 0.9 and 2.2. */
  rock?: readonly [number, number];
  /**
   * The path's colour: the sand darkened by `shade`, mixed toward SAND.path by `mix`; today 0.84 and
   * 0.05. With `band`, it is drawn as a worn track of that half-width measured along the ground (so
   * it shows on a steep face as well as on the flat), not by the distance in plan.
   */
  pathTone?: { shade: number; mix: number; band?: number };
}

/**
 * A ridge across the box: its crest's depth and height along x, and how far it reaches in front of
 * its crest and behind it (cm). Across z it is a rounded bump, (1 - t^2)^2, t the distance from the
 * crest over the reach.
 */
export interface Mound {
  crestZ: readonly (readonly [number, number])[];
  crestY: readonly (readonly [number, number])[];
  front: number;
  back: number;
  /** The share of each reach that stays level at the crest's height (a hilltop for a town); 0 by default. */
  flat?: number;
}

/** The height of the ridges at (x, z) over a floor `floor` (blended, so the valleys are rounded). */
export function moundsHeight(mounds: readonly Mound[]): (x: number, z: number, floor: number) => number {
  const fs = mounds.map((m) => ({ m, cz: monotoneCubic(m.crestZ as [number, number][]), cy: monotoneCubic(m.crestY as [number, number][]) }));
  const smax = (a: number, b: number, k: number) => {
    const h = Math.max(k - Math.abs(a - b), 0) / k;
    return Math.max(a, b) + (h * h * k) / 4;
  };
  return (x, z, floor) => {
    let h = floor;
    for (const { m, cz, cy } of fs) {
      const d = z - cz(x);
      const f = m.flat ?? 0;
      const t = Math.max(0, (d >= 0 ? d / m.front : -d / m.back) - f) / (1 - f);
      const y = t >= 1 ? 0 : cy(x) * (1 - t * t) ** 2;
      h = smax(h, y, 0.35);
    }
    return h;
  };
}

export const HILL: HillSpec = {
  /** Where the sand begins behind the glass (in front of it: the board). */
  zFront: -0.42,
  pts: [[-0.42, 0.06], [-1.0, 0.1], [-1.8, 0.32], [-2.6, 0.9], [-3.4, 1.85], [-4.2, 3.1], [-4.9, 4.6], [-5.5, 6.0], [-6.0, 6.7], [-6.8, 6.95], [BACK_Z, 7.05]] as [number, number][],
  /** Sand banked against the two book walls: extra height at a wall and how fast it falls away from it (cm). */
  bank: 0.8,
  bankReach: 0.5,
  /**
   * The stable sits in a hollow at the foot of the hill: the ground rises at both sides of it, near
   * the glass and low (the shepherds' rise at the left, the wise men's path at the right). Each side
   * adds its own height, (z, cm) along the hill, coming in fully from |x| = inner to outer; at the
   * right the rise reaches inward behind the stable (from innerBack, by z backFrom..backTo), where
   * the camel stands.
   */
  left: { inner: 1.95, outer: 2.35, pts: [[-0.6, 0], [-0.95, 0.06], [-1.25, 1.0], [-1.6, 1.4], [-2.05, 1.65], [-2.5, 1.5], [-3.2, 1.2], [-4.2, 0.8], [-5.6, 0]] as [number, number][] },
  right: { inner: 1.95, innerBack: 1.15, backFrom: -1.6, backTo: -2.7, outer: 2.45, pts: [[-0.6, 0], [-1.05, 0.06], [-1.5, 0.9], [-2.0, 2.05], [-2.5, 1.75], [-3.0, 1.15], [-3.6, 0.85], [-4.5, 0.65], [-5.4, 0.4], [-6.2, 0]] as [number, number][] },
};

/**
 * Shared level terraces for the two side groups (N2, N5): each group stands on a few wide steps,
 * none overlapping another, every footprint well inside its own. Plan rectangles, height y (cm).
 */
export interface Level { id: string; x0: number; x1: number; z0: number; z1: number; y: number }
export const LEVELS: Level[] = [
  // the shepherds side by side at the foot of the rise, near the glass (about the board's height, so
  // their robes' fronts do not stand out over it); a sheep on a step above the kneeling one; two
  // sheep on the step behind, above the first sheep and the standing shepherd
  { id: "left-front", x0: -3.5, x1: -2.32, z0: -0.76, z1: -0.42, y: 0.02 },
  { id: "left-middle", x0: -3.5, x1: -2.32, z0: -1.5, z1: -1.12, y: 1.3 },
  { id: "left-back", x0: -3.5, x1: -2.32, z0: -2.45, z1: -1.88, y: 1.95 },
  // two wise men side by side near the glass; the third on a step behind and above them; the camel
  // on a rock ledge behind the stable's right end, the ledge and its hooves seen above the roof from
  // the centre view and view 0, turned three-quarters toward the stable (P2)
  { id: "right-front", x0: 1.95, x1: 3.5, z0: -0.95, z1: -0.42, y: 0.02 },
  { id: "right-middle", x0: 2.1, x1: 3.5, z0: -1.85, z1: -1.25, y: 2.25 },
  { id: "right-back", x0: 1.55, x1: 2.45, z0: -2.95, z1: -2.05, y: 2.87 },
];
/** How far a shared level reaches past its footprint before it falls, at (x, z) (cm, 0 to 0.14): its uneven rock edge (P3). */
export const LEDGE_REACH = 0.14;
export function ledgeReach(x: number, z: number, i: number): number {
  return (LEDGE_REACH / 2) * (1 + Math.sin(6.3 * x + 2.7 * z + 1.9 * i) * Math.sin(3.9 * x - 5.3 * z + 0.7 * i));
}
/** How far a shared level's lip drops along its broken edge, at (x, z) (cm, 0 to 0.2). */
export function ledgeDrop(x: number, z: number, i: number): number {
  return 0.1 * (1 + Math.sin(9.1 * x - 3.3 * z + 1.3 * i) * Math.sin(5.7 * x + 4.4 * z + 2.1 * i));
}
export const levelOf = (id: string, levels: readonly Level[] = LEVELS): Level => {
  const l = levels.find((x) => x.id === id);
  if (!l) throw new Error(`no level ${id}`);
  return l;
};

/** A level patch of ground (a rounded rectangle) at height y: under the stable, a building, a figure's feet. */
export interface Terrace { x: number; z: number; w: number; d: number; y: number }

export interface Hill {
  zFront: number;
  /** The ground's top at (x, z), cm; 0 in front of the sand (the board). */
  height(x: number, z: number): number;
  /** Before any level patch is cut. */
  raw(x: number, z: number): number;
  terraces: Terrace[];
  /** Cuts a level patch at the raw height of its middle (or at `y`); returns its height. */
  cut(t: Omit<Terrace, "y">, y?: number): number;
}

/** The ground of a layout (today's by default): its hill, its path cut in, its shared levels. */
export function makeHill(L: NativityLayout = TODAY): Hill {
  const HILL = L.hill, PATH = L.path, PATH_CUT = L.pathCut, LEVELS = L.levels;
  const base = monotoneCubic(HILL.pts.map(([z, y]) => [-z, y] as [number, number]));
  const left = monotoneCubic(HILL.left.pts.map(([z, y]) => [-z, y] as [number, number]));
  const right = monotoneCubic(HILL.right.pts.map(([z, y]) => [-z, y] as [number, number]));
  const ridges = HILL.mounds ? moundsHeight(HILL.mounds) : null;
  const terraces: Terrace[] = [];
  const slope = (x: number, z: number): number => {
    if (z > HILL.zFront) return 0;
    const back = HILL.zFront - z;
    let h = base(-z);
    if (ridges) h = ridges(x, z, h);
    const wall = Math.max(0, HALF_W - Math.abs(x));
    h += HILL.bank * Math.exp(-wall / HILL.bankReach) * smoothstep(0, 1.2, back);
    if (x < 0) h += left(-z) * smoothstep(HILL.left.inner, HILL.left.outer, -x);
    else {
      const R = HILL.right;
      const inner = R.inner + (R.innerBack - R.inner) * smoothstep(R.backFrom, R.backTo, z);
      h += right(-z) * smoothstep(inner, inner + (R.outer - R.inner), x);
    }
    // a gentle, rocky unevenness, none at the front edge
    h += (0.07 * Math.sin(1.9 * x + 1.1 * z) * Math.sin(0.7 * x - 1.6 * z) + 0.04 * Math.sin(3.7 * x - 2.3 * z + 0.6)) * smoothstep(0, 0.9, back);
    return h;
  };
  // the wise men's track, cut level across into the slope: its height runs straight between the
  // slope's heights at its corners (where the wise men and the camel stand)
  const cornerY = PATH.map(([x, z, y]) => y ?? slope(x, z));
  const raw = (x: number, z: number): number => {
    const h = slope(x, z);
    if (z > HILL.zFront) return h;
    const n = pathNearest(x, z, PATH);
    const k = 1 - smoothstep(PATH_CUT.level, PATH_CUT.level + PATH_CUT.blend, n.d);
    if (k <= 0) return h;
    const y = cornerY[n.i - 1]! + (cornerY[n.i]! - cornerY[n.i - 1]!) * n.t;
    return h + (y - h) * k;
  };
  const hill: Hill = {
    zFront: HILL.zFront,
    terraces,
    raw,
    height(x: number, z: number): number {
      const h = raw(x, z);
      if (z > HILL.zFront) return 0;
      // the nearest level patch wins (they do not overlap: tested), so every footprint is exactly
      // level. A shared level's edge is a rock ledge, not a box (P3): beyond its footprint it reaches
      // out unevenly (LEDGE_REACH) before it falls, so its outline and its riser are broken
      let bestScore = -1, bestK = 0, bestD = 0, bestRough = -1;
      let y = h;
      const patches = [...terraces.map((t) => ({ ...t, rough: -1 })), ...LEVELS.map((l, i) => ({ x: (l.x0 + l.x1) / 2, z: (l.z0 + l.z1) / 2, w: l.x1 - l.x0, d: l.z1 - l.z0, y: l.y, rough: i }))];
      for (const t of patches) {
        const dx = Math.max(Math.abs(x - t.x) - t.w / 2, 0);
        const dz = Math.max(Math.abs(z - t.z) - t.d / 2, 0);
        const d0 = Math.hypot(dx, dz);
        const reach = t.rough >= 0 ? ledgeReach(x, z, t.rough) : 0;
        const k = d0 === 0 ? 1 : 1 - smoothstep(0, 0.3, Math.max(0, d0 - reach));
        // inside its own footprint a patch always wins; elsewhere the most level, then the nearest
        const score = d0 === 0 ? 2 : k - 0.001 * d0;
        if (k > 0 && score > bestScore) {
          bestScore = score;
          bestK = k;
          bestD = d0;
          bestRough = t.rough;
          y = t.y;
        }
      }
      // past its footprint a ledge's lip is broken: it drops unevenly toward its riser (P3)
      if (bestRough >= 0 && bestD > 0) y -= ledgeDrop(x, z, bestRough) * smoothstep(0, LEDGE_REACH, bestD);
      return bestK >= 1 ? y : h + (y - h) * bestK;
    },
    cut(t: Omit<Terrace, "y">, y?: number): number {
      const yy = y ?? raw(t.x, t.z);
      terraces.push({ ...t, y: yy });
      return yy;
    },
  };
  return hill;
}

/**
 * The wise men's path: a lighter track winding down from Bethlehem's edge to the stable's corner,
 * (x, z) from the stable up; each wise man and the camel stand on a level step of it.
 */
export const PATH: [number, number, number?][] = [[1.78, -0.36, 0.02], [2.3, -0.62, 0.02], [2.95, -0.7, 0.02], [3.15, -1.1], [2.9, -1.5, 2.25], [2.45, -1.7, 2.25], [2.25, -2.15], [1.85, -2.6, 2.87], [1.3, -3.75], [1.05, -4.5], [0.75, -5.2], [0.6, -5.75]];
export const PATH_HALF_WIDTH = 0.3;
/** The track is cut level across into the hill, a ledge winding up the face: how far either side of its middle it is level, and over how much more it blends into the slope (cm). */
export const PATH_CUT = { level: 0.3, blend: 0.28 } as const;

/** The nearest point of a path to (x, z): its distance in plan, and which segment and how far along it. */
export function pathNearest(x: number, z: number, path: readonly (readonly (number | undefined)[])[] = PATH): { d: number; i: number; t: number } {
  let best = { d: Infinity, i: 1, t: 0 };
  for (let i = 1; i < path.length; i++) {
    const ax = path[i - 1]![0]!, az = path[i - 1]![1]!;
    const bx = path[i]![0]!, bz = path[i]![1]!;
    const ex = bx - ax, ez = bz - az;
    const l2 = ex * ex + ez * ez || 1;
    const t = Math.min(1, Math.max(0, ((x - ax) * ex + (z - az) * ez) / l2));
    const d = Math.hypot(x - (ax + ex * t), z - (az + ez * t));
    if (d < best.d) best = { d, i, t };
  }
  return best;
}

/** Distance in plan from (x, z) to the path. */
export function pathDistance(x: number, z: number, path: readonly (readonly (number | undefined)[])[] = PATH): number {
  return pathNearest(x, z, path).d;
}

// ---------------------------------------------------------------------------------------------
// The stable, the manger, the lantern, the star
// ---------------------------------------------------------------------------------------------

/** The open-fronted timber stable at the glass, a little left of the middle (its posts' centres). */
export const STABLE = {
  x0: -2.05,
  x1: 1.65,
  zFront: -0.14,
  zBack: -1.72,
  /** Height of the eaves (top of the side posts) and of the ridge. */
  eave: 2.42,
  ridge: 3.16,
  post: 0.13,
  /** The thatch: thickness, and how far it reaches past the posts at the sides, the front and the back. */
  thatch: 0.13,
  overhangSide: 0.22,
  overhangFront: 0.12,
  overhangBack: 0.12,
  /** The packed-earth floor's top (strewn with straw). */
  floor: 0.05,
} as const;
export const STABLE_MID_X = (STABLE.x0 + STABLE.x1) / 2;

/**
 * A small ragged heap of straw before the manger, out over the board's front edge, the lamb lying
 * on it: centre, half-sizes, its top's height, and how far it reaches in front of the glass (z1).
 */
export const STRAW_HEAP = { x: -0.33, z: 0.16, rx: 0.52, rz: 0.3, top: 0.12, z1: 0.45 } as const;
/** In front of the glass, a point at height y and z > 0 stays above the window's bottom edge from every view only if y >= k z + margin (N3). */
export const FRONT_BOTTOM = { k: 0.123, margin: 0.03 } as const;

/** The manger in the stable's middle: centre in plan, length (x), width (z), its rim's height, and the hay heaped above it. */
export const MANGER = { x: -0.25, z: -0.78, length: 1.0, width: 0.52, rim: 0.5, hay: 0.62 } as const;

/** The Child on the hay, wrapped in white: its middle, length, and how far it is tipped toward the viewer (deg). */
export const CHILD = { x: -0.25, y: 0.72, z: -0.7, length: 0.74, tipDeg: 30, headR: 0.1 } as const;

/** The lantern, hung from a bracket on the stable's right front post beside Joseph. */
export const LANTERN = { x: 1.4, y: 1.76, z: -0.14, w: 0.17, h: 0.25 } as const;

/** The star: high in the window, a little in front of the glass. Eight points; one points straight up. */
export const STAR = { x: -0.1, y: 10.8, z: 0.2, outer: 0.72, inner: 0.27, depth: 0.27, points: 8 } as const;

/** The three lights (and the windows' small one), linear colours: the bake and the shelf's own lights use them. */
export const LIGHTS = {
  /** Cool white-gold from above and a little in front; soft (sampled over the star's middle). */
  star: { pos: [STAR.x, STAR.y, STAR.z] as V3, color: [1.3, 1.26, 1.1] as V3, r0: 5.5, range: 40, soft: 0.4, samples: 7 },
  /** Warm, on Joseph's side and inside the stable. */
  lantern: { pos: [LANTERN.x, LANTERN.y - 0.02, LANTERN.z] as V3, color: [2.3, 1.25, 0.5] as V3, r0: 1.15, range: 4.6 },
  /** The Child's small soft warm glow: Mary's and Joseph's faces and the animals' muzzles. */
  manger: { pos: [CHILD.x, CHILD.y + 0.24, CHILD.z + 0.1] as V3, color: [1.55, 1.12, 0.64] as V3, r0: 0.72, range: 2.8 },
  /** The deep blue night everywhere else (hemisphere fill: from above, from below). */
  sky: [0.034, 0.05, 0.125] as V3,
  ground: [0.012, 0.016, 0.036] as V3,
} as const;

// ---------------------------------------------------------------------------------------------
// The figures
// ---------------------------------------------------------------------------------------------

export type FigureKind = "mary" | "joseph" | "child" | "angel" | "shepherd-standing" | "shepherd-kneeling" | "king" | "ox" | "donkey" | "sheep" | "lamb" | "camel";

/** Arrival groups, in the story's order (ARRIVAL). */
export type Stage = "star" | "hill" | "bethlehem" | "stable" | "animals" | "family" | "child" | "angel" | "shepherds" | "kings";

export interface FigureSpec {
  id: string;
  name: string;
  kind: FigureKind;
  /** Feet (or the middle of the body on the ground) in plan, cm. */
  x: number;
  z: number;
  /** Ground under the feet, cm (or the level it stands on). */
  y?: number;
  /** The shared level it stands on (LEVELS). */
  level?: string;
  /** The way it faces, degrees from the viewer (+z) toward +x. */
  face: number;
  /** Height to the top of the head (a crown or ears included), cm. */
  height: number;
  /** sRGB colours by part. */
  colors: Record<string, string>;
  stage: Stage;
  /** Kind-specific: a king's gift, a sheep that grazes, the donkey's ear that flicks. */
  gift?: "gold" | "frankincense" | "myrrh";
  moves?: "graze";
  /** What it holds or bears (for the inventory). */
  carries?: string;
  /** A robed figure's robe below the waist narrower than the usual bell (a factor on its width). */
  slim?: number;
  /** A robed figure's elbows and hands held closer in (a factor on their distance sideways). */
  armsIn?: number;
  /**
   * The angel's shadow: by default two boxes round all of it, wings included (today's); "parts": a
   * box round its body and one round each wing, for a star in front of it, whose light passes
   * close behind its body and under its wings to what lies in front of the glass; "none": no shadow
   * at all (an angel that moves: a baked shadow cannot follow it).
   */
  shadow?: "parts" | "none";
  /** Drawn at this size (1 life size): a figure far back beside a town drawn small, so distance reads. */
  scale?: number;
  /** How much of the star's light bounced off the pale ground reaches it, against the others (1): a figure that would sink into the hill behind it. */
  lift?: number;
  /** The hill right behind it a shade darker and cooler, so it stands apart from it. */
  backdrop?: boolean;
}

/** Everything that stands in the scene (the inventory reads from here and from what was built). */
export const FIGURES: FigureSpec[] = [
  // ---- in the stable, at the glass ----
  { id: "mary", name: "Mary, kneeling", kind: "mary", x: -1.2, z: -0.5, y: STABLE.floor, face: 44, height: 1.25, stage: "family", carries: "nothing: hands together in prayer", colors: { mantle: "#4a7cd8", robe: "#e6dccb", veil: "#f2eee6", skin: "#e2b48c" } },
  { id: "joseph", name: "Joseph, standing with his staff", kind: "joseph", x: 0.84, z: -0.5, y: STABLE.floor, face: -34, height: 1.95, stage: "family", carries: "a staff in his left hand (the lantern hangs on the post beside him)", colors: { cloak: "#6e4a2a", robe: "#c79a46", headcloth: "#8c6a42", beard: "#8a7a6c", skin: "#e0b48e", staff: "#4b3320" } },
  { id: "child", name: "the Child in the manger", kind: "child", x: CHILD.x, z: CHILD.z, y: CHILD.y, face: 90, height: 0.2, stage: "child", colors: { wrap: "#f0e3c6", band: "#d8c49e", skin: "#d99c74" } },
  { id: "ox", name: "the ox, lying", kind: "ox", x: -1.23, z: -1.4, y: STABLE.floor, face: 90, height: 1.31, stage: "animals", colors: { hide: "#8a6644", muzzle: "#b89a7a", horn: "#c4b48e", hoof: "#2e2620" } },
  { id: "donkey", name: "the donkey, standing", kind: "donkey", x: 0.58, z: -1.36, y: STABLE.floor, face: -88, height: 1.28, stage: "animals", colors: { coat: "#7d726a", muzzle: "#cfc4b2", mane: "#3a322d", ear: "#3a322d", hoof: "#2b2622" } },
  // ---- in front of the glass ----
  { id: "lamb", name: "the lamb, lying before the manger", kind: "lamb", x: -0.34, z: 0.16, y: STRAW_HEAP.top - 0.01, face: -35, height: 0.36, stage: "shepherds", colors: { wool: "#f1ece0", face: "#cfc5b4", hoof: "#3a3330" } },
  // ---- left, near the glass: the shepherds side by side (the standing one outside, by the book
  // wall, the kneeling one nearer the stable), the sheep on the steps above them (N5) ----
  { id: "shepherd-kneeling", name: "a shepherd, kneeling", kind: "shepherd-kneeling", x: -2.56, z: -0.45, level: "left-front", face: 15, height: 1.15, slim: 0.9, armsIn: 0.65, stage: "shepherds", carries: "nothing: hands together in prayer", colors: { tunic: "#d06c48", cloak: "#8c6c48", headcloth: "#efe6d0", band: "#6a3a28", skin: "#c99a72" } },
  { id: "shepherd-standing", name: "a shepherd, standing with his crook", kind: "shepherd-standing", x: -3.07, z: -0.47, level: "left-front", face: 28, height: 1.66, slim: 0.86, armsIn: 0.65, stage: "shepherds", carries: "a crook in his right hand", colors: { tunic: "#8a6c4a", fleece: "#c9bc9e", headcloth: "#a8946c", band: "#4e3a2c", beard: "#4a3e34", skin: "#c3906a", crook: "#4b3320" } },
  { id: "sheep-c", name: "a sheep", kind: "sheep", x: -2.55, z: -1.3, level: "left-middle", face: 10, height: 0.47, stage: "shepherds", colors: { wool: "#e9e3d5", face: "#5a4c44", leg: "#4e423b" } },
  { id: "sheep-a", name: "a sheep", kind: "sheep", x: -2.6, z: -2.1, level: "left-back", face: 15, height: 0.485, stage: "shepherds", colors: { wool: "#e6e0d1", face: "#5a4c44", leg: "#4e423b" } },
  { id: "sheep-b", name: "a sheep, grazing", kind: "sheep", x: -3.05, z: -2.1, level: "left-back", face: 10, height: 0.485, stage: "shepherds", moves: "graze", colors: { wool: "#e2dccd", face: "#5a4c44", leg: "#4e423b" } },
  // ---- right: two wise men near the glass, the third above and behind on the path, the camel coming down ----
  { id: "king-gold", name: "a wise man with gold", kind: "king", x: 2.31, z: -0.5, level: "right-front", face: -45, slim: 0.92, armsIn: 0.85, height: 2.02, gift: "gold", stage: "kings", carries: "a gold casket, in both hands", colors: { robe: "#b8243a", mantle: "#dcaa40", crown: "#f0cc5a", skin: "#e0b391", hair: "#d9d2c6", gift: "#e0ad2e" } },
  { id: "king-frankincense", name: "a wise man with frankincense", kind: "king", x: 2.99, z: -0.5, level: "right-front", face: -40, slim: 0.92, armsIn: 0.85, height: 2.0, gift: "frankincense", stage: "kings", carries: "a censer of frankincense, hanging from his left hand on a chain", colors: { robe: "#2a8a64", mantle: "#9a3c78", crown: "#f0cc5a", skin: "#b98a62", hair: "#2e2622", gift: "#d4ad62" } },
  { id: "king-myrrh", name: "a wise man with myrrh", kind: "king", x: 2.8, z: -1.55, level: "right-middle", face: -50, slim: 0.92, armsIn: 0.85, height: 1.98, gift: "myrrh", stage: "kings", carries: "a jar of myrrh, held up in both hands", colors: { robe: "#7a46ae", mantle: "#e8e2d4", crown: "#f0cc5a", skin: "#8a5a40", hair: "#1f1a18", gift: "#eadfc6" } },
  { id: "camel", name: "the camel", kind: "camel", x: 1.9, z: -2.5, level: "right-back", face: -35, height: 1.95, stage: "kings", carries: "a red saddle cloth with a gold edge", colors: { coat: "#b98a57", blanket: "#8a1f2e", trim: "#d9a73c", hoof: "#5a4632" } },
  // ---- over the stable roof ----
  { id: "angel", name: "the angel, hovering", kind: "angel", x: STABLE_MID_X + 0.0, z: -0.55, y: 3.72, face: 0, height: 1.68, stage: "angel", carries: "nothing: arms open, wings open", colors: { robe: "#f5f2ea", wing: "#f3efe4", gold: "#d9ab3a", hair: "#9a6e32", skin: "#e8c3a0" } },
];

// ---------------------------------------------------------------------------------------------
// Bethlehem, the palms, the rocks and shrubs
// ---------------------------------------------------------------------------------------------

export interface HouseSpec {
  x: number;
  z: number;
  w: number;
  d: number;
  h: number;
  roof: "flat" | "dome";
  wall: string;
  /** Windows on the front wall: across (0..1), up (0..1), lit. */
  windows: { u: number; v: number; lit: boolean }[];
  door: boolean;
}

/** Bethlehem on the hilltop against the back wall: big plain shapes only (it is far behind the glass). */
export const BETHLEHEM: HouseSpec[] = [
  { x: -2.75, z: -6.35, w: 1.25, d: 1.0, h: 0.95, roof: "flat", wall: "#77736c", windows: [{ u: 0.3, v: 0.62, lit: false }], door: true },
  { x: -1.45, z: -7.05, w: 1.05, d: 0.9, h: 1.4, roof: "flat", wall: "#7e7a72", windows: [{ u: 0.5, v: 0.72, lit: true }, { u: 0.5, v: 0.35, lit: false }], door: false },
  { x: -0.05, z: -6.55, w: 1.35, d: 1.2, h: 1.0, roof: "dome", wall: "#7a766e", windows: [{ u: 0.5, v: 0.55, lit: true }], door: true },
  { x: 1.3, z: -7.0, w: 1.1, d: 1.0, h: 0.85, roof: "flat", wall: "#737069", windows: [{ u: 0.68, v: 0.55, lit: true }], door: true },
  { x: 2.6, z: -7.25, w: 1.0, d: 0.9, h: 1.15, roof: "flat", wall: "#7c7870", windows: [{ u: 0.5, v: 0.68, lit: false }], door: false },
  { x: -1.75, z: -5.95, w: 0.8, d: 0.7, h: 0.62, roof: "flat", wall: "#6e6b65", windows: [], door: true },
];
export const DOME = { color: "#736f68", radius: 0.5 } as const;

/**
 * Night haze: far back the scene sinks into the deep blue, so Bethlehem sits behind the lit hill
 * face (its windows stay warm). From z0 (none) to z1 (full): the star's light on a surface falls
 * to (1 - starCut) and a little blue (linear) is added.
 */
export const HAZE = { z0: -5.4, z1: -6.4, starCut: 0.78, blue: [0.014, 0.024, 0.06] as V3 } as const;
/* Bethlehem's houses and palms take the whole haze whatever their depth, so all sit back alike (N15); the ground by its depth. */

export interface PalmSpec { x: number; z: number; h: number; lean: number }
export const PALMS: PalmSpec[] = [
  { x: -3.2, z: -5.75, h: 1.9, lean: 0.25 },
  { x: 1.95, z: -5.85, h: 1.65, lean: -0.2 },
];

export interface RockSpec { x: number; z: number; r: number; squash: number; color: string }
export const ROCKS: RockSpec[] = [
  { x: -1.3, z: -3.25, r: 0.26, squash: 0.55, color: "#7d7262" },
  { x: 0.62, z: -2.72, r: 0.22, squash: 0.6, color: "#807464" },
  { x: -2.6, z: -4.05, r: 0.3, squash: 0.6, color: "#776c5d" },
  { x: 0.25, z: -3.3, r: 0.28, squash: 0.6, color: "#7a6f60" },
  { x: -1.75, z: -4.75, r: 0.24, squash: 0.6, color: "#776c5d" },
];

export interface ShrubSpec { x: number; z: number; r: number }
export const SHRUBS: ShrubSpec[] = [
  { x: -1.75, z: -2.7, r: 0.26 },
  { x: 0.5, z: -3.3, r: 0.24 },
  { x: -3.25, z: -3.6, r: 0.28 },
];

/** Olive trees on the hillside's face, either side of the angel: a trunk and a round grey-green crown. */
export interface OliveSpec { x: number; z: number; h: number; r: number }
export const OLIVES: OliveSpec[] = [
  { x: -3.0, z: -3.3, h: 0.75, r: 0.45 },
  { x: 0.55, z: -3.85, h: 0.6, r: 0.38 },
];

export const SAND = { base: "#9a8462", rock: "#776957", path: "#d6bb8a", step: "#b0976e", floor: "#5f4b37", straw: "#c7a24f" } as const;

// ---------------------------------------------------------------------------------------------
// What moves over the staying loop (repeats exactly; whole numbers of everything a loop)
// ---------------------------------------------------------------------------------------------

export const MOTION = {
  /** The star turns by one point's spacing a loop (1/8 turn: it closes by its symmetry) and swells twice. */
  starTurns: 1 / STAR.points,
  starSwells: 2,
  starSwellK: 0.045,
  /** The star's light rises and falls with its swell, a little. */
  starLightK: 0.06,
  /** The lantern and the manger's glow breathe slowly. */
  lanternBreaths: 2,
  lanternK: 0.12,
  mangerBreaths: 1,
  mangerK: 0.14,
  /** The angel rises and sinks once (cm), its wings beat slowly twice (deg). */
  angelBobs: 1,
  angelBobCm: 0.09,
  wingBeats: 2,
  wingDeg: 7,
  /** One sheep lowers its head to graze and lifts it again, once (deg). */
  grazeDeg: 36,
  /** The donkey's ear flicks once: when (phase), for how long (phase), how far (deg). */
  earAt: 0.6,
  earSpan: 0.07,
  earDeg: 30,
  /** Bethlehem's windows twinkle slowly, once each, at their own phases. */
  windowTwinkles: 1,
  windowK: 0.32,
} as const;

export interface MotionState {
  /** The star's turn about its own axis (rad) and its size (1 at rest). */
  starAngle: number;
  starScale: number;
  /** The star's light on everything (1 at rest). */
  starLight: number;
  /** The star's own brightness, its faces and its glows (today the same as its light). */
  starSelf: number;
  lantern: number;
  manger: number;
  /** cm up. */
  angelLift: number;
  /** rad, each wing up (mirrored). */
  wing: number;
  /** rad, the grazing sheep's head down. */
  graze: number;
  /** rad, the donkey's ear back. */
  ear: number;
}

const TAU = Math.PI * 2;

/**
 * Everything that moves at loop phase `ph` (0 <= ph < 1). The shader in nativity.ts mirrors it.
 * With a layout's light pass (`LightPass`), the star stands still and flickers instead of turning
 * and swelling.
 */
export function motionAt(ph: number, light: LightPass | null = null): MotionState {
  const swell = Math.sin(TAU * MOTION.starSwells * ph);
  const e = (ph - MOTION.earAt) / MOTION.earSpan;
  const f = light ? flickerAt(light.flicker, ph) : 0;
  return {
    starAngle: light ? 0 : TAU * MOTION.starTurns * ph,
    starScale: light ? 1 : 1 + MOTION.starSwellK * swell,
    starLight: light ? 1 + light.flicker.light * f : 1 + MOTION.starLightK * swell,
    starSelf: light ? 1 + light.flicker.self * f : 1 + MOTION.starLightK * swell,
    lantern: 1 + MOTION.lanternK * Math.sin(TAU * MOTION.lanternBreaths * ph + 0.9),
    manger: 1 + MOTION.mangerK * Math.sin(TAU * MOTION.mangerBreaths * ph + 2.1),
    angelLift: MOTION.angelBobCm * Math.sin(TAU * MOTION.angelBobs * ph),
    wing: ((MOTION.wingDeg * Math.PI) / 180) * Math.sin(TAU * MOTION.wingBeats * ph),
    graze: ((MOTION.grazeDeg * Math.PI) / 180) * 0.5 * (1 - Math.cos(TAU * ph)),
    ear: e > 0 && e < 1 ? ((MOTION.earDeg * Math.PI) / 180) * Math.sin(Math.PI * e) ** 2 : 0,
  };
}

/** A window's twinkle (0.68..1) at phase ph, with its own offset. */
export function windowTwinkle(ph: number, offset: number): number {
  return 1 - MOTION.windowK * (0.5 + 0.5 * Math.sin(TAU * (MOTION.windowTwinkles * ph + offset)));
}

// ---------------------------------------------------------------------------------------------
// The light pass (the depth version; the owner, 17 Dec): the star still and flickering, the angel
// glowing with a light that goes with her, and every source lighting the shelf (L6b)
// ---------------------------------------------------------------------------------------------

/** A glow round part of a figure: its half-size (cm) and colour (linear, added after the screen's gamma). */
export interface GlowSpot { size: number; color: V3 }

export interface StarFlicker {
  /** Whole numbers of cycles a loop (so the loop closes), their weights and phases (turns): a few unrelated ones, so no rhythm can be counted. */
  cycles: readonly number[];
  weights: readonly number[];
  phases: readonly number[];
  /** How far either way the star's own brightness goes (its faces and glows), and its light on everything (a little less). */
  self: number;
  light: number;
}

export interface LightPass {
  flicker: StarFlicker;
  /** A second, wide and faint glow round the star's close one (it fades before the window's edges, tested). */
  starWide: GlowSpot;
  /**
   * The star's close glow's colour (today's 0.17, 0.155, 0.11), and how bright its darkest faces are
   * against its brightest (today's 0.4): in the side views it stands before a lit book, so a little
   * less close glow and lighter dark faces keep it the brightest thing there, and faceted.
   */
  starClose: V3;
  starFaceFloor: number;
  /**
   * The angel's own glow: soft spots just behind her head, her wings and her body, so her outline
   * glows (strongest at the head and wings) and nothing is drawn over her; how far behind her
   * (cm, along the eye's line); and how much of her own colour she gives off (lit from within).
   */
  angelGlow: { head: GlowSpot; wings: GlowSpot; body: GlowSpot; behind: number; inner: number };
  /**
   * Her light on the scene below her, computed as she moves (no shadows but the stable's roof,
   * which keeps it off the Holy Family under it): its colour and strength (linear), its soft
   * distance (cm, as the bake's lights), and where it is in her (a fraction of her height).
   */
  angelLight: { color: V3; r0: number; at: number };
  /**
   * The lights on the unchanged shelf (three's point lights, falling with the square of the
   * distance): the star's, the angel's (it goes with her), the lantern's, the Child's, and
   * Bethlehem's windows' (one warm light just in front of the town). The star's and the town's
   * also fade smoothly to nothing by a reach (cm; three's `distance`): the back wall, 11 cm
   * behind the star, gets a soft pool behind it rather than an even wash that would lift the whole
   * night, and the town's light stays on the wall round it.
   */
  shelf: { star: number; starReach: number; angel: number; lantern: number; manger: number; town: number; townReach: number; townPos: V3 };
}

const flickerNorm = new WeakMap<StarFlicker, number>();
/**
 * The star's flicker at loop phase ph, -1..1: a sum of slow sines, whole numbers of cycles a loop,
 * scaled so its largest swing over the loop is exactly 1. Closes the loop by construction.
 */
export function flickerAt(F: StarFlicker, ph: number): number {
  const raw = (p: number) => F.cycles.reduce((s, n, i) => s + F.weights[i]! * Math.sin(TAU * (n * p + F.phases[i]!)), 0);
  let norm = flickerNorm.get(F);
  if (norm === undefined) {
    norm = 0;
    for (let i = 0; i < 4096; i++) norm = Math.max(norm, Math.abs(raw(i / 4096)));
    flickerNorm.set(F, norm);
  }
  return raw(ph) / norm;
}

// ---------------------------------------------------------------------------------------------
// Arriving and leaving: the order of the story (PLAN-nativity.md)
// ---------------------------------------------------------------------------------------------

/**
 * When each group comes in as `grow` goes 0 to 1 during the arrival (and goes, 1 to 0, during the
 * leaving, so the leaving is the arrival in reverse): the star first, its light landing on the
 * empty board; the hillside and Bethlehem; the stable; then the ox and donkey, Mary and Joseph,
 * the Child (the manger's glow comes on), the angel, the shepherds and sheep, the wise men last.
 */
export const ARRIVAL: Record<Stage | "lantern" | "mangerGlow", [number, number]> = {
  star: [0.0, 0.14],
  hill: [0.1, 0.3],
  bethlehem: [0.2, 0.34],
  stable: [0.3, 0.42],
  animals: [0.41, 0.5],
  family: [0.49, 0.58],
  lantern: [0.54, 0.62],
  child: [0.57, 0.65],
  mangerGlow: [0.61, 0.7],
  angel: [0.66, 0.76],
  shepherds: [0.74, 0.84],
  kings: [0.83, 0.95],
};

/**
 * Leaving is the arrival in reverse but for one change (N17): the Child, Mary and Joseph leave
 * together, the manger's glow and the lantern going with them, before the ox and the donkey; so
 * no one is left at an empty crib.
 */
export const LEAVING: Record<Stage | "lantern" | "mangerGlow", [number, number]> = {
  ...ARRIVAL,
  family: [0.53, 0.64],
  child: [0.53, 0.64],
  mangerGlow: [0.53, 0.64],
  lantern: [0.53, 0.64],
};

/** How far a group is in at `grow` (0..1), arriving (or, with `leaving`, leaving). */
export function stageIn(stage: keyof typeof ARRIVAL, grow: number, leaving = false): number {
  const [a, b] = (leaving ? LEAVING : ARRIVAL)[stage];
  return smoothstep(a, b, grow);
}

export interface NativityView {
  /** Time on the loop's clock, s (0 at the start of the staying loop). */
  loopT: number;
  /** 0 nothing, 1 everything in (ARRIVAL). */
  grow: number;
  /** Anything to draw at all (false: the empty shelf exactly). */
  shown: boolean;
  part: "arriving" | "staying" | "leaving" | "gone";
}

/**
 * The view at scene time t: arriving over [0, A), staying over [A, A + T), leaving over
 * [A + T, A + T + L), then gone. The take's first and last few frames are the empty shelf, still;
 * the arrival is complete a moment before the loop starts, and the leaving starts from the loop's
 * first picture. With A = L = 0 the scene simply stays.
 */
export function nativityViewAt(t: number, arriveS: number, loopS: number, leaveS: number): NativityView {
  const clamp = (x: number) => Math.min(1, Math.max(0, x));
  if (arriveS <= 0 && leaveS <= 0) return { loopT: t, grow: 1, shown: true, part: "staying" };
  const A = arriveS;
  if (t < A) {
    const grow = clamp((t / A - 0.04) / 0.9);
    return { loopT: t - A, grow, shown: grow > 0, part: "arriving" };
  }
  if (t < A + loopS || leaveS <= 0) return { loopT: t - A, grow: 1, shown: true, part: "staying" };
  const v = (t - A - loopS) / leaveS;
  if (v >= 1) return { loopT: t - A, grow: 0, shown: false, part: "gone" };
  const grow = 1 - clamp((v - 0.04) / 0.88);
  return { loopT: t - A, grow, shown: grow > 0, part: "leaving" };
}

// ---------------------------------------------------------------------------------------------
// The bounds the plan sets (checked by the tests against the layout)
// ---------------------------------------------------------------------------------------------

/** Nothing in front of the glass may reach the outer fifth of the window on either side. */
export const FRONT_X_LIMIT = HALF_W - WINDOW.width / 5;
/** A figure stands at least this far from a book wall (its widest part). */
export const WALL_GAP = 0.4;

/** The centre view's eye: the window seen at 14 degrees (config.ts), its distance from the glass and height, cm. */
export const EYE = { distance: (0.5 * WINDOW.height) / Math.tan((7 * Math.PI) / 180), y: WINDOW.height / 2 } as const;

/** Where a point appears on the glass from the centre view (x, y in cm on the window). */
export function centreView(p: V3): [number, number] {
  const k = EYE.distance / (EYE.distance - p[2]);
  return [p[0] * k, EYE.y + (p[1] - EYE.y) * k];
}

/** The Go's views: 66 across its 54 degree cone (the saved calibration), view 0 seen from the left. */
export const VIEWS = { count: 66, coneDeg: 54 } as const;
/** How far to the side view v's eye is, cm (the library: distance * tan(cone * ((v + 0.5) / n - 0.5))). */
export function viewEye(v: number): number {
  return EYE.distance * Math.tan(((VIEWS.coneDeg * Math.PI) / 180) * ((v + 0.5) / VIEWS.count - 0.5));
}
/** Where a point appears on the glass from view v (the views differ only sideways; the window stays put). */
export function seenFrom(p: V3, v: number): [number, number] {
  const c = viewEye(v);
  const k = EYE.distance / (EYE.distance - p[2]);
  return [c + (p[0] - c) * k, EYE.y + (p[1] - EYE.y) * k];
}

// ---------------------------------------------------------------------------------------------
// The layouts: today's, and the depth version (PLAN-nativity.md, "The depth pass")
// ---------------------------------------------------------------------------------------------

/** The stable: as STABLE, standing on ground `ground` cm above the board (its parts are built from there up). */
export interface StableSpec {
  x0: number; x1: number; zFront: number; zBack: number; eave: number; ridge: number; post: number;
  thatch: number; overhangSide: number; overhangFront: number; overhangBack: number; floor: number;
  /** The height of the ground it stands on (today 0, the board); the manger, the lantern and the straw are measured from it too. */
  ground: number;
  /** How much larger than today's its small parts are drawn (beams, planks, side walls, the manger's boards, the lantern's frame): 1 when absent. */
  detail?: number;
}
export interface StrawHeapSpec { x: number; z: number; rx: number; rz: number; top: number; z1: number }
export interface MangerSpec { x: number; z: number; length: number; width: number; rim: number; hay: number }
export interface ChildSpec { x: number; y: number; z: number; length: number; tipDeg: number; headR: number }
export interface LanternSpec { x: number; y: number; z: number; w: number; h: number }
export interface StarSpec { x: number; y: number; z: number; outer: number; inner: number; depth: number; points: number; /** Its glow's half-size, cm. */ glow: number }
export interface LightsSpec {
  star: { pos: V3; color: V3; r0: number; range: number; soft: number; samples: number };
  lantern: { pos: V3; color: V3; r0: number; range: number };
  manger: { pos: V3; color: V3; r0: number; range: number };
  sky: V3;
  ground: V3;
  /** The star's own point light on the unchanged shelf (three's intensity). */
  shelfStar: number;
}
export interface HazeSpec { z0: number; z1: number; starCut: number; blue: V3 }

/**
 * The tongue of rock that comes out of the scene in front of the glass (the depth version only):
 * along its middle, from its root in the stable's rise to its tip, each point (z, x of its middle,
 * its half-width, the height of its top), cm. Its underside lies on the window's bottom line
 * (FRONT_BOTTOM), where no view sees it; its sides fall to it.
 */
export interface TongueSpec {
  pts: readonly (readonly [number, number, number, number])[];
}

/** Where everything stands. The figures' shapes, the motion and the bake are the same in every layout. */
export interface NativityLayout {
  depth: NativityDepth;
  hill: HillSpec;
  levels: readonly Level[];
  path: readonly [number, number, number?][];
  pathCut: { level: number; blend: number };
  stable: StableSpec;
  /** In stable coordinates (from its ground). Null: none. */
  strawHeap: StrawHeapSpec | null;
  tongue: TongueSpec | null;
  /** The manger and the lantern in stable coordinates (from its ground); the Child, the figures and the lights in the world's. */
  manger: MangerSpec;
  child: ChildSpec;
  lantern: LanternSpec;
  star: StarSpec;
  lights: LightsSpec;
  figures: readonly FigureSpec[];
  bethlehem: readonly HouseSpec[];
  palms: readonly PalmSpec[];
  rocks: readonly RockSpec[];
  shrubs: readonly ShrubSpec[];
  olives: readonly OliveSpec[];
  haze: HazeSpec;
  /** The angel's round over the loop (AngelSweep); null: it hovers in place, as today. */
  angelSweep: AngelSweep | null;
  /** Which modelled figures this layout uses when the address does not say (figureParams.ts). */
  modelled: Partial<FigureChoice>;
  /** The light pass (LightPass); null: today's light (the star turning and swelling, its and the lantern's light on the shelf). */
  light: LightPass | null;
}

/** Today's scene, in the daily programme: the constants above, unchanged. */
export const TODAY: NativityLayout = {
  depth: "today",
  hill: HILL,
  levels: LEVELS,
  path: PATH,
  pathCut: PATH_CUT,
  stable: { ...STABLE, ground: 0 },
  strawHeap: STRAW_HEAP,
  tongue: null,
  manger: MANGER,
  child: CHILD,
  lantern: LANTERN,
  star: { ...STAR, glow: 2.0 },
  lights: { ...LIGHTS, shelfStar: 38 },
  figures: FIGURES,
  bethlehem: BETHLEHEM,
  palms: PALMS,
  rocks: ROCKS,
  shrubs: SHRUBS,
  olives: OLIVES,
  haze: HAZE,
  angelSweep: null,
  modelled: {},
  light: null,
};

/** The tongue's shape (pure): its middle, half-width and top along it, and its top's height at any point. */
export interface Tongue {
  z0: number;
  z1: number;
  centreAt(z: number): number;
  halfWidthAt(z: number): number;
  /** Its top along the middle. */
  ridgeAt(z: number): number;
  /** Its underside (the window's bottom line in front of the glass, plus a hair). */
  bottomAt(z: number): number;
  /** Across: 1 over its flat middle, falling to 0 at its edges (u from -1 to 1). */
  across(u: number): number;
  /** The top's height at (x, z), or null off the tongue. */
  topAt(x: number, z: number): number | null;
}
export function makeTongue(T: TongueSpec): Tongue {
  const zs = T.pts.map((p) => p[0]);
  const cx = monotoneCubic(T.pts.map((p) => [p[0], p[1]] as [number, number]));
  const hw = monotoneCubic(T.pts.map((p) => [p[0], p[2]] as [number, number]));
  const top = monotoneCubic(T.pts.map((p) => [p[0], p[3]] as [number, number]));
  const bottomAt = (z: number) => FRONT_BOTTOM.k * Math.max(0, z) + FRONT_BOTTOM.margin + 0.004;
  const across = (u: number) => 1 - smoothstep(0.62, 1, Math.abs(u));
  const t: Tongue = {
    z0: zs[0]!,
    z1: zs[zs.length - 1]!,
    centreAt: cx,
    halfWidthAt: hw,
    ridgeAt: top,
    bottomAt,
    across,
    topAt(x, z) {
      if (z < t.z0 || z > t.z1) return null;
      const u = (x - cx(z)) / Math.max(1e-6, hw(z));
      if (Math.abs(u) > 1) return null;
      const b = bottomAt(z);
      return b + (top(z) - b) * across(u);
    },
  };
  return t;
}

/**
 * The depth version, brought forward (the owner, 17 Dec: "bring like the whole scene forward until
 * the edge of the barn is touching the front of the screen"): no rise and no tongue; the stable
 * stands at the window's foot with its front posts against the glass, it and the Holy Family drawn
 * CLOSE.k times today's size about the stable's front middle (moved to x CLOSE.mid), the Child, Mary
 * and Joseph near its front, where the Go is sharpest. Everything behind comes forward with it,
 * keeping the gaps between the layers.
 */
const CLOSE = { k: 1.2, mid: -0.1 } as const;
/** A point of today's stable (x, z from its front middle; y from its ground) where it is in the close version. */
const closeX = (x: number) => CLOSE.mid + (x - STABLE_MID_X) * CLOSE.k;
const CLOSE_STABLE: StableSpec = {
  x0: closeX(STABLE.x0),
  x1: closeX(STABLE.x1),
  // the front posts' front faces on the glass
  zFront: -(STABLE.post * CLOSE.k) / 2,
  zBack: -(STABLE.post * CLOSE.k) / 2 - (STABLE.zFront - STABLE.zBack) * CLOSE.k,
  eave: STABLE.eave * CLOSE.k,
  ridge: STABLE.ridge * CLOSE.k,
  post: STABLE.post * CLOSE.k,
  thatch: STABLE.thatch * CLOSE.k,
  overhangSide: STABLE.overhangSide * CLOSE.k,
  // the thatch's front edge 0.06 in front of the glass, its ridge beam's end under 0.1
  overhangFront: 0.14,
  overhangBack: STABLE.overhangBack * CLOSE.k,
  floor: STABLE.floor * CLOSE.k,
  ground: 0,
  detail: CLOSE.k,
};
/** The manger brought to the stable's front half, the Child on it a little before its middle. */
const CLOSE_MANGER: MangerSpec = { x: closeX(MANGER.x), z: -0.62, length: MANGER.length * CLOSE.k, width: MANGER.width * CLOSE.k, rim: MANGER.rim * CLOSE.k, hay: MANGER.hay * CLOSE.k };
const CLOSE_CHILD: ChildSpec = { ...CHILD, x: closeX(CHILD.x), y: CHILD.y * CLOSE.k, z: CLOSE_MANGER.z + (CHILD.z - MANGER.z) * CLOSE.k };
/** The lantern on the right front post, hung low enough to light Joseph's bowed face (the third pass's 1.45 high, scaled). */
const CLOSE_LANTERN: LanternSpec = { x: closeX(1.32), y: 1.45 * CLOSE.k, z: CLOSE_STABLE.zFront, w: LANTERN.w * CLOSE.k, h: LANTERN.h * CLOSE.k };
const CLOSE_FLOOR = CLOSE_STABLE.floor;

/** How much stronger than today's the lantern and the Child's glow light the stable in the depth version. */
const WARM = { lantern: 1.6, manger: 1.5 } as const;
const scale3 = (v: V3, k: number): V3 => [v[0] * k, v[1] * k, v[2] * k];
// the star in the middle, 3.1 cm in front (the owner, 17 Dec: still things no farther out than
// about +3; at +4.2 it read a bit soft) and 9.6 high, so that its light still passes under the
// stable's front beam onto the Child; its glow today's size again: it fades before the window's edge
const DEPTH_STAR: StarSpec = { ...STAR, x: 0.0, y: 9.6, z: 3.1, glow: 2.0 };

/**
 * The depth version's light (the owner, 17 Dec; LightPass): the star still, flickering slowly and
 * unevenly about 13 % either way (its light on everything 9 %); a wide faint glow round its close
 * one; the angel glowing warm white with a light that goes with her; every source on the shelf.
 */
const DEPTH_LIGHT: LightPass = {
  // odd and even numbers of cycles mixed, so the loop's second half is not the first upside down
  flicker: { cycles: [3, 4, 7, 11], weights: [0.38, 0.3, 0.2, 0.12], phases: [0.0, 0.29, 0.63, 0.41], self: 0.13, light: 0.09 },
  starWide: { size: 2.8, color: [0.03, 0.027, 0.019] },
  starClose: [0.13, 0.119, 0.084],
  starFaceFloor: 0.55,
  angelGlow: {
    head: { size: 0.7, color: [0.05, 0.045, 0.034] },
    wings: { size: 1.2, color: [0.04, 0.036, 0.027] },
    body: { size: 1.1, color: [0.025, 0.023, 0.017] },
    behind: 0.25,
    inner: 0.18,
  },
  angelLight: { color: [1.8, 1.64, 1.36], r0: 2.0, at: 0.6 },
  shelf: { star: 300, starReach: 14, angel: 120, lantern: 6, manger: 2, town: 0.8, townReach: 4, townPos: [0.4, 7.7, -5.75] },
};

/**
 * The ridges behind the stable (crests, cm): the near one beside the stable about 1.6 back (two
 * hillocks for the standing shepherd and the second wise man), low and behind the stable's back
 * wall between them; the middle one about 3.2 back; Bethlehem's hill in two steps, a shoulder about
 * 4.6 back and the town's hilltop from about 5.2 back to the wall. Each overlaps the one behind it.
 */
const DEPTH_MOUNDS: Mound[] = [
  {
    crestZ: [[-3.8, -1.75], [-3.0, -1.75], [-2.45, -2.3], [-1.2, -2.45], [0.3, -2.4], [1.6, -2.35], [2.35, -2.3], [2.95, -1.95], [3.8, -1.95]],
    // at the left lower than the third pass's (1.9 against 2.25): the near ridge is now only a
    // centimetre behind the kneeling shepherd, and a taller one stood up as a cliff (high enough that
    // the standing shepherd's head and shoulders clear the roof's edge); at the right as high as
    // before, a little farther back, so the second wise man stands above the first's crown
    crestY: [[-3.8, 2.0], [-3.0, 1.9], [-2.4, 1.7], [-1.7, 1.3], [-1.0, 1.05], [0.2, 0.95], [1.3, 1.15], [1.9, 1.5], [2.5, 2.0], [3.0, 2.15], [3.8, 2.2]],
    front: 0.95,
    back: 0.6,
  },
  {
    crestZ: [[-3.8, -3.1], [-2.2, -3.3], [-0.6, -3.15], [0.9, -3.35], [2.4, -3.1], [3.8, -3.2]],
    crestY: [[-3.8, 4.7], [-2.6, 4.55], [-1.4, 4.2], [-0.2, 3.95], [0.9, 3.7], [1.9, 3.95], [2.9, 4.35], [3.8, 4.5]],
    front: 0.95,
    back: 0.85,
  },
  // Bethlehem's hill in two steps: a shoulder below the town (a bench the path runs along, olives
  // on it), then the hilltop the town stands on
  {
    crestZ: [[-3.8, -4.6], [-2.0, -4.75], [-0.4, -4.55], [1.2, -4.7], [3.8, -4.55]],
    crestY: [[-3.8, 4.9], [-2.6, 5.15], [-1.3, 4.85], [0.0, 5.05], [1.4, 4.8], [2.6, 5.0], [3.8, 4.85]],
    front: 0.7,
    back: 0.55,
    flat: 0.35,
  },
  {
    crestZ: [[-3.8, -6.15], [-2.0, -6.4], [-0.3, -6.25], [1.4, -6.45], [3.8, -6.15]],
    crestY: [[-3.8, 6.55], [-2.7, 6.95], [-1.4, 6.75], [-0.2, 6.9], [1.2, 7.0], [2.4, 6.8], [3.8, 6.5]],
    front: 1.9,
    back: 2.0,
    flat: 0.6,
  },
];

/** The levels the side figures stand on in the depth version (none overlapping another, nor the stable's: tested). */
const DEPTH_LEVELS: Level[] = [
  { id: "left-front", x0: -3.68, x1: -2.58, z0: -1.1, z1: -0.04, y: 0.03 },
  { id: "left-ridge", x0: -3.3, x1: -2.7, z0: -2.0, z1: -1.5, y: 1.85 },
  { id: "left-far", x0: -3.0, x1: -2.2, z0: -3.5, z1: -3.0, y: 4.5 },
  { id: "right-front", x0: 2.38, x1: 3.68, z0: -1.1, z1: -0.04, y: 0.03 },
  { id: "right-ridge", x0: 2.6, x1: 3.2, z0: -2.2, z1: -1.7, y: 2.1 },
  { id: "right-far", x0: 0.0, x1: 1.75, z0: -5.48, z1: -5.1, y: 6.96 },
];

/**
 * The depth version (`nativityDepth=full`): near, middle and far layers with empty space between
 * them. In front of the glass the star (+3.1 cm) and the angel going round over the stable (+0.8
 * to +2.8); the stable, larger than today's, its front on the glass; behind, the hill broken into
 * ridges with valleys between them (DEPTH_MOUNDS), the shepherds and the wise men spread over them;
 * Bethlehem's hill by the back wall.
 */
export const FULL_DEPTH: NativityLayout = {
  depth: "full",
  hill: {
    zFront: -0.12,
    // the valleys' floor: level by the stable, rising gently to the back wall
    pts: [[-0.12, 0.03], [-1.3, 0.04], [-2.6, 0.45], [-4.3, 1.75], [BACK_Z, 3.0]],
    bank: 0.35,
    bankReach: 0.4,
    left: { inner: 3.0, outer: 3.5, pts: [[-0.12, 0], [BACK_Z, 0]] },
    right: { inner: 3.0, innerBack: 3.0, backFrom: -1.6, backTo: -2.7, outer: 3.5, pts: [[-0.12, 0], [BACK_Z, 0]] },
    mounds: DEPTH_MOUNDS,
    rock: [3.2, 6.5],
    // the path a quarter of the way to its own pale colour: about 1.25 times the sand beside it (N14)
    pathTone: { shade: 1.0, mix: 0.25, band: 0.15 },
  },
  levels: DEPTH_LEVELS,
  // one way from the town's gate to the stable's corner, all down the right side: in turns down the
  // face of the town's hill and across its shoulder, into the valley (out of sight behind the middle
  // ridge), over the middle ridge, down past the wise man with frankincense on the near ridge, beside
  // the stable to its front corner
  path: [
    [0.55, -5.45, 6.96], [1.6, -5.3], [2.55, -5.1], [1.7, -4.85], [1.05, -4.65], [1.9, -4.5], [2.7, -4.25],
    [2.3, -3.95], [1.6, -3.75], [1.75, -3.2], [2.15, -2.75], [2.45, -2.35], [2.6, -1.95], [2.6, -1.55], [2.6, -1.0], [2.5, -0.35],
  ],
  // the path barely cut into the hill: it is a worn track drawn on it (pathTone.band)
  pathCut: { level: 0.05, blend: 0.12 },
  stable: CLOSE_STABLE,
  strawHeap: null,
  tongue: null,
  manger: CLOSE_MANGER,
  child: CLOSE_CHILD,
  lantern: CLOSE_LANTERN,
  star: DEPTH_STAR,
  lights: {
    ...LIGHTS,
    star: { ...LIGHTS.star, pos: [DEPTH_STAR.x, DEPTH_STAR.y, DEPTH_STAR.z], r0: 7.0 },
    // the star shines into the stable from the front, so the lantern and the Child's glow are
    // stronger than today's, to keep the stable the warm heart of the picture; they reach as far
    // into the larger stable as today's do into theirs
    lantern: { ...LIGHTS.lantern, pos: [CLOSE_LANTERN.x, CLOSE_LANTERN.y - 0.02 * CLOSE.k, CLOSE_LANTERN.z], color: scale3(LIGHTS.lantern.color, WARM.lantern), r0: LIGHTS.lantern.r0 * CLOSE.k, range: LIGHTS.lantern.range * CLOSE.k },
    manger: { ...LIGHTS.manger, pos: [CLOSE_CHILD.x, CLOSE_CHILD.y + 0.24 * CLOSE.k, CLOSE_CHILD.z + 0.1 * CLOSE.k], color: scale3(LIGHTS.manger.color, WARM.manger), r0: LIGHTS.manger.r0 * CLOSE.k, range: LIGHTS.manger.range * CLOSE.k },
    shelfStar: 38,
  },
  figures: FIGURES.map((f): FigureSpec => {
    const at = (p: Partial<FigureSpec>): FigureSpec => {
      const g: FigureSpec = { ...f, ...p };
      if (p.level) delete g.y;
      if (p.y !== undefined) delete g.level;
      return g;
    };
    const k = CLOSE.k;
    switch (f.id) {
      // the Holy Family near the stable's front, as large as the stable; Mary's robe cream rather
      // than white (it is lit from the front by the star here)
      case "mary": return at({ x: closeX(f.x), z: -0.45, y: CLOSE_FLOOR, scale: k, colors: { ...f.colors, robe: "#e3cfa4" } });
      case "joseph": return at({ x: closeX(f.x), z: -0.62, y: CLOSE_FLOOR, scale: k });
      case "child": return at({ x: CLOSE_CHILD.x, z: CLOSE_CHILD.z, y: CLOSE_CHILD.y, scale: k });
      // the ox and the donkey close behind them, their muzzles over the manger (N1); the ox turned
      // 6 degrees back, so its muzzle stays clear of Meshy's Child in the middle views
      case "ox": return at({ x: closeX(f.x), z: CLOSE_MANGER.z + (f.z - MANGER.z) * k, y: CLOSE_FLOOR, face: 96, scale: k });
      case "donkey": return at({ x: closeX(f.x), z: CLOSE_MANGER.z + (f.z - MANGER.z) * k, y: CLOSE_FLOOR, scale: k });
      // the lamb and a sheep either side of the kneeling shepherd at the left, a sheep by the
      // stable's right post before the first wise man: none before the stable, side by side in the
      // middle view, turned a little toward the viewer so they fit the strips beside the stable
      case "lamb": return at({ x: -3.44, z: -0.36, level: "left-front", face: 10 });
      case "shepherd-kneeling": return at({ x: -3.1, z: -0.75, level: "left-front", face: 25, lift: 3, backdrop: true });
      case "sheep-a": return at({ x: -2.7, z: -0.36, level: "left-front", face: 25 });
      case "sheep-c": return at({ x: 2.5, z: -0.36, level: "right-front", face: -20 });
      case "shepherd-standing": return at({ x: -2.97, z: -1.75, level: "left-ridge", face: 30, lift: 3, backdrop: true });
      case "sheep-b": return at({ x: -2.6, z: -3.25, level: "left-far", face: 20 });
      // the wise men in file: one at the stable, one on the near ridge, one with the camel on Bethlehem's hill
      case "king-gold": return at({ x: 3.18, z: -0.6, level: "right-front", face: -45, lift: 3, backdrop: true });
      case "king-frankincense": return at({ x: 2.82, z: -1.95, level: "right-ridge", face: -40, lift: 3, backdrop: true });
      // the third wise man and the camel setting out from the town's gate, at the head of the path,
      // drawn at half size beside the town's small houses, so they read as far away
      case "king-myrrh": return at({ x: 1.4, z: -5.3, level: "right-far", face: 55, scale: 0.5 });
      case "camel": return at({ x: 0.45, z: -5.33, level: "right-far", face: 70, scale: 0.5 });
      // in the middle of its round (angelSweep), over the stable and clear of its roof; a baked
      // shadow could not follow it, so it casts none
      case "angel": return at({ x: -0.1, z: 1.8, y: 4.5, face: 0, shadow: "none" });
      default: return f;
    }
  }),
  // the town on its hilltop, the houses behind its front edge, left to the third wise man and the camel
  // (the lit window behind the third wise man dark, and one lit in the next house to the right instead, so none shines past his jar)
  bethlehem: BETHLEHEM.map((h, i) => ({ ...h, z: [-6.2, -6.45, -6.3, -6.4, -6.5, -5.7][i]!, ...(i === 5 ? { x: -2.0 } : {}), ...(i === 3 ? { windows: [{ u: 0.68, v: 0.55, lit: false }] } : {}), ...(i === 4 ? { windows: [{ u: 0.5, v: 0.68, lit: true }] } : {}) })),
  palms: [{ x: -3.15, z: -5.55, h: 1.9, lean: 0.25 }, { x: 2.8, z: -5.6, h: 1.65, lean: -0.2 }],
  rocks: [
    // on Bethlehem's hill: its upper face and its lower face
    { x: -2.6, z: -5.1, r: 0.3, squash: 0.55, color: "#776c5d" },
    { x: -0.4, z: -5.15, r: 0.24, squash: 0.6, color: "#7a6f60" },
    { x: 2.85, z: -4.35, r: 0.28, squash: 0.6, color: "#776c5d" },
    { x: -2.0, z: -2.6, r: 0.24, squash: 0.6, color: "#7d7262" },
    { x: 1.95, z: -2.55, r: 0.22, squash: 0.6, color: "#807464" },
    { x: -1.6, z: -3.35, r: 0.28, squash: 0.6, color: "#776c5d" },
    { x: 2.0, z: -3.3, r: 0.26, squash: 0.6, color: "#7a6f60" },
  ],
  shrubs: [
    { x: -3.35, z: -2.05, r: 0.24 },
    { x: 3.3, z: -2.0, r: 0.24 },
    { x: 3.0, z: -3.35, r: 0.26 },
  ],
  olives: [
    { x: -1.0, z: -3.3, h: 0.7, r: 0.42 },
    { x: 0.6, z: -3.45, h: 0.6, r: 0.38 },
    // on the shoulder below the town
    { x: -3.0, z: -4.85, h: 0.6, r: 0.36 },
    { x: 2.0, z: -4.8, h: 0.55, r: 0.34 },
  ],
  haze: { z0: -2.0, z1: -9.0, starCut: 0.38, blue: HAZE.blue },
  // once round in the loop, from +0.8 out to +2.8 and back, 1 cm across, rising and sinking 0.12
  angelSweep: { reachZ: 1.0, reachX: 0.5, rise: 0.12, turnDeg: 8, leanDeg: 4 },
  // Meshy's cast, as `figures=meshy` gives it
  modelled: Object.fromEntries(FIGURE_IDS.filter((id) => !NOT_IN_MESHY_SET.includes(id)).map((id) => [id, "meshy"])),
  light: DEPTH_LIGHT,
};

/**
 * The angel's slow round over the staying loop (the depth version, the owner on 17 Dec: "the angel
 * going slowly forward and backward in a slight sweeping motion"): from its nearest, `centre.z -
 * reachZ`, out to `centre.z + reachZ` and back, on a flat curved path `2 reachX` wide across,
 * rising and sinking `rise`, turning `turnDeg` toward where it goes and leaning `leanDeg` into the
 * curve. Once round an ellipse at an even pace of its angle: it is slowest at the two ends and
 * never stops. `centre` is where it is built (and its light baked).
 */
export interface AngelSweep {
  reachZ: number;
  reachX: number;
  rise: number;
  turnDeg: number;
  leanDeg: number;
}
export interface AngelPose {
  /** Its move from where it is built, cm. */
  move: V3;
  /** Its turn about its own middle (row-major 3 x 3): turning (y), leaning forward or back (x), sideways (z). */
  rot: number[];
  yawDeg: number;
  pitchDeg: number;
  rollDeg: number;
}
/** The angel's pose at loop phase `ph` (0 <= ph < 1): at 0 it is at its nearest, moving toward +x. */
export function angelSweepAt(S: AngelSweep, ph: number): AngelPose {
  const t = TAU * ph, c = Math.cos(t), s = Math.sin(t);
  const yawDeg = S.turnDeg * c, pitchDeg = S.leanDeg * c, rollDeg = S.leanDeg * s;
  const r = (d: number) => (d * Math.PI) / 180;
  const cy = Math.cos(r(yawDeg)), sy = Math.sin(r(yawDeg)), cx = Math.cos(r(pitchDeg)), sx = Math.sin(r(pitchDeg)), cz = Math.cos(r(rollDeg)), sz = Math.sin(r(rollDeg));
  // turn about y (local +z toward +x), then lean about x (up toward +z), then about z (up toward -x)
  const Ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy], Rx = [1, 0, 0, 0, cx, -sx, 0, sx, cx], Rz = [cz, -sz, 0, sz, cz, 0, 0, 0, 1];
  const mul3 = (a: number[], b: number[]) => [0, 1, 2].flatMap((i) => [0, 1, 2].map((j) => a[i * 3]! * b[j]! + a[i * 3 + 1]! * b[3 + j]! + a[i * 3 + 2]! * b[6 + j]!));
  return { move: [S.reachX * s, S.rise * s, -S.reachZ * c], rot: mul3(Ry, mul3(Rx, Rz)), yawDeg, pitchDeg, rollDeg };
}

/** The layout a page asks for. */
export function layoutFor(depth: NativityDepth | undefined): NativityLayout {
  return depth === "full" ? FULL_DEPTH : TODAY;
}
