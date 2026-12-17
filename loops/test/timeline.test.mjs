// Unit tests for the loop maker's timeline mode (weather show, step 3): node --test loops/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { readTimeline, mergePage, takePlan, catDirector, joinList, framesToKeep, finishedSidecar } from "../lib/timeline.mjs";
import { psnrGraph, clipEncodeArgs, GO_PAD_FILTER, wideEncodeArgs, hevcEncodeArgs, HEVC_CRF, HEVC_X265_PARAMS, wideFilter, wideSidecar, wideSourceCheck, wideShownFilter, WIDE_CRF, toYuvFilter } from "../lib/ffmpeg.mjs";
import { parseCli } from "../make-loop.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRIPT_PATH = join(ROOT, "weather-show", "show-timeline.json");
const SCRIPT = JSON.parse(readFileSync(SCRIPT_PATH, "utf8"));
const copy = () => JSON.parse(JSON.stringify(SCRIPT));

test("timeline: the show's script reads: six clips tiling one cycle, the doze one breath, the cycle whole breaths", () => {
  const tl = readTimeline(SCRIPT);
  assert.deepEqual(tl.clips.map((c) => c.name), ["01-sleep", "02-wake", "03-digits-on", "04-weather", "05-digits-off", "06-return"]);
  assert.equal(tl.clips[0].from, 0);
  assert.equal(tl.clips[0].to - tl.clips[0].from, tl.cat.breathFrames);
  assert.equal(tl.cycleFrames % tl.cat.breathFrames, 0);
  for (let i = 1; i < tl.clips.length; i++) assert.equal(tl.clips[i].from, tl.clips[i - 1].to);
  assert.equal(tl.clips.at(-1).to, tl.cycleFrames);
  // the weather clip is the spin's one turn (14 s at 30 fps), and it starts with the spin
  const w = tl.clips[3];
  assert.equal(w.from, tl.hologram.spin.from);
  assert.equal(w.to - w.from, 14 * tl.fps * tl.hologram.spin.turns);
  // repeats to start with: sleep about 30 s, weather two turns, the rest once
  assert.equal(tl.clips[0].repeat, 4);
  assert.equal(tl.clips[3].repeat, 2);
  for (const c of [1, 2, 4, 5]) assert.equal(tl.clips[c].repeat, 1);
});

test("timeline: the cat's show home is the standard right spot at the glass, and it leaves round the back (leaveZ)", () => {
  const tl = readTimeline(SCRIPT);
  assert.deepEqual(tl.cat.home, { x: 1.485, z: 0 });
  assert.equal(tl.cat.leaveZ, -5.2);
  const t = copy();
  delete t.cat.leaveZ;
  assert.equal(readTimeline(t).cat.leaveZ, null);
  t.cat.leaveZ = 1;
  assert.throws(() => readTimeline(t), /cat.leaveZ/);
});

test("timeline: a script out of order is refused with a reason", () => {
  let t = copy();
  t.clips[2].from += 1;
  assert.throws(() => readTimeline(t), /must start where/);
  t = copy();
  t.clips[0].to = 150;
  t.clips[1].from = 150;
  assert.throws(() => readTimeline(t), /one breath/);
  t = copy();
  t.cycleFrames = 2050;
  t.clips.at(-1).to = 2050;
  assert.throws(() => readTimeline(t), /whole number of breaths/);
  t = copy();
  t.cat.events[1].at = t.cat.events[0].at;
  assert.throws(() => readTimeline(t), /time order/);
  t = copy();
  t.clips[2].repeat = 2;
  assert.throws(() => readTimeline(t), /repeats but does not start with the spin/);
  t = copy();
  t.cat.home = { x: 1 };
  assert.throws(() => readTimeline(t), /cat.home/);
});

test("timeline: page settings, the script's then the command line's on top", () => {
  assert.equal(mergePage("weather=1&hi=72&lo=51", "hi=80&wx=rain"), "weather=1&hi=80&lo=51&wx=rain");
  assert.equal(mergePage("weather=1", ""), "weather=1");
  assert.throws(() => mergePage("weather", ""));
});

test("timeline: the take films one whole cycle after the unfilmed ones, and one frame more", () => {
  const tl = readTimeline(SCRIPT);
  assert.deepEqual(takePlan(tl), { first: tl.prerollCycles * tl.cycleFrames, last: (tl.prerollCycles + 1) * tl.cycleFrames, frames: tl.cycleFrames + 1 });
});

test("timeline: the cat's plays come at their frames in every cycle; the start list only once", () => {
  const tl = readTimeline(SCRIPT);
  const d = catDirector(tl);
  const got = [];
  for (let k = 0; k < 2 * tl.cycleFrames; k++) {
    for (const p of d.plays(k)) got.push([k, p]);
    d.observe("idle");
  }
  const cycle = tl.cat.events.map((e) => [e.at + (e.afterIdle ?? 0), e.play]);
  assert.deepEqual(got, [[0, "curl_sleep"], ...cycle, ...cycle.map(([f, p]) => [tl.cycleFrames + f, p])]);
});

test("timeline: an afterIdle play waits until the cat has reported idle for that many frames in a row", () => {
  const tl = readTimeline({ ...copy(), cat: { ...copy().cat, events: [{ at: 10, play: "curl_sleep", afterIdle: 3 }] } });
  const d = catDirector(tl);
  const seen = (k) => (k < 20 ? "enter_left" : k === 21 ? "go_home" : "idle");
  const out = [];
  for (let k = 1; k < 40; k++) {
    for (const p of d.plays(k)) out.push([k, p]);
    d.observe(seen(k));
  }
  // idle after the steps of frames 20, then broken at 21, idle again from 22: three in a row by frame 25
  assert.deepEqual(out, [[25, "curl_sleep"]]);
  assert.equal(d.waiting, null);
  assert.deepEqual(d.fired, [{ play: "curl_sleep", frame: 25, cycleFrame: 25, waited: 15 }]);
});

test("timeline: the joins to measure, in play order, with the loops' closing frames", () => {
  const tl = readTimeline(SCRIPT);
  const j = joinList(tl);
  assert.deepEqual(j.map((x) => x.name), ["01>01", "01>02", "02>03", "03>04", "04>04", "04>05", "05>06", "06>01"]);
  const byName = Object.fromEntries(j.map((x) => [x.name, x]));
  assert.deepEqual([byName["01>01"].last, byName["01>01"].first, byName["01>01"].next], [199, 0, 200]);
  assert.deepEqual([byName["01>02"].last, byName["01>02"].first, byName["01>02"].next], [199, 200, 200]);
  assert.deepEqual([byName["04>04"].last, byName["04>04"].first, byName["04>04"].next], [1304, 885, 1305]);
  assert.deepEqual([byName["06>01"].last, byName["06>01"].first, byName["06>01"].next], [tl.cycleFrames - 1, 0, tl.cycleFrames]);
  assert.equal(byName["06>01"].loop, true);
  assert.equal(byName["02>03"].loop, false);
  const keep = framesToKeep(tl);
  assert.ok(keep.includes(0) && keep.includes(tl.cycleFrames) && keep.includes(1304));
  assert.ok(keep.every((f) => f >= 0 && f <= tl.cycleFrames));
});

test("timeline: each clip is encoded from the master's frames as the Go's finished clip, with a finished sidecar", () => {
  const a = clipEncodeArgs({ input: "m.mkv", out: "02-wake.mp4", fps: 30, from: 200, to: 735 });
  const vf = a[a.indexOf("-vf") + 1];
  assert.ok(vf.startsWith("trim=start_frame=200:end_frame=735,setpts=PTS-STARTPTS,"));
  assert.ok(vf.includes(GO_PAD_FILTER));
  assert.equal(a[a.indexOf("-frames:v") + 1], "535");
  assert.equal(a[a.indexOf("-crf") + 1], "14");
  assert.equal(a[a.indexOf("-pix_fmt") + 1], "yuv420p");
  assert.equal(a[a.indexOf("-bf") + 1], "0", "no B-frames: the Go's hardware decoder mis-decodes them");
  assert.throws(() => clipEncodeArgs({ input: "m", out: "o", fps: 30, from: 5, to: 5 }));
  assert.deepEqual(finishedSidecar({ name: "04-weather", repeat: 2 }), { finished: true, repeat: 2 });
});

test("wide: a timeline clip double-wide from the master: 2880 luma columns, colour 1440 wide, one reference, no B-frames", () => {
  const a = wideEncodeArgs({ input: "m.mkv", out: "02-wake.mp4", fps: 30, crf: 17, from: 200, to: 795 });
  const vf = a[a.indexOf("-vf") + 1];
  assert.ok(vf.startsWith("trim=start_frame=200:end_frame=795,setpts=PTS-STARTPTS," + toYuvFilter("yuv444p") + ",extractplanes=y+u+v"), vf);
  assert.ok(vf.includes("[wy]scale=2880:2560:flags=neighbor[wy2]"), "luma: each column twice");
  assert.ok(vf.includes("[wu]scale=1440:1280:flags=area[wu2]") && vf.includes("[wv]scale=1440:1280:flags=area[wv2]"), "colour: full width, rows averaged in pairs");
  assert.ok(vf.includes("mergeplanes=map0s=0:map0p=0:map1s=1:map1p=0:map2s=2:map2p=0:format=yuv420p"));
  assert.ok(vf.endsWith("range=tv"), "BT.601 limited tags on the frames");
  assert.ok(!vf.includes("pad="), "no padding: 2880 is 45 x 64");
  assert.equal(a[a.indexOf("-frames:v") + 1], "595");
  assert.equal(a[a.indexOf("-crf") + 1], "17");
  assert.equal(a[a.indexOf("-profile:v") + 1], "high");
  assert.equal(a[a.indexOf("-level") + 1], "5.1");
  assert.equal(a[a.indexOf("-pix_fmt") + 1], "yuv420p");
  assert.equal(a[a.indexOf("-g") + 1], "60", "a keyframe every 2 s");
  assert.equal(a[a.indexOf("-bf") + 1], "0", "no B-frames: the Go's hardware decoder mis-decodes them");
  assert.equal(a[a.indexOf("-x264-params") + 1], "rc-lookahead=10:ref=1", "one reference frame: 11 MB buffers in a 256 MB pool");
  assert.equal(a[a.indexOf("-colorspace") + 1], "smpte170m");
  assert.equal(a[a.indexOf("-color_range") + 1], "tv");
  assert.equal(a.at(-1), "02-wake.mp4");
  // the whole input (--interlaced's loop), the default quality, other screen sizes
  const w = wideEncodeArgs({ input: "loop.mkv", out: "x.mp4", fps: 30 });
  assert.ok(!w.includes("-frames:v") && !w[w.indexOf("-vf") + 1].includes("trim="));
  assert.equal(w[w.indexOf("-crf") + 1], String(WIDE_CRF));
  assert.ok(wideFilter({ screenW: 1536, screenH: 2048 }).includes("scale=3072:2048:flags=neighbor") && wideFilter({ screenW: 1536, screenH: 2048 }).includes("scale=1536:1024:flags=area"));
  assert.throws(() => wideEncodeArgs({ input: "m", out: "o", fps: 30, from: 5, to: 5 }));
  assert.throws(() => wideEncodeArgs({ input: "m", out: "o", fps: 30, from: 5 }));
  assert.throws(() => wideEncodeArgs({ input: "m", out: "o", fps: 30, crf: 14.5 }));
  assert.ok(wideShownFilter().endsWith("format=rgb24,scale=1440:2560:flags=neighbor"), "to RGB at full width first, then squeezed");
});

test("hevc: the same double-wide picture in H.265: x265 Main, no B-frames, one reference, closed GOPs every 2 s, no bit-rate cap, hvc1", () => {
  const a = hevcEncodeArgs({ input: "m.mkv", out: "02-wake.mp4", fps: 30, crf: 18, from: 200, to: 795 });
  const h = wideEncodeArgs({ input: "m.mkv", out: "02-wake.mp4", fps: 30, crf: 17, from: 200, to: 795 });
  assert.equal(a[a.indexOf("-vf") + 1], h[h.indexOf("-vf") + 1], "exactly the H.264 clip's picture (cut, then wideFilter)");
  assert.equal(a[a.indexOf("-frames:v") + 1], "595");
  assert.equal(a[a.indexOf("-c:v") + 1], "libx265");
  assert.equal(a[a.indexOf("-preset") + 1], "slow");
  assert.equal(a[a.indexOf("-crf") + 1], "18");
  assert.equal(a[a.indexOf("-profile:v") + 1], "main", "Main: 8-bit 4:2:0, what the Go's decoder and patch 0005 take");
  assert.equal(a[a.indexOf("-pix_fmt") + 1], "yuv420p");
  assert.equal(a[a.indexOf("-g") + 1], "60", "a keyframe every 2 s");
  assert.equal(a[a.indexOf("-bf") + 1], "0");
  const x = a[a.indexOf("-x265-params") + 1];
  assert.equal(x, HEVC_X265_PARAMS);
  const kv = Object.fromEntries(x.split(":").map((p) => p.split("=")));
  assert.equal(kv.bframes, "0", "no B-frames (patch 0005 refuses clips that reorder frames)");
  assert.equal(kv.ref, "1", "one reference frame: 11 MB buffers in a 256 MB pool");
  assert.equal(kv["open-gop"], "0", "closed GOPs: every keyframe is a clean start, as with H.264");
  assert.ok(!("level-idc" in kv) && !("vbv-maxrate" in kv), "no level: naming one caps the bit rate, and the cap spoilt keyframes");
  assert.equal(kv["frame-threads"], "1", "memory: one frame thread");
  assert.ok(!("keyint" in kv) && !("crf" in kv), "keyframe interval and quality come from -g and -crf only");
  assert.equal(a[a.indexOf("-colorspace") + 1], "smpte170m");
  assert.equal(a[a.indexOf("-color_range") + 1], "tv");
  assert.equal(a[a.indexOf("-tag:v") + 1], "hvc1", "hvc1: parameter sets in the sample entry, as the player reads them");
  assert.equal(a.at(-1), "02-wake.mp4");
  const w = hevcEncodeArgs({ input: "loop.mkv", out: "x.mp4", fps: 30 });
  assert.ok(!w.includes("-frames:v") && !w[w.indexOf("-vf") + 1].includes("trim="));
  assert.equal(w[w.indexOf("-crf") + 1], String(HEVC_CRF));
  assert.throws(() => hevcEncodeArgs({ input: "m", out: "o", fps: 30, from: 5, to: 5 }));
  assert.throws(() => hevcEncodeArgs({ input: "m", out: "o", fps: 30, to: 5 }));
  assert.throws(() => hevcEncodeArgs({ input: "m", out: "o", fps: 30, crf: 52 }));
});

test("psnr: frames are paired by the nearest timestamp (masters in ms, MP4s exact)", () => {
  assert.ok(psnrGraph().endsWith("[a][b]psnr=ts_sync_mode=nearest"));
  assert.ok(psnrGraph({ crop: "1440:2560" }).startsWith("[0:v]crop=1440:2560:0:0,"));
  assert.ok(psnrGraph({ shownVf: wideShownFilter() }).startsWith(`[0:v]${wideShownFilter()}[a]`));
});

test("cli: --hevc is off by default; with --timeline or --interlaced it makes the wide clips in H.265", () => {
  assert.equal(parseCli(["--timeline", SCRIPT_PATH]).hevc, false, "off until the owner approves");
  assert.equal(parseCli(["--interlaced"]).hevc, false);
  const o = parseCli(["--timeline", SCRIPT_PATH, "--hevc"]);
  assert.equal(o.hevc, true);
  assert.equal(o.wide, true, "H.265 clips are double-wide");
  assert.equal(o.hevcCrf, HEVC_CRF);
  assert.equal(parseCli(["--timeline", SCRIPT_PATH, "--hevc", "--hevc-crf", "20"]).hevcCrf, 20);
  assert.equal(parseCli(["--interlaced", "--hevc", "--wide"]).hevc, true);
  // the rain film's command, with --hevc
  const r = parseCli(["--name", "rain", "--views", "66", "--interlaced", "--action", "none", "--no-cat", "--seconds", "14", "--crossfade", "off", "--codecs", "h264", "--repeat", "1", "--no-psnr", "--no-live-status", "--page", "weather=1&hi=72&lo=51&wx=rain&turn=spin&turnS=14&puckX=0&puckZ=-1.3", "--hevc"]);
  assert.equal(r.hevc, true);
  assert.equal(r.wide, true);
  assert.equal(r.repeat, 1);
  assert.throws(() => parseCli(["--hevc"]), /--timeline or --interlaced/);
  assert.throws(() => parseCli(["--timeline", SCRIPT_PATH, "--hevc", "--no-wide"]), /double-wide/);
  assert.throws(() => parseCli(["--interlaced", "--hevc", "--still"]), /double-wide/);
  assert.throws(() => parseCli(["--timeline", SCRIPT_PATH, "--hevc", "--wide-crf", "17"]), /--hevc-crf/);
  assert.throws(() => parseCli(["--timeline", SCRIPT_PATH, "--hevc-crf", "18"]), /--hevc-crf is for --hevc/);
  for (const bad of ["17.5", "-1", "52", "x"]) assert.throws(() => parseCli(["--timeline", SCRIPT_PATH, "--hevc", "--hevc-crf", bad]), bad);
});

test("wide: the sidecar says wide 2; the 1472 clips' sidecar is unchanged", () => {
  assert.deepEqual(finishedSidecar({ name: "02-wake", repeat: 1 }, { wide: true }), { finished: true, repeat: 1, wide: 2 });
  assert.deepEqual(finishedSidecar({ name: "04-weather", repeat: 2 }, { wide: false }), { finished: true, repeat: 2 });
  assert.deepEqual(finishedSidecar({ name: "04-weather", repeat: 2 }), { finished: true, repeat: 2 });
  assert.deepEqual(wideSidecar(), { finished: true, repeat: 1, wide: 2 });
  assert.deepEqual(wideSidecar(3), { finished: true, repeat: 3, wide: 2 });
  assert.throws(() => wideSidecar(0));
});

test("wide: only a lossless master is accepted as the source", () => {
  const master = "x264 - core 165 r3222 - options: cabac=1 ref=1 ... rc=cqp mbtree=0 qp=0 ip_ratio=1.40";
  assert.equal(wideSourceCheck({ pixFmt: "gbrp", encoderSettings: master }), true);
  assert.equal(wideSourceCheck({ pixFmt: "rgb24", encoderSettings: master }), true);
  // the -444-reference.mp4: 4:4:4 YUV at CRF 14
  assert.throws(() => wideSourceCheck({ file: "x-444-reference.mp4", pixFmt: "yuv444p", encoderSettings: "x264 - core 165 - options: rc=crf mbtree=1 crf=14.0 qcomp=0.60" }), /not a lossless RGB master/);
  // RGB, but lossy
  assert.throws(() => wideSourceCheck({ pixFmt: "gbrp", encoderSettings: "x264 - options: rc=crf mbtree=1 crf=14.0" }), /not stored losslessly.*crf=14.0/);
  assert.throws(() => wideSourceCheck({ pixFmt: "gbrp", encoderSettings: "x264 - options: rc=cqp qp=10" }), /not stored losslessly/);
  // a finished clip (4:2:0), or nothing readable
  assert.throws(() => wideSourceCheck({ pixFmt: "yuv420p", encoderSettings: master }), /not a lossless RGB master/);
  assert.throws(() => wideSourceCheck({ pixFmt: "gbrp", encoderSettings: null }), /none found/);
});

test("cli: double-wide is the default with --timeline or --interlaced; --no-wide gives 1472", () => {
  const o = parseCli(["--name", "weather-show", "--timeline", SCRIPT_PATH, "--no-live-status"]);
  assert.equal(o.wide, true, "double-wide is the default (owner, 1 Dec 2026)");
  assert.equal(o.wideCrf, WIDE_CRF);
  assert.equal(parseCli(["--timeline", SCRIPT_PATH, "--wide"]).wide, true, "--wide still accepted");
  assert.equal(parseCli(["--timeline", SCRIPT_PATH, "--wide-crf", "20"]).wideCrf, 20);
  assert.equal(parseCli(["--interlaced"]).wide, true);
  assert.equal(parseCli(["--timeline", SCRIPT_PATH, "--no-wide"]).wide, false);
  assert.equal(parseCli(["--interlaced", "--no-wide"]).wide, false);
  assert.equal(parseCli([]).wide, false, "a quilt-only loop makes no finished clips");
  assert.equal(parseCli(["--interlaced", "--still"]).wide, false, "a still is not a video clip");
  assert.throws(() => parseCli(["--wide"]), /--timeline or --interlaced/);
  assert.throws(() => parseCli(["--timeline", SCRIPT_PATH, "--wide", "--no-wide"]), /pick one/);
  assert.throws(() => parseCli(["--timeline", SCRIPT_PATH, "--no-wide", "--wide-crf", "17"]), /not --no-wide/);
  assert.throws(() => parseCli(["--wide-crf", "17"]), /--wide-crf/);
  assert.throws(() => parseCli(["--interlaced", "--wide", "--still"]), /no --still/);
  for (const bad of ["14.5", "-1", "52", "x"]) assert.throws(() => parseCli(["--timeline", SCRIPT_PATH, "--wide", "--wide-crf", bad]), bad);
});

test("cli: --timeline reads the script and sets the take's frame rate", () => {
  const o = parseCli(["--name", "weather-show", "--views", "48", "--timeline", SCRIPT_PATH, "--no-live-status"]);
  assert.equal(o.timeline.clips.length, 6);
  assert.equal(o.fps, 30);
  assert.equal(o.crossfade, "off");
  assert.throws(() => parseCli(["--timeline", SCRIPT_PATH, "--still"]), /no --still/);
  assert.throws(() => parseCli(["--timeline", SCRIPT_PATH, "--page", "offline=0"]), /may not set offline/);
});
