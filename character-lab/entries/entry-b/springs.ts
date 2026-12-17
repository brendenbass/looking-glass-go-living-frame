/**
 * A bank of scalar channels. Each channel goes: raw target → first-order lag → damped spring,
 * integrated in closed form, so any step length up to the bench's 0.5 s is stable and a change of
 * target can never move a value instantly (position and velocity are always continuous, and the
 * lag keeps the acceleration continuous too).
 */
export class SpringBank {
  readonly x: Float64Array;
  readonly v: Float64Array;
  /** Raw targets: cleared and rebuilt by the pose code every update. */
  readonly target: Float64Array;
  readonly freq: Float64Array;
  readonly zeta: Float64Array;
  readonly lag: Float64Array;
  /** Per-channel frequency multiplier for this update (tempo). */
  readonly rate: Float64Array;
  private readonly goal: Float64Array;

  constructor(readonly count: number) {
    this.x = new Float64Array(count);
    this.v = new Float64Array(count);
    this.target = new Float64Array(count);
    this.goal = new Float64Array(count);
    this.freq = new Float64Array(count).fill(2);
    this.zeta = new Float64Array(count).fill(1);
    this.lag = new Float64Array(count).fill(0.04);
    this.rate = new Float64Array(count).fill(1);
  }

  /** Puts every channel at its current target with no velocity (used once, at build time). */
  snap(): void {
    this.x.set(this.target);
    this.goal.set(this.target);
    this.v.fill(0);
  }

  step(dt: number): void {
    const { x, v, target, goal, freq, zeta, lag, rate } = this;
    for (let i = 0; i < this.count; i++) {
      const tau = lag[i]!;
      const g = goal[i]! + (target[i]! - goal[i]!) * (tau > 1e-5 ? 1 - Math.exp(-dt / tau) : 1);
      goal[i] = g;
      const w = 6.283185307179586 * freq[i]! * rate[i]!;
      const z = zeta[i]!;
      const x0 = x[i]! - g;
      const v0 = v[i]!;
      if (z >= 0.999) {
        const e = Math.exp(-w * dt);
        const c = v0 + w * x0;
        x[i] = g + e * (x0 + c * dt);
        v[i] = e * (v0 - c * w * dt);
      } else {
        const wd = w * Math.sqrt(1 - z * z);
        const e = Math.exp(-z * w * dt);
        const cs = Math.cos(wd * dt);
        const sn = Math.sin(wd * dt);
        const b = (v0 + z * w * x0) / wd;
        x[i] = g + e * (x0 * cs + b * sn);
        v[i] = e * (v0 * cs - (x0 * wd + z * w * b) * sn);
      }
    }
  }
}
