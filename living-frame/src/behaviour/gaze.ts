/**
 * Where the cat looks, decided in one place and handed to the cat's `setLookTarget`.
 *
 * In order of precedence:
 * 1. a manual point from the automation hook (`__frame.actions.lookAt`);
 * 2. a beat step's `lookAt`: "viewer" is the focused person's world point, or straight out
 *    through the glass at the default viewer distance when nobody is tracked; "away" releases the
 *    gaze (`setLookTarget(null)`, the cat's own gaze);
 * 3. between beats, the reflex: the focused person's world point, or none. While the cat is
 *    asleep under the stage (and not woken), the reflex gaze is released too, so a sleeping cat
 *    does not track people with its head; so it is while the cat is away (nothing is drawn, and it
 *    should come back in with its own gaze, not already locked on someone).
 *
 * `apply()` only calls the cat when the target changes (or moves), with one reused vector; the
 * contract says the cat copies it.
 */
import { Vector3 } from "three";
import type { LookTarget } from "../contract";

export interface LookSink {
  setLookTarget(point: Vector3 | null): void;
}

/** Movements smaller than this (cm) are not passed on. */
const MOVE_EPSILON = 1e-3;

export class Gaze {
  /** Straight out through the glass at the default viewer distance (world cm). */
  readonly defaultPoint: Vector3;
  manual: Vector3 | null = null;
  beatLook: LookTarget | null = null;
  asleep = false;
  away = false;
  private readonly personPoint = new Vector3();
  private hasPerson = false;
  private readonly sent = new Vector3();
  private sentNull = true;
  private dirty = true;

  constructor(
    private sink: LookSink,
    defaultPoint: Vector3,
  ) {
    this.defaultPoint = defaultPoint.clone();
  }

  /** The focused person's world point (copied), or null when nobody is tracked. */
  setPerson(point: Readonly<Vector3> | null): void {
    if (point) {
      this.personPoint.copy(point);
      this.hasPerson = true;
    } else {
      this.hasPerson = false;
    }
  }

  get person(): Vector3 | null {
    return this.hasPerson ? this.personPoint : null;
  }

  setManual(point: Vector3 | null): void {
    this.manual = point ? point.clone() : null;
  }

  setBeatLook(look: LookTarget | null): void {
    this.beatLook = look;
  }

  setAsleep(asleep: boolean): void {
    this.asleep = asleep;
  }

  setAway(away: boolean): void {
    this.away = away;
  }

  /** A new cat instance: send the current target again even if it did not change. */
  setSink(sink: LookSink): void {
    this.sink = sink;
    this.dirty = true;
  }

  /** What the cat should look at now. */
  target(): Vector3 | null {
    if (this.manual) return this.manual;
    if (this.beatLook === "away") return null;
    if (this.beatLook === "viewer") return this.hasPerson ? this.personPoint : this.defaultPoint;
    if (this.asleep || this.away) return null;
    return this.hasPerson ? this.personPoint : null;
  }

  /** What `target()` is, in words, for the panel. */
  describe(): string {
    if (this.manual) return "manual point";
    if (this.beatLook === "away") return "away (beat)";
    if (this.beatLook === "viewer") return this.hasPerson ? "the viewer (beat)" : "straight out (beat, nobody tracked)";
    if (this.asleep) return "none (asleep)";
    if (this.away) return "none (away)";
    return this.hasPerson ? "the viewer (reflex)" : "its own gaze";
  }

  /** Passes the target to the cat if it changed. */
  apply(): void {
    const t = this.target();
    if (t === null) {
      if (!this.sentNull || this.dirty) {
        this.sentNull = true;
        this.dirty = false;
        this.sink.setLookTarget(null);
      }
      return;
    }
    if (this.sentNull || this.dirty || this.sent.distanceToSquared(t) > MOVE_EPSILON * MOVE_EPSILON) {
      this.sent.copy(t);
      this.sentNull = false;
      this.dirty = false;
      this.sink.setLookTarget(this.sent);
    }
  }
}
