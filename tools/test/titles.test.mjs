// Titles for Apple Home's list (held/names.json, PLAN-home-player.md): written by `go.mjs put
// --title` and `look.mjs still|clip --title`, carried by aside and back, taken out when the file
// leaves media/. The tools' real scripts run by bash (and python3) on the Mac against a folder
// standing in for the Go.
import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import * as T from "../lib/goTools.mjs";
import * as ops from "../lib/ops.mjs";
import { parseGoCli, runGo, titlesFor } from "../go.mjs";
import { parseLookCli, runLook } from "../look.mjs";
import { GO } from "../../weather-show/daily/lib/config.mjs";
import { goWorld, restarts, tree, withPath, fakeBin, md5 } from "./helpers.mjs";

const quiet = () => {};
const OK = () => [];
const namesOf = (w) => {
  const p = join(w.data, "held", "names.json");
  return existsSync(p) ? JSON.parse(readFileSync(p, "utf8")) : null;
};
function macFiles(w, names) {
  const src = join(w.tmp, "mac");
  mkdirSync(src, { recursive: true });
  for (const n of names) {
    writeFileSync(join(src, n), `clip ${n}`);
    writeFileSync(join(src, `${n}.json`), `{"finished":true,"repeat":1,"wide":2}\n`);
  }
  return names.map((n) => join(src, n));
}
const put = (w, args, said = []) => runGo(parseGoCli(["put", ...args]), { ...w, say: (s) => said.push(s), busy: OK, wait: 1 });

test("put --title: one title for every file put (one view's clips), or one per file in order; the key is the name without .mp4", async () => {
  const w = goWorld();
  const said = [];
  assert.equal(await put(w, [...macFiles(w, ["00e-globe-arrive.mp4", "00e-globe-stay.mp4"]), "--title", "Snow globe, inside"], said), 0);
  assert.deepEqual(namesOf(w), { version: 1, titles: { "00e-globe-arrive": "Snow globe, inside", "00e-globe-stay": "Snow globe, inside" } });
  assert.match(said.join("\n"), /In Apple Home's list, 00e-globe-arrive is called "Snow globe, inside" \(Home shows it as "Snow globe inside"\)/);
  assert.equal(await put(w, [...macFiles(w, ["00f-mary.mp4", "00g-joseph.mp4"]), "--title", "Mary", "--title", "Joseph"]), 0);
  assert.deepEqual(namesOf(w).titles, { "00e-globe-arrive": "Snow globe, inside", "00e-globe-stay": "Snow globe, inside", "00f-mary": "Mary", "00g-joseph": "Joseph" });
  assert.equal(restarts(w), 2);
  // the file on disk is whole JSON, written by rename (no temp file left behind)
  assert.deepEqual(Object.keys(tree(join(w.data, "held"))).filter((n) => n.includes("names")), ["names.json"]);
});

test("put --title refusals: wrong count, with --to, a title Home cannot show, without put; nothing sent", async () => {
  const w = goWorld();
  const files = macFiles(w, ["00f-a.mp4", "00g-b.mp4", "00h-c.mp4"]);
  await assert.rejects(put(w, [...files, "--title", "A", "--title", "B"]), /one for all 3 files, or one per file/);
  assert.throws(() => parseGoCli(["put", files[0], "--to", "held/x", "--title", "A"]), /not --to/);
  assert.throws(() => parseGoCli(["put", files[0], "--title", "🎄"]), /Home could show nothing/);
  assert.throws(() => parseGoCli(["put", files[0], "--title", "a\nb"]), /bad title/);
  assert.throws(() => parseGoCli(["status", "--title", "A"]), /goes with put/);
  assert.equal(restarts(w), 0);
  assert.equal(namesOf(w), null);
  assert.deepEqual(titlesFor([{ name: "a.mp4" }, { name: "a.mp4.json" }], []), null);
  assert.deepEqual(titlesFor([{ name: "a.mp4" }, { name: "a.mp4.json" }, { name: "b.png" }], ["X"]), { a: "X", b: "X" });
});

test("a file put without --title loses an old title; titles of files gone from media/ are taken out at every write", async () => {
  const w = goWorld();
  writeFileSync(join(w.data, "held", "names.json"), JSON.stringify({ version: 1, titles: { "00f-old": "Old one", "00a-globe": "Globe", "00-look": "Last week's look" } }));
  assert.equal(await put(w, macFiles(w, ["00f-old.mp4"])), 0);
  // 00f-old was put again without a title; 00-look is not in media/; 00a-globe (a picture) is.
  assert.deepEqual(namesOf(w), { version: 1, titles: { "00a-globe": "Globe" } });
  // a damaged file counts as empty
  writeFileSync(join(w.data, "held", "names.json"), "{damaged");
  assert.equal(await put(w, [...macFiles(w, ["00g-new.mp4"]), "--title", "New"]), 0);
  assert.deepEqual(namesOf(w), { version: 1, titles: { "00g-new": "New" } });
});

test("aside keeps the titles in the set-aside folder; back brings them home; the folder goes", async () => {
  const w = goWorld();
  assert.equal(await put(w, [...macFiles(w, ["00b-mary-blender.mp4", "00c-mary-meshy.mp4"]), "--title", "Mary, Blender", "--title", "Mary, Meshy"]), 0);
  assert.equal(await runGo(parseGoCli(["aside", "00b-*", "00c-*", "--as", "looks"]), { ...w, say: quiet, busy: OK, wait: 1 }), 0);
  assert.equal(namesOf(w), null);
  assert.deepEqual(JSON.parse(readFileSync(join(w.data, "held", "aside-looks", ".names.json"), "utf8")).titles, { "00b-mary-blender": "Mary, Blender", "00c-mary-meshy": "Mary, Meshy" });
  assert.equal(await runGo(parseGoCli(["back", "looks"]), { ...w, say: quiet, busy: OK, wait: 1 }), 0);
  assert.deepEqual(namesOf(w).titles, { "00b-mary-blender": "Mary, Blender", "00c-mary-meshy": "Mary, Meshy" });
  assert.equal(existsSync(join(w.data, "held", "aside-looks")), false);
});

test("look --title: the look's title; the next look without one is plain Look again; clear takes it out", async () => {
  const w = goWorld();
  const out = join(w.tmp, "looks");
  const render = async (args) => {
    const get = (k) => args[args.indexOf(k) + 1];
    const name = get("--name");
    const dir = join(out, name);
    mkdirSync(dir, { recursive: true });
    const clip = join(dir, `${name}.mp4`);
    writeFileSync(clip, `a look ${name}`);
    writeFileSync(`${clip}.json`, JSON.stringify({ finished: true, repeat: Number(get("--repeat")), wide: 2 }) + "\n");
    const part = { path: clip, frames: 60, bytes: 12, md5: md5(`a look ${name}`), sidecarPath: `${clip}.json`, mbitPerSecond: 8, centre: "x.png" };
    writeFileSync(join(dir, `${name}-66v-report.json`), JSON.stringify({ part, timings: {} }));
    return 0;
  };
  const deps = { ...w, render, say: quiet, busy: OK, lockPath: join(w.tmp, "lock"), wait: 1 };
  assert.equal(await runLook(parseLookCli(["still", "--name", "a", "--out", out, "--title", "Countdown, deeper"]), deps), 0);
  assert.deepEqual(namesOf(w).titles, { "00-look": "Countdown, deeper" });
  assert.equal(await runLook(parseLookCli(["still", "--name", "b", "--out", out]), deps), 0);
  assert.equal(namesOf(w), null);
  assert.equal(await runLook(parseLookCli(["still", "--name", "c", "--out", out, "--title", "Nativity deeper"]), deps), 0);
  assert.equal(await runLook(parseLookCli(["clear"]), deps), 0);
  assert.equal(namesOf(w), null);
  assert.throws(() => parseLookCli(["clear", "--title", "x"]), /goes with still or clip/);
  assert.equal(parseLookCli(["still"]).title, null);
});

test("titles are optional: without python3 (or if it fails) the put goes on and says so", async () => {
  const w = goWorld();
  const bin = fakeBin(join(w.tmp, "bin"), { python3: "exit 1" });
  const said = [];
  const code = await runGo(parseGoCli(["put", ...macFiles(w, ["00f-a.mp4"]), "--title", "A"]), { ...w, transport: withPath(w.transport, bin), say: (s) => said.push(s), busy: OK, wait: 1 });
  assert.equal(code, 0);
  assert.equal(tree(join(w.data, "media"))["00f-a.mp4"], "clip 00f-a.mp4");
  assert.equal(restarts(w), 1);
  assert.match(said.join("\n"), /the titles were not written \(python3 failed\)/);
});

test("the scripts with titles: valid bash; titles reach python as one quoted word, never as code; the daily job's swap never touches names.json", () => {
  const evil = `x'; touch /tmp/pwned-by-title; echo '`;
  const s = T.putScript({ data: GO.data, stage: "held/put-next", files: [{ name: "00f-a.mp4", md5: "a".repeat(32) }], toMedia: true, restart: GO.restart, titles: { "00f-a": evil } });
  execFileSync("/bin/bash", ["-n"], { input: s });
  assert.ok(s.includes(`"$H/names.json"`));
  assert.throws(() => T.putScript({ data: GO.data, stage: "held/put-next", files: [{ name: "00f-a.mp4", md5: "a".repeat(32) }], toMedia: true, restart: GO.restart, titles: { other: "X" } }), /not put/);
  assert.throws(() => T.putScript({ data: GO.data, stage: "held/x", files: [{ name: "a.mp4", md5: "a".repeat(32) }], toMedia: false, restart: GO.restart, titles: {} }), /media/);
  for (const sc of [T.lookClearScript({ data: GO.data, restart: GO.restart }), T.asideScript({ data: GO.data, label: "x", names: ["00a-a.mp4"], restart: GO.restart }), T.backScript({ data: GO.data, label: "x", restart: GO.restart })]) execFileSync("/bin/bash", ["-n"], { input: sc });
  assert.equal(T.titleKey("00-look.mp4"), "00-look");
  assert.equal(T.titleKey("00a-globe.PNG"), "00a-globe");
  assert.deepEqual(T.parseNames("NAMES-OK 3\n"), { ok: true, titles: 3 });
  assert.deepEqual(T.parseNames("NAMES-SKIPPED no python3\n"), { ok: false, why: "no python3" });
  const daily = readFileSync(new URL("../../weather-show/daily/lib/go.mjs", import.meta.url), "utf8") + readFileSync(new URL("../../weather-show/daily/lib/programme-go.mjs", import.meta.url), "utf8");
  assert.ok(!daily.includes("names.json"));
});

test("an evil title is stored as text and runs nothing", async () => {
  const w = goWorld();
  const evil = `x'; touch ${join(w.tmp, "pwned")}; echo '`;
  assert.equal(await put(w, [...macFiles(w, ["00f-a.mp4"]), "--title", `A ${evil}`]), 0);
  assert.equal(existsSync(join(w.tmp, "pwned")), false);
  assert.equal(namesOf(w).titles["00f-a"], `A ${evil}`);
});
