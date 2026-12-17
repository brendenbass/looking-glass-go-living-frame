/**
 * Every proportion of Ember as a named constant, in design centimetres (a cat that sits about
 * 7 cm tall; the builder measures the sitting height and scales everything to `ctx.targetHeight`).
 * The bind pose is the cat STANDING at the origin facing +z; its own left is +x. See SPEC.md.
 */
export type V3 = readonly [number, number, number];

// ── Head ────────────────────────────────────────────────────────────────────────────────────
export const HEAD_C: V3 = [0, 4.28, 1.12];
export const HEAD_R: V3 = [1.62, 1.42, 1.46];
export const CHEEK_FROM: V3 = [1.04, 3.9, 1.3];
export const CHEEK_TO: V3 = [1.6, 3.58, 1.22];
export const CHEEK_R: readonly [number, number] = [0.5, 0.16];
/** Bigger and further forward than entry B's, so the profile reads as a cat's. */
export const MUZZLE_C: V3 = [0, 3.56, 2.4];
export const MUZZLE_R: V3 = [0.64, 0.5, 0.52];

// ── Ears: the left one stands forward, the right one is cocked outward and swept back, so from
//    the side they are two ears, not one spike. ───────────────────────────────────────────────
export const EAR_L_BASE: V3 = [0.93, 5.2, 1.2];
export const EAR_L_TIP: V3 = [1.2, 6.78, 1.52];
export const EAR_R_BASE: V3 = [-0.95, 5.18, 1.06];
export const EAR_R_TIP: V3 = [-1.5, 6.62, 0.5];
export const EAR_R0 = 0.68;
export const EAR_R1 = 0.19;
/** Ears are this many times thinner front-to-back than they are wide. */
export const EAR_FLAT = 1.25;

// ── Face (painted in the head's bind space) ─────────────────────────────────────────────────
export const EYE_X = 0.74;
export const EYE_Y = -0.08; // relative to the head centre
export const EYE_W = 0.96;
export const EYE_H = 1.18;
export const EYE_TILT_DEG = 8;
export const NOSE_Y = -0.56; // relative to the head centre
export const NOSE_W = 0.3;
export const NOSE_H = 0.2;

// ── Skeleton (bind positions) ───────────────────────────────────────────────────────────────
export interface BoneDef {
  name: string;
  parent: string | null;
  at: V3;
}

export const TAIL_SEGMENTS = 10;
export const TAIL_ROOT: V3 = [0, 2.95, -1.7];
export const TAIL_SEG = 0.56;
/** The tail leaves the rump pointing up and back in the bind pose, half-way between carried and laid down, so neither bends its root hard. */
export const TAIL_DIR: V3 = [0, Math.sin((48 * Math.PI) / 180), -Math.cos((48 * Math.PI) / 180)];
/** Where joint `i` of the tail (0 = root … 10 = tip) is in the bind pose. */
export const tailPoint = (i: number): V3 => [TAIL_ROOT[0] + TAIL_DIR[0] * TAIL_SEG * i, TAIL_ROOT[1] + TAIL_DIR[1] * TAIL_SEG * i, TAIL_ROOT[2] + TAIL_DIR[2] * TAIL_SEG * i];
/** Tail radius at each joint (root … tip): never thinner than 6.8 mm, a rounder tip. */
export const TAIL_R: readonly number[] = [0.44, 0.41, 0.39, 0.37, 0.36, 0.35, 0.34, 0.34, 0.345, 0.36, 0.39];

const mirror = (v: V3): V3 => [-v[0], v[1], v[2]];
const other = (name: string) => name.slice(0, -2) + "_r";

const LEFT_BONES: BoneDef[] = [
  { name: "arm_l", parent: "body_3", at: [0.6, 2.32, 0.92] },
  { name: "forearm_l", parent: "arm_l", at: [0.62, 1.3, 0.6] },
  { name: "paw_l", parent: "forearm_l", at: [0.62, 0, 1.0] },
  { name: "thigh_l", parent: "body_1", at: [0.64, 2.12, -1.02] },
  { name: "shin_l", parent: "thigh_l", at: [0.72, 1.34, -0.62] },
  { name: "foot_l", parent: "shin_l", at: [0.74, 0.62, -1.28] },
  { name: "hind_paw_l", parent: "foot_l", at: [0.74, 0, -1.0] },
];

export const BONES: readonly BoneDef[] = [
  { name: "root", parent: null, at: [0, 0, 0] },
  { name: "body_1", parent: "root", at: [0, 2.3, -1.0] },
  { name: "body_2", parent: "body_1", at: [0, 2.42, -0.22] },
  { name: "body_3", parent: "body_2", at: [0, 2.5, 0.48] },
  { name: "neck", parent: "body_3", at: [0, 3.14, 0.8] },
  { name: "head", parent: "neck", at: [0, 3.72, 0.96] },
  { name: "ear_l", parent: "head", at: [0.93, 5.28, 1.2] },
  { name: "ear_r", parent: "head", at: [-0.95, 5.26, 1.06] },
  ...LEFT_BONES.flatMap((b) => [b, { name: other(b.name), parent: b.parent!.endsWith("_l") ? other(b.parent!) : b.parent, at: mirror(b.at) }]),
  ...Array.from({ length: TAIL_SEGMENTS }, (_, i) => ({
    name: `tail_${i + 1}`,
    parent: i === 0 ? "body_1" : `tail_${i}`,
    at: tailPoint(i),
  })),
];

// ── Primitives ──────────────────────────────────────────────────────────────────────────────
export type Tag = "skull" | "face" | "ear_l" | "ear_r" | "body" | "tail" | "leg" | "paw";
/** Halo groups: offset shells are built per group, so no shell bridges two parts that move apart. */
export type Group = "core" | "tail" | "fl" | "fr" | "hl" | "hr";

export interface PrimDef {
  group: Group;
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
  /** The bone this part follows. */
  bone: string;
  /** Chain parts: the bones of the segments before and after, for smooth (B-spline) weights. */
  prev?: string;
  next?: string;
  /** Distance over which this part's skin weight fades into a neighbour's. */
  soft: number;
  tag: Tag;
  /** Chain parts: position of this segment along its chain, 0..1 at start and end. */
  s0?: number;
  s1?: number;
  /** Also part of the "core" halo field (limb roots), so the body's glow has no hole there. */
  alsoCore?: boolean;
}

interface PartOptions {
  k?: number;
  soft?: number;
  flat?: number;
  prev?: string;
  next?: string;
  s0?: number;
  s1?: number;
  alsoCore?: boolean;
}

function ellipsoid(group: Group, bone: string, tag: Tag, c: V3, r: V3, o: PartOptions = {}): PrimDef {
  return { group, shape: "ellipsoid", a: c, b: r, ra: 0, rb: 0, flat: 1, k: o.k ?? 0.3, bone, soft: o.soft ?? 0.5, tag, alsoCore: o.alsoCore };
}

function cone(group: Group, bone: string, tag: Tag, a: V3, b: V3, ra: number, rb: number, o: PartOptions = {}): PrimDef {
  return { group, shape: "cone", a, b, ra, rb, flat: o.flat ?? 1, k: o.k ?? 0.25, bone, prev: o.prev, next: o.next, soft: o.soft ?? 0.45, tag, s0: o.s0, s1: o.s1, alsoCore: o.alsoCore };
}

function frontLeg(side: 1 | -1): PrimDef[] {
  const m = (v: V3): V3 => (side === 1 ? v : mirror(v));
  const s = side === 1 ? "l" : "r";
  const g: Group = side === 1 ? "fl" : "fr";
  return [
    cone(g, `arm_${s}`, "leg", m([0.6, 2.3, 0.9]), m([0.62, 1.3, 0.6]), 0.5, 0.41, { k: 0.34, prev: "body_3", next: `forearm_${s}`, soft: 0.4, s0: 0, s1: 0.4, alsoCore: true }),
    cone(g, `forearm_${s}`, "leg", m([0.62, 1.3, 0.6]), m([0.62, 0.44, 0.9]), 0.41, 0.34, { k: 0.2, prev: `arm_${s}`, next: `paw_${s}`, soft: 0.35, s0: 0.4, s1: 0.85 }),
    // the paw: a broad bean with a flat sole and three soft toes
    ellipsoid(g, `paw_${s}`, "paw", m([0.62, 0.25, 1.06]), [0.43, 0.25, 0.5], { k: 0.2, soft: 0.25 }),
    ellipsoid(g, `paw_${s}`, "paw", m([0.38, 0.19, 1.4]), [0.17, 0.17, 0.2], { k: 0.14, soft: 0.25 }),
    ellipsoid(g, `paw_${s}`, "paw", m([0.62, 0.2, 1.47]), [0.18, 0.18, 0.21], { k: 0.14, soft: 0.25 }),
    ellipsoid(g, `paw_${s}`, "paw", m([0.86, 0.19, 1.4]), [0.17, 0.17, 0.2], { k: 0.14, soft: 0.25 }),
  ];
}

function hindLeg(side: 1 | -1): PrimDef[] {
  const m = (v: V3): V3 => (side === 1 ? v : mirror(v));
  const s = side === 1 ? "l" : "r";
  const g: Group = side === 1 ? "hl" : "hr";
  return [
    // the haunch: a muscle bulge on the side of the rump, then the leg's zig-zag
    ellipsoid(g, `thigh_${s}`, "leg", m([0.7, 2.0, -0.98]), [0.52, 0.8, 0.8], { k: 0.4, soft: 0.6, alsoCore: true }),
    cone(g, `thigh_${s}`, "leg", m([0.64, 2.1, -1.02]), m([0.72, 1.34, -0.62]), 0.6, 0.43, { k: 0.34, prev: "body_1", next: `shin_${s}`, soft: 0.45, s0: 0, s1: 0.35, alsoCore: true }),
    cone(g, `shin_${s}`, "leg", m([0.72, 1.34, -0.62]), m([0.74, 0.64, -1.26]), 0.43, 0.33, { k: 0.2, prev: `thigh_${s}`, next: `foot_${s}`, soft: 0.35, s0: 0.35, s1: 0.65 }),
    cone(g, `foot_${s}`, "leg", m([0.74, 0.64, -1.26]), m([0.74, 0.4, -1.12]), 0.33, 0.31, { k: 0.18, prev: `shin_${s}`, next: `hind_paw_${s}`, soft: 0.3, s0: 0.65, s1: 0.85 }),
    ellipsoid(g, `hind_paw_${s}`, "paw", m([0.74, 0.24, -0.96]), [0.4, 0.24, 0.54], { k: 0.2, soft: 0.25 }),
    ellipsoid(g, `hind_paw_${s}`, "paw", m([0.51, 0.18, -0.6]), [0.16, 0.16, 0.2], { k: 0.14, soft: 0.25 }),
    ellipsoid(g, `hind_paw_${s}`, "paw", m([0.74, 0.19, -0.52]), [0.17, 0.17, 0.21], { k: 0.14, soft: 0.25 }),
    ellipsoid(g, `hind_paw_${s}`, "paw", m([0.97, 0.18, -0.6]), [0.16, 0.16, 0.2], { k: 0.14, soft: 0.25 }),
  ];
}

function tail(): PrimDef[] {
  const out: PrimDef[] = [];
  const n = TAIL_SEGMENTS;
  for (let i = 0; i < n; i++) {
    const a = tailPoint(i);
    const b = tailPoint(i + 1);
    out.push(
      cone("tail", `tail_${i + 1}`, "tail", a, b, TAIL_R[i]!, TAIL_R[i + 1]!, {
        // only the root is filleted (into the rump): the cones share their end spheres, so a hard
        // union of them is already one smooth tube, and a soft one would swell it at every joint
        k: i === 0 ? 0.36 : 0.004,
        prev: i === 0 ? "body_1" : `tail_${i}`,
        next: i < n - 1 ? `tail_${i + 2}` : undefined,
        soft: 0.45,
        s0: i / n,
        s1: (i + 1) / n,
      }),
    );
  }
  return out;
}

/**
 * Cut out of the body after the union (ellipsoids: centre, radii). Standing in the bind pose, each
 * front elbow is only about 0.25 cm from the hind knee behind it, less than two mesh cells, so the
 * mesh joined them with a thin bridge of skin skinned to both legs. A raised front paw dragged that
 * bridge up with it and folded it over (thin see-through cracks beside the haunch). These keep a
 * clear slot there, 0.4 cm wide; they shave under 0.1 cm off the back of the elbow and the front of
 * the knee, out of sight between the legs, and nothing elsewhere.
 */
export const CARVES: ReadonlyArray<{ c: V3; r: V3 }> = [
  { c: [0.66, 1.25, 0.0], r: [0.5, 0.27, 0.2] },
  { c: [-0.66, 1.25, 0.0], r: [0.5, 0.27, 0.2] },
];

export const PRIMS: readonly PrimDef[] = [
  // head
  ellipsoid("core", "head", "skull", HEAD_C, HEAD_R, { k: 0.3 }),
  cone("core", "head", "face", CHEEK_FROM, CHEEK_TO, CHEEK_R[0], CHEEK_R[1], { k: 0.3, soft: 0.5 }),
  cone("core", "head", "face", mirror(CHEEK_FROM), mirror(CHEEK_TO), CHEEK_R[0], CHEEK_R[1], { k: 0.3, soft: 0.5 }),
  ellipsoid("core", "head", "face", MUZZLE_C, MUZZLE_R, { k: 0.38 }),
  cone("core", "ear_l", "ear_l", EAR_L_BASE, EAR_L_TIP, EAR_R0, EAR_R1, { k: 0.28, soft: 0.4, flat: EAR_FLAT }),
  cone("core", "ear_r", "ear_r", EAR_R_BASE, EAR_R_TIP, EAR_R0, EAR_R1, { k: 0.28, soft: 0.4, flat: EAR_FLAT }),
  // torso: a spine of two round cones and the chest, then the neck up into the skull
  cone("core", "body_1", "body", [0, 2.42, -1.0], [0, 2.48, -0.22], 0.98, 0.93, { k: 0.4, next: "body_2", soft: 0.7 }),
  cone("core", "body_2", "body", [0, 2.48, -0.22], [0, 2.52, 0.48], 0.93, 0.97, { k: 0.4, prev: "body_1", next: "body_3", soft: 0.7 }),
  ellipsoid("core", "body_3", "body", [0, 2.55, 0.62], [1.0, 1.0, 0.92], { k: 0.4, soft: 0.7 }),
  cone("core", "neck", "body", [0, 3.05, 0.78], [0, 3.7, 0.98], 0.8, 0.86, { k: 0.5, prev: "body_3", next: "head", soft: 0.6 }),
  ...hindLeg(1),
  ...hindLeg(-1),
  ...frontLeg(1),
  ...frontLeg(-1),
  ...tail(),
];

// ── Surfaces ────────────────────────────────────────────────────────────────────────────────
export const MESH = {
  bodyCell: 0.224,
  /** One glow shell per part: how far off the surface, and its mesh cell. */
  coreHalo: 0.32,
  coreHaloCell: 0.4,
  limbHalo: 0.2,
  limbHaloCell: 0.34,
  tailHalo: 0.3,
  tailHaloCell: 0.4,
  /** Limb and tail shells fade in over this stretch from their root, so shells do not double up there. */
  fadeFrom: 0.05,
  fadeFull: 0.5,
  /** Paw soles are rigid: other bones' weights fade out below this height (bind pose). */
  soleRigidBelow: 0.1,
  soleBlendAbove: 0.34,
} as const;

/** The brighter tint: a trace along the tail, the ember proper on its hooked end. */
export const EMBER = { tailBase: 0.02, tailFrom: 0.7, tailTo: 1.0 } as const;

// ── Postures ────────────────────────────────────────────────────────────────────────────────
/**
 * A posture: where the hips are (cat frame: the `root` bone's frame), the absolute pitch of each
 * spine part in degrees (positive = nose down), the hind foot's angle from vertical, and the tail
 * as bends per joint (degrees; `p` bends up, `y` bends to the cat's left; the tail leaves the body
 * pointing straight back, and after it has risen to vertical a `y` bend curls it sideways).
 */
export interface Posture {
  hipY: number;
  hipZ: number;
  p1: number;
  p2: number;
  p3: number;
  pn: number;
  ph: number;
  foot: number;
  tailP: readonly number[];
  tailY: readonly number[];
}

/** Standing and walking (the bind pose, with the tail carried up in a question mark). */
export const STAND: Posture = {
  hipY: 2.3, hipZ: -1.0, p1: 0, p2: 0, p3: 0, pn: 0, ph: 0, foot: 24.3,
  tailP: [66, 20, 6, 0, 0, 2, 10, 20, 30, 36],
  tailY: [0, 0, 2, 4, 6, 6, 6, 6, 4, 2],
};

/**
 * The three resting postures share how the tail leaves the body (round the left haunch along the
 * board), so settling from one into another never swings it wide.
 */
const REST_TAIL_P = [-17, 9, 0, -3, -4, -3];
const REST_TAIL_Y = [68, 26, 20, 20, 22, 22];

/** Sitting: upright like entry B, the tail in a "J" standing beside the cat's left haunch. */
export const SIT: Posture = {
  hipY: 0.99, hipZ: -0.55, p1: -66, p2: -62, p3: -25, pn: -6, ph: 0, foot: 58,
  tailP: [...REST_TAIL_P, 48, 44, 4, 0],
  tailY: [...REST_TAIL_Y, 0, 0, 16, 28],
};

/** Hiding: shrunk back and down behind its paws, the tail wrapped close. */
export const HIDE: Posture = {
  hipY: 1.02, hipZ: -2.22, p1: -24, p2: -10, p3: 6, pn: 22, ph: -8, foot: 56,
  tailP: [...REST_TAIL_P, -2, -2, 2, 6],
  tailY: [...REST_TAIL_Y, 20, 18, 14, 10],
};

/** Asleep: a low loaf curled to its left, the tail wrapped round to the front. */
export const LIE: Posture = {
  hipY: 0.99, hipZ: -2.14, p1: -14, p2: -6, p3: 4, pn: 46, ph: 26, foot: 58,
  tailP: [...REST_TAIL_P, -2, -2, 2, 8],
  tailY: [...REST_TAIL_Y, 16, 14, 12, 8],
};

/** Gathered on four paws (before a hop, on landing, when wary). */
export const CROUCH: Posture = {
  hipY: 1.52, hipZ: -1.12, p1: -6, p2: 0, p3: 8, pn: 6, ph: -6, foot: 46,
  tailP: [62, 22, 10, 6, 4, 6, 10, 16, 22, 28],
  tailY: [0, 2, 4, 4, 4, 2, 0, 0, 0, 0],
};

/** The stretch: up on all four paws where it sat, the back arched high, the head low, the tail straight up. */
export const STRETCH: Posture = {
  hipY: 2.22, hipZ: -1.1, p1: -48, p2: 0, p3: 48, pn: 42, ph: 16, foot: 20,
  tailP: [78, 8, 2, 0, 0, 0, 2, 8, 14, 20],
  tailY: [0, 0, 0, 2, 2, 2, 2, 2, 0, 0],
};

/**
 * Paw places relative to the `root` bone in the cat frame: [x, z] for paw_l, paw_r, hind_paw_l,
 * hind_paw_r. The resting postures keep the front paws where they are; only the hind paws shuffle.
 */
export const STANCES: Record<"walk" | "sit" | "low", ReadonlyArray<readonly [number, number]>> = {
  walk: [[0.62, 1.0], [-0.62, 1.0], [0.74, -1.0], [-0.74, -1.0]],
  sit: [[0.46, 0.58], [-0.46, 0.58], [1.0, -0.22], [-1.0, -0.22]],
  /** Lying and hiding: the front paws stay where they were, the hind paws tuck back under the haunches. */
  low: [[0.46, 0.58], [-0.46, 0.58], [0.98, -1.72], [-0.98, -1.72]],
};

export const PAW_NAMES = ["paw_l", "paw_r", "hind_paw_l", "hind_paw_r"] as const;
