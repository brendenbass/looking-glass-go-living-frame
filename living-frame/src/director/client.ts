import { PROTOCOL_VERSION, type Beat, type DirectorStatus, type PerceptionEvent, type PerceptionStatus, type Stage, type WireMessage } from "../contract";
import { validateBeat, validateError, validateHello, validateStage, validateStatus } from "./validate";

export type ConnectionState = "off" | "connecting" | "open" | "waiting";

export interface DirectorClientHooks {
  onBeat(beat: Beat): void;
  onStage?(stage: Stage): void;
  /** A message that failed validation (it is dropped). */
  onRejected?(kind: string, reason: string): void;
  onStatus?(status: DirectorStatus): void;
  onState?(state: ConnectionState): void;
}

/** Reconnect delay after `attempt` consecutive failures: 0.5 s doubling to a 15 s ceiling, with up to 20% jitter. */
export function backoffMs(attempt: number, jitter: number = Math.random()): number {
  const base = Math.min(15_000, 500 * 2 ** Math.max(0, attempt));
  return Math.round(base * (1 + 0.2 * jitter));
}

/** Client-side flood guard, below the director's own (40 frames per 10 s per connection). */
const MAX_SENDS = 30;
const SEND_WINDOW_MS = 10_000;

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * WebSocket client for the local director (ws://127.0.0.1:8787 by default, `?directorPort=`
 * to change it). Says hello as a protocol 4 page, sends perception events, perception status
 * and `beat_done`, and validates everything it receives (`hello`, `beat`, `stage`, `status`,
 * `error`) against the contract before handing it on; nothing is repaired. Without a director it
 * keeps retrying quietly with back-off and everything else on the page carries on. Only contract
 * messages are ever sent: no camera or microphone data exists at this level.
 */
export class DirectorClient {
  state: ConnectionState = "off";
  status: DirectorStatus | null = null;
  stage: Stage | null = null;
  directorProtocol: number | null = null;
  lastError = "";
  lastRejected = "";
  beatsReceived = 0;
  beatsRejected = 0;
  stagesReceived = 0;
  rejected = 0;
  sent = 0;
  dropped = 0;
  beatDoneSent = 0;
  connects = 0;
  nextRetryAt = 0;
  private ws: WebSocket | null = null;
  private attempt = 0;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private wanted = false;
  private perception: PerceptionStatus | null = null;
  private readonly sendTimes = new Float64Array(MAX_SENDS);
  private sendHead = 0;

  constructor(
    readonly url: string,
    private readonly hooks: DirectorClientHooks,
  ) {}

  start(): void {
    if (this.wanted) return;
    this.wanted = true;
    this.connect();
  }

  stop(): void {
    this.wanted = false;
    if (this.timer !== undefined) clearTimeout(this.timer);
    this.timer = undefined;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onclose = ws.onerror = ws.onmessage = null;
      ws.close(1000, "page stopped the director link");
    }
    this.setState("off");
  }

  /** Forward a perception event. Returns false if it was not sent (no connection, or flood guard). */
  sendEvent(event: PerceptionEvent): boolean {
    return this.send({ kind: "event", event });
  }

  /** Remembers the latest status and re-sends it on every reconnect. */
  sendPerceptionStatus(status: PerceptionStatus): void {
    this.perception = status;
    this.send({ kind: "perception_status", status });
  }

  sendBeatDone(beatId: string, ts: number): boolean {
    const ok = this.send({ kind: "beat_done", beatId, ts });
    if (ok) this.beatDoneSent++;
    return ok;
  }

  private send(msg: WireMessage): boolean {
    const ws = this.ws;
    if (!ws || ws.readyState !== WebSocket.OPEN) {
      if (msg.kind === "event") this.dropped++;
      return false;
    }
    const now = performance.now();
    const oldest = this.sendTimes[this.sendHead]!;
    if (oldest > 0 && now - oldest < SEND_WINDOW_MS) {
      this.dropped++;
      this.lastError = `client flood guard: more than ${MAX_SENDS} messages in ${SEND_WINDOW_MS / 1000} s, dropped ${msg.kind}`;
      return false;
    }
    this.sendTimes[this.sendHead] = now;
    this.sendHead = (this.sendHead + 1) % MAX_SENDS;
    ws.send(JSON.stringify(msg));
    this.sent++;
    return true;
  }

  private connect(): void {
    this.timer = undefined;
    if (!this.wanted) return;
    this.setState("connecting");
    let ws: WebSocket;
    try {
      ws = new WebSocket(this.url);
    } catch (err) {
      this.lastError = err instanceof Error ? err.message : String(err);
      this.retry();
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      this.attempt = 0;
      this.connects++;
      this.lastError = "";
      this.setState("open");
      this.send({ kind: "hello", protocol: PROTOCOL_VERSION, role: "page" });
      if (this.perception) this.send({ kind: "perception_status", status: this.perception });
    };
    ws.onmessage = (e) => this.receive(e.data);
    ws.onerror = () => {
      this.lastError = "connection failed (is the director running?)";
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (e.code !== 1000 && e.code !== 1006) this.lastError = `closed (${e.code}${e.reason ? `: ${e.reason}` : ""})`;
      this.retry();
    };
  }

  private retry(): void {
    if (!this.wanted) return;
    const delay = backoffMs(this.attempt++);
    this.nextRetryAt = performance.now() + delay;
    this.setState("waiting");
    this.timer = setTimeout(() => this.connect(), delay);
  }

  private reject(kind: string, reason: string): void {
    this.rejected++;
    this.lastRejected = `${kind}: ${reason}`;
    this.hooks.onRejected?.(kind, reason);
  }

  private receive(data: unknown): void {
    if (typeof data !== "string") {
      this.reject("frame", "binary frames are not part of the contract");
      return;
    }
    let msg: unknown;
    try {
      msg = JSON.parse(data);
    } catch {
      this.reject("frame", "invalid JSON");
      return;
    }
    if (!isObj(msg)) {
      this.reject("frame", "not an object");
      return;
    }
    switch (msg.kind) {
      case "hello": {
        const v = validateHello(msg);
        if (!v.ok) return this.reject("hello", v.reason);
        this.directorProtocol = v.value.protocol;
        if (v.value.protocol !== PROTOCOL_VERSION) this.lastError = `director speaks protocol ${v.value.protocol}, page speaks ${PROTOCOL_VERSION}`;
        return;
      }
      case "status": {
        const v = validateStatus(msg.status);
        if (!v.ok) return this.reject("status", v.reason);
        this.status = v.value;
        this.hooks.onStatus?.(v.value);
        return;
      }
      case "stage": {
        const v = validateStage(msg.stage);
        if (!v.ok) return this.reject("stage", v.reason);
        this.stage = v.value;
        this.stagesReceived++;
        this.hooks.onStage?.(v.value);
        return;
      }
      case "beat": {
        const v = validateBeat(msg.beat);
        if (v.ok) {
          this.beatsReceived++;
          this.hooks.onBeat(v.beat);
        } else {
          this.beatsRejected++;
          this.reject("beat", v.reason);
        }
        return;
      }
      case "error": {
        const v = validateError(msg);
        if (!v.ok) return this.reject("error", v.reason);
        this.lastError = `director: ${v.value.code ? `[${v.value.code}] ` : ""}${v.value.message}`;
        return;
      }
      default:
        // Page-to-director kinds and anything else are not for the page.
        this.reject("frame", `unexpected kind "${String(msg.kind).slice(0, 30)}"`);
        return;
    }
  }

  private setState(state: ConnectionState): void {
    if (this.state === state) return;
    this.state = state;
    this.hooks.onState?.(state);
  }
}
