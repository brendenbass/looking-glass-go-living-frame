import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { MODEL_ID } from "../src/config.ts";
import { MAX_SHEET_CHARS, buildMessages, buildRequestBody, describeEvent, estimateTokens, worstCaseInputTokens } from "../src/prompt.ts";
import { MAX_HEARD_CHARS } from "../src/protocol.ts";
import type { Beat } from "../src/protocol.ts";
import { EVENT_TYPES, sampleEvent } from "../tools/sampleEvents.ts";
import { heard, stageOf, testConfig } from "./helpers.ts";

const sheet = fs.readFileSync(testConfig("/tmp/unused").characterSheetPath, "utf8");
const recent: Beat[] = Array.from({ length: 4 }, (_, i) => ({
  id: `b${i}`,
  ts: i,
  inReplyTo: "person_lingering",
  source: "model",
  steps: [
    { action: "look_around", mood: "curious", lookAt: "away" },
    { action: "acknowledge", mood: "curious", lookAt: "viewer" },
    { action: "head_tilt", mood: "playful", lookAt: "viewer" },
  ],
}));

describe("prompt (protocol 4: one non-verbal ghost cat that walks)", () => {
  it("contains the character sheet, the stage, the time, the event and recent beats", () => {
    const now = new Date(2026, 10, 26, 18, 5);
    const [system, user] = buildMessages({ event: sampleEvent("gesture", now.getTime()), now, stage: stageOf("lively", 0, "playful"), recentBeats: recent.slice(0, 1), characterSheet: sheet });
    expect(system!.role).toBe("system");
    expect(system!.content).toContain("ghost cat");
    expect(system!.content).toContain("never speaks");
    expect(system!.content).toContain("paw_wave");
    expect(system!.content).toContain("Temperament");
    expect(user!.content).toMatch(/Time: Thursday 18:05 \(evening\)/);
    expect(user!.content).toMatch(/Stage: lively, playful \(test\)/);
    expect(user!.content).toMatch(/Event: someone made a .* gesture/);
    expect(user!.content).toContain("- person_lingering: look_around/curious > acknowledge/curious > head_tilt/playful");
  });

  it("asks a sleeping cat to wake first", () => {
    const [, user] = buildMessages({ event: sampleEvent("gesture", 1), now: new Date(), stage: stageOf("asleep"), wakeFirst: true, recentBeats: [], characterSheet: sheet });
    expect(user!.content).toMatch(/start with wake/);
  });

  it("includes a heard phrase only when explicitly allowed", () => {
    const e = heard(1, "hello little ghost");
    expect(describeEvent(e)).toBe("someone spoke nearby");
    expect(describeEvent(e, { includeHeardText: true })).toBe('someone said: "hello little ghost"');
    const [, off] = buildMessages({ event: e, now: new Date(), stage: stageOf("awake"), recentBeats: [], characterSheet: sheet });
    expect(off!.content).not.toContain("little ghost");
    const [, on] = buildMessages({ event: e, now: new Date(), stage: stageOf("awake"), recentBeats: [], characterSheet: sheet, includeHeardText: true });
    expect(on!.content).toContain('"hello little ghost"');
  });

  it("never puts tracking ids into the prompt, nor height or coasting", () => {
    for (const type of EVENT_TYPES) {
      const e = sampleEvent(type, 1, () => 0.5);
      const text = describeEvent(e);
      const id = "person" in e ? e.person.id : e.type === "person_left" ? e.personId : undefined;
      if (id !== undefined) expect(text).not.toContain(String(id));
    }
    const text = describeEvent({ type: "person_approaching", ts: 1, person: { id: 1, angleDeg: 0, facing: true, elevationDeg: -30, coasting: true } });
    expect(text).not.toMatch(/child|height|elevation|coast|-30/i);
    expect(describeEvent({ type: "person_left", ts: 1, count: 1, personId: 2, visitSeconds: 1500 })).toBe("someone left after a long visit (about 25 min) (1 person still in view)");
  });

  it("stays small even with the longest recent beats, an oversized sheet and the longest heard phrase", () => {
    const huge = sheet + "\n" + "filler ".repeat(2000);
    const messages = buildMessages({
      event: heard(1, "w".repeat(MAX_HEARD_CHARS)),
      now: new Date(),
      stage: stageOf("asleep"),
      wakeFirst: true,
      recentBeats: recent,
      characterSheet: huge,
      includeHeardText: true,
    });
    expect(messages[0]!.content.length).toBeLessThan(MAX_SHEET_CHARS + 1200);
    const body = buildRequestBody(messages, { maxOutputTokens: 200, reasoningFormat: "hidden" });
    expect(worstCaseInputTokens(body)).toBeLessThan(1600);
  });

  it("typical prompt is a few hundred tokens", () => {
    const now = new Date();
    const messages = buildMessages({ event: sampleEvent("gesture", now.getTime()), now, stage: stageOf("awake"), recentBeats: [], characterSheet: sheet });
    const tokens = messages.reduce((n, m) => n + estimateTokens(m.content), 0);
    expect(tokens).toBeGreaterThan(100);
    expect(tokens).toBeLessThan(500);
  });

  it("builds the documented request body", () => {
    const body = buildRequestBody([{ role: "user", content: "x" }], { maxOutputTokens: 200, reasoningFormat: "hidden" });
    expect(Object.keys(body).sort()).toEqual(["max_completion_tokens", "messages", "model", "reasoning_effort", "reasoning_format", "response_format", "stream"].sort());
    expect(body.model).toBe(MODEL_ID);
    expect(body.stream).toBe(false);
    expect(body.reasoning_effort).toBe("low");
    expect(body.reasoning_format).toBe("hidden");
    expect(body.max_completion_tokens).toBe(200);
    expect(body).not.toHaveProperty("max_tokens");
  });
});
