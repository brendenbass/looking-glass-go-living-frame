import path from "node:path";
import { ConfigError, DIRECTOR_ROOT, loadConfig } from "./config.ts";
import type { DirectorConfig, DirectorMode } from "./config.ts";

/** The owner's real settings file, read when no --env-file is given. */
export const DEFAULT_ENV_FILE = path.join(DIRECTOR_ROOT, ".env.local");

export interface DirectorArgs {
  /** --mock, --live or --frame (at most one). */
  mode?: DirectorMode;
  /** --env-file <path>: read settings from this file instead of director/.env.local. */
  envFile?: string;
  /** --data-dir <path>: keep the ledger and memory log here (only together with --env-file). */
  dataDir?: string;
}

/**
 * Reads the director's own command-line flags. Unknown arguments are ignored, as before.
 * Conflicting mode flags are refused, so `npm run start:frame -- --live` cannot quietly go live.
 */
export function parseDirectorArgs(argv: string[]): { ok: true; args: DirectorArgs } | { ok: false; message: string } {
  const args: DirectorArgs = {};
  const modes = (["mock", "live", "frame"] as const).filter((m) => argv.includes(`--${m}`));
  if (modes.length > 1) return { ok: false, message: `give only one of --mock, --live and --frame (got ${modes.map((m) => `--${m}`).join(" ")})` };
  if (modes[0]) args.mode = modes[0];
  for (const [flag, key] of [["--env-file", "envFile"], ["--data-dir", "dataDir"]] as const) {
    const i = argv.indexOf(flag);
    if (i < 0) continue;
    const v = argv[i + 1];
    if (v === undefined || v.startsWith("--") || v.trim() === "") return { ok: false, message: `${flag} needs a path` };
    args[key] = path.resolve(v);
  }
  if (args.dataDir) {
    // The spending ledger lives in the data folder, so another folder has its own daily limits.
    // That is meant for test runs with a made-up key, never for the owner's real settings.
    if (!args.envFile) return { ok: false, message: "--data-dir is for test runs and needs --env-file <scratch settings file>" };
    if (args.envFile === DEFAULT_ENV_FILE) return { ok: false, message: "--data-dir cannot be used with the real director/.env.local (the daily spending limits live in director/data)" };
  }
  return { ok: true, args };
}

/**
 * Turns the environment and command-line flags into a config, refusing live mode when no
 * CEREBRAS_API_KEY is present. The frame start (--frame) never refuses for a missing key: it
 * starts with AI mode off, and AI mode simply cannot be switched on. Kept separate from main.ts
 * so it can be tested without starting a process.
 */
export function resolveStartup(
  env: Record<string, string | undefined>,
  argv: string[],
  opts: { rootDir?: string } = {},
): { ok: true; config: DirectorConfig; apiKey: string } | { ok: false; message: string } {
  const parsed = parseDirectorArgs(argv);
  if (!parsed.ok) return { ok: false, message: parsed.message };
  let config: DirectorConfig;
  try {
    const o: Parameters<typeof loadConfig>[1] = {};
    if (parsed.args.mode) o.modeOverride = parsed.args.mode;
    if (opts.rootDir) o.rootDir = opts.rootDir;
    if (parsed.args.dataDir) o.dataDir = parsed.args.dataDir;
    config = loadConfig(env, o);
  } catch (err) {
    if (err instanceof ConfigError) return { ok: false, message: `configuration error: ${err.message}` };
    throw err;
  }
  const apiKey = (env.CEREBRAS_API_KEY ?? "").trim();
  if (config.mode === "live" && !apiKey) {
    return {
      ok: false,
      message: "live mode refused: CEREBRAS_API_KEY is not set. Put it in director/.env.local (see .env.example) or run in mock mode.",
    };
  }
  // In mock mode the key is never used, so it is not handed on.
  return { ok: true, config, apiKey: config.mode === "mock" ? "" : apiKey };
}
