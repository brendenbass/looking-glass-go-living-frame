import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createApp } from "../src/app.ts";
import type { App } from "../src/app.ts";
import { silentLogger } from "../src/log.ts";
import type { WireMessage } from "../src/protocol.ts";
import { MAX_FRAME_BYTES } from "../src/server.ts";
import { parseStageSchedule } from "../src/stage.ts";
import { checkBeat } from "../src/validateBeat.ts";
import { cleanupTmp, makeTmpDir, personEntered, testConfig, wave } from "./helpers.ts";

let dir: string;
let app: App;

beforeEach(async () => {
  dir = makeTmpDir();
  app = await createApp({ config: testConfig(dir), logger: silentLogger });
});
afterEach(async () => {
  await app.shutdown();
  cleanupTmp(dir);
});

async function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (!cond()) {
    if (Date.now() > deadline) throw new Error("condition not met in time");
    await new Promise((r) => setTimeout(r, 10));
  }
}

/** A client that records every message and can wait for one matching a predicate. */
function connect(port: number, headers: Record<string, string> = {}) {
  const ws = new WebSocket(`ws://127.0.0.1:${port}`, { headers });
  const received: WireMessage[] = [];
  const waiters: { pred: (m: WireMessage) => boolean; resolve: (m: WireMessage) => void }[] = [];
  ws.on("message", (data) => {
    const msg = JSON.parse(data.toString()) as WireMessage;
    received.push(msg);
    for (const w of [...waiters]) {
      if (w.pred(msg)) {
        waiters.splice(waiters.indexOf(w), 1);
        w.resolve(msg);
      }
    }
  });
  const next = (pred: (m: WireMessage) => boolean, timeoutMs = 3000) =>
    new Promise<WireMessage>((resolve, reject) => {
      const found = received.find(pred);
      if (found) {
        received.splice(received.indexOf(found), 1);
        return resolve(found);
      }
      const t = setTimeout(() => reject(new Error("timed out waiting for message")), timeoutMs);
      waiters.push({
        pred,
        resolve: (m) => {
          clearTimeout(t);
          received.splice(received.indexOf(m), 1);
          resolve(m);
        },
      });
    });
  const opened = new Promise<void>((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
  return { ws, received, next, opened };
}

describe("WebSocket server (mock mode)", () => {
  it("binds to 127.0.0.1 and greets with hello (protocol 4), status, then stage", async () => {
    const kinds: string[] = [];
    const c2 = connect(app.server.port);
    c2.ws.on("message", (d) => kinds.push((JSON.parse(d.toString()) as WireMessage).kind));
    await c2.opened;
    const hello = await c2.next((m) => m.kind === "hello");
    expect(hello).toEqual({ kind: "hello", protocol: 4, role: "director" });
    const status = await c2.next((m) => m.kind === "status");
    expect(status.kind === "status" && status.status.mode).toBe("mock");
    expect(status.kind === "status" && status.status.modelState).toBe("off");
    const stage = await c2.next((m) => m.kind === "stage");
    expect(stage.kind === "stage" && stage.stage).toMatchObject({ energy: "awake", mood: "calm", source: "rules" });
    expect(kinds).toEqual(["hello", "status", "stage"]);
    expect(app.server.host).toBe("127.0.0.1");
    c2.ws.close();
  });

  it("round trip: event in, valid mock beat out to every client", async () => {
    const page = connect(app.server.port);
    const tool = connect(app.server.port);
    await Promise.all([page.opened, tool.opened]);
    await page.next((m) => m.kind === "status");
    tool.ws.send(JSON.stringify({ kind: "hello", protocol: 4, role: "tool" }));
    tool.ws.send(JSON.stringify({ kind: "event", event: personEntered(Date.now()) }));
    const [a, b] = await Promise.all([page.next((m) => m.kind === "beat"), tool.next((m) => m.kind === "beat")]);
    expect(a.kind === "beat" && a.beat.source).toBe("mock");
    expect(a.kind === "beat" && checkBeat(a.beat)).toBeNull();
    expect(b).toEqual(a);
    page.ws.close();
    tool.ws.close();
  });

  it("answers bad frames with an error message and code, and keeps the connection", async () => {
    const c = connect(app.server.port);
    await c.opened;
    const cases: [string, string][] = [
      ["not json", "bad_json"],
      [JSON.stringify({ kind: "event", event: { type: "teleport", ts: 1 } }), "invalid_event"],
      [JSON.stringify({ kind: "beat", beat: {} }), "not_accepted"],
      [JSON.stringify({ kind: "stage", stage: {} }), "not_accepted"],
      [JSON.stringify({ kind: "event", event: { type: "heard", ts: 1, text: "line one\nline two" } }), "invalid_event"],
      [JSON.stringify({ kind: "nonsense" }), "invalid_message"],
      [JSON.stringify({ kind: "event", pad: "x".repeat(MAX_FRAME_BYTES) }), "too_large"],
    ];
    for (const [frame, code] of cases) {
      c.ws.send(frame);
      const err = await c.next((m) => m.kind === "error");
      expect(err.kind === "error" && err.code, frame.slice(0, 40)).toBe(code);
      expect(err.kind === "error" && err.message.length).toBeGreaterThan(5);
    }
    c.ws.send(Buffer.from([1, 2, 3]), { binary: true });
    expect(await c.next((m) => m.kind === "error")).toMatchObject({ code: "binary_frame", message: expect.stringMatching(/binary/) });
    expect(c.ws.readyState).toBe(WebSocket.OPEN);
    c.ws.close();
  });

  it("refuses a protocol 1, 2 or 3 page: one unsupported_protocol error saying it needs updating, then nothing else", async () => {
    for (const protocol of [1, 2, 3]) {
      const old = connect(app.server.port);
      const other = connect(app.server.port);
      await Promise.all([old.opened, other.opened]);
      await old.next((m) => m.kind === "stage");
      await other.next((m) => m.kind === "stage");
      old.ws.send(JSON.stringify({ kind: "hello", protocol, role: "page" }));
      const err = await old.next((m) => m.kind === "error");
      expect(err).toMatchObject({ kind: "error", code: "unsupported_protocol", message: expect.stringMatching(/Update the page to protocol 4/) });
      old.received.length = 0; // forget the greeting; from here on it must receive nothing
      // Its later frames are ignored, and it is left out of broadcasts.
      old.ws.send(JSON.stringify({ kind: "event", event: personEntered(Date.now()) }));
      old.ws.send("not json");
      await new Promise((r) => setTimeout(r, 150));
      expect(app.director.isBusy).toBe(false);
      other.ws.send(JSON.stringify({ kind: "event", event: wave(Date.now()) }));
      await other.next((m) => m.kind === "beat");
      await new Promise((r) => setTimeout(r, 100));
      expect(old.received).toEqual([]);
      expect(old.ws.readyState).toBe(WebSocket.OPEN);
      old.ws.close();
      other.ws.close();
      await app.shutdown();
      app = await createApp({ config: testConfig(dir), logger: silentLogger });
    }
  });

  it("broadcasts a stage change to connected pages", async () => {
    await app.shutdown();
    let t = new Date(2026, 10, 26, 16, 59).getTime();
    const config = { ...testConfig(dir), stageRules: parseStageSchedule("08:00 awake calm daytime; 17:00 lively playful early evening") };
    app = await createApp({ config, logger: silentLogger, now: () => t });
    const c = connect(app.server.port);
    await c.opened;
    const first = await c.next((m) => m.kind === "stage");
    expect(first.kind === "stage" && first.stage.energy).toBe("awake");
    t = new Date(2026, 10, 26, 17, 0, 10).getTime();
    app.director.tick();
    const next = await c.next((m) => m.kind === "stage");
    expect(next.kind === "stage" && next.stage).toMatchObject({ energy: "lively", mood: "playful", reason: "early evening" });
    c.ws.close();
  });

  it("perception_status from the page gates person_left, and clears when that page disconnects", async () => {
    const page = connect(app.server.port);
    await page.opened;
    await page.next((m) => m.kind === "status");
    page.ws.send(JSON.stringify({ kind: "perception_status", status: { state: "stalled", note: "no camera frames for 2 s" } }));
    page.ws.send(JSON.stringify({ kind: "event", event: { type: "person_left", ts: Date.now(), count: 0, personId: 5 } }));
    const s = await page.next((m) => m.kind === "status" && m.status.lastSkipReason !== undefined);
    expect(s.kind === "status" && s.status.lastSkipReason).toBe("perception stalled (person_left ignored: no camera frames for 2 s)");
    expect(app.director.perceptionStatus).toEqual({ state: "stalled", note: "no camera frames for 2 s" });
    page.ws.close();
    await waitFor(() => app.director.perceptionStatus === undefined);
    const tool = connect(app.server.port);
    await tool.opened;
    tool.ws.send(JSON.stringify({ kind: "event", event: { type: "person_left", ts: Date.now(), count: 0, personId: 6 } }));
    const beat = await tool.next((m) => m.kind === "beat");
    expect(beat.kind === "beat" && beat.beat.inReplyTo).toBe("person_left");
    tool.ws.close();
  });

  it("beat_done for the last beat restarts the cooldown; a page that never sends it is unaffected", async () => {
    const c = connect(app.server.port);
    await c.opened;
    c.ws.send(JSON.stringify({ kind: "event", event: personEntered(Date.now()) }));
    const b = await c.next((m) => m.kind === "beat");
    if (b.kind !== "beat") throw new Error("expected a beat");
    await new Promise((r) => setTimeout(r, 300));
    const before = app.director.cooldownRemainingMs();
    expect(before).toBeLessThanOrEqual(24_700);
    c.ws.send(JSON.stringify({ kind: "beat_done", beatId: "not-the-last-beat", ts: Date.now() }));
    c.ws.send(JSON.stringify({ kind: "beat_done", beatId: b.beat.id, ts: Date.now() }));
    await waitFor(() => app.director.cooldownRemainingMs() > 24_900);
    expect(c.received.some((m) => m.kind === "error")).toBe(false);
    c.ws.close();
  });

  it("sends a status when it changes (a skipped event)", async () => {
    const c = connect(app.server.port);
    await c.opened;
    await c.next((m) => m.kind === "status");
    c.ws.send(JSON.stringify({ kind: "event", event: personEntered(Date.now()) }));
    await c.next((m) => m.kind === "beat");
    c.ws.send(JSON.stringify({ kind: "event", event: { type: "sound", ts: Date.now(), label: "knock", confidence: 0.9 } }));
    const s = await c.next((m) => m.kind === "status" && m.status.lastSkipReason !== undefined);
    expect(s.kind === "status" && s.status.lastSkipReason).toMatch(/^cooldown/);
    c.ws.close();
  });

  it("refuses browser origins that are not local", async () => {
    const bad = connect(app.server.port, { Origin: "https://somewhere.example" });
    await expect(bad.opened).rejects.toThrow();
    const good = connect(app.server.port, { Origin: "http://localhost:5173" });
    await good.opened;
    good.ws.close();
  });

  it("survives clients disconnecting abruptly", async () => {
    const a = connect(app.server.port);
    await a.opened;
    a.ws.terminate();
    const b = connect(app.server.port);
    await b.opened;
    b.ws.send(JSON.stringify({ kind: "event", event: personEntered(Date.now()) }));
    expect((await b.next((m) => m.kind === "beat")).kind).toBe("beat");
    b.ws.close();
  });

  it("shuts down gracefully, closing clients with 1001", async () => {
    const c = connect(app.server.port);
    await c.opened;
    const closed = new Promise<number>((resolve) => c.ws.once("close", (code) => resolve(code)));
    await app.shutdown();
    expect(await closed).toBe(1001);
    // Shutting down twice is harmless (afterEach calls it again).
  });
});
