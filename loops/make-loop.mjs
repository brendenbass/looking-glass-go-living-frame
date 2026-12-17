#!/usr/bin/env node
// The loop maker: renders the living frame's scene off the screen, frame by frame on its own
// clock, into one exact loop of quilt video (and, with --interlaced, the Go's interlaced picture).
// See loops/README.md for the owner's guide and loops/HANDOFF.md for how it works.
//
//   node loops/make-loop.mjs --name cat-calm --seconds 10 --fps 30 --views 66 [--interlaced]
//
// It starts its own dev server (vite, port 5191 by default) and its own headless Chrome with a
// throwaway profile, and stops both by process number when it finishes or fails. It never touches
// the running frame (port 5180, living-frame/dist) and never contacts Looking Glass Bridge.

import { parseArgs } from "node:util";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync, appendFileSync, statSync, existsSync, openSync, writeSync, closeSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir, platform, release } from "node:os";
import { dirname, join, resolve, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn, execFileSync } from "node:child_process";
import { createHash } from "node:crypto";

import { startVite, startChrome, stopProcess, killAllStartedSync, portIsFree, RESERVED_PORTS } from "./lib/procs.mjs";
import { CdpPage } from "./lib/cdp.mjs";
import { startCollector } from "./lib/collector.mjs";
import { checkName, outputNames } from "./lib/naming.mjs";
import { writeSidecar, removeSidecar, quiltSidecar } from "./lib/sidecar.mjs";
import { frameStep, searchWindow, searchSeam, pickLoop, crossfadeDecision, percentile, actionFits } from "./lib/plan.mjs";
import { diffStats, mseRGB, centreViewIndex, extractTileGL, sampleToGrid, maskCentroid, linearFit, viewTan, cameraDistance, composeSheet, tileRect } from "./lib/pixels.mjs";
import { masterArgs, loopMasterArgs, quiltEncodeArgs, interlacedEncodeArgs, clipEncodeArgs, wideEncodeArgs, hevcEncodeArgs, hevcVtEncodeArgs, VT_Q, QUICK_PRESET, wideSidecar, wideSourceCheck, readEncoderSettings, wideShownFilter, WIDE_CRF, HEVC_CRF, HEVC_X265_PARAMS, goPaddedWidth, stillArgs, runFfmpeg, frameWriter, decodeFrames, probe, psnrRgb, fromYuvFilter, running as ffmpegRunning, FFMPEG, FFPROBE } from "./lib/ffmpeg.mjs";
import { readTimeline, mergePage, takePlan, catDirector, joinList, framesToKeep, finishedSidecar } from "./lib/timeline.mjs";
import { stepsForFrame } from "./lib/plan.mjs";
import { partRange, PART_MAX_FRAMES } from "./lib/part.mjs";
import { startMemorySampler } from "./lib/memory.mjs";
import { openStore, clipKey, chromeKeyVersion, dayWindow, showsDay, sampleFrames, stepFrames, sourceFiles, codeHash, sha256, cloneFile, STORE_MAX_BYTES } from "./lib/store.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");
const LIVING = join(ROOT, "living-frame");

/** Seconds a paw wave (or any one-shot) gets before the cat counts as settled again: the action's length plus 1.5 s. */
const ACTION_SECONDS = { tap: 3.6, paw_wave: 2.5, look_around: 3.2, acknowledge: 1.8, head_tilt: 1.8, lean_in: 2.4, startle: 1.3, stretch: 3.4, float: 2.8, wake: 2.2, peek: 2.2 };
const SETTLE_S = 1.5;
const PREVIEW = { width: 108, height: 192 };

export const USAGE = `usage: node loops/make-loop.mjs [options]

  --name <name>          loop name, used in every file name            (default cat-calm)
  --seconds <s>          wanted length; the loop closes where it fits best
                         within --length-range of it                   (default 10)
  --fps <n>              frames a second                               (default 30)
  --views <preset>       the page's quilt preset: 66 (11x6, 4092x4092) or 48 (8x6, 2976x4092)  (default 66)
  --interlaced           also capture the page's own interlaced picture (1440x2560, this Go's
                         calibration) and encode it for the Go
  --action <action>      the one small action, or none (no action and no loop search: the
                         loop is frames 0 to --seconds x --fps), or tap (ember's offline-only
                         button press; show the button with --page button=1)  (default paw_wave)
  --cat <entry>          the cat                                       (default ember)
  --no-cat               hide the cat (and its light and shadow) in every frame
  --page <settings>      more page settings, e.g. "weather=1&hi=72&wx=rain&turn=spin&turnS=14"
                         (a setting the page refuses stops the run)
  --still                one frame only: the quilt still (PNG + sidecar) and the centre view;
                         no videos (with --action none the frame is scene time 0; with
                         --plan A,s,1 the action may start before the frame, A <= s)
  --codecs <list>        quilt video codecs: h264,h265 or one of them   (default h264,h265)
  --repeat <n>           write "repeat": n into the quilt videos' sidecars (our Go player
                         then plays the clip n times in a row)
  --still-before <a,b>   seconds of stillness before the action        (default 1.5,3.5)
  --length-range <a,b>   allowed length as fractions of --seconds      (default 0.8,1.25)
  --exact                exactly --seconds (same as --length-range 1,1)
  --plan <A,s,n>         skip the search: action at frame A, loop from frame s for n frames
  --crossfade <mode>     auto (only if the seam measures as visible), on, off   (default auto)
  --fade-seconds <s>     cross-fade length when used                   (default 0.5)
  --port <n>             the dev server's port                         (default 5191)
  --out <dir>            output folder; files go in <dir>/<name>/      (default loops/out)
  --work-dir <dir>       where the throwaway Chrome profile goes       (default the system temp folder)
  --keep-masters         keep the lossless working files
  --no-psnr              skip the PSNR measurements of the encodes
  --no-live-status       do not read ./frame status before, during and after
  --timeline <file>      the weather show: film the script's show cycle as one take and cut it
                         into its clips (e.g. weather-show/show-timeline.json); captures only the
                         interlaced picture and writes finished clips with sidecars (double-wide
                         unless --no-wide), a contact sheet of every join and a manifest
                         (--action, --seconds and the loop options do not apply; --page adds to
                         the script's settings)
  --no-wide              the Go's finished clips 1472 wide instead of double-wide. By default
                         --timeline and --interlaced make them double-wide (2880x2560, each
                         column twice, colour at full width; sidecar "wide": 2) from the lossless
                         master, for the go-player 0003 build (installed on the Go 1 Dec 2026).
                         --timeline then writes only wide clips; --interlaced adds a -go-wide
                         file beside the others
  --wide                 accepted for older commands; double-wide is the default
  --wide-crf <n>         quality of the wide clips                     (default ${WIDE_CRF})
  --hevc                 the double-wide finished clips in H.265 instead of H.264 (x265, no
                         B-frames, one reference frame; --timeline: every clip, --interlaced:
                         a -go-wide-hevc file instead of -go-wide). Needs the go-player 0005
                         build: a Go without it prepares (transcodes) H.265 clips for minutes
  --hevc-crf <n>         quality of the H.265 clips                    (default ${HEVC_CRF})
  --film-only            --timeline: film the take, measure the joins and keep its lossless
                         master; encode no clips (for encoder trials and frame comparisons)
  --clip-store <dir>     --timeline: keep every finished clip in <dir>, keyed by what it shows
                         and the code and tools that made it, and reuse stored clips instead of
                         filming and encoding them again (each checked first against today's
                         page, frame-exact at its ends and once a second). Clips outside the
                         hologram's day window do not depend on hi, lo, wx or bolt. Off by default
  --clip-store-max-gb <n> the store's size limit; least recently used clips beyond it are
                         deleted                                       (default ${STORE_MAX_BYTES / 1e9})
  --seek-cut             --timeline: cut each clip from the master by seeking to it instead of
                         decoding the master from its start (frame-exact; off by default)
  --encode-jobs <n>      --timeline: encode up to n clips at once, longest first; each x265
                         encode takes about 1.4 GB                     (default 1)
  --x265-threads <p,f>   --hevc: x265's thread pool and frame threads (today pools=4,
                         frame-threads=1; e.g. 10,2 uses every core)
  --hevc-vt              --hevc --timeline: encode with the Mac's hardware H.265 encoder instead
                         of x265 (no B-frames, one reference frame). NOT yet frame-checked on the
                         Go: for trials only. Off by default
  --vt-q <n>             the hardware encoder's quality, 1-100          (default ${VT_Q})

  A part of a scene as one finished clip (quick looks on the Go: tools/look.mjs). Only the woven
  picture is filmed; out come <name>.mp4 with its sidecar (double-wide unless --no-wide; --repeat
  sets its "repeat", default 1), <name>-centre.png (the centre view) and the report:
  --at <frame>           one picture: with --timeline a frame of the script's cycle (the show's own
                         take: the unfilmed cycles first), with --action none a frame of scene time;
                         written as a clip of --hold-seconds of that one picture
  --hold-seconds <s>     --at: the one-picture clip's length           (default 2)
  --from <frame> --to <frame>
                         frames from..to-1, counted as for --at       (at most ${PART_MAX_FRAMES} frames)
  --quick                the finished clips at the encoder's fast preset (x265 ${QUICK_PRESET.x265}, x264
                         ${QUICK_PRESET.x264}), same quality setting and stream limits: bigger files, made
                         several times faster. For looks, not for the day's show. Not yet frame-checked
                         on the Go
  -h, --help`;

export function parseCli(argv) {
  const { values } = parseArgs({
    args: argv,
    options: {
      name: { type: "string", default: "cat-calm" },
      seconds: { type: "string", default: "10" },
      fps: { type: "string", default: "30" },
      views: { type: "string", default: "66" },
      interlaced: { type: "boolean", default: false },
      action: { type: "string", default: "paw_wave" },
      cat: { type: "string", default: "ember" },
      "no-cat": { type: "boolean", default: false },
      page: { type: "string", default: "" },
      still: { type: "boolean", default: false },
      codecs: { type: "string", default: "h264,h265" },
      repeat: { type: "string" },
      "still-before": { type: "string", default: "1.5,3.5" },
      "length-range": { type: "string", default: "0.8,1.25" },
      exact: { type: "boolean", default: false },
      plan: { type: "string" },
      crossfade: { type: "string", default: "auto" },
      "fade-seconds": { type: "string", default: "0.5" },
      port: { type: "string", default: "5191" },
      out: { type: "string", default: join(HERE, "out") },
      "work-dir": { type: "string", default: tmpdir() },
      "keep-masters": { type: "boolean", default: false },
      "no-psnr": { type: "boolean", default: false },
      "no-live-status": { type: "boolean", default: false },
      timeline: { type: "string" },
      wide: { type: "boolean", default: false },
      "no-wide": { type: "boolean", default: false },
      "wide-crf": { type: "string" },
      hevc: { type: "boolean", default: false },
      "hevc-crf": { type: "string" },
      "film-only": { type: "boolean", default: false },
      "clip-store": { type: "string" },
      "clip-store-max-gb": { type: "string" },
      "seek-cut": { type: "boolean", default: false },
      "encode-jobs": { type: "string" },
      "x265-threads": { type: "string" },
      "hevc-vt": { type: "boolean", default: false },
      "vt-q": { type: "string" },
      at: { type: "string" },
      from: { type: "string" },
      to: { type: "string" },
      "hold-seconds": { type: "string" },
      quick: { type: "boolean", default: false },
      help: { type: "boolean", short: "h", default: false },
    },
    strict: true,
    allowPositionals: false,
  });
  const num = (k, v, ok) => {
    const n = Number(v);
    if (!Number.isFinite(n) || !ok(n)) throw new Error(`bad --${k} ${v}`);
    return n;
  };
  const pair = (k, v) => {
    const p = String(v).split(",").map(Number);
    if (p.length !== 2 || !p.every(Number.isFinite) || p[0] > p[1] || p[0] < 0) throw new Error(`bad --${k} ${v} (two numbers, low,high)`);
    return p;
  };
  const opts = {
    help: values.help,
    name: checkName(values.name),
    seconds: num("seconds", values.seconds, (n) => n >= 1 && n <= 120),
    fps: num("fps", values.fps, (n) => Number.isInteger(n) && n >= 1 && n <= 60),
    views: values.views,
    interlaced: values.interlaced,
    action: values.action,
    cat: values.cat,
    noCat: values["no-cat"],
    page: values.page,
    still: values.still,
    codecs: values.codecs.split(","),
    repeat: values.repeat === undefined ? undefined : num("repeat", values.repeat, (n) => Number.isInteger(n) && n >= 1 && n <= 10000),
    stillBefore: pair("still-before", values["still-before"]),
    lengthRange: values.exact ? [1, 1] : pair("length-range", values["length-range"]),
    plan: null,
    crossfade: values.crossfade,
    fadeSeconds: num("fade-seconds", values["fade-seconds"], (n) => n > 0 && n <= 2),
    port: num("port", values.port, (n) => Number.isInteger(n) && n >= 1024 && n <= 65535),
    out: resolve(values.out),
    workDir: resolve(values["work-dir"]),
    keepMasters: values["keep-masters"],
    psnr: !values["no-psnr"],
    liveStatus: !values["no-live-status"],
    timeline: null,
    wide: false, // set below: double-wide by default for the Go's finished clips
    wideCrf: values["wide-crf"] === undefined ? WIDE_CRF : num("wide-crf", values["wide-crf"], (n) => Number.isInteger(n) && n >= 0 && n <= 51),
    hevc: values.hevc,
    hevcCrf: values["hevc-crf"] === undefined ? HEVC_CRF : num("hevc-crf", values["hevc-crf"], (n) => Number.isInteger(n) && n >= 0 && n <= 51),
    filmOnly: values["film-only"],
    clipStore: values["clip-store"] === undefined ? null : resolve(values["clip-store"]),
    clipStoreMaxBytes: values["clip-store-max-gb"] === undefined ? STORE_MAX_BYTES : num("clip-store-max-gb", values["clip-store-max-gb"], (n) => n > 0 && n <= 1000) * 1e9,
    seekCut: values["seek-cut"],
    encodeJobs: values["encode-jobs"] === undefined ? 1 : num("encode-jobs", values["encode-jobs"], (n) => Number.isInteger(n) && n >= 1 && n <= 4),
    x265Threads: null,
    hevcVt: values["hevc-vt"],
    vtQ: values["vt-q"] === undefined ? VT_Q : num("vt-q", values["vt-q"], (n) => Number.isInteger(n) && n >= 1 && n <= 100),
    part: null,
    quick: values.quick,
  };
  if (values["x265-threads"] !== undefined) {
    const t = values["x265-threads"].split(",").map(Number);
    if (t.length !== 2 || !t.every((n) => Number.isInteger(n) && n >= 1 && n <= 16)) throw new Error(`bad --x265-threads ${values["x265-threads"]} (pools,frame-threads: two whole numbers 1 to 16)`);
    opts.x265Threads = { pools: t[0], frameThreads: t[1] };
  }
  if (!/^[A-Za-z0-9-]+$/.test(opts.views)) throw new Error(`bad --views ${opts.views}`);
  if (!/^[a-z_]+$/.test(opts.action)) throw new Error(`bad --action ${opts.action}`);
  if (!/^_?[a-z0-9][a-z0-9_-]*$/.test(opts.cat)) throw new Error(`bad --cat ${opts.cat}`);
  if (!["auto", "on", "off"].includes(opts.crossfade)) throw new Error(`bad --crossfade ${opts.crossfade} (auto, on or off)`);
  if (RESERVED_PORTS.has(opts.port)) throw new Error(`port ${opts.port} belongs to the project (5173, 5174, 5175, 5180, 8787 are never used)`);
  if (values.plan) {
    const p = values.plan.split(",").map(Number);
    if (p.length !== 3 || !p.every((x) => Number.isInteger(x) && x >= 0)) throw new Error(`bad --plan ${values.plan} (A,s,n: three whole frame numbers)`);
    opts.plan = { actionFrame: p[0], s: p[1], n: p[2] };
  }
  checkPageSettings(opts.page);
  if (values.timeline) {
    if (values.still || values.plan) throw new Error("--timeline films its own take: no --still or --plan");
    opts.timelinePath = resolve(values.timeline);
    opts.timeline = readTimeline(readFileSync(opts.timelinePath, "utf8"));
    opts.fps = opts.timeline.fps;
    opts.crossfade = "off";
    checkPageSettings(mergePage(opts.timeline.page, opts.page));
  }
  if (!opts.codecs.length || !opts.codecs.every((c) => c === "h264" || c === "h265") || new Set(opts.codecs).size !== opts.codecs.length) throw new Error(`bad --codecs ${values.codecs} (h264, h265 or h264,h265)`);
  // A part of a scene as one finished clip (--at, or --from and --to): off unless asked.
  if (values.at !== undefined || values.from !== undefined || values.to !== undefined) {
    if (!opts.timeline && opts.action !== "none") throw new Error("--at, --from and --to count the script's frames with --timeline, or scene frames with --action none");
    for (const [flag, on] of [["--still", opts.still], ["--plan", opts.plan], ["--interlaced", opts.interlaced], ["--film-only", opts.filmOnly], ["--clip-store", opts.clipStore], ["--seek-cut", opts.seekCut], ["--encode-jobs", values["encode-jobs"] !== undefined]]) {
      if (on) throw new Error(`${flag} is not for a part (--at, --from, --to)`);
    }
    const holdSeconds = values["hold-seconds"] === undefined ? 2 : num("hold-seconds", values["hold-seconds"], (n) => n > 0 && n <= 60);
    opts.part = partRange({ at: values.at, from: values.from, to: values.to, cycleFrames: opts.timeline?.cycleFrames ?? null, fps: opts.fps, holdSeconds });
    opts.crossfade = "off";
  } else if (values["hold-seconds"] !== undefined) throw new Error("--hold-seconds is for --at");
  if (values["hold-seconds"] !== undefined && !opts.part.still) throw new Error("--hold-seconds is for --at");
  if (values.wide && values["no-wide"]) throw new Error("--wide and --no-wide: pick one");
  if (values.wide && !opts.timeline && !opts.interlaced) throw new Error("--wide is for the Go's finished clips: use it with --timeline or --interlaced");
  if (values.wide && opts.still) throw new Error("--wide makes video clips: no --still");
  // Double-wide is the default for the Go's finished clips since 1 Dec 2026 (owner: "It feels
  // nicer, so I say we stick with that"; the go-player 0003 build is installed permanently).
  opts.wide = !values["no-wide"] && Boolean(opts.timeline || opts.interlaced || opts.part) && !opts.still;
  if (values["wide-crf"] !== undefined && !opts.wide) throw new Error("--wide-crf is for double-wide clips (--timeline or --interlaced, not --no-wide)");
  // H.265 finished clips (go-player patch 0005): double-wide only, off by default until the owner approves.
  if (opts.hevc && !opts.wide) throw new Error("--hevc makes double-wide finished clips: use it with --timeline or --interlaced, without --no-wide or --still");
  if (opts.hevc && values["wide-crf"] !== undefined) throw new Error("--wide-crf sets the H.264 clips' quality: with --hevc use --hevc-crf");
  if (values["hevc-crf"] !== undefined && !opts.hevc) throw new Error("--hevc-crf is for --hevc");
  if (opts.filmOnly && !opts.timeline) throw new Error("--film-only is for --timeline");
  if (opts.filmOnly) opts.keepMasters = true;
  if (opts.clipStore && !opts.timeline) throw new Error("--clip-store is for --timeline");
  if (opts.clipStore && opts.filmOnly) throw new Error("--clip-store keeps finished clips: not with --film-only");
  if (values["clip-store-max-gb"] !== undefined && !opts.clipStore) throw new Error("--clip-store-max-gb is for --clip-store");
  if (opts.seekCut && !opts.timeline) throw new Error("--seek-cut is for --timeline");
  if (values["encode-jobs"] !== undefined && !opts.timeline) throw new Error("--encode-jobs is for --timeline");
  if (opts.x265Threads && (!opts.hevc || opts.hevcVt)) throw new Error("--x265-threads is for --hevc (x265)");
  if (opts.hevcVt && !(opts.hevc && opts.timeline)) throw new Error("--hevc-vt is for --hevc --timeline");
  if (opts.hevcVt && values["hevc-crf"] !== undefined) throw new Error("--hevc-crf sets x265's quality: with --hevc-vt use --vt-q");
  if (values["vt-q"] !== undefined && !opts.hevcVt) throw new Error("--vt-q is for --hevc-vt");
  if (opts.quick && !(opts.timeline || opts.part)) throw new Error("--quick is for the finished clips of --timeline or a part (--at, --from, --to)");
  if (opts.quick && (!opts.wide || opts.hevcVt)) throw new Error("--quick sets x264's or x265's preset for double-wide clips: not with --no-wide or --hevc-vt");
  if (opts.still) {
    if (opts.plan && opts.plan.n !== 1) throw new Error("--still is one frame: --plan A,s,1");
    // One frame, no fade: nothing to cross-fade into.
    opts.crossfade = "off";
  }
  return opts;
}

/** The settings the tool itself sets in the page's address; --page may not change them. */
const TOOL_PAGE_KEYS = new Set(["offline", "cat", "views", "inline"]);

/** --page: `key=value` pairs joined by `&`, plain characters only, none of the tool's own settings. */
export function checkPageSettings(page) {
  if (page === "") return "";
  if (!/^[A-Za-z][A-Za-z0-9]*=[A-Za-z0-9._|-]*(&[A-Za-z][A-Za-z0-9]*=[A-Za-z0-9._|-]*)*$/.test(page)) throw new Error(`bad --page ${page} (key=value pairs joined by &; letters, digits and . _ | - only)`);
  for (const pair of page.split("&")) {
    const key = pair.slice(0, pair.indexOf("="));
    if (TOOL_PAGE_KEYS.has(key)) throw new Error(`--page may not set ${key} (the tool sets it; use --${key === "offline" ? "page without it" : key})`);
  }
  return page;
}

// ---------------------------------------------------------------------------------------------

function stamp() {
  return execFileSync("date", ["+%Y-%m-%d %H:%M:%S %Z"]).toString().trim();
}

function summary(values, digits = 1) {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const r = (x) => Number(x.toFixed(digits));
  return { n: v.length, mean: r(v.reduce((a, b) => a + b, 0) / v.length), median: r(percentile(v, 0.5)), p95: r(percentile(v, 0.95)), max: r(v[v.length - 1]) };
}

function round(x, d = 4) {
  return Number.isFinite(x) ? Number(x.toFixed(d)) : x;
}

function compactStats(s) {
  return { mean: round(s.mean), max: s.max, p99: s.p99, p999: s.p999, over16: round(s.over, 6), perChannelMean: s.perChannel.mean.map((x) => round(x)), perChannelMax: s.perChannel.max };
}

function rgbaToRgb(rgba) {
  const out = new Uint8Array((rgba.length / 4) * 3);
  for (let p = 0, q = 0; p < rgba.length; p += 4, q += 3) {
    out[q] = rgba[p];
    out[q + 1] = rgba[p + 1];
    out[q + 2] = rgba[p + 2];
  }
  return out;
}

/** WebGL's bottom-first RGBA as top-first RGB (what an image file or ffmpeg's rgb24 holds). */
function flippedRgb(rgba, w, h) {
  const out = Buffer.allocUnsafe(w * h * 3);
  for (let y = 0; y < h; y++) {
    const src = (h - 1 - y) * w * 4;
    const dst = y * w * 3;
    for (let x = 0; x < w; x++) {
      out[dst + x * 3] = rgba[src + x * 4];
      out[dst + x * 3 + 1] = rgba[src + x * 4 + 1];
      out[dst + x * 3 + 2] = rgba[src + x * 4 + 2];
    }
  }
  return out;
}

/**
 * Checks on the loop's first frame (quilts as WebGL reads them):
 * - the same frame drawn twice (the check capture and the real one) gives the same quilt;
 * - the page's "center" inline view, sampled at the tile grid, matches tile round(views / 2)
 *   much better than its neighbours;
 * - parallax: where the pixels the cat changes (frame against the same frame without the cat)
 *   sit in every view, against the library's per-view camera offsets.
 */
function frameChecks({ frame, centre, bg, info, mid, subject = "cat" }) {
  const { columns, rows, quiltWidth, quiltHeight } = info.preset;
  const views = columns * rows;
  const tileW = quiltWidth / columns;
  const tileH = quiltHeight / rows;
  const aspect = info.calibration.screenW / info.calibration.screenH;
  const same = diffStats(centre.quilt.data, frame);
  const canvas = centre.canvas;
  const grid = sampleToGrid(canvas.data, canvas.width, canvas.height, tileW, tileH);
  const centreCmp = (v) => compactStats(diffStats(grid, extractTileGL(frame, quiltWidth, v, columns, rows, tileW, tileH)));
  const head = {
    renderRepeatable: { what: "the loop's first frame drawn twice (once with the centre inline view, once with the interlaced one): quilts compared", identical: same.max === 0, stats: compactStats(same) },
    centreView: {
      what: `the page's "center" inline view (canvas ${canvas.width}x${canvas.height}, the library's middle view stretched to the screen) sampled at the ${tileW}x${tileH} tile grid, against quilt tile ${mid} (and its neighbours)`,
      view: mid,
      against: centreCmp(mid),
      neighbours: { [mid - 1]: centreCmp(mid - 1), [mid + 1]: centreCmp(mid + 1) },
    },
  };
  // nothing to hide (--no-cat without the weather hologram: an empty shelf): no parallax check
  if (bg === null) return { ...head, parallax: NO_PARALLAX };
  const cone = (info.calibration.viewConeDeg * info.camera.depthiness * Math.PI) / 180;
  const dist = cameraDistance(info.camera.targetDiam, info.camera.fovDeg);
  const windowW = info.camera.targetDiam * aspect;
  const pxPerCm = tileW / windowW;
  const centroids = [];
  for (let v = 0; v < views; v++) {
    const img = extractTileGL(frame, quiltWidth, v, columns, rows, tileW, tileH);
    const back = extractTileGL(bg, quiltWidth, v, columns, rows, tileW, tileH);
    const c = maskCentroid(img, back, tileW, tileH, { threshold: 24 });
    centroids.push({ view: v, x: c.x, tan: viewTan(v, views, cone) });
  }
  const fit = linearFit(centroids.map((c) => c.tan), centroids.map((c) => c.x));
  // x_px = x0 + pxPerCm * dist * tan * (-z) / (dist - z), so slope = pxPerCm * dist * k with k = -z / (dist - z)
  const kk = fit.slope / (pxPerCm * dist);
  const impliedZ = (-kk * dist) / (1 - kk);
  let monotonic = true;
  for (let v = 1; v < views; v++) if (!(centroids[v].x > centroids[v - 1].x)) monotonic = false;
  const neighbourShifts = centroids.slice(1).map((c, i) => c.x - centroids[i].x);
  void quiltHeight;
  return {
    ...head,
    parallax: {
      what: `centroid (px from the tile's left edge) of the pixels the ${subject} changes, per view, from the loop's first frame and the same frame with the ${subject} hidden`,
      views: { [0]: round(centroids[0].x, 2), [mid]: round(centroids[mid].x, 2), [views - 1]: round(centroids[views - 1].x, 2) },
      shiftFirstToMiddlePx: round(centroids[mid].x - centroids[0].x, 2),
      shiftMiddleToLastPx: round(centroids[views - 1].x - centroids[mid].x, 2),
      neighbourShiftPx: summary(neighbourShifts, 2),
      monotonic,
      fitAgainstLibraryOffsets: { what: "centroid x against tan(viewCone * ((v + 0.5) / views - 0.5)), the library's per-view camera offset", slopePx: round(fit.slope, 3), interceptPx: round(fit.intercept, 3), r2: round(fit.r2, 6), maxResidualPx: round(fit.maxResidual, 3) },
      impliedDepthCm: round(impliedZ, 3),
      geometry: { cameraDistanceCm: round(dist, 3), viewConeDeg: round((cone * 180) / Math.PI, 3), windowWidthCm: round(windowW, 4), pxPerCm: round(pxPerCm, 3) },
      perView: centroids.map((c) => round(c.x, 2)),
    },
  };
}

/** The parallax check's answer when the scene has nothing to hide (an empty shelf). */
const NO_PARALLAX = "not measured: nothing to hide (--no-cat and no weather hologram: an empty shelf)";

/**
 * What the parallax check hides on the loop's first frame: the cat; with --no-cat the weather
 * hologram; with --no-cat and no weather hologram nothing (null: the empty shelf, no parallax check).
 */
export function checkSubject({ noCat, weatherBuilt }) {
  if (!noCat) return { name: "cat", hide: "setCatShown" };
  return weatherBuilt ? { name: "weather hologram", hide: "setWeatherShown" } : null;
}

/** Reads ./frame status (read-only) and keeps the lines about the Go and the page's frame rate. */
function liveStatus() {
  return new Promise((resolveStatus) => {
    const at = stamp();
    const p = spawn(join(ROOT, "frame"), ["status"], { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"] });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    const timer = setTimeout(() => p.kill("SIGKILL"), 20_000);
    p.on("exit", () => {
      clearTimeout(timer);
      const keep = out.split("\n").filter((l) => /The frame is|Looking Glass Go:|Chrome on the Go|Page:|Frames:|Camera reading/.test(l)).map((l) => l.trim());
      resolveStatus({ at, lines: keep });
    });
    p.on("error", () => resolveStatus({ at, lines: ["./frame status could not run"] }));
  });
}

/** A path as the report shows it: from the project root when inside it, else in full. */
function shown(path) {
  const r = relative(ROOT, path);
  return r.startsWith("..") ? path : r;
}

function fileInfo(path) {
  return { file: shown(path), bytes: statSync(path).size, mb: round(statSync(path).size / 1e6, 2) };
}

// ---------------------------------------------------------------------------------------------
// The timeline mode (weather show, step 3)

/** WebGL's bottom-first RGBA (w x h), averaged over f x f blocks, as top-first RGB. */
function downRgb(rgba, w, h, f) {
  const ow = Math.floor(w / f);
  const oh = Math.floor(h / f);
  const out = new Uint8Array(ow * oh * 3);
  for (let oy = 0; oy < oh; oy++) {
    for (let ox = 0; ox < ow; ox++) {
      let r = 0, g = 0, b = 0;
      for (let dy = 0; dy < f; dy++) {
        const row = h - 1 - (oy * f + dy);
        for (let dx = 0; dx < f; dx++) {
          const p = (row * w + ox * f + dx) * 4;
          r += rgba[p];
          g += rgba[p + 1];
          b += rgba[p + 2];
        }
      }
      const q = (oy * ow + ox) * 3;
      const n = f * f;
      out[q] = Math.round(r / n);
      out[q + 1] = Math.round(g / n);
      out[q + 2] = Math.round(b / n);
    }
  }
  return { rgb: out, w: ow, h: oh };
}

async function writeSheetPng(sheet, path, workDir, log) {
  const raw = join(workDir, "sheet.rgb");
  writeFileSync(raw, sheet.rgb);
  await runFfmpeg(["-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${sheet.width}x${sheet.height}`, "-i", raw, "-frames:v", "1", "-update", "1", path], { log, label: "sheet" });
  rmSync(raw);
}

/**
 * Films the script's show cycle as one take and cuts it into its clips (see loops/README.md,
 * "The weather show"). Unfilmed whole cycles come first, so the filmed cycle starts with the cat
 * exactly as the cycle leaves it; then the filmed cycle and one frame more. Only the page's
 * interlaced picture is captured (into one lossless master), except at the joins (the centre view
 * too, for the contact sheet) and at the script's check frames (the whole quilt once, for views
 * 0, the centre and the last). The clips are cut from the master and encoded as finished 1472-wide
 * clips, each with its `{"finished": true, "repeat": N}` sidecar, or with --wide as double-wide
 * 2880-wide clips with `{"finished": true, "repeat": N, "wide": 2}`.
 */
/**
 * A measurement only (LOOPS_FRAME_PROBE=1 in the environment; nothing else changes): after the take,
 * the same frame captured `n` times with a GPU finish timed before every readPixels, once with the
 * woven picture (lenticular) and once with the centre view only. Splits a frame's time into the CPU
 * drawing calls, the GPU's work (views, then weaving or one view), the read back and the post.
 */
async function frameProbe({ page, collector, n = 60 }) {
  await page.evaluate(`(() => {
    const P = WebGL2RenderingContext.prototype;
    if (!P.__probeRead) {
      P.__probeRead = P.readPixels;
      P.readPixels = function (...a) {
        const t0 = performance.now();
        this.finish();
        const t1 = performance.now();
        const r = P.__probeRead.apply(this, a);
        (window.__probe ??= []).push([t1 - t0, performance.now() - t1]);
        return r;
      };
    }
    window.__probe = [];
    return true;
  })()`);
  const out = {};
  for (const inline of ["lenticular", "center"]) {
    await page.call("setInline", inline);
    const rows = [];
    for (let i = 0; i < n; i++) {
      const tag = `probe-${inline}-${i}`;
      const want = collector.expect(tag, ["canvas"]);
      rows.push(await page.call("capture", { url: collector.url, tag, quilt: false, canvas: true }));
      await want;
      await page.send("HeapProfiler.collectGarbage");
    }
    const probe = await page.evaluate("window.__probe.splice(0)");
    const other = rows.map((r, i) => r.totalMs - r.drawMs - r.readMs - r.postMs);
    out[inline] = { drawCallsMs: summary(rows.map((r) => r.drawMs)), gpuFinishMs: summary(probe.map((p) => p[0])), readBackMs: summary(probe.map((p) => p[1])), postMs: summary(rows.map((r) => r.postMs)), waitForFrameMs: summary(other), totalMs: summary(rows.map((r) => r.totalMs)) };
  }
  await page.call("setInline", "lenticular");
  return out;
}

/** x265's settings with another thread pool and frame threads (--x265-threads); the rest as HEVC_X265_PARAMS. */
export function x265ThreadParams({ pools, frameThreads }) {
  return HEVC_X265_PARAMS.replace(/\bpools=\d+/, `pools=${pools}`).replace(/\bframe-threads=\d+/, `frame-threads=${frameThreads}`);
}

/** The encoder's arguments for one of the show's finished clips (frames [from, to) of the master). */
export function clipArgs({ opts, input, out, fps, from, to, screenW, screenH }) {
  const seek = Boolean(opts.seekCut);
  if (opts.hevc && opts.hevcVt) return hevcVtEncodeArgs({ input, out, fps, q: opts.vtQ, from, to, screenW, screenH, seek });
  const x265Params = opts.x265Threads ? x265ThreadParams(opts.x265Threads) : undefined;
  // --quick: the fast preset (otherwise the encoders' own default, "slow")
  const quick = (codec) => (opts.quick ? { preset: QUICK_PRESET[codec] } : {});
  return opts.hevc ? hevcEncodeArgs({ input, out, fps, crf: opts.hevcCrf, from, to, screenW, screenH, seek, x265Params, ...quick("x265") })
    : opts.wide ? wideEncodeArgs({ input, out, fps, crf: opts.wideCrf, from, to, screenW, screenH, seek, ...quick("x264") })
    : clipEncodeArgs({ input, out, fps, from, to });
}

/** Source folders and files whose contents go into the clip store's code hash (tests and notes are left out). */
const CODE_PATHS = [
  "living-frame/src", "living-frame/index.html", "living-frame/vite.config.ts", "living-frame/tsconfig.json", "living-frame/package.json", "living-frame/package-lock.json",
  "character-lab/src", "character-lab/entries", "character-lab/package.json", "character-lab/package-lock.json",
  "shared", "perception/src", "perception/package.json", "loops/make-loop.mjs", "loops/lib",
];

function installedVersion(dir, pkg) {
  try {
    return JSON.parse(readFileSync(join(dir, "node_modules", pkg, "package.json"), "utf8")).version;
  } catch {
    return null;
  }
}

/** The tools whose versions can change a clip's bytes: Chrome (without its patch number, chromeKeyVersion) and its GPU renderer, ffmpeg and x265, three and the Looking Glass library as installed, macOS. */
function toolVersions({ chrome, gl }) {
  const ff = execFileSync(FFMPEG, ["-hide_banner", "-version"], { encoding: "utf8" }).split("\n").filter((l) => /^(ffmpeg version|lib[a-z]+ )/.test(l.trim())).map((l) => l.trim().replace(/\s+/g, " "));
  let x265 = null;
  try {
    x265 = realpathSync(existsSync("/opt/homebrew/opt/x265") ? "/opt/homebrew/opt/x265" : "/usr/local/opt/x265");
  } catch {}
  return { chrome: chromeKeyVersion(chrome), gl, ffmpeg: ff, x265, three: installedVersion(LIVING, "three"), lookingGlass: installedVersion(LIVING, "@lookingglass/webxr"), os: `${platform()} ${release()}` };
}

/**
 * The clip store's part before the take (--clip-store): each clip's key, the stored copies found,
 * and a check of every one against today's page (its sample frames drawn now and hashed; any
 * difference and the clip is filmed again, its stored copy deleted). Returns { store, keys, reuse,
 * code, tools }; `reuse` maps clip names to the stored entries to use.
 */
async function checkStore({ opts, tl, plan, info, toolchain, page, collector, startCycle, say, report, memory }) {
  const t0 = Date.now();
  memory.setPhase("store check");
  const fps = tl.fps;
  const { screenW, screenH } = info.calibration;
  const store = openStore(opts.clipStore);
  const files = sourceFiles(ROOT, CODE_PATHS);
  const code = codeHash(ROOT, files);
  const tools = toolVersions({ chrome: toolchain.chrome ?? null, gl: info.gl?.renderer ?? null });
  const window = dayWindow(tl.hologram);
  const take = { script: tl, page: mergePage(tl.page, opts.page), views: opts.views, cat: opts.cat, fps, calibration: info.calibration };
  const keys = new Map();
  const found = new Map();
  const mismatches = [];
  for (const c of tl.clips) {
    const day = showsDay(c, window);
    // how the clip is cut and how many threads encode it change no frame of it: left out of the key
    const encode = { args: clipArgs({ opts: { ...opts, seekCut: false, x265Threads: null }, input: "<master>", out: "<clip>", fps, from: 0, to: c.to - c.from, screenW, screenH }), sidecar: finishedSidecar(c, { wide: opts.wide }) };
    const k = clipKey({ clip: c, day, take, encode, code, tools });
    keys.set(c.name, { ...k, day });
    const e = store.lookup(k.key);
    if (!e) continue;
    if (sampleFrames(c).some((f) => typeof e.samples?.[f] !== "string")) {
      store.remove(k.key);
      mismatches.push({ clip: c.name, frame: null, why: "the stored entry lacks sample hashes" });
      continue;
    }
    found.set(c.name, e);
  }
  const reuse = new Map();
  let checked = 0;
  if (found.size) {
    const want = new Map();
    for (const [name, e] of found) for (const [f, h] of Object.entries(e.samples)) want.set(Number(f), { name, hash: h });
    const { step } = await startCycle();
    for (let k = 0; k < plan.first; k++) await step(k);
    await page.call("enter");
    const buf = Buffer.allocUnsafe(screenW * screenH * 4);
    // The first picture after entering the session is not the same as later ones (measured 3 Dec:
    // 01-sleep's frame 0 failed the check when it was the first capture; in the take the centre-view
    // capture of the join frame 0 always comes first). One capture to throw away, as the take has.
    {
      const want = collector.expect("s-warm", ["canvas"], 180_000, { canvas: buf });
      await page.call("capture", { url: collector.url, tag: "s-warm", quilt: false, canvas: true });
      await want;
      await page.send("HeapProfiler.collectGarbage");
    }
    const bad = new Map();
    for (let k = plan.first; k < plan.first + tl.cycleFrames; k++) {
      const i = k - plan.first;
      await step(k);
      const w = want.get(i);
      if (!w || bad.has(w.name)) continue;
      const tag = `s${k}`;
      const got = collector.expect(tag, ["canvas"], 180_000, { canvas: buf });
      let cr;
      try {
        cr = await page.call("capture", { url: collector.url, tag, quilt: false, canvas: true });
      } catch (err) {
        collector.cancel(tag);
        throw err;
      }
      const c = (await got).canvas;
      await page.send("HeapProfiler.collectGarbage");
      if (c.width !== screenW || c.height !== screenH || !cr.canvas.exact) throw new Error(`clip store check, frame ${i}: the interlaced picture is ${c.width}x${c.height}, not ${screenW}x${screenH}`);
      checked++;
      if (sha256(c.data) !== w.hash) bad.set(w.name, i);
    }
    for (const [name, e] of found) {
      if (bad.has(name)) {
        store.remove(keys.get(name).key);
        mismatches.push({ clip: name, frame: bad.get(name), why: "a sample frame differs from today's page" });
        say(`clip store: ${name} differs from today's page at frame ${bad.get(name)}; filming it again (stored copy deleted)`);
      } else reuse.set(name, e);
    }
  }
  report.store = {
    dir: shown(opts.clipStore),
    dayWindow: window,
    code,
    codeFiles: files.length,
    // chromeFull: the exact Chrome that ran (not in the key, which drops its patch number)
    tools: { ...tools, chromeFull: toolchain.chrome ?? null },
    clips: tl.clips.map((c) => ({ name: c.name, showsDay: keys.get(c.name).day, key: keys.get(c.name).key, found: found.has(c.name), reused: reuse.has(c.name) })),
    checkedFrames: checked,
    mismatches,
    checkSeconds: Math.round((Date.now() - t0) / 100) / 10,
  };
  say(`clip store: ${reuse.size} of ${tl.clips.length} clips reused (${[...reuse.keys()].join(", ") || "none"}); ${checked} stored frames checked against today's page, ${mismatches.length} clips refused`);
  return { store, keys, reuse, code, tools };
}

/**
 * The show's cycle on the page (timeline mode): returns `startCycle()`, which gives a fresh cat the
 * show's settings and resolves { set, director, played, step }, `step(k)` telling the cat its plays
 * at take frame k.
 */
function showCycleStarter({ page, tl }) {
  const fps = tl.fps;
  const showArgs = { cat: { home: tl.cat.home, periodS: tl.cat.breathFrames / fps, leaveZ: tl.cat.leaveZ }, timeline: { fps, cycleFrames: tl.cycleFrames, hologram: tl.hologram } };
  /** A fresh cat with the show's settings, and a stepper that tells it its plays frame by frame. */
  return async () => {
    await page.call("resetCat");
    const set = await page.call("setShow", showArgs);
    const director = catDirector(tl);
    const played = [];
    const step = async (k) => {
      const plays = director.plays(k);
      const frameMs = (k * 1000) / fps;
      const toStep = stepsForFrame(k, fps);
      let r = null;
      if (!plays.length) r = await page.call("step", { frameMs, toStep, play: null });
      for (const p of plays) {
        r = await page.call("step", { frameMs, toStep, play: p });
        played.push({ frame: k, cycle: Math.floor(k / tl.cycleFrames), cycleFrame: k % tl.cycleFrames, play: p });
      }
      director.observe(r.action);
      return r;
    };
    return { set, director, played, step };
  };
}

async function timelineTake({ opts, page, collector, info, say, log, report, memory, outDir, workDir, timings, lap, stopHelpers, toolchain = {} }) {
  const tl = opts.timeline;
  const fps = tl.fps;
  const { screenW, screenH } = info.calibration;
  const { columns, rows, quiltWidth, quiltHeight } = info.preset;
  const views = columns * rows;
  const tileW = quiltWidth / columns;
  const tileH = quiltHeight / rows;
  const mid = centreViewIndex(views);
  if (!info.weather?.built) throw new Error("the timeline needs the weather hologram: weather=1 in the script's page settings");
  if (info.button?.status !== "ready") report.warnings.push("no tap button on the page (button=1): the tap presses nothing");

  // ---- the show's settings, then the unfilmed cycles ----
  let since = Date.now();
  const plan = takePlan(tl);
  const startCycle = showCycleStarter({ page, tl });
  // ---- the clip store (--clip-store): which stored clips to reuse, checked against today's page ----
  const store = opts.clipStore ? await checkStore({ opts, tl, plan, info, toolchain, page, collector, startCycle, say, report, memory }) : null;
  if (store) {
    lap("storeCheckSeconds", since);
    since = Date.now();
  }
  const reuse = store?.reuse ?? new Map();
  const reuseMode = reuse.size > 0;
  memory.setPhase("preroll");
  const { set, director, played, step } = await startCycle();
  report.timeline = {
    script: shown(opts.timelinePath),
    fps,
    cycleFrames: tl.cycleFrames,
    cycleSeconds: round(tl.cycleFrames / fps, 3),
    prerollCycles: tl.prerollCycles,
    filmed: { what: "take frames (the filmed cycle and one frame more)", from: plan.first, to: plan.last },
    cat: tl.cat,
    hologram: set.timeline,
    clips: tl.clips,
  };
  for (let k = 0; k < plan.first; k++) {
    await step(k);
    if (k % 600 === 0) say(`unfilmed cycle: frame ${k} of ${plan.first}`);
  }
  if (director.waiting) throw new Error(`the cat never settled for ${director.waiting.play} in the unfilmed cycle`);
  lap("prerollSeconds", since);

  // ---- the filmed cycle ----
  since = Date.now();
  memory.setPhase("capture");
  const entered = await page.call("enter");
  await page.send("HeapProfiler.enable");
  say(`session: presenting ${entered.presenting}, canvas ${entered.canvas.width}x${entered.canvas.height}; filming take frames ${plan.first} to ${plan.last} (${plan.frames} frames, the interlaced picture only)`);
  const masterPath = join(workDir, `${opts.name}-${views}v-interlaced-master.mkv`);
  const anyFresh = !reuseMode || tl.clips.some((c) => !reuse.has(c.name));
  const master = anyFresh ? frameWriter(masterArgs({ width: screenW, height: screenH, fps, out: masterPath }), { log, label: "interlaced master" }) : null;
  const bufs = [Buffer.allocUnsafe(screenW * screenH * 4), Buffer.allocUnsafe(screenW * screenH * 4)];
  const keep = new Set(framesToKeep(tl));
  const kept = new Map();
  const centre = new Map();
  const checkAt = new Map(tl.checks.map((c) => [c.at, c]));
  const checkTiles = [];
  const joins = joinList(tl);
  // ordinary frame-to-frame steps are measured near the joins only (30 frames either side)
  const near = new Set();
  for (const j of joins) for (let d = -30; d <= 30; d++) for (const f of [j.last + d, j.first + d]) if (f > 0 && f <= tl.cycleFrames) near.add(f);
  const stepAt = new Map();
  const actions = [];
  const frameTimes = { pageTotal: [], node: [], step: [], pageDraw: [], pageRead: [], pagePost: [], captureCall: [], collectorWait: [], gc: [], masterWrite: [], joinStats: [] };
  // Reusing stored clips: the master holds only the frames of the clips filmed today; of the
  // reused clips only the joins' frames and the script's checks are drawn.
  const clipAt = (i) => tl.clips.find((c) => i >= c.from && i < c.to) ?? null;
  const inMaster = (i) => !reuseMode || (i < tl.cycleFrames && !reuse.has(clipAt(i).name));
  const sampleAt = new Set();
  if (store) for (const c of tl.clips) if (!reuse.has(c.name)) for (const f of sampleFrames(c)) sampleAt.add(f);
  const sampleHash = new Map();
  const masterFrom = new Map();
  let written = 0;
  let prevIndex = -2;
  let prev = null;
  for (let k = plan.first; k <= plan.last; k++) {
    const i = k - plan.first;
    const ts = Date.now();
    const r = await step(k);
    frameTimes.step.push(Date.now() - ts);
    if (!actions.length || actions[actions.length - 1].action !== r.action) actions.push({ frame: i, seconds: round(i / fps, 2), action: r.action });
    if (reuseMode && !inMaster(i) && !keep.has(i) && !checkAt.has(i)) continue;
    if (keep.has(i)) {
      await page.call("setInline", "center");
      const want = collector.expect(`c${i}`, ["canvas"]);
      await page.call("capture", { url: collector.url, tag: `c${i}`, quilt: false, canvas: true });
      const got = await want;
      centre.set(i, downRgb(got.canvas.data, got.canvas.width, got.canvas.height, 4));
      await page.call("setInline", "lenticular");
      await page.send("HeapProfiler.collectGarbage");
    }
    if (checkAt.has(i) && i < tl.cycleFrames) {
      const want = collector.expect(`q${i}`, ["quilt"]);
      await page.call("capture", { url: collector.url, tag: `q${i}`, quilt: true, canvas: false });
      const q = (await want).quilt.data;
      for (const v of [0, mid, views - 1]) checkTiles.push({ rgb: flippedRgb(extractTileGL(q, quiltWidth, v, columns, rows, tileW, tileH), tileW, tileH), w: tileW, h: tileH, label: `${i}  ${v}` });
      await page.send("HeapProfiler.collectGarbage");
    }
    const tn = Date.now();
    const tag = `f${k}`;
    const want = collector.expect(tag, ["canvas"], 180_000, { canvas: bufs[k % 2] });
    let cr;
    try {
      cr = await page.call("capture", { url: collector.url, tag, quilt: false, canvas: true });
    } catch (err) {
      collector.cancel(tag);
      throw err;
    }
    const tc = Date.now();
    const got = await want;
    const tg = Date.now();
    await page.send("HeapProfiler.collectGarbage");
    const tw = Date.now();
    const c = got.canvas;
    if (c.width !== screenW || c.height !== screenH || !cr.canvas.exact) throw new Error(`frame ${i}: the interlaced picture is ${c.width}x${c.height}, not this Go's ${screenW}x${screenH}`);
    if (inMaster(i)) {
      if (reuseMode && !masterFrom.has(clipAt(i).name)) masterFrom.set(clipAt(i).name, written);
      await master.write(c.data);
      written++;
    }
    const td = Date.now();
    if (prev && near.has(i) && prevIndex === i - 1) stepAt.set(i, diffStats(prev, c.data).mean);
    if (sampleAt.has(i)) sampleHash.set(i, sha256(c.data));
    if (keep.has(i)) kept.set(i, Buffer.from(c.data));
    prev = c.data;
    prevIndex = i;
    frameTimes.pageTotal.push(cr.totalMs);
    frameTimes.node.push(Date.now() - tn);
    // where a frame's time goes (report only): the page's own split, then the tool's waits
    frameTimes.pageDraw.push(cr.drawMs);
    frameTimes.pageRead.push(cr.readMs);
    frameTimes.pagePost.push(cr.postMs);
    frameTimes.captureCall.push(tc - tn);
    frameTimes.collectorWait.push(tg - tc);
    frameTimes.gc.push(tw - tg);
    frameTimes.masterWrite.push(td - tw);
    frameTimes.joinStats.push(Date.now() - td);
    if (i % 150 === 0) say(`filmed frame ${i + 1} of ${plan.frames} (${Math.round(cr.totalMs)} ms in the page)`);
  }
  if (director.waiting) throw new Error(`the cat never settled for ${director.waiting.play} in the filmed cycle`);
  if (process.env.LOOPS_FRAME_PROBE) {
    report.frameProbe = await frameProbe({ page, collector });
    say(`frame probe: ${JSON.stringify(report.frameProbe)}`);
  }
  await page.call("exit").catch(() => {});
  lap("captureSeconds", since);
  report.capture = { frames: plan.frames, ...(store ? { filmedFrames: frameTimes.node.length, masterFrames: written } : {}), secondsPerFrame: round(timings.captureSeconds / plan.frames, 3), perFrameMs: Object.fromEntries(Object.entries(frameTimes).map(([key, v]) => [key, summary(v)])), catActions: actions, played: played.filter((p) => p.frame >= plan.first).map((p) => ({ ...p, frame: p.frame - plan.first })), playedBefore: played.filter((p) => p.frame < plan.first) };
  await stopHelpers();
  say(`stopped Chrome and the dev server; filming took ${timings.captureSeconds} s (${report.capture.secondsPerFrame} s a frame)`);
  memory.setPhase("master");
  since = Date.now();
  if (master) await master.close();
  prev = null;
  bufs.length = 0;
  lap("masterCloseSeconds", since);
  const mp = master ? await probe(masterPath) : null;
  if (mp && Number(mp.stream.nb_read_packets) !== written) throw new Error(`the master has ${mp.stream.nb_read_packets} frames, ${written} were filmed into it`);
  // the reused clips' steps near their ends, as measured when they were filmed
  for (const e of reuse.values()) for (const [f, v] of Object.entries(e.steps ?? {})) if (!stepAt.has(Number(f))) stepAt.set(Number(f), v);

  // ---- the joins, on the lossless picture ----
  const median = (v) => (v.length ? percentile([...v].sort((a, b) => a - b), 0.5) : null);
  const joinsOut = joins.map((j) => {
    const seam = diffStats(kept.get(j.last), kept.get(j.first));
    const closure = diffStats(kept.get(j.next), kept.get(j.first));
    const around = [];
    for (let d = 0; d < 30; d++) for (const f of [j.last - d, j.first + 1 + d]) if (stepAt.has(f)) around.push(stepAt.get(f));
    const ordinary = median(around);
    const cs = diffStats(centre.get(j.last).rgb, centre.get(j.first).rgb, { channels: 3 });
    const cc = diffStats(centre.get(j.next).rgb, centre.get(j.first).rgb, { channels: 3 });
    return {
      join: `${j.from} -> ${j.to}`,
      loop: j.loop,
      frames: { last: j.last, first: j.first, takeNext: j.next },
      seam: { what: "the last frame against the frame shown after it (interlaced, lossless; 0..255)", mean: round(seam.mean), p999: seam.p999, max: seam.max },
      closure: { what: "the frame that would follow the last in the take against the frame shown instead (0 for a straight join)", mean: round(closure.mean, 5), max: closure.max },
      ordinaryStepMedian: ordinary === null ? null : round(ordinary),
      seamToOrdinary: ordinary ? round(seam.mean / ordinary, 2) : null,
      centreView: { seamMean: round(cs.mean), closureMean: round(cc.mean, 5), closureMax: cc.max },
    };
  });
  report.joins = joinsOut;
  for (const j of joinsOut) say(`join ${j.join}: seam ${j.seam.mean} (ordinary step ${j.ordinaryStepMedian}), closure ${j.closure.mean} (largest ${j.closure.max}); centre view closure ${j.centreView.closureMean}`);

  // ---- contact sheets: every join (last | first, centre view), and the check frames' views ----
  memory.setPhase("sheets");
  const tiles = [];
  for (const j of joins) {
    const tag = `${j.from.slice(0, 2)}-${j.to.slice(0, 2)}`;
    tiles.push({ ...centre.get(j.last), label: `${tag}  ${j.last}` }, { ...centre.get(j.first), label: `${tag}  ${j.first}` });
  }
  const joinsSheet = join(outDir, `${opts.name}-joins-centre.png`);
  await writeSheetPng(composeSheet(tiles, { columns: 4 }), joinsSheet, workDir, log);
  const outputs = [{ kind: "contact sheet: every join, the last frame then the frame shown after it (centre view, a quarter size; label: clips, filmed frame)", ...fileInfo(joinsSheet) }];
  if (checkTiles.length) {
    const checksSheet = join(outDir, `${opts.name}-checks-views.png`);
    await writeSheetPng(composeSheet(checkTiles, { columns: 3 }), checksSheet, workDir, log);
    outputs.push({ kind: `the script's check frames in views 0, ${mid} (centre) and ${views - 1} (label: filmed frame, view)`, ...fileInfo(checksSheet) });
  }
  kept.clear();
  centre.clear();
  if (opts.filmOnly) {
    report.masters = [fileInfo(masterPath)];
    report.outputs = outputs;
    say(`--film-only: no clips encoded; the lossless master is ${shown(masterPath)}`);
    return;
  }

  // ---- the clips ----
  const clipsOut = [];
  const ends = new Map();
  if (opts.wide && mp) wideSourceCheck({ file: shown(masterPath), pixFmt: mp.stream.pix_fmt, encoderSettings: readEncoderSettings(masterPath) });
  // the clip as the Go shows it (RGB, screen sized): the left columns of a 1472 clip, or a wide clip squeezed
  const shownVf = opts.wide ? wideShownFilter({ screenW, screenH }) : `crop=${screenW}:${screenH}:0:0,${fromYuvFilter()}`;
  // --encode-jobs n: the clips filmed today are encoded n at a time, longest first, before the checks below
  const encodedIn = new Map();
  if (opts.encodeJobs > 1) {
    const todo = tl.clips.filter((c) => !reuse.has(c.name)).sort((a, b) => b.to - b.from - (a.to - a.from));
    memory.setPhase(`encode ${opts.encodeJobs} at once`);
    const t0 = Date.now();
    let next = 0;
    const lane = async () => {
      while (next < todo.length) {
        const c = todo[next++];
        const t = Date.now();
        const from = reuseMode ? masterFrom.get(c.name) : c.from;
        await runFfmpeg(clipArgs({ opts, input: masterPath, out: join(outDir, `${c.name}.mp4`), fps, from, to: from + (c.to - c.from), screenW, screenH }), { log, label: c.name });
        encodedIn.set(c.name, round((Date.now() - t) / 1000, 1));
        say(`encoded ${c.name}.mp4 in ${encodedIn.get(c.name)} s (${opts.encodeJobs} at once)`);
      }
    };
    await Promise.all(Array.from({ length: Math.min(opts.encodeJobs, todo.length) }, lane));
    lap("encodeAllSeconds", t0);
  }
  for (const c of tl.clips) {
    since = Date.now();
    const out = join(outDir, `${c.name}.mp4`);
    const stored = reuse.get(c.name);
    if (encodedIn.has(c.name)) {
      memory.setPhase(`check ${c.name}`);
    } else if (stored) {
      memory.setPhase(`reuse ${c.name}`);
      cloneFile(stored.clipPath, out);
    } else {
      memory.setPhase(`encode ${c.name}`);
      const from = reuseMode ? masterFrom.get(c.name) : c.from;
      await runFfmpeg(clipArgs({ opts, input: masterPath, out, fps, from, to: from + (c.to - c.from), screenW, screenH }), { log, label: c.name });
    }
    const sidecar = finishedSidecar(c, { wide: opts.wide });
    writeFileSync(`${out}.json`, JSON.stringify(sidecar) + "\n");
    const pr = await probe(out);
    const n = Number(pr.stream.nb_read_packets);
    if (n !== c.to - c.from) throw new Error(`${c.name}: ${n} frames encoded, ${c.to - c.from} cut`);
    // its first and last frames as the Go shows them, for the joins as played
    const fl = [];
    await decodeFrames(out, { width: screenW, height: screenH, vf: `select=eq(n\\,0)+eq(n\\,${n - 1}),${shownVf}`, onFrame: (f) => fl.push(Buffer.from(f)), log });
    ends.set(c.name, { first: fl[0], last: fl[fl.length - 1] });
    const md5 = createHash("md5").update(readFileSync(out)).digest("hex");
    const clipOut = { name: c.name, file: shown(out), sidecar, frames: n, seconds: round(n / fps, 3), repeat: c.repeat, playsSeconds: round((n * c.repeat) / fps, 2), filmedFrames: [c.from, c.to], bytes: statSync(out).size, mb: round(statSync(out).size / 1e6, 2), md5, codec: pr.stream.codec_name, profile: pr.stream.profile, level: pr.stream.level, pixFmt: pr.stream.pix_fmt, width: pr.stream.width, height: pr.stream.height, mbitPerSecond: round(Number(pr.stream.bit_rate) / 1e6, 2), encodeSeconds: encodedIn.has(c.name) ? (timings[`encode_${c.name}_seconds`] = encodedIn.get(c.name)) : lap(`${stored ? "reuse" : "encode"}_${c.name}_seconds`, since) };
    if (store) {
      const k = store.keys.get(c.name);
      clipOut.store = stored ? "reused" : "new";
      clipOut.storeKey = k.key;
      if (stored) {
        if (md5 !== stored.file.md5) throw new Error(`${c.name}: the copy from the clip store has md5 ${md5}, the store says ${stored.file.md5}`);
        store.store.used(k.key);
      } else {
        const samples = sampleFrames(c);
        const missing = samples.filter((f) => !sampleHash.has(f));
        if (missing.length) throw new Error(`${c.name}: no sample hash for frames ${missing.join(", ")}`);
        store.store.put(k.key, out, { ingredients: k.ingredients, clip: clipOut, samples: Object.fromEntries(samples.map((f) => [f, sampleHash.get(f)])), steps: Object.fromEntries(stepFrames(c).filter((f) => stepAt.has(f)).map((f) => [f, stepAt.get(f)])) });
      }
    }
    clipsOut.push(clipOut);
    say(`${stored ? "reused from the clip store" : "encoded"} ${c.name}.mp4: ${n} frames, ${round(statSync(out).size / 1e6, 2)} MB, sidecar ${JSON.stringify(sidecar)}`);
  }
  for (const j of joins) {
    const d = diffStats(ends.get(j.from).last, ends.get(j.to).first, { channels: 3 });
    const r = joinsOut.find((x) => x.join === `${j.from} -> ${j.to}`);
    r.asPlayed = { what: `the encoded clips: last frame of one against the first of the next, as decoded (RGB, ${opts.wide ? "the wide clips squeezed to the screen's columns" : "the 1440 shown columns"})`, mean: round(d.mean), p999: d.p999, max: d.max };
  }
  ends.clear();
  if (store) {
    const gone = store.store.prune({ code: store.code, tools: store.tools, maxBytes: opts.clipStoreMaxBytes });
    report.store.pruned = gone;
    report.store.entries = store.store.list().length;
    if (gone.length) say(`clip store: deleted ${gone.length} entries (made by other code or tools, or beyond the size limit)`);
  }
  if (opts.keepMasters && master) report.masters = [fileInfo(masterPath)];
  else {
    rmSync(workDir, { recursive: true, force: true });
    report.masters = "deleted (pass --keep-masters to keep the lossless master)";
  }

  // ---- the manifest ----
  const manifest = {
    show: opts.name,
    made: stamp(),
    script: shown(opts.timelinePath),
    page: mergePage(tl.page, opts.page),
    views,
    fps,
    picture: opts.hevc && opts.hevcVt
      ? `${2 * screenW}x${screenH} H.265, double-wide from the Mac's hardware encoder at q ${opts.vtQ} (each column of the ${screenW}-wide interlaced picture for ${info.calibration.serial} twice, colour at full width; sidecar "wide": 2, needs the go-player 0005 build; not yet frame-checked on the Go)`
      : opts.hevc
      ? `${2 * screenW}x${screenH} H.265, double-wide at x265 CRF ${opts.hevcCrf} (each column of the ${screenW}-wide interlaced picture for ${info.calibration.serial} twice, colour at full width; sidecar "wide": 2, needs the go-player 0005 build: without it the Go prepares H.265 clips for minutes)`
      : opts.wide
      ? `${2 * screenW}x${screenH} H.264, double-wide at CRF ${opts.wideCrf} (each column of the ${screenW}-wide interlaced picture for ${info.calibration.serial} twice, colour at full width; sidecar "wide": 2, needs the go-player 0003 build)`
      : `${goPaddedWidth(screenW)}x${screenH} H.264 (the left ${screenW} columns are the interlaced picture for ${info.calibration.serial}; the rest is black)`,
    clips: clipsOut,
    roundSeconds: round(clipsOut.reduce((a, c) => a + c.playsSeconds, 0), 2),
    joins: joinsOut.map((j) => ({ join: j.join, seamMean: j.seam.mean, ordinaryStepMedian: j.ordinaryStepMedian, closureMean: j.closure.mean, closureMax: j.closure.max, centreClosureMean: j.centreView.closureMean, asPlayedMean: j.asPlayed.mean })),
    ...(store ? { clipStore: { reused: clipsOut.filter((c) => c.store === "reused").map((c) => c.name), filmed: clipsOut.filter((c) => c.store === "new").map((c) => c.name) } } : {}),
  };
  const manifestPath = join(outDir, `${opts.name}-manifest.json`);
  writeFileSync(manifestPath, JSON.stringify(manifest, null, 2) + "\n");
  outputs.push({ kind: "manifest: clips, lengths, repeats, checksums, joins", ...fileInfo(manifestPath) });
  report.outputs = [...clipsOut.map((c) => ({ kind: `clip ${c.name} (finished, ${c.width}x${c.height}; sidecar ${JSON.stringify(c.sidecar)})`, file: c.file, bytes: c.bytes, mb: c.mb })), ...outputs];
  say(`round of the show on the Go: ${manifest.roundSeconds} s`);
}

// ---------------------------------------------------------------------------------------------
// A part of a scene as one finished clip (--at, --from/--to; quick looks: tools/look.mjs)

/**
 * Films a part of a scene and encodes it as one finished clip with its sidecar. With --timeline the
 * script's cycle as the show's take has it (the unfilmed cycles first, so the cat is exactly where
 * the show has it), otherwise scene time from 0 with the cat idle (--action none). Nothing is drawn
 * until the part's first frame; then one capture is thrown away (the first picture after entering
 * the session differs from later ones, LESSONS.md), and only the woven picture is filmed, into a
 * lossless master. A still (--at) is its one picture written --hold-seconds long. Also the centre
 * view of the first, middle and last frames (a still: its one picture) as <name>-centre.png.
 */
async function partTake({ opts, page, collector, info, say, log, report, memory, outDir, workDir, timings, lap, stopHelpers }) {
  const tl = opts.timeline;
  const part = opts.part;
  const fps = opts.fps;
  const { screenW, screenH } = info.calibration;
  const views = info.preset.columns * info.preset.rows;
  if (tl && !info.weather?.built) throw new Error("the timeline needs the weather hologram: weather=1 in the script's page settings");

  // ---- step to the part's first frame without drawing ----
  let since = Date.now();
  memory.setPhase("step");
  let step;
  let first = 0;
  if (tl) {
    const cycle = await showCycleStarter({ page, tl })();
    step = cycle.step;
    first = takePlan(tl).first;
  } else {
    await page.call("resetCat");
    step = (k) => page.call("step", frameStep(k, { fps, actionFrame: -1, action: "none" }));
  }
  if (opts.noCat) await page.call("setCatShown", false);
  const start = first + part.from;
  const end = first + part.to;
  for (let k = 0; k < start; k++) await step(k);
  lap("stepSeconds", since);
  say(`stepped to ${tl ? `frame ${part.from} of the script's cycle (take frame ${start})` : `scene frame ${start}`} without drawing in ${timings.stepSeconds} s`);

  // ---- film the part: the woven picture only ----
  since = Date.now();
  memory.setPhase("capture");
  const entered = await page.call("enter");
  await page.send("HeapProfiler.enable");
  say(`session: presenting ${entered.presenting}; filming ${part.still ? `one picture, written ${part.holdFrames} times (${round(part.holdFrames / fps, 2)} s)` : `${part.frames} frames (${round(part.frames / fps, 2)} s)`}`);
  const bufs = [Buffer.allocUnsafe(screenW * screenH * 4), Buffer.allocUnsafe(screenW * screenH * 4)];
  {
    const want = collector.expect("warm", ["canvas"], 180_000, { canvas: bufs[1] });
    await page.call("capture", { url: collector.url, tag: "warm", quilt: false, canvas: true });
    await want;
    await page.send("HeapProfiler.collectGarbage");
  }
  const masterPath = join(workDir, `${opts.name}-${views}v-part-master.mkv`);
  const master = frameWriter(masterArgs({ width: screenW, height: screenH, fps, out: masterPath }), { log, label: "part master" });
  const sheetAt = new Set(part.still ? [0] : [0, Math.floor((part.frames - 1) / 2), part.frames - 1]);
  const tiles = [];
  const pageMs = [];
  const frameSha256 = {};
  let written = 0;
  for (let k = start; k < end; k++) {
    const i = k - start;
    await step(k);
    if (sheetAt.has(i)) {
      await page.call("setInline", "center");
      const want = collector.expect(`c${k}`, ["canvas"]);
      await page.call("capture", { url: collector.url, tag: `c${k}`, quilt: false, canvas: true });
      const got = await want;
      tiles.push({ ...downRgb(got.canvas.data, got.canvas.width, got.canvas.height, 2), label: `${part.from + i}` });
      await page.call("setInline", "lenticular");
      await page.send("HeapProfiler.collectGarbage");
    }
    const tag = `p${k}`;
    const want = collector.expect(tag, ["canvas"], 180_000, { canvas: bufs[i % 2] });
    let cr;
    try {
      cr = await page.call("capture", { url: collector.url, tag, quilt: false, canvas: true });
    } catch (err) {
      collector.cancel(tag);
      throw err;
    }
    const c = (await want).canvas;
    await page.send("HeapProfiler.collectGarbage");
    if (c.width !== screenW || c.height !== screenH || !cr.canvas.exact) throw new Error(`frame ${part.from + i}: the interlaced picture is ${c.width}x${c.height}, not this Go's ${screenW}x${screenH}`);
    pageMs.push(cr.totalMs);
    // as the clip store hashes its sample frames: the same frame of the show must give the same hash
    if (i === 0 || k === end - 1) frameSha256[part.from + i] = sha256(c.data);
    for (let j = 0; j < (part.still ? part.holdFrames : 1); j++) {
      await master.write(c.data);
      written++;
    }
    if (i % 60 === 0) say(`filmed frame ${i + 1} of ${part.frames} (${Math.round(cr.totalMs)} ms in the page)`);
  }
  await page.call("exit").catch(() => {});
  lap("captureSeconds", since);
  await stopHelpers();
  say(`stopped Chrome and the dev server; filming took ${timings.captureSeconds} s`);
  memory.setPhase("master");
  since = Date.now();
  await master.close();
  bufs.length = 0;
  lap("masterCloseSeconds", since);
  const mp = await probe(masterPath);
  if (Number(mp.stream.nb_read_packets) !== written || written !== part.written) throw new Error(`the master has ${mp.stream.nb_read_packets} frames, ${written} were written (${part.written} planned)`);

  // ---- the centre view for the chat, then the clip ----
  memory.setPhase("encode");
  since = Date.now();
  const sheetPath = join(outDir, `${opts.name}-centre.png`);
  await writeSheetPng(composeSheet(tiles, { columns: tiles.length }), sheetPath, workDir, log);
  lap("sheetSeconds", since);
  since = Date.now();
  if (opts.wide) wideSourceCheck({ file: shown(masterPath), pixFmt: mp.stream.pix_fmt, encoderSettings: readEncoderSettings(masterPath) });
  const out = join(outDir, `${opts.name}.mp4`);
  await runFfmpeg(clipArgs({ opts, input: masterPath, out, fps, from: 0, to: written, screenW, screenH }), { log, label: "part" });
  lap("encodeSeconds", since);
  const sidecar = finishedSidecar({ repeat: opts.repeat ?? 1 }, { wide: opts.wide });
  const sidecarText = JSON.stringify(sidecar) + "\n";
  writeFileSync(`${out}.json`, sidecarText);
  const pr = await probe(out);
  const n = Number(pr.stream.nb_read_packets);
  if (n !== written) throw new Error(`${opts.name}.mp4: ${n} frames encoded, ${written} written`);
  const md5 = (b) => createHash("md5").update(b).digest("hex");
  const bytes = statSync(out).size;
  report.part = {
    scene: tl ? `the script's cycle, ${shown(opts.timelinePath)}` : "scene time from 0, the cat idle (--action none)",
    page: tl ? mergePage(tl.page, opts.page) : opts.page,
    cat: opts.noCat ? "hidden" : opts.cat,
    from: part.from,
    to: part.to,
    still: part.still,
    filmedFrames: part.frames,
    frames: n,
    seconds: round(n / fps, 3),
    repeat: sidecar.repeat,
    playsSeconds: round((n * sidecar.repeat) / fps, 2),
    quick: opts.quick,
    path: out,
    file: shown(out),
    bytes,
    md5: md5(readFileSync(out)),
    sidecar,
    sidecarPath: `${out}.json`,
    sidecarBytes: Buffer.byteLength(sidecarText),
    sidecarMd5: md5(sidecarText),
    centre: shown(sheetPath),
    codec: pr.stream.codec_name,
    profile: pr.stream.profile,
    pixFmt: pr.stream.pix_fmt,
    width: pr.stream.width,
    height: pr.stream.height,
    mbitPerSecond: round(Number(pr.stream.bit_rate) / 1e6, 2),
    pageMsPerFrame: summary(pageMs),
    frameSha256: { what: "sha256 of the woven picture as captured (RGBA, bottom row first), as the clip store hashes its sample frames", ...frameSha256 },
  };
  report.outputs = [
    { kind: `finished clip (${pr.stream.width}x${pr.stream.height} ${pr.stream.codec_name}; sidecar ${JSON.stringify(sidecar)})`, ...fileInfo(out) },
    { kind: "the centre view (half size): the part's first, middle and last frames, or the still", ...fileInfo(sheetPath) },
  ];
  if (opts.keepMasters) report.masters = [fileInfo(masterPath)];
  else {
    rmSync(workDir, { recursive: true, force: true });
    report.masters = "deleted (pass --keep-masters to keep the lossless master)";
  }
  say(`encoded ${opts.name}.mp4 in ${timings.encodeSeconds} s: ${n} frames, ${round(bytes / 1e6, 2)} MB, ${report.part.mbitPerSecond} Mbit/s, sidecar ${JSON.stringify(sidecar)}`);
}

// ---------------------------------------------------------------------------------------------

export async function main(argv = process.argv.slice(2)) {
  let opts;
  try {
    opts = parseCli(argv);
  } catch (err) {
    console.error(`${err.message}\n\n${USAGE}`);
    return 2;
  }
  if (opts.help) {
    console.log(USAGE);
    return 0;
  }
  for (const [what, path] of [["ffmpeg", FFMPEG], ["ffprobe", FFPROBE]]) if (!existsSync(path)) throw new Error(`${what} not found at ${path}`);

  const outDir = join(opts.out, opts.name);
  mkdirSync(outDir, { recursive: true });
  const workDir = join(outDir, `work-${opts.views}v`);
  mkdirSync(workDir, { recursive: true });
  const t0 = Date.now();
  const timings = {};
  const lap = (k, since) => (timings[k] = Math.round((Date.now() - since) / 100) / 10);

  // The run's log: the outputs folder, named per view preset (set once the quilt is known).
  const logPath = join(outDir, `${opts.name}-${opts.views}v-run.log`);
  writeFileSync(logPath, `loop maker run, started ${stamp()}\ncommand: node loops/make-loop.mjs ${argv.join(" ")}\n`);
  const log = (text) => appendFileSync(logPath, `${new Date().toISOString().slice(11, 23)} ${text}\n`);
  const say = (text) => {
    console.log(text);
    log(text);
  };

  const report = {
    tool: "loops/make-loop.mjs",
    started: stamp(),
    command: `node loops/make-loop.mjs ${argv.join(" ")}`,
    options: { ...opts, out: relative(ROOT, opts.out), workDir: undefined },
    warnings: [],
    live: [],
  };

  if (!(await portIsFree(opts.port))) throw new Error(`port ${opts.port} is taken; pass another --port`);
  if (opts.liveStatus) report.live.push({ when: "before", ...(await liveStatus()) });

  let vite = null;
  let chrome = null;
  let collector = null;
  let page = null;
  const profileDir = mkdtempSync(join(opts.workDir, "loops-chrome-"));
  const writers = [];
  let failed = false;
  /** Stops Chrome and the dev server (and, after a failure, the ffmpeg writers); removes the throwaway profile. */
  const cleanup = async () => {
    if (failed) for (const w of writers) w.kill?.();
    if (chrome) await stopProcess(chrome.proc).catch(() => {});
    if (vite) await stopProcess(vite.proc).catch(() => {});
    if (collector) await collector.close().catch(() => {});
    chrome = vite = collector = null;
    rmSync(profileDir, { recursive: true, force: true });
  };
  const onSignal = async () => {
    console.error("interrupted: stopping the dev server and Chrome");
    failed = true;
    await cleanup();
    process.exit(130);
  };
  process.once("SIGINT", onSignal);
  process.once("SIGTERM", onSignal);

  let names, info, plan, capture;
  // Memory of every process this run starts, sampled every 2 s into the report.
  const memory = startMemorySampler({ groups: () => ({ chrome: chrome?.proc.pid, vite: vite?.proc.pid }), ffmpeg: ffmpegRunning });
  try {
    // ---- start: collector, dev server, Chrome, the page ----
    let since = Date.now();
    collector = await startCollector({ log });
    vite = await startVite({ livingFrameDir: LIVING, port: opts.port, log });
    say(`dev server: ${vite.url} (pid ${vite.proc.pid})`);
    chrome = await startChrome({ profileDir, log });
    say(`headless Chrome: ${chrome.version.product} (pid ${chrome.proc.pid}), profile ${profileDir}`);
    const pageSettings = opts.timeline ? mergePage(opts.timeline.page, opts.page) : opts.page;
    const pageUrl = `${vite.url}?offline=1&cat=${encodeURIComponent(opts.cat)}&views=${encodeURIComponent(opts.views)}&inline=lenticular${pageSettings ? `&${pageSettings}` : ""}`;
    page = await CdpPage.open(chrome.cdp, pageUrl);
    page.onLog((line) => log(`page ${line}`));
    for (let i = 0; ; i++) {
      if (await page.evaluate("!!(window.__frame && window.__frame.offline)").catch(() => false)) break;
      if (i > 600) throw new Error("the page did not start offline mode within 60 s (see the run log)");
      await new Promise((r) => setTimeout(r, 100));
    }
    info = await page.call("ready", 60_000);
    lap("startSeconds", since);
    report.page = { url: pageUrl, gl: info.gl, calibration: info.calibration, bridge: info.bridge, popup: info.popup, camera: info.camera, scene: info.scene, cat: info.cat, weather: info.weather, button: info.button, preset: info.preset, views: info.views, seed: info.seed, simDt: info.simDt, warnings: info.warnings };
    if (info.warnings.length) report.warnings.push(...info.warnings.map((w) => `page: ${w}`));
    if (pageSettings && info.warnings.length) throw new Error(`the page refused a setting: ${info.warnings.join("; ")}`);
    if (opts.noCat) {
      await page.call("setCatShown", false);
      say("the cat is hidden in every frame (--no-cat)");
    }
    if (info.views !== opts.views) throw new Error(`the page refused --views ${opts.views} (it shows ${info.views}; see its warnings)`);
    if (info.calibration.source !== "saved") throw new Error(`the calibration is "${info.calibration.source}", not this Go's own. Fetch it first: node tools/get-calibration.mjs`);
    if (info.bridge === "connected") throw new Error("the page reached Looking Glass Bridge; offline mode must not");
    if (info.cat.entry !== opts.cat || info.cat.status !== "ready") throw new Error(`cat ${opts.cat} not on stage (${info.cat.entry}: ${info.cat.status} ${info.cat.error})`);
    if (/swiftshader|software/i.test(info.gl.renderer)) report.warnings.push(`WebGL is running in software (${info.gl.renderer}); frames will be slow`);
    const { columns, rows, quiltWidth, quiltHeight } = info.preset;
    const views = columns * rows;
    const tileW = quiltWidth / columns;
    const tileH = quiltHeight / rows;
    const aspect = info.calibration.screenW / info.calibration.screenH;
    names = outputNames({ name: opts.name, columns, rows, aspect, screenW: info.calibration.screenW, screenH: info.calibration.screenH });
    say(`page: ${info.gl.renderer}; calibration ${info.calibration.source} ${info.calibration.serial}; quilt ${columns}x${rows} at ${quiltWidth}x${quiltHeight} (tiles ${tileW}x${tileH}); cat ${info.cat.entry}`);

    if (opts.part) {
      await partTake({ opts, page, collector, info, say, log, report, memory, outDir, workDir, timings, lap, stopHelpers: cleanup });
      timings.totalSeconds = Math.round((Date.now() - t0) / 100) / 10;
      report.timings = timings;
      report.memory = await memory.stop();
      report.finished = stamp();
      const reportPath = join(outDir, `${opts.name}-${opts.views}v-report.json`);
      writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
      say(`\ndone in ${timings.totalSeconds} s: ${shown(report.part.path)}  (all numbers: ${shown(reportPath)})`);
      return 0;
    }

    if (opts.timeline) {
      await timelineTake({ opts, page, collector, info, say, log, report, memory, outDir, workDir, timings, lap, stopHelpers: cleanup, toolchain: { chrome: chrome.version.product } });
      timings.totalSeconds = Math.round((Date.now() - t0) / 100) / 10;
      report.timings = timings;
      report.memory = await memory.stop();
      report.finished = stamp();
      const reportPath = join(outDir, `${opts.name}-${opts.views}v-report.json`);
      writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
      say(`\ndone in ${timings.totalSeconds} s: ${shown(outDir)}/  (all numbers: ${shown(reportPath)})`);
      say(`peak memory of this run's processes together: ${report.memory.peakTotalMB} MB (during ${report.memory.peakTotalPhase}); per kind: ${Object.entries(report.memory.peakPerKindMB).map(([k, v]) => `${k} ${v}`).join(", ")}`);
      return 0;
    }

    // ---- plan: where the loop closes best (or as given) ----
    since = Date.now();
    memory.setPhase("search");
    const fps = opts.fps;
    const fadeFrames = Math.round(opts.fadeSeconds * fps);
    const noAction = opts.action === "none";
    // With no action and no cross-fade, nothing comes before the loop: it starts at frame 0.
    const preroll = noAction && opts.crossfade === "off" ? 0 : fadeFrames;
    const actionSeconds = ACTION_SECONDS[opts.action] ?? 3;
    const searchHashes = new Map();
    if (opts.plan) {
      plan = { ...opts.plan, source: "--plan" };
    } else if (noAction || opts.still) {
      plan = { actionFrame: noAction ? -1 : preroll, s: preroll, n: opts.still ? 1 : Math.round(opts.seconds * fps), source: noAction ? "--action none: frames from the start" : "--still" };
    } else {
      const target = Math.round(opts.seconds * fps);
      const lengthS = [opts.seconds * opts.lengthRange[0], opts.seconds * opts.lengthRange[1]];
      const candidates = [];
      const perCandidate = [];
      // The action's time sets which of the cat's own idle moments fall where: try several.
      for (let t = 4; t <= 16 + 1e-9; t += 0.5) {
        const A = Math.round(t * fps);
        const win = searchWindow({ fps, actionFrame: A, stillBefore: opts.stillBefore, lengthS, settleS: actionSeconds + SETTLE_S, window: 2 });
        if (win.sMin - fadeFrames - win.window < 0) continue;
        await page.call("resetCat");
        const pics = new Map();
        const hashes = [];
        for (let k = 0; k <= win.lastFrame; k++) {
          const r = await page.call("step", frameStep(k, { fps, actionFrame: A, action: opts.action }));
          hashes.push(r.hash);
          if (k < win.firstFrame) continue;
          const tag = `search-${A}-${k}`;
          const want = collector.expect(tag, ["preview"]);
          await page.call("preview", { url: collector.url, tag, ...PREVIEW });
          pics.set(k, rgbaToRgb((await want).preview.data));
        }
        const res = searchSeam((k) => pics.get(k), (a, b) => mseRGB(a, b, 3), win);
        searchHashes.set(A, hashes);
        for (const c of res.byLength) candidates.push({ actionFrame: A, ...c });
        const exact = res.byLength.find((c) => c.n === target);
        perCandidate.push({ actionSeconds: t, best: { s: res.best.s, n: res.best.n, seconds: round(res.best.n / fps, 3), cost: round(res.best.cost, 3) }, exactLength: exact ? { s: exact.s, cost: round(exact.cost, 3) } : null });
        log(`search: action at ${t} s: best loop ${res.best.n} frames from ${res.best.s}, cost ${res.best.cost.toFixed(3)}`);
      }
      if (!candidates.length) throw new Error("no loop candidates (check --still-before and --length-range)");
      const pick = pickLoop(candidates, { targetFrames: target, lengthWeight: 1 });
      const exactBest = candidates.filter((c) => c.n === target).sort((a, b) => a.cost - b.cost)[0] ?? null;
      plan = { actionFrame: pick.actionFrame, s: pick.s, n: pick.n, source: "search", cost: round(pick.cost, 3) };
      report.search = {
        how: `centre view at ${PREVIEW.width}x${PREVIEW.height}, mean squared difference over R,G,B of frames s+k and s+n+k (k = -2..2), action times 4..16 s in 0.5 s steps, ${opts.stillBefore.join("-")} s still before the action, length ${lengthS.map((x) => round(x, 2)).join("-")} s; score = cost x (1 + |n - ${target}| / ${target})`,
        candidates: perCandidate,
        chosen: { ...plan, seconds: round(plan.n / fps, 3), score: round(pick.score, 3) },
        bestAtExactLength: exactBest ? { actionFrame: exactBest.actionFrame, s: exactBest.s, n: exactBest.n, cost: round(exactBest.cost, 3) } : null,
      };
    }
    lap("searchSeconds", since);
    if (noAction) plan.actionFrame = -1;
    const { actionFrame, s, n } = plan;
    if (s - preroll < 0 || n < 1 || !actionFits({ actionFrame, s, n, still: opts.still, noAction })) throw new Error(`bad plan: action ${actionFrame}, loop ${s}+${n}, ${preroll} frames needed before it`);
    plan.seconds = round(n / fps, 3);
    plan.stillBeforeSeconds = noAction ? null : round((actionFrame - s) / fps, 3);
    plan.prerollFrames = preroll;
    report.plan = plan;
    say(`plan: ${opts.still ? "one frame" : `loop of ${n} frames (${plan.seconds} s)`} from frame ${s} (scene time ${round(s / fps, 3)} s), ${noAction ? "no action" : `${opts.action} at frame ${actionFrame} (${plan.stillBeforeSeconds} s in)`}${plan.cost !== undefined ? `, search cost ${plan.cost}` : ""}`);

    // ---- capture ----
    // Memory: one capped lossless encoder for the quilt (about 0.5 GB); the interlaced frames go
    // to a raw file on disk, so no second encoder runs at the same time; the collector writes
    // into two reused frame buffers; the page's discarded upload copies are collected after every
    // frame (DevTools HeapProfiler.collectGarbage); one frame is in flight at a time.
    since = Date.now();
    memory.setPhase("capture");
    const first = s - preroll;
    const last = opts.still ? s : s + n; // one frame past the loop, to measure how well it closes
    const reset = await page.call("resetCat");
    const entered = await page.call("enter");
    await page.send("HeapProfiler.enable");
    say(`session: presenting ${entered.presenting}, canvas ${entered.canvas.width}x${entered.canvas.height}`);
    const quiltWriter = frameWriter(masterArgs({ width: quiltWidth, height: quiltHeight, fps, out: join(workDir, names.masterQuilt) }), { log, label: "quilt master" });
    writers.push(quiltWriter);
    const screenW = info.calibration.screenW;
    const screenH = info.calibration.screenH;
    const flatRaw = opts.interlaced ? join(workDir, names.rawInterlaced) : null;
    const flatFd = flatRaw ? openSync(flatRaw, "w") : null;
    const quiltBufs = [Buffer.allocUnsafe(quiltWidth * quiltHeight * 4), Buffer.allocUnsafe(quiltWidth * quiltHeight * 4)];
    const flatBufs = flatRaw ? [Buffer.allocUnsafe(screenW * screenH * 4), Buffer.allocUnsafe(screenW * screenH * 4)] : null;

    const hashMismatch = [];
    const knownHashes = searchHashes.get(actionFrame);
    const frameTimes = { pageTotal: [], draw: [], read: [], post: [], node: [] };
    const steps = []; // { k, ...stats } for the change from frame k - 1 to frame k
    let prev = null;
    let prevFlat = null;
    let frameS = null; // copies of the loop's first frame, kept to measure the seam
    let frameSFlat = null;
    let checkFrames = null;
    const seamRaw = {};
    const closure = {};
    const canvasExact = [];
    const mid = centreViewIndex(views);
    const captureTag = (k) => `f${k}`;
    const subject = checkSubject({ noCat: opts.noCat, weatherBuilt: Boolean(info.weather?.built) });
    if (!subject) say("--no-cat and no weather hologram: the empty shelf (no parallax check)");

    for (let k = 0; k <= last; k++) {
      const r = await page.call("step", frameStep(k, { fps, actionFrame, action: opts.action }));
      if (knownHashes && k < knownHashes.length && knownHashes[k] !== r.hash) hashMismatch.push(k);
      if (k < first) continue;

      if (k === s) {
        // Checks on the loop's first frame: the centre inline view, and the scene without the cat
        // (or, with --no-cat, without the weather hologram).
        await page.call("setInline", "center");
        let want = collector.expect("check-center", ["quilt", "canvas"]);
        await page.call("capture", { url: collector.url, tag: "check-center", quilt: true, canvas: true });
        const centre = await want;
        let bg = null;
        if (subject) {
          await page.call(subject.hide, false);
          want = collector.expect("check-bg", ["quilt"]);
          await page.call("capture", { url: collector.url, tag: "check-bg", quilt: true, canvas: false });
          bg = await want;
          await page.call(subject.hide, true);
        }
        await page.call("setInline", "lenticular");
        await page.send("HeapProfiler.collectGarbage");
        checkFrames = { centre, bg };
      }

      const tn = Date.now();
      const kinds = flatRaw ? ["quilt", "canvas"] : ["quilt"];
      const want = collector.expect(captureTag(k), kinds, 180_000, { quilt: quiltBufs[k % 2], ...(flatBufs ? { canvas: flatBufs[k % 2] } : {}) });
      let cr;
      try {
        cr = await page.call("capture", { url: collector.url, tag: captureTag(k), quilt: true, canvas: !!flatRaw });
      } catch (err) {
        collector.cancel(captureTag(k));
        throw err;
      }
      const got = await want;
      // The page's copies of this frame are garbage now: collect them before the next frame.
      await page.send("HeapProfiler.collectGarbage");
      const q = got.quilt.data;
      if (got.quilt.width !== quiltWidth || got.quilt.height !== quiltHeight) throw new Error(`frame ${k}: quilt ${got.quilt.width}x${got.quilt.height}`);
      await quiltWriter.write(q); // resolves once handed to the pipe: the buffer may be reused
      if (prev) steps.push({ k, ...compactStats(diffStats(prev, q)) });
      if (k === s) {
        frameS = Buffer.from(q);
        report.checks = frameChecks({ frame: frameS, centre: checkFrames.centre, bg: checkFrames.bg ? checkFrames.bg.quilt.data : null, info, mid, subject: subject?.name });
        checkFrames = null;
      }
      if (k === s + n - 1) seamRaw.quilt = diffStats(q, frameS);
      if (k === s + n) closure.quilt = diffStats(q, frameS);
      prev = q;
      if (flatRaw) {
        const c = got.canvas;
        canvasExact.push(cr.canvas.exact && c.width === screenW && c.height === screenH);
        for (let off = 0; off < c.data.length; ) off += writeSync(flatFd, c.data, off, c.data.length - off);
        if (k === s) frameSFlat = Buffer.from(c.data);
        if (k === s + n - 1) seamRaw.interlaced = diffStats(c.data, frameSFlat);
        if (k === s + n) closure.interlaced = diffStats(c.data, frameSFlat);
        prevFlat = c.data;
      }
      frameTimes.pageTotal.push(cr.totalMs);
      frameTimes.draw.push(cr.drawMs);
      frameTimes.read.push(cr.readMs);
      frameTimes.post.push(cr.postMs);
      frameTimes.node.push(Date.now() - tn);
      if ((k - first) % 30 === 0) say(`captured frame ${k - first + 1} of ${last - first + 1} (${Math.round(cr.totalMs)} ms in the page)`);
      if (opts.liveStatus && k === s + Math.floor(n / 2)) report.live.push({ when: "during capture", ...(await liveStatus()) });
    }
    await page.call("exit").catch(() => {});
    if (flatFd !== null) closeSync(flatFd);
    capture = { frames: last - first + 1, first, last, perFrameMs: Object.fromEntries(Object.entries(frameTimes).map(([key, v]) => [key, summary(v)])) };
    lap("captureSeconds", since);
    capture.secondsPerFrame = round(timings.captureSeconds / capture.frames, 3);
    report.capture = capture;
    report.determinism = {
      cat: knownHashes ? (hashMismatch.length ? `MISMATCH at frames ${hashMismatch.slice(0, 10).join(", ")}` : `the cat's state fingerprint matched the search pass at all ${Math.min(knownHashes.length, last + 1)} frames`) : "not checked (no search pass)",
      resetHash: reset.hash,
    };
    if (opts.interlaced) report.capture.canvasExactEveryFrame = canvasExact.every(Boolean);

    // ---- stop the helpers before the long ffmpeg work ----
    await cleanup();
    say(`stopped Chrome and the dev server; capture took ${timings.captureSeconds} s (${capture.secondsPerFrame} s a frame)`);
    memory.setPhase("masters");
    since = Date.now();
    await quiltWriter.close();
    prev = prevFlat = null;
    quiltBufs.length = 0;
    if (flatBufs) flatBufs.length = 0;
    lap("masterCloseSeconds", since);

    // ---- the seam, and the cross-fade decision ----
    const action = { from: actionFrame, to: actionFrame + Math.round((actionSeconds + SETTLE_S) * fps) };
    const still = noAction ? steps.filter((x) => x.k > s && x.k < s + n) : steps.filter((x) => (x.k > s && x.k < actionFrame) || (x.k > action.to && x.k < s + n));
    let fade = false;
    if (!opts.still) {
    const decision = crossfadeDecision(seamRaw.quilt, still);
    fade = opts.crossfade === "on" || (opts.crossfade === "auto" && decision.fade);
    report.seam = {
      what: "differences on the 0..255 scale over R,G,B of the whole quilt: mean, largest, 99.9th percentile of each pixel's largest channel difference",
      withoutCrossfade: compactStats(seamRaw.quilt),
      closure: { what: "frame s + n (the one that would follow the last) against frame s: 0 is a perfect loop", ...compactStats(closure.quilt) },
      ordinarySteps: {
        what: "the change from each frame to the next inside the loop (all of them, and only the still parts: before the action and after it settles)",
        all: { mean: summary(steps.filter((x) => x.k > s && x.k < s + n).map((x) => x.mean), 4), max: summary(steps.filter((x) => x.k > s && x.k < s + n).map((x) => x.max)), p999: summary(steps.filter((x) => x.k > s && x.k < s + n).map((x) => x.p999)) },
        still: { frames: still.length, mean: summary(still.map((x) => x.mean), 4), max: summary(still.map((x) => x.max)), p999: summary(still.map((x) => x.p999)) },
      },
      decision: { ...decision, mode: opts.crossfade, crossfade: fade, fadeFrames: fade ? fadeFrames : 0 },
    };
    if (seamRaw.interlaced) report.seam.interlacedWithoutCrossfade = compactStats(seamRaw.interlaced);
    say(`seam without a cross-fade: mean ${seamRaw.quilt.mean.toFixed(4)}, largest ${seamRaw.quilt.max}; closure mean ${closure.quilt.mean.toFixed(4)}; ${decision.reason}; cross-fade: ${fade ? `yes, ${fadeFrames} frames` : "no"}`);
    } else {
      report.seam = "not measured (--still: one frame)";
    }

    // ---- the loop masters (with the cross-fade when used), checked bit-exact against the capture ----
    since = Date.now();
    const mq = await probe(join(workDir, names.masterQuilt));
    if (Number(mq.stream.nb_read_packets) !== capture.frames) throw new Error(`the quilt master has ${mq.stream.nb_read_packets} frames, ${capture.frames} were captured`);
    const loopQ = join(workDir, names.loopQuilt);
    const loopF = join(workDir, names.loopInterlaced);
    await runFfmpeg(loopMasterArgs({ input: join(workDir, names.masterQuilt), out: loopQ, fps, preroll, frames: n, fadeFrames: fade ? fadeFrames : 0 }), { log, label: "quilt loop" });
    if (flatRaw) {
      if (statSync(flatRaw).size !== capture.frames * screenW * screenH * 4) throw new Error("the raw interlaced file is not the captured length");
      await runFfmpeg(loopMasterArgs({ input: flatRaw, raw: { width: screenW, height: screenH }, out: loopF, fps, preroll, frames: n, fadeFrames: fade ? fadeFrames : 0 }), { log, label: "interlaced loop" });
      rmSync(flatRaw);
    }
    const md5 = (b) => createHash("md5").update(b).digest("hex");
    const firstOf = async (file, w, h) => {
      let f = null;
      await decodeFrames(file, { width: w, height: h, vf: "select=eq(n\\,0)", onFrame: (x) => (f = x), log });
      return f;
    };
    report.masterCheck = { what: "the loop master's first frame against the captured frame (flipped to top-first RGB), md5", quiltBitExact: md5(await firstOf(loopQ, quiltWidth, quiltHeight)) === md5(flippedRgb(frameS, quiltWidth, quiltHeight)) };
    if (flatRaw) report.masterCheck.interlacedBitExact = md5(await firstOf(loopF, screenW, screenH)) === md5(flippedRgb(frameSFlat, screenW, screenH));
    if (!report.masterCheck.quiltBitExact || report.masterCheck.interlacedBitExact === false) throw new Error("a lossless loop master does not match the captured frame");
    frameS = frameSFlat = null;
    lap("loopMasterSeconds", since);

    // ---- the seam as it will play: first and last frames of the loop master ----
    since = Date.now();
    // Streams the frames (frame 0, then the last `tail`): only three frames are held at a time.
    const seamFinal = async (file, w, h) => {
      const tail = fade ? fadeFrames + 1 : 1;
      let f0 = null;
      let prevF = null;
      const fadeSteps = [];
      await decodeFrames(file, {
        width: w,
        height: h,
        vf: `select=eq(n\\,0)+gte(n\\,${n - tail})`,
        onFrame: (f, i) => {
          if (i === 0) f0 = f;
          else if (prevF && i > 1) fadeSteps.push(round(diffStats(f, prevF, { channels: 3 }).mean, 4));
          if (i > 0) prevF = f;
        },
        log,
      });
      const res = { seam: compactStats(diffStats(prevF, f0, { channels: 3 })) };
      if (fade) res.stepsThroughTheFade = fadeSteps;
      return res;
    };
    if (!opts.still) {
      report.seam.asPlayed = await seamFinal(loopQ, quiltWidth, quiltHeight);
      if (flatRaw) report.seam.interlacedAsPlayed = await seamFinal(loopF, screenW, screenH);
      say(`seam as played: mean ${report.seam.asPlayed.seam.mean}, largest ${report.seam.asPlayed.seam.max}`);
    }
    lap("seamSeconds", since);

    // ---- still, contact sheet ----
    since = Date.now();
    memory.setPhase("still and contact sheet");
    const outputs = [];
    const stillPath = join(outDir, names.still);
    await runFfmpeg(stillArgs({ input: loopQ, out: stillPath, frame: 0 }), { log, label: "still" });
    writeSidecar(stillPath, { columns, rows, views, aspect, movie: false });
    outputs.push({ kind: "quilt still, frame 0 (PNG) + sidecar", ...fileInfo(stillPath), sidecar: quiltSidecar({ columns, rows, views, aspect, movie: false }) });
    const midRect = tileRect(mid, columns, rows, tileW, tileH, quiltHeight);
    const tiles = [];
    await decodeFrames(loopQ, {
      width: tileW,
      height: tileH,
      vf: `select=not(mod(n\\,${fps})),crop=${tileW}:${tileH}:${midRect.x}:${midRect.yTop}`,
      onFrame: (f, i) => {
        const t = i;
        const label = `${t} s${i * fps >= actionFrame - s && i * fps < actionFrame - s + actionSeconds * fps ? " wave" : ""}`;
        tiles.push({ rgb: f, w: tileW, h: tileH, label: opts.action === "paw_wave" ? label : `${t} s` });
      },
      log,
    });
    const sheet = composeSheet(tiles, { columns: 6 });
    const sheetRaw = join(workDir, "contact-sheet.rgb");
    writeFileSync(sheetRaw, sheet.rgb);
    const sheetPath = join(outDir, names.contactSheet);
    await runFfmpeg(["-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${sheet.width}x${sheet.height}`, "-i", sheetRaw, "-frames:v", "1", "-update", "1", sheetPath], { log, label: "contact sheet" });
    rmSync(sheetRaw);
    outputs.push({ kind: `contact sheet: view ${mid} (the centre), one frame a second`, ...fileInfo(sheetPath) });
    lap("stillAndSheetSeconds", since);

    // ---- encodes ----
    const encodes = [];
    for (const codec of opts.still ? [] : opts.codecs) {
      since = Date.now();
      memory.setPhase(`encode ${codec}`);
      const path = join(outDir, names[codec]);
      await runFfmpeg(quiltEncodeArgs({ codec, input: loopQ, out: path, fps }), { log, label: codec });
      writeSidecar(path, { columns, rows, views, aspect, movie: true, repeat: opts.repeat });
      encodes.push({ kind: `quilt video ${codec}`, path, reference: loopQ, seconds: lap(`encode_${codec}_seconds`, since), sidecar: quiltSidecar({ columns, rows, views, aspect, movie: true, repeat: opts.repeat }) });
      say(`encoded ${names[codec]} in ${timings[`encode_${codec}_seconds`]} s`);
    }
    if (flatRaw) {
      const flatStill = join(outDir, names.interlacedStill);
      await runFfmpeg(stillArgs({ input: loopF, out: flatStill, frame: 0 }), { log, label: "interlaced still" });
      removeSidecar(flatStill);
      outputs.push({ kind: "interlaced still, frame 0 (PNG, 1440x2560, full colour, no sidecar)", ...fileInfo(flatStill) });
      const screenCrop = `${info.calibration.screenW}:${info.calibration.screenH}`;
      for (const [variant, key] of opts.still ? [] : [["main", "interlaced"], ["hq", "interlacedHq"], ["444", "interlaced444"], ["go", "interlacedGo"]]) {
        since = Date.now();
        memory.setPhase(`encode interlaced ${variant}`);
        const path = join(outDir, names[key]);
        await runFfmpeg(interlacedEncodeArgs({ variant, input: loopF, out: path, fps }), { log, label: `interlaced ${variant}` });
        removeSidecar(path);
        const kind = { main: "4:2:0 (1440 wide; the Go shows it on its video layer, with black between clips)", hq: "4:2:0 high quality (1440 wide)", 444: "4:4:4 reference (Mac only; the Go's decoder cannot take it)", go: `4:2:0 padded to ${goPaddedWidth(info.calibration.screenW)} wide (for the Go: no black between clips; needs the go-player 0002 build and a "finished" sidecar for repeat)` }[variant];
        encodes.push({ kind: `interlaced ${kind}`, path, reference: loopF, seconds: lap(`encode_interlaced_${variant}_seconds`, since), sidecar: null, crop: variant === "go" ? screenCrop : null });
        say(`encoded ${names[key]} in ${timings[`encode_interlaced_${variant}_seconds`]} s`);
      }
      if (opts.wide && !opts.still) {
        // double-wide finished clip from the lossless interlaced loop, with its sidecar
        since = Date.now();
        memory.setPhase(`encode interlaced go-wide${opts.hevc ? " hevc" : ""}`);
        const { screenW: sw, screenH: sh } = info.calibration;
        const lp = await probe(loopF);
        wideSourceCheck({ file: shown(loopF), pixFmt: lp.stream.pix_fmt, encoderSettings: readEncoderSettings(loopF) });
        const name = opts.hevc ? names.interlacedGoWideHevc : names.interlacedGoWide;
        const path = join(outDir, name);
        await runFfmpeg(opts.hevc ? hevcEncodeArgs({ input: loopF, out: path, fps, crf: opts.hevcCrf, screenW: sw, screenH: sh }) : wideEncodeArgs({ input: loopF, out: path, fps, crf: opts.wideCrf, screenW: sw, screenH: sh }), { log, label: "interlaced go-wide" });
        const sidecar = wideSidecar(opts.repeat ?? 1);
        writeFileSync(`${path}.json`, JSON.stringify(sidecar) + "\n");
        const kind = opts.hevc
          ? `interlaced 4:2:0 double-wide ${2 * sw}x${sh} H.265 at x265 CRF ${opts.hevcCrf} (for the Go with the go-player 0005 build; without it the Go prepares it for minutes)`
          : `interlaced 4:2:0 double-wide ${2 * sw}x${sh} at CRF ${opts.wideCrf} (for the Go with the go-player 0003 build; the installed 0002 build draws it wrongly)`;
        encodes.push({ kind, path, reference: loopF, seconds: lap("encode_interlaced_go-wide_seconds", since), sidecar, shownVf: wideShownFilter({ screenW: sw, screenH: sh }) });
        say(`encoded ${name} in ${timings["encode_interlaced_go-wide_seconds"]} s, sidecar ${JSON.stringify(sidecar)}`);
      }
      // What the 4:2:0 round trip does to the interlaced picture: first frame against the PNG.
      since = Date.now();
      let ref = null;
      await decodeFrames(flatStill, { width: info.calibration.screenW, height: info.calibration.screenH, vf: "format=rgb24", onFrame: (f) => (ref = f), log });
      report.interlacedRoundTrip = { what: "first frame of each interlaced video decoded as a BT.601 limited-range player does, against the interlaced still PNG (0..255 per channel: r, g, b)" };
      for (const e of encodes.filter((x) => x.kind.startsWith("interlaced"))) {
        let dec = null;
        await decodeFrames(e.path, { width: info.calibration.screenW, height: info.calibration.screenH, vf: `select=eq(n\\,0),${e.shownVf ?? `${e.crop ? `crop=${e.crop}:0:0,` : ""}${fromYuvFilter()}`}`, onFrame: (f) => (dec = f), log });
        const d = diffStats(dec, ref, { channels: 3 });
        report.interlacedRoundTrip[relative(outDir, e.path)] = { meanPerChannel: d.perChannel.mean.map((x) => round(x, 3)), maxPerChannel: d.perChannel.max, mean: round(d.mean, 3), p99: d.p99, p999: d.p999 };
      }
      lap("roundTripSeconds", since);
    }

    // ---- ffprobe, sizes, PSNR ----
    since = Date.now();
    memory.setPhase("probe and psnr");
    for (const e of encodes) {
      const pr = await probe(e.path);
      const st = pr.stream;
      const entry = {
        kind: e.kind,
        ...fileInfo(e.path),
        encodeSeconds: e.seconds,
        ffprobe: { codec: st.codec_name, tag: st.codec_tag_string, profile: st.profile, level: st.level, pixFmt: st.pix_fmt, width: st.width, height: st.height, frames: Number(st.nb_read_packets), nbFramesHeader: Number(st.nb_frames), rate: st.r_frame_rate, duration: Number(pr.format.duration), streamBitRate: Number(st.bit_rate), colour: { space: st.color_space, range: st.color_range, primaries: st.color_primaries, transfer: st.color_transfer }, container: pr.format.format_name },
        mbitPerSecond: round(Number(st.bit_rate) / 1e6, 2),
        sidecar: e.sidecar ? { file: shown(`${e.path}.json`), contents: e.sidecar } : "none (and none beside it)",
      };
      if (opts.psnr) entry.psnrAgainstLossless = await psnrRgb(e.path, e.reference, { log, crop: e.crop ?? null, shownVf: e.shownVf ?? null });
      outputs.push(entry);
    }
    lap("probeAndPsnrSeconds", since);
    report.outputs = outputs;

    // ---- clean up the working files ----
    if (opts.keepMasters) {
      report.masters = [names.masterQuilt, names.loopQuilt, ...(flatRaw ? [names.loopInterlaced] : [])].map((f) => fileInfo(join(workDir, f)));
    } else {
      rmSync(workDir, { recursive: true, force: true });
      report.masters = "deleted (pass --keep-masters to keep the lossless files)";
    }
    if (opts.liveStatus) report.live.push({ when: "after", ...(await liveStatus()) });
    timings.totalSeconds = Math.round((Date.now() - t0) / 100) / 10;
    report.timings = timings;
    report.memory = await memory.stop();
    report.finished = stamp();
    const reportPath = join(outDir, names.report);
    writeFileSync(reportPath, JSON.stringify(report, null, 2) + "\n");
    say(`\ndone in ${timings.totalSeconds} s: ${shown(outDir)}/`);
    for (const o of outputs) say(`  ${o.file}  ${o.mb} MB  ${o.kind}${o.ffprobe ? `  ${o.ffprobe.codec} ${o.ffprobe.pixFmt} ${o.ffprobe.width}x${o.ffprobe.height} ${o.ffprobe.frames} frames ${o.ffprobe.duration} s ${o.mbitPerSecond} Mbit/s` : ""}`);
    say(`  ${shown(reportPath)}  (all numbers)`);
    say(`peak memory of this run's processes together: ${report.memory.peakTotalMB} MB (during ${report.memory.peakTotalPhase}); per kind: ${Object.entries(report.memory.peakPerKindMB).map(([k, v]) => `${k} ${v}`).join(", ")}`);
    return 0;
  } catch (err) {
    failed = true;
    report.error = err.stack ?? String(err);
    report.memory = await memory.stop().catch(() => null);
    report.finished = stamp();
    try {
      writeFileSync(join(outDir, `${opts.name}-${opts.views}v-report.json`), JSON.stringify(report, null, 2) + "\n");
    } catch {
      /* ignore */
    }
    say(`FAILED: ${err.message}`);
    return 1;
  } finally {
    await cleanup();
    process.removeListener("SIGINT", onSignal);
    process.removeListener("SIGTERM", onSignal);
  }
}

process.on("exit", killAllStartedSync);

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().then(
    (code) => process.exit(code),
    (err) => {
      console.error(err);
      killAllStartedSync();
      process.exit(1);
    },
  );
}
