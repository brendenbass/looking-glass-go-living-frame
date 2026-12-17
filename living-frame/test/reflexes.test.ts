import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { Conductor } from "../src/behaviour/conductor";
import type { Beat, PersonObservation, Stage, ViewerState } from "../src/contract";
import { Reflexes } from "../src/viewer/reflexes";
import { DEFAULT_VIEWER_POINT_OPTIONS } from "../src/viewer/viewerPoint";
import { WaveTally } from "../src/viewer/waveTally";
import type { GestureId } from "../src/contract";
import { FAKE_TRAVEL_S, FakeCat } from "./fakeCat";

const asleep: Stage = { ts: 1, energy: "asleep", mood: "sleepy", reason: "late night", source: "rules" };
const awake: Stage = { ts: 2, energy: "awake", mood: "calm", source: "rules" };
const person = (id: number, angleDeg = 10): PersonObservation => ({ id, angleDeg, elevationDeg: 5, distanceM: 1.5, facing: true });

function rig() {
  const clock = { now: 10_000 };
  const cat = new FakeCat();
  // Wired as in src/living.ts.
  const tally = new WaveTally();
  const c = new Conductor(cat, { defaultLookPoint: new Vector3(0, 6.6, 150), epochNow: () => clock.now }, { onWaveAnswered: (kind, heldMs) => tally.answered(kind, heldMs) });
  const r = new Reflexes(DEFAULT_VIEWER_POINT_OPTIONS, {
    setLookTarget: (p) => c.setPerson(p),
    notice: () => c.arrival(),
    waveBack: (_angleDeg, kind, personId) => c.wave(kind, personId),
    settle: () => c.lastLeft(),
    personLeft: (personId, count) => c.personLeft(personId, count),
  });
  const advance = (ms: number): void => {
    const end = clock.now + ms;
    while (clock.now < end) {
      clock.now += 10;
      r.update(clock.now);
      c.update(clock.now);
      cat.update(clock.now / 1000, 0.01);
    }
  };
  const state: ViewerState = { ts: 0, people: [] };
  const see = (...people: PersonObservation[]): void => {
    state.people = people;
    state.focusId = people[0]?.id;
    r.onViewerState(state);
  };
  const enter = (p: PersonObservation, count = 1): void => r.onEvent({ type: "person_entered", ts: clock.now, count, person: p }, clock.now);
  const leave = (id: number, count = 0): void => r.onEvent({ type: "person_left", ts: clock.now, count, personId: id }, clock.now);
  const gesture = (p: PersonObservation, g: GestureId): void => r.onEvent({ type: "gesture", ts: clock.now, gesture: g, person: p }, clock.now);
  const wave = (p: PersonObservation): void => gesture(p, "wave");
  r.setStatus({ state: "ok" }, clock.now);
  advance(20);
  return { clock, cat, c, r, tally, advance, see, enter, leave, wave, gesture };
}

describe("reflexes (local, no director)", () => {
  it("arrival plays acknowledge and the gaze follows the focused person", () => {
    const t = rig();
    t.see(person(1, 20));
    t.enter(person(1, 20));
    expect(t.cat.plays().at(-1)).toBe("acknowledge");
    t.advance(20);
    const look = t.cat.looks.at(-1);
    expect(look).not.toBeNull();
    expect(look!.x).toBeGreaterThan(30); // 20° to the viewer's right at 1.5 m
    expect(look!.z).toBeGreaterThan(100);
    expect(t.r.lastReaction).toBe("arrival: played");
  });

  it("a wave plays paw_wave", () => {
    const t = rig();
    t.see(person(1));
    t.wave(person(1));
    expect(t.cat.plays().at(-1)).toBe("paw_wave");
    expect(t.r.lastReaction).toBe("wave: played");
  });

  it("when the last person leaves, the cat goes back to the stage's rest", () => {
    const t = rig();
    t.c.applyStage(awake, "director");
    t.advance(50);
    t.see(person(1));
    t.enter(person(1));
    t.advance(300);
    t.see();
    t.leave(1, 0);
    t.advance(600);
    expect(t.cat.currentAction()).toBe("acknowledge"); // not yet: the settle waits 700 ms
    t.advance(200);
    expect(t.cat.currentAction()).toBe("idle");
    expect(t.r.lastReaction).toBe("last person left: played");
    // Gaze released when nobody is there.
    expect(t.cat.looks.at(-1)).toBeNull();
  });

  it("a stalled or switched-off camera is never treated as people leaving", () => {
    const t = rig();
    t.see(person(1));
    t.enter(person(1));
    t.advance(1500);
    // The library reports the stall first, then empties the scene.
    t.r.setStatus({ state: "stalled", note: "no camera frames" }, t.clock.now);
    t.see();
    t.leave(1, 0);
    const before = t.cat.plays().length;
    t.advance(2000);
    expect(t.cat.plays().length).toBe(before);
    expect(t.r.lastReaction).toBe("arrival: played");
    expect(t.cat.looks.at(-1)).toBeNull(); // unknown, so the gaze is released
    // Same for "off".
    t.r.setStatus({ state: "off" }, t.clock.now);
    t.leave(1, 0);
    t.advance(1000);
    expect(t.cat.plays().length).toBe(before);
  });

  it("people picked up again right after a stall clears are not greeted as newcomers", () => {
    const t = rig();
    t.r.setStatus({ state: "stalled" }, t.clock.now);
    t.advance(100);
    t.r.setStatus({ state: "ok" }, t.clock.now);
    t.enter(person(7));
    expect(t.cat.plays()).not.toContain("acknowledge");
    t.advance(5100);
    t.enter(person(8), 2);
    expect(t.cat.plays().at(-1)).toBe("acknowledge");
  });

  it("while asleep under the stage and not woken, acknowledge and paw_wave are suppressed", () => {
    const t = rig();
    t.c.applyStage(asleep, "director");
    t.advance(50);
    expect(t.cat.currentAction()).toBe("curl_sleep");
    t.see(person(1));
    t.enter(person(1));
    t.advance(4000);
    t.wave(person(1));
    expect(t.cat.plays()).not.toContain("acknowledge");
    expect(t.cat.plays()).not.toContain("paw_wave");
    expect(t.r.lastReaction).toBe("wave: suppressed: asleep");
    expect(t.cat.currentAction()).toBe("curl_sleep");
    // A sleeping cat does not track people with its head.
    expect(t.cat.looks.at(-1)).toBeNull();

    // Woken by a beat: reflexes work again (once the beat is over).
    const wake: Beat = { id: "w", ts: 1, source: "rules", steps: [{ action: "wake", mood: "sleepy", lookAt: "viewer" }, { action: "idle", mood: "calm", lookAt: "viewer", delayMs: 3000 }] };
    t.c.playBeat(wake, "director", t.clock.now);
    t.advance(4100); // waves are at least 4 s apart; the beat (1.6 + 3 + 2 s) is still playing
    t.wave(person(1));
    // Held while the beat plays, and answered as soon as it ends.
    expect(t.r.lastReaction).toBe("wave: held: beat playing");
    expect(t.cat.plays()).not.toContain("paw_wave");
    t.advance(4100);
    expect(t.c.player.active).toBe(false);
    expect(t.cat.plays()).toContain("paw_wave");
    t.wave(person(1));
    expect(t.cat.plays().at(-1)).toBe("paw_wave");
    expect(t.cat.looks.at(-1)).not.toBeNull();
  });
});

describe("reflexes: an easier hello (28 Nov 2026)", () => {
  const pawWaves = (t: ReturnType<typeof rig>) => t.cat.plays().filter((a) => a === "paw_wave").length;

  it("a raised open hand plays paw_wave, like a wave, and is counted as a palm", () => {
    const t = rig();
    t.see(person(1));
    t.gesture(person(1), "open_palm");
    expect(t.cat.plays().at(-1)).toBe("paw_wave");
    expect(t.r.lastReaction).toBe("open palm: played");
    expect(t.tally.palms).toBe(1);
    expect(t.tally.held).toBe(0);
  });

  it("a wave and an open hand share the 4 s gap; other hand gestures do nothing here", () => {
    const t = rig();
    t.see(person(1));
    t.wave(person(1));
    t.advance(1000);
    t.gesture(person(1), "open_palm");
    expect(pawWaves(t)).toBe(1);
    t.advance(3100);
    t.gesture(person(1), "open_palm");
    expect(pawWaves(t)).toBe(2);
    t.advance(4100);
    for (const g of ["thumbs_up", "thumbs_down", "point", "victory"] as const) t.gesture(person(1), g);
    expect(pawWaves(t)).toBe(2);
    expect(t.tally.palms).toBe(1);
  });

  it("a wave while the cat walks is answered when the walk ends, and counted as held", () => {
    const t = rig();
    t.see(person(1));
    t.c.playAction("go_left");
    t.advance(1000);
    t.wave(person(1));
    expect(t.r.lastReaction).toBe("wave: held: walking");
    expect(pawWaves(t)).toBe(0);
    t.advance(FAKE_TRAVEL_S * 1000);
    expect(pawWaves(t)).toBe(1);
    expect(t.tally.held).toBe(1);
    expect(t.tally.palms).toBe(0);
  });

  it("a held wave is dropped when the person leaves", () => {
    const t = rig();
    t.see(person(1));
    t.enter(person(1));
    t.advance(1300);
    t.c.playAction("go_left");
    t.advance(1000);
    t.wave(person(1));
    t.see();
    t.leave(1, 0);
    t.advance(FAKE_TRAVEL_S * 1000);
    expect(pawWaves(t)).toBe(0);
    expect(t.tally.held).toBe(0);
  });

  it("a departure reported while the camera is stalled does not drop a held wave", () => {
    const t = rig();
    t.see(person(1));
    t.c.playAction("go_left");
    t.advance(1000);
    t.wave(person(1));
    t.r.setStatus({ state: "stalled", note: "no camera frames" }, t.clock.now);
    t.leave(1, 0);
    t.advance(FAKE_TRAVEL_S * 1000);
    expect(pawWaves(t)).toBe(1);
  });
});
