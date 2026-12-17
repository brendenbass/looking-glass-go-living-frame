/**
 * Kiosk mode (`?kiosk=1`): the page itself, full screen on the Looking Glass Go, is the hologram.
 * Nobody is at the keyboard (the laptop's lid may be shut), so:
 *
 * - No popup, ever. The library normally opens its own window for the hologram
 *   (`window.open`, after `window.getScreenDetails()`); in kiosk mode `window.open` is replaced
 *   before the library loads by a function that opens nothing and returns null (the library
 *   checks for null before every use of its popup), and `getScreenDetails` is removed so the
 *   library never asks for the Window Management permission (no prompt on the Go). The library
 *   still draws the interlaced (lenticular) picture into the page's own canvas, which is
 *   exactly what the Go needs when the inline view is "lenticular" (forced here).
 * - No panel, no toasts, no keys, no cursor, black page; the canvas sits at the window's
 *   top-left at exactly screenW x screenH CSS pixels (style.css, FrameApp.layout).
 * - The session starts by itself on load and again whenever it ends or fails to start (3 s apart,
 *   growing to 15 s); the library failing to load reloads the page after 30 s.
 * - WebGL context loss reloads the page after 3 s; a frame loop that stops while the page is
 *   visible is restarted; a frame callback that keeps throwing (30 errors in 10 s) reloads the
 *   page. Reloads are spaced out to at least a minute after three in five minutes.
 * - A screen wake lock is held while the page is visible and taken again when it comes back.
 * - Dialogs (alert, confirm, prompt) are swallowed and logged.
 * - Every 5 s a heartbeat (`POST /kiosk/heartbeat`, same origin) tells the launcher how things
 *   are (including what reading the camera costs and how long frames take to draw); where
 *   nothing answers it backs off quietly to once a minute.
 * - Sensors that should be on (`camera` / `mic` not 0) and are not are started again every 30 s.
 */

import type { FrameApp } from "./main";
import type { XrState } from "./lookingGlass";
import type { CameraState, MicState, SensorSource } from "./viewer/senses";
import { emptySummary } from "./stats";
import type { WaveSummary } from "./viewer/waveTally";

// ---------------------------------------------------------------------------------------------
// Pure parts (unit-tested)
// ---------------------------------------------------------------------------------------------

export interface WindowMeasure {
  innerWidth: number;
  innerHeight: number;
  devicePixelRatio: number;
  /** The canvas's drawing buffer. */
  canvasWidth: number;
  canvasHeight: number;
  /** The canvas's rectangle on screen, CSS pixels. */
  rect: { x: number; y: number; width: number; height: number };
}

/**
 * The picture is a correct hologram only when every canvas pixel lands on one panel pixel: the
 * window is exactly the Go's screen, at 1 device pixel per CSS pixel, and the canvas's drawing
 * buffer and its on-screen rectangle are both screenW x screenH at (0, 0).
 */
export function isPixelExact(m: WindowMeasure, screenW: number, screenH: number): boolean {
  return (
    m.innerWidth === screenW &&
    m.innerHeight === screenH &&
    m.devicePixelRatio === 1 &&
    m.canvasWidth === screenW &&
    m.canvasHeight === screenH &&
    m.rect.x === 0 &&
    m.rect.y === 0 &&
    m.rect.width === screenW &&
    m.rect.height === screenH
  );
}

/** The camera models, in the order perception schedules them (pose first). */
export const HEARTBEAT_TASKS = ["pose", "gestures", "faces"] as const;
export type HeartbeatTaskName = (typeof HEARTBEAT_TASKS)[number];

/**
 * The parts of perception's live stats (`PerceptionStats`, perception/src/browser/perception.ts)
 * the heartbeat reads; that object fits this shape as it is. Nothing here adds timing of its own.
 */
export interface SensesStatsLike {
  people: number;
  sourceFps: number;
  inferenceMsPerSecond: number;
  deferredRuns: number;
  tasks: { [name in HeartbeatTaskName]?: { status: string; delegate: string; targetHz: number; rateHz: number; avgMs: number; maxMs: number } };
}

/** The parts of a frame-time summary (`FrameSummary`, src/stats.ts) the heartbeat reads. */
export interface FrameSummaryLike {
  frames: number;
  avgFrameMs: number;
  p95FrameMs: number;
  worstFrameMs: number;
}

/** One camera model as the heartbeat carries it. */
export interface HeartbeatTask {
  /** "off", "loading", "ready" (running when due), "idle" (not needed now) or "failed". */
  status: string;
  /** Runs a second asked for. */
  targetHz: number;
  /** Runs a second achieved over the last second. */
  rateHz: number;
  /** Main-thread milliseconds per run: running average, and worst in the last second. */
  avgMs: number;
  maxMs: number;
}

/** What reading the camera costs (heartbeat field `senses`). */
export interface HeartbeatSenses {
  /** People currently tracked. */
  people: number;
  /** Camera frames a second as the page sees them. */
  sourceFps: number;
  /** Main-thread milliseconds spent in models, per second. */
  inferenceMsPerSecond: number;
  /** Runs that had to wait for a later frame because another model ran in that frame (total). */
  deferredRuns: number;
  /** What the models actually run on (the first loaded model's, in the order pose, gestures, faces). */
  delegate: "GPU" | "CPU" | "";
  tasks: { [name in HeartbeatTaskName]?: HeartbeatTask };
  /**
   * Raised arms and wave-backs since the page loaded (added 2026-11-28; `./frame status` prints a
   * line from it): `{ arms, waves, palms, held, last: { agoMs, swingSW, swings, shoulderPx,
   * counted, why, jitterPx, swingsAtHalf } | null, minPx, minSW, jitterPx }` (`minPx`, `minSW`:
   * the thresholds in use; `jitterPx`: the median jitter figure). See WaveSummary.
   */
  wave?: HeartbeatWave;
}

/** The heartbeat's `senses.wave`; the shape the launcher reads. */
export type HeartbeatWave = WaveSummary;

/** Drawn-frame times over the last 5 s (heartbeat field `frame`), ms. */
export interface HeartbeatFrame {
  avgMs: number;
  /** 95th percentile: one frame in twenty takes this long or longer. */
  p95Ms: number;
  worstMs: number;
}

/** Drawn-frame times in the heartbeat cover this long. */
export const HEARTBEAT_FRAME_WINDOW_MS = 5000;

export interface HeartbeatInput {
  at: number;
  fps: number;
  views: string;
  hologram: XrState;
  hologramError: string | null;
  window: WindowMeasure;
  screenW: number;
  screenH: number;
  camera: string;
  cameraError: string;
  mic: string;
  micError: string;
  cameraSource?: SensorSource;
  micSource?: SensorSource;
  builtIn?: boolean;
  director: string;
  cat: { entry: string; action: string; drawn: boolean };
  visible: boolean;
  /** Perception's stats while the camera is read, null when it is not; left out, the body has no `senses` field. */
  senses?: SensesStatsLike | null;
  /** Frame times over the last 5 s, null when none were drawn; left out, the body has no `frame` field. */
  frame?: FrameSummaryLike | null;
  /** Wave counts for `senses.wave`, carried only while `senses` is not null; left out, no `wave` field. */
  wave?: HeartbeatWave;
}

/**
 * The heartbeat's JSON body, version 1 (the launcher reads exactly these fields). `senses` and
 * `frame` were added on 2026-11-27 without a version change: a launcher that does not know them
 * ignores them.
 */
export interface HeartbeatBody {
  v: 1;
  at: number;
  kiosk: true;
  fps: number;
  views: string;
  hologram: XrState;
  hologramError: string | null;
  window: { innerWidth: number; innerHeight: number; devicePixelRatio: number; canvasWidth: number; canvasHeight: number; pixelExact: boolean };
  camera: string;
  cameraError: string;
  mic: string;
  micError: string;
  cameraSource?: SensorSource;
  micSource?: SensorSource;
  /** The page enforces selection of the built-in devices for a device source. */
  builtIn?: boolean;
  director: string;
  cat: { entry: string; action: string; drawn: boolean };
  visible: boolean;
  /** null: no camera reading in this page. */
  senses?: HeartbeatSenses | null;
  /** null: no frame drawn in the last 5 s. */
  frame?: HeartbeatFrame | null;
}

/** Rounded to 0.1, and 0 for anything that is not a finite number (so the body survives JSON). */
function r1(v: number): number {
  return Number.isFinite(v) ? Math.round(v * 10) / 10 : 0;
}

function whole(v: number): number {
  return Number.isFinite(v) ? Math.round(v) : 0;
}

/** Perception's stats as the heartbeat's `senses` object (null stays null), with `wave` when given. */
export function heartbeatSenses(s: SensesStatsLike | null, wave?: HeartbeatWave): HeartbeatSenses | null {
  if (!s) return null;
  const tasks: HeartbeatSenses["tasks"] = {};
  let delegate: HeartbeatSenses["delegate"] = "";
  for (const name of HEARTBEAT_TASKS) {
    const t = s.tasks[name];
    if (!t) continue;
    tasks[name] = { status: t.status, targetHz: r1(t.targetHz), rateHz: r1(t.rateHz), avgMs: r1(t.avgMs), maxMs: r1(t.maxMs) };
    if (delegate === "" && (t.delegate === "GPU" || t.delegate === "CPU")) delegate = t.delegate;
  }
  const out: HeartbeatSenses = {
    people: whole(s.people),
    sourceFps: r1(s.sourceFps),
    inferenceMsPerSecond: whole(s.inferenceMsPerSecond),
    deferredRuns: whole(s.deferredRuns),
    delegate,
    tasks,
  };
  if (wave) out.wave = wave;
  return out;
}

/** A frame-time summary as the heartbeat's `frame` object; null when it holds no frames. */
export function heartbeatFrame(f: FrameSummaryLike | null): HeartbeatFrame | null {
  if (!f || !(f.frames > 0)) return null;
  return { avgMs: r1(f.avgFrameMs), p95Ms: r1(f.p95FrameMs), worstMs: r1(f.worstFrameMs) };
}

export function heartbeatBody(i: HeartbeatInput): HeartbeatBody {
  const w = i.window;
  const body: HeartbeatBody = {
    v: 1,
    at: Math.round(i.at),
    kiosk: true,
    fps: Math.round(i.fps * 10) / 10,
    views: i.views,
    hologram: i.hologram,
    hologramError: i.hologramError,
    window: {
      innerWidth: w.innerWidth,
      innerHeight: w.innerHeight,
      devicePixelRatio: w.devicePixelRatio,
      canvasWidth: w.canvasWidth,
      canvasHeight: w.canvasHeight,
      pixelExact: isPixelExact(w, i.screenW, i.screenH),
    },
    camera: i.camera,
    cameraError: i.cameraError,
    mic: i.mic,
    micError: i.micError,
    director: i.director,
    cat: { entry: i.cat.entry, action: i.cat.action, drawn: i.cat.drawn },
    visible: i.visible,
  };
  if (i.cameraSource !== undefined) body.cameraSource = i.cameraSource;
  if (i.micSource !== undefined) body.micSource = i.micSource;
  if (i.builtIn !== undefined) body.builtIn = i.builtIn;
  if (i.senses !== undefined) body.senses = heartbeatSenses(i.senses, i.wave);
  if (i.frame !== undefined) body.frame = heartbeatFrame(i.frame);
  return body;
}

/** The camera's state for the heartbeat: a running camera whose frames stopped reads "stalled". */
export function heartbeatCameraState(camera: CameraState, cameraSide: "off" | "starting" | "ok" | "stalled"): string {
  return camera === "running" && cameraSide === "stalled" ? "stalled" : camera;
}

export function heartbeatMicState(mic: MicState): string {
  return mic;
}

export const HEARTBEAT_MS = 5000;
export const HEARTBEAT_MAX_MS = 60000;
const HEARTBEAT_TIMEOUT_MS = 4000;

type Timer = ReturnType<typeof setTimeout>;

export interface HeartbeatDeps {
  fetch(url: string, init: RequestInit): Promise<Response>;
  setTimeout(fn: () => void, ms: number): Timer;
  clearTimeout(t: Timer): void;
  /** One line for the console; called at most once per change between reaching and not reaching the endpoint. */
  log(message: string): void;
}

/**
 * Posts the heartbeat every 5 s. Where the endpoint is missing (the plain dev server) or the
 * launcher is down, it backs off (10 s, 20 s, 40 s, then every 60 s) and logs one line, not one
 * per attempt; the first answer that works brings it back to every 5 s.
 */
export class HeartbeatSender {
  sent = 0;
  failures = 0;
  lastStatus: number | null = null;
  lastBody: HeartbeatBody | null = null;
  private timer: Timer | null = null;
  private running = false;
  private complained = false;

  constructor(
    private readonly url: string,
    private readonly body: () => HeartbeatBody,
    private readonly deps: HeartbeatDeps,
  ) {}

  /** Wait before the next beat, from the failures in a row so far. */
  static delayAfter(failures: number): number {
    return failures === 0 ? HEARTBEAT_MS : Math.min(HEARTBEAT_MAX_MS, HEARTBEAT_MS * 2 ** failures);
  }

  start(): void {
    if (this.running) return;
    this.running = true;
    void this.beat();
  }

  stop(): void {
    this.running = false;
    if (this.timer !== null) this.deps.clearTimeout(this.timer);
    this.timer = null;
  }

  /** Sends one beat now (also used by start()). Resolves when it has been answered or has failed. */
  async beat(): Promise<void> {
    if (this.timer !== null) this.deps.clearTimeout(this.timer);
    this.timer = null;
    let body: HeartbeatBody;
    try {
      body = this.body();
    } catch (err) {
      this.deps.log(`[kiosk] heartbeat skipped: ${err instanceof Error ? err.message : String(err)}`);
      this.schedule();
      return;
    }
    this.lastBody = body;
    const abort = new AbortController();
    const t = this.deps.setTimeout(() => abort.abort(), HEARTBEAT_TIMEOUT_MS);
    try {
      const res = await this.deps.fetch(this.url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
        cache: "no-store",
        signal: abort.signal,
      });
      this.lastStatus = res.status;
      if (res.ok) this.succeeded();
      else this.failed(`HTTP ${res.status}`);
    } catch (err) {
      this.lastStatus = null;
      this.failed(abort.signal.aborted ? "no answer" : err instanceof Error ? err.message : String(err));
    } finally {
      this.deps.clearTimeout(t);
    }
    this.schedule();
  }

  private succeeded(): void {
    this.sent++;
    if (this.complained) this.deps.log("[kiosk] heartbeat reaches the launcher again");
    this.complained = false;
    this.failures = 0;
  }

  private failed(why: string): void {
    this.failures++;
    if (!this.complained) this.deps.log(`[kiosk] no heartbeat endpoint at ${this.url} (${why}); trying again quietly, at most once a minute`);
    this.complained = true;
  }

  private schedule(): void {
    if (!this.running) return;
    this.timer = this.deps.setTimeout(() => void this.beat(), HeartbeatSender.delayAfter(this.failures));
  }
}

// ---------------------------------------------------------------------------------------------
// Browser parts
// ---------------------------------------------------------------------------------------------

export interface KioskGuards {
  /** Calls to window.open that were refused (the library's popup attempts). */
  popupsBlocked: number;
  /** "hidden": getScreenDetails removed; "refused": it could not be removed and now always refuses; "absent": the browser has none. */
  screenDetails: "hidden" | "refused" | "absent";
  dialogsSuppressed: number;
}

/**
 * Installed before the Looking Glass library loads. Makes certain no popup can open and no
 * Window Management prompt can appear, and swallows blocking dialogs.
 */
export function installKioskGuards(win: Window = window): KioskGuards {
  const guards: KioskGuards = { popupsBlocked: 0, screenDetails: "absent", dialogsSuppressed: 0 };
  const blockedOpen = (): Window | null => {
    guards.popupsBlocked++;
    console.warn("[kiosk] refused a window.open: kiosk mode never opens a popup (the hologram is this page)");
    return null;
  };
  Object.defineProperty(win, "open", { value: blockedOpen, writable: false, configurable: false });

  if ("getScreenDetails" in win) {
    for (let o: object | null = win; o; o = Object.getPrototypeOf(o) as object | null) {
      if (Object.prototype.hasOwnProperty.call(o, "getScreenDetails")) {
        try {
          delete (o as { getScreenDetails?: unknown }).getScreenDetails;
        } catch {
          // not configurable; handled below
        }
      }
    }
    if ("getScreenDetails" in win) {
      Object.defineProperty(win, "getScreenDetails", {
        value: () => Promise.reject(new DOMException("kiosk mode does not place windows", "NotAllowedError")),
        writable: false,
        configurable: true,
      });
      guards.screenDetails = "refused";
    } else {
      guards.screenDetails = "hidden";
    }
  }

  const swallow = (name: "alert" | "confirm" | "prompt", result: unknown) => (message?: unknown): unknown => {
    guards.dialogsSuppressed++;
    console.warn(`[kiosk] suppressed ${name}(${String(message ?? "").slice(0, 120)})`);
    return result;
  };
  Object.defineProperty(win, "alert", { value: swallow("alert", undefined), writable: false, configurable: true });
  Object.defineProperty(win, "confirm", { value: swallow("confirm", false), writable: false, configurable: true });
  Object.defineProperty(win, "prompt", { value: swallow("prompt", null), writable: false, configurable: true });
  return guards;
}

export function measureWindow(canvas: HTMLCanvasElement): WindowMeasure {
  const r = canvas.getBoundingClientRect();
  return {
    innerWidth: window.innerWidth,
    innerHeight: window.innerHeight,
    devicePixelRatio: window.devicePixelRatio,
    canvasWidth: canvas.width,
    canvasHeight: canvas.height,
    rect: { x: r.x, y: r.y, width: r.width, height: r.height },
  };
}

const ENTER_RETRY_MS = 3000;
const ENTER_RETRY_MAX_MS = 15000;
const LIBRARY_RELOAD_MS = 30000;
const CONTEXT_LOST_RELOAD_MS = 3000;
const FRAME_STALL_MS = 10000;
const FRAME_ERROR_WINDOW_MS = 10000;
const FRAME_ERROR_LIMIT = 30;
const SENSOR_RETRY_MS = 30000;
const WAKE_LOCK_RETRY_MS = 10000;
const RELOAD_HISTORY_KEY = "living-frame-kiosk-reloads";

/** Live kiosk status, on window.__frame.kiosk. */
export interface KioskStatus {
  guards: KioskGuards;
  sessionsStarted: number;
  enterAttempts: number;
  enterFailures: number;
  lastEnterError: string | null;
  nextEnterInMs: number;
  wakeLock: "held" | "released" | "unsupported" | "failed";
  wakeLockError: string | null;
  pixelExact: boolean;
  window: WindowMeasure | null;
  loopRestarts: number;
  frameErrors: number;
  lastFrameError: string | null;
  uncaughtErrors: number;
  lastUncaughtError: string | null;
  reloadScheduled: string | null;
  heartbeat: { url: string; sent: number; failures: number; lastStatus: number | null; lastBody: HeartbeatBody | null };
}

export class KioskController {
  readonly status: KioskStatus;
  private readonly heartbeat: HeartbeatSender;
  private entering = false;
  private wasPresenting = false;
  private nextEnterAt = 0;
  private libraryReloadAt = 0;
  private lastLoopRestart = 0;
  private lastSensorTry = 0;
  private lastWakeTry = -Infinity;
  private sentinel: WakeLockSentinel | null = null;
  private frameErrorTimes: number[] = [];
  private seenErrors = new Set<string>();
  private reloadTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly frameSummary = emptySummary();

  constructor(
    private readonly app: FrameApp,
    guards: KioskGuards,
  ) {
    const url = new URL("/kiosk/heartbeat", location.href).href;
    this.heartbeat = new HeartbeatSender(url, () => this.body(), {
      fetch: (u, init) => fetch(u, init),
      setTimeout: (fn, ms) => setTimeout(fn, ms),
      clearTimeout: (t) => clearTimeout(t),
      log: (m) => console.info(m),
    });
    this.status = {
      guards,
      sessionsStarted: 0,
      enterAttempts: 0,
      enterFailures: 0,
      lastEnterError: null,
      nextEnterInMs: 0,
      wakeLock: "released",
      wakeLockError: null,
      pixelExact: false,
      window: null,
      loopRestarts: 0,
      frameErrors: 0,
      lastFrameError: null,
      uncaughtErrors: 0,
      lastUncaughtError: null,
      reloadScheduled: null,
      heartbeat: { url, sent: 0, failures: 0, lastStatus: null, lastBody: null },
    };
  }

  start(): void {
    const app = this.app;
    if (app.config.lookingGlass.inline !== "lenticular") app.lg.setInlineView("lenticular");
    window.addEventListener("error", (e) => this.uncaught(e.error ?? e.message));
    window.addEventListener("unhandledrejection", (e) => {
      // The Looking Glass wrapper marks the library's own expected rejections handled first.
      if (!e.defaultPrevented) this.uncaught(e.reason);
    });
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState === "visible") void this.takeWakeLock();
    });
    void this.takeWakeLock();
    this.heartbeat.start();
    // LivingFrame.start() has just asked for the sensors; the first re-check is 30 s from now.
    this.lastSensorTry = performance.now();
    setInterval(() => this.tick(), 1000);
    this.tick();
  }

  /** WebGL context loss: the session cannot continue; reload shortly. */
  onContextLost(): void {
    this.scheduleReload("the WebGL context was lost", CONTEXT_LOST_RELOAD_MS);
  }

  /** An exception from the frame callback (caught there so the loop keeps running). */
  onFrameError(err: unknown): void {
    const now = performance.now();
    this.status.frameErrors++;
    this.status.lastFrameError = describe(err);
    this.frameErrorTimes.push(now);
    while (this.frameErrorTimes.length && now - this.frameErrorTimes[0]! > FRAME_ERROR_WINDOW_MS) this.frameErrorTimes.shift();
    this.logOnce("[kiosk] frame error", err);
    if (this.frameErrorTimes.length >= FRAME_ERROR_LIMIT) this.scheduleReload(`the frame loop threw ${FRAME_ERROR_LIMIT} times in ${FRAME_ERROR_WINDOW_MS / 1000} s`, 2000);
  }

  private uncaught(err: unknown): void {
    this.status.uncaughtErrors++;
    this.status.lastUncaughtError = describe(err);
    this.logOnce("[kiosk] uncaught error", err);
  }

  private logOnce(prefix: string, err: unknown): void {
    const text = describe(err);
    if (this.seenErrors.has(text)) return;
    if (this.seenErrors.size < 50) this.seenErrors.add(text);
    console.error(`${prefix}: ${text}`, err);
  }

  private tick(): void {
    const app = this.app;
    const now = performance.now();
    this.watchSession(now);
    this.watchFrames(now);
    this.watchSensors(now);
    if (!this.sentinel && document.visibilityState === "visible" && now - this.lastWakeTry > WAKE_LOCK_RETRY_MS) void this.takeWakeLock();
    // Keep the canvas at the calibration's size (Bridge may answer after start).
    const canvas = app.renderer.domElement;
    const w = app.lg.status.screenW;
    const h = app.lg.status.screenH;
    if (canvas.style.width !== `${w}px` || canvas.style.height !== `${h}px`) app.layout();
    const m = measureWindow(canvas);
    const exact = isPixelExact(m, w, h);
    if (exact !== this.status.pixelExact || this.status.window === null) {
      if (!exact) console.warn(`[kiosk] not pixel exact, so the picture is not a correct hologram: window ${m.innerWidth}x${m.innerHeight} at ${m.devicePixelRatio}x, canvas ${m.canvasWidth}x${m.canvasHeight} shown at ${m.rect.x},${m.rect.y} ${m.rect.width}x${m.rect.height}; the Go needs ${w}x${h} at 1x at 0,0`);
      else console.info(`[kiosk] pixel exact: ${w}x${h} at 1x`);
    }
    this.status.pixelExact = exact;
    this.status.window = m;
    const hb = this.status.heartbeat;
    hb.sent = this.heartbeat.sent;
    hb.failures = this.heartbeat.failures;
    hb.lastStatus = this.heartbeat.lastStatus;
    hb.lastBody = this.heartbeat.lastBody;
  }

  private watchSession(now: number): void {
    const lg = this.app.lg;
    const s = lg.status;
    this.status.nextEnterInMs = Math.max(0, this.nextEnterAt - now);
    if (this.app.state.contextLost) return;
    if (s.xr === "unavailable") {
      if (this.libraryReloadAt === 0) {
        this.libraryReloadAt = now + LIBRARY_RELOAD_MS;
        console.error(`[kiosk] the hologram cannot start (${s.libraryError ?? "WebXR unavailable"}); reloading in ${LIBRARY_RELOAD_MS / 1000} s`);
      } else if (now >= this.libraryReloadAt) {
        this.scheduleReload(`the Looking Glass library is unavailable (${s.libraryError ?? "no WebXR"})`, 0);
      }
      return;
    }
    if (lg.presenting) {
      this.wasPresenting = true;
      return;
    }
    if (this.wasPresenting) {
      this.wasPresenting = false;
      this.nextEnterAt = now + ENTER_RETRY_MS;
      console.warn(`[kiosk] the hologram session ended; entering again in ${ENTER_RETRY_MS / 1000} s`);
    }
    if (this.entering || s.xr === "starting" || now < this.nextEnterAt) return;
    this.entering = true;
    this.status.enterAttempts++;
    void lg.enter().finally(() => {
      this.entering = false;
      if (lg.presenting) {
        this.status.sessionsStarted++;
        this.status.enterFailures = 0;
        this.status.lastEnterError = null;
        console.info(`[kiosk] hologram session started (${this.status.sessionsStarted} so far)`);
        return;
      }
      this.status.enterFailures++;
      const error = lg.status.xrError ?? "the session did not start";
      if (error !== this.status.lastEnterError) console.error(`[kiosk] could not start the hologram session: ${error}; trying again`);
      this.status.lastEnterError = error;
      this.nextEnterAt = performance.now() + Math.min(ENTER_RETRY_MAX_MS, ENTER_RETRY_MS * this.status.enterFailures);
    });
  }

  private watchFrames(now: number): void {
    if (document.visibilityState !== "visible") return;
    const last = this.app.lastFrameAt;
    if (last <= 0 || now - last < FRAME_STALL_MS || now - this.lastLoopRestart < FRAME_STALL_MS) return;
    this.lastLoopRestart = now;
    this.status.loopRestarts++;
    console.warn(`[kiosk] no frame for ${((now - last) / 1000).toFixed(0)} s while visible; restarting the frame loop`);
    this.app.restartFrameLoop();
  }

  private watchSensors(now: number): void {
    if (now - this.lastSensorTry < SENSOR_RETRY_MS) return;
    this.lastSensorTry = now;
    const c = this.app.config;
    const living = this.app.living;
    const senses = living.senses;
    if (c.camera.autoStart && !senses.cameraRunning && senses.camera !== "requesting" && !living.simulator.enabled) void living.startCamera();
    if (c.microphone.autoStart && !senses.micOn) void living.startMicrophone();
  }

  private async takeWakeLock(): Promise<void> {
    this.lastWakeTry = performance.now();
    const wl = (navigator as Navigator & { wakeLock?: WakeLock }).wakeLock;
    if (!wl) {
      this.status.wakeLock = "unsupported";
      return;
    }
    if (this.sentinel || document.visibilityState !== "visible") return;
    try {
      const s = await wl.request("screen");
      this.sentinel = s;
      this.status.wakeLock = "held";
      this.status.wakeLockError = null;
      s.addEventListener("release", () => {
        if (this.sentinel === s) this.sentinel = null;
        this.status.wakeLock = "released";
      });
    } catch (err) {
      this.status.wakeLock = "failed";
      if (this.status.wakeLockError !== describe(err)) console.warn(`[kiosk] screen wake lock refused: ${describe(err)}`);
      this.status.wakeLockError = describe(err);
    }
  }

  /** Reloads after `delayMs`, but no more than three times in five minutes (then at most once a minute). */
  private scheduleReload(reason: string, delayMs: number): void {
    if (this.reloadTimer !== null) return;
    let history: number[] = [];
    try {
      history = (JSON.parse(sessionStorage.getItem(RELOAD_HISTORY_KEY) ?? "[]") as number[]).filter((t) => Date.now() - t < 5 * 60_000);
    } catch {
      history = [];
    }
    const delay = history.length >= 3 ? Math.max(delayMs, 60_000) : delayMs;
    this.status.reloadScheduled = `${reason}; reloading in ${(delay / 1000).toFixed(0)} s`;
    console.error(`[kiosk] ${this.status.reloadScheduled}`);
    this.reloadTimer = setTimeout(() => {
      try {
        sessionStorage.setItem(RELOAD_HISTORY_KEY, JSON.stringify([...history, Date.now()]));
      } catch {
        // storage unavailable: reload anyway
      }
      location.reload();
    }, delay);
  }

  private body(): HeartbeatBody {
    const app = this.app;
    const senses = app.living.senses;
    const where = app.cat.where();
    // Camera reading: perception's own live stats, only while it has a picture to read (an
    // instance for the microphone alone has no video and reports null).
    const p = senses.perception;
    const reading = p && p.video ? p.stats : null;
    // Drawn-frame times over the last 5 s, from the render loop's own record (FrameStats, the
    // same percentile code the benchmark uses).
    const frames = app.frameStats.summarize(performance.now() - HEARTBEAT_FRAME_WINDOW_MS, this.frameSummary);
    return heartbeatBody({
      at: Date.now(),
      fps: app.stats.avgFps,
      views: app.state.views,
      hologram: app.lg.status.xr,
      hologramError: app.state.contextLost ? "WebGL context lost; reloading" : app.lg.status.xrError,
      window: measureWindow(app.renderer.domElement),
      screenW: app.lg.status.screenW,
      screenH: app.lg.status.screenH,
      camera: heartbeatCameraState(senses.camera, app.living.cameraStatus.state),
      cameraError: senses.cameraError,
      mic: heartbeatMicState(senses.mic),
      micError: senses.micError,
      cameraSource: senses.cameraSource,
      micSource: senses.micSource,
      builtIn: app.config.camera.builtIn === true && app.config.microphone.builtIn === true,
      director: app.living.director?.state ?? "switched off",
      cat: { entry: app.cat.entryId, action: app.cat.instance ? app.cat.currentAction() : "", drawn: where?.drawn ?? false },
      visible: document.visibilityState === "visible",
      senses: reading,
      frame: frames,
      // With the thresholds the running detector really uses (the library's defaults, or ?waveMinPx= / ?waveMinSW=).
      ...(p ? { wave: app.living.waveTally.summary(performance.now(), p.core.cfg.wave) } : {}),
    });
  }
}

function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  if (typeof err === "string") return err;
  try {
    return JSON.stringify(err) ?? String(err);
  } catch {
    return String(err);
  }
}
