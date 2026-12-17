/**
 * The fixed viewing and capture protocol. Every entry is shown and captured with exactly these
 * numbers; nothing here depends on the entry. Change a value here and it changes for everyone.
 *
 * Contract 3 entries and contract 2 entries are shown on different stage layouts with different
 * framing (a contract 3 cat walks across the window and back; a contract 2 cat sits at the origin),
 * so the per-contract values come in pairs: `FRAMING` / `FRAMING_V3`, `POSE_PROTOCOL_V2` /
 * `POSE_PROTOCOL`. The contract 2 values are exactly the old ones, so old sheets reproduce.
 */
import type { Action, Contract2Action, Mood } from "./api";

export const LAB_VERSION = "3.0.0";

/** Seed for `ctx.random`, identical for every entry. */
export const SEED = 2002;

/** The two fixed lighting presets. `off` leaves only the cat's own glow. */
export const LIGHTINGS = ["on", "off"] as const;
export type Lighting = (typeof LIGHTINGS)[number];
export const LIGHTING_LABEL: Readonly<Record<Lighting, string>> = { on: "lights on", off: "lights off" };

/** Contract 3 stage walls: shown (the shelf, book-cover walls) or not (a backdrop without walls). */
export const WALL_MODES = ["on", "off"] as const;
export type WallMode = (typeof WALL_MODES)[number];

/**
 * Camera presets. Azimuth 0 is the front (+z); positive azimuth swings the camera toward +x, the
 * viewer's right, which shows the cat's left side when it faces the viewer. `q_left` is what a
 * viewer who stepped to the left sees. Elevation is measured up from horizontal.
 */
export const VIEWS = ["front", "q_left", "q_right", "side", "back", "high"] as const;
export type ViewId = (typeof VIEWS)[number];

export interface ViewDef {
  label: string;
  /** Label used on sheets, where columns are narrow. */
  short: string;
  azimuthDeg: number;
  elevationDeg: number;
  key: string;
}

export const VIEW_DEFS: Readonly<Record<ViewId, ViewDef>> = {
  front: { label: "front", short: "front", azimuthDeg: 0, elevationDeg: 8, key: "1" },
  q_left: { label: "three-quarter left", short: "3/4 left", azimuthDeg: -45, elevationDeg: 8, key: "2" },
  q_right: { label: "three-quarter right", short: "3/4 right", azimuthDeg: 45, elevationDeg: 8, key: "3" },
  side: { label: "side (from +x)", short: "side (+x)", azimuthDeg: 90, elevationDeg: 8, key: "4" },
  back: { label: "back", short: "back", azimuthDeg: 180, elevationDeg: 8, key: "5" },
  high: { label: "high angle", short: "high", azimuthDeg: 25, elevationDeg: 50, key: "6" },
};

/** Vertical field of view of every camera, degrees. */
export const CAMERA_FOV_DEG = 30;

export interface Framing {
  center: [number, number, number];
  halfHeight: number;
  halfWidth: number;
}

/**
 * Contract 2 framing: the box each camera frames, computed from the target height and the 2 cm
 * hover band, never from the entry's actual size, so a cat that is too big or too small looks it.
 */
export const FRAMING: Framing = {
  center: [0, 4.4, 0],
  halfHeight: 5.4,
  halfWidth: 5.0,
};

/**
 * Contract 3 framing: the whole stage a 7 cm cat walks on (x within the walls at ±3.725, z from the
 * glass back to the 8 cm back panel, up to the ear tips plus a float), with a margin that shows the
 * walls and a little beyond them.
 */
export const FRAMING_V3: Framing = {
  center: [0, 4.0, -3.0],
  halfHeight: 4.9,
  halfWidth: 5.2,
};

export function framingFor(contract: number): Framing {
  return contract >= 3 ? FRAMING_V3 : FRAMING;
}

/** Turntable speed, degrees per second. */
export const TURNTABLE_DEG_PER_S = 15;

/** Fixed simulation step used by the live viewer and by every capture. */
export const SIM_DT = 1 / 60;
/** Most simulated time the live viewer catches up in one displayed frame. */
export const MAX_CATCH_UP_S = 0.5;

/**
 * Pose protocol. Each pose starts from a fresh instance: `setMood(mood)` and `play("idle")` at
 * t = 0, `preRoll` seconds of idle, then (if `setup` is given) `play(setup.action)` and
 * `setup.hold` seconds, then `play(action)` and `at` seconds, then the picture is taken.
 * The look target stays `null` throughout.
 */
export interface PoseKey {
  at: number;
  setup?: { action: Action; hold: number };
}

const OLD_KEYS: Readonly<Record<Contract2Action, PoseKey>> = {
  idle: { at: 1.5 },
  look_around: { at: 1.0 },
  acknowledge: { at: 0.6 },
  paw_wave: { at: 0.8 },
  lean_in: { at: 0.8 },
  head_tilt: { at: 0.6 },
  startle: { at: 0.25 },
  stretch: { at: 1.0 },
  curl_sleep: { at: 3.0 },
  wake: { setup: { action: "curl_sleep", hold: 4.0 }, at: 1.0 },
  hide: { at: 1.5 },
  peek: { setup: { action: "hide", hold: 2.5 }, at: 0.6 },
};

/** Contract 2 pose protocol (exactly the old one). */
export const POSE_PROTOCOL_V2: { dt: number; preRoll: number; mood: Mood; keys: Readonly<Record<Contract2Action, PoseKey>> } = {
  dt: SIM_DT,
  preRoll: 1.0,
  mood: "calm",
  keys: OLD_KEYS,
};

/**
 * Contract 3 pose protocol: the old twelve keys, plus the new actions at moments a cat walking
 * 6–10 cm/s is likely to be under way (mid-walk, mid-crossing, gone, floating).
 */
export const POSE_PROTOCOL: { dt: number; preRoll: number; mood: Mood; keys: Readonly<Record<Action, PoseKey>> } = {
  dt: SIM_DT,
  preRoll: 1.0,
  mood: "calm",
  keys: {
    ...OLD_KEYS,
    go_home: { setup: { action: "go_left", hold: 6.0 }, at: 1.2 },
    go_left: { at: 1.4 },
    go_right: { at: 1.4 },
    go_back: { at: 1.6 },
    leave_left: { at: 2.0 },
    leave_right: { at: 2.0 },
    enter_left: { setup: { action: "leave_left", hold: 6.0 }, at: 1.0 },
    enter_right: { setup: { action: "leave_right", hold: 6.0 }, at: 1.0 },
    away: { at: 6.0 },
    float: { at: 1.0 },
  },
};

/** Onion-skin protocol: frames from the `play(action)` moment (same pre-roll as poses). */
export const ONION_PROTOCOL = {
  defaultAction: "paw_wave" as Action,
  defaultView: "front" as ViewId,
  defaultLighting: "on" as Lighting,
  frames: 12,
  interval: 0.1,
};

/**
 * Walk sheet (contract 3): two onion-skin strips of a walk. "Side": from the `left` spot, `go_right`,
 * seen from the front camera (the gait in profile). "Front": from the `back` spot, `go_home`, seen
 * from the front camera (walking toward the viewer). Frames every `interval` s from `play()`.
 */
export const WALK_PROTOCOL = {
  strips: [
    { label: "side view of the gait: go_right from the left spot, front camera", setup: "go_left" as Action, action: "go_right" as Action, view: "front" as ViewId },
    { label: "front view of the gait: go_home from the back spot, front camera", setup: "go_back" as Action, action: "go_home" as Action, view: "front" as ViewId },
  ],
  setupHold: 7.0,
  frames: 24,
  interval: 0.125,
};

/** Path sheet (contract 3): a top-down plot of this sequence of travels, each run to its end. */
export const PATH_PROTOCOL = {
  sequence: ["go_left", "go_back", "go_right", "go_home", "leave_right", "enter_left"] as Action[],
  /** Each travel runs until it reports its end state, at most this long. */
  maxSeconds: 10,
  /** After it ends, the cat rests this long before the next. */
  rest: 0.6,
};

/** Crossing sheet (contract 3): leave then enter through the left wall, and peek from away. */
export const CROSSING_PROTOCOL = {
  rows: [
    { label: "leave_left from home · walls on · lights on", setup: null as Action | null, action: "leave_left" as Action, walls: "on" as WallMode, lighting: "on" as Lighting, interval: 0.16 },
    { label: "leave_left from home · walls off · lights off", setup: null as Action | null, action: "leave_left" as Action, walls: "off" as WallMode, lighting: "off" as Lighting, interval: 0.16 },
    { label: "enter_left from away · walls on · lights on", setup: "leave_left" as Action | null, action: "enter_left" as Action, walls: "on" as WallMode, lighting: "on" as Lighting, interval: 0.12 },
    { label: "enter_left from away · walls off · lights off", setup: "leave_left" as Action | null, action: "enter_left" as Action, walls: "off" as WallMode, lighting: "off" as Lighting, interval: 0.12 },
    { label: "peek from away (left) · walls off · lights on", setup: "leave_left" as Action | null, action: "peek" as Action, walls: "off" as WallMode, lighting: "on" as Lighting, interval: 0.16 },
  ],
  setupHold: 6.0,
  frames: 32,
  view: "front" as ViewId,
};

/** Sheet geometry in pixels. Every sheet has a header strip and label strips. */
export const SHEET = {
  header: 36,
  label: 22,
  rowLabel: 120,
  background: "#f4f1ea",
  ink: "#1d1b18",
  turnaround: { columns: 3, views: VIEWS as readonly ViewId[], cell: [320, 400] as [number, number] },
  pose: { views: ["front", "q_left", "q_right", "side"] as readonly ViewId[], cell: [200, 250] as [number, number] },
  onion: { overlay: [320, 400] as [number, number], strip: [160, 200] as [number, number], stripColumns: 6, overlayBackground: "#e6e2da" },
  silhouette: { views: ["front", "q_left", "q_right", "side"] as readonly ViewId[], cell: [160, 200] as [number, number] },
  walk: { overlay: [400, 320] as [number, number], strip: [150, 120] as [number, number], stripColumns: 8 },
  path: { width: 1280, height: 640, plot: [640, 560] as [number, number], pxPerCm: 46 },
  crossing: { cell: [150, 130] as [number, number], columns: 8 },
};

export type SheetKind = "turnaround" | "pose" | "onion" | "silhouette" | "walk" | "path" | "crossing";
/** Every sheet kind. */
export const SHEET_KINDS: readonly SheetKind[] = ["turnaround", "pose", "onion", "silhouette", "walk", "path", "crossing"];
/** The sheets a contract 2 entry gets (the new ones need a cat that walks). */
export const SHEET_KINDS_V2: readonly SheetKind[] = ["turnaround", "pose", "onion", "silhouette"];

export function sheetKindsFor(contract: number): readonly SheetKind[] {
  return contract >= 3 ? SHEET_KINDS : SHEET_KINDS_V2;
}
