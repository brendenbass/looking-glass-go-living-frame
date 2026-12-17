// Restart delays: 1 s, 2 s, 5 s, 15 s, then every 30 s; forgiven after a good long run.

import { DEFAULT_BACKOFF_MS, DEFAULT_RESET_AFTER_MS } from "./config.mjs";

/** Delay before restart number `failures` (1 = first restart). */
export function backoffDelay(failures, steps = DEFAULT_BACKOFF_MS) {
  if (!Array.isArray(steps) || steps.length === 0) return 0;
  const i = Math.max(0, Math.min(failures - 1, steps.length - 1));
  return steps[i];
}

/**
 * Keeps the failure count for one service. Call started() when it starts and exited() when it
 * stops; exited() returns the delay before the next start.
 */
export class Backoff {
  constructor({ steps = DEFAULT_BACKOFF_MS, resetAfterMs = DEFAULT_RESET_AFTER_MS } = {}) {
    this.steps = steps;
    this.resetAfterMs = resetAfterMs;
    this.failures = 0;
    this.startedAt = null;
  }

  started(now = Date.now()) {
    this.startedAt = now;
  }

  /** Records an exit and returns the delay before the next start. */
  exited(now = Date.now()) {
    if (this.startedAt !== null && now - this.startedAt >= this.resetAfterMs) this.failures = 0;
    this.startedAt = null;
    this.failures += 1;
    return backoffDelay(this.failures, this.steps);
  }

  /** Called while running: once it has stayed up long enough, earlier failures are forgiven. */
  tick(now = Date.now()) {
    if (this.startedAt !== null && this.failures > 0 && now - this.startedAt >= this.resetAfterMs) this.failures = 0;
  }

  reset() {
    this.failures = 0;
  }
}
