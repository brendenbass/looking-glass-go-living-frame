/**
 * Exact damped springs (closed-form solutions of x'' = -w²(x - g) - 2ζw x'), stepped in place.
 * Stable for any dt, continuous in value and velocity, and a dt of 0 changes nothing.
 */

export function stepSpring(val: Float64Array, vel: Float64Array, i: number, goal: number, w: number, zeta: number, dt: number): void {
  if (dt <= 0) return;
  const x0 = val[i]! - goal;
  const v0 = vel[i]!;
  if (zeta >= 0.999) {
    const e = Math.exp(-w * dt);
    const c2 = v0 + w * x0;
    const p = x0 + c2 * dt;
    val[i] = goal + p * e;
    vel[i] = (c2 - w * p) * e;
  } else {
    const sw = zeta * w;
    const wd = w * Math.sqrt(1 - zeta * zeta);
    const e = Math.exp(-sw * dt);
    const c = Math.cos(wd * dt);
    const s = Math.sin(wd * dt);
    const b = (v0 + sw * x0) / wd;
    val[i] = goal + e * (x0 * c + b * s);
    vel[i] = e * ((b * wd - sw * x0) * c - (x0 * wd + sw * b) * s);
  }
}

/** A bank of scalar springs sharing arrays. */
export class SpringBank {
  readonly val: Float64Array;
  readonly vel: Float64Array;
  readonly goal: Float64Array;
  readonly w: Float64Array;
  readonly zeta: Float64Array;

  constructor(readonly size: number) {
    this.val = new Float64Array(size);
    this.vel = new Float64Array(size);
    this.goal = new Float64Array(size);
    this.w = new Float64Array(size).fill(8);
    this.zeta = new Float64Array(size).fill(1);
  }

  step(dt: number): void {
    for (let i = 0; i < this.size; i++) stepSpring(this.val, this.vel, i, this.goal[i]!, this.w[i]!, this.zeta[i]!, dt);
  }
}
