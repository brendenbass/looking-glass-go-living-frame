import { ACTIONS, LOOK_TARGETS, MAX_BEAT_STEPS, MAX_STEP_DELAY_MS, MOODS } from "./protocol.ts";
import type { ActionId, Beat, BeatStep, LookTarget, MoodId } from "./protocol.ts";
import { isExit } from "./roam.ts";

export type StepsResult =
  | { ok: true; steps: BeatStep[]; repairs: string[] }
  | { ok: false; reason: string };

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const STEP_KEYS = ["action", "mood", "lookAt", "delayMs"];

function pickEnum<T extends string>(raw: unknown, allowed: readonly T[], field: string, repairs: string[]): T | { error: string } {
  if (typeof raw !== "string") return { error: `${field} must be a string` };
  if ((allowed as readonly string[]).includes(raw)) return raw as T;
  const normalised = raw.trim().toLowerCase();
  if ((allowed as readonly string[]).includes(normalised)) {
    repairs.push(`${field} "${raw}" normalised to "${normalised}"`);
    return normalised as T;
  }
  return { error: `${field} "${raw.slice(0, 30)}" is not allowed` };
}

/**
 * Checks model output against the contract. Repairs only what is safe: whitespace and case in
 * enum values, extra fields (dropped, including any text the model might add), more than
 * MAX_BEAT_STEPS steps (the first ones are kept) and steps after the cat has gone (`leave_*` or
 * `away`: they would only bring it straight back in; dropped). Anything else is a rejection.
 */
export function validateSteps(raw: unknown): StepsResult {
  const repairs: string[] = [];
  if (!isObj(raw)) return { ok: false, reason: "output is not a JSON object" };
  const extraTop = Object.keys(raw).filter((k) => k !== "steps");
  if (extraTop.length > 0) repairs.push(`dropped fields: ${extraTop.join(", ")}`);
  if (!Array.isArray(raw.steps)) return { ok: false, reason: "steps is not an array" };
  if (raw.steps.length === 0) return { ok: false, reason: "no steps" };
  let input = raw.steps;
  if (input.length > MAX_BEAT_STEPS) {
    repairs.push(`kept the first ${MAX_BEAT_STEPS} of ${input.length} steps`);
    input = input.slice(0, MAX_BEAT_STEPS);
  }

  const steps: BeatStep[] = [];
  for (const [i, st] of input.entries()) {
    if (!isObj(st)) return { ok: false, reason: `step ${i + 1} is not an object` };
    // Timing is the director's job; the model's steps carry only body language.
    const extra = Object.keys(st).filter((k) => !["action", "mood", "lookAt"].includes(k));
    if (extra.length > 0) repairs.push(`step ${i + 1}: dropped fields ${extra.join(", ")}`);
    const action = pickEnum<ActionId>(st.action, ACTIONS, "action", repairs);
    const mood = pickEnum<MoodId>(st.mood, MOODS, "mood", repairs);
    const lookAt = pickEnum<LookTarget>(st.lookAt, LOOK_TARGETS, "lookAt", repairs);
    for (const v of [action, mood, lookAt]) {
      if (typeof v === "object") return { ok: false, reason: `step ${i + 1}: ${v.error}` };
    }
    steps.push({ action: action as ActionId, mood: mood as MoodId, lookAt: lookAt as LookTarget });
  }

  const exit = steps.findIndex((st) => isExit(st.action));
  if (exit >= 0 && exit < steps.length - 1) {
    repairs.push(`dropped ${steps.length - 1 - exit} step(s) after ${steps[exit]!.action}`);
    steps.length = exit + 1;
  }
  if (!steps.some((st) => st.action !== "idle")) return { ok: false, reason: "empty beat (only idle steps)" };
  return { ok: true, steps, repairs };
}

/** Parses the model's message content (a JSON string) and validates it. */
export function parseModelContent(content: unknown): StepsResult {
  if (typeof content !== "string" || content.trim() === "") return { ok: false, reason: "empty content" };
  let text = content.trim();
  const fenced = /^```(?:json)?\s*([\s\S]*?)\s*```$/i.exec(text);
  if (fenced?.[1] !== undefined) text = fenced[1];
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    return { ok: false, reason: "content is not valid JSON" };
  }
  return validateSteps(data);
}

/**
 * Final check on any outgoing beat, whatever its source. Returns null when the beat is valid,
 * otherwise the first problem found. Nothing is sent to the page without passing this.
 * Steps may carry only action, mood, lookAt and delayMs (measured from the end of the previous
 * step, at most MAX_STEP_DELAY_MS).
 */
export function checkBeat(beat: Beat): string | null {
  if (typeof beat.id !== "string" || beat.id.length === 0) return "missing id";
  if (!Number.isFinite(beat.ts)) return "missing ts";
  if (!["model", "rules", "mock"].includes(beat.source)) return "bad source";
  if (!Array.isArray(beat.steps) || beat.steps.length === 0) return "no steps";
  if (beat.steps.length > MAX_BEAT_STEPS) return "too many steps";
  for (const st of beat.steps) {
    if (!isObj(st)) return "step is not an object";
    const extra = Object.keys(st).filter((k) => !STEP_KEYS.includes(k));
    if (extra.length > 0) return `unexpected step fields ${extra.join(", ")}`;
    if (!(ACTIONS as readonly string[]).includes(st.action)) return `bad action ${String(st.action)}`;
    if (!(MOODS as readonly string[]).includes(st.mood)) return `bad mood ${String(st.mood)}`;
    if (!(LOOK_TARGETS as readonly string[]).includes(st.lookAt)) return `bad lookAt ${String(st.lookAt)}`;
    if (st.delayMs !== undefined && (!Number.isFinite(st.delayMs) || st.delayMs < 0 || st.delayMs > MAX_STEP_DELAY_MS)) return "bad delayMs";
  }
  const exit = beat.steps.findIndex((st) => isExit(st.action));
  if (exit >= 0 && exit < beat.steps.length - 1) return `step after ${beat.steps[exit]!.action} (the cat is gone)`;
  if (!beat.steps.some((st) => st.action !== "idle")) return "empty beat";
  return null;
}
