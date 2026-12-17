/**
 * The temperatures' sky on clear, partly cloudy and cloudy days (PLAN-depth.md, "View by view", 5;
 * the orchestrator's brief of 17 Dec 2026): one small soft cloud in front at the side and two far
 * back, drifting slowly, so the day's weather is in layers. High and low must read first, so every
 * cloud stays above the high number (from every view) and is dim beside it. Pure parts only; drawn in
 * `weather.ts` (one draw call). Used with `pair` and `beam=full` (the programme's temperatures).
 *
 * Each cloud is a few soft puffs; it drifts sideways and its puffs swell a little, each a whole
 * number of times a turn, so the staying clip closes exactly.
 */
import { WINDOW } from "./globeLayout";
import { EYE, viewEye, VIEWS } from "./nativityLayout";

const TAU = Math.PI * 2;

export interface Cloud {
  layer: "front" | "back";
  /** Its middle (cm). */
  x: number;
  y: number;
  z: number;
  /** Its puffs: offset across and up from its middle, radius (cm). */
  puffs: readonly (readonly [number, number, number])[];
  /** Drift across: amplitude (cm), whole cycles a turn, phase (rad). */
  amp: number;
  cycles: number;
  phase: number;
  /** How bright (share of the cloud's colour). */
  light: number;
}

/** On a clear day the clouds are this much brighter, white over the sun-warmed wall (on a cloudy day grey). */
export const CLOUD_CLEAR_LIGHT = 1.6;

/** Each puff is this much wider than tall. */
export const CLOUD_ASPECT = 1.3;

/** The pair's top (cm): the high number's top, the same every day (weatherLayout.ts pairSlotsY, layout A). */
export const PAIR_TOP = 11.53;

export const CLOUDS3: readonly Cloud[] = [
  {
    // in front, at the left, above the high number: small and soft
    // a flat bottom, a rounded top
    layer: "front", x: -1.15, y: 12.14, z: 2.0,
    puffs: [[-0.42, -0.12, 0.24], [-0.12, 0.0, 0.34], [0.25, -0.04, 0.3], [0.52, -0.14, 0.22], [0.05, -0.12, 0.24]],
    amp: 0.22, cycles: 1, phase: 0.4, light: 0.38,
  },
  {
    // far back at the right, high up: larger (it is far), dim
    layer: "back", x: 1.35, y: 13.25, z: -6.8,
    puffs: [[-0.75, -0.2, 0.42], [-0.3, 0.0, 0.6], [0.3, -0.06, 0.55], [0.85, -0.2, 0.42], [0.05, -0.2, 0.42]],
    amp: 0.4, cycles: 1, phase: 2.1, light: 0.2,
  },
  {
    // farther back at the left, mostly above the window's top: only its lower edge shows
    layer: "back", x: -2.0, y: 13.6, z: -7.5,
    puffs: [[-0.6, -0.16, 0.44], [-0.1, 0.02, 0.6], [0.5, -0.08, 0.5], [0.1, -0.2, 0.44]],
    amp: 0.35, cycles: 1, phase: 4.4, light: 0.16,
  },
];

/**
 * Which clouds a day has (the orchestrator, 17 Dec 2026: a clear day with three clouds, two grey, read
 * as cloudy): clear, only the small white one in front (the sun's warm light on the wood and the books
 * says the rest); partly cloudy, that one and the nearer one behind, made light; cloudy, all three, grey.
 */
export type CloudKind = "clear" | "partly" | "cloudy";
export function cloudsFor(kind: CloudKind): Cloud[] {
  const [front, back1, back2] = CLOUDS3 as [Cloud, Cloud, Cloud];
  if (kind === "clear") return [front];
  if (kind === "partly") return [front, { ...back1, light: PARTLY_BACK_LIGHT }];
  return [front, back1, back2];
}
/** Partly cloudy's cloud behind: light, not grey (still dimmer than the one in front). */
export const PARTLY_BACK_LIGHT = 0.3;

/** Where a cloud's middle is at shader time tS (it drifts across and back once a turn, or `cycles` times). */
export function cloudAt(c: Cloud, tS: number, turnS: number): { x: number; y: number; z: number } {
  return { x: c.x + c.amp * Math.sin(TAU * c.cycles * (tS / turnS) + c.phase), y: c.y, z: c.z };
}

/** A puff's radius at shader time tS: it swells a little, its own time, twice a turn. Mirrors CLOUD_VERT. */
export function puffRadius(c: Cloud, i: number, tS: number, turnS: number): number {
  return c.puffs[i]![2] * (1 + 0.06 * Math.sin(TAU * 2 * (tS / turnS) + 1.7 * i + c.phase));
}

/** Where a point appears on the glass from view v (cm). */
function seen(x: number, y: number, z: number, v: number): [number, number, number] {
  const c = viewEye(v);
  const k = EYE.distance / (EYE.distance - z);
  return [c + (x - c) * k, EYE.y + (y - EYE.y) * k, k];
}

/** The front cloud's extent as seen from every view at a moment: whole inside the window, and wholly above the pair. */
export function frontCloudFits(c: Cloud, tS: number, turnS: number): { inside: boolean; abovePair: boolean } {
  const m = cloudAt(c, tS, turnS);
  let inside = true, abovePair = true;
  c.puffs.forEach(([dx, dy], i) => {
    const r = puffRadius(c, i, tS, turnS);
    for (const v of [0, VIEWS.count - 1]) {
      const [X, Y, k] = seen(m.x + dx, m.y + dy, m.z, v);
      const R = r * k;
      if (Math.abs(X) + R * CLOUD_ASPECT > WINDOW.width / 2 || Y + R > WINDOW.height - 0.123 * m.z || Y - R < 0) inside = false;
      if (Y - R < PAIR_TOP + 0.05) abovePair = false;
    }
  });
  return { inside, abovePair };
}
