/**
 * Checks everything the director sends against the version 4 contract before the page uses
 * it. Unlike the director's own validators this repairs nothing: one bad field rejects the whole
 * message. Unknown extra fields are ignored and not copied, so results hold only known fields.
 */
import {
  ACTIONS,
  BEAT_SOURCES,
  ENERGY_LEVELS,
  LOOK_TARGETS,
  MAX_BEAT_STEPS,
  MAX_LABEL_CHARS,
  MAX_STEP_DELAY_MS,
  MOODS,
  PERCEPTION_EVENT_TYPES,
  STAGE_SOURCES,
  type Beat,
  type BeatStep,
  type DirectorStatus,
  type Stage,
} from "../contract";

export type Validation<T> = { ok: true; value: T } | { ok: false; reason: string };
export type BeatValidation = { ok: true; beat: Beat } | { ok: false; reason: string };

const MAX_ID_CHARS = 128;
/** Longest free text kept from a status or an error (they are shown in the panel only). */
const MAX_NOTE_CHARS = 200;
const MAX_ERROR_CHARS = 500;
/** The contract's label rule (letters, digits, spaces and basic punctuation), as the director applies it. */
const LABEL_RE = /^[\p{L}\p{N} _\-'.,]+$/u;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const isFiniteNumber = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);

function oneOf<T extends string>(list: readonly T[], v: unknown): v is T {
  return typeof v === "string" && (list as readonly string[]).includes(v);
}

const show = (v: unknown): string => String(v).slice(0, 30);

/** A beat: id, ts, optional inReplyTo, source, 1 to MAX_BEAT_STEPS steps of action, mood, lookAt and optional delayMs. */
export function validateBeat(raw: unknown): BeatValidation {
  if (!isObj(raw)) return { ok: false, reason: "beat is not an object" };
  const { id, ts, inReplyTo, source, steps } = raw;
  if (typeof id !== "string" || id.length === 0 || id.length > MAX_ID_CHARS) return { ok: false, reason: `id must be a string of 1 to ${MAX_ID_CHARS} characters` };
  if (!isFiniteNumber(ts)) return { ok: false, reason: "ts must be a finite number" };
  if (inReplyTo !== undefined && !oneOf(PERCEPTION_EVENT_TYPES, inReplyTo)) return { ok: false, reason: `inReplyTo "${show(inReplyTo)}" is not an event type` };
  if (!oneOf(BEAT_SOURCES, source)) return { ok: false, reason: `source "${show(source)}" is not allowed` };
  if (!Array.isArray(steps)) return { ok: false, reason: "steps is not an array" };
  if (steps.length < 1 || steps.length > MAX_BEAT_STEPS) return { ok: false, reason: `steps must hold 1 to ${MAX_BEAT_STEPS} entries, got ${steps.length}` };

  const clean: BeatStep[] = [];
  for (let i = 0; i < steps.length; i++) {
    const s: unknown = steps[i];
    const where = `step ${i + 1}`;
    if (!isObj(s)) return { ok: false, reason: `${where} is not an object` };
    if (!oneOf(ACTIONS, s.action)) return { ok: false, reason: `${where}: action "${show(s.action)}" is not allowed` };
    if (!oneOf(MOODS, s.mood)) return { ok: false, reason: `${where}: mood "${show(s.mood)}" is not allowed` };
    if (!oneOf(LOOK_TARGETS, s.lookAt)) return { ok: false, reason: `${where}: lookAt "${show(s.lookAt)}" is not allowed` };
    const step: BeatStep = { action: s.action, mood: s.mood, lookAt: s.lookAt };
    if (s.delayMs !== undefined) {
      if (!isFiniteNumber(s.delayMs) || s.delayMs < 0 || s.delayMs > MAX_STEP_DELAY_MS) {
        return { ok: false, reason: `${where}: delayMs must be a number from 0 to ${MAX_STEP_DELAY_MS}` };
      }
      step.delayMs = s.delayMs;
    }
    clean.push(step);
  }
  const beat: Beat = { id, ts, source, steps: clean };
  if (inReplyTo !== undefined) beat.inReplyTo = inReplyTo;
  return { ok: true, beat };
}

/** A stage: ts, energy, mood, optional reason (a contract label), source. */
export function validateStage(raw: unknown): Validation<Stage> {
  if (!isObj(raw)) return { ok: false, reason: "stage is not an object" };
  const { ts, energy, mood, reason, source } = raw;
  if (!isFiniteNumber(ts)) return { ok: false, reason: "ts must be a finite number" };
  if (!oneOf(ENERGY_LEVELS, energy)) return { ok: false, reason: `energy "${show(energy)}" is not allowed` };
  if (!oneOf(MOODS, mood)) return { ok: false, reason: `mood "${show(mood)}" is not allowed` };
  if (!oneOf(STAGE_SOURCES, source)) return { ok: false, reason: `source "${show(source)}" is not allowed` };
  const stage: Stage = { ts, energy, mood, source };
  if (reason !== undefined) {
    if (typeof reason !== "string" || reason.length === 0 || reason.length > MAX_LABEL_CHARS || !LABEL_RE.test(reason)) {
      return { ok: false, reason: `reason must be 1 to ${MAX_LABEL_CHARS} letters, digits, spaces or _-'.,` };
    }
    stage.reason = reason;
  }
  return { ok: true, value: stage };
}

const MODES = ["mock", "live"] as const;
const MODEL_STATES = ["ok", "limited", "paused", "off"] as const;

function optionalNote(v: unknown, name: string): Validation<string | undefined> {
  if (v === undefined) return { ok: true, value: undefined };
  if (typeof v !== "string" || v.length > MAX_NOTE_CHARS) return { ok: false, reason: `${name} must be a string of at most ${MAX_NOTE_CHARS} characters` };
  return { ok: true, value: v };
}

/**
 * The director's status: mode, model state, today's requests and estimated spend with their caps,
 * and (since 2026-11-27, optional) the owner's AI mode setting and whether it can be switched on.
 */
export function validateStatus(raw: unknown): Validation<DirectorStatus> {
  if (!isObj(raw)) return { ok: false, reason: "status is not an object" };
  const { mode, model, modelState, modelNote, requestsToday, requestsCap, estimatedCostTodayUsd, costCapUsd, lastSkipReason, aiMode, aiAvailable } = raw;
  if (!oneOf(MODES, mode)) return { ok: false, reason: `mode "${show(mode)}" is not allowed` };
  if (!oneOf(MODEL_STATES, modelState)) return { ok: false, reason: `modelState "${show(modelState)}" is not allowed` };
  for (const [name, v] of [["requestsToday", requestsToday], ["requestsCap", requestsCap], ["estimatedCostTodayUsd", estimatedCostTodayUsd], ["costCapUsd", costCapUsd]] as const) {
    if (!isFiniteNumber(v) || v < 0) return { ok: false, reason: `${name} must be a number of 0 or more` };
  }
  const status: DirectorStatus = {
    mode,
    modelState,
    requestsToday: requestsToday as number,
    requestsCap: requestsCap as number,
    estimatedCostTodayUsd: estimatedCostTodayUsd as number,
    costCapUsd: costCapUsd as number,
  };
  for (const [name, v] of [["model", model], ["modelNote", modelNote], ["lastSkipReason", lastSkipReason]] as const) {
    const n = optionalNote(v, name);
    if (!n.ok) return n;
    if (n.value !== undefined) status[name] = n.value;
  }
  for (const [name, v] of [["aiMode", aiMode], ["aiAvailable", aiAvailable]] as const) {
    if (v === undefined) continue;
    if (typeof v !== "boolean") return { ok: false, reason: `${name} must be true or false` };
    status[name] = v;
  }
  return { ok: true, value: status };
}

/**
 * The director's label in the panel: "AI on" / "AI off" from `aiMode` when the director sends it,
 * otherwise its mode ("mock" or "live") as before.
 */
export function directorModeLabel(status: DirectorStatus): string {
  if (status.aiMode !== undefined) return status.aiMode ? "AI on" : "AI off";
  return status.mode;
}

/** An error frame: a message and an optional code (both shown in the panel only). */
export function validateError(raw: Record<string, unknown>): Validation<{ message: string; code?: string }> {
  const { message, code } = raw;
  if (typeof message !== "string" || message.length > MAX_ERROR_CHARS) return { ok: false, reason: `error message must be a string of at most ${MAX_ERROR_CHARS} characters` };
  if (code !== undefined && (typeof code !== "string" || code.length > 64)) return { ok: false, reason: "error code must be a string of at most 64 characters" };
  const out: { message: string; code?: string } = { message };
  if (code !== undefined) out.code = code;
  return { ok: true, value: out };
}

/** The director's hello: its role and protocol number. */
export function validateHello(raw: Record<string, unknown>): Validation<{ protocol: number; role: "page" | "director" | "tool" }> {
  const { protocol, role } = raw;
  if (!isFiniteNumber(protocol) || !Number.isInteger(protocol)) return { ok: false, reason: "hello.protocol must be an integer" };
  if (role !== "page" && role !== "director" && role !== "tool") return { ok: false, reason: `hello.role "${show(role)}" is not allowed` };
  return { ok: true, value: { protocol, role } };
}
