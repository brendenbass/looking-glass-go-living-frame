// ffmpeg and ffprobe: the lossless masters, the encodes, decoding frames back, probing.
// The encode recipes are pure argument builders (unit-tested); running them is below.
//
// Colour: every YUV file is BT.601, limited range, and tagged so. The Go's OpenGlass player shows
// a flat H.264 through the display engine, whose default is BT.601 limited, and converts its own
// cached interlaced video with fixed BT.601 limited coefficients (code read, 30 Nov 2026). Quilt
// video is decoded in software on the device; BT.601 there too keeps one convention throughout.

import { spawn } from "node:child_process";
import { openSync, readSync, closeSync } from "node:fs";
import { findTool } from "./find-tool.mjs";

export const FFMPEG = findTool("ffmpeg");
export const FFPROBE = findTool("ffprobe");

/** BT.601 limited range, tagged in the stream (matrix, primaries, transfer, range). */
export const BT601_TAGS = ["-colorspace", "smpte170m", "-color_primaries", "smpte170m", "-color_trc", "smpte170m", "-color_range", "tv"];

/** RGB to YUV with the BT.601 matrix into limited range, accurate rounding, then the pixel format. */
export function toYuvFilter(pixFmt) {
  // setparams: ffmpeg 8 takes the stream's colour tags from the frames, so the primaries and
  // transfer must be set on them (the -color_* options alone left those two "unknown").
  return `scale=out_color_matrix=bt601:out_range=tv:flags=accurate_rnd+full_chroma_int,format=${pixFmt},setparams=colorspace=smpte170m:color_primaries=smpte170m:color_trc=smpte170m:range=tv`;
}

/** Black on the right up to the next multiple of 64 pixels wide; the picture stays at the left. */
export const GO_PAD_FILTER = "pad=w=ceil(iw/64)*64:h=ih:x=0:y=0:color=black";

/** The width of a "go" clip for a screen this wide. */
export function goPaddedWidth(screenW) {
  return Math.ceil(screenW / 64) * 64;
}

/** YUV back to RGB the way a BT.601 limited-range player does (for measuring a round trip). */
export function fromYuvFilter() {
  return "scale=in_color_matrix=bt601:in_range=tv:flags=accurate_rnd+full_chroma_int,format=rgb24";
}

/**
 * A decoded double-wide clip as the screen shows it, approximately: to RGB at full width, then
 * every second column (the player samples one column of each pair; its colour sample is shared).
 */
export function wideShownFilter({ screenW = 1440, screenH = 2560 } = {}) {
  return `${fromYuvFilter()},scale=${screenW}:${screenH}:flags=neighbor`;
}

// ---- memory caps ----
//
// At 4092 x 4092 one frame is 50 to 67 MB, and an encoder holds as many frames as it has threads,
// lookahead, B-frames and references (x264 also keeps half-pel planes per reference), and
// ffmpeg queues frames between its stages when the encoder is slower than the decoder. With the
// defaults the H.264 quilt encode peaked at 6.5 GB and H.265 at 4.6 GB on this Mac (measured
// 30 Nov 2026 with /usr/bin/time -l). Every recipe here is capped; measured peaks with these caps
// on the 250-frame 4092 x 4092 loop: lossless capture encoder about 0.5 GB, H.264 1.9 GB, H.265
// 2.2 GB (the final encodes run after Chrome has stopped).

/** Input options that keep ffmpeg's decoder and queues small: two decoder threads, one queued packet. */
export const LOW_MEMORY_INPUT = ["-threads", "2", "-thread_queue_size", "1"];
/** One filter thread. */
export const LOW_MEMORY_FILTER = ["-filter_threads", "1"];
/** Lossless RGB H.264 with no lookahead and two threads (bit-exact: checked against the capture every run). */
export const LOSSLESS_RGB = ["-c:v", "libx264rgb", "-qp", "0", "-preset", "ultrafast", "-tune", "zerolatency", "-threads", "2", "-x264-params", "rc-lookahead=0:sync-lookahead=0", "-pix_fmt", "rgb24"];

/** The raw frames as the page sends them: RGBA, bottom row first. */
export function rawRgbaInput({ width, height, fps, input }) {
  return ["-thread_queue_size", "1", "-f", "rawvideo", "-pix_fmt", "rgba", "-s", `${width}x${height}`, "-framerate", String(fps), "-i", input];
}

/**
 * The lossless capture master: raw RGBA frames from WebGL (bottom row first) on stdin, flipped
 * to the normal top-first order, stored as lossless H.264 RGB.
 */
export function masterArgs({ width, height, fps, out }) {
  return [
    "-hide_banner", "-loglevel", "error", "-y",
    ...rawRgbaInput({ width, height, fps, input: "pipe:0" }),
    ...LOW_MEMORY_FILTER, "-vf", "vflip",
    ...LOSSLESS_RGB, "-g", String(fps),
    out,
  ];
}

/**
 * The loop master: frames [preroll, preroll + frames) of the capture, or, with a cross-fade, the
 * same with its last `fadeFrames` blended into the `fadeFrames` frames captured just before the
 * loop's first frame (ffmpeg xfade, linear), so the last frame leads into the first as the frame
 * before it would. Still lossless. `raw` describes a raw RGBA file (bottom row first) as input
 * instead of an encoded master.
 */
export function loopMasterArgs({ input, out, fps, preroll, frames, fadeFrames = 0, raw = null }) {
  if (fadeFrames > preroll) throw new RangeError(`a ${fadeFrames}-frame cross-fade needs that many frames before the loop (have ${preroll})`);
  const src = raw ? "[0:v]vflip," : "[0:v]";
  const graph = fadeFrames > 0
    ? `${src}split=2[a][b];[a]trim=start_frame=${preroll}:end_frame=${preroll + frames},setpts=PTS-STARTPTS[main];` +
      `[b]trim=start_frame=${preroll - fadeFrames}:end_frame=${preroll},setpts=PTS-STARTPTS[pre];` +
      `[main][pre]xfade=transition=fade:duration=${(fadeFrames / fps).toFixed(6)}:offset=${((frames - fadeFrames) / fps).toFixed(6)},format=rgb24[v]`
    : `${src}trim=start_frame=${preroll}:end_frame=${preroll + frames},setpts=PTS-STARTPTS,format=rgb24[v]`;
  return [
    "-hide_banner", "-loglevel", "error", "-y",
    ...(raw ? rawRgbaInput({ ...raw, fps, input }) : [...LOW_MEMORY_INPUT, "-i", input]),
    ...LOW_MEMORY_FILTER, "-filter_complex", graph, "-map", "[v]",
    "-r", String(fps), "-frames:v", String(frames),
    ...LOSSLESS_RGB, "-g", String(fps),
    out,
  ];
}

/** Quilt video, H.264 or H.265, 4:2:0, BT.601 limited, in MP4 (memory capped: see above). */
export function quiltEncodeArgs({ codec, input, out, fps }) {
  const common = ["-hide_banner", "-loglevel", "error", "-y", ...LOW_MEMORY_INPUT, "-i", input, "-an", ...LOW_MEMORY_FILTER, "-vf", toYuvFilter("yuv420p"), "-r", String(fps)];
  if (codec === "h264") {
    return [...common, "-c:v", "libx264", "-preset", "slow", "-crf", "16", "-profile:v", "high", "-pix_fmt", "yuv420p", "-g", String(2 * fps), "-threads", "2", "-x264-params", "rc-lookahead=10:ref=2", ...BT601_TAGS, "-tag:v", "avc1", "-movflags", "+faststart", out];
  }
  if (codec === "h265") {
    return [...common, "-c:v", "libx265", "-preset", "medium", "-crf", "18", "-pix_fmt", "yuv420p", "-x265-params", "log-level=error:pools=2:frame-threads=1:rc-lookahead=5:lookahead-slices=0:bframes=2", "-g", String(2 * fps), ...BT601_TAGS, "-tag:v", "hvc1", "-movflags", "+faststart", out];
  }
  throw new RangeError(`unknown codec ${codec}`);
}

/**
 * No B-frames, for every file the Go decodes in hardware (finished clips and the interlaced files):
 * its hardware decoder (v4l2slh264dec) mis-decodes B-frames. Measured 1 Dec 2026 on a cut of the
 * show's 02-wake: 79 of 122 frames differed from the software decode with B-frames, 0 with -bf 0;
 * on the panel, square blocks and specks until the next keyframe. Quilt clips are decoded in software
 * when the Go prepares them, so they keep B-frames.
 */
export const NO_B_FRAMES = ["-bf", "0"];

/**
 * The interlaced picture, 1440 x 2560, H.264 in MP4, BT.601 limited:
 * - "main": 4:2:0 at CRF 14 (the file for the device; the device's own pre-render uses CRF 18);
 * - "hq": 4:2:0 at CRF 4 (a much higher quality to compare on the device);
 * - "444": 4:4:4 at CRF 14 (High 4:4:4; the device's hardware decoder cannot take it: for the Mac only);
 * - "go": as "main", padded with black on the right to a width that is a multiple of 64 (1472 for
 *   1440). The Go's graphics route takes only such widths (measured 1 Dec 2026: a 1440-wide clip
 *   fell back to the video layer, which flashes black between clips; 1472 did not). The player
 *   shows only the left 1440 columns, as with its own prepared clips (go-player/HANDOFF.md).
 * The three files the Go decodes in hardware ("main", "hq", "go") have no B-frames (NO_B_FRAMES).
 */
export function interlacedEncodeArgs({ variant, input, out, fps }) {
  const v = { main: { crf: 14, pix: "yuv420p", profile: "high", hw: true }, hq: { crf: 4, pix: "yuv420p", profile: "high", hw: true }, 444: { crf: 14, pix: "yuv444p", profile: "high444" }, go: { crf: 14, pix: "yuv420p", profile: "high", pad: true, hw: true } }[variant];
  if (!v) throw new RangeError(`unknown interlaced variant ${variant}`);
  const vf = (v.pad ? `${GO_PAD_FILTER},` : "") + toYuvFilter(v.pix);
  return [
    "-hide_banner", "-loglevel", "error", "-y", ...LOW_MEMORY_INPUT, "-i", input, "-an",
    ...LOW_MEMORY_FILTER, "-vf", vf, "-r", String(fps),
    "-c:v", "libx264", "-preset", "slow", "-crf", String(v.crf), "-profile:v", v.profile, "-pix_fmt", v.pix, "-g", String(2 * fps),
    ...(v.hw ? NO_B_FRAMES : []), "-threads", "2", "-x264-params", "rc-lookahead=10",
    ...BT601_TAGS, "-tag:v", "avc1", "-movflags", "+faststart", out,
  ];
}

/**
 * One clip of a timeline take (weather show): frames [from, to) of the lossless interlaced master,
 * encoded exactly as the "go" variant above (4:2:0, CRF 14, padded with black on the right to a
 * multiple of 64 pixels wide), so the Go draws it on its graphics route and prepares nothing.
 */
export function clipEncodeArgs({ input, out, fps, from, to }) {
  if (!(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to > from)) throw new RangeError(`clipEncodeArgs: frames ${from}..${to}`);
  return [
    "-hide_banner", "-loglevel", "error", "-y", ...LOW_MEMORY_INPUT, "-i", input, "-an",
    ...LOW_MEMORY_FILTER, "-vf", `trim=start_frame=${from}:end_frame=${to},setpts=PTS-STARTPTS,${GO_PAD_FILTER},${toYuvFilter("yuv420p")}`,
    "-r", String(fps), "-frames:v", String(to - from),
    "-c:v", "libx264", "-preset", "slow", "-crf", "14", "-profile:v", "high", "-pix_fmt", "yuv420p", "-g", String(2 * fps),
    ...NO_B_FRAMES, "-threads", "2", "-x264-params", "rc-lookahead=10",
    ...BT601_TAGS, "-tag:v", "avc1", "-movflags", "+faststart", out,
  ];
}

// ---- double-wide finished clips (go-player patch 0003, sidecar "wide": 2) ----
//
// H.264 on the Go keeps colour at half resolution (4:2:0), which smears neighbouring views of the
// woven picture into each other (PLAN-go-player-features.md, Feature 5). A double-wide clip is the
// woven picture at twice the width, each luma column written twice, so its 4:2:0 colour planes are
// as wide as the screen: one colour sample per screen column, rows averaged in pairs. The player
// with patch 0003 squeezes it back onto the screen. Owner, 1 Dec 2026, the same clip in both
// formats on the Go: "73 better".

/**
 * Quality of the double-wide clips. Chosen 1 Dec 2026 by frames shown a second on the Go for the
 * busiest clip (02-wake, test build): CRF 14 (95.9 Mbit/s) 28.65, CRF 17 (70.7) 29.05-29.09,
 * CRF 20 (49.9) 29.2-29.4; the best quality that held at least 29.0 a second, as today's 1472-wide
 * clips hold 29.2-29.4 (go-player/HANDOFF.md, Feature 5 phase B).
 */
export const WIDE_CRF = 17;

/**
 * RGB (lossless master) to the double-wide 4:2:0 picture: BT.601 limited 4:4:4 first, then luma
 * columns doubled (`neighbor`) and the colour planes kept at full width with rows averaged in pairs
 * (`area`), merged as yuv420p. A simple filtergraph (one input, one output) for -vf.
 */
export function wideFilter({ screenW = 1440, screenH = 2560 } = {}) {
  if (!(Number.isInteger(screenW) && Number.isInteger(screenH) && screenW > 0 && screenH > 0 && screenH % 2 === 0)) throw new RangeError(`wideFilter: screen ${screenW}x${screenH}`);
  return `${toYuvFilter("yuv444p")},extractplanes=y+u+v[wy][wu][wv];` +
    `[wy]scale=${2 * screenW}:${screenH}:flags=neighbor[wy2];` +
    `[wu]scale=${screenW}:${screenH / 2}:flags=area[wu2];` +
    `[wv]scale=${screenW}:${screenH / 2}:flags=area[wv2];` +
    `[wy2][wu2][wv2]mergeplanes=map0s=0:map0p=0:map1s=1:map1p=0:map2s=2:map2p=0:format=yuv420p,` +
    "setparams=colorspace=smpte170m:color_primaries=smpte170m:color_trc=smpte170m:range=tv";
}

/**
 * How a clip is cut from the take's master: frames [from, to). By default the trim filter, which
 * decodes the master from its first frame and drops the frames before `from` (for the show's last
 * clip about 1,500 frames, 16 s, while the encoder waits). With `seek` (--seek-cut, off by default)
 * the input is sought to half a frame before `from` instead: ffmpeg decodes from the keyframe
 * before it (the master has one every second) and drops only the frames in between. Frame-exact:
 * the five cuts of today's show gave the same frames' md5s both ways (speed review, 3 Dec 2026).
 * Returns { input: options before -i, filter: the start of -vf, output: options after -vf }.
 */
export function clipCut({ fps, from = null, to = null, seek = false }) {
  const cut = from !== null || to !== null;
  if (!cut) return { input: [], filter: "", output: [] };
  if (seek && from > 0) return { input: ["-ss", ((from - 0.5) / fps).toFixed(6)], filter: "", output: ["-frames:v", String(to - from)] };
  return { input: [], filter: `trim=start_frame=${from}:end_frame=${to},setpts=PTS-STARTPTS,`, output: ["-frames:v", String(to - from)] };
}

/**
 * A double-wide finished clip (2 x screenW by screenH; 2880x2560 for this Go), H.264 High 4:2:0,
 * BT.601 limited, no B-frames and ONE reference frame (each 2880x2560 decoder buffer is 11 MB of the
 * Go's 256 MB video pool), keyframe every 2 s. `from`/`to` cut frames [from, to) of the input (a
 * timeline take's master); without them the whole input is encoded (--interlaced's loop master).
 * The input must be a lossless master: check it with wideSourceCheck first.
 */
export function wideEncodeArgs({ input, out, fps, crf = WIDE_CRF, from = null, to = null, screenW = 1440, screenH = 2560, seek = false, preset = "slow" }) {
  const cut = from !== null || to !== null;
  if (cut && !(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to > from)) throw new RangeError(`wideEncodeArgs: frames ${from}..${to}`);
  if (!(Number.isInteger(crf) && crf >= 0 && crf <= 51)) throw new RangeError(`wideEncodeArgs: crf ${crf}`);
  checkPreset(preset);
  const c = clipCut({ fps, from, to, seek });
  return [
    "-hide_banner", "-loglevel", "error", "-y", ...LOW_MEMORY_INPUT, ...c.input, "-i", input, "-an",
    ...LOW_MEMORY_FILTER, "-vf", `${c.filter}${wideFilter({ screenW, screenH })}`,
    "-r", String(fps), ...c.output,
    "-c:v", "libx264", "-preset", preset, "-crf", String(crf), "-profile:v", "high", "-level", "5.1", "-pix_fmt", "yuv420p", "-g", String(2 * fps),
    ...NO_B_FRAMES, "-threads", "2", "-x264-params", "rc-lookahead=10:ref=1",
    ...BT601_TAGS, "-tag:v", "avc1", "-movflags", "+faststart", out,
  ];
}

// ---- double-wide finished clips in H.265 (--hevc; needs go-player patch 0005) ----
//
// The Go's video chip decodes H.265 in hardware, faster than H.264 and frame-exact (decode-only,
// 3 Dec 2026: reports/h265-decode-test-2026-12-03.md). The same double-wide picture as above
// (wideFilter), encoded by x265 for that decoder: Main profile 4:2:0 8-bit, no B-frames (as for
// H.264: the Go's decoder is untested with them, and the player refuses them), ONE reference frame
// (the 256 MB video pool), closed GOPs with a keyframe every 2 s, BT.601 limited, tag hvc1.
// A Go without patch 0005 sends an H.265 clip through "preparing" (a transcode lasting minutes):
// such clips belong in media/ only with the 0005 player.

/**
 * Quality of the H.265 double-wide clips: matched to WIDE_CRF (H.264 CRF 17) by the round trip as
 * the screen shows it (RGB PSNR against the uncompressed double-wide picture), on 02-wake and the
 * rain film, 3 Dec 2026: CRF 18 is the highest that matches both (02-wake 41.72 against 41.05 dB
 * at 173 against 175 MB; rain 37.45 against 37.54, 0.09 dB lower, at 312 against 401 MB; CRF 19
 * falls below on both; CRF 17 beats both but gives rain 204 Mbit/s). x265 gives colour less than
 * x264 does (rain's colour planes 0.8 dB lower, its brightness 1.0 dB higher). Table:
 * go-player/HANDOFF.md, "Patch 0005".
 */
export const HEVC_CRF = 18;

/**
 * x265 settings for the Go's hardware decoder. **No `level-idc`:** naming a level makes x265 cap
 * the bit rate at that level's limit (level 5.1: a 160 Mbit/s buffer, `vbv-maxrate=160000` in the
 * stream's settings record), and in 02-wake's busiest seconds the cap made every keyframe 7 to 9 dB
 * worse than the frames around it (frames 300, 360, 420: a soft frame every 2 s, then a large
 * P-frame repairing it; 3 Dec 2026, go-player/HANDOFF.md "Patch 0005"). Without it x265 writes the
 * level of the picture size and frame rate, 5.0, and caps nothing; the Go's decoder is not expected
 * to check levels (not yet tried on the Go with a 5.0 stream). `pools=4:frame-threads=1` keeps an
 * encode near 1.5 GB. x265 is not byte-reproducible: the same encode twice gave different files
 * (0.2 % apart in size).
 */
export const HEVC_X265_PARAMS = "log-level=error:bframes=0:ref=1:open-gop=0:lookahead-slices=0:pools=4:frame-threads=1";

/**
 * A double-wide finished clip in H.265 (2 x screenW by screenH): the same picture as
 * wideEncodeArgs, x265 preset slow (about 25 % fewer bits than preset fast at the same quality, in
 * an early test on a short cut of the show's busiest seconds with level 5.1 still named). `from`/`to` cut frames [from, to) of the
 * input; the input must be a lossless master (wideSourceCheck).
 */
export function hevcEncodeArgs({ input, out, fps, crf = HEVC_CRF, from = null, to = null, screenW = 1440, screenH = 2560, seek = false, x265Params = HEVC_X265_PARAMS, preset = "slow" }) {
  const cut = from !== null || to !== null;
  if (cut && !(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to > from)) throw new RangeError(`hevcEncodeArgs: frames ${from}..${to}`);
  if (!(Number.isInteger(crf) && crf >= 0 && crf <= 51)) throw new RangeError(`hevcEncodeArgs: crf ${crf}`);
  checkPreset(preset);
  const c = clipCut({ fps, from, to, seek });
  return [
    "-hide_banner", "-loglevel", "error", "-y", ...LOW_MEMORY_INPUT, ...c.input, "-i", input, "-an",
    ...LOW_MEMORY_FILTER, "-vf", `${c.filter}${wideFilter({ screenW, screenH })}`,
    "-r", String(fps), ...c.output,
    "-c:v", "libx265", "-preset", preset, "-crf", String(crf), "-profile:v", "main", "-pix_fmt", "yuv420p", "-g", String(2 * fps),
    ...NO_B_FRAMES, "-x265-params", x265Params,
    ...BT601_TAGS, "-tag:v", "hvc1", "-movflags", "+faststart", out,
  ];
}

// ---- quick looks (--quick; off by default) ----

const PRESETS = ["ultrafast", "superfast", "veryfast", "faster", "fast", "medium", "slow", "slower", "veryslow"];
function checkPreset(preset) {
  if (!PRESETS.includes(preset)) throw new RangeError(`unknown preset ${preset}`);
}

/**
 * The encoders' presets for --quick (a quick look on the Go, tools/look.mjs): the same CRF and
 * the same stream limits as the show's clips (no B-frames, one reference frame, a keyframe every
 * 2 s, BT.601 limited), only a faster search: bigger files, made about three times faster. The
 * show's clips keep "slow". Chosen 4 Dec 2026 on 150 busy frames of 02-wake (frames 480 to 629),
 * x265 CRF 18, pools=10:frame-threads=2, PSNR against the encoder's own double-wide input:
 * ultrafast 6.0 s, 129 Mbit/s, 41.9 dB; superfast 9.4 s, 123, 42.8; veryfast 11.2 s, 128, 43.9;
 * faster 11.3 s, 128, 44.0; slow 32.4 s, 110, 45.4. Not yet frame-checked on the Go.
 */
export const QUICK_PRESET = Object.freeze({ x264: "veryfast", x265: "veryfast" });

// ---- the Mac's hardware H.265 encoder (--hevc-vt; off by default, not yet checked on the Go) ----

/**
 * Quality of the hardware encoder's clips (`-q:v`, 1 to 100, higher is better). Trials on today's
 * take (3 Dec 2026, PSNR against the encoder's own input, reports/speed-review/render-side.md): to
 * match x265 CRF 18 it needs about q 81 on 02-wake's busiest seconds (q 80: 44.4 dB at 144 Mbit/s,
 * x265 45.1 dB at 123) and about q 88 on the dozing cat (q 85: 47.9 dB at 11.7 Mbit/s, x265 49.9 at
 * 11.2). 85 is between; provisional until the owner has seen it on the Go.
 */
export const VT_Q = 85;

/**
 * A double-wide finished clip in H.265 from the Mac's video encoder (VideoToolbox): the same
 * picture as hevcEncodeArgs (wideFilter), constant quality `q`, Main 4:2:0 8-bit, no B-frames
 * (`-bf 0`: the Go's chip mis-decodes them), at most one reference frame (the Go's 256 MB video
 * pool), a keyframe every 2 s, BT.601 limited, tag hvc1. Many times faster than x265, and bigger
 * for the same quality. Hardware only (no software fallback).
 */
export function hevcVtEncodeArgs({ input, out, fps, q = VT_Q, from = null, to = null, screenW = 1440, screenH = 2560, seek = false }) {
  const cut = from !== null || to !== null;
  if (cut && !(Number.isInteger(from) && Number.isInteger(to) && from >= 0 && to > from)) throw new RangeError(`hevcVtEncodeArgs: frames ${from}..${to}`);
  if (!(Number.isInteger(q) && q >= 1 && q <= 100)) throw new RangeError(`hevcVtEncodeArgs: q ${q}`);
  const c = clipCut({ fps, from, to, seek });
  return [
    "-hide_banner", "-loglevel", "error", "-y", ...LOW_MEMORY_INPUT, ...c.input, "-i", input, "-an",
    ...LOW_MEMORY_FILTER, "-vf", `${c.filter}${wideFilter({ screenW, screenH })}`,
    "-r", String(fps), ...c.output,
    "-c:v", "hevc_videotoolbox", "-q:v", String(q), "-profile:v", "main", "-pix_fmt", "yuv420p", "-g", String(2 * fps),
    ...NO_B_FRAMES, "-max_ref_frames", "1", "-realtime", "0", "-allow_sw", "0",
    ...BT601_TAGS, "-tag:v", "hvc1", "-movflags", "+faststart", out,
  ];
}

/** The sidecar of a double-wide finished clip. */
export function wideSidecar(repeat = 1) {
  if (!(Number.isInteger(repeat) && repeat >= 1)) throw new RangeError(`wideSidecar: repeat ${repeat}`);
  return { finished: true, repeat, wide: 2 };
}

/**
 * Refuses a lossy source for a double-wide encode. Only the loop maker's lossless masters qualify:
 * RGB (gbrp / rgb24) stored by x264 at constant QP 0. `encoderSettings` is the x264 options string
 * in the file (readEncoderSettings); the -444-reference.mp4 (yuv444p, crf 14) is refused.
 */
export function wideSourceCheck({ file = "the source", pixFmt, encoderSettings }) {
  if (!["gbrp", "rgb24"].includes(pixFmt)) throw new Error(`${file} is ${pixFmt ?? "unknown"}, not a lossless RGB master: double-wide clips are made only from a take's lossless master (--keep-masters keeps it)`);
  const s = encoderSettings ?? "";
  if (!/\brc=cqp\b/.test(s) || !/\bqp=0\b/.test(s)) throw new Error(`${file} was not stored losslessly (x264 settings: ${s ? s.match(/\brc=\S+|\bcrf=\S+|\bqp=\S+/g)?.join(" ") ?? "unreadable" : "none found"}): double-wide clips are made only from a take's lossless master`);
  return true;
}

/** The x264 options string written into a file's first frame ("rc=cqp ... qp=0"), or null. */
export function readEncoderSettings(file, bytes = 8_000_000) {
  const fd = openSync(file, "r");
  try {
    const buf = Buffer.alloc(bytes);
    const n = readSync(fd, buf, 0, bytes, 0);
    const text = buf.subarray(0, n).toString("latin1");
    const i = text.indexOf("x264 - core");
    if (i < 0) return null;
    const end = text.indexOf("\0", i);
    return text.slice(i, end > i ? Math.min(end, i + 4000) : i + 4000);
  } finally {
    closeSync(fd);
  }
}

/** One frame of a file as a PNG (RGB, full size). */
export function stillArgs({ input, out, frame = 0, vf = null }) {
  const filters = [`select=eq(n\\,${frame})`, ...(vf ? [vf] : []), "format=rgb24"].join(",");
  return ["-hide_banner", "-loglevel", "error", "-y", ...LOW_MEMORY_INPUT, "-i", input, "-vf", filters, "-frames:v", "1", "-update", "1", out];
}

// ---------------------------------------------------------------------------------------------

/** ffmpeg processes running now (pid -> label), for the run's memory sampler. */
export const running = new Map();

/** Starts ffmpeg under `nice` (the same pid becomes ffmpeg) and keeps it in `running` until it exits. */
function spawnFfmpeg(args, stdio, label, nice = 10) {
  const p = spawn("nice", ["-n", String(nice), FFMPEG, ...args], { stdio });
  if (p.pid !== undefined) running.set(p.pid, label);
  p.on("exit", () => running.delete(p.pid));
  return p;
}

/** Runs ffmpeg (niced, so the live frame keeps priority) to completion. */
export function runFfmpeg(args, { log = () => {}, nice = 10, label = "ffmpeg" } = {}) {
  return new Promise((resolve, reject) => {
    const t0 = Date.now();
    log(`${label}: ffmpeg ${args.map((a) => (/\s/.test(a) ? JSON.stringify(a) : a)).join(" ")}`);
    const p = spawnFfmpeg(args, ["ignore", "ignore", "pipe"], label, nice);
    let err = "";
    p.stderr.on("data", (d) => {
      err += d;
      if (err.length > 20_000) err = err.slice(-20_000);
    });
    p.on("error", reject);
    p.on("exit", (code) => {
      if (code === 0) resolve({ ms: Date.now() - t0 });
      else reject(new Error(`${label}: ffmpeg exited with ${code}: ${err.trim().slice(-2000)}`));
    });
  });
}

/**
 * A writer that feeds raw frames to an ffmpeg process. write() resolves only when the frame has
 * been handed to the pipe, so the caller may reuse its buffer and never has more than one frame
 * queued.
 */
export function frameWriter(args, { log = () => {}, label = "writer" } = {}) {
  log(`${label}: ffmpeg ${args.join(" ")}`);
  const p = spawnFfmpeg(args, ["pipe", "ignore", "pipe"], label);
  let err = "";
  p.stderr.on("data", (d) => {
    err += d;
  });
  let failed = null;
  const exited = new Promise((resolve) => p.on("exit", (code) => resolve(code)));
  p.on("error", (e) => {
    failed = e;
  });
  p.stdin.on("error", (e) => {
    failed = e;
  });
  let frames = 0;
  return {
    proc: p,
    get frames() {
      return frames;
    },
    async write(buf) {
      if (failed) throw failed;
      frames++;
      await new Promise((resolve, reject) => p.stdin.write(buf, (e) => (e ? reject(e) : resolve())));
    },
    async close() {
      p.stdin.end();
      const code = await exited;
      if (code !== 0 || failed) throw new Error(`${label}: ffmpeg exited with ${code}: ${(failed?.message ?? "") + err.trim().slice(-2000)}`);
      return frames;
    },
    kill() {
      try {
        p.kill("SIGKILL");
      } catch {
        /* gone */
      }
    },
  };
}

/** Decodes `input` to raw frames (after `vf`), calling onFrame(buffer, index) for each, in order. */
export function decodeFrames(input, { width, height, vf = null, pixFmt = "rgb24", onFrame, log = () => {} }) {
  const bpp = { rgb24: 3, rgba: 4, gray: 1 }[pixFmt];
  const size = width * height * bpp;
  // passthrough: frames a `select` drops stay dropped (a constant-rate output would repeat frames to fill the gaps).
  const args = ["-hide_banner", "-loglevel", "error", ...LOW_MEMORY_INPUT, "-i", input, ...LOW_MEMORY_FILTER, ...(vf ? ["-vf", vf] : []), "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", pixFmt, "pipe:1"];
  log(`decode: ffmpeg ${args.join(" ")}`);
  return new Promise((resolve, reject) => {
    const p = spawnFfmpeg(args, ["ignore", "pipe", "pipe"], "decode");
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    // Chunks are copied into one frame-sized buffer at a time; the stream is paused while whole
    // frames are handed on, so at most a frame or two is held in memory.
    let frame = Buffer.allocUnsafe(size);
    let filled = 0;
    let index = 0;
    let chain = Promise.resolve();
    p.stdout.on("data", (chunk) => {
      const ready = [];
      for (let off = 0; off < chunk.length; ) {
        const take = Math.min(size - filled, chunk.length - off);
        chunk.copy(frame, filled, off, off + take);
        filled += take;
        off += take;
        if (filled === size) {
          ready.push(frame);
          frame = Buffer.allocUnsafe(size);
          filled = 0;
        }
      }
      if (!ready.length) return;
      p.stdout.pause();
      chain = chain
        .then(async () => {
          for (const f of ready) await onFrame(f, index++);
        })
        .then(() => p.stdout.resume(), (e) => {
          p.kill("SIGKILL");
          reject(e);
        });
    });
    p.on("exit", async (code) => {
      await chain.catch(() => {});
      if (code === 0) resolve(index);
      else reject(new Error(`decode ${input}: ffmpeg exited with ${code}: ${err.trim().slice(-1000)}`));
    });
  });
}

/** ffprobe's view of a video file: codec, profile, pixel format, size, frame count, duration, rate, colour tags, bit rate. */
export function probe(file) {
  return new Promise((resolve, reject) => {
    const args = ["-v", "error", "-select_streams", "v:0", "-count_packets",
      "-show_entries", "stream=codec_name,profile,level,pix_fmt,width,height,nb_frames,nb_read_packets,r_frame_rate,avg_frame_rate,duration,bit_rate,color_space,color_range,color_primaries,color_transfer,codec_tag_string:format=format_name,duration,size,bit_rate",
      "-of", "json", file];
    const p = spawn(FFPROBE, args, { stdio: ["ignore", "pipe", "pipe"] });
    let out = "", err = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (err += d));
    p.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`ffprobe ${file}: ${err.trim()}`));
      const j = JSON.parse(out);
      resolve({ stream: j.streams?.[0] ?? null, format: j.format ?? null, args: ["ffprobe", ...args].join(" ") });
    });
  });
}

/**
 * The filtergraph of psnrRgb. Frames are paired by the nearest timestamp: the lossless masters
 * (Matroska) store times in milliseconds (0.067 s for frame 2), the MP4s exactly (0.0667 s), and
 * psnr's default pairing (the latest frame at or before) then compared about a third of the frames
 * with the frame before (found 3 Dec 2026: 02-wake, double-wide H.264 CRF 17, as shown against its
 * lossless master: 30.6 dB average and 20.3 lowest with the default pairing, 32.3 and 28.5 paired
 * this way). PSNRs in reports made before this are too low for moving clips.
 */
export function psnrGraph({ crop = null, shownVf = null } = {}) {
  return `[0:v]${shownVf ?? `${crop ? `crop=${crop}:0:0,` : ""}${fromYuvFilter()}`}[a];[1:v]format=rgb24[b];[a][b]psnr=ts_sync_mode=nearest`;
}

/**
 * PSNR of `encoded` against the lossless `reference`, both turned into RGB (the encoded one as a
 * BT.601 limited-range player does). Returns { average, min, r, g, b } in dB.
 */
export function psnrRgb(encoded, reference, { log = () => {}, crop = null, shownVf = null } = {}) {
  const graph = psnrGraph({ crop, shownVf });
  const args = ["-hide_banner", "-nostats", ...LOW_MEMORY_INPUT, "-i", encoded, ...LOW_MEMORY_INPUT, "-i", reference, ...LOW_MEMORY_FILTER, "-filter_complex", graph, "-f", "null", "-"];
  log(`psnr: ffmpeg ${args.join(" ")}`);
  return new Promise((resolve, reject) => {
    const p = spawnFfmpeg(args, ["ignore", "ignore", "pipe"], "psnr");
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("exit", (code) => {
      if (code !== 0) return reject(new Error(`psnr: ${err.trim().slice(-500)}`));
      const line = err.split("\n").find((l) => l.includes("PSNR") && l.includes("average:"));
      const num = (k) => {
        const m = line?.match(new RegExp(`${k}:(inf|[0-9.]+)`));
        return m ? (m[1] === "inf" ? Infinity : Number(m[1])) : null;
      };
      resolve({ average: num("average"), min: num("min"), r: num(" r"), g: num(" g"), b: num(" b"), line: line?.trim() ?? null });
    });
  });
}
