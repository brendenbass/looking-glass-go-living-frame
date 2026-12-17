// The link to the director: a WebSocket on 127.0.0.1 as a local tool (hello role "tool").
//
// - Reads every `status`: `aiMode` and `aiAvailable` (absent means false), and `activity` (absent
//   from directors older than 2026-11-28: then not reported).
// - Reconnects forever, with backoff.
// - setAiMode() and setActivity() send a `command` and resolve only when a later status shows the
//   new value; they reject on a refusal, on a lost link, or after a short timeout. Requests are
//   sent in the order they come, so the last one is the state the director ends on. Nothing else is
//   ever sent: no event, and nothing from Apple Home but the one boolean or the one level.

import { ACTIVITY_LEVELS, PROTOCOL_VERSION } from "../../shared/protocol.ts";
import type { ActivityLevel, DirectorCommand, WireMessage } from "../../shared/protocol.ts";
import { TIMING } from "./config.ts";
import { describeError, silentLogger } from "./log.ts";
import type { Logger } from "./log.ts";

/** What the HomeKit side needs to know about the director. */
export interface DirectorView {
  /** A status has arrived on the current connection. While false, AI Mode and Lively answer "No Response". */
  connected: boolean;
  aiMode: boolean;
  aiAvailable: boolean;
  /** Why the model is not in use, as the director says it (for logs). */
  modelNote?: string;
  /** The activity level (Lively). Absent: not reported (not connected, or a director older than the level). */
  activity?: ActivityLevel;
}

/** "unsupported": the director does not report the activity level, so it cannot be set. */
export type LinkFailure = "down" | "refused" | "timeout" | "unsupported";

export class LinkError extends Error {
  override name = "LinkError";
  readonly reason: LinkFailure;
  constructor(reason: LinkFailure, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** The part of the WebSocket API the link uses (Node's built-in WebSocket has it; tests pass a fake). */
export interface WsLike {
  readonly readyState: number;
  send(data: string): void;
  close(): void;
  onopen: ((ev: unknown) => void) | null;
  onmessage: ((ev: { data: unknown }) => void) | null;
  onclose: ((ev: unknown) => void) | null;
  onerror: ((ev: unknown) => void) | null;
}
export type WsFactory = (url: string) => WsLike;

const OPEN = 1;
/** Director error codes that answer a command with "no". */
const REFUSALS = new Set(["ai_unavailable", "not_a_tool", "invalid_command", "not_accepted", "invalid_message"]);

/** A request waiting for the status that confirms it: AI mode, or the activity level. */
type Waiter = ({ kind: "ai"; want: boolean } | { kind: "activity"; want: ActivityLevel }) & {
  resolve: () => void;
  reject: (err: LinkError) => void;
  timer: ReturnType<typeof setTimeout>;
};

export class DirectorLink {
  private readonly url: string;
  private readonly logger: Logger;
  private readonly makeWs: WsFactory;
  private readonly reconnectMs: readonly number[];
  private readonly confirmTimeoutMs: number;
  private readonly onChange: (view: DirectorView) => void;
  private ws: WsLike | null = null;
  private current: DirectorView = { connected: false, aiMode: false, aiAvailable: false };
  private attempt = 0;
  private retryTimer: ReturnType<typeof setTimeout> | null = null;
  private stopped = true;
  private waiters: Waiter[] = [];
  private lastDownReason = "";

  constructor(opts: {
    url: string;
    logger?: Logger;
    makeWs?: WsFactory;
    reconnectMs?: readonly number[];
    confirmTimeoutMs?: number;
    onChange?: (view: DirectorView) => void;
  }) {
    if (!/^ws:\/\/127\.0\.0\.1:\d+$/.test(opts.url)) throw new Error("the director is only ever reached on ws://127.0.0.1:<port>");
    this.url = opts.url;
    this.logger = opts.logger ?? silentLogger;
    this.makeWs = opts.makeWs ?? ((u) => new WebSocket(u) as unknown as WsLike);
    this.reconnectMs = opts.reconnectMs ?? TIMING.reconnectMs;
    this.confirmTimeoutMs = opts.confirmTimeoutMs ?? TIMING.confirmTimeoutMs;
    this.onChange = opts.onChange ?? (() => {});
  }

  view(): DirectorView {
    return { ...this.current };
  }

  start(): void {
    if (!this.stopped) return;
    this.stopped = false;
    this.connect();
  }

  stop(): void {
    this.stopped = true;
    if (this.retryTimer) clearTimeout(this.retryTimer);
    this.retryTimer = null;
    const ws = this.ws;
    this.ws = null;
    if (ws) {
      ws.onopen = ws.onmessage = ws.onclose = ws.onerror = null;
      try {
        ws.close();
      } catch {
        // already closed
      }
    }
    this.failWaiters(new LinkError("down", "the HomeKit service is stopping"));
    this.setView({ connected: false, aiMode: false, aiAvailable: false });
  }

  /**
   * Asks the director to switch AI mode, and resolves once its status shows the new setting.
   * Rejects with LinkError: "down" (no link), "refused" (the director or its status says it cannot
   * be switched), "timeout" (no confirming status in time).
   */
  setAiMode(on: boolean): Promise<void> {
    const v = this.current;
    if (!v.connected || !this.ws || this.ws.readyState !== OPEN) return Promise.reject(new LinkError("down", "the director is not reachable"));
    // "Already in that state" only while no other AI request waits for its confirmation: with Off
    // confirmed and an On on its way, an Off must still be sent, or AI would end up on.
    if (v.aiMode === on && !this.waiters.some((w) => w.kind === "ai")) return Promise.resolve();
    if (!v.aiAvailable) {
      return Promise.reject(new LinkError("refused", `AI mode cannot be switched ${on ? "on" : "off"} here${v.modelNote ? ` (${v.modelNote})` : ""}`));
    }
    return this.request({ kind: "ai", want: on }, { type: "ai", on }, `AI mode ${on ? "on" : "off"}`);
  }

  /**
   * Asks the director to set the activity level, and resolves once its status shows it. Works like
   * setAiMode (every request is sent, in order; the last one is where the director ends). Rejects
   * with LinkError: "down", "unsupported" (the director does not report the level: it is older),
   * "refused" (the director said no), "timeout".
   */
  setActivity(level: ActivityLevel): Promise<void> {
    const v = this.current;
    if (!v.connected || !this.ws || this.ws.readyState !== OPEN) return Promise.reject(new LinkError("down", "the director is not reachable"));
    if (v.activity === undefined) {
      return Promise.reject(new LinkError("unsupported", "the director does not report the activity level (it was started before the level existed; restart the frame)"));
    }
    if (v.activity === level && !this.waiters.some((w) => w.kind === "activity")) return Promise.resolve();
    return this.request({ kind: "activity", want: level }, { type: "activity", level }, `the activity level ${level}`);
  }

  /** Sends one command and waits for the status that shows `want` (or a refusal, a lost link, the timeout). */
  private request(what: { kind: "ai"; want: boolean } | { kind: "activity"; want: ActivityLevel }, command: DirectorCommand, label: string): Promise<void> {
    return new Promise<void>((resolve, reject) => {
      const waiter: Waiter = {
        ...what,
        resolve,
        reject,
        timer: setTimeout(() => {
          this.waiters = this.waiters.filter((w) => w !== waiter);
          reject(new LinkError("timeout", `the director did not confirm ${label} within ${this.confirmTimeoutMs} ms`));
        }, this.confirmTimeoutMs),
      };
      this.waiters.push(waiter);
      const msg: WireMessage = { kind: "command", command };
      try {
        this.ws!.send(JSON.stringify(msg));
      } catch (err) {
        clearTimeout(waiter.timer);
        this.waiters = this.waiters.filter((w) => w !== waiter);
        reject(new LinkError("down", `could not send to the director (${describeError(err)})`));
      }
    });
  }

  private connect(): void {
    if (this.stopped) return;
    let ws: WsLike;
    try {
      ws = this.makeWs(this.url);
    } catch (err) {
      this.onDown(`could not open the connection (${describeError(err)})`);
      return;
    }
    this.ws = ws;
    ws.onopen = () => {
      if (this.ws !== ws) return;
      const hello: WireMessage = { kind: "hello", protocol: PROTOCOL_VERSION, role: "tool" };
      ws.send(JSON.stringify(hello));
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      this.onMessage(typeof ev.data === "string" ? ev.data : String(ev.data));
    };
    ws.onerror = () => {
      // A close follows; the reason is reported there.
    };
    ws.onclose = () => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.onDown(this.current.connected ? "the connection closed" : "no director answers");
    };
  }

  private onMessage(text: string): void {
    let msg: unknown;
    try {
      msg = JSON.parse(text);
    } catch {
      return;
    }
    if (typeof msg !== "object" || msg === null) return;
    const m = msg as Record<string, unknown>;
    if (m.kind === "hello") {
      if (m.protocol !== PROTOCOL_VERSION) this.logger.warn(`the director speaks protocol ${String(m.protocol)}, this service ${PROTOCOL_VERSION}`);
      return;
    }
    if (m.kind === "status" && typeof m.status === "object" && m.status !== null) {
      const s = m.status as Record<string, unknown>;
      const next: DirectorView = { connected: true, aiMode: s.aiMode === true, aiAvailable: s.aiAvailable === true };
      if (typeof s.modelNote === "string") next.modelNote = s.modelNote.slice(0, 200);
      if ((ACTIVITY_LEVELS as readonly unknown[]).includes(s.activity)) next.activity = s.activity as ActivityLevel;
      this.attempt = 0;
      this.lastDownReason = "";
      this.setView(next);
      for (const w of [...this.waiters]) {
        if (w.kind === "ai" ? w.want === next.aiMode : w.want === next.activity) {
          clearTimeout(w.timer);
          this.waiters = this.waiters.filter((x) => x !== w);
          w.resolve();
        }
      }
      return;
    }
    if (m.kind === "error") {
      const code = typeof m.code === "string" ? m.code : "";
      const message = typeof m.message === "string" ? m.message.slice(0, 300) : "error";
      if (code === "unsupported_protocol") {
        this.logger.error(`the director refused this service: ${message}`);
        this.ws?.close();
        return;
      }
      // ai_unavailable concerns AI mode only; the other refusals do not say which command, so they
      // answer every waiting request.
      const which = code === "ai_unavailable" ? (w: Waiter) => w.kind === "ai" : () => true;
      if (REFUSALS.has(code) && this.waiters.some(which)) {
        this.logger.info(`the director refused a change: ${message}`);
        this.failWaiters(new LinkError("refused", message), which);
      }
    }
  }

  private onDown(reason: string): void {
    this.failWaiters(new LinkError("down", `the director link went down (${reason})`));
    this.setView({ connected: false, aiMode: false, aiAvailable: false });
    if (reason !== this.lastDownReason) {
      this.logger.warn(`director link down (${reason}): AI Mode and Lively answer "No Response" until it is back`);
      this.lastDownReason = reason;
    }
    if (this.stopped) return;
    const delay = this.reconnectMs[Math.min(this.attempt, this.reconnectMs.length - 1)] ?? 30_000;
    this.attempt += 1;
    this.retryTimer = setTimeout(() => {
      this.retryTimer = null;
      this.connect();
    }, delay);
    this.retryTimer.unref?.();
  }

  private failWaiters(err: LinkError, which: (w: Waiter) => boolean = () => true): void {
    const list = this.waiters.filter(which);
    this.waiters = this.waiters.filter((w) => !which(w));
    for (const w of list) {
      clearTimeout(w.timer);
      w.reject(err);
    }
  }

  private setView(next: DirectorView): void {
    const before = this.current;
    this.current = next;
    const changed = before.connected !== next.connected || before.aiMode !== next.aiMode || before.aiAvailable !== next.aiAvailable || before.activity !== next.activity;
    if (!changed) return;
    if (next.connected) {
      const lively = next.activity ? `activity level ${next.activity}` : "the director does not report the activity level (Lively shows moderate and cannot be set)";
      this.logger.info(`director link up: AI Mode ${next.aiMode ? "on" : "off"} (${next.aiAvailable ? "can be switched from Home" : `cannot be switched here${next.modelNote ? `: ${next.modelNote}` : ""}`}); ${lively}`);
    }
    try {
      this.onChange(this.view());
    } catch (err) {
      this.logger.error(`director view handler failed: ${describeError(err)}`);
    }
  }
}
