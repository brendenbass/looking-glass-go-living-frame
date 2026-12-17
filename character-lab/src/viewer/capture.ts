/**
 * Deterministic capture sheets. Every sheet is rendered by a dedicated WebGLRenderer (its own
 * canvas, pixel ratio 1, fixed sizes) from fresh instances stepped with the fixed time step
 * `SIM_DT`, so the result does not depend on the display's frame rate, on what the live view is
 * doing, or on the tab being hidden (no requestAnimationFrame, no timers).
 *
 * Every cell is rendered on the entry's own contract layout (contract 3: the walking cat's stage;
 * contract 2: the old recess) with that contract's framing. The walk, path and crossing sheets need
 * a walking cat; for a contract 2 entry they come out as a short "not applicable" sheet.
 */
import { PerspectiveCamera, Quaternion, Scene, Vector3, WebGLRenderer, type Object3D } from "three";
import { ACTIONS, CONTRACT2_ACTIONS, LAB_RULES, PAW_BONES, SPOTS, STAGE_CM, TARGET_HEIGHT_CM, entryContractVersion, spotPosition, travelSpot, type Action, type EntryModule } from "../api";
import {
  CROSSING_PROTOCOL,
  LAB_VERSION,
  LIGHTINGS,
  LIGHTING_LABEL,
  ONION_PROTOCOL,
  PATH_PROTOCOL,
  POSE_PROTOCOL,
  POSE_PROTOCOL_V2,
  SEED,
  SHEET,
  SIM_DT,
  VIEW_DEFS,
  WALK_PROTOCOL,
  type Lighting,
  type PoseKey,
  type SheetKind,
  type ViewId,
  type WallMode,
} from "../protocol";
import { makeCamera, placeCamera } from "./camera";
import { Cast } from "./cast";
import { buildStage, configureRenderer, type Stage } from "./stage";

export interface CaptureOptions {
  /** Onion skin: which action (default `paw_wave`). */
  action?: Action;
  /** Onion skin: which view (default `front`). */
  view?: ViewId;
  /** Onion skin: which lighting preset (default `on`). */
  lighting?: Lighting;
  /** Subset of views (default: the protocol's). */
  views?: ViewId[];
  /** Subset of actions for pose and silhouette sheets (default: all of the entry's contract). */
  actions?: Action[];
  /** Turnaround pose: the rest pose (default) or idle after the pre-roll. */
  pose?: "rest" | "idle";
  /** Contract 3 walls for live-style renders (default on; the crossing sheet sets its own). */
  walls?: WallMode;
}

export interface SheetEntry {
  id: string;
  mod: EntryModule;
}

export interface CaptureResult {
  kind: SheetKind;
  entries: string[];
  width: number;
  height: number;
  dataUrl: string;
  sha256: string;
  fileName: string;
}

type Mode = "stage" | "alpha";

function runFor(cast: Cast, seconds: number): void {
  const n = Math.round(seconds / SIM_DT);
  for (let i = 0; i < n; i++) cast.step(SIM_DT);
}

function poseKey(cast: Cast, action: Action): PoseKey {
  if (cast.contract >= 3) return POSE_PROTOCOL.keys[action];
  return POSE_PROTOCOL_V2.keys[action as keyof typeof POSE_PROTOCOL_V2.keys] ?? { at: 1 };
}

/** The pose protocol up to (but not including) the key-moment wait. */
function startAction(cast: Cast, action: Action): void {
  const key = poseKey(cast, action);
  const proto = cast.contract >= 3 ? POSE_PROTOCOL : POSE_PROTOCOL_V2;
  cast.setMood(proto.mood);
  cast.play("idle");
  runFor(cast, proto.preRoll);
  if (key.setup) {
    cast.play(key.setup.action);
    runFor(cast, key.setup.hold);
  }
  cast.play(action);
}

async function sha256Hex(dataUrl: string): Promise<string> {
  const bin = atob(dataUrl.slice(dataUrl.indexOf(",") + 1));
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  const digest = await crypto.subtle.digest("SHA-256", bytes);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

function newSheet(width: number, height: number): { canvas: HTMLCanvasElement; g: CanvasRenderingContext2D } {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext("2d")!;
  g.fillStyle = SHEET.background;
  g.fillRect(0, 0, width, height);
  return { canvas, g };
}

function text(g: CanvasRenderingContext2D, s: string, x: number, y: number, size = 13, align: CanvasTextAlign = "left", color: string = SHEET.ink): void {
  g.fillStyle = color;
  g.font = `${size}px ui-monospace, Menlo, monospace`;
  g.textAlign = align;
  g.textBaseline = "middle";
  g.fillText(s, x, y);
}

const KIND_LABEL: Record<SheetKind, string> = {
  turnaround: "turnaround",
  pose: "pose sheet",
  onion: "onion skin",
  silhouette: "silhouettes",
  walk: "walk strips",
  path: "top-down path",
  crossing: "wall crossings",
};

const PAW_COLORS = ["#d2552d", "#2d7fd2", "#c9a227", "#3aa05a"];

export class Capturer {
  private renderer: WebGLRenderer | null = null;
  private scene = new Scene();
  private stage: Stage | null = null;
  private camera: PerspectiveCamera = makeCamera();
  private scratch: HTMLCanvasElement | null = null;

  private ensure(): { renderer: WebGLRenderer; stage: Stage } {
    if (!this.renderer || !this.stage) {
      const canvas = document.createElement("canvas");
      this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
      this.renderer.setPixelRatio(1);
      configureRenderer(this.renderer);
      this.stage = buildStage();
      this.scene.add(this.stage.group);
    }
    return { renderer: this.renderer, stage: this.stage };
  }

  private makeCast(entry: SheetEntry): Cast {
    const { stage } = this.ensure();
    const cast = new Cast(entry.id, entry.mod, stage);
    this.scene.add(cast.group);
    return cast;
  }

  private renderCell(cast: Cast, view: ViewId, w: number, h: number, mode: Mode, lighting: Lighting, walls: WallMode = "on"): HTMLCanvasElement {
    const { renderer, stage } = this.ensure();
    renderer.setSize(w, h, false);
    placeCamera(this.camera, view, w / h, 0, cast.framing);
    const alpha = mode === "alpha";
    stage.setLighting(lighting);
    stage.setLayout(cast.contract);
    stage.setWalls(walls);
    stage.setSetVisible(!alpha);
    cast.setShadowAllowed(!alpha);
    this.scene.background = alpha ? null : stage.background;
    renderer.setClearColor(0x000000, 0);
    renderer.render(this.scene, this.camera);
    stage.setSetVisible(true);
    stage.setWalls("on");
    cast.setShadowAllowed(true);
    return renderer.domElement;
  }

  private silhouette(source: HTMLCanvasElement, w: number, h: number): HTMLCanvasElement {
    if (!this.scratch) this.scratch = document.createElement("canvas");
    const c = this.scratch;
    c.width = w;
    c.height = h;
    const g = c.getContext("2d", { willReadFrequently: true })!;
    g.clearRect(0, 0, w, h);
    g.drawImage(source, 0, 0);
    const img = g.getImageData(0, 0, w, h);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      const v = 255 - d[i + 3]!;
      d[i] = v;
      d[i + 1] = v;
      d[i + 2] = v;
      d[i + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  }

  private header(g: CanvasRenderingContext2D, width: number, entry: string, kind: SheetKind, extra: string, contract: number): void {
    g.fillStyle = SHEET.ink;
    g.fillRect(0, 0, width, SHEET.header);
    text(g, `${entry} · ghost cat · ${KIND_LABEL[kind]}`, 10, SHEET.header / 2, 15, "left", "#f4f1ea");
    text(g, `${extra} · contract ${contract} · lab ${LAB_VERSION}`, width - 10, SHEET.header / 2, 11, "right", "#bdb6a8");
  }

  /** An onion overlay of frames already rendered in alpha mode. */
  private overlayInto(og: CanvasRenderingContext2D, frame: HTMLCanvasElement, k: number, n: number, w: number, h: number): void {
    og.globalAlpha = 0.15 + (0.85 * k) / Math.max(1, n - 1);
    og.drawImage(frame, 0, 0, w, h);
    og.globalAlpha = 1;
  }

  /** One sheet for one entry. */
  private sheet(kind: SheetKind, entry: SheetEntry, o: CaptureOptions): HTMLCanvasElement {
    const ver = entryContractVersion(entry.mod);
    if ((kind === "walk" || kind === "path" || kind === "crossing") && ver < 3) {
      const { canvas, g } = newSheet(640, 120);
      this.header(g, 640, entry.id, kind, "needs a contract 3 cat", ver);
      text(g, "Not applicable: this is a contract 2 entry (it does not walk).", 16, 80, 14);
      return canvas;
    }
    if (kind === "turnaround") return this.turnaround(entry, o, ver);
    if (kind === "pose" || kind === "silhouette") return this.poseOrSilhouette(kind, entry, o, ver);
    if (kind === "walk") return this.walk(entry, ver);
    if (kind === "path") return this.path(entry, ver);
    if (kind === "crossing") return this.crossing(entry, ver);
    return this.onion(entry, o, ver);
  }

  private turnaround(entry: SheetEntry, o: CaptureOptions, ver: number): HTMLCanvasElement {
    const views = o.views ?? [...SHEET.turnaround.views];
    const [cw, ch] = SHEET.turnaround.cell;
    const cols = Math.min(SHEET.turnaround.columns, views.length);
    const rowsPer = Math.ceil(views.length / cols);
    const block = SHEET.label + rowsPer * (SHEET.label + ch);
    const W = cols * cw;
    const Hh = SHEET.header + LIGHTINGS.length * block;
    const { canvas, g } = newSheet(W, Hh);
    const pose = o.pose ?? "rest";
    const proto = ver >= 3 ? POSE_PROTOCOL : POSE_PROTOCOL_V2;
    this.header(g, W, entry.id, "turnaround", pose === "rest" ? (ver >= 3 ? "rest pose (as built: sitting at home), no update" : "rest (bind) pose, no update") : `idle after ${proto.preRoll} s`, ver);
    const cast = this.makeCast(entry);
    try {
      if (pose === "rest") cast.restPose();
      else {
        cast.setMood(proto.mood);
        cast.play("idle");
        runFor(cast, proto.preRoll);
      }
      LIGHTINGS.forEach((lighting, b) => {
        const top = SHEET.header + b * block;
        g.fillStyle = lighting === "on" ? "#d9d2c3" : "#2a2622";
        g.fillRect(0, top, W, SHEET.label);
        text(g, LIGHTING_LABEL[lighting], 10, top + SHEET.label / 2, 13, "left", lighting === "on" ? SHEET.ink : "#f4f1ea");
        views.forEach((view, i) => {
          const x = (i % cols) * cw;
          const y = top + SHEET.label + Math.floor(i / cols) * (SHEET.label + ch);
          text(g, VIEW_DEFS[view].label, x + cw / 2, y + SHEET.label / 2, 12, "center");
          g.drawImage(this.renderCell(cast, view, cw, ch, "stage", lighting), x, y + SHEET.label);
        });
      });
    } finally {
      cast.dispose();
    }
    return canvas;
  }

  private poseOrSilhouette(kind: "pose" | "silhouette", entry: SheetEntry, o: CaptureOptions, ver: number): HTMLCanvasElement {
    const spec = kind === "pose" ? SHEET.pose : SHEET.silhouette;
    const views = o.views ?? [...spec.views];
    const all = ver >= 3 ? [...ACTIONS] : [...CONTRACT2_ACTIONS];
    const actions = (o.actions ?? all).filter((a) => (all as string[]).includes(a));
    const rows: Array<Action | "rest"> = kind === "silhouette" ? ["rest", ...actions] : actions;
    const lightings: readonly Lighting[] = kind === "pose" ? LIGHTINGS : ["on"];
    const columns = lightings.flatMap((lighting) => views.map((view) => ({ lighting, view })));
    const [cw, ch] = spec.cell;
    const groupRow = kind === "pose" ? SHEET.label : 0;
    const W = SHEET.rowLabel + columns.length * cw;
    const Hh = SHEET.header + groupRow + SHEET.label + rows.length * ch;
    const { canvas, g } = newSheet(W, Hh);
    this.header(g, W, entry.id, kind, `key moments, dt 1/${Math.round(1 / SIM_DT)} s, seed ${SEED}`, ver);
    if (kind === "pose") {
      lightings.forEach((lighting, b) => {
        const x = SHEET.rowLabel + b * views.length * cw;
        g.fillStyle = lighting === "on" ? "#d9d2c3" : "#2a2622";
        g.fillRect(x, SHEET.header, views.length * cw, groupRow);
        text(g, LIGHTING_LABEL[lighting], x + (views.length * cw) / 2, SHEET.header + groupRow / 2, 13, "center", lighting === "on" ? SHEET.ink : "#f4f1ea");
      });
    }
    const labelTop = SHEET.header + groupRow;
    columns.forEach((c, i) => text(g, VIEW_DEFS[c.view].short, SHEET.rowLabel + i * cw + cw / 2, labelTop + SHEET.label / 2, 12, "center"));
    rows.forEach((row, r) => {
      const y = labelTop + SHEET.label + r * ch;
      const cast = this.makeCast(entry);
      try {
        let label2 = ver >= 3 ? "as built" : "bind pose";
        if (row === "rest") cast.restPose();
        else {
          startAction(cast, row);
          const key = poseKey(cast, row);
          runFor(cast, key.at);
          label2 = key.setup ? `${key.setup.action} ${key.setup.hold}s, +${key.at}s` : `+${key.at.toFixed(2)} s`;
        }
        text(g, row, 8, y + ch / 2 - 9, 13);
        text(g, label2.length > 18 ? label2.slice(0, 18) : label2, 8, y + ch / 2 + 9, 10, "left", "#6b665c");
        columns.forEach((c, i) => {
          const x = SHEET.rowLabel + i * cw;
          if (kind === "pose") g.drawImage(this.renderCell(cast, c.view, cw, ch, "stage", c.lighting), x, y);
          else g.drawImage(this.silhouette(this.renderCell(cast, c.view, cw, ch, "alpha", "on"), cw, ch), x, y);
        });
        g.strokeStyle = "rgba(0,0,0,0.12)";
        g.beginPath();
        g.moveTo(0, y + 0.5);
        g.lineTo(W, y + 0.5);
        g.stroke();
      } finally {
        cast.dispose();
      }
    });
    return canvas;
  }

  private onion(entry: SheetEntry, o: CaptureOptions, ver: number): HTMLCanvasElement {
    const action = o.action ?? ONION_PROTOCOL.defaultAction;
    const view = o.view ?? ONION_PROTOCOL.defaultView;
    const lighting = o.lighting ?? ONION_PROTOCOL.defaultLighting;
    const [ow, oh] = SHEET.onion.overlay;
    const [sw, sh] = SHEET.onion.strip;
    const cols = SHEET.onion.stripColumns;
    const n = ONION_PROTOCOL.frames;
    const W = ow + cols * sw;
    const Hh = SHEET.header + SHEET.label + Math.max(oh, Math.ceil(n / cols) * sh);
    const { canvas, g } = newSheet(W, Hh);
    this.header(g, W, entry.id, "onion", `${action}, ${VIEW_DEFS[view].label}, ${LIGHTING_LABEL[lighting]}, ${n} frames every ${ONION_PROTOCOL.interval} s from play()`, ver);
    text(g, "overlay (older = fainter)", ow / 2, SHEET.header + SHEET.label / 2, 12, "center");
    text(g, "frames", ow + (cols * sw) / 2, SHEET.header + SHEET.label / 2, 12, "center");
    const top = SHEET.header + SHEET.label;
    const overlay = document.createElement("canvas");
    overlay.width = ow;
    overlay.height = oh;
    const og = overlay.getContext("2d")!;
    og.fillStyle = lighting === "on" ? SHEET.onion.overlayBackground : "#000000";
    og.fillRect(0, 0, ow, oh);
    const cast = this.makeCast(entry);
    try {
      startAction(cast, action);
      for (let k = 0; k < n; k++) {
        if (k > 0) runFor(cast, ONION_PROTOCOL.interval);
        const x = ow + (k % cols) * sw;
        const y = top + Math.floor(k / cols) * sh;
        g.drawImage(this.renderCell(cast, view, sw, sh, "stage", lighting), x, y);
        text(g, `+${(k * ONION_PROTOCOL.interval).toFixed(1)}s`, x + 6, y + 10, 11, "left", "#f4f1ea");
        this.overlayInto(og, this.renderCell(cast, view, ow, oh, "alpha", lighting), k, n, ow, oh);
      }
    } finally {
      cast.dispose();
    }
    g.drawImage(overlay, 0, top);
    return canvas;
  }

  /** Walk strips: frames of a walk from the side and from the front, each with an onion overlay. */
  private walk(entry: SheetEntry, ver: number): HTMLCanvasElement {
    const [ow, oh] = SHEET.walk.overlay;
    const [sw, sh] = SHEET.walk.strip;
    const cols = SHEET.walk.stripColumns;
    const n = WALK_PROTOCOL.frames;
    const rows = Math.ceil(n / cols);
    const block = SHEET.label + Math.max(oh, rows * sh);
    const W = ow + cols * sw;
    const Hh = SHEET.header + WALK_PROTOCOL.strips.length * block;
    const { canvas, g } = newSheet(W, Hh);
    this.header(g, W, entry.id, "walk", `${n} frames every ${WALK_PROTOCOL.interval} s from play(), lights on, walls on`, ver);
    WALK_PROTOCOL.strips.forEach((strip, b) => {
      const top = SHEET.header + b * block;
      g.fillStyle = "#d9d2c3";
      g.fillRect(0, top, W, SHEET.label);
      text(g, `${strip.label} (setup: ${strip.setup}, ${WALK_PROTOCOL.setupHold} s)`, 10, top + SHEET.label / 2, 12);
      const overlay = document.createElement("canvas");
      overlay.width = ow;
      overlay.height = oh;
      const og = overlay.getContext("2d")!;
      og.fillStyle = SHEET.onion.overlayBackground;
      og.fillRect(0, 0, ow, oh);
      const cast = this.makeCast(entry);
      try {
        cast.setMood("calm");
        cast.play("idle");
        runFor(cast, 0.5);
        cast.play(strip.setup);
        runFor(cast, WALK_PROTOCOL.setupHold);
        cast.play(strip.action);
        for (let k = 0; k < n; k++) {
          if (k > 0) runFor(cast, WALK_PROTOCOL.interval);
          const x = ow + (k % cols) * sw;
          const y = top + SHEET.label + Math.floor(k / cols) * sh;
          g.drawImage(this.renderCell(cast, strip.view, sw, sh, "stage", "on"), x, y);
          text(g, `+${(k * WALK_PROTOCOL.interval).toFixed(2)}s`, x + 5, y + 9, 10, "left", "#f4f1ea");
          this.overlayInto(og, this.renderCell(cast, strip.view, ow, oh, "alpha", "on"), k, n, ow, oh);
        }
      } finally {
        cast.dispose();
      }
      g.drawImage(overlay, 0, top + SHEET.label);
    });
    return canvas;
  }

  /** Crossing strips: leave then enter through the left wall, and peek from away. */
  private crossing(entry: SheetEntry, ver: number): HTMLCanvasElement {
    const [cw, ch] = SHEET.crossing.cell;
    const cols = SHEET.crossing.columns;
    const n = CROSSING_PROTOCOL.frames;
    const rows = Math.ceil(n / cols);
    const ow = Math.round(cw * 2);
    const block = SHEET.label + rows * ch;
    const W = ow + cols * cw;
    const Hh = SHEET.header + CROSSING_PROTOCOL.rows.length * block;
    const { canvas, g } = newSheet(W, Hh);
    this.header(g, W, entry.id, "crossing", `${VIEW_DEFS[CROSSING_PROTOCOL.view].label}, ${n} frames per row from play(); overlay = all frames, older fainter`, ver);
    for (const [b, row] of CROSSING_PROTOCOL.rows.entries()) {
      const top = SHEET.header + b * block;
      g.fillStyle = row.lighting === "on" ? "#d9d2c3" : "#2a2622";
      g.fillRect(0, top, W, SHEET.label);
      text(g, `${row.label} · every ${row.interval} s${row.setup ? ` (setup: ${row.setup}, ${CROSSING_PROTOCOL.setupHold} s)` : ""}`, 10, top + SHEET.label / 2, 12, "left", row.lighting === "on" ? SHEET.ink : "#f4f1ea");
      const oh = rows * ch;
      const overlay = document.createElement("canvas");
      overlay.width = ow;
      overlay.height = oh;
      const og = overlay.getContext("2d")!;
      og.fillStyle = row.lighting === "on" ? SHEET.onion.overlayBackground : "#000000";
      og.fillRect(0, 0, ow, oh);
      const cast = this.makeCast(entry);
      try {
        cast.setMood("calm");
        cast.play("idle");
        runFor(cast, 0.5);
        if (row.setup) {
          cast.play(row.setup);
          runFor(cast, CROSSING_PROTOCOL.setupHold);
        }
        cast.play(row.action);
        for (let k = 0; k < n; k++) {
          if (k > 0) runFor(cast, row.interval);
          const x = ow + (k % cols) * cw;
          const y = top + SHEET.label + Math.floor(k / cols) * ch;
          g.drawImage(this.renderCell(cast, CROSSING_PROTOCOL.view, cw, ch, "stage", row.lighting, row.walls), x, y);
          const c = cast.instance.crossing?.() ?? null;
          text(g, `+${(k * row.interval).toFixed(2)}s${c ? ` ${c.direction} ${c.progress.toFixed(2)}` : ""}`, x + 4, y + 9, 10, "left", "#f4f1ea");
          this.overlayInto(og, this.renderCell(cast, CROSSING_PROTOCOL.view, ow, oh, "alpha", row.lighting, row.walls), k, n, ow, oh);
        }
      } finally {
        cast.dispose();
      }
      g.drawImage(overlay, 0, top + SHEET.label);
    }
    return canvas;
  }

  /** Top-down plot of a sequence of travels: locator path, headings, planted paws, sitting footprints. */
  private path(entry: SheetEntry, ver: number): HTMLCanvasElement {
    const P = SHEET.path;
    const { canvas, g } = newSheet(P.width, P.height);
    this.header(g, P.width, entry.id, "path", `${PATH_PROTOCOL.sequence.join(" → ")}, from home, dt 1/${Math.round(1 / SIM_DT)} s`, ver);
    const H = TARGET_HEIGHT_CM;
    const w = STAGE_CM.width / 2;
    const d = STAGE_CM.depth;
    const [pw] = P.plot;
    const ox = 20 + pw / 2;
    const oy = SHEET.header + 40;
    const sx = (x: number) => ox + x * P.pxPerCm;
    const sy = (z: number) => oy - (z - 1.2) * P.pxPerCm;
    // everything plotted stays inside the plot area (the cat goes ~5 cm beyond a wall when it leaves)
    g.save();
    g.beginPath();
    g.rect(0, SHEET.header, 20 + pw + 10, P.height - SHEET.header);
    g.clip();
    // stage
    g.fillStyle = "#e9e3d6";
    g.fillRect(sx(-w), sy(0), 2 * w * P.pxPerCm, d * P.pxPerCm);
    g.strokeStyle = "#5a3d29";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(sx(-w), sy(0));
    g.lineTo(sx(-w), sy(-d));
    g.lineTo(sx(w), sy(-d));
    g.lineTo(sx(w), sy(0));
    g.stroke();
    g.strokeStyle = "#8a7a60";
    g.setLineDash([6, 4]);
    g.lineWidth = 1.5;
    g.beginPath();
    g.moveTo(sx(-w - 2.5), sy(0));
    g.lineTo(sx(w + 2.5), sy(0));
    g.stroke();
    g.setLineDash([]);
    text(g, "glass (z = 0)", sx(w + 0.2), sy(0) - 10, 11, "left", "#6b665c");
    text(g, "back panel", sx(0), sy(-d) + 12, 11, "center", "#6b665c");
    text(g, "left wall (−x)", sx(-w) - 6, sy(-d / 2), 11, "right", "#6b665c");
    text(g, "right wall (+x)", sx(w) + 6, sy(-d / 2), 11, "left", "#6b665c");
    for (const spot of SPOTS) {
      const p = spotPosition(STAGE_CM, spot, H);
      g.strokeStyle = "#1d1b18";
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(sx(p.x) - 6, sy(p.z) - 6);
      g.lineTo(sx(p.x) + 6, sy(p.z) + 6);
      g.moveTo(sx(p.x) + 6, sy(p.z) - 6);
      g.lineTo(sx(p.x) - 6, sy(p.z) + 6);
      g.stroke();
      text(g, spot, sx(p.x) + 8, sy(p.z) + 10, 11, "left", "#1d1b18");
    }
    // simulate
    const cast = this.makeCast(entry);
    const rows: string[] = [];
    try {
      const bones = cast.instance.skeleton.bones;
      const rootBone = bones.find((b) => b.name === "root") as Object3D | undefined;
      const paws = PAW_BONES.map((n) => bones.find((b) => b.name === n) as Object3D | undefined);
      const body = cast.instance.root.children.find((c) => (c as Object3D & { isSkinnedMesh?: boolean }).isSkinnedMesh && c.userData?.shell !== true);
      const v = new Vector3();
      const planted = [false, false, false, false];
      const plantStart: Array<Vector3 | null> = [null, null, null, null];
      const hue = ["#7b3fa0", "#b0472f", "#2f6db0", "#2f8f5a", "#a07b1f", "#6b665c", "#a03f6b"];
      cast.setMood("calm");
      cast.play("idle");
      runFor(cast, 0.5);
      PATH_PROTOCOL.sequence.forEach((action, si) => {
        cast.play(action);
        const color = hue[si % hue.length]!;
        const end = action.startsWith("leave_") ? "away" : "idle";
        let t = 0;
        let last: Vector3 | null = null;
        let tick = 0;
        let worstSlide = 0;
        while (t < PATH_PROTOCOL.maxSeconds) {
          cast.step(SIM_DT);
          t += SIM_DT;
          tick++;
          if (rootBone) {
            rootBone.getWorldPosition(v);
            const drawn = cast.drawsSomething();
            if (last && drawn) {
              g.strokeStyle = color;
              g.lineWidth = 2;
              g.beginPath();
              g.moveTo(sx(last.x), sy(last.z));
              g.lineTo(sx(v.x), sy(v.z));
              g.stroke();
            }
            last = drawn ? v.clone() : null;
            if (drawn && tick % 15 === 0) {
              const q = rootBone.getWorldQuaternion(new Quaternion());
              const f = new Vector3(0, 0, 0.35).applyQuaternion(q);
              g.strokeStyle = color;
              g.lineWidth = 1;
              g.beginPath();
              g.moveTo(sx(v.x), sy(v.z));
              g.lineTo(sx(v.x + f.x), sy(v.z + f.z));
              g.stroke();
            }
          }
          paws.forEach((p, i) => {
            if (!p) return;
            p.getWorldPosition(v);
            const on = v.y <= LAB_RULES.plantHeight * H && cast.drawsSomething();
            if (on && !planted[i]) {
              plantStart[i] = v.clone();
              g.fillStyle = PAW_COLORS[i]!;
              g.beginPath();
              g.arc(sx(v.x), sy(v.z), 3, 0, Math.PI * 2);
              g.fill();
            }
            if (on && plantStart[i]) worstSlide = Math.max(worstSlide, Math.hypot(v.x - plantStart[i]!.x, v.z - plantStart[i]!.z));
            planted[i] = on;
          });
          if (cast.instance.currentAction() === end) break;
        }
        runFor(cast, PATH_PROTOCOL.rest);
        // where it ended
        let info = "";
        if (end === "idle" && body) {
          const spot = travelSpot(action);
          const sp = spot ? spotPosition(STAGE_CM, spot, H) : null;
          rootBone?.getWorldPosition(v);
          g.fillStyle = color + "33";
          g.strokeStyle = color;
          g.beginPath();
          g.arc(sx(v.x), sy(v.z), 5, 0, Math.PI * 2);
          g.fill();
          g.stroke();
          info = sp ? `root x ${v.x.toFixed(2)} (spot ${sp.x.toFixed(2)})` : "";
        } else info = cast.drawsSomething() ? "still drawn" : "gone (away)";
        rows.push(`${action.padEnd(12)} ${t >= PATH_PROTOCOL.maxSeconds ? ">" : " "}${t.toFixed(2).padStart(5)} s  slide ${worstSlide.toFixed(3)} cm  ${info}`);
        text(g, `${si + 1}`, sx((last?.x ?? 0)) + 6, sy((last?.z ?? 0)) - 6, 11, "left", color);
      });
    } finally {
      cast.dispose();
    }
    g.restore();
    text(g, "(off-stage parts of the path are cut at the plot edge)", 20, P.height - 16, 11, "left", "#6b665c");
    // legend and table
    const tx = 20 + pw + 30;
    let ty = SHEET.header + 30;
    text(g, "sequence (time to end state, worst slide)", tx, ty, 13);
    ty += 22;
    rows.forEach((r, i) => {
      text(g, `${i + 1}. ${r}`, tx, ty, 11, "left", ["#7b3fa0", "#b0472f", "#2f6db0", "#2f8f5a", "#a07b1f", "#6b665c", "#a03f6b"][i % 7]);
      ty += 18;
    });
    ty += 16;
    text(g, "legend", tx, ty, 13);
    ty += 20;
    text(g, "line: root bone (locator) while drawn; ticks: heading", tx, ty, 11);
    ty += 18;
    PAW_BONES.forEach((n, i) => {
      g.fillStyle = PAW_COLORS[i]!;
      g.beginPath();
      g.arc(tx + 4, ty, 4, 0, Math.PI * 2);
      g.fill();
      text(g, `${n} touch-down`, tx + 14, ty, 11);
      ty += 16;
    });
    text(g, "ring: where it sat; ×: spot (front of the sitting cat)", tx, ty, 11);
    ty += 16;
    text(g, "a planted paw that slides draws a smear instead of a dot", tx, ty, 11, "left", "#6b665c");
    return canvas;
  }

  /** Renders a sheet. With two entries (compare), the two sheets are placed side by side. */
  async capture(kind: SheetKind, entries: SheetEntry[], options: CaptureOptions = {}): Promise<CaptureResult> {
    const sheets = entries.map((e) => this.sheet(kind, e, options));
    let out: HTMLCanvasElement;
    if (sheets.length === 1) out = sheets[0]!;
    else {
      const gap = 12;
      const W = sheets.reduce((s, c) => s + c.width, 0) + gap * (sheets.length - 1);
      const Hh = Math.max(...sheets.map((c) => c.height));
      const made = newSheet(W, Hh);
      made.g.fillStyle = "#3a3631";
      made.g.fillRect(0, 0, W, Hh);
      let x = 0;
      for (const c of sheets) {
        made.g.drawImage(c, x, 0);
        x += c.width + gap;
      }
      out = made.canvas;
    }
    const dataUrl = out.toDataURL("image/png");
    const suffix =
      kind === "onion"
        ? `-${options.action ?? ONION_PROTOCOL.defaultAction}${(options.lighting ?? "on") === "off" ? "-dark" : ""}`
        : kind === "turnaround" && options.pose === "idle"
          ? "-idle"
          : "";
    const base = entries.length === 1 ? entries[0]!.id : `compare-${entries.map((e) => e.id).join("-vs-")}`;
    return {
      kind,
      entries: entries.map((e) => e.id),
      width: out.width,
      height: out.height,
      dataUrl,
      sha256: await sha256Hex(dataUrl),
      fileName: `${base}/${kind}${suffix}.png`,
    };
  }

  /** Draw calls and triangles of one cat rendered alone (front view, no stage). */
  measure(cast: Cast): { calls: number; triangles: number } {
    const { renderer } = this.ensure();
    const holder = cast.holder;
    const parent = holder.parent;
    const x = holder.position.x;
    const tmp = new Scene();
    tmp.add(holder);
    holder.position.x = 0;
    tmp.updateMatrixWorld(true);
    renderer.setSize(128, 128, false);
    placeCamera(this.camera, "front", 1, 0, cast.framing);
    renderer.info.autoReset = true;
    renderer.render(tmp, this.camera);
    const result = { calls: renderer.info.render.calls, triangles: renderer.info.render.triangles };
    holder.position.x = x;
    parent?.add(holder);
    parent?.updateMatrixWorld(true);
    return result;
  }
}
