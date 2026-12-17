/**
 * Which viewer the characters should attend to. The best candidate is the nearest person who
 * is facing the display (facing dominates; a recent gesture adds a bonus), and focus is sticky:
 * a challenger must beat the current focus by a margin, continuously, for a hold time before
 * focus moves. If the focused person leaves, focus moves at once.
 */

import type { FocusConfig } from "./config";

export function focusScore(
  facing: boolean,
  distanceM: number,
  gesturedRecently: boolean,
  cfg: FocusConfig,
): number {
  const d = Number.isFinite(distanceM) ? distanceM : cfg.unknownDistanceM;
  return (facing ? cfg.facingBonus : 0) + 1 / Math.max(d, cfg.nearClampM) + (gesturedRecently ? cfg.gestureBonus : 0);
}

export class FocusSelector {
  /** Current focus id, 0 for none. */
  focusId = 0;
  private challengerId = 0;
  private challengerSince = 0;

  constructor(private readonly cfg: FocusConfig) {}

  reset(): void {
    this.focusId = 0;
    this.challengerId = 0;
  }

  /** Move focus now (for example to someone who just waved). */
  force(id: number): void {
    this.focusId = id;
    this.challengerId = 0;
  }

  /** `ids[0..n-1]` are the people present, `scores` their focusScore. Returns the focus id or 0. */
  update(ts: number, ids: ArrayLike<number>, scores: ArrayLike<number>, n: number): number {
    if (n === 0) {
      this.reset();
      return 0;
    }
    let bestIdx = 0;
    for (let i = 1; i < n; i++) if (scores[i]! > scores[bestIdx]!) bestIdx = i;

    let curIdx = -1;
    for (let i = 0; i < n; i++) if (ids[i] === this.focusId) curIdx = i;
    if (curIdx < 0) {
      // No focus yet, or the focused person left: take the best at once.
      this.focusId = ids[bestIdx]!;
      this.challengerId = 0;
      return this.focusId;
    }

    // Best challenger other than the current focus.
    let chIdx = -1;
    for (let i = 0; i < n; i++) {
      if (i === curIdx) continue;
      if (chIdx < 0 || scores[i]! > scores[chIdx]!) chIdx = i;
    }
    if (chIdx >= 0 && scores[chIdx]! > scores[curIdx]! + this.cfg.switchMargin) {
      const id = ids[chIdx]!;
      if (this.challengerId !== id) {
        this.challengerId = id;
        this.challengerSince = ts;
      } else if (ts - this.challengerSince >= this.cfg.switchHoldMs) {
        this.focusId = id;
        this.challengerId = 0;
      }
    } else {
      this.challengerId = 0;
    }
    return this.focusId;
  }
}
