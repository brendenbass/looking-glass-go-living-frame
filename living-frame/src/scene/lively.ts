/**
 * The mountainside village's lively parts (`lively=1`; layout and motion: livelyLayout.ts and
 * skierRound.ts; plans: PLAN-depth.md, PLAN-village.md): the climbers on the two books with their
 * ropes, the hot-air balloon, the skiers and the lift's chairs (one person all the way round), and
 * the snow in layers. Two meshes, so two draw calls a view:
 * - **The solid parts** are one mesh rebuilt on the CPU once a frame from the loop's clock, as the
 *   skiers always were, so every view of a frame shows the same moment and the loop repeats
 *   exactly. The people are rigid parts on joints (rig.ts), so a modelled part can replace a coded
 *   one. Unlit: each face's light is worked out here (by day the village's sun and sky, the skiers
 *   and chairs as before; by night a dim blue fill, the piste lamps' pools, the climbers'
 *   headlamps, and the burner lighting the balloon from inside).
 * - **The snow and the glows** are one mesh of quads facing each view: the flakes fall in the
 *   vertex shader on the loop's phase (frontFlakeAt), the glows (headlamps, the flame) are placed
 *   here each frame.
 * Nothing here is built unless `lively=1`, so the village without it is exactly as before.
 */
import { BufferAttribute, BufferGeometry, Color, CustomBlending, DoubleSide, Mesh, MeshBasicMaterial, OneFactor, OneMinusSrcAlphaFactor, ShaderMaterial } from "three";
import { smoothstep, type V3 } from "./globeLayout";
import { JACKETS, SEATS, type Lift, type Slope } from "./mountainLayout";
import {
  BALLOON,
  BODY,
  BODY_BASE,
  CLIMBER_K,
  TEAMS,
  backFlakes,
  balloonAt,
  climberAt,
  coverToWorld,
  fallsOf,
  frontFlakes,
  livelyStage,
  type ClimberPose,
  type FrontFlake,
  type TeamSpec,
} from "./livelyLayout";
import { LIFT_LIVELY, SEAT, SKIER, chairFacing, chairMotion, makeSkierRound, skierAt, skierPhase, type SkierPose, type SkierRound } from "./skierRound";
import { personParts } from "./village/villageModels";
import { swapColours, type LivelyModels } from "./livelyModels";
import { HIDDEN, Tris, ballShape, boneFrame, boxShape, emit, gemShape, scaleShape, upFrame, type Frame, type Shade, type Shape } from "./rig";

const TAU = Math.PI * 2;
function lin(hex: string, k = 1): V3 {
  const c = new Color(hex);
  return [c.r * k, c.g * k, c.b * k];
}
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a: V3) => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => scale(a, 1 / (len(a) || 1));
const BLACK: V3 = [0, 0, 0];
const UP: V3 = [0, 1, 0];

/** The village's day light (snowGlobe.ts): from the left and a little in front, low. */
const SUN_DIR: V3 = unit([-0.85, 0.36, 0.38]);
const DAY = { sky: [0.3, 0.36, 0.48] as V3, ground: [0.22, 0.23, 0.27] as V3, sun: [1.05, 0.97, 0.86] as V3 };
/** By night: a dim blue fill (as the skiers have between lamps) and the village's warm glow from below in front. */
const NIGHT = { sky: [0.17, 0.19, 0.31] as V3, ground: [0.1, 0.1, 0.15] as V3, glowDir: unit([0, -0.35, 1]), glow: [0.16, 0.1, 0.05] as V3 };

const COLOURS = {
  skin: "#f0c8a0",
  trousers: "#56627f",
  boots: "#3b2a1f",
  gloves: "#26262c",
  bolt: "#9aa3ad",
  lampDay: "#5a5f66",
  wicker: "#a8743a",
  rim: "#6b4521",
  burner: "#4d5157",
  passenger: "#35b0ff",
  hat: "#ff3b30",
  rope: "#c9b48a",
  skiTrousers: "#26304a",
  skis: "#2b2b33",
  steel: "#4a4f57",
} as const;

function shoulder(c: number): number {
  return c < 0.8 ? c : 0.8 + 0.2 * (1 - Math.exp(-(c - 0.8) / 0.2));
}

/** A square bar of width w from p to q (a rope, a line), lit by its faces' directions. */
function bar(t: Tris, shade: Shade, p: V3, q: V3, w: number, albedo: V3, hide = false): void {
  const l = len(sub(q, p));
  const f = boneFrame(p, l > 1e-6 ? q : add(p, UP), Math.abs(q[1] - p[1]) > 0.9 * Math.max(l, 1e-6) ? [0, 0, 1] : UP);
  emit(t, boxShape(-w / 2, w / 2, 0, Math.max(l, 1e-4), -w / 2, w / 2, albedo), f, shade, 1, hide || l < 1e-6);
}

/** A box with centre c and unit axes a, b, d and half-sizes (the balloon's parts). */
function box(t: Tris, shade: Shade, c: V3, a: V3, b: V3, d: V3, ha: number, hb: number, hd: number, albedo: V3, hide = false): void {
  emit(t, boxShape(-ha, ha, -hb, hb, -hd, hd, albedo), { o: c, x: a, y: b, z: d }, shade, 1, hide);
}

/** Two-bone reach: the middle joint (elbow, knee) between root a and end b, bending toward `hint`. */
export function reach(a: V3, b: V3, l1: number, l2: number, hint: V3): V3 {
  const d0 = sub(b, a);
  const dist = Math.min(Math.max(len(d0), Math.abs(l1 - l2) + 1e-4), l1 + l2 - 1e-4);
  const u = unit(d0);
  const x = (l1 * l1 - l2 * l2 + dist * dist) / (2 * dist);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  const v = unit(sub(hint, scale(u, dot(hint, u))));
  return add(add(a, scale(u, x)), scale(v, h));
}

/**
 * A limb's part frame from its joint `a` along its bone to `b`, turned about the bone by the limb's
 * bend: its x is the hinge of the joint between `a`-`b` and `b`-`c` (an elbow bends one way, a knee
 * the other: `knee`), leaning to the body's `right` when the limb is straight, so it never flips.
 */
function limbFrame(a: V3, b: V3, c: V3, right: V3, knee: boolean): Frame {
  const y = unit(sub(b, a));
  const u = sub(b, a), v = sub(c, b);
  const h = knee ? cross(v, u) : cross(u, v);
  // the hinge counts fully once the joint is bent a few degrees; straight, the body's right decides
  let x = add(scale(unit(h), Math.min(1, Math.hypot(h[0], h[1], h[2]) * 400)), scale(right, 0.3));
  x = unit(sub(x, scale(y, dot(x, y))));
  return { o: a, x, y, z: cross(x, y) };
}

/**
 * The lower part of a limb turns with the joint above it: its x is that joint's hinge (from the
 * three joints a, b, c), made square to its own bone (from `o` to `end`, default b to c).
 */
function hingeOf(a: V3, b: V3, c: V3, right: V3, knee: boolean, o: V3 = b, end: V3 = c): { x: V3; y: V3; z: V3 } {
  const f = limbFrame(a, b, c, right, knee);
  const y = unit(sub(end, o));
  const x = unit(sub(f.x, scale(y, dot(f.x, y))));
  return { x, y, z: cross(x, y) };
}

/** A joint (local frame on a cover) kept clear of the cover. */
function offCover(q: V3): V3 {
  return [Math.max(q[0], 0.16), q[1], q[2]];
}

// ---------------------------------------------------------------------------------------------
// The parts of the people (each in its own frame: origin at its joint, +y along the bone, +z front)
// ---------------------------------------------------------------------------------------------

/** A climber's parts, in its clothes: made at the first size (BODY_BASE) and grown by CLIMBER_K. */
function climberParts(spec: TeamSpec["climbers"][number]): Record<string, Shape> {
  return Object.fromEntries(Object.entries(climberPartsBase(spec)).map(([k, v]) => [k, scaleShape(v, CLIMBER_K)]));
}
function climberPartsBase(spec: TeamSpec["climbers"][number]): Record<string, Shape> {
  const B = BODY_BASE;
  const jacket = lin(spec.jacket), trousers = lin(COLOURS.trousers), helmet = lin(spec.helmet), skin = lin(COLOURS.skin);
  return {
    // the body: from the hip up; the pack on its back
    torso: [
      ...boxShape(-0.085, 0.085, 0, B.torso + 0.01, -0.06, 0.06, jacket),
      ...boxShape(-0.072, 0.072, -0.06, 0.04, -0.058, 0.058, trousers),
      ...boxShape(-0.07, 0.07, 0.045, 0.235, -0.15, -0.06, lin(spec.pack)),
    ],
    // the head in its helmet, from the neck up
    head: ballShape([0, B.neck + B.head * 0.95, 0.01], B.head, (lat) => (lat > -0.25 ? helmet : skin), 8, 6),
    upper: boxShape(-0.028, 0.028, 0, B.upper, -0.028, 0.028, jacket),
    fore: [...boxShape(-0.025, 0.025, 0, B.fore, -0.025, 0.025, jacket), ...boxShape(-0.03, 0.03, B.fore - 0.03, B.fore + 0.03, -0.03, 0.03, lin(COLOURS.gloves))],
    thigh: boxShape(-0.034, 0.034, 0, B.thigh, -0.034, 0.034, trousers),
    shin: boxShape(-0.03, 0.03, 0, B.shin, -0.03, 0.03, trousers),
    // the boot, in the cover's frame at the foot: its toe toward the cover (-z)
    boot: boxShape(-0.036, 0.036, -0.03, 0.03, -0.055, 0.035, lin(COLOURS.boots)),
  };
}

/** A skier's parts (SKIER sizes), in its jacket, as the village's skiers are dressed. */
function skierParts(jacketHex: string): Record<string, Shape> {
  const S = SKIER;
  const jacket = lin(jacketHex), trousers = lin(COLOURS.skiTrousers), skin = lin(COLOURS.skin);
  return {
    torso: [...boxShape(-0.095, 0.095, 0.05, S.torso + 0.005, -0.065, 0.065, jacket), ...boxShape(-0.085, 0.085, -0.035, 0.06, -0.055, 0.055, trousers)],
    // the head, a little big, in a hat of the jacket's colour
    head: ballShape([0, S.neck + S.head * 0.9, 0.005], S.head, (lat) => (lat > 0.15 ? jacket : skin), 8, 6),
    upper: boxShape(-0.026, 0.026, 0, S.upper, -0.026, 0.026, jacket),
    fore: [...boxShape(-0.023, 0.023, 0, S.fore, -0.023, 0.023, jacket), ...boxShape(-0.025, 0.025, S.fore - 0.02, S.fore + 0.025, -0.025, 0.025, skin)],
    thigh: boxShape(-0.036, 0.036, 0, S.thigh, -0.038, 0.038, trousers),
    shin: boxShape(-0.032, 0.032, 0, S.shin, -0.034, 0.034, trousers),
    // the ski and boot, at the ankle: +y the ski's up, +z along it
    ski: [...skiShape(), ...boxShape(-0.037, 0.037, -S.ankle + 0.015, 0.035, -0.06, 0.075, lin("#3a3d46"))],
  };
}

/** A chair of the lift, in its grip's frame (+y up, +z its heading), its seat in a colour. */
/**
 * A chair of the lift, in its own frame (CHAIR: origin at the grip on the cable, +y up, +z the way
 * it faces): a hanger down behind a low back (to the rider's waist, so the rider shows above it),
 * the seat, and a rail at each side for the rider's arm.
 */
function chairShape(seatHex: string): Shape {
  const h = LIFT_LIVELY.hang, C = CHAIR;
  const steel = lin(COLOURS.steel), seat = lin(seatHex);
  return [
    ...boxShape(-0.018, 0.018, -0.02, 0.02, C.hangerZ - 0.018, 0.018, steel),
    ...boxShape(-0.018, 0.018, -h + C.back, 0.02, C.hangerZ - 0.018, C.hangerZ + 0.018, steel),
    ...boxShape(-C.half, C.half, -h - C.seatT, -h, C.backZ[1], SEAT.front, seat),
    ...boxShape(-C.half, C.half, -h, -h + C.back, C.backZ[0], C.backZ[1], seat),
    ...[-1, 1].flatMap((side) => [
      ...boxShape(side * C.half - 0.015, side * C.half + 0.015, -h + C.rail - 0.0125, -h + C.rail + 0.0125, C.backZ[0] + 0.015, SEAT.front, steel),
      ...boxShape(side * C.half - 0.015, side * C.half + 0.015, -h, -h + C.rail, SEAT.front - 0.025, SEAT.front, steel),
    ]),
  ];
}

/** The stations' wheel: flat, at the cable's height, the cable round its rim (radius as the lift's turn). */
const WHEEL = { r: 0.27, spokes: 6, rimH: 0.035, rimW: 0.03, hub: 0.05, shaft: 0.2 } as const;

/** The wheel's still hub and shaft (they do not turn: a square hub would not look the same a sixth of a turn on). */
function wheelHubShape(): Shape {
  const W = WHEEL, steel = lin("#3a3f46");
  return [...boxShape(-W.hub, W.hub, -0.03, 0.03, -W.hub, W.hub, steel), ...boxShape(-0.016, 0.016, 0.03, W.shaft, -0.016, 0.016, steel)];
}

/** A flat wheel in its own frame (y up, the rim in the xz plane): a dark red rim and six spokes (it looks the same a sixth of a turn on). */
function wheelShape(): Shape {
  const W = WHEEL, red = lin("#7a2620"), rimC = lin("#5a1c18");
  const out: Shape = [];
  const quad = (a: V3, b: V3, c: V3, d: V3, n: V3, col: V3) => {
    out.push({ p: [a, b, c], n: [n, n, n], albedo: col }, { p: [a, c, d], n: [n, n, n], albedo: col });
  };
  const seg = 24, r1 = W.r, r0 = W.r - W.rimW, h = W.rimH / 2;
  for (let k = 0; k < seg; k++) {
    const a0 = (2 * Math.PI * k) / seg, a1 = (2 * Math.PI * (k + 1)) / seg, am = (a0 + a1) / 2;
    const P = (r: number, a: number, y: number): V3 => [r * Math.cos(a), y, r * Math.sin(a)];
    const out_: V3 = [Math.cos(am), 0, Math.sin(am)], in_: V3 = [-Math.cos(am), 0, -Math.sin(am)];
    quad(P(r1, a0, -h), P(r1, a1, -h), P(r1, a1, h), P(r1, a0, h), out_, rimC);
    quad(P(r0, a1, -h), P(r0, a0, -h), P(r0, a0, h), P(r0, a1, h), in_, rimC);
    quad(P(r0, a0, h), P(r1, a0, h), P(r1, a1, h), P(r0, a1, h), [0, 1, 0], red);
    quad(P(r0, a1, -h), P(r1, a1, -h), P(r1, a0, -h), P(r0, a0, -h), [0, -1, 0], red);
  }
  for (let k = 0; k < W.spokes; k++) {
    const a = (2 * Math.PI * k) / W.spokes, c = Math.cos(a), s = Math.sin(a);
    for (const t of boxShape(W.hub * 0.8, r0 + 0.005, -0.008, 0.008, -0.01, 0.01, red)) {
      const rot = (q: V3): V3 => [q[0] * c - q[2] * s, q[1], q[0] * s + q[2] * c];
      out.push({ p: t.p.map(rot) as [V3, V3, V3], n: t.n.map(rot) as [V3, V3, V3], albedo: t.albedo });
    }
  }
  return out;
}

const WHEEL_HUB = wheelHubShape();

/** A ski alone, at the ankle (a modelled boot stands on it). */
function skiShape(): Shape {
  const S = SKIER, dark = lin(COLOURS.skis);
  return [...boxShape(-0.032, 0.032, -S.ankle, -S.ankle + 0.022, -0.25, 0.3, dark), ...boxShape(-0.032, 0.032, -S.ankle + 0.005, -S.ankle + 0.03, 0.3, 0.34, dark)];
}

/** A part of a person for one side (j 0 its right): a modelled part has its R and L, a coded one serves both. */
function sided(parts: Record<string, Shape>, name: string, j: number): Shape {
  return parts[name + (j === 0 ? "R" : "L")] ?? parts[name]!;
}

/** The modelled skier in a jacket (the model's own `#ff3b30`, its hat's stripes with it), its boots on the code's skis. */
function skierModelParts(lm: LivelyModels, jacketHex: string): Record<string, Shape> {
  const p = personParts(lm.skier, { "#ff3b30": jacketHex }).both;
  return { ...p, skiR: [...skiShape(), ...p["bootR"]!], skiL: [...skiShape(), ...p["bootL"]!] };
}

/** The modelled climber in its team's clothes (jacket, pack, helmet swapped at once), grown by CLIMBER_K. */
function climberModelParts(lm: LivelyModels, spec: TeamSpec["climbers"][number]): Record<string, Shape> {
  const swaps = { "#2fb6ff": spec.jacket, "#e8402a": spec.pack, "#ffd21f": spec.helmet };
  return Object.fromEntries(Object.entries(lm.climber.parts).map(([k, v]) => [k, scaleShape(swapColours(v, swaps), CLIMBER_K)]));
}

/** The modelled chair, its seat in a colour. */
function chairModelShape(lm: LivelyModels, seatHex: string): Shape {
  return swapColours(Object.values(lm.liftChair.parts).flat(), { "#ff7a1a": seatHex });
}

/** The chair's sizes (cm, in its frame below the grip; a model of it is cut to these). */
export const CHAIR = { half: 0.23, seatT: 0.045, back: 0.13, backZ: [-0.095, -0.06] as [number, number], rail: 0.11, hangerZ: -0.11 } as const;

/** A sprite of the glow mesh: kind 0 a glow (placed each frame), 1 a flake (falls in the shader). */
interface Sprite { c: V3; size: number; color: V3; alpha: number; kind: 0 | 1 | 2 | 3; flake?: FrontFlake; start?: number }

/** The balloon's envelope, rounder: segments a gore, rings between the profile's points, how far a gore puffs. */
const BALLOON_ROUND = { perGore: 4, rings: 3, puff: 0.06 } as const;

/** The chimneys' smoke (small life, PLAN-village.md section 3): leaning in the wind. */
export const SMOKE = { puffs: 3, size: 0.16, rise: 1.15, lean: 0.75 } as const;
/** Puffs a chimney sends up in a loop (each rises over a third of it, as the village's did). */
const SMOKE_PER_LOOP = 3;
/**
 * The smoke by day: smaller than by night, at most a third as opaque as it was (0.42), a light warm
 * grey (linear), stretched along the wind and thinning out by half its rise (`uSmokeDay` in the shader).
 */
export const SMOKE_DAY = { size: 0.09, alpha: 0.13, colour: [0.6, 0.56, 0.5] as V3, stretch: 1.6 } as const;

/** What the lively parts need of the village: its chimneys' tops and its lit windows. */
export interface VillageBits { chimneys: V3[]; windows: { c: V3; normal: V3; w: number; h: number }[] }

/**
 * The two windows whose curtains move by night (small life): the lowest front windows of the two
 * nearest houses. One is drawn as the other opens, and back again, once a loop.
 */
function curtainWindows(windows: VillageBits["windows"]): VillageBits["windows"] {
  const front = windows.filter((w) => w.normal[2] > 0.9 && Math.abs(w.normal[0]) < 0.1).sort((a, b) => b.c[2] - a.c[2] || a.c[1] - b.c[1]);
  const out: VillageBits["windows"] = [];
  for (const w of front) if (out.length < 2 && out.every((o) => Math.hypot(o.c[0] - w.c[0], o.c[2] - w.c[2]) > 1.0)) out.push(w);
  return out;
}

/** How far a curtain is drawn (0 open .. 1 drawn) at loop phase ph: the first closes as the second opens, mid-loop, and back near the end. */
export function curtainAt(i: number, ph: number): number {
  const t = ph * 16;
  const shut = smoothstep(4.2, 5.4, t) * (1 - smoothstep(12.4, 13.6, t));
  return i === 0 ? shut : 1 - shut;
}

const SPRITE_VERT = /* glsl */ `
uniform float uPhase;
uniform float uSnowIn;
uniform float uSmoke;
uniform float uSmokeDay;
attribute vec2 aCorner;
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
attribute float aKind;
attribute vec4 aFall;
attribute vec4 aBand;
attribute vec4 aSway;
varying vec2 vCorner;
varying vec3 vColor;
varying float vAlpha;
varying float vKind;
void main() {
  vec3 c = position;
  float fade = 1.0;
  float push = 0.0;
  float size = aSize;
  float stretch = 1.0;
  if (aKind > 1.5 && aKind < 2.5) {
    // a puff of chimney smoke: it rises, swells and thins, and leans over more the higher it gets,
    // the wind gusting twice a loop (whole numbers of puffs and gusts a loop, so the loop closes)
    float q = fract(aSway.z + ${SMOKE_PER_LOOP.toFixed(1)} * uPhase);
    float gust = 1.0 + 0.3 * sin(6.2831853 * (2.0 * uPhase + aSway.z));
    c = position + vec3(${SMOKE.lean.toFixed(3)} * gust * pow(q, 1.6) + 0.035 * sin(6.2831853 * (1.5 * q + aSway.z)), ${SMOKE.rise.toFixed(3)} * q, 0.0);
    size = aSize * (0.45 + 1.5 * q);
    fade = smoothstep(0.0, 0.12, q) * (1.0 - smoothstep(mix(0.45, 0.2, uSmokeDay), mix(1.0, 0.75, uSmokeDay), q)) * uSmoke;
    stretch = 1.0 + uSmokeDay * ${SMOKE_DAY.stretch.toFixed(2)} * q;
  } else if (aKind > 0.5) {
    // a flake: whole falls a loop, shown only between yLo and yHi (frontFlakeAt in livelyLayout.ts)
    float fall = fract(aFall.x + aSway.w * uPhase);
    float y = aFall.y - fall * (aFall.y - aFall.z);
    float a = 6.2831853 * aFall.w * uPhase + aSway.y;
    c = vec3(position.x + aSway.x * sin(a), y, position.z + 0.5 * aSway.x * cos(a));
    fade = (1.0 - smoothstep(aBand.x - aBand.z, aBand.x, y)) * smoothstep(aBand.y, aBand.y + aBand.w, y);
    fade *= smoothstep(aSway.z, aSway.z + 0.15, uSnowIn);
  } else {
    // a glow: a little nearer the eye along the line to its source, so the source does not cut it
    push = aSize * 0.45;
  }
  vec4 mv = modelViewMatrix * vec4(c, 1.0);
  mv.xyz -= normalize(mv.xyz) * push;
  mv.xy += aCorner * size * vec2(stretch, 1.0);
  gl_Position = projectionMatrix * mv;
  vCorner = aCorner;
  vColor = aColor * fade;
  vAlpha = aAlpha * fade;
  vKind = aKind;
}`;

const SPRITE_FRAG = /* glsl */ `
varying vec2 vCorner;
varying vec3 vColor;
varying float vAlpha;
varying float vKind;
void main() {
  float r = length(vCorner);
  float a;
  // a front flake: a soft blur with no edge; a puff: soft and wide; a flake behind: a soft round
  // disc; a glow: a narrow Gaussian well inside its quad
  if (vKind > 2.5) a = exp(-r * r * 3.6) * (1.0 - smoothstep(0.45, 1.0, r));
  else if (vKind > 1.5) a = exp(-r * r * 3.0) * (1.0 - smoothstep(0.7, 1.0, r));
  else if (vKind > 0.5) a = exp(-r * r * 2.4) * (1.0 - smoothstep(0.7, 1.0, r));
  else a = exp(-r * r * 9.0) * (1.0 - smoothstep(0.85, 1.0, r));
  gl_FragColor = vec4(vColor * a, vAlpha * a);
  #include <colorspace_fragment>
}`;

export interface LivelyDescription {
  frontFlakes: number;
  backFlakes: number;
  climbers: number;
  skiers: number;
  triangles: { solid: number; sprites: number };
  meshes: number;
}

/** The skiers' and chairs' setting: the slope, the lively lift, the piste lamps' pools by night. */
export interface SkierSetting {
  slope: Slope;
  lift: Lift;
  lamps: { pos: V3; color: V3; r0: number; range: number }[];
}

/** Where the climbers' headlamps and the burner's flame are this frame (world), and how bright. */
interface Glow { c: V3; k: number }

/** What the shelf's lights need from the lively parts this frame (the burner's place and strength). */
export interface LivelyLights { burner: V3; burn: number; rest: number }

export class LivelyParts {
  readonly solid: Mesh;
  readonly sprites: Mesh;
  private readonly tris = new Tris();
  private readonly geom = new BufferGeometry();
  private readonly mat: MeshBasicMaterial;
  private readonly sgeom = new BufferGeometry();
  private readonly smat: ShaderMaterial;
  private readonly phase = { value: 0 };
  private readonly snowIn = { value: 1 };
  private readonly smoke = { value: 1 };
  private readonly flakes: FrontFlake[];
  private readonly back: FrontFlake[];
  private readonly glowSprites: { index: number; color: V3; size: number }[] = [];
  private readonly glows: Glow[] = [];
  /** Where each climber's body is in the solid mesh (vertex ranges), for the checks. */
  readonly climberSpans: [number, number][] = [];
  private readonly climberShapes: Record<string, Shape>[][];
  private readonly skierShapes: Record<string, Shape>[];
  /** The balloon's passenger: the modelled skier's upper body in its own jacket, if the models are in. */
  private readonly passenger: Record<string, Shape> | null;
  /** The two windows whose curtains are drawn and opened by night (small life). */
  private readonly curtains: { c: V3; normal: V3; w: number; h: number }[];
  private readonly chairShapes: Shape[];
  /** The stations' wheel (with the modelled pieces, whose own wheel is left out), and its turn a loop. */
  private readonly wheel: Shape | null;
  private readonly wheelTurn: number;
  readonly round: SkierRound | null;
  /** The burner this frame, for the light it throws on the shelf. */
  readonly lights: LivelyLights = { burner: [0, -50, 0], burn: 0, rest: 0 };

  constructor(
    private readonly night: boolean,
    readonly loopS: number,
    private readonly skiers: SkierSetting | null = null,
    land: (x: number, z: number) => number = () => 0,
    private readonly village: VillageBits = { chimneys: [], windows: [] },
    models: LivelyModels | null = null,
  ) {
    this.curtains = curtainWindows(village.windows);
    // the people and the chairs: the modelled pieces if they are in, else the coded shapes
    this.climberShapes = TEAMS.map((team) => team.climbers.map((c) => (models ? climberModelParts(models, c) : climberParts(c))));
    this.skierShapes = [0, 1].map((i) => (models ? skierModelParts(models, JACKETS[i]!) : skierParts(JACKETS[i]!)));
    this.chairShapes = [0, 1].map((i) => (models ? chairModelShape(models, SEATS[i]!) : chairShape(SEATS[i]!)));
    this.passenger = models ? personParts(models.skier, { "#ff3b30": COLOURS.passenger }).both : null;
    this.round = skiers ? makeSkierRound(skiers.slope, skiers.lift, loopS) : null;
    this.wheel = models && this.round ? wheelShape() : null;
    // the cable runs the loop once a round (R.periodS); the wheel turns that far over its rim, rounded
    // to whole turns a loop (so every spoke is back in its own place when the loop closes)
    const R = this.round;
    const turn = 2 * Math.PI;
    this.wheelTurn = R ? Math.max(1, Math.round(((R.lift.loop.length * loopS) / R.periodS / WHEEL.r) / turn)) * turn : 0;
    this.flakes = frontFlakes(loopS);
    this.back = backFlakes(loopS, land);
    // the first frame sizes the arrays
    this.build(0, 0, 1, 1);
    this.tris.freeze();
    this.geom.setAttribute("position", new BufferAttribute(this.tris.pos as Float32Array, 3));
    this.geom.setAttribute("color", new BufferAttribute(this.tris.col as Float32Array, 3));
    this.mat = new MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: DoubleSide });
    this.solid = new Mesh(this.geom, this.mat);
    this.solid.name = "snow-globe-lively";
    this.solid.frustumCulled = false;

    const sprites: Sprite[] = [];
    const flakeCol: V3 = this.night ? [0.66, 0.72, 0.9] : [0.96, 0.97, 1.0];
    // the front flakes (kind 3) are drawn softer at the edge than those behind, so they read as soft snow, not discs
    [...this.flakes, ...this.back].forEach((f, i) => sprites.push({ c: [f.x, f.yTop, f.z], size: f.r, color: scale(flakeCol, 0.9 * f.bright), alpha: f.alpha * f.bright, kind: i < this.flakes.length ? 3 : 1, flake: f, start: ((i * 0.6180339887 + 0.3) % 1) * 0.8 }));
    // the chimneys' smoke, leaning in the wind: three puffs a chimney, each rising over a third of the loop
    // by day thin warm grey wisps (SMOKE_DAY), by night a little fainter than before
    for (const top of this.village.chimneys) for (let k = 0; k < SMOKE.puffs; k++) {
      const d = SMOKE_DAY;
      sprites.push(this.night
        ? { c: top, size: SMOKE.size, color: [0.045, 0.05, 0.072], alpha: 0.19, kind: 2, start: k / SMOKE.puffs }
        : { c: top, size: d.size, color: scale(d.colour, d.alpha), alpha: d.alpha, kind: 2, start: k / SMOKE.puffs });
    }
    for (let g = 0; g < this.glows.length; g++) {
      const burner = g === this.glows.length - 1;
      const color: V3 = burner ? [1.0, 0.58, 0.2] : [1.0, 0.9, 0.66];
      this.glowSprites.push({ index: sprites.length, color: scale(color, burner ? (this.night ? 0.45 : 0.22) : 0.4), size: burner ? 0.4 : 0.13 });
      sprites.push({ c: [0, -50, 0], size: burner ? 0.4 : 0.13, color: BLACK, alpha: 0, kind: 0 });
    }
    const n = sprites.length;
    const pos = new Float32Array(n * 12), corner = new Float32Array(n * 8), size = new Float32Array(n * 4), color = new Float32Array(n * 12);
    const alpha = new Float32Array(n * 4), kind = new Float32Array(n * 4), fall = new Float32Array(n * 16), band = new Float32Array(n * 16), sway = new Float32Array(n * 16);
    const idx: number[] = [];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    sprites.forEach((sp, i) => {
      for (let c = 0; c < 4; c++) {
        const vi = i * 4 + c;
        pos.set(sp.c, vi * 3);
        corner.set(corners[c]!, vi * 2);
        size[vi] = sp.size;
        color.set(sp.color, vi * 3);
        alpha[vi] = sp.alpha;
        kind[vi] = sp.kind;
        if (sp.kind === 2) sway.set([0, 0, sp.start ?? 0, 0], vi * 4);
        if (sp.flake) {
          const f = sp.flake;
          fall.set([f.y0, f.yTop, f.yBot, f.cycles], vi * 4);
          band.set([f.yHi, f.yLo, f.fadeTop, f.fadeBottom], vi * 4);
          sway.set([f.amp, f.phase, sp.start ?? 0, fallsOf(f)], vi * 4);
        }
      }
      idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
    });
    const g = this.sgeom;
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("aCorner", new BufferAttribute(corner, 2));
    g.setAttribute("aSize", new BufferAttribute(size, 1));
    g.setAttribute("aColor", new BufferAttribute(color, 3));
    g.setAttribute("aAlpha", new BufferAttribute(alpha, 1));
    g.setAttribute("aKind", new BufferAttribute(kind, 1));
    g.setAttribute("aFall", new BufferAttribute(fall, 4));
    g.setAttribute("aBand", new BufferAttribute(band, 4));
    g.setAttribute("aSway", new BufferAttribute(sway, 4));
    g.setIndex(idx);
    this.smat = new ShaderMaterial({
      vertexShader: SPRITE_VERT,
      fragmentShader: SPRITE_FRAG,
      uniforms: { uPhase: this.phase, uSnowIn: this.snowIn, uSmoke: this.smoke, uSmokeDay: { value: this.night ? 0 : 1 } },
      transparent: true,
      depthWrite: false,
      blending: CustomBlending,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      toneMapped: false,
    });
    this.sprites = new Mesh(g, this.smat);
    this.sprites.name = "snow-globe-lively-snow-and-glows";
    this.sprites.frustumCulled = false;
    this.update(0, 0, 1, 1);
  }

  /**
   * Everything at loop time `loopT` (s; its phase `ph`): `inK` how far the lively parts are in
   * (livelyViewAt), `snowIn` the falling snow, `grow` the village's arrival (the skiers and chairs
   * come with the lift, as before).
   */
  update(loopT: number, ph: number, inK: number, snowIn: number, grow = 1): void {
    this.phase.value = ph;
    this.snowIn.value = snowIn;
    this.build(loopT, ph, inK, grow);
    (this.geom.getAttribute("position") as BufferAttribute).needsUpdate = true;
    (this.geom.getAttribute("color") as BufferAttribute).needsUpdate = true;
    const pos = this.sgeom.getAttribute("position") as BufferAttribute | undefined;
    const col = this.sgeom.getAttribute("aColor") as BufferAttribute | undefined;
    if (!pos || !col) return;
    this.glowSprites.forEach((s, g) => {
      const gl = this.glows[g]!;
      for (let c = 0; c < 4; c++) {
        const vi = s.index * 4 + c;
        pos.setXYZ(vi, gl.c[0], gl.c[1], gl.c[2]);
        col.setXYZ(vi, s.color[0] * gl.k, s.color[1] * gl.k, s.color[2] * gl.k);
      }
    });
    pos.needsUpdate = true;
    col.needsUpdate = true;
  }

  /** The light on a face (linear albedo times light, with the village's gentle shoulder). */
  private shadeFor(extra?: (n: V3, p: V3) => V3, nightK = 1): Shade {
    return (albedo, n, p) => {
      const hemi = 0.5 + 0.5 * n[1];
      let l: V3;
      if (this.night) {
        l = add(scale(NIGHT.sky, hemi), scale(NIGHT.ground, 1 - hemi));
        l = scale(add(l, scale(NIGHT.glow, Math.max(0, dot(n, NIGHT.glowDir)))), nightK);
      } else {
        l = add(scale(DAY.sky, hemi), scale(DAY.ground, 1 - hemi));
        l = add(l, scale(DAY.sun, Math.max(0, dot(n, SUN_DIR))));
      }
      if (extra) l = add(l, extra(n, p));
      return [shoulder(albedo[0] * l[0]), shoulder(albedo[1] * l[1]), shoulder(albedo[2] * l[2])];
    };
  }

  /**
   * The skiers' and chairs' light, as the village's always had: by day each face by the way it
   * looks (a soft top light); by night that times the lamps' pools on a dim blue fill.
   */
  private skierShade(): Shade {
    const lamps = this.skiers?.lamps ?? [];
    return (albedo, n, p) => {
      const k = 0.775 + 0.275 * n[1] + 0.05 * n[2] - 0.1 * n[0];
      let l: V3 = [1, 1, 1];
      if (this.night) {
        l = [0.2, 0.22, 0.34];
        for (const lp of lamps) {
          const d = Math.hypot(lp.pos[0] - p[0], lp.pos[1] - p[1], lp.pos[2] - p[2]);
          if (d >= lp.range) continue;
          const f = (1 / (1 + (d / lp.r0) ** 2)) * (1 - Math.min(1, Math.max(0, (d - 0.6 * lp.range) / (0.4 * lp.range))));
          l = [l[0] + lp.color[0] * f * this.lampsOn, l[1] + lp.color[1] * f * this.lampsOn, l[2] + lp.color[2] * f * this.lampsOn];
        }
      }
      return [Math.min(1, albedo[0] * k * l[0]), Math.min(1, albedo[1] * k * l[1]), Math.min(1, albedo[2] * k * l[2])];
    };
  }
  private lampsOn = 1;

  /** How far the piste lamps are on (they light the skiers at night). */
  setLamps(on: number): void {
    this.lampsOn = on;
  }

  private build(loopT: number, ph: number, inK: number, grow: number): void {
    const t = this.tris;
    t.reset();
    this.glows.length = 0;
    this.climberSpans.length = 0;
    TEAMS.forEach((team, ti) => this.team(team, ti, ph, inK));
    this.balloon(ph, inK);
    this.curtainsAt(ph, grow);
    if (this.round) this.skiersAndChairs(loopT, grow);
    if (t.fixed) t.finish();
  }

  // ---- the climbers ----

  private team(team: TeamSpec, ti: number, ph: number, inK: number): void {
    const t = this.tris;
    const shade = this.shadeFor();
    const ropeK = livelyStage(team.id === "red" ? "redRope" : "greenRope", inK);
    const bodyK = livelyStage(team.id, inK);
    const n = team.climbers.length;
    const poses: ClimberPose[] = team.climbers.map((_, i) => climberAt(team, i, ph));
    const W = (q: V3) => coverToWorld(team, q);
    // the rope: from its bolt, through each climber's hands, to its free end
    const pts: V3[] = [[0.03, team.anchor, 0]];
    poses.forEach((p) => {
      // the rope runs through each hand on it; a hand letting go of it leaves it to the other
      const [a, b] = p.hands as [V3, V3];
      const ga = p.grip[0], gb = p.grip[1];
      const m = Math.max(1e-6, Math.max(ga, gb));
      const pa = add(b, scale(sub(a, b), ga / m)), pb = add(a, scale(sub(b, a), gb / m));
      const [h0, h1] = pa[1] >= pb[1] ? [pa, pb] : [pb, pa];
      pts.push([h0[0], h0[1], 0], [h1[0], h1[1], 0]);
    });
    const last = pts[pts.length - 1]!;
    pts.push([0.04 + 0.4 * last[0] + 0.02 * Math.sin(TAU * 2 * ph + (team.side > 0 ? 1 : 0)), team.ropeEnd, 0.015 * Math.sin(TAU * ph)]);
    // arriving, the rope drops from its bolt; the rest of it waits at its lowest shown point
    let total = 0;
    for (let i = 1; i < pts.length; i++) total += len(sub(pts[i]!, pts[i - 1]!));
    let left = total * ropeK;
    const shown: V3[] = [pts[0]!];
    for (let i = 1; i < pts.length; i++) {
      const a = pts[i - 1]!, b = pts[i]!;
      const l = len(sub(b, a));
      if (left >= l) {
        shown.push(b);
        left -= l;
      } else if (left > 0) {
        shown.push(add(a, scale(sub(b, a), left / l)));
        left = 0;
      } else shown.push(shown[i - 1]!);
    }
    const ropeCol = lin(team.rope);
    for (let i = 1; i < shown.length; i++) bar(t, shade, W(shown[i - 1]!), W(shown[i]!), 0.042, ropeCol, ropeK <= 0);
    // the bolt
    box(t, shade, W([0.025, team.anchor + 0.02, 0]), [-team.side, 0, 0], UP, [0, 0, 1], 0.025, 0.045, 0.035, lin(COLOURS.bolt), ropeK <= 0);
    // the climbers, the leader first, then each below it
    poses.forEach((p, i) => {
      const from = t.n;
      this.climber(team, this.climberShapes[ti]![i]!, p, smoothstep(i / (n + 1), (i + 2) / (n + 1), bodyK));
      this.climberSpans.push([from, t.n]);
    });
  }

  /** One climber from its pose (local frame on its cover), as parts on joints, grown to k from its middle (arriving and leaving). */
  private climber(team: TeamSpec, parts: Record<string, Shape>, p: ClimberPose, k: number): void {
    const t = this.tris;
    const hide = k <= 0;
    const dark = smoothstep(0, 0.8, k);
    const base = this.shadeFor();
    const shade: Shade = (a, nn, pp) => scale(base(a, nn, pp), dark);
    const B = BODY;
    const f: V3 = [-Math.cos(p.yaw), 0, Math.sin(p.yaw)];
    const r: V3 = [-f[2], 0, f[0]];
    const T = unit(add(scale(UP, Math.cos(p.lean)), scale(f, -Math.sin(p.lean))));
    const hip = p.hip;
    const sh = add(hip, scale(T, B.torso));
    const neck = sh;
    const face = unit(add(scale(f, Math.cos(p.look)), scale(UP, Math.sin(p.look))));
    const mid = coverToWorld(team, add(hip, scale(T, 0.12 * CLIMBER_K)));
    const W = (q: V3) => coverToWorld(team, q);
    const D = (d: V3): V3 => unit([-team.side * d[0], d[1], d[2]]);
    const grow = { about: mid, k };
    const put = (shape: Shape, fr: Frame) => emit(t, shape, fr, shade, 1, hide, grow);
    put(parts.torso!, upFrame(W(hip), D(T), D(f)));
    // the head turns to look up or down: its up tilts with its face
    const headUp = unit(sub(T, scale(face, dot(T, face) * 0.6)));
    put(parts.head!, upFrame(W(neck), D(headUp), D(face)));
    const lamp = add(add(neck, scale(T, B.neck + B.head * 0.95 + 0.035 * CLIMBER_K)), scale(face, B.head * 0.98));
    emit(t, gemShape([0, 0, 0], 0.024 * CLIMBER_K, this.night ? [1.0, 0.92, 0.7] : scale(lin(COLOURS.lampDay), 0.6)), upFrame(W(lamp), UP, D(face)), () => BLACK, 1, hide, grow, dark);
    this.glows.push({ c: add(mid, scale(sub(W(lamp), mid), k)), k: this.night ? dark : 0 });
    for (const j of [0, 1]) {
      const sgn = j === 0 ? 1 : -1;
      const shoulderJ = add(sh, scale(r, sgn * B.shoulder));
      const hand = p.hands[j]!;
      // elbows out to the sides and a little down; elbows and knees never into the cover, whichever way the body has turned
      const elbow = offCover(reach(shoulderJ, hand, B.upper, B.fore, add(add(scale(UP, -0.3), scale(r, sgn)), [0.3, 0, 0])));
      const rightW = unit(cross(D(f), UP));
      put(sided(parts, "upper", j), limbFrame(W(shoulderJ), W(elbow), W(hand), rightW, false));
      put(sided(parts, "fore", j), { ...limbFrame(W(elbow), W(add(elbow, scale(unit(sub(hand, elbow)), B.fore))), W(add(hand, sub(hand, elbow))), rightW, false), ...hingeOf(W(shoulderJ), W(elbow), W(hand), rightW, false) });
      const hipJ = add(hip, scale(r, sgn * B.hip));
      const foot = p.feet[j]!;
      // knees forward (toward the cover while climbing) and up, as when sitting back on a rope
      const knee = offCover(reach(hipJ, foot, B.thigh, B.shin, add(add(scale(UP, 0.8), scale(f, 0.5)), scale(r, sgn * 0.2))));
      put(sided(parts, "thigh", j), limbFrame(W(hipJ), W(knee), W(foot), rightW, true));
      put(sided(parts, "shin", j), { ...limbFrame(W(knee), W(add(knee, scale(unit(sub(foot, knee)), B.shin))), W(foot), rightW, true), ...hingeOf(W(hipJ), W(knee), W(foot), rightW, true, W(knee), W(foot)) });
      // the boot, its toe to the cover whichever way the body faces (BODY.footOut: never into it)
      put(sided(parts, "boot", j), upFrame(W(foot), UP, D([-1, 0, 0])));
    }
  }

  // ---- the balloon ----

  /** The balloon: its striped envelope (lit from inside by its burner at night), basket, burner, lines and waving passenger. */
  private balloon(ph: number, inK: number): void {
    const t = this.tris;
    const k = livelyStage("balloon", inK);
    const hide = k <= 0;
    const s = balloonAt(ph, k);
    const flame = s.rest + s.burn;
    const cy = Math.cos(s.yaw), sy = Math.sin(s.yaw), cr = Math.cos(s.roll), sr = Math.sin(s.roll), cp = Math.cos(s.pitch), sp = Math.sin(s.pitch);
    const rot = (q: V3): V3 => {
      // pitch (about x), roll (about z), yaw (about y)
      let [x, y, z] = q;
      [y, z] = [y * cp - z * sp, y * sp + z * cp];
      [x, y] = [x * cr - y * sr, x * sr + y * cr];
      return [x * cy + z * sy, y, -x * sy + z * cy];
    };
    const W = (q: V3): V3 => add(s.mouth, rot(q));
    const flamePos: V3 = [0, -0.03, 0];
    this.lights.burner = hide ? [0, -50, 0] : W(flamePos);
    this.lights.burn = hide ? 0 : s.burn;
    this.lights.rest = hide ? 0 : s.rest;
    const burnerLight = (n: V3, p: V3): V3 => {
      // the flame lights what is near it (the basket's rim, the passenger's top), by night most
      const d = sub(W(flamePos), p);
      const dist = len(d);
      const c = Math.max(0, dot(n, scale(d, 1 / (dist || 1))));
      const k2 = (this.night ? 0.9 : 0.25) * flame * c / (1 + (dist / 0.25) ** 2);
      return [k2, k2 * 0.62, k2 * 0.28];
    };
    // high over the village at night it is dark but for its own flame
    const shade = this.shadeFor(burnerLight, 0.38);
    const prof = BALLOON.profile;
    const ringsH: number[] = [];
    for (let i = 0; i < prof.length - 1; i++) for (let q = 0; q < BALLOON_ROUND.rings; q++) ringsH.push(prof[i]![0] + ((prof[i + 1]![0] - prof[i]![0]) * q) / BALLOON_ROUND.rings);
    ringsH.push(prof[prof.length - 1]![0]);
    const rAt = (h: number) => {
      let i = 0;
      while (i < prof.length - 2 && prof[i + 1]![0] < h) i++;
      const [h0, r0] = prof[i]!, [h1, r1] = prof[i + 1]!;
      const u = (h - h0) / (h1 - h0);
      return r0 + (r1 - r0) * (0.5 - 0.5 * Math.cos(Math.PI * u));
    };
    const segs = BALLOON.gores * BALLOON_ROUND.perGore;
    const glow = this.night ? flame : 0;
    const vtx = (i: number, j: number): { p: V3; n: V3; h: number } => {
      const h = ringsH[i]!;
      const a = (TAU * j) / segs;
      // each gore puffs out a little between its seams (a smooth swell, nothing at the seams)
      const bulge = 1 + BALLOON_ROUND.puff * Math.abs(Math.sin((a * BALLOON.gores) / 2)) ** 0.8;
      const r = rAt(h) * bulge;
      const dh = 0.02;
      const dr = (rAt(Math.min(2, h + dh)) - rAt(Math.max(0, h - dh))) / (2 * dh);
      return { p: [r * Math.cos(a), h, r * Math.sin(a)], n: unit([Math.cos(a), -dr, Math.sin(a)]), h };
    };
    const lightUp = (albedo: V3, n: V3, p: V3, h: number): V3 => {
      const c = shade(albedo, rot(n), p);
      if (glow <= 0) return c;
      // lit from inside: the fabric glows in its own colours, most near the flame
      const g = glow * (0.55 + 0.6 * (1 - h / 2)) * 1.15;
      return [shoulder(c[0] + albedo[0] * g), shoulder(c[1] + albedo[1] * g * 0.92), shoulder(c[2] + albedo[2] * g * 0.8)];
    };
    for (let i = 0; i < ringsH.length - 1; i++) {
      for (let j = 0; j < segs; j++) {
        const gore = Math.floor(j / BALLOON_ROUND.perGore);
        const albedo = ringsH[i]! < 0.2 ? lin(BALLOON.skirt) : lin(BALLOON.colors[gore % 2]!);
        const a = vtx(i, j), b = vtx(i, j + 1), c = vtx(i + 1, j), d = vtx(i + 1, j + 1);
        const pw = (v: { p: V3 }) => (hide ? HIDDEN : W(v.p));
        const cw = (v: { p: V3; n: V3; h: number }) => lightUp(albedo, v.n, W(v.p), v.h);
        t.vert(pw(a), cw(a)); t.vert(pw(c), cw(c)); t.vert(pw(d), cw(d));
        t.vert(pw(a), cw(a)); t.vert(pw(d), cw(d)); t.vert(pw(b), cw(b));
      }
    }
    const X = rot([1, 0, 0]), Y = rot([0, 1, 0]), Z = rot([0, 0, 1]);
    box(t, shade, W([0, -0.1, 0]), X, Y, Z, 0.07, 0.03, 0.07, lin(COLOURS.burner), hide);
    // the flame: small and steady at rest, tall and uneven while it burns
    const fl = 0.03 + 0.075 * s.burn;
    emit(t, gemShape([0, 0, 0], fl, [1.0, 0.7, 0.28]), { o: W([0, -0.06 + fl, 0]), x: X, y: Y, z: Z }, () => BLACK, 1, hide, undefined, this.night ? Math.min(1.2, 0.6 + flame) : Math.min(1, flame * 1.6));
    this.glows.push({ c: W([0, -0.06 + fl, 0]), k: hide ? 0 : this.night ? flame * 1.4 : s.burn });
    const bw = BALLOON.basket.w / 2, top = -BALLOON.basket.below;
    for (let q = 0; q < 4; q++) {
      const a = Math.PI / 4 + (q * Math.PI) / 2;
      bar(t, shade, W([0.16 * Math.cos(a), 0.02, 0.16 * Math.sin(a)]), W([bw * 0.9 * Math.sign(Math.cos(a)), top, bw * 0.9 * Math.sign(Math.sin(a))]), 0.028, lin(COLOURS.rope), hide);
    }
    const bh = BALLOON.basket.h;
    box(t, shade, W([0, top - bh / 2, 0]), X, Y, Z, bw, bh / 2, bw, lin(COLOURS.wicker), hide);
    box(t, shade, W([0, top - 0.012, 0]), X, Y, Z, bw + 0.012, 0.022, bw + 0.012, lin(COLOURS.rim), hide);
    // the passenger, facing the viewer, waving as the balloon comes near
    const pz = 0.03;
    if (this.passenger) {
      this.passengerModel(W, X, Y, Z, top, pz, s, shade, hide);
      return;
    }
    box(t, shade, W([0, top + 0.06, pz]), X, Y, Z, 0.07, 0.085, 0.055, lin(COLOURS.passenger), hide);
    emit(t, ballShape([0, 0, 0], 0.075, (lat) => (lat > 0.35 ? lin(COLOURS.hat) : lin(COLOURS.skin)), 8, 5), { o: W([0, top + 0.215, pz]), x: X, y: Y, z: Z }, shade, 1, hide);
    box(t, shade, W([0, top + 0.305, pz]), X, Y, Z, 0.022, 0.022, 0.022, lin("#ffffff"), hide);
    const shR: V3 = [-0.075, top + 0.12, pz];
    const handUp: V3 = [-0.12 - 0.1 * Math.sin(s.arm), top + 0.12 + 0.2 * s.wave + 0.02, pz + 0.03];
    const handRest: V3 = [-0.12, top + 0.005, pz + 0.1];
    const hand: V3 = [handRest[0] + (handUp[0] - handRest[0]) * s.wave, handRest[1] + (handUp[1] - handRest[1]) * s.wave, handRest[2] + (handUp[2] - handRest[2]) * s.wave];
    const elbow = reach(shR, hand, 0.1, 0.1, [-1, -0.4, 0.3]);
    bar(t, shade, W(shR), W(elbow), 0.04, lin(COLOURS.passenger), hide);
    bar(t, shade, W(elbow), W(hand), 0.036, lin(COLOURS.passenger), hide);
    const shL: V3 = [0.075, top + 0.12, pz];
    const handL: V3 = [0.12, top + 0.005, pz + 0.1];
    const elbowL = reach(shL, handL, 0.1, 0.1, [1, -0.4, 0.3]);
    bar(t, shade, W(shL), W(elbowL), 0.04, lin(COLOURS.passenger), hide);
    bar(t, shade, W(elbowL), W(handL), 0.036, lin(COLOURS.passenger), hide);
  }

  /**
   * The modelled passenger: the skier's body from the waist up (its hips just under the basket's rim)
   * and head, its arms on the rim, the right one waving as the balloon comes near.
   */
  private passengerModel(W: (q: V3) => V3, X: V3, Y: V3, Z: V3, top: number, pz: number, s: ReturnType<typeof balloonAt>, shade: Shade, hide: boolean): void {
    const S = SKIER, P = this.passenger!;
    const hipL: V3 = [0, top - 0.09, pz];
    const fr = (o: V3): Frame => ({ o: W(o), x: X, y: Y, z: Z });
    emit(this.tris, P["torso"]!, fr(hipL), shade, 1, hide);
    emit(this.tris, P["head"]!, fr([0, top - 0.09 + S.torso, pz]), shade, 1, hide);
    for (const j of [0, 1]) {
      const sgn = j === 0 ? -1 : 1; // its right is the viewer's left (it faces +z)
      const sh: V3 = [sgn * S.shoulder, top - 0.09 + S.torso - 0.035, pz];
      const rest: V3 = [sgn * 0.13, top + 0.005, pz + 0.1];
      const up: V3 = [sgn * (0.13 + 0.1 * Math.sin(s.arm)), sh[1] + 0.2, pz + 0.03];
      const hand: V3 = j === 0 ? [rest[0] + (up[0] - rest[0]) * s.wave, rest[1] + (up[1] - rest[1]) * s.wave, rest[2] + (up[2] - rest[2]) * s.wave] : rest;
      const elbow = reach(sh, hand, S.upper, S.fore, [sgn, -0.4, 0.3]);
      const fore = add(elbow, scale(unit(sub(hand, elbow)), S.fore));
      emit(this.tris, sided(P, "upper", j), { ...boneFrame(W(sh), W(elbow), Z) }, shade, 1, hide);
      emit(this.tris, sided(P, "fore", j), { ...boneFrame(W(elbow), W(fore), Z) }, shade, 1, hide);
    }
  }

  /** Two curtains inside lit windows, by night: one drawn (rolled down from the top) as the other opens. */
  private curtainsAt(ph: number, grow: number): void {
    const lit = this.night ? smoothstep(0.88, 1, grow) : 0;
    this.curtains.forEach((w, i) => {
      const k = curtainAt(i, ph);
      const hide = lit <= 0 || k <= 0.001;
      // a warm cloth lit from behind, just inside the glass: it hangs from the window's top
      const right = unit(cross(UP, w.normal));
      const top = add(add(w.c, scale(UP, w.h / 2)), scale(w.normal, 0.016));
      const h = w.h * k;
      const fr: Frame = { o: add(top, scale(UP, -h / 2)), x: right, y: UP, z: w.normal };
      emit(this.tris, boxShape(-w.w / 2, w.w / 2, -h / 2, h / 2, -0.004, 0.004, BLACK, [0.42, 0.2, 0.07]), fr, () => BLACK, 1, hide, undefined, lit);
    });
    this.smoke.value = smoothstep(0.75, 0.95, grow);
  }

  // ---- the skiers and the chairs ----

  /** Each skier at its place on its round, and each chair; both grown with the lift while the village arrives. */
  private skiersAndChairs(loopT: number, grow: number): void {
    const R = this.round!;
    const lift = R.lift;
    const K = 4;
    // the skiers and chairs come with the lift as the village arrives (globeLayout.ts GROW, the lift's turn)
    const size = smoothstep(0.75, 0.9, grow);
    const hide = size <= 0;
    const shade = this.skierShade();
    for (let i = 0; i < K; i++) {
      const u = skierPhase(loopT, R.periodS, i, K);
      // the chair
      const g = lift.loop.at(u).p, h = chairFacing(lift, R.periodS, u);
      const m = chairMotion(lift, R.periodS, u);
      const side = unit(cross(h, UP));
      const c = Math.cos(m.pitch), s = Math.sin(m.pitch);
      const yAx: V3 = add(scale(UP, c), scale(h, -s)), zAx: V3 = add(scale(h, c), scale(UP, s));
      const fr: Frame = { o: [g[0], g[1] + m.dip, g[2]], x: scale(side, -1), y: yAx, z: zAx };
      emit(this.tris, this.chairShapes[i % 2]!, fr, shade, 1, hide, { about: g, k: size });
      // its skier
      this.skier(skierAt(R, u), this.skierShapes[i % 2]!, shade, hide, size);
    }
    // the stations' wheels, turning with the cable (whole turns a loop, so it closes)
    if (this.wheel) {
      const x = loopT / this.loopS;
      const th = this.wheelTurn * (x - Math.floor(x));
      const c = Math.cos(th), s = Math.sin(th);
      for (const at of [lift.bottom, lift.top]) {
        const fr: Frame = { o: at, x: [c, 0, s], y: UP, z: [-s, 0, c] };
        emit(this.tris, this.wheel, fr, shade, 1, hide, { about: at, k: size });
        emit(this.tris, WHEEL_HUB, { o: at, x: [1, 0, 0], y: UP, z: [0, 0, 1] }, shade, 1, hide, { about: at, k: size });
      }
    }
  }

  private skier(p: SkierPose, parts: Record<string, Shape>, shade: Shade, hide: boolean, size: number): void {
    const S = SKIER;
    const about: V3 = [(p.ankles[0][0] + p.ankles[1][0]) / 2, Math.min(p.ankles[0][1], p.ankles[1][1]) - S.ankle, (p.ankles[0][2] + p.ankles[1][2]) / 2];
    const put = (shape: Shape, fr: Frame) => emit(this.tris, shape, fr, shade, 1, hide, { about, k: size });
    const face = p.face;
    put(parts.torso!, upFrame(p.hip, p.torsoUp, face));
    const neck = add(p.hip, scale(p.torsoUp, S.torso));
    const look = unit(add(scale(face, Math.cos(p.look)), scale(unit(cross(UP, face)), Math.sin(p.look))));
    put(parts.head!, upFrame(neck, p.torsoUp, look));
    for (const j of [0, 1]) {
      const right = unit(cross(face, UP));
      put(sided(parts, "upper", j), limbFrame(p.shoulders[j]!, p.elbows[j]!, p.hands[j]!, right, false));
      put(sided(parts, "fore", j), { ...limbFrame(p.elbows[j]!, add(p.elbows[j]!, scale(unit(sub(p.hands[j]!, p.elbows[j]!)), S.fore)), p.hands[j]!, right, false), ...hingeOf(p.shoulders[j]!, p.elbows[j]!, p.hands[j]!, right, false) });
      put(sided(parts, "thigh", j), limbFrame(p.hips[j]!, p.knees[j]!, p.ankles[j]!, right, true));
      put(sided(parts, "shin", j), { ...limbFrame(p.knees[j]!, add(p.knees[j]!, scale(unit(sub(p.ankles[j]!, p.knees[j]!)), S.shin)), p.ankles[j]!, right, true), ...hingeOf(p.hips[j]!, p.knees[j]!, p.ankles[j]!, right, true, p.knees[j]!, p.ankles[j]!) });
      put(sided(parts, "ski", j), upFrame(p.ankles[j]!, p.skiUp[j]!, p.skiDir[j]!));
    }
  }

  /** The solid mesh's vertices as built for the last update (world cm), for the checks. */
  positions(): Float32Array {
    return this.tris.pos as Float32Array;
  }

  /** The front and back flakes (for the checks). */
  snow(): { front: FrontFlake[]; back: FrontFlake[] } {
    return { front: this.flakes, back: this.back };
  }

  describe(): LivelyDescription {
    return {
      frontFlakes: this.flakes.length,
      backFlakes: this.back.length,
      climbers: TEAMS.reduce((s, t) => s + t.climbers.length, 0),
      skiers: this.round ? 4 : 0,
      triangles: { solid: this.tris.pos.length / 9, sprites: (this.sgeom.getIndex()?.count ?? 0) / 3 },
      meshes: 2,
    };
  }

  dispose(): void {
    this.geom.dispose();
    this.mat.dispose();
    this.sgeom.dispose();
    this.smat.dispose();
  }
}
