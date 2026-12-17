#!/usr/bin/env node
/**
 * The brightest small spot in a region of a picture (PNG), measured (L6b: "about grey 60 to 90 at
 * the brightest spot" of the light a scene throws on the shelf). The region is cut into `box` x `box`
 * pixel squares; prints the brightest square's place, its mean luminance (linear, Rec. 709 weights on
 * decoded sRGB), the sRGB grey of the same luminance, and its mean sRGB colour.
 *
 *   node weather-show/tools/brightest-spot.mjs <picture.png> "name:x,y,w,h" [...] [--box 8]
 */
import { execFileSync } from "node:child_process";
import { findTool } from "../../loops/lib/find-tool.mjs";

const args = process.argv.slice(2);
const bi = args.indexOf("--box");
const B = bi >= 0 ? Number(args[bi + 1]) : 8;
const rest = bi >= 0 ? args.filter((_, i) => i !== bi && i !== bi + 1) : args;
const [file, ...regions] = rest;
if (!file || !regions.length) throw new Error('usage: brightest-spot.mjs <picture.png> "name:x,y,w,h" ... [--box 8]');
const [W, H] = execFileSync(findTool("ffprobe"), ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width,height", "-of", "csv=p=0", file]).toString().trim().split(",").map(Number);
const rgb = execFileSync(findTool("ffmpeg"), ["-v", "error", "-i", file, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 });
const lin = (v) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};
const toSrgb = (l) => Math.round(255 * (l <= 0.0031308 ? 12.92 * l : 1.055 * l ** (1 / 2.4) - 0.055));
for (const r of regions) {
  const [name, spec] = r.split(":");
  const [x0, y0, w, h] = spec.split(",").map(Number);
  let best = null;
  for (let y = y0; y + B <= Math.min(H, y0 + h); y += Math.max(1, B >> 1)) {
    for (let x = x0; x + B <= Math.min(W, x0 + w); x += Math.max(1, B >> 1)) {
      let lum = 0, sr = 0, sg = 0, sb = 0;
      for (let j = y; j < y + B; j++) for (let i = x; i < x + B; i++) {
        const o = (j * W + i) * 3;
        lum += 0.2126 * lin(rgb[o]) + 0.7152 * lin(rgb[o + 1]) + 0.0722 * lin(rgb[o + 2]);
        sr += rgb[o]; sg += rgb[o + 1]; sb += rgb[o + 2];
      }
      const n = B * B;
      if (!best || lum / n > best.lum) best = { x, y, lum: lum / n, c: [sr / n, sg / n, sb / n].map(Math.round) };
    }
  }
  console.log(`${name.padEnd(14)} brightest ${B}x${B} at ${best.x},${best.y}: luminance ${best.lum.toFixed(4)} (grey ${toSrgb(best.lum)})  sRGB ${best.c.join(",")}`);
}
