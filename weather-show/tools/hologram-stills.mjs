#!/usr/bin/env node
/**
 * Stills of the programme's views on the page itself, and their md5s (PLAN-countdown.md, 6 Dec):
 * single views out of the quilt (66 views; view 0 and 65 are the outermost, 33 the centre) and the
 * woven picture for the Go, at chosen frames of a script's cycle, as the take films them (the
 * script's unfilmed cycles first, the cat hidden). Two uses:
 *  - to look at a view before anything is filmed (one still before a pass is filmed, LESSONS.md);
 *  - to prove a change left other views as they were: run the same plan on the commit before and
 *    after, and compare the md5s in stills.json (whole quilt and woven picture, byte for byte).
 *
 *   node weather-show/tools/hologram-stills.mjs --plan <plan.json> --out <dir> [--port 5197]
 *     [--lock <render lock folder>] [--md5-only] [--draw-calls]
 *
 * --draw-calls adds the page's own count of draw calls for each captured frame (all 66 views).
 *
 * plan.json: { "cases": [ { "name": "countdown-18", "script": "weather-show/programme-countdown.json",
 *   "page": "count=18", "frames": [630, 735], "views": [0, 33, 65], "woven": true } ] }
 * "page" adds to the script's own settings (as the loop maker's --page does). A case without a
 * script is the page alone ("page" is all of it), at scene frames from 0 (the village, Home 1).
 * Out: stills.json (md5s), <case>-f<frame>-v<view>.png (372 x 682, a view as rendered),
 * <case>-f<frame>-woven.png (1440 x 2560) and a contact sheet of each case's views.
 *
 * Drives the page as the loop maker does, with its helpers: its own dev server (--port) and
 * headless Chrome (DevTools on a pipe, no port), both stopped at the end. It is a render: with
 * --lock it takes the render lock folder for the run and refuses if it is held.
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startChrome, startVite, stopProcess } from "../../loops/lib/procs.mjs";
import { CdpPage } from "../../loops/lib/cdp.mjs";
import { startCollector } from "../../loops/lib/collector.mjs";
import { mergePage } from "../../loops/lib/timeline.mjs";
import { extractTileGL, flipRows } from "../../loops/lib/pixels.mjs";
import { FFMPEG } from "../../loops/lib/ffmpeg.mjs";
import { takeDirLock } from "../../tools/lib/guard.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const PLAN = opt("plan");
const OUT = opt("out");
const PORT = Number(opt("port", "5197"));
const LOCK = opt("lock");
const MD5_ONLY = args.includes("--md5-only");
const DRAW_CALLS = args.includes("--draw-calls");
if (!PLAN || !OUT) {
  console.error("usage: node weather-show/tools/hologram-stills.mjs --plan <plan.json> --out <dir> [--port 5197] [--lock <dir>] [--md5-only] [--draw-calls]");
  process.exit(2);
}
const BASE = "offline=1&cat=ember&views=66&inline=lenticular";
const QUILT = { w: 4092, h: 4092, cols: 11, rows: 6, tileW: 372, tileH: 682 };
const plan = JSON.parse(readFileSync(PLAN, "utf8"));
const md5 = (b) => createHash("md5").update(b).digest("hex");

/** The woven picture as the loop maker's lossless master holds it: RGB, top row first. */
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
function png(rgb, w, h, file) {
  execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${w}x${h}`, "-i", "-", "-frames:v", "1", file], { input: rgb, maxBuffer: 1 << 30 });
}
/** RGBA top-first -> RGB. */
function rgbOf(rgba) {
  const out = Buffer.alloc((rgba.length / 4) * 3);
  for (let i = 0, j = 0; i < rgba.length; i += 4, j += 3) {
    out[j] = rgba[i];
    out[j + 1] = rgba[i + 1];
    out[j + 2] = rgba[i + 2];
  }
  return out;
}

mkdirSync(OUT, { recursive: true });
let lock = null;
if (LOCK) {
  lock = takeDirLock(resolve(LOCK));
  if (!lock.ok) {
    console.error(`the render lock ${LOCK} is held: one render at a time. Nothing was done.`);
    process.exit(3);
  }
}
const profileDir = mkdtempSync(join(tmpdir(), "hologram-stills-"));
let vite = null;
let chrome = null;
let collector = null;
const results = { started: new Date().toISOString(), plan: PLAN, what: "md5s of the whole quilt (RGBA as read) and of the woven picture (RGB, top row first, as the lossless master holds it)", cases: {} };
const sheets = [];
try {
  collector = await startCollector({});
  vite = await startVite({ livingFrameDir: join(ROOT, "living-frame"), port: PORT, log: () => {} });
  chrome = await startChrome({ profileDir, log: () => {} });
  let page = null;
  for (const c of plan.cases) {
    const s = c.script ? JSON.parse(readFileSync(join(ROOT, c.script), "utf8")) : null;
    const settings = s ? mergePage(s.page, c.page ?? "") : (c.page ?? "");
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
    results.cases[c.name] = { url: settings, script: c.script ?? null, frames: {}, hologram: info.weather?.built?.v2 ?? null };
    const first = s ? (s.prerollCycles ?? 1) * s.cycleFrames : 0;
    const fps = s ? s.fps : 30;
    const views = c.views ?? [];
    const tiles = [];
    for (const f of c.frames) {
      const k = first + Number(f);
      await page.call("step", { frameMs: (k * 1000) / fps, toStep: Math.round((k * 60) / fps), play: null });
      const tag = `${c.name}-f${f}`;
      want = collector.expect(tag, ["quilt", "canvas"]);
      await page.call("capture", { url: collector.url, tag, quilt: true, canvas: true });
      const got = await want;
      const quilt = Buffer.from(got.quilt.data);
      const canvas = Buffer.from(got.canvas.data);
      const woven = topFirstRgb(canvas, got.canvas.width, got.canvas.height);
      const rec = { quiltMd5: md5(quilt), wovenRgbMd5: md5(woven), quilt: `${got.quilt.width}x${got.quilt.height}`, canvas: `${got.canvas.width}x${got.canvas.height}` };
      if (DRAW_CALLS) {
        // the page's own count of the last frame drawn (all 66 views), refreshed twice a second
        await new Promise((r) => setTimeout(r, 700));
        rec.drawCalls = await page.evaluate("window.__frame.stats.drawCalls");
      }
      if (!MD5_ONLY) {
        for (const v of views) {
          const t = flipRows(extractTileGL(quilt, QUILT.w, v, QUILT.cols, QUILT.rows, QUILT.tileW, QUILT.tileH), QUILT.tileW, QUILT.tileH);
          const rgb = rgbOf(t);
          const file = join(OUT, `${c.name}-f${f}-v${v}.png`);
          png(rgb, QUILT.tileW, QUILT.tileH, file);
          tiles.push({ label: `F${f} V${v}`, rgb, w: QUILT.tileW, h: QUILT.tileH });
        }
        if (c.woven !== false) {
          const file = join(OUT, `${c.name}-f${f}-woven.png`);
          png(woven, got.canvas.width, got.canvas.height, file);
          rec.woven = file;
        }
      }
      results.cases[c.name].frames[f] = rec;
      console.log(`${tag}: quilt ${rec.quiltMd5} woven ${rec.wovenRgbMd5}${DRAW_CALLS ? ` draw calls ${rec.drawCalls}` : ""}`);
    }
    if (tiles.length) sheets.push({ name: c.name, tiles, cols: views.length });
    await page.call("exit");
  }
  results.finished = new Date().toISOString();
  writeFileSync(join(OUT, "stills.json"), JSON.stringify(results, null, 2) + "\n");
} finally {
  if (chrome) await stopProcess(chrome.proc).catch(() => {});
  if (vite) await stopProcess(vite.proc).catch(() => {});
  if (collector) await collector.close().catch(() => {});
  rmSync(profileDir, { recursive: true, force: true });
  lock?.release();
}
// contact sheets (after the page is closed: no render)
if (sheets.length) {
  const { writeSheet } = await import("../../snow-globe/tools/sheet-lib.mjs");
  for (const s of sheets) writeSheet(s.tiles, s.cols, join(OUT, `${s.name}-views-sheet.png`));
}
