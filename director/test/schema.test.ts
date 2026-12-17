import { describe, expect, it } from "vitest";
import { ACTIONS, LOOK_TARGETS, MOODS } from "../src/protocol.ts";
import { buildBeatJsonSchema, buildResponseFormat, schemaTextSize } from "../src/schema.ts";

/** Keywords Cerebras documents as unsupported (or model-dependent) in strict mode. */
const FORBIDDEN = ["pattern", "format", "minItems", "maxItems", "minLength", "maxLength", "oneOf", "allOf", "not", "nullable", "$ref", "if", "then", "else", "patternProperties", "unevaluatedProperties", "dependentRequired", "dependentSchemas"];

function walk(node: unknown, visit: (obj: Record<string, unknown>, path: string) => void, path = "$"): void {
  if (Array.isArray(node)) return node.forEach((n, i) => walk(n, visit, `${path}[${i}]`));
  if (node === null || typeof node !== "object") return;
  const obj = node as Record<string, unknown>;
  visit(obj, path);
  for (const [k, v] of Object.entries(obj)) walk(v, visit, `${path}.${k}`);
}

describe("beat JSON schema (protocol 4)", () => {
  const schema = buildBeatJsonSchema();

  it("takes its enums straight from the version 4 contract lists (22 actions)", () => {
    const step = schema.properties.steps.items.properties;
    expect(Object.keys(step)).toEqual(["action", "mood", "lookAt"]);
    expect(step.action.enum).toEqual([...ACTIONS]);
    expect(step.mood.enum).toEqual([...MOODS]);
    expect(step.lookAt.enum).toEqual([...LOOK_TARGETS]);
  });

  it("has no free-text fields at all: every string is an enum", () => {
    walk(schema, (obj, path) => {
      if (obj.type === "string") expect(obj.enum, `${path} is a free string`).toBeInstanceOf(Array);
    });
    expect(JSON.stringify(schema)).not.toMatch(/"say"|"character"|"text"/);
  });

  it("stays inside the documented strict-mode subset", () => {
    expect(schema.type).toBe("object");
    walk(schema, (obj, path) => {
      for (const key of FORBIDDEN) {
        if (!path.endsWith(".properties")) expect(obj, `${path} uses ${key}`).not.toHaveProperty(key);
      }
      if (obj.type === "object") {
        expect(obj.additionalProperties, `${path} additionalProperties`).toBe(false);
        expect(obj.properties, `${path} properties`).toBeTypeOf("object");
        for (const r of (obj.required as string[]) ?? []) expect(Object.keys(obj.properties as object)).toContain(r);
      }
      if (obj.type === "array") expect(obj.items, `${path} items`).toBeTypeOf("object");
    });
  });

  it("is well under the 5,000-character schema text limit and the 500 enum-value limit", () => {
    expect(schemaTextSize(schema)).toBeLessThan(5000);
    let enumValues = 0;
    walk(schema, (obj) => {
      if (Array.isArray(obj.enum)) enumValues += obj.enum.length;
    });
    expect(enumValues).toBeLessThan(500);
  });

  it("is wrapped as a strict json_schema response_format", () => {
    const rf = buildResponseFormat();
    expect(rf.type).toBe("json_schema");
    expect(rf.json_schema.strict).toBe(true);
    expect(rf.json_schema.name).toBe("beat");
    expect(rf.json_schema.schema).toEqual(schema);
  });
});
