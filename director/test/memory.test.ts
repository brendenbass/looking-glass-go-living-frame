import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { MemoryLog, eventForLog } from "../src/memory.ts";
import type { Beat } from "../src/protocol.ts";
import { cleanupTmp, clock, doorbell, heard, makeTmpDir, stageOf } from "./helpers.ts";

let dir: string;
beforeEach(() => {
  dir = makeTmpDir();
});
afterEach(() => cleanupTmp(dir));

const beat = (ts: number, action: "acknowledge" | "head_tilt" = "acknowledge"): Beat => ({ id: `b${ts}`, ts, source: "mock", steps: [{ action, mood: "curious", lookAt: "viewer" }] });

describe("memory log", () => {
  it("appends JSON lines of stage changes, events and beats", () => {
    const c = clock();
    const m = new MemoryLog({ dir, retentionDays: 14, now: c.now });
    m.init();
    m.append({ ts: c.now(), kind: "stage", stage: stageOf("awake") });
    m.append({ ts: c.now(), kind: "event", event: doorbell(c.now()), decision: "beat" });
    m.append({ ts: c.now(), kind: "beat", beat: beat(c.now()) });
    const lines = fs.readFileSync(m.filePath, "utf8").trim().split("\n");
    expect(lines.map((l) => JSON.parse(l).kind)).toEqual(["stage", "event", "beat"]);
    expect(m.recentBeats(4).map((b) => b.steps[0]!.action)).toEqual(["acknowledge"]);
  });

  it("a heard phrase is stored only as its length", () => {
    const c = clock();
    const m = new MemoryLog({ dir, retentionDays: 14, now: c.now });
    m.init();
    m.append({ ts: c.now(), kind: "event", event: heard(c.now(), "my private words"), decision: "beat" });
    const text = fs.readFileSync(m.filePath, "utf8");
    expect(text).not.toContain("private");
    expect(JSON.parse(text.trim()).event).toEqual({ type: "heard", ts: c.now(), chars: 16 });
    expect(eventForLog(doorbell(5))).toEqual(doorbell(5));
  });

  it("drops entries older than the retention window and reloads recent beats on start", () => {
    const c = clock();
    const m = new MemoryLog({ dir, retentionDays: 2, now: c.now });
    m.init();
    m.append({ ts: c.now(), kind: "beat", beat: beat(c.now(), "head_tilt") });
    c.advance(3 * 86_400_000);
    m.append({ ts: c.now(), kind: "beat", beat: beat(c.now(), "acknowledge") });
    const restarted = new MemoryLog({ dir, retentionDays: 2, now: c.now });
    restarted.init();
    const lines = fs.readFileSync(m.filePath, "utf8").trim().split("\n");
    expect(lines).toHaveLength(1);
    expect(restarted.recentBeats(4).map((b) => b.steps[0]!.action)).toEqual(["acknowledge"]);
  });

  it("does not feed beats from older protocol versions back into the prompt", () => {
    const c = clock();
    const old = { ts: c.now(), kind: "beat", beat: { id: "old", ts: c.now(), source: "canned", steps: [{ character: "kid", action: "wave", mood: "happy", lookAt: "viewer", say: "Hi!" }] } };
    fs.writeFileSync(`${dir}/memory.jsonl`, JSON.stringify(old) + "\n" + JSON.stringify({ ts: c.now(), kind: "beat", beat: beat(c.now()) }) + "\n");
    const m = new MemoryLog({ dir, retentionDays: 2, now: c.now });
    m.init();
    expect(m.recentBeats(4).map((b) => b.id)).toEqual([`b${c.now()}`]);
  });

  it("skips corrupt lines when pruning", () => {
    const c = clock();
    const m = new MemoryLog({ dir, retentionDays: 2, now: c.now });
    m.init();
    m.append({ ts: c.now(), kind: "beat", beat: beat(c.now()) });
    fs.appendFileSync(m.filePath, "{broken\n");
    expect(m.prune()).toHaveLength(1);
  });
});
