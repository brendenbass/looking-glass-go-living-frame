/**
 * Identity tracking across frames. MediaPipe returns poses in no particular order and with no
 * identities, so each frame's detections are associated with existing tracks by position.
 *
 * Method:
 *  - Each track predicts where it should be now with a constant-velocity model (velocity is
 *    smoothed, prediction is capped at `maxCoastMs` into a dropout and then held).
 *  - A detection may pair with a track only inside an elliptical gate: the distance to the
 *    prediction, measured in the track's own shoulder widths (so distance-independent, with
 *    vertical offsets down-weighted), and the change in apparent size (people at different
 *    depths look different sizes) must both be small. Both gates widen while a track is
 *    missing. The pair's cost is (distance/gate)^2 + (size change/size gate)^2, at most 1.
 *  - Leaving a detection unmatched (it starts a new tentative track) costs exactly 1, so a
 *    borderline pairing is never forced just to match more detections; otherwise a stray
 *    tentative track could steal a person's detection and push the person onto a ghost.
 *  - The assignment with the lowest total cost is found exactly by a pruned search; with at
 *    most a handful of people this takes microseconds.
 *  - New tracks start tentative and become people after N consecutive hits; confirmed tracks
 *    survive dropouts up to `leaveAfterMissingMs`, which is what keeps flicker from producing
 *    enter/leave spam and lets people be re-acquired after a brief occlusion or crossing.
 *
 * Everything is preallocated; update() does not allocate.
 */

import type { TrackingConfig } from "./config";
import { emaAlpha } from "./filters";

export class Detection {
  /** Association point, pixels. */
  cx = 0;
  cy = 0;
  /** Apparent shoulder width in pixels (NaN if unknown). */
  scalePx = Number.NaN;
}

export class Track {
  active = false;
  confirmed = false;
  /** Public id; 0 until confirmed. Never reused within a session. */
  id = 0;
  /** Set during the update in which the track was created / confirmed. */
  justCreated = false;
  justConfirmed = false;
  /** Matched in the latest update. */
  seen = false;
  /** Index into the detections array of the latest match, or -1. */
  detIndex = -1;
  createdTs = 0;
  lastSeenTs = 0;
  confirmedTs = 0;
  hits = 0;
  consecutiveHits = 0;
  cx = 0;
  cy = 0;
  vx = 0;
  vy = 0;
  scalePx = Number.NaN;

  constructor(readonly slot: number) {}

  clear(): void {
    this.active = false;
    this.confirmed = false;
    this.id = 0;
    this.justCreated = false;
    this.justConfirmed = false;
    this.seen = false;
    this.detIndex = -1;
    this.hits = 0;
    this.consecutiveHits = 0;
    this.vx = 0;
    this.vy = 0;
    this.scalePx = Number.NaN;
  }
}

/** Cost of leaving a detection unmatched; pairs cost at most 1 (the gate boundary). */
const UNMATCHED_COST = 1;
/** Small preference for confirmed tracks over tentative ones in near-ties. */
const TENTATIVE_PENALTY = 0.05;
const MAX_SPEED_SW_PER_S = 6;

export class Tracker {
  readonly tracks: Track[];
  /** Confirmed tracks removed during the latest update (ids and slots), for "left" events. */
  readonly removedIds: Int32Array;
  readonly removedSlots: Int32Array;
  removedCount = 0;

  private nextId = 1;
  private readonly maxDetections: number;
  private readonly activeSlots: Int32Array;
  private activeCount = 0;
  private readonly cost: Float64Array;
  private readonly cur: Int32Array;
  private readonly best: Int32Array;
  private readonly used: Uint8Array;
  private bestCost = Infinity;
  private nDet = 0;

  constructor(private readonly cfg: TrackingConfig) {
    const capacity = cfg.maxPeople * 2 + 2;
    this.maxDetections = cfg.maxPeople + 2;
    this.tracks = Array.from({ length: capacity }, (_, i) => new Track(i));
    this.removedIds = new Int32Array(capacity);
    this.removedSlots = new Int32Array(capacity);
    this.activeSlots = new Int32Array(capacity);
    this.cost = new Float64Array(this.maxDetections * capacity);
    this.cur = new Int32Array(this.maxDetections);
    this.best = new Int32Array(this.maxDetections);
    this.used = new Uint8Array(capacity);
  }

  get capacity(): number {
    return this.tracks.length;
  }

  get detectionCapacity(): number {
    return this.maxDetections;
  }

  /** Number of confirmed tracks currently active. */
  confirmedCount(): number {
    let n = 0;
    for (const t of this.tracks) if (t.active && t.confirmed) n++;
    return n;
  }

  /** Remove every track (watchdog / stop). Confirmed ones are listed in removedIds. */
  clear(): void {
    this.removedCount = 0;
    for (const t of this.tracks) {
      if (!t.active) continue;
      if (t.confirmed) {
        this.removedIds[this.removedCount] = t.id;
        this.removedSlots[this.removedCount] = t.slot;
        this.removedCount++;
      }
      t.clear();
    }
  }

  /**
   * Associate `n` detections (dets[0..n-1]) with the tracks at time `ts` (ms).
   * `fallbackScalePx` is used for tracks whose size has never been measured.
   */
  update(dets: ReadonlyArray<Detection>, n: number, ts: number, fallbackScalePx: number): void {
    const cfg = this.cfg;
    const cap = this.tracks.length;
    n = Math.min(n, this.maxDetections);
    this.removedCount = 0;

    this.activeCount = 0;
    for (const t of this.tracks) {
      t.justCreated = false;
      t.justConfirmed = false;
      t.seen = false;
      t.detIndex = -1;
      if (t.active) this.activeSlots[this.activeCount++] = t.slot;
    }

    // Cost matrix.
    const m = this.activeCount;
    for (let i = 0; i < n; i++) {
      const d = dets[i]!;
      for (let j = 0; j < m; j++) {
        const t = this.tracks[this.activeSlots[j]!]!;
        this.cost[i * cap + j] = this.pairCost(t, d, ts, fallbackScalePx);
      }
    }

    // Exact assignment.
    this.nDet = n;
    this.bestCost = Infinity;
    this.used.fill(0);
    this.cur.fill(-1);
    this.best.fill(-1);
    this.search(0, 0);

    // Apply matches.
    for (let i = 0; i < n; i++) {
      const j = this.best[i]!;
      if (j < 0) continue;
      const t = this.tracks[this.activeSlots[j]!]!;
      this.applyMatch(t, dets[i]!, i, ts);
    }

    // Unmatched tracks: age out.
    for (let j = 0; j < m; j++) {
      const t = this.tracks[this.activeSlots[j]!]!;
      if (t.seen) continue;
      t.consecutiveHits = 0;
      const missing = ts - t.lastSeenTs;
      if (!t.confirmed && missing > cfg.tentativeMaxMissMs) {
        t.clear();
      } else if (t.confirmed && missing > cfg.leaveAfterMissingMs) {
        this.removedIds[this.removedCount] = t.id;
        this.removedSlots[this.removedCount] = t.slot;
        this.removedCount++;
        t.clear();
      }
    }

    // Unmatched detections: new tentative tracks.
    for (let i = 0; i < n; i++) {
      if (this.best[i]! >= 0) continue;
      const t = this.allocate();
      if (!t) continue;
      const d = dets[i]!;
      t.active = true;
      t.justCreated = true;
      t.createdTs = ts;
      t.cx = d.cx;
      t.cy = d.cy;
      t.vx = 0;
      t.vy = 0;
      t.scalePx = d.scalePx;
      t.lastSeenTs = ts;
      t.hits = 1;
      t.consecutiveHits = 1;
      t.seen = true;
      t.detIndex = i;
      this.maybeConfirm(t, ts);
    }
  }

  /** Predicted position of a track at time ts (constant velocity, capped coast). */
  predictX(t: Track, ts: number): number {
    return t.cx + t.vx * (Math.min(ts - t.lastSeenTs, this.cfg.maxCoastMs) / 1000);
  }

  predictY(t: Track, ts: number): number {
    return t.cy + t.vy * (Math.min(ts - t.lastSeenTs, this.cfg.maxCoastMs) / 1000);
  }

  private pairCost(t: Track, d: Detection, ts: number, fallbackScalePx: number): number {
    const cfg = this.cfg;
    const scale = Math.max(8, Number.isFinite(t.scalePx) ? t.scalePx : Number.isFinite(d.scalePx) ? d.scalePx : fallbackScalePx);
    const dx = d.cx - this.predictX(t, ts);
    const dy = (d.cy - this.predictY(t, ts)) * cfg.verticalWeight;
    const dist = Math.hypot(dx, dy) / scale;
    const missingS = Math.max(0, ts - t.lastSeenTs) / 1000;
    const gate = cfg.gateSW * (1 + Math.min(1, cfg.gateGrowthPerS * missingS));
    const sizeGate = Math.log(cfg.sizeGate) + Math.log(cfg.sizeGateGrowth) * Math.min(1, missingS);
    let sizeTerm = 0;
    if (Number.isFinite(t.scalePx) && Number.isFinite(d.scalePx) && d.scalePx > 0 && t.scalePx > 0) {
      sizeTerm = Math.abs(Math.log(d.scalePx / t.scalePx));
    }
    const c = (dist / gate) ** 2 + (sizeTerm / sizeGate) ** 2;
    if (c > 1) return Infinity;
    return c + (t.confirmed ? 0 : TENTATIVE_PENALTY);
  }

  /** Depth-first search over assignments with pruning; no allocation. */
  private search(i: number, acc: number): void {
    if (acc >= this.bestCost) return;
    if (i === this.nDet) {
      this.bestCost = acc;
      this.best.set(this.cur);
      return;
    }
    const cap = this.tracks.length;
    for (let j = 0; j < this.activeCount; j++) {
      if (this.used[j]) continue;
      const c = this.cost[i * cap + j]!;
      if (c === Infinity) continue;
      this.used[j] = 1;
      this.cur[i] = j;
      this.search(i + 1, acc + c);
      this.used[j] = 0;
    }
    this.cur[i] = -1;
    this.search(i + 1, acc + UNMATCHED_COST);
  }

  private applyMatch(t: Track, d: Detection, detIndex: number, ts: number): void {
    const cfg = this.cfg;
    const dtS = (ts - t.lastSeenTs) / 1000;
    if (dtS > 0 && dtS < 1.5) {
      const a = emaAlpha(dtS, cfg.velocityTauS);
      t.vx += a * ((d.cx - t.cx) / dtS - t.vx);
      t.vy += a * ((d.cy - t.cy) / dtS - t.vy);
      const scale = Number.isFinite(d.scalePx) ? d.scalePx : t.scalePx;
      if (Number.isFinite(scale)) {
        const vmax = MAX_SPEED_SW_PER_S * scale;
        const v = Math.hypot(t.vx, t.vy);
        if (v > vmax) {
          t.vx *= vmax / v;
          t.vy *= vmax / v;
        }
      }
    } else if (dtS >= 1.5) {
      t.vx = 0;
      t.vy = 0;
    }
    t.cx = d.cx;
    t.cy = d.cy;
    if (Number.isFinite(d.scalePx)) {
      t.scalePx = Number.isFinite(t.scalePx) ? t.scalePx + emaAlpha(Math.max(dtS, 0), 0.15) * (d.scalePx - t.scalePx) : d.scalePx;
    }
    t.lastSeenTs = ts;
    t.hits++;
    t.consecutiveHits++;
    t.seen = true;
    t.detIndex = detIndex;
    this.maybeConfirm(t, ts);
  }

  private maybeConfirm(t: Track, ts: number): void {
    if (!t.confirmed && t.consecutiveHits >= this.cfg.enterMinConsecutiveHits) {
      t.confirmed = true;
      t.justConfirmed = true;
      t.confirmedTs = ts;
      t.id = this.nextId++;
    }
  }

  /** A free slot, evicting the stalest tentative track if the pool is full. */
  private allocate(): Track | undefined {
    let stalest: Track | undefined;
    for (const t of this.tracks) {
      if (!t.active) {
        t.clear();
        return t;
      }
      if (!t.confirmed && !t.seen && (!stalest || t.lastSeenTs < stalest.lastSeenTs)) stalest = t;
    }
    if (stalest) stalest.clear();
    return stalest;
  }
}
