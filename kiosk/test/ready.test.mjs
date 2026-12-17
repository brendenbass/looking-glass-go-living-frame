// `frame ready`: the verdict on whether the lid can be shut, from made-up status objects.
// The base status is the real shape of the owner's running launcher on 27 Nov 2026 (started
// before `ready` existed), saved with the camera address masked as status prints it:
// kiosk/fixtures/status-2026-11-27.json.

import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { EXIT_CODES, READY_TIMING, judgeReady, readyExitCode, readyLines, withPowerReading } from "../lib/ready.mjs";
import { describeSource, sourcePageSettings } from "../lib/source.mjs";

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "status-2026-11-27.json");
const real = () => JSON.parse(fs.readFileSync(FIXTURE, "utf8"));
const NOW = real().startedAt + real().uptimeMs; // the moment it was read

/** The real status as if the launcher had been up only `ms` (Chrome launched 0.1 s after it). */
function at(ms, s = real()) {
  s.uptimeMs = ms;
  s.startedAt = NOW - ms;
  s.chrome.launchedAt = NOW - ms + 100;
  return s;
}
const byId = (r) => Object.fromEntries(r.checks.map((c) => [c.id, c]));

function laptop() {
  const s = at(60_000);
  s.source = describeSource(sourcePageSettings("laptop"));
  s.camera.enabled = false;
  s.heartbeat.receivedAgoMs = 100;
  Object.assign(s.heartbeat.body, { cameraSource: "device", micSource: "device", builtIn: true });
  return s;
}

test("laptop mode uses both fresh device readings and keeps the lid open on battery", () => {
  const s = laptop();
  s.power.source = "battery";
  const r = judgeReady(s, NOW);
  assert.equal(r.source, "laptop");
  assert.equal(r.verdict, "ready");
  assert.equal(r.goUsable, true);
  assert.equal(r.canCloseLid, false);
  assert.equal(byId(r).camera.state, "ok");
  assert.equal(byId(r).microphone.state, "ok");
  assert.match(r.headline, /Keep the laptop lid open/);
});

test("laptop shortages identify the affected input while the Go remains usable", () => {
  const s = laptop();
  s.heartbeat.body.mic = "no microphone";
  s.heartbeat.body.camera = "denied";
  const r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready_without_camera");
  assert.equal(r.goUsable, true);
  assert.equal(r.canCloseLid, false);
  assert.match(byId(r).camera.text, /Allow the camera for Google Chrome/);
  assert.match(byId(r).microphone.text, /microphone could not be selected/);
});

test("an old page or stale heartbeat cannot confirm a laptop input", () => {
  const s = laptop();
  delete s.heartbeat.body.builtIn;
  const old = judgeReady(s, NOW);
  assert.match(byId(old).camera.text, /cannot confirm built-in/);
  s.heartbeat.body.builtIn = true;
  s.heartbeat.receivedAgoMs = READY_TIMING.heartbeatFreshMs + 1;
  const stale = judgeReady(s, NOW);
  assert.equal(byId(stale).camera.state, "problem");
  assert.equal(byId(stale).microphone.state, "problem");
});

test("the owner's running frame on 27 Nov (real shape): ready, and every check ok", () => {
  const r = judgeReady(real(), NOW);
  assert.equal(r.v, 1);
  assert.equal(r.running, true);
  assert.equal(r.verdict, "ready");
  assert.equal(r.canCloseLid, true);
  assert.equal(r.headline, "You can close the laptop now.");
  assert.equal(r.detail, null);
  assert.equal(r.sinceStartMs, real().uptimeMs);
  assert.deepEqual(r.checks.map((c) => c.id), ["go", "hologram", "camera", "microphone", "power", "home"]);
  assert.deepEqual(r.checks.map((c) => c.state), ["ok", "ok", "ok", "ok", "ok", "ok"]);
  const c = byId(r);
  assert.equal(c.go.text, "LKG-E00000 is connected.");
  assert.equal(c.hologram.text, "The cat is showing on the Go: full screen, pixel exact, in front (60 frames a second).");
  assert.equal(c.camera.text, "Pictures arriving (20 a second), and the cat is using them.");
  assert.equal(c.home.text, 'Shown as "Living Frame", paired with 2 Home apps; the director is running.');
  for (const k of Object.keys(r.checks[0])) assert.ok(["id", "label", "state", "text"].includes(k), `only the documented fields: ${k}`);
  assert.equal(readyExitCode(r), 0);
  // Nothing of the camera's address ever comes out of `ready`.
  assert.doesNotMatch(JSON.stringify(r), /rtsp|192\.168|\*\*\*/);
});

test("not running: stopped, exit code 4", () => {
  for (const s of [{ running: false }, { running: false, stale: true }, null, undefined, "nonsense"]) {
    const r = judgeReady(s, NOW);
    assert.equal(r.verdict, "stopped");
    assert.equal(r.running, false);
    assert.equal(r.canCloseLid, false);
    assert.equal(r.headline, "The frame is not running.");
    assert.deepEqual(r.checks, []);
    assert.equal(readyExitCode(r), 4);
  }
});

test("just started: waiting for the hologram, then for the camera, then ready", () => {
  // 1 s: Chrome launched, the page has not reported in yet, the relay is starting.
  let s = at(1_000);
  s.chrome.heartbeat = { lastAgoMs: null, anyAgoMs: null, pixelExact: null, notExactForMs: null };
  s.chrome.front = null;
  s.heartbeat = null;
  s.camera.state = "relay starting";
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "starting");
  assert.equal(r.canCloseLid, false);
  assert.equal(r.headline, "Starting: waiting for the hologram.");
  assert.equal(byId(r).hologram.text, "Chrome is open; waiting for the page to report in.");
  assert.equal(readyExitCode(r), 2);

  // 8 s: hologram up; the camera's pictures are not at the relay yet.
  s = at(8_000);
  s.camera.state = "waiting for the camera stream";
  s.heartbeat.body.camera = "connecting";
  s.heartbeat.body.mic = "connecting";
  r = judgeReady(s, NOW);
  assert.equal(r.verdict, "starting");
  assert.equal(r.headline, "Starting: waiting for the camera.");
  assert.equal(byId(r).hologram.state, "ok");

  // 16 s, still no pictures: the local network question is mentioned.
  s = at(16_000, s);
  r = judgeReady(s, NOW);
  assert.equal(r.headline, "Starting: waiting for the camera. If macOS asks about devices on your local network, choose Allow.");
  assert.match(byId(r).camera.text, /choose Allow\.$/);

  // 18 s: pictures at the relay, not yet in the page: no hint, still waiting.
  s.camera.state = "pictures arriving";
  r = judgeReady(at(18_000, s), NOW);
  assert.equal(r.headline, "Starting: waiting for the camera.");
  assert.equal(byId(r).camera.text, "The camera's pictures are arriving; waiting for the cat's page to use them.");

  // 23 s: the page has them, sound too.
  s.heartbeat.body.camera = "running";
  s.heartbeat.body.mic = "running";
  r = judgeReady(at(23_000, s), NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(r.headline, "You can close the laptop now.");
});

test("the Go: looked for during the first seconds, then a blocker", () => {
  const s = at(3_000);
  s.chrome.go = null;
  s.chrome.pid = null;
  s.chrome.front = null;
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "starting");
  assert.equal(r.headline, "Starting: looking for the Looking Glass Go.");
  r = judgeReady(at(READY_TIMING.goGraceMs + 1, s), NOW);
  assert.equal(r.verdict, "blocked");
  assert.equal(r.canCloseLid, false);
  assert.equal(r.headline, "Do not close the laptop yet: the Looking Glass Go is not connected.");
  assert.match(r.detail, /^The Looking Glass Go is not connected\. Plug it in \(USB-C and power\)/);
  assert.equal(byId(r).go.state, "problem");
  assert.equal(byId(r).hologram.state, "waiting", "the hologram waits for the Go; it is not a second blocker");
  assert.equal(readyExitCode(r), 3);
});

test("the hologram: waiting while young, a blocker after 75 s; young again after a relaunch", () => {
  const cases = [
    ["page silent", (s) => { s.chrome.heartbeat.lastAgoMs = 40_000; }, /last reported 40 s ago/, /has stopped reporting \(last report 40 s ago\)/],
    ["hologram idle", (s) => { s.heartbeat.body.hologram = "idle"; }, /switch on \(the page says: idle\)/, /The page says the hologram is idle\./],
    ["not pixel exact", (s) => { s.chrome.heartbeat.pixelExact = false; }, /fill the Go exactly/, /not exactly full screen/],
    ["not full screen", (s) => { s.chrome.front.fullScreen = false; }, /fill the Go exactly/, /not exactly full screen/],
    ["not in front", (s) => { s.chrome.front.inFront = false; s.chrome.front.showingOnGo = false; }, /showing on the Go/, /showing something else, not the cat/],
    ["no Chrome", (s) => { s.chrome.pid = null; s.chrome.nextLaunchInMs = 15_000; }, /Opening Chrome on the Go\. The frame opens it again in 15 s\./, /Chrome is not running on the Go\./],
  ];
  for (const [name, spoil, waitText, problemText] of cases) {
    const young = at(20_000);
    spoil(young);
    let r = judgeReady(young, NOW);
    assert.equal(r.verdict, "starting", name);
    assert.equal(r.headline, "Starting: waiting for the hologram.", name);
    assert.match(byId(r).hologram.text, waitText, name);

    const old = at(READY_TIMING.hologramMs + 1_000);
    spoil(old);
    r = judgeReady(old, NOW);
    assert.equal(r.verdict, "blocked", name);
    assert.equal(r.headline, "Do not close the laptop yet: the hologram did not come up.", name);
    assert.match(r.detail, problemText, name);
    assert.match(r.detail, /Try stopping the frame and starting it again\.$/, name);

    // Running for an hour, Chrome relaunched 10 s ago: young again.
    const relaunched = at(3_600_000);
    spoil(relaunched);
    relaunched.chrome.launchedAt = NOW - 10_000;
    assert.equal(judgeReady(relaunched, NOW).verdict, "starting", name);
  }
});

test("a locked Mac and Chrome switched off or headless block at once", () => {
  let s = at(5_000);
  s.chrome.locked = true;
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "blocked");
  assert.equal(r.headline, "Do not close the laptop yet: unlock the Mac.");
  s = real();
  s.chrome = { enabled: false, mode: "off", state: "off" };
  r = judgeReady(s, NOW);
  assert.equal(r.verdict, "blocked");
  assert.equal(byId(r).go.state, "skipped");
  assert.match(byId(r).hologram.text, /--no-chrome/);
  s.chrome = { ...real().chrome, mode: "headless" };
  assert.match(byId(judgeReady(s, NOW)).hologram.text, /without a window/);
});

/** A battery reading as lib/power.mjs gives it; sleepDisabled is macOS's SleepDisabled (Amphetamine sets it). */
function battery(percent, { remainingMin = null, sleepDisabled = false } = {}) {
  return { source: "battery", percent, state: "discharging", hasBattery: true, remainingMin, settings: { displaysleep: 10, sleep: 0, sleepDisabled }, ok: true };
}

test("on battery with the Mac set not to sleep: ready, the lid can be shut, and the headline gives the time left", () => {
  const s = real();
  s.power = battery(87, { remainingMin: 140, sleepDisabled: true });
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(r.canCloseLid, true);
  assert.equal(r.headline, "You can close the laptop now. It is on battery: about 2 h 20 min left.");
  assert.equal(r.detail, null);
  assert.equal(byId(r).power.state, "ok");
  assert.equal(byId(r).power.text, "On battery (87 %), about 2 h 20 min left. This Mac is set not to sleep with the lid shut, so the frame keeps running until the battery is low.");
  assert.equal(readyExitCode(r), 0);
  // macOS has no estimate yet (the first minutes after unplugging): the time is left out.
  s.power = battery(87, { sleepDisabled: true });
  r = judgeReady(s, NOW);
  assert.equal(r.headline, "You can close the laptop now. It is on battery (87 %).");
  assert.equal(byId(r).power.text, "On battery (87 %). This Mac is set not to sleep with the lid shut, so the frame keeps running until the battery is low.");
  // With the camera missing too, the battery comes first.
  const t = at(READY_TIMING.cameraGraceMs + 1_000);
  t.camera.state = "camera not reachable yet";
  t.heartbeat.body.camera = "retrying";
  t.power = battery(60, { remainingMin: 95, sleepDisabled: true });
  assert.equal(judgeReady(t, NOW).headline, "You can close the laptop now. It is on battery: about 1 h 35 min left. The camera could not be reached, so the cat will not see or hear anyone.");
  // On the adapter: as before.
  s.power = { ...real().power, settings: { displaysleep: 10, sleep: 0, sleepDisabled: true } };
  r = judgeReady(s, NOW);
  assert.equal(r.headline, "You can close the laptop now.");
  assert.equal(byId(r).power.text, "On the power adapter.");
});

test("on battery at 10 % or below: blocked, even with the Mac set not to sleep", () => {
  const s = real();
  s.power = battery(8, { remainingMin: 12, sleepDisabled: true });
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "blocked");
  assert.equal(r.canCloseLid, false);
  assert.equal(r.headline, "Do not close the laptop yet: the battery is at 8 %: plug in the power adapter.");
  assert.equal(r.detail, "On battery (8 %), about 12 min left. The battery is too low to keep running with the lid shut: plug in the power adapter. The frame itself keeps running.");
  s.power = battery(10, { sleepDisabled: true });
  assert.equal(judgeReady(s, NOW).verdict, "blocked");
  s.power = battery(11, { sleepDisabled: true });
  assert.equal(judgeReady(s, NOW).verdict, "ready");
});

test("the Laptop pair on battery: unchanged, whatever the sleep setting or level", () => {
  for (const power of [battery(87, { remainingMin: 140, sleepDisabled: true }), battery(5, { sleepDisabled: true }), battery(5)]) {
    const s = laptop();
    s.power = power;
    const r = judgeReady(s, NOW);
    assert.equal(r.verdict, "ready");
    assert.equal(r.canCloseLid, false);
    assert.equal(byId(r).power.state, "ok");
    assert.equal(byId(r).power.text, `On battery (${power.percent} %).`);
    assert.equal(r.headline, "The cat is showing on the Go. Keep the laptop lid open for the selected inputs.");
  }
});

test("on battery with the Mac set to sleep: a blocker at once, even while starting, with the way out; the frame itself keeps running", () => {
  const s = at(2_000);
  s.power = { source: "battery", percent: 80, state: "discharging", hasBattery: true };
  s.heartbeat = null;
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "blocked");
  assert.equal(r.headline, "Do not close the laptop yet: plug in the power adapter.");
  const wayOut = "On battery (80 %). With the lid shut on battery this Mac would go to sleep: plug in the power adapter, or use an app such as Amphetamine with its closed-display setting so the Mac stays awake with the lid shut. The frame itself keeps running.";
  assert.equal(r.detail, wayOut);
  s.power = battery(80, { remainingMin: 200, sleepDisabled: false });
  r = judgeReady(s, NOW);
  assert.equal(r.verdict, "blocked");
  assert.equal(r.detail, wayOut);
  // Two blockers: the first in check order leads, the other is named after "Also:".
  const t = real();
  t.power = s.power;
  t.chrome.go = null;
  r = judgeReady(t, NOW);
  assert.equal(r.headline, "Do not close the laptop yet: the Looking Glass Go is not connected.");
  assert.match(r.detail, /Also: plug in the power adapter\.$/);
});

test("power unknown with the lid to be shut: reading at first, then a blocker; a later reading on the adapter clears it", () => {
  const s = at(5_000);
  s.power = null;
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "starting");
  assert.equal(r.canCloseLid, false);
  assert.equal(r.headline, "Starting: reading the power state.");
  for (const unknown of [null, { source: "unknown", percent: null, state: null, hasBattery: false, ok: false }]) {
    const t = at(60_000);
    t.power = unknown;
    r = judgeReady(t, NOW);
    assert.equal(r.verdict, "blocked");
    assert.equal(r.canCloseLid, false);
    assert.equal(r.headline, "Do not close the laptop yet: cannot tell whether the Mac is on its power adapter.");
    assert.match(r.detail, /^Could not tell whether the Mac is on its power adapter\./);
    assert.equal(byId(r).power.state, "problem");
    assert.equal(readyExitCode(r), 3);
  }
  const u = at(60_000);
  u.power = { source: "ac", percent: 100, state: "charged", hasBattery: true };
  r = judgeReady(u, NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(r.canCloseLid, true);
  assert.equal(r.headline, "You can close the laptop now.");
});

test("frame ready judges with its own power reading, taken at that moment, in place of the launcher's", () => {
  const s = real(); // the launcher's reading: on the adapter
  const battery = { source: "battery", percent: 64, state: "discharging", hasBattery: true, ok: true };
  let r = judgeReady(withPowerReading(s, battery), NOW);
  assert.equal(r.verdict, "blocked");
  assert.equal(r.headline, "Do not close the laptop yet: plug in the power adapter.");
  assert.equal(s.power.source, "ac", "the status itself is not changed");
  // The reading failed: not known, and the launcher's older "on the adapter" does not count.
  r = judgeReady(withPowerReading(s, null), NOW);
  assert.equal(r.verdict, "blocked");
  assert.equal(r.headline, "Do not close the laptop yet: cannot tell whether the Mac is on its power adapter.");
  // The launcher could not read it; the fresh reading says on the adapter.
  const t = real();
  t.power = null;
  r = judgeReady(withPowerReading(t, { source: "ac", percent: 100, state: "charged", hasBattery: true, ok: true }), NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(r.canCloseLid, true);
  // Stopped, or running but not answering: passed through as it is.
  const stopped = { running: false };
  assert.equal(withPowerReading(stopped, battery), stopped);
  const quiet = { running: true, answering: false, startedAt: NOW - 5_000 };
  assert.equal(withPowerReading(quiet, battery), quiet);
});

test("the Laptop pair with the power state unknown: unchanged, skipped and never a blocker", () => {
  const s = laptop();
  s.power = null;
  const r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(r.canCloseLid, false);
  assert.equal(byId(r).power.state, "skipped");
  assert.equal(byId(r).power.text, "Could not read the power state.");
  assert.match(r.headline, /Keep the laptop lid open/);
});

/** The Aqara pair chosen, and a fresh page that reports the network inputs. */
function aqara() {
  const s = at(60_000);
  s.source = describeSource(sourcePageSettings("aqara"));
  s.heartbeat.receivedAgoMs = 100;
  Object.assign(s.heartbeat.body, { cameraSource: "network", micSource: "network", builtIn: false });
  return s;
}

test("Aqara chosen, but the page uses the laptop's camera, microphone or both: ready without camera, and the headline says so", () => {
  const fine = judgeReady(aqara(), NOW);
  assert.equal(fine.verdict, "ready");
  assert.equal(fine.headline, "You can close the laptop now.");
  const cases = [
    [{ cameraSource: "device" }, ["camera"], "The page is using the laptop's camera, so with the lid shut the cat will not see anyone."],
    [{ micSource: "device" }, ["microphone"], "The page is using the laptop's microphone, so with the lid shut the cat will not hear anyone."],
    [{ cameraSource: "device", micSource: "device" }, ["camera", "microphone"], "The page is using the laptop's camera and microphone, so with the lid shut the cat will not see or hear anyone."],
  ];
  for (const [fields, affected, tail] of cases) {
    const s = aqara();
    Object.assign(s.heartbeat.body, fields);
    const r = judgeReady(s, NOW);
    const name = JSON.stringify(fields);
    assert.equal(r.verdict, "ready_without_camera", name);
    assert.equal(r.headline, `You can close the laptop now. ${tail}`, name);
    for (const id of ["camera", "microphone"]) {
      const c = byId(r)[id];
      if (affected.includes(id)) {
        assert.equal(c.state, "problem", `${name} ${id}`);
        assert.equal(c.text, `The page is using the laptop's ${id}, which stops when the lid shuts. Restart the frame to use the Aqara G100.`);
        assert.ok(r.detail.includes(c.text), `${name}: the detail names it`);
      } else {
        assert.equal(c.state, "ok", `${name} ${id}`);
      }
    }
  }
});

test("a page that does not report its sources, or whose report is stale, is judged as before", () => {
  const s = aqara();
  delete s.heartbeat.body.cameraSource;
  delete s.heartbeat.body.micSource;
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(byId(r).camera.state, "ok");
  assert.equal(byId(r).microphone.state, "ok");
  const t = aqara();
  Object.assign(t.heartbeat.body, { cameraSource: "device", micSource: "device" });
  t.heartbeat.receivedAgoMs = READY_TIMING.heartbeatFreshMs + 1;
  r = judgeReady(t, NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(byId(r).camera.state, "ok");
});

/** Started `ms` ago, with Chrome launched again 29 s after the start. */
function relaunchedAt29s(ms, s) {
  at(ms, s);
  s.chrome.launchedAt = s.startedAt + 29_000;
  return s;
}

test("the camera and microphone wait counts from Chrome's latest launch: relaunched at 29 s, waiting at 48.5 s, a problem at 80 s", () => {
  // The Laptop pair, as on 28 Nov at 09:29: the page is up, with no camera or microphone report yet.
  const lap = laptop();
  Object.assign(lap.heartbeat.body, { camera: "starting", mic: "starting" });
  let r = judgeReady(relaunchedAt29s(48_500, lap), NOW);
  assert.equal(byId(r).hologram.state, "ok");
  assert.equal(byId(r).camera.state, "waiting");
  assert.equal(byId(r).microphone.state, "waiting");
  assert.equal(r.verdict, "starting");
  r = judgeReady(relaunchedAt29s(80_000, lap), NOW);
  assert.equal(byId(r).camera.state, "problem");
  assert.match(byId(r).camera.text, /no fresh report of a working built-in camera/);
  assert.equal(byId(r).microphone.state, "problem");
  assert.equal(r.verdict, "ready_without_camera");

  // The Aqara pair: no pictures yet.
  const aq = aqara();
  aq.camera.state = "waiting for the camera stream";
  Object.assign(aq.heartbeat.body, { camera: "connecting", mic: "connecting" });
  r = judgeReady(relaunchedAt29s(48_500, aq), NOW);
  assert.equal(byId(r).camera.state, "waiting");
  assert.equal(byId(r).microphone.state, "waiting");
  assert.equal(r.verdict, "starting");
  r = judgeReady(relaunchedAt29s(80_000, aq), NOW);
  assert.equal(byId(r).camera.state, "problem");
  assert.equal(byId(r).microphone.state, "problem");
  assert.equal(r.verdict, "ready_without_camera");
});

test("camera not reached after 45 s: ready without camera, with where the local network switch is", () => {
  const s = at(READY_TIMING.cameraGraceMs + 1_000);
  s.camera.state = "camera not reachable yet";
  s.heartbeat.body.camera = "retrying";
  s.heartbeat.body.mic = "retrying";
  const r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready_without_camera");
  assert.equal(r.canCloseLid, true);
  assert.equal(r.headline, "You can close the laptop now. The camera could not be reached, so the cat will not see or hear anyone.");
  assert.equal(
    r.detail,
    "macOS may be blocking the frame from your local network: in System Settings, Privacy & Security, Local Network, Living Frame must be on. Then stop the frame and start it again. Everything else works.",
  );
  assert.equal(byId(r).camera.state, "problem");
  assert.equal(byId(r).microphone.state, "problem");
  assert.equal(readyExitCode(r), 0);
  // The fake camera is on this Mac: no local network advice.
  s.camera.fake = true;
  assert.equal(judgeReady(s, NOW).detail, "Everything else works.");
});

test("camera at the relay but not in the page, and sound missing on its own", () => {
  const s = at(50_000);
  s.heartbeat.body.camera = "error";
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready_without_camera");
  assert.equal(r.headline, "You can close the laptop now. The camera's pictures are not reaching the cat, so it will not see or hear anyone.");
  const t = at(50_000);
  t.heartbeat.body.mic = "error";
  r = judgeReady(t, NOW);
  assert.equal(r.verdict, "ready_without_camera");
  assert.equal(r.headline, "You can close the laptop now. The camera's sound is not arriving, so the cat will not hear anyone.");
  assert.equal(byId(r).camera.state, "ok");
});

test("camera switched off or not set up: skipped, so plain ready; a settings problem is ready without camera", () => {
  const s = real();
  s.camera = { enabled: false, fake: false, switchedOff: "--no-camera", fileExists: true, configured: false, problems: [], state: "switched off for this run" };
  s.heartbeat.body.camera = "off";
  s.heartbeat.body.mic = "off";
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(byId(r).camera.state, "skipped");
  assert.equal(byId(r).microphone.state, "skipped");
  assert.equal(r.detail, "The camera is switched off for this run (--no-camera), so the cat will not see or hear anyone.");
  s.camera = { enabled: false, fake: false, switchedOff: null, fileExists: false, configured: false, problems: [], state: "no camera set up" };
  r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready");
  assert.match(r.detail, /^No camera in this run/);
  assert.doesNotMatch(JSON.stringify(r), /does not exist/);
  s.camera = { enabled: false, fake: false, switchedOff: null, fileExists: true, configured: false, problems: ["CAMERA_RTSP_URL is empty"], state: "camera settings have a problem" };
  r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready_without_camera");
  assert.equal(r.headline, "You can close the laptop now. The camera settings have a problem, so the cat will not see or hear anyone.");
});

test("Apple Home is for information only: never changes the verdict", () => {
  const s = real();
  s.services.find((c) => c.name === "homekit").state = "failed";
  let r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(byId(r).home.state, "problem");
  assert.match(byId(r).home.text, /stopped after a failure/);
  s.options.homekit = "off";
  s.homekit = null;
  r = judgeReady(s, NOW);
  assert.equal(r.verdict, "ready");
  assert.equal(byId(r).home.state, "skipped");
  const t = at(2_000);
  t.services.find((c) => c.name === "homekit").state = "starting";
  t.homekit.directorLink = false;
  assert.equal(byId(judgeReady(t, NOW)).home.state, "waiting");
});

test("missing or odd fields are 'not known yet', never a crash", () => {
  const odd = [
    [{ running: true }, "starting"],
    // Up 10 minutes with no power reading: past the wait, so not knowing the power keeps the lid open.
    [{ running: true, uptimeMs: 600_000 }, "blocked"],
    [{ running: true, uptimeMs: 5_000, chrome: "x", heartbeat: 5, services: {}, camera: [], power: "ac", homekit: 1 }, "starting"],
    [{ running: true, uptimeMs: 5_000, chrome: { mode: "window", go: { name: 7 }, heartbeat: null, front: "y" } }, "starting"],
  ];
  for (const [s, verdict] of odd) {
    const r = judgeReady(s, NOW);
    assert.equal(r.running, true);
    assert.equal(r.verdict, verdict, JSON.stringify(s));
    assert.equal(r.canCloseLid, false);
    assert.equal(r.checks.length, 6);
  }
  assert.equal(judgeReady(odd[1][0], NOW).headline, "Do not close the laptop yet: cannot tell whether the Mac is on its power adapter.");
  // No reading of the window list yet (front is null right after a launch): not known, so waiting.
  const s = real();
  delete s.chrome.front;
  assert.equal(byId(judgeReady(at(10_000, s), NOW)).hologram.text, "Waiting for the window to fill the Go exactly.");
  s.chrome.front = { fullScreen: true, showingOnGo: null, inFront: null };
  assert.equal(byId(judgeReady(at(10_000, s), NOW)).hologram.text, "Checking that the cat is the window showing on the Go.");
});

test("a launcher that runs but does not answer: starting at first, then blocked", () => {
  let r = judgeReady({ running: true, answering: false, startedAt: NOW - 5_000 }, NOW);
  assert.equal(r.verdict, "starting");
  assert.equal(r.headline, "Starting: waiting for the frame to answer.");
  r = judgeReady({ running: true, answering: false, startedAt: NOW - 120_000 }, NOW);
  assert.equal(r.verdict, "blocked");
  assert.equal(r.headline, "Do not close the laptop yet: the frame is not answering.");
  assert.equal(judgeReady({ running: true, answering: false, startedAt: null }, NOW).verdict, "starting");
});

test("plain lines for the terminal, and the exit codes", () => {
  const lines = readyLines(judgeReady(real(), NOW));
  assert.equal(lines[0], "You can close the laptop now.");
  assert.equal(lines[1], "  ok       Looking Glass Go: LKG-E00000 is connected.");
  assert.equal(lines.length, 7);
  const s = at(50_000);
  s.camera.state = "camera not reachable yet";
  s.heartbeat.body.camera = "retrying";
  const l2 = readyLines(judgeReady(s, NOW));
  assert.match(l2[1], /^macOS may be blocking the frame from your local network/);
  assert.ok(l2.includes("  PROBLEM  Camera: The camera could not be reached, so the cat will not see or hear anyone."));
  assert.deepEqual(EXIT_CODES, { ready: 0, ready_without_camera: 0, starting: 2, blocked: 3, stopped: 4 });
  assert.equal(readyExitCode({ verdict: "something else" }), 1);
});
