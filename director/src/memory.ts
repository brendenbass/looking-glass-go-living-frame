import fs from "node:fs";
import path from "node:path";
import { silentLogger } from "./log.ts";
import type { Logger } from "./log.ts";
import type { Beat, PerceptionEvent, Stage } from "./protocol.ts";
import { checkBeat } from "./validateBeat.ts";

/**
 * An event as it is written to disk. A `heard` event's phrase is a person's words, so only its
 * length is ever recorded.
 */
export type LoggedEvent = Exclude<PerceptionEvent, { type: "heard" }> | { type: "heard"; ts: number; chars: number };

export function eventForLog(e: PerceptionEvent): LoggedEvent {
  return e.type === "heard" ? { type: "heard", ts: e.ts, chars: e.text.length } : e;
}

/**
 * Append-only text memory: one JSON object per line in director/data/memory.jsonl.
 * Holds events (heard phrases reduced to their length), the decision taken, the beats sent and
 * stage changes. Text only; no images ever. Entries older than the retention setting are
 * removed at start-up and once a day.
 */
export type MemoryEntry =
  | { ts: number; kind: "event"; event: LoggedEvent; decision: string }
  | { ts: number; kind: "beat"; beat: Beat; note?: string }
  | { ts: number; kind: "stage"; stage: Stage };

/** What callers pass in: events still carry their full form and are reduced here. */
export type MemoryInput =
  | { ts: number; kind: "event"; event: PerceptionEvent; decision: string }
  | { ts: number; kind: "beat"; beat: Beat; note?: string }
  | { ts: number; kind: "stage"; stage: Stage };

const DAY_MS = 86_400_000;

export class MemoryLog {
  readonly filePath: string;
  private readonly retentionMs: number;
  private readonly now: () => number;
  private readonly logger: Logger;
  private readonly recent: Beat[] = [];
  private readonly keepRecent: number;
  private lastPrune = 0;

  constructor(opts: { dir: string; retentionDays: number; keepRecent?: number; now?: () => number; logger?: Logger }) {
    this.filePath = path.join(opts.dir, "memory.jsonl");
    this.retentionMs = opts.retentionDays * DAY_MS;
    this.keepRecent = opts.keepRecent ?? 8;
    this.now = opts.now ?? Date.now;
    this.logger = opts.logger ?? silentLogger;
  }

  /**
   * Creates the folder, prunes old lines and reloads the last few beats for the prompt. Beats
   * from older protocol versions (two characters, speech) fail the current check and are skipped.
   */
  init(): void {
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const kept = this.prune();
    for (const entry of kept) if (entry.kind === "beat" && checkBeat(entry.beat) === null) this.pushRecent(entry.beat);
  }

  append(input: MemoryInput): void {
    const entry: MemoryEntry = input.kind === "event" ? { ...input, event: eventForLog(input.event) } : input;
    if (entry.kind === "beat") this.pushRecent(entry.beat);
    try {
      fs.appendFileSync(this.filePath, JSON.stringify(entry) + "\n");
    } catch (err) {
      this.logger.error("could not append to memory log", err);
    }
    if (this.now() - this.lastPrune > DAY_MS) this.prune();
  }

  recentBeats(n: number): Beat[] {
    return this.recent.slice(-n);
  }

  /** Rewrites the file without entries older than the retention window. Returns what was kept. */
  prune(): MemoryEntry[] {
    this.lastPrune = this.now();
    if (!fs.existsSync(this.filePath)) return [];
    const cutoff = this.now() - this.retentionMs;
    const kept: MemoryEntry[] = [];
    let dropped = 0;
    for (const line of fs.readFileSync(this.filePath, "utf8").split("\n")) {
      if (!line.trim()) continue;
      try {
        const entry = JSON.parse(line) as MemoryEntry;
        if (typeof entry.ts === "number" && entry.ts >= cutoff) kept.push(entry);
        else dropped++;
      } catch {
        dropped++;
      }
    }
    if (dropped > 0) {
      const tmp = `${this.filePath}.tmp`;
      fs.writeFileSync(tmp, kept.map((e) => JSON.stringify(e) + "\n").join(""));
      fs.renameSync(tmp, this.filePath);
      this.logger.info("memory log pruned", { dropped, kept: kept.length });
    }
    return kept;
  }

  private pushRecent(beat: Beat): void {
    this.recent.push(beat);
    if (this.recent.length > this.keepRecent) this.recent.splice(0, this.recent.length - this.keepRecent);
  }
}
