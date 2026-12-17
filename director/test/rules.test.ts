import { describe, expect, it } from "vitest";
import { GESTURES, SOUND_LABELS } from "../src/protocol.ts";
import type { BeatStep, PerceptionEvent } from "../src/protocol.ts";
import { GAP_BEFORE_MS, RULES, RuleEngine, moodForStage, ruleKeys, withTiming } from "../src/rules.ts";
import { checkBeat } from "../src/validateBeat.ts";
import { EVENT_TYPES, sampleEvent } from "../tools/sampleEvents.ts";
import { clock, heard, personEntered, stageOf, wave } from "./helpers.ts";

const awake = stageOf("awake");
const actions = (steps: BeatStep[]) => steps.map((s) => s.action);
const valid = (steps: BeatStep[]) => checkBeat({ id: "x", ts: 1, source: "rules", steps });
const sound = (label: (typeof SOUND_LABELS)[number]): PerceptionEvent => ({ type: "sound", ts: 1, label, confidence: 0.9 });

/** Picks many times so every variant of a key shows up. */
function many(event: PerceptionEvent | undefined, stage = awake, n = 60) {
  const engine = new RuleEngine({ rng: Math.random });
  return Array.from({ length: n }, () => engine.pick(event, stage));
}

describe("rule table", () => {
  it("every variant passes the same final check as model beats, with and without stage timing", () => {
    for (const [key, variants] of Object.entries(RULES)) {
      expect(variants.length, key).toBeGreaterThan(0);
      for (const v of variants) {
        expect(v.steps.length, key).toBeLessThanOrEqual(3);
        expect(v.weight, key).toBeGreaterThan(0);
        expect(valid(v.steps), `${key}: ${JSON.stringify(v.steps)}`).toBeNull();
        for (const e of ["asleep", "drowsy", "awake", "lively"] as const) expect(valid(withTiming(v.steps, stageOf(e))), key).toBeNull();
      }
    }
  });

  it("covers every event type, gesture and sound label, and falls back to acknowledge", () => {
    for (const type of EVENT_TYPES) expect(ruleKeys(sampleEvent(type, 1)).some((k) => k !== "fallback" && RULES[k]), type).toBe(true);
    for (const g of GESTURES) expect(RULES[`gesture:${g}`], g).toBeDefined();
    for (const l of SOUND_LABELS) expect(RULES[`sound:${l}`], l).toBeDefined();
    expect(RULES.fallback!.map((v) => actions(v.steps))).toEqual([["acknowledge"]]);
    expect(ruleKeys(heard(1))[0]).toBe("sound:speech");
  });

  it("mirrors the person: a wave always gets paw_wave, approaching mostly leans in", () => {
    for (const steps of many(wave(1))) expect(actions(steps)).toContain("paw_wave");
    const approach = many({ type: "person_approaching", ts: 1, person: { id: 1, angleDeg: 0, facing: true } });
    expect(approach.filter((s) => actions(s).includes("lean_in")).length).toBeGreaterThan(approach.length / 2);
  });

  it("sudden sounds startle, then peek warily, or now and then flee through a wall", () => {
    for (const label of ["loud_noise", "clap"] as const) {
      for (const steps of many(sound(label))) {
        expect(steps[0]!.action).toBe("startle");
        expect(["peek", "leave_left", "leave_right"]).toContain(steps.at(-1)!.action);
        expect(steps[0]!.mood).toBe("wary");
      }
    }
  });

  it("voices, kisses and meows get acknowledge or head_tilt; laughter gets a playful response", () => {
    for (const e of [sound("speech"), sound("kiss"), sound("meow"), heard(1)]) {
      for (const steps of many(e)) expect(actions(steps).some((a) => a === "acknowledge" || a === "head_tilt")).toBe(true);
    }
    for (const steps of many(sound("laughter"))) expect(steps.some((s) => s.mood === "playful")).toBe(true);
  });

  it("lingering gets head_tilt or stretch, or (rarely) a playful float", () => {
    const linger: PerceptionEvent = { type: "person_lingering", ts: 1, seconds: 12, person: { id: 1, angleDeg: 0, facing: true } };
    for (const steps of many(linger)) expect(actions(steps).some((a) => a === "head_tilt" || a === "stretch" || a === "float")).toBe(true);
  });

  it("never picks the same variant twice in a row for a key", () => {
    const engine = new RuleEngine({ rng: () => 0 });
    let prev = "";
    for (let i = 0; i < 10; i++) {
      const now = JSON.stringify(engine.pick(personEntered(1), awake));
      expect(now).not.toBe(prev);
      prev = now;
    }
  });
});

describe("stage colours the rules", () => {
  it("asleep: the first reaction to a person opens with wake, slower and sleepy; later ones do not", () => {
    const c = clock();
    const asleep = stageOf("asleep", c.now() - 1000);
    const engine = new RuleEngine({ rng: () => 0.1, now: c.now });
    const first = engine.pick(personEntered(c.now()), asleep);
    expect(first[0]).toMatchObject({ action: "wake", mood: "sleepy" });
    expect(first[0]!.delayMs).toBe(800);
    expect(first.every((s) => s.mood === "sleepy" || s.mood === "wary")).toBe(true);
    engine.recordBeat(first, asleep);
    c.advance(60_000);
    const second = engine.pick(wave(c.now()), asleep);
    expect(second[0]!.action).not.toBe("wake");
    expect(actions(second)).toContain("paw_wave");
    engine.recordBeat(second, asleep);
    // Ten quiet minutes later it has dozed off again.
    c.advance(11 * 60_000);
    expect(engine.pick(personEntered(c.now()), asleep)[0]!.action).toBe("wake");
  });

  it("asleep: a startling sound wakes it without an extra wake step", () => {
    const engine = new RuleEngine({ rng: () => 0.1 });
    const steps = engine.pick(sound("loud_noise"), stageOf("asleep"));
    expect(steps[0]!.action).toBe("startle");
  });

  it("asleep: when the last person leaves (or nothing wakes it) it curls up to sleep", () => {
    const engine = new RuleEngine();
    const asleep = stageOf("asleep");
    expect(actions(engine.pick({ type: "person_left", ts: 1, count: 0, personId: 3 }, asleep))).toEqual(["curl_sleep"]);
    expect(actions(engine.pick({ type: "ambient", ts: 1, kind: "weather", value: "rain" }, asleep))).toEqual(["curl_sleep"]);
    expect(actions(engine.pick(undefined, asleep))).toEqual(["curl_sleep"]);
  });

  it("a curl_sleep beat means the next person wakes it again", () => {
    const c = clock();
    const asleep = stageOf("asleep", c.now() - 1);
    const engine = new RuleEngine({ now: c.now });
    engine.recordBeat(engine.pick(personEntered(c.now()), asleep), asleep);
    expect(engine.needsWake(asleep, personEntered(c.now()))).toBe(false);
    engine.recordBeat([{ action: "curl_sleep", mood: "sleepy", lookAt: "away" }], asleep);
    expect(engine.needsWake(asleep, personEntered(c.now()))).toBe(true);
  });

  it("timing: asleep and drowsy are slower, lively is quicker", () => {
    const steps: BeatStep[] = [{ action: "acknowledge", mood: "curious", lookAt: "viewer" }, { action: "head_tilt", mood: "curious", lookAt: "viewer" }];
    const gap = (e: "asleep" | "drowsy" | "awake" | "lively") => withTiming(steps, stageOf(e))[1]!.delayMs!;
    expect(gap("awake")).toBe(GAP_BEFORE_MS.head_tilt);
    expect(gap("asleep")).toBeGreaterThan(gap("drowsy"));
    expect(gap("drowsy")).toBeGreaterThan(gap("awake"));
    expect(gap("lively")).toBeLessThan(gap("awake"));
    expect(withTiming(steps, stageOf("awake"))[0]!.delayMs).toBeUndefined();
    expect(withTiming(steps, stageOf("drowsy"))[0]!.delayMs).toBe(300);
  });

  it("lively favours playful choices and moods; drowsy tones them down", () => {
    const playfulShare = (energy: "lively" | "drowsy") =>
      many(personEntered(1), stageOf(energy), 400).filter((s) => s.some((st) => st.mood === "playful")).length;
    expect(playfulShare("lively")).toBeGreaterThan(playfulShare("drowsy"));
    expect(moodForStage("calm", "lively")).toBe("playful");
    expect(moodForStage("playful", "drowsy")).toBe("calm");
    expect(moodForStage("curious", "asleep")).toBe("sleepy");
    expect(moodForStage("wary", "asleep")).toBe("wary");
  });
});
