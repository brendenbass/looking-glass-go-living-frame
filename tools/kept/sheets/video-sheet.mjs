// usage: node sheet.mjs <video.mp4> <out.png> <columns> <cropW:cropH:cropX:cropY (in the tile)> <view> <cols>x<rows> <scale> <label=time,...>
// Picks frames at the given times (s into the video), crops one view's tile (quilt view 0 bottom left),
// and lays them out with the loop maker's own label font (digits, '.', '-', ':', space only).
import { execFileSync } from "node:child_process";
import { composeSheet } from "/Users/you/holographic-frame/loops/lib/pixels.mjs";

const [video, out, columns, crop, view, grid, scale, list] = process.argv.slice(2);
const FF = "/opt/homebrew/bin/ffmpeg";
const probe = JSON.parse(execFileSync("/opt/homebrew/bin/ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "stream=width,height", "-of", "json", video]).toString()).streams[0];
const [qc, qr] = grid.split("x").map(Number);
const tw = probe.width / qc, th = probe.height / qr;
const v = Number(view);
const col = v % qc, row = Math.floor(v / qc);
const tx = col * tw, ty = probe.height - (row + 1) * th;
const [cw, ch, cx, cy] = crop.split(":").map(Number);
const s = Number(scale);
const W = Math.round(cw * s), H = Math.round(ch * s);
const items = [];
for (const pair of list.split(",")) {
  const [label, t] = pair.split("=");
  const rgb = execFileSync(FF, ["-v", "error", "-ss", t, "-i", video, "-frames:v", "1", "-vf", `crop=${cw}:${ch}:${tx + cx}:${ty + cy},scale=${W}:${H}:flags=lanczos`, "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 28 });
  items.push({ w: W, h: H, rgb: new Uint8Array(rgb), label });
}
const sheet = composeSheet(items, { columns: Number(columns), labelScale: 3 });
execFileSync(FF, ["-v", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${sheet.width}x${sheet.height}`, "-i", "-", out], { input: Buffer.from(sheet.rgb) });
console.log(out, sheet.width, "x", sheet.height);
