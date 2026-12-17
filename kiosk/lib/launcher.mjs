// `frame start`: brings the whole frame up and keeps it up.

import fs from "node:fs";
import path from "node:path";
import { CameraRelay } from "./camera.mjs";
import { ChromeController } from "./chrome.mjs";
import { DIRECTOR_PORT, HOMEKIT_DEFAULTS, HOMEKIT_NAME, INSTANCE_DIR, PATHS, PROJECT_ROOT } from "./config.mjs";
import { cameraSwitchedOff, readCameraConfig } from "./envfile.mjs";
import { homekitInfo } from "./homekit.mjs";
import { createLogger, RotatingLog } from "./log.mjs";
import { batteryMark, readPower, timeLeft } from "./power.mjs";
import { commandOf, isAlive } from "./procs.mjs";
import { shutOnBattery } from "./ready.mjs";
import { makeRedactor, redactDeep } from "./redact.mjs";
import { atomicWrite, describeSource, readSavedSource, requireBuiltInPage } from "./source.mjs";
import { parsePageQuery, resolvePageSettings } from "./pagesettings.mjs";
import { directorSpec, homekitInstalled, homekitSpec, keepAwakeSpec, readExtraServices, readFrameConfigFile } from "./services.mjs";
import { Supervisor } from "./supervisor.mjs";
import { createWebServer } from "./webserver.mjs";

export const VERSION = "1.0.0";

/** Reads the PID file and says whether that process is really this launcher. */
export function readLauncherPid(pidFile = PATHS.pidFile) {
  let pid = null;
  try {
    pid = Number(fs.readFileSync(pidFile, "utf8").trim());
  } catch {
    return { pid: null, running: false, stale: false };
  }
  if (!Number.isInteger(pid) || pid <= 1) return { pid: null, running: false, stale: true };
  if (!isAlive(pid)) return { pid, running: false, stale: true };
  const cmd = commandOf(pid);
  if (cmd === null) return { pid, running: false, stale: false, unverified: true };
  const ours = cmd.includes(PATHS.frameScript) || (cmd.includes("frame.mjs") && cmd.includes(" start"));
  return { pid, running: ours, stale: !ours, command: cmd };
}

/** Checks the start options for a test instance; returns a plain sentence for the first problem, or null. */
export function checkStartOptions(opts) {
  for (const [flag, v] of [["--director-port", opts.directorPort], ["--homekit-port", opts.homekitPort]]) {
    if (v !== undefined && (!Number.isInteger(v) || v < 1024 || v > 65535)) return `${flag} must be a whole number between 1024 and 65535`;
  }
  if (opts.directorDataDir && !opts.directorEnvFile) return "--director-data-dir is for test runs and needs --director-env-file <scratch settings file>";
  if (opts.directorEnvFile && !fs.existsSync(opts.directorEnvFile)) return `the settings file ${opts.directorEnvFile} does not exist`;
  if (opts.directorEnvFile === path.join(PATHS.director, ".env.local") && opts.directorDataDir) return "--director-data-dir cannot be used with the real director/.env.local";
  if (opts.homekitName !== undefined && !/^[\p{L}\p{N}][\p{L}\p{N} '\-.]{0,39}$/u.test(opts.homekitName)) return "--homekit-name must be 1 to 40 letters, digits, spaces or '-.";
  if (opts.page !== undefined) {
    const { problems } = parsePageQuery(opts.page);
    if (problems.length) return `${problems[0]}; nothing was started`;
  }
  return null;
}

export function readState(stateFile = PATHS.stateFile) {
  try {
    return JSON.parse(fs.readFileSync(stateFile, "utf8"));
  } catch {
    return null;
  }
}

function relSite(site) {
  const rel = path.relative(PROJECT_ROOT, site);
  return rel.startsWith("..") ? site : rel;
}

const TASK_NAMES = ["pose", "gestures", "faces"];
const num = (v) => (typeof v === "number" && Number.isFinite(v) ? v : undefined);
const str = (v, max = 40) => (typeof v === "string" ? v.slice(0, max) : undefined);

/**
 * The page's `senses` object (what reading the camera costs) cut down to its known fields:
 * null stays null (no camera reading in the page), anything that is not an object is dropped.
 */
export function compactSenses(s) {
  if (s === null) return null;
  if (!s || typeof s !== "object" || Array.isArray(s)) return undefined;
  const tasks = {};
  for (const name of TASK_NAMES) {
    const t = s.tasks?.[name];
    if (!t || typeof t !== "object") continue;
    tasks[name] = { status: str(t.status), targetHz: num(t.targetHz), rateHz: num(t.rateHz), avgMs: num(t.avgMs), maxMs: num(t.maxMs) };
  }
  const delegate = s.delegate === "GPU" || s.delegate === "CPU" ? s.delegate : "";
  const out = { people: num(s.people), sourceFps: num(s.sourceFps), inferenceMsPerSecond: num(s.inferenceMsPerSecond), deferredRuns: num(s.deferredRuns), delegate, tasks };
  // The wave record (2026-11-28), only when the page sends one.
  if (s.wave !== undefined) out.wave = compactWave(s.wave);
  return out;
}

/** The page's wave record (`senses.wave`) cut down to its known fields; null stays null. */
export function compactWave(w) {
  if (w === null) return null;
  if (!w || typeof w !== "object" || Array.isArray(w)) return undefined;
  const l = w.last;
  const last =
    l === null ? null : l && typeof l === "object" && !Array.isArray(l) ? { agoMs: num(l.agoMs), swingSW: num(l.swingSW), swings: num(l.swings), shoulderPx: num(l.shoulderPx), counted: typeof l.counted === "boolean" ? l.counted : undefined, why: str(l.why, 80) } : undefined;
  return { arms: num(w.arms), waves: num(w.waves), palms: num(w.palms), held: num(w.held), last };
}

/** The page's `frame` object (drawn-frame times over the last 5 s) cut down to its known fields. */
export function compactFrame(f) {
  if (f === null) return null;
  if (!f || typeof f !== "object" || Array.isArray(f)) return undefined;
  return { avgMs: num(f.avgMs), p95Ms: num(f.p95Ms), worstMs: num(f.worstMs) };
}

/** Pulls the parts of a heartbeat worth keeping, capped in size. */
export function summarizeHeartbeat(body) {
  let text;
  try {
    text = JSON.stringify(body);
  } catch {
    return null;
  }
  if (text.length <= 16_384) return body;
  const { v, at, kiosk, fps, views, hologram, hologramError, window, camera, cameraError, cameraSource, mic, micError, micSource, builtIn, director, cat, visible } = body;
  return { v, at, kiosk, fps, views, hologram, hologramError, window, camera, cameraError, cameraSource, mic, micError, micSource, builtIn, director, cat, visible, senses: compactSenses(body.senses), frame: compactFrame(body.frame), truncated: true };
}

export async function startFrame(opts) {
  const port = opts.port;
  const site = path.resolve(opts.site ?? PATHS.site);
  const directorPort = opts.directorPort ?? DIRECTOR_PORT;
  // A test instance never uses the real pairing folder, name or port unless told to.
  const hapPort = opts.homekitPort ?? HOMEKIT_DEFAULTS.port;
  const homekitName = opts.homekitName ?? HOMEKIT_DEFAULTS.name;
  const homekitDir = opts.homekitDir ? path.resolve(opts.homekitDir) : HOMEKIT_DEFAULTS.dir;
  // A separate test instance never starts the camera relay (its ports are fixed and belong to the
  // main frame) and never opens a second kiosk Chrome on the Go (headless is allowed).
  const launch = Array.isArray(opts.launchArgs) ? { v: 1, args: opts.launchArgs } : null;
  const instanceNotes = [];
  let cameraOffWhy = opts.noCamera ? "--no-camera" : null;
  if (INSTANCE_DIR) {
    if (!opts.noCamera) {
      opts = { ...opts, noCamera: true, fakeCamera: undefined };
      cameraOffWhy = "a test instance never starts the camera relay";
      instanceNotes.push("test instance: the camera relay is not started (its ports belong to the main frame)");
    }
    if (!opts.noChrome && !opts.headless) {
      opts = { ...opts, noChrome: true };
      instanceNotes.push("test instance: Chrome is not opened on the Go (use --headless for a test window)");
    }
  }
  fs.mkdirSync(PATHS.run, { recursive: true, mode: 0o700 });
  fs.mkdirSync(PATHS.logs, { recursive: true });

  const existing = readLauncherPid();
  if (existing.unverified) throw new Error("The recorded process is alive and cannot be verified from this session. Run the frame command from macOS Terminal.");
  if (existing.running && existing.pid !== process.pid) {
    console.log(`The frame is already running (pid ${existing.pid}). Use ./frame status, or ./frame stop first.`);
    return 0;
  }

  const frameConfig = readFrameConfigFile();
  const fake = INSTANCE_DIR ? undefined : opts.fakeCamera;
  const savedSource = readSavedSource();
  const page = resolvePageSettings({ config: frameConfig.json, cli: opts.page, source: fake ? null : savedSource });
  const source = describeSource(page.settings, { fake });
  if (source.builtIn && (source.camera === "device" || source.mic === "device")) requireBuiltInPage(site);
  if (!cameraOffWhy && source.active === "laptop" && !fake) cameraOffWhy = "using the laptop camera and microphone";

  // The camera first: its secrets must be known before anything is logged. Switched off, the
  // file is not read (only whether it exists is noted, so status does not call it missing).
  const camera = cameraOffWhy || fake ? cameraSwitchedOff(cameraOffWhy, PATHS.cameraEnv) : readCameraConfig(PATHS.cameraEnv);
  const relay = new CameraRelay({ camera, fake, runDir: PATHS.run, webPort: port });
  const redact = makeRedactor(relay.secrets());
  const echo = Boolean(process.stdout.isTTY) && !opts.detachedChild;
  const log = new RotatingLog(path.join(PATHS.logs, "frame.log"), { redact, echo });
  const logger = createLogger(log);
  relay.logger = logger;

  logger.info(`frame ${VERSION} starting (pid ${process.pid}, node ${process.version})${INSTANCE_DIR ? `, separate test instance in ${INSTANCE_DIR}` : ""}`);
  logger.info(
    `options: port ${port}, site ${relSite(site)}, director ${opts.noDirector ? "off" : `AI-ready with AI mode off, port ${directorPort}${opts.directorEnvFile ? ", scratch settings file" : ""}`}, homekit ${
      opts.noHomekit ? "off" : `"${homekitName}" on port ${hapPort}`
    }, camera ${fake ? `fake (${fake})` : cameraOffWhy ? "relay off" : camera.configured ? relay.camera.main.display : "none"}, chrome ${
      opts.noChrome ? "off" : opts.headless ? "headless" : "on the Go"
    }`,
  );
  for (const n of instanceNotes) logger.info(n);
  for (const p of camera.problems ?? []) logger.warn(`camera settings: ${p}`);
  for (const n of camera.notes ?? []) logger.info(`camera settings: ${n}`);

  if (existing.stale) fs.rmSync(PATHS.pidFile, { force: true });
  try {
    fs.writeFileSync(PATHS.pidFile, `${process.pid}\n`, { flag: "wx", mode: 0o600 });
  } catch (err) {
    if (err.code === "EEXIST") {
      console.log("The frame is already starting.");
      return 0;
    }
    throw err;
  }
  const startedAt = Date.now();
  const startState = { pid: process.pid, port, directorPort, homekitDir, homekitName, homekitPort: hapPort, startedAt, source, launch };
  const storeState = (fields) => {
    try {
      atomicWrite(PATHS.stateFile, JSON.stringify({ ...startState, ...fields }, null, 2));
    } catch {
      // Status remains available from the page server if the state file cannot be written.
    }
  };
  storeState({ children: [] });

  let lastHeartbeat = null;
  let lastHeartbeatKey = "";
  let power = null;
  let chrome = null;
  const supervisor = new Supervisor({ logDir: PATHS.logs, redact, logger });

  const onHeartbeat = (body, at, meta) => {
    const fromOurChrome = chrome ? chrome.onHeartbeat(body, at, meta) : false;
    // With Chrome launched by the frame, only its heartbeats describe "the page". Without it
    // (--no-chrome), any page's heartbeat is shown.
    if (chrome?.enabled && !fromOurChrome) return;
    const kept = summarizeHeartbeat(body);
    lastHeartbeat = { body: kept, receivedAt: at };
    // Log only when something the owner would care about changes.
    const key = JSON.stringify([body.hologram, body.camera, body.mic, body.director, body.window?.pixelExact, body.visible, body.cat?.entry]);
    if (key !== lastHeartbeatKey) {
      lastHeartbeatKey = key;
      logger.info(
        `page: hologram ${body.hologram ?? "?"}, camera ${body.camera ?? "?"}, microphone ${body.mic ?? "?"}, director ${body.director ?? "?"}, window ${
          body.window ? `${body.window.innerWidth}x${body.window.innerHeight}@${body.window.devicePixelRatio} exact=${body.window.pixelExact}` : "?"
        }, visible ${body.visible ?? "?"}`,
      );
    }
  };

  const extra = readExtraServices(undefined, frameConfig);
  for (const p of extra.problems) logger.warn(`frame.config.json: ${p}`);
  // Owner-chosen page settings (frame.config.json "page", then --page), added after kiosk=1.
  for (const p of page.fileProblems) logger.warn(`frame.config.json: ${p}`);
  for (const p of page.cliProblems) logger.warn(`${p}; --page is not used`);
  if (page.settings.length) logger.info(`page settings: ${page.settings.map((s) => `${s.name}=${s.value} (${s.from})`).join(", ")}; Chrome opens ${page.path}`);

  const siteOk = () => fs.existsSync(path.join(site, "index.html"));
  const homekitStatus = () => {
    const info = homekitInfo(homekitDir);
    // The service rewrites its state file every 10 s; an older one is from a run that has ended.
    const st = info.state && Date.now() - Number(info.state.updatedAt ?? 0) < 30_000 ? info.state : null;
    return {
      persistDir: homekitDir,
      paired: info.paired,
      hasIdentity: info.hasIdentity,
      resetPending: info.resetPending,
      advertised: st?.running === true && st?.advertised === true,
      directorLink: st?.running === true ? Boolean(st.director?.connected) : null,
      statusesOk: st?.running === true ? Boolean(st.statuses?.ok) : null,
    };
  };

  const getStatus = () => {
    const now = Date.now();
    const services = supervisor.status();
    const problems = [];
    if (!siteOk()) problems.push(`The page is not built (${relSite(site)}/index.html is missing): run ./frame build.`);
    for (const p of camera.problems ?? []) problems.push(`Camera settings: ${p}.`);
    for (const p of extra.problems) problems.push(`frame.config.json: ${p}.`);
    for (const p of page.fileProblems) problems.push(`frame.config.json: ${p}.`);
    // The same rule as `frame ready` (lib/ready.mjs shutOnBattery); the sleep setting is only read.
    const shut = source.requiresOpenLid ? null : shutOnBattery(power);
    if (shut === "sleeps") problems.push("The Mac is on battery and goes to sleep when the lid is shut. Connect the power adapter, or use an app such as Amphetamine with its closed-display setting so the Mac stays awake with the lid shut.");
    if (shut === "low") problems.push(`The battery is at ${power.percent} %. Connect the power adapter: the battery is too low to keep running with the lid shut.`);
    const ch = chrome?.status(now);
    if (ch?.mode === "window" && !ch.go) problems.push("The Looking Glass Go is not connected (no screen named LKG).");
    if (ch?.locked) problems.push("The screen is locked, so nothing can show on the Go. Unlock the Mac.");
    if (ch?.screenError) problems.push(`Could not read the screen list: ${ch.screenError}.`);
    const cam = relay.status(now);
    if (cam.enabled && cam.probe.state === "failed" && cam.probe.error) problems.push(`Camera: ${cam.probe.error}.`);
    for (const c of services) if (c.state === "failed") problems.push(`${c.name} stopped after a failure; see kiosk/logs/${c.name}.log.`);
    const status = {
      v: 1,
      running: true,
      version: VERSION,
      pid: process.pid,
      startedAt,
      uptimeMs: now - startedAt,
      options: {
        port,
        site: relSite(site),
        director: opts.noDirector ? "off" : "frame",
        homekit: opts.noHomekit ? "off" : "on",
        fakeCamera: fake || false,
        chrome: opts.noChrome ? "off" : opts.headless ? "headless" : "window",
        instance: INSTANCE_DIR,
      },
      web: { url: `http://localhost:${port}/`, siteShown: relSite(site), siteOk: siteOk(), ...web.stats, whepSessions: web.sessions.size },
      services,
      director: { mode: opts.noDirector ? "off" : "frame (AI-ready, AI mode off at start; switched in the Home app)", port: directorPort },
      // No secrets: pairing state and the service's own state file only (never the setup code).
      homekit: opts.noHomekit ? null : { name: homekitName, port: hapPort, installed: homekitInstalled(), ...homekitStatus() },
      camera: cam,
      source,
      chrome: ch ?? null,
      heartbeat: lastHeartbeat ? { receivedAgoMs: now - lastHeartbeat.receivedAt, receivedAt: lastHeartbeat.receivedAt, body: lastHeartbeat.body } : null,
      // The settings added to the kiosk page's address, and the address itself.
      page: { path: page.path, settings: page.settings },
      power,
      problems,
    };
    return redactDeep(status, redact);
  };

  const getWhepTarget = () => {
    const t = relay.whepTarget();
    return t.ok ? t : { ok: false, error: redact(t.error) };
  };
  const web = createWebServer({ siteDir: site, port, getWhepTarget, onHeartbeat, getStatus, logger });
  try {
    await web.listen();
  } catch (err) {
    const msg =
      err.code === "EADDRINUSE"
        ? `Port ${port} is already in use by another program, so the frame cannot start. Stop that program or use --port.`
        : `The page server could not start (${err.message}).`;
    logger.error(msg);
    if (!echo) console.error(msg);
    try {
      fs.rmSync(PATHS.pidFile, { force: true });
      fs.rmSync(PATHS.stateFile, { force: true });
    } catch {
      // ignore
    }
    return 1;
  }
  logger.info(`page server on http://localhost:${port}/ serving ${relSite(site)}${siteOk() ? "" : " (NOT BUILT: run ./frame build)"}`);

  supervisor.add(keepAwakeSpec(process.pid));
  if (!opts.noDirector) supervisor.add(directorSpec({ port: directorPort, envFile: opts.directorEnvFile ?? null, dataDir: opts.directorDataDir ?? null }));
  if (!opts.noHomekit) {
    supervisor.add(homekitSpec({ directorPort, webPort: port, persistDir: homekitDir !== PATHS.homekitPersist ? homekitDir : null, name: homekitName !== HOMEKIT_NAME ? homekitName : null, hapPort }));
    if (!homekitInstalled()) logger.warn("homekit: not started: homekit/node_modules is missing (run npm install --ignore-scripts in homekit/)");
  }
  for (const spec of relay.specs()) supervisor.add(spec);
  relay.attach(supervisor);
  for (const spec of extra.specs) supervisor.add(spec);
  supervisor.start();

  const profileDir = opts.headless ? path.join(PATHS.run, "chrome-headless-profile") : PATHS.chromeProfile;
  chrome = new ChromeController({
    origin: `http://localhost:${port}`,
    pagePath: page.path,
    forceStrategy: opts.chromeStrategy ?? null,
    profileDir,
    headless: opts.headless,
    enabled: !opts.noChrome,
    logDir: PATHS.logs,
    logger,
    runDir: PATHS.run,
  });
  chrome.start();

  const writeState = () => {
    const children = supervisor.recordedPids();
    if (chrome?.pid) children.push({ name: "chrome", pid: chrome.pid, command: `--user-data-dir=${profileDir}` });
    storeState({ profileDir, children });
  };
  let powerReadAt = 0;
  let batteryLogged = null; // the lowest of 20, 10 and 5 % logged since the Mac went on battery
  const refreshPower = async () => {
    powerReadAt = Date.now();
    try {
      const p = await readPower();
      if (power && power.source !== p.source) logger.info(`power: now ${p.source === "ac" ? "on the power adapter" : p.source === "battery" ? "on battery" : p.source}`);
      if (p.source === "battery") {
        const mark = batteryMark(p.percent);
        if (mark !== null && (batteryLogged === null || mark < batteryLogged)) {
          batteryLogged = mark;
          const left = timeLeft(p.remainingMin);
          logger.info(`battery at ${p.percent} %${left ? `, about ${left} left` : ""}`);
        }
      } else if (p.source === "ac") {
        batteryLogged = null;
      }
      power = p;
    } catch {
      // keep the last reading
    }
  };
  void refreshPower();
  const timers = [
    setInterval(() => relay.tick(), 1000),
    setInterval(writeState, 2000),
    // The power state: every 20 s on battery, once a minute on the adapter (read only).
    setInterval(() => {
      if (power?.source === "battery" || Date.now() - powerReadAt >= 59_000) void refreshPower();
    }, 20_000),
  ];
  writeState();

  let shuttingDown = false;
  const shutdown = async (why, code = 0) => {
    if (shuttingDown) return;
    shuttingDown = true;
    logger.info(`stopping (${why})`);
    const force = setTimeout(() => {
      logger.error("stopping took too long; exiting now");
      process.exit(code || 1);
    }, 30_000);
    force.unref();
    for (const t of timers) clearInterval(t);
    try {
      await chrome.stop();
    } catch (err) {
      logger.error("closing Chrome failed", String(err?.message ?? err));
    }
    try {
      await supervisor.stopAll(["camera-worker", "fake-camera", "camera-relay", ...extra.specs.map((s) => s.name), "homekit", "director", "keep-awake"]);
    } catch (err) {
      logger.error("stopping the helpers failed", String(err?.message ?? err));
    }
    await web.close();
    for (const f of [PATHS.pidFile, PATHS.stateFile]) {
      try {
        fs.rmSync(f, { force: true });
      } catch {
        // ignore
      }
    }
    logger.info("stopped");
    clearTimeout(force);
    process.exit(code);
  };
  process.on("SIGTERM", () => shutdown("SIGTERM"));
  process.on("SIGINT", () => shutdown("SIGINT"));
  process.on("SIGHUP", () => shutdown("SIGHUP (the terminal closed)"));
  process.on("uncaughtException", (err) => {
    logger.error("unexpected error", String(err?.stack ?? err));
    shutdown("unexpected error", 1);
  });
  process.on("unhandledRejection", (err) => {
    logger.error("unexpected rejected promise", String(err?.stack ?? err));
  });

  logger.info("frame is up");
  return null; // keep running
}
