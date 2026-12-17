/**
 * Wave detector for one arm, built on pose landmarks (no hand model needed), following the
 * lessons of the earlier Unity version:
 *  - movement is measured in shoulder widths (SW), so it works at any distance;
 *  - the wrist must be above the elbow, with good visibility;
 *  - direction reversals are counted in a rolling time window (old reversals expire one by
 *    one; nothing is hard-reset on a timer);
 *  - after firing, the arm is disarmed until the hand drops, and a cooldown applies, so one
 *    long wave fires once;
 *  - a gap in samples (stalled pipeline) clears the motion history instead of latching it.
 *
 * Reversals use a zig-zag filter: a reversal counts only after the wrist has travelled at
 * least the swing threshold back from the last extreme, which rejects landmark jitter and a
 * raised but still hand. The threshold is `minSwingSW`, but never less than `minSwingPx` pixels:
 * far from the camera a fraction of a shoulder width is only a few pixels, the size of the pose
 * model's own jitter.
 *
 * Each raised-arm episode (arm up to arm down) is also summarised as numbers (ArmEpisode), so
 * near misses can be counted: how far it swung, how many reversals (and how many there would have
 * been at half the threshold), how big the person was, how much the wrist jittered, and why it
 * did not count. No landmark track is kept beyond a short in-memory buffer for the jitter figure.
 */

import type { WaveConfig } from "./config";
import { emaAlpha, TimeRing } from "./filters";

export interface ArmSample {
  /** Pixels. */
  wristX: number;
  wristY: number;
  wristVis: number;
  elbowX: number;
  elbowY: number;
  elbowVis: number;
  /** Shoulder midpoint x in pixels (motion is measured relative to the body). */
  bodyX: number;
  /** Apparent shoulder width in pixels. */
  shoulderPx: number;
}

/** One raised-arm episode, from the arm going up to it coming down. Numbers only. */
export interface ArmEpisode {
  /** Sample time (ms) the arm went up, and the last sample it was up. */
  startTs: number;
  endTs: number;
  /** Largest swing between turning points (or before the first one), shoulder widths. */
  swingSW: number;
  /** Most direction reversals inside the rolling window at once (a wave needs `minReversals`). */
  swings: number;
  /** Mean apparent shoulder width while the arm was up, pixels. */
  shoulderPx: number;
  /** The swing needed at that size: the larger of minSwingSW and minSwingPx / shoulderPx. */
  neededSW: number;
  /** A wave was counted in this episode. */
  counted: boolean;
  /** Why it did not count, in a few words ("" when it did). */
  why: string;
  /**
   * The wrist's frame-to-frame sideways movement while the arm was up, as a standard deviation in
   * pixels: x is the wrist's horizontal position relative to the shoulder midpoint (the signal
   * the detector thresholds), samples within JITTER_TRIM_MS of the episode's first and last
   * raised sample are left out, and jitterPx = 1.4826 × median(|x[i] − x[i−1]|) / √2 over
   * consecutive remaining samples (the median absolute difference scaled to the standard
   * deviation of one sample, for Gaussian noise). A still hand gives the camera's jitter; a moving
   * hand adds its motion. NaN when fewer than JITTER_MIN_DIFFS differences remain.
   */
  jitterPx: number;
  /**
   * Like `swings` (most reversals inside the window at once, same gap rule) but counted at half
   * the swing threshold in use: several means a real back-and-forth that fell short on size,
   * 0 or 1 a single movement. Does not affect what counts.
   */
  swingsAtHalf: number;
}

/** Raised for less than this, the arm went up and down (or the pose flickered): not an episode. */
export const MIN_EPISODE_MS = 250;
/** An episode shorter than this that did not count is explained as too short, whatever it swung. */
export const SHORT_EPISODE_MS = 600;
/** The jitter figure leaves out this much at each end of an episode (the arm going up and coming down). */
export const JITTER_TRIM_MS = 300;
/** ...and needs at least this many sample-to-sample differences in between. */
export const JITTER_MIN_DIFFS = 3;
/** Raised samples kept for the jitter figure (the latest; about 21 s at 12 pose results a second). */
const JITTER_SAMPLES = 256;

/** A second zig-zag reversal count, for `swingsAtHalf` (the detector's own count is untouched). */
class ReversalCount {
  maxInWindow = 0;
  private readonly times = new TimeRing(16);
  private dir = 0;
  private extreme = 0;
  private minSeen = 0;
  private maxSeen = 0;
  private lastReversalTs = -Infinity;

  start(x: number): void {
    this.times.clear();
    this.dir = 0;
    this.minSeen = x;
    this.maxSeen = x;
    this.lastReversalTs = -Infinity;
    this.maxInWindow = 0;
  }

  update(ts: number, x: number, swing: number, windowMs: number, minGapMs: number): void {
    if (this.dir === 0) {
      if (x < this.minSeen) this.minSeen = x;
      if (x > this.maxSeen) this.maxSeen = x;
      if (x - this.minSeen >= swing) {
        this.dir = 1;
        this.extreme = x;
      } else if (this.maxSeen - x >= swing) {
        this.dir = -1;
        this.extreme = x;
      }
    } else if (this.dir === 1) {
      if (x > this.extreme) this.extreme = x;
      else if (this.extreme - x >= swing) this.reverse(ts, x, -1, minGapMs);
    } else {
      if (x < this.extreme) this.extreme = x;
      else if (x - this.extreme >= swing) this.reverse(ts, x, 1, minGapMs);
    }
    const n = this.times.countSince(ts - windowMs);
    if (n > this.maxInWindow) this.maxInWindow = n;
  }

  private reverse(ts: number, x: number, dir: number, minGapMs: number): void {
    if (ts - this.lastReversalTs >= minGapMs) this.times.push(ts);
    this.lastReversalTs = ts;
    this.dir = dir;
    this.extreme = x;
  }
}

export class WaveDetector {
  /** True while the arm counts as raised. */
  raised = false;
  /** Disarmed after a wave until the arm has been lowered for `rearmLoweredMs`. */
  armed = true;
  lastFireTs = -Infinity;
  /** Reversals currently inside the window (for debugging and open_palm suppression). */
  reversalsInWindow = 0;

  /** True while the raised wrist has started swinging (one swing of at least the threshold). */
  get moving(): boolean {
    return this.raised && this.dir !== 0;
  }

  private readonly reversals = new TimeRing(16);
  private dir = 0;
  private extreme = 0;
  /** Where the current leg of the zig-zag started (the previous turning point). */
  private legStart = 0;
  private minSeen = 0;
  private maxSeen = 0;
  private lastSampleTs = -Infinity;
  private lastReversalTs = -Infinity;
  private smoothX = 0;
  private lastRaisedTs = -Infinity;
  private loweredSince = -Infinity;
  // The episode in progress.
  private epOpen = false;
  private epStart = 0;
  private epMaxSwing = 0;
  private epMaxReversals = 0;
  private epShoulderSum = 0;
  private epSamples = 0;
  private epCounted = false;
  private readonly half = new ReversalCount();
  /** Raised samples of the episode (time, wrist x relative to the shoulder midpoint in px), a ring. */
  private readonly jitTs = new Float64Array(JITTER_SAMPLES);
  private readonly jitX = new Float64Array(JITTER_SAMPLES);
  private jitHead = 0;
  private jitSize = 0;
  private ended: ArmEpisode | null = null;

  constructor(private readonly cfg: WaveConfig) {}

  reset(): void {
    this.raised = false;
    this.armed = true;
    this.lastFireTs = -Infinity;
    this.reversalsInWindow = 0;
    this.lastSampleTs = -Infinity;
    this.lastRaisedTs = -Infinity;
    this.loweredSince = -Infinity;
    this.epOpen = false;
    this.ended = null;
    this.clearMotion();
  }

  private clearMotion(): void {
    this.reversals.clear();
    this.lastReversalTs = -Infinity;
    this.dir = 0;
    this.reversalsInWindow = 0;
  }

  /** Feed one sample; returns true when a wave fires on this sample. */
  update(ts: number, s: ArmSample): boolean {
    const cfg = this.cfg;
    if (ts - this.lastSampleTs > cfg.maxSampleGapMs) {
      // Stalled or first sample: nothing from before the gap is trusted.
      this.closeEpisode();
      this.clearMotion();
      this.raised = false;
      this.loweredSince = ts;
    }
    this.lastSampleTs = ts;

    const sw = s.shoulderPx;
    const usable = sw >= cfg.minShoulderPx && s.wristVis >= cfg.minVisibility && s.elbowVis >= cfg.minVisibility;
    const up = usable && s.elbowY - s.wristY >= cfg.raiseMarginSW * sw;

    if (!up) {
      // Tolerate brief glitches (motion blur lowers visibility mid-wave).
      if (this.raised && ts - this.lastRaisedTs <= cfg.dropToleranceMs) {
        this.refreshWindow(ts);
        return false;
      }
      if (this.raised) {
        this.raised = false;
        this.loweredSince = ts;
        this.closeEpisode();
        this.clearMotion();
      }
      if (!this.armed && ts - this.loweredSince >= cfg.rearmLoweredMs) this.armed = true;
      return false;
    }

    const rawX = (s.wristX - s.bodyX) / sw;
    if (!this.raised) {
      this.raised = true;
      this.clearMotion();
      this.smoothX = rawX;
      this.minSeen = rawX;
      this.maxSeen = rawX;
      this.openEpisode(ts);
      this.half.start(rawX);
    } else if (cfg.smoothingTauMs > 0) {
      this.smoothX += emaAlpha(ts - this.lastRaisedTs, cfg.smoothingTauMs) * (rawX - this.smoothX);
    } else {
      this.smoothX = rawX;
    }
    const x = this.smoothX;
    this.lastRaisedTs = ts;

    // The threshold in shoulder widths, with the pixel floor applied at this size.
    const swing = Math.max(cfg.minSwingSW, cfg.minSwingPx / sw);
    let travel: number;
    if (this.dir === 0) {
      if (x < this.minSeen) this.minSeen = x;
      if (x > this.maxSeen) this.maxSeen = x;
      travel = this.maxSeen - this.minSeen;
      if (x - this.minSeen >= swing) {
        this.dir = 1;
        this.legStart = this.minSeen;
        this.extreme = x;
      } else if (this.maxSeen - x >= swing) {
        this.dir = -1;
        this.legStart = this.maxSeen;
        this.extreme = x;
      }
    } else if (this.dir === 1) {
      if (x > this.extreme) this.extreme = x;
      travel = Math.max(this.extreme - this.legStart, this.extreme - x);
      if (this.extreme - x >= swing) {
        this.reversal(ts);
        this.dir = -1;
        this.legStart = this.extreme;
        this.extreme = x;
      }
    } else {
      if (x < this.extreme) this.extreme = x;
      travel = Math.max(this.legStart - this.extreme, x - this.extreme);
      if (x - this.extreme >= swing) {
        this.reversal(ts);
        this.dir = 1;
        this.legStart = this.extreme;
        this.extreme = x;
      }
    }

    this.refreshWindow(ts);
    this.half.update(ts, x, swing / 2, cfg.windowMs, cfg.minReversalGapMs);
    this.jitTs[this.jitHead] = ts;
    this.jitX[this.jitHead] = s.wristX - s.bodyX;
    this.jitHead = (this.jitHead + 1) % JITTER_SAMPLES;
    if (this.jitSize < JITTER_SAMPLES) this.jitSize++;
    if (travel > this.epMaxSwing) this.epMaxSwing = travel;
    if (this.reversalsInWindow > this.epMaxReversals) this.epMaxReversals = this.reversalsInWindow;
    this.epShoulderSum += sw;
    this.epSamples++;

    if (this.armed && this.reversalsInWindow >= cfg.minReversals && ts - this.lastFireTs >= cfg.cooldownMs) {
      this.armed = false;
      this.lastFireTs = ts;
      return true;
    }
    return false;
  }

  /** The caller accepted this arm's wave (it became a `wave` event): the episode counts. */
  markCounted(): void {
    if (this.epOpen) this.epCounted = true;
  }

  /** Close the episode in progress now (the person left or the pipeline stopped). */
  endEpisode(): void {
    this.closeEpisode();
  }

  /** The episode that ended since the last call, or null. */
  takeEpisode(): ArmEpisode | null {
    const e = this.ended;
    this.ended = null;
    return e;
  }

  private openEpisode(ts: number): void {
    this.epOpen = true;
    this.epStart = ts;
    this.epMaxSwing = 0;
    this.epMaxReversals = 0;
    this.epShoulderSum = 0;
    this.epSamples = 0;
    this.epCounted = false;
    this.jitHead = 0;
    this.jitSize = 0;
  }

  /** The jitter figure (see ArmEpisode.jitterPx) over the buffered samples of the episode. */
  private jitterPx(startTs: number, endTs: number): number {
    const diffs: number[] = [];
    let prev = Number.NaN;
    const first = (this.jitHead - this.jitSize + JITTER_SAMPLES) % JITTER_SAMPLES;
    for (let k = 0; k < this.jitSize; k++) {
      const i = (first + k) % JITTER_SAMPLES;
      const t = this.jitTs[i]!;
      if (t < startTs + JITTER_TRIM_MS || t > endTs - JITTER_TRIM_MS) continue;
      const x = this.jitX[i]!;
      if (!Number.isNaN(prev)) diffs.push(Math.abs(x - prev));
      prev = x;
    }
    if (diffs.length < JITTER_MIN_DIFFS) return Number.NaN;
    diffs.sort((a, b) => a - b);
    const m = diffs.length >> 1;
    const median = diffs.length % 2 ? diffs[m]! : (diffs[m - 1]! + diffs[m]!) / 2;
    return (1.4826 * median) / Math.SQRT2;
  }

  private closeEpisode(): void {
    if (!this.epOpen) return;
    this.epOpen = false;
    const cfg = this.cfg;
    const durMs = this.lastRaisedTs - this.epStart;
    if (durMs < MIN_EPISODE_MS && !this.epCounted) return;
    const sw = this.epSamples > 0 ? this.epShoulderSum / this.epSamples : 0;
    const needed = sw > 0 ? Math.max(cfg.minSwingSW, cfg.minSwingPx / sw) : cfg.minSwingSW;
    const swing = this.epMaxSwing;
    const swings = this.epMaxReversals;
    let why = "";
    if (!this.epCounted) {
      if (swings >= cfg.minReversals) why = "just counted a wave";
      else if (durMs < SHORT_EPISODE_MS) why = "arm not above elbow long enough";
      else if (swing < needed) why = swing >= cfg.minSwingSW ? `too far: shoulders ${Math.round(sw)} px` : `swing ${swing.toFixed(2)} of ${needed.toFixed(2)}`;
      else why = `${swings} swing${swings === 1 ? "" : "s"} of ${cfg.minReversals}`;
    }
    this.ended = {
      startTs: this.epStart,
      endTs: this.lastRaisedTs,
      swingSW: swing,
      swings,
      shoulderPx: sw,
      neededSW: needed,
      counted: this.epCounted,
      why,
      jitterPx: this.jitterPx(this.epStart, this.lastRaisedTs),
      swingsAtHalf: this.half.maxInWindow,
    };
  }

  private reversal(ts: number): void {
    // Follow the signal either way, but only count reversals that are not spike-close.
    if (ts - this.lastReversalTs >= this.cfg.minReversalGapMs) this.reversals.push(ts);
    this.lastReversalTs = ts;
  }

  private refreshWindow(ts: number): void {
    this.reversalsInWindow = this.reversals.countSince(ts - this.cfg.windowMs);
  }
}
