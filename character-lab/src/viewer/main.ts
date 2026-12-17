/**
 * The viewer. Live mode shows one entry's cat (or two entries side by side in compare mode) on the
 * fixed stage; capture mode (`?capture=...`) renders the deterministic sheets and shows them.
 * Everything an agent needs is also on `window.__lab` (see lab-api.ts).
 */
import "./style.css";
import { Plane, Raycaster, Scene, Vector2, Vector3, WebGLRenderer } from "three";
import { ACTIONS, CONTRACT2_ACTIONS, LAB_CONTRACT_VERSION, MOODS, entryContractVersion, type Action, type Mood } from "../api";
import { characterStats } from "../inspect";
import {
  LAB_VERSION,
  LIGHTINGS,
  LIGHTING_LABEL,
  MAX_CATCH_UP_S,
  SHEET_KINDS,
  SIM_DT,
  TURNTABLE_DEG_PER_S,
  VIEWS,
  VIEW_DEFS,
  sheetKindsFor,
  type Lighting,
  type SheetKind,
  type ViewId,
  type WallMode,
} from "../protocol";
import { listEntries } from "../registry";
import { framingCenter, makeCamera, placeCamera } from "./camera";
import { Capturer, type CaptureOptions, type CaptureResult, type SheetEntry } from "./capture";
import { Cast } from "./cast";
import { installLabApi, type CaptureRequest } from "./lab-api";
import { buildStage, configureRenderer } from "./stage";

const params = new URLSearchParams(location.search);
const app = document.getElementById("app")!;
const refs = listEntries();

const ACTION_KEYS: Record<string, Action> = {
  q: "idle", w: "look_around", e: "acknowledge", r: "paw_wave", t: "lean_in", y: "head_tilt",
  u: "startle", i: "stretch", o: "curl_sleep", p: "wake", a: "hide", s: "peek",
  // contract 3 (left/right are the viewer's)
  arrowleft: "go_left", arrowright: "go_right", arrowdown: "go_home", arrowup: "go_back",
  "shift+arrowleft": "leave_left", "shift+arrowright": "leave_right", "[": "enter_left", "]": "enter_right",
  m: "away", n: "float",
};
const KEY_LABEL: Record<string, string> = {
  arrowleft: "←", arrowright: "→", arrowdown: "↓", arrowup: "↑", "shift+arrowleft": "⇧←", "shift+arrowright": "⇧→",
};
const MOOD_KEYS: Record<string, Mood> = { z: "calm", x: "curious", c: "playful", v: "sleepy", b: "wary" };
const keyOf = <T extends string>(map: Record<string, T>, v: T) => {
  const k = Object.keys(map).find((key) => map[key] === v) ?? "";
  return KEY_LABEL[k] ?? k;
};

function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Partial<HTMLElementTagNameMap[K]> = {}, children: Array<Node | string> = []): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  Object.assign(node, props);
  for (const c of children) node.append(c);
  return node;
}

function defaultEntryId(): string | undefined {
  return (refs.find((r) => !r.id.startsWith("_")) ?? refs[0])?.id;
}

async function loadEntries(ids: string[]): Promise<SheetEntry[]> {
  const out: SheetEntry[] = [];
  for (const id of ids) {
    const ref = refs.find((r) => r.id === id);
    if (!ref) throw new Error(`No entry "${id}". Available: ${refs.map((r) => r.id).join(", ") || "none"}`);
    const mod = await ref.load();
    if (typeof mod.createCat !== "function") throw new Error(`${id} does not export createCat.`);
    out.push({ id, mod });
  }
  return out;
}

async function saveCapture(result: CaptureResult): Promise<string> {
  const response = await fetch("/__lab/save", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ name: result.fileName, dataUrl: result.dataUrl }),
  });
  if (!response.ok) throw new Error(`save failed: ${response.status} ${await response.text()}`);
  return ((await response.json()) as { savedTo: string }).savedTo;
}

function download(result: CaptureResult): void {
  const a = el("a", { href: result.dataUrl, download: result.fileName.replace(/\//g, "_") });
  document.body.append(a);
  a.click();
  a.remove();
}

const capturer = new Capturer();

/** Runs one capture request: resolves entries, renders, optionally saves/downloads. */
async function runCapture(kind: SheetKind, req: CaptureRequest, fallbackIds: string[]): Promise<CaptureResult & { savedTo?: string }> {
  const ids = req.compare ?? (req.entry ? [req.entry] : fallbackIds);
  const entries = await loadEntries(ids);
  const options: CaptureOptions = { action: req.action, view: req.view, lighting: req.lighting, views: req.views, actions: req.actions, pose: req.pose };
  const result: CaptureResult & { savedTo?: string } = await capturer.capture(kind, entries, options);
  if (req.save) result.savedTo = await saveCapture(result);
  if (req.download) download(result);
  return result;
}

/** Contract versions of the entries a capture request names. */
async function contractsOf(req: CaptureRequest, fallbackIds: string[]): Promise<number[]> {
  const ids = req.compare ?? (req.entry ? [req.entry] : fallbackIds);
  return Promise.all(ids.map(async (id) => entryContractVersion(await refs.find((r) => r.id === id)?.load())));
}

// ───────────────────────────────────────────── capture mode ─────────────────────────────────────────────
async function captureMode(): Promise<void> {
  const wrap = el("div", { id: "captures" });
  app.append(wrap);
  const compare = params.get("compare")?.split(",").filter(Boolean);
  const wanted = compare && compare.length === 2 ? compare : [params.get("entry") ?? defaultEntryId() ?? ""];
  const contracts = await Promise.all(wanted.map(async (id) => entryContractVersion(await refs.find((r) => r.id === id)?.load())));
  const allKinds = sheetKindsFor(Math.max(...contracts, 2));
  const kinds = (params.get("capture") ?? "").split(",").flatMap((k) => (k === "all" ? [...allKinds] : [k])) as SheetKind[];
  const req: CaptureRequest = {
    entry: params.get("entry") ?? undefined,
    compare: compare && compare.length === 2 ? compare : undefined,
    action: (params.get("action") as Action | null) ?? undefined,
    view: (params.get("view") as ViewId | null) ?? undefined,
    lighting: params.get("lights") === "off" ? "off" : undefined,
    pose: params.get("pose") === "idle" ? "idle" : undefined,
    save: params.get("save") === "1",
    download: params.get("download") === "1",
  };
  const fallback = [defaultEntryId() ?? ""];
  const results: Array<Omit<CaptureResult, "dataUrl"> & { savedTo?: string }> = [];
  installLabApi({ runCapture: (k, r) => runCapture(k, r, fallback), getLive: () => null, entries: refs.map((r) => r.id), contracts: (r) => contractsOf(r, fallback) });
  try {
    for (const kind of kinds) {
      if (!SHEET_KINDS.includes(kind)) throw new Error(`Unknown sheet "${kind}". Use ${SHEET_KINDS.join(", ")} or all.`);
      const r = await runCapture(kind, req, fallback);
      const { dataUrl, ...meta } = r;
      results.push(meta);
      wrap.append(
        el("figure", {}, [
          el("figcaption", { textContent: `${r.fileName}  ${r.width}×${r.height}  sha256 ${r.sha256.slice(0, 16)}…${r.savedTo ? `  saved ${r.savedTo}` : ""}` }),
          el("img", { src: dataUrl, alt: r.fileName }),
        ]),
      );
    }
    document.body.dataset.captureDone = "1";
    document.title = `captured ${results.length}`;
  } catch (error) {
    wrap.append(el("div", { className: "error", textContent: String(error) }));
    document.body.dataset.captureDone = "error";
    document.title = "capture error";
  }
  window.__lab.lastCaptures = results;
}

// ───────────────────────────────────────────── live mode ─────────────────────────────────────────────
interface LiveStats {
  entry: string;
  contract: number;
  triangles: number;
  drawCalls: number;
  measuredDrawCalls: number;
  measuredTriangles: number;
  bones: number;
  textures: number;
  texturePixels: number;
}

export class LiveView {
  readonly renderer: WebGLRenderer;
  readonly scene = new Scene();
  readonly stage = buildStage();
  readonly camera = makeCamera();
  readonly casts: Cast[] = [];
  view: ViewId = "front";
  turntable = false;
  turntableDeg = 0;
  follow = true;
  mood: Mood = "calm";
  lastAction: Action = "idle";
  stats: LiveStats[] = [];
  private pointer: Vector2 | null = null;
  private pointerHalf = 0;
  private accumulator = 0;
  private lastMs = -1;
  private lastFrameMs = 0;
  private readonly raycaster = new Raycaster();
  private readonly look = new Vector3();
  private readonly hud: HTMLElement;
  onChange: () => void = () => {};

  constructor(readonly wrap: HTMLElement, readonly entries: SheetEntry[]) {
    this.renderer = new WebGLRenderer({ antialias: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    configureRenderer(this.renderer);
    wrap.append(this.renderer.domElement);
    this.scene.add(this.stage.group);
    for (const e of entries) {
      const cast = new Cast(e.id, e.mod, this.stage);
      this.scene.add(cast.group);
      this.casts.push(cast);
    }
    if (entries.length > 1) {
      entries.forEach((e, i) => {
        const label = el("div", { className: "vlabel", textContent: e.id });
        label.style.left = i === 0 ? "8px" : "calc(50% + 8px)";
        wrap.append(label);
      });
    }
    this.hud = el("div", { className: "hud" });
    wrap.append(this.hud);
    const canvas = this.renderer.domElement;
    canvas.addEventListener("pointermove", (ev) => {
      const r = canvas.getBoundingClientRect();
      const halves = this.casts.length;
      const w = r.width / halves;
      const half = Math.min(halves - 1, Math.floor((ev.clientX - r.left) / w));
      this.pointer = new Vector2(((ev.clientX - r.left - half * w) / w) * 2 - 1, -(((ev.clientY - r.top) / r.height) * 2 - 1));
      this.pointerHalf = half;
      if (!this.follow) {
        this.follow = true;
        this.onChange();
      }
    });
    new ResizeObserver(() => this.resize()).observe(wrap);
    this.resize();
    this.measureStats();
  }

  get lighting(): Lighting {
    return this.stage.lighting;
  }

  get walls(): WallMode {
    return this.stage.walls;
  }

  setWalls(mode: WallMode): void {
    this.stage.setWalls(mode);
    this.onChange();
  }

  /** True when any cat on screen is a contract 3 cat. */
  get anyWalker(): boolean {
    return this.casts.some((c) => c.contract >= 3);
  }

  resize(): void {
    this.renderer.setSize(Math.max(1, this.wrap.clientWidth), Math.max(1, this.wrap.clientHeight), false);
    this.render();
  }

  measureStats(): void {
    this.stats = this.casts.map((cast) => {
      const s = characterStats(cast.instance.root, cast.instance.skeleton);
      const measured = capturer.measure(cast);
      return {
        entry: cast.entryId,
        contract: cast.contract,
        triangles: s.triangles,
        drawCalls: s.drawCalls,
        measuredDrawCalls: measured.calls,
        measuredTriangles: measured.triangles,
        bones: s.bones,
        textures: s.textures,
        texturePixels: s.texturePixels,
      };
    });
  }

  play(action: Action): void {
    this.lastAction = action;
    this.casts.forEach((c) => c.play(action));
    this.onChange();
  }

  /** Actions offered: all 22 when a contract 3 cat is on screen, else the old twelve. */
  get actions(): readonly Action[] {
    return this.anyWalker ? ACTIONS : CONTRACT2_ACTIONS;
  }

  setMood(mood: Mood): void {
    this.mood = mood;
    this.casts.forEach((c) => c.setMood(mood));
    this.onChange();
  }

  setView(view: ViewId): void {
    this.view = view;
    this.turntableDeg = 0;
    this.onChange();
  }

  setTurntable(on: boolean): void {
    this.turntable = on;
    if (!on) this.turntableDeg = 0;
    this.onChange();
  }

  setLighting(mode: Lighting): void {
    this.stage.setLighting(mode);
    this.casts.forEach((c) => c.syncShadow());
    this.onChange();
  }

  releaseLook(): void {
    this.follow = false;
    this.pointer = null;
    this.casts.forEach((c) => c.setLookTarget(null));
    this.onChange();
  }

  setLookTarget(point: Vector3 | null): void {
    this.follow = false;
    this.casts.forEach((c) => c.setLookTarget(point));
    this.onChange();
  }

  /** Advance the simulation by fixed steps (used by the frame loop and by __lab.step). */
  advance(seconds: number): number {
    const n = Math.round(seconds / SIM_DT);
    for (let i = 0; i < n; i++) {
      this.casts.forEach((c) => c.step(SIM_DT));
      if (this.turntable) this.turntableDeg += TURNTABLE_DEG_PER_S * SIM_DT;
    }
    return n;
  }

  private viewportAspect(): number {
    const size = this.renderer.getSize(new Vector2());
    return size.x / this.casts.length / Math.max(1, size.y);
  }

  private updateLook(): void {
    if (!this.follow || !this.pointer) return;
    const framing = (this.casts[this.pointerHalf] ?? this.casts[0])?.framing;
    placeCamera(this.camera, this.view, this.viewportAspect(), this.turntableDeg, framing);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const center = framingCenter(framing);
    const toCam = this.camera.position.clone().sub(center);
    const planePoint = center.clone().addScaledVector(toCam, 0.6);
    const plane = new Plane().setFromNormalAndCoplanarPoint(toCam.normalize(), planePoint);
    if (this.raycaster.ray.intersectPlane(plane, this.look)) this.casts.forEach((c) => c.setLookTarget(this.look));
  }

  frame(nowMs: number): void {
    if (this.lastMs < 0) this.lastMs = nowMs;
    const elapsed = Math.min(MAX_CATCH_UP_S, Math.max(0, (nowMs - this.lastMs) / 1000));
    this.lastMs = nowMs;
    this.lastFrameMs = nowMs;
    this.updateLook();
    this.accumulator += elapsed;
    const n = Math.floor(this.accumulator / SIM_DT + 1e-9);
    if (n > 0) {
      this.advance(n * SIM_DT);
      this.accumulator -= n * SIM_DT;
    }
    this.render();
  }

  get msSinceFrame(): number {
    return performance.now() - this.lastFrameMs;
  }

  render(): void {
    const r = this.renderer;
    const size = r.getSize(new Vector2());
    const halves = this.casts.length;
    const w = size.x / halves;
    this.scene.background = this.stage.background;
    // each cat on its own contract's layout and framing (compare mode may mix contracts)
    const one = (cast: Cast) => {
      this.stage.setLayout(cast.contract);
      placeCamera(this.camera, this.view, w / Math.max(1, size.y), this.turntableDeg, cast.framing);
    };
    if (halves === 1) {
      one(this.casts[0]!);
      r.setScissorTest(false);
      r.setViewport(0, 0, size.x, size.y);
      r.render(this.scene, this.camera);
    } else {
      r.setScissorTest(true);
      this.casts.forEach((cast, i) => {
        this.casts.forEach((c, j) => (c.group.visible = i === j));
        one(cast);
        r.setViewport(i * w, 0, w, size.y);
        r.setScissor(i * w, 0, w, size.y);
        r.render(this.scene, this.camera);
      });
      this.casts.forEach((c) => (c.group.visible = true));
      r.setScissorTest(false);
    }
    const t = this.casts[0]?.time ?? 0;
    this.hud.textContent = `${VIEW_DEFS[this.view].label}${this.turntable ? " + turntable" : ""} · ${LIGHTING_LABEL[this.lighting]}${this.anyWalker ? ` · walls ${this.walls}` : ""} · t ${t.toFixed(1)} s · look ${this.follow ? "follows mouse" : "released"}`;
  }

  snapshot(): string {
    this.render();
    return this.renderer.domElement.toDataURL("image/png");
  }

  state() {
    return {
      entries: this.entries.map((e) => e.id),
      view: this.view,
      lighting: this.lighting,
      turntable: this.turntable,
      follow: this.follow,
      mood: this.mood,
      lastAction: this.lastAction,
      walls: this.walls,
      cats: this.casts.map((c) => {
        const root = c.instance.skeleton.bones.find((b) => b.name === "root");
        const p = root ? root.getWorldPosition(new Vector3()) : null;
        return {
          entry: c.entryId,
          contract: c.contract,
          time: +c.time.toFixed(3),
          currentAction: c.instance.currentAction(),
          locator: c.contract >= 3 && p ? [+p.x.toFixed(3), +p.z.toFixed(3)] : null,
          crossing: c.instance.crossing?.() ?? null,
          drawn: c.drawsSomething(),
        };
      }),
    };
  }
}

function buildPanel(panel: HTMLElement, live: LiveView | null, current: { ids: string[]; compare: boolean }, error?: string): void {
  panel.replaceChildren();
  panel.append(el("h1", { textContent: "Character Lab · ghost cat" }), el("div", { className: "sub", textContent: `bench ${LAB_VERSION} · contract ${LAB_CONTRACT_VERSION} · three r184 · fixed stage` }));

  const go = (next: Record<string, string | null>) => {
    const p = new URLSearchParams(location.search);
    for (const [k, v] of Object.entries(next)) {
      if (v === null) p.delete(k);
      else p.set(k, v);
    }
    location.search = p.toString();
  };

  panel.append(el("h2", { textContent: "Entry" }));
  const entrySel = el("select");
  for (const r of refs) entrySel.append(el("option", { value: r.id, textContent: r.id, selected: r.id === current.ids[0] }));
  entrySel.onchange = () => (current.compare ? go({ compare: `${entrySel.value},${current.ids[1] ?? entrySel.value}`, entry: null }) : go({ entry: entrySel.value }));
  panel.append(el("label", {}, [current.compare ? "A" : "id", entrySel]));
  const cmp = el("input", { type: "checkbox", checked: current.compare });
  const sel2 = el("select", { disabled: !current.compare });
  for (const r of refs) sel2.append(el("option", { value: r.id, textContent: r.id, selected: r.id === (current.ids[1] ?? current.ids[0]) }));
  cmp.onchange = () => (cmp.checked ? go({ compare: `${current.ids[0]},${sel2.value}`, entry: null }) : go({ entry: current.ids[0] ?? null, compare: null }));
  sel2.onchange = () => go({ compare: `${current.ids[0]},${sel2.value}`, entry: null });
  panel.append(el("label", {}, [cmp, "compare with", sel2]));
  if (error) panel.append(el("div", { className: "error", textContent: error }));
  if (!live) return;

  const on = (b: HTMLButtonElement, v: boolean) => b.classList.toggle("on", v);
  const refresh: Array<() => void> = [];

  panel.append(el("h2", { textContent: "Camera and lighting" }));
  const camGrid = el("div", { className: "grid" });
  for (const v of VIEWS) {
    const b = el("button", {}, [VIEW_DEFS[v].label, el("kbd", { textContent: VIEW_DEFS[v].key })]);
    b.onclick = () => live.setView(v);
    refresh.push(() => on(b, live.view === v));
    camGrid.append(b);
  }
  const tt = el("button", {}, ["turntable", el("kbd", { textContent: "0" })]);
  tt.onclick = () => live.setTurntable(!live.turntable);
  refresh.push(() => on(tt, live.turntable));
  const lights = el("button", {}, ["lights off", el("kbd", { textContent: "l" })]);
  lights.onclick = () => live.setLighting(live.lighting === "on" ? "off" : "on");
  refresh.push(() => on(lights, live.lighting === "off"));
  const wallsBtn = el("button", {}, ["walls off", el("kbd", { textContent: "k" })]);
  wallsBtn.onclick = () => live.setWalls(live.walls === "on" ? "off" : "on");
  refresh.push(() => {
    on(wallsBtn, live.walls === "off");
    wallsBtn.disabled = !live.anyWalker;
  });
  const lk = el("button", {}, ["release look", el("kbd", { textContent: "space" })]);
  lk.onclick = () => live.releaseLook();
  refresh.push(() => {
    on(lk, !live.follow);
    lk.firstChild!.textContent = live.follow ? "release look" : "look released";
  });
  camGrid.append(tt, lights, wallsBtn, lk);
  panel.append(camGrid);

  panel.append(el("h2", { textContent: "Actions" }));
  const actGrid = el("div", { className: "grid" });
  for (const a of live.actions) {
    const b = el("button", {}, [a, el("kbd", { textContent: keyOf(ACTION_KEYS, a) })]);
    b.onclick = () => live.play(a);
    refresh.push(() => on(b, live.lastAction === a));
    actGrid.append(b);
  }
  panel.append(actGrid);

  panel.append(el("h2", { textContent: "Mood" }));
  const moodGrid = el("div", { className: "grid three" });
  for (const m of MOODS) {
    const b = el("button", {}, [m, el("kbd", { textContent: keyOf(MOOD_KEYS, m) })]);
    b.onclick = () => live.setMood(m);
    refresh.push(() => on(b, live.mood === m));
    moodGrid.append(b);
  }
  panel.append(moodGrid);

  panel.append(el("h2", { textContent: "Capture (fixed protocol)" }));
  const saveBox = el("input", { type: "checkbox", checked: true });
  const dlBox = el("input", { type: "checkbox", checked: false });
  const capGrid = el("div", { className: "grid" });
  const capStatus = el("div", { className: "status", textContent: "Sheets render from fresh instances; the live view is not used." });
  for (const k of live.anyWalker ? SHEET_KINDS : sheetKindsFor(2)) {
    const b = el("button", { textContent: k });
    b.onclick = async () => {
      capStatus.textContent = `rendering ${k}…`;
      try {
        await window.__lab.capture(k, { save: saveBox.checked, download: dlBox.checked });
        const meta = window.__lab.lastCapture;
        capStatus.textContent = `${meta?.fileName} ${meta?.width}×${meta?.height} sha ${meta?.sha256.slice(0, 12)}${meta?.savedTo ? ` → ${meta.savedTo}` : ""}`;
      } catch (error) {
        capStatus.textContent = String(error);
      }
    };
    capGrid.append(b);
  }
  panel.append(capGrid, el("label", {}, [saveBox, "save to character-lab/captures/"]), el("label", {}, [dlBox, "download"]), capStatus);

  panel.append(el("h2", { textContent: "Cats" }));
  const cards = el("div");
  panel.append(cards);
  const renderCards = () => {
    cards.replaceChildren();
    const st = live.state();
    for (const s of live.stats) {
      const cat = st.cats.find((c) => c.entry === s.entry);
      const cross = cat?.crossing;
      const rows: Array<[string, string]> = [
        ["contract", s.contract >= 3 ? "3 (walks)" : "2 (old: sits on one spot)"],
        ["action", cat?.currentAction ?? "?"],
        ...(s.contract >= 3
          ? ([
              ["root bone x, z", cat?.locator ? `${cat.locator[0].toFixed(2)}, ${cat.locator[1].toFixed(2)}` : "-"],
              ["crossing()", cross ? `${cross.side} ${cross.direction} ${cross.progress.toFixed(2)}` : cat?.drawn ? "none" : "away"],
            ] as Array<[string, string]>)
          : []),
        ["mood", live.mood],
        ["triangles", s.triangles.toLocaleString("en-US")],
        ["draw calls (rendered alone)", `${s.measuredDrawCalls}`],
        ["bones", `${s.bones}`],
        ["textures", `${s.textures} · ${s.texturePixels.toLocaleString("en-US")} px`],
      ];
      cards.append(
        el("div", { className: "card" }, [
          el("div", { className: "title", textContent: s.entry }),
          el("table", {}, rows.map(([k, v]) => el("tr", {}, [el("td", { textContent: k }), el("td", { textContent: v })]))),
        ]),
      );
    }
  };
  refresh.push(renderCards);
  panel.append(
    el("div", {
      className: "status",
      textContent:
        "keys: 1–6 cameras, 0 turntable, l lights, k walls, q w e r t y u i o p a s actions, arrows go left/right/home(↓)/back(↑), shift+←/→ leave, [ ] enter, m away, n float, z x c v b moods, space release look, h hide panel",
    }),
  );

  const update = () => refresh.forEach((f) => f());
  live.onChange = update;
  update();
  setInterval(renderCards, 1000);
}

async function liveMode(): Promise<void> {
  const panel = el("div", { id: "panel" });
  const wrap = el("div", { id: "stagewrap" });
  app.append(panel, wrap);
  if (params.get("ui") === "0") panel.classList.add("hidden");

  const compareParam = params.get("compare")?.split(",").filter(Boolean);
  const compare = !!compareParam && compareParam.length === 2;
  const ids = compare ? compareParam! : [params.get("entry") ?? defaultEntryId() ?? ""];
  let live: LiveView | null = null;
  try {
    if (refs.length === 0) throw new Error("No entries found in entries/<id>/index.ts.");
    live = new LiveView(wrap, await loadEntries(ids));
    const view = params.get("view");
    if (view && (VIEWS as readonly string[]).includes(view)) live.setView(view as ViewId);
    if (params.get("turntable") === "1") live.setTurntable(true);
    const lights = params.get("lights");
    if (lights && (LIGHTINGS as readonly string[]).includes(lights)) live.setLighting(lights as Lighting);
    if (params.get("walls") === "off") live.setWalls("off");
    const mood = params.get("mood");
    if (mood && (MOODS as readonly string[]).includes(mood)) live.setMood(mood as Mood);
    const action = params.get("action");
    if (action && (ACTIONS as readonly string[]).includes(action)) live.play(action as Action);
    buildPanel(panel, live, { ids, compare });
  } catch (error) {
    buildPanel(panel, null, { ids, compare }, String(error instanceof Error ? error.message : error));
  }

  const current = live;
  installLabApi({ runCapture: (k, r) => runCapture(k, r, ids), getLive: () => current, entries: refs.map((r) => r.id), contracts: (r) => contractsOf(r, ids) });
  if (!current) return;

  window.addEventListener("keydown", (ev) => {
    const target = ev.target as HTMLElement | null;
    if (target && (target.tagName === "SELECT" || target.tagName === "INPUT")) return;
    if (ev.metaKey || ev.ctrlKey || ev.altKey) return;
    const k = ev.key.toLowerCase();
    const ak = ev.shiftKey && k.startsWith("arrow") ? `shift+${k}` : k;
    const view = VIEWS.find((v) => VIEW_DEFS[v].key === k);
    if (view) current.setView(view);
    else if (k === "0") current.setTurntable(!current.turntable);
    else if (k === "l") current.setLighting(current.lighting === "on" ? "off" : "on");
    else if (k === "k") current.setWalls(current.walls === "on" ? "off" : "on");
    else if (ACTION_KEYS[ak] && current.actions.includes(ACTION_KEYS[ak])) {
      current.play(ACTION_KEYS[ak]);
      ev.preventDefault();
    }
    else if (MOOD_KEYS[k]) current.setMood(MOOD_KEYS[k]);
    else if (k === " " || k === "escape") {
      current.releaseLook();
      ev.preventDefault();
    } else if (k === "h") panel.classList.toggle("hidden");
  });

  // requestAnimationFrame normally; when the tab is hidden rAF stops, so a slow interval keeps the
  // live view going (browsers throttle it to about once a second). Captures never depend on either.
  let failed = false;
  const safeFrame = (now: number) => {
    if (failed) return;
    try {
      current.frame(now);
    } catch (error) {
      failed = true;
      panel.append(el("div", { className: "error", textContent: `Stopped: an entry threw during update or render.\n${String(error)}` }));
      console.error(error);
    }
  };
  const loop = (now: number) => {
    safeFrame(now);
    if (!failed) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
  setInterval(() => {
    if (current.msSinceFrame > 400) safeFrame(performance.now());
  }, 250);
}

if (params.has("capture")) void captureMode();
else void liveMode();
