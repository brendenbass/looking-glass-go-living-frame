/**
 * npm run preview -- [event type] [sound label]
 *
 * Prints the exact JSON body the director would send to Cerebras for one sample event (with
 * the current stage), the headers (key shown as a placeholder) and a prompt-size estimate.
 * No network. A `heard` phrase appears only if SEND_HEARD_TEXT_TO_MODEL allows it, exactly as
 * in the director.
 */
import path from "node:path";
import { CEREBRAS_ENDPOINT, DIRECTOR_ROOT, loadConfig, requestCostUsd } from "../src/config.ts";
import { loadEnv } from "../src/env.ts";
import { readCharacterSheet } from "../src/app.ts";
import { buildMessages, buildRequestBody, estimateTokens, worstCaseInputTokens } from "../src/prompt.ts";
import { schemaTextSize } from "../src/schema.ts";
import { StageClock } from "../src/stage.ts";
import { EVENT_TYPES, isEventType, isSoundLabel, sampleEvent } from "./sampleEvents.ts";

const type = process.argv[2] ?? "gesture";
const label = process.argv[3];
if (!isEventType(type)) {
  console.error(`event types: ${EVENT_TYPES.join(", ")}`);
  process.exit(2);
}
const { env } = loadEnv(path.join(DIRECTOR_ROOT, ".env.local"));
const config = loadConfig(env, { modeOverride: "live" });
const now = Date.now();
const stage = new StageClock(config.stageRules, () => now).current();
const event = sampleEvent(type, now, Math.random, type === "sound" && label && isSoundLabel(label) ? label : undefined);
const messages = buildMessages({
  event,
  now: new Date(now),
  stage,
  recentBeats: [],
  characterSheet: readCharacterSheet(config.characterSheetPath),
  includeHeardText: event.type === "heard" && config.sendHeardTextToModel,
});
const body = buildRequestBody(messages, { maxOutputTokens: config.limits.maxOutputTokens, reasoningFormat: config.reasoningFormat });

const eligible = config.modelEvents.has(type) && (type !== "heard" || config.sendHeardTextToModel);
console.log(`Event type "${type}" ${eligible ? "may use the model (MODEL_EVENTS)" : "is handled by the rules only; this request would not be sent"}.\n`);
console.log(`POST ${CEREBRAS_ENDPOINT}`);
console.log("Authorization: Bearer <CEREBRAS_API_KEY>");
console.log("Content-Type: application/json\n");
console.log(JSON.stringify(body, null, 2));
const sys = messages[0]!.content;
const user = messages[1]!.content;
const schemaChars = JSON.stringify(body.response_format).length;
console.log("\nPrompt size (rough, ~4 characters per token):");
console.log(`  system message  ${sys.length} chars ~ ${estimateTokens(sys)} tokens`);
console.log(`  user message    ${user.length} chars ~ ${estimateTokens(user)} tokens`);
console.log(`  response schema ${schemaChars} chars ~ ${estimateTokens(JSON.stringify(body.response_format))} tokens (if the provider renders it into the prompt)`);
console.log(`  schema text counted by Cerebras's 5,000-character strict limit: ${schemaTextSize(body.response_format.json_schema.schema)} chars`);
const worstIn = worstCaseInputTokens(body);
console.log(`  budget reservation per request: ${worstIn} input + ${body.max_completion_tokens} output tokens = $${requestCostUsd(config.limits, worstIn, body.max_completion_tokens).toFixed(6)}`);
