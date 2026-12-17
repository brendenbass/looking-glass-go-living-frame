// Settings for the "Go Frame" accessory (the Looking Glass Go's screen in Apple Home), from
// environment variables. The LaunchAgent sets none of them, so the defaults below are what runs.
//
//   GO_FRAME_NAME         the name in Home (default "Go Frame")
//   GO_FRAME_PORT         the HomeKit port (default 51827; the Living Frame service uses 51826)
//   GO_FRAME_PERSIST_DIR  the pairing folder, absolute, outside the repository
//                         (default ~/Library/Application Support/living-frame/go-frame-home)
//   GO_FRAME_HOST         the Go's host name (default lkg.local)
//   GO_FRAME_USER         the user on the Go (default lkg)
//   GO_FRAME_KEY          the ssh key, absolute (default ~/.ssh/living_frame_go)
//
// Name, port and pairing folder go through the Living Frame service's own checks (config.ts), so
// both follow the same rules; their messages are given this accessory's variable names.

import os from "node:os";
import path from "node:path";
import { HOMEKIT_ROOT, SettingsError, loadSettings } from "../config.ts";

/** The repository (homekit/..): a pairing folder inside it could be committed. */
export const REPO_ROOT = path.resolve(HOMEKIT_ROOT, "..");

export const GO_FRAME_DEFAULTS = {
  name: "Go Frame",
  /** The HomeKit port: fixed, so a firewall choice sticks. */
  hapPort: 51827,
  host: "lkg.local",
  user: "lkg",
  /** Relative to the home folder. */
  persistDir: path.join("Library", "Application Support", "living-frame", "go-frame-home"),
  key: path.join(".ssh", "living_frame_go"),
  /** Relative to the home folder; the LaunchAgent writes stderr here (the plist names it). */
  logFile: path.join("Library", "Logs", "living-frame", "go-frame-home.log"),
} as const;

export const GO_FRAME_TIMING = {
  /** How often the Go's screen is read. */
  pollMs: 30_000,
  /** One status read over ssh, connection included (ssh itself gives up connecting after 5 s). */
  statusTimeoutMs: 10_000,
  /**
   * One switch over ssh. The Go waits up to 4 s for the screen to follow; hap-nodejs gives a write
   * 9 s before it answers Home itself, so this stays under that.
   */
  writeTimeoutMs: 8_000,
  /** One read of the playlist, the titles and lkg-playing over ssh. */
  showTimeoutMs: 10_000,
} as const;

/** How the Mac reaches the Go. */
export interface GoTarget {
  host: string;
  user: string;
  /** Absolute path of the private key. */
  key: string;
}

export interface GoFrameSettings {
  name: string;
  hapPort: number;
  persistDir: string;
  go: GoTarget;
}

/** A DNS name or an IPv4 address: letters, digits, '-' and '.', no label starting or ending with '-'. */
const HOST_RE = /^(?=.{1,253}$)[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)*$/;
/** A Unix user name. */
const USER_RE = /^[a-z_][a-z0-9_-]{0,31}$/;
/** Nothing that could end an argument or a line. */
const CONTROL_RE = /[\u0000-\u001f\u007f]/;

function isInside(child: string, parent: string): boolean {
  const rel = path.relative(parent, child);
  return rel === "" || (!rel.startsWith("..") && !path.isAbsolute(rel));
}

export function loadGoFrameSettings(env: Record<string, string | undefined> = process.env, home: string = os.homedir()): GoFrameSettings {
  if (!path.isAbsolute(home)) throw new SettingsError("the home folder is not an absolute path");
  const persistRaw = (env.GO_FRAME_PERSIST_DIR ?? "").trim();
  if (CONTROL_RE.test(persistRaw)) throw new SettingsError("GO_FRAME_PERSIST_DIR must not contain control characters");
  let base;
  try {
    base = loadSettings({
      HOMEKIT_NAME: (env.GO_FRAME_NAME ?? "").trim() || GO_FRAME_DEFAULTS.name,
      HOMEKIT_PORT: (env.GO_FRAME_PORT ?? "").trim() || String(GO_FRAME_DEFAULTS.hapPort),
      // Always given, so the Living Frame service's folder (homekit/.persist) is never the default here.
      HOMEKIT_PERSIST_DIR: persistRaw || path.join(home, GO_FRAME_DEFAULTS.persistDir),
    });
  } catch (err) {
    if (err instanceof SettingsError) throw new SettingsError(err.message.replaceAll("HOMEKIT_", "GO_FRAME_"));
    throw err;
  }
  if (isInside(base.persistDir, REPO_ROOT)) throw new SettingsError("GO_FRAME_PERSIST_DIR must be outside the repository (the pairing keys must never be committed)");

  const host = (env.GO_FRAME_HOST ?? "").trim() || GO_FRAME_DEFAULTS.host;
  if (!HOST_RE.test(host)) throw new SettingsError("GO_FRAME_HOST must be a host name or address: letters, digits, '-' and '.', starting with a letter or digit");
  const user = (env.GO_FRAME_USER ?? "").trim() || GO_FRAME_DEFAULTS.user;
  if (!USER_RE.test(user)) throw new SettingsError("GO_FRAME_USER must be a user name: lower-case letters, digits, '_' or '-', starting with a letter or '_'");
  const keyRaw = (env.GO_FRAME_KEY ?? "").trim();
  if (keyRaw !== "" && !path.isAbsolute(keyRaw)) throw new SettingsError("GO_FRAME_KEY must be an absolute path");
  if (CONTROL_RE.test(keyRaw)) throw new SettingsError("GO_FRAME_KEY must not contain control characters");
  const key = keyRaw === "" ? path.join(home, GO_FRAME_DEFAULTS.key) : path.resolve(keyRaw);

  return { name: base.name, hapPort: base.hapPort, persistDir: base.persistDir, go: { host, user, key } };
}

// Settings for running the helper on the Go itself (homekit/go-frame/on-go/). None is set on the
// Mac, so the Mac's helper keeps its defaults: ssh and ciao.
//
//   GO_FRAME_LINK        "ssh" (default: the Mac reaches the Go) or "local" (the helper runs on the Go)
//   GO_FRAME_RUN_DIR     local link only: the player's runtime folder (default /run/user/1000)
//   GO_FRAME_DPMS        local link only: the display's DPMS file (default /sys/class/drm/card0-HDMI-A-1/dpms)
//   GO_FRAME_ADVERTISER  "ciao" (default: the library's own announcer) or "avahi" (the system's avahi-daemon)
//   GO_FRAME_LOG_FILE    where the helper's log goes, absolute; only shown to the owner by show-code
//   GO_FRAME_MEDIA_DIR   local link only: the folder the menu plays (default /home/lkg/data/media)
//   GO_FRAME_NAMES_FILE  local link only: the titles the tools write (default /home/lkg/data/held/names.json)
//   GO_FRAME_VIEWS_FILE  each view's identifier for Home, absolute (default: go-frame-views.json beside
//                        the pairing folder, in the helper's own home; never inside the pairing folder)
//
// The pairing folder on the Go's exFAT data partition: chmod there succeeds and changes nothing
// (files stay 0644, folders 0755, from the mount's fmask and dmask), so identity.ts works unchanged.

export const GO_FRAME_LOCAL_DEFAULTS = {
  runDir: "/run/user/1000",
  dpms: "/sys/class/drm/card0-HDMI-A-1/dpms",
} as const;

/** Where the player's playlist and titles are on the Go (showFiles.ts SHOW_PATHS has the same). */
export const GO_FRAME_SHOW_DEFAULTS = {
  media: "/home/lkg/data/media",
  names: "/home/lkg/data/held/names.json",
} as const;

/** The views file's name, beside the pairing folder unless GO_FRAME_VIEWS_FILE says otherwise. */
export const VIEWS_FILE_NAME = "go-frame-views.json";

export interface GoFrameRunSettings {
  link: "ssh" | "local";
  /** Where the local link looks (the same places the ssh scripts look on the Go). */
  local: { runDir: string; dpms: string };
  /** Where the local link finds the playlist and the titles. */
  show: { media: string; names: string };
  advertiser: "ciao" | "avahi";
  /** null: the Mac's log, ~/Library/Logs/living-frame/go-frame-home.log. */
  logFile: string | null;
  /** null: go-frame-views.json beside the pairing folder (viewsFileFor). */
  viewsFile: string | null;
}

/** A plain absolute path: what the Go's scripts accept (goLink.ts checks the same). */
const PLAIN_PATH_RE = /^\/[A-Za-z0-9._/-]+$/;

function oneOf<T extends string>(env: Record<string, string | undefined>, key: string, allowed: readonly T[]): T {
  const raw = (env[key] ?? "").trim();
  if (raw === "") return allowed[0]!;
  if (!(allowed as readonly string[]).includes(raw)) throw new SettingsError(`${key} must be ${allowed.map((a) => `"${a}"`).join(" or ")} (got "${raw.slice(0, 40)}")`);
  return raw as T;
}

function plainPath(env: Record<string, string | undefined>, key: string, fallback: string): string {
  const raw = (env[key] ?? "").trim();
  if (raw === "") return fallback;
  if (!PLAIN_PATH_RE.test(raw)) throw new SettingsError(`${key} must be a plain absolute path: letters, digits, '.', '_', '-' and '/'`);
  return path.posix.normalize(raw);
}

export function loadGoFrameRunSettings(env: Record<string, string | undefined> = process.env): GoFrameRunSettings {
  const link = oneOf(env, "GO_FRAME_LINK", ["ssh", "local"] as const);
  const advertiser = oneOf(env, "GO_FRAME_ADVERTISER", ["ciao", "avahi"] as const);
  const local = { runDir: plainPath(env, "GO_FRAME_RUN_DIR", GO_FRAME_LOCAL_DEFAULTS.runDir), dpms: plainPath(env, "GO_FRAME_DPMS", GO_FRAME_LOCAL_DEFAULTS.dpms) };
  const show = { media: plainPath(env, "GO_FRAME_MEDIA_DIR", GO_FRAME_SHOW_DEFAULTS.media), names: plainPath(env, "GO_FRAME_NAMES_FILE", GO_FRAME_SHOW_DEFAULTS.names) };
  const logRaw = (env.GO_FRAME_LOG_FILE ?? "").trim();
  if (logRaw !== "" && (!path.isAbsolute(logRaw) || CONTROL_RE.test(logRaw))) throw new SettingsError("GO_FRAME_LOG_FILE must be an absolute path");
  const viewsRaw = (env.GO_FRAME_VIEWS_FILE ?? "").trim();
  if (viewsRaw !== "" && (!path.isAbsolute(viewsRaw) || CONTROL_RE.test(viewsRaw))) throw new SettingsError("GO_FRAME_VIEWS_FILE must be an absolute path");
  return { link, local, show, advertiser, logFile: logRaw === "" ? null : path.resolve(logRaw), viewsFile: viewsRaw === "" ? null : path.resolve(viewsRaw) };
}

/**
 * The views file: the setting, or go-frame-views.json beside the pairing folder (on the Go
 * /var/lib/lkg/config/go-frame-home/go-frame-views.json, beside go-frame.env). Never inside the
 * pairing folder, which holds only Apple Home's own files.
 */
export function viewsFileFor(run: Pick<GoFrameRunSettings, "viewsFile">, persistDir: string): string {
  const file = run.viewsFile ?? path.join(path.dirname(path.resolve(persistDir)), VIEWS_FILE_NAME);
  if (isInside(file, path.resolve(persistDir))) throw new SettingsError("GO_FRAME_VIEWS_FILE must not be inside the pairing folder");
  return file;
}
