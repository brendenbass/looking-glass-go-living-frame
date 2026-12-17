import type { PerceptionEvent, PerceptionStatus, ViewerState } from "../contract";
import type { ArmEpisode, Perception, PerceptionStats, SubStatus } from "../../../perception/src/index";
import type { createPerception } from "../../../perception/src/index";
import { createBrowserFeed, type FeedLike, type FeedUser } from "./whep";

/** Where a sensor's stream comes from: this Mac (`getUserMedia`) or the network camera (WHEP, src/viewer/whep.ts). */
export type SensorSource = "device" | "network";

/** What the camera models are asked to run on (`?senseDelegate=gpu|cpu`). */
export type SenseDelegate = "gpu" | "cpu";

/**
 * The camera-model options for createPerception from the page's settings. A setting left unset
 * adds nothing, so the perception library's own defaults apply exactly as before. A rate of 0
 * switches that model off (it is then never downloaded or run). `waveMinPx` and `waveMinSW`
 * become the wave detector's swing floor and threshold (`core.wave.minSwingPx`, `minSwingSW`).
 */
export function perceptionTaskOptions(c: Pick<CameraConfig, "poseHz" | "gestureHz" | "faceHz" | "senseDelegate" | "waveMinPx" | "waveMinSW">): {
  pose?: { hz: number };
  gestures?: { hz: number } | { enabled: false };
  faces?: { hz: number } | { enabled: false };
  delegate?: "GPU" | "CPU";
  core?: { wave: { minSwingPx?: number; minSwingSW?: number } };
} {
  const wave = {
    ...(c.waveMinPx !== undefined ? { minSwingPx: c.waveMinPx } : {}),
    ...(c.waveMinSW !== undefined ? { minSwingSW: c.waveMinSW } : {}),
  };
  return {
    ...(c.poseHz !== undefined ? { pose: { hz: c.poseHz } } : {}),
    ...(c.gestureHz !== undefined ? { gestures: c.gestureHz > 0 ? { hz: c.gestureHz } : { enabled: false as const } } : {}),
    ...(c.faceHz !== undefined ? { faces: c.faceHz > 0 ? { hz: c.faceHz } : { enabled: false as const } } : {}),
    ...(c.senseDelegate !== undefined ? { delegate: c.senseDelegate === "cpu" ? ("CPU" as const) : ("GPU" as const) } : {}),
    ...(Object.keys(wave).length > 0 ? { core: { wave } } : {}),
  };
}

export interface CameraConfig {
  /** This Mac's camera or the network camera (`?cameraSource=`; the panel's Source choice). */
  source: SensorSource;
  /** Require the laptop's built-in input when using a device source. */
  builtIn?: boolean;
  /** Horizontal field of view of this Mac's camera frames, degrees (measure it; see the perception demo). */
  fovDeg: number;
  /** Horizontal field of view of the network camera's frames, degrees (an estimate until measured; config.ts says why). */
  networkFovDeg: number;
  /** The network camera's WHEP endpoint (`?cameraUrl=`, default `/camera/whep`). The microphone uses the same connection. */
  networkUrl: string;
  /** Camera axis relative to the display's centre line, contract convention (positive = toward the viewer's right). */
  yawDeg: number;
  /** Camera tilt above the display's centre line, degrees. */
  pitchDeg: number;
  /** True only if the frames themselves arrive mirrored (getUserMedia frames do not). */
  mirrored: boolean;
  /** Pose model rate, runs per second; undefined keeps the perception library's default (12). */
  poseHz: number | undefined;
  /** Gesture model rate (`?gestureHz=`); 0 switches the model off; undefined keeps the library's default (6, only while someone is present). */
  gestureHz: number | undefined;
  /** Face model rate (`?faceHz=`); 0 switches the model off; undefined keeps the library's default (5, only while someone is near). */
  faceHz: number | undefined;
  /** What the camera models run on (`?senseDelegate=`); undefined keeps the library's default (the GPU, the CPU if that fails). */
  senseDelegate: SenseDelegate | undefined;
  /**
   * The wave's swing floor in pixels (`?waveMinPx=`, a whole number 4..80): a wave's side-to-side
   * swing must be at least this many pixels as well as 0.28 shoulder widths. Undefined keeps the
   * perception library's default (16, set for 2 px of landmark jitter).
   */
  waveMinPx: number | undefined;
  /**
   * The wave's swing threshold in shoulder widths (`?waveMinSW=`, 0.08..0.60). Undefined keeps the
   * perception library's default (0.28).
   */
  waveMinSW: number | undefined;
  /** Ask for the camera as soon as the page loads (?camera=1). */
  autoStart: boolean;
}

export interface MicrophoneConfig {
  /** This Mac's microphone or the network camera's (`?micSource=`; the panel's Source choice). */
  source: SensorSource;
  /** Require the laptop's built-in input when using a device source. */
  builtIn?: boolean;
  /** Switch the microphone on as soon as the page loads (?mic=1). */
  autoStart: boolean;
}

/**
 * - `connecting`: the network camera's stream is being set up (network source only).
 * - `retrying`: the network camera's stream is down; a new attempt follows after a back-off (`cameraError` says why).
 * The rest as before: `requesting` (asking this Mac for the camera), `loading` (models), `running`, and the failures.
 */
export type CameraState = "off" | "requesting" | "connecting" | "loading" | "running" | "retrying" | "denied" | "no camera" | "failed";
export type MicState = "off" | "requesting" | "connecting" | "starting" | "running" | "stalled" | "retrying" | "denied" | "no microphone" | "failed";

/** The field of view of the frames the camera sends, by source. */
export function cameraFovDeg(c: CameraConfig): number {
  return c.source === "network" ? c.networkFovDeg : c.fovDeg;
}

export interface SensesSinks {
  onViewerState(state: ViewerState): void;
  onEvent(event: PerceptionEvent): void;
  /**
   * `status` is the pipeline's overall health (what the director gets). `camera` is the camera
   * side alone: only it says anything about who is there, so presence and departures follow it
   * (a working microphone with the camera off means "unknown", never "nobody").
   */
  onStatus(status: PerceptionStatus, camera: SubStatus): void;
  /** A raised-arm episode ended (numbers only, for counting near-miss waves). */
  onArmEpisode?(episode: ArmEpisode): void;
}

type Timer = ReturnType<typeof setTimeout>;

/** What Senses needs from the outside world; tests replace any of it. */
export interface SensesDeps {
  loadPerception(): Promise<{ createPerception: typeof createPerception }>;
  makeFeed(url: string): FeedLike;
  setTimeout(fn: () => void, ms: number): Timer;
  clearTimeout(t: Timer): void;
  /** The page is hidden: the browser pauses frame processing, so a stall there says nothing about the camera. */
  isHidden(): boolean;
}

const defaultDeps: SensesDeps = {
  loadPerception: () => import("../../../perception/src/index"),
  makeFeed: (url) => createBrowserFeed(url),
  setTimeout: (fn, ms) => setTimeout(fn, ms),
  clearTimeout: (t) => clearTimeout(t),
  isHidden: () => typeof document !== "undefined" && document.hidden,
};

/** A network camera or microphone reported "stalled" this long gets a fresh connection. */
export const NETWORK_STALL_RECONNECT_MS = 5000;

const OFF: SubStatus = { state: "off" };

type InputKind = "videoinput" | "audioinput";

const BUILT_IN_LABELS: Record<InputKind, RegExp> = {
  videoinput: /^(?:FaceTime(?: HD)? Camera|MacBook(?: Air| Pro)? Camera|Built-in (?:Camera|iSight))(?: \((?:Built-in|[\da-f]{4}:[\da-f]{4})\))*$/i,
  audioinput: /^(?:MacBook(?: Air| Pro)? Microphone|(?:Built-in|Internal) Microphone)(?: \((?:Built-in|Internal)\))?$/i,
};

/** Labels may be hidden until permission is granted. The permission stream never enters perception. */
async function openBuiltInInput(devices: MediaDevices, kind: InputKind, constraints: MediaTrackConstraints): Promise<MediaStream> {
  const video = kind === "videoinput";
  const list = async () => (await devices.enumerateDevices()).filter((device) => device.kind === kind);
  let inputs = await list();
  if (inputs.every((device) => !device.label)) {
    const permissionStream = await devices.getUserMedia({ video, audio: !video });
    try {
      inputs = await list();
    } finally {
      permissionStream.getTracks().forEach((track) => track.stop());
    }
  }
  const builtIn = inputs.filter((device) => device.deviceId && device.deviceId !== "default" &&
    device.deviceId !== "communications" && BUILT_IN_LABELS[kind].test(device.label.trim()));
  if (builtIn.length !== 1) throw new DOMException("Built-in input unavailable", "NotFoundError");

  const exact = { ...constraints, deviceId: { exact: builtIn[0]!.deviceId } };
  return devices.getUserMedia(video ? { audio: false, video: exact } : { audio: exact, video: false });
}

function unavailableInput(name: string): boolean {
  return name === "NotFoundError" || name === "OverconstrainedError" || name === "NotReadableError";
}

/**
 * The camera and the microphone, through the perception library, each started only on request
 * (camera: a click, E or ?camera=1; microphone: the panel switch, the backslash key or ?mic=1).
 * The library's source is imported on first use, so no model code or model file is fetched
 * before then. Frames and audio stay inside the library: only ViewerState (people, sound level,
 * speaking flag), events (including sound labels) and status come out, and nothing here stores
 * or sends anything else. On-device speech to text (`heard`) is never switched on here.
 *
 * Each sensor has a source: this Mac (`getUserMedia`, the default) or the network camera (one
 * WHEP connection, `NetworkFeed`, shared by both; whichever is on keeps it open). The network
 * stream reconnects by itself; each new connection rebuilds the perception instance with the
 * new tracks. A network camera or microphone that the library reports "stalled" for
 * NETWORK_STALL_RECONNECT_MS gets a fresh connection (the microphone only while the camera is
 * not using the connection, so a healthy picture is never dropped for missing sound).
 *
 * One perception instance serves both sensors. Its camera source is fixed when it is created,
 * so switching the camera rebuilds it; the microphone is switched on the running instance. This
 * page owns the MediaStreams it got from this Mac and stops their tracks itself; the network
 * streams belong to the feed.
 */
export class Senses {
  camera: CameraState = "off";
  cameraError = "";
  mic: MicState = "off";
  micError = "";
  perception: Perception | null = null;
  /** Times (performance.now() ms) the camera last started and last reached "running", for the status readout. */
  cameraStartedAt = 0;
  cameraRunningAt = 0;
  /** Fresh network connections asked for because a sensor stalled. */
  stallReconnects = 0;
  private videoStream: MediaStream | null = null;
  private micStream: MediaStream | null = null;
  /** The sensor currently uses the network feed (its source was "network" when it started). */
  private cameraNet = false;
  private micNet = false;
  private feed: FeedLike | null = null;
  private readonly stallTimers: Record<FeedUser, Timer | null> = { camera: null, microphone: null };
  /** Operations run one after another, so quick toggles cannot interleave. */
  private queue: Promise<void> = Promise.resolve();
  private readonly deps: SensesDeps;

  constructor(
    readonly config: CameraConfig,
    private readonly sinks: SensesSinks,
    readonly micConfig: MicrophoneConfig = { source: "device", autoStart: false },
    deps: Partial<SensesDeps> = {},
  ) {
    this.deps = { ...defaultDeps, ...deps };
  }

  get stats(): PerceptionStats | null {
    return this.perception?.stats ?? null;
  }

  /** The camera is switched on (it may still be connecting, loading or waiting to retry; a network camera stays on until switched off). */
  get cameraRunning(): boolean {
    return this.cameraNet || this.camera === "loading" || this.camera === "running";
  }

  get micOn(): boolean {
    return this.micNet || this.mic === "requesting" || this.mic === "starting" || this.mic === "running" || this.mic === "stalled";
  }

  /** Where the running camera's frames come from (its configured source while it is off). */
  get cameraSource(): SensorSource {
    return this.cameraRunning ? (this.cameraNet ? "network" : "device") : this.config.source;
  }

  get micSource(): SensorSource {
    return this.micOn ? (this.micNet ? "network" : "device") : this.micConfig.source;
  }

  /** The network feed, once either sensor has used it (for the status readout). */
  get network(): FeedLike | null {
    return this.feed;
  }

  startCamera(): Promise<void> {
    return this.run(() => this.doStartCamera());
  }

  stopCamera(): Promise<void> {
    return this.run(() => this.doStopCamera());
  }

  startMicrophone(): Promise<void> {
    return this.run(() => this.doStartMic());
  }

  stopMicrophone(): Promise<void> {
    return this.run(() => this.doStopMic());
  }

  /** Changes the camera's source; a running camera is restarted on the new one. */
  setCameraSource(source: SensorSource): Promise<void> {
    return this.run(async () => {
      const wasOn = this.cameraRunning || this.camera === "requesting";
      if (wasOn) await this.doStopCamera();
      this.config.source = source;
      if (wasOn) await this.doStartCamera();
    });
  }

  /** Changes the microphone's source; a running microphone is restarted on the new one. */
  setMicSource(source: SensorSource): Promise<void> {
    return this.run(async () => {
      const wasOn = this.micOn;
      if (wasOn) await this.doStopMic();
      this.micConfig.source = source;
      if (wasOn) await this.doStartMic();
    });
  }

  private run(op: () => Promise<void>): Promise<void> {
    const next = this.queue.then(op, op);
    this.queue = next.catch(() => {});
    return next;
  }

  // ---- camera ----

  private async doStartCamera(): Promise<void> {
    if (this.cameraRunning) return;
    this.cameraError = "";
    this.cameraStartedAt = performance.now();
    this.cameraRunningAt = 0;
    if (this.config.source === "network") {
      this.cameraNet = true;
      this.camera = "connecting";
      this.ensureFeed().acquire("camera");
      await this.syncNetwork();
      return;
    }
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) {
      this.failCamera("no camera", "this browser offers no camera API (needs a secure context such as localhost)");
      return;
    }
    this.camera = "requesting";
    let stream: MediaStream;
    try {
      const video: MediaTrackConstraints = { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: "user" };
      stream = this.config.builtIn
        ? await openBuiltInInput(devices, "videoinput", video)
        : await devices.getUserMedia({ audio: false, video });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") this.failCamera("denied", "camera permission was refused");
      else if (unavailableInput(name)) this.failCamera("no camera", this.config.builtIn ? "built-in camera is unavailable" : describe(err));
      else this.failCamera("failed", this.config.builtIn ? "could not open the built-in camera" : describe(err));
      return;
    }
    this.videoStream = stream;
    for (const track of stream.getVideoTracks()) {
      track.addEventListener("ended", () => {
        if (this.videoStream === stream) void this.run(async () => this.failCamera("no camera", "the camera was disconnected", true));
      });
    }
    this.camera = "loading";
    try {
      await this.rebuild();
      if (this.videoStream === stream) this.markCameraRunning();
    } catch (err) {
      await this.failCamera("failed", describe(err), true);
    }
  }

  private async doStopCamera(): Promise<void> {
    if (this.cameraNet) {
      this.cameraNet = false;
      this.videoStream = null;
      this.camera = "off";
      this.cameraError = "";
      this.clearStall("camera");
      this.feed?.release("camera");
      await this.rebuild();
      return;
    }
    if (!this.videoStream && !this.cameraRunning && this.camera !== "requesting") return;
    this.releaseVideo();
    this.camera = "off";
    await this.rebuild();
  }

  private async failCamera(state: CameraState, message: string, rebuild = false): Promise<void> {
    const had = this.videoStream !== null;
    this.releaseVideo();
    this.camera = state;
    this.cameraError = message;
    if (had && rebuild) await this.rebuild();
    else if (!this.perception) this.sinks.onStatus({ state: "off", note: `camera ${state}: ${message}` }, OFF);
  }

  private markCameraRunning(): void {
    this.camera = "running";
    this.cameraRunningAt = performance.now();
  }

  /** This Mac's camera only: stop its tracks. (Network tracks belong to the feed.) */
  private releaseVideo(): void {
    if (!this.cameraNet) this.videoStream?.getTracks().forEach((t) => t.stop());
    this.videoStream = null;
  }

  // ---- microphone ----

  private async doStartMic(): Promise<void> {
    if (this.micOn) return;
    this.micError = "";
    if (this.micConfig.source === "network") {
      this.micNet = true;
      this.mic = "connecting";
      this.ensureFeed().acquire("microphone");
      await this.syncNetwork();
      return;
    }
    const devices = navigator.mediaDevices;
    if (!devices?.getUserMedia) {
      this.failMic("no microphone", "this browser offers no microphone API (needs a secure context such as localhost)");
      return;
    }
    this.mic = "requesting";
    let stream: MediaStream;
    try {
      // Raw audio, as perception/README.md asks: the level meter and classifier expect it.
      const audio = { echoCancellation: false, noiseSuppression: false, autoGainControl: false };
      stream = this.micConfig.builtIn
        ? await openBuiltInInput(devices, "audioinput", audio)
        : await devices.getUserMedia({ audio, video: false });
    } catch (err) {
      const name = err instanceof DOMException ? err.name : "";
      if (name === "NotAllowedError" || name === "SecurityError") this.failMic("denied", "microphone permission was refused");
      else if (unavailableInput(name)) this.failMic("no microphone", this.micConfig.builtIn ? "built-in microphone is unavailable" : describe(err));
      else this.failMic("failed", this.micConfig.builtIn ? "could not open the built-in microphone" : describe(err));
      return;
    }
    this.micStream = stream;
    for (const track of stream.getAudioTracks()) {
      track.addEventListener("ended", () => {
        if (this.micStream === stream) void this.run(() => this.stopMicAfterFailure("no microphone", "the microphone was disconnected"));
      });
    }
    this.mic = "starting";
    try {
      if (this.perception) await this.perception.setAudioEnabled(true, stream);
      else await this.rebuild();
      this.syncMic();
    } catch (err) {
      await this.stopMicAfterFailure("failed", describe(err));
    }
  }

  private async doStopMic(): Promise<void> {
    if (this.micNet) {
      this.micNet = false;
      const p = this.perception;
      const had = this.micStream !== null;
      this.micStream = null;
      this.mic = "off";
      this.micError = "";
      this.clearStall("microphone");
      if (p && had) await p.setAudioEnabled(false);
      this.feed?.release("microphone");
      if (!this.videoStream) await this.rebuild();
      return;
    }
    if (!this.micStream && !this.micOn) return;
    const p = this.perception;
    const stream = this.micStream;
    this.micStream = null;
    this.mic = "off";
    if (p) await p.setAudioEnabled(false);
    stream?.getTracks().forEach((t) => t.stop());
    if (!this.videoStream) await this.rebuild();
  }

  private async stopMicAfterFailure(state: MicState, message: string): Promise<void> {
    await this.doStopMic();
    this.failMic(state, message);
  }

  private failMic(state: MicState, message: string): void {
    this.mic = state;
    this.micError = message;
  }

  /** Mirrors the library's microphone side into `mic`. */
  private syncMic(): void {
    const p = this.perception;
    if (!p || !this.micStream) return;
    const sub = p.sensorStatus.microphone;
    if (sub.state === "ok") this.mic = "running";
    else if (sub.state === "starting") this.mic = "starting";
    else if (sub.state === "stalled") {
      this.mic = "stalled";
      this.micError = sub.note ?? "";
    } else if (this.mic === "running" || this.mic === "starting" || this.mic === "stalled") {
      this.mic = "failed";
      this.micError = sub.note ?? "the microphone side stopped";
    }
  }

  // ---- the network camera (one connection for both sensors) ----

  private ensureFeed(): FeedLike {
    if (!this.feed) {
      const feed = this.deps.makeFeed(this.config.networkUrl);
      this.feed = feed;
      feed.onChange(() => void this.run(() => this.syncNetwork()));
    }
    return this.feed;
  }

  /**
   * Brings the sensors that use the network feed in line with it: a new connection rebuilds the
   * perception instance with its tracks; a lost one drops them (the camera side then reports
   * "off", which presence treats as unknown) and shows the feed's reason while it retries.
   */
  private async syncNetwork(): Promise<void> {
    const feed = this.feed;
    if (!feed || (!this.cameraNet && !this.micNet)) return;
    const up = feed.state === "connected";
    const waiting: CameraState = feed.state === "retrying" ? "retrying" : "connecting";
    let rebuild = false;

    if (this.cameraNet) {
      const video = up ? feed.video : null;
      if (video !== this.videoStream) {
        this.videoStream = video;
        this.clearStall("camera");
        rebuild = true;
      }
      if (video) {
        this.cameraError = "";
      } else {
        if (up) {
          this.camera = "no camera";
          this.cameraError = "the network camera's stream has no picture";
        } else {
          this.camera = waiting;
          this.cameraError = feed.state === "retrying" ? feed.error : "";
        }
      }
    }

    if (this.micNet) {
      const audio = up ? feed.audio : null;
      if (audio !== this.micStream) {
        this.micStream = audio;
        this.clearStall("microphone");
        if (!rebuild && this.perception && this.videoStream) {
          try {
            if (audio) await this.perception.setAudioEnabled(true, audio);
            else await this.perception.setAudioEnabled(false);
          } catch (err) {
            this.failMic("failed", describe(err));
          }
        } else {
          rebuild = true;
        }
      }
      if (!audio) {
        if (up) {
          this.mic = "no microphone";
          this.micError = "the network camera's stream has no sound";
        } else {
          this.mic = waiting;
          this.micError = feed.state === "retrying" ? feed.error : "";
        }
      } else if (this.mic !== "running" && this.mic !== "stalled") {
        this.mic = "starting";
        this.micError = "";
      }
    }

    if (rebuild) {
      const video = this.cameraNet ? this.videoStream : null;
      if (video) this.camera = "loading";
      try {
        await this.rebuild();
        if (this.cameraNet && video && this.videoStream === video) this.markCameraRunning();
      } catch (err) {
        // Typically "produced no frames within 15 s": a fresh connection is the remedy.
        if (this.cameraNet && video && this.videoStream === video) {
          this.cameraError = describe(err);
          feed.reconnect(`the network camera sent no picture (${describe(err)})`);
        }
      }
    }
    this.syncMic();
  }

  /** Arms or clears the stall timers from the library's per-sensor status. */
  private watchStalls(p: Perception): void {
    const s = p.sensorStatus;
    if (this.cameraNet && this.videoStream && s.camera.state === "stalled") this.armStall("camera", p);
    else this.clearStall("camera");
    // The microphone alone never drops a connection the camera is using with a healthy picture.
    const micStalled = this.micNet && this.micStream && s.microphone.state === "stalled" && !/paused by the browser/.test(s.microphone.note ?? "");
    if (micStalled && !(this.cameraNet && this.videoStream)) this.armStall("microphone", p);
    else this.clearStall("microphone");
  }

  private armStall(user: FeedUser, p: Perception): void {
    if (this.stallTimers[user] !== null) return;
    this.stallTimers[user] = this.deps.setTimeout(() => {
      this.stallTimers[user] = null;
      if (this.perception !== p || this.deps.isHidden()) return;
      const sub = user === "camera" ? p.sensorStatus.camera : p.sensorStatus.microphone;
      if (sub.state !== "stalled") return;
      this.stallReconnects++;
      const what = user === "camera" ? "pictures" : "sound";
      this.feed?.reconnect(`the network camera stopped sending ${what} for ${NETWORK_STALL_RECONNECT_MS / 1000} s`);
    }, NETWORK_STALL_RECONNECT_MS);
  }

  private clearStall(user: FeedUser): void {
    const t = this.stallTimers[user];
    if (t !== null) this.deps.clearTimeout(t);
    this.stallTimers[user] = null;
  }

  // ---- the perception instance ----

  /** Disposes the current instance and, if a sensor is wanted, creates one for the streams in hand. */
  private async rebuild(): Promise<void> {
    const old = this.perception;
    this.perception = null;
    // dispose() reports "off" before the person_left events it causes; neither reaches the sinks
    // (this.perception is no longer it). A new instance reports its own status at once; with
    // none, say "off" here, so presence reads it as unknown and not as the last "ok".
    old?.dispose();
    const video = this.videoStream;
    const mic = this.micStream;
    if (!video && !mic) {
      this.sinks.onStatus({ state: "off", note: `camera ${this.camera}; microphone ${this.mic}` }, OFF);
      return;
    }
    const lib = await this.deps.loadPerception();
    if (this.videoStream !== video || this.micStream !== mic) return; // changed while loading
    const c = this.config;
    const p = lib.createPerception({
      ...(video ? { source: video } : {}),
      cameraHorizontalFovDeg: this.cameraNet ? c.networkFovDeg : c.fovDeg,
      mirrored: c.mirrored,
      cameraYawOffsetDeg: c.yawDeg,
      cameraPitchOffsetDeg: c.pitchDeg,
      ...perceptionTaskOptions(c),
      audio: {
        enabled: mic !== null,
        ...(mic ? { source: mic } : {}),
        releaseMicrophoneOnStop: false,
        heard: { enabled: false },
      },
    });
    this.perception = p;
    p.onStatus((s) => {
      if (this.perception !== p) return;
      this.syncMic();
      this.watchStalls(p);
      this.sinks.onStatus(s, p.sensorStatus.camera);
    });
    p.onViewerState((s) => {
      if (this.perception === p) this.sinks.onViewerState(s);
    });
    p.onEvent((e) => {
      if (this.perception === p) this.sinks.onEvent(e);
    });
    p.onArmEpisode((e) => {
      if (this.perception === p) this.sinks.onArmEpisode?.(e);
    });
    await p.start();
    this.syncMic();
  }

  stopAll(): Promise<void> {
    return this.run(async () => {
      if (this.cameraRunning) this.camera = "off";
      if (this.micOn) this.mic = "off";
      this.releaseVideo();
      if (!this.micNet) this.micStream?.getTracks().forEach((t) => t.stop());
      this.micStream = null;
      this.clearStall("camera");
      this.clearStall("microphone");
      const net = [this.cameraNet && "camera", this.micNet && "microphone"].filter((u): u is FeedUser => u !== false);
      this.cameraNet = false;
      this.micNet = false;
      for (const u of net) this.feed?.release(u);
      await this.rebuild();
    });
  }
}

function describe(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}
