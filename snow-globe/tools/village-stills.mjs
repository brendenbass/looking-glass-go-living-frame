#!/usr/bin/env node
/**
 * Stills of the mountainside village (`scene=globe&framing=mountain`), for looking at without
 * filming: single views at their own size (a quilt tile, 372x682) and enlarged three times (each
 * pixel repeated: nothing invented), the large centre view (the Go's own 1440x2560), and labelled
 * sheets of them. Run it under the render lock (`snow-globe/tools/locked.sh`); it does not take it.
 *
 *   node snow-globe/tools/village-stills.mjs --out <dir> --page "scene=globe&framing=mountain&slope=near&time=night&lively=1"
 *     [--name village] [--frames 0,60,120] [--views 0,8,33,57,65] [--large] [--crop x0,y0,x1,y1] [--port 5242]
 *
 * For each scene frame (30 a second) in `--frames`:
 *  - `<name>-f<k>-v<n>.png` and `-x3.png` for each view in `--views` (0 the leftmost .. 65 the rightmost);
 *  - `<name>-f<k>-views.png` and `-views-x3.png`: the views side by side, labelled;
 *  - with `--large`, `<name>-f<k>-centre-large.png` (the library's centre view before the session).
 * With more than one frame, `<name>-series-v<n>.png` per view: that view at every frame, labelled
 * with its time. `--crop` cuts every picture to a rectangle of the window in cm (x from -3.725 to
 * 3.725, y from 0 at the board to 13.243), the same rectangle in each view's own picture.
 * `--scale-series k` shrinks the series sheets by a whole factor (default 1).
 * `--track <file.json> [--box 280] [--cols 8]`: a strip of one moving thing, large: for each entry
 * `{ frame, p: [x, y, z], label }` the large centre view at that frame, cut to a square of `--box`
 * pixels round where p appears, labelled; one sheet, `<name>-strip.png`.
 * `--hash <file.json>`: no pictures; for each frame the md5 of all 66 views (the quilt) and of the
 * woven picture, written to the file (to prove a change left a picture exactly as it was).
 */
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startChrome, startVite, stopProcess } from "../../loops/lib/procs.mjs";
import { CdpPage } from "../../loops/lib/cdp.mjs";
import { startCollector } from "../../loops/lib/collector.mjs";
import { FFMPEG, text } from "./sheet-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const OUT = opt("out");
const PAGE = opt("page");
if (!OUT || !PAGE) throw new Error("--out and --page are needed");
const NAME = opt("name", "village");
const FRAMES = opt("frames", "0").split(",").map(Number);
const VIEWS_WANTED = opt("views", "0,8,33,57,65").split(",").filter(Boolean).map(Number);
const LARGE = args.includes("--large");
const CROP = opt("crop") ? opt("crop").split(",").map(Number) : null;
const PORT = Number(opt("port", "5242"));
const SERIES_SHRINK = Number(opt("scale-series", "1"));
const HASH = opt("hash");
const TRACK = opt("track") ? JSON.parse(readFileSync(opt("track"), "utf8")) : null;
const BOX = Number(opt("box", "280"));
const COLS_STRIP = Number(opt("cols", "8"));
const EYE_D = (0.5 * ((2560 / 491) * 2.54)) / Math.tan((7 * Math.PI) / 180);
const BASE = "offline=1&cat=ember&views=66&inline=lenticular";
const BIG = { w: 1440, h: 2560 };
const VIEWS = 66, COLS = 11, ROWS = 6;
if (FRAMES.some((f, i) => !Number.isInteger(f) || f < 0 || (i > 0 && f < FRAMES[i - 1]))) throw new Error("--frames: whole frames, in rising order");
if (VIEWS_WANTED.some((v) => !Number.isInteger(v) || v < 0 || v >= VIEWS)) throw new Error(`--views: 0 to ${VIEWS - 1}`);
const WIN_H = (2560 / 491) * 2.54, WIN_W = (1440 / 491) * 2.54;
const TARGET_Y = WIN_H / 2;

/** Top-first RGB from bottom-up RGBA (a region of it). */
function rgbOf(rgba, w, h, x0 = 0, y0 = 0, cw = w, ch = h) {
  const out = Buffer.alloc(cw * ch * 3);
  for (let y = 0; y < ch; y++) {
    const sy = h - 1 - (y0 + y);
    for (let x = 0; x < cw; x++) {
      const i = (sy * w + x0 + x) * 4, o = (y * cw + x) * 3;
      out[o] = rgba[i]; out[o + 1] = rgba[i + 1]; out[o + 2] = rgba[i + 2];
    }
  }
  return out;
}
function cut(rgb, w, x0, y0, cw, ch) {
  const out = Buffer.alloc(cw * ch * 3);
  for (let y = 0; y < ch; y++) rgb.copy(out, y * cw * 3, ((y0 + y) * w + x0) * 3, ((y0 + y) * w + x0 + cw) * 3);
  return out;
}
function cropOf(pic) {
  if (!CROP) return pic;
  const [ax, ay, bx, by] = CROP;
  const px = (x) => Math.round((0.5 + x / WIN_W) * pic.w), py = (y) => Math.round((0.5 - (y - TARGET_Y) / WIN_H) * pic.h);
  const x = Math.max(0, Math.min(px(ax), px(bx))), y = Math.max(0, Math.min(py(ay), py(by)));
  const w = Math.min(pic.w, Math.max(px(ax), px(bx))) - x, h = Math.min(pic.h, Math.max(py(ay), py(by))) - y;
  return { rgb: cut(pic.rgb, pic.w, x, y, w, h), w, h };
}
function writePng(rgb, w, h, file, filter = null) {
  execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${w}x${h}`, "-i", "-", ...(filter ? ["-vf", filter] : []), "-frames:v", "1", file], { input: rgb, maxBuffer: 1 << 30 });
}
function x3(pic) {
  const W = pic.w * 3, H = pic.h * 3;
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) pic.rgb.copy(out, (y * W + x) * 3, (Math.floor(y / 3) * pic.w + Math.floor(x / 3)) * 3, (Math.floor(y / 3) * pic.w + Math.floor(x / 3)) * 3 + 3);
  return { rgb: out, w: W, h: H };
}
function shrink(pic, k) {
  if (k <= 1) return pic;
  const W = Math.floor(pic.w / k), H = Math.floor(pic.h / k);
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) s += pic.rgb[((y * k + dy) * pic.w + x * k + dx) * 3 + c];
    out[(y * W + x) * 3 + c] = Math.round(s / (k * k));
  }
  return { rgb: out, w: W, h: H };
}
/** Pictures side by side (rows of `cols`), each labelled above. */
function sheet(items, cols, file) {
  const w = Math.max(...items.map((i) => i.w)), h = Math.max(...items.map((i) => i.h));
  const pad = 14, k = w >= 600 ? 3 : 2, labelH = 7 * k + 10;
  const rows = Math.ceil(items.length / cols);
  const W = pad + cols * (w + pad), H = pad + rows * (labelH + h + pad);
  const rgb = Buffer.alloc(W * H * 3, 24);
  items.forEach((it, n) => {
    const cx = pad + (n % cols) * (w + pad), cy = pad + Math.floor(n / cols) * (labelH + h + pad);
    text(rgb, W, cx, cy, it.label, k);
    for (let r = 0; r < it.h; r++) it.rgb.copy(rgb, ((cy + labelH + r) * W + cx) * 3, r * it.w * 3, (r + 1) * it.w * 3);
  });
  writePng(rgb, W, H, file);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });
const profileDir = mkdtempSync(join(tmpdir(), "village-stills-"));
let vite = null, chrome = null, collector = null;
const t0 = Date.now();
const say = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s  ${s}`);
try {
  collector = await startCollector({});
  vite = await startVite({ livingFrameDir: join(ROOT, "living-frame"), port: PORT, log: () => {} });
  chrome = await startChrome({ profileDir, log: () => {} });
  const url = `${vite.url}?${BASE}&${PAGE}`;
  const page = await CdpPage.open(chrome.cdp, url);
  await sleep(300);
  for (let i = 0; ; i++) {
    if (await page.evaluate("!!(window.__frame && window.__frame.offline)").catch(() => false)) break;
    if (i > 600) throw new Error("the page did not start");
    await sleep(100);
  }
  const info = await page.call("ready", 120_000);
  if (info.warnings.length) throw new Error(`the page refused ${info.warnings.join("; ")}`);
  say(`built: ${JSON.stringify(info.scene?.globe?.built ?? info.scene)}`);
  let n = 0;
  const grab = async (kinds) => {
    const tag = `g${n++}`;
    const want = collector.expect(tag, kinds);
    await page.call("capture", { url: collector.url, tag, quilt: kinds.includes("quilt"), canvas: kinds.includes("canvas") });
    return want;
  };
  const preview = async (size) => {
    const tag = `p${n++}`;
    const want = collector.expect(tag, ["preview"]);
    await page.call("preview", { url: collector.url, tag, width: size.w, height: size.h });
    const p = (await want).preview;
    return { rgb: rgbOf(p.data, p.width, p.height), w: p.width, h: p.height };
  };
  const stepTo = (k) => page.call("step", { frameMs: (k * 1000) / 30, toStep: 2 * k, play: null });
  const tileOf = (q, v) => {
    const tw = Math.round(q.width / COLS), th = Math.round(q.height / ROWS);
    const col = v % COLS, row = Math.floor(v / COLS);
    return { rgb: rgbOf(q.data, q.width, q.height, col * tw, q.height - (row + 1) * th, tw, th), w: tw, h: th };
  };
  await page.call("resetCat");
  if (TRACK) {
    const items = [];
    // the page only steps forward: in rising order of frames
    for (const e of [...TRACK].sort((a, b) => a.frame - b.frame)) {
      await stepTo(e.frame);
      const big = await preview(BIG);
      const k = EYE_D / (EYE_D - e.p[2]);
      const cx = Math.round((0.5 + (e.p[0] * k) / WIN_W) * big.w), cy = Math.round((0.5 - ((e.p[1] - TARGET_Y) * k) / WIN_H) * big.h);
      const x0 = Math.max(0, Math.min(big.w - BOX, cx - BOX / 2)), y0 = Math.max(0, Math.min(big.h - BOX, cy - BOX / 2));
      items.push({ label: e.label, rgb: cut(big.rgb, big.w, x0, y0, BOX, BOX), w: BOX, h: BOX });
    }
    sheet(items, COLS_STRIP, join(OUT, `${NAME}-strip.png`));
    say(`strip: ${join(OUT, `${NAME}-strip.png`)}`);
  }
  if (HASH) {
    const md5 = (b) => createHash("md5").update(b).digest("hex");
    const out = { page: PAGE, made: new Date().toISOString(), frames: {} };
    await page.call("enter");
    await grab(["canvas"]); // thrown away (LESSONS.md)
    for (const k of FRAMES) {
      await stepTo(k);
      const got = await grab(["quilt", "canvas"]);
      out.frames[k] = { quilt: md5(got.quilt.data), woven: md5(got.canvas.data) };
    }
    await page.call("exit");
    writeFileSync(HASH, JSON.stringify(out, null, 2) + "\n");
    say(`hashes: ${HASH}`);
  }
  const series = new Map(VIEWS_WANTED.map((v) => [v, []]));
  for (const k of HASH || TRACK ? [] : FRAMES) {
    const t = (k / 30).toFixed(2);
    if (LARGE) {
      await stepTo(k);
      const big = cropOf(await preview(BIG));
      writePng(big.rgb, big.w, big.h, join(OUT, `${NAME}-f${k}-centre-large.png`));
    }
    await page.call("enter");
    await grab(["canvas"]); // the first picture after entering differs from later ones (LESSONS.md): thrown away
    await stepTo(k);
    const got = await grab(["quilt"]);
    await page.call("exit");
    const own = [], big3 = [];
    for (const v of VIEWS_WANTED) {
      const pic = cropOf(tileOf(got.quilt, v));
      writePng(pic.rgb, pic.w, pic.h, join(OUT, `${NAME}-f${k}-v${v}.png`));
      const p3 = x3(pic);
      writePng(p3.rgb, p3.w, p3.h, join(OUT, `${NAME}-f${k}-v${v}-x3.png`));
      own.push({ label: `view ${v}`, ...pic });
      big3.push({ label: `view ${v} x3`, ...p3 });
      series.get(v).push({ label: `${t} s`, ...shrink(pic, SERIES_SHRINK) });
    }
    sheet(own, own.length, join(OUT, `${NAME}-f${k}-views.png`));
    sheet(big3, big3.length, join(OUT, `${NAME}-f${k}-views-x3.png`));
    say(`frame ${k} (${t} s)`);
  }
  if (!HASH && !TRACK && FRAMES.length > 1) for (const [v, items] of series) sheet(items, Math.min(9, items.length), join(OUT, `${NAME}-series-v${v}.png`));
  say(`done: ${OUT}`);
} finally {
  if (chrome) await stopProcess(chrome.proc).catch(() => {});
  if (vite) await stopProcess(vite.proc).catch(() => {});
  if (collector) await collector.close().catch(() => {});
  rmSync(profileDir, { recursive: true, force: true });
}
