/**
 * createPerception(): webcam (or any MediaStream / <video>) -> MediaPipe -> PerceptionCore ->
 * ViewerState + PerceptionEvents, in the page.
 *
 * Scheduling, chosen so perception never sits inside the render loop's frame:
 *  - A requestAnimationFrame pump only decides what is due (cheap). Inference itself runs in
 *    a separate macrotask (setTimeout 0) queued from there, i.e. after the frame has been
 *    rendered, so it delays at most the next frame rather than the current one.
 *  - At most one model runs per animation frame; pose has priority. Others are deferred.
 *  - Each task runs at its own throttled rate, only on a new video frame, and the gesture
 *    and face tasks are skipped while they cannot help (nobody present / nobody near).
 *  - Inference is synchronous on the main thread (see tasks.ts for the Worker path).
 *
 * Frames are never stored, copied out or transmitted: MediaPipe reads the <video> element
 * directly and only landmark numbers leave this module.
 *
 * The microphone side (audio-pipeline.ts) runs beside it when `audio.enabled` is set: its
 * sound state is attached to ViewerState and published with the people (or on its own at the
 * same cadence when no camera runs), its events join the same stream, and the pipeline
 * status combines both sides. Either side can run without the other.
 */

import type { FaceLandmarkerResult, GestureRecognizerResult, PoseLandmarkerResult } from "@mediapipe/tasks-vision";
import type { PerceptionEvent, PerceptionStatus, ViewerState } from "../protocol";
import {
  DEFAULT_AUDIO_OPTIONS,
  DEFAULT_FACE_OPTIONS,
  DEFAULT_GESTURE_OPTIONS,
  DEFAULT_MODEL_URLS,
  DEFAULT_POSE_OPTIONS,
  TASK_NAMES,
  type AudioOptions,
  type FaceTaskOptions,
  type GestureTaskOptions,
  type ModelUrls,
  type PerceptionOptions,
  type PoseTaskOptions,
  type TaskName,
} from "../config";
import type { AudioCore } from "../core/audio/engine";
import type { CameraConfig } from "../core/config";
import { PerceptionCore } from "../core/engine";
import { combineStatus, sameStatus, type SubStatus } from "../core/status";
import { createAudioPipeline, type AudioPipeline, type AudioStats } from "./audio-pipeline";
import { installOnDeviceSpeech, onDeviceSpeechAvailability, type SpeechAvailability } from "./speech";
import type { CategoryLike, FaceFrame, GestureFrame, LandmarkList, PoseFrame } from "../core/types";
import type { ArmEpisode } from "../core/wave";
import { loadFaces, loadGestures, loadPose, resolveFileset, type Delegate, type LoadedTask, type WasmFileset } from "./tasks";
import { FrameClock, videoFromSource, videoReady, type VideoSource } from "./video";

export type TaskStatus = "off" | "loading" | "ready" | "idle" | "failed";

export interface TaskStats {
  status: TaskStatus;
  delegate: Delegate | "";
  /** Last load or run error, if any. */
  error: string;
  targetHz: number;
  /** Runs per second actually achieved over the last second. */
  rateHz: number;
  /** Main-thread milliseconds per inference: last, running average, worst in the last second. */
  lastMs: number;
  avgMs: number;
  maxMs: number;
  runs: number;
  errors: number;
}

export interface PerceptionStats {
  running: boolean;
  videoWidth: number;
  videoHeight: number;
  /** Frames per second delivered by the source. */
  sourceFps: number;
  /** Frames the browser dropped (decode/compositing pressure) since start(). */
  droppedFrames: number;
  /** Inference runs postponed because another model already ran in that animation frame. */
  deferredRuns: number;
  /** Times the watchdog declared the scene empty because results stopped arriving. */
  stalls: number;
  stalled: boolean;
  /** Total inference milliseconds per second of wall time (main-thread budget used). */
  inferenceMsPerSecond: number;
  /** People currently present. */
  people: number;
  tasks: Record<TaskName, TaskStats>;
  /** Microphone side, once audio has been enabled. */
  audio?: AudioStats;
}

/** Latest raw results, for drawing overlays. Arrays are MediaPipe's own; do not mutate. */
export interface DebugFrame {
  imageWidth: number;
  imageHeight: number;
  poses: ReadonlyArray<LandmarkList>;
  poseTs: number;
  hands: ReadonlyArray<LandmarkList>;
  handGestures: ReadonlyArray<ReadonlyArray<CategoryLike>>;
  handsTs: number;
  faces: ReadonlyArray<LandmarkList>;
  facesTs: number;
  core: PerceptionCore;
}

export type Unsubscribe = () => void;

export interface Perception {
  /** The <video> analysed, or undefined when there is no camera (microphone only). */
  readonly video: HTMLVideoElement | undefined;
  /** Live stats object, updated in place. */
  readonly stats: PerceptionStats;
  /** The live ViewerState (same object every time; see PerceptionCore.viewerState). */
  readonly viewerState: Readonly<ViewerState>;
  /** The pure core, for debugging and tuning. */
  readonly core: PerceptionCore;
  /** Load the enabled models (pose first) and start. Resolves once pose is ready or has failed. */
  start(): Promise<void>;
  /** Stop analysing. Everyone present is declared gone (person_left) and the state emptied. */
  stop(): void;
  /** stop(), close the models and remove any <video> we created. Does not stop the MediaStream. */
  dispose(): void;
  onViewerState(cb: (state: ViewerState) => void): Unsubscribe;
  onEvent(cb: (event: PerceptionEvent) => void): Unsubscribe;
  onDebug(cb: (frame: DebugFrame) => void): Unsubscribe;
  /**
   * Each raised-arm episode as it ends (see ArmEpisode): numbers only, for counting near-miss
   * waves. Stays in the page like ViewerState; it is not part of the director contract.
   */
  onArmEpisode(cb: (episode: ArmEpisode) => void): Unsubscribe;
  /**
   * Pipeline health, called only when it changes. Each side (camera, microphone) is:
   *  - "starting": started; models loading, or no results yet;
   *  - "ok": results are flowing (an empty scene really means nobody is there);
   *  - "stalled": results stopped (camera frozen, no frames, page hidden, pose model switched
   *    off after errors; no microphone audio, audio paused by the browser, track ended). A
   *    camera stall is reported before the person_left events it causes;
   *  - "off": not started, stopped, switched off, not present, or its model failed to load.
   * The overall state is the worst of the sides that are on, "off" only when both are; the
   * note always says what each side is doing ("camera running; microphone off (not enabled)").
   */
  onStatus(cb: (status: PerceptionStatus) => void): Unsubscribe;
  /** Current pipeline status (a fresh object on every change). */
  readonly status: PerceptionStatus;
  /** Each side's own status, for pages that use only one of them. */
  readonly sensorStatus: { camera: SubStatus; microphone: SubStatus };
  /** The pure audio core (level meter, labels), once audio has been enabled. */
  readonly audioCore: AudioCore | undefined;
  /**
   * Switch the microphone side on or off at run time. `stream` supplies the microphone track
   * (otherwise audio.source or the camera stream is used). Switching off (and stop()) stops
   * the track, releasing the device, unless audio.releaseMicrophoneOnStop is false.
   */
  setAudioEnabled(enabled: boolean, stream?: MediaStream): Promise<void>;
  /** The optional on-device transcript (`heard` events). Off by default. */
  setHeardEnabled(enabled: boolean): Promise<void>;
  /** Chrome's on-device speech availability for audio.heard.lang ("unsupported" if it cannot be local). */
  speechAvailability(): Promise<SpeechAvailability>;
  /** Install Chrome's on-device language pack (about 60 MB, once). Must be called from a click. */
  installSpeechPack(): Promise<boolean>;
  /** Switch a model on or off at run time (loads it on first enable). */
  setTaskEnabled(task: TaskName, enabled: boolean): void;
  setTaskRate(task: TaskName, hz: number): void;
  setCamera(camera: Partial<CameraConfig>): void;
}

type AnyResult = PoseLandmarkerResult | GestureRecognizerResult | FaceLandmarkerResult;

interface TaskSlot {
  name: TaskName;
  opts: PoseTaskOptions | GestureTaskOptions | FaceTaskOptions;
  loaded: LoadedTask<AnyResult> | undefined;
  loading: Promise<void> | undefined;
  nextDue: number;
  lastFrameId: number;
  lastMpTs: number;
  consecutiveErrors: number;
  windowRuns: number;
  windowMs: number;
  windowMax: number;
  stats: TaskStats;
}

const EMPTY: readonly never[] = [];
const MAX_CONSECUTIVE_ERRORS = 5;

function newTaskStats(targetHz: number): TaskStats {
  return { status: "off", delegate: "", error: "", targetHz, rateHz: 0, lastMs: 0, avgMs: 0, maxMs: 0, runs: 0, errors: 0 };
}

function isVideoElement(v: unknown): v is HTMLVideoElement {
  return typeof HTMLVideoElement !== "undefined" && v instanceof HTMLVideoElement;
}

function errorText(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Epoch milliseconds from the monotonic clock (contract timestamps are epoch ms). */
function epochNow(): number {
  return performance.timeOrigin + performance.now();
}

export function createPerception(options: PerceptionOptions): Perception {
  const urls: ModelUrls = { ...DEFAULT_MODEL_URLS, ...options.models };
  const delegate: Delegate = options.delegate ?? "GPU";
  const tickMs = options.tickMs ?? 250;

  const viewerListeners: Array<(s: ViewerState) => void> = [];
  const eventListeners: Array<(e: PerceptionEvent) => void> = [];
  const debugListeners: Array<(f: DebugFrame) => void> = [];
  const statusListeners: Array<(s: PerceptionStatus) => void> = [];
  const episodeListeners: Array<(e: ArmEpisode) => void> = [];

  const hasCamera =
    options.source !== undefined &&
    (isVideoElement(options.source) || (options.source as MediaStream).getVideoTracks().length > 0);
  const audioOpts: AudioOptions = {
    ...DEFAULT_AUDIO_OPTIONS,
    ...options.audio,
    classifier: { ...DEFAULT_AUDIO_OPTIONS.classifier, ...options.audio?.classifier },
    heard: { ...DEFAULT_AUDIO_OPTIONS.heard, ...options.audio?.heard },
    enabled: options.audio?.enabled ?? false,
  };
  let videoSub: SubStatus = hasCamera ? { state: "off", note: "not started" } : { state: "off", note: "no camera" };
  let audioSub: SubStatus = { state: "off", note: audioOpts.enabled ? "not started" : "not enabled" };
  let status: PerceptionStatus = combineStatus(videoSub, audioSub);
  let audio: AudioPipeline | undefined;
  let audioStream: MediaStream | undefined = options.audio?.source;
  let lastAudioPublish = -Infinity;

  // Explicit top-level camera options win over options.core.camera.
  const core = new PerceptionCore(
    {
      ...options.core,
      camera: {
        ...options.core?.camera,
        horizontalFovDeg: options.cameraHorizontalFovDeg ?? options.core?.camera?.horizontalFovDeg ?? 70,
        mirrored: options.mirrored ?? options.core?.camera?.mirrored ?? false,
        yawOffsetDeg: options.cameraYawOffsetDeg ?? options.core?.camera?.yawOffsetDeg ?? 0,
        pitchOffsetDeg: options.cameraPitchOffsetDeg ?? options.core?.camera?.pitchOffsetDeg ?? 0,
      },
    },
    {
      onViewerState: (s) => dispatch(viewerListeners, s),
      onEvent: (e) => dispatch(eventListeners, e),
      onArmEpisode: (e) => dispatch(episodeListeners, e),
      // Runs before the watchdog's person_left events.
      onStall: () => setVideoStatus("stalled", stallNote()),
    },
  );
  const maxPeople = core.cfg.tracking.maxPeople;

  const src: VideoSource | undefined = hasCamera ? videoFromSource(options.source!) : undefined;
  const video = src?.video;
  const clock = video ? new FrameClock(video) : undefined;

  const slots: Record<TaskName, TaskSlot> = {
    pose: makeSlot("pose", { ...DEFAULT_POSE_OPTIONS, ...options.pose }),
    gestures: makeSlot("gestures", { ...DEFAULT_GESTURE_OPTIONS, ...options.gestures }),
    faces: makeSlot("faces", { ...DEFAULT_FACE_OPTIONS, ...options.faces }),
  };

  const stats: PerceptionStats = {
    running: false,
    videoWidth: 0,
    videoHeight: 0,
    sourceFps: 0,
    droppedFrames: 0,
    deferredRuns: 0,
    stalls: 0,
    stalled: true,
    inferenceMsPerSecond: 0,
    people: 0,
    tasks: { pose: slots.pose.stats, gestures: slots.gestures.stats, faces: slots.faces.stats },
  };

  // Reused frame objects (no per-inference allocation on our side).
  const poseFrame: PoseFrame = { ts: 0, imageWidth: 0, imageHeight: 0, poses: EMPTY };
  const gestureFrame: GestureFrame = { ts: 0, imageWidth: 0, imageHeight: 0, hands: EMPTY, gestures: EMPTY };
  const faceFrame: FaceFrame = { ts: 0, imageWidth: 0, imageHeight: 0, faces: EMPTY };
  const debug: DebugFrame = {
    imageWidth: 0,
    imageHeight: 0,
    poses: EMPTY,
    poseTs: 0,
    hands: EMPTY,
    handGestures: EMPTY,
    handsTs: 0,
    faces: EMPTY,
    facesTs: 0,
    core,
  };

  let fileset: Promise<WasmFileset> | undefined;
  let running = false;
  let disposed = false;
  let rafHandle = 0;
  let tickHandle: ReturnType<typeof setInterval> | undefined;
  let pending: TaskSlot | undefined;
  let pendingTimer: ReturnType<typeof setTimeout> | undefined;
  let windowStart = 0;
  let windowFrames0 = Number.NaN;
  let dropped0 = Number.NaN;
  /** performance.now() when the video last showed a new frame, and when pose became ready. */
  let lastFrameAdvance = 0;
  let lastFrameIdSeen = Number.NaN;
  let poseReadyAt = Number.NaN;

  function emitStatus(): void {
    const next = combineStatus(videoSub, audioSub);
    if (sameStatus(next, status)) return;
    status = next;
    dispatch(statusListeners, status);
  }

  function setVideoStatus(state: SubStatus["state"], note?: string, emit = true): void {
    if (videoSub.state === state && videoSub.note === note) return;
    videoSub = note === undefined ? { state } : { state, note };
    if (emit) emitStatus();
  }

  function stallNote(): string {
    const pose = slots.pose.stats;
    if (pose.status === "failed") return `pose model stopped after repeated errors (${pose.error})`;
    if (typeof document !== "undefined" && document.hidden) return "page hidden, so the browser paused frame processing";
    const s = Math.round(core.cfg.events.watchdogMs / 100) / 10;
    if (performance.now() - lastFrameAdvance > core.cfg.events.watchdogMs) return `no camera frames for ${s} s`;
    return `no pose results for ${s} s`;
  }

  function makeSlot(name: TaskName, opts: TaskSlot["opts"]): TaskSlot {
    const s: TaskSlot = {
      name,
      opts,
      loaded: undefined,
      loading: undefined,
      nextDue: 0,
      lastFrameId: Number.NaN,
      lastMpTs: 0,
      consecutiveErrors: 0,
      windowRuns: 0,
      windowMs: 0,
      windowMax: 0,
      stats: newTaskStats(opts.hz),
    };
    return s;
  }

  function dispatch<T>(list: ReadonlyArray<(v: T) => void>, value: T): void {
    for (const cb of list) {
      try {
        cb(value);
      } catch (err) {
        console.error("[perception] listener threw:", err);
      }
    }
  }

  function subscribe<T>(list: Array<(v: T) => void>, cb: (v: T) => void): Unsubscribe {
    list.push(cb);
    return () => {
      const i = list.indexOf(cb);
      if (i >= 0) list.splice(i, 1);
    };
  }

  // -------------------------------------------------------------------------------------
  // Loading
  // -------------------------------------------------------------------------------------

  function ensureLoaded(slot: TaskSlot): Promise<void> {
    if (slot.loaded || slot.loading || !slot.opts.enabled) return slot.loading ?? Promise.resolve();
    slot.stats.status = "loading";
    slot.stats.error = "";
    fileset ??= resolveFileset(urls);
    slot.loading = (async () => {
      try {
        const fs = await fileset;
        let task: LoadedTask<AnyResult>;
        if (slot.name === "pose") task = (await loadPose(fs, urls, slot.opts as PoseTaskOptions, maxPeople, delegate)) as LoadedTask<AnyResult>;
        else if (slot.name === "gestures") task = (await loadGestures(fs, urls, slot.opts as GestureTaskOptions, delegate)) as LoadedTask<AnyResult>;
        else task = (await loadFaces(fs, urls, slot.opts as FaceTaskOptions, maxPeople, delegate)) as LoadedTask<AnyResult>;
        if (disposed) {
          task.close();
          return;
        }
        slot.loaded = task;
        slot.stats.delegate = task.delegate;
        slot.stats.status = slot.opts.enabled ? "ready" : "off";
        if (slot.name === "pose") poseReadyAt = performance.now();
      } catch (err) {
        slot.stats.status = "failed";
        slot.stats.error = `model failed to load: ${errorText(err)}`;
        console.error(`[perception] ${slot.name} model failed to load:`, err);
        if (slot.name === "pose" && running) setVideoStatus("off", `pose model failed to load: ${errorText(err)}`);
      } finally {
        slot.loading = undefined;
      }
    })();
    return slot.loading;
  }

  // -------------------------------------------------------------------------------------
  // Scheduling
  // -------------------------------------------------------------------------------------

  function wanted(slot: TaskSlot): boolean {
    if (slot.name === "gestures") return !(slot.opts as GestureTaskOptions).onlyWhenSomeonePresent || core.wantsGestures();
    if (slot.name === "faces") return !(slot.opts as FaceTaskOptions).onlyWhenNear || core.wantsFaces();
    return true;
  }

  function pump(): void {
    if (!running || !clock) return;
    rafHandle = requestAnimationFrame(pump);
    if (pending) return; // a run is already queued for after this frame
    const now = performance.now();

    let choice: TaskSlot | undefined;
    let due = 0;
    let frameId = Number.NaN;
    for (const name of TASK_NAMES) {
      const s = slots[name];
      if (!s.opts.enabled || !s.loaded) continue;
      if (now < s.nextDue) continue;
      if (!wanted(s)) {
        s.stats.status = "idle";
        continue;
      }
      if (s.stats.status === "idle") s.stats.status = "ready";
      if (Number.isNaN(frameId)) {
        frameId = clock.frameId();
        if (frameId !== lastFrameIdSeen) {
          lastFrameIdSeen = frameId;
          lastFrameAdvance = now;
        }
      }
      if (frameId === s.lastFrameId) continue; // no new frame for this model yet
      due++;
      // Pose first; otherwise the most overdue.
      if (!choice || (choice.name !== "pose" && now - s.nextDue > now - choice.nextDue)) choice = s;
    }
    if (!choice) return;
    if (due > 1) stats.deferredRuns += due - 1;
    choice.lastFrameId = frameId;
    pending = choice;
    pendingTimer = setTimeout(runPending, 0);
  }

  function runPending(): void {
    const slot = pending;
    pending = undefined;
    pendingTimer = undefined;
    // Re-check: the model may have been switched off after this run was queued.
    if (!slot || !running || !slot.loaded || !slot.opts.enabled || !video) return;
    const W = video.videoWidth;
    const H = video.videoHeight;
    if (!(W > 0 && H > 0)) return;
    stats.videoWidth = W;
    stats.videoHeight = H;

    const t0 = performance.now();
    // MediaPipe needs strictly increasing timestamps per task.
    const mpTs = Math.max(t0, slot.lastMpTs + 1);
    slot.lastMpTs = mpTs;
    const ts = performance.timeOrigin + t0;
    const period = 1000 / Math.max(0.1, slot.opts.hz);
    slot.nextDue = t0 - slot.nextDue > period ? t0 + period : slot.nextDue + period;

    try {
      slot.loaded.run(video, mpTs, (r) => {
        // Our own processing must not count as a model failure.
        try {
          deliver(slot.name, r, ts, W, H);
        } catch (err) {
          slot.stats.error = `processing: ${errorText(err)}`;
          console.error(`[perception] processing ${slot.name} result failed:`, err);
        }
      });
      slot.consecutiveErrors = 0;
    } catch (err) {
      slot.stats.errors++;
      slot.stats.error = errorText(err);
      if (++slot.consecutiveErrors >= MAX_CONSECUTIVE_ERRORS) {
        console.error(`[perception] ${slot.name} failed ${MAX_CONSECUTIVE_ERRORS} times in a row; switching it off`, err);
        slot.stats.status = "failed";
        slot.loaded.close();
        slot.loaded = undefined;
        // Without pose nobody can be seen: say so first, then empty the scene.
        if (slot.name === "pose") core.declareStalled(epochNow());
      }
      return;
    }
    const ms = performance.now() - t0;
    const st = slot.stats;
    st.runs++;
    st.lastMs = ms;
    st.avgMs = st.runs === 1 ? ms : st.avgMs + 0.1 * (ms - st.avgMs);
    slot.windowRuns++;
    slot.windowMs += ms;
    if (ms > slot.windowMax) slot.windowMax = ms;
    if (st.maxMs < ms) st.maxMs = ms;

    if (debugListeners.length) {
      debug.imageWidth = W;
      debug.imageHeight = H;
      dispatch(debugListeners, debug);
    }
  }

  function deliver(name: TaskName, r: AnyResult, ts: number, W: number, H: number): void {
    if (name === "pose") {
      const res = r as PoseLandmarkerResult;
      poseFrame.ts = ts;
      poseFrame.imageWidth = W;
      poseFrame.imageHeight = H;
      poseFrame.poses = res.landmarks;
      if (videoSub.state !== "ok") setVideoStatus("ok");
      core.ingestPose(poseFrame);
      debug.poses = res.landmarks;
      debug.poseTs = ts;
      stats.people = core.count;
      stats.stalled = core.stalled;
    } else if (name === "gestures") {
      const res = r as GestureRecognizerResult;
      gestureFrame.ts = ts;
      gestureFrame.imageWidth = W;
      gestureFrame.imageHeight = H;
      gestureFrame.hands = res.landmarks;
      gestureFrame.gestures = res.gestures;
      core.ingestGestures(gestureFrame);
      debug.hands = res.landmarks;
      debug.handGestures = res.gestures;
      debug.handsTs = ts;
    } else {
      const res = r as FaceLandmarkerResult;
      faceFrame.ts = ts;
      faceFrame.imageWidth = W;
      faceFrame.imageHeight = H;
      faceFrame.faces = res.faceLandmarks;
      core.ingestFaces(faceFrame);
      debug.faces = res.faceLandmarks;
      debug.facesTs = ts;
    }
  }

  function tick(): void {
    const now = epochNow();
    const wasStalled = core.stalled;
    core.tick(now);
    // Pose is loaded but no result has ever arrived (camera never delivered a frame).
    if (videoSub.state === "starting" && slots.pose.loaded && performance.now() - poseReadyAt > core.cfg.events.watchdogMs) {
      setVideoStatus("stalled", stallNote());
    }
    if (!wasStalled && core.stalled) {
      // Results stopped: forget stale overlays too.
      debug.poses = EMPTY;
      debug.hands = EMPTY;
      debug.faces = EMPTY;
      if (debugListeners.length) dispatch(debugListeners, debug);
    }
    stats.stalls = core.stallCount;
    stats.stalled = core.stalled;
    stats.people = core.count;

    const t = performance.now();
    const elapsed = t - windowStart;
    if (elapsed >= 1000) {
      const s = elapsed / 1000;
      let totalMs = 0;
      for (const name of TASK_NAMES) {
        const slot = slots[name];
        slot.stats.rateHz = slot.windowRuns / s;
        slot.stats.maxMs = slot.windowMax;
        totalMs += slot.windowMs;
        slot.windowRuns = 0;
        slot.windowMs = 0;
        slot.windowMax = 0;
      }
      stats.inferenceMsPerSecond = totalMs / s;
      const frames = clock ? clock.totalFrames() : Number.NaN;
      stats.sourceFps = Number.isFinite(frames) && Number.isFinite(windowFrames0) ? (frames - windowFrames0) / s : 0;
      windowFrames0 = frames;
      const dropped = clock ? clock.droppedFrames() : Number.NaN;
      if (Number.isFinite(dropped)) {
        if (Number.isNaN(dropped0)) dropped0 = dropped;
        stats.droppedFrames = dropped - dropped0;
      }
      windowStart = t;
    }
  }

  // -------------------------------------------------------------------------------------
  // Public API
  // -------------------------------------------------------------------------------------

  async function start(): Promise<void> {
    if (running || disposed) return;
    running = true;
    stats.running = true;
    const audioStart = audioOpts.enabled ? startAudio(audioStream) : Promise.resolve();
    let videoError: unknown;
    try {
      if (video) await startVideo(video);
    } catch (err) {
      videoError = err;
    }
    await audioStart;
    if (videoError !== undefined) throw videoError;
  }

  async function startVideo(v: HTMLVideoElement): Promise<void> {
    setVideoStatus("starting", slots.pose.loaded ? "waiting for pose results" : "loading models");
    try {
      await videoReady(v);
    } catch (err) {
      setVideoStatus("off", `camera produced no frames: ${errorText(err)}`);
      if (!audio?.stats.running) {
        running = false;
        stats.running = false;
      }
      throw err;
    }
    if (!running) return;
    stats.videoWidth = v.videoWidth;
    stats.videoHeight = v.videoHeight;
    clock!.start();
    windowStart = performance.now();
    windowFrames0 = clock!.totalFrames();
    lastFrameAdvance = windowStart;
    if (slots.pose.loaded) poseReadyAt = windowStart;
    if (!slots.pose.opts.enabled) setVideoStatus("off", "pose detection switched off");
    for (const name of TASK_NAMES) {
      const s = slots[name];
      s.nextDue = 0;
      s.lastFrameId = Number.NaN;
      if (s.loaded && s.opts.enabled) s.stats.status = "ready";
    }
    rafHandle = requestAnimationFrame(pump);
    tickHandle = setInterval(tick, tickMs);
    // Pose first (it drives everything); the others load in the background.
    const posePromise = ensureLoaded(slots.pose);
    void ensureLoaded(slots.gestures);
    void ensureLoaded(slots.faces);
    await posePromise;
  }

  /** The stream that carries the microphone track, if any. */
  function micStream(given?: MediaStream): MediaStream | undefined {
    const candidates = [given, audioStream, options.source, video?.srcObject];
    for (const c of candidates) {
      if (c && typeof (c as MediaStream).getAudioTracks === "function" && (c as MediaStream).getAudioTracks().length > 0) return c as MediaStream;
    }
    return undefined;
  }

  async function startAudio(given?: MediaStream): Promise<void> {
    const stream = micStream(given);
    if (given) audioStream = given;
    if (!stream) {
      audioSub = { state: "off", note: "no microphone track (pass a stream with audio)" };
      emitStatus();
      return;
    }
    audio ??= createAudioPipeline(audioOpts, urls, {
      onEvent: (e) => dispatch(eventListeners, e),
      onSound: (s, ts) => {
        core.setSound(s);
        // With the camera publishing, the sound rides along with the people; otherwise
        // publish at the pose cadence ourselves (and at once when sound goes away).
        if (videoSub.state !== "ok" && (s === undefined || ts - lastAudioPublish >= 1000 / slots.pose.opts.hz)) {
          lastAudioPublish = ts;
          core.publishNow(ts);
        }
      },
      onSubStatus: (sub) => {
        audioSub = sub;
        emitStatus();
      },
    });
    stats.audio = audio.stats;
    await audio.start(stream);
  }

  function stop(): void {
    if (!running) return;
    running = false;
    stats.running = false;
    cancelAnimationFrame(rafHandle);
    if (tickHandle !== undefined) clearInterval(tickHandle);
    tickHandle = undefined;
    if (pendingTimer !== undefined) clearTimeout(pendingTimer);
    pendingTimer = undefined;
    pending = undefined;
    clock?.stop();
    // Report "off" for both sides first (one status change), then empty the scene.
    if (video) setVideoStatus("off", "stopped", false);
    if (audio?.stats.running) audio.stop("stopped"); // releases the microphone; emits the status
    else emitStatus();
    core.setSound(undefined);
    core.reset(epochNow());
    stats.people = 0;
    stats.stalled = true;
    debug.poses = EMPTY;
    debug.hands = EMPTY;
    debug.faces = EMPTY;
    if (debugListeners.length) dispatch(debugListeners, debug);
  }

  function dispose(): void {
    stop();
    disposed = true;
    for (const name of TASK_NAMES) {
      const s = slots[name];
      s.loaded?.close();
      s.loaded = undefined;
      s.stats.status = "off";
    }
    audio?.dispose();
    if (src?.owned && video) {
      video.pause();
      video.srcObject = null;
      video.remove();
    }
  }

  async function setAudioEnabled(enabled: boolean, stream?: MediaStream): Promise<void> {
    audioOpts.enabled = enabled;
    if (stream) audioStream = stream;
    if (!enabled) {
      if (audio?.stats.running) audio.stop("switched off");
      else {
        audioSub = { state: "off", note: "not enabled" };
        emitStatus();
      }
      return;
    }
    if (running && !audio?.stats.running) await startAudio(stream);
  }

  function setTaskEnabled(task: TaskName, enabled: boolean): void {
    const s = slots[task];
    if (s.opts.enabled === enabled) return;
    s.opts.enabled = enabled;
    if (!enabled) {
      if (s.stats.status !== "failed") s.stats.status = "off";
      if (task === "pose" && running) {
        // Nobody can be seen without pose: say so, then empty the scene now.
        setVideoStatus("off", "pose detection switched off");
        core.reset(epochNow());
      }
      return;
    }
    if (task === "pose" && running) {
      setVideoStatus("starting", s.loaded ? "waiting for pose results" : "loading models");
      if (s.loaded) poseReadyAt = performance.now();
    }
    if (s.loaded) s.stats.status = "ready";
    else if (running) void ensureLoaded(s);
  }

  function setTaskRate(task: TaskName, hz: number): void {
    if (!(hz > 0)) return;
    const s = slots[task];
    s.opts.hz = hz;
    s.stats.targetHz = hz;
    s.nextDue = 0;
  }

  return {
    video,
    stats,
    get audioCore() {
      return audio?.core;
    },
    get sensorStatus() {
      return { camera: videoSub, microphone: audioSub };
    },
    setAudioEnabled,
    async setHeardEnabled(enabled: boolean) {
      audioOpts.heard.enabled = enabled;
      if (audio) await audio.setHeardEnabled(enabled);
    },
    speechAvailability: () => onDeviceSpeechAvailability(audioOpts.heard.lang),
    // Called straight from the click handler so Chrome sees the user gesture install() needs.
    installSpeechPack: () => installOnDeviceSpeech(audioOpts.heard.lang),
    get viewerState() {
      return core.viewerState;
    },
    core,
    start,
    stop,
    dispose,
    onViewerState: (cb) => subscribe(viewerListeners, cb),
    onEvent: (cb) => subscribe(eventListeners, cb),
    onDebug: (cb) => subscribe(debugListeners, cb),
    onArmEpisode: (cb) => subscribe(episodeListeners, cb),
    onStatus: (cb) => subscribe(statusListeners, cb),
    get status() {
      return status;
    },
    setTaskEnabled,
    setTaskRate,
    setCamera: (camera) => core.setCamera(camera),
  };
}
