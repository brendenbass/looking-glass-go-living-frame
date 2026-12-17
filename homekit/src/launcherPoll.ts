// The three statuses (Hologram, Camera, Microphone) come from the launcher: its
// `GET /kiosk/status` on 127.0.0.1 carries the page's last heartbeat and how old it is.
//
// Home must never show something untrue, so a status reads on only from a fresh heartbeat, and
// while the launcher cannot be read or the heartbeat is stale every status reads off (a sensor,
// if the table uses one, reads "not detected" with its fault flag set).

import { TIMING } from "./config.ts";
import type { LauncherReading } from "./rows.ts";
import { describeError, silentLogger } from "./log.ts";
import type { Logger } from "./log.ts";

export interface SensorReadings {
  /** The launcher answered and the page's heartbeat is fresh: the readings mean something. */
  ok: boolean;
  values: Record<LauncherReading, boolean>;
  /** Why the readings cannot be trusted, or "ok" (for logs). */
  why: string;
}

const NONE: Record<LauncherReading, boolean> = { hologram: false, camera: false, microphone: false };

export function faulted(why: string): SensorReadings {
  return { ok: false, values: { ...NONE }, why };
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

/**
 * Turns the launcher's status into readings. Pure.
 * - Hologram: fresh heartbeat, `hologram` is "active" and `window.pixelExact` is true.
 * - Camera: fresh heartbeat and `camera` is "running".
 * - Microphone: fresh heartbeat and `mic` is "running".
 */
export function readingsFromStatus(status: unknown, freshMs: number = TIMING.heartbeatFreshMs): SensorReadings {
  if (!isObj(status) || status.running !== true) return faulted("the launcher says the frame is not running");
  const hb = status.heartbeat;
  if (!isObj(hb)) return faulted("no heartbeat from the page yet");
  const age = hb.receivedAgoMs;
  if (typeof age !== "number" || !Number.isFinite(age) || age < 0) return faulted("the heartbeat has no age");
  if (age > freshMs) return faulted(`the page's last heartbeat is ${Math.round(age / 1000)} s old`);
  const body = hb.body;
  if (!isObj(body)) return faulted("the heartbeat is empty");
  const win = isObj(body.window) ? body.window : {};
  return {
    ok: true,
    values: {
      hologram: body.hologram === "active" && win.pixelExact === true,
      camera: body.camera === "running",
      microphone: body.mic === "running",
    },
    why: "ok",
  };
}

export type FetchFn = (url: string, init: { signal: AbortSignal }) => Promise<{ ok: boolean; status: number; json(): Promise<unknown> }>;

export class LauncherPoll {
  private readonly url: string;
  private readonly fetchImpl: FetchFn;
  private readonly intervalMs: number;
  private readonly timeoutMs: number;
  private readonly freshMs: number;
  private readonly logger: Logger;
  private readonly onChange: (r: SensorReadings) => void;
  private current: SensorReadings = faulted("not read yet");
  private timer: ReturnType<typeof setInterval> | null = null;
  private busy = false;

  constructor(opts: {
    url: string;
    fetchImpl?: FetchFn;
    intervalMs?: number;
    timeoutMs?: number;
    freshMs?: number;
    logger?: Logger;
    onChange?: (r: SensorReadings) => void;
  }) {
    if (!/^http:\/\/127\.0\.0\.1:\d+\/kiosk\/status$/.test(opts.url)) throw new Error("the launcher is only ever read on http://127.0.0.1:<port>/kiosk/status");
    this.url = opts.url;
    this.fetchImpl = opts.fetchImpl ?? ((u, init) => fetch(u, init));
    this.intervalMs = opts.intervalMs ?? TIMING.pollMs;
    this.timeoutMs = opts.timeoutMs ?? TIMING.pollTimeoutMs;
    this.freshMs = opts.freshMs ?? TIMING.heartbeatFreshMs;
    this.logger = opts.logger ?? silentLogger;
    this.onChange = opts.onChange ?? (() => {});
  }

  readings(): SensorReadings {
    return { ...this.current, values: { ...this.current.values } };
  }

  start(): void {
    if (this.timer) return;
    void this.pollOnce();
    this.timer = setInterval(() => void this.pollOnce(), this.intervalMs);
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** Reads the launcher once and applies the result. Never throws. */
  async pollOnce(): Promise<SensorReadings> {
    if (this.busy) return this.readings();
    this.busy = true;
    let next: SensorReadings;
    try {
      const res = await this.fetchImpl(this.url, { signal: AbortSignal.timeout(this.timeoutMs) });
      next = res.ok ? readingsFromStatus(await res.json(), this.freshMs) : faulted(`the launcher answered HTTP ${res.status}`);
    } catch (err) {
      next = faulted(`the launcher cannot be read (${describeError(err).slice(0, 120)})`);
    } finally {
      this.busy = false;
    }
    this.apply(next);
    return this.readings();
  }

  private apply(next: SensorReadings): void {
    const before = this.current;
    this.current = next;
    const same = before.ok === next.ok && before.values.hologram === next.values.hologram && before.values.camera === next.values.camera && before.values.microphone === next.values.microphone;
    if (same && before.why === next.why) return;
    if (!same || before.ok !== next.ok) {
      if (next.ok) {
        const v = next.values;
        this.logger.info(`statuses: hologram ${v.hologram ? "showing" : "not showing"}, camera ${v.camera ? "arriving" : "not arriving"}, microphone ${v.microphone ? "arriving" : "not arriving"}`);
      } else {
        this.logger.warn(`statuses unknown (${next.why}): all three read off in Home until they can be read again`);
      }
    }
    if (!same) {
      try {
        this.onChange(this.readings());
      } catch (err) {
        this.logger.error(`status handler failed: ${describeError(err)}`);
      }
    }
  }
}
