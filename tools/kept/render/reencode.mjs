// Re-encodes H.265 finished clips from a kept lossless master with the loop maker's own
// hevcEncodeArgs (the current HEVC_X265_PARAMS), at a given CRF.
//   node reencode.mjs <worktree> one <input loop.mkv> <out.mp4> <crf>
//   node reencode.mjs <worktree> show <manifest.json> <master.mkv> <crf>   (rewrites clips + manifest)
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync, writeFileSync, statSync, createReadStream } from "node:fs";
import { join, dirname, basename } from "node:path";

const [wt, mode, a, b, crfS] = process.argv.slice(2);
const m = await import(join(wt, "loops/lib/ffmpeg.mjs"));
const crf = Number(crfS);
const ff = (args) => new Promise((resolve, reject) => {
  const p = spawn(m.FFMPEG, args, { stdio: ["ignore", "ignore", "pipe"] });
  let err = "";
  p.stderr.on("data", (d) => (err += d));
  p.on("exit", (c) => (c === 0 ? resolve() : reject(new Error(err.slice(-1500)))));
});
const md5 = (f) => new Promise((resolve) => { const h = createHash("md5"); createReadStream(f).on("data", (d) => h.update(d)).on("end", () => resolve(h.digest("hex"))); });

if (mode === "one") {
  const t0 = Date.now();
  await ff(m.hevcEncodeArgs({ input: a, out: b, fps: 30, crf }));
  const pr = await m.probe(b);
  const bytes = statSync(b).size;
  const frames = Number(pr.stream.nb_read_packets ?? pr.stream.nb_frames);
  console.log(JSON.stringify({ out: b, crf, bytes, mb: +(bytes / 1e6).toFixed(1), frames, mbit: +(bytes * 8 / (frames / 30) / 1e6).toFixed(2), level: pr.stream.level, seconds: (Date.now() - t0) / 1000, md5: await md5(b) }));
} else if (mode === "show") {
  const man = JSON.parse(readFileSync(a, "utf8"));
  const root = join(dirname(a), "..", "..", "..");
  for (const c of man.clips) {
    const out = join(dirname(a), basename(c.file));
    const [from, to] = c.filmedFrames;
    const t0 = Date.now();
    await ff(m.hevcEncodeArgs({ input: b, out, fps: man.fps, crf, from, to }));
    const pr = await m.probe(out);
    c.bytes = statSync(out).size;
    c.mb = +(c.bytes / 1e6).toFixed(2);
    c.md5 = await md5(out);
    c.level = pr.stream.level;
    c.mbitPerSecond = +(c.bytes * 8 / c.seconds / 1e6).toFixed(2);
    c.encodeSeconds = +((Date.now() - t0) / 1000).toFixed(1);
    console.log(JSON.stringify({ name: c.name, from, to, mb: c.mb, mbit: c.mbitPerSecond, level: c.level, md5: c.md5 }));
  }
  man.picture = man.picture.replace(/x265 CRF \d+/, `x265 CRF ${crf}`);
  man.reencoded = `clips re-encoded from the kept master at x265 CRF ${crf} by the builder (same frames, same settings as hevcEncodeArgs)`;
  writeFileSync(a, JSON.stringify(man, null, 2) + "\n");
  void root;
}
