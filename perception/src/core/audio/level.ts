/**
 * Loudness, noise floor, voice activity, silence gate and sudden-onset detection, from
 * per-hop statistics (RMS, peak, voice-band RMS) computed in the AudioWorklet. Everything is
 * relative to the room's own noise floor, so a quiet room and a noisy one behave the same.
 * No allocation per hop.
 */

import { emaAlpha } from "../filters";
import type { LevelConfig } from "./config";

const MIN_DB = -120;

export function toDb(linear: number): number {
  return linear > 1e-6 ? 20 * Math.log10(linear) : MIN_DB;
}

/**
 * Minimum-statistics noise floor: the quietest smoothed level over a sliding window, then
 * smoothed. The first window calibrates directly.
 */
export class FloorTracker {
  floorDb = Number.NaN;
  private readonly mins: Float64Array;
  private head = 0;
  private filled = 0;
  private bucketMin = Infinity;
  private bucketStart = Number.NaN;
  private input = Number.NaN;
  private lastTs = Number.NaN;

  constructor(private readonly cfg: LevelConfig) {
    this.mins = new Float64Array(Math.max(1, Math.round(cfg.floorWindowMs / cfg.floorBucketMs)));
  }

  reset(): void {
    this.floorDb = Number.NaN;
    this.head = 0;
    this.filled = 0;
    this.bucketMin = Infinity;
    this.bucketStart = Number.NaN;
    this.input = Number.NaN;
    this.lastTs = Number.NaN;
  }

  update(ts: number, db: number): number {
    const c = this.cfg;
    const dt = Number.isFinite(this.lastTs) ? ts - this.lastTs : 0;
    this.lastTs = ts;
    this.input = Number.isFinite(this.input) ? this.input + emaAlpha(dt, c.floorInputTauMs) * (db - this.input) : db;
    if (Number.isNaN(this.bucketStart)) this.bucketStart = ts;
    if (this.input < this.bucketMin) this.bucketMin = this.input;
    if (ts - this.bucketStart >= c.floorBucketMs) {
      this.mins[this.head] = this.bucketMin;
      this.head = (this.head + 1) % this.mins.length;
      if (this.filled < this.mins.length) this.filled++;
      this.bucketMin = Infinity;
      this.bucketStart = ts;
    }
    let target = this.bucketMin;
    for (let i = 0; i < this.filled; i++) if (this.mins[i]! < target) target = this.mins[i]!;
    if (!Number.isFinite(target)) target = this.input;
    target = Math.min(c.floorMaxDb, Math.max(c.floorMinDb, target));
    if (Number.isNaN(this.floorDb) || this.filled < this.mins.length) {
      // Calibrating: follow the minimum so far directly.
      this.floorDb = target;
    } else {
      const tau = target < this.floorDb ? c.floorTauDownMs : c.floorTauUpMs;
      this.floorDb += emaAlpha(dt, tau) * (target - this.floorDb);
    }
    return this.floorDb;
  }
}

export class LevelMeter {
  /** Smoothed loudness 0..1 above the noise floor. */
  level = 0;
  /** Smoothed level in dBFS, and the noise floor in dBFS. */
  db = MIN_DB;
  floorDb = Number.NaN;
  /** Voice-band activity with hysteresis (energy only; the engine adds the classifier's veto). */
  voiceActive = false;
  /** True when the room has been at its noise floor for gateHoldMs: the classifier stays idle. */
  silent = true;
  /** Set on the hop where a sudden loud onset is detected; the jump above the floor in dB. */
  onset = false;
  onsetJumpDb = 0;

  private readonly floor: FloorTracker;
  private readonly voiceFloor: FloorTracker;
  private voiceDb = MIN_DB;
  private lastTs = Number.NaN;
  private quietSince = Number.NaN;
  private voiceAboveSince = Number.NaN;
  private voiceBelowSince = Number.NaN;
  private lastOnsetTs = -Infinity;
  private readonly history = new Float64Array(16);
  private histHead = 0;
  private histCount = 0;

  constructor(private readonly cfg: LevelConfig) {
    this.floor = new FloorTracker(cfg);
    this.voiceFloor = new FloorTracker(cfg);
  }

  reset(): void {
    this.level = 0;
    this.db = MIN_DB;
    this.floorDb = Number.NaN;
    this.voiceActive = false;
    this.silent = true;
    this.onset = false;
    this.floor.reset();
    this.voiceFloor.reset();
    this.voiceDb = MIN_DB;
    this.lastTs = Number.NaN;
    this.quietSince = Number.NaN;
    this.voiceAboveSince = Number.NaN;
    this.voiceBelowSince = Number.NaN;
    this.lastOnsetTs = -Infinity;
    this.histHead = 0;
    this.histCount = 0;
  }

  /** One hop (about 21 ms of audio). Linear RMS and peak of the full band, and RMS of the voice band. */
  update(ts: number, rms: number, peak: number, rmsVoice: number): void {
    const c = this.cfg;
    const dt = Number.isFinite(this.lastTs) ? ts - this.lastTs : 0;
    this.lastTs = ts;
    const hopDb = toDb(rms);
    void peak;

    // Level: fast attack, slower release, on dB.
    const first = this.db === MIN_DB && this.histCount === 0;
    this.db = first ? hopDb : this.db + emaAlpha(dt, hopDb > this.db ? c.attackMs : c.releaseMs) * (hopDb - this.db);
    this.floorDb = this.floor.update(ts, hopDb);
    this.level = Math.min(1, Math.max(0, (this.db - this.floorDb - c.levelOffsetDb) / c.levelRangeDb));

    // Sudden onset: this hop far above the floor and well above ~170 ms ago.
    const before = this.histCount >= 8 ? this.history[(this.histHead - 8 + 16) % 16]! : this.floorDb;
    this.onset = false;
    if (
      hopDb >= this.floorDb + c.onsetJumpDb &&
      hopDb >= before + c.onsetRiseDb &&
      hopDb >= c.onsetMinDbfs &&
      ts - this.lastOnsetTs >= c.onsetRefractoryMs
    ) {
      this.onset = true;
      this.onsetJumpDb = hopDb - this.floorDb;
      this.lastOnsetTs = ts;
    }
    this.history[this.histHead] = this.db;
    this.histHead = (this.histHead + 1) % 16;
    if (this.histCount < 16) this.histCount++;

    // Silence gate: opens at once on sound, closes after gateHoldMs at the floor.
    if (this.db > this.floorDb + c.gateDb || this.onset) {
      this.silent = false;
      this.quietSince = Number.NaN;
    } else {
      if (Number.isNaN(this.quietSince)) this.quietSince = ts;
      if (ts - this.quietSince >= c.gateHoldMs) this.silent = true;
    }

    // Voice activity on the voice band, with hold and hang-over.
    const vDb = toDb(rmsVoice);
    this.voiceDb = this.voiceDb === MIN_DB ? vDb : this.voiceDb + emaAlpha(dt, c.voiceSmoothMs) * (vDb - this.voiceDb);
    const vFloor = this.voiceFloor.update(ts, vDb);
    if (this.voiceDb >= vFloor + c.voiceOnDb) {
      this.voiceBelowSince = Number.NaN;
      if (Number.isNaN(this.voiceAboveSince)) this.voiceAboveSince = ts;
      if (!this.voiceActive && ts - this.voiceAboveSince >= c.voiceOnHoldMs) this.voiceActive = true;
    } else {
      this.voiceAboveSince = Number.NaN;
      if (this.voiceDb < vFloor + c.voiceOffDb) {
        if (Number.isNaN(this.voiceBelowSince)) this.voiceBelowSince = ts;
        if (this.voiceActive && ts - this.voiceBelowSince >= c.voiceOffHangMs) this.voiceActive = false;
      } else {
        this.voiceBelowSince = Number.NaN;
      }
    }
  }
}
