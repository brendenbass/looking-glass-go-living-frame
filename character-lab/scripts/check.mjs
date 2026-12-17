// `npm run check [-- <entry-id> ...]`: runs the entry checks with Vitest, then prints the table.
// The exit code is Vitest's (non-zero when any check fails).
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, rmSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const ids = process.argv.slice(2).filter((a) => !a.startsWith("-"));
const env = { ...process.env };
if (ids.length) env.LAB_ENTRY = ids.join(",");

const table = resolve(root, "reports/table.txt");
rmSync(table, { force: true });
const vitest = resolve(root, "node_modules/vitest/vitest.mjs");
const result = spawnSync(process.execPath, [vitest, "run", "checks/entries.check.ts"], { cwd: root, env, stdio: "inherit" });

if (existsSync(table)) {
  process.stdout.write("\n" + readFileSync(table, "utf8"));
  process.stdout.write(`JSON reports: ${resolve(root, "reports")}/<entry-id>.json\n`);
}
process.exit(result.status ?? 1);
