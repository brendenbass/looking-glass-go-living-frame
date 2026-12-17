/**
 * The rain chance in depth (PLAN-depth.md, "View by view", 3; the orchestrator's brief of 17 Dec
 * 2026, from what the owner taught that day: things in front small, few, soft and beside the subject,
 * never across it; depth from many differences behind; what glows lights the shelf). Pure parts only
 * (no WebGL); the drawing is in `weather.ts`. Used with `part=rain` and `beam=full` (the programme's
 * rain chance); its number and its place stay as they are ("fine", the owner).
 *
 * - **In front:** 2 small soft drops at +1.3 and +2.1, falling slowly, always in view, beside the beam and under the number, never
 *   across them from the middle views, each whole inside the window from every view while it shows.
 * - **In the beam:** the six drops as they were (their places and falls), now solid, with a highlight
 *   that moves as the view does.
 * - **Behind:** rain of short streaks over -1.5 to -7.5, each at its own depth, in three sizes: the
 *   nearest third thicker and brighter, the rest quiet, finer, dimmer and slower to the eye the farther
 *   back; catching the number's blue near it. The temperatures use the same on rain days.
 * - Rings where drops reach the board: left out. The board is seen almost edge-on (its whole depth is
 *   about 0.9 cm tall in the picture), so a ring 0.6 cm across would be about 3 pixels tall in a view.
 *
 * Every drop falls a whole number of times a turn, so the staying clip closes exactly.
 */
import { EYE } from "./nativityLayout";
import { discInside } from "./countdownLayout";
import { seededRandom, smoothstep } from "./weatherLayout";

const fract = (x: number) => x - Math.floor(x);

/** One drop or streak as the shaders draw it (DROP3_VERT, RAIN_BACK_VERT in weather.ts mirror `rainAt`). */
export interface RainDrop {
  layer: "front" | "back";
  x: number;
  z: number;
  /** Its fall from yTop to yBot, `falls` whole times a turn, starting `phase` of the way down. */
  yTop: number;
  yBot: number;
  falls: number;
  phase: number;
  /** It fades in over the first `fadeIn` of its fall and out over the last `fadeOut`. */
  fadeIn: number;
  fadeOut: number;
  /** It shows only between yLo and yHi, fading over `edgeFade` cm inside them. */
  yLo: number;
  yHi: number;
  edgeFade: number;
  /** Front: the teardrop's scale against the beam's drops; back: the streak's half-width and half-length (cm). */
  scale: number;
  width: number;
  length: number;
  /** How bright (front: its opacity; back: its share of the dim blue-grey) and how much of the number's blue it catches. */
  light: number;
  catchLight: number;
}

export const RAIN_DEPTH = {
  front: {
    /**
     * The rain chance's: z, x, where in its fall at the turn's start; each falls slowly through the part
     * it may show (under the number, beside the beam's drops) once a turn, so the two are in view at
     * any moment (only one fades at a time, at the ends of its fall).
     */
    drops: [
      [1.3, -2.32, 0.1],
      [2.1, 2.22, 0.6],
    ] as readonly (readonly [number, number, number])[],
    /** The temperatures' on a rain day (the pair fills the window's width): only low, beside the narrow foot of the beam, three falls a turn. */
    lowDrops: [
      [1.6, -2.05, 0.2],
      [2.4, 1.9, 0.7],
    ] as readonly (readonly [number, number, number])[],
    lowFalls: 3,
    /** Their fade at each end of a fall (about half a second of a 4.7 s fall). */
    lowFade: 0.1,
    /** Fading in and out over this share of each fall, at its ends (0.7 s at each end of a 14 s fall). */
    fade: 0.05,
    /** Against the beam's drops (0.56 cm tall). */
    scale: 0.72,
    /** Soft: about two thirds opaque. */
    light: 0.65,
    /** It shows only under the number (whose bottom is at 8.79), down to the window's bottom margin; a low one under `lowTop`. */
    top: 8.45,
    lowTop: 3.6,
    edgeFade: 0.9,
    margin: 0.12,
  },
  back: {
    count: 34,
    zNear: -1.5,
    zFar: -7.5,
    halfWidth: 3.3,
    /** No two closer across than this (cm): no column. */
    minApart: 0.12,
    /**
     * Three sizes, told apart at a view's own size (the orchestrator, 17 Dec: "the rain behind reads as
     * thin scratches, all alike"): the nearest third (to `nearTo`) thicker, longer and brighter
     * streaks with body; the middle and the far ones quiet. Each [half-width, half-length (cm; the
     * width never under the 0.025 cm a view can show), light].
     */
    nearTo: -3.0,
    farFrom: -5.0,
    sizes: {
      near: [0.04, 0.4, 0.5],
      middle: [0.02, 0.24, 0.2],
      far: [0.013, 0.13, 0.075],
    } as Record<"near" | "middle" | "far", readonly number[]>,
    jitter: 0.1,
    /** From above the window to below the board (the board hides the end). */
    yTop: 14.2,
    yBot: -0.6,
    seed: 0x7a1d,
  },
} as const;

/** Which of the three sizes a streak at depth z is. */
export function backClass(z: number): "near" | "middle" | "far" {
  const B = RAIN_DEPTH.back;
  return z >= B.nearTo ? "near" : z >= B.farFrom ? "middle" : "far";
}

/** Whole falls a turn behind: the nearest fall 3 times, the middle 2, the farthest once (faster to the eye nearer). */
export function backFalls(z: number): number {
  const c = backClass(z);
  return c === "near" ? 3 : c === "middle" ? 2 : 1;
}

function frontDrops(beamDropHeight: number, low: boolean): RainDrop[] {
  const F = RAIN_DEPTH.front;
  const h = beamDropHeight * F.scale;
  return (low ? F.lowDrops : F.drops).map(([z, x, phase]) => {
    const k = EYE.distance / (EYE.distance - z);
    // it falls through exactly the part it may show: the whole drop inside the window from every view (W4)
    const yTop = (low ? F.lowTop : F.top) - (h / 2) * k;
    const yBot = 0.123 * z + (h / 2 + F.margin) * k + 0.6;
    return {
      layer: "front" as const, x, z, yTop, yBot, falls: low ? F.lowFalls : 1, phase, fadeIn: low ? F.lowFade : F.fade, fadeOut: low ? F.lowFade : F.fade, yLo: -99, yHi: 99, edgeFade: 1,
      scale: F.scale, width: 0, length: 0, light: F.light, catchLight: 0,
    };
  });
}

function backRain(): RainDrop[] {
  const B = RAIN_DEPTH.back;
  const rand = seededRandom(B.seed);
  const xs: number[] = [];
  const out: RainDrop[] = [];
  for (let i = 0; i < B.count; i++) {
    const z = B.zNear + (B.zFar - B.zNear) * ((i + 0.15 + 0.7 * rand()) / B.count);
    const j = () => 1 + B.jitter * (2 * rand() - 1);
    const [hw, hl, light] = B.sizes[backClass(z)];
    const width = Math.max(0.0125, hw! * j());
    let x = 0;
    for (let t = 0; t < 200; t++) {
      x = (2 * rand() - 1) * (B.halfWidth - width);
      if (xs.every((o) => Math.abs(o - x) >= B.minApart)) break;
    }
    xs.push(x);
    out.push({
      layer: "back", x, z, yTop: B.yTop, yBot: B.yBot, falls: backFalls(z), phase: rand(), fadeIn: 0.03, fadeOut: 0.03,
      yLo: -99, yHi: 99, edgeFade: 1, scale: 0, width, length: hl! * j(), light: light! * j(), catchLight: 1,
    });
  }
  return out;
}

/**
 * The drops in front (their teardrops `beamDropHeight` cm tall at scale 1) and the rain behind: the rain
 * chance's (`low` false: two under its number) or the temperatures' on a rain day (`low`: two beside the
 * beam's foot, under the pair, and every other streak of the same rain behind, all three sizes still
 * there: with all 34 the rain day cost 112 Mbit/s in a 2 s take where the pair is edge-on, over the
 * Go's 110; with half, 101).
 */
export function rainInDepth(beamDropHeight: number, low = false): RainDrop[] {
  const back = backRain();
  return [...frontDrops(beamDropHeight, low), ...(low ? back.filter((_, i) => i % 2 === 0) : back)];
}

/** Where a drop is at shader time tS and how much of it shows (0..1). */
export function rainAt(d: RainDrop, tS: number, turnS: number): { x: number; y: number; z: number; alpha: number } {
  const u = fract(d.phase + (d.falls * tS) / turnS);
  const y = d.yTop - u * (d.yTop - d.yBot);
  const inOut = (d.fadeIn > 0 ? smoothstep(0, d.fadeIn, u) : 1) * (d.fadeOut > 0 ? 1 - smoothstep(1 - d.fadeOut, 1, u) : 1);
  const edge = (1 - smoothstep(d.yHi - d.edgeFade, d.yHi, y)) * smoothstep(d.yLo, d.yLo + d.edgeFade, y);
  return { x: d.x, y, z: d.z, alpha: inOut * edge };
}

/** Whether a front drop (a disc as tall as the teardrop) is whole inside the window from every view. */
export function frontDropInside(d: RainDrop, p: { x: number; y: number; z: number }, beamDropHeight: number): boolean {
  return discInside([p.x, p.y, p.z], (beamDropHeight * d.scale) / 2);
}
