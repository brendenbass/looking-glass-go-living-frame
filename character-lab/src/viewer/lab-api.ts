/**
 * `window.__lab`: the agent-facing API. Everything here works in a hidden, throttled tab: captures
 * render synchronously from fresh instances with fixed steps, and `step()`/`render()` drive the live
 * view without requestAnimationFrame.
 */
import { Vector3 } from "three";
import type { Action, Mood } from "../api";
import { LAB_VERSION, SHEET_KINDS, sheetKindsFor, type Lighting, type SheetKind, type ViewId, type WallMode } from "../protocol";
import type { CaptureResult } from "./capture";
import type { LiveView } from "./main";

export interface CaptureRequest {
  /** Entry id (default: the entry shown, or the first one). */
  entry?: string;
  /** Two entry ids: render both sheets side by side. */
  compare?: string[];
  /** Onion skin action (default paw_wave). */
  action?: Action;
  /** Onion skin view (default front). */
  view?: ViewId;
  /** Onion skin lighting preset (default "on"). Turnaround and pose sheets always show both. */
  lighting?: Lighting;
  /** Subset of views for turnaround/pose/silhouette sheets. */
  views?: ViewId[];
  /** Subset of actions for pose/silhouette sheets. */
  actions?: Action[];
  /** Turnaround: "rest" (default: as built; the bind pose for a contract 2 cat) or "idle". */
  pose?: "rest" | "idle";
  /** Write the PNG to character-lab/captures/<entry>/<kind>.png via the dev server. */
  save?: boolean;
  /** Trigger a browser download of the PNG. */
  download?: boolean;
}

export type CaptureMeta = Omit<CaptureResult, "dataUrl"> & { savedTo?: string };

export interface LabApi {
  version: string;
  entries: string[];
  sheetKinds: readonly SheetKind[];
  /** Returns the PNG data URL; metadata (size, sha256, savedTo) lands in `lastCapture`. */
  capture(kind: SheetKind, request?: CaptureRequest): Promise<string>;
  turnaround(request?: CaptureRequest): Promise<string>;
  poseSheet(request?: CaptureRequest): Promise<string>;
  onionSkin(request?: CaptureRequest): Promise<string>;
  silhouettes(request?: CaptureRequest): Promise<string>;
  /** Contract 3: walk strips (side and front), the top-down path plot, the wall-crossing strips. */
  walkSheet(request?: CaptureRequest): Promise<string>;
  pathSheet(request?: CaptureRequest): Promise<string>;
  crossingSheet(request?: CaptureRequest): Promise<string>;
  /** Every sheet the entries' contract has (7 for contract 3, 4 for contract 2); metadata only. */
  captureAll(request?: CaptureRequest): Promise<CaptureMeta[]>;
  lastCapture: CaptureMeta | null;
  lastCaptures: CaptureMeta[];
  // live view (null-safe: these do nothing in capture mode)
  state(): unknown;
  stats(): unknown;
  play(action: Action): void;
  setMood(mood: Mood): void;
  setView(view: ViewId): void;
  setTurntable(on: boolean): void;
  setLighting(mode: Lighting): void;
  /** Contract 3 walls shown or not (a backdrop without walls). */
  setWalls(mode: WallMode): void;
  setLookTarget(point: [number, number, number] | null): void;
  releaseLook(): void;
  /** Advance the live simulation by `seconds` in fixed steps and render once. */
  step(seconds: number): number;
  render(): void;
  /** PNG data URL of the live canvas as it is now (render first). */
  snapshot(request?: { save?: boolean; name?: string }): Promise<string>;
}

declare global {
  interface Window {
    __lab: LabApi;
  }
}

export function installLabApi(deps: {
  runCapture: (kind: SheetKind, request: CaptureRequest) => Promise<CaptureResult & { savedTo?: string }>;
  getLive: () => LiveView | null;
  entries: string[];
  contracts: (request: CaptureRequest) => Promise<number[]>;
}): void {
  const live = deps.getLive;
  const api: LabApi = {
    version: LAB_VERSION,
    entries: deps.entries,
    sheetKinds: SHEET_KINDS,
    lastCapture: null,
    lastCaptures: [],
    async capture(kind, request = {}) {
      const r = await deps.runCapture(kind, request);
      const { dataUrl, ...meta } = r;
      api.lastCapture = meta;
      return dataUrl;
    },
    turnaround: (r) => api.capture("turnaround", r),
    poseSheet: (r) => api.capture("pose", r),
    onionSkin: (r) => api.capture("onion", r),
    silhouettes: (r) => api.capture("silhouette", r),
    walkSheet: (r) => api.capture("walk", r),
    pathSheet: (r) => api.capture("path", r),
    crossingSheet: (r) => api.capture("crossing", r),
    async captureAll(request = {}) {
      const out: CaptureMeta[] = [];
      const contracts = await deps.contracts(request);
      for (const k of sheetKindsFor(Math.max(2, ...contracts))) {
        await api.capture(k, request);
        if (api.lastCapture) out.push(api.lastCapture);
      }
      api.lastCaptures = out;
      return out;
    },
    state: () => live()?.state() ?? null,
    stats: () => live()?.stats ?? null,
    play: (a) => live()?.play(a),
    setMood: (m) => live()?.setMood(m),
    setView: (v) => live()?.setView(v),
    setTurntable: (on) => live()?.setTurntable(on),
    setLighting: (mode) => live()?.setLighting(mode),
    setWalls: (mode) => live()?.setWalls(mode),
    setLookTarget: (p) => live()?.setLookTarget(p ? new Vector3(p[0], p[1], p[2]) : null),
    releaseLook: () => live()?.releaseLook(),
    step(seconds) {
      const v = live();
      if (!v) return 0;
      const n = v.advance(seconds);
      v.render();
      return n;
    },
    render: () => live()?.render(),
    async snapshot(request = {}) {
      const v = live();
      if (!v) throw new Error("no live view");
      const dataUrl = v.snapshot();
      if (request.save) {
        const name = `${v.entries.map((e) => e.id).join("-vs-")}/live-${request.name ?? "snapshot"}.png`;
        await fetch("/__lab/save", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ name, dataUrl }) });
      }
      return dataUrl;
    },
  };
  window.__lab = api;
}
