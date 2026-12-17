/**
 * The snow globe scene (`?offline=1&scene=globe&framing=ball|shelf&time=day|night`; plan:
 * `PLAN-snow-globe.md`): a small Christmas village in the snow, built from simple shapes, standing
 * inside the unchanged bookshelf box. Offline mode only; without `scene=globe` nothing here is built.
 *
 * Drawn cheaply, because every view draws it (66 times a frame):
 * - **The village** (houses, church, trees, lamps, fence, bulbs, the snow, and the ball's wooden
 *   base) is one merged mesh, unlit, its light baked into the vertex colours once at build time
 *   (`globeLayout.ts`: one soft light from the side by day with shadows falling away from it; by
 *   night the lamps' pools with their shadows, the windows' spill and a deep blue fill). 1 draw call.
 * - **Glows, snow and the base's contact shadow** are one mesh of quads (premultiplied blending:
 *   halos add light, flakes and the shadow cover). The flakes move in the vertex shader on the
 *   loop's phase, so the snow repeats exactly. 1 draw call.
 * - **The glass** (ball framing): a bright rim on the sphere's outline and one highlight, both quads
 *   facing each view; nothing is computed across the screen. 1 draw call.
 * - **Light on the shelf:** the box is never changed; the scene's own few point lights (the lamps,
 *   or the globe's glow, at night; a soft light from the left by day) light the board and the book
 *   covers a little, as real lights in a shelf would.
 *
 * `globeIn=0` (or `setShown(false)`) hides everything here, lights included, so the page draws the
 * empty shelf exactly.
 */
import {
  BufferAttribute,
  BufferGeometry,
  Color,
  CustomBlending,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  AdditiveBlending,
  PointLight,
  ShaderMaterial,
} from "three";
import {
  BALL,
  contactOcclusion,
  groundHeight,
  irradianceAt,
  loopPhase,
  makeFlakes,
  smoothstep,
  viewAt,
  itemRise,
  GROW,
  WINDOW,
  villageFor,
  type Flake,
  type GlobeConfig,
  type LightEnv,
  type LightSpec,
  type Occluder,
  type PointLightSpec,
  type V3,
  type VillageSpec,
} from "./globeLayout";
import { BACK_Z, LIFT, PISTE_HALF_WIDTH, makeLift, makeSlope, mountainVillage, pisteLine, planDistance, skierRoute } from "./mountainLayout";
import { MountainMotion } from "./mountain";
import { LivelyParts, type LivelyDescription } from "./lively";
import { livelyViewAt } from "./livelyLayout";
import { LIFT_LIVELY, makeLivelyLift, stationPads } from "./skierRound";
import { LIVELY_PIECES, boundsOf, loadLivelyModels, placed, type LivelyModels } from "./livelyModels";
import { windowTriangles, type VillageWindow } from "./village/villageModels";
import { SHELF_LIGHT, livelyShelfLights } from "./livelyLight";

const HALF_WIDTH = WINDOW.width / 2;

/** sRGB hex to linear RGB (three's colour management does the conversion). */
function lin(hex: string, k = 1): V3 {
  const c = new Color(hex);
  return [c.r * k, c.g * k, c.b * k];
}
const BLACK: V3 = [0, 0, 0];
const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const scale = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const unit = (a: V3): V3 => scale(a, 1 / (Math.hypot(a[0], a[1], a[2]) || 1));

/** Colours (sRGB) and light levels for each time of day. */
const LOOK = {
  snow: "#f2f6ff",
  roofSnow: "#f4f7ff",
  pine: "#2c5a3a",
  trunk: "#5b3b26",
  fence: "#8a6440",
  post: "#2b2a2e",
  door: "#4a2e20",
  glassDay: "#22303d",
  baseWood: "#4a2d1c",
  baseTrim: "#b58d4c",
  windowNight: [1.0, 0.6, 0.26] as V3,
  lanternNight: [1.0, 0.72, 0.38] as V3,
  lanternDay: [0.55, 0.55, 0.5] as V3,
  bulbs: [[1.0, 0.07, 0.05], [0.08, 0.8, 0.18], [1.0, 0.62, 0.08], [0.15, 0.32, 1.0]] as V3[],
  star: [1.0, 0.78, 0.3] as V3,
} as const;

/** The day's light: from the left and a little from the front, low (about 20 degrees), so shadows fall long to the right and back. */
const SUN_DIR: V3 = unit([-0.85, 0.36, 0.38]);

/** Linear colour with a gentle shoulder above 0.8 (the page shows the village untoned). */
function shoulder(c: number): number {
  return c < 0.8 ? c : 0.8 + 0.2 * (1 - Math.exp(-(c - 0.8) / 0.2));
}

/** Merged, unlit, vertex-coloured geometry with what the bake needs per vertex. */
class Mesher {
  readonly pos: number[] = [];
  readonly nrm: number[] = [];
  readonly alb: number[] = [];
  readonly emi: number[] = [];
  readonly item: number[] = [];
  readonly ao: number[] = [];
  /** Which light environment lights the vertex: 0 the village, 1 outside the ball (the base). */
  readonly env: number[] = [];
  readonly idx: number[] = [];
  envIndex = 0;

  vert(p: V3, n: V3, a: V3, e: V3, item: number, ao = 0): number {
    this.pos.push(...p);
    this.nrm.push(...n);
    this.alb.push(...a);
    this.emi.push(...e);
    this.item.push(item);
    this.ao.push(ao);
    this.env.push(this.envIndex);
    return this.pos.length / 3 - 1;
  }

  /** A flat convex polygon; its normal is turned away from `from` (or is `n`). */
  face(ps: V3[], a: V3, e: V3, item: number, from: V3 | null, n: V3 | null = null): void {
    let nn = n ?? unit(cross(sub(ps[1]!, ps[0]!), sub(ps[2]!, ps[0]!)));
    if (from && !n) {
      const c = scale(ps.reduce((s, p) => add(s, p), [0, 0, 0] as V3), 1 / ps.length);
      if (dot(nn, sub(c, from)) < 0) nn = scale(nn, -1);
    }
    const base = this.pos.length / 3;
    for (const p of ps) this.vert(p, nn, a, e, item);
    for (let i = 1; i < ps.length - 1; i++) this.idx.push(base, base + i, base + i + 1);
  }

  box(min: V3, max: V3, a: V3, e: V3, item: number, bottom = false): void {
    const [x0, y0, z0] = min;
    const [x1, y1, z1] = max;
    const c: V3 = [(x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2];
    this.face([[x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1]], a, e, item, c);
    this.face([[x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0]], a, e, item, c);
    this.face([[x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1]], a, e, item, c);
    this.face([[x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0]], a, e, item, c);
    this.face([[x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0]], a, e, item, c);
    if (bottom) this.face([[x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1]], a, e, item, c);
  }

  /** A cone (or pyramid with segs = 4) standing at `base`, apex up; faceted. */
  cone(base: V3, r: number, h: number, segs: number, a: V3, item: number, rot = 0, capped = true): void {
    const apex: V3 = [base[0], base[1] + h, base[2]];
    const axis: V3 = [base[0], base[1] + h * 0.3, base[2]];
    const ring: V3[] = [];
    for (let i = 0; i < segs; i++) {
      const t = rot + (i / segs) * Math.PI * 2;
      ring.push([base[0] + r * Math.cos(t), base[1], base[2] + r * Math.sin(t)]);
    }
    for (let i = 0; i < segs; i++) this.face([ring[i]!, ring[(i + 1) % segs]!, apex], a, BLACK, item, axis);
    if (capped) this.face([...ring].reverse(), a, BLACK, item, null, [0, -1, 0]);
  }

  /** A square tube of width `w` from `a` to `b` (a cable, a rail). */
  tube(a: V3, b: V3, w: number, col: V3, item: number): void {
    const d = unit(sub(b, a));
    const u = unit(Math.abs(d[1]) > 0.95 ? cross(d, [1, 0, 0]) : cross(d, [0, 1, 0]));
    const v2 = cross(u, d);
    const h = w / 2;
    const c = [add(scale(u, h), scale(v2, h)), add(scale(u, -h), scale(v2, h)), add(scale(u, -h), scale(v2, -h)), add(scale(u, h), scale(v2, -h))];
    const mid = scale(add(a, b), 0.5);
    for (let i = 0; i < 4; i++) {
      const p = c[i]!, q = c[(i + 1) % 4]!;
      this.face([add(a, p), add(b, p), add(b, q), add(a, q)], col, BLACK, item, mid);
    }
  }

  /** A small octahedron (a bulb or a lantern's flame), emissive only. */
  gem(c: V3, s: number, e: V3, item: number): void {
    const px: V3 = [c[0] + s, c[1], c[2]], nx: V3 = [c[0] - s, c[1], c[2]];
    const py: V3 = [c[0], c[1] + s * 1.3, c[2]], ny: V3 = [c[0], c[1] - s * 1.1, c[2]];
    const pz: V3 = [c[0], c[1], c[2] + s], nz: V3 = [c[0], c[1], c[2] - s];
    for (const [a, b] of [[px, pz], [pz, nx], [nx, nz], [nz, px]] as [V3, V3][]) {
      this.face([a, b, py], BLACK, e, item, c);
      this.face([b, a, ny], BLACK, e, item, c);
    }
  }
}

/**
 * One quad of the glow mesh: kind 0 a halo (adds light; `tw` twinkles it slowly), 1 a flake (`start`:
 * where in the snow's arrival it fades in), 2 a soft shadow on the floor, 3 a puff of chimney smoke
 * (`fall`: phase, puffs per loop; `sway`: drift and rise, cm).
 */
interface Sprite { c: V3; size: number; color: V3; alpha: number; kind: 0 | 1 | 2 | 3; flake?: Flake; tw?: [number, number]; start?: number; fall?: number[]; sway?: number[] }

const SPRITE_VERT = /* glsl */ `
uniform float uPhase;
uniform float uLights;
uniform float uSnowIn;
uniform float uSmoke;
attribute vec2 aTw;
attribute float aStart;
attribute vec2 aCorner;
attribute float aSize;
attribute vec3 aColor;
attribute float aAlpha;
attribute float aKind;
attribute vec4 aFall;
attribute vec3 aSway;
varying vec2 vCorner;
varying vec3 vColor;
varying float vAlpha;
varying float vKind;
void main() {
  vec3 c = position;
  float fade = 1.0;
  if (aKind > 0.5 && aKind < 1.5) {
    // a flake: whole falls and sways per loop, so the snow repeats exactly (flakeAt in globeLayout.ts)
    float raw = aFall.x + aFall.y * uPhase;
    float fall = raw - floor(raw);
    float a = 6.2831853 * aSway.y * uPhase + aSway.z;
    c = vec3(position.x + aSway.x * sin(a), aFall.z - fall * (aFall.z - aFall.w), position.z + 0.5 * aSway.x * cos(a));
    fade = smoothstep(0.0, 0.06, fall) * (1.0 - smoothstep(0.9, 1.0, fall));
    // the snow's arrival and leaving: each flake fades in (or out) at its own point
    fade *= smoothstep(aStart, aStart + 0.15, uSnowIn);
  }
  float size = aSize;
  if (aKind < 0.5) {
    // the lights come on last; the coloured bulbs twinkle slowly, twice a loop
    fade = uLights * (1.0 - aTw.x * (0.5 + 0.5 * sin(6.2831853 * (2.0 * uPhase + aTw.y))));
  }
  if (aKind > 2.5) {
    // a puff of chimney smoke, rising and drifting, a whole number of puffs a loop
    float q = fract(aFall.x + aFall.y * uPhase);
    c = position + vec3(aSway.x * q + 0.04 * sin(6.2831853 * (1.5 * q + aFall.x)), aSway.y * q, 0.0);
    size = aSize * (0.45 + 1.4 * q);
    fade = smoothstep(0.0, 0.12, q) * (1.0 - smoothstep(0.5, 1.0, q)) * uSmoke;
  }
  vec4 mv;
  if (aKind > 1.5 && aKind < 2.5) {
    mv = modelViewMatrix * vec4(c.x + aCorner.x * size, c.y, c.z + aCorner.y * size, 1.0);
  } else {
    mv = modelViewMatrix * vec4(c, 1.0);
    mv.xy += aCorner * size;
    // a halo is drawn a little nearer the eye, so the lantern or bulb it surrounds does not cut it
    if (aKind < 0.5) mv.z += aSize * 0.9;
  }
  gl_Position = projectionMatrix * mv;
  vCorner = aCorner;
  vColor = aColor * fade;
  vAlpha = aAlpha * fade;
  vKind = aKind;
}`;

const SPRITE_FRAG = /* glsl */ `
varying vec2 vCorner;
varying vec3 vColor;
varying float vAlpha;
varying float vKind;
void main() {
  float r = length(vCorner);
  float a;
  if (vKind < 0.5) a = exp(-r * r * 4.5) * (1.0 - smoothstep(0.75, 1.0, r));
  else if (vKind < 1.5) a = 1.0 - smoothstep(0.45, 1.0, r);
  else if (vKind < 2.5) a = 1.0 - smoothstep(0.15, 1.0, r);
  else a = exp(-r * r * 3.0) * (1.0 - smoothstep(0.7, 1.0, r));
  gl_FragColor = vec4(vColor * a, vAlpha * a);
  #include <colorspace_fragment>
}`;

/**
 * The mountain's village (one mesh): `color` is the light it gets with every lamp and window out,
 * `aLit` what the lamps, windows and bulbs add (`uLights`, 0..1). While arriving or leaving
 * (`uGrow`, globeLayout.ts GROW) the snow's height grows from the board, and each item grows from
 * its base (`aBase`) on its step in its turn (`aRise.x`, 0 the lowest .. 1 the lift); `aRise.y` 0 is
 * the snow itself. At uGrow = uLights = 1 it is the finished picture.
 */
const VILLAGE_VERT = /* glsl */ `
uniform float uGrow;
uniform float uLights;
attribute vec3 aLit;
attribute vec3 aClean;
attribute vec3 aBase;
attribute vec2 aRise;
varying vec3 vCol;
float shoulder(float c) { return c < 0.8 ? c : 0.8 + 0.2 * (1.0 - exp(-(c - 0.8) / 0.2)); }
void main() {
  vec3 p = position;
  float e = smoothstep(${GROW.snow[0].toFixed(3)}, ${GROW.snow[1].toFixed(3)}, uGrow);
  if (aRise.y < 0.5) {
    p.y = position.y * e;
  } else {
    float a = ${GROW.itemStart.toFixed(3)} + ${GROW.itemSpread.toFixed(3)} * aRise.x;
    float k = smoothstep(a, a + ${GROW.itemSpan.toFixed(3)}, uGrow);
    vec3 b = vec3(aBase.x, aBase.y * e, aBase.z);
    p = b + (position - aBase) * vec3(mix(0.3, 1.0, k), k, mix(0.3, 1.0, k));
    // a rising item comes up from just under the snow, so nothing lies flat on it; not yet risen, nothing
    p.y -= (1.0 - k) * 0.12;
    if (k <= 0.0) p = vec3(0.0, -50.0, 0.0);
  }
  // the snow shows the houses' and trees' shadows only as they rise
  vec3 base = aRise.y < 0.5 ? mix(aClean, color, smoothstep(${GROW.itemStart.toFixed(3)}, ${(GROW.itemStart + GROW.itemSpread + GROW.itemSpan).toFixed(3)}, uGrow)) : color;
  vec3 c = base + aLit * uLights;
  vCol = vec3(shoulder(c.r), shoulder(c.g), shoulder(c.b));
  gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
}`;

const VILLAGE_FRAG = /* glsl */ `
varying vec3 vCol;
void main() {
  gl_FragColor = vec4(vCol, 1.0);
  #include <colorspace_fragment>
}`;

const GLASS_VERT = /* glsl */ `
uniform vec3 uCentre;
uniform float uR;
uniform vec3 uLight;
attribute vec2 aCorner;
attribute float aKind;
varying vec2 vCorner;
varying float vKind;
varying float vY;
void main() {
  vec3 c = uCentre;
  float size = uR * 1.004;
  vec4 mv;
  if (aKind > 0.5) {
    // the highlight: where this view sees the light reflected (half-way between light and eye),
    // a short streak lying along the glass's curve
    vec3 v = normalize(cameraPosition - uCentre);
    c = uCentre + uR * normalize(uLight + v);
    size = uR * 0.07;
    mv = modelViewMatrix * vec4(c, 1.0);
    vec2 radial = normalize(mv.xy - (modelViewMatrix * vec4(uCentre, 1.0)).xy);
    vec2 tangent = vec2(radial.y, -radial.x); // (tangent, radial) keeps the quad front-facing
    mv.xy += (aCorner.x * 2.6 * tangent + aCorner.y * 0.75 * radial) * size;
  } else {
    mv = modelViewMatrix * vec4(c, 1.0);
    mv.xy += aCorner * size;
  }
  gl_Position = projectionMatrix * mv;
  vCorner = aCorner;
  vKind = aKind;
  // the views differ only sideways, so a quad's up is the world's up
  vY = c.y + aCorner.y * size;
}`;

const GLASS_FRAG = /* glsl */ `
uniform vec3 uRim;
uniform vec3 uSpot;
uniform float uBaseTop;
uniform vec2 uLightXY;
varying vec2 vCorner;
varying float vKind;
varying float vY;
void main() {
  float r = length(vCorner);
  vec3 col;
  if (vKind < 0.5) {
    float a = smoothstep(0.89, 0.985, r) * (1.0 - smoothstep(0.985, 1.0, r));
    float side = 0.55 + 0.45 * max(0.0, dot(vCorner / max(r, 1e-4), uLightXY));
    a *= side * smoothstep(uBaseTop, uBaseTop + 0.3, vY);
    col = uRim * a;
  } else {
    float a = exp(-r * r * 5.0) * (1.0 - smoothstep(0.8, 1.0, r));
    col = uSpot * a;
  }
  gl_FragColor = vec4(col, 1.0);
  #include <colorspace_fragment>
}`;

export interface GlobeDescription {
  framing: string;
  time: string;
  slope: string | null;
  skiers: boolean | null;
  arriveS: number;
  leaveS: number;
  loopS: number;
  flakes: number;
  meshes: number;
  triangles: { village: number; sprites: number; glass: number; moving: number; total: number };
  vertices: number;
  pointLights: number;
  bakeMs: number;
  shown: boolean;
  /** The mountain's lively parts (only with `lively=1`). */
  lively?: LivelyDescription;
}

export class SnowGlobe {
  readonly group = new Group();
  private readonly phase = { value: 0 };
  private readonly owned: { dispose(): void }[] = [];
  private readonly info: GlobeDescription;
  /** The mountain's skiers and chairs (mountain framing only). */
  private readonly motion: MountainMotion | null = null;
  /** The mountain's lively parts (`lively=1` only): climbers, the balloon, snow in front. */
  private readonly lively: LivelyParts | null = null;
  private readonly windows: { c: V3; normal: V3; w: number; h: number }[];
  /** Arriving and leaving (mountain): how far in, the lights, the falling snow, the smoke. */
  private readonly grow = { value: 1 };
  private readonly lightsOn = { value: 1 };
  private readonly snowIn = { value: 1 };
  private readonly smoke = { value: 1 };
  private readonly shelfLights: { light: PointLight; full: number }[] = [];
  /** The lively balloon's burner on the shelf, by night: it goes with the balloon and its flame. */
  private burnerLight: PointLight | null = null;
  private shownSetting = true;

  private constructor(readonly config: GlobeConfig, models: LivelyModels | null = null) {
    this.group.name = "snow-globe";
    const t0 = performance.now();
    const mountain = config.framing === "mountain";
    // the lively village's modelled pieces (livelyModels.ts; only with lively=1)
    const lm = mountain && config.lively ? models : null;
    const slope = mountain ? makeSlope(config.slope) : null;
    // the mountain's village is placed on its slope (and cuts its level steps) before the snow is built
    const v: VillageSpec = slope ? { origin: [0, 0, 0], ground: villageFor("shelf").ground, ...mountainVillage(slope) } : villageFor(config.framing);
    const night = config.time === "night";
    const m = new Mesher();
    const sprites: Sprite[] = [];
    const occluders: Occluder[] = [];
    const pointLights: PointLightSpec[] = [];
    const lanterns: V3[] = [];
    const s = config.framing === "ball" ? 0.5 : mountain ? 0.75 : 1; // light reach scales with the village
    let item = 1;
    const o = v.origin;
    const at = (x: number, y: number, z: number): V3 => [o[0] + x, o[1] + y, o[2] + z];
    const gh = slope ? (x: number, z: number) => slope.height(x, z) : (x: number, z: number) => groundHeight(v.ground, x, z);
    const occ = (min: V3, max: V3, id: number) => occluders.push({ min, max, item: id });
    /** For the mountain's arrival: each item's base (null: each vertex rises from the snow below it) and its turn (0 low .. 1 the lift). */
    const rise = new Map<number, { base: V3 | null; r: number }>();
    const turn = (y: number) => Math.min(0.85, Math.max(0, y / 7.5) * 0.85);
    const winE = night ? LOOK.windowNight : BLACK;
    const winA = night ? BLACK : lin(LOOK.glassDay);
    const trimDark = lin("#2a1d16");

    /** The chimneys' tops (the lively village's smoke rises from them). */
    const chimneys: V3[] = [];
    /** Every lit window (the lively village's shelf light and blinds use them; nothing is drawn for this list). */
    const windowList: { c: V3; normal: V3; w: number; h: number }[] = [];
    /**
     * A lit window on a wall: the pane, a cross of glazing bars, a glow and (at night) its spill on the
     * snow. The lively village's modelled pieces give a shape: `arch` a pointed arch with no bars (the
     * church's), `glow` only the glow and the light (a light inside an opening: the belfry).
     */
    const windowOn = (c: V3, normal: V3, w: number, h: number, id: number, shape: VillageWindow["shape"] = "square", glows = true, glowK = 1) => {
      const arched = shape === "arch", paneless = shape === "glow";
      // a tall arch's glow by its area, not its height (seven of them must not wash the church out)
      const glowSize = arched ? Math.sqrt(w * h) * 2.4 : Math.max(w, h) * 1.6;
      windowList.push({ c, normal, w, h });
      const right: V3 = unit(cross([0, 1, 0], normal));
      const off = scale(normal, 0.012);
      const p = add(c, off);
      const hw = scale(right, w / 2), hh: V3 = [0, h / 2, 0];
      if (paneless) {
        if (night) {
          sprites.push({ c: add(c, scale(normal, 0.05)), size: glowSize, color: scale(LOOK.windowNight, 0.1 * glowK), alpha: 0, kind: 0 });
          pointLights.push({ kind: "point", pos: add(c, scale(normal, 0.08)), color: scale(LOOK.windowNight, 0.5 * glowK), r0: 0.35 * s, range: 1.6 * s, facing: normal, shadow: false, item: id });
        }
        return;
      }
      if (arched) {
        // the pane's own outline (villageModels.ts windowOutline), as the church's openings are
        for (const tri of windowTriangles({ c, normal, w, h, shape })) m.face(tri, winA, winE, id, null, normal);
        if (night) {
          sprites.push({ c: add(c, scale(normal, 0.05)), size: glowSize, color: scale(LOOK.windowNight, 0.1 * glowK), alpha: 0, kind: 0 });
          pointLights.push({ kind: "point", pos: add(c, scale(normal, 0.08)), color: scale(LOOK.windowNight, 0.5 * glowK), r0: 0.35 * s, range: 1.6 * s, facing: normal, shadow: false, item: id });
        }
        return;
      } else m.face([sub(sub(p, hw), hh), sub(add(p, hw), hh), add(add(p, hw), hh), add(sub(p, hw), hh)], winA, winE, id, null, normal);
      const bar = 0.02 * Math.max(1, w / 0.2);
      const q = add(c, scale(normal, 0.02));
      const bw = scale(right, bar / 2);
      m.face([sub(sub(q, bw), hh), sub(add(q, bw), hh), add(add(q, bw), hh), add(sub(q, bw), hh)], trimDark, BLACK, id, null, normal);
      const bh: V3 = [0, bar / 2, 0];
      m.face([sub(sub(q, hw), bh), sub(add(q, hw), bh), add(add(q, hw), bh), add(sub(q, hw), bh)], trimDark, BLACK, id, null, normal);
      if (night && glows) {
        sprites.push({ c: add(c, scale(normal, 0.05)), size: Math.max(w, h) * 1.6, color: scale(LOOK.windowNight, 0.1), alpha: 0, kind: 0 });
        pointLights.push({ kind: "point", pos: add(c, scale(normal, 0.08)), color: scale(LOOK.windowNight, 0.5), r0: 0.35 * s, range: 1.6 * s, facing: normal, shadow: false, item: id });
      }
    };

    /** A gabled body facing the glass, with its snowy roof; used by the houses and the church. */
    const gabled = (x: number, z: number, w: number, d: number, h: number, roof: number, wall: V3, trim: V3, id: number) => {
      const y0 = gh(x, z) - 0.06;
      const x0 = x - w / 2, x1 = x + w / 2, z0 = z - d / 2, z1 = z + d / 2, yt = y0 + h, yr = yt + roof;
      const centre: V3 = at(x, y0 + h / 2, z);
      m.box(at(x0, y0, z0), at(x1, yt, z1), wall, BLACK, id);
      m.face([at(x0, yt, z1), at(x1, yt, z1), at(x, yr, z1)], wall, BLACK, id, centre);
      m.face([at(x1, yt, z0), at(x0, yt, z0), at(x, yr, z0)], wall, BLACK, id, centre);
      const ov = 0.1 * Math.max(0.5, w / 1.8);
      const t = 0.07 * Math.max(0.6, w / 1.8);
      const run = w / 2 + ov, drop = (roof * ov) / (w / 2);
      for (const side of [-1, 1]) {
        const ex = x + side * run, ey = yt - drop;
        const top: V3[] = [at(ex, ey + t, z1 + ov), at(x, yr + t, z1 + ov), at(x, yr + t, z0 - ov), at(ex, ey + t, z0 - ov)];
        const bot: V3[] = [at(ex, ey, z1 + ov), at(x, yr, z1 + ov), at(x, yr, z0 - ov), at(ex, ey, z0 - ov)];
        const up = unit(cross(sub(top[1]!, top[0]!), sub(top[3]!, top[0]!)));
        const n = up[1] < 0 ? scale(up, -1) : up;
        m.face(top, lin(LOOK.roofSnow), BLACK, id, null, n);
        m.face(bot, trim, BLACK, id, null, scale(n, -1));
        m.face([bot[0]!, top[0]!, top[1]!, bot[1]!], trim, BLACK, id, centre);
        m.face([bot[3]!, top[3]!, top[2]!, bot[2]!], trim, BLACK, id, centre);
        m.face([bot[0]!, bot[3]!, top[3]!, top[0]!], lin(LOOK.roofSnow), BLACK, id, centre);
      }
      occ(at(x0, y0, z0), at(x1, yt + roof * 0.5, z1), id);
      occ(at(x - w / 4, yt, z0), at(x + w / 4, yr, z1), id);
      return { y0, yt, yr, x0, x1, z0, z1, ov };
    };

    /** A modelled piece's triangles into the village's mesh (their own normals), each part's colour as given or overridden. */
    const putModel = (tris: ReturnType<typeof placed>, id: number, part: (name: string, albedo: V3) => { a: V3; e: V3 } = (_n, a) => ({ a, e: BLACK })) => {
      for (const t of tris) {
        const { a, e } = part(t.part, t.albedo);
        const i0 = m.vert(t.p[0], t.n[0], a, e, id), i1 = m.vert(t.p[1], t.n[1], a, e, id), i2 = m.vert(t.p[2], t.n[2], a, e, id);
        m.idx.push(i0, i1, i2);
      }
    };
    /** A modelled house on its step: its windows drawn at its anchors, its chimney's smoke, the coded house's shadows. */
    const modelHouse = (hs: VillageSpec["houses"][number], id: number) => {
      if (!lm) return;
      const piece = hs.wall === "#b4554c" ? lm.houseRed : hs.wall === "#d8b36c" ? lm.houseOchre : lm.houseBlue;
      const fit = LIVELY_PIECES.house[hs.wall] ?? { k: [1, 1, 1] as V3, extra: [] };
      const k = fit.k;
      const y0 = gh(hs.x, hs.z) - 0.02;
      const o = at(hs.x, y0, hs.z);
      putModel(placed(piece, o, k), id);
      rise.set(id, { base: o, r: turn(y0) });
      occ(at(hs.x - hs.w / 2, y0, hs.z - hs.d / 2), at(hs.x + hs.w / 2, y0 + hs.h + hs.roof * 0.5, hs.z + hs.d / 2), id);
      occ(at(hs.x - hs.w / 4, y0 + hs.h, hs.z - hs.d / 2), at(hs.x + hs.w / 4, y0 + hs.h + hs.roof, hs.z + hs.d / 2), id);
      // every pane is drawn; only those facing the glass's side glow and light the snow (the ochre
      // house has eighteen, and the back ones' light would only wash its walls)
      for (const w of [...piece.windows, ...fit.extra]) windowOn(add(o, [w.c[0] * k[0], w.c[1] * k[1], w.c[2] * k[2]]), w.normal, w.w * k[0], w.h * k[1], id, w.shape, w.normal[2] > -0.3);
      if (piece.parts["chimney"]) {
        const b = boundsOf(piece, ["chimney"]);
        chimneys.push(add(o, [((b.min[0] + b.max[0]) / 2) * k[0], b.max[1] * k[1] + 0.05, ((b.min[2] + b.max[2]) / 2) * k[2]]));
      }
    };
    /** The modelled church: its own window faces glow by night (arched as they are), with a glow and a light at each anchor. */
    const modelChurch = (c: VillageSpec["church"], id: number) => {
      if (!lm) return;
      const y0 = gh(c.x, c.z) - 0.02;
      const o = at(c.x, y0, c.z);
      // by night the whole church a quarter darker and its windows' halos and light on the snow at
      // LIVELY_PIECES.church.nightGlow, so the houses' windows lead
      const dim = night ? LIVELY_PIECES.church.nightWall : 1;
      putModel(placed(lm.church, o, [1, 1, 1]), id, (_name, a) => ({ a: scale(a, dim), e: BLACK }));
      rise.set(id, { base: o, r: turn(y0) });
      const tw = c.towerW, tz = c.z + c.d / 2 + tw / 2 - 0.04;
      occ(at(c.x - c.w / 2, y0, c.z - c.d / 2), at(c.x + c.w / 2, y0 + c.h + c.roof * 0.5, c.z + c.d / 2), id);
      occ(at(c.x - tw / 2, y0, tz - tw / 2), at(c.x + tw / 2, y0 + c.towerH, tz + tw / 2), id);
      occ(at(c.x - tw * 0.3, y0 + c.towerH, tz - tw * 0.3), at(c.x + tw * 0.3, y0 + c.towerH + c.spire * 0.6, tz + tw * 0.3), id);
      for (const w of lm.church.windows) windowOn(add(o, w.c), w.normal, w.w, w.h, id, w.shape, true, LIVELY_PIECES.church.nightGlow);
    };
    /** A modelled pine, scaled to a tree's height and spread (slim and broad in turn). */
    const modelTree = (t: VillageSpec["trees"][number], i: number, id: number, y0: number) => {
      if (!lm) return;
      const piece = i % 2 === 0 ? lm.pineSlim : lm.pineBroad;
      const b = boundsOf(piece);
      const half = Math.max(b.max[0] - b.min[0], b.max[2] - b.min[2]) / 2;
      const k = t.r / half;
      const green = lin(LOOK.pine);
      putModel(placed(piece, at(t.x, y0, t.z), [k, t.h, k]), id, (name, a) => (name === "pine" ? { a: [a[0] * 0.92 + green[0] * 0.08, a[1], a[2] * 0.92 + green[2] * 0.08], e: BLACK } : { a, e: BLACK }));
      for (let q = 0; q < 3; q++) {
        const by = y0 + t.h * (0.14 + 0.24 * q), rr = t.r * (1 - 0.24 * q), hh = t.h * (q === 2 ? 0.5 : 0.42);
        occ(at(t.x - rr * 0.65, by, t.z - rr * 0.65), at(t.x + rr * 0.65, by + hh * 0.6, t.z + rr * 0.65), id);
      }
    };
    /** A modelled lamp post, its lantern where today's head is: its panes are the lantern's glass. */
    const modelLamp = (l: VillageSpec["lamps"][number], id: number, y0: number) => {
      if (!lm) return;
      const a = LIVELY_PIECES.lamp.across * l.h, u = LIVELY_PIECES.lamp.up * l.h;
      putModel(placed(lm.lamp, at(l.x, y0, l.z), [a, u, a]), id, (name, a) => (name === "pane" ? { a: BLACK, e: night ? LOOK.lanternNight : LOOK.lanternDay } : { a, e: BLACK }));
      occ(at(l.x - 0.03 * l.h, y0, l.z - 0.03 * l.h), at(l.x + 0.03 * l.h, y0 + l.h, l.z + 0.03 * l.h), id);
    };
    // ---- the snow ----
    // the lively village: level pads at the lift's stations and the cable lower there, so the seats
    // come down to the skiers (skierRound.ts); without lively=1 the lift is as it was
    if (slope && config.lively) stationPads(slope);
    const lift = slope ? (config.lively ? makeLivelyLift(slope) : makeLift(slope)) : null;
    const piste = slope ? pisteLine(slope) : null;
    if (slope && piste) {
      // a grid from just behind the glass to the back wall, wall to wall, with a rounded front lip
      const W = HALF_WIDTH - 0.004;
      const nx = 60, nz = 110;
      const e = 0.02;
      const rowsZ: number[] = [slope.zFront + 0.1, slope.zFront + 0.05];
      for (let k = 0; k <= nz; k++) rowsZ.push(slope.zFront + (BACK_Z + 0.004 - slope.zFront) * Math.pow(k / nz, 1.15));
      const grid: number[][] = [];
      rowsZ.forEach((z, r) => {
        const row: number[] = [];
        for (let i = 0; i <= nx; i++) {
          const x = -W + (2 * W * i) / nx;
          const lip = r === 0 ? 0 : r === 1 ? 0.7 : 1;
          const y = r < 2 ? Math.max(0.004, gh(x, slope.zFront) * lip) : gh(x, z);
          const n: V3 = r < 2 ? unit([0, 0.4, 1]) : unit([-(gh(x + e, z) - gh(x - e, z)) / (2 * e), 1, -(gh(x, z + e) - gh(x, z - e)) / (2 * e)]);
          // the groomed piste a touch brighter than the snow beside it; darker where it meets the walls
          const onPiste = 1 - smoothstep(PISTE_HALF_WIDTH - 0.08, PISTE_HALF_WIDTH + 0.08, planDistance(x, z, piste));
          const shade = (0.92 + 0.08 * onPiste) * (1 - 0.22 * Math.exp(-(HALF_WIDTH - Math.abs(x)) / 0.3)) * (1 - 0.2 * Math.exp(-(z - BACK_Z) / 0.4));
          row.push(m.vert([x, y, z], n, scale(lin(LOOK.snow), shade), BLACK, 0, 1));
        }
        grid.push(row);
      });
      for (let r = 1; r < grid.length; r++) {
        const a = grid[r - 1]!, b = grid[r]!;
        for (let i = 0; i < nx; i++) m.idx.push(a[i]!, a[i + 1]!, b[i + 1]!, a[i]!, b[i + 1]!, b[i]!);
      }
    } else {
      const g = v.ground;
      const rings = config.framing === "ball" ? 22 : 30;
      const segs = config.framing === "ball" ? 96 : 132;
      const snow = lin(LOOK.snow);
      const e = 0.02;
      const index: number[][] = [];
      const pt = (sx: number, th: number): [number, number] => {
        const c = Math.cos(th), sn = Math.sin(th);
        const ex = Math.sign(c) * Math.pow(Math.abs(c), 2 / g.p), ez = Math.sign(sn) * Math.pow(Math.abs(sn), 2 / g.p);
        return [g.cx + sx * g.a * ex, g.cz + sx * g.b * ez];
      };
      for (let i = 0; i <= rings; i++) {
        const sx = Math.pow(i / rings, 0.8);
        const row: number[] = [];
        const n = i === 0 ? 1 : segs;
        for (let j = 0; j < n; j++) {
          const [x, z] = pt(sx, (j / segs) * Math.PI * 2);
          const y = gh(x, z);
          const nx = -(gh(x + e, z) - gh(x - e, z)) / (2 * e), nz = -(gh(x, z + e) - gh(x, z - e)) / (2 * e);
          row.push(m.vert(at(x, y, z), unit([nx, 1, nz]), snow, BLACK, 0, 1));
        }
        index.push(row);
      }
      for (let i = 1; i <= rings; i++) {
        const a = index[i - 1]!, b = index[i]!;
        for (let j = 0; j < segs; j++) {
          const j1 = (j + 1) % segs;
          if (i === 1) m.idx.push(a[0]!, b[j1]!, b[j]!);
          else m.idx.push(a[j]!, a[j1]!, b[j1]!, a[j]!, b[j1]!, b[j]!);
        }
      }
    }

    // ---- the mountain's lift (cable, pylons, stations) and the piste's marker poles ----
    if (slope && lift && piste && config.skiers) {
      const id = item++;
      rise.set(id, { base: null, r: 1 });
      const steel = lin("#3a4450");
      const pts = lift.loop.points;
      // thick enough (0.06 cm, about 12 of the Go's pixels) not to break up between views
      for (let i = 1; i < pts.length; i++) m.tube(pts[i - 1]!, pts[i]!, 0.06, lin("#202328"), id);
      const xc = (LIFT.xUp + LIFT.xDown) / 2;
      for (const py of lift.pylons) {
        m.box([xc - 0.045, py.ground - 0.1, py.z - 0.045], [xc + 0.045, py.cable + 0.06, py.z + 0.045], steel, BLACK, id);
        m.box([LIFT.xUp - 0.1, py.cable + 0.03, py.z - 0.035], [LIFT.xDown + 0.1, py.cable + 0.1, py.z + 0.035], steel, BLACK, id);
        occ([xc - 0.045, py.ground, py.z - 0.045], [xc + 0.045, py.cable, py.z + 0.045], id);
      }
      // each station: a snowy roof on four posts over its wheel, and a small hut beside it
      for (const [w, big] of [[lift.bottom, false], [lift.top, true]] as [V3, boolean][]) {
        const sid = item++;
        rise.set(sid, { base: null, r: 1 });
        const hx = big ? 0.62 : 0.48, hz = big ? 0.55 : 0.42, ry = w[1] + (big ? 0.32 : 0.25);
        if (lm) {
          // the modelled station, on its pad under the wheel (the cable 0.84 over it); the top one wider.
          // Its roof pressed lower, and without the box it hangs in front of the wheel: both hid the
          // rider just after the sit-down (the strip, 17 Dec)
          const pad = w[1] - LIFT_LIVELY.cableAbove;
          const parts = Object.keys(lm.liftStation.parts).filter((n) => n !== "hut" && n !== "wheel");
          const st = LIVELY_PIECES.station;
          const tris = placed(lm.liftStation, [xc, pad, w[2]], [hx / 0.48, 1, hz / 0.42], parts, { above: st.roofAbove, k: st.roofK });
          const keep = placed(lm.liftStation, [0, 0, 0], [1, 1, 1], parts).map((t) => t.part !== "roof" || Math.max(t.p[0][1], t.p[1][1], t.p[2][1]) > st.coverBelow);
          putModel(tris.filter((_, i) => keep[i]), sid);
          occ([xc - hx, ry, w[2] - hz], [xc + hx, ry + 0.15, w[2] + hz], sid);
          continue;
        }
        const ground = gh(xc, w[2]);
        for (const [dx, dz] of [[-hx, -hz], [hx, -hz], [-hx, hz], [hx, hz]] as [number, number][]) m.box([xc + dx - 0.04, ground - 0.1, w[2] + dz - 0.04], [xc + dx + 0.04, ry, w[2] + dz + 0.04], steel, BLACK, sid);
        m.box([xc - hx - 0.08, ry, w[2] - hz - 0.08], [xc + hx + 0.08, ry + 0.08, w[2] + hz + 0.08], lin("#7a3b2a"), BLACK, sid);
        m.box([xc - hx - 0.1, ry + 0.08, w[2] - hz - 0.1], [xc + hx + 0.1, ry + (big ? 0.2 : 0.15), w[2] + hz + 0.1], lin(LOOK.roofSnow), BLACK, sid);
        occ([xc - hx, ry, w[2] - hz], [xc + hx, ry + 0.15, w[2] + hz], sid);
      }
    }
    if (slope && lift && piste) {
      // orange marker poles along both edges of the piste
      const mid = item++;
      rise.set(mid, { base: null, r: 0.8 });
      const route = skierRoute(slope, lift);
      const poles = Math.floor(route.length / 0.9);
      for (let k = 1; k < poles; k++) {
        const { p, dir } = route.at(k / poles);
        const l = Math.hypot(dir[0], dir[2]) || 1;
        for (const side of [-1, 1]) {
          const x = p[0] + (side * (PISTE_HALF_WIDTH + 0.1) * dir[2]) / l, z = p[2] - (side * (PISTE_HALF_WIDTH + 0.1) * dir[0]) / l;
          if (Math.abs(x) > HALF_WIDTH - 0.2 || planDistance(x, z, piste) < PISTE_HALF_WIDTH) continue;
          const y = gh(x, z);
          m.box([x - 0.022, y - 0.05, z - 0.022], [x + 0.022, y + 0.32, z + 0.022], lin(k % 2 ? "#ff6a1a" : "#1b1b1f"), BLACK, mid);
        }
      }
    }

    // ---- the houses ----
    for (const hs of v.houses) {
      const id = item++;
      if (lm) {
        modelHouse(hs, id);
        continue;
      }
      const r = gabled(hs.x, hs.z, hs.w, hs.d, hs.h, hs.roof, lin(hs.wall), lin(hs.trim), id);
      rise.set(id, { base: at(hs.x, r.y0, hs.z), r: turn(r.y0) });
      const ww = Math.min(0.3, hs.w * 0.17), wh = ww * 1.15, wy = r.y0 + hs.h * 0.58;
      const dw = Math.min(0.32, hs.w * 0.19), dh = Math.min(hs.h * 0.6, dw * 2.0);
      // door in the middle of the front, windows either side (or one beside it)
      m.face([at(hs.x - dw / 2, r.y0 + 0.06, r.z1 + 0.01), at(hs.x + dw / 2, r.y0 + 0.06, r.z1 + 0.01), at(hs.x + dw / 2, r.y0 + 0.06 + dh, r.z1 + 0.01), at(hs.x - dw / 2, r.y0 + 0.06 + dh, r.z1 + 0.01)], lin(LOOK.door), BLACK, id, null, [0, 0, 1]);
      const fx = hs.windows >= 2 ? [-hs.w * 0.29, hs.w * 0.29] : [-hs.w * 0.29];
      for (const dx of fx) windowOn(at(hs.x + dx, wy, r.z1), [0, 0, 1], ww, wh, id);
      windowOn(at(hs.x, r.yt + hs.roof * 0.32, r.z1), [0, 0, 1], ww * 0.8, wh * 0.8, id);
      windowOn(at(r.x0, wy, hs.z), [-1, 0, 0], ww, wh, id);
      windowOn(at(r.x1, wy, hs.z), [1, 0, 0], ww, wh, id);
      if (hs.chimney) {
        const cx = hs.x + hs.w * 0.22, cz = hs.z - hs.d * 0.15, cw = hs.w * 0.12;
        const roofAt = r.yt + hs.roof * (1 - (hs.w * 0.22) / (hs.w / 2));
        m.box(at(cx - cw / 2, roofAt - 0.1, cz - cw / 2), at(cx + cw / 2, r.yr + 0.12 * hs.w, cz + cw / 2), lin(hs.trim), BLACK, id);
        m.box(at(cx - cw * 0.62, r.yr + 0.12 * hs.w, cz - cw * 0.62), at(cx + cw * 0.62, r.yr + 0.16 * hs.w, cz + cw * 0.62), lin(LOOK.roofSnow), BLACK, id);
        if (mountain) {
          // three puffs of smoke a chimney, each rising over a third of the loop (the lively village
          // draws its own, leaning in the wind: lively.ts)
          const top = at(cx, r.yr + 0.2 * hs.w, cz);
          chimneys.push(top);
          if (!config.lively) for (let k = 0; k < 3; k++) sprites.push({ c: top, size: 0.16, color: night ? [0.05, 0.055, 0.08] : [0.42, 0.43, 0.46], alpha: night ? 0.22 : 0.42, kind: 3, fall: [k / 3, 3, 0, 0], sway: [0.4, 1.15, 0] });
        }
      }
    }

    // ---- the church and its steeple ----
    if (lm) modelChurch(v.church, item++);
    else {
      const c = v.church;
      const id = item++;
      rise.set(id, { base: at(c.x, gh(c.x, c.z) - 0.06, c.z), r: turn(gh(c.x, c.z)) });
      const wall = lin(c.wall);
      const r = gabled(c.x, c.z, c.w, c.d, c.h, c.roof, wall, lin("#6d5f55"), id);
      for (const f of [-0.28, 0.02, 0.32]) {
        windowOn(at(r.x0, r.y0 + c.h * 0.55, c.z + f * c.d), [-1, 0, 0], c.w * 0.1, c.h * 0.36, id);
        windowOn(at(r.x1, r.y0 + c.h * 0.55, c.z + f * c.d), [1, 0, 0], c.w * 0.1, c.h * 0.36, id);
      }
      const tw = c.towerW, tz = r.z1 + tw / 2 - 0.04, ty = r.y0, top = ty + c.towerH;
      m.box(at(c.x - tw / 2, ty, tz - tw / 2), at(c.x + tw / 2, top, tz + tw / 2), wall, BLACK, id);
      m.box(at(c.x - tw * 0.56, top - 0.02, tz - tw * 0.56), at(c.x + tw * 0.56, top + tw * 0.08, tz + tw * 0.56), lin(LOOK.roofSnow), BLACK, id);
      m.cone(at(c.x, top + tw * 0.08, tz), tw * 0.72, c.spire, 4, lin("#4d5a68"), id, Math.PI / 4);
      m.cone(at(c.x, top + tw * 0.08 + c.spire * 0.55, tz), tw * 0.36, c.spire * 0.12, 4, lin(LOOK.roofSnow), id, Math.PI / 4, false);
      const dw = tw * 0.42;
      m.face([at(c.x - dw / 2, ty + 0.06, tz + tw / 2 + 0.01), at(c.x + dw / 2, ty + 0.06, tz + tw / 2 + 0.01), at(c.x + dw / 2, ty + 0.06 + dw * 1.8, tz + tw / 2 + 0.01), at(c.x - dw / 2, ty + 0.06 + dw * 1.8, tz + tw / 2 + 0.01)], lin(LOOK.door), BLACK, id, null, [0, 0, 1]);
      windowOn(at(c.x, ty + c.towerH * 0.55, tz + tw / 2), [0, 0, 1], tw * 0.3, tw * 0.5, id);
      windowOn(at(c.x, ty + c.towerH * 0.85, tz + tw / 2), [0, 0, 1], tw * 0.34, tw * 0.3, id);
      occ(at(c.x - tw / 2, ty, tz - tw / 2), at(c.x + tw / 2, top, tz + tw / 2), id);
      occ(at(c.x - tw * 0.3, top, tz - tw * 0.3), at(c.x + tw * 0.3, top + c.spire * 0.6, tz + tw * 0.3), id);
    }

    // ---- the pine trees ----
    v.trees.forEach((t, ti) => {
      const id = item++;
      const y0 = gh(t.x, t.z) - 0.04;
      rise.set(id, { base: at(t.x, y0, t.z), r: turn(y0) });
      const tw = t.r * 0.18;
      if (lm) modelTree(t, ti, id, y0);
      else m.box(at(t.x - tw, y0, t.z - tw), at(t.x + tw, y0 + t.h * 0.2, t.z + tw), lin(LOOK.trunk), BLACK, id);
      for (let k = 0; k < (lm ? 0 : 3); k++) {
        const by = y0 + t.h * (0.14 + 0.24 * k);
        const rr = t.r * (1 - 0.24 * k);
        const hh = t.h * (k === 2 ? 0.5 : 0.42);
        const rot = k * 0.4;
        m.cone(at(t.x, by, t.z), rr, hh, 8, lin(LOOK.pine), id, rot);
        // snow lying on each tier's upper part
        m.cone(at(t.x, by + hh * 0.52, t.z), rr * 0.5, hh * 0.48 + 0.005, 8, lin(LOOK.snow, 0.92), id, rot, false);
        occ(at(t.x - rr * 0.65, by, t.z - rr * 0.65), at(t.x + rr * 0.65, by + hh * 0.6, t.z + rr * 0.65), id);
      }
      if (t.star) {
        const top: V3 = lm ? at(t.x, y0 + t.h + t.r * 0.12, t.z) : at(t.x, y0 + t.h * 0.62 + t.h * 0.5 + t.r * 0.08, t.z);
        const pts: V3[] = [];
        const sr = t.r * 0.22;
        for (let i = 0; i < 10; i++) {
          const a = Math.PI / 2 + (i * Math.PI) / 5;
          const rr = i % 2 === 0 ? sr : sr * 0.45;
          pts.push([top[0] + rr * Math.cos(a), top[1] + rr * Math.sin(a), top[2]]);
        }
        for (let i = 0; i < 10; i++) m.face([top, pts[i]!, pts[(i + 1) % 10]!], BLACK, night ? LOOK.star : scale(LOOK.star, 0.6), id, null, [0, 0, 1]);
        sprites.push({ c: top, size: sr * (night ? 3.2 : 1.6), color: scale(LOOK.star, night ? 0.4 : 0.08), alpha: 0, kind: 0 });
        // a few coloured bulbs wound round the tree
        for (let i = 0; i < 9; i++) {
          const f = 0.12 + 0.8 * (i / 8);
          const a = i * 2.3;
          const ry = y0 + t.h * 0.18 + f * t.h * 0.78;
          const rr = t.r * (1 - f) * 0.92 + 0.02;
          const bc = at(t.x + rr * Math.cos(a), ry, t.z + rr * Math.sin(a));
          const col = LOOK.bulbs[i % 4]!;
          m.gem(bc, t.r * 0.06, night ? col : scale(col, 0.55), id);
          sprites.push({ c: bc, size: t.r * (night ? 0.3 : 0.14), color: scale(col, night ? 0.32 : 0.05), alpha: 0, kind: 0, tw: mountain ? [0.6, (i * 0.37) % 1] : [0, 0] });
        }
      }
    });

    // ---- the lamp posts ----
    for (const l of v.lamps) {
      const id = item++;
      const y0 = gh(l.x, l.z) - 0.04;
      rise.set(id, { base: at(l.x, y0, l.z), r: turn(y0) });
      const pw = 0.028 * l.h;
      // the modelled lamp's light is in its lantern
      const head: V3 = lm ? at(l.x, y0 + (lm.lamp.anchors["lantern"]?.[1] ?? 0.74) * LIVELY_PIECES.lamp.up * l.h, l.z) : at(l.x, y0 + l.h, l.z);
      if (lm) modelLamp(l, id, y0);
      else {
        m.box(at(l.x - pw, y0, l.z - pw), at(l.x + pw, y0 + l.h - 0.06 * l.h, l.z + pw), lin(LOOK.post), BLACK, id);
        const lw = 0.05 * l.h, lh = 0.065 * l.h;
        m.box(sub(head, [lw, lh, lw]), add(head, [lw, lh, lw]), BLACK, night ? LOOK.lanternNight : LOOK.lanternDay, id);
        m.cone(add(head, [0, lh, 0]), lw * 1.45, lw * 1.1, 4, lin(LOOK.post), id, Math.PI / 4);
        m.box(sub(head, [lw * 1.15, lh * 1.15, lw * 1.15]), add(head, [lw * 1.15, -lh * 0.95, lw * 1.15]), lin(LOOK.post), BLACK, id);
        occ(at(l.x - pw, y0, l.z - pw), at(l.x + pw, y0 + l.h, l.z + pw), id);
      }
      lanterns.push(head);
      if (night) {
        sprites.push({ c: head, size: 0.32 * l.h, color: scale(LOOK.lanternNight, 0.38), alpha: 0, kind: 0 });
        pointLights.push({ kind: "point", pos: head, color: scale(LOOK.lanternNight, 1.35), r0: 0.6 * s, range: 3.4 * s, shadow: true, item: id });
      }
    }

    // ---- the fences ----
    for (const f of v.fences) {
      const id = item++;
      rise.set(id, { base: null, r: 0 });
      const step = 0.2 * (f.h / 0.42);
      const n = Math.max(2, Math.floor((f.x1 - f.x0) / step) + 1);
      const pw = 0.025 * (f.h / 0.42) + 0.012;
      for (let i = 0; i < n; i++) {
        const x = f.x0 + ((f.x1 - f.x0) * i) / (n - 1);
        const y0 = gh(x, f.z) - 0.05;
        m.box(at(x - pw, y0, f.z - pw * 0.7), at(x + pw, y0 + f.h, f.z + pw * 0.7), lin(LOOK.fence), BLACK, id);
        m.box(at(x - pw * 1.2, y0 + f.h, f.z - pw), at(x + pw * 1.2, y0 + f.h + pw * 0.8, f.z + pw), lin(LOOK.snow), BLACK, id);
      }
      const ym = gh((f.x0 + f.x1) / 2, f.z);
      for (const ry of [0.35, 0.72]) m.box(at(f.x0, ym + f.h * ry - 0.015, f.z - pw * 1.1), at(f.x1, ym + f.h * ry + 0.015, f.z - pw * 0.7), lin(LOOK.fence), BLACK, id);
      occ(at(f.x0, ym - 0.05, f.z - pw), at(f.x1, ym + f.h, f.z + pw), id);
    }

    // ---- the strings of coloured lights ----
    for (const st of v.strings) {
      const id = item++;
      rise.set(id, { base: null, r: 0.2 });
      const a = add(lanterns[st.from]!, [0, -0.03, 0]);
      const b = add(lanterns[st.to]!, [0, -0.03, 0]);
      const wire = lin("#1d1d1f");
      const along = (t: number): V3 => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - st.sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
      const segs = 24;
      const ww = 0.008 * (st.sag / 0.42) + 0.004;
      for (let i = 0; i < segs; i++) {
        const p = along(i / segs), q = along((i + 1) / segs);
        m.face([add(p, [0, -ww, 0]), add(q, [0, -ww, 0]), add(q, [0, ww, 0]), add(p, [0, ww, 0])], wire, BLACK, id, null, [0, 0, 1]);
      }
      for (let i = 0; i < st.bulbs; i++) {
        const t = (i + 0.5) / st.bulbs;
        const bc = add(along(t), [0, -0.035 * (st.sag / 0.42) - 0.01, 0]);
        const col = LOOK.bulbs[i % 4]!;
        m.gem(bc, 0.04 * (st.sag / 0.42) + 0.012, night ? col : scale(col, 0.55), id);
        sprites.push({ c: bc, size: (night ? 0.2 : 0.09) * (st.sag / 0.42) + 0.04, color: scale(col, night ? 0.32 : 0.05), alpha: 0, kind: 0, tw: mountain ? [0.6, (i * 0.29) % 1] : [0, 0] });
      }
    }

    // ---- the ball's wooden base (lit as the shelf around it is) ----
    const ball = config.framing === "ball";
    if (ball) {
      m.envIndex = 1;
      const id = item++;
      const [cx, , cz] = BALL.centre;
      const segs = 56;
      const rows: { y: number; r: number; col: V3 }[] = [
        { y: 0, r: BALL.baseBottomR, col: lin(LOOK.baseWood) },
        { y: 0.1, r: BALL.baseBottomR, col: lin(LOOK.baseWood) },
        { y: 0.16, r: BALL.baseBottomR - 0.06, col: lin(LOOK.baseWood) },
        { y: 0.78, r: BALL.baseTopR + 0.05, col: lin(LOOK.baseWood) },
        { y: 0.8, r: BALL.baseTopR + 0.07, col: lin(LOOK.baseTrim) },
        { y: 0.9, r: BALL.baseTopR + 0.07, col: lin(LOOK.baseTrim) },
        { y: 0.92, r: BALL.baseTopR, col: lin(LOOK.baseWood) },
        { y: BALL.baseH, r: BALL.baseTopR, col: lin(LOOK.baseWood) },
      ];
      const ringIdx: number[][] = [];
      for (let k = 0; k < rows.length; k++) {
        const row = rows[k]!;
        const prev = rows[Math.max(0, k - 1)]!, next = rows[Math.min(rows.length - 1, k + 1)]!;
        const slope = (prev.r - next.r) / Math.max(1e-3, next.y - prev.y);
        const ids: number[] = [];
        for (let j = 0; j < segs; j++) {
          const a = (j / segs) * Math.PI * 2;
          const n = unit([Math.cos(a), slope, Math.sin(a)]);
          ids.push(m.vert([cx + row.r * Math.cos(a), row.y, cz + row.r * Math.sin(a)], n, row.col, BLACK, id));
        }
        ringIdx.push(ids);
      }
      for (let k = 1; k < rows.length; k++) {
        const a = ringIdx[k - 1]!, b = ringIdx[k]!;
        for (let j = 0; j < segs; j++) {
          const j1 = (j + 1) % segs;
          m.idx.push(a[j]!, b[j1]!, a[j1]!, a[j]!, b[j]!, b[j1]!);
        }
      }
      const capC = m.vert([cx, BALL.baseH, cz], [0, 1, 0], lin(LOOK.baseWood), BLACK, id);
      const cap: number[] = [];
      for (let j = 0; j < segs; j++) {
        const a = (j / segs) * Math.PI * 2;
        cap.push(m.vert([cx + BALL.baseTopR * Math.cos(a), BALL.baseH, cz + BALL.baseTopR * Math.sin(a)], [0, 1, 0], lin(LOOK.baseWood), BLACK, id));
      }
      for (let j = 0; j < segs; j++) m.idx.push(capC, cap[(j + 1) % segs]!, cap[j]!);
      m.envIndex = 0;
      // the base's soft contact shadow on the board
      sprites.unshift({ c: [cx, 0.004, cz], size: BALL.baseBottomR * 1.28, color: BLACK, alpha: 0.42, kind: 2 });
    }

    // ---- bake the light ----
    const env: LightEnv = night
      ? { sky: [0.03, 0.055, 0.15], ground: [0.018, 0.028, 0.065], lights: pointLights, occluders }
      : { sky: [0.3, 0.36, 0.48], ground: [0.22, 0.23, 0.27], lights: [{ kind: "dir", dir: SUN_DIR, color: [1.05, 0.97, 0.86], soft: 0.07, samples: 12 }], occluders };
    // outside the ball: the shelf's room light from the opening, plus the village's glow from above at night
    const roomLights: LightSpec[] = [{ kind: "dir", dir: unit([0, 0.35, 1]), color: [0.5, 0.46, 0.42], soft: 0, samples: 1 }];
    if (night) roomLights.push({ kind: "point", pos: [BALL.centre[0], BALL.groundY + 0.6, BALL.centre[2]], color: [0.9, 0.6, 0.3], r0: 1.4, range: 4, shadow: false, item: -5 });
    else roomLights.push({ kind: "dir", dir: SUN_DIR, color: [0.45, 0.42, 0.37], soft: 0, samples: 1 });
    const outside: LightEnv = { sky: [0.16, 0.15, 0.14], ground: [0.06, 0.05, 0.04], lights: roomLights, occluders: [] };
    const cache = new Map<LightSpec, V3[]>();
    const count = m.pos.length / 3;
    const colors = new Float32Array(count * 3);
    if (mountain) {
      // the mountain: `color` with every lamp and window out, `aLit` what they and the bulbs add;
      // every vertex's base and turn for the arrival (see VILLAGE_VERT)
      const dark: LightEnv = { ...env, lights: night ? [] : env.lights };
      const lamps: LightEnv = { sky: [0, 0, 0], ground: [0, 0, 0], lights: night ? env.lights : [], occluders };
      const lit = new Float32Array(count * 3), base = new Float32Array(count * 3), turnAttr = new Float32Array(count * 2), clean = new Float32Array(count * 3);
      const bare: LightEnv = { ...dark, occluders: [] };
      for (let i = 0; i < count; i++) {
        const a: V3 = [m.alb[i * 3]!, m.alb[i * 3 + 1]!, m.alb[i * 3 + 2]!];
        const p: V3 = [m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!];
        const e: V3 = [m.emi[i * 3]!, m.emi[i * 3 + 1]!, m.emi[i * 3 + 2]!];
        let c: V3 = [0, 0, 0];
        let l: V3 = e;
        if (a[0] + a[1] + a[2] > 0) {
          const n: V3 = [m.nrm[i * 3]!, m.nrm[i * 3 + 1]!, m.nrm[i * 3 + 2]!];
          const k = m.ao[i] ? contactOcclusion(p, occluders) : 1;
          const i0 = irradianceAt(p, n, m.item[i]!, dark, cache);
          c = [a[0] * i0[0] * k, a[1] * i0[1] * k, a[2] * i0[2] * k];
          if (m.item[i] === 0) {
            const ib = irradianceAt(p, n, 0, bare, cache);
            clean.set([a[0] * ib[0], a[1] * ib[1], a[2] * ib[2]], i * 3);
          }
          if (night) {
            const i1 = irradianceAt(p, n, m.item[i]!, lamps, cache);
            l = add(l, [a[0] * i1[0] * k, a[1] * i1[1] * k, a[2] * i1[2] * k]);
          }
        }
        colors.set(c, i * 3);
        lit.set(l, i * 3);
        const id = m.item[i]!;
        const info = id === 0 ? null : rise.get(id);
        if (!info) {
          base.set(p, i * 3);
          turnAttr.set([0, id === 0 ? 0 : 1], i * 2);
        } else {
          base.set(info.base ?? [p[0], gh(p[0], p[2]), p[2]], i * 3);
          turnAttr.set([info.r, 1], i * 2);
        }
      }
      const geom = new BufferGeometry();
      geom.setAttribute("position", new BufferAttribute(new Float32Array(m.pos), 3));
      geom.setAttribute("color", new BufferAttribute(colors, 3));
      geom.setAttribute("aLit", new BufferAttribute(lit, 3));
      geom.setAttribute("aClean", new BufferAttribute(clean, 3));
      geom.setAttribute("aBase", new BufferAttribute(base, 3));
      geom.setAttribute("aRise", new BufferAttribute(turnAttr, 2));
      geom.setIndex(m.idx);
      const mat = new ShaderMaterial({
        vertexShader: VILLAGE_VERT,
        fragmentShader: VILLAGE_FRAG,
        uniforms: { uGrow: this.grow, uLights: this.lightsOn },
        vertexColors: true,
        side: DoubleSide,
        toneMapped: false,
        // while the drift is thin it lies on the board: keep it in front of it
        polygonOffset: true,
        polygonOffsetFactor: -1,
        polygonOffsetUnits: -2,
      });
      const village = new Mesh(geom, mat);
      village.name = "snow-globe-village";
      this.group.add(village);
      this.owned.push(geom, mat);
    }
    for (let i = 0; i < (mountain ? 0 : count); i++) {
      const a: V3 = [m.alb[i * 3]!, m.alb[i * 3 + 1]!, m.alb[i * 3 + 2]!];
      let c: V3 = [m.emi[i * 3]!, m.emi[i * 3 + 1]!, m.emi[i * 3 + 2]!];
      if (a[0] + a[1] + a[2] > 0) {
        const p: V3 = [m.pos[i * 3]!, m.pos[i * 3 + 1]!, m.pos[i * 3 + 2]!];
        const n: V3 = [m.nrm[i * 3]!, m.nrm[i * 3 + 1]!, m.nrm[i * 3 + 2]!];
        const irr = irradianceAt(p, n, m.item[i]!, m.env[i] === 1 ? outside : env, cache);
        const k = m.ao[i] ? contactOcclusion(p, occluders) : 1;
        c = add(c, [a[0] * irr[0] * k, a[1] * irr[1] * k, a[2] * irr[2] * k]);
      }
      colors[i * 3] = shoulder(c[0]);
      colors[i * 3 + 1] = shoulder(c[1]);
      colors[i * 3 + 2] = shoulder(c[2]);
    }
    if (!mountain) {
      const geom = new BufferGeometry();
      geom.setAttribute("position", new BufferAttribute(new Float32Array(m.pos), 3));
      geom.setAttribute("color", new BufferAttribute(colors, 3));
      geom.setIndex(m.idx);
      const mat = new MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: DoubleSide });
      const village = new Mesh(geom, mat);
      village.name = "snow-globe-village";
      this.group.add(village);
      this.owned.push(geom, mat);
    }

    // ---- the snow, the glows and the base's shadow: one mesh of quads ----
    const land = (x: number, z: number) => {
      let y = o[1] + gh(x - o[0], z - o[2]);
      for (const oc of occluders) if (x >= oc.min[0] && x <= oc.max[0] && z >= oc.min[2] && z <= oc.max[2]) y = Math.max(y, oc.max[1]);
      return y;
    };
    // the lively village draws all its snow itself, in layers (livelyLayout.ts)
    const flakes = makeFlakes(config.framing, config.lively ? 0 : config.flakes, config.loopS, land);
    const flakeCol: V3 = night ? [0.62, 0.68, 0.85] : [0.96, 0.97, 1.0];
    flakes.forEach((f, i) => sprites.push({ c: [f.x, f.top, f.z], size: f.size, color: scale(flakeCol, 0.92), alpha: 0.92, kind: 1, flake: f, start: ((i * 0.6180339887) % 1) * 0.85 }));
    {
      const n = sprites.length;
      const pos = new Float32Array(n * 12), corner = new Float32Array(n * 8), size = new Float32Array(n * 4), color = new Float32Array(n * 12);
      const alpha = new Float32Array(n * 4), kind = new Float32Array(n * 4), fall = new Float32Array(n * 16), sway = new Float32Array(n * 12);
      const tw = new Float32Array(n * 8), start = new Float32Array(n * 4);
      const idx: number[] = [];
      const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
      sprites.forEach((sp, i) => {
        for (let c = 0; c < 4; c++) {
          const vi = i * 4 + c;
          pos.set(sp.c, vi * 3);
          corner.set(corners[c]!, vi * 2);
          size[vi] = sp.size;
          color.set(sp.color, vi * 3);
          alpha[vi] = sp.alpha;
          kind[vi] = sp.kind;
          if (sp.flake) {
            fall.set([sp.flake.y0, sp.flake.falls, sp.flake.top, sp.flake.bottom], vi * 4);
            sway.set([sp.flake.amp, sp.flake.cycles, sp.flake.phase], vi * 3);
          }
          if (sp.fall) fall.set(sp.fall, vi * 4);
          if (sp.sway) sway.set(sp.sway, vi * 3);
          if (sp.tw) tw.set(sp.tw, vi * 2);
          start[vi] = sp.start ?? 0;
        }
        idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
      });
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(pos, 3));
      g.setAttribute("aCorner", new BufferAttribute(corner, 2));
      g.setAttribute("aSize", new BufferAttribute(size, 1));
      g.setAttribute("aColor", new BufferAttribute(color, 3));
      g.setAttribute("aAlpha", new BufferAttribute(alpha, 1));
      g.setAttribute("aKind", new BufferAttribute(kind, 1));
      g.setAttribute("aFall", new BufferAttribute(fall, 4));
      g.setAttribute("aSway", new BufferAttribute(sway, 3));
      g.setAttribute("aTw", new BufferAttribute(tw, 2));
      g.setAttribute("aStart", new BufferAttribute(start, 1));
      g.setIndex(idx);
      const sm = new ShaderMaterial({
        vertexShader: SPRITE_VERT,
        fragmentShader: SPRITE_FRAG,
        uniforms: { uPhase: this.phase, uLights: this.lightsOn, uSnowIn: this.snowIn, uSmoke: this.smoke },
        transparent: true,
        depthWrite: false,
        blending: CustomBlending,
        blendSrc: OneFactor,
        blendDst: OneMinusSrcAlphaFactor,
        toneMapped: false,
      });
      const mesh = new Mesh(g, sm);
      mesh.name = "snow-globe-snow-and-glows";
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.owned.push(g, sm);
    }

    // ---- the glass: a rim and one highlight ----
    let glassTris = 0;
    if (ball) {
      const g = new BufferGeometry();
      const corner = new Float32Array([-1, -1, 1, -1, 1, 1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1]);
      g.setAttribute("position", new BufferAttribute(new Float32Array(24), 3));
      g.setAttribute("aCorner", new BufferAttribute(corner, 2));
      g.setAttribute("aKind", new BufferAttribute(new Float32Array([0, 0, 0, 0, 1, 1, 1, 1]), 1));
      g.setIndex([0, 1, 2, 0, 2, 3, 4, 5, 6, 4, 6, 7]);
      const light = unit([-0.7, 0.75, 0.1]);
      const gm = new ShaderMaterial({
        vertexShader: GLASS_VERT,
        fragmentShader: GLASS_FRAG,
        uniforms: {
          uCentre: { value: BALL.centre },
          uR: { value: BALL.radius },
          uLight: { value: light },
          uLightXY: { value: [light[0] / Math.hypot(light[0], light[1]), light[1] / Math.hypot(light[0], light[1])] },
          uRim: { value: night ? [0.34, 0.4, 0.55] : [0.5, 0.54, 0.58] },
          uSpot: { value: night ? [0.7, 0.72, 0.8] : [1.0, 1.0, 0.95] },
          uBaseTop: { value: BALL.baseH + 0.05 },
        },
        transparent: true,
        depthWrite: false,
        depthTest: false,
        blending: AdditiveBlending,
        toneMapped: false,
      });
      const mesh = new Mesh(g, gm);
      mesh.name = "snow-globe-glass";
      mesh.renderOrder = 3;
      this.group.add(mesh);
      this.owned.push(g, gm);
      glassTris = 4;
    }

    this.windows = windowList;
    // ---- the scene's own light on the (unchanged) shelf ----
    const shelfLights: PointLight[] = [];
    if (mountain && config.lively) {
      // the lively village (hologram-scene L6b): what glows lights the shelf, each source its own light
      for (const l of livelyShelfLights(night, lanterns, windowList)) shelfLights.push(l);
      if (night) {
        this.burnerLight = new PointLight(new Color(...SHELF_LIGHT.burnerColor), 0, 0, 2);
        this.burnerLight.position.set(0, -50, 0);
        this.group.add(this.burnerLight);
      }
    } else if (night) {
      if (ball) {
        const l = new PointLight(new Color(1.0, 0.68, 0.38), 14, 12, 2);
        l.position.set(BALL.centre[0], BALL.groundY + 1.0, BALL.centre[2]);
        shelfLights.push(l);
      } else {
        for (const h of mountain ? lanterns.slice(0, 2) : lanterns) {
          const l = new PointLight(new Color(1.0, 0.68, 0.38), 4.5, 9, 2);
          l.position.set(h[0], h[1], h[2]);
          shelfLights.push(l);
        }
      }
    } else {
      const l = new PointLight(new Color(1.0, 0.96, 0.88), 70, 40, 2);
      l.position.set(-5.5, 9, 3.5);
      shelfLights.push(l);
    }
    for (const l of shelfLights) {
      this.group.add(l);
      this.shelfLights.push({ light: l, full: l.intensity });
    }

    // ---- the mountain's skiers and chairs: one mesh, moved once a frame ----
    const lampPools = pointLights.filter((l) => l.shadow).map((l) => ({ pos: l.pos, color: l.color, r0: l.r0, range: l.range }));
    if (slope && lift && piste && config.skiers && !config.lively) {
      const lamps = lampPools;
      this.motion = new MountainMotion(lift, skierRoute(slope, lift), config.loopS, night, lamps);
      this.motion.mesh.renderOrder = 1;
      this.group.add(this.motion.mesh);
      this.owned.push(this.motion);
    }

    // ---- the lively parts (lively=1 only): two meshes, moved once a frame ----
    if (slope && config.lively) {
      this.lively = new LivelyParts(night, config.loopS, lift && config.skiers ? { slope, lift, lamps: lampPools } : null, land, { chimneys, windows: windowList }, lm);
      this.lively.solid.renderOrder = 1;
      this.lively.sprites.renderOrder = 2;
      this.group.add(this.lively.solid, this.lively.sprites);
      this.owned.push(this.lively);
    }

    this.group.traverse((obj) => {
      obj.frustumCulled = false;
    });
    this.shownSetting = config.shown;
    this.group.visible = config.shown;
    this.update(0);
    const villageTris = m.idx.length / 3;
    const movingTris = this.motion?.triangles ?? 0;
    const livelyInfo = this.lively?.describe() ?? null;
    this.info = {
      framing: config.framing,
      time: config.time,
      slope: mountain ? config.slope : null,
      skiers: mountain ? config.skiers : null,
      arriveS: config.arriveS,
      leaveS: config.leaveS,
      loopS: config.loopS,
      flakes: flakes.length,
      meshes: ball || mountain ? 3 : 2,
      triangles: { village: villageTris, sprites: sprites.length * 2, glass: glassTris, moving: movingTris, total: villageTris + sprites.length * 2 + glassTris + movingTris },
      vertices: count,
      pointLights: shelfLights.length,
      bakeMs: Math.round(performance.now() - t0),
      shown: config.shown,
      ...(livelyInfo ? { lively: livelyInfo } : {}),
    };
    if (livelyInfo) this.info.meshes += livelyInfo.meshes;
  }

  static create(config: GlobeConfig, models: LivelyModels | null = null): SnowGlobe {
    return new SnowGlobe(config, models);
  }

  /** Builds the scene, first loading the lively village's modelled pieces when it needs them (livelyModels.ts). */
  static async load(config: GlobeConfig): Promise<SnowGlobe> {
    const models = config.framing === "mountain" && config.lively ? await loadLivelyModels() : null;
    return new SnowGlobe(config, models);
  }

  /**
   * Everything at scene time `timeS` (s): the snow, smoke, twinkle, skiers and chairs on the loop's
   * clock (exactly the same every `loopS`), and, with `globeArriveS` / `globeLeaveS`, how far the
   * view has arrived or left (globeLayout.ts viewAt); fully out, nothing is drawn.
   */
  update(timeS: number): void {
    const c = this.config;
    // with the lively parts the village arrives and leaves as before, and they come after it and go first
    const lv = this.lively ? livelyViewAt(timeS, c.arriveS, c.loopS, c.leaveS) : null;
    const v = lv ? lv.view : viewAt(timeS, c.arriveS, c.loopS, c.leaveS);
    this.phase.value = loopPhase(v.loopT, c.loopS);
    this.grow.value = v.grow;
    this.snowIn.value = v.snowIn;
    this.lightsOn.value = smoothstep(GROW.lights[0], GROW.lights[1], v.grow);
    this.smoke.value = smoothstep(GROW.smoke[0], GROW.smoke[1], v.grow);
    for (const s of this.shelfLights) s.light.intensity = s.full * (c.time === "night" ? this.lightsOn.value : itemRise(0.5, v.grow));
    this.motion?.update(v.loopT, v.grow, this.lightsOn.value);
    if (this.lively && lv) {
      this.lively.setLamps(this.lightsOn.value);
      this.lively.update(v.loopT, this.phase.value, lv.inK, v.snowIn, v.grow);
      if (this.burnerLight) {
        const b = this.lively.lights;
        this.burnerLight.position.set(b.burner[0], b.burner[1], b.burner[2]);
        this.burnerLight.intensity = SHELF_LIGHT.burner * (b.burn + SHELF_LIGHT.burnerRest * b.rest);
      }
    }
    this.group.visible = this.shownSetting && v.shown;
  }

  /** Everything of the scene, its lights included, in or out. */
  setShown(shown: boolean): void {
    this.shownSetting = shown;
    this.group.visible = shown;
    this.info.shown = shown;
  }

  /** Every window the village drew (its middle, outward normal and size), for the checks. */
  windowsForChecks(): readonly { c: V3; normal: V3; w: number; h: number }[] {
    return this.windows;
  }

  describe(): GlobeDescription {
    return { ...this.info, triangles: { ...this.info.triangles } };
  }

  /** The lively parts, if built (for the checks). */
  livelyParts(): LivelyParts | null {
    return this.lively;
  }

  dispose(): void {
    this.owned.forEach((r) => r.dispose());
  }
}

