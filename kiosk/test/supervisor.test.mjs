// Runs real (tiny) child processes made with Node itself.
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { after, before, test } from "node:test";
import { isAlive } from "../lib/procs.mjs";
import { Supervisor } from "../lib/supervisor.mjs";

let logDir;
before(() => {
  logDir = fs.mkdtempSync(path.join(os.tmpdir(), "frame-sup-"));
});
after(() => fs.rmSync(logDir, { recursive: true, force: true }));

const until = async (cond, ms = 5000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (cond()) return true;
    await new Promise((r) => setTimeout(r, 25));
  }
  return cond();
};

test("starts a service, restarts it with backoff when it exits, and stops it", async () => {
  const sup = new Supervisor({ logDir, tickMs: 20, healthEveryMs: 50 });
  const c = sup.add({
    name: "dies-fast",
    command: process.execPath,
    args: ["-e", "console.log('hello from child'); setTimeout(() => process.exit(3), 50)"],
    restart: { policy: "always", backoffMs: [100, 200, 400], resetAfterMs: 60_000 },
  });
  sup.start();
  assert.ok(await until(() => c.restarts >= 2, 4000), "restarted twice");
  assert.equal(c.lastExit.code, 3);
  const st = c.status();
  assert.equal(st.name, "dies-fast");
  await sup.stopAll();
  assert.ok(["stopped", "waiting"].includes(c.state) || c.state === "stopped");
  const log = fs.readFileSync(path.join(logDir, "dies-fast.log"), "utf8");
  assert.match(log, /hello from child/);
  assert.match(log, /ended \(exit code 3\)/);
});

test("stop ends the whole process group (a grandchild too)", async () => {
  const sup = new Supervisor({ logDir, tickMs: 20 });
  const script = `
    const { spawn } = require("node:child_process");
    const g = spawn(process.execPath, ["-e", "setInterval(() => {}, 1000)"], { stdio: "ignore" });
    console.log("grandchild " + g.pid);
    setInterval(() => {}, 1000);`;
  let grandchild = null;
  const c = sup.add({
    name: "parent",
    command: process.execPath,
    args: ["-e", script],
    onLine: (line) => {
      const m = /grandchild (\d+)/.exec(line);
      if (m) grandchild = Number(m[1]);
      return false;
    },
  });
  sup.start();
  assert.ok(await until(() => grandchild !== null && c.pid !== null), "child and grandchild running");
  assert.ok(isAlive(grandchild));
  await sup.stopAll();
  assert.ok(await until(() => !isAlive(grandchild), 3000), "grandchild gone");
  assert.equal(c.state, "stopped");
});

test("a planned restart does not count as a failure", async () => {
  const sup = new Supervisor({ logDir, tickMs: 20 });
  const c = sup.add({ name: "steady", command: process.execPath, args: ["-e", "setInterval(() => {}, 1000)"] });
  sup.start();
  assert.ok(await until(() => c.pid !== null));
  const firstPid = c.pid;
  await c.restart({ delayMs: 50, reason: "test" });
  assert.ok(await until(() => c.pid !== null && c.pid !== firstPid, 3000), "started again");
  assert.equal(c.backoff.failures, 0);
  await sup.stopAll();
});

test("precheck can skip a service (someone else runs it), gate holds one back", async () => {
  const sup = new Supervisor({ logDir, tickMs: 20, precheckEveryMs: 50 });
  let external = true;
  let gateOpen = false;
  const a = sup.add({
    name: "maybe",
    command: process.execPath,
    args: ["-e", "setInterval(() => {}, 1000)"],
    precheck: async () => (external ? { skip: true, note: "already running on port 1, not started by me" } : { skip: false }),
  });
  const b = sup.add({ name: "gated", command: process.execPath, args: ["-e", "setInterval(() => {}, 1000)"], gate: () => ({ open: gateOpen, reason: "waiting for x" }) });
  sup.start();
  assert.ok(await until(() => a.state === "skipped" && b.state === "gated"));
  assert.equal(a.note, "already running on port 1, not started by me");
  assert.equal(b.note, "waiting for x");
  external = false;
  gateOpen = true;
  assert.ok(await until(() => a.pid !== null && b.pid !== null, 3000), "both start once allowed");
  gateOpen = false;
  assert.ok(await until(() => b.pid === null && b.state === "gated", 3000), "gate closing stops it");
  await sup.stopAll();
});

test("a missing program is reported, not thrown, and retried", async () => {
  const sup = new Supervisor({ logDir, tickMs: 20 });
  const c = sup.add({ name: "ghost", command: "/nonexistent/program", args: [], restart: { backoffMs: [5000] } });
  sup.start();
  assert.ok(await until(() => c.lastExit !== null));
  assert.equal(c.lastExit.error, "the program was not found");
  assert.equal(c.state, "waiting");
  await sup.stopAll();
});

test("policy never: not restarted", async () => {
  const sup = new Supervisor({ logDir, tickMs: 20 });
  const c = sup.add({ name: "once", command: process.execPath, args: ["-e", "process.exit(0)"], restart: { policy: "never" } });
  sup.start();
  assert.ok(await until(() => c.state === "stopped"));
  await new Promise((r) => setTimeout(r, 150));
  assert.equal(c.starts, 1);
  await sup.stopAll();
});

test("two services with one name are refused", () => {
  const sup = new Supervisor({ logDir });
  sup.add({ name: "x", command: "true" });
  assert.throws(() => sup.add({ name: "x", command: "true" }), /two services/);
});
