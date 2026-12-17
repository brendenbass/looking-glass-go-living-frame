import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BeatPlayer, ONE_SHOT_CAP_MS, ONE_SHOT_GRACE_MS, RESTING_HOLD_MS, TRAVEL_CAP_MS, type ArrivalPolicy, type BeatEnd } from "../src/behaviour/beatPlayer";
import { Gaze } from "../src/behaviour/gaze";
import type { Beat, BeatStep } from "../src/contract";
import { FAKE_COME_IN_S, FAKE_EXIT_S, FAKE_TRAVEL_S, FakeCat } from "./fakeCat";

const VIEWER = new Vector3(0, 6.6, 150);

function beat(id: string, steps: BeatStep[]): Beat {
  return { id, ts: 1, source: "mock", steps };
}

function setup(policy?: ArrivalPolicy, cat = new FakeCat()) {
  const clock = { now: 0 };
  const gaze = new Gaze(cat, VIEWER);
  const ends: { id: string; how: BeatEnd; ts: number }[] = [];
  const starts: string[] = [];
  const player = new BeatPlayer(
    cat,
    gaze,
    {
      onEnd: (b, how, ts) => ends.push({ id: b.id, how, ts }),
      onStepStart: (b, i, s) => starts.push(`${clock.now} ${b.id}#${i} ${s.action}`),
    },
    policy,
    () => 1_000_000 + clock.now,
  );
  /** Advance fake time in 10 ms frames: the player first, then gaze and the cat, as the page does. */
  const advance = (ms: number): void => {
    const end = clock.now + ms;
    while (clock.now < end) {
      clock.now += 10;
      player.update(clock.now);
      gaze.apply();
      cat.update(clock.now / 1000, 0.01);
    }
  };
  return { clock, cat, gaze, player, ends, starts, advance };
}

describe("BeatPlayer (version 3)", () => {
  it("plays steps in order, each after its delay, setting mood, action and gaze", () => {
    const t = setup();
    t.player.play(beat("b1", [
      { action: "acknowledge", mood: "curious", lookAt: "viewer" },
      { action: "head_tilt", mood: "playful", lookAt: "away", delayMs: 300 },
    ]), 0);
    t.gaze.apply();
    // First step at once: mood, then the action, then the look target straight out (nobody tracked).
    expect(t.cat.log.slice(0, 3)).toEqual(["mood curious", "play acknowledge", "look 0.0,6.6,150.0"]);
    t.advance(1150);
    expect(t.cat.plays()).toEqual(["acknowledge"]);
    // acknowledge lasts 1.2 s; the second step starts 300 ms after it ends.
    t.advance(200);
    expect(t.cat.plays()).toEqual(["acknowledge"]);
    t.advance(400);
    expect(t.cat.plays()).toEqual(["acknowledge", "head_tilt"]);
    const tilt = Number(t.starts[1]!.split(" ")[0]);
    expect(tilt).toBeGreaterThanOrEqual(1200 + 300);
    expect(tilt).toBeLessThanOrEqual(1200 + 300 + 30);
    expect(t.cat.mood).toBe("playful");
    expect(t.cat.looks.at(-1)).toBeNull(); // "away" releases the gaze
    t.advance(1500);
    expect(t.ends).toEqual([{ id: "b1", how: "done", ts: expect.any(Number) }]);
    expect(t.player.active).toBe(false);
    expect(t.gaze.beatLook).toBeNull();
  });

  it("maps viewer to the focused person's world point when someone is tracked", () => {
    const t = setup();
    t.gaze.setPerson(new Vector3(20, 10, 120));
    t.player.play(beat("b", [{ action: "lean_in", mood: "curious", lookAt: "viewer" }]), 0);
    t.gaze.apply();
    expect(t.cat.looks.at(-1)).toEqual({ x: 20, y: 10, z: 120 });
    // The person moves during the step: the gaze follows.
    t.gaze.setPerson(new Vector3(-15, 10, 110));
    t.advance(20);
    expect(t.cat.looks.at(-1)).toEqual({ x: -15, y: 10, z: 110 });
  });

  it("holds a resting action for its fixed time, then ends the beat", () => {
    const t = setup();
    t.player.play(beat("rest", [{ action: "hide", mood: "wary", lookAt: "away" }, { action: "peek", mood: "curious", lookAt: "viewer", delayMs: 500 }]), 0);
    t.advance(RESTING_HOLD_MS.hide - 20);
    expect(t.cat.plays()).toEqual(["hide"]);
    t.advance(20 + 500 + 20);
    expect(t.cat.plays()).toEqual(["hide", "peek"]);
    t.advance(1700);
    expect(t.ends.map((e) => e.how)).toEqual(["done"]);
  });

  it("ends a one-shot the cat never reports after the grace time, and caps a stuck one", () => {
    const ignoring = new FakeCat();
    ignoring.play = (a) => ignoring.log.push(`play ${a}`); // ignores every action, stays idle
    const t = setup(undefined, ignoring);
    t.player.play(beat("g", [{ action: "stretch", mood: "calm", lookAt: "away" }]), 0);
    t.advance(ONE_SHOT_GRACE_MS - 20);
    expect(t.ends).toHaveLength(0);
    t.advance(40);
    expect(t.ends.map((e) => e.how)).toEqual(["done"]);

    const stuck = new FakeCat({ stretch: 999 });
    const s = setup(undefined, stuck);
    s.player.play(beat("s", [{ action: "stretch", mood: "calm", lookAt: "away" }]), 0);
    s.advance(ONE_SHOT_CAP_MS - 20);
    expect(s.ends).toHaveLength(0);
    s.advance(40);
    expect(s.ends.map((e) => e.how)).toEqual(["done"]);
  });

  it("waits for a one-shot that starts after a wake-up lead-in", () => {
    // An entry that, played a one-shot while asleep, reports "wake" first, then the one-shot.
    const cat = new FakeCat();
    let lead = 0;
    const realCurrent = cat.currentAction.bind(cat);
    cat.currentAction = () => (lead > 0 ? "wake" : realCurrent());
    const realUpdate = cat.update.bind(cat);
    cat.update = (time, dt) => {
      if (lead > 0) lead = Math.max(0, lead - dt);
      else realUpdate(time, dt);
    };
    const t = setup(undefined, cat);
    lead = 0.8;
    t.player.play(beat("w", [{ action: "acknowledge", mood: "sleepy", lookAt: "viewer" }]), 0);
    t.advance(1000); // past the grace time, still in the lead-in or the one-shot
    expect(t.ends).toHaveLength(0);
    t.advance(1200);
    expect(t.ends.map((e) => e.how)).toEqual(["done"]);
  });

  it("replaces a beat that is playing with a newer one at once, and reports both ends", () => {
    const t = setup();
    t.player.play(beat("old", [
      { action: "stretch", mood: "calm", lookAt: "away" },
      { action: "head_tilt", mood: "calm", lookAt: "viewer" },
    ]), 0);
    t.advance(500);
    t.player.play(beat("new", [{ action: "startle", mood: "wary", lookAt: "viewer", delayMs: 100 }]), t.clock.now);
    expect(t.ends.map((e) => `${e.id} ${e.how}`)).toEqual(["old replaced"]);
    // Until the new beat's first step, the gaze is the reflex's again.
    expect(t.gaze.beatLook).toBeNull();
    t.advance(120);
    expect(t.cat.plays()).toEqual(["stretch", "startle"]);
    t.advance(1500);
    expect(t.ends.map((e) => `${e.id} ${e.how}`)).toEqual(["old replaced", "new done"]);
    expect(t.player.replaced).toBe(1);
    expect(t.player.completed).toBe(1);
  });

  it("can queue instead, as a future per-beat interrupt flag would, keeping one slot", () => {
    const t = setup(() => "queue");
    t.player.play(beat("a", [{ action: "acknowledge", mood: "calm", lookAt: "viewer" }]), 0);
    t.advance(100);
    t.player.play(beat("b", [{ action: "head_tilt", mood: "calm", lookAt: "viewer" }]), t.clock.now);
    t.player.play(beat("c", [{ action: "paw_wave", mood: "playful", lookAt: "viewer" }]), t.clock.now);
    expect(t.ends.map((e) => `${e.id} ${e.how}`)).toEqual(["b replaced"]);
    t.advance(1200);
    expect(t.cat.plays()).toEqual(["acknowledge", "paw_wave"]);
    t.advance(2100);
    expect(t.ends.map((e) => `${e.id} ${e.how}`)).toEqual(["b replaced", "a done", "c done"]);
  });

  it("stop() ends the beat and any queued one as stopped", () => {
    const t = setup(() => "queue");
    t.player.play(beat("a", [{ action: "acknowledge", mood: "calm", lookAt: "viewer" }]), 0);
    t.player.play(beat("b", [{ action: "acknowledge", mood: "calm", lookAt: "viewer" }]), 0);
    t.player.stop();
    expect(t.ends.map((e) => `${e.id} ${e.how}`)).toEqual(["b stopped", "a stopped"]);
    expect(t.player.active).toBe(false);
  });

  it("handles several transitions inside one long frame", () => {
    const t = setup();
    t.player.play(beat("long", [
      { action: "idle", mood: "calm", lookAt: "away" },
      { action: "idle", mood: "curious", lookAt: "viewer", delayMs: 100 },
    ]), 0);
    t.player.update(RESTING_HOLD_MS.idle * 2 + 100);
    expect(t.ends.map((e) => e.how)).toEqual(["done"]);
    expect(t.cat.log.filter((l) => l.startsWith("mood"))).toEqual(["mood calm", "mood curious"]);
  });
});

describe("BeatPlayer (version 4: the cat walks)", () => {
  const start = (t: ReturnType<typeof setup>, i: number): number => Number(t.starts[i]!.split(" ")[0]);

  it("a travel step lasts until the cat sits at the spot (5 to 8 s), then the next step starts", () => {
    const t = setup();
    t.player.play(beat("walk", [
      { action: "go_back", mood: "calm", lookAt: "away" },
      { action: "acknowledge", mood: "curious", lookAt: "viewer", delayMs: 400 },
    ]), 0);
    t.advance(FAKE_TRAVEL_S * 1000 - 100);
    expect(t.cat.plays()).toEqual(["go_back"]);
    t.advance(600);
    expect(t.cat.plays()).toEqual(["go_back", "acknowledge"]);
    expect(start(t, 1)).toBeGreaterThanOrEqual(FAKE_TRAVEL_S * 1000 + 400);
    t.advance(1500);
    expect(t.ends.map((e) => e.how)).toEqual(["done"]);
  });

  it("an exit step ends when the cat is gone; an away step too, at once if it is already away", () => {
    const t = setup();
    t.player.play(beat("out", [{ action: "leave_right", mood: "playful", lookAt: "away" }]), 0);
    t.advance(FAKE_EXIT_S * 1000 - 100);
    expect(t.ends).toHaveLength(0);
    t.advance(200);
    expect(t.ends.map((e) => e.how)).toEqual(["done"]);
    expect(t.cat.currentAction()).toBe("away");
    // Already away: `away` ends at once.
    t.player.play(beat("still", [{ action: "away", mood: "calm", lookAt: "away" }]), t.clock.now);
    t.advance(20);
    expect(t.ends.map((e) => `${e.id} ${e.how}`)).toEqual(["out done", "still done"]);

    // On stage: `away` leaves first (reported as leave_left), and the step waits for it.
    const s = setup();
    s.player.play(beat("go", [{ action: "away", mood: "calm", lookAt: "away" }, { action: "peek", mood: "curious", lookAt: "viewer" }]), 0);
    s.advance(1000);
    expect(s.cat.currentAction()).toBe("leave_left");
    s.advance(FAKE_EXIT_S * 1000);
    expect(s.cat.plays()).toEqual(["away", "peek"]);
    // peek from away comes in first, then ends in idle.
    s.advance((FAKE_COME_IN_S + 1.6) * 1000 + 100);
    expect(s.ends.map((e) => e.how)).toEqual(["done"]);
    expect(s.cat.currentAction()).toBe("idle");
  });

  it("caps a stuck travel at the travel cap, not the one-shot cap; a one-shot from away gets the travel cap too", () => {
    const t = setup(undefined, new FakeCat(undefined, { travelS: 99 }));
    t.player.play(beat("stuck", [{ action: "go_left", mood: "calm", lookAt: "away" }]), 0);
    t.advance(ONE_SHOT_CAP_MS + 500);
    expect(t.ends).toHaveLength(0);
    t.advance(TRAVEL_CAP_MS - ONE_SHOT_CAP_MS);
    expect(t.ends.map((e) => e.how)).toEqual(["done"]);
    expect(TRAVEL_CAP_MS).toBe(14_000);

    // From away, a long one-shot (8 s) plus coming in (2 s) passes the one-shot cap and is still waited for.
    const s = setup(undefined, new FakeCat({ stretch: 8.5 }));
    s.cat.play("leave_left");
    s.advance(FAKE_EXIT_S * 1000 + 50);
    s.player.play(beat("in", [{ action: "stretch", mood: "calm", lookAt: "away" }]), s.clock.now);
    s.advance(ONE_SHOT_CAP_MS + 200);
    expect(s.ends).toHaveLength(0);
    s.advance(1000);
    expect(s.ends.map((e) => e.how)).toEqual(["done"]);
  });

  it("a contract 2 cat ignores walking actions: those steps end after the grace time", () => {
    const t = setup(undefined, new FakeCat(undefined, { contract2: true }));
    t.player.play(beat("c2", [
      { action: "go_back", mood: "calm", lookAt: "away" },
      { action: "leave_left", mood: "calm", lookAt: "away" },
      { action: "away", mood: "calm", lookAt: "away" },
    ]), 0);
    t.advance(3 * (ONE_SHOT_GRACE_MS + 30));
    expect(t.ends.map((e) => e.how)).toEqual(["done"]);
    expect(t.cat.plays()).toEqual([]);
    expect(t.cat.currentAction()).toBe("idle");
  });

  it("a newer beat interrupts a walk at once", () => {
    const t = setup();
    t.player.play(beat("walk", [{ action: "go_right", mood: "calm", lookAt: "away" }]), 0);
    t.advance(2000);
    t.player.play(beat("hi", [{ action: "acknowledge", mood: "curious", lookAt: "viewer" }]), t.clock.now);
    expect(t.ends.map((e) => `${e.id} ${e.how}`)).toEqual(["walk replaced"]);
    expect(t.cat.currentAction()).toBe("acknowledge");
  });
});
