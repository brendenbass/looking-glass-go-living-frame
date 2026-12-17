// CRF sweep: H.264 CRF 17 (the loop maker's wide clips) against x265 at several CRFs, all from a
// lossless master with the loop maker's own argument builders. Prints one JSON line per encode.
//   node sweep.mjs <worktree> <master> <from|-> <to|-> <outdir> <label> <h264:17,hevc:18,...>
import { spawn } from "node:child_process";
import { statSync, existsSync, appendFileSync } from "node:fs";
import { join } from "node:path";

const [wt, master, fromS, toS, outDir, label, list] = process.argv.slice(2);
const m = await import(join(wt, "loops/lib/ffmpeg.mjs"));
const from = fromS === "-" ? null : Number(fromS);
const to = toS === "-" ? null : Number(toS);
const results = join(outDir, `${label}-results.jsonl`);

function ff(args) {
  return new Promise((resolve, reject) => {
    const p = spawn("nice", ["-n", "10", m.FFMPEG, ...args], { stdio: ["ignore", "ignore", "pipe"] });
    let err = "";
    p.stderr.on("data", (d) => (err += d));
    p.on("exit", (c) => (c === 0 ? resolve(err) : reject(new Error(`ffmpeg ${c}: ${err.slice(-1500)}`))));
  });
}

// 1. the lossless reference cut (RGB), once
const ref = join(outDir, `${label}-ref.mkv`);
if (!existsSync(ref)) {
  const cut = from !== null ? `trim=start_frame=${from}:end_frame=${to},setpts=PTS-STARTPTS` : "null";
  await ff(["-hide_banner", "-loglevel", "error", "-y", ...m.LOW_MEMORY_INPUT, "-i", master, "-vf", cut, ...(from !== null ? ["-frames:v", String(to - from)] : []), ...m.LOSSLESS_RGB, ref]);
}
const shown = m.wideShownFilter();
const wf = m.wideFilter();
const psnrLine = (err, keys) => {
  const line = err.split("\n").find((l) => l.includes("PSNR") && l.includes("average:"));
  const o = {};
  for (const k of keys) {
    const mm = line?.match(new RegExp(`\\b${k}:(inf|[0-9.]+)`));
    o[k] = mm ? Number(mm[1]) : null;
  }
  return o;
};

for (const item of list.split(",")) {
  const [codec, crfS] = item.split(":");
  const crf = Number(crfS);
  const out = join(outDir, `${label}-${codec}-crf${crf}.mp4`);
  const builder = codec === "h264" ? m.wideEncodeArgs : m.hevcEncodeArgs;
  const t0 = Date.now();
  await ff(builder({ input: master, out, fps: 30, crf, ...(from !== null ? { from, to } : {}) }));
  const encodeS = (Date.now() - t0) / 1000;
  const pr = await m.probe(out);
  const frames = Number(pr.stream.nb_read_packets);
  // A: as the screen shows it, against the lossless picture (the loop maker's own PSNR)
  const a = psnrLine(await ff(["-hide_banner", "-nostats", ...m.LOW_MEMORY_INPUT, "-i", out, ...m.LOW_MEMORY_INPUT, "-i", ref, ...m.LOW_MEMORY_FILTER, "-filter_complex", `[0:v]${shown}[a];[1:v]format=rgb24[b];[a][b]psnr=ts_sync_mode=nearest`, "-f", "null", "-"]), ["average", "min", "r", "g", "b"]);
  // B: as the screen shows it, against the uncompressed double-wide picture as shown (the codec's loss only)
  const b = psnrLine(await ff(["-hide_banner", "-nostats", ...m.LOW_MEMORY_INPUT, "-i", out, ...m.LOW_MEMORY_INPUT, "-i", ref, ...m.LOW_MEMORY_FILTER, "-filter_complex", `[0:v]${shown}[a];[1:v]${wf},${shown}[b];[a][b]psnr=ts_sync_mode=nearest`, "-f", "null", "-"]), ["average", "min", "r", "g", "b"]);
  // C: the YUV planes against the uncompressed double-wide picture
  const c = psnrLine(await ff(["-hide_banner", "-nostats", ...m.LOW_MEMORY_INPUT, "-i", out, ...m.LOW_MEMORY_INPUT, "-i", ref, ...m.LOW_MEMORY_FILTER, "-filter_complex", `[1:v]${wf}[b];[0:v][b]psnr=ts_sync_mode=nearest`, "-f", "null", "-"]), ["y", "u", "v", "average", "min"]);
  const r = { label, codec, crf, frames, mb: +(statSync(out).size / 1e6).toFixed(1), mbit: +(Number(pr.stream.bit_rate) / 1e6).toFixed(2), level: pr.stream.level, encodeS, shownVsLossless: a, shownVsUncompressed: b, yuvVsUncompressed: c };
  appendFileSync(results, JSON.stringify(r) + "\n");
  console.log(JSON.stringify(r));
}
