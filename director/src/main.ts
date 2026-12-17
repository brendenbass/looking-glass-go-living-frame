import path from "node:path";
import { createApp } from "./app.ts";
import { DIRECTOR_ROOT, MODEL_ID, requestCostUsd } from "./config.ts";
import { loadEnv } from "./env.ts";
import { createLogger } from "./log.ts";
import { DEFAULT_ENV_FILE, parseDirectorArgs, resolveStartup } from "./startup.ts";

async function main(): Promise<void> {
  const argv = process.argv.slice(2);
  const parsedArgs = parseDirectorArgs(argv);
  if (!parsedArgs.ok) {
    createLogger().error(parsedArgs.message);
    process.exit(1);
  }
  // --env-file: settings (and key) from another file, for test runs; director/.env.local is then not read at all.
  const envFile = parsedArgs.args.envFile ?? DEFAULT_ENV_FILE;
  const { env, warnings, fileFound } = loadEnv(envFile);
  const rawKey = (env.CEREBRAS_API_KEY ?? "").trim();
  // The logger redacts the key from every line, whatever the mode.
  const logger = createLogger({ secrets: rawKey ? [rawKey] : [] });
  for (const w of warnings) logger.warn(w);
  if (parsedArgs.args.envFile && !fileFound) {
    logger.error(`the settings file given with --env-file does not exist: ${envFile}`);
    process.exit(1);
  }

  const startup = resolveStartup(env, argv);
  if (!startup.ok) {
    logger.error(startup.message);
    process.exit(1);
  }
  const { config, apiKey } = startup;

  const L = config.limits;
  const settingsFile = envFile === DEFAULT_ENV_FILE ? path.relative(DIRECTOR_ROOT, envFile) : envFile;
  const modeLine =
    config.mode === "frame" ? `frame (AI-ready, AI mode off; ${apiKey ? "AI mode can be switched on" : "no API key, so AI mode cannot be switched on"})` : config.mode;
  logger.info("director starting", {
    mode: modeLine,
    model: config.mode === "live" ? MODEL_ID : config.mode === "frame" ? (apiKey ? `${MODEL_ID}, only while AI mode is on` : "none (no API key)") : "none (mock: no network)",
    apiKey: config.mode === "mock" ? "not used" : apiKey ? "present (never logged)" : "missing",
    settings: fileFound ? settingsFile : `${settingsFile} (not found; defaults used)`,
    dataDir: config.dataDir,
    port: config.port,
    limits: {
      requestsPerDay: L.maxRequestsPerDay,
      requestsPerMinute: L.maxRequestsPerMinute,
      maxOutputTokens: L.maxOutputTokens,
      timeoutMs: L.requestTimeoutMs,
      dailyBudgetUsd: L.dailyBudgetUsd,
      pricesPerMTok: { input: L.inputPricePerMTokUsd, output: L.outputPricePerMTokUsd },
      worstCaseOutputCostPerRequestUsd: Number(requestCostUsd(L, 0, L.maxOutputTokens).toFixed(6)),
    },
    gating: {
      globalCooldownS: config.gating.globalCooldownMs / 1000,
      personCooldownS: config.gating.perPersonCooldownMs / 1000,
      dedupWindowMin: config.gating.dedupWindowMs / 60_000,
      quietHours: config.gating.quietHours ? "on" : "off",
    },
    idleBanterMin: config.idleBanterMinutes,
    modelEvents: config.mode === "mock" ? "none (mock)" : config.mode === "frame" ? `${[...config.modelEvents].join(",") || "none"} (only while AI mode is on)` : [...config.modelEvents],
    sendHeardTextToModel: config.sendHeardTextToModel,
    stageRules: config.stageRules.length,
  });

  let app;
  try {
    const appOpts: Parameters<typeof createApp>[0] = { config, logger };
    if (config.mode !== "mock" && apiKey) appOpts.apiKey = apiKey;
    app = await createApp(appOpts);
  } catch (err) {
    const code = (err as NodeJS.ErrnoException).code;
    logger.error(code === "EADDRINUSE" ? `port ${config.port} is already in use (is another director running?)` : "could not start", err);
    process.exit(1);
  }

  const ledgerNote = app.ledger.note();
  if (ledgerNote) logger.warn(ledgerNote);

  let shuttingDown = false;
  const shutdown = (signal: string) => {
    if (shuttingDown) {
      logger.warn("second signal: exiting now");
      process.exit(1);
    }
    shuttingDown = true;
    logger.info(`${signal} received: shutting down`);
    app
      .shutdown()
      .then(() => {
        logger.info("stopped cleanly");
        process.exit(0);
      })
      .catch((err) => {
        logger.error("error during shutdown", err);
        process.exit(1);
      });
  };
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("unhandledRejection", (err) => logger.error("unhandled rejection", err));
}

void main();
