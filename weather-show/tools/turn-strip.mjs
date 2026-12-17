#!/usr/bin/env node
/**
 * A strip of a turning hologram from hologram-stills.mjs's single views: one row per view, one column
 * per moment, each cut to the hologram and labelled with its view and turn (degrees). For looking at
 * how the number goes through edge-on in each view (PLAN-countdown.md, 17 Dec, the fifth take).
 *
 *   node weather-show/tools/turn-strip.mjs <dir> <case> <out.png> --views 0,33,65 --yaw 60:120:5 --crop x,y,w,h [--x 2]
 *   (frames are 630 + 7/6 per degree, as the programme's staying turn; files <dir>/<case>-f<frame>-v<view>.png)
 */
import { execFileSync } from "node:child_process";
import { join } from "node:path";
import { writeSheet } from "../../snow-globe/tools/sheet-lib.mjs";
import { findTool } from "../../loops/lib/find-tool.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : d;
};
const [dir, name, out] = args;
const views = opt("views", "0,33,65").split(",").map(Number);
const [y0, y1, ys] = opt("yaw", "60:120:5").split(":").map(Number);
const [cx, cy, cw, ch] = opt("crop", "46,70,280,190").split(",").map(Number);
const X = Number(opt("x", "1"));
const frame = (yaw) => Math.round((630 + (yaw * 7) / 6) * 10000) / 10000;
const items = [];
for (const v of views) {
  for (let yaw = y0; yaw <= y1; yaw += ys) {
    const file = join(dir, `${name}-f${frame(yaw)}-v${v}.png`);
    const rgb = execFileSync(findTool("ffmpeg"), ["-v", "error", "-i", file, "-vf", `crop=${cw}:${ch}:${cx}:${cy}${X !== 1 ? `,scale=${cw * X}:${ch * X}:flags=lanczos` : ""}`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
    items.push({ label: `V${v} ${yaw}`, rgb, w: cw * X, h: ch * X });
  }
}
writeSheet(items, Math.floor((y1 - y0) / ys) + 1, out);
console.log(out);
