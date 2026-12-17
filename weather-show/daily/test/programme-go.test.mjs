// The programme's scripts for the Go (lib/programme-go.mjs), checked as text and run against a
// folder standing in for the Go. Nothing here contacts the Go.

import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { GO } from "../lib/config.mjs";
import { localTransport } from "../lib/go.mjs";
import { SHOW_NAME, checkShowName, stagedPart, stateScript, prepareScript, reuseScript, dupScript, finishScript, swapScript, matchesProgramme, programmeOps, parseReuse } from "../lib/programme-go.mjs";
import { listing, md5 } from "./helpers.mjs";

const files = [
  { rel: "01-projector-up.mp4", bytes: 10, md5: "a".repeat(32) },
  { rel: "01-projector-up.mp4.json", bytes: 38, md5: "b".repeat(32) },
  { rel: "14-mountain-leave.mp4", bytes: 12, md5: "c".repeat(32) },
  { rel: "14-mountain-leave.mp4.json", bytes: 38, md5: "b".repeat(32) },
];
const all = () => [
  stateScript({ data: GO.data, probe: "03-temps-stay.mp4", looks: true }),
  prepareScript({ data: GO.data, needBytes: 1e9 }),
  reuseScript({ data: GO.data, files }),
  dupScript({ data: GO.data, dups: [{ from: "01-projector-up.mp4.json", to: "14-mountain-leave.mp4.json" }] }),
  finishScript({ data: GO.data, files }),
  swapScript({ data: GO.data, files, prevIsDaily: true, stamp: "20261205-050000", restart: GO.restart, clearLook: true }),
  swapScript({ data: GO.data, files, prevIsDaily: false, stamp: "20261205-050000", restart: GO.restart }),
];

test("programme scripts: valid bash, one { } group with HUP and PIPE ignored; the only sudo is the menu restart; nothing outside media/ and held/", () => {
  for (const s of all()) {
    execFileSync("/bin/bash", ["-n"], { input: s });
    assert.match(s, /^\{\nset -u\ntrap '' HUP PIPE\n/);
    assert.ok(s.trimEnd().endsWith("}"));
    assert.ok(!/root-ro|reboot|poweroff|rm -rf|rm -r /.test(s));
    const sudo = s.match(/sudo[^\n;]*/g) ?? [];
    assert.ok(sudo.every((x) => x === "sudo -n systemctl restart lkg-menu.service"), sudo.join("; "));
  }
});

test("programme names: 01 to 99 and a plain name; never 00-look, 00a-, a path or a cat-style odd name", () => {
  for (const ok of ["01-projector-up.mp4", "09-temps-in.mp4", "10-x.mp4", "99-mountain-leave.mp4", "01-sleep.mp4"]) assert.ok(SHOW_NAME.test(ok), ok);
  for (const bad of ["00-look.mp4", "00a-globe.mp4", "100-x.mp4", "1-x.mp4", "01-x.mov", "01-X.mp4", "01-../x.mp4", "01-x y.mp4", "01-.mp4"]) assert.ok(!SHOW_NAME.test(bad), bad);
  assert.throws(() => checkShowName("00-look.mp4"));
  assert.throws(() => stagedPart("/d", "../x.mp4"));
  assert.equal(stagedPart("/d", "12-a.mp4.json"), "/d/held/show-next/.12-a.mp4.json.part");
  assert.throws(() => reuseScript({ data: "/d", files: [{ rel: "00-look.mp4", bytes: 1, md5: "a".repeat(32) }] }));
  assert.throws(() => finishScript({ data: "/d", files: [{ rel: "01-a.mp4", md5: "nope" }] }));
  assert.throws(() => swapScript({ data: "/d", files, prevIsDaily: true, stamp: "today", restart: "true" }));
});

function goFolder() {
  const tmp = mkdtempSync(join(tmpdir(), "programme-go-test-"));
  const data = join(tmp, "go");
  for (const d of ["media", "held/show-next", "held/show-prev"]) mkdirSync(join(data, d), { recursive: true });
  return { tmp, data };
}

test("programme swap on a stand-in Go: every two-digit file of media/ goes, 00-look and 00a- stay unless asked; a failed move puts media/ back", async () => {
  const { data } = goFolder();
  const put = (dir, name, body) => writeFileSync(join(data, dir, name), body);
  for (const n of ["01-sleep.mp4", "01-sleep.mp4.json", "06-return.mp4", "07-other.mp4", "12-old.mp4"]) put("media", n, `old ${n}`);
  put("media", "00-look.mp4", "look");
  put("media", "00a-globe.png", "hand-made");
  const staged = [
    { rel: "01-projector-up.mp4", body: "new up" },
    { rel: "01-projector-up.mp4.json", body: '{"finished":true,"repeat":1,"wide":2}' },
    { rel: "02-temps-in.mp4", body: "new temps" },
    { rel: "02-temps-in.mp4.json", body: '{"finished":true,"repeat":1,"wide":2}' },
  ];
  for (const f of staged) put("held/show-next", f.rel, f.body);
  const t = localTransport();
  const go = { data, restart: `echo restarted >> "$D/restarts.log"` };
  const sw = await programmeOps(t, go).swap({ files: staged.map((f) => ({ rel: f.rel, bytes: Buffer.byteLength(f.body) })), prevIsDaily: false, stamp: "20261205-050000" });
  assert.equal(sw.restarted, true);
  assert.deepEqual(Object.keys(listing(join(data, "media"))), ["00-look.mp4", "00a-globe.png", "01-projector-up.mp4", "01-projector-up.mp4.json", "02-temps-in.mp4", "02-temps-in.mp4.json"]);
  assert.deepEqual(Object.keys(listing(join(data, "held/show-prev"))), ["01-sleep.mp4", "01-sleep.mp4.json", "06-return.mp4", "07-other.mp4", "12-old.mp4"]);
  // a staged file missing: nothing moves
  const before = listing(join(data, "media"));
  await assert.rejects(programmeOps(t, go).swap({ files: [{ rel: "03-x.mp4", bytes: 1 }], prevIsDaily: true, stamp: "20261205-050001" }), /held\/show-next\/03-x\.mp4 is missing/);
  assert.deepEqual(listing(join(data, "media")), before);
});

test("programme state and re-use on a stand-in Go: lists two-digit files with sizes, reads the probe, re-uses by size and md5 only", async () => {
  const { data } = goFolder();
  const body = "temps stay hi=81";
  writeFileSync(join(data, "media", "03-temps-stay.mp4"), body);
  writeFileSync(join(data, "media", "03-temps-stay.mp4.json"), "{}");
  writeFileSync(join(data, "media", "00-look.mp4"), "look");
  writeFileSync(join(data, "held/show-prev", "11-mountain-leave.mp4"), "village");
  const t = localTransport();
  const p = programmeOps(t, { data, restart: "true" });
  const s = await p.state({ probe: "03-temps-stay.mp4", looks: true });
  assert.deepEqual(s.files, [{ name: "03-temps-stay.mp4", bytes: body.length }, { name: "03-temps-stay.mp4.json", bytes: 2 }]);
  assert.deepEqual(s.probe, { name: "03-temps-stay.mp4", md5: md5(body) });
  assert.deepEqual(s.looks, [{ name: "00-look.mp4", bytes: 4 }]);
  const r = await p.reuse([
    { rel: "05-temps-stay.mp4", bytes: body.length, md5: md5(body) },
    { rel: "09-mountain-leave.mp4", bytes: 7, md5: md5("village") },
    { rel: "10-other.mp4", bytes: 7, md5: md5("VILLAGE") },
  ]);
  assert.deepEqual(r, [{ rel: "05-temps-stay.mp4", from: "media/03-temps-stay.mp4" }, { rel: "09-mountain-leave.mp4", from: "held/show-prev/11-mountain-leave.mp4" }]);
  const next = listing(join(data, "held/show-next"));
  assert.equal(next[".05-temps-stay.mp4.part"], body);
  assert.equal(next[".09-mountain-leave.mp4.part"], "village");
  assert.ok(!(".10-other.mp4.part" in next));
  assert.throws(() => parseReuse("REUSED 01-a.mp4 media/x\n"), /did not finish/);
});

test("matchesProgramme: names, sizes (or an alternative size) and the probe's md5", () => {
  const record = { kind: "programme", files: [{ name: "01-a.mp4", bytes: 10 }, { name: "01-a.mp4.json", bytes: 38 }, { name: "09-village.mp4", bytes: 50, alt: [70] }], probe: { name: "01-a.mp4", md5: "a".repeat(32) } };
  const state = (v = 50, md = "a".repeat(32)) => ({ files: [{ name: "01-a.mp4", bytes: 10 }, { name: "01-a.mp4.json", bytes: 38 }, { name: "09-village.mp4", bytes: v }], probe: { name: "01-a.mp4", md5: md } });
  assert.equal(matchesProgramme(state(), record), true);
  assert.equal(matchesProgramme(state(70), record), true);
  assert.equal(matchesProgramme(state(60), record), false);
  assert.equal(matchesProgramme(state(50, "b".repeat(32)), record), false);
  assert.equal(matchesProgramme({ ...state(), files: [...state().files, { name: "02-x.mp4", bytes: 1 }] }, record), false);
  assert.equal(matchesProgramme(state(), { ...record, kind: undefined }), false);
  assert.equal(matchesProgramme(null, record), false);
});
