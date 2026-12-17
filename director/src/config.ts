import path from "node:path";
import { fileURLToPath } from "node:url";
import { EVENT_TYPES } from "./protocol.ts";
import { DEFAULT_ROAM } from "./roam.ts";
import type { RoamSettings } from "./roam.ts";
import { DEFAULT_STAGE_SCHEDULE, parseStageSchedule } from "./stage.ts";
import type { StageRule } from "./stage.ts";

/** The director/ folder. */
export const DIRECTOR_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

// ---------------------------------------------------------------------------
// Fixed facts. Changing these means editing code on purpose.
// ---------------------------------------------------------------------------

/** The only remote endpoint the director will ever call (see modelClient.ts). */
export const CEREBRAS_ENDPOINT = "https://api.cerebras.ai/v1/chat/completions";
/** The model the owner chose for text beats. */
export const MODEL_ID = "gpt-oss-120b";
/** gpt-oss-120b always reasons; "low" is its lowest documented setting. */
export const REASONING_EFFORT = "low";
/** The WebSocket server never listens on anything but loopback. */
export const BIND_HOST = "127.0.0.1";
export const DEFAULT_PORT = 8787;

// ---------------------------------------------------------------------------
// Tunable values. Defaults below; override with environment variables
// (in director/.env.local or the shell). Names are listed in .env.example.
// ---------------------------------------------------------------------------

export interface SpendingLimits {
  /** Model requests per local calendar day (every attempt counts, including the one retry). */
  maxRequestsPerDay: number;
  /** Model requests in any rolling 60-second window. */
  maxRequestsPerMinute: number;
  /** Sent as max_completion_tokens; on gpt-oss-120b this includes reasoning tokens. */
  maxOutputTokens: number;
  /** Abort a model request after this many milliseconds. */
  requestTimeoutMs: number;
  /** Estimated spend per local calendar day, in US dollars. */
  dailyBudgetUsd: number;
  /** List prices used for the estimate, US dollars per million tokens. */
  inputPricePerMTokUsd: number;
  outputPricePerMTokUsd: number;
}

export interface GatingConfig {
  /** Minimum time between any two beats. */
  globalCooldownMs: number;
  /** No second beat about the same tracked person within this time. */
  perPersonCooldownMs: number;
  /** The same kind of event (type plus coarse attributes) is ignored within this window. */
  dedupWindowMs: number;
  /** Local-time quiet hours in minutes after midnight, or null when off. */
  quietHours: { startMin: number; endMin: number } | null;
  /**
   * An event that arrives when the global cooldown has at most this long left is held as
   * "pending" and played when the cooldown ends. A newer event replaces a pending one.
   */
  pendingMaxWaitMs: number;
  /** Sounds and objects below this detector confidence are not worth a beat. */
  minConfidence: number;
  /** Events older than this when they arrive are ignored. */
  maxEventAgeMs: number;
}

/**
 * How the director was started:
 * - "mock": rules only, no network at all, the key is never read into the client.
 * - "live": the paid model is used for MODEL_EVENTS from the start, within the limits.
 * - "frame": AI-ready, AI off. The key is loaded if present, but nothing is sent to the model
 *   service until a local tool (the HomeKit service) switches AI mode on. AI mode is off at
 *   every start and is never written to disk.
 */
export type DirectorMode = "mock" | "live" | "frame";

export interface DirectorConfig {
  mode: DirectorMode;
  port: number;
  /** "localhost" means any http(s) origin on localhost, 127.0.0.1 or [::1]; else exact origins. */
  allowedOrigins: string[];
  dataDir: string;
  characterSheetPath: string;
  reasoningFormat: "hidden" | "parsed";
  limits: SpendingLimits;
  gating: GatingConfig;
  memoryRetentionDays: number;
  /** Recent beats included in the prompt so the model does not repeat itself. */
  recentBeatsInPrompt: number;
  /** Minutes of silence before an unprompted beat; 0 turns it off. */
  idleBanterMinutes: number;
  /**
   * Which events may use the paid model in live mode (event types, plus "idle" for unprompted
   * beats). Everything else is rules only.
   */
  modelEvents: ReadonlySet<string>;
  /**
   * Whether a `heard` phrase (a person's words) may be sent to the model. Off by default; when
   * off, `heard` is handled by the rules exactly like `sound: speech`.
   */
  sendHeardTextToModel: boolean;
  /** Stage schedule (local time), parsed from STAGE_SCHEDULE. */
  stageRules: StageRule[];
  /**
   * The cat walking, leaving and coming back on its own while nobody is around (roam.ts). Rules
   * only: unprompted moves never use the paid model.
   */
  roam: RoamSettings;
}

export const DEFAULT_MODEL_EVENTS = ["heard", "person_lingering", "gesture"] as const;

export const DEFAULT_LIMITS: SpendingLimits = {
  maxRequestsPerDay: 300,
  maxRequestsPerMinute: 6,
  maxOutputTokens: 200,
  requestTimeoutMs: 3000,
  dailyBudgetUsd: 0.25,
  inputPricePerMTokUsd: 0.35,
  outputPricePerMTokUsd: 0.75,
};

/**
 * Ceilings that environment variables cannot exceed (a typo such as "25" for "0.25" fails
 * at startup instead of spending). Raise them only by editing this file.
 */
export const HARD_CEILINGS = {
  maxRequestsPerDay: 2000,
  maxRequestsPerMinute: 30,
  maxOutputTokens: 1000,
  requestTimeoutMs: 15000,
  dailyBudgetUsd: 2.0,
} as const;

export const DEFAULT_GATING: GatingConfig = {
  globalCooldownMs: 25_000,
  perPersonCooldownMs: 120_000,
  dedupWindowMs: 12 * 60_000,
  quietHours: null,
  pendingMaxWaitMs: 10_000,
  minConfidence: 0.6,
  maxEventAgeMs: 30_000,
};

export class ConfigError extends Error {
  override name = "ConfigError";
}

type Env = Record<string, string | undefined>;

function readNumber(
  env: Env,
  name: string,
  fallback: number,
  rule: { min: number; max: number; integer?: boolean },
): number {
  const raw = env[name];
  if (raw === undefined || raw.trim() === "") return fallback;
  const value = Number(raw.trim());
  if (!Number.isFinite(value)) throw new ConfigError(`${name} must be a number (got "${raw}")`);
  if (rule.integer && !Number.isInteger(value)) throw new ConfigError(`${name} must be a whole number`);
  if (value < rule.min || value > rule.max) {
    throw new ConfigError(`${name} must be between ${rule.min} and ${rule.max} (got ${value})`);
  }
  return value;
}

/** Parses "22:00-07:00" into minutes after midnight. Empty means off. */
export function parseQuietHours(raw: string | undefined): GatingConfig["quietHours"] {
  if (raw === undefined || raw.trim() === "" || raw.trim().toLowerCase() === "off") return null;
  const m = /^\s*(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})\s*$/.exec(raw);
  if (!m) throw new ConfigError(`GATE_QUIET_HOURS must look like 22:00-07:00 (got "${raw}")`);
  const [h1, m1, h2, m2] = [m[1], m[2], m[3], m[4]].map(Number) as [number, number, number, number];
  if (h1 > 23 || h2 > 23 || m1 > 59 || m2 > 59) throw new ConfigError(`GATE_QUIET_HOURS has an invalid time ("${raw}")`);
  const startMin = h1 * 60 + m1;
  const endMin = h2 * 60 + m2;
  if (startMin === endMin) throw new ConfigError("GATE_QUIET_HOURS start and end must differ");
  return { startMin, endMin };
}

export function loadConfig(env: Env, opts: { rootDir?: string; modeOverride?: DirectorMode; dataDir?: string } = {}): DirectorConfig {
  const root = opts.rootDir ?? DIRECTOR_ROOT;
  const modeRaw = (opts.modeOverride ?? env.DIRECTOR_MODE ?? "mock").trim().toLowerCase() || "mock";
  if (modeRaw !== "mock" && modeRaw !== "live" && modeRaw !== "frame") throw new ConfigError(`DIRECTOR_MODE must be "mock", "live" or "frame" (got "${modeRaw}")`);

  const reasoningFormat = (env.CEREBRAS_REASONING_FORMAT ?? "").trim().toLowerCase() || "hidden";
  if (reasoningFormat !== "hidden" && reasoningFormat !== "parsed") {
    throw new ConfigError(`CEREBRAS_REASONING_FORMAT must be "hidden" or "parsed" (got "${reasoningFormat}")`);
  }

  const origins = (env.DIRECTOR_ALLOWED_ORIGINS ?? "").split(",").map((s) => s.trim()).filter(Boolean);

  const limits: SpendingLimits = {
    maxRequestsPerDay: readNumber(env, "LIMIT_REQUESTS_PER_DAY", DEFAULT_LIMITS.maxRequestsPerDay, { min: 0, max: HARD_CEILINGS.maxRequestsPerDay, integer: true }),
    maxRequestsPerMinute: readNumber(env, "LIMIT_REQUESTS_PER_MINUTE", DEFAULT_LIMITS.maxRequestsPerMinute, { min: 0, max: HARD_CEILINGS.maxRequestsPerMinute, integer: true }),
    maxOutputTokens: readNumber(env, "LIMIT_MAX_OUTPUT_TOKENS", DEFAULT_LIMITS.maxOutputTokens, { min: 16, max: HARD_CEILINGS.maxOutputTokens, integer: true }),
    requestTimeoutMs: readNumber(env, "LIMIT_REQUEST_TIMEOUT_MS", DEFAULT_LIMITS.requestTimeoutMs, { min: 250, max: HARD_CEILINGS.requestTimeoutMs, integer: true }),
    dailyBudgetUsd: readNumber(env, "LIMIT_DAILY_BUDGET_USD", DEFAULT_LIMITS.dailyBudgetUsd, { min: 0, max: HARD_CEILINGS.dailyBudgetUsd }),
    inputPricePerMTokUsd: readNumber(env, "PRICE_INPUT_PER_MTOK_USD", DEFAULT_LIMITS.inputPricePerMTokUsd, { min: 0.000001, max: 1000 }),
    outputPricePerMTokUsd: readNumber(env, "PRICE_OUTPUT_PER_MTOK_USD", DEFAULT_LIMITS.outputPricePerMTokUsd, { min: 0.000001, max: 1000 }),
  };

  const gating: GatingConfig = {
    globalCooldownMs: readNumber(env, "GATE_GLOBAL_COOLDOWN_S", DEFAULT_GATING.globalCooldownMs / 1000, { min: 0, max: 86_400 }) * 1000,
    perPersonCooldownMs: readNumber(env, "GATE_PERSON_COOLDOWN_S", DEFAULT_GATING.perPersonCooldownMs / 1000, { min: 0, max: 86_400 }) * 1000,
    dedupWindowMs: readNumber(env, "GATE_DEDUP_WINDOW_MIN", DEFAULT_GATING.dedupWindowMs / 60_000, { min: 0, max: 1440 }) * 60_000,
    quietHours: parseQuietHours(env.GATE_QUIET_HOURS),
    pendingMaxWaitMs: readNumber(env, "GATE_PENDING_MAX_WAIT_S", DEFAULT_GATING.pendingMaxWaitMs / 1000, { min: 0, max: 600 }) * 1000,
    minConfidence: readNumber(env, "GATE_MIN_CONFIDENCE", DEFAULT_GATING.minConfidence, { min: 0, max: 1 }),
    maxEventAgeMs: DEFAULT_GATING.maxEventAgeMs,
  };

  return {
    mode: modeRaw,
    port: readNumber(env, "DIRECTOR_PORT", DEFAULT_PORT, { min: 1024, max: 65_535, integer: true }),
    allowedOrigins: origins.length > 0 ? origins : ["localhost"],
    dataDir: opts.dataDir ?? path.join(root, "data"),
    characterSheetPath: path.join(root, "prompts", "characters.md"),
    reasoningFormat,
    limits,
    gating,
    memoryRetentionDays: readNumber(env, "MEMORY_RETENTION_DAYS", 14, { min: 1, max: 365, integer: true }),
    recentBeatsInPrompt: 4,
    idleBanterMinutes: readNumber(env, "IDLE_BANTER_MIN", 0, { min: 0, max: 1440 }),
    modelEvents: parseModelEvents(env.MODEL_EVENTS),
    sendHeardTextToModel: readBool(env, "SEND_HEARD_TEXT_TO_MODEL", false),
    stageRules: readStageRules(env.STAGE_SCHEDULE),
    roam: {
      enabled: readBool(env, "ROAM", DEFAULT_ROAM.enabled),
      quietMs: readNumber(env, "ROAM_QUIET_S", DEFAULT_ROAM.quietMs / 1000, { min: 0, max: 86_400 }) * 1000,
      gapScale: readNumber(env, "ROAM_GAP_SCALE", DEFAULT_ROAM.gapScale, { min: 0.05, max: 20 }),
      awayScale: readNumber(env, "ROAM_AWAY_SCALE", DEFAULT_ROAM.awayScale, { min: 0.05, max: 20 }),
    },
  };
}

function readBool(env: Env, name: string, fallback: boolean): boolean {
  const raw = (env[name] ?? "").trim().toLowerCase();
  if (raw === "") return fallback;
  if (raw === "true" || raw === "1" || raw === "yes" || raw === "on") return true;
  if (raw === "false" || raw === "0" || raw === "no" || raw === "off") return false;
  throw new ConfigError(`${name} must be true or false (got "${env[name]}")`);
}

/** Comma-separated event types (and "idle"); "none" means rules only for everything. */
export function parseModelEvents(raw: string | undefined): ReadonlySet<string> {
  const text = (raw ?? "").trim().toLowerCase();
  if (text === "") return new Set(DEFAULT_MODEL_EVENTS);
  if (text === "none") return new Set();
  const allowed = new Set<string>([...EVENT_TYPES, "idle"]);
  const items = text.split(",").map((s) => s.trim()).filter(Boolean);
  for (const item of items) {
    if (!allowed.has(item)) throw new ConfigError(`MODEL_EVENTS entry "${item}" must be one of ${[...allowed].join(", ")} (or "none")`);
  }
  return new Set(items);
}

function readStageRules(raw: string | undefined): StageRule[] {
  try {
    return parseStageSchedule(raw && raw.trim() !== "" ? raw : DEFAULT_STAGE_SCHEDULE);
  } catch (err) {
    throw new ConfigError((err as Error).message);
  }
}

/** Worst-case cost of one request at the configured list prices. */
export function requestCostUsd(limits: SpendingLimits, inputTokens: number, outputTokens: number): number {
  return (inputTokens * limits.inputPricePerMTokUsd + outputTokens * limits.outputPricePerMTokUsd) / 1_000_000;
}

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

/**
 * Browser pages always send an Origin header; Node tools (sim, tests) send none. Any web page
 * the owner visits could otherwise open ws://127.0.0.1:8787 and trigger paid calls.
 */
export function isOriginAllowed(origin: string | undefined, allowed: string[]): boolean {
  if (origin === undefined || origin === "") return true;
  for (const entry of allowed) {
    if (entry === "localhost") {
      try {
        const u = new URL(origin);
        if ((u.protocol === "http:" || u.protocol === "https:") && LOCAL_HOSTS.has(u.hostname)) return true;
      } catch {
        // Not a URL (for example the string "null"): not allowed by the localhost rule.
      }
    } else if (entry === origin) {
      return true;
    }
  }
  return false;
}
