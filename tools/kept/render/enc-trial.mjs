// node enc-trial.mjs <master> <from> <to> <variant> <outdir> [--no-psnr]
// One encoder trial on frames [from, to) of a lossless take master: time, peak memory, size, PSNR as shown.
// Variants: x265 (today's), x265:<x265 params override, ':'-joined k=v>, vt:<q>[:<extra>], filter:<n>
import { spawnSync } from "node:child_process";
import { statSync, appendFileSync } from "node:fs";
import { join } from "node:path";
import { hevcEncodeArgs, HEVC_X265_PARAMS, wideFilter, wideShownFilter, psnrGraph, BT601_TAGS, NO_B_FRAMES, LOW_MEMORY_INPUT, LOW_MEMORY_FILTER, FFMPEG, FFPROBE } from "/Users/you/holographic-frame/.claude/worktrees/agent-a56b6c3e4a7b7127a/loops/lib/ffmpeg.mjs";

const [master, fromS, toS, variant, outDir, ...rest] = process.argv.slice(2);
const from = Number(fromS), to = Number(toS), n = to - from, fps = 30;
const noPsnr = rest.includes("--no-psnr");
const tag = variant.replace(/[^a-z0-9=.-]+/gi, "_");
const out = join(outDir, `${tag}-${from}-${to}.mp4`);
const seek = from > 0 ? ["-ss", ((from - 0.5) / fps).toFixed(6)] : [];
// today's arguments, with the cut done by input seeking instead of trim (checked frame-exact separately)
let args = hevcEncodeArgs({ input: master, out, fps, from: 0, to: n });
const iIdx = args.indexOf("-i");
args.splice(iIdx, 0, ...seek);
const vfIdx = args.indexOf("-vf");
args[vfIdx + 1] = wideFilter({});
const [kind, ...opt] = variant.split(":");
if (kind === "x265" && opt.length) {
  const p = args.indexOf("-x265-params");
  const m = new Map(HEVC_X265_PARAMS.split(":").map((kv) => kv.split("=")));
  for (const kv of opt) {
    const [k, v] = kv.split("=");
    if (v === undefined) m.delete(k);
    else m.set(k, v);
  }
  args[p + 1] = [...m].map(([k, v]) => `${k}=${v}`).join(":");
} else if (kind === "filter") {
  const f = args.indexOf("-filter_threads");
  args[f + 1] = opt[0];
  const t = args.indexOf("-threads");
  args[t + 1] = opt[1] ?? "2";
} else if (kind === "vt") {
  // the Mac's hardware encoder: constant quality, no B-frames, one reference frame, keyframe every 2 s
  const c = args.indexOf("-c:v");
  const end = args.indexOf("-colorspace");
  args.splice(c, end - c, "-c:v", "hevc_videotoolbox", "-q:v", opt[0], "-profile:v", "main", "-pix_fmt", "yuv420p", "-g", String(2 * fps), ...NO_B_FRAMES, "-max_ref_frames", "1", "-realtime", "0", ...(opt.slice(1).flatMap((kv) => { const [k, v] = kv.split("="); return [`-${k}`, v]; })));
} else if (kind !== "x265") throw new Error(`unknown variant ${variant}`);

const t0 = Date.now();
const r = spawnSync("/usr/bin/time", ["-l", FFMPEG, ...args], { encoding: "utf8" });
const secs = (Date.now() - t0) / 1000;
if (r.status !== 0) {
  console.error(r.stderr.slice(-1500));
  process.exit(1);
}
const rss = Number((r.stderr.match(/(\d+)\s+maximum resident set size/) ?? [])[1] ?? 0);
const bytes = statSync(out).size;
const pr = spawnSync(FFPROBE, ["-v", "error", "-count_packets", "-select_streams", "v:0", "-show_entries", "stream=nb_read_packets,codec_name,profile,level,has_b_frames,refs", "-of", "json", out], { encoding: "utf8" });
const st = JSON.parse(pr.stdout).streams[0];
let psnr = null;
if (!noPsnr) {
  const pa = ["-hide_banner", "-nostats", ...LOW_MEMORY_INPUT, "-i", out, ...LOW_MEMORY_INPUT, ...seek, "-i", master, ...LOW_MEMORY_FILTER, "-filter_complex", psnrGraph({ shownVf: wideShownFilter({}) }).replace("[1:v]format=rgb24[b]", `[1:v]trim=end_frame=${n},format=rgb24[b]`), "-f", "null", "-"];
  const p = spawnSync(FFMPEG, pa, { encoding: "utf8" });
  const line = p.stderr.split("\n").find((l) => l.includes("PSNR") && l.includes("average:")) ?? "";
  const g = (k) => Number((line.match(new RegExp(`${k}:([0-9.]+|inf)`)) ?? [])[1]);
  psnr = { average: g("average"), min: g("min") };
}
const res = { variant, from, to, frames: Number(st.nb_read_packets), seconds: Math.round(secs * 10) / 10, fps: Math.round((n / secs) * 100) / 100, peakMB: Math.round(rss / 1e6), mb: Math.round(bytes / 1e4) / 100, mbit: Math.round(((bytes * 8) / (n / fps) / 1e6) * 10) / 10, codec: st.codec_name, profile: st.profile, level: st.level, hasB: st.has_b_frames, refs: st.refs, psnr };
console.log(JSON.stringify(res));
appendFileSync(join(outDir, "trials.jsonl"), JSON.stringify(res) + "\n");
