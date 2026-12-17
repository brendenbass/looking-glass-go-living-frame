/**
 * The stage: the slow backdrop the director sends (how awake the cat is, its baseline mood),
 * and the contract's waking rule (`Stage` in shared/protocol.ts):
 *
 *   A beat containing `wake` overrides an "asleep" or "drowsy" stage. After it, the page keeps
 *   the cat awake (idling as if the energy were "awake") until a beat plays `curl_sleep` or the
 *   next `stage` message arrives, whichever comes first.
 *
 * Resting behaviour per energy, following the director's meaning (director/README.md, "Stage"):
 * - asleep: curled up asleep (`curl_sleep`) where it is; the director opens its first reaction
 *   with `wake`, and walks it home before it curls up when it is elsewhere.
 * - drowsy, awake, lively: `idle` in the stage's mood, where it is. The differences the director
 *   intends ("a little slower and calmer", "quicker, favours playful choices") are in the beats it
 *   chooses and their timing (including how often the cat walks, leaves and comes back), and in
 *   the stage mood the cat idles in; the page adds no unprompted motion of its own.
 * - away (protocol 4): whatever the energy, an away cat stays away between beats; the stage never
 *   brings it back (see conductor.ts for who does).
 *
 * Pure logic, no three.js: the conductor applies the result to the cat.
 */
import type { ActionId, EnergyLevel, MoodId, Stage } from "../contract";

/** Until the director sends a stage: awake and calm. */
export const DEFAULT_STAGE: Readonly<Stage> = { ts: 0, energy: "awake", mood: "calm", reason: "no stage from the director yet", source: "rules" };

export class StageState {
  stage: Stage = { ...DEFAULT_STAGE };
  /** True once a stage message has arrived (from the director or the automation hook). */
  received = false;
  /** Where the current stage came from: the director, the local test hook, or the page default. */
  origin: "director" | "local" | "default" = "default";
  /** Set when a beat's `wake` step plays; cleared by a `curl_sleep` step or the next stage. */
  woken = false;
  /** Epoch ms of the last change (stage message or waking rule), for the panel. */
  changedAt = 0;

  /** A new stage message: it replaces the stage and ends any waking override. */
  apply(stage: Stage, origin: "director" | "local", nowEpochMs: number): void {
    this.stage = { ...stage };
    this.received = true;
    this.origin = origin;
    this.woken = false;
    this.changedAt = nowEpochMs;
  }

  /** A beat step has started playing: the waking rule watches for `wake` and `curl_sleep`. Returns true if this changed anything. */
  onStepStarted(action: ActionId, nowEpochMs: number): boolean {
    if (action === "wake" && !this.woken) {
      this.woken = true;
      this.changedAt = nowEpochMs;
      return true;
    }
    if (action === "curl_sleep" && this.woken) {
      this.woken = false;
      this.changedAt = nowEpochMs;
      return true;
    }
    return false;
  }

  /** The energy the cat idles with: "awake" while woken out of an asleep or drowsy stage. */
  get energy(): EnergyLevel {
    const e = this.stage.energy;
    return this.woken && (e === "asleep" || e === "drowsy") ? "awake" : e;
  }

  /** Asleep under the stage and not woken by a beat. */
  get asleep(): boolean {
    return this.energy === "asleep";
  }

  get mood(): MoodId {
    return this.stage.mood;
  }

  /** The resting action between beats. */
  get restAction(): "idle" | "curl_sleep" {
    return this.asleep ? "curl_sleep" : "idle";
  }
}
