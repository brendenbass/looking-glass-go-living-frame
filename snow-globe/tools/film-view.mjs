#!/usr/bin/env node
/**
 * Films the mountain view as one take and cuts it into the Go's three clips (PLAN-show-structure.md):
 * 01 arriving from Home 1 (the empty shelf), 02 staying (the loop, repeated), 03 leaving back to it.
 *
 * Why not the loop maker's `--timeline`: it needs the weather hologram and the cat's doze (its first
 * clip must be one breath), which this view has neither of. So this drives the page as the loop
 * maker does, with its own helpers (read-only: its dev server, headless Chrome, collector, lossless
 * master and x265 settings), captures only the woven picture for this Go, and checks before encoding:
 *  - the take's first and last frames are Home 1 to the byte (against the empty shelf filmed in the
 *    same run: no scene settings, the cat hidden, as `--still --no-cat --action none` would);
 *  - the staying loop closes exactly (the frame after it equals its first frame, to the byte);
 *  - the joins arriving -> staying and staying -> leaving are ordinary steps of one continuous take.
 * Then each clip is encoded double-wide in H.265 from the lossless master with its sidecar
 * {"finished": true, "repeat": N, "wide": 2}, with a contact sheet of the joins and the arrival.
 *
 *   node snow-globe/tools/film-view.mjs --name mountain-night --page "scene=globe&framing=mountain&slope=near&time=night" \
 *     --arrive 8 --loop 16 --leave 7 --repeat 4 --out <dir> [--port 5199]
 *   node snow-globe/tools/film-view.mjs --cost --name cost-a --page "..." --out <dir>   (a 2 s take of staying; its bit rate)
 *     [--cost-from 11]   (the two seconds from 11 s into the staying loop, for its busiest moment)
 *   node snow-globe/tools/film-view.mjs --scene nativity --name nativity --page "scene=nativity" --arrive 8 --loop 16 --leave 7 --out <dir>
 *
 * `--scene` names the view (film-lib.mjs SCENES): `globe` (the default, the village, filmed exactly
 * as before) or `nativity`, whose take settings are `nativityArriveS` and so on.
 *
 * One render: take the render lock first.
 */
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, statSync } from "node:fs";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { startChrome, startVite, stopProcess } from "../../loops/lib/procs.mjs";
import { CdpPage } from "../../loops/lib/cdp.mjs";
import { startCollector } from "../../loops/lib/collector.mjs";
import { masterArgs, frameWriter, hevcEncodeArgs, wideSidecar, runFfmpeg, probe, HEVC_CRF, HEVC_X265_PARAMS } from "../../loops/lib/ffmpeg.mjs";
import { diffStats } from "../../loops/lib/pixels.mjs";
import { writeSheet } from "./sheet-lib.mjs";
import { builtScene, clipLimit, overLimit, takeSettings } from "./film-lib.mjs";
import { findTool } from "../../loops/lib/find-tool.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "../..");
const args = process.argv.slice(2);
const opt = (name, fallback = null) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const COST = args.includes("--cost");
// the cost take's start on the staying loop's clock, s (default 0: its first two seconds)
const COST_FROM = Number(opt("cost-from", "0"));
const SCENE = opt("scene", "globe");
const NAME = opt("name", "mountain-view");
const PAGE = opt("page");
const OUT = opt("out");
const PORT = Number(opt("port", "5199"));
const FPS = 30;
const A = Number(opt("arrive", "8")), T = Number(opt("loop", "16")), L = Number(opt("leave", "7"));
const REPEAT = Number(opt("repeat", "4"));
if (!PAGE || !OUT) throw new Error("--page and --out are needed");
// x265 on every core with two frame threads: the same file, about 1.7 times faster (LESSONS.md)
const X265 = HEVC_X265_PARAMS.replace("pools=4:frame-threads=1", "pools=10:frame-threads=2");
const BASE = "offline=1&cat=ember&views=66&inline=lenticular";
const fA = Math.round(A * FPS), fT = Math.round(T * FPS), fL = Math.round(L * FPS);
const N = COST ? 2 * FPS : fA + fT + fL;
const pageSettings = takeSettings({ scene: SCENE, page: PAGE, arrive: A, loop: T, leave: L, cost: COST });

mkdirSync(OUT, { recursive: true });
const work = mkdtempSync(join(tmpdir(), "globe-film-"));
const profileDir = join(work, "chrome");
let vite = null, chrome = null, collector = null;
const t0 = Date.now();
const say = (s) => console.log(`${((Date.now() - t0) / 1000).toFixed(0).padStart(4)} s  ${s}`);
const report = { name: NAME, page: pageSettings, started: new Date().toISOString(), fps: FPS, frames: N };

/** Downscaled (by 4) top-first RGB of a bottom-up RGBA canvas, for the contact sheet. */
function small(rgba, w, h) {
  const k = 4, W = w / k, H = h / k;
  const out = new Uint8Array(W * H * 3);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    let r = 0, g = 0, b = 0;
    for (let dy = 0; dy < k; dy++) for (let dx = 0; dx < k; dx++) {
      const i = ((h - 1 - (y * k + dy)) * w + x * k + dx) * 4;
      r += rgba[i]; g += rgba[i + 1]; b += rgba[i + 2];
    }
    const o = (y * W + x) * 3;
    out[o] = r / 16; out[o + 1] = g / 16; out[o + 2] = b / 16;
  }
  return { rgb: out, w: W, h: H };
}

try {
  collector = await startCollector({});
  vite = await startVite({ livingFrameDir: join(ROOT, "living-frame"), port: PORT, log: () => {} });
  chrome = await startChrome({ profileDir, log: () => {} });
  let page = null;
  const open = async (settings) => {
    const url = `${vite.url}?${BASE}${settings ? `&${settings}` : ""}`;
    if (!page) page = await CdpPage.open(chrome.cdp, url);
    else await page.send("Page.navigate", { url });
    await new Promise((r) => setTimeout(r, 300));
    for (let i = 0; ; i++) {
      if (await page.evaluate("!!(window.__frame && window.__frame.offline)").catch(() => false)) break;
      if (i > 600) throw new Error("the page did not start");
      await new Promise((r) => setTimeout(r, 100));
    }
    const info = await page.call("ready", 60_000);
    if (info.warnings.length) throw new Error(`the page refused ${info.warnings.join("; ")}`);
    if (info.calibration?.source !== "saved") throw new Error("this Go's calibration is missing. Fetch it first: node tools/get-calibration.mjs");
    await page.send("HeapProfiler.enable");
    return info;
  };
  let n = 0;
  const grab = async (kinds = ["canvas"]) => {
    const tag = `g${n++}`;
    const want = collector.expect(tag, kinds);
    await page.call("capture", { url: collector.url, tag, quilt: kinds.includes("quilt"), canvas: kinds.includes("canvas") });
    const got = await want;
    await page.send("HeapProfiler.collectGarbage");
    return got;
  };
  const centreView = async () => {
    await page.call("setInline", "center");
    const c = (await grab()).canvas;
    await page.call("setInline", "lenticular");
    return small(c.data, c.width, c.height);
  };

  // ---- Home 1: the empty shelf, the cat hidden, no scene settings ----
  let home = null, homeCentre = null;
  if (!COST) {
    await open("");
    await page.call("setCatShown", false);
    await page.call("resetCat");
    await page.call("enter");
    await grab(); // the first picture after entering differs from later ones (LESSONS.md): thrown away
    await page.call("step", { frameMs: 0, toStep: 0, play: null });
    home = Buffer.from((await grab()).canvas.data);
    homeCentre = await centreView();
    await page.call("exit");
    say("Home 1 filmed");
  }

  // ---- the take ----
  const info = await open(pageSettings);
  report.scene = builtScene(info, SCENE);
  await page.call("resetCat");
  await page.call("enter");
  // the woven picture's own size (the page's canvas reports the quilt's during the session)
  const first = (await grab()).canvas;
  const { width: W, height: H } = first;
  if (first.data.length !== W * H * 4 || W !== info.calibration.screenW || H !== info.calibration.screenH) throw new Error(`the woven picture is ${W}x${H} (${first.data.length} bytes), not this Go's ${info.calibration.screenW}x${info.calibration.screenH}`);
  const masterPath = join(work, `${NAME}-master.mkv`);
  const master = frameWriter(masterArgs({ width: W, height: H, fps: FPS, out: masterPath }), { label: "master" });
  const keep = new Map();
  const keepAt = COST ? new Set() : new Set([0, fA - 1, fA, fA + fT - 1, fA + fT, N - 1]);
  const centreAt = COST ? [] : [
    [0, "home 1"], [Math.round(fA * 0.3), `arriving ${(0.3 * A).toFixed(1)} s`], [Math.round(fA * 0.5), `arriving ${(0.5 * A).toFixed(1)} s`],
    [Math.round(fA * 0.7), `arriving ${(0.7 * A).toFixed(1)} s`], [Math.round(fA * 0.85), `arriving ${(0.85 * A).toFixed(1)} s`],
    [fA - 1, "arriving last"], [fA, "staying first"], [fA + fT - 1, "staying last"], [fA + fT, "leaving first"],
    [fA + fT + Math.round(fL * 0.4), `leaving ${(0.4 * L).toFixed(1)} s`], [fA + fT + Math.round(fL * 0.7), `leaving ${(0.7 * L).toFixed(1)} s`], [N - 1, "leaving last"],
  ];
  const centres = new Map();
  const steps = [];
  let prev = null;
  for (let k = 0; k < N; k++) {
    const kk = COST ? k + Math.round(COST_FROM * FPS) : k;
    await page.call("step", { frameMs: (kk * 1000) / FPS, toStep: 2 * kk, play: null });
    for (const [at, label] of centreAt) if (at === k) centres.set(k, { ...(await centreView()), label });
    const got = (await grab()).canvas;
    if (got.width !== W || got.height !== H || got.data.length !== W * H * 4) throw new Error(`frame ${k}: ${got.width}x${got.height}`);
    const c = got.data;
    await master.write(c);
    if (prev && k % 5 === 0) steps.push(diffStats(prev, c).mean);
    if (keepAt.has(k) || keepAt.has(k + 1)) prev = Buffer.from(c);
    else prev = k % 5 === 4 ? Buffer.from(c) : null;
    if (keepAt.has(k)) keep.set(k, Buffer.from(c));
    if (k % 150 === 0) say(`frame ${k} of ${N}`);
  }
  const written = await master.close();
  if (written !== N) throw new Error(`the master has ${written} frames, not ${N}`);
  await page.call("exit");
  say("filmed");

  // ---- checks on the woven picture, before encoding ----
  const same = (a, b) => Buffer.compare(a, b) === 0;
  const stat = (a, b) => {
    const d = diffStats(a, b);
    return { mean: Math.round(d.mean * 1e4) / 1e4, max: d.max };
  };
  steps.sort((a, b) => a - b);
  const ordinary = steps.length ? Math.round(steps[Math.floor(steps.length / 2)] * 1e4) / 1e4 : null;
  if (!COST) {
    report.checks = {
      ordinaryStepMean: ordinary,
      home1AtStart: { identical: same(keep.get(0), home), ...stat(keep.get(0), home) },
      home1AtEnd: { identical: same(keep.get(N - 1), home), ...stat(keep.get(N - 1), home) },
      loopCloses: { what: "the frame after the staying loop against its first frame", identical: same(keep.get(fA + fT), keep.get(fA)), ...stat(keep.get(fA + fT), keep.get(fA)) },
      arrivingToStaying: { what: "arriving's last frame to staying's first (one step of the take)", ...stat(keep.get(fA - 1), keep.get(fA)) },
      stayingRepeat: { what: "staying's last frame to staying's first (each repeat)", ...stat(keep.get(fA + fT - 1), keep.get(fA)) },
      stayingToLeaving: { what: "staying's last frame to leaving's first (one step of the take)", ...stat(keep.get(fA + fT - 1), keep.get(fA + fT)) },
    };
    say(`checks: ${JSON.stringify(report.checks)}`);
    if (!report.checks.home1AtStart.identical || !report.checks.home1AtEnd.identical || !report.checks.loopCloses.identical) throw new Error("a join is not exact (see the checks); no clips made");
  }

  // ---- the clips ----
  const clips = COST
    ? [{ name: `${NAME}-2s.mp4`, from: 0, to: N, repeat: 1 }]
    : [
        { name: `01-${NAME}-arrive.mp4`, from: 0, to: fA, repeat: 1 },
        { name: `02-${NAME}-stay.mp4`, from: fA, to: fA + fT, repeat: REPEAT },
        { name: `03-${NAME}-leave.mp4`, from: fA + fT, to: N, repeat: 1 },
      ];
  report.clips = [];
  for (const c of clips) {
    const out = join(OUT, c.name);
    await runFfmpeg(hevcEncodeArgs({ input: masterPath, out, fps: FPS, crf: HEVC_CRF, from: c.from, to: c.to, seek: true, x265Params: X265 }), { label: c.name });
    writeFileSync(`${out}.json`, JSON.stringify(wideSidecar(c.repeat)) + "\n");
    const p = await probe(out);
    const counted = Number(execFileSync(findTool("ffprobe"), ["-v", "error", "-count_frames", "-select_streams", "v", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", out]).toString().trim());
    if (counted !== c.to - c.from) throw new Error(`${c.name} has ${counted} frames, not ${c.to - c.from}`);
    const seconds = (c.to - c.from) / FPS;
    const bytes = statSync(out).size;
    const r = { name: c.name, frames: c.to - c.from, seconds, repeat: c.repeat, shownSeconds: seconds * c.repeat, mbits: Math.round((bytes * 8) / seconds / 1e5) / 10, mb: Math.round(bytes / 1e5) / 10, size: `${p.stream?.width}x${p.stream?.height}`, sidecar: wideSidecar(c.repeat) };
    r.limit = clipLimit(c.name);
    r.overLimit = r.mbits > r.limit;
    report.clips.push(r);
    say(`${c.name}: ${r.frames} frames, ${r.mbits} Mbit/s (limit ${r.limit}), ${r.mb} MB, repeat ${c.repeat}`);
    const over = overLimit(r);
    if (over) {
      say(`WARNING: ${over}`);
      process.exitCode = 2;
    }
  }
  report.overLimit = report.clips.filter((r) => r.overLimit).map((r) => r.name);

  // ---- the contact sheet: the joins and the arrival, centre view ----
  if (!COST) {
    const items = [{ ...homeCentre, label: "home 1 still" }, ...centreAt.map(([k]) => centres.get(k))];
    writeSheet(items, 7, join(OUT, `${NAME}-joins-and-arrival.png`));
  }
  report.finished = new Date().toISOString();
  report.seconds = Math.round((Date.now() - t0) / 1000);
  writeFileSync(join(OUT, `${NAME}-report.json`), JSON.stringify(report, null, 2) + "\n");
  say("done");
} finally {
  if (chrome) await stopProcess(chrome.proc).catch(() => {});
  if (vite) await stopProcess(vite.proc).catch(() => {});
  if (collector) await collector.close().catch(() => {});
  rmSync(work, { recursive: true, force: true });
}
