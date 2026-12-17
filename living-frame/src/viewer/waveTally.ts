import type { WaveKind } from "../behaviour/conductor";

/** The parts of perception's ArmEpisode (perception/src/core/wave.ts) the tally keeps. */
export interface ArmEpisodeLike {
  swingSW: number;
  swings: number;
  shoulderPx: number;
  counted: boolean;
  why: string;
  /** The wrist's frame-to-frame jitter while the arm was up, px (NaN when the episode was too short to tell). */
  jitterPx: number;
  /** Reversals there would have been at half the swing threshold. */
  swingsAtHalf: number;
}

/** The wave detector's thresholds in use (perception's `core.cfg.wave`). */
export interface WaveThresholds {
  minSwingPx: number;
  minSwingSW: number;
}

/** The running jitter median covers at most this many of the latest episodes. */
export const JITTER_EPISODES_KEPT = 1000;

/**
 * The heartbeat's `senses.wave` (kiosk.ts). `./frame status` reads exactly this shape, so change
 * it only together with the launcher.
 */
export interface WaveSummary {
  /** Raised-arm episodes since the page loaded. */
  arms: number;
  /** Of those, how many counted as a wave. */
  waves: number;
  /** Raised open hands the cat answered with a paw wave. */
  palms: number;
  /** Waves (or open hands) answered late, once the cat had finished walking or a beat. */
  held: number;
  /**
   * The latest episode, or null before the first. `jitterPx` (one decimal; null when the episode
   * was too short to tell) and `swingsAtHalf` were added later on 2026-11-28.
   */
  last: {
    agoMs: number;
    swingSW: number;
    swings: number;
    shoulderPx: number;
    counted: boolean;
    why: string;
    jitterPx: number | null;
    swingsAtHalf: number;
  } | null;
  /** The swing floor in pixels the wave detector is using (the library's 16, or the page's `waveMinPx`). Added 2026-11-28. */
  minPx: number;
  /** The swing threshold in shoulder widths in use (the library's 0.28, or the page's `waveMinSW`). */
  minSW: number;
  /** Median of the episodes' jitter figures since the page loaded (the latest JITTER_EPISODES_KEPT), one decimal; null before any. */
  jitterPx: number | null;
}

/**
 * Counts raised-arm episodes and wave-backs for the heartbeat, so a day of real waves says
 * whether the detector's numbers are right. Numbers only, in memory, from page load; nothing is
 * stored or sent anywhere else.
 */
export class WaveTally {
  arms = 0;
  waves = 0;
  palms = 0;
  held = 0;
  private last: (ArmEpisodeLike & { at: number }) | null = null;
  /** Finite jitter figures of the latest episodes, oldest first. */
  private readonly jitters: number[] = [];

  /** An episode ended (perception's onArmEpisode); `nowMs` is the page clock. */
  episode(e: ArmEpisodeLike, nowMs: number): void {
    this.arms++;
    if (e.counted) this.waves++;
    this.last = { at: nowMs, swingSW: e.swingSW, swings: e.swings, shoulderPx: e.shoulderPx, counted: e.counted, why: e.why, jitterPx: e.jitterPx, swingsAtHalf: e.swingsAtHalf };
    if (Number.isFinite(e.jitterPx)) {
      this.jitters.push(e.jitterPx);
      if (this.jitters.length > JITTER_EPISODES_KEPT) this.jitters.shift();
    }
  }

  /** The cat waved back (Conductor's onWaveAnswered). */
  answered(kind: WaveKind, heldMs: number): void {
    if (kind === "open_palm") this.palms++;
    if (heldMs > 0) this.held++;
  }

  /** `wave`: the thresholds the running perception uses (`core.cfg.wave`). */
  summary(nowMs: number, wave: WaveThresholds): WaveSummary {
    const l = this.last;
    return {
      arms: this.arms,
      waves: this.waves,
      palms: this.palms,
      held: this.held,
      last: l
        ? {
            agoMs: Math.max(0, Math.round(nowMs - l.at)),
            swingSW: finite(Math.round(l.swingSW * 100) / 100),
            swings: l.swings,
            shoulderPx: finite(Math.round(l.shoulderPx)),
            counted: l.counted,
            why: l.why,
            jitterPx: oneDecimal(l.jitterPx),
            swingsAtHalf: l.swingsAtHalf,
          }
        : null,
      minPx: finite(wave.minSwingPx),
      minSW: finite(Math.round(wave.minSwingSW * 100) / 100),
      jitterPx: oneDecimal(median(this.jitters)),
    };
  }
}

function oneDecimal(v: number): number | null {
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : null;
}

function median(values: readonly number[]): number {
  if (values.length === 0) return Number.NaN;
  const v = [...values].sort((a, b) => a - b);
  const m = v.length >> 1;
  return v.length % 2 ? v[m]! : (v[m - 1]! + v[m]!) / 2;
}

function finite(v: number): number {
  return Number.isFinite(v) ? v : 0;
}
