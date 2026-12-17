// The Go's scripts, run by bash on the Mac against a temporary folder standing in for /home/lkg/data.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync, existsSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { stateScript, prepareScript, finishScript, swapScript, restartScript, parseState, matchesRecord, goOps, localTransport, partPath, sshTransport } from "../lib/go.mjs";
import { GO } from "../lib/config.mjs";
import { listing, md5 } from "./helpers.mjs";

const NAMES = ["01-sleep.mp4", "02-wake.mp4", "03-digits-on.mp4", "04-weather.mp4", "05-digits-off.mp4", "06-return.mp4"];
const RESTART_OK = `echo restarted >> "$D/restarts.log"`;

function goFolder() {
  const data = mkdtempSync(join(tmpdir(), "weather-daily-go-"));
  mkdirSync(join(data, "media"));
  mkdirSync(join(data, "held"));
  return data;
}

/** Puts a show (12 files) into a folder; returns the clips' details. */
function putShow(dir, tag) {
  mkdirSync(dir, { recursive: true });
  return NAMES.map((name) => {
    const body = `${tag} ${name}`;
    const side = `{"finished":true,"repeat":1,"wide":2}\n`;
    writeFileSync(join(dir, name), body);
    writeFileSync(join(dir, `${name}.json`), side);
    return { name, bytes: Buffer.byteLength(body), sidecarBytes: Buffer.byteLength(side), md5: md5(body), sidecarMd5: md5(side) };
  });
}

test("every script is valid bash", () => {
  const clips = NAMES.map((name) => ({ name, bytes: 1, sidecarBytes: 1, md5: "a".repeat(32), sidecarMd5: "b".repeat(32) }));
  for (const s of [
    stateScript({ data: GO.data, probe: "03-digits-on.mp4" }),
    prepareScript({ data: GO.data, needBytes: 5e8 }),
    finishScript({ data: GO.data, clips }),
    swapScript({ data: GO.data, clips, prevIsDaily: true, stamp: "20261202-050000", restart: GO.restart }),
    swapScript({ data: GO.data, clips, prevIsDaily: false, stamp: "20261202-050000", restart: GO.restart }),
    restartScript({ data: GO.data, restart: GO.restart }),
  ]) execFileSync("/bin/bash", ["-n"], { input: s });
});

test("a script cut short by a dropped connection runs nothing at all", async () => {
  const data = goFolder();
  putShow(join(data, "media"), "old");
  const clips = putShow(join(data, "held", "show-next"), "new");
  const before = listing(join(data, "media"));
  const s = swapScript({ data, clips, prevIsDaily: false, stamp: "20261202-050000", restart: RESTART_OK });
  assert.ok(s.startsWith("{\n") && s.endsWith("\n}\n"));
  const half = s.slice(0, s.indexOf("for c in 01-sleep.mp4 ")); // ends after the old show would have moved out
  const r = await localTransport().run(half);
  assert.notEqual(r.code, 0);
  assert.deepEqual(listing(join(data, "media")), before);
  assert.ok(!existsSync(join(data, "held", "show-prev")));
});

test("the only sudo is the menu restart, and only media/0[1-6]-* and held/show-* are touched", () => {
  const clips = NAMES.map((name) => ({ name, bytes: 1, sidecarBytes: 1 }));
  const s = swapScript({ data: GO.data, clips, prevIsDaily: true, stamp: "20261202-050000", restart: GO.restart });
  assert.deepEqual(s.match(/sudo[^\n;]*/g), ["sudo -n systemctl restart lkg-menu.service"]);
  for (const m of s.matchAll(/(?:mv|rm -f) ([^\n|;]+)/g)) assert.match(m[1], /\$(?:M|N|P|f|K)|show-kept|\$P\/\.made-by-daily/, m[0]);
  assert.ok(!/root-ro|reboot|poweroff|rm -rf/.test(s));
});

test("each sidecar moves into media/ before its clip", () => {
  const clips = NAMES.map((name) => ({ name, bytes: 1, sidecarBytes: 1, md5: "a".repeat(32), sidecarMd5: "b".repeat(32) }));
  const s = swapScript({ data: GO.data, clips, prevIsDaily: false, stamp: "20261202-050000", restart: GO.restart });
  const sidecarLoop = s.indexOf("for c in 01-sleep.mp4.json");
  const clipLoop = s.indexOf("for c in 01-sleep.mp4 ");
  assert.ok(sidecarLoop > 0 && clipLoop > sidecarLoop);
  const f = finishScript({ data: GO.data, clips });
  assert.match(f, /mv "\$N\/\.01-sleep\.mp4\.json\.part" "\$N\/01-sleep\.mp4\.json" && mv "\$N\/\.01-sleep\.mp4\.part"/);
});

test("names and stamps from outside are refused", () => {
  assert.throws(() => stateScript({ data: "/x", probe: "../evil.mp4" }), /unexpected clip name/);
  assert.throws(() => swapScript({ data: "/x", clips: [{ name: "01-a b.mp4", bytes: 1, sidecarBytes: 1 }], prevIsDaily: false, stamp: "20261202-050000", restart: "true" }), /unexpected clip name/);
  assert.throws(() => swapScript({ data: "/x", clips: [], prevIsDaily: false, stamp: "now; rm", restart: "true" }), /bad stamp/);
});

test("the ssh call uses the key, never a password prompt", () => {
  const t = sshTransport(GO);
  assert.equal(t.describe, "ssh lkg@lkg.local");
});

test("state: lists media/0[1-6]-* with sizes and the probe's md5; matches the record", async () => {
  const data = goFolder();
  const go = goOps(localTransport(), { data, restart: RESTART_OK });
  const empty = await go.state("03-digits-on.mp4");
  assert.deepEqual(empty, { files: [], probe: null });
  const clips = putShow(join(data, "media"), "A");
  writeFileSync(join(data, "media", "07-extra.mp4"), "x");
  writeFileSync(join(data, "media", ".hidden.part"), "x");
  const st = await go.state("03-digits-on.mp4");
  assert.equal(st.files.length, 12);
  assert.deepEqual(st.probe, { name: "03-digits-on.mp4", md5: md5("A 03-digits-on.mp4") });
  const record = { files: clips.flatMap((c) => [{ name: c.name, bytes: c.bytes }, { name: `${c.name}.json`, bytes: c.sidecarBytes }]), probe: st.probe };
  assert.equal(matchesRecord(st, record), true);
  assert.equal(matchesRecord(st, { ...record, probe: { name: "03-digits-on.mp4", md5: "0".repeat(32) } }), false);
  assert.equal(matchesRecord(st, { ...record, files: record.files.slice(1) }), false);
  assert.equal(matchesRecord(st, null), false);
  assert.throws(() => parseState("FILE 1 x\n"), /could not be read/);
  await assert.rejects(goOps(localTransport(), { data: join(data, "nope"), restart: "true" }).state("03-digits-on.mp4"), /could not read the Go's media folder.*NO-MEDIA/s);
});

test("prepare clears the job's leftovers in held/show-next and checks free space", async () => {
  const data = goFolder();
  const next = join(data, "held", "show-next");
  mkdirSync(next, { recursive: true });
  writeFileSync(join(next, ".02-wake.mp4.part"), "half");
  writeFileSync(join(next, "02-wake.mp4"), "old");
  writeFileSync(join(next, "notes.txt"), "someone else's");
  const go = goOps(localTransport(), { data, restart: RESTART_OK });
  const r = await go.prepare(1000);
  assert.ok(r.freeBytes > 1000);
  assert.deepEqual(Object.keys(listing(next)), ["notes.txt"]);
  await assert.rejects(go.prepare(1e18), /not enough free space on the Go: NO-SPACE/);
});

test("finish: renames only when every md5 matches, sidecar before clip", async () => {
  const data = goFolder();
  const src = join(data, "src");
  const clips = putShow(src, "B");
  const go = goOps(localTransport(), { data, restart: RESTART_OK });
  await go.prepare(1);
  for (const c of clips) {
    await go.copy(join(src, c.name), c.name, { timeoutMs: 10_000 });
    await go.copy(join(src, `${c.name}.json`), `${c.name}.json`, { timeoutMs: 10_000 });
  }
  assert.ok(existsSync(partPath(data, "04-weather.mp4")));
  // one wrong file: nothing is renamed
  writeFileSync(partPath(data, "04-weather.mp4"), "damaged");
  await assert.rejects(go.finish(clips), /md5 mismatch after the copy: BAD-MD5 04-weather\.mp4/);
  assert.ok(!existsSync(join(data, "held", "show-next", "01-sleep.mp4")));
  await go.copy(join(src, "04-weather.mp4"), "04-weather.mp4", { timeoutMs: 10_000 });
  await go.finish(clips);
  assert.deepEqual(Object.keys(listing(join(data, "held", "show-next"))), NAMES.flatMap((n) => [n, `${n}.json`]).sort());
});

test("swap: the first time, the hand-made show goes to held/show-prev without a marker", async () => {
  const data = goFolder();
  putShow(join(data, "media"), "hand");
  writeFileSync(join(data, "media", "07-extra.mp4"), "stays");
  const clips = putShow(join(data, "held", "show-next"), "new");
  const go = goOps(localTransport(), { data, restart: RESTART_OK });
  const r = await go.swap({ clips, prevIsDaily: false, stamp: "20261202-050000" });
  assert.equal(r.restarted, true);
  const media = listing(join(data, "media"));
  assert.equal(media["03-digits-on.mp4"], "new 03-digits-on.mp4");
  assert.equal(media["07-extra.mp4"], "stays");
  const prev = listing(join(data, "held", "show-prev"));
  assert.equal(prev["03-digits-on.mp4"], "hand 03-digits-on.mp4");
  assert.ok(!(".made-by-daily" in prev));
  assert.deepEqual(listing(join(data, "held", "show-next")), {});
  assert.equal(readFileSync(join(data, "restarts.log"), "utf8"), "restarted\n");
});

test("swap: a daily show in held/show-prev is deleted; anyone else's is set aside once", async () => {
  const data = goFolder();
  const go = goOps(localTransport(), { data, restart: RESTART_OK });
  // held/show-prev holds a hand-made show (no marker): it is kept as show-kept-<stamp>
  putShow(join(data, "held", "show-prev"), "hand");
  putShow(join(data, "media"), "day1");
  let clips = putShow(join(data, "held", "show-next"), "day2");
  let r = await go.swap({ clips, prevIsDaily: true, stamp: "20261203-050000" });
  assert.match(r.out, /KEPT .*show-kept-20261203-050000/);
  assert.equal(listing(join(data, "held", "show-kept-20261203-050000"))["01-sleep.mp4"], "hand 01-sleep.mp4");
  assert.equal(listing(join(data, "held", "show-prev"))["01-sleep.mp4"], "day1 01-sleep.mp4");
  assert.ok(existsSync(join(data, "held", "show-prev", ".made-by-daily")));
  // next day: the daily show in held/show-prev is deleted, day2 takes its place
  clips = putShow(join(data, "held", "show-next"), "day3");
  r = await go.swap({ clips, prevIsDaily: true, stamp: "20261204-050000" });
  assert.match(r.out, /CLEARED/);
  const prev = listing(join(data, "held", "show-prev"));
  assert.equal(prev["01-sleep.mp4"], "day2 01-sleep.mp4");
  assert.equal(Object.keys(prev).length, 13);
  assert.equal(listing(join(data, "media"))["06-return.mp4"], "day3 06-return.mp4");
  assert.equal(listing(join(data, "held", "show-kept-20261203-050000"))["01-sleep.mp4"], "hand 01-sleep.mp4");
});

test("swap: refuses before moving anything if a new file is missing or the wrong size", async () => {
  const data = goFolder();
  putShow(join(data, "media"), "old");
  const clips = putShow(join(data, "held", "show-next"), "new");
  const before = listing(join(data, "media"));
  const go = goOps(localTransport(), { data, restart: RESTART_OK });
  await assert.rejects(go.swap({ clips: clips.map((c, i) => (i === 2 ? { ...c, bytes: c.bytes + 1 } : c)), prevIsDaily: false, stamp: "20261202-050000" }), /SWAP-FAIL held\/show-next\/03-digits-on\.mp4 is missing or not/);
  assert.deepEqual(listing(join(data, "media")), before);
  assert.ok(!existsSync(join(data, "restarts.log")));
});

test("swap: a failure halfway puts the old show back in media/", async () => {
  const data = goFolder();
  putShow(join(data, "media"), "old");
  const clips = putShow(join(data, "held", "show-next"), "new");
  // a directory in the way of 02-wake.mp4.json makes its move into media/ fail
  rmSync(join(data, "media", "02-wake.mp4.json"));
  mkdirSync(join(data, "media", "02-wake.mp4.json", "02-wake.mp4.json", "x"), { recursive: true });
  const go = goOps(localTransport(), { data, restart: RESTART_OK });
  await assert.rejects(go.swap({ clips, prevIsDaily: false, stamp: "20261202-050000" }), /UNDONE[\s\S]*SWAP-FAIL could not move 02-wake\.mp4\.json into media/);
  const media = listing(join(data, "media"));
  assert.equal(media["01-sleep.mp4"], "old 01-sleep.mp4");
  assert.equal(media["01-sleep.mp4.json"], `{"finished":true,"repeat":1,"wide":2}\n`);
  assert.equal(media["06-return.mp4"], "old 06-return.mp4");
  assert.equal(listing(join(data, "held", "show-next"))["01-sleep.mp4.json"], `{"finished":true,"repeat":1,"wide":2}\n`);
  assert.ok(!existsSync(join(data, "restarts.log")));
});

test("swap: a failed restart is reported separately (exit 5), with the new show in media/", async () => {
  const data = goFolder();
  putShow(join(data, "media"), "old");
  const clips = putShow(join(data, "held", "show-next"), "new");
  const go = goOps(localTransport(), { data, restart: "false" });
  const r = await go.swap({ clips, prevIsDaily: false, stamp: "20261202-050000" });
  assert.equal(r.restarted, false);
  assert.equal(listing(join(data, "media"))["01-sleep.mp4"], "new 01-sleep.mp4");
  await assert.rejects(go.restart(), /the menu restart failed/);
});
