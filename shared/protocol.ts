/**
 * Living-frame message contract, version 4 (2026-11-26, "the cat walks").
 *
 * One source of truth for what the page (perception, reflexes, animation) and the Node
 * director say to each other.
 *
 * What changed from version 3, and why: the owner asked for a cat that walks around like a
 * cat and, being a ghost, hops up and through the side walls. The cat bench moved to its
 * contract 3 (`character-lab/src/api.ts`), which adds ten actions: four travels to named
 * spots, two ghost exits, two ghost entries, the resting state `away` and the `float` accent.
 * The wire contract takes exactly the bench's list, in the bench's order, so a validated beat
 * can be handed to the cat without a mapping. Nothing else changed: events, the stage, the
 * status and the wire kinds are as in version 3.
 *
 * Why a new version number rather than an addition to version 3: a beat's meaning depends on
 * the action list, and every part validates strictly. A version 3 page would drop a whole beat
 * that contains `go_back` ("action not allowed"), silently, beat after beat, and its idea of
 * the cat's resting states has no `away`. With version 4 a mismatch is caught once, at the
 * hello handshake: the director refuses a version 1-3 page with `unsupported_protocol` and the
 * page flags a director that announces another version.
 *
 * Additions on 2026-11-27, with no version change (they are optional and a reader that does not
 * know them ignores them): `DirectorCommand` and the `command` wire kind (a local tool, the HomeKit
 * service, switches AI mode), and `aiMode` / `aiAvailable` in `DirectorStatus`.
 *
 * Additions on 2026-11-28, again with no version change: the activity level (how lively the cat is
 * with company), `ACTIVITY_LEVELS`, the `{ type: "activity", level }` command and `activity` in
 * `DirectorStatus`. Nothing existing changed shape.
 *
 * Version 3 (2026-11-26) replaced version 2 (two characters with speech): ONE non-verbal
 * glowing ghost cat, so no character field, no speech text, the actions and moods are a cat's
 * body language, and a `stage` message carries the slow ambient state.
 *
 * Transport: JSON text frames over a WebSocket on ws://127.0.0.1:8787 (director listens,
 * page connects). Every frame is one `WireMessage`.
 *
 * Privacy rule baked into the types: events carry numbers and short labels only.
 * No images, no audio, no names of people.
 */

export const PROTOCOL_VERSION = 4;

// ---------------------------------------------------------------------------
// What the cat can do. The page owns the animations; the director may only choose
// from these lists, and the page validates every beat against them.
//
// "left" and "right" in action names are the VIEWER'S left and right (left = -x), as in the
// bench contract. Spots: `home` (the middle, face at the glass, the sharpest place), `left` and
// `right` (toward each side wall, front at the glass), `back` (the middle, 3.5 cm behind the
// glass). A travel takes about 5 to 8 seconds and never more than 10.
// ---------------------------------------------------------------------------

export const ACTIONS = [
  /** Mostly still: breathing, slow blinks, the occasional ear flick or tail-tip curl. */
  "idle",
  "look_around",
  /** The generic "I noticed you": ears perk, small head tilt, slow blink. */
  "acknowledge",
  /** Lifts a paw in answer to a wave. */
  "paw_wave",
  /** Curious lean toward the viewer. */
  "lean_in",
  "head_tilt",
  "startle",
  "stretch",
  /** Curls up and sleeps. */
  "curl_sleep",
  "wake",
  /** Ducks or fades down, as if shy. */
  "hide",
  /** Comes back up cautiously. From `away`: looks in through the wall it left by, then hops in. */
  "peek",
  // ---- version 4: the cat walks (travels end sitting at the spot, facing the viewer) ----
  /** Walks to the middle at the front (face at the glass). */
  "go_home",
  /** Walks toward the viewer's left wall. */
  "go_left",
  /** Walks toward the viewer's right wall. */
  "go_right",
  /** Walks to the middle, 3.5 cm behind the glass. */
  "go_back",
  /** Ghost exit: turns to the viewer's left wall, crouches, hops up and through it; ends `away`. */
  "leave_left",
  /** Ghost exit through the viewer's right wall; ends `away`. */
  "leave_right",
  /** Ghost entry: leaps out of the viewer's left wall, lands, walks home. On stage: as `go_home`. */
  "enter_left",
  /** Ghost entry through the viewer's right wall. */
  "enter_right",
  /**
   * Resting state: gone, nothing drawn. Asked for on stage, the cat first leaves through the
   * nearer wall (it reports `leave_left` or `leave_right` until it is gone).
   */
  "away",
  /** Ghost accent: drifts a little off the floor, hangs, settles back on its paws. Rare. */
  "float",
] as const;
export type ActionId = (typeof ACTIONS)[number];

/** The twelve version 3 actions (a cat built for the bench's contract 2 knows only these). */
export const V3_ACTIONS = ACTIONS.slice(0, 12) as readonly ActionId[];
/** Travels that end sitting at a spot (`enter_*` end at home). */
export const TRAVEL_ACTIONS = ["go_home", "go_left", "go_right", "go_back", "enter_left", "enter_right"] as const satisfies readonly ActionId[];
/** Ghost exits: they end `away`. */
export const EXIT_ACTIONS = ["leave_left", "leave_right"] as const satisfies readonly ActionId[];

export const MOODS = ["calm", "curious", "playful", "sleepy", "wary"] as const;
export type MoodId = (typeof MOODS)[number];

export const LOOK_TARGETS = ["viewer", "away"] as const;
export type LookTarget = (typeof LOOK_TARGETS)[number];

/**
 * Longest free-text label (`object_seen.label`, `ambient.value`, `Stage.reason`). Labels can
 * reach a model's prompt, so they are limited to letters, digits, spaces and basic punctuation.
 */
export const MAX_LABEL_CHARS = 40;
/** A beat is a short sequence: one to three steps, played in order. */
export const MAX_BEAT_STEPS = 3;
/** Longest pause allowed before a step, in milliseconds. */
export const MAX_STEP_DELAY_MS = 30_000;

// ---------------------------------------------------------------------------
// Perception: what the page has noticed. Unchanged from version 2.
// ---------------------------------------------------------------------------

/**
 * One tracked person, as estimated from the camera and (later) a radar sensor.
 * Everything here is an estimate; `distanceM` especially is rough.
 */
export interface PersonObservation {
  /** Stable while the person stays in view; reused numbers never mean the same human. */
  id: number;
  /**
   * Horizontal angle from the display's centre line, in degrees. 0 is straight in front.
   * Positive when the person stands to their own right of centre while facing the display.
   */
  angleDeg: number;
  /** Vertical angle of the person's head from the display's centre line, in degrees; positive is above. */
  elevationDeg?: number;
  /** Rough distance from the display in metres, when it can be estimated. */
  distanceM?: number;
  /** True when the face is turned toward the display. */
  facing: boolean;
  /** Positive when approaching the display, negative when leaving, in metres per second. */
  approachSpeedMps?: number;
  /** True while the person is not detected in the current frame and their position is being held or predicted. */
  coasting?: boolean;
}

/** Continuous snapshot for reflexes (look-at, turn toward). Stays in the page; not sent to the director. */
export interface ViewerState {
  /** Epoch milliseconds. */
  ts: number;
  people: PersonObservation[];
  /** `id` of the person the cat should attend to, if any. */
  focusId?: number;
  /** What the microphone hears right now, for reflexes such as ears turning toward a voice. */
  sound?: {
    /** Loudness from 0 (silence) to 1 (very loud), smoothed. */
    level: number;
    /** True while someone is talking. */
    speaking: boolean;
  };
}

export const GESTURES = ["wave", "thumbs_up", "thumbs_down", "point", "open_palm", "victory"] as const;
export type GestureId = (typeof GESTURES)[number];

/**
 * Sounds the microphone pipeline can name. The cat never speaks, but it listens: these are
 * interaction points in their own right. Classified on the device; no audio leaves the page.
 */
export const SOUND_LABELS = [
  "speech",
  "laughter",
  "singing",
  "music",
  "clap",
  "finger_snap",
  "whistle",
  /** Reserved: the stock sound classifier has no such class, so nothing produces this yet. */
  "kiss",
  "meow",
  "dog_bark",
  "doorbell",
  "knock",
  /** A sudden loud sound of no recognised kind. Its `confidence` reflects loudness, not a probability. */
  "loud_noise",
] as const;
export type SoundLabel = (typeof SOUND_LABELS)[number];

/** Longest transcribed phrase carried by a `heard` event. */
export const MAX_HEARD_CHARS = 120;

export const EVENT_TYPES = [
  "person_entered",
  "person_left",
  "person_lingering",
  "person_approaching",
  "gesture",
  "sound",
  "heard",
  "object_seen",
  "ambient",
] as const;

/**
 * Discrete, meaningful moments. These are what the director reasons about.
 * `ts` is epoch milliseconds. `count` is the number of people present after the event.
 * The `point` gesture currently means "pointing up", the only pointing pose the recogniser knows.
 */
export type PerceptionEvent =
  | { type: "person_entered"; ts: number; count: number; person: PersonObservation }
  | { type: "person_left"; ts: number; count: number; personId: number; visitSeconds?: number }
  | { type: "person_lingering"; ts: number; seconds: number; person: PersonObservation }
  | { type: "person_approaching"; ts: number; person: PersonObservation }
  | { type: "gesture"; ts: number; gesture: GestureId; person: PersonObservation }
  | { type: "sound"; ts: number; label: SoundLabel; confidence: number }
  /**
   * A short phrase someone said near the frame, transcribed on the device. Optional and off
   * by default: it is the only event that carries a person's words. Text only, at most
   * MAX_HEARD_CHARS; never audio. The text is a single line of Unicode letters, marks,
   * digits, punctuation, symbols and spaces; control and format characters, including line
   * breaks, are not allowed.
   */
  | { type: "heard"; ts: number; text: string }
  | { type: "object_seen"; ts: number; label: string; confidence: number }
  | { type: "ambient"; ts: number; kind: "time_of_day" | "weather"; value: string };

/** Derived from EVENT_TYPES so the list and the union cannot drift apart. */
export type PerceptionEventType = (typeof EVENT_TYPES)[number];
/** Compile-time proof that every event in the union is in EVENT_TYPES and the other way round. */
type AssertSame<A, B> = [A] extends [B] ? ([B] extends [A] ? true : never) : never;
export const EVENT_TYPES_MATCH_UNION: AssertSame<PerceptionEventType, PerceptionEvent["type"]> = true;

/**
 * Health of the perception pipeline, so "nobody is here" can be told apart from
 * "the camera stopped". When the state is not "ok", an empty scene means nothing.
 */
export interface PerceptionStatus {
  state: "starting" | "ok" | "stalled" | "off";
  /** Short human-readable reason, for example "no camera frames for 2 s". */
  note?: string;
}

// ---------------------------------------------------------------------------
// Beats: what the director asks the cat to do. Body language only.
// ---------------------------------------------------------------------------

export interface BeatStep {
  action: ActionId;
  mood: MoodId;
  lookAt: LookTarget;
  /**
   * Pause before this step starts, in milliseconds, measured from the end of the previous
   * step (from the start of the beat for the first step). At most MAX_STEP_DELAY_MS.
   */
  delayMs?: number;
}

export interface Beat {
  id: string;
  ts: number;
  /** The event this beat answers, if any; absent for unprompted behaviour. */
  inReplyTo?: PerceptionEventType;
  /** Where the beat came from, so the page can show it in the debug panel. */
  source: "model" | "rules" | "mock";
  steps: BeatStep[];
}

// ---------------------------------------------------------------------------
// Stage: the slow, ambient state. Changes at most every few minutes.
// ---------------------------------------------------------------------------

export const ENERGY_LEVELS = ["asleep", "drowsy", "awake", "lively"] as const;
export type EnergyLevel = (typeof ENERGY_LEVELS)[number];

/**
 * The backdrop for everything else: how awake the cat is and its baseline mood, decided
 * from context such as the time of day. The page uses it to choose idle behaviour; reflexes
 * and beats play on top of it.
 *
 * Waking: a beat containing `wake` overrides an "asleep" or "drowsy" stage. After it, the
 * page keeps the cat awake (idling as if the energy were "awake") until a beat plays
 * `curl_sleep` or the next `stage` message arrives, whichever comes first.
 *
 * Away (version 4): the stage never brings an `away` cat back by itself; a beat does (the
 * director's return), or the page's own safety net after several minutes.
 */
export interface Stage {
  ts: number;
  energy: EnergyLevel;
  mood: MoodId;
  /** Why, in a few words, for the debug panel (for example "late night"). At most MAX_LABEL_CHARS. */
  reason?: string;
  source: "rules" | "model";
}

// ---------------------------------------------------------------------------
// Wire format.
// ---------------------------------------------------------------------------

export interface DirectorStatus {
  mode: "mock" | "live";
  model?: string;
  /**
   * Whether the paid model is being used right now: "ok"; "limited" (a spending or rate
   * limit is in force, rule-based beats until it lifts); "paused" (temporary back-off after
   * errors); "off" (mock mode, or switched off until restart).
   */
  modelState: "ok" | "limited" | "paused" | "off";
  /** Why the model is not "ok", for example "daily request cap reached (300/300)". */
  modelNote?: string;
  /** Requests made to the paid model today, and the cap. */
  requestsToday: number;
  requestsCap: number;
  /** Estimated spend today in US dollars, and the cap. */
  estimatedCostTodayUsd: number;
  costCapUsd: number;
  /** Why the last event produced no beat, if it did not (for example "cooldown", "daily cap"). */
  lastSkipReason?: string;
  /** The owner's AI mode setting. Absent means false. */
  aiMode?: boolean;
  /** Whether AI mode can be switched on at all (a key is present and the director was started AI-ready). */
  aiAvailable?: boolean;
  /** The owner's activity level: how lively the cat is while someone is there (2026-11-28). Absent from older directors. */
  activity?: ActivityLevel;
}

/**
 * How lively the cat is with company: how often it does something of its own while someone is
 * there and how soon it answers the same thing again. Alone it behaves the same at every level.
 */
export const ACTIVITY_LEVELS = ["low", "moderate", "high"] as const;
export type ActivityLevel = (typeof ACTIVITY_LEVELS)[number];

/** What a local tool (the HomeKit service, `./frame activity`) may ask of the director. */
export type DirectorCommand = { type: "ai"; on: boolean } | { type: "activity"; level: ActivityLevel };

export type WireMessage =
  | { kind: "hello"; protocol: number; role: "page" | "director" | "tool" }
  | { kind: "event"; event: PerceptionEvent }
  | { kind: "perception_status"; status: PerceptionStatus }
  | { kind: "beat"; beat: Beat }
  /** Sent by the page when a beat has finished playing, so cooldowns can follow real playback. */
  | { kind: "beat_done"; beatId: string; ts: number }
  | { kind: "stage"; stage: Stage }
  | { kind: "status"; status: DirectorStatus }
  | { kind: "error"; message: string; code?: string }
  /** tool -> director. Accepted only from a connection whose hello said role "tool". */
  | { kind: "command"; command: DirectorCommand };
