import fs from "node:fs";
import http from "node:http";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DEFAULT_GATING, DEFAULT_LIMITS, DEFAULT_MODEL_EVENTS } from "../src/config.ts";
import type { DirectorConfig } from "../src/config.ts";
import type { Beat, PerceptionEvent, Stage } from "../src/protocol.ts";
import { parseStageSchedule } from "../src/stage.ts";

/** Tests use a stage that never changes with the time of day, unless a test sets its own. */
export const ALWAYS_AWAKE = parseStageSchedule("00:00 awake calm test");

export const stageOf = (energy: Stage["energy"], ts = 0, mood: Stage["mood"] = "calm"): Stage => ({ ts, energy, mood, reason: "test", source: "rules" });

const HERE = path.dirname(fileURLToPath(import.meta.url));
const TMP_ROOT = path.resolve(HERE, "..", ".tmp-test");

/** A fresh folder under director/.tmp-test (git-ignored); removed by cleanupTmp(). */
export function makeTmpDir(): string {
  fs.mkdirSync(TMP_ROOT, { recursive: true });
  return fs.mkdtempSync(path.join(TMP_ROOT, "t-"));
}

export function cleanupTmp(dir: string): void {
  if (dir.startsWith(TMP_ROOT + path.sep)) fs.rmSync(dir, { recursive: true, force: true });
}

export function testConfig(dataDir: string, overrides: Partial<DirectorConfig> = {}): DirectorConfig {
  return {
    mode: "mock",
    port: 0,
    allowedOrigins: ["localhost"],
    dataDir,
    characterSheetPath: path.resolve(HERE, "..", "prompts", "characters.md"),
    reasoningFormat: "hidden",
    limits: { ...DEFAULT_LIMITS },
    gating: { ...DEFAULT_GATING },
    memoryRetentionDays: 14,
    recentBeatsInPrompt: 4,
    idleBanterMinutes: 0,
    modelEvents: new Set(DEFAULT_MODEL_EVENTS),
    sendHeardTextToModel: false,
    stageRules: ALWAYS_AWAKE,
    // Unprompted moves are off in tests unless a test turns them on (they would add beats).
    roam: { enabled: false, quietMs: 120_000, gapScale: 1, awayScale: 1 },
    ...overrides,
  };
}

/** A controllable clock. */
export function clock(start: number = new Date(2026, 10, 26, 14, 0, 0).getTime()) {
  let t = start;
  return {
    now: () => t,
    advance: (ms: number) => {
      t += ms;
    },
    set: (ms: number) => {
      t = ms;
    },
  };
}

let personSeq = 1;
export function personEntered(ts: number, id = personSeq++): PerceptionEvent {
  return { type: "person_entered", ts, count: 1, person: { id, angleDeg: 3, distanceM: 2, facing: true } };
}

export function wave(ts: number, id = personSeq++): PerceptionEvent {
  return { type: "gesture", ts, gesture: "wave", person: { id, angleDeg: -12, distanceM: 1.5, facing: true } };
}

export function doorbell(ts: number): PerceptionEvent {
  return { type: "sound", ts, label: "doorbell", confidence: 0.9 };
}

export function heard(ts: number, text = "hello little ghost"): PerceptionEvent {
  return { type: "heard", ts, text };
}

export function loudNoise(ts: number): PerceptionEvent {
  return { type: "sound", ts, label: "loud_noise", confidence: 0.9 };
}

export const GOOD_MODEL_JSON = JSON.stringify({
  steps: [
    { action: "paw_wave", mood: "playful", lookAt: "viewer" },
    { action: "head_tilt", mood: "curious", lookAt: "viewer" },
  ],
});

/** A chat-completions response body like the one Cerebras documents. */
export function completion(content: string, usage = { prompt_tokens: 420, completion_tokens: 90 }, finish = "stop") {
  return JSON.stringify({
    id: "chatcmpl-test",
    object: "chat.completion",
    model: "gpt-oss-120b",
    choices: [{ index: 0, finish_reason: finish, message: { role: "assistant", content } }],
    usage: { ...usage, total_tokens: usage.prompt_tokens + usage.completion_tokens, completion_tokens_details: { reasoning_tokens: 30 } },
    time_info: { total_time: 0.21 },
  });
}

export type FakeHandler = (req: { body: string; headers: http.IncomingHttpHeaders }, res: http.ServerResponse) => void;

/** In-process fake model server on 127.0.0.1 with a swappable handler and a request log. */
export async function fakeModelServer(initial: FakeHandler) {
  let handler = initial;
  const requests: { body: string; headers: http.IncomingHttpHeaders }[] = [];
  const server = http.createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const r = { body, headers: req.headers };
      requests.push(r);
      handler(r, res);
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : 0;
  return {
    url: `http://127.0.0.1:${port}/v1/chat/completions`,
    requests,
    setHandler(h: FakeHandler) {
      handler = h;
    },
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

export function reply(status: number, body: string): FakeHandler {
  return (_req, res) => {
    res.writeHead(status, { "Content-Type": "application/json" });
    res.end(body);
  };
}

export function beatOf(steps: Beat["steps"]): Beat {
  return { id: "b1", ts: 1, source: "model", steps };
}
