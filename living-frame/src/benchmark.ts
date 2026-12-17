import { VIEW_PRESET_IDS, type ViewPreset } from "./config";
import { emptySummary, type FrameStats, type FrameSummary } from "./stats";

export interface BenchmarkOptions {
  /** Preset ids to try; default: all, ordered by total quilt pixels. */
  presets?: string[];
  /** Settle time after switching preset, ms. */
  warmupMs?: number;
  /** Measurement window per preset, ms. */
  measureMs?: number;
  /** Stop after the first preset whose average fps falls below this. */
  floorFps?: number;
  /** Start a session first if none is active (the popup may be blocked without a click; rendering still runs). */
  enterIfNeeded?: boolean;
  /** Restore the preset that was active before the sweep. */
  restore?: boolean;
}

export interface SoakOptions {
  /** Preset to hold; default: the current one. */
  preset?: string;
  minutes?: number;
  sampleEveryS?: number;
}

export interface BenchmarkRow {
  preset: string;
  views: number;
  quilt: string;
  tile: string;
  megapixels: number;
  avgFps: number;
  p95Ms: number;
  worstMs: number;
  cpuMs: number;
  gpuMs: number | null;
  drawCalls: number;
  status: "ok" | "below floor" | "refused" | "skipped";
  note: string;
}

export interface SoakSample {
  atS: number;
  avgFps: number;
  p95Ms: number;
  worstMs: number;
  gpuMs: number | null;
}

export interface BenchmarkResult {
  kind: "sweep" | "soak";
  startedAt: string;
  conditions: Record<string, string | number | boolean>;
  rows: BenchmarkRow[];
  soak: SoakSample[];
  error: string | null;
  /** One line to read out or paste back: highest presets that held 60 and 30 fps, and the conditions. */
  summary: string;
}

/** A preset "holds" a rate when its average is within ~5% of it and its 95th-percentile frame is within ~20% of the frame budget. */
export const HOLD_RULES = [
  { fps: 60, minAvgFps: 57, maxP95Ms: 20 },
  { fps: 30, minAvgFps: 28.5, maxP95Ms: 40 },
] as const;

/** What the benchmark needs from the page; keeps this module out of the render loop. */
export interface BenchmarkHost {
  stats: FrameStats;
  resolvePreset(id: string): ViewPreset | undefined;
  checkPreset(p: ViewPreset): string | null;
  setViews(id: string): { ok: boolean; reason?: string };
  currentViews(): string;
  isPresenting(): boolean;
  enter(): Promise<void>;
  drawCallsPerFrame(): number;
  conditions(): Record<string, string | number | boolean>;
  progress(text: string | null): void;
}

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));
const r1 = (v: number): number => Math.round(v * 10) / 10;

async function measure(host: BenchmarkHost, ms: number): Promise<FrameSummary> {
  const since = performance.now();
  await sleep(ms);
  return host.stats.summarize(since, emptySummary());
}

/**
 * Steps through quilt presets with a session running and measures each:
 * average fps, 95th-percentile and worst frame time, CPU time in
 * renderer.render() and GPU time when the timer extension exists.
 */
export async function runSweep(host: BenchmarkHost, options: BenchmarkOptions = {}): Promise<BenchmarkResult> {
  const warmupMs = options.warmupMs ?? 1500;
  const measureMs = options.measureMs ?? 4000;
  const floor = options.floorFps ?? 20;
  const result: BenchmarkResult = { kind: "sweep", startedAt: new Date().toISOString(), conditions: {}, rows: [], soak: [], error: null, summary: "" };
  const before = host.currentViews();

  if (!host.isPresenting() && options.enterIfNeeded !== false) await host.enter();
  if (!host.isPresenting()) {
    result.error = "No Looking Glass session is active; press L (or Enter) first.";
    return result;
  }

  const ids = options.presets ?? [...VIEW_PRESET_IDS];
  const presets = ids
    .map((id) => host.resolvePreset(id))
    .filter((p): p is ViewPreset => p !== undefined)
    .sort((a, b) => a.quiltWidth * a.quiltHeight - b.quiltWidth * b.quiltHeight || a.columns * a.rows - b.columns * b.rows);

  let stopped = false;
  for (const p of presets) {
    const row: BenchmarkRow = {
      preset: p.id,
      views: p.columns * p.rows,
      quilt: `${p.quiltWidth}x${p.quiltHeight}`,
      tile: `${Math.round(p.quiltWidth / p.columns)}x${Math.round(p.quiltHeight / p.rows)}`,
      megapixels: r1((p.quiltWidth * p.quiltHeight) / 1e6),
      avgFps: 0, p95Ms: 0, worstMs: 0, cpuMs: 0, gpuMs: null, drawCalls: 0,
      status: "skipped",
      note: "",
    };
    result.rows.push(row);
    if (stopped) {
      row.note = `not run: an earlier preset fell below ${floor} fps`;
      continue;
    }
    const why = host.checkPreset(p);
    if (why) {
      row.status = "refused";
      row.note = why;
      continue;
    }
    host.progress(`benchmark: ${p.id} (${row.views} views, ${row.quilt}) warming up`);
    const applied = host.setViews(p.id);
    if (!applied.ok) {
      row.status = "refused";
      row.note = applied.reason ?? "refused";
      continue;
    }
    await sleep(warmupMs);
    if (!host.isPresenting()) {
      row.note = "session ended during warm-up";
      result.error = row.note;
      break;
    }
    host.progress(`benchmark: ${p.id} (${row.views} views, ${row.quilt}) measuring`);
    const s = await measure(host, measureMs);
    row.avgFps = r1(s.avgFps);
    row.p95Ms = r1(s.p95FrameMs);
    row.worstMs = r1(s.worstFrameMs);
    row.cpuMs = r1(s.avgCpuMs);
    row.gpuMs = s.avgGpuMs === null ? null : r1(s.avgGpuMs);
    row.drawCalls = host.drawCallsPerFrame();
    row.status = s.avgFps < floor ? "below floor" : "ok";
    if (row.status === "below floor") stopped = true;
  }

  if (options.restore !== false) host.setViews(before);
  result.conditions = host.conditions();
  result.summary = summarize(result);
  host.progress(null);
  return result;
}

/** Holds one preset for a while and samples it, to expose thermal throttling on a fanless machine. */
export async function runSoak(host: BenchmarkHost, options: SoakOptions = {}): Promise<BenchmarkResult> {
  const minutes = options.minutes ?? 3;
  const every = (options.sampleEveryS ?? 10) * 1000;
  const result: BenchmarkResult = { kind: "soak", startedAt: new Date().toISOString(), conditions: {}, rows: [], soak: [], error: null, summary: "" };
  if (!host.isPresenting()) await host.enter();
  if (!host.isPresenting()) {
    result.error = "No Looking Glass session is active; press L (or Enter) first.";
    return result;
  }
  const before = host.currentViews();
  if (options.preset && options.preset !== before) {
    const applied = host.setViews(options.preset);
    if (!applied.ok) {
      result.error = applied.reason ?? "preset refused";
      return result;
    }
  }
  const start = performance.now();
  const end = start + minutes * 60_000;
  while (performance.now() < end && host.isPresenting()) {
    host.progress(`soak: ${host.currentViews()} ${Math.round((performance.now() - start) / 1000)} / ${minutes * 60} s`);
    const s = await measure(host, every);
    result.soak.push({
      atS: Math.round((performance.now() - start) / 1000),
      avgFps: r1(s.avgFps),
      p95Ms: r1(s.p95FrameMs),
      worstMs: r1(s.worstFrameMs),
      gpuMs: s.avgGpuMs === null ? null : r1(s.avgGpuMs),
    });
  }
  if (options.preset && options.preset !== before) host.setViews(before);
  result.conditions = { ...host.conditions(), soakPreset: options.preset ?? before };
  result.summary = summarize(result);
  host.progress(null);
  return result;
}

function describeConditions(c: BenchmarkResult["conditions"]): string {
  const chrome = /Chrome\/([\d.]+)/.exec(String(c["userAgent"] ?? ""))?.[1] ?? "?";
  return [
    `XR ${c["xrSessionActive"] ? "on" : "OFF"}`,
    `page ${c["pageVisible"] ? "visible" : "HIDDEN"}${c["hasFocus"] ? "" : " (no focus)"}`,
    `calibration ${c["calibration"]}`,
    `popup ${c["popup"]}`,
    `inline ${c["inlineView"]}`,
    `Chrome ${chrome}`,
  ].join(", ");
}

export function summarize(r: BenchmarkResult): string {
  const when = r.startedAt.replace("T", " ").slice(0, 16);
  if (r.kind === "soak") {
    const first = r.soak[0];
    const last = r.soak[r.soak.length - 1];
    if (!first || !last) return `soak ${when}: no samples${r.error ? ` (${r.error})` : ""}`;
    return `soak ${when} on ${r.conditions["soakPreset"]}: ${first.avgFps} fps at ${first.atS}s -> ${last.avgFps} fps at ${last.atS}s` +
      ` (p95 ${first.p95Ms} -> ${last.p95Ms} ms); ${describeConditions(r.conditions)}`;
  }
  const measured = r.rows.filter((row) => row.status === "ok" || row.status === "below floor");
  const parts = HOLD_RULES.map((rule) => {
    let best: BenchmarkRow | null = null;
    for (const row of measured) {
      if (row.avgFps < rule.minAvgFps || row.p95Ms > rule.maxP95Ms) continue;
      if (!best || row.megapixels > best.megapixels) best = row;
    }
    return best ? `${rule.fps} fps held up to ${best.preset} (${best.views} views, ${best.quilt})` : `${rule.fps} fps held by none`;
  });
  return `sweep ${when}: ${parts.join("; ")}; ${describeConditions(r.conditions)}${r.error ? `; error: ${r.error}` : ""}`;
}

/** Compact fixed-width table for the overlay. */
export function formatResult(r: BenchmarkResult): string {
  if (r.error && r.rows.length === 0 && r.soak.length === 0) return `benchmark: ${r.error}`;
  const lines: string[] = [];
  if (r.kind === "sweep") {
    lines.push("preset    views quilt      tile     MP   fps  p95  worst gpu");
    for (const row of r.rows) {
      if (row.status === "refused" || row.status === "skipped") {
        lines.push(`${row.preset.padEnd(9)} ${String(row.views).padStart(5)} ${row.quilt.padEnd(10)} ${row.status}`);
        continue;
      }
      lines.push(
        `${row.preset.padEnd(9)} ${String(row.views).padStart(5)} ${row.quilt.padEnd(10)} ${row.tile.padEnd(8)} ${String(row.megapixels).padStart(4)} ${String(row.avgFps).padStart(5)} ${String(row.p95Ms).padStart(4)} ${String(row.worstMs).padStart(6)} ${row.gpuMs === null ? "n/a" : row.gpuMs}${row.status === "below floor" ? "  < floor" : ""}`,
      );
    }
  } else {
    lines.push("t(s)   fps  p95  worst gpu");
    for (const s of r.soak) {
      lines.push(`${String(s.atS).padStart(4)} ${String(s.avgFps).padStart(5)} ${String(s.p95Ms).padStart(4)} ${String(s.worstMs).padStart(6)} ${s.gpuMs ?? "n/a"}`);
    }
  }
  if (r.error) lines.push(`error: ${r.error}`);
  return lines.join("\n");
}
