// A quick look (tools/look.mjs) left on the Go as media/00-look*: the job takes it off when
// CLEAR_LOOK is on (config.mjs), and leaves everything as before when it is off.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { runDaily } from "../lib/job.mjs";
import { stateScript, swapScript, clearLookScript, goOps, localTransport } from "../lib/go.mjs";
import { GO, CLEAR_LOOK, SPEED, defaultConfig } from "../lib/config.mjs";
import { makeWorld, deps, listing } from "./helpers.mjs";

const media = (w) => listing(join(w.goData, "media"));
const restarts = (w) => (existsSync(join(w.goData, "restarts.log")) ? readFileSync(join(w.goData, "restarts.log"), "utf8").split("\n").filter(Boolean).length : 0);
const LOOK = { name: "00-look.mp4", body: "a look", sidecar: `{"finished":true,"repeat":30,"wide":2}\n` };
const putLook = (w) => {
  writeFileSync(join(w.goData, "media", LOOK.name), LOOK.body);
  writeFileSync(join(w.goData, "media", `${LOOK.name}.json`), LOOK.sidecar);
};
const showOnly = (m) => Object.fromEntries(Object.entries(m).filter(([k]) => /^0[1-6]-/.test(k)));
const CLIPS = ["01-sleep.mp4", "02-wake.mp4"].map((name) => ({ name, bytes: 1, sidecarBytes: 1 }));

test("the switch is on in the live config", () => {
  assert.equal(CLEAR_LOOK, true);
  assert.equal(defaultConfig().clearLook, true);
});

test("switch off: the state and swap scripts are the ones of before (no 00-look anywhere)", () => {
  const s = stateScript({ data: GO.data, probe: "03-digits-on.mp4" });
  const w = swapScript({ data: GO.data, clips: CLIPS, prevIsDaily: true, stamp: "20261204-050000", restart: GO.restart });
  assert.ok(!/look/i.test(s) && !/look/i.test(w));
  assert.equal(stateScript({ data: GO.data, probe: "03-digits-on.mp4", looks: false }), s);
  assert.equal(swapScript({ data: GO.data, clips: CLIPS, prevIsDaily: true, stamp: "20261204-050000", restart: GO.restart, clearLook: false }), w);
});

test("switch on: valid bash; only media/00-look* is deleted, right before the restart; the only sudo is the restart", () => {
  const scripts = [
    stateScript({ data: GO.data, probe: "03-digits-on.mp4", looks: true }),
    swapScript({ data: GO.data, clips: CLIPS, prevIsDaily: true, stamp: "20261204-050000", restart: GO.restart, clearLook: true }),
    clearLookScript({ data: GO.data, restart: GO.restart }),
  ];
  for (const s of scripts) execFileSync("/bin/bash", ["-n"], { input: s });
  for (const s of scripts.slice(1)) {
    assert.deepEqual(s.match(/sudo[^\n;]*/g), ["sudo -n systemctl restart lkg-menu.service"]);
    assert.ok(s.indexOf('"$M"/00-look*') < s.indexOf("sudo"));
    assert.ok(!/root-ro|reboot|poweroff|rm -rf/.test(s));
  }
  // the look is deleted after the new show is in media/ (a failed swap keeps both as they were)
  const sw = scripts[1];
  assert.ok(sw.indexOf("SWAPPED") < sw.indexOf('"$M"/00-look*'));
});

test("state lists a look only when asked; clearLook deletes it and restarts once, the show untouched", async () => {
  const w = makeWorld();
  const go = goOps(localTransport(), { data: w.goData, restart: w.cfg.go.restart });
  putLook(w);
  const before = showOnly(media(w));
  assert.equal("looks" in (await go.state("03-digits-on.mp4")), false);
  const st = await go.state("03-digits-on.mp4", { looks: true });
  assert.deepEqual(st.looks.map((f) => f.name), ["00-look.mp4", "00-look.mp4.json"]);
  assert.equal(st.files.length, 12);
  assert.deepEqual(await go.clearLook(), { cleared: ["00-look.mp4", "00-look.mp4.json"], restarted: true });
  assert.equal(restarts(w), 1);
  assert.deepEqual(showOnly(media(w)), before);
  assert.equal(media(w)["07-other-clip.mp4"], "not part of the show");
  assert.ok(!("00-look.mp4" in media(w)));
  // nothing to clear: no restart
  assert.deepEqual(await go.clearLook(), { cleared: [], restarted: false });
  assert.equal(restarts(w), 1);
});

test("a push takes a forgotten look off at its swap, with the one restart (speed changes on too)", async () => {
  const w = makeWorld({ clearLook: true, speed: { ...SPEED } });
  putLook(w);
  const r = await runDaily({}, deps(w), w.cfg);
  assert.equal(r.outcome, "pushed", r.message);
  assert.deepEqual(r.lookCleared, ["00-look.mp4", "00-look.mp4.json"]);
  assert.ok(!("00-look.mp4" in media(w)) && !("00-look.mp4.json" in media(w)));
  assert.match(media(w)["03-digits-on.mp4"], /hi=76&lo=52&wx=clear/);
  assert.equal(restarts(w), 1);
  const log = readFileSync(join(w.tmp, r.log), "utf8");
  assert.match(log, /a quick look in front of the show \(00-look\.mp4, 00-look\.mp4\.json\)/);
  assert.match(log, /on the Go: LOOK-CLEARED 00-look\.mp4\n/);
});

test("an unchanged day takes a forgotten look off with one restart; the next day changes nothing", async () => {
  const w = makeWorld({ clearLook: true });
  await runDaily({}, deps(w), w.cfg);
  assert.equal(restarts(w), 1);
  putLook(w);
  const show = showOnly(media(w));
  const d = deps(w);
  const r = await runDaily({}, d, w.cfg);
  assert.equal(r.outcome, "unchanged", r.message);
  assert.match(r.message, /the look left in front of it was taken off/);
  assert.deepEqual(r.lookCleared, ["00-look.mp4", "00-look.mp4.json"]);
  assert.equal(d.render.calls.length, 0);
  assert.equal(d.transport.copies.length, 0);
  assert.equal(restarts(w), 2);
  assert.deepEqual(showOnly(media(w)), show);
  assert.ok(!("00-look.mp4" in media(w)));
  const again = await runDaily({}, deps(w), w.cfg);
  assert.equal(again.outcome, "unchanged");
  assert.equal(again.lookCleared, undefined);
  assert.equal(restarts(w), 2);
});

test("a dry run with --check-go reports a look and changes nothing", async () => {
  const w = makeWorld({ clearLook: true });
  await runDaily({}, deps(w), w.cfg);
  putLook(w);
  const r = await runDaily({ dryRun: true, checkGo: true }, deps(w), w.cfg);
  assert.equal(r.outcome, "dry-run");
  assert.match(r.message, /would only take off the look/);
  assert.ok("00-look.mp4" in media(w));
  assert.equal(restarts(w), 1);
});

test("switch off: a look stays on an unchanged day and through a push", async () => {
  const w = makeWorld();
  putLook(w);
  const r = await runDaily({}, deps(w), w.cfg);
  assert.equal(r.outcome, "pushed");
  assert.equal(media(w)["00-look.mp4"], LOOK.body);
  const u = await runDaily({}, deps(w), w.cfg);
  assert.equal(u.outcome, "unchanged");
  assert.equal(media(w)["00-look.mp4.json"], LOOK.sidecar);
  assert.equal(restarts(w), 1);
});
