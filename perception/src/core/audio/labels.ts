/**
 * YAMNet class names -> contract sound labels, and per-label debouncing so that a long laugh,
 * a conversation or a song is one event, not one per classification.
 */

import { SOUND_LABELS, type SoundLabel } from "../../protocol";
import type { ClassLabel, LabelRule } from "./config";

/** The contract labels the classifier can produce, in SOUND_LABELS order (loud_noise excluded). */
export const CLASS_LABELS = SOUND_LABELS.filter((l): l is ClassLabel => l !== "loud_noise");

/** Case- and punctuation-insensitive form of a class name ("Chuckle, chortle" -> "chucklechortle"). */
export function normalizeClassName(name: string): string {
  return name.toLowerCase().replace(/[^a-z0-9]/g, "");
}

export interface CategoryScore {
  readonly categoryName: string;
  readonly score: number;
}

/** Maps classifier categories onto CLASS_LABELS scores (max over each label's sources). */
export class LabelMapper {
  private readonly index = new Map<string, number>();

  constructor(rules: Readonly<Record<ClassLabel, LabelRule>>) {
    CLASS_LABELS.forEach((label, i) => {
      for (const src of rules[label].sources) {
        const key = normalizeClassName(src);
        const prev = this.index.get(key);
        if (prev !== undefined && prev !== i) throw new Error(`class "${src}" is mapped to both ${CLASS_LABELS[prev]} and ${label}`);
        this.index.set(key, i);
      }
    });
  }

  /** Label slot for a classifier class name, or -1. */
  slotOf(className: string): number {
    return this.index.get(normalizeClassName(className)) ?? -1;
  }

  /** Fill `out` (length CLASS_LABELS.length) with the max score per label. */
  map(categories: ReadonlyArray<CategoryScore>, out: Float32Array): void {
    out.fill(0);
    for (const c of categories) {
      const i = this.index.get(normalizeClassName(c.categoryName));
      if (i !== undefined && c.score > out[i]!) out[i] = c.score;
    }
  }
}

/**
 * One label's occurrence state machine. A new occurrence starts only after the label has been
 * absent for `rearmMs`; within an occurrence it fires once, after being present for
 * `minDurationMs`, and never within `cooldownMs` of its previous event.
 */
export class LabelTracker {
  lastActiveTs = -Infinity;
  lastFireTs = -Infinity;
  private onsetTs = 0;
  private fired = false;

  constructor(
    readonly label: SoundLabel,
    private readonly rule: LabelRule,
    private readonly releaseRatio: number,
    private readonly continueGapMs: number,
  ) {}

  reset(): void {
    this.lastActiveTs = -Infinity;
    this.lastFireTs = -Infinity;
    this.fired = false;
  }

  /** True when the label counts as present at ts (for loud_noise cancellation and debugging). */
  presentAt(ts: number): boolean {
    return ts - this.lastActiveTs <= this.continueGapMs;
  }

  /** Feed one classification; returns true when an event should fire now. */
  update(ts: number, score: number): boolean {
    const r = this.rule;
    if (r.sources.length === 0) return false;
    const since = ts - this.lastActiveTs;
    const high = score >= r.threshold;
    const holding = score >= r.threshold * this.releaseRatio && since <= this.continueGapMs;
    if (!high && !holding) return false;
    if (since >= r.rearmMs) {
      // Absent long enough: this is a new occurrence.
      this.onsetTs = ts;
      this.fired = false;
    } else if (since > this.continueGapMs) {
      // Back after a short break: the same occurrence, but the duration count restarts.
      this.onsetTs = ts;
    }
    this.lastActiveTs = ts;
    if (high && !this.fired && ts - this.onsetTs >= r.minDurationMs && ts - this.lastFireTs >= r.cooldownMs) {
      this.fired = true;
      this.lastFireTs = ts;
      return true;
    }
    return false;
  }
}
