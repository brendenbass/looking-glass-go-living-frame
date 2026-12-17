/** Summary of a window of frames. Plain numbers so automation can read them. */
export interface FrameSummary {
  frames: number;
  avgFps: number;
  avgFrameMs: number;
  p95FrameMs: number;
  worstFrameMs: number;
  /** Mean CPU time spent inside renderer.render(), ms. */
  avgCpuMs: number;
  /** Mean GPU time per frame (scene into the quilt plus, in a session, the library's interlace pass), ms; null without the timer extension. */
  avgGpuMs: number | null;
}

const CAPACITY = 8192;

/**
 * Ring buffer of per-frame timings. `record` is allocation-free; summaries
 * sort into a preallocated scratch array and are only computed a few times a
 * second.
 */
export class FrameStats {
  private readonly stamps = new Float64Array(CAPACITY);
  private readonly frameMs = new Float32Array(CAPACITY);
  private readonly cpuMs = new Float32Array(CAPACITY);
  private readonly gpuMs = new Float32Array(CAPACITY);
  private readonly scratch = new Float32Array(CAPACITY);
  private head = 0;
  private count = 0;
  private last = 0;
  /** Frames whose gap exceeded 250 ms (stalls, e.g. issue #52). */
  stalls = 0;
  lastStallMs = 0;

  /** Call once per frame with performance.now(). Returns the frame duration in ms. */
  record(now: number, cpuMs: number): number {
    const dt = this.last === 0 ? 0 : now - this.last;
    this.last = now;
    if (dt <= 0) return 0;
    if (dt > 250) {
      this.stalls++;
      this.lastStallMs = dt;
    }
    this.stamps[this.head] = now;
    this.frameMs[this.head] = dt;
    this.cpuMs[this.head] = cpuMs;
    this.gpuMs[this.head] = -1;
    this.head = (this.head + 1) % CAPACITY;
    this.count = Math.min(this.count + 1, CAPACITY);
    return dt;
  }

  /** Attach a GPU time to the most recent frame that does not have one yet (results arrive a few frames late). */
  recordGpu(ms: number, framesAgo: number): void {
    if (framesAgo >= this.count) return;
    const i = (this.head - 1 - framesAgo + CAPACITY) % CAPACITY;
    this.gpuMs[i] = ms;
  }

  /** Summary of frames recorded at or after `since` (performance.now() ms), written into `out`. */
  summarize(since: number, out: FrameSummary): FrameSummary {
    let n = 0;
    let sumFrame = 0;
    let sumCpu = 0;
    let sumGpu = 0;
    let gpuCount = 0;
    let worst = 0;
    let first = Infinity;
    let lastStamp = 0;
    for (let k = 0; k < this.count; k++) {
      const i = (this.head - 1 - k + CAPACITY) % CAPACITY;
      const stamp = this.stamps[i]!;
      if (stamp < since) break;
      const f = this.frameMs[i]!;
      this.scratch[n++] = f;
      sumFrame += f;
      sumCpu += this.cpuMs[i]!;
      const g = this.gpuMs[i]!;
      if (g >= 0) {
        sumGpu += g;
        gpuCount++;
      }
      if (f > worst) worst = f;
      if (stamp - f < first) first = stamp - f;
      if (stamp > lastStamp) lastStamp = stamp;
    }
    out.frames = n;
    if (n === 0) {
      out.avgFps = out.avgFrameMs = out.p95FrameMs = out.worstFrameMs = out.avgCpuMs = 0;
      out.avgGpuMs = null;
      return out;
    }
    const view = this.scratch.subarray(0, n);
    view.sort();
    out.avgFps = (n * 1000) / (lastStamp - first);
    out.avgFrameMs = sumFrame / n;
    out.p95FrameMs = view[Math.min(n - 1, Math.floor(n * 0.95))]!;
    out.worstFrameMs = worst;
    out.avgCpuMs = sumCpu / n;
    out.avgGpuMs = gpuCount > 0 ? sumGpu / gpuCount : null;
    return out;
  }
}

export function emptySummary(): FrameSummary {
  return { frames: 0, avgFps: 0, avgFrameMs: 0, p95FrameMs: 0, worstFrameMs: 0, avgCpuMs: 0, avgGpuMs: null };
}

interface TimerQueryExt {
  TIME_ELAPSED_EXT: number;
  GPU_DISJOINT_EXT: number;
}

/**
 * GPU time per frame via EXT_disjoint_timer_query_webgl2, when the browser
 * exposes it. Measures what is drawn between begin() and end(); the caller
 * ends it after the library's interlacing pass during a session.
 */
export class GpuTimer {
  readonly available: boolean;
  private readonly ext: TimerQueryExt | null;
  private readonly pool: WebGLQuery[] = [];
  private readonly pending: { query: WebGLQuery; frame: number }[] = [];
  private frame = 0;
  private active: WebGLQuery | null = null;

  constructor(private readonly gl: WebGL2RenderingContext) {
    this.ext = gl.getExtension("EXT_disjoint_timer_query_webgl2") as TimerQueryExt | null;
    this.available = this.ext !== null;
    this.reset();
  }

  /** (Re)creates the query pool; call after a WebGL context restore, which invalidates old queries. */
  reset(): void {
    this.pool.length = 0;
    this.pending.length = 0;
    this.active = null;
    if (!this.ext) return;
    for (let i = 0; i < 8; i++) {
      const q = this.gl.createQuery();
      if (q) {
        this.pool.push(q);
        this.pending.push({ query: q, frame: -1 });
      }
    }
  }

  begin(): void {
    if (!this.ext || this.active) return;
    let slot: { query: WebGLQuery; frame: number } | null = null;
    for (let i = 0; i < this.pending.length; i++) {
      const p = this.pending[i]!;
      if (p.frame < 0) {
        slot = p;
        break;
      }
    }
    if (!slot) return;
    slot.frame = this.frame;
    this.active = slot.query;
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, slot.query);
  }

  end(): void {
    if (!this.ext || !this.active) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.active = null;
  }

  /** Collects finished queries; calls `sink(ms, framesAgo)` for each. */
  poll(sink: (ms: number, framesAgo: number) => void): void {
    const ext = this.ext;
    if (!ext) return;
    const gl = this.gl;
    const disjoint = gl.getParameter(ext.GPU_DISJOINT_EXT) as boolean;
    for (let i = 0; i < this.pending.length; i++) {
      const slot = this.pending[i]!;
      if (slot.frame < 0 || slot.query === this.active) continue;
      if (!gl.getQueryParameter(slot.query, gl.QUERY_RESULT_AVAILABLE)) continue;
      const ns = gl.getQueryParameter(slot.query, gl.QUERY_RESULT) as number;
      if (!disjoint) sink(ns / 1e6, this.frame - slot.frame);
      slot.frame = -1;
    }
    this.frame++;
  }
}
