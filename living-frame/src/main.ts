import "./style.css";
import { Color, Group, Mesh, PerspectiveCamera, Scene, Vector3, type Material, type Object3D, type WebGLRenderer } from "three";
import {
  BACKDROPS,
  CAT_HEIGHT_RANGE,
  DEFAULT_CAT_ENTRY,
  INLINE_VIEWS,
  MAX_CAT_SETBACK,
  LIGHTING_PRESETS,
  VIEW_PRESET_IDS,
  applyUrlOverrides,
  clamp,
  defaultConfig,
  findViewPreset,
  toQueryString,
  type Backdrop,
  type FrameConfig,
  type InlineViewName,
  type LightingPreset,
} from "./config";
import { LookingGlass, describe, type PresetResult } from "./lookingGlass";
import { FrameStats, GpuTimer, emptySummary, type FrameSummary } from "./stats";
import { runSoak, runSweep, formatResult, type BenchmarkHost, type BenchmarkOptions, type BenchmarkResult, type SoakOptions } from "./benchmark";
import { ShelfBox, type WallGlowTarget } from "./scene/shelf";
import { StageLighting } from "./scene/lighting";
import { SpeechBubbles, type BubbleFrame, type FaceBounds, type Speaker } from "./scene/bubbles";
import { LivingFrame } from "./living";
import { TestChart } from "./scene/testChart";
import { FlashLabel } from "./scene/flashLabel";
import { CatHost } from "./cat/host";
import { LONGEST_LINE } from "./director/samples";
import { exposeFrameHook, installDebug, type DebugUi } from "./debug";
import { KioskController, installKioskGuards } from "./kiosk";
import { OfflineController, blockBridgeSocket, type ButtonState, type OfflineHost, type WeatherState } from "./offline";
import type { WeatherHologram } from "./scene/weather";
import type { TapButton } from "./scene/tapButton";
import type { SnowGlobe } from "./scene/snowGlobe";
import type { NativityScene } from "./scene/nativity";
import type { GlobeState } from "./offline";
import type { PreviewController } from "./preview";
import type { WeatherConfig } from "./scene/weatherLayout";
import type { ProgrammeTimeline, ShowTimeline } from "./scene/showTimeline";
import { TARGET_HEIGHT_CM } from "../../character-lab/src/api";
import { STAGE } from "../../character-lab/src/viewer/stage";

/** Live state readable through window.__frame.state. */
export interface FrameState {
  backdrop: Backdrop;
  views: string;
  inline: InlineViewName;
  stepped: boolean;
  testChart: boolean;
  /** The bench lighting preset: "on" or "off". */
  lighting: LightingPreset;
  /** Speech bubbles exist (test panel switch); off by default. */
  bubbles: boolean;
  /** Entry id of the cat on stage (or being loaded). */
  cat: string;
  /** `renderer.localClippingEnabled`: contract 3 cats clip themselves at the side walls with it (every view, the hologram included). */
  localClipping: boolean;
  /** The book-cover walls glow where a contract 3 cat passes through them. */
  wallGlow: boolean;
  abShowing: "a" | "b";
  /** Time from an A/B flip to the end of the first frame rendered with the new preset, ms (CPU side). */
  lastFlipMs: number | null;
  benchmarkRunning: boolean;
  contextLost: boolean;
  pageVisible: boolean;
  urlWarnings: string[];
}

/** Rolling numbers readable through window.__frame.stats (refreshed twice a second, over the last ~2 s). */
export interface FrameStatsSnapshot extends FrameSummary {
  gpuTimer: "available" | "unavailable";
  drawCalls: number;
  trianglesPerFrame: number;
  sceneTrianglesPerView: number;
  views: number;
  quilt: string;
  tile: string;
  quiltMegapixels: number;
  stalls: number;
  lastStallMs: number;
}

const STATS_WINDOW_MS = 2000;

/** Labels, the test chart and bubbles are drawn as designed, outside the Neutral tone mapping that is there for the cat. */
function keepUntoned(...objects: Object3D[]): void {
  for (const root of objects) {
    root.traverse((o) => {
      const m = (o as Mesh).material as Material | Material[] | undefined;
      if (!m) return;
      for (const x of Array.isArray(m) ? m : [m]) x.toneMapped = false;
    });
  }
}

const _head = new Vector3();

export class FrameApp implements OfflineHost {
  readonly config: FrameConfig;
  readonly state: FrameState;
  readonly stats: FrameStatsSnapshot;
  readonly frameStats = new FrameStats();
  lastBenchmark: BenchmarkResult | null = null;
  benchmarkText: string | null = null;

  readonly lg: LookingGlass;
  readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(19, 9 / 16, 0.1, 10);
  private readonly stage: HTMLElement;
  private readonly shelf: ShelfBox;
  readonly lights: StageLighting;
  readonly cat: CatHost;
  readonly living: LivingFrame;
  /** Created only when switched on from the test panel. */
  bubbles: SpeechBubbles | null = null;
  /** Animation frozen (for screenshots); rendering continues. */
  paused = false;
  private readonly chart: TestChart;
  private readonly label = new FlashLabel();
  private readonly focalFrame = new Group();
  private readonly gpuTimer: GpuTimer;
  private readonly summary = emptySummary();
  private readonly t0 = performance.now() / 1000;
  private lastNow = -1;
  private flipStartedAt = 0;
  private drawCalls = 0;
  private triangles = 0;
  private readonly crossing: WallGlowTarget = { side: "left", z: 0, y: 0, glow: 0, progress: 0 };
  private readonly glowColour = new Color();
  private sceneTriangles = 0;
  ui: DebugUi | null = null;
  /** Kiosk mode's controller (src/kiosk.ts), or null outside kiosk mode. */
  kiosk: KioskController | null = null;
  /** Offline mode's controller (src/offline.ts, the loop maker), or null outside offline mode. */
  offline: OfflineController | null = null;
  /** Offline mode with `weather=1` only: the weather hologram (src/scene/weather.ts), loaded on demand. */
  private weather: WeatherHologram | null = null;
  private weatherStatus: WeatherState["status"] = "none";
  private weatherError: string | null = null;
  /** Offline mode with `button=1` only: the button the cat's tap presses (src/scene/tapButton.ts). */
  private tapButton: TapButton | null = null;
  private buttonStatus: ButtonState["status"] = "none";
  private buttonError: string | null = null;
  /** Offline mode only: the loop maker's scene time, s (the weather hologram's clock). */
  private sceneTimeS = 0;
  /** Offline mode with `scene=globe` only: the snow globe scene (src/scene/snowGlobe.ts), loaded on demand. */
  private globe: SnowGlobe | null = null;
  private globeStatus: GlobeState["status"] = "none";
  private globeError: string | null = null;
  /** Offline mode with `scene=nativity` only: the nativity scene (src/scene/nativity.ts), loaded on demand. */
  private nativity: NativityScene | null = null;
  private nativityStatus: GlobeState["status"] = "none";
  private nativityError: string | null = null;
  /** Offline mode with `preview=1` only: the live preview (src/preview.ts). */
  previewer: PreviewController | null = null;
  /** performance.now() at the start of the last frame (the kiosk watchdog reads it). */
  lastFrameAt = 0;

  constructor(config: FrameConfig, lg: LookingGlass, urlWarnings: string[]) {
    this.config = config;
    this.lg = lg;
    this.state = {
      backdrop: config.backdrop,
      views: config.lookingGlass.views,
      inline: config.lookingGlass.inline,
      stepped: config.animation.stepped,
      testChart: config.testChart,
      lighting: config.lighting.preset,
      bubbles: false,
      cat: config.cat.entry,
      localClipping: false,
      wallGlow: config.cat.wallGlow,
      abShowing: config.lookingGlass.views === config.ab.b && config.ab.a !== config.ab.b ? "b" : "a",
      lastFlipMs: null,
      benchmarkRunning: false,
      contextLost: false,
      pageVisible: document.visibilityState === "visible",
      urlWarnings,
    };
    this.stats = {
      ...emptySummary(),
      gpuTimer: "unavailable",
      drawCalls: 0, trianglesPerFrame: 0, sceneTrianglesPerView: 0,
      views: 0, quilt: "", tile: "", quiltMegapixels: 0, stalls: 0, lastStallMs: 0,
    };

    this.stage = document.getElementById("stage")!;
    this.renderer = lg.createRenderer({ antialias: true, powerPreference: "high-performance" });
    this.renderer.setClearColor(0x000000, 1);
    // Neutral tone mapping, exposure 1, sRGB output and local clipping: exactly as the bench shows
    // the cat. A contract 3 cat clips the part of itself beyond a side wall with
    // Material.clippingPlanes, which three honours only with localClippingEnabled. There is one
    // renderer: the hologram draws every view through it (three's WebXR ArrayCamera, one camera
    // per view, the clipping planes projected per view camera), so this covers all of them.
    StageLighting.configureRenderer(this.renderer);
    this.renderer.localClippingEnabled = true;
    this.state.localClipping = this.renderer.localClippingEnabled;
    this.stage.prepend(this.renderer.domElement);
    this.gpuTimer = new GpuTimer(this.renderer.getContext() as WebGL2RenderingContext);
    this.stats.gpuTimer = this.gpuTimer.available ? "available" : "unavailable";
    this.state.views = config.lookingGlass.views;

    const anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
    this.scene.background = new Color(0x000000);
    this.lights = new StageLighting(config.lighting.preset, config.lighting);
    this.shelf = new ShelfBox(config, anisotropy, { radius: STAGE.shadowRadius, opacity: STAGE.shadowOpacity });
    this.chart = new TestChart(config.box.height);
    keepUntoned(this.chart.group, this.label.mesh);

    const lgc = config.lookingGlass;
    const viewerPoint = new Vector3(lgc.targetX, lgc.targetY, lgc.targetZ + config.reflex.defaultDistanceM * 100);
    this.cat = new CatHost({
      setback: config.cat.setback,
      forwardLimit: config.cat.forwardLimit,
      viewerPoint,
      stage: { width: config.box.width, height: config.box.height, depth: config.box.depth },
      height: config.cat.height,
      shadow: this.shelf.shadow,
      onChange: () => this.onCatChanged(),
      onReach: (r) => {
        const furthest = this.cat.furthestZ ?? 0;
        console.info(`cat ${this.cat.entryId}: furthest forward z = ${furthest.toFixed(2)} cm in ${r.maxFrontAction}${this.cat.pushBack > 0 ? `, moved back ${this.cat.pushBack.toFixed(2)} cm to stay within ${config.cat.forwardLimit} cm in front of the glass` : ""}`);
        if (this.cat.pushBack > 0) this.ui?.toast(`moved the cat back ${this.cat.pushBack.toFixed(1)} cm so ${r.maxFrontAction.replace(/_/g, " ")} reaches no more than ${config.cat.forwardLimit} cm in front of the glass`);
      },
    });
    this.scene.add(this.lights.group, this.shelf.group, this.cat.group, this.focalFrame);
    this.focalFrame.add(this.chart.group, this.label.mesh);

    this.living = new LivingFrame({
      config,
      cat: this.cat,
      frameStats: () => this.stats,
      toast: (text) => this.ui?.toast(text),
    });

    // The library culls every view with the first view's frustum, so the
    // views at the far side of the cone could lose objects; the scene is small,
    // so draw everything.
    this.scene.traverse((o) => { o.frustumCulled = false; });

    this.applyLighting();
    this.applyBackdrop();
    this.chart.setVisible(this.state.testChart);
    this.cat.setVisible(!this.state.testChart);
    this.shelf.setShadowAllowed(!this.state.testChart);

    lg.onLayoutChange = () => this.layout();
    window.addEventListener("resize", () => this.layout());
    document.addEventListener("visibilitychange", () => { this.state.pageVisible = document.visibilityState === "visible"; });
    this.renderer.domElement.addEventListener("webglcontextlost", () => {
      this.state.contextLost = true;
      lg.handleContextLost();
      this.state.views = this.config.lookingGlass.views;
      this.kiosk?.onContextLost();
    });
    this.renderer.domElement.addEventListener("webglcontextrestored", () => {
      this.state.contextLost = false;
      this.gpuTimer.reset();
      lg.status.notice = `${lg.status.notice ?? ""} WebGL context restored.`.trim();
    });
    this.layout();
    this.countSceneTriangles();
    if (config.offline) this.offline = new OfflineController(this);
    if (config.offline && config.weather) this.loadWeather(config.weather);
    if (config.offline && config.tapButton) this.loadTapButton();
    if (config.offline && config.globe) {
      // The snow globe has no cat: it leaves the stage with its light and shadow, so no call brings it back.
      this.scene.remove(this.cat.group);
      this.loadGlobe(config.globe);
    }
    if (config.offline && config.nativity) {
      // The nativity has no cat either: it leaves the stage with its light and shadow.
      this.scene.remove(this.cat.group);
      this.loadNativity(config.nativity, config.figures);
    }
    if (config.offline && config.preview) this.loadPreview();
  }

  /** Offline mode only: builds the snow globe scene (its module is fetched only now). */
  private loadGlobe(g: NonNullable<FrameConfig["globe"]>): void {
    this.globeStatus = "loading";
    import("./scene/snowGlobe")
      .then((m) => m.SnowGlobe.load(g))
      .then(
        (s) => {
          this.globe = s;
          this.scene.add(s.group);
          this.globeStatus = "ready";
        },
        (err: unknown) => {
          this.globeStatus = "failed";
          this.globeError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        },
      );
  }

  /** The snow globe's state (OfflineHost). */
  globeState(): GlobeState {
    return { status: this.globeStatus, error: this.globeError, built: this.globe?.describe() ?? null };
  }

  /** Offline mode only: builds the nativity scene (its module, and any modelled figure it asks for, fetched only now). */
  private loadNativity(n: NonNullable<FrameConfig["nativity"]>, figures: FrameConfig["figures"]): void {
    this.nativityStatus = "loading";
    import("./scene/figures/modelled")
      .then((f) => f.useFigures(figures))
      .then(() => import("./scene/nativity"))
      .then((m) => m.NativityScene.create(n))
      .then(
        (s) => {
          this.nativity = s;
          this.scene.add(s.group);
          this.nativityStatus = "ready";
        },
        (err: unknown) => {
          this.nativityStatus = "failed";
          this.nativityError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        },
      );
  }

  /** The nativity's state (OfflineHost). */
  nativityState(): GlobeState {
    return { status: this.nativityStatus, error: this.nativityError, built: this.nativity?.describe() ?? null };
  }

  /** Offline mode only: the live preview takes over the animation loop once loaded (its module is fetched only now). */
  private loadPreview(): void {
    import("./preview")
      .then((m) => {
        if (!this.offline) return;
        this.previewer = new m.PreviewController(this, this.offline);
        this.renderer.setAnimationLoop(this.previewer.onAnimationFrame);
      })
      .catch((err: unknown) => console.error("preview failed to load", err));
  }

  /** Offline mode only: builds the tap button (its module is fetched only now). */
  private loadTapButton(): void {
    this.buttonStatus = "loading";
    import("./scene/tapButton")
      .then((m) => new m.TapButton())
      .then(
        (b) => {
          this.tapButton = b;
          this.scene.add(b.group);
          this.buttonStatus = "ready";
        },
        (err: unknown) => {
          this.buttonStatus = "failed";
          this.buttonError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        },
      );
  }

  /** The tap button's state (OfflineHost). */
  buttonState(): ButtonState {
    return { status: this.buttonStatus, error: this.buttonError, built: this.tapButton?.describe() ?? null, level: this.tapButton?.state.placed ? this.tapButton.state.level : null };
  }

  /** Offline mode only: builds the weather hologram (its module and font are fetched only now). */
  private loadWeather(w: WeatherConfig): void {
    this.weatherStatus = "loading";
    import("./scene/weather")
      .then((m) => m.WeatherHologram.create(w))
      .then(
        (h) => {
          this.weather = h;
          this.scene.add(h.group);
          this.weatherStatus = "ready";
        },
        (err: unknown) => {
          this.weatherStatus = "failed";
          this.weatherError = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        },
      );
  }

  /** The weather hologram's state (OfflineHost). */
  weatherState(): WeatherState {
    return { status: this.weatherStatus, error: this.weatherError, shown: this.weather?.group.visible ?? false, built: this.weather?.describe() ?? null };
  }

  /** The loop maker's scene time, s (OfflineHost): the weather hologram follows it. */
  setSceneTime(seconds: number): void {
    this.sceneTimeS = seconds;
  }

  /**
   * The weather show's hologram timeline (OfflineHost; the loop maker's timeline mode): checked
   * against the hologram's own turn (showTimeline.ts), then drawn by it; null goes back to the plain
   * hologram. Returns what was set (the windows, for the report).
   */
  async setShowTimeline(raw: unknown): Promise<ShowTimeline | ProgrammeTimeline | null> {
    if (!this.weather) throw new Error("no weather hologram (ask for weather=1)");
    const { parseShowTimeline, parseProgramme, isProgramme } = await import("./scene/showTimeline");
    // a programme script (hologram.kind "programme", PLAN-show-structure.md) or the weather show's
    const tl = raw === null ? null : isProgramme(raw) ? parseProgramme(raw, this.weather.config.turnS) : parseShowTimeline(raw, this.weather.config.turnS);
    this.weather.setShowTimeline(tl);
    return tl;
  }

  /** Shows or hides the weather hologram (OfflineHost). */
  setWeatherShown(shown: boolean): boolean {
    this.weather?.setVisible(shown);
    return this.weather?.group.visible ?? false;
  }

  /** The address's warnings (OfflineHost). */
  get urlWarnings(): readonly string[] {
    return this.state.urlWarnings;
  }

  start(): void {
    this.renderer.setAnimationLoop(this.loopCallback());
    setInterval(() => this.tick(), 500);
    void this.cat.load(this.config.cat.entry);
    this.living.start();
  }

  /** Kiosk mode keeps the loop alive through an exception (and counts it); otherwise the plain frame, as before. Offline mode draws only when the loop maker asks. */
  private loopCallback(): () => void {
    if (this.offline) return this.offline.onAnimationFrame;
    return this.config.kiosk ? this.guardedFrame : this.frame;
  }

  private readonly guardedFrame = (): void => {
    try {
      this.frame();
    } catch (err) {
      this.kiosk?.onFrameError(err);
    }
  };

  /** Stops and restarts the animation loop (kiosk watchdog, when frames stopped while visible). */
  restartFrameLoop(): void {
    this.renderer.setAnimationLoop(null);
    this.renderer.setAnimationLoop(this.loopCallback());
  }

  private onCatChanged(): void {
    // A failed load leaves the previous cat on stage, so only a real change resets beats and rest.
    if (this.cat.status === "ready") this.living.catReplaced(this.cat);
    this.state.cat = this.cat.entryId;
    this.countSceneTriangles();
    if (this.cat.status === "failed") this.ui?.toast(`cat ${this.cat.entryId} failed: ${this.cat.error}`);
    this.ui?.refresh();
  }

  /** Window, focal plane and centre eye point for laying out speech bubbles (world cm). */
  private bubbleFrame(): BubbleFrame {
    const lg = this.config.lookingGlass;
    const h = lg.targetDiam;
    const w = (h * this.lg.status.screenW) / this.lg.status.screenH;
    const distance = (0.5 * h) / Math.tan((lg.fovDeg * Math.PI) / 360);
    return {
      window: { x0: lg.targetX - w / 2, x1: lg.targetX + w / 2, y0: lg.targetY - h / 2, y1: lg.targetY + h / 2 },
      focalZ: lg.targetZ,
      eye: { x: lg.targetX, y: lg.targetY, z: lg.targetZ + distance },
    };
  }

  /** The cat as a speaker for test bubbles: its head bone, with a head-sized box around it. */
  private readonly speaker: Speaker = {
    getFaceBounds: (out: FaceBounds): FaceBounds | null => {
      const head = this.cat.findBone("head");
      if (!head) return null;
      head.getWorldPosition(_head);
      const h = TARGET_HEIGHT_CM;
      out.x = _head.x;
      out.y = _head.y;
      out.z = _head.z + 0.12 * h;
      out.halfWidth = 0.24 * h;
      out.up = 0.32 * h;
      out.down = 0.2 * h;
      return out;
    },
    getMouthWorldPosition: (out: Vector3): Vector3 | null => {
      const head = this.cat.findBone("head");
      if (!head) return null;
      head.getWorldPosition(out);
      return out.set(out.x, out.y - 0.08 * TARGET_HEIGHT_CM, out.z + 0.2 * TARGET_HEIGHT_CM);
    },
  };

  /** The render loop. No allocations: everything it touches is preallocated. (Offline mode draws through drawStill below: keep the two in step.) */
  private readonly frame = (): void => {
    const now = performance.now();
    this.lastFrameAt = now;
    const wall = now / 1000 - this.t0;
    const dt = this.lastNow < 0 ? 0 : (now - this.lastNow) / 1000;
    this.lastNow = now;
    if (!this.paused) {
      this.living.update(now);
      this.cat.advance(dt, this.config.animation.stepped, this.config.animation.stepFps);
    }
    // The book-cover wall answers a crossing where the cat passes (its own effect is the main event).
    const crossing = this.state.wallGlow && !this.state.testChart ? this.cat.crossingTarget(this.crossing) : null;
    this.shelf.setWallGlow(crossing, this.cat.glowColour(this.glowColour), this.cat.builtHeight);
    this.bubbles?.update();
    this.lights.update(wall);
    this.shelf.update(wall);
    this.chart.update(wall);
    this.label.update(wall);

    this.lg.pullViewControls();
    if (this.lg.presenting) this.lg.applyXrClipping(this.camera);
    else this.lg.applyCentreView(this.camera);
    this.lg.applyFocalFrame(this.focalFrame);

    this.gpuTimer.poll(this.recordGpu);
    this.gpuTimer.begin();
    const c0 = performance.now();
    this.renderer.render(this.scene, this.camera);
    const cpu = performance.now() - c0;
    // In a session the library interlaces and blits after this callback returns,
    // in the same task; ending the query in a microtask includes that pass.
    if (this.lg.presenting) queueMicrotask(this.endGpuQuery);
    else this.gpuTimer.end();
    this.drawCalls = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;
    this.frameStats.record(now, cpu);
    if (this.flipStartedAt > 0) {
      this.state.lastFlipMs = Math.round(performance.now() - this.flipStartedAt);
      this.flipStartedAt = 0;
    }
  };

  /**
   * Offline mode only (src/offline.ts): the drawing half of `frame`, with no time passing for the
   * cat or the living layer (the loop maker steps them), the room's slow drifts at `roomTimeS`,
   * and no frame statistics.
   */
  drawStill(roomTimeS: number): void {
    const crossing = this.state.wallGlow && !this.state.testChart ? this.cat.crossingTarget(this.crossing) : null;
    this.shelf.setWallGlow(crossing, this.cat.glowColour(this.glowColour), this.cat.builtHeight);
    this.bubbles?.update();
    this.lights.update(roomTimeS);
    this.shelf.update(roomTimeS);
    this.chart.update(roomTimeS);
    this.label.update(roomTimeS);
    this.weather?.update(this.sceneTimeS);
    this.globe?.update(this.sceneTimeS);
    this.nativity?.update(this.sceneTimeS);
    this.tapButton?.update(this.cat, this.weather?.buttonRaise() ?? 1);

    this.lg.pullViewControls();
    if (this.lg.presenting) this.lg.applyXrClipping(this.camera);
    else this.lg.applyCentreView(this.camera);
    this.lg.applyFocalFrame(this.focalFrame);
    this.renderer.render(this.scene, this.camera);
    this.drawCalls = this.renderer.info.render.calls;
    this.triangles = this.renderer.info.render.triangles;
  }

  private readonly endGpuQuery = (): void => this.gpuTimer.end();

  private readonly recordGpu = (ms: number, framesAgo: number): void => {
    this.frameStats.recordGpu(ms, framesAgo);
  };

  /** Twice a second: status, stats snapshot, overlay. */
  private tick(): void {
    this.lg.refreshStatus();
    this.frameStats.summarize(performance.now() - STATS_WINDOW_MS, this.summary);
    Object.assign(this.stats, this.summary);
    const p = this.lg.currentPreset();
    this.stats.drawCalls = this.drawCalls;
    this.stats.trianglesPerFrame = this.triangles;
    this.stats.sceneTrianglesPerView = this.sceneTriangles;
    this.stats.views = p.columns * p.rows;
    this.stats.quilt = `${p.quiltWidth}x${p.quiltHeight}`;
    this.stats.tile = `${Math.round(p.quiltWidth / p.columns)}x${Math.round(p.quiltHeight / p.rows)}`;
    this.stats.quiltMegapixels = Math.round((p.quiltWidth * p.quiltHeight) / 1e5) / 10;
    this.stats.stalls = this.frameStats.stalls;
    this.stats.lastStallMs = Math.round(this.frameStats.lastStallMs);
    this.ui?.refresh();
  }

  /** Sizes the canvas box to the largest rectangle of the right aspect that fits the window. */
  layout(): void {
    // Offline mode: the loop maker owns the canvas size (and the library sets it during the session).
    if (this.config.offline) return;
    if (this.config.kiosk) {
      this.layoutKiosk();
      return;
    }
    const aspect = this.lg.canvasAspect();
    // The control panel sits to the right (about 360 px), or below the stage on narrow windows.
    const panelShown = document.getElementById("panel")?.hidden === false;
    const narrow = panelShown && window.innerWidth < 820;
    document.body.classList.toggle("narrow", narrow);
    const availW = Math.max(16, window.innerWidth - 16 - (panelShown && !narrow ? 372 : 0));
    const availH = Math.max(16, (narrow ? window.innerHeight * 0.72 : window.innerHeight) - 16);
    let w = availW;
    let h = w / aspect;
    if (h > availH) {
      h = availH;
      w = h * aspect;
    }
    this.stage.style.width = `${Math.floor(w)}px`;
    this.stage.style.height = `${Math.floor(h)}px`;
    if (!this.lg.presenting) {
      this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, this.config.render.maxPixelRatio));
      this.renderer.setSize(Math.floor(w), Math.floor(h), false);
    }
  }

  /**
   * Kiosk mode: the canvas sits at the window's top-left at exactly the Go's screenW x screenH
   * CSS pixels (no scaling; style.css removes margins, borders and transforms), with a drawing
   * buffer of the same size. During a session the library keeps the buffer at that size and
   * draws the lenticular picture into it, so with the window full screen on the Go at 1x every
   * canvas pixel is one panel pixel.
   */
  private layoutKiosk(): void {
    const w = this.lg.status.screenW;
    const h = this.lg.status.screenH;
    const canvas = this.renderer.domElement;
    for (const e of [this.stage, canvas]) {
      e.style.width = `${w}px`;
      e.style.height = `${h}px`;
    }
    if (!this.lg.presenting) {
      this.renderer.setPixelRatio(1);
      this.renderer.setSize(w, h, false);
    }
  }

  private applyBackdrop(): void {
    this.shelf.setMode(this.state.backdrop);
    this.countSceneTriangles();
  }

  private applyLighting(): void {
    this.lights.apply(this.state.lighting);
    this.shelf.setLighting(this.state.lighting);
  }

  private countSceneTriangles(): void {
    let total = 0;
    this.scene.traverseVisible((o) => {
      if (!(o instanceof Mesh)) return;
      const g = o.geometry;
      total += (g.index ? g.index.count : g.getAttribute("position").count) / 3;
    });
    this.sceneTriangles = Math.round(total);
  }

  /** The book-cover walls' crossing glow right now (0..1 each), for the panel. */
  shelfGlow(): { left: number; right: number } {
    return this.shelf.wallGlowLevel();
  }

  flash(text: string): void {
    // Offline mode: no label may appear in a rendered frame (and the room clock it would use is held).
    if (this.config.offline) return;
    this.label.show(text, performance.now() / 1000 - this.t0);
    this.ui?.toast(text);
  }

  // ---- actions (also exposed on window.__frame.actions) ----

  readonly actions = {
    setBackdrop: (b: Backdrop): void => {
      if (!BACKDROPS.includes(b)) return;
      this.config.backdrop = this.state.backdrop = b;
      this.applyBackdrop();
      this.flash(`backdrop: ${b}`);
    },
    cycleBackdrop: (): void => {
      this.actions.setBackdrop(BACKDROPS[(BACKDROPS.indexOf(this.state.backdrop) + 1) % BACKDROPS.length]!);
    },
    /** The bench's lighting presets: "on" (dim rig, shelf with its room light) or "off" (only the cat's glow). */
    setLighting: (preset: LightingPreset): void => {
      if (!LIGHTING_PRESETS.includes(preset)) return;
      this.config.lighting.preset = this.state.lighting = preset;
      this.applyLighting();
      this.flash(preset === "on" ? "lights on" : "lights off");
    },
    toggleLighting: (): void => this.actions.setLighting(this.state.lighting === "on" ? "off" : "on"),
    /** Entry ids of the cats this page can show (bench entries), sorted. */
    listCats: (): string[] => CatHost.entryIds(),
    /** Shows the bench entry `id` instead of the current cat (disposes the old instance). Resolves when it is on stage. */
    setCat: async (id: string): Promise<string> => {
      if (!CatHost.hasEntry(id)) return `no entry "${id}" (found: ${CatHost.entryIds().join(", ")})`;
      this.config.cat.entry = this.state.cat = id;
      await this.cat.load(id);
      if (this.cat.status === "failed") return `failed: ${this.cat.error}`;
      this.flash(`cat: ${id}`);
      return "on stage";
    },
    /** Contract 2: where the cat is and how much room it has behind the glass (after the 12-action sweep has run). Contract 3 cats have no sweep. */
    reach: () => {
      const r = this.cat.reach;
      const furthest = this.cat.furthestZ;
      return {
        entry: this.cat.entryId,
        contract: this.cat.contract,
        note: this.cat.contract >= 3 ? "contract 3: the cat keeps its own front at the glass; no reach sweep, no push-back" : "contract 2: 12-action reach sweep",
        setback: this.cat.currentSetback,
        restFront: this.cat.restFront,
        sweepDone: r !== null,
        furthestZ: furthest,
        roomCm: furthest === null ? null : -furthest,
        furthestAction: r?.maxFrontAction ?? null,
        pushedBackCm: this.cat.pushBack,
        perActionZ: r ? Object.fromEntries(Object.entries(r.perAction).map(([a, z]) => [a, this.cat.currentSetback - this.cat.restFront - this.cat.pushBack + z])) : null,
        lowestPointCm: r?.minY ?? null,
        forwardLimitCm: this.config.cat.forwardLimit,
      };
    },
    setViews: (id: string): PresetResult => {
      const result = this.lg.setViews(id);
      this.state.views = this.config.lookingGlass.views;
      if (result.ok) {
        const p = this.lg.currentPreset();
        this.flash(`${id} views: ${p.columns}x${p.rows}, ${p.quiltWidth}x${p.quiltHeight}`);
      } else {
        this.ui?.toast(result.reason ?? "refused");
      }
      return result;
    },
    cycleViews: (direction: 1 | -1 = 1): PresetResult => {
      const ids = VIEW_PRESET_IDS;
      let i = ids.indexOf(this.state.views);
      for (let n = 0; n < ids.length; n++) {
        i = (i + direction + ids.length) % ids.length;
        const result = this.lg.setViews(ids[i]!);
        if (result.ok) return this.actions.setViews(ids[i]!);
      }
      return { ok: false, reason: "no preset fits" };
    },
    setInlineView: (name: InlineViewName): void => {
      if (!INLINE_VIEWS.includes(name)) return;
      this.lg.setInlineView(name);
      this.state.inline = name;
      this.flash(`inline: ${name}`);
    },
    cycleInlineView: (): void => {
      this.actions.setInlineView(INLINE_VIEWS[(INLINE_VIEWS.indexOf(this.state.inline) + 1) % INLINE_VIEWS.length]!);
    },
    /** Stepped ("on twos"): the cat's update runs stepFps times a second with a larger dt (at most 0.5 s). */
    setStepped: (stepped: boolean): void => {
      this.config.animation.stepped = this.state.stepped = stepped;
      this.flash(stepped ? `animation: ${this.config.animation.stepFps} updates/s` : "animation: smooth");
    },
    setTestChart: (on: boolean): void => {
      this.config.testChart = this.state.testChart = on;
      this.chart.setVisible(on);
      this.cat.setVisible(!on);
      this.shelf.setShadowAllowed(!on);
      this.bubbles?.hide();
      this.applyBackdrop();
      this.flash(on ? "test chart" : "cat");
    },
    /**
     * Contract 2: where the front of the cat stands at rest, cm (negative = behind the glass,
     * positive = in front; it is moved back only if an action would pass the forward limit).
     * Contract 3: a z nudge of the cat's holder (the stage origin), clamped to -3..+2 cm.
     */
    setCharacterSetback: (z: number): void => {
      this.config.cat.setback = clamp(z, -15, MAX_CAT_SETBACK);
      this.cat.setSetback(this.config.cat.setback);
    },
    /** A contract 3 cat's sitting height, cm (4 to 7): rebuilds the cat. Resolves when it is on stage. */
    setCatSize: async (cm: number): Promise<string> => {
      this.config.cat.height = clamp(cm, CAT_HEIGHT_RANGE.min, CAT_HEIGHT_RANGE.max);
      await this.cat.setHeight(this.config.cat.height);
      return this.cat.contract >= 3 ? `sitting height ${this.config.cat.height.toFixed(1)} cm` : `saved ${this.config.cat.height.toFixed(1)} cm for contract 3 cats (this one is contract 2 and stays 7 cm)`;
    },
    /** The book-cover walls glow where a contract 3 cat passes through (an accent to the cat's own effect). */
    setWallGlow: (on: boolean): void => {
      this.config.cat.wallGlow = this.state.wallGlow = on;
      this.flash(on ? "wall glow on" : "wall glow off");
    },
    /** Speech bubbles (test only; off by default, version 3 beats carry no text). Off disposes them. */
    setBubbles: (on: boolean): void => {
      if (on && !this.bubbles) {
        this.bubbles = new SpeechBubbles(this.speaker, () => this.bubbleFrame(), () => performance.now() / 1000);
        keepUntoned(this.bubbles.group);
        this.bubbles.group.traverse((o) => { o.frustumCulled = false; });
        this.scene.add(this.bubbles.group);
      } else if (!on && this.bubbles) {
        this.bubbles.dispose();
        this.bubbles = null;
      }
      this.state.bubbles = on;
    },
    /** Shows a test bubble from the cat (the 80-character line when no text is given). Switches bubbles on if needed. */
    say: (text: string = LONGEST_LINE, ms?: number): boolean => {
      if (!this.bubbles) this.actions.setBubbles(true);
      const line = text.slice(0, 80);
      return this.bubbles!.show(line, ms ?? Math.min(7000, 1200 + 55 * line.length));
    },
    setAB: (a: string, b: string): void => {
      if (VIEW_PRESET_IDS.includes(a)) this.config.ab.a = a;
      if (VIEW_PRESET_IDS.includes(b)) this.config.ab.b = b;
    },
    /** Flips between the A and B presets and shows which one is on, large, at the focal plane. */
    flipAB: (): PresetResult => {
      const next = this.state.abShowing === "a" ? "b" : "a";
      const id = this.config.ab[next];
      this.flipStartedAt = performance.now();
      const result = this.lg.setViews(id);
      this.state.views = this.config.lookingGlass.views;
      if (!result.ok) {
        this.flipStartedAt = 0;
        this.ui?.toast(result.reason ?? "refused");
        return result;
      }
      this.state.abShowing = next;
      this.flash(`${next.toUpperCase()}: ${id}`);
      return result;
    },
    enter: (): Promise<void> => this.lg.enter(),
    exit: (): Promise<void> => this.lg.exit(),
    toggleSession: (): Promise<void> => (this.lg.presenting ? this.lg.exit() : this.lg.enter()),
    requestDisplayAccess: (): Promise<void> => this.lg.requestDisplayAccess(),
    /** Change camera tunables (cm, degrees; same ranges as the URL parameters); values are pushed to the library at once. */
    tune: (changes: Partial<Pick<FrameConfig["lookingGlass"], "targetX" | "targetY" | "targetZ" | "targetDiam" | "fovDeg" | "pitchDeg" | "yawDeg" | "depthiness">>): void => {
      const lg = this.config.lookingGlass;
      if (changes.targetX !== undefined) lg.targetX = clamp(changes.targetX, -20, 20);
      if (changes.targetY !== undefined) lg.targetY = clamp(changes.targetY, -20, 40);
      if (changes.targetZ !== undefined) lg.targetZ = clamp(changes.targetZ, -30, 10);
      if (changes.targetDiam !== undefined) lg.targetDiam = clamp(changes.targetDiam, 2, 100);
      if (changes.fovDeg !== undefined) lg.fovDeg = clamp(changes.fovDeg, 1, 120);
      if (changes.pitchDeg !== undefined) lg.pitchDeg = clamp(changes.pitchDeg, -45, 45);
      if (changes.yawDeg !== undefined) lg.yawDeg = clamp(changes.yawDeg, -90, 90);
      if (changes.depthiness !== undefined) lg.depthiness = clamp(changes.depthiness, 0, 3);
      this.lg.pushViewControls();
    },
    resetTuning: (): void => {
      const d = defaultConfig().lookingGlass;
      this.actions.tune({ targetX: d.targetX, targetY: d.targetY, targetZ: d.targetZ, targetDiam: d.targetDiam, fovDeg: d.fovDeg, pitchDeg: d.pitchDeg, yawDeg: d.yawDeg, depthiness: d.depthiness });
      this.flash("tuning reset");
    },
    setFiltering: (filterMode: number, gaussianSigma = this.config.lookingGlass.gaussianSigma): void => {
      this.lg.setFiltering(filterMode, gaussianSigma);
      const lg = this.config.lookingGlass;
      this.flash(`filter ${lg.filterMode} · sigma ${lg.gaussianSigma.toFixed(4)}`);
    },
    /** World-space point (cm) for the cat to look at, overriding beats and perception; null hands it back. */
    setLookTarget: (x: number | null, y = 15, z = 150): void => this.living.actions.lookAt(x, y, z),
    /** Freeze or resume the cat's animation and the beats (rendering continues), for screenshots. */
    pauseAnimation: (paused: boolean): void => {
      this.paused = paused;
    },
    /**
     * Run the cat forward by `seconds` at once (in 1/60 s steps), then render as usual. Beats and
     * the stage keep real time. With pauseAnimation(true) this gives exact poses for screenshots.
     */
    advanceAnimation: (seconds: number): void => {
      const step = 1 / 60;
      const n = Math.max(1, Math.round(Math.min(30, seconds) / step));
      for (let k = 0; k < n; k++) this.cat.step(step);
    },
    /** Render one frame now, synchronously (with pauseAnimation(true) it only draws), so the canvas can be copied in the same task. */
    renderNow: (): void => this.frame(),
    exportQuery: (): string => toQueryString(this.config),
    /**
     * Copies window.__frame.lastBenchmark as JSON to the clipboard (and logs it).
     * Pass the window that has focus (the hologram popup, when keys come from it).
     */
    copyLastBenchmark: async (win: Window = window): Promise<string> => {
      if (!this.lastBenchmark) return "no benchmark to copy yet";
      const json = JSON.stringify(this.lastBenchmark, null, 2);
      console.info(json);
      try {
        await win.navigator.clipboard.writeText(json);
        return `copied last ${this.lastBenchmark.kind} (${json.length} characters)`;
      } catch (err) {
        return `copy failed (${describe(err)}); the JSON is in the console`;
      }
    },
    benchmark: async (options: BenchmarkOptions = {}): Promise<BenchmarkResult> => this.runBenchmark(() => runSweep(this.benchmarkHost, options)),
    soak: async (options: SoakOptions = {}): Promise<BenchmarkResult> => this.runBenchmark(() => runSoak(this.benchmarkHost, options)),
  };

  private async runBenchmark(run: () => Promise<BenchmarkResult>): Promise<BenchmarkResult> {
    if (this.state.benchmarkRunning) throw new Error("a benchmark is already running");
    this.state.benchmarkRunning = true;
    try {
      const result = await run();
      this.lastBenchmark = result;
      this.benchmarkText = formatResult(result);
      console.table(result.kind === "sweep" ? result.rows : result.soak);
      console.info("benchmark conditions", result.conditions);
      if (window.__frame) window.__frame.lastBenchmark = result;
      return result;
    } catch (err) {
      this.benchmarkText = `benchmark failed: ${describe(err)}`;
      throw err;
    } finally {
      this.state.benchmarkRunning = false;
      this.state.views = this.config.lookingGlass.views;
      this.ui?.refresh();
    }
  }

  private readonly benchmarkHost: BenchmarkHost = {
    stats: this.frameStats,
    resolvePreset: (id) => findViewPreset(id, this.lg.sideLimit()),
    checkPreset: (p) => this.lg.checkPreset(p),
    setViews: (id) => {
      const r = this.lg.setViews(id);
      this.state.views = this.config.lookingGlass.views;
      return r;
    },
    currentViews: () => this.config.lookingGlass.views,
    isPresenting: () => this.lg.presenting,
    enter: () => this.lg.enter(),
    drawCallsPerFrame: () => this.drawCalls,
    progress: (text) => {
      this.benchmarkText = text;
      this.ui?.refresh();
    },
    conditions: () => ({
      xrSessionActive: this.lg.presenting,
      pageVisible: document.visibilityState === "visible",
      hasFocus: document.hasFocus(),
      device: this.lg.status.serial || "none (simulated calibration)",
      popup: this.lg.status.popup,
      inlineView: this.state.inline,
      backdrop: this.state.backdrop,
      testChart: this.state.testChart,
      calibration: `${this.lg.status.calibrationSource} ${this.lg.status.serial || "(none)"}`,
      gpuTimer: this.gpuTimer.available,
      userAgent: navigator.userAgent,
      devicePixelRatio: window.devicePixelRatio,
      screen: `${screen.width}x${screen.height}`,
      maxQuiltSide: this.lg.sideLimit(),
    }),
  };
}

declare global {
  interface Window {
    __frame?: ReturnType<typeof import("./debug").buildFrameHook>;
  }
}

async function boot(): Promise<void> {
  const config = defaultConfig();
  const warnings = applyUrlOverrides(config, window.location.search);
  // The cat must be a bench entry that exists; otherwise fall back to the default (or the first found).
  if (!CatHost.hasEntry(config.cat.entry)) {
    const ids = CatHost.entryIds();
    const fallback = CatHost.hasEntry(DEFAULT_CAT_ENTRY) ? DEFAULT_CAT_ENTRY : ids[0] ?? DEFAULT_CAT_ENTRY;
    warnings.push(`no cat entry "${config.cat.entry}", showing ${fallback}`);
    config.cat.entry = fallback;
  }
  // Kiosk mode: black, no panel, no cursor, and the popup guards in place before the library loads.
  const guards = config.kiosk ? installKioskGuards() : null;
  if (config.kiosk) document.documentElement.classList.add("kiosk");
  if (warnings.length && config.kiosk) console.warn(`[kiosk] ignored in the address: ${warnings.join("; ")}`);
  // Offline mode (the loop maker): no popup, and the library's socket to Bridge fails at once.
  if (config.offline) {
    installKioskGuards();
    blockBridgeSocket();
    if (warnings.length) console.warn(`[offline] ${warnings.join("; ")}`);
  }
  const panel = document.getElementById("panel");
  if (panel) panel.textContent = "Loading the Looking Glass library…";
  const lg = await LookingGlass.create(config);
  const app = new FrameApp(config, lg, warnings);
  if (guards) app.kiosk = new KioskController(app, guards);
  else if (!config.offline) app.ui = installDebug(app);
  exposeFrameHook(app);
  app.start();
  app.kiosk?.start();
}

boot().catch((err: unknown) => {
  const el = document.getElementById("panel");
  if (el) el.textContent = `Failed to start: ${describe(err)}`;
  console.error(err);
  // Unattended: a page that failed to start tries again in 30 s.
  if (new URLSearchParams(location.search).get("kiosk") === "1") setTimeout(() => location.reload(), 30_000);
});
