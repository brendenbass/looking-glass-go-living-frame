#!/usr/bin/env node
/**
 * Mean brightness of rectangles of a picture (PNG), measured, not judged by eye (LESSONS.md, 4 Dec:
 * "measure, don't judge the woven still by eye"). Prints, per region, the mean relative luminance
 * (linear, 0..1, Rec. 709 weights on decoded sRGB) and the mean sRGB colour.
 *
 *   node snow-globe/tools/region-light.mjs <picture.png> "name:x,y,w,h" ["name:x,y,w,h" ...]
 *
 * Reads only; needs ffmpeg.
 */
import { execFileSync } from "node:child_process";
import { findTool } from "../../loops/lib/find-tool.mjs";

const [file, ...regions] = process.argv.slice(2);
if (!file || !regions.length) throw new Error('usage: region-light.mjs <picture.png> "name:x,y,w,h" ...');
const probe = execFileSync(findTool("ffprobe"), ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]).toString().trim();
const [W, H] = probe.split(",").map(Number);
const rgb = execFileSync(findTool("ffmpeg"), ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 });
const lin = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
for (const r of regions) {
  const [name, spec] = r.split(":");
  const [x, y, w, h] = spec.split(",").map(Number);
  let lum = 0, sr = 0, sg = 0, sb = 0, n = 0;
  for (let j = y; j < Math.min(H, y + h); j++) for (let i = x; i < Math.min(W, x + w); i++) {
    const o = (j * W + i) * 3;
    lum += 0.2126 * lin(rgb[o]) + 0.7152 * lin(rgb[o + 1]) + 0.0722 * lin(rgb[o + 2]);
    sr += rgb[o]; sg += rgb[o + 1]; sb += rgb[o + 2];
    n++;
  }
  console.log(`${name.padEnd(24)} luminance ${(lum / n).toFixed(4)}  sRGB ${Math.round(sr / n)},${Math.round(sg / n)},${Math.round(sb / n)}  (${n} px)`);
}
