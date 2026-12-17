/**
 * npm run usage
 *
 * Prints today's usage ledger (director/data/usage.json) and the limits in force. Reads local
 * files only; no network.
 */
import path from "node:path";
import { DIRECTOR_ROOT, MODEL_ID, loadConfig, requestCostUsd } from "../src/config.ts";
import { loadEnv } from "../src/env.ts";
import { UsageLedger } from "../src/ledger.ts";

function main(): void {
  const { env } = loadEnv(path.join(DIRECTOR_ROOT, ".env.local"));
  const config = loadConfig(env);
  const L = config.limits;
  const ledgerPath = path.join(config.dataDir, "usage.json");
  const ledger = new UsageLedger({ filePath: ledgerPath, limits: L });
  const t = ledger.today();
  const usd = (n: number) => `$${n.toFixed(4)}`;

  console.log(`Usage ledger: ${ledgerPath}`);
  if (ledger.note()) console.log(`NOTE: ${ledger.note()}`);
  console.log(`\nToday (${t.date}, local time) for ${MODEL_ID}`);
  console.log(`  requests        ${t.requests} of ${L.maxRequestsPerDay}`);
  console.log(`  input tokens    ${t.inputTokens}`);
  console.log(`  output tokens   ${t.outputTokens}`);
  console.log(`  estimated cost  ${usd(t.estimatedCostUsd)} of ${usd(L.dailyBudgetUsd)} budget`);
  if (t.chargedAtEstimate > 0) console.log(`  (${t.chargedAtEstimate} request(s) had no usage reported and are counted at worst case)`);

  console.log("\nLimits (defaults in src/config.ts; override in .env.local, see .env.example)");
  console.log(`  requests per day       ${L.maxRequestsPerDay}`);
  console.log(`  requests per minute    ${L.maxRequestsPerMinute}`);
  console.log(`  max output tokens      ${L.maxOutputTokens} per request (includes reasoning tokens)`);
  console.log(`  request timeout        ${L.requestTimeoutMs} ms`);
  console.log(`  daily budget           ${usd(L.dailyBudgetUsd)}`);
  console.log(`  prices                 $${L.inputPricePerMTokUsd}/M input, $${L.outputPricePerMTokUsd}/M output`);
  console.log(`  output cap cost        $${requestCostUsd(L, 0, L.maxOutputTokens).toFixed(6)} per request (input adds about $0.0002-0.0006; see npm run preview)`);

  const history = ledger.history().slice(-7);
  if (history.length > 0) {
    console.log("\nRecent days");
    for (const d of history) console.log(`  ${d.date}  ${String(d.requests).padStart(4)} requests  ${usd(d.estimatedCostUsd)}`);
  }
}

main();
