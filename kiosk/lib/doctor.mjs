// `frame doctor`: checks everything the frame needs and says in plain words what is missing.
// It reads only; it changes nothing.

import fs from "node:fs";
import path from "node:path";
import { agentStatus } from "./autostart.mjs";
import { BIN, DEFAULT_PORT, DIRECTOR_PORT, HOMEKIT_PORT, PATHS, RELAY } from "./config.mjs";
import { dockAppStatus } from "./dockapp.mjs";
import { readCameraConfig } from "./envfile.mjs";
import { aiModeLine, homekitInfo, readDirectorStatus } from "./homekit.mjs";
import { readLauncherPid } from "./launcher.mjs";
import { readPower, timeLeft } from "./power.mjs";
import { portAnswers, portFree, run } from "./procs.mjs";
import { findGo, queryScreens } from "./screens.mjs";
import { resolvePageSettings } from "./pagesettings.mjs";
import { homekitInstalled, readExtraServices, readFrameConfigFile } from "./services.mjs";

function executable(p) {
  try {
    fs.accessSync(p, fs.constants.X_OK);
    return true;
  } catch {
    return false;
  }
}

function newestMtime(dir, depth = 6) {
  let newest = 0;
  const walk = (d, n) => {
    if (n < 0) return;
    let entries;
    try {
      entries = fs.readdirSync(d, { withFileTypes: true });
    } catch {
      return;
    }
    for (const e of entries) {
      if (e.name === "node_modules" || e.name.startsWith(".")) continue;
      const p = path.join(d, e.name);
      if (e.isDirectory()) walk(p, n - 1);
      else {
        try {
          newest = Math.max(newest, fs.statSync(p).mtimeMs);
        } catch {
          // ignore
        }
      }
    }
  };
  walk(dir, depth);
  return newest;
}

/** Returns a list of { level: "ok"|"warn"|"fail", text } checks. */
export async function runDoctor({ port = DEFAULT_PORT, site = PATHS.site } = {}) {
  const out = [];
  const ok = (text) => out.push({ level: "ok", text });
  const warn = (text) => out.push({ level: "warn", text });
  const fail = (text) => out.push({ level: "fail", text });

  // Node
  const major = Number(process.versions.node.split(".")[0]);
  if (major >= 22) ok(`Node ${process.version} (22 or newer is needed).`);
  else fail(`Node ${process.version} is too old: version 22 or newer is needed.`);

  // Chrome
  if (executable(BIN.chrome)) {
    const r = await run(BIN.chrome, ["--version"], { timeoutMs: 10_000 });
    ok(`Google Chrome is installed${r.ok ? ` (${r.stdout.trim()})` : ""}.`);
  } else fail("Google Chrome is not installed in /Applications.");

  // MediaMTX
  if (executable(BIN.mediamtx)) {
    const r = await run(BIN.mediamtx, ["--version"], { timeoutMs: 5000 });
    ok(`MediaMTX is installed (${(r.stdout || r.stderr).trim().split("\n")[0] || BIN.mediamtx}).`);
  } else fail("MediaMTX is not installed (needed for the network camera).");

  // ffmpeg / ffprobe
  if (executable(BIN.ffmpeg) && executable(BIN.ffprobe)) {
    const r = await run(BIN.ffmpeg, ["-hide_banner", "-encoders"], { timeoutMs: 10_000 });
    const hasOpus = /libopus/.test(r.stdout);
    const hasVt = /h264_videotoolbox/.test(r.stdout);
    if (hasOpus && hasVt) ok("ffmpeg and ffprobe are installed, with the Opus and VideoToolbox H.264 encoders.");
    else warn(`ffmpeg is installed but lacks ${[!hasOpus && "libopus", !hasVt && "h264_videotoolbox"].filter(Boolean).join(" and ")}; camera sound or picture conversion may fail.`);
  } else fail("ffmpeg or ffprobe is not installed (needed for the network camera).");

  // Director dependencies
  if (fs.existsSync(path.join(PATHS.director, "node_modules"))) ok("The director's packages are installed.");
  else fail("The director's packages are not installed (director/node_modules is missing).");

  // Built page
  const index = path.join(site, "index.html");
  if (fs.existsSync(index)) {
    const builtAt = fs.statSync(index).mtimeMs;
    const srcNewest = Math.max(newestMtime(path.join(PATHS.livingFrame, "src")), newestMtime(path.join(PATHS.project, "perception", "src")), newestMtime(path.join(PATHS.project, "shared")));
    if (site === PATHS.site && srcNewest > builtAt + 1000) {
      warn(`The page is built, but the source has changed since (${new Date(builtAt).toLocaleString()}). Run ./frame build to update it.`);
    } else ok(`The page is built (${path.relative(PATHS.project, index)}, ${new Date(builtAt).toLocaleString()}).`);
  } else fail(`The page is not built (${path.relative(PATHS.project, index)} is missing). Run ./frame build.`);

  // Screens
  const scr = await queryScreens();
  if (!scr.ok) warn(`Could not read the list of screens (${scr.error}).`);
  else {
    const go = findGo(scr.screens);
    if (go) ok(`The Looking Glass Go is connected: ${go.name}, ${go.width} x ${go.height} at ${go.left}, ${go.top}${go.scale !== 1 ? ` (scale ${go.scale}: expected 1)` : ""}.`);
    else fail(`The Looking Glass Go is not connected (screens: ${scr.screens.map((s) => s.name).join(", ") || "none"}).`);
    if (scr.locked) warn("The screen is locked right now. Nothing can show on the Go while the Mac is locked.");
  }

  // Camera file
  const cam = readCameraConfig(PATHS.cameraEnv);
  if (!cam.present) warn("No camera is set up: kiosk/camera.local.env does not exist. Copy kiosk/camera.example.env to that name and fill it in (see kiosk/README.md).");
  else if (!cam.configured) fail(`kiosk/camera.local.env has a problem: ${cam.problems.join("; ")}.`);
  else {
    ok(`Camera file found: ${cam.main.display}${cam.fallback ? `, fallback ${cam.fallback.display}` : ""}.`);
    for (const p of cam.problems) warn(`Camera file: ${p}.`);
    for (const n of cam.notes) warn(`Camera file: ${n}.`);
    try {
      const mode = fs.statSync(PATHS.cameraEnv).mode & 0o777;
      if (mode & 0o077) warn(`kiosk/camera.local.env can be read by other users on this Mac (mode ${mode.toString(8)}). To fix: chmod 600 kiosk/camera.local.env`);
    } catch {
      // ignore
    }
  }

  // Power
  const power = await readPower();
  if (power.source === "ac") ok(`On the power adapter${power.percent !== null ? ` (battery ${power.percent} %)` : ""}.`);
  else if (power.source === "battery" && power.settings.sleepDisabled) {
    // Set not to sleep with the lid shut (SleepDisabled, read only): a note, not a failure.
    const left = timeLeft(power.remainingMin);
    warn(`On battery${power.percent !== null ? ` (${power.percent} %)` : ""}${left ? `, about ${left} left` : ""}. This Mac is set not to sleep with the lid shut (SleepDisabled), so the frame keeps running with the lid shut until the battery is low; connect the power adapter for longer runs.`);
  } else if (power.source === "battery") fail("The Mac is on battery and goes to sleep when the lid is shut. Connect the power adapter, or use an app such as Amphetamine with its closed-display setting so the Mac stays awake with the lid shut.");
  else warn("Could not tell whether the Mac is on the power adapter.");
  const ds = power.settings.displaysleep;
  if (ds === 0) ok("Display sleep is off.");
  else if (ds !== null) ok(`Display sleep is set to ${ds} minutes. That is fine: the frame keeps the display awake itself while it runs (and the Mac then does not lock by itself).`);
  if (power.settings.sleepDisabled) ok("System sleep is switched off on this Mac (SleepDisabled).");

  // Ports
  const running = readLauncherPid();
  if (running.running) ok(`The frame is running now (pid ${running.pid}).`);
  else if (running.unverified) warn(`The recorded process (pid ${running.pid}) is alive. Check the frame from macOS Terminal to verify it.`);
  else {
    if (await portFree(port)) ok(`Port ${port} (page server) is free.`);
    else fail(`Port ${port} (page server) is used by another program.`);
    for (const [name, p] of [["camera relay RTSP", RELAY.rtspPort], ["camera relay WebRTC", RELAY.webrtcHttpPort]]) {
      if (!(await portFree(p))) warn(`Port ${p} (${name}) is used by another program; the camera relay will not start.`);
    }
  }
  if (await portAnswers(DIRECTOR_PORT)) {
    const read = await readDirectorStatus(DIRECTOR_PORT);
    // Started the frame way: AI mode can be switched (key present), or it is off and says it cannot be (no key).
    const frameWay = read.ok && (read.status.aiAvailable === true || (read.status.aiAvailable === false && read.status.aiMode === false));
    ok(`A director already answers on port ${DIRECTOR_PORT}; the frame will use it and not start its own.`);
    if (read.ok && !frameWay) warn(`That director was not started the frame way, so AI mode cannot be switched from the Home app while it runs (AI mode: ${aiModeLine(read, DIRECTOR_PORT)})`);
  } else ok(`Nothing answers on port ${DIRECTOR_PORT} yet; the frame will start the director (AI-ready, AI mode off: free until AI mode is switched on in the Home app).`);

  // HomeKit service
  if (homekitInstalled()) ok("The HomeKit service's packages are installed (homekit/node_modules).");
  else warn("The HomeKit service's packages are not installed (homekit/node_modules is missing); the frame runs without it. To add it: cd homekit && npm install --ignore-scripts");
  const hk = homekitInfo(PATHS.homekitPersist);
  if (!hk.hasIdentity) ok("HomeKit: not set up yet; the accessory and its setup code are made the first time the frame starts. Then ./frame homekit shows how to add it to the Home app.");
  else if (hk.paired > 0) ok(`HomeKit: paired with ${hk.paired} Home ${hk.paired === 1 ? "app" : "apps"}.`);
  else ok("HomeKit: not paired yet; ./frame homekit shows the setup code and the steps.");
  if (fs.existsSync(PATHS.homekitPersist)) {
    const mode = fs.statSync(PATHS.homekitPersist).mode & 0o777;
    if (mode & 0o077) warn(`homekit/.persist can be read by other users on this Mac (mode ${mode.toString(8)}); the HomeKit service fixes this when it starts.`);
  }
  if (!running.running && !(await portFree(HOMEKIT_PORT, "0.0.0.0"))) warn(`Port ${HOMEKIT_PORT} (HomeKit) is used by another program; the HomeKit service will not start.`);

  // Extra services
  const frameConfig = readFrameConfigFile();
  const extra = readExtraServices(undefined, frameConfig);
  if (extra.present) {
    if (extra.problems.length === 0) ok(`kiosk/frame.config.json adds ${extra.specs.length} service(s): ${extra.specs.map((s) => s.name).join(", ") || "none"}.`);
    for (const p of extra.problems) warn(`frame.config.json: ${p}.`);
    const page = resolvePageSettings({ config: frameConfig.json });
    if (page.settings.length) ok(`kiosk/frame.config.json sets page settings: ${page.settings.map((s) => `${s.name}=${s.value}`).join(", ")} (Chrome opens ${page.path}).`);
    for (const p of page.fileProblems) warn(`frame.config.json: ${p}.`);
  }

  // Login item
  const agent = agentStatus();
  if (agent.installed) ok(`The login item is installed (${agent.file})${agent.current ? "" : " but differs from what this version would write; run ./frame autostart install again"}.`);
  else ok("The login item is not installed (optional: ./frame autostart install).");

  // The Dock app (read only: whether it is there, and for which folder it was built)
  const dock = dockAppStatus();
  if (dock.installed && dock.ours && !dock.forThisFolder) warn(dock.line);
  else ok(dock.line);

  return out;
}
