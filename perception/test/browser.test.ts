/**
 * The browser layer (scheduling, model loading and failure handling, stats, watchdog timer)
 * tested in Node with MediaPipe mocked out, a fake <video>, and fake timers.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PerceptionEvent } from "../src/protocol";
import type { ArmEpisode } from "../src/index";
import { CAM, makePose, type PersonSpec } from "./synth";

// ------------------------------------------------------------------------------------------
// Fakes
// ------------------------------------------------------------------------------------------

interface FakeWorld {
  people: PersonSpec[];
  /** When false, the camera delivers no new frames (frozen). */
  frames: boolean;
  poseThrows: boolean;
  failLoad: Set<string>;
  runs: Array<{ task: string; t: number }>;
}

const world: FakeWorld = { people: [], frames: true, poseThrows: false, failLoad: new Set(), runs: [] };

vi.mock("../src/browser/tasks", () => {
  const make = (task: string, result: () => unknown, delegate: "GPU" | "CPU") => ({
    delegate,
    run: (_video: unknown, _ts: number, cb: (r: unknown) => void) => {
      world.runs.push({ task, t: performance.now() });
      if (task === "pose" && world.poseThrows) throw new Error("GPU context lost");
      cb(result());
    },
    close: () => undefined,
  });
  const load = (task: string, result: () => unknown) => async (..._args: unknown[]) => {
    await Promise.resolve();
    if (world.failLoad.has(task)) throw new Error(`404 for ${task} model`);
    return make(task, result, "GPU");
  };
  return {
    resolveFileset: async () => ({ wasmLoaderPath: "x", wasmBinaryPath: "y" }),
    loadPose: load("pose", () => ({ landmarks: world.people.map((p) => makePose(p)), worldLandmarks: [] })),
    loadGestures: load("gestures", () => ({ landmarks: [], worldLandmarks: [], handedness: [], handednesses: [], gestures: [] })),
    loadFaces: load("faces", () => ({ faceLandmarks: [], faceBlendshapes: [], facialTransformationMatrixes: [] })),
    poseConnections: () => [],
    handConnections: () => [],
  };
});

class FakeVideo {
  videoWidth = CAM.W;
  videoHeight = CAM.H;
  readyState = 4;
  paused = false;
  currentTime = 0;
  private decoded = 0;
  private lastT = 0;
  play = async () => undefined;
  addEventListener() {}
  removeEventListener() {}
  /** 30 fps while frames are flowing. */
  getVideoPlaybackQuality() {
    const now = performance.now();
    if (world.frames) this.decoded += Math.floor(now / 33.3) - Math.floor(this.lastT / 33.3);
    this.lastT = now;
    return { totalVideoFrames: this.decoded, droppedVideoFrames: 0 };
  }
}

let createPerception: typeof import("../src/index").createPerception;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"] });
  // A 60 Hz animation-frame shim on top of the fake timers.
  const g = globalThis as Record<string, unknown>;
  g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), 1000 / 60) as unknown as number;
  g.cancelAnimationFrame = (h: number) => clearTimeout(h);
  g.HTMLVideoElement = FakeVideo;
  world.people = [];
  world.frames = true;
  world.poseThrows = false;
  world.failLoad = new Set();
  world.runs = [];
  ({ createPerception } = await import("../src/index"));
});

afterEach(() => {
  vi.useRealTimers();
});

async function startWith(opts: Partial<Parameters<typeof createPerception>[0]> = {}) {
  const events: PerceptionEvent[] = [];
  const p = createPerception({ source: new FakeVideo() as unknown as HTMLVideoElement, cameraHorizontalFovDeg: CAM.hfovDeg, ...opts });
  p.onEvent((e) => events.push(e));
  await p.start();
  return { p, events };
}

/** Advance fake time in small steps so promises and timers interleave. */
async function advance(ms: number) {
  await vi.advanceTimersByTimeAsync(ms);
}

// ------------------------------------------------------------------------------------------

describe("createPerception (MediaPipe mocked)", () => {
  it("runs pose at the target rate, never two models in one animation frame", async () => {
    world.people = [{ angleDeg: 10, distanceM: 1.5 }];
    const { p, events } = await startWith();
    await advance(5000);
    const pose = world.runs.filter((r) => r.task === "pose");
    expect(pose.length).toBeGreaterThan(5 * 12 * 0.85);
    expect(pose.length).toBeLessThan(5 * 12 * 1.1);
    expect(p.stats.tasks.pose.rateHz).toBeGreaterThan(10);
    expect(p.stats.tasks.pose.rateHz).toBeLessThan(13.5);
    expect(p.stats.tasks.pose.status).toBe("ready");
    expect(p.stats.sourceFps).toBeGreaterThan(25);
    // One run per frame: consecutive runs are at least ~one frame apart.
    const times = world.runs.map((r) => r.t).sort((a, b) => a - b);
    for (let i = 1; i < times.length; i++) expect(times[i]! - times[i - 1]!).toBeGreaterThan(10);
    // Someone near: gestures and faces run too.
    expect(world.runs.some((r) => r.task === "gestures")).toBe(true);
    expect(world.runs.some((r) => r.task === "faces")).toBe(true);
    expect(events.map((e) => e.type)).toContain("person_entered");
    expect(p.viewerState.people).toHaveLength(1);
    p.dispose();
  });

  it("keeps gesture and face models idle while nobody is there", async () => {
    const { p } = await startWith();
    await advance(3000);
    expect(world.runs.every((r) => r.task === "pose")).toBe(true);
    expect(p.stats.tasks.gestures.status).toBe("idle");
    expect(p.stats.tasks.faces.status).toBe("idle");
    p.dispose();
  });

  it("keeps faces idle when people are far away", async () => {
    world.people = [{ angleDeg: 0, distanceM: 4 }];
    const { p } = await startWith();
    await advance(3000);
    expect(world.runs.some((r) => r.task === "gestures")).toBe(true);
    expect(world.runs.some((r) => r.task === "faces")).toBe(false);
    p.dispose();
  });

  it("carries on when a model fails to load, and reports it", async () => {
    world.failLoad.add("gestures");
    world.people = [{ angleDeg: 0, distanceM: 1.5 }];
    const { p, events } = await startWith();
    await advance(3000);
    expect(p.stats.tasks.gestures.status).toBe("failed");
    expect(p.stats.tasks.gestures.error).toMatch(/404/);
    expect(p.stats.tasks.pose.status).toBe("ready");
    expect(events.map((e) => e.type)).toContain("person_entered");
    p.dispose();
  });

  it("reports a failed pose model without throwing from start()", async () => {
    world.failLoad.add("pose");
    const { p, events } = await startWith();
    await advance(2000);
    expect(p.stats.tasks.pose.status).toBe("failed");
    expect(events).toHaveLength(0);
    p.dispose();
  });

  it("switches a model off after repeated run errors", async () => {
    world.people = [{ angleDeg: 0, distanceM: 2 }];
    const { p } = await startWith();
    await advance(1000);
    world.poseThrows = true;
    await advance(2000);
    expect(p.stats.tasks.pose.status).toBe("failed");
    expect(p.stats.tasks.pose.errors).toBe(5);
    p.dispose();
  });

  it("empties the scene when the camera freezes, and recovers when it resumes", async () => {
    world.people = [{ angleDeg: 0, distanceM: 2 }];
    const { p, events } = await startWith();
    await advance(2000);
    expect(p.viewerState.people).toHaveLength(1);
    world.frames = false; // camera frozen: no new frames, so no new results
    await advance(3000);
    expect(events.map((e) => e.type)).toContain("person_left");
    expect(p.viewerState.people).toHaveLength(0);
    expect(p.stats.stalled).toBe(true);
    expect(p.stats.stalls).toBe(1);
    world.frames = true;
    await advance(2000);
    expect(p.viewerState.people).toHaveLength(1);
    expect(events.filter((e) => e.type === "person_entered")).toHaveLength(2);
    p.dispose();
  });

  it("stop() declares everyone gone and stops running models", async () => {
    world.people = [{ angleDeg: 0, distanceM: 2 }];
    const { p, events } = await startWith();
    await advance(2000);
    p.stop();
    const runsAtStop = world.runs.length;
    expect(events.at(-1)!.type).toBe("person_left");
    expect(p.viewerState.people).toHaveLength(0);
    await advance(2000);
    expect(world.runs.length).toBe(runsAtStop);
    p.dispose();
  });

  it("passes each raised-arm episode to onArmEpisode when the arm comes down", async () => {
    world.people = [{ angleDeg: 0, distanceM: 1.5 }];
    const { p } = await startWith();
    const episodes: ArmEpisode[] = [];
    p.onArmEpisode((e) => episodes.push(e));
    await advance(1500);
    world.people = [{ angleDeg: 0, distanceM: 1.5, right: { kind: "raised", swingM: 0 } }];
    await advance(2000);
    expect(episodes).toHaveLength(0);
    world.people = [{ angleDeg: 0, distanceM: 1.5 }];
    await advance(1000);
    expect(episodes).toHaveLength(1);
    expect(episodes[0]!.counted).toBe(false);
    expect(episodes[0]!.why).toBe("swing 0.00 of 0.28");
    expect(episodes[0]!.endTs - episodes[0]!.startTs).toBeGreaterThan(1500);
    p.dispose();
  });

  it("honours run-time switches and rates", async () => {
    world.people = [{ angleDeg: 0, distanceM: 1.5 }];
    const { p } = await startWith({ faces: { enabled: false } });
    await advance(2000);
    expect(world.runs.some((r) => r.task === "faces")).toBe(false);
    expect(p.stats.tasks.faces.status).toBe("off");
    p.setTaskEnabled("faces", true);
    p.setTaskRate("pose", 5);
    world.runs = [];
    await advance(4000);
    expect(world.runs.some((r) => r.task === "faces")).toBe(true);
    const pose = world.runs.filter((r) => r.task === "pose").length;
    expect(pose).toBeGreaterThan(4 * 5 * 0.8);
    expect(pose).toBeLessThan(4 * 5 * 1.2);
    p.dispose();
  });
});

describe("pipeline status: camera side", () => {
  /** Start, recording statuses and events into one ordered log. */
  async function startLogged(opts: Partial<Parameters<typeof createPerception>[0]> = {}) {
    const log: string[] = [];
    const statuses: Array<{ state: string; note?: string }> = [];
    const p = createPerception({ source: new FakeVideo() as unknown as HTMLVideoElement, cameraHorizontalFovDeg: CAM.hfovDeg, ...opts });
    p.onStatus((s) => {
      statuses.push(s);
      log.push(`status:${s.state}`);
    });
    p.onEvent((e) => log.push(e.type));
    expect(p.status).toEqual({ state: "off", note: "camera off (not started); microphone off (not enabled)" });
    await p.start();
    return { p, log, statuses };
  }

  it("goes starting -> ok once pose results flow, and reports only changes", async () => {
    world.people = [{ angleDeg: 0, distanceM: 2 }];
    const { p, statuses } = await startLogged();
    await advance(3000);
    expect(statuses.map((s) => s.state)).toEqual(["starting", "ok"]);
    expect(p.status.state).toBe("ok");
    p.dispose();
  });

  it("reports stalled before the person_left events when the camera freezes, then ok again", async () => {
    world.people = [{ angleDeg: 0, distanceM: 2 }];
    const { p, log, statuses } = await startLogged();
    await advance(2000);
    world.frames = false;
    await advance(3000);
    const stalledAt = log.indexOf("status:stalled");
    const leftAt = log.indexOf("person_left");
    expect(stalledAt).toBeGreaterThan(-1);
    expect(stalledAt).toBeLessThan(leftAt);
    expect(statuses.find((s) => s.state === "stalled")!.note).toMatch(/no camera frames/);
    world.frames = true;
    await advance(1000);
    expect(p.status.state).toBe("ok");
    expect(statuses.map((s) => s.state)).toEqual(["starting", "ok", "stalled", "ok"]);
    p.dispose();
  });

  it("keeps ok when people simply leave (the camera still works)", async () => {
    world.people = [{ angleDeg: 0, distanceM: 2 }];
    const { p, log } = await startLogged();
    await advance(2000);
    world.people = [];
    await advance(4000);
    expect(log).toContain("person_left");
    expect(log).not.toContain("status:stalled");
    expect(p.status.state).toBe("ok");
    p.dispose();
  });

  it("reports off before person_left on stop()", async () => {
    world.people = [{ angleDeg: 0, distanceM: 2 }];
    const { p, log } = await startLogged();
    await advance(2000);
    p.stop();
    expect(log.slice(-2)).toEqual(["status:off", "person_left"]);
    expect(p.status).toEqual({ state: "off", note: "camera off (stopped); microphone off (not enabled)" });
    p.dispose();
  });

  it("reports off when the pose model fails to load", async () => {
    world.failLoad.add("pose");
    const { p } = await startLogged();
    await advance(1000);
    expect(p.status.state).toBe("off");
    expect(p.status.note).toMatch(/pose model failed to load: 404/);
    p.dispose();
  });

  it("reports stalled (with the reason) before emptying the scene when pose keeps failing", async () => {
    world.people = [{ angleDeg: 0, distanceM: 2 }];
    const { p, log } = await startLogged();
    await advance(1500);
    world.poseThrows = true;
    await advance(1500);
    expect(p.status.state).toBe("stalled");
    expect(p.status.note).toMatch(/repeated errors/);
    expect(log.indexOf("status:stalled")).toBeLessThan(log.indexOf("person_left"));
    p.dispose();
  });

  it("reports stalled when the camera freezes right after starting", async () => {
    world.frames = false; // only the first decoded frame ever exists
    const { p, statuses } = await startLogged();
    await advance(3000);
    expect(statuses.map((s) => s.state)).toEqual(["starting", "ok", "stalled"]);
    expect(p.status.note).toMatch(/no camera frames/);
    p.dispose();
  });

  it("reports stalled when pose is loaded but no result ever arrives", async () => {
    const video = new FakeVideo();
    const { p, statuses } = await startLogged({ source: video as unknown as HTMLVideoElement });
    video.videoWidth = 0; // the track ended before the first run: nothing can be analysed
    video.videoHeight = 0;
    await advance(1000);
    expect(p.status.state).toBe("starting");
    await advance(2000);
    expect(statuses.map((s) => s.state)).toEqual(["starting", "stalled"]);
    p.dispose();
  });

  it("goes off when pose is switched off (scene emptied), and back via starting", async () => {
    world.people = [{ angleDeg: 0, distanceM: 2 }];
    const { p, log, statuses } = await startLogged();
    await advance(2000);
    p.setTaskEnabled("pose", false);
    expect(log.slice(-2)).toEqual(["status:off", "person_left"]);
    expect(p.status.note).toMatch(/switched off/);
    await advance(3000); // no watchdog "stalled" while deliberately off
    expect(p.status.state).toBe("off");
    p.setTaskEnabled("pose", true);
    await advance(1000);
    expect(statuses.map((s) => s.state)).toEqual(["starting", "ok", "off", "starting", "ok"]);
    p.dispose();
  });
});
