import { ACTIONS, LOOK_TARGETS, MAX_BEAT_STEPS, MOODS } from "./protocol.ts";

/**
 * JSON schema for what the model returns: the steps of a beat, body language only. There are
 * no text fields at all. The director adds id, ts, inReplyTo, source and delayMs itself.
 *
 * Kept inside Cerebras's documented strict-mode subset: every object has
 * additionalProperties:false, every array has items, the root is an object, and no
 * minItems/maxItems (documented as unsupported). The step count is enforced in validateBeat.ts.
 */
export function buildBeatJsonSchema() {
  return {
    type: "object",
    properties: {
      steps: {
        type: "array",
        description: `1 to ${MAX_BEAT_STEPS} steps, played in order.`,
        items: {
          type: "object",
          properties: {
            action: { type: "string", enum: [...ACTIONS] },
            mood: { type: "string", enum: [...MOODS] },
            lookAt: { type: "string", enum: [...LOOK_TARGETS] },
          },
          required: ["action", "mood", "lookAt"],
          additionalProperties: false,
        },
      },
    },
    required: ["steps"],
    additionalProperties: false,
  } as const;
}

export function buildResponseFormat() {
  return {
    type: "json_schema",
    json_schema: {
      name: "beat",
      strict: true,
      schema: buildBeatJsonSchema(),
    },
  } as const;
}

/**
 * Cerebras counts property names, definition names and enum/const string values toward a
 * 5,000-character strict-schema limit (descriptions excluded). Used by tests.
 */
export function schemaTextSize(schema: unknown): number {
  let total = 0;
  const walk = (node: unknown): void => {
    if (Array.isArray(node)) {
      node.forEach(walk);
      return;
    }
    if (node === null || typeof node !== "object") return;
    const obj = node as Record<string, unknown>;
    if (obj.properties && typeof obj.properties === "object") {
      for (const key of Object.keys(obj.properties)) total += key.length;
    }
    if (Array.isArray(obj.enum)) for (const v of obj.enum) if (typeof v === "string") total += v.length;
    if (typeof obj.const === "string") total += obj.const.length;
    for (const v of Object.values(obj)) walk(v);
  };
  walk(schema);
  return total;
}
