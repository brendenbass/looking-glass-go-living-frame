// Services list, power readings and log files.
import assert from "node:assert/strict";
import fs from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import { lineSplitter, RotatingLog } from "../lib/log.mjs";
import { batteryMark, parseBatt, parseSettings, timeLeft } from "../lib/power.mjs";
import { makeRedactor } from "../lib/redact.mjs";
import { directorSpec, keepAwakeSpec, parseExtraServices } from "../lib/services.mjs";
import { compactFrame, compactSenses, summarizeHeartbeat } from "../lib/launcher.mjs";

// Changed 2026-11-27 (HomeKit plan, step 3): the director is started the frame way (AI-ready,
// AI mode off) instead of mock, and there is no live start any more.
test("director: started the frame way (AI-ready, AI mode off); no live start", () => {
  const d = directorSpec();
  assert.deepEqual(d.args, ["run", "start:frame"]);
  assert.match(d.description, /AI mode off/);
  assert.ok(!d.args.includes("start:live"));
  const asked = directorSpec({ live: true });
  assert.deepEqual(asked.args, ["run", "start:frame"]);
});

test("director: left alone when its port already answers", async () => {
  const srv = net.createServer();
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const port = srv.address().port;
  try {
    const spec = directorSpec({ port });
    const pre = await spec.precheck();
    assert.equal(pre.skip, true);
    assert.equal(pre.note, `already running on port ${port}, not started by me`);
    assert.deepEqual(spec.env, { DIRECTOR_PORT: String(port) });
  } finally {
    srv.close();
  }
  const pre2 = await directorSpec({ port }).precheck();
  assert.equal(pre2.skip, false);
});

test("keep-awake holds display and idle sleep and ends with the launcher", () => {
  const s = keepAwakeSpec(1234);
  assert.equal(s.command, "/usr/bin/caffeinate");
  assert.deepEqual(s.args, ["-d", "-i", "-u", "-w", "1234"]);
});

test("extra services from frame.config.json: valid ones kept, invalid ones explained", () => {
  const { specs, problems } = parseExtraServices(
    {
      services: [
        // "homekit" is a built-in service since 2026-11-27, so the example helper here is "bridge".
        { name: "bridge", description: "a bridge", command: "npm", args: ["run", "start"], cwd: "bridge", env: { A: "1" }, health: { type: "tcp", port: 51826 } },
        { name: "director", command: "x" },
        { name: "Bad Name", command: "x" },
        { name: "nocmd" },
        { name: "badhealth", command: "x", health: { type: "http", url: "http://evil.example/" } },
        { name: "bridge", command: "x" },
        { name: "off", command: "/bin/sleep", args: ["100"], enabled: false, restart: { policy: "on-failure", backoffMs: [500] } },
      ],
    },
    { projectRoot: "/p" },
  );
  assert.deepEqual(specs.map((s) => s.name), ["bridge", "off"]);
  assert.equal(specs[0].cwd, "/p/bridge");
  assert.match(specs[0].command, /npm$/);
  assert.deepEqual(specs[0].health, { type: "tcp", port: 51826 });
  assert.equal(specs[1].enabled, false);
  assert.equal(specs[1].restart.policy, "on-failure");
  assert.equal(problems.length, 5);
  assert.ok(problems.some((p) => p.includes("already uses")));
  assert.deepEqual(parseExtraServices({ nope: 1 }).problems, ['frame.config.json should hold { "services": [ ... ] }']);
});

test("the example extra-services file is valid", () => {
  const json = JSON.parse(fs.readFileSync(new URL("../frame.config.example.json", import.meta.url), "utf8"));
  const { specs, problems } = parseExtraServices(json);
  assert.deepEqual(problems, []);
  assert.equal(specs.length, 1);
});

test("pmset readings", () => {
  const b = parseBatt("Now drawing from 'AC Power'\n -InternalBattery-0 (id=23330915)\t100%; charged; 0:00 remaining present: true");
  assert.deepEqual(b, { source: "ac", percent: 100, state: "charged", hasBattery: true, remainingMin: null });
  assert.equal(parseBatt("Now drawing from 'Battery Power'\n -InternalBattery-0 (id=1)\t57%; discharging; 3:10 remaining").source, "battery");
  const s = parseSettings(" SleepDisabled\t\t1\n sleep                0 (sleep prevented by Amphetamine)\n displaysleep         10\n");
  assert.deepEqual(s, { displaysleep: 10, sleep: 0, sleepDisabled: true });
});

test("pmset: macOS's own estimate of the time left, only on battery", () => {
  // pmset -g batt's lines on this Mac's battery (id as read here on 28 Nov), charging and on battery.
  const id = " -InternalBattery-0 (id=23330915)\t";
  const charging = parseBatt(`Now drawing from 'AC Power'\n${id}87%; charging; 0:42 remaining present: true\n`);
  assert.deepEqual(charging, { source: "ac", percent: 87, state: "charging", hasBattery: true, remainingMin: null }, "on the adapter the time is until full");
  const discharging = parseBatt(`Now drawing from 'Battery Power'\n${id}87%; discharging; 2:20 remaining present: true\n`);
  assert.deepEqual(discharging, { source: "battery", percent: 87, state: "discharging", hasBattery: true, remainingMin: 140 });
  const noEstimate = parseBatt(`Now drawing from 'Battery Power'\n${id}87%; discharging; (no estimate) present: true\n`);
  assert.deepEqual(noEstimate, { source: "battery", percent: 87, state: "discharging", hasBattery: true, remainingMin: null });
  assert.equal(timeLeft(140), "2 h 20 min");
  assert.equal(timeLeft(180), "3 h");
  assert.equal(timeLeft(25), "25 min");
  assert.equal(timeLeft(0), "less than a minute");
  assert.equal(timeLeft(null), null);
  // The levels the launcher logs once each while on battery.
  assert.deepEqual([21, 20, 15, 10, 8, 5, 2, null].map(batteryMark), [null, 20, 20, 10, 10, 5, 5, null]);
});

test("logs rotate at the size limit, keep 3 old files, and never hold a secret", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-log-"));
  try {
    const file = path.join(dir, "x.log");
    const log = new RotatingLog(file, { maxBytes: 300, keep: 3, redact: makeRedactor(["hunter22"]) });
    for (let i = 0; i < 40; i++) log.write(`line ${i} rtsp://bob:hunter22@cam:554/ch2 and hunter22`);
    const files = fs.readdirSync(dir).sort();
    assert.deepEqual(files, ["x.log", "x.log.1", "x.log.2", "x.log.3"]);
    for (const f of files) {
      const t = fs.readFileSync(path.join(dir, f), "utf8");
      assert.ok(!t.includes("hunter22"), f);
      assert.ok(fs.statSync(path.join(dir, f)).size <= 400);
    }
    assert.match(fs.readFileSync(file, "utf8"), /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d\.\d{3}[+-]\d{4} line \d+ rtsp:\/\/\*\*\*@cam:554\/ch2 and \*\*\*$/m);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test("line splitter handles split chunks and CR/LF", () => {
  const got = [];
  const s = lineSplitter((l) => got.push(l));
  s.push(Buffer.from("ab"));
  s.push(Buffer.from("c\r\nde"));
  s.push(Buffer.from("f\rg\n\n"));
  s.push(Buffer.from("tail"));
  s.flush();
  assert.deepEqual(got, ["abc", "def", "g", "tail"]);
});

test("huge heartbeats are cut down to the known fields", () => {
  const small = { v: 1, hologram: "active" };
  assert.equal(summarizeHeartbeat(small), small);
  const big = { v: 1, hologram: "active", window: { innerWidth: 1 }, junk: "x".repeat(20_000) };
  const s = summarizeHeartbeat(big);
  assert.equal(s.truncated, true);
  assert.equal(s.junk, undefined);
  assert.equal(s.hologram, "active");
});

// Added 2026-11-27 (PLAN-framerate step 1).
test("heartbeats keep senses and frame; a cut-down heartbeat keeps them in their known shape only", () => {
  const senses = {
    people: 1,
    sourceFps: 19.9,
    inferenceMsPerSecond: 540,
    deferredRuns: 12,
    delegate: "GPU",
    tasks: { pose: { status: "ready", targetHz: 12, rateHz: 11.8, avgMs: 31.2, maxMs: 44 }, faces: { status: "idle", targetHz: 5, rateHz: 0, avgMs: 0, maxMs: 0 } },
  };
  const frame = { avgMs: 50, p95Ms: 62, worstMs: 81 };
  const small = { v: 1, hologram: "active", senses, frame };
  assert.deepEqual(summarizeHeartbeat(small), small);
  const big = { v: 1, hologram: "active", senses: { ...senses, extra: "x".repeat(20_000), delegate: "TPU", tasks: { ...senses.tasks, junk: { status: "x" } } }, frame: { ...frame, note: "y" } };
  const s = summarizeHeartbeat(big);
  assert.equal(s.truncated, true);
  assert.deepEqual(s.senses, { ...senses, delegate: "" });
  assert.deepEqual(s.frame, frame);
  assert.equal(compactSenses(null), null);
  assert.equal(compactSenses(undefined), undefined);
  assert.equal(compactFrame(null), null);
  assert.equal(compactFrame("x"), undefined);
  // An old page's big heartbeat has neither.
  const old = summarizeHeartbeat({ v: 1, junk: "x".repeat(20_000) });
  assert.equal(old.senses, undefined);
  assert.equal(old.frame, undefined);
});

test("frame.config.json with only page settings is not a services problem", () => {
  assert.deepEqual(parseExtraServices({ page: { poseHz: 6 } }), { specs: [], problems: [] });
  assert.equal(parseExtraServices({ page: { poseHz: 6 }, services: "x" }).problems.length, 1);
});
