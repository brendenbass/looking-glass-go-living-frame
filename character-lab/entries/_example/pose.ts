/**
 * The example's pose solver. Every update the whole pose is computed from a few smoothed numbers
 * (posture weights, gesture weights, the look, the four paw targets), so it is a smooth function of
 * smooth inputs and cannot pop. Spine, neck and head are set by absolute pitches in the cat's own
 * frame (the `root` bone's frame); legs are solved by two-bone IK so planted paws stay planted.
 */
import { Euler, Matrix4, Quaternion, Vector3, type Bone } from "three";
import { DEG, softMax } from "./math";
import { BONES, type V3 } from "./rig";

/** A body posture in units (heights) and degrees (absolute pitches; tail pitches/yaws are local). */
export interface Posture {
  hipY: number;
  hipZ: number;
  spine: number;
  chest: number;
  neck: number;
  head: number;
  tail: Array<[number, number]>;
}

export const STAND: Posture = { hipY: 2.72, hipZ: -1.05, spine: 2, chest: 2, neck: 18, head: 0, tail: [[86, 0], [0, 0], [-8, 0], [-20, 0]] };
export const POSTURES: Record<"sit" | "crouch" | "lie" | "stretch", Posture> = {
  sit: { hipY: 1.0, hipZ: -1.25, spine: -58, chest: -66, neck: -38, head: 4, tail: [[40, -88], [12, -50], [6, -42], [2, -34]] },
  crouch: { hipY: 1.62, hipZ: -1.3, spine: 2, chest: 6, neck: 24, head: 16, tail: [[48, 0], [-12, -8], [-12, -8], [-10, -6]] },
  lie: { hipY: 1.12, hipZ: -1.2, spine: -15, chest: -14, neck: -12, head: 22, tail: [[22, -80], [4, -55], [3, -45], [2, -40]] },
  stretch: { hipY: 3.0, hipZ: -1.35, spine: 20, chest: 16, neck: -8, head: -14, tail: [[80, 0], [-10, 0], [-10, 0], [-6, 0]] },
};

/** Paw offsets from the `root` bone in the cat frame (units): [x, z] for paw_l, paw_r, hind_paw_l, hind_paw_r. */
export const STANCES: Record<"walk" | "sit", Array<[number, number]>> = {
  walk: [[0.55, 1.15], [-0.55, 1.15], [0.6, -1.15], [-0.6, -1.15]],
  sit: [[0.45, 0.62], [-0.45, 0.62], [0.72, -1.6], [-0.72, -1.6]],
};

export const PAW_NAMES = ["paw_l", "paw_r", "hind_paw_l", "hind_paw_r"] as const;

export function blendPosture(w: { sit: number; crouch: number; lie: number; stretch: number }, out: Posture): Posture {
  const keys = ["hipY", "hipZ", "spine", "chest", "neck", "head"] as const;
  for (const k of keys) {
    let v = STAND[k];
    for (const p of ["sit", "crouch", "lie", "stretch"] as const) v += w[p] * (POSTURES[p][k] - STAND[k]);
    out[k] = v;
  }
  for (let i = 0; i < 4; i++) {
    let a = STAND.tail[i]![0];
    let b = STAND.tail[i]![1];
    for (const p of ["sit", "crouch", "lie", "stretch"] as const) {
      a += w[p] * (POSTURES[p].tail[i]![0] - STAND.tail[i]![0]);
      b += w[p] * (POSTURES[p].tail[i]![1] - STAND.tail[i]![1]);
    }
    const t = out.tail[i] ?? [0, 0];
    t[0] = a;
    t[1] = b;
    out.tail[i] = t;
  }
  return out;
}

export interface PoseInput {
  /** Hips (body_1) position in the cat frame, cm. */
  hipY: number;
  hipZ: number;
  /** Absolute pitches in the cat frame, degrees (positive = nose down). */
  spine: number;
  chest: number;
  neck: number;
  head: number;
  roll: number;
  chestYaw: number;
  headYaw: number;
  headRoll: number;
  earL: V3;
  earR: V3;
  tail: Array<[number, number]>;
  /** Paw targets (sole points) in the cat frame, cm. */
  feet: Vector3[];
  /** Paw pitch, degrees, per paw. */
  pawPitch: number[];
  /** 0..1: front-left elbow pole swings down (paw raised in front). */
  waveL: number;
}

export function makePoseInput(): PoseInput {
  return {
    hipY: 0, hipZ: 0, spine: 0, chest: 0, neck: 0, head: 0, roll: 0, chestYaw: 0, headYaw: 0, headRoll: 0,
    earL: [0, 0, 0], earR: [0, 0, 0],
    tail: [[0, 0], [0, 0], [0, 0], [0, 0]],
    feet: [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
    pawPitch: [0, 0, 0, 0],
    waveL: 0,
  };
}

interface Leg {
  upper: Bone;
  lower: Bone;
  paw: Bone;
  /** Bind offset of the upper joint from its parent bone, cm. */
  offset: Vector3;
  a: Vector3;
  b: Vector3;
  L1: number;
  L2: number;
  /** Bind frames (columns: bone direction, plane normal, their cross), transposed. */
  frameA0T: Matrix4;
  frameB0T: Matrix4;
  front: boolean;
}

const _e = new Euler(0, 0, 0, "YXZ");
function euler(out: Quaternion, pitchDeg: number, yawDeg: number, rollDeg: number): Quaternion {
  _e.set(pitchDeg * DEG, yawDeg * DEG, rollDeg * DEG, "YXZ");
  return out.setFromEuler(_e);
}

const _m = new Matrix4();
const _m2 = new Matrix4();
const _d = new Vector3();
const _p = new Vector3();
const _n = new Vector3();
const _u = new Vector3();
const _w = new Vector3();
const _x = new Vector3();
const _B = new Vector3();
const _C = new Vector3();
const _qa = new Quaternion();
const _qb = new Quaternion();
const _qi = new Quaternion();
const _pole = new Vector3();
const POLE_FRONT = new Vector3(0, 0.3, -1).normalize();
const POLE_FRONT_WAVE = new Vector3(0.15, -1, -0.1).normalize();
const POLE_HIND = new Vector3(0, 0.3, -1).normalize();

function basisT(x: Vector3, n: Vector3, out: Matrix4): Matrix4 {
  _x.crossVectors(x, n);
  return out.makeBasis(x, n, _x).transpose();
}

export class PoseSolver {
  readonly bones: Map<string, Bone>;
  private readonly offsets = new Map<string, Vector3>();
  private readonly legs: Leg[] = [];
  private readonly q1 = new Quaternion();
  private readonly q2 = new Quaternion();
  private readonly qn = new Quaternion();
  private readonly qh = new Quaternion();
  private readonly p1 = new Vector3();
  /** Chest (body_2) and head positions in the cat frame after the last `apply`, cm. */
  readonly p2 = new Vector3();
  readonly ph = new Vector3();
  private readonly pn = new Vector3();
  /** Where each paw ended up (cat frame), after IK (equal to the target unless out of reach). */
  readonly reached = [new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  /** Last IK reach ratio per leg (distance / full length), for tuning. */
  readonly reach = [0, 0, 0, 0];

  constructor(bones: Map<string, Bone>, s: number) {
    this.bones = bones;
    const at = new Map(BONES.map((b) => [b.name, b.at]));
    for (const def of BONES) {
      const p = def.parent ? at.get(def.parent)! : ([0, 0, 0] as V3);
      this.offsets.set(def.name, new Vector3((def.at[0] - p[0]) * s, (def.at[1] - p[1]) * s, (def.at[2] - p[2]) * s));
    }
    const leg = (u: string, l: string, pw: string, front: boolean): Leg => {
      const a = this.offsets.get(l)!.clone();
      const b = this.offsets.get(pw)!.clone();
      const n0 = new Vector3().crossVectors(a, b).normalize();
      return {
        upper: bones.get(u)!,
        lower: bones.get(l)!,
        paw: bones.get(pw)!,
        offset: this.offsets.get(u)!.clone(),
        a,
        b,
        L1: a.length(),
        L2: b.length(),
        frameA0T: basisT(a.clone().normalize(), n0, new Matrix4()),
        frameB0T: basisT(b.clone().normalize(), n0, new Matrix4()),
        front,
      };
    };
    this.legs.push(leg("arm_l", "forearm_l", "paw_l", true), leg("arm_r", "forearm_r", "paw_r", true));
    this.legs.push(leg("thigh_l", "shin_l", "hind_paw_l", false), leg("thigh_r", "shin_r", "hind_paw_r", false));
  }

  offset(name: string): Vector3 {
    return this.offsets.get(name)!;
  }

  /** Writes every bone below `root` (the root bone itself is the caller's). */
  apply(p: PoseInput): void {
    const B = this.bones;
    const b1 = B.get("body_1")!;
    b1.position.set(0, p.hipY, p.hipZ);
    euler(b1.quaternion, p.spine, 0, p.roll);
    this.q1.copy(b1.quaternion);
    this.p1.copy(b1.position);

    const b2 = B.get("body_2")!;
    euler(b2.quaternion, p.chest - p.spine, p.chestYaw, 0);
    this.q2.copy(this.q1).multiply(b2.quaternion);
    this.p2.copy(this.offsets.get("body_2")!).applyQuaternion(this.q1).add(this.p1);

    const neck = B.get("neck")!;
    euler(neck.quaternion, p.neck - p.chest, p.headYaw * 0.35, 0);
    this.qn.copy(this.q2).multiply(neck.quaternion);

    this.pn.copy(this.offsets.get("neck")!).applyQuaternion(this.q2).add(this.p2);
    const head = B.get("head")!;
    euler(head.quaternion, p.head - p.neck, p.headYaw * 0.65, p.headRoll);
    this.qh.copy(this.qn).multiply(head.quaternion);
    this.ph.copy(this.offsets.get("head")!).applyQuaternion(this.qn).add(this.pn);

    euler(B.get("ear_l")!.quaternion, p.earL[0], p.earL[1], p.earL[2]);
    euler(B.get("ear_r")!.quaternion, p.earR[0], p.earR[1], p.earR[2]);
    for (let i = 0; i < 4; i++) euler(B.get(`tail_${i + 1}`)!.quaternion, p.tail[i]![0], p.tail[i]![1], 0);

    this.legs.forEach((leg, i) => {
      const parentQ = leg.front ? this.q2 : this.q1;
      const parentP = leg.front ? this.p2 : this.p1;
      const A = _B.copy(leg.offset).applyQuaternion(parentQ).add(parentP);
      if (leg.front && i === 0 && p.waveL > 0) _pole.copy(POLE_FRONT).lerp(POLE_FRONT_WAVE, p.waveL).normalize();
      else _pole.copy(leg.front ? POLE_FRONT : POLE_HIND);
      this.solveLeg(leg, A.clone(), parentQ, p.feet[i]!, p.pawPitch[i]!, i);
    });
  }

  private solveLeg(leg: Leg, A: Vector3, parentQ: Quaternion, T: Vector3, pawPitch: number, i: number): void {
    const L = leg.L1 + leg.L2;
    _d.subVectors(T, A);
    let dist = _d.length();
    if (dist < 1e-6) _d.set(0, -1, 0);
    else _d.multiplyScalar(1 / dist);
    this.reach[i] = dist / L;
    const minD = Math.abs(leg.L1 - leg.L2) + 0.03 * L;
    dist = softMax(dist, 0.985 * L, 0.06 * L);
    if (dist < minD) dist = minD;
    const cosA = Math.max(-1, Math.min(1, (leg.L1 * leg.L1 + dist * dist - leg.L2 * leg.L2) / (2 * leg.L1 * dist)));
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    _p.copy(_pole).addScaledVector(_d, -_pole.dot(_d));
    if (_p.lengthSq() < 1e-10) _p.set(0, 0, -1).addScaledVector(_d, _d.z);
    _p.normalize();
    // knee/elbow and the reached paw point
    _u.copy(_d).multiplyScalar(cosA).addScaledVector(_p, sinA);
    const knee = A.clone().addScaledVector(_u, leg.L1);
    _C.copy(A).addScaledVector(_d, dist);
    this.reached[i]!.copy(_C);
    _w.subVectors(_C, knee).normalize();
    _n.crossVectors(_p, _d).normalize();
    // upper bone model rotation: bind frame (a, n0) -> (u, n)
    basisT(_u, _n, _m);
    _m.transpose();
    _m.multiply(leg.frameA0T);
    _qa.setFromRotationMatrix(_m);
    basisT(_w, _n, _m2);
    _m2.transpose();
    _m2.multiply(leg.frameB0T);
    _qb.setFromRotationMatrix(_m2);
    leg.upper.quaternion.copy(_qi.copy(parentQ).invert()).multiply(_qa);
    leg.lower.quaternion.copy(_qi.copy(_qa).invert()).multiply(_qb);
    euler(_qi, pawPitch, 0, 0);
    leg.paw.quaternion.copy(_qa.copy(_qb).invert()).multiply(_qi);
  }
}
