/**
 * npm run bench -- --yes [--n 10]
 *
 * Latency benchmark for the LIVE model. THIS SPENDS MONEY. It prints the request count and a
 * worst-case cost estimate first and refuses to send anything without --yes. Default 10
 * requests, never more than 50. Every request goes through the same usage ledger and limits
 * as the server (daily request cap, per-minute cap, daily budget, output cap, timeout).
 * Nothing runs it automatically: it is not part of install or the tests.
 */
import path from "node:path";
import { DIRECTOR_ROOT, MODEL_ID, loadConfig, requestCostUsd } from "../src/config.ts";
import type { DirectorConfig } from "../src/config.ts";
import { loadEnv } from "../src/env.ts";
import { UsageLedger } from "../src/ledger.ts";
import { createLogger } from "../src/log.ts";
import { CerebrasClient } from "../src/modelClient.ts";
import type { FetchLike } from "../src/modelClient.ts";
import { buildMessages, buildRequestBody, worstCaseInputTokens } from "../src/prompt.ts";
import type { ChatRequestBody } from "../src/prompt.ts";
import { readCharacterSheet } from "../src/app.ts";
import type { PerceptionEventType } from "../src/protocol.ts";
import { StageClock } from "../src/stage.ts";
import { parseModelContent } from "../src/validateBeat.ts";
import { EVENT_TYPES, sampleEvent } from "./sampleEvents.ts";

export const BENCH_DEFAULT_N = 10;
export const BENCH_MAX_N = 50;

export function parseBenchArgs(argv: string[]): { ok: true; n: number; yes: boolean } | { ok: false; error: string } {
  let n = BENCH_DEFAULT_N;
  let yes = false;
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]!;
    if (a === "--yes") yes = true;
    else if (a === "--n") {
      const v = Number(argv[++i]);
      if (!Number.isInteger(v) || v < 1) return { ok: false, error: "--n must be a whole number of at least 1" };
      if (v > BENCH_MAX_N) return { ok: false, error: `--n ${v} refused: at most ${BENCH_MAX_N} requests per run` };
      n = v;
    } else return { ok: false, error: `unknown argument ${a}` };
  }
  return { ok: true, n, yes };
}

/**
 * Event types the bench rotates through: the ones that may use the model in live mode
 * (MODEL_EVENTS), with `heard` only if its phrase may be sent. Falls back to gesture and
 * lingering when none are configured.
 */
export function benchEventTypes(config: DirectorConfig): PerceptionEventType[] {
  const types = EVENT_TYPES.filter((t) => config.modelEvents.has(t) && (t !== "heard" || config.sendHeardTextToModel));
  return types.length > 0 ? [...types] : ["gesture", "person_lingering"];
}

/** The request bodies the bench will send: realistic, short event prompts, as the director builds them. */
export function benchBodies(n: number, config: DirectorConfig, characterSheet: string, now: number): ChatRequestBody[] {
  const types = benchEventTypes(config);
  const stage = new StageClock(config.stageRules, () => now).current();
  const bodies: ChatRequestBody[] = [];
  for (let i = 0; i < n; i++) {
    const event = sampleEvent(types[i % types.length]!, now);
    const messages = buildMessages({ event, now: new Date(now), stage, recentBeats: [], characterSheet, includeHeardText: event.type === "heard" && config.sendHeardTextToModel });
    bodies.push(buildRequestBody(messages, { maxOutputTokens: config.limits.maxOutputTokens, reasoningFormat: config.reasoningFormat }));
  }
  return bodies;
}

export function worstCaseBenchCostUsd(bodies: ChatRequestBody[], config: DirectorConfig): number {
  return bodies.reduce((sum, b) => sum + requestCostUsd(config.limits, worstCaseInputTokens(b), b.max_completion_tokens), 0);
}

/** Nearest-rank percentiles. */
export function summarize(values: number[]): { median: number; p95: number; min: number; max: number } {
  if (values.length === 0) return { median: NaN, p95: NaN, min: NaN, max: NaN };
  const s = [...values].sort((a, b) => a - b);
  const rank = (p: number) => s[Math.min(s.length - 1, Math.max(0, Math.ceil(p * s.length) - 1))]!;
  return { median: rank(0.5), p95: rank(0.95), min: s[0]!, max: s[s.length - 1]! };
}

export interface BenchResult {
  sent: number;
  ok: number;
  latenciesMs: number[];
  inputTokens: number;
  outputTokens: number;
  reasoningTokens: number;
  validBeats: number;
  stoppedBecause?: string;
}

export async function runBench(opts: {
  bodies: ChatRequestBody[];
  client: CerebrasClient;
  ledger: UsageLedger;
  config: DirectorConfig;
  out: (line: string) => void;
  sleep?: (ms: number) => Promise<void>;
}): Promise<BenchResult> {
  const sleep = opts.sleep ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const r: BenchResult = { sent: 0, ok: 0, latenciesMs: [], inputTokens: 0, outputTokens: 0, reasoningTokens: 0, validBeats: 0 };
  for (const [i, body] of opts.bodies.entries()) {
    const worst = requestCostUsd(opts.config.limits, worstCaseInputTokens(body), body.max_completion_tokens);
    // Respect the per-minute cap by waiting; stop on any daily limit.
    for (let waited = 0; ; waited++) {
      const verdict = opts.ledger.check(worst);
      if (verdict.ok) break;
      if (verdict.scope === "day" || waited >= 70) {
        r.stoppedBecause = verdict.reason;
        opts.out(`stopping: ${verdict.reason}`);
        return r;
      }
      if (waited === 0) opts.out(`waiting: ${verdict.reason}`);
      await sleep(1000);
    }
    const res = await opts.client.complete(body);
    r.sent += res.attempts;
    if (!res.ok) {
      opts.out(`#${i + 1} failed: ${res.kind} ${res.message}`);
      if (res.kind === "limit") {
        r.stoppedBecause = res.message;
        return r;
      }
      if (res.kind === "http_4xx" || res.kind === "rate_limited") {
        r.stoppedBecause = res.message;
        opts.out("stopping: the API rejected the request");
        return r;
      }
      continue;
    }
    r.ok += 1;
    r.latenciesMs.push(res.latencyMs);
    r.inputTokens += res.usage?.inputTokens ?? 0;
    r.outputTokens += res.usage?.outputTokens ?? 0;
    r.reasoningTokens += res.usage?.reasoningTokens ?? 0;
    const parsed = parseModelContent(res.content);
    if (parsed.ok) r.validBeats += 1;
    const server = res.serverTotalTimeS !== undefined ? ` (server ${Math.round(res.serverTotalTimeS * 1000)} ms)` : "";
    const u = res.usage;
    opts.out(
      `#${i + 1}: ${res.latencyMs} ms${server}; tokens in ${u?.inputTokens ?? "?"} / out ${u?.outputTokens ?? "?"}` +
        ` (reasoning ${u?.reasoningTokens ?? "?"}); finish ${res.finishReason ?? "?"}; ` +
        (parsed.ok ? `valid: ${parsed.steps.map((st) => `${st.action}/${st.mood}`).join(" > ")}` : `INVALID: ${parsed.reason}`),
    );
  }
  return r;
}

/**
 * The whole command, with its environment and fetch injected so the refusal paths can be
 * tested without a process or a network. Returns the exit code.
 */
export async function benchMain(
  argv: string[],
  deps: { env: Record<string, string | undefined>; fetch: FetchLike; out: (line: string) => void; err: (line: string) => void; rootDir?: string },
): Promise<number> {
  const parsed = parseBenchArgs(argv);
  if (!parsed.ok) {
    deps.err(parsed.error);
    return 2;
  }
  const config = loadConfig(deps.env, deps.rootDir ? { modeOverride: "live", rootDir: deps.rootDir } : { modeOverride: "live" });
  const apiKey = (deps.env.CEREBRAS_API_KEY ?? "").trim();
  const logger = createLogger({ secrets: apiKey ? [apiKey] : [], sink: deps.err });
  const ledger = new UsageLedger({ filePath: path.join(config.dataDir, "usage.json"), limits: config.limits, logger });
  const bodies = benchBodies(parsed.n, config, readCharacterSheet(config.characterSheetPath), Date.now());
  const worst = worstCaseBenchCostUsd(bodies, config);
  const today = ledger.today();
  const L = config.limits;
  const out = deps.out;

  out(`Bench plan: ${parsed.n} request(s) to ${MODEL_ID} (paid), one at a time, for: ${benchEventTypes(config).join(", ")}.`);
  out(`Estimated cost: at most $${worst.toFixed(4)} (worst case: every request uses its full ${L.maxOutputTokens}-token output cap; real cost is usually lower).`);
  out(`At most one extra request per network error (connection failures only).`);
  out(`Today so far: ${today.requests}/${L.maxRequestsPerDay} requests, $${today.estimatedCostUsd.toFixed(4)} of $${L.dailyBudgetUsd.toFixed(2)}. The bench obeys these limits and the ${L.maxRequestsPerMinute}/min cap.`);
  if (!parsed.yes) {
    out("\nRefusing to run without --yes. To spend this, run: npm run bench -- --yes" + (parsed.n !== BENCH_DEFAULT_N ? ` --n ${parsed.n}` : ""));
    return 1;
  }
  if (!apiKey) {
    deps.err("CEREBRAS_API_KEY is not set (director/.env.local). Nothing was sent.");
    return 1;
  }

  const client = new CerebrasClient({ apiKey, fetch: deps.fetch, limits: L, ledger, logger });
  const result = await runBench({ bodies, client, ledger, config, out });
  const s = summarize(result.latenciesMs);
  const after = ledger.today();
  out("\nSummary");
  out(`  requests sent       ${result.sent} (${result.ok} answered, ${result.validBeats} valid beats)`);
  if (result.ok > 0) {
    out(`  time to completion  median ${s.median} ms, p95 ${s.p95} ms (min ${s.min}, max ${s.max})`);
    out(`  tokens              in ${result.inputTokens}, out ${result.outputTokens} (of which reasoning ${result.reasoningTokens})`);
    out(`  avg per request     in ${Math.round(result.inputTokens / result.ok)}, out ${Math.round(result.outputTokens / result.ok)}`);
  }
  out(`  ledger today        ${after.requests} requests, $${after.estimatedCostUsd.toFixed(4)}`);
  if (result.stoppedBecause) out(`  stopped early       ${result.stoppedBecause}`);
  return result.ok > 0 ? 0 : 1;
}

if (import.meta.main) {
  const { env } = loadEnv(path.join(DIRECTOR_ROOT, ".env.local"));
  benchMain(process.argv.slice(2), {
    env,
    fetch: globalThis.fetch as unknown as FetchLike,
    out: (l) => console.log(l),
    err: (l) => console.error(l),
  }).then((code) => {
    process.exitCode = code;
  });
}
