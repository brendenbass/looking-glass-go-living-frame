// Test clips for the Go (hardware encoder against today's x265), with sidecars and the Mac's per-frame
// NV12 md5s for the frame check. node goclips.mjs <master> <outdir>
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { hevcEncodeArgs, hevcVtEncodeArgs, FFMPEG } from "/Users/you/holographic-frame/.claude/worktrees/agent-a56b6c3e4a7b7127a/loops/lib/ffmpeg.mjs";
const [master, outDir] = process.argv.slice(2);
mkdirSync(outDir, { recursive: true });
const cuts = [
  { name: "wake-busy", from: 493, to: 553, what: "02-wake's busiest 2 s (cycle frames 493-552: the cat setting off round the back, the projector rising)" },
  { name: "weather", from: 1000, to: 1120, what: "4 s of 04-weather (cycle frames 1000-1119: the number turning)" },
];
const encoders = [
  { name: "vt-q80", args: (o) => hevcVtEncodeArgs({ ...o, q: 80 }) },
  { name: "vt-q85", args: (o) => hevcVtEncodeArgs({ ...o, q: 85 }) },
  { name: "x265-crf18", args: (o) => hevcEncodeArgs({ ...o }) },
];
const rows = [];
for (const c of cuts) {
  for (const e of encoders) {
    const file = `speedtest-${c.name}-${e.name}.mp4`;
    const out = join(outDir, file);
    const r = spawnSync(FFMPEG, e.args({ input: master, out, fps: 30, from: c.from, to: c.to, seek: true }), { encoding: "utf8" });
    if (r.status !== 0) throw new Error(r.stderr.slice(-800));
    writeFileSync(`${out}.json`, JSON.stringify({ finished: true, repeat: 1, wide: 2 }) + "\n");
    // the Mac's software decode, NV12 as the Go's decoder gives it, one md5 a frame
    const m = spawnSync(FFMPEG, ["-hide_banner", "-loglevel", "error", "-i", out, "-pix_fmt", "nv12", "-f", "framemd5", "-"], { encoding: "utf8", maxBuffer: 1 << 24 });
    const md5s = m.stdout.split("\n").filter((l) => /^\d/.test(l)).map((l) => l.split(",").pop().trim());
    writeFileSync(join(outDir, `${file}.nv12-md5.txt`), md5s.join("\n") + "\n");
    const bytes = statSync(out).size;
    rows.push({ file, frames: md5s.length, mb: +(bytes / 1e6).toFixed(2), mbit: +((bytes * 8) / ((c.to - c.from) / 30) / 1e6).toFixed(1), what: c.what, encoder: e.name });
  }
}
writeFileSync(join(outDir, "clips.json"), JSON.stringify(rows, null, 2) + "\n");
for (const r of rows) console.log(`${r.file}: ${r.frames} frames, ${r.mb} MB, ${r.mbit} Mbit/s`);
