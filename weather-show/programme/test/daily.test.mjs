// What the daily job needs from the assembling tool (PLAN-morning-programme.md part B): a scene's
// clips checked before they are used, the day's fingerprint, and the tool's dry run with --plan.
// Nothing here films: the one run of the real tool is a dry run with an empty store.

import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { CLIP_FORMAT, fingerprintOf, sceneProblem } from "../lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const TOOL = join(HERE, "../assemble.mjs");
const sha256 = (s) => createHash("sha256").update(s).digest("hex");

const clip = (o = {}) => ({ name: "01-mountain-night-arrive.mp4", bytes: 1000, mtimeMs: 1, sidecar: { finished: true, repeat: 1, wide: 2 }, repeat: 1, probe: { width: 2880, height: 2560, codec: "hevc", pixFmt: "yuv420p" }, ...o });

test("sceneProblem: a scene plays only if every clip is a finished double-wide H.265 clip with its sidecar", () => {
  assert.equal(sceneProblem([clip(), clip({ name: "02-x.mp4", repeat: 4, sidecar: { finished: true, repeat: 4, wide: 2 } })]), null);
  assert.match(sceneProblem([]), /no finished clips/);
  assert.match(sceneProblem([clip({ bytes: 0 })]), /is empty/);
  assert.match(sceneProblem([clip({ sidecar: null })]), /sidecar .* is missing or not JSON/);
  assert.match(sceneProblem([clip({ sidecar: { finished: false, repeat: 1, wide: 2 } })]), /not a finished double-wide clip's/);
  assert.match(sceneProblem([clip({ sidecar: { finished: true, repeat: 0, wide: 2 } })]), /not a finished double-wide clip's/);
  assert.match(sceneProblem([clip({ sidecar: { finished: true, repeat: 1, wide: 1 } })]), /not a finished double-wide clip's/);
  assert.match(sceneProblem([clip({ probe: null })]), /ffprobe could not read it/);
  assert.match(sceneProblem([clip({ probe: { width: 1440, height: 2560, codec: "hevc", pixFmt: "yuv420p" } })]), /1440x2560 hevc yuv420p, not 2880x2560/);
  assert.match(sceneProblem([clip({ probe: { width: 2880, height: 2560, codec: "h264", pixFmt: "yuv420p" } })]), /h264/);
  assert.deepEqual(CLIP_FORMAT, { width: 2880, height: 2560, codec: "hevc", pixFmt: "yuv420p", wide: 2 });
});

test("fingerprintOf: the same views, takes and scene clips give the same hash; any change gives another", () => {
  const base = { views: [{ id: "temps", page: "hi=81", stay: 2 }, { id: "mountain" }], takes: [{ id: "temps", key: "k1", extra: "ignored" }], scenes: [{ id: "mountain", clips: [clip()] }] };
  const f = fingerprintOf(base, sha256);
  assert.match(f, /^[0-9a-f]{64}$/);
  assert.equal(fingerprintOf(structuredClone(base), sha256), f);
  assert.equal(fingerprintOf({ ...base, takes: [{ id: "temps", key: "k1", inStore: true }] }, sha256), f); // the store's state is not the programme
  for (const changed of [
    { ...base, views: [{ id: "temps", page: "hi=82", stay: 2 }, { id: "mountain" }] },
    { ...base, views: [{ id: "temps", page: "hi=81", stay: 3 }, { id: "mountain" }] },
    { ...base, takes: [{ id: "temps", key: "k2" }] },
    { ...base, scenes: [{ id: "mountain", clips: [clip({ bytes: 1001 })] }] },
    { ...base, scenes: [{ id: "mountain", clips: [clip({ mtimeMs: 2 })] }] },
    { ...base, scenes: [{ id: "mountain", clips: [clip({ repeat: 2 })] }] },
    { ...base, scenes: [] },
  ]) assert.notEqual(fingerprintOf(changed, sha256), f);
});

test("the assembling tool's dry run with --plan: writes the plan (views, takes, codeHash, fingerprint) and films nothing", () => {
  const tmp = mkdtempSync(join(tmpdir(), "assemble-plan-test-"));
  const plan = join(tmp, "plan.json");
  const store = join(tmp, "store");
  const r = spawnSync(process.execPath, [TOOL, "--hi", "81", "--lo", "69", "--wx", "clear", "--rain", "40", "--today", "2026-12-04", "--store", store, "--lock", join(tmp, "lock"), "--dry-run", "--plan", plan], { encoding: "utf8", timeout: 60_000 });
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /dry run: 0 of \d+ takes in the store/);
  const p = JSON.parse(readFileSync(plan, "utf8"));
  assert.deepEqual(p.day, { hi: 81, lo: 69, wx: "clear", rain: 40, today: "2026-12-04" });
  assert.match(p.codeHash, /^[0-9a-f]{64}$/);
  assert.match(p.fingerprint, /^[0-9a-f]{64}$/);
  assert.ok(p.takes.length >= 2);
  assert.ok(p.takes.every((t) => t.inStore === false && /^[0-9a-f]{12}$/.test(t.key)));
  assert.ok(p.views.some((v) => v.id === "temps"));
  assert.ok(Array.isArray(p.leftOut) && Array.isArray(p.scenes));
  assert.ok(!existsSync(store)); // nothing filmed, nothing stored
  assert.ok(!existsSync(join(tmp, "lock")));
  // the same day gives the same fingerprint; another day another
  const again = spawnSync(process.execPath, [TOOL, "--hi", "81", "--lo", "69", "--wx", "clear", "--rain", "40", "--today", "2026-12-04", "--store", store, "--dry-run", "--plan", join(tmp, "plan2.json")], { encoding: "utf8", timeout: 60_000 });
  assert.equal(again.status, 0);
  assert.equal(JSON.parse(readFileSync(join(tmp, "plan2.json"), "utf8")).fingerprint, p.fingerprint);
  const other = spawnSync(process.execPath, [TOOL, "--hi", "82", "--lo", "69", "--wx", "clear", "--rain", "40", "--today", "2026-12-04", "--store", store, "--dry-run", "--plan", join(tmp, "plan3.json")], { encoding: "utf8", timeout: 60_000 });
  assert.notEqual(JSON.parse(readFileSync(join(tmp, "plan3.json"), "utf8")).fingerprint, p.fingerprint);
});

test("the assembling tool refuses --plan without --dry-run, a store size of 0 and a real run without --out (before filming anything)", () => {
  const tmp = mkdtempSync(join(tmpdir(), "assemble-args-test-"));
  const day = ["--hi", "81", "--lo", "69", "--wx", "clear", "--rain", "40", "--today", "2026-12-04", "--store", join(tmp, "store")];
  const run = (more) => spawnSync(process.execPath, [TOOL, ...day, ...more], { encoding: "utf8", timeout: 60_000 });
  const a = run(["--out", join(tmp, "out"), "--plan", join(tmp, "p.json")]);
  assert.notEqual(a.status, 0);
  assert.match(a.stderr, /--plan goes with --dry-run/);
  const b = run(["--dry-run", "--store-max-gb", "0"]);
  assert.notEqual(b.status, 0);
  assert.match(b.stderr, /--store-max-gb must be a number of GB above 0/);
  const c = run([]);
  assert.notEqual(c.status, 0);
  assert.match(c.stderr, /--out <folder> is needed/);
  assert.ok(!existsSync(join(tmp, "store")) && !existsSync(join(tmp, "out")));
});
