import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_GATING, loadConfig } from "../src/config.ts";
import type { GatingConfig } from "../src/config.ts";
import { Director } from "../src/director.ts";
import { UsageLedger } from "../src/ledger.ts";
import { MemoryLog } from "../src/memory.ts";
import { ACTION_MS, beatDoneTimeoutMs, expectedPlaybackMs } from "../src/playback.ts";
import { buildMessages } from "../src/prompt.ts";
import { ACTIONS } from "../src/protocol.ts";
import type { ActionId, Beat, BeatStep, PerceptionEvent } from "../src/protocol.ts";
import { AWAY_S, DEFAULT_ROAM, FRIGHT_AWAY_S, Roamer, eventClass, placeAfterSteps } from "../src/roam.ts";
import type { RoamSettings } from "../src/roam.ts";
import { RuleEngine, dropAfterExit } from "../src/rules.ts";
import { buildBeatJsonSchema } from "../src/schema.ts";
import { parseStageSchedule } from "../src/stage.ts";
import { checkBeat, validateSteps } from "../src/validateBeat.ts";
import { cleanupTmp, clock, doorbell, loudNoise, makeTmpDir, personEntered, stageOf, testConfig } from "./helpers.ts";

let dir: string;
beforeEach(() => {
  dir = makeTmpDir();
});
afterEach(() => cleanupTmp(dir));

/** mulberry32: a seeded random sequence, so long runs repeat exactly. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const st = (action: ActionId, mood: BeatStep["mood"] = "calm", lookAt: BeatStep["lookAt"] = "away"): BeatStep => ({ action, mood, lookAt });
const actions = (b: { steps: BeatStep[] } | BeatStep[]) => (Array.isArray(b) ? b : b.steps).map((s) => s.action);
const isReturn = (a: ActionId | undefined) => a === "peek" || a === "enter_left" || a === "enter_right";
const GREETINGS: ActionId[] = ["acknowledge", "head_tilt", "look_around", "lean_in", "paw_wave", "peek"];

interface Built {
  director: Director;
  beats: Beat[];
  notes: string[];
  c: ReturnType<typeof clock>;
}

function build(opts: { schedule?: string; roam?: Partial<RoamSettings>; gating?: Partial<GatingConfig>; rng?: () => number } = {}): Built {
  const c = clock();
  const config = testConfig(dir, {
    stageRules: parseStageSchedule(opts.schedule ?? "00:00 awake calm test"),
    roam: { ...DEFAULT_ROAM, ...opts.roam },
    gating: { ...DEFAULT_GATING, ...opts.gating },
  });
  const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits: config.limits, now: c.now });
  const memory = new MemoryLog({ dir, retentionDays: 14, now: c.now });
  memory.init();
  const director = new Director({ config, ledger, memory, client: null, characterSheet: "A shy ghost cat.", now: c.now, rng: opts.rng ?? seeded(7) });
  const beats: Beat[] = [];
  const notes: string[] = [];
  director.onBeat((b) => {
    beats.push(b);
    notes.push(director.lastBeatNote ?? "");
  });
  return { director, beats, notes, c };
}

/**
 * Runs the director's tick every 5 s of fake time for `ms`, and answers each beat with
 * `beat_done` once its expected playback has passed (as the page does).
 */
async function run(t: Built, ms: number): Promise<void> {
  const end = t.c.now() + ms;
  let answered = t.beats.length;
  while (t.c.now() < end) {
    t.c.advance(5000);
    for (; answered < t.beats.length; answered++) {
      const b = t.beats[answered]!;
      if (t.c.now() >= b.ts + expectedPlaybackMs(b)) t.director.beatDone(b.id);
      else break;
    }
    await t.director.roamTick();
  }
}

describe("where the cat is", () => {
  it("follows travels, exits and entries; any other action from away brings it back in at the wall it left by", () => {
    expect(placeAfterSteps([st("go_back")], "home", null)).toEqual({ place: "back", side: null });
    expect(placeAfterSteps([st("go_left"), st("go_right")], "home", null).place).toBe("right");
    expect(placeAfterSteps([st("leave_left")], "home", null)).toEqual({ place: "away", side: "left" });
    expect(placeAfterSteps([st("enter_right")], "away", "left")).toEqual({ place: "home", side: "left" });
    expect(placeAfterSteps([st("away")], "right", null)).toEqual({ place: "away", side: "right" });
    expect(placeAfterSteps([st("away")], "home", null)).toEqual({ place: "away", side: null });
    expect(placeAfterSteps([st("peek")], "away", "left").place).toBe("left");
    expect(placeAfterSteps([st("acknowledge")], "away", null).place).toBe("stage");
    expect(placeAfterSteps([st("go_back")], "away", "right").place).toBe("back");
  });

  it("classifies events: presence calls an away cat back, frights and the rest leave it away", () => {
    expect(eventClass(personEntered(1))).toBe("presence");
    expect(eventClass({ type: "sound", ts: 1, label: "speech", confidence: 0.9 })).toBe("presence");
    expect(eventClass(loudNoise(1))).toBe("fright");
    expect(eventClass(doorbell(1))).toBe("other");
    expect(eventClass({ type: "person_left", ts: 1, count: 0, personId: 1 })).toBe("other");
    const r = new Roamer(DEFAULT_ROAM, () => 0, () => 0.5);
    r.place = "away";
    expect(r.skipWhileAway(loudNoise(1))).toMatch(/fright keeps it away/);
    expect(r.skipWhileAway(doorbell(1))).toMatch(/nothing to come back for/);
    expect(r.skipWhileAway(personEntered(1))).toBeNull();
    r.place = "home";
    expect(r.skipWhileAway(loudNoise(1))).toBeNull();
  });
});

describe("rules shaped by where the cat is", () => {
  const awake = stageOf("awake");

  it("someone arriving while it is away: it comes back first (peek or enter), then greets", () => {
    const engine = new RuleEngine({ rng: Math.random });
    for (let i = 0; i < 80; i++) {
      const where = new Roamer(DEFAULT_ROAM, () => 0, Math.random);
      where.place = "away";
      where.side = "left";
      const steps = engine.pick(personEntered(1), awake, where);
      expect(isReturn(steps[0]!.action), JSON.stringify(actions(steps))).toBe(true);
      expect(steps.length).toBeGreaterThanOrEqual(2);
      expect(steps.slice(1).some((s) => GREETINGS.includes(s.action))).toBe(true);
      expect(checkBeat({ id: "x", ts: 1, source: "rules", steps })).toBeNull();
    }
  });

  it("someone arriving while it sits at the back or a side: go_home first, looking at them", () => {
    const engine = new RuleEngine({ rng: Math.random });
    for (const place of ["back", "left", "right", "stage"] as const) {
      const where = new Roamer(DEFAULT_ROAM, () => 0, Math.random);
      where.place = place;
      const steps = engine.pick(personEntered(1), awake, where);
      expect(steps[0]).toMatchObject({ action: "go_home", lookAt: "viewer" });
    }
    // At home nothing changes; and a doorbell at the back is answered where it sits.
    const home = new Roamer(DEFAULT_ROAM, () => 0, Math.random);
    expect(engine.pick(personEntered(1), awake, home)[0]!.action).not.toBe("go_home");
    const back = new Roamer(DEFAULT_ROAM, () => 0, Math.random);
    back.place = "back";
    expect(engine.pick(doorbell(1), awake, back)[0]!.action).not.toBe("go_home");
  });

  it("asleep: wake first, then home or back in, then the reaction (three steps at most)", () => {
    const c = clock();
    const asleep = stageOf("asleep", c.now() - 1000);
    const engine = new RuleEngine({ rng: () => 0.1, now: c.now });
    const back = new Roamer(DEFAULT_ROAM, c.now, () => 0.1);
    back.place = "back";
    expect(actions(engine.pick(personEntered(c.now()), asleep, back)).slice(0, 2)).toEqual(["wake", "go_home"]);
    const away = new Roamer(DEFAULT_ROAM, c.now, () => 0.1);
    away.place = "away";
    away.side = "right";
    const steps = engine.pick(personEntered(c.now()), asleep, away);
    expect(isReturn(steps[0]!.action)).toBe(true);
    expect(steps[1]!.action).toBe("wake");
    expect(steps.length).toBeLessThanOrEqual(3);
  });

  it("a fright can send a wary cat out through the nearer wall; a playful one rarely", () => {
    const wary = stageOf("awake", 0, "wary");
    const atLeft = new Roamer(DEFAULT_ROAM, () => 0, () => 0.9);
    atLeft.place = "left";
    expect(actions(new RuleEngine({ rng: () => 0.9 }).pick(loudNoise(1), wary, atLeft))).toEqual(["startle", "leave_left"]);
    const share = (mood: "wary" | "playful") => {
      const engine = new RuleEngine({ rng: seeded(3) });
      const where = new Roamer(DEFAULT_ROAM, () => 0, seeded(4));
      let n = 0;
      for (let i = 0; i < 400; i++) if (actions(engine.pick(loudNoise(1), stageOf("awake", 0, mood), where)).some((a) => a === "leave_left" || a === "leave_right")) n++;
      return n;
    };
    // (The table never repeats a variant twice in a row, which evens the odds out somewhat.)
    expect(share("wary")).toBeGreaterThan(1.5 * share("playful"));
  });

  it("nothing follows an exit (it would only bring the cat straight back)", () => {
    expect(actions(dropAfterExit([st("startle"), st("leave_right"), st("peek")]))).toEqual(["startle", "leave_right"]);
    expect(actions(dropAfterExit([st("away"), st("idle")]))).toEqual(["away"]);
    expect(actions(dropAfterExit([st("go_back"), st("look_around")]))).toEqual(["go_back", "look_around"]);
  });
});

describe("director: walking, leaving and coming back on its own", () => {
  it("nobody around: still during the quiet spell, then one unprompted move, rules only", async () => {
    const t = build();
    await run(t, DEFAULT_ROAM.quietMs);
    expect(t.beats).toHaveLength(0);
    // First move: half a gap (awake calm: 180-360 s) after the quiet spell.
    await run(t, 185_000);
    expect(t.beats).toHaveLength(1);
    const b = t.beats[0]!;
    expect(b.inReplyTo).toBeUndefined();
    expect(b.source).toBe("mock");
    expect(checkBeat(b)).toBeNull();
    expect(b.steps).toHaveLength(1);
  });

  it("over six quiet hours it walks now and then, never pacing, and always comes back from away", async () => {
    const t = build({ rng: seeded(11) });
    await run(t, 6 * 3600_000);
    const moves = t.beats.filter((_, i) => !t.notes[i]!.startsWith("back from away"));
    const returns = t.beats.filter((_, i) => t.notes[i]!.startsWith("back from away"));
    // Awake calm: a move every 3-6 minutes at home, every 1.5-3 minutes away from home (plus
    // playback), so 6 h holds roughly 60 to 130; never two moves within 90 s.
    expect(moves.length).toBeGreaterThan(40);
    expect(moves.length).toBeLessThan(150);
    for (let i = 1; i < moves.length; i++) expect(moves[i]!.ts - moves[i - 1]!.ts).toBeGreaterThanOrEqual(90_000);
    const all = t.beats.flatMap((b) => actions(b));
    for (const a of ["go_back", "go_home", "look_around"] as const) expect(all, a).toContain(a);
    expect(all.some((a) => a === "leave_left" || a === "leave_right")).toBe(true);
    // Every exit is followed by a return within the away time (awake: 2-4 min) plus playback and a tick.
    t.beats.forEach((b, i) => {
      if (!actions(b).some((a) => a === "leave_left" || a === "leave_right")) return;
      const next = t.beats[i + 1];
      if (!next) return;
      expect(isReturn(next.steps[0]!.action), JSON.stringify(actions(next))).toBe(true);
      expect(next.ts - b.ts).toBeLessThanOrEqual(AWAY_S.awake[1] * 1000 + expectedPlaybackMs(b) + 10_000);
    });
    expect(returns.length).toBeGreaterThan(0);
    for (const b of t.beats) expect(checkBeat(b)).toBeNull();
  });

  it("energy shapes how often it moves: lively more, drowsy little, asleep not at all", async () => {
    const count = async (schedule: string) => {
      const t = build({ schedule, rng: seeded(5) });
      await run(t, 4 * 3600_000);
      return t.beats.length;
    };
    const lively = await count("00:00 lively playful test");
    const awake = await count("00:00 awake calm test");
    const drowsy = await count("00:00 drowsy calm test");
    const asleep = await count("00:00 asleep sleepy test");
    expect(lively).toBeGreaterThan(awake);
    expect(awake).toBeGreaterThan(drowsy);
    expect(asleep).toBe(0);
  });

  it("someone around: the company rhythm instead of the alone one (details in company.test.ts)", async () => {
    // Until 2026-11-28 the cat did nothing unprompted while someone was around.
    const t = build();
    await t.director.handleEvent(personEntered(t.c.now(), 42));
    expect(t.beats).toHaveLength(1);
    await run(t, 5 * 60_000);
    const unprompted = t.beats.filter((b) => b.inReplyTo === undefined);
    // Moderate, just after the arrival: one every 45-90 s (plus playback; halved away from home).
    expect(unprompted.length).toBeGreaterThanOrEqual(2);
    expect(unprompted.length).toBeLessThanOrEqual(9);
    expect(t.notes.slice(1).every((n) => n.startsWith("company:") || n.startsWith("back from away"))).toBe(true);
    for (const b of unprompted) expect(b.source).toBe("mock");
    expect(t.director.someoneAround()).toBe(true);
  });

  it("ROAM=off: no wandering, but it still comes back from away on its own", async () => {
    const t = build({ roam: { enabled: false }, rng: () => 0.9, schedule: "00:00 awake wary test" });
    await t.director.handleEvent(loudNoise(t.c.now()));
    expect(actions(t.beats[0]!)).toEqual(["startle", "leave_right"]);
    await run(t, 3600_000);
    expect(t.beats).toHaveLength(2);
    expect(t.beats[1]!.steps[0]!.action).toBe("peek");
  });

  it("an unprompted move does not block the next arrival (no global cooldown from it)", async () => {
    const t = build({ rng: seeded(2) });
    await run(t, DEFAULT_ROAM.quietMs + 185_000);
    expect(t.beats).toHaveLength(1);
    t.director.beatDone(t.beats[0]!.id);
    await t.director.handleEvent(personEntered(t.c.now(), 9));
    expect(t.beats).toHaveLength(2);
    expect(t.beats[1]!.inReplyTo).toBe("person_entered");
  });
});

describe("director: frights, arrivals and the place", () => {
  it("a fright sends a wary cat out; it ignores other events while away and peeks back in later", async () => {
    const t = build({ rng: () => 0.9, schedule: "00:00 awake wary test" });
    await t.director.handleEvent(loudNoise(t.c.now()));
    expect(actions(t.beats[0]!)).toEqual(["startle", "leave_right"]);
    expect(t.director.roamer.place).toBe("away");
    expect(t.director.roamer.away?.reason).toBe("fright");
    t.c.advance(30_000);
    await t.director.handleEvent(doorbell(t.c.now()));
    expect(t.beats).toHaveLength(1);
    expect(t.director.status().lastSkipReason).toMatch(/cat away/);
    // Back within the fright's away time plus playback (and a 5 s tick).
    await run(t, FRIGHT_AWAY_S[1] * 1000 + expectedPlaybackMs(t.beats[0]!) - 30_000 + 5_000);
    expect(t.beats).toHaveLength(2);
    expect(t.beats[1]!.steps[0]).toMatchObject({ action: "peek", mood: "wary", lookAt: "viewer" });
    expect(t.director.roamer.place).toBe("right");
  });

  it("someone arriving while it is away: it comes back first, then greets them", async () => {
    const t = build({ rng: () => 0.9, schedule: "00:00 awake wary test" });
    await t.director.handleEvent(loudNoise(t.c.now()));
    t.c.advance(40_000);
    await t.director.handleEvent(personEntered(t.c.now(), 5));
    const b = t.beats[1]!;
    expect(isReturn(b.steps[0]!.action)).toBe(true);
    expect(b.steps.slice(1).some((s) => GREETINGS.includes(s.action))).toBe(true);
    expect(t.director.roamer.place).not.toBe("away");
  });

  it("someone arriving while it sits at the back: it comes home first", async () => {
    const t = build();
    t.director.roamer.place = "back";
    await t.director.handleEvent(personEntered(t.c.now(), 6));
    expect(t.beats[0]!.steps[0]).toMatchObject({ action: "go_home", lookAt: "viewer" });
    expect(t.director.roamer.place).toBe("home");
  });

  it("an arrival inside the repeat gates still fetches an away cat (summon, no second greeting)", async () => {
    const t = build({ rng: () => 0.9, schedule: "00:00 awake wary test" });
    await t.director.handleEvent(personEntered(t.c.now(), 5));
    t.c.advance(30_000);
    await t.director.handleEvent(loudNoise(t.c.now()));
    expect(t.director.roamer.place).toBe("away");
    t.c.advance(30_000);
    // Same person, a minute after the first greeting: the repeat gates would skip it.
    await t.director.handleEvent(personEntered(t.c.now(), 5));
    expect(t.beats).toHaveLength(3);
    expect(t.beats[2]!.steps).toHaveLength(1);
    expect(isReturn(t.beats[2]!.steps[0]!.action)).toBe(true);
  });
});

describe("director: the two sleep gaps", () => {
  const ASLEEP = "00:00 asleep sleepy test night";

  it("gap 1: an arrival inside the 12-minute, 2-minute and 25-second gates still wakes a sleeping cat", async () => {
    const t = build({ schedule: ASLEEP, rng: () => 0.1 });
    await t.director.handleEvent(personEntered(t.c.now(), 5));
    expect(t.beats[0]!.steps[0]!.action).toBe("wake");
    t.c.advance(30_000);
    // Everyone has gone: it curls up again (a rule beat, which starts the 25 s cooldown).
    await t.director.handleEvent({ type: "person_left", ts: t.c.now(), count: 0, personId: 6 });
    expect(actions(t.beats[1]!)).toEqual(["curl_sleep"]);
    t.c.advance(10_000);
    // The same person again, 40 s after their greeting and 10 s after the last beat: the
    // duplicate, person and global cooldown gates would all skip it. It still wakes (a summon,
    // without a second greeting).
    await t.director.handleEvent(personEntered(t.c.now(), 5));
    expect(t.beats).toHaveLength(3);
    expect(actions(t.beats[2]!)).toEqual(["wake"]);
    // Awake now: a repeat inside the gates is skipped as before.
    t.c.advance(5_000);
    await t.director.handleEvent(personEntered(t.c.now(), 5));
    expect(t.beats).toHaveLength(3);
  });

  it("gap 1: twelve minutes are not needed either: asleep again after the quiet spell, the same visitor wakes it", async () => {
    const t = build({ schedule: ASLEEP, rng: () => 0.1 });
    await t.director.handleEvent(personEntered(t.c.now(), 5));
    t.director.beatDone(t.beats[0]!.id);
    await run(t, 10.5 * 60_000);
    expect(actions(t.beats[1]!)).toEqual(["curl_sleep"]);
    // 10.5 minutes after the first greeting. The visitor never left, so the company repeat window
    // applies (3 minutes at the default level, not 12): a full greeting that opens with wake.
    await t.director.handleEvent(personEntered(t.c.now(), 5));
    expect(t.beats).toHaveLength(3);
    expect(t.beats[2]!.steps[0]!.action).toBe("wake");
    expect(t.beats[2]!.steps.length).toBeGreaterThan(1);
  });

  it("gap 1: a new person arriving within 25 s of the last beat gets a full greeting that opens with wake", async () => {
    const t = build({ schedule: ASLEEP, rng: () => 0.1 });
    // Nothing woke it; a departure puts it (back) to sleep and starts the global cooldown.
    await t.director.handleEvent({ type: "person_left", ts: t.c.now(), count: 0, personId: 1 });
    expect(actions(t.beats[0]!)).toEqual(["curl_sleep"]);
    t.c.advance(5_000);
    await t.director.handleEvent(personEntered(t.c.now(), 77));
    expect(t.beats).toHaveLength(2);
    expect(t.beats[1]!.steps[0]!.action).toBe("wake");
    expect(t.beats[1]!.steps.length).toBeGreaterThan(1);
  });

  it("gap 2: ten quiet minutes after waking it goes back to sleep with a curl_sleep beat", async () => {
    const t = build({ schedule: ASLEEP, rng: () => 0.1 });
    await t.director.handleEvent(personEntered(t.c.now(), 5));
    t.director.beatDone(t.beats[0]!.id);
    await run(t, 9 * 60_000);
    expect(t.beats).toHaveLength(1);
    await run(t, 70_000);
    expect(t.beats).toHaveLength(2);
    expect(actions(t.beats[1]!)).toEqual(["curl_sleep"]);
    expect(t.beats[1]!.inReplyTo).toBeUndefined();
    // Asleep again: the next arrival opens with wake.
    t.c.advance(5 * 60_000);
    await t.director.handleEvent(personEntered(t.c.now(), 8));
    expect(t.beats[2]!.steps[0]!.action).toBe("wake");
  });

  it("gap 2: woken while at the back, it walks home before curling up; bedtime does the same", async () => {
    const t = build({ schedule: ASLEEP, rng: () => 0.1 });
    t.director.roamer.place = "back";
    await t.director.roamTick();
    expect(actions(t.beats[0]!)).toEqual(["go_home", "curl_sleep"]);
    expect(t.director.roamer.place).toBe("home");
    await run(t, 30 * 60_000);
    expect(t.beats).toHaveLength(1);
  });
});

describe("validation, prompt, schema and playback know the new actions", () => {
  it("model output: every new action is accepted; steps after an exit are dropped as a repair", () => {
    for (const a of ["go_home", "go_left", "go_right", "go_back", "leave_left", "leave_right", "enter_left", "enter_right", "away", "float"] as const) {
      const r = validateSteps({ steps: [{ action: a, mood: "calm", lookAt: "away" }] });
      expect(r.ok, a).toBe(true);
    }
    const r = validateSteps({ steps: [st("startle"), st("leave_left"), st("acknowledge")] });
    expect(r.ok && actions(r.steps)).toEqual(["startle", "leave_left"]);
    expect(r.ok && r.repairs.join(" ")).toMatch(/after leave_left/);
    expect(validateSteps({ steps: [{ action: " Go_Back ", mood: "calm", lookAt: "away" }] }).ok).toBe(true);
    expect(validateSteps({ steps: [st("go_upstairs" as ActionId)] }).ok).toBe(false);
  });

  it("final check: accepts walks and entries, refuses a step after the cat has gone", () => {
    const beat = (steps: BeatStep[]): Beat => ({ id: "b", ts: 1, source: "rules", steps });
    expect(checkBeat(beat([st("enter_right"), st("acknowledge", "curious", "viewer")]))).toBeNull();
    expect(checkBeat(beat([st("float", "playful")]))).toBeNull();
    expect(checkBeat(beat([st("away")]))).toBeNull();
    expect(checkBeat(beat([st("away"), st("acknowledge")]))).toMatch(/gone/);
  });

  it("schema enum is the 22 actions; the prompt explains walking and says where the cat is", () => {
    const schema = buildBeatJsonSchema();
    expect(schema.properties.steps.items.properties.action.enum).toHaveLength(22);
    expect(ACTIONS).toHaveLength(22);
    const [system, user] = buildMessages({ event: personEntered(1), now: new Date(), stage: stageOf("awake"), place: "away", side: "left", recentBeats: [], characterSheet: "x" });
    for (const word of ["go_back", "leave_left", "enter_right", "float", "peek"]) expect(system!.content).toContain(word);
    expect(user!.content).toMatch(/The cat is away, gone through the left wall/);
    const [, home] = buildMessages({ event: personEntered(1), now: new Date(), stage: stageOf("awake"), recentBeats: [], characterSheet: "x" });
    expect(home!.content).toMatch(/The cat is sitting at home/);
  });

  it("playback: travels are reckoned at 5 to 10 s, and beat_done waits long enough for them", () => {
    for (const a of ["go_home", "go_left", "go_right", "go_back", "enter_left", "enter_right", "leave_left", "leave_right", "away"] as const) {
      expect(ACTION_MS[a], a).toBeGreaterThanOrEqual(5000);
      expect(ACTION_MS[a], a).toBeLessThanOrEqual(10_000);
    }
    const b: Beat = { id: "b", ts: 1, source: "rules", steps: [st("enter_left"), st("wake", "sleepy", "viewer"), st("acknowledge", "curious", "viewer")] };
    expect(beatDoneTimeoutMs(b)).toBeGreaterThan(2 * 10_000);
  });

  it("config: roaming is on by default and tunable from the environment", () => {
    expect(loadConfig({}).roam).toEqual(DEFAULT_ROAM);
    expect(loadConfig({ ROAM: "off", ROAM_QUIET_S: "60", ROAM_GAP_SCALE: "0.5", ROAM_AWAY_SCALE: "2" }).roam).toEqual({ enabled: false, quietMs: 60_000, gapScale: 0.5, awayScale: 2 });
    expect(() => loadConfig({ ROAM_GAP_SCALE: "0" })).toThrow();
  });
});

// Keep the type import used (PerceptionEvent documents what handleEvent takes).
export type { PerceptionEvent };
