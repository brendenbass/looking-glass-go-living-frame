/**
 * The contract 3 checks ("the cat walks"). Limits live in `src/api.ts` (`LAB_RULES`, `LIGHT_CAPS`,
 * `STAGE_CM`). Every contract 3 entry goes through exactly this code with the same seed, the same
 * fuzz sequence and the same travel scenarios.
 *
 * How the rules are measured:
 * - `Probe` reads what the cat draws right now: visibility (the object and its ancestors, and its
 *   materials), skinned vertices (CPU skinning, `skin.ts`), rigid shells, sprites, the light, the
 *   locator (`root` bone), `body_1` and the four paw origins, all in stage coordinates (world minus
 *   the holder's translation).
 * - `Watch` applies the rules that hold at every moment (locator, floor, grounded, walls, hops,
 *   wall effect, `crossing()`, foot planting) to one run, step by step; findings from every run
 *   (the fuzz run and all scenarios) are merged into one `Findings`.
 * - Scenarios drive single travels from several starting states and measure where they end.
 */
import { Object3D, Quaternion, Skeleton, Vector3, type BufferGeometry, type Material, type PointLight, type SkinnedMesh, type Sprite, type Texture } from "three";
import {
  ACTIONS,
  EXIT_ACTIONS,
  LAB_RULES,
  LIGHT_CAPS,
  MOODS,
  PAW_BONES,
  REQUIRED_BONES,
  STAGE_CM,
  TARGET_HEIGHT_CM,
  TRAVEL_ACTIONS,
  spotPosition,
  travelSpot,
  type Action,
  type CharacterFactory,
  type CharacterInstance,
  type Spot,
  type StageInfo,
  type WallCrossing,
} from "../src/api";
import { characterStats, collectResources, describeMaterials, drawsAndTriangles, listLights, listRenderables, materialsOf, type RenderableInfo } from "../src/inspect";
import { createRandom } from "../src/random";
import { attributesFinite, bodyOf, boneByName, build, chainLength, DEG, Driver, f2, isDescendant, pct, resourceCounters, resourcesOverlap, restMatrices, restPosition, Results, type Built } from "./common";
import { angleBetween, MotionTracker, maxAbsDiff, readLocal, snapshotMatrices } from "./metrics";
import type { CharacterReport } from "./report";
import { describeEvent, FUZZ3_DURATION_S, FUZZ_SEED, makeFuzzSequence, type FuzzEvent } from "./sequence";
import { SkinSampler, type Bounds } from "./skin";

const R = LAB_RULES;
const STAGE = STAGE_CM;
const TRAVELS = [...TRAVEL_ACTIONS, ...EXIT_ACTIONS] as Action[];

const isTravel = (a: Action) => (TRAVEL_ACTIONS as readonly string[]).includes(a) || (EXIT_ACTIONS as readonly string[]).includes(a);
const isResting = (a: Action) => a === "idle" || a === "curl_sleep" || a === "hide" || a === "away";

function emptyBounds(): Bounds {
  return { minX: Infinity, minY: Infinity, minZ: Infinity, maxX: -Infinity, maxY: -Infinity, maxZ: -Infinity };
}

function expand(b: Bounds, x: number, y: number, z: number): void {
  if (x < b.minX) b.minX = x;
  if (x > b.maxX) b.maxX = x;
  if (y < b.minY) b.minY = y;
  if (y > b.maxY) b.maxY = y;
  if (z < b.minZ) b.minZ = z;
  if (z > b.maxZ) b.maxZ = z;
}

const _v = new Vector3();
const _q = new Quaternion();
const _up = new Vector3();

/** What the cat draws right now, in stage coordinates. */
export class Probe {
  readonly root: Object3D;
  readonly body: SkinnedMesh;
  readonly bodySampler: SkinSampler;
  readonly skinned: Array<{ info: RenderableInfo; sampler: SkinSampler }> = [];
  readonly rigid: RenderableInfo[] = [];
  readonly effects: RenderableInfo[] = [];
  readonly renderables: RenderableInfo[];
  readonly lights: Object3D[];
  readonly rootBone: Object3D;
  readonly body1: Object3D;
  readonly paws: Object3D[];
  readonly origin = new Vector3();
  private skinnedAt = -1;
  private tick = 0;

  constructor(readonly instance: CharacterInstance, readonly holder: Object3D, readonly H: number, readonly stage: StageInfo) {
    this.root = instance.root;
    this.body = bodyOf(instance.root)!;
    this.renderables = listRenderables(instance.root);
    for (const r of this.renderables) {
      if (r.object.userData?.wallEffect === true) this.effects.push(r);
      if (r.kind === "skinned") {
        const sampler = r.object === this.body ? new SkinSampler(this.body) : new SkinSampler(r.object as SkinnedMesh);
        this.skinned.push({ info: r, sampler });
      } else if (r.kind === "mesh" || r.kind === "points" || r.kind === "sprite") this.rigid.push(r);
    }
    this.bodySampler = this.skinned.find((s) => s.info.object === this.body)!.sampler;
    this.lights = listLights(instance.root);
    const sk = instance.skeleton;
    this.rootBone = boneByName(sk, "root")!;
    this.body1 = boneByName(sk, "body_1")!;
    this.paws = PAW_BONES.map((n) => boneByName(sk, n)!);
  }

  /** Call after every update (world matrices are current). */
  sync(): void {
    this.tick++;
    this.holder.getWorldPosition(this.origin);
  }

  drawn(object: Object3D): boolean {
    let o: Object3D | null = object;
    while (o) {
      if (!o.visible) return false;
      if (o === this.root) break;
      o = o.parent;
    }
    return materialsOf(object).some((m) => m.visible);
  }

  /** Draw calls the cat issues now (hidden objects and invisible materials issue none). */
  drawCount(): number {
    let n = 0;
    for (const r of this.renderables) if (this.drawn(r.object)) n += drawsAndTriangles(r.object).draws;
    return n;
  }

  bodyDrawn(): boolean {
    return this.drawn(this.body);
  }

  effectDrawn(): boolean {
    return this.effects.some((r) => {
      if (!this.drawn(r.object)) return false;
      return materialsOf(r.object).some((m) => m.visible && (!m.transparent || (m as Material & { isShaderMaterial?: boolean }).isShaderMaterial === true || m.opacity > 0.02));
    });
  }

  lightOn(): boolean {
    return this.lights.some((l) => {
      let o: Object3D | null = l;
      while (o) {
        if (!o.visible) return false;
        if (o === this.root) break;
        o = o.parent;
      }
      return ((l as PointLight).intensity ?? 0) > 1e-4;
    });
  }

  /** Skins every skinned mesh (once per tick). */
  skin(): void {
    if (this.skinnedAt === this.tick) return;
    this.skinnedAt = this.tick;
    for (const s of this.skinned) s.sampler.update();
  }

  private stagePos(o: Object3D, out: Vector3): Vector3 {
    return o.getWorldPosition(out).sub(this.origin);
  }

  locator(out: Vector3): Vector3 {
    return this.stagePos(this.rootBone, out);
  }

  heading(): number {
    this.rootBone.getWorldQuaternion(_q);
    _v.set(0, 0, 1).applyQuaternion(_q);
    return Math.atan2(_v.x, _v.z);
  }

  tilt(): number {
    this.rootBone.getWorldQuaternion(_q);
    _up.set(0, 1, 0).applyQuaternion(_q);
    return Math.acos(Math.max(-1, Math.min(1, _up.y)));
  }

  body1Pos(out: Vector3): Vector3 {
    return this.stagePos(this.body1, out);
  }

  pawPos(i: number, out: Vector3): Vector3 {
    return this.stagePos(this.paws[i]!, out);
  }

  /** Body bounds (stage), skinned. */
  bodyBounds(): Bounds {
    this.skin();
    const b = emptyBounds();
    const o = this.bodySampler.out;
    for (let i = 0; i < this.bodySampler.vertexCount; i++) expand(b, o[i * 3]! - this.origin.x, o[i * 3 + 1]! - this.origin.y, o[i * 3 + 2]! - this.origin.z);
    return b;
  }

  /** Visits every drawn vertex (stage coordinates) of every drawn renderable except the wall effect. */
  forEachDrawnVertex(fn: (x: number, y: number, z: number, wx: number, wy: number, wz: number, r: RenderableInfo) => void, includeEffect = false): void {
    this.skin();
    for (const s of this.skinned) {
      if (!this.drawn(s.info.object)) continue;
      if (!includeEffect && s.info.object.userData?.wallEffect === true) continue;
      const o = s.sampler.out;
      for (let i = 0; i < s.sampler.vertexCount; i++) {
        const wx = o[i * 3]!, wy = o[i * 3 + 1]!, wz = o[i * 3 + 2]!;
        fn(wx - this.origin.x, wy - this.origin.y, wz - this.origin.z, wx, wy, wz, s.info);
      }
    }
    for (const r of this.rigid) {
      if (!this.drawn(r.object)) continue;
      if (!includeEffect && r.object.userData?.wallEffect === true) continue;
      if (r.kind === "sprite") {
        const sp = r.object as Sprite;
        sp.getWorldPosition(_v);
        const s = new Vector3();
        sp.getWorldScale(s);
        const half = Math.max(Math.abs(s.x), Math.abs(s.y)) / 2;
        for (const dx of [-half, half]) fn(_v.x + dx - this.origin.x, _v.y - this.origin.y, _v.z - this.origin.z, _v.x + dx, _v.y, _v.z, r);
        continue;
      }
      const g = (r.object as Object3D & { geometry?: BufferGeometry }).geometry;
      const pos = g?.getAttribute("position");
      if (!pos) continue;
      for (let i = 0; i < pos.count; i++) {
        _v.fromBufferAttribute(pos, i).applyMatrix4(r.object.matrixWorld);
        fn(_v.x - this.origin.x, _v.y - this.origin.y, _v.z - this.origin.z, _v.x, _v.y, _v.z, r);
      }
    }
  }

  /** Bounds of everything drawn except the wall effect (stage). */
  catBounds(): Bounds {
    const b = emptyBounds();
    this.forEachDrawnVertex((x, y, z) => expand(b, x, y, z));
    return b;
  }

  /** Centre x of the drawn wall effect (stage), or null. */
  effectCentreX(): number | null {
    let lo = Infinity;
    let hi = -Infinity;
    let any = false;
    for (const r of this.effects) {
      if (!this.drawn(r.object)) continue;
      any = true;
      r.object.getWorldPosition(_v);
      lo = Math.min(lo, _v.x - this.origin.x);
      hi = Math.max(hi, _v.x - this.origin.x);
    }
    return any ? (lo + hi) / 2 : null;
  }

  /** Which walls the drawn body straddles (vertices clearly on both sides of the plane). */
  straddleSides(): { left: boolean; right: boolean } {
    if (!this.bodyDrawn()) return { left: false, right: false };
    const b = this.bodyBounds();
    const w = this.stage.width / 2;
    const e = 0.002 * this.H;
    return { left: b.minX < -w - e && b.maxX > -w + e, right: b.maxX > w + e && b.minX < w - e };
  }

  /** A wall the drawn body straddles, if any. */
  straddle(): "left" | "right" | null {
    const s = this.straddleSides();
    return s.left ? "left" : s.right ? "right" : null;
  }

  /** Every drawn vertex beyond a wall must be clipped by its material's planes. */
  clipViolations(): { beyond: number; unclipped: number; worst: number; name: string } {
    const w = this.stage.width / 2;
    const e = 0.002 * this.H;
    let beyond = 0;
    let unclipped = 0;
    let worst = 0;
    let name = "";
    const point = new Vector3();
    this.forEachDrawnVertex((x, _y, _z, wx, wy, wz, r) => {
      const d = Math.abs(x) - w;
      if (d <= e) return;
      beyond++;
      point.set(wx, wy, wz);
      const ok = materialsOf(r.object).every((m) => {
        if (!m.visible) return true;
        const planes = m.clippingPlanes;
        if (!planes || planes.length === 0) return false;
        return m.clipIntersection ? planes.every((p) => p.distanceToPoint(point) < 0) : planes.some((p) => p.distanceToPoint(point) < 0);
      });
      if (!ok) {
        unclipped++;
        if (d > worst) {
          worst = d;
          name = r.object.name || r.kind;
        }
      }
    });
    return { beyond, unclipped, worst, name };
  }
}

/** Findings merged over every run. */
export class Findings {
  locator: string[] = [];
  floorLowest = Infinity;
  floorAt = "";
  ground: string[] = [];
  groundSamples = 0;
  restStraddle: string[] = [];
  restSamples = 0;
  away: string[] = [];
  awaySamples = 0;
  clipBeyondSamples = 0;
  clip: string[] = [];
  hops = 0;
  hop: string[] = [];
  pawBand: string[] = [];
  effectPresent: string[] = [];
  effectPlaced: string[] = [];
  effectStray: string[] = [];
  effectCrossSamples = 0;
  effectDrawnSamples = 0;
  query: string[] = [];
  querySamples = 0;
  slideWorst = 0;
  slideAt = "";
  slideContacts = 0;
  maxTravelSpeed = 0;
  maxHalfWidth = 0;
  minZ = Infinity;
  maxFront = -Infinity;
  push(list: string[], s: string): void {
    if (list.length < 40) list.push(s);
  }
}

/** Applies the rules that hold at every moment to one run. */
export class Watch {
  private lastAction: Action | null = null;
  private actionStart = 0;
  private stillSince = 0;
  private readonly lastLoc = new Vector3(NaN, 0, 0);
  private lastHeading = 0;
  private readonly prevLoc = new Vector3(NaN, 0, 0);
  private readonly stanceStart: Array<Vector3 | null> = [null, null, null, null];
  private readonly timeline: Array<{ t: number; effect: boolean; left: boolean; right: boolean; query: boolean; action: Action }> = [];
  private readonly crossTimes: Array<{ t: number; side: "left" | "right" }> = [];
  private stepCount = 0;
  private readonly loc = new Vector3();
  private readonly p = new Vector3();
  private readonly b1 = new Vector3();

  constructor(
    readonly probe: Probe,
    readonly f: Findings,
    readonly H: number,
    readonly label: string,
    readonly bindBody1Y: number,
    readonly sampleEvery = 4,
  ) {}

  private where(t: number, a: Action): string {
    return `${this.label} @ ${t.toFixed(2)} s (${a})`;
  }

  /** After every update. */
  step(t: number, dt: number): void {
    const probe = this.probe;
    const H = this.H;
    const f = this.f;
    const a = probe.instance.currentAction();
    probe.sync();
    if (a !== this.lastAction) {
      this.lastAction = a;
      this.actionStart = t;
    }
    const w = probe.stage.width / 2;
    const loc = probe.locator(this.loc);
    const heading = probe.heading();
    const drawn = probe.bodyDrawn();

    // locator rule
    if (Math.abs(loc.y) > R.groundTolerance * H) f.push(f.locator, `root bone ${f2(loc.y)} cm off the floor, ${this.where(t, a)}`);
    if (probe.tilt() > R.locatorTiltDeg * DEG) f.push(f.locator, `root bone tilted ${(probe.tilt() / DEG).toFixed(1)}°, ${this.where(t, a)}`);
    const b1 = probe.body1Pos(this.b1);
    const off = Math.hypot(b1.x - loc.x, b1.z - loc.z);
    if (off > R.bodyNearLocator * H) f.push(f.locator, `body_1 ${pct(off / H)} of H from the root bone, ${this.where(t, a)}`);
    if (Math.abs(loc.x) > w + R.offStageAllowance * H || loc.z < -probe.stage.depth - 0.5 * H || loc.z > 0.5 * H) {
      f.push(f.locator, `root bone at (${f2(loc.x)}, ${f2(loc.z)}) outside the allowed area, ${this.where(t, a)}`);
    }
    if (!Number.isFinite(loc.x) || !Number.isFinite(loc.z)) f.push(f.locator, `root bone not finite, ${this.where(t, a)}`);

    // still-ness (for "settled" resting states)
    if (!Number.isNaN(this.lastLoc.x)) {
      const moved = Math.hypot(loc.x - this.lastLoc.x, loc.z - this.lastLoc.z);
      const turned = Math.abs(Math.atan2(Math.sin(heading - this.lastHeading), Math.cos(heading - this.lastHeading)));
      if (moved > 0.0005 * H * Math.max(1, dt * 240) || turned > 0.05 * DEG * Math.max(1, dt * 240)) this.stillSince = t;
      if (isTravel(a) && dt > 0 && drawn) {
        let planted = 0;
        for (let i = 0; i < 4; i++) if (probe.pawPos(i, this.p).y <= R.plantHeight * H) planted++;
        if (planted >= 2) f.maxTravelSpeed = Math.max(f.maxTravelSpeed, moved / dt);
      }
    } else this.stillSince = t;
    this.lastLoc.copy(loc);
    this.lastHeading = heading;

    // feet: no slide while planted during a travel; never planted on a wall plane
    for (let i = 0; i < 4; i++) {
      const p = probe.pawPos(i, this.p);
      const planted = p.y <= R.plantHeight * H;
      if (planted && drawn && Math.abs(Math.abs(p.x) - w) < R.wallPawBand * H) {
        f.push(f.pawBand, `${PAW_BONES[i]} planted ${f2(Math.abs(Math.abs(p.x) - w))} cm from a wall plane, ${this.where(t, a)}`);
      }
      if (planted && drawn && isTravel(a)) {
        const s = this.stanceStart[i];
        if (!s) {
          this.stanceStart[i] = p.clone();
          f.slideContacts++;
        } else {
          const d = Math.hypot(p.x - s.x, p.z - s.z);
          if (d > f.slideWorst) {
            f.slideWorst = d;
            f.slideAt = `${PAW_BONES[i]}, ${this.where(t, a)}`;
          }
        }
      } else this.stanceStart[i] = null;
    }

    // hop: the locator passes a wall plane while the cat is drawn
    if (!Number.isNaN(this.prevLoc.x) && drawn) {
      for (const side of [-1, 1]) {
        const before = this.prevLoc.x - side * w;
        const after = loc.x - side * w;
        if (before === 0 || Math.sign(before) === Math.sign(after)) continue;
        f.hops++;
        this.crossTimes.push({ t, side: side < 0 ? "left" : "right" });
        const problems: string[] = [];
        for (let i = 0; i < 4; i++) if (probe.pawPos(i, this.p).y <= R.plantHeight * H) problems.push(`${PAW_BONES[i]} on the floor`);
        const low = probe.bodyBounds().minY;
        if (low < R.hopClearance * H) problems.push(`body's lowest point ${f2(low)} cm (< ${f2(R.hopClearance * H)})`);
        if (b1.y < this.bindBody1Y + R.hopLift * H) problems.push(`body_1 at ${f2(b1.y)} cm (standing ${f2(this.bindBody1Y)}, needs +${f2(R.hopLift * H)})`);
        const c = probe.instance.crossing?.() ?? null;
        if (!c) problems.push("crossing() is null");
        else if (c.side !== (side < 0 ? "left" : "right")) problems.push(`crossing() side ${c.side}`);
        if (problems.length) f.push(f.hop, `${side < 0 ? "left" : "right"} wall: ${problems.join(", ")}, ${this.where(t, a)}`);
      }
    }
    this.prevLoc.copy(loc);

    if (this.stepCount++ % this.sampleEvery === 0) this.sample(t, a, drawn);
  }

  private sample(t: number, a: Action, drawn: boolean): void {
    const probe = this.probe;
    const f = this.f;
    const H = this.H;
    const w = probe.stage.width / 2;
    const restingFor = t - this.actionStart;
    const settledFor = t - this.stillSince;
    // floor
    if (drawn) {
      const bb = probe.bodyBounds();
      if (bb.minY < f.floorLowest || Number.isNaN(bb.minY)) {
        f.floorLowest = bb.minY;
        f.floorAt = this.where(t, a);
      }
    }
    // straddle, effect, crossing() timeline (judged against real crossings in finish())
    const effect = probe.effectDrawn();
    if (effect) {
      f.effectDrawnSamples++;
      const cx = probe.effectCentreX();
      if (cx !== null && Math.abs(Math.abs(cx) - w) > R.wallEffectBand * H) f.push(f.effectPlaced, `effect centre at x ${f2(cx)} (wall at ±${f2(w)}), ${this.where(t, a)}`);
    }
    let c: WallCrossing | null = null;
    try {
      c = probe.instance.crossing?.() ?? null;
    } catch (error) {
      f.push(f.query, `crossing() threw ${String(error)}`);
    }
    f.querySamples++;
    if (c) {
      const bad: string[] = [];
      if (c.side !== "left" && c.side !== "right") bad.push(`side ${String(c.side)}`);
      if (c.direction !== "out" && c.direction !== "in") bad.push(`direction ${String(c.direction)}`);
      if (!c.point || ![c.point.x, c.point.y, c.point.z].every(Number.isFinite)) bad.push("point not finite");
      else {
        if (Math.abs(Math.abs(c.point.x) - w) > 0.03 * H) bad.push(`point.x ${f2(c.point.x)} not on a wall plane`);
        if (Math.sign(c.point.x) !== (c.side === "left" ? -1 : 1)) bad.push(`point.x ${f2(c.point.x)} on the other side from "${c.side}"`);
      }
      if (!(c.progress >= 0 && c.progress <= 1)) bad.push(`progress ${c.progress}`);
      if (!(c.glow >= 0 && c.glow <= 1)) bad.push(`glow ${c.glow}`);
      if (a === "away") bad.push("non-null while away");
      if (bad.length) f.push(f.query, `${bad.join(", ")}, ${this.where(t, a)}`);
    }
    const sides = probe.straddleSides();
    this.timeline.push({ t, effect, left: sides.left, right: sides.right, query: c !== null, action: a });

    // clipping: every drawn vertex beyond a wall is clipped
    const cv = probe.clipViolations();
    if (cv.beyond > 0) {
      f.clipBeyondSamples++;
      if (cv.unclipped > 0) f.push(f.clip, `${cv.unclipped} vertices of "${cv.name}" drawn up to ${f2(cv.worst)} cm beyond a wall, ${this.where(t, a)}`);
    }

    // resting rules
    if (a === "away") {
      f.awaySamples++;
      const draws = probe.drawCount();
      if (draws > 0 || probe.lightOn()) f.push(f.away, `away but ${draws} draw call(s)${probe.lightOn() ? ", light on" : ""}, ${this.where(t, a)}`);
    } else if (isResting(a) && settledFor >= R.settleSeconds && restingFor >= R.settleSeconds) {
      f.restSamples++;
      const cb = probe.catBounds();
      const e = 0.002 * H;
      if (cb.minX < -w - e || cb.maxX > w + e) f.push(f.restStraddle, `resting with x from ${f2(cb.minX)} to ${f2(cb.maxX)} (walls ±${f2(w)}), ${this.where(t, a)}`);
      if (cb.minZ < -probe.stage.depth - e) f.push(f.restStraddle, `resting behind the back panel (z ${f2(cb.minZ)}), ${this.where(t, a)}`);
      f.groundSamples++;
      if (a === "idle") {
        for (let i = 0; i < 4; i++) {
          const y = probe.pawPos(i, this.p).y;
          if (Math.abs(y) > R.groundTolerance * H) f.push(f.ground, `${PAW_BONES[i]} at ${f2(y)} cm in idle, ${this.where(t, a)}`);
        }
      } else {
        const low = probe.bodyBounds().minY;
        if (low > R.groundTolerance * H) f.push(f.ground, `lowest point ${f2(low)} cm in ${a}, ${this.where(t, a)}`);
      }
    }
    if (drawn) {
      const cb = probe.catBounds();
      f.maxHalfWidth = Math.max(f.maxHalfWidth, Math.abs(cb.minX), Math.abs(cb.maxX));
      if (Math.abs(probe.locator(this.loc).x) < w) {
        f.minZ = Math.min(f.minZ, cb.minZ);
        f.maxFront = Math.max(f.maxFront, cb.maxZ);
      }
    }
  }

  /**
   * Judges the wall effect and `crossing()` against the real crossings of this run: a crossing is
   * the root bone passing a wall plane while the cat is drawn, and it lasts as long as the body
   * straddles the plane around that moment. During it the effect must be drawn and `crossing()`
   * non-null; outside crossings (with the lead and fade allowances) the effect must not be drawn.
   */
  finish(): void {
    const tl = this.timeline;
    const f = this.f;
    if (tl.length === 0) return;
    const intervals: Array<[number, number]> = [];
    for (const cross of this.crossTimes) {
      const on = (k: number) => tl[k]![cross.side];
      let i = 0;
      let best = Infinity;
      for (let j = 0; j < tl.length; j++) {
        const d = Math.abs(tl[j]!.t - cross.t);
        if (d < best) {
          best = d;
          i = j;
        }
      }
      let lo = i;
      let hi = i;
      if (on(i)) {
        while (lo > 0 && on(lo - 1)) lo--;
        while (hi < tl.length - 1 && on(hi + 1)) hi++;
      }
      intervals.push([tl[lo]!.t, tl[hi]!.t]);
      for (let j = lo; j <= hi; j++) {
        const s = tl[j]!;
        f.effectCrossSamples++;
        if (!s.effect) f.push(f.effectPresent, `no wall effect drawn during a crossing, ${this.label} @ ${s.t.toFixed(2)} s (${s.action})`);
        if (!s.query) f.push(f.query, `crossing() null during a crossing, ${this.label} @ ${s.t.toFixed(2)} s (${s.action})`);
      }
    }
    const lead = R.wallEffectLeadSeconds;
    const fade = R.wallEffectFadeSeconds;
    for (const s of tl) {
      if (!s.effect) continue;
      if (!intervals.some(([a, b]) => s.t >= a - lead && s.t <= b + fade)) {
        f.push(f.effectStray, `effect drawn with no crossing from −${lead} s to +${fade} s around it, ${this.label} @ ${s.t.toFixed(2)} s (${s.action})`);
      }
    }
  }
}

interface Scenario {
  label: string;
  start: string;
  travel: Action;
  ok: boolean;
  seconds: number;
  ended: Action;
  problems: string[];
}

/** Runs the cat until `until()` or `max` seconds; returns the time it took (or Infinity). */
function runUntil(d: Driver, watch: Watch | null, dt: number, max: number, until: () => boolean): number {
  const t0 = d.t;
  const n = Math.round(max / dt);
  for (let k = 0; k < n; k++) {
    d.step(dt);
    watch?.step(d.t, dt);
    if (until()) return d.t - t0;
  }
  return Infinity;
}

function runFor(d: Driver, watch: Watch | null, dt: number, seconds: number): void {
  const n = Math.round(seconds / dt);
  for (let k = 0; k < n; k++) {
    d.step(dt);
    watch?.step(d.t, dt);
  }
}

const endsIn = (travel: Action): Action => ((EXIT_ACTIONS as readonly string[]).includes(travel) ? "away" : "idle");

export interface ThreeCtx {
  H: number;
  stage: StageInfo;
  bindBody1Y: number;
}

/** Puts a fresh cat into a starting state (returns false if it never got there). */
function setup(d: Driver, start: string, watch: Watch, H: number): boolean {
  const inst = d.instance;
  const dt = 1 / 60;
  inst.setMood("calm");
  inst.play("idle");
  runFor(d, watch, dt, 0.5);
  const reach = (action: Action, end: Action) => {
    inst.play(action);
    return runUntil(d, watch, dt, R.travelMaxSeconds + 2, () => inst.currentAction() === end) < Infinity;
  };
  switch (start) {
    case "home":
      return true;
    case "left":
      return reach("go_left", "idle");
    case "right":
      return reach("go_right", "idle");
    case "back":
      return reach("go_back", "idle");
    case "away_left":
      return reach("leave_left", "away");
    case "away_right":
      return reach("leave_right", "away");
    case "asleep":
      inst.play("curl_sleep");
      runFor(d, watch, dt, 3);
      return inst.currentAction() === "curl_sleep";
    case "walking":
      inst.play("go_right");
      runFor(d, watch, dt, 1.2);
      return true;
    case "crossing": {
      // leave_left, then interrupt as the locator reaches the wall plane
      inst.play("leave_left");
      const w = d.instance.root ? STAGE.width / 2 : 0;
      const probe = watch.probe;
      const loc = new Vector3();
      return runUntil(d, watch, dt, R.travelMaxSeconds, () => probe.locator(loc).x < -w + 0.15 * H) < Infinity;
    }
  }
  return false;
}

const STARTS = ["home", "left", "right", "back", "away_left", "away_right", "asleep", "walking", "crossing"];

/** One travel from one start; measures where it ends. */
function scenario(factory: CharacterFactory, H: number, stage: StageInfo, bindBody1Y: number, start: string, travel: Action, f: Findings, holderOffset?: Vector3): Scenario {
  const b = build(factory, undefined, { targetHeight: H, stage });
  if (holderOffset) {
    b.holder.position.copy(holderOffset);
    b.holder.updateMatrixWorld(true);
  }
  const d = new Driver(b.instance, b.holder, H);
  const probe = new Probe(b.instance, b.holder, H, stage);
  const watch = new Watch(probe, f, H, `${travel} from ${start}${holderOffset ? " (holder moved)" : ""}`, bindBody1Y, 2);
  const problems: string[] = [];
  const out: Scenario = { label: `${travel} from ${start}`, start, travel, ok: false, seconds: Infinity, ended: "idle", problems };
  try {
    if (!setup(d, start, watch, H)) problems.push(`could not reach the start state "${start}"`);
    const inst = b.instance;
    inst.play(travel);
    const end = endsIn(travel);
    if (inst.currentAction() !== travel && inst.currentAction() !== end) problems.push(`currentAction() is ${inst.currentAction()} right after play(${travel})`);
    let sawOther = false;
    const secs = runUntil(d, watch, 1 / 60, R.travelMaxSeconds + 4, () => {
      const c = inst.currentAction();
      if (c !== travel && c !== end) sawOther = true;
      return c === end;
    });
    out.seconds = secs;
    out.ended = inst.currentAction();
    if (sawOther) problems.push("currentAction() reported something other than the travel before it ended");
    if (!(secs <= R.travelMaxSeconds)) problems.push(secs === Infinity ? `did not end in ${end} within ${R.travelMaxSeconds + 4} s (reports ${inst.currentAction()})` : `took ${secs.toFixed(2)} s`);
    runFor(d, watch, 1 / 60, 1.0);
    const loc = probe.locator(new Vector3());
    const w = stage.width / 2;
    if (end === "away") {
      if (probe.drawCount() > 0 || probe.lightOn()) problems.push(`away but drawing ${probe.drawCount()} call(s)${probe.lightOn() ? ", light on" : ""}`);
      const side = travel === "leave_left" ? -1 : 1;
      if (!(loc.x * side > w)) problems.push(`locator at x ${f2(loc.x)}, not beyond the ${travel === "leave_left" ? "left" : "right"} wall`);
    } else if (secs < Infinity) {
      const spot = travelSpot(travel) as Spot;
      const sp = spotPosition(stage, spot, H);
      const bb = probe.bodyBounds();
      const cb = probe.catBounds();
      const tol = R.spotTolerance * H;
      if (Math.abs(loc.x - sp.x) > tol) problems.push(`root bone at x ${f2(loc.x)}, spot ${spot} at ${f2(sp.x)}`);
      if (Math.abs(bb.maxZ - sp.z) > tol) problems.push(`front at z ${f2(bb.maxZ)}, spot ${spot} at ${f2(sp.z)}`);
      const h = probe.heading() / DEG;
      if (Math.abs(h) > R.facingToleranceDeg) problems.push(`heading ${h.toFixed(1)}°`);
      for (let i = 0; i < 4; i++) {
        const y = probe.pawPos(i, new Vector3()).y;
        if (Math.abs(y) > R.groundTolerance * H) problems.push(`${PAW_BONES[i]} at ${f2(y)} cm`);
      }
      if (cb.minX < -w - 0.002 * H || cb.maxX > w + 0.002 * H) problems.push(`cat spans x ${f2(cb.minX)} … ${f2(cb.maxX)} (walls ±${f2(w)})`);
      if (cb.minZ < -stage.depth) problems.push(`cat reaches z ${f2(cb.minZ)}, behind the back panel`);
    }
  } catch (error) {
    problems.push(`threw: ${String(error)}`);
  }
  watch.finish();
  try {
    b.instance.dispose();
  } catch {
    /* reported by the dispose check */
  }
  out.ok = problems.length === 0;
  return out;
}

const MOTION_IDS = [
  "motion.continuity", "motion.translation", "motion.scale", "motion.finite", "motion.locator", "motion.floor", "motion.grounded",
  "motion.idleAlive", "motion.idleGround", "walls.rest", "walls.away", "walls.clip", "walls.hop", "walls.paws", "walls.effect", "walls.query",
  "travel.arrive", "travel.time", "travel.feet", "travel.interrupt", "walls.finish", "spots.home", "spots.left", "spots.right", "spots.back",
  "alt.structure", "alt.size", "alt.spots",
  "robust.dropped", "robust.zeroDt", "robust.longRun", "robust.determinism", "robust.dispose",
];

/** Structure and skeleton checks shared by the main run and the second-height run. */
function structureAndSkeleton(res: Results, records: Record<string, number | string>, built: Built, H: number, prefix = ""): { ok: boolean; bindBody1Y: number; missing: string[] } {
  const inst = built.instance;
  const skeleton = inst.skeleton;
  const root = inst.root;
  const id = (s: string) => prefix + s;
  const renderables = listRenderables(root);
  const bodies = renderables.filter((r) => !r.shell);
  const shells = renderables.filter((r) => r.shell);
  const body = bodyOf(root);
  const structProblems: string[] = [];
  if (bodies.length !== 1) structProblems.push(`${bodies.length} unmarked renderables (shells need userData.shell = true)`);
  if (bodies[0] && bodies[0].kind !== "skinned") structProblems.push(`body is a ${bodies[0].kind}`);
  if (body && body.skeleton !== skeleton) structProblems.push("body is not bound to instance.skeleton");
  for (const s of shells) {
    if (s.kind === "line" || s.kind === "other") structProblems.push(`shell "${s.object.name}" is a ${s.kind}`);
    if (s.kind === "skinned" && (s.object as SkinnedMesh).skeleton !== skeleton) structProblems.push(`shell "${s.object.name}" is skinned to another skeleton`);
  }
  const effects = renderables.filter((r) => r.object.userData?.wallEffect === true);
  if (effects.length === 0) structProblems.push("no wall effect (a shell marked userData.wallEffect = true)");
  for (const e of effects) if (!e.shell) structProblems.push(`wall effect "${e.object.name}" is not marked as a shell`);
  root.traverse((o) => {
    if ((o as Object3D & { isCamera?: boolean }).isCamera) structProblems.push(`camera "${o.name}"`);
  });
  res.bool(
    id("structure.renderables"),
    "structure",
    "one body SkinnedMesh + marked shells + wall effect",
    structProblems.length === 0,
    structProblems.join("; ") || `body + ${shells.length} shell${shells.length === 1 ? "" : "s"} (${effects.length} wall effect)`,
    renderables.map((r) => ({ name: r.object.name, kind: r.kind, shell: r.shell, wallEffect: r.object.userData?.wallEffect === true, draws: r.draws, triangles: r.triangles })),
  );
  const stats = characterStats(root, skeleton);
  res.bool(id("structure.drawCalls"), "structure", `draw calls ≤ ${R.maxDrawCalls} (wall effect included)`, stats.drawCalls <= R.maxDrawCalls && stats.drawCalls >= 1, `${stats.drawCalls}`);
  res.bool(id("structure.triangles"), "structure", `triangles ≤ ${R.maxTriangles.toLocaleString("en-US")} (every draw)`, stats.triangles <= R.maxTriangles && stats.triangles > 0, stats.triangles.toLocaleString("en-US"));
  const lights = listLights(root);
  const lightProblems: string[] = [];
  if (lights.length > R.maxLights) lightProblems.push(`${lights.length} lights`);
  for (const l of lights) if (!(l as PointLight).isPointLight) lightProblems.push(`${l.type} is not a PointLight`);
  const point = lights.find((l) => (l as PointLight).isPointLight) as PointLight | undefined;
  const overCap = point && (point.intensity > LIGHT_CAPS.maxIntensity || point.distance === 0 || point.distance > LIGHT_CAPS.maxDistance || point.decay !== LIGHT_CAPS.decay || point.castShadow);
  res.add(
    id("structure.lights"),
    "structure",
    `≤ ${R.maxLights} PointLight (clamped to caps)`,
    lightProblems.length ? "fail" : overCap ? "warn" : "pass",
    lightProblems.join("; ") || (point ? `intensity ${f2(point.intensity)}, range ${point.distance || "∞"}, decay ${point.decay}${overCap ? " (over the caps: the bench clamps it)" : ""}` : "no light"),
  );
  if (!prefix) {
    records.lightRequested = point ? `I ${f2(point.intensity)} cd, range ${point.distance || "∞"} cm, decay ${point.decay}${point.castShadow ? ", shadows" : ""}` : "none";
    records.materials = describeMaterials(root).join(" | ");
  }
  const geoms = [...new Set(renderables.map((r) => (r.object as SkinnedMesh).geometry).filter(Boolean))];
  const skinnedGeoms = [...new Set(renderables.filter((r) => r.kind === "skinned").map((r) => (r.object as SkinnedMesh).geometry))];
  const unindexed = skinnedGeoms.filter((g) => !g.index).length;
  res.bool(id("structure.indexed"), "structure", "indexed skinned geometry", skinnedGeoms.length > 0 && unindexed === 0, unindexed ? `${unindexed} unindexed` : "ok");
  const nanAt = geoms.map(attributesFinite).find((x) => x !== null) ?? null;
  res.bool(id("structure.finite"), "structure", "no NaN/Infinity in geometry", nanAt === null, nanAt ? `non-finite ${nanAt}` : "ok");
  let weightBad = 0;
  let unbound = 0;
  let missingSkin = 0;
  let worstSum = 0;
  for (const r of renderables) {
    if (r.kind !== "skinned") continue;
    const g = (r.object as SkinnedMesh).geometry;
    const si = g.getAttribute("skinIndex");
    const sw = g.getAttribute("skinWeight");
    if (!si || !sw) {
      missingSkin++;
      continue;
    }
    const nb = (r.object as SkinnedMesh).skeleton?.bones.length ?? 0;
    for (let i = 0; i < sw.count; i++) {
      let sum = 0;
      let bound = false;
      let invalid = false;
      let negative = false;
      for (let k = 0; k < 4; k++) {
        const w = sw.getComponent(i, k);
        const idx = si.getComponent(i, k);
        if (w < 0) negative = true;
        sum += w;
        if (w > 0 && Number.isInteger(idx) && idx >= 0 && idx < nb) bound = true;
        if (w > 0 && !(idx >= 0 && idx < nb)) invalid = true;
      }
      const err = Math.abs(sum - 1);
      if (err > worstSum) worstSum = err;
      if (err > R.skinWeightSumTolerance || negative) weightBad++;
      if (!bound || invalid) unbound++;
    }
  }
  res.bool(
    id("structure.weights"),
    "structure",
    "skin weights normalised",
    weightBad === 0 && missingSkin === 0,
    missingSkin ? "skinIndex/skinWeight missing" : weightBad ? `${weightBad} vertices off (worst |Σw−1| ${worstSum.toExponential(1)})` : `worst |Σw−1| ${worstSum.toExponential(1)}`,
  );
  res.bool(id("structure.bound"), "structure", "every vertex bound to a bone", unbound === 0 && missingSkin === 0, unbound ? `${unbound} unbound` : "ok");

  // skeleton
  const names = skeleton.bones.map((bn) => bn.name);
  const missing = REQUIRED_BONES.filter((n) => !names.includes(n));
  const dupes = names.filter((n, i) => names.indexOf(n) !== i);
  const outside = skeleton.bones.filter((bn) => !isDescendant(bn, root)).map((bn) => bn.name);
  const bodyChain = chainLength(skeleton, "body_");
  const tailChain = chainLength(skeleton, "tail_");
  res.bool(
    id("skeleton.names"),
    "skeleton",
    "required bones (root, body×2, head, ears, tail×4, 4 paws)",
    missing.length === 0 && dupes.length === 0 && outside.length === 0,
    [missing.length ? `missing ${missing.join(", ")}` : "", dupes.length ? `duplicate ${[...new Set(dupes)].join(", ")}` : "", outside.length ? `outside root: ${outside.join(", ")}` : ""]
      .filter(Boolean)
      .join("; ") || `${names.length} bones (body ${bodyChain}, tail ${tailChain})`,
  );
  const rootBone = boneByName(skeleton, "root");
  const rel: Array<[string, string, boolean]> = [
    ["head", "body_1", false], ["ear_l", "head", false], ["ear_r", "head", false],
    ["paw_l", "body_1", false], ["paw_r", "body_1", false], ["hind_paw_l", "body_1", false], ["hind_paw_r", "body_1", false],
    ["tail_1", "body_1", false], ["body_1", "root", false],
  ];
  for (let n = 2; n <= bodyChain; n++) rel.push([`body_${n}`, `body_${n - 1}`, true]);
  for (let n = 2; n <= tailChain; n++) rel.push([`tail_${n}`, `tail_${n - 1}`, true]);
  const hierBad: string[] = [];
  for (const [child, parent, direct] of rel) {
    const c = boneByName(skeleton, child);
    const p = boneByName(skeleton, parent);
    if (!c || !p) continue;
    if (direct ? c.parent !== p : !isDescendant(c, p)) hierBad.push(`${child} ${direct ? "not a child of" : "not under"} ${parent}`);
  }
  if (rootBone) for (const n of REQUIRED_BONES) {
    const bn = boneByName(skeleton, n);
    if (bn && bn !== rootBone && !isDescendant(bn, rootBone)) hierBad.push(`${n} not under root`);
  }
  res.bool(id("skeleton.hierarchy"), "skeleton", "bone hierarchy (chains direct, paws under body_1)", hierBad.length === 0 && missing.length === 0, hierBad.join("; ") || (missing.length ? "missing bones" : "ok"));

  const rest = restMatrices(skeleton);
  const boneIndex = new Map(skeleton.bones.map((bn, i) => [bn, i]));
  let worstRest = 0;
  let worstRestBone = "";
  const q = new Quaternion();
  const p = new Vector3();
  const s = new Vector3();
  skeleton.bones.forEach((bone, i) => {
    let parent: Object3D | null = bone.parent;
    while (parent && !boneIndex.has(parent as never)) parent = parent.parent;
    const local = parent ? rest[boneIndex.get(parent as never)!]!.clone().invert().multiply(rest[i]!) : rest[i]!.clone();
    local.decompose(p, q, s);
    const a = angleBetween(q.normalize(), new Quaternion());
    if (a > worstRest) {
      worstRest = a;
      worstRestBone = bone.name;
    }
  });
  res.bool(id("skeleton.restRotation"), "skeleton", `bind rotations identity (≤ ${R.restRotationToleranceDeg}°)`, worstRest <= R.restRotationToleranceDeg * DEG, `worst ${(worstRest / DEG).toFixed(2)}°${worstRestBone ? ` (${worstRestBone})` : ""}`);

  const pos = (n: string) => restPosition(skeleton, boneByName(skeleton, n));
  const bindBad: string[] = [];
  const rb = pos("root");
  if (rb && rb.length() > 1e-3 * H) bindBad.push(`root bone at (${f2(rb.x)}, ${f2(rb.y)}, ${f2(rb.z)})`);
  for (const n of PAW_BONES) {
    const pp = pos(n);
    if (pp && Math.abs(pp.y) > R.groundTolerance * H) bindBad.push(`${n} at y ${f2(pp.y)} (not standing)`);
  }
  for (const [l, r] of [["ear_l", "ear_r"], ["paw_l", "paw_r"], ["hind_paw_l", "hind_paw_r"]] as const) {
    const pl = pos(l);
    const pr = pos(r);
    if (pl && !(pl.x > 0)) bindBad.push(`${l} at x ${pl.x.toFixed(2)}`);
    if (pr && !(pr.x < 0)) bindBad.push(`${r} at x ${pr.x.toFixed(2)}`);
  }
  const fl = pos("paw_l");
  const hl = pos("hind_paw_l");
  if (fl && hl && !(hl.z < fl.z)) bindBad.push("hind paws not behind the front paws");
  const tip = pos(`tail_${tailChain}`);
  const b1 = pos("body_1");
  if (tip && b1 && !(tip.z < b1.z)) bindBad.push(`tail_${tailChain} not behind body_1`);
  let bindCx = 0;
  if (body) {
    const pa = body.geometry.getAttribute("position");
    let minX = Infinity;
    let maxX = -Infinity;
    for (let i = 0; i < pa.count; i++) {
      p.fromBufferAttribute(pa, i).applyMatrix4(body.bindMatrix);
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
    }
    bindCx = (minX + maxX) / 2;
    if (Math.abs(bindCx) > R.centreTolerance * H) bindBad.push(`bind bbox centre x ${f2(bindCx)}`);
  }
  res.bool(
    id("skeleton.bind"),
    "skeleton",
    "bind pose: standing at the origin, facing +z",
    bindBad.length === 0 && missing.length === 0,
    bindBad.join("; ") || (missing.length ? "missing bones" : `standing, body_1 at ${f2(b1?.y ?? 0)} cm`),
  );
  if (!prefix) {
    records.bones = stats.bones;
    records.triangles = stats.triangles;
    records.vertices = stats.vertices;
    records.drawCalls = stats.drawCalls;
    records.textures = stats.textures;
    records.texturePixels = stats.texturePixels;
    records.ctxCanvases = built.log.canvases;
    records.factoryMs = +built.ms.toFixed(2);
  }
  return { ok: structProblems.length === 0 && missing.length === 0 && !!body, bindBody1Y: b1?.y ?? 0, missing };
}

/** Rest pose (as built): height, ground, home, stage. */
function restChecks(res: Results, records: Record<string, number | string>, built: Built, H: number, stage: StageInfo, prefix = ""): string[] {
  const id = (s: string) => prefix + s;
  const probe = new Probe(built.instance, built.holder, H, stage);
  probe.sync();
  const bb = probe.bodyBounds();
  const cb = probe.catBounds();
  const loc = probe.locator(new Vector3());
  const w = stage.width / 2;
  const failures: string[] = [];
  const height = bb.maxY;
  const hOk = Math.abs(height - H) <= R.heightTolerance * H;
  res.bool(id("size.height"), "size", `sitting height ${H} cm ±${R.heightTolerance * 100}% (floor to ears, at rest)`, hOk, `${f2(height)} cm (${height >= H ? "+" : ""}${pct((height - H) / H)})`);
  if (!hOk) failures.push("height");
  const groundBad: string[] = [];
  for (let i = 0; i < 4; i++) {
    const y = probe.pawPos(i, new Vector3()).y;
    if (Math.abs(y) > R.groundTolerance * H) groundBad.push(`${PAW_BONES[i]} at ${f2(y)}`);
  }
  if (bb.minY < -R.floorTolerance * H) groundBad.push(`lowest point ${bb.minY.toFixed(3)} below the floor`);
  if (bb.minY > R.groundTolerance * H) groundBad.push(`lowest point ${bb.minY.toFixed(3)} above the floor`);
  res.bool(id("size.ground"), "size", `paws on the floor at rest (±${f2(R.groundTolerance * H)} cm)`, groundBad.length === 0, groundBad.join("; ") || `lowest ${bb.minY.toFixed(3)} cm, paws within ${f2(R.groundTolerance * H)}`);
  if (groundBad.length) failures.push("ground");
  const tol = R.spotTolerance * H;
  const h = probe.heading() / DEG;
  const homeBad: string[] = [];
  if (Math.abs(bb.maxZ) > tol) homeBad.push(`front at z ${bb.maxZ.toFixed(3)}`);
  if (Math.abs(loc.x) > tol) homeBad.push(`root bone at x ${f2(loc.x)}`);
  if (Math.abs(h) > R.facingToleranceDeg) homeBad.push(`heading ${h.toFixed(1)}°`);
  res.bool(id("size.home"), "size", `rest at home: front at the glass (±${f2(tol)} cm), facing the viewer`, homeBad.length === 0, homeBad.join("; ") || `front ${bb.maxZ.toFixed(3)} cm, root x ${f2(loc.x)}, heading ${h.toFixed(1)}°`);
  if (homeBad.length) failures.push("home");
  const stageBad: string[] = [];
  if (cb.minX < -w || cb.maxX > w) stageBad.push(`x ${f2(cb.minX)} … ${f2(cb.maxX)}`);
  if (cb.minZ < -stage.depth) stageBad.push(`z ${f2(cb.minZ)} behind the back panel`);
  if (cb.maxY > stage.height) stageBad.push(`top ${f2(cb.maxY)}`);
  res.bool(id("size.stage"), "size", `whole cat inside the stage at rest (walls ±${f2(w)})`, stageBad.length === 0, stageBad.join("; ") || `x ${f2(cb.minX)} … ${f2(cb.maxX)}, z ${f2(cb.minZ)} … ${f2(cb.maxZ)}`);
  if (stageBad.length) failures.push("stage");
  if (!prefix) {
    records.restHeightCm = +height.toFixed(3);
    records.restLowestCm = +bb.minY.toFixed(3);
    records.restFrontCm = +bb.maxZ.toFixed(3);
    records.restWidthCm = +(cb.maxX - cb.minX).toFixed(3);
    records.restDepthCm = +(cb.maxZ - cb.minZ).toFixed(3);
  }
  return failures;
}

/** All contract 3 checks for the cat of one entry. */
export function checkCat3(factory: CharacterFactory): CharacterReport {
  const res = new Results();
  const records: Record<string, number | string> = {};
  const report = (): CharacterReport => ({ provided: true, checks: res.checks, records });
  const H = TARGET_HEIGHT_CM;
  const stage = STAGE;

  let built: Built;
  try {
    built = build(factory, undefined, { targetHeight: H, stage });
  } catch (error) {
    res.add("char.create", "cat", "factory + interface", "fail", `factory threw: ${String(error)}`);
    return report();
  }
  const inst = built.instance;
  const problems: string[] = [];
  if (!inst || typeof inst !== "object") problems.push("factory returned nothing");
  else {
    if (!(inst.root instanceof Object3D)) problems.push("root is not an Object3D");
    if (!(inst.skeleton instanceof Skeleton)) problems.push("skeleton is not a Skeleton");
    for (const fn of ["update", "setLookTarget", "play", "setMood", "currentAction", "crossing", "dispose"] as const) {
      if (typeof (inst as unknown as Record<string, unknown>)[fn] !== "function") problems.push(`${fn} missing`);
    }
    if (problems.length === 0 && !(ACTIONS as readonly string[]).includes(inst.currentAction())) problems.push("currentAction() is not an Action");
    if (problems.length === 0 && inst.crossing!() !== null) problems.push("crossing() is not null at rest");
  }
  res.bool("char.create", "cat", "factory + interface (incl. crossing())", problems.length === 0, problems.join("; ") || `built in ${built.ms.toFixed(1)} ms`);
  if (problems.length > 0) return report();

  const st = structureAndSkeleton(res, records, built, H);
  if (!bodyOf(inst.root) || st.missing.length) {
    for (const [i, label] of [["size.height", "height"], ["size.ground", "ground"], ["size.home", "home"], ["size.stage", "stage"]]) res.skip(i!, "size", label!, "no body SkinnedMesh or missing bones");
    for (const i of MOTION_IDS) res.skip(i, i.split(".")[0]!, i, "no body SkinnedMesh or missing bones");
    return report();
  }
  restChecks(res, records, built, H, stage);
  const bindBody1Y = st.bindBody1Y;

  const findings = new Findings();
  try {
    motionChecks(factory, res, records, findings, bindBody1Y);
  } catch (error) {
    res.add("motion.error", "motion", "motion checks ran", "fail", `threw: ${String(error)}`);
  }
  try {
    travelChecks(factory, res, records, findings, bindBody1Y);
  } catch (error) {
    res.add("travel.error", "travel", "travel checks ran", "fail", `threw: ${String(error)}`);
  }
  wallChecks(res, records, findings);
  try {
    secondHeight(factory, res, records);
  } catch (error) {
    res.add("alt.error", "second height", "second-height checks ran", "fail", `threw: ${String(error)}`);
  }
  try {
    robustnessChecks(factory, res, records, built, H);
  } catch (error) {
    res.add("robust.error", "robustness", "robustness checks ran", "fail", `threw: ${String(error)}`);
  }
  return report();
}

function motionChecks(factory: CharacterFactory, res: Results, records: Record<string, number | string>, findings: Findings, bindBody1Y: number): void {
  const H = TARGET_HEIGHT_CM;
  const dt = R.continuityDt;
  const { instance, holder } = build(factory);
  const skeleton = instance.skeleton;
  const tracker = new MotionTracker(skeleton.bones, R.warnAngularVelocityJump);
  const driver = new Driver(instance, holder, H);
  const probe = new Probe(instance, holder, H, STAGE);
  const watch = new Watch(probe, findings, H, "fuzz", bindBody1Y, 4);
  const events = makeFuzzSequence(FUZZ_SEED, FUZZ3_DURATION_S, ACTIONS);
  const rootMatrix = instance.root.matrix.clone();
  const lights = listLights(instance.root) as PointLight[];
  let rootMoved = false;
  let maxLightIntensity = 0;
  let ev = 0;
  const lastEventBefore = (time: number) => {
    let last: FuzzEvent | undefined;
    for (const e of events) if (e.t <= time) last = e;
    return last ? describeEvent(last) : "none";
  };
  const DEGR = DEG;
  const idleSnap = skeleton.bones.map(() => new Quaternion());
  const idleSnapPos = skeleton.bones.map(() => new Vector3());
  let idleStart = -1;
  let idleMaxRot = 0;
  let idleMaxPos = 0;
  let idleStillWindows = 0;
  let idleWindows = 0;
  const q = new Quaternion();
  const pp = new Vector3();
  const s = new Vector3();
  const snapIdle = () => {
    skeleton.bones.forEach((b, i) => readLocal(b, idleSnap[i]!, idleSnapPos[i]!, s));
    idleMaxRot = 0;
    idleMaxPos = 0;
  };
  const steps = Math.round(FUZZ3_DURATION_S / dt);
  for (let k = 0; k < steps; k++) {
    while (ev < events.length && events[ev]!.t <= driver.t + 1e-9) driver.apply(events[ev++]!);
    driver.step(dt);
    tracker.step(dt, driver.t);
    watch.step(driver.t, dt);
    if (!rootMoved) {
      const a = instance.root.matrix.elements;
      const b = rootMatrix.elements;
      for (let i = 0; i < 16; i++) if (Math.abs(a[i]! - b[i]!) > 1e-6) rootMoved = true;
    }
    for (const l of lights) maxLightIntensity = Math.max(maxLightIntensity, l.intensity ?? 0);
    if (instance.currentAction() === "idle") {
      if (idleStart < 0) {
        idleStart = driver.t;
        snapIdle();
      }
      skeleton.bones.forEach((b, i) => {
        readLocal(b, q, pp, s);
        idleMaxRot = Math.max(idleMaxRot, angleBetween(q, idleSnap[i]!));
        idleMaxPos = Math.max(idleMaxPos, pp.distanceTo(idleSnapPos[i]!));
      });
      if (driver.t - idleStart >= 1) {
        idleWindows++;
        if (idleMaxRot < R.idleMinRotationDeg * DEGR && idleMaxPos < R.idleMinTranslation * H) idleStillWindows++;
        idleStart = driver.t;
        snapIdle();
      }
    } else idleStart = -1;
  }
  watch.finish();
  records.updateMicros = +((driver.updateMs / driver.updates) * 1000).toFixed(1);
  records.fuzzEvents = events.length;
  records.lightMaxRequestedIntensity = lights.length ? +maxLightIntensity.toFixed(3) : "none";

  const wa = tracker.worstAngular;
  res.add(
    "motion.continuity",
    "motion",
    `no pops: Δω ≤ ${R.maxAngularVelocityJump} rad/s per 1/240 s`,
    wa.value > R.maxAngularVelocityJump ? "fail" : wa.value > R.warnAngularVelocityJump ? "warn" : "pass",
    `worst ${f2(wa.value)} (${wa.bone || "-"} @ ${wa.time.toFixed(2)} s)`,
    { worst: wa, lastEventBefore: lastEventBefore(wa.time), overWarn: tracker.overWarn.slice(0, 20) },
  );
  const wl = tracker.worstLinear;
  res.bool("motion.translation", "motion", `no pops: Δv ≤ ${R.maxLinearVelocityJump}·H/s per step`, wl.value <= R.maxLinearVelocityJump * H, `worst ${f2(wl.value / H)}·H/s (${wl.bone || "-"} @ ${wl.time.toFixed(2)} s)`, { worst: wl, lastEventBefore: lastEventBefore(wl.time) });
  const ws = tracker.worstScale;
  res.bool("motion.scale", "motion", `no pops: Δ(scale rate) ≤ ${R.maxScaleRateJump}/s per step`, ws.value <= R.maxScaleRateJump, `worst ${f2(ws.value)} (${ws.bone || "-"})`);
  res.bool("motion.finite", "motion", "no NaN during motion", tracker.nonFinite === null, tracker.nonFinite ? `${tracker.nonFinite.bone} @ ${tracker.nonFinite.time.toFixed(2)} s` : `${tracker.steps.toLocaleString("en-US")} steps`);

  // After the fuzz: back home.
  instance.play("go_home");
  instance.setLookTarget(null);
  const back = runUntil(driver, watch, 1 / 60, R.travelMaxSeconds + 2, () => instance.currentAction() === "idle");
  runFor(driver, watch, 1 / 60, 1);
  const loc = probe.locator(new Vector3());
  const home = spotPosition(STAGE, "home", H);
  const homeOff = Math.abs(loc.x - home.x);
  if (rootMoved) findings.locator.unshift("root's own transform changed");
  res.bool(
    "motion.locator",
    "motion",
    "root fixed; root bone on the floor, upright, under the cat, near the stage",
    findings.locator.length === 0 && back < Infinity && homeOff <= R.spotTolerance * H,
    findings.locator[0] ?? (back === Infinity ? "go_home after the fuzz never ended" : homeOff > R.spotTolerance * H ? `not home after the fuzz (x ${f2(loc.x)})` : `ok; home again ${back.toFixed(1)} s after go_home`),
    findings.locator,
  );
  res.bool(
    "motion.floor",
    "motion",
    "body never below the floor (any action)",
    findings.floorLowest >= -R.floorTolerance * H,
    `lowest ${findings.floorLowest.toFixed(3)} cm (${findings.floorAt})`,
  );

  // Long idle at home: alive, grounded, stays at home.
  {
    const b = build(factory);
    const d = new Driver(b.instance, b.holder, H);
    const pr = new Probe(b.instance, b.holder, H, STAGE);
    const bones = b.instance.skeleton.bones;
    b.instance.setMood("calm");
    b.instance.play("idle");
    const snapQ = bones.map(() => new Quaternion());
    const snapP = bones.map(() => new Vector3());
    let still = 0;
    let windows = 0;
    let minWindowRot = Infinity;
    let maxRot = 0;
    let maxPos = 0;
    let speedSum = 0;
    let speedSteps = 0;
    const prevQ = bones.map(() => new Quaternion());
    const groundBad: string[] = [];
    const total = Math.round(R.idleSeconds * 60) + 60;
    const tol = R.spotTolerance * H;
    for (let k = 1; k <= total; k++) {
      d.step(1 / 60);
      pr.sync();
      let fastest = 0;
      bones.forEach((bone, i) => {
        readLocal(bone, q, pp, s);
        if (k > 60) fastest = Math.max(fastest, angleBetween(q, prevQ[i]!) * 60);
        prevQ[i]!.copy(q);
      });
      if (k > 60) {
        speedSum += fastest;
        speedSteps++;
      }
      if (k >= 60 && k % 60 === 0) {
        if (k > 60) {
          windows++;
          minWindowRot = Math.min(minWindowRot, maxRot);
          if (maxRot < R.idleMinRotationDeg * DEG && maxPos < R.idleMinTranslation * H) still++;
        }
        bones.forEach((bone, i) => readLocal(bone, snapQ[i]!, snapP[i]!, s));
        maxRot = 0;
        maxPos = 0;
      } else if (k > 60) {
        bones.forEach((bone, i) => {
          readLocal(bone, q, pp, s);
          maxRot = Math.max(maxRot, angleBetween(q, snapQ[i]!));
          maxPos = Math.max(maxPos, pp.distanceTo(snapP[i]!));
        });
      }
      if (k > 60 && k % 3 === 0 && groundBad.length < 5) {
        for (let i = 0; i < 4; i++) {
          const y = pr.pawPos(i, pp).y;
          if (Math.abs(y) > R.groundTolerance * H) groundBad.push(`${PAW_BONES[i]} at ${f2(y)} @ ${(k / 60).toFixed(1)} s`);
        }
        const bb = pr.bodyBounds();
        if (bb.minY < -R.floorTolerance * H) groundBad.push(`below the floor (${bb.minY.toFixed(3)}) @ ${(k / 60).toFixed(1)} s`);
        if (Math.abs(bb.maxZ) > tol) groundBad.push(`front at z ${bb.maxZ.toFixed(3)} @ ${(k / 60).toFixed(1)} s`);
        const lx = pr.locator(pp).x;
        if (Math.abs(lx) > tol) groundBad.push(`root bone at x ${f2(lx)} @ ${(k / 60).toFixed(1)} s`);
      }
    }
    const bounds = pr.bodyBounds();
    records.idleHeightCm = +bounds.maxY.toFixed(3);
    records.idleFastestBoneDegPerS = +((speedSum / Math.max(1, speedSteps)) / DEG).toFixed(2);
    res.bool(
      "motion.idleAlive",
      "motion",
      `idle never still (≥ ${R.idleMinRotationDeg}° per 1 s, ${R.idleSeconds} s)`,
      still === 0 && idleStillWindows === 0 && b.instance.currentAction() === "idle",
      still || idleStillWindows
        ? `${still}/${windows} still windows in long idle, ${idleStillWindows}/${idleWindows} in sequence`
        : `least motion in a 1 s window ${(minWindowRot / DEG).toFixed(2)}°; currentAction ${b.instance.currentAction()}`,
    );
    res.bool("motion.idleGround", "motion", `${R.idleSeconds} s idle: paws on the floor, stays at home`, groundBad.length === 0, groundBad.join("; ") || "ok");
    b.instance.dispose();
  }
  instance.dispose();
}

function travelChecks(factory: CharacterFactory, res: Results, records: Record<string, number | string>, findings: Findings, bindBody1Y: number): void {
  const H = TARGET_HEIGHT_CM;
  const results: Scenario[] = [];
  for (const travel of TRAVELS) {
    for (const start of STARTS) results.push(scenario(factory, H, STAGE, bindBody1Y, start, travel, findings));
  }
  // one leave/enter with the holder translated (planes must follow root.matrixWorld)
  const offset = new Vector3(0.6, 0, -0.4);
  results.push(scenario(factory, H, STAGE, bindBody1Y, "home", "leave_left", findings, offset));
  results.push(scenario(factory, H, STAGE, bindBody1Y, "away_left", "enter_left", findings, offset));

  const failed = results.filter((r) => !r.ok);
  res.bool(
    "travel.arrive",
    "travel",
    `${results.length} travels from ${STARTS.length} starts: right spot, facing, end state`,
    failed.length === 0,
    failed.length ? `${failed.length} failed; first: ${failed[0]!.label}: ${failed[0]!.problems[0]}` : `${results.length} of ${results.length} ok`,
    failed.map((r) => ({ scenario: r.label, problems: r.problems })),
  );
  const worstBy = new Map<Action, Scenario>();
  for (const r of results) {
    const w = worstBy.get(r.travel);
    if (!w || r.seconds > w.seconds) worstBy.set(r.travel, r);
  }
  const worst = [...worstBy.values()].sort((a, b) => b.seconds - a.seconds)[0]!;
  res.bool(
    "travel.time",
    "travel",
    `every travel ends within ${R.travelMaxSeconds} s`,
    worst.seconds <= R.travelMaxSeconds,
    `worst ${Number.isFinite(worst.seconds) ? worst.seconds.toFixed(2) : "∞"} s (${worst.label})`,
    Object.fromEntries([...worstBy.entries()].map(([k, v]) => [k, +v.seconds.toFixed(2)])),
  );
  for (const [k, v] of worstBy) records[`travelWorst_${k}`] = Number.isFinite(v.seconds) ? +v.seconds.toFixed(2) : "never";

  for (const spot of ["home", "left", "right", "back"] as Spot[]) {
    const rs = results.filter((r) => travelSpot(r.travel) === spot);
    const bad = rs.filter((r) => !r.ok);
    const sp = spotPosition(STAGE, spot, H);
    res.bool(
      `spots.${spot}`,
      "spots",
      spot === "home" ? "home: sits with its front at the glass" : `${spot}: sits wholly inside the window${spot === "back" ? ", in front of the back panel" : ""}`,
      bad.length === 0,
      bad.length ? `${bad[0]!.label}: ${bad[0]!.problems[0]}` : `${rs.length} arrivals at (${f2(sp.x)}, front ${f2(sp.z)})`,
    );
  }

  // Interruptions of a travel.
  {
    const probs: string[] = [];
    const cases: Array<{ travel: Action; at: number; by: Action }> = [
      { travel: "go_right", at: 1.0, by: "paw_wave" },
      { travel: "go_right", at: 2.0, by: "idle" },
      { travel: "go_back", at: 1.6, by: "acknowledge" },
      { travel: "go_left", at: 1.4, by: "go_right" },
    ];
    for (const c of cases) {
      const b = build(factory);
      const d = new Driver(b.instance, b.holder, H);
      const pr = new Probe(b.instance, b.holder, H, STAGE);
      const watch = new Watch(pr, findings, H, `${c.travel} interrupted by ${c.by}`, bindBody1Y, 2);
      b.instance.play("idle");
      runFor(d, watch, 1 / 60, 0.5);
      b.instance.play(c.travel);
      runFor(d, watch, 1 / 60, c.at);
      const at = pr.locator(new Vector3()).clone();
      b.instance.play(c.by);
      if (b.instance.currentAction() !== c.by) probs.push(`${c.travel}→${c.by}: currentAction() is ${b.instance.currentAction()} right after play`);
      const travelBy = isTravel(c.by);
      let maxMove = 0;
      const t = runUntil(d, watch, 1 / 60, R.travelMaxSeconds + 4, () => {
        maxMove = Math.max(maxMove, pr.locator(new Vector3()).distanceTo(at));
        return b.instance.currentAction() === "idle" && (c.by === "idle" ? true : b.instance.currentAction() !== c.by);
      });
      runFor(d, watch, 1 / 60, 1.5);
      watch.finish();
      if (t === Infinity) probs.push(`${c.travel}→${c.by}: never back to idle`);
      if (!travelBy && maxMove > R.bodyNearLocator * H) probs.push(`${c.travel}→${c.by}: kept going ${f2(maxMove)} cm after the interruption`);
      if (travelBy) {
        const sp = spotPosition(STAGE, travelSpot(c.by)!, H);
        const lx = pr.locator(new Vector3()).x;
        if (Math.abs(lx - sp.x) > R.spotTolerance * H) probs.push(`${c.travel}→${c.by}: ended at x ${f2(lx)}, not at ${travelSpot(c.by)}`);
      }
      b.instance.dispose();
    }
    res.bool("travel.interrupt", "travel", "an action interrupts a travel: it stops and plays it", probs.length === 0, probs[0] ?? `${cases.length} interruptions ok`, probs);
  }

  // Interrupting a crossing: the cat ends on one side within crossingSettleSeconds.
  {
    const probs: string[] = [];
    const triggers: Array<{ label: string; when: (pr: Probe) => boolean }> = [
      { label: "body first reaches the wall", when: (pr) => pr.straddle() === "left" },
      { label: "root bone at the wall plane", when: (pr) => pr.locator(new Vector3()).x <= -STAGE.width / 2 },
      { label: "just through", when: (pr) => pr.locator(new Vector3()).x <= -STAGE.width / 2 - 0.3 * H },
    ];
    let worstSettle = 0;
    for (const trig of triggers) {
      const b = build(factory);
      const d = new Driver(b.instance, b.holder, H);
      const pr = new Probe(b.instance, b.holder, H, STAGE);
      const watch = new Watch(pr, findings, H, `leave_left interrupted (${trig.label})`, bindBody1Y, 2);
      b.instance.play("idle");
      runFor(d, watch, 1 / 60, 0.5);
      b.instance.play("leave_left");
      const reached = runUntil(d, watch, 1 / 240, R.travelMaxSeconds, () => trig.when(pr));
      if (reached === Infinity) {
        probs.push(`leave_left never reached "${trig.label}"`);
        b.instance.dispose();
        continue;
      }
      b.instance.play("idle");
      const settle = runUntil(d, watch, 1 / 60, R.crossingSettleSeconds + 0.01, () => pr.straddle() === null);
      if (settle === Infinity) probs.push(`interrupted when "${trig.label}": still straddling after ${R.crossingSettleSeconds} s`);
      else worstSettle = Math.max(worstSettle, settle);
      // then wait for a settled rest (idle, the root bone still for settleSeconds)
      let stillFor = 0;
      const last = pr.locator(new Vector3()).clone();
      const idle = runUntil(d, watch, 1 / 60, R.travelMaxSeconds + 4, () => {
        const now = pr.locator(new Vector3());
        stillFor = now.distanceTo(last) < 0.0005 * H ? stillFor + 1 / 60 : 0;
        last.copy(now);
        return b.instance.currentAction() === "idle" && stillFor >= R.settleSeconds;
      });
      watch.finish();
      if (idle === Infinity) probs.push(`interrupted when "${trig.label}": never settled in idle`);
      const cb = pr.catBounds();
      if (cb.minX < -STAGE.width / 2 - 0.002 * H) probs.push(`interrupted when "${trig.label}": rests across the left wall`);
      b.instance.dispose();
    }
    records.crossingInterruptSettleS = +worstSettle.toFixed(2);
    res.bool("walls.finish", "walls", `an interrupted crossing ends on one side within ${R.crossingSettleSeconds} s`, probs.length === 0, probs[0] ?? `worst ${worstSettle.toFixed(2)} s to one side`, probs);
  }

  records.footSlideWorstCm = +findings.slideWorst.toFixed(4);
  records.footContacts = findings.slideContacts;
  records.walkSpeedMaxCmS = +findings.maxTravelSpeed.toFixed(2);
  res.bool(
    "travel.feet",
    "travel",
    `planted paws do not slide (≤ ${f2(R.maxFootSlide * H)} cm per contact)`,
    findings.slideWorst <= R.maxFootSlide * H && findings.slideContacts > 0,
    findings.slideContacts === 0 ? "no paw contacts during travels" : `worst ${findings.slideWorst.toFixed(3)} cm over ${findings.slideContacts} contacts (${findings.slideAt})`,
  );
}

function wallChecks(res: Results, records: Record<string, number | string>, f: Findings): void {
  const H = TARGET_HEIGHT_CM;
  records.motionMaxHalfWidthCm = +f.maxHalfWidth.toFixed(3);
  records.motionMinZOnStageCm = Number.isFinite(f.minZ) ? +f.minZ.toFixed(3) : "n/a";
  records.motionMaxFrontCm = Number.isFinite(f.maxFront) ? +f.maxFront.toFixed(3) : "n/a";
  records.hopsChecked = f.hops;
  records.clipSamplesBeyondWall = f.clipBeyondSamples;
  records.effectDrawnSamples = f.effectDrawnSamples;
  res.bool("motion.grounded", "motion", `settled idle: paws on the floor; curl_sleep/hide: on the floor (±${f2(R.groundTolerance * H)})`, f.ground.length === 0 && f.groundSamples > 0, f.ground[0] ?? `${f.groundSamples} settled samples ok`, f.ground);
  res.bool("walls.rest", "walls", "never rests straddling a wall or behind the back panel", f.restStraddle.length === 0 && f.restSamples > 0, f.restStraddle[0] ?? `${f.restSamples} resting samples inside`, f.restStraddle);
  res.bool("walls.away", "walls", "away: nothing drawn, light off", f.away.length === 0 && f.awaySamples > 0, f.away[0] ?? (f.awaySamples ? `${f.awaySamples} away samples, 0 draw calls` : "never away"), f.away);
  res.bool(
    "walls.clip",
    "walls",
    "nothing drawn beyond a wall (clipping planes, every vertex)",
    f.clip.length === 0 && f.clipBeyondSamples > 0,
    f.clip[0] ?? (f.clipBeyondSamples ? `${f.clipBeyondSamples} samples with vertices beyond a wall, all clipped` : "never beyond a wall (crossings not exercised)"),
    f.clip,
  );
  res.bool(
    "walls.hop",
    "walls",
    "crosses walls only in the air (paws up, body above standing)",
    f.hop.length === 0 && f.hops > 0,
    f.hop[0] ?? (f.hops ? `${f.hops} crossings, all airborne` : "no crossing while drawn"),
    f.hop,
  );
  res.bool("walls.paws", "walls", `no paw planted within ${f2(R.wallPawBand * H)} cm of a wall plane`, f.pawBand.length === 0, f.pawBand[0] ?? "ok", f.pawBand);
  const effectProblems = [...f.effectPresent, ...f.effectPlaced, ...f.effectStray];
  res.bool(
    "walls.effect",
    "walls",
    `wall effect on the wall plane during crossings, gone ≤ ${R.wallEffectFadeSeconds} s after`,
    effectProblems.length === 0 && f.effectCrossSamples > 0,
    effectProblems[0] ?? (f.effectCrossSamples ? `drawn in all ${f.effectCrossSamples} straddling samples` : "no crossing seen"),
    { present: f.effectPresent, placed: f.effectPlaced, stray: f.effectStray },
  );
  res.bool("walls.query", "walls", "crossing() reports where and when", f.query.length === 0, f.query[0] ?? `${f.querySamples} samples consistent`, f.query);
}

/** Structure, rest and spots at a second target height. */
function secondHeight(factory: CharacterFactory, res: Results, records: Record<string, number | string>): void {
  const H2 = R.secondHeight;
  const sub = new Results();
  const b = build(factory, undefined, { targetHeight: H2, stage: STAGE });
  const st = structureAndSkeleton(sub, {}, b, H2, "alt.");
  const structureFails = sub.checks.filter((c) => c.status === "fail");
  res.bool("alt.structure", "second height", `${H2} cm: structure and skeleton`, structureFails.length === 0, structureFails[0] ? `${structureFails[0].label}: ${structureFails[0].value}` : `${sub.checks.length} checks ok`);
  const sub2 = new Results();
  restChecks(sub2, {}, b, H2, STAGE, "alt.");
  const restFails = sub2.checks.filter((c) => c.status === "fail");
  res.bool("alt.size", "second height", `${H2} cm: sitting height, ground, home, inside`, restFails.length === 0, restFails[0] ? `${restFails[0].label}: ${restFails[0].value}` : sub2.checks.map((c) => c.value).slice(0, 1).join("") || "ok");
  b.instance.dispose();
  const f = new Findings();
  const runs: Scenario[] = [];
  for (const travel of ["go_left", "go_right", "go_back", "go_home", "leave_left", "enter_left"] as Action[]) {
    runs.push(scenario(factory, H2, STAGE, st.bindBody1Y, travel === "enter_left" ? "away_left" : travel === "go_home" ? "back" : "home", travel, f));
  }
  const bad = runs.filter((r) => !r.ok);
  const wallBad = [...f.clip, ...f.hop, ...f.restStraddle, ...f.effectPresent];
  const worst = Math.max(...runs.map((r) => r.seconds));
  records.secondHeightWorstTravelS = Number.isFinite(worst) ? +worst.toFixed(2) : "never";
  res.bool(
    "alt.spots",
    "second height",
    `${H2} cm: travels reach every spot and fit; crossings ok`,
    bad.length === 0 && wallBad.length === 0,
    bad[0] ? `${bad[0].label}: ${bad[0].problems[0]}` : wallBad[0] ?? `${runs.length} travels ok, worst ${worst.toFixed(2)} s`,
    bad.map((r) => ({ scenario: r.label, problems: r.problems })),
  );
}

function robustnessChecks(factory: CharacterFactory, res: Results, records: Record<string, number | string>, first: Built, H: number): void {
  const s = new Vector3();
  const w = STAGE.width / 2;
  // Dropped frames: 0.5 s steps mid-action and a run of them.
  {
    const b = build(factory);
    const d = new Driver(b.instance, b.holder, H);
    const bones = b.instance.skeleton.bones;
    const restLocal = bones.map((bone) => bone.position.clone());
    const pr = new Probe(b.instance, b.holder, H, STAGE);
    const random = createRandom(9001);
    const problems: string[] = [];
    const checkBounded = (label: string) => {
      pr.sync();
      for (let i = 0; i < bones.length; i++) {
        const e = bones[i]!.matrix.elements;
        if (!e.every(Number.isFinite)) {
          problems.push(`${label}: ${bones[i]!.name} not finite`);
          return;
        }
        if (bones[i]!.name === "root") continue;
        bones[i]!.matrix.decompose(s, new Quaternion(), new Vector3());
        if (s.distanceTo(restLocal[i]!) > R.boundedRange * H) {
          problems.push(`${label}: ${bones[i]!.name} moved ${f2(s.distanceTo(restLocal[i]!) / H)}·H from its bind offset`);
          return;
        }
      }
      const loc = pr.locator(new Vector3());
      if (Math.abs(loc.x) > w + R.offStageAllowance * H + 0.01 || loc.z < -STAGE.depth - 0.5 * H || loc.z > 0.5 * H) problems.push(`${label}: root bone at (${f2(loc.x)}, ${f2(loc.z)})`);
      const bb = pr.bodyBounds();
      const lim = w + 2 * H;
      if (!(bb.minX > -lim && bb.maxX < lim && bb.minZ > -STAGE.depth - H && bb.maxZ < H && bb.minY > -H && bb.maxY < 3 * H)) problems.push(`${label}: body outside the stage box`);
    };
    const schedule: Array<number | Action> = [
      ...Array<number>(60).fill(1 / 60), "go_left", ...Array<number>(12).fill(1 / 60), 0.5, "leave_right", 0.5, 0.5, "enter_left", 0.5, 0.5,
      "float", 0.5, "away", 0.5, 0.5, 0.5, "peek", 0.5, 0.5, "go_back", 0.5, "curl_sleep", ...Array<number>(6).fill(1 / 60), 0.5, "hide", 0.5, 0.5,
      "peek", 0.5, 0.5, "wake", 0.5, 0.5, "stretch", 0.5, "startle", 0.25, "leave_left", 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, "enter_right", 0.5, 0.5, 0.5, 0.5,
      "look_around", ...Array<number>(120).fill(1 / 60),
    ];
    for (const item of schedule) {
      if (typeof item === "string") b.instance.play(item);
      else {
        d.step(item);
        if (item >= 0.25) checkBounded(`after ${item} s step @ ${d.t.toFixed(2)} s`);
      }
      if (problems.length) break;
    }
    for (let k = 0; k < 20 && problems.length === 0; k++) {
      const r = random();
      if (r < 0.6) b.instance.play(ACTIONS[Math.floor(random() * ACTIONS.length)]!);
      else if (r < 0.8) b.instance.setMood(MOODS[Math.floor(random() * MOODS.length)]!);
      d.step(R.maxDt);
      checkBounded(`throttled run step ${k + 1}`);
    }
    for (let k = 0; k < 120 && problems.length === 0; k++) d.step(1 / 60);
    if (problems.length === 0) checkBounded("after recovery");
    res.bool("robust.dropped", "robustness", "0.5 s steps stay finite and bounded", problems.length === 0, problems[0] ?? "ok");
    b.instance.dispose();
  }

  // Zero dt: nothing moves, even right after play/setMood/setLookTarget.
  {
    const b = build(factory);
    const d = new Driver(b.instance, b.holder, H);
    for (let k = 0; k < 60; k++) d.step(1 / 60);
    const bones = b.instance.skeleton.bones;
    const snap = () =>
      bones.map((bone) => {
        const q = new Quaternion();
        const p = new Vector3();
        readLocal(bone, q, p, s);
        return { q, p };
      });
    let worstRot = 0;
    let worstPos = 0;
    let finite = true;
    for (const action of ["go_left", "leave_right", "startle", "float"] as Action[]) {
      const before = snap();
      b.instance.play(action);
      b.instance.setMood("playful");
      b.instance.setLookTarget(new Vector3(3 * H, 2 * H, -4 * H));
      for (let k = 0; k < 10; k++) {
        b.instance.update(d.t, 0);
        b.holder.updateMatrixWorld(true);
      }
      const q = new Quaternion();
      const p = new Vector3();
      bones.forEach((bone, i) => {
        if (!bone.matrix.elements.every(Number.isFinite)) finite = false;
        readLocal(bone, q, p, s);
        worstRot = Math.max(worstRot, angleBetween(q, before[i]!.q));
        worstPos = Math.max(worstPos, p.distanceTo(before[i]!.p));
      });
      for (let k = 0; k < 30; k++) d.step(1 / 60);
    }
    res.bool(
      "robust.zeroDt",
      "robustness",
      "zero dt changes nothing",
      finite && worstRot <= R.zeroDtRotationTolerance && worstPos <= 1e-5 * H,
      finite ? `moved ${worstRot.toExponential(1)} rad, ${(worstPos / H).toExponential(1)}·H` : "NaN after zero dt",
    );
    b.instance.dispose();
  }

  // Long run: 10,000 steps, no growth, no drift (go_home brings it home).
  {
    const b = build(factory);
    const d = new Driver(b.instance, b.holder, H);
    const pr = new Probe(b.instance, b.holder, H, STAGE);
    const random = createRandom(31337);
    const gc = (globalThis as { gc?: () => void }).gc;
    for (let k = 0; k < 120; k++) d.step(1 / 60);
    let objectsBefore = 0;
    b.instance.root.traverse(() => objectsBefore++);
    const resBefore = collectResources(b.instance.root);
    gc?.();
    gc?.();
    const heapBefore = process.memoryUsage().heapUsed;
    const counters0 = resourceCounters();
    let next = 0;
    let finite = true;
    for (let k = 0; k < R.longRunSteps; k++) {
      if (d.t >= next) {
        const r = random();
        if (r < 0.8) b.instance.play(ACTIONS[Math.floor(random() * ACTIONS.length)]!);
        else b.instance.setMood(MOODS[Math.floor(random() * MOODS.length)]!);
        next = d.t + 0.5 + random() * 2.5;
      }
      d.step(1 / 60);
      if (k % 50 === 0 && !b.instance.skeleton.bones.every((bone) => bone.matrix.elements.every(Number.isFinite))) finite = false;
    }
    const counters1 = resourceCounters();
    b.instance.play("go_home");
    const back = runUntil(d, null, 1 / 60, R.travelMaxSeconds + 4, () => b.instance.currentAction() === "idle");
    for (let k = 0; k < 120; k++) d.step(1 / 60);
    gc?.();
    gc?.();
    const heapAfter = process.memoryUsage().heapUsed;
    let objectsAfter = 0;
    b.instance.root.traverse(() => objectsAfter++);
    const resAfter = collectResources(b.instance.root);
    pr.sync();
    const loc = pr.locator(new Vector3());
    const drift = Math.abs(loc.x);
    const created = {
      geometry: counters1.geometry - counters0.geometry - 1,
      material: counters1.material - counters0.material - 1,
      texture: counters1.texture - counters0.texture - 1,
      object: counters1.object - counters0.object - 1,
    };
    const sameRes =
      resBefore.geometries.size === resAfter.geometries.size &&
      resBefore.materials.size === resAfter.materials.size &&
      resBefore.textures.size === resAfter.textures.size &&
      [...resAfter.geometries].every((g) => resBefore.geometries.has(g)) &&
      [...resAfter.materials].every((m) => resBefore.materials.has(m)) &&
      [...resAfter.textures].every((t) => resBefore.textures.has(t));
    const growth = heapAfter - heapBefore;
    const problems: string[] = [];
    if (!finite) problems.push("NaN");
    if (objectsAfter !== objectsBefore) problems.push(`objects ${objectsBefore}→${objectsAfter}`);
    if (!sameRes) problems.push("geometry/material/texture set changed");
    if (created.geometry > 0 || created.material > 0 || created.texture > 0) problems.push(`created during updates: ${created.geometry} geometries, ${created.material} materials, ${created.texture} textures`);
    if (gc && growth > R.maxHeapGrowthBytes) problems.push(`heap +${(growth / 1048576).toFixed(1)} MB`);
    if (back === Infinity) problems.push("go_home after the run never ended");
    if (drift > R.spotTolerance * H) problems.push(`not home after go_home (x ${f2(loc.x)})`);
    records.longRunHeapGrowthKB = gc ? Math.round(growth / 1024) : "gc unavailable";
    records.longRunObject3DsCreated = created.object;
    res.bool(
      "robust.longRun",
      "robustness",
      `${R.longRunSteps.toLocaleString("en-US")} steps: no growth, no drift`,
      problems.length === 0,
      problems.join("; ") || `heap ${gc ? `${(growth / 1048576).toFixed(2)} MB` : "n/a"}, home within ${f2(drift)} cm`,
    );
    b.instance.dispose();
  }

  // Determinism and isolation.
  {
    const a = build(factory);
    const c = build(factory);
    const da = new Driver(a.instance, a.holder, H);
    const dc = new Driver(c.instance, c.holder, H);
    const events = makeFuzzSequence(FUZZ_SEED, FUZZ3_DURATION_S, ACTIONS).filter((e) => e.t < 30);
    let ev = 0;
    let worst = 0;
    let actionMismatch = false;
    let crossingMismatch = false;
    for (let k = 0; k < 30 * 60; k++) {
      while (ev < events.length && events[ev]!.t <= da.t + 1e-9) {
        da.apply(events[ev]!);
        dc.apply(events[ev]!);
        ev++;
      }
      da.step(1 / 60);
      dc.step(1 / 60);
      worst = Math.max(worst, maxAbsDiff(snapshotMatrices(a.instance.skeleton.bones), snapshotMatrices(c.instance.skeleton.bones)));
      if (a.instance.currentAction() !== c.instance.currentAction()) actionMismatch = true;
      if (JSON.stringify(a.instance.crossing?.() ?? null) !== JSON.stringify(c.instance.crossing?.() ?? null)) crossingMismatch = true;
    }
    const overlap = resourcesOverlap(collectResources(a.instance.root), collectResources(c.instance.root));
    const shared = a.instance.skeleton === c.instance.skeleton || a.instance.root === c.instance.root;
    const problems: string[] = [];
    if (worst > 0) problems.push(`poses differ by ${worst.toExponential(2)}`);
    if (actionMismatch) problems.push("currentAction differs");
    if (crossingMismatch) problems.push("crossing() differs");
    if (overlap > 0) problems.push(`${overlap} shared geometries/materials/textures`);
    if (shared) problems.push("instances share root or skeleton");
    res.bool("robust.determinism", "robustness", "deterministic + independent instances", problems.length === 0, problems.join("; ") || "identical");
    a.instance.dispose();
    c.instance.dispose();
  }

  // dispose()
  {
    const b = build(factory);
    const resources = collectResources(b.instance.root);
    const pending = new Set<unknown>();
    const all: Array<BufferGeometry | Material | Texture> = [...resources.geometries, ...resources.materials, ...resources.textures];
    for (const r of all) {
      pending.add(r);
      r.addEventListener("dispose", () => pending.delete(r));
    }
    let threw = "";
    try {
      b.instance.dispose();
    } catch (error) {
      threw = String(error);
    }
    const left = [...pending].map((r) => {
      const x = r as { isTexture?: boolean; isMaterial?: boolean; type?: string; name?: string };
      return `${x.isTexture ? "texture" : x.isMaterial ? "material" : "geometry"} ${x.name || x.type || ""}`.trim();
    });
    const unreachable = Math.max(0, b.created.texture - resources.textures.size);
    res.add(
      "robust.dispose",
      "robustness",
      "dispose() releases geometry/materials/textures",
      threw || left.length ? "fail" : unreachable > 0 ? "warn" : "pass",
      threw
        ? `dispose threw: ${threw}`
        : left.length
          ? `not disposed: ${left.join(", ")}`
          : `${resources.geometries.size} geometries, ${resources.materials.size} materials, ${resources.textures.size} textures` + (unreachable ? `; ${unreachable} texture(s) not reachable from materials, unverified` : ""),
    );
    records.createdGeometries = b.created.geometry;
    records.createdMaterials = b.created.material;
    records.createdTextures = b.created.texture;
  }
  first.instance.dispose();
}
