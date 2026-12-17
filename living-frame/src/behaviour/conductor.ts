/**
 * The one place that decides what the cat does, so beats, the stage and the reflexes never
 * fight over it. It only ever calls the contract's `play`, `setMood` and `setLookTarget` (and
 * reads `currentAction`); the cat instance owns all of its animation.
 *
 * - Beats (director or local) play through the BeatPlayer; every beat's end is reported, so the
 *   page can send `beat_done` for director beats, including replaced ones.
 * - The stage sets the resting behaviour between beats (see `stage.ts`) and the waking rule
 *   follows the beat steps as they play.
 * - Between beats the cat returns to the stage's rest: once whatever it is doing has settled
 *   into a resting state (a one-shot finished, a walk arrived, an exit gone), it is moved to the
 *   stage's (`idle`, or `curl_sleep` when asleep) and given the stage's mood. A resting action or
 *   mood set by hand from the panel stays until the next beat ends or the next stage arrives.
 *
 * The walking cat (protocol 4, bench contract 3):
 * - **Away is a resting state the stage leaves alone.** A cat that has gone through a wall stays
 *   away between beats, whatever the stage says (asleep, drowsy, awake or lively): the stage never
 *   pulls it back on stage. It comes back by a beat (the director's return: `peek`, `enter_*`, or
 *   a reaction that brings it in first), or by the page's own safety net:
 *   - someone arrives while it is away and no beat has started within AWAY_ARRIVAL_WAIT_MS (the
 *     director is offline, or skipped the event): the page plays `peek` itself;
 *   - it has been away for AWAY_MAX_MS with no beat bringing it back (the director normally
 *     brings it back after 1 to 6 minutes): the page plays `enter_<the wall it left by>`.
 *   Once back, the stage's rest applies again (an asleep stage curls it up at home).
 * - **Walks and exits are waited out** like one-shots, with the travel cap (TRAVEL_CAP_MS)
 *   instead of the one-shot cap, before the stage's rest is applied.
 *
 * Reflexes (no director involved), by what the cat is doing:
 * - resting on stage, awake: arrival plays `acknowledge`, a wave (or a raised open hand) plays
 *   `paw_wave` (as before);
 * - asleep under the stage and not woken: suppressed (as before);
 * - a beat playing: an arrival is suppressed, the beat owns the cat (as before); a wave is held
 *   (below);
 * - walking or leaving: an arrival is suppressed, so a reflex never stops the cat half-way across
 *   the floor or at a wall (the gaze still follows the person); a wave is held (below);
 * - away: a wave is suppressed (it cannot see it); an arrival starts the AWAY_ARRIVAL_WAIT_MS
 *   wait above (the director's return beat normally comes first);
 * - a held wave: one at most (a newer wave replaces it). It is answered with `paw_wave` as soon
 *   as the cat is free (no beat playing, not walking, not away, not asleep), and dropped after
 *   WAVE_HOLD_MS, or when the person who waved (or everyone) has left;
 * - the last person leaving sends the cat to the stage's rest only when it is resting on stage:
 *   an away or walking cat is left alone.
 */
import type { Vector3 } from "three";
import type { ActionId, Beat, MoodId, Stage } from "../contract";
import { exitSide, isMoving, isResting } from "../contract";
import { BeatPlayer, ONE_SHOT_CAP_MS, TRAVEL_CAP_MS, replaceCurrent, type ArrivalPolicy, type BeatCat, type BeatEnd } from "./beatPlayer";
import { Gaze, type LookSink } from "./gaze";
import { StageState } from "./stage";

export type ConductorCat = BeatCat & LookSink;
export type BeatOrigin = "director" | "local";

export interface ConductorHooks {
  /** Every beat ends exactly once; director beats need a `beat_done`. */
  onBeatEnd?(beat: Beat, how: BeatEnd, ts: number, origin: BeatOrigin): void;
  onBeatStart?(beat: Beat, origin: BeatOrigin): void;
  note?(text: string): void;
  /** The cat waved back: at once (heldMs 0) or after holding the wave while it was busy. */
  onWaveAnswered?(kind: WaveKind, heldMs: number): void;
}

/** What the person did that the cat answers with `paw_wave`. */
export type WaveKind = "wave" | "open_palm";

export interface ConductorOptions {
  /** Straight out through the glass at the default viewer distance (world cm). */
  defaultLookPoint: Vector3;
  epochNow?: () => number;
  arrivalPolicy?: ArrivalPolicy;
}

/** Someone arrived while the cat was away: if no beat has started after this long, the page brings it back with `peek`. */
export const AWAY_ARRIVAL_WAIT_MS = 3000;
/** Away this long with no beat bringing it back: the page brings it back itself (`enter_*`). */
export const AWAY_MAX_MS = 8 * 60_000;
/** A wave that arrives while the cat walks or a beat plays waits this long for the cat to be free (a walk or a hop takes 5 to 9 s). */
export const WAVE_HOLD_MS = 6000;

/** What a reflex did: played, or why not. */
export type ReflexOutcome =
  | "played"
  | "suppressed: asleep"
  | "suppressed: beat playing"
  | "suppressed: walking"
  | "suppressed: away"
  | "held: beat playing"
  | "held: walking"
  | "waiting: away (a beat brings it back, or the page peeks in)";

export class Conductor {
  readonly stage = new StageState();
  readonly gaze: Gaze;
  readonly player: BeatPlayer;
  lastBeat: { beat: Beat; origin: BeatOrigin } | null = null;
  lastEnd: { id: string; how: BeatEnd; origin: BeatOrigin } | null = null;
  /** When the cat was first seen away (render-loop ms), or -1 while it is on stage. */
  awaySince = -1;
  /** The wall it last left by (from the exit it reported), for the page's own return. */
  leftBy: "left" | "right" | null = null;
  /** When the page will bring an away cat back for someone who arrived (ms), or 0. */
  returnDueAt = 0;
  /** The page's own returns so far (safety net), for the panel. */
  ownReturns = 0;
  /** The wave waiting for the cat to be free (render-loop ms it arrived), or null. */
  heldWave: { kind: WaveKind; personId: number; at: number } | null = null;
  private readonly origins = new WeakMap<Beat, BeatOrigin>();
  private readonly epochNow: () => number;
  /** The resting state already decided for the time between beats, or null when it must be re-applied. */
  private restIssued: ActionId | null = null;
  /** The mood already decided for the time between beats, or null when the stage's must be applied. */
  private moodIssued: MoodId | null = null;
  private waitingSince = -1;
  private lastNowMs = 0;

  constructor(
    private cat: ConductorCat,
    options: ConductorOptions,
    private readonly hooks: ConductorHooks = {},
  ) {
    this.epochNow = options.epochNow ?? Date.now;
    this.gaze = new Gaze(cat, options.defaultLookPoint);
    this.player = new BeatPlayer(
      cat,
      this.gaze,
      {
        onStepStart: (_beat, _i, step) => {
          this.returnDueAt = 0;
          if (this.stage.onStepStarted(step.action, this.epochNow())) {
            this.hooks.note?.(this.stage.woken ? "woken by a beat (idling as if awake)" : "curled up by a beat (stage energy again)");
          }
        },
        onEnd: (beat, how, ts) => {
          const origin = this.origins.get(beat) ?? "local";
          this.lastEnd = { id: beat.id, how, origin };
          this.restIssued = null;
          this.moodIssued = null;
          this.hooks.onBeatEnd?.(beat, how, ts, origin);
        },
      },
      options.arrivalPolicy ?? replaceCurrent,
      this.epochNow,
    );
  }

  // ---- beats and stage ----

  playBeat(beat: Beat, origin: BeatOrigin, nowMs: number): void {
    this.origins.set(beat, origin);
    this.lastBeat = { beat, origin };
    this.returnDueAt = 0;
    this.hooks.onBeatStart?.(beat, origin);
    this.player.play(beat, nowMs);
  }

  applyStage(stage: Stage, origin: "director" | "local"): void {
    this.stage.apply(stage, origin, this.epochNow());
    this.restIssued = null;
    this.moodIssued = null;
  }

  // ---- reflexes ----

  /** Someone arrived. */
  arrival(): ReflexOutcome {
    return this.reflexAction("acknowledge");
  }

  /**
   * Someone waved, or held up an open hand. Played at once when the cat is free; held (one at
   * most, for WAVE_HOLD_MS) while a beat plays or the cat walks; suppressed while it is asleep or
   * away.
   */
  wave(kind: WaveKind = "wave", personId = 0): ReflexOutcome {
    if (this.stage.asleep) return "suppressed: asleep";
    if (this.player.active) return this.holdWave(kind, personId, "held: beat playing");
    const now = this.cat.currentAction();
    if (now === "away") return "suppressed: away";
    if (isMoving(now)) return this.holdWave(kind, personId, "held: walking");
    this.heldWave = null;
    this.cat.play("paw_wave");
    this.hooks.onWaveAnswered?.(kind, 0);
    return "played";
  }

  /** Someone left (`count` people remain): a wave held for them, or for anyone once nobody is left, is dropped. */
  personLeft(personId: number, count: number): void {
    const h = this.heldWave;
    if (!h || (count > 0 && h.personId !== personId)) return;
    this.heldWave = null;
    this.hooks.note?.("held wave dropped: the person left");
  }

  private holdWave(kind: WaveKind, personId: number, outcome: "held: beat playing" | "held: walking"): ReflexOutcome {
    this.heldWave = { kind, personId, at: this.lastNowMs };
    return outcome;
  }

  /** Answers the held wave once the cat is free, or drops it when it has waited too long. */
  private serveHeldWave(nowMs: number): void {
    const h = this.heldWave;
    if (!h) return;
    const waited = nowMs - h.at;
    if (waited > WAVE_HOLD_MS) {
      this.heldWave = null;
      this.hooks.note?.(`held wave dropped: the cat was not free within ${WAVE_HOLD_MS / 1000} s`);
      return;
    }
    if (this.stage.asleep || this.player.active) return;
    const now = this.cat.currentAction();
    if (now === "away" || isMoving(now)) return;
    this.heldWave = null;
    this.cat.play("paw_wave");
    // The one-shot cap on settling back to rest counts from this paw wave, not from the walk before it.
    this.waitingSince = -1;
    this.hooks.onWaveAnswered?.(h.kind, Math.max(1, waited));
    this.hooks.note?.(`answered a held ${h.kind === "open_palm" ? "open palm" : "wave"} after ${(waited / 1000).toFixed(1)} s`);
  }

  /** The last person left: back to the stage's rest, if the cat is resting on stage and no beat is playing. */
  lastLeft(): ReflexOutcome {
    if (this.player.active) return "suppressed: beat playing";
    const now = this.cat.currentAction();
    if (now === "away") return "suppressed: away";
    if (isMoving(now)) return "suppressed: walking";
    this.returnDueAt = 0;
    const rest = this.stage.restAction;
    this.cat.play(rest);
    this.restIssued = rest;
    this.moodIssued = null;
    this.waitingSince = -1;
    return "played";
  }

  private reflexAction(action: "acknowledge"): ReflexOutcome {
    if (this.stage.asleep) return "suppressed: asleep";
    if (this.player.active) return "suppressed: beat playing";
    const now = this.cat.currentAction();
    if (now === "away") {
      if (this.returnDueAt === 0) this.returnDueAt = this.lastNowMs + AWAY_ARRIVAL_WAIT_MS;
      return "waiting: away (a beat brings it back, or the page peeks in)";
    }
    if (isMoving(now)) return "suppressed: walking";
    this.cat.play(action);
    return "played";
  }

  /** The focused person's world point from the reflexes, or null when nobody is tracked. */
  setPerson(point: Readonly<Vector3> | null): void {
    this.gaze.setPerson(point);
    this.gaze.apply();
  }

  // ---- manual controls (panel, automation) ----

  /** Plays an action now, outside any beat. A resting action (including `away`) stays until the next beat or stage. */
  playAction(action: ActionId): void {
    this.cat.play(action);
    this.returnDueAt = 0;
    if (isResting(action)) {
      this.restIssued = action;
      this.waitingSince = -1;
    }
  }

  setMood(mood: MoodId): void {
    this.cat.setMood(mood);
    this.moodIssued = mood;
  }

  setManualLook(point: Vector3 | null): void {
    this.gaze.setManual(point);
    this.gaze.apply();
  }

  /** A new cat instance took over: the beat in progress ends, and rest, mood and gaze are applied to the new one. */
  catReplaced(cat: ConductorCat): void {
    this.cat = cat;
    this.player.stop();
    this.restIssued = null;
    this.moodIssued = null;
    this.waitingSince = -1;
    this.awaySince = -1;
    this.returnDueAt = 0;
    this.leftBy = null;
    this.gaze.setSink(cat);
    this.gaze.apply();
  }

  /** Per frame, before the cat's own update. */
  update(nowMs: number): void {
    this.lastNowMs = nowMs;
    this.player.update(nowMs);
    this.serveHeldWave(nowMs);
    const now = this.cat.currentAction();
    const side = exitSide(now);
    if (side) this.leftBy = side;
    if (now === "away") {
      if (this.awaySince < 0) this.awaySince = nowMs;
    } else {
      this.awaySince = -1;
    }
    this.gaze.setAsleep(this.stage.asleep);
    this.gaze.setAway(now === "away");
    this.gaze.apply();
    if (!this.player.active) {
      if (now === "away" && this.ownReturn(nowMs)) return;
      this.maintainRest(nowMs, now);
    }
  }

  /** The page's safety net for an away cat (see the header). Returns true if it brought the cat back. */
  private ownReturn(nowMs: number): boolean {
    let action: ActionId | null = null;
    let why = "";
    if (this.returnDueAt > 0 && nowMs >= this.returnDueAt) {
      action = "peek";
      why = "someone arrived and no beat brought it back";
    } else if (this.awaySince >= 0 && nowMs - this.awaySince >= AWAY_MAX_MS) {
      action = this.leftBy === "right" ? "enter_right" : "enter_left";
      why = `away for ${Math.round(AWAY_MAX_MS / 60_000)} minutes`;
    }
    if (!action) return false;
    this.cat.play(action);
    this.returnDueAt = 0;
    this.awaySince = -1;
    this.restIssued = null;
    this.waitingSince = -1;
    this.ownReturns++;
    this.hooks.note?.(`page brought the cat back (${action}): ${why}`);
    return true;
  }

  /** Between beats: settle into the stage's resting state and mood (an away cat stays away). */
  private maintainRest(nowMs: number, now: ActionId): void {
    if (this.moodIssued === null) {
      this.moodIssued = this.stage.mood;
      this.cat.setMood(this.moodIssued);
    }
    if (this.restIssued !== null) return;
    if (!isResting(now)) {
      // Let a one-shot, a walk or an exit finish (with a cap, in case an entry never settles).
      if (this.waitingSince < 0) this.waitingSince = nowMs;
      if (nowMs - this.waitingSince < (isMoving(now) ? TRAVEL_CAP_MS : ONE_SHOT_CAP_MS)) return;
    }
    this.waitingSince = -1;
    const rest: ActionId = now === "away" ? "away" : this.stage.restAction;
    if (now !== rest) this.cat.play(rest);
    this.restIssued = rest;
  }

  /** The resting state the conductor is holding between beats, for the panel. */
  get rest(): ActionId | null {
    return this.restIssued;
  }
}
