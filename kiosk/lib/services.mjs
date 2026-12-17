// The list of helper programs the frame runs. Built-in ones are below; more can be added
// without code in kiosk/frame.config.json (same shape, see frame.config.example.json):
//
//   { "services": [ { "name": "my-helper", "description": "...", "command": "npm",
//       "args": ["run", "start"], "cwd": "my-helper", "env": { "PORT": "51900" },
//       "health": { "type": "tcp", "port": 51900 },
//       "restart": { "policy": "always", "backoffMs": [1000, 2000, 5000, 15000, 30000], "resetAfterMs": 60000 },
//       "enabled": true } ] }
//
// The same file may also hold "page": { ... }, settings added to the kiosk page's address
// (lib/pagesettings.mjs); a file with only "page" is fine.

import fs from "node:fs";
import path from "node:path";
import { BIN, DEFAULT_PORT, DIRECTOR_PORT, HOMEKIT_PORT, PATHS } from "./config.mjs";
import { portAnswers } from "./procs.mjs";

export const BUILTIN_NAMES = new Set(["keep-awake", "director", "homekit", "camera-relay", "camera-worker", "fake-camera", "chrome", "web"]);

export function keepAwakeSpec(launcherPid = process.pid) {
  return {
    name: "keep-awake",
    description: "caffeinate: keeps the display and the Mac awake while the frame runs",
    command: BIN.caffeinate,
    // -d display, -i idle sleep, -u turns the display on at start; -w ends with the launcher.
    args: ["-d", "-i", "-u", "-w", String(launcherPid)],
    health: { type: "none" },
    restart: { policy: "always" },
  };
}

/**
 * The director, started the frame way (`npm run start:frame`): AI-ready, AI mode off. It loads the
 * owner's key if there is one but sends nothing to the model service until AI mode is switched on
 * from the Home app; it is off again at every start. If something already answers on the
 * director's port, it is left alone.
 *
 * For a separate test instance only: `envFile` (a scratch settings file with a made-up key) and
 * `dataDir` (its own ledger and memory log) are passed to the director as --env-file/--data-dir.
 */
export function directorSpec({ port = DIRECTOR_PORT, envFile = null, dataDir = null } = {}) {
  const extra = [];
  if (envFile) extra.push("--env-file", envFile);
  if (envFile && dataDir) extra.push("--data-dir", dataDir);
  return {
    name: "director",
    description: "Director, AI-ready with AI mode off (AI mode is switched in the Home app)",
    command: BIN.npm,
    args: ["run", "start:frame", ...(extra.length ? ["--", ...extra] : [])],
    cwd: PATHS.director,
    env: port === DIRECTOR_PORT ? {} : { DIRECTOR_PORT: String(port) },
    precheck: async () => {
      if (await portAnswers(port)) {
        return { skip: true, note: `already running on port ${port}, not started by me`, healthy: true };
      }
      return { skip: false };
    },
    health: { type: "tcp", port },
    restart: { policy: "always" },
    port,
  };
}

/** True when the HomeKit service's packages are installed. */
export function homekitInstalled(dir = PATHS.homekit) {
  return fs.existsSync(path.join(dir, "node_modules", "hap-nodejs", "package.json"));
}

/**
 * The HomeKit service (homekit/): the frame as one accessory in Apple Home. Started after the
 * director and restarted if it stops; skipped with a plain note while homekit/node_modules is
 * missing. It reads AI mode from the director and the three statuses from this launcher, both on
 * 127.0.0.1; only its HomeKit port faces the home network.
 *
 * `persistDir`, `name` and `hapPort` are for a separate test instance (a scratch pairing folder,
 * "Living Frame Test", another port). Normally the defaults apply.
 */
export function homekitSpec({ directorPort = DIRECTOR_PORT, webPort = DEFAULT_PORT, persistDir = null, name = null, hapPort = HOMEKIT_PORT, dir = PATHS.homekit } = {}) {
  const env = {
    HOMEKIT_DIRECTOR_PORT: String(directorPort),
    HOMEKIT_LAUNCHER_PORT: String(webPort),
    HOMEKIT_PORT: String(hapPort),
  };
  if (persistDir) env.HOMEKIT_PERSIST_DIR = persistDir;
  if (name) env.HOMEKIT_NAME = name;
  return {
    name: "homekit",
    description: "HomeKit service: the frame in Apple Home (AI Mode switch and three statuses)",
    command: BIN.node,
    // An absolute script path, so `frame stop` and `frame homekit reset` can recognise the process.
    args: [path.join(dir, "src", "main.ts")],
    cwd: dir,
    env,
    precheck: async () => {
      if (!homekitInstalled(dir)) {
        return { skip: true, note: "not started: homekit/node_modules is missing (run npm install --ignore-scripts in homekit/)" };
      }
      if (await portAnswers(hapPort)) {
        return { skip: true, note: `not started: the HomeKit port ${hapPort} is already used by another program` };
      }
      return { skip: false };
    },
    health: { type: "tcp", port: hapPort },
    restart: { policy: "always" },
    stopTimeoutMs: 6000,
    hapPort,
    persistDir: persistDir ?? PATHS.homekitPersist,
  };
}

const NAME = /^[a-z0-9][a-z0-9-]{0,40}$/;

/**
 * Validates the extra services file. Returns { specs, problems } where problems are plain
 * sentences. Invalid entries are skipped, valid ones kept.
 */
export function parseExtraServices(json, { projectRoot = PATHS.project } = {}) {
  const problems = [];
  const specs = [];
  // A file with only page settings ({ "page": { ... } }, lib/pagesettings.mjs) has no services.
  if (json && typeof json === "object" && !Array.isArray(json) && json.services === undefined && json.page !== undefined) return { specs, problems };
  const list = Array.isArray(json) ? json : json && Array.isArray(json.services) ? json.services : null;
  if (!list) return { specs, problems: ['frame.config.json should hold { "services": [ ... ] }'] };
  const seen = new Set();
  list.forEach((s, i) => {
    const where = `service ${i + 1}${s && typeof s.name === "string" ? ` (${s.name})` : ""}`;
    if (!s || typeof s !== "object") return problems.push(`${where} is not an object`);
    if (typeof s.name !== "string" || !NAME.test(s.name)) return problems.push(`${where} needs a short lowercase name (letters, digits, dashes)`);
    if (BUILTIN_NAMES.has(s.name)) return problems.push(`${where} uses a name the frame already uses`);
    if (seen.has(s.name)) return problems.push(`${where} has the same name as another service`);
    if (typeof s.command !== "string" || s.command.trim() === "") return problems.push(`${where} needs a command`);
    if (s.args !== undefined && (!Array.isArray(s.args) || s.args.some((a) => typeof a !== "string"))) {
      return problems.push(`${where} has args that are not a list of strings`);
    }
    if (s.env !== undefined && (typeof s.env !== "object" || Array.isArray(s.env) || Object.values(s.env).some((v) => typeof v !== "string"))) {
      return problems.push(`${where} has env values that are not strings`);
    }
    let health = { type: "none" };
    if (s.health !== undefined) {
      const h = s.health;
      if (h && h.type === "tcp" && Number.isInteger(h.port) && h.port > 0 && h.port < 65536) health = { type: "tcp", port: h.port };
      else if (h && h.type === "http" && typeof h.url === "string" && /^http:\/\/(127\.0\.0\.1|localhost)[:/]/.test(h.url)) health = { type: "http", url: h.url };
      else if (h && h.type === "none") health = { type: "none" };
      else return problems.push(`${where} has a health check the frame does not understand (use tcp with a port, or http with a local url)`);
    }
    const r = s.restart ?? {};
    const policy = r.policy ?? "always";
    if (!["always", "on-failure", "never"].includes(policy)) return problems.push(`${where} has an unknown restart policy`);
    if (r.backoffMs !== undefined && (!Array.isArray(r.backoffMs) || r.backoffMs.some((n) => !Number.isFinite(n) || n < 0))) {
      return problems.push(`${where} has a backoff list that is not a list of milliseconds`);
    }
    seen.add(s.name);
    const cmd = s.command === "npm" ? BIN.npm : s.command === "node" ? BIN.node : s.command;
    specs.push({
      name: s.name,
      description: typeof s.description === "string" ? s.description : "",
      command: cmd,
      args: s.args ?? [],
      cwd: path.resolve(projectRoot, typeof s.cwd === "string" ? s.cwd : "."),
      env: s.env ?? {},
      enabled: s.enabled !== false,
      health,
      restart: { policy, backoffMs: r.backoffMs, resetAfterMs: Number.isFinite(r.resetAfterMs) ? r.resetAfterMs : undefined },
      extra: true,
    });
  });
  return { specs, problems };
}

/**
 * Reads kiosk/frame.config.json once. Returns { present, json, problems }: json is undefined when
 * the file is missing or cannot be read or parsed (problems then says why, in a plain sentence).
 */
export function readFrameConfigFile(file = PATHS.extraServices) {
  let text;
  try {
    text = fs.readFileSync(file, "utf8");
  } catch (err) {
    if (err.code === "ENOENT") return { present: false, json: undefined, problems: [] };
    return { present: true, json: undefined, problems: [`frame.config.json could not be read (${err.code})`] };
  }
  try {
    return { present: true, json: JSON.parse(text), problems: [] };
  } catch (err) {
    return { present: true, json: undefined, problems: [`frame.config.json is not valid JSON (${err.message})`] };
  }
}

/** The extra services of frame.config.json; `loaded` is a readFrameConfigFile() result already in hand. */
export function readExtraServices(file = PATHS.extraServices, loaded = readFrameConfigFile(file)) {
  if (loaded.json === undefined) return { present: loaded.present, specs: [], problems: loaded.problems };
  return { present: true, ...parseExtraServices(loaded.json) };
}
