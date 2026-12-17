/**
 * The one cat on screen, created through the bench contract and placed in the box.
 *
 * - Loads an entry by id (`entries.ts`) and reads the contract it declares (`entryContractVersion`:
 *   3 for a cat that walks, 2 for one that stays on one spot).
 * - Puts the instance's `root` inside a page-owned holder that is only ever translated (the
 *   contract lets the host translate a parent of `root`, never rotate or scale it, and never touch
 *   `root` itself).
 * - Advances the cat: fixed 1/60 s steps like the bench (catching up at most 0.5 s per frame),
 *   or, with stepped animation on, one update every 1/stepFps s with that larger dt (never above
 *   0.5 s, the contract's limit). After every update the cat's light is clamped to the bench's
 *   `LIGHT_CAPS` with the bench's own function, and the contact shadow follows the cat.
 * - Switching entries (or the size) disposes the old instance after the new one has been built.
 *
 * Contract 3 (the cat walks): its `root` is the stage origin, so the holder sits at the origin
 * (x = 0 the middle, z = 0 the glass, y = 0 the board); `setback` only nudges the holder in z
 * (clamped to CAT3_HOLDER_RANGE, default 0). Its context carries the stage (`options.stage`, the
 * page's box) and its sitting height (`options.height`), built exactly as the bench builds it
 * (`makeEntryContext(SEED, canvas, undefined, { targetHeight, stage })`). Keeping its front at
 * the glass is the entry's job, so there is no reach sweep and no push-back. The contact shadow
 * follows the `root` bone (the cat's place on the floor), hides while the cat draws nothing, fades
 * as the cat lifts off the floor, and is clipped at the walls.
 *
 * Contract 2 (exactly as before): true scale (7 cm, the size it was judged at), centred, on the
 * board, facing the glass. The setback is the depth of the cat's frontmost point at rest; a
 * sweep of its 12 actions (`bounds.ts`) checks the furthest it ever reaches forward, and if that
 * is more than `forwardLimit` cm in front of the glass the cat is moved back just enough. The
 * shadow follows `body_1`. The ten walking actions are ignored for it, as the bench does.
 */
import { Box3, Color, Group, Object3D, Vector3, type Bone, type Light, type Material } from "three";
import type { Action, CharacterInstance, EntryModule, Mood, Spot, StageInfo, WallCrossing } from "../../../character-lab/src/api";
import { LAB_RULES, PAW_BONES, SPOTS, TARGET_HEIGHT_CM, entryContractVersion, spotPosition } from "../../../character-lab/src/api";
import { makeEntryContext } from "../../../character-lab/src/context";
import { listRenderables } from "../../../character-lab/src/inspect";
import { clampEntryLights } from "../../../character-lab/src/light-caps";
import { MAX_CATCH_UP_S, SEED, SIM_DT } from "../../../character-lab/src/protocol";
import { CAT3_HOLDER_RANGE, clamp } from "../config";
import { isContract2Action } from "../contract";
import type { ContactShadowControl, WallGlowTarget } from "../scene/shelf";
import { hasEntry, listEntryIds, loadEntry } from "./entries";
import { expandByDrawables, reachSweep, type ReachReport } from "./bounds";

/** What the rest of the page may do to the cat: the contract's controls, nothing else. */
export interface CatControl {
  play(action: Action): void;
  setMood(mood: Mood): void;
  setLookTarget(point: Vector3 | null): void;
  currentAction(): Action;
}

export type CatStatus = "none" | "loading" | "ready" | "failed";

/** The weather show's settings for the cat (offline only; see `CatHost.setShow`). */
export interface ShowSettings {
  /** Home: the locator's x and the sitting cat's frontmost z, cm (the stage's own). */
  home?: { x: number; z: number } | null;
  /** Breathing and the tail tip's drift repeat every this many seconds; no dream moments while dozing. */
  periodS?: number | null;
  /** A hop out launches with the locator at this z or further back, cm (it walks round behind the projector). */
  leaveZ?: number | null;
}

export interface CatHostOptions {
  /** Contract 2: depth of the cat's frontmost point at rest, cm (negative = behind the glass). Contract 3: z offset of the holder, cm. */
  setback: number;
  /** Contract 2: the furthest any action may reach in front of the glass, cm. */
  forwardLimit: number;
  /** Look target used by the reach sweep: the default viewer, straight out through the glass (world cm). */
  viewerPoint: Vector3;
  /** The stage a contract 3 cat is given: the box opening (width, height) and depth, cm. */
  stage: StageInfo;
  /** A contract 3 cat's sitting height, cm. */
  height: number;
  /** Soft contact shadow on the board; the host moves it and tells it whether and how strongly to show. */
  shadow: ContactShadowControl | null;
  /** Canvas factory for the entry's textures (the browser's by default; tests pass the bench's stub). */
  createCanvas?: (width: number, height: number) => HTMLCanvasElement;
  /** Called after a new instance is on stage (and after a failed load, with null). */
  onChange?(instance: CharacterInstance | null): void;
  /** Called when the reach sweep finishes (contract 2 only). */
  onReach?(report: ReachReport): void;
}

/** Where the cat is and what it is doing, for the panel and automation. */
export interface CatWhere {
  contract: number;
  action: Action;
  /** Anything of the cat drawn (an away contract 3 cat draws nothing). */
  drawn: boolean;
  /** The cat's place on the floor in stage coordinates (the `root` bone; `body_1` for contract 2), cm. */
  x: number;
  z: number;
  /** Heading in degrees: 0 = facing the viewer, positive = turned toward the viewer's right. */
  headingDeg: number;
  /** The named spot it is at (within 6 % of its height), or null between spots. */
  spot: Spot | null;
  /** Lowest paw above the floor, cm (contract 3; 0 for contract 2). */
  lift: number;
  crossing: WallCrossing | null;
}

function browserCanvas(width: number, height: number): HTMLCanvasElement {
  const c = document.createElement("canvas");
  c.width = width;
  c.height = height;
  return c;
}

function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/** The shadow fades between these lifts (fractions of the sitting height): gone by about a quarter of the cat's height. */
const SHADOW_FADE = { start: 0.02, end: 0.3 } as const;
/** A contract 3 cat is "at a spot" when its locator is within this fraction of its height of it. */
const SPOT_TOLERANCE = 0.06;

const _v = new Vector3();
const _w = new Vector3();

export class CatHost implements CatControl {
  /** Added to the scene once; holds the holder (and so the cat). */
  readonly group = new Group();
  /** Page-owned parent of the cat's root: translated only. */
  readonly holder = new Group();
  instance: CharacterInstance | null = null;
  entryId = "";
  status: CatStatus = "none";
  error = "";
  /** The contract the current entry declares (2 or 3). */
  contract = 2;
  /** Sitting height of the current instance, cm (contract 3; contract 2 cats are 7 cm). */
  builtHeight = TARGET_HEIGHT_CM;
  /** Contract 2: frontmost z at rest with the root at the origin, cm. */
  restFront = 0;
  /** Contract 2: result of the last reach sweep for the current entry, or null while it runs (always null for contract 3). */
  reach: ReachReport | null = null;
  /** Contract 2: extra distance the cat was moved back so its furthest reach stays within the forward limit, cm. */
  pushBack = 0;
  /** Seconds since the current instance was created (the contract's `timeSeconds`). */
  time = 0;
  /** Number of `update` calls since the current instance was created. */
  updates = 0;
  private acc = 0;
  private setback: number;
  private height: number;
  private anchor: Bone | null = null;
  private body1: Bone | null = null;
  private paws: Bone[] = [];
  private restBody1Y = 0;
  /** Contract 3: front of the sitting cat minus its locator's z, at rest (for spot detection). */
  private frontOffset = 0;
  private drawables: Object3D[] = [];
  private light: Light | null = null;
  private loadToken = 0;
  private sweepTimer: ReturnType<typeof setTimeout> | undefined;
  private readonly createCanvas: (width: number, height: number) => HTMLCanvasElement;

  constructor(private readonly options: CatHostOptions) {
    this.setback = options.setback;
    this.height = options.height;
    this.createCanvas = options.createCanvas ?? browserCanvas;
    this.group.name = "cat";
    this.holder.name = "cat-holder";
    this.group.add(this.holder);
    if (options.shadow) {
      options.shadow.setCat(false, 0);
      this.group.add(options.shadow.mesh);
    }
  }

  static entryIds(): string[] {
    return listEntryIds();
  }

  static hasEntry(id: string): boolean {
    return hasEntry(id);
  }

  /** Loads entry `id` and puts its cat on stage, disposing the previous one. Resolves when done (or failed). */
  async load(id: string): Promise<void> {
    const token = ++this.loadToken;
    this.status = "loading";
    this.error = "";
    let mod: EntryModule;
    try {
      mod = await loadEntry(id);
    } catch (err) {
      if (token === this.loadToken) this.fail(id, err);
      return;
    }
    if (token !== this.loadToken) return;
    let next: CharacterInstance;
    const contract = entryContractVersion(mod);
    try {
      next = mod.createCat(this.context(contract));
      if (!(next.root instanceof Object3D)) {
        // A second copy of three would build objects this renderer cannot draw.
        throw new Error("the entry's objects come from a different copy of three (check resolve.dedupe)");
      }
    } catch (err) {
      this.fail(id, err);
      return;
    }
    this.replace(id, next, mod, contract);
  }

  /** The context the bench would give this entry: contract 3 gets the page's stage and the chosen sitting height. */
  private context(contract: number) {
    if (contract >= 3) return makeEntryContext(SEED, this.createCanvas, undefined, { targetHeight: this.height, stage: this.options.stage });
    return makeEntryContext(SEED, this.createCanvas);
  }

  private fail(id: string, err: unknown): void {
    this.status = "failed";
    this.entryId = id;
    this.error = err instanceof Error ? err.message : String(err);
    console.error(`cat entry ${id}:`, err);
    this.options.onChange?.(this.instance);
  }

  private replace(id: string, next: CharacterInstance, mod: EntryModule, contract: number): void {
    const old = this.instance;
    if (old) {
      this.holder.remove(old.root);
      old.dispose();
    }
    if (this.sweepTimer !== undefined) clearTimeout(this.sweepTimer);
    this.instance = next;
    this.entryId = id;
    this.contract = contract;
    this.builtHeight = contract >= 3 ? this.height : TARGET_HEIGHT_CM;
    this.status = "ready";
    this.time = 0;
    this.updates = 0;
    this.acc = 0;
    this.reach = null;
    this.pushBack = 0;
    const bones = next.skeleton.bones;
    const bone = (name: string): Bone | null => (bones.find((b) => b.name === name) as Bone | undefined) ?? null;
    this.body1 = bone("body_1");
    this.anchor = contract >= 3 ? bone("root") : this.body1;
    this.paws = contract >= 3 ? PAW_BONES.map((n) => bone(n)).filter((b): b is Bone => b !== null) : [];
    this.drawables = listRenderables(next.root).filter((r) => r.object.userData?.["wallEffect"] !== true).map((r) => r.object);
    this.light = null;
    next.root.traverse((o) => {
      if (!this.light && (o as Light).isLight) this.light = o as Light;
    });
    // Rest-pose extent with the root at the origin, before the root is parented.
    const restBox = expandByDrawables(next.root, new Box3());
    this.restFront = restBox.max.z;
    if (contract >= 3) {
      next.root.updateMatrixWorld(true);
      this.restBody1Y = this.body1 ? this.body1.getWorldPosition(_v).y : 0;
      this.frontOffset = this.anchor ? restBox.max.z - this.anchor.getWorldPosition(_v).z : 0;
    }
    // The display's library culls every view with the first view's frustum; the scene is
    // small, so everything is drawn.
    next.root.traverse((o) => {
      o.frustumCulled = false;
    });
    this.holder.add(next.root);
    clampEntryLights(next.root);
    this.options.shadow?.setWallClip(contract >= 3 ? this.options.stage.width / 2 : null);
    this.place();
    this.options.onChange?.(next);
    if (contract < 3) this.startSweep(mod);
  }

  /** Contract 2 only: spreads the reach sweep over several tasks (one action each) so the page does not stall. */
  private startSweep(mod: EntryModule): void {
    const token = this.loadToken;
    const gen = reachSweep(mod.createCat, makeEntryContext(SEED, this.createCanvas), this.sweepLookPoint());
    const stepSweep = (): void => {
      this.sweepTimer = undefined;
      if (token !== this.loadToken) {
        gen.return(undefined as never);
        return;
      }
      let r: IteratorResult<unknown, ReachReport>;
      try {
        r = gen.next();
      } catch (err) {
        console.warn("reach sweep failed", err);
        return;
      }
      if (!r.done) {
        this.sweepTimer = setTimeout(stepSweep, 0);
        return;
      }
      this.reach = r.value;
      this.place();
      this.options.onReach?.(r.value);
    };
    this.sweepTimer = setTimeout(stepSweep, 50);
  }

  /** The default viewer point relative to where the cat's root stands, for the sweep. */
  private sweepLookPoint(): Vector3 {
    return this.options.viewerPoint.clone().sub(new Vector3(0, 0, this.rootZ()));
  }

  /** The holder's z: contract 3, the clamped nudge; contract 2, the root depth that puts the rest front at the setback (minus any push-back). */
  private rootZ(): number {
    if (this.contract >= 3) return clamp(this.setback, CAT3_HOLDER_RANGE.min, CAT3_HOLDER_RANGE.max);
    return this.setback - this.restFront - this.pushBack;
  }

  /** Contract 2: root depth from the setback, pushed back if the measured reach would pass the forward limit. Contract 3: the stage origin (plus the nudge). */
  private place(): void {
    this.pushBack = 0;
    if (this.contract < 3 && this.reach) {
      const furthest = this.setback - this.restFront + this.reach.maxFront;
      const limit = this.options.forwardLimit;
      if (furthest > limit) this.pushBack = furthest - limit;
    }
    this.holder.position.set(0, 0, this.rootZ());
    this.group.updateMatrixWorld(true);
    this.syncShadow();
  }

  setSetback(z: number): void {
    this.setback = z;
    this.place();
  }

  get currentSetback(): number {
    return this.setback;
  }

  /** The holder's z offset in use, cm. */
  get holderZ(): number {
    return this.holder.position.z;
  }

  /** The sitting height asked for (contract 3 cats are rebuilt at it). */
  get requestedHeight(): number {
    return this.height;
  }

  /** A new sitting height for contract 3 cats: rebuilds the current one if it is a contract 3 cat. Resolves when it is on stage. */
  async setHeight(height: number): Promise<void> {
    this.height = height;
    if (this.contract >= 3 && this.entryId && Math.abs(this.builtHeight - height) > 1e-6) await this.load(this.entryId);
  }

  /** Contract 2: world depth of the furthest point the sweep found, with the current placement (cm), or null before the sweep ends (always null for contract 3). */
  get furthestZ(): number | null {
    return this.reach ? this.rootZ() + this.reach.maxFront : null;
  }

  /**
   * Advances the cat by `wallDt` seconds of real time. Smooth: fixed SIM_DT steps (the bench's),
   * catching up at most MAX_CATCH_UP_S. Stepped: one step of 1/stepFps s whenever that much time
   * has gathered (capped at the contract's 0.5 s).
   */
  advance(wallDt: number, stepped: boolean, stepFps: number): void {
    if (!this.instance || !(wallDt > 0)) return;
    this.acc = Math.min(this.acc + wallDt, MAX_CATCH_UP_S + SIM_DT);
    const step = stepped ? Math.min(LAB_RULES.maxDt, 1 / Math.max(1, stepFps)) : SIM_DT;
    while (this.acc >= step) {
      this.acc -= step;
      this.step(step);
    }
  }

  /** One update of `dt` seconds (clamped to the contract's 0..0.5 s), then the light clamp and the shadow. */
  step(dt: number): void {
    const cat = this.instance;
    if (!cat) return;
    const d = Math.min(LAB_RULES.maxDt, Math.max(0, dt));
    this.time += d;
    this.updates++;
    cat.update(this.time, d);
    clampEntryLights(cat.root);
    this.syncShadow();
  }

  /** True while any part of the cat (its wall effect aside) is drawn: an away contract 3 cat draws nothing. */
  drawsSomething(): boolean {
    const root = this.instance?.root;
    if (!root) return false;
    // Runs every step: plain loops, no allocations.
    for (const o of this.drawables) {
      let shown = true;
      for (let p: Object3D | null = o; p; p = p.parent) {
        if (!p.visible) {
          shown = false;
          break;
        }
        if (p === root) break;
      }
      if (!shown) continue;
      const m = (o as Object3D & { material?: Material | Material[] }).material;
      if (!m) continue;
      if (!Array.isArray(m)) {
        if (m.visible) return true;
        continue;
      }
      for (const x of m) if (x.visible) return true;
    }
    return false;
  }

  /** Height of the cat above the floor for the shadow, cm: the lower of the lowest paw and body_1's rise over its sitting height. */
  private liftNow(): number {
    if (this.paws.length === 0) return 0;
    let low = Infinity;
    for (const p of this.paws) low = Math.min(low, p.getWorldPosition(_v).y);
    const body = this.body1 ? this.body1.getWorldPosition(_v).y - this.restBody1Y : low;
    return Math.min(low, body);
  }

  private syncShadow(): void {
    const shadow = this.options.shadow;
    if (!shadow) return;
    const mesh = shadow.mesh;
    if (this.anchor && this.instance) {
      this.anchor.getWorldPosition(_v);
      mesh.position.x = _v.x;
      mesh.position.z = _v.z;
    } else {
      mesh.position.set(0, mesh.position.y, this.rootZ());
    }
    if (!this.instance) {
      shadow.setCat(false, 0);
    } else if (this.contract >= 3) {
      const h = this.builtHeight;
      shadow.setCat(this.drawsSomething(), 1 - smoothstep(SHADOW_FADE.start * h, SHADOW_FADE.end * h, this.liftNow()));
    } else {
      shadow.setCat(true, 1);
    }
  }

  /** Where the cat is and what it is doing (stage coordinates, cm). */
  where(): CatWhere | null {
    const cat = this.instance;
    if (!cat) return null;
    const action = cat.currentAction();
    const crossing = this.contract >= 3 ? (cat.crossing?.() ?? null) : null;
    let x = 0;
    let z = 0;
    let headingDeg = 0;
    if (this.anchor) {
      this.anchor.updateWorldMatrix(true, false);
      this.anchor.getWorldPosition(_v);
      x = _v.x;
      z = _v.z - this.holder.position.z;
      if (this.contract >= 3) {
        _w.set(0, 0, 1).transformDirection(this.anchor.matrixWorld);
        headingDeg = (Math.atan2(_w.x, _w.z) * 180) / Math.PI;
      }
    }
    let spot: Spot | null = null;
    if (this.contract < 3) {
      spot = "home";
    } else {
      const h = this.builtHeight;
      for (const s of SPOTS) {
        const p = spotPosition(this.options.stage, s, h);
        if (Math.hypot(x - p.x, z - (p.z - this.frontOffset)) <= SPOT_TOLERANCE * h) {
          spot = s;
          break;
        }
      }
    }
    return {
      contract: this.contract,
      action,
      drawn: this.contract >= 3 ? this.drawsSomething() : true,
      x,
      z,
      headingDeg,
      spot,
      lift: this.contract >= 3 ? Math.max(0, this.liftNow()) : 0,
      crossing,
    };
  }

  /** The current crossing on the scene's wall, in world cm, written into `out`, for the wall glow (contract 3 only); null if none. */
  crossingTarget(out: WallGlowTarget): WallGlowTarget | null {
    const cat = this.instance;
    if (!cat || this.contract < 3 || !cat.crossing) return null;
    const c = cat.crossing();
    if (!c) return null;
    cat.root.updateWorldMatrix(true, false);
    _v.set(c.point.x, c.point.y, c.point.z).applyMatrix4(cat.root.matrixWorld);
    out.side = c.side;
    out.z = _v.z;
    out.y = _v.y;
    out.glow = c.glow;
    out.progress = c.progress;
    return out;
  }

  /** The colour of the cat's own light (for the wall glow), or null if it has none. */
  glowColour(out: Color): Color | null {
    return this.light ? out.copy(this.light.color) : null;
  }

  /** A bone of the current instance by its contract name (`head`, `body_1`, ...), or null. */
  findBone(name: string): Bone | null {
    return (this.instance?.skeleton.bones.find((b) => b.name === name) as Bone | undefined) ?? null;
  }

  /** Show or hide the cat (the test chart replaces it). */
  setVisible(visible: boolean): void {
    this.holder.visible = visible;
  }

  // ---- CatControl: forwarded to the current instance ----

  /** Plays an action; a contract 2 cat ignores the ten walking actions it does not know (as the bench does). */
  play(action: Action): void {
    if (this.contract < 3 && !isContract2Action(action)) return;
    this.instance?.play(action);
  }

  setMood(mood: Mood): void {
    this.instance?.setMood(mood);
  }

  setLookTarget(point: Vector3 | null): void {
    this.instance?.setLookTarget(point);
  }

  currentAction(): Action {
    return this.instance?.currentAction() ?? "idle";
  }

  /**
   * Offline mode only (src/offline.ts): plays a gesture outside the contract, such as ember's
   * `tap` for the weather show. False when the cat on stage has no such gesture.
   */
  playExtra(name: string): boolean {
    const inst = this.instance as (CharacterInstance & { playExtra?: (name: string) => boolean }) | null;
    return typeof inst?.playExtra === "function" ? inst.playExtra(name) : false;
  }

  /**
   * Offline mode only (the loop maker's timeline, src/offline.ts): the weather show's home and doze
   * rhythm, as ember's `setShow` takes them. False when the cat on stage has no such setting or
   * refuses the values.
   */
  setShow(show: ShowSettings): boolean {
    const inst = this.instance as (CharacterInstance & { setShow?: (s: ShowSettings) => boolean }) | null;
    return typeof inst?.setShow === "function" ? inst.setShow(show) : false;
  }

  dispose(): void {
    this.loadToken++;
    if (this.sweepTimer !== undefined) clearTimeout(this.sweepTimer);
    if (this.instance) {
      this.holder.remove(this.instance.root);
      this.instance.dispose();
      this.instance = null;
    }
  }
}
