import { describe, expect, it } from "vitest";
import { ACTION_MS, beatDoneTimeoutMs, expectedPlaybackMs } from "../src/playback.ts";
import { ACTIONS } from "../src/protocol.ts";
import type { Beat, BeatStep } from "../src/protocol.ts";

const beat = (steps: BeatStep[]): Beat => ({ id: "b", ts: 1, source: "rules", steps });

describe("beat_done timeout", () => {
  it("has a duration for every action in the contract", () => {
    for (const a of ACTIONS) expect(ACTION_MS[a], a).toBeGreaterThan(0);
  });

  it("adds delays (from the end of the previous step) and per-action durations", () => {
    const one = beat([{ action: "acknowledge", mood: "curious", lookAt: "viewer" }]);
    const two = beat([{ action: "startle", mood: "wary", lookAt: "away" }, { action: "peek", mood: "wary", lookAt: "viewer", delayMs: 900 }]);
    expect(expectedPlaybackMs(one)).toBe(ACTION_MS.acknowledge);
    expect(expectedPlaybackMs(two)).toBe(ACTION_MS.startle + 900 + ACTION_MS.peek);
  });

  it("is twice the expected playback plus slack, capped at a minute", () => {
    const b = beat([{ action: "paw_wave", mood: "playful", lookAt: "viewer" }, { action: "head_tilt", mood: "curious", lookAt: "viewer", delayMs: 250 }]);
    expect(beatDoneTimeoutMs(b)).toBe(2 * expectedPlaybackMs(b) + 5000);
    const slow = beat([1, 2, 3].map(() => ({ action: "curl_sleep" as const, mood: "sleepy" as const, lookAt: "away" as const, delayMs: 30_000 })));
    expect(beatDoneTimeoutMs(slow)).toBe(60_000);
  });
});
