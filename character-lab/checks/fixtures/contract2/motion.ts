/**
 * Crude example motion: every bone chases a target rotation through an exact critically damped
 * spring (after Daniel Holden, "Spring-It-On"). Actions only change targets, so switching at any
 * moment cannot pop. Poses are Euler angles in degrees relative to the rest pose.
 */
import { Euler, MathUtils, Quaternion, Vector3 } from "three";
import type { Action, Mood } from "../../../src/api";

const LN2x4 = 4 * Math.LN2;

function quatLog2(q: Quaternion, out: Vector3): Vector3 {
  const len = Math.hypot(q.x, q.y, q.z);
  if (len < 1e-9) return out.set(q.x, q.y, q.z).multiplyScalar(2);
  const angle = Math.atan2(len, q.w);
  return out.set(q.x, q.y, q.z).multiplyScalar((2 * angle) / len);
}

function quatExpHalf(v: Vector3, out: Quaternion): Quaternion {
  const hx = v.x / 2, hy = v.y / 2, hz = v.z / 2;
  const theta = Math.hypot(hx, hy, hz);
  if (theta < 1e-9) return out.set(hx, hy, hz, 1).normalize();
  const k = Math.sin(theta) / theta;
  return out.set(hx * k, hy * k, hz * k, Math.cos(theta));
}

const _diff = new Quaternion();
const _inv = new Quaternion();
const _j0 = new Vector3();
const _j1 = new Vector3();
const _tmp = new Vector3();

/** Exact critically damped spring on a rotation. `v` is the angular velocity (scaled axis). */
export function springQuat(q: Quaternion, v: Vector3, goal: Quaternion, halflife: number, dt: number): void {
  const y = LN2x4 / (halflife + 1e-5) / 2;
  _inv.copy(goal).invert();
  _diff.copy(q).multiply(_inv);
  if (_diff.w < 0) _diff.set(-_diff.x, -_diff.y, -_diff.z, -_diff.w);
  quatLog2(_diff, _j0);
  _j1.copy(_j0).multiplyScalar(y).add(v);
  const eydt = Math.exp(-y * dt);
  _tmp.copy(_j1).multiplyScalar(dt).add(_j0).multiplyScalar(eydt);
  quatExpHalf(_tmp, q).multiply(goal);
  v.sub(_j1.multiplyScalar(y * dt)).multiplyScalar(eydt);
}

/** Exact critically damped spring on a vector. */
export function springVec(x: Vector3, v: Vector3, goal: Vector3, halflife: number, dt: number): void {
  const y = LN2x4 / (halflife + 1e-5) / 2;
  _j0.copy(x).sub(goal);
  _j1.copy(_j0).multiplyScalar(y).add(v);
  const eydt = Math.exp(-y * dt);
  x.copy(_j1).multiplyScalar(dt).add(_j0).multiplyScalar(eydt).add(goal);
  v.sub(_j1.multiplyScalar(y * dt)).multiplyScalar(eydt);
}

export type Deg3 = [number, number, number];
export interface PoseTarget {
  rot: Record<string, Deg3>;
  /** body_1 offset from rest, cm (for a 7 cm cat). */
  body: Deg3;
  /** Glow multiplier for the emissive map and the light. */
  glow: number;
}

/** Durations of one-shots and transitions, seconds. */
export const ONE_SHOT: Partial<Record<Action, number>> = {
  look_around: 2.4,
  acknowledge: 1.2,
  paw_wave: 2.0,
  lean_in: 1.8,
  head_tilt: 1.4,
  startle: 0.9,
  stretch: 2.2,
  wake: 1.6,
  peek: 1.6,
};

export const HALFLIFE: Record<string, number> = {
  root: 0.2, body_1: 0.18, body_2: 0.15, head: 0.1, ear_l: 0.05, ear_r: 0.05,
  paw_l: 0.08, paw_r: 0.08, tail_1: 0.2, tail_2: 0.18, tail_3: 0.16, tail_4: 0.12,
};

/** Lowest allowed body_1 drop, cm: keeps the wisp tip (0.5 cm at rest) above the floor. */
export const MAX_DROP = -0.42;

function add(pose: PoseTarget, bone: string, d: Deg3): void {
  const cur = pose.rot[bone] ?? [0, 0, 0];
  pose.rot[bone] = [cur[0] + d[0], cur[1] + d[1], cur[2] + d[2]];
}

export interface PoseInput {
  posture: "idle" | "curl_sleep" | "hide";
  gesture: Action | null;
  gestureTime: number;
  mood: Mood;
  clock: number;
  look: { yaw: number; pitch: number } | null;
  earFlick: number;
  tailCurl: number;
}

const TAU = Math.PI * 2;

/** The whole pose library: a resting posture, a gesture on top, mood and look layers. */
export function targetPose(p: PoseInput): PoseTarget {
  const pose: PoseTarget = { rot: {}, body: [0, 0, 0], glow: 1 };
  const t = p.clock;
  const slow = p.posture === "curl_sleep" || p.mood === "sleepy";
  const breathe = Math.sin(TAU * (slow ? 0.18 : 0.25) * t);

  // Resting posture: hovering, breathing, tail raised behind.
  pose.body[1] += 0.05 * Math.sin(TAU * 0.2 * t);
  add(pose, "body_2", [breathe * 1.2, 0, 0]);
  add(pose, "head", [breathe * -0.6, 0, 0]);
  const sway = p.mood === "playful" ? 14 : 6;
  for (let i = 1; i <= 4; i++) add(pose, `tail_${i}`, [[35, 20, 15, 10][i - 1]!, sway * Math.sin(TAU * 0.15 * t + i * 0.5), 0]);
  add(pose, "tail_4", [40 * p.tailCurl, 0, 0]);
  add(pose, "ear_l", [0, 0, -20 * p.earFlick]);

  if (p.posture === "curl_sleep") {
    pose.body[1] += -0.38;
    add(pose, "body_2", [25, 0, 0]);
    add(pose, "head", [30, 0, 0]);
    add(pose, "ear_l", [-25, 0, 0]);
    add(pose, "ear_r", [-25, 0, 0]);
    for (let i = 1; i <= 4; i++) add(pose, `tail_${i}`, [-[35, 20, 15, 10][i - 1]!, [60, 40, 35, 30][i - 1]!, 0]);
    pose.glow = 0.6;
  }
  if (p.posture === "hide") {
    pose.body[1] += -0.42;
    add(pose, "body_2", [20, 0, 0]);
    add(pose, "head", [25, 0, 0]);
    add(pose, "ear_l", [-40, 0, 0]);
    add(pose, "ear_r", [-40, 0, 0]);
    pose.glow = 0.35;
  }

  // Mood layer
  if (p.mood === "curious") {
    add(pose, "ear_l", [8, 0, 0]);
    add(pose, "ear_r", [8, 0, 0]);
    add(pose, "head", [0, 0, 6]);
  }
  if (p.mood === "playful") {
    pose.body[1] += 0.08 * Math.sin(TAU * 0.6 * t);
    pose.glow *= 1.25;
  }
  if (p.mood === "sleepy") add(pose, "head", [10, 0, 0]);
  if (p.mood === "wary") {
    add(pose, "ear_l", [-25, 0, 0]);
    add(pose, "ear_r", [-25, 0, 0]);
    pose.body[1] += -0.15;
    pose.glow *= 0.7;
  }

  // Gesture layer
  const g = p.gesture;
  const gt = p.gestureTime;
  if (g === "look_around") add(pose, "head", [0, 40 * Math.sin((TAU * gt) / 2.4), 0]);
  if (g === "acknowledge") {
    add(pose, "ear_l", [10, 0, 10]);
    add(pose, "ear_r", [10, 0, -10]);
    add(pose, "head", [0, 0, 8]);
  }
  if (g === "paw_wave") add(pose, "paw_l", [-100, 0, 15 * Math.sin(TAU * 2.5 * gt)]);
  if (g === "lean_in") {
    pose.body[2] += 0.4;
    add(pose, "body_2", [15, 0, 0]);
    add(pose, "head", [8, 0, 0]);
    add(pose, "ear_l", [10, 0, 0]);
    add(pose, "ear_r", [10, 0, 0]);
  }
  if (g === "head_tilt") add(pose, "head", [0, 0, 18]);
  if (g === "startle") {
    if (gt < 0.35) pose.body[1] += 0.35;
    add(pose, "ear_l", [-35, 0, 0]);
    add(pose, "ear_r", [-35, 0, 0]);
    add(pose, "tail_1", [30, 0, 0]);
    pose.glow *= 1.4;
  }
  if (g === "stretch" || (g === "wake" && gt < 0.8)) {
    add(pose, "body_2", [-12, 0, 0]);
    add(pose, "head", [-15, 0, 0]);
    add(pose, "paw_l", [-70, 0, 0]);
    add(pose, "paw_r", [-70, 0, 0]);
    add(pose, "tail_1", [30, 0, 0]);
  }
  if (g === "peek") add(pose, "head", [0, 0, 10]);

  // Look layer: head only (the eyes are drawn in the face texture).
  if (p.look && g !== "look_around") add(pose, "head", [p.look.pitch, p.look.yaw, 0]);

  pose.body[1] = Math.max(MAX_DROP, pose.body[1]);
  return pose;
}

const _euler = new Euler();
export function degToQuat(d: Deg3, out: Quaternion): Quaternion {
  _euler.set(MathUtils.degToRad(d[0]), MathUtils.degToRad(d[1]), MathUtils.degToRad(d[2]), "XYZ");
  return out.setFromEuler(_euler);
}
