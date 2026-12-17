/** Small allocation-free filters and ring buffers used in the hot path. */

/** Smoothing factor for an exponential filter with time constant `tauS` over a step of `dtS`. */
export function emaAlpha(dtS: number, tauS: number): number {
  if (tauS <= 0) return 1;
  if (dtS <= 0) return 0;
  return 1 - Math.exp(-dtS / tauS);
}

/**
 * One-Euro filter (Casiez et al. 2012): low lag when moving, low jitter at rest.
 * Time in seconds.
 */
export class OneEuroFilter {
  private x = 0;
  private dx = 0;
  private lastT = 0;
  private primed = false;

  constructor(
    public minCutoffHz: number,
    public beta: number,
    public derivativeCutoffHz = 1,
  ) {}

  reset(): void {
    this.primed = false;
    this.x = 0;
    this.dx = 0;
  }

  get value(): number {
    return this.x;
  }

  filter(value: number, tS: number): number {
    if (!this.primed) {
      this.primed = true;
      this.x = value;
      this.dx = 0;
      this.lastT = tS;
      return value;
    }
    const dt = tS - this.lastT;
    this.lastT = tS;
    if (dt <= 0) return this.x;
    const rawDx = (value - this.x) / dt;
    this.dx += alphaFromCutoff(dt, this.derivativeCutoffHz) * (rawDx - this.dx);
    const cutoff = this.minCutoffHz + this.beta * Math.abs(this.dx);
    this.x += alphaFromCutoff(dt, cutoff) * (value - this.x);
    return this.x;
  }
}

function alphaFromCutoff(dtS: number, cutoffHz: number): number {
  const tau = 1 / (2 * Math.PI * cutoffHz);
  return 1 / (1 + tau / dtS);
}

/**
 * Fixed-capacity ring of (time, value) samples with a least-squares slope over a recent
 * window. Used for approach speed: a regression over ~1.5 s is far less noisy than a
 * two-point difference.
 */
export class SlopeWindow {
  private readonly t: Float64Array;
  private readonly v: Float64Array;
  private head = 0;
  private size = 0;

  constructor(readonly capacity: number) {
    this.t = new Float64Array(capacity);
    this.v = new Float64Array(capacity);
  }

  clear(): void {
    this.head = 0;
    this.size = 0;
  }

  push(tMs: number, value: number): void {
    this.t[this.head] = tMs;
    this.v[this.head] = value;
    this.head = (this.head + 1) % this.capacity;
    if (this.size < this.capacity) this.size++;
  }

  /**
   * Slope in value units per second over samples with t >= nowMs - windowMs.
   * NaN if fewer than `minSamples` samples or the samples span less than `minSpanMs`.
   */
  slopePerSecond(nowMs: number, windowMs: number, minSpanMs: number, minSamples = 4): number {
    const from = nowMs - windowMs;
    let n = 0;
    let tMin = Infinity;
    let tMax = -Infinity;
    let sumT = 0;
    let sumV = 0;
    for (let k = 0; k < this.size; k++) {
      const i = (this.head - 1 - k + this.capacity) % this.capacity;
      const ti = this.t[i]!;
      if (ti < from) break; // samples are pushed in time order
      n++;
      sumT += ti;
      sumV += this.v[i]!;
      if (ti < tMin) tMin = ti;
      if (ti > tMax) tMax = ti;
    }
    if (n < minSamples || tMax - tMin < minSpanMs) return Number.NaN;
    const meanT = sumT / n;
    const meanV = sumV / n;
    let num = 0;
    let den = 0;
    for (let k = 0; k < n; k++) {
      const i = (this.head - 1 - k + this.capacity) % this.capacity;
      const dt = this.t[i]! - meanT;
      num += dt * (this.v[i]! - meanV);
      den += dt * dt;
    }
    if (den <= 0) return Number.NaN;
    return (num / den) * 1000;
  }
}

/** Fixed-capacity ring of timestamps (for counting events in a rolling window). */
export class TimeRing {
  private readonly t: Float64Array;
  private head = 0;
  private size = 0;

  constructor(readonly capacity: number) {
    this.t = new Float64Array(capacity);
  }

  clear(): void {
    this.head = 0;
    this.size = 0;
  }

  push(tMs: number): void {
    this.t[this.head] = tMs;
    this.head = (this.head + 1) % this.capacity;
    if (this.size < this.capacity) this.size++;
  }

  /** Number of stored timestamps >= fromMs. */
  countSince(fromMs: number): number {
    let n = 0;
    for (let k = 0; k < this.size; k++) {
      const i = (this.head - 1 - k + this.capacity) % this.capacity;
      if (this.t[i]! < fromMs) break;
      n++;
    }
    return n;
  }
}
