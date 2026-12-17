/**
 * The message contract (version 4), imported by relative path from the shared folder (not
 * copied), so there is one source of truth. Everything in this package imports it from here.
 */
export { EVENT_TYPES, GESTURES, MAX_HEARD_CHARS, PROTOCOL_VERSION, SOUND_LABELS } from "../../shared/protocol";
export type {
  GestureId,
  PerceptionEvent,
  PerceptionStatus,
  PersonObservation,
  SoundLabel,
  ViewerState,
} from "../../shared/protocol";
