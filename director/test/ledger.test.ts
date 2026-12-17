import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { DEFAULT_LIMITS, requestCostUsd } from "../src/config.ts";
import type { SpendingLimits } from "../src/config.ts";
import { UsageLedger, localDateKey } from "../src/ledger.ts";
import { cleanupTmp, clock, makeTmpDir } from "./helpers.ts";

let dir: string;
let file: string;
beforeEach(() => {
  dir = makeTmpDir();
  file = path.join(dir, "usage.json");
});
afterEach(() => cleanupTmp(dir));

const ledgerWith = (limits: Partial<SpendingLimits>, now: () => number) => new UsageLedger({ filePath: file, limits: { ...DEFAULT_LIMITS, ...limits }, now });

describe("usage ledger and spending limits", () => {
  it("starts empty and writes nothing until the first request", () => {
    const c = clock();
    const l = ledgerWith({}, c.now);
    expect(l.today()).toMatchObject({ date: localDateKey(c.now()), requests: 0, estimatedCostUsd: 0 });
    expect(fs.existsSync(file)).toBe(false);
  });

  it("reserves at worst case before sending, then settles to the reported usage", () => {
    const c = clock();
    const l = ledgerWith({}, c.now);
    const r = l.reserve(600, 200);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const onDisk = JSON.parse(fs.readFileSync(file, "utf8"));
    expect(onDisk.today.requests).toBe(1);
    expect(onDisk.today.estimatedCostUsd).toBeCloseTo(requestCostUsd(DEFAULT_LIMITS, 600, 200), 12);
    l.settle(r.reservation, { kind: "actual", inputTokens: 400, outputTokens: 80 });
    const t = l.today();
    expect(t).toMatchObject({ requests: 1, inputTokens: 400, outputTokens: 80 });
    expect(t.estimatedCostUsd).toBeCloseTo((400 * 0.35 + 80 * 0.75) / 1e6, 12);
  });

  it("settle variants: estimate keeps worst case, rejected drops cost, not_sent refunds the request", () => {
    const c = clock();
    const l = ledgerWith({}, c.now);
    const a = l.reserve(100, 200);
    const b = l.reserve(100, 200);
    const d = l.reserve(100, 200);
    if (!a.ok || !b.ok || !d.ok) throw new Error("reserve failed");
    l.settle(a.reservation, { kind: "estimate" });
    l.settle(b.reservation, { kind: "rejected" });
    l.settle(d.reservation, { kind: "not_sent" });
    const t = l.today();
    expect(t.requests).toBe(2);
    expect(t.chargedAtEstimate).toBe(1);
    expect(t.estimatedCostUsd).toBeCloseTo(requestCostUsd(DEFAULT_LIMITS, 100, 200), 12);
  });

  it("daily request cap", () => {
    const c = clock();
    const l = ledgerWith({ maxRequestsPerDay: 3, maxRequestsPerMinute: 100 }, c.now);
    for (let i = 0; i < 3; i++) expect(l.reserve(10, 10).ok).toBe(true);
    const r = l.reserve(10, 10);
    expect(r.ok).toBe(false);
    if (!r.ok) {
      expect(r.reason).toMatch(/daily request cap reached \(3\/3\)/);
      expect(r.scope).toBe("day");
    }
  });

  it("per-minute cap is a rolling 60-second window", () => {
    const c = clock();
    const l = ledgerWith({ maxRequestsPerMinute: 2 }, c.now);
    expect(l.reserve(10, 10).ok).toBe(true);
    c.advance(30_000);
    expect(l.reserve(10, 10).ok).toBe(true);
    const r = l.reserve(10, 10);
    expect(!r.ok && r.scope).toBe("minute");
    c.advance(30_001);
    expect(l.reserve(10, 10).ok).toBe(true);
  });

  it("daily budget refuses a request whose worst case would cross it", () => {
    const c = clock();
    // Each reservation of 1M output tokens costs $0.75; budget $1.00 allows one.
    const l = ledgerWith({ dailyBudgetUsd: 1.0, maxOutputTokens: 1000 }, c.now);
    expect(l.reserve(0, 1_000_000).ok).toBe(true);
    const r = l.reserve(0, 1_000_000);
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toMatch(/daily budget reached/);
    // A smaller request still fits.
    expect(l.reserve(0, 100_000).ok).toBe(true);
  });

  it("budget of zero or request cap of zero blocks everything", () => {
    const c = clock();
    expect(ledgerWith({ dailyBudgetUsd: 0 }, c.now).reserve(1, 1).ok).toBe(false);
    cleanupTmp(dir);
    dir = makeTmpDir();
    file = path.join(dir, "usage.json");
    expect(ledgerWith({ maxRequestsPerDay: 0 }, c.now).reserve(1, 1).ok).toBe(false);
  });

  it("limits survive a restart (a new ledger reads the same file)", () => {
    const c = clock();
    const first = ledgerWith({ maxRequestsPerDay: 2, maxRequestsPerMinute: 2 }, c.now);
    expect(first.reserve(10, 10).ok).toBe(true);
    expect(first.reserve(10, 10).ok).toBe(true);
    const restarted = ledgerWith({ maxRequestsPerDay: 2, maxRequestsPerMinute: 2 }, c.now);
    expect(restarted.today().requests).toBe(2);
    expect(restarted.reserve(10, 10).ok).toBe(false);
  });

  it("per-minute window also survives a restart", () => {
    const c = clock();
    ledgerWith({ maxRequestsPerMinute: 1 }, c.now).reserve(10, 10);
    const r = ledgerWith({ maxRequestsPerMinute: 1 }, c.now).reserve(10, 10);
    expect(!r.ok && r.scope).toBe("minute");
  });

  it("two ledgers on one file (server and bench) share the budget", () => {
    const c = clock();
    const server = ledgerWith({ maxRequestsPerDay: 2, maxRequestsPerMinute: 10 }, c.now);
    const bench = ledgerWith({ maxRequestsPerDay: 2, maxRequestsPerMinute: 10 }, c.now);
    expect(server.reserve(10, 10).ok).toBe(true);
    expect(bench.reserve(10, 10).ok).toBe(true);
    expect(server.reserve(10, 10).ok).toBe(false);
  });

  it("rolls over at local midnight and keeps history", () => {
    const c = clock(new Date(2026, 10, 26, 23, 59, 0).getTime());
    const l = ledgerWith({ maxRequestsPerDay: 1 }, c.now);
    expect(l.reserve(10, 10).ok).toBe(true);
    expect(l.reserve(10, 10).ok).toBe(false);
    c.set(new Date(2026, 10, 27, 0, 0, 30).getTime());
    expect(l.today()).toMatchObject({ date: "2026-11-27", requests: 0 });
    expect(l.reserve(10, 10).ok).toBe(true);
    expect(l.history().map((d) => d.date)).toEqual(["2026-11-26"]);
    // A restart on the new day sees the new day.
    const restarted = ledgerWith({ maxRequestsPerDay: 1 }, c.now);
    expect(restarted.today()).toMatchObject({ date: "2026-11-27", requests: 1 });
  });

  it("a request reserved before midnight and settled after it is settled on the old day", () => {
    const c = clock(new Date(2026, 10, 26, 23, 59, 59).getTime());
    const l = ledgerWith({}, c.now);
    const r = l.reserve(600, 200);
    if (!r.ok) throw new Error("reserve failed");
    c.set(new Date(2026, 10, 27, 0, 0, 1).getTime());
    l.settle(r.reservation, { kind: "actual", inputTokens: 300, outputTokens: 50 });
    expect(l.today().requests).toBe(0);
    expect(l.history()[0]).toMatchObject({ date: "2026-11-26", requests: 1, inputTokens: 300, outputTokens: 50 });
  });

  it("an unreadable ledger fails closed for the rest of the day, and that survives a restart", () => {
    const c = clock();
    fs.writeFileSync(file, "{ not json");
    const l = ledgerWith({}, c.now);
    const r = l.reserve(10, 10);
    expect(r.ok).toBe(false);
    expect(l.note()).toMatch(/unreadable/);
    expect(fs.readdirSync(dir).some((f) => f.startsWith("usage.json.unreadable-"))).toBe(true);
    expect(ledgerWith({}, c.now).reserve(10, 10).ok).toBe(false);
    c.set(new Date(2026, 10, 27, 9, 0).getTime());
    expect(ledgerWith({}, c.now).reserve(10, 10).ok).toBe(true);
  });
});
