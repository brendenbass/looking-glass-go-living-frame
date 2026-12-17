// Contact sheet of one view of several quilt PNGs.
// node sheet.mjs <out.png> <scale> <view> "LABEL=path.png" ...
import { execFileSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";
import { composeSheet } from "/Users/you/holographic-frame/loops/lib/pixels.mjs";

const FF = "/opt/homebrew/bin/ffmpeg";
const [out, scaleArg, viewArg, ...items] = process.argv.slice(2);
const scale = Number(scaleArg);
const view = Number(viewArg);
const cols = 8, rows = 6, qw = 2976, qh = 4092;
const tw = qw / cols, th = qh / rows;
const w = Math.round(tw * scale), h = Math.round(th * scale);
const tiles = items.map((it) => {
  const [label, rest] = it.split("=");
  const [path, v = view] = rest.split("@");
  const x = (Number(v) % cols) * tw;
  const y = qh - (Math.floor(Number(v) / cols) + 1) * th;
  const rgb = execFileSync(FF, ["-hide_banner", "-loglevel", "error", "-i", path, "-vf", `crop=${tw}:${th}:${x}:${y},scale=${w}:${h}:flags=lanczos`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  return { rgb: new Uint8Array(rgb), w, h, label };
});
const sheet = composeSheet(tiles, { columns: Math.min(3, tiles.length), labelScale: 3 });
const raw = `${out}.rgb`;
writeFileSync(raw, sheet.rgb);
execFileSync(FF, ["-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${sheet.width}x${sheet.height}`, "-i", raw, "-frames:v", "1", "-update", "1", out]);
rmSync(raw);
console.log(`${out} ${sheet.width}x${sheet.height}`);
