/**
 * Small maths for the example: exact critically damped springs (after Daniel Holden,
 * "Spring-It-On"), easing curves and a soft limit. Springs only change inside `step` with dt > 0,
 * so a zero dt changes nothing and goals can jump without the output popping.
 */

export const DEG = Math.PI / 180;
const LN2x4 = 4 * Math.LN2;

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

/** Smoothstep on [0, 1] (clamped): zero slope at both ends. */
export function smoothstep(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * (3 - 2 * t);
}

/** Smootherstep on [0, 1] (clamped): zero slope and curvature at both ends. */
export function smootherstep(x: number): number {
  const t = clamp(x, 0, 1);
  return t * t * t * (t * (6 * t - 15) + 10);
}

/** sin²(π x) on [0, 1]: a bump with zero slope at both ends, 1 in the middle. */
export function bump(x: number): number {
  const t = clamp(x, 0, 1);
  const s = Math.sin(Math.PI * t);
  return s * s;
}

/** Wraps an angle to (−π, π]. */
export function wrapAngle(a: number): number {
  let x = a % (2 * Math.PI);
  if (x > Math.PI) x -= 2 * Math.PI;
  if (x <= -Math.PI) x += 2 * Math.PI;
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
