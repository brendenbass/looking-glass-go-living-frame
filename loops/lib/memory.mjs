// The run's own memory sampler: every two seconds, the memory of every process the run started
// (the tool itself, the dev server, every Chrome process, every ffmpeg), as macOS's `top` reports
// it (the MEM column: physical footprint, compressed memory included), with `ps` to tell which
// process belongs to which group. Peaks per process kind and the peak of their sum, per phase,
// go into the run's report.

import { execFile } from "node:child_process";

function run(cmd, args) {
  return new Promise((resolve) => execFile(cmd, args, { maxBuffer: 8 << 20 }, (err, out) => resolve(err ? "" : String(out))));
}

/** `top -l 1 -stats pid,mem` -> Map pid -> MB. Pure. */
export function parseTopMem(text) {
  const out = new Map();
  for (const line of text.split("\n")) {
    const m = line.trim().match(/^(\d+)\s+([\d.]+)([BKMG])\+?-?\s*$/);
    if (!m) continue;
    const mult = { B: 1 / (1 << 20), K: 1 / 1024, M: 1, G: 1024 }[m[3]];
    out.set(Number(m[1]), Number(m[2]) * mult);
  }
  return out;
}

/** `ps -axo pid=,pgid=,command=` -> [{ pid, pgid, command }]. Pure. */
export function parsePs(text) {
  const rows = [];
  for (const line of text.split("\n")) {
    const m = line.trim().match(/^(\d+)\s+(\d+)\s+(.*)$/);
    if (m) rows.push({ pid: Number(m[1]), pgid: Number(m[2]), command: m[3] });
  }
  return rows;
}

/** What kind of Chrome process a command line is. Pure. */
export function chromeKind(command) {
  const t = command.match(/--type=([a-z-]+)/)?.[1];
  if (!t) return "chrome browser";
  if (t === "renderer") return "chrome renderer";
  if (t === "gpu-process") return "chrome gpu";
  if (t === "utility" && command.includes("network")) return "chrome network";
  return "chrome other";
}

/**
 * One sample: MB per kind for the processes of this run. `groups`: { chrome: pgid, vite: pgid }
 * (each started in its own group), `ffmpeg`: Map pid -> label, `self`: this process's pid. Pure.
 */
export function aggregate({ mem, ps, groups, ffmpeg, self }) {
  const kinds = {};
  const add = (k, mb) => (kinds[k] = (kinds[k] ?? 0) + mb);
  for (const r of ps) {
    const mb = mem.get(r.pid);
    if (mb === undefined) continue;
    if (r.pid === self) add("node (the tool)", mb);
    else if (groups.chrome && r.pgid === groups.chrome) add(chromeKind(r.command), mb);
    else if (groups.vite && r.pgid === groups.vite) add("vite", mb);
    else if (ffmpeg.has(r.pid)) add(`ffmpeg ${ffmpeg.get(r.pid)}`, mb);
  }
  const total = Object.values(kinds).reduce((a, b) => a + b, 0);
  return { kinds, total };
}

export function startMemorySampler({ groups, ffmpeg, intervalMs = 2000 }) {
  let phase = "start";
  const peaks = {}; // kind -> MB
  const phases = {}; // phase -> { total, at, kinds }
  let peak = { total: 0, phase: null, kinds: {} };
  let samples = 0;
  let busy = false;
  const tick = async () => {
    if (busy) return;
    busy = true;
    try {
      const [top, ps] = await Promise.all([run("top", ["-l", "1", "-stats", "pid,mem"]), run("ps", ["-axo", "pid=,pgid=,command="])]);
      const s = aggregate({ mem: parseTopMem(top), ps: parsePs(ps), groups: groups(), ffmpeg, self: process.pid });
      samples++;
      for (const [k, v] of Object.entries(s.kinds)) peaks[k] = Math.max(peaks[k] ?? 0, v);
      const ph = phases[phase];
      if (!ph || s.total > ph.total) phases[phase] = { total: s.total, kinds: s.kinds };
      if (s.total > peak.total) peak = { total: s.total, phase, kinds: s.kinds };
    } finally {
      busy = false;
    }
  };
  const timer = setInterval(tick, intervalMs);
  void tick();
  const r = (x) => Math.round(x);
  const round = (o) => Object.fromEntries(Object.entries(o).map(([k, v]) => [k, r(v)]));
  return {
    setPhase(p) {
      phase = p;
      void tick();
    },
    async stop() {
      clearInterval(timer);
      await tick();
      return {
        how: `macOS top's MEM (physical footprint) of every process this run started, sampled every ${intervalMs / 1000} s (${samples} samples); MB`,
        peakTotalMB: r(peak.total),
        peakTotalPhase: peak.phase,
        peakTotalBreakdownMB: round(peak.kinds),
        peakPerKindMB: round(peaks),
        peakTotalPerPhaseMB: Object.fromEntries(Object.entries(phases).map(([k, v]) => [k, { total: r(v.total), kinds: round(v.kinds) }])),
      };
    },
  };
}
