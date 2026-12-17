/**
 * Small maths for Ember: easing curves, exact critically damped springs (after Daniel Holden,
 * "Spring-It-On") and a bank of damped channels. Everything only changes inside a step with
 * dt > 0, so a zero dt changes nothing and goals can jump without the output popping.
 */

export const DEG = Math.PI / 180;
export const TAU = Math.PI * 2;
const LN2x4 = 4 * Math.LN2;

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function sat(x: number): number {
  return x < 0 ? 0 : x > 1 ? 1 : x;
}

export function mix(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smoothstep on [0, 1] (clamped): zero slope at both ends. */
export function smoothstep(x: number): number {
  const t = sat(x);
  return t * t * (3 - 2 * t);
}

/** Smoothstep between two edges. */
export function ss(a: number, b: number, x: number): number {
  return smoothstep((x - a) / (b - a));
}

/** Smootherstep on [0, 1] (clamped): zero slope and curvature at both ends. */
export function smootherstep(x: number): number {
  const t = sat(x);
  return t * t * t * (t * (6 * t - 15) + 10);
}

/** sin²(π x) on [0, 1]: a bump with zero slope at both ends, 1 in the middle. */
export function bump(x: number): number {
  const s = Math.sin(Math.PI * sat(x));
  return s * s;
}

/** Rises over a..b, holds, falls over c..d. */
export function env(t: number, a: number, b: number, c: number, d: number): number {
  return ss(a, b, t) * (1 - ss(c, d, t));
}

/** Soft limit: linear near zero, never beyond ±lim. */
export function soft(x: number, lim: number): number {
  return x / (1 + Math.abs(x) / lim);
}

/** Wraps an angle to (−π, π]. */
export function wrapAngle(a: number): number {
  let x = a % TAU;
  if (x > Math.PI) x -= TAU;
  if (x <= -Math.PI) x += TAU;
  return x;
}

/** Soft upper limit: x below `max − k` unchanged, then eases toward `max` with a continuous slope. */
export function softMax(x: number, max: number, k: number): number {
  const knee = max - k;
  if (x <= knee) return x;
  return max - k * Math.exp(-(x - knee) / k);
}

/** A scalar critically damped spring. */
export class Spring {
  v = 0;
  constructor(public x = 0) {}
  step(goal: number, halflife: number, dt: number): number {
    if (dt <= 0) return this.x;
    const y = LN2x4 / (halflife + 1e-5) / 2;
    const j0 = this.x - goal;
    const j1 = this.v + j0 * y;
    const e = Math.exp(-y * dt);
    this.x = e * (j0 + j1 * dt) + goal;
    this.v = e * (this.v - j1 * y * dt);
    return this.x;
  }
  set(x: number): void {
    this.x = x;
    this.v = 0;
  }
}

/** A critically damped spring on an angle (radians), taking the short way round. */
export class AngleSpring extends Spring {
  step(goal: number, halflife: number, dt: number): number {
    const g = this.x + wrapAngle(goal - this.x);
    return super.step(g, halflife, dt);
  }
}

/**
 * A bank of scalar channels. Each channel goes: raw target → first-order lag → damped spring,
 * integrated in closed form, so any step length up to the bench's 0.5 s is stable and a change of
 * target can never move a value instantly (position and velocity stay continuous, and the lag
 * keeps the acceleration continuous too).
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
      const w = TAU * freq[i]! * rate[i]!;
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
