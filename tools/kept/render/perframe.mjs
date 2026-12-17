// Per-frame YUV PSNR of an encode against the uncompressed double-wide picture of its
// lossless reference cut; prints the worst frames.
//   node perframe.mjs <worktree> <encode.mp4> <ref.mkv> <stats.txt>
import { spawn } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const [wt, enc, ref, stats] = process.argv.slice(2);
const m = await import(join(wt, "loops/lib/ffmpeg.mjs"));
await new Promise((resolve, reject) => {
  const p = spawn("nice", ["-n", "10", m.FFMPEG, "-hide_banner", "-nostats", ...m.LOW_MEMORY_INPUT, "-i", enc, ...m.LOW_MEMORY_INPUT, "-i", ref, ...m.LOW_MEMORY_FILTER,
    "-filter_complex", `[1:v]${m.wideFilter()}[b];[0:v][b]psnr=ts_sync_mode=nearest:stats_file=${stats}`, "-f", "null", "-"], { stdio: ["ignore", "ignore", "pipe"] });
  let err = "";
  p.stderr.on("data", (d) => (err += d));
  p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error(err.slice(-1500)))));
});
const rows = readFileSync(stats, "utf8").trim().split("\n").map((l) => {
  const n = Number(l.match(/n:(\d+)/)[1]);
  const avg = Number(l.match(/psnr_avg:([0-9.inf]+)/)[1]);
  const y = Number(l.match(/psnr_y:([0-9.inf]+)/)[1]);
  return { n, avg, y };
});
rows.sort((a, b) => a.avg - b.avg);
console.log("worst:", JSON.stringify(rows.slice(0, 8)));
console.log("frames:", rows.length);
