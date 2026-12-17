/**
 * The weather hologram's pure parts (unit-tested; no three.js): its settings from the address,
 * the number's text and size, the turn, and the clock maths that make every moving part repeat
 * exactly once per turn, so a clip of one turn loops with no seam. The scene objects are in
 * `weather.ts`; the page loads that module only when `weather=1` is asked for in offline mode.
 *
 * Units: cm, the shelf's own (floor y = 0, glass z = 0, window 7.45 x 13.24 cm). Temperatures in
 * degrees Fahrenheit, as the owner asked.
 */

/**
 * `clear` cast sunlight; `partly` the same sunlight with soft cloud shadows drifting across it;
 * `cloudy` no sun, a soft even light from the open top; `rain`, `snow` falling streaks or flakes;
 * `storm` a darker box, heavier slanting rain and lightning flashes from the open top (with
 * `bolt=1` also a visible strike). Step 5 added partly, cloudy and storm (owner, 1 Dec: "the ones
 * that would apply to a warm, wet climate").
 */
export const WEATHER_KINDS = ["clear", "partly", "cloudy", "rain", "snow", "storm"] as const;
export type WeatherKind = (typeof WEATHER_KINDS)[number];

/** `spin`: a full turn per `turnS`; `sway`: one back-and-forth of +-SWAY_DEG per `turnS`; a number: held at that many degrees. */
export type TurnMode = "spin" | "sway" | number;

export interface WeatherConfig {
  /** The day's high, degrees F (shown on the front). */
  hi: number;
  /** The day's low, degrees F: when given, the back of the number shows it; when null, the back shows the high too. */
  lo: number | null;
  wx: WeatherKind;
  turn: TurnMode;
  /** Seconds per turn (spin: one full turn; sway: one back and forth). Everything that moves repeats exactly once in this time. */
  turnS: number;
  /**
   * Where the projector puck stands on the board (its centre, cm), when not where step 1 put it
   * (x 0, z -1.75). The weather show (step 3) moves it aside for the cat; the cone then leans from it
   * to the number, which stays where it is.
   */
  puckX?: number;
  puckZ?: number;
  /** `wx=storm` only: true shows a visible lightning bolt during each flash (`bolt=1`, the storm's variant 2). */
  bolt?: boolean;
  // ---- hologram v2 (PLAN-hologram-v2.md); each absent by default, and then nothing changes ----
  /** High and low together, stacked (`pair=A|B|C`, needs `lo`): both sides of the turning piece show the pair. */
  pair?: PairLayout;
  /** How the pair tells high from low besides its order (`mark=plain|arrows|tint`, with `pair` only). */
  mark?: PairMark;
  /** The day's rain chance, % (`rain=0..100`). */
  rain?: number;
  /** What the hologram shows: the temperatures (default) or the rain chance with its drops (`part=rain`, needs `rain`). */
  part?: HologramPart;
  /** `drops=0` (with part=rain): the rain chance without its drops, to measure what the drops cost in a clip. */
  noDrops?: boolean;
  /**
   * `beam=fixed`: Home 2 (the projector up, its beam open, nothing shown) is one picture for every
   * hologram and day. The beam keeps one fixed shape (today's beam for a two-digit number) while
   * nothing is shown and settles to the shown hologram as it scans in; the weather's lights and
   * surfaces are out of the picture while the weather is faded out.
   * `beam=full` (the morning programme, PLAN-morning-programme.md): one full beam whenever the
   * projector is up, the same height and width for every hologram and day (FULL_BEAM), never moving;
   * what is shown fades up and away inside it instead of scanning in and out.
   */
  beam?: BeamMode;
  /** The countdown (`count=0..999`): the days as one big number, no degree mark, in place of the temperatures. */
  count?: number;
  /**
   * With `count`: a small Christmas tree beside the number, below it, in front of the beam, or in the
   * beam (`tree=side|below|front|beam`; `beam`: on the beam's own axis under the number, wholly in the light).
   */
  tree?: TreePlace;
  /** With `count`: a few large, slow snowflakes round the countdown, in depth near the glass (`snow=1`, COUNT_SNOW). */
  snow?: boolean;
  /**
   * With `snow=1`: how far the snow's back layer is behind the glass (cm, `snowDepth=0..0.8`; the front
   * layer in front of it in proportion, the middle at it). The countdown's script asks for 0.8. Absent:
   * COUNT_SNOW's layers as built, within 0.12 cm of the glass.
   */
  snowDepth?: number;
}

export const BEAM_MODES = ["fixed", "full"] as const;
export type BeamMode = (typeof BEAM_MODES)[number];

export const PAIR_LAYOUTS = ["A", "B", "C"] as const;
export type PairLayout = (typeof PAIR_LAYOUTS)[number];
export const PAIR_MARKS = ["plain", "arrows", "tint"] as const;
export type PairMark = (typeof PAIR_MARKS)[number];
export const HOLOGRAM_PARTS = ["temps", "rain"] as const;
export type HologramPart = (typeof HOLOGRAM_PARTS)[number];
export const TREE_PLACES = ["side", "below", "front", "beam"] as const;
export type TreePlace = (typeof TREE_PLACES)[number];

export const WEATHER_DEFAULTS: WeatherConfig = { hi: 72, lo: null, wx: "clear", turn: "spin", turnS: 14 };
/** The page's weather settings (all but `weather` apply only with `weather=1`). */
export const WEATHER_PARAMS = ["weather", "hi", "lo", "wx", "turn", "turnS", "puckX", "puckZ", "bolt", "pair", "mark", "rain", "part", "drops", "beam", "count", "tree", "snow", "snowDepth"] as const;
/** Where the puck's centre may stand (cm): on the board, its 1.3 cm radius inside the walls and behind the glass. */
export const PUCK_X_RANGE = { min: -2.3, max: 2.3 } as const;
export const PUCK_Z_RANGE = { min: -6.5, max: -1.2 } as const;
export const TEMPERATURE_RANGE = { min: -99, max: 199 } as const;
export const TURN_S_RANGE = { min: 4, max: 60 } as const;
export const SWAY_DEG = 35;

/** A whole number of degrees F in TEMPERATURE_RANGE, or undefined (a bad value is refused, not clamped). */
export function parseTemperature(raw: string): number | undefined {
  if (!/^\s*-?\d+(\.\d+)?\s*$/.test(raw)) return undefined;
  const v = Math.round(Number(raw));
  return v >= TEMPERATURE_RANGE.min && v <= TEMPERATURE_RANGE.max ? v : undefined;
}

export function parseTurn(raw: string): TurnMode | undefined {
  if (raw === "spin" || raw === "sway") return raw;
  if (!/^\s*-?\d+(\.\d+)?\s*$/.test(raw)) return undefined;
  const v = Number(raw);
  return Number.isFinite(v) && Math.abs(v) <= 360 ? v : undefined;
}

/**
 * The weather settings from the address's parameters. `weather` absent or 0: null (and any other
 * weather parameter is reported as ignored). Bad values are refused with a warning and the
 * default kept.
 */
export function parseWeatherParams(get: (key: string) => string | null): { weather: WeatherConfig | null; warnings: string[] } {
  const warnings: string[] = [];
  const on = get("weather");
  if (on === null || on === "0") {
    for (const key of WEATHER_PARAMS) {
      const raw = get(key);
      if (key !== "weather" && raw !== null) warnings.push(`ignored ${key}=${raw} (needs weather=1)`);
    }
    return { weather: null, warnings };
  }
  if (on !== "1") warnings.push(`weather=${on} read as weather=1`);
  const w: WeatherConfig = { ...WEATHER_DEFAULTS };
  const hi = get("hi");
  if (hi !== null) {
    const v = parseTemperature(hi);
    if (v === undefined) warnings.push(`ignored hi=${hi} (a whole number of degrees F from ${TEMPERATURE_RANGE.min} to ${TEMPERATURE_RANGE.max})`);
    else w.hi = v;
  }
  const lo = get("lo");
  if (lo !== null) {
    const v = parseTemperature(lo);
    if (v === undefined) warnings.push(`ignored lo=${lo} (a whole number of degrees F from ${TEMPERATURE_RANGE.min} to ${TEMPERATURE_RANGE.max})`);
    else w.lo = v;
  }
  const wx = get("wx");
  if (wx !== null) {
    if ((WEATHER_KINDS as readonly string[]).includes(wx)) w.wx = wx as WeatherKind;
    else warnings.push(`ignored wx=${wx} (${WEATHER_KINDS.join(", ")})`);
  }
  const turn = get("turn");
  if (turn !== null) {
    const v = parseTurn(turn);
    if (v === undefined) warnings.push(`ignored turn=${turn} (spin, sway, or degrees from -360 to 360)`);
    else w.turn = v;
  }
  const turnS = get("turnS");
  if (turnS !== null) {
    const v = Number(turnS);
    if (turnS.trim() === "" || !Number.isFinite(v) || v < TURN_S_RANGE.min || v > TURN_S_RANGE.max) warnings.push(`ignored turnS=${turnS} (seconds from ${TURN_S_RANGE.min} to ${TURN_S_RANGE.max})`);
    else w.turnS = v;
  }
  for (const [key, range] of [["puckX", PUCK_X_RANGE], ["puckZ", PUCK_Z_RANGE]] as const) {
    const raw = get(key);
    if (raw === null) continue;
    const v = Number(raw);
    if (raw.trim() === "" || !Number.isFinite(v) || v < range.min || v > range.max) warnings.push(`ignored ${key}=${raw} (cm from ${range.min} to ${range.max})`);
    else w[key] = v;
  }
  const bolt = get("bolt");
  if (bolt !== null) {
    if (bolt !== "0" && bolt !== "1") warnings.push(`ignored bolt=${bolt} (0 or 1)`);
    else if (w.wx !== "storm") warnings.push(`ignored bolt=${bolt} (only with wx=storm)`);
    else w.bolt = bolt === "1";
  }
  // ---- hologram v2 ----
  const choice = <T extends string>(key: string, values: readonly T[]): T | undefined => {
    const raw = get(key);
    if (raw === null) return undefined;
    if ((values as readonly string[]).includes(raw)) return raw as T;
    warnings.push(`ignored ${key}=${raw} (${values.join(", ")})`);
    return undefined;
  };
  const pair = choice("pair", PAIR_LAYOUTS);
  if (pair !== undefined) {
    if (w.lo === null) warnings.push(`ignored pair=${pair} (needs lo)`);
    else w.pair = pair;
  }
  const mark = choice("mark", PAIR_MARKS);
  if (mark !== undefined) {
    if (w.pair === undefined) warnings.push(`ignored mark=${mark} (only with pair)`);
    else w.mark = mark;
  }
  const rain = get("rain");
  if (rain !== null) {
    if (!/^\s*\d+\s*$/.test(rain) || Number(rain) > 100) warnings.push(`ignored rain=${rain} (a whole percentage from 0 to 100)`);
    else w.rain = Number(rain);
  }
  const part = choice("part", HOLOGRAM_PARTS);
  if (part !== undefined) {
    if (part === "rain" && w.rain === undefined) warnings.push(`ignored part=rain (needs rain)`);
    else if (part === "rain") w.part = part;
  }
  const drops = choice("drops", ["0", "1"] as const);
  if (drops !== undefined) {
    if (w.part !== "rain") warnings.push(`ignored drops=${drops} (only with part=rain)`);
    else if (drops === "0") w.noDrops = true;
  }
  const beam = choice("beam", BEAM_MODES);
  if (beam !== undefined) w.beam = beam;
  const count = get("count");
  if (count !== null) {
    if (!/^\s*\d+\s*$/.test(count) || Number(count) > 999) warnings.push(`ignored count=${count} (whole days from 0 to 999)`);
    else w.count = Number(count);
  }
  const tree = choice("tree", TREE_PLACES);
  if (tree !== undefined) {
    if (w.count === undefined) warnings.push(`ignored tree=${tree} (only with count)`);
    else w.tree = tree;
  }
  const snow = choice("snow", ["0", "1"] as const);
  if (snow !== undefined) {
    if (w.count === undefined) warnings.push(`ignored snow=${snow} (only with count)`);
    else if (snow === "1") w.snow = true;
  }
  const snowDepth = get("snowDepth");
  if (snowDepth !== null) {
    const v = Number(snowDepth);
    if (w.count === undefined) warnings.push(`ignored snowDepth=${snowDepth} (only with count)`);
    else if (snowDepth.trim() === "" || !Number.isFinite(v) || v < 0 || v > COUNT_SNOW.maxFromNumber) warnings.push(`ignored snowDepth=${snowDepth} (cm from 0 to ${COUNT_SNOW.maxFromNumber})`);
    else w.snowDepth = v;
  }
  const shows = [w.pair !== undefined, w.part === "rain", w.count !== undefined].filter(Boolean).length;
  if (shows > 1) warnings.push("pair, part=rain and count each choose what the hologram shows: give only one");
  return { weather: w, warnings };
}

// ---- hologram v2: high and low together, the rain chance, the countdown (PLAN-hologram-v2.md) ----

/** The rain chance as drawn: "40" and a percent sign. */
export function rainText(p: number): string {
  return `${Math.round(p)}%`;
}

/**
 * A stacked pair's slots, top to bottom: the high, then the low. Sizes are fractions of today's
 * two-digit size (TWO_DIGIT_WIDTH of the window); `gap` is the space between the two numbers' ink
 * (cm); layout C has a thin glowing line in that space.
 */
export const PAIR = {
  A: { hi: 1.0, lo: 0.68, gap: 0.62, line: false },
  B: { hi: 0.88, lo: 0.88, gap: 0.62, line: false },
  C: { hi: 0.84, lo: 0.84, gap: 1.0, line: true },
  /** The stack's middle, cm above the floor (the window is 13.24 cm tall). */
  middleY: 8.55,
  /** Layout C's line: thickness and depth (cm), its length past the wider number's digits on each side. */
  lineT: 0.13,
  lineDepth: 0.22,
  lineOver: 0.18,
  /** The arrows (`mark=arrows`): height against the digits', width against the arrow's height, gap to the digits (font units). */
  arrowH: 0.7,
  arrowW: 0.62,
  arrowGap: 0.16,
  /** The tints (`mark=tint`): how far the high's colour is moved from the hologram's cyan toward warm, and the low's toward cool (0..1). */
  tintHi: 0.68,
  tintLo: 0.42,
  /**
   * The widest a stacked number may be, arrow and mark included, as a fraction of the window: less
   * than today's MAX_TEXT_WIDTH, because at 0.86 "105°" with its arrow touched the window's edge in
   * the outer views (views 0 and 65, stills of 4 Dec).
   */
  maxWidth: 0.8,
} as const;

/**
 * The full beam (`beam=full`), cm: one short beam at the base for every hologram and day whenever the
 * projector is up: this morning's Home 2 beam (beam=fixed: the cat show's beam for a two-digit
 * number; its shell, core, shimmer, lens and straight opening) cut short. It ends at `topY`, the
 * lowest point of everything shown over it (the low temperature's bottom, where the rain chance's
 * drops are gone, the countdown tree's foot), so the light ends under whatever is showing and reaches
 * into none of it, fading out at its end as the old beam's top did (the owner, 4 Dec: "find the
 * lowest point of whichever animation it is, and that's the bottom"; "do how we had it before at the
 * beginning, but with the shorter height"). Its axis runs straight from the lens to the number's
 * depth at topY. The rain chance's drops, above it, spread `dropsDepthK` as deep as wide.
 */
export const FULL_BEAM = { topY: 5.57, lensR: 0.14, dropsDepthK: 0.6 } as const;

/**
 * The countdown with `tree=beam` (cm): the tree stands on the full beam's top, on its axis, its foot
 * at FULL_BEAM.topY, `treeH` tall (the star's tip 3.33/3.2 of that above the foot); the number over
 * it at `numberShare` of today's size, its top level with the pair's top (the big temperature's).
 */
export const TREE_IN_BEAM = { treeH: 2.65, numberShare: 0.92 } as const;

/** The full beam's top (cm): the old straight beam (lens radius FULL_BEAM.lensR at lensY, `old` its top) cut at FULL_BEAM.topY, its radius there the old cone's. */
export function shortBeamTop(old: { y: number; r: number }, lensY: number): { y: number; r: number } {
  const y = FULL_BEAM.topY;
  return { y, r: FULL_BEAM.lensR + ((old.r - FULL_BEAM.lensR) * (y - lensY)) / (old.y - lensY) };
}

/**
 * One slot's font size (cm) from ink widths at font size 1: `refInk` of a reference two-digit number,
 * `textInk` of the whole slot (arrow, digits and degree mark). The slot's share of today's two-digit
 * size, unless the whole text would be wider than `maxWidth` of the window, when it shrinks only as needed.
 */
export function slotFontSize(share: number, refInk: number, textInk: number, maxWidth: number = MAX_TEXT_WIDTH, windowWidth: number = WINDOW_WIDTH_CM): number {
  if (!(share > 0) || !(refInk > 0) || !(textInk > 0)) throw new RangeError(`slotFontSize(${share}, ${refInk}, ${textInk})`);
  return Math.min((share * TWO_DIGIT_WIDTH * windowWidth) / refInk, (maxWidth * windowWidth) / textInk);
}

/**
 * Where the two slots sit (their middles, cm above the floor), from the reference heights of a
 * two-digit number in each slot (`hiH`, `loH`, cm): the same for every day, so the stack never
 * moves; a smaller number is centred on its slot's middle.
 */
export function pairSlotsY(layout: PairLayout, hiH: number, loH: number): { hiY: number; loY: number; lineY: number; bottom: number; top: number } {
  const L = PAIR[layout];
  const total = hiH + L.gap + loH;
  const top = PAIR.middleY + total / 2;
  const hiY = top - hiH / 2;
  const loY = top - hiH - L.gap - loH / 2;
  return { hiY, loY, lineY: top - hiH - L.gap / 2, bottom: top - total, top };
}

/** A block arrow (up or down), its outline as [x, y] points (anticlockwise), `h` tall and `w` wide, centred on 0. */
export function arrowOutline(up: boolean, h: number, w: number): [number, number][] {
  const head = 0.52 * h;
  const shaft = 0.36 * w;
  const pts: [number, number][] = [
    [0, h / 2], [-w / 2, h / 2 - head], [-shaft / 2, h / 2 - head], [-shaft / 2, -h / 2], [shaft / 2, -h / 2], [shaft / 2, h / 2 - head], [w / 2, h / 2 - head],
  ];
  return up ? pts : pts.map(([x, y]) => [x, -y] as [number, number]).reverse();
}

/**
 * The rain chance's drops: few and slow, falling inside the light from just under the number to
 * just above the puck. Each falls a whole number of times per turn, so a clip of one turn loops.
 */
export const DROPS = { count: 6, fallS: 3.5, sizeCm: 0.56, seed: 0xd409 } as const;

export interface Drop {
  /** Across the beam, as a fraction of the beam's radius at that height (-0.55..0.55), and an angle round it. */
  across: number;
  angle: number;
  /** Where in its fall the drop is at time 0 (0..1). */
  phase: number;
  /** Falls per turn (whole). */
  falls: number;
}

/** The drops (the same in every run). */
export function rainDrops(turnS: number): Drop[] {
  const rand = seededRandom(DROPS.seed);
  const falls = fallsPerPeriod(1 / DROPS.fallS, 1, turnS);
  return Array.from({ length: DROPS.count }, (_, i) => ({
    across: 0.2 + 0.35 * rand(),
    angle: 2 * Math.PI * rand(),
    // spread evenly through the fall, a little uneven, so they do not move in step
    phase: (i + 0.6 * rand()) / DROPS.count,
    falls,
  }));
}

/** How far down its fall a drop is at time tS (0 at the top, 1 at the bottom); repeats exactly every turn. */
export function dropFall(d: Drop, tS: number, turnS: number): number {
  const x = d.phase + (d.falls * tS) / turnS;
  return x - Math.floor(x);
}

/**
 * The countdown tree's lights twinkle slowly: light i's brightness at time tS, between
 * TWINKLE.low and 1, one or two slow swells per turn (a whole number, so a clip of one turn loops),
 * each light at its own point of the swell.
 */
export const TWINKLE = { low: 0.45, seed: 0x7f1c } as const;
export function twinkle(i: number, tS: number, turnS: number): number {
  const rand = seededRandom(TWINKLE.seed + i);
  const cycles = 1 + Math.floor(rand() * 2);
  const phase = rand();
  const s = 0.5 + 0.5 * Math.sin(2 * Math.PI * (cycles * (tS / turnS) + phase));
  return TWINKLE.low + (1 - TWINKLE.low) * s;
}

/**
 * The countdown's tree in the beam (`tree=beam`; the owner, 6 Dec: the countdown "too flat"), as
 * written for a tree `refH` tall (drawn at TREE_IN_BEAM.treeH, so scaled by treeH / refH): fuller than
 * the side and front trees (four tiers, wider), the same star in the same place (so the same height),
 * and lights all round it, so they travel round the front and behind as it turns the other way to the
 * number (`treeYawDeg`). Tiers are [radius, height, foot]; lights [angle (rad), height, out from the
 * surface], gold and red by turns.
 */
export const BEAM_TREE = {
  refH: 3.2,
  tiers: [[1.2, 1.3, 0.3], [1.0, 1.15, 0.88], [0.78, 1.0, 1.4], [0.54, 0.92, 1.86]] as readonly (readonly [number, number, number])[],
  trunk: { rTop: 0.17, rBottom: 0.19, h: 0.4 },
  /** The star (as the side and front trees'): its middle's height, its points' radius. */
  star: { y: 2.97, outer: 0.36, inner: 0.15 },
  /** Lights per tier (bottom first), each tier's ring turned on from the one below, and how far out from the surface. */
  lightsPerTier: [5, 4, 3, 2] as readonly number[],
  lightOut: 0.09,
  seed: 0x7ee5,
} as const;

/** The tree's radius at height y (ref units): the widest tier there (0 above the top tier). */
export function beamTreeRadiusAt(y: number): number {
  let r = 0;
  for (const [tr, th, foot] of BEAM_TREE.tiers) if (y >= foot && y <= foot + th) r = Math.max(r, tr * (1 - (y - foot) / th));
  return r;
}

/**
 * The tree's lights (ref units, the tree's foot at y 0 and its axis at x = z = 0, facing +z): a ring low
 * on each tier, where it is widest, each ring turned from the one below and a little uneven, so
 * together they wind round the tree like a garland. The same in every run.
 */
export function beamTreeLights(): { x: number; y: number; z: number }[] {
  const rand = seededRandom(BEAM_TREE.seed);
  const out: { x: number; y: number; z: number }[] = [];
  let turn = 0.35;
  BEAM_TREE.tiers.forEach(([, th, foot], t) => {
    const n = BEAM_TREE.lightsPerTier[t]!;
    for (let i = 0; i < n; i++) {
      const a = 2 * Math.PI * (turn + (i + 0.25 * (rand() - 0.5)) / n);
      const y = foot + th * (0.2 + 0.12 * rand());
      const r = beamTreeRadiusAt(y) + BEAM_TREE.lightOut;
      out.push({ x: r * Math.sin(a), y, z: r * Math.cos(a) });
    }
    turn += 0.37;
  });
  return out;
}

/** The tree's turn (degrees) against the number's: the same speed and easing, the other way, so both face front together. */
export function treeYawDeg(numberYawDeg: number): number {
  return -numberYawDeg;
}

/**
 * The countdown's snow (`snow=1`; PLAN-countdown.md, 6 Dec, the owner's take 3): a few large, slow
 * flakes in the hologram's pale light, falling from above the number to the full beam's top, in three
 * layers in depth (the glass at z 0, where the Go is sharp; the number turns about z = numberZ), each
 * a whole number of falls and sways per turn so the staying clip repeats exactly. The flakes fade with
 * the number, so none is there at Home 2. The nearer layer is drawn larger and brighter, as nearer
 * flakes would be.
 *
 * The layers below are the shallow ones the first pass chose; the countdown's script spreads them with
 * `snowDepth=0.8` (the back layer 0.8 cm behind the glass, the front 0.67 in front, the middle at it),
 * the depth the owner was shown on the Go on 6 Dec. A flake's footprint in the WOVEN picture grows by
 * about 175 pixels per cm from the glass (measured on a trial, `weather-show/tools/snow-smear.mjs`):
 * that is the depth itself, each view seeing it at another place, not blur. On the Go the eye sees a
 * blend of only a few neighbouring views, so the woven picture is not the judge of sharpness; the Go is.
 */
export const COUNT_SNOW = {
  count: 8,
  /** The three layers, front to back, as built (snowDepth spreads them): depth (z, cm; the glass at 0), the flakes' radius (cm; the arms reach about 0.9 of it) and their light. */
  layers: [
    { z: 0.1, radius: 0.32, light: 1 },
    { z: 0, radius: 0.29, light: 0.85 },
    { z: -0.12, radius: 0.26, light: 0.7 },
  ] as readonly { z: number; radius: number; light: number }[],
  /** The number's depth (its turning axis, weather.ts WEATHER_LAYOUT.number.z), and the deepest snowDepth (cm). */
  numberZ: -0.3,
  maxFromNumber: 0.8,
  /** Where a fall starts (the flake's middle, cm above the floor): above the number's top (11.53). */
  topY: 12.55,
  /** Within this of the middle across (cm; the window is 7.45 wide). */
  halfWidth: 2.75,
  /** Each flake's size, up or down by at most this share of its layer's. */
  radiusJitter: 0.06,
  /** Falls per turn: one, about 0.5 cm/s. */
  falls: 1,
  /** A slow sideways sway: amplitude (cm) and whole cycles per turn. */
  swayCm: [0.1, 0.22] as readonly number[],
  swayCycles: [1, 2] as readonly number[],
  seed: 0x5f1a,
} as const;

export interface SnowFlake {
  x: number;
  z: number;
  /** Where in its fall the flake is at the turn's start (0..1). */
  phase: number;
  falls: number;
  amp: number;
  cycles: number;
  swayPhase: number;
  radius: number;
  /** Its light (0..1 of the snow's full brightness). */
  light: number;
  /** Its arms' turn in its own plane (rad), so no two look alike. */
  spin: number;
}

/**
 * The countdown's flakes (the same in every run): spread across and through the fall, the layers in
 * turn. `depth` (snowDepth, cm): the back layer that far behind the glass and the others in proportion.
 * `count`: how many (the fourth take's middle layer has 5; countdownLayout.ts).
 */
export function countdownSnow(depth?: number, count: number = COUNT_SNOW.count): SnowFlake[] {
  const S = { ...COUNT_SNOW, count };
  const back = Math.max(...S.layers.map((l) => Math.abs(l.z)));
  const zk = depth === undefined ? 1 : depth / back;
  const rand = seededRandom(S.seed);
  // a column each, in a shuffled order, so neighbours across are at different points of their fall
  const slots = Array.from({ length: S.count }, (_, i) => i);
  for (let i = slots.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [slots[i], slots[j]] = [slots[j]!, slots[i]!];
  }
  return slots.map((slot, i) => {
    const layer = S.layers[i % S.layers.length]!;
    return {
      x: -S.halfWidth + ((slot + 0.5 + 0.5 * (rand() - 0.5)) / S.count) * 2 * S.halfWidth,
      z: layer.z * zk,
      phase: (i + 0.5 * rand()) / S.count,
      falls: S.falls,
      amp: S.swayCm[0]! + (S.swayCm[1]! - S.swayCm[0]!) * rand(),
      cycles: S.swayCycles[Math.floor(rand() * S.swayCycles.length)]!,
      swayPhase: 2 * Math.PI * rand(),
      radius: layer.radius * (1 + S.radiusJitter * (2 * rand() - 1)),
      light: layer.light,
      spin: (Math.PI / 3) * rand(),
    };
  });
}

/**
 * Where a flake is at shader time tS (s; the hologram's clock) and how visible (fading in at the top,
 * out as it reaches `bottomY`, the full beam's top). Repeats exactly every turnS. Mirrors SNOW_VERT in weather.ts.
 */
export function snowFlakeAt(f: SnowFlake, tS: number, turnS: number, bottomY: number): { x: number; y: number; z: number; fade: number } {
  const p = tS / turnS;
  const raw = f.phase + f.falls * p;
  const u = raw - Math.floor(raw);
  return {
    x: f.x + f.amp * Math.sin(2 * Math.PI * f.cycles * p + f.swayPhase),
    y: COUNT_SNOW.topY - u * (COUNT_SNOW.topY - bottomY),
    z: f.z,
    fade: snowFade(u),
  };
}

/** A flake's brightness along its fall: in over the first 12 %, out over the last 15 %. */
export function snowFade(u: number): number {
  return smoothstep(0, 0.12, u) * (1 - smoothstep(0.85, 1, u));
}

/** A drop's brightness along its fall: fades in over the first 12 %, out over the last 20 %. */
export function dropFade(u: number): number {
  return smoothstep(0, 0.12, u) * (1 - smoothstep(0.8, 1, u));
}

/** The number as drawn: "72", "5", "101", "-5". */
export function temperatureText(t: number): string {
  return String(Math.round(t));
}

/** The text on each face of the number, degree mark included. */
export function faceTexts(w: Pick<WeatherConfig, "hi" | "lo">): { front: string; back: string } {
  const front = `${temperatureText(w.hi)}°`;
  return { front, back: w.lo === null ? front : `${temperatureText(w.lo)}°` };
}

/** Window (shelf opening) width, cm: the Go's active area. */
export const WINDOW_WIDTH_CM = (1440 / 491) * 2.54;

/**
 * Sizes, as fractions of the window's width: two digits are TWO_DIGIT_WIDTH wide (the owner's
 * 55 to 65 %); the whole text, degree mark included, may be at most MAX_TEXT_WIDTH wide.
 */
export const TWO_DIGIT_WIDTH = 0.6;
export const MAX_TEXT_WIDTH = 0.86;

/**
 * The font size (cm) for a face, from ink widths measured at font size 1: `twoDigitInk` of a
 * reference two-digit number, `textInk` of the whole text (degree mark included). One digit keeps
 * the two-digit size (it does not grow); three digits, or a minus sign, shrink only as much as the
 * whole text needs to stay within MAX_TEXT_WIDTH.
 */
export function numberFontSize(twoDigitInk: number, textInk: number, windowWidth: number = WINDOW_WIDTH_CM): number {
  if (!(twoDigitInk > 0) || !(textInk > 0) || !(windowWidth > 0)) throw new RangeError(`numberFontSize(${twoDigitInk}, ${textInk}, ${windowWidth})`);
  return Math.min((TWO_DIGIT_WIDTH * windowWidth) / twoDigitInk, (MAX_TEXT_WIDTH * windowWidth) / textInk);
}

/** The number's yaw at time t (degrees; 0 faces the viewer). Spin and sway repeat exactly every turnS. */
export function turnYawDeg(turn: TurnMode, tS: number, turnS: number): number {
  if (typeof turn === "number") return turn;
  const phase = (((tS / turnS) % 1) + 1) % 1;
  return turn === "spin" ? 360 * phase : SWAY_DEG * Math.sin(2 * Math.PI * phase);
}

/**
 * How much of each face shows at a yaw: the face turned toward the viewer shows, the other fades
 * out as it turns away (it is a hologram). Both are 0.5 edge-on (90 degrees).
 */
export function faceWeights(yawDeg: number): { front: number; back: number } {
  const c = Math.cos((yawDeg * Math.PI) / 180);
  const front = smoothstep(-0.22, 0.22, c);
  return { front, back: 1 - front };
}

export function smoothstep(a: number, b: number, x: number): number {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
}

/**
 * A falling speed that repeats exactly once per period: the nearest whole number of falls through
 * `span` cm in `periodS` (at least one) to `wantedCmPerS`. Returns the whole number of falls.
 */
export function fallsPerPeriod(wantedCmPerS: number, span: number, periodS: number): number {
  if (!(span > 0) || !(periodS > 0) || !(wantedCmPerS >= 0)) throw new RangeError(`fallsPerPeriod(${wantedCmPerS}, ${span}, ${periodS})`);
  return Math.max(1, Math.round((wantedCmPerS * periodS) / span));
}

/** Small seeded random numbers (mulberry32), so the rain and snow are the same in every run. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---- step 5: lightning (wx=storm) and drifting clouds (wx=partly) ----

/**
 * Lightning: flashes in groups, each a double or triple flicker (return strokes), placed at fixed
 * moments of every turn so a clip of one turn loops. The owner's brief: a flash every 6 to 15 s,
 * and no flash within 1 s of a change of clip. In the show the clip changes fall where a turn begins
 * (03 -> 04, 04 -> 04, 04 -> 05), so every stroke, tail included, ends at least `clearOfCutS` before
 * a turn ends and starts at least that long after it begins.
 */
export const FLASH = {
  /** Wanted seconds between flashes: a turn of `turnS` gets round(turnS / everyS) of them (at least one). */
  everyS: 9,
  minGapS: 6,
  maxGapS: 15,
  clearOfCutS: 1,
  /** Each flash starts up to this far off an even spacing, so they do not tick like a clock. */
  jitterS: 0.35,
  /** Stroke times are whole frames at this rate, so a take samples each stroke at its peak. */
  fps: 30,
} as const;

/** One stroke: full at `atS` (s into the turn), dying away to nothing over `durS`. */
export interface FlashStroke {
  atS: number;
  strength: number;
  durS: number;
}
export interface FlashGroup {
  atS: number;
  strokes: FlashStroke[];
}

/** [start s, strength, length s] of each stroke: two frames on, dark frames between. */
const TRIPLE: readonly (readonly [number, number, number])[] = [[0, 1, 0.07], [4 / 30, 0.55, 0.07], [9 / 30, 0.85, 0.2]];
const DOUBLE: readonly (readonly [number, number, number])[] = [[0, 0.85, 0.07], [6 / 30, 1, 0.23]];
/** The longest group, s (the triple's last stroke ends 0.5 s after its first starts). */
export const FLASH_GROUP_S = Math.max(...[TRIPLE, DOUBLE].map((g) => Math.max(...g.map(([a, , d]) => a + d))));

/** The flash groups of one turn (the same for every turn and every run): the first a triple flicker, then double, triple, ... */
export function stormFlashes(turnS: number): FlashGroup[] {
  if (!(turnS > 2 * FLASH.clearOfCutS + FLASH_GROUP_S)) throw new RangeError(`stormFlashes(${turnS})`);
  const n = Math.max(1, Math.round(turnS / FLASH.everyS));
  const spacing = turnS / n;
  const first = FLASH.clearOfCutS;
  const last = turnS - FLASH.clearOfCutS - FLASH_GROUP_S;
  const rand = seededRandom(0x57012 + Math.round(turnS * FLASH.fps));
  // the first group somewhere in its room, leaving room for the jitter of the others
  const room = Math.max(0, last - (n - 1) * spacing - first);
  const o = first + room * (0.3 + 0.4 * rand());
  const out: FlashGroup[] = [];
  for (let k = 0; k < n; k++) {
    const j = k === 0 ? 0 : FLASH.jitterS * (2 * rand() - 1);
    const raw = Math.min(last, Math.max(first, o + k * spacing + j));
    const atS = Math.round(raw * FLASH.fps) / FLASH.fps;
    const scale = 0.88 + 0.12 * rand();
    const pattern = k % 2 === 0 ? TRIPLE : DOUBLE;
    out.push({ atS, strokes: pattern.map(([a, s, d]) => ({ atS: atS + a, strength: s * scale, durS: d })) });
  }
  return out;
}

/**
 * How bright the lightning is (0..1) at scene time `tS`, the turns counted from `originS` (the
 * show: where its spin starts; otherwise 0). Each stroke is full at its first frame and fades as
 * (1 - u)^2, reaching exactly nothing at its end.
 */
export function flashLevel(groups: readonly FlashGroup[], tS: number, turnS: number, originS = 0): number {
  const t = ((((tS - originS) / turnS) % 1) + 1) % 1 * turnS;
  let level = 0;
  for (const g of groups) {
    for (const s of g.strokes) {
      const u = (t - s.atS) / s.durS;
      if (u >= -1e-6 && u < 1) level += s.strength * (1 - Math.max(0, u)) ** 2;
    }
  }
  return Math.min(1, level);
}

/**
 * Drifting clouds (wx=partly): a soft pattern of cloud and gap on a map of `tileCm` that repeats in
 * both directions (a sum of waves with whole numbers of cycles per tile), drifting one tile toward +x
 * (with the sun's own lean, from the left) in every turn, so the clip loops. The sunlight on each
 * point of the shelf is looked up where its way back toward the sun crosses the open top, so the
 * shadows fall only where the sun lands and move as one. `weather.ts` draws the same pattern in GLSL
 * from `cloudGlsl()`.
 */
export const CLOUDS = {
  tileCm: 18,
  /** [cycles across, cycles deep, amplitude, phase] of each wave. */
  waves: [[1, 0, 0.5, 0.3], [0, 1, 0.45, 1.9], [1, 1, 0.35, 4.1], [2, -1, 0.25, 2.6], [1, -2, 0.2, 5.3], [3, 1, 0.12, 0.8]] as readonly (readonly [number, number, number, number])[],
  /** Cover rises from 0 to 1 as the pattern goes from `lo` to `hi` (soft edges a few cm wide). */
  lo: -0.12,
  hi: 0.24,
  /** How much of the sunlight a cloud takes away (the rest is the sky's light through it). */
  depth: 0.85,
} as const;

const WAVE_SUM = CLOUDS.waves.reduce((a, w) => a + w[2], 0);

/** The cloud pattern at map point (u, v) in tiles: -1..1, repeating every whole tile. */
export function cloudPattern(u: number, v: number): number {
  let s = 0;
  for (const [m, n, a, ph] of CLOUDS.waves) s += a * Math.cos(2 * Math.PI * (m * u + n * v) + ph);
  return s / WAVE_SUM;
}

/** Sunlight left at a point of the open top (cm) at turn phase `phase` (0..1): 1 - depth x cover. */
export function sunThroughClouds(xTop: number, zTop: number, phase: number): number {
  const c = smoothstep(CLOUDS.lo, CLOUDS.hi, cloudPattern(xTop / CLOUDS.tileCm - phase, zTop / CLOUDS.tileCm));
  return 1 - CLOUDS.depth * c;
}

/** The same as `sunThroughClouds`, as a GLSL function `float sunThroughClouds(float xTop, float zTop, float phase)`. */
export function cloudGlsl(): string {
  const f = (x: number) => (Number.isInteger(x) ? `${x}.0` : String(x));
  const terms = CLOUDS.waves.map(([m, n, a, ph]) => `${f(a)} * cos(6.2831853 * (${f(m)} * u + ${f(n)} * v) + ${f(ph)})`).join("\n    + ");
  return `
float sunThroughClouds(float xTop, float zTop, float phase) {
  float u = xTop / ${f(CLOUDS.tileCm)} - phase;
  float v = zTop / ${f(CLOUDS.tileCm)};
  float s = (${terms}) / ${f(WAVE_SUM)};
  return 1.0 - ${f(CLOUDS.depth)} * smoothstep(${f(CLOUDS.lo)}, ${f(CLOUDS.hi)}, s);
}`;
}
