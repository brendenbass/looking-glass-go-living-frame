#!/usr/bin/env node
/**
 * The programme's home pictures (PLAN-show-structure.md), checked on the page itself, byte for byte,
 * in the whole quilt (66 views) and in the woven picture for the Go:
 * - Home 1, the empty shelf: the page with no scene settings and the cat hidden, against the
 *   programme's own empty-shelf frames (the projector script before it rises and after it sinks);
 *   and the empty shelf at later scene times (does anything in it move?).
 * - Home 2, the projector ready: every frame where a programme script is at Home 2 (the projector
 *   script's hold, and each hologram script's start, its arrival and its end), against each other.
 * The hologram is drawn from the scripts' own timelines (`setShow`), at the take's scene times.
 *
 * Drives the page as the loop maker does, with the loop maker's own helpers (read-only): its own
 * dev server and headless Chrome, both stopped at the end. It is a render: take the render lock first.
 *
 *   node weather-show/tools/programme-home-check.mjs [--port 5197] [--out <file.json>]
 */
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startChrome, startVite, stopProcess } from "../../loops/lib/procs.mjs";
import { CdpPage } from "../../loops/lib/cdp.mjs";
import { startCollector } from "../../loops/lib/collector.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const PORT = Number(opt("port", "5197"));
const OUT = opt("out", null);
const BASE = "offline=1&cat=ember&views=66&inline=lenticular";
const script = (name) => JSON.parse(readFileSync(join(ROOT, "weather-show", name), "utf8"));

/** Each case: its page settings, its script (or none), and the cycle frames to capture, each named Home 1 or Home 2. */
const CASES = [
  { name: "home1", page: "", script: null, frames: { 0: "home1", 300: "home1", 1000: "home1" } },
  // (450: the middle of Home 2's hold, where the beam's shimmer is half a turn on: the same state, a different picture)
  { name: "projector", file: "programme-projector.json", frames: { 0: "home1", 29: "home1", 44: "home1", 240: "home2", 450: "home2-mid", 660: "home2", 785: "home1", 869: "home1", 870: "home1" } },
  { name: "temps", file: "programme-temps.json", frames: { 0: "home2", 420: "home2", 1260: "home2" } },
  { name: "temps-sway", file: "programme-temps-sway.json", frames: { 0: "home2", 420: "home2", 1260: "home2" } },
  { name: "rain", file: "programme-rain.json", frames: { 0: "home2", 420: "home2", 1260: "home2" } },
  { name: "countdown", file: "programme-countdown.json", frames: { 0: "home2", 420: "home2", 1260: "home2" } },
  // the check can see a difference: the pair, shown
  { name: "temps-shown", file: "programme-temps.json", frames: { 700: "shown" } },
];

const md5 = (b) => createHash("md5").update(b).digest("hex");
/** The woven picture as the loop maker's lossless master holds it: RGB, top row first (its frames' md5 with ffmpeg -f framemd5 -pix_fmt rgb24). */
function topFirstRgb(rgba, w, h) {
  const out = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * w * 4;
    for (let x = 0; x < w; x++) {
      out[(y * w + x) * 3] = rgba[src + x * 4];
      out[(y * w + x) * 3 + 1] = rgba[src + x * 4 + 1];
      out[(y * w + x) * 3 + 2] = rgba[src + x * 4 + 2];
    }
  }
  return out;
}
/** Byte comparison of two RGBA pictures `w` wide (bottom row first); where they differ: the box (pixels, top-first) and, for a quilt, the views. */
function compare(a, b, w = 0, tile = null) {
  let n = 0;
  let max = 0;
  let x0 = Infinity, x1 = -1, y0 = Infinity, y1 = -1;
  const views = new Set();
  const h = w ? a.length / 4 / w : 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d) {
      n++;
      if (d > max) max = d;
      if (w) {
        const p = i >> 2;
        const x = p % w, y = h - 1 - Math.floor(p / w);
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        if (tile) views.add(Math.floor(x / tile.w) + tile.cols * (tile.rows - 1 - Math.floor(y / tile.h)));
      }
    }
  }
  return { identical: n === 0 && a.length === b.length, bytesDiffering: n, maxDiff: max, ...(n && w ? { box: [x0, y0, x1, y1], ...(tile ? { views: [...views].sort((p, q) => p - q) } : {}) } : {}) };
}

const profileDir = mkdtempSync(join(tmpdir(), "programme-home-check-"));
let vite = null;
let chrome = null;
let collector = null;
const log = () => {};
const results = { started: new Date().toISOString(), what: "the programme's home pictures, whole quilt (66 views) and woven picture, byte for byte", cases: {}, comparisons: [] };

try {
  collector = await startCollector({ log });
  vite = await startVite({ livingFrameDir: join(ROOT, "living-frame"), port: PORT, log });
  chrome = await startChrome({ profileDir, log });
  let page = null;
  const shots = {};
  for (const c of CASES) {
    const s = c.file ? script(c.file) : null;
    const settings = s ? s.page : c.page;
    const url = `${vite.url}?${BASE}${settings ? `&${settings}` : ""}`;
    if (!page) page = await CdpPage.open(chrome.cdp, url);
    else await page.send("Page.navigate", { url });
    await new Promise((r) => setTimeout(r, 300));
    for (let i = 0; ; i++) {
      if (await page.evaluate("!!(window.__frame && window.__frame.offline)").catch(() => false)) break;
      if (i > 600) throw new Error(`${c.name}: the page did not start`);
      await new Promise((r) => setTimeout(r, 100));
    }
    const info = await page.call("ready", 60_000);
    if (info.warnings.length) throw new Error(`${c.name}: the page refused ${info.warnings.join("; ")}`);
    await page.call("setCatShown", false);
    await page.call("resetCat");
    if (s) await page.call("setShow", { timeline: { fps: s.fps, cycleFrames: s.cycleFrames, hologram: s.hologram } });
    await page.call("enter");
    // the first picture after entering the session differs from later ones (LESSONS.md): throw it away
    let want = collector.expect(`${c.name}-warm`, ["quilt", "canvas"]);
    await page.call("capture", { url: collector.url, tag: `${c.name}-warm`, quilt: true, canvas: true });
    await want;
    results.cases[c.name] = { url, frames: {} };
    // the take's clock: the script's unfilmed cycles first, then the filmed cycle's frame
    const first = s ? (s.prerollCycles ?? 1) * s.cycleFrames : 0;
    for (const [f, kind] of Object.entries(c.frames)) {
      const k = first + Number(f);
      await page.call("step", { frameMs: (k * 1000) / 30, toStep: 2 * k, play: null });
      const tag = `${c.name}-f${f}`;
      want = collector.expect(tag, ["quilt", "canvas"]);
      await page.call("capture", { url: collector.url, tag, quilt: true, canvas: true });
      const got = await want;
      const shot = { quilt: Buffer.from(got.quilt.data), canvas: Buffer.from(got.canvas.data), kind };
      shots[tag] = shot;
      results.cases[c.name].frames[f] = { kind, quiltMd5: md5(shot.quilt), canvasMd5: md5(shot.canvas), wovenRgbMd5: md5(topFirstRgb(shot.canvas, got.canvas.width, got.canvas.height)), quilt: `${got.quilt.width}x${got.quilt.height}`, canvas: `${got.canvas.width}x${got.canvas.height}` };
      console.log(`${tag} (${kind}): quilt ${md5(shot.quilt)} canvas ${md5(shot.canvas)}`);
    }
    await page.call("exit");
  }
  const cmp = (a, b, what) => {
    const r = { a, b, what, quilt: compare(shots[a].quilt, shots[b].quilt, 4092, { w: 372, h: 682, cols: 11, rows: 6 }), canvas: compare(shots[a].canvas, shots[b].canvas, 1440) };
    results.comparisons.push(r);
    console.log(`${a} vs ${b}: quilt ${r.quilt.identical ? "identical" : `${r.quilt.bytesDiffering} bytes differ (max ${r.quilt.maxDiff})`}, woven ${r.canvas.identical ? "identical" : `${r.canvas.bytesDiffering} bytes differ (max ${r.canvas.maxDiff})`}${r.quilt.views ? `; quilt box ${r.quilt.box}, views ${r.quilt.views.length}: ${r.quilt.views.slice(0, 12).join(",")}` : ""}${r.canvas.box ? `; woven box ${r.canvas.box}` : ""}`);
    return r;
  };
  const tags = Object.keys(shots);
  const home1 = tags.filter((t) => shots[t].kind === "home1" && t !== "home1-f0");
  const home2 = tags.filter((t) => shots[t].kind === "home2" && t !== "projector-f240");
  for (const t of home1) cmp("home1-f0", t, "Home 1: the empty shelf");
  for (const t of home2) cmp("projector-f240", t, "Home 2: the projector ready");
  cmp("projector-f240", "temps-shown-f700", "Home 2 against the pair shown (must differ)");
  cmp("projector-f240", "projector-f450", "Home 2 against the middle of its hold, the shimmer half a turn on (must differ: the beam moves)");
  cmp("home1-f0", "projector-f240", "Home 1 against Home 2 (must differ)");
  const same = (r) => r.quilt.identical && r.canvas.identical;
  results.home1 = { frames: home1.length + 1, identical: results.comparisons.filter((r) => r.what.startsWith("Home 1:")).every(same) };
  results.home2 = { frames: home2.length + 1, identical: results.comparisons.filter((r) => r.what.startsWith("Home 2:")).every(same) };
  results.checksSeeDifferences = results.comparisons.filter((r) => r.what.includes("must differ")).every((r) => !same(r));
  // the snow globe's Home 1, if its check has been run (loops/out/snow-globe/home1-check.json)
  const other = opt("against", join(ROOT, "loops/out/snow-globe/home1-check.json"));
  try {
    const g = JSON.parse(readFileSync(other, "utf8")).cases?.home1?.frames?.["0"];
    const mine = results.cases.home1.frames["0"];
    if (g) results.againstSnowGlobe = { file: other, quiltSame: g.quiltMd5 === mine.quiltMd5, wovenSame: g.canvasMd5 === mine.canvasMd5 };
  } catch {
    results.againstSnowGlobe = null;
  }
  results.finished = new Date().toISOString();
  console.log(`Home 1: ${results.home1.frames} pictures, all identical: ${results.home1.identical}; Home 2: ${results.home2.frames} pictures, all identical: ${results.home2.identical}; the check sees differences: ${results.checksSeeDifferences}`);
  if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 2) + "\n");
} finally {
  if (chrome) await stopProcess(chrome.proc).catch(() => {});
  if (vite) await stopProcess(vite.proc).catch(() => {});
  if (collector) await collector.close().catch(() => {});
  rmSync(profileDir, { recursive: true, force: true });
}
