// The activity level in the launcher (2026-11-28): `./frame activity`, the Activity line and the
// Waves line of `./frame status`, and the wave record kept in a cut-down heartbeat.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import crypto from "node:crypto";
import fs from "node:fs";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { activityLine, setDirectorActivity, waveLine } from "../lib/activity.mjs";
import { compactSenses, summarizeHeartbeat } from "../lib/launcher.mjs";
import { statusLines } from "../lib/status.mjs";

const FRAME = fileURLToPath(new URL("../frame.mjs", import.meta.url));
let tmp;
before(() => {
  tmp = fs.mkdtempSync(path.join(os.tmpdir(), "frame-activity-"));
});
after(() => fs.rmSync(tmp, { recursive: true, force: true }));

const STATUS = { mode: "mock", modelState: "off", requestsToday: 0, requestsCap: 300, estimatedCostTodayUsd: 0, costCapUsd: 0.25, aiMode: false, aiAvailable: true };

test("the Activity line: each level, an older director, no director", () => {
  assert.equal(
    activityLine({ ok: true, status: { ...STATUS, activity: "moderate" } }, 8787),
    "moderate (the default: with company, something of its own about every minute). Alone the cat is the same at every level. Change it with Lively in the Home app or ./frame activity low|moderate|high.",
  );
  assert.match(activityLine({ ok: true, status: { ...STATUS, activity: "low" } }, 8787), /^low \(with company, a small gesture now and then\)/);
  assert.match(activityLine({ ok: true, status: { ...STATUS, activity: "high" } }, 8787), /^high \(with company, something of its own about every half minute, wall hops included\)/);
  assert.match(activityLine({ ok: true, status: STATUS }, 8787), /^not reported: the running director is from before the activity level/);
  assert.match(activityLine({ ok: true, status: { ...STATUS, activity: "turbo" } }, 8787), /^not reported/);
  assert.equal(activityLine({ ok: false, error: "x" }, 8797), "unknown (no director answers on port 8797)");
});

test("the Waves line: the plan's example, counted, no wave yet, and nothing from a page without the record", () => {
  const wave = { arms: 14, waves: 9, palms: 2, held: 1, last: { agoMs: 38_000, swingSW: 0.21, swings: 2, shoulderPx: 37, counted: false, why: "swing 0.21 of 0.28" } };
  assert.equal(waveLine({ senses: { wave } }, 2000), "Waves: 14 raised arms, 9 counted as a wave, 2 open-hand hellos, 1 answered late. Last: 40 s ago, not counted (swing 0.21 of 0.28).");
  assert.equal(
    waveLine({ senses: { wave: { arms: 1, waves: 1, palms: 1, held: 0, last: { agoMs: 300_000, swingSW: 0.44, swings: 3, shoulderPx: 61.4, counted: true } } } }),
    "Waves: 1 raised arm, 1 counted as a wave, 1 open-hand hello, 0 answered late. Last: 5 min ago, counted (swing 0.44 shoulder widths, 3 swings, shoulders 61 px).",
  );
  assert.equal(waveLine({ senses: { wave: { arms: 0, waves: 0, palms: 0, held: 0, last: null } } }), "Waves: 0 raised arms, 0 counted as a wave, 0 open-hand hellos, 0 answered late. No raised arm yet.");
  // A reason with control characters is cleaned and kept short.
  assert.match(waveLine({ senses: { wave: { ...wave, last: { ...wave.last, why: `too\nsmall ${"x".repeat(200)}` } } } }), /\(too small x+\)\.$/);
  assert.ok(waveLine({ senses: { wave: { ...wave, last: { ...wave.last, why: "y".repeat(200) } } } }).length < 220);
  for (const body of [undefined, null, {}, { senses: null }, { senses: {} }, { senses: { wave: "x" } }, { senses: { wave: [] } }]) assert.equal(waveLine(body), null);
});

test("./frame status shows the Activity line after AI mode and the Waves line after the camera reading", () => {
  const s = {
    running: true,
    pid: 1,
    startedAt: Date.now(),
    uptimeMs: 60_000,
    options: { director: "frame", homekit: "off" },
    web: { url: "http://localhost:5190/", siteShown: "x", siteOk: true },
    services: [{ name: "director", state: "running", pid: 2, uptimeMs: 5000 }],
    ai: { line: "off, the default" },
    activity: { level: "high", line: activityLine({ ok: true, status: { ...STATUS, activity: "high" } }, 8787) },
    camera: { fileExists: false, fake: false },
    chrome: { enabled: false },
    heartbeat: { receivedAgoMs: 1000, body: { hologram: "active", senses: { people: 1, wave: { arms: 3, waves: 2, palms: 0, held: 0, last: { agoMs: 9000, counted: true, why: "3 swings" } } } } },
    power: { source: "ac", percent: 100 },
    problems: [],
  };
  const lines = statusLines(s);
  const ai = lines.findIndex((l) => l.startsWith("  AI mode:"));
  assert.match(lines[ai + 1], /^ {2}Activity: high \(with company/);
  const reading = lines.findIndex((l) => l.startsWith("  Camera reading:"));
  assert.equal(lines[reading + 1], "  Waves: 3 raised arms, 2 counted as a wave, 0 open-hand hellos, 0 answered late. Last: 10 s ago, counted (3 swings).");
  // An older launcher (no activity) and a page without the record: neither line.
  delete s.activity;
  s.heartbeat.body.senses = { people: 1 };
  const old = statusLines(s).join("\n");
  assert.doesNotMatch(old, /Activity:|Waves:/);
});

test("a cut-down heartbeat keeps the wave record in its known shape; a page without one gets none", () => {
  const wave = { arms: 4, waves: 1, palms: 0, held: 1, last: { agoMs: 1200, swingSW: 0.3, swings: 2, shoulderPx: 40, counted: true, why: "ok", extra: "z" } };
  const big = summarizeHeartbeat({ v: 1, senses: { people: 1, wave: { ...wave, junk: "x".repeat(20_000) } } });
  assert.equal(big.truncated, true);
  assert.deepEqual(big.senses.wave, { ...wave, last: { agoMs: 1200, swingSW: 0.3, swings: 2, shoulderPx: 40, counted: true, why: "ok" } });
  assert.equal(compactSenses({ people: 1, wave: null }).wave, null);
  assert.equal("wave" in compactSenses({ people: 1 }), false);
  assert.equal(compactSenses({ wave: { arms: 1, last: null } }).wave.last, null);
});

/**
 * A stand-in director: a WebSocket server (handshake, small text frames both ways) that greets
 * every connection with a status and answers an activity command the way `mode` says.
 */
async function standInDirector({ mode = "director", level = "moderate" } = {}) {
  const frames = [];
  const sockets = new Set();
  const send = (socket, obj) => {
    const payload = Buffer.from(JSON.stringify(obj));
    const header = payload.length < 126 ? Buffer.from([0x81, payload.length]) : Buffer.from([0x81, 126, payload.length >> 8, payload.length & 255]);
    socket.write(Buffer.concat([header, payload]));
  };
  const server = http.createServer();
  server.on("upgrade", (req, socket) => {
    sockets.add(socket);
    socket.on("close", () => sockets.delete(socket));
    socket.on("error", () => {});
    const accept = crypto.createHash("sha1").update(`${req.headers["sec-websocket-key"]}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${accept}\r\n\r\n`);
    send(socket, { kind: "hello", protocol: 4, role: "director" });
    send(socket, { kind: "status", status: { ...STATUS, ...(mode === "old" ? {} : { activity: level }) } });
    let buf = Buffer.alloc(0);
    socket.on("data", (chunk) => {
      buf = Buffer.concat([buf, chunk]);
      // Client frames are masked: [opcode][mask|len][(ext len)][4-byte mask][payload].
      while (buf.length >= 6) {
        const op = buf[0] & 0x0f;
        let len = buf[1] & 0x7f;
        let at = 2;
        if (len === 126) {
          len = buf.readUInt16BE(2);
          at = 4;
        }
        if (buf.length < at + 4 + len) break;
        const mask = buf.subarray(at, at + 4);
        const payload = Buffer.from(buf.subarray(at + 4, at + 4 + len)).map((b, i) => b ^ mask[i % 4]);
        buf = buf.subarray(at + 4 + len);
        if (op !== 1) continue;
        const msg = JSON.parse(payload.toString("utf8"));
        frames.push(msg);
        if (msg.kind === "command" && msg.command?.type === "activity") {
          if (mode === "director") {
            level = msg.command.level;
            send(socket, { kind: "status", status: { ...STATUS, activity: level } });
          } else if (mode === "old") send(socket, { kind: "error", code: "invalid_command", message: 'invalid command: command.type must be "ai"' });
          else if (mode === "refuse") send(socket, { kind: "error", code: "not_a_tool", message: "commands are accepted only from a local tool" });
        }
      }
    });
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  return {
    port: server.address().port,
    frames,
    level: () => level,
    close: () =>
      new Promise((r) => {
        for (const s of sockets) s.destroy();
        server.closeAllConnections();
        server.close(() => r());
      }),
  };
}

function frame(args, env = {}) {
  return new Promise((resolve) => {
    execFile(process.execPath, [FRAME, ...args], { env: { ...process.env, ...env }, encoding: "utf8", timeout: 15_000 }, (err, stdout, stderr) => {
      resolve({ code: err ? (typeof err.code === "number" ? err.code : 1) : 0, out: stdout + stderr });
    });
  });
}

test("setting the level: a tool hello, then one command, then it waits for the status that shows the level", async () => {
  const d = await standInDirector();
  try {
    const r = await setDirectorActivity(d.port, "high");
    assert.equal(r.ok, true);
    assert.equal(r.status.activity, "high");
    assert.deepEqual(d.frames, [
      { kind: "hello", protocol: 4, role: "tool" },
      { kind: "command", command: { type: "activity", level: "high" } },
    ]);
    assert.deepEqual(await setDirectorActivity(d.port, "turbo"), { ok: false, error: 'the level must be low, moderate or high (got "turbo")' });
  } finally {
    await d.close();
  }
  const old = await standInDirector({ mode: "old" });
  try {
    const r = await setDirectorActivity(old.port, "low");
    assert.equal(r.ok, false);
    assert.match(r.error, /does not know the activity level yet/);
  } finally {
    await old.close();
  }
  const silent = await standInDirector({ mode: "silent" });
  try {
    const r = await setDirectorActivity(silent.port, "low", 500);
    assert.deepEqual(r, { ok: false, error: "the director did not confirm the new level in time" });
  } finally {
    await silent.close();
  }
  const gone = await standInDirector();
  const port = gone.port;
  await gone.close();
  assert.equal((await setDirectorActivity(port, "low", 1500)).ok, false);
});

test("./frame activity, in a test instance: reads and sets through --director-port, never falls back to the main frame's 8787", async () => {
  const inst = path.join(tmp, "inst");
  const env = { FRAME_INSTANCE_DIR: inst };
  const refused = await frame(["activity"], env);
  assert.equal(refused.code, 1);
  assert.match(refused.out, /test instance \(FRAME_INSTANCE_DIR\) is not running\. Give --director-port/);
  assert.equal((await frame(["activity", "loud", "--director-port", "8797"], env)).code, 1);
  const d = await standInDirector();
  try {
    const read = await frame(["activity", "--director-port", String(d.port)], env);
    assert.equal(read.code, 0, read.out);
    assert.match(read.out, /^Activity: moderate \(the default/);
    // Reading sends nothing but the close.
    assert.deepEqual(d.frames, []);
    const set = await frame(["activity", "low", "--director-port", String(d.port)], env);
    assert.equal(set.code, 0, set.out);
    assert.match(set.out, /^Activity set\. low \(with company, a small gesture now and then\)/);
    assert.equal(d.level(), "low");
  } finally {
    await d.close();
  }
  const refuse = await standInDirector({ mode: "refuse" });
  try {
    const r = await frame(["activity", "high", "--director-port", String(refuse.port)], env);
    assert.equal(r.code, 1);
    assert.match(r.out, /^The activity level was not changed: commands are accepted only from a local tool\./);
  } finally {
    await refuse.close();
  }
  const nobody = await frame(["activity", "high", "--director-port", "1"], env);
  assert.equal(nobody.code, 1);
  assert.match(nobody.out, /--director-port must be a whole number between 1024 and 65535/);
  assert.equal(fs.existsSync(path.join(inst, "run", "frame.pid")), false);
});
