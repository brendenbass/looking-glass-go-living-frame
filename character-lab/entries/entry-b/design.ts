/**
 * Every proportion of the cat as a named constant. Centimetres for a 7 cm cat; y is measured from
 * the lowest point of the body (the builder normalises the height and adds the hover afterwards).
 * The cat faces +z; its left is +x. See SPEC.md.
 */
export type V3 = readonly [number, number, number];

export const HEIGHT = 7.0;
/** Lowest point of the body above the board at rest. */
export const HOVER = 0.5;

// ── Head ────────────────────────────────────────────────────────────────────────────────────
export const HEAD_C: V3 = [0, 4.28, 0.12];
export const HEAD_R: V3 = [1.8, 1.5, 1.58];
export const CHEEK_FROM: V3 = [1.2, 3.9, 0.3];
export const CHEEK_TO: V3 = [1.92, 3.52, 0.24];
export const CHEEK_R: readonly [number, number] = [0.56, 0.17];
export const MUZZLE_C: V3 = [0, 3.56, 1.46];
export const MUZZLE_R: V3 = [0.5, 0.36, 0.4];

// ── Ears (the right one is cocked outward and sits a little lower) ──────────────────────────
export const EAR_L_BASE: V3 = [1.0, 5.25, 0.05];
export const EAR_L_TIP: V3 = [1.3, 6.98, 0.12];
export const EAR_R_BASE: V3 = [-1.02, 5.23, -0.05];
export const EAR_R_TIP: V3 = [-1.56, 6.8, -0.45];
export const EAR_R0 = 0.72;
export const EAR_R1 = 0.19;
/** Ears are this many times thinner front-to-back than they are wide. */
export const EAR_FLAT = 1.22;

// ── Body ────────────────────────────────────────────────────────────────────────────────────
export const CHEST_C: V3 = [0, 2.55, 0.05];
export const CHEST_R: V3 = [1.1, 0.95, 0.95];
export const HAUNCH_C: V3 = [0, 1.62, -0.25];
export const HAUNCH_R: V3 = [1.52, 1.02, 1.32];
export const WISP: readonly V3[] = [
  [0, 0.95, -0.25],
  [-0.22, 0.42, -0.05],
  [-0.62, 0.1, 0.12],
];
export const WISP_R: readonly number[] = [0.78, 0.42, 0.1];

// ── Front legs (separate closed surfaces pivoting inside the chest) ─────────────────────────
export const SHOULDER: V3 = [0.62, 2.55, 0.62];
export const LEG_END: V3 = [0.6, 1.12, 1.0];
export const PAW_C: V3 = [0.6, 0.98, 1.04];
export const LEG_R: readonly [number, number] = [0.39, 0.36];
export const PAW_R = 0.46;

// ── Tail: a "J" on the cat's left. Joints are the tail bones; the last point is the tip. ─────
export const TAIL: readonly V3[] = [
  [0.15, 1.45, -1.3],
  [0.9, 1.05, -2.15],
  [1.8, 0.98, -2.42],
  [2.5, 1.35, -2.25],
  [2.8, 2.15, -2.0],
  [2.75, 2.95, -1.9],
  [2.5, 3.42, -1.85],
];
export const TAIL_R: readonly number[] = [0.44, 0.4, 0.37, 0.35, 0.34, 0.35, 0.39];

// ── Face (painted in the head's bind space) ─────────────────────────────────────────────────
export const EYE_X = 0.8;
export const EYE_Y = -0.1; // relative to the head centre
export const EYE_W = 1.0;
export const EYE_H = 1.22;
export const EYE_TILT_DEG = 8;
export const NOSE_Y = -0.66; // relative to the head centre
export const NOSE_W = 0.26;
export const NOSE_H = 0.18;

// ── Bones (rest positions) ──────────────────────────────────────────────────────────────────
export interface BoneDef {
  name: string;
  parent: string | null;
  at: V3;
}

export const BONES: readonly BoneDef[] = [
  { name: "root", parent: null, at: [0, 0, 0] },
  { name: "body_1", parent: "root", at: [0, 1.6, -0.2] },
  { name: "body_2", parent: "body_1", at: [0, 2.5, 0] },
  { name: "head", parent: "body_2", at: [0, 3.3, 0.05] },
  { name: "ear_l", parent: "head", at: [1.02, 5.4, 0.05] },
  { name: "ear_r", parent: "head", at: [-1.05, 5.38, -0.08] },
  { name: "paw_l", parent: "body_2", at: SHOULDER },
  { name: "paw_r", parent: "body_2", at: [-SHOULDER[0], SHOULDER[1], SHOULDER[2]] },
  { name: "tail_1", parent: "body_1", at: TAIL[0]! },
  { name: "tail_2", parent: "tail_1", at: TAIL[1]! },
  { name: "tail_3", parent: "tail_2", at: TAIL[2]! },
  { name: "tail_4", parent: "tail_3", at: TAIL[3]! },
  { name: "tail_5", parent: "tail_4", at: TAIL[4]! },
  { name: "tail_6", parent: "tail_5", at: TAIL[5]! },
  { name: "wisp_1", parent: "body_1", at: WISP[0]! },
  { name: "wisp_2", parent: "wisp_1", at: WISP[1]! },
];

// ── Primitives ──────────────────────────────────────────────────────────────────────────────
export type Tag = "skull" | "face" | "ear_l" | "ear_r" | "chest" | "haunch" | "wisp" | "tail" | "leg";

export interface PrimDef {
  /** Parts in one group are smooth-unioned into one surface. */
  group: "main" | "leg_l" | "leg_r";
  shape: "ellipsoid" | "cone";
  /** Ellipsoid: centre. Cone: start. */
  a: V3;
  /** Ellipsoid: radii. Cone: end. */
  b: V3;
  ra: number;
  rb: number;
  /** Cone only: thinning along z (1 = round). */
  flat: number;
  /** Smooth-union radius against what is already there. */
  k: number;
  bone: string;
  /** Chain parts: the bone that shares the start joint and the bone that takes over at the end. */
  prev?: string;
  next?: string;
  /** Distance over which this part's skin weight fades into a neighbour's. */
  soft: number;
  tag: Tag;
  /** Chain parts: position of this segment along its chain, 0..1 at start and end. */
  s0?: number;
  s1?: number;
}

const mirror = (v: V3): V3 => [-v[0], v[1], v[2]];

function chain(points: readonly V3[], radii: readonly number[], prefix: string, root: string, tag: Tag, k: number, soft: number): PrimDef[] {
  const n = points.length - 1;
  const out: PrimDef[] = [];
  for (let i = 0; i < n; i++) {
    out.push({
      group: "main",
      shape: "cone",
      a: points[i]!,
      b: points[i + 1]!,
      ra: radii[i]!,
      rb: radii[i + 1]!,
      flat: 1,
      k: i === 0 ? k : 0.12,
      bone: `${prefix}${i + 1}`,
      prev: i === 0 ? root : `${prefix}${i}`,
      next: i < n - 1 ? `${prefix}${i + 2}` : undefined,
      soft,
      tag,
      s0: i / n,
      s1: (i + 1) / n,
    });
  }
  return out;
}

function leg(side: 1 | -1): PrimDef[] {
  const m = (v: V3): V3 => (side === 1 ? v : mirror(v));
  const group = side === 1 ? "leg_l" : "leg_r";
  const bone = side === 1 ? "paw_l" : "paw_r";
  return [
    { group, shape: "cone", a: m(SHOULDER), b: m(LEG_END), ra: LEG_R[0], rb: LEG_R[1], flat: 1, k: 0.2, bone, soft: 0.3, tag: "leg", s0: 0, s1: 0.85 },
    { group, shape: "ellipsoid", a: m(PAW_C), b: [PAW_R, PAW_R * 0.92, PAW_R * 1.08], ra: 0, rb: 0, flat: 1, k: 0.22, bone, soft: 0.3, tag: "leg", s0: 1, s1: 1 },
  ];
}

export const PRIMS: readonly PrimDef[] = [
  { group: "main", shape: "ellipsoid", a: HEAD_C, b: HEAD_R, ra: 0, rb: 0, flat: 1, k: 0.3, bone: "head", soft: 0.5, tag: "skull" },
  { group: "main", shape: "cone", a: CHEEK_FROM, b: CHEEK_TO, ra: CHEEK_R[0], rb: CHEEK_R[1], flat: 1, k: 0.3, bone: "head", soft: 0.5, tag: "face" },
  { group: "main", shape: "cone", a: mirror(CHEEK_FROM), b: mirror(CHEEK_TO), ra: CHEEK_R[0], rb: CHEEK_R[1], flat: 1, k: 0.3, bone: "head", soft: 0.5, tag: "face" },
  { group: "main", shape: "ellipsoid", a: MUZZLE_C, b: MUZZLE_R, ra: 0, rb: 0, flat: 1, k: 0.3, bone: "head", soft: 0.5, tag: "face" },
  { group: "main", shape: "cone", a: EAR_L_BASE, b: EAR_L_TIP, ra: EAR_R0, rb: EAR_R1, flat: EAR_FLAT, k: 0.28, bone: "ear_l", soft: 0.4, tag: "ear_l" },
  { group: "main", shape: "cone", a: EAR_R_BASE, b: EAR_R_TIP, ra: EAR_R0, rb: EAR_R1, flat: EAR_FLAT, k: 0.28, bone: "ear_r", soft: 0.4, tag: "ear_r" },
  { group: "main", shape: "ellipsoid", a: CHEST_C, b: CHEST_R, ra: 0, rb: 0, flat: 1, k: 0.28, bone: "body_2", soft: 0.5, tag: "chest" },
  { group: "main", shape: "ellipsoid", a: HAUNCH_C, b: HAUNCH_R, ra: 0, rb: 0, flat: 1, k: 0.45, bone: "body_1", soft: 0.7, tag: "haunch" },
  ...chain(WISP, WISP_R, "wisp_", "body_1", "wisp", 0.4, 0.45),
  ...chain(TAIL, TAIL_R, "tail_", "body_1", "tail", 0.35, 0.45),
  ...leg(1),
  ...leg(-1),
];

// ── Surfaces ────────────────────────────────────────────────────────────────────────────────
export const MESH = {
  bodyCell: 0.2,
  legCell: 0.18,
  haloInner: 0.3,
  haloInnerCell: 0.3,
  haloOuter: 0.8,
  haloOuterCell: 0.45,
  legHalo: 0.26,
  legHaloCell: 0.26,
  /** The tail has its own outer shell; it fades in over this stretch of the tail (0 root … 1 tip). */
  tailHaloFrom: 0.04,
  tailHaloFull: 0.3,
} as const;

// ── Ember (the brighter tint; 0 root … 1 tip along the tail and the wisp) ───────────────────
export const EMBER = {
  /** A trace along the whole tail, so it never reads as a different material from the body. */
  tailBase: 0.07,
  /** The ember proper grows over the hooked end of the tail. */
  tailFrom: 0.5,
  tailTo: 0.98,
  wisp: 0.85,
  wispFrom: 0.3,
  wispTo: 0.95,
} as const;
