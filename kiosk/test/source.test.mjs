import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { resolvePageSettings } from "../lib/pagesettings.mjs";
import { describeSource, pageOverridesForSwitch, readSavedSource, requireBuiltInPage, saveSource } from "../lib/source.mjs";

const frame = fileURLToPath(new URL("../frame.mjs", import.meta.url));

function scratch(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-source-test-"));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}

test("saving one pair is atomic and preserves the previous pair on invalid input", (t) => {
  const preference = path.join(scratch(t), "run", "sensor-source");
  assert.equal(readSavedSource(preference), null);
  saveSource("laptop", preference);
  assert.equal(readSavedSource(preference), "laptop");
  assert.throws(() => saveSource("invalid", preference), /Choose laptop or aqara/);
  assert.equal(readSavedSource(preference), "laptop");
  saveSource("aqara", preference);
  assert.equal(readSavedSource(preference), "aqara");
  assert.deepEqual(fs.readdirSync(path.dirname(preference)), ["sensor-source"]);
});

test("a switch changes only source overrides and retains the current preview and sensor-disable flags", () => {
  const config = { page: { cameraSource: "network", poseHz: 6 } };
  const cli = "cat=ember-2&cameraSource=network&micSource=network&builtIn=0&mic=0&faceHz=0";
  const next = resolvePageSettings({ config, source: "laptop", cli: pageOverridesForSwitch(cli) });
  const params = new URLSearchParams(next.path.split("?")[1]);
  assert.equal(params.get("cat"), "ember-2");
  assert.equal(params.get("poseHz"), "6");
  assert.equal(params.get("faceHz"), "0");
  assert.equal(params.get("mic"), "0");
  assert.equal(params.get("cameraSource"), "device");
  assert.equal(params.get("micSource"), "device");
  assert.equal(params.get("builtIn"), "1");
  assert.equal(describeSource(next.settings).active, "laptop");
  assert.equal(describeSource(next.settings).micEnabled, false);
  assert.equal(describeSource(resolvePageSettings({ config, source: "aqara" }).settings).active, "aqara");
  assert.equal(describeSource(resolvePageSettings({ config, source: "laptop", cli: "micSource=network" }).settings).active, "custom");
});

test("laptop preflight rejects old and missing sites before any stop or start", (t) => {
  const dir = scratch(t);
  assert.throws(() => requireBuiltInPage(dir), /does not support built-in inputs/);
  const index = path.join(dir, "index.html");
  fs.writeFileSync(index, "<title>Older preview</title>");
  assert.throws(() => requireBuiltInPage(dir), /Rebuild that site/);
  fs.writeFileSync(index, '<meta name="living-frame-built-in-inputs" content="1">');
  assert.doesNotThrow(() => requireBuiltInPage(dir));
});

/** A frame command that keeps running (`frame logs -f` on a scratch log in the instance); returns its pid. */
async function liveFrameCommand(t, dir) {
  fs.mkdirSync(path.join(dir, "logs"), { recursive: true });
  fs.writeFileSync(path.join(dir, "logs", "frame.log"), "a line\n");
  const child = spawn(process.execPath, [frame, "logs", "-f"], { env: { ...process.env, FRAME_INSTANCE_DIR: dir }, stdio: ["ignore", "pipe", "ignore"] });
  t.after(() => child.kill());
  await once(child.stdout, "data"); // it has printed the log, so it is running frame.mjs now
  return child.pid;
}

test("control commands respect a lock held by a live frame command while source status stays readable", async (t) => {
  const dir = scratch(t);
  const run = path.join(dir, "run");
  fs.mkdirSync(run);
  const holder = await liveFrameCommand(t, dir);
  const lock = path.join(run, "frame-control.lock");
  fs.writeFileSync(lock, `${holder}\n`);
  const call = (...args) => spawnSync(process.execPath, [frame, ...args], {
    env: { ...process.env, FRAME_INSTANCE_DIR: dir },
    encoding: "utf8",
    timeout: 3000,
  });
  // stop first: in this empty instance it is harmless even if the lock were wrongly taken, and
  // its failed assertion ends the loop before start or source could run.
  for (const args of [["stop"], ["start", "--no-chrome"], ["source", "laptop"]]) {
    const result = call(...args);
    assert.equal(result.status, 1);
    assert.match(result.stderr, /Another frame command is in progress/);
  }
  const query = call("source", "--json");
  assert.equal(query.status, 0);
  assert.deepEqual(JSON.parse(query.stdout), { running: false, active: null, activeLabel: null, saved: null, canSwitch: false });
  assert.deepEqual(fs.readdirSync(run), ["frame-control.lock"]);
  assert.equal(fs.readFileSync(lock, "utf8"), `${holder}\n`, "left as it was");
});

test("a lock left by a command that is gone, or held by a process that is not a frame command, is recovered", (t) => {
  const dir = scratch(t);
  const run = path.join(dir, "run");
  fs.mkdirSync(run);
  const lock = path.join(run, "frame-control.lock");
  // `stop` in this empty instance only says the frame is not running.
  const stop = () => spawnSync(process.execPath, [frame, "stop"], { env: { ...process.env, FRAME_INSTANCE_DIR: dir }, encoding: "utf8", timeout: 5000 });
  const dead = spawnSync(process.execPath, ["-e", ""]).pid;
  for (const [content, why] of [
    [`${dead}\n`, new RegExp(`process ${dead} is no longer running`)],
    [`${process.pid}\n`, new RegExp(`process ${process.pid} is not a frame command`)], // this test, alive
  ]) {
    fs.writeFileSync(lock, content);
    const r = stop();
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /The frame is not running\./);
    assert.match(r.stderr, why);
    assert.ok(!fs.existsSync(lock), "taken, then released");
  }
  // Empty: respected while young (its command may be about to write its number), recovered after 10 s.
  fs.writeFileSync(lock, "");
  let r = stop();
  assert.equal(r.status, 1);
  assert.match(r.stderr, /Another frame command is in progress/);
  assert.ok(fs.existsSync(lock));
  const old = new Date(Date.now() - 11_000);
  fs.utimesSync(lock, old, old);
  r = stop();
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stderr, /empty and more than 10 s old/);
  assert.ok(!fs.existsSync(lock));
});
