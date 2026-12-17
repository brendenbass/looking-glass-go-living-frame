import { Vector3 } from "three";
import type { PerceptionEvent, PerceptionStatus, PersonObservation, ViewerState } from "../contract";
import type { WaveKind } from "../behaviour/conductor";
import { focusedPerson, viewerWorldPoint, type ViewerPointOptions } from "./viewerPoint";

export interface ReflexHooks {
  /** The focused person's world point (raw, about 12 Hz; the cat smooths it), or null when nobody is tracked. */
  setLookTarget(point: Vector3 | null): void;
  /** Someone arrived: `acknowledge`. Returns what happened (played, or why not), for the panel. */
  notice(): string;
  /** Someone waved, or held up an open hand: `paw_wave` (angleDeg says which side they are on). */
  waveBack(angleDeg: number, kind: WaveKind, personId: number): string;
  /** The last person left: back to the stage's rest. */
  settle(): string;
  /** Someone left (`count` people remain), reported only while the camera is healthy. */
  personLeft?(personId: number, count: number): void;
}

/** After a stall clears, arrivals this soon are the same people being picked up again, not newcomers. */
const RESUME_GRACE_MS = 5000;
const NOTICE_MIN_GAP_MS = 3000;
/** Between two wave-backs, whether for a wave or a raised open hand. */
const WAVE_MIN_GAP_MS = 4000;
const SETTLE_DELAY_MS = 700;

/**
 * Reflexes: the part of the reaction that needs no model or director. Turns ViewerState into a
 * look target and discrete events into small local reactions, at once. The status given here is
 * the camera side's (presence comes only from the camera): one that is not "ok" means "unknown",
 * never "empty", so the gaze is released and departures it reports are not acted on.
 */
export class Reflexes {
  status: PerceptionStatus = { state: "off" };
  present = false;
  readonly point = new Vector3();
  hasPoint = false;
  focus: PersonObservation = { id: 0, angleDeg: 0, facing: false };
  lastReaction = "";
  lastReactionAt = 0;
  private recoveredAt = -Infinity;
  private noticeAt = -Infinity;
  private waveAt = -Infinity;
  private settleDue = 0;
  private everStalled = false;

  constructor(
    readonly options: ViewerPointOptions,
    private readonly hooks: ReflexHooks,
  ) {}

  /** The camera side's status (a perception SubStatus has the same shape). */
  setStatus(status: PerceptionStatus, nowMs: number): void {
    const was = this.status.state;
    this.status = status;
    if (status.state !== "ok") {
      if (status.state === "stalled") this.everStalled = true;
      this.settleDue = 0;
      this.release();
    } else if (was !== "ok" && this.everStalled) {
      this.recoveredAt = nowMs;
    }
  }

  onViewerState(state: Readonly<ViewerState>): void {
    if (this.status.state !== "ok") {
      this.release();
      return;
    }
    const p = focusedPerson(state);
    if (!p) {
      this.release();
      return;
    }
    // Copy the numbers: the library reuses its objects between publications.
    const f = this.focus;
    f.id = p.id;
    f.angleDeg = p.angleDeg;
    f.elevationDeg = p.elevationDeg;
    f.distanceM = p.distanceM;
    f.facing = p.facing;
    f.coasting = p.coasting;
    viewerWorldPoint(p, this.options, this.point);
    this.present = true;
    this.hasPoint = true;
    this.hooks.setLookTarget(this.point);
  }

  onEvent(e: PerceptionEvent, nowMs: number): void {
    const ok = this.status.state === "ok";
    switch (e.type) {
      case "person_entered":
        this.settleDue = 0;
        if (!ok || nowMs - this.recoveredAt < RESUME_GRACE_MS || nowMs - this.noticeAt < NOTICE_MIN_GAP_MS) return;
        this.noticeAt = nowMs;
        this.react("arrival", this.hooks.notice(), nowMs);
        return;
      case "person_left":
        // A departure reported while the pipeline is unhealthy is the stall emptying the scene.
        if (!ok) return;
        this.hooks.personLeft?.(e.personId, e.count);
        if (e.count === 0) this.settleDue = nowMs + SETTLE_DELAY_MS;
        return;
      case "gesture":
        // A raised open hand (held still 0.7 s) is a hello too: it catches a wave made with the
        // hand alone, which the arm-based wave cannot see.
        if (!ok || (e.gesture !== "wave" && e.gesture !== "open_palm") || nowMs - this.waveAt < WAVE_MIN_GAP_MS) return;
        this.waveAt = nowMs;
        this.react(e.gesture === "wave" ? "wave" : "open palm", this.hooks.waveBack(e.person.angleDeg, e.gesture, e.person.id), nowMs);
        return;
      default:
        return;
    }
  }

  update(nowMs: number): void {
    if (this.settleDue > 0 && nowMs >= this.settleDue) {
      this.settleDue = 0;
      if (this.status.state === "ok" && !this.present) this.react("last person left", this.hooks.settle(), nowMs);
    }
  }

  private release(): void {
    this.present = false;
    if (!this.hasPoint) return;
    this.hasPoint = false;
    this.hooks.setLookTarget(null);
  }

  private react(what: string, outcome: string, nowMs: number): void {
    this.lastReaction = `${what}: ${outcome}`;
    this.lastReactionAt = nowMs;
  }
}
