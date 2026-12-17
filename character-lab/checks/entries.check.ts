/**
 * `npm run check`: runs every check on every discovered entry (or only `LAB_ENTRY=<id>[,<id>]`),
 * writes `reports/<entry-id>.json`, and writes the comparison table to `reports/table.txt`
 * (printed by scripts/check.mjs after Vitest finishes).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterAll, expect, it } from "vitest";
import { listEntries } from "../src/registry";
import { formatTable, writeReport, type EntryReport } from "./report";
import { runEntryChecks } from "./run";
import { PROJECT_ROOT } from "./static";

const reportsDir = resolve(PROJECT_ROOT, "reports");
const filter = (process.env.LAB_ENTRY ?? "").split(",").map((s) => s.trim()).filter(Boolean);
const entries = listEntries().filter((e) => filter.length === 0 || filter.includes(e.id));
const done: EntryReport[] = [];

afterAll(() => {
  mkdirSync(reportsDir, { recursive: true });
  writeFileSync(resolve(reportsDir, "table.txt"), (done.length ? formatTable(done) : "No entries checked.") + "\n");
});

if (entries.length === 0) {
  it("finds entries", () => {
    expect(filter.length ? `no entry matches ${filter.join(",")}` : "no entries found").toBe("at least one entry");
  });
}

for (const entry of entries) {
  it(entry.id, async () => {
    const report = await runEntryChecks({ id: entry.id, dirAbs: resolve(PROJECT_ROOT, entry.dir), load: entry.load });
    writeReport(reportsDir, report);
    done.push(report);
    const failed = [...report.entryChecks, ...report.cat.checks].filter((c) => c.status === "fail").map((c) => `${c.label}: ${c.value}`);
    expect(failed, entry.id).toEqual([]);
  });
}
