#!/usr/bin/env node
/**
 * Proofs for the nativity scene (PLAN-nativity.md), drawn as the loop maker draws (its own dev
 * server, headless Chrome and collector, read-only; all stopped at the end). Every picture is the
 * whole quilt (all 66 views) and the woven picture for this Go, compared to the byte.
 *
 * `--set nativity` (this checkout):
 *  - Home 1 (no scene settings, the cat hidden) is still over time (frames 0, 300, 1000);
 *  - the nativity switched out (`nativityIn=0`) draws Home 1 exactly (frames 0 and 300);
 *  - a whole take (arriving 8 s, staying 16 s, leaving 7 s) starts and ends on Home 1 exactly;
 *  - the staying loop closes exactly: the frame after one loop is the loop's first frame (as a
 *    still scene: frames 0 and 480; and inside the take: frames 240 and 720);
 *  - the nativity switched in differs from Home 1 (the check can see a difference).
 * `--set before` (run it on this checkout and on the commit before, `--tree <checkout>`): md5s of
 * Home 1, the village by night and by day (still and arriving), the programme's holograms, the
 * weather show with the cat and today's nativity (still, arriving and leaving), to prove a change
 * left them as they were.
 *
 * `--depth full` checks the nativity's depth version the same way (`nativityDepth=full` on every
 * nativity page of `--set nativity`).
 *
 *   node snow-globe/tools/nativity-check.mjs --set nativity --out <file.json> [--port 5222] [--depth full]
 *   node snow-globe/tools/nativity-check.mjs --set before --out <file.json> [--tree <checkout>] [--port 5222] [--only name,name]
 *
 * Takes the render lock while it draws (`--render-lock`, else $RENDER_LOCK, else
 * loops/out/.render.lock), waiting for it if another render holds it.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { startChrome, startVite, stopProcess } from "../../loops/lib/procs.mjs";
import { CdpPage } from "../../loops/lib/cdp.mjs";
import { startCollector } from "../../loops/lib/collector.mjs";
import { renderLockPath, takeDirLock } from "../../tools/lib/guard.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const SET = opt("set", "nativity");
const OUT = opt("out");
const TREE = resolve(opt("tree", ROOT));
const PORT = Number(opt("port", "5222"));
const WAIT_LOCK = Number(opt("wait-lock", "1800"));
if (!OUT) throw new Error("--out is needed");
const BASE = "offline=1&cat=ember&views=66&inline=lenticular";
const VILLAGE = "scene=globe&framing=mountain&slope=near";
const HOLO = "weather=1&beam=full&turnS=14&puckX=0&puckZ=-1.3";
const DEPTH = opt("depth", "today");
if (!["today", "full"].includes(DEPTH)) throw new Error("--depth: today or full");
const ND = DEPTH === "full" ? "&nativityDepth=full" : "";
const TAKE = "scene=nativity&nativityArriveS=8&nativityLoopS=16&nativityLeaveS=7";
const TAKE_LAST = (8 + 16 + 7) * 30 - 1;

const CASES = SET === "nativity"
  ? [
      { name: "home1", page: "", hideCat: true, frames: [0, 300, 1000] },
      { name: "nativity-out", page: `scene=nativity&nativityIn=0${ND}`, frames: [0, 300] },
      { name: "take", page: `${TAKE}${ND}`, frames: [0, 240, 720, TAKE_LAST] },
      { name: "still", page: `scene=nativity${ND}`, frames: [0, 480] },
    ]
  : [
      { name: "home1", page: "", hideCat: true, frames: [0, 300] },
      { name: "village-night", page: `${VILLAGE}&time=night`, frames: [0, 240] },
      { name: "village-day", page: `${VILLAGE}&time=day`, frames: [0, 240] },
      { name: "village-night-arriving", page: `${VILLAGE}&time=night&globeArriveS=8&globeLeaveS=7&globeLoopS=16`, frames: [120, 900] },
      { name: "projector", page: HOLO, hideCat: true, frames: [0, 210] },
      { name: "temps", page: `${HOLO}&wx=clear&hi=81&lo=69&pair=A&mark=plain`, hideCat: true, frames: [0, 210] },
      { name: "rain", page: `${HOLO}&rain=40&part=rain`, hideCat: true, frames: [0, 210] },
      { name: "countdown", page: `${HOLO}&count=21&tree=beam`, hideCat: true, frames: [0, 210] },
      { name: "weather-show-with-cat", page: "weather=1&button=1&hi=72&lo=51&wx=clear&turnS=14&puckX=0&puckZ=-1.3", frames: [0, 300] },
      // today's nativity (the default layout; the depth version is nativityDepth=full): still, and arriving and leaving
      { name: "nativity", page: "scene=nativity", frames: [0, 240] },
      { name: "nativity-take", page: TAKE, frames: [120, 760] },
    ];

const ONLY = opt("only");
if (ONLY) CASES.splice(0, CASES.length, ...CASES.filter((c) => ONLY.split(",").includes(c.name)));
const md5 = (b) => createHash("md5").update(b).digest("hex");
function compare(a, b) {
  let n = 0, max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d) {
      n++;
      if (d > max) max = d;
    }
  }
  return { identical: n === 0 && a.length === b.length, bytesDiffering: n, maxDiff: max };
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const lockPath = renderLockPath({ flag: opt("render-lock"), root: ROOT });
let lock = takeDirLock(lockPath);
for (let waited = 0; !lock.ok; waited += 10) {
  if (waited >= WAIT_LOCK) throw new Error(`the render lock ${lockPath} is held; gave up after ${WAIT_LOCK} s`);
  if (waited % 60 === 0) console.log(`waiting for the render lock (${lockPath})…`);
  await sleep(10_000);
  lock = takeDirLock(lockPath);
}
process.once("SIGINT", () => {
  lock.release();
  process.exit(130);
});

mkdirSync(dirname(resolve(OUT)), { recursive: true });
const profileDir = mkdtempSync(join(tmpdir(), "nativity-check-"));
let vite = null, chrome = null, collector = null;
const results = { started: new Date().toISOString(), set: SET, depth: DEPTH, tree: TREE, what: "whole quilt (66 views) and the woven picture, md5 and byte comparisons", cases: {}, comparisons: [] };
try {
  collector = await startCollector({});
  vite = await startVite({ livingFrameDir: join(TREE, "living-frame"), port: PORT, log: () => {} });
  chrome = await startChrome({ profileDir, log: () => {} });
  let page = null;
  const shots = {};
  for (const c of CASES) {
    const url = `${vite.url}?${BASE}${c.page ? `&${c.page}` : ""}`;
    if (!page) page = await CdpPage.open(chrome.cdp, url);
    else await page.send("Page.navigate", { url });
    await sleep(300);
    for (let i = 0; ; i++) {
      if (await page.evaluate("!!(window.__frame && window.__frame.offline)").catch(() => false)) break;
      if (i > 600) throw new Error(`${c.name}: the page did not start`);
      await sleep(100);
    }
    const info = await page.call("ready", 120_000);
    if (info.warnings.length) throw new Error(`${c.name}: the page refused ${info.warnings.join("; ")}`);
    if (c.hideCat) await page.call("setCatShown", false);
    await page.call("resetCat");
    await page.call("enter");
    // the first picture after entering the session differs from later ones (LESSONS.md): thrown away
    let want = collector.expect(`${c.name}-warm`, ["quilt", "canvas"]);
    await page.call("capture", { url: collector.url, tag: `${c.name}-warm`, quilt: true, canvas: true });
    await want;
    results.cases[c.name] = { page: c.page, cat: c.hideCat ? "hidden" : "as the page has it", frames: {} };
    for (const k of c.frames) {
      await page.call("step", { frameMs: (k * 1000) / 30, toStep: 2 * k, play: null });
      const tag = `${c.name}-f${k}`;
      want = collector.expect(tag, ["quilt", "canvas"]);
      await page.call("capture", { url: collector.url, tag, quilt: true, canvas: true });
      const got = await want;
      const shot = { quilt: Buffer.from(got.quilt.data), canvas: Buffer.from(got.canvas.data) };
      if (SET === "nativity") shots[tag] = shot;
      results.cases[c.name].frames[k] = { quiltMd5: md5(shot.quilt), wovenMd5: md5(shot.canvas), quilt: `${got.quilt.width}x${got.quilt.height}`, woven: `${got.canvas.width}x${got.canvas.height}` };
      console.log(`${tag}: quilt ${md5(shot.quilt)} woven ${md5(shot.canvas)}`);
    }
    await page.call("exit");
  }
  if (SET === "nativity") {
    const cmp = (a, b, what, mustBe) => {
      const r = { a, b, what, mustBe, quilt: compare(shots[a].quilt, shots[b].quilt), woven: compare(shots[a].canvas, shots[b].canvas) };
      r.ok = mustBe === "identical" ? r.quilt.identical && r.woven.identical : !r.quilt.identical && !r.woven.identical;
      results.comparisons.push(r);
      console.log(`${r.ok ? "ok  " : "FAIL"} ${what}: quilt ${r.quilt.identical ? "identical" : `${r.quilt.bytesDiffering} bytes differ (max ${r.quilt.maxDiff})`}, woven ${r.woven.identical ? "identical" : `${r.woven.bytesDiffering} bytes differ (max ${r.woven.maxDiff})`}`);
    };
    cmp("home1-f0", "home1-f300", "the empty shelf over time (10 s)", "identical");
    cmp("home1-f0", "home1-f1000", "the empty shelf over time (33 s)", "identical");
    cmp("home1-f0", "nativity-out-f0", "Home 1 against the nativity switched out", "identical");
    cmp("home1-f0", "nativity-out-f300", "Home 1 against the nativity switched out, 10 s on", "identical");
    cmp("home1-f0", "take-f0", "Home 1 against the take's first frame", "identical");
    cmp("home1-f0", `take-f${TAKE_LAST}`, "Home 1 against the take's last frame", "identical");
    cmp("take-f240", "take-f720", "the staying loop's first frame against the frame after the loop (inside the take)", "identical");
    cmp("still-f0", "still-f480", "the still scene at 0 s against 16 s (one loop)", "identical");
    cmp("still-f0", "take-f240", "the still scene against the take's staying frame (the same picture)", "identical");
    cmp("home1-f0", "still-f0", "Home 1 against the nativity switched in (must differ)", "differ");
    results.allOk = results.comparisons.every((r) => r.ok);
    console.log(`all as they must be: ${results.allOk}`);
  }
  results.finished = new Date().toISOString();
  writeFileSync(OUT, JSON.stringify(results, null, 2) + "\n");
} finally {
  if (chrome) await stopProcess(chrome.proc).catch(() => {});
  if (vite) await stopProcess(vite.proc).catch(() => {});
  if (collector) await collector.close().catch(() => {});
  rmSync(profileDir, { recursive: true, force: true });
  lock.release();
}
