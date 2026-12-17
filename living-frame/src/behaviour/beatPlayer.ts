/**
 * Plays a validated version 4 beat on the cat.
 *
 * Steps play in order. Each waits its `delayMs` (from the end of the previous step, or from the
 * start of the beat for the first one), then sets the mood, plays the action and sets the gaze.
 * When a step ends depends on the kind of action (the bench's `actionKind`, `character-lab/src/api.ts`):
 *
 * - One-shots and transitions (`look_around`, `acknowledge`, `paw_wave`, `lean_in`, `head_tilt`,
 *   `startle`, `stretch`, `float`, `wake`, `peek`): the step ends when the cat's `currentAction()`
 *   leaves the action, after having reported it. If the cat never reports it but is back in a
 *   resting state after ONE_SHOT_GRACE_MS (an entry that ignores the action, or wakes up first and
 *   reports `wake` before the one-shot), the step ends then. ONE_SHOT_CAP_MS caps the step, so a
 *   stuck entry cannot stall the beat.
 * - Travels (`go_home`, `go_left`, `go_right`, `go_back`, `enter_left`, `enter_right`) and exits
 *   (`leave_left`, `leave_right`): the same rule. A travel reports itself until the cat sits at the
 *   spot (`idle`); an exit until it is gone (`away`). They are slow (5 to 8 s, at most the bench's
 *   10 s), so they are capped at TRAVEL_CAP_MS instead, and so is any step that starts while the cat
 *   is away or on its way somewhere (a one-shot from away first brings the cat back in).
 * - `away`: the step ends once the cat reports `away` (at once if it is already gone; on stage it
 *   first reports `leave_*` while it leaves). A cat that ignores it (a contract 2 cat) and is still
 *   resting after ONE_SHOT_GRACE_MS ends the step then. Capped at TRAVEL_CAP_MS.
 * - Other resting actions (`idle`, `curl_sleep`, `hide`) never end on their own, so the step holds
 *   for RESTING_HOLD_MS[action]: idle 2 s, curl_sleep 3 s, hide 1.2 s. These are the director's own
 *   playback estimates (director/src/playback.ts, ACTION_MS), so `beat_done` arrives about when
 *   the director expects it and its cooldown follows real playback. After the beat, the cat goes
 *   back to the stage's resting behaviour (the conductor does that).
 *
 * `onEnd` is called exactly once for every beat handed to `play`: "done" when its last step
 * ended, "replaced" when a newer beat took over (or pushed it out of the queue), "stopped" when
 * `stop` was called. The page sends `beat_done` for director beats in every case.
 *
 * A beat that arrives while another is playing: what happens is decided by an `ArrivalPolicy`.
 * The default, `replaceCurrent`, is what the version 2 player did: the new beat replaces the
 * current one at once (the rest of the old one is dropped; the cat's own springs blend the
 * motion). The player can also queue (one slot, newest wins), so a per-beat `interrupt` flag
 * (an agreed future contract change) only needs a policy such as
 * `(current, incoming) => incoming.interrupt === false ? "queue" : "replace"`.
 *
 * Driven by `update(nowMs)` from the render loop, so tests can run it on fake time.
 */
import { LAB_RULES } from "../../../character-lab/src/api";
import type { ActionId, Beat, BeatStep, LookTarget, MoodId } from "../contract";
import { actionKind, isMoving, isResting, type RestingAction } from "../contract";

/** What the player needs from the cat: a subset of the bench contract's `CharacterInstance`. */
export interface BeatCat {
  play(action: ActionId): void;
  setMood(mood: MoodId): void;
  currentAction(): ActionId;
}

/** Where the player sends a step's `lookAt` (null when the beat ends). */
export interface BeatGaze {
  setBeatLook(look: LookTarget | null): void;
}

export type BeatEnd = "done" | "replaced" | "stopped";
export type ArrivalDecision = "replace" | "queue";
export type ArrivalPolicy = (current: Beat, incoming: Beat) => ArrivalDecision;

/** The version 2 behaviour, kept: a newer beat replaces the one playing. */
export const replaceCurrent: ArrivalPolicy = () => "replace";

export interface BeatPlayerHooks {
  onStepStart?(beat: Beat, index: number, step: BeatStep): void;
  /** Called once per beat. `ts` is epoch ms, for `beat_done`. */
  onEnd?(beat: Beat, how: BeatEnd, ts: number): void;
}

/** How long a resting action holds before the next step (or the end of the beat), ms. (`away` ends when the cat is gone.) */
export const RESTING_HOLD_MS: Readonly<Record<Exclude<RestingAction, "away">, number>> = { idle: 2000, curl_sleep: 3000, hide: 1200 };
/** A one-shot the cat never reports is taken as finished once the cat rests again after this long, ms. */
export const ONE_SHOT_GRACE_MS = 500;
/** No one-shot step lasts longer than this, ms. */
export const ONE_SHOT_CAP_MS = 10_000;
/**
 * No travel, exit or `away` step (nor a step that starts while the cat is away or on its way)
 * lasts longer than this, ms: the bench's longest travel (10 s, lead-ins included) plus 4 s.
 */
export const TRAVEL_CAP_MS = LAB_RULES.travelMaxSeconds * 1000 + 4000;

export type BeatPhase = "idle" | "delay" | "step";

export class BeatPlayer {
  private beat: Beat | null = null;
  private queued: Beat | null = null;
  private index = 0;
  private phase: BeatPhase = "idle";
  /** When the delay began, or when the current step began, ms. */
  private phaseStart = 0;
  private sawAction = false;
  /** The current step started while the cat was away or on its way somewhere (a lead-in comes first). */
  private leadIn = false;
  completed = 0;
  replaced = 0;
  stopped = 0;

  constructor(
    private readonly cat: BeatCat,
    private readonly gaze: BeatGaze,
    private readonly hooks: BeatPlayerHooks = {},
    private readonly policy: ArrivalPolicy = replaceCurrent,
    private readonly epochNow: () => number = Date.now,
  ) {}

  get current(): Beat | null {
    return this.beat;
  }

  get next(): Beat | null {
    return this.queued;
  }

  get stepIndex(): number {
    return this.index;
  }

  get state(): BeatPhase {
    return this.phase;
  }

  get active(): boolean {
    return this.phase !== "idle";
  }

  /** The step playing or waiting, if any. */
  get step(): BeatStep | null {
    return this.beat?.steps[this.index] ?? null;
  }

  play(beat: Beat, nowMs: number): void {
    if (this.beat && this.phase !== "idle") {
      if (this.policy(this.beat, beat) === "queue") {
        if (this.queued) this.end(this.queued, "replaced");
        this.queued = beat;
        return;
      }
      this.end(this.beat, "replaced");
    }
    this.begin(beat, nowMs);
  }

  /** Ends the current beat and drops any queued one (both reported as "stopped"). */
  stop(): void {
    const q = this.queued;
    this.queued = null;
    if (q) this.end(q, "stopped");
    if (this.beat && this.phase !== "idle") {
      const b = this.beat;
      this.reset();
      this.gaze.setBeatLook(null);
      this.end(b, "stopped");
    }
  }

  update(nowMs: number): void {
    // Several transitions can fall inside one long frame; loop until nothing is due.
    for (let guard = 0; guard < 8 && this.beat; guard++) {
      const beat: Beat = this.beat;
      const step = beat.steps[this.index]!;
      if (this.phase === "delay") {
        const due = this.phaseStart + (step.delayMs ?? 0);
        if (nowMs < due) return;
        this.startStep(beat, due);
        continue;
      }
      if (this.phase !== "step") return;
      const endedAt = this.stepEnd(step.action, nowMs);
      if (endedAt < 0) return;
      this.index++;
      if (this.index < beat.steps.length) {
        this.phase = "delay";
        this.phaseStart = endedAt;
        continue;
      }
      this.completed++;
      this.reset();
      this.gaze.setBeatLook(null);
      this.hooks.onEnd?.(beat, "done", this.epochNow());
      const q = this.queued;
      if (q) {
        this.queued = null;
        this.begin(q, nowMs, false);
        continue;
      }
      return;
    }
  }

  /** When the current step ended (ms), or -1 while it is still playing. */
  private stepEnd(action: ActionId, nowMs: number): number {
    const start = this.phaseStart;
    const elapsed = nowMs - start;
    if (action === "away") {
      if (elapsed >= TRAVEL_CAP_MS) return start + TRAVEL_CAP_MS;
      const now = this.cat.currentAction();
      if (now === "away") return nowMs;
      if (actionKind(now) === "exit") {
        this.sawAction = true;
        return -1;
      }
      // Interrupted after it began leaving, or ignored by a cat that cannot leave.
      if (this.sawAction) return nowMs;
      return isResting(now) && elapsed >= ONE_SHOT_GRACE_MS ? nowMs : -1;
    }
    if (isResting(action)) {
      const hold = RESTING_HOLD_MS[action];
      return elapsed >= hold ? start + hold : -1;
    }
    const cap = this.leadIn || isMoving(action) ? TRAVEL_CAP_MS : ONE_SHOT_CAP_MS;
    if (elapsed >= cap) return start + cap;
    const now = this.cat.currentAction();
    if (now === action) {
      this.sawAction = true;
      return -1;
    }
    if (this.sawAction) return nowMs;
    return isResting(now) && elapsed >= ONE_SHOT_GRACE_MS ? nowMs : -1;
  }

  /** Starts a beat: its first delay runs from now; until its first step, the gaze is the reflex's. */
  private begin(beat: Beat, nowMs: number, run = true): void {
    this.beat = beat;
    this.index = 0;
    this.phase = "delay";
    this.phaseStart = nowMs;
    this.gaze.setBeatLook(null);
    if (run) this.update(nowMs);
  }

  private startStep(beat: Beat, at: number): void {
    const step = beat.steps[this.index]!;
    this.phase = "step";
    this.phaseStart = at;
    this.sawAction = false;
    const before = this.cat.currentAction();
    this.leadIn = before === "away" || isMoving(before);
    this.cat.setMood(step.mood);
    this.cat.play(step.action);
    this.gaze.setBeatLook(step.lookAt);
    this.hooks.onStepStart?.(beat, this.index, step);
  }

  private end(beat: Beat, how: BeatEnd): void {
    if (how === "replaced") this.replaced++;
    else if (how === "stopped") this.stopped++;
    this.hooks.onEnd?.(beat, how, this.epochNow());
  }

  private reset(): void {
    this.beat = null;
    this.phase = "idle";
    this.index = 0;
  }
}
