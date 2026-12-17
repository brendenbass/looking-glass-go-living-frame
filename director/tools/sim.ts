/**
 * npm run sim -- <event type> [sound label | gesture] [--port 8787] [--timeout 12000]
 *
 * Connects to a running director as a "tool" client (protocol 4), sends one plausible event and
 * prints the stage, beat and status that come back. Examples:
 *   npm run sim -- gesture wave
 *   npm run sim -- sound loud_noise
 *   npm run sim -- heard            (a made-up phrase; printed only as its length)
 * It never calls a model itself; whether a model is called depends only on how the director
 * was started (mock by default). With --port it does not read director/.env.local at all.
 */
import path from "node:path";
import { WebSocket } from "ws";
import { DEFAULT_PORT, DIRECTOR_ROOT } from "../src/config.ts";
import { loadEnv } from "../src/env.ts";
import { GESTURES, PROTOCOL_VERSION } from "../src/protocol.ts";
import type { DirectorStatus, GestureId, PerceptionEvent, WireMessage } from "../src/protocol.ts";
import { EVENT_TYPES, isEventType, isSoundLabel, sampleEvent } from "./sampleEvents.ts";

function parseArgs(argv: string[]): { positional: string[]; port?: string; timeout?: string } {
  const out: { positional: string[]; port?: string; timeout?: string } = { positional: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--port") out.port = argv[++i];
    else if (a === "--timeout") out.timeout = argv[++i];
    else out.positional.push(a);
  }
  return out;
}

/** What the sim prints for an event: a heard phrase only as its length. */
export function printable(e: PerceptionEvent): string {
  return JSON.stringify(e.type === "heard" ? { ...e, text: `<${e.text.length} chars>` } : e);
}

function main(): void {
  const args = parseArgs(process.argv.slice(2));
  const [type, detail] = args.positional;
  if (!type || !isEventType(type)) {
    console.error(`usage: npm run sim -- <event type> [sound label | gesture]\nevent types: ${EVENT_TYPES.join(", ")}`);
    process.exit(2);
  }
  let event = sampleEvent(type, Date.now(), Math.random, type === "sound" && detail && isSoundLabel(detail) ? detail : undefined);
  if (detail && type === "sound" && !isSoundLabel(detail)) {
    console.error(`unknown sound label "${detail}"`);
    process.exit(2);
  }
  if (detail && type === "gesture") {
    if (!(GESTURES as readonly string[]).includes(detail)) {
      console.error(`unknown gesture "${detail}"; gestures: ${GESTURES.join(", ")}`);
      process.exit(2);
    }
    if (event.type === "gesture") event = { ...event, gesture: detail as GestureId };
  }
  // The env file (which may hold the API key) is read only when no --port is given, for DIRECTOR_PORT.
  const port = Number(args.port ?? (loadEnv(path.join(DIRECTOR_ROOT, ".env.local")).env.DIRECTOR_PORT || undefined) ?? DEFAULT_PORT);
  const timeoutMs = Number(args.timeout ?? 12_000);

  const ws = new WebSocket(`ws://127.0.0.1:${port}`);
  let initialSkip: string | undefined;
  let sent = false;
  let gotBeat = false;
  let latestStatus: DirectorStatus | undefined;
  let finishTimer: NodeJS.Timeout | undefined;

  const finish = (code: number) => {
    if (latestStatus) console.log("status:", JSON.stringify(latestStatus, null, 2));
    ws.close();
    setTimeout(() => process.exit(code), 50);
  };
  const finishSoon = (ms: number) => {
    if (finishTimer) clearTimeout(finishTimer);
    finishTimer = setTimeout(() => finish(0), ms);
  };
  const overall = setTimeout(() => {
    console.log(`no beat within ${timeoutMs} ms`);
    finish(1);
  }, timeoutMs);
  const sendEvent = () => {
    if (sent) return;
    sent = true;
    console.log("sending event:", printable(event));
    ws.send(JSON.stringify({ kind: "event", event } satisfies WireMessage));
  };

  ws.on("error", (err) => {
    console.error(`could not reach the director on ws://127.0.0.1:${port}: ${err.message}\nStart it first with: npm start`);
    process.exit(1);
  });
  ws.on("message", (data) => {
    const msg = JSON.parse(data.toString()) as WireMessage;
    switch (msg.kind) {
      case "hello":
        ws.send(JSON.stringify({ kind: "hello", protocol: PROTOCOL_VERSION, role: "tool" } satisfies WireMessage));
        return;
      case "status":
        latestStatus = msg.status;
        if (!sent) {
          initialSkip = msg.status.lastSkipReason;
          return;
        }
        if (!gotBeat && msg.status.lastSkipReason && msg.status.lastSkipReason !== initialSkip) finishSoon(600);
        return;
      case "stage":
        console.log("stage:", JSON.stringify(msg.stage));
        // The director greets with hello, status, stage: the event goes out after the stage.
        sendEvent();
        return;
      case "beat":
        gotBeat = true;
        clearTimeout(overall);
        console.log("beat:", JSON.stringify(msg.beat, null, 2));
        finishSoon(300);
        return;
      case "error":
        console.error(`director error${msg.code ? ` [${msg.code}]` : ""}:`, msg.message);
        if (msg.code === "unsupported_protocol") finish(1);
        return;
      case "event":
      case "perception_status":
      case "beat_done":
        return;
    }
  });
}

if (import.meta.main) main();
