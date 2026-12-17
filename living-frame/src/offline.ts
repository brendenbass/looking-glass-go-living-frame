/**
 * Offline mode (`?offline=1`): the page as the loop maker (`../../loops/make-loop.mjs`) uses it.
 *
 * The loop maker opens this page in its own headless Chrome and drives it through
 * `window.__frame.offline` (the `api` below). Nothing here runs without `?offline=1`.
 *
 * - **Its own clock.** The animation loop draws nothing by itself. The tool moves the scene with
 *   `step()`: the director-side logic (`living.update`) at the frame's scene time, then the cat in
 *   the bench's fixed steps (SIM_DT, 1/60 s) up to the frame's step count. Wall-clock time and
 *   animation-frame timing never reach the scene. The cat's random numbers come from the bench's
 *   fixed seed (SEED), so the same calls give the same frames.
 * - **The room's slow drifts are held.** The key light's sway (73 s) and the interior's brightness
 *   drift (97 s and 41 s) are image-retention guards on a clock far longer than a loop; they are
 *   drawn at their t = 0 values (the key light exactly at the bench's direction), so they cannot
 *   jump at the loop's seam.
 * - **The same picture as live.** `capture()` waits for the next frame of the Looking Glass session,
 *   draws the scene through the page's one renderer exactly as the live page does (three's WebXR
 *   array camera, each view's camera and projection from the library's own
 *   `LookingGlassXRDevice.onFrameStart`), lets the library run its interlace pass, and then, in a
 *   microtask in the same task, reads the library's quilt framebuffer (view 0 at the bottom left)
 *   and the page canvas (the library's inline view: the interlaced picture for "lenticular") with
 *   `readPixels`, and posts the raw bytes to the tool's collector.
 * - **Bridge is never contacted.** Before the library loads, `blockBridgeSocket` turns the
 *   library's socket to Looking Glass Bridge (ws://localhost:11222) into one that fails at once;
 *   the calibration is this Go's saved file (`?offline=1` forces `calibration=saved`).
 * - **The weather hologram** (`weather=1`, src/scene/weather.ts) follows the scene time `step()`
 *   is given (`frameMs`); `ready()` waits until it is built; `setWeatherShown` hides it for the
 *   loop maker's parallax check.
 * - **The tap** (weather show, step 2): `step({ play: "tap" })` plays ember's offline-only gesture
 *   (`OFFLINE_EXTRA_ACTIONS`, not in the contract, so the living layer and the director never
 *   see it); `button=1` shows the button it presses (src/scene/tapButton.ts).
 * - **The show** (weather show, step 3): `setShow` gives the cat its show home and doze rhythm
 *   (ember's `setShow`, outside the contract) and the hologram the script's timeline
 *   (src/scene/showTimeline.ts); the loop maker's timeline mode calls it once after `resetCat`.
 * - **The snow globe** (`scene=globe`, src/scene/snowGlobe.ts) follows the scene time like the
 *   weather hologram; `ready()` waits until it is built; the page takes the cat off the stage.
 *   **The nativity** (`scene=nativity`, src/scene/nativity.ts) likewise.
 * - **The live preview** (`preview=1`, src/preview.ts) plays this same scene flat in real time
 *   through these same calls; without it nothing here changes.
 * - No popup (the kiosk guards are installed), no panel, no keys, no camera, no microphone, no
 *   director.
 * - **Memory.** Pixels are read into one reused buffer per purpose (quilt, canvas, preview), and
 *   one frame is in flight to the collector at a time (`capture` resolves only after the posts
 *   have completed; the tool waits for that before the next frame). Each post makes the browser
 *   copy the bytes; those copies are garbage the moment the post completes, and the loop maker
 *   collects them after every frame (DevTools `HeapProfiler.collectGarbage`), which kept this
 *   renderer at about 0.4 GB instead of growing past 4 GB over a run. `exit()` frees the buffers.
 */
import { shelfTexturesState } from "./scene/textures";
import type { WebGLRenderer } from "three";
import { INLINE_VIEWS, type FrameConfig, type InlineViewName } from "./config";
import type { LookingGlass } from "./lookingGlass";
import type { CatHost, ShowSettings } from "./cat/host";
import type { LivingFrame } from "./living";
import { ACTIONS, MOODS, type ActionId, type MoodId } from "./contract";
import { SEED, SIM_DT } from "../../character-lab/src/protocol";

// ---------------------------------------------------------------------------------------------
// Pure parts (unit-tested)
// ---------------------------------------------------------------------------------------------

/**
 * Gestures only the loop maker can ask for (`--action tap`): played on the cat directly, outside the
 * contract's actions, so no director or reflex can ask for them.
 */
export const OFFLINE_EXTRA_ACTIONS = ["tap"] as const;

export function isOfflineExtraAction(name: string): boolean {
  return (OFFLINE_EXTRA_ACTIONS as readonly string[]).includes(name);
}

/** Looking Glass Bridge's local socket (the library's holoplay-core client connects to it). */
export const BRIDGE_SOCKET_PORT = ":11222";

export function isBridgeSocketUrl(url: string | URL): boolean {
  return String(url).includes(BRIDGE_SOCKET_PORT);
}

/**
 * The cat's step count at video frame `frame` of `fps`: the cat runs in the bench's fixed steps
 * (`simDt`, 1/60 s), so at 30 frames a second each frame is exactly two steps; at a rate that does
 * not divide 60 a frame shows the nearest step.
 */
export function stepsForFrame(frame: number, fps: number, simDt: number = SIM_DT): number {
  if (!(fps > 0) || !(simDt > 0) || !Number.isFinite(frame) || frame < 0) throw new RangeError(`stepsForFrame(${frame}, ${fps}, ${simDt})`);
  return Math.round(frame / fps / simDt);
}

/** FNV-1a (32 bit) over the float32 bytes of `values`, as 8 hex digits: a fingerprint of the cat's state. */
export function hashNumbers(values: ArrayLike<number>): string {
  const f = new Float32Array(values.length);
  for (let i = 0; i < values.length; i++) f[i] = values[i]!;
  const bytes = new Uint8Array(f.buffer);
  let h = 0x811c9dc5;
  for (let i = 0; i < bytes.length; i++) {
    h ^= bytes[i]!;
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(16).padStart(8, "0");
}

/** A socket that never connects: `error` then `close` (code 1006) on the next task, like an unreachable server. */
export class BlockedSocket extends EventTarget {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readonly url: string;
  readonly protocol = "";
  readonly extensions = "";
  readonly bufferedAmount = 0;
  readyState = 0;
  binaryType = "blob";
  onopen: ((ev: Event) => unknown) | null = null;
  onmessage: ((ev: Event) => unknown) | null = null;
  onerror: ((ev: Event) => unknown) | null = null;
  onclose: ((ev: Event) => unknown) | null = null;

  constructor(url: string | URL) {
    super();
    this.url = String(url);
    setTimeout(() => {
      this.readyState = 3;
      const error = new Event("error");
      this.onerror?.call(this, error);
      this.dispatchEvent(error);
      const close = Object.assign(new Event("close"), { code: 1006, reason: "offline mode does not contact Looking Glass Bridge", wasClean: false });
      this.onclose?.call(this, close);
      this.dispatchEvent(close);
    }, 0);
  }

  send(): void {
    throw new DOMException("offline mode does not contact Looking Glass Bridge", "InvalidStateError");
  }

  close(): void {}
}

type SocketCtor = new (url: string | URL, protocols?: string | string[]) => WebSocket;

/**
 * Replaces `win.WebSocket` with a subclass that hands out a BlockedSocket for Bridge's port and a
 * real socket for anything else. Installed before the library loads, so its connection to Bridge
 * fails at once (the page's own Bridge observer still subclasses it and sees "unreachable").
 * Returns a function that puts the original back.
 */
export function blockBridgeSocket(win: { WebSocket: SocketCtor } = window as unknown as { WebSocket: SocketCtor }): () => void {
  const Native = win.WebSocket;
  class OfflineWebSocket extends Native {
    constructor(url: string | URL, protocols?: string | string[]) {
      if (isBridgeSocketUrl(url)) return new BlockedSocket(url) as unknown as OfflineWebSocket;
      super(url, protocols);
    }
  }
  win.WebSocket = OfflineWebSocket;
  return () => {
    win.WebSocket = Native;
  };
}

// ---------------------------------------------------------------------------------------------
// The controller (browser only)
// ---------------------------------------------------------------------------------------------

/** The weather hologram as the page reports it (none unless `weather=1`). */
export interface WeatherState {
  status: "none" | "loading" | "ready" | "failed";
  error: string | null;
  shown: boolean;
  /** What was built: settings, sizes, layout (WeatherHologram.describe). */
  built: unknown;
}

/** A scene view as the page reports it: the snow globe (none unless `scene=globe`; src/scene/snowGlobe.ts), or the nativity (`scene=nativity`; src/scene/nativity.ts). */
export interface GlobeState {
  status: "none" | "loading" | "ready" | "failed";
  error: string | null;
  /** What was built: framing, time, loop, flakes, triangles (SnowGlobe.describe). */
  built: unknown;
}

/** What the controller needs from the page (FrameApp). */
export interface OfflineHost {
  readonly config: FrameConfig;
  readonly renderer: WebGLRenderer;
  readonly lg: LookingGlass;
  readonly cat: CatHost;
  readonly living: LivingFrame;
  readonly urlWarnings: readonly string[];
  /**
   * Draws the scene as it is now, with the room's slow drifts at `roomTimeS`; no time passes for
   * the cat. In a session: the library's views into its quilt (its interlace pass follows when the
   * frame callback returns). Otherwise: the library's centre view into the canvas.
   */
  drawStill(roomTimeS: number): void;
  /** The scene time `step()` was given, s (the weather hologram's clock). */
  setSceneTime(seconds: number): void;
  weatherState(): WeatherState;
  setWeatherShown(shown: boolean): boolean;
  /** The tap button (`button=1`): none, loading, ready or failed, and where it is. */
  buttonState(): ButtonState;
  /** The weather show's hologram timeline (src/scene/showTimeline.ts), checked; null for none. */
  setShowTimeline(raw: unknown): Promise<unknown>;
  /** The snow globe scene (optional: a page without it reports none). */
  globeState?(): GlobeState;
  /** The nativity scene (optional: a page without it reports none). */
  nativityState?(): GlobeState;
}

/** The tap button as the page reports it (none unless `button=1`). */
export interface ButtonState {
  status: "none" | "loading" | "ready" | "failed";
  error: string | null;
  /** Where it was put and how big (TapButton.describe), and its glow now. */
  built: unknown;
  level: number | null;
}

export interface CaptureOptions {
  /** The tool's collector, e.g. "http://127.0.0.1:PORT/frame". */
  url: string;
  /** Identifies this capture to the collector. */
  tag: string;
  /** Read the library's quilt framebuffer (all views). */
  quilt: boolean;
  /** Read the page canvas (the library's inline view; the interlaced picture when it is "lenticular"). */
  canvas: boolean;
  timeoutMs?: number;
}

export interface CaptureResult {
  tag: string;
  step: number;
  /** CPU time of renderer.render (all views), ms. */
  drawMs: number;
  /** readPixels of everything asked for (waits for the GPU to finish the frame), ms. */
  readMs: number;
  /** Posting the bytes to the collector, ms. */
  postMs: number;
  /** From the request to the end of posting, ms (includes waiting for the next frame). */
  totalMs: number;
  quilt: { width: number; height: number } | null;
  canvas: {
    width: number;
    height: number;
    drawingBufferWidth: number;
    drawingBufferHeight: number;
    /** The drawing buffer is exactly the calibration's screenW x screenH, and that is what was read. */
    exact: boolean;
  } | null;
  inline: InlineViewName;
}

interface Pending {
  opts: CaptureOptions;
  requestedAt: number;
  resolve: (r: CaptureResult) => void;
  reject: (err: unknown) => void;
  timer: ReturnType<typeof setTimeout>;
}

const DEFAULT_CAPTURE_TIMEOUT_MS = 60_000;

function describeError(err: unknown): string {
  return err instanceof Error ? `${err.name}: ${err.message}` : String(err);
}

export class OfflineController {
  /** The room's slow drifts are drawn at this time (s); 0 keeps the key light at the bench's direction. */
  roomTimeS = 0;
  readonly status = { captures: 0, previews: 0, steps: 0, frameMs: 0, lastError: null as string | null };
  private pending: Pending | null = null;
  private busy = false;
  private readonly buffers = new Map<string, Uint8Array<ArrayBuffer>>();

  constructor(private readonly host: OfflineHost) {}

  /** The page's animation loop in offline mode: it draws only when a capture is waiting for a frame of the session. */
  readonly onAnimationFrame = (): void => {
    const p = this.pending;
    if (!p || !this.host.lg.presenting) return;
    this.pending = null;
    try {
      const t0 = performance.now();
      this.host.drawStill(this.roomTimeS);
      const drawMs = performance.now() - t0;
      // The library interlaces the quilt into the canvas after this callback returns, in the same
      // task (LookingGlassXRDevice.onFrameEnd); a microtask runs after that and before the
      // browser presents the canvas, so both the quilt and the interlaced picture can be read.
      queueMicrotask(() => {
        void this.readAndPost(p, drawMs);
      });
    } catch (err) {
      this.fail(p, err);
    }
  };

  private fail(p: Pending, err: unknown): void {
    clearTimeout(p.timer);
    this.status.lastError = describeError(err);
    p.reject(err);
  }

  /** One reused buffer per purpose (the quilt and the canvas of one frame are both held until posted). */
  private buffer(purpose: "quilt" | "canvas" | "preview", bytes: number): Uint8Array<ArrayBuffer> {
    let b = this.buffers.get(purpose);
    if (!b || b.length !== bytes) {
      b = new Uint8Array(bytes);
      this.buffers.set(purpose, b);
    }
    return b;
  }

  private gl(): WebGL2RenderingContext {
    return this.host.renderer.getContext() as WebGL2RenderingContext;
  }

  /** Reads one framebuffer (null = the canvas) into a reused buffer; restores the read binding. */
  private read(purpose: "quilt" | "canvas" | "preview", fb: WebGLFramebuffer | null, width: number, height: number): Uint8Array<ArrayBuffer> {
    const gl = this.gl();
    const out = this.buffer(purpose, width * height * 4);
    const prevRead = gl.getParameter(gl.READ_FRAMEBUFFER_BINDING) as WebGLFramebuffer | null;
    const prevPack = gl.getParameter(gl.PIXEL_PACK_BUFFER_BINDING) as WebGLBuffer | null;
    if (prevPack) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, null);
    // Clear error flags left by others (the library's shader set-up leaves an INVALID_VALUE from
    // `uniform1fv: no array`), so the check below is about this read only.
    for (let i = 0; i < 16 && gl.getError() !== gl.NO_ERROR; i++);
    try {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, fb);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, out);
      const e = gl.getError();
      if (e !== gl.NO_ERROR) throw new Error(`readPixels ${width}x${height} failed: GL error 0x${e.toString(16)}`);
    } finally {
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, prevRead);
      if (prevPack) gl.bindBuffer(gl.PIXEL_PACK_BUFFER, prevPack);
    }
    return out;
  }

  private quiltFramebuffer(): { fb: WebGLFramebuffer; width: number; height: number } {
    const session = this.host.renderer.xr.getSession();
    const layer = session?.renderState.baseLayer as (XRWebGLLayer & { framebuffer: WebGLFramebuffer | null }) | undefined;
    const fb = layer?.framebuffer ?? null;
    if (!layer || !fb) throw new Error("no Looking Glass quilt framebuffer (is the session running?)");
    const p = this.host.lg.currentPreset();
    const width = layer.framebufferWidth;
    const height = layer.framebufferHeight;
    if (width !== p.quiltWidth || height !== p.quiltHeight) throw new Error(`quilt framebuffer ${width}x${height} is not the preset's ${p.quiltWidth}x${p.quiltHeight}`);
    return { fb, width, height };
  }

  private async post(url: string, tag: string, kind: string, width: number, height: number, bytes: Uint8Array<ArrayBuffer>): Promise<void> {
    const q = new URLSearchParams({ tag, kind, w: String(width), h: String(height) });
    const res = await fetch(`${url}?${q.toString()}`, { method: "POST", body: bytes, headers: { "Content-Type": "application/octet-stream" } });
    if (!res.ok) throw new Error(`collector answered ${res.status} for ${tag}/${kind}`);
  }

  private async readAndPost(p: Pending, drawMs: number): Promise<void> {
    try {
      const { opts } = p;
      const t0 = performance.now();
      // Read everything first (both belong to this frame), then post.
      let quilt: { width: number; height: number; bytes: Uint8Array<ArrayBuffer> } | null = null;
      if (opts.quilt) {
        const q = this.quiltFramebuffer();
        quilt = { width: q.width, height: q.height, bytes: this.read("quilt", q.fb, q.width, q.height) };
      }
      let canvas: { width: number; height: number; bytes: Uint8Array<ArrayBuffer>; drawingBufferWidth: number; drawingBufferHeight: number; exact: boolean } | null = null;
      if (opts.canvas) {
        const gl = this.gl();
        const el = this.host.renderer.domElement;
        const dw = gl.drawingBufferWidth;
        const dh = gl.drawingBufferHeight;
        const s = this.host.lg.status;
        canvas = {
          width: el.width,
          height: el.height,
          drawingBufferWidth: dw,
          drawingBufferHeight: dh,
          exact: el.width === s.screenW && el.height === s.screenH && dw === s.screenW && dh === s.screenH,
          bytes: this.read("canvas", null, dw, dh),
        };
      }
      const readMs = performance.now() - t0;
      const t1 = performance.now();
      if (quilt) await this.post(opts.url, opts.tag, "quilt", quilt.width, quilt.height, quilt.bytes);
      if (canvas) await this.post(opts.url, opts.tag, "canvas", canvas.drawingBufferWidth, canvas.drawingBufferHeight, canvas.bytes);
      const postMs = performance.now() - t1;
      clearTimeout(p.timer);
      this.status.captures++;
      p.resolve({
        tag: opts.tag,
        step: this.host.cat.updates,
        drawMs,
        readMs,
        postMs,
        totalMs: performance.now() - p.requestedAt,
        quilt: quilt ? { width: quilt.width, height: quilt.height } : null,
        canvas: canvas ? { width: canvas.width, height: canvas.height, drawingBufferWidth: canvas.drawingBufferWidth, drawingBufferHeight: canvas.drawingBufferHeight, exact: canvas.exact } : null,
        inline: this.host.config.lookingGlass.inline,
      });
    } catch (err) {
      this.fail(p, err);
    }
  }

  /** A fingerprint of the cat's state: every bone's local transform, its light, and its materials' numeric uniforms. */
  poseHash(): string {
    const inst = this.host.cat.instance;
    if (!inst) return "none";
    const v: number[] = [];
    for (const b of inst.skeleton.bones) {
      v.push(b.position.x, b.position.y, b.position.z, b.quaternion.x, b.quaternion.y, b.quaternion.z, b.quaternion.w, b.scale.x, b.scale.y, b.scale.z);
    }
    inst.root.traverse((o) => {
      v.push(o.visible ? 1 : 0);
      const light = o as { isLight?: boolean; intensity?: number };
      if (light.isLight) v.push(light.intensity ?? 0, o.position.x, o.position.y, o.position.z);
      const m = (o as { material?: unknown }).material as { uniforms?: Record<string, { value: unknown }> } | undefined;
      const u = m?.uniforms;
      if (!u) return;
      for (const key of Object.keys(u).sort()) {
        const val = u[key]!.value as unknown;
        if (typeof val === "number") v.push(val);
        else if (val && typeof val === "object") {
          const x = val as { x?: number; y?: number; z?: number; w?: number; r?: number; g?: number; b?: number; isColor?: boolean };
          if (x.isColor) v.push(x.r!, x.g!, x.b!);
          else if (typeof x.x === "number" && typeof x.y === "number") {
            v.push(x.x, x.y);
            if (typeof x.z === "number") v.push(x.z);
            if (typeof x.w === "number") v.push(x.w);
          }
        }
      }
    });
    return hashNumbers(v);
  }

  private info() {
    const { config, lg, cat, renderer } = this.host;
    const s = lg.status;
    const p = lg.currentPreset();
    const gl = this.gl();
    const dbg = gl.getExtension("WEBGL_debug_renderer_info");
    const l = config.lookingGlass;
    return {
      offline: true,
      library: s.library,
      libraryError: s.libraryError,
      xr: s.xr,
      xrError: s.xrError,
      presenting: lg.presenting,
      bridge: s.bridge,
      popup: s.popup,
      calibration: { source: s.calibrationSource, serial: s.serial, screenW: s.screenW, screenH: s.screenH, pitch: s.calPitch, slope: s.calSlope, center: s.calCenter, viewConeDeg: s.viewConeDeg },
      views: l.views,
      preset: { columns: p.columns, rows: p.rows, quiltWidth: p.quiltWidth, quiltHeight: p.quiltHeight },
      inline: l.inline,
      camera: { targetX: l.targetX, targetY: l.targetY, targetZ: l.targetZ, targetDiam: l.targetDiam, fovDeg: l.fovDeg, depthiness: l.depthiness, pitchDeg: l.pitchDeg, yawDeg: l.yawDeg, filterMode: l.filterMode, depthNear: l.depthNear, depthFar: l.depthFar },
      scene: { backdrop: config.backdrop, lighting: config.lighting.preset, boxDepth: config.box.depth, roomTimeS: this.roomTimeS, ...(config.globe ? { globe: this.host.globeState?.() ?? null } : {}), ...(config.nativity ? { nativity: this.host.nativityState?.() ?? null } : {}) },
      cat: { entry: cat.entryId || config.cat.entry, status: cat.status, error: cat.error, contract: cat.contract, height: cat.builtHeight, step: cat.updates, action: cat.currentAction(), shown: cat.group.visible },
      weather: { asked: config.weather, ...this.host.weatherState() },
      button: { asked: config.tapButton, ...this.host.buttonState() },
      gl: {
        renderer: dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : String(gl.getParameter(gl.RENDERER)),
        version: String(gl.getParameter(gl.VERSION)),
        maxTexture: s.gpuMaxTexture,
        maxRenderbuffer: s.gpuMaxRenderbuffer,
      },
      canvas: { width: renderer.domElement.width, height: renderer.domElement.height, drawingBufferWidth: gl.drawingBufferWidth, drawingBufferHeight: gl.drawingBufferHeight },
      seed: SEED,
      simDt: SIM_DT,
      warnings: [...this.host.urlWarnings],
      status: { ...this.status },
    };
  }

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    if (this.busy) return Promise.reject(new Error("offline: another call is still running"));
    this.busy = true;
    return fn().finally(() => {
      this.busy = false;
    });
  }

  /** window.__frame.offline: what the loop maker calls (through the DevTools protocol). */
  readonly api = {
    info: () => this.info(),

    /** Resolves when the library has loaded and the cat is on stage (or fails after `timeoutMs`). */
    ready: async (timeoutMs = 60_000) => {
      const until = performance.now() + timeoutMs;
      for (;;) {
        const { lg, cat } = this.host;
        if (lg.status.library === "failed") throw new Error(`the Looking Glass library failed to load: ${lg.status.libraryError}`);
        if (cat.status === "failed") throw new Error(`cat ${cat.entryId} failed: ${cat.error}`);
        const weather = this.host.weatherState();
        if (weather.status === "failed") throw new Error(`the weather hologram failed: ${weather.error}`);
        const button = this.host.buttonState();
        if (button.status === "failed") throw new Error(`the tap button failed: ${button.error}`);
        const globe = this.host.globeState?.() ?? null;
        if (globe?.status === "failed") throw new Error(`the snow globe failed: ${globe.error}`);
        const nativity = this.host.nativityState?.() ?? null;
        if (nativity?.status === "failed") throw new Error(`the nativity failed: ${nativity.error}`);
        // the shelf's wood and covers are stored pictures, loaded (textures.ts)
        const shelf = shelfTexturesState();
        if (shelf.startsWith("failed")) throw new Error(`the shelf ${shelf}`);
        if (lg.ready && cat.status === "ready" && weather.status !== "loading" && button.status !== "loading" && globe?.status !== "loading" && nativity?.status !== "loading" && shelf === "ready") return this.info();
        if (performance.now() > until) throw new Error(`not ready after ${timeoutMs} ms (library ${lg.status.library}, cat ${cat.status}, weather ${weather.status}, button ${button.status})`);
        await new Promise((r) => setTimeout(r, 50));
      }
    },

    /** A fresh instance of the cat (its clock at 0, the bench's seeded random numbers from the start). */
    resetCat: () =>
      this.exclusive(async () => {
        const { cat, config } = this.host;
        await cat.load(config.cat.entry);
        if (cat.status !== "ready") throw new Error(`cat ${config.cat.entry} failed: ${cat.error}`);
        this.status.steps = 0;
        this.status.frameMs = 0;
        return { entry: cat.entryId, contract: cat.contract, step: cat.updates, action: cat.currentAction(), hash: this.poseHash() };
      }),

    /**
     * Moves the scene to one video frame: the living layer's update at `frameMs` (scene time),
     * then `play` (an action, as the page's reflexes and panel play it), then the cat in SIM_DT
     * steps until it has made `toStep` steps since the last reset.
     */
    step: (o: { frameMs: number; toStep: number; play?: string | null; mood?: string | null }) => {
      const { cat, living } = this.host;
      if (!cat.instance) throw new Error("no cat on stage");
      if (!Number.isInteger(o.toStep) || o.toStep < cat.updates) throw new Error(`step: toStep ${o.toStep} is behind the cat (${cat.updates})`);
      if (o.mood != null) {
        if (!MOODS.includes(o.mood as MoodId)) throw new Error(`unknown mood ${o.mood}`);
        living.actions.setMood(o.mood as MoodId);
      }
      living.update(o.frameMs);
      this.host.setSceneTime(o.frameMs / 1000);
      if (o.play != null) {
        if (isOfflineExtraAction(o.play)) {
          if (!cat.playExtra(o.play)) throw new Error(`the cat ${cat.entryId} has no ${o.play}`);
        } else {
          if (!ACTIONS.includes(o.play as ActionId)) throw new Error(`unknown action ${o.play}`);
          living.actions.playAction(o.play as ActionId);
        }
      }
      while (cat.updates < o.toStep) cat.step(SIM_DT);
      this.status.steps = cat.updates;
      this.status.frameMs = o.frameMs;
      return { step: cat.updates, action: cat.currentAction(), hash: this.poseHash() };
    },

    /** Before the session: draws the library's centre view at width x height into the canvas and posts it (kind "preview"). */
    preview: (o: { url: string; tag: string; width: number; height: number }) =>
      this.exclusive(async () => {
        const { lg, renderer } = this.host;
        if (lg.presenting) throw new Error("preview is for before the session");
        const t0 = performance.now();
        renderer.setPixelRatio(1);
        const el = renderer.domElement;
        if (el.width !== o.width || el.height !== o.height) renderer.setSize(o.width, o.height, false);
        this.host.drawStill(this.roomTimeS);
        const bytes = this.read("preview", null, o.width, o.height);
        const t1 = performance.now();
        await this.post(o.url, o.tag, "preview", o.width, o.height, bytes);
        this.status.previews++;
        return { drawReadMs: t1 - t0, postMs: performance.now() - t1 };
      }),

    /** The library's inline view on the page canvas: "lenticular" (the interlaced picture), "center" or "quilt". */
    setInline: (name: string) => {
      if (!INLINE_VIEWS.includes(name as InlineViewName)) throw new Error(`unknown inline view ${name}`);
      this.host.lg.setInlineView(name as InlineViewName);
      return this.host.config.lookingGlass.inline;
    },

    /**
     * The weather show (the loop maker's timeline mode, once after `resetCat`): `cat` goes to the
     * cat's `setShow` (home and doze rhythm; the cat is put at its home at once),
     * `timeline` to the hologram (checked against its turn; needs `weather=1`).
     */
    setShow: (o: { cat?: ShowSettings; timeline?: unknown }) =>
      this.exclusive(async () => {
        if (o.cat !== undefined && !this.host.cat.setShow(o.cat)) throw new Error(`the cat ${this.host.cat.entryId} has no show settings, or refused ${JSON.stringify(o.cat)}`);
        const timeline = o.timeline !== undefined ? await this.host.setShowTimeline(o.timeline) : null;
        return { cat: o.cat ?? null, timeline, hash: this.poseHash() };
      }),

    /** Shows or hides the cat with its light and shadow (for a background picture). */
    setCatShown: (shown: boolean) => {
      this.host.cat.group.visible = shown;
      return shown;
    },

    /** Shows or hides the weather hologram (for a background picture); false when there is none. */
    setWeatherShown: (shown: boolean) => this.host.setWeatherShown(shown),

    /** Starts the Looking Glass session (no popup: the kiosk guards are in place). */
    enter: () =>
      this.exclusive(async () => {
        const { lg } = this.host;
        await lg.enter();
        if (!lg.presenting) throw new Error(`the session did not start: ${lg.status.xrError ?? lg.status.xr}`);
        return this.info();
      }),

    /** Draws the scene on the next frame of the session and posts what was asked for. */
    capture: (opts: CaptureOptions) =>
      this.exclusive(
        () =>
          new Promise<CaptureResult>((resolve, reject) => {
            if (!this.host.lg.presenting) {
              reject(new Error("capture needs the session (call enter first)"));
              return;
            }
            const timeoutMs = opts.timeoutMs ?? DEFAULT_CAPTURE_TIMEOUT_MS;
            const timer = setTimeout(() => {
              if (this.pending?.opts === opts) this.pending = null;
              reject(new Error(`capture ${opts.tag}: no frame of the session within ${timeoutMs} ms`));
            }, timeoutMs);
            this.pending = { opts, requestedAt: performance.now(), resolve, reject, timer };
          }),
      ),

    /** Ends the session and lets go of the frame buffers (one per purpose while capturing; never more). */
    exit: () =>
      this.exclusive(async () => {
        await this.host.lg.exit();
        this.buffers.clear();
      }),
  };
}
