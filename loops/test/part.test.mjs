// Unit tests for quick looks (4 Dec 2026): a part of a scene as one finished clip (--at, --from,
// --to, --hold-seconds), the fast encoder preset (--quick), and the empty shelf (--no-cat without
// the weather hologram). Today's daily command must give the same encoder arguments as before.
import { test } from "node:test";
import assert from "node:assert/strict";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { hevcEncodeArgs, wideEncodeArgs, QUICK_PRESET } from "../lib/ffmpeg.mjs";
import { partRange, PART_MAX_FRAMES } from "../lib/part.mjs";
import { parseCli, clipArgs, x265ThreadParams, checkSubject } from "../make-loop.mjs";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..", "..");
const SCRIPT_PATH = join(ROOT, "weather-show", "show-timeline.json");
/** The daily job's command of 4 Dec (renderArgs with every speed switch on), without the script path. */
const DAILY = ["--name", "daily-20261204-050000", "--views", "66", "--timeline", SCRIPT_PATH, "--page", "hi=81&lo=69&wx=cloudy", "--hevc", "--no-psnr", "--no-live-status", "--seek-cut", "--x265-threads", "10,2"];
const ENC = { input: "<master>", out: "<clip>", fps: 30, from: 200, to: 795, screenW: 1440, screenH: 2560 };

test("part: one picture at a frame, held for --hold-seconds", () => {
  assert.deepEqual(partRange({ at: "1000", cycleFrames: 2000, fps: 30 }), { from: 1000, to: 1001, frames: 1, still: true, holdFrames: 60, written: 60 });
  assert.equal(partRange({ at: 0, cycleFrames: 2000, fps: 30, holdSeconds: 0.5 }).holdFrames, 15);
  assert.equal(partRange({ at: 1999, cycleFrames: 2000, fps: 30 }).from, 1999);
  assert.equal(partRange({ at: 5000, cycleFrames: null, fps: 30 }).from, 5000); // scene time: no cycle
  for (const bad of [{ at: 2000 }, { at: -1 }, { at: "1.5" }, { at: "" }, { at: "x" }, { at: 5, from: 1, to: 2 }, { at: 5, holdSeconds: 0 }]) {
    assert.throws(() => partRange({ cycleFrames: 2000, fps: 30, ...bad }), JSON.stringify(bad));
  }
});

test("part: frames from..to-1, within the cycle and at most a minute", () => {
  assert.deepEqual(partRange({ from: "480", to: "630", cycleFrames: 2000, fps: 30 }), { from: 480, to: 630, frames: 150, still: false, holdFrames: 1, written: 150 });
  assert.equal(partRange({ from: 1485, to: 2000, cycleFrames: 2000, fps: 30 }).frames, 515);
  assert.equal(PART_MAX_FRAMES, 1800);
  for (const bad of [{ from: 5 }, { to: 5 }, { from: 10, to: 10 }, { from: 10, to: 5 }, { from: 0, to: 2001 }, { from: 0, to: 1801, cycleFrames: null }]) {
    assert.throws(() => partRange({ cycleFrames: 2000, fps: 30, ...bad }), JSON.stringify(bad));
  }
});

test("cli: a part is off by default, and today's daily command parses as before", () => {
  const d = parseCli(DAILY);
  assert.equal(d.part, null);
  assert.equal(d.quick, false);
  assert.equal(d.wide, true);
  assert.equal(parseCli([]).part, null);
  assert.equal(parseCli([]).wide, false);
});

test("cli: --at and --from/--to, with the script or with --action none; the clip is double-wide", () => {
  const tl = ["--timeline", SCRIPT_PATH];
  const a = parseCli([...tl, "--at", "1000", "--repeat", "30", "--hevc", "--quick"]);
  assert.deepEqual(a.part, { from: 1000, to: 1001, frames: 1, still: true, holdFrames: 60, written: 60 });
  assert.equal(a.wide, true);
  assert.equal(a.repeat, 30);
  assert.equal(a.quick, true);
  assert.equal(parseCli([...tl, "--at", "5", "--hold-seconds", "4"]).part.holdFrames, 120);
  assert.equal(parseCli([...tl, "--from", "480", "--to", "630"]).part.frames, 150);
  const page = parseCli(["--action", "none", "--no-cat", "--page", "weather=1&wx=snow", "--at", "90", "--hevc"]);
  assert.equal(page.part.from, 90);
  assert.equal(page.wide, true);
  assert.equal(page.noCat, true);
  assert.equal(parseCli([...tl, "--at", "3", "--no-wide"]).wide, false);
});

test("cli: what does not go with a part is refused", () => {
  const tl = ["--timeline", SCRIPT_PATH];
  for (const [bad, why] of [
    [["--at", "5"], /--action none/], // no script and the cat's action: nothing to count frames on
    [[...tl, "--at", "2000"], /not a frame/],
    [[...tl, "--at", "5", "--from", "1", "--to", "2"], /pick one/],
    [[...tl, "--from", "5"], /go together/],
    [[...tl, "--hold-seconds", "3"], /for --at/],
    [[...tl, "--from", "1", "--to", "9", "--hold-seconds", "3"], /for --at/],
    [[...tl, "--at", "5", "--clip-store", "/tmp/x"], /--clip-store is not for a part/],
    [[...tl, "--at", "5", "--seek-cut"], /--seek-cut is not for a part/],
    [[...tl, "--at", "5", "--film-only"], /--film-only is not for a part/],
    [[...tl, "--at", "5", "--encode-jobs", "2"], /--encode-jobs is not for a part/],
    [["--action", "none", "--at", "5", "--interlaced"], /--interlaced is not for a part/],
    [["--action", "none", "--at", "5", "--still"], /--still is not for a part/],
  ]) assert.throws(() => parseCli(bad), why, bad.join(" "));
});

test("--quick: only the preset changes; the show's clips keep slow", () => {
  assert.deepEqual(QUICK_PRESET, { x264: "veryfast", x265: "veryfast" });
  const tl = ["--timeline", SCRIPT_PATH];
  for (const bad of [[...tl, "--quick", "--no-wide"], [...tl, "--hevc", "--hevc-vt", "--quick"], ["--quick"], ["--interlaced", "--quick"]]) {
    assert.throws(() => parseCli(bad), /--quick/, bad.join(" "));
  }
  // today's daily command: exactly the arguments it had (x265 slow with its thread settings)
  const daily = clipArgs({ opts: parseCli(DAILY), ...ENC });
  assert.deepEqual(daily, hevcEncodeArgs({ ...ENC, crf: 18, seek: true, x265Params: x265ThreadParams({ pools: 10, frameThreads: 2 }) }));
  assert.equal(daily[daily.indexOf("-preset") + 1], "slow");
  const quick = clipArgs({ opts: parseCli([...DAILY, "--quick"]), ...ENC });
  const i = quick.indexOf("-preset");
  assert.equal(quick[i + 1], "veryfast");
  assert.deepEqual([...quick.slice(0, i + 1), ...quick.slice(i + 2)], [...daily.slice(0, i + 1), ...daily.slice(i + 2)]);
  // H.264 double-wide likewise
  const h264 = parseCli(["--timeline", SCRIPT_PATH]);
  assert.deepEqual(clipArgs({ opts: h264, ...ENC }), wideEncodeArgs({ ...ENC, crf: 17 }));
  assert.equal(clipArgs({ opts: { ...h264, quick: true }, ...ENC }).join(" "), wideEncodeArgs({ ...ENC, crf: 17, preset: "veryfast" }).join(" "));
  assert.throws(() => hevcEncodeArgs({ ...ENC, preset: "warp" }), /unknown preset/);
  // every quick clip keeps the Go's limits: no B-frames, one reference frame, a keyframe every 2 s
  assert.ok(quick.includes("-bf") && quick[quick.indexOf("-bf") + 1] === "0");
  assert.match(quick[quick.indexOf("-x265-params") + 1], /bframes=0:ref=1:/);
  assert.equal(quick[quick.indexOf("-g") + 1], "60");
});

test("--no-cat: the weather hologram is hidden for the parallax check; with neither, an empty shelf and no check", () => {
  assert.deepEqual(checkSubject({ noCat: false, weatherBuilt: false }), { name: "cat", hide: "setCatShown" });
  assert.deepEqual(checkSubject({ noCat: false, weatherBuilt: true }), { name: "cat", hide: "setCatShown" });
  assert.deepEqual(checkSubject({ noCat: true, weatherBuilt: true }), { name: "weather hologram", hide: "setWeatherShown" });
  assert.equal(checkSubject({ noCat: true, weatherBuilt: false }), null);
  const shelf = parseCli(["--still", "--no-cat", "--action", "none"]);
  assert.equal(shelf.noCat, true);
  assert.equal(shelf.still, true);
});
