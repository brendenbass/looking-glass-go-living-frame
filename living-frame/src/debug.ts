import { VIEW_PRESET_IDS, VIEW_PRESETS } from "./config";
import { TEST_EVENT_TYPES } from "./contract";
import type { BenchmarkResult } from "./benchmark";
import type { FrameApp } from "./main";
import { buildPanel, type Panel } from "./ui/panel";

export interface DebugUi {
  refresh(): void;
  toast(text: string): void;
}

/** window.__frame: live config, state, stats and actions for browser automation. */
export function buildFrameHook(app: FrameApp) {
  return {
    config: app.config,
    state: app.state,
    stats: app.stats,
    lookingGlass: app.lg.status,
    presets: { table: VIEW_PRESETS, ids: VIEW_PRESET_IDS },
    actions: { ...app.actions, ...app.living.actions },
    /** Live perception, reflex, director, stage and beat state (read-only views). */
    living: app.living,
    /** The cat on stage: entry id, instance, placement, reach (read-only view). */
    cat: app.cat,
    /** Kiosk mode's live status (guards, session restarts, wake lock, heartbeat), or null outside kiosk mode. */
    kiosk: app.kiosk?.status ?? null,
    /** Speech bubbles, or null while they are off (the default). */
    get bubbles() {
      return app.bubbles;
    },
    /** Offline mode only (`?offline=1`, src/offline.ts): what the loop maker drives. */
    ...(app.offline ? { offline: app.offline.api } : {}),
    setBackdrop: app.actions.setBackdrop,
    setViews: app.actions.setViews,
    setInlineView: app.actions.setInlineView,
    enter: app.actions.enter,
    exit: app.actions.exit,
    lastBenchmark: null as BenchmarkResult | null,
  };
}

/** Keyboard shortcuts, shown in the Help section: [keys, what they do]. */
export const KEY_HELP: readonly (readonly [string, string])[] = [
  ["O", "show or hide this panel"],
  ["L", "enter or exit the Looking Glass session"],
  ["G", "ask for display (window management) access"],
  ["V / ⇧V", "next / previous quilt preset"],
  ["X", "flip between the A and B presets"],
  ["I", "inline view: lenticular, centre, quilt"],
  ["B", "backdrop: shelf, black, none"],
  ["/", "lights on / lights off (the bench's two presets)"],
  ["T", "test chart instead of the cat"],
  ["M", "stepped or smooth animation"],
  ["[ ]", "depth strength down / up"],
  ["- =", "scene size larger / smaller"],
  ["↑ ↓", "focus height up / down 0.2 cm"],
  [", .", "focal plane back / forward 0.2 cm"],
  ["9 0", "field of view down / up 1°"],
  ["P / ⇧P", "camera pitch up / down 1°"],
  ["F", "view blending mode 0-3"],
  ["; '", "blending width down / up"],
  ["R", "reset tuning"],
  ["C", "copy the tuned URL"],
  ["K / ⇧K", "preset sweep / 3-minute soak"],
  ["J", "copy the last benchmark as JSON"],
  ["E", "camera on or off"],
  ["\\", "microphone on or off"],
  ["Q", "simulated viewer (the pointer is the person)"],
  ["N / ⇧N", "simulated person 1 / 2 enters or leaves"],
  ["Z / ⇧Z", "simulated person nearer / farther (or the wheel)"],
  ["U", "simulated wave"],
  ["H", "simulated camera stall on or off"],
  ["1 - 8", "fire a test event at the director: " + TEST_EVENT_TYPES.join(", ")],
  ["Y / ⇧Y", "local sample beat for the next / previous action"],
];

/** Keys the library itself uses on its canvases (it pans the camera with WASD). */
const LIBRARY_KEYS = new Set(["w", "a", "s", "d"]);

export function installDebug(app: FrameApp): DebugUi {
  const toastEl = document.getElementById("toast")!;
  let toastTimer = 0;
  const living = app.living.actions;

  const toast = (text: string): void => {
    toastEl.textContent = text;
    toastEl.classList.add("visible");
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl.classList.remove("visible"), 1400);
  };

  const copyTunedUrl = (): void => {
    const url = `${location.origin}${location.pathname}${app.actions.exportQuery()}`;
    console.info(`tuned URL: ${url}`);
    panel.showTunedUrl(url);
    void navigator.clipboard?.writeText(url).then(() => toast("tuned URL copied"), () => toast("tuned URL is in the panel"));
  };

  const nudge = (key: string, shift: boolean): boolean => {
    const lg = app.config.lookingGlass;
    switch (key) {
      case "[": app.actions.tune({ depthiness: lg.depthiness - 0.05 }); break;
      case "]": app.actions.tune({ depthiness: lg.depthiness + 0.05 }); break;
      case "-": case "_": app.actions.tune({ targetDiam: lg.targetDiam * 1.03 }); break;
      case "=": case "+": app.actions.tune({ targetDiam: lg.targetDiam / 1.03 }); break;
      case "ArrowUp": app.actions.tune({ targetY: lg.targetY + 0.2 }); break;
      case "ArrowDown": app.actions.tune({ targetY: lg.targetY - 0.2 }); break;
      case ",": case "<": app.actions.tune({ targetZ: lg.targetZ - 0.2 }); break;
      case ".": case ">": app.actions.tune({ targetZ: lg.targetZ + 0.2 }); break;
      case "9": app.actions.tune({ fovDeg: lg.fovDeg - 1 }); break;
      case "0": app.actions.tune({ fovDeg: lg.fovDeg + 1 }); break;
      case "p": case "P": app.actions.tune({ pitchDeg: lg.pitchDeg + (shift ? -1 : 1) }); break;
      case ";": app.actions.setFiltering(lg.filterMode, lg.gaussianSigma / 1.25); break;
      case "'": app.actions.setFiltering(lg.filterMode, lg.gaussianSigma * 1.25); break;
      default: return false;
    }
    return true;
  };

  const onKey = (e: KeyboardEvent): void => {
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    // Sliders, lists and text fields keep their own keys.
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "SELECT" || t.tagName === "TEXTAREA")) {
      if (e.key === "Escape") t.blur();
      return;
    }
    const key = e.key;
    if (LIBRARY_KEYS.has(key.toLowerCase())) return;
    if (nudge(key, e.shiftKey)) {
      e.preventDefault();
      refresh();
      return;
    }
    if (e.repeat) return;
    const lg = app.config.lookingGlass;
    switch (key.toLowerCase()) {
      case "l": void app.actions.toggleSession(); break;
      case "g": void app.actions.requestDisplayAccess(); break;
      case "b": app.actions.cycleBackdrop(); break;
      case "v": app.actions.cycleViews(e.shiftKey ? -1 : 1); break;
      case "i": app.actions.cycleInlineView(); break;
      case "m": app.actions.setStepped(!app.state.stepped); break;
      case "x": app.actions.flipAB(); break;
      case "t": app.actions.setTestChart(!app.state.testChart); break;
      case "/": case "?": app.actions.toggleLighting(); break;
      case "\\": void living.toggleMicrophone(); break;
      case "o": panel.setVisible(!panel.visible); break;
      case "f": app.actions.setFiltering((lg.filterMode + 1) % 4); break;
      case "r": app.actions.resetTuning(); break;
      case "c": copyTunedUrl(); break;
      case "j": {
        const view = e.view as Window | null;
        void app.actions.copyLastBenchmark(view ?? window).then((msg) => toast(msg));
        break;
      }
      case "k":
        if (e.shiftKey) void app.actions.soak({ minutes: 3, sampleEveryS: 10 }).catch(() => {});
        else void app.actions.benchmark().catch(() => {});
        break;
      case "e": void living.toggleCamera(); break;
      case "q": living.toggleSimulation(); break;
      case "n": living.simulatePerson(e.shiftKey ? 1 : 0); break;
      case "u": living.simulateGesture("wave"); break;
      case "h": living.simulateStall(!app.living.simulator.stalled); break;
      case "z": living.simulateDistance(app.living.simulator.distanceM * (e.shiftKey ? 1.15 : 1 / 1.15)); break;
      case "y":
        if (e.shiftKey) living.previousSampleBeat();
        else living.playSampleBeat();
        break;
      case "1": case "2": case "3": case "4": case "5": case "6": case "7": case "8":
        living.sendEvent(TEST_EVENT_TYPES[Number(key) - 1]!);
        break;
      default: return;
    }
    e.preventDefault();
    refresh();
  };

  const panel: Panel = buildPanel(app, { toast, copyTunedUrl });
  const refresh = (): void => panel.refresh();

  window.addEventListener("keydown", onKey);
  app.lg.onPopupOpened = (popup) => {
    // Keys keep working when the hologram window on the Go has focus.
    popup.document.addEventListener("keydown", onKey);
  };
  installPointer(app);
  refresh();
  return { refresh, toast };
}

/** In simulation, the pointer over the page is the viewer: x = angle, y = elevation; the wheel is distance. */
function installPointer(app: FrameApp): void {
  const stage = document.getElementById("stage")!;
  window.addEventListener("pointermove", (e) => {
    if (!app.living.simulator.enabled) return;
    const r = stage.getBoundingClientRect();
    if (r.width <= 0) return;
    app.living.actions.simulatePointer((e.clientX - r.left) / r.width, (e.clientY - r.top) / r.height);
  });
  stage.addEventListener("wheel", (e) => {
    if (!app.living.simulator.enabled) return;
    e.preventDefault();
    const sim = app.living.simulator;
    sim.setDistance(sim.distanceM * Math.exp(e.deltaY * 0.0015));
  }, { passive: false });
}

/** One-line description of where the calibration comes from and what the hologram is doing. */
export function statusLine(app: FrameApp): string {
  const s = app.lg.status;
  if (app.state.contextLost) return "WebGL context lost: session ended, default preset restored.";
  if (s.library === "failed") return `Looking Glass library failed to load (${s.libraryError}); plain view only.`;
  if (s.library === "loading") return "Loading Looking Glass library…";
  const cal = s.calibrationSource === "bridge" ? `live calibration ${s.serial}`
    : s.calibrationSource === "saved" ? `saved calibration ${s.serial}`
      : app.config.calibration === "simulated" ? "simulated calibration (forced by URL)" : "simulated calibration (no saved file)";
  const bridge =
    s.bridgeOverridden ? `Saved calibration ${s.serial} forced by URL (Bridge's live one ignored)`
      : s.calibrationSource === "bridge" ? `Looking Glass ${s.serial} via Bridge (${cal})`
        : s.bridge === "unreachable" ? `Bridge not running: using ${cal}`
          : s.bridge === "connecting" || s.bridge === "not started" ? `Bridge: connecting… (${cal} meanwhile)`
            : s.device === "none" ? `Bridge has no Looking Glass: using ${cal}`
              : `Bridge: waiting for calibration… (${cal} meanwhile)`;
  const xr = app.lg.presenting ? `hologram on (${app.state.views} views)` : s.xr === "unavailable" ? "XR unavailable" : "plain view";
  return `${bridge} · ${xr}`;
}

export function exposeFrameHook(app: FrameApp): void {
  window.__frame = buildFrameHook(app);
}
