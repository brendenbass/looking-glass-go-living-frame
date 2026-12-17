/**
 * entry-a design constants. Every proportion, colour and glow level lives here as a named
 * constant, in design centimetres for a 7 cm cat (floor y = 0, facing +z, the cat's left = +x).
 * The build fits the finished mesh to `ctx.targetHeight` exactly, so small tweaks here never break
 * the height check.
 */

export type V3 = readonly [number, number, number];

/** The height every number below is drawn for. */
export const DESIGN_HEIGHT = 7;
/** Rest lowest point above the board (inside the 0–2 cm hover band). */
export const HOVER_CM = 0.32;
/** The floor guard keeps every skinned vertex at least this high. */
export const FLOOR_MARGIN_CM = 0.03;

// ── Mesh resolution ─────────────────────────────────────────────────────────────────────────────
/** Surface-nets cell size for the body (cm). */
export const BODY_CELL = 0.14;
/** Cell size and inflation of the halo shell (cm). */
export const HALO_CELL = 0.34;
export const HALO_OFFSET = 0.24;
export const HALO_EAR_OFFSET = 0.1;

// ── Body masses (ellipsoids: centre, radii, optional tilt in degrees XYZ) ───────────────────────
export const HIPS = { c: [0, 1.2, -0.25] as V3, r: [1.36, 0.92, 1.25] as V3 };
export const HAUNCH = { c: [0.88, 0.98, -0.22] as V3, r: [0.74, 0.68, 1.02] as V3, blend: 0.3 };
export const HIND_FOOT = { c: [1.18, 0.5, 0.44] as V3, r: [0.32, 0.2, 0.46] as V3, blend: 0.16 };
export const CHEST = { c: [0, 2.38, 0.24] as V3, r: [1.06, 1.18, 1.0] as V3, tilt: [10, 0, 0] as V3, blend: 0.5 };
export const NECK = { c: [0, 3.25, 0.4] as V3, r: [1.0, 0.62, 0.9] as V3, blend: 0.4 };

// ── Head ────────────────────────────────────────────────────────────────────────────────────────
export const HEAD = { c: [0, 4.6, 0.52] as V3, r: [1.62, 1.34, 1.3] as V3, blend: 0.4 };
export const CHEEK = { c: [0.82, 4.2, 0.8] as V3, r: [0.8, 0.62, 0.72] as V3, blend: 0.3 };
export const MUZZLE = { c: [0, 4.0, 1.6] as V3, r: [0.54, 0.36, 0.4] as V3, blend: 0.2 };

/** Ears: flattened round cones from base to tip; the opening faces forward, turned out by `yaw`. */
export const EAR = {
  base: [0.8, 5.3, 0.4] as V3,
  tip: [1.28, 7.3, 0.26] as V3,
  baseHalfWidth: 0.72,
  tipRadius: 0.13,
  /** half-thickness / half-width */
  flatness: 0.55,
  yawOutDeg: 18,
  blend: 0.16,
};
/** Notch cut into the left ear's outer edge (asymmetry). Fraction up the ear, radius. */
export const EAR_NOTCH = { along: 0.62, out: 1.0, radius: 0.16, blend: 0.05 };

// ── Front legs and paws ─────────────────────────────────────────────────────────────────────────
export const FORELEG = { top: [0.56, 2.25, 0.72] as V3, bottom: [0.58, 0.7, 1.02] as V3, rTop: 0.37, rBottom: 0.29, blend: 0.25 };
export const PAW = { c: [0.58, 0.56, 1.1] as V3, r: [0.37, 0.24, 0.46] as V3, blend: 0.14 };
/** Left paw sits this much further forward, the right this much further back (asymmetry). */
export const PAW_STAGGER = 0.06;

// ── Tail: bone points (tail_1 … tail_6, then the tip) and radii at each point ─────────────────────
export const TAIL_POINTS: readonly V3[] = [
  [0.0, 0.8, -1.3],
  [-0.45, 0.62, -1.9],
  [-1.15, 0.62, -2.1],
  [-1.8, 1.05, -1.95],
  [-2.12, 1.85, -1.7],
  [-2.12, 2.7, -1.45],
  [-1.86, 3.36, -1.25],
];
export const TAIL_RADII: readonly number[] = [0.4, 0.36, 0.33, 0.31, 0.3, 0.29, 0.27];
export const TAIL_BLEND = 0.3;
/** Smooth union between consecutive tail segments (hides joint creases). */
export const TAIL_JOINT_BLEND = 0.14;

// ── Bones (absolute rest positions; eye bones are computed from the head surface) ───────────────
export const BONE_AT: Readonly<Record<string, V3>> = {
  root: [0, 0, 0],
  body_1: [0, 1.25, -0.15],
  body_2: [0, 2.3, 0.2],
  body_3: [0, 3.1, 0.38],
  head: [0, 3.72, 0.45],
  ear_l: [0.82, 5.42, 0.38],
  leg_l: [0.56, 2.3, 0.72],
  paw_l: [0.58, 0.72, 1.06],
};

// ── Skin weight softness per part group (cm) ───────────────────────────────────────────────────
export const SOFT = {
  hips: 0.12,
  chest: 0.18,
  neck: 0.16,
  head: 0.1,
  ear: 0.06,
  leg: 0.1,
  paw: 0.08,
  tail: 0.22,
};

// ── Eyes and face ───────────────────────────────────────────────────────────────────────────────
export const EYE = {
  /** Where the eye centre meets the head surface (x is mirrored). */
  x: 0.7,
  y: 4.5,
  /** Visible radius of the eye opening. */
  radius: 0.5,
  /** Radius of curvature of the lens. */
  lensRadius: 1.1,
  /** How far beyond the socket edge the lens continues under the skin (fraction). */
  lensOverrun: 0.1,
  /** The lens rim sits at least this far below the head surface; the lens never bulges more
   *  than `maxBulge` out of it. */
  socketMargin: 0.02,
  maxBulge: 0.08,
  /** The socket floor sits this far under the lens; the socket rim is rounded by `socketBlend`. */
  socketFloor: 0.015,
  socketBlend: 0.05,
  /** The socket (and the lens under it) is this much wider than the visible eye; the eyeliner
   *  ring covers the difference, so the outline is a clean circle whatever the mesh does. */
  socketScale: 1.25,
  /** Eyeliner ring: inner edge as a fraction of the eye radius, outer as a fraction of the socket. */
  linerInner: 0.98,
  linerOuter: 1.04,
  linerLift: 0.02,
  /** Rest gaze: fraction of the way from the eye's own axis toward straight ahead (+z). */
  gazeForward: 0.55,
  /** Pupil (vertical vesica) half-height and half-width at rest (calm), cm on the lens. The
   *  dilation channel scales the width: 0.62 (wary slit) … 1 (calm) … 2.3 (round). */
  pupilHalfHeight: 0.33,
  pupilHalfWidth: 0.11,
  pupilLift: 0.035,
  /** Catchlight: angular radius (rad) and direction offsets (toward -x and +y) from the eye axis. */
  catchRadius: 0.1,
  catchSide: -0.2,
  catchUp: 0.24,
  catchLift: 0.06,
  /** Gaze limits (degrees) for the eye bones. */
  maxYaw: 13,
  maxPitch: 9,
  /** Lid scale when shut (a glowing slit remains). */
  shut: 0.2,
};
export const NOSE = { y: 4.25, halfWidth: 0.19, top: 0.09, bottom: 0.14, lift: 0.03 };

// ── Palette (sRGB hex) ──────────────────────────────────────────────────────────────────────────
export const PALETTE = {
  bodyAlbedo: "#7fb0b4",
  bodyGlow: "#1d5560",
  rim: "#a6f0e8",
  halo: "#4fd0c8",
  light: "#a4ebe2",
  innerEar: "#e9a0b4",
  innerEarGlow: "#b85a78",
  pale: "#c9eeee",
  paleGlow: "#3f8c8e",
  eyeliner: "#16282c",
  eyelinerGlow: "#03090b",
  tailTipGlow: "#3fa6a0",
  irisCore: "#fff6d0",
  irisMid: "#ffd166",
  irisOuter: "#f29a2e",
  irisRim: "#8a4214",
  irisEdge: "#2a1406",
  pupil: "#06161a",
  catchlight: "#ffffff",
  nose: "#f3a6b4",
};

/** Mood tints for the rim and glow (sRGB) and overall glow level. */
export const MOOD_GLOW = {
  calm: { rim: "#a6f0e8", tint: [1, 1, 1], level: 1.0 },
  curious: { rim: "#b4fff4", tint: [1, 1.06, 1.06], level: 1.15 },
  playful: { rim: "#c2ffd8", tint: [1.06, 1.14, 1.0], level: 1.25 },
  sleepy: { rim: "#8fc4f2", tint: [0.85, 0.95, 1.2], level: 0.72 },
  wary: { rim: "#9ab4f0", tint: [0.9, 0.95, 1.2], level: 0.82 },
} as const;

// ── Material levels ─────────────────────────────────────────────────────────────────────────────
export const LOOK = {
  glowLevel: 1.6,
  rimLevel: 0.95,
  rimPower: 2.2,
  coreAlpha: 0.97,
  haloStrength: 0.42,
  haloPower: 1.8,
  eyeBright: 1.25,
  lightIntensity: 6,
  lightRange: 15,
  /** PointLight position relative to body_1 (low inside the hips, so the pool spreads round the base). */
  lightAt: [0, -0.68, 0.45] as V3,
};
