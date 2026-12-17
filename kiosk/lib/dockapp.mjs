// The Dock app, ~/Applications/Living Frame.app: built, installed, removed and described here.
//
// The app is the applet kiosk/dock/LivingFrame.js (JavaScript for Automation) compiled with
// /usr/bin/osacompile, with the project folder written into it, the cat icon
// (kiosk/dock/LivingFrame.icns) and an ad-hoc signature. A marker file inside the bundle says it
// was built here; uninstall and a rebuild only ever replace or remove a bundle with that marker.
// Nothing here touches the Dock: putting the app there is the owner's move.
// Every function takes the folder to use (default ~/Applications), so tests use a scratch folder.

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { KIOSK_DIR, PROJECT_ROOT } from "./config.mjs";
import { run } from "./procs.mjs";

export const APP_NAME = "Living Frame";
export const BUNDLE_ID = "local.holographic-frame.dock-app";
export const MARKER_NAME = "living-frame-dock-app.json";
export const PLACEHOLDER = '"__LIVING_FRAME_PROJECT__"';
export const DOCK_SOURCE = path.join(KIOSK_DIR, "dock", "LivingFrame.js");
export const DOCK_ICON = path.join(KIOSK_DIR, "dock", "LivingFrame.icns");
/** The text macOS shows when it asks about the local network (the camera relay and Apple Home). */
export const LOCAL_NETWORK_TEXT = "Living Frame starts the living frame, which reads your Aqara camera and shows the frame in Apple Home over your home network.";

const TOOLS = { osacompile: "/usr/bin/osacompile", plutil: "/usr/bin/plutil", codesign: "/usr/bin/codesign" };

export function defaultAppDir() {
  return path.join(os.homedir(), "Applications");
}

export function appPath(dir = defaultAppDir()) {
  return path.join(dir, `${APP_NAME}.app`);
}

function markerPath(app) {
  return path.join(app, "Contents", "Resources", MARKER_NAME);
}

/** The applet's script with the project folder written in. Pure. */
export function appScript(template, projectDir) {
  if (!template.includes(PLACEHOLDER)) throw new Error(`the app's source has no ${PLACEHOLDER} to fill in`);
  return template.split(PLACEHOLDER).join(JSON.stringify(projectDir));
}

/** What the marker says, or null when the bundle has none (not built by this launcher). */
export function readMarker(app) {
  try {
    const m = JSON.parse(fs.readFileSync(markerPath(app), "utf8"));
    return m && m.builtBy === "kiosk/frame.mjs dock-app install" && m.bundleId === BUNDLE_ID ? m : null;
  } catch {
    return null;
  }
}

async function must(cmd, args, what) {
  const r = await run(cmd, args, { timeoutMs: 60_000 });
  if (!r.ok) throw new Error(`${what} failed: ${(r.stderr || r.stdout || String(r.error?.message ?? "")).trim().split("\n").slice(-2).join(" ")}`);
  return r;
}

/**
 * Builds the app at `out` (which must not exist yet). Returns the marker it wrote.
 * builtAt: an ISO time, given by the caller (tests pass a fixed one).
 */
export async function buildApp({ out, projectDir = PROJECT_ROOT, builtAt = new Date().toISOString(), source = DOCK_SOURCE, icon = DOCK_ICON } = {}) {
  const work = fs.mkdtempSync(path.join(os.tmpdir(), "living-frame-app-"));
  try {
    const script = path.join(work, "LivingFrame.js");
    fs.writeFileSync(script, appScript(fs.readFileSync(source, "utf8"), projectDir));
    await must(TOOLS.osacompile, ["-l", "JavaScript", "-o", out, script], "osacompile");
    const res = path.join(out, "Contents", "Resources");
    const plist = path.join(out, "Contents", "Info.plist");
    // The icon: our .icns as the applet icon; osacompile's asset catalog would win over it.
    fs.copyFileSync(icon, path.join(res, "applet.icns"));
    fs.rmSync(path.join(res, "Assets.car"), { force: true });
    await run(TOOLS.plutil, ["-remove", "CFBundleIconName", plist]);
    for (const [key, value] of [
      ["CFBundleIdentifier", BUNDLE_ID],
      ["CFBundleName", APP_NAME],
      ["CFBundleDisplayName", APP_NAME],
      ["CFBundleShortVersionString", "1.1"],
      ["NSLocalNetworkUsageDescription", LOCAL_NETWORK_TEXT],
    ]) {
      await must(TOOLS.plutil, ["-replace", key, "-string", value, plist], `setting ${key}`);
    }
    const marker = { builtBy: "kiosk/frame.mjs dock-app install", bundleId: BUNDLE_ID, projectDir, builtAt, frame: path.join(projectDir, "frame") };
    fs.writeFileSync(markerPath(out), `${JSON.stringify(marker, null, 2)}\n`);
    // Ad hoc: no certificate; it keeps the bundle whole and gives macOS one stable bundle id.
    await must(TOOLS.codesign, ["--force", "--sign", "-", out], "codesign");
    await must(TOOLS.codesign, ["--verify", "--strict", out], "checking the signature");
    return marker;
  } finally {
    fs.rmSync(work, { recursive: true, force: true });
  }
}

/**
 * Seen on 27 Nov 2026 at 23:57: installing the app made macOS rebuild its network rules
 * (nehelper: "apps installed", a new policy generation), and one second later the kernel dropped
 * the running frame's camera connection ("reason: NECP"); every new try got "no route to host"
 * while the camera answered other programs. So the app is installed or removed only while the
 * frame is stopped.
 */
function frameRunningLines(what) {
  return [
    `The frame is running, so the Dock app was not ${what}. Nothing was changed.`,
    "Installing or removing an app makes macOS rebuild its network rules, and on 27 Nov that cut the",
    "running frame off from the camera. Stop the frame first (./frame stop), then run this again.",
  ];
}

/** What an install leaves beside the app while it works: the new build, and the old app moved aside. */
const LEFTOVER = new RegExp(`^\\.${APP_NAME}\\.(old|building)-\\d+\\.app$`);

/**
 * Puts back or clears what an interrupted earlier install left in `dir`: an old app moved aside
 * goes back when no app is in place; every other leftover is removed. Only bundles with our
 * marker are ever moved or removed. Returns plain sentences for what it did.
 */
function recoverInterruptedInstall(dir, app) {
  const found = fs.readdirSync(dir).map((name) => LEFTOVER.exec(name)).filter(Boolean);
  found.sort((a, b) => (a[1] === b[1] ? a[0].localeCompare(b[0]) : a[1] === "old" ? -1 : 1)); // old copies first
  const lines = [];
  let cleared = false;
  for (const [name, kind] of found) {
    const p = path.join(dir, name);
    if (!readMarker(p)) continue;
    if (kind === "old" && !fs.existsSync(app)) {
      fs.renameSync(p, app);
      lines.push("An earlier install was interrupted; the previous Dock app was put back.");
    } else {
      fs.rmSync(p, { recursive: true, force: true });
      cleared = true;
    }
  }
  if (cleared) lines.push("Removed what an interrupted earlier install had left beside the Dock app.");
  return lines;
}

/**
 * Builds the app into `dir` (default ~/Applications), replacing an older build of ours, never
 * anything else. Returns { ok, app, lines } with plain sentences for the owner.
 * frameRunning: true when the main frame runs now; then nothing is done (see frameRunningLines).
 * The old app is moved aside, the new one renamed into place, and only then is the old one
 * deleted; if the new one cannot be put in place, the old one goes back.
 */
export async function installDockApp({ dir = defaultAppDir(), projectDir = PROJECT_ROOT, builtAt, frameRunning = false } = {}) {
  const app = appPath(dir);
  if (frameRunning) return { ok: false, app, lines: frameRunningLines("installed") };
  if (fs.existsSync(app) && !readMarker(app)) {
    return { ok: false, app, lines: [`There is already an app at ${app} that this launcher did not build. Nothing was changed.`, "Move or rename that app first if you want the Dock app there."] };
  }
  fs.mkdirSync(dir, { recursive: true });
  const recovered = recoverInterruptedInstall(dir, app);
  const building = path.join(dir, `.${APP_NAME}.building-${process.pid}.app`);
  fs.rmSync(building, { recursive: true, force: true });
  try {
    await buildApp({ out: building, projectDir, builtAt });
  } catch (err) {
    fs.rmSync(building, { recursive: true, force: true });
    return { ok: false, app, lines: [`The Dock app could not be built: ${err.message}. Nothing was changed.`, ...recovered] };
  }
  const replaced = fs.existsSync(app);
  const old = path.join(dir, `.${APP_NAME}.old-${process.pid}.app`);
  if (replaced) fs.renameSync(app, old); // ours: checked above
  try {
    fs.renameSync(building, app);
  } catch (err) {
    fs.rmSync(building, { recursive: true, force: true });
    let back = true;
    if (replaced) {
      try {
        fs.renameSync(old, app);
      } catch {
        back = false;
      }
    }
    const lines = [`The new Dock app could not be put in place: ${err.message}.`];
    if (!replaced) lines.push("Nothing was changed.");
    else if (back) lines.push("The old Dock app is still in place; nothing was changed.");
    else lines.push(`The old Dock app could not be put back either: it is at ${old}. Run ./frame dock-app install again to put it back.`);
    return { ok: false, app, lines: [...lines, ...recovered] };
  }
  if (replaced) fs.rmSync(old, { recursive: true, force: true });
  const t = new Date();
  fs.utimesSync(app, t, t); // so Finder and the Dock pick up the icon
  return {
    ok: true,
    app,
    lines: [
      `${replaced ? "Rebuilt" : "Built"} the Dock app: ${app}`,
      `It starts the frame in ${projectDir}. If that folder moves, run ./frame dock-app install again from its new place.`,
      "",
      replaced
        ? `Open "${APP_NAME}" from its existing Dock icon to choose Laptop or Aqara G100.`
        : `In Finder, choose Go > Home, open Applications, and drag "${APP_NAME}" onto the Dock.`,
      "",
      "The first time you click it, macOS will probably ask whether Living Frame may find and connect",
      "to devices on your local network: choose Allow, or the camera and Apple Home cannot be reached.",
      "It may also ask whether Living Frame may send notifications: Allow lets you hear when the lid can be closed.",
      ...recovered,
    ],
  };
}

/** Removes the app from `dir`, only if this launcher built it, and only while the frame is stopped. */
export function uninstallDockApp({ dir = defaultAppDir(), frameRunning = false } = {}) {
  const app = appPath(dir);
  if (!fs.existsSync(app)) return { ok: true, app, lines: [`There is no Dock app at ${app}; nothing to remove.`] };
  if (!readMarker(app)) return { ok: false, app, lines: [`The app at ${app} was not built by this launcher, so it was left alone.`] };
  if (frameRunning) return { ok: false, app, lines: frameRunningLines("removed") };
  fs.rmSync(app, { recursive: true, force: true });
  return { ok: true, app, lines: [`Removed ${app}.`, "If it is in the Dock, the Dock shows a question mark there now: drag it out of the Dock to remove it."] };
}

function clock(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "at an unknown time";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

/** Installed or not, where, built when, for which folder; one sentence in `line`. */
export function dockAppStatus({ dir = defaultAppDir(), projectDir = PROJECT_ROOT } = {}) {
  const app = appPath(dir);
  if (!fs.existsSync(app)) return { installed: false, ours: false, app, line: "The Dock app is not installed (optional: ./frame dock-app install)." };
  const m = readMarker(app);
  if (!m) return { installed: true, ours: false, app, line: `There is an app at ${app}, but this launcher did not build it.` };
  const here = m.projectDir === projectDir;
  const frameThere = fs.existsSync(path.join(m.projectDir, "frame"));
  const line = here
    ? `The Dock app is installed: ${app}, built ${clock(m.builtAt)} for this folder (${projectDir}).`
    : `The Dock app is installed: ${app}, built ${clock(m.builtAt)} for ${m.projectDir}${frameThere ? "" : " (which no longer has the frame)"}, not for this folder: run ./frame dock-app install to rebuild it for ${projectDir}.`;
  return { installed: true, ours: true, app, builtAt: m.builtAt, projectDir: m.projectDir, forThisFolder: here, line };
}
