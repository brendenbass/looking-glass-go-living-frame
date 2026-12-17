// node sheet.mjs <quilt 11x6 mp4> <out.png> <frame,frame,...>: check sheet, views 0, 33 and 65 of each frame (label: frame, view)
import { spawnSync } from "node:child_process";
import { writeFileSync, rmSync } from "node:fs";
import { composeSheet } from "/Users/you/holographic-frame/loops/lib/pixels.mjs";
const [quilt, out, list] = process.argv.slice(2);
const frames = list.split(",").map(Number);
const FF = "/opt/homebrew/bin/ffmpeg";
const tw = 372, th = 682, views = [[0, 0, 3410], [33, 0, 1364], [65, 3720, 0]];
const sel = frames.map((f) => `eq(n\\,${f})`).join("+");
const fc = `[0:v]select='${sel}',split=3[a][b][c];` + views.map(([v, x, y], i) => `[${"abc"[i]}]crop=${tw}:${th}:${x}:${y}[v${i}]`).join(";") + ";[v0][v1][v2]hstack=3";
const r = spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-i", quilt, "-filter_complex", fc, "-fps_mode", "passthrough", "-f", "rawvideo", "-pix_fmt", "rgb24", "-"], { maxBuffer: 1 << 30 });
if (r.status !== 0) throw new Error(String(r.stderr));
const rowBytes = 3 * tw * 3 * th;
if (r.stdout.length !== rowBytes * frames.length) throw new Error(`got ${r.stdout.length} bytes, want ${rowBytes * frames.length}`);
const items = [];
frames.forEach((f, k) => {
  const row = r.stdout.subarray(k * rowBytes, (k + 1) * rowBytes);
  views.forEach(([v], i) => {
    const rgb = new Uint8Array(tw * th * 3);
    for (let y = 0; y < th; y++) rgb.set(row.subarray((y * 3 * tw + i * tw) * 3, (y * 3 * tw + (i + 1) * tw) * 3), y * tw * 3);
    items.push({ rgb, w: tw, h: th, label: `${f}  ${v}` });
  });
});
const sheet = composeSheet(items, { columns: 3 });
const raw = `${out}.rgb`;
writeFileSync(raw, sheet.rgb);
const w = spawnSync(FF, ["-hide_banner", "-loglevel", "error", "-y", "-f", "rawvideo", "-pix_fmt", "rgb24", "-s", `${sheet.width}x${sheet.height}`, "-i", raw, "-frames:v", "1", "-update", "1", out]);
rmSync(raw);
if (w.status !== 0) throw new Error(String(w.stderr));
console.log(`wrote ${out} (${sheet.width}x${sheet.height})`);
