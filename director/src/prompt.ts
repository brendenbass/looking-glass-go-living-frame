import { MODEL_ID, REASONING_EFFORT } from "./config.ts";
import { LOOK_TARGETS, MAX_BEAT_STEPS, MOODS } from "./protocol.ts";
import type { Beat, PerceptionEvent, PersonObservation, Stage } from "./protocol.ts";
import type { Place, Side } from "./roam.ts";
import { buildResponseFormat } from "./schema.ts";

/** The character sheet file is editable; anything past this is cut so the prompt stays small. */
export const MAX_SHEET_CHARS = 1200;

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface ChatRequestBody {
  model: string;
  messages: ChatMessage[];
  stream: false;
  max_completion_tokens: number;
  reasoning_effort: string;
  reasoning_format: "hidden" | "parsed";
  response_format: ReturnType<typeof buildResponseFormat>;
}

const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function describeTime(date: Date): string {
  const h = date.getHours();
  const part = h >= 5 && h < 12 ? "morning" : h >= 12 && h < 17 ? "afternoon" : h >= 17 && h < 21 ? "evening" : "night";
  const hh = String(h).padStart(2, "0");
  const mm = String(date.getMinutes()).padStart(2, "0");
  return `${DAYS[date.getDay()]} ${hh}:${mm} (${part})`;
}

function describePerson(p: PersonObservation): string {
  const parts: string[] = [];
  if (p.distanceM !== undefined) parts.push(`about ${p.distanceM.toFixed(1)} m away`);
  parts.push(Math.abs(p.angleDeg) < 10 ? "straight in front" : "off to one side");
  parts.push(p.facing ? "looking at the cat" : "not looking at the cat");
  if (p.approachSpeedMps !== undefined) {
    if (p.approachSpeedMps > 0.2) parts.push("coming closer");
    else if (p.approachSpeedMps < -0.2) parts.push("moving away");
  }
  return parts.join(", ");
}

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`;

/**
 * A very short or long visit is worth a different response; anything in between says nothing.
 * (`elevationDeg` and `coasting` are accepted but deliberately not described: height depends on
 * where the frame is mounted and says nothing reliable about who is there.)
 */
function describeVisit(seconds: number | undefined): string {
  if (seconds === undefined) return "";
  if (seconds < 20) return " after a quick look";
  if (seconds >= 300) return ` after a long visit (about ${Math.round(seconds / 60)} min)`;
  return "";
}

/**
 * One line of plain text per event; no ids, no names. A `heard` phrase is included only when
 * `includeHeardText` is true (the SEND_HEARD_TEXT_TO_MODEL setting).
 */
export function describeEvent(e: PerceptionEvent | undefined, opts: { includeHeardText?: boolean } = {}): string {
  if (!e) return "nothing has happened for a while";
  switch (e.type) {
    case "person_entered":
      return `someone came into view (${plural(e.count, "person", "people")} now); ${describePerson(e.person)}`;
    case "person_left":
      return `someone left${describeVisit(e.visitSeconds)} (${plural(e.count, "person", "people")} still in view)`;
    case "person_lingering":
      return `someone has stayed for ${Math.round(e.seconds)} s; ${describePerson(e.person)}`;
    case "person_approaching":
      return `someone is coming closer, maybe leaning in; ${describePerson(e.person)}`;
    case "gesture":
      return `someone made a ${e.gesture === "point" ? "pointing-up" : e.gesture.replace(/_/g, " ")} gesture; ${describePerson(e.person)}`;
    case "sound":
      return `heard a sound: ${e.label.replace(/_/g, " ")}`;
    case "heard":
      return opts.includeHeardText ? `someone said: "${e.text}"` : "someone spoke nearby";
    case "object_seen":
      return `noticed an object: ${e.label}`;
    case "ambient":
      return e.kind === "weather" ? `weather is now: ${e.value}` : `time of day is now: ${e.value}`;
  }
}

function describeRecent(beats: readonly Beat[]): string {
  if (beats.length === 0) return "none";
  return beats.map((b) => `- ${b.inReplyTo ?? "unprompted"}: ${b.steps.map((st) => `${st.action}/${st.mood}`).join(" > ")}`).join("\n");
}

/** Where the cat is, in a few words for the model (left and right are the viewer's). */
export function describePlace(place: Place, side: Side | null = null): string {
  switch (place) {
    case "home":
      return "sitting at home (front, by the glass)";
    case "back":
      return "sitting at the back";
    case "left":
      return "sitting near the left wall";
    case "right":
      return "sitting near the right wall";
    case "stage":
      return "sitting near a side wall";
    case "away":
      return `away, gone through the ${side ?? "side"} wall; come back first with peek or enter_left/enter_right`;
  }
}

export function describeStage(stage: Stage, wakeFirst: boolean): string {
  const base = `${stage.energy}, ${stage.mood}${stage.reason ? ` (${stage.reason})` : ""}`;
  return wakeFirst ? `${base}; the cat is asleep, so start with wake` : base;
}

export function buildSystemPrompt(characterSheet: string): string {
  const sheet = characterSheet.trim().slice(0, MAX_SHEET_CHARS);
  return [
    "You choose body language for a small glowing ghost cat in a dark bookshelf recess. It never speaks and shows no text; it only moves.",
    sheet,
    "Rules:",
    `- Reply only with JSON {"steps":[...]}: 1 to ${MAX_BEAT_STEPS} steps played in order, each with action, mood, lookAt.`,
    "- Mostly still, then one small clear reaction. Mirror the person: a wave gets paw_wave, leaning in gets lean_in. If unsure, acknowledge.",
    "- Let the stage colour it: asleep or drowsy means slow and sleepy; lively means more playful. Do not repeat the recent beats exactly.",
    "- actions: idle (still), look_around, acknowledge (I noticed you), paw_wave, lean_in, head_tilt, startle, stretch, curl_sleep, wake, hide (shy duck), peek (cautious return, also back in from away), float (rare playful ghost hover).",
    "- It walks (5-8 s each): go_home (front middle, where it usually sits), go_back, go_left, go_right. As a ghost it hops through the side walls: leave_left/leave_right (gone), enter_left/enter_right (comes in, walks home). Walk only with a reason, at most one walk per beat; nothing after leave_*.",
    `- mood: ${MOODS.join(", ")}. lookAt: ${LOOK_TARGETS.join(", ")}.`,
  ].join("\n");
}

export function buildUserPrompt(input: {
  event: PerceptionEvent | undefined;
  now: Date;
  stage: Stage;
  wakeFirst: boolean;
  place: Place;
  side: Side | null;
  recentBeats: readonly Beat[];
  includeHeardText: boolean;
}): string {
  return [
    `Time: ${describeTime(input.now)}.`,
    `Stage: ${describeStage(input.stage, input.wakeFirst)}.`,
    `The cat is ${describePlace(input.place, input.side)}.`,
    `Event: ${describeEvent(input.event, { includeHeardText: input.includeHeardText })}.`,
    `Recent beats (oldest first):\n${describeRecent(input.recentBeats)}`,
  ].join("\n");
}

export function buildMessages(input: {
  event: PerceptionEvent | undefined;
  now: Date;
  stage: Stage;
  wakeFirst?: boolean;
  /** Where the cat is (default: home). */
  place?: Place;
  side?: Side | null;
  recentBeats: readonly Beat[];
  characterSheet: string;
  includeHeardText?: boolean;
}): ChatMessage[] {
  return [
    { role: "system", content: buildSystemPrompt(input.characterSheet) },
    {
      role: "user",
      content: buildUserPrompt({
        event: input.event,
        now: input.now,
        stage: input.stage,
        wakeFirst: input.wakeFirst ?? false,
        place: input.place ?? "home",
        side: input.side ?? null,
        recentBeats: input.recentBeats,
        includeHeardText: input.includeHeardText ?? false,
      }),
    },
  ];
}

export function buildRequestBody(
  messages: ChatMessage[],
  opts: { maxOutputTokens: number; reasoningFormat: "hidden" | "parsed" },
): ChatRequestBody {
  return {
    model: MODEL_ID,
    messages,
    stream: false,
    max_completion_tokens: opts.maxOutputTokens,
    reasoning_effort: REASONING_EFFORT,
    reasoning_format: opts.reasoningFormat,
    response_format: buildResponseFormat(),
  };
}

/** Rough English estimate (about 4 characters per token) for reporting prompt size. */
export function estimateTokens(text: string): number {
  return Math.ceil(text.length / 4);
}

/**
 * Deliberately pessimistic input-token count used to reserve budget before a call: about 3
 * characters per token over the messages and the schema (the provider may render the schema
 * into the prompt), plus a fixed allowance for the chat template.
 */
export function worstCaseInputTokens(body: ChatRequestBody): number {
  const chars = body.messages.reduce((n, m) => n + m.content.length, 0) + JSON.stringify(body.response_format).length;
  return Math.ceil(chars / 3) + 64;
}
