import assert from "node:assert/strict";
import { test } from "node:test";
import { cameraReadingLine, duration, pageSettingsLine, statusLines } from "../lib/status.mjs";

const base = () => ({
  running: true,
  pid: 4242,
  startedAt: new Date(2026, 10, 27, 16, 40).getTime(),
  uptimeMs: 12 * 60_000,
  options: { live: false },
  web: { url: "http://localhost:5180/", siteShown: "living-frame/dist", siteOk: true },
  services: [
    { name: "keep-awake", state: "running", pid: 10, uptimeMs: 1000 },
    { name: "director", state: "skipped", note: "already running on port 8787, not started by me" },
  ],
  camera: { fileExists: false, fake: false, enabled: false, problems: [] },
  chrome: {
    enabled: true,
    mode: "window",
    pid: 77,
    go: { name: "LKG-E00000", width: 1440, height: 2560, left: -1440, top: 0 },
    locked: false,
    heartbeat: { lastAgoMs: 3000, pixelExact: true },
    relaunches: 0,
  },
  heartbeat: {
    receivedAgoMs: 3000,
    body: { hologram: "active", fps: 59, window: { innerWidth: 1440, innerHeight: 2560, devicePixelRatio: 1 }, camera: "running", mic: "running", director: "connected", cat: { entry: "ember", action: "idle", drawn: true }, visible: true },
  },
  power: { source: "ac", percent: 100 },
  problems: [],
});

test("durations in plain words", () => {
  assert.equal(duration(4000), "4 s");
  assert.equal(duration(12 * 60_000), "12 min");
  assert.equal(duration(3 * 3600_000 + 5 * 60_000), "3 h 5 min");
  assert.equal(duration(null), "unknown");
});

test("not running", () => {
  const lines = statusLines({ running: false });
  assert.equal(lines[0], "The frame is not running.");
  assert.match(lines.at(-1), /\.\/frame start --detach/);
});

test("a healthy frame in plain words", () => {
  const t = statusLines(base()).join("\n");
  assert.match(t, /^The frame is running \(pid 4242, started 16:40, up 12 min\)\./);
  assert.match(t, /Director: already running on port 8787, not started by me \(the frame leaves it alone and does not know its mode\)\./);
  assert.match(t, /Camera: no camera set up/);
  assert.match(t, /Keep awake: on/);
  assert.match(t, /Looking Glass Go: LKG-E00000, 1440 x 2560 at -1440, 0\./);
  assert.match(t, /Chrome on the Go: running \(pid 77\), last heartbeat 3 s ago, full screen, pixel exact\./);
  assert.match(t, /Page: hologram active, 59 fps, 1440 x 2560 at 1x, camera running, microphone running, director connected, cat ember doing idle/);
  assert.match(t, /Power: on the power adapter \(100 %\)\./);
  assert.ok(!t.includes("Things to look at"));
});

test("director started by the frame: mock is free, live says it spends money; off says so", () => {
  const s = base();
  s.services[1] = { name: "director", state: "running", pid: 99, uptimeMs: 5000 };
  assert.match(statusLines(s).join("\n"), /Director: mock mode \(free\); running \(pid 99, up 5 s\)\./);
  s.options.live = true;
  assert.match(statusLines(s).join("\n"), /Director: LIVE mode, spends money on Cerebras calls; running/);
  s.options.director = "off";
  s.services.splice(1, 1);
  assert.match(statusLines(s).join("\n"), /Director: not started by the frame in this run/);
});

test("no Go, locked screen, battery and problems are spelled out", () => {
  const s = base();
  s.chrome.go = null;
  s.chrome.pid = null;
  s.chrome.note = "waiting for the Looking Glass Go";
  s.chrome.locked = true;
  s.power = { source: "battery", percent: 80 };
  s.problems = ["The Looking Glass Go is not connected (no screen named LKG)."];
  const t = statusLines(s).join("\n");
  assert.match(t, /Looking Glass Go: NOT FOUND/);
  assert.match(t, /Screen: LOCKED/);
  assert.match(t, /Chrome on the Go: waiting for the Looking Glass Go\./);
  assert.match(t, /ON BATTERY/);
  assert.match(t, /Things to look at:\n {2}- The Looking Glass Go is not connected/);
});

test("power on battery: a calm line with the time left when the Mac is set to stay awake shut, the capitals when not", () => {
  const s = base();
  const powerLine = () => statusLines(s).find((l) => l.startsWith("  Power:"));
  s.power = { source: "battery", percent: 87, remainingMin: 140, settings: { sleepDisabled: true } };
  assert.equal(powerLine(), "  Power: on battery (87 %), about 2 h 20 min left; the Mac is set to stay awake with the lid shut.");
  s.power = { source: "battery", percent: 87, remainingMin: null, settings: { sleepDisabled: true } };
  assert.equal(powerLine(), "  Power: on battery (87 %); the Mac is set to stay awake with the lid shut.");
  // A launcher started before the time left was read has no remainingMin: the same line without it.
  s.power = { source: "battery", percent: 87, settings: { sleepDisabled: true } };
  assert.equal(powerLine(), "  Power: on battery (87 %); the Mac is set to stay awake with the lid shut.");
  s.power = { source: "battery", percent: 80, remainingMin: 200, settings: { sleepDisabled: false } };
  assert.equal(powerLine(), "  Power: ON BATTERY (connect the power adapter; with the lid shut the Mac needs it) (80 %).");
  s.power = { source: "ac", percent: 100, settings: { sleepDisabled: true } };
  assert.equal(powerLine(), "  Power: on the power adapter (100 %).");
});

test("camera arriving, with conversion, and another page's heartbeats noted", () => {
  const s = base();
  s.camera = {
    fileExists: true,
    enabled: true,
    state: "pictures arriving",
    address: "rtsp://***@192.168.1.50:8554/ch2",
    source: "main",
    fps: 15,
    stream: { mode: "convert", videoAction: "copy", audioAction: "opus", cameraVideo: "h264 (Main) 1280x720", cameraAudio: "aac 16000 Hz 1 ch" },
    probe: { state: "ok", error: null },
    watchdogRestarts: 0,
  };
  s.chrome.otherPage = { agoMs: 2000, window: { innerWidth: 745, innerHeight: 930, devicePixelRatio: 2 } };
  const t = statusLines(s).join("\n");
  assert.match(t, /Camera: pictures arriving from rtsp:\/\/\*\*\*@192\.168\.1\.50:8554\/ch2 \(camera sends h264 \(Main\) 1280x720 with sound aac 16000 Hz 1 ch; picture copied, sound converted to Opus\) 15 fps\./);
  assert.match(t, /another page, 745 x 930 at 2x, also sends heartbeats/);
});

test("camera settings problem", () => {
  const s = base();
  s.camera = { fileExists: true, enabled: false, problems: ["CAMERA_RTSP_URL is empty or missing"] };
  assert.match(statusLines(s).join("\n"), /Camera: the camera settings have a problem: CAMERA_RTSP_URL is empty or missing\./);
});

test("lid shut: the Chrome line says whether the pointer is hidden; lid open it says nothing about it", () => {
  const line = (front) => {
    const s = base();
    s.chrome.front = front;
    return statusLines(s).find((l) => l.includes("Chrome on the Go"));
  };
  const shut = { inFront: true, showingOnGo: true, onlyScreen: true };
  assert.match(line({ ...shut, pointerHidden: true }), /pixel exact, in front, pointer hidden\.$/);
  assert.match(line({ ...shut, pointerHidden: false }), /in front, POINTER SHOWING\.$/);
  assert.match(line({ ...shut, pointerHidden: null }), /in front, pointer state unknown\.$/);
  assert.doesNotMatch(line({ ...shut, onlyScreen: false, pointerHidden: false }), /pointer/i, "lid open: the pointer is the owner's");
  assert.doesNotMatch(line({ ...shut }), /pointer/i, "a launcher from before this change reports nothing");
  assert.doesNotMatch(line(null), /pointer/i);
});

test("--no-camera: the camera was switched off for this run, not 'does not exist'", () => {
  const s = base();
  s.camera = { switchedOff: "--no-camera", fileExists: true, fake: false, enabled: false, problems: [], state: "switched off for this run" };
  const t = statusLines(s).join("\n");
  assert.match(t, /Camera: switched off for this run \(--no-camera\)\./);
  assert.doesNotMatch(t, /does not exist/);
  s.camera.switchedOff = "a test instance never starts the camera relay";
  assert.match(statusLines(s).join("\n"), /Camera: switched off for this run \(a test instance never starts the camera relay\)\./);
});

test("camera file there now but not when the frame started: says so, never 'does not exist'", () => {
  const s = base(); // the launcher reports fileExists: false
  const now = (here) => statusLines(s, here).find((l) => l.startsWith("  Camera: "));
  assert.equal(now({ cameraFileExistsNow: true }), "  Camera: not used in this run (kiosk/camera.local.env is there now, but the frame did not use it when it started; restart the frame to use the camera).");
  assert.match(now({ cameraFileExistsNow: false }), /no camera set up \(kiosk\/camera\.local\.env does not exist/);
  assert.match(now(undefined), /no camera set up/, "without the hint the launcher's word is used");
  // A launcher that says why the camera is off is believed, whatever the file.
  s.camera = { switchedOff: "--no-camera", fileExists: false, fake: false, enabled: false, problems: [] };
  assert.equal(now({ cameraFileExistsNow: true }), "  Camera: switched off for this run (--no-camera).");
  assert.equal(now({ cameraFileExistsNow: false }), "  Camera: switched off for this run (--no-camera).");
});

// Added 2026-11-27 (PLAN-framerate step 1): what reading the camera costs, and the page settings.
const reading = () => ({
  people: 1,
  sourceFps: 19.9,
  inferenceMsPerSecond: 540,
  deferredRuns: 12,
  delegate: "GPU",
  tasks: {
    pose: { status: "ready", targetHz: 12, rateHz: 11.8, avgMs: 31.2, maxMs: 44 },
    gestures: { status: "ready", targetHz: 6, rateHz: 6, avgMs: 28, maxMs: 30 },
    faces: { status: "idle", targetHz: 5, rateHz: 0, avgMs: 0, maxMs: 0 },
  },
});

test("camera reading: one plain line after the Page line, from the heartbeat's senses and frame", () => {
  const s = base();
  s.heartbeat.body.senses = reading();
  s.heartbeat.body.frame = { avgMs: 50, p95Ms: 62, worstMs: 81 };
  const lines = statusLines(s);
  const i = lines.findIndex((l) => l.startsWith("  Page: "));
  assert.equal(
    lines[i + 1],
    "  Camera reading: 1 person, 20 camera frames a second; pose 12/s at 31 ms, gestures 6/s at 28 ms, faces idle (GPU); 540 ms of every second. Frames: 50 ms usual, 1 in 20 at 62 ms or more, slowest 81 ms.",
  );
});

test("camera reading: models off, on the CPU, nobody in view, small times with a decimal", () => {
  const r = reading();
  r.people = 0;
  r.delegate = "CPU";
  r.inferenceMsPerSecond = 61.4;
  r.tasks.pose = { status: "ready", targetHz: 6, rateHz: 6, avgMs: 9.46, maxMs: 12 };
  r.tasks.gestures = { status: "off", targetHz: 6, rateHz: 0, avgMs: 0, maxMs: 0 };
  r.tasks.faces = { status: "loading", targetHz: 3, rateHz: 0, avgMs: 0, maxMs: 0 };
  assert.equal(
    cameraReadingLine({ senses: r, frame: { avgMs: 16.7, p95Ms: 17.2, worstMs: 33.4 } }),
    "Camera reading: nobody in view, 20 camera frames a second; pose 6/s at 9.5 ms, gestures off, faces loading (CPU); 61 ms of every second. Frames: 16.7 ms usual, 1 in 20 at 17.2 ms or more, slowest 33 ms.",
  );
  // A model that is ready but has not run in the last second shows its rate only.
  r.tasks.pose.rateHz = 0;
  assert.match(cameraReadingLine({ senses: r }), /; pose 0\/s, gestures off/);
});

test("camera reading: the page not reading the camera (null) says so, with the frame times", () => {
  assert.equal(cameraReadingLine({ senses: null, frame: { avgMs: 16.7, p95Ms: 17, worstMs: 20 } }), "Camera reading: none (the page is not reading the camera). Frames: 16.7 ms usual, 1 in 20 at 17 ms or more, slowest 20 ms.");
  assert.equal(cameraReadingLine({ senses: null, frame: null }), "Camera reading: none (the page is not reading the camera).");
});

test("an old heartbeat (no senses, no frame) and an old launcher (no page) still render, with no new lines", () => {
  const t = statusLines(base()).join("\n");
  assert.match(t, /Page: hologram active, 59 fps/);
  assert.doesNotMatch(t, /Camera reading/);
  assert.doesNotMatch(t, /Page settings/);
  assert.equal(cameraReadingLine(undefined), null);
  assert.equal(cameraReadingLine({ hologram: "active" }), null);
  // Odd values from a page do not break the line.
  assert.equal(cameraReadingLine({ senses: { tasks: "x" }, frame: "y" }), "Camera reading: no numbers yet.");
});

test("page settings: shown with where each came from; none says so", () => {
  const s = base();
  s.page = { path: "/?kiosk=1", settings: [] };
  assert.ok(statusLines(s).includes("  Page settings: none (the page uses its own defaults)."));
  s.page = {
    path: "/?kiosk=1&poseHz=3&senseDelegate=cpu&faceHz=0",
    settings: [
      { name: "poseHz", value: "3", from: "--page" },
      { name: "senseDelegate", value: "cpu", from: "frame.config.json" },
      { name: "faceHz", value: "0", from: "--page" },
    ],
  };
  assert.equal(pageSettingsLine(s.page), "Page settings: senseDelegate=cpu from frame.config.json; poseHz=3, faceHz=0 from --page.");
  assert.ok(statusLines(s).includes("  Page settings: senseDelegate=cpu from frame.config.json; poseHz=3, faceHz=0 from --page."));
  assert.equal(pageSettingsLine(undefined), null);
});
