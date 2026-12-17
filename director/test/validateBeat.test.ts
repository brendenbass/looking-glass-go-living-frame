import { describe, expect, it } from "vitest";
import { MAX_STEP_DELAY_MS } from "../src/protocol.ts";
import { checkBeat, parseModelContent, validateSteps } from "../src/validateBeat.ts";
import { GOOD_MODEL_JSON, beatOf } from "./helpers.ts";

const step = (over: Record<string, unknown> = {}) => ({ action: "paw_wave", mood: "playful", lookAt: "viewer", ...over });

describe("validateSteps / parseModelContent", () => {
  it("accepts a good beat", () => {
    const r = parseModelContent(GOOD_MODEL_JSON);
    expect(r.ok).toBe(true);
    if (r.ok) {
      expect(r.steps).toEqual([
        { action: "paw_wave", mood: "playful", lookAt: "viewer" },
        { action: "head_tilt", mood: "curious", lookAt: "viewer" },
      ]);
      expect(r.repairs).toEqual([]);
    }
  });

  it("rejects text that is not JSON, empty content and non-objects", () => {
    expect(parseModelContent("The cat waves.").ok).toBe(false);
    expect(parseModelContent("").ok).toBe(false);
    expect(parseModelContent(null).ok).toBe(false);
    expect(parseModelContent("[1,2]").ok).toBe(false);
    expect(parseModelContent('{"steps": "x"}').ok).toBe(false);
  });

  it("accepts JSON inside a code fence", () => {
    expect(parseModelContent("```json\n" + GOOD_MODEL_JSON + "\n```").ok).toBe(true);
  });

  it("rejects actions, moods and look targets outside the version 3 lists (including old ones)", () => {
    expect(validateSteps({ steps: [step({ action: "wave" })] }).ok).toBe(false);
    expect(validateSteps({ steps: [step({ action: "backflip" })] }).ok).toBe(false);
    expect(validateSteps({ steps: [step({ mood: "smug" })] }).ok).toBe(false);
    expect(validateSteps({ steps: [step({ lookAt: "partner" })] }).ok).toBe(false);
    expect(validateSteps({ steps: [step({ action: 3 })] }).ok).toBe(false);
  });

  it("rejects no steps and beats that are only idle", () => {
    expect(validateSteps({ steps: [] }).ok).toBe(false);
    expect(validateSteps({ steps: [step({ action: "idle" })] }).ok).toBe(false);
    expect(validateSteps({ steps: [step({ action: "idle" }), step({ action: "idle" })] }).ok).toBe(false);
  });

  it("repairs: case, extra fields (any text the model adds is dropped), too many steps", () => {
    const r = validateSteps({
      steps: [step({ action: " Paw_Wave ", say: "hello", character: "cat", delayMs: 5 }), step({ action: "lean_in" }), step(), step()],
      commentary: "x",
    });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.steps).toHaveLength(3);
    expect(r.steps[0]).toEqual({ action: "paw_wave", mood: "playful", lookAt: "viewer" });
    expect(JSON.stringify(r.steps)).not.toMatch(/hello|character|delayMs/);
    expect(r.repairs.join(" ")).toMatch(/normalised/);
    expect(r.repairs.join(" ")).toMatch(/first 3/);
    expect(r.repairs.join(" ")).toMatch(/dropped fields/);
  });
});

describe("checkBeat (final gate before sending)", () => {
  it("passes a valid beat and catches every kind of violation", () => {
    const good = beatOf([{ action: "acknowledge", mood: "curious", lookAt: "viewer" }, { action: "head_tilt", mood: "curious", lookAt: "viewer", delayMs: 300 }]);
    expect(checkBeat(good)).toBeNull();
    expect(checkBeat({ ...good, source: "rules" })).toBeNull();
    expect(checkBeat({ ...good, source: "mock" })).toBeNull();
    expect(checkBeat({ ...good, source: "canned" as never })).toMatch(/source/);
    const bad = (over: object) => checkBeat({ ...good, steps: [{ ...good.steps[0]!, ...over }] });
    expect(bad({ action: "wave" })).toMatch(/action/);
    expect(bad({ mood: "happy" })).toMatch(/mood/);
    expect(bad({ lookAt: "partner" })).toMatch(/lookAt/);
    expect(bad({ say: "hi" })).toMatch(/unexpected step fields say/);
    expect(bad({ character: "cat" })).toMatch(/unexpected step fields character/);
    expect(bad({ delayMs: MAX_STEP_DELAY_MS + 1 })).toMatch(/delayMs/);
    expect(bad({ delayMs: -1 })).toMatch(/delayMs/);
    expect(bad({ delayMs: MAX_STEP_DELAY_MS })).toBeNull();
    expect(checkBeat({ ...good, steps: [] })).toMatch(/no steps/);
    expect(checkBeat({ ...good, steps: [...good.steps, ...good.steps] })).toMatch(/too many/);
    expect(checkBeat({ ...good, steps: [{ action: "idle", mood: "calm", lookAt: "away" }] })).toMatch(/empty/);
  });
});
