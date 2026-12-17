// What the Mac knows about the Go's screen, kept fresh: read every 30 s and right after every
// switch. Home's reads answer from here (never by waiting on ssh); Home's writes go through
// setScreen, which succeeds only when the Go confirms the screen followed.
//
// Logs: a line when something changes (reachable or not, the screen, the file, the player) and for
// every switch; nothing while all stays the same.

import { describeError, silentLogger } from "../log.ts";
import type { Logger } from "../log.ts";
import { GoProtocolError, GoUnreachableError } from "./goLink.ts";
import type { GoLink, GoStatus, ScreenTarget } from "./goLink.ts";

export type ScreenView =
  | { reachable: true; status: GoStatus; at: number }
  | { reachable: false; why: string; since: number };

/** Why a switch failed: the Go did not answer, or the screen did not follow (the file is back to on). */
export class ScreenError extends Error {
  override name = "ScreenError";
  readonly reason: "unreachable" | "not-confirmed" | "refused";
  constructor(reason: "unreachable" | "not-confirmed" | "refused", message: string) {
    super(message);
    this.reason = reason;
  }
}

/** Whether the screen is lit: true for dpms On, false for Off/Standby/Suspend, null if not known. */
export function screenOn(view: ScreenView): boolean | null {
  if (!view.reachable || view.status.dpms === "unknown") return null;
  return view.status.dpms === "On";
}

/** Plain words for a status, for logs and the command line. */
export function describeStatus(s: GoStatus): string {
  const screen = s.dpms === "On" ? "on" : s.dpms === "unknown" ? "unknown (no DPMS reading)" : `off (dpms ${s.dpms})`;
  const file = s.file === "off" || s.file === "on" ? `says ${s.file}` : s.file === "other" ? "says something else (on)" : `${s.file} (on)`;
  const player = s.player === "running" ? "running" : s.player === "stopped" ? "not running" : "unknown";
  return `screen ${screen}; state file ${file}; player ${player}`;
}

function sameStatus(a: GoStatus, b: GoStatus): boolean {
  return a.file === b.file && a.dpms === b.dpms && a.player === b.player;
}

export class ScreenMonitor {
  private readonly link: Pick<GoLink, "status" | "write">;
  private readonly logger: Logger;
  private readonly pollMs: number;
  private readonly onChange: (view: ScreenView) => void;
  private readonly now: () => number;
  private current: ScreenView;
  /** Raised at the start and end of every switch: a read that overlaps a switch is not used. */
  private generation = 0;
  /** Switches under way; a read that ends during one is not used either. */
  private writing = 0;
  private timer: ReturnType<typeof setInterval> | null = null;
  private reading: Promise<ScreenView> | null = null;
  private readOnce = false;

  constructor(opts: { link: Pick<GoLink, "status" | "write">; pollMs: number; logger?: Logger; onChange?: (view: ScreenView) => void; now?: () => number }) {
    this.link = opts.link;
    this.pollMs = opts.pollMs;
    this.logger = opts.logger ?? silentLogger;
    this.onChange = opts.onChange ?? (() => {});
    this.now = opts.now ?? Date.now;
    this.current = { reachable: false, why: "not read yet", since: this.now() };
  }

  view(): ScreenView {
    return this.current;
  }

  /** Reads now, then every pollMs. */
  start(): void {
    if (this.timer) return;
    void this.refresh();
    this.timer = setInterval(() => void this.refresh(), this.pollMs);
    this.timer.unref?.();
  }

  stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  /** One status read (a read already under way is shared). Never rejects. */
  refresh(): Promise<ScreenView> {
    if (this.reading) return this.reading;
    const gen = this.generation;
    this.reading = (async () => {
      let next: ScreenView;
      try {
        const status = await this.link.status();
        next = { reachable: true, status, at: this.now() };
      } catch (err) {
        const why = err instanceof GoUnreachableError ? `the Go did not answer (${err.message})` : err instanceof GoProtocolError ? `the Go's answer was not understood (${err.message})` : `reading the Go failed (${describeError(err)})`;
        next = { reachable: false, why, since: this.now() };
      }
      // A switch overlapped this read: what the switch found, and the read right after it, are newer.
      if (gen === this.generation && this.writing === 0) this.apply(next);
      return this.current;
    })().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  /**
   * Switches the screen. Resolves once the Go confirms the screen followed; otherwise rejects with
   * a ScreenError (the Go then has `on` in the file again). A fresh read follows either way.
   */
  async setScreen(on: boolean, from: string): Promise<void> {
    const target: ScreenTarget = on ? "on" : "off";
    this.generation++;
    this.writing++;
    try {
      const out = await this.link.write(target);
      if (out.kind === "confirmed") {
        this.logger.info(`screen ${target} from ${from}: confirmed (dpms ${out.dpms} after about ${(out.checks * 0.2).toFixed(1)} s)`);
        const prev = this.current.reachable ? this.current.status : { player: "unknown" as const };
        this.apply({ reachable: true, status: { file: target, dpms: out.dpms, player: prev.player }, at: this.now() }, true);
        return;
      }
      if (out.kind === "not-confirmed") {
        const back = out.reverted ? "the file was put back to on" : "putting the file back to on FAILED";
        this.logger.warn(`screen ${target} from ${from}: not confirmed (dpms stayed ${out.dpms}; ${back})`);
        throw new ScreenError("not-confirmed", `the screen did not follow (dpms ${out.dpms}); ${back}`);
      }
      this.logger.warn(`screen ${target} from ${from}: the Go refused (${out.why}); nothing was changed`);
      throw new ScreenError("refused", `the Go could not take the switch (${out.why})`);
    } catch (err) {
      if (err instanceof ScreenError) throw err;
      const why = err instanceof GoUnreachableError ? `the Go did not answer (${err.message})` : err instanceof GoProtocolError ? `the Go's answer was not understood (${err.message})` : describeError(err);
      this.logger.warn(`screen ${target} from ${from}: ${why}`);
      throw new ScreenError("unreachable", why);
    } finally {
      this.writing--;
      this.generation++;
      // Right after every switch, read the truth again (after any read already under way).
      const pending = this.reading;
      void (pending ?? Promise.resolve()).then(() => this.refresh());
    }
  }

  /** Takes a new view; logs and reports only changes. */
  private apply(next: ScreenView, quiet = false): void {
    const prev = this.current;
    const first = !this.readOnce;
    if (next.reachable) {
      if (!prev.reachable) {
        if (!quiet) {
          const gap = first ? "" : ` again (after ${Math.max(0, Math.round((next.at - prev.since) / 1000))} s without an answer)`;
          this.logger.info(`the Go answers${gap}: ${describeStatus(next.status)}`);
        }
      } else if (!sameStatus(prev.status, next.status)) {
        if (!quiet) this.logger.info(`the Go's screen changed: ${describeStatus(next.status)}`);
      } else {
        // Nothing new: keep the earlier view (and its time), say nothing.
        this.readOnce = true;
        this.current = { ...prev, at: next.at };
        return;
      }
    } else {
      if (prev.reachable || first) {
        this.logger.warn(`${next.why}; Home shows "No Response" until it answers`);
      } else {
        // Still not reachable: keep the time it started, say nothing.
        this.readOnce = true;
        return;
      }
    }
    this.readOnce = true;
    this.current = next;
    this.onChange(next);
  }
}
