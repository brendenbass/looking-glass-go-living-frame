import fs from "node:fs";
import path from "node:path";
import { requestCostUsd } from "./config.ts";
import type { SpendingLimits } from "./config.ts";
import { silentLogger } from "./log.ts";
import type { Logger } from "./log.ts";

/** One local calendar day of model usage. */
export interface DayUsage {
  date: string;
  /** Requests sent to the paid model (every attempt, including the one retry). */
  requests: number;
  inputTokens: number;
  outputTokens: number;
  estimatedCostUsd: number;
  /** Requests whose usage the API did not report (timeouts, 5xx) and that were charged at the worst-case estimate. */
  chargedAtEstimate: number;
}

interface LedgerFile {
  version: 1;
  today: DayUsage;
  /** Send times (epoch ms) within the last minute, for the per-minute cap across restarts. */
  recentRequestTimes: number[];
  history: DayUsage[];
  note?: string;
}

export interface Reservation {
  date: string;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export type LimitResult = { ok: true } | { ok: false; reason: string; scope: "day" | "minute" };

export type SettleOutcome =
  /** The API reported usage: replace the reserved estimate with it. */
  | { kind: "actual"; inputTokens: number; outputTokens: number }
  /** No usage reported and the request may have run (timeout, 5xx): keep the worst-case estimate. */
  | { kind: "estimate" }
  /** The API answered with a 4xx: nothing was generated. Keep the request count, drop the cost. */
  | { kind: "rejected" }
  /** The connection never opened (DNS failure, refused): the request did not reach the API. */
  | { kind: "not_sent" };

const HISTORY_DAYS = 60;
const MINUTE_MS = 60_000;

/** Local calendar date as YYYY-MM-DD; the daily limits reset at local midnight. */
export function localDateKey(ms: number): string {
  const d = new Date(ms);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

const emptyDay = (date: string): DayUsage => ({ date, requests: 0, inputTokens: 0, outputTokens: 0, estimatedCostUsd: 0, chargedAtEstimate: 0 });

function isDay(v: unknown): v is DayUsage {
  if (typeof v !== "object" || v === null) return false;
  const d = v as Record<string, unknown>;
  return (
    typeof d.date === "string" &&
    /^\d{4}-\d{2}-\d{2}$/.test(d.date) &&
    ["requests", "inputTokens", "outputTokens", "estimatedCostUsd", "chargedAtEstimate"].every(
      (k) => typeof d[k] === "number" && Number.isFinite(d[k]) && (d[k] as number) >= 0,
    )
  );
}

function isLedger(v: unknown): v is LedgerFile {
  if (typeof v !== "object" || v === null) return false;
  const l = v as Record<string, unknown>;
  return (
    l.version === 1 &&
    isDay(l.today) &&
    Array.isArray(l.recentRequestTimes) &&
    l.recentRequestTimes.every((t) => typeof t === "number") &&
    Array.isArray(l.history) &&
    l.history.every(isDay)
  );
}

/**
 * Persistent usage ledger (director/data/usage.json) and the spending-limit checks.
 *
 * Every model request is first reserved at its worst-case cost (estimated input tokens plus
 * the full output cap), written to disk before the request is sent, and settled afterwards
 * with the usage the API returns. A crash mid-request therefore over-counts, never under-counts.
 * The file is re-read before each reservation so separate processes (the server and
 * `npm run bench`) share one budget. If the file cannot be read, today's limits are treated
 * as used up (fail closed) and the bad file is kept aside for inspection.
 */
export class UsageLedger {
  private data: LedgerFile;
  private readonly filePath: string;
  private readonly limits: SpendingLimits;
  private readonly now: () => number;
  private readonly logger: Logger;

  constructor(opts: { filePath: string; limits: SpendingLimits; now?: () => number; logger?: Logger }) {
    this.filePath = opts.filePath;
    this.limits = opts.limits;
    this.now = opts.now ?? Date.now;
    this.logger = opts.logger ?? silentLogger;
    this.data = { version: 1, today: emptyDay(localDateKey(this.now())), recentRequestTimes: [], history: [] };
    this.refresh();
  }

  get limitsInUse(): SpendingLimits {
    return this.limits;
  }

  /** Today's usage (after any day rollover). */
  today(): DayUsage {
    this.refresh();
    return { ...this.data.today };
  }

  history(): DayUsage[] {
    this.refresh();
    return this.data.history.map((d) => ({ ...d }));
  }

  note(): string | undefined {
    return this.data.note;
  }

  /** Whether a request costing at most `worstCaseCostUsd` may be sent now. */
  check(worstCaseCostUsd: number): LimitResult {
    this.refresh();
    return this.evaluate(worstCaseCostUsd);
  }

  /**
   * Checks every limit and, if allowed, records the request at its worst-case cost before it
   * is sent. Returns the reservation to settle once the response (or failure) is known.
   */
  reserve(inputTokens: number, outputTokens: number): { ok: true; reservation: Reservation } | { ok: false; reason: string; scope: "day" | "minute" } {
    this.refresh();
    const costUsd = requestCostUsd(this.limits, inputTokens, outputTokens);
    const verdict = this.evaluate(costUsd);
    if (!verdict.ok) return verdict;
    const t = this.data.today;
    t.requests += 1;
    t.inputTokens += inputTokens;
    t.outputTokens += outputTokens;
    t.estimatedCostUsd += costUsd;
    this.data.recentRequestTimes.push(this.now());
    this.save();
    return { ok: true, reservation: { date: t.date, inputTokens, outputTokens, costUsd } };
  }

  settle(res: Reservation, outcome: SettleOutcome): void {
    this.refresh();
    const day = this.data.today.date === res.date ? this.data.today : this.data.history.find((d) => d.date === res.date);
    if (!day) return;
    const undo = () => {
      day.inputTokens = Math.max(0, day.inputTokens - res.inputTokens);
      day.outputTokens = Math.max(0, day.outputTokens - res.outputTokens);
      day.estimatedCostUsd = Math.max(0, day.estimatedCostUsd - res.costUsd);
    };
    switch (outcome.kind) {
      case "actual": {
        const input = Math.max(0, Math.round(outcome.inputTokens));
        const output = Math.max(0, Math.round(outcome.outputTokens));
        undo();
        day.inputTokens += input;
        day.outputTokens += output;
        day.estimatedCostUsd += requestCostUsd(this.limits, input, output);
        break;
      }
      case "estimate":
        day.chargedAtEstimate += 1;
        break;
      case "rejected":
        undo();
        break;
      case "not_sent":
        undo();
        day.requests = Math.max(0, day.requests - 1);
        break;
    }
    this.save();
  }

  private evaluate(worstCaseCostUsd: number): LimitResult {
    const t = this.data.today;
    const L = this.limits;
    if (t.requests >= L.maxRequestsPerDay) {
      return { ok: false, scope: "day", reason: `daily request cap reached (${t.requests}/${L.maxRequestsPerDay})` };
    }
    const since = this.now() - MINUTE_MS;
    const lastMinute = this.data.recentRequestTimes.filter((x) => x > since).length;
    if (lastMinute >= L.maxRequestsPerMinute) {
      return { ok: false, scope: "minute", reason: `per-minute cap reached (${L.maxRequestsPerMinute}/min)` };
    }
    if (t.estimatedCostUsd + worstCaseCostUsd > L.dailyBudgetUsd + 1e-12) {
      return {
        ok: false,
        scope: "day",
        reason: `daily budget reached ($${t.estimatedCostUsd.toFixed(4)} spent of $${L.dailyBudgetUsd.toFixed(2)})`,
      };
    }
    return { ok: true };
  }

  private refresh(): void {
    let raw: string | undefined;
    try {
      raw = fs.readFileSync(this.filePath, "utf8");
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        this.failClosed(`could not read ${this.filePath}: ${(err as Error).message}`);
        return;
      }
    }
    if (raw !== undefined) {
      let parsed: unknown;
      try {
        parsed = JSON.parse(raw);
      } catch {
        parsed = undefined;
      }
      if (!isLedger(parsed)) {
        this.failClosed(`${this.filePath} is not a valid usage ledger`);
        return;
      }
      this.data = parsed;
    }
    this.rollover();
  }

  private rollover(): void {
    const today = localDateKey(this.now());
    if (this.data.today.date === today) return;
    if (this.data.today.requests > 0 || this.data.today.estimatedCostUsd > 0) this.data.history.push(this.data.today);
    this.data.history = this.data.history.slice(-HISTORY_DAYS);
    this.data.today = emptyDay(today);
    delete this.data.note;
    this.save();
  }

  /** Keeps the unreadable file aside and records today's limits as used up. */
  private failClosed(problem: string): void {
    const aside = `${this.filePath}.unreadable-${this.now()}`;
    try {
      fs.renameSync(this.filePath, aside);
    } catch {
      // Nothing to move or cannot move; the new ledger below still blocks spending today.
    }
    const date = localDateKey(this.now());
    this.data = {
      version: 1,
      today: { ...emptyDay(date), requests: this.limits.maxRequestsPerDay, estimatedCostUsd: this.limits.dailyBudgetUsd },
      recentRequestTimes: [],
      history: [],
      note: `ledger was unreadable (${problem}); today's limits treated as used up; old file kept as ${path.basename(aside)}`,
    };
    this.logger.error("usage ledger unreadable; model calls blocked until tomorrow", { problem, keptAs: aside });
    try {
      this.save();
    } catch (err) {
      this.logger.error("could not write a fresh usage ledger; model calls stay blocked in this process", err);
    }
  }

  private save(): void {
    const since = this.now() - MINUTE_MS;
    this.data.recentRequestTimes = this.data.recentRequestTimes.filter((t) => t > since);
    fs.mkdirSync(path.dirname(this.filePath), { recursive: true });
    const tmp = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(this.data, null, 2) + "\n");
    fs.renameSync(tmp, this.filePath);
  }
}
