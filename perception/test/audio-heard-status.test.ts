import { describe, expect, it } from "vitest";
import { MAX_HEARD_CHARS } from "../src/protocol";
import { DEFAULT_AUDIO_CORE_CONFIG } from "../src/core/audio/config";
import { HeardGate, trimHeard } from "../src/core/audio/heard";
import { SampleRing } from "../src/core/audio/ring";
import { combineStatus } from "../src/core/status";
import { runAudio, soundEvents, talking } from "./audio-harness";

const ROOM = -62;

describe("heard gate (optional on-device transcript)", () => {
  const cfg = DEFAULT_AUDIO_CORE_CONFIG.heard;
  /** One utterance from `start` to `end` after silence since `prevEnd`, with speech scores and finals. */
  const utter = (o: { start: number; end: number; prevEnd?: number; score?: number; finals?: Array<[number, string, number?]> }) => {
    const g = new HeardGate(cfg);
    if (o.prevEnd !== undefined) {
      g.setSpeaking(o.prevEnd - 1000, true);
      g.setSpeaking(o.prevEnd, false);
      g.poll(o.prevEnd + 5000, false);
    }
    g.setSpeaking(o.start, true);
    for (let t = o.start; t <= o.end; t += 500) g.addSpeechScore(t, o.score ?? 0.9);
    for (const [t, text, conf] of o.finals ?? []) if (t <= o.end) g.addFinal(t, text, conf ?? 1);
    g.setSpeaking(o.end, false);
    for (const [t, text, conf] of o.finals ?? []) if (t > o.end) g.addFinal(t, text, conf ?? 1);
    return { g, text: g.poll(o.end + cfg.settleMs, true) };
  };

  it("passes a short phrase after a pause", () => {
    expect(utter({ start: 10000, end: 11500, finals: [[11800, "hello kitty"]] }).text).toBe("hello kitty");
  });

  it("merges late final results of the same utterance into one event", () => {
    expect(utter({ start: 10000, end: 13000, finals: [[12000, "come here"], [13500, "little cat"]] }).text).toBe("come here little cat");
  });

  it("emits nothing for long speech, no pause before, poor speech evidence, low confidence or junk", () => {
    expect(utter({ start: 10000, end: 19000, finals: [[19200, "a long story"]] }).text).toBeUndefined();
    expect(utter({ start: 10000, end: 11000, prevEnd: 9600, finals: [[11200, "no pause"]] }).text).toBeUndefined();
    expect(utter({ start: 10000, end: 11000, score: 0.2, finals: [[11200, "maybe music"]] }).text).toBeUndefined();
    expect(utter({ start: 10000, end: 11000, finals: [[11200, "unsure", 0.3]] }).text).toBeUndefined();
    expect(utter({ start: 10000, end: 11000, finals: [[11200, "?!"]] }).text).toBeUndefined();
    expect(utter({ start: 10000, end: 11000 }).text).toBeUndefined();
  });

  it("ignores text that arrives outside any detected utterance", () => {
    const g = new HeardGate(cfg);
    g.addFinal(5000, "phantom", 1);
    expect(g.poll(10000, false)).toBeUndefined();
    expect(g.lastRejection).toMatch(/outside/);
  });

  it("trims to the contract limit at a word boundary", () => {
    const long = "the quick brown fox ".repeat(20);
    const t = trimHeard(long);
    expect(t.length).toBeLessThanOrEqual(MAX_HEARD_CHARS);
    expect(long.startsWith(t)).toBe(true);
    expect(t.endsWith(" ")).toBe(false);
    expect(trimHeard("  hi   there ")).toBe("hi there");
  });

  it("produces heard events through the audio core only when enabled", () => {
    const scene = (heard: boolean) =>
      runAudio({
        durationMs: 16000,
        heard,
        level: (t) => ({ db: t > 10000 && t < 11500 ? talking(t - 10000, ROOM + 25, ROOM + 3) : ROOM }),
        classes: (t) => (t > 10000 && t < 11500 ? [{ categoryName: "Speech", score: 0.9 }] : [{ categoryName: "Silence", score: 0.6 }]),
        transcripts: [{ t: 11900, text: "hello there" }],
      });
    expect(scene(true).events.filter((e) => e.type === "heard").map((e) => (e.type === "heard" ? e.text : ""))).toEqual(["hello there"]);
    expect(scene(false).events.filter((e) => e.type === "heard")).toHaveLength(0);
  });
});

describe("loud_noise and talking", () => {
  it("does not fire on every syllable when there is no classifier", () => {
    const r = runAudio({ durationMs: 30000, level: (t) => ({ db: t > 10000 && t < 28000 ? talking(t, ROOM + 25, ROOM + 3) : ROOM }) });
    expect(soundEvents(r).filter((e) => e.label === "loud_noise").length).toBeLessThanOrEqual(2);
  });
});

describe("sample ring", () => {
  it("returns the latest samples in order across the wrap", () => {
    const r = new SampleRing(10);
    r.push(Float32Array.from([1, 2, 3, 4, 5, 6, 7]));
    r.push(Float32Array.from([8, 9, 10, 11, 12]));
    expect(Array.from(r.latest(6))).toEqual([7, 8, 9, 10, 11, 12]);
    expect(Array.from(r.latest(50))).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    r.push(new Float32Array(25).map((_, i) => i));
    expect(Array.from(r.latest(3))).toEqual([22, 23, 24]);
  });
});

describe("combined pipeline status", () => {
  it("video only", () => {
    expect(combineStatus({ state: "ok" }, { state: "off", note: "not enabled" })).toEqual({
      state: "ok",
      note: "camera running; microphone off (not enabled)",
    });
    expect(combineStatus({ state: "stalled", note: "no camera frames for 2 s" }, { state: "off" }).state).toBe("stalled");
  });

  it("audio only", () => {
    expect(combineStatus({ state: "off", note: "no camera" }, { state: "ok" })).toEqual({
      state: "ok",
      note: "camera off (no camera); microphone running",
    });
    expect(combineStatus({ state: "off" }, { state: "starting", note: "loading the sound model" }).state).toBe("starting");
  });

  it("both: the worst running part decides, and off only when both are off", () => {
    expect(combineStatus({ state: "ok" }, { state: "ok" })).toEqual({ state: "ok", note: "camera running; microphone running" });
    expect(combineStatus({ state: "ok" }, { state: "stalled", note: "no microphone audio" }).state).toBe("stalled");
    expect(combineStatus({ state: "starting" }, { state: "ok" }).state).toBe("starting");
    expect(combineStatus({ state: "stalled" }, { state: "starting" }).state).toBe("stalled");
    expect(combineStatus({ state: "off", note: "stopped" }, { state: "off", note: "stopped" })).toEqual({
      state: "off",
      note: "camera off (stopped); microphone off (stopped)",
    });
  });
});
