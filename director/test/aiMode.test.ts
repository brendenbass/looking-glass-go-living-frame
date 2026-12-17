/**
 * AI mode (the frame start, `npm run start:frame`): AI-ready, AI off.
 *
 * The rule that matters most: with AI mode off the director makes NO request of any kind to the
 * model service, including at start. These tests fail if the model client's complete() is
 * called, if fetch is called, or if any TCP connection or DNS lookup is attempted, while AI mode
 * is off. AI mode on is exercised only against a fake model server on 127.0.0.1 (and setup.ts
 * blocks every other host).
 */
import dns from "node:dns";
import fs from "node:fs";
import net from "node:net";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { WebSocket } from "ws";
import { createApp } from "../src/app.ts";
import type { App } from "../src/app.ts";
import { DEFAULT_GATING } from "../src/config.ts";
import type { DirectorConfig } from "../src/config.ts";
import { Director } from "../src/director.ts";
import { UsageLedger } from "../src/ledger.ts";
import { silentLogger } from "../src/log.ts";
import { MemoryLog } from "../src/memory.ts";
import { CerebrasClient } from "../src/modelClient.ts";
import type { FetchLike } from "../src/modelClient.ts";
import { buildMessages, buildRequestBody } from "../src/prompt.ts";
import { EVENT_TYPES } from "../src/protocol.ts";
import { DEFAULT_ROAM } from "../src/roam.ts";
import type { Beat, DirectorStatus, PerceptionEvent, WireMessage } from "../src/protocol.ts";
import { parseStageSchedule } from "../src/stage.ts";
import { DEFAULT_ENV_FILE, parseDirectorArgs, resolveStartup } from "../src/startup.ts";
import { parseIncomingFrame } from "../src/validateEvent.ts";
import { GOOD_MODEL_JSON, cleanupTmp, clock, completion, doorbell, fakeModelServer, heard, loudNoise, makeTmpDir, personEntered, reply, stageOf, testConfig, wave } from "./helpers.ts";

const KEY = "csk-made-up-test-key-not-real-000";
const ALL_EVENTS = new Set<string>([...EVENT_TYPES, "idle"]);
const noGating = { globalCooldownMs: 0, perPersonCooldownMs: 0, dedupWindowMs: 0, pendingMaxWaitMs: 0 };

let dir: string;
beforeEach(() => {
  dir = makeTmpDir();
});
afterEach(() => {
  vi.restoreAllMocks();
  cleanupTmp(dir);
});

/** mulberry32, so two runs see the same random choices. */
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

/** Loopback names: the director's own server resolves "127.0.0.1" when it starts listening. */
const LOOPBACK = new Set(["127.0.0.1", "::1", "localhost"]);

/**
 * Trips on anything that could reach the model service: the client's complete(), fetch, a TCP
 * connection (every HTTP, HTTPS, TLS and undici connection goes through net.Socket#connect) and
 * any DNS lookup of a name that is not loopback.
 */
function networkTripwires() {
  const complete = vi.spyOn(CerebrasClient.prototype, "complete");
  const fetchSpy = vi.spyOn(globalThis, "fetch");
  const connect = vi.spyOn(net.Socket.prototype, "connect");
  const lookup = vi.spyOn(dns, "lookup");
  const lookupP = vi.spyOn(dns.promises, "lookup");
  const remoteLookups = () => [...lookup.mock.calls, ...lookupP.mock.calls].filter((args) => !LOOPBACK.has(String(args[0]))).length;
  return {
    complete,
    fetchSpy,
    connect,
    remoteLookups,
    total: () => complete.mock.calls.length + fetchSpy.mock.calls.length + connect.mock.calls.length + remoteLookups(),
  };
}

/** A fetch that records and refuses every call: if it is ever called, the test fails. */
function refusingFetch() {
  const calls: string[] = [];
  const f: FetchLike = async (url) => {
    calls.push(url);
    throw new Error("network attempted while it must not be");
  };
  return { f, calls };
}

function frameDirector(opts: { key?: boolean; fetch?: FetchLike; endpoint?: string; config?: Partial<DirectorConfig>; now?: () => number; rng?: () => number } = {}) {
  const base = testConfig(dir, { mode: "frame", modelEvents: ALL_EVENTS, ...opts.config });
  const config: DirectorConfig = { ...base, gating: { ...base.gating, ...noGating, ...opts.config?.gating } };
  const now = opts.now ?? Date.now;
  const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits: config.limits, now });
  const memory = new MemoryLog({ dir, retentionDays: 14, now });
  memory.init();
  const client =
    opts.key === false
      ? null
      : new CerebrasClient({ apiKey: KEY, fetch: opts.fetch ?? (globalThis.fetch as unknown as FetchLike), limits: config.limits, ledger, now, ...(opts.endpoint ? { endpoint: opts.endpoint } : {}) });
  const director = new Director({ config, ledger, memory, client, characterSheet: "A shy ghost cat.", now, rng: opts.rng ?? (() => 0.3) });
  const beats: Beat[] = [];
  const statuses: DirectorStatus[] = [];
  director.onBeat((b) => beats.push(b));
  director.onStatus((s) => statuses.push(s));
  return { director, ledger, memory, beats, statuses, config };
}

const lingering = (ts: number): PerceptionEvent => ({ type: "person_lingering", ts, seconds: 12, person: { id: 77, angleDeg: 0, facing: true } });

describe("AI mode off: no request of any kind to the model service", () => {
  it("at start: making the app in the frame start with a key sends nothing, and status says AI is off but available", async () => {
    const trip = networkTripwires();
    const refuse = refusingFetch();
    const app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger, apiKey: KEY, fetch: refuse.f });
    try {
      await new Promise((r) => setTimeout(r, 50));
      const s = app.director.status();
      expect(s).toMatchObject({ mode: "mock", modelState: "off", modelNote: "AI mode is off: rule-based beats, no network", aiMode: false, aiAvailable: true, requestsToday: 0 });
      expect(s.model).toBeUndefined();
      expect(app.director.aiActive()).toBe(false);
    } finally {
      await app.shutdown();
    }
    expect(refuse.calls).toEqual([]);
    expect(trip.total()).toBe(0);
    expect(fs.existsSync(path.join(dir, "usage.json"))).toBe(false);
  });

  it("an hour of simulated events, roaming and idle beats, every event type allowed to use the model: zero requests", async () => {
    const c = clock();
    const trip = networkTripwires();
    const refuse = refusingFetch();
    const { director, beats, ledger } = frameDirector({
      fetch: refuse.f,
      now: c.now,
      rng: seeded(11),
      config: {
        idleBanterMinutes: 1,
        sendHeardTextToModel: true,
        roam: { ...DEFAULT_ROAM, quietMs: 30_000, gapScale: 0.2 },
        gating: { ...DEFAULT_GATING, pendingMaxWaitMs: 0 },
      },
    });
    const makers: ((ts: number) => PerceptionEvent)[] = [
      (ts) => personEntered(ts),
      (ts) => wave(ts),
      lingering,
      (ts) => heard(ts, "hello there"),
      doorbell,
      loudNoise,
      (ts) => ({ type: "person_left", ts, count: 0, personId: 3 }),
      (ts) => ({ type: "person_approaching", ts, person: { id: 9, angleDeg: 4, facing: true } }),
      (ts) => ({ type: "object_seen", ts, label: "mug", confidence: 0.9 }),
      (ts) => ({ type: "ambient", ts, kind: "weather", value: "rain" }),
    ];
    let n = 0;
    for (let t = 0; t < 3600; t += 5) {
      if (t % 45 === 0 && t < 1800) await director.handleEvent(makers[n++ % makers.length]!(c.now()));
      await director.roamTick();
      if (t % 30 === 0) await director.idleTick();
      director.tick();
      const last = beats.at(-1);
      if (last) director.beatDone(last.id);
      c.advance(5_000);
    }
    expect(beats.length).toBeGreaterThan(20);
    expect(beats.some((b) => b.inReplyTo === undefined)).toBe(true); // unprompted moves happened
    expect(new Set(beats.map((b) => b.source))).toEqual(new Set(["rules"]));
    expect(refuse.calls).toEqual([]);
    expect(trip.complete).not.toHaveBeenCalled();
    expect(trip.total()).toBe(0);
    expect(ledger.today().requests).toBe(0);
    expect(director.status()).toMatchObject({ modelState: "off", aiMode: false, requestsToday: 0 });
  });

  it("with AI off the beats are the mock director's beats, step for step; only the source differs (rules, not mock)", async () => {
    const run = async (mode: "mock" | "frame") => {
      const c = clock();
      const base = testConfig(dir, { mode, modelEvents: ALL_EVENTS, roam: { ...DEFAULT_ROAM, quietMs: 30_000 } });
      const config: DirectorConfig = { ...base, gating: { ...DEFAULT_GATING, pendingMaxWaitMs: 0 } };
      const ledger = new UsageLedger({ filePath: path.join(dir, `${mode}-usage.json`), limits: config.limits, now: c.now });
      const memory = new MemoryLog({ dir: path.join(dir, mode), retentionDays: 14, now: c.now });
      memory.init();
      const client = mode === "frame" ? new CerebrasClient({ apiKey: KEY, fetch: refusingFetch().f, limits: config.limits, ledger, now: c.now }) : null;
      const d = new Director({ config, ledger, memory, client, characterSheet: "A shy ghost cat.", now: c.now, rng: seeded(5) });
      const beats: Beat[] = [];
      d.onBeat((b) => beats.push(b));
      const left = (ts: number): PerceptionEvent => ({ type: "person_left", ts, count: 0, personId: 5 });
      const events = [personEntered, wave, lingering, doorbell, loudNoise, left];
      for (let t = 0; t < 2400; t += 5) {
        if (t % 60 === 0 && t < 360) await d.handleEvent(events[(t / 60) % events.length]!(c.now(), 5));
        await d.roamTick();
        const last = beats.at(-1);
        if (last) d.beatDone(last.id);
        c.advance(5_000);
      }
      return beats;
    };
    const mock = await run("mock");
    const frame = await run("frame");
    expect(mock.length).toBeGreaterThan(8);
    expect(mock.some((b) => b.inReplyTo === undefined)).toBe(true); // roaming is compared too
    expect(frame.map((b) => [b.inReplyTo, b.steps])).toEqual(mock.map((b) => [b.inReplyTo, b.steps]));
    expect(new Set(mock.map((b) => b.source))).toEqual(new Set(["mock"]));
    expect(new Set(frame.map((b) => b.source))).toEqual(new Set(["rules"]));
  });
});

describe("AI mode on and off", () => {
  let server: Awaited<ReturnType<typeof fakeModelServer>>;
  beforeEach(async () => {
    server = await fakeModelServer(reply(200, completion(GOOD_MODEL_JSON)));
  });
  afterEach(async () => {
    await server.close();
  });

  it("on: behaves as live mode (model beats, status live with the model); off: stops requests at once", async () => {
    // The same tripwires as the "off" tests: here they must see the requests (so they are not blind).
    const trip = networkTripwires();
    const { director, beats, statuses } = frameDirector({ endpoint: server.url });
    await director.handleEvent(wave(Date.now()));
    expect(server.requests).toHaveLength(0);
    expect(trip.total()).toBe(0);
    expect(director.setAiMode(true)).toEqual({ ok: true, changed: true });
    expect(statuses.at(-1)).toMatchObject({ mode: "live", model: "gpt-oss-120b", modelState: "ok", aiMode: true, aiAvailable: true });
    await director.handleEvent(wave(Date.now()));
    await director.handleEvent(lingering(Date.now()));
    expect(server.requests).toHaveLength(2);
    expect(beats.map((b) => b.source)).toEqual(["rules", "model", "model"]);
    expect(trip.complete).toHaveBeenCalledTimes(2);
    expect(trip.fetchSpy).toHaveBeenCalledTimes(2);
    expect(trip.connect.mock.calls.length).toBeGreaterThan(0);
    expect(director.setAiMode(false)).toEqual({ ok: true, changed: true });
    expect(statuses.at(-1)).toMatchObject({ mode: "mock", modelState: "off", aiMode: false, aiAvailable: true });
    expect(statuses.at(-1)!.model).toBeUndefined();
    const before = trip.total();
    for (let i = 0; i < 5; i++) await director.handleEvent(wave(Date.now()));
    expect(server.requests).toHaveLength(2);
    expect(trip.total()).toBe(before);
    expect(beats.slice(3).every((b) => b.source === "rules")).toBe(true);
    // Asking for the state it is already in succeeds without a change.
    expect(director.setAiMode(false)).toEqual({ ok: true, changed: false });
  });

  it("off while a request is in flight: it is dropped, its answer is not used, and nothing is retried", async () => {
    server.setHandler(() => {
      /* never answers */
    });
    const { director, beats } = frameDirector({ endpoint: server.url, config: { limits: { ...testConfig(dir).limits, requestTimeoutMs: 10_000 } } });
    director.setAiMode(true);
    const started = Date.now();
    const pending = director.handleEvent(wave(Date.now()));
    for (let i = 0; i < 200 && server.requests.length === 0; i++) await new Promise((r) => setTimeout(r, 10));
    expect(server.requests).toHaveLength(1);
    director.setAiMode(false);
    await pending;
    expect(Date.now() - started).toBeLessThan(2000);
    expect(beats).toHaveLength(1);
    expect(beats[0]!.source).toBe("rules");
    expect(director.lastBeatNote).toMatch(/AI mode switched off during the request/);
    await new Promise((r) => setTimeout(r, 100));
    expect(server.requests).toHaveLength(1);
    expect(director.status()).toMatchObject({ aiMode: false, modelState: "off" });
  });

  it("the daily limits still hold while on, and the switch stays on when a limit is reached", async () => {
    const { director, beats } = frameDirector({ endpoint: server.url, config: { limits: { ...testConfig(dir).limits, maxRequestsPerDay: 2 } } });
    director.setAiMode(true);
    for (let i = 0; i < 4; i++) await director.handleEvent(personEntered(Date.now()));
    expect(server.requests).toHaveLength(2);
    expect(beats.map((b) => b.source)).toEqual(["model", "model", "rules", "rules"]);
    expect(director.status()).toMatchObject({
      aiMode: true,
      modelState: "limited",
      modelNote: "daily request cap reached (2/2); rule-based beats until tomorrow",
      requestsToday: 2,
    });
  });

  it("the budget limit holds while on: a budget below one worst-case request means no calls", async () => {
    const { director, beats } = frameDirector({ endpoint: server.url, config: { limits: { ...testConfig(dir).limits, dailyBudgetUsd: 0.0001 } } });
    director.setAiMode(true);
    expect(director.status().modelState).toBe("limited");
    await director.handleEvent(wave(Date.now()));
    expect(server.requests).toHaveLength(0);
    expect(beats[0]!.source).toBe("rules");
  });

  it("the client asks again before its one retry: switching off after a network error stops the retry", async () => {
    const { director } = frameDirector({ endpoint: server.url });
    let calls = 0;
    const L = testConfig(dir).limits;
    const ledger = new UsageLedger({ filePath: path.join(dir, "u2.json"), limits: L });
    let allowed = true;
    const client = new CerebrasClient({
      apiKey: KEY,
      limits: L,
      ledger,
      endpoint: server.url,
      fetch: async () => {
        calls++;
        allowed = false; // AI mode goes off while the first attempt is failing
        throw Object.assign(new TypeError("socket hang up"), { cause: { code: "ECONNRESET" } });
      },
    });
    const body = buildRequestBody(buildMessages({ event: undefined, now: new Date(), stage: stageOf("awake"), recentBeats: [], characterSheet: "x" }), { maxOutputTokens: 200, reasoningFormat: "hidden" });
    const res = await client.complete(body, { mayStart: () => allowed });
    expect(calls).toBe(1);
    expect(res).toMatchObject({ ok: false, kind: "cancelled", attempts: 1 });
    expect(await client.complete(body, { mayStart: () => false })).toMatchObject({ ok: false, kind: "cancelled", attempts: 0 });
    expect(calls).toBe(1);
    expect(director.aiActive()).toBe(false);
  });

  it("without a key: the frame start still runs, AI mode cannot be switched on, with a plain reason", async () => {
    const { director, beats } = frameDirector({ key: false });
    expect(director.status()).toMatchObject({ aiMode: false, aiAvailable: false, modelState: "off", modelNote: "AI mode is off and cannot be switched on (no API key): rule-based beats, no network" });
    const r = director.setAiMode(true);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/no CEREBRAS_API_KEY was found/);
    expect(director.status()).toMatchObject({ aiMode: false, aiAvailable: false });
    await director.handleEvent(wave(Date.now()));
    expect(beats[0]!.source).toBe("rules");
    expect(director.setAiMode(false)).toEqual({ ok: true, changed: false });
  });

  it("mock and live starts are unchanged and cannot be switched: mock refuses on, live refuses off", () => {
    const base = testConfig(dir);
    const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits: base.limits });
    const memory = new MemoryLog({ dir, retentionDays: 14 });
    memory.init();
    const mock = new Director({ config: base, ledger, memory, client: null, characterSheet: "x" });
    expect(mock.status().aiMode).toBeUndefined();
    expect(mock.status().aiAvailable).toBeUndefined();
    expect(mock.setAiMode(true)).toMatchObject({ ok: false, reason: expect.stringMatching(/mock mode/) });
    expect(mock.setAiMode(false)).toEqual({ ok: true, changed: false });
    const client = new CerebrasClient({ apiKey: KEY, fetch: refusingFetch().f, limits: base.limits, ledger, endpoint: server.url });
    const live = new Director({ config: { ...base, mode: "live" }, ledger, memory, client, characterSheet: "x" });
    expect(live.status()).toMatchObject({ mode: "live", aiMode: true, aiAvailable: false });
    expect(live.setAiMode(false)).toMatchObject({ ok: false, reason: expect.stringMatching(/live mode/) });
    expect(live.setAiMode(true)).toEqual({ ok: true, changed: false });
  });
});

describe("AI mode over the WebSocket: only a local tool may switch it", () => {
  let app: App;
  let server: Awaited<ReturnType<typeof fakeModelServer>>;
  beforeEach(async () => {
    server = await fakeModelServer(reply(200, completion(GOOD_MODEL_JSON)));
  });
  afterEach(async () => {
    await app?.shutdown();
    await server.close();
  });

  function connect(port: number, headers: Record<string, string> = {}) {
    const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers });
    const received: WireMessage[] = [];
    ws.on("message", (d) => received.push(JSON.parse(d.toString()) as WireMessage));
    const opened = new Promise<void>((res, rej) => {
      ws.once("open", () => res());
      ws.once("error", rej);
    });
    const next = async (pred: (m: WireMessage) => boolean, timeoutMs = 2000): Promise<WireMessage> => {
      const end = Date.now() + timeoutMs;
      for (;;) {
        const i = received.findIndex(pred);
        if (i >= 0) return received.splice(i, 1)[0]!;
        if (Date.now() > end) throw new Error("timed out waiting for a message");
        await new Promise((r) => setTimeout(r, 10));
      }
    };
    const command = (on: boolean) => ws.send(JSON.stringify({ kind: "command", command: { type: "ai", on } }));
    return { ws, received, opened, next, command };
  }

  it("refuses a command with no hello, from a page, and from a browser that claims to be a tool; nothing changes", async () => {
    app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger, apiKey: KEY, modelEndpoint: server.url });
    const none = connect(app.server.port);
    const page = connect(app.server.port);
    const browserTool = connect(app.server.port, { Origin: "http://localhost:5173" });
    await Promise.all([none.opened, page.opened, browserTool.opened]);
    none.command(true);
    expect(await none.next((m) => m.kind === "error")).toMatchObject({ code: "not_a_tool" });
    page.ws.send(JSON.stringify({ kind: "hello", protocol: 4, role: "page" }));
    page.command(true);
    expect(await page.next((m) => m.kind === "error")).toMatchObject({ code: "not_a_tool" });
    browserTool.ws.send(JSON.stringify({ kind: "hello", protocol: 4, role: "tool" }));
    browserTool.command(true);
    expect(await browserTool.next((m) => m.kind === "error")).toMatchObject({ code: "not_a_tool", message: expect.stringMatching(/browser pages cannot send commands/) });
    expect(app.director.status()).toMatchObject({ aiMode: false });
    for (const c of [none, page, browserTool]) c.ws.close();
    expect(server.requests).toHaveLength(0);
  });

  it("a tool switches it on and off; every change is followed by a status that shows it, to the tool and to pages", async () => {
    app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger, apiKey: KEY, modelEndpoint: server.url });
    const tool = connect(app.server.port);
    const page = connect(app.server.port);
    await Promise.all([tool.opened, page.opened]);
    const first = await tool.next((m) => m.kind === "status");
    expect(first.kind === "status" && first.status).toMatchObject({ aiMode: false, aiAvailable: true });
    await page.next((m) => m.kind === "status");
    tool.ws.send(JSON.stringify({ kind: "hello", protocol: 4, role: "tool" }));
    tool.command(true);
    const on = await tool.next((m) => m.kind === "status" && m.status.aiMode === true);
    expect(on.kind === "status" && on.status).toMatchObject({ mode: "live", aiAvailable: true });
    expect(await page.next((m) => m.kind === "status" && m.status.aiMode === true)).toBeTruthy();
    tool.command(false);
    expect(await tool.next((m) => m.kind === "status" && m.status.aiMode === false)).toBeTruthy();
    expect(await page.next((m) => m.kind === "status" && m.status.aiMode === false)).toBeTruthy();
    // Asking for the current state again still gets a status back (the HomeKit service waits for it).
    tool.received.length = 0;
    tool.command(false);
    expect(await tool.next((m) => m.kind === "status" && m.status.aiMode === false)).toBeTruthy();
    expect(tool.received.some((m) => m.kind === "error")).toBe(false);
    tool.ws.close();
    page.ws.close();
    expect(server.requests).toHaveLength(0);
  });

  it("without a key, a tool asking for on gets ai_unavailable with a plain reason, then the unchanged status", async () => {
    app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger });
    const tool = connect(app.server.port);
    await tool.opened;
    tool.ws.send(JSON.stringify({ kind: "hello", protocol: 4, role: "tool" }));
    tool.command(true);
    const err = await tool.next((m) => m.kind === "error");
    expect(err).toMatchObject({ code: "ai_unavailable", message: expect.stringMatching(/no CEREBRAS_API_KEY/) });
    await tool.next((m) => m.kind === "status");
    const s = await tool.next((m) => m.kind === "status");
    expect(s.kind === "status" && s.status).toMatchObject({ aiMode: false, aiAvailable: false });
    tool.ws.close();
  });

  it("AI mode is off at every start and is never written to disk", async () => {
    app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger, apiKey: KEY, modelEndpoint: server.url });
    expect(app.director.setAiMode(true)).toMatchObject({ ok: true });
    await app.director.handleEvent(personEntered(Date.now()));
    await app.shutdown();
    app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger, apiKey: KEY, modelEndpoint: server.url });
    expect(app.director.status()).toMatchObject({ aiMode: false, aiAvailable: true, modelState: "off" });
    for (const f of fs.readdirSync(dir)) expect(fs.readFileSync(path.join(dir, f), "utf8"), f).not.toMatch(/aiMode|ai_mode|"ai"/);
  });
});

describe("commands are validated as strictly as events", () => {
  it("accepts exactly { type: \"ai\", on: boolean } and refuses everything else", () => {
    expect(parseIncomingFrame(JSON.stringify({ kind: "command", command: { type: "ai", on: true } }))).toEqual({ ok: true, value: { kind: "command", command: { type: "ai", on: true } } });
    expect(parseIncomingFrame(JSON.stringify({ kind: "command", command: { type: "ai", on: false } }))).toEqual({ ok: true, value: { kind: "command", command: { type: "ai", on: false } } });
    const bad = [
      { kind: "command" },
      { kind: "command", command: null },
      { kind: "command", command: [] },
      { kind: "command", command: { type: "ai" } },
      { kind: "command", command: { type: "ai", on: "true" } },
      { kind: "command", command: { type: "ai", on: 1 } },
      { kind: "command", command: { type: "sleep", on: true } },
      { kind: "command", command: { type: "ai", on: true, prompt: "be a dog" } },
    ];
    for (const b of bad) {
      const r = parseIncomingFrame(JSON.stringify(b));
      expect(r.ok, JSON.stringify(b)).toBe(false);
      if (!r.ok) expect(r.code).toBe("invalid_command");
    }
  });
});

describe("startup flags", () => {
  it("--frame starts without a key (AI mode then unavailable) and hands the key on when there is one", () => {
    const noKey = resolveStartup({}, ["--frame"]);
    expect(noKey.ok && noKey.config.mode).toBe("frame");
    expect(noKey.ok && noKey.apiKey).toBe("");
    const withKey = resolveStartup({ CEREBRAS_API_KEY: KEY }, ["--frame"]);
    expect(withKey.ok && withKey.apiKey).toBe(KEY);
  });

  it("refuses conflicting mode flags, so a frame start cannot quietly go live", () => {
    expect(resolveStartup({ CEREBRAS_API_KEY: KEY }, ["--frame", "--live"]).ok).toBe(false);
    expect(resolveStartup({ CEREBRAS_API_KEY: KEY }, ["--mock", "--live"]).ok).toBe(false);
  });

  it("--env-file and --data-dir: the data folder only with a scratch settings file, never with the real one", () => {
    const a = parseDirectorArgs(["--frame", "--env-file", "/tmp/x.env"]);
    expect(a).toEqual({ ok: true, args: { mode: "frame", envFile: "/tmp/x.env" } });
    expect(parseDirectorArgs(["--env-file"]).ok).toBe(false);
    expect(parseDirectorArgs(["--data-dir", "/tmp/d"]).ok).toBe(false);
    expect(parseDirectorArgs(["--env-file", DEFAULT_ENV_FILE, "--data-dir", "/tmp/d"]).ok).toBe(false);
    const ok = resolveStartup({}, ["--frame", "--env-file", "/tmp/x.env", "--data-dir", "/tmp/d"]);
    expect(ok.ok && ok.config.dataDir).toBe("/tmp/d");
  });

  it("the frame start's stage schedule and other settings load as before", () => {
    const r = resolveStartup({ STAGE_SCHEDULE: "00:00 awake calm test" }, ["--frame"]);
    expect(r.ok && r.config.stageRules).toEqual(parseStageSchedule("00:00 awake calm test"));
  });
});
