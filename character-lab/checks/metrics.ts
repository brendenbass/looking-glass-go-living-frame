/**
 * Per-bone motion metrics. Bone local transforms are read from `bone.matrix` after
 * `updateMatrixWorld` (so entries that write matrices directly are measured too).
 *
 * For each bone and each step of length dt:
 * - angular velocity  w_t = 2 log(q_t q_{t-1}^-1) / dt   (rad/s, parent frame, sign-safe)
 * - translation velocity v_t = (p_t - p_{t-1}) / dt       (cm/s, parent frame)
 * - scale rate        s'_t = (s_t - s_{t-1}) / dt         (1/s)
 * and the jump between consecutive steps |w_t - w_{t-1}| etc. A teleport of angle a in one step
 * produces a jump of about a/dt; a spring produces a jump of about (angular acceleration) * dt.
 */
import { Bone, Matrix4, Quaternion, Vector3 } from "three";

export interface Worst {
  value: number;
  bone: string;
  time: number;
}

const _q = new Quaternion();
const _p = new Vector3();
const _s = new Vector3();
const _rel = new Quaternion();
const _inv = new Quaternion();

export function readLocal(bone: Bone, q: Quaternion, p: Vector3, s: Vector3): void {
  bone.matrix.decompose(p, q, s);
  q.normalize();
}

export function angleBetween(a: Quaternion, b: Quaternion): number {
  const d = Math.min(1, Math.abs(a.x * b.x + a.y * b.y + a.z * b.z + a.w * b.w));
  return 2 * Math.acos(d);
}

function matrixFinite(m: Matrix4): boolean {
  const e = m.elements;
  for (let i = 0; i < 16; i++) if (!Number.isFinite(e[i])) return false;
  return true;
}

export class MotionTracker {
  readonly worstAngular: Worst = { value: 0, bone: "", time: 0 };
  readonly worstLinear: Worst = { value: 0, bone: "", time: 0 };
  readonly worstScale: Worst = { value: 0, bone: "", time: 0 };
  /** Every step whose angular jump exceeded `warnAt`, newest last (capped). */
  readonly overWarn: Worst[] = [];
  nonFinite: { bone: string; time: number } | null = null;
  steps = 0;
  private readonly q: Quaternion[];
  private readonly p: Vector3[];
  private readonly s: Vector3[];
  private readonly w: Vector3[];
  private readonly v: Vector3[];
  private readonly sr: Vector3[];
  private history = 0;

  constructor(private readonly bones: Bone[], private readonly warnAt = Infinity) {
    this.q = bones.map(() => new Quaternion());
    this.p = bones.map(() => new Vector3());
    this.s = bones.map(() => new Vector3());
    this.w = bones.map(() => new Vector3());
    this.v = bones.map(() => new Vector3());
    this.sr = bones.map(() => new Vector3());
  }

  /** Forget history, e.g. across a step of a different length. */
  reset(): void {
    this.history = 0;
  }

  /** Record the state after a step of length dt that ended at `time`. */
  step(dt: number, time: number): void {
    this.steps++;
    for (let i = 0; i < this.bones.length; i++) {
      const bone = this.bones[i]!;
      if (!matrixFinite(bone.matrix)) {
        if (!this.nonFinite) this.nonFinite = { bone: bone.name, time };
        continue;
      }
      readLocal(bone, _q, _p, _s);
      const q = this.q[i]!, p = this.p[i]!, s = this.s[i]!;
      const w = this.w[i]!, v = this.v[i]!, sr = this.sr[i]!;
      if (this.history >= 1 && dt > 0) {
        _inv.copy(q).invert();
        _rel.copy(_q).multiply(_inv);
        if (_rel.w < 0) _rel.set(-_rel.x, -_rel.y, -_rel.z, -_rel.w);
        const len = Math.hypot(_rel.x, _rel.y, _rel.z);
        const angle = 2 * Math.atan2(len, _rel.w);
        const k = len > 1e-12 ? angle / len / dt : 2 / dt;
        const wx = _rel.x * k, wy = _rel.y * k, wz = _rel.z * k;
        const vx = (_p.x - p.x) / dt, vy = (_p.y - p.y) / dt, vz = (_p.z - p.z) / dt;
        const sx = (_s.x - s.x) / dt, sy = (_s.y - s.y) / dt, sz = (_s.z - s.z) / dt;
        if (this.history >= 2) {
          const dw = Math.hypot(wx - w.x, wy - w.y, wz - w.z);
          const dv = Math.hypot(vx - v.x, vy - v.y, vz - v.z);
          const ds = Math.hypot(sx - sr.x, sy - sr.y, sz - sr.z);
          if (dw > this.worstAngular.value) Object.assign(this.worstAngular, { value: dw, bone: bone.name, time });
          if (dv > this.worstLinear.value) Object.assign(this.worstLinear, { value: dv, bone: bone.name, time });
          if (ds > this.worstScale.value) Object.assign(this.worstScale, { value: ds, bone: bone.name, time });
          if (dw > this.warnAt && this.overWarn.length < 200) this.overWarn.push({ value: dw, bone: bone.name, time });
        }
        w.set(wx, wy, wz);
        v.set(vx, vy, vz);
        sr.set(sx, sy, sz);
      }
      q.copy(_q);
      p.copy(_p);
      s.copy(_s);
    }
    this.history++;
  }
}

/** Snapshot of every bone's local matrix, for exact comparisons. */
export function snapshotMatrices(bones: Bone[]): Float64Array {
  const out = new Float64Array(bones.length * 16);
  bones.forEach((b, i) => out.set(b.matrix.elements, i * 16));
  return out;
}

export function maxAbsDiff(a: Float64Array, b: Float64Array): number {
  let m = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const d = Math.abs(a[i]! - b[i]!);
    if (d > m || Number.isNaN(d)) m = Number.isNaN(d) ? Infinity : d;
  }
  return a.length === b.length ? m : Infinity;
}
