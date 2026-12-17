/**
 * The countdown's fourth take (PLAN-countdown.md, 17 Dec 2026; the owner: "we need to have more
 * depth being used. So like snowflakes, maybe deeper out of the screen, and then perhaps snowflakes
 * like farther in that are more subtle and dark in the background ... I don't know if it's just
 * because it's like perfectly symmetrical, but it feels not incredibly 3D"). Pure parts only (no
 * WebGL); the drawing is in `weather.ts`. Used with `count` and `tree=beam` (the tree), and `snow=1`
 * (the snow); without them nothing here is drawn.
 *
 * - **The snow in three layers with gaps,** one draw call: 4 small soft flakes in front of the glass
 *   (+1.5 to +3.4 cm, half as bright as those round the number, at most 3 at once, beside the number and the tree and never across them from the middle views, each fading in and out with its whole disc
 *   inside the window from every view); 5 round the number (take 3's,
 *   at its `snowDepth`); 16 small dark ones behind (-2.5 to -7.5), a quiet curtain over the whole
 *   width, falling slower to the eye. Each moves a whole number of times a turn, or swaps places with
 *   its twin, so the staying clip closes exactly.
 * - **A tree that changes as it turns:** separate uneven boughs on each tier with gaps that show its
 *   dark inside, a dark core, light from one fixed side (the tree turns under it), baubles among the
 *   lights at the bough tips, and one garland winding down round it out of sight behind.
 *
 * Units are the page's: cm, the glass at z = 0 (minus is behind it), the board at y = 0. The tree is
 * written in its own units (`refH` tall, its foot at 0, its axis at x = z = 0, facing +z).
 */
import { WINDOW } from "./globeLayout";
import { EYE, VIEWS, viewEye } from "./nativityLayout";
import { BEAM_TREE, COUNT_SNOW, countdownSnow, FULL_BEAM, seededRandom, smoothstep } from "./weatherLayout";

const TAU = Math.PI * 2;
const fract = (x: number) => x - Math.floor(x);
export const HALF_W = WINDOW.width / 2;

// ---------------------------------------------------------------------------------------------
// What stays inside the window from every view (as the lively village's livelyLayout.ts)
// ---------------------------------------------------------------------------------------------

/** Whether a disc of radius r round p (facing the eye, as a sprite does) is inside the window from every view, with a margin. */
export function discInside(p: readonly [number, number, number], r: number, margin = 0): boolean {
  const k = EYE.distance / (EYE.distance - p[2]);
  const R = r * k + margin;
  for (const c of [viewEye(0), viewEye(VIEWS.count - 1)]) {
    const X = c + (p[0] - c) * k;
    const Y = EYE.y + (p[1] - EYE.y) * k;
    if (Math.abs(X) + R > HALF_W || Y - R < 0 || Y + R > WINDOW.height) return false;
  }
  return true;
}

/** The half-width allowed at depth z (in front) for a point to stay inside the window from every view, cm. */
export function frontHalfWidth(z: number): number {
  const k = EYE.distance / (EYE.distance - z);
  return (HALF_W - Math.abs(viewEye(0)) * (k - 1)) / k;
}

// ---------------------------------------------------------------------------------------------
// The snow
// ---------------------------------------------------------------------------------------------

export type SnowLayer = "front" | "middle" | "back";

/** One flake, as the shader draws it (SNOW_VERT in weather.ts mirrors `flakeAt`). */
export interface Flake {
  layer: SnowLayer;
  /** Where it falls (the middle of its sway), cm, and its disc's radius. */
  x: number;
  z: number;
  radius: number;
  /** Its fall, from yTop to yBot, `falls` times a turn (0.5: once in two turns, with a twin half a fall behind). */
  yTop: number;
  yBot: number;
  falls: number;
  /** Where in its fall it is at the turn's start (0..1). */
  phase: number;
  /** It fades in over the first `fadeIn` of its fall and out over the last `fadeOut`. */
  fadeIn: number;
  fadeOut: number;
  /** It shows only between yLo and yHi, fading over `edgeFade` cm inside them (the front flakes: their whole disc inside the window). */
  yLo: number;
  yHi: number;
  edgeFade: number;
  /** A slow sideways sway: amplitude (cm), whole cycles a turn, phase (rad). */
  amp: number;
  cycles: number;
  swayPhase: number;
  /** Its look: 0 a six-armed crystal, 1 a soft disc; `glow` the faint ring round it (0 none); its colour, linear, light included. */
  soft: number;
  glow: number;
  tint: "pale" | "dark";
  light: number;
  /** Its arms' turn in its own plane (rad). */
  spin: number;
  /**
   * Behind (the fifth take): it tumbles, whole turns a turn about an axis in its own plane, so its
   * outline narrows and widens (0: it does not); its arms also turn, `spinTurns` whole turns a turn;
   * and how much of the number's blue it catches as it passes near it (0..1).
   */
  tumble: number;
  tumblePhase: number;
  spinTurns: number;
  catchLight: number;
}

/**
 * The snow's numbers. Front: hand-placed (depth, across, sway), every point of each flake's seen
 * fall inside the window from every view. Back (the fifth take; the owner, 17 Dec: "the snow in the
 * background feels oddly flat"): about two dozen spread over the whole depth behind the glass, each
 * showing its depth: the near ones three times the size of the far ones, brighter, faster to the eye;
 * the near half six-armed crystals tumbling slowly, the far half soft dots; each catches the number's
 * blue as it passes near it.
 */
export const SNOW3 = {
  front: {
    /** z, x, sway amplitude, sway cycles a turn */
    /**
     * z, x, sway amplitude, sway cycles a turn, where in its fall at the turn's start, and where it
     * shows: "full" the whole height (the two near ones, in the side columns, beside the number and
     * the tree), "low" only under the tree's foot, beside the narrow foot of the beam (the farther
     * ones, now and then, over the dark).
     */
    flakes: [
      [1.5, -2.58, 0.04, 1, 0.1, "full"],
      [1.55, 2.57, 0.04, 1, 0.55, "full"],
      [2.6, 1.95, 0.05, 1, 0.3, "low"],
      [3.0, -1.7, 0.05, 1, 0.8, "low"],
    ] as readonly (readonly [number, number, number, number, number, "full" | "low"])[],
    /** The disc's radius at depth z: a little larger nearer the viewer (the owner, 17 Dec, of the village's: "almost too big or distracting"). */
    radius: (z: number) => 0.18 + 0.015 * z,
    /** Fall speed, cm/s (faster to the eye than the middle's 0.5: nearer). */
    speed: 0.95,
    /** Where a "low" one shows: from the window's bottom up to under the tree's foot (cm). */
    lowTop: 3.2,
    soft: 0.85,
    glow: 0.35,
    /** About half as bright as the flakes round the number: never brighter than what is shown. */
    light: 0.5,
    /** Fading over this many cm inside the part where it shows, and the margin kept from the window's edges. */
    edgeFade: 0.9,
    margin: 0.12,
  },
  middle: { count: 5 },
  back: {
    count: 24,
    zNear: -1.5,
    zFar: -7.5,
    /** Across, inside the books (cm from the middle, the radius included). */
    halfWidth: 3.3,
    /** No two closer across than this (cm): no column the eye can find. */
    minApart: 0.18,
    /**
     * Radius, light (share of the dark blue-grey) and fall speed (cm/s) at the nearest and the farthest;
     * between, by depth (geometric). The deeper the LARGER (the owner, 17 Dec: "the snow in the back
     * still looks really flat ... squashed like a pancake"): a thing at -7.5 moves about 5 pixels from
     * one view to the next and an eye on the Go sees a few neighbouring views at once, so a small deep
     * flake is seen as a wide low smear. Each is at least four times its own shift per view across
     * (`backFlakeRule`), dimmer and softer the deeper.
     */
    radius: [0.12, 0.27] as readonly number[],
    light: [0.34, 0.09] as readonly number[],
    speed: [0.9, 0.45] as readonly number[],
    /** Each varies by up to this share about its depth's. */
    jitter: 0.1,
    /** Nearer than this, a six-armed crystal turning slowly in its own plane; farther, a soft disc, softer the deeper. None tilts. */
    crystalTo: -3.0,
    /** The disc's extra softness at -3 and at -7.5 (SNOW_FRAG: `soft` above 1). */
    softness: [0.25, 1.0] as readonly number[],
    /** The soft ring round each, as round the flakes in front. */
    glow: 0.35,
    /** Sway (cm, near to far) and how much of the number's blue they catch. */
    amp: [0.12, 0.04] as readonly number[],
    catchLight: 1,
    /** The top of every fall's possible start (cm), and how far below the board it may end. */
    yTop: 13.9,
    yBotMin: -0.7,
    seed: 0xbac7,
  },
} as const;

/** The middle layer (take 3's flakes, fewer), at `depth` (snowDepth) as before. */
function middleFlakes(depth: number | undefined): Flake[] {
  return countdownSnow(depth, SNOW3.middle.count).map((f) => ({
    layer: "middle" as const,
    x: f.x,
    z: f.z,
    radius: f.radius,
    yTop: COUNT_SNOW.topY,
    yBot: FULL_BEAM.topY,
    falls: f.falls,
    phase: f.phase,
    fadeIn: 0.12,
    fadeOut: 0.15,
    yLo: -99,
    yHi: 99,
    edgeFade: 1,
    amp: f.amp,
    cycles: f.cycles,
    swayPhase: f.swayPhase,
    soft: 0,
    glow: 1,
    tint: "pale" as const,
    light: f.light,
    spin: f.spin,
    tumble: 0,
    tumblePhase: 0,
    spinTurns: 0,
    catchLight: 0,
  }));
}

function frontFlakes(): Flake[] {
  const F = SNOW3.front;
  return F.flakes.map(([z, x, amp, cycles, phase, band], i) => {
    const r = F.radius(z);
    const k = EYE.distance / (EYE.distance - z);
    // what is seen: the whole disc inside the window from every view, with a margin (W4); a "low" one only under the tree
    const yHi = band === "low" ? F.lowTop - r * k : WINDOW.height - 0.123 * z - (r + F.margin) * k - 0.3;
    const yLo = 0.123 * z + (r + F.margin) * k + 0.6;
    const span = F.speed * 14;
    // its unseen part split above and below the window (a "low" one's fall is the same length, centred on the window)
    const full = WINDOW.height - 0.123 * z - (r + F.margin) * k - 0.3;
    const yTop = full + (span - (full - yLo)) / 2;
    return {
      layer: "front" as const, x, z, radius: r, yTop, yBot: yTop - span, falls: 1, phase, fadeIn: 0, fadeOut: 0,
      yLo, yHi, edgeFade: F.edgeFade, amp, cycles, swayPhase: i * 2.3, soft: F.soft, glow: F.glow, tint: "pale" as const, light: F.light, spin: i * 0.37,
      tumble: 0, tumblePhase: 0, spinTurns: 0, catchLight: 0,
    };
  });
}

/** A value at depth z behind the glass between its nearest [0] and farthest [1] (geometric, so each step back shrinks it by the same share). */
export function byDepth(range: readonly number[], z: number): number {
  const B = SNOW3.back;
  const u = (z - B.zNear) / (B.zFar - B.zNear);
  return range[0]! * (range[1]! / range[0]!) ** u;
}

function backFlakes(): Flake[] {
  const B = SNOW3.back;
  const rand = seededRandom(B.seed);
  const out: Flake[] = [];
  const xs: number[] = [];
  for (let i = 0; i < B.count; i++) {
    // depths spread over the whole range, each its own (stratified, jittered): no two layers alike
    const z = B.zNear + (B.zFar - B.zNear) * ((i + 0.15 + 0.7 * rand()) / B.count);
    const j = () => 1 + B.jitter * (2 * rand() - 1);
    // (never under 4.2 times its own shift per view across: backFlakeRule)
    const rule = backFlakeRule(z, 1);
    const radius = Math.max(byDepth(B.radius, z) * j(), (4.2 * rule.shiftPerView) / rule.across);
    const light = byDepth(B.light, z) * j();
    const speed = byDepth(B.speed, z) * j();
    // across: anywhere inside the books, never in line with another (no column)
    let x = 0;
    for (let tries = 0; tries < 200; tries++) {
      x = (2 * rand() - 1) * (B.halfWidth - radius);
      if (xs.every((o) => Math.abs(o - x) >= B.minApart)) break;
    }
    xs.push(x);
    // one fall a turn: its length is its speed over the turn; a long one runs the whole height, a short one starts anywhere above and fades in and out
    const span = speed * 14;
    const room = B.yTop - B.yBotMin;
    const yTop = span >= room ? B.yTop : B.yBotMin + span + (room - span) * rand();
    const fade = span >= room ? 0.05 : 0.22;
    const crystal = z > B.crystalTo;
    const soft = crystal ? 0 : 1 + B.softness[0]! + (B.softness[1]! - B.softness[0]!) * ((B.crystalTo - z) / (B.crystalTo - B.zFar));
    out.push({
      layer: "back", x, z, radius, yTop, yBot: yTop - span, falls: 1, phase: rand(), fadeIn: fade, fadeOut: fade,
      yLo: -99, yHi: 99, edgeFade: 1,
      amp: byDepth(B.amp, z) * j(), cycles: 1 + Math.floor(rand() * 2), swayPhase: TAU * rand(),
      soft, glow: B.glow, tint: "dark", light, spin: TAU * rand(),
      // (the same random draws as before, so every flake keeps its place and fall)
      tumble: (rand(), 0), tumblePhase: 0, spinTurns: crystal ? (rand() < 0.5 ? 1 : -1) : 0, catchLight: B.catchLight,
    });
  }
  return out;
}

/**
 * The temperatures' snow day (the orchestrator, 17 Dec 2026: the 85 old flakes crossed the numbers):
 * the countdown's snow in depth without its middle layer (which would cross the pair). Behind, two of
 * every three of the countdown's 24 from -1.5 to -7.5; in front, three small soft ones low beside the beam's foot, under
 * the low number, each falling twice a turn through just the part where it shows (its whole disc
 * inside the window from every view) and fading at its ends.
 */
export const PAIR_SNOW_FRONT = {
  /** z, x, sway amplitude, where in its fall at the turn's start */
  flakes: [
    [1.6, -2.05, 0.05, 0.1],
    [2.3, 1.95, 0.05, 0.45],
    [2.9, -1.55, 0.04, 0.75],
  ] as readonly (readonly [number, number, number, number])[],
  falls: 2,
  fade: 0.14,
} as const;

export function pairSnow(): Flake[] {
  const F = SNOW3.front;
  const P = PAIR_SNOW_FRONT;
  const front = P.flakes.map(([z, x, amp, phase], i) => {
    const r = F.radius(z);
    const k = EYE.distance / (EYE.distance - z);
    const yTop = F.lowTop - r * k;
    const yBot = 0.123 * z + (r + F.margin) * k + 0.6;
    return {
      layer: "front" as const, x, z, radius: r, yTop, yBot, falls: P.falls, phase, fadeIn: P.fade, fadeOut: P.fade,
      yLo: -99, yHi: 99, edgeFade: 1, amp, cycles: 1, swayPhase: i * 2.3, soft: F.soft, glow: F.glow, tint: "pale" as const, light: F.light, spin: i * 0.37,
      tumble: 0, tumblePhase: 0, spinTurns: 0, catchLight: 0,
    };
  });
  // two of every three of the countdown's flakes behind (16, still spread over the whole depth): with all
  // 24 the take where the pair is edge-on cost 104.3 Mbit/s; with 16, 98.5 (the Go's limit is 110)
  return [...front, ...backFlakes().filter((_, i) => i % 3 !== 2)];
}

/** Every flake of the countdown's snow: front, middle (at `depth`, snowDepth), back. */
export function countdownSnow3(depth?: number): Flake[] {
  return [...frontFlakes(), ...middleFlakes(depth), ...backFlakes()];
}

/** Where a flake is at shader time tS (s, the hologram's clock) and how much of it shows (0..1). */
export function flakeAt(f: Flake, tS: number, turnS: number): { x: number; y: number; z: number; alpha: number } {
  const p = tS / turnS;
  const u = fract(f.phase + f.falls * p);
  const y = f.yTop - u * (f.yTop - f.yBot);
  const inOut = (f.fadeIn > 0 ? smoothstep(0, f.fadeIn, u) : 1) * (f.fadeOut > 0 ? 1 - smoothstep(1 - f.fadeOut, 1, u) : 1);
  const edge = (1 - smoothstep(f.yHi - f.edgeFade, f.yHi, y)) * smoothstep(f.yLo, f.yLo + f.edgeFade, y);
  return { x: f.x + f.amp * Math.sin(TAU * f.cycles * p + f.swayPhase), y, z: f.z, alpha: inOut * edge };
}

/** A flake's look at shader time tS: its arms' turn (rad) and how wide its outline is as it tumbles (1 face-on; at least 0.18). Mirrors SNOW_VERT. */
export function flakeLookAt(f: Flake, tS: number, turnS: number): { spin: number; width: number } {
  const p = tS / turnS;
  return { spin: f.spin + TAU * f.spinTurns * p, width: f.tumble > 0 ? Math.max(Math.abs(Math.cos(TAU * f.tumble * p + f.tumblePhase)), 0.18) : 1 };
}

/**
 * A flake behind at depth z: how far it moves on the glass from one view to the next (cm), and how
 * wide it is drawn there (cm): the owner's flat snow (17 Dec) asks the second to be at least four
 * times the first.
 */
export function backFlakeRule(z: number, radius: number): { shiftPerView: number; across: number } {
  const k = EYE.distance / (EYE.distance - z);
  const perView = Math.abs(viewEye(1) - viewEye(0));
  return { shiftPerView: perView * Math.abs(1 - k), across: 2 * radius * k };
}

/** How much of the number's blue a flake catches at distance d (cm) from the number's middle: SNOW_CATCH. */
export const SNOW_CATCH = { strength: 0.55, reach: 2.2 } as const;
export function catchAt(d: number): number {
  return SNOW_CATCH.strength / (1 + (d / SNOW_CATCH.reach) ** 2);
}

// ---------------------------------------------------------------------------------------------
// The tree
// ---------------------------------------------------------------------------------------------

export type V3 = [number, number, number];

/**
 * The tree, written for a tree `refH` tall (BEAM_TREE's tiers, so the same size, place and height):
 * each tier of separate boughs of uneven length, droop and width with gaps between them, a dark
 * core inside, a small leader at the top under the (unchanged, front-facing) star.
 */
export const TREE4 = {
  refH: BEAM_TREE.refH,
  tiers: BEAM_TREE.tiers,
  /** Boughs on each tier, bottom first (7 to 9). */
  boughs: [9, 8, 8, 7] as readonly number[],
  /** A bough's length against its tier's radius, its droop (the tip below the tier's foot, share of the tier's height), its width (share of its angular room). */
  length: [0.76, 1.06] as readonly number[],
  droop: [-0.06, 0.2] as readonly number[],
  width: [0.4, 0.64] as readonly number[],
  /** How far round each bough may stand from an even spacing (share of the spacing). */
  jitter: 0.22,
  /** The dark core's radius on each tier (share of the tier's radius) and its light. */
  core: 0.42,
  coreShade: 0.3,
  /** The leader at the top: radius, from, to (ref units). */
  leader: [0.13, 2.35, 2.86] as readonly number[],
  /** The light falls from this side (world, unit vector: from the left, a little above and in front) and stays put while the tree turns. */
  lightFrom: [-0.93, 0.3, 0.2] as readonly number[],
  /** How much light a face gets that is turned away from it (the room's, and the beam's from below). */
  ambient: 0.18,
  baubles: 7,
  baubleR: 0.085,
  /** The garland: turns round the tree, from near the top down to the bottom tier, how far out from the boughs' envelope, its thickness. */
  garland: { turns: 1.75, yTop: 2.5, yBot: 0.5, out: 0.02, r: 0.035, startAngle: 0.6 },
  /** The lights at the bough tips (the count per tier, bottom first, as BEAM_TREE's 14), and how far beyond the tip. */
  lightsPerTier: BEAM_TREE.lightsPerTier,
  lightOut: 0.07,
  seed: 0x7e4b,
} as const;

/** The unit vector the tree's light comes from. */
export function treeLightDir(): V3 {
  const [x, y, z] = TREE4.lightFrom as readonly number[];
  const n = Math.hypot(x!, y!, z!);
  return [x! / n, y! / n, z! / n];
}

export interface Bough {
  tier: number;
  /** Round the trunk (rad, 0 toward +z, the front), and its tip's distance out and height. */
  angle: number;
  length: number;
  tipY: number;
  /** Its root's top and bottom heights at the trunk, its width at its broadest (cm across, ref units), its light. */
  rootTop: number;
  rootBot: number;
  width: number;
  shade: number;
}

/** The boughs (the same every run). */
export function treeBoughs(): Bough[] {
  const rand = seededRandom(TREE4.seed);
  const out: Bough[] = [];
  TREE4.tiers.forEach(([R, H, foot], t) => {
    const n = TREE4.boughs[t]!;
    const turn = rand();
    for (let i = 0; i < n; i++) {
      const angle = TAU * (turn + (i + TREE4.jitter * (2 * rand() - 1)) / n);
      const length = R * (TREE4.length[0]! + (TREE4.length[1]! - TREE4.length[0]!) * rand());
      const droop = TREE4.droop[0]! + (TREE4.droop[1]! - TREE4.droop[0]!) * rand();
      const widthShare = TREE4.width[0]! + (TREE4.width[1]! - TREE4.width[0]!) * rand();
      out.push({
        tier: t,
        angle,
        length,
        tipY: foot - droop * H,
        rootTop: foot + H * (0.86 + 0.08 * rand()),
        rootBot: foot + H * 0.42,
        width: widthShare * (TAU / n) * 0.62 * length,
        shade: 0.88 + 0.2 * rand(),
      });
    }
  });
  return out;
}

/** A point at `out` cm along a bough's direction and height y (ref units). */
function along(b: Bough, out: number, y: number, side = 0): V3 {
  const s = Math.sin(b.angle), c = Math.cos(b.angle);
  // the bough's own frame: out along (s, c) in x and z, sideways along (c, -s)
  return [s * out + c * side, y, c * out - s * side];
}

/** A bough's tip (ref units). */
export function boughTip(b: Bough): V3 {
  return along(b, b.length, b.tipY);
}

/**
 * A bough as triangles (ref units), each with its own light share (1 at the tip, darker toward the
 * trunk, its underside darker still): a drooping wedge with a ridge on top, broadest at about 0.62 of
 * its length. Every triangle wound so that its front faces outward.
 */
export function boughTriangles(b: Bough): { p: [V3, V3, V3]; shade: [number, number, number] }[] {
  const L = b.length;
  const s = 0.62;
  const rootTop = along(b, 0.05, b.rootTop);
  const rootBot = along(b, 0.05, b.rootBot);
  const tip = along(b, L, b.tipY);
  const ridgeY = b.rootTop + (b.tipY - b.rootTop) * s;
  const sideY = ridgeY - 0.24 * (b.rootTop - b.rootBot);
  const sideL = along(b, s * L, sideY, -b.width / 2);
  const sideR = along(b, s * L, sideY, b.width / 2);
  const keel = along(b, 0.55 * L, ridgeY - 0.55 * (b.rootTop - b.rootBot));
  const root = 0.45, mid = 0.85, end = 1, under = 0.5;
  return [
    { p: [rootTop, sideL, tip], shade: [root, mid, end] },
    { p: [rootTop, tip, sideR], shade: [root, end, mid] },
    { p: [sideL, keel, tip], shade: [mid * under, under, end * under] },
    { p: [sideR, tip, keel], shade: [mid * under, end * under, under] },
    { p: [rootBot, keel, sideL], shade: [root * under, under, mid * under] },
    { p: [rootBot, sideR, keel], shade: [root * under, mid * under, under] },
    { p: [rootTop, rootBot, sideL], shade: [root, root * under, mid] },
    { p: [rootTop, sideR, rootBot], shade: [root, mid, root * under] },
  ];
}

/** The lights (ref units): beyond chosen bough tips, BEAM_TREE.lightsPerTier on each tier, spread round it. */
export function treeLights(boughs: Bough[] = treeBoughs()): V3[] {
  const out: V3[] = [];
  TREE4.tiers.forEach((_, t) => {
    const on = boughs.filter((b) => b.tier === t);
    const n = TREE4.lightsPerTier[t]!;
    for (let i = 0; i < n; i++) {
      const b = on[Math.floor(((i + 0.5) * on.length) / n)]!;
      out.push(along(b, b.length + TREE4.lightOut, b.tipY + 0.04));
    }
  });
  return out;
}

/** The baubles (ref units) and their colour (0 red, 1 gold, 2 silver-blue): under the tips of boughs without a light. */
export function treeBaubles(boughs: Bough[] = treeBoughs()): { at: V3; color: number }[] {
  const lit = new Set<Bough>();
  TREE4.tiers.forEach((_, t) => {
    const on = boughs.filter((b) => b.tier === t);
    const n = TREE4.lightsPerTier[t]!;
    for (let i = 0; i < n; i++) lit.add(on[Math.floor(((i + 0.5) * on.length) / n)]!);
  });
  const free = boughs.filter((b) => !lit.has(b) && b.tier < 3);
  const out: { at: V3; color: number }[] = [];
  for (let i = 0; i < TREE4.baubles && free.length; i++) {
    const b = free[Math.floor(((i + 0.3) * free.length) / TREE4.baubles)]!;
    out.push({ at: along(b, 0.86 * b.length, b.tipY - 0.02 - TREE4.baubleR), color: i % 3 });
  }
  return out;
}

/** The boughs' envelope at height y (ref units): the tiers' cones, as BEAM_TREE's. */
export function envelopeAt(y: number): number {
  let r = 0;
  for (const [tr, th, foot] of TREE4.tiers) if (y >= foot && y <= foot + th) r = Math.max(r, tr * (1 - (y - foot) / th));
  return r;
}

/** The garland's path (ref units), `n` points from the top down, winding round the tree. */
export function garlandPath(n = 160): V3[] {
  const G = TREE4.garland;
  const out: V3[] = [];
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    const y = G.yTop + (G.yBot - G.yTop) * u;
    const a = G.startAngle + TAU * G.turns * u;
    // it rests on the boughs, a little inside their outer reach, sagging between them
    const r = 0.86 * envelopeAt(y) + G.out + 0.04 * Math.sin(TAU * 8 * u);
    out.push([r * Math.sin(a), y - 0.03 * Math.abs(Math.sin(TAU * 4 * G.turns * u)), r * Math.cos(a)]);
  }
  return out;
}

/** A point of the tree (ref units) turned by `yawDeg` about its axis (as three's rotation.y). */
export function turnY(p: V3, yawDeg: number): V3 {
  const a = (yawDeg * Math.PI) / 180;
  const c = Math.cos(a), s = Math.sin(a);
  return [p[0] * c + p[2] * s, p[1], -p[0] * s + p[2] * c];
}

// ---------------------------------------------------------------------------------------------
// The hologram's light on the shelf (L6b, the owner 17 Dec: "if the lighting works to like reflect
// off the green book or the red book or the back wall")
// ---------------------------------------------------------------------------------------------

/**
 * The lights the countdown throws on the shelf (three PointLights, fading with what is shown):
 * the number's blue from two points a little in front of and behind its faces (so the face turned to
 * a book lights it a little more), the tree's green and its lights' warmth from the tree. Intensity
 * in three's units for the shelf's Lambert covers (cm, decay 2); tuned on stills to about grey 60 to
 * 90 at the brightest spot on the book beside the number.
 */
export const SHELF_LIGHT = {
  /** The number's light: from the number's middle, `offset` cm along each face's normal; colour (linear) and intensity each. */
  number: { offset: 0.7, color: [0.28, 0.72, 1.0] as readonly number[], intensity: 60 },
  /** The tree's light, from its middle (ref height), green, and the warm lights' share. */
  tree: { atRefY: 1.4, color: [0.25, 0.95, 0.4] as readonly number[], intensity: 24 },
  warm: { atRefY: 1.2, color: [1.0, 0.62, 0.28] as readonly number[], intensity: 15 },
} as const;

/** Where the number's two shelf lights are, its middle at `c`, turned `yawDeg` (its faces' normal is (sin, 0, cos)). */
export function numberLightPositions(c: V3, yawDeg: number): [V3, V3] {
  const a = (yawDeg * Math.PI) / 180;
  const d = SHELF_LIGHT.number.offset;
  const n: V3 = [Math.sin(a) * d, 0, Math.cos(a) * d];
  return [[c[0] + n[0], c[1], c[2] + n[2]], [c[0] - n[0], c[1], c[2] - n[2]]];
}

// ---------------------------------------------------------------------------------------------
// The solid number (the owner, 17 Dec: "it almost feels like the [8] is not spinning, like it has a
// weird center of axis ... it's an 8, so I don't think it needs to transition again")
// ---------------------------------------------------------------------------------------------

/**
 * A number that is its own mirror (8; 0) needs no change of text as it turns: one solid only. Its
 * outline, filled on a raster `MIRROR.px` tall across its ink box (whose middle is the turning axis),
 * against the same flipped left to right: the share of its ink that differs. At most `same` counts as
 * its own mirror.
 */
export const MIRROR = { px: 240, same: 0.05 } as const;

/** The share of a mask's ink (1 = ink) that differs from its left-right mirror, `w` x `h`, rows first. */
export function mirrorMismatchOf(mask: Uint8Array, w: number, h: number): number {
  let ink = 0, differ = 0;
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const a = mask[y * w + x]!;
      ink += a;
      if (a !== mask[y * w + (w - 1 - x)]!) differ++;
    }
  }
  return ink ? differ / (2 * ink) : 0;
}

/**
 * Which of the solid number's texts a view sees (NUMBER_FRAG's SIDED, the same sum): the front text
 * while the eye is on its side of the number's plane, the back text from behind. `eye` and `centre`
 * are (x, z), cm; the front text faces (sin yaw, cos yaw). Each view changes over at its own moment.
 */
export function frontSeenFrom(eye: readonly [number, number], centre: readonly [number, number], yawDeg: number): boolean {
  const a = (yawDeg * Math.PI) / 180;
  return (eye[0] - centre[0]) * Math.sin(a) + (eye[1] - centre[1]) * Math.cos(a) >= 0;
}
