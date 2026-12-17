// The toolbox with the morning programme in media/ (two-digit names 01 to 99, PLAN-morning-programme.md
// part B): status says rightly whether media/ is what the job last pushed (clips and sidecars, either
// kind of show), put refuses every show name, aside and back take a whole programme.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as T from "../lib/goTools.mjs";
import * as ops from "../lib/ops.mjs";
import { parseGoCli, runGo } from "../go.mjs";
import { goWorld, restarts, tree, SHOW } from "./helpers.mjs";

const OK = () => [];
const SIDECAR = `{"finished":true,"repeat":1,"wide":2}\n`;
const PROGRAMME = ["01-projector-up.mp4", "02-temps-in.mp4", "03-temps-stay.mp4", "04-temps-out.mp4", "05-projector-down.mp4", "06-mountain-arrive.mp4", "07-mountain-stay.mp4", "08-mountain-leave.mp4", "09-x.mp4", "10-y.mp4", "11-z.mp4", "12-w.mp4"];

/** A stand-in Go with a programme in media/ in place of the cat show; its record as the job writes it. */
function programmeWorld() {
  const w = goWorld();
  for (const n of SHOW) {
    rmSync(join(w.data, "media", n));
    rmSync(join(w.data, "media", `${n}.json`));
  }
  const files = [];
  for (const n of PROGRAMME) {
    writeFileSync(join(w.data, "media", n), `programme ${n}`);
    writeFileSync(join(w.data, "media", `${n}.json`), SIDECAR);
    files.push({ name: n, bytes: `programme ${n}`.length, md5: "a".repeat(32) }, { name: `${n}.json`, bytes: SIDECAR.length, md5: "b".repeat(32) });
  }
  const record = { kind: "programme", pushedAt: "2026-12-05T10:20:00.000Z", day: { hi: 81, lo: 69, wx: "clear", rain: 40, today: "2026-12-05" }, files, leftOut: ["countdown: switched off"] };
  return { ...w, record };
}

const said = () => {
  const lines = [];
  const say = (s) => lines.push(s);
  say.lines = lines;
  return say;
};

test("status with a programme: every two-digit file is the day's show, and it is as the job pushed it (clips and sidecars counted alike)", async () => {
  const w = programmeWorld();
  const say = said();
  assert.equal(await runGo(parseGoCli(["status"]), { ...w, say, record: w.record }), 0);
  assert.ok(say.lines.includes("the day's show: as the daily job last pushed it: the programme of 2026-12-05 (hi 81 lo 69 clear, rain 40 %; 12 clips; left out: countdown: switched off), pushed 2026-12-05T10:20:00.000Z"), say.lines.join("\n"));
  assert.ok(say.lines.some((l) => /^ {2}12-w\.mp4 .*\{"finished":true,"repeat":1,"wide":2\}$/.test(l)));
  assert.ok(say.lines.some((l) => /^ {2}00a-globe\.png .*\(not the day's show\)$/.test(l)));
  // a sidecar changed on the Go (another size): not what was pushed
  writeFileSync(join(w.data, "media", "07-mountain-stay.mp4.json"), `{"finished":true,"repeat":12,"wide":2}\n`);
  const s2 = said();
  await runGo(parseGoCli(["status"]), { ...w, say: s2, record: w.record });
  assert.ok(s2.lines.some((l) => l.startsWith("the day's show: NOT what the daily job last pushed: the programme of 2026-12-05")));
  // a village clip in its other version (alt size) is still the push
  const rec = structuredClone(w.record);
  writeFileSync(join(w.data, "media", "07-mountain-stay.mp4.json"), SIDECAR);
  writeFileSync(join(w.data, "media", "06-mountain-arrive.mp4"), "the day version, longer");
  rec.files.find((f) => f.name === "06-mountain-arrive.mp4").alt = ["the day version, longer".length];
  const s3 = said();
  await runGo(parseGoCli(["status"]), { ...w, say: s3, record: rec });
  assert.ok(s3.lines.some((l) => l.startsWith("the day's show: as the daily job last pushed it")));
});

test("status with the cat show: its 12 files (clips and sidecars) against the record's 12, as the cat job checks them", async () => {
  const w = goWorld();
  const files = SHOW.flatMap((n) => [{ name: n, bytes: `show ${n}`.length }, { name: `${n}.json`, bytes: SIDECAR.length }]);
  const record = { pushedAt: "2026-12-04T10:20:00.000Z", hi: 76, lo: 52, wx: "clear", files };
  const say = said();
  await runGo(parseGoCli(["status"]), { ...w, say, record });
  assert.ok(say.lines.includes("the day's show: as the daily job last pushed it: the cat show (hi 76 lo 52 clear), pushed 2026-12-04T10:20:00.000Z"), say.lines.join("\n"));
  // a hand-put 07 beside the cat show does not change the cat job's answer
  writeFileSync(join(w.data, "media", "07-extra.mp4"), "x");
  const s = await ops.status(w);
  assert.equal(T.asPushed(s, record), true);
  // but a changed clip does
  writeFileSync(join(w.data, "media", "03-digits-on.mp4"), "changed");
  assert.equal(T.asPushed(await ops.status(w), record), false);
  assert.equal(T.asPushed(s, null), null);
  // no record: no line
  const s2 = said();
  await runGo(parseGoCli(["status"]), { ...w, say: s2, record: null });
  assert.ok(!s2.lines.some((l) => l.startsWith("the day's show:")));
});

test("put refuses every show name (01 to 99) and the look's in media/, before anything is sent", async () => {
  const w = programmeWorld();
  const src = join(w.tmp, "mac");
  mkdirSync(src);
  for (const n of ["07-test.mp4", "13-extra.mp4", "99-x.mp4", "00-look.mp4"]) {
    writeFileSync(join(src, n), "x");
    await assert.rejects(runGo(parseGoCli(["put", join(src, n)]), { ...w, say: () => {}, busy: OK, wait: 1 }), /two-digit names \(01-\* to 99-\*\) are the daily job's/);
  }
  assert.equal(restarts(w), 0);
  // a hand-made name still goes in
  writeFileSync(join(src, "00b-note.png"), "a note");
  assert.equal(await runGo(parseGoCli(["put", join(src, "00b-note.png")]), { ...w, say: () => {}, busy: OK, wait: 1 }), 0);
  assert.equal(tree(join(w.data, "media"))["00b-note.png"], "a note");
  for (const ok of ["00a-globe.png", "00-look.mp4", "100-x.mp4", "a-07.mp4"]) assert.equal(T.SHOW_FILE.test(ok), false, ok);
  for (const show of ["01-sleep.mp4", "07-mountain-stay.mp4", "14-mountain-leave.mp4.json", "99-x.mp4"]) assert.equal(T.SHOW_FILE.test(show), true, show);
});

test("aside and back with a programme: the whole programme (every two-digit name and sidecar) goes and comes back; the hand-made files stay", async () => {
  const w = programmeWorld();
  const all = tree(join(w.data, "media"));
  assert.equal(await runGo(parseGoCli(["aside", "--as", "programme"]), { ...w, say: () => {}, busy: OK, wait: 1 }), 0);
  assert.deepEqual(Object.keys(tree(join(w.data, "media"))).sort(), ["00a-globe.png", "00a-globe.png.json"]);
  assert.equal(readdirSync(join(w.data, "held", "aside-programme")).length, 2 * PROGRAMME.length);
  assert.equal(await runGo(parseGoCli(["back", "programme"]), { ...w, say: () => {}, busy: OK, wait: 1 }), 0);
  assert.deepEqual(tree(join(w.data, "media")), all);
  assert.equal(restarts(w), 2);
  // one view's clips by a pattern
  assert.equal(await runGo(parseGoCli(["aside", "--as", "village", "0?-mountain-*"]), { ...w, say: () => {}, busy: OK, wait: 1 }), 0);
  assert.deepEqual(readdirSync(join(w.data, "held", "aside-village")).sort(), ["06-mountain-arrive.mp4", "06-mountain-arrive.mp4.json", "07-mountain-stay.mp4", "07-mountain-stay.mp4.json", "08-mountain-leave.mp4", "08-mountain-leave.mp4.json"]);
});
