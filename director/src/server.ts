import { WebSocketServer, WebSocket } from "ws";
import type { RawData } from "ws";
import { BIND_HOST, isOriginAllowed } from "./config.ts";
import type { Director } from "./director.ts";
import { silentLogger } from "./log.ts";
import type { Logger } from "./log.ts";
import { PROTOCOL_VERSION } from "./protocol.ts";
import type { WireMessage } from "./protocol.ts";
import { ERROR_CODES, parseIncomingFrame } from "./validateEvent.ts";
import type { ErrorCode } from "./validateEvent.ts";

/** Largest accepted frame; a PerceptionEvent is a few hundred bytes. Larger ones get a too_large error. */
export const MAX_FRAME_BYTES = 16 * 1024;
/** Hard transport limit: frames beyond this close the connection (WebSocket code 1009). */
const HARD_MAX_PAYLOAD_BYTES = 256 * 1024;
/** Per-connection flood guard. */
const MAX_FRAMES_PER_WINDOW = 40;
const FRAME_WINDOW_MS = 10_000;

function frameBytes(data: RawData): number {
  if (Buffer.isBuffer(data)) return data.length;
  if (Array.isArray(data)) return data.reduce((n, b) => n + b.length, 0);
  return data.byteLength;
}

export interface RunningServer {
  port: number;
  /** The address actually bound; always 127.0.0.1. */
  host: string;
  clientCount(): number;
  close(): Promise<void>;
}

function send(ws: WebSocket, msg: WireMessage): void {
  if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(msg));
}

/**
 * WebSocket server on 127.0.0.1 speaking the shared WireMessage format (protocol 4). On connect
 * it sends `hello`, `status` and `stage`; afterwards beats, status changes and stage changes are
 * broadcast. Clients may send `hello`, `event`, `perception_status` and `beat_done`; anything
 * else gets an `error` reply with a short `code`. A client whose hello announces another protocol
 * (1 to 3) gets one `unsupported_protocol` error and nothing else: no broadcasts, and its
 * further frames are ignored.
 *
 * `command` (switch AI mode, set the activity level) is accepted only from a local tool: a
 * connection whose latest hello said role "tool" and that came without a browser `Origin` header
 * (browsers always send one; Node tools such as the HomeKit service and `./frame activity` send
 * none). Anyone else gets `not_a_tool` and nothing is done. After a command the tool is sent the
 * current status (and a change is broadcast to everyone).
 */
export function startServer(opts: {
  director: Director;
  port: number;
  allowedOrigins: string[];
  logger?: Logger;
}): Promise<RunningServer> {
  const logger = opts.logger ?? silentLogger;
  const director = opts.director;

  return new Promise((resolve, reject) => {
    const wss = new WebSocketServer({
      host: BIND_HOST,
      port: opts.port,
      maxPayload: HARD_MAX_PAYLOAD_BYTES,
      verifyClient: (info: { origin?: string }) => {
        const ok = isOriginAllowed(info.origin, opts.allowedOrigins);
        if (!ok) logger.warn("connection refused: origin not allowed", { origin: info.origin });
        return ok;
      },
    });

    /** Clients that announced an unsupported protocol: they get nothing more. */
    const rejected = new WeakSet<WebSocket>();
    const broadcast = (msg: WireMessage) => {
      for (const client of wss.clients) if (!rejected.has(client)) send(client, msg);
    };
    director.onBeat((beat) => broadcast({ kind: "beat", beat }));
    director.onStatus((status) => broadcast({ kind: "status", status }));
    director.onStage((stage) => broadcast({ kind: "stage", stage }));
    /** The connection whose perception_status is in force; its disconnect clears the status. */
    let perceptionOwner: WebSocket | null = null;

    wss.on("connection", (ws, req) => {
      logger.info("client connected", { clients: wss.clients.size });
      const frameTimes: number[] = [];
      /** The role from this connection's latest hello; commands need "tool". */
      let role: "page" | "director" | "tool" | null = null;
      /** A browser page always sends Origin; such a connection is never a tool, whatever its hello says. */
      const fromBrowser = typeof req.headers.origin === "string" && req.headers.origin !== "";
      const fail = (code: ErrorCode, message: string) => send(ws, { kind: "error", code, message });
      send(ws, { kind: "hello", protocol: PROTOCOL_VERSION, role: "director" });
      try {
        send(ws, { kind: "status", status: director.status() });
        send(ws, { kind: "stage", stage: director.stage() });
      } catch (err) {
        logger.error("could not send status or stage", err);
      }

      ws.on("message", (data: RawData, isBinary: boolean) => {
        if (rejected.has(ws)) return;
        const t = Date.now();
        while (frameTimes.length > 0 && frameTimes[0]! < t - FRAME_WINDOW_MS) frameTimes.shift();
        frameTimes.push(t);
        if (frameTimes.length > MAX_FRAMES_PER_WINDOW) {
          fail(ERROR_CODES.tooManyFrames, `too many frames (max ${MAX_FRAMES_PER_WINDOW} per ${FRAME_WINDOW_MS / 1000}s); frame dropped`);
          return;
        }
        if (isBinary) {
          fail(ERROR_CODES.binaryFrame, "binary frames are not accepted; send JSON text");
          return;
        }
        if (frameBytes(data) > MAX_FRAME_BYTES) {
          fail(ERROR_CODES.tooLarge, `frame larger than ${MAX_FRAME_BYTES} bytes; dropped`);
          return;
        }
        const parsed = parseIncomingFrame(data.toString());
        if (!parsed.ok) {
          fail(parsed.code, parsed.error);
          if (parsed.code === ERROR_CODES.unsupportedProtocol) {
            rejected.add(ws);
            logger.warn("client refused: unsupported protocol", { message: parsed.error });
          }
          return;
        }
        const msg = parsed.value;
        switch (msg.kind) {
          case "hello":
            role = msg.role;
            return;
          case "command": {
            if (role !== "tool" || fromBrowser) {
              logger.warn("command refused: not from a local tool", { role: role ?? "none", browser: fromBrowser });
              fail(ERROR_CODES.notATool, 'commands are accepted only from a local tool (send hello with role "tool" first; browser pages cannot send commands)');
              return;
            }
            const command = msg.command;
            try {
              if (command.type === "activity") {
                director.setActivity(command.level);
              } else {
                const result = director.setAiMode(command.on);
                if (!result.ok) {
                  logger.info("command refused", { ai: command.on, reason: result.reason });
                  fail(ERROR_CODES.aiUnavailable, result.reason);
                }
              }
            } catch (err) {
              logger.error("command failed", err);
              fail(ERROR_CODES.internal, "internal error while handling the command");
              return;
            }
            try {
              send(ws, { kind: "status", status: director.status() });
            } catch (err) {
              logger.error("could not send status", err);
            }
            return;
          }
          case "perception_status":
            perceptionOwner = ws;
            director.setPerceptionStatus(msg.status);
            return;
          case "beat_done": {
            const result = director.beatDone(msg.beatId);
            if (result !== "accepted") logger.info("beat_done ignored", { beatId: msg.beatId, why: result });
            return;
          }
          case "event":
            director.handleEvent(msg.event).catch((err) => {
              logger.error("event handling failed", err);
              fail(ERROR_CODES.internal, "internal error while handling the event");
            });
            return;
        }
      });
      ws.on("error", (err) => logger.warn("client socket error", { message: err.message }));
      ws.on("close", () => {
        if (perceptionOwner === ws) {
          perceptionOwner = null;
          director.setPerceptionStatus(undefined);
        }
        logger.info("client disconnected", { clients: wss.clients.size });
      });
    });

    wss.once("error", (err) => reject(err));
    wss.once("listening", () => {
      wss.on("error", (err) => logger.error("server error", err));
      const address = wss.address();
      const port = typeof address === "object" && address ? address.port : opts.port;
      const host = typeof address === "object" && address ? address.address : BIND_HOST;
      logger.info(`listening on ws://${host}:${port}`);
      resolve({
        port,
        host,
        clientCount: () => wss.clients.size,
        close: () =>
          new Promise<void>((res) => {
            for (const client of wss.clients) client.close(1001, "director shutting down");
            const force = setTimeout(() => {
              for (const client of wss.clients) client.terminate();
            }, 1000);
            force.unref();
            wss.close(() => {
              clearTimeout(force);
              res();
            });
          }),
      });
    });
  });
}
