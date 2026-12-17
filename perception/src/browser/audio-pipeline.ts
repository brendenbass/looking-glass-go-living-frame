/**
 * The microphone side: track -> AudioWorklet (level hops, sample capture) -> AudioCore, plus
 * the YAMNet classifier (Worker or main thread) and the optional on-device recogniser.
 *
 * Privacy: samples exist only in the worklet's hop buffers, a ~1 s rolling window in memory
 * and the copy handed to the classifier; nothing is stored or sent anywhere. Only the level,
 * the speaking flag, sound labels and (if explicitly enabled) short on-device text leave.
 */

import type { PerceptionEvent } from "../protocol";
import type { AudioOptions, ModelUrls } from "../config";
import { AudioCore, type SoundState } from "../core/audio/engine";
import { SampleRing } from "../core/audio/ring";
import type { SubStatus } from "../core/status";
import { AudioInput } from "./audio-input";
import { createClassifierHost, type ClassifierHost } from "./classifier";
import { installOnDeviceSpeech, onDeviceSpeechAvailability, OnDeviceRecognizer, type SpeechAvailability } from "./speech";
import type { HopMessage } from "./worklet";

export interface AudioStats {
  running: boolean;
  sampleRate: number;
  /** Level hops received per second (about 47 at 48 kHz). */
  hopsPerSecond: number;
  level: number;
  levelDb: number;
  floorDb: number;
  speaking: boolean;
  silent: boolean;
  classifier: {
    status: "off" | "loading" | "ready" | "failed";
    where: "worker" | "main" | "";
    /** Size of the YAMNet model file, bytes. */
    modelBytes: number;
    /** Inference time per window, ms (measured where it runs). */
    lastMs: number;
    avgMs: number;
    maxMs: number;
    /** Round trip including the hand-off to the Worker, ms. */
    lastRoundTripMs: number;
    runs: number;
    rateHz: number;
    /** Classifications skipped because the room was silent. */
    skippedSilent: number;
    errors: number;
    error: string;
  };
  heard: {
    status: "off" | "unsupported" | "needs-install" | "idle" | "listening" | "error";
    note: string;
  };
}

export interface AudioCallbacks {
  onEvent(e: PerceptionEvent): void;
  /** Latest sound state on every hop, or undefined when the microphone side is not running. */
  onSound(s: SoundState | undefined, ts: number): void;
  onSubStatus(s: SubStatus): void;
}

export interface AudioPipeline {
  readonly core: AudioCore;
  readonly stats: AudioStats;
  readonly sub: SubStatus;
  start(stream: MediaStream): Promise<void>;
  stop(note?: string): void;
  dispose(): void;
  setHeardEnabled(on: boolean): Promise<void>;
  /** Install Chrome's on-device language pack. Call from a click. */
  installSpeechPack(): Promise<boolean>;
  speechAvailability(): Promise<SpeechAvailability>;
}

const epochNow = (): number => performance.timeOrigin + performance.now();

export function createAudioPipeline(opts: AudioOptions, urls: ModelUrls, cb: AudioCallbacks): AudioPipeline {
  const core = new AudioCore(opts.core, { onEvent: (e) => cb.onEvent(e) });
  const input = new AudioInput();
  let ring: SampleRing | undefined;
  let track: MediaStreamTrack | undefined;
  let host: ClassifierHost | undefined;
  let hostLoading: Promise<void> | undefined;
  let recognizer: OnDeviceRecognizer | undefined;
  let timer: ReturnType<typeof setInterval> | undefined;
  let running = false;
  let inFlight = false;
  let firstHop = false;
  let hopsInWindow = 0;
  let runsInWindow = 0;
  let windowStart = 0;
  /** Epoch ms when start() was called (the first hop may take a moment: AudioContext start-up). */
  let startedAt = 0;
  const STARTUP_GRACE_MS = 3000;
  let sub: SubStatus = { state: "off", note: "not enabled" };

  const stats: AudioStats = {
    running: false,
    sampleRate: 0,
    hopsPerSecond: 0,
    level: 0,
    levelDb: -120,
    floorDb: Number.NaN,
    speaking: false,
    silent: true,
    classifier: {
      status: "off",
      where: "",
      modelBytes: 0,
      lastMs: 0,
      avgMs: 0,
      maxMs: 0,
      lastRoundTripMs: 0,
      runs: 0,
      rateHz: 0,
      skippedSilent: 0,
      errors: 0,
      error: "",
    },
    heard: { status: "off", note: "" },
  };

  function setSub(state: SubStatus["state"], note?: string): void {
    if (sub.state === state && sub.note === note) return;
    sub = note === undefined ? { state } : { state, note };
    cb.onSubStatus(sub);
  }

  /** Note shown while running: what the classifier is doing, if not simply ready. */
  function runningNote(): string | undefined {
    const c = stats.classifier;
    if (c.status === "loading") return "sound model loading";
    if (c.status === "failed") return `sound labels off: ${c.error}`;
    if (c.status === "off") return "level only";
    return undefined;
  }

  function ensureClassifier(): Promise<void> {
    if (!opts.classifier.enabled || host || hostLoading) return hostLoading ?? Promise.resolve();
    stats.classifier.status = "loading";
    stats.classifier.error = "";
    hostLoading = createClassifierHost(
      { wasmBase: urls.audioWasmBase, modelUrl: urls.yamnet, scoreThreshold: opts.classifier.scoreThreshold },
      opts.classifier.useWorker,
    ).then(
      (h) => {
        hostLoading = undefined;
        host = h; // kept across stop/start; closed by dispose()
        stats.classifier.status = "ready";
        stats.classifier.where = h.where;
        stats.classifier.modelBytes = h.modelBytes;
        core.classifierReady = true;
        input.setCapture(true);
        if (running && sub.state === "ok") setSub("ok", runningNote());
      },
      (err: unknown) => {
        hostLoading = undefined;
        stats.classifier.status = "failed";
        stats.classifier.error = err instanceof Error ? err.message : String(err);
        console.error("[perception] sound classifier failed to load:", err);
        if (running && sub.state === "ok") setSub("ok", runningNote());
      },
    );
    return hostLoading;
  }

  function onHop(m: HopMessage): void {
    if (!running) return;
    const ts = epochNow();
    if (m.samples && ring) ring.push(m.samples);
    core.ingestHop(ts, m.rms, m.peak, m.rmsVoice);
    hopsInWindow++;
    if (!firstHop || sub.state !== "ok") {
      firstHop = true;
      setSub("ok", runningNote());
    }
    stats.level = core.sound.level;
    stats.speaking = core.sound.speaking;
    cb.onSound(core.sound, ts);
    maybeClassify(ts, m.sampleRate);
  }

  function maybeClassify(ts: number, sampleRate: number): void {
    if (!host || inFlight || !ring) return;
    if (!core.wantsClassification(ts)) return;
    const n = Math.round((opts.classifier.windowMs / 1000) * sampleRate);
    if (ring.size < n * 0.5) return; // not enough audio yet
    core.markClassified(ts);
    inFlight = true;
    const samples = ring.latest(n);
    const t0 = performance.now();
    const h = host;
    h.classify(samples, sampleRate).then(
      (out) => {
        inFlight = false;
        if (!running || host !== h) return;
        const c = stats.classifier;
        c.runs++;
        runsInWindow++;
        c.lastMs = out.ms;
        c.avgMs = c.runs === 1 ? out.ms : c.avgMs + 0.1 * (out.ms - c.avgMs);
        if (out.ms > c.maxMs) c.maxMs = out.ms;
        c.lastRoundTripMs = performance.now() - t0;
        core.ingestClassification(ts, out.categories);
      },
      (err: unknown) => {
        inFlight = false;
        stats.classifier.errors++;
        stats.classifier.error = err instanceof Error ? err.message : String(err);
      },
    );
  }

  function tick(): void {
    if (!running) return;
    const now = epochNow();
    core.tick(now);
    const m = core.meter;
    stats.levelDb = m.db;
    stats.floorDb = m.floorDb;
    stats.silent = m.silent;
    stats.classifier.skippedSilent = core.skippedSilent;

    const waitingForFirst = core.lastHopTs === -Infinity;
    if (core.stalledAt(now) && (!waitingForFirst || now - startedAt > STARTUP_GRACE_MS)) {
      let note = waitingForFirst ? "no microphone audio since start" : `no microphone audio for ${core.cfg.stallMs / 1000} s`;
      if (input.contextState === "suspended") note = "audio paused by the browser until the page is clicked";
      else if (track?.readyState === "ended") note = "microphone track ended";
      else if (track?.muted) note = "microphone muted by the system";
      if (sub.state !== "stalled") cb.onSound(undefined, now);
      setSub("stalled", note);
      firstHop = false;
    }

    // Run the on-device recogniser only while it may hear something.
    if (recognizer && track) {
      const want = core.shouldListen(now);
      if (want && !recognizer.running) void recognizer.start(track);
      else if (!want && recognizer.running) recognizer.stop();
    }

    const t = performance.now();
    if (t - windowStart >= 1000) {
      const s = (t - windowStart) / 1000;
      stats.hopsPerSecond = hopsInWindow / s;
      stats.classifier.rateHz = runsInWindow / s;
      stats.classifier.maxMs = 0;
      hopsInWindow = 0;
      runsInWindow = 0;
      windowStart = t;
    }
  }

  async function start(stream: MediaStream): Promise<void> {
    if (running) return;
    const t = stream.getAudioTracks()[0];
    if (!t || t.readyState !== "live") {
      setSub("off", t ? "microphone track has ended (needs a new stream)" : "no microphone track in the source");
      return;
    }
    track = t;
    running = true;
    firstHop = false;
    stats.running = true;
    core.reset();
    core.classifierReady = !!host;
    startedAt = epochNow();
    setSub("starting", "opening the microphone");
    windowStart = performance.now();
    timer = setInterval(tick, 250);
    void ensureClassifier();
    try {
      await input.start(t, { hop: opts.hop, capture: !!host }, onHop);
    } catch (err) {
      stop(`could not start audio: ${err instanceof Error ? err.message : String(err)}`);
      return;
    }
    input.setCapture(!!host); // the classifier may have become ready while the input started
    stats.sampleRate = input.sampleRate;
    ring = new SampleRing(Math.ceil(input.sampleRate * Math.max(1, opts.classifier.windowMs / 1000 + 0.1)));
    if (opts.heard.enabled) await setHeardEnabled(true);
  }

  function stop(note = "stopped"): void {
    const was = running;
    running = false;
    stats.running = false;
    if (timer !== undefined) clearInterval(timer);
    timer = undefined;
    input.stop();
    recognizer?.stop();
    ring?.clear();
    inFlight = false;
    if (opts.releaseMicrophoneOnStop && track) track.stop(); // releases the device
    track = undefined;
    core.reset();
    stats.level = 0;
    stats.speaking = false;
    if (was) cb.onSound(undefined, epochNow());
    setSub("off", note);
  }

  async function setHeardEnabled(on: boolean): Promise<void> {
    opts.heard.enabled = on;
    core.heardEnabled = false;
    if (!on) {
      recognizer?.stop();
      recognizer = undefined;
      stats.heard = { status: "off", note: "" };
      return;
    }
    const availability = await onDeviceSpeechAvailability(opts.heard.lang);
    if (availability === "unsupported") {
      stats.heard = { status: "unsupported", note: "this browser cannot guarantee on-device recognition, so it stays off" };
      return;
    }
    if (availability !== "available") {
      stats.heard = {
        status: availability === "unavailable" ? "unsupported" : "needs-install",
        note: availability === "unavailable" ? `no on-device recognition for ${opts.heard.lang}` : "install the on-device language pack first",
      };
      return;
    }
    if (!opts.heard.enabled) return;
    recognizer ??= new OnDeviceRecognizer(opts.heard.lang, {
      onFinal: (text, confidence) => core.ingestTranscript(epochNow(), text, confidence),
      onState: (state, note) => {
        stats.heard = { status: state, note };
        if (state === "error") core.heardEnabled = false;
      },
    });
    core.heardEnabled = true;
    stats.heard = { status: "idle", note: "waiting for sound" };
  }

  return {
    core,
    stats,
    get sub() {
      return sub;
    },
    start,
    stop,
    dispose() {
      stop();
      host?.close();
      host = undefined;
      core.classifierReady = false;
      stats.classifier.status = "off";
    },
    setHeardEnabled,
    installSpeechPack: () => installOnDeviceSpeech(opts.heard.lang),
    speechAvailability: () => onDeviceSpeechAvailability(opts.heard.lang),
  };
}
