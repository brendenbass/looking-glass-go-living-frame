#!/usr/bin/env node
// The frame launcher. Run it through the wrapper at the project root: ./frame <command>
// Plain Node with built-in modules only.

import { spawn } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { ACTIVITY_LEVELS, activityLine, setDirectorActivity } from "./lib/activity.mjs";
import { agentStatus, installAgent, removeAgent } from "./lib/autostart.mjs";
import { DEFAULT_PORT, DIRECTOR_PORT, HOMEKIT_DEFAULTS, HOMEKIT_NAME, HOMEKIT_PORT, INSTANCE_DIR, PATHS } from "./lib/config.mjs";
import { runDoctor } from "./lib/doctor.mjs";
import { aiModeLine, forgetPairingsNow, homekitInfo, homekitLines, readDirectorStatus, readSetupCode, requestReset } from "./lib/homekit.mjs";
import { checkStartOptions, readLauncherPid, readState, startFrame } from "./lib/launcher.mjs";
import { readPower } from "./lib/power.mjs";
import { commandOf, isAlive, sleep, stopTree, waitForExit } from "./lib/procs.mjs";
import { judgeReady, readyExitCode, readyLines, withPowerReading } from "./lib/ready.mjs";
import { describeSource, pageOverridesForSwitch, readSavedSource, requireBuiltInPage, saveSource, validSource } from "./lib/source.mjs";
import { statusLines } from "./lib/status.mjs";
import { defaultAppDir, dockAppStatus, installDockApp, uninstallDockApp } from "./lib/dockapp.mjs";

const HELP = `The living frame launcher.

  ./frame start             start everything here and keep it running (Ctrl-C stops it)
  ./frame start --detach    start in the background; it keeps running after this window closes
  ./frame stop              stop everything the frame started (nothing else)
  ./frame source [--json]   display the saved and active camera and microphone choice
  ./frame source laptop|aqara
                            save the choice and start or restart the frame in the background
  ./frame status [--json]   what is running, in plain words (or JSON for tools), AI mode included
  ./frame activity [low|moderate|high]
                            how lively the cat is while someone is there (moderate by default; alone it
                            is the same at every level). With a level, the running director changes it
                            at once and keeps it across restarts
  ./frame ready [--json] [--wait <seconds>]
                            check the Go and sensors, and whether the lid can be shut;
                            --wait keeps checking (about once a second) while the frame is starting.
                            Exit code: 0 ready (also with a missing sensor), 2 still starting,
                            3 something must be fixed first, 4 the frame is not running
  ./frame dock-app install|uninstall|status
                            the Dock app, ~/Applications/Living Frame.app: one click starts the frame
                            and says when the lid can be closed (install never changes the Dock;
                            --dir <folder> uses another folder instead of ~/Applications, for tests)
  ./frame logs [name] [-n 80] [-f]
                            show the end of the frame's log (or of one helper's log); -f follows it
  ./frame build             build the page (npm --prefix living-frame run build)
  ./frame doctor            check that everything the frame needs is in place
  ./frame homekit           the frame in Apple Home: paired or not, and how to add it (with the setup code)
  ./frame homekit reset     forget every pairing (asks "are you sure" first)
  ./frame autostart install|remove|status [--now]
                            the optional login item that starts the frame when you log in

The director starts AI-ready with AI mode OFF, every time. AI mode (the paid model, within the
director's daily limits) is switched on and off in the Home app, nowhere else.

Options for start:
  --port <n>          page server port (default ${DEFAULT_PORT}, or FRAME_PORT)
  --fake-camera       use a test picture and beeping sound instead of the G100
  --no-camera         do not start the camera relay even if a camera is set up
  --no-director       do not start the director
  --no-homekit        do not start the HomeKit service
  --no-chrome         do not open Chrome
  --headless          open Chrome without a window (for tests)
  --site <folder>     serve another folder instead of living-frame/dist (for tests)
  --page "a=1&b=2"    settings for the kiosk page, added to its address after kiosk=1 (for example
                      "poseHz=6&senseDelegate=cpu"); they win over "page" in kiosk/frame.config.json.
                      Only letters, digits, dots and dashes; kiosk cannot be set.

For a second, separate frame for tests (set FRAME_INSTANCE_DIR=<folder> on every command, so its
run folder and logs are kept apart from the main frame's; see kiosk/HANDOFF.md):
  --director-port <n>          director port (default ${DIRECTOR_PORT})
  --director-env-file <file>   the director reads this settings file instead of director/.env.local
  --director-data-dir <dir>    the director's own ledger and memory log (needs --director-env-file)
  --homekit-dir <dir>          the HomeKit pairing folder (default homekit/.persist; in a test
                               instance <FRAME_INSTANCE_DIR>/homekit)
  --homekit-name <name>        the name in Home (default "${HOMEKIT_NAME}"; in a test instance "Living Frame Test")
  --homekit-port <n>           the HomeKit port (default ${HOMEKIT_PORT}; in a test instance 51836)
`;

function parseArgs(argv) {
  const opts = { _: [] };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    const next = () => {
      const v = argv[i + 1];
      if (v === undefined || v.startsWith("--")) throw new Error(`${a} needs a value`);
      i += 1;
      return v;
    };
    if (a === "--port") opts.port = Number(next());
    else if (a.startsWith("--port=")) opts.port = Number(a.slice(7));
    else if (a === "--site") opts.site = next();
    else if (a.startsWith("--site=")) opts.site = a.slice(7);
    else if (a === "--page") opts.page = next();
    else if (a.startsWith("--page=")) opts.page = a.slice(7);
    else if (a === "--live") {
      throw new Error("the --live option is gone: the director now always starts AI-ready with AI mode off, and AI mode is switched on and off in the Home app (see kiosk/README.md)");
    }
    else if (a === "--director-port") opts.directorPort = Number(next());
    else if (a === "--director-env-file") opts.directorEnvFile = path.resolve(next());
    else if (a === "--director-data-dir") opts.directorDataDir = path.resolve(next());
    else if (a === "--homekit-dir") opts.homekitDir = path.resolve(next());
    else if (a === "--homekit-name") opts.homekitName = next();
    else if (a === "--homekit-port") opts.homekitPort = Number(next());
    else if (a === "--no-homekit") opts.noHomekit = true;
    else if (a === "--fake-camera") opts.fakeCamera = "h264";
    else if (a.startsWith("--fake-camera=")) {
      const v = a.slice(14);
      if (!["h264", "hevc", "opus"].includes(v)) throw new Error("--fake-camera= takes h264, hevc or opus");
      opts.fakeCamera = v;
    }
    else if (a === "--no-camera") opts.noCamera = true;
    else if (a === "--no-director") opts.noDirector = true;
    else if (a === "--no-chrome") opts.noChrome = true;
    else if (a === "--headless") opts.headless = true;
    else if (a === "--chrome-strategy") opts.chromeStrategy = next();
    else if (a === "--detach") opts.detach = true;
    else if (a === "--detached-child") opts.detachedChild = true;
    else if (a === "--json") opts.json = true;
    else if (a === "--wait") opts.wait = Number(next());
    else if (a.startsWith("--wait=")) opts.wait = Number(a.slice(7));
    else if (a === "--now") opts.now = true;
    else if (a === "--dir") opts.dir = next();
    else if (a === "-f" || a === "--follow") opts.follow = true;
    else if (a === "-n") opts.lines = Number(next());
    else if (a === "-h" || a === "--help") opts.help = true;
    else if (a.startsWith("-")) throw new Error(`unknown option ${a}`);
    else opts._.push(a);
  }
  return opts;
}

function resolvePort(opts) {
  const p = opts.port ?? (process.env.FRAME_PORT ? Number(process.env.FRAME_PORT) : DEFAULT_PORT);
  if (!Number.isInteger(p) || p < 1024 || p > 65535) throw new Error("the port must be a whole number between 1024 and 65535");
  return p;
}

function verifyLauncher(launcher) {
  if (launcher.unverified) throw new Error("The recorded frame process is alive and cannot be verified from this session. Run the frame command from macOS Terminal.");
  return launcher;
}

/**
 * A control lock left behind by a frame command that died is removed here, for one of three
 * reasons only: the process number in it is not running; it is running but is not a frame command
 * (its command line, checked the way cmdStop checks a helper's); or the file is empty and older
 * than 10 seconds (its command died between creating it and writing its number). Returns the
 * reason when it removed the lock, "" when the lock was already gone, null when it must be respected.
 */
function removeLeftoverLock(lock) {
  let before;
  let text;
  try {
    before = fs.statSync(lock);
    text = fs.readFileSync(lock, "utf8").trim();
  } catch (err) {
    if (err.code === "ENOENT") return "";
    throw err;
  }
  let reason = null;
  if (text === "") {
    if (Date.now() - before.mtimeMs > 10_000) reason = "it was empty and more than 10 s old";
  } else if (/^\d+$/.test(text)) {
    const pid = Number(text);
    if (!isAlive(pid)) reason = `process ${pid} is no longer running`;
    else {
      const cmd = commandOf(pid);
      if (cmd !== null && !cmd.includes(path.basename(PATHS.frameScript))) reason = `process ${pid} is not a frame command`;
    }
  }
  if (reason === null) return null;
  try {
    // Only the file that was judged: another command may have just put its own lock there.
    const now = fs.statSync(lock);
    if (now.ino !== before.ino || fs.readFileSync(lock, "utf8").trim() !== text) return null;
    fs.rmSync(lock);
  } catch (err) {
    if (err.code !== "ENOENT") throw err;
  }
  return reason;
}

// Serialize user commands that can replace the running frame or its Dock app. A detached
// child starts under the parent's lock and must not acquire it a second time.
async function withFrameControl(action) {
  fs.mkdirSync(PATHS.run, { recursive: true, mode: 0o700 });
  const lock = path.join(PATHS.run, "frame-control.lock");
  let fd;
  for (let attempt = 0; fd === undefined; attempt++) {
    try {
      fd = fs.openSync(lock, "wx", 0o600);
    } catch (err) {
      if (err.code !== "EEXIST") throw err;
      const removed = attempt < 2 ? removeLeftoverLock(lock) : null;
      if (removed === null) {
        throw new Error("Another frame command is in progress. If it was interrupted, check its PID before removing frame-control.lock from the frame's run folder.");
      }
      if (removed) console.error(`Removed a leftover frame-control.lock (${removed}).`);
    }
  }
  try {
    fs.writeFileSync(fd, `${process.pid}\n`);
    return await action();
  } finally {
    fs.closeSync(fd);
    fs.rmSync(lock, { force: true });
  }
}

async function fetchStatus(port, timeoutMs = 3000) {
  try {
    const r = await fetch(`http://127.0.0.1:${port}/kiosk/status`, { headers: { Host: `127.0.0.1:${port}` }, signal: AbortSignal.timeout(timeoutMs) });
    if (!r.ok) return null;
    return await r.json();
  } catch {
    return null;
  }
}

/** Canonical start options are private to the run directory and replayable after detaching. */
function startArgs(opts, port) {
  const args = ["--port", String(port)];
  for (const [flag, value] of [
    ["--site", opts.site === undefined ? undefined : path.resolve(opts.site)],
    ["--page", opts.page],
    ["--director-port", opts.directorPort],
    ["--director-env-file", opts.directorEnvFile],
    ["--director-data-dir", opts.directorDataDir],
    ["--homekit-dir", opts.homekitDir],
    ["--homekit-name", opts.homekitName],
    ["--homekit-port", opts.homekitPort],
    ["--chrome-strategy", opts.chromeStrategy],
  ]) {
    if (value !== undefined) args.push(flag, String(value));
  }
  if (opts.fakeCamera) args.push(`--fake-camera=${opts.fakeCamera}`);
  for (const [flag, enabled] of [
    ["--no-camera", opts.noCamera],
    ["--no-director", opts.noDirector],
    ["--no-homekit", opts.noHomekit],
    ["--no-chrome", opts.noChrome],
    ["--headless", opts.headless],
  ]) {
    if (enabled) args.push(flag);
  }
  return args;
}

async function cmdStart(opts) {
  const port = resolvePort(opts);
  if (opts.site && !fs.existsSync(opts.site)) throw new Error(`the folder ${opts.site} does not exist`);
  const problem = checkStartOptions(opts);
  if (problem) throw new Error(problem);
  const args = startArgs(opts, port);
  if (opts.detach) {
    const existing = verifyLauncher(readLauncherPid());
    if (existing.running) {
      console.log(`The frame is already running (pid ${existing.pid}).`);
      return 0;
    }
    fs.mkdirSync(PATHS.logs, { recursive: true });
    const outFile = path.join(PATHS.logs, "frame.out.log");
    const fd = fs.openSync(outFile, "a");
    const child = spawn(process.execPath, [PATHS.frameScript, "start", ...args, "--detached-child"], {
      cwd: PATHS.project,
      detached: true,
      stdio: ["ignore", fd, fd],
      env: { ...process.env, FRAME_PORT: String(port) },
    });
    child.unref();
    fs.closeSync(fd);
    for (let i = 0; i < 40; i++) {
      await sleep(250);
      if (!isAlive(child.pid)) {
        console.log(`The frame did not start. See kiosk/logs/frame.log and kiosk/logs/frame.out.log.`);
        return 1;
      }
      const s = await fetchStatus(port, 1000);
      if (s?.running && s.pid === child.pid) {
        console.log(`The frame is running in the background (pid ${child.pid}).`);
        console.log("Check it with ./frame status, stop it with ./frame stop.");
        return 0;
      }
    }
    console.log(`The frame was started (pid ${child.pid}) but is not answering yet. Check ./frame status in a moment.`);
    return 0;
  }
  const r = await startFrame({ ...opts, port, launchArgs: args });
  return r; // null keeps the process alive
}

async function cmdStop({ expectedPid } = {}) {
  const l = verifyLauncher(readLauncherPid());
  const state = readState();
  if (expectedPid !== undefined && (!l.running || l.pid !== expectedPid)) {
    throw new Error("The running frame changed. Reopen Living Frame before switching.");
  }
  let stopped = false;
  if (l.running) {
    console.log(`Stopping the frame (pid ${l.pid})...`);
    process.kill(l.pid, "SIGTERM");
    stopped = await waitForExit(l.pid, 35_000);
    if (!stopped && expectedPid !== undefined) {
      throw new Error("The prior frame did not exit. Stop it with ./frame stop before starting again.");
    }
    if (!stopped) {
      console.log("It did not stop in time; forcing it.");
      try {
        process.kill(l.pid, "SIGKILL");
      } catch {
        // gone
      }
      if (!(await waitForExit(l.pid, 3000))) throw new Error("The frame did not exit. See kiosk/logs/frame.log.");
    }
  }
  // Clean up helpers left by a launcher that died without stopping them. Only PIDs we
  // recorded, and only while their command line still matches what we started.
  let cleaned = 0;
  const after = readState() ?? state;
  for (const c of after?.children ?? []) {
    if (!isAlive(c.pid)) continue;
    const cmd = commandOf(c.pid) ?? "";
    const matches = c.name === "chrome" ? cmd.includes("Google Chrome") && cmd.includes(c.command) : c.command && cmd.includes(path.basename(c.command));
    if (!matches) continue;
    if (!(await stopTree(c.pid, { timeoutMs: 5000 }))) throw new Error(`The leftover ${c.name} did not stop. See kiosk/logs/frame.log.`);
    cleaned += 1;
    console.log(`Stopped a leftover ${c.name} (pid ${c.pid}).`);
  }
  if (!l.running && cleaned === 0) {
    console.log("The frame is not running.");
  } else if (l.running) {
    console.log("The frame has stopped.");
  }
  for (const f of [PATHS.pidFile, PATHS.stateFile]) fs.rmSync(f, { force: true });
  // A headless test profile left by a launcher that died; never the real kiosk profile.
  fs.rmSync(path.join(PATHS.run, "chrome-headless-profile"), { recursive: true, force: true });
  return 0;
}

function runState(launcher) {
  const state = readState();
  return launcher.running && state?.pid === launcher.pid ? state : null;
}

function switchOptions(state) {
  if (state?.launch?.v !== 1 || !Array.isArray(state.launch.args)) return null;
  try {
    const opts = parseArgs(state.launch.args);
    if (opts.port !== state.port || JSON.stringify(startArgs(opts, opts.port)) !== JSON.stringify(state.launch.args)) return null;
    return opts;
  } catch {
    return null;
  }
}

async function cmdSource(opts) {
  const choice = opts._[1];
  if (opts._.length > 2 || (choice !== undefined && !validSource(choice))) throw new Error("Use ./frame source [--json] or ./frame source laptop|aqara.");
  if (!choice) {
    const l = verifyLauncher(readLauncherPid());
    const state = runState(l);
    const saved = readSavedSource();
    let source = state?.source;
    if (!source && state?.port) {
      const status = await fetchStatus(state.port, 800);
      if (status?.pid === l.pid && Array.isArray(status.page?.settings)) source = describeSource(status.page.settings, { fake: status.options?.fakeCamera });
    }
    const canSwitch = Boolean(switchOptions(state));
    const result = { running: l.running, active: l.running ? source?.active ?? "unknown" : null, activeLabel: l.running ? source?.label ?? "Unknown camera and microphone source" : null, saved, canSwitch };
    if (opts.json) console.log(JSON.stringify(result));
    else {
      console.log(l.running ? `Active: ${result.activeLabel}.` : "The frame is stopped.");
      console.log(`Saved choice: ${saved ?? "none"}.`);
    }
    return 0;
  }

  return withFrameControl(async () => {
    const l = verifyLauncher(readLauncherPid());
    const state = runState(l);
    const previous = switchOptions(state);
    if (l.running && !previous) {
      saveSource(choice);
      throw new Error("This running frame cannot replay its launch options. Your choice is saved for the next normal start. This run is still active.");
    }
    if (l.running && state.source?.active === choice && readSavedSource() === choice) {
      console.log(`The frame is already using ${state.source.label}.`);
      return 0;
    }
    if (l.running && previous.fakeCamera && !INSTANCE_DIR && choice === "laptop") {
      throw new Error("This run uses --fake-camera. Stop it and choose Laptop on the next start to use the built-in inputs.");
    }
    const next = { ...previous, page: pageOverridesForSwitch(previous?.page), detach: true };
    const problem = checkStartOptions(next);
    if (problem) throw new Error(problem);
    if (next.site && !fs.existsSync(next.site)) throw new Error(`The active site folder ${next.site} no longer exists.`);
    if (choice === "laptop") requireBuiltInPage(next.site ?? PATHS.site);
    if (l.running) await cmdStop({ expectedPid: l.pid });
    saveSource(choice);
    return cmdStart(next);
  });
}

async function cmdStatus(opts) {
  const l = verifyLauncher(readLauncherPid());
  if (!l.running) {
    if (opts.json) console.log(JSON.stringify({ running: false, stale: l.stale }, null, 2));
    else console.log(statusLines({ running: false, stale: l.stale }).join("\n"));
    return 3;
  }
  const state = runState(l);
  const port = state?.port ?? resolvePort(opts);
  const s = await fetchStatus(port);
  if (s?.pid !== l.pid) {
    const msg = `The frame's process is running (pid ${l.pid}) but its page server on port ${port} is not answering.`;
    if (opts.json) console.log(JSON.stringify({ running: true, answering: false, pid: l.pid, port, source: state?.source ?? null, error: msg }, null, 2));
    else console.log(state?.source ? `${msg} Using ${state.source.label}.` : msg);
    return 1;
  }
  // AI mode, read from the director itself (read only: nothing is sent to it).
  const directorPort = s.director?.port ?? state?.directorPort ?? DIRECTOR_PORT;
  const read = await readDirectorStatus(directorPort);
  s.ai = {
    port: directorPort,
    answering: read.ok,
    aiMode: read.ok ? read.status.aiMode === true : null,
    aiAvailable: read.ok ? read.status.aiAvailable === true : null,
    line: aiModeLine(read, directorPort),
  };
  // The activity level, from the same read.
  s.activity = { level: read.ok && typeof read.status.activity === "string" ? read.status.activity : null, line: activityLine(read, directorPort) };
  if (opts.json) console.log(JSON.stringify(s, null, 2));
  // Whether the camera file is there now (only its existence; it is never opened here), so the
  // camera line stays true when the file was made after the frame started.
  else console.log(statusLines(s, { cameraFileExistsNow: fs.existsSync(PATHS.cameraEnv) }).join("\n"));
  return 0;
}

/**
 * The director's port for `./frame activity`: --director-port, else the running frame's, else 8787.
 * A test instance (FRAME_INSTANCE_DIR) that is not running never falls back to 8787, the main
 * frame's director.
 */
function activityPort(opts) {
  if (opts.directorPort !== undefined) {
    if (!Number.isInteger(opts.directorPort) || opts.directorPort < 1024 || opts.directorPort > 65535) throw new Error("--director-port must be a whole number between 1024 and 65535");
    return opts.directorPort;
  }
  const state = runState(readLauncherPid());
  if (Number.isInteger(state?.directorPort)) return state.directorPort;
  if (INSTANCE_DIR) throw new Error("This test instance (FRAME_INSTANCE_DIR) is not running. Give --director-port <n>, so the main frame's director is left alone.");
  return DIRECTOR_PORT;
}

/**
 * `./frame activity`: prints the level (read only: nothing is sent to the director).
 * `./frame activity low|moderate|high`: sets it through the running director, as a local tool.
 */
async function cmdActivity(opts) {
  const level = opts._[1];
  if (opts._.length > 2 || (level !== undefined && !ACTIVITY_LEVELS.includes(level))) throw new Error("Use ./frame activity or ./frame activity low|moderate|high.");
  const port = activityPort(opts);
  if (level === undefined) {
    const read = await readDirectorStatus(port);
    console.log(`Activity: ${activityLine(read, port)}`);
    return read.ok ? 0 : 1;
  }
  const r = await setDirectorActivity(port, level);
  if (!r.ok) {
    const unreachable = ["not reachable", "the connection closed", "no answer in time"].includes(r.error);
    console.log(unreachable ? `No director answers on port ${port}, so nothing was changed. Is the frame running? (./frame status)` : `The activity level was not changed: ${r.error}.`);
    return 1;
  }
  console.log(`Activity set. ${activityLine({ ok: true, status: r.status }, port)}`);
  return 0;
}

/**
 * One reading for `frame ready`: the running launcher's status (read only), judged with the power
 * state as it is now (the Dock icon runs this afresh at every click; the launcher's own power
 * reading can be a minute old).
 */
async function readyOnce() {
  const l = verifyLauncher(readLauncherPid());
  if (!l.running) return judgeReady({ running: false });
  const state = runState(l);
  const s = await fetchStatus(state?.port ?? resolvePort({}), 3000);
  if (s?.pid !== l.pid) return judgeReady({ running: true, answering: false, startedAt: state?.startedAt ?? null, source: state?.source });
  const power = await readPower().catch(() => null);
  return judgeReady(withPowerReading(s, power));
}

async function cmdReady(opts) {
  const waitS = opts.wait ?? 0;
  if (!Number.isFinite(waitS) || waitS < 0 || waitS > 3600) throw new Error("--wait takes a number of seconds between 0 and 3600");
  const until = Date.now() + waitS * 1000;
  let r = await readyOnce();
  let shown = null;
  while (r.verdict === "starting" && Date.now() < until) {
    if (!opts.json && r.headline !== shown) {
      console.log(r.headline);
      shown = r.headline;
    }
    await sleep(1000);
    r = await readyOnce();
  }
  if (opts.json) console.log(JSON.stringify(r, null, 2));
  else console.log(readyLines(r).join("\n"));
  return readyExitCode(r);
}

async function cmdDockApp(opts) {
  const sub = opts._[1] ?? "status";
  const dir = opts.dir ? path.resolve(opts.dir) : undefined;
  // Installing or removing an app in an Applications folder while the frame runs can cut its
  // camera (see lib/dockapp.mjs). A scratch folder (--dir, for tests) did not do that.
  const appsFolder = dir === undefined || dir === defaultAppDir() || dir === "/Applications";
  if (sub === "install") {
    const install = async () => {
      const r = await installDockApp({ dir, frameRunning: appsFolder && verifyLauncher(readLauncherPid()).running });
      for (const line of r.lines) console.log(line);
      return r.ok ? 0 : 1;
    };
    return appsFolder ? withFrameControl(install) : install();
  }
  if (sub === "uninstall") {
    const uninstall = () => {
      const r = uninstallDockApp({ dir, frameRunning: appsFolder && verifyLauncher(readLauncherPid()).running });
      for (const line of r.lines) console.log(line);
      return r.ok ? 0 : 1;
    };
    return appsFolder ? withFrameControl(uninstall) : uninstall();
  }
  if (sub === "status") {
    console.log(dockAppStatus({ dir }).line);
    return 0;
  }
  console.log("Use: ./frame dock-app install | uninstall | status");
  return 1;
}

/** Where the HomeKit service keeps its pairing data for this frame (or --homekit-dir). */
function homekitTarget(opts) {
  const state = readState();
  return {
    dir: opts.homekitDir ?? state?.homekitDir ?? HOMEKIT_DEFAULTS.dir,
    name: opts.homekitName ?? state?.homekitName ?? HOMEKIT_DEFAULTS.name,
    port: opts.homekitPort ?? state?.homekitPort ?? HOMEKIT_DEFAULTS.port,
    childPid: (state?.children ?? []).find((c) => c.name === "homekit")?.pid ?? null,
  };
}

/** True when that pid is alive and is the HomeKit service of this project. */
function isHomekitProcess(pid) {
  if (!pid || !isAlive(pid)) return false;
  return (commandOf(pid) ?? "").includes(path.join(PATHS.homekit, "src", "main.ts"));
}

function askLine(question) {
  return new Promise((resolve) => {
    process.stdout.write(question);
    let buf = "";
    const onData = (chunk) => {
      buf += chunk.toString("utf8");
      const i = buf.indexOf("\n");
      if (i >= 0) {
        process.stdin.off("data", onData);
        process.stdin.pause();
        resolve(buf.slice(0, i).trim());
      }
    };
    process.stdin.on("data", onData);
    process.stdin.once("end", () => resolve(buf.trim()));
    process.stdin.resume();
  });
}

async function cmdHomekit(opts) {
  const t = homekitTarget(opts);
  const sub = opts._[1];
  const running = isHomekitProcess(t.childPid);
  if (sub === undefined) {
    const info = homekitInfo(t.dir);
    const notPaired = info.hasIdentity && info.paired !== null && info.paired === 0;
    // The setup code is shown only here, only on this command, and only while nothing is paired.
    const code = notPaired && !info.resetPending ? readSetupCode(t.dir) : null;
    console.log(homekitLines({ info, name: t.name, port: t.port, running, code }).join("\n"));
    return 0;
  }
  if (sub === "reset") {
    console.log(`This forgets every pairing of "${t.name}". The Home app will then show it as "No Response";`);
    console.log("remove that tile in the Home app, then add the frame again with the new setup code (./frame homekit).");
    const answer = (await askLine('Are you sure? Type "yes" to forget every pairing: ')).toLowerCase();
    if (answer !== "yes" && answer !== "y") {
      console.log("Nothing was changed.");
      return 1;
    }
    if (running) {
      requestReset(t.dir);
      process.kill(t.childPid, "SIGTERM");
      console.log("The HomeKit service is restarting to forget every pairing...");
      for (let i = 0; i < 80; i++) {
        await sleep(250);
        if (!homekitInfo(t.dir).resetPending && homekitInfo(t.dir).hasIdentity) break;
      }
      const info = homekitInfo(t.dir);
      console.log(info.resetPending ? "It has not restarted yet; the pairings are forgotten as soon as it does." : "Done: every pairing is forgotten and there is a new setup code. See it with ./frame homekit.");
      return 0;
    }
    forgetPairingsNow(t.dir);
    console.log("Done: every pairing is forgotten. A new accessory and setup code are made the next time the frame starts.");
    return 0;
  }
  console.log("Use: ./frame homekit  or  ./frame homekit reset");
  return 1;
}

function tailLines(file, n) {
  const st = fs.statSync(file);
  const size = Math.min(st.size, 1024 * 1024);
  const fd = fs.openSync(file, "r");
  const buf = Buffer.alloc(size);
  fs.readSync(fd, buf, 0, size, st.size - size);
  fs.closeSync(fd);
  const lines = buf.toString("utf8").split("\n");
  if (lines[lines.length - 1] === "") lines.pop();
  return lines.slice(-n);
}

async function cmdLogs(opts) {
  const name = opts._[1] ?? "frame";
  const file = path.join(PATHS.logs, `${name.replace(/[^a-z0-9.-]/gi, "")}.log`);
  if (!fs.existsSync(file)) {
    const have = fs.existsSync(PATHS.logs) ? fs.readdirSync(PATHS.logs).filter((f) => /\.log$/.test(f)).map((f) => f.replace(/\.log$/, "")) : [];
    console.log(`There is no log called ${name}.${have.length ? ` Logs: ${have.join(", ")}.` : ""}`);
    return 1;
  }
  for (const line of tailLines(file, opts.lines ?? 60)) console.log(line);
  if (!opts.follow) return 0;
  let pos = fs.statSync(file).size;
  await new Promise(() => {
    fs.watchFile(file, { interval: 500 }, (cur) => {
      if (cur.size < pos) pos = 0; // rotated
      if (cur.size > pos) {
        const fd = fs.openSync(file, "r");
        const buf = Buffer.alloc(cur.size - pos);
        fs.readSync(fd, buf, 0, buf.length, pos);
        fs.closeSync(fd);
        pos = cur.size;
        process.stdout.write(buf.toString("utf8"));
      }
    });
  });
  return 0;
}

function cmdBuild() {
  return new Promise((resolve) => {
    console.log("Building the page (npm --prefix living-frame run build)...");
    const p = spawn("npm", ["--prefix", PATHS.livingFrame, "run", "build"], { stdio: "inherit", cwd: PATHS.project });
    p.on("exit", (code) => {
      console.log(code === 0 ? "The page is built." : `The build failed (exit code ${code}).`);
      resolve(code ?? 1);
    });
    p.on("error", (err) => {
      console.log(`The build could not start: ${err.message}`);
      resolve(1);
    });
  });
}

async function cmdDoctor(opts) {
  const checks = await runDoctor({ port: resolvePort(opts) });
  const mark = { ok: "  ok  ", warn: " note ", fail: " FIX  " };
  for (const c of checks) console.log(`${mark[c.level]} ${c.text}`);
  const fails = checks.filter((c) => c.level === "fail").length;
  console.log(fails === 0 ? "\nNothing blocks the frame from starting." : `\n${fails} thing(s) to fix before the frame can run fully.`);
  return fails === 0 ? 0 : 1;
}

async function cmdAutostart(opts) {
  if (INSTANCE_DIR) {
    console.log("The login item belongs to the main frame; it cannot be set up for a test instance (FRAME_INSTANCE_DIR is set).");
    return 1;
  }
  const sub = opts._[1];
  const dir = opts.dir;
  if (sub === "install") {
    const r = await installAgent({ dir, load: Boolean(opts.now) });
    console.log(`Login item written: ${r.file}`);
    console.log(opts.now ? (r.loaded ? "It has been loaded and the frame is starting." : "Loading it now failed; it will run at the next login.") : "The frame will start by itself the next time you log in. (Add --now to start it this way now.)");
    return 0;
  }
  if (sub === "remove") {
    const r = await removeAgent({ dir, unload: Boolean(opts.now) });
    console.log(r.existed ? `Login item removed: ${r.file}` : "There was no login item to remove.");
    if (!opts.now) console.log("A frame that is running now keeps running; stop it with ./frame stop.");
    return 0;
  }
  if (sub === "status" || sub === undefined) {
    const s = agentStatus({ dir });
    console.log(s.installed ? `The login item is installed: ${s.file}${s.current ? "" : " (it differs from what this version writes; run ./frame autostart install again)"}` : "The login item is not installed.");
    return 0;
  }
  console.log("Use: ./frame autostart install | remove | status");
  return 1;
}

async function main() {
  const rawArgs = process.argv.slice(2);
  let opts;
  try {
    opts = parseArgs(rawArgs);
  } catch (err) {
    console.error(`frame: ${err.message}\n`);
    console.error(HELP);
    return 2;
  }
  const cmd = opts._[0];
  if (opts.help || !cmd || cmd === "help") {
    console.log(HELP);
    return 0;
  }
  try {
    switch (cmd) {
      case "start":
        return await (opts.detachedChild ? cmdStart(opts) : withFrameControl(() => cmdStart(opts)));
      case "stop":
        return await withFrameControl(cmdStop);
      case "source":
        return await cmdSource(opts);
      case "status":
        return await cmdStatus(opts);
      case "activity":
        return await cmdActivity(opts);
      case "ready":
        return await cmdReady(opts);
      case "dock-app":
        return await cmdDockApp(opts);
      case "logs":
        return await cmdLogs(opts);
      case "build":
        return await cmdBuild();
      case "doctor":
        return await cmdDoctor(opts);
      case "homekit":
        return await cmdHomekit(opts);
      case "autostart":
        return await cmdAutostart(opts);
      default:
        console.error(`frame: unknown command ${cmd}\n`);
        console.error(HELP);
        return 2;
    }
  } catch (err) {
    console.error(`frame: ${err.message}`);
    return 1;
  }
}

const code = await main();
if (code !== null && code !== undefined) process.exit(code);
