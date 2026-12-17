// The quick-look command, with a fake render and a folder standing in for the Go.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { parseLookCli, lookArgs, runLook, LOOK_NAME } from "../look.mjs";
import { takeDirLock } from "../lib/guard.mjs";
import { goWorld, restarts, tree, md5 } from "./helpers.mjs";

const quiet = () => {};
const OK = () => [];
const showOf = (m) => Object.fromEntries(Object.entries(m).filter(([k]) => /^0[1-6]-/.test(k)));

/** Writes what the loop maker's part mode would: the clip, its sidecar, the report. */
function fakeRender(out, { code = 0 } = {}) {
  const r = async (args) => {
    r.calls.push(args);
    if (code !== 0) return code;
    const get = (k) => args[args.indexOf(k) + 1];
    const name = get("--name");
    const dir = join(out, name);
    mkdirSync(dir, { recursive: true });
    const clip = join(dir, `${name}.mp4`);
    writeFileSync(clip, `a look ${name}`);
    const side = JSON.stringify({ finished: true, repeat: Number(get("--repeat")), wide: 2 }) + "\n";
    writeFileSync(`${clip}.json`, side);
    const part = { path: clip, frames: 60, bytes: 12, md5: md5(`a look ${name}`), sidecarPath: `${clip}.json`, mbitPerSecond: 8, centre: "x.png" };
    writeFileSync(join(dir, `${name}-66v-report.json`), JSON.stringify({ part, timings: { startSeconds: 1, stepSeconds: 0.4, captureSeconds: 0.7, encodeSeconds: 2 } }));
    return 0;
  };
  r.calls = [];
  return r;
}

test("cli: a still at the number turning, held 2 s and repeated to about a minute; a clip likewise", () => {
  const now = new Date(2026, 11, 4, 10, 30, 0);
  const s = parseLookCli(["still"], { now });
  assert.equal(s.part.from, 1000);
  assert.equal(s.part.still, true);
  assert.equal(s.clipSeconds, 2);
  assert.equal(s.repeat, 30);
  assert.equal(s.name, "look-20261204-103000");
  const c = parseLookCli(["clip", "--from", "480", "--to", "630", "--up", "20"], { now });
  assert.equal(c.part.frames, 150);
  assert.equal(c.repeat, 4);
  assert.equal(parseLookCli(["clip", "--from", "0", "--to", "45"], { now }).repeat, 40);
  assert.equal(parseLookCli(["clip", "--from", "0", "--to", "1800", "--no-script", "--page", "weather=1"], { now }).repeat, 1);
  const p = parseLookCli(["still", "--no-script", "--no-cat", "--page", "weather=1&wx=snow"], { now });
  assert.equal(p.scriptPath, null);
  assert.equal(p.part.from, 0);
  assert.deepEqual(parseLookCli(["clear"]), { command: "clear", dryRun: false, renderLock: null });
  for (const bad of [["still", "--from", "1"], ["clip", "--at", "3"], ["clip", "--from", "5"], ["still", "--at", "2000"], ["still", "--up", "0"], ["look"], ["still", "--no-script", "--script", "x.json"]]) {
    assert.throws(() => parseLookCli(bad, { now }), bad.join(" "));
  }
});

test("the loop maker's command: the script's frame or part, H.265 double-wide, quick, the repeat", () => {
  const o = parseLookCli(["still", "--at", "1005", "--page", "hi=81&lo=69&wx=cloudy", "--name", "t", "--out", "/o"]);
  assert.deepEqual(lookArgs(o, "/root"), ["loops/make-loop.mjs", "--name", "t", "--views", "66", "--timeline", o.scriptPath.startsWith("/root") ? "x" : `../${o.scriptPath.slice(1)}`, "--at", "1005", "--hold-seconds", "2", "--page", "hi=81&lo=69&wx=cloudy", "--repeat", "30", "--hevc", "--quick", "--x265-threads", "10,2", "--no-psnr", "--no-live-status", "--out", "/o"]);
  const c = lookArgs(parseLookCli(["clip", "--from", "1", "--to", "91", "--no-script", "--no-cat", "--name", "t"]));
  assert.deepEqual(c.slice(5, 11), ["--action", "none", "--from", "1", "--to", "91"]);
  assert.ok(c.includes("--no-cat"));
});

test("still: rendered under the render lock, put in front as media/00-look.mp4 with one restart; the rest untouched; clear takes it off", async () => {
  const w = goWorld();
  const out = join(w.tmp, "looks");
  const lockPath = join(w.tmp, "locks", "render.lock");
  const render = fakeRender(out);
  let lockedDuringRender = null;
  const wrapped = async (args) => {
    lockedDuringRender = existsSync(lockPath);
    return render(args);
  };
  const before = tree(join(w.data, "media"));
  const said = [];
  const o = parseLookCli(["still", "--name", "look-a", "--out", out]);
  assert.equal(await runLook(o, { ...w, render: wrapped, say: (s) => said.push(s), busy: OK, lockPath, wait: 1 }), 0);
  assert.equal(lockedDuringRender, true);
  assert.equal(existsSync(lockPath), false);
  const m = tree(join(w.data, "media"));
  assert.equal(m[LOOK_NAME], "a look look-a");
  assert.deepEqual(JSON.parse(m[`${LOOK_NAME}.json`]), { finished: true, repeat: 30, wide: 2 });
  assert.deepEqual(showOf(m), showOf(before));
  assert.equal(m["00a-globe.png"], "a picture");
  assert.equal(existsSync(join(w.data, "held", "look-next")), false);
  assert.equal(restarts(w), 1);
  assert.match(said.join("\n"), /total, command to playing/);
  assert.ok(existsSync(join(out, "look-a", "look-a-look.json")));
  // a second look replaces the first, still one restart
  assert.equal(await runLook(parseLookCli(["clip", "--from", "0", "--to", "30", "--name", "look-b", "--out", out]), { ...w, render, say: quiet, busy: OK, lockPath, wait: 1 }), 0);
  assert.equal(tree(join(w.data, "media"))[LOOK_NAME], "a look look-b");
  assert.equal(restarts(w), 2);
  // clear: only the look goes
  assert.equal(await runLook(parseLookCli(["clear"]), { ...w, say: quiet, busy: OK, wait: 1 }), 0);
  assert.deepEqual(tree(join(w.data, "media")), before);
  assert.equal(restarts(w), 3);
  // nothing to clear: no restart
  assert.equal(await runLook(parseLookCli(["clear"]), { ...w, say: quiet, busy: OK, wait: 1 }), 0);
  assert.equal(restarts(w), 3);
});

test("never beside a render: busy or the lock held, nothing is rendered or sent; a failed render sends nothing", async () => {
  const w = goWorld();
  const out = join(w.tmp, "looks");
  const lockPath = join(w.tmp, "locks", "render.lock");
  const render = fakeRender(out);
  const o = parseLookCli(["still", "--name", "look-c", "--out", out]);
  assert.equal(await runLook(o, { ...w, render, say: quiet, busy: () => ["a loop maker is rendering (pid 9)"], lockPath, wait: 1 }), 3);
  const held = takeDirLock(lockPath);
  assert.equal(await runLook(o, { ...w, render, say: quiet, busy: OK, lockPath, wait: 1 }), 3);
  held.release();
  assert.equal(render.calls.length, 0);
  const failing = fakeRender(out, { code: 1 });
  assert.equal(await runLook(o, { ...w, render: failing, say: quiet, busy: OK, lockPath, wait: 1 }), 1);
  assert.equal(existsSync(lockPath), false);
  assert.equal(restarts(w), 0);
  assert.ok(!(LOOK_NAME in tree(join(w.data, "media"))));
  // --mac-only: rendered, nothing sent
  assert.equal(await runLook(parseLookCli(["still", "--mac-only", "--name", "look-d", "--out", out]), { ...w, render, say: quiet, busy: OK, lockPath, wait: 1 }), 0);
  assert.equal(restarts(w), 0);
  assert.equal(readFileSync(join(out, "look-d", "look-d.mp4"), "utf8"), "a look look-d");
});
