/**
 * The microphone side of createPerception in Node: AudioContext/worklet input, classifier and
 * Web Speech are mocked; fake timers drive ~21 ms level hops.
 */

import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PerceptionEvent, PerceptionStatus, ViewerState } from "../src/protocol";
import { CAM, makePose, type PersonSpec } from "./synth";

// ------------------------------------------------------------------------------------------
// Fakes
// ------------------------------------------------------------------------------------------

const audioWorld = {
  /** dBFS of the room at fake time t (ms). */
  level: (_t: number): number => -62,
  /** Whether the input delivers hops (false = audio stalled). */
  flowing: true,
  inputStarts: 0,
  capture: false,
  classifyCalls: [] as number[],
  classes: (_t: number) => [{ categoryName: "Speech", score: 0.9 }],
  speech: "unsupported" as string,
  recognizerStarts: 0,
};
const videoWorld = { people: [] as PersonSpec[] };

vi.mock("../src/browser/audio-input", () => ({
  AudioInput: class {
    private timer: ReturnType<typeof setInterval> | undefined;
    sampleRate = 48000;
    contextState = "running";
    async start(_track: unknown, opts: { capture: boolean }, onHop: (m: unknown) => void) {
      audioWorld.inputStarts++;
      audioWorld.capture = opts.capture;
      this.timer = setInterval(() => {
        if (!audioWorld.flowing) return;
        const rms = 10 ** (audioWorld.level(performance.now()) / 20);
        onHop({
          type: "hop",
          rms,
          peak: rms * 1.4,
          rmsVoice: rms * 0.7,
          sampleRate: 48000,
          samples: audioWorld.capture ? new Float32Array(1024).fill(rms) : undefined,
        });
      }, 21);
    }
    setCapture(on: boolean) {
      audioWorld.capture = on;
    }
    resume() {}
    stop() {
      if (this.timer) clearInterval(this.timer);
    }
  },
}));

vi.mock("../src/browser/classifier", () => ({
  createClassifierHost: async () => ({
    where: "worker",
    modelBytes: 4126810,
    classify: async (samples: Float32Array) => {
      audioWorld.classifyCalls.push(performance.now());
      expect(samples.length).toBeGreaterThan(0);
      return { categories: audioWorld.classes(performance.now()), ms: 6 };
    },
    close: () => undefined,
  }),
}));

vi.mock("../src/browser/speech", () => ({
  onDeviceSpeechAvailability: async () => audioWorld.speech,
  installOnDeviceSpeech: async () => true,
  OnDeviceRecognizer: class {
    running = false;
    constructor(
      _lang: string,
      private cb: { onFinal(t: string, c: number): void; onState(s: string, n: string): void },
    ) {}
    async start() {
      audioWorld.recognizerStarts++;
      this.running = true;
      this.cb.onState("listening", "");
      // Pretend the local engine recognised the phrase 300 ms after the speech ended.
      setTimeout(() => this.cb.onFinal("hello kitty", 1), 2300);
    }
    stop() {
      this.running = false;
    }
  },
}));

vi.mock("../src/browser/tasks", () => ({
  resolveFileset: async () => ({}),
  loadPose: async () => ({
    delegate: "GPU",
    run: (_v: unknown, _ts: number, cb: (r: unknown) => void) => cb({ landmarks: videoWorld.people.map((p) => makePose(p)), worldLandmarks: [] }),
    close: () => undefined,
  }),
  loadGestures: async () => ({ delegate: "GPU", run: (_v: unknown, _t: number, cb: (r: unknown) => void) => cb({ landmarks: [], gestures: [] }), close: () => undefined }),
  loadFaces: async () => ({ delegate: "GPU", run: (_v: unknown, _t: number, cb: (r: unknown) => void) => cb({ faceLandmarks: [] }), close: () => undefined }),
  poseConnections: () => [],
  handConnections: () => [],
}));

class FakeTrack {
  readyState = "live";
  muted = false;
  stopped = false;
  constructor(readonly kind: "audio" | "video") {}
  stop() {
    this.readyState = "ended";
    this.stopped = true;
  }
}

class FakeStream {
  constructor(private readonly tracks: FakeTrack[]) {}
  getAudioTracks() {
    return this.tracks.filter((t) => t.kind === "audio");
  }
  getVideoTracks() {
    return this.tracks.filter((t) => t.kind === "video");
  }
}

class FakeVideo {
  videoWidth = CAM.W;
  videoHeight = CAM.H;
  readyState = 4;
  paused = false;
  currentTime = 0;
  srcObject: unknown = null;
  private decoded = 0;
  private lastT = 0;
  play = async () => undefined;
  addEventListener() {}
  removeEventListener() {}
  getVideoPlaybackQuality() {
    const now = performance.now();
    this.decoded += Math.floor(now / 33.3) - Math.floor(this.lastT / 33.3);
    this.lastT = now;
    return { totalVideoFrames: this.decoded, droppedVideoFrames: 0 };
  }
}

let createPerception: typeof import("../src/index").createPerception;

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout", "setInterval", "clearInterval", "performance", "Date"] });
  const g = globalThis as Record<string, unknown>;
  g.requestAnimationFrame = (cb: (t: number) => void) => setTimeout(() => cb(performance.now()), 1000 / 60) as unknown as number;
  g.cancelAnimationFrame = (h: number) => clearTimeout(h);
  g.HTMLVideoElement = FakeVideo;
  Object.assign(audioWorld, {
    level: () => -62,
    flowing: true,
    inputStarts: 0,
    capture: false,
    classifyCalls: [],
    classes: () => [{ categoryName: "Speech", score: 0.9 }],
    speech: "unsupported",
    recognizerStarts: 0,
  });
  videoWorld.people = [];
  ({ createPerception } = await import("../src/index"));
});

afterEach(() => vi.useRealTimers());

const advance = (ms: number) => vi.advanceTimersByTimeAsync(ms);

function watch(p: ReturnType<typeof createPerception>) {
  const log: string[] = [];
  const statuses: PerceptionStatus[] = [];
  const events: PerceptionEvent[] = [];
  const states: ViewerState[] = [];
  p.onStatus((s) => {
    statuses.push(s);
    log.push(`status:${s.state}`);
  });
  p.onEvent((e) => {
    events.push(e);
    log.push(e.type === "sound" ? `sound:${e.label}` : e.type);
  });
  p.onViewerState((s) => states.push({ ...s, sound: s.sound ? { ...s.sound } : undefined }));
  return { log, statuses, events, states };
}

// ------------------------------------------------------------------------------------------

describe("microphone side", () => {
  it("never opens the microphone unless audio is enabled", async () => {
    const stream = new FakeStream([new FakeTrack("audio"), new FakeTrack("video")]);
    const video = new FakeVideo();
    video.srcObject = stream;
    const p = createPerception({ source: video as unknown as HTMLVideoElement });
    await p.start();
    await advance(2000);
    expect(audioWorld.inputStarts).toBe(0);
    expect(p.status.note).toMatch(/microphone off \(not enabled\)/);
    expect(p.viewerState.sound).toBeUndefined();
    p.dispose();
  });

  it("runs microphone-only: status, level in ViewerState at the people cadence", async () => {
    const mic = new FakeTrack("audio");
    const p = createPerception({ source: new FakeStream([mic]) as unknown as MediaStream, audio: { enabled: true } });
    const w = watch(p);
    expect(p.video).toBeUndefined();
    await p.start();
    await advance(3000);
    expect(p.status).toEqual({ state: "ok", note: "camera off (no camera); microphone running" });
    expect(w.statuses.map((s) => s.state)).toEqual(["starting", "ok"]);
    // About 12 publications per second, each with a sound state.
    const recent = w.states.filter((s) => s.ts > performance.timeOrigin + 2000);
    expect(recent.length).toBeGreaterThan(9);
    expect(recent.length).toBeLessThan(14);
    expect(recent.every((s) => s.sound && s.sound.level >= 0 && s.sound.level <= 1)).toBe(true);
    expect(p.stats.audio!.classifier.where).toBe("worker");
    expect(p.stats.audio!.classifier.modelBytes).toBe(4126810);
    p.dispose();
  });

  it("does not run the classifier in a silent room, and does when there is sound", async () => {
    const p = createPerception({ source: new FakeStream([new FakeTrack("audio")]) as unknown as MediaStream, audio: { enabled: true } });
    const w = watch(p);
    await p.start();
    await advance(10000);
    expect(audioWorld.classifyCalls).toHaveLength(0);
    expect(p.stats.audio!.classifier.skippedSilent).toBeGreaterThan(0);
    // Someone starts talking (syllables 25 dB above the room).
    audioWorld.level = (t) => (t % 250 < 175 ? -37 : -59);
    await advance(3000);
    expect(audioWorld.classifyCalls.length).toBeGreaterThan(3);
    expect(audioWorld.classifyCalls.length).toBeLessThanOrEqual(7); // at most every 500 ms
    expect(w.log.filter((l) => l === "sound:speech")).toHaveLength(1);
    expect(p.viewerState.sound!.speaking).toBe(true);
    p.dispose();
  });

  it("combines with the camera, reports a microphone stall, and recovers", async () => {
    videoWorld.people = [{ angleDeg: 0, distanceM: 2 }];
    const mic = new FakeTrack("audio");
    const video = new FakeVideo();
    const p = createPerception({
      source: video as unknown as HTMLVideoElement,
      audio: { enabled: true, source: new FakeStream([mic]) as unknown as MediaStream },
    });
    const w = watch(p);
    await p.start();
    await advance(2000);
    expect(p.status).toEqual({ state: "ok", note: "camera running; microphone running" });
    expect(p.viewerState.people).toHaveLength(1);
    expect(p.viewerState.sound).toBeDefined();
    audioWorld.flowing = false;
    await advance(2500);
    expect(p.status.state).toBe("stalled");
    expect(p.status.note).toBe("camera running; microphone stalled (no microphone audio for 1.5 s)");
    expect(p.viewerState.sound).toBeUndefined(); // not latched
    expect(w.log).not.toContain("person_left"); // the camera still sees the person
    audioWorld.flowing = true;
    await advance(500);
    expect(p.status.state).toBe("ok");
    p.dispose();
  });

  it("stop() reports off first, then person_left, and releases the microphone", async () => {
    videoWorld.people = [{ angleDeg: 0, distanceM: 2 }];
    const mic = new FakeTrack("audio");
    const p = createPerception({
      source: new FakeVideo() as unknown as HTMLVideoElement,
      audio: { enabled: true, source: new FakeStream([mic]) as unknown as MediaStream },
    });
    const w = watch(p);
    await p.start();
    await advance(2000);
    p.stop();
    expect(w.log.slice(-2)).toEqual(["status:off", "person_left"]);
    expect(p.status).toEqual({ state: "off", note: "camera off (stopped); microphone off (stopped)" });
    expect(mic.stopped).toBe(true);
    expect(p.viewerState.sound).toBeUndefined();
    p.dispose();
  });

  it("switches the microphone off and on at run time", async () => {
    const mic1 = new FakeTrack("audio");
    const p = createPerception({ source: new FakeVideo() as unknown as HTMLVideoElement });
    await p.start();
    await p.setAudioEnabled(true, new FakeStream([mic1]) as unknown as MediaStream);
    await advance(500);
    expect(p.sensorStatus.microphone.state).toBe("ok");
    await p.setAudioEnabled(false);
    expect(mic1.stopped).toBe(true);
    expect(p.sensorStatus.microphone).toEqual({ state: "off", note: "switched off" });
    // The released track cannot be reused; a new stream starts it again.
    const mic2 = new FakeTrack("audio");
    await p.setAudioEnabled(true, new FakeStream([mic2]) as unknown as MediaStream);
    await advance(500);
    expect(p.sensorStatus.microphone.state).toBe("ok");
    p.dispose();
  });

  it("waits for a slow audio start-up before calling it stalled", async () => {
    audioWorld.flowing = false; // the AudioContext has not produced a hop yet
    const p = createPerception({ source: new FakeStream([new FakeTrack("audio")]) as unknown as MediaStream, audio: { enabled: true } });
    const w = watch(p);
    await p.start();
    await advance(1500);
    expect(p.sensorStatus.microphone.state).toBe("starting");
    audioWorld.flowing = true;
    await advance(500);
    expect(w.statuses.map((s) => s.state)).toEqual(["starting", "ok"]);
    audioWorld.flowing = false;
    await advance(2500);
    expect(p.sensorStatus.microphone).toEqual({ state: "stalled", note: "no microphone audio for 1.5 s" });
    p.dispose();
  });

  it("reports a stall if the microphone never delivers audio", async () => {
    audioWorld.flowing = false;
    const p = createPerception({ source: new FakeStream([new FakeTrack("audio")]) as unknown as MediaStream, audio: { enabled: true } });
    await p.start();
    await advance(4000);
    expect(p.sensorStatus.microphone).toEqual({ state: "stalled", note: "no microphone audio since start" });
    p.dispose();
  });

  it("reports a missing microphone track instead of failing", async () => {
    const video = new FakeVideo();
    video.srcObject = new FakeStream([new FakeTrack("video")]); // camera only, no microphone
    const p = createPerception({ source: video as unknown as HTMLVideoElement, audio: { enabled: true } });
    await p.start();
    expect(p.sensorStatus.microphone.note).toMatch(/no microphone track/);
    p.dispose();
  });
});

describe("heard (optional on-device transcript)", () => {
  const talkThenQuiet = (t: number) => (t > 3000 && t < 4500 ? (t % 250 < 175 ? -37 : -59) : -62);

  it("stays off when the browser cannot guarantee local recognition, even if enabled", async () => {
    audioWorld.speech = "unsupported";
    audioWorld.level = talkThenQuiet;
    const p = createPerception({
      source: new FakeStream([new FakeTrack("audio")]) as unknown as MediaStream,
      audio: { enabled: true, heard: { enabled: true } },
    });
    const w = watch(p);
    await p.start();
    await advance(10000);
    expect(audioWorld.recognizerStarts).toBe(0);
    expect(p.stats.audio!.heard.status).toBe("unsupported");
    expect(w.events.filter((e) => e.type === "heard")).toHaveLength(0);
    p.dispose();
  });

  it("asks for the language pack when it is not installed", async () => {
    audioWorld.speech = "downloadable";
    const p = createPerception({
      source: new FakeStream([new FakeTrack("audio")]) as unknown as MediaStream,
      audio: { enabled: true, heard: { enabled: true } },
    });
    await p.start();
    await advance(500);
    expect(p.stats.audio!.heard.status).toBe("needs-install");
    p.dispose();
  });

  it("emits one short heard event when local recognition is available and enabled", async () => {
    audioWorld.speech = "available";
    audioWorld.level = talkThenQuiet;
    const p = createPerception({
      source: new FakeStream([new FakeTrack("audio")]) as unknown as MediaStream,
      audio: { enabled: true, heard: { enabled: true } },
    });
    const w = watch(p);
    await p.start();
    await advance(10000);
    expect(audioWorld.recognizerStarts).toBeGreaterThan(0);
    const heard = w.events.filter((e) => e.type === "heard");
    expect(heard.map((e) => (e.type === "heard" ? e.text : ""))).toEqual(["hello kitty"]);
    p.dispose();
  });
});
