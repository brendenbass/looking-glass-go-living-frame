import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { renderArgs, renderName, checkManifest, pruneRenders } from "../lib/render.mjs";
import { PATHS, ROOT, CLIP_FORMAT } from "../lib/config.mjs";
import { TIMELINE, fakeRender, md5 } from "./helpers.mjs";

test("the loop maker's command: the timeline, the day's page, double-wide by default", () => {
  const args = renderArgs({ root: ROOT, makeLoop: PATHS.makeLoop, name: "daily-20261202-050001", timeline: PATHS.timeline, page: "hi=76&lo=52&wx=clear", out: PATHS.renders });
  assert.deepEqual(args, ["loops/make-loop.mjs", "--name", "daily-20261202-050001", "--views", "66", "--timeline", "weather-show/show-timeline.json", "--page", "hi=76&lo=52&wx=clear", "--out", "weather-show/daily/renders", "--hevc", "--no-psnr", "--no-live-status"]);
  assert.ok(!args.includes("--no-wide"));
});

test("render names are valid loop maker names", () => {
  const n = renderName(new Date(2026, 11, 2, 5, 0, 3));
  assert.equal(n, "daily-20261202-050003");
  assert.match(n, /^[A-Za-z0-9][A-Za-z0-9_-]{0,63}$/);
});

async function rendered(opts = {}) {
  const root = mkdtempSync(join(tmpdir(), "weather-daily-render-"));
  const r = fakeRender({}, opts);
  const name = "daily-20261202-050001";
  await r({ args: ["x", "--name", name, "--page", "hi=76&lo=52&wx=clear", "--out", "renders"], cwd: root });
  return { dir: join(root, "renders", name), name };
}

const want = { hi: 76, lo: 52, wx: "clear" };

test("a good render passes the manifest check and gives the files to copy", async () => {
  const { dir, name } = await rendered();
  const r = await checkManifest({ dir, name, timeline: TIMELINE, want, format: CLIP_FORMAT });
  assert.deepEqual(r.clips.map((c) => c.name), TIMELINE.clips.map((c) => `${c.name}.mp4`));
  const c = r.clips[3];
  assert.equal(c.md5, md5(readFileSync(c.path)));
  assert.equal(c.sidecarMd5, md5(readFileSync(c.sidecarPath)));
  assert.equal(JSON.parse(readFileSync(c.sidecarPath, "utf8")).repeat, TIMELINE.clips[3].repeat);
});

test("the manifest check refuses what does not match", async () => {
  const cases = [
    [(m) => (m.page = m.page.replace("hi=76", "hi=77")), /page has hi=77, wanted 76/],
    [(m) => m.clips.pop(), /manifest clips/],
    [(m) => (m.clips[1].width = 1472), /1472x2560, wanted 2880x2560/],
    [(m) => (m.clips[1].sidecar = { finished: true, repeat: 1 }), /sidecar/],
    [(m) => (m.clips[0].repeat = 9), /repeat 9/],
    [(m) => (m.clips[2].frames = 1), /1 frames/],
    [(m) => (m.clips[2].md5 = "0".repeat(32)), /md5/],
    [(m) => (m.clips[2].bytes += 1), /bytes, the manifest says/],
    [(m) => (m.fps = 24), /fps/],
  ];
  for (const [change, error] of cases) {
    const { dir, name } = await rendered();
    const p = join(dir, `${name}-manifest.json`);
    const m = JSON.parse(readFileSync(p, "utf8"));
    change(m);
    writeFileSync(p, JSON.stringify(m));
    await assert.rejects(checkManifest({ dir, name, timeline: TIMELINE, want, format: CLIP_FORMAT }), error);
  }
  const { dir, name } = await rendered();
  writeFileSync(join(dir, "04-weather.mp4.json"), `{"finished":true,"repeat":7,"wide":2}\n`);
  await assert.rejects(checkManifest({ dir, name, timeline: TIMELINE, want, format: CLIP_FORMAT }), /04-weather\.mp4\.json holds/);
  await assert.rejects(checkManifest({ dir: join(dir, "nope"), name, timeline: TIMELINE, want, format: CLIP_FORMAT }), /no manifest/);
});

test("old renders are pruned, newest kept, other folders left alone", () => {
  const dir = mkdtempSync(join(tmpdir(), "weather-daily-prune-"));
  for (const n of ["daily-20261201-050000", "daily-20261202-050000", "daily-20261203-050000", "daily-20261204-050000", "keep-me"]) mkdirSync(join(dir, n));
  assert.deepEqual(pruneRenders(dir, 3), ["daily-20261201-050000"]);
  assert.ok(existsSync(join(dir, "keep-me")));
  assert.ok(existsSync(join(dir, "daily-20261204-050000")));
  assert.deepEqual(pruneRenders(join(dir, "missing"), 3), []);
});
