import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import type { ActivityLevel } from "../../shared/protocol.ts";
import { LinkError } from "../src/directorLink.ts";
import type { DirectorView, WsLike } from "../src/directorLink.ts";
import type { Identity } from "../src/identity.ts";
import type { Logger } from "../src/log.ts";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TMP_ROOT = path.resolve(HERE, "..", ".tmp-test");

/** A fresh folder under homekit/.tmp-test (git-ignored); removed by cleanupTmp(). */
export function makeTmpDir(): string {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TMP_ROOT, "t-"));
}

export function cleanupTmp(dir: string): void {
  if (dir.startsWith(TMP_ROOT + path.sep)) fs.rmSync(dir, { recursive: true, force: true });
}

/** A made-up identity; tests check that none of it reaches a log. */
export const TEST_IDENTITY: Identity = { v: 1, accessoryId: "1A:2B:3C:4D:5E:6F", setupCode: "493-71-205", serial: "LF-TEST0001", createdAt: "2026-11-27T00:00:00.000Z" };

export function captureLogger(): { logger: Logger; lines: string[] } {
  const lines: string[] = [];
  const logger: Logger = { info: (m) => lines.push(`info ${m}`), warn: (m) => lines.push(`warn ${m}`), error: (m) => lines.push(`error ${m}`) };
  return { logger, lines };
}

export async function waitFor(cond: () => boolean, timeoutMs = 2000): Promise<void> {
  const end = Date.now() + timeoutMs;
  while (!cond()) {
    if (Date.now() > end) throw new Error("condition not met in time");
    await new Promise((r) => setTimeout(r, 5));
  }
}

/**
 * An in-memory stand-in for the director's WebSocket: records what the link sends, and lets the
 * test open, answer and close the connection.
 */
export class FakeWs implements WsLike {
  readyState = 0;
  sent: unknown[] = [];
  onopen: ((ev: unknown) => void) | null = null;
  onmessage: ((ev: { data: unknown }) => void) | null = null;
  onclose: ((ev: unknown) => void) | null = null;
  onerror: ((ev: unknown) => void) | null = null;
  send(data: string): void {
    this.sent.push(JSON.parse(data));
  }
  close(): void {
    if (this.readyState === 3) return;
    this.readyState = 3;
    this.onclose?.({});
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.({});
  }
  receive(msg: unknown): void {
    this.onmessage?.({ data: JSON.stringify(msg) });
  }
  status(s: Record<string, unknown>): void {
    this.receive({ kind: "status", status: { mode: "mock", modelState: "off", requestsToday: 0, requestsCap: 300, estimatedCostTodayUsd: 0, costCapUsd: 0.25, ...s } });
  }
  /** The connection fails before opening (no director on the port). */
  refuse(): void {
    this.readyState = 3;
    this.onerror?.({});
    this.onclose?.({});
  }
}

export function fakeWsFactory() {
  const sockets: FakeWs[] = [];
  const urls: string[] = [];
  return {
    sockets,
    urls,
    make: (url: string) => {
      urls.push(url);
      const ws = new FakeWs();
      sockets.push(ws);
      return ws;
    },
    last: () => sockets[sockets.length - 1]!,
  };
}

/**
 * A director view the test controls, with a setAiMode and a setActivity the test can steer. The
 * view reports `activity: "moderate"` unless the test says otherwise (pass `activity: undefined`
 * for a director older than the level).
 */
export function fakeAi(initial: Partial<DirectorView> = {}) {
  let view: DirectorView = { connected: true, aiMode: false, aiAvailable: true, activity: "moderate", ...initial };
  if ("activity" in initial && initial.activity === undefined) delete view.activity;
  const calls: boolean[] = [];
  const levelCalls: ActivityLevel[] = [];
  let behaviour: (on: boolean) => Promise<void> = async (on) => {
    view = { ...view, aiMode: on };
  };
  let levelBehaviour: (level: ActivityLevel) => Promise<void> = async (level) => {
    if (!view.connected) throw new LinkError("down", "the director is not reachable");
    if (view.activity === undefined) throw new LinkError("unsupported", "the director does not report the activity level");
    view = { ...view, activity: level };
  };
  return {
    calls,
    levelCalls,
    view: () => ({ ...view }),
    set: (v: Partial<DirectorView>) => {
      view = { ...view, ...v };
    },
    setAiMode: (on: boolean) => {
      calls.push(on);
      return behaviour(on);
    },
    behave: (fn: (on: boolean) => Promise<void>) => {
      behaviour = fn;
    },
    setActivity: (level: ActivityLevel) => {
      levelCalls.push(level);
      return levelBehaviour(level);
    },
    behaveLevel: (fn: (level: ActivityLevel) => Promise<void>) => {
      levelBehaviour = fn;
    },
  };
}

/** A fake launcher on 127.0.0.1 serving /kiosk/status with whatever the test sets. */
export async function fakeLauncher(initial: unknown) {
  let body: unknown = initial;
  let statusCode = 200;
  let requests = 0;
  const server = http.createServer((req, res) => {
    requests++;
    if (req.url !== "/kiosk/status") {
      res.writeHead(404).end();
      return;
    }
    const text = JSON.stringify(body);
    res.writeHead(statusCode, { "Content-Type": "application/json" });
    res.end(text);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    port,
    url: `http://127.0.0.1:${port}/kiosk/status`,
    set: (b: unknown, code = 200) => {
      body = b;
      statusCode = code;
    },
    requests: () => requests,
    close: () =>
      new Promise<void>((r) => {
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}

/** A launcher status with a heartbeat of the given age and fields. */
export function launcherStatus(opts: { ageMs?: number; hologram?: string; pixelExact?: boolean; camera?: string; mic?: string; running?: boolean; noHeartbeat?: boolean } = {}) {
  return {
    v: 1,
    running: opts.running ?? true,
    heartbeat: opts.noHeartbeat
      ? null
      : {
          receivedAgoMs: opts.ageMs ?? 2000,
          receivedAt: Date.now() - (opts.ageMs ?? 2000),
          body: {
            v: 1,
            hologram: opts.hologram ?? "active",
            window: { innerWidth: 1440, innerHeight: 2560, devicePixelRatio: 1, pixelExact: opts.pixelExact ?? true },
            camera: opts.camera ?? "running",
            mic: opts.mic ?? "running",
            director: "open",
          },
        },
  };
}
