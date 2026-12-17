/**
 * Synthetic MediaPipe-shaped landmarks for tests. People are built in metres, placed in front
 * of a pinhole camera and projected properly (including off-axis effects), so the estimators
 * are tested against real geometry rather than against their own simplifications.
 *
 * Camera frame: X to the image's right, Y up, Z out of the lens. Image y grows downward.
 */

import { focalLengthPx } from "../src/core/geometry";
import type { LandmarkLike } from "../src/core/types";

export interface Camera {
  W: number;
  H: number;
  hfovDeg: number;
  /** Frames delivered mirrored (selfie view). */
  mirrored?: boolean;
}

export const CAM: Camera = { W: 1280, H: 720, hfovDeg: 70 };

export type ArmPose =
  | { kind: "down" }
  /** Forearm up, wrist `swingM` metres sideways (+ = toward the image's right when facing the camera). */
  | { kind: "raised"; swingM: number }
  /** Forearm level with the wrist below the elbow, wrist swinging sideways. */
  | { kind: "low"; swingM: number }
  /**
   * Elbow and wrist at body-local points in metres, for free motion (a reach, a head scratch):
   * [u toward the image's right when facing the camera, v up from the shoulder line, w toward the
   * camera]. The person's right arm is on the negative-u side.
   */
  | { kind: "at"; elbow: [number, number, number]; wrist: [number, number, number] };

export interface PersonSpec {
  /** Contract angle (positive = person's own right of centre when facing the display). */
  angleDeg: number;
  /** Straight-line distance from the camera, metres. */
  distanceM: number;
  /** Shoulder height relative to the camera, metres (negative = below the lens). */
  heightM?: number;
  /** Body turn away from facing the camera, degrees (180 = back to the camera). */
  bodyYawDeg?: number;
  /** Extra head turn, degrees. */
  headYawDeg?: number;
  /** Size multiplier (1 = the assumed adult). */
  scale?: number;
  left?: ArmPose;
  right?: ArmPose;
  /** Visibility given to in-frame landmarks. */
  visibility?: number;
  /** Visibility for the face points (nose, eyes, ears); defaults to `visibility`. */
  faceVisibility?: number;
}

type V3 = [number, number, number];

/** Body-local points: u = toward image right when facing the camera, v = up, w = toward the camera. */
const BODY: Record<number, V3> = {
  0: [0, 0.25, 0.1], // nose
  2: [0.032, 0.29, 0.07], // left eye (person's left = image right when facing camera)
  5: [-0.032, 0.29, 0.07],
  7: [0.075, 0.27, 0], // left ear
  8: [-0.075, 0.27, 0],
  9: [0.025, 0.2, 0.09],
  10: [-0.025, 0.2, 0.09],
  11: [0.19, 0, 0], // left shoulder
  12: [-0.19, 0, 0],
  23: [0.1, -0.5, 0], // left hip
  24: [-0.1, -0.5, 0],
  25: [0.1, -0.95, 0.02],
  26: [-0.1, -0.95, 0.02],
  27: [0.1, -1.38, 0],
  28: [-0.1, -1.38, 0],
  29: [0.1, -1.43, -0.05],
  30: [-0.1, -1.43, -0.05],
  31: [0.1, -1.43, 0.12],
  32: [-0.1, -1.43, 0.12],
};
const HEAD = new Set([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
const HEAD_CENTRE: V3 = [0, 0.27, 0];

function armPoints(side: 1 | -1, arm: ArmPose): { elbow: V3; wrist: V3 } {
  const s = side;
  if (arm.kind === "down") return { elbow: [0.21 * s, -0.28, 0], wrist: [0.22 * s, -0.52, 0.03] };
  if (arm.kind === "raised") return { elbow: [0.3 * s, 0.02, 0.05], wrist: [0.3 * s + arm.swingM, 0.3, 0.05] };
  if (arm.kind === "at") return { elbow: arm.elbow, wrist: arm.wrist };
  return { elbow: [0.3 * s, -0.05, 0.1], wrist: [0.3 * s + arm.swingM, -0.18, 0.2] };
}

export interface Projected {
  landmarks: LandmarkLike[];
  /** Normalised image x of the shoulder midpoint. */
  centreX: number;
}

export class Rng {
  constructor(private s: number) {}
  next(): number {
    // mulberry32
    this.s = (this.s + 0x6d2b79f5) | 0;
    let t = this.s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  gauss(): number {
    const u = Math.max(1e-12, this.next());
    return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * this.next());
  }
}

/** 33 pose landmarks for one person. `noisePx` adds Gaussian jitter (pixels). */
export function makePose(p: PersonSpec, cam: Camera = CAM, noisePx = 0, rng?: Rng): LandmarkLike[] {
  return projectPerson(p, cam, noisePx, rng).landmarks;
}

export function projectPerson(p: PersonSpec, cam: Camera = CAM, noisePx = 0, rng?: Rng): Projected {
  const f = focalLengthPx(cam.W, cam.hfovDeg);
  // Contract angle -> camera direction (unmirrored: person's right = image left = -X).
  const thetaC = (-p.angleDeg * Math.PI) / 180;
  const k = p.scale ?? 1;
  const P: V3 = [p.distanceM * Math.sin(thetaC), p.heightM ?? 0, p.distanceM * Math.cos(thetaC)];
  // Facing the camera: w points from the person to the camera, u is horizontal and perpendicular.
  const by = ((p.bodyYawDeg ?? 0) * Math.PI) / 180;
  const hy = by + ((p.headYawDeg ?? 0) * Math.PI) / 180;
  const axes = (yaw: number): { u: V3; w: V3 } => {
    const a = thetaC;
    const u0: V3 = [Math.cos(a), 0, -Math.sin(a)];
    const w0: V3 = [-Math.sin(a), 0, -Math.cos(a)];
    const c = Math.cos(yaw);
    const s = Math.sin(yaw);
    return {
      u: [c * u0[0] + s * w0[0], 0, c * u0[2] + s * w0[2]],
      w: [-s * u0[0] + c * w0[0], 0, -s * u0[2] + c * w0[2]],
    };
  };
  const bodyAx = axes(by);
  const headAx = axes(hy);
  const vis = p.visibility ?? 0.95;
  const faceVis = p.faceVisibility ?? vis;

  const toWorld = (loc: V3, head: boolean): V3 => {
    const ax = head ? headAx : bodyAx;
    let [u, v, w] = loc;
    u *= k;
    v *= k;
    w *= k;
    if (head) {
      // Rotate about the head centre rather than the shoulder midpoint.
      const hc = HEAD_CENTRE;
      const hu = (loc[0] - hc[0]) * k;
      const hw = (loc[2] - hc[2]) * k;
      const base: V3 = [P[0] + bodyAx.u[0] * hc[0] * k + bodyAx.w[0] * hc[2] * k, P[1] + hc[1] * k, P[2] + bodyAx.u[2] * hc[0] * k + bodyAx.w[2] * hc[2] * k];
      return [base[0] + ax.u[0] * hu + ax.w[0] * hw, base[1] + (loc[1] - hc[1]) * k, base[2] + ax.u[2] * hu + ax.w[2] * hw];
    }
    return [P[0] + ax.u[0] * u + ax.w[0] * w, P[1] + v, P[2] + ax.u[2] * u + ax.w[2] * w];
  };

  const project = (X: V3, visibility: number): LandmarkLike => {
    let x = (cam.W / 2 + (f * X[0]) / X[2]) / cam.W;
    const y = (cam.H / 2 - (f * X[1]) / X[2]) / cam.H;
    if (cam.mirrored) x = 1 - x;
    let nx = x;
    let ny = y;
    if (noisePx > 0 && rng) {
      nx += (rng.gauss() * noisePx) / cam.W;
      ny += (rng.gauss() * noisePx) / cam.H;
    }
    const inFrame = x >= 0 && x <= 1 && y >= 0 && y <= 1;
    return { x: nx, y: ny, z: 0, visibility: inFrame ? visibility : Math.min(visibility, 0.1) };
  };

  const left = armPoints(1, p.left ?? { kind: "down" });
  const right = armPoints(-1, p.right ?? { kind: "down" });
  const local: Record<number, V3> = { ...BODY, 13: left.elbow, 15: left.wrist, 14: right.elbow, 16: right.wrist };
  // Fill the rest from neighbours.
  const alias: Record<number, number> = { 1: 2, 3: 2, 4: 5, 6: 5, 17: 15, 19: 15, 21: 15, 18: 16, 20: 16, 22: 16 };

  const out: LandmarkLike[] = [];
  for (let i = 0; i < 33; i++) {
    const src = local[i] ?? local[alias[i]!]!;
    const isHead = HEAD.has(i);
    out.push(project(toWorld(src, isHead), isHead ? faceVis : vis));
  }
  const c = project(toWorld([0, 0, 0], false), vis);
  return { landmarks: out, centreX: c.x };
}

/**
 * 478 face-mesh landmarks; only the points the core reads are placed precisely (nose tip,
 * forehead, chin, the two face sides, iris centres); the rest sit at the head centre.
 */
export function makeFace(p: PersonSpec, cam: Camera = CAM): LandmarkLike[] {
  const f = focalLengthPx(cam.W, cam.hfovDeg);
  const thetaC = (-p.angleDeg * Math.PI) / 180;
  const yaw = (((p.bodyYawDeg ?? 0) + (p.headYawDeg ?? 0)) * Math.PI) / 180;
  const head: V3 = [p.distanceM * Math.sin(thetaC), (p.heightM ?? 0) + 0.27, p.distanceM * Math.cos(thetaC)];
  const u0: V3 = [Math.cos(thetaC), 0, -Math.sin(thetaC)];
  const w0: V3 = [-Math.sin(thetaC), 0, -Math.cos(thetaC)];
  const c = Math.cos(yaw);
  const s = Math.sin(yaw);
  const u: V3 = [c * u0[0] + s * w0[0], 0, c * u0[2] + s * w0[2]];
  const w: V3 = [-s * u0[0] + c * w0[0], 0, -s * u0[2] + c * w0[2]];
  const pt = (lu: number, lv: number, lw: number): LandmarkLike => {
    const X: V3 = [head[0] + u[0] * lu + w[0] * lw, head[1] + lv, head[2] + u[2] * lu + w[2] * lw];
    let x = (cam.W / 2 + (f * X[0]) / X[2]) / cam.W;
    if (cam.mirrored) x = 1 - x;
    return { x, y: (cam.H / 2 - (f * X[1]) / X[2]) / cam.H, z: 0, visibility: 0 };
  };
  const centre = pt(0, 0, 0);
  const out: LandmarkLike[] = Array.from({ length: 478 }, () => centre);
  out[1] = pt(0, -0.01, 0.1); // nose tip
  out[10] = pt(0, 0.09, 0.07); // forehead
  out[152] = pt(0, -0.11, 0.06); // chin
  out[234] = pt(-0.075, 0, 0); // face side (person's right)
  out[454] = pt(0.075, 0, 0);
  out[468] = pt(-0.0315, 0.03, 0.08); // iris centres, IPD 63 mm
  out[473] = pt(0.0315, 0.03, 0.08);
  return out;
}

/** 21 hand landmarks around a wrist position (only the wrist matters to the core). */
export function makeHand(wrist: LandmarkLike): LandmarkLike[] {
  return Array.from({ length: 21 }, (_, i) => ({ x: wrist.x, y: wrist.y - i * 0.002, z: 0, visibility: 0 }));
}
