#!/usr/bin/env node
/**
 * Two pictures side by side, labelled, each fitted (not stretched) into the same box: for
 * before-and-after comparisons and for a loop's first frame beside the frame after its end.
 *
 *   node snow-globe/tools/pair.mjs <left.png> <right.png> <out.png> "<left label>" "<right label>" [height 900] [gamma 1]
 *
 * `gamma` above 1 lifts dark tones in both (to show a faint edge); say so wherever it is used.
 * Reads only the two pictures; needs ffmpeg.
 */
import { execFileSync } from "node:child_process";
import { FFMPEG, writeSheet } from "./sheet-lib.mjs";
import { findTool } from "../../loops/lib/find-tool.mjs";

const [a, b, out, la, lb, hArg, gArg] = process.argv.slice(2);
if (!a || !b || !out) throw new Error('usage: pair.mjs <left.png> <right.png> <out.png> "<left label>" "<right label>" [height] [gamma]');
const H = Number(hArg ?? 900), G = Number(gArg ?? 1);
const size = (f) => execFileSync(findTool("ffprobe"), ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", f]).toString().trim().split(",").map(Number);
const [aw, ah] = size(a), [bw, bh] = size(b);
const W = Math.ceil(Math.max((aw * H) / ah, (bw * H) / bh) / 2) * 2;
const fit = (f) => {
  const vf = `scale=${W}:${H}:force_original_aspect_ratio=decrease:flags=lanczos,pad=${W}:${H}:(ow-iw)/2:(oh-ih)/2:color=0x181818${G !== 1 ? `,eq=gamma=${G}` : ""}`;
  return { rgb: execFileSync(FFMPEG, ["-v", "error", "-i", f, "-vf", vf, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 }), w: W, h: H };
};
writeSheet([{ label: la ?? "before", ...fit(a) }, { label: lb ?? "after", ...fit(b) }], 2, out);
console.log(out);
