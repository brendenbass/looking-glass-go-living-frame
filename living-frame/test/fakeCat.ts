import { Group, Skeleton, type Vector3 } from "three";
import type { CharacterInstance } from "../../character-lab/src/api";
import type { ActionId, MoodId } from "../src/contract";
import { actionKind, isContract2Action, isResting, type RestingAction } from "../src/contract";

/** One-shot lengths in seconds, roughly like the bench's example entry. */
export const FAKE_ONE_SHOT_S: Partial<Record<ActionId, number>> = {
  look_around: 2.4,
  acknowledge: 1.2,
  paw_wave: 2.0,
  lean_in: 1.8,
  head_tilt: 1.4,
  startle: 0.9,
  stretch: 2.2,
  wake: 1.6,
  peek: 1.6,
  float: 2.5,
};

/** A walk to a spot, an exit through a wall, and coming back in from away, in seconds. */
export const FAKE_TRAVEL_S = 6;
export const FAKE_EXIT_S = 4;
export const FAKE_COME_IN_S = 2;

/**
 * A fake `CharacterInstance` that follows the contract's action rules (bench contract 3):
 * resting states persist; one-shots return to the resting state they started from after their
 * length; `wake` and `peek` end in `idle`; travels report themselves for FAKE_TRAVEL_S and end in
 * `idle`; exits report themselves for FAKE_EXIT_S and end in `away`; `away` asked for on stage
 * reports `leave_left` until gone; from `away`, a one-shot or `peek` first comes in (reported as
 * that action, FAKE_COME_IN_S) and ends in `idle`. With `contract2` it ignores the ten walking
 * actions, like a contract 2 cat on the page. Time only moves in `update`. Everything the page
 * asks of it is logged.
 */
export class FakeCat implements CharacterInstance {
  readonly root = new Group();
  readonly skeleton = new Skeleton([]);
  readonly log: string[] = [];
  /** Every look target passed in (copied), null for a release. */
  readonly looks: ({ x: number; y: number; z: number } | null)[] = [];
  mood: MoodId = "calm";
  time = 0;
  private posture: RestingAction = "idle";
  private gesture: ActionId | null = null;
  /** What `currentAction()` reports while the gesture runs (`away` reports `leave_left`). */
  private reported: ActionId | null = null;
  private gestureTime = 0;
  private gestureLength = 0;
  private gestureEnd: RestingAction = "idle";

  constructor(
    private readonly oneShot: Partial<Record<ActionId, number>> = FAKE_ONE_SHOT_S,
    private readonly opts: { contract2?: boolean; travelS?: number; exitS?: number } = {},
  ) {}

  update(timeSeconds: number, dt: number): void {
    this.time = timeSeconds;
    if (!this.gesture) return;
    this.gestureTime += dt;
    if (this.gestureTime >= this.gestureLength) {
      this.posture = this.gestureEnd;
      this.gesture = null;
      this.reported = null;
    }
  }

  setLookTarget(p: Vector3 | null): void {
    this.looks.push(p ? { x: p.x, y: p.y, z: p.z } : null);
    this.log.push(p ? `look ${p.x.toFixed(1)},${p.y.toFixed(1)},${p.z.toFixed(1)}` : "look null");
  }

  play(action: ActionId): void {
    if (this.opts.contract2 && !isContract2Action(action)) return;
    this.log.push(`play ${action}`);
    const away = this.posture === "away" && this.gesture === null;
    const comeIn = away ? FAKE_COME_IN_S : 0;
    const kind = actionKind(action);
    if (action === "away") {
      if (away) {
        this.gesture = null;
        this.reported = null;
        return;
      }
      this.start(action, "leave_left", this.opts.exitS ?? FAKE_EXIT_S, "away");
      return;
    }
    if (isResting(action)) {
      if (away) {
        this.start(action, action, comeIn, action);
        return;
      }
      this.posture = action;
      this.gesture = null;
      this.reported = null;
      return;
    }
    if (kind === "travel") return this.start(action, action, (this.opts.travelS ?? FAKE_TRAVEL_S) + comeIn, "idle");
    if (kind === "exit") return this.start(action, action, this.opts.exitS ?? FAKE_EXIT_S, "away");
    const end: RestingAction = away || action === "wake" || action === "peek" ? "idle" : this.posture === "away" ? "idle" : this.posture;
    this.start(action, action, (this.oneShot[action] ?? 1) + comeIn, end);
  }

  private start(action: ActionId, reported: ActionId, seconds: number, end: RestingAction): void {
    this.gesture = action;
    this.reported = reported;
    this.gestureTime = 0;
    this.gestureLength = seconds;
    this.gestureEnd = end;
  }

  setMood(mood: MoodId): void {
    this.mood = mood;
    this.log.push(`mood ${mood}`);
  }

  currentAction(): ActionId {
    return this.reported ?? this.gesture ?? this.posture;
  }

  dispose(): void {}

  /** Log entries that are actions only. */
  plays(): string[] {
    return this.log.filter((l) => l.startsWith("play ")).map((l) => l.slice(5));
  }
}
