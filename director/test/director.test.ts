import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Director } from "../src/director.ts";
import { UsageLedger } from "../src/ledger.ts";
import { createLogger } from "../src/log.ts";
import { MemoryLog } from "../src/memory.ts";
import { CerebrasClient } from "../src/modelClient.ts";
import type { FetchLike } from "../src/modelClient.ts";
import { EVENT_TYPES } from "../src/protocol.ts";
import type { Beat, DirectorStatus, PerceptionEvent, Stage } from "../src/protocol.ts";
import type { DirectorConfig } from "../src/config.ts";
import { parseStageSchedule } from "../src/stage.ts";
import { checkBeat } from "../src/validateBeat.ts";
import { GOOD_MODEL_JSON, cleanupTmp, clock, completion, doorbell, fakeModelServer, heard, makeTmpDir, personEntered, reply, testConfig, wave } from "./helpers.ts";

const KEY = "csk-director-test-key-abcdef";
const ALL_EVENTS = new Set<string>([...EVENT_TYPES, "idle"]);
let dir: string;
let server: Awaited<ReturnType<typeof fakeModelServer>>;

beforeEach(async () => {
  dir = makeTmpDir();
  server = await fakeModelServer(reply(200, completion(GOOD_MODEL_JSON)));
});
afterEach(async () => {
  await server.close();
  cleanupTmp(dir);
});

/** Gating off so each test controls exactly what it exercises. */
const noGating = { globalCooldownMs: 0, perPersonCooldownMs: 0, dedupWindowMs: 0, pendingMaxWaitMs: 0 };

/**
 * Live-mode tests let every event use the model (so the spending paths are exercised with any
 * event) unless a test passes its own `modelEvents`.
 */
function build(
  opts: { mode?: "mock" | "live"; config?: Partial<DirectorConfig>; limits?: Partial<DirectorConfig["limits"]>; gating?: Partial<DirectorConfig["gating"]>; now?: () => number; logLines?: string[] } = {},
) {
  const base = testConfig(dir);
  const config: DirectorConfig = {
    ...base,
    modelEvents: ALL_EVENTS,
    ...opts.config,
    mode: opts.mode ?? "live",
    limits: { ...base.limits, ...opts.limits },
    gating: { ...base.gating, ...noGating, ...opts.gating },
  };
  const now = opts.now ?? Date.now;
  const logger = opts.logLines ? createLogger({ secrets: [KEY], sink: (l) => opts.logLines!.push(l) }) : undefined;
  const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits: config.limits, now });
  const memory = new MemoryLog({ dir, retentionDays: 14, now });
  memory.init();
  const client =
    config.mode === "live"
      ? new CerebrasClient({ apiKey: KEY, fetch: globalThis.fetch as unknown as FetchLike, limits: config.limits, ledger, endpoint: server.url, now, ...(logger ? { logger } : {}) })
      : null;
  const director = new Director({ config, ledger, memory, client, characterSheet: "A shy ghost cat.", now, rng: () => 0.3, ...(logger ? { logger } : {}) });
  const beats: Beat[] = [];
  const statuses: DirectorStatus[] = [];
  const stages: Stage[] = [];
  director.onBeat((b) => beats.push(b));
  director.onStatus((s) => statuses.push(s));
  director.onStage((s) => stages.push(s));
  return { director, ledger, memory, beats, statuses, stages, config };
}

const lingering = (ts: number): PerceptionEvent => ({ type: "person_lingering", ts, seconds: 12, person: { id: 77, angleDeg: 0, facing: true } });

describe("director: modes and fallbacks", () => {
  it("mock mode: rule beat marked mock, no network, sensible status", async () => {
    const { director, beats } = build({ mode: "mock" });
    await director.handleEvent(personEntered(Date.now()));
    expect(beats).toHaveLength(1);
    expect(beats[0]!.source).toBe("mock");
    expect(beats[0]!.inReplyTo).toBe("person_entered");
    expect(checkBeat(beats[0]!)).toBeNull();
    expect(server.requests).toHaveLength(0);
    expect(director.status()).toEqual({
      mode: "mock",
      modelState: "off",
      modelNote: "mock mode: rule-based beats, no network",
      requestsToday: 0,
      requestsCap: 300,
      estimatedCostTodayUsd: 0,
      costCapUsd: 0.25,
      // 2026-11-28: the activity level, moderate by default.
      activity: "moderate",
    });
  });

  it("live mode: model beat, validated, with stage timing and usage in status", async () => {
    const { director, beats } = build();
    await director.handleEvent(wave(Date.now()));
    expect(beats).toHaveLength(1);
    const b = beats[0]!;
    expect(b.source).toBe("model");
    expect(b.steps).toEqual([
      { action: "paw_wave", mood: "playful", lookAt: "viewer" },
      { action: "head_tilt", mood: "curious", lookAt: "viewer", delayMs: 250 },
    ]);
    const s = director.status();
    expect(s.mode).toBe("live");
    expect(s.model).toBe("gpt-oss-120b");
    expect(s.modelState).toBe("ok");
    expect(s.modelNote).toBeUndefined();
    expect(s.requestsToday).toBe(1);
    expect(s.estimatedCostTodayUsd).toBeCloseTo((420 * 0.35 + 90 * 0.75) / 1e6, 6);
    expect(s.lastSkipReason).toBeUndefined();
  });

  it("the prompt sent includes the event, the stage, the time and the previous beats", async () => {
    const { director } = build();
    await director.handleEvent(doorbell(Date.now()));
    await director.handleEvent(wave(Date.now()));
    const user = JSON.parse(server.requests[1]!.body).messages[1].content as string;
    expect(user).toMatch(/Event: someone made a wave gesture/);
    expect(user).toMatch(/Stage: awake, calm \(test\)/);
    expect(user).toMatch(/Time: /);
    expect(user).toContain("- sound: paw_wave/playful > head_tilt/curious");
  });

  it("falls back to rules on a timeout", async () => {
    server.setHandler(() => {});
    const { director, beats } = build({ limits: { requestTimeoutMs: 250 } });
    await director.handleEvent(wave(Date.now()));
    expect(beats[0]!.source).toBe("rules");
    expect(beats[0]!.steps.map((s) => s.action)).toContain("paw_wave");
    expect(checkBeat(beats[0]!)).toBeNull();
    expect(director.lastBeatNote).toMatch(/^model failed: timeout/);
    expect(director.status().lastSkipReason).toBeUndefined();
    expect(director.status().modelState).toBe("ok");
  });

  it("falls back to rules on bad JSON and on an invalid (old-style) beat, never forwarding model output", async () => {
    server.setHandler(reply(200, completion("The cat waves happily.")));
    const { director, beats } = build();
    await director.handleEvent(doorbell(Date.now()));
    expect(beats[0]!.source).toBe("rules");
    expect(director.lastBeatNote).toMatch(/^model output rejected: content is not valid JSON/);

    server.setHandler(reply(200, completion(JSON.stringify({ steps: [{ character: "kid", action: "wave", say: "Woof", mood: "happy", lookAt: "viewer" }] }))));
    await director.handleEvent(wave(Date.now()));
    expect(beats[1]!.source).toBe("rules");
    expect(JSON.stringify(beats[1])).not.toMatch(/Woof|character|say/);
  });

  it("reports truncation when the output cap cut the JSON off", async () => {
    server.setHandler(reply(200, completion('{"steps":[{"action":"paw', { prompt_tokens: 400, completion_tokens: 200 }, "length")));
    const { director, beats } = build();
    await director.handleEvent(doorbell(Date.now()));
    expect(beats[0]!.source).toBe("rules");
    expect(director.lastBeatNote).toMatch(/cut off at 200 tokens/);
  });

  it("4xx: rule beat, then no more model calls until restart (modelState off)", async () => {
    server.setHandler(reply(401, JSON.stringify({ message: "Wrong API key" })));
    const { director, beats } = build();
    await director.handleEvent(doorbell(Date.now()));
    await director.handleEvent(wave(Date.now()));
    expect(beats.map((b) => b.source)).toEqual(["rules", "rules"]);
    expect(server.requests).toHaveLength(1);
    const s = director.status();
    expect(s.modelState).toBe("off");
    expect(s.modelNote).toMatch(/^HTTP 401 until restart \(HTTP 401: Wrong API key\)/);
    expect(s.lastSkipReason).toBeUndefined();
  });

  it("5xx: rule beat; three failures in a row pause the model", async () => {
    server.setHandler(reply(500, "boom"));
    const { director, beats } = build();
    const events: PerceptionEvent[] = [doorbell(Date.now()), wave(Date.now()), personEntered(Date.now()), { type: "sound", ts: Date.now(), label: "knock", confidence: 0.9 }];
    for (const e of events) await director.handleEvent(e);
    expect(beats.map((b) => b.source)).toEqual(["rules", "rules", "rules", "rules"]);
    expect(server.requests).toHaveLength(3);
    const s = director.status();
    expect(s.modelState).toBe("paused");
    expect(s.modelNote).toMatch(/^3 failures in a row, last: http_5xx; until \d\d:\d\d:\d\d$/);
    expect(director.lastBeatNote).toMatch(/^model paused/);
  });

  it("429: pauses the model for a minute, then it is ok again", async () => {
    server.setHandler(reply(429, JSON.stringify({ message: "Too many requests" })));
    const c = clock();
    const { director } = build({ now: c.now });
    await director.handleEvent(doorbell(c.now()));
    await director.handleEvent(wave(c.now()));
    expect(server.requests).toHaveLength(1);
    expect(director.status().modelState).toBe("paused");
    expect(director.status().modelNote).toMatch(/^HTTP 429 rate limited; until /);
    c.advance(61_000);
    expect(director.status().modelState).toBe("ok");
  });
});

describe("director: which events may use the model", () => {
  it("default MODEL_EVENTS (heard, person_lingering, gesture): other events are rules only, with no request", async () => {
    const { director, beats } = build({ config: { modelEvents: testConfig(dir).modelEvents } });
    await director.handleEvent(doorbell(Date.now()));
    await director.handleEvent(personEntered(Date.now()));
    expect(server.requests).toHaveLength(0);
    expect(beats.map((b) => b.source)).toEqual(["rules", "rules"]);
    await director.handleEvent(wave(Date.now()));
    await director.handleEvent(lingering(Date.now()));
    expect(server.requests).toHaveLength(2);
    expect(beats.map((b) => b.source)).toEqual(["rules", "rules", "model", "model"]);
    expect(director.lastBeatNote).toBeUndefined();
  });

  it("MODEL_EVENTS none: modelState off and everything is rules", async () => {
    const { director, beats } = build({ config: { modelEvents: new Set() } });
    await director.handleEvent(wave(Date.now()));
    expect(server.requests).toHaveLength(0);
    expect(beats[0]!.source).toBe("rules");
    expect(director.status()).toMatchObject({ modelState: "off", modelNote: "MODEL_EVENTS is none: rule-based beats only" });
  });
});

describe("director: heard phrases", () => {
  const PHRASE = "please do not log these words";

  it("phrase sending off (default): heard is handled by the rules like speech, and never reaches the model", async () => {
    const { director, beats } = build();
    await director.handleEvent(heard(Date.now(), PHRASE));
    expect(server.requests).toHaveLength(0);
    expect(beats[0]!.source).toBe("rules");
    expect(beats[0]!.inReplyTo).toBe("heard");
    expect(beats[0]!.steps.some((s) => s.action === "acknowledge" || s.action === "head_tilt")).toBe(true);
  });

  it("phrase sending on: the phrase goes to the model in the prompt", async () => {
    const { director, beats } = build({ config: { sendHeardTextToModel: true } });
    await director.handleEvent(heard(Date.now(), PHRASE));
    expect(server.requests).toHaveLength(1);
    expect(JSON.parse(server.requests[0]!.body).messages[1].content).toContain(`someone said: "${PHRASE}"`);
    expect(beats[0]!.source).toBe("model");
  });

  it("the phrase never appears in the memory log or any log line, whether beaten, skipped or failed", async () => {
    const logLines: string[] = [];
    // A hostile fake that echoes the request (and so the phrase) in its error body.
    server.setHandler((req, res) => {
      res.writeHead(400, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: `bad request: ${req.body}` }));
    });
    const c = clock();
    const { director, memory } = build({ config: { sendHeardTextToModel: true }, gating: { globalCooldownMs: 25_000 }, now: c.now, logLines });
    await director.handleEvent(heard(c.now(), PHRASE)); // model call fails with the echo
    c.advance(1000);
    await director.handleEvent(heard(c.now(), PHRASE)); // skipped: cooldown
    expect(server.requests).toHaveLength(1);
    const memoryText = fs.readFileSync(memory.filePath, "utf8");
    expect(memoryText).not.toContain("do not log");
    expect(memoryText).toContain(`"type":"heard","ts":${c.now() - 1000},"chars":${PHRASE.length}`);
    expect(logLines.length).toBeGreaterThan(0);
    expect(logLines.join("\n")).not.toContain("do not log");
    expect(logLines.join("\n")).toMatch(/details withheld/);
    expect(director.lastBeatNote ?? "").not.toContain("do not log");
    expect(JSON.stringify(director.status())).not.toContain("do not log");
  });
});

describe("director: stage", () => {
  const ASLEEP = parseStageSchedule("00:00 asleep sleepy test night");

  it("asleep: the first reaction to a person opens with wake (rules), the next does not", async () => {
    const c = clock();
    const { director, beats } = build({ mode: "mock", config: { stageRules: ASLEEP }, now: c.now });
    expect(director.stage()).toMatchObject({ energy: "asleep", mood: "sleepy", source: "rules" });
    await director.handleEvent(personEntered(c.now()));
    expect(beats[0]!.steps[0]).toMatchObject({ action: "wake", mood: "sleepy", delayMs: 800 });
    c.advance(30_000);
    await director.handleEvent(wave(c.now()));
    expect(beats[1]!.steps[0]!.action).not.toBe("wake");
    await director.handleEvent({ type: "person_left", ts: c.now(), count: 0, personId: 9 });
    expect(beats[2]!.steps.map((s) => s.action)).toEqual(["curl_sleep"]);
  });

  it("asleep: a model beat also opens with wake, and the prompt says so", async () => {
    const { director, beats } = build({ config: { stageRules: ASLEEP } });
    await director.handleEvent(wave(Date.now()));
    expect(JSON.parse(server.requests[0]!.body).messages[1].content).toMatch(/start with wake/);
    expect(beats[0]!.source).toBe("model");
    expect(beats[0]!.steps.map((s) => s.action)).toEqual(["wake", "paw_wave", "head_tilt"]);
  });

  it("announces stage changes and logs them to memory", async () => {
    const c = clock(new Date(2026, 10, 26, 16, 59).getTime());
    const rules = parseStageSchedule("08:00 awake calm daytime; 17:00 lively playful early evening");
    const { director, stages, memory } = build({ mode: "mock", config: { stageRules: rules }, now: c.now });
    director.tick();
    expect(stages).toHaveLength(0);
    c.set(new Date(2026, 10, 26, 17, 0, 30).getTime());
    director.tick();
    expect(stages).toHaveLength(1);
    expect(stages[0]).toMatchObject({ energy: "lively", mood: "playful", reason: "early evening", source: "rules" });
    const kinds = fs.readFileSync(memory.filePath, "utf8").trim().split("\n").map((l) => JSON.parse(l).kind);
    expect(kinds.filter((k) => k === "stage")).toHaveLength(2);
  });
});

describe("director: spending limits end to end", () => {
  it("daily request cap: stops calling, falls back to rules and says so in status", async () => {
    const { director, beats } = build({ limits: { maxRequestsPerDay: 2 } });
    for (let i = 0; i < 4; i++) await director.handleEvent(personEntered(Date.now()));
    expect(server.requests).toHaveLength(2);
    expect(beats.map((b) => b.source)).toEqual(["model", "model", "rules", "rules"]);
    const s = director.status();
    expect(s.requestsToday).toBe(2);
    expect(s.requestsCap).toBe(2);
    expect(s.modelState).toBe("limited");
    expect(s.modelNote).toBe("daily request cap reached (2/2); rule-based beats until tomorrow");
    expect(s.lastSkipReason).toBeUndefined();
    expect(director.lastBeatNote).toMatch(/^model skipped: daily request cap reached/);
  });

  it("per-minute cap: limited while the window is full, ok after it", async () => {
    const c = clock();
    const { director, beats } = build({ limits: { maxRequestsPerMinute: 1 }, now: c.now });
    expect(director.status().modelState).toBe("ok");
    await director.handleEvent(personEntered(c.now()));
    expect(director.status().modelState).toBe("limited");
    expect(director.status().modelNote).toBe("per-minute cap reached (1/min)");
    await director.handleEvent(personEntered(c.now()));
    expect(server.requests).toHaveLength(1);
    expect(beats[1]!.source).toBe("rules");
    c.advance(61_000);
    expect(director.status().modelState).toBe("ok");
  });

  it("daily budget: a budget smaller than one worst-case request means no calls at all", async () => {
    const { director, beats } = build({ limits: { dailyBudgetUsd: 0.0001 } });
    expect(director.status().modelState).toBe("limited");
    expect(director.status().modelNote).toMatch(/^daily budget reached .*rule-based beats until tomorrow$/);
    await director.handleEvent(personEntered(Date.now()));
    expect(server.requests).toHaveLength(0);
    expect(beats[0]!.source).toBe("rules");
  });

  it("daily budget is computed from returned usage at the configured prices", async () => {
    // The fake reports 1,000,000 output tokens per answer ($0.75 at list price) so the
    // arithmetic is visible: after two answers $1.50 is recorded, above the $1.40 budget, and
    // the third request is refused before it is sent.
    server.setHandler(reply(200, completion(GOOD_MODEL_JSON, { prompt_tokens: 0, completion_tokens: 1_000_000 })));
    const { director } = build({ limits: { dailyBudgetUsd: 1.4, maxOutputTokens: 200 } });
    for (let i = 0; i < 4; i++) await director.handleEvent(personEntered(Date.now()));
    expect(server.requests).toHaveLength(2);
    expect(director.status().estimatedCostTodayUsd).toBeCloseTo(1.5, 6);
  });

  it("limits persist across a restart", async () => {
    const first = build({ limits: { maxRequestsPerDay: 1 } });
    await first.director.handleEvent(personEntered(Date.now()));
    expect(server.requests).toHaveLength(1);
    await first.director.stop();
    const second = build({ limits: { maxRequestsPerDay: 1 } });
    expect(second.director.status().requestsToday).toBe(1);
    await second.director.handleEvent(personEntered(Date.now()));
    expect(server.requests).toHaveLength(1);
    expect(second.beats[0]!.source).toBe("rules");
    expect(fs.existsSync(path.join(dir, "usage.json"))).toBe(true);
  });

  it("the caps reset on the next local day", async () => {
    const c = clock(new Date(2026, 10, 26, 23, 59, 0).getTime());
    const { director, beats } = build({ limits: { maxRequestsPerDay: 1 }, now: c.now });
    await director.handleEvent(personEntered(c.now()));
    await director.handleEvent(personEntered(c.now()));
    expect(beats.map((b) => b.source)).toEqual(["model", "rules"]);
    expect(director.status().modelState).toBe("limited");
    c.set(new Date(2026, 10, 27, 0, 0, 5).getTime());
    expect(director.status().requestsToday).toBe(0);
    expect(director.status().modelState).toBe("ok");
    await director.handleEvent(personEntered(c.now()));
    expect(beats[2]!.source).toBe("model");
    expect(server.requests).toHaveLength(2);
  });
});

describe("director: gating and memory", () => {
  it("every skipped event records a lastSkipReason and announces it", async () => {
    const c = clock();
    const { director, beats, statuses } = build({ mode: "mock", gating: { globalCooldownMs: 25_000, pendingMaxWaitMs: 10_000 }, now: c.now });
    await director.handleEvent(personEntered(c.now()));
    c.advance(1000);
    await director.handleEvent(doorbell(c.now()));
    expect(beats).toHaveLength(1);
    // Someone is around, so the company cooldown of the default level (20 s, not 25 s) applies.
    expect(director.status().lastSkipReason).toMatch(/^cooldown \(sound, 19s left\)/);
    expect(statuses.at(-1)!.lastSkipReason).toMatch(/^cooldown/);
    await director.handleEvent({ type: "sound", ts: c.now(), label: "clap", confidence: 0.1 });
    expect(director.status().lastSkipReason).toMatch(/^low confidence/);
  });

  it("a newer event supersedes a pending one", async () => {
    const { director, beats } = build({ mode: "mock", gating: { globalCooldownMs: 400, pendingMaxWaitMs: 400 } });
    await director.handleEvent(personEntered(Date.now()));
    await new Promise((r) => setTimeout(r, 50));
    await director.handleEvent(doorbell(Date.now()));
    expect(director.pendingEvent?.type).toBe("sound");
    await director.handleEvent(wave(Date.now()));
    expect(director.pendingEvent?.type).toBe("gesture");
    expect(director.status().lastSkipReason).toMatch(/^superseded \(sound replaced by newer gesture\)/);
    await new Promise((r) => setTimeout(r, 500));
    expect(beats.map((b) => b.inReplyTo)).toEqual(["person_entered", "gesture"]);
  });

  it("a successful beat clears lastSkipReason", async () => {
    const c = clock();
    const { director } = build({ mode: "mock", gating: { globalCooldownMs: 25_000, pendingMaxWaitMs: 0 }, now: c.now });
    await director.handleEvent(personEntered(c.now()));
    c.advance(1000);
    await director.handleEvent(doorbell(c.now()));
    expect(director.status().lastSkipReason).toBeDefined();
    c.advance(30_000);
    await director.handleEvent(doorbell(c.now()));
    expect(director.status().lastSkipReason).toBeUndefined();
  });

  it("while perception is not ok, person_left is skipped with a reason; other events are unaffected", async () => {
    const { director, beats } = build({ mode: "mock" });
    const left = (): PerceptionEvent => ({ type: "person_left", ts: Date.now(), count: 0, personId: 41, visitSeconds: 30 });
    director.setPerceptionStatus({ state: "stalled", note: "no camera frames for 2 s" });
    await director.handleEvent(left());
    expect(beats).toHaveLength(0);
    expect(director.status().lastSkipReason).toBe("perception stalled (person_left ignored: no camera frames for 2 s)");
    director.setPerceptionStatus({ state: "starting" });
    await director.handleEvent(left());
    expect(director.status().lastSkipReason).toBe("perception starting (person_left ignored)");
    await director.handleEvent(wave(Date.now()));
    expect(beats.map((b) => b.inReplyTo)).toEqual(["gesture"]);
    director.setPerceptionStatus({ state: "ok" });
    await director.handleEvent(left());
    expect(beats.map((b) => b.inReplyTo)).toEqual(["gesture", "person_left"]);
  });

  it("no perception status (never sent, or cleared) behaves as before: person_left reacts", async () => {
    const { director, beats } = build({ mode: "mock" });
    expect(director.perceptionStatus).toBeUndefined();
    director.setPerceptionStatus({ state: "off" });
    director.setPerceptionStatus(undefined);
    await director.handleEvent({ type: "person_left", ts: Date.now(), count: 0, personId: 42 });
    expect(beats).toHaveLength(1);
  });

  it("beat_done for the last beat restarts the global cooldown from that moment", async () => {
    const c = clock();
    const { director, beats } = build({ mode: "mock", gating: { globalCooldownMs: 25_000 }, now: c.now });
    await director.handleEvent(personEntered(c.now()));
    c.advance(4_000);
    expect(director.cooldownRemainingMs()).toBe(21_000);
    expect(director.beatDone(beats[0]!.id)).toBe("accepted");
    expect(director.cooldownRemainingMs()).toBe(25_000);
    c.advance(1_000);
    expect(director.beatDone(beats[0]!.id)).toBe("unknown_beat");
    expect(director.cooldownRemainingMs()).toBe(24_000);
  });

  it("without beat_done (or with a wrong or late one) the cooldown runs from when the beat was sent", async () => {
    const c = clock();
    const { director, beats } = build({ mode: "mock", gating: { globalCooldownMs: 25_000 }, now: c.now });
    await director.handleEvent(personEntered(c.now()));
    c.advance(5_000);
    expect(director.beatDone("some-other-beat")).toBe("unknown_beat");
    expect(director.cooldownRemainingMs()).toBe(20_000);
    c.advance(60_000); // beyond any beat_done timeout (capped at 60 s)
    expect(director.beatDone(beats[0]!.id)).toBe("too_late");
    expect(director.cooldownRemainingMs()).toBe(0);
    await director.handleEvent(doorbell(c.now()));
    expect(beats).toHaveLength(2);
  });

  it("writes the stage, events and beats to the JSON-lines memory log", async () => {
    const { director, memory } = build({ mode: "mock" });
    await director.handleEvent(personEntered(Date.now()));
    const lines = fs.readFileSync(memory.filePath, "utf8").trim().split("\n").map((l) => JSON.parse(l));
    expect(lines.map((l) => l.kind)).toEqual(["stage", "event", "beat"]);
    expect(lines[1].decision).toBe("beat");
    expect(lines[2].beat.source).toBe("mock");
  });

  it("unprompted beats (when enabled) have no inReplyTo and use the rules", async () => {
    const c = clock();
    const { director, beats } = build({ mode: "mock", config: { idleBanterMinutes: 20 }, gating: { globalCooldownMs: 25_000 }, now: c.now });
    await director.idleTick();
    expect(beats).toHaveLength(0);
    c.advance(21 * 60_000);
    await director.idleTick();
    expect(beats).toHaveLength(1);
    expect(beats[0]!.inReplyTo).toBeUndefined();
  });
});
