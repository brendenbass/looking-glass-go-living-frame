import type { GatingConfig } from "./config.ts";
import type { PerceptionEvent, PerceptionStatus } from "./protocol.ts";

export type GateDecision =
  | { action: "go" }
  /** Hold as the single pending event and retry when the global cooldown ends. */
  | { action: "hold"; waitMs: number }
  /** `repeat`: which repeat gate skipped it (same kind of event, same person, global cooldown). */
  | { action: "skip"; reason: string; repeat?: "kind" | "person" | "cooldown" };

/** Coarse "kind" of an event for de-duplication: the type plus a few stable attributes. */
export function dedupKey(e: PerceptionEvent): string {
  switch (e.type) {
    case "person_entered":
      return `person_entered:${e.count >= 3 ? "3+" : e.count}`;
    case "person_left":
      return `person_left:${e.count === 0 ? "empty" : "others"}`;
    case "person_lingering":
    case "person_approaching":
      return e.type;
    case "gesture":
      return `gesture:${e.gesture}`;
    case "sound":
      return `sound:${e.label}`;
    case "heard":
      // Never the words: they are a person's speech and reasons are shown in status.
      return "heard";
    case "object_seen":
      return `object_seen:${e.label.toLowerCase()}`;
    case "ambient":
      return `ambient:${e.kind}:${e.value.toLowerCase()}`;
  }
}

export function personIdOf(e: PerceptionEvent): number | undefined {
  switch (e.type) {
    case "person_entered":
    case "person_lingering":
    case "person_approaching":
    case "gesture":
      return e.person.id;
    case "person_left":
      return e.personId;
    default:
      return undefined;
  }
}

export function inQuietHours(quiet: GatingConfig["quietHours"], nowMs: number): boolean {
  if (!quiet) return false;
  const d = new Date(nowMs);
  const m = d.getHours() * 60 + d.getMinutes();
  return quiet.startMin < quiet.endMin ? m >= quiet.startMin && m < quiet.endMin : m >= quiet.startMin || m < quiet.endMin;
}

const secs = (ms: number) => `${Math.ceil(ms / 1000)}s`;

/**
 * The three repeat gates' lengths. Alone they are the configured ones (`aloneWindows`); with
 * someone around the director passes shorter ones for the owner's activity level (activity.ts).
 */
export interface RepeatWindows {
  /** The same kind of event is not answered again within this long. */
  repeatMs: number;
  /** The same, for a wave or an open-hand hello. */
  waveRepeatMs: number;
  /** No second answer about the same person within this long. */
  personCooldownMs: number;
  /** At least this long between two answers. */
  globalCooldownMs: number;
}

/** The kinds that use the wave window (an open hand held up is a hello, as the page treats it). */
export const WAVE_KINDS: ReadonlySet<string> = new Set(["gesture:wave", "gesture:open_palm"]);

export function aloneWindows(cfg: GatingConfig): RepeatWindows {
  return { repeatMs: cfg.dedupWindowMs, waveRepeatMs: cfg.dedupWindowMs, personCooldownMs: cfg.perPersonCooldownMs, globalCooldownMs: cfg.globalCooldownMs };
}

/**
 * Decides whether an event is worth a beat. Runs before any model call, in every mode.
 * Order: worth-it filter, stale, unreliable perception (person_left only), quiet hours,
 * de-duplication, per-person cooldown, busy, global cooldown (with a short "pending" window).
 */
export class Gatekeeper {
  private readonly cfg: GatingConfig;
  private readonly now: () => number;
  /** Start of the global cooldown: when the last beat was sent, or when the page said it finished. */
  private lastBeatAt = Number.NEGATIVE_INFINITY;
  private readonly lastByKind = new Map<string, number>();
  private readonly lastByPerson = new Map<number, number>();

  constructor(cfg: GatingConfig, now: () => number = Date.now) {
    this.cfg = cfg;
    this.now = now;
  }

  /**
   * `bypassRepeat` skips the repeat gates (de-duplication, per-person cooldown, global cooldown):
   * the director uses it so someone arriving always reaches a sleeping, away or far-off cat.
   * `windows`: the repeat gates' lengths (absent: the configured ones, as alone).
   */
  check(e: PerceptionEvent, ctx: { busy: boolean; perception?: PerceptionStatus | undefined; bypassRepeat?: boolean; windows?: RepeatWindows }): GateDecision {
    const t = this.now();
    const c = this.cfg;
    const w = ctx.windows ?? aloneWindows(c);
    if ((e.type === "sound" || e.type === "object_seen") && e.confidence < c.minConfidence) {
      return { action: "skip", reason: `low confidence (${e.type} ${e.confidence.toFixed(2)})` };
    }
    if (t - e.ts > c.maxEventAgeMs) return { action: "skip", reason: `stale event (${e.type}, ${secs(t - e.ts)} old)` };
    // With perception not "ok", an emptied scene means the camera stalled, not that people left.
    // No status received yet counts as "ok", so pages that never send one behave as before.
    if (e.type === "person_left" && ctx.perception && ctx.perception.state !== "ok") {
      const note = ctx.perception.note ? `: ${ctx.perception.note}` : "";
      return { action: "skip", reason: `perception ${ctx.perception.state} (person_left ignored${note})` };
    }
    if (inQuietHours(c.quietHours, t)) return { action: "skip", reason: `quiet hours (${e.type})` };

    const repeat = ctx.bypassRepeat !== true;
    const kind = dedupKey(e);
    const kindWindow = WAVE_KINDS.has(kind) ? w.waveRepeatMs : w.repeatMs;
    const lastKind = this.lastByKind.get(kind);
    if (repeat && lastKind !== undefined && t - lastKind < kindWindow) {
      return { action: "skip", reason: `duplicate (${kind}, ${secs(kindWindow - (t - lastKind))} left)`, repeat: "kind" };
    }
    const pid = personIdOf(e);
    if (repeat && pid !== undefined) {
      const lastPerson = this.lastByPerson.get(pid);
      if (lastPerson !== undefined && t - lastPerson < w.personCooldownMs) {
        return { action: "skip", reason: `person cooldown (${e.type}, ${secs(w.personCooldownMs - (t - lastPerson))} left)`, repeat: "person" };
      }
    }
    if (ctx.busy) return { action: "skip", reason: `busy (${e.type} arrived while a beat was being made)` };

    const remaining = this.cooldownRemainingMs(w.globalCooldownMs);
    if (repeat && remaining > 0) {
      if (remaining <= c.pendingMaxWaitMs) return { action: "hold", waitMs: remaining };
      return { action: "skip", reason: `cooldown (${e.type}, ${secs(remaining)} left)`, repeat: "cooldown" };
    }
    return { action: "go" };
  }

  /** Global cooldown check for idle banter (no event). */
  idleAllowed(): GateDecision {
    if (inQuietHours(this.cfg.quietHours, this.now())) return { action: "skip", reason: "quiet hours (idle)" };
    const remaining = this.cooldownRemainingMs();
    if (remaining > 0) return { action: "skip", reason: `cooldown (idle, ${secs(remaining)} left)` };
    return { action: "go" };
  }

  /** `globalMs`: the global cooldown in force (absent: the configured one, as alone). */
  cooldownRemainingMs(globalMs: number = this.cfg.globalCooldownMs): number {
    return Math.max(0, this.lastBeatAt + globalMs - this.now());
  }

  get lastBeatTime(): number {
    return this.lastBeatAt;
  }

  /**
   * The page finished playing the last beat: restart the global cooldown from now. Only ever
   * moves the cooldown start later. De-duplication and per-person times stay at send time.
   */
  recordBeatDone(): void {
    this.lastBeatAt = Math.max(this.lastBeatAt, this.now());
  }

  /** Call when a beat has been sent. */
  recordBeat(e: PerceptionEvent | undefined): void {
    this.lastBeatAt = this.now();
    if (e) this.recordRepeat(e);
  }

  /**
   * Refreshes the de-duplication and per-person times for an event that got a beat, without
   * touching the global cooldown (summon beats, which only bring the cat to the viewer).
   */
  recordRepeat(e: PerceptionEvent): void {
    const t = this.now();
    this.lastByKind.set(dedupKey(e), t);
    const pid = personIdOf(e);
    if (pid !== undefined) this.lastByPerson.set(pid, t);
    // Keep the maps small.
    for (const [k, v] of this.lastByKind) if (t - v > this.cfg.dedupWindowMs) this.lastByKind.delete(k);
    for (const [k, v] of this.lastByPerson) if (t - v > this.cfg.perPersonCooldownMs) this.lastByPerson.delete(k);
  }
}
