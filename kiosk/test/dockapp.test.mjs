// The Dock app: building, installing and removing it (in a scratch folder, never ~/Applications),
// and dry runs of the applet against the stub frame (kiosk/dock/test/frame): nothing is shown on
// screen, nothing is started or stopped, and the log must hold the right words in the right order.

import assert from "node:assert/strict";
import { execFile, execFileSync, spawnSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, it, mock, test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import { APP_NAME, BUNDLE_ID, DOCK_ICON, DOCK_SOURCE, LOCAL_NETWORK_TEXT, appPath, appScript, dockAppStatus, installDockApp, readMarker, uninstallDockApp } from "../lib/dockapp.mjs";

const KIOSK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const STUB = path.join(KIOSK, "dock", "test", "frame");
const macOnly = { skip: process.platform !== "darwin" ? "macOS only" : false };
const canRunJXA = process.platform === "darwin" && spawnSync("/usr/bin/osascript", [
  "-l", "JavaScript", "-e",
  'const app = Application.currentApplication(); app.includeStandardAdditions = true; app.doShellScript("true");',
]).status === 0;

function exec(cmd, args, env = {}) {
  return new Promise((resolve) => {
    execFile(cmd, args, { env: { ...process.env, ...env }, timeout: 60_000, encoding: "utf8" }, (err, stdout, stderr) => resolve({ code: err ? (err.code ?? 1) : 0, stdout, stderr }));
  });
}

function scratch(name) {
  return fs.mkdtempSync(path.join(os.tmpdir(), `living-frame-${name}-`));
}

test("the project folder is written into the applet's script safely", () => {
  const t = 'const PROJECT_DIR = "__LIVING_FRAME_PROJECT__";\nconst X = 1;\n';
  assert.equal(appScript(t, "/Users/owner/holographic-frame"), 'const PROJECT_DIR = "/Users/owner/holographic-frame";\nconst X = 1;\n');
  assert.equal(appScript(t, '/a "b" \\c'), 'const PROJECT_DIR = "/a \\"b\\" \\\\c";\nconst X = 1;\n');
  assert.throws(() => appScript("const PROJECT_DIR = '/x';", "/y"), /no "__LIVING_FRAME_PROJECT__"/);
  // The real source has the placeholder exactly once, in code.
  assert.equal(fs.readFileSync(DOCK_SOURCE, "utf8").split('"__LIVING_FRAME_PROJECT__"').length, 2);
});

describe("building, installing and removing the app (scratch folder)", macOnly, () => {
  const dir = scratch("apps");
  const app = appPath(dir);
  const plistValue = async (key) => (await exec("/usr/bin/plutil", ["-extract", key, "raw", "-o", "-", path.join(app, "Contents", "Info.plist")])).stdout.trim();

  it("installs: an applet with our icon, bundle id, marker and a valid ad-hoc signature", async () => {
    const r = await installDockApp({ dir, projectDir: "/Users/owner/holographic-frame", builtAt: "2026-11-27T23:59:00.000Z" });
    assert.equal(r.ok, true, r.lines.join("\n"));
    assert.equal(r.app, app);
    assert.match(r.lines[0], /^Built the Dock app: /);
    assert.ok(r.lines.some((l) => /drag "Living Frame" onto the Dock\./.test(l)));
    assert.ok(fs.existsSync(path.join(app, "Contents", "MacOS", "applet")));
    assert.ok(fs.readFileSync(path.join(app, "Contents", "Resources", "applet.icns")).equals(fs.readFileSync(DOCK_ICON)), "our icon");
    assert.ok(!fs.existsSync(path.join(app, "Contents", "Resources", "Assets.car")), "no asset catalog to hide the icon");
    assert.equal(await plistValue("CFBundleIdentifier"), BUNDLE_ID);
    assert.equal(await plistValue("CFBundleName"), APP_NAME);
    assert.equal(await plistValue("CFBundleShortVersionString"), "1.1");
    assert.equal(await plistValue("NSLocalNetworkUsageDescription"), LOCAL_NETWORK_TEXT);
    assert.notEqual((await exec("/usr/bin/plutil", ["-extract", "CFBundleIconName", "raw", path.join(app, "Contents", "Info.plist")])).code, 0, "CFBundleIconName removed");
    const m = readMarker(app);
    assert.equal(m.projectDir, "/Users/owner/holographic-frame");
    assert.equal(m.builtAt, "2026-11-27T23:59:00.000Z");
    const sig = await exec("/usr/bin/codesign", ["-dv", app]);
    assert.match(sig.stderr, /Signature=adhoc/);
    assert.match(sig.stderr, new RegExp(`Identifier=${BUNDLE_ID.replace(/\./g, "\\.")}`));
    assert.equal((await exec("/usr/bin/codesign", ["--verify", "--strict", app])).code, 0);
    // No half-built bundle left behind.
    assert.deepEqual(fs.readdirSync(dir), [`${APP_NAME}.app`]);
  });

  it("status says where, when and for which folder", () => {
    const s = dockAppStatus({ dir, projectDir: "/Users/owner/holographic-frame" });
    assert.equal(s.installed, true);
    assert.equal(s.forThisFolder, true);
    assert.match(s.line, /^The Dock app is installed: .*Living Frame\.app, built 2026-11-2[78] \d\d:\d\d for this folder \(\/Users\/owner\/holographic-frame\)\.$/);
    const other = dockAppStatus({ dir, projectDir: "/Users/owner/moved-frame" });
    assert.equal(other.forThisFolder, false);
    assert.match(other.line, /not for this folder: run \.\/frame dock-app install to rebuild it for \/Users\/owner\/moved-frame\.$/);
    assert.match(other.line, /which no longer has the frame/);
  });

  it("the compiled app runs: a dry run against the stub, and a plain sentence when frame is missing", {
    skip: !canRunJXA && "JavaScript for Automation Standard Additions unavailable in this session",
  }, async () => {
    const work = scratch("compiled");
    const log = path.join(work, "dock-app.log");
    const scpt = path.join(app, "Contents", "Resources", "Scripts", "main.scpt");
    let r = await exec("/usr/bin/osascript", [scpt], { LIVING_FRAME_CMD: STUB, LIVING_FRAME_DRY_RUN: "1", LIVING_FRAME_LOG: log, STUB_FRAME_SCENARIO: "already-running", STUB_FRAME_STATE: work });
    assert.equal(r.code, 0, r.stderr);
    assert.match(fs.readFileSync(log, "utf8"), /DRY RUN dialog: The frame is already running\. \/ Camera and microphone: Aqara G100 \/ You can close the laptop now\. \/ Switching sources briefly restarts the frame\. \[buttons: Switch to Laptop, Stop the Frame, OK; default OK; gives up after 20 s\] -> gave up/);
    // Without LIVING_FRAME_CMD it looks in the folder written in at build time, which does not exist here.
    r = await exec("/usr/bin/osascript", [scpt], { LIVING_FRAME_DRY_RUN: "1", LIVING_FRAME_LOG: log, LIVING_FRAME_CMD: "" });
    assert.equal(r.code, 0, r.stderr);
    assert.match(
      fs.readFileSync(log, "utf8"),
      /DRY RUN dialog: Living Frame cannot find the frame launcher at \/Users\/owner\/holographic-frame\/frame\. \/ If the project folder was moved or renamed, build this app again from its new place: in Terminal, in that folder, run \.\/frame dock-app install\./,
    );
    fs.rmSync(work, { recursive: true, force: true });
  });

  it("a rebuild replaces our own app; another app of that name is never replaced or removed", async () => {
    const r = await installDockApp({ dir, projectDir: "/Users/owner/holographic-frame" });
    assert.equal(r.ok, true);
    assert.match(r.lines[0], /^Rebuilt the Dock app: /);
    const foreignDir = scratch("foreign");
    const foreign = appPath(foreignDir);
    fs.mkdirSync(path.join(foreign, "Contents"), { recursive: true });
    fs.writeFileSync(path.join(foreign, "Contents", "Info.plist"), "not ours");
    const i = await installDockApp({ dir: foreignDir });
    assert.equal(i.ok, false);
    assert.match(i.lines[0], /that this launcher did not build\. Nothing was changed\./);
    const u = uninstallDockApp({ dir: foreignDir });
    assert.equal(u.ok, false);
    assert.equal(fs.readFileSync(path.join(foreign, "Contents", "Info.plist"), "utf8"), "not ours");
    assert.match(dockAppStatus({ dir: foreignDir }).line, /this launcher did not build it/);
    fs.rmSync(foreignDir, { recursive: true, force: true });
  });

  it("while the frame runs, nothing is installed or removed (macOS rebuilds its network rules)", async () => {
    const before = fs.statSync(path.join(app, "Contents", "Info.plist")).mtimeMs;
    const i = await installDockApp({ dir, frameRunning: true });
    assert.equal(i.ok, false);
    assert.equal(i.lines[0], "The frame is running, so the Dock app was not installed. Nothing was changed.");
    assert.match(i.lines.join(" "), /Stop the frame first \(\.\/frame stop\), then run this again\./);
    const u = uninstallDockApp({ dir, frameRunning: true });
    assert.equal(u.ok, false);
    assert.equal(u.lines[0], "The frame is running, so the Dock app was not removed. Nothing was changed.");
    assert.equal(fs.statSync(path.join(app, "Contents", "Info.plist")).mtimeMs, before, "untouched");
  });

  it("uninstall removes only our app", () => {
    const u = uninstallDockApp({ dir });
    assert.equal(u.ok, true);
    assert.equal(u.lines[0], `Removed ${app}.`);
    assert.ok(!fs.existsSync(app));
    assert.equal(uninstallDockApp({ dir }).lines[0], `There is no Dock app at ${app}; nothing to remove.`);
    assert.equal(dockAppStatus({ dir }).line, "The Dock app is not installed (optional: ./frame dock-app install).");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

describe("an update that fails half-way, and what an interrupted one left (scratch folder)", macOnly, () => {
  const dir = scratch("apps-update");
  const app = appPath(dir);
  const realRename = fs.renameSync;
  const project = "/Users/owner/holographic-frame";
  /** Installs with the rename that puts the new build in place made to fail. */
  async function installWithFailingRename(builtAt) {
    const m = mock.method(fs, "renameSync", (from, to) => {
      if (to === app && path.basename(from).startsWith(`.${APP_NAME}.building-`)) {
        throw Object.assign(new Error("EPERM: operation not permitted (made to fail by the test)"), { code: "EPERM" });
      }
      return realRename(from, to);
    });
    try {
      return await installDockApp({ dir, projectDir: project, builtAt });
    } finally {
      m.mock.restore();
    }
  }

  it("the rename that puts the new app in place fails: the old app is still there, with its marker", async () => {
    const first = await installDockApp({ dir, projectDir: project, builtAt: "2026-11-28T09:00:00.000Z" });
    assert.equal(first.ok, true, first.lines.join("\n"));
    const r = await installWithFailingRename("2026-11-28T10:00:00.000Z");
    assert.equal(r.ok, false);
    assert.match(r.lines[0], /^The new Dock app could not be put in place: EPERM/);
    assert.match(r.lines.join(" "), /The old Dock app is still in place; nothing was changed\./);
    assert.equal(readMarker(app)?.builtAt, "2026-11-28T09:00:00.000Z", "the old app, with its marker");
    assert.equal((await exec("/usr/bin/codesign", ["--verify", "--strict", app])).code, 0, "still whole");
    assert.deepEqual(fs.readdirSync(dir), [`${APP_NAME}.app`], "nothing left beside it");
  });

  it("an install interrupted between its two renames: the next install puts the old app back first", async () => {
    // As if killed after moving the old app aside and before putting the new one in place.
    const aside = path.join(dir, `.${APP_NAME}.old-424242.app`);
    fs.renameSync(app, aside);
    fs.cpSync(aside, path.join(dir, `.${APP_NAME}.building-424242.app`), { recursive: true });
    assert.ok(!fs.existsSync(app));
    // This install's own rename fails too, so what stays in place is what the recovery put back.
    const r = await installWithFailingRename("2026-11-28T11:00:00.000Z");
    assert.equal(r.ok, false);
    assert.equal(readMarker(app)?.builtAt, "2026-11-28T09:00:00.000Z", "the old app was put back");
    assert.match(r.lines.join(" "), /An earlier install was interrupted; the previous Dock app was put back\./);
    assert.deepEqual(fs.readdirSync(dir), [`${APP_NAME}.app`], "the leftover new build was cleared");
  });

  it("a leftover copy beside a working app is cleared on the next install; a bundle without our marker is never touched", async () => {
    fs.cpSync(app, path.join(dir, `.${APP_NAME}.old-515151.app`), { recursive: true });
    const foreign = path.join(dir, `.${APP_NAME}.old-616161.app`);
    fs.mkdirSync(path.join(foreign, "Contents"), { recursive: true });
    fs.writeFileSync(path.join(foreign, "Contents", "Info.plist"), "not ours");
    const r = await installDockApp({ dir, projectDir: project, builtAt: "2026-11-28T12:00:00.000Z" });
    assert.equal(r.ok, true, r.lines.join("\n"));
    assert.match(r.lines[0], /^Rebuilt the Dock app: /);
    assert.equal(r.lines.at(-1), "Removed what an interrupted earlier install had left beside the Dock app.");
    assert.equal(readMarker(app)?.builtAt, "2026-11-28T12:00:00.000Z");
    assert.deepEqual(fs.readdirSync(dir).sort(), [`.${APP_NAME}.old-616161.app`, `${APP_NAME}.app`].sort());
    assert.equal(fs.readFileSync(path.join(foreign, "Contents", "Info.plist"), "utf8"), "not ours");
    fs.rmSync(dir, { recursive: true, force: true });
  });
});

/** Runs the applet's source in dry-run mode against the stub; returns its log lines and the stub's calls. */
async function dryRun(scenario, env = {}, priorState = null) {
  const work = scratch(`dry-${scenario}`);
  const log = path.join(work, "logs", "dock-app.log");
  fs.mkdirSync(path.dirname(log));
  const stateDir = path.join(work, "state");
  const stateFile = path.join(stateDir, "stub-state.json");
  if (priorState) {
    fs.mkdirSync(stateDir);
    fs.writeFileSync(stateFile, JSON.stringify({ ...priorState, calls: [] }));
  }
  const testEnv = {
    LIVING_FRAME_CMD: STUB,
    LIVING_FRAME_DRY_RUN: "1",
    LIVING_FRAME_LOG: log,
    LIVING_FRAME_DRY_RUN_BUTTON: "Start with Aqara",
    LIVING_FRAME_POLL_S: "0.05",
    LIVING_FRAME_MAX_WAIT_S: "2",
    STUB_FRAME_SCENARIO: scenario,
    STUB_FRAME_STATE: stateDir,
    ...env,
  };
  if (canRunJXA) {
    const r = await exec("/usr/bin/osascript", ["-l", "JavaScript", DOCK_SOURCE], testEnv);
    assert.equal(r.code, 0, r.stderr);
  } else {
    const app = {
      systemAttribute: (key) => testEnv[key] ?? "",
      doShellScript: (cmd) => execFileSync("/bin/sh", ["-c", cmd], { env: { ...process.env, ...testEnv }, encoding: "utf8" }),
    };
    const timer = new Int32Array(new SharedArrayBuffer(4));
    vm.runInNewContext(fs.readFileSync(DOCK_SOURCE, "utf8") + "\nrun();", {
      Application: { currentApplication: () => app },
      delay: (seconds) => Atomics.wait(timer, 0, 0, seconds * 1000),
    }, { filename: DOCK_SOURCE, timeout: 15_000 });
  }
  const lines = fs.readFileSync(log, "utf8").split("\n");
  const state = JSON.parse(fs.readFileSync(stateFile, "utf8"));
  fs.rmSync(work, { recursive: true, force: true });
  return { calls: state.calls, state, text: lines.join("\n") };
}

/** Each expected piece must appear, in this order, in the log. */
function inOrder(text, pieces) {
  let from = 0;
  for (const p of pieces) {
    const i = text.indexOf(p, from);
    assert.ok(i >= 0, `missing (in order): ${p}\n--- log ---\n${text}`);
    from = i + p.length;
  }
}

const dialogEnd = (buttons = "OK") => `[buttons: ${buttons}; default OK; gives up after 20 s] -> `;

describe("dry runs of the app against the stub frame", { concurrency: true }, () => {
  it("not running: starts it, shows each step, then 'You can close the laptop now.' with a sound", async () => {
    const { text, calls } = await dryRun("start-then-ready");
    inOrder(text, [
      "Living Frame was clicked (dry run)",
      "the frame is not running",
      "DRY RUN progress: Starting with Aqara G100…",
      "The frame is running in the background (pid 4242). (stub)",
      "./frame source aqara ended with exit code 0",
      "DRY RUN progress: Starting: waiting for the hologram.",
      "DRY RUN progress: Starting: waiting for the camera.",
      "DRY RUN progress: Starting: waiting for the camera. If macOS asks about devices on your local network, choose Allow.",
      "DRY RUN progress: You can close the laptop now.",
      "verdict: ready",
      "DRY RUN notification: You can close the laptop now. (with a sound)",
      `DRY RUN dialog: Aqara G100 / You can close the laptop now. ${dialogEnd()}gave up`,
      "done",
    ]);
    assert.deepEqual(calls, ["ready --json", "source --json", "source aqara", "ready --json", "ready --json", "ready --json", "ready --json"]);
  });

  it("the camera never arrives: ready without camera, with the local network switch", async () => {
    const { text } = await dryRun("start-then-no-camera");
    inOrder(text, [
      "verdict: ready_without_camera",
      "DRY RUN notification: You can close the laptop now. The camera could not be reached, so the cat will not see or hear anyone. (with a sound)",
      "DRY RUN dialog: Aqara G100 / You can close the laptop now. The camera could not be reached, so the cat will not see or hear anyone. / macOS may be blocking the frame from your local network: in System Settings, Privacy & Security, Local Network, Living Frame must be on. Then stop the frame and start it again. Everything else works. ",
    ]);
  });

  it("blocked by the battery: keeps waiting (the owner can plug in), then says what to do; no notification", async () => {
    const { text } = await dryRun("start-then-blocked");
    inOrder(text, [
      "DRY RUN progress: Do not close the laptop yet: plug in the power adapter.",
      "verdict: blocked",
      `DRY RUN dialog: Aqara G100 / Do not close the laptop yet: plug in the power adapter. / On battery (76 %). With the lid shut on battery this Mac would go to sleep: plug in the power adapter, or use an app such as Amphetamine with its closed-display setting so the Mac stays awake with the lid shut. The frame itself keeps running. ${dialogEnd()}gave up`,
    ]);
    assert.doesNotMatch(text, /notification/);
  });

  it("blocked: the Go is not connected", async () => {
    const { text } = await dryRun("start-then-no-go");
    inOrder(text, [
      "DRY RUN progress: Starting: looking for the Looking Glass Go.",
      "DRY RUN progress: Do not close the laptop yet: the Looking Glass Go is not connected.",
      "DRY RUN dialog: Aqara G100 / Do not close the laptop yet: the Looking Glass Go is not connected. / The Looking Glass Go is not connected. Plug it in (USB-C and power); the frame notices within a few seconds and opens the cat on it. ",
    ]);
  });

  it("blocked: the hologram did not come up", async () => {
    const { text } = await dryRun("start-then-no-hologram");
    inOrder(text, [
      "DRY RUN progress: Starting: waiting for the hologram.",
      "DRY RUN dialog: Aqara G100 / Do not close the laptop yet: the hologram did not come up. / The page says the hologram is idle. Try stopping the frame and starting it again. ",
    ]);
  });

  it("still starting when the wait runs out: says so, and to click again", async () => {
    const { text } = await dryRun("start-then-ready", { LIVING_FRAME_MAX_WAIT_S: "0" });
    inOrder(text, ["verdict: starting", "DRY RUN dialog: Aqara G100 / The frame is still starting. Keep the lid open. / Starting: waiting for the hologram. / Click the icon again in a minute to see how it is doing. "]);
  });

  it("the start fails: says so and where to look", async () => {
    const { text, calls } = await dryRun("start-fails");
    inOrder(text, ["./frame source aqara ended with exit code 1", "DRY RUN dialog: The frame could not start with Aqara G100. / The frame did not start. See kiosk/logs/frame.log and kiosk/logs/frame.out.log. (stub) "]);
    assert.deepEqual(calls, ["ready --json", "source --json", "source aqara"]);
  });

  it("already running: how it is doing, Stop the Frame or OK; giving up stops nothing", async () => {
    const { text, calls } = await dryRun("already-running", { LIVING_FRAME_DRY_RUN_BUTTON: "" });
    inOrder(text, ["the frame is running (ready): You can close the laptop now.", `DRY RUN dialog: The frame is already running. / Camera and microphone: Aqara G100 / You can close the laptop now. / Switching sources briefly restarts the frame. ${dialogEnd("Switch to Laptop, Stop the Frame, OK")}gave up`]);
    assert.deepEqual(calls, ["ready --json", "source --json"], "only read");
    const b = await dryRun("already-running-blocked");
    inOrder(b.text, [`DRY RUN dialog: The frame is already running. / Camera and microphone: Aqara G100 / Do not close the laptop yet: plug in the power adapter. / On battery (76 %).`]);
  });

  it("already running, Stop the Frame pressed: stops it, then 'The frame has stopped.'", async () => {
    const { text, calls } = await dryRun("stopped-after-stop", { LIVING_FRAME_DRY_RUN_BUTTON: "Stop the Frame" });
    inOrder(text, [
      `DRY RUN dialog: The frame is already running. / Camera and microphone: Aqara G100 / You can close the laptop now. / Switching sources briefly restarts the frame. ${dialogEnd("Switch to Laptop, Stop the Frame, OK")}pressed Stop the Frame`,
      "DRY RUN progress: Stopping the frame…",
      "./frame stop ended with exit code 0",
      `DRY RUN dialog: The frame has stopped. ${dialogEnd()}gave up`,
    ]);
    assert.deepEqual(calls, ["ready --json", "source --json", "stop", "ready --json"]);
  });

  it("Cancel and timeout leave the frame stopped and preserve the saved default", async () => {
    const buttons = "[buttons: Cancel, Start with Laptop, Start with Aqara; default ";
    const canceled = await dryRun("laptop-saved", { LIVING_FRAME_DRY_RUN_BUTTON: "Cancel" });
    assert.ok(canceled.text.includes(buttons + "Start with Laptop; gives up after 20 s] -> pressed Cancel"));
    assert.deepEqual(canceled.calls, ["ready --json", "source --json"]);
    assert.equal(canceled.state.saved, "laptop");
    assert.equal(canceled.state.running, false);
    const timedOut = await dryRun("start-then-ready", { LIVING_FRAME_DRY_RUN_BUTTON: "" });
    assert.ok(timedOut.text.includes(buttons + "Start with Aqara; gives up after 20 s] -> gave up"));
    assert.deepEqual(timedOut.calls, ["ready --json", "source --json"]);
    assert.equal(timedOut.state.running, false);
  });

  it("switches both ways, including while starting, and reopens with the saved choice", async () => {
    const laptop = await dryRun("switch-while-starting", { LIVING_FRAME_DRY_RUN_BUTTON: "Switch to Laptop" });
    inOrder(laptop.text, [
      "the frame is running (starting)",
      "Switching sources briefly restarts the frame.",
      "pressed Switch to Laptop",
      "./frame source laptop ended with exit code 0",
      "DRY RUN dialog: MacBook camera and microphone",
    ]);
    assert.match(laptop.text, /keep the laptop lid open/i);
    assert.doesNotMatch(laptop.text, /notification/);
    assert.equal(laptop.state.active, "laptop");

    const aqara = await dryRun("laptop-running", { LIVING_FRAME_DRY_RUN_BUTTON: "Switch to Aqara" }, laptop.state);
    inOrder(aqara.text, [
      "Camera and microphone: MacBook camera and microphone",
      "pressed Switch to Aqara",
      "./frame source aqara ended with exit code 0",
      "DRY RUN notification:",
    ]);
    assert.equal(aqara.state.active, "aqara");
    const stopped = await dryRun("already-running", { LIVING_FRAME_DRY_RUN_BUTTON: "Stop the Frame" }, laptop.state);
    assert.equal(stopped.state.running, false);
    const reopened = await dryRun("laptop-running", { LIVING_FRAME_DRY_RUN_BUTTON: "" }, stopped.state);
    assert.match(reopened.text, /default Start with Laptop; gives up/);
    assert.equal(reopened.state.saved, "laptop");
  });

  it("shows a failed switch and keeps the prior source running", async () => {
    const { text, state, calls } = await dryRun("switch-stop-fails", { LIVING_FRAME_DRY_RUN_BUTTON: "Switch to Laptop" });
    assert.match(text, /DRY RUN dialog: The frame could not switch to MacBook camera and microphone\. \/ The existing frame did not stop\./);
    assert.deepEqual(calls, ["ready --json", "source --json", "source laptop"]);
    assert.equal(state.active, "aqara");
    assert.equal(state.running, true);
  });

  it("reopening a legacy run shows its source and how to choose on a normal start", async () => {
    const { text, calls } = await dryRun("legacy-running", { LIVING_FRAME_DRY_RUN_BUTTON: "OK" });
    assert.match(text, /Camera and microphone: Custom camera and microphone settings/);
    assert.match(text, /To choose a source, stop the frame and click the icon again/);
    assert.match(text, /\[buttons: Stop the Frame, OK; default OK; gives up after 20 s\] -> pressed OK/);
    assert.deepEqual(calls, ["ready --json", "source --json"]);
  });

  it("laptop sensor failures show help without the close-lid notification", async () => {
    for (const [scenario, expected] of [
      ["laptop-mic-missing", /microphone could not be selected/i],
      ["laptop-permission-denied", /Allow the camera for Google Chrome/],
    ]) {
      const { text } = await dryRun(scenario, { LIVING_FRAME_DRY_RUN_BUTTON: "Start with Laptop" });
      assert.match(text, /verdict: ready_without_camera/);
      const result = text.split("DRY RUN dialog: MacBook camera and microphone").at(-1);
      assert.match(result, /keep the laptop lid open/i);
      assert.match(result, expected);
      assert.doesNotMatch(text, /notification/);
    }
  });

  it("a stale laptop heartbeat cannot produce a usable Go message or chime", async () => {
    const { text } = await dryRun("laptop-stale", {
      LIVING_FRAME_DRY_RUN_BUTTON: "Start with Laptop",
      LIVING_FRAME_MAX_WAIT_S: "0",
    });
    assert.match(text, /verdict: blocked/);
    assert.match(text, /stopped reporting/);
    assert.doesNotMatch(text, /notification/);
  });
});
