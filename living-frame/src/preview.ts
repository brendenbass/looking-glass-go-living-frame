/**
 * The live preview (`?offline=1&preview=1`): any offline scene played flat (the centre view) in
 * real time in a browser on the Mac, with a time slider and a pause. For arranging and timing; the
 * Go is still where a look is judged.
 *
 * It drives the page through the same calls the loop maker makes (`resetCat`, `setShow`, `step`,
 * src/offline.ts), on the same clock (30 frames a second, the cat in its fixed steps), so a frame
 * here is the loop maker's frame of the same number, seen through the centre view. It never enters
 * the Looking Glass session and posts nothing anywhere.
 *
 * - Plain scene (the cat, the weather hologram, the snow globe, the nativity): frames from 0, as
 *   `--action none`. The slider is `previewS` long, or the snow globe's loop, or the nativity's
 *   whole take (arriving, one loop, leaving), or 14 s.
 * - `show=weather`: the weather show's script (`weather-show/show-timeline.json`) as the loop
 *   maker's `--timeline` films it: the unfilmed cycles first, then the filmed cycle on the slider,
 *   the cat's plays at their frames. The script's page settings are added to the address if missing.
 * - Moving back in time starts the scene again from frame 0 and steps forward (the cat only runs
 *   forward), which takes a moment for a long script.
 */
import type { WebGLRenderer } from "three";
import type { FrameConfig } from "./config";
import type { LookingGlass } from "./lookingGlass";
import { stepsForFrame, type GlobeState, type OfflineController, type WeatherState } from "./offline";
import { catDirector, frameAt, missingSettings, parseShowScript, showArgs, type ShowScript } from "./previewTimeline";

/** What the preview needs from the page (FrameApp). */
export interface PreviewHost {
  readonly config: FrameConfig;
  readonly renderer: WebGLRenderer;
  readonly lg: LookingGlass;
  readonly urlWarnings: readonly string[];
  drawStill(roomTimeS: number): void;
  globeState(): GlobeState;
  nativityState(): GlobeState;
  weatherState(): WeatherState;
}

const FPS = 30;
const BAR_PX = 64;

export class PreviewController {
  private fps = FPS;
  private lengthS = 14;
  private t = 0;
  private playing = true;
  private lastNow = -1;
  /** The last frame stepped (slider frames), -1 before the first. */
  private frame = -1;
  /** Take frames stepped before the slider's frame 0 (a script's unfilmed cycles). */
  private offset = 0;
  private script: ShowScript | null = null;
  private director: ReturnType<typeof catDirector> | null = null;
  private ready = false;
  private busy = false;
  private status = "loading…";
  private drawCalls = 0;
  private triangles = 0;
  private readonly ui: { bar: HTMLElement; play: HTMLButtonElement; slider: HTMLInputElement; time: HTMLElement; info: HTMLElement };

  constructor(private readonly host: PreviewHost, private readonly offline: OfflineController) {
    this.ui = this.buildUi();
    this.layout();
    window.addEventListener("resize", () => this.layout());
    window.addEventListener("keydown", (e) => this.onKey(e));
    void this.init().catch((err: unknown) => {
      this.status = `failed: ${err instanceof Error ? err.message : String(err)}`;
      this.refreshUi();
      console.error(err);
    });
  }

  private async init(): Promise<void> {
    const show = this.host.config.preview?.show ?? null;
    if (show === "weather") {
      const raw = (await import("../../weather-show/show-timeline.json?raw")).default;
      const script = parseShowScript(JSON.parse(raw));
      const missing = missingSettings(location.search, script.page);
      if (missing) {
        this.status = "adding the script's page settings…";
        this.refreshUi();
        location.replace(`${location.pathname}${location.search}&${missing}`);
        return;
      }
      this.script = script;
      this.fps = script.fps;
      this.lengthS = script.cycleFrames / script.fps;
      this.offset = script.prerollCycles * script.cycleFrames;
    } else {
      const g = this.host.config.globe;
      const n = this.host.config.nativity;
      this.lengthS = this.host.config.preview?.seconds ?? (g ? g.loopS : n ? n.arriveS + n.loopS + n.leaveS : 14);
    }
    this.status = "starting the page…";
    this.refreshUi();
    await this.offline.api.ready(120_000);
    this.ui.slider.max = String(Math.max(0, Math.round(this.lengthS * this.fps) - 1));
    await this.reset();
    this.ready = true;
    this.status = "";
  }

  /** The scene back at the take's start (and through a script's unfilmed cycles). */
  private async reset(): Promise<void> {
    this.busy = true;
    try {
      const api = this.offline.api;
      await api.resetCat();
      if (this.script) {
        await api.setShow(showArgs(this.script));
        this.director = catDirector(this.script);
        if (this.offset > 0) {
          this.status = `stepping through ${this.offset} unfilmed frames…`;
          this.refreshUi();
          await new Promise((r) => setTimeout(r, 0));
        }
        for (let k = 0; k < this.offset; k++) this.stepTake(k);
      }
      this.frame = -1;
      this.status = "";
    } finally {
      this.busy = false;
    }
  }

  /** One take frame, as the loop maker steps it (the script's plays, if any, at that frame). */
  private stepTake(k: number): void {
    const api = this.offline.api;
    const frameMs = (k * 1000) / this.fps;
    const toStep = stepsForFrame(k, this.fps);
    const plays = this.director ? this.director.plays(k) : [];
    let r = plays.length ? null : api.step({ frameMs, toStep, play: null });
    for (const p of plays) r = api.step({ frameMs, toStep, play: p });
    this.director?.observe(r?.action ?? null);
  }

  readonly onAnimationFrame = (): void => {
    const now = performance.now();
    const dt = this.lastNow < 0 ? 0 : Math.min(0.25, (now - this.lastNow) / 1000);
    this.lastNow = now;
    if (this.ready && !this.busy) {
      if (this.playing) {
        this.t += dt;
        if (this.t >= this.lengthS) this.t -= this.lengthS * Math.floor(this.t / this.lengthS);
      }
      const target = frameAt(this.t, this.fps, this.lengthS);
      if (target < this.frame) {
        void this.reset();
        return;
      }
      while (this.frame < target) {
        this.frame++;
        this.stepTake(this.offset + this.frame);
      }
    }
    this.host.drawStill(this.offline.roomTimeS);
    this.drawCalls = this.host.renderer.info.render.calls;
    this.triangles = this.host.renderer.info.render.triangles;
    this.refreshUi();
  };

  private seekFrame(k: number): void {
    const frames = Math.round(this.lengthS * this.fps);
    const f = ((k % frames) + frames) % frames;
    this.t = (f + 0.5) / this.fps;
  }

  private onKey(e: KeyboardEvent): void {
    if (e.key === " ") {
      this.playing = !this.playing;
    } else if (e.key === "ArrowRight" || e.key === "ArrowLeft") {
      this.playing = false;
      this.seekFrame(Math.max(0, this.frame) + (e.key === "ArrowRight" ? 1 : -1));
    } else if (e.key === "Home") {
      this.seekFrame(0);
    } else return;
    e.preventDefault();
  }

  private buildUi() {
    document.getElementById("panel")?.setAttribute("hidden", "");
    document.body.style.background = "#111";
    document.body.style.margin = "0";
    const bar = document.createElement("div");
    bar.id = "preview-bar";
    bar.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:${BAR_PX}px;display:flex;align-items:center;gap:12px;padding:0 14px;box-sizing:border-box;background:#1c1c1e;color:#ddd;font:13px system-ui,sans-serif;z-index:10`;
    const play = document.createElement("button");
    play.style.cssText = "width:72px;height:32px;font:13px system-ui,sans-serif";
    play.addEventListener("click", () => {
      this.playing = !this.playing;
    });
    const slider = document.createElement("input");
    slider.type = "range";
    slider.min = "0";
    slider.max = "0";
    slider.step = "1";
    slider.style.cssText = "flex:1;min-width:120px";
    slider.addEventListener("input", () => {
      this.playing = false;
      this.seekFrame(Number(slider.value));
    });
    const time = document.createElement("span");
    time.style.cssText = "min-width:190px;font-variant-numeric:tabular-nums";
    const info = document.createElement("span");
    info.style.cssText = "max-width:38%;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:#999";
    bar.append(play, slider, time, info);
    document.body.append(bar);
    return { bar, play, slider, time, info };
  }

  private layout(): void {
    const h = Math.max(160, window.innerHeight - BAR_PX - 16);
    const s = this.host.lg.status;
    const aspect = s.screenW > 0 && s.screenH > 0 ? s.screenW / s.screenH : 9 / 16;
    let w = h * aspect;
    let hh = h;
    if (w > window.innerWidth - 16) {
      w = window.innerWidth - 16;
      hh = w / aspect;
    }
    const r = this.host.renderer;
    r.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
    r.setSize(Math.round(w), Math.round(hh), true);
    const el = r.domElement;
    el.style.position = "fixed";
    el.style.left = `${Math.round((window.innerWidth - w) / 2)}px`;
    el.style.top = "8px";
  }

  private refreshUi(): void {
    const { play, slider, time, info } = this.ui;
    play.textContent = this.playing ? "Pause" : "Play";
    const frames = Math.max(1, Math.round(this.lengthS * this.fps));
    const f = Math.max(0, this.frame);
    if (document.activeElement !== slider) slider.value = String(f);
    time.textContent = this.status || `frame ${f} / ${frames} · ${(f / this.fps).toFixed(2)} of ${this.lengthS.toFixed(2)} s`;
    const g = this.host.globeState();
    const n = this.host.nativityState();
    const w = this.host.weatherState();
    const scene = this.script ? "weather show script" : g.status !== "none" ? `snow globe ${g.status}` : n.status !== "none" ? `nativity ${n.status}` : w.status !== "none" ? `weather ${w.status}` : "cat";
    const warn = this.host.urlWarnings.length ? ` · ${this.host.urlWarnings.join("; ")}` : "";
    info.textContent = `${scene} · ${this.drawCalls} draw calls, ${this.triangles} triangles per view${warn}`;
  }
}
