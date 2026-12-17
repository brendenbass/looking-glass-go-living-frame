import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { AWAY_ARRIVAL_WAIT_MS, AWAY_MAX_MS, Conductor, WAVE_HOLD_MS, type WaveKind } from "../src/behaviour/conductor";
import { DEFAULT_STAGE, StageState } from "../src/behaviour/stage";
import type { Beat, BeatStep, EnergyLevel, MoodId, Stage } from "../src/contract";
import { FAKE_COME_IN_S, FAKE_EXIT_S, FAKE_TRAVEL_S, FakeCat } from "./fakeCat";

const stage = (energy: EnergyLevel, mood: MoodId = "sleepy", ts = 1): Stage => ({ ts, energy, mood, reason: "test", source: "rules" });

describe("StageState", () => {
  it("starts awake and calm until a stage arrives", () => {
    const s = new StageState();
    expect(s.stage).toEqual(DEFAULT_STAGE);
    expect(s.origin).toBe("default");
    expect(s.restAction).toBe("idle");
    expect(s.asleep).toBe(false);
  });

  it("rests by energy: curled up when asleep, idle otherwise, in the stage's mood", () => {
    const s = new StageState();
    const want: Record<EnergyLevel, string> = { asleep: "curl_sleep", drowsy: "idle", awake: "idle", lively: "idle" };
    for (const e of ["asleep", "drowsy", "awake", "lively"] as const) {
      s.apply(stage(e, "playful"), "director", 0);
      expect(s.restAction).toBe(want[e]);
      expect(s.mood).toBe("playful");
    }
  });

  it("waking rule: a wake step overrides asleep and drowsy until curl_sleep or the next stage", () => {
    for (const energy of ["asleep", "drowsy"] as const) {
      const s = new StageState();
      s.apply(stage(energy), "director", 0);
      expect(s.energy).toBe(energy);
      expect(s.onStepStarted("acknowledge", 1)).toBe(false);
      expect(s.energy).toBe(energy);
      expect(s.onStepStarted("wake", 2)).toBe(true);
      expect(s.energy).toBe("awake");
      expect(s.restAction).toBe("idle");
      expect(s.asleep).toBe(false);
      // Other steps leave it awake.
      s.onStepStarted("look_around", 3);
      expect(s.energy).toBe("awake");
      // A curl_sleep step ends the override.
      expect(s.onStepStarted("curl_sleep", 4)).toBe(true);
      expect(s.energy).toBe(energy);
      // Woken again, then the next stage message (even an identical one) ends it.
      s.onStepStarted("wake", 5);
      expect(s.energy).toBe("awake");
      s.apply(stage(energy), "director", 6);
      expect(s.energy).toBe(energy);
    }
  });

  it("waking rule does not touch awake or lively stages", () => {
    const s = new StageState();
    s.apply(stage("lively", "playful"), "director", 0);
    s.onStepStarted("wake", 1);
    expect(s.energy).toBe("lively");
  });
});

function beat(id: string, steps: BeatStep[]): Beat {
  return { id, ts: 1, source: "rules", steps };
}

function conductor(cat = new FakeCat()) {
  const clock = { now: 0 };
  const notes: string[] = [];
  const answers: { kind: WaveKind; heldMs: number }[] = [];
  const c = new Conductor(cat, { defaultLookPoint: new Vector3(0, 6.6, 150), epochNow: () => clock.now }, { note: (t) => notes.push(t), onWaveAnswered: (kind, heldMs) => answers.push({ kind, heldMs }) });
  const advance = (ms: number): void => {
    const end = clock.now + ms;
    while (clock.now < end) {
      clock.now += 10;
      c.update(clock.now);
      cat.update(clock.now / 1000, 0.01);
    }
  };
  return { clock, cat, c, advance, notes, answers };
}

describe("Conductor: stage and resting behaviour", () => {
  it("between beats the cat rests as the stage says, and a new stage changes it", () => {
    const t = conductor();
    t.advance(50);
    expect(t.cat.currentAction()).toBe("idle");
    expect(t.cat.mood).toBe("calm");
    t.c.applyStage(stage("asleep", "sleepy"), "director");
    t.advance(50);
    expect(t.cat.currentAction()).toBe("curl_sleep");
    expect(t.cat.mood).toBe("sleepy");
    t.c.applyStage(stage("lively", "playful"), "director");
    t.advance(50);
    expect(t.cat.currentAction()).toBe("idle");
    expect(t.cat.mood).toBe("playful");
  });

  it("a stage that arrives during a beat takes effect when the beat ends", () => {
    const t = conductor();
    t.c.playBeat(beat("b", [{ action: "stretch", mood: "curious", lookAt: "away" }]), "director", t.clock.now);
    t.advance(500);
    t.c.applyStage(stage("asleep"), "director");
    t.advance(500);
    expect(t.cat.currentAction()).toBe("stretch");
    t.advance(2000);
    expect(t.cat.currentAction()).toBe("curl_sleep");
  });

  it("waking rule end to end: asleep, a wake beat keeps the cat up after it, curl_sleep puts it down", () => {
    const t = conductor();
    t.c.applyStage(stage("asleep"), "director");
    t.advance(50);
    expect(t.cat.currentAction()).toBe("curl_sleep");
    t.c.playBeat(beat("w", [{ action: "wake", mood: "sleepy", lookAt: "viewer" }, { action: "acknowledge", mood: "curious", lookAt: "viewer" }]), "director", t.clock.now);
    t.advance(4000);
    expect(t.c.player.active).toBe(false);
    expect(t.c.stage.woken).toBe(true);
    // Idling as if awake, not curled back up.
    t.advance(1000);
    expect(t.cat.currentAction()).toBe("idle");
    expect(t.notes).toContain("woken by a beat (idling as if awake)");
    // The director's settle-to-sleep beat.
    t.c.playBeat(beat("s", [{ action: "curl_sleep", mood: "sleepy", lookAt: "away" }]), "director", t.clock.now);
    t.advance(3500);
    expect(t.c.stage.woken).toBe(false);
    expect(t.cat.currentAction()).toBe("curl_sleep");
  });

  it("a wake beat that is replaced before its wake step does not wake the cat", () => {
    const t = conductor();
    t.c.applyStage(stage("asleep"), "director");
    t.advance(50);
    t.c.playBeat(beat("w", [{ action: "wake", mood: "sleepy", lookAt: "viewer", delayMs: 800 }]), "director", t.clock.now);
    t.advance(200);
    t.c.playBeat(beat("s", [{ action: "curl_sleep", mood: "sleepy", lookAt: "away" }]), "director", t.clock.now);
    t.advance(3500);
    expect(t.c.stage.woken).toBe(false);
    expect(t.cat.plays()).not.toContain("wake");
  });

  it("a resting action played by hand stays until the next beat or stage", () => {
    const t = conductor();
    t.advance(20);
    t.c.playAction("hide");
    t.advance(3000);
    expect(t.cat.currentAction()).toBe("hide");
    t.c.applyStage(stage("awake", "calm"), "local");
    t.advance(20);
    expect(t.cat.currentAction()).toBe("idle");
  });
});

describe("Conductor: the walking cat (away, walks, the page's own return)", () => {
  it("an away cat stays away between beats, whatever the stage says", () => {
    const t = conductor();
    t.c.playBeat(beat("out", [{ action: "leave_left", mood: "calm", lookAt: "away" }]), "director", t.clock.now);
    t.advance(FAKE_EXIT_S * 1000 + 100);
    expect(t.c.player.active).toBe(false);
    t.advance(500);
    expect(t.cat.currentAction()).toBe("away");
    expect(t.c.rest).toBe("away");
    for (const e of ["asleep", "drowsy", "lively", "awake"] as const) {
      t.c.applyStage(stage(e), "director");
      t.advance(500);
      expect(t.cat.currentAction(), e).toBe("away");
    }
    expect(t.cat.plays()).toEqual(["leave_left"]);
    expect(t.c.leftBy).toBe("left");
    expect(t.c.gaze.describe()).toBe("none (away)");
  });

  it("after a beat brings it back, the stage's rest applies again (asleep: it curls up)", () => {
    const t = conductor();
    t.c.playAction("leave_right");
    t.advance(FAKE_EXIT_S * 1000 + 100);
    t.c.applyStage(stage("asleep"), "director");
    t.advance(200);
    expect(t.cat.currentAction()).toBe("away");
    t.c.playBeat(beat("in", [{ action: "enter_right", mood: "sleepy", lookAt: "away" }]), "director", t.clock.now);
    t.advance((FAKE_TRAVEL_S + FAKE_COME_IN_S) * 1000 + 200);
    expect(t.cat.currentAction()).toBe("curl_sleep");
  });

  it("waits out a walk before applying the stage's rest", () => {
    const t = conductor();
    t.c.playBeat(beat("w", [{ action: "go_back", mood: "calm", lookAt: "away" }]), "director", t.clock.now);
    t.advance(1000);
    t.c.player.stop();
    t.c.applyStage(stage("asleep"), "director");
    t.advance(2000);
    expect(t.cat.currentAction()).toBe("go_back");
    t.advance(FAKE_TRAVEL_S * 1000);
    expect(t.cat.currentAction()).toBe("curl_sleep");
  });

  it("safety net: away for AWAY_MAX_MS with no beat, the page brings it back through the wall it left by", () => {
    const t = conductor();
    t.c.playAction("leave_right");
    t.advance(FAKE_EXIT_S * 1000 + 100);
    t.advance(AWAY_MAX_MS - 1000);
    expect(t.cat.currentAction()).toBe("away");
    t.advance(1500);
    expect(t.cat.plays().at(-1)).toBe("enter_right");
    expect(t.c.ownReturns).toBe(1);
    expect(t.notes.some((n) => n.startsWith("page brought the cat back (enter_right)"))).toBe(true);
    t.advance((FAKE_TRAVEL_S + FAKE_COME_IN_S) * 1000 + 200);
    expect(t.cat.currentAction()).toBe("idle");
  });
});

describe("Conductor: reflexes while the cat walks or is away", () => {
  it("arrival while away waits for the director's return beat; if none comes in time, the page peeks in", () => {
    const t = conductor();
    t.c.playAction("leave_left");
    t.advance(FAKE_EXIT_S * 1000 + 100);
    expect(t.c.arrival()).toBe("waiting: away (a beat brings it back, or the page peeks in)");
    expect(t.c.wave()).toBe("suppressed: away");
    t.advance(AWAY_ARRIVAL_WAIT_MS - 200);
    expect(t.cat.currentAction()).toBe("away");
    t.advance(400);
    expect(t.cat.plays().at(-1)).toBe("peek");

    // A beat in time cancels the page's own peek.
    const s = conductor();
    s.c.playAction("leave_left");
    s.advance(FAKE_EXIT_S * 1000 + 100);
    s.c.arrival();
    s.advance(1000);
    s.c.playBeat(beat("back", [{ action: "enter_left", mood: "curious", lookAt: "viewer" }]), "director", s.clock.now);
    s.advance(AWAY_ARRIVAL_WAIT_MS + 1000);
    expect(s.cat.plays().filter((a) => a === "peek")).toEqual([]);
    expect(s.c.ownReturns).toBe(0);
  });

  it("reflexes never stop a walk or an exit, and the last person leaving leaves an away or walking cat alone", () => {
    const t = conductor();
    t.c.playAction("go_left");
    t.advance(500);
    expect(t.c.arrival()).toBe("suppressed: walking");
    expect(t.c.wave()).toBe("held: walking"); // answered when the walk ends (see the held-wave tests)
    expect(t.c.lastLeft()).toBe("suppressed: walking");
    expect(t.cat.currentAction()).toBe("go_left");
    t.advance(FAKE_TRAVEL_S * 1000);
    expect(t.c.arrival()).toBe("played");
    t.advance(2000);
    t.c.playAction("leave_right");
    t.advance(FAKE_EXIT_S * 1000 + 100);
    expect(t.c.lastLeft()).toBe("suppressed: away");
    t.advance(100);
    expect(t.cat.currentAction()).toBe("away");
  });
});

describe("Conductor: a wave while the cat is busy is held, not lost", () => {
  const pawWaves = (t: ReturnType<typeof conductor>) => t.cat.plays().filter((a) => a === "paw_wave").length;

  it("a wave while the cat is free plays at once and is reported as answered with no wait", () => {
    const t = conductor();
    t.advance(50);
    expect(t.c.wave("open_palm", 3)).toBe("played");
    expect(t.cat.currentAction()).toBe("paw_wave");
    expect(t.answers).toEqual([{ kind: "open_palm", heldMs: 0 }]);
  });

  it("a wave during a walk is answered as soon as the walk ends, and the paw wave plays out", () => {
    const t = conductor();
    t.c.playAction("go_left");
    t.advance(1000);
    expect(t.c.wave("wave", 1)).toBe("held: walking");
    expect(t.c.heldWave).not.toBeNull();
    t.advance((FAKE_TRAVEL_S - 1) * 1000 - 100);
    expect(pawWaves(t)).toBe(0);
    expect(t.cat.currentAction()).toBe("go_left");
    t.advance(200);
    expect(t.cat.plays().at(-1)).toBe("paw_wave");
    expect(t.c.heldWave).toBeNull();
    expect(t.answers).toHaveLength(1);
    expect(t.answers[0]!.kind).toBe("wave");
    expect(t.answers[0]!.heldMs).toBeGreaterThan(4500);
    expect(t.answers[0]!.heldMs).toBeLessThanOrEqual(WAVE_HOLD_MS);
    expect(t.notes.some((n) => n.startsWith("answered a held wave after 5."))).toBe(true);
    // Not cut short by the rest: it plays its full length, then the cat settles.
    t.advance(1900);
    expect(t.cat.currentAction()).toBe("paw_wave");
    t.advance(300);
    expect(t.cat.currentAction()).toBe("idle");
  });

  it("a wave during a beat is answered when the beat ends", () => {
    const t = conductor();
    t.advance(50);
    t.c.playBeat(beat("b", [{ action: "stretch", mood: "curious", lookAt: "away" }]), "director", t.clock.now);
    t.advance(500);
    expect(t.c.wave("wave", 1)).toBe("held: beat playing");
    t.advance(1000);
    expect(pawWaves(t)).toBe(0);
    t.advance(2000);
    expect(t.c.player.active).toBe(false);
    expect(t.cat.plays().at(-1)).toBe("paw_wave");
    expect(t.answers[0]!.heldMs).toBeGreaterThan(1000);
  });

  it("dropped after WAVE_HOLD_MS when the cat is still busy (a long walk)", () => {
    const t = conductor(new FakeCat(undefined, { travelS: 9 }));
    t.c.playAction("go_right");
    t.advance(1000);
    expect(t.c.wave("wave", 1)).toBe("held: walking");
    t.advance(WAVE_HOLD_MS + 100);
    expect(t.c.heldWave).toBeNull();
    expect(t.notes).toContain("held wave dropped: the cat was not free within 6 s");
    t.advance(4000); // the walk ends: nothing is played for the old wave
    expect(pawWaves(t)).toBe(0);
    expect(t.answers).toEqual([]);
  });

  it("one held wave at most: a second wave replaces the first", () => {
    const t = conductor();
    t.c.playAction("go_left");
    t.advance(500);
    t.c.wave("wave", 1);
    t.advance(1000);
    t.c.wave("open_palm", 2);
    t.advance(FAKE_TRAVEL_S * 1000);
    expect(pawWaves(t)).toBe(1);
    expect(t.answers.map((a) => a.kind)).toEqual(["open_palm"]);
  });

  it("dropped when the person who waved leaves, or when nobody is left; kept when someone else leaves", () => {
    const t = conductor();
    t.c.playAction("go_left");
    t.advance(500);
    t.c.wave("wave", 7);
    t.c.personLeft(8, 1); // someone else left: still held
    expect(t.c.heldWave).not.toBeNull();
    t.c.personLeft(7, 1); // the waver left
    expect(t.c.heldWave).toBeNull();
    expect(t.notes).toContain("held wave dropped: the person left");
    t.c.wave("wave", 7);
    t.c.personLeft(9, 0); // everyone has gone
    expect(t.c.heldWave).toBeNull();
    t.advance(FAKE_TRAVEL_S * 1000);
    expect(pawWaves(t)).toBe(0);
  });

  it("an asleep or away cat still does not wave, and nothing is held", () => {
    const t = conductor();
    t.c.applyStage(stage("asleep"), "director");
    t.advance(50);
    expect(t.c.wave()).toBe("suppressed: asleep");
    expect(t.c.heldWave).toBeNull();
    const a = conductor();
    a.c.playAction("leave_left");
    a.advance(FAKE_EXIT_S * 1000 + 100);
    expect(a.c.wave()).toBe("suppressed: away");
    expect(a.c.heldWave).toBeNull();
  });

  it("a wave held through a beat that ends with the cat away is not played (and is dropped after 6 s)", () => {
    const t = conductor();
    t.advance(50);
    t.c.playBeat(beat("out", [{ action: "leave_left", mood: "calm", lookAt: "away" }]), "director", t.clock.now);
    t.advance(500);
    expect(t.c.wave("wave", 1)).toBe("held: beat playing");
    t.advance(FAKE_EXIT_S * 1000);
    expect(t.cat.currentAction()).toBe("away");
    t.advance(WAVE_HOLD_MS);
    expect(pawWaves(t)).toBe(0);
    expect(t.c.heldWave).toBeNull();
    expect(t.cat.currentAction()).toBe("away");
  });
});
