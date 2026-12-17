import fs from "node:fs";
import path from "node:path";
import { ACTIVITY_FILE } from "./activity.ts";
import type { DirectorConfig } from "./config.ts";
import { Director } from "./director.ts";
import { UsageLedger } from "./ledger.ts";
import type { Logger } from "./log.ts";
import { MemoryLog } from "./memory.ts";
import { CerebrasClient } from "./modelClient.ts";
import type { FetchLike } from "./modelClient.ts";
import { startServer } from "./server.ts";
import type { RunningServer } from "./server.ts";

export interface App {
  director: Director;
  server: RunningServer;
  ledger: UsageLedger;
  memory: MemoryLog;
  shutdown(): Promise<void>;
}

export function readCharacterSheet(filePath: string): string {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return "A small glowing ghost cat: shy, curious, affectionate on its own terms, economical with movement.";
  }
}

/**
 * Wires the pieces together. Used by main.ts and by the integration tests, which pass a
 * temporary data folder, port 0 and (for live mode and the frame start) a fake fetch.
 *
 * The model client is made in live mode, and in the frame start when a key is present. Making
 * it sends nothing; in the frame start the director calls it only while AI mode is on.
 */
export async function createApp(opts: {
  config: DirectorConfig;
  logger: Logger;
  apiKey?: string;
  fetch?: FetchLike;
  /** Tests only: fake model server URL on 127.0.0.1. */
  modelEndpoint?: string;
  now?: () => number;
  rng?: () => number;
}): Promise<App> {
  const { config, logger } = opts;
  const now = opts.now ?? Date.now;
  fs.mkdirSync(config.dataDir, { recursive: true });
  const ledger = new UsageLedger({ filePath: path.join(config.dataDir, "usage.json"), limits: config.limits, now, logger });
  const memory = new MemoryLog({ dir: config.dataDir, retentionDays: config.memoryRetentionDays, now, logger });
  memory.init();

  let client: CerebrasClient | null = null;
  if (config.mode === "live" && !opts.apiKey) throw new Error("live mode needs CEREBRAS_API_KEY");
  if ((config.mode === "live" || config.mode === "frame") && opts.apiKey) {
    const clientOpts: ConstructorParameters<typeof CerebrasClient>[0] = {
      apiKey: opts.apiKey,
      fetch: opts.fetch ?? (globalThis.fetch as unknown as FetchLike),
      limits: config.limits,
      ledger,
      logger,
      now,
    };
    if (opts.modelEndpoint) clientOpts.endpoint = opts.modelEndpoint;
    client = new CerebrasClient(clientOpts);
  }

  const directorOpts: ConstructorParameters<typeof Director>[0] = {
    config,
    ledger,
    memory,
    client,
    characterSheet: readCharacterSheet(config.characterSheetPath),
    logger,
    now,
    // The owner's activity level, kept beside the usage ledger (AI mode is deliberately not kept).
    activityFile: path.join(config.dataDir, ACTIVITY_FILE),
  };
  if (opts.rng) directorOpts.rng = opts.rng;
  const director = new Director(directorOpts);
  const server = await startServer({ director, port: config.port, allowedOrigins: config.allowedOrigins, logger });
  director.start();

  return {
    director,
    server,
    ledger,
    memory,
    shutdown: async () => {
      await director.stop();
      await server.close();
    },
  };
}
