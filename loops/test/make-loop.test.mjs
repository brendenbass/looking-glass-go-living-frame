// Unit tests for the loop maker's pure parts: node --test loops/test/
import { test } from "node:test";
import assert from "node:assert/strict";

import { checkName, formatAspect, quiltSuffix, outputNames } from "../lib/naming.mjs";
import { quiltSidecar, sidecarPath } from "../lib/sidecar.mjs";
import {
  diffStats, mseRGB, centreViewIndex, tileRect, extractRect, extractTileGL, flipRows, sampleToGrid, maskCentroid,
  linearFit, viewTan, cameraDistance, parallaxShift, textWidth, drawText, composeSheet,
} from "../lib/pixels.mjs";
import { stepsForFrame, frameStep, searchWindow, searchSeam, pickLoop, crossfadeDecision, percentile, actionFits } from "../lib/plan.mjs";
import { masterArgs, loopMasterArgs, quiltEncodeArgs, interlacedEncodeArgs, goPaddedWidth, GO_PAD_FILTER, stillArgs, BT601_TAGS, LOSSLESS_RGB } from "../lib/ffmpeg.mjs";
import { parseTopMem, parsePs, chromeKind, aggregate } from "../lib/memory.mjs";
import { chromeArgs } from "../lib/procs.mjs";
import { parseCli, checkPageSettings } from "../make-loop.mjs";

// ---- naming ----

test("names: the quilt suffix is Looking Glass's form", () => {
  assert.equal(formatAspect(1440 / 2560), "0.5625");
  assert.equal(formatAspect(0.75), "0.75");
  assert.equal(formatAspect(0.545454), "0.5455");
  assert.equal(quiltSuffix(11, 6, 0.5625), "_qs11x6a0.5625");
  assert.equal(quiltSuffix(8, 6, 0.5625), "_qs8x6a0.5625");
  assert.throws(() => quiltSuffix(0, 6, 0.5625));
  assert.throws(() => formatAspect(0));
});

test("names: every output of one run", () => {
  const n = outputNames({ name: "cat-calm", columns: 11, rows: 6, aspect: 0.5625 });
  assert.equal(n.h264, "cat-calm-h264_qs11x6a0.5625.mp4");
  assert.equal(n.h265, "cat-calm-h265_qs11x6a0.5625.mp4");
  assert.equal(n.still, "cat-calm-frame0_qs11x6a0.5625.png");
  assert.equal(n.contactSheet, "cat-calm-66v-contact-sheet.png");
  assert.equal(n.interlaced, "cat-calm-interlaced-66v-1440x2560.mp4");
  assert.equal(n.interlacedHq, "cat-calm-interlaced-66v-1440x2560-hq.mp4");
  assert.equal(n.interlaced444, "cat-calm-interlaced-66v-1440x2560-444-reference.mp4");
  assert.equal(n.interlacedGo, "cat-calm-interlaced-66v-go-1472x2560.mp4");
  assert.equal(n.interlacedGoWide, "cat-calm-interlaced-66v-go-wide-2880x2560.mp4");
  assert.equal(n.interlacedGoWideHevc, "cat-calm-interlaced-66v-go-wide-hevc-2880x2560.mp4");
  assert.equal(n.interlacedStill, "cat-calm-interlaced-66v-1440x2560-frame0.png");
  // nothing that is not a quilt carries the quilt suffix
  for (const k of ["contactSheet", "interlaced", "interlacedHq", "interlaced444", "interlacedGoWide", "interlacedGoWideHevc", "interlacedStill", "report"]) assert.ok(!n[k].includes("_qs"), k);
  const m = outputNames({ name: "cat-calm", columns: 8, rows: 6, aspect: 0.5625 });
  assert.equal(m.h265, "cat-calm-h265_qs8x6a0.5625.mp4");
  assert.notEqual(m.report, n.report);
});

test("names: bad loop names are refused", () => {
  assert.equal(checkName("cat-calm_2"), "cat-calm_2");
  for (const bad of ["", "-x", "a b", "a/b", "../x", "x".repeat(65)]) assert.throws(() => checkName(bad), bad);
});

// ---- sidecar ----

test("sidecar: a quilt video, in the Go player's form", () => {
  assert.deepEqual(quiltSidecar({ columns: 11, rows: 6, aspect: 0.5625, movie: true }), {
    movie: true,
    quilt_settings: { viewX: 11, viewY: 6, viewTotal: 66, aspect: 0.5625 },
  });
  // key order: movie first (cosmetic, but stable)
  assert.deepEqual(Object.keys(quiltSidecar({ columns: 8, rows: 6, aspect: 0.5625, movie: true })), ["movie", "quilt_settings"]);
});

test("sidecar: a repeat count for our Go player (videos only, whole numbers from 1)", () => {
  assert.deepEqual(quiltSidecar({ columns: 8, rows: 6, aspect: 0.5625, movie: true, repeat: 3 }), {
    movie: true,
    quilt_settings: { viewX: 8, viewY: 6, viewTotal: 48, aspect: 0.5625 },
    repeat: 3,
  });
  for (const bad of [0, -1, 1.5, "3"]) assert.throws(() => quiltSidecar({ columns: 8, rows: 6, aspect: 0.5625, movie: true, repeat: bad }), String(bad));
  assert.throws(() => quiltSidecar({ columns: 8, rows: 6, aspect: 0.5625, movie: false, repeat: 3 }));
  assert.equal(parseCli(["--repeat", "3"]).repeat, 3);
  assert.equal(parseCli([]).repeat, undefined);
  assert.throws(() => parseCli(["--repeat", "0"]));
});

test("sidecar: a quilt still has no movie flag", () => {
  assert.deepEqual(quiltSidecar({ columns: 8, rows: 6, aspect: 0.5625, movie: false }), { quilt_settings: { viewX: 8, viewY: 6, viewTotal: 48, aspect: 0.5625 } });
});

test("sidecar: path and limits", () => {
  assert.equal(sidecarPath("/x/cat-calm-h264_qs11x6a0.5625.mp4"), "/x/cat-calm-h264_qs11x6a0.5625.mp4.json");
  assert.throws(() => quiltSidecar({ columns: 0, rows: 6, aspect: 0.5625, movie: true }));
  assert.throws(() => quiltSidecar({ columns: 11, rows: 6, views: 67, aspect: 0.5625, movie: true }));
  assert.throws(() => quiltSidecar({ columns: 11, rows: 6, aspect: 0, movie: true }));
  assert.throws(() => quiltSidecar({ columns: 1025, rows: 1, aspect: 0.5, movie: true }));
});

// ---- pixels ----

function rgba(w, h, fill) {
  const b = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) b.set(fill(i % w, Math.floor(i / w)), i * 4);
  return b;
}

test("diffStats: identical pictures", () => {
  const a = rgba(4, 4, () => [10, 20, 30, 255]);
  const s = diffStats(a, a.slice());
  assert.equal(s.mean, 0);
  assert.equal(s.max, 0);
  assert.equal(s.over, 0);
  assert.equal(s.p999, 0);
});

test("diffStats: mean over R,G,B, largest channel, percentiles, alpha ignored", () => {
  const a = rgba(10, 10, () => [0, 0, 0, 0]);
  const b = rgba(10, 10, (x, y) => (x === 0 && y === 0 ? [30, 60, 90, 7] : [0, 0, 0, 255]));
  const s = diffStats(a, b);
  assert.equal(s.mean, (30 + 60 + 90) / 3 / 100);
  assert.equal(s.max, 90);
  assert.deepEqual(s.perChannel.max, [30, 60, 90]);
  assert.equal(s.over, 0.01);
  assert.equal(s.p99, 0);
  assert.equal(s.p999, 90);
  assert.equal(s.mse, (900 + 3600 + 8100) / 300);
  assert.throws(() => diffStats(a, b.subarray(4)));
});

test("diffStats and mseRGB on RGB (3 channels)", () => {
  const a = new Uint8Array([0, 0, 0, 10, 10, 10]);
  const b = new Uint8Array([3, 0, 0, 10, 10, 16]);
  assert.equal(diffStats(a, b, { channels: 3 }).mean, 9 / 6);
  assert.equal(mseRGB(a, b, 3), (9 + 36) / 6);
});

test("quilt layout: view 0 at the bottom left, the last at the top right", () => {
  assert.equal(centreViewIndex(66), 33);
  assert.equal(centreViewIndex(48), 24);
  assert.deepEqual(tileRect(0, 11, 6, 372, 682), { col: 0, row: 0, x: 0, yBottom: 0, yTop: 3410, w: 372, h: 682 });
  assert.deepEqual(tileRect(65, 11, 6, 372, 682), { col: 10, row: 5, x: 3720, yBottom: 3410, yTop: 0, w: 372, h: 682 });
  const mid = tileRect(33, 11, 6, 372, 682);
  assert.equal(mid.col, 0);
  assert.equal(mid.row, 3);
  assert.equal(mid.yTop, 4092 - 4 * 682);
  assert.equal(tileRect(24, 8, 6, 372, 682).yTop, 1364);
  assert.throws(() => tileRect(66, 11, 6, 372, 682));
});

test("extracting a tile from a quilt read bottom row first", () => {
  // 2 x 2 tiles of 2 x 1 pixels; each pixel's red = view number
  const cols = 2, rows = 2, tw = 2, th = 1, W = cols * tw;
  const q = rgba(W, rows * th, (x, y) => [y * cols + Math.floor(x / tw), 0, 0, 255]);
  for (let v = 0; v < 4; v++) {
    const t = extractTileGL(q, W, v, cols, rows, tw, th);
    assert.deepEqual([t[0], t[4]], [v, v]);
  }
  assert.deepEqual([...extractRect(new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8, 9]), 3, 1, 1, 2, 2, 1)], [5, 6, 8, 9]);
});

test("flipRows reverses rows", () => {
  const b = new Uint8Array([1, 1, 2, 2, 3, 3]);
  assert.deepEqual([...flipRows(b, 2, 3, 1)], [3, 3, 2, 2, 1, 1]);
});

test("sampleToGrid: a stretched tile samples back to the tile", () => {
  const tw = 3, th = 2, sw = 12, sh = 8;
  const tile = rgba(tw, th, (x, y) => [x * 40, y * 90, 7, 255]);
  // nearest-neighbour stretch of the tile to the screen
  const screen = rgba(sw, sh, (x, y) => {
    const tx = Math.floor((x * tw) / sw), ty = Math.floor((y * th) / sh);
    return [tx * 40, ty * 90, 7, 255];
  });
  assert.deepEqual(sampleToGrid(screen, sw, sh, tw, th), tile);
});

test("maskCentroid finds what was added to a background", () => {
  const bg = rgba(10, 4, () => [5, 5, 5, 255]);
  const img = rgba(10, 4, (x) => (x === 6 || x === 7 ? [200, 5, 5, 255] : [5, 5, 5, 255]));
  const c = maskCentroid(img, bg, 10, 4);
  assert.equal(c.x, 7);
  assert.equal(c.y, 2);
  assert.equal(c.pixels, 8);
  assert.ok(Number.isNaN(maskCentroid(bg, bg, 10, 4).x));
});

test("linearFit", () => {
  const f = linearFit([0, 1, 2, 3], [1, 3, 5, 7]);
  assert.ok(Math.abs(f.slope - 2) < 1e-12 && Math.abs(f.intercept - 1) < 1e-12);
  assert.equal(f.r2, 1);
  assert.ok(f.maxResidual < 1e-12);
  assert.throws(() => linearFit([1], [1]));
});

test("the library's view geometry", () => {
  // the Go's numbers: targetDiam 13.243 cm, fovy 14 deg -> about 53.93 cm
  const d = cameraDistance((2560 / 491) * 2.54, 14);
  assert.ok(Math.abs(d - 53.93) < 0.01, String(d));
  const cone = (54 * Math.PI) / 180;
  // views are symmetric about the middle, view 33 of 66 slightly right of centre
  assert.ok(Math.abs(viewTan(0, 66, cone) + viewTan(65, 66, cone)) < 1e-12);
  assert.ok(viewTan(33, 66, cone) > 0 && viewTan(33, 66, cone) < 0.01);
  assert.ok(Math.abs(viewTan(0, 66, cone) + 0.50056) < 1e-4);
  // a point behind the glass shifts the camera's way; one on the glass does not move
  assert.ok(Math.abs(parallaxShift(-27, 0, d)) < 1e-12);
  assert.ok(parallaxShift(-27, -3, d) < 0);
  assert.ok(Math.abs(parallaxShift(-27.01, -3, d) - -1.4233) < 1e-3);
});

test("labels and the contact sheet", () => {
  assert.equal(textWidth("10 s", 3), 4 * 18 - 3);
  const W = 20, H = 10, rgb = new Uint8Array(W * H * 3);
  drawText(rgb, W, H, 0, 0, "1", { scale: 1, color: [255, 0, 0] });
  // "1": top row 00100
  assert.equal(rgb[(0 * W + 2) * 3], 255);
  assert.equal(rgb[(0 * W + 0) * 3], 0);
  const tile = { rgb: new Uint8Array(4 * 3 * 3).fill(100), w: 4, h: 3 };
  const s = composeSheet([{ ...tile, label: "0 s" }, { ...tile, label: "1 s" }, { ...tile, label: "2 s" }], { columns: 2, pad: 2, labelScale: 1 });
  assert.equal(s.width, 2 + 2 * (4 + 2));
  assert.equal(s.height, 2 + 2 * (7 + 8 + 3 + 2));
  assert.equal(s.rgb.length, s.width * s.height * 3);
  // first tile's top-left pixel sits below its label
  const at = ((2 + 15) * s.width + 2) * 3;
  assert.equal(s.rgb[at], 100);
  assert.throws(() => composeSheet([]));
});

// ---- plan ----

test("the scene clock: two 1/60 s steps a frame at 30 fps, the action on its frame", () => {
  assert.equal(stepsForFrame(0, 30), 0);
  assert.equal(stepsForFrame(299, 30), 598);
  assert.deepEqual([0, 1, 2, 3].map((k) => stepsForFrame(k, 24)), [0, 3, 5, 8]);
  assert.throws(() => stepsForFrame(-1, 30));
  assert.deepEqual(frameStep(270, { fps: 30, actionFrame: 270, action: "paw_wave" }), { frameMs: 9000, toStep: 540, play: "paw_wave" });
  assert.equal(frameStep(271, { fps: 30, actionFrame: 270, action: "paw_wave" }).play, null);
});

test("the search window", () => {
  const w = searchWindow({ fps: 30, actionFrame: 300, stillBefore: [1.5, 3.5], lengthS: [8, 12.5], settleS: 4, window: 2 });
  assert.deepEqual(w, { sMin: 195, sMax: 255, nMin: 240, nMax: 375, endMin: 420, window: 2, firstFrame: 193, lastFrame: 632 });
  assert.throws(() => searchWindow({ fps: 30, actionFrame: 60, stillBefore: [1.5, 3.5], lengthS: [8, 12], settleS: 4 }));
});

test("searchSeam finds the period of a periodic signal", () => {
  // frame k is a 1-pixel "picture" whose value has a period of 50 frames
  const pic = (k) => new Uint8Array([Math.round(127 + 100 * Math.sin((2 * Math.PI * k) / 50)), 0, 0]);
  const win = { sMin: 10, sMax: 30, nMin: 80, nMax: 120, endMin: 0, window: 2 };
  const r = searchSeam(pic, (a, b) => mseRGB(a, b, 3), win);
  assert.equal(r.best.n, 100);
  assert.equal(r.best.cost, 0);
  assert.equal(r.byLength.length, 41);
  // the end must not come before endMin
  const r2 = searchSeam(pic, (a, b) => mseRGB(a, b, 3), { ...win, endMin: 135 });
  assert.ok(r2.byLength.every((c) => c.s + c.n >= 135));
  assert.throws(() => searchSeam(() => undefined, () => 0, win));
});

test("pickLoop prefers the asked length unless another is clearly better", () => {
  const c = [{ n: 300, cost: 10 }, { n: 250, cost: 2 }, { n: 375, cost: 4 }];
  assert.equal(pickLoop(c, { targetFrames: 300 }).n, 250);
  assert.equal(pickLoop([{ n: 300, cost: 3 }, { n: 250, cost: 2.9 }], { targetFrames: 300 }).n, 300);
});

test("percentile", () => {
  assert.equal(percentile([5, 1, 4, 2, 3], 0.5), 3);
  assert.equal(percentile([5, 1, 4, 2, 3], 0.95), 5);
  assert.ok(Number.isNaN(percentile([], 0.5)));
});

test("the cross-fade decision", () => {
  const still = Array.from({ length: 20 }, (_, i) => ({ mean: 0.01 + i * 0.001, p999: 10 + i }));
  assert.equal(crossfadeDecision({ mean: 0.02, p999: 20 }, still).fade, false);
  assert.equal(crossfadeDecision({ mean: 0.2, p999: 20 }, still).fade, true);
  assert.equal(crossfadeDecision({ mean: 0.02, p999: 60 }, still).fade, true);
  assert.equal(crossfadeDecision({ mean: 0, p999: 0 }, []).fade, true);
});

// ---- ffmpeg recipes ----

test("the lossless master flips WebGL's bottom-first rows and is lossless RGB", () => {
  const a = masterArgs({ width: 4092, height: 4092, fps: 30, out: "m.mkv" });
  assert.deepEqual(a.slice(a.indexOf("-f"), a.indexOf("-f") + 2), ["-f", "rawvideo"]);
  assert.ok(a.includes("vflip"));
  assert.equal(a[a.indexOf("-c:v") + 1], "libx264rgb");
  assert.equal(a[a.indexOf("-qp") + 1], "0");
  assert.equal(a[a.indexOf("-pix_fmt", a.indexOf("-c:v")) + 1], "rgb24");
});

test("the loop master: trimmed, or cross-faded into the frames before the loop", () => {
  const plain = loopMasterArgs({ input: "m.mkv", out: "l.mkv", fps: 30, preroll: 15, frames: 250 });
  const g = plain[plain.indexOf("-filter_complex") + 1];
  assert.ok(g.includes("trim=start_frame=15:end_frame=265"));
  assert.ok(!g.includes("xfade"));
  assert.equal(plain[plain.indexOf("-frames:v") + 1], "250");
  const faded = loopMasterArgs({ input: "m.mkv", out: "l.mkv", fps: 30, preroll: 15, frames: 250, fadeFrames: 15 });
  const fg = faded[faded.indexOf("-filter_complex") + 1];
  assert.ok(fg.includes("[b]trim=start_frame=0:end_frame=15"));
  assert.ok(fg.includes("xfade=transition=fade:duration=0.500000:offset=7.833333"));
  assert.throws(() => loopMasterArgs({ input: "m", out: "l", fps: 30, preroll: 10, frames: 250, fadeFrames: 15 }));
});

test("quilt encodes: H.264 and H.265, 4:2:0, BT.601 limited, tagged for MP4", () => {
  for (const codec of ["h264", "h265"]) {
    const a = quiltEncodeArgs({ codec, input: "l.mkv", out: "x.mp4", fps: 30 });
    assert.equal(a[a.indexOf("-c:v") + 1], codec === "h264" ? "libx264" : "libx265");
    assert.equal(a[a.indexOf("-pix_fmt") + 1], "yuv420p");
    assert.ok(a.join(" ").includes(BT601_TAGS.join(" ")));
    assert.ok(a[a.indexOf("-vf") + 1].includes("out_color_matrix=bt601:out_range=tv"));
    // ffmpeg 8 takes the stream's tags from the frames: primaries and transfer are set on them too
    assert.ok(a[a.indexOf("-vf") + 1].includes("setparams=colorspace=smpte170m:color_primaries=smpte170m:color_trc=smpte170m:range=tv"));
    assert.equal(a[a.indexOf("-tag:v") + 1], codec === "h264" ? "avc1" : "hvc1");
    assert.equal(a[a.indexOf("-r") + 1], "30");
  }
  assert.throws(() => quiltEncodeArgs({ codec: "vp9", input: "l", out: "x", fps: 30 }));
});

test("interlaced encodes: 4:2:0 for the Go, a much higher quality 4:2:0, and the 4:4:4 reference", () => {
  const get = (variant) => interlacedEncodeArgs({ variant, input: "l.mkv", out: "x.mp4", fps: 30 });
  const v = (a, k) => a[a.indexOf(k) + 1];
  assert.equal(v(get("main"), "-pix_fmt"), "yuv420p");
  assert.equal(v(get("hq"), "-pix_fmt"), "yuv420p");
  assert.ok(Number(v(get("hq"), "-crf")) < Number(v(get("main"), "-crf")) - 5);
  assert.equal(v(get("444"), "-pix_fmt"), "yuv444p");
  assert.equal(v(get("444"), "-profile:v"), "high444");
  assert.equal(v(get("444"), "-crf"), v(get("main"), "-crf"));
  for (const k of ["main", "hq", "444"]) {
    assert.equal(v(get(k), "-c:v"), "libx264");
    assert.ok(get(k).join(" ").includes("-colorspace smpte170m"));
    assert.ok(get(k).join(" ").includes("-color_range tv"));
  }
  // the files the Go decodes in hardware have no B-frames (its decoder mis-decodes them)
  for (const k of ["main", "hq", "go"]) assert.equal(v(get(k), "-bf"), "0", k);
  assert.ok(!get("444").includes("-bf"));
  assert.ok(!quiltEncodeArgs({ codec: "h264", input: "l", out: "q.mp4", fps: 30 }).includes("-bf"));
  assert.throws(() => get("x"));
});

test("a still is one selected frame", () => {
  const a = stillArgs({ input: "l.mkv", out: "s.png", frame: 0 });
  assert.equal(a[a.indexOf("-vf") + 1], "select=eq(n\\,0),format=rgb24");
  assert.equal(a[a.indexOf("-frames:v") + 1], "1");
});

// ---- Chrome and the command line ----

test("Chrome: headless, throwaway profile, DevTools on a pipe (no port), no keychain", () => {
  const a = chromeArgs("/tmp/p");
  for (const f of ["--headless", "--user-data-dir=/tmp/p", "--remote-debugging-pipe", "--use-mock-keychain", "--no-first-run"]) assert.ok(a.includes(f), f);
  assert.ok(!a.some((x) => x.startsWith("--remote-debugging-port")));
});

test("command line: defaults, --exact, --plan, refusals", () => {
  const d = parseCli([]);
  assert.equal(d.name, "cat-calm");
  assert.equal(d.seconds, 10);
  assert.equal(d.fps, 30);
  assert.equal(d.views, "66");
  assert.equal(d.interlaced, false);
  assert.equal(d.action, "paw_wave");
  assert.equal(d.cat, "ember");
  assert.deepEqual(d.lengthRange, [0.8, 1.25]);
  assert.equal(d.port, 5191);
  assert.deepEqual(parseCli(["--exact"]).lengthRange, [1, 1]);
  assert.deepEqual(parseCli(["--plan", "270,201,250"]).plan, { actionFrame: 270, s: 201, n: 250 });
  const x = parseCli(["--name", "cat-calm", "--seconds", "10", "--fps", "30", "--views", "48", "--interlaced"]);
  assert.equal(x.views, "48");
  assert.equal(x.interlaced, true);
  for (const bad of [["--port", "5180"], ["--port", "5173"], ["--fps", "0"], ["--crossfade", "maybe"], ["--plan", "1,2"], ["--views", "6 6"], ["--length-range", "2,1"], ["--name", "a b"], ["--bogus"]]) {
    assert.throws(() => parseCli(bad), bad.join(" "));
  }
});

test("command line: --page, --no-cat, --action none, --still, --codecs (the weather clips)", () => {
  const d = parseCli([]);
  assert.equal(d.page, "");
  assert.equal(d.noCat, false);
  assert.equal(d.still, false);
  assert.deepEqual(d.codecs, ["h264", "h265"]);
  const w = parseCli(["--page", "weather=1&hi=72&lo=51&wx=rain&turn=spin&turnS=14", "--no-cat", "--action", "none", "--codecs", "h264", "--crossfade", "off"]);
  assert.equal(w.page, "weather=1&hi=72&lo=51&wx=rain&turn=spin&turnS=14");
  assert.equal(w.noCat, true);
  assert.equal(w.action, "none");
  assert.deepEqual(w.codecs, ["h264"]);
  assert.equal(parseCli(["--page", "weather=1&turn=-30.5"]).page, "weather=1&turn=-30.5");
  // A still is one frame and never cross-fades.
  const st = parseCli(["--still", "--action", "none"]);
  assert.equal(st.still, true);
  assert.equal(st.crossfade, "off");
  assert.deepEqual(parseCli(["--still", "--plan", "0,5,1"]).plan, { actionFrame: 0, s: 5, n: 1 });
  for (const bad of [
    ["--page", "weather=1&cat=other"],
    ["--page", "offline=0"],
    ["--page", "views=66"],
    ["--page", "inline=quilt"],
    ["--page", "weather=1&hi=72 "],
    ["--page", "weather=1&&hi=72"],
    ["--page", "x=<script>"],
    ["--page", "=1"],
    ["--still", "--plan", "0,0,30"],
    ["--codecs", "vp9"],
    ["--codecs", "h264,h264"],
    ["--codecs", ""],
  ]) {
    assert.throws(() => parseCli(bad), bad.join(" "));
  }
  assert.equal(checkPageSettings(""), "");
});

// ---- memory ----

test("memory caps: the lossless encoders have no lookahead and two threads; the final encoders are capped", () => {
  const v = (a, k) => a[a.indexOf(k) + 1];
  for (const a of [masterArgs({ width: 4092, height: 4092, fps: 30, out: "m.mkv" }), loopMasterArgs({ input: "m.mkv", out: "l.mkv", fps: 30, preroll: 0, frames: 10 })]) {
    assert.equal(v(a, "-preset"), "ultrafast");
    assert.equal(v(a, "-tune"), "zerolatency");
    assert.equal(v(a, "-threads", a.indexOf("-c:v")), "2");
    assert.ok(a.join(" ").includes("rc-lookahead=0:sync-lookahead=0"));
    assert.ok(a.includes("-thread_queue_size"));
  }
  assert.deepEqual(LOSSLESS_RGB.slice(0, 4), ["-c:v", "libx264rgb", "-qp", "0"]);
  const h264 = quiltEncodeArgs({ codec: "h264", input: "l.mkv", out: "x.mp4", fps: 30 }).join(" ");
  assert.ok(h264.includes("-threads 2 -x264-params rc-lookahead=10:ref=2"));
  const h265 = quiltEncodeArgs({ codec: "h265", input: "l.mkv", out: "x.mp4", fps: 30 }).join(" ");
  assert.ok(h265.includes("frame-threads=1") && h265.includes("rc-lookahead=5"));
  assert.ok(interlacedEncodeArgs({ variant: "main", input: "l", out: "x", fps: 30 }).join(" ").includes("rc-lookahead=10"));
});

test("the interlaced loop master is made straight from the raw capture (bottom row first)", () => {
  const a = loopMasterArgs({ input: "raw.raw", raw: { width: 1440, height: 2560 }, out: "l.mkv", fps: 30, preroll: 15, frames: 250 });
  const j = a.join(" ");
  assert.ok(j.includes("-f rawvideo -pix_fmt rgba -s 1440x2560 -framerate 30 -i raw.raw"));
  assert.ok(a[a.indexOf("-filter_complex") + 1].startsWith("[0:v]vflip,trim=start_frame=15:end_frame=265"));
  const f = loopMasterArgs({ input: "raw.raw", raw: { width: 1440, height: 2560 }, out: "l.mkv", fps: 30, preroll: 15, frames: 250, fadeFrames: 15 });
  assert.ok(f[f.indexOf("-filter_complex") + 1].startsWith("[0:v]vflip,split=2"));
});

test("memory sampler: parsing top and ps, and adding up this run's processes", () => {
  const top = "Processes: 5 total\n\nPID    MEM   COMMAND\n100  512M  \n200  1024K\n300  1.5G+\n400  20M-\n500  7B\n";
  const mem = parseTopMem("PID MEM\n100  512M\n200  1024K\n300  1.5G+\n400  20M-\n500  7B");
  assert.equal(mem.get(100), 512);
  assert.equal(mem.get(200), 1);
  assert.equal(mem.get(300), 1536);
  assert.equal(mem.get(400), 20);
  assert.ok(parseTopMem(top).get(100) === 512);
  const ps = parsePs("  100   100 /Applications/Google Chrome.app/Contents/MacOS/Google Chrome --headless\n  101   100 Google Chrome Helper --type=renderer\n  102   100 Google Chrome Helper --type=gpu-process\n  103   100 Helper --type=utility --utility-sub-type=network.mojom.NetworkService\n  200   200 node vite.js\n  300   300 ffmpeg -i x\n  400   400 something else\n  500   500 node make-loop.mjs\n");
  assert.equal(chromeKind(ps[0].command), "chrome browser");
  assert.equal(chromeKind(ps[1].command), "chrome renderer");
  assert.equal(chromeKind(ps[2].command), "chrome gpu");
  assert.equal(chromeKind(ps[3].command), "chrome network");
  const all = new Map([[100, 100], [101, 400], [102, 250], [103, 50], [200, 80], [300, 500], [400, 9999], [500, 120]]);
  const a = aggregate({ mem: all, ps, groups: { chrome: 100, vite: 200 }, ffmpeg: new Map([[300, "quilt master"]]), self: 500 });
  assert.deepEqual(a.kinds, { "chrome browser": 100, "chrome renderer": 400, "chrome gpu": 250, "chrome network": 50, vite: 80, "ffmpeg quilt master": 500, "node (the tool)": 120 });
  assert.equal(a.total, 1500); // the unrelated process (9999 MB) is not counted
  const none = aggregate({ mem: all, ps, groups: { chrome: undefined, vite: undefined }, ffmpeg: new Map(), self: 500 });
  assert.equal(none.total, 120);
});

// ---- the tap (weather show, step 2) ----

test("plan: a loop holds its action; a still may show any moment of it", () => {
  assert.equal(actionFits({ actionFrame: 60, s: 40, n: 200, still: false, noAction: false }), true);
  assert.equal(actionFits({ actionFrame: 30, s: 40, n: 200, still: false, noAction: false }), false);
  assert.equal(actionFits({ actionFrame: 240, s: 40, n: 200, still: false, noAction: false }), false);
  // a still at frame 94 of a tap that started at frame 40, and one at the action's first frame
  assert.equal(actionFits({ actionFrame: 40, s: 94, n: 1, still: true, noAction: false }), true);
  assert.equal(actionFits({ actionFrame: 40, s: 40, n: 1, still: true, noAction: false }), true);
  assert.equal(actionFits({ actionFrame: 95, s: 94, n: 1, still: true, noAction: false }), false);
  assert.equal(actionFits({ actionFrame: -1, s: 0, n: 1, still: true, noAction: true }), true);
});

test("cli: --action tap and the button page setting", () => {
  const o = parseCli(["--action", "tap", "--page", "button=1"]);
  assert.equal(o.action, "tap");
  assert.equal(o.page, "button=1");
  assert.equal(frameStep(40, { fps: 30, actionFrame: 40, action: "tap" }).play, "tap");
});

test("the Go variant pads the finished clip on the right to a multiple of 64 pixels", () => {
  const a = interlacedEncodeArgs({ variant: "go", input: "l.mkv", out: "x.mp4", fps: 30 });
  const vf = a[a.indexOf("-vf") + 1];
  assert.ok(vf.startsWith(GO_PAD_FILTER + ","), vf);
  assert.ok(GO_PAD_FILTER.includes("x=0:y=0"), "the picture stays at the left");
  assert.equal(a[a.indexOf("-pix_fmt") + 1], "yuv420p");
  assert.equal(a[a.indexOf("-crf") + 1], interlacedEncodeArgs({ variant: "main", input: "l", out: "y", fps: 30 })[a.indexOf("-crf") + 1]);
  assert.equal(goPaddedWidth(1440), 1472);
  assert.equal(goPaddedWidth(1472), 1472);
  const main = interlacedEncodeArgs({ variant: "main", input: "l.mkv", out: "x.mp4", fps: 30 });
  assert.ok(!main[main.indexOf("-vf") + 1].includes("pad="), "the 1440 main file is unchanged");
});
