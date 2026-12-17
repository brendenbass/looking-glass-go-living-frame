import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WebSocket } from "ws";
import { createApp } from "../src/app.ts";
import { createLogger, redact } from "../src/log.ts";
import type { FetchLike } from "../src/modelClient.ts";
import type { WireMessage } from "../src/protocol.ts";
import { cleanupTmp, fakeModelServer, makeTmpDir, reply, testConfig, wave } from "./helpers.ts";

const KEY = "csk-secret-never-print-9f8e7d6c5b4a";

let dir: string;
beforeEach(() => {
  dir = makeTmpDir();
});
afterEach(() => cleanupTmp(dir));

describe("the API key never appears in logs", () => {
  it("redact() removes the exact key and anything key-shaped", () => {
    expect(redact(`key=${KEY}`, [KEY])).toBe("key=[REDACTED]");
    expect(redact("Authorization: Bearer abcdefghijkl", [])).not.toContain("abcdefghijkl");
    expect(redact("csk-anotherlookingkey123", [])).toBe("[REDACTED]");
    const lines: string[] = [];
    createLogger({ secrets: [KEY], sink: (l) => lines.push(l) }).error("boom", new Error(`failed with ${KEY}`));
    expect(lines.join("\n")).not.toContain(KEY);
  });

  it("live mode with failing, echoing and hanging fake servers: no log line, wire message or data file contains the key", async () => {
    // A hostile fake that echoes the Authorization header back in every error.
    const server = await fakeModelServer((req, res) => {
      res.writeHead(401, { "Content-Type": "application/json" });
      res.end(JSON.stringify({ message: `invalid key: ${String(req.headers.authorization)}` }));
    });
    const lines: string[] = [];
    const logger = createLogger({ secrets: [KEY], sink: (l) => lines.push(l) });
    const config = { ...testConfig(dir), mode: "live" as const };
    config.gating = { ...config.gating, globalCooldownMs: 0, perPersonCooldownMs: 0, dedupWindowMs: 0, pendingMaxWaitMs: 0 };
    const app = await createApp({ config, logger, apiKey: KEY, modelEndpoint: server.url });

    const ws = new WebSocket(`ws://127.0.0.1:${app.server.port}`);
    const wire: string[] = [];
    let beats = 0;
    let onBeat: (() => void) | undefined;
    ws.on("message", (d) => {
      wire.push(d.toString());
      if ((JSON.parse(d.toString()) as WireMessage).kind === "beat") {
        beats++;
        onBeat?.();
      }
    });
    await new Promise<void>((r) => ws.once("open", () => r()));
    const waitForBeats = (n: number) => new Promise<void>((r) => (beats >= n ? r() : (onBeat = () => beats >= n && r())));

    // First event (a gesture, which may use the model): the 401 echoes the bearer header;
    // second: the model is now off, so rules answer.
    ws.send(JSON.stringify({ kind: "event", event: wave(Date.now()) }));
    await waitForBeats(1);
    ws.send(JSON.stringify({ kind: "event", event: wave(Date.now()) }));
    await waitForBeats(2);
    ws.close();
    expect(server.requests).toHaveLength(1);
    await app.shutdown();
    await server.close();

    expect(lines.length).toBeGreaterThan(0);
    expect(lines.some((l) => l.includes("[REDACTED]"))).toBe(true);
    for (const text of [lines.join("\n"), wire.join("\n")]) {
      expect(text).not.toContain(KEY);
      expect(text).not.toContain(KEY.slice(4));
    }
    for (const f of fs.readdirSync(dir)) {
      expect(fs.readFileSync(path.join(dir, f), "utf8"), f).not.toContain(KEY);
    }
  });

  it("network errors and 5xx bodies that contain the key are redacted too", async () => {
    const server = await fakeModelServer(reply(500, `upstream said: ${KEY}`));
    const lines: string[] = [];
    const logger = createLogger({ secrets: [KEY], sink: (l) => lines.push(l) });
    const config = { ...testConfig(dir), mode: "live" as const };
    config.gating = { ...config.gating, globalCooldownMs: 0, perPersonCooldownMs: 0, dedupWindowMs: 0, pendingMaxWaitMs: 0 };
    let calls = 0;
    const fetchImpl: FetchLike = async (url, init) => {
      calls++;
      if (calls === 1) throw Object.assign(new TypeError(`socket hang up ${KEY}`), { cause: { code: "ECONNRESET" } });
      return (globalThis.fetch as unknown as FetchLike)(url, init);
    };
    const app = await createApp({ config, logger, apiKey: KEY, fetch: fetchImpl, modelEndpoint: server.url });
    const statuses: string[] = [];
    app.director.onStatus((s) => statuses.push(JSON.stringify(s)));
    await app.director.handleEvent(wave(Date.now()));
    await app.shutdown();
    await server.close();
    expect(calls).toBe(2);
    expect(lines.join("\n")).not.toContain(KEY);
    expect(statuses.join("\n")).not.toContain(KEY);
    // Both failure paths were really exercised and logged (redacted).
    expect(lines.join("\n")).toMatch(/model request failed.*socket hang up \[REDACTED\]/);
    expect(lines.join("\n")).toMatch(/model server error.*HTTP 500: upstream said: \[REDACTED\]/);
    expect(app.director.lastBeatNote).not.toContain(KEY);
    expect(app.director.lastBeatNote).toMatch(/http_5xx/);
  });
});
