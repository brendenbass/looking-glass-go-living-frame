/**
 * The weather hologram (weather show, step 1): a round metallic projector puck on the shelf
 * floor, a cone of soft cyan light rising from it, and at its top the temperature as solid
 * extruded 3D digits in hologram cyan with horizontal scan lines and a soft edge glow, turning
 * slowly. Around it, the weather: a warm sunbeam (clear), falling streaks (rain) or drifting
 * flakes (snow). The style follows the owner's reference picture (weather-show/
 * a common science-fiction hologram look).
 *
 * Step 5 (a warm, wet climate) added three kinds, each lit as light through the shelf's open top would be:
 * `partly` (clear's sunlight with soft cloud shadows drifting across it, shadows only where the sun
 * lands; no extra draw call), `cloudy` (no sun: a soft, even, cool light from the open top and the
 * room light a little dimmed; one draw call) and `storm` (a darker box and lightning: blue-white
 * double or triple flickers from the open top at fixed moments of each turn, never within 1 s of a
 * clip change, showing slanting rain while they last; one draw call between flashes, two during a
 * flash, three with the bolt of `bolt=1`).
 *
 * Loaded by the page only in offline mode with `weather=1` (src/config.ts), so the live frame
 * never builds it. Its clock is the loop maker's scene time (`update(timeS)`), and everything that
 * moves repeats exactly once per `turnS` (weatherLayout.ts), so a clip of one turn loops cleanly.
 *
 * Placement (cm; floor y = 0, glass z = 0, window 7.45 x 13.24): the number's face sits about at
 * the glass, the plane where the Go is sharpest; the puck stands further back on the floor, so the
 * cone leans gently forward and carries the depth.
 *
 * The weather show (step 3, `setShowTimeline`): the loop maker's timeline drives the hologram
 * through `showTimeline.ts` instead: the projector rises out of the board (parked beside the cat)
 * and sinks back, its light switches on as a small pulsing loading light that, once the cat has gone
 * and the projector has glided to its place, expands into the cone; the number scans in and out, the
 * weather fades with it, and the number turns on the show's own curve. Without a timeline nothing
 * changes.
 *
 * Font: Droid Sans Bold (three.js's typeface copy, Apache License 2.0; see fonts/*.NOTICE.txt),
 * fetched from this project's copy only when the hologram is built.
 */
import {
  AddEquation,
  AdditiveBlending,
  BoxGeometry,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  CustomBlending,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  DoubleSide,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  type Object3D,
  Shape as ShapePath,
  LatheGeometry,
  MaxEquation,
  Mesh,
  MeshBasicMaterial,
  MeshStandardMaterial,
  OneFactor,
  OneMinusSrcAlphaFactor,
  PlaneGeometry,
  PointLight,
  ShaderMaterial,
  SRGBColorSpace,
  Sprite,
  SpriteMaterial,
  TubeGeometry,
  Vector2,
  type Material,
  type Shape,
  type Texture,
  Vector3,
  ZeroFactor,
} from "three";
import { GO_WINDOW } from "../config";
import { Font, type FontData } from "three/addons/loaders/FontLoader.js";
import { TextGeometry } from "three/addons/geometries/TextGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import fontUrl from "./fonts/droid_sans_bold.typeface.json?url";
import { arrowOutline, BEAM_TREE, cloudGlsl, DROPS, treeYawDeg, twinkle, faceTexts, faceWeights, fallsPerPeriod, flashLevel, FULL_BEAM, shortBeamTop, TREE_IN_BEAM, numberFontSize, PAIR, pairSlotsY, rainDrops, rainText, seededRandom, slotFontSize, smoothstep, stormFlashes, sunThroughClouds, temperatureText, turnYawDeg, TWO_DIGIT_WIDTH, WINDOW_WIDTH_CM, type FlashGroup, type WeatherConfig } from "./weatherLayout";
import { rainInDepth } from "./rainLayout";
import { cloudsFor, CLOUD_ASPECT, CLOUD_CLEAR_LIGHT, type CloudKind } from "./cloudLayout";
import { MIRROR, mirrorMismatchOf, SNOW_CATCH, boughTriangles, countdownSnow3, pairSnow, type Flake, garlandPath, numberLightPositions, SHELF_LIGHT, treeBaubles, treeBoughs, treeLightDir, treeLights, TREE4 } from "./countdownLayout";
import { BEAM_NARROW, hologramStateAt, LOAD_REACH, programmeStateAt, type HologramShowState, type ProgrammeTimeline, type ShowTimeline } from "./showTimeline";

/** Where things are (cm). */
export const WEATHER_LAYOUT = {
  puck: { z: -1.75, radius: 1.3, height: 0.5 },
  /** The number's centre height and its turning axis (the face is about NUMBER.depth in front of it). */
  number: { y: 8.7, z: -0.3, depth: 0.42, bevel: 0.05 },
  /** Scan-line spacing on the digits, cm (about 7 pixels of an 8x6 quilt's tile). */
  scanLine: 0.14,
  /** The particles' box: inside the shelf, behind the number. */
  particles: { x: 3.45, zNear: -1.0, zFar: -7.6, top: 14.6, bottom: -0.2 },
} as const;

/** The degree mark's size against the digits', and its gap after them (font units). */
const DEGREE_SCALE = 0.55;
const DEGREE_GAP = 0.06;

/** Today's two-digit number's width, cm (TWO_DIGIT_WIDTH of the window). */
const TWO_DIGIT_SHARE_CM = TWO_DIGIT_WIDTH * WINDOW_WIDTH_CM;

/**
 * The countdown's placements (cm): `side` the number a little smaller and left, the tree on the
 * right; `below` the number higher, the tree under it in the beam; `front` the number where today's
 * is, the tree floating low in front of the beam, nearer the viewer; `beam` (the morning programme)
 * the tree standing on the short full beam's top, on its axis, the number a little smaller over it
 * (TREE_IN_BEAM). `refTreeH` is the height the tree's proportions are written for; `treeR` its lowest
 * tier's radius at that height.
 */
const COUNT = {
  refTreeH: 3.2,
  treeR: 0.95,
  sideShare: 0.78,
  sideX: -1.15,
  sideTreeX: 2.2,
  sideTreeH: 3.9,
  belowY: 10.5,
  belowTreeBase: 4.9,
  belowTreeH: 3.6,
  frontTreeBase: 0.9,
  frontTreeH: 3.5,
  frontTreeZ: 0.35,
} as const;

/**
 * Home 2's beam (beam=fixed): today's beam for a two-digit number (its top a little way up into
 * "88°" at today's size and place), the same for every hologram and day.
 */
function homeBeamTop(font: Font, ref: { minX: number; maxX: number; minY: number; maxY: number }): BeamTop {
  const g1 = inkBox(font.generateShapes("°", DEGREE_SCALE));
  const ink1 = ref.maxX - ref.minX + DEGREE_GAP + (g1.maxX - g1.minX);
  const size = numberFontSize(ref.maxX - ref.minX, ink1);
  const bevel = 0.03;
  const width = ink1 * size + 2 * bevel;
  const height = (ref.maxY - ref.minY) * size + 2 * bevel;
  return { y: WEATHER_LAYOUT.number.y - height / 2 + 0.3 * height, r: 0.42 * width };
}

const CYAN = new Color(0x6fe6ff);
const HOT = new Color(0xd8fbff);
const WARM = new Color(0xffc27a);
/** Hologram v2: the tints the high and the low move toward (`mark=tint`), and the countdown tree's star and lights. */
const WARM_TINT = new Color(0xffc15a);
const COOL_TINT = new Color(0x4b63ff);
const GOLD = new Color(0xffd27a);
/** The rain chance's percent sign against the digits' size, and its gap after them (font units). */
const PERCENT_SCALE = 0.58;
const PERCENT_GAP = 0.08;

// ---- step 5's kinds (colours as linear values) ----

/** The sky's light through the open top: steady (`sky`), how much it dims the shelf's room light (`dim`), the lightning's peak (`flash`); the same on the cat (`light`, `lightFlash`). */
const SKY = {
  /** No sun: a soft, even, slightly cool light; the walls evenly dim. */
  cloudy: { skyColor: new Color(0.72, 0.82, 1.0), sky: 0.095, dim: 0.16, flash: 0, light: 0.35, lightFlash: 0, lightColor: new Color(0.78, 0.86, 1.0) },
  /** Darker than rain; blue-white flashes from the open top. */
  storm: { skyColor: new Color(0.5, 0.58, 0.78), sky: 0.035, dim: 0.42, flash: 0.5, light: 0.08, lightFlash: 3.2, lightColor: new Color(0.85, 0.9, 1.0) },
} as const;
const FLASH_COLOR = new Color(0.7, 0.8, 1.0);
/**
 * The storm's rain: faster and longer streaks than `rain`, slanting in the wind, seen only while the
 * lightning lights it (opacity = full x min(1, 1.6 x flash)); between flashes the box is dark and the
 * rain is not drawn. Why: every streak is drawn in all 66 views, so the woven picture holds 66 copies
 * of each fast streak, new every frame, which the encoder cannot predict. Measured as double-wide
 * clips (CRF 17, 2 s takes): clear 47 Mbit/s; rain (110 streaks, always shown) 224; storm with 200
 * streaks always shown 313, 60 streaks 178 (173 in a shallow layer); the Go's decoder holds about 29
 * frames a second only up to about 70 (LESSONS.md).
 */
const STORM_RAIN = { count: 100, slant: 0.14, opacity: 0.34, litBy: 1.6, color: new Color(0xa9c6e6), zFar: WEATHER_LAYOUT.particles.zFar } as const;
/** The bolt (storm, `bolt=1`): at the back, from just above the window's top edge down to just above the number, near the middle so every view shows it (cm). */
const BOLT = { top: { x: 0.5, y: 14.4, z: -6.6 }, end: { x: -0.3, y: 11.3, z: -6.9 }, steps: 16 } as const;

let fontPromise: Promise<Font> | null = null;
function loadFont(): Promise<Font> {
  fontPromise ??= fetch(fontUrl)
    .then((r) => {
      if (!r.ok) throw new Error(`font ${fontUrl}: ${r.status}`);
      return r.json() as Promise<FontData>;
    })
    .then((data) => new Font(data));
  return fontPromise;
}

/** Ink box of `text` at font `size`, from the glyph outlines. */
function inkBox(shapes: Shape[]): { minX: number; maxX: number; minY: number; maxY: number } {
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (const s of shapes) {
    for (const p of s.getPoints(6)) {
      minX = Math.min(minX, p.x);
      maxX = Math.max(maxX, p.x);
      minY = Math.min(minY, p.y);
      maxY = Math.max(maxY, p.y);
    }
  }
  return { minX, maxX, minY, maxY };
}

/**
 * How far the number's text is from its own mirror (countdownLayout.ts MIRROR): its outline filled
 * on a canvas MIRROR.px tall across its ink box, against the same flipped left to right.
 */
function textMirrorMismatch(font: Font, text: string): number {
  const shapes = font.generateShapes(text, 1);
  const b = inkBox(shapes);
  const k = MIRROR.px / (b.maxY - b.minY);
  const w = Math.max(1, Math.round((b.maxX - b.minX) * k));
  const h = MIRROR.px;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#fff";
  for (const shape of shapes) {
    ctx.beginPath();
    for (const path of [shape.getPoints(16), ...shape.holes.map((hole) => hole.getPoints(16))]) {
      path.forEach((pt, i) => {
        const x = (pt.x - b.minX) * k;
        const y = (b.maxY - pt.y) * k;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      });
      ctx.closePath();
    }
    ctx.fill("evenodd");
  }
  const px = ctx.getImageData(0, 0, w, h).data;
  const mask = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) mask[i] = px[i * 4 + 3]! > 127 ? 1 : 0;
  return mirrorMismatchOf(mask, w, h);
}

// ---- shaders (colours are linear, converted for the output like every other material) ----

const NUMBER_VERT = /* glsl */ `
varying vec3 vPosW;
varying vec3 vNormW;
varying float vCap;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormW = normalize(mat3(modelMatrix) * normal);
  vCap = abs(normal.z);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const NUMBER_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uHot;
uniform float uOpacity;
uniform float uTime;
uniform float uPeriod;
uniform float uLine;
uniform float uScroll;
uniform float uBottom;
uniform float uHeight;
uniform float uReveal;
varying vec3 vPosW;
varying vec3 vNormW;
varying float vCap;
#ifdef SIDED
// the solid number (count, pair): one text drawn from the front side, the other from behind, chosen
// for each view from where its eye is (edge-on is a different moment in each view)
uniform float uSide;
uniform vec3 uCentre;
uniform vec3 uFaceN;
#endif
float hash(float n) { return fract(sin(n * 127.1) * 43758.5453); }
void main() {
#ifdef SIDED
  float sideD = dot(cameraPosition - uCentre, uFaceN);
  if (uSide > 0.5 ? sideD < 0.0 : (uSide < -0.5 ? sideD >= 0.0 : false)) discard;
#endif
  vec3 n = normalize(vNormW);
  vec3 v = normalize(cameraPosition - vPosW);
  float facing = abs(dot(n, v));
  float cap = smoothstep(0.6, 0.95, vCap);
  float phase = uTime / uPeriod;
#ifdef FLAT
  // a thin bar (layout C's line): no scan lines, which would make it blink as they pass
  float scan = 1.0;
  float streak = 1.0;
#else
  // Horizontal scan lines, drifting up by a whole number of lines per turn.
  float y = vPosW.y / uLine - uScroll * phase;
  float scan = mix(0.42, 1.0, smoothstep(0.18, 0.62, abs(sin(3.14159265 * y))));
  // Each line's brightness repeats every uScroll lines, so after one turn the pattern is back where it started.
  float streak = mix(0.8, 1.18, hash(mod(floor(y), uScroll) + 17.0));
#endif
  // A soft bright band sweeping up the digits twice per turn.
  float bandY = uBottom - 0.35 * uHeight + fract(2.0 * phase) * 1.7 * uHeight;
  float band = exp(-pow((vPosW.y - bandY) / (0.13 * uHeight), 2.0));
  // Edge glow: the sides and bevels light up where they turn away from the eye.
  float rim = pow(1.0 - facing, 2.0);
  float body = mix(0.38, 1.0, cap);
  vec3 col = uColor * body * scan * streak + uHot * (0.3 * band * cap * scan + 0.55 * rim);
  float shown = 1.0;
  if (uReveal < 0.9999) {
    // the show's scan: a line moving up (on) or down (off); above it nothing, at it a bright edge
    float lineY = uBottom - 0.06 + uReveal * (uHeight + 0.12);
    shown = 1.0 - smoothstep(lineY - 0.025, lineY + 0.025, vPosW.y);
    if (shown < 0.004) discard;
    col += uHot * 1.1 * exp(-pow((vPosW.y - lineY) / 0.05, 2.0));
  }
  gl_FragColor = vec4(col, uOpacity * shown);
  #include <colorspace_fragment>
}`;

/** Cone shell and core planes share this vertex shader: `aCone` is (angle or across, height 0..1). */
const BEAM_VERT = /* glsl */ `
attribute vec2 aCone;
uniform float uSpread;
uniform vec3 uAxis0;
uniform vec3 uAxis1;
uniform float uR0;
uniform float uR1;
varying vec2 vCone;
varying vec3 vPosW;
varying vec3 vNormW;
#ifdef BEAM_MORPH
// beam=fixed: the beam as built is Home 2's; it settles to the shown hologram's top (uAxis1N) and width (uTopK)
uniform vec3 uAxis1N;
uniform float uTopK;
#endif
void main() {
  vCone = aCone;
  vec3 p = position;
#ifdef BEAM_MORPH
  {
    vec3 axisG = mix(uAxis0, uAxis1, aCone.y);
    float rG = uR0 + (uR1 - uR0) * aCone.y;
    vec3 axisN = mix(uAxis0, uAxis1N, aCone.y);
    float rN = uR0 + (uR1 * uTopK - uR0) * aCone.y * uSpread;
    p = axisN + (p - axisG) * (rN / max(rG, 1e-4));
  }
#else
  if (uSpread < 0.9999) {
    // the show's narrow beam: drawn in toward its axis (same height, same lean)
    vec3 axis = mix(uAxis0, uAxis1, aCone.y);
    float r = uR0 + (uR1 - uR0) * aCone.y;
    float rn = uR0 + (uR1 - uR0) * aCone.y * uSpread;
    p = axis + (p - axis) * (rn / max(r, 1e-4));
  }
#endif
  vec4 wp = modelMatrix * vec4(p, 1.0);
  vPosW = wp.xyz;
  vNormW = normalize(mat3(modelMatrix) * normal);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const CONE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uPeriod;
uniform float uStrength;
uniform float uLight;
uniform float uReach;
varying vec2 vCone;
varying vec3 vPosW;
varying vec3 vNormW;
void main() {
  float a = vCone.x;
  float h = vCone.y;
  float ph = 6.2831853 * uTime / uPeriod;
  vec3 n = normalize(vNormW);
  vec3 v = normalize(cameraPosition - vPosW);
  float through = pow(abs(dot(n, v)), 1.3);
  float beams = 0.25 + 0.75 * pow(0.5 + 0.5 * cos(7.0 * a + 0.7 * sin(ph)), 5.0)
              + 0.45 * pow(0.5 + 0.5 * cos(11.0 * a - 2.0 * ph + 1.3), 9.0);
  float fall = mix(1.0, 0.2, smoothstep(0.0, 0.85, h)) * smoothstep(0.0, 0.05, h) * (1.0 - smoothstep(0.62, 1.0, h));
  float shimmer = 1.0 + 0.07 * sin(3.0 * ph) + 0.05 * sin(7.0 * ph + 3.0 * a);
  float reach = uReach >= 0.999 ? 1.0 : 1.0 - smoothstep(uReach - 0.08, uReach, h);
  gl_FragColor = vec4(uColor * uStrength * uLight * reach * through * beams * fall * shimmer, 1.0);
  #include <colorspace_fragment>
}`;

const CORE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uPeriod;
uniform float uStrength;
uniform float uLight;
uniform float uReach;
varying vec2 vCone;
void main() {
  float u = vCone.x;
  float h = vCone.y;
  float ph = 6.2831853 * uTime / uPeriod;
  float core = exp(-pow(u * 2.4, 2.0)) + 0.35 * exp(-pow(u * 7.0, 2.0));
  float fall = pow(1.0 - h, 2.3) * smoothstep(0.0, 0.03, h);
  float shimmer = 1.0 + 0.08 * sin(5.0 * ph) + 0.05 * sin(13.0 * ph + 2.0);
  float reach = uReach >= 0.999 ? 1.0 : 1.0 - smoothstep(uReach - 0.08, uReach, h);
  gl_FragColor = vec4(uColor * uStrength * uLight * reach * core * fall * shimmer, 1.0);
  #include <colorspace_fragment>
}`;

const PARTICLE_VERT = /* glsl */ `
uniform float uTime;
uniform float uPeriod;
uniform float uTop;
uniform float uSpan;
attribute vec2 aCorner;
attribute vec4 aSeed;
attribute vec3 aDrift;
attribute vec2 aSize;
varying vec2 vCorner;
varying float vFade;
#ifdef SLANT
uniform float uSlant;
#endif
void main() {
  float ph = uTime / uPeriod;
  float f = fract(aSeed.y + aSeed.w * ph);
  float y = uTop - f * uSpan;
  float x = aSeed.x + aDrift.x * sin(6.2831853 * aDrift.y * ph + aDrift.z);
#ifdef SLANT
  // the storm's wind: the drop moves uSlant cm sideways per cm it falls, its streak along its path
  x += uSlant * (f - 0.5) * uSpan;
  vec4 mv = modelViewMatrix * vec4(x, y, aSeed.z, 1.0);
  vec2 along = normalize(vec2(-uSlant, 1.0));
  mv.xy += aCorner.x * aSize.x * vec2(along.y, -along.x) + aCorner.y * aSize.y * along;
#else
  vec4 mv = modelViewMatrix * vec4(x, y, aSeed.z, 1.0);
  mv.xy += aCorner * aSize;
#endif
  gl_Position = projectionMatrix * mv;
  vCorner = aCorner;
  vFade = smoothstep(0.0, 0.04, f) * (1.0 - smoothstep(0.95, 1.0, f));
}`;

const PARTICLE_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying vec2 vCorner;
varying float vFade;
void main() {
#ifdef SNOW
  float a = 1.0 - smoothstep(0.0, 1.0, length(vCorner));
#else
  float across = 1.0 - vCorner.x * vCorner.x;
  float head = 0.5 - 0.5 * vCorner.y;
  float a = across * head * head;
#endif
  gl_FragColor = vec4(uColor * uOpacity * a * vFade, 1.0);
  #include <colorspace_fragment>
}`;


/** The shelf's depth, cm (config.ts DEFAULT box.depth; the offline loop maker uses the default box). */
const SHELF_DEPTH = 8;

const WORLD_VERT = /* glsl */ `
varying vec3 vPos;
void main() {
  vPos = position; // the weather group sits at the scene's origin: these are shelf coordinates
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * Sunlight through the open top of the shelf, from above and to the left: a warm wash on a surface
 * where the light reaches it. A point is lit when the way back toward the sun leaves through the
 * opening and not through the left wall (its top edge casts the shadow line); the edge softens with
 * distance, as a real shadow's does. `uFacing` is the surface's cosine to the light (0: unlit).
 */
const SUN_WASH_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uTime;
uniform float uPeriod;
uniform float uStrength;
uniform float uFacing;
uniform vec3 uDir;
uniform float uHalfW;
uniform float uTop;
varying vec3 vPos;
#ifdef CLOUDS
${cloudGlsl()}
#endif
void main() {
  float back = max(uTop - vPos.y, 0.0) / -uDir.y;      // distance back toward the sun to the top opening
  float xTop = vPos.x - back * uDir.x;                 // where that way crosses the top
  float pen = 0.25 + 0.07 * back;                      // the shadow's soft edge
  float lit = smoothstep(-uHalfW - pen, -uHalfW + pen, xTop);
#ifdef CLOUDS
  // partly cloudy: the clouds over the top, drifting, take the sunlight where they pass
  lit *= sunThroughClouds(xTop, vPos.z - back * uDir.z, uTime / uPeriod);
#endif
  float breathe = 0.92 + 0.08 * sin(6.2831853 * uTime / uPeriod);
  gl_FragColor = vec4(uColor * uStrength * uFacing * lit * breathe, 1.0);
  #include <colorspace_fragment>
}`;

const SKY_VERT = /* glsl */ `
varying vec3 vPos;
varying vec3 vNrm;
void main() {
  vPos = position; // shelf coordinates, as WORLD_VERT
  vNrm = normal;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/**
 * Light from the sky through the open top (cloudy, storm): no sun, so no shadow line. Each point of
 * the board and walls takes light in proportion to how much of the opening it sees, weighted by the
 * cosine to its surface (the form factor of the opening's rectangle, Lambert's polygon formula; the box
 * is convex, so nothing inside hides the opening from a wall). Brightest high on the walls, softer on
 * the board. `uSky` is the steady light, `uFlash` the lightning, both coming the same way. The output
 * alpha darkens what is already there (the shelf's room light) by `uDim`: the material blends as
 * colour + destination x (1 - alpha), so one pass both dims and lights.
 */
const SKY_FRAG = /* glsl */ `
uniform vec3 uSkyColor;
uniform float uSky;
uniform vec3 uFlashColor;
uniform float uFlash;
uniform float uDim;
uniform float uTime;
uniform float uPeriod;
uniform float uHalfW;
uniform float uTop;
uniform float uDepth;
varying vec3 vPos;
varying vec3 vNrm;
float edgeTerm(vec3 a, vec3 b, vec3 n) {
  vec3 c = cross(a, b);
  float l = length(c);
  return l < 1e-6 ? 0.0 : acos(clamp(dot(a, b), -1.0, 1.0)) * dot(c, n) / l;
}
void main() {
  vec3 p = vec3(vPos.x, min(vPos.y, uTop - 0.05), vPos.z);
  vec3 n = normalize(vNrm);
  vec3 r0 = normalize(vec3(-uHalfW, uTop, 0.0) - p);
  vec3 r1 = normalize(vec3(uHalfW, uTop, 0.0) - p);
  vec3 r2 = normalize(vec3(uHalfW, uTop, -uDepth) - p);
  vec3 r3 = normalize(vec3(-uHalfW, uTop, -uDepth) - p);
  float ff = abs(edgeTerm(r0, r1, n) + edgeTerm(r1, r2, n) + edgeTerm(r2, r3, n) + edgeTerm(r3, r0, n)) / 6.2831853;
  // a gentler fall-off than the true form factor (about 0.08 on the board, 0.4 high on a wall)
  float sky = pow(ff, 0.55);
  // the flash keeps more of the true fall-off, so it reads as coming in from the top
  float flash = pow(ff, 0.8);
  float breathe = 0.95 + 0.05 * sin(6.2831853 * uTime / uPeriod);
  gl_FragColor = vec4(uSkyColor * (uSky * breathe * sky) + uFlashColor * (uFlash * flash), uDim);
  #include <colorspace_fragment>
}`;

/** The lightning bolt (storm, `bolt=1`): crossed ribbons along each segment; `aBolt` is (across -1..1, brightness). */
const BOLT_VERT = /* glsl */ `
attribute vec2 aBolt;
varying vec2 vBolt;
void main() {
  vBolt = aBolt;
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

const BOLT_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uCore;
uniform float uFlash;
varying vec2 vBolt;
void main() {
  float a = vBolt.x;
  // a thin white-hot core inside a blue glow that fades to nothing at the ribbon's edges
  float core = exp(-pow(a * 8.0, 2.0));
  float glow = 0.55 * exp(-pow(a * 2.6, 2.0)) * (1.0 - a * a);
  gl_FragColor = vec4((uCore * 1.5 * core + uColor * glow) * uFlash * vBolt.y, 1.0);
  #include <colorspace_fragment>
}`;

/**
 * The rain chance's drops (one draw call): each drop's vertices carry where it is across the beam
 * and where in its fall it starts; it falls inside the light, following the beam's lean, a whole
 * number of times per turn, fading in under the number and out above the puck.
 */
const DROP_VERT = /* glsl */ `
uniform float uTime;
uniform float uPeriod;
uniform vec3 uA0;
uniform vec3 uA1;
uniform float uR0;
uniform float uR1;
uniform float uYTop;
uniform float uYBot;
#ifdef BEAM_FULL
uniform float uDepthK;
#endif
attribute vec4 aDrop;
varying vec3 vPosW;
varying vec3 vNormW;
varying float vFade;
void main() {
  float u = fract(aDrop.z + aDrop.w * uTime / uPeriod);
  float y = mix(uYTop, uYBot, u);
  float h = (y - uA0.y) / (uA1.y - uA0.y);
  vec3 axis = mix(uA0, uA1, h);
#ifdef BEAM_FULL
  // above the short beam: a column over its top, as wide as the beam there and less deep
  axis = uA1;
  float r = uR1;
  vec3 at = vec3(axis.x + r * aDrop.x, y, axis.z + r * uDepthK * aDrop.y);
#else
  float r = uR0 + (uR1 - uR0) * h;
  vec3 at = vec3(axis.x + r * aDrop.x, y, axis.z + r * aDrop.y);
#endif
  vec4 wp = modelMatrix * vec4(position + at, 1.0);
  vPosW = wp.xyz;
  vNormW = normalize(mat3(modelMatrix) * normal);
  vFade = smoothstep(0.0, 0.12, u) * (1.0 - smoothstep(0.8, 1.0, u));
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

/**
 * The rain chance in depth (part=rain with beam=full; rainLayout.ts): its drops as solid teardrops
 * (the beam's six where they were, and the few in front), each placed by its own path (`aPath`: x, z,
 * fall from, to), fall (`aFall`: phase, falls a turn, fade in, fade out), window (`aWin`: lowest and
 * highest seen, soft edge, opacity) and size (`aScale`).
 */
const DROP3_VERT = /* glsl */ `
uniform float uTime;
uniform float uPeriod;
attribute vec4 aPath;
attribute vec4 aFall;
attribute vec4 aWin;
attribute float aScale;
varying vec3 vPosW;
varying vec3 vNormW;
varying float vFade;
void main() {
  float u = fract(aFall.x + aFall.y * uTime / uPeriod);
  float y = mix(aPath.z, aPath.w, u);
  vec4 wp = modelMatrix * vec4(position * aScale + vec3(aPath.x, y, aPath.y), 1.0);
  vPosW = wp.xyz;
  vNormW = normalize(mat3(modelMatrix) * normal);
  float inOut = (aFall.z > 0.0 ? smoothstep(0.0, aFall.z, u) : 1.0) * (aFall.w > 0.0 ? 1.0 - smoothstep(1.0 - aFall.w, 1.0, u) : 1.0);
  float edge = (1.0 - smoothstep(aWin.y - aWin.z, aWin.y, y)) * smoothstep(aWin.x, aWin.x + aWin.z, y);
  vFade = inOut * edge * aWin.w;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

/**
 * A solid drop in the hologram's cyan: lit from above and in front, its pale rim, and a bright
 * highlight where the light reflects toward each view's eye, so it moves as the view does.
 */
const DROP3_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uHot;
uniform float uOpacity;
uniform float uTime;
uniform float uPeriod;
uniform float uLine;
uniform float uScroll;
uniform vec3 uLightDir;
varying vec3 vPosW;
varying vec3 vNormW;
varying float vFade;
void main() {
  float a = vFade * uOpacity;
  if (a < 0.003) discard;
  vec3 n = normalize(vNormW);
  vec3 v = normalize(cameraPosition - vPosW);
  float facing = max(dot(n, v), 0.0);
  float diffuse = 0.32 + 0.68 * max(dot(n, uLightDir), 0.0);
  float spec = pow(max(dot(n, normalize(uLightDir + v)), 0.0), 48.0);
  float rim = pow(1.0 - facing, 2.0);
  float y = vPosW.y / uLine - uScroll * uTime / uPeriod;
  float scan = mix(0.7, 1.0, smoothstep(0.18, 0.62, abs(sin(3.14159265 * y))));
  vec3 col = uColor * 0.72 * diffuse * scan + uHot * (0.45 * rim + 1.6 * spec);
  gl_FragColor = vec4(col, a);
  #include <colorspace_fragment>
}`;

/**
 * The temperatures' clouds (cloudLayout.ts): soft puffs facing each view, each cloud drifting across
 * (`aDrift`: amplitude, cycles a turn, phase) and its puffs (`aPuff`: offset, radius, index) swelling a
 * little; lighter on top.
 */
const CLOUD_VERT = /* glsl */ `
uniform float uTime;
uniform float uPeriod;
attribute vec2 aCorner;
attribute vec4 aCloud;
attribute vec3 aDrift;
attribute vec4 aPuff;
varying vec2 vCorner;
varying float vLight;
varying float vUp;
void main() {
  float p = uTime / uPeriod;
  float x = aCloud.x + aDrift.x * sin(6.2831853 * aDrift.y * p + aDrift.z) + aPuff.x;
  float y = aCloud.y + aPuff.y;
  float r = aPuff.z * (1.0 + 0.06 * sin(6.2831853 * 2.0 * p + 1.7 * aPuff.w + aDrift.z));
  vec4 mv = modelViewMatrix * vec4(x, y, aCloud.z, 1.0);
  mv.xy += aCorner * r * vec2(${CLOUD_ASPECT.toFixed(3)}, 1.0);
  gl_Position = projectionMatrix * mv;
  vCorner = aCorner;
  vLight = aCloud.w;
  vUp = aPuff.y + aCorner.y * r;
}`;

const CLOUD_FRAG = /* glsl */ `
uniform float uOpacity;
uniform vec3 uTop;
uniform vec3 uBottom;
varying vec2 vCorner;
varying float vLight;
varying float vUp;
void main() {
  float r = length(vCorner);
  if (r >= 1.0) discard;
  // an even puff with a soft edge; the puffs meet as one body (drawn with the brighter of puff and picture, not added)
  float a = 1.0 - smoothstep(0.4, 1.0, r);
  vec3 col = mix(uBottom, uTop, smoothstep(-0.3, 0.3, vUp));
  gl_FragColor = vec4(col * a * vLight * uOpacity, 1.0);
  #include <colorspace_fragment>
}`;

/**
 * The rain behind (rainLayout.ts): short streaks facing each view, each falling a whole number of
 * times a turn, catching the number's blue near it (as the countdown's snow behind).
 */
const RAIN_BACK_VERT = /* glsl */ `
uniform float uTime;
uniform float uPeriod;
uniform vec3 uLightPos;
uniform vec3 uCatchColor;
uniform float uCatchStrength;
uniform float uCatchReach;
attribute vec2 aCorner;
attribute vec4 aPath;
attribute vec4 aFall;
attribute vec2 aSize;
attribute vec3 aColor;
attribute float aCatch;
varying vec2 vCorner;
varying vec3 vColor;
void main() {
  float u = fract(aFall.x + aFall.y * uTime / uPeriod);
  float y = mix(aPath.z, aPath.w, u);
  vec4 mv = modelViewMatrix * vec4(aPath.x, y, aPath.y, 1.0);
  mv.xy += aCorner * aSize;
  gl_Position = projectionMatrix * mv;
  vCorner = aCorner;
  float inOut = smoothstep(0.0, aFall.z, u) * (1.0 - smoothstep(1.0 - aFall.w, 1.0, u));
  float d = distance(vec3(aPath.x, y, aPath.y), uLightPos);
  vColor = (aColor + uCatchColor * aCatch * uCatchStrength / (1.0 + pow(d / uCatchReach, 2.0))) * inOut;
}`;

const RAIN_BACK_FRAG = /* glsl */ `
uniform float uOpacity;
varying vec2 vCorner;
varying vec3 vColor;
void main() {
  float across = 1.0 - vCorner.x * vCorner.x;
  float head = 0.5 - 0.5 * vCorner.y;
  gl_FragColor = vec4(vColor * uOpacity * across * (0.25 + 0.75 * head * head), 1.0);
  #include <colorspace_fragment>
}`;

const DROP_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform vec3 uHot;
uniform float uOpacity;
uniform float uTime;
uniform float uPeriod;
uniform float uLine;
uniform float uScroll;
varying vec3 vPosW;
varying vec3 vNormW;
varying float vFade;
void main() {
  vec3 n = normalize(vNormW);
  vec3 v = normalize(cameraPosition - vPosW);
  float facing = abs(dot(n, v));
  float rim = pow(1.0 - facing, 2.0);
  float y = vPosW.y / uLine - uScroll * uTime / uPeriod;
  float scan = mix(0.55, 1.0, smoothstep(0.18, 0.62, abs(sin(3.14159265 * y))));
  vec3 col = uColor * (0.35 + 0.45 * facing) * scan + uHot * 0.75 * rim;
  gl_FragColor = vec4(col * vFade * uOpacity, 1.0);
  #include <colorspace_fragment>
}`;

/**
 * The countdown's snow (`snow=1`, one draw call; countdownLayout.ts `flakeAt` is the same sum): each
 * flake's four corners carry where it falls (`aFlake`: x, z, phase, falls per turn), its sway and size
 * (`aSway`: amplitude, cycles per turn, phase, radius), its fall and the part of it that is seen
 * (`aFall`: from, to, lowest and highest seen), its fades (`aFade`: in and out as shares of the fall,
 * the seen part's soft edge in cm, its arms' turn), its look (`aLook`: soft, glow) and its colour.
 * It faces each view's camera.
 */
const SNOW_VERT = /* glsl */ `
uniform float uTime;
uniform float uPeriod;
uniform vec3 uLightPos;
uniform vec3 uCatchColor;
uniform float uCatchStrength;
uniform float uCatchReach;
attribute vec2 aCorner;
attribute vec4 aFlake;
attribute vec4 aSway;
attribute vec4 aFall;
attribute vec4 aFade;
attribute vec2 aLook;
attribute vec3 aColor;
attribute vec4 aMotion;
varying vec2 vShape;
varying vec2 vLook;
varying vec3 vColor;
void main() {
  float p = uTime / uPeriod;
  float raw = aFlake.z + aFlake.w * p;
  float u = raw - floor(raw);
  float x = aFlake.x + aSway.x * sin(6.2831853 * aSway.y * p + aSway.z);
  float y = aFall.x - u * (aFall.x - aFall.y);
  vec4 mv = modelViewMatrix * vec4(x, y, aFlake.y, 1.0);
  mv.xy += aCorner * aSway.w;
  gl_Position = projectionMatrix * mv;
  // its arms turn (whole turns a turn) and, behind, it tumbles: its outline narrows and widens (countdownLayout.ts flakeLookAt)
  float spin = aFade.w + 6.2831853 * aMotion.z * p;
  float c = cos(spin);
  float s = sin(spin);
  float tw = aMotion.x > 0.0 ? max(abs(cos(6.2831853 * aMotion.x * p + aMotion.y)), 0.18) : 1.0;
  vec2 sh = vec2(c * aCorner.x - s * aCorner.y, s * aCorner.x + c * aCorner.y);
  vShape = vec2(sh.x / tw, sh.y);
  float inOut = (aFade.x > 0.0 ? smoothstep(0.0, aFade.x, u) : 1.0) * (aFade.y > 0.0 ? 1.0 - smoothstep(1.0 - aFade.y, 1.0, u) : 1.0);
  float edge = (1.0 - smoothstep(aFall.w - aFade.z, aFall.w, y)) * smoothstep(aFall.z, aFall.z + aFade.z, y);
  // behind, it catches the number's blue as it passes near it (countdownLayout.ts catchAt)
  float d = distance(vec3(x, y, aFlake.y), uLightPos);
  vec3 caught = uCatchColor * aMotion.w * uCatchStrength / (1.0 + pow(d / uCatchReach, 2.0));
  vColor = (aColor + caught) * inOut * edge;
  vLook = aLook;
}`;

/**
 * A snowflake: six soft arms round a bright middle (soft 0, the flakes round the number) or a soft
 * disc (soft 1: the small dark ones far behind), with a faint ring of glow (`glow`; none behind).
 */
const SNOW_FRAG = /* glsl */ `
uniform float uOpacity;
varying vec2 vShape;
varying vec2 vLook;
varying vec3 vColor;
void main() {
  float r = length(vShape);
  if (r >= 1.0) discard;
  float sector = 1.0471976;
  float t = mod(atan(vShape.y, vShape.x) + 0.5 * sector, sector) - 0.5 * sector;
  float d = r * abs(sin(t));
  float arms = exp(-pow(d / 0.11, 2.0)) * (1.0 - smoothstep(0.5, 0.92, r));
  float core = exp(-pow(r / 0.2, 2.0));
  float crystal = max(arms, core);
  // soft above 1: a softer disc still (the deep flakes behind: the deeper, the softer)
  float softer = max(vLook.x - 1.0, 0.0);
  float disc = (1.0 - smoothstep(0.3 - 0.3 * softer, 0.95, r)) * (0.75 + 0.25 * exp(-pow(r / 0.35, 2.0)));
  float ring = 0.25 * exp(-pow(r / 0.5, 2.0)) * (1.0 - smoothstep(0.7, 1.0, r));
  float a = mix(crystal, disc, min(vLook.x, 1.0)) + vLook.y * ring;
  gl_FragColor = vec4(vColor * uOpacity * a, 1.0);
  #include <colorspace_fragment>
}`;

/**
 * The countdown's tree in the beam (`tree=beam`, countdownLayout.ts TREE4): one mesh, its boughs,
 * core, leader, trunk, baubles and garland with their colours on the vertices (`aColor`, the light
 * share of each part included), lit from one fixed side (`uLightDir`, world) while the tree turns,
 * in the hologram's look (its scan lines and pale rim). Its positions as NUMBER_VERT's, so its depth
 * copy draws the same depths.
 */
const TREE_VERT = /* glsl */ `
attribute vec3 aColor;
varying vec3 vPosW;
varying vec3 vNormW;
varying vec3 vColor;
void main() {
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vPosW = wp.xyz;
  vNormW = normalize(mat3(modelMatrix) * normal);
  vColor = aColor;
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;

const TREE_FRAG = /* glsl */ `
uniform vec3 uHot;
uniform float uOpacity;
uniform float uTime;
uniform float uPeriod;
uniform float uLine;
uniform float uScroll;
uniform vec3 uLightDir;
uniform float uAmbient;
uniform vec2 uAxisXZ;
varying vec3 vPosW;
varying vec3 vNormW;
varying vec3 vColor;
void main() {
  vec3 n = normalize(vNormW);
  if (!gl_FrontFacing) n = -n;
  vec3 v = normalize(cameraPosition - vPosW);
  float facing = abs(dot(n, v));
  // the tree's own body shades its far side from the light (as it turns, each bough goes from light into shade)
  vec2 rad = vPosW.xz - uAxisXZ;
  float rl = length(rad);
  float side = rl > 1e-4 ? dot(rad / rl, normalize(uLightDir.xz)) : 0.0;
  float shade = smoothstep(-0.45, 0.65, side);
  float lit = uAmbient * mix(0.35, 1.0, shade) + (1.15 - uAmbient) * max(dot(n, uLightDir), 0.0) * mix(0.05, 1.0, shade);
  float y = vPosW.y / uLine - uScroll * uTime / uPeriod;
  float scan = mix(0.55, 1.0, smoothstep(0.18, 0.62, abs(sin(3.14159265 * y))));
  float rim = pow(1.0 - facing, 2.0);
  vec3 col = vColor * lit * scan + uHot * 0.3 * rim * lit;
  gl_FragColor = vec4(col, uOpacity);
  #include <colorspace_fragment>
}`;




function additive(fragmentShader: string, uniforms: Record<string, { value: unknown }>, vertexShader = BEAM_VERT, defines: Record<string, string> = {}): ShaderMaterial {
  return new ShaderMaterial({
    uniforms,
    vertexShader,
    fragmentShader,
    defines,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
    side: DoubleSide,
    toneMapped: false,
  });
}

/** A soft round glow (white; tinted by the material). */
function radialTexture(size = 128, falloff = 2.2): CanvasTexture {
  const c = document.createElement("canvas");
  c.width = c.height = size;
  const ctx = c.getContext("2d")!;
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const r = Math.hypot(x + 0.5 - size / 2, y + 0.5 - size / 2) / (size / 2);
      const v = Math.max(0, 1 - r) ** falloff;
      const i = (y * size + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = Math.round(255 * v);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

/** One face of the number: the extruded text, centred, front cap toward +z, occupying z 0..thickness. */
interface Face {
  text: string;
  size: number;
  width: number;
  /** Width of the digits alone (no degree mark), cm. */
  digitsWidth: number;
  height: number;
  mesh: Object3D;
  halo: Mesh;
  material: ShaderMaterial;
  /** Every material of the face (a stacked face has one per number, and the line). */
  materials: ShaderMaterial[];
  haloMaterial: MeshBasicMaterial;
}

/** One number of a stacked face (hologram v2), measured at font size 1 and laid out round its digits' middle. */
interface SlotPlan {
  /** Text pieces: text, size (cm), offset (cm) from the slot's anchor. */
  texts: { text: string; size: number; dx: number; dy: number }[];
  /** An arrow's outline (cm, from the anchor), if any. */
  arrow: [number, number][] | null;
  /** Ink extent from the anchor (cm), and the digits' alone. */
  left: number;
  right: number;
  digitsWidth: number;
  /** The digits' ink height (cm); the anchor is the middle of it. */
  height: number;
  size: number;
}

/** Where the beam's top is (cm above the floor) and its radius there. */
interface BeamTop {
  y: number;
  r: number;
}

export class WeatherHologram {
  readonly group = new Group();
  readonly config: WeatherConfig;
  private readonly time = { value: 0 };
  private readonly period: { value: number };
  private readonly numberGroup = new Group();
  private readonly front: Face;
  private readonly back: Face;
  private readonly owned: (BufferGeometry | Material | Texture)[] = [];
  private yawDeg = 0;
  /** Puck, lens, beam and the cyan light: what rises out of the board in the show. */
  private readonly projector = new Group();
  /** Where the puck's centre stands (cm). */
  private readonly puckAt: { x: number; z: number };
  private readonly beamMats: ShaderMaterial[] = [];
  private lensMat!: MeshBasicMaterial;
  private emitter!: Sprite;
  private readonly emitterColor = new Color();
  private cyanLight!: PointLight;
  /** What fades with the weather: each material's uniform and its full value; the warm light. */
  private readonly weatherParts: { uniform: { value: number }; full: number }[] = [];
  private warmLight: PointLight | null = null;
  private ring!: Mesh;
  private ringMat!: MeshBasicMaterial;
  /** The show's timeline (null: the plain hologram, as in step 1), and its state as last drawn. */
  private timeline: ShowTimeline | null = null;
  private showState: HologramShowState | null = null;
  // ---- step 5's kinds (partly, cloudy, storm) ----
  /** The sky's light through the open top (cloudy, storm) and its full values. */
  private skyMat: ShaderMaterial | null = null;
  private skyFull = { sky: 0, dim: 0, flash: 0 };
  /** The same light on the cat and the puck (the shelf takes only point lights, so it is not lit twice). */
  private skyLight: DirectionalLight | null = null;
  private skyLightFull = { base: 0, flash: 0 };
  /** The storm's lightning: its groups in each turn, where the turns are counted from, and the level as last drawn. */
  private flashes: FlashGroup[] = [];
  private flashOriginS = 0;
  private flash = 0;
  private boltMesh: Mesh | null = null;
  private boltMat: ShaderMaterial | null = null;
  private stormRain: { uniform: { value: number }; full: number; mesh: Mesh } | null = null;
  /** Partly: where the way to the sun from the middle of the shelf crosses the top, and the sunlight left there. */
  private cloudProbe: { xTop: number; zTop: number } | null = null;
  private sunlit = 1;
  // ---- hologram v2 ----
  /** The programme's timeline (PLAN-show-structure.md), when one is given instead of the show's. */
  private programme: ProgrammeTimeline | null = null;
  /** beam=fixed: the beam as built (Home 2's) and the shown hologram's; how far it has settled to it. */
  private beamHome: BeamTop | null = null;
  private beamContent: BeamTop | null = null;
  private settle = 1;
  /** beam=full: one beam (FULL_BEAM), never moving; what is shown fades instead of scanning (its level as last drawn). */
  private readonly full: boolean;
  private fade = 1;
  /** beam=full: the short beam's top (cm): FULL_BEAM.topY, and the old Home 2 cone's radius there. */
  private fullTop: BeamTop | null = null;
  /** beam=full: a depth-only copy of each number and tree mesh, drawn just before it while it fades (see buildDepthTwins). */
  private readonly depthTwins: { twin: Mesh; of: Mesh }[] = [];
  /** The weather's meshes and lights, taken out of the picture while the weather is faded out (beam=fixed). */
  private readonly weatherObjects: Object3D[] = [];
  /** The rain chance's drops (part=rain), and their full brightness. */
  private drops: { mesh: Mesh; uniform: { value: number } } | null = null;
  /** The countdown's tree (count with tree): its materials (scanned in with the number). */
  private readonly treeMats: ShaderMaterial[] = [];
  private treeGroup: Group | null = null;
  private treeGlow: { sprite: Sprite; color: Color }[] = [];
  /** tree=beam: the tree (its boughs and lights, `treeTurn`; not its star) turns the other way to the number (treeYawDeg); its turn as last drawn, degrees. */
  private readonly treeTurns: boolean;
  private treeTurn: Group | null = null;
  private treeYaw = 0;
  /** The countdown's snow (snow=1), and its full brightness. */
  private snow: { mesh: Mesh; uniform: { value: number } } | null = null;
  /** The flakes the snow was built with (for describe()). */
  private snowFlakes: Flake[] = [];
  /**
   * The solid number (count, pair): drawn from one text or the other per view (SIDED); `uCentre` the
   * turning axis, `uFaceN` the front text's normal as last drawn. `mirrorSame`: the number is its own
   * mirror (as measured: `mirrorMismatch`, the share of its ink that differs from its mirror), one text only.
   */
  private solid = false;
  private mirrorSame = false;
  private mirrorMismatch: number | null = null;
  private readonly sideU = { uCentre: { value: new Vector3(0, 0, WEATHER_LAYOUT.number.z) }, uFaceN: { value: new Vector3(0, 0, 1) } };
  /** tree=beam: the tree's one mesh (its depth copy is drawn from both sides), and the countdown's lights on the shelf. */
  private beamTreeMesh: Mesh | null = null;
  private treePlace: { x: number; base: number; h: number; z: number } | null = null;
  private shelfLights: { centre: [number, number, number]; number: [PointLight, PointLight]; tree: PointLight | null; warm: PointLight | null } | null = null;
  /** The programme's temperatures (pair with beam=full): their weather in layers (clouds, the rain in depth) and their light on the shelf. */
  private readonly depthWeather: boolean;
  /** The rain chance in depth: its quiet rain behind (rainLayout.ts). */
  private rainBehind: { mesh: Mesh; uniform: { value: number } } | null = null;
  /** What the rain in depth was built with (for describe()). */
  private rainCounts: { beam: number; front: number; behind: number } | null = null;
  /** The temperatures' clouds built (for describe()). */
  private clouds: { kind: CloudKind; front: number; back: number } | null = null;
  /** What the hologram shows. */
  private readonly content: "classic" | "pair" | "rain" | "count";
  /** A stacked face's numbers as laid out (cm, shelf coordinates; for the report's fit check). */
  private slots: { x: number; y: number; left: number; right: number; size: number; height: number }[] = [];

  static async create(config: WeatherConfig): Promise<WeatherHologram> {
    return new WeatherHologram(config, await loadFont());
  }

  private constructor(config: WeatherConfig, font: Font) {
    this.config = config;
    this.period = { value: config.turnS };
    this.group.name = "weather-hologram";
    const L = WEATHER_LAYOUT;
    const px = config.puckX ?? 0;
    const pz = config.puckZ ?? L.puck.z;
    this.puckAt = { x: px, z: pz };
    this.full = config.beam === "full";
    this.treeTurns = config.count !== undefined && config.tree === "beam";
    this.depthWeather = !!config.pair && this.full;

    // ---- the number ----
    const ref = inkBox(font.generateShapes("88", 1));
    const refInk = ref.maxX - ref.minX;
    this.content = config.pair ? "pair" : config.part === "rain" ? "rain" : config.count !== undefined ? "count" : "classic";
    /** Where the beam reaches into what is shown (today: a little way up into the number). */
    let contentTop: BeamTop;
    if (this.content === "classic") {
      const texts = faceTexts(config);
      this.front = this.buildFace(font, texts.front, refInk);
      this.back = texts.back === texts.front ? this.buildFace(font, texts.front, refInk) : this.buildFace(font, texts.back, refInk);
      this.back.mesh.rotation.y = Math.PI;
      this.back.halo.rotation.y = Math.PI;
      this.numberGroup.position.set(0, L.number.y, L.number.z);
      const numberBottom = L.number.y - Math.max(this.front.height, this.back.height) / 2;
      contentTop = { y: numberBottom + 0.3 * Math.min(this.front.height, this.back.height), r: 0.42 * Math.max(this.front.width, this.back.width) };
    } else {
      // hologram v2: a stacked face (the pair), the rain chance or the countdown; both sides show the same, reading correctly.
      // Since 17 Dec the pair and the countdown are one solid centred on the turning axis, its front text
      // seen from in front and its back text from behind, chosen per view (the owner: "it has a weird
      // center of axis"); a number that is its own mirror (8) is one text only
      this.solid = this.content === "pair" || this.content === "count";
      if (this.content === "count") {
        this.mirrorMismatch = textMirrorMismatch(font, String(config.count ?? 0));
        this.mirrorSame = this.mirrorMismatch <= MIRROR.same;
      }
      const f = this.buildStack(font, ref, this.solid ? (this.mirrorSame ? 0 : 1) : null);
      const b = this.buildStack(font, ref, this.solid ? -1 : null);
      this.front = f.face;
      this.back = b.face;
      this.back.mesh.rotation.y = Math.PI;
      this.back.halo.rotation.y = Math.PI;
      this.numberGroup.position.set(0, 0, L.number.z);
      contentTop = f.top;
    }
    this.numberGroup.add(this.front.mesh, this.front.halo, this.back.mesh, this.back.halo);
    this.group.add(this.numberGroup);

    // ---- the puck ----
    const metal = new MeshStandardMaterial({ color: 0xb4bec6, metalness: 0.55, roughness: 0.32, emissive: 0x0c1216 });
    const R = L.puck.radius;
    const H = L.puck.height;
    const profile = [
      [0, 0], [R - 0.05, 0], [R, 0.04], [R, 0.2], [R - 0.06, 0.25], [R - 0.2, 0.27], [R - 0.24, 0.36], [R - 0.3, 0.42],
      [0.62, 0.44], [0.56, H - 0.02], [0.44, H], [0.36, H - 0.04], [0.3, H - 0.05], [0, H - 0.05],
    ].map(([r, y]) => new Vector2(r, y));
    const lathe = new LatheGeometry(profile, 72);
    const puck = new Mesh(lathe, metal);
    puck.position.set(px, 0, pz);
    const lugGeom = new BoxGeometry(0.42, 0.18, 0.34);
    for (let i = 0; i < 4; i++) {
      const a = Math.PI / 4 + (i * Math.PI) / 2;
      const lug = new Mesh(lugGeom, metal);
      lug.position.set(px + Math.cos(a) * (R + 0.08), 0.09, pz + Math.sin(a) * (R + 0.08));
      lug.rotation.y = -a;
      this.projector.add(lug);
    }
    const lensGeom = new CylinderGeometry(0.3, 0.32, 0.05, 40);
    const lensMat = new MeshBasicMaterial({ color: HOT.clone(), toneMapped: false });
    this.lensMat = lensMat;
    const lens = new Mesh(lensGeom, lensMat);
    lens.position.set(px, H - 0.04, pz);
    this.projector.add(puck, lens);
    this.group.add(this.projector);
    this.owned.push(metal, lathe, lugGeom, lensGeom, lensMat);

    // ---- the light: cone shell, bright core, emitter glow, and a cyan light on the shelf ----
    const emitY = H - 0.02;
    // The cone reaches a little way up into the number and fades out there. With beam=fixed it is
    // built as Home 2's beam (the same for every hologram and day) and settles to the shown one.
    // With beam=full it is this morning's Home 2 beam (its look, its lens and its opening) cut short at
    // FULL_BEAM.topY, the lowest point of everything shown, for every hologram and day; nothing settles.
    const fixed = config.beam === "fixed";
    const home = this.full ? shortBeamTop(homeBeamTop(font, ref), emitY) : fixed ? homeBeamTop(font, ref) : contentTop;
    this.fullTop = this.full ? home : null;
    const coneH = home.y - emitY;
    const topR = home.r;
    if (fixed) {
      // (the axis's top exactly as the shader has it, so Home 2 draws the beam exactly as built)
      this.beamHome = { y: emitY + coneH, r: topR };
      this.beamContent = contentTop;
    }
    const lean = (g: BufferGeometry) => {
      const p = g.getAttribute("position") as BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const h = (p.getY(i) + coneH / 2) / coneH;
        p.setXYZ(i, p.getX(i) + px * (1 - h), p.getY(i) + coneH / 2 + emitY, p.getZ(i) + pz + (L.number.z - pz) * h);
      }
      p.needsUpdate = true;
      g.computeVertexNormals();
    };
    const cone = new CylinderGeometry(topR, 0.14, coneH, 64, 12, true);
    {
      const p = cone.getAttribute("position") as BufferAttribute;
      const a = new Float32Array(p.count * 2);
      for (let i = 0; i < p.count; i++) {
        a[i * 2] = Math.atan2(p.getZ(i), p.getX(i));
        a[i * 2 + 1] = (p.getY(i) + coneH / 2) / coneH;
      }
      cone.setAttribute("aCone", new BufferAttribute(a, 2));
    }
    lean(cone);
    // the beam's axis, lens to top, and its radius there (the show narrows the beam about it)
    const axis = { uAxis0: { value: new Vector3(px, emitY, pz) }, uAxis1: { value: new Vector3(0, emitY + coneH, L.number.z) } };
    const beam = () => ({ uLight: { value: 1 }, uReach: { value: 1 }, uSpread: { value: 1 }, ...axis, ...(fixed ? { uAxis1N: { value: axis.uAxis1.value.clone() }, uTopK: { value: 1 } } : {}) });
    const morph: Record<string, string> = fixed ? { BEAM_MORPH: "1" } : {};
    const coneMat = additive(CONE_FRAG, { uColor: { value: CYAN.clone() }, uTime: this.time, uPeriod: this.period, uStrength: { value: 0.26 }, ...beam(), uR0: { value: 0.14 }, uR1: { value: topR } }, BEAM_VERT, morph);
    const coneMesh = new Mesh(cone, coneMat);
    coneMesh.renderOrder = 2;

    // Three crossed planes through the axis: the bright core seen from any view.
    const coreGeom = new BufferGeometry();
    {
      const seg = 16;
      const planes = 3;
      const pos: number[] = [];
      const attr: number[] = [];
      const idx: number[] = [];
      for (let k = 0; k < planes; k++) {
        const ang = (k * Math.PI) / planes;
        const cx = Math.cos(ang);
        const cz = Math.sin(ang);
        const base = pos.length / 3;
        for (let j = 0; j <= seg; j++) {
          const h = j / seg;
          const half = 0.1 + (0.75 * topR - 0.1) * h;
          for (const u of [-1, 1]) {
            pos.push(u * half * cx, h * coneH - coneH / 2, u * half * cz);
            attr.push(u, h);
          }
        }
        for (let j = 0; j < seg; j++) {
          const a0 = base + j * 2;
          idx.push(a0, a0 + 1, a0 + 2, a0 + 1, a0 + 3, a0 + 2);
        }
      }
      coreGeom.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      coreGeom.setAttribute("aCone", new BufferAttribute(new Float32Array(attr), 2));
      coreGeom.setIndex(idx);
    }
    lean(coreGeom);
    const coreMat = additive(CORE_FRAG, { uColor: { value: HOT.clone().lerp(CYAN, 0.35) }, uTime: this.time, uPeriod: this.period, uStrength: { value: 0.42 }, ...beam(), uR0: { value: 0.1 }, uR1: { value: 0.75 * topR } }, BEAM_VERT, morph);
    this.beamMats.push(coneMat, coreMat);
    const coreMesh = new Mesh(coreGeom, coreMat);
    coreMesh.renderOrder = 2;

    const glowTex = radialTexture();
    const emitter = new Sprite(new SpriteMaterial({ map: glowTex, color: HOT.clone().lerp(CYAN, 0.25), blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
    emitter.scale.set(1.5, 1.1, 1);
    emitter.position.set(px, emitY + 0.12, pz);
    emitter.renderOrder = 3;
    this.emitter = emitter;
    this.emitterColor.copy(emitter.material.color);
    const light = new PointLight(CYAN, 5, 14, 2);
    light.position.set(px, emitY + 1.2, pz + 0.3);
    this.cyanLight = light;
    this.projector.add(coneMesh, coreMesh, emitter, light);
    this.owned.push(cone, coneMat, coreGeom, coreMat, glowTex, emitter.material);

    // the show only: a soft glow on the board round the projector while it moves through the board
    this.ringMat = new MeshBasicMaterial({ map: glowTex, color: CYAN.clone(), transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, toneMapped: false });
    const ringGeom = new PlaneGeometry(2 * R + 1.2, 2 * R + 1.2);
    ringGeom.rotateX(-Math.PI / 2);
    this.ring = new Mesh(ringGeom, this.ringMat);
    this.ring.position.set(px, 0.02, pz);
    this.ring.renderOrder = 1;
    this.ring.visible = false;
    this.group.add(this.ring);
    this.owned.push(this.ringMat, ringGeom);

    // ---- the weather around it (the rain chance and the countdown have their own: drops, a tree) ----
    if (this.content === "rain") {
      // (with the full beam they fall from just under the number to the short beam's top, over its axis there)
      if (!config.noDrops) this.buildDrops(emitY, this.full ? { y: emitY + coneH, r: topR } : contentTop, contentTop.y - 0.55);
    }
    else if (this.content === "count" && config.snow) this.buildSnow();
    else if (this.content !== "count") switch (config.wx) {
      case "clear":
        this.buildSun(false);
        if (this.depthWeather) this.buildClouds("clear");
        break;
      case "partly":
        this.buildSun(true);
        if (this.depthWeather) this.buildClouds("partly");
        break;
      case "cloudy":
        this.buildSky("cloudy");
        if (this.depthWeather) this.buildClouds("cloudy");
        break;
      case "rain":
        // the programme's temperatures on a rain day: the rain chance's quiet rain in depth, not today's streaks (190 Mbit/s)
        if (this.depthWeather) this.buildRainInDepth(null, true);
        else this.buildParticles("rain");
        break;
      case "storm":
        this.buildSky("storm");
        // the programme's temperatures: the rain day's rain in depth; the storm's own light as it was
        if (this.depthWeather) this.buildRainInDepth(null, true);
        else this.buildParticles("storm");
        this.flashes = stormFlashes(config.turnS);
        if (config.bolt) this.buildBolt();
        break;
      case "snow":
        // the programme's temperatures: the countdown's snow in depth, beside the pair (countdownLayout.ts pairSnow)
        if (this.depthWeather) this.buildSnow(pairSnow());
        else this.buildParticles("snow");
        break;
      default:
        this.buildParticles(config.wx);
    }

    // tree=beam: the countdown's light on the shelf (fades with it; nothing at Home 2)
    if (this.treeTurns && this.treePlace && this.slots.length) this.buildShelfLights(this.slots[0]!.y, this.treePlace);
    // the rain chance in the full beam: its number's light on the shelf too (since 17 Dec)
    else if (this.content === "rain" && this.full && this.slots.length) this.buildShelfLights(this.slots[0]!.y, null);
    else if (this.depthWeather && this.slots.length) this.buildShelfLights(this.slots.reduce((a, x) => a + x.y, 0) / this.slots.length, null);
    if (this.full) this.buildDepthTwins();
    this.group.traverse((o) => {
      o.frustumCulled = false;
    });
    this.update(0);
  }

  private buildFace(font: Font, text: string, refInk: number): Face {
    const L = WEATHER_LAYOUT;
    // The digits, then the small degree mark after them, top-aligned (sizes in font units first).
    const digits = text.replace("\u00b0", "");
    const hasDegree = digits !== text;
    const d1 = inkBox(font.generateShapes(digits, 1));
    const g1 = inkBox(font.generateShapes("\u00b0", DEGREE_SCALE));
    const textInk1 = d1.maxX - d1.minX + (hasDegree ? DEGREE_GAP + (g1.maxX - g1.minX) : 0);
    const size = numberFontSize(refInk, textInk1);
    const pieces = [{ text: digits, size, dx: 0, dy: 0 }];
    if (hasDegree) pieces.push({ text: "\u00b0", size: size * DEGREE_SCALE, dx: (d1.maxX + DEGREE_GAP - g1.minX) * size, dy: (d1.maxY - g1.maxY) * size });
    const parts = pieces.map((p) => {
      const g = new TextGeometry(p.text, {
        font,
        size: p.size,
        depth: L.number.depth,
        curveSegments: 10,
        bevelEnabled: true,
        bevelThickness: L.number.bevel,
        bevelSize: 0.03,
        bevelSegments: 3,
      });
      g.translate(p.dx, p.dy, 0);
      return g;
    });
    const geom = parts.length === 1 ? parts[0]! : mergeGeometries(parts, false);
    if (parts.length > 1) for (const g of parts) g.dispose();
    geom.computeBoundingBox();
    const bb = geom.boundingBox!;
    const cx = (bb.min.x + bb.max.x) / 2;
    const cy = (bb.min.y + bb.max.y) / 2;
    geom.translate(-cx, -cy, -bb.min.z);
    const thickness = bb.max.z - bb.min.z;
    const width = bb.max.x - bb.min.x;
    const height = bb.max.y - bb.min.y;
    const digitsWidth = (d1.maxX - d1.minX) * size;
    const material = new ShaderMaterial({
      uniforms: {
        uColor: { value: CYAN.clone() },
        uHot: { value: HOT.clone() },
        uOpacity: { value: 1 },
        uTime: this.time,
        uPeriod: this.period,
        uLine: { value: L.scanLine },
        uScroll: { value: Math.max(1, Math.round((0.25 * this.config.turnS) / L.scanLine)) },
        uBottom: { value: L.number.y - height / 2 },
        uHeight: { value: height },
        uReveal: { value: 1 },
      },
      vertexShader: NUMBER_VERT,
      fragmentShader: NUMBER_FRAG,
      transparent: true,
      toneMapped: false,
    });
    const mesh = new Mesh(geom, material);
    mesh.renderOrder = 4;

    // The soft glow around the digits: their outlines, blurred, on a plane inside the number.
    const outlines = pieces.flatMap((p) => font.generateShapes(p.text, p.size).map((shape) => ({ shape, dx: p.dx - cx, dy: p.dy - cy })));
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const o of outlines) {
      const b = inkBox([o.shape]);
      minX = Math.min(minX, b.minX + o.dx);
      maxX = Math.max(maxX, b.maxX + o.dx);
      minY = Math.min(minY, b.minY + o.dy);
      maxY = Math.max(maxY, b.maxY + o.dy);
    }
    const margin = 0.6;
    const ppc = 48;
    const w = maxX - minX + 2 * margin;
    const h = maxY - minY + 2 * margin;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(w * ppc);
    canvas.height = Math.ceil(h * ppc);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.filter = `blur(${Math.round(0.2 * ppc)}px)`;
    ctx.fillStyle = "#fff";
    for (const { shape, dx, dy } of outlines) {
      ctx.beginPath();
      for (const path of [shape.getPoints(8), ...shape.holes.map((hole) => hole.getPoints(8))]) {
        path.forEach((pt, i) => {
          const x = (pt.x + dx - minX + margin) * ppc;
          const y = (maxY + margin - (pt.y + dy)) * ppc;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
      ctx.fill("evenodd");
    }
    const haloTex = new CanvasTexture(canvas);
    haloTex.colorSpace = SRGBColorSpace;
    const haloGeom = new PlaneGeometry(w, h);
    haloGeom.translate((minX + maxX) / 2, (minY + maxY) / 2, thickness / 2);
    const haloMaterial = new MeshBasicMaterial({ map: haloTex, color: CYAN.clone(), transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false });
    const halo = new Mesh(haloGeom, haloMaterial);
    halo.renderOrder = 5;
    this.owned.push(geom, material, haloTex, haloGeom, haloMaterial);
    return { text, size, width, digitsWidth, height, mesh, halo, material, materials: [material], haloMaterial };
  }

  /** The cast sunlight (clear); with `clouds` (partly) the clouds' shadows drift across it. Three draw calls either way. */
  private buildSun(clouds: boolean): void {
    // The owner, 1 Dec: no visible sun, and the light must make sense. The sun is above and to the
    // left, outside the shelf, shining in through the open top: the left wall's top edge casts a
    // slanted shadow line, the board and the right wall catch the light, the back wall a little
    // (it is nearly edge-on to the light), the left wall none (it faces away).
    // No shafts in the air: the owner, 1 Dec, wants only the light cast on the shelf.
    const at = { x: -2.8, y: 14.8, z: -6.9 };
    const hw = GO_WINDOW.width / 2;
    const top = GO_WINDOW.height + 2.2; // the walls' top (open shelf: height + 0.15 * depth + 1)
    const D = SHELF_DEPTH;
    const lift = 0.03; // in front of each surface, so the light never fights the wall for depth
    const dir = new Vector3(0.38, -0.88, -0.28).normalize();
    const facing = (n: Vector3) => Math.max(0, -n.dot(dir));
    // [surface, cosine to the light, strength]: the right wall's light-coloured covers take less.
    const surfaces: [PlaneGeometry, number, number][] = [
      [new PlaneGeometry(2 * hw, top).translate(0, top / 2, -D + lift), facing(new Vector3(0, 0, 1)), 0.18],
      [new PlaneGeometry(D, top).rotateY(-Math.PI / 2).translate(hw - lift, top / 2, -D / 2), facing(new Vector3(-1, 0, 0)), 0.1],
      [new PlaneGeometry(2 * hw, D).rotateX(-Math.PI / 2).translate(0, lift, -D / 2), facing(new Vector3(0, 1, 0)), 0.12],
    ];
    for (const [g, f, strength] of surfaces) {
      const m = new ShaderMaterial({
        uniforms: {
          uColor: { value: WARM.clone() }, uTime: this.time, uPeriod: this.period, uStrength: { value: strength }, uFacing: { value: f },
          uDir: { value: dir }, uHalfW: { value: hw }, uTop: { value: top },
        },
        vertexShader: WORLD_VERT,
        fragmentShader: SUN_WASH_FRAG,
        defines: clouds ? { CLOUDS: "1" } : {},
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        side: DoubleSide,
        toneMapped: false,
      });
      const mesh = new Mesh(g, m);
      this.group.add(mesh);
      this.weatherObjects.push(mesh);
      this.owned.push(g, m);
      this.weatherParts.push({ uniform: m.uniforms["uStrength"] as { value: number }, full: strength });
    }
    const warm = new PointLight(WARM, 3, 16, 2);
    warm.position.set(at.x + 0.4, at.y - 1.2, at.z + 2.5);
    this.group.add(warm);
    this.weatherObjects.push(warm);
    this.warmLight = warm;
    if (clouds) {
      // the warm light on the cat follows the clouds over the middle of the shelf (4 cm up, 4 cm back)
      const back = (top - 4) / -dir.y;
      this.cloudProbe = { xTop: -back * dir.x, zTop: -4 - back * dir.z };
    }
  }

  /**
   * The sky's light through the open top (cloudy, storm): one mesh over the back wall, both side walls
   * and the board (one draw call), and a directional light from above for the cat and the puck.
   */
  private buildSky(kind: "cloudy" | "storm"): void {
    const hw = GO_WINDOW.width / 2;
    const top = GO_WINDOW.height + 2.2; // the walls' top, as buildSun
    const D = SHELF_DEPTH;
    const lift = 0.03;
    const parts = [
      new PlaneGeometry(2 * hw, top).translate(0, top / 2, -D + lift), // back wall, facing +z
      new PlaneGeometry(D, top).rotateY(Math.PI / 2).translate(-hw + lift, top / 2, -D / 2), // left wall, facing +x
      new PlaneGeometry(D, top).rotateY(-Math.PI / 2).translate(hw - lift, top / 2, -D / 2), // right wall, facing -x
      new PlaneGeometry(2 * hw, D).rotateX(-Math.PI / 2).translate(0, lift, -D / 2), // the board, facing up
    ];
    const g = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    const s = SKY[kind];
    const m = new ShaderMaterial({
      uniforms: {
        uSkyColor: { value: s.skyColor.clone() }, uSky: { value: s.sky }, uFlashColor: { value: FLASH_COLOR.clone() }, uFlash: { value: 0 },
        uDim: { value: s.dim }, uTime: this.time, uPeriod: this.period, uHalfW: { value: hw }, uTop: { value: top }, uDepth: { value: D },
      },
      vertexShader: SKY_VERT,
      fragmentShader: SKY_FRAG,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      // colour + what is there x (1 - alpha): lights and dims in one pass; the canvas's alpha is kept
      blending: CustomBlending,
      blendEquation: AddEquation,
      blendSrc: OneFactor,
      blendDst: OneMinusSrcAlphaFactor,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
    });
    const mesh = new Mesh(g, m);
    mesh.renderOrder = 0; // before the rain, the cone and the number, so they are never dimmed
    this.group.add(mesh);
    this.owned.push(g, m);
    this.skyMat = m;
    this.skyFull = { sky: s.sky, dim: s.dim, flash: s.flash };
    const light = new DirectionalLight(s.lightColor, s.light);
    light.position.set(0.8, 10, -2.5); // from above, a little behind: down through the open top
    this.group.add(light);
    this.weatherObjects.push(mesh, light);
    this.skyLight = light;
    this.skyLightFull = { base: s.light, flash: s.lightFlash };
  }

  /**
   * The storm's visible strike (`bolt=1`): a short branching bolt high at the back, crossed ribbons
   * along each segment so it reads as a glowing 3D line from every view. One draw call, and only
   * while a flash is lit (hidden otherwise).
   */
  private buildBolt(): void {
    const rand = seededRandom(0xb0175);
    const pos: number[] = [];
    const attr: number[] = [];
    const idx: number[] = [];
    const ribbon = (a: Vector3, b: Vector3, halfW: number, bright: number) => {
      const d = b.clone().sub(a).normalize();
      const e1 = new Vector3(0, 0, 1).cross(d);
      if (e1.lengthSq() < 1e-6) e1.set(1, 0, 0);
      e1.normalize();
      const e2 = d.clone().cross(e1).normalize();
      for (let k = 0; k < 3; k++) {
        const ang = (k * Math.PI) / 3;
        const side = e1.clone().multiplyScalar(Math.cos(ang)).addScaledVector(e2, Math.sin(ang)).multiplyScalar(halfW);
        const base = pos.length / 3;
        for (const p of [a, b]) {
          for (const u of [-1, 1]) {
            pos.push(p.x + u * side.x, p.y + u * side.y, p.z + u * side.z);
            attr.push(u, bright);
          }
        }
        idx.push(base, base + 1, base + 3, base, base + 3, base + 2);
      }
    };
    const channel = (start: Vector3, steps: number, step: Vector3, jitter: number, halfW: number, bright: number): Vector3[] => {
      const pts = [start.clone()];
      for (let i = 0; i < steps; i++) {
        const prev = pts[pts.length - 1]!;
        const next = prev.clone().add(step).add(new Vector3((2 * rand() - 1) * jitter, (rand() - 0.5) * 0.4 * Math.abs(step.y), (2 * rand() - 1) * jitter * 0.7));
        ribbon(prev, next, halfW * (1 - (0.35 * i) / steps), bright);
        pts.push(next);
      }
      return pts;
    };
    const B = BOLT;
    const start = new Vector3(B.top.x, B.top.y, B.top.z);
    const step = new Vector3(B.end.x, B.end.y, B.end.z).sub(start).divideScalar(B.steps);
    const main = channel(start, B.steps, step, 0.2, 0.24, 1);
    channel(main[5]!, 7, new Vector3(-0.2, -0.17, 0.02), 0.13, 0.17, 0.6);
    channel(main[10]!, 5, new Vector3(0.19, -0.18, -0.03), 0.12, 0.15, 0.45);
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute("aBolt", new BufferAttribute(new Float32Array(attr), 2));
    g.setIndex(idx);
    const m = additive(BOLT_FRAG, { uColor: { value: new Color(0.3, 0.42, 1.0) }, uCore: { value: new Color(0.92, 0.95, 1.0) }, uFlash: { value: 0 } }, BOLT_VERT);
    const mesh = new Mesh(g, m);
    mesh.renderOrder = 1;
    mesh.visible = false;
    this.group.add(mesh);
    this.owned.push(g, m);
    this.boltMesh = mesh;
    this.boltMat = m;
  }

  private buildParticles(kind: "rain" | "snow" | "storm"): void {
    const P = WEATHER_LAYOUT.particles;
    const span = P.top - P.bottom;
    const storm = kind === "storm";
    const rain = kind !== "snow"; // the storm's rain is rain too, heavier
    const count = storm ? STORM_RAIN.count : rain ? 110 : 85;
    const rand = seededRandom(storm ? 0x5eed03 : rain ? 0x5eed01 : 0x5eed02);
    // a slanting drop travels slant x span sideways; start it far enough from the walls to stay inside
    const slant = storm ? STORM_RAIN.slant : 0;
    const xRange = P.x - (slant * span) / 2;
    const pos = new Float32Array(count * 4 * 3);
    const corner = new Float32Array(count * 4 * 2);
    const seed = new Float32Array(count * 4 * 4);
    const drift = new Float32Array(count * 4 * 3);
    const size = new Float32Array(count * 4 * 2);
    const idx: number[] = [];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    for (let i = 0; i < count; i++) {
      const x = (rand() * 2 - 1) * xRange;
      const z = P.zNear + ((storm ? STORM_RAIN.zFar : P.zFar) - P.zNear) * rand();
      const y0 = rand();
      const speed = storm ? 30 + 12 * rand() : rain ? 22 + 8 * rand() : 0.8 + 1.0 * rand();
      const falls = fallsPerPeriod(speed, span, this.config.turnS);
      const amp = rain ? 0 : 0.15 + 0.3 * rand();
      const cycles = rain ? 0 : 1 + Math.floor(rand() * 3);
      const ph = rand() * Math.PI * 2;
      const sx = storm ? 0.02 : rain ? 0.018 : 0.05 + 0.04 * rand();
      const sy = storm ? 0.45 + 0.3 * rand() : rain ? 0.32 + 0.22 * rand() : sx;
      for (let c = 0; c < 4; c++) {
        const v = i * 4 + c;
        pos.set([x, 0, z], v * 3);
        corner.set(corners[c]!, v * 2);
        seed.set([x, y0, z, falls], v * 4);
        drift.set([amp, cycles, ph], v * 3);
        size.set([sx, sy], v * 2);
      }
      const b = i * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("aCorner", new BufferAttribute(corner, 2));
    g.setAttribute("aSeed", new BufferAttribute(seed, 4));
    g.setAttribute("aDrift", new BufferAttribute(drift, 3));
    g.setAttribute("aSize", new BufferAttribute(size, 2));
    g.setIndex(idx);
    const opacity = storm ? STORM_RAIN.opacity : rain ? 0.42 : 0.6;
    const m = additive(
      PARTICLE_FRAG,
      {
        uColor: { value: storm ? STORM_RAIN.color.clone() : rain ? new Color(0x9fd4ff) : new Color(0xeef6ff) },
        uOpacity: { value: opacity },
        uTime: this.time,
        uPeriod: this.period,
        uTop: { value: P.top },
        uSpan: { value: span },
        ...(storm ? { uSlant: { value: slant } } : {}),
      },
      PARTICLE_VERT,
      storm ? { SLANT: "1" } : rain ? {} : { SNOW: "1" },
    );
    const mesh = new Mesh(g, m);
    mesh.renderOrder = 1;
    this.group.add(mesh);
    this.owned.push(g, m);
    // the storm's rain shows only in the flashes (updateSky); rain and snow only fade with the show
    if (storm) this.stormRain = { uniform: m.uniforms["uOpacity"] as { value: number }, full: opacity, mesh };
    else {
      this.weatherParts.push({ uniform: m.uniforms["uOpacity"] as { value: number }, full: opacity });
      this.weatherObjects.push(mesh);
    }
  }

  // ---- hologram v2: the stacked faces, the rain chance's drops, the countdown's tree ----

  /**
   * One number laid out at font size 1 and sized: its digits, then a degree mark (top-aligned, as
   * today's) or a percent sign (smaller, on the baseline), with an arrow before it if asked. The
   * anchor is the middle of the whole ink across and of the digits' ink up and down.
   */
  private planSlot(font: Font, digits: string, mark: "°" | "%" | "", arrow: "up" | "down" | null, share: number, refInk: number, sizeCap = Infinity): SlotPlan {
    const d1 = inkBox(font.generateShapes(digits, 1));
    const dh1 = d1.maxY - d1.minY;
    let left1 = d1.minX;
    let right1 = d1.maxX;
    const t1: { text: string; scale: number; dx: number; dy: number }[] = [{ text: digits, scale: 1, dx: 0, dy: 0 }];
    if (mark === "°") {
      const g1 = inkBox(font.generateShapes("°", DEGREE_SCALE));
      const dx = d1.maxX + DEGREE_GAP - g1.minX;
      t1.push({ text: "°", scale: DEGREE_SCALE, dx, dy: d1.maxY - g1.maxY });
      right1 = dx + g1.maxX;
    } else if (mark === "%") {
      const p1 = inkBox(font.generateShapes("%", PERCENT_SCALE));
      const dx = d1.maxX + PERCENT_GAP - p1.minX;
      t1.push({ text: "%", scale: PERCENT_SCALE, dx, dy: d1.minY - p1.minY });
      right1 = dx + p1.maxX;
    }
    let arrow1: [number, number][] | null = null;
    if (arrow) {
      const ah = PAIR.arrowH * dh1;
      const aw = PAIR.arrowW * ah;
      const cx = d1.minX - PAIR.arrowGap - aw / 2;
      const cy = (d1.minY + d1.maxY) / 2;
      arrow1 = arrowOutline(arrow === "up", ah, aw).map(([x, y]) => [x + cx, y + cy] as [number, number]);
      left1 = cx - aw / 2;
    }
    const size = Math.min(sizeCap, slotFontSize(share, refInk, right1 - left1, PAIR.maxWidth));
    const ax = (left1 + right1) / 2;
    const ay = (d1.minY + d1.maxY) / 2;
    return {
      texts: t1.map((t) => ({ text: t.text, size: t.scale * size, dx: (t.dx - ax) * size, dy: (t.dy - ay) * size })),
      arrow: arrow1 ? arrow1.map(([x, y]) => [(x - ax) * size, (y - ay) * size] as [number, number]) : null,
      left: (left1 - ax) * size,
      right: (right1 - ax) * size,
      digitsWidth: (d1.maxX - d1.minX) * size,
      height: dh1 * size,
      size,
    };
  }

  /** The face's number material (today's look; `flat` for the line, without scan lines). */
  private numberMaterial(color: Color, hot: Color, bottom: number, height: number, flat = false, side: number | null = null): ShaderMaterial {
    const m = new ShaderMaterial({
      uniforms: {
        ...(side !== null ? { uSide: { value: side }, uCentre: this.sideU.uCentre, uFaceN: this.sideU.uFaceN } : {}),
        uColor: { value: color.clone() },
        uHot: { value: hot.clone() },
        uOpacity: { value: 1 },
        uTime: this.time,
        uPeriod: this.period,
        uLine: { value: WEATHER_LAYOUT.scanLine },
        uScroll: { value: Math.max(1, Math.round((0.25 * this.config.turnS) / WEATHER_LAYOUT.scanLine)) },
        uBottom: { value: bottom },
        uHeight: { value: height },
        uReveal: { value: 1 },
      },
      vertexShader: NUMBER_VERT,
      fragmentShader: NUMBER_FRAG,
      defines: { ...(flat ? { FLAT: "1" } : {}), ...(side !== null ? { SIDED: "1" } : {}) },
      transparent: true,
      toneMapped: false,
    });
    this.owned.push(m);
    return m;
  }

  /**
   * A MeshBasicMaterial drawn only from one side of the solid number, decided per view as SIDED in
   * NUMBER_FRAG (the halo behind the digits goes with its text, so it does not jump either).
   */
  private sidedBasic(material: MeshBasicMaterial, side: number): void {
    const u = { uSide: { value: side }, uCentre: this.sideU.uCentre, uFaceN: this.sideU.uFaceN };
    material.userData["sided"] = u;
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, u);
      shader.fragmentShader = shader.fragmentShader.replace(
        "void main() {",
        "uniform float uSide;\nuniform vec3 uCentre;\nuniform vec3 uFaceN;\nvoid main() {\n  float sideD = dot(cameraPosition - uCentre, uFaceN);\n  if (uSide > 0.5 ? sideD < 0.0 : (uSide < -0.5 ? sideD >= 0.0 : false)) discard;",
      );
    };
    material.customProgramCacheKey = () => "weather-sided-basic";
  }

  /**
   * A stacked face (hologram v2), front cap toward +z, z 0..thickness, in shelf heights: the pair
   * (`pair`), the rain chance (`part=rain`) or the countdown (`count`). Returns the face and where the
   * beam reaches into it (a little way up into its lowest number, or the countdown tree below it).
   */
  private buildStack(font: Font, ref: { minX: number; maxX: number; minY: number; maxY: number }, side: number | null = null): { face: Face; top: BeamTop } {
    const c = this.config;
    const L = WEATHER_LAYOUT;
    const refInk = ref.maxX - ref.minX;
    const refH1 = ref.maxY - ref.minY;
    const thickness = L.number.depth + 2 * L.number.bevel;
    // the solid number (side given): its text fills -thickness/2..+thickness/2 about the turning axis;
    // otherwise (the rain chance) 0..thickness, as before
    const z0 = side !== null ? L.number.bevel - thickness / 2 : L.number.bevel;
    const zMid = side !== null ? 0 : thickness / 2;
    type Placed = { plan: SlotPlan; x: number; y: number; color: Color; hot: Color };
    const placed: Placed[] = [];
    let line: { y: number; w: number } | null = null;
    let tree: { x: number; base: number; h: number; z: number } | null = null;
    if (c.pair) {
      const P = PAIR[c.pair];
      const arrows = c.mark === "arrows";
      const hiDigits = temperatureText(c.hi);
      const loDigits = temperatureText(c.lo ?? c.hi);
      let hi = this.planSlot(font, hiDigits, "°", arrows ? "up" : null, P.hi, refInk);
      let lo = this.planSlot(font, loDigits, "°", arrows ? "down" : null, P.lo, refInk, hi.size);
      if (P.hi === P.lo && lo.size !== hi.size) {
        // the same size for both: the smaller of the two
        const cap = Math.min(hi.size, lo.size);
        hi = this.planSlot(font, hiDigits, "°", arrows ? "up" : null, P.hi, refInk, cap);
        lo = this.planSlot(font, loDigits, "°", arrows ? "down" : null, P.lo, refInk, cap);
      }
      const unit = (TWO_DIGIT_SHARE_CM / refInk) * refH1; // a two-digit number's height at share 1
      const ys = pairSlotsY(c.pair, P.hi * unit, P.lo * unit);
      const tint = c.mark === "tint";
      const hiColor = tint ? CYAN.clone().lerp(WARM_TINT, PAIR.tintHi) : CYAN;
      const loColor = tint ? CYAN.clone().lerp(COOL_TINT, PAIR.tintLo) : CYAN;
      placed.push({ plan: hi, x: 0, y: ys.hiY, color: hiColor, hot: tint ? HOT.clone().lerp(WARM_TINT, 0.2) : HOT });
      placed.push({ plan: lo, x: 0, y: ys.loY, color: loColor, hot: tint ? HOT.clone().lerp(COOL_TINT, 0.2) : HOT });
      if (P.line) line = { y: ys.lineY, w: Math.max(hi.digitsWidth, lo.digitsWidth) + 2 * PAIR.lineOver };
    } else if (c.part === "rain") {
      // (with the short full beam the number's top is level with the pair's, so the drops have a longer fall to the beam's top)
      const plan = this.planSlot(font, String(Math.round(c.rain ?? 0)), "%", null, 1, refInk);
      const unit = (TWO_DIGIT_SHARE_CM / refInk) * refH1;
      const y = this.full ? pairSlotsY("A", PAIR.A.hi * unit, PAIR.A.lo * unit).top - plan.height / 2 : L.number.y;
      placed.push({ plan, x: 0, y, color: CYAN, hot: HOT });
    } else {
      // the countdown: the days as one big number, as today's, and a small tree
      const place = c.tree;
      const plan = this.planSlot(font, String(c.count ?? 0), "", null, place === "side" ? COUNT.sideShare : place === "beam" ? TREE_IN_BEAM.numberShare : 1, refInk);
      if (place === "side") {
        placed.push({ plan, x: COUNT.sideX, y: L.number.y, color: CYAN, hot: HOT });
        tree = { x: COUNT.sideTreeX, base: L.number.y - COUNT.sideTreeH / 2 - 0.15, h: COUNT.sideTreeH, z: L.number.z + thickness / 2 };
      } else if (place === "below") {
        placed.push({ plan, x: 0, y: COUNT.belowY, color: CYAN, hot: HOT });
        tree = { x: 0, base: COUNT.belowTreeBase, h: COUNT.belowTreeH, z: L.number.z + thickness / 2 };
      } else if (place === "beam") {
        // the tree standing on the short full beam's top, on its axis (at the number's depth there); the
        // number over it, a little smaller, its top level with the pair's top (the big temperature's)
        const unit = (TWO_DIGIT_SHARE_CM / refInk) * refH1;
        const pairTop = pairSlotsY("A", PAIR.A.hi * unit, PAIR.A.lo * unit).top;
        placed.push({ plan, x: 0, y: pairTop - plan.height / 2, color: CYAN, hot: HOT });
        const at = this.beamAxisAt(FULL_BEAM.topY);
        tree = { x: at.x, base: FULL_BEAM.topY, h: TREE_IN_BEAM.treeH, z: at.z };
      } else {
        placed.push({ plan, x: 0, y: L.number.y, color: CYAN, hot: HOT });
        if (place === "front") tree = { x: 0, base: COUNT.frontTreeBase, h: COUNT.frontTreeH, z: COUNT.frontTreeZ };
      }
    }
    // the reveal and the bright band sweep the whole stack (in shelf heights: the number group sits at y 0)
    const bevel = 0.03;
    let bottom = Math.min(...placed.map((p) => p.y - p.plan.height / 2)) - bevel;
    let top = Math.max(...placed.map((p) => p.y + p.plan.height / 2)) + bevel;
    // (a tree in front of the beam or in it has its own sweep; the number's look stays today's)
    const ownSweep = c.tree === "front" || c.tree === "beam";
    if (tree && !ownSweep) {
      bottom = Math.min(bottom, tree.base);
      top = Math.max(top, tree.base + tree.h);
    }
    const height = top - bottom;
    const group = new Group();
    const materials: ShaderMaterial[] = [];
    const outlines: { shape: Shape; dx: number; dy: number; color: Color }[] = [];
    const opts = { depth: L.number.depth, curveSegments: 10, bevelEnabled: true, bevelThickness: L.number.bevel, bevelSize: 0.03, bevelSegments: 3 };
    for (const p of placed) {
      const parts: BufferGeometry[] = [];
      for (const t of p.plan.texts) {
        const g = new TextGeometry(t.text, { font, size: t.size, ...opts });
        g.translate(p.x + t.dx, p.y + t.dy, z0);
        parts.push(g);
        for (const shape of font.generateShapes(t.text, t.size)) outlines.push({ shape, dx: p.x + t.dx, dy: p.y + t.dy, color: p.color });
      }
      if (p.plan.arrow) {
        const shape = new ShapePath(p.plan.arrow.map(([x, y]) => new Vector2(x, y)));
        const g = new ExtrudeGeometry(shape, opts);
        g.translate(p.x, p.y, z0);
        parts.push(g);
        outlines.push({ shape, dx: p.x, dy: p.y, color: p.color });
      }
      const geom = parts.length === 1 ? parts[0]! : mergeGeometries(parts, false);
      if (parts.length > 1) for (const g of parts) g.dispose();
      const material = this.numberMaterial(p.color, p.hot, bottom, height, false, side);
      const mesh = new Mesh(geom, material);
      mesh.renderOrder = 4;
      group.add(mesh);
      materials.push(material);
      this.owned.push(geom);
    }
    if (line) {
      const g = new BoxGeometry(line.w, PAIR.lineT, PAIR.lineDepth);
      g.translate(0, line.y, zMid);
      const m = this.numberMaterial(HOT.clone().lerp(CYAN, 0.45), HOT, bottom, height, true, side);
      const mesh = new Mesh(g, m);
      mesh.renderOrder = 4;
      group.add(mesh);
      materials.push(m);
      this.owned.push(g);
      const s = new ShapePath([new Vector2(-line.w / 2, -PAIR.lineT / 2), new Vector2(line.w / 2, -PAIR.lineT / 2), new Vector2(line.w / 2, PAIR.lineT / 2), new Vector2(-line.w / 2, PAIR.lineT / 2)]);
      outlines.push({ shape: s, dx: 0, dy: line.y, color: CYAN });
    }
    // the tree scans in with the number, over its own height (in front of the beam it is far below the number)
    if (tree && !this.treeGroup) this.buildTree(tree, ownSweep ? tree.base - 0.05 : bottom, ownSweep ? 1.1 * tree.h + 0.1 : height);
    const halo = this.buildHalo(outlines, 2 * zMid);
    if (side !== null) this.sidedBasic(halo.material, side);
    const widths = placed.map((p) => p.plan.right - p.plan.left);
    const lowest = placed.reduce((a, b) => (b.y < a.y ? b : a));
    // the beam reaches a little way up into the lowest number (today's 0.3 of its height), or into the tree below the number
    const beamTop: BeamTop = tree && c.tree === "below"
      ? { y: tree.base + 0.3 * tree.h, r: 0.42 * 2 * COUNT.treeR * (tree.h / COUNT.belowTreeH) }
      : { y: lowest.y - lowest.plan.height / 2 + 0.3 * lowest.plan.height, r: 0.42 * (lowest.plan.right - lowest.plan.left + 0.06) };
    this.slots = placed.map((p) => ({ x: p.x, y: p.y, left: p.x + p.plan.left, right: p.x + p.plan.right, size: p.plan.size, height: p.plan.height }));
    const text = c.pair ? `${temperatureText(c.hi)}°/${temperatureText(c.lo ?? c.hi)}°` : c.part === "rain" ? rainText(c.rain ?? 0) : String(c.count ?? 0);
    return {
      face: { text, size: placed[0]!.plan.size, width: Math.max(...widths), digitsWidth: Math.max(...placed.map((p) => p.plan.digitsWidth)), height, mesh: group, halo: halo.mesh, material: materials[0]!, materials, haloMaterial: halo.material },
      top: beamTop,
    };
  }

  /** The soft glow round a stacked face: its outlines, blurred, each in its number's colour, on a plane inside the face. */
  private buildHalo(outlines: { shape: Shape; dx: number; dy: number; color: Color }[], thickness: number): { mesh: Mesh; material: MeshBasicMaterial } {
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const o of outlines) {
      const b = inkBox([o.shape]);
      minX = Math.min(minX, b.minX + o.dx);
      maxX = Math.max(maxX, b.maxX + o.dx);
      minY = Math.min(minY, b.minY + o.dy);
      maxY = Math.max(maxY, b.maxY + o.dy);
    }
    const margin = 0.6;
    const ppc = 48;
    const w = maxX - minX + 2 * margin;
    const h = maxY - minY + 2 * margin;
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(w * ppc);
    canvas.height = Math.ceil(h * ppc);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#000";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.filter = `blur(${Math.round(0.2 * ppc)}px)`;
    for (const { shape, dx, dy, color } of outlines) {
      ctx.fillStyle = color.getStyle();
      ctx.beginPath();
      for (const path of [shape.getPoints(8), ...shape.holes.map((hole) => hole.getPoints(8))]) {
        path.forEach((pt, i) => {
          const x = (pt.x + dx - minX + margin) * ppc;
          const y = (maxY + margin - (pt.y + dy)) * ppc;
          if (i === 0) ctx.moveTo(x, y);
          else ctx.lineTo(x, y);
        });
        ctx.closePath();
      }
      ctx.fill("evenodd");
    }
    const tex = new CanvasTexture(canvas);
    tex.colorSpace = SRGBColorSpace;
    const geom = new PlaneGeometry(w, h);
    geom.translate((minX + maxX) / 2, (minY + maxY) / 2, thickness / 2);
    const material = new MeshBasicMaterial({ map: tex, color: 0xffffff, transparent: true, opacity: 0.75, blending: AdditiveBlending, depthWrite: false, side: DoubleSide, toneMapped: false });
    const mesh = new Mesh(geom, material);
    // drawn before the number (4) and its depth copies (3.5): its plane runs through the middle of the
    // solid, so drawn after it, it lit the half of each side wall behind that plane and left a bright
    // line where it met the wall, two shades like two thin numbers back to back (the owner, 17 Dec: "the 8
    // kind of looks like it's doubled"). Now the number's own surfaces cover it; it glows round the outline.
    mesh.renderOrder = 3.4;
    this.owned.push(tex, geom, material);
    return { mesh, material };
  }

  /**
   * The rain chance's drops (part=rain): DROPS.count teardrops falling slowly inside the light, one
   * draw call. `top` is the beam's top they follow, `yTop` where they start. With beam=full they fall
   * above the short beam, in a column over its top (its radius there, less deep: FULL_BEAM.dropsDepthK).
   */
  private buildDrops(emitY: number, top: BeamTop, yTop: number): void {
    if (this.full) {
      this.buildRainInDepth({ top, yTop }, false);
      return;
    }
    const full = this.full;
    const drops = rainDrops(this.config.turnS);
    const h = DROPS.sizeCm;
    const w = 0.62 * h;
    // a teardrop, point up: x = sin(t) sin(t / 2), y = cos(t), t from the point (0) to the round bottom (pi)
    const profile: Vector2[] = [];
    for (let i = 12; i >= 0; i--) {
      const t = (Math.PI * i) / 12;
      profile.push(new Vector2((w / 2 / 0.77) * Math.sin(t) * Math.sin(t / 2), (h / 2) * Math.cos(t)));
    }
    const one = new LatheGeometry(profile, 18);
    const parts: BufferGeometry[] = [];
    for (const d of drops) {
      const g = one.clone();
      const n = g.getAttribute("position").count;
      const a = new Float32Array(n * 4);
      for (let i = 0; i < n; i++) a.set([d.across * Math.cos(d.angle), d.across * Math.sin(d.angle), d.phase, d.falls], i * 4);
      g.setAttribute("aDrop", new BufferAttribute(a, 4));
      parts.push(g);
    }
    const geom = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    one.dispose();
    const L = WEATHER_LAYOUT;
    const material = new ShaderMaterial({
      uniforms: {
        uColor: { value: CYAN.clone() },
        uHot: { value: HOT.clone() },
        uOpacity: { value: 1 },
        uTime: this.time,
        uPeriod: this.period,
        uLine: { value: L.scanLine },
        uScroll: { value: Math.max(1, Math.round((0.25 * this.config.turnS) / L.scanLine)) },
        uA0: { value: new Vector3(this.puckAt.x, emitY, this.puckAt.z) },
        uA1: { value: new Vector3(0, top.y, L.number.z) },
        uR0: { value: 0.14 },
        uR1: { value: top.r },
        // from just under the number to just above the lens (full: gone, faded, as their tips reach the short beam's top)
        uYTop: { value: yTop },
        uYBot: { value: full ? FULL_BEAM.topY + h / 2 : emitY + 0.9 },
        ...(full ? { uDepthK: { value: FULL_BEAM.dropsDepthK } } : {}),
      },
      vertexShader: DROP_VERT,
      fragmentShader: DROP_FRAG,
      defines: full ? { BEAM_FULL: "1" } : {},
      transparent: true,
      depthWrite: false,
      blending: AdditiveBlending,
      toneMapped: false,
    });
    const mesh = new Mesh(geom, material);
    mesh.renderOrder = 3;
    this.group.add(mesh);
    this.owned.push(geom, material);
    this.drops = { mesh, uniform: material.uniforms["uOpacity"] as { value: number } };
  }

  /**
   * The countdown's snow (snow=1; countdownLayout.ts): three layers in one draw call, the large soft
   * flakes in front, the crystals round the number, the small dark ones behind. They fade with the
   * number (updateV2).
   */
  private buildSnow(flakes: Flake[] = countdownSnow3(this.config.snowDepth)): void {
    this.snowFlakes = flakes;
    const n = flakes.length;
    const pos = new Float32Array(n * 4 * 3);
    const corner = new Float32Array(n * 4 * 2);
    const flake = new Float32Array(n * 4 * 4);
    const sway = new Float32Array(n * 4 * 4);
    const fall = new Float32Array(n * 4 * 4);
    const fade = new Float32Array(n * 4 * 4);
    const look = new Float32Array(n * 4 * 2);
    const color = new Float32Array(n * 4 * 3);
    const motion = new Float32Array(n * 4 * 4);
    const idx: number[] = [];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    // the hologram's pale light (round the number and in front), and a dark blue-grey far behind
    const pale = HOT.clone().lerp(CYAN, 0.3);
    const dark = new Color(0.42, 0.52, 0.72);
    flakes.forEach((f, i) => {
      const c3 = (f.tint === "pale" ? pale : dark).clone().multiplyScalar(f.light);
      for (let c = 0; c < 4; c++) {
        const v = i * 4 + c;
        pos.set([f.x, f.yTop, f.z], v * 3);
        corner.set(corners[c]!, v * 2);
        flake.set([f.x, f.z, f.phase, f.falls], v * 4);
        sway.set([f.amp, f.cycles, f.swayPhase, f.radius], v * 4);
        fall.set([f.yTop, f.yBot, f.yLo, f.yHi], v * 4);
        fade.set([f.fadeIn, f.fadeOut, f.edgeFade, f.spin], v * 4);
        look.set([f.soft, f.glow], v * 2);
        color.set([c3.r, c3.g, c3.b], v * 3);
        motion.set([f.tumble, f.tumblePhase, f.spinTurns, f.catchLight], v * 4);
      }
      const b = i * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("aCorner", new BufferAttribute(corner, 2));
    g.setAttribute("aFlake", new BufferAttribute(flake, 4));
    g.setAttribute("aSway", new BufferAttribute(sway, 4));
    g.setAttribute("aFall", new BufferAttribute(fall, 4));
    g.setAttribute("aFade", new BufferAttribute(fade, 4));
    g.setAttribute("aLook", new BufferAttribute(look, 2));
    g.setAttribute("aColor", new BufferAttribute(color, 3));
    g.setAttribute("aMotion", new BufferAttribute(motion, 4));
    g.setIndex(idx);
    // the number's middle (the light the flakes behind catch)
    const numberAt = new Vector3(0, this.slots.length ? this.slots.reduce((a, x) => a + x.y, 0) / this.slots.length : WEATHER_LAYOUT.number.y, WEATHER_LAYOUT.number.z);
    const nc = SHELF_LIGHT.number.color;
    const m = additive(
      SNOW_FRAG,
      {
        uOpacity: { value: 1 }, uTime: this.time, uPeriod: this.period,
        uLightPos: { value: numberAt }, uCatchColor: { value: new Color(nc[0]!, nc[1]!, nc[2]!) }, uCatchStrength: { value: SNOW_CATCH.strength }, uCatchReach: { value: SNOW_CATCH.reach },
      },
      SNOW_VERT,
    );
    const mesh = new Mesh(g, m);
    mesh.renderOrder = 6;
    this.group.add(mesh);
    this.owned.push(g, m);
    this.snow = { mesh, uniform: m.uniforms["uOpacity"] as { value: number } };
  }

  /**
   * The rain chance in depth (part=rain with beam=full; rainLayout.ts): the beam's six drops where
   * they were and the few in front as solid teardrops in one draw call, and the quiet rain behind in
   * one more. `top` is the short beam's top (the drops' column), `yTop` where the beam's drops start.
   */
  private buildRainInDepth(beam: { top: BeamTop; yTop: number } | null, low: boolean): void {
    const L = WEATHER_LAYOUT;
    const h = DROPS.sizeCm;
    const w = 0.62 * h;
    // a teardrop, point up, as before
    const profile: Vector2[] = [];
    for (let i = 12; i >= 0; i--) {
      const t = (Math.PI * i) / 12;
      profile.push(new Vector2((w / 2 / 0.77) * Math.sin(t) * Math.sin(t / 2), (h / 2) * Math.cos(t)));
    }
    const one = new LatheGeometry(profile, 18);
    one.deleteAttribute("uv");
    type P = { x: number; z: number; yTop: number; yBot: number; phase: number; falls: number; fadeIn: number; fadeOut: number; yLo: number; yHi: number; edgeFade: number; opacity: number; scale: number };
    const paths: P[] = [];
    // the beam's six, as they were: over the short beam's top, its radius there, less deep (FULL_BEAM.dropsDepthK)
    if (beam) for (const d of rainDrops(this.config.turnS)) {
      const { top, yTop } = beam;
      paths.push({
        x: top.r * d.across * Math.cos(d.angle), z: L.number.z + top.r * FULL_BEAM.dropsDepthK * d.across * Math.sin(d.angle),
        yTop, yBot: FULL_BEAM.topY + h / 2, phase: d.phase, falls: d.falls, fadeIn: 0.12, fadeOut: 0.2, yLo: -99, yHi: 99, edgeFade: 1, opacity: 1, scale: 1,
      });
    }
    const depth = rainInDepth(h, low);
    this.rainCounts = { beam: paths.length, front: depth.filter((x) => x.layer === "front").length, behind: depth.filter((x) => x.layer === "back").length };
    for (const d of depth.filter((x) => x.layer === "front")) {
      paths.push({ x: d.x, z: d.z, yTop: d.yTop, yBot: d.yBot, phase: d.phase, falls: d.falls, fadeIn: d.fadeIn, fadeOut: d.fadeOut, yLo: d.yLo, yHi: d.yHi, edgeFade: d.edgeFade, opacity: d.light, scale: d.scale });
    }
    const parts: BufferGeometry[] = [];
    for (const p of paths) {
      const g = one.clone();
      const n = g.getAttribute("position").count;
      const path = new Float32Array(n * 4), fall = new Float32Array(n * 4), win = new Float32Array(n * 4), sc = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        path.set([p.x, p.z, p.yTop, p.yBot], i * 4);
        fall.set([p.phase, p.falls, p.fadeIn, p.fadeOut], i * 4);
        win.set([p.yLo, p.yHi, p.edgeFade, p.opacity], i * 4);
        sc[i] = p.scale;
      }
      g.setAttribute("aPath", new BufferAttribute(path, 4));
      g.setAttribute("aFall", new BufferAttribute(fall, 4));
      g.setAttribute("aWin", new BufferAttribute(win, 4));
      g.setAttribute("aScale", new BufferAttribute(sc, 1));
      parts.push(g);
    }
    const geom = mergeGeometries(parts, false);
    for (const g of parts) g.dispose();
    one.dispose();
    const material = new ShaderMaterial({
      uniforms: {
        uColor: { value: CYAN.clone() },
        uHot: { value: HOT.clone() },
        uOpacity: { value: 1 },
        uTime: this.time,
        uPeriod: this.period,
        uLine: { value: L.scanLine },
        uScroll: { value: Math.max(1, Math.round((0.25 * this.config.turnS) / L.scanLine)) },
        uLightDir: { value: new Vector3(-0.45, 0.75, 0.5).normalize() },
      },
      vertexShader: DROP3_VERT,
      fragmentShader: DROP3_FRAG,
      transparent: true,
      toneMapped: false,
    });
    const mesh = new Mesh(geom, material);
    mesh.renderOrder = 3;
    this.group.add(mesh);
    this.owned.push(geom, material);
    this.drops = { mesh, uniform: material.uniforms["uOpacity"] as { value: number } };

    // the quiet rain behind: one draw call
    const back = depth.filter((x) => x.layer === "back");
    const n = back.length;
    const pos = new Float32Array(n * 4 * 3), corner = new Float32Array(n * 4 * 2), path = new Float32Array(n * 4 * 4), fall = new Float32Array(n * 4 * 4);
    const size = new Float32Array(n * 4 * 2), color = new Float32Array(n * 4 * 3), catchL = new Float32Array(n * 4);
    const idx: number[] = [];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    const dim = new Color(0.5, 0.62, 0.82);
    back.forEach((d, i) => {
      const c = dim.clone().multiplyScalar(d.light);
      for (let k = 0; k < 4; k++) {
        const v = i * 4 + k;
        pos.set([d.x, d.yTop, d.z], v * 3);
        corner.set(corners[k]!, v * 2);
        path.set([d.x, d.z, d.yTop, d.yBot], v * 4);
        fall.set([d.phase, d.falls, d.fadeIn, d.fadeOut], v * 4);
        size.set([d.width, d.length], v * 2);
        color.set([c.r, c.g, c.b], v * 3);
        catchL[v] = d.catchLight;
      }
      const b = i * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("aCorner", new BufferAttribute(corner, 2));
    g.setAttribute("aPath", new BufferAttribute(path, 4));
    g.setAttribute("aFall", new BufferAttribute(fall, 4));
    g.setAttribute("aSize", new BufferAttribute(size, 2));
    g.setAttribute("aColor", new BufferAttribute(color, 3));
    g.setAttribute("aCatch", new BufferAttribute(catchL, 1));
    g.setIndex(idx);
    const nc = SHELF_LIGHT.number.color;
    const m = additive(
      RAIN_BACK_FRAG,
      {
        uOpacity: { value: 1 }, uTime: this.time, uPeriod: this.period,
        uLightPos: { value: new Vector3(0, this.slots.length ? this.slots.reduce((a, x) => a + x.y, 0) / this.slots.length : L.number.y, L.number.z) },
        uCatchColor: { value: new Color(nc[0]!, nc[1]!, nc[2]!) }, uCatchStrength: { value: SNOW_CATCH.strength }, uCatchReach: { value: SNOW_CATCH.reach },
      },
      RAIN_BACK_VERT,
    );
    const backMesh = new Mesh(g, m);
    backMesh.renderOrder = 1;
    this.group.add(backMesh);
    this.owned.push(g, m);
    this.rainBehind = { mesh: backMesh, uniform: m.uniforms["uOpacity"] as { value: number } };
  }

  /**
   * The temperatures' sky in layers (cloudLayout.ts): one small soft cloud in front above the high
   * number at the left, two far back high up, drifting slowly; one draw call, fading with the weather.
   */
  private buildClouds(kind: CloudKind): void {
    const clouds = cloudsFor(kind);
    this.clouds = { kind, front: clouds.filter((c) => c.layer === "front").length, back: clouds.filter((c) => c.layer === "back").length };
    const puffs = clouds.flatMap((c) => c.puffs.map((p, i) => ({ c, p, i })));
    const n = puffs.length;
    const pos = new Float32Array(n * 4 * 3), corner = new Float32Array(n * 4 * 2), cloud = new Float32Array(n * 4 * 4), drift = new Float32Array(n * 4 * 3), puff = new Float32Array(n * 4 * 4);
    const idx: number[] = [];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
    puffs.forEach(({ c, p, i }, q) => {
      for (let k = 0; k < 4; k++) {
        const v = q * 4 + k;
        pos.set([c.x, c.y, c.z], v * 3);
        corner.set(corners[k]!, v * 2);
        cloud.set([c.x, c.y, c.z, c.light], v * 4);
        drift.set([c.amp, c.cycles, c.phase], v * 3);
        puff.set([p[0]!, p[1]!, p[2]!, i], v * 4);
      }
      const b = q * 4;
      idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    });
    const g = new BufferGeometry();
    g.setAttribute("position", new BufferAttribute(pos, 3));
    g.setAttribute("aCorner", new BufferAttribute(corner, 2));
    g.setAttribute("aCloud", new BufferAttribute(cloud, 4));
    g.setAttribute("aDrift", new BufferAttribute(drift, 3));
    g.setAttribute("aPuff", new BufferAttribute(puff, 4));
    g.setIndex(idx);
    // lit from above: a clear day's whiter and brighter (over the sun-warmed wall), a cloudy day's greyer
    const white = kind !== "cloudy";
    const bright = white ? CLOUD_CLEAR_LIGHT : 1;
    const top = white ? new Color(1.0, 0.96, 0.88).multiplyScalar(bright) : new Color(0.78, 0.83, 0.9);
    const bottom = white ? new Color(0.62, 0.62, 0.68).multiplyScalar(bright) : new Color(0.42, 0.47, 0.56);
    const m = new ShaderMaterial({
      uniforms: { uOpacity: { value: 1 }, uTime: this.time, uPeriod: this.period, uTop: { value: top }, uBottom: { value: bottom } },
      vertexShader: CLOUD_VERT,
      fragmentShader: CLOUD_FRAG,
      transparent: true,
      depthWrite: false,
      side: DoubleSide,
      toneMapped: false,
      blending: CustomBlending,
      blendEquation: MaxEquation,
      blendSrc: OneFactor,
      blendDst: OneFactor,
      blendEquationAlpha: AddEquation,
      blendSrcAlpha: ZeroFactor,
      blendDstAlpha: OneFactor,
    });
    const mesh = new Mesh(g, m);
    mesh.renderOrder = 1;
    this.group.add(mesh);
    this.owned.push(g, m);
    this.weatherParts.push({ uniform: m.uniforms["uOpacity"] as { value: number }, full: 1 });
    this.weatherObjects.push(mesh);
  }

  /**
   * beam=full: the fades. A number (or the tree) at part opacity would show its own inner walls
   * through its front, a busy "glass" look. So while it fades, a depth-only copy of each of its
   * meshes (the same vertex shader, so the same depths) is drawn just before it, and only its
   * nearest surface is blended over the beam. Hidden while it is fully shown or gone, so the
   * staying clips and Home 2 draw exactly as without it, at no extra cost.
   */
  private buildDepthTwins(): void {
    const material = new ShaderMaterial({
      vertexShader: NUMBER_VERT,
      fragmentShader: "void main() { gl_FragColor = vec4(0.0); }",
      transparent: true,
      colorWrite: false,
      depthWrite: true,
    });
    this.owned.push(material);
    const meshes: Mesh[] = [];
    const add = (o: Object3D | null) => {
      if (!o) return;
      if (o instanceof Mesh) meshes.push(o);
      else for (const c of o.children) if (c instanceof Mesh && c.material instanceof ShaderMaterial) meshes.push(c);
    };
    add(this.front.mesh);
    add(this.back.mesh);
    add(this.treeGroup);
    // (tree=beam: its boughs are in the turning group, and their copy turns with them)
    if (this.treeTurn !== this.treeGroup) add(this.treeTurn);
    // (the tree in the beam is drawn from both sides, so its copy is too)
    const both = new ShaderMaterial({ vertexShader: NUMBER_VERT, fragmentShader: "void main() { gl_FragColor = vec4(0.0); }", transparent: true, colorWrite: false, depthWrite: true, side: DoubleSide });
    this.owned.push(both);
    // (the solid number's texts: each copy drawn from its own side only, as its text)
    const sidedTwin = new Map<number, ShaderMaterial>();
    const twinFor = (of: Mesh): Material => {
      if (of === this.beamTreeMesh) return both;
      const side = (of.material as ShaderMaterial).uniforms?.["uSide"]?.value as number | undefined;
      if (side === undefined) return material;
      let m = sidedTwin.get(side);
      if (!m) {
        m = new ShaderMaterial({
          uniforms: { uSide: { value: side }, uCentre: this.sideU.uCentre, uFaceN: this.sideU.uFaceN },
          vertexShader: NUMBER_VERT,
          fragmentShader: "uniform float uSide;\nuniform vec3 uCentre;\nuniform vec3 uFaceN;\nvoid main() {\n  float sideD = dot(cameraPosition - uCentre, uFaceN);\n  if (uSide > 0.5 ? sideD < 0.0 : (uSide < -0.5 ? sideD >= 0.0 : false)) discard;\n  gl_FragColor = vec4(0.0);\n}",
          transparent: true,
          colorWrite: false,
          depthWrite: true,
        });
        this.owned.push(m);
        sidedTwin.set(side, m);
      }
      return m;
    };
    for (const of of meshes) {
      const twin = new Mesh(of.geometry, twinFor(of));
      twin.position.copy(of.position);
      twin.rotation.copy(of.rotation);
      twin.scale.copy(of.scale);
      twin.renderOrder = of.renderOrder - 0.5;
      twin.visible = false;
      of.parent!.add(twin);
      this.depthTwins.push({ twin, of });
    }
  }

  /**
   * Where the beam's axis is at height y (cm): it leans from the lens up to the number's turning axis
   * (the short beam's top with beam=full; otherwise taken at the number's middle height), straight.
   */
  private beamAxisAt(y: number): { x: number; z: number } {
    const L = WEATHER_LAYOUT;
    const emitY = L.puck.height - 0.02;
    const topY = this.full ? FULL_BEAM.topY : L.number.y;
    const h = Math.min(1, Math.max(0, (y - emitY) / (topY - emitY)));
    return { x: this.puckAt.x * (1 - h), z: this.puckAt.z + (L.number.z - this.puckAt.z) * h };
  }

  /**
   * The countdown's Christmas tree (count with tree): three stacked cones, a star on top and a few
   * small lights, in the hologram's look (the cones and the star take the number's material and its
   * scan; the lights are small glowing dots). `t.base` is its foot, `t.h` its height (cm).
   */
  private buildTree(t: { x: number; base: number; h: number; z: number }, bottom: number, height: number): void {
    const k = t.h / COUNT.refTreeH;
    this.treePlace = t;
    const g = new Group();
    g.position.set(t.x, t.base, t.z);
    const tiers: BufferGeometry[] = [];
    // (in the full beam a plainly green tree, its edges lit pale green, so it is not lost in the cyan light;
    // since 6 Dec fuller, with lights all round, turning the other way to the number: BEAM_TREE)
    const inBeam = this.config.tree === "beam";
    let treeGeom: BufferGeometry;
    let treeMat: ShaderMaterial;
    if (inBeam) {
      // since 17 Dec (the fourth take): separate uneven boughs, a dark core, baubles and a garland, lit
      // from one fixed side as it turns (countdownLayout.ts TREE4)
      treeGeom = this.beamTreeGeometry(k);
      treeMat = new ShaderMaterial({
        uniforms: {
          uHot: { value: new Color(0xd2ffdc) },
          uOpacity: { value: 1 },
          uReveal: { value: 1 },
          uTime: this.time,
          uPeriod: this.period,
          uLine: { value: WEATHER_LAYOUT.scanLine },
          uScroll: { value: Math.max(1, Math.round((0.25 * this.config.turnS) / WEATHER_LAYOUT.scanLine)) },
          uLightDir: { value: new Vector3(...treeLightDir()) },
          uAmbient: { value: TREE4.ambient },
          uAxisXZ: { value: new Vector2(t.x, t.z) },
        },
        vertexShader: TREE_VERT,
        fragmentShader: TREE_FRAG,
        transparent: true,
        side: DoubleSide,
        toneMapped: false,
      });
      this.owned.push(treeMat);
    } else {
      // [radius, height, foot] of each tier, for a tree COUNT.refTreeH tall
      const T: readonly (readonly [number, number, number])[] = [[COUNT.treeR, 1.35, 0.32], [0.78 * COUNT.treeR, 1.2, 1.05], [0.54 * COUNT.treeR, 1.05, 1.72]];
      for (const [r, h, foot] of T) {
        const cone = new ConeGeometry(r * k, h * k, 40, 1, false);
        cone.translate(0, foot * k + (h * k) / 2, 0);
        tiers.push(cone);
      }
      const trunk = new CylinderGeometry(0.16 * k, 0.18 * k, 0.4 * k, 16);
      trunk.translate(0, 0.2 * k, 0);
      tiers.push(trunk);
      treeGeom = mergeGeometries(tiers.map((x) => x.toNonIndexed()), false);
      for (const x of tiers) x.dispose();
      treeMat = this.numberMaterial(CYAN.clone().lerp(new Color(0x5dffa8), 0.35), HOT, bottom, height);
    }
    const treeMesh = new Mesh(treeGeom, treeMat);
    treeMesh.renderOrder = 4;
    if (inBeam) this.beamTreeMesh = treeMesh;
    // the star: five points, extruded, gold
    const starPts: Vector2[] = [];
    for (let i = 0; i < 10; i++) {
      const a = Math.PI / 2 + (i * Math.PI) / 5;
      const r = (i % 2 === 0 ? 0.36 : 0.15) * k;
      starPts.push(new Vector2(r * Math.cos(a), r * Math.sin(a)));
    }
    const starGeom = new ExtrudeGeometry(new ShapePath(starPts), { depth: 0.12 * k, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.02, bevelSegments: 2 });
    starGeom.translate(0, (1.72 + 1.05 + 0.2) * k, -0.06 * k);
    const starMat = this.numberMaterial(GOLD, HOT.clone().lerp(GOLD, 0.4), bottom, height);
    const starMesh = new Mesh(starGeom, starMat);
    starMesh.renderOrder = 4;
    // tree=beam: the boughs and their lights turn (treeTurn); the star stays facing front, as it always
    // has (turning with the tree, it showed edge-on as a thin stick: the orchestrator, 6 Dec)
    const turn = inBeam ? new Group() : g;
    if (inBeam) {
      turn.add(treeMesh);
      g.add(turn, starMesh);
      this.treeTurn = turn;
    } else g.add(treeMesh, starMesh);
    // the lights: small glowing dots on the tiers, warm and cool by turns
    const glowTex = radialTexture(64, 1.6);
    const spots: [number, number, number][] = inBeam
      ? treeLights()
      : [[-0.62, 0.62, 0.55], [0.55, 0.8, 0.4], [0.05, 0.55, 0.95], [-0.42, 1.35, 0.4], [0.4, 1.5, 0.35], [-0.05, 1.3, 0.75], [0.2, 2.05, 0.35], [-0.22, 2.25, 0.25]];
    this.treeGlow = [];
    spots.forEach(([x, y, z], i) => {
      const color = i % 2 === 0 ? GOLD.clone().multiplyScalar(1.3) : new Color(0xff4d4d).multiplyScalar(1.5);
      const s = new Sprite(new SpriteMaterial({ map: glowTex, color, blending: AdditiveBlending, depthWrite: false, transparent: true, toneMapped: false }));
      s.position.set(x * k, y * k, z * k);
      s.scale.set(0.5 * k, 0.5 * k, 1);
      s.renderOrder = 5;
      turn.add(s);
      this.owned.push(s.material);
      this.treeGlow.push({ sprite: s, color });
    });
    this.owned.push(treeGeom, starGeom, glowTex);
    this.treeMats.push(treeMat, starMat);
    this.treeGroup = g;
    this.group.add(g);
  }

  /**
   * The tree in the beam as one mesh (countdownLayout.ts TREE4), `k` cm to its unit: its boughs, a
   * dark core on each tier, the leader under the star, the trunk, the baubles and the garland, each
   * with its colour and light share on the vertices (`aColor`).
   */
  private beamTreeGeometry(k: number): BufferGeometry {
    const green = new Color(0x3cf06e);
    const parts: BufferGeometry[] = [];
    const paint = (g: BufferGeometry, color: Color): BufferGeometry => {
      const flat = g.index ? g.toNonIndexed() : g;
      if (flat !== g) g.dispose();
      flat.deleteAttribute("uv");
      const n = flat.getAttribute("position").count;
      const a = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) a.set([color.r, color.g, color.b], i * 3);
      flat.setAttribute("aColor", new BufferAttribute(a, 3));
      return flat;
    };
    // the boughs: flat facets, each vertex with its own light share (dark toward the trunk and underneath)
    {
      const pos: number[] = [];
      const col: number[] = [];
      for (const b of treeBoughs()) {
        for (const tri of boughTriangles(b)) {
          tri.p.forEach((p, j) => {
            pos.push(p[0] * k, p[1] * k, p[2] * k);
            const s = b.shade * tri.shade[j]!;
            col.push(green.r * s, green.g * s, green.b * s);
          });
        }
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new BufferAttribute(new Float32Array(pos), 3));
      g.setAttribute("aColor", new BufferAttribute(new Float32Array(col), 3));
      g.computeVertexNormals();
      parts.push(g);
    }
    // the dark core inside each tier, seen through the gaps between the boughs
    TREE4.tiers.forEach(([R, H, foot]) => {
      const c = new ConeGeometry(TREE4.core * R * k, 0.95 * H * k, 14, 1, false);
      c.translate(0, (foot + 0.05 * H) * k + (0.95 * H * k) / 2, 0);
      parts.push(paint(c, green.clone().multiplyScalar(TREE4.coreShade)));
    });
    // the leader at the top, under the star
    {
      const [r, from, to] = TREE4.leader as readonly number[];
      const c = new ConeGeometry(r! * k, (to! - from!) * k, 10, 1, false);
      c.translate(0, ((from! + to!) / 2) * k, 0);
      parts.push(paint(c, green.clone().multiplyScalar(0.85)));
    }
    // the trunk, as before
    {
      const T = BEAM_TREE.trunk;
      const c = new CylinderGeometry(T.rTop * k, T.rBottom * k, T.h * k, 12);
      c.translate(0, (T.h / 2) * k, 0);
      parts.push(paint(c, new Color(0x3cf06e).multiplyScalar(0.4).lerp(new Color(0x6b4a2a), 0.35)));
    }
    // the baubles: small solid balls, red, gold and silver-blue
    const baubleColors = [new Color(0xff3b3b), new Color(0xffc94a), new Color(0xb8d6ff)];
    for (const b of treeBaubles()) {
      const s = new IcosahedronGeometry(TREE4.baubleR * k, 1);
      s.translate(b.at[0] * k, b.at[1] * k, b.at[2] * k);
      parts.push(paint(s, baubleColors[b.color]!.clone()));
    }
    // one garland winding down round it, passing behind
    {
      const curve = new CatmullRomCurve3(garlandPath().map(([x, y, z]) => new Vector3(x * k, y * k, z * k)));
      const tube = new TubeGeometry(curve, 220, TREE4.garland.r * k, 6, false);
      parts.push(paint(tube, new Color(0xffe08a).multiplyScalar(0.9)));
    }
    const merged = mergeGeometries(parts, false);
    for (const p of parts) p.dispose();
    return merged;
  }

  /**
   * The countdown's light on the shelf (tree=beam; the owner, 17 Dec, L6b): the number's blue from a
   * little in front of and behind its faces, the tree's green and its lights' warmth from the tree,
   * as PointLights on the shelf's covers, fading with what is shown and out of the picture when
   * nothing is (so Home 2 is as before). countdownLayout.ts SHELF_LIGHT.
   */
  private buildShelfLights(numberY: number, tree: { x: number; base: number; h: number; z: number } | null): void {
    const S = SHELF_LIGHT;
    const make = (c: readonly number[], intensity: number) => {
      const l = new PointLight(new Color(c[0]!, c[1]!, c[2]!), intensity, 0, 2);
      l.visible = false;
      this.group.add(l);
      return l;
    };
    const n1 = make(S.number.color, S.number.intensity);
    const n2 = make(S.number.color, S.number.intensity);
    let g: PointLight | null = null;
    let w: PointLight | null = null;
    if (tree) {
      const k = tree.h / COUNT.refTreeH;
      g = make(S.tree.color, S.tree.intensity);
      g.position.set(tree.x, tree.base + S.tree.atRefY * k, tree.z);
      w = make(S.warm.color, S.warm.intensity);
      w.position.set(tree.x, tree.base + S.warm.atRefY * k, tree.z);
    }
    this.shelfLights = { centre: [0, numberY, WEATHER_LAYOUT.number.z], number: [n1, n2], tree: g, warm: w };
  }

  /** The shelf lights at the current fade and turn. */
  private updateShelfLights(): void {
    const s = this.shelfLights;
    if (!s) return;
    const on = this.fade > 0.0005;
    const [p1, p2] = numberLightPositions(s.centre, this.yawDeg);
    s.number[0].position.set(...p1);
    s.number[1].position.set(...p2);
    // the warm light follows the tree's lights' twinkle (their mean; it repeats every turn as they do)
    const t = this.time.value;
    const n = this.treeGlow.length || 1;
    let tw = 0;
    for (let i = 0; i < this.treeGlow.length; i++) tw += twinkle(i, t, this.config.turnS);
    const warm = this.treeGlow.length ? tw / n : 1;
    for (const [l, full] of [[s.number[0], SHELF_LIGHT.number.intensity], [s.number[1], SHELF_LIGHT.number.intensity], [s.tree, SHELF_LIGHT.tree.intensity], [s.warm, SHELF_LIGHT.warm.intensity * warm]] as const) {
      if (!l) continue;
      l.visible = on;
      l.intensity = full * this.fade;
    }
  }

  /**
   * The weather show's timeline (`showTimeline.ts`), or null for the plain hologram. With one,
   * `update` draws the show's state at the scene time instead of the steady hologram.
   */
  setShowTimeline(timeline: ShowTimeline | ProgrammeTimeline | null): void {
    this.showState = null;
    if (timeline && "programme" in timeline) {
      // the programme (PLAN-show-structure.md): its own clock, wrapped at every turn from its phase frame
      this.programme = timeline;
      this.timeline = null;
      this.flashOriginS = 0;
      return;
    }
    this.programme = null;
    this.timeline = timeline;
    // the lightning's turns start where the show's spin does: the weather clip's start, so no flash comes near a clip change
    this.flashOriginS = timeline ? timeline.hologram.spin.from / timeline.fps : 0;
  }

  /** Moves everything to scene time `timeS` (s). */
  update(timeS: number): void {
    let clock = timeS;
    let st: HologramShowState | null = null;
    if (this.programme) {
      const p = programmeStateAt(this.programme, timeS);
      st = p.state;
      clock = p.shaderS;
    } else if (this.timeline) st = hologramStateAt(this.timeline, timeS);
    this.time.value = clock;
    this.showState = st;
    this.yawDeg = st ? st.yawDeg : turnYawDeg(this.config.turn, timeS, this.config.turnS);
    this.numberGroup.rotation.y = (this.yawDeg * Math.PI) / 180;
    if (this.treeTurn && this.treeTurns) {
      // (wrapped into one turn, so a turn's end draws the tree exactly as its start; the star does not turn)
      const y = treeYawDeg(this.yawDeg);
      this.treeYaw = y - 360 * Math.floor(y / 360);
      this.treeTurn.rotation.y = (this.treeYaw * Math.PI) / 180;
    }
    const digits = st ? st.digits : 1;
    this.numberGroup.visible = digits > 0.001;
    const w = faceWeights(this.yawDeg);
    // (the glow behind the digits comes in only as the scan finishes, so it never shows the number ahead of the scan)
    const glow = digits >= 1 ? 1 : digits < 0.6 ? 0 : ((digits - 0.6) / 0.4) ** 2;
    // beam=full: no scan; the number and its glow fade up and away (eased), the beam stays as it is
    const fade = this.full ? smoothstep(0, 1, digits) : 1;
    this.fade = fade;
    if (this.solid) {
      const a = (this.yawDeg * Math.PI) / 180;
      this.sideU.uFaceN.value.set(Math.sin(a), 0, Math.cos(a));
      for (const face of [this.front, this.back]) {
        face.mesh.visible = face.halo.visible = face === this.front || !this.mirrorSame;
        for (const m of face.materials) {
          m.uniforms["uOpacity"]!.value = this.full ? fade : 1;
          m.uniforms["uReveal"]!.value = this.full ? 1 : digits;
        }
        face.haloMaterial.opacity = 0.75 * (this.full ? fade : glow);
      }
    } else for (const [face, weight] of [[this.front, w.front], [this.back, w.back]] as const) {
      const shown = weight > 0.004;
      face.mesh.visible = face.halo.visible = shown;
      for (const m of face.materials) {
        m.uniforms["uOpacity"]!.value = this.full ? weight * fade : weight;
        m.uniforms["uReveal"]!.value = this.full ? 1 : digits;
      }
      face.haloMaterial.opacity = 0.75 * weight * (this.full ? fade : glow);
    }
    // (while it fades, only the nearest surface of each number and the tree is blended: buildDepthTwins)
    const fading = fade > 0 && fade < 1;
    for (const d of this.depthTwins) d.twin.visible = fading && d.of.visible;
    if (st) this.updateShow(st);
    this.updateSky(clock, st ? st.weather : 1);
    this.updateV2(st);
    this.updateShelfLights();
  }

  /** Hologram v2's parts at the current state: the beam settling (beam=fixed), the weather out of the picture while off, the drops, the tree. */
  private updateV2(st: HologramShowState | null): void {
    const digits = st ? st.digits : 1;
    const weather = st ? st.weather : 1;
    if (this.beamHome && this.beamContent) {
      const s = st ? smoothstep(0, 1, digits) : 1;
      this.settle = s;
      const y = this.beamHome.y + (this.beamContent.y - this.beamHome.y) * s;
      const k = 1 + (this.beamContent.r / this.beamHome.r - 1) * s;
      for (const m of this.beamMats) {
        (m.uniforms["uAxis1N"]!.value as Vector3).setY(y);
        m.uniforms["uTopK"]!.value = k;
      }
      // Home 2 is one picture for every day: nothing of the weather (not even an unlit light) while it is faded out
      for (const o of this.weatherObjects) o.visible = weather > 0.0005;
    }
    // (the same with the full beam, which never settles)
    if (this.full) for (const o of this.weatherObjects) o.visible = weather > 0.0005;
    if (this.rainBehind) {
      this.rainBehind.uniform.value = weather;
      this.rainBehind.mesh.visible = weather > 0.0005;
    }
    if (this.drops) {
      this.drops.uniform.value = weather;
      this.drops.mesh.visible = weather > 0.0005;
    }
    if (this.treeGroup) {
      this.treeGroup.visible = digits > 0.001;
      for (const m of this.treeMats) {
        m.uniforms["uReveal"]!.value = this.full ? 1 : digits;
        // beam=full: the tree fades with the number
        if (this.full) m.uniforms["uOpacity"]!.value = this.fade;
      }
      const glow = this.full ? this.fade : digits >= 1 ? 1 : digits < 0.6 ? 0 : ((digits - 0.6) / 0.4) ** 2;
      // the lights twinkle slowly in the programme (a whole number of swells per turn); steady in a still
      const t = this.time.value;
      this.treeGlow.forEach((g, i) => g.sprite.material.color.copy(g.color).multiplyScalar(glow * (this.programme ? twinkle(i, t, this.config.turnS) : 1)));
    }
    if (this.snow) {
      // the snow comes and goes with the number (with the full beam: its fade; nothing at Home 2)
      const level = this.content === "pair" ? weather : this.full ? this.fade : digits >= 1 ? 1 : 0;
      this.snow.uniform.value = level;
      this.snow.mesh.visible = level > 0.0005;
    }
  }

  /** The show's state (with a timeline): the projector, its light and the weather's fade. */
  private updateShow(st: HologramShowState): void {
    // the projector: up out of the board (wholly under it at 0, so the board hides it)
    const L = WEATHER_LAYOUT;
    this.projector.position.y = -(L.puck.height + 0.08) * (1 - st.rise);
    // parked to one side until it glides to its own place (the beam moves with it)
    const park = this.timeline?.hologram.park;
    const off = park ? { x: (park.x - this.puckAt.x) * (1 - st.glide), z: (park.z - this.puckAt.z) * (1 - st.glide) } : { x: 0, z: 0 };
    this.projector.position.x = off.x;
    this.projector.position.z = off.z;
    this.ring.position.set(this.puckAt.x + off.x, 0.02, this.puckAt.z + off.z);
    this.projector.visible = st.rise > 0.0005;
    const light = st.rise > 0.0005 ? st.light : 0;
    // beam=full: closing is the reverse of opening, the beam sinking back to the short loading ray as
    // it narrows (opening is unchanged: there the reach already follows the width; fully open it is exactly 1)
    let reach = st.reach;
    if (this.full && st.spread < 1) reach = Math.min(reach, LOAD_REACH + (1 - LOAD_REACH) * Math.max(0, (st.spread - BEAM_NARROW) / (1 - BEAM_NARROW)));
    for (const m of this.beamMats) {
      m.uniforms["uLight"]!.value = light;
      m.uniforms["uReach"]!.value = reach;
      m.uniforms["uSpread"]!.value = st.spread;
    }
    this.emitter.visible = light > 0.001;
    this.emitter.material.color.copy(this.emitterColor).multiplyScalar(light);
    this.lensMat.color.copy(HOT).multiplyScalar(0.22 + 0.78 * light);
    this.cyanLight.intensity = 5 * light;
    this.ring.visible = st.ring > 0.001;
    this.ringMat.opacity = 0.55 * st.ring;
    for (const p of this.weatherParts) p.uniform.value = p.full * st.weather;
    if (this.warmLight) this.warmLight.intensity = 3 * st.weather;
  }

  /**
   * Step 5's kinds at scene time `timeS`, with the weather at `w` (the show fades it in and out; 1
   * otherwise): the lightning (storm: the sky's flash, the light on the cat, the rain lit up, the
   * bolt), the sky's steady light and dimming (cloudy, storm), the clouds over the warm light (partly).
   * Clear, rain and snow are left as they were.
   */
  private updateSky(timeS: number, w: number): void {
    this.flash = this.flashes.length ? w * flashLevel(this.flashes, timeS, this.config.turnS, this.flashOriginS) : 0;
    const f = this.flash;
    if (this.skyMat) {
      this.skyMat.uniforms["uSky"]!.value = this.skyFull.sky * w;
      this.skyMat.uniforms["uDim"]!.value = this.skyFull.dim * w;
      this.skyMat.uniforms["uFlash"]!.value = this.skyFull.flash * f;
    }
    if (this.skyLight) this.skyLight.intensity = this.skyLightFull.base * w + this.skyLightFull.flash * f;
    if (this.stormRain) {
      // the rain shows only while the lightning lights it (no draw call between flashes)
      const lit = Math.min(1, STORM_RAIN.litBy * f);
      this.stormRain.uniform.value = this.stormRain.full * lit;
      this.stormRain.mesh.visible = lit > 0.002;
    }
    if (this.boltMesh && this.boltMat) {
      this.boltMesh.visible = f > 0.002;
      this.boltMat.uniforms["uFlash"]!.value = f;
    }
    if (this.cloudProbe && this.warmLight) {
      this.sunlit = sunThroughClouds(this.cloudProbe.xTop, this.cloudProbe.zTop, ((((timeS / this.config.turnS) % 1) + 1) % 1));
      this.warmLight.intensity = 3 * w * this.sunlit;
    }
  }

  /** How far up the tap button is in the show (1 without a timeline, or when the script does not move it). */
  buttonRaise(): number {
    return this.showState ? this.showState.button : 1;
  }

  setVisible(visible: boolean): void {
    this.group.visible = visible;
  }

  /** What was built (for the loop maker's report). */
  describe() {
    const r = (x: number) => Number(x.toFixed(3));
    return {
      config: { ...this.config },
      yawDeg: r(this.yawDeg),
      puck: { x: r(this.puckAt.x), z: r(this.puckAt.z) },
      show: this.showState ? Object.fromEntries(Object.entries(this.showState).map(([k, v]) => [k, r(v)])) : null,
      sky: { wx: this.config.wx, flashGroupsS: this.flashes.map((g) => r(g.atS)), flashOriginS: r(this.flashOriginS), flash: r(this.flash), bolt: this.boltMesh !== null, sunlit: r(this.sunlit) },
      front: { text: this.front.text, fontSizeCm: r(this.front.size), widthCm: r(this.front.width), heightCm: r(this.front.height), digitsWidthCm: r(this.front.digitsWidth), digitsWidthOfWindow: r(this.front.digitsWidth / WINDOW_WIDTH_CM), widthOfWindow: r(this.front.width / WINDOW_WIDTH_CM) },
      back: { text: this.back.text, fontSizeCm: r(this.back.size), widthCm: r(this.back.width), heightCm: r(this.back.height), digitsWidthCm: r(this.back.digitsWidth) },
      layout: WEATHER_LAYOUT,
      // hologram v2: what is shown, each stacked number's place and ink extent (cm), and the beam
      v2: {
        content: this.content,
        slots: this.slots.map((s) => ({ x: r(s.x), y: r(s.y), left: r(s.left), right: r(s.right), fontSizeCm: r(s.size), heightCm: r(s.height) })),
        widestOfWindow: this.slots.length ? r(Math.max(...this.slots.map((s) => Math.max(-s.left, s.right))) / (WINDOW_WIDTH_CM / 2)) : null,
        beam: this.beamHome && this.beamContent
          ? { home: { y: r(this.beamHome.y), r: r(this.beamHome.r) }, content: { y: r(this.beamContent.y), r: r(this.beamContent.r) }, settle: r(this.settle) }
          : this.full && this.fullTop ? { full: { topY: r(this.fullTop.y), topR: r(this.fullTop.r), lensR: FULL_BEAM.lensR }, fade: r(this.fade) } : null,
        programme: this.programme !== null,
        drops: this.rainCounts ? this.rainCounts.beam : this.drops ? DROPS.count : 0,
        tree: this.config.tree ?? null,
        solid: this.solid ? { mirrorSame: this.mirrorSame, mirrorMismatch: this.mirrorMismatch === null ? null : r(this.mirrorMismatch) } : null,
        treeYawDeg: this.treeTurns ? r(this.treeYaw) : null,
        snow: this.snow ? (() => { const fl = this.snowFlakes; const by = (l: string) => fl.filter((x) => x.layer === l); return { front: by("front").length, middle: by("middle").length, back: by("back").length, depths: { front: by("front").map((x) => r(x.z)), middle: [...new Set(by("middle").map((x) => r(x.z)))], back: [...new Set(by("back").map((x) => r(x.z)))] } }; })() : null,
        shelfLights: this.shelfLights ? { on: this.shelfLights.number[0].visible, number: r(this.shelfLights.number[0].intensity), tree: this.shelfLights.tree ? r(this.shelfLights.tree.intensity) : null, warm: this.shelfLights.warm ? r(this.shelfLights.warm.intensity) : null } : null,
        rainInDepth: this.rainBehind && this.rainCounts ? { behind: this.rainCounts.behind, front: this.rainCounts.front } : null,
        clouds: this.clouds,
      },
    };
  }

  dispose(): void {
    this.group.removeFromParent();
    for (const x of this.owned) x.dispose();
  }
}
