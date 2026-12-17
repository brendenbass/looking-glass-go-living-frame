#!/usr/bin/env node
/**
 * Does the countdown's tree look different as it turns (PLAN-countdown.md, 17 Dec: "the outline and
 * the shading must differ from one to the next")? Takes the centre view (one PNG per step of the
 * turn, in order) and the same view at Home 2 (no tree), and for each step against the next prints:
 * how many pixels of the tree's outline differ (its mask: where the picture differs from Home 2 by
 * more than a threshold), the mean brightness difference inside the tree, and the tree's left half
 * against its right half (the light from one side).
 *
 *   node weather-show/tools/tree-turn-check.mjs --home <home2.png> --box x,y,w,h <step0.png> <step1.png> ... [--json out.json]
 */
import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";
import { findTool } from "../../loops/lib/find-tool.mjs";

const args = process.argv.slice(2);
const opt = (n) => {
  const i = args.indexOf(`--${n}`);
  return i >= 0 ? args[i + 1] : null;
};
const home = opt("home");
const [bx, by, bw, bh] = (opt("box") ?? "").split(",").map(Number);
const jsonOut = opt("json");
/** The tree is far brighter than the shelf behind it (which its own light also brightens): a pixel counts as tree above this luminance (0..255). */
const FLOOR = Number(opt("floor") ?? 60);
const files = args.filter((a, i) => !a.startsWith("--") && !["--home", "--box", "--json", "--floor"].includes(args[i - 1]));
if (!home || !bw || files.length < 2) throw new Error("usage: tree-turn-check.mjs --home <png> --box x,y,w,h <png> <png> ... [--json out.json]");
const read = (f) => {
  const [W] = execFileSync(findTool("ffprobe"), ["-v", "error", "-select_streams", "v", "-show_entries", "stream=width", "-of", "csv=p=0", f]).toString().trim().split(",").map(Number);
  return { W, rgb: execFileSync(findTool("ffmpeg"), ["-v", "error", "-i", f, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 }) };
};
const H0 = read(home);
const lum = (p, o) => 0.2126 * p[o] + 0.7152 * p[o + 1] + 0.0722 * p[o + 2];
const imgs = files.map(read);
const masks = imgs.map((im) => {
  const m = new Uint8Array(bw * bh);
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    const o = ((by + y) * im.W + bx + x) * 3;
    m[y * bw + x] = Math.abs(lum(im.rgb, o) - lum(H0.rgb, o)) > 18 && lum(im.rgb, o) > FLOOR ? 1 : 0;
  }
  return m;
});
const halves = imgs.map((im, k) => {
  let l = 0, nl = 0, r = 0, nr = 0;
  for (let y = 0; y < bh; y++) for (let x = 0; x < bw; x++) {
    if (!masks[k][y * bw + x]) continue;
    const v = lum(im.rgb, ((by + y) * im.W + bx + x) * 3);
    if (x < bw / 2) { l += v; nl++; } else { r += v; nr++; }
  }
  return { left: nl ? l / nl : 0, right: nr ? r / nr : 0, area: nl + nr };
});
const out = [];
for (let k = 0; k < imgs.length; k++) {
  const j = (k + 1) % imgs.length;
  let xor = 0, diff = 0, n = 0;
  for (let i = 0; i < bw * bh; i++) {
    if (masks[k][i] !== masks[j][i]) xor++;
    if (masks[k][i] && masks[j][i]) {
      const y = Math.floor(i / bw), x = i % bw;
      const o = ((by + y) * imgs[k].W + bx + x) * 3;
      diff += Math.abs(lum(imgs[k].rgb, o) - lum(imgs[j].rgb, o));
      n++;
    }
  }
  const r = { step: k, next: j, outlinePixelsDiffering: xor, treeArea: halves[k].area, meanDiffInside: +(diff / Math.max(1, n)).toFixed(1), leftOverRight: +(halves[k].left / Math.max(1e-6, halves[k].right)).toFixed(2) };
  out.push(r);
  console.log(`step ${k} -> ${j}: outline ${xor} px of ${halves[k].area} differ, inside mean difference ${r.meanDiffInside} (of 255); left/right brightness ${r.leftOverRight}`);
}
if (jsonOut) writeFileSync(jsonOut, JSON.stringify({ home, box: [bx, by, bw, bh], files, steps: out }, null, 2) + "\n");
