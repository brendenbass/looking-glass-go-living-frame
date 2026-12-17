import { ACTIVITY_LEVELS, GESTURES, MAX_HEARD_CHARS, MAX_LABEL_CHARS, PROTOCOL_VERSION, SOUND_LABELS } from "./protocol.ts";
import type { DirectorCommand, GestureId, PerceptionEvent, PerceptionStatus, PersonObservation, SoundLabel, WireMessage } from "./protocol.ts";

/**
 * Protocol versions the director accepts in a client's hello. Version 4 (the walking cat) is not
 * compatible with 1 to 3: a version 3 page would reject every beat that asks the cat to walk.
 */
export const SUPPORTED_PROTOCOLS: readonly number[] = [PROTOCOL_VERSION];

/** Free-text labels from the page go into the prompt, so they are kept short and plain. */
const LABEL_RE = /^[\p{L}\p{N} _\-'.,]+$/u;
/** A heard phrase: printable letters, marks, digits, punctuation, symbols and spaces; no control or format characters. */
const HEARD_RE = /^[\p{L}\p{M}\p{N}\p{P}\p{S}\p{Zs}]+$/u;
const PERCEPTION_STATES = ["starting", "ok", "stalled", "off"] as const;
const MAX_NOTE_CHARS = 120;
const MAX_BEAT_ID_CHARS = 100;
/** Longest visit the director takes at face value (a week). */
const MAX_VISIT_SECONDS = 7 * 86_400;

type Result<T> = { ok: true; value: T } | { ok: false; error: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
const isInt = (v: unknown): v is number => Number.isInteger(v);

function label(v: unknown, field: string): Result<string> {
  if (typeof v !== "string") return { ok: false, error: `${field} must be a string` };
  const s = v.trim().replace(/\s+/g, " ");
  if (s.length === 0 || s.length > MAX_LABEL_CHARS) return { ok: false, error: `${field} must be 1-${MAX_LABEL_CHARS} characters` };
  if (!LABEL_RE.test(s)) return { ok: false, error: `${field} may contain only letters, digits, spaces and _-'.,` };
  return { ok: true, value: s };
}

function confidence(v: unknown): Result<number> {
  if (!isNum(v) || v < 0 || v > 1) return { ok: false, error: "confidence must be a number from 0 to 1" };
  return { ok: true, value: v };
}

export function validatePerson(v: unknown): Result<PersonObservation> {
  if (!isObj(v)) return { ok: false, error: "person must be an object" };
  if (!isInt(v.id)) return { ok: false, error: "person.id must be an integer" };
  if (!isNum(v.angleDeg) || Math.abs(v.angleDeg) > 180) return { ok: false, error: "person.angleDeg must be a number from -180 to 180" };
  if (typeof v.facing !== "boolean") return { ok: false, error: "person.facing must be a boolean" };
  const p: PersonObservation = { id: v.id, angleDeg: v.angleDeg, facing: v.facing };
  if (v.distanceM !== undefined) {
    if (!isNum(v.distanceM) || v.distanceM < 0 || v.distanceM > 100) return { ok: false, error: "person.distanceM must be 0-100" };
    p.distanceM = v.distanceM;
  }
  if (v.approachSpeedMps !== undefined) {
    if (!isNum(v.approachSpeedMps) || Math.abs(v.approachSpeedMps) > 20) return { ok: false, error: "person.approachSpeedMps must be -20 to 20" };
    p.approachSpeedMps = v.approachSpeedMps;
  }
  if (v.elevationDeg !== undefined) {
    if (!isNum(v.elevationDeg) || Math.abs(v.elevationDeg) > 90) return { ok: false, error: "person.elevationDeg must be a number from -90 to 90" };
    p.elevationDeg = v.elevationDeg;
  }
  if (v.coasting !== undefined) {
    if (typeof v.coasting !== "boolean") return { ok: false, error: "person.coasting must be a boolean" };
    p.coasting = v.coasting;
  }
  return { ok: true, value: p };
}

/** Validates a page's perception health report. The note is cleaned and shortened, not rejected. */
export function validatePerceptionStatus(v: unknown): Result<PerceptionStatus> {
  if (!isObj(v)) return { ok: false, error: "status must be an object" };
  if (!(PERCEPTION_STATES as readonly unknown[]).includes(v.state)) return { ok: false, error: `status.state must be one of ${PERCEPTION_STATES.join(", ")}` };
  const s: PerceptionStatus = { state: v.state as PerceptionStatus["state"] };
  if (v.note !== undefined) {
    if (typeof v.note !== "string") return { ok: false, error: "status.note must be a string" };
    const note = v.note.replace(/[\u0000-\u001f\u007f-\u009f]/g, " ").replace(/\s+/g, " ").trim().slice(0, MAX_NOTE_CHARS);
    if (note) s.note = note;
  }
  return { ok: true, value: s };
}

/** Validates and normalises one PerceptionEvent. Unknown extra fields are dropped. */
export function validateEvent(v: unknown): Result<PerceptionEvent> {
  if (!isObj(v)) return { ok: false, error: "event must be an object" };
  if (!isNum(v.ts) || v.ts <= 0) return { ok: false, error: "event.ts must be epoch milliseconds" };
  const ts = v.ts;
  const needPerson = (): Result<PersonObservation> => validatePerson(v.person);
  const count = (): Result<number> =>
    isInt(v.count) && v.count >= 0 && v.count <= 100 ? { ok: true, value: v.count } : { ok: false, error: "count must be an integer 0-100" };

  switch (v.type) {
    case "person_entered": {
      const c = count();
      if (!c.ok) return c;
      const p = needPerson();
      if (!p.ok) return p;
      return { ok: true, value: { type: "person_entered", ts, count: c.value, person: p.value } };
    }
    case "person_left": {
      const c = count();
      if (!c.ok) return c;
      if (!isInt(v.personId)) return { ok: false, error: "personId must be an integer" };
      const left: Extract<PerceptionEvent, { type: "person_left" }> = { type: "person_left", ts, count: c.value, personId: v.personId };
      if (v.visitSeconds !== undefined) {
        if (!isNum(v.visitSeconds) || v.visitSeconds < 0 || v.visitSeconds > MAX_VISIT_SECONDS) {
          return { ok: false, error: `visitSeconds must be 0-${MAX_VISIT_SECONDS}` };
        }
        left.visitSeconds = v.visitSeconds;
      }
      return { ok: true, value: left };
    }
    case "person_lingering": {
      if (!isNum(v.seconds) || v.seconds < 0 || v.seconds > 86_400) return { ok: false, error: "seconds must be 0-86400" };
      const p = needPerson();
      if (!p.ok) return p;
      return { ok: true, value: { type: "person_lingering", ts, seconds: v.seconds, person: p.value } };
    }
    case "person_approaching": {
      const p = needPerson();
      if (!p.ok) return p;
      return { ok: true, value: { type: "person_approaching", ts, person: p.value } };
    }
    case "gesture": {
      if (!(GESTURES as readonly unknown[]).includes(v.gesture)) return { ok: false, error: `gesture must be one of ${GESTURES.join(", ")}` };
      const p = needPerson();
      if (!p.ok) return p;
      return { ok: true, value: { type: "gesture", ts, gesture: v.gesture as GestureId, person: p.value } };
    }
    case "sound": {
      if (!(SOUND_LABELS as readonly unknown[]).includes(v.label)) return { ok: false, error: `sound label must be one of ${SOUND_LABELS.join(", ")}` };
      const c = confidence(v.confidence);
      if (!c.ok) return c;
      return { ok: true, value: { type: "sound", ts, label: v.label as SoundLabel, confidence: c.value } };
    }
    case "heard": {
      // Error messages never repeat the phrase: it is a person's words.
      if (typeof v.text !== "string") return { ok: false, error: "heard.text must be a string" };
      if (!HEARD_RE.test(v.text)) return { ok: false, error: "heard.text may contain only printable characters (no control, format or line-break characters)" };
      const text = v.text.replace(/\p{Zs}+/gu, " ").trim();
      if (text.length === 0 || text.length > MAX_HEARD_CHARS) return { ok: false, error: `heard.text must be 1-${MAX_HEARD_CHARS} characters` };
      return { ok: true, value: { type: "heard", ts, text } };
    }
    case "object_seen": {
      const l = label(v.label, "label");
      if (!l.ok) return l;
      const c = confidence(v.confidence);
      if (!c.ok) return c;
      return { ok: true, value: { type: "object_seen", ts, label: l.value, confidence: c.value } };
    }
    case "ambient": {
      if (v.kind !== "time_of_day" && v.kind !== "weather") return { ok: false, error: 'ambient kind must be "time_of_day" or "weather"' };
      const l = label(v.value, "value");
      if (!l.ok) return l;
      return { ok: true, value: { type: "ambient", ts, kind: v.kind, value: l.value } };
    }
    default:
      return { ok: false, error: `unknown event type ${JSON.stringify(v.type)}` };
  }
}

/**
 * Validates a tool's command. Strict: exactly `{ type: "ai", on: <boolean> }` or
 * `{ type: "activity", level: "low" | "moderate" | "high" }`, nothing more. Nothing in a command
 * is free text, so nothing from it can reach a prompt.
 */
export function validateCommand(v: unknown): Result<DirectorCommand> {
  if (!isObj(v)) return { ok: false, error: "command must be an object" };
  if (v.type === "activity") {
    if (Object.keys(v).some((k) => k !== "type" && k !== "level")) return { ok: false, error: 'an activity command may hold only "type" and "level"' };
    if (typeof v.level !== "string" || !(ACTIVITY_LEVELS as readonly string[]).includes(v.level)) return { ok: false, error: `command.level must be one of ${ACTIVITY_LEVELS.join(", ")}` };
    return { ok: true, value: { type: "activity", level: v.level as (typeof ACTIVITY_LEVELS)[number] } };
  }
  const extra = Object.keys(v).filter((k) => k !== "type" && k !== "on");
  if (extra.length > 0) return { ok: false, error: 'command may hold only "type" and "on"' };
  if (v.type !== "ai") return { ok: false, error: 'command.type must be "ai" or "activity"' };
  if (typeof v.on !== "boolean") return { ok: false, error: "command.on must be true or false" };
  return { ok: true, value: { type: "ai", on: v.on } };
}

/** Short, stable codes for the `error` messages the director sends (WireMessage error.code). */
export const ERROR_CODES = {
  badJson: "bad_json",
  invalidMessage: "invalid_message",
  invalidEvent: "invalid_event",
  unsupportedProtocol: "unsupported_protocol",
  notAccepted: "not_accepted",
  binaryFrame: "binary_frame",
  tooLarge: "too_large",
  tooManyFrames: "too_many_frames",
  internal: "internal_error",
  /** A `command` that does not have the exact shape. */
  invalidCommand: "invalid_command",
  /** A `command` from a connection that is not a local tool (no hello with role "tool", or a browser page). */
  notATool: "not_a_tool",
  /** `ai` asked for something this director cannot do (no key, or started in mock or live mode). */
  aiUnavailable: "ai_unavailable",
} as const;
export type ErrorCode = (typeof ERROR_CODES)[keyof typeof ERROR_CODES];

export type IncomingMessage = Extract<WireMessage, { kind: "hello" | "event" | "perception_status" | "beat_done" | "command" }>;

/**
 * Parses one incoming text frame. Clients may send `hello`, `event`, `perception_status`,
 * `beat_done` and (local tools only; the server checks who sent it) `command`; the other
 * WireMessage kinds flow from the director to clients.
 */
export function parseIncomingFrame(text: string): { ok: true; value: IncomingMessage } | { ok: false; error: string; code: ErrorCode } {
  const fail = (code: ErrorCode, error: string) => ({ ok: false as const, error, code });
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return fail(ERROR_CODES.badJson, "frame is not valid JSON");
  }
  if (!isObj(data)) return fail(ERROR_CODES.invalidMessage, "frame must be a JSON object");
  switch (data.kind) {
    case "hello": {
      if (data.protocol === 1 || data.protocol === 2 || data.protocol === 3) {
        return fail(
          ERROR_CODES.unsupportedProtocol,
          `protocol ${data.protocol} is no longer supported: this director speaks protocol ${PROTOCOL_VERSION} (one non-verbal ghost cat that walks, shared/protocol.ts). Update the page to protocol ${PROTOCOL_VERSION}.`,
        );
      }
      if (typeof data.protocol !== "number" || !SUPPORTED_PROTOCOLS.includes(data.protocol)) {
        return fail(ERROR_CODES.unsupportedProtocol, `protocol ${String(data.protocol)} not supported; director speaks protocol ${PROTOCOL_VERSION}`);
      }
      if (data.role !== "page" && data.role !== "tool" && data.role !== "director") return fail(ERROR_CODES.invalidMessage, 'hello.role must be "page", "director" or "tool"');
      return { ok: true, value: { kind: "hello", protocol: data.protocol, role: data.role } };
    }
    case "event": {
      const e = validateEvent(data.event);
      if (!e.ok) return fail(ERROR_CODES.invalidEvent, `invalid event: ${e.error}`);
      return { ok: true, value: { kind: "event", event: e.value } };
    }
    case "perception_status": {
      const s = validatePerceptionStatus(data.status);
      if (!s.ok) return fail(ERROR_CODES.invalidMessage, `invalid perception_status: ${s.error}`);
      return { ok: true, value: { kind: "perception_status", status: s.value } };
    }
    case "beat_done": {
      if (typeof data.beatId !== "string" || data.beatId.length === 0 || data.beatId.length > MAX_BEAT_ID_CHARS) {
        return fail(ERROR_CODES.invalidMessage, `beat_done.beatId must be a string of 1-${MAX_BEAT_ID_CHARS} characters`);
      }
      if (!isNum(data.ts) || data.ts <= 0) return fail(ERROR_CODES.invalidMessage, "beat_done.ts must be epoch milliseconds");
      return { ok: true, value: { kind: "beat_done", beatId: data.beatId, ts: data.ts } };
    }
    case "command": {
      const c = validateCommand(data.command);
      if (!c.ok) return fail(ERROR_CODES.invalidCommand, `invalid command: ${c.error}`);
      return { ok: true, value: { kind: "command", command: c.value } };
    }
    case "beat":
    case "stage":
    case "status":
    case "error":
      return fail(ERROR_CODES.notAccepted, `the director does not accept "${data.kind}" messages; send "hello", "event", "perception_status", "beat_done" or (local tools) "command"`);
    default:
      return fail(ERROR_CODES.invalidMessage, `unknown message kind ${JSON.stringify(data.kind)}`);
  }
}
