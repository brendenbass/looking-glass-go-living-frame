import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  HEARTBEAT_FRAME_WINDOW_MS,
  HEARTBEAT_MAX_MS,
  HEARTBEAT_MS,
  HeartbeatSender,
  heartbeatBody,
  heartbeatCameraState,
  heartbeatFrame,
  heartbeatSenses,
  isPixelExact,
  type HeartbeatBody,
  type HeartbeatFrame,
  type HeartbeatInput,
  type HeartbeatSenses,
  type HeartbeatWave,
  type SensesStatsLike,
  type WindowMeasure,
} from "../src/kiosk";
import { FrameStats, emptySummary } from "../src/stats";
import { WaveTally, type ArmEpisodeLike } from "../src/viewer/waveTally";
import type { ArmEpisode, PerceptionStats } from "../../perception/src/index";

// The library's own stats object fits what the heartbeat reads, as it is (checked by the type-check).
const _fits: (s: PerceptionStats) => SensesStatsLike = (s) => s;
void _fits;
// So does the library's raised-arm episode for the wave tally.
const _fitsEpisode: (e: ArmEpisode) => ArmEpisodeLike = (e) => e;
void _fitsEpisode;

const exact: WindowMeasure = {
  innerWidth: 1440,
  innerHeight: 2560,
  devicePixelRatio: 1,
  canvasWidth: 1440,
  canvasHeight: 2560,
  rect: { x: 0, y: 0, width: 1440, height: 2560 },
};

describe("pixel exact", () => {
  it("holds only for a 1440 x 2560 window at 1x with the canvas buffer and rectangle at (0, 0) and that size", () => {
    expect(isPixelExact(exact, 1440, 2560)).toBe(true);
    const cases: Partial<WindowMeasure>[] = [
      { innerWidth: 1439 },
      { innerHeight: 2559 },
      { devicePixelRatio: 2 },
      { devicePixelRatio: 1.0000001 },
      { canvasWidth: 4092 },
      { canvasHeight: 4092 },
      { rect: { x: 1, y: 0, width: 1440, height: 2560 } },
      { rect: { x: 0, y: 0.5, width: 1440, height: 2560 } },
      { rect: { x: 0, y: 0, width: 720, height: 1280 } },
    ];
    for (const c of cases) expect(isPixelExact({ ...exact, ...c }, 1440, 2560), JSON.stringify(c)).toBe(false);
    // A different calibration size is judged against itself.
    expect(isPixelExact(exact, 1536, 2048)).toBe(false);
  });

  it("the app's browser pane (a smaller window at 2x) is not pixel exact", () => {
    const pane: WindowMeasure = { innerWidth: 900, innerHeight: 1100, devicePixelRatio: 2, canvasWidth: 1440, canvasHeight: 2560, rect: { x: 0, y: 0, width: 1440, height: 2560 } };
    expect(isPixelExact(pane, 1440, 2560)).toBe(false);
  });
});

const input: HeartbeatInput = {
  at: 1764280000123.4,
  fps: 59.94,
  views: "66",
  hologram: "active",
  hologramError: null,
  window: exact,
  screenW: 1440,
  screenH: 2560,
  camera: "running",
  cameraError: "",
  mic: "retrying",
  micError: "could not reach the camera relay at /camera/whep (is the launcher running?)",
  director: "open",
  cat: { entry: "ember", action: "idle", drawn: true },
  visible: true,
};

/** Perception's stats as the library keeps them, with someone in view (only the fields the heartbeat reads, plus a few it ignores). */
const stats: SensesStatsLike & { running: boolean; droppedFrames: number } = {
  running: true,
  droppedFrames: 3,
  people: 1,
  sourceFps: 19.94,
  inferenceMsPerSecond: 540.6,
  deferredRuns: 37,
  tasks: {
    pose: { status: "ready", delegate: "GPU", targetHz: 12, rateHz: 11.83, avgMs: 31.24, maxMs: 44.07 },
    gestures: { status: "ready", delegate: "GPU", targetHz: 6, rateHz: 6, avgMs: 28.01, maxMs: 30.49 },
    faces: { status: "idle", delegate: "GPU", targetHz: 5, rateHz: 0, avgMs: 0, maxMs: 0 },
  },
};

describe("heartbeat body", () => {
  it("has exactly the agreed fields, in the agreed shape", () => {
    const b = heartbeatBody(input);
    expect(b).toEqual({
      v: 1,
      at: 1764280000123,
      kiosk: true,
      fps: 59.9,
      views: "66",
      hologram: "active",
      hologramError: null,
      window: { innerWidth: 1440, innerHeight: 2560, devicePixelRatio: 1, canvasWidth: 1440, canvasHeight: 2560, pixelExact: true },
      camera: "running",
      cameraError: "",
      mic: "retrying",
      micError: "could not reach the camera relay at /camera/whep (is the launcher running?)",
      director: "open",
      cat: { entry: "ember", action: "idle", drawn: true },
      visible: true,
    } satisfies HeartbeatBody);
    expect(Object.keys(b)).toEqual(["v", "at", "kiosk", "fps", "views", "hologram", "hologramError", "window", "camera", "cameraError", "mic", "micError", "director", "cat", "visible"]);
    expect(Object.keys(b.window)).toEqual(["innerWidth", "innerHeight", "devicePixelRatio", "canvasWidth", "canvasHeight", "pixelExact"]);
    // It survives JSON (no undefined, no NaN).
    expect(JSON.parse(JSON.stringify(b))).toEqual(b);
  });

  it("without camera-reading or frame-time input the body has no senses or frame field (the shape older launchers know)", () => {
    const b = heartbeatBody(input);
    expect("senses" in b).toBe(false);
    expect("frame" in b).toBe(false);
  });

  it("reports the active input types and whether the policies require built-in devices", () => {
    expect(heartbeatBody({ ...input, cameraSource: "device", micSource: "device", builtIn: true })).toMatchObject({
      cameraSource: "device",
      micSource: "device",
      builtIn: true,
    });
  });

  it("carries what reading the camera costs and the drawn-frame times, rounded, after the old fields", () => {
    const b = heartbeatBody({ ...input, senses: stats, frame: { frames: 100, avgFrameMs: 50.04, p95FrameMs: 62.36, worstFrameMs: 81.25 } });
    expect(b.senses).toEqual({
      people: 1,
      sourceFps: 19.9,
      inferenceMsPerSecond: 541,
      deferredRuns: 37,
      delegate: "GPU",
      tasks: {
        pose: { status: "ready", targetHz: 12, rateHz: 11.8, avgMs: 31.2, maxMs: 44.1 },
        gestures: { status: "ready", targetHz: 6, rateHz: 6, avgMs: 28, maxMs: 30.5 },
        faces: { status: "idle", targetHz: 5, rateHz: 0, avgMs: 0, maxMs: 0 },
      },
    } satisfies HeartbeatSenses);
    expect(b.frame).toEqual({ avgMs: 50, p95Ms: 62.4, worstMs: 81.3 } satisfies HeartbeatFrame);
    expect(Object.keys(b).slice(-3)).toEqual(["visible", "senses", "frame"]);
    expect(Object.keys(b.senses!)).toEqual(["people", "sourceFps", "inferenceMsPerSecond", "deferredRuns", "delegate", "tasks"]);
    expect(Object.keys(b.senses!.tasks.pose!)).toEqual(["status", "targetHz", "rateHz", "avgMs", "maxMs"]);
    expect(JSON.parse(JSON.stringify(b))).toEqual(b);
  });

  it("senses.wave: raised arms and wave-backs in the agreed shape (./frame status reads it)", () => {
    const tally = new WaveTally();
    const defaults = { minSwingPx: 16, minSwingSW: 0.28 };
    expect(heartbeatBody({ ...input, senses: stats, wave: tally.summary(1000, defaults) }).senses!.wave).toEqual({ arms: 0, waves: 0, palms: 0, held: 0, last: null, minPx: 16, minSW: 0.28, jitterPx: null });
    tally.episode({ swingSW: 0.6512, swings: 3, shoulderPx: 70.4, counted: true, why: "", jitterPx: 4.66, swingsAtHalf: 6 }, 1000);
    tally.episode({ swingSW: 0.2149, swings: 0, shoulderPx: 69.6, counted: false, why: "swing 0.21 of 0.28", jitterPx: 1.84, swingsAtHalf: 4 }, 5000);
    tally.answered("wave", 0);
    tally.answered("open_palm", 0);
    tally.answered("wave", 2300);
    const b = heartbeatBody({ ...input, senses: stats, wave: tally.summary(6250.4, { minSwingPx: 24, minSwingSW: 0.15 }) });
    expect(b.senses!.wave).toEqual({
      arms: 2,
      waves: 1,
      palms: 1,
      held: 1,
      last: { agoMs: 1250, swingSW: 0.21, swings: 0, shoulderPx: 70, counted: false, why: "swing 0.21 of 0.28", jitterPx: 1.8, swingsAtHalf: 4 },
      minPx: 24,
      minSW: 0.15,
      jitterPx: 3.3,
    } satisfies HeartbeatWave);
    // The agreed fields first, in the agreed order; the additions after them.
    expect(Object.keys(b.senses!.wave!)).toEqual(["arms", "waves", "palms", "held", "last", "minPx", "minSW", "jitterPx"]);
    expect(Object.keys(b.senses!.wave!.last!)).toEqual(["agoMs", "swingSW", "swings", "shoulderPx", "counted", "why", "jitterPx", "swingsAtHalf"]);
    expect(Object.keys(b.senses!).at(-1)).toBe("wave");
    expect(JSON.parse(JSON.stringify(b))).toEqual(b);
    // No camera reading: senses is null, so there is no wave line either.
    expect(heartbeatBody({ ...input, senses: null, wave: tally.summary(7000, defaults) }).senses).toBeNull();
    // Left out, the senses object is as before.
    expect("wave" in heartbeatBody({ ...input, senses: stats }).senses!).toBe(false);
  });

  it("no camera reading (null) and no frames drawn give null, not a missing field", () => {
    const b = heartbeatBody({ ...input, senses: null, frame: { frames: 0, avgFrameMs: 0, p95FrameMs: 0, worstFrameMs: 0 } });
    expect(b.senses).toBeNull();
    expect(b.frame).toBeNull();
    expect(JSON.parse(JSON.stringify(b))).toEqual(b);
    expect(heartbeatFrame(null)).toBeNull();
  });

  it("senses: the delegate is the first loaded model's (pose first); numbers that are not finite read 0", () => {
    const onCpu = heartbeatSenses({
      ...stats,
      inferenceMsPerSecond: Number.NaN,
      tasks: { pose: { ...stats.tasks.pose!, delegate: "", status: "loading" }, gestures: { ...stats.tasks.gestures!, delegate: "CPU" }, faces: { ...stats.tasks.faces!, delegate: "GPU", avgMs: Number.POSITIVE_INFINITY } },
    })!;
    expect(onCpu.delegate).toBe("CPU");
    expect(onCpu.inferenceMsPerSecond).toBe(0);
    expect(onCpu.tasks.faces!.avgMs).toBe(0);
    expect(onCpu.tasks.pose!.status).toBe("loading");
    const nothingLoaded = heartbeatSenses({ ...stats, tasks: { pose: { ...stats.tasks.pose!, delegate: "" } } })!;
    expect(nothingLoaded.delegate).toBe("");
    expect(Object.keys(nothingLoaded.tasks)).toEqual(["pose"]);
    expect(heartbeatSenses(null)).toBeNull();
  });

  it("frame: the times come from the render loop's own FrameStats (the benchmark's percentile code), over the last 5 s", () => {
    const fs = new FrameStats();
    // 20 frames a second for 10 s: 50 ms each, with one 120 ms frame in the last 5 s and a
    // 300 ms one before that window (left out).
    let t = 1000;
    fs.record(t, 1);
    for (let i = 0; i < 200; i++) {
      t += i === 40 ? 300 : i === 150 ? 120 : 50;
      fs.record(t, 1);
    }
    const s = fs.summarize(t - HEARTBEAT_FRAME_WINDOW_MS, emptySummary());
    const f = heartbeatFrame(s)!;
    expect(f.worstMs).toBe(120);
    expect(f.p95Ms).toBe(50);
    expect(f.avgMs).toBeCloseTo(50.7, 1);
    expect(HEARTBEAT_FRAME_WINDOW_MS).toBe(5000);
  });

  it("reports a wrong window as not pixel exact and a running camera without frames as stalled", () => {
    const b = heartbeatBody({ ...input, window: { ...exact, devicePixelRatio: 2 }, hologram: "error", hologramError: "NotAllowedError: x" });
    expect(b.window.pixelExact).toBe(false);
    expect(b.hologram).toBe("error");
    expect(b.hologramError).toBe("NotAllowedError: x");
    expect(heartbeatCameraState("running", "stalled")).toBe("stalled");
    expect(heartbeatCameraState("running", "ok")).toBe("running");
    expect(heartbeatCameraState("retrying", "off")).toBe("retrying");
  });
});

describe("heartbeat sender", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  function sender(answer: () => Promise<Response>) {
    const logs: string[] = [];
    const fetch = vi.fn(async (_u: string, _i: RequestInit) => answer());
    const s = new HeartbeatSender("http://localhost:5180/kiosk/heartbeat", () => heartbeatBody(input), {
      fetch,
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (t) => clearTimeout(t),
      log: (m) => logs.push(m),
    });
    return { s, fetch, logs };
  }

  it("posts the JSON body every 5 s", async () => {
    const r = sender(async () => new Response(null, { status: 204 }));
    r.s.start();
    await vi.advanceTimersByTimeAsync(0);
    expect(r.fetch).toHaveBeenCalledTimes(1);
    const [url, init] = r.fetch.mock.calls[0]!;
    expect(url).toBe("http://localhost:5180/kiosk/heartbeat");
    expect(init.method).toBe("POST");
    expect((init.headers as Record<string, string>)["Content-Type"]).toBe("application/json");
    expect(JSON.parse(init.body as string)).toEqual(heartbeatBody(input));
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS * 3);
    expect(r.fetch).toHaveBeenCalledTimes(4);
    expect(r.s.sent).toBe(4);
    expect(r.logs).toEqual([]);
    r.s.stop();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("no endpoint (404, or the launcher down): backs off to once a minute and logs one line, not one per attempt", async () => {
    let up = false;
    const r = sender(async () => {
      if (up) return new Response(null, { status: 200 });
      return new Response("Not Found", { status: 404 });
    });
    r.s.start();
    await vi.advanceTimersByTimeAsync(0);
    const times: number[] = [];
    let last = Date.now();
    for (let i = 0; i < 6; i++) {
      const before = r.fetch.mock.calls.length;
      while (r.fetch.mock.calls.length === before) await vi.advanceTimersByTimeAsync(1000);
      times.push(Date.now() - last);
      last = Date.now();
    }
    expect(times).toEqual([10000, 20000, 40000, 60000, 60000, 60000]);
    expect(HeartbeatSender.delayAfter(50)).toBe(HEARTBEAT_MAX_MS);
    expect(r.logs).toHaveLength(1);
    expect(r.logs[0]).toMatch(/no heartbeat endpoint/);

    up = true;
    await vi.advanceTimersByTimeAsync(60000);
    expect(r.s.failures).toBe(0);
    expect(r.logs).toHaveLength(2);
    expect(r.logs[1]).toMatch(/again/);
    const n = r.fetch.mock.calls.length;
    await vi.advanceTimersByTimeAsync(HEARTBEAT_MS);
    expect(r.fetch.mock.calls.length).toBe(n + 1);
    r.s.stop();
  });

  it("a network error counts as missing too, quietly", async () => {
    const r = sender(async () => {
      throw new TypeError("Failed to fetch");
    });
    r.s.start();
    await vi.advanceTimersByTimeAsync(0);
    await vi.advanceTimersByTimeAsync(10000);
    expect(r.s.failures).toBe(2);
    expect(r.logs).toHaveLength(1);
    r.s.stop();
  });
});
