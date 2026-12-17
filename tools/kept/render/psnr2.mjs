// node psnr2.mjs <master> <from> <to> <clip.mp4>...: encoder PSNR of each clip against its own input
// (the master's frames [from, to) through the double-wide filter, yuv420p 2880x2560), frames paired by
// nearest timestamp; also the clip as the screen shows it against the lossless RGB master.
import { spawnSync } from "node:child_process";
import { wideFilter, wideShownFilter, FFMPEG } from "/Users/you/holographic-frame/.claude/worktrees/agent-a56b6c3e4a7b7127a/loops/lib/ffmpeg.mjs";
const [master, fromS, toS, ...clips] = process.argv.slice(2);
const from = Number(fromS), n = Number(toS) - from;
const seek = from > 0 ? ["-ss", ((from - 0.5) / 30).toFixed(6)] : [];
const run = (graph, clip) => {
  const r = spawnSync(FFMPEG, ["-hide_banner", "-nostats", "-threads", "4", "-i", clip, "-threads", "4", ...seek, "-i", master, "-filter_complex", graph, "-f", "null", "-"], { encoding: "utf8", maxBuffer: 1 << 26 });
  const line = r.stderr.split("\n").find((l) => l.includes("PSNR") && l.includes("average:")) ?? "";
  const g = (k) => Number((line.match(new RegExp(`${k}:([0-9.]+|inf)`)) ?? [])[1]);
  return { y: g(" y"), u: g(" u"), v: g(" v"), r: g(" r"), g: g(" g"), b: g(" b"), average: g("average"), min: g("min") };
};
for (const clip of clips) {
  const enc = run(`[1:v]trim=end_frame=${n},setpts=PTS-STARTPTS,${wideFilter({})}[ref];[0:v]setpts=PTS-STARTPTS[d];[d][ref]psnr=ts_sync_mode=nearest`, clip);
  const shown = run(`[0:v]${wideShownFilter({})}[a];[1:v]trim=end_frame=${n},setpts=PTS-STARTPTS,format=rgb24[b];[a][b]psnr=ts_sync_mode=nearest`, clip);
  console.log(JSON.stringify({ clip: clip.split("/").pop(), encoder: { y: enc.y, u: enc.u, v: enc.v, average: enc.average, min: enc.min }, shown: { average: shown.average, min: shown.min } }));
}
