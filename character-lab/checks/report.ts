/**
 * Report types, JSON files under `reports/`, and the comparison table (one column per entry).
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

export type Status = "pass" | "fail" | "warn" | "info" | "na";

export interface CheckResult {
  id: string;
  group: string;
  label: string;
  status: Status;
  value: string;
  detail?: unknown;
}

export interface CharacterReport {
  /** False when the entry does not export a usable `createCat`. */
  provided: boolean;
  checks: CheckResult[];
  records: Record<string, number | string>;
}

export interface EntryReport {
  entry: string;
  dir: string;
  labVersion: string;
  /** The contract the entry declares (and was checked by): 3, or 2 for an old entry. */
  contractVersion: number;
  /** The bench's own contract (3). */
  benchContractVersion: number;
  three: string;
  generatedAt: string;
  entryChecks: CheckResult[];
  entryRecords: Record<string, number>;
  cat: CharacterReport;
  summary: { pass: number; warn: number; fail: number };
  ok: boolean;
}

export function summarize(report: Omit<EntryReport, "summary" | "ok">): EntryReport {
  const all = [...report.entryChecks, ...report.cat.checks];
  const count = (s: Status) => all.filter((c) => c.status === s).length;
  const summary = { pass: count("pass"), warn: count("warn"), fail: count("fail") };
  return { ...report, summary, ok: summary.fail === 0 && report.cat.provided };
}

export function writeReport(dir: string, report: EntryReport): string {
  mkdirSync(dir, { recursive: true });
  const file = join(dir, `${report.entry}.json`);
  writeFileSync(file, JSON.stringify(report, null, 2) + "\n");
  return file;
}

const MARK: Record<Status, string> = { pass: "PASS", fail: "FAIL", warn: "WARN", info: "", na: "n/a" };

function fit(text: string, width: number): string {
  return (text.length > width ? text.slice(0, width - 1) + "…" : text).padEnd(width);
}

function cell(c: CheckResult | undefined, width: number): string {
  if (!c) return "".padEnd(width);
  const mark = MARK[c.status];
  return fit(mark ? `${mark} ${c.value}` : c.value, width);
}

function formatValue(v: number | string | undefined): string {
  if (v === undefined) return "";
  if (typeof v === "string") return v;
  if (Number.isInteger(v)) return v.toLocaleString("en-US");
  return Math.abs(v) >= 100 ? v.toFixed(0) : Math.abs(v) >= 10 ? v.toFixed(1) : v.toFixed(2);
}

/** One table: rows are checks and records, one column per entry. */
export function formatTable(reports: EntryReport[], width = 44): string {
  const rows: Array<{ id: string; label: string; group: string }> = [];
  const seen = new Set<string>();
  const addRow = (c: CheckResult) => {
    if (seen.has(c.id)) return;
    seen.add(c.id);
    rows.push({ id: c.id, label: c.label, group: c.group });
  };
  for (const r of reports) {
    r.entryChecks.forEach(addRow);
    r.cat.checks.forEach(addRow);
  }
  const recordKeys: string[] = [];
  for (const r of reports) {
    for (const k of Object.keys(r.cat.records)) if (!recordKeys.includes(k)) recordKeys.push(k);
    for (const k of Object.keys(r.entryRecords)) if (!recordKeys.includes(`entry.${k}`)) recordKeys.push(`entry.${k}`);
  }
  const labelWidth = Math.max(28, ...rows.map((r) => r.label.length + 4), ...recordKeys.map((k) => k.length + 4));
  const lines: string[] = [];
  const header = "check".padEnd(labelWidth) + reports.map((r) => fit(r.entry, width)).join(" ");
  const rule = "-".repeat(header.length);
  lines.push(rule, header, rule);
  lines.push("contract".padEnd(labelWidth) + reports.map((r) => fit(r.contractVersion === r.benchContractVersion ? `${r.contractVersion}` : `${r.contractVersion} (old contract: checked by its rules)`, width)).join(" "));
  lines.push("cat".padEnd(labelWidth) + reports.map((r) => fit(r.cat.provided ? "provided" : "not provided", width)).join(" "));
  let group = "";
  for (const row of rows) {
    if (row.group !== group) {
      group = row.group;
      lines.push(`[${group}]`);
    }
    const cells = reports.map((r) => {
      if (row.group === "entry") return cell(r.entryChecks.find((c) => c.id === row.id), width);
      if (!r.cat.provided) return fit("—", width);
      return cell(r.cat.checks.find((c) => c.id === row.id), width);
    });
    lines.push(("  " + row.label).padEnd(labelWidth) + cells.join(" "));
  }
  lines.push("[record]");
  for (const key of recordKeys) {
    const cells = reports.map((r) => {
      const v = key.startsWith("entry.") ? r.entryRecords[key.slice(6)] : r.cat.provided ? r.cat.records[key] : undefined;
      return fit(formatValue(v), width);
    });
    lines.push(("  " + key).padEnd(labelWidth) + cells.join(" "));
  }
  lines.push(rule);
  for (const r of reports) {
    const note = r.contractVersion !== r.benchContractVersion ? `  (contract ${r.contractVersion} entry, checked by the contract ${r.contractVersion} rules)` : "";
    lines.push(`${r.entry}: ${r.summary.fail} fail, ${r.summary.warn} warn, ${r.summary.pass} pass` + (r.ok ? "  OK" : "  NOT OK") + note);
  }
  lines.push(rule, "Full values (materials, light, details of the worst pop) are in reports/<entry-id>.json.");
  return lines.join("\n");
}
