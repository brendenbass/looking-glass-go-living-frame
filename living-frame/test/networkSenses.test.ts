import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { PerceptionEvent, PerceptionStatus } from "../src/contract";
import { NETWORK_CAMERA_FOV_DEG, applyUrlOverrides, defaultConfig } from "../src/config";
import { NETWORK_STALL_RECONNECT_MS, Senses, perceptionTaskOptions, type SensesDeps } from "../src/viewer/senses";
import type { FeedLike, FeedState, FeedUser } from "../src/viewer/whep";
import type { ArmEpisode, SubStatus } from "../../perception/src/index";

// ---- fakes ----

class FakeTrack {
  stopped = false;
  constructor(readonly kind: "audio" | "video") {}
  stop(): void {
    this.stopped = true;
  }
  addEventListener(): void {}
}

function stream(...tracks: FakeTrack[]): MediaStream {
  return {
    getTracks: () => tracks,
    getVideoTracks: () => tracks.filter((t) => t.kind === "video"),
    getAudioTracks: () => tracks.filter((t) => t.kind === "audio"),
  } as unknown as MediaStream;
}

class FakeFeed implements FeedLike {
  state: FeedState = "idle";
  error = "";
  video: MediaStream | null = null;
  audio: MediaStream | null = null;
  retryAt = 0;
  connectedAt = 0;
  connections = 0;
  readonly users = new Set<FeedUser>();
  readonly reconnects: string[] = [];
  readonly tracks: FakeTrack[] = [];
  private readonly listeners = new Set<() => void>();
  constructor(readonly url: string) {}
  acquire(user: FeedUser): void {
    this.users.add(user);
    if (this.state === "idle") this.set("connecting");
  }
  release(user: FeedUser): void {
    this.users.delete(user);
    if (this.users.size === 0) {
      this.video = this.audio = null;
      this.set("idle");
    }
  }
  reconnect(reason: string): void {
    this.reconnects.push(reason);
    this.drop(reason);
  }
  onChange(cb: () => void): () => void {
    this.listeners.add(cb);
    return () => this.listeners.delete(cb);
  }
  /** A new connection with fresh tracks (picture and/or sound). */
  connect(picture = true, sound = true): void {
    const v = new FakeTrack("video");
    const a = new FakeTrack("audio");
    this.tracks.push(v, a);
    this.video = picture ? stream(v) : null;
    this.audio = sound ? stream(a) : null;
    this.connections++;
    this.error = "";
    this.set("connected");
  }
  drop(reason: string): void {
    this.video = this.audio = null;
    this.error = reason;
    this.set("retrying");
  }
  private set(s: FeedState): void {
    this.state = s;
    for (const cb of this.listeners) cb();
  }
}

interface FakePerceptionOptions {
  source?: MediaStream;
  cameraHorizontalFovDeg?: number;
  pose?: { hz?: number; enabled?: boolean };
  gestures?: { hz?: number; enabled?: boolean };
  faces?: { hz?: number; enabled?: boolean };
  delegate?: "GPU" | "CPU";
  core?: { wave?: { minSwingPx?: number; minSwingSW?: number } };
  audio?: { enabled?: boolean; source?: MediaStream; releaseMicrophoneOnStop?: boolean; heard?: { enabled?: boolean } };
}

class FakePerception {
  disposed = false;
  started = false;
  readonly audioCalls: { enabled: boolean; stream?: MediaStream }[] = [];
  sensorStatus: { camera: SubStatus; microphone: SubStatus } = { camera: { state: "off" }, microphone: { state: "off" } };
  status: PerceptionStatus = { state: "off" };
  readonly stats = {};
  private readonly statusCbs: ((s: PerceptionStatus) => void)[] = [];
  private readonly eventCbs: ((e: PerceptionEvent) => void)[] = [];
  constructor(readonly options: FakePerceptionOptions) {
    if (options.source) this.sensorStatus.camera = { state: "starting" };
    if (options.audio?.enabled) this.sensorStatus.microphone = { state: "starting" };
  }
  onStatus(cb: (s: PerceptionStatus) => void): () => void {
    this.statusCbs.push(cb);
    return () => {};
  }
  onViewerState(): () => void {
    return () => {};
  }
  onEvent(cb: (e: PerceptionEvent) => void): () => void {
    this.eventCbs.push(cb);
    return () => {};
  }
  readonly episodeCbs: ((e: ArmEpisode) => void)[] = [];
  onArmEpisode(cb: (e: ArmEpisode) => void): () => void {
    this.episodeCbs.push(cb);
    return () => {};
  }
  async start(): Promise<void> {
    this.started = true;
  }
  dispose(): void {
    // The real library reports "off" and person_left here; Senses must not pass them on.
    this.emit("off", "off");
    for (const cb of this.eventCbs) cb({ type: "person_left", ts: 1, count: 0, personId: 1 } as PerceptionEvent);
    this.disposed = true;
  }
  async setAudioEnabled(enabled: boolean, s?: MediaStream): Promise<void> {
    this.audioCalls.push({ enabled, ...(s ? { stream: s } : {}) });
    this.sensorStatus.microphone = { state: enabled ? "starting" : "off" };
  }
  emit(camera: SubStatus["state"], microphone: SubStatus["state"], micNote?: string): void {
    this.sensorStatus = { camera: { state: camera }, microphone: micNote ? { state: microphone, note: micNote } : { state: microphone } };
    this.status = { state: camera === "stalled" || microphone === "stalled" ? "stalled" : camera === "ok" || microphone === "ok" ? "ok" : "off" };
    for (const cb of this.statusCbs) cb(this.status);
  }
}

function rig() {
  const cfg = defaultConfig();
  cfg.camera.source = "network";
  cfg.microphone.source = "network";
  const feeds: FakeFeed[] = [];
  const made: FakePerception[] = [];
  const statuses: { status: PerceptionStatus; camera: SubStatus }[] = [];
  const events: PerceptionEvent[] = [];
  const episodes: ArmEpisode[] = [];
  let hidden = false;
  const deps: SensesDeps = {
    loadPerception: async () => ({
      createPerception: ((o: FakePerceptionOptions) => {
        const p = new FakePerception(o);
        made.push(p);
        return p;
      }) as unknown as typeof import("../../perception/src/index").createPerception,
    }),
    makeFeed: (url) => {
      const f = new FakeFeed(url);
      feeds.push(f);
      return f;
    },
    setTimeout: (fn, ms) => setTimeout(fn, ms),
    clearTimeout: (t) => clearTimeout(t),
    isHidden: () => hidden,
  };
  const senses = new Senses(cfg.camera, {
    onViewerState: () => {},
    onEvent: (e) => events.push(e),
    onStatus: (status, camera) => statuses.push({ status, camera }),
    onArmEpisode: (e) => episodes.push(e),
  }, cfg.microphone, deps);
  return {
    cfg,
    senses,
    feeds,
    made,
    statuses,
    events,
    episodes,
    feed: () => feeds[0]!,
    live: () => made[made.length - 1]!,
    setHidden: (h: boolean) => {
      hidden = h;
    },
  };
}

const settle = async (): Promise<void> => {
  await vi.advanceTimersByTimeAsync(0);
};

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("MacBook input selection", () => {
  function laptop() {
    const r = rig();
    applyUrlOverrides(r.cfg, "?builtIn=1&cameraSource=device&micSource=device");
    return r;
  }

  it("opens the physical MacBook inputs even with outside devices and an external default", async () => {
    const r = laptop();
    const video = stream(new FakeTrack("video"));
    const audio = stream(new FakeTrack("audio"));
    const enumerateDevices = vi.fn().mockResolvedValue([
      { kind: "videoinput", deviceId: "external-video", label: "iPhone Camera" },
      { kind: "videoinput", deviceId: "internal-video", label: "FaceTime HD Camera (Built-in) (05ac:8514)" },
      { kind: "audioinput", deviceId: "default", label: "Default - AirPods" },
      { kind: "audioinput", deviceId: "external-audio", label: "AirPods" },
      { kind: "audioinput", deviceId: "internal-audio", label: "MacBook Air Microphone" },
    ]);
    const getUserMedia = vi.fn().mockResolvedValueOnce(video).mockResolvedValueOnce(audio);
    vi.stubGlobal("navigator", { mediaDevices: { enumerateDevices, getUserMedia } });

    await r.senses.startCamera();
    await r.senses.startMicrophone();

    expect(getUserMedia.mock.calls).toEqual([
      [{ audio: false, video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user", deviceId: { exact: "internal-video" } } }],
      [{ video: false, audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, deviceId: { exact: "internal-audio" } } }],
    ]);
    expect(r.senses.camera).toBe("running");
    expect(r.live().audioCalls.at(-1)?.stream).toBe(audio);
  });

  it("releases a permission stream before capturing the identified built-in input", async () => {
    const r = laptop();
    const provisional = new FakeTrack("video");
    const exact = stream(new FakeTrack("video"));
    const enumerateDevices = vi.fn()
      .mockResolvedValueOnce([{ kind: "videoinput", deviceId: "", label: "" }])
      .mockResolvedValueOnce([{ kind: "videoinput", deviceId: "internal", label: "MacBook Pro Camera" }]);
    const getUserMedia = vi.fn()
      .mockResolvedValueOnce(stream(provisional))
      .mockImplementationOnce(async () => {
        expect(provisional.stopped).toBe(true);
        return exact;
      });
    vi.stubGlobal("navigator", { mediaDevices: { enumerateDevices, getUserMedia } });

    await r.senses.startCamera();

    expect(getUserMedia).toHaveBeenNthCalledWith(1, { audio: false, video: true });
    expect(getUserMedia).toHaveBeenNthCalledWith(2, { audio: false, video: expect.objectContaining({ deviceId: { exact: "internal" } }) });
    expect(r.live().options.source).toBe(exact);
  });

  it("reports an unavailable built-in sensor and a denied permission without substituting inputs", async () => {
    const r = laptop();
    const enumerateDevices = vi.fn().mockResolvedValue([
      { kind: "videoinput", deviceId: "third-party", label: "USB Camera" },
      { kind: "audioinput", deviceId: "internal", label: "MacBook Microphone" },
    ]);
    const getUserMedia = vi.fn().mockRejectedValue(new DOMException("test", "NotAllowedError"));
    vi.stubGlobal("navigator", { mediaDevices: { enumerateDevices, getUserMedia } });

    await r.senses.startCamera();
    await r.senses.startMicrophone();

    expect(getUserMedia).toHaveBeenCalledTimes(1);
    expect(r.senses.camera).toBe("no camera");
    expect(r.senses.cameraError).toBe("built-in camera is unavailable");
    expect(r.senses.mic).toBe("denied");
    expect(r.senses.micError).toBe("microphone permission was refused");
  });
});

describe("Senses with the network camera as the source", () => {
  it("camera: connects through the feed, then runs perception on its picture with the network camera's field of view", async () => {
    const r = rig();
    await r.senses.startCamera();
    expect(r.feeds).toHaveLength(1);
    expect(r.feed().url).toBe("/camera/whep");
    expect([...r.feed().users]).toEqual(["camera"]);
    expect(r.senses.camera).toBe("connecting");
    expect(r.senses.cameraRunning).toBe(true);
    expect(r.made).toHaveLength(0);

    r.feed().connect();
    await settle();
    expect(r.made).toHaveLength(1);
    const p = r.live();
    expect(p.options.source).toBe(r.feed().video);
    expect(p.options.cameraHorizontalFovDeg).toBe(NETWORK_CAMERA_FOV_DEG);
    expect(p.options.audio?.enabled).toBe(false);
    expect(r.senses.camera).toBe("running");
    expect(r.senses.cameraSource).toBe("network");
  });

  it("a lost connection: perception dropped, camera 'retrying' with the feed's reason, presence unknown (never 'nobody')", async () => {
    const r = rig();
    await r.senses.startCamera();
    r.feed().connect();
    await settle();
    const p = r.live();
    p.emit("ok", "off");
    expect(r.statuses.at(-1)!.camera.state).toBe("ok");

    r.feed().drop("could not reach the camera relay at /camera/whep (is the launcher running?)");
    await settle();
    expect(p.disposed).toBe(true);
    expect(r.senses.camera).toBe("retrying");
    expect(r.senses.cameraError).toBe("could not reach the camera relay at /camera/whep (is the launcher running?)");
    // The camera side is reported off (unknown), not left at "ok", and the disposal's person_left never got out.
    expect(r.statuses.at(-1)!.camera.state).toBe("off");
    expect(r.statuses.at(-1)!.status.state).toBe("off");
    expect(r.events.filter((e) => e.type === "person_left")).toHaveLength(0);

    r.feed().connect();
    await settle();
    expect(r.made).toHaveLength(2);
    expect(r.live().options.source).toBe(r.feed().video);
    expect(r.senses.camera).toBe("running");
    expect(r.senses.cameraError).toBe("");
  });

  it("raised-arm episodes are passed on from the live perception instance only", async () => {
    const r = rig();
    await r.senses.startCamera();
    r.feed().connect();
    await settle();
    const first = r.live();
    const ep: ArmEpisode = { startTs: 1, endTs: 2, swingSW: 0.2, swings: 1, shoulderPx: 70, neededSW: 0.57, counted: false, why: "swing 0.20 of 0.57", jitterPx: 1.2, swingsAtHalf: 3 };
    for (const cb of first.episodeCbs) cb(ep);
    expect(r.episodes).toEqual([ep]);
    r.feed().drop("gone");
    await settle();
    r.feed().connect();
    await settle();
    expect(r.live()).not.toBe(first);
    for (const cb of first.episodeCbs) cb(ep); // a disposed instance: not passed on
    expect(r.episodes).toHaveLength(1);
    for (const cb of r.live().episodeCbs) cb(ep);
    expect(r.episodes).toHaveLength(2);
  });

  it("a camera reported stalled for 5 s gets a fresh connection; one that recovers sooner does not", async () => {
    const r = rig();
    await r.senses.startCamera();
    r.feed().connect();
    await settle();
    const p = r.live();
    p.emit("stalled", "off");
    await vi.advanceTimersByTimeAsync(NETWORK_STALL_RECONNECT_MS - 1000);
    p.emit("ok", "off");
    await vi.advanceTimersByTimeAsync(5000);
    expect(r.feed().reconnects).toHaveLength(0);

    p.emit("stalled", "off");
    await vi.advanceTimersByTimeAsync(NETWORK_STALL_RECONNECT_MS);
    expect(r.feed().reconnects).toEqual(["the network camera stopped sending pictures for 5 s"]);
    expect(r.senses.stallReconnects).toBe(1);
    expect(r.senses.camera).toBe("retrying");
  });

  it("a stall while the page is hidden is not blamed on the camera", async () => {
    const r = rig();
    await r.senses.startCamera();
    r.feed().connect();
    await settle();
    r.setHidden(true);
    r.live().emit("stalled", "off");
    await vi.advanceTimersByTimeAsync(NETWORK_STALL_RECONNECT_MS * 3);
    expect(r.feed().reconnects).toHaveLength(0);
  });

  it("microphone: the feed's sound goes to the library, which never stops the tracks; the state follows the library", async () => {
    const r = rig();
    await r.senses.startMicrophone();
    expect([...r.feed().users]).toEqual(["microphone"]);
    expect(r.senses.mic).toBe("connecting");
    r.feed().connect();
    await settle();
    const p = r.live();
    expect(p.options.source).toBeUndefined();
    expect(p.options.audio?.enabled).toBe(true);
    expect(p.options.audio?.source).toBe(r.feed().audio);
    expect(p.options.audio?.releaseMicrophoneOnStop).toBe(false);
    expect(p.options.audio?.heard?.enabled).toBe(false);
    p.emit("off", "ok");
    expect(r.senses.mic).toBe("running");
    await r.senses.stopMicrophone();
    expect(r.senses.mic).toBe("off");
    expect(r.feed().users.size).toBe(0);
    expect(r.feed().tracks.some((t) => t.stopped)).toBe(false);
  });

  it("camera and microphone share one connection; switching one off keeps the other", async () => {
    const r = rig();
    await r.senses.startCamera();
    await r.senses.startMicrophone();
    expect(r.feeds).toHaveLength(1);
    expect([...r.feed().users].sort()).toEqual(["camera", "microphone"]);
    r.feed().connect();
    await settle();
    // One rebuild for the new connection, with both sides.
    const p = r.live();
    expect(p.options.source).toBe(r.feed().video);
    expect(p.options.audio?.source).toBe(r.feed().audio);
    expect(r.made).toHaveLength(1);

    await r.senses.stopCamera();
    expect([...r.feed().users]).toEqual(["microphone"]);
    expect(r.feed().state).toBe("connected");
    const micOnly = r.live();
    expect(micOnly).not.toBe(p);
    expect(micOnly.options.source).toBeUndefined();
    expect(micOnly.options.audio?.source).toBe(r.feed().audio);
  });

  it("a stalled microphone never drops a connection the camera uses with a picture; alone it reconnects after 5 s", async () => {
    const r = rig();
    await r.senses.startCamera();
    await r.senses.startMicrophone();
    r.feed().connect();
    await settle();
    r.live().emit("ok", "stalled", "no microphone audio for 1.5 s");
    await vi.advanceTimersByTimeAsync(NETWORK_STALL_RECONNECT_MS * 2);
    expect(r.feed().reconnects).toHaveLength(0);
    expect(r.senses.mic).toBe("stalled");

    await r.senses.stopCamera();
    r.live().emit("off", "stalled", "audio paused by the browser until the page is clicked");
    await vi.advanceTimersByTimeAsync(NETWORK_STALL_RECONNECT_MS * 2);
    expect(r.feed().reconnects).toHaveLength(0);

    r.live().emit("off", "stalled", "no microphone audio for 1.5 s");
    await vi.advanceTimersByTimeAsync(NETWORK_STALL_RECONNECT_MS);
    expect(r.feed().reconnects).toEqual(["the network camera stopped sending sound for 5 s"]);
    expect(r.senses.mic).toBe("retrying");
  });

  it("a stream without a picture or without sound says so", async () => {
    const r = rig();
    await r.senses.startCamera();
    await r.senses.startMicrophone();
    r.feed().connect(false, true);
    await settle();
    expect(r.senses.camera).toBe("no camera");
    expect(r.senses.cameraError).toBe("the network camera's stream has no picture");
    expect(r.senses.mic).toBe("starting");
    r.feed().drop("x");
    await settle();
    r.feed().connect(true, false);
    await settle();
    expect(r.senses.camera).toBe("running");
    expect(r.senses.mic).toBe("no microphone");
    expect(r.senses.micError).toBe("the network camera's stream has no sound");
  });

  it("changing the source restarts a running sensor on the new one and leaves a stopped one stopped", async () => {
    const r = rig();
    r.cfg.camera.source = "device";
    await r.senses.setCameraSource("network");
    expect(r.cfg.camera.source).toBe("network");
    expect(r.feeds).toHaveLength(0);
    await r.senses.startCamera();
    r.feed().connect();
    await settle();
    expect(r.senses.camera).toBe("running");
    await r.senses.setMicSource("device");
    expect(r.cfg.microphone.source).toBe("device");
    expect(r.senses.micSource).toBe("device");
  });

  it("stopAll releases the feed for both", async () => {
    const r = rig();
    await r.senses.startCamera();
    await r.senses.startMicrophone();
    r.feed().connect();
    await settle();
    await r.senses.stopAll();
    expect(r.feed().users.size).toBe(0);
    expect(r.senses.camera).toBe("off");
    expect(r.senses.mic).toBe("off");
    expect(r.statuses.at(-1)!.status.state).toBe("off");
  });
});

describe("camera model settings reach the perception library", () => {
  it("unset (the default): nothing is passed, so the library's own rates and delegate apply as before", async () => {
    const r = rig();
    await r.senses.startCamera();
    r.feed().connect();
    await settle();
    const o = r.live().options;
    expect("pose" in o).toBe(false);
    expect("gestures" in o).toBe(false);
    expect("faces" in o).toBe(false);
    expect("delegate" in o).toBe(false);
    expect("core" in o).toBe(false); // the wave's thresholds stay the library's (16 px, 0.28 SW)
  });

  it("waveMinPx from the address becomes the wave detector's swing floor, and survives a rebuild", async () => {
    const r = rig();
    expect(applyUrlOverrides(r.cfg, "?kiosk=1&waveMinPx=24")).toEqual([]);
    await r.senses.startCamera();
    r.feed().connect();
    await settle();
    expect(r.live().options.core).toEqual({ wave: { minSwingPx: 24 } });
    r.feed().drop("gone");
    await settle();
    r.feed().connect();
    await settle();
    expect(r.made).toHaveLength(2);
    expect(r.live().options.core).toEqual({ wave: { minSwingPx: 24 } });
  });

  it("waveMinSW from the address becomes the wave detector's threshold in shoulder widths, with or without waveMinPx, and survives a rebuild", async () => {
    const r = rig();
    expect(applyUrlOverrides(r.cfg, "?kiosk=1&waveMinSW=0.15")).toEqual([]);
    await r.senses.startCamera();
    r.feed().connect();
    await settle();
    expect(r.live().options.core).toEqual({ wave: { minSwingSW: 0.15 } });
    applyUrlOverrides(r.cfg, "?waveMinPx=10");
    r.feed().drop("gone");
    await settle();
    r.feed().connect();
    await settle();
    expect(r.made).toHaveLength(2);
    expect(r.live().options.core).toEqual({ wave: { minSwingPx: 10, minSwingSW: 0.15 } });
  });

  it("poseHz, gestureHz, faceHz and senseDelegate from the address are passed on; a rate of 0 switches that model off", async () => {
    const r = rig();
    const warnings = applyUrlOverrides(r.cfg, "?kiosk=1&poseHz=6&gestureHz=0&faceHz=3&senseDelegate=cpu");
    expect(warnings).toEqual([]);
    await r.senses.startCamera();
    r.feed().connect();
    await settle();
    const o = r.live().options;
    expect(o.pose).toEqual({ hz: 6 });
    expect(o.gestures).toEqual({ enabled: false });
    expect(o.faces).toEqual({ hz: 3 });
    expect(o.delegate).toBe("CPU");
    // A rebuild (a fresh connection) passes them again.
    r.feed().drop("gone");
    await settle();
    r.feed().connect();
    await settle();
    expect(r.made).toHaveLength(2);
    expect(r.live().options.delegate).toBe("CPU");
    expect(r.live().options.gestures).toEqual({ enabled: false });
  });

  it("perceptionTaskOptions: each setting maps to the library's option on its own", () => {
    const none = { poseHz: undefined, gestureHz: undefined, faceHz: undefined, senseDelegate: undefined, waveMinPx: undefined, waveMinSW: undefined };
    expect(perceptionTaskOptions(none)).toEqual({});
    expect(perceptionTaskOptions({ ...none, faceHz: 0 })).toEqual({ faces: { enabled: false } });
    expect(perceptionTaskOptions({ ...none, gestureHz: 4 })).toEqual({ gestures: { hz: 4 } });
    expect(perceptionTaskOptions({ ...none, senseDelegate: "gpu" })).toEqual({ delegate: "GPU" });
    expect(perceptionTaskOptions({ ...none, poseHz: 12 })).toEqual({ pose: { hz: 12 } });
    expect(perceptionTaskOptions({ ...none, waveMinPx: 20 })).toEqual({ core: { wave: { minSwingPx: 20 } } });
    expect(perceptionTaskOptions({ ...none, waveMinSW: 0.2 })).toEqual({ core: { wave: { minSwingSW: 0.2 } } });
    expect(perceptionTaskOptions({ ...none, waveMinPx: 8, waveMinSW: 0.15 })).toEqual({ core: { wave: { minSwingPx: 8, minSwingSW: 0.15 } } });
  });
});
