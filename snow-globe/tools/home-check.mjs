#!/usr/bin/env node
/**
 * Home 1 check (PLAN-show-structure.md): with the snow globe switched out (`globeIn=0`), the page
 * must draw exactly the empty shelf, the picture the loop maker's `--still --no-cat --action none`
 * would film: the cat hidden and no scene settings. Compares every byte of the whole quilt (all
 * views) and of the woven picture for the Go, at scene time 0, and also checks that the empty
 * shelf does not change over time (frame 0 against frames 300 and 1000).
 *
 * Drives the page as the loop maker does, with the loop maker's own helpers (read-only): its own
 * dev server and headless Chrome, both stopped at the end. One render: take the render lock first.
 *
 *   node snow-globe/tools/home-check.mjs [--port 5198] [--out <file.json>] [--looks ball,shelf | mountain-deep,mountain-near]
 */
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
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
const PORT = Number(opt("port", "5198"));
const OUT = opt("out", null);
const BASE = "offline=1&cat=ember&views=66&inline=lenticular";

// --looks ball,shelf (default) or e.g. mountain-deep,mountain-near
const LOOKS = opt("looks", "ball,shelf").split(",");
const CASES = [
  { name: "home1", page: "", hideCat: true, frames: [0, 300, 1000] },
  ...LOOKS.flatMap((look) =>
    ["day", "night"].map((time) => {
      const [framing, slope] = look.split("-");
      return { name: `${look}-${time}-out`, page: `scene=globe&framing=${framing}${slope ? `&slope=${slope}` : ""}&time=${time}&globeIn=0`, hideCat: false, frames: [0, 300] };
    }),
  ),
  // the check can see a difference: the first look switched in
  { name: "first-in", page: `scene=globe&framing=${LOOKS[0].split("-")[0]}${LOOKS[0].includes("-") ? `&slope=${LOOKS[0].split("-")[1]}` : ""}&time=night`, hideCat: false, frames: [0] },
];

const md5 = (b) => createHash("md5").update(b).digest("hex");
function compare(a, b) {
  let n = 0;
  let max = 0;
  for (let i = 0; i < a.length; i++) {
    const d = Math.abs(a[i] - b[i]);
    if (d) {
      n++;
      if (d > max) max = d;
    }
  }
  return { identical: n === 0, bytesDiffering: n, maxDiff: max };
}

const profileDir = mkdtempSync(join(tmpdir(), "globe-home-check-"));
let vite = null;
let chrome = null;
let collector = null;
const log = () => {};
const results = { started: new Date().toISOString(), what: "Home 1 (the empty shelf) against the snow globe switched out; whole quilt (66 views) and the woven picture", cases: {}, comparisons: [] };

try {
  collector = await startCollector({ log });
  vite = await startVite({ livingFrameDir: join(ROOT, "living-frame"), port: PORT, log });
  chrome = await startChrome({ profileDir, log });
  let page = null;
  const shots = {};
  for (const c of CASES) {
    const url = `${vite.url}?${BASE}${c.page ? `&${c.page}` : ""}`;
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
    if (c.hideCat) await page.call("setCatShown", false);
    await page.call("resetCat");
    await page.call("enter");
    // the first picture after entering the session differs from later ones (LESSONS.md): throw it away
    let want = collector.expect(`${c.name}-warm`, ["quilt", "canvas"]);
    await page.call("capture", { url: collector.url, tag: `${c.name}-warm`, quilt: true, canvas: true });
    await want;
    results.cases[c.name] = { url, globe: info.scene.globe ?? null, frames: {} };
    for (const k of c.frames) {
      await page.call("step", { frameMs: (k * 1000) / 30, toStep: 2 * k, play: null });
      const tag = `${c.name}-f${k}`;
      want = collector.expect(tag, ["quilt", "canvas"]);
      await page.call("capture", { url: collector.url, tag, quilt: true, canvas: true });
      const got = await want;
      const shot = { quilt: Buffer.from(got.quilt.data), canvas: Buffer.from(got.canvas.data) };
      shots[tag] = shot;
      results.cases[c.name].frames[k] = { quiltMd5: md5(shot.quilt), canvasMd5: md5(shot.canvas), quilt: `${got.quilt.width}x${got.quilt.height}`, canvas: `${got.canvas.width}x${got.canvas.height}` };
      console.log(`${tag}: quilt ${md5(shot.quilt)} canvas ${md5(shot.canvas)}`);
    }
    await page.call("exit");
  }
  const cmp = (a, b, what) => {
    const r = { a, b, what, quilt: compare(shots[a].quilt, shots[b].quilt), canvas: compare(shots[a].canvas, shots[b].canvas) };
    results.comparisons.push(r);
    console.log(`${a} vs ${b}: quilt ${r.quilt.identical ? "identical" : `${r.quilt.bytesDiffering} bytes differ (max ${r.quilt.maxDiff})`}, woven ${r.canvas.identical ? "identical" : `${r.canvas.bytesDiffering} bytes differ (max ${r.canvas.maxDiff})`}`);
  };
  cmp("home1-f0", "home1-f300", "the empty shelf over time (10 s)");
  cmp("home1-f0", "home1-f1000", "the empty shelf over time (33 s)");
  for (const c of CASES.filter((x) => x.name.endsWith("-out"))) {
    for (const k of c.frames) cmp("home1-f0", `${c.name}-f${k}`, "Home 1 against the scene switched out");
  }
  cmp("home1-f0", "first-in-f0", "Home 1 against the scene switched in (must differ)");
  results.finished = new Date().toISOString();
  results.allOutIdentical = results.comparisons.filter((r) => r.b.includes("-out-") || r.b.startsWith("home1")).every((r) => r.quilt.identical && r.canvas.identical);
  console.log(`every "out" picture and every empty-shelf frame identical to Home 1: ${results.allOutIdentical}`);
  if (OUT) writeFileSync(OUT, JSON.stringify(results, null, 2) + "\n");
} finally {
  if (chrome) await stopProcess(chrome.proc).catch(() => {});
  if (vite) await stopProcess(vite.proc).catch(() => {});
  if (collector) await collector.close().catch(() => {});
  rmSync(profileDir, { recursive: true, force: true });
}
