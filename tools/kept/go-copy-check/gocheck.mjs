// After a run: (1) the md5 of all 12 show files in the Go's media/ against the render's manifest and
// sidecars; (2) a read-only watcher for one round of the show (no stop, no sudo): which clip the
// player has open, and GPU jobs (2 per drawn frame) from /proc/interrupts, every ~0.1 s.
// node gocheck.mjs <renderDir> [seconds]
import { spawnSync } from "node:child_process";
import { readFileSync, readdirSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { join, basename } from "node:path";
import { homedir } from "node:os";

const [dir, secsArg] = process.argv.slice(2);
const secs = Number(secsArg ?? 112);
const ssh = (script, timeout = 300_000) => spawnSync("/usr/bin/ssh", ["-i", join(homedir(), ".ssh", "living_frame_go"), "-o", "BatchMode=yes", "-o", "ConnectTimeout=15", "lkg@lkg.local", "bash -s"], { input: script, encoding: "utf8", timeout, maxBuffer: 1 << 26 });
const name = basename(dir);
const m = JSON.parse(readFileSync(join(dir, `${name}-manifest.json`), "utf8"));
const want = new Map();
for (const c of m.clips) {
  want.set(`${c.name}.mp4`, c.md5);
  want.set(`${c.name}.mp4.json`, createHash("md5").update(readFileSync(join(dir, `${c.name}.mp4.json`))).digest("hex"));
}
const r = ssh(`{
trap '' HUP PIPE
cd /home/lkg/data/media && md5sum 0[1-6]-*
}
`);
const got = new Map(r.stdout.trim().split("\n").map((l) => l.trim().split(/\s+/)).map(([h, f]) => [f, h]));
let ok = 0;
const bad = [];
for (const [f, h] of want) (got.get(f) === h ? ok++ : bad.push(`${f}: Go ${got.get(f) ?? "missing"}, Mac ${h}`));
const extra = [...got.keys()].filter((f) => !want.has(f));
console.log(`md5 in media/: ${ok} of ${want.size} match${bad.length ? `; DIFFER: ${bad.join("; ")}` : ""}${extra.length ? `; extra show files: ${extra.join(", ")}` : ""}`);

// the watcher
const w = ssh(`{
trap '' HUP PIPE
P=$(pgrep -x lkg-player | head -1); [ -n "$P" ] || P=$(pgrep -f lkg-player | head -1)
echo "PID $P"
end=$(( $(date +%s) + ${secs} ))
while [ "$(date +%s)" -lt "$end" ]; do
  f=$(ls -l /proc/$P/fd 2>/dev/null | grep -o 'media/0[1-6]-[a-z-]*\\.mp4' | head -1)
  g=$(awk '/panfrost-job/ {s=0; for (i = 2; i <= NF; i++) if ($i ~ /^[0-9]+$/) s += $i; print s}' /proc/interrupts)
  echo "S $(date +%s.%N) $g \${f:--}"
  sleep 0.1
done
echo "WATCH-OK"
}
`, (secs + 60) * 1000);
writeFileSync(join(process.env.OUT ?? ".", `watch-${name}.txt`), w.stdout);
const rows = w.stdout.split("\n").filter((l) => l.startsWith("S ")).map((l) => l.split(" ")).map(([, t, g, f]) => ({ t: Number(t), g: Number(g), f }));
// runs of the same open clip
const runs = [];
for (const s of rows) {
  const last = runs.at(-1);
  if (last && last.f === s.f) {
    last.t1 = s.t;
    last.g1 = s.g;
  } else runs.push({ f: s.f, t0: s.t, t1: s.t, g0: s.g, g1: s.g });
}
const lines = [];
for (const [i, x] of runs.entries()) {
  // whole plays only (not the first and last, cut by the watch's start and end)
  const whole = i > 0 && i < runs.length - 1;
  const dur = x.t1 - x.t0;
  if (x.f === "-" || dur < 1) continue;
  lines.push(`${x.f.replace("media/", "")}: open ${dur.toFixed(2)} s, drawn ${((x.g1 - x.g0) / 2 / dur).toFixed(2)} a second${whole ? "" : " (cut by the watch)"}`);
}
console.log(`player pid ${(/PID (\S*)/.exec(w.stdout) ?? [])[1]}; ${rows.length} samples over ${rows.length ? (rows.at(-1).t - rows[0].t).toFixed(1) : 0} s${w.stdout.includes("WATCH-OK") ? "" : " (WATCH DID NOT FINISH)"}`);
for (const l of lines) console.log(`  ${l}`);
