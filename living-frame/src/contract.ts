/**
 * The page's single import point for the shared message contract (version 4,
 * ../../shared/protocol.ts), plus the few runtime lists the contract only implies.
 */
export {
  ACTIONS,
  ENERGY_LEVELS,
  EVENT_TYPES,
  GESTURES,
  LOOK_TARGETS,
  MAX_BEAT_STEPS,
  MAX_HEARD_CHARS,
  MAX_LABEL_CHARS,
  MAX_STEP_DELAY_MS,
  MOODS,
  PROTOCOL_VERSION,
  SOUND_LABELS,
} from "../../shared/protocol";
export type {
  ActionId,
  Beat,
  BeatStep,
  DirectorStatus,
  EnergyLevel,
  GestureId,
  LookTarget,
  MoodId,
  PerceptionEvent,
  PerceptionEventType,
  PerceptionStatus,
  PersonObservation,
  SoundLabel,
  Stage,
  ViewerState,
  WireMessage,
} from "../../shared/protocol";

import { EVENT_TYPES, type ActionId, type MoodId, type PerceptionEventType } from "../../shared/protocol";
import { CONTRACT2_ACTIONS, actionKind as benchActionKind, travelSpot as benchTravelSpot, type Action, type ActionKind, type Mood, type Spot } from "../../character-lab/src/api";

export type { ActionKind, Spot };

/** Every PerceptionEvent `type`, in contract order. */
export const PERCEPTION_EVENT_TYPES: readonly PerceptionEventType[] = EVENT_TYPES;

/**
 * Event types the test panel, the number keys and `__frame.actions.sendEvent` can fire. `heard`
 * is left out on purpose: it is the only event that carries a person's words, and on-device
 * speech to text stays off and unwired on this page.
 */
export type TestEventType = Exclude<PerceptionEventType, "heard">;
export const TEST_EVENT_TYPES: readonly TestEventType[] = EVENT_TYPES.filter((t): t is TestEventType => t !== "heard");

/** `Beat.source` values the contract allows. */
export const BEAT_SOURCES = ["model", "rules", "mock"] as const;
/** `Stage.source` values the contract allows. */
export const STAGE_SOURCES = ["rules", "model"] as const;

/**
 * Resting states, per the bench contract (`character-lab/src/api.ts`): they persist until another
 * action. One-shots return to the resting state they started from; `wake` and `peek` end in `idle`;
 * travels end in `idle` at a spot; exits (`leave_*`) end in `away`. `away` (gone, nothing drawn) is
 * a resting state too; asked for on stage the cat first leaves, reporting `leave_*` until gone.
 */
export const RESTING_ACTIONS = ["idle", "curl_sleep", "hide", "away"] as const satisfies readonly ActionId[];
export type RestingAction = (typeof RESTING_ACTIONS)[number];
export function isResting(action: ActionId): action is RestingAction {
  return (RESTING_ACTIONS as readonly string[]).includes(action);
}

/** The bench's kind of an action: resting, one_shot, transition, travel or exit. */
export function actionKind(action: ActionId): ActionKind {
  return benchActionKind(action);
}

/** The spot a travel ends at (`enter_*` go home), or null for other actions. */
export function travelSpot(action: ActionId): Spot | null {
  return benchTravelSpot(action);
}

/** Walking to a spot or leaving through a wall (the cat is on its way somewhere). */
export function isMoving(action: ActionId): boolean {
  const k = benchActionKind(action);
  return k === "travel" || k === "exit";
}

/** The wall an exit goes through, as the viewer sees it, or null. */
export function exitSide(action: ActionId): "left" | "right" | null {
  return action === "leave_left" ? "left" : action === "leave_right" ? "right" : null;
}

/** The twelve actions a contract 2 cat knows (it stays on one spot; the bench ignores the rest for it). */
export function isContract2Action(action: ActionId): boolean {
  return (CONTRACT2_ACTIONS as readonly string[]).includes(action);
}

/**
 * Compile-time proof that the wire contract's actions and moods are exactly the bench's, so a
 * validated beat can be handed to any entry's `play` and `setMood` without a mapping.
 */
type AssertSame<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const ACTIONS_MATCH_BENCH: AssertSame<ActionId, Action> = true;
export const MOODS_MATCH_BENCH: AssertSame<MoodId, Mood> = true;
