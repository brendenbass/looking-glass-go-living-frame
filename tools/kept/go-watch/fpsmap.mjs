// usage: node fpsmap.mjs <fps.log> <sample.log> [day YYYY-MM-DD]
// Assigns each per-second line of the test build's fps.log to the clip playing (slideshow index from
// the sampler) and sums frames shown a second per clip; also the sampler's decoded/drawn rates and
// how long each clip ran between index changes.
import fs from "node:fs";
const [fpsF, sampF, day = "2026-12-01"] = process.argv.slice(2);
const samp = fs.readFileSync(sampF, "utf8").split("\n").map((l) => l.match(/^(\d\d:\d\d:\d\d\.\d\d) idx=(\d+) dec=([\d.]+)\/s gpujob=([\d.]+)\/s/)).filter(Boolean)
  .map((m) => ({ t: Date.parse(`${day}T${m[1]}0Z`) / 1000, idx: Number(m[2]), dec: Number(m[3]), gpu: Number(m[4]) }));
const names = {};
for (const l of fs.readFileSync(sampF, "utf8").split("\n")) { const m = l.match(/^\s+(\d+)\s+(\S+\.mp4)$/); if (m) names[m[1]] = m[2]; }
const idxAt = (t) => { let best = null; for (const s of samp) if (s.t <= t) best = s; else break; return best; };
const per = {};
for (const l of fs.readFileSync(fpsF, "utf8").split("\n")) {
  const m = l.match(/^([\d.]+) w=(\d+) mode=(\d+) frames=(\d+) in ([\d.]+) s = [\d.]+\/s max_gap=([\d.]+)/);
  if (!m) continue;
  const t1 = Number(m[1]), dt = Number(m[5]), t0 = t1 - dt;
  if (t0 < samp[0].t || t1 > samp.at(-1).t) continue;
  const a = idxAt(t0), b = idxAt(t1);
  if (!a || !b || a.idx !== b.idx) continue; // straddles a change of clip
  if (process.env.STEADY && samp.some((s, i) => i > 0 && s.idx !== samp[i - 1].idx && s.t >= t0 && s.t <= t1 + 1.8)) continue; // the sampler sees a change up to 1.7 s late
  const p = (per[a.idx] ??= { frames: 0, secs: 0, n: 0, minRate: 99, maxGap: 0, w: m[2] });
  p.frames += Number(m[4]); p.secs += dt; p.n++; p.minRate = Math.min(p.minRate, Number(m[4]) / dt); p.maxGap = Math.max(p.maxGap, Number(m[6]));
}
// sampler rates (skip the first sample after a change) and run lengths between changes
const rates = {}, runs = {};
let start = null, prev = null;
for (const s of samp) {
  if (prev && s.idx === prev.idx) { const r = (rates[s.idx] ??= { dec: 0, gpu: 0, n: 0 }); r.dec += s.dec; r.gpu += s.gpu; r.n++; }
  if (!prev || s.idx !== prev.idx) { if (prev && start) (runs[prev.idx] ??= []).push(+(s.t - start).toFixed(1)); start = s.t; }
  prev = s;
}
for (const k of Object.keys(per).sort()) {
  const p = per[k], r = rates[k];
  console.log(`${k} ${names[k] ?? "?"} w=${p.w}: shown ${(p.frames / p.secs).toFixed(2)}/s over ${p.secs.toFixed(0)} s (worst second ${p.minRate.toFixed(1)}, largest gap ${p.maxGap.toFixed(0)} ms) | sampler decoded ${(r.dec / r.n).toFixed(1)}/s drawn ${(r.gpu / r.n / 2).toFixed(1)}/s | runs (s, between index changes, first partial): ${(runs[k] ?? []).join(", ")}`);
}
