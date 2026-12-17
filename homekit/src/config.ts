// Settings for the HomeKit service, from environment variables (the launcher sets them).
// Everything it talks to besides Apple Home is on this Mac: the director and the launcher are
// always reached on 127.0.0.1, so no setting can point it at another host.

import path from "node:path";
import { fileURLToPath } from "node:url";

/** The homekit/ folder. */
export const HOMEKIT_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

export const DEFAULTS = {
  name: "Living Frame",
  /** The HomeKit port: fixed, so a firewall choice sticks. */
  hapPort: 51826,
  directorPort: 8787,
  launcherPort: 5180,
  persistDir: path.join(HOMEKIT_ROOT, ".persist"),
} as const;

export const TIMING = {
  /** How long a write from Home waits for the director's status to confirm the new AI mode. */
  confirmTimeoutMs: 2500,
  /** Reconnect delays to the director, then the last one forever. */
  reconnectMs: [1000, 2000, 5000, 10_000, 30_000] as readonly number[],
  /** How often the launcher's status is read. */
  pollMs: 3000,
  /** Timeout for one read of the launcher's status. */
  pollTimeoutMs: 2000,
  /** The page sends a heartbeat every 5 s; older than this is stale. */
  heartbeatFreshMs: 20_000,
  /** After Home tries to switch a status, how long before the tile is put back to the truth. */
  statusSnapBackMs: 300,
} as const;

export interface Settings {
  name: string;
  hapPort: number;
  directorUrl: string;
  launcherStatusUrl: string;
  persistDir: string;
}

export class SettingsError extends Error {
  override name = "SettingsError";
}

function port(env: Record<string, string | undefined>, key: string, fallback: number): number {
  const raw = (env[key] ?? "").trim();
  if (raw === "") return fallback;
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1024 || n > 65535) throw new SettingsError(`${key} must be a whole number from 1024 to 65535 (got "${raw}")`);
  return n;
}

/** A name Home can show: letters, digits, spaces and a little punctuation, 1 to 40 characters. */
const NAME_RE = /^[\p{L}\p{N}][\p{L}\p{N} '\-.]{0,39}$/u;

export function loadSettings(env: Record<string, string | undefined> = process.env): Settings {
  const name = (env.HOMEKIT_NAME ?? "").trim() || DEFAULTS.name;
  if (!NAME_RE.test(name)) throw new SettingsError("HOMEKIT_NAME must be 1 to 40 letters, digits, spaces or '-. and start with a letter or digit");
  const dirRaw = (env.HOMEKIT_PERSIST_DIR ?? "").trim();
  if (dirRaw !== "" && !path.isAbsolute(dirRaw)) throw new SettingsError("HOMEKIT_PERSIST_DIR must be an absolute path");
  const directorPort = port(env, "HOMEKIT_DIRECTOR_PORT", DEFAULTS.directorPort);
  const launcherPort = port(env, "HOMEKIT_LAUNCHER_PORT", DEFAULTS.launcherPort);
  return {
    name,
    hapPort: port(env, "HOMEKIT_PORT", DEFAULTS.hapPort),
    directorUrl: `ws://127.0.0.1:${directorPort}`,
    launcherStatusUrl: `http://127.0.0.1:${launcherPort}/kiosk/status`,
    persistDir: dirRaw === "" ? DEFAULTS.persistDir : path.resolve(dirRaw),
  };
}
