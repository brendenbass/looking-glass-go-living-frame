/**
 * The activity level as a setting: the `activity` command (local tools only), `activity` in the
 * status, kept across restarts in the data folder (an odd file means moderate), and unprompted
 * company moves never calling the paid model.
 */
import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { ACTIVITY_FILE, readActivityLevel, writeActivityLevel } from "../src/activity.ts";
import { createApp } from "../src/app.ts";
import type { App } from "../src/app.ts";
import { DEFAULT_GATING, DEFAULT_MODEL_EVENTS } from "../src/config.ts";
import { createLogger, silentLogger } from "../src/log.ts";
import { CerebrasClient } from "../src/modelClient.ts";
import type { FetchLike } from "../src/modelClient.ts";
import { UsageLedger } from "../src/ledger.ts";
import type { PerceptionEvent, WireMessage } from "../src/protocol.ts";
import { parseIncomingFrame } from "../src/validateEvent.ts";
import { GOOD_MODEL_JSON, cleanupTmp, completion, makeTmpDir, testConfig } from "./helpers.ts";
import { buildReplay, runReplay } from "./replay.ts";

const KEY = "csk-made-up-test-key-not-real-111";
let dir: string;
let app: App | undefined;
beforeEach(() => {
  dir = makeTmpDir();
});
afterEach(async () => {
  await app?.shutdown();
  app = undefined;
  cleanupTmp(dir);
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
  const hello = (role: "page" | "tool") => ws.send(JSON.stringify({ kind: "hello", protocol: 4, role }));
  const setLevel = (level: string) => ws.send(JSON.stringify({ kind: "command", command: { type: "activity", level } }));
  return { ws, received, opened, next, hello, setLevel };
}

const isStatus = (pred: (s: Extract<WireMessage, { kind: "status" }>["status"]) => boolean) => (m: WireMessage) => m.kind === "status" && pred(m.status);

describe("the activity command is validated as strictly as the AI one", () => {
  it("accepts exactly { type: \"activity\", level } with a known level", () => {
    for (const level of ["low", "moderate", "high"]) {
      expect(parseIncomingFrame(JSON.stringify({ kind: "command", command: { type: "activity", level } }))).toEqual({ ok: true, value: { kind: "command", command: { type: "activity", level } } });
    }
    const bad = [
      { type: "activity" },
      { type: "activity", level: "turbo" },
      { type: "activity", level: "High" },
      { type: "activity", level: 2 },
      { type: "activity", level: "high", on: true },
      { type: "activity", on: true },
      { type: "ai", level: "high" },
      { type: "lively", level: "high" },
    ];
    for (const command of bad) {
      const r = parseIncomingFrame(JSON.stringify({ kind: "command", command }));
      expect(r.ok, JSON.stringify(command)).toBe(false);
      if (!r.ok) expect(r.code).toBe("invalid_command");
    }
  });
});

describe("the activity level over the WebSocket", () => {
  it("a local tool sets it; the status shows it to the tool and to pages; it is written to the data folder", async () => {
    app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger });
    const tool = connect(app.server.port);
    const page = connect(app.server.port);
    await Promise.all([tool.opened, page.opened]);
    expect(await tool.next(isStatus((s) => s.activity === "moderate"))).toBeTruthy();
    await page.next((m) => m.kind === "status");
    tool.hello("tool");
    tool.setLevel("high");
    expect(await tool.next(isStatus((s) => s.activity === "high"))).toBeTruthy();
    expect(await page.next(isStatus((s) => s.activity === "high"))).toBeTruthy();
    expect(JSON.parse(fs.readFileSync(path.join(dir, ACTIVITY_FILE), "utf8"))).toEqual({ v: 1, level: "high" });
    // The same level again: no error, and a status comes back (a tool can wait for it).
    tool.received.length = 0;
    tool.setLevel("high");
    expect(await tool.next(isStatus((s) => s.activity === "high"))).toBeTruthy();
    expect(tool.received.some((m) => m.kind === "error")).toBe(false);
    // AI mode is untouched by it.
    expect(app.director.status().aiMode).toBe(false);
    tool.ws.close();
    page.ws.close();
  });

  it("refused from a page, from a connection with no hello, and from a browser claiming to be a tool; nothing changes", async () => {
    app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger });
    const none = connect(app.server.port);
    const page = connect(app.server.port);
    const browserTool = connect(app.server.port, { Origin: "http://localhost:5173" });
    await Promise.all([none.opened, page.opened, browserTool.opened]);
    none.setLevel("high");
    expect(await none.next((m) => m.kind === "error")).toMatchObject({ code: "not_a_tool" });
    page.hello("page");
    page.setLevel("low");
    expect(await page.next((m) => m.kind === "error")).toMatchObject({ code: "not_a_tool" });
    browserTool.hello("tool");
    browserTool.setLevel("high");
    expect(await browserTool.next((m) => m.kind === "error")).toMatchObject({ code: "not_a_tool" });
    // A tool with a level that does not exist: invalid_command.
    const tool = connect(app.server.port);
    await tool.opened;
    tool.hello("tool");
    tool.setLevel("turbo");
    expect(await tool.next((m) => m.kind === "error")).toMatchObject({ code: "invalid_command" });
    expect(app.director.status().activity).toBe("moderate");
    expect(fs.existsSync(path.join(dir, ACTIVITY_FILE))).toBe(false);
    for (const c of [none, page, browserTool, tool]) c.ws.close();
  });

  it("the level survives a restart; AI mode still does not", async () => {
    app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger, apiKey: KEY, fetch: async () => ({ status: 500, text: async () => "" }) });
    const tool = connect(app.server.port);
    await tool.opened;
    tool.hello("tool");
    tool.setLevel("low");
    await tool.next(isStatus((s) => s.activity === "low"));
    expect(app.director.setAiMode(true)).toMatchObject({ ok: true });
    tool.ws.close();
    await app.shutdown();
    app = await createApp({ config: testConfig(dir, { mode: "frame" }), logger: silentLogger, apiKey: KEY, fetch: async () => ({ status: 500, text: async () => "" }) });
    expect(app.director.status()).toMatchObject({ activity: "low", aiMode: false });
    // And in mock mode too (the level is not tied to the frame start).
    await app.shutdown();
    app = await createApp({ config: testConfig(dir), logger: silentLogger });
    expect(app.director.status().activity).toBe("low");
  });
});

describe("the kept file", () => {
  it("no file: moderate, quietly; an unreadable or odd file: moderate, with a note in the log", async () => {
    const file = path.join(dir, ACTIVITY_FILE);
    expect(readActivityLevel(file)).toEqual({ level: "moderate" });
    for (const odd of ["", "high", "{not json", JSON.stringify({ level: "turbo" }), JSON.stringify({ level: 3 }), JSON.stringify(["high"]), "null"]) {
      fs.writeFileSync(file, odd);
      const r = readActivityLevel(file);
      expect(r.level, odd).toBe("moderate");
      expect(r.note, odd).toMatch(/activity level moderate/);
    }
    fs.rmSync(file);
    fs.mkdirSync(file);
    expect(readActivityLevel(file)).toMatchObject({ level: "moderate", note: expect.stringMatching(/could not read/) });
    fs.rmSync(file, { recursive: true });
    writeActivityLevel(file, "high");
    expect(readActivityLevel(file)).toEqual({ level: "high" });
    // The director starts with moderate on an odd file and says so in its log.
    fs.writeFileSync(file, "{\"level\":\"loud\"}");
    const lines: string[] = [];
    app = await createApp({ config: testConfig(dir), logger: createLogger({ sink: (l) => lines.push(l) }) });
    expect(app.director.status().activity).toBe("moderate");
    expect(lines.join("\n")).toMatch(/does not hold a known activity level/);
  });
});

describe("unprompted company moves never call the paid model", () => {
  it("AI mode on, every event allowed to use the model: only the answers go to the model, never the company moves", async () => {
    const calls: string[] = [];
    const fetch: FetchLike = async (_url, init) => {
      calls.push(init.body);
      return { status: 200, text: async () => completion(GOOD_MODEL_JSON) };
    };
    const limits = testConfig(dir).limits;
    const ledger = new UsageLedger({ filePath: path.join(dir, "usage.json"), limits });
    const client = new CerebrasClient({ apiKey: KEY, fetch, limits, ledger });
    const r = buildReplay(dir, {
      seed: 4,
      config: { mode: "frame", modelEvents: new Set([...DEFAULT_MODEL_EVENTS, "person_entered", "sound", "idle"]), gating: { ...DEFAULT_GATING, pendingMaxWaitMs: 0 } },
      director: { client, activity: "high" },
    });
    expect(r.director.setAiMode(true)).toMatchObject({ ok: true, changed: true });
    const p = { id: 1, angleDeg: 0, distanceM: 1.5, facing: true };
    const events = [
      { atMs: 1000, make: (ts: number): PerceptionEvent => ({ type: "person_entered", ts, count: 1, person: p }) },
      { atMs: 9000, make: (ts: number): PerceptionEvent => ({ type: "person_lingering", ts, seconds: 8, person: p }) },
      { atMs: 300_000, make: (ts: number): PerceptionEvent => ({ type: "gesture", ts, gesture: "wave", person: p }) },
    ];
    await runReplay(r, 10 * 60_000, events);
    const company = r.sent.filter((b) => b.beat.inReplyTo === undefined);
    const answers = r.sent.filter((b) => b.beat.inReplyTo !== undefined);
    expect(company.length).toBeGreaterThanOrEqual(8);
    for (const b of company) expect(b.beat.source).toBe("rules");
    expect(answers.length).toBeGreaterThanOrEqual(2);
    expect(calls.length).toBe(answers.filter((b) => b.beat.source === "model").length);
    expect(calls.length).toBeLessThanOrEqual(answers.length);
  });
});
