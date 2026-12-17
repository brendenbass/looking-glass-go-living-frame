/**
 * Every tunable in one place.
 *
 * SPATIAL CONTRACT (true scale: the Go is a window into the bookcase)
 * - World units are centimetres. Axes: +X right, +Y up, +Z towards the viewer;
 *   the camera array looks down -Z.
 * - The focal (zero-parallax) plane is z = 0 and is the physical screen. The
 *   visible window there is the Go's active area, 1440 x 2560 px at 491 DPI
 *   (from Bridge's calibration): 7.449 cm wide x 13.243 cm tall. Its bottom edge
 *   is y = 0, where the shelf board starts, so the window spans y 0..13.243 and
 *   the focal target is its centre (0, 6.622, 0).
 * - Library camera maths (LookingGlassXRDevice.onFrameStart in 0.6.0): camera
 *   distance = 0.5 * targetDiam / tan(fovy / 2) and the frustum's half-height at
 *   that distance is distance * tan(fovy / 2), so the window height at the focal
 *   plane equals targetDiam exactly; its width is targetDiam * screenW / screenH.
 *   Hence targetDiam = 2560 / 491 * 2.54 = 13.243 cm. With fovy 14 deg the
 *   virtual viewer sits 53.9 cm in front of the glass.
 * - Depth: the views fan out over the calibrated view cone (54 deg on the Go)
 *   times `depthiness`; 1.0 matches the display's real cone, i.e. physically
 *   neutral depth. The library's default of 1.25 exaggerates depth by 25%.
 * - The set is a box whose opening is exactly the window: book-cover walls left
 *   and right, the shelf board as floor, the bookcase back panel at
 *   z = -box.depth (default 8 cm). The set itself never comes forward of z = 0.
 * - The character stands on the board with the front of its body at the glass
 *   at rest (cat.setback 0), so its face is on the focal plane, where the
 *   display is sharpest: one code-built cat at true scale, 7 cm tall. Its
 *   actions may reach in front of the glass, up to cat.forwardLimit.
 *   That is a contract 2 cat (it stays on one spot). A contract 3 cat walks: its
 *   `root` is the stage origin (x = 0 the middle, z = 0 the glass, y = 0 the
 *   board), it is given the stage from `box` (walls at x = +-box.width/2, floor
 *   back to z = -box.depth) and its sitting height from `cat.height`, and it
 *   keeps its own front at the glass at `home`; `cat.setback` only nudges its
 *   holder in z (default 0) and there is no reach sweep or push-back.
 *   Looking Glass's guidance (Scene Composition): the focal plane is sharpest
 *   and blur grows with distance from it on both sides; content in front of
 *   the glass should be small and brief, not where the main subject lives.
 *
 * Any field listed in URL_PARAMS can be overridden from the URL.
 */

import { LIGHTINGS, type Lighting } from "../../character-lab/src/protocol";
import type { CameraConfig, MicrophoneConfig, SenseDelegate, SensorSource } from "./viewer/senses";
import { WEATHER_PARAMS, parseWeatherParams, type WeatherConfig } from "./scene/weatherLayout";
import { GLOBE_PARAMS, parseGlobeParams, type GlobeConfig } from "./scene/globeLayout";
import { NATIVITY_PARAMS, layoutFor, parseNativityParams, type NativityConfig } from "./scene/nativityLayout";
import { DEFAULT_FIGURES, FIGURE_IDS, FIGURE_PARAMS, parseFigureParams, type FigureChoice } from "./scene/figures/figureParams";
import { PREVIEW_PARAMS, parsePreviewParams, type PreviewConfig } from "./previewTimeline";

/** Where the camera and the microphone come from: this Mac (`getUserMedia`) or the network camera (WHEP). */
export const SENSOR_SOURCES: readonly SensorSource[] = ["device", "network"];

/**
 * The network camera's WHEP endpoint, on the page's own origin. The launcher (`kiosk/`) serves it
 * on port 5180 and relays the G100's stream; the dev server on 5173 forwards it there
 * (`vite.config.ts`). `?cameraUrl=` points elsewhere (a test relay, for example).
 */
export const DEFAULT_NETWORK_CAMERA_URL = "/camera/whep";

/** Horizontal field of view assumed for this Mac's camera, degrees (measure it; `?camFov=`). */
export const DEVICE_CAMERA_FOV_DEG = 70;

/**
 * Horizontal field of view assumed for the network camera (Aqara G100), degrees: an ESTIMATE.
 * Aqara quotes a 140 degree lens, almost certainly the diagonal. For a 16:9 picture that is about
 * 122 degrees across if the lens is fisheye-like (angle proportional to distance from the centre)
 * and about 135 degrees if it were rectilinear; doorbell lenses are the former, so 120. The
 * perception library assumes a pinhole lens, so angles near the picture's edges will be off
 * whatever this says. Measure it with the camera in its real place (the perception demo page has
 * a helper) and set `?camFov=`.
 */
export const NETWORK_CAMERA_FOV_DEG = 120;

export type Backdrop = "shelf" | "black" | "none";
export const BACKDROPS: readonly Backdrop[] = ["shelf", "black", "none"];

/**
 * The cat shown by default: a bench entry id (`character-lab/entries/<id>/`). `ember` is the
 * walking cat (contract 3) rebuilt from entry-b, the look the owner picked in the bake-off on
 * 2026-11-26. The cat as judged is still there as `?cat=entry-b` (it stays on one spot).
 */
export const DEFAULT_CAT_ENTRY = "ember";

/** Where the front of the cat stands at rest by default, cm (0 = at the glass). */
export const DEFAULT_CAT_SETBACK = 0;
/** The furthest forward the setback may be set, cm in front of the glass (about two inches). */
export const MAX_CAT_SETBACK = 5;
/** A contract 3 cat's holder may be nudged at most this far in z (cm): the cat keeps its own front at the glass. */
export const CAT3_HOLDER_RANGE = { min: -3, max: 2 } as const;

/** A contract 3 cat's sitting height (floor to ear tips), cm: default, and the range the owner may choose from. */
export const DEFAULT_CAT_HEIGHT = 7;
export const CAT_HEIGHT_RANGE = { min: 4, max: 7 } as const;

/** The bench's two lighting presets: "on" (the dim rig) and "off" (only the cat's own glow). */
export type LightingPreset = Lighting;
export const LIGHTING_PRESETS: readonly LightingPreset[] = LIGHTINGS;

/** Same rule as the bench's entry ids. */
const CAT_ID_PATTERN = /^_?[a-z0-9][a-z0-9_-]*$/;

/** Matches the library's InlineView enum: 0 swizzled (lenticular), 1 centre view, 2 quilt. */
export type InlineViewName = "lenticular" | "center" | "quilt";
export const INLINE_VIEWS: readonly InlineViewName[] = ["lenticular", "center", "quilt"];

/** The Go's active area at the focal plane, cm (1440 x 2560 px at 491 DPI). */
export const GO_WINDOW = { width: (1440 / 491) * 2.54, height: (2560 / 491) * 2.54 } as const;

export interface ViewPreset {
  /** Name used by the `views` URL parameter, the V key and `setViews`. */
  readonly id: string;
  readonly columns: number;
  readonly rows: number;
  /** Quilt (framebuffer) size in pixels. Each view gets quiltWidth/columns by quiltHeight/rows. */
  readonly quiltWidth: number;
  readonly quiltHeight: number;
  readonly note: string;
}

/**
 * Quilt layouts handed to the library as manual `columns`, `rows` and
 * `quiltResolution` overrides (the library derives numViews = columns * rows and
 * spreads the views evenly over the calibrated view cone).
 * The Go's panel is 9:16 (0.5625); tile aspect is given in each note.
 */
export const VIEW_PRESETS: readonly ViewPreset[] = [
  {
    id: "45", columns: 9, rows: 5, quiltWidth: 4092, quiltHeight: 4092,
    note: "Go default quilt size; tiles 455x818 (0.556). 4092 is not divisible by 9 or 5, so tile edges drift by up to ~3 px (library rounding).",
  },
  {
    id: "48", columns: 8, rows: 6, quiltWidth: 2976, quiltHeight: 4092,
    note: "Earlier Unity layout; quilt narrowed so tiles stay 372x682 (0.545), the same as the 66 preset.",
  },
  {
    id: "66", columns: 11, rows: 6, quiltWidth: 4092, quiltHeight: 4092,
    note: "Go default from Bridge (defaultQuilt 4092x4092, 11x6); tiles 372x682 (0.545).",
  },
  {
    id: "45-sharp", columns: 9, rows: 5, quiltWidth: 5220, quiltHeight: 5160,
    note: "Per-view resolution raised: tiles 580x1032 (0.562), about the panel's estimated per-view pixel budget.",
  },
  {
    id: "48-sharp", columns: 8, rows: 6, quiltWidth: 4640, quiltHeight: 6192,
    note: "Per-view resolution raised: tiles 580x1032 (0.562).",
  },
  {
    id: "66-sharp", columns: 11, rows: 6, quiltWidth: 5632, quiltHeight: 5460,
    note: "Per-view resolution raised: tiles 512x910 (0.5626).",
  },
  {
    id: "91", columns: 13, rows: 7, quiltWidth: 4836, quiltHeight: 4774,
    note: "Quilt enlarged to keep 372x682 tiles (0.545), isolating view count from per-view resolution.",
  },
  {
    id: "112", columns: 14, rows: 8, quiltWidth: 5208, quiltHeight: 5456,
    note: "Quilt enlarged to keep 372x682 tiles (0.545).",
  },
  {
    id: "91-fixed", columns: 13, rows: 7, quiltWidth: 4092, quiltHeight: 4092,
    note: "13x7 squeezed into the default quilt; tiles 315x585 (0.538), ~28% fewer pixels per view. Not divisible, so tile edges drift by up to ~3 px.",
  },
  {
    id: "144", columns: 16, rows: 9, quiltWidth: 5952, quiltHeight: 6138,
    note: "Quilt enlarged to keep 372x682 tiles (0.545).",
  },
  {
    id: "144-8k", columns: 16, rows: 9, quiltWidth: 8192, quiltHeight: 8192,
    note: "16x9 on 8192x8192; tiles 512x910 (0.5626, almost exactly 9:16) and ~84% more pixels per view than the default.",
  },
  {
    id: "200", columns: 20, rows: 10, quiltWidth: 7440, quiltHeight: 6820,
    note: "Quilt enlarged to keep 372x682 tiles (0.545).",
  },
];

export const DEFAULT_VIEW_PRESET = "66";
/** Computed at runtime: the most 372x682 tiles that fit the quilt side limit. */
export const MAX_VIEW_PRESET = "max";
export const DEFAULT_TILE = { width: 372, height: 682 } as const;

/** Every selectable preset id, in table order, with "max" last. */
export const VIEW_PRESET_IDS: readonly string[] = [...VIEW_PRESETS.map((p) => p.id), MAX_VIEW_PRESET];

/** The largest default-sized-tile layout whose quilt fits within `sideLimit` pixels on each side. */
export function computeMaxPreset(sideLimit: number): ViewPreset {
  const columns = Math.max(1, Math.floor(sideLimit / DEFAULT_TILE.width));
  const rows = Math.max(1, Math.floor(sideLimit / DEFAULT_TILE.height));
  return {
    id: MAX_VIEW_PRESET,
    columns,
    rows,
    quiltWidth: columns * DEFAULT_TILE.width,
    quiltHeight: rows * DEFAULT_TILE.height,
    note: `Computed: as many 372x682 tiles as fit in ${sideLimit} px per side.`,
  };
}

/** Looks up a preset; "max" needs the side limit (min of GPU limits and the memory cap). */
export function findViewPreset(id: string, sideLimit?: number): ViewPreset | undefined {
  if (id === MAX_VIEW_PRESET) return sideLimit === undefined ? undefined : computeMaxPreset(sideLimit);
  return VIEW_PRESETS.find((p) => p.id === id);
}

export function isViewPresetId(id: string): boolean {
  return VIEW_PRESET_IDS.includes(id);
}

export interface FrameConfig {
  lookingGlass: {
    /** Focal target, cm. The focal plane (the glass) passes through it. */
    targetX: number;
    /** Centre of the window, cm above the shelf board. */
    targetY: number;
    /** Depth of the focal plane, cm. 0 = the glass, where the box opening is. */
    targetZ: number;
    /** Window height at the focal plane, cm ("scene size"). 13.243 = the Go's real active area; other values break the window illusion. */
    targetDiam: number;
    /** Vertical field of view, degrees. 14 (library default) puts the virtual viewer ~54 cm away. */
    fovDeg: number;
    /** Camera-array pitch (library trackballY), degrees. 0 keeps the box opening on the glass. */
    pitchDeg: number;
    /** Camera-array yaw (library trackballX), degrees. */
    yawDeg: number;
    /** Depth strength (library depthiness): multiplies the calibrated view cone. 1.0 = physically neutral; library default 1.25. */
    depthiness: number;
    /** Near/far clip offsets, cm. The library puts the near plane at (cameraDistance - targetDiam + depthNear). */
    depthNear: number;
    depthFar: number;
    /** Active quilt preset id from VIEW_PRESETS. */
    views: string;
    /** What the library draws on the main-page canvas during a session. Library default "center". */
    inline: InlineViewName;
    /** Keep the library's always-visible "Looking Glass Controls" panel (issue #42). Hidden by default. */
    showLibraryPanel: boolean;
    /**
     * Library view blending in the interlacer (filterMode): 0 = nearest view per sub-pixel,
     * 1 = linear blend of the two nearest views (library default), 2 = 3-view gaussian,
     * 3 = 21-view gaussian. Changing it recompiles the library's shader.
     */
    filterMode: number;
    /** Gaussian width for filterMode 2 and 3, as a fraction of the whole view cone (one view = 1/numViews). Library default 0.01. */
    gaussianSigma: number;
  };
  /**
   * Where the display calibration comes from. "auto": Bridge's live calibration,
   * else the saved file (src/calibration/saved-calibration.json), else the
   * simulated values below. "saved" forces the file even when Bridge has a
   * device; "simulated" forces the approximate values (both for testing).
   */
  calibration: "auto" | "saved" | "simulated";
  /** Last resort when Bridge has no device and the saved file is missing: a Go-shaped quilt with approximate (not lens-accurate) values. */
  simulatedCalibration: {
    screenW: number;
    screenH: number;
    viewCone: number;
    pitch: number;
    slope: number;
    center: number;
    DPI: number;
  };
  /** A/B comparison slots (preset ids); the X key flips between them. */
  ab: { a: string; b: string };
  /** Replace the cat with a resolution and depth test chart. */
  testChart: boolean;
  backdrop: Backdrop;
  box: {
    /** Opening = the window at the focal plane, cm. */
    width: number;
    height: number;
    /** Back panel distance behind the glass, cm (4..20). */
    depth: number;
    /** "open": the cavity continues up into darkness; "underside": a dark shelf closes the box at the window's top edge. */
    top: "open" | "underside";
    /** Shelf board and back panel wood. */
    woodColor: string;
    /** Book covers forming the left and right walls. */
    leftCover: string;
    rightCover: string;
    /** Brightness at the opening and at the back panel (room light spilling in, baked), 0..1. Used with lights on. */
    frontLight: number;
    backLight: number;
  };
  /** The one cat on screen. */
  cat: {
    /** Bench entry id (`?cat=<id>`). */
    entry: string;
    /** Depth of the front of the cat at rest, cm (negative = behind the glass, 0 = at the glass, positive = in front). */
    setback: number;
    /** The furthest any action may reach in front of the glass, cm. If the measured reach is more, the cat is moved back just enough. */
    forwardLimit: number;
    /**
     * A contract 3 cat's sitting height, floor to ear tips, cm (`?catSize=`, 4 to 7). Changing it
     * rebuilds the cat. Contract 2 cats stay at the size they were judged at (7 cm).
     */
    height: number;
    /** The book-cover wall glows softly where a contract 3 cat passes through it (`?wallGlow=0` turns it off). */
    wallGlow: boolean;
  };
  animation: {
    /**
     * Stepped ("on twos"): the cat's update is called stepFps times a second with a matching
     * larger dt (never above 0.5 s) instead of every 1/60 s. Off by default: the bench judges the
     * cats stepped at 1/60 s, and stepped sampling reads as jumps on a spring-driven cat.
     */
    stepped: boolean;
    /** Updates per second when stepped (2..60). */
    stepFps: number;
  };
  lighting: {
    /** The bench preset at start: "on" (dim rig, shelf with its room light) or "off" (only the cat's glow). */
    preset: LightingPreset;
    /** Slow key-light sway about the bench's key direction that keeps every pixel changing (image-retention guard), degrees. 0 = exactly the bench's. */
    swayDeg: number;
    /** Period of that sway, seconds. */
    swayPeriodS: number;
    /** Slow brightness drift of the box interior, fraction (0.04 = +-4%). */
    interiorDrift: number;
  };
  render: {
    /** Device-pixel-ratio cap for the plain (non-XR) view. */
    maxPixelRatio: number;
    /**
     * Memory guard: longest quilt side allowed, pixels. Colour (RGBA8) plus depth-stencil
     * costs 8 bytes per quilt pixel, so 8192 x 8192 is ~0.54 GB of the shared 16 GB.
     * Raise it only deliberately with ?maxQuilt=...; GPU limits still apply.
     */
    maxQuiltSide: number;
  };
  debug: {
    /** Debug overlay visible at start. Defaults on in `npm run dev`. */
    overlay: boolean;
  };
  /** Camera perception (off until a click, the E key or ?camera=1). */
  camera: CameraConfig;
  /** Microphone perception: sound level, speaking flag and sound labels (off until the panel switch, the backslash key or ?mic=1). */
  microphone: MicrophoneConfig;
  /**
   * Kiosk mode (`?kiosk=1`, src/kiosk.ts): the page itself, full screen on the Go, is the
   * hologram. No panel, no cursor, no keys, no popup; the session starts by itself and is
   * re-entered if it ends; the camera and microphone come from the network camera by default;
   * a heartbeat goes to the launcher every 5 s.
   */
  kiosk: boolean;
  /**
   * Offline mode (`?offline=1`, src/offline.ts): the loop maker (`loops/make-loop.mjs`) drives the
   * page in a headless browser and renders the scene frame by frame on its own clock. No camera,
   * microphone, director, panel or popup; this Go's saved calibration; Bridge is never contacted;
   * nothing is drawn until the tool asks for a frame. False (the default) changes nothing.
   */
  offline: boolean;
  /**
   * The weather hologram (src/scene/weather.ts): a projector puck, a cone of light and the
   * temperature, for the loop maker's weather clips. Offline mode only (`?offline=1&weather=1&hi=72
   * &lo=51&wx=clear&turn=spin&turnS=14`); null (the default) adds nothing to the scene.
   */
  weather: WeatherConfig | null;
  /**
   * The tap button (src/scene/tapButton.ts): a small glowing disc on the shelf floor that the cat
   * presses in the loop maker's `--action tap` clip. Offline mode only (`?offline=1&button=1`);
   * false (the default) adds nothing to the scene.
   */
  tapButton: boolean;
  /**
   * The snow globe scene (src/scene/snowGlobe.ts): a Christmas village in the snow inside the
   * unchanged shelf box, no cat. Offline mode only (`?offline=1&scene=globe&framing=ball|shelf
   * &time=day|night&globeLoopS=14&flakes=22&globeIn=1`); null (the default) adds nothing.
   */
  globe: GlobeConfig | null;
  /**
   * The nativity scene (src/scene/nativity.ts): the night of the Nativity as a crib scene inside the
   * unchanged shelf box, no cat. Offline mode only (`?offline=1&scene=nativity&nativityLoopS=16
   * &nativityIn=1&nativityArriveS=8&nativityLeaveS=7`); null (the default) adds nothing.
   */
  nativity: NativityConfig | null;
  /**
   * How the nativity's modelled figures are made (src/scene/figures/figureParams.ts): `mary=code`
   * (the default, today's Mary in code), `blender` or `meshy`. Read only with `scene=nativity`.
   */
  figures: FigureChoice;
  /**
   * The live preview (src/preview.ts): the offline scene played flat in real time with a time
   * slider. Offline mode only (`?offline=1&preview=1&show=weather&previewS=14`); null (the
   * default) changes nothing.
   */
  preview: PreviewConfig | null;
  /** The local director service. Only its contract messages travel; mock mode is the director's default. */
  director: {
    enabled: boolean;
    port: number;
  };
  reflex: {
    /** Distance assumed for a person whose distance perception cannot estimate, metres. */
    defaultDistanceM: number;
  };
  /** Start in simulation mode: the pointer stands in for a viewer (?simulate=1). */
  simulate: boolean;
}

export function defaultConfig(): FrameConfig {
  return {
    lookingGlass: {
      targetX: 0,
      targetY: GO_WINDOW.height / 2,
      targetZ: 0,
      targetDiam: GO_WINDOW.height,
      fovDeg: 14,
      pitchDeg: 0,
      yawDeg: 0,
      depthiness: 1.0,
      depthNear: 1,
      depthFar: 60,
      views: DEFAULT_VIEW_PRESET,
      inline: "center",
      showLibraryPanel: false,
      filterMode: 1,
      gaussianSigma: 0.01,
    },
    calibration: "auto",
    simulatedCalibration: {
      screenW: 1440,
      screenH: 2560,
      viewCone: 54,
      pitch: 80.7,
      slope: -6.62,
      center: 0.56,
      DPI: 491,
    },
    ab: { a: "66", b: "66-sharp" },
    testChart: false,
    backdrop: "shelf",
    box: {
      width: GO_WINDOW.width,
      height: GO_WINDOW.height,
      depth: 8,
      top: "open",
      woodColor: "#5a3d29",
      leftCover: "#4a2629",
      rightCover: "#263a33",
      frontLight: 0.95,
      backLight: 0.22,
    },
    cat: {
      entry: DEFAULT_CAT_ENTRY,
      setback: DEFAULT_CAT_SETBACK,
      forwardLimit: 5,
      height: DEFAULT_CAT_HEIGHT,
      wallGlow: true,
    },
    animation: {
      stepped: false,
      stepFps: 12,
    },
    lighting: {
      preset: "on",
      swayDeg: 9,
      swayPeriodS: 73,
      interiorDrift: 0.04,
    },
    render: {
      maxPixelRatio: 2,
      maxQuiltSide: 8192,
    },
    debug: {
      overlay: import.meta.env.DEV,
    },
    camera: {
      source: "device",
      fovDeg: DEVICE_CAMERA_FOV_DEG,
      networkFovDeg: NETWORK_CAMERA_FOV_DEG,
      networkUrl: DEFAULT_NETWORK_CAMERA_URL,
      yawDeg: 0,
      pitchDeg: 0,
      mirrored: false,
      poseHz: undefined,
      gestureHz: undefined,
      faceHz: undefined,
      senseDelegate: undefined,
      waveMinPx: undefined,
      waveMinSW: undefined,
      autoStart: false,
    },
    microphone: {
      source: "device",
      autoStart: false,
    },
    kiosk: false,
    offline: false,
    weather: null,
    tapButton: false,
    globe: null,
    nativity: null,
    figures: { ...DEFAULT_FIGURES },
    preview: null,
    director: {
      enabled: true,
      port: 8787,
    },
    reflex: {
      defaultDistanceM: 1.5,
    },
    simulate: false,
  };
}

type NumberSetter = (cfg: FrameConfig, value: number) => void;

/** URL parameter -> numeric setter. Values are clamped to sensible ranges. */
const NUMBER_PARAMS: Record<string, NumberSetter> = {
  targetX: (c, v) => { c.lookingGlass.targetX = clamp(v, -20, 20); },
  targetY: (c, v) => { c.lookingGlass.targetY = clamp(v, -20, 40); },
  targetZ: (c, v) => { c.lookingGlass.targetZ = clamp(v, -30, 10); },
  size: (c, v) => { c.lookingGlass.targetDiam = clamp(v, 2, 100); },
  fov: (c, v) => { c.lookingGlass.fovDeg = clamp(v, 1, 120); },
  pitch: (c, v) => { c.lookingGlass.pitchDeg = clamp(v, -45, 45); },
  yaw: (c, v) => { c.lookingGlass.yawDeg = clamp(v, -90, 90); },
  depth: (c, v) => { c.lookingGlass.depthiness = clamp(v, 0, 3); },
  boxDepth: (c, v) => { c.box.depth = clamp(v, 4, 20); },
  charZ: (c, v) => { c.cat.setback = clamp(v, -15, MAX_CAT_SETBACK); },
  catSize: (c, v) => { c.cat.height = clamp(v, CAT_HEIGHT_RANGE.min, CAT_HEIGHT_RANGE.max); },
  fps: (c, v) => { c.animation.stepFps = clamp(Math.round(v), 2, 60); },
  sway: (c, v) => { c.lighting.swayDeg = clamp(v, 0, 30); },
  dpr: (c, v) => { c.render.maxPixelRatio = clamp(v, 0.5, 4); },
  maxQuilt: (c, v) => { c.render.maxQuiltSide = clamp(Math.round(v), 1024, 32768); },
  filter: (c, v) => { c.lookingGlass.filterMode = clamp(Math.round(v), 0, 3); },
  sigma: (c, v) => { c.lookingGlass.gaussianSigma = clamp(v, 0.0005, 1); },
  // Applied after every other parameter (see applyUrlOverrides): it is the field of view of the
  // camera chosen in the address, this Mac's or the network camera.
  camFov: (c, v) => { c.camera.fovDeg = clamp(v, 20, 160); },
  camYaw: (c, v) => { c.camera.yawDeg = clamp(v, -90, 90); },
  camPitch: (c, v) => { c.camera.pitchDeg = clamp(v, -60, 60); },
  poseHz: (c, v) => { c.camera.poseHz = clamp(v, 1, 30); },
  // 0 switches that model off; any other value is clamped to 1..30 runs a second.
  gestureHz: (c, v) => { c.camera.gestureHz = modelHz(v); },
  faceHz: (c, v) => { c.camera.faceHz = modelHz(v); },
  directorPort: (c, v) => { c.director.port = clamp(Math.round(v), 1024, 65535); },
  viewerDist: (c, v) => { c.reflex.defaultDistanceM = clamp(v, 0.3, 6); },
};

/** Documented list of accepted URL parameters (shown in the README and overlay help). */
export const URL_PARAMS = [
  "backdrop=shelf|black|none",
  `views=${VIEW_PRESET_IDS.join("|")}`,
  "inline=lenticular|center|quilt",
  "anim=stepped|smooth",
  "top=open|underside",
  "calibration=auto|saved|simulated",
  "a=<preset> b=<preset>",
  "chart=0|1",
  "debug=0|1",
  "lgpanel=0|1",
  "camera=0|1",
  "camMirror=0|1",
  "simulate=0|1",
  "director=0|1",
  "cat=<entry id>",
  "lights=on|off",
  "mic=0|1",
  "wallGlow=0|1",
  "kiosk=0|1",
  "offline=0|1",
  "cameraSource=device|network",
  "micSource=device|network",
  "builtIn=0|1",
  "cameraUrl=<WHEP endpoint>",
  "senseDelegate=gpu|cpu",
  "waveMinPx=<whole number 4..80>",
  "waveMinSW=<0.08..0.60>",
  ...Object.keys(NUMBER_PARAMS).map((k) => `${k}=<number>`),
];

/** Number options where 0 switches a camera model off. */
const ZERO_MEANS_OFF = new Set(["gestureHz", "faceHz"]);

/** A camera model's rate from the address: 0 switches it off, anything else is clamped to 1..30. */
function modelHz(v: number): number {
  return v === 0 ? 0 : clamp(v, 1, 30);
}

/** The wave's swing floor in pixels: a whole number from 4 to 80 (nothing is clamped: a bad value is refused). */
export const WAVE_MIN_PX_RANGE = { min: 4, max: 80 } as const;

function parseWaveMinPx(raw: string): number | undefined {
  if (!/^\s*\d+\s*$/.test(raw)) return undefined;
  const v = Number(raw);
  return v >= WAVE_MIN_PX_RANGE.min && v <= WAVE_MIN_PX_RANGE.max ? v : undefined;
}

/** The wave's swing threshold in shoulder widths: a number from 0.08 to 0.60 (a bad value is refused, not clamped). */
export const WAVE_MIN_SW_RANGE = { min: 0.08, max: 0.6 } as const;

function parseWaveMinSW(raw: string): number | undefined {
  if (raw.trim() === "") return undefined;
  const v = Number(raw);
  return Number.isFinite(v) && v >= WAVE_MIN_SW_RANGE.min && v <= WAVE_MIN_SW_RANGE.max ? v : undefined;
}

function parseSenseDelegate(raw: string): SenseDelegate | undefined {
  const d = raw.toLowerCase();
  return d === "gpu" || d === "cpu" ? d : undefined;
}

/**
 * What `?kiosk=1` changes before any other parameter is read (so the order of parameters does
 * not matter): no panel, the lenticular picture in the page itself, and the camera and the
 * microphone switched on from the network camera. `camera=0`, `mic=0`, `cameraSource=` and
 * `micSource=` still apply on top; `inline`, `debug`, `lgpanel` and `simulate` are ignored.
 */
export function applyKioskDefaults(cfg: FrameConfig): void {
  cfg.kiosk = true;
  cfg.debug.overlay = false;
  cfg.lookingGlass.inline = "lenticular";
  cfg.lookingGlass.showLibraryPanel = false;
  cfg.camera.autoStart = true;
  cfg.camera.source = "network";
  cfg.microphone.autoStart = true;
  cfg.microphone.source = "network";
  cfg.simulate = false;
}

/** Parameters kiosk mode does not allow (they would break the full-screen hologram or need a person at the keyboard). */
const KIOSK_IGNORED = new Set(["inline", "debug", "lgpanel", "simulate"]);

/**
 * What `?offline=1` changes before any other parameter is read (src/offline.ts): the scene alone,
 * as the loop maker renders it. No camera, microphone, director, simulation, panel or library
 * panel, and the Go's saved calibration (src/calibration/saved-calibration.json) whatever Bridge
 * says. Kiosk mode is off. The scene's own parameters (cat, views, lights, backdrop, depth, ...)
 * still apply on top.
 */
export function applyOfflineDefaults(cfg: FrameConfig): void {
  cfg.offline = true;
  cfg.kiosk = false;
  cfg.debug.overlay = false;
  cfg.lookingGlass.showLibraryPanel = false;
  cfg.calibration = "saved";
  cfg.camera.autoStart = false;
  cfg.microphone.autoStart = false;
  cfg.director.enabled = false;
  cfg.simulate = false;
}

/** Parameters offline mode does not allow: anything that would bring in a sensor, the director, a panel or another calibration. */
const OFFLINE_IGNORED = new Set(["kiosk", "camera", "mic", "director", "simulate", "debug", "lgpanel", "calibration"]);

/** A WHEP endpoint: a path on this origin ("/camera/whep") or an http(s) address. */
export function isWhepUrl(raw: string): boolean {
  if (raw.startsWith("/") && !raw.startsWith("//")) return true;
  return /^https?:\/\/[^\s/]+/i.test(raw);
}

function parseSource(raw: string): SensorSource | undefined {
  return raw === "device" || raw === "network" ? raw : undefined;
}

/** Every scene view's setting: the snow globe's and the nativity's (`scene` is theirs together). */
const SCENE_PARAMS = [...GLOBE_PARAMS, ...NATIVITY_PARAMS.filter((k) => k !== "scene"), ...FIGURE_PARAMS] as const;

/**
 * The scene view the address asks for: `scene=nativity` (src/scene/nativityLayout.ts), else the
 * snow globe's settings as before (src/scene/globeLayout.ts); a setting of the other scene is
 * refused with a warning. Returns the warnings.
 */
function readSceneParams(get: (key: string) => string | null, cfg: FrameConfig): string[] {
  if (get("scene") === "nativity") {
    const n = parseNativityParams(get);
    cfg.nativity = n.nativity;
    const f = parseFigureParams(get, true);
    // a figure the address does not name (by itself or by `figures=`) is the layout's choice (the
    // depth version: Meshy's whole cast but the ox and the donkey)
    const own = n.nativity ? layoutFor(n.nativity.depth).modelled : {};
    const named = (id: (typeof FIGURE_IDS)[number]) => get(id) !== null || get("figures") !== null;
    cfg.figures = Object.fromEntries(FIGURE_IDS.map((id) => [id, named(id) ? f.figures[id] : own[id] ?? f.figures[id]])) as FigureChoice;
    const warnings = [...n.warnings, ...f.warnings];
    for (const key of GLOBE_PARAMS) {
      const raw = get(key);
      if (key !== "scene" && raw !== null) warnings.push(`ignored ${key}=${raw} (needs scene=globe)`);
    }
    return warnings;
  }
  const g = parseGlobeParams(get);
  cfg.globe = g.globe;
  return [...g.warnings, ...parseNativityParams(get).warnings, ...parseFigureParams(get, false).warnings];
}

export function applyUrlOverrides(cfg: FrameConfig, search: string): string[] {
  const warnings: string[] = [];
  const params = new URLSearchParams(search);
  // Offline mode (the loop maker) wins over kiosk mode; without `offline` this is exactly as before.
  const offline = params.get("offline");
  if (offline !== null && offline !== "0") applyOfflineDefaults(cfg);
  const kiosk = params.get("kiosk");
  if (!cfg.offline && kiosk !== null && kiosk !== "0") applyKioskDefaults(cfg);
  let camFov: number | undefined;
  // The weather hologram's settings are read together after the loop, and only in offline mode.
  let weatherAsked = false;
  // The scene views' (the snow globe's, the nativity's) and the preview's settings likewise
  // (src/scene/globeLayout.ts, src/scene/nativityLayout.ts, src/previewTimeline.ts).
  let globeAsked = false;
  let previewAsked = false;
  for (const [key, raw] of params) {
    if (key === "offline") continue;
    if ((SCENE_PARAMS as readonly string[]).includes(key)) {
      globeAsked = true;
      continue;
    }
    if ((PREVIEW_PARAMS as readonly string[]).includes(key)) {
      previewAsked = true;
      continue;
    }
    if ((WEATHER_PARAMS as readonly string[]).includes(key)) {
      weatherAsked = true;
      continue;
    }
    if (cfg.offline && OFFLINE_IGNORED.has(key)) {
      if (key !== "kiosk" || raw !== "0") warnings.push(`ignored ${key}=${raw} (offline mode)`);
      continue;
    }
    if (key === "kiosk") continue;
    if (cfg.kiosk && KIOSK_IGNORED.has(key)) {
      warnings.push(`ignored ${key}=${raw} (kiosk mode)`);
      continue;
    }
    if (key === "camFov") {
      const value = Number(raw);
      if (Number.isFinite(value)) camFov = clamp(value, 20, 160);
      else warnings.push(`ignored ${key}=${raw} (not a number)`);
      continue;
    }
    const setter = NUMBER_PARAMS[key];
    if (setter) {
      const value = Number(raw);
      // An empty value reads as 0; for a model rate that would switch the model off, so it is refused.
      if (raw.trim() === "" && ZERO_MEANS_OFF.has(key)) warnings.push(`ignored ${key}= (no value; use 0 to switch the model off)`);
      else if (Number.isFinite(value)) setter(cfg, value);
      else warnings.push(`ignored ${key}=${raw} (not a number)`);
      continue;
    }
    switch (key) {
      case "backdrop": {
        const b = raw === "bookshelf" ? "shelf" : raw;
        if ((BACKDROPS as readonly string[]).includes(b)) cfg.backdrop = b as Backdrop;
        else warnings.push(`ignored backdrop=${raw}`);
        break;
      }
      case "views":
        if (isViewPresetId(raw)) cfg.lookingGlass.views = raw;
        else warnings.push(`ignored views=${raw}`);
        break;
      case "inline": {
        const name = parseInlineView(raw);
        if (name) cfg.lookingGlass.inline = name;
        else warnings.push(`ignored inline=${raw}`);
        break;
      }
      case "anim":
        if (raw === "stepped" || raw === "smooth") cfg.animation.stepped = raw === "stepped";
        else warnings.push(`ignored anim=${raw}`);
        break;
      case "calibration":
        if (raw === "auto" || raw === "saved" || raw === "simulated") cfg.calibration = raw;
        else warnings.push(`ignored calibration=${raw}`);
        break;
      case "top":
        if (raw === "open" || raw === "underside") cfg.box.top = raw;
        else warnings.push(`ignored top=${raw}`);
        break;
      case "a":
      case "b":
        if (isViewPresetId(raw)) cfg.ab[key] = raw;
        else warnings.push(`ignored ${key}=${raw}`);
        break;
      case "chart":
        cfg.testChart = raw !== "0";
        break;
      case "debug":
        cfg.debug.overlay = raw !== "0";
        break;
      case "lgpanel":
        cfg.lookingGlass.showLibraryPanel = raw !== "0";
        break;
      case "camera":
        cfg.camera.autoStart = raw !== "0";
        break;
      case "camMirror":
        cfg.camera.mirrored = raw !== "0";
        break;
      case "simulate":
        cfg.simulate = raw !== "0";
        break;
      case "director":
        cfg.director.enabled = raw !== "0";
        break;
      case "button":
        if (cfg.offline) cfg.tapButton = raw !== "0";
        else warnings.push(`ignored button=${raw} (offline mode only)`);
        break;
      case "cat":
        if (CAT_ID_PATTERN.test(raw)) cfg.cat.entry = raw;
        else warnings.push(`ignored cat=${raw}`);
        break;
      case "lights":
        if (raw === "on" || raw === "off") cfg.lighting.preset = raw;
        else warnings.push(`ignored lights=${raw}`);
        break;
      case "mic":
        cfg.microphone.autoStart = raw !== "0";
        break;
      case "wallGlow":
        cfg.cat.wallGlow = raw !== "0";
        break;
      case "cameraSource": {
        const s = parseSource(raw);
        if (s) cfg.camera.source = s;
        else warnings.push(`ignored cameraSource=${raw}`);
        break;
      }
      case "micSource": {
        const s = parseSource(raw);
        if (s) cfg.microphone.source = s;
        else warnings.push(`ignored micSource=${raw}`);
        break;
      }
      case "builtIn":
        if (raw === "0" || raw === "1") {
          cfg.camera.builtIn = cfg.microphone.builtIn = raw === "1";
        } else warnings.push(`ignored builtIn=${raw} (use 0 or 1)`);
        break;
      case "cameraUrl":
        if (isWhepUrl(raw)) cfg.camera.networkUrl = raw;
        else warnings.push(`ignored cameraUrl=${raw} (needs a path such as /camera/whep or an http address)`);
        break;
      case "senseDelegate": {
        const d = parseSenseDelegate(raw);
        if (d) cfg.camera.senseDelegate = d;
        else warnings.push(`ignored senseDelegate=${raw} (use gpu or cpu)`);
        break;
      }
      case "waveMinPx": {
        const v = parseWaveMinPx(raw);
        if (v !== undefined) cfg.camera.waveMinPx = v;
        else warnings.push(`ignored waveMinPx=${raw} (use a whole number of pixels from ${WAVE_MIN_PX_RANGE.min} to ${WAVE_MIN_PX_RANGE.max})`);
        break;
      }
      case "waveMinSW": {
        const v = parseWaveMinSW(raw);
        if (v !== undefined) cfg.camera.waveMinSW = v;
        else warnings.push(`ignored waveMinSW=${raw} (use a number of shoulder widths from ${WAVE_MIN_SW_RANGE.min.toFixed(2)} to ${WAVE_MIN_SW_RANGE.max.toFixed(2)})`);
        break;
      }
      default:
        warnings.push(`unknown parameter ${key}`);
    }
  }
  // The field of view belongs to the camera chosen in the address (this Mac's or the network one).
  if (camFov !== undefined) {
    if (cfg.camera.source === "network") cfg.camera.networkFovDeg = camFov;
    else cfg.camera.fovDeg = camFov;
  }
  if (weatherAsked) {
    if (cfg.offline) {
      const w = parseWeatherParams((key) => params.get(key));
      cfg.weather = w.weather;
      warnings.push(...w.warnings);
    } else {
      for (const key of WEATHER_PARAMS) {
        const raw = params.get(key);
        if (raw !== null) warnings.push(`ignored ${key}=${raw} (offline mode only)`);
      }
    }
  }
  for (const [asked, keys, read] of [
    [globeAsked, SCENE_PARAMS, () => readSceneParams((key) => params.get(key), cfg)],
    [previewAsked, PREVIEW_PARAMS, () => { const p = parsePreviewParams((key) => params.get(key)); cfg.preview = p.preview; return p.warnings; }],
  ] as const) {
    if (!asked) continue;
    if (cfg.offline) warnings.push(...read());
    else for (const key of keys) {
      const raw = params.get(key);
      if (raw !== null) warnings.push(`ignored ${key}=${raw} (offline mode only)`);
    }
  }
  return warnings;
}

export function parseInlineView(raw: string): InlineViewName | undefined {
  switch (raw) {
    case "lenticular":
    case "swizzled":
      return "lenticular";
    case "center":
    case "centre":
      return "center";
    case "quilt":
      return "quilt";
    default:
      return undefined;
  }
}

/** The current tunables as a query string, so a tuned state can be bookmarked. */
export function toQueryString(cfg: FrameConfig): string {
  const lg = cfg.lookingGlass;
  const p = new URLSearchParams();
  p.set("backdrop", cfg.backdrop);
  p.set("views", lg.views);
  p.set("inline", lg.inline);
  p.set("anim", cfg.animation.stepped ? "stepped" : "smooth");
  p.set("targetX", round(lg.targetX, 3));
  p.set("targetY", round(lg.targetY, 3));
  p.set("targetZ", round(lg.targetZ, 3));
  p.set("size", round(lg.targetDiam, 3));
  p.set("fov", round(lg.fovDeg, 2));
  if (lg.pitchDeg !== 0) p.set("pitch", round(lg.pitchDeg, 2));
  if (lg.yawDeg !== 0) p.set("yaw", round(lg.yawDeg, 2));
  p.set("depth", round(lg.depthiness, 3));
  p.set("filter", String(lg.filterMode));
  p.set("sigma", round(lg.gaussianSigma, 4));
  p.set("boxDepth", round(cfg.box.depth, 2));
  p.set("top", cfg.box.top);
  if (cfg.cat.entry !== DEFAULT_CAT_ENTRY) p.set("cat", cfg.cat.entry);
  if (cfg.cat.setback !== DEFAULT_CAT_SETBACK) p.set("charZ", round(cfg.cat.setback, 2));
  if (cfg.cat.height !== DEFAULT_CAT_HEIGHT) p.set("catSize", round(cfg.cat.height, 2));
  if (!cfg.cat.wallGlow) p.set("wallGlow", "0");
  if (cfg.lighting.preset !== "on") p.set("lights", cfg.lighting.preset);
  p.set("a", cfg.ab.a);
  p.set("b", cfg.ab.b);
  return `?${p.toString()}`;
}

export function clamp(v: number, lo: number, hi: number): number {
  return Math.min(hi, Math.max(lo, v));
}

function round(v: number, digits: number): string {
  return String(Number(v.toFixed(digits)));
}
