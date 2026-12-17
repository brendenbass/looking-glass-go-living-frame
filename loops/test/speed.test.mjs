// Unit tests for the speed review's encoder options (3 Dec 2026): --seek-cut, --encode-jobs. node --test loops/test/
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { clipCut, hevcEncodeArgs, wideEncodeArgs, hevcVtEncodeArgs, VT_Q, HEVC_X265_PARAMS } from "../lib/ffmpeg.mjs";
import { parseCli, x265ThreadParams } from "../make-loop.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRIPT_PATH = join(ROOT, "weather-show", "show-timeline.json");

test("seek cut: off, the clip is trimmed from the master's start (today's command, unchanged)", () => {
  assert.deepEqual(clipCut({ fps: 30, from: 795, to: 885 }), { input: [], filter: "trim=start_frame=795:end_frame=885,setpts=PTS-STARTPTS,", output: ["-frames:v", "90"] });
  assert.deepEqual(clipCut({ fps: 30 }), { input: [], filter: "", output: [] });
  const a = hevcEncodeArgs({ input: "m.mkv", out: "c.mp4", fps: 30, from: 795, to: 885 });
  assert.ok(!a.includes("-ss"));
  assert.match(a[a.indexOf("-vf") + 1], /^trim=start_frame=795:end_frame=885,setpts=PTS-STARTPTS,/);
  assert.equal(a[a.indexOf("-x265-params") + 1], HEVC_X265_PARAMS);
});

test("seek cut: on, the input is sought to half a frame before the clip, no trim, the same frame count", () => {
  assert.deepEqual(clipCut({ fps: 30, from: 795, to: 885, seek: true }), { input: ["-ss", "26.483333"], filter: "", output: ["-frames:v", "90"] });
  // the first clip starts at the master's first frame: nothing to seek
  assert.deepEqual(clipCut({ fps: 30, from: 0, to: 200, seek: true }).input, []);
  for (const f of [hevcEncodeArgs, wideEncodeArgs]) {
    const a = f({ input: "m.mkv", out: "c.mp4", fps: 30, from: 1485, to: 2000, seek: true });
    const ss = a.indexOf("-ss");
    assert.ok(ss >= 0 && ss < a.indexOf("-i"), "-ss before -i (input seeking)");
    assert.equal(a[ss + 1], "49.483333");
    assert.ok(!a[a.indexOf("-vf") + 1].includes("trim="));
    assert.equal(a[a.indexOf("-frames:v") + 1], "515");
    // everything else as without the seek
    const b = f({ input: "m.mkv", out: "c.mp4", fps: 30, from: 1485, to: 2000 });
    const strip = (x) => x.filter((v, i) => !(v === "-ss" || x[i - 1] === "-ss")).map((v) => (typeof v === "string" ? v.replace(/^trim=[^,]+,setpts=PTS-STARTPTS,/, "") : v));
    assert.deepEqual(strip(a), strip(b));
  }
});

test("cli: --seek-cut and --encode-jobs are off by default and for --timeline", () => {
  const tl = ["--timeline", SCRIPT_PATH];
  assert.equal(parseCli(tl).seekCut, false);
  assert.equal(parseCli(tl).encodeJobs, 1);
  assert.equal(parseCli([...tl, "--seek-cut"]).seekCut, true);
  assert.equal(parseCli([...tl, "--encode-jobs", "2"]).encodeJobs, 2);
  assert.throws(() => parseCli([...tl, "--encode-jobs", "5"]), /bad --encode-jobs/);
  assert.throws(() => parseCli([...tl, "--encode-jobs", "1.5"]), /bad --encode-jobs/);
  assert.throws(() => parseCli(["--seek-cut"]), /--seek-cut is for --timeline/);
  assert.throws(() => parseCli(["--encode-jobs", "2"]), /--encode-jobs is for --timeline/);
});

test("hardware encoder: constant quality, no B-frames, one reference frame, keyframe every 2 s, BT.601 limited, hvc1, hardware only", () => {
  const a = hevcVtEncodeArgs({ input: "m.mkv", out: "c.mp4", fps: 30, from: 200, to: 795, seek: true });
  const v = (k) => a[a.indexOf(k) + 1];
  assert.equal(v("-c:v"), "hevc_videotoolbox");
  assert.equal(v("-q:v"), String(VT_Q));
  assert.equal(v("-bf"), "0");
  assert.equal(v("-max_ref_frames"), "1");
  assert.equal(v("-g"), "60");
  assert.equal(v("-profile:v"), "main");
  assert.equal(v("-pix_fmt"), "yuv420p");
  assert.equal(v("-allow_sw"), "0");
  assert.equal(v("-tag:v"), "hvc1");
  assert.equal(v("-color_range"), "tv");
  assert.equal(v("-colorspace"), "smpte170m");
  assert.equal(v("-ss"), "6.650000");
  assert.equal(v("-frames:v"), "595");
  assert.throws(() => hevcVtEncodeArgs({ input: "m", out: "c", fps: 30, q: 0 }), /q 0/);
  assert.throws(() => hevcVtEncodeArgs({ input: "m", out: "c", fps: 30, q: 101 }), /q 101/);
});

test("cli: --x265-threads and --hevc-vt are off by default; each only with what it changes", () => {
  const tl = ["--timeline", SCRIPT_PATH];
  const o = parseCli([...tl, "--hevc"]);
  assert.equal(o.x265Threads, null);
  assert.equal(o.hevcVt, false);
  assert.equal(o.vtQ, VT_Q);
  assert.deepEqual(parseCli([...tl, "--hevc", "--x265-threads", "10,2"]).x265Threads, { pools: 10, frameThreads: 2 });
  assert.equal(x265ThreadParams({ pools: 10, frameThreads: 2 }), HEVC_X265_PARAMS.replace("pools=4", "pools=10").replace("frame-threads=1", "frame-threads=2"));
  assert.throws(() => parseCli([...tl, "--x265-threads", "10,2"]), /--x265-threads is for --hevc/);
  assert.throws(() => parseCli([...tl, "--hevc", "--x265-threads", "10"]), /bad --x265-threads/);
  assert.equal(parseCli([...tl, "--hevc", "--hevc-vt", "--vt-q", "82"]).vtQ, 82);
  assert.throws(() => parseCli([...tl, "--hevc-vt"]), /--hevc-vt is for --hevc --timeline/);
  assert.throws(() => parseCli([...tl, "--hevc", "--hevc-vt", "--hevc-crf", "18"]), /with --hevc-vt use --vt-q/);
  assert.throws(() => parseCli([...tl, "--hevc", "--vt-q", "80"]), /--vt-q is for --hevc-vt/);
  assert.throws(() => parseCli([...tl, "--hevc", "--hevc-vt", "--x265-threads", "10,2"]), /--x265-threads is for --hevc/);
});
