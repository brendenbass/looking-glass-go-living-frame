#!/usr/bin/env node
/**
 * Stills of the nativity scene (PLAN-nativity.md), for looking at without filming. Three modes:
 *
 * 1. The set (the default), at scene frame `--frame`:
 *  - `<out>/<name>-sheet.png`: the centre view, the leftmost view, the rightmost view and the woven
 *    picture for this Go, each labelled (the three views are quilt tiles, 372x682);
 *  - `<out>/<name>-centre-large.png`: the centre view drawn at the Go's own 1440x2560 (the library's
 *    centre view before the session, the loop maker's `preview`);
 *  - `<out>/<name>-view0.png`, `-view8.png`, `-view33.png`, `-view57.png`, `-view65.png`: the
 *    outermost views, views 8 and 57 and the centre view at their own size (quilt tiles), with `-x3`
 *    enlargements (each pixel three times, nothing invented);
 *  - `<out>/<name>-woven.png`: the woven picture at full size;
 *  - `<out>/<name>-crop-<group>.png`: close crops round each group (the stable with the Holy Family
 *    and the animals; the shepherds and sheep; the wise men and the camel; the star and the angel;
 *    Bethlehem), placed by projecting what was built: from the large centre view, and from both
 *    outermost views (`-view0`, `-view65`, at their own size and `-x3`);
 *  - `<out>/<name>-inventory.md` and `.json`: every figure and object, its place, height, colours,
 *    the ground under it and what it carries; the draw calls and triangles a view;
 *  - with `--views 0,8,33,57,65`: `<out>/<name>-views.png`, those views side by side at their own
 *    size, each labelled (and each alone as `<name>-view<n>.png`, with its `-x3`).
 *
 * 2. A series (`--series 240,300,360 [--label-offset 8] [--label "loop"]`): the centre view at
 *    720x1280 at each scene frame (in rising order), each labelled with its time (s, less the
 *    offset), and one sheet of them all (`<out>/<name>-sheet.png`). With `--views 8,33,57`: those
 *    views at their own size instead, a row a frame (`<out>/<name>-views-sheet.png`).
 *
 * 3. One still (`--view <n|centre> [--crop x0,y0,x1,y1]`): view n (0 the leftmost .. 65 the
 *    rightmost; a quilt tile at its own size and x3) or the centre view at 1440x2560, cropped to a
 *    rectangle of the window in cm (x from -3.725 to 3.725, y from 0 at the board to 13.243).
 *
 * `--page` adds page settings to `scene=nativity` (for a frame of the whole take:
 * `--page "nativityArriveS=8&nativityLoopS=16&nativityLeaveS=7"`).
 *
 * Drives the page as the loop maker does, with the loop maker's own helpers (read-only: its dev
 * server, headless Chrome and collector, all stopped at the end). Takes the render lock while it
 * draws (`--render-lock`, else $RENDER_LOCK, else the project's loops/out/.render.lock), waiting
 * for it if another render holds it.
 *
 *   node snow-globe/tools/nativity-stills.mjs --out <dir> [--name nativity] [--page "..."] [--frame 0]
 *     [--series 0,60,120 [--label-offset 0] [--label loop]] [--view 0 --crop -3.7,0,0,6]
 *     [--port 5221] [--render-lock <dir>] [--wait-lock 1800]
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startChrome, startVite, stopProcess } from "../../loops/lib/procs.mjs";
import { CdpPage } from "../../loops/lib/cdp.mjs";
import { startCollector } from "../../loops/lib/collector.mjs";
import { renderLockPath, takeDirLock } from "../../tools/lib/guard.mjs";
import { FFMPEG, text, writeSheet } from "./sheet-lib.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const OUT = opt("out");
if (!OUT) throw new Error("--out is needed");
const NAME = opt("name", "nativity");
const EXTRA = opt("page", "");
const FRAME = Number(opt("frame", "0"));
const PORT = Number(opt("port", "5221"));
const WAIT_LOCK = Number(opt("wait-lock", "1800"));
const SERIES = opt("series") ? opt("series").split(",").map(Number) : null;
const VIEW = opt("view");
const CROP = opt("crop") ? opt("crop").split(",").map(Number) : null;
const SHEET_VIEWS = opt("views") ? opt("views").split(",").map(Number) : null;
if (SHEET_VIEWS && SHEET_VIEWS.some((v) => !Number.isInteger(v) || v < 0 || v > 65)) throw new Error("--views: view numbers 0 to 65");
const BASE = "offline=1&cat=ember&views=66&inline=lenticular";
const PAGE = `scene=nativity${EXTRA ? `&${EXTRA}` : ""}`;
const BIG = { w: 1440, h: 2560 };
const SMALL = { w: 720, h: 1280 };
const VIEWS = 66, COLS = 11, ROWS = 6;
if (SERIES && SERIES.some((f, i) => !Number.isInteger(f) || f < 0 || (i > 0 && f < SERIES[i - 1]))) throw new Error("--series: whole frames, in rising order");
if (VIEW !== null && VIEW !== "centre" && !(Number.isInteger(Number(VIEW)) && Number(VIEW) >= 0 && Number(VIEW) < VIEWS)) throw new Error(`--view: centre or 0 to ${VIEWS - 1}`);

/** The window (config.ts): 13.243 cm high at the glass, seen at 14 degrees from the eye. */
const WIN_H = (2560 / 491) * 2.54, WIN_W = (1440 / 491) * 2.54;
const EYE_D = (0.5 * WIN_H) / Math.tan((7 * Math.PI) / 180);
const TARGET_Y = WIN_H / 2;
/**
 * World (cm) to a picture's pixels, for the eye `cx` cm to the side (0 the centre view; the views
 * differ only sideways and keep the window fixed: x' = cx + (x - cx) D / (D - z)).
 */
function project([x, y, z], { w, h }, cx = 0) {
  const k = EYE_D / (EYE_D - z);
  return [(0.5 + (cx + (x - cx) * k) / WIN_W) * w, (0.5 - ((y - TARGET_Y) * k) / WIN_H) * h];
}
/** The eye's offset for view v of the cone (loops/lib/pixels.mjs viewTan: view 0 at the left). */
const eyeOf = (v, coneRad) => EYE_D * Math.tan(coneRad * ((v + 0.5) / VIEWS - 0.5));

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

/** A region of top-first RGB. */
function cut(rgb, w, x0, y0, cw, ch) {
  const out = Buffer.alloc(cw * ch * 3);
  for (let y = 0; y < ch; y++) rgb.copy(out, y * cw * 3, ((y0 + y) * w + x0) * 3, ((y0 + y) * w + x0 + cw) * 3);
  return out;
}

function writePng(rgb, w, h, file, filter = null) {
  execFileSync(FFMPEG, ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${w}x${h}`, "-i", "-", ...(filter ? ["-vf", filter] : []), "-frames:v", "1", file], { input: rgb, maxBuffer: 1 << 30 });
}
/** The picture at its own size, and three times enlarged (each pixel repeated: nothing invented). */
function writeBoth(rgb, w, h, file) {
  writePng(rgb, w, h, file);
  const x3 = file.replace(/\.png$/, "-x3.png");
  writePng(rgb, w, h, x3, `scale=${w * 3}:${h * 3}:flags=neighbor`);
  return [file, x3];
}

/** Box-downscale top-first RGB by a whole factor. */
function shrink(rgb, w, h, k) {
  const W = Math.floor(w / k), H = Math.floor(h / k);
  const out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) for (let c = 0; c < 3; c++) {
    let s = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) s += rgb[((y * k + dy) * w + x * k + dx) * 3 + c];
    out[(y * W + x) * 3 + c] = Math.round(s / (k * k));
  }
  return { rgb: out, w: W, h: H };
}

function sheet(items, file) {
  const h = Math.max(...items.map((i) => i.h)), pad = 16, labelH = 7 * 3 + 12;
  const W = pad + items.reduce((s, i) => s + i.w + pad, 0), H = pad + labelH + h + pad;
  const rgb = Buffer.alloc(W * H * 3, 24);
  let cx = pad;
  for (const it of items) {
    text(rgb, W, cx, pad, it.label, 3);
    for (let r = 0; r < it.h; r++) it.rgb.copy(rgb, ((pad + labelH + r) * W + cx) * 3, r * it.w * 3, (r + 1) * it.w * 3);
    cx += it.w + pad;
  }
  writePng(rgb, W, H, file);
  return { width: W, height: H };
}

const GROUPS = {
  stable: { label: "the stable, the Holy Family, the ox and the donkey, the lamb", ids: (id) => id.startsWith("stable") || ["manger", "child", "mary", "joseph", "ox", "donkey", "lantern", "lamb"].includes(id) },
  shepherds: { label: "the shepherds and the sheep", ids: (id) => id.startsWith("shepherd") || id.startsWith("sheep") },
  kings: { label: "the wise men and the camel", ids: (id) => id.startsWith("king") || id === "camel" },
  "star-angel": { label: "the star and the angel", ids: (id) => id === "star" || id === "angel" },
  bethlehem: { label: "Bethlehem", ids: (id) => id.startsWith("house") || id.startsWith("palm") },
};

/** The rectangle (pixels, clamped) round a set of built items as seen by the eye at cx. */
function regionOf(items, size, cx) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const it of items) for (const x of [it.bounds.min[0], it.bounds.max[0]]) for (const y of [it.bounds.min[1], it.bounds.max[1]]) for (const z of [it.bounds.min[2], it.bounds.max[2]]) {
    const [px, py] = project([x, y, z], size, cx);
    x0 = Math.min(x0, px); x1 = Math.max(x1, px); y0 = Math.min(y0, py); y1 = Math.max(y1, py);
  }
  const pad = 0.07 * Math.max(x1 - x0, y1 - y0);
  const cx0 = Math.max(0, Math.floor(x0 - pad)), cy0 = Math.max(0, Math.floor(y0 - pad));
  return { x: cx0, y: cy0, w: Math.min(size.w, Math.ceil(x1 + pad)) - cx0, h: Math.min(size.h, Math.ceil(y1 + pad)) - cy0 };
}

/** A window rectangle in cm (x0, y0, x1, y1) to pixels of a picture. */
function regionOfWindow([ax, ay, bx, by], { w, h }) {
  const px = (x) => Math.round((0.5 + x / WIN_W) * w), py = (y) => Math.round((0.5 - (y - TARGET_Y) / WIN_H) * h);
  const x = Math.max(0, Math.min(px(ax), px(bx))), y = Math.max(0, Math.min(py(ay), py(by)));
  return { x, y, w: Math.min(w, Math.max(px(ax), px(bx))) - x, h: Math.min(h, Math.max(py(ay), py(by))) - y };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
mkdirSync(OUT, { recursive: true });
const lockPath = renderLockPath({ flag: opt("render-lock"), root: ROOT });
let lock = takeDirLock(lockPath);
for (let waited = 0; !lock.ok; waited += 10) {
  if (waited >= WAIT_LOCK) throw new Error(`the render lock ${lockPath} is held; gave up after ${WAIT_LOCK} s`);
  if (waited % 60 === 0) console.log(`waiting for the render lock (${lockPath})…`);
  await sleep(10_000);
  lock = takeDirLock(lockPath);
}
const onSignal = () => {
  lock.release();
  process.exit(130);
};
process.once("SIGINT", onSignal);
process.once("SIGTERM", onSignal);

const profileDir = mkdtempSync(join(tmpdir(), "nativity-stills-"));
let vite = null, chrome = null, collector = null;
const t0 = Date.now();
const say = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(1).padStart(6)} s  ${s}`);
try {
  collector = await startCollector({});
  vite = await startVite({ livingFrameDir: join(ROOT, "living-frame"), port: PORT, log: () => {} });
  chrome = await startChrome({ profileDir, log: () => {} });
  let page = null;
  const open = async (settings) => {
    const url = `${vite.url}?${BASE}${settings ? `&${settings}` : ""}`;
    if (!page) page = await CdpPage.open(chrome.cdp, url);
    else await page.send("Page.navigate", { url });
    await sleep(300);
    for (let i = 0; ; i++) {
      if (await page.evaluate("!!(window.__frame && window.__frame.offline)").catch(() => false)) break;
      if (i > 600) throw new Error("the page did not start");
      await sleep(100);
    }
    const info = await page.call("ready", 120_000);
    if (info.warnings.length) throw new Error(`the page refused ${info.warnings.join("; ")}`);
    return info;
  };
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
    return { rgb: rgbOf(p.data, p.width, p.height), w: p.width, h: p.height, raw: p };
  };
  const stepTo = (k) => page.call("step", { frameMs: (k * 1000) / 30, toStep: 2 * k, play: null });
  /** View v of a quilt (view 0 at the bottom left), top-first RGB. */
  const tileOf = (q, v) => {
    const tw = Math.round(q.width / COLS), th = Math.round(q.height / ROWS);
    const col = v % COLS, row = Math.floor(v / COLS);
    return { rgb: rgbOf(q.data, q.width, q.height, col * tw, q.height - (row + 1) * th, tw, th), w: tw, h: th };
  };

  if (SERIES && SHEET_VIEWS) {
    // ---- a series of chosen views, a row a frame ----
    const offset = Number(opt("label-offset", "0")), label = opt("label", "");
    await open(PAGE);
    await page.call("resetCat");
    await page.call("enter");
    await grab(["canvas"]); // the first picture after entering differs from later ones (LESSONS.md): thrown away
    const items = [];
    for (const k of SERIES) {
      await stepTo(k);
      const q = (await grab(["quilt"])).quilt;
      const t = (k / 30 - offset).toFixed(1);
      for (const v of SHEET_VIEWS) {
        const tile = tileOf(q, v);
        writePng(tile.rgb, tile.w, tile.h, join(OUT, `${NAME}-${label ? `${label}-` : ""}${t.replace("-", "m")}s-view${v}.png`));
        items.push({ label: `${label ? `${label} ` : ""}${t} s, view ${v}`, ...tile });
      }
      say(`frame ${k}`);
    }
    await page.call("exit");
    writeSheet(items, SHEET_VIEWS.length, join(OUT, `${NAME}-views-sheet.png`));
    say(`done: ${OUT}`);
  } else if (SERIES) {
    // ---- a series of centre views ----
    const offset = Number(opt("label-offset", "0")), label = opt("label", "");
    await open(PAGE);
    await page.call("resetCat");
    const items = [];
    for (const k of SERIES) {
      await stepTo(k);
      const p = await preview(SMALL);
      const t = (k / 30 - offset).toFixed(1);
      const lab = `${label ? `${label} ` : ""}${t} s`;
      const file = join(OUT, `${NAME}-${label ? `${label}-` : ""}${t.replace("-", "m")}s-f${k}.png`);
      writePng(p.rgb, p.w, p.h, file);
      items.push({ label: lab, ...shrink(p.rgb, p.w, p.h, 3) });
      say(`frame ${k}: ${file}`);
    }
    writeSheet(items, Math.min(8, items.length), join(OUT, `${NAME}-sheet.png`));
    say(`done: ${OUT}`);
  } else if (VIEW !== null) {
    // ---- one view, one frame, maybe cropped ----
    const info = await open(PAGE);
    void info;
    await page.call("resetCat");
    await stepTo(FRAME);
    let pic;
    if (VIEW === "centre") pic = await preview(BIG);
    else {
      await page.call("enter");
      await grab(["canvas"]); // the first picture after entering differs from later ones (LESSONS.md): thrown away
      const got = await grab(["quilt"]);
      await page.call("exit");
      pic = tileOf(got.quilt, Number(VIEW));
    }
    const r = CROP ? regionOfWindow(CROP, pic) : { x: 0, y: 0, w: pic.w, h: pic.h };
    const rgb = cut(pic.rgb, pic.w, r.x, r.y, r.w, r.h);
    const file = join(OUT, `${NAME}-view${VIEW}-f${FRAME}${CROP ? "-crop" : ""}.png`);
    const files = VIEW === "centre" ? (writePng(rgb, r.w, r.h, file), [file]) : writeBoth(rgb, r.w, r.h, file);
    say(`${files.join(", ")} (${r.w}x${r.h} px of a ${pic.w}x${pic.h} picture)`);
  } else {
    // ---- the set ----
    const counts = async () => {
      await sleep(700);
      return page.evaluate("({ calls: window.__frame.stats.drawCalls, triangles: window.__frame.stats.trianglesPerFrame, views: window.__frame.stats.views })");
    };
    // Home 1, for the draw calls the empty shelf itself costs
    await open("");
    await page.call("setCatShown", false);
    await page.call("resetCat");
    await page.call("enter");
    await grab(["canvas"]);
    await stepTo(0);
    await grab(["canvas"]);
    const homeCounts = await counts();
    await page.call("exit");
    say(`Home 1: ${JSON.stringify(homeCounts)}`);

    const info = await open(PAGE);
    const built = info.scene?.nativity?.built;
    if (!built) throw new Error(`the page built no nativity: ${JSON.stringify(info.scene)}`);
    const cone = (info.calibration.viewConeDeg * info.camera.depthiness * Math.PI) / 180;
    await page.call("resetCat");
    await stepTo(FRAME);
    const big = await preview(BIG);
    writePng(big.rgb, big.w, big.h, join(OUT, `${NAME}-centre-large.png`));
    await page.call("enter");
    await grab(["canvas"]); // thrown away (LESSONS.md)
    const got = await grab(["quilt", "canvas"]);
    const sceneCounts = await counts();
    await page.call("exit");
    say(`scene: ${JSON.stringify(sceneCounts)}`);

    const q = got.quilt, c = got.canvas;
    const centre = Math.floor(VIEWS / 2);
    const woven = rgbOf(c.data, c.width, c.height);
    writePng(woven, c.width, c.height, join(OUT, `${NAME}-woven.png`));
    const views = { 0: tileOf(q, 0), 8: tileOf(q, 8), [centre]: tileOf(q, centre), 57: tileOf(q, 57), [VIEWS - 1]: tileOf(q, VIEWS - 1) };
    for (const [v, t] of Object.entries(views)) writeBoth(t.rgb, t.w, t.h, join(OUT, `${NAME}-view${v}.png`));
    const th = views[0].h;
    const wovenSmall = shrink(woven, c.width, c.height, Math.max(1, Math.round(c.height / th)));
    const sheetInfo = sheet([
      { label: `centre view ${centre}`, ...tileOf(q, centre) },
      { label: "leftmost view 0", ...views[0] },
      { label: `rightmost view ${VIEWS - 1}`, ...views[VIEWS - 1] },
      { label: "woven picture", ...wovenSmall },
    ], join(OUT, `${NAME}-sheet.png`));
    say(`sheet ${sheetInfo.width}x${sheetInfo.height}`);
    if (SHEET_VIEWS) {
      const tiles = SHEET_VIEWS.map((v) => ({ label: `view ${v}`, ...tileOf(q, v) }));
      for (const [i, v] of SHEET_VIEWS.entries()) if (!(v in views)) writeBoth(tiles[i].rgb, tiles[i].w, tiles[i].h, join(OUT, `${NAME}-view${v}.png`));
      const vs = sheet(tiles, join(OUT, `${NAME}-views.png`));
      say(`views sheet ${vs.width}x${vs.height}`);
    }

    // close crops: the large centre view, and both outermost views at their own size (and x3)
    const crops = {};
    for (const [key, g] of Object.entries(GROUPS)) {
      const its = built.items.filter((i) => g.ids(i.id));
      if (!its.length) continue;
      const rc = regionOf(its, big, 0);
      const file = join(OUT, `${NAME}-crop-${key}.png`);
      writePng(cut(big.rgb, big.w, rc.x, rc.y, rc.w, rc.h), rc.w, rc.h, file);
      crops[key] = { label: g.label, centre: { file, region: rc } };
      for (const v of [0, VIEWS - 1]) {
        const t = views[v];
        const r = regionOf(its, t, eyeOf(v, cone));
        const f = join(OUT, `${NAME}-crop-${key}-view${v}.png`);
        crops[key][`view${v}`] = { files: writeBoth(cut(t.rgb, t.w, r.x, r.y, r.w, r.h), r.w, r.h, f), region: r };
      }
    }

    // the inventory
    const callsPerView = (x) => Math.round((x.calls / VIEWS) * 100) / 100;
    const report = {
      made: new Date().toISOString(),
      page: PAGE,
      frame: FRAME,
      built: { ...built, items: undefined },
      drawCalls: {
        what: "the page's own counters for one frame of the session (all 66 views), divided by 66; the scene's own is the difference from Home 1",
        home1: { perFrame: homeCounts.calls, perView: callsPerView(homeCounts), trianglesPerFrame: homeCounts.triangles },
        scene: { perFrame: sceneCounts.calls, perView: callsPerView(sceneCounts), trianglesPerFrame: sceneCounts.triangles },
        sceneOwnPerView: callsPerView({ calls: sceneCounts.calls - homeCounts.calls }),
        sceneOwnTrianglesPerView: Math.round((sceneCounts.triangles - homeCounts.triangles) / VIEWS),
      },
      views: { cone: `${((cone * 180) / Math.PI).toFixed(2)} degrees`, eyeOffsetCm: { 0: Math.round(eyeOf(0, cone) * 100) / 100, [VIEWS - 1]: Math.round(eyeOf(VIEWS - 1, cone) * 100) / 100 } },
      items: built.items.map((i) => ({ ...i, bands: undefined })),
      crops,
    };
    writeFileSync(join(OUT, `${NAME}-inventory.json`), JSON.stringify(report, null, 2) + "\n");
    const groupOf = new Map();
    const rows = [];
    const plural = { rock: "rocks", shrub: "shrubs", olive: "olive trees" };
    for (const it of built.items) {
      const key = plural[it.id] ? it.id : null;
      if (key) {
        const g = groupOf.get(key) ?? { n: 0, h: 0, colors: new Set() };
        g.n++; g.h = Math.max(g.h, it.height);
        Object.values(it.colors).forEach((v) => g.colors.add(v));
        groupOf.set(key, g);
        continue;
      }
      const p = it.place.map((v) => v.toFixed(2)).join(", ");
      const reach = it.reach > it.height + 0.005 ? ` (reaches ${it.reach.toFixed(2)})` : "";
      const ground = it.ground !== undefined ? it.ground.toFixed(2) : "";
      rows.push(`| ${it.name} | ${p} | ${it.height.toFixed(2)}${reach} | ${ground} | ${it.carries ?? ""} | ${Object.entries(it.colors).map(([k, v]) => `${k} ${v}`).join(", ")} |`);
    }
    for (const [k, g] of groupOf) rows.push(`| ${g.n} ${plural[k]} on the hillside | various | up to ${g.h.toFixed(2)} | | | ${[...g.colors].join(", ")} |`);
    const md = [
      `# The nativity: every figure and object (built ${report.made})`,
      "",
      `Page: \`${PAGE}\`, scene frame ${FRAME}. Place: where it stands, x (right), y (up from the board), z (toward the viewer; the glass at 0), cm. Height: from that place to the top of the head (a crown included) for a figure, to its top for anything else; "reaches" is how high a staff, crook, wings or ears go. Ground: the height of the ground (the hill, the stable's floor) under a figure's place; a figure's lowest point is its place's y.`,
      "",
      "| What | Place (x, y, z) | Height | Ground under it | Carries | Colours (sRGB) |",
      "|---|---|---|---|---|---|",
      ...rows,
      "",
      `Draw calls a view: ${report.drawCalls.scene.perView} with the scene, ${report.drawCalls.home1.perView} for Home 1, so ${report.drawCalls.sceneOwnPerView} the scene's own. Triangles a view, the scene's own: ${report.drawCalls.sceneOwnTrianglesPerView} (built: ${built.triangles.total}, ${built.vertices} vertices, ${built.occluders} shadow boxes, baked in ${built.bakeMs} ms).`,
      "",
    ].join("\n");
    writeFileSync(join(OUT, `${NAME}-inventory.md`), md);
    say(`done: ${OUT}`);
  }
} finally {
  if (chrome) await stopProcess(chrome.proc).catch(() => {});
  if (vite) await stopProcess(vite.proc).catch(() => {});
  if (collector) await collector.close().catch(() => {});
  rmSync(profileDir, { recursive: true, force: true });
  lock.release();
}
