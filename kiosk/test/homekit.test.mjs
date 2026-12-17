// The launcher's HomeKit parts: the supervised service, `./frame homekit`, the AI mode line in
// `./frame status`, and the separate test instance.
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import net from "node:net";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { aiModeLine, forgetPairingsNow, homekitInfo, homekitLines, readDirectorStatus, readSetupCode, requestReset } from "../lib/homekit.mjs";
import { checkStartOptions } from "../lib/launcher.mjs";
import { BUILTIN_NAMES, directorSpec, homekitSpec, parseExtraServices } from "../lib/services.mjs";
import { homekitLine, statusLines } from "../lib/status.mjs";

const KIOSK = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
let tmp;
before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "frame-hk-"));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const MADE_UP_CODE = "493-71-205";
const MADE_UP_ID = "1A:2B:3C:4D:5E:6F";

function pairingFolder(name, { paired = 0, identity = true } = {}) {
  const dir = path.join(tmp, name);
  fs.mkdirSync(path.join(dir, "hap"), { recursive: true });
  if (identity) fs.writeFileSync(path.join(dir, "identity.json"), JSON.stringify({ v: 1, accessoryId: MADE_UP_ID, setupCode: MADE_UP_CODE, serial: "LF-1", createdAt: "x" }));
  const clients = {};
  for (let i = 0; i < paired; i++) clients[`client-${i}`] = "ab";
  if (identity) fs.writeFileSync(path.join(dir, "hap", "AccessoryInfo.1A2B3C4D5E6F.json"), JSON.stringify({ pincode: MADE_UP_CODE, pairedClients: clients }));
  return dir;
}

test("homekit is a built-in service: an extra service may not take its name", () => {
  assert.ok(BUILTIN_NAMES.has("homekit"));
  const { specs, problems } = parseExtraServices({ services: [{ name: "homekit", command: "x" }] });
  assert.equal(specs.length, 0);
  assert.match(problems[0], /already uses/);
});

test("the HomeKit service spec: started with node, the launcher's own ports, restarted always", () => {
  const s = homekitSpec({ directorPort: 8797, webPort: 5190, hapPort: 51836, persistDir: "/scratch/hk", name: "Living Frame Test" });
  assert.equal(s.name, "homekit");
  assert.equal(s.command, process.execPath);
  assert.ok(s.args[0].endsWith(path.join("homekit", "src", "main.ts")));
  assert.ok(path.isAbsolute(s.args[0]));
  assert.deepEqual(s.env, { HOMEKIT_DIRECTOR_PORT: "8797", HOMEKIT_LAUNCHER_PORT: "5190", HOMEKIT_PORT: "51836", HOMEKIT_PERSIST_DIR: "/scratch/hk", HOMEKIT_NAME: "Living Frame Test" });
  assert.deepEqual(s.health, { type: "tcp", port: 51836 });
  assert.equal(s.restart.policy, "always");
  const d = homekitSpec();
  assert.deepEqual(d.env, { HOMEKIT_DIRECTOR_PORT: "8787", HOMEKIT_LAUNCHER_PORT: "5180", HOMEKIT_PORT: "51826" });
});

test("the HomeKit service is skipped with a plain note while homekit/node_modules is missing", async () => {
  const empty = path.join(tmp, "no-modules");
  fs.mkdirSync(empty, { recursive: true });
  const pre = await homekitSpec({ dir: empty, hapPort: 51899 }).precheck();
  assert.equal(pre.skip, true);
  assert.match(pre.note, /homekit\/node_modules is missing/);
  const installed = path.join(tmp, "with-modules");
  fs.mkdirSync(path.join(installed, "node_modules", "hap-nodejs"), { recursive: true });
  fs.writeFileSync(path.join(installed, "node_modules", "hap-nodejs", "package.json"), "{}");
  const srv = net.createServer();
  await new Promise((r) => srv.listen(0, "127.0.0.1", r));
  const busy = srv.address().port;
  try {
    const p2 = await homekitSpec({ dir: installed, hapPort: busy }).precheck();
    assert.equal(p2.skip, true);
    assert.match(p2.note, /already used by another program/);
  } finally {
    srv.close();
  }
  assert.equal((await homekitSpec({ dir: installed, hapPort: busy }).precheck()).skip, false);
});

test("the director spec passes a scratch settings file and data folder only when given", () => {
  assert.deepEqual(directorSpec().args, ["run", "start:frame"]);
  assert.deepEqual(directorSpec({ envFile: "/s/env" }).args, ["run", "start:frame", "--", "--env-file", "/s/env"]);
  assert.deepEqual(directorSpec({ envFile: "/s/env", dataDir: "/s/data" }).args, ["run", "start:frame", "--", "--env-file", "/s/env", "--data-dir", "/s/data"]);
  assert.deepEqual(directorSpec({ dataDir: "/s/data" }).args, ["run", "start:frame"]);
});

test("test-instance options are checked", () => {
  const env = path.join(tmp, "scratch.env");
  fs.writeFileSync(env, "CEREBRAS_API_KEY=made-up\n");
  assert.equal(checkStartOptions({}), null);
  assert.equal(checkStartOptions({ directorPort: 8797, homekitPort: 51836, directorEnvFile: env, directorDataDir: path.join(tmp, "d"), homekitName: "Living Frame Test" }), null);
  assert.match(checkStartOptions({ directorPort: 80 }), /--director-port/);
  assert.match(checkStartOptions({ directorDataDir: "/x" }), /needs --director-env-file/);
  assert.match(checkStartOptions({ directorEnvFile: path.join(tmp, "missing.env") }), /does not exist/);
  assert.match(checkStartOptions({ homekitName: "<x>" }), /--homekit-name/);
});

test("FRAME_INSTANCE_DIR moves the run folder, logs, Chrome profile and extra services out of kiosk/; unset, nothing moves", () => {
  const inst = path.join(tmp, "instance");
  const script = `import("${path.join(KIOSK, "lib", "config.mjs")}").then((m) => console.log(JSON.stringify({ i: m.INSTANCE_DIR, p: m.PATHS, h: m.HOMEKIT_DEFAULTS })))`;
  const withEnv = JSON.parse(execFileSync(process.execPath, ["-e", script], { env: { ...process.env, FRAME_INSTANCE_DIR: inst }, encoding: "utf8" }));
  assert.equal(withEnv.i, inst);
  assert.equal(withEnv.p.run, path.join(inst, "run"));
  assert.equal(withEnv.p.pidFile, path.join(inst, "run", "frame.pid"));
  assert.equal(withEnv.p.stateFile, path.join(inst, "run", "state.json"));
  assert.equal(withEnv.p.logs, path.join(inst, "logs"));
  assert.equal(withEnv.p.chromeProfile, path.join(inst, "chrome-profile"));
  assert.equal(withEnv.p.extraServices, path.join(inst, "frame.config.json"));
  // A test instance never uses the real HomeKit pairing folder, name or port by default.
  assert.deepEqual(withEnv.h, { dir: path.join(inst, "homekit"), name: "Living Frame Test", port: 51836 });
  const env = { ...process.env };
  delete env.FRAME_INSTANCE_DIR;
  const normal = JSON.parse(execFileSync(process.execPath, ["-e", script], { env, encoding: "utf8" }));
  assert.equal(normal.i, null);
  assert.equal(normal.p.run, path.join(KIOSK, ".run"));
  assert.equal(normal.p.logs, path.join(KIOSK, "logs"));
  assert.equal(normal.p.chromeProfile, path.join(KIOSK, ".chrome-profile"));
  assert.deepEqual(normal.h, { dir: path.join(path.dirname(KIOSK), "homekit", ".persist"), name: "Living Frame", port: 51826 });
});

test("./frame homekit: not paired shows the steps and the code; paired never shows the code", () => {
  const fresh = pairingFolder("fresh");
  const info = homekitInfo(fresh);
  assert.equal(info.hasIdentity, true);
  assert.equal(info.paired, 0);
  assert.equal(readSetupCode(fresh), MADE_UP_CODE);
  const text = homekitLines({ info, name: "Living Frame", port: 51826, running: true, code: readSetupCode(fresh) }).join("\n");
  assert.match(text, /Paired: not yet/);
  assert.match(text, /More options/);
  assert.match(text, /Add Anyway/);
  assert.ok(text.includes(MADE_UP_CODE));

  const paired = pairingFolder("paired", { paired: 1 });
  const pinfo = homekitInfo(paired);
  assert.equal(pinfo.paired, 1);
  const ptext = homekitLines({ info: pinfo, name: "Living Frame", port: 51826, running: true, code: null }).join("\n");
  assert.match(ptext, /Paired: yes \(1 Home app\)/);
  assert.ok(!ptext.includes(MADE_UP_CODE));
  assert.match(ptext, /\.\/frame homekit reset/);

  const none = homekitInfo(path.join(tmp, "nothing-yet"));
  assert.equal(none.hasIdentity, false);
  assert.match(homekitLines({ info: none, name: "Living Frame", port: 51826, running: false, code: null }).join("\n"), /made the first time the service starts/);
});

test("./frame homekit reset: forgets now when stopped, or leaves a marker for the running service", () => {
  const a = pairingFolder("reset-now", { paired: 1 });
  forgetPairingsNow(a);
  assert.equal(fs.existsSync(path.join(a, "identity.json")), false);
  assert.equal(fs.existsSync(path.join(a, "hap")), false);
  const b = pairingFolder("reset-later", { paired: 1 });
  requestReset(b);
  assert.equal(homekitInfo(b).resetPending, true);
  assert.equal(fs.statSync(path.join(b, "reset-requested")).mode & 0o777, 0o600);
});

test("the AI mode line says on, off, available or not, and spells out money", () => {
  const base = { mode: "mock", modelState: "off", requestsToday: 3, requestsCap: 300, estimatedCostTodayUsd: 0.0012, costCapUsd: 0.25 };
  assert.match(aiModeLine({ ok: true, status: { ...base, aiMode: false, aiAvailable: true } }, 8787), /^off, the default: .*no cost\. It can be switched on in the Home app\.$/);
  assert.match(aiModeLine({ ok: true, status: { ...base, mode: "live", modelState: "ok", aiMode: true, aiAvailable: true } }, 8787), /^ON: the director may use the paid model \(Cerebras\), within its daily limits \(3 of 300 requests today, about \$0\.0012 of \$0\.25\)\. Switch it off in the Home app\.$/);
  assert.match(aiModeLine({ ok: true, status: { ...base, aiMode: false, aiAvailable: false, modelNote: "AI mode is off and cannot be switched on (no API key)" } }, 8787), /^off, and it cannot be switched on: the director found no API key when it started\./);
  assert.match(aiModeLine({ ok: true, status: base }, 8787), /not started the frame way \(mock mode\)/);
  assert.match(aiModeLine({ ok: true, status: { ...base, mode: "live", aiMode: true, aiAvailable: false } }, 8787), /started in live mode/);
  assert.match(aiModeLine({ ok: false, error: "x" }, 8797), /no director answers on port 8797/);
});

/** A tiny WebSocket server (handshake plus one text frame), standing in for the director. */
async function oneStatusServer(status) {
  const received = [];
  const sockets = new Set();
  const server = http.createServer();
  server.on("upgrade", (req, socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    const accept = crypto.createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    socket.on("data", (d) => received.push(d));
    const payload = Buffer.from(JSON.stringify({ kind: "status", status }));
    const header = payload.length < 126 ? Buffer.from([0x81, payload.length]) : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 255]);
    socket.write(Buffer.concat([header, payload]));
    socket.on("error", () => {});
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    port: server.address().port,
    received,
    close: () => new Promise((r) => {
      for (const s of sockets) s.destroy();
      server.closeAllConnections();
      server.close(() => r());
    }),
  };
}

test("./frame status reads the director's AI mode once, sending it nothing but the close", async () => {
  const srv = await oneStatusServer({ mode: "mock", modelState: "off", requestsToday: 0, requestsCap: 300, estimatedCostTodayUsd: 0, costCapUsd: 0.25, aiMode: false, aiAvailable: true });
  try {
    const r = await readDirectorStatus(srv.port);
    assert.equal(r.ok, true);
    assert.equal(r.status.aiAvailable, true);
    await new Promise((res) => setTimeout(res, 50));
    // Only a close frame (opcode 8, masked) may have come back: no hello, no command.
    for (const chunk of srv.received) assert.equal(chunk[0] & 0x0f, 0x8);
  } finally {
    await srv.close();
  }
  const closed = await readDirectorStatus(srv.port, 1000);
  assert.equal(closed.ok, false);
});

test("./frame status: the frame-started director, the AI mode line and the HomeKit line", () => {
  const s = {
    running: true,
    pid: 1,
    startedAt: Date.now(),
    uptimeMs: 60_000,
    options: { director: "frame", homekit: "on" },
    web: { url: "http://localhost:5190/", siteShown: "x", siteOk: true },
    services: [
      { name: "director", state: "running", pid: 2, uptimeMs: 5000 },
      { name: "homekit", state: "running", pid: 3, uptimeMs: 4000 },
    ],
    homekit: { name: "Living Frame Test", port: 51836, advertised: true, paired: 0, directorLink: true, statusesOk: false },
    ai: { line: "off, the default: rule-based, nothing is sent anywhere, no cost. It can be switched on in the Home app." },
    camera: { fileExists: false, fake: false },
    chrome: { enabled: false },
    heartbeat: null,
    power: { source: "ac", percent: 100 },
    problems: [],
  };
  const t = statusLines(s).join("\n");
  assert.match(t, /Director: AI-ready, started with AI mode off; running \(pid 2, up 5 s\)\./);
  assert.match(t, /AI mode: off, the default/);
  assert.match(t, /HomeKit: running \(pid 3, up 4 s\), "Living Frame Test" is advertised on your home network \(HomeKit port 51836\), not paired yet \(\.\/frame homekit shows how to add it\), the page's statuses cannot be read/);
  assert.match(homekitLine({ state: "skipped", note: "not started: homekit/node_modules is missing (run npm install --ignore-scripts in homekit/)" }, null), /node_modules is missing/);
  s.options.homekit = "off";
  assert.match(statusLines(s).join("\n"), /HomeKit: not started in this run \(--no-homekit\)\./);
});
