/**
 * Ember's pose solver. Every update the whole pose is computed from smooth numbers (the spring
 * bank's channels and the planted paw targets), so it is a smooth function of smooth inputs.
 * - Spine, neck and head: absolute pitch / yaw / roll in the cat's frame (the `root` bone's frame).
 * - Front legs: two-bone IK (arm, forearm) to the paw. Hind legs: the foot (hock to paw) is laid
 *   down at a given angle, then two-bone IK (thigh, shin) to the hock, so the leg keeps a cat's
 *   zig-zag. Legs stretch a little instead of snapping straight (it is a ghost).
 * - Tail: built in the cat's frame as a chain of bends, kept above the board, then turned into bone
 *   rotations with no twist, so it is one smooth curve whatever the hips do.
 * - A smooth, conservative lift keeps torso, head and haunches above the board.
 * - Pass B: two joints may also move a little as well as turn. The shoulders (`arm_*`) ride up and
 *   down on the chest as the shoulder blades work in the walk (`armLift`, in the chest's frame), and
 *   the neck joint carries a small offset (`neckShift`, in the cat's frame) that keeps the head
 *   steady while the body bobs and sways under it. Both are zero at rest.
 */
import { Euler, Matrix4, Quaternion, Vector3, type Bone } from "three";
import type { FloorProxy } from "./build";
import { BONES, TAIL_R, TAIL_SEGMENTS } from "./design";
import { DEG, softMax } from "./math";

export type Deg3 = [number, number, number];

export interface PoseInput {
  /** Hips (body_1) in the cat frame, cm. */
  hipX: number;
  hipY: number;
  hipZ: number;
  /** Absolute pitch, yaw, roll (degrees; positive pitch = nose down) of each part in the cat frame. */
  s1: Deg3;
  s2: Deg3;
  s3: Deg3;
  neck: Deg3;
  head: Deg3;
  /** Ears, relative to the head. */
  earL: Deg3;
  earR: Deg3;
  /** Tail bends per joint, degrees: up, and to the cat's left (times `tailSide`). */
  tailP: number[];
  tailY: number[];
  tailSide: number;
  /** Paw targets (sole points) in the cat frame, cm: paw_l, paw_r, hind_paw_l, hind_paw_r. */
  feet: Vector3[];
  pawPitch: number[];
  pawYaw: number[];
  /** Hind foot (hock to paw) angle from vertical, degrees, left and right. */
  foot: [number, number];
  /** 0..1: the front elbow swings down and out (a raised paw). */
  wave: [number, number];
  /** Shoulder joints (left, right) moved from their places on the chest, in the chest's frame, cm. */
  armLift: [Vector3, Vector3];
  /** The neck joint moved from its place, in the cat's frame, cm. */
  neckShift: Vector3;
}

export function makePoseInput(): PoseInput {
  return {
    hipX: 0, hipY: 0, hipZ: 0,
    s1: [0, 0, 0], s2: [0, 0, 0], s3: [0, 0, 0], neck: [0, 0, 0], head: [0, 0, 0],
    earL: [0, 0, 0], earR: [0, 0, 0],
    tailP: new Array<number>(TAIL_SEGMENTS).fill(0),
    tailY: new Array<number>(TAIL_SEGMENTS).fill(0),
    tailSide: 1,
    feet: [new Vector3(), new Vector3(), new Vector3(), new Vector3()],
    pawPitch: [0, 0, 0, 0],
    pawYaw: [0, 0, 0, 0],
    foot: [0, 0],
    wave: [0, 0],
    armLift: [new Vector3(), new Vector3()],
    neckShift: new Vector3(),
  };
}

interface Leg {
  upper: Bone;
  lower: Bone;
  /** Hind legs only: the foot bone between the hock and the paw. */
  foot: Bone | null;
  paw: Bone;
  /** Which spine frame the leg hangs from: 3 = chest, 1 = hips. */
  front: boolean;
  side: 1 | -1;
  /** Bind offset of the upper joint from its parent bone, cm. */
  offset: Vector3;
  /** Bind offsets of the lower joint and of the IK end (paw, or hock for hind legs). */
  a: Vector3;
  b: Vector3;
  L1: number;
  L2: number;
  frameA0T: Matrix4;
  frameB0T: Matrix4;
  /** Hind legs: bind offset hock → paw, its length and its bind frame. */
  c: Vector3;
  L3: number;
  frameC0T: Matrix4;
}

const _e = new Euler(0, 0, 0, "YXZ");
function euler(out: Quaternion, d: Deg3 | readonly number[]): Quaternion {
  _e.set(d[0]! * DEG, d[1]! * DEG, d[2]! * DEG, "YXZ");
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
const _A = new Vector3();
const _T = new Vector3();
const _K = new Vector3();
const _H = new Vector3();
const _f = new Vector3();
const _lat = new Vector3();
const _pole = new Vector3();
const _qa = new Quaternion();
const _qb = new Quaternion();
const _qc = new Quaternion();
const _qi = new Quaternion();
const _qp = new Quaternion();
const _qy = new Quaternion();
const _qf = new Quaternion();
const _prevDir = new Vector3();
const _dir = new Vector3();
const _swing = new Quaternion();
const X_AXIS = new Vector3(1, 0, 0);
const BACK = new Vector3(0, 0, -1);


function basisT(x: Vector3, n: Vector3, out: Matrix4): Matrix4 {
  _x.crossVectors(x, n);
  return out.makeBasis(x, n, _x).transpose();
}

/** Rotation that takes the bind frame (stored transposed) to the frame (x, n). */
function frameQuat(x: Vector3, n: Vector3, bindT: Matrix4, out: Quaternion): Quaternion {
  basisT(x, n, _m);
  _m.transpose();
  _m.multiply(bindT);
  return out.setFromRotationMatrix(_m);
}

const FLOOR_SHARPNESS = 16;

export class PoseSolver {
  private readonly offsets = new Map<string, Vector3>();
  private readonly legs: Leg[] = [];
  private readonly spine: Bone[];
  private readonly ears: [Bone, Bone];
  private readonly tail: Bone[];
  private readonly tailOffset: Vector3;
  private readonly tailLen: number;
  /** The tail's direction in the bind pose (it leaves the rump pointing up and back). */
  private readonly tailBind: Vector3;
  private readonly tailMinY: number[];
  /** Absolute orientation (cat frame) of body_1, body_2, body_3, neck, head. */
  readonly q = [new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion(), new Quaternion()];
  /** Their positions in the cat frame, cm. */
  readonly pos = [new Vector3(), new Vector3(), new Vector3(), new Vector3(), new Vector3()];
  /** Head centre and chest in the cat frame after the last `apply`, cm. */
  readonly headCentre = new Vector3();
  private readonly headCentreOffset: Vector3;
  /** Tail joints in the cat frame (root … tip), cm. */
  readonly tailJoints: Vector3[] = [];
  /** Last IK reach ratio per leg (distance / full length). */
  readonly reach = [0, 0, 0, 0];
  /** Lift applied by the floor guard last time, cm. */
  floorLift = 0;
  private readonly proxies: Array<{ frame: number; c: Vector3; r: Vector3 }> = [];
  /** Hind foot angle from vertical in the bind pose, degrees. */
  readonly bindFoot: number;
  private readonly margin: number;

  constructor(bones: Map<string, Bone>, private readonly s: number, proxies: FloorProxy[], boneNames: string[], headCentre: readonly [number, number, number]) {
    const at = new Map(BONES.map((b) => [b.name, b.at]));
    for (const def of BONES) {
      const p = def.parent ? at.get(def.parent)! : ([0, 0, 0] as const);
      this.offsets.set(def.name, new Vector3((def.at[0] - p[0]) * s, (def.at[1] - p[1]) * s, (def.at[2] - p[2]) * s));
    }
    const B = (n: string) => bones.get(n)!;
    this.spine = [B("body_1"), B("body_2"), B("body_3"), B("neck"), B("head")];
    this.ears = [B("ear_l"), B("ear_r")];
    this.tail = Array.from({ length: TAIL_SEGMENTS }, (_, i) => B(`tail_${i + 1}`));
    this.tailOffset = this.offsets.get("tail_1")!.clone();
    this.tailLen = this.offsets.get("tail_2")!.length();
    this.tailBind = this.offsets.get("tail_2")!.clone().normalize();
    this.margin = 0.035 * s;
    this.tailMinY = TAIL_R.map((r) => r * s + 0.03 * s);
    for (let i = 0; i <= TAIL_SEGMENTS; i++) this.tailJoints.push(new Vector3());
    const hb = at.get("head")!;
    this.headCentreOffset = new Vector3((headCentre[0] - hb[0]) * s, (headCentre[1] - hb[1]) * s, (headCentre[2] - hb[2]) * s);

    const leg = (u: string, l: string, f: string | null, pw: string, front: boolean, side: 1 | -1): Leg => {
      const a = this.offsets.get(l)!.clone();
      const b = this.offsets.get(f ?? pw)!.clone();
      const n0 = new Vector3().crossVectors(a, b).normalize();
      const c = f ? this.offsets.get(pw)!.clone() : new Vector3(0, -1, 0);
      const c0 = c.clone().normalize();
      const nc = X_AXIS.clone().addScaledVector(c0, -X_AXIS.dot(c0)).normalize();
      return {
        upper: B(u), lower: B(l), foot: f ? B(f) : null, paw: B(pw), front, side,
        offset: this.offsets.get(u)!.clone(), a, b, L1: a.length(), L2: b.length(),
        frameA0T: basisT(a.clone().normalize(), n0, new Matrix4()),
        frameB0T: basisT(b.clone().normalize(), n0, new Matrix4()),
        c, L3: c.length(), frameC0T: basisT(c0, nc, new Matrix4()),
      };
    };
    this.legs.push(leg("arm_l", "forearm_l", null, "paw_l", true, 1), leg("arm_r", "forearm_r", null, "paw_r", true, -1));
    this.legs.push(leg("thigh_l", "shin_l", "foot_l", "hind_paw_l", false, 1), leg("thigh_r", "shin_r", "foot_r", "hind_paw_r", false, -1));
    const c = this.legs[2]!.c;
    this.bindFoot = Math.atan2(c.z, -c.y) / DEG;

    // floor proxies, each tied to one of the five spine frames
    const frameOf: Record<string, number> = { body_1: 0, body_2: 1, body_3: 2, neck: 3, head: 4, ear_l: 4, ear_r: 4, thigh_l: 0, thigh_r: 0 };
    for (const pr of proxies) {
      const name = boneNames[pr.bone]!;
      const frame = frameOf[name];
      if (frame === undefined) continue;
      const frameBone = ["body_1", "body_2", "body_3", "neck", "head"][frame]!;
      const fb = at.get(frameBone)!;
      const bb = at.get(name)!;
      this.proxies.push({
        frame,
        c: new Vector3(pr.x * s + (bb[0] - fb[0]) * s, pr.y * s + (bb[1] - fb[1]) * s, pr.z * s + (bb[2] - fb[2]) * s),
        r: new Vector3(pr.rx * s, pr.ry * s, pr.rz * s),
      });
    }
  }

  offset(name: string): Vector3 {
    return this.offsets.get(name)!;
  }

  /** The spine's orientations and positions (cat frame) for these inputs, into `q` and `pos`. */
  private chain(p: PoseInput, q: Quaternion[], pos: Vector3[]): void {
    const O = this.offsets;
    euler(q[0]!, p.s1);
    euler(q[1]!, p.s2);
    euler(q[2]!, p.s3);
    euler(q[3]!, p.neck);
    euler(q[4]!, p.head);
    pos[0]!.set(p.hipX, p.hipY, p.hipZ);
    pos[1]!.copy(O.get("body_2")!).applyQuaternion(q[0]!).add(pos[0]!);
    pos[2]!.copy(O.get("body_3")!).applyQuaternion(q[1]!).add(pos[1]!);
    pos[3]!.copy(O.get("neck")!).applyQuaternion(q[2]!).add(pos[2]!).add(p.neckShift);
    pos[4]!.copy(O.get("head")!).applyQuaternion(q[3]!).add(pos[3]!);
  }

  /** Writes every bone below `root` (the root bone itself is the caller's). */
  apply(p: PoseInput): void {
    const q = this.q;
    const pos = this.pos;
    this.chain(p, q, pos);

    // Floor guard: a smooth, conservative lift (never less than the deepest dip below the margin).
    let sum = 0;
    for (let i = 0; i < this.proxies.length; i++) {
      const pr = this.proxies[i]!;
      const qq = q[pr.frame]!;
      _d.copy(pr.c).applyQuaternion(qq);
      const cy = _d.y + pos[pr.frame]!.y;
      // the ellipsoid's reach along world −y: |R^T ŷ ∘ r|
      _u.set(0, 1, 0).applyQuaternion(_qi.copy(qq).invert());
      const ext = Math.hypot(_u.x * pr.r.x, _u.y * pr.r.y, _u.z * pr.r.z);
      sum += Math.exp(Math.min(40, FLOOR_SHARPNESS * ((this.margin - (cy - ext)) / this.s)));
    }
    const lift = (Math.log(1 + sum) / FLOOR_SHARPNESS) * this.s;
    this.floorLift = lift;
    for (let i = 0; i < 5; i++) pos[i]!.y += lift;

    const S = this.spine;
    S[0]!.position.copy(pos[0]!);
    S[0]!.quaternion.copy(q[0]!);
    for (let i = 1; i < 5; i++) S[i]!.quaternion.copy(_qi.copy(q[i - 1]!).invert()).multiply(q[i]!);
    // the neck joint's offset, in the chest's frame
    S[3]!.position.copy(p.neckShift).applyQuaternion(_qi.copy(q[2]!).invert()).add(this.offsets.get("neck")!);
    this.headCentre.copy(this.headCentreOffset).applyQuaternion(q[4]!).add(pos[4]!);
    euler(this.ears[0].quaternion, p.earL);
    euler(this.ears[1].quaternion, p.earR);

    this.solveTail(p);
    for (let i = 0; i < 4; i++) this.solveLeg(this.legs[i]!, p, i);
  }

  private solveTail(p: PoseInput): void {
    const J = this.tailJoints;
    const q1 = this.q[0]!;
    J[0]!.copy(this.tailOffset).applyQuaternion(q1).add(this.pos[0]!);
    // the tail's own frame is the cat's frame: the hips only carry its root
    _qf.identity();
    const L = this.tailLen;
    _prevDir.copy(this.tailBind).applyQuaternion(q1);
    _qp.copy(q1);
    for (let i = 0; i < TAIL_SEGMENTS; i++) {
      _qy.setFromAxisAngle(_u.set(0, 1, 0), -p.tailY[i]! * p.tailSide * DEG);
      _qf.multiply(_qy);
      _qy.setFromAxisAngle(X_AXIS, p.tailP[i]! * DEG);
      _qf.multiply(_qy);
      _dir.copy(BACK).applyQuaternion(_qf);
      // keep the joint above the board (a smooth floor: it eases onto it), the segment its length
      const from = J[i]!;
      const minY = this.tailMinY[i + 1]!;
      const soft = 0.07 * this.s;
      const over = (from.y + _dir.y * L - minY) / soft;
      if (over < 6) {
        const y = minY + soft * (over > -30 ? Math.log(1 + Math.exp(over)) : 0);
        const dy = Math.max(-L, Math.min(L, y - from.y));
        const h = Math.sqrt(Math.max(0, L * L - dy * dy));
        const hl = Math.hypot(_dir.x, _dir.z);
        if (hl > 1e-5) _dir.set((_dir.x / hl) * h, dy, (_dir.z / hl) * h).multiplyScalar(1 / L);
        else _dir.set(0, dy / L, -h / L);
      }
      J[i + 1]!.copy(from).addScaledVector(_dir, L);
      // bone rotation: the smallest turn from the previous segment's direction (no twist)
      _swing.setFromUnitVectors(_prevDir, _dir);
      _qa.copy(_swing).multiply(_qp);
      this.tail[i]!.quaternion.copy(_qi.copy(_qp).invert()).multiply(_qa);
      _qp.copy(_qa);
      _prevDir.copy(_dir);
    }
  }

  private solveLeg(leg: Leg, p: PoseInput, i: number): void {
    const parentQ = leg.front ? this.q[2]! : this.q[0]!;
    const parentP = leg.front ? this.pos[2]! : this.pos[0]!;
    // (a shoulder rides on the chest as its blade works)
    if (leg.front) leg.upper.position.copy(leg.offset).add(p.armLift[i]!);
    _A.copy(leg.front ? leg.upper.position : leg.offset).applyQuaternion(parentQ).add(parentP);
    const yaw = p.pawYaw[i]! * DEG;
    _T.copy(p.feet[i]!);
    // elbows and knees splay out and up as the body comes down, so they never dig into the board
    const low = (leg.front ? 1.8 : 1.75) * this.s - _A.y;
    const splay = low <= 0 ? 0 : low >= 0.9 * this.s ? 1 : ((low / (0.9 * this.s)) ** 2) * (3 - (2 * low) / (0.9 * this.s));
    if (leg.front) {
      const wv = p.wave[i]!;
      _pole.set(leg.side * (0.1 + 1.1 * splay + 0.9 * wv), 0.12 + 0.4 * splay - 1.0 * wv, -1 + 0.5 * splay + 0.6 * wv).normalize();
    } else {
      // lay the foot down: the hock sits behind and above the paw
      // (never flatter than keeps the hock clear of the board)
      const flattest = Math.acos(Math.max(0, Math.min(1, (0.345 * this.s - _T.y) / leg.L3)));
      const alpha = Math.min(p.foot[i - 2]! * DEG, flattest);
      _H.set(-Math.sin(yaw) * Math.sin(alpha), Math.cos(alpha), -Math.cos(yaw) * Math.sin(alpha)).multiplyScalar(leg.L3).add(_T);
      _pole.set(leg.side * (0.22 + 0.12 * splay), 0.18 + 0.55 * splay, 1).normalize();
    }
    const end = leg.front ? _T : _H;
    const L = leg.L1 + leg.L2;
    _d.subVectors(end, _A);
    let dist = _d.length();
    if (dist < 1e-6) _d.set(0, -1, 0);
    else _d.multiplyScalar(1 / dist);
    this.reach[i] = dist / L;
    // a nearly straight leg stretches a little instead of snapping straight (a hind leg from
    // further back: its knee turns fast as it straightens, and it straightens at the end of a stride)
    const bent = leg.front ? softMax(dist, 0.985 * L, 0.07 * L) : softMax(dist, 0.95 * L, 0.12 * L);
    const stretch = Math.min(1.3, dist / bent);
    const minD = Math.abs(leg.L1 - leg.L2) + 0.06 * L;
    const dd = Math.max(minD, Math.min(dist, bent * stretch)) / stretch;
    const cosA = Math.max(-1, Math.min(1, (leg.L1 * leg.L1 + dd * dd - leg.L2 * leg.L2) / (2 * leg.L1 * dd)));
    const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA));
    _p.copy(_pole).addScaledVector(_d, -_pole.dot(_d));
    if (_p.lengthSq() < 1e-10) _p.set(0, 0, leg.front ? -1 : 1).addScaledVector(_d, leg.front ? _d.z : -_d.z);
    _p.normalize();
    _u.copy(_d).multiplyScalar(cosA).addScaledVector(_p, sinA);
    _K.copy(_A).addScaledVector(_u, leg.L1 * stretch);
    _w.copy(_A).addScaledVector(_d, dd * stretch).sub(_K).normalize();
    _n.crossVectors(_p, _d).normalize();
    frameQuat(_u, _n, leg.frameA0T, _qa);
    frameQuat(_w, _n, leg.frameB0T, _qb);
    leg.upper.quaternion.copy(_qi.copy(parentQ).invert()).multiply(_qa);
    leg.lower.quaternion.copy(_qi.copy(_qa).invert()).multiply(_qb);
    leg.lower.position.copy(leg.a).multiplyScalar(stretch);
    _e.set(p.pawPitch[i]! * DEG, yaw, 0, "YXZ");
    _qp.setFromEuler(_e);
    if (leg.front) {
      leg.paw.position.copy(leg.b).multiplyScalar(stretch);
      leg.paw.quaternion.copy(_qi.copy(_qb).invert()).multiply(_qp);
    } else {
      const foot = leg.foot!;
      foot.position.copy(leg.b).multiplyScalar(stretch);
      // the foot bone points from the hock to the paw
      _f.subVectors(_T, _H).normalize();
      _lat.set(Math.cos(yaw), 0, -Math.sin(yaw));
      _lat.addScaledVector(_f, -_lat.dot(_f)).normalize();
      basisT(_f, _lat, _m2);
      _m2.transpose();
      _m2.multiply(leg.frameC0T);
      _qc.setFromRotationMatrix(_m2);
      foot.quaternion.copy(_qi.copy(_qb).invert()).multiply(_qc);
      leg.paw.quaternion.copy(_qi.copy(_qc).invert()).multiply(_qp);
    }
  }
}
