import { describe, expect, it } from "vitest";
import { applyUrlOverrides, defaultConfig } from "../src/config";
import {
  MAX_TEXT_WIDTH,
  SWAY_DEG,
  TWO_DIGIT_WIDTH,
  WEATHER_DEFAULTS,
  WINDOW_WIDTH_CM,
  faceTexts,
  faceWeights,
  fallsPerPeriod,
  numberFontSize,
  parseTemperature,
  parseTurn,
  seededRandom,
  temperatureText,
  turnYawDeg,
} from "../src/scene/weatherLayout";

function parse(search: string) {
  const cfg = defaultConfig();
  const warnings = applyUrlOverrides(cfg, search);
  return { cfg, warnings };
}

describe("the weather hologram's settings in the address", () => {
  it("absent: no weather, the configuration is exactly the default", () => {
    expect(parse("").cfg.weather).toBeNull();
    expect(parse("?offline=1").cfg.weather).toBeNull();
    expect(parse("?kiosk=1").cfg).toEqual((() => { const c = defaultConfig(); applyUrlOverrides(c, "?kiosk=1"); return c; })());
  });

  it("offline with weather=1: the defaults (high 72, back shows the high, clear, spin, 14 s)", () => {
    const { cfg, warnings } = parse("?offline=1&weather=1");
    expect(warnings).toEqual([]);
    expect(cfg.weather).toEqual(WEATHER_DEFAULTS);
    expect(cfg.weather).toEqual({ hi: 72, lo: null, wx: "clear", turn: "spin", turnS: 14 });
  });

  it("offline with every setting, in any order", () => {
    const { cfg, warnings } = parse("?turnS=12&wx=snow&offline=1&lo=51&weather=1&hi=72&turn=sway");
    expect(warnings).toEqual([]);
    expect(cfg.weather).toEqual({ hi: 72, lo: 51, wx: "snow", turn: "sway", turnS: 12 });
  });

  it("a fixed angle for stills", () => {
    expect(parse("?offline=1&weather=1&turn=30").cfg.weather?.turn).toBe(30);
    expect(parse("?offline=1&weather=1&turn=180").cfg.weather?.turn).toBe(180);
  });

  it("the live page (not offline) ignores every weather setting and says so", () => {
    for (const search of ["?weather=1&hi=72", "?kiosk=1&weather=1&wx=rain"]) {
      const { cfg, warnings } = parse(search);
      expect(cfg.weather).toBeNull();
      expect(warnings.some((w) => w.includes("weather=1") && w.includes("offline mode only"))).toBe(true);
    }
    // Everything else about the kiosk address is unchanged.
    const k = parse("?kiosk=1&weather=1").cfg;
    const plain = parse("?kiosk=1").cfg;
    expect(k).toEqual(plain);
  });

  it("weather settings without weather=1 are reported, not used", () => {
    const { cfg, warnings } = parse("?offline=1&hi=80&wx=rain");
    expect(cfg.weather).toBeNull();
    expect(warnings).toEqual(["ignored hi=80 (needs weather=1)", "ignored wx=rain (needs weather=1)"]);
    expect(parse("?offline=1&weather=0&hi=80").cfg.weather).toBeNull();
  });

  it("bad values are refused with a warning and the default kept", () => {
    const { cfg, warnings } = parse("?offline=1&weather=1&hi=hot&lo=500&wx=fog&turn=wobble&turnS=2");
    expect(cfg.weather).toEqual(WEATHER_DEFAULTS);
    expect(warnings).toHaveLength(5);
    for (const k of ["hi=hot", "lo=500", "wx=fog", "turn=wobble", "turnS=2"]) expect(warnings.some((w) => w.startsWith(`ignored ${k}`))).toBe(true);
  });
});

describe("temperatures and the number's text", () => {
  it("whole degrees F from -99 to 199; fractions round", () => {
    expect(parseTemperature("72")).toBe(72);
    expect(parseTemperature("71.6")).toBe(72);
    expect(parseTemperature("-5")).toBe(-5);
    expect(parseTemperature("199")).toBe(199);
    for (const bad of ["200", "-100", "", "72F", "1e2", "NaN"]) expect(parseTemperature(bad)).toBeUndefined();
  });

  it("one, two or three digits, and a minus sign", () => {
    expect(temperatureText(5)).toBe("5");
    expect(temperatureText(72)).toBe("72");
    expect(temperatureText(101)).toBe("101");
    expect(temperatureText(-5)).toBe("-5");
  });

  it("the front shows the high; the back shows the low when given, else the high", () => {
    expect(faceTexts({ hi: 72, lo: null })).toEqual({ front: "72°", back: "72°" });
    expect(faceTexts({ hi: 72, lo: 51 })).toEqual({ front: "72°", back: "51°" });
  });
});

describe("the number's size", () => {
  // Ink widths at font size 1, roughly Droid Sans Bold's: a digit about 0.6, the degree mark about 0.4 with its gap.
  const two = 1.2;
  const deg = 0.45;

  it("two digits are 60 % of the window's width (the owner's 55 to 65 %)", () => {
    const size = numberFontSize(two, two + deg);
    expect(size * two).toBeCloseTo(TWO_DIGIT_WIDTH * WINDOW_WIDTH_CM, 6);
    expect(TWO_DIGIT_WIDTH).toBeGreaterThanOrEqual(0.55);
    expect(TWO_DIGIT_WIDTH).toBeLessThanOrEqual(0.65);
  });

  it("one digit keeps the two-digit size (it does not grow)", () => {
    expect(numberFontSize(two, 0.6 + deg)).toBeCloseTo(numberFontSize(two, two + deg), 9);
  });

  it("three digits shrink just enough to keep the whole text within the window", () => {
    const size = numberFontSize(two, 1.8 + deg);
    expect(size).toBeLessThan(numberFontSize(two, two + deg));
    expect(size * (1.8 + deg)).toBeCloseTo(MAX_TEXT_WIDTH * WINDOW_WIDTH_CM, 6);
    expect(MAX_TEXT_WIDTH).toBeLessThan(0.9);
  });

  it("refuses nonsense", () => {
    expect(() => numberFontSize(0, 1)).toThrow(RangeError);
    expect(() => numberFontSize(1, -1)).toThrow(RangeError);
  });
});

describe("the turn, and everything repeating once per turn", () => {
  it("spin: a full turn per turnS, back where it started", () => {
    expect(turnYawDeg("spin", 0, 14)).toBe(0);
    expect(turnYawDeg("spin", 3.5, 14)).toBeCloseTo(90, 9);
    expect(turnYawDeg("spin", 7, 14)).toBeCloseTo(180, 9);
    expect(turnYawDeg("spin", 14, 14)).toBeCloseTo(0, 9);
    expect(turnYawDeg("spin", 15, 14)).toBeCloseTo(turnYawDeg("spin", 1, 14), 9);
  });

  it("sway: +-35 degrees, one back and forth per turnS, seamless", () => {
    expect(SWAY_DEG).toBe(35);
    expect(turnYawDeg("sway", 0, 12)).toBe(0);
    expect(turnYawDeg("sway", 3, 12)).toBeCloseTo(35, 9);
    expect(turnYawDeg("sway", 9, 12)).toBeCloseTo(-35, 9);
    for (const t of [0, 1.3, 5.9]) expect(turnYawDeg("sway", t + 12, 12)).toBeCloseTo(turnYawDeg("sway", t, 12), 9);
  });

  it("a fixed angle stays put", () => {
    expect(turnYawDeg(30, 5, 14)).toBe(30);
  });

  it("parses the turn", () => {
    expect(parseTurn("spin")).toBe("spin");
    expect(parseTurn("sway")).toBe("sway");
    expect(parseTurn("-30")).toBe(-30);
    expect(parseTurn("400")).toBeUndefined();
    expect(parseTurn("spun")).toBeUndefined();
  });

  it("the face toward the viewer shows; the other fades out, half and half edge-on", () => {
    expect(faceWeights(0)).toEqual({ front: 1, back: 0 });
    expect(faceWeights(30).front).toBe(1);
    expect(faceWeights(35).front).toBe(1);
    expect(faceWeights(90).front).toBeCloseTo(0.5, 9);
    expect(faceWeights(180)).toEqual({ front: 0, back: 1 });
  });

  it("falling speeds are a whole number of falls per turn (so rain and snow loop)", () => {
    expect(fallsPerPeriod(26, 14.8, 14)).toBe(25);
    expect(fallsPerPeriod(0.1, 14.8, 14)).toBe(1);
    expect(fallsPerPeriod(1.2, 14.8, 14)).toBe(1);
    expect(Number.isInteger(fallsPerPeriod(3.3, 14.8, 12))).toBe(true);
    expect(() => fallsPerPeriod(1, 0, 14)).toThrow(RangeError);
  });

  it("the rain and snow are the same in every run", () => {
    const a = seededRandom(7);
    const b = seededRandom(7);
    const xs = Array.from({ length: 5 }, () => a());
    expect(Array.from({ length: 5 }, () => b())).toEqual(xs);
    for (const x of xs) expect(x >= 0 && x < 1).toBe(true);
  });
});
