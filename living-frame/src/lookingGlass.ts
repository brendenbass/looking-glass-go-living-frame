import { Euler, Vector3, WebGLRenderer, type Object3D, type PerspectiveCamera, type WebGLRendererParameters } from "three";
import type { LookingGlassConfigInstance, ViewControlArgs } from "@lookingglass/webxr";
import { loadSavedCalibration } from "./calibration";
import {
  DEFAULT_VIEW_PRESET,
  INLINE_VIEWS,
  clamp,
  findViewPreset,
  type FrameConfig,
  type InlineViewName,
  type ViewPreset,
} from "./config";

const DEG = Math.PI / 180;
const BRIDGE_SOCKET_PORT = ":11222";
const LIBRARY_PANEL_ID = "LookingGlassWebXRControls";

export type BridgeState = "not started" | "connecting" | "connected" | "unreachable" | "closed";
export type XrState = "unavailable" | "idle" | "starting" | "active" | "error";

export interface LookingGlassStatus {
  library: "loading" | "ready" | "failed";
  libraryError: string | null;
  /** State of the library's own HoloPlay-compatible socket to Bridge (ws://localhost:11222). */
  bridge: BridgeState;
  /** "connected" once Bridge has sent a calibration; "none" if Bridge answered without one. */
  device: "waiting" | "connected" | "none";
  serial: string;
  /** "bridge" = live from Bridge; "saved" = src/calibration/saved-calibration.json; "simulated" = approximate values. */
  calibrationSource: "bridge" | "saved" | "simulated";
  /** True when ?calibration=saved discarded a live calibration Bridge sent. */
  bridgeOverridden: boolean;
  /** Key lens values in use, for checking against the device. */
  calPitch: number;
  calSlope: number;
  calCenter: number;
  screenW: number;
  screenH: number;
  viewConeDeg: number;
  xr: XrState;
  xrError: string | null;
  popup: "none" | "open" | "closed";
  popupError: string | null;
  /** Chrome's Window Management permission, which the library needs to place the popup on the Go. */
  windowManagement: PermissionState | "unsupported" | "unknown";
  /** Screen whose label contains "LKG", when the permission allows reading labels. */
  goScreen: string | null;
  gpuMaxTexture: number;
  gpuMaxRenderbuffer: number;
  /** Last refused preset change or context-loss notice. */
  notice: string | null;
}

export interface PresetResult {
  ok: boolean;
  reason?: string;
}

type ScreenDetailedLike = { label?: string; left: number; top: number; width: number; height: number; isPrimary?: boolean };
type WindowWithScreens = Window & { getScreenDetails?: () => Promise<{ screens: ScreenDetailedLike[] }> };

/**
 * Owns everything that touches @lookingglass/webxr: loading it, the polyfill,
 * presets, inline view, XR session lifecycle, the workarounds for its known
 * issues, and status for the overlay.
 */
export class LookingGlass {
  readonly status: LookingGlassStatus = {
    library: "loading",
    libraryError: null,
    bridge: "not started",
    device: "waiting",
    serial: "",
    calibrationSource: "simulated",
    bridgeOverridden: false,
    calPitch: 0,
    calSlope: 0,
    calCenter: 0,
    screenW: 1440,
    screenH: 2560,
    viewConeDeg: 0,
    xr: "unavailable",
    xrError: null,
    popup: "none",
    popupError: null,
    windowManagement: "unknown",
    goScreen: null,
    gpuMaxTexture: 0,
    gpuMaxRenderbuffer: 0,
    notice: null,
  };

  /** Called when the session starts or ends, and when the inline view or preset changes the canvas aspect. */
  onLayoutChange: () => void = () => {};
  /** Called once per popup window the library opens, so keyboard shortcuts can be attached to it. */
  onPopupOpened: (popup: Window) => void = () => {};

  private lib: LookingGlassConfigInstance | null = null;
  private renderer: WebGLRenderer | null = null;
  private session: XRSession | null = null;
  private bridgeReplied = false;
  private readonly saved = loadSavedCalibration();
  private appliedCalibration: object | null = null;
  private readonly layerListeners: EventListenerOrEventListenerObject[] = [];
  private seenPopup: Window | null = null;
  private readonly euler = new Euler(0, 0, 0, "YXZ");
  private readonly offset = new Vector3();

  private constructor(private readonly config: FrameConfig) {}

  static async create(config: FrameConfig): Promise<LookingGlass> {
    const lg = new LookingGlass(config);
    await lg.load();
    void lg.refreshWindowManagement();
    window.addEventListener("unhandledrejection", (event) => {
      // The library places its popup from an un-awaited async function that calls
      // window.getScreenDetails(); with Window Management denied that rejects with
      // NotAllowedError, once per base-layer update (twice per session start).
      // The promise is internal to the library, so handle it here: record it for
      // the overlay and mark it handled so it is not logged as uncaught.
      if (lg.status.xr !== "starting" && lg.status.xr !== "active") return;
      lg.status.popupError = describe(event.reason);
      if (event.reason instanceof DOMException && event.reason.name === "NotAllowedError") event.preventDefault();
    });
    return lg;
  }

  private async load(): Promise<void> {
    // The library connects to Bridge while its module is being evaluated, so
    // the observer must be in place before the dynamic import.
    const stopObserving = this.observeBridgeSocket();
    try {
      const mod = await import("@lookingglass/webxr");
      const lg = this.config.lookingGlass;
      new mod.LookingGlassWebXRPolyfill({
        targetX: lg.targetX,
        targetY: lg.targetY,
        targetZ: lg.targetZ,
        targetDiam: lg.targetDiam,
        fovy: lg.fovDeg * DEG,
        trackballX: lg.yawDeg * DEG,
        trackballY: lg.pitchDeg * DEG,
        depthiness: lg.depthiness,
        inlineView: INLINE_VIEWS.indexOf(lg.inline),
        filterMode: lg.filterMode,
        gaussianSigma: lg.gaussianSigma,
      });
      this.lib = mod.LookingGlassConfig;
      this.applyFallbackCalibration();
      this.lib.addEventListener("on-config-changed", this.onConfigChanged);
      this.hideLibraryPanel();
      this.status.library = "ready";
      const xr = navigator.xr;
      // The polyfill refuses an immersive request until the device has been resolved by this call.
      const supported = xr ? await xr.isSessionSupported("immersive-vr") : false;
      this.status.xr = supported ? "idle" : "unavailable";
    } catch (err) {
      this.status.library = "failed";
      this.status.libraryError = describe(err);
      this.status.xr = "unavailable";
    } finally {
      stopObserving();
    }
    this.refreshStatus();
  }

  /**
   * Puts the saved (or, failing that, simulated) calibration in place before
   * Bridge answers. A live calibration from Bridge replaces it unless
   * ?calibration=saved forces the file.
   */
  private applyFallbackCalibration(): void {
    const lib = this.lib;
    if (!lib) return;
    const mode = this.config.calibration;
    const saved = mode === "simulated" ? null : this.saved;
    if (saved) {
      lib.calibration = saved.calibration;
      this.status.calibrationSource = "saved";
    } else {
      const s = this.config.simulatedCalibration;
      lib.calibration = {
        serial: "",
        screenW: { value: s.screenW },
        screenH: { value: s.screenH },
        viewCone: { value: s.viewCone },
        pitch: { value: s.pitch },
        slope: { value: s.slope },
        center: { value: s.center },
        DPI: { value: s.DPI },
      };
      this.status.calibrationSource = "simulated";
    }
    // The setter replaces the object, so identity tells us when anyone else (Bridge) sets it.
    this.appliedCalibration = lib.calibration;
  }

  /** Runs on every library config change (several per frame): an identity check only. */
  private readonly onConfigChanged = (): void => {
    const lib = this.lib;
    if (!lib || lib.calibration === this.appliedCalibration) return;
    if (this.config.calibration === "auto") {
      this.status.calibrationSource = "bridge";
      this.appliedCalibration = lib.calibration;
    } else {
      this.status.bridgeOverridden = true;
      this.applyFallbackCalibration();
    }
  };

  /** Passively watches the library's own Bridge socket; no extra connection is made. */
  private observeBridgeSocket(): () => void {
    const status = this.status;
    const Native = window.WebSocket;
    const markReplied = (): void => { this.bridgeReplied = true; };
    class ObservedWebSocket extends Native {
      constructor(url: string | URL, protocols?: string | string[]) {
        super(url, protocols);
        if (!String(url).includes(BRIDGE_SOCKET_PORT)) return;
        status.bridge = "connecting";
        this.addEventListener("open", () => { status.bridge = "connected"; });
        this.addEventListener("error", () => { status.bridge = "unreachable"; });
        this.addEventListener("close", () => {
          status.bridge = status.bridge === "connected" ? "closed" : "unreachable";
        });
        this.addEventListener("message", markReplied);
      }
    }
    window.WebSocket = ObservedWebSocket;
    return () => { window.WebSocket = Native; };
  }

  /**
   * Issue #42: the library appends an always-visible "Looking Glass Controls"
   * panel on session start. Same approach as Liteforms
   * (liteforms-web components/avatar/AvatarScene.tsx, MIT): remove it as soon
   * as it is added.
   */
  private hideLibraryPanel(): void {
    if (this.config.lookingGlass.showLibraryPanel) return;
    new MutationObserver((mutations) => {
      for (const m of mutations) {
        m.addedNodes.forEach((node) => {
          if (node instanceof HTMLElement && node.id === LIBRARY_PANEL_ID) node.remove();
        });
      }
    }).observe(document.body, { childList: true });
  }

  /**
   * three r150+ picks WebXR projection layers when `XRWebGLBinding` exists
   * (Chrome has it natively), but the polyfill only implements XRWebGLLayer.
   * Hide the binding while the renderer is constructed, as Liteforms does
   * (liteforms-web components/avatar/AvatarScene.tsx, MIT).
   */
  createRenderer(params: WebGLRendererParameters): WebGLRenderer {
    const w = window as unknown as { XRWebGLBinding?: unknown };
    const saved = w.XRWebGLBinding;
    w.XRWebGLBinding = undefined;
    let renderer: WebGLRenderer;
    try {
      renderer = new WebGLRenderer(params);
    } finally {
      w.XRWebGLBinding = saved;
    }
    renderer.xr.enabled = this.status.library === "ready";
    const gl = renderer.getContext();
    this.status.gpuMaxTexture = gl.getParameter(gl.MAX_TEXTURE_SIZE) as number;
    this.status.gpuMaxRenderbuffer = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE) as number;
    this.renderer = renderer;
    const result = this.setViews(this.config.lookingGlass.views);
    if (!result.ok) {
      const refused = this.config.lookingGlass.views;
      this.setViews(DEFAULT_VIEW_PRESET);
      this.status.notice = `preset ${refused} refused at start: ${result.reason}`;
    }
    return renderer;
  }

  get ready(): boolean {
    return this.lib !== null;
  }

  get presenting(): boolean {
    return this.session !== null;
  }

  /** Largest quilt side allowed: GPU limits and the configured memory cap. */
  sideLimit(): number {
    const gpu = Math.min(this.status.gpuMaxTexture || Infinity, this.status.gpuMaxRenderbuffer || Infinity);
    return Math.min(gpu, this.config.render.maxQuiltSide);
  }

  currentPreset(): ViewPreset {
    return findViewPreset(this.config.lookingGlass.views, this.sideLimit()) ?? findViewPreset(DEFAULT_VIEW_PRESET)!;
  }

  /** Why a preset cannot be used here, or null if it can. */
  checkPreset(p: ViewPreset): string | null {
    const { gpuMaxTexture: tex, gpuMaxRenderbuffer: rb } = this.status;
    const longest = Math.max(p.quiltWidth, p.quiltHeight);
    if (tex && longest > tex) return `quilt ${p.quiltWidth}x${p.quiltHeight} exceeds MAX_TEXTURE_SIZE ${tex}`;
    if (rb && longest > rb) return `quilt ${p.quiltWidth}x${p.quiltHeight} exceeds MAX_RENDERBUFFER_SIZE ${rb}`;
    if (longest > this.config.render.maxQuiltSide) {
      const mb = Math.round((p.quiltWidth * p.quiltHeight * 8) / 1e6);
      return `quilt ${p.quiltWidth}x${p.quiltHeight} (~${mb} MB colour+depth) exceeds the ${this.config.render.maxQuiltSide}px memory cap; add ?maxQuilt=${longest} to allow it`;
    }
    return null;
  }

  /**
   * Applies a quilt preset through the library's manual overrides. The library
   * reallocates its quilt texture, depth buffer and shader on the change, so it
   * takes effect on the next frame of a running session.
   */
  setViews(id: string): PresetResult {
    const preset = findViewPreset(id, this.sideLimit());
    if (!preset) return this.refuse(`unknown preset "${id}"`);
    const why = this.checkPreset(preset);
    if (why) return this.refuse(`preset ${id} refused: ${why}`);
    this.config.lookingGlass.views = id;
    this.lib?.updateViewControls({
      columns: preset.columns,
      rows: preset.rows,
      quiltResolution: { width: preset.quiltWidth, height: preset.quiltHeight },
    });
    this.status.notice = null;
    this.onLayoutChange();
    return { ok: true };
  }

  private refuse(reason: string): PresetResult {
    this.status.notice = reason;
    return { ok: false, reason };
  }

  setInlineView(name: InlineViewName): void {
    this.config.lookingGlass.inline = name;
    if (this.lib) this.lib.inlineView = INLINE_VIEWS.indexOf(name);
    this.onLayoutChange();
  }

  /** Library interlacer blending; both values are compiled into its shader. */
  setFiltering(filterMode: number, gaussianSigma: number): void {
    const lg = this.config.lookingGlass;
    lg.filterMode = clamp(Math.round(filterMode), 0, 3);
    lg.gaussianSigma = clamp(gaussianSigma, 0.0005, 1);
    this.lib?.updateViewControls({ filterMode: lg.filterMode, gaussianSigma: lg.gaussianSigma });
  }

  /** Pushes the camera tunables from config into the library. */
  pushViewControls(): void {
    if (!this.lib) return;
    const lg = this.config.lookingGlass;
    const controls: Partial<ViewControlArgs> = {
      targetX: lg.targetX,
      targetY: lg.targetY,
      targetZ: lg.targetZ,
      targetDiam: lg.targetDiam,
      fovy: lg.fovDeg * DEG,
      trackballX: lg.yawDeg * DEG,
      trackballY: lg.pitchDeg * DEG,
      depthiness: lg.depthiness,
    };
    this.lib.updateViewControls(controls);
  }

  /**
   * The library's own popup controls (mouse wheel, drag, WASD) change its
   * config directly, so mirror its values back every frame to keep the config,
   * the overlay and the plain view in step. Allocation-free.
   */
  pullViewControls(): void {
    const lib = this.lib;
    if (!lib) return;
    const lg = this.config.lookingGlass;
    lg.targetX = lib.targetX;
    lg.targetY = lib.targetY;
    lg.targetZ = lib.targetZ;
    lg.targetDiam = lib.targetDiam;
    lg.fovDeg = lib.fovy / DEG;
    lg.yawDeg = lib.trackballX / DEG;
    lg.pitchDeg = lib.trackballY / DEG;
    lg.depthiness = lib.depthiness;
  }

  async enter(): Promise<void> {
    const renderer = this.renderer;
    const xr = navigator.xr;
    if (!renderer || !xr || !this.lib || this.session || this.status.xr === "starting") return;
    if (this.status.xr === "unavailable") return;
    this.status.xr = "starting";
    this.status.xrError = null;
    this.status.popupError = null;
    try {
      const session = await xr.requestSession("immersive-vr", { optionalFeatures: ["local-floor"] });
      session.addEventListener("end", () => this.onSessionEnded(), { once: true });
      await this.captureLayerListeners(() => renderer.xr.setSession(session));
      this.session = session;
      this.status.xr = "active";
    } catch (err) {
      this.status.xr = "error";
      this.status.xrError = describe(err);
    }
    this.onLayoutChange();
  }

  async exit(): Promise<void> {
    if (!this.session) return;
    try {
      await this.session.end();
    } catch (err) {
      this.status.xrError = describe(err);
      this.onSessionEnded();
    }
  }

  /**
   * Library bug (0.6.0): every XRWebGLLayer adds config listeners that
   * reallocate its quilt texture and depth buffer on each config change and
   * never removes them, so every enter/exit leaves a dead quilt-sized texture
   * behind that keeps being reallocated. Record the listeners the layer adds
   * while the session is being set up and remove them when it ends.
   */
  private async captureLayerListeners(setup: () => Promise<void>): Promise<void> {
    const lib = this.lib;
    if (!lib) return setup();
    const original = lib.addEventListener;
    const captured = this.layerListeners;
    lib.addEventListener = function (type: string, cb: EventListenerOrEventListenerObject | null, options?: boolean | AddEventListenerOptions) {
      if (cb) captured.push(cb);
      original.call(lib, type, cb, options);
    };
    try {
      await setup();
    } finally {
      delete (lib as { addEventListener?: unknown }).addEventListener;
    }
  }

  private onSessionEnded(): void {
    const lib = this.lib;
    if (lib) for (const cb of this.layerListeners) lib.removeEventListener("on-config-changed", cb);
    this.layerListeners.length = 0;
    this.session = null;
    if (this.status.xr !== "error") this.status.xr = "idle";
    this.onLayoutChange();
    // session.end() in the polyfill fires "end" (three restores its canvas size)
    // before the library puts back the canvas size it saved at session start,
    // which would leave a too-large canvas. Size it again once that has run.
    setTimeout(() => this.onLayoutChange(), 0);
  }

  /** WebGL context loss: drop the session, fall back to the default preset and say so. */
  handleContextLost(): void {
    const preset = this.config.lookingGlass.views;
    void this.exit();
    if (preset !== DEFAULT_VIEW_PRESET) this.setViews(DEFAULT_VIEW_PRESET);
    this.status.notice = `WebGL context lost while on preset ${preset} (likely out of GPU memory); session ended and preset reset to ${DEFAULT_VIEW_PRESET}.`;
  }

  /** Aspect (width / height) the main-page canvas should be shown at. */
  canvasAspect(): number {
    const lib = this.lib;
    if (this.session && lib && this.config.lookingGlass.inline === "quilt") {
      return lib.framebufferWidth / lib.framebufferHeight;
    }
    return this.status.screenW / this.status.screenH;
  }

  /**
   * Plain (non-XR) view: the library's centre camera. Same pose and frustum as
   * LookingGlassXRDevice.onFrameStart with zero view offset. Allocation-free.
   */
  applyCentreView(camera: PerspectiveCamera): void {
    const lg = this.config.lookingGlass;
    const fovy = lg.fovDeg * DEG;
    const distance = (0.5 * lg.targetDiam) / Math.tan(0.5 * fovy);
    this.applyFocalFrame(camera);
    this.offset.set(0, 0, distance).applyQuaternion(camera.quaternion);
    camera.position.add(this.offset);
    const nearBase = distance - lg.targetDiam;
    camera.near = Math.max(nearBase + lg.depthNear, 0.01);
    camera.far = nearBase + lg.depthFar;
    camera.fov = lg.fovDeg;
    camera.aspect = this.status.screenW / this.status.screenH;
    camera.updateProjectionMatrix();
  }

  /**
   * During a session three passes camera.near/far to the session as depthNear/
   * depthFar, and the library adds them to (cameraDistance - targetDiam). So
   * they must be the small offsets here, not the plain view's absolute planes.
   */
  applyXrClipping(camera: PerspectiveCamera): void {
    const lg = this.config.lookingGlass;
    camera.near = lg.depthNear;
    camera.far = lg.depthFar;
  }

  /** Puts an object at the focal target, oriented like the camera array (its XY plane is the focal plane). */
  applyFocalFrame(object: Object3D): void {
    const lg = this.config.lookingGlass;
    object.position.set(lg.targetX, lg.targetY, lg.targetZ);
    this.euler.set(-lg.pitchDeg * DEG, lg.yawDeg * DEG, 0, "YXZ");
    object.quaternion.setFromEuler(this.euler);
  }

  /** Cheap periodic status refresh (called a few times a second, not every frame). */
  refreshStatus(): void {
    const lib = this.lib;
    if (!lib) return;
    const cal = lib.calibration;
    const live = this.status.calibrationSource === "bridge" || this.status.bridgeOverridden;
    this.status.serial = cal.serial;
    this.status.device = live ? "connected" : this.bridgeReplied || this.status.bridge === "unreachable" ? "none" : "waiting";
    this.status.calPitch = cal.pitch.value;
    this.status.calSlope = cal.slope.value;
    this.status.calCenter = cal.center.value;
    this.status.screenW = cal.screenW.value;
    this.status.screenH = cal.screenH.value;
    this.status.viewConeDeg = cal.viewCone.value;
    const popup = lib.popup;
    this.status.popup = popup ? (popup.closed ? "closed" : "open") : "none";
    if (popup && !popup.closed && popup !== this.seenPopup) {
      this.seenPopup = popup;
      this.onPopupOpened(popup);
    }
  }

  /** Reads (never requests) Chrome's Window Management permission state. */
  async refreshWindowManagement(): Promise<void> {
    try {
      const result = await navigator.permissions.query({ name: "window-management" as PermissionName });
      this.status.windowManagement = result.state;
      result.onchange = () => {
        this.status.windowManagement = result.state;
        void this.findGoScreen();
      };
    } catch {
      this.status.windowManagement = "unsupported";
    }
    await this.findGoScreen();
  }

  /**
   * User-initiated: asks Chrome for Window Management access ahead of time so
   * the library's popup can be placed on the Go on the first Enter click.
   */
  async requestDisplayAccess(): Promise<void> {
    const w = window as WindowWithScreens;
    if (!w.getScreenDetails) {
      this.status.windowManagement = "unsupported";
      return;
    }
    try {
      await w.getScreenDetails();
    } catch (err) {
      this.status.notice = `display access: ${describe(err)}`;
    }
    await this.refreshWindowManagement();
  }

  private async findGoScreen(): Promise<void> {
    const w = window as WindowWithScreens;
    if (this.status.windowManagement !== "granted" || !w.getScreenDetails) {
      this.status.goScreen = null;
      return;
    }
    try {
      const details = await w.getScreenDetails();
      const go = details.screens.find((s) => (s.label ?? "").includes("LKG"));
      this.status.goScreen = go ? `${go.label} ${go.width}x${go.height} at (${go.left},${go.top})` : "no screen labelled LKG";
    } catch (err) {
      this.status.goScreen = `unknown (${describe(err)})`;
    }
  }
}

export function describe(err: unknown): string {
  if (err instanceof Error) return `${err.name}: ${err.message}`;
  return String(err);
}
