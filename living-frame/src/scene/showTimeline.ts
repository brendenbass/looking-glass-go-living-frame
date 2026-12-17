/**
 * The weather show's hologram timeline (weather show, step 3): the pure part (unit-tested; no
 * three.js). The loop maker's timeline mode (`loops/make-loop.mjs --timeline`) films the whole show
 * as one take on one clock and cuts it into six clips; its script (`weather-show/show-timeline.json`)
 * says, in frames of one show cycle, when the projector rises, when its light comes on, when the
 * number scans in, how it turns, and the way back. This module turns the script's `hologram` part
 * into the hologram's state at any scene time; `weather.ts` draws that state.
 *
 * The cycle repeats: the take steps through whole cycles (the first ones unfilmed, so the cat
 * starts the filmed cycle exactly as it ends it) and every cycle has the same hologram.
 *
 * While the cat is there the projector shows only a small "loading" light: a short low ray at its
 * lens, about a centimetre, pulsing gently. Once the cat has gone the light expands upward into the
 * full cone. The projector may come up parked away from its own place (`park`: beside the cat, on
 * its left, clear of it) and glide there (`glide`) once the cat has gone, before the light expands.
 * The tap button may rise out of the board for the tap and sink back after it (`buttonUp`,
 * `buttonDown`), so it is gone before the projector needs its place.
 *
 * The turn: still before the spin, easing in over `ease` frames so that the number faces the
 * viewer, turning at full speed, exactly when the spin starts; one full turn per `turnS` for a whole
 * number of turns (the weather clip, which repeats); easing out again after it. The ease is the
 * smoothstep velocity curve, so the turn's speed has no corners anywhere.
 */

/** A [from, to) window in frames of the cycle. */
export type FrameWindow = readonly [number, number];

export interface HologramScript {
  /** The projector comes up out of the board. */
  rise: FrameWindow;
  /** The small "loading" light switches on (a few flickers, a short ray shooting up), then pulses gently. */
  loading: FrameWindow;
  /** The light expands upward into the full cone and steadies. */
  expand: FrameWindow;
  /** The number scans in, from the bottom up. */
  digitsOn: FrameWindow;
  /** The weather (for clear: the cast sunlight) fades in. */
  weatherOn: FrameWindow;
  /** Turning at full speed from `from` for `turns` whole turns, easing in and out over `ease` frames either side. */
  spin: { from: number; turns: number; ease: number };
  /** The number scans off, from the top down. */
  digitsOff: FrameWindow;
  weatherOff: FrameWindow;
  /** The full cone closes to a narrow beam again. */
  close: FrameWindow;
  /** The light goes out. */
  lightOff: FrameWindow;
  /** The projector sinks back into the board. */
  sink: FrameWindow;
  /** Where the projector comes up (cm, its centre), when not at its own place; it glides there during `glide`. */
  park?: { x: number; z: number };
  glide?: FrameWindow;
  /** The tap button rises out of the board (absent: always up) and sinks back. */
  buttonUp?: FrameWindow;
  buttonDown?: FrameWindow;
}

export interface ShowTimeline {
  fps: number;
  cycleFrames: number;
  /** Seconds per turn (the hologram's own `turnS`). */
  turnS: number;
  hologram: HologramScript;
}

/** Everything the hologram needs to draw one moment of the show (0..1 unless said otherwise). */
export interface HologramShowState {
  /** How far up the projector is (0: wholly under the board). */
  rise: number;
  /** Its light (lens, beam, glow, the light on the shelf). */
  light: number;
  /** How far up the beam reaches (0..1 of its height). */
  reach: number;
  /** The beam's width: BEAM_NARROW is the narrow beam, 1 the full cone. */
  spread: number;
  /** How much of the number is scanned in (the line moves up as it rises, down as it falls). */
  digits: number;
  /** The weather around it. */
  weather: number;
  /** The number's turn, degrees (0 faces the viewer). */
  yawDeg: number;
  /** A soft ring of light on the board round the projector while it moves through the board. */
  ring: number;
  /** How far the projector has glided from where it was parked to its own place (1: there, or never parked). */
  glide: number;
  /** How far up the tap button is (0: under the board). */
  button: number;
}

/** The narrow beam's width against the full cone's (radius growth). */
export const BEAM_NARROW = 0.18;
/** How far up the "loading" light reaches, as a fraction of the beam's height (about 1 cm). */
export const LOAD_REACH = 0.14;
/** The loading light's gentle pulse: seconds per pulse, and its level between LOAD_PULSE_LOW and 1. */
export const LOAD_PULSE_S = 1.6;
export const LOAD_PULSE_LOW = 0.55;

const WINDOWS = ["rise", "loading", "expand", "digitsOn", "weatherOn", "digitsOff", "weatherOff", "close", "lightOff", "sink"] as const;

function sat(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}
function smoothstep(x: number): number {
  const t = sat(x);
  return t * t * (3 - 2 * t);
}
function smootherstep(x: number): number {
  const t = sat(x);
  return t * t * t * (t * (6 * t - 15) + 10);
}
/** 0 before the window, 1 after it, smooth in between. */
function ramp(w: FrameWindow, f: number, ease: (x: number) => number = smoothstep): number {
  return ease((f - w[0]) / (w[1] - w[0]));
}

/**
 * The light switching on, over u = 0..1 of its window: a few uneven flickers, then steady.
 * Keyframes (u, level), joined smoothly.
 */
export const LIGHT_ON_KEYS: readonly (readonly [number, number])[] = [
  [0, 0], [0.07, 0.75], [0.13, 0.12], [0.22, 0.85], [0.29, 0.4], [0.4, 0.95], [0.48, 0.7], [0.62, 1], [1, 1],
];

export function lightOnLevel(u: number): number {
  if (u <= 0) return 0;
  if (u >= 1) return 1;
  for (let i = 1; i < LIGHT_ON_KEYS.length; i++) {
    const [u1, l1] = LIGHT_ON_KEYS[i]!;
    if (u <= u1) {
      const [u0, l0] = LIGHT_ON_KEYS[i - 1]!;
      return l0 + (l1 - l0) * smoothstep((u - u0) / (u1 - u0));
    }
  }
  return 1;
}

/** The integral of the smoothstep velocity curve from 0 to u (u^3 - u^4 / 2); 1/2 at u = 1. */
function easeIntegral(u: number): number {
  const t = sat(u);
  return t * t * t - (t * t * t * t) / 2;
}

/**
 * The number's yaw (degrees) at cycle frame f: still at -R/2 turns' worth before the ease-in,
 * 0 (facing the viewer, at full speed) at `spin.from`, a whole number of turns at the spin's end
 * (facing the viewer again), then easing out to +R/2's worth.
 */
export function spinYawDeg(spin: HologramScript["spin"], fps: number, turnS: number, f: number): number {
  const w = 360 / (turnS * fps); // degrees per frame at full speed
  const end = spin.from + spin.turns * turnS * fps;
  const R = spin.ease;
  if (f < spin.from) {
    if (R <= 0) return 0;
    const u = (f - (spin.from - R)) / R;
    return w * R * (easeIntegral(u) - 0.5);
  }
  if (f <= end) return w * (f - spin.from);
  if (R <= 0) return w * (end - spin.from);
  const u = (f - end) / R;
  return w * (end - spin.from) + w * R * (sat(u) - easeIntegral(u));
}

/** The hologram's state at scene time `timeS` (s from the take's start; the cycle repeats). */
export function hologramStateAt(tl: ShowTimeline, timeS: number): HologramShowState {
  const raw = timeS * tl.fps;
  // the cycle's frame (a tiny allowance so a whole frame number never falls into the cycle before)
  const f = raw - Math.floor((raw + 1e-6) / tl.cycleFrames) * tl.cycleFrames;
  const h = tl.hologram;
  const up = ramp(h.rise, f, smootherstep) * (1 - ramp(h.sink, f, smootherstep));
  const moving = f >= h.rise[0] && f < h.rise[1] ? 1 : f >= h.sink[0] && f < h.sink[1] ? 1 : 0;
  // the loading light: flickers on, then pulses gently (starting from full, so it joins smoothly)
  const onU = (f - h.loading[0]) / (h.loading[1] - h.loading[0]);
  const pulse = 1 - (1 - LOAD_PULSE_LOW) * 0.5 * (1 - Math.cos((2 * Math.PI * (f - h.loading[1])) / (LOAD_PULSE_S * tl.fps)));
  const loading = onU < 1 ? lightOnLevel(onU) : pulse;
  // then it expands into the full cone (and the cone closes again before the light goes out)
  const e = ramp(h.expand, f);
  const light = (loading + (1 - loading) * e) * (1 - ramp(h.lightOff, f));
  const reach = LOAD_REACH * smoothstep(onU / 0.35) + (1 - LOAD_REACH) * e;
  const open = e * (1 - ramp(h.close, f));
  const button = h.buttonUp ? ramp(h.buttonUp, f) * (h.buttonDown ? 1 - ramp(h.buttonDown, f) : 1) : 1;
  return {
    rise: up,
    light,
    reach,
    spread: BEAM_NARROW + (1 - BEAM_NARROW) * open,
    digits: ramp(h.digitsOn, f, (x) => sat(x)) * (1 - ramp(h.digitsOff, f, (x) => sat(x))),
    weather: ramp(h.weatherOn, f) * (1 - ramp(h.weatherOff, f)),
    yawDeg: spinYawDeg(h.spin, tl.fps, tl.turnS, f),
    // a soft ring while the projector passes through the board (strongest half-way)
    ring: moving * Math.sin(Math.PI * up),
    glide: h.park && h.glide ? ramp(h.glide, f, smootherstep) : 1,
    button,
  };
}

function isWindow(x: unknown): x is FrameWindow {
  return Array.isArray(x) && x.length === 2 && x.every((v) => Number.isInteger(v)) && (x[0] as number) >= 0 && (x[0] as number) < (x[1] as number);
}

/**
 * Reads and checks the script's hologram part (for this hologram's `turnS`). Throws with a reason
 * for anything out of order: every window inside the cycle; the projector up before its light,
 * the light on before the cone opens, the number on before the spin starts, and all of it off
 * again, in order, before the projector sinks; the spin a whole number of turns of whole frames.
 */
export function parseShowTimeline(raw: unknown, turnS: number): ShowTimeline {
  const o = raw as Partial<{ fps: number; cycleFrames: number; hologram: Partial<HologramScript> }> | null;
  if (!o || typeof o !== "object") throw new Error("show timeline: not an object");
  const fps = o.fps;
  const cycleFrames = o.cycleFrames;
  if (!(Number.isInteger(fps) && fps! >= 1 && fps! <= 60)) throw new Error(`show timeline: bad fps ${fps}`);
  if (!(Number.isInteger(cycleFrames) && cycleFrames! > 0)) throw new Error(`show timeline: bad cycleFrames ${cycleFrames}`);
  if (!(turnS > 0)) throw new Error(`show timeline: bad turnS ${turnS}`);
  const h = o.hologram;
  if (!h || typeof h !== "object") throw new Error("show timeline: no hologram part");
  for (const k of WINDOWS) {
    const w = h[k];
    if (!isWindow(w)) throw new Error(`show timeline: hologram.${k} must be [from, to) whole frames, from < to`);
    if (w[1] > cycleFrames!) throw new Error(`show timeline: hologram.${k} ends after the cycle (${cycleFrames})`);
  }
  if ((h.park === undefined) !== (h.glide === undefined)) throw new Error("show timeline: hologram.park and hologram.glide go together");
  if (h.park !== undefined && !(Number.isFinite(h.park.x) && Number.isFinite(h.park.z))) throw new Error("show timeline: hologram.park must be { x, z } in cm");
  for (const k of ["glide", "buttonUp", "buttonDown"] as const) {
    const w = h[k];
    if (w !== undefined && !(isWindow(w) && w[1] <= cycleFrames!)) throw new Error(`show timeline: hologram.${k} must be [from, to) whole frames inside the cycle`);
  }
  if (h.buttonDown !== undefined && h.buttonUp === undefined) throw new Error("show timeline: hologram.buttonDown needs buttonUp");
  const s = h.spin;
  if (!s || !(Number.isInteger(s.from) && Number.isInteger(s.turns) && s.turns >= 1 && Number.isInteger(s.ease) && s.ease >= 0)) throw new Error("show timeline: hologram.spin must be { from, turns, ease } in whole frames and turns");
  const turnFrames = turnS * fps!;
  if (Math.abs(turnFrames - Math.round(turnFrames)) > 1e-9) throw new Error(`show timeline: a turn of ${turnS} s is not a whole number of frames at ${fps} fps`);
  const W = h as HologramScript;
  const spinEnd = s.from + s.turns * Math.round(turnFrames);
  if (s.from - s.ease < 0 || spinEnd + s.ease > cycleFrames!) throw new Error("show timeline: the spin and its eases must fit in the cycle");
  const order: [string, number, string, number][] = [
    ["rise ends", W.rise[1], "loading starts", W.loading[0]],
    ["loading ends", W.loading[1], "expand starts", W.expand[0]],
    ["expand ends", W.expand[1], "digitsOn starts", W.digitsOn[0]],
    ["digitsOn ends", W.digitsOn[1], "the spin starts", s.from],
    ["the spin ends", spinEnd, "digitsOff starts", W.digitsOff[0]],
    ["digitsOff ends", W.digitsOff[1], "lightOff ends", W.lightOff[1]],
    ["expand ends", W.expand[1], "close starts", W.close[0]],
    ["weatherOn ends", W.weatherOn[1], "weatherOff starts", W.weatherOff[0]],
    ["weatherOff ends", W.weatherOff[1], "lightOff ends", W.lightOff[1]],
    ["lightOff ends", W.lightOff[1], "sink starts", W.sink[0]],
    ...(W.glide ? ([["loading ends", W.loading[1], "glide starts", W.glide[0]], ["glide ends", W.glide[1], "expand ends", W.expand[1]]] as [string, number, string, number][]) : []),
    ...(W.buttonUp && W.buttonDown ? ([["buttonUp ends", W.buttonUp[1], "buttonDown starts", W.buttonDown[0]]] as [string, number, string, number][]) : []),
    ...(W.buttonDown && W.glide ? ([["buttonDown ends", W.buttonDown[1], "glide starts", W.glide[0]]] as [string, number, string, number][]) : []),
  ];
  for (const [a, fa, b, fb] of order) if (!(fa <= fb)) throw new Error(`show timeline: ${a} (${fa}) after ${b} (${fb})`);
  return { fps: fps!, cycleFrames: cycleFrames!, turnS, hologram: { ...W, spin: { from: s.from, turns: s.turns, ease: s.ease }, ...(W.park ? { park: { x: W.park.x, z: W.park.z } } : {}) } };
}

// ---- the programme (PLAN-show-structure.md): views that start and end on a home picture ----

/**
 * How the shown hologram moves while it stays: `spin` one full turn per turnS (as the show's spin),
 * `sway` one back and forth of +-PROGRAMME_SWAY_DEG per turnS, `hold` facing the viewer. Spin and
 * sway ease in from rest and out to rest over `ease` frames, as the show's spin does.
 */
export type MotionMode = "spin" | "sway" | "hold";
export const MOTION_MODES: readonly MotionMode[] = ["spin", "sway", "hold"];
/** The sway's swing, degrees either side (as weatherLayout.ts SWAY_DEG). */
export const PROGRAMME_SWAY_DEG = 35;

/**
 * A programme script's hologram part (`"kind": "programme"`). Two home pictures:
 * - Home 1, the empty shelf: the projector under the board, its light out.
 * - Home 2, the projector ready: the projector up, its beam open and steady, nothing shown.
 * `projector: "up"` keeps the projector at Home 2's state for the whole cycle (a hologram's script:
 * arriving, staying, leaving); otherwise its windows bring it up from the board and take it down
 * again (the projector's own script: the show's rise and sink, without the cat's parking).
 * `digitsOn` / `digitsOff` scan the hologram in and out; `weatherOn` / `weatherOff` fade what goes
 * with it (the temperatures' weather, the rain chance's drops). Absent: nothing is shown.
 * The hologram's clock is the cycle's own frame, counted from `phaseFrame` and wrapped at every
 * turn: wherever a clip starts or ends on Home 2 (at `phaseFrame` + whole turns) the beam's shimmer
 * and the scan lines are at exactly the same point, so Home 2 is one picture every time.
 */
export interface ProgrammeScript {
  kind: "programme";
  projector: "up" | { rise: FrameWindow; loading: FrameWindow; expand: FrameWindow; close: FrameWindow; lightOff: FrameWindow; sink: FrameWindow };
  spin: { from: number; turns: number; ease: number; mode: MotionMode };
  digitsOn?: FrameWindow;
  digitsOff?: FrameWindow;
  weatherOn?: FrameWindow;
  weatherOff?: FrameWindow;
  phaseFrame: number;
}

export interface ProgrammeTimeline {
  fps: number;
  cycleFrames: number;
  turnS: number;
  programme: ProgrammeScript;
}

/**
 * The yaw (degrees) at cycle frame f for a programme's motion. Spin is the show's spin. Sway passes
 * the middle (facing the viewer) at its fastest at `from` and after every whole turn, and eases in
 * from rest and out to rest on the same speed curve as the spin. Hold is always 0.
 */
export function motionYawDeg(spin: ProgrammeScript["spin"], fps: number, turnS: number, f: number): number {
  if (spin.mode === "hold") return 0;
  if (spin.mode === "spin") return spinYawDeg(spin, fps, turnS, f);
  const T = turnS * fps;
  const w = (PROGRAMME_SWAY_DEG * 2 * Math.PI) / T; // degrees per frame through the middle
  const end = spin.from + spin.turns * T;
  const R = spin.ease;
  if (f < spin.from) return R <= 0 ? 0 : w * R * (easeIntegral((f - (spin.from - R)) / R) - 0.5);
  if (f <= end) return PROGRAMME_SWAY_DEG * Math.sin((2 * Math.PI * (f - spin.from)) / T);
  if (R <= 0) return 0;
  const u = (f - end) / R;
  return w * R * (sat(u) - easeIntegral(u));
}

/** The cycle's frame at scene time timeS, as an exact whole number when it is one (to a millionth). */
export function cycleFrameAt(fps: number, cycleFrames: number, timeS: number): number {
  const raw = timeS * fps;
  const f = raw - Math.floor((raw + 1e-6) / cycleFrames) * cycleFrames;
  const r = Math.round(f);
  return Math.abs(f - r) < 1e-6 ? r % cycleFrames : f;
}

/**
 * The programme's state at scene time timeS, and the hologram's own clock there (`shaderS`, s: the
 * cycle's frame counted from `phaseFrame`, wrapped into one turn).
 */
export function programmeStateAt(tl: ProgrammeTimeline, timeS: number): { state: HologramShowState; shaderS: number } {
  const p = tl.programme;
  const f = cycleFrameAt(tl.fps, tl.cycleFrames, timeS);
  const T = Math.round(tl.turnS * tl.fps);
  const k = f - p.phaseFrame;
  const shaderS = (k - Math.floor(k / T) * T) / tl.fps;
  let rise = 1, light = 1, reach = 1, spread = 1, ring = 0;
  if (p.projector !== "up") {
    const h = p.projector;
    rise = ramp(h.rise, f, smootherstep) * (1 - ramp(h.sink, f, smootherstep));
    const moving = (f >= h.rise[0] && f < h.rise[1]) || (f >= h.sink[0] && f < h.sink[1]) ? 1 : 0;
    const onU = (f - h.loading[0]) / (h.loading[1] - h.loading[0]);
    const pulse = 1 - (1 - LOAD_PULSE_LOW) * 0.5 * (1 - Math.cos((2 * Math.PI * (f - h.loading[1])) / (LOAD_PULSE_S * tl.fps)));
    const loading = onU < 1 ? lightOnLevel(onU) : pulse;
    const e = ramp(h.expand, f);
    const off = 1 - ramp(h.lightOff, f);
    const open = e * (1 - ramp(h.close, f));
    // once the beam is fully open its light, reach and width are exactly 1 (Home 2 is then exactly the
    // "up" state of a hologram's script; a + (1 - a) is not always exactly 1 in floating point)
    light = e >= 1 ? off : (loading + (1 - loading) * e) * off;
    reach = e >= 1 ? 1 : LOAD_REACH * smoothstep(onU / 0.35) + (1 - LOAD_REACH) * e;
    spread = open >= 1 ? 1 : BEAM_NARROW + (1 - BEAM_NARROW) * open;
    ring = moving * Math.sin(Math.PI * rise);
  }
  const digits = p.digitsOn && p.digitsOff ? ramp(p.digitsOn, f, (x) => sat(x)) * (1 - ramp(p.digitsOff, f, (x) => sat(x))) : 0;
  const weather = p.weatherOn && p.weatherOff ? ramp(p.weatherOn, f) * (1 - ramp(p.weatherOff, f)) : 0;
  return { state: { rise, light, reach, spread, digits, weather, yawDeg: motionYawDeg(p.spin, tl.fps, tl.turnS, f), ring, glide: 1, button: 1 }, shaderS };
}

/** Whether a raw script's hologram part is a programme's. */
export function isProgramme(raw: unknown): boolean {
  const h = (raw as { hologram?: { kind?: unknown } } | null)?.hologram;
  return !!h && typeof h === "object" && h.kind === "programme";
}

/**
 * Reads and checks a programme script (for this hologram's turnS). Throws with a reason: windows
 * inside the cycle; the projector up and open before anything is shown and everything gone before
 * it closes; the hologram on before its motion starts and off after it ends; the motion a whole
 * number of turns of whole frames; `phaseFrame` inside the cycle.
 */
export function parseProgramme(raw: unknown, turnS: number): ProgrammeTimeline {
  const o = raw as Partial<{ fps: number; cycleFrames: number; hologram: Record<string, unknown> }> | null;
  if (!o || typeof o !== "object") throw new Error("programme: not an object");
  const fps = o.fps;
  const C = o.cycleFrames;
  if (!(Number.isInteger(fps) && fps! >= 1 && fps! <= 60)) throw new Error(`programme: bad fps ${fps}`);
  if (!(Number.isInteger(C) && C! > 0)) throw new Error(`programme: bad cycleFrames ${C}`);
  if (!(turnS > 0)) throw new Error(`programme: bad turnS ${turnS}`);
  const h = o.hologram ?? {};
  if (h["kind"] !== "programme") throw new Error('programme: hologram.kind must be "programme"');
  const win = (w: unknown, name: string): FrameWindow => {
    if (!isWindow(w) || w[1] > C!) throw new Error(`programme: hologram.${name} must be [from, to) whole frames inside the cycle`);
    return [w[0], w[1]];
  };
  const opt = (k: string): FrameWindow | undefined => (h[k] === undefined ? undefined : win(h[k], k));
  const turnFrames = turnS * fps!;
  if (Math.abs(turnFrames - Math.round(turnFrames)) > 1e-9) throw new Error(`programme: a turn of ${turnS} s is not a whole number of frames at ${fps} fps`);
  const s = h["spin"] as Partial<ProgrammeScript["spin"]> | undefined;
  if (!s || !(Number.isInteger(s.from) && Number.isInteger(s.turns) && s.turns! >= 1 && Number.isInteger(s.ease) && s.ease! >= 0)) throw new Error("programme: hologram.spin must be { from, turns, ease, mode } in whole frames and turns");
  const mode = s.mode ?? "spin";
  if (!MOTION_MODES.includes(mode)) throw new Error(`programme: hologram.spin.mode must be one of ${MOTION_MODES.join(", ")}`);
  const ease = mode === "hold" ? 0 : s.ease!;
  const spinEnd = s.from! + s.turns! * Math.round(turnFrames);
  if (s.from! - ease < 0 || spinEnd + ease > C!) throw new Error("programme: the motion and its eases must fit in the cycle");
  const phaseFrame = h["phaseFrame"] ?? 0;
  if (!(Number.isInteger(phaseFrame) && (phaseFrame as number) >= 0 && (phaseFrame as number) < C!)) throw new Error("programme: hologram.phaseFrame must be a whole frame inside the cycle");
  let projector: ProgrammeScript["projector"];
  const order: [string, number, string, number][] = [];
  const digitsOn = opt("digitsOn");
  const digitsOff = opt("digitsOff");
  const weatherOn = opt("weatherOn");
  const weatherOff = opt("weatherOff");
  if (!digitsOn !== !digitsOff) throw new Error("programme: hologram.digitsOn and digitsOff go together");
  if (!weatherOn !== !weatherOff) throw new Error("programme: hologram.weatherOn and weatherOff go together");
  if (h["projector"] === "up") projector = "up";
  else if (h["projector"] && typeof h["projector"] === "object") {
    const pj = h["projector"] as Record<string, unknown>;
    const P = { rise: win(pj["rise"], "projector.rise"), loading: win(pj["loading"], "projector.loading"), expand: win(pj["expand"], "projector.expand"), close: win(pj["close"], "projector.close"), lightOff: win(pj["lightOff"], "projector.lightOff"), sink: win(pj["sink"], "projector.sink") };
    projector = P;
    order.push(["rise ends", P.rise[1], "loading starts", P.loading[0]], ["loading ends", P.loading[1], "expand starts", P.expand[0]], ["expand ends", P.expand[1], "close starts", P.close[0]], ["close ends", P.close[1], "lightOff ends", P.lightOff[1]], ["lightOff ends", P.lightOff[1], "sink starts", P.sink[0]]);
    for (const [name, w] of [["digitsOn", digitsOn], ["weatherOn", weatherOn]] as const) if (w) order.push(["expand ends", P.expand[1], `${name} starts`, w[0]]);
    for (const [name, w] of [["digitsOff", digitsOff], ["weatherOff", weatherOff]] as const) if (w) order.push([`${name} ends`, w[1], "close starts", P.close[0]]);
  } else throw new Error('programme: hologram.projector must be "up" or its windows { rise, loading, expand, close, lightOff, sink }');
  if (digitsOn && digitsOff) order.push(["digitsOn ends", digitsOn[1], "the motion's ease-in starts", s.from! - ease], ["the motion's ease-out ends", spinEnd + ease, "digitsOff ends", digitsOff[1]], ["the motion ends", spinEnd, "digitsOff starts", digitsOff[0]]);
  if (weatherOn && weatherOff) order.push(["weatherOn ends", weatherOn[1], "weatherOff starts", weatherOff[0]]);
  for (const [a, fa, b, fb] of order) if (!(fa <= fb)) throw new Error(`programme: ${a} (${fa}) after ${b} (${fb})`);
  return {
    fps: fps!,
    cycleFrames: C!,
    turnS,
    programme: { kind: "programme", projector, spin: { from: s.from!, turns: s.turns!, ease, mode }, ...(digitsOn ? { digitsOn, digitsOff } : {}), ...(weatherOn ? { weatherOn, weatherOff } : {}), phaseFrame: phaseFrame as number },
  };
}
